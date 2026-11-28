"use strict";

const fs = require("node:fs");
const path = require("node:path");
const file = path.join(__dirname, "config.json");

if (!fs.existsSync(file)) {
  console.error("Missing broker/config.json. Run a deployment script first so the shared secret matches the game plugins.");
  process.exit(1);
}

const config = JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
if (!config.sharedSecret || config.sharedSecret === "CHANGE_ME_ON_DEPLOY") {
  console.error("Broker shared secret is not initialized. Run a deployment script before starting the broker.");
  process.exit(1);
}
