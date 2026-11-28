module.exports = {
  apps: [{
    name: "botchat_broker",
    script: "server.js",
    cwd: __dirname,
    autorestart: true,
    max_memory_restart: "160M",
    restart_delay: 3000,
    windowsHide: true,
    env: { NODE_ENV: "production" }
  }]
};
