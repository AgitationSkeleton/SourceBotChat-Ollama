# Wire formats

All traffic stays on the loopback interface. Every request carries the shared
secret from `broker/config.json`.

## SourceMod and Sven: HTTP JSON

`POST http://127.0.0.1:38473/v1/respond`, with header `X-BotChat-Token: <secret>`.

### Required fields

| Field | Type | Notes |
|---|---|---|
| `server_id` | string | Unique per server process. |
| `game` | string | Game folder: `tf`, `tf2classified`, `open_fortress`, `fortressforever`, `pf2`, `hl2mp`, `cstrike`, `svencoop`, ... |
| `event` | string | See the event list below. |
| `bot_name` | string | |
| `bot_team` | int | Team index. |
| `bot_class` | int | Class index; 0 for classless games. |

### Optional fields

- **Context:** `relay_id`, `map`, `mode`, `hostname`, `time_left`.
- **The bot:** `bot_model`, `bot_role` (custom-class key, e.g. tf2cc),
  `bot_alive`, `bot_frags`, `bot_deaths`, `bot_points`, `bot_weapon`.
- **The player who triggered it:** `human_name`, `human_text`, `human_team`,
  `human_class`, `human_role`, `human_model`, `human_frags`, `human_deaths`,
  `human_points`.
- **The server:** `humans`, `bots`, `leader_name`, `leader_score`,
  `team_scores` (`{"2": 1, "3": 2}`), `roster` (up to 8 strings),
  `events` (up to 5 strings, newest first).
- **Voice commands:** `voice_menu` and `voice_item` (raw `voicemenu` indices).

The reply is `{"text": "<line or empty>"}`. An empty string means "stay
silent".

### Events

- **Chat and voice:** `player_chat`, `voice_command`, `bot_chat`,
  `ambient_chat`, `admin_test`.
- **Kills and spawns:** `killed_human`, `killed_by_human`, `killed_bot`,
  `killed_by_bot`, `spawned`.
- **Objectives:** `flag_*`, `point_captured`, `point_capture_started`,
  `capture_defended`, `capture_interrupted`, `killed_objective_attacker`.
- **Rounds:** `round_won`, `round_lost`, `round_stalemate`.
- **Monsters:** `monster_appeared`, `monster_gone`, `killed_by_monster`,
  `monster_killed_player`.
- **Mann vs. Machine:** `killed_robot`, `killed_by_robot`, `mvm_wave_started`,
  `mvm_wave_won`, `mvm_wave_lost`, `mvm_mission_won`, `mvm_tank_destroyed`,
  `mvm_bomb_alarm`, `mvm_bomb_reset`.

### Discord relay

`POST /v1/relay` with `{server_id, relay_id, bot_name, text}`. The plugin sends
it only after the line was actually shown in game.

## GoldSrc: UDP 38474

### Request

The request (BC3) is a tab-separated datagram:

```
BC3 \t <secret> \t <nonce> \t key=value \t key=value ...
```

| Field | Keys |
|---|---|
| Server | `sid`, `game`, `mode`, `map`, `event`, `host` |
| Bot | `buid`, `bname`, `bteam`, `bclass`, `bfrags`, `bdeaths`, `balive`, `bweapon` |
| Player | `hname`, `hteam`, `hclass`, `hfrags`, `hdeaths` |
| Totals | `humans`, `bots`, `leader`, `lscore`, `tleft` |
| Team scores | `ts1`..`ts4` |
| Lists | `ev` (repeatable event), `ro` (repeatable roster entry) |
| Payload | `text` |

Values never contain tabs or newlines. The older BC1 and BC2 positional
formats are still accepted.

### Reply

```
BC1 \t <nonce> \t <bot userid> \t <line>
```
