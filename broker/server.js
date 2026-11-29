"use strict";

const http = require("node:http");
const dgram = require("node:dgram");
const fs = require("node:fs");
const path = require("node:path");
const lib = require("./lib");
const { clean, sanitizeReply: sanitize, classifyChatIntent, matchesChatIntent, isNearDuplicate, isConversationOptOut, isUnsafeSpellingRequest, naturalCase } = lib;
const persona = require("./persona");
const prompt = require("./prompt");
const { Memory } = require("./memory");
const { gameplayKnowledge, isGroundedGameplayReply } = require("./game_knowledge");
const liveFacts = require("./live_facts");
const { conversationIntent, fallbackFor, isDismissivePlayerReply } = require("./fallbacks");
const { validateLine } = require("./validate");
const voice = require("./voice");
const { parseRequest: parseGoldSrcRequest, parseRelay: parseGoldSrcRelay, formatResponse: formatGoldSrcResponse } = require("./goldsrc_protocol");

const root = __dirname;
const configPath = process.env.BOTCHAT_CONFIG || path.join(root, "config.json");
const readJson = file => JSON.parse(fs.readFileSync(file, "utf8").replace(/^﻿/, ""));
const config = readJson(fs.existsSync(configPath) ? configPath : path.join(root, "config.example.json"));
if (config.personaDir) persona.load(path.resolve(root, config.personaDir)); else persona.load();
const memory = new Memory();
const queue = [];
const activeServers = new Set();
const lastHumanActivity = new Map();
const auditPath = process.env.BOTCHAT_AUDIT || path.join(root, "conversation-audit.jsonl");
const INTERACTIVE = new Set(["player_chat", "voice_command", "admin_test"]);
// Reactions to a human's kill/death answer that player directly: no background budget or human-chat deferral.
const RESPONSIVE = new Set(["killed_human", "killed_by_human"]);
// Voice calls: actionable ones always get an answer, social ones sometimes, and a player
// spamming the same call (e.g. Battle cry x50) does not get a reply every time.
const ACTIONABLE_VOICE = new Set(["MEDIC", "CLOAKEDSPY", "SENTRYAHEAD", "HELP", "INCOMING", "TELEPORTERHERE", "DISPENSERHERE", "SENTRYHERE", "ACTIVATECHARGE", "CHARGEREADY"]);
const voiceHistory = new Map();
function voiceShouldReply(id, body) {
  const concept = voice.conceptFor(body) || clean(body.human_text, 40).toUpperCase();
  const key = `${id}|${clean(body.human_name, 64).toLowerCase()}`;
  const now = Date.now();
  const recent = (voiceHistory.get(key) || []).filter(h => now - h.t < 90000);
  let chance = ACTIONABLE_VOICE.has(concept) ? 1 : 0.35;
  if (recent.some(h => h.concept === concept && h.replied)) chance *= 0.15;
  if (recent.some(h => h.replied && now - h.t < 20000)) chance *= 0.3;
  const reply = Math.random() < chance;
  recent.push({ t: now, concept, replied: reply });
  voiceHistory.set(key, recent.slice(-12));
  return { reply, concept, chance };
}

const SOFT_REASONS = new Set(["not_grounded_in_gameplay_facts", "irrelevant_to_intent", "missing_player_topic"]);
const BG_PER_MIN = Number(config.backgroundPerMinute) || 4;
const BG_BURST = Number(config.backgroundBurst) || 8;

