"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { gameplayKnowledge, wantsGameplayHelp, isGroundedGameplayReply } = require("../game_knowledge");

const req = (game, human_text, extra = {}) => ({ event: "player_chat", game, human_text, mode: "", map: "", ...extra });

test("adds no knowledge to ordinary conversation", () => {
  assert.equal(gameplayKnowledge(req("ricochet", "this is intense"), "statement"), "");
  assert.equal(wantsGameplayHelp(req("tf", "nice shot"), "compliment"), false);
});

test("retrieves focused Ricochet mechanics", () => {
  const text = gameplayKnowledge(req("ricochet", "how do i jump in this game"), "how_to_question");
  assert.match(text, /no normal jump key/i);
  assert.doesNotMatch(text, /Powerups can grant/i);
});

test("retrieves game and mode specific facts through aliases", () => {
  assert.match(gameplayKnowledge(req("tf_goldrush", "how does payload work", { mode: "payload", map: "pl_goldrush" }), "how_to_question"), /standing near the cart/i);
  assert.match(gameplayKnowledge(req("tf2classified", "how do i play civilian in vip"), "how_to_question"), /escorted/i);
});

test("retrieves PF2 Civilian and grenade mechanics", () => {
  assert.match(gameplayKnowledge(req("pf2", "how do we protect the civilian on hunted", { mode: "vip", map: "hunted_classic" }), "how_to_question"), /escorted/i);
  assert.match(gameplayKnowledge(req("pf2", "how do grenades work"), "how_to_question"), /hand grenades/i);
});

test("uses compact defaults for broad how-to-play questions", () => {
  const text = gameplayKnowledge(req("dmc", "how do i play"), "how_to_question");
  assert.match(text, /armor/i);
  assert.ok(text.length < 400);
});

test("rejects vague help while accepting fact-grounded paraphrases", () => {
  const jump = req("ricochet", "how do i play this game");
  assert.equal(isGroundedGameplayReply(jump, "how_to_question", "learn to control your throw"), false);
  assert.equal(isGroundedGameplayReply(jump, "how_to_question", "step on jump arrows and steer between platforms"), true);
  const css = req("cstrike", "why do my shots miss when i run");
  assert.equal(isGroundedGameplayReply(css, "question", "stop moving before firing and use controlled bursts"), true);
});
