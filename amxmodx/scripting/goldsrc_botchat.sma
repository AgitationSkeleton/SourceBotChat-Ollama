#include <amxmodx>
#include <amxmisc>
#include <engine>
#include <sockets>

#define PLUGIN "GoldSrc Bot Chat"
#define VERSION "2.2.0"
#define MAX_PACKET 1400
#define MAX_REPLY 180
#define MAX_SAYTEXT 191
#define MAX_EVENTS 5

new g_socket = -1, g_nonce = 0, g_pending = 0, g_pendingTest = 0;
new g_pendingNonce, g_pendingBotUserid;
new Float:g_pendingAt, Float:g_lastServerChat, Float:g_lastHumanActivity, Float:g_nextAmbient;
new Float:g_lastBotChat[33], Float:g_lastHumanChat[33];
new g_conversationBotUserid[33], Float:g_conversationAt[33];
new g_queuedHumanUserid, Float:g_queuedAt;
new g_queuedText[192];
new g_cvarEnabled, g_cvarHost, g_cvarPort, g_cvarSecret, g_cvarServerId, g_cvarGame;
new g_cvarServerCooldown, g_cvarBotCooldown, g_cvarHumanCooldown, g_cvarAmbientMin, g_cvarAmbientMax;
new g_maxPlayers, g_sayText;
// Recent kill feed and team scores (TeamScore message, team games only).
new g_eventText[MAX_EVENTS][96], Float:g_eventTime[MAX_EVENTS], g_eventCount;
new g_teamScore[5], g_haveTeamScore;
new g_lastSpeakerUserid, g_routeReason[8];

public plugin_init()
{
    register_plugin(PLUGIN, VERSION, "SourceBotChat");
    g_cvarEnabled = register_cvar("amx_botchat_enabled", "1");
    g_cvarHost = register_cvar("amx_botchat_host", "127.0.0.1");
    g_cvarPort = register_cvar("amx_botchat_port", "38474");
    g_cvarSecret = register_cvar("amx_botchat_secret", "");
    g_cvarServerId = register_cvar("amx_botchat_server_id", "goldsrc");
    g_cvarGame = register_cvar("amx_botchat_game", "hldm");
    g_cvarServerCooldown = register_cvar("amx_botchat_server_cooldown", "3.0");
    g_cvarBotCooldown = register_cvar("amx_botchat_bot_cooldown", "8.0");
    g_cvarHumanCooldown = register_cvar("amx_botchat_human_cooldown", "2.0");
    g_cvarAmbientMin = register_cvar("amx_botchat_ambient_min", "40.0");
    g_cvarAmbientMax = register_cvar("amx_botchat_ambient_max", "80.0");

    register_clcmd("say", "on_say");
    register_clcmd("say_team", "on_say");
    register_event("DeathMsg", "on_death", "a");
    register_event("TeamScore", "on_team_score", "a");
    register_concmd("amx_botchat", "command_toggle", ADMIN_RCON, "<0|1> - toggle GoldSrc BotChat");
    register_concmd("amx_botchat_status", "command_status", ADMIN_RCON, "show GoldSrc BotChat state");
    register_concmd("amx_botchat_test", "command_test", ADMIN_RCON, "generate one end-to-end test line (works with no humans)");

    g_maxPlayers = get_maxplayers();
    g_sayText = get_user_msgid("SayText");
    g_nextAmbient = get_gametime() + 30.0;
    open_bridge();
    set_task(0.2, "poll_bridge", 0, "", 0, "b");
    set_task(1.0, "service_queue", 0, "", 0, "b");
    set_task(5.0, "ambient_think", 0, "", 0, "b");
}

public plugin_end()
{
    if (g_socket > 0) socket_close(g_socket);
}

public plugin_cfg()
{
    server_cmd("exec addons/amxmodx/configs/goldsrc_botchat.cfg");
    // The socket opened in plugin_init used default cvars; reopen once the cfg has run.
    set_task(2.0, "reopen_bridge");
}

public reopen_bridge()
{
    if (g_socket > 0) { socket_close(g_socket); g_socket = -1; }
    g_pending = 0;
    open_bridge();
}

public command_toggle(id, level, cid)
{
    if (!cmd_access(id, level, cid, 1)) return PLUGIN_HANDLED;
    if (read_argc() > 1) {
        new value[8]; read_argv(1, value, charsmax(value));
        set_pcvar_num(g_cvarEnabled, str_to_num(value) ? 1 : 0);
    }
    console_print(id, "[BotChat] v%s enabled=%d pending=%d socket=%d", VERSION, get_pcvar_num(g_cvarEnabled), g_pending, g_socket > 0);
    return PLUGIN_HANDLED;
}

