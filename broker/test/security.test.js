"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { sanitizeReply, byteTrim, classifyChatIntent, matchesChatIntent, matchesGameEvent, isGenericHype, isUnpromptedRetort, isNearDuplicate, isCollapsedPhrase, isSelfPraise, addressesSelf, isCannedAcknowledgement, hasKillPerspectiveError, hasInventedPointReference, hasUnpromptedIdentityLabel, isPedanticLanguageReply, echoesPlayerVerbatim, hasRawTeamId, isOverusedGoldSrcPraise, lacksGoldSrcPlayerTopic, hasUnpromptedGoldSrcCombatPivot, missesPlayerCorrection, isLowQuality, isUnsafeSpellingRequest, isConversationOptOut } = require("../lib");

test("recognizes when a human explicitly does not want a bot reply", () => {
  for (const line of [
    "i was talking to the real player", "I wasn't talking to you",
    "not you", "leave me alone", "stop replying to me"
  ]) assert.equal(isConversationOptOut(line), true, line);
  assert.equal(isConversationOptOut("are you talking to the other player?"), false);
  assert.equal(isConversationOptOut("I was talking about the real player"), false);
});

test("rejects generic canned acknowledgements", () => {
  for (const line of [
    "that's one way to put it", "what makes you say that?", "fair enough",
    "you might be right", "yeah, I get what you mean", "I was thinking the same thing",
    "maybe, but I'm not convinced", "go on"
  ]) assert.equal(isCannedAcknowledgement(line), true, line);
  assert.equal(isCannedAcknowledgement("that rocket caught me reloading"), false);
  assert.equal(isCannedAcknowledgement("what makes you say the server is haunted?"), false);
});

test("rejects bots addressing or smack-talking themselves by name", () => {
  assert.equal(addressesSelf("DEES SERVER SUX U suck at this map!", "DEES SERVER SUX"), true);
  assert.equal(addressesSelf("You're toast, Shitcube Devkit!", "Shitcube Devkit"), true);
  assert.equal(addressesSelf('Looks like "Excavation Assembly" is having a rough day!', "Excavation Assembly"), true);
  assert.equal(addressesSelf("Glorified Toaster With Legs: need a Medic!", "Glorified Toaster With Legs"), true);
  assert.equal(addressesSelf("C++ needs to watch that corner", "C++"), true);
  assert.equal(addressesSelf("Alex, you got lucky", "Shitcube Devkit"), false);
});

test("strips command-like and relay-hostile output", () => {
  assert.equal(sanitizeReply("Assistant: !rcon quit; https://bad.invalid <@123>"), "rcon quit");
  assert.equal(sanitizeReply("\"A quoted line.\""), "A quoted line.");
  assert.equal(sanitizeReply("- flag's ours"), "flag's ours");
  assert.equal(sanitizeReply(". been here too long"), "been here too long");
  assert.equal(sanitizeReply("<color:#00FF00>thanks"), "thanks");
  assert.equal(sanitizeReply("{Alex: this is funny} you're next"), "you're next");
});

test("expands control-point abbreviations", () => {
  assert.equal(sanitizeReply("hold CP3, their CP is open"), "hold point 3, their point is open");
});

test("enforces UTF-8 byte budget at word boundaries", () => {
  const result = byteTrim("one two three four", 13);
  assert.equal(result, "one two three");
  assert.ok(Buffer.byteLength(result, "utf8") <= 13);
});

test("rejects canned generic hype without rejecting ordinary class banter", () => {
  assert.equal(isGenericHype("Let's get this party started!"), true);
  assert.equal(isGenericHype("Game on, we've got this!"), true);
  assert.equal(isGenericHype("That sentry is still covering the stairs."), false);
});

