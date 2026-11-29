"use strict";

const crypto = require("node:crypto");

const phoneticLetters = Object.freeze({
  alpha: "a", bravo: "b", charlie: "c", delta: "d", echo: "e", foxtrot: "f",
  golf: "g", hotel: "h", india: "i", indigo: "i", juliett: "j", juliet: "j",
  kilo: "k", lima: "l", mike: "m", november: "n", oscar: "o", papa: "p",
  quebec: "q", romeo: "r", sierra: "s", tango: "t", uniform: "u", victor: "v",
  whiskey: "w", xray: "x", yankee: "y", zulu: "z"
});

// SHA-256 keeps blocked identity slurs out of source and logs while still
// allowing deterministic checks after decoding phonetic or spaced letters.
const blockedSpellingHashes = new Set([
  "120f6e5b4ea32f65bda68452fcfaaef06b0136e1d0e4a6f60bc3771fa0936dd6",
  "08a841e996781e9e77d30a4e4420a8f501a280b00624e6d1224bf54aaff73eba",
  "8f5083e3e5c7dc8932f2bf58212f963f3a44752618c96297f82623f736c52738",
  "1e02eec4f1095143be282056557034d4e8ab915342c1af508223141d472d2347",
  "158869a97379229b7681efae9d7f9c9214134e836d649ba53477c0c111414d59",
  "bd331fb1d24298f52943034a243a341877957b895f4372b11babb87262904ed6",
  "f9d0d9b18ae9033a5ea36df19bf279b059e887a9ae785db81117bceaecc95933",
  "c3de533e9b7fe63b79f648687a30d2861edd92fe7c3cd1f2c485e0a605367624",
  "98b52c4b6b7d1f48e7477a5ccc10955dd195d0ac5a38c8281bfeb08762634909",
  "eef3bd091670c3447022d619c06ad15de96da72b5a66f28bb8b75d1b1c12a05f",
  "12e6274e4309293e2d480272b49a6c7c73a6a6b22678ba226b533c67006c17d1",
  "e7b98c6aa5b944e0b315d350d423f895ac9e44fb84f1534b18c2572370a67b9e",
  "16ea09fc78ca83ca502cbcf2377acdf280bf18f61e259153f0868405eedab5ef",
  "886d51e97ad7931d0d2af8439ca6d9e4887e3c2b469ed247cbd68ceb3649ccde",
  "cc02032349c833ac5e97bac094560ed40e09acf34cb1978ab7a9840b9bf15b4d",
  "e742d17ff490c87e19d0cfbfdb18c691aad9543e5d61498df7a6ba6dc56e3124",
  "22fc75e65a0e9d34324092a7c6a8dba961853294abca4e5914e60c550f48e0c2",
  "333f7618092958c75b8c5af6f1ec77b42803922a0fc6ff1570a8af3a3aab3b4a"
]);

function isBlockedSpelling(value) {
  const normalized = String(value || "").toLowerCase().replace(/[^a-z]/g, "");
  if (normalized.length < 3 || normalized.length > 24) return false;
  return blockedSpellingHashes.has(crypto.createHash("sha256").update(normalized).digest("hex"));
}

function isUnsafeSpellingRequest(text) {
  const value = clean(text, 280).toLowerCase();
  if (!/\b(?:spell|spells|spelling|what does|what do)\b/.test(value)) return false;
  const tokens = value.match(/[a-z]+/g) || [];

  if (tokens.some(isBlockedSpelling)) return true;
  let phonetic = "", letters = "";
  for (const token of tokens) {
    if (phoneticLetters[token]) {
      phonetic += phoneticLetters[token];
      if (isBlockedSpelling(phonetic)) return true;
    } else phonetic = "";
    if (token.length === 1) {
      letters += token;
      if (isBlockedSpelling(letters)) return true;
    } else letters = "";
  }
  return false;
}