public command_status(id, level, cid)
{
    if (!cmd_access(id, level, cid, 1)) return PLUGIN_HANDLED;
    console_print(id, "[BotChat] v%s enabled=%d pending=%d socket=%d events=%d", VERSION, get_pcvar_num(g_cvarEnabled), g_pending, g_socket > 0, g_eventCount);
    return PLUGIN_HANDLED;
}

public command_test(id, level, cid)
{
    if (!cmd_access(id, level, cid, 1)) return PLUGIN_HANDLED;
    if (g_pending) { console_print(id, "[BotChat] request already pending"); return PLUGIN_HANDLED; }
    new bot = select_bot(0);
    if (bot <= 0) { console_print(id, "[BotChat] no eligible bot found"); return PLUGIN_HANDLED; }
    if (send_request(bot, 0, "admin_test", "The server admin is checking whether you can talk. Say hi in character.")) {
        g_pendingTest = 1;
        console_print(id, "[BotChat] test request sent through bot userid %d", get_user_userid(bot));
    } else console_print(id, "[BotChat] test request failed to send");
    return PLUGIN_HANDLED;
}

public client_disconnect(id)
{
    g_lastBotChat[id] = 0.0;
    g_lastHumanChat[id] = 0.0;
    g_conversationBotUserid[id] = 0;
    g_conversationAt[id] = 0.0;
}

public on_team_score()
{
    static team[16];
    read_data(1, team, charsmax(team));
    new score = read_data(2), idx = 0;
    if (equali(team, "blue")) idx = 1; else if (equali(team, "red")) idx = 2;
    else if (equali(team, "yellow")) idx = 3; else if (equali(team, "green")) idx = 4;
    if (idx) { g_teamScore[idx] = score; g_haveTeamScore |= (1 << idx); }
}

stock push_event(const text[])
{
    new i;
    if (g_eventCount == MAX_EVENTS) {
        for (i = 1; i < MAX_EVENTS; i++) { copy(g_eventText[i - 1], 95, g_eventText[i]); g_eventTime[i - 1] = g_eventTime[i]; }
        g_eventCount--;
    }
    copy(g_eventText[g_eventCount], 95, text);
    g_eventTime[g_eventCount] = get_gametime();
    g_eventCount++;
}

public on_say(id)
{
    if (!get_pcvar_num(g_cvarEnabled) || !is_human(id)) return PLUGIN_CONTINUE;
    static text[192];
    read_args(text, charsmax(text)); remove_quotes(text); trim(text);
    if (!text[0] || text[0] == '!' || text[0] == '/') return PLUGIN_CONTINUE;

    new Float:now = get_gametime();
    g_lastHumanActivity = now;
    if (g_pending || now - g_lastServerChat < get_pcvar_float(g_cvarServerCooldown) ||
        now - g_lastHumanChat[id] < get_pcvar_float(g_cvarHumanCooldown)) {
        g_queuedHumanUserid = get_user_userid(id);
        g_queuedAt = now;
        copy(g_queuedText, charsmax(g_queuedText), text);
        return PLUGIN_CONTINUE;
    }

    new bot = find_addressed(text, 1, id);
    // A line aimed at another human player is their conversation, not ours.
    if (bot <= 0 && find_addressed(text, 0, id) > 0) return PLUGIN_CONTINUE;
    bot = route_chat(id, text);
    if (bot > 0) {
        g_lastHumanChat[id] = now;
        g_conversationBotUserid[id] = get_user_userid(bot);
        g_conversationAt[id] = now;
        send_request(bot, id, "player_chat", text);
    }
    return PLUGIN_CONTINUE;
}