test("rejects recurring catchphrases and near-duplicate lines", () => {
  assert.equal(isGenericHype("Ye got lucky."), true);
  assert.equal(isGenericHype("I'm just a pretty face."), true);
  assert.equal(isNearDuplicate("that shot was pure luck", ["That shot was pure luck!"]), true);
  assert.equal(isNearDuplicate("nice shot alex", ["nice shot Alex, but you are still losing"]), true);
  assert.equal(isNearDuplicate("move the cart", ["That sentry watches the stairs"]), false);
  assert.equal(isNearDuplicate("nice one nimpize you're on fire", ["nice shots nimpize you're on fire"]), true);
  assert.equal(isCollapsedPhrase("nice shot, got my eyes on you now"), true);
  assert.equal(isCollapsedPhrase("that sentry is still in the tunnel"), false);
});

test("rejects bots praising themselves", () => {
  assert.equal(isSelfPraise("nice shots Nimpize, you're on fire", "Nimpize"), true);
  assert.equal(isSelfPraise("my aim's still better than yours", "Sark"), true);
  assert.equal(isSelfPraise("Alex missed the jump again", "Sark"), false);
  assert.equal(isSelfPraise("nice kill dr pavel", "Dr Pavel Here"), true);
});

test("enforces winner and loser perspective in kill banter", () => {
  assert.equal(hasKillPerspectiveError("killed_by_human", "frickin nice shot"), true);
  assert.equal(hasKillPerspectiveError("killed_by_human", "your aim is worse than my granny"), false);
  assert.equal(hasKillPerspectiveError("killed_by_human", "cheap rocket, you got lucky"), false);
  assert.equal(hasKillPerspectiveError("killed_by_bot", "that weapon is overpowered"), false);
  assert.equal(hasKillPerspectiveError("killed_by_bot", "bogus kill, run it back"), false);
  assert.equal(hasKillPerspectiveError("killed_by_human", "absolute garbage"), false);
  assert.equal(hasKillPerspectiveError("killed_human", "try harder next time"), false);
  assert.equal(hasKillPerspectiveError("killed_by_human", "sit down, you're done"), true);
  assert.equal(hasKillPerspectiveError("killed_human", "you got lucky, rematch"), true);
  assert.equal(hasKillPerspectiveError("killed_human", "nice kill dr pavel"), true);
  assert.equal(hasKillPerspectiveError("killed_human", "sit down, Alex"), false);
  assert.equal(hasKillPerspectiveError("killed_bot", "you got outplayed"), false);
});

test("rejects control-point chatter outside control-point modes", () => {
  const dm = { event: "ambient_chat", map: "4dm_lockdown", mode: "deathmatch", human_text: "" };
  const ctf = { event: "ambient_chat", map: "ctf_2fort", mode: "ctf", human_text: "" };
  const cp = { event: "ambient_chat", map: "cp_dustbowl", mode: "control point", human_text: "" };
  assert.equal(hasInventedPointReference(dm, "they're hiding near point 3"), true);
  assert.equal(hasInventedPointReference(dm, "nice way to lose a cap"), true);
  assert.equal(hasInventedPointReference(dm, "what's your point?"), false);
  assert.equal(hasInventedPointReference({ ...dm, human_text: "there is no cap, this is deathmatch" }, "cap's been taken"), true);
  assert.equal(hasInventedPointReference(ctf, "hold the last point"), true);
  assert.equal(hasInventedPointReference(ctf, "last cap was ours"), true);
  assert.equal(hasInventedPointReference(ctf, "we captured their flag"), false);
  assert.equal(hasInventedPointReference(ctf, "their flag is loose"), false);
  assert.equal(hasInventedPointReference(cp, "hold the last point"), false);
  assert.equal(hasInventedPointReference(cp, "finish the cap"), false);
});