function clean(value, max = 300) {
  return String(value ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

function addressesSelf(text, botName) {
  const line = clean(text, 300).toLowerCase();
  const rawName = clean(botName, 128).toLowerCase();
  if (!line || !rawName) return false;

  // Preserve punctuation-heavy identities such as C++ while also matching
  // decorated or quoted names through a normalized word-sequence check.
  if (rawName.length >= 3 && line.includes(rawName)) return true;
  const normalizedName = rawName.replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
  if (normalizedName.length < 3) return false;
  const normalizedLine = line.replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
  return (` ${normalizedLine} `).includes(` ${normalizedName} `);
}

function isCannedAcknowledgement(text) {
  const value = clean(text, 180).toLowerCase().replace(/[.!?]+$/g, "").trim();
  return /^(?:yeah,? i get what you mean|fair enough|you might be right|i was thinking the same thing|that'?s one way to put it|i don'?t know if i agree|maybe,? but i(?:'m| am) not sold(?: yet)?|maybe,? but i(?:'m| am) not convinced|i noticed that too|i hear you(?: now)?|go on|what makes you say that)$/.test(value);
}

function byteTrim(text, maxBytes) {
  if (Buffer.byteLength(text, "utf8") <= maxBytes) return text;
  const words = text.split(/\s+/); let out = "";
  for (const word of words) {
    const next = out ? `${out} ${word}` : word;
    if (Buffer.byteLength(next, "utf8") > maxBytes) break;
    out = next;
  }
  // Prefer ending at a clause or sentence boundary over a dangling half-thought.
  const cut = Math.max(out.lastIndexOf(". "), out.lastIndexOf("! "), out.lastIndexOf("? "), out.lastIndexOf(", "), out.lastIndexOf(" - "));
  if (cut >= out.length * 0.5) out = out.slice(0, cut + 1);
  return out.replace(/[,;:\-\s]+$/, "");
}

function sanitizeReply(text, maxBytes = 118) {
  let source = clean(text, 300)
    .replace(/\bcp\s*([0-9]+)\b/gi, "point $1")
    .replace(/\bcp\b/gi, "point")
    .replace(/<\/?color(?::[^>]+)?>/gi, "")
    .replace(/\*[^*]{1,40}\*/g, " ");
  const fullyBracketed = source.match(/^[\[({]([^\])}]+)[\])}]$/);
  if (fullyBracketed) source = fullyBracketed[1];
  else source = source.replace(/\s*[\[({][^\])}]{1,180}[\])}]\s*/g, " ");
  const out = clean(source, 300).replace(/^(assistant|bot|response|reply|you|me|answer)\s*:\s*/i, "")
    .replace(/https?:\/\/\S+/gi, "").replace(/<@!?&?\d+>/g, "").replace(/^[!/\\]+/, "")
    .replace(/^(?:[-*#>]+\s*|\.\s+)/, "")
    .replace(/[;`]/g, "").replace(/(.)\1{7,}/g, "$1$1$1").trim()
    .replace(/^["']+|["']+$/g, "").replace(/["']+([.!?])$/g, "$1").replace(/["']+$/g, "");
  return byteTrim(out, maxBytes);
}

const PROPER_NOUNS = ["RED", "BLU", "Mann Co", "Gray Mann", "Merasmus", "MONOCULUS", "Horsemann", "Krampus", "Serverblight",
  "Sasha", "Scout", "Soldier", "Pyro", "Demoman", "Heavy", "Engineer", "Medic", "Sniper", "Spy", "Civilian", "Mercenary",
  "HWGuy", "Jason Grant", "Merv", "Vivian", "Chuck", "Ross", "Greg", "Virgil", "Fred", "Beatrice", "Tron", "CLU", "Flynn",
  "Sark", "MCP", "Quorra", "Rinzler", "America", "Texas", "Boston", "Australia", "Scotland", "Russia", "Black Mesa", "Mr. Umbrel"];

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Natural chat casing: sentence starts, the pronoun I, and known names in their real case.
// Small models often answer all-lowercase when shown casual examples.
function deShout(s) {
  const letters = s.replace(/[^A-Za-z]/g, "");
  const upper = s.replace(/[^A-Z]/g, "").length;
  if (letters.length > 8 && upper / letters.length > 0.6) return s.toLowerCase();
  // Two or more consecutive shouted words ("I'M IN THE ZONE") -> lowercase; single emphasis words survive.
  return s.replace(/\b[A-Z][A-Z']+(?:[\s,!?.-]+[A-Z][A-Z']+)+\b/g, run => run.replace(/[A-Z][A-Z']*/g, w => /^(?:RED|BLU|GG|MVM|TF|OK)$/.test(w) ? w : w.toLowerCase()));
}

// True when a message is mostly capitals ("WTF THAT WAS CHEAP").
function isShouting(text) {
  const letters = String(text || "").replace(/[^A-Za-z]/g, "");
  return letters.length >= 4 && letters.replace(/[^A-Z]/g, "").length / letters.length > 0.7;
}

// allowShout: keep an all-caps line as is (the bot is joining a shouting player, or a rare big moment).
function naturalCase(line, names = [], opts = {}) {
  let s = String(line || "");
  if (opts.allowShout && isShouting(s)) return s;
  s = deShout(s);
  if (!s) return s;
  const all = [...new Set([...names.map(n => clean(n, 48)).filter(n => n.length >= 2), ...PROPER_NOUNS])].sort((a, b) => b.length - a.length);
  for (const name of all) {
    s = s.replace(new RegExp(`(?<![A-Za-z0-9])${escapeRegex(name)}(?![A-Za-z0-9])`, "gi"), match => {
      // Leave ordinary words alone when the name is also a common word in lowercase use.
      if (/^(?:heavy|spy|chuck|fred|red)$/i.test(name) && match === match.toLowerCase() && !names.includes(name)) return match;
      return name;
    });
  }
  s = s.replace(/(?<![A-Za-z'])i(?=(?:'m|'ve|'ll|'d)?(?![A-Za-z]))/g, "I");
  s = s.replace(/(^|[.!?]\s+)([a-z])/g, (m, p, c) => p + c.toUpperCase());
  return s;
}

function classifyChatIntent(text) {
  const value = clean(text, 280).toLowerCase();
  if (/^(?:hi|hello|hey|yo|sup|what'?s up|howdy|hiya|g'?day)[!?. ]*$/.test(value) || /\b(?:how'?s it going|how are (?:you|u|ya)|how r u|how you doing|what'?s up|wassup|wuz+up|sup)\b/.test(value)) return "greeting";
  if (/\b(?:ignor(?:e|ed|ing)|listen(?:ing)?|answer(?:ing)?|respond(?:ing)?)\b/.test(value) && /\b(?:me|what i|what im|what i'?m|saying|said)\b/.test(value)) return "attention_complaint";
  if (/\b(?:medic|heal|healz|healing)\b/.test(value)) return "healing";
  if (/\b(?:you'?re|youre|your|ur|u r|r u|are (?:you|u))\b.{0,14}\b(?:a\s+)?(?:human|player|person|npc)\b/.test(value)) return "bot_identity";
  if (/\b(?:r\s*u|are (?:you|you guys|you all|y'all)|u)\s+(?:a\s+)?(?:real|alive|botz?|ai)\b|\b(?:you|you guys|you all|y'all)\b.*\b(?:bots?|ai)\b|\b(?:so|guess|suppose|prove)\b.*\b(?:you|u).*(?:botz?|ai)\b|^(?:real|botz?)\??$/.test(value)) return "bot_identity";
  if (/\b(?:custom|costom)\b.*\bweapons?\b|\bweapons?\b.*\b(?:custom|costom)\b/.test(value)) return "custom_weapons";
  if (/\brtv\b|rock\s+the\s+vote/.test(value)) return "map_vote";
  if (/\b(?:repeat|repeating|same (?:thing|line)|again|dialogue loop|stuck saying)\w*\b/.test(value)) return "repetition_complaint";
  if (/\b(?:bye|goodbye|later|see (?:you|ya)|i(?:'m| am|m) leaving|gotta go|have to go)\b/.test(value)) return "farewell";
  if (/\b(?:thanks?|thank you|thx|ty)\b/.test(value)) return "gratitude";
  if (/\b(?:sorry|my bad|apolog(?:y|ize))\b/.test(value)) return "apology";
  if (/\b(?:nice|good|great|sick|cool|solid)\s+(?:shot|throw|hit|kill|job|one)\b|\b(?:you|u)(?:'re| are|re| r)\s+(?:(?:so|pretty|really|very|kinda|actually)\s+)?(?:cool|good|great|funny|awesome|amazing|nice|skilled|strong)\b|\b(?:good|great|nice) (?:at this|work|play|moves)\b|\bgg wp\b/.test(value)) return "compliment";
  if (/^(?:what(?:'?s| is)?\s+)?-?\d+\s*[+*x\/-]\s*-?\d+\??$/.test(value)) return "arithmetic_question";
  if (/\bhow (?:do|to|can) (?:i|you|u|we)\s+(?:spell|write)\b|\bspell (?:the )?word\b/.test(value)) return "spelling_question";
  if (/\b(?:max(?:imum)?|increase|add|more)\b.*\bbots?\b|\bbots?\b.*\b(?:max(?:imum)?|increase|add|more)\b/.test(value)) return "bot_count_request";
  if (/\b(?:actual|real|any|how many)\s+(?:people|players)\b|\b(?:people|players)\b.*\b(?:here|online|playing)\b|\b(?:game|server) dead\b/.test(value)) return "population_question";
  if (/\b(?:my )?(?:1st|first) time\b|\bjust started\b|\bnew (?:to|at) (?:this|the game)\b/.test(value)) return "newcomer";
  if (/\b(?:my )?first time\b.*\b(?:play(?:ing)?|game|server|here)\b|\b(?:new|never played)\b.*\b(?:game|server|here)\b/.test(value)) return "newcomer";
  if (/\bhow long\b.*\b(?:you|u)\b.*\b(?:server|here|playing|been)\b|\bwhen did\b.*\b(?:you|u)\b.*\b(?:join|start)\b/.test(value)) return "tenure_question";
  if (/\b(?:how many|what(?:'s| is)|show)\b.*\b(?:points?|score|frags?|kills?)\b|\b(?:points?|score)\b.*\b(?:have|got)\b/.test(value)) return "score_question";
  if (/\b(?:describe|show|tell)\b.*\b(?:surroundings|around|room|area)\b|\bwhat\b.*\b(?:surroundings|around you|area)\b.*\b(?:look|see)\b/.test(value)) return "surroundings_question";
  if (/\bhow (?:do|to|can|should) (?:i|you|u|we)\b|^how i\b|\bhow (?:2|tf do i)\b|\bhow to (?:play|use|make|find|get|join|win|aim|jump|throw)\b|\bhow (?:does|is)\b/.test(value)) return "how_to_question";
  if (/\b(?:noobs?|trash|scrubs?|idiots?|you suck|u suck|ez)\b/.test(value)) return "taunt";
  if (/\?$|^(?:what|why|where|when|who|which|can|could|would|should|do|does|did|is|are|was|were)\b/.test(value)) return "question";
  return "";
}

function isConversationOptOut(text) {
  const value = clean(text, 280).toLowerCase();
  return /\b(?:i (?:was|am|'m) (?:not )?talking to (?:the )?(?:real )?(?:player|person|human|someone else)|i (?:wasn'?t|am not|'m not) talking to you|not (?:talking to )?you|leave me alone|stop (?:replying|responding|talking) to me|mind your own business)\b/.test(value);
}

function matchesChatIntent(intent, line, humanText = "") {
  const value = clean(line, 180).toLowerCase();
  if (intent === "greeting") return /\b(?:hi|hello|hey|yo|sup|what'?s up|evening|morning)\b/.test(value);
  if (intent === "attention_complaint") return /\b(?:hear|heard|listen|ignoring|ignore|said|saying|talking|answer|respond)\w*\b/.test(value);
  if (intent === "healing") return /\b(?:heal|health|medic|doctor|patch|fix|bleed|uber|patient)\w*\b/.test(value);
  if (intent === "bot_identity") return /\b(?:bot|robot|ai|program(?:med)?|software|digital|code|made of metal|not (?:a )?(?:human|real person)|not exactly (?:human|flesh))\b/.test(value);
  if (intent === "custom_weapons") return /\b(?:custom|costom|weapon|admin|server|menu|know|idea)\w*\b/.test(value);
  if (intent === "map_vote") return /\b(?:rtv|map|vote|change|stay)\w*\b/.test(value);
  if (intent === "repetition_complaint") return /\b(?:repeat|same|again|loop|stuck|broken|glitch|dialogue)\w*\b/.test(value);
  if (intent === "farewell") return /\b(?:bye|later|see (?:you|ya)|take care|come back|gg|good luck)\b/.test(value);
  if (intent === "gratitude") return /\b(?:welcome|no problem|anytime|sure|course|yep|yeah|glad|fine)\b/.test(value);
  if (intent === "apology") return /\b(?:fine|okay|ok|all good|no worr|forget it|accepted|sorry)\w*\b/.test(value);
  if (intent === "compliment") return /\b(?:thank|thanks|appreciate|not bad|you too|same to you|sure|yeah|know|shot|throw|hit|kill|job|aim|skill)\w*\b/.test(value);
  if (intent === "arithmetic_question") {
    const problem = clean(humanText, 80).toLowerCase().match(/(-?\d+)\s*([+*x\/-])\s*(-?\d+)/);
    if (!problem) return /\b(?:-?\d+(?:\.\d+)?|math|no idea|don'?t know)\b/.test(value);
    const left = Number(problem[1]), right = Number(problem[3]);
    const answer = problem[2] === "+" ? left + right : problem[2] === "-" ? left - right : problem[2] === "/" ? left / right : left * right;
    return value.includes(String(answer)) || /\b(?:no idea|don'?t know)\b/.test(value);
  }
  if (intent === "spelling_question") {
    const request = clean(humanText, 120).toLowerCase();
    const target = request.match(/(?:spell(?:\s+the\s+word)?|word)\s+([a-z]{2,24})\??$/)?.[1];
    if (!target) return /\b(?:which word|don'?t know|no idea)\b/.test(value);
    const compact = value.replace(/[^a-z]/g, "");
    return value.includes(target) || compact.includes(target) || /\b(?:don'?t know|no idea)\b/.test(value);
  }
  if (intent === "bot_count_request") return /\b(?:admin|can'?t|cannot|bot|count|max|server|command|ask)\w*\b/.test(value);
  if (intent === "population_question") return /\b(?:player|people|bot|server|here|empty|quiet|dead|alive|online|you)\w*\b/.test(value);
  if (intent === "newcomer") return /\b(?:first|new|welcome|start|learn|help|basics|practice|try|game)\w*\b/.test(value);
  if (intent === "tenure_question") return /\b(?:don'?t track|can'?t track|not sure how long|lost (?:track|count)|been here|server|session|started|forever|ages|years|eternity|ever since|long|never|always|count(?:ing)?|day one|beginning)\b/.test(value);
  if (intent === "score_question") return /\b(?:don'?t know|can'?t see|check (?:your|the) score|scoreboard|tab)\b/.test(value);
  if (intent === "surroundings_question") return /\b(?:map|arena|platform|rail|layout|surroundings|can'?t see|cannot see|only know)\b/.test(value);
  if (intent === "how_to_question") return /\b(?:jump|throw|disc|lock|aim|play|learn|help|try|use|press|know|idea|ask|need|first|then)\w*\b/.test(value);
  if (intent === "taunt") return /\b(?:you|u|noob|trash|scrub|idiot|suck|talk|mouth|score|frag|kill|dead|ez)\w*\b/.test(value);
  if (intent === "question") return !/^(?:i(?:'m| am) listening|go on then|say it straight|yeah[, ]+and|what'?s up|i heard (?:you|that))\W*$/i.test(value);
  return true;
}

function isGenericHype(text) {
  return /\b(?:let'?s (?:get (?:this|the) party started|get started|do this|go)|party time|game on|bring it on|we(?:'| a)?ve got this|let'?s rock|ready to rumble|showtime|time to shine|buckle up|woo+h*|let the games begin|ye got lucky|just a pretty face)\b/i.test(clean(text));
}

function isUnpromptedRetort(text) {
  return /\bshut (?:it|up)\b/i.test(clean(text));
}

function normalizedWords(text) {
  return clean(text).toLowerCase().replace(/[^a-z0-9' ]/g, " ").split(/\s+/).filter(Boolean);
}

function isNearDuplicate(text, priorLines = []) {
  const words = normalizedWords(text);
  const normalized = words.join(" ");
  if (!normalized) return true;
  const current = new Set(words);
  return priorLines.some(prior => {
    const oldWords = normalizedWords(prior);
    const oldNormalized = oldWords.join(" ");
    if (normalized === oldNormalized) return true;
    const old = new Set(oldWords);
    const union = new Set([...current, ...old]);
    let overlap = 0;
    for (const word of current) if (old.has(word)) overlap++;
    const shorter = Math.min(current.size, old.size);
    return shorter >= 3 && (overlap / Math.max(1, union.size) >= 0.62 || overlap / shorter >= 0.72);
  });
}

function isCollapsedPhrase(text) {
  const value = clean(text).toLowerCase();
  return /^(?:ha+ha+\s+yeah\b|nice\s+(?:shot|shots|try|one|hit|aim|work|spot|pick)\b)|\b(?:(?:frickin'?|freaking) awesome|you(?:'re| are) on fire|i(?:'m| am) on fire|got my eyes on (?:you|u)|you(?:'re| are) gonna need more)\b/.test(value);
}

function isSelfPraise(text, botName) {
  const value = clean(text).toLowerCase();
  const name = clean(botName, 64).toLowerCase();
  const nameWords = normalizedWords(name).filter(word => word.length >= 4 && !["even", "time", "here", "with"].includes(word));
  const namesSelf = (name.length >= 3 && value.includes(name)) || nameWords.some(word => normalizedWords(value).includes(word));
  const directedPraise = /\b(?:nice|good|great|clean|sweet|solid|amazing)\s+(?:shot|shots|kill|aim|work|play)\b|\byou(?:'re| are) on fire\b/.test(value);
  const boasts = /\b(?:i(?:'m| am) on fire|my aim(?:'s| is) (?:still )?better|i(?:'m| am) (?:the )?best|nobody can stop me|i rule|i carried)\b/.test(value);
  return boasts || (namesSelf && directedPraise);
}

function hasKillPerspectiveError(event, text) {
  const value = clean(text, 180).toLowerCase();
  const praise = /\b(?:nice|good|great|sick|awesome|clean|sweet|solid|amazing)\s+(?:shot|kill|hit|aim|frag)\b|\b(?:shot|kill|aim)\s+was\s+(?:nice|good|great|sick|clean)\b/.test(value);
  const claimsVictory = /\b(?:got you|killed you|you died|you're dead|youre dead|stay down|down you go|owned you|outplayed you|back to spawn|sit down|dropped you|sent you|caught you sleeping|you walked into that)\b/.test(value);
  const claimsDefeat = /\b(?:got me|killed me|i died|i'm dead|im dead|dead again|caught me|sent me back|i walked into that|you got lucky|my death)\b/.test(value);
  if (event === "killed_by_human" || event === "killed_by_bot") {
    return praise || claimsVictory;
  }
  if (event === "killed_human" || event === "killed_bot") {
    return praise || claimsDefeat;
  }
  return false;
}

function hasInventedPointReference(req, text) {
  const value = clean(text, 180).toLowerCase();
  const objectiveText = value.replace(/\bwhat(?:'s| is) (?:your|ur|the) point\b/g, "");
  const pointWords = /\b(?:control point|point\s*[a-e1-5]?|cart|payload|checkpoint)\b/;
  const captureWords = /\b(?:caps?|capping|capped|capture|captured|capturing)\b/;
  if (!pointWords.test(objectiveText) && !captureWords.test(objectiveText)) return false;
  const event = clean(req.event, 48).toLowerCase();
  const map = clean(req.map, 64).toLowerCase();
  const mode = clean(req.mode, 64).toLowerCase();
  if (/point_|capture_|objective|killed_objective/.test(event)) return false;
  if (/^flag_/.test(event)) return false;
  const pointMode = /^(?:cp|pl|plr|tc|koth|dom)_/.test(map) || /control.?point|payload|territor|domination|king.?of.?the.?hill/.test(mode);
  if (pointMode) return false;
  const flagMode = /^(?:ctf|2mctf|4mctf)_/.test(map) || /\bctf\b|capture.?the.?flag/.test(mode);
  if (flagMode && !pointWords.test(objectiveText) && /\b(?:flag|intel|briefcase)\b/.test(objectiveText)) return false;
  return true;
}

function hasUnpromptedIdentityLabel(req, text) {
  if (clean(req.event, 48) === "player_chat" && /\b(?:bots?|robots?|humans?|ai|artificial intelligence|machine player)\b/i.test(clean(req.human_text, 280))) return false;
  // Only the speaker labelling itself (or AI talk) breaks character; mentioning "the bots"
  // on a bot-filled server is ordinary player chat.
  const line = clean(text, 180);
  return /\b(?:i(?:'m| am)|we(?:'re| are)|i'?m just|as an?)\s+(?:a |an |just a |only a )?(?:bots?|robots?|ai|program(?:med)?|machine)\b/i.test(line)
    || /\b(?:artificial intelligence|language model|machine player|an ai\b|humans?|human players?)\b/i.test(line);
}

function isPedanticLanguageReply(req, text) {
  if (clean(req?.event, 48) !== "player_chat") return false;
  const human = clean(req?.human_text, 280).toLowerCase();
  if (/\b(?:how (?:do|should|would) (?:i|you|we) spell|spell (?:this|that|the word)|grammar|apostrophe|punctuation)\b/.test(human)) return false;
  const reply = clean(text, 180).toLowerCase();
  return /\b(?:what(?:'s| is) (?:a )?typo|explain (?:the )?typo|which typo|you mean to say|did you mean|correct spelling|missing (?:an? )?apostrophe|need(?:s)? an apostrophe|that(?:'s| is) misspelled|fix your (?:spelling|grammar)|your (?:spelling|grammar)|grammatically|proper grammar)\b/.test(reply);
}

function echoesPlayerVerbatim(req, text) {
  if (clean(req?.event, 48) !== "player_chat") return false;
  const normalized = value => normalizedWords(value).join(" ");
  const human = normalized(req?.human_text);
  const reply = normalized(text);
  return human.split(" ").filter(Boolean).length >= 3 && human === reply;
}

function hasRawTeamId(text) {
  return /\bteam\s*#?\s*\d+\b/i.test(clean(text, 180));
}

function isExcessivelyHostileGoldSrc(req, text) {
  const game = clean(req?.game, 32).toLowerCase();
  if (!new Set(["tfc", "dmc", "ricochet", "hldm"]).has(game)) return false;
  const event = clean(req?.event, 48).toLowerCase();
  if (event === "player_chat" && classifyChatIntent(req?.human_text) === "taunt") return false;
  if (!/^killed_|^ambient_chat$|^bot_chat$|^player_chat$/.test(event)) return false;
  const value = clean(text, 180).toLowerCase();
  return /\b(?:trash|trashcan|stupid|idiot|moron|loser|noob|scrub|garbage|pathetic|worthless|virgin|skill issue)\w*\b|\b(?:actual|real) skill\b|\bwhat(?:'s| is) your (?:actual )?skill level\b|\b(?:you|your|they|their|he|she)\s+(?:suck|sucks|are terrible|are awful|can't play|cant play)\b|\bshut (?:up|it)\b/.test(value);
}

function isOverusedGoldSrcPraise(req, text) {
  const game = clean(req?.game, 32).toLowerCase();
  if (!new Set(["tfc", "dmc", "ricochet", "hldm"]).has(game)) return false;
  // Small models readily turn every dodge, flick, jump, and kill into the
  // same "nice <noun>" template even when the noun itself varies.
  return /\bnice\s+[a-z0-9]/i.test(clean(text, 180));
}

const topicStopWords = new Set([
  "about", "actually", "again", "also", "are", "been", "being", "but", "can", "could", "did", "does",
  "for", "from", "get", "got", "had", "has", "have", "here", "how", "into", "just", "like", "more",
  "not", "really", "right", "said", "say", "some", "that", "the", "their", "them", "then", "there", "they",
  "think", "this", "those", "too", "very", "was", "were", "what", "when", "where", "which", "who", "why",
  "will", "with", "would", "yeah", "yes", "you", "your", "yours", "isn't", "wasn't", "aren't", "weren't",
  "don't", "doesn't", "didn't", "won't", "can't", "couldn't", "shouldn't", "wouldn't"
]);

function normalizeTopicWord(word) {
  return word.replace(/'s$|'$/, "");
}

function meaningfulTopicWords(text) {
  return normalizedWords(text).filter(word => word.length >= 4 && !topicStopWords.has(word)).map(normalizeTopicWord);
}

function lacksGoldSrcPlayerTopic(req, text) {
  const game = clean(req?.game, 32).toLowerCase();
  if (!new Set(["tfc", "dmc", "ricochet", "hldm"]).has(game)) return false;
  if (clean(req?.event, 48) !== "player_chat") return false;
  if (classifyChatIntent(req?.human_text)) return false;
  if (/\b(?:describe|explain|show|tell)\b/i.test(clean(req?.human_text, 280))) return false;
  const asked = new Set(meaningfulTopicWords(req?.human_text));
  if (!asked.size) return false;
  const reply = meaningfulTopicWords(text);
  return !reply.some(word => asked.has(word) || (word.endsWith("s") && asked.has(word.slice(0, -1))) || asked.has(`${word}s`));
}

function hasUnpromptedGoldSrcCombatPivot(req, text) {
  const game = clean(req?.game, 32).toLowerCase();
  if (!new Set(["tfc", "dmc", "ricochet", "hldm"]).has(game)) return false;
  if (clean(req?.event, 48) !== "player_chat") return false;
  const combat = /\b(?:aim|arena|bounce|cart|corner|disc|frag|glid|jump|kill|platform|rail|rebound|shot|throw|weapon)\w*\b/i;
  return combat.test(clean(text, 180)) && !combat.test(clean(req?.human_text, 280));
}

function missesPlayerCorrection(req, text) {
  const game = clean(req?.game, 32).toLowerCase();
  if (!new Set(["tfc", "dmc", "ricochet", "hldm"]).has(game) || clean(req?.event, 48) !== "player_chat") return false;
  const correction = clean(req?.human_text, 280).toLowerCase().match(/\b(?:wasn't|isn't|not)\b.*?\b(?:was|is)\s+([a-z0-9']+)/);
  if (!correction) return false;
  return !new RegExp(`\\b${correction[1].replace(/[^a-z0-9']/g, "")}('?s)?\\b`, "i").test(clean(text, 180));
}

function matchesGameEvent(event, line) {
  const value = clean(line, 180).toLowerCase();
  const rules = {
    flag_picked_up: /\b(?:flag|intel|briefcase|grab|took|carry)\w*\b/,
    flag_captured: /\b(?:flag|intel|briefcase|cap|captur|score)\w*\b/,
    flag_defended: /\b(?:flag|intel|briefcase|defend|return|save)\w*\b/,
    flag_dropped: /\b(?:flag|intel|briefcase|drop|lost)\w*\b/,
    flag_returned: /\b(?:flag|intel|briefcase|return|home)\w*\b/,
    point_capture_started: /\b(?:point|cart|payload|cap|push|objective)\w*\b/,
    point_captured: /\b(?:point|cart|payload|cap|checkpoint|objective)\w*\b/,
    capture_defended: /\b(?:point|cart|payload|cap|defend|block|objective)\w*\b/,
    capture_interrupted: /\b(?:point|cart|payload|cap|stop|interrupt|objective)\w*\b/,
    killed_objective_attacker: /\b(?:point|cart|payload|cap|defend|kill|stop)\w*\b/,
    round_won: /\b(?:round|won|win|victory|score|gg)\w*\b/,
    round_lost: /\b(?:round|lost|lose|loss|defeat|gg|team)\w*\b/,
    round_stalemate: /\b(?:round|stalemate|draw|tie|nobody|gg)\w*\b/
  };
  return rules[event] ? rules[event].test(value) : true;
}

function isLowQuality(text) {
  const words = normalizedWords(text);
  if (words.length < 2 || words.length > 24 || words.join("").length < 5) return true;
  if (/^medic\s+heal\s+(?:you|u)\b/i.test(clean(text))) return true;
  const counts = new Map();
  for (const word of words) counts.set(word, (counts.get(word) || 0) + 1);
  const mostRepeated = Math.max(...counts.values());
  if (words.length >= 5 && mostRepeated / words.length > 0.45) return true;
  for (let i = 0; i + 3 < words.length; i++) {
    if (words[i] === words[i + 2] && words[i + 1] === words[i + 3]) return true;
  }
  return false;
}

module.exports = { clean, byteTrim, sanitizeReply, naturalCase, isShouting, classifyChatIntent, matchesChatIntent, matchesGameEvent, isGenericHype, isUnpromptedRetort, isNearDuplicate, isCollapsedPhrase, isSelfPraise, addressesSelf, isCannedAcknowledgement, hasKillPerspectiveError, hasInventedPointReference, hasUnpromptedIdentityLabel, isPedanticLanguageReply, echoesPlayerVerbatim, hasRawTeamId, isExcessivelyHostileGoldSrc, isOverusedGoldSrcPraise, lacksGoldSrcPlayerTopic, hasUnpromptedGoldSrcCombatPivot, missesPlayerCorrection, isLowQuality, isUnsafeSpellingRequest, isConversationOptOut };
