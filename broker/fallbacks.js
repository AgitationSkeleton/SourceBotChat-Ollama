"use strict";

// Conversation-intent hints and last-resort canned replies for human chat.
const { clean, classifyChatIntent, isNearDuplicate, addressesSelf } = require("./lib");

function conversationIntent(r) {
  if (clean(r.event, 48) !== "player_chat") return "";
  const intent = classifyChatIntent(r.human_text);
  if (intent === "greeting") return "The player greeted you. Briefly greet or acknowledge them; do not invent match events.";
  if (intent === "attention_complaint") return "The player says you are ignoring them. Directly acknowledge that you heard what they said, then respond tersely.";
  if (intent === "healing") return "The player is asking for healing. Directly acknowledge, accept, refuse, or complain about that request; do not advise them to heal themselves.";
  if (intent === "bot_identity") return "The player is asking whether you are real or a bot. Directly admit you are an in-game bot, then add at most a little character flavor.";
  if (intent === "custom_weapons") return "The player asks how to obtain custom weapons. Answer directly from your own perspective. Since no acquisition method was supplied, admit you have not figured it out or mention checking the server's help/menu. Do not say 'ask an admin' and never invent a command.";
  if (intent === "map_vote") return "The player is talking about voting to change the map. React to the map vote and any attached insult.";
  if (intent === "repetition_complaint") return "The player says you are repeating yourself. Directly acknowledge the repeated dialogue, deny it, or joke that your dialogue loop is stuck.";
  if (intent === "farewell") return "The player is leaving or saying goodbye. Briefly say goodbye, wish them well, or tell them to come back.";
  if (intent === "gratitude") return "The player thanked you. Acknowledge the thanks directly.";
  if (intent === "apology") return "The player apologized. Accept or dismiss the apology directly.";
  if (intent === "compliment") return "The player complimented someone or a play. Accept it, return it, or react directly without changing the subject.";
  if (intent === "arithmetic_question") return "The player asked simple arithmetic. Give the correct answer plainly; do not guess.";
  if (intent === "spelling_question") return "The player asked how to spell something. Spell or state the requested word directly; if unclear, say so.";
  if (intent === "bot_count_request") return "The player wants the bot count changed. Say that an admin or server command must do it; never claim you changed it.";
  if (intent === "population_question") return "The player asks whether real players are present or whether the server is dead. Use the human/bot counts in the Situation if given; never invent a count.";
  if (intent === "newcomer") return "The player says they are new or playing for the first time. Acknowledge that specifically and offer one brief relevant welcome or practical encouragement. Do not claim this is also your first time.";
  if (intent === "tenure_question") return "The player asks how long you have been here. Answer in character without inventing a specific number (for lore characters, 'forever' or 'lost count' is fine).";
  if (intent === "score_question") return "The player asks about a score or point count. Use the numbers in the Situation if they answer it; otherwise say to check the scoreboard. Never invent a number.";
  if (intent === "surroundings_question") return "The player asks what you can see. You have no visual telemetry: describe only the supplied map name and the general setting, without inventing specific scenery.";
  if (intent === "how_to_question") return "The player asked how to do something. Give one useful, game-relevant instruction or honestly say you do not know.";
  if (intent === "question") return "The player asked a question. Answer it directly or explicitly say you do not know. An unrelated taunt or generic acknowledgement is not an answer.";
  if (intent === "taunt") return "The player taunted you. Directly answer the taunt with a short comeback aimed at that player.";
  return "";
}

function freshFallback(options, priorLines) {
  const available = options.filter(line => !isNearDuplicate(line, priorLines));
  return available.length ? available[Math.floor(Math.random() * available.length)] : "";
}

function isDismissivePlayerReply(req, line) {
  if (clean(req.event, 48) !== "player_chat") return false;
  return /\b(?:say that another way|be more specific|i(?:'m| am) not following|you(?:'ll| will) have to explain|that made no sense|ask an admin|contact(?:ing)? (?:an? )?(?:admin|server help)|stop whining|are you done wasting my time|throws? (?:are |is )?(?:still )?way too high)\b/i.test(clean(line, 180));
}