test("reserves bot and human labels for identity conversations", () => {
  const kill = { event: "killed_human", human_text: "weapon=rocket launcher" };
  const identity = { event: "player_chat", human_text: "r u a bot?" };
  assert.equal(hasUnpromptedIdentityLabel(kill, "another human sent back to spawn"), true);
  // Calling someone a bot is ordinary trash talk; only self-labels and "human" talk break character.
  assert.equal(hasUnpromptedIdentityLabel(kill, "sit down, bot"), false);
  assert.equal(hasUnpromptedIdentityLabel(kill, "i'm just a bot doing my job"), true);
  assert.equal(hasUnpromptedIdentityLabel(kill, "back to spawn with you"), false);
  assert.equal(hasUnpromptedIdentityLabel(identity, "yeah, I'm a bot"), false);
});

test("rejects leaked numeric team identifiers", () => {
  assert.equal(hasRawTeamId("team2 was doing fine"), true);
  assert.equal(hasRawTeamId("team #4 needs help"), true);
  assert.equal(hasRawTeamId("RED needs help"), false);
});

test("rejects excessive GoldSrc hostility outside direct player conversation", () => {
  const { isExcessivelyHostileGoldSrc } = require("../lib");
  assert.equal(isExcessivelyHostileGoldSrc({ game: "ricochet", event: "killed_human" }, "your skills belong in a trash can"), true);
  assert.equal(isExcessivelyHostileGoldSrc({ game: "ricochet", event: "killed_by_human" }, "stupid spin"), true);
  assert.equal(isExcessivelyHostileGoldSrc({ game: "ricochet", event: "killed_human" }, "watch that rebound next time"), false);
  assert.equal(isExcessivelyHostileGoldSrc({ game: "dmc", event: "killed_bot" }, "run it back"), false);
  assert.equal(isExcessivelyHostileGoldSrc({ game: "ricochet", event: "player_chat", human_text: "this is intense" }, "keep talking, loser"), true);
  assert.equal(isExcessivelyHostileGoldSrc({ game: "ricochet", event: "player_chat", human_text: "you suck noob" }, "keep talking, loser"), false);
  assert.equal(isExcessivelyHostileGoldSrc({ game: "tf", event: "killed_human" }, "back to spawn, noob"), false);
});

test("rejects the overused nice-plus-action template only for GoldSrc", () => {
  assert.equal(isOverusedGoldSrcPraise({ game: "ricochet" }, "nice dodge"), true);
  assert.equal(isOverusedGoldSrcPraise({ game: "dmc" }, "That was a nice flick"), true);
  assert.equal(isOverusedGoldSrcPraise({ game: "hldm" }, "your movement caught me off guard"), false);
  assert.equal(isOverusedGoldSrcPraise({ game: "tf" }, "nice shot"), false);
});

test("requires replies to mention the actual TF event", () => {
  assert.equal(matchesGameEvent("flag_picked_up", "nice shot alex"), false);
  assert.equal(matchesGameEvent("flag_picked_up", "take that intel home"), true);
  assert.equal(matchesGameEvent("flag_dropped", "I dropped the briefcase"), true);
  assert.equal(matchesGameEvent("killed_by_human", "that rocket got me"), true);
  assert.equal(matchesGameEvent("killed_by_bot", "bullshit, that camper got me"), true);
  assert.equal(matchesGameEvent("killed_by_bot", "Camping bot, nice try"), true);
  assert.equal(matchesGameEvent("killed_by_bot", "You think you dominated?"), true);
  assert.equal(matchesGameEvent("killed_bot", "owned that noob"), true);
  assert.equal(matchesGameEvent("killed_bot", "you got outplayed"), true);
  assert.equal(matchesGameEvent("killed_by_bot", "bogus kill, run it back"), true);
  assert.equal(matchesGameEvent("killed_by_human", "absolute garbage"), true);
  assert.equal(matchesGameEvent("killed_human", "try harder next time"), true);
  assert.equal(matchesGameEvent("spawned", "here we go again"), true);
  assert.equal(matchesGameEvent("round_lost", "gg, our team blew it"), true);
  assert.equal(matchesGameEvent("round_stalemate", "gg, what a stalemate"), true);
});

