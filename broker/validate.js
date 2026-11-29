"use strict";

// Post-generation checks. Each returns a short reason code; any reason means
// the candidate is rejected and the model gets one corrective retry.

const lib = require("./lib");
const { clean } = lib;
const { usesCatchphrase } = require("./prompt");
const { isGroundedGameplayReply } = require("./game_knowledge");
const { isDismissivePlayerReply } = require("./fallbacks");

// Invented callouts: "push B", "point C", "c6", "B-side". Allowed only when
// the human or the supplied event/state text already contains that callout.
function inventedCallout(line, req) {
  const supplied = `${clean(req.human_text, 280)} ${Array.isArray(req.events) ? req.events.join(" ") : ""}`;
  const patterns = [
    /\b(?:on|at|to|near|hold|holding|push|pushing|take|taking|watch|from|cover|covering)\s+(?:point\s+)?[B-E]\b/,
    /\b[A-E][1-9]\b/,
    /\bpoint\s+[A-E]\b/i,
    /\b[A-Ea-e][- ](?:site|side|long|short|main|ramp)\b/
  ];
  for (const re of patterns) {
    const m = line.match(re);
    if (m && !supplied.toLowerCase().includes(m[0].toLowerCase().replace(/^.*\s/, ""))) return true;
  }
  return false;
}

// "Alex's lookin for free merch", "Ye'd think Alex'd be helpin'": describing the player instead of answering them.
// A leading or trailing vocative ("Alex, ..." / "..., Alex") is fine.
function thirdPersonPlayer(line, humanName) {
  const words = clean(humanName, 48).split(/[^A-Za-z0-9]+/).filter(w => w.length >= 3);
  if (!words.length) return false;
  const name = `(?:${words.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`;
  const body = clean(line, 180).replace(new RegExp(`^${name}\\W*[,!:-]\\s*`, "i"), "").replace(new RegExp(`[,!-]\\s*${name}\\W*$`, "i"), "");
  return new RegExp(`\\b${name}(?:'s|'d|'ll| is| was| has| had| wants| needs| thinks| gonna| just| seems| keeps| must)\\b|\\b(?:think|tell|ask|guess|looks like|seems like|is|does|did|can|will)\\s+${name}\\b|\\b${name} here\\b`, "i").test(body);
}

const NAMES_ALLOWED_EVENTS = new Set(["player_chat", "voice_command", "admin_test", "killed_human", "killed_by_human"]);

