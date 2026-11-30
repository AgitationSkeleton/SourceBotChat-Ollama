#include <sourcemod>
#include <sdktools>
#include <ripext>
#include <clientprefs>

#define PLUGIN_VERSION "0.4.5"
#define MAX_REPLY 192
#define MAX_EVENTS 6

// Optional: tf2cc custom-class core (Civilian / Mercenary on class 10).
native int TF2CC_GetRole(int client);
native void TF2CC_GetRoleKey(int role, char[] buffer, int maxlen);

ConVar g_Enable, g_Host, g_Port, g_ServerId, g_ServerCooldown, g_BotCooldown, g_HumanCooldown, g_DirectCooldown;
ConVar g_ChatChance, g_EventChance, g_ObjectiveChance, g_StaleSeconds, g_Shadow, g_DenyNames, g_Secret, g_DebugLog;
ConVar g_AmbientMin, g_AmbientMax, g_BotReplyChance, g_BotChainMax;
ConVar g_BotKillChance, g_MonsterChance;
ConVar g_VoiceChance, g_VoiceCooldown, g_VoiceRadius;
float g_LastServerChat;
float g_LastHumanActivity;
float g_LastBotChat[MAXPLAYERS + 1];
float g_LastHumanChat[MAXPLAYERS + 1];
float g_LastVoiceCommand[MAXPLAYERS + 1];
float g_LastConversationAt[MAXPLAYERS + 1];
int g_LastConversationBotSerial[MAXPLAYERS + 1];
char g_Game[32];
bool g_Pending, g_PendingTest;
int g_LastSpeakerSerial;
char g_RouteReason[16];
float g_PendingStarted;
int g_MapGeneration;
int g_PendingGeneration, g_PendingTeam, g_PendingClass;
char g_PendingModel[PLATFORM_MAX_PATH];
char g_PendingEvent[48];
int g_PendingChainDepth;
float g_NextAmbientChat;
char g_LastModel[MAXPLAYERS + 1][PLATFORM_MAX_PATH];
int g_LastClass[MAXPLAYERS + 1], g_LastTeam[MAXPLAYERS + 1];
Handle g_MuteCookie;
bool g_Muted[MAXPLAYERS + 1];
bool g_QueuedHuman, g_QueuedHumanDirect;
int g_QueuedHumanSerial;
float g_QueuedHumanAt;
char g_QueuedHumanText[281];
char g_QueuedHumanEvent[48];
int g_QueuedVoicePreferredClass, g_QueuedVoiceMenu, g_QueuedVoiceItem;
int g_VoiceMenu = -1, g_VoiceItem = -1;
// Recent notable events, newest last.
char g_EventText[MAX_EVENTS][112];
float g_EventTime[MAX_EVENTS];
int g_EventCount;
// Monsters (Halloween bosses, Serverblight) seen this map.
float g_MonsterSeenAt[8];
char g_MonsterNames[8][40] = { "the Horseless Headless Horsemann", "MONOCULUS", "Merasmus", "skeletons", "the Skeleton King", "a ghost", "the Serverblight", "Krampus" };

public Plugin myinfo = {
    name = "Source Bot Chat",
    author = "SourceBotChat contributors",
    description = "Sandboxed local-LLM dialogue for existing game bots",
    version = PLUGIN_VERSION,
    url = ""
};

public APLRes AskPluginLoad2(Handle myself, bool late, char[] error, int err_max)
{
    MarkNativeAsOptional("TF2CC_GetRole");
    MarkNativeAsOptional("TF2CC_GetRoleKey");
    return APLRes_Success;
}

public void OnPluginStart()
{
    g_Enable = CreateConVar("sm_botchat_enabled", "0", "Enable generated bot chat", FCVAR_NOTIFY, true, 0.0, true, 1.0);
    g_Host = CreateConVar("sm_botchat_host", "127.0.0.1", "BotChat broker host");
    g_Port = CreateConVar("sm_botchat_port", "38473", "BotChat broker port", 0, true, 1.0, true, 65535.0);
    g_ServerId = CreateConVar("sm_botchat_server_id", "auto", "Unique broker server profile ID");
    g_ServerCooldown = CreateConVar("sm_botchat_server_cooldown", "3.0", "Minimum seconds between generated lines", 0, true, 2.0);
    g_BotCooldown = CreateConVar("sm_botchat_bot_cooldown", "8.0", "Minimum seconds between lines from one bot", 0, true, 5.0);
    g_HumanCooldown = CreateConVar("sm_botchat_human_cooldown", "2.0", "Minimum seconds before one human can trigger another reply", 0, true, 2.0);
    g_DirectCooldown = CreateConVar("sm_botchat_direct_cooldown", "1.0", "Minimum seconds before one human can trigger another direct reply", 0, true, 1.0);
    g_ChatChance = CreateConVar("sm_botchat_chat_chance", "1.0", "Chance to react to non-direct player chat", 0, true, 0.0, true, 1.0);
    g_EventChance = CreateConVar("sm_botchat_event_chance", "0.08", "Chance to react to ambient game events (spawns)", 0, true, 0.0, true, 1.0);
    g_ObjectiveChance = CreateConVar("sm_botchat_objective_chance", "0.50", "Chance to react to objective events", 0, true, 0.0, true, 1.0);
    g_StaleSeconds = CreateConVar("sm_botchat_stale_seconds", "10.0", "Discard responses older than this", 0, true, 2.0, true, 30.0);
    g_Shadow = CreateConVar("sm_botchat_shadow", "1", "Generate and log but do not show or relay replies", 0, true, 0.0, true, 1.0);
    g_DenyNames = CreateConVar("sm_botchat_deny_names", "SourceTV,SERVERBLIGHT", "Comma-separated bot-name fragments to exclude");
    g_Secret = CreateConVar("sm_botchat_secret", "", "Shared broker authentication secret", FCVAR_PROTECTED);
    g_DebugLog = CreateConVar("sm_botchat_debug_log", "0", "Log BotChat request-path diagnostics", 0, true, 0.0, true, 1.0);
    g_AmbientMin = CreateConVar("sm_botchat_ambient_min", "25.0", "Minimum seconds between ambient conversation attempts", 0, true, 10.0);
    g_AmbientMax = CreateConVar("sm_botchat_ambient_max", "45.0", "Maximum seconds between ambient conversation attempts", 0, true, 10.0);
    g_BotReplyChance = CreateConVar("sm_botchat_bot_reply_chance", "0.60", "Chance another bot replies to ambient bot dialogue", 0, true, 0.0, true, 1.0);
    g_BotChainMax = CreateConVar("sm_botchat_bot_chain_max", "3", "Maximum bot replies after an ambient opener", 0, true, 0.0, true, 4.0);
    g_BotKillChance = CreateConVar("sm_botchat_bot_kill_chance", "0.25", "Chance to generate bot-versus-bot kill banter", 0, true, 0.0, true, 1.0);
    g_MonsterChance = CreateConVar("sm_botchat_monster_chance", "0.60", "Chance a bot reacts when a monster appears or kills someone", 0, true, 0.0, true, 1.0);
    g_VoiceChance = CreateConVar("sm_botchat_voice_chance", "0.75", "Chance to answer a human voice command", 0, true, 0.0, true, 1.0);
    g_VoiceCooldown = CreateConVar("sm_botchat_voice_cooldown", "4.0", "Minimum seconds before one human can trigger another voice-command reply", 0, true, 1.0);
    g_VoiceRadius = CreateConVar("sm_botchat_voice_radius", "900.0", "Maximum distance for a bot to hear and answer a voice command", 0, true, 128.0, true, 4096.0);
    RegConsoleCmd("sm_botchat", Command_BotChat, "sm_botchat [mute|unmute|status|server on|server off]");
    RegAdminCmd("sm_botchat_debug", Command_Debug, ADMFLAG_GENERIC, "Show detected game identity for bots");
    RegAdminCmd("sm_botchat_test", Command_Test, ADMFLAG_ROOT, "Generate one end-to-end BotChat test reply");
    g_MuteCookie = RegClientCookie("botchat_muted", "Hide generated bot chat", CookieAccess_Private);
    GetGameFolderName(g_Game, sizeof(g_Game));
    if (IsTFamilyGame()) AddCommandListener(Command_VoiceMenu, "voicemenu");
    HookEvent("player_death", Event_PlayerDeath, EventHookMode_Post);
    HookEventEx("teamplay_point_startcapture", Event_TFObjective, EventHookMode_Post);
    HookEventEx("teamplay_point_captured", Event_TFObjective, EventHookMode_Post);
    HookEventEx("teamplay_capture_blocked", Event_TFObjective, EventHookMode_Post);
    HookEventEx("teamplay_capture_broken", Event_TFObjective, EventHookMode_Post);
    HookEventEx("teamplay_flag_event", Event_TFObjective, EventHookMode_Post);
    HookEventEx("killed_capping_player", Event_TFObjective, EventHookMode_Post);
    HookEventEx("bomb_planted", Event_Objective, EventHookMode_Post);
    HookEventEx("bomb_defused", Event_Objective, EventHookMode_Post);
    HookEventEx("hostage_rescued", Event_Objective, EventHookMode_Post);
    HookEventEx("teamplay_round_win", Event_TFObjective, EventHookMode_Post);
    HookEventEx("teamplay_round_stalemate", Event_TFObjective, EventHookMode_Post);
    HookEventEx("ctf_flag_captured", Event_Objective, EventHookMode_Post);
    HookEventEx("object_destroyed", Event_Objective, EventHookMode_Post);
    HookEventEx("death_match_end", Event_Objective, EventHookMode_Post);
    HookEventEx("round_end", Event_Objective, EventHookMode_Post);
    HookEventEx("player_spawn", Event_BotSpawn, EventHookMode_Post);
    // Halloween bosses (TF2; missing events are skipped silently).
    HookEventEx("pumpkin_lord_killed", Event_Halloween, EventHookMode_Post);
    HookEventEx("merasmus_killed", Event_Halloween, EventHookMode_Post);
    HookEventEx("merasmus_escaped", Event_Halloween, EventHookMode_Post);
    HookEventEx("eyeball_boss_killed", Event_Halloween, EventHookMode_Post);
    HookEventEx("eyeball_boss_escaped", Event_Halloween, EventHookMode_Post);
    // Mann vs. Machine (only acted on while the game rules say MvM is running).
    HookEventEx("mvm_begin_wave", Event_MvM, EventHookMode_Post);
    HookEventEx("mvm_wave_complete", Event_MvM, EventHookMode_Post);
    HookEventEx("mvm_wave_failed", Event_MvM, EventHookMode_Post);
    HookEventEx("mvm_mission_complete", Event_MvM, EventHookMode_Post);
    HookEventEx("mvm_tank_destroyed_by_players", Event_MvM, EventHookMode_Post);
    HookEventEx("mvm_bomb_alarm_triggered", Event_MvM, EventHookMode_Post);
    HookEventEx("mvm_bomb_reset_by_player", Event_MvM, EventHookMode_Post);
    AutoExecConfig(true, "botchat");
    g_NextAmbientChat = GetEngineTime() + 30.0;
    CreateTimer(5.0, Timer_AmbientChat, _, TIMER_REPEAT);
    CreateTimer(0.5, Timer_QueuedHumanChat, _, TIMER_REPEAT);
}

