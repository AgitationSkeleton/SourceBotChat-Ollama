"use strict";

// Bounded, expiring conversation memory plus a per-server background budget.
// Everything is in-process and capped; nothing is written to disk.

const TTL_MS = 20 * 60 * 1000;

class Memory {
  constructor(opts = {}) {
    this.ttl = opts.ttlMs || TTL_MS;
    this.botLines = new Map();     // server|bot -> [{t, line}]
    this.serverLines = new Map();  // server -> [{t, speaker, label, line}]
    this.threads = new Map();      // server|human -> [{t, text}]
    this.topics = new Map();       // server -> [topic ids]
    this.maps = new Map();         // server -> map name
    this.buckets = new Map();      // server -> {tokens, at}
  }

  fresh(list) {
    const cutoff = Date.now() - this.ttl;
    return (list || []).filter(entry => entry.t >= cutoff);
  }

  push(map, key, entry, max) {
    const list = this.fresh(map.get(key));
    list.push({ t: Date.now(), ...entry });
    map.set(key, list.slice(-max));
  }

  noteMap(server, mapName) {
    const map = String(mapName || "");
    if (!map) return false;
    const previous = this.maps.get(server);
    this.maps.set(server, map);
    if (previous && previous !== map) {
      // New map: drop situational chatter but keep per-human threads.
      this.serverLines.delete(server);
      this.topics.delete(server);
      return true;
    }
    return false;
  }

  botRecent(server, bot) {
    return this.fresh(this.botLines.get(`${server}|${String(bot).toLowerCase()}`)).map(e => e.line);
  }

  allRecent(server) {
    return this.fresh(this.serverLines.get(server)).map(e => e.line);
  }

  others(server, bot, max = 4) {
    const me = String(bot).toLowerCase();
    return this.fresh(this.serverLines.get(server))
      .filter(e => e.speaker.toLowerCase() !== me)
      .slice(-max)
      .map(e => `${e.label}: ${e.line}`);
  }

  lastLine(server) {
    const list = this.fresh(this.serverLines.get(server));
    return list.length ? list[list.length - 1] : null;
  }

  thread(server, human, max = 6) {
    if (!human) return [];
    return this.fresh(this.threads.get(`${server}|${String(human).toLowerCase()}`)).slice(-max).map(e => e.text);
  }

  recentTopics(server) {
    return [...(this.topics.get(server) || [])];
  }

  useTopic(server, id) {
    if (!id) return;
    const list = this.topics.get(server) || [];
    list.push(id);
    this.topics.set(server, list.slice(-4));
  }

  remember({ server, bot, botLabel, human, humanText, line, interactive }) {
    this.push(this.botLines, `${server}|${String(bot).toLowerCase()}`, { line }, 10);
    this.push(this.serverLines, server, { speaker: String(bot), label: botLabel || String(bot), line }, 12);
    if (interactive && human) {
      const key = `${server}|${String(human).toLowerCase()}`;
      if (humanText) this.push(this.threads, key, { text: `${human}: ${humanText}` }, 10);
      this.push(this.threads, key, { text: `${botLabel || bot}: ${line}` }, 10);
    }
  }

  forgetThread(server, human) {
    this.threads.delete(`${server}|${String(human).toLowerCase()}`);
  }

  // Token bucket for background (non-player-triggered) lines.
  takeBackground(server, perMinute, burst) {
    const now = Date.now();
    const bucket = this.buckets.get(server) || { tokens: burst, at: now };
    bucket.tokens = Math.min(burst, bucket.tokens + ((now - bucket.at) / 60000) * perMinute);
    bucket.at = now;
    this.buckets.set(server, bucket);
    if (bucket.tokens < 1) return false;
    bucket.tokens -= 1;
    return true;
  }

  refundBackground(server, burst) {
    const bucket = this.buckets.get(server);
    if (bucket) bucket.tokens = Math.min(burst, bucket.tokens + 1);
  }
}

module.exports = { Memory };
