"use strict";

const { clean } = require("./lib");

function field(value, max) {
  return clean(value, max).replace(/[\t\r\n]/g, " ");
}

function int(value) {
  const n = Number.parseInt(value, 10);
  return Number.isInteger(n) ? n : undefined;
}

// BC3: "BC3\t<secret>\t<nonce>\tkey=value\tkey=value...". Repeated keys
// (ev, ro) build lists. Unknown keys are ignored; every value is bounded.
function parseBC3(parts) {
  const nonce = int(parts[2]);
  const kv = {};
  const events = [], roster = [];
  for (const part of parts.slice(3)) {
    const eq = part.indexOf("=");
    if (eq < 1) continue;
    const key = part.slice(0, eq), value = part.slice(eq + 1);
    if (key === "ev") { if (events.length < 5) events.push(field(value, 110)); continue; }
    if (key === "ro") { if (roster.length < 8) roster.push(field(value, 60)); continue; }
    kv[key] = value;
  }
  const botUserid = int(kv.buid), botTeam = int(kv.bteam), botClass = int(kv.bclass);
  if (![nonce, botUserid, botTeam, botClass].every(Number.isInteger)) return null;
  const teamScores = {};
  for (let t = 1; t <= 4; t++) if (int(kv[`ts${t}`]) !== undefined) teamScores[t] = int(kv[`ts${t}`]);
  const human = field(kv.hname, 64);
  return {
    nonce, botUserid,
    body: {
      server_id: field(kv.sid, 64), relay_id: field(kv.sid, 64),
      game: field(kv.game, 32), mode: field(kv.mode, 48), map: field(kv.map, 64), event: field(kv.event, 48),
      bot_serial: botUserid, bot_name: field(kv.bname, 64), bot_team: botTeam, bot_class: botClass, bot_model: field(kv.bmodel, 96),
      bot_frags: int(kv.bfrags), bot_deaths: int(kv.bdeaths), bot_alive: kv.balive === undefined ? undefined : kv.balive === "1",
      bot_weapon: field(kv.bweapon, 40),
      human_name: human, human_text: field(kv.text, 280),
      human_team: human ? int(kv.hteam) : undefined, human_class: human ? int(kv.hclass) : undefined,
      human_frags: human ? int(kv.hfrags) : undefined, human_deaths: human ? int(kv.hdeaths) : undefined,
      hostname: field(kv.host, 96), humans: int(kv.humans), bots: int(kv.bots),
      leader_name: field(kv.leader, 48), leader_score: int(kv.lscore), time_left: int(kv.tleft),
      team_scores: Object.keys(teamScores).length ? teamScores : undefined,
      addressed: kv.addr === "1", addressed_by: field(kv.via, 8) || undefined, events, roster, shadow: false
    }
  };
}

function parseRequest(packet, sharedSecret) {
  const parts = String(packet).split("\t");
  if (parts[1] !== sharedSecret) return null;
  if (parts[0] === "BC3") return parseBC3(parts);
  const enhanced = parts[0] === "BC2";
  if (parts.length < (enhanced ? 18 : 14) || (!enhanced && parts[0] !== "BC1")) return null;
  const nonce = Number.parseInt(parts[2], 10);
  const botUserid = Number.parseInt(parts[8], 10);
  const botTeam = Number.parseInt(parts[10], 10);
  const botClass = Number.parseInt(parts[11], 10);
  if (![nonce, botUserid, botTeam, botClass].every(Number.isInteger)) return null;
  return {
    nonce, botUserid,
    body: {
      server_id: field(parts[3], 64), relay_id: field(parts[3], 64),
      game: field(parts[4], 32), mode: field(parts[5], 48), map: field(parts[6], 64),
      event: field(parts[7], 48), bot_serial: botUserid, bot_name: field(parts[9], 64),
      bot_team: botTeam, bot_class: botClass, bot_model: "",
      human_name: field(parts[12], 64), human_text: field(parts.slice(enhanced ? 17 : 13).join(" "), 280),
      ...(enhanced ? { hostname: field(parts[13], 96), bot_frags: Number(parts[14]),
        human_frags: parts[12] ? Number(parts[15]) : undefined, human_class: Number(parts[16]) } : {}),
      shadow: false
    }
  };
}

function parseRelay(packet, sharedSecret) {
  const parts = String(packet).split("\t");
  if (parts.length < 8 || parts[0] !== "DR1" || parts[1] !== sharedSecret) return null;
  const userid = Number.parseInt(parts[4], 10);
  const event = field(parts[3], 24);
  if (!Number.isInteger(userid) || !["chat", "team_chat", "connect", "team", "disconnect"].includes(event)) return null;
  return {
    server_id: field(parts[2], 64), relay_id: field(parts[2], 64), event, userid,
    name: field(parts[5], 64), team: field(parts[6], 32), text: field(parts.slice(7).join(" "), 280)
  };
}

function formatResponse(nonce, botUserid, text) {
  return `BC1\t${Number(nonce) || 0}\t${Number(botUserid) || 0}\t${field(text, 180)}`;
}

module.exports = { parseRequest, parseRelay, formatResponse };