public void OnConfigsExecuted()
{
    // botchat.cfg is shared by every process using this install and runs after the server's own cfg on
    // each map change, so per-process settings (server id, enabled, shadow) live in botchat_<hostport>.cfg,
    // executed here so they always win. Without it, shared defaults silently disable the plugin.
    ConVar hostport = FindConVar("hostport");
    int port = hostport == null ? 0 : hostport.IntValue;
    char instance[PLATFORM_MAX_PATH];
    Format(instance, sizeof(instance), "cfg/sourcemod/botchat_%d.cfg", port);
    if (port > 0 && FileExists(instance)) {
        ServerCommand("exec sourcemod/botchat_%d.cfg", port);
        ServerExecute();
    }
    LoadServerState();
    for (int i = 1; i <= MaxClients; i++) CacheBotIdentity(i);
}

void GetServerIds(char[] uniqueId, int uniqueLen, char[] relayId, int relayLen)
{
    g_ServerId.GetString(relayId, relayLen);
    ConVar hostport = FindConVar("hostport");
    int port = hostport == null ? 0 : hostport.IntValue;
    if (port > 0) Format(uniqueId, uniqueLen, "%s-%d", relayId, port);
    else strcopy(uniqueId, uniqueLen, relayId);
}

void GetStatePath(char[] path, int maxlen)
{
    ConVar hostport = FindConVar("hostport");
    int port = hostport == null ? 0 : hostport.IntValue;
    BuildPath(Path_SM, path, maxlen, "data/botchat_state_%d.kv", port);
}

void SaveServerState()
{
    char path[PLATFORM_MAX_PATH], id[96], relayId[64]; GetStatePath(path, sizeof(path)); GetServerIds(id, sizeof(id), relayId, sizeof(relayId));
    KeyValues kv = new KeyValues("BotChatState"); kv.ImportFromFile(path); kv.JumpToKey(id, true); kv.SetNum("enabled", g_Enable.BoolValue); kv.SetNum("shadow", g_Shadow.BoolValue); kv.Rewind(); kv.ExportToFile(path); delete kv;
}

void LoadServerState()
{
    char path[PLATFORM_MAX_PATH], id[96], relayId[64]; GetStatePath(path, sizeof(path)); GetServerIds(id, sizeof(id), relayId, sizeof(relayId));
    KeyValues kv = new KeyValues("BotChatState");
    if (kv.ImportFromFile(path) && kv.JumpToKey(id, false)) { g_Enable.BoolValue = kv.GetNum("enabled", g_Enable.BoolValue ? 1 : 0) != 0; g_Shadow.BoolValue = kv.GetNum("shadow", g_Shadow.BoolValue ? 1 : 0) != 0; }
    delete kv;
}

public void OnMapStart()
{
    g_MapGeneration++;
    g_LastHumanActivity = 0.0;
    g_NextAmbientChat = GetEngineTime() + GetRandomFloat(30.0, 60.0);
    g_EventCount = 0;
    for (int i = 0; i < sizeof(g_MonsterSeenAt); i++) g_MonsterSeenAt[i] = 0.0;
    for (int i = 1; i <= MaxClients; i++) { g_LastModel[i][0] = 0; g_LastClass[i] = 0; g_LastTeam[i] = 0; }
    char map[64]; GetCurrentMap(map, sizeof(map));
    if (StrContains(map, "krampus", false) != -1) g_MonsterSeenAt[7] = GetEngineTime();
}
public void OnClientDisconnect(int client) { g_Muted[client] = false; g_LastHumanChat[client] = 0.0; g_LastVoiceCommand[client] = 0.0; g_LastConversationAt[client] = 0.0; g_LastConversationBotSerial[client] = 0; g_LastModel[client][0] = 0; g_LastClass[client] = 0; g_LastTeam[client] = 0; }
public void OnClientCookiesCached(int client)
{
    char value[8]; GetClientCookie(client, g_MuteCookie, value, sizeof(value)); g_Muted[client] = StrEqual(value, "1");
}

public Action Command_BotChat(int client, int args)
{
    if (args == 0) {
        char host[64]; g_Host.GetString(host, sizeof(host));
        ReplyToCommand(client, "[BotChat] server %s; you are %s; mode %s; broker %s:%d", g_Enable.BoolValue ? "enabled" : "disabled", (client > 0 && g_Muted[client]) ? "muted" : "listening", g_Shadow.BoolValue ? "shadow" : "live", host, g_Port.IntValue);
        return Plugin_Handled;
    }
    char arg[16]; GetCmdArg(1, arg, sizeof(arg));
    if (StrEqual(arg, "mute", false) && client > 0) { g_Muted[client] = true; SetClientCookie(client, g_MuteCookie, "1"); ReplyToCommand(client, "[BotChat] Generated bot chat hidden for you."); return Plugin_Handled; }
    if (StrEqual(arg, "unmute", false) && client > 0) { g_Muted[client] = false; SetClientCookie(client, g_MuteCookie, "0"); ReplyToCommand(client, "[BotChat] Generated bot chat restored for you."); return Plugin_Handled; }
    if (StrEqual(arg, "status", false)) { ReplyToCommand(client, "[BotChat] v%s enabled=%d shadow=%d pending=%d mvm=%d", PLUGIN_VERSION, g_Enable.BoolValue, g_Shadow.BoolValue, g_Pending, IsMvM()); return Plugin_Handled; }
    if (!StrEqual(arg, "server", false) || !CheckCommandAccess(client, "sm_botchat_server", ADMFLAG_GENERIC)) { ReplyToCommand(client, "Usage: !botchat [mute|unmute|status|server on|server off]"); return Plugin_Handled; }
    char state[16]; GetCmdArg(2, state, sizeof(state));
    if (StrEqual(state, "on", false)) { g_Enable.BoolValue = true; g_Shadow.BoolValue = false; }
    else if (StrEqual(state, "off", false)) g_Enable.BoolValue = false;
    else { ReplyToCommand(client, "Usage: !botchat server [on|off]"); return Plugin_Handled; }
    SaveServerState(); ReplyToCommand(client, "[BotChat] Server %s", g_Enable.BoolValue ? "enabled" : "disabled");
    return Plugin_Handled;
}

public Action Command_Debug(int client, int args)
{
    char model[PLATFORM_MAX_PATH], map[64], mode[64], serverId[96], relayId[64], role[32];
    GetCurrentMap(map, sizeof(map));
    GetGameMode(mode, sizeof(mode));
    GetServerIds(serverId, sizeof(serverId), relayId, sizeof(relayId));
    ReplyToCommand(client, "[BotChat] v%s game=%s map=%s mode=%s server=%s mvm=%d", PLUGIN_VERSION, g_Game, map, mode, serverId, IsMvM());
    for (int i = 1; i <= MaxClients; i++) if (IsClientInGame(i) && IsFakeClient(i)) {
        GetClientModel(i, model, sizeof(model)); int classId = HasEntProp(i, Prop_Send, "m_iClass") ? GetEntProp(i, Prop_Send, "m_iClass") : 0;
        GetRoleKey(i, role, sizeof(role));
        ReplyToCommand(client, "[BotChat] #%d %N team=%d class=%d role=%s eligible=%d model=%s", i, i, GetClientTeam(i), classId, role, IsEligibleBotIgnoringCooldown(i), model);
    }
    return Plugin_Handled;
}

public Action Command_Test(int client, int args)
{
    if (!g_Enable.BoolValue) { ReplyToCommand(client, "[BotChat] Disabled."); return Plugin_Handled; }
    if (g_Pending) { ReplyToCommand(client, "[BotChat] A request is already pending."); return Plugin_Handled; }
    int bot = SelectBot(0);
    if (bot <= 0) { ReplyToCommand(client, "[BotChat] No eligible bot is available."); return Plugin_Handled; }
    ReplyToCommand(client, "[BotChat] Testing with %N.", bot);
    g_PendingTest = true;
    RequestReply(bot, 0, "admin_test", "The server admin is checking whether you can talk. Say hi in character.");
    return Plugin_Handled;
}

public void OnClientSayCommand_Post(int client, const char[] command, const char[] args)
{
    if (!g_Enable.BoolValue || !IsHuman(client) || args[0] == '!' || args[0] == '/') return;
    g_LastHumanActivity = GetEngineTime();
    int bot = FindAddressedBot(args);
    // A line aimed at another human player is their conversation, not ours.
    if (bot <= 0 && IsTalkingToOtherHuman(client, args)) return;
    bot = RouteChat(client, args);
    if (!g_RouteReason[0]) bot = 0;
    bool continuing = GetEngineTime() - g_LastConversationAt[client] < 90.0;
    bool direct = bot > 0 || continuing || IsConversationBait(args);
    float cooldown = direct ? g_DirectCooldown.FloatValue : g_HumanCooldown.FloatValue;
    if (g_Pending || GetEngineTime() - g_LastServerChat < g_ServerCooldown.FloatValue || GetEngineTime() - g_LastHumanChat[client] < cooldown) {
        g_QueuedHuman = true; g_QueuedHumanDirect = direct; g_QueuedHumanSerial = GetClientSerial(client); g_QueuedHumanAt = GetEngineTime();
        strcopy(g_QueuedHumanText, sizeof(g_QueuedHumanText), args);
        strcopy(g_QueuedHumanEvent, sizeof(g_QueuedHumanEvent), "player_chat");
        g_QueuedVoicePreferredClass = 0; g_QueuedVoiceMenu = -1; g_QueuedVoiceItem = -1;
        return;
    }
    if (!direct && GetRandomFloat(0.0, 1.0) > g_ChatChance.FloatValue) return;
    if (bot <= 0) bot = SelectConversationBot(client);
    g_LastHumanChat[client] = GetEngineTime();
    if (bot > 0) { g_LastConversationBotSerial[client] = GetClientSerial(bot); g_LastConversationAt[client] = GetEngineTime(); }
    if (bot > 0) RequestReply(bot, client, "player_chat", args);
}

