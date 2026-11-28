"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const voice = require("../voice");

test("TF layout maps menu/item to concepts", () => {
  assert.equal(voice.conceptFor({ game: "tf", voice_menu: 0, voice_item: 0 }), "MEDIC");
  assert.equal(voice.conceptFor({ game: "tf", voice_menu: 1, voice_item: 1 }), "CLOAKEDSPY");
  assert.equal(voice.conceptFor({ game: "tf", voice_menu: 2, voice_item: 3 }), "JEERS");
});

test("Open Fortress Mercenary menus are shaped differently", () => {
  assert.equal(voice.conceptFor({ game: "open_fortress", human_class: 10, human_team: 4, voice_menu: 0, voice_item: 0 }), "BATTLECRY");
  assert.equal(voice.conceptFor({ game: "open_fortress", human_class: 10, human_team: 4, voice_menu: 1, voice_item: 1 }), "JEERS");
  assert.equal(voice.conceptFor({ game: "open_fortress", human_class: 10, human_team: 2, voice_menu: 1, voice_item: 1 }), "INCOMING");
  assert.equal(voice.conceptFor({ game: "open_fortress", human_class: 1, human_team: 2, voice_menu: 0, voice_item: 0 }), "MEDIC");
});

test("speaker class transcripts are used when known, labels otherwise", () => {
  const civ = voice.describe({ game: "tf2classified", human_class: 10, voice_menu: 0, voice_item: 0 }, () => 0);
  assert.equal(civ.concept, "MEDIC");
  assert.equal(civ.spoken, "Doctor!");
  const unknown = voice.describe({ game: "open_fortress", human_class: 10, human_team: 4, voice_menu: 1, voice_item: 1 });
  assert.equal(unknown.label, "Jeers");
});
