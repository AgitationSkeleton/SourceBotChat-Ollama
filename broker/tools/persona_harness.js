"use strict";

// Offline quality harness: runs representative requests through the real
// generation path (prompt + Ollama + validation) one at a time and prints the
// result. It does not start the HTTP/UDP listeners or relay to Discord.
//   node tools/persona_harness.js [filter] [repeats]
// Set BOTCHAT_AUDIT to a scratch file so the live audit log is untouched.

process.env.BOTCHAT_AUDIT = process.env.BOTCHAT_AUDIT || require("node:path").join(require("node:os").tmpdir(), "botchat-harness-audit.jsonl");
const { generate } = require("../server");
const persona = require("../persona");

const base = { server_id: "harness", relay_id: "harness", hostname: "Example Arcade | Test Server", humans: 1, bots: 7 };
const tf = { ...base, game: "tf", map: "ctf_2fort", mode: "capture the flag", time_left: 840, team_scores: { 2: 1, 3: 2 },
  roster: ["Alice (human, RED Scout)", "Doc (bot, BLU Medic)", "Grub (bot, BLU Heavy)"], events: ["Alice captured the BLU intelligence"] };

const cases = [
  { ...tf, event: "player_chat", bot_name: "Grub", bot_class: 6, bot_team: 3, bot_model: "models/bots/heavy/bot_heavy.mdl", human_name: "Alice", human_team: 2, human_class: 1, human_text: "heavy ur so slow lol", bot_frags: 4, bot_deaths: 6 },
  { ...tf, event: "player_chat", bot_name: "Doc", bot_class: 5, bot_team: 2, bot_model: "models/bots/medic/bot_medic.mdl", human_name: "Alice", human_team: 2, human_class: 1, human_text: "are you guys bots?" },
  { ...tf, event: "voice_command", bot_name: "Doc", bot_class: 5, bot_team: 2, bot_model: "models/bots/medic/bot_medic.mdl", human_name: "Alice", human_team: 2, human_class: 6, voice_menu: 0, voice_item: 0, human_text: "Medic!" },
  { ...tf, event: "ambient_chat", bot_name: "Sparky", bot_class: 9, bot_team: 3, bot_model: "models/bots/engineer/bot_engineer.mdl", bot_frags: 2, bot_deaths: 1 },
  { ...tf, event: "killed_human", bot_name: "Frenchie", bot_class: 8, bot_team: 3, bot_model: "models/bots/spy/bot_spy.mdl", human_name: "Alice", human_team: 2, human_class: 1, human_text: "weapon=knife dominated=0 revenge=0" },
  { ...tf, event: "ambient_chat", bot_name: "Jason", bot_class: 10, bot_role: "mercenary", bot_team: 2, bot_model: "models/player/tf2cc/mercenary.mdl" },
  { ...tf, event: "player_chat", bot_name: "Sir Moneybags", bot_class: 10, bot_role: "civilian", bot_team: 2, bot_model: "models/player/tf2cc/civilian.mdl", human_name: "Alice", human_team: 2, human_class: 1, human_text: "why are you so useless" },
  { ...base, game: "tf2classified", map: "4dm_widestmeter_of_v1", event: "killed_by_human", bot_name: "Jace", bot_class: 3, bot_team: 2, bot_model: "models/player/tf2cc/merc.mdl", human_name: "Bob", human_text: "weapon=supershotgun dominated=0 revenge=0", bot_frags: 3, bot_deaths: 5 },
  { ...base, game: "tfc", map: "2fort", mode: "team fortress", event: "ambient_chat", bot_name: "Mack D12", bot_class: 6, bot_team: 1, bot_frags: 5, bot_deaths: 2, roster: ["nathan (human)", "Crunky (bot)"] },
  { ...base, game: "tfc", map: "2fort", mode: "team fortress", event: "player_chat", bot_name: "Crunky", bot_class: 3, bot_team: 2, human_name: "nathan", human_team: 2, human_class: 1, human_text: "who are you guys anyway" },
  { ...base, game: "fortressforever", map: "ff_2fort", event: "player_chat", bot_name: "CryBaby", bot_class: 8, bot_team: 2, bot_model: "models/player/spy/spy.mdl", human_name: "Kill Me", human_team: 3, human_class: 1, human_text: "how do you feign" },
  { ...base, game: "dmc", map: "dmc_dm4", mode: "deathmatch", event: "ambient_chat", bot_name: "Morshu", bot_class: 0, bot_team: 0, bot_frags: 7, bot_deaths: 9, leader_name: "rbiv", leader_score: 14 },
  { ...base, game: "dmc", map: "dmc_e1m8", mode: "deathmatch", event: "player_chat", bot_name: "Cobson", bot_class: 0, bot_team: 0, human_name: "rbiv", human_text: "how long have you been here" },
  { ...base, game: "ricochet", map: "rc_stalkyard", mode: "disc arena deathmatch", event: "player_chat", bot_name: "Sark", bot_class: 0, bot_team: 0, human_name: "The Governor", human_text: "what year is it now?" },
  { ...base, game: "ricochet", map: "rc_stalkyard", event: "ambient_chat", bot_name: "CLU 2", bot_class: 0, bot_team: 0 },
  { ...base, game: "ricochet", map: "rc_stalkyard", event: "player_chat", bot_name: "Bit", bot_class: 0, bot_team: 0, human_name: "Gov", human_text: "are you having fun" },
  { ...base, game: "ricochet", map: "rc_stalkyard", event: "killed_by_human", bot_name: "Flynn", bot_class: 0, bot_team: 0, human_name: "Gov", human_text: "opponent=Gov result=was_killed" },
  { ...base, game: "open_fortress", map: "dm_gump", event: "ambient_chat", bot_name: "Merv", bot_class: 10, bot_team: 4, bot_frags: 11, bot_deaths: 3, leader_name: "Merv", leader_score: 11 },
  { ...base, game: "hl2mp", map: "goon_fortblox", event: "killed_human", bot_name: "TotalGoonage", bot_class: 0, bot_team: 0, bot_model: "models/player/colors/gunman_rigged_red.mdl", human_name: "RAMSTEIN", human_text: "weapon=physics dominated=0 revenge=0" },
  { ...base, game: "hldm", map: "datacore", event: "ambient_chat", bot_name: "Clyde", bot_class: 0, bot_team: 0 },
  { ...tf, event: "monster_appeared", bot_name: "Patriot", bot_class: 3, bot_team: 2, bot_model: "models/bots/soldier/bot_soldier.mdl", human_text: "monster=Merasmus", events: ["Merasmus appeared on the map (3s ago)"] },
  { ...tf, event: "killed_by_monster", bot_name: "Grub", bot_class: 6, bot_team: 3, bot_model: "models/bots/heavy/bot_heavy.mdl", human_text: "monster=the Serverblight weapon=", events: ["monsters loose right now: the Serverblight", "Alice (human) was killed by the Serverblight (12s ago)"] },
  { ...tf, event: "monster_appeared", bot_name: "Tavish", bot_class: 4, bot_team: 2, bot_model: "models/bots/demo/bot_demo.mdl", human_text: "monster=MONOCULUS" },
  { ...base, game: "tf", map: "mvm_coaltown", mode: "Mann vs. Machine", event: "mvm_wave_started", bot_name: "Dell", bot_class: 9, bot_team: 2, bot_model: "models/player/engineer.mdl", human_text: "wave 3 of 7 started", events: ["Mann vs. Machine wave 3 of 7"] },
  { ...base, game: "tf", map: "koth_krampus", mode: "king of the hill", event: "ambient_chat", bot_name: "Frosty", bot_class: 2, bot_team: 3, bot_model: "models/bots/sniper/bot_sniper.mdl", events: ["monsters loose right now: Krampus"] },
  { ...tf, event: "voice_command", bot_name: "Doc", bot_class: 5, bot_team: 2, bot_model: "models/bots/medic/bot_medic.mdl", human_name: "Alice", human_team: 2, human_class: 6, voice_menu: 2, voice_item: 3, human_text: "Jeers!" },
  { ...base, game: "open_fortress", map: "dm_gump", event: "voice_command", bot_name: "Chunky", bot_class: 10, bot_team: 4, human_name: "Pencil", human_team: 4, human_class: 10, voice_menu: 1, voice_item: 1, human_text: "Jeers!" },
  { ...base, game: "cstrike", map: "de_dust2", event: "killed_by_human", bot_name: "MNF Pete", bot_class: 0, bot_team: 3, bot_model: "models/player/ct_urban.mdl", human_name: "JT Smash", human_text: "weapon=awp dominated=0 revenge=0" }
];

(async () => {
  const filter = process.argv[2] && process.argv[2] !== "all" ? process.argv[2] : "";
  const repeats = Number(process.argv[3]) || 1;
  for (const c of cases.filter(c => !filter || c.game.includes(filter) || c.event.includes(filter))) {
    for (let r = 0; r < repeats; r++) {
      const who = persona.resolve(c);
      const started = Date.now();
      const result = await generate({ ...c });
      const tag = `${c.game}/${who.key}${who.robot ? "+robot" : ""} ${c.event}${result.topic ? `[${result.topic}]` : ""}`;
      console.log(`${tag.padEnd(48)} ${c.bot_name.padEnd(14)} ${String(Date.now() - started).padStart(5)}ms | ${c.human_text && c.event === "player_chat" ? `<${c.human_text}> ` : ""}${result.line || "(silent)"}`);
    }
  }
})();