public Action Command_VoiceMenu(int client, const char[] command, int argc)
{
    if (!g_Enable.BoolValue || !IsHuman(client) || !IsPlayingTeam(client) || argc < 2) return Plugin_Continue;
    char menuArg[8], itemArg[8], label[96];
    GetCmdArg(1, menuArg, sizeof(menuArg)); GetCmdArg(2, itemArg, sizeof(itemArg));
    int menu = StringToInt(menuArg), item = StringToInt(itemArg), preferredClass;
    if (!GetVoiceCommandLabel(client, menu, item, label, sizeof(label), preferredClass)) return Plugin_Continue;

    float now = GetEngineTime();
    if (now - g_LastVoiceCommand[client] < g_VoiceCooldown.FloatValue || GetRandomFloat(0.0, 1.0) > g_VoiceChance.FloatValue)
        return Plugin_Continue;
    g_LastVoiceCommand[client] = now; g_LastHumanActivity = now;

    if (g_Pending || now - g_LastServerChat < g_ServerCooldown.FloatValue) {
        g_QueuedHuman = true; g_QueuedHumanDirect = true; g_QueuedHumanSerial = GetClientSerial(client); g_QueuedHumanAt = now;
        strcopy(g_QueuedHumanText, sizeof(g_QueuedHumanText), label);
        strcopy(g_QueuedHumanEvent, sizeof(g_QueuedHumanEvent), "voice_command");
        g_QueuedVoicePreferredClass = preferredClass; g_QueuedVoiceMenu = menu; g_QueuedVoiceItem = item;
        return Plugin_Continue;
    }
    int bot = SelectVoiceBot(client, preferredClass);
    if (bot > 0) { g_VoiceMenu = menu; g_VoiceItem = item; RequestReply(bot, client, "voice_command", label); }
    return Plugin_Continue;
}

bool IsTFamilyGame()
{
    return StrEqual(g_Game, "tf") || StrEqual(g_Game, "pf2") || StrEqual(g_Game, "tf2classic") ||
        StrEqual(g_Game, "tf2classified") || StrEqual(g_Game, "tf_goldrush") || StrEqual(g_Game, "open_fortress");
}

bool IsMvM()
{
    if (!StrEqual(g_Game, "tf")) return false;
    if (FindSendPropInfo("CTFGameRulesProxy", "m_bPlayingMannVsMachine") == -1) return false;
    return GameRules_GetProp("m_bPlayingMannVsMachine") != 0;
}

int GetClassId(int client)
{
    return HasEntProp(client, Prop_Send, "m_iClass") ? GetEntProp(client, Prop_Send, "m_iClass") : 0;
}

// Open Fortress Mercenary menus differ from the TF layout (scripts/voicecommands_of_*.txt).
bool GetVoiceCommandLabel(int client, int menu, int item, char[] label, int maxlen, int &preferredClass)
{
    preferredClass = 0;
    if (StrEqual(g_Game, "open_fortress") && GetClassId(client) == 10) {
        bool team = GetClientTeam(client) == 2 || GetClientTeam(client) == 3;
        static const char ffa0[][] = { "Battle cry!", "Thanks!", "Go! Go! Go!", "Go left!", "Go right!", "Yes.", "No." };
        static const char ffa1[][] = { "Cheers!", "Jeers!", "Positive!", "Negative!", "Nice shot!", "Good job!" };
        static const char team1[][] = { "Help!", "Incoming!", "Cheers!", "Jeers!", "Positive!", "Negative!", "Nice shot!", "Good job!" };
        if (menu == 0 && item >= 0 && item < sizeof(ffa0)) { strcopy(label, maxlen, ffa0[item]); return true; }
        if (menu == 1 && !team && item >= 0 && item < sizeof(ffa1)) { strcopy(label, maxlen, ffa1[item]); return true; }
        if (menu == 1 && team && item >= 0 && item < sizeof(team1)) { strcopy(label, maxlen, team1[item]); return true; }
        return false;
    }
    if (menu == 0) {
        switch (item) {
            case 0: { strcopy(label, maxlen, "Medic!"); preferredClass = 5; }
            case 1: strcopy(label, maxlen, "Thanks!");
            case 2: strcopy(label, maxlen, "Go! Go! Go!");
            case 3: strcopy(label, maxlen, "Move up!");
            case 4: strcopy(label, maxlen, "Go left!");
            case 5: strcopy(label, maxlen, "Go right!");
            case 6: strcopy(label, maxlen, "Yes.");
            case 7: strcopy(label, maxlen, "No.");
            case 8: strcopy(label, maxlen, "Pass to me!");
            default: return false;
        }
        return true;
    }
    if (menu == 1) {
        switch (item) {
            case 0: strcopy(label, maxlen, "Incoming!");
            case 1: strcopy(label, maxlen, "Spy!");
            case 2: strcopy(label, maxlen, "Sentry ahead!");
            case 3: { strcopy(label, maxlen, "Need a Teleporter here!"); preferredClass = 9; }
            case 4: { strcopy(label, maxlen, "Need a Dispenser here!"); preferredClass = 9; }
            case 5: { strcopy(label, maxlen, "Need a Sentry here!"); preferredClass = 9; }
            case 6: { strcopy(label, maxlen, "Activate UberCharge!"); preferredClass = 5; }
            case 7: { strcopy(label, maxlen, "UberCharge ready!"); preferredClass = 5; }
            case 8: strcopy(label, maxlen, "Pass to me!");
            default: return false;
        }
        return true;
    }
    if (menu == 2) {
        switch (item) {
            case 0: strcopy(label, maxlen, "Help!");
            case 1: strcopy(label, maxlen, "Battle cry!");
            case 2: strcopy(label, maxlen, "Cheers!");
            case 3: strcopy(label, maxlen, "Jeers!");
            case 4: strcopy(label, maxlen, "Positive!");
            case 5: strcopy(label, maxlen, "Negative!");
            case 6: strcopy(label, maxlen, "Nice shot!");
            case 7: strcopy(label, maxlen, "Good job!");
            default: return false;
        }
        return true;
    }
    return false;
}

public Action Timer_QueuedHumanChat(Handle timer)
{
    if (!g_QueuedHuman) return Plugin_Continue;
    if (GetEngineTime() - g_QueuedHumanAt > 15.0) { g_QueuedHuman = false; return Plugin_Continue; }
    if (!g_Enable.BoolValue || g_Pending || GetEngineTime() - g_LastServerChat < g_ServerCooldown.FloatValue) return Plugin_Continue;
    int client = GetClientFromSerial(g_QueuedHumanSerial);
    if (!IsHuman(client) || !IsPlayingTeam(client)) { g_QueuedHuman = false; return Plugin_Continue; }
    float cooldown = g_QueuedHumanDirect ? g_DirectCooldown.FloatValue : g_HumanCooldown.FloatValue;
    if (GetEngineTime() - g_LastHumanChat[client] < cooldown) return Plugin_Continue;
    int bot;
    bool voice = StrEqual(g_QueuedHumanEvent, "voice_command");
    if (voice) bot = SelectVoiceBot(client, g_QueuedVoicePreferredClass);
    else {
        bot = RouteChat(client, g_QueuedHumanText);
    }
    if (bot <= 0) return Plugin_Continue;
    char text[sizeof(g_QueuedHumanText)]; strcopy(text, sizeof(text), g_QueuedHumanText);
    g_QueuedHuman = false; g_LastHumanChat[client] = GetEngineTime();
    g_LastConversationBotSerial[client] = GetClientSerial(bot); g_LastConversationAt[client] = GetEngineTime();
    if (voice) { g_VoiceMenu = g_QueuedVoiceMenu; g_VoiceItem = g_QueuedVoiceItem; }
    RequestReply(bot, client, g_QueuedHumanEvent, text);
    return Plugin_Continue;
}

bool IsSmacktalk(const char[] text)
{
    return StrContains(text, "trash", false) != -1 || StrContains(text, "suck", false) != -1 || StrContains(text, "idiot", false) != -1 || StrContains(text, "noob", false) != -1 || StrContains(text, "ez", false) != -1;
}

bool IsConversationBait(const char[] text)
{
    return StrContains(text, "bot", false) != -1 || StrContains(text, "real", false) != -1 ||
        StrContains(text, "?", false) != -1 || StrContains(text, "rtv", false) != -1 ||
        StrContains(text, "medic", false) != -1 || StrContains(text, "heal", false) != -1 ||
        StrContains(text, "help", false) != -1 || StrContains(text, "custom", false) != -1 ||
        StrContains(text, "weapon", false) != -1 ||
        StrContains(text, "how ", false) != -1 || StrContains(text, "what ", false) != -1 ||
        StrContains(text, "why ", false) != -1 || StrContains(text, "who ", false) != -1 ||
        StrContains(text, "where ", false) != -1 || StrContains(text, "can ", false) != -1 ||
        StrContains(text, "wtf", false) != -1 || IsSmacktalk(text);
}

// ---------- addressing by name / nickname ----------

bool IsCommonWord(const char[] w)
{
    static const char common[][] = { "the", "and", "bot", "bots", "guy", "man", "mr", "dr", "big", "lil", "little", "one", "you",
        "not", "even", "with", "for", "are", "its", "his", "her", "this", "that", "from", "have", "what", "who", "how", "hey",
        "yes", "real", "player", "game", "team", "red", "blu", "blue", "tf", "of", "in", "is", "my", "me", "your", "our", "all",
        "lol", "just", "here", "there", "when", "why", "where", "can", "get", "got", "good", "bad", "nice" };
    for (int i = 0; i < sizeof(common); i++) if (StrEqual(w, common[i])) return true;
    return false;
}

void LowerAlnum(const char[] src, char[] dst, int maxlen, bool keepSpaces)
{
    int j;
    for (int i = 0; src[i] && j < maxlen - 1; i++) {
        int c = CharToLower(src[i]);
        if ((c >= 'a' && c <= 'z') || (c >= '0' && c <= '9')) dst[j++] = c;
        else if (keepSpaces && j > 0 && dst[j - 1] != ' ') dst[j++] = ' ';
    }
    dst[j] = 0;
}

// How strongly a chat line addresses this client by full name, a name word or a nickname prefix.
int AddressScore(const char[] textWords, int wordCount, char[][] words, int client)
{
    char name[64], lname[64], compact[64], tokens[8][32];
    GetClientName(client, name, sizeof(name));
    LowerAlnum(name, lname, sizeof(lname), true);
    LowerAlnum(name, compact, sizeof(compact), false);
    if (strlen(compact) < 3) return 0;
    int score;
    char padded[300]; Format(padded, sizeof(padded), " %s ", textWords);
    char needle[70]; Format(needle, sizeof(needle), " %s ", lname);
    if (StrContains(padded, needle) != -1) score = 100;
    int tokenCount = ExplodeString(lname, " ", tokens, sizeof(tokens), sizeof(tokens[]));
    for (int w = 0; w < wordCount; w++) {
        int wl = strlen(words[w]);
        if (wl < 3 || IsCommonWord(words[w])) continue;
        if (StrEqual(words[w], compact)) score = score > 95 ? score : 95;
        else if (wl >= 4 && StrContains(compact, words[w]) == 0) score = score > 60 + wl ? score : 60 + wl;
        for (int t = 0; t < tokenCount; t++) {
            int tl = strlen(tokens[t]);
            if (tl < 3 || IsCommonWord(tokens[t])) continue;
            if (StrEqual(words[w], tokens[t])) score = score > 70 + tl ? score : 70 + tl;
            else if (wl >= 4 && StrContains(tokens[t], words[w]) == 0) score = score > 50 + wl ? score : 50 + wl;
        }
    }
    return score;
}

