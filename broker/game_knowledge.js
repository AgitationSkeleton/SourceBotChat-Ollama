"use strict";

const { clean } = require("./lib");

const BASE = {
  tf: [
    ["class switch counter help play", "TF games reward changing class to cover what the team lacks; no class handles every threat."],
    ["scout flank speed jump objective", "Scout is fast, can double-jump, and captures control points at double rate."],
    ["soldier rocket jump splash aim", "Soldier can aim rockets at feet or nearby surfaces for splash damage and can rocket-jump at a health cost."],
    ["pyro spy airblast projectile", "Pyro is strongest nearby; airblast can extinguish teammates, push enemies, and reflect many projectiles."],
    ["demoman sticky trap sentry", "Demoman can hold routes with sticky traps and use explosive arcs against cover or Engineer buildings."],
    ["heavy medic rev minigun", "Heavy is durable and dangerous up close but slow; spin up before rounding a contested corner and pair with support."],
    ["engineer sentry dispenser teleporter metal", "Engineer spends metal on Sentries, Dispensers, and Teleporters; placement and keeping buildings repaired matter more than chasing kills."],
    ["medic heal uber overheal", "Medic builds ÜberCharge by healing and can overheal teammates; staying behind cover and keeping the beam active is usually safer than fighting."],
    ["sniper headshot sightline", "Sniper controls long sightlines with charged headshots but is vulnerable when flanked."],
    ["spy disguise cloak backstab sap", "Spy uses cloak and disguise to approach, backstabs from behind, and uses the Sapper against Engineer buildings."],
    ["ctf flag intel", "In Capture the Flag, take the enemy intelligence to your own capture zone; protecting routes and your carrier is often better than wandering for kills."],
    ["payload cart push", "On Payload, attackers advance by standing near the cart while defenders delay them; several pushers accelerate it up to the mode's cap."],
    ["control point cap defend", "Control points must generally be taken in order; standing with teammates captures faster up to the mode's cap."],
    ["name who called named mercenary merc", "The Mercenary is Jason Grant, the deathmatch merc raised on action movies."],
    ["name who called named engineer engie", "The Engineer is Dell Conagher, a Texan with eleven PhDs."],
    ["name who called named demoman demo", "The Demoman is Tavish DeGroot from Ullapool, Scotland."],
    ["name who called named sniper", "The Sniper is Mundy, an Australian who lives in his camper van."],
    ["name who called named heavy", "The Heavy is Mikhail; his minigun is named Sasha."],
    ["name who called named soldier", "The Soldier is Jane Doe, a self-proclaimed American war hero."],
    ["name who called named medic spy scout pyro", "The Medic, Spy, Scout and Pyro have no official names; the Spy is the Scout's father."],
    ["cap capture why can't intel ctf", "On capture-the-flag maps there is no point to capture: grab the enemy intelligence briefcase and carry it back to your own base."],
  ],
  tf2classic: [
    ["civilian vip escort umbrella", "In VIP mode the Civilian is fragile and must be escorted to the objective; the enemy team wins by assassinating him."],
    ["four team green yellow", "Some TF2 Classic modes support RED, BLU, GREEN, and YELLOW teams, so objective ownership is not always a two-team fight."],
    ["infection zombie survivor", "In Infection, survivors use positioning and teamwork to stay alive while infected players try to convert them."],
    ["deathmatch mercenary weapon pickup arsenal", "In TF2 Classic deathmatch, the Mercenary finds weapons and powerups around the map; controlling strong pickups and continuing to move are central."],
  ],
  pf2: [
    ["civilian vip hunted escort protect", "On Hunted/VIP maps, the Civilian is vulnerable and must be escorted to the objective while the opposing team tries to assassinate him."],
    ["grenade prime throw class", "Pre-Fortress 2 classes use hand grenades as part of their loadouts; timing and throwing them around defended routes can open space for the team."],
    ["flag ctf offense defense", "On capture-the-flag maps, coordinated offense should move the flag while defenders cover entrances and the flag room."],
    ["engineer sentry dispenser teleporter metal", "Engineer uses metal to build and maintain Sentries, Dispensers, and Teleporters; placement and upkeep matter more than chasing kills."],
  ],
  open_fortress: [
    ["deathmatch weapon pickup armor movement", "Open Fortress deathmatch emphasizes moving through the map for weapons, ammo, health, and armor instead of relying on a fixed loadout."],
    ["rocket jump grenade jump movement", "Explosive jumps trade health for speed or height, so secure health or armor and choose the landing before committing."],
    ["infection zombie survivor", "In Infection, survivors should cover approaches together while infected players use numbers and mobility to close distance."],
  ],
  fortressforever: [
    ["conc jump movement grenade", "Fortress Forever movement includes concussion jumping: prime a concussion grenade and use its blast to gain speed or height."],
    ["bunnyhop strafe movement", "Preserving speed through air-strafing and well-timed jumps is important, especially for fast offensive classes."],
    ["flag offense defense", "On capture-the-flag maps, coordinated offense tries to move the flag in stages while defense assigns players to entrances and the flag room."],
  ],
  cstrike: [
    ["recoil accuracy shoot aim burst", "Counter-Strike accuracy drops while moving and during long sprays; stop before firing and use controlled bursts at range."],
    ["bomb terrorist plant", "On bomb maps, Terrorists must plant at a bombsite and protect the bomb until it explodes."],
    ["defuse counter terrorist kit", "Counter-Terrorists win by preventing the plant or defusing the bomb; a defuse kit shortens the defuse."],
    ["hostage rescue", "On hostage maps, Counter-Terrorists escort hostages to a rescue zone while Terrorists defend them."],
    ["buy money armor", "Buy useful armor and a weapon during buy time, but preserving money for the next round can be better than an unaffordable purchase."],
    ["sound walk footsteps", "Walking reduces footstep noise; sound can reveal rotations, reloads, and nearby opponents."],
  ],
  hl2mp: [
    ["gravity gun physcannon prop", "The Gravity Gun can grab or punt many map props, turning heavy objects and explosive barrels into weapons."],
    ["combine ball ar2 alt fire", "The AR2 secondary launches an energy ball that can disintegrate players and rebound in enclosed spaces, but its ammo is scarce."],
    ["weapon pickup armor suit charger", "HL2DM rewards controlling weapon, health, armor-battery, and suit-charger locations while staying mobile."],
    ["grenade cook gravity gun", "Grenades can flush cover, and the Gravity Gun can catch or redirect some thrown objects if timed carefully."],
  ],
  tfc: [
    ["grenade conc jump movement", "TFC grenades can be primed before throwing; concussion grenades are also used for high-speed movement, especially by Scout and Medic."],
    ["engineer sentry dispenser armor", "TFC Engineer builds and upgrades a Sentry with metal and can maintain a Dispenser; his wrench also repairs armor."],
    ["medic infect heal", "TFC Medic heals teammates and can infect enemies with the medkit; infected teammates need a Medic to cure them."],
    ["flag ctf offense defense", "TFC capture-the-flag works best with assigned offense and defense rather than the whole team chasing the same fight."],
    ["spy feign disguise tranq gas", "TFC Spy can feign death to drop and look like a corpse, disguise as any class and team, slow enemies with the tranquilizer gun, throw hallucinogenic gas grenades, and backstab with the knife."],
    ["demoman detpack mirv wall", "TFC Demoman sets a timed detpack that can blow open certain walls, throws MIRV grenades, and lays pipebomb traps."],
    ["sniper leg shot autorifle", "TFC Sniper charges headshots, and leg shots slow the target; the autorifle covers close range."],
    ["scout caltrops conc flag", "TFC Scout is the fastest flag runner, throws concussion grenades and caltrops, and uncovers disguised Spies by touching them."],
    ["hwguy heavy assault cannon", "TFC HWGuy carries the assault cannon and heavy armor, very slow, and throws MIRV grenades."],
    ["pyro napalm incendiary", "TFC Pyro uses the flamethrower, incendiary cannon and napalm grenades to set enemies on fire."],
    ["civilian hunted vip umbrella", "The Hunted is the VIP with only an umbrella; bodyguards escort him to the exit while assassin snipers try to kill him."],
  ],
  dmc: [
    ["armor weapon pickup control", "Deathmatch Classic revolves around timing and controlling armor, health, ammo, and powerful weapon pickups."],
    ["rocket jump movement", "Rocket jumps exchange health for mobility; use them to reach items or escape, not without a destination."],
    ["quad powerup", "The Quad Damage pickup multiplies damage, so deny it to opponents and avoid taking a fair fight against its carrier."],
    ["shaft lightning aim", "The lightning gun rewards sustained tracking at close to medium range, while rockets are useful for splash and prediction."],
  ],
  ricochet: [
    ["play basics how jump", "Ricochet has no normal jump key; step onto directional jump arrows and steer in the air between platforms."],
    ["disc push decap attack", "A push disc knocks players from platforms, while a decapitation throw consumes the full three-disc meter for an instant kill."],
    ["bounce ricochet score rail", "A push-disc kill scores more when the disc first rebounds from a yellow rail, up to the game's rebound limit."],
    ["disc ammo return three", "Up to three discs can be in play; thrown discs return after their path ends, and a decapitation throw requires all three."],
    ["powerup fast triple freeze power", "Powerups can grant fast discs, triple discs, freezing shots, or stronger power discs."],
    ["arena round win", "Arena is a one-on-one rotation where the first player to three points wins and the loser leaves the active arena."],
  ],
  hldm: [
    ["weapon pickup armor health control", "Half-Life deathmatch rewards learning where weapons, ammunition, health, and HEV batteries respawn and revisiting them on a route."],
    ["long jump movement", "With the long-jump module, crouching and jumping while moving launches the player forward for rapid traversal."],
    ["gauss jump wall", "The Tau Cannon's charged secondary can propel the player and can penetrate or splash around some surfaces, but overcharging is dangerous."],
    ["egon gluon close", "The Gluon Gun deals sustained damage quickly but consumes ammunition rapidly, so it is strongest when a target is already exposed."],
    ["tripmine satchel snark", "Tripmines control predictable routes, satchels allow remote traps, and Snarks pressure players out of enclosed areas."],
  ],
};