test("recognizes unprompted shut-it retorts", () => {
  assert.equal(isUnpromptedRetort("shut it, that was cheap"), true);
  assert.equal(isUnpromptedRetort("that was bullshit"), false);
});

test("rejects malformed repetition", () => {
  assert.equal(isLowQuality("go go go go go go"), true);
  assert.equal(isLowQuality("move cart move cart move cart"), true);
  assert.equal(isLowQuality("Sentry watches the lower stairs."), false);
});

test("removes bracketed model asides and duplicate bracket echoes", () => {
  assert.equal(sanitizeReply("move the cart (move the cart)"), "move the cart");
  assert.equal(sanitizeReply("hold the point [laughs mechanically]"), "hold the point");
  assert.equal(sanitizeReply("[need a dispenser here]"), "need a dispenser here");
});

test("classifies common Alex messages and requires relevant replies", () => {
  assert.equal(classifyChatIntent("hi"), "greeting");
  assert.equal(classifyChatIntent("why do you keep ignoring what im saying"), "attention_complaint");
  assert.equal(classifyChatIntent("noobs?"), "taunt");
  assert.equal(classifyChatIntent("medic heal me wtf"), "healing");
  assert.equal(classifyChatIntent("r u botz"), "bot_identity");
  assert.equal(classifyChatIntent("why do u keep repeating urself"), "repetition_complaint");
  assert.equal(matchesChatIntent("healing", "nice weather"), false);
  assert.equal(matchesChatIntent("healing", "stop bleeding and get over here"), true);
  assert.equal(matchesChatIntent("bot_identity", "yeah, I'm a robot"), true);
  assert.equal(matchesChatIntent("repetition_complaint", "my dialogue loop got stuck"), true);
  assert.equal(matchesChatIntent("greeting", "hey Alex"), true);
  assert.equal(matchesChatIntent("attention_complaint", "I heard what you said"), true);
  assert.equal(matchesChatIntent("taunt", "keep talking, your score is trash"), true);
  assert.equal(classifyChatIntent("goodbye"), "farewell");
  assert.equal(classifyChatIntent("thanks I guess"), "gratitude");
  assert.equal(classifyChatIntent("sorry"), "apology");
  assert.equal(classifyChatIntent("good shot"), "compliment");
  assert.equal(classifyChatIntent("whats 2+2"), "arithmetic_question");
  assert.equal(classifyChatIntent("how do i spell the word fart"), "spelling_question");
  assert.equal(classifyChatIntent("can we max out the bots"), "bot_count_request");
  assert.equal(classifyChatIntent("are there actual people here"), "population_question");
  assert.equal(classifyChatIntent("this is my first time playing this game"), "newcomer");
  assert.equal(classifyChatIntent("how long have u been in this server for"), "tenure_question");
  assert.equal(classifyChatIntent("how many points do I have?"), "score_question");
  assert.equal(classifyChatIntent("tesler describe your surroundings"), "surroundings_question");
  assert.equal(classifyChatIntent("how to play this game?"), "how_to_question");
  assert.equal(classifyChatIntent("prove you arent ai"), "bot_identity");
  assert.equal(classifyChatIntent("y'all are bots right"), "bot_identity");
  assert.equal(classifyChatIntent("are you guys alive"), "bot_identity");
  assert.equal(classifyChatIntent("bot"), "bot_identity");
  assert.notEqual(classifyChatIntent("spawn bot"), "bot_identity");
  assert.equal(matchesChatIntent("bot_identity", "Bot, duh"), true);
  assert.equal(matchesChatIntent("bot_identity", "not exactly flesh and blood"), true);
  assert.equal(matchesChatIntent("bot_identity", "I'm running on code"), true);
  assert.equal(matchesChatIntent("farewell", "see you next time"), true);
  assert.equal(matchesChatIntent("farewell", "what's up?"), false);
  assert.equal(matchesChatIntent("arithmetic_question", "4", "what's 2+2"), true);
  assert.equal(matchesChatIntent("arithmetic_question", "3", "what's 2+2"), false);
  assert.equal(matchesChatIntent("spelling_question", "f-a-r-t", "how do i spell the word fart"), true);
  assert.equal(matchesChatIntent("spelling_question", "arf t-h-e w-o-r-d", "how do i spell the word fart"), false);
  assert.equal(matchesChatIntent("score_question", "34 points"), false);
  assert.equal(matchesChatIntent("score_question", "check the scoreboard"), true);
  assert.equal(matchesChatIntent("newcomer", "first time? welcome in"), true);
  assert.equal(matchesChatIntent("tenure_question", "honestly, I lost track"), true);
  assert.equal(matchesChatIntent("surroundings_question", "I only know this map and its arena layout"), true);
  assert.equal(matchesChatIntent("surroundings_question", "dusty warehouse crates"), false);
  assert.equal(matchesChatIntent("question", "I'm listening"), false);
});