// Best-addressed client among bots (wantBots) or humans other than `speaker`; 0 if none.
int FindAddressed(const char[] text, bool wantBots, int speaker, int &bestScore)
{
    char lowered[256], words[24][32];
    LowerAlnum(text, lowered, sizeof(lowered), true);
    int wordCount = ExplodeString(lowered, " ", words, sizeof(words), sizeof(words[]));
    int best; bestScore = 0;
    for (int i = 1; i <= MaxClients; i++) {
        if (i == speaker || !IsClientInGame(i)) continue;
        if (wantBots ? !IsEligibleBotIgnoringCooldown(i) : (IsFakeClient(i) || IsClientSourceTV(i))) continue;
        int s = AddressScore(lowered, wordCount, words, i);
        if (s > bestScore) { bestScore = s; best = i; }
    }
    return bestScore >= 50 ? best : 0;
}

int FindAddressedBot(const char[] text)
{
    int score;
    return FindAddressed(text, true, 0, score);
}

// "erm civilian.. that's an umbrella" -> the Civilian bot. Returns 0 unless exactly one class is named.
int FindBotByClassWord(const char[] text)
{
    if (!IsTFamilyGame()) return 0;
    static const char words[][] = { "scout", "sniper", "soldier", "solly", "demo", "demoman", "medic", "heavy", "hoovy", "pyro", "spy", "engi", "engie", "engineer", "civ", "civilian", "merc", "mercenary" };
    static const int classes[] = { 1, 2, 3, 3, 4, 4, 5, 6, 6, 7, 8, 9, 9, 9, 10, 10, 11, 11 };   // 11 = mercenary role
    char lowered[256], tokens[24][32];
    LowerAlnum(text, lowered, sizeof(lowered), true);
    int count = ExplodeString(lowered, " ", tokens, sizeof(tokens), sizeof(tokens[]));
    int wanted;
    for (int t = 0; t < count; t++) {
        for (int w = 0; w < sizeof(words); w++) {
            if (!StrEqual(tokens[t], words[w])) continue;
            if (wanted && wanted != classes[w]) return 0;
            wanted = classes[w];
        }
    }
    if (!wanted) return 0;
    int candidates[MAXPLAYERS], n;
    char role[32], model[PLATFORM_MAX_PATH];
    for (int i = 1; i <= MaxClients; i++) {
        if (!IsEligibleBotIgnoringCooldown(i)) continue;
        int cls = HasEntProp(i, Prop_Send, "m_iClass") ? GetEntProp(i, Prop_Send, "m_iClass") : g_LastClass[i];
        GetRoleKey(i, role, sizeof(role)); GetClientModel(i, model, sizeof(model));
        bool isMerc = StrEqual(role, "mercenary") || StrContains(model, "merc", false) != -1 || (StrEqual(g_Game, "open_fortress") && cls == 10);
        bool match = wanted == 11 ? isMerc : (cls == wanted && !(wanted == 10 && isMerc));
        if (match) candidates[n++] = i;
    }
    return n ? candidates[GetRandomInt(0, n - 1)] : 0;
}

// The bot that spoke in the last few seconds is who a player is most likely answering.
int RecentSpeakerBot()
{
    if (GetEngineTime() - g_LastServerChat > 12.0) return 0;
    int bot = GetClientFromSerial(g_LastSpeakerSerial);
    return IsEligibleBotIgnoringCooldown(bot) ? bot : 0;
}

// Name > class mention > the bot that just spoke > recent conversation partner > anyone.
int RouteChat(int human, const char[] text)
{
    int bot = FindAddressedBot(text);
    if (bot > 0) { strcopy(g_RouteReason, sizeof(g_RouteReason), "name"); return bot; }
    bot = FindBotByClassWord(text);
    if (bot > 0) { strcopy(g_RouteReason, sizeof(g_RouteReason), "class"); return bot; }
    bot = RecentSpeakerBot();
    if (bot > 0) { strcopy(g_RouteReason, sizeof(g_RouteReason), "reply"); return bot; }
    g_RouteReason[0] = 0;
    return SelectConversationBot(human);
}

// True when the line names another human player more clearly than any bot.
bool IsTalkingToOtherHuman(int speaker, const char[] text)
{
    int botScore, humanScore;
    FindAddressed(text, true, speaker, botScore);
    int other = FindAddressed(text, false, speaker, humanScore);
    return other > 0 && humanScore > botScore;
}

int SelectConversationBot(int human)
{
    int previous = GetClientFromSerial(g_LastConversationBotSerial[human]);
    if (GetEngineTime() - g_LastConversationAt[human] < 90.0 && IsEligibleBot(previous)) return previous;
    return SelectBot(human);
}

int SelectVoiceBot(int human, int preferredClass)
{
    if (!IsHuman(human) || !IsPlayerAlive(human)) return 0;
    int preferred[MAXPLAYERS], preferredCount, teammates[MAXPLAYERS], teammateCount;
    int humanTeam = GetClientTeam(human);
    bool ffa = humanTeam < 2;
    float humanPosition[3], botPosition[3];
    GetClientAbsOrigin(human, humanPosition);
    for (int i = 1; i <= MaxClients; i++) {
        if (!IsEligibleBot(i) || !IsPlayerAlive(i) || (!ffa && GetClientTeam(i) != humanTeam)) continue;
        GetClientAbsOrigin(i, botPosition);
        if (GetVectorDistance(humanPosition, botPosition) > g_VoiceRadius.FloatValue) continue;
        teammates[teammateCount++] = i;
        if (preferredClass > 0) {
            int classId = HasEntProp(i, Prop_Send, "m_iClass") ? GetEntProp(i, Prop_Send, "m_iClass") : g_LastClass[i];
            if (classId == preferredClass) preferred[preferredCount++] = i;
        }
    }
    if (preferredCount) return preferred[GetRandomInt(0, preferredCount - 1)];
    return teammateCount ? teammates[GetRandomInt(0, teammateCount - 1)] : 0;
}

// ---------- recent events ----------

void PushEvent(const char[] text)
{
    if (g_EventCount == MAX_EVENTS) {
        for (int i = 1; i < MAX_EVENTS; i++) { strcopy(g_EventText[i - 1], sizeof(g_EventText[]), g_EventText[i]); g_EventTime[i - 1] = g_EventTime[i]; }
        g_EventCount--;
    }
    strcopy(g_EventText[g_EventCount], sizeof(g_EventText[]), text);
    g_EventTime[g_EventCount] = GetEngineTime();
    g_EventCount++;
}

void Describe(int client, char[] out, int maxlen)
{
    char name[48]; GetClientName(client, name, sizeof(name));
    Format(out, maxlen, "%s%s", name, IsFakeClient(client) ? "" : " (human)");
}

int MonsterFromWeapon(const char[] weapon)
{
    if (StrContains(weapon, "headtaker", false) != -1 || StrContains(weapon, "hatman", false) != -1 || StrContains(weapon, "horsemann", false) != -1) return 0;
    if (StrContains(weapon, "eyeball", false) != -1 || StrContains(weapon, "monoculus", false) != -1) return 1;
    if (StrContains(weapon, "merasmus", false) != -1) return 2;
    if (StrContains(weapon, "skeleton", false) != -1 || StrContains(weapon, "tf_zombie", false) != -1) return 3;
    return -1;
}

bool IsServerblightClient(int client)
{
    if (client <= 0 || client > MaxClients || !IsClientInGame(client) || !IsFakeClient(client)) return false;
    char name[32]; GetClientName(client, name, sizeof(name));
    return StrEqual(name, "SERVERBLIGHT", false);
}

public void Event_PlayerDeath(Event event, const char[] name, bool dontBroadcast)
{
    int victim = GetClientOfUserId(event.GetInt("userid"));
    int attacker = GetClientOfUserId(event.GetInt("attacker"));
    CacheBotIdentity(victim); CacheBotIdentity(attacker);
    char weapon[64]; event.GetString("weapon", weapon, sizeof(weapon)); NormalizeWeaponName(weapon, sizeof(weapon));
    int monster = IsServerblightClient(attacker) ? 6 : MonsterFromWeapon(weapon);
    if (monster == 6) attacker = 0;

    // Record the death in the recent-event feed (cheap string work, no I/O).
    if (victim > 0 && victim <= MaxClients && IsClientInGame(victim) && !IsServerblightClient(victim)) {
        char v[64], a[64], line[112];
        Describe(victim, v, sizeof(v));
        if (monster >= 0) Format(line, sizeof(line), "%s was killed by %s", v, g_MonsterNames[monster]);
        else if (attacker > 0 && attacker != victim && IsClientInGame(attacker)) { Describe(attacker, a, sizeof(a)); Format(line, sizeof(line), "%s killed %s%s%s", a, v, weapon[0] ? " with " : "", weapon); }
        else Format(line, sizeof(line), "%s died", v);
        PushEvent(line);
        if (monster >= 0) g_MonsterSeenAt[monster] = GetEngineTime();
    }

    // A kill involving a human is a reaction to that player, so it ignores the post-chat quiet period.
    bool humanInvolved = IsHuman(victim) || IsHuman(attacker);
    if (!(humanInvolved ? CanGenerate() : CanGenerateBackground())) return;
    char details[192];
    if (monster >= 0) {
        if (GetRandomFloat(0.0, 1.0) > g_MonsterChance.FloatValue) return;
        if (IsEligibleBot(victim)) { Format(details, sizeof(details), "monster=%s weapon=%s", g_MonsterNames[monster], weapon); RequestReply(victim, 0, "killed_by_monster", details); }
        else if (IsHuman(victim)) {
            int bot = SelectBot(0);
            char vn[48]; GetClientName(victim, vn, sizeof(vn));
            Format(details, sizeof(details), "monster=%s victim=%s", g_MonsterNames[monster], vn);
            if (bot > 0) RequestReply(bot, victim, "monster_killed_player", details);
        }
        return;
    }
    if (attacker <= 0 || attacker == victim) return;
    Format(details, sizeof(details), "weapon=%s dominated=%d revenge=%d", weapon, event.GetInt("dominated"), event.GetInt("revenge"));
    if (IsEligibleBot(attacker) && IsHuman(victim)) RequestReply(attacker, victim, "killed_human", details);
    else if (IsEligibleBot(victim) && IsHuman(attacker)) RequestReply(victim, attacker, "killed_by_human", details);
    else if (IsMvM() && IsFakeClient(victim) && GetClientTeam(victim) == 3 && IsEligibleBot(attacker) && GetRandomFloat(0.0, 1.0) <= g_BotKillChance.FloatValue) {
        Format(details, sizeof(details), "opponent=a robot weapon=%s", weapon);
        RequestReplyContext(attacker, 0, "killed_robot", details, "", 0);
    }
    else if (IsMvM() && IsEligibleBot(victim) && IsFakeClient(attacker) && GetClientTeam(attacker) == 3 && GetRandomFloat(0.0, 1.0) <= g_BotKillChance.FloatValue * 2.0) {
        Format(details, sizeof(details), "opponent=a robot weapon=%s", weapon);
        RequestReplyContext(victim, 0, "killed_by_robot", details, "", 0);
    }
    else if (IsEligibleBot(attacker) && IsEligibleBot(victim) && GetRandomFloat(0.0, 1.0) <= g_BotKillChance.FloatValue) {
        bool killerSpeaks = GetRandomInt(0, 1) == 1;
        int speaker = killerSpeaks ? attacker : victim;
        int other = killerSpeaks ? victim : attacker;
        char otherName[64]; GetClientName(other, otherName, sizeof(otherName));
        Format(details, sizeof(details), "opponent=%s result=%s weapon=%s dominated=%d revenge=%d", otherName,
            killerSpeaks ? "killed_opponent" : "was_killed", weapon, event.GetInt("dominated"), event.GetInt("revenge"));
        RequestReplyContext(speaker, 0, killerSpeaks ? "killed_bot" : "killed_by_bot", details, otherName, 0);
    }
}

