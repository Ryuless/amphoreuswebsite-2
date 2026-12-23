import { REST, Routes } from 'discord.js';
import { getGameCommandJson } from './commands/index.js';
import { resolveDiscordClientId, resolveDiscordToken } from './db.js';

export async function deployGameSlashCommands() {
  const token = resolveDiscordToken();
  const clientId = resolveDiscordClientId();

  if (!token || !clientId) {
    throw new Error(
      'Missing GAME_BOT_TOKEN/DISCORD_TOKEN or GAME_BOT_CLIENT_ID/DISCORD_CLIENT_ID for slash command registration.'
    );
  }

  const rest = new REST({ version: '10' }).setToken(token);
  const body = getGameCommandJson();

  if (process.env.DISCORD_GUILD_ID) {
    await rest.put(
      Routes.applicationGuildCommands(clientId, process.env.DISCORD_GUILD_ID.trim()),
      { body }
    );
    console.log(
      `[GameBot] Registered ${body.length} guild slash commands for guild ${process.env.DISCORD_GUILD_ID}`
    );
  } else {
    await rest.put(Routes.applicationCommands(clientId), { body });
    console.log(`[GameBot] Registered ${body.length} global slash commands`);
  }
}

const invokedDirectly =
  process.argv[1] && process.argv[1].toLowerCase().includes('deploy-commands');

if (invokedDirectly) {
  deployGameSlashCommands().catch((err) => {
    console.error('[GameBot] Command deploy error:', err?.message || err);
    process.exit(1);
  });
}