function conversationalFallback(req, priorLines) {
  const text = clean(req.human_text, 180);
  const lower = text.toLowerCase();
  const name = clean(req.human_name, 32);
  let options = [];
  const botName = clean(req.bot_name, 64).toLowerCase();
  const saysBotName = botName && lower.replace(/[^a-z0-9 ]/g, " ").split(/\s+/).some(word => word.length >= 3 && botName.split(/[^a-z0-9]+/).includes(word));
  if (saysBotName && /\b(?:your|youre|you are)\b/.test(lower)) {
    options = ["yeah, that's me", "you got it", "correct", "that's my name"];
  } else if (/\b(?:typo|misspell|autocorrect)\b/.test(lower)) {
    options = ["yeah, I figured", "I knew what you meant", "happens to everyone", "didn't bother me"];
  } else if (/\b(?:haunt|haunted|scary|scared|creepy|cursed|spooky)\b/.test(lower)) {
    options = ["yeah, it kind of is", "this place does feel wrong", "I get that feeling too", "something about this place is off"];
  } else if (/\b(?:intense|crazy|chaos|chaotic|wild|busy|a lot going on)\b/.test(lower)) {
    options = ["yeah, it's getting hectic", "hard to track everything at once", "it got busy fast", "barely any room to breathe"];
  } else if (/\b(?:hard|difficult|tough)\b/.test(lower)) {
    options = ["yeah, that wasn't an easy angle", "fair, that was a rough spot", "I saw that, the angle was awkward", "you still nearly pulled it off"];
  } else if (/\b(?:good|well|better|winning|ahead)\b/.test(lower)) {
    options = ["yeah, you're holding up pretty well", "you've got a decent run going", "can't argue with the results", "keep that pace and you're fine"];
  } else if (/\b(?:look|watch|see|saw|notice)\b/.test(lower)) {
    options = ["I see it", "yeah, I noticed", "looking now", "I caught that too"];
  } else if (/\b(?:should|need to|try|stop|come|go|move|dodge|jump|aim)\b/.test(lower)) {
    options = ["I'll try it", "fair point", "yeah, I'm working on it", "all right, let me try that"];
  } else {
    // An empty response is better than a generic acknowledgement that ignores
    // what the player actually said. Understood intents still use the focused
    // branches above, and successful model generations are unaffected.
    options = [];
  }
  return freshFallback(options, priorLines);
}

const fallbackStopWords = new Set([
  "about", "actually", "again", "also", "are", "been", "being", "but", "can", "could", "did", "does", "for",
  "from", "get", "got", "had", "has", "have", "here", "how", "into", "just", "like", "more", "not", "really",
  "right", "some", "that", "the", "their", "them", "then", "there", "they", "this", "those", "too", "very",
  "was", "were", "what", "when", "where", "which", "who", "why", "will", "with", "would", "yeah", "yes", "you", "your",
  "change", "could", "describe", "every", "found", "instead", "map", "once", "playing", "think", "while"
]);