void NormalizeWeaponName(char[] weapon, int maxlen)
{
    if (StrEqual(weapon, "quake_rl", false)) strcopy(weapon, maxlen, "The Original");
    else if (StrEqual(weapon, "tf_projectile_rocket", false)) strcopy(weapon, maxlen, "rocket launcher");
    else if (StrEqual(weapon, "tf_projectile_pipe", false)) strcopy(weapon, maxlen, "grenade launcher");
    else if (StrEqual(weapon, "tf_projectile_pipe_remote", false)) strcopy(weapon, maxlen, "stickybomb launcher");
}

// ---------- monsters ----------

public void OnEntityCreated(int entity, const char[] classname)
{
    int monster = -1;
    if (StrEqual(classname, "headless_hatman")) monster = 0;
    else if (StrEqual(classname, "eyeball_boss")) monster = 1;
    else if (StrEqual(classname, "merasmus")) monster = 2;
    else if (StrEqual(classname, "tf_zombie")) monster = 3;
    if (monster < 0) return;
    DataPack pack = new DataPack();
    pack.WriteCell(EntIndexToEntRef(entity)); pack.WriteCell(monster); pack.WriteCell(g_MapGeneration);
    RequestFrame(Frame_MonsterSpawned, pack);
}

public void Frame_MonsterSpawned(DataPack pack)
{
    pack.Reset();
    int entity = EntRefToEntIndex(pack.ReadCell());
    int monster = pack.ReadCell(), generation = pack.ReadCell();
    delete pack;
    if (generation != g_MapGeneration || entity == INVALID_ENT_REFERENCE) return;
    if (monster == 3) {
        char target[32]; GetEntPropString(entity, Prop_Data, "m_iName", target, sizeof(target));
        if (StrEqual(target, "SkeletonKing")) monster = 4;
        // A tf_zombie while the SERVERBLIGHT client exists is the Serverblight, not a skeleton.
        for (int i = 1; i <= MaxClients; i++) if (IsServerblightClient(i)) { monster = 6; break; }
    }
    float now = GetEngineTime();
    bool fresh = now - g_MonsterSeenAt[monster] > 60.0;
    g_MonsterSeenAt[monster] = now;
    if (!fresh) return;
    char line[112]; Format(line, sizeof(line), "%s appeared on the map", g_MonsterNames[monster]);
    PushEvent(line);
    if (!CanGenerateBackgroundLoose() || GetRandomFloat(0.0, 1.0) > g_MonsterChance.FloatValue) return;
    int bot = SelectBot(0);
    char details[96]; Format(details, sizeof(details), "monster=%s", g_MonsterNames[monster]);
    if (bot > 0) RequestReply(bot, 0, "monster_appeared", details);
}

public void Event_Halloween(Event event, const char[] name, bool dontBroadcast)
{
    int monster = StrContains(name, "pumpkin") == 0 ? 0 : StrContains(name, "eyeball") == 0 ? 1 : 2;
    bool escaped = StrContains(name, "escaped") != -1;
    char line[112]; Format(line, sizeof(line), "%s %s", g_MonsterNames[monster], escaped ? "escaped" : "was defeated");
    PushEvent(line);
    g_MonsterSeenAt[monster] = 0.0;
    if (!CanGenerateBackgroundLoose() || GetRandomFloat(0.0, 1.0) > g_MonsterChance.FloatValue) return;
    int bot = SelectBot(0);
    char details[96]; Format(details, sizeof(details), "monster=%s outcome=%s", g_MonsterNames[monster], escaped ? "escaped" : "defeated");
    if (bot > 0) RequestReply(bot, 0, "monster_gone", details);
}

void GetActiveMonsters(char[] out, int maxlen)
{
    out[0] = 0;
    float now = GetEngineTime();
    for (int i = 0; i < sizeof(g_MonsterSeenAt); i++) {
        if (g_MonsterSeenAt[i] <= 0.0 || (i != 7 && now - g_MonsterSeenAt[i] > 180.0)) continue;
        if (out[0]) StrCat(out, maxlen, ", ");
        StrCat(out, maxlen, g_MonsterNames[i]);
    }
}

// ---------- Mann vs. Machine ----------

public void Event_MvM(Event event, const char[] name, bool dontBroadcast)
{
    if (!IsMvM()) return;
    char line[112], action[48];
    if (StrEqual(name, "mvm_begin_wave")) { Format(line, sizeof(line), "wave %d of %d started", event.GetInt("wave_index") + 1, event.GetInt("max_waves")); strcopy(action, sizeof(action), "mvm_wave_started"); }
    else if (StrEqual(name, "mvm_wave_complete")) { strcopy(line, sizeof(line), "the wave was beaten"); strcopy(action, sizeof(action), "mvm_wave_won"); }
    else if (StrEqual(name, "mvm_wave_failed")) { strcopy(line, sizeof(line), "the robots won the wave"); strcopy(action, sizeof(action), "mvm_wave_lost"); }
    else if (StrEqual(name, "mvm_mission_complete")) { strcopy(line, sizeof(line), "the whole mission was completed"); strcopy(action, sizeof(action), "mvm_mission_won"); }
    else if (StrEqual(name, "mvm_tank_destroyed_by_players")) { strcopy(line, sizeof(line), "the tank was destroyed"); strcopy(action, sizeof(action), "mvm_tank_destroyed"); }
    else if (StrEqual(name, "mvm_bomb_alarm_triggered")) { strcopy(line, sizeof(line), "the bomb is about to be deployed at the hatch"); strcopy(action, sizeof(action), "mvm_bomb_alarm"); }
    else { strcopy(line, sizeof(line), "the bomb was pushed back"); strcopy(action, sizeof(action), "mvm_bomb_reset"); }
    PushEvent(line);
    if (!CanGenerateBackgroundLoose() || GetRandomFloat(0.0, 1.0) > g_ObjectiveChance.FloatValue) return;
    int bot = SelectBot(0);
    if (bot > 0) RequestReply(bot, 0, action, line);
}

void GetMvMWave(char[] out, int maxlen)
{
    out[0] = 0;
    int res = FindEntityByClassname(-1, "tf_objective_resource");
    if (res == -1 || !HasEntProp(res, Prop_Send, "m_nMannVsMachineWaveCount")) return;
    Format(out, maxlen, "wave %d of %d", GetEntProp(res, Prop_Send, "m_nMannVsMachineWaveCount"), GetEntProp(res, Prop_Send, "m_nMannVsMachineMaxWaveCount"));
}

// ---------- objectives ----------

public void Event_Objective(Event event, const char[] name, bool dontBroadcast)
{
    if (!CanGenerateBackground() || GetRandomFloat(0.0, 1.0) > g_EventChance.FloatValue) return;
    int actor = GetClientOfUserId(event.GetInt("userid"));
    int bot = IsEligibleBot(actor) ? actor : SelectBot(0);
    char details[256], weapon[64], cpname[64]; event.GetString("weapon", weapon, sizeof(weapon)); event.GetString("cpname", cpname, sizeof(cpname));
    Format(details, sizeof(details), "team=%d point=%d point_name=%s event_type=%d weapon=%s", event.GetInt("team"), event.GetInt("cp"), cpname, event.GetInt("eventtype"), weapon);
    if (bot > 0) RequestReply(bot, IsHuman(actor) ? actor : 0, name, details);
}

int FirstCapper(Event event)
{
    char cappers[MAXPLAYERS + 1]; event.GetString("cappers", cappers, sizeof(cappers));
    int capper = view_as<int>(cappers[0]);
    return capper > 0 ? capper : 0;
}

int SelectBotForTeam(int team)
{
    int candidates[MAXPLAYERS], count;
    for (int i = 1; i <= MaxClients; i++) {
        if (!IsEligibleBot(i) || (team >= 2 && GetClientTeam(i) != team)) continue;
        candidates[count++] = i;
    }
    return count ? candidates[GetRandomInt(0, count - 1)] : SelectBot(0);
}

