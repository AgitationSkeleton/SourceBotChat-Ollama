"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { parseRequest, parseRelay, formatResponse } = require("../goldsrc_protocol");

test("parses authenticated GoldSrc datagrams", () => {
  const packet = "BC1\tsecret\t12\tgoldsrc-dmc\tdmc\tdeathmatch\tdmc_dm6\tplayer_chat\t44\tAlpha\t0\t0\tAlex\tr u listening";
  const parsed = parseRequest(packet, "secret");
  assert.equal(parsed.nonce, 12);
  assert.equal(parsed.botUserid, 44);
  assert.equal(parsed.body.game, "dmc");
  assert.equal(parsed.body.human_text, "r u listening");
  assert.equal(parseRequest(packet, "wrong"), null);
});

test("formats bounded single-line GoldSrc responses", () => {
  assert.equal(formatResponse(7, 31, "fine\tthen\ncome at me"), "BC1\t7\t31\tfine then come at me");
});

test("parses authenticated native GoldSrc relay events", () => {
  const packet = "DR1\tsecret\ttest-server\tchat\t17\tAlex\tSpectator\thello arena";
  const parsed = parseRelay(packet, "secret");
  assert.equal(parsed.server_id, "test-server");
  assert.equal(parsed.event, "chat");
  assert.equal(parsed.name, "Alex");
  assert.equal(parsed.text, "hello arena");
  assert.equal(parseRelay(packet, "wrong"), null);
  assert.equal(parseRelay("DR1\tsecret\tid\tinvalid\t1\tAlex\t\ttext", "secret"), null);
});
