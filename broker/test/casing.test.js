"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { naturalCase } = require("../lib");

test("bot lines get natural capitalization and real name casing", () => {
  assert.equal(naturalCase("good heavens, i say alex's just being dramatic", ["Alex"]), "Good heavens, I say Alex's just being dramatic");
  assert.equal(naturalCase("who touched sasha? heavy is not happy"), "Who touched Sasha? Heavy is not happy");
  assert.equal(naturalCase("grab the red armor first"), "Grab the red armor first");
  assert.equal(naturalCase("merasmus is back. i'm out"), "Merasmus is back. I'm out");
});

test("shouting is toned down but acronyms and single emphasis survive", () => {
  assert.equal(naturalCase("YESSSS GO POOPYYYYYY"), "Yessss go poopyyyyyy");
  assert.equal(naturalCase("I'M IN THE ZONE! LET'S GO, rocket launcher is hot"), "I'm in the zone! Let's go, rocket launcher is hot");
  assert.equal(naturalCase("That was CHEAP! You call that a skill shot?!"), "That was CHEAP! You call that a skill shot?!");
  assert.equal(naturalCase("GG RED, nice push"), "GG RED, nice push");
});

test("bots may shout back at a shouting player", () => {
  const { isShouting } = require("../lib");
  assert.equal(isShouting("WTF THAT WAS CHEAP"), true);
  assert.equal(isShouting("that was cheap"), false);
  assert.equal(naturalCase("YEAH IT WAS CHEAP, GET GOOD", [], { allowShout: true }), "YEAH IT WAS CHEAP, GET GOOD");
  assert.equal(naturalCase("YEAH IT WAS CHEAP, GET GOOD", [], { allowShout: false }), "Yeah it was cheap, get good");
});
