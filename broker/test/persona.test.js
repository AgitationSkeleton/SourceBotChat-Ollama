"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const persona = require("../persona");
const prompt = require("../prompt");
const { validateLine, inventedCallout } = require("../validate");

const who = req => { const r = persona.resolve(req); return `${r.packId}:${r.key}`; };

test("class id is authoritative over bot names", () => {
  assert.equal(who({ game: "tf", bot_class: 6, bot_name: "Medic Mike", bot_model: "models/bots/heavy/bot_heavy.mdl", bot_team: 2 }), "tf2:heavy");
  assert.equal(persona.resolve({ game: "tf", bot_class: 6, bot_model: "models/bots/heavy/bot_heavy.mdl" }).robot, true);
  assert.equal(persona.resolve({ game: "tf", bot_class: 6, bot_model: "models/player/heavy.mdl" }).robot, false);
});

test("tf2cc roles: TF2 uses the Open Fortress Jason Grant, TF2C the early one", () => {
  const tf = persona.resolve({ game: "tf", bot_class: 10, bot_role: "mercenary", bot_model: "models/player/tf2cc/mercenary.mdl" });
  assert.equal(`${tf.packId}:${tf.key}`, "tf2:mercenary");
  assert.match(tf.character.voice, /Vivian/);
  const tf2c = persona.resolve({ game: "tf2classified", bot_class: 3, bot_model: "models/player/tf2cc/merc.mdl", map: "cp_dustbowl" });
  assert.equal(`${tf2c.packId}:${tf2c.key}`, "tf2classic:mercenary");
  assert.doesNotMatch(JSON.stringify(tf2c.character), /Vivian|Chuck|Merv/);
  assert.equal(tf.character.name, "Jason Grant");
  assert.equal(tf2c.character.name, "Jason Grant");
  assert.equal(who({ game: "tf", bot_class: 10, bot_model: "models/player/tf2cc/civilian.mdl" }), "tf2:civilian");
});

test("TFC and Fortress Forever use the Classic comic mercs, not TF2", () => {
  const hw = persona.resolve({ game: "tfc", bot_class: 6 });
  assert.equal(`${hw.packId}:${hw.key}`, "tfc:heavy");
  assert.doesNotMatch(JSON.stringify(hw.character), /sasha|sandvich/i);
  assert.equal(who({ game: "tfc", bot_class: 11 }), "tfc:civilian");
  assert.equal(who({ game: "fortressforever", bot_class: 0, bot_model: "models/player/hwguy/hwguy.mdl" }), "fortressforever:heavy");
  assert.match(persona.resolve({ game: "fortressforever", bot_class: 3 }).character.identity, /Ross/);
});

test("Open Fortress classes and Ricochet Tron roster", () => {
  assert.equal(who({ game: "open_fortress", bot_class: 10, bot_team: 4 }), "open_fortress:mercenary");
  assert.equal(who({ game: "open_fortress", bot_class: 1, bot_team: 2 }), "open_fortress:scout");
  assert.equal(who({ game: "ricochet", bot_class: 0, bot_name: "CLU 2" }), "ricochet:clu2");
  assert.equal(who({ game: "ricochet", bot_class: 0, bot_name: "Sark" }), "ricochet:sark");
  assert.equal(who({ game: "ricochet", bot_class: 0, bot_name: "Castor" }), "ricochet:castor");
  assert.equal(persona.resolve({ game: "ricochet", bot_class: 0, bot_name: "Castor" }).character.name, "Zuse");
  const unknown = persona.resolve({ game: "ricochet", bot_class: 0, bot_name: "Somebody" });
  assert.equal(unknown.key, "default");
  assert.ok(unknown.temperament);
});

test("DMC bots keep a stable per-name temperament", () => {
  const a = persona.resolve({ game: "dmc", bot_class: 0, bot_name: "Morshu" }).temperament;
  assert.equal(persona.resolve({ game: "dmc", bot_class: 0, bot_name: "Morshu" }).temperament, a);
  assert.match(persona.resolve({ game: "dmc", bot_class: 0, bot_name: "x" }).pack.world, /castles/);
});

test("catchphrases are rationed and fuzzy-matched", () => {
  assert.ok(prompt.usesCatchphrase("Frckin' awesome, got the quad", ["frickin' awesome!"]));
  assert.ok(prompt.usesCatchphrase("haha yeah! later", ["haha yeah!"]));
  assert.equal(prompt.decideCatchphrase({ catchphrases: ["haha yeah!"] }, ["haha yeah, got him"]).allowed, false);
  const merc = persona.resolve({ game: "open_fortress", bot_class: 10, bot_team: 4 });
  const reasons = validateLine("frickin awesome, you're toast", { event: "ambient_chat", game: "open_fortress", bot_name: "M" },
    { who: merc, catchphrase: { allowed: false, phrases: merc.character.catchphrases }, own: [], serverRecent: [], interactive: false });
  assert.ok(reasons.includes("catchphrase_overuse"));
});

test("invented map callouts are rejected unless supplied", () => {
  assert.equal(inventedCallout("watch for that sniper on B", { human_text: "" }), true);
  assert.equal(inventedCallout("need to reposition at c6", { human_text: "" }) || inventedCallout("need to reposition at C6", { human_text: "" }), true);
  assert.equal(inventedCallout("yeah i'll hold B with you", { human_text: "hold B" }), false);
  assert.equal(inventedCallout("on a roll today", { human_text: "" }), false);
});

test("Bit only says yes or no", () => {
  const bit = persona.resolve({ game: "ricochet", bot_class: 0, bot_name: "Bit" });
  const ctx = { who: bit, catchphrase: { allowed: false, phrases: [] }, own: [], serverRecent: [], interactive: true };
  assert.deepEqual(validateLine("yes yes yes", { event: "player_chat", game: "ricochet", human_text: "are you happy?" }, ctx), []);
  assert.ok(validateLine("maybe later", { event: "player_chat", game: "ricochet", human_text: "hi" }, ctx).length);
});

test("prompt carries situation, labels other speakers and grounds ambient topics", () => {
  const req = { game: "tf", event: "ambient_chat", bot_name: "Grub", bot_class: 6, bot_team: 3, bot_model: "models/bots/heavy/bot_heavy.mdl",
    map: "ctf_2fort", hostname: "Test Server", bot_frags: 2, bot_deaths: 7, team_scores: { 2: 2, 3: 1 }, humans: 1, bots: 11, time_left: 120 };
  const r = persona.resolve(req);
  const topic = prompt.ambientTopic(req, r, []);
  assert.ok(topic.text.length > 10);
  const built = prompt.build(req, { who: r, topic, catchphrase: { allowed: false, phrases: r.character.catchphrases }, others: ["Doc (Medic): ja, hold still"], own: [] });
  assert.match(built.system, /Heavy Weapons Guy/);
  assert.match(built.system, /robot/i);
  assert.match(built.user, /Team score: RED 2, BLU 1/);
  assert.match(built.user, /different characters/);
  assert.match(built.user, /2 minutes left/);
});
