"use strict";

// Persona resolution: game -> pack, bot identity -> character card.
// Authority order (highest first): explicit role from the game plugin
// (e.g. tf2cc), special models, numeric class id, roster names (Ricochet),
// pack default. Names never override a real class.

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { clean } = require("./lib");

const PACK_FOR_GAME = {
  tf: "tf2", tf_goldrush: "tf2", tf2: "tf2",
  tf2classic: "tf2classic", tf2classified: "tf2classic",
  pf2: "pf2", open_fortress: "open_fortress", fortressforever: "fortressforever",
  tfc: "tfc", hl2mp: "hl2mp", cstrike: "cstrike", dmc: "dmc", hldm: "hldm", valve: "hldm",
  ricochet: "ricochet", svencoop: "svencoop"
};


let packs = null;
let packDir = path.join(__dirname, "personas");

function loadRaw(dir) {
  const out = {};
  for (const file of fs.readdirSync(dir).filter(name => name.endsWith(".json"))) {
    const data = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8").replace(/^﻿/, ""));
    out[data.id || path.basename(file, ".json")] = data;
  }
  return out;
}

function resolvePacks(raw) {
  const done = {};
  const build = id => {
    if (done[id]) return done[id];
    const src = raw[id];
    if (!src) return null;
    const base = src.inherit ? build(src.inherit) : null;
    const pack = {
      ...(base || {}), ...src,
      rules: [...(src.rules || base?.rules || [])],
      overlays: src.humanOnly ? {} : { ...(base?.overlays || {}), ...(src.overlays || {}) },
      characters: { ...(base?.characters || {}), ...(src.characters || {}) },
      classIds: src.classIds || base?.classIds || [],
      temperaments: src.temperaments || base?.temperaments || [],
      maps: { ...(base?.maps || {}), ...(src.maps || {}) }
    };
    done[id] = pack;
    return pack;
  };
  for (const id of Object.keys(raw)) build(id);
  // Resolve cross-pack references ("from": "hl2mp:goon") and aliases.
  for (const pack of Object.values(done)) {
    for (const [key, card] of Object.entries(pack.characters)) {
      if (card && card.from) {
        const [pid, ckey] = card.from.split(":");
        pack.characters[key] = done[pid]?.characters?.[ckey] || pack.characters.default;
      }
    }
  }
  return done;
}

function load(dir) {
  if (dir) packDir = dir;
  packs = resolvePacks(loadRaw(packDir));
  return packs;
}

function getPacks() { return packs || load(); }

function card(pack, key, depth = 0) {
  const value = pack?.characters?.[key];
  if (!value) return null;
  if (value.alias && depth < 4) return card(pack, value.alias, depth + 1);
  return value;
}

function normName(name) {
  return clean(name, 64).toLowerCase().replace(/^\[bot\]/, "").replace(/[^a-z0-9]/g, "");
}

function isTf2cDmMap(map) {
  return /^(?:4dm|4gg|4ig|4rdm|inf|2mctf|4mctf|4mdom)_/i.test(clean(map, 64));
}

function hashPick(list, seed) {
  if (!list?.length) return "";
  const digest = crypto.createHash("sha1").update(String(seed)).digest();
  return list[digest.readUInt32BE(0) % list.length];
}

function rosterKey(pack, botName) {
  const name = normName(botName);
  if (!name) return "";
  if (pack.characters[name] && name !== "default") return name;
  // "CLU 2" -> clu2, "Alan1" -> alan1 already; "Tron2" style -> tron
  const stripped = name.replace(/[0-9]+$/, "");
  if (stripped && pack.characters[stripped] && stripped !== "default") return stripped;
  return "";
}

function resolve(req) {
  const all = getPacks();
  const game = clean(req.game, 32).toLowerCase();
  const packId = PACK_FOR_GAME[game] || (all[game] ? game : "");
  const pack = all[packId] || { id: game || "generic", title: game || "a multiplayer game", world: "", terms: "", rules: [], overlays: {}, characters: { default: { name: "Player", identity: "a multiplayer game bot", voice: "terse and competitive", style: "short", examples: [], catchphrases: [], topics: [], facts: "" } }, classIds: [], temperaments: [] };
  const model = clean(req.bot_model, 180).toLowerCase().replace(/\\/g, "/");
  const has = key => Boolean(card(pack, key)) && key !== "default";
  let key = "", source = "default";
  const set = (k, s) => { if (!key && k && has(k)) { key = k; source = s; } };

  // 1. Explicit role from the game plugin (tf2cc on TF2).
  set(clean(req.bot_role, 32).toLowerCase(), "role");
  // 2. Models that define identity.
  // tf2cc models include variants such as tf2cc/variants_r4/merc_v01_rocketlauncher.mdl.
  if (/tf2cc\/(?:[^/]*\/)*merc|merc_deathmatch|mercenary/.test(model)) set("mercenary", "model");
  if (/tf2cc\/(?:[^/]*\/)*civ/.test(model)) set("civilian", "model");
  if (pack.id === "tf2classic" && isTf2cDmMap(req.map)) set(/^inf_/i.test(clean(req.map, 64)) && Number(req.bot_team) === 3 ? "zombie" : "mercenary", "mode");
  if (packId === "hl2mp" || packId === "cstrike") {
    if (/goon|gunman_rigged/.test(model)) set("goon", "model");
    if (/\/hev|hev_|scientist|gordon/.test(model)) set("hev", "model");
  }
  if (packId === "cstrike") set(Number(req.bot_team) === 3 ? "ct" : "t", "team");
  // Pack-defined model/name patterns, e.g. custom player models on co-op servers.
  if (Array.isArray(pack.modelRoles)) {
    const identity = `${model} ${clean(req.bot_name, 64).toLowerCase()}`;
    for (const [candidate, pattern] of pack.modelRoles) {
      try { if (new RegExp(pattern, "i").test(identity)) { set(candidate, "model"); break; } } catch {}
    }
  }
  if (packId === "fortressforever" && !key) {
    for (const role of ["scout", "sniper", "soldier", "demoman", "medic", "pyro", "spy", "engineer", "civilian"]) if (model.includes(role)) set(role, "model");
    if (/hwguy|heavy/.test(model)) set("heavy", "model");
  }
  // 3. Numeric class.
  const classKey = pack.classIds?.[Number(req.bot_class)] || "";
  set(classKey, "class");
  // 4. Roster names (only where the pack is name-driven).
  if (pack.names === "byKey") set(rosterKey(pack, req.bot_name), "name");

  if (!key) key = "default";
  const character = card(pack, key) || card(pack, "default") || {};
  let temperament = "";
  if (pack.temperaments?.length && (key === "default" || source === "default")) {
    temperament = hashPick(pack.temperaments, `${packId}|${normName(req.bot_name)}`);
  }
  const robot = Boolean(pack.overlays?.robot) && /\/bots\//.test(model);
  return { packId: pack.id, pack, key, character, source, temperament, robot };
}

module.exports = { load, getPacks, resolve, isTf2cDmMap, normName, PACK_FOR_GAME };
