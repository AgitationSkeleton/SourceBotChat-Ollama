"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { teamContext } = require("../team_context");

test("maps TF2 and Gold Rush teams without leaking numbers", () => {
  assert.equal(teamContext({ game: "tf", bot_team: 2 }), "RED");
  assert.equal(teamContext({ game: "tf_goldrush", bot_team: 3 }), "BLU");
  assert.equal(teamContext({ game: "tf_goldrush", bot_team: 9 }), "unknown");
});

test("maps PF2's two playable teams", () => {
  assert.equal(teamContext({ game: "pf2", bot_team: 2 }), "RED");
  assert.equal(teamContext({ game: "pf2", bot_team: 3 }), "BLU");
  assert.equal(teamContext({ game: "pf2", bot_team: 1 }), "free-for-all");
});

test("maps all TF2 Classic playable teams", () => {
  assert.equal(teamContext({ game: "tf2classic", bot_team: 2 }), "RED");
  assert.equal(teamContext({ game: "tf2classic", bot_team: 3 }), "BLU");
  assert.equal(teamContext({ game: "tf2classic", bot_team: 4 }), "GREEN");
  assert.equal(teamContext({ game: "tf2classified", bot_team: 5 }), "YELLOW");
});

test("hides Open Fortress FFA implementation groups", () => {
  assert.equal(teamContext({ game: "open_fortress", bot_team: 2 }), "RED");
  assert.equal(teamContext({ game: "open_fortress", bot_team: 3 }), "BLU");
  assert.equal(teamContext({ game: "open_fortress", bot_team: 4 }), "free-for-all");
  assert.equal(teamContext({ game: "open_fortress", bot_team: 5 }), "free-for-all");
});

test("uses Fortress Forever's native team order", () => {
  assert.equal(teamContext({ game: "fortressforever", bot_team: 2 }), "Blue");
  assert.equal(teamContext({ game: "fortressforever", bot_team: 3 }), "Red");
  assert.equal(teamContext({ game: "fortressforever", bot_team: 4 }), "Yellow");
  assert.equal(teamContext({ game: "fortressforever", bot_team: 5 }), "Green");
});
