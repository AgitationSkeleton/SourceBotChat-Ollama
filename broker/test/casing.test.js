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