public void Event_TFObjective(Event event, const char[] name, bool dontBroadcast)
{
    if (StrEqual(name, "teamplay_round_win") || StrEqual(name, "teamplay_round_stalemate")) {
        DataPack pack;
        CreateDataTimer(4.0, Timer_RoundResult, pack, TIMER_FLAG_NO_MAPCHANGE);
        pack.WriteCell(g_MapGeneration);
        pack.WriteCell(StrEqual(name, "teamplay_round_stalemate") ? 0 : event.GetInt("team"));
        pack.WriteCell(event.GetInt("winreason"));
        return;
    }
    int actor, team;
    char action[48], cpname[64], actorName[64] = "", details[320];
    event.GetString("cpname", cpname, sizeof(cpname));

    if (StrEqual(name, "teamplay_flag_event")) {
        actor = event.GetInt("player");
        int eventType = event.GetInt("eventtype");
        team = actor > 0 && actor <= MaxClients && IsClientInGame(actor) ? GetClientTeam(actor) : 0;
        if (eventType == 1) strcopy(action, sizeof(action), "flag_picked_up");
        else if (eventType == 2) strcopy(action, sizeof(action), "flag_captured");
        else if (eventType == 3) strcopy(action, sizeof(action), "flag_defended");
        else if (eventType == 4) strcopy(action, sizeof(action), "flag_dropped");
        else if (eventType == 5) strcopy(action, sizeof(action), "flag_returned");
        else Format(action, sizeof(action), "flag_event_%d", eventType);
        Format(details, sizeof(details), "objective=flag action=%s actor_team=%d flag_team=%d home=%d", action, team, event.GetInt("team"), event.GetInt("home"));
    } else if (StrEqual(name, "teamplay_point_startcapture")) {
        actor = FirstCapper(event); team = event.GetInt("capteam");
        strcopy(action, sizeof(action), "point_capture_started");
        Format(details, sizeof(details), "objective=control_point action=%s point_name=%s attacking_team=%d owning_team=%d", action, cpname, team, event.GetInt("team"));
    } else if (StrEqual(name, "teamplay_point_captured")) {
        actor = FirstCapper(event); team = event.GetInt("team");
        strcopy(action, sizeof(action), "point_captured");
        Format(details, sizeof(details), "objective=control_point action=%s point_name=%s capturing_team=%d", action, cpname, team);
    } else if (StrEqual(name, "teamplay_capture_blocked")) {
        actor = event.GetInt("blocker"); team = actor > 0 && actor <= MaxClients && IsClientInGame(actor) ? GetClientTeam(actor) : 0;
        strcopy(action, sizeof(action), "capture_defended");
        Format(details, sizeof(details), "objective=control_point action=%s point_name=%s defending_team=%d", action, cpname, team);
    } else if (StrEqual(name, "teamplay_capture_broken")) {
        strcopy(action, sizeof(action), "capture_interrupted");
        Format(details, sizeof(details), "objective=control_point action=%s point_name=%s", action, cpname);
    } else if (StrEqual(name, "killed_capping_player")) {
        actor = event.GetInt("killer"); team = actor > 0 && actor <= MaxClients && IsClientInGame(actor) ? GetClientTeam(actor) : 0;
        strcopy(action, sizeof(action), "killed_objective_attacker");
        Format(details, sizeof(details), "objective=control_point action=%s defending_team=%d", action, team);
    } else return;

    if (actor > 0 && actor <= MaxClients && IsClientInGame(actor)) GetClientName(actor, actorName, sizeof(actorName));
    char evline[112];
    Format(evline, sizeof(evline), "%s%s%s%s%s", actorName, actorName[0] ? ": " : "", action, cpname[0] ? " at " : "", cpname);
    ReplaceString(evline, sizeof(evline), "_", " ");
    PushEvent(evline);
    if (!CanGenerateBackground() || GetRandomFloat(0.0, 1.0) > g_ObjectiveChance.FloatValue) return;

    if (actorName[0]) Format(details, sizeof(details), "%s actor=%s", details, actorName);
    int bot = IsEligibleBot(actor) ? actor : SelectBotForTeam(team);
    if (bot > 0) {
        if (actor > 0 && actor <= MaxClients && IsClientInGame(actor)) {
            Format(details, sizeof(details), "%s speaker_relation=%s speaker_performed_action=%d", details, GetClientTeam(bot) == GetClientTeam(actor) ? "ally" : "enemy", bot == actor);
        } else if (team >= 2) {
            Format(details, sizeof(details), "%s speaker_team_benefited=%d", details, GetClientTeam(bot) == team);
        }
        RequestReply(bot, IsHuman(actor) ? actor : 0, action, details);
    }
}

int SelectBotNotOnTeam(int team)
{
    int candidates[MAXPLAYERS], count;
    for (int i = 1; i <= MaxClients; i++) {
        if (!IsEligibleBot(i) || GetClientTeam(i) == team) continue;
        candidates[count++] = i;
    }
    return count ? candidates[GetRandomInt(0, count - 1)] : 0;
}

public Action Timer_RoundResult(Handle timer, DataPack pack)
{
    pack.Reset();
    int generation = pack.ReadCell();
    int winningTeam = pack.ReadCell();
    int reason = pack.ReadCell();
    if (generation != g_MapGeneration || !CanGenerateBackground()) return Plugin_Stop;

    int bot;
    char action[32], details[160];
    if (winningTeam < 2) {
        bot = SelectBot(0);
        strcopy(action, sizeof(action), "round_stalemate");
        Format(details, sizeof(details), "result=stalemate reason=%d", reason);
    } else if (GetRandomInt(0, 1) == 1) {
        bot = SelectBotForTeam(winningTeam);
        strcopy(action, sizeof(action), "round_won");
        Format(details, sizeof(details), "result=won winning_team=%d reason=%d", winningTeam, reason);
    } else {
        bot = SelectBotNotOnTeam(winningTeam);
        strcopy(action, sizeof(action), "round_lost");
        Format(details, sizeof(details), "result=lost winning_team=%d reason=%d", winningTeam, reason);
    }
    if (bot > 0) RequestReply(bot, 0, action, details);
    return Plugin_Stop;
}

public void Event_BotSpawn(Event event, const char[] name, bool dontBroadcast)
{
    int bot = GetClientOfUserId(event.GetInt("userid"));
    CacheBotIdentity(bot);
    if (!CanGenerateBackground() || GetRandomFloat(0.0, 1.0) > g_EventChance.FloatValue) return;
    if (IsEligibleBot(bot)) RequestReply(bot, 0, "spawned", "");
}

// ---------- identity ----------

void CacheBotIdentity(int client)
{
    if (client <= 0 || client > MaxClients || !IsClientInGame(client) || !IsFakeClient(client)) return;
    char model[PLATFORM_MAX_PATH]; GetClientModel(client, model, sizeof(model));
    if (model[0]) strcopy(g_LastModel[client], sizeof(g_LastModel[]), model);
    if (HasEntProp(client, Prop_Send, "m_iClass")) {
        int classId = GetEntProp(client, Prop_Send, "m_iClass");
        if (classId > 0) g_LastClass[client] = classId;
    }
    int team = GetClientTeam(client); if (team >= 0) g_LastTeam[client] = team;
}

void GetBotIdentity(int client, char[] model, int modelLen, int &classId, int &team)
{
    CacheBotIdentity(client);
    strcopy(model, modelLen, g_LastModel[client]);
    classId = g_LastClass[client]; team = g_LastTeam[client];
}

void GetRoleKey(int client, char[] out, int maxlen)
{
    out[0] = 0;
    if (!StrEqual(g_Game, "tf") || GetFeatureStatus(FeatureType_Native, "TF2CC_GetRole") != FeatureStatus_Available) return;
    int role = TF2CC_GetRole(client);
    if (role >= 0) TF2CC_GetRoleKey(role, out, maxlen);
}

bool CanGenerate()
{
    if (!g_Enable.BoolValue || g_Pending || GetEngineTime() - g_LastServerChat < g_ServerCooldown.FloatValue) return false;
    for (int i = 1; i <= MaxClients; i++) if (IsHuman(i) && IsPlayingTeam(i)) return true;
    return false;
}

bool CanGenerateBackground()
{
    return CanGenerate() && GetEngineTime() - g_LastHumanActivity >= 15.0;
}

// Big moments (bosses, MvM waves) may interrupt a quiet spell sooner.
bool CanGenerateBackgroundLoose()
{
    return CanGenerate() && GetEngineTime() - g_LastHumanActivity >= 8.0;
}

bool IsHuman(int client)
{
    return client > 0 && client <= MaxClients && IsClientInGame(client) && !IsFakeClient(client);
}

bool IsPlayingTeam(int client)
{
    int team = GetClientTeam(client);
    if (team >= 2) return true;
    if (team == 1) return false;
    return StrEqual(g_Game, "open_fortress") || StrEqual(g_Game, "tf2classic") || StrEqual(g_Game, "tf2classified") || StrEqual(g_Game, "hl2mp");
}

bool IsEligibleBotIgnoringCooldown(int client)
{
    if (client <= 0 || client > MaxClients || !IsClientInGame(client) || !IsFakeClient(client)) return false;
    if (IsClientSourceTV(client) || IsClientReplay(client) || !IsPlayingTeam(client)) return false;
    // Real Mann vs. Machine: the BLU robot invaders never speak.
    if (GetClientTeam(client) == 3 && IsMvM()) return false;
    char name[64], denies[256], pieces[16][32]; GetClientName(client, name, sizeof(name)); g_DenyNames.GetString(denies, sizeof(denies));
    if (StrEqual(name, "SERVERBLIGHT", false)) return false;
    int count = ExplodeString(denies, ",", pieces, sizeof(pieces), sizeof(pieces[]));
    for (int i = 0; i < count; i++) { TrimString(pieces[i]); if (pieces[i][0] && StrContains(name, pieces[i], false) != -1) return false; }
    return true;
}

bool IsEligibleBot(int client)
{
    return IsEligibleBotIgnoringCooldown(client) && GetEngineTime() - g_LastBotChat[client] >= g_BotCooldown.FloatValue;
}

int SelectBot(int human)
{
    int candidates[MAXPLAYERS], count;
    for (int i = 1; i <= MaxClients; i++) {
        if (!IsEligibleBot(i)) continue;
        if (human > 0 && GetClientTeam(i) != GetClientTeam(human) && GetRandomInt(0, 2) != 0) continue;
        candidates[count++] = i;
    }
    return count ? candidates[GetRandomInt(0, count - 1)] : 0;
}

int SelectBotExcluding(int excluded)
{
    int candidates[MAXPLAYERS], count;
    for (int i = 1; i <= MaxClients; i++) {
        if (i == excluded || !IsEligibleBot(i)) continue;
        candidates[count++] = i;
    }
    return count ? candidates[GetRandomInt(0, count - 1)] : 0;
}

void ScheduleNextAmbient()
{
    float minimum = g_AmbientMin.FloatValue;
    float maximum = g_AmbientMax.FloatValue;
    if (maximum < minimum) maximum = minimum;
    g_NextAmbientChat = GetEngineTime() + GetRandomFloat(minimum, maximum);
}

public Action Timer_AmbientChat(Handle timer)
{
    if (GetEngineTime() < g_NextAmbientChat) return Plugin_Continue;
    ScheduleNextAmbient();
    if (!CanGenerateBackground()) return Plugin_Continue;
    int bot = SelectBot(0);
    if (bot > 0) RequestReplyContext(bot, 0, "ambient_chat", "", "", 0);
    return Plugin_Continue;
}

void RequestReply(int bot, int human, const char[] eventName, const char[] humanText)
{
    RequestReplyContext(bot, human, eventName, humanText, "", 0);
}