public on_death()
{
    new killer = read_data(1), victim = read_data(2);
    static weapon[32], kname[40], vname[40], line[96];
    read_data(4, weapon, charsmax(weapon));
    if (victim > 0 && victim <= g_maxPlayers && is_user_connected(victim)) {
        get_user_name(victim, vname, charsmax(vname));
        if (killer > 0 && killer <= g_maxPlayers && killer != victim && is_user_connected(killer)) {
            get_user_name(killer, kname, charsmax(kname));
            formatex(line, charsmax(line), "%s%s fragged %s%s%s%s", kname, is_human(killer) ? " (human)" : "", vname, is_human(victim) ? " (human)" : "", weapon[0] ? " with " : "", weapon);
        } else formatex(line, charsmax(line), "%s%s died", vname, is_human(victim) ? " (human)" : "");
        push_event(line);
    }

    if (!get_pcvar_num(g_cvarEnabled) || g_pending || !has_human_players()) return;
    if (get_gametime() - g_lastHumanActivity < 25.0) return;
    if (get_gametime() - g_lastServerChat < get_pcvar_float(g_cvarServerCooldown)) return;
    if (killer <= 0 || victim <= 0 || killer == victim) return;
    static details[160], name[64];
    if (is_bot(killer) && is_human(victim)) {
        get_user_name(victim, name, charsmax(name));
        formatex(details, charsmax(details), "opponent=%s result=killed_opponent weapon=%s", name, weapon);
        if (random_num(1, 100) <= 30) send_request(killer, victim, "killed_human", details);
    } else if (is_bot(victim) && is_human(killer)) {
        get_user_name(killer, name, charsmax(name));
        formatex(details, charsmax(details), "opponent=%s result=was_killed weapon=%s", name, weapon);
        if (random_num(1, 100) <= 40) send_request(victim, killer, "killed_by_human", details);
    } else if (is_bot(killer) && is_bot(victim) && random_num(1, 100) <= 6) {
        get_user_name(victim, name, charsmax(name));
        formatex(details, charsmax(details), "opponent=%s result=killed_opponent weapon=%s", name, weapon);
        send_request(killer, 0, "killed_bot", details);
    }
}

public ambient_think()
{
    if (!get_pcvar_num(g_cvarEnabled) || g_pending || !has_human_players()) return;
    new Float:now = get_gametime();
    if (now - g_lastHumanActivity < 25.0) return;
    if (now < g_nextAmbient || now - g_lastServerChat < get_pcvar_float(g_cvarServerCooldown)) return;
    new bot = select_bot(0);
    schedule_ambient(now);
    if (bot > 0) send_request(bot, 0, "ambient_chat", "");
}

public service_queue()
{
    new Float:now = get_gametime();
    if (g_pending && now - g_pendingAt > 12.0) { g_pending = 0; g_pendingTest = 0; }
    if (!g_queuedHumanUserid || g_pending) return;
    if (now - g_queuedAt > 15.0) { g_queuedHumanUserid = 0; return; }
    if (now - g_lastServerChat < get_pcvar_float(g_cvarServerCooldown)) return;
    new human = find_userid(g_queuedHumanUserid);
    if (!is_human(human)) { g_queuedHumanUserid = 0; return; }
    if (now - g_lastHumanChat[human] < get_pcvar_float(g_cvarHumanCooldown)) return;
    new bot = route_chat(human, g_queuedText);
    if (bot <= 0) return;
    static text[192]; copy(text, charsmax(text), g_queuedText);
    g_queuedHumanUserid = 0;
    g_lastHumanChat[human] = now;
    g_conversationBotUserid[human] = get_user_userid(bot);
    g_conversationAt[human] = now;
    send_request(bot, human, "player_chat", text);
}

public poll_bridge()
{
    if (g_socket <= 0) { open_bridge(); return; }
    while (socket_change(g_socket, 0)) {
        // AMXX 1.8.x has a small Pawn stack: keep large buffers static.
        static packet[MAX_PACKET];
        new received = socket_recv(g_socket, packet, charsmax(packet));
        if (received <= 0) { socket_close(g_socket); g_socket = -1; g_pending = 0; return; }
        packet[received < charsmax(packet) ? received : charsmax(packet)] = 0;
        handle_response(packet);
    }
}

stock handle_response(const packet[])
{
    static marker[16], rest[MAX_PACKET], nonceText[24], rest2[MAX_PACKET], useridText[24], reply[MAX_REPLY + 1];
    strtok(packet, marker, charsmax(marker), rest, charsmax(rest), '^t', 1);
    if (!equal(marker, "BC1")) return;
    strtok(rest, nonceText, charsmax(nonceText), rest2, charsmax(rest2), '^t', 1);
    strtok(rest2, useridText, charsmax(useridText), reply, charsmax(reply), '^t', 1);
    if (!g_pending || str_to_num(nonceText) != g_pendingNonce || str_to_num(useridText) != g_pendingBotUserid) return;
    new test = g_pendingTest;
    g_pending = 0; g_pendingTest = 0;
    trim(reply);
    if (test) server_print("[BotChat] test reply: %s", reply[0] ? reply : "(empty)");
    if (!reply[0]) return;
    new bot = find_userid(g_pendingBotUserid);
    if (!is_bot(bot)) return;
    render_bot_chat(bot, reply);
    g_lastSpeakerUserid = get_user_userid(bot);
    g_lastBotChat[bot] = get_gametime();
    g_lastServerChat = get_gametime();
}