// Real players are only named when the bot is answering or fighting that player.
function namesPlayerUnprompted(line, req) {
  if (NAMES_ALLOWED_EVENTS.has(clean(req.event, 48))) return false;
  const humans = [clean(req.human_name, 48)];
  for (const entry of Array.isArray(req.roster) ? req.roster : []) if (/\((?:human|real player)/i.test(entry)) humans.push(clean(entry, 60).replace(/\s*\(.*$/, ""));
  return humans.filter(n => n.length >= 3).some(n => {
    const words = n.split(/[^A-Za-z0-9]+/).filter(w => w.length >= 3);
    return words.some(w => new RegExp(`(?<![A-Za-z0-9])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![A-Za-z0-9])`, "i").test(line));
  });
}

// The server's brand (hostname before the first "|" or "-") only comes up when a player asks.
function namesServerUnprompted(line, req) {
  if (/\b(?:server|hostname|this place|where are we)\b/i.test(clean(req.human_text, 280))) return false;
  const brand = clean(req.hostname, 96).split(/\s[|\-]\s/)[0] || "";
  const words = brand.split(/[^A-Za-z0-9']+/).map(w => w.replace(/'s$/i, "")).filter(w => w.length >= 3 && !/^(?:the|and|server|servers|tf2|tfc|game|games|maps?)$/i.test(w));
  return words.some(w => new RegExp(`(?<![A-Za-z0-9])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![A-Za-z0-9])`, "i").test(line));
}

// Whole sentences in German/French ("Mein Freund ist verletzt, ich komme zu ihm!") instead of accented English.
function mostlyForeign(line) {
  const words = clean(line, 180).toLowerCase().match(/[a-zäöüßéèàç']+/g) || [];
  if (words.length < 4) return false;
  const foreign = new Set(["ich", "ist", "bin", "dir", "dich", "mich", "auf", "dem", "den", "und", "nicht", "hast", "du", "denn", "mehr", "zu", "ihm", "wie", "weit", "sofort", "komme", "weg", "das", "die", "der", "sind", "wir", "habe", "je", "suis", "vous", "nous", "est", "pas", "les", "une", "avec", "pour", "mais", "très"]);
  const hits = words.filter(w => foreign.has(w)).length;
  return hits >= 3 && hits / words.length > 0.3;
}

function copiesExample(line, character) {
  return lib.isNearDuplicate(line, character?.examples || []);
}

function binaryOnly(line) {
  return /^(?:(?:yes|no)[!?.]*\s*){1,4}$/i.test(clean(line, 60));
}

function validateLine(line, req, ctx) {
  const reasons = [];
  const { who, intent, knowledge, catchphrase, own, serverRecent, interactive } = ctx;
  const character = who?.character || {};
  const event = clean(req.event, 48);
  if (!line) return ["empty"];
  if (character.minimal === "binary") return binaryOnly(line) ? [] : ["binary_program_only_says_yes_or_no"];
  const minimal = character.minimal === "terse";

  if (!minimal && lib.isLowQuality(line)) reasons.push("low_quality");
  if (lib.isGenericHype(line)) reasons.push("canned_hype");
  if (!interactive && event !== "bot_chat" && lib.isUnpromptedRetort(line)) reasons.push("unprompted_retort");
  if (lib.isNearDuplicate(line, [...(own || []), ...(serverRecent || [])])) reasons.push("duplicate");
  if (copiesExample(line, character)) reasons.push("copied_example");
  const hasPhrase = usesCatchphrase(line, catchphrase?.phrases || []);
  if (hasPhrase && !catchphrase.allowed) reasons.push("catchphrase_overuse");
  if (!hasPhrase && lib.isCollapsedPhrase(line)) reasons.push("collapsed_phrase");
  if (lib.isSelfPraise(line, req.bot_name)) reasons.push("self_praise");
  // A bot named after a word its own character uses ("Doc" playing Medic) may say that word.
  const nameWord = clean(req.bot_name, 64).toLowerCase().replace(/[^a-z0-9 ]/g, "").trim();
  const charText = JSON.stringify(character).toLowerCase();
  const nameIsVocabulary = nameWord.length > 0 && nameWord.length <= 6 && new RegExp(`\b${nameWord}\b`).test(charText);
  if (!nameIsVocabulary && lib.addressesSelf(line, req.bot_name)) reasons.push("addresses_self");
  if (lib.isCannedAcknowledgement(line)) reasons.push("canned_acknowledgement");
  if (lib.hasKillPerspectiveError(event, line)) reasons.push("wrong_kill_perspective");
  if (lib.hasInventedPointReference(req, line)) reasons.push("invented_point_objective");
  if (inventedCallout(line, req)) reasons.push("invented_callout");
  const identityHit = lib.hasUnpromptedIdentityLabel(req, line);
  const robotOk = who?.robot && !/\b(?:bots?|human|ai|artificial)\b/i.test(line);
  const programOk = who?.packId === "ricochet" && !/\b(?:bots?|ai|artificial)\b/i.test(line);
  if (identityHit && !robotOk && !programOk && !knowledge) reasons.push("unprompted_identity_label");
  if (lib.isPedanticLanguageReply(req, line)) reasons.push("pedantic_language_reply");
  if (lib.echoesPlayerVerbatim(req, line)) reasons.push("parrots_player_verbatim");
  if (lib.hasRawTeamId(line)) reasons.push("raw_team_id");
  if (lib.isExcessivelyHostileGoldSrc(req, line)) reasons.push("excessive_goldsrc_hostility");
  if (lib.isOverusedGoldSrcPraise(req, line)) reasons.push("overused_nice_phrase");
  if (lib.missesPlayerCorrection(req, line)) reasons.push("missed_player_correction");
  if (intent === "bot_identity" && /what gave it away/i.test(line)) reasons.push("canned_identity_reply");
  if (isDismissivePlayerReply(req, line)) reasons.push("dismissive_player_reply");
  if (!isGroundedGameplayReply(req, intent, line)) reasons.push("not_grounded_in_gameplay_facts");
  if (!knowledge && !lib.matchesChatIntent(intent, line, req.human_text)) reasons.push("irrelevant_to_intent");
  if (interactive && thirdPersonPlayer(line, req.human_name)) reasons.push("talks_about_player_not_to_them");
  if (namesPlayerUnprompted(line, req)) reasons.push("unprompted_player_name");
  if (namesServerUnprompted(line, req)) reasons.push("unprompted_server_name");
  if (mostlyForeign(line)) reasons.push("foreign_language_sentence");
  if (/\b(?:as an ai|language model|i cannot|i can't assist|system prompt)\b/i.test(line)) reasons.push("assistant_voice");
  // Leaked reasoning or stage directions ("so I respond with some folksy humor:").
  if (/\b(?:so i(?:'ll)? (?:respond|reply|say)|i(?:'ll| will) (?:respond|reply) with|in character|as (?:the|a|my) character|my (?:response|reply)|(?:response|reply|answer)\s*:|folksy humor|their question is|the player (?:is|wants|asked))/i.test(line)) reasons.push("meta_narration");
  return reasons;
}

module.exports = { validateLine, inventedCallout, binaryOnly, thirdPersonPlayer };