// Names whose real casing should survive naturalCase: the player, bots in the roster, the leader.
function namesFor(req) {
  const names = [clean(req.human_name, 48), clean(req.bot_name, 48), clean(req.leader_name, 48)];
  for (const entry of Array.isArray(req.roster) ? req.roster : []) names.push(clean(entry, 60).replace(/\s*\(.*$/, ""));
  return names.filter(Boolean);
}
let busy = false;
let busySince = 0;
let consecutiveGenerationErrors = 0;
let lastGenerationCompletedAt = 0;
let activeController = null;
let activeEvent = "";

function audit(entry) {
  try {
    if (fs.existsSync(auditPath) && fs.statSync(auditPath).size > 4 * 1024 * 1024) {
      for (let index = 7; index >= 1; index--) {
        const source = index === 1 ? auditPath : `${auditPath}.${index - 1}`;
        const target = `${auditPath}.${index}`;
        if (fs.existsSync(source)) { fs.rmSync(target, { force: true }); fs.renameSync(source, target); }
      }
    }
    fs.appendFileSync(auditPath, `${JSON.stringify({ time: new Date().toISOString(), ...entry })}\n`);
  } catch (err) { console.error("BotChat audit:", err.message); }
}

const sanitizeReply = text => sanitize(text, config.maxReplyBytes || 118);
const isInteractive = body => INTERACTIVE.has(clean(body.event, 48));

function speakerLabel(req, who) {
  const name = clean(req.bot_name, 48);
  const role = who.character?.name;
  return role && role !== "Player" ? `${name} (${role})` : name;
}

async function generate(req) {
  const id = clean(req.server_id, 64);
  const event = clean(req.event, 48);
  const interactive = INTERACTIVE.has(event);
  const botName = clean(req.bot_name, 64);
  const who = persona.resolve(req);
  memory.noteMap(id, clean(req.map, 64));
  const intent = event === "player_chat" ? classifyChatIntent(req.human_text) : "";
  const knowledge = gameplayKnowledge(req, intent);
  const own = memory.botRecent(id, botName);
  const serverRecent = memory.allRecent(id);
  const catchphrase = prompt.decideCatchphrase(who.character, own);
  const topic = event === "ambient_chat" ? prompt.ambientTopic(req, who, memory.recentTopics(id)) : null;
  const ctx = {
    who, knowledge, catchphrase, topic,
    intent: conversationIntent(req),
    thread: interactive ? memory.thread(id, clean(req.human_name, 64)) : [],
    others: memory.others(id, botName, interactive ? 2 : 3),
    own: own.slice(-3),
    lastLine: (() => { const l = memory.lastLine(id); return l && Date.now() - l.t < 20000 ? `${l.label}: "${l.line}"` : ""; })()
  };
  const built = prompt.build(req, ctx);
  const attempts = interactive ? 3 : 2;
  const deadline = Date.now() + (interactive ? Math.min(Number(config.timeoutMs) || 8000, 8800) : (Number(config.timeoutMs) || 8000));
  const messages = [{ role: "system", content: built.system }, { role: "user", content: built.user }];
  let softCandidate = "";
  for (let attempt = 0; attempt < attempts; attempt++) {
    const remaining = deadline - Date.now();
    if (remaining < 900) break;
    const controller = new AbortController();
    activeController = controller; activeEvent = event;
    const timer = setTimeout(() => controller.abort(), Math.max(800, Math.min(remaining, attempt ? 3200 : 5600)));
    try {
      const response = await fetch(config.ollamaUrl, {
        method: "POST", headers: { "content-type": "application/json" }, signal: controller.signal,
        body: JSON.stringify({ model: config.model, stream: false, keep_alive: -1, messages,
          options: { num_predict: 40, temperature: Number(config.temperature) || 0.9, top_p: 0.92, repeat_penalty: 1.15 } })
      });
      if (!response.ok) throw new Error(`Ollama HTTP ${response.status}`);
      const json = await response.json();
      let content = json?.message?.content || "";
      try { const parsed = JSON.parse(content); if (parsed && typeof parsed.text === "string") content = parsed.text; } catch {}
      consecutiveGenerationErrors = 0;
      lastGenerationCompletedAt = Date.now();
      const line = sanitizeReply(content.split(/\r?\n/).find(l => l.trim()) || "");
      const reasons = validateLine(line, req, { who, intent, knowledge, catchphrase, own, serverRecent, interactive });
      if (!reasons.length) {
        if (topic) memory.useTopic(id, topic.id);
        return { line, who, topic: topic?.id || "" };
      }
      audit({ type: "rejected", server_id: id, event, persona: `${who.packId}:${who.key}`, human: clean(req.human_text, 280), candidate: line, reasons });
      // Soft checks: an otherwise clean reply beats silence when only relevance heuristics complained.
      if (reasons.every(r => SOFT_REASONS.has(r))) softCandidate = line;
      messages.push({ role: "assistant", content: line || "(empty)" }, { role: "user", content: `That line was rejected (${reasons.join(", ")}). ${reasons.includes("not_grounded_in_gameplay_facts") ? "Answer using the game facts you were given. " : ""}${reasons.includes("addresses_self") ? "Do not say your own name. " : ""}Write a different, fresh line in character. Only the line.` });
    } catch (error) {
      consecutiveGenerationErrors++;
      lastGenerationCompletedAt = Date.now();
      audit({ type: "generation_error", server_id: id, event, error: clean(error.message, 180) });
    } finally {
      clearTimeout(timer);
      if (activeController === controller) { activeController = null; activeEvent = ""; }
    }
  }
  if (interactive && softCandidate) {
    audit({ type: "soft_accept", server_id: id, event, human: clean(req.human_text, 280), reply: softCandidate });
    return { line: softCandidate, who };
  }
  if (!interactive || knowledge) return { line: "", who };
  const fallback = sanitizeReply(fallbackFor(req, intent, [...own, ...serverRecent]));
  if (fallback && !isNearDuplicate(fallback, serverRecent)) {
    audit({ type: "fallback", server_id: id, event, human: clean(req.human_text, 280), reply: fallback });
    return { line: fallback, who };
  }
  return { line: "", who };
}

// Discord rejects webhook usernames containing "clyde" or "discord" (HTTP 400), e.g. a bot named Clyde.
function webhookName(name) {
  const value = clean(name, 64).replace(/clyde/gi, m => m.slice(0, 4) + "е").replace(/discord/gi, m => m.slice(0, 4) + "0rd");
  return value.length >= 1 ? value.slice(0, 80) : "Bot";
}

async function relayDiscord(req, line) {
  const targetId = clean(req.relay_id || req.server_id, 64);
  const target = config.discord?.enabled && config.discord?.servers?.[targetId];
  if (!target) return;
  const body = JSON.stringify(target.webhookUrl
    ? { username: webhookName(req.bot_name), content: line, allowed_mentions: { parse: [] } }
    : { content: `**${clean(req.bot_name, 64)}:** ${line}`, allowed_mentions: { parse: [] } });
  const url = target.webhookUrl || (target.botToken && target.channelId ? `https://discord.com/api/v10/channels/${target.channelId}/messages` : "");
  if (!url) return;
  const headers = { "content-type": "application/json" };
  if (!target.webhookUrl) headers.authorization = `Bot ${target.botToken}`;
  try {
    const response = await fetch(url, { method: "POST", headers, body });
    if (!response.ok) console.error(`Discord relay HTTP ${response.status} for ${targetId}`);
  } catch (err) { console.error("Discord relay:", err.message); }
}

async function relayGoldSrcEvent(event) {
  const targetId = clean(event.relay_id || event.server_id, 64);
  const target = config.discord?.enabled && config.discord?.servers?.[targetId];
  if (!target?.webhookUrl) return;
  const colors = { red: 0xff4c4c, blue: 0x4c4cff, green: 0x4cff4c, yellow: 0xffff4c, spectator: 0xd3d3d3 };
  const team = clean(event.team, 32);
  const name = clean(event.name, 64) || "Player";
  let author = name;
  let description = "";
  let color = colors[team.toLowerCase()] || 0xffffff;
  if (event.event === "chat" || event.event === "team_chat") {
    description = `**${name}:** ${clean(event.text, 280)}`;
    if (event.event === "team_chat") description += " *(team)*";
    color = colors.spectator;
  } else {
    author = "Half-Life Server";
    if (event.event === "connect") { description = `**${name}** connected from IP **${clean(event.text, 80)}**`; color = 0x32cd32; }
    else if (event.event === "team") description = `**${name}** joined team **${team || "unknown"}**`;
    else if (event.event === "disconnect") { description = `**${name}** left the game.`; color = colors.red; }
  }
  if (!description) return;
  const body = JSON.stringify({ embeds: [{ author: { name: author }, description, color, timestamp: new Date().toISOString() }], allowed_mentions: { parse: [] } });
  try {
    const response = await fetch(target.webhookUrl, { method: "POST", headers: { "content-type": "application/json" }, body });
    if (!response.ok) console.error(`Discord GoldSrc event HTTP ${response.status} for ${targetId}`);
  } catch (err) { console.error("Discord GoldSrc event:", err.message); }
}

function typingDelay(line) {
  const min = Number(config.replyDelayMinMs) || 0;
  const max = Math.max(min, Number(config.replyDelayMaxMs) || min);
  if (!line || max <= 0) return 0;
  // Longer lines take a little longer to "type"; generation time already counts.
  const scaled = min + Math.min(1, line.length / 90) * (max - min);
  return Math.round(scaled * (0.75 + Math.random() * 0.5));
}

async function drain() {
  if (busy || !queue.length) return;
  busy = true; busySince = Date.now();
  const job = queue.shift();
  const id = clean(job.body.server_id, 64);
  try {
    if (job.isCancelled() || Date.now() - job.enqueuedAt > (config.maxQueueAgeMs || 7000)) { job.resolve(""); if (job.background) memory.refundBackground(id, BG_BURST); return; }
    const started = Date.now();
    const factual = liveFacts.answer(job.body);
    const result = factual !== null ? { line: sanitizeReply(factual), who: persona.resolve(job.body) } : await generate(job.body);
    // Bots may shout back at a shouting player (or bot), and occasionally on their own; otherwise caps are toned down.
    const allowShout = lib.isShouting(job.body.human_text) || Math.random() < 0.12;
    const line = result.line ? naturalCase(result.line, namesFor(job.body), { allowShout }) : "";
    const wait = typingDelay(line) - (Date.now() - started);
    if (line && wait > 0) await new Promise(resolve => setTimeout(resolve, wait));
    if (job.isCancelled()) { job.resolve(""); return; }
    job.resolve(line);
    if (!line && job.background) memory.refundBackground(id, BG_BURST);
    audit({ type: line ? "accepted" : "empty", server_id: id, event: clean(job.body.event, 48), persona: result.who ? `${result.who.packId}:${result.who.key}${result.who.robot ? "+robot" : ""}` : "", topic: result.topic || undefined,
      human_name: clean(job.body.human_name, 64), human: clean(job.body.human_text, 280), bot_name: clean(job.body.bot_name, 64), reply: line, ms: Date.now() - started });
    if (line) memory.remember({ server: id, bot: clean(job.body.bot_name, 64), botLabel: speakerLabel(job.body, result.who), human: clean(job.body.human_name, 64), humanText: INTERACTIVE.has(clean(job.body.event, 48)) ? clean(job.body.human_text, 180) : "", line, interactive: isInteractive(job.body) });
  } catch (err) { console.error(new Date().toISOString(), err.message); job.resolve(""); }
  finally { activeServers.delete(id); busy = false; busySince = 0; setImmediate(drain); }
}

function enqueue(body, isCancelled = () => false) {
  const id = clean(body.server_id, 64);
  const event = clean(body.event, 48);
  const playerChat = event === "player_chat";
  const interactive = INTERACTIVE.has(event);
  if (!id) return Promise.resolve("");
  if (playerChat && isConversationOptOut(body.human_text)) {
    memory.forgetThread(id, clean(body.human_name, 64));
    audit({ type: "conversation_opt_out", server_id: id, event, human_name: clean(body.human_name, 64) });
    return Promise.resolve("");
  }
  if (playerChat && isUnsafeSpellingRequest(body.human_text)) {
    audit({ type: "blocked_spelling", server_id: id, event });
    return Promise.resolve("not spelling that out");
  }
  // One-word acknowledgements ("k", "ok", "lol") rarely need a reply unless a bot was named
  // or the player is mid-conversation with one.
  if (playerChat && !body.addressed && /^(?:k+|ok+|okay|kk|no+|nah|yes|ya|yea|yeah|yep|lol+|lmao|xd+|gg|wp|ty|np|hm+|uh+|\?+|\.+|!+)[.!?]*$/i.test(clean(body.human_text, 40))
      && !memory.thread(id, clean(body.human_name, 64)).length && Math.random() < 0.85) {
    lastHumanActivity.set(id, Date.now());
    audit({ type: "trivial_skipped", server_id: id, event, human: clean(body.human_text, 40) });
    return Promise.resolve("");
  }
  if (event === "voice_command") {
    const v = voiceShouldReply(id, body);
    if (!v.reply) {
      audit({ type: "voice_damped", server_id: id, event, human_name: clean(body.human_name, 64), concept: v.concept, chance: Math.round(v.chance * 100) / 100 });
      return Promise.resolve("");
    }
  }
  if (playerChat) lastHumanActivity.set(id, Date.now());
  else if (!interactive && !RESPONSIVE.has(event) && Date.now() - (lastHumanActivity.get(id) || 0) < 8000) {
    audit({ type: "background_deferred_for_human", server_id: id, event });
    return Promise.resolve("");
  }
  if (!interactive && !RESPONSIVE.has(event) && !memory.takeBackground(id, BG_PER_MIN, BG_BURST)) {
    audit({ type: "background_budget", server_id: id, event });
    return Promise.resolve("");
  }
  const refund = () => { if (!interactive) memory.refundBackground(id, BG_BURST); };
  if (activeServers.has(id)) {
    if (interactive && busy && activeController && !INTERACTIVE.has(activeEvent)) activeController.abort();
    else if (!interactive) { refund(); audit({ type: "background_dropped_while_active", server_id: id, event }); return Promise.resolve(""); }
  }
  if (queue.some(job => clean(job.body.server_id, 64) === id)) {
    refund();
    audit({ type: interactive ? "interactive_deduplicated" : "background_deduplicated", server_id: id, event });
    return Promise.resolve("");
  }
  if (queue.length >= (config.maxQueue || 12)) {
    if (!interactive) { refund(); return Promise.resolve(""); }
    const backgroundIndex = queue.findLastIndex(job => job.background);
    if (backgroundIndex < 0) return Promise.resolve("");
    const evicted = queue.splice(backgroundIndex, 1)[0];
    activeServers.delete(clean(evicted.body.server_id, 64));
    memory.refundBackground(clean(evicted.body.server_id, 64), BG_BURST);
    evicted.resolve("");
  }
  activeServers.add(id);
  return new Promise(resolve => {
    const job = { body, resolve, isCancelled, enqueuedAt: Date.now(), background: !interactive };
    if (interactive) {
      const firstBackground = queue.findIndex(item => item.background);
      if (firstBackground < 0) queue.push(job); else queue.splice(firstBackground, 0, job);
      if (busy && activeController && !INTERACTIVE.has(activeEvent)) activeController.abort();
    } else queue.push(job);
    drain();
  });
}

function validBody(body) {
  return body && typeof body === "object" && typeof body.server_id === "string" && body.server_id.length <= 96 &&
    typeof body.game === "string" && body.game.length <= 32 && typeof body.event === "string" && body.event.length <= 48 &&
    typeof body.bot_name === "string" && body.bot_name.length <= 128 && Number.isInteger(body.bot_team) && Number.isInteger(body.bot_class);
}

function start() {
  const server = http.createServer((req, res) => {
    if (req.method === "GET" && req.url === "/health") {
      const busyForMs = busySince ? Date.now() - busySince : 0;
      const stuckAfterMs = Math.max(20000, (Number(config.timeoutMs) || 8000) * 2 + 4000);
      const healthy = busyForMs < stuckAfterMs;
      res.writeHead(healthy ? 200 : 503, { "content-type": "application/json" });
      return res.end(JSON.stringify({ ok: healthy, busy, busyForMs, queued: queue.length, consecutiveGenerationErrors, lastGenerationCompletedAt, version: 2 }));
    }
    if (req.method !== "POST" || (req.url !== "/v1/respond" && req.url !== "/v1/relay")) { res.writeHead(404); return res.end(); }
    if (config.sharedSecret && config.sharedSecret !== "CHANGE_ME_ON_DEPLOY" && req.headers["x-botchat-token"] !== config.sharedSecret) { res.writeHead(401); return res.end(); }
    let raw = "";
    let cancelled = false;
    res.on("close", () => { if (!res.writableFinished) cancelled = true; });
    req.on("data", chunk => { raw += chunk; if (raw.length > 8192) req.destroy(); });
    req.on("end", async () => {
      try {
        const body = JSON.parse(raw);
        if (req.url === "/v1/relay") {
          if (!body || typeof body.server_id !== "string" || typeof body.bot_name !== "string" || typeof body.text !== "string" ||
              body.server_id.length > 96 || body.bot_name.length > 128 || body.text.length > 300) { res.writeHead(422); return res.end(); }
          const line = sanitizeReply(body.text);
          if (!line) { res.writeHead(422); return res.end(); }
          await relayDiscord(body, line);
          res.writeHead(204); return res.end();
        }
        if (!validBody(body)) { res.writeHead(422); return res.end(); }
        const line = await enqueue(body, () => cancelled);
        const responseBody = JSON.stringify({ text: line });
        res.writeHead(200, { "content-type": "application/json; charset=utf-8", "content-length": Buffer.byteLength(responseBody) }); res.end(responseBody);
      } catch { res.writeHead(400); res.end(); }
    });
  });
  server.listen(config.listenPort, config.listenHost, () => console.log(`BotChat broker v2 listening on ${config.listenHost}:${config.listenPort}`));

  const goldsrc = dgram.createSocket("udp4");
  goldsrc.on("message", async (packet, peer) => {
    if (peer.address !== "127.0.0.1" && peer.address !== "::1" && peer.address !== "::ffff:127.0.0.1") return;
    const relay = parseGoldSrcRelay(packet.toString("utf8"), config.sharedSecret || "");
    if (relay) { void relayGoldSrcEvent(relay); return; }
    const request = parseGoldSrcRequest(packet.toString("utf8"), config.sharedSecret || "");
    if (!request || !validBody(request.body)) return;
    const line = await enqueue(request.body);
    const response = Buffer.from(formatGoldSrcResponse(request.nonce, request.botUserid, line), "utf8");
    goldsrc.send(response, peer.port, peer.address);
    if (line) void relayDiscord(request.body, line);
  });
  goldsrc.on("error", error => console.error("GoldSrc UDP:", error.message));
  goldsrc.bind(Number(config.goldsrcUdpPort) || 38474, "127.0.0.1", () =>
    console.log(`BotChat GoldSrc bridge listening on 127.0.0.1:${Number(config.goldsrcUdpPort) || 38474}/udp`));
}

if (require.main === module) start();

module.exports = { generate, enqueue, memory, config, start, webhookName };
