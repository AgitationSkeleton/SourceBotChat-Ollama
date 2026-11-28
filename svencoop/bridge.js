"use strict";

const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");

const spool = process.env.SVEN_BOTCHAT_SPOOL;
const brokerConfigPath = process.env.BOTCHAT_CONFIG || path.join(__dirname, "..", "broker", "config.json");
if (!spool) throw new Error("SVEN_BOTCHAT_SPOOL is required");
const requestPath = path.join(spool, "request.txt");
const responsePath = path.join(spool, "response.txt");
const config = JSON.parse(fs.readFileSync(brokerConfigPath, "utf8").replace(/^\uFEFF/, ""));
let busy = false;

function post(route, body, timeoutMs = 12000) {
  const data = Buffer.from(JSON.stringify(body));
  return new Promise((resolve, reject) => {
    const req = http.request({
      host: config.listenHost || "127.0.0.1", port: Number(config.listenPort) || 38473,
      path: route, method: "POST", timeout: timeoutMs,
      headers: { "content-type": "application/json", "content-length": data.length,
        "x-botchat-token": config.sharedSecret || "" }
    }, res => {
      let raw = "";
      res.setEncoding("utf8");
      res.on("data", chunk => { if (raw.length < 4096) raw += chunk; });
      res.on("end", () => res.statusCode >= 200 && res.statusCode < 300 ? resolve(raw) : reject(new Error(`HTTP ${res.statusCode}`)));
    });
    req.on("timeout", () => req.destroy(new Error("broker timeout")));
    req.on("error", reject);
    req.end(data);
  });
}

function readRequest() {
  if (!fs.existsSync(requestPath)) return null;
  const lines = fs.readFileSync(requestPath, "utf8").replace(/\r/g, "").split("\n");
  if (lines.length < 8 || !lines[0]) return null;
  return { id: lines[0], event: lines[1], botIndex: Number(lines[2]), botName: lines[3], botModel: lines[4],
    humanName: lines[5], humanText: lines[6], map: lines[7],
    ...(lines[8] === "facts1" && /^-?\d+$/.test(lines[9]) && /^-?\d+$/.test(lines[10])
      ? { botFrags: Number(lines[9]), humanFrags: Number(lines[10]) } : {}) };
}

function atomicWrite(file, value) {
  const temp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temp, value, "utf8");
  fs.renameSync(temp, file);
}

async function poll() {
  if (busy) return;
  let item;
  try { item = readRequest(); } catch { return; }
  if (!item) return;
  busy = true;
  atomicWrite(requestPath, "");
  try {
    const body = { server_id: "svencoop", relay_id: "svencoop", game: "svencoop",
      mode: process.env.SVEN_BOTCHAT_FFA_MAPS?.split(",").map(x => x.trim()).includes(item.map)
        ? "free-for-all" : "unknown", map: item.map,
      hostname: process.env.SVEN_BOTCHAT_HOSTNAME, bot_frags: item.botFrags, human_frags: item.humanFrags,
      event: item.event, bot_serial: item.botIndex, bot_name: item.botName, bot_team: 0, bot_class: 0,
      bot_model: item.botModel, human_name: item.humanName, human_text: item.humanText, shadow: false };
    const raw = await post("/v1/respond", body);
    const reply = String(JSON.parse(raw).text || "").replace(/[\r\n]+/g, " ").slice(0, 240);
    if (reply) {
      atomicWrite(responsePath, `${item.id}\n${item.botIndex}\n${reply}\n`);
      void post("/v1/relay", { server_id: "svencoop", relay_id: "svencoop", bot_name: item.botName, text: reply }, 6000)
        .catch(error => console.error("Sven BotChat Discord relay:", error.message));
    } else atomicWrite(responsePath, `${item.id}\n${item.botIndex}\n\n`);
  } catch (error) {
    console.error("Sven BotChat bridge:", error.message);
    try { atomicWrite(responsePath, `${item.id}\n${item.botIndex}\n\n`); } catch {}
  } finally {
    busy = false;
  }
}

fs.mkdirSync(spool, { recursive: true });
setInterval(poll, 250).unref();
console.log(`Sven BotChat bridge watching ${spool}`);
setInterval(() => {}, 60_000);
