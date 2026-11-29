"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { answer } = require("../live_facts");
const { parseRequest } = require("../goldsrc_protocol");

test("live facts distinguish class subject, zero points and unknown stats", () => {
  const r = { event: "player_chat", game: "tf", human_class: 5, bot_class: 1, human_points: 0, human_frags: 8 };
  const ask = human_text => answer({ ...r, human_text });
  assert.equal(ask("what class am I?"), "You're a Medic.");
  assert.equal(ask("what class are you?"), "I'm a Scout.");
  assert.equal(ask("how many points do I have?"), "you've got 0 points");
  assert.equal(ask("how many kills do I have?"), "you've got 8 kills");
  // Unknown data falls through to normal generation instead of a canned line.
  assert.equal(ask("how many points do you have?"), null);
  assert.equal(ask("how many points does Alex have?"), null);
  assert.equal(answer({ ...r, human_text: "how many points does Alex have?", score_target: "Alex", target_points: 1 }), "Alex has 1 point");
  assert.equal(ask("that medic is cracked"), null);
  assert.equal(answer({ ...r, event: "ambient_chat", human_text: "what class am I?" }), null);
});

test("tf2cc roles and TFC civilian resolve class names", () => {
  assert.equal(answer({ event: "player_chat", game: "tf", bot_class: 10, bot_role: "mercenary", human_text: "what class are you" }), "I'm a Mercenary.");
  assert.equal(answer({ event: "player_chat", game: "tfc", bot_class: 11, human_text: "what class are you" }), "I'm the Civilian.");
  assert.equal(answer({ event: "player_chat", game: "tfc", bot_class: 6, human_text: "what class are you" }), "I'm the HWGuy.");
});

test("live facts answer time, score and population from the snapshot", () => {
  const r = { event: "player_chat", game: "tf", time_left: 125, team_scores: { 2: 2, 3: 1 }, humans: 1, bots: 11 };
  assert.equal(answer({ ...r, human_text: "how much time left?" }), "about 2 minutes left on this map");
  assert.equal(answer({ ...r, human_text: "what's the score" }), "score's RED 2, BLU 1");
  assert.equal(answer({ ...r, human_text: "how many people are here" }), "1 real player right now, counting you");
  assert.equal(answer({ ...r, human_text: "how many bots" }), "11 bots, me included");
});

test("BC2 carries live facts and preserves the chat payload", () => {
  const packet = ["BC2", "secret", 1, "tfc", "tfc", "team fortress", "2fort", "player_chat", 2,
    "Bot", 1, 3, "Human", "Game Server", 4, 0, 5, "how many frags do I have?"].join("\t");
  assert.equal(parseRequest(packet, "wrong"), null);
  assert.equal(answer(parseRequest(packet, "secret").body), "you've got 0 frags");
});

test("BC3 key/value packets carry the full snapshot", () => {
  const packet = ["BC3", "secret", 7, "sid=test-server", "game=dmc", "mode=deathmatch", "map=dmc_dm2", "event=player_chat",
    "buid=12", "bname=Morshu", "bteam=0", "bclass=0", "bfrags=9", "bdeaths=3", "balive=1", "bweapon=rocket launcher",
    "hname=Alice", "hteam=0", "hfrags=4", "host=Old Server", "humans=1", "bots=4", "leader=Morshu", "lscore=9", "tleft=300",
    "ev=Alice fragged Bob (rocket)", "ev=Morshu fragged Alice (axe)", "ro=Bob (bot)", "ro=Alice (human)", "text=who is winning?"].join("\t");
  const req = parseRequest(packet, "secret");
  assert.equal(req.nonce, 7);
  assert.equal(req.botUserid, 12);
  assert.equal(req.body.bot_name, "Morshu");
  assert.equal(req.body.bot_deaths, 3);
  assert.equal(req.body.bot_alive, true);
  assert.deepEqual(req.body.events, ["Alice fragged Bob (rocket)", "Morshu fragged Alice (axe)"]);
  assert.equal(req.body.human_text, "who is winning?");
  assert.equal(answer(req.body), "Morshu is on top with 9");
  assert.equal(parseRequest(packet, "nope"), null);
});

test("questions prefixed with a greeting or the bot's name still get factual answers", () => {
  const r = { event: "player_chat", game: "tf", bot_name: "Chocozuma Lord", bot_class: 7, hostname: "Example Server" };
  assert.equal(answer({ ...r, human_text: "hey chocozuma what class are you" }), "I'm a Pyro.");
  assert.equal(answer({ ...r, human_text: "hey choco, whats the server's name?" }), "This is Example Server.");
  assert.equal(answer({ ...r, human_text: "what class are you, chocozuma" }), "I'm a Pyro.");
  assert.equal(answer({ ...r, human_text: "hey captain whats the server's name", bot_name: "Captain Imabadguy" }), "This is Example Server.");
});
