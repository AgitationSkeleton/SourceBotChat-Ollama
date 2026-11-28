module.exports = {
  apps: [{
    name: "botchat_sven",
    script: "bridge.js",
    cwd: __dirname,
    autorestart: true,
    max_memory_restart: "80M",
    env: {
      NODE_ENV: "production",
      // Absolute path to <svencoop>/scripts/plugins/store/SourceBotChat
      SVEN_BOTCHAT_SPOOL: "",
      // Optional: shown to bots as the server name; comma-separated FFA maps.
      SVEN_BOTCHAT_HOSTNAME: "",
      SVEN_BOTCHAT_FFA_MAPS: ""
    }
  }]
};
