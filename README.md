# SourceBotChat-Ollama

Let the bots on your Source and GoldSrc servers talk like the characters they
are playing, using a local [Ollama](https://ollama.com) model. A Heavy bot
sounds like the Heavy. A Team Fortress Classic HWGuy sounds like the cold old
leader of the Classic crew from the TF2 comics. A Ricochet bot named Sark acts
like Sark. A Deathmatch Classic bot is a fighter lost in the endless castles of
a dead server.

Bots answer players, react to kills, objectives, voice commands, Halloween
bosses and Mann vs. Machine waves, and make occasional small talk. That small
talk is grounded in the live score, the scoreboard, time left and what just
happened.

```
[TF2]  Grub (robot Heavy)  <Alice: heavy ur so slow lol>
       you are dead now alice. sasha not for fast, heavy is strong
[TF2]  Patriot (robot Soldier), Merasmus appears
       maggots!!! that's our old roommate merasmus, don't shoot him just yet
[TF2]  Tavish (robot Demoman), MONOCULUS appears
       bloody hell's broken loose! ye dinnae want tae mess wi' that cursed eye
[TF2]  Doc (robot Medic), a Heavy player shouts "Doktor!"
       stop yelling, alice, i'm working on ze heavy over there!
[TF2]  Sir Moneybags (Civilian)  <why are you so useless>
       good heavens, can't catch a break on scouting duty.
[TFC]  Crunky (Classic Soldier)  <who are you guys anyway>
       just the old days, kid
[DMC]  Cobson  <how long have you been here>
       lost count
[RIC]  Sark  <what year is it now?>
       the grid doesn't care about your calendar
[RIC]  CLU 2, ambient chat
       original has glitches i dont have
[RIC]  Bit  <are you having fun>
       no
[OF]   Merv (Jason Grant), ambient chat with quad damage on the map
       frickin' awesome, just picked up 4 of 'em, now let's see if they give me the quad love
```

These are real outputs from `tools/persona_harness.js` running a 3B model on
a 4 GB GPU.

## Supported games

| Game | Plugin | Who the bots are |
|---|---|---|
| Team Fortress 2, TF2 Gold Rush | SourceMod | The nine mercs; robot voice when the bot uses a robot model. tf2cc custom classes: Civilian (oil-baron VIP) and Mercenary (Open Fortress Jason Grant). Halloween bosses, Krampus, Serverblight, Mann vs. Machine (RED defenders only; BLU robots stay quiet). |
| TF2 Classic / TF2 Classified | SourceMod | Human mercs, Civilian, the early deathmatch Mercenary, Infection zombies, four teams. |
| Open Fortress | SourceMod | Jason Grant in free-for-all, all-class mercs, Civilian, Juggernaut. OF's own voice-menu layouts. |
| Pre-Fortress 2 | SourceMod | Early Team Fortress mercs and the Civilian. |
| Fortress Forever | SourceMod | The Classic team from the TF2 comics, four teams. |
| Team Fortress Classic | AMX Mod X | The Classic team: Ross, Greg, Virgil, Fred, Beatrice, the HWGuy leader. |
| Deathmatch Classic | AMX Mod X | Fighters lost in endless decrepit castles on a dead server. |
| Ricochet | AMX Mod X | Programs on the Grid; Tron characters by bot name (CLU, Sark, Rinzler, Quorra, Bit, ...). |
| Half-Life DM | AMX Mod X | Old Black Mesa deathmatch regulars. |
| HL2DM, CS:S | SourceMod | Goons and HEV scientists by player model; CT and T otherwise. |
| Sven Co-op | AngelScript | Co-op survivors; characters by custom player model. |

Adding a game or character is a JSON edit; see [docs/PERSONAS.md](docs/PERSONAS.md).

## How it works

```
game server plugin --(loopback HTTP / UDP, shared secret)--> broker (Node) --> Ollama
```

- **Game plugins** stay thin and event-driven. They spot a trigger (player
  chat, a kill, an objective, a voice command, a boss, an MvM wave, an ambient
  timer) and send a compact snapshot. They then render the reply as native chat
  from the bot. Nothing runs per frame, and nothing ever blocks the game thread.
- **The broker** picks the character and builds a short prompt (a character
  card, three rotating example lines, the live situation, labelled memory and
  one concrete task). It calls Ollama, checks the line, and returns it.
- **Characters:** class, model or name, mapped to a card in a persona pack.
  - Real class ids beat bot names: a bot named "Medic Mike" playing Heavy is a
    Heavy.
  - Each bot in a classless game gets a stable temperament.
  - Catchphrases are rationed (about 1 line in 6, never twice in a row).
- **Live awareness:** hostname, map, mode, time left, the bot's K/D and weapon,
  team scores, the scoreboard leader, a short roster, the last 90 seconds of
  kills and objectives, active monsters and the MvM wave.
- **Grounded small talk:** an ambient line picks one real topic (the score, the
  leader, your own bad match, the last kill, a class subject, lore, a player)
  and avoids repeating recent topics.
- **Voice commands:** "Medic!" from a Heavy reaches the bot as what the Heavy
  actually shouts ("Doktor!").
- **Checks:** lines that invent scores or map callouts, copy the examples,
  repeat recent lines, praise themselves after dying, or slip into
  assistant-speak are rejected. The model then gets one corrective retry.
- **Pacing:** one request at a time per server and one model call at a time
  overall. Player chat jumps the queue. Background chatter has a per-server
  token bucket (default 1.2 lines a minute). Ambient chat comes every 45-90 s
  and only while a human is playing.

## Safety

- **The model never runs anything.** It has no tools, and its output is
  sanitized and limited by bytes. It only ever becomes one chat line. Player
  text is passed as quoted chat, never as instructions.
- **Everything stays local.** The broker binds to `127.0.0.1` only and needs a
  shared secret. Never port-forward 38473/38474.
- **Bots stay silent with no humans playing.** SourceTV, Replay, spectators
  and listed names are never speakers.
- **Players can opt out.** `!botchat mute` hides generated chat for one player.
- **Discord relay is optional and off by default.** Webhook URLs live only in
  your local `broker/config.json`.

## Setup

### 1. Ollama and the broker

1. Install [Ollama](https://ollama.com) and Node.js 18 or newer.
2. Pull a small chat model. Anything around 3-4B params runs fast on a 4 GB GPU:

   ```
   ollama pull llama3.2:3b
   ```
3. Create the config and give it a long random `sharedSecret`:

   ```
   cd broker
   cp config.example.json config.json
   ```
4. Check it and start the broker:

   ```
   node verify-config.js
   node server.js
   ```

   To keep it running, use PM2 instead: `pm2 start ecosystem.config.cjs`.
5. Optional: test the voices without a game server:

   ```
   node tools/persona_harness.js tf 1
   ```

### 2. SourceMod games (TF2, TF2C, OF, PF2, FF, HL2DM, CS:S)

1. Install the requirements: SourceMod 1.11 or newer (1.8 builds also work for
   old ports) and [REST in Pawn](https://github.com/ErikMinekus/sm-ripext)
   (`ripext`).
2. Compile: `spcomp sourcemod/scripting/botchat.sp`. Copy `botchat.smx` to
   `addons/sourcemod/plugins/`.
3. Copy `sourcemod/cfg/botchat.cfg` to `cfg/sourcemod/` and set
   `sm_botchat_secret` to the broker's secret.
   - For per-process settings, create `cfg/sourcemod/botchat_<hostport>.cfg`,
     e.g. `botchat_27015.cfg` with `sm_botchat_server_id "my-server"`,
     `sm_botchat_enabled "1"` and `sm_botchat_shadow "0"`.
   - The plugin runs this file after `botchat.cfg` on every map change and
     reload. That's useful when several server processes share one install.
4. Start in shadow mode: `sm_botchat_enabled 1`, `sm_botchat_shadow 1`. Lines
   are only logged. Once you're happy, use `sm_botchat_shadow 0` or
   `!botchat server on`.
5. Test with `sm_botchat_test` (works on an empty server).
   `sm_botchat_debug` shows each bot's detected class, role and eligibility.

`sm plugins reload botchat` re-runs `cfg/sourcemod/botchat.cfg`. If you
enable the plugin from your server cfg instead, re-apply those cvars after a
reload.

### 3. GoldSrc (TFC, DMC, Ricochet, HLDM)

1. Requirements: AMX Mod X with the `sockets` and `engine` modules.
2. Compile `amxmodx/scripting/goldsrc_botchat.sma` with your AMXX version's
   `amxxpc`. Copy it to `addons/amxmodx/plugins/` and add
   `goldsrc_botchat.amxx` to `plugins.ini`.
3. Copy `amxmodx/configs/goldsrc_botchat.cfg.example` to
   `addons/amxmodx/configs/goldsrc_botchat.cfg`. Set the secret, a unique
   `amx_botchat_server_id`, and `amx_botchat_game` (`tfc`, `dmc`, `ricochet`
   or `hldm`).
4. Change map, then run `amx_botchat_status` and `amx_botchat_test`.

### 4. Sven Co-op (optional)

`svencoop/RCBotChat.as` spools requests to a folder. `svencoop/bridge.js`
forwards them to the broker. See [svencoop/README.md](svencoop/README.md).

## Configuration highlights

| Setting | Where | Default |
|---|---|---|
| Model, Ollama URL, timeouts, reply byte limit | `broker/config.json` | `llama3.2:3b`, 8 s, 118 bytes |
| Background budget | `backgroundPerMinute`, `backgroundBurst` | 1.2/min, burst 3 |
| Ambient interval | `sm_botchat_ambient_min/max`, `amx_botchat_ambient_min/max` | 45-90 s / 60-120 s |
| Bot-to-bot replies | `sm_botchat_bot_reply_chance`, `sm_botchat_bot_chain_max` | 0.40, 1 |
| Voice-command replies | `sm_botchat_voice_chance` | 0.60 |
| Boss and monster reactions | `sm_botchat_monster_chance` | 0.60 |
| Never-speak names | `sm_botchat_deny_names` | `SourceTV` |

Wire formats are documented in [docs/PROTOCOL.md](docs/PROTOCOL.md).

## Credits and licenses

- **Code:** GPL-3.0 (see `LICENSE`).
- **`broker/data/tf2_voicelines.json`:** voice-command transcriptions from the
  [Team Fortress Wiki](https://wiki.teamfortress.com) class voice-command
  pages, under CC BY-NC-SA 3.0.
- **`broker/data/tf2c_civilian_voicelines.json`:** short Civilian caption lines
  from TF2 Classic.
- **Characters:** Team Fortress 2, Team Fortress Classic and Half-Life are
  Valve's. Tron characters are Disney's. Open Fortress, TF2 Classic and
  Pre-Fortress 2 characters belong to their mod teams. The persona cards are
  short fan descriptions for roleplay.
