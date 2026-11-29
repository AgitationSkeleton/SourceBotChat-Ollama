"use strict";

// Turns the optional live snapshot sent by game plugins into short factual
// lines for the prompt. Missing data is omitted (unknown), never invented.

const { clean } = require("./lib");
const { teamContext, teamName } = require("./team_context");

const TF_CLASSES = ["", "Scout", "Sniper", "Soldier", "Demoman", "Medic", "Heavy", "Pyro", "Spy", "Engineer", "Civilian"];
const CLASS_TABLES = {
  tf: TF_CLASSES, tf_goldrush: TF_CLASSES, pf2: TF_CLASSES, tf2classic: TF_CLASSES, tf2classified: TF_CLASSES,
  open_fortress: [...TF_CLASSES.slice(0, 10), "Mercenary", "Civilian", "Juggernaut"],
  fortressforever: [...TF_CLASSES.slice(0, 6), "HWGuy", ...TF_CLASSES.slice(7)],
  tfc: ["", "Scout", "Sniper", "Soldier", "Demoman", "Medic", "HWGuy", "Pyro", "Spy", "Engineer", "", "Civilian"]
};

function num(value) {
  const n = typeof value === "string" && /^-?\d+$/.test(value) ? Number(value) : value;
  return Number.isSafeInteger(n) && Math.abs(n) <= 1000000 ? n : null;
}

function className(req, id, role) {
  const r = clean(role, 32);
  if (r) return r.charAt(0).toUpperCase() + r.slice(1);
  const table = CLASS_TABLES[clean(req.game, 32).toLowerCase()];
  return table ? (table[Number(id)] || "") : "";
}

function isFfa(req) {
  return teamContext(req) === "free-for-all";
}

function fmtTime(seconds) {
  const s = num(seconds);
  if (s === null || s < 0) return "";
  if (s < 60) return `${s} seconds`;
  const m = Math.round(s / 60);
  return `${m} minute${m === 1 ? "" : "s"}`;
}

function teamScores(req) {
  const raw = req.team_scores;
  if (!raw || typeof raw !== "object") return "";
  const parts = [];
  for (const [team, score] of Object.entries(raw)) {
    const value = num(score);
    const name = teamName(req, Number(team));
    if (value === null || !name || name === "unknown" || name === "free-for-all") continue;
    parts.push(`${name} ${value}`);
  }
  return parts.length >= 2 ? parts.slice(0, 4).join(", ") : "";
}

function list(value, max, each) {
  if (!Array.isArray(value)) return [];
  return value.slice(0, max).map(item => clean(item, each)).filter(Boolean);
}

// Lines describing the world; used in every prompt.
function describe(req) {
  const lines = [];
  const hostname = clean(req.hostname, 96);
  const map = clean(req.map, 64);
  const mode = clean(req.mode, 48);
  const left = fmtTime(req.time_left);
  // The hostname is shown only when the player is asking about the server, so bots don't name-drop it.
  const asksServer = /\b(?:server|hostname|this place|where are we)\b/i.test(clean(req.human_text, 280));
  const where = [hostname && asksServer && `Server: "${hostname}"`, map && `map ${map}`, mode && !/^(?:unknown|\d+)$/i.test(mode) && `mode: ${mode}`, left && `${left} left on the map`].filter(Boolean);
  if (where.length) lines.push(where.join(", ") + ".");

  const team = teamContext(req);
  const cls = className(req, req.bot_class, req.bot_role);
  const k = num(req.bot_frags), d = num(req.bot_deaths), pts = num(req.bot_points);
  const you = [cls && `You are playing ${cls}`, team && team !== "unknown" && (team === "free-for-all" ? "in free-for-all" : `on ${team}`)].filter(Boolean).join(" ");
  const stats = [k !== null && `${k} kill${k === 1 ? "" : "s"}`, d !== null && `${d} death${d === 1 ? "" : "s"}`, pts !== null && `${pts} points`].filter(Boolean).join(", ");
  const alive = req.bot_alive === false ? "You are dead, waiting to respawn." : "";
  const weapon = clean(req.bot_weapon, 40);
  if (you || stats) lines.push(`${you || "You"}${stats ? ` (${stats})` : ""}.${weapon && req.bot_alive !== false ? ` Holding: ${weapon}.` : ""} ${alive}`.trim());

  const scores = teamScores(req);
  if (scores) lines.push(`Team score: ${scores}.`);
  const humans = num(req.humans), bots = num(req.bots);
  if (humans !== null || bots !== null) if (humans !== null) lines.push(`Real players online: ${humans}.`);
  const leader = clean(req.leader_name, 48), leaderScore = num(req.leader_score);
  if (leader && leaderScore !== null && leader === clean(req.bot_name, 48)) lines.push(`You are top of the scoreboard with ${leaderScore}.`);
  // Bots appear by name only so the model doesn't keep talking about "bots".
  const others = list(req.roster, 5, 60).map(e => e.replace(/\((?:bot)(?:,\s*)?/i, "(").replace(/\(human/i, "(real player").replace(/\s*\(\)/, ""));
  // Other bots are listed so bots can banter by name; real players are left out so they aren't name-dropped.
  const botsOnly = others.filter(e => !/\(real player/i.test(e));
  if (botsOnly.length) lines.push(`Other bots in the match: ${botsOnly.join("; ")}.`);
  const events = list(req.events, 3, 110);
  if (events.length) lines.push(`Recent events (newest first): ${events.join(" | ")}.`);
  return lines;
}

module.exports = { describe, className, num, isFfa, fmtTime, teamScores };
