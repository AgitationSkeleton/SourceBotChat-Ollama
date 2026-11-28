"use strict";

// Narrow, exact factual questions answered from live data without a model
// call. Anything not matched falls through to normal generation, which also
// sees the same data in its Situation block.

const { clean } = require("./lib");
const { className, num, fmtTime, teamScores } = require("./situation");

function answer(r) {
  if (r.event !== "player_chat") return null;
  const q = clean(r.human_text, 280).toLowerCase().replace(/[?!.]+$/, "").trim();
  const hostname = clean(r.hostname, 96);
  const mode = clean(r.mode, 48);
  if (/^(?:what(?: is|'s|s) (?:the |this )?(?:server(?: name)?|hostname)|what server (?:is this|are we on)|server name)$/.test(q))
    return hostname ? `this is ${hostname}` : null;
  if (/^(?:what(?: is|'s|s) (?:the |this )?map|what map (?:is this|are we on)|map name)$/.test(q))
    return r.map ? `we're on ${clean(r.map, 64)}` : null;
  if (/^(?:what(?: is|'s|s) (?:the |this )?(?:game ?mode|mode)|what (?:game ?mode|mode) (?:is this|are we playing))$/.test(q))
    return mode && !/^(?:unknown|\d+)$/i.test(mode) ? `it's ${mode}` : null;
  if (/^(?:how much time(?: is)? left|time ?left|how long(?: is)? left(?: on (?:the|this) map)?)$/.test(q)) {
    const t = fmtTime(r.time_left);
    return t ? `about ${t} left on this map` : null;
  }
  if (/^(?:what(?: is|'s|s) the score|score|who(?: is|'s|s) winning)$/.test(q)) {
    const s = teamScores(r);
    if (s) return `score's ${s}`;
    const leader = clean(r.leader_name, 48), ls = num(r.leader_score);
    return leader && ls !== null ? `${leader} is on top with ${ls}` : null;
  }
  if (/^how many (?:people|players|humans|real players)(?: are)? (?:here|on|online|playing)$/.test(q)) {
    const h = num(r.humans);
    return h !== null ? `${h} real player${h === 1 ? "" : "s"} right now, counting you` : null;
  }
  if (/^how many bots(?: are)?(?: here| on| online)?$/.test(q)) {
    const b = num(r.bots);
    return b !== null ? `${b} bots, me included` : null;
  }
  const cls = /^what class (am i|are you)$/.exec(q);
  if (cls) {
    const self = cls[1] === "are you";
    const name = className(r, self ? r.bot_class : r.human_class, self ? r.bot_role : r.human_role);
    return name ? `${self ? "i'm" : "you're"} ${name.toLowerCase()}` : null;
  }
  const score = /^how many (frags|kills|points) do (i|you) have$/.exec(q);
  if (score) {
    const self = score[2] === "you";
    const value = score[1] === "points" ? num(self ? r.bot_points : r.human_points) : num(self ? r.bot_frags : r.human_frags);
    const unit = score[1] === "points" ? "point" : score[1].replace(/s$/, "");
    return value === null ? null : `${self ? "i've" : "you've"} got ${value} ${unit}${value === 1 ? "" : "s"}`;
  }
  const target = /^how many points does (.+) have$/.exec(q);
  if (target) {
    const name = clean(r.score_target, 64);
    const points = num(r.target_points);
    return name.toLowerCase() === target[1] && points !== null ? `${name} has ${points} ${points === 1 ? "point" : "points"}` : null;
  }
  return null;
}

module.exports = { answer };