function canonicalGame(game) {
  return ({ tf_goldrush: "tf", tf2classified: "tf2classic" })[game] || game;
}

function wantsGameplayHelp(req, intent) {
  if (clean(req.event, 48) !== "player_chat") return false;
  const text = clean(req.human_text, 280).toLowerCase();
  if (intent === "how_to_question") return true;
  return /\b(?:how (?:do|can|should|to)|what (?:do|does|is|are|should)|any tips?|help me|teach me|advice|strategy|play|counter|use|work|objective|supposed to|where (?:do|is|are)|why (?:do|does|can't|cant))\b/.test(text);
}

function gameplayKnowledge(req, intent) {
  if (!wantsGameplayHelp(req, intent)) return "";
  const game = canonicalGame(clean(req.game, 32).toLowerCase());
  const rows = [...(BASE[game] || [])];
  if (["pf2", "tf2classic", "open_fortress"].includes(game)) rows.push(...BASE.tf);
  if (game === "fortressforever") rows.push(...BASE.tfc);
  if (!rows.length) return "";
  const query = `${clean(req.human_text, 280)} ${clean(req.mode, 48)} ${clean(req.map, 64)}`.toLowerCase();
  const words = new Set(query.match(/[a-z0-9]+/g) || []);
  const ranked = rows.map(([tags, fact], index) => ({ fact, index, score: tags.split(" ").reduce((n, tag) => n + (words.has(tag) ? 1 : 0), 0) }))
    .sort((a, b) => b.score - a.score || a.index - b.index);
  const matched = ranked.filter(row => row.score > 0).slice(0, 3);
  const chosen = matched.length ? matched : ranked.slice(0, 2);
  return chosen.map(row => row.fact).join(" ");
}

function isGroundedGameplayReply(req, intent, reply) {
  const knowledge = gameplayKnowledge(req, intent);
  if (!knowledge) return true;
  const terms = value => new Set((clean(value, 1200).toLowerCase().match(/[a-z]{4,}/g) || [])
    .filter(word => !new Set(["that", "this", "with", "from", "your", "they", "them", "their", "while", "before", "after", "game", "player", "players", "usually", "instead", "around", "every", "strong", "stronger"]).has(word)));
  const known = terms(knowledge);
  const asked = terms(req.human_text);
  const said = terms(reply);
  let matches = 0;
  for (const word of said) if (known.has(word) && !asked.has(word)) matches++;
  return matches >= 1;
}

module.exports = { canonicalGame, wantsGameplayHelp, gameplayKnowledge, isGroundedGameplayReply };