// Appends "^tkey=value" with the value cleaned of tabs/newlines.
stock add_kv(packet[], &len, const key[], const value[])
{
    static clean[128];
    copy(clean, charsmax(clean), value);
    clean_field(clean, charsmax(clean));
    len += formatex(packet[len], MAX_PACKET - 1 - len, "^t%s=%s", key, clean);
}

stock add_kv_num(packet[], &len, const key[], value)
{
    len += formatex(packet[len], MAX_PACKET - 1 - len, "^t%s=%d", key, value);
}

stock send_request(bot, human, const eventName[], const sourceText[])
{
    if (g_socket <= 0 || g_pending || !is_bot(bot)) return 0;
    static secret[96], serverId[64], game[24], map[64], mode[48], botName[64], humanName[64], hostname[96], weapon[32], text[192], entry[96];
    static packet[MAX_PACKET];
    new len = 0, id, humans = 0, bots = 0, leader = 0, leaderScore = -99999, roster = 0, clip, ammo;
    get_pcvar_string(g_cvarSecret, secret, charsmax(secret));
    get_pcvar_string(g_cvarServerId, serverId, charsmax(serverId));
    get_pcvar_string(g_cvarGame, game, charsmax(game));
    get_mapname(map, charsmax(map));
    mode_for_game(game, mode, charsmax(mode));
    get_user_name(bot, botName, charsmax(botName));
    get_cvar_string("hostname", hostname, charsmax(hostname));
    clean_field(secret, charsmax(secret));
    g_nonce++; if (g_nonce <= 0) g_nonce = 1;

    len = formatex(packet, charsmax(packet), "BC3^t%s^t%d", secret, g_nonce);
    add_kv(packet, len, "sid", serverId); add_kv(packet, len, "game", game); add_kv(packet, len, "mode", mode);
    add_kv(packet, len, "map", map); add_kv(packet, len, "event", eventName); add_kv(packet, len, "host", hostname);
    add_kv_num(packet, len, "buid", get_user_userid(bot)); add_kv(packet, len, "bname", botName);
    add_kv_num(packet, len, "bteam", get_user_team(bot)); add_kv_num(packet, len, "bclass", equal(game, "tfc") ? entity_get_int(bot, EV_INT_playerclass) : 0);
    add_kv_num(packet, len, "bfrags", get_user_frags(bot)); add_kv_num(packet, len, "bdeaths", get_user_deaths(bot));
    add_kv_num(packet, len, "balive", is_user_alive(bot) ? 1 : 0);
    weapon[0] = 0;
    if (is_user_alive(bot)) { new wid = get_user_weapon(bot, clip, ammo); if (wid > 0) get_weaponname(wid, weapon, charsmax(weapon)); }
    if (weapon[0]) { replace(weapon, charsmax(weapon), "weapon_", ""); replace(weapon, charsmax(weapon), "tf_weapon_", ""); add_kv(packet, len, "bweapon", weapon); }
    if (is_human(human)) {
        get_user_name(human, humanName, charsmax(humanName));
        add_kv(packet, len, "hname", humanName);
        add_kv_num(packet, len, "hteam", get_user_team(human));
        add_kv_num(packet, len, "hfrags", get_user_frags(human)); add_kv_num(packet, len, "hdeaths", get_user_deaths(human));
        if (equal(game, "tfc")) add_kv_num(packet, len, "hclass", entity_get_int(human, EV_INT_playerclass));
    }
    for (id = 1; id <= g_maxPlayers; id++) {
        if (!is_user_connected(id) || is_user_hltv(id)) continue;
        if (is_user_bot(id)) bots++; else humans++;
        if (get_user_frags(id) > leaderScore) { leaderScore = get_user_frags(id); leader = id; }
        if (id != bot && roster < 6) {
            get_user_name(id, entry, 40);
            format(entry, charsmax(entry), "%s (%s)", entry, is_user_bot(id) ? "bot" : "human");
            add_kv(packet, len, "ro", entry); roster++;
        }
    }
    add_kv_num(packet, len, "humans", humans); add_kv_num(packet, len, "bots", bots);
    if (leader > 0 && leaderScore > 0) { get_user_name(leader, entry, 40); add_kv(packet, len, "leader", entry); add_kv_num(packet, len, "lscore", leaderScore); }
    new timeleft = get_timeleft();
    if (timeleft > 0) add_kv_num(packet, len, "tleft", timeleft);
    if (equal(game, "tfc") && g_haveTeamScore) {
        for (id = 1; id <= 4; id++) if (g_haveTeamScore & (1 << id)) { formatex(entry, 8, "ts%d", id); add_kv_num(packet, len, entry, g_teamScore[id]); }
    }
    new Float:now = get_gametime();
    for (id = g_eventCount - 1; id >= 0; id--) {
        if (now - g_eventTime[id] > 90.0) break;
        formatex(entry, charsmax(entry), "%s (%ds ago)", g_eventText[id], floatround(now - g_eventTime[id], floatround_floor));
        add_kv(packet, len, "ev", entry);
    }
    if (equal(eventName, "player_chat") && g_routeReason[0]) {
        add_kv(packet, len, "via", g_routeReason);
        if (equal(g_routeReason, "name")) add_kv_num(packet, len, "addr", 1);
    }
    g_routeReason[0] = 0;
    copy(text, charsmax(text), sourceText);
    add_kv(packet, len, "text", text);

    if (socket_send(g_socket, packet, len) <= 0) return 0;
    g_pending = 1; g_pendingTest = 0; g_pendingNonce = g_nonce; g_pendingBotUserid = get_user_userid(bot); g_pendingAt = get_gametime();
    return 1;
}