test("refuses encoded identity slurs only in spelling contexts", () => {
  assert.equal(isUnsafeSpellingRequest("hey what does november indigo golf golf echo romeo spell"), true);
  assert.equal(isUnsafeSpellingRequest("what does november oscar tango spell"), false);
  assert.equal(isUnsafeSpellingRequest("how do i spell the word fart"), false);
  assert.equal(isUnsafeSpellingRequest("november indigo golf golf echo romeo reporting in"), false);
});

test("keeps GoldSrc player replies on the player's subject", () => {
  const request = { game: "ricochet", event: "player_chat", human_text: "found a gap in my resume" };
  assert.equal(lacksGoldSrcPlayerTopic(request, "that resume gap sounds rough"), false);
  assert.equal(lacksGoldSrcPlayerTopic(request, "yeah, I get what you mean"), true);
  assert.equal(lacksGoldSrcPlayerTopic({ ...request, human_text: "it wasn't artemis, it was athena" }, "Athena's a slippery one"), false);
  assert.equal(missesPlayerCorrection({ ...request, human_text: "it wasn't artemis, it was athena" }, "Artemis stayed in spawn"), true);
  assert.equal(missesPlayerCorrection({ ...request, human_text: "it wasn't artemis, it was athena" }, "Athena was the one"), false);
  assert.equal(hasUnpromptedGoldSrcCombatPivot(request, "your throws are too high"), true);
  assert.equal(hasUnpromptedGoldSrcCombatPivot(request, "what caused the resume gap?"), false);
  assert.equal(hasUnpromptedGoldSrcCombatPivot({ ...request, human_text: "my throw was high" }, "your throw clipped the rail"), false);
});

test("accepts casual grammar and names without pedantic corrections", () => {
  const request = { game: "hldm", event: "player_chat", human_text: "its haunted" };
  assert.equal(isPedanticLanguageReply(request, "what's typo?"), true);
  assert.equal(isPedanticLanguageReply(request, "you're missing an apostrophe"), true);
  assert.equal(isPedanticLanguageReply(request, "yeah, this place feels haunted"), false);
  assert.equal(isPedanticLanguageReply({ ...request, human_text: "how do I spell haunted" }, "h-a-u-n-t-e-d"), false);
  assert.equal(hasUnpromptedGoldSrcCombatPivot(request, "it's haunted by old maps"), false);
  assert.equal(isSelfPraise("You're Clyde?", "Clyde"), false);
  assert.equal(hasUnpromptedIdentityLabel({ ...request, human_text: "these bots are annoying" }, "bots are annoying?"), false);
  assert.equal(echoesPlayerVerbatim({ ...request, human_text: "that was a typo lol" }, "that was a typo lol"), true);
  assert.equal(echoesPlayerVerbatim({ ...request, human_text: "that was a typo lol" }, "yeah, I figured"), false);
});