function playerTopic(text) {
  const correction = clean(text, 180).toLowerCase().match(/\b(?:wasn't|isn't|not)\b.*\b(?:was|is)\s+([a-z0-9']+)/);
  if (correction) return correction[1];
  const words = clean(text, 180).toLowerCase().match(/[a-z0-9']+/g) || [];
  return words.filter(word => word.length >= 3 && !fallbackStopWords.has(word)).slice(0, 1).join(" ");
}

function specificPlayerFallback(req, priorLines) {
  return conversationalFallback(req, priorLines);
}

function fallbackFor(req, intent, priorLines) {
  const requestedName = clean(req.human_name, 32);
  const name = addressesSelf(requestedName, req.bot_name) ? "" : requestedName;
  const game = clean(req.game, 32);
  if (intent === "greeting") return freshFallback([`hey${name ? ` ${name}` : ""}`, "hey, what's up?", "good to see someone", "yo", "hey there"], priorLines);
  if (intent === "attention_complaint") return freshFallback(["I hear you now", "yeah, I'm listening", "I caught that, go on", "all right, you've got my attention"], priorLines);
  if (intent === "bot_identity") return freshFallback([
    "yeah, I'm one of the server bots", "correct, I'm running on code", "not exactly flesh and blood",
    "you found me out, I'm a bot", "real enough to answer, but still software",
    "I'm a bot, though I thought that part was obvious", "all code over here",
    "no human behind this name", "digital through and through", "a bot with opinions, apparently"
  ], priorLines);
  if (intent === "healing") return freshFallback(["not your medic", "find the medic, I'm busy", "I can't heal you from here", "hold still and find some cover", "wrong class, sorry"], priorLines);
  if (intent === "custom_weapons") return freshFallback(["I never figured out the custom weapon setup", "not sure how this server hands those out", "I know they're here, not how you get them"], priorLines);
  if (intent === "map_vote") return freshFallback(["then start the vote", "I'll vote if everyone else is ready", "fine, put it to a vote", "depends what map comes next"], priorLines);
  if (intent === "repetition_complaint") return freshFallback(["yeah, I got stuck on that line", "fair, I said that already", "all right, new subject", "my dialogue loop slipped"] , priorLines);
  if (intent === "farewell") return freshFallback(["later", "see you next time", "gg, come back sometime", "take it easy"], priorLines);
  if (intent === "gratitude") return freshFallback(["no problem", "anytime", "sure thing", "yeah, of course"], priorLines);
  if (intent === "apology") return freshFallback(["you're fine", "all good", "forget it", "no worries"], priorLines);
  if (intent === "compliment") return freshFallback(["thanks", "not bad yourself", "I'll take it", "you noticed"], priorLines);
  if (intent === "arithmetic_question") {
    const problem = clean(req.human_text, 80).toLowerCase().match(/(-?\d+)\s*([+*x\/-])\s*(-?\d+)/);
    if (problem) {
      const left = Number(problem[1]), right = Number(problem[3]);
      const answer = problem[2] === "+" ? left + right : problem[2] === "-" ? left - right : problem[2] === "/" ? left / right : left * right;
      if (Number.isFinite(answer)) return String(answer);
    }
    return "I don't know";
  }
  if (intent === "spelling_question") {
    const request = clean(req.human_text, 120).toLowerCase();
    const wordMatch = request.match(/(?:spell(?:\s+the\s+word)?|word)\s+([a-z]{2,24})\??$/);
    if (wordMatch) return `${wordMatch[1]}: ${wordMatch[1].split("").join("-")}`;
    return "which word do you want spelled?";
  }
  if (intent === "bot_count_request") return freshFallback(["I can't change the bot count from in here", "that's controlled outside the match", "server settings handle that, not me"], priorLines);
  if (intent === "population_question") return freshFallback(["you're here, aren't you?", "quiet server, but not empty now", "looks like it's you and the bots right now"], priorLines);
  if (intent === "newcomer") return freshFallback(["first time? welcome in", "new here? you'll get the hang of it", "welcome, give it a few rounds", "first game? stick with it"], priorLines);
  if (intent === "tenure_question") return freshFallback(["I don't track how long I've been here", "honestly, I lost track", "long enough to stop counting", "I can't see my session time"], priorLines);
  if (intent === "score_question") return "check the scoreboard, I can't see your exact score";
  if (intent === "surroundings_question") return `I only know this is ${clean(req.map, 48) || "the current map"}; I can't inspect the whole layout`;
  if (intent === "how_to_question" && game === "ricochet") return freshFallback(["lock on, jump, then throw the disc", "keep moving and bank discs off the rails", "jump the gaps and aim your disc before throwing"], priorLines);
  if (intent === "how_to_question") return freshFallback(["I haven't worked that one out", "not sure how that works here", "I know the basics, not that part", "try it once and I'll watch"], priorLines);
  if (intent === "question") {
    const topic = playerTopic(req.human_text);
    return freshFallback(topic ? [
      `I don't know about ${topic}`, `not sure about ${topic}`, `I'd only be guessing about ${topic}`,
      `what makes you ask about ${topic}?`, `I haven't got an answer on ${topic}`
    ] : ["I honestly don't know", "not sure about that one", "I'd be guessing", "what do you think?"], priorLines);
  }
  if (intent === "taunt") return freshFallback(["keep talking", "save it for the next fight", "you done?", "prove it in the match", "big talk from over there"], priorLines);
  if (req.event === "voice_command") {
    const call = clean(req.human_text, 120).toLowerCase();
    if (/medic|healing/.test(call)) return freshFallback(["hold still", "coming", "I see you", "get behind cover first"], priorLines);
    if (/dispenser/.test(call)) return freshFallback(["putting one down", "give me a second", "over here by the dispenser", "find some metal first"], priorLines);
    if (/teleporter/.test(call)) return freshFallback(["I'll build one when I have metal", "teleporter coming up", "give me a safe spot for it"], priorLines);
    if (/sentry here/.test(call)) return freshFallback(["this spot's too exposed", "I'll set one up", "cover me while I build"], priorLines);
    if (/uber/.test(call)) return freshFallback(["not yet", "stay close", "ready when you are", "wait for my charge"], priorLines);
    if (/spy/.test(call)) return freshFallback(["check everyone", "where?", "watch our backs", "spy around here"], priorLines);
    if (/incoming|help/.test(call)) return freshFallback(["on my way", "hold there", "where are they?", "fall back to us"], priorLines);
    if (/thanks|good job|nice shot|cheers|positive/.test(call)) return freshFallback(["no problem", "anytime", "yeah yeah", "keep moving"], priorLines);
    if (/go|move|left|right/.test(call)) return freshFallback(["moving", "go ahead", "I'm with you", "lead the way"], priorLines);
    if (/\byes\b/.test(call)) return freshFallback(["right", "good", "then let's do it"], priorLines);
    if (/\bno\b|negative|jeers/.test(call)) return freshFallback(["fine", "your call", "then forget it"], priorLines);
    return freshFallback(["heard you", "right", "I'm with you", "what now?"], priorLines);
  }
  if (req.event === "player_chat" && ["tfc", "dmc", "ricochet", "hldm"].includes(game)) {
    return specificPlayerFallback(req, priorLines);
  }
  if (req.event === "player_chat") return conversationalFallback(req, priorLines);
  if (req.event === "admin_test") return freshFallback([
    "yeah, I can hear you", "I'm here", "loud and clear", "what is it?"
  ], priorLines);
  if (req.event === "killed_by_human") return freshFallback([
    "that was cheap", "fine, round two", "you caught me reloading", "enjoy it while it lasts",
    "that angle was filthy", "I walked right into that one", "you won't get that twice",
    "of course that hits me", "I need a rematch", "lag picked a great time to spike"
  ], priorLines);
  if (req.event === "killed_human") return freshFallback([
    "back to spawn", "sit down", "caught you sleeping", "that's one down", "wrong corner to peek",
    "you walked into that", "not your best fight", "try that route again", "too slow",
    "should've checked behind you"
  ], priorLines);
  if (req.event === "killed_by_bot") return freshFallback([
    "that camper got lucky", "fine, run it back", "I got caught out", "that was nonsense",
    "of course that connects", "I'll remember that angle", "not getting me twice",
    "I blame the lag", "that one was cheap", "next fight is mine"
  ], priorLines);
  if (req.event === "killed_bot") return freshFallback([
    "stay down", "caught you sleeping", "too slow", "wrong route", "back to spawn",
    "you walked into that", "that's one down", "check your corners", "not even close",
    "try the other doorway"
  ], priorLines);
  if (req.event === "ambient_chat") {
    if (game === "tfc") return freshFallback(["watch the entrances", "someone cover our flank", "save your grenades for the rush", "they keep taking the same route", "who's running defense?"], priorLines);
    if (game === "dmc") return freshFallback(["leave me some rockets", "watch the upper ledge", "someone took the armor again", "keep moving or get fragged", "I heard that teleporter"], priorLines);
    if (game === "ricochet") return freshFallback(["watch the rebound", "jump before the disc reaches you", "that rail is exposed", "try banking the next throw", "someone cover the far platform"], priorLines);
    if (game === "hldm") return freshFallback(["save me a battery", "watch the long hallway", "someone grabbed the launcher", "keep moving through the crossfire", "check the upper walkway"], priorLines);
    const map = clean(req.map, 64).toLowerCase();
    const mode = clean(req.mode, 64).toLowerCase();
    if (/^(?:4dm|4gg|4ig|4rdm)_/.test(map) || /deathmatch/.test(mode)) return "this map's turning into a meat grinder";
    if (/^inf_/.test(map) || /infection/.test(mode)) return "keep moving, they're closing in";
    if (/^(?:ctf|2mctf|4mctf)_/.test(map) || /\bctf\b|capture.?the.?flag/.test(mode)) return "watch the flag routes";
    if (/^(?:cp|pl|plr|tc|koth|dom)_/.test(map) || /control.?point|payload|domination/.test(mode)) return "watch the next objective";
    return "watch the flanks";
  }
  if (req.event === "round_won") return "gg, that round was ours";
  if (req.event === "round_lost") return "gg, that was rough";
  if (req.event === "round_stalemate") return "gg, nobody had that round";
  return "";
}

module.exports = { conversationIntent, fallbackFor, isDismissivePlayerReply, freshFallback };