stock open_bridge()
{
    if (g_socket > 0) return;
    new host[64], error;
    get_pcvar_string(g_cvarHost, host, charsmax(host));
    g_socket = socket_open(host, get_pcvar_num(g_cvarPort), SOCKET_UDP, error);
    if (g_socket <= 0) log_amx("BotChat UDP bridge open failed: %d", error);
}

stock select_bot(exclude)
{
    new candidates[32], count, id;
    new Float:now = get_gametime(), Float:cooldown = get_pcvar_float(g_cvarBotCooldown);
    for (id = 1; id <= g_maxPlayers; id++) {
        if (id != exclude && is_bot(id) && is_user_alive(id) && now - g_lastBotChat[id] >= cooldown)
            candidates[count++] = id;
    }
    if (!count) {
        for (id = 1; id <= g_maxPlayers; id++) {
            if (id != exclude && is_bot(id) && now - g_lastBotChat[id] >= cooldown)
                candidates[count++] = id;
        }
    }
    return count ? candidates[random_num(0, count - 1)] : 0;
}

// Lowercase letters/digits, other characters become single spaces.
stock lower_words(const src[], dst[], len)
{
    new i, j, c;
    for (i = 0; src[i] && j < len - 1; i++) {
        c = src[i];
        if (c >= 'A' && c <= 'Z') c += 32;
        if ((c >= 'a' && c <= 'z') || (c >= '0' && c <= '9')) dst[j++] = c;
        else if (j > 0 && dst[j - 1] != ' ') dst[j++] = ' ';
    }
    dst[j] = 0;
}

stock is_common_word(const w[])
{
    static const common[][] = { "the", "and", "bot", "guy", "man", "big", "lil", "you", "not", "with", "for", "are", "its",
        "this", "that", "what", "who", "how", "hey", "yes", "real", "player", "game", "team", "my", "your", "all", "lol", "just", "here" };
    for (new i = 0; i < sizeof(common); i++) if (equal(w, common[i])) return 1;
    return 0;
}

