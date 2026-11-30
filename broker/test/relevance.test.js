"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { thirdPersonPlayer } = require("../validate");
const { answer } = require("../live_facts");
const { sanitizeReply, classifyChatIntent } = require("../lib");

test("replies that describe the player instead of answering them are caught", () => {
  assert.equal(thirdPersonPlayer("Ye'd think Alex'd be helpin' us", "Alex"), true);
  assert.equal(thirdPersonPlayer("Dude I think Alex's lookin for free merch", "Alex"), true);
  assert.equal(thirdPersonPlayer("Alex, you're doing great", "Alex"), false);
  assert.equal(thirdPersonPlayer("Nice one, Alex!", "Alex"), false);
  assert.equal(thirdPersonPlayer("What's all this? Is Alex actually serious?", "Alex"), true);
  assert.equal(thirdPersonPlayer("I'm hoping Alex here is focused", "Alex"), true);
});

test("trailing emoticons and lore-name questions get factual answers", () => {
  const merc = { event: "player_chat", game: "tf", bot_class: 10, bot_role: "mercenary", bot_model: "models/player/tf2cc/mercenary.mdl" };
  assert.equal(answer({ ...merc, human_class: 1, human_text: "what class am i O_O" }), "You're a Scout.");
  assert.equal(answer({ ...merc, human_text: "what is mercenary's name" }), "That's me. Jason Grant.");
  assert.equal(answer({ ...merc, human_text: "whats ur name" }), "Jason Grant. Nice to meet you.");
  assert.equal(answer({ ...merc, human_text: "what is the engineer name" }), "The Engineer? That's Dell Conagher.");
  assert.equal(answer({ event: "player_chat", game: "tf", team_scores: { 2: 0, 3: 1 }, human_text: "which team is winning???" }), "score's RED 0, BLU 1");
});

test("speaker prefixes are stripped and casual how-to questions are recognised", () => {
  assert.equal(sanitizeReply("You: What's got you so worked up?"), "What's got you so worked up?");
  assert.equal(classifyChatIntent("how i play tf2 :3"), "how_to_question");
});

test("bots don't name-drop players or the server, or switch to German sentences", () => {
  const { validateLine } = require("../validate");
  const who = require("../persona").resolve({ game: "tf", bot_class: 5 });
  const ctx = { who, catchphrase: { allowed: false, phrases: [] }, own: [], serverRecent: [], interactive: false };
  assert.ok(validateLine("We're still running on Example Arcade, folks!", { event: "ambient_chat", game: "tf", hostname: "Example Arcade | TF2" }, ctx).includes("unprompted_server_name"));
  assert.ok(validateLine("Alex is on fire tonight", { event: "ambient_chat", game: "tf", roster: ["Alex (human, BLU)"] }, ctx).includes("unprompted_player_name"));
  assert.ok(validateLine("Mein Freund ist verletzt, ich komme zu ihm!", { event: "voice_command", game: "tf", human_name: "jose" }, { ...ctx, interactive: true }).includes("foreign_language_sentence"));
  assert.deepEqual(validateLine("Ja, I'm coming, mein Freund!", { event: "voice_command", game: "tf", human_name: "jose" }, { ...ctx, interactive: true }), []);
});

test("monster lore only comes from real monster signals, not bot names", () => {
  const prompt = require("../prompt");
  const persona = require("../persona");
  const base = { game: "pf2", map: "ctf_2fort", bot_name: "Doc", bot_class: 5, bot_team: 2 };
  const build = req => prompt.build(req, { who: persona.resolve(req), topic: { id: "free", text: "Say something." }, catchphrase: { allowed: false, phrases: [] }, others: [], own: [], thread: [] }).user;
  assert.doesNotMatch(build({ ...base, event: "ambient_chat", events: ["Headful of Eyeballs killed SomeDude with rocketlauncher (5s ago)"] }), /MONOCULUS/);
  assert.match(build({ ...base, game: "tf", event: "ambient_chat", events: ["MONOCULUS appeared on the map (3s ago)"] }), /MONOCULUS/);
  assert.match(build({ ...base, game: "tf", event: "monster_appeared", human_text: "monster=Merasmus" }), /Merasmus/);
});
