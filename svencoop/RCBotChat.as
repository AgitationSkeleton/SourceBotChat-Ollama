const string SBC_REQUEST = "scripts/plugins/store/SourceBotChat/request.txt";
const string SBC_RESPONSE = "scripts/plugins/store/SourceBotChat/response.txt";
const float SBC_PLAYER_COOLDOWN = 4.0f;

bool g_SbcPending = false;
uint g_SbcRequestId = 0;
float g_SbcLastPlayerChat = -100.0f;
float g_SbcPendingSince = 0.0f;

string SbcOneLine(string value)
{
    value = value.Replace("\r", " ");
    value = value.Replace("\n", " ");
    if (value.Length() > 240) return value.SubString(0, 240);
    return value;
}

CBasePlayer@ SbcRandomBot()
{
    array<CBasePlayer@> bots;
    for (int i = 1; i <= g_Engine.maxClients; ++i)
    {
        CBasePlayer@ player = g_PlayerFuncs.FindPlayerByIndex(i);
        if (player !is null && player.IsConnected() && (player.pev.flags & FL_FAKECLIENT) != 0)
            bots.insertLast(player);
    }
    if (bots.length() == 0) return null;
    return bots[Math.RandomLong(0, int(bots.length()) - 1)];
}

void SbcQueue(CBasePlayer@ bot, CBasePlayer@ human, const string& in text)
{
    if (g_SbcPending || bot is null || human is null) return;
    File@ oldResponse = g_FileSystem.OpenFile(SBC_RESPONSE, OpenFile::WRITE);
    if (oldResponse !is null) oldResponse.Close();
    File@ file = g_FileSystem.OpenFile(SBC_REQUEST, OpenFile::WRITE);
    if (file is null) return;

    KeyValueBuffer@ info = g_EngineFuncs.GetInfoKeyBuffer(bot.edict());
    g_SbcRequestId++;
    file.Write("" + g_SbcRequestId + "\n");
    file.Write("player_chat\n");
    file.Write("" + bot.entindex() + "\n");
    file.Write(SbcOneLine(string(bot.pev.netname)) + "\n");
    file.Write(SbcOneLine(info.GetValue("model")) + "\n");
    file.Write(SbcOneLine(string(human.pev.netname)) + "\n");
    file.Write(SbcOneLine(text) + "\n");
    file.Write(SbcOneLine(string(g_Engine.mapname)) + "\n");
    file.Write("facts1\n");
    file.Write("" + int(bot.pev.frags) + "\n");
    file.Write("" + int(human.pev.frags) + "\n");
    file.Close();
    g_SbcPending = true;
    g_SbcPendingSince = g_Engine.time;
}

HookReturnCode SbcClientSay(SayParameters@ params)
{
    CBasePlayer@ human = params.GetPlayer();
    if (human is null || !human.IsConnected() || (human.pev.flags & FL_FAKECLIENT) != 0)
        return HOOK_CONTINUE;
    if (g_Engine.time - g_SbcLastPlayerChat < SBC_PLAYER_COOLDOWN || g_SbcPending)
        return HOOK_CONTINUE;

    string text = params.GetCommand();
    if (text.IsEmpty() || text.StartsWith("!") || text.StartsWith("/"))
        return HOOK_CONTINUE;

    CBasePlayer@ bot = SbcRandomBot();
    if (bot !is null)
    {
        g_SbcLastPlayerChat = g_Engine.time;
        SbcQueue(bot, human, text);
    }
    return HOOK_CONTINUE;
}

void SbcPoll()
{
    if (!g_SbcPending) return;
    if (g_Engine.time - g_SbcPendingSince > 20.0f)
    {
        g_SbcPending = false;
        return;
    }
    File@ file = g_FileSystem.OpenFile(SBC_RESPONSE, OpenFile::READ);
    if (file is null) return;

    string idLine, indexLine, reply;
    file.ReadLine(idLine);
    file.ReadLine(indexLine);
    file.ReadLine(reply);
    file.Close();
    if (idLine.IsEmpty() || uint(atoi(idLine)) != g_SbcRequestId) return;

    File@ clear = g_FileSystem.OpenFile(SBC_RESPONSE, OpenFile::WRITE);
    if (clear !is null) clear.Close();
    g_SbcPending = false;

    CBasePlayer@ bot = g_PlayerFuncs.FindPlayerByIndex(atoi(indexLine));
    if (bot is null || !bot.IsConnected() || (bot.pev.flags & FL_FAKECLIENT) == 0 || reply.IsEmpty()) return;
    g_PlayerFuncs.SayTextAll(bot, string(bot.pev.netname) + ": " + SbcOneLine(reply) + "\n");
}

void PluginInit()
{
    g_Module.ScriptInfo.SetAuthor("SourceBotChat");
    g_Module.ScriptInfo.SetContactInfo("Local integration");
    g_Hooks.RegisterHook(Hooks::Player::ClientSay, @SbcClientSay);
    g_Scheduler.SetInterval("SbcPoll", 0.5f, -1);
    File@ marker = g_FileSystem.OpenFile("scripts/plugins/store/SourceBotChat/adapter_loaded.txt", OpenFile::WRITE);
    if (marker !is null)
    {
        marker.Write("loaded " + string(g_Engine.mapname) + "\n");
        marker.Close();
    }
}
