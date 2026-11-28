"use strict";

// Voice-menu handling. The game plugin sends the raw `voicemenu <menu> <item>`
// indices; this module maps them to a voice concept using the right layout
// for the game/mode, then picks what the speaker's class actually says
// (transcriptions in data/*.json). Bots react to that literal line, falling
// back to the generic menu label when no transcript is known.

const fs = require("node:fs");
const path = require("node:path");
const { clean } = require("./lib");
const persona = require("./persona");

const TF = [
  ["MEDIC", "THANKS", "GO", "MOVEUP", "LEFT", "RIGHT", "YES", "NO", "PASSTOME"],
  ["INCOMING", "CLOAKEDSPY", "SENTRYAHEAD", "TELEPORTERHERE", "DISPENSERHERE", "SENTRYHERE", "ACTIVATECHARGE", "CHARGEREADY", "PASSTOME"],
  ["HELP", "BATTLECRY", "CHEERS", "JEERS", "POSITIVE", "NEGATIVE", "NICESHOT", "GOODJOB"]
];
// Open Fortress deathmatch Mercenary menus (scripts/voicecommands_of_*.txt).
const OF_FFA = [
  ["BATTLECRY", "THANKS", "GO", "LEFT", "RIGHT", "YES", "NO"],
  ["CHEERS", "JEERS", "POSITIVE", "NEGATIVE", "NICESHOT", "GOODJOB"]
];
const OF_TEAM = [
  ["BATTLECRY", "THANKS", "GO", "LEFT", "RIGHT", "YES", "NO"],
  ["HELP", "INCOMING", "CHEERS", "JEERS", "POSITIVE", "NEGATIVE", "NICESHOT", "GOODJOB"]
];

const LABELS = {
  MEDIC: "Medic!", THANKS: "Thanks!", GO: "Go! Go! Go!", MOVEUP: "Move up!", LEFT: "Go left!", RIGHT: "Go right!",
  YES: "Yes", NO: "No", PASSTOME: "Pass to me!", INCOMING: "Incoming!", CLOAKEDSPY: "Spy!", SENTRYAHEAD: "Sentry ahead!",
  TELEPORTERHERE: "Need a teleporter here!", DISPENSERHERE: "Need a dispenser here!", SENTRYHERE: "Need a sentry here!",
  ACTIVATECHARGE: "Activate charge!", CHARGEREADY: "ÜberCharge ready!", HELP: "Help!", BATTLECRY: "Battle cry",
  CHEERS: "Cheers", JEERS: "Jeers", POSITIVE: "Positive", NEGATIVE: "Negative", NICESHOT: "Nice shot!", GOODJOB: "Good job!"
};

// What each concept asks of a listener; keeps generic replies sensible.
const MEANING = {
  MEDIC: "they want healing", CLOAKEDSPY: "they are warning about an enemy Spy", SENTRYAHEAD: "they are warning about an enemy sentry gun",
  TELEPORTERHERE: "they want an Engineer to build a teleporter", DISPENSERHERE: "they want an Engineer to build a dispenser",
  SENTRYHERE: "they want an Engineer to build a sentry", ACTIVATECHARGE: "they want the Medic to pop ÜberCharge",
  CHARGEREADY: "their ÜberCharge is ready", HELP: "they need help", INCOMING: "enemies are coming", JEERS: "they are jeering/booing",
  CHEERS: "they are cheering", NEGATIVE: "they are unhappy", POSITIVE: "they are pleased", BATTLECRY: "it's a battle cry",
  THANKS: "they are thanking someone", NICESHOT: "they are complimenting a shot", GOODJOB: "they are praising the team"
};

let voiceData = null;

function loadData(dir = path.join(__dirname, "data")) {
  const classes = {};
  if (fs.existsSync(dir)) {
    for (const file of fs.readdirSync(dir).filter(f => /voicelines.*\.json$/.test(f))) {
      let data;
      try { data = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8").replace(/^﻿/, "")); } catch { continue; }
      for (const [cls, entries] of Object.entries(data.classes || {})) {
        const target = classes[cls] || (classes[cls] = {});
        for (const [key, lines] of Object.entries(entries || {})) {
          // Accept "<menu>_<item>" (TF layout) or concept names.
          const m = /^(\d)_(\d)$/.exec(key);
          const concept = m ? TF[Number(m[1])]?.[Number(m[2])] : key.toUpperCase();
          if (!concept || !Array.isArray(lines)) continue;
          target[concept] = [...(target[concept] || []), ...lines.map(l => clean(l, 100)).filter(Boolean)];
        }
      }
    }
  }
  voiceData = { classes };
  return voiceData;
}

function layoutFor(req) {
  const game = clean(req.game, 32).toLowerCase();
  if (game === "open_fortress" && Number(req.human_class) === 10) return Number(req.human_team) >= 2 && Number(req.human_team) <= 3 ? OF_TEAM : OF_FFA;
  return TF;
}

function conceptFor(req) {
  const menu = Number(req.voice_menu), item = Number(req.voice_item);
  if (!Number.isInteger(menu) || !Number.isInteger(item)) return "";
  return layoutFor(req)[menu]?.[item] || "";
}

function speakerClassKey(req) {
  const who = persona.resolve({ game: req.game, bot_class: req.human_class, bot_role: req.human_role, bot_model: req.human_model, bot_team: req.human_team, map: req.map, bot_name: "" });
  return who.key;
}

function describe(req, rand = Math.random) {
  const concept = conceptFor(req);
  if (!concept) return null;
  if (!voiceData) loadData();
  const key = speakerClassKey(req);
  const lines = voiceData.classes[key]?.[concept] || [];
  const spoken = lines.length ? lines[Math.floor(rand() * lines.length)] : "";
  return { concept, label: LABELS[concept] || concept, spoken, meaning: MEANING[concept] || "", speakerClass: key };
}

module.exports = { describe, conceptFor, layoutFor, loadData, LABELS, TF, OF_FFA, OF_TEAM };
