# Writing persona packs

Each game has one JSON pack in `broker/personas/`. The broker loads every
`*.json` there at start-up, so restart the broker after editing.

## How a bot's character is chosen

The highest match wins:

1. **Explicit role from the game plugin**, e.g. tf2cc's `TF2CC_GetRoleKey`
   gives `mercenary` or `civilian`.
2. **Identity models**, e.g. `tf2cc/.../merc*`, Goon and HEV models, the CSS
   team, Sven model names, or Fortress Forever class models.
3. **Numeric class id**, via the pack's `classIds` array (index = game class id).
4. **Roster names**, only in packs with `"names": "byKey"` (Ricochet): the
   normalized bot name must equal a character key (`CLU 2` -> `clu2`).
5. The pack's `default` card.

Bot names never override a real class: a bot named "Medic Mike" playing Heavy
is a Heavy. In classless packs, every bot also gets a stable `temperament`
chosen by hashing its name, so four DMC bots don't sound identical.

## Pack fields

```json
{
  "id": "tfc",
  "inherit": "tf2",          // optional: start from another pack's cards
  "humanOnly": true,         // optional: drop inherited robot overlays
  "title": "Team Fortress Classic",
  "world": "1-3 sentences of setting/lore",
  "terms": "comma, separated, slang",
  "rules": ["extra one-line rules for this game"],
  "overlays": { "robot": "applied when the bot model is under /bots/" },
  "classIds": ["", "scout", "sniper", "..."],
  "names": "byKey",          // optional: roster-name matching
  "temperaments": ["..."],   // optional: per-bot quirks for classless games
  "maps": { "2fort": "what this map is about" },
  "characters": {
    "scout": {
      "name": "Scout",
      "identity": "who they are, one line",
      "voice": "personality",
      "style": "how they type: slang, grammar, punctuation",
      "examples": ["3 of these are shown per request, never copied"],
      "catchphrases": ["used only ~18% of the time, never twice in a row"],
      "topics": ["ambient-chat subjects"],
      "facts": "what the class does (gameplay)",
      "minimal": "binary | terse"   // optional, see Bit/Rinzler
    },
    "castor": { "alias": "zuse" },
    "goon": { "from": "hl2mp:goon" }
  }
}
```

## Tips for small models (3B-class)

- **Make the voice concrete.** Real slang and grammar quirks work better than
  adjectives: "broken English with dropped articles" beats "Russian".
- **Write examples in the target length and register.** Use lowercase and
  short sentences.
- **Keep catchphrases out of `examples` and `voice`.** List them only under
  `catchphrases`, where the broker rations them.
- **Keep lore to one or two sentences.** The broker already adds the live
  situation, memory and task.
- **Test changes.** Run `node tools/persona_harness.js <game> 3` to try them
  against your Ollama model.

## Other data

- `broker/data/*voicelines*.json`: per-class voice-menu transcripts, keyed by
  `"<menu>_<item>"` (TF layout) or concept name (`MEDIC`, `JEERS`, ...).
- `broker/data/monsters.json`: Halloween bosses and other monster facts, with
  per-class hooks; also the MvM context and special maps.
