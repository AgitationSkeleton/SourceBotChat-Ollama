# Sven Co-op adapter

`RCBotChat.as` watches human chat, picks a connected bot (e.g. RCBot) and
writes one request at a time to `scripts/plugins/store/SourceBotChat/`.
`bridge.js` polls that folder, asks the broker, and writes the reply back for
the plugin to show as the bot's chat.

1. Copy `RCBotChat.as` to `svencoop/scripts/plugins/SourceBotChat/` and
   register it in `default_plugins.txt`:
   `"plugin" { "name" "SourceBotChat" "script" "SourceBotChat/RCBotChat" }`
2. Set `SVEN_BOTCHAT_SPOOL` in `ecosystem.config.js` and run
   `pm2 start ecosystem.config.js` (or `node bridge.js` with that variable set).
3. Characters come from `broker/personas/svencoop.json`. Add your custom player
   models to `modelRoles` as `["character_key", "regex on model or name"]`.