int ScoreOf(int client, int resource, int slots)
{
    if (client < slots) return GetEntProp(resource, Prop_Send, "m_iTotalScore", 4, client);
    return GetClientFrags(client);
}

void TeamLabel(int client, char[] out, int maxlen)
{
    int team = GetClientTeam(client);
    if (StrEqual(g_Game, "cstrike")) strcopy(out, maxlen, team == 3 ? "CT" : team == 2 ? "T" : "");
    else if (team == 2) strcopy(out, maxlen, StrEqual(g_Game, "fortressforever") ? "Blue" : "RED");
    else if (team == 3) strcopy(out, maxlen, StrEqual(g_Game, "fortressforever") ? "Red" : "BLU");
    else if (team == 4) strcopy(out, maxlen, StrEqual(g_Game, "fortressforever") ? "Yellow" : "GREEN");
    else if (team == 5) strcopy(out, maxlen, StrEqual(g_Game, "fortressforever") ? "Green" : "YELLOW");
    else out[0] = 0;
}

void AddSnapshot(JSONObject body, int bot, int human)
{
    char hostname[96];
    ConVar hostnameVar = FindConVar("hostname");
    if (hostnameVar != null) hostnameVar.GetString(hostname, sizeof(hostname));
    body.SetString("hostname", hostname);
    char role[32]; GetRoleKey(bot, role, sizeof(role)); if (role[0]) body.SetString("bot_role", role);
    body.SetBool("bot_alive", IsPlayerAlive(bot));
    body.SetInt("bot_frags", GetClientFrags(bot));
    body.SetInt("bot_deaths", GetClientDeaths(bot));
    char weapon[64]; GetClientWeapon(bot, weapon, sizeof(weapon));
    if (weapon[0]) {
        ReplaceString(weapon, sizeof(weapon), "tf_weapon_", ""); ReplaceString(weapon, sizeof(weapon), "weapon_", "");
        ReplaceString(weapon, sizeof(weapon), "_", " ");
        body.SetString("bot_weapon", weapon);
    }
    int resource = GetPlayerResourceEntity();
    int slots;
    if (resource > MaxClients && HasEntProp(resource, Prop_Send, "m_iTotalScore")) slots = GetEntPropArraySize(resource, Prop_Send, "m_iTotalScore");
    if (bot < slots) body.SetInt("bot_points", GetEntProp(resource, Prop_Send, "m_iTotalScore", 4, bot));

    // Population, leader and a short roster.
    int humans, bots, leader, leaderScore = -999999;
    JSONArray roster = new JSONArray();
    char entry[64], name[40], team[12];
    for (int i = 1; i <= MaxClients; i++) {
        if (!IsClientInGame(i) || IsClientSourceTV(i) || IsClientReplay(i) || IsServerblightClient(i)) continue;
        if (GetClientTeam(i) == 1) continue;
        if (IsFakeClient(i)) bots++; else humans++;
        int score = ScoreOf(i, resource, slots);
        if (score > leaderScore) { leaderScore = score; leader = i; }
        if (i != bot && roster.Length < 8 && (IsMvM() ? GetClientTeam(i) != 3 || !IsFakeClient(i) : true)) {
            GetClientName(i, name, sizeof(name)); TeamLabel(i, team, sizeof(team));
            Format(entry, sizeof(entry), "%s (%s%s%s)", name, IsFakeClient(i) ? "bot" : "human", team[0] ? ", " : "", team);
            roster.PushString(entry);
        }
    }
    body.SetInt("humans", humans); body.SetInt("bots", bots);
    if (leader > 0 && leaderScore > 0) { GetClientName(leader, name, sizeof(name)); body.SetString("leader_name", name); body.SetInt("leader_score", leaderScore); }
    body.Set("roster", roster); delete roster;

    // Team scores (only real playing teams).
    int teams = GetTeamCount();
    if (teams > 3 && !StrEqual(g_Game, "hl2mp")) {
        JSONObject scores = new JSONObject();
        char key[4];
        for (int t = 2; t < teams && t <= 5; t++) { IntToString(t, key, sizeof(key)); scores.SetInt(key, GetTeamScore(t)); }
        body.Set("team_scores", scores); delete scores;
    }
    int timeleft;
    if (GetMapTimeLeft(timeleft) && timeleft > 0) body.SetInt("time_left", timeleft);

    // Recent events (last 90 seconds, newest first) plus active monsters / MvM wave.
    JSONArray events = new JSONArray();
    char monsters[160]; GetActiveMonsters(monsters, sizeof(monsters));
    if (monsters[0]) { char m[200]; Format(m, sizeof(m), "monsters loose right now: %s", monsters); events.PushString(m); }
    if (IsMvM()) { char wave[48]; GetMvMWave(wave, sizeof(wave)); if (wave[0]) { char w[80]; Format(w, sizeof(w), "Mann vs. Machine %s", wave); events.PushString(w); } }
    float now = GetEngineTime();
    for (int i = g_EventCount - 1; i >= 0 && events.Length < 5; i--) {
        if (now - g_EventTime[i] > 90.0) break;
        char e[128]; Format(e, sizeof(e), "%s (%ds ago)", g_EventText[i], RoundToFloor(now - g_EventTime[i]));
        events.PushString(e);
    }
    body.Set("events", events); delete events;

    if (IsHuman(human)) {
        body.SetInt("human_team", GetClientTeam(human));
        body.SetInt("human_frags", GetClientFrags(human));
        body.SetInt("human_deaths", GetClientDeaths(human));
        if (human < slots) body.SetInt("human_points", GetEntProp(resource, Prop_Send, "m_iTotalScore", 4, human));
        if (HasEntProp(human, Prop_Send, "m_iClass")) body.SetInt("human_class", GetEntProp(human, Prop_Send, "m_iClass"));
        char hrole[32]; GetRoleKey(human, hrole, sizeof(hrole)); if (hrole[0]) body.SetString("human_role", hrole);
        char hmodel[PLATFORM_MAX_PATH]; GetClientModel(human, hmodel, sizeof(hmodel)); body.SetString("human_model", hmodel);
    }
}

void RequestReplyContext(int bot, int human, const char[] eventName, const char[] humanText, const char[] speakerName, int chainDepth)
{
    char botName[64], humanName[64] = "", model[PLATFORM_MAX_PATH], map[64], serverId[96], relayId[64], mode[64];
    int classId, team; GetBotIdentity(bot, model, sizeof(model), classId, team);
    GetClientName(bot, botName, sizeof(botName));
    if (IsHuman(human)) GetClientName(human, humanName, sizeof(humanName));
    else if (speakerName[0]) strcopy(humanName, sizeof(humanName), speakerName);
    GetCurrentMap(map, sizeof(map)); GetServerIds(serverId, sizeof(serverId), relayId, sizeof(relayId));
    GetGameMode(mode, sizeof(mode));
    char host[64], url[128]; g_Host.GetString(host, sizeof(host));
    Format(url, sizeof(url), "http://%s:%d/v1/respond", host, g_Port.IntValue);
    HTTPRequest request = new HTTPRequest(url);
    request.ConnectTimeout = 3; request.Timeout = 10;
    char secret[128]; g_Secret.GetString(secret, sizeof(secret)); if (secret[0]) request.SetHeader("X-BotChat-Token", "%s", secret);
    JSONObject body = new JSONObject();
    body.SetString("server_id", serverId); body.SetString("relay_id", relayId); body.SetString("game", g_Game);
    body.SetString("mode", mode); body.SetString("map", map); body.SetString("event", eventName);
    body.SetInt("bot_serial", GetClientSerial(bot)); body.SetString("bot_name", botName); body.SetInt("bot_team", team);
    body.SetInt("bot_class", classId); body.SetString("bot_model", model); body.SetString("human_name", humanName);
    body.SetString("human_text", humanText); body.SetBool("shadow", g_Shadow.BoolValue);
    if (StrEqual(eventName, "player_chat") && g_RouteReason[0]) {
        body.SetString("addressed_by", g_RouteReason);
        if (StrEqual(g_RouteReason, "name")) body.SetBool("addressed", true);
    }
    g_RouteReason[0] = 0;
    if (StrEqual(eventName, "voice_command") && g_VoiceMenu >= 0) { body.SetInt("voice_menu", g_VoiceMenu); body.SetInt("voice_item", g_VoiceItem); }
    g_VoiceMenu = -1; g_VoiceItem = -1;
    AddSnapshot(body, bot, human);
    if (IsHuman(human) && StrContains(humanText, "how many points does ", false) == 0) AddScoreTarget(body, humanText);
    request.Post(body, HTTP_OnComplete, GetClientSerial(bot));
    delete body;
    g_Pending = true; g_PendingStarted = GetEngineTime(); g_PendingGeneration = g_MapGeneration; g_PendingTeam = team; g_PendingClass = classId; strcopy(g_PendingModel, sizeof(g_PendingModel), model);
    strcopy(g_PendingEvent, sizeof(g_PendingEvent), eventName); g_PendingChainDepth = chainDepth;
    if (!StrEqual(eventName, "admin_test")) g_PendingTest = false;
    if (g_DebugLog.BoolValue) LogMessage("[BotChat debug] request sent bot=%s event=%s", botName, eventName);
}

void AddScoreTarget(JSONObject body, const char[] humanText)
{
    int resource = GetPlayerResourceEntity();
    if (resource <= MaxClients || !HasEntProp(resource, Prop_Send, "m_iTotalScore")) return;
    int slots = GetEntPropArraySize(resource, Prop_Send, "m_iTotalScore");
    char query[256], name[64], expected[96];
    strcopy(query, sizeof(query), humanText); TrimString(query);
    int end = strlen(query) - 1;
    if (end >= 0 && query[end] == '?') query[end] = 0;
    int target;
    for (int i = 1; i <= MaxClients; i++) {
        if (!IsClientInGame(i)) continue;
        GetClientName(i, name, sizeof(name));
        Format(expected, sizeof(expected), "how many points does %s have", name);
        if (!StrEqual(query, expected, false)) continue;
        if (target) { target = 0; break; }
        target = i;
    }
    if (target && target < slots) {
        GetClientName(target, name, sizeof(name));
        body.SetString("score_target", name);
        body.SetInt("target_points", GetEntProp(resource, Prop_Send, "m_iTotalScore", 4, target));
    }
}