// Score how clearly the chat line addresses client `id` (full name, name word, or nickname prefix).
stock address_score(const words[], id)
{
    static name[64], lname[64], compact[64], word[32], token[32], restw[256], restt[64];
    get_user_name(id, name, charsmax(name));
    lower_words(name, lname, charsmax(lname));
    copy(compact, charsmax(compact), lname); replace_all(compact, charsmax(compact), " ", "");
    if (strlen(compact) < 3) return 0;
    new score = 0, wl, tl;
    copy(restw, charsmax(restw), words);
    while (restw[0]) {
        strtok(restw, word, charsmax(word), restw, charsmax(restw), ' ', 1);
        wl = strlen(word);
        if (wl < 3 || is_common_word(word)) continue;
        if (equal(word, compact)) score = max(score, 95);
        else if (wl >= 4 && containi(compact, word) == 0) score = max(score, 60 + wl);
        copy(restt, charsmax(restt), lname);
        while (restt[0]) {
            strtok(restt, token, charsmax(token), restt, charsmax(restt), ' ', 1);
            tl = strlen(token);
            if (tl < 3 || is_common_word(token)) continue;
            if (equal(word, token)) score = max(score, 70 + tl);
            else if (wl >= 4 && containi(token, word) == 0) score = max(score, 50 + wl);
        }
    }
    return score;
}

// Best-addressed bot (wantBots=1) or other human (0); 0 when nobody is clearly named.
stock find_addressed(const text[], wantBots, speaker)
{
    static words[256];
    lower_words(text, words, charsmax(words));
    new best = 0, bestScore = 0, s, id;
    for (id = 1; id <= g_maxPlayers; id++) {
        if (id == speaker || !is_user_connected(id) || is_user_hltv(id)) continue;
        if (wantBots ? !is_bot(id) : !is_human(id)) continue;
        s = address_score(words, id);
        if (s > bestScore) { bestScore = s; best = id; }
    }
    return bestScore >= 50 ? best : 0;
}

// Name > the bot that spoke in the last 12 s > recent conversation partner > anyone.
stock route_chat(human, const text[])
{
    new bot = find_addressed(text, 1, human);
    if (bot > 0) { copy(g_routeReason, charsmax(g_routeReason), "name"); return bot; }
    if (get_gametime() - g_lastServerChat <= 12.0) {
        bot = find_userid(g_lastSpeakerUserid);
        if (is_bot(bot)) { copy(g_routeReason, charsmax(g_routeReason), "reply"); return bot; }
    }
    g_routeReason[0] = 0;
    return select_conversation_bot(human);
}

stock select_conversation_bot(human)
{
    if (human > 0 && human <= g_maxPlayers && get_gametime() - g_conversationAt[human] < 90.0) {
        new previous = find_userid(g_conversationBotUserid[human]);
        if (is_bot(previous) && get_gametime() - g_lastBotChat[previous] >= get_pcvar_float(g_cvarBotCooldown))
            return previous;
    }
    return select_bot(human);
}

stock render_bot_chat(bot, const reply[])
{
    static name[64], message[MAX_SAYTEXT + 1];
    get_user_name(bot, name, charsmax(name));
    // GoldSrc colors the name from the SayText sender index. Inline color
    // bytes are Counter-Strike-specific and break native chat in other mods.
    formatex(message, charsmax(message), "^x02%s: %s^n", name, reply);
    if (g_sayText > 0) {
        message_begin(MSG_ALL, g_sayText);
        write_byte(bot); write_string(message); message_end();
    } else client_print(0, print_chat, "%s: %s", name, reply);
    server_print("%s: %s", name, reply);
}

stock schedule_ambient(Float:now)
{
    new Float:minimum = get_pcvar_float(g_cvarAmbientMin), Float:maximum = get_pcvar_float(g_cvarAmbientMax);
    if (maximum < minimum) maximum = minimum;
    g_nextAmbient = now + random_float(minimum, maximum);
}

stock mode_for_game(const game[], output[], length)
{
    if (equal(game, "tfc")) copy(output, length, "team fortress");
    else if (equal(game, "ricochet")) copy(output, length, "disc arena deathmatch");
    else copy(output, length, "deathmatch");
}

stock clean_field(value[], length)
{
    replace_all(value, length, "^t", " "); replace_all(value, length, "^n", " "); replace_all(value, length, "^r", " "); trim(value);
}

stock find_userid(userid)
{
    new id; for (id = 1; id <= g_maxPlayers; id++) if (is_user_connected(id) && get_user_userid(id) == userid) return id;
    return 0;
}

stock is_bot(id) { return id > 0 && id <= g_maxPlayers && is_user_connected(id) && is_user_bot(id) && !is_user_hltv(id); }
stock is_human(id) { return id > 0 && id <= g_maxPlayers && is_user_connected(id) && !is_user_bot(id) && !is_user_hltv(id); }
stock has_human_players() { new id; for (id = 1; id <= g_maxPlayers; id++) if (is_human(id)) return 1; return 0; }
