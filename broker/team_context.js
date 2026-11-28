"use strict";

const ALIASES = { tf_goldrush: "tf", tf2classified: "tf2classic" };
const MAPS = {
  cstrike: { 2: "Terrorist", 3: "Counter-Terrorist" },
  hl2mp: { 2: "Combine", 3: "Rebels" },
  fortressforever: { 2: "Blue", 3: "Red", 4: "Yellow", 5: "Green" },
  tf: { 2: "RED", 3: "BLU" },
  pf2: { 2: "RED", 3: "BLU" },
  tf2classic: { 2: "RED", 3: "BLU", 4: "GREEN", 5: "YELLOW" },
  open_fortress: { 2: "RED", 3: "BLU" },
  // GoldSrc get_user_team() indices.
  tfc: { 1: "Blue", 2: "Red", 3: "Yellow", 4: "Green" }
};
const FFA_GAMES = new Set(["dmc", "ricochet", "hldm", "valve"]);

function canonical(req) {
  const game = String(req.game || "").toLowerCase();
  return ALIASES[game] || game;
}

function teamName(req, team) {
  const game = canonical(req);
  // OF's Mercenary (4) and NPC (5) groups are internal FFA groupings.
  if (game === "open_fortress" && (team === 4 || team === 5 || team < 2)) return "free-for-all";
  if (FFA_GAMES.has(game)) return "free-for-all";
  if (game === "tfc") return MAPS.tfc[team] || "unknown";
  if (game === "svencoop") return "co-op";
  if (team < 2) return "free-for-all";
  return MAPS[game]?.[team] || "unknown";
}

function teamContext(req) {
  return teamName(req, Number(req.bot_team));
}

module.exports = { teamContext, teamName };