void GetGameMode(char[] output, int maxlen)
{
    if (IsMvM()) { strcopy(output, maxlen, "Mann vs. Machine"); return; }
    char names[][] = { "of_gamemode", "tf_gamemode", "mp_gamemode" };
    for (int i = 0; i < sizeof(names); i++) { ConVar cv = FindConVar(names[i]); if (cv != null) { cv.GetString(output, maxlen); if (output[0]) return; } }

    char map[64];
    GetCurrentMap(map, sizeof(map));
    if (StrContains(map, "3ctf_", false) == 0 || StrContains(map, "4ctf_", false) == 0 || StrContains(map, "ctf_", false) == 0 || StrContains(map, "rctf_", false) == 0)
        strcopy(output, maxlen, "capture the flag");
    else if (StrContains(map, "3vipr_", false) == 0 || StrContains(map, "vipr_", false) == 0)
        strcopy(output, maxlen, "VIP race");
    else if (StrContains(map, "vip_", false) == 0)
        strcopy(output, maxlen, "VIP escort");
    else if (StrContains(map, "4arena_", false) == 0 || StrContains(map, "arena_", false) == 0)
        strcopy(output, maxlen, "arena");
    else if (StrContains(map, "4dom_", false) == 0 || StrContains(map, "dom_", false) == 0)
        strcopy(output, maxlen, "domination");
    else if (StrContains(map, "4koth_", false) == 0 || StrContains(map, "koth_", false) == 0)
        strcopy(output, maxlen, "king of the hill");
    else if (StrContains(map, "4plr_", false) == 0 || StrContains(map, "plr_", false) == 0)
        strcopy(output, maxlen, "payload race");
    else if (StrContains(map, "pl_", false) == 0)
        strcopy(output, maxlen, "payload");
    else if (StrContains(map, "cp_", false) == 0)
        strcopy(output, maxlen, "control points");
    else if (StrContains(map, "tc_", false) == 0)
        strcopy(output, maxlen, "territorial control");
    else if (StrContains(map, "pd_", false) == 0)
        strcopy(output, maxlen, "player destruction");
    else if (StrContains(map, "sd_", false) == 0)
        strcopy(output, maxlen, "special delivery");
    else if (StrContains(map, "4tdm_", false) == 0 || StrContains(map, "td_", false) == 0)
        strcopy(output, maxlen, "team deathmatch");
    else if (StrContains(map, "duel", false) != -1)
        strcopy(output, maxlen, "duel");
    else if (StrContains(map, "dm_", false) == 0 || StrContains(map, "4dm_", false) == 0)
        strcopy(output, maxlen, "free-for-all deathmatch");
    else if (StrContains(map, "inf_", false) == 0)
        strcopy(output, maxlen, "infection");
    else
        strcopy(output, maxlen, "unknown");
}

public void HTTP_OnComplete(HTTPResponse response, any serial, const char[] error)
{
    g_Pending = false;
    bool test = g_PendingTest; g_PendingTest = false;
    float age = GetEngineTime() - g_PendingStarted;
    if (age > g_StaleSeconds.FloatValue) { if (g_DebugLog.BoolValue) LogMessage("[BotChat debug] response rejected as stale"); return; }
    if (response.Status != HTTPStatus_OK) { if (test) PrintToServer("[BotChat] test: broker HTTP status %d %s", view_as<int>(response.Status), error); return; }
    JSONObject data = view_as<JSONObject>(response.Data);
    char reply[MAX_REPLY] = "";
    if (data != null) { data.GetString("text", reply, sizeof(reply)); delete data; }
    SanitizeIncoming(reply); TrimString(reply);
    int bot = GetClientFromSerial(serial);
    // Admin tests render without a human online so the path can be verified on an empty server.
    bool allowed = test ? (IsEligibleBotIgnoringCooldown(bot) && g_Enable.BoolValue) : (IsEligibleBot(bot) && CanGenerate());
    if (test) PrintToServer("[BotChat] test reply (%.1fs): %s", age, reply[0] ? reply : "(empty)");
    if (!allowed || !reply[0]) return;
    int currentClass, currentTeam; char currentModel[PLATFORM_MAX_PATH]; GetBotIdentity(bot, currentModel, sizeof(currentModel), currentClass, currentTeam);
    if (g_PendingGeneration != g_MapGeneration || g_PendingTeam != currentTeam || g_PendingClass != currentClass || !StrEqual(g_PendingModel, currentModel)) return;
    if (g_Shadow.BoolValue) LogMessage("[BotChat shadow] %N: %s", bot, reply);
    else { RenderChat(bot, reply); if (!test) RelayAccepted(bot, reply); }
    g_LastBotChat[bot] = GetEngineTime(); g_LastServerChat = GetEngineTime(); g_LastSpeakerSerial = GetClientSerial(bot);
    bool chainable = StrEqual(g_PendingEvent, "ambient_chat") || StrEqual(g_PendingEvent, "bot_chat") || StrContains(g_PendingEvent, "killed_") == 0 || StrEqual(g_PendingEvent, "monster_appeared");
    if (!test && !g_Shadow.BoolValue && chainable &&
        g_PendingChainDepth < g_BotChainMax.IntValue && GetRandomFloat(0.0, 1.0) <= g_BotReplyChance.FloatValue) {
        DataPack pack;
        CreateDataTimer(GetRandomFloat(3.0, 6.0), Timer_BotReply, pack, TIMER_FLAG_NO_MAPCHANGE);
        pack.WriteCell(g_MapGeneration); pack.WriteCell(serial); pack.WriteCell(g_PendingChainDepth + 1);
        char speakerName[64]; GetClientName(bot, speakerName, sizeof(speakerName));
        pack.WriteString(speakerName); pack.WriteString(reply);
    }
}

public Action Timer_BotReply(Handle timer, DataPack pack)
{
    pack.Reset();
    int generation = pack.ReadCell();
    int speaker = GetClientFromSerial(pack.ReadCell());
    int depth = pack.ReadCell();
    char speakerName[64], previousLine[MAX_REPLY];
    pack.ReadString(speakerName, sizeof(speakerName)); pack.ReadString(previousLine, sizeof(previousLine));
    if (generation != g_MapGeneration || !CanGenerateBackground()) return Plugin_Stop;
    int bot = SelectBotExcluding(speaker);
    if (bot <= 0) return Plugin_Stop;
    RequestReplyContext(bot, 0, "bot_chat", previousLine, speakerName, depth);
    return Plugin_Stop;
}

void RelayAccepted(int bot, const char[] text)
{
    char serverId[96], relayId[64], botName[64], host[64], url[128];
    GetServerIds(serverId, sizeof(serverId), relayId, sizeof(relayId)); GetClientName(bot, botName, sizeof(botName));
    g_Host.GetString(host, sizeof(host)); Format(url, sizeof(url), "http://%s:%d/v1/relay", host, g_Port.IntValue);
    HTTPRequest request = new HTTPRequest(url); request.ConnectTimeout = 3; request.Timeout = 5;
    char secret[128]; g_Secret.GetString(secret, sizeof(secret)); if (secret[0]) request.SetHeader("X-BotChat-Token", "%s", secret);
    JSONObject body = new JSONObject(); body.SetString("server_id", serverId); body.SetString("relay_id", relayId);
    body.SetString("bot_name", botName); body.SetString("text", text); request.Post(body, Relay_OnComplete); delete body;
}

public void Relay_OnComplete(HTTPResponse response, any context, const char[] error) {}

void SanitizeIncoming(char[] text)
{
    for (int i = 0; text[i]; i++) if (text[i] < 32 || text[i] == 127) text[i] = ' ';
}

bool GetFfaNameColor(int bot, char[] color, int maxlen)
{
    if (GetClientTeam(bot) >= 2) return false;

    if (StrEqual(g_Game, "open_fortress")) {
        char red[4], green[4], blue[4];
        if (!GetClientInfo(bot, "of_color_r", red, sizeof(red)) ||
            !GetClientInfo(bot, "of_color_g", green, sizeof(green)) ||
            !GetClientInfo(bot, "of_color_b", blue, sizeof(blue))) return false;
        int r = StringToInt(red), g = StringToInt(green), b = StringToInt(blue);
        if (r < 0 || r > 255 || g < 0 || g > 255 || b < 0 || b > 255) return false;
        Format(color, maxlen, "%02X%02X%02X", r, g, b);
        return true;
    }

    if (!StrEqual(g_Game, "hl2mp")) return false;
    char model[PLATFORM_MAX_PATH]; int classId, team; GetBotIdentity(bot, model, sizeof(model), classId, team);
    if (StrContains(model, "_red.mdl", false) != -1) strcopy(color, maxlen, "FF4040");
    else if (StrContains(model, "_blue.mdl", false) != -1) strcopy(color, maxlen, "99CCFF");
    else if (StrContains(model, "_green.mdl", false) != -1) strcopy(color, maxlen, "3EFF3E");
    else if (StrContains(model, "_yellow.mdl", false) != -1) strcopy(color, maxlen, "FFFF00");
    else if (StrContains(model, "_purple.mdl", false) != -1) strcopy(color, maxlen, "800080");
    else if (StrContains(model, "_pink.mdl", false) != -1) strcopy(color, maxlen, "FFC0CB");
    else if (StrContains(model, "_gray.mdl", false) != -1) strcopy(color, maxlen, "CCCCCC");
    else if (StrContains(model, "_beige.mdl", false) != -1) strcopy(color, maxlen, "F5F5DC");
    else if (StrContains(model, "_black.mdl", false) != -1) strcopy(color, maxlen, "000000");
    else if (StrContains(model, "_white.mdl", false) != -1) strcopy(color, maxlen, "FFFFFF");
    else return false;
    return true;
}

void RenderChat(int bot, const char[] text)
{
    char name[64], line[256], color[7]; GetClientName(bot, name, sizeof(name));
    if (GetFfaNameColor(bot, color, sizeof(color))) Format(line, sizeof(line), "\x07%s%s\x01 :  %s", color, name, text);
    else Format(line, sizeof(line), "\x03%s\x01 :  %s", name, text);
    for (int client = 1; client <= MaxClients; client++) {
        if (!IsClientInGame(client) || IsFakeClient(client) || g_Muted[client]) continue;
        Handle msg = StartMessageOne("SayText2", client, USERMSG_RELIABLE | USERMSG_BLOCKHOOKS);
        if (msg == null) { PrintToChat(client, "%s : %s", name, text); continue; }
        if (GetFeatureStatus(FeatureType_Native, "GetUserMessageType") == FeatureStatus_Available && GetUserMessageType() == UM_Protobuf) {
            Protobuf pb = UserMessageToProtobuf(msg); pb.SetInt("ent_idx", bot); pb.SetBool("chat", true); pb.SetString("msg_name", line);
            pb.AddString("params", ""); pb.AddString("params", ""); pb.AddString("params", ""); pb.AddString("params", "");
        } else {
            BfWrite msgbuf = UserMessageToBfWrite(msg); msgbuf.WriteByte(bot); msgbuf.WriteByte(true); msgbuf.WriteString(line);
        }
        EndMessage();
    }
    PrintToServer("%s :  %s", name, text);
}
