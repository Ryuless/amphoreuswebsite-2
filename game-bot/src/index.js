import { ActivityType, Client, Events, GatewayIntentBits, REST, Routes } from 'discord.js';
import { settleExpiredAuctions, startAuctionSweeper } from './auctionEngine.js';
import { getGameCommandJson, handleGameInteraction } from './commands/index.js';
import {
  closeMongoDb,
  connectMongoDb,
  isGuildAuthorized,
  resolveDiscordToken,
  startSharedConfigSync,
} from './db.js';
import { registerGameEmbedClient } from './ui/rpgEmbeds.js';

const token = resolveDiscordToken();
if (!token) {
  throw new Error(
    'Missing GAME_BOT_TOKEN (or DISCORD_TOKEN). Configure game-bot/.env or your bot-hosting environment variables.'
  );
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
  ],
});

let stopConfigSync = null;

client.once(Events.ClientReady, async (readyClient) => {
  console.log(`[Amphoreus Isekai RPG] Logged in as ${readyClient.user.tag}`);

  readyClient.user.setPresence({
    status: 'online',
    activities: [
      {
        name: 'Amphoreus Isekai RPG · /rpg-help',
        type: ActivityType.Playing,
      },
    ],
  });

  await registerGameEmbedClient(readyClient).catch(() => {});

  // Auto-sync slash commands seamlessly on startup
  try {
    const rest = new REST({ version: '10' }).setToken(token);
    const body = getGameCommandJson();
    if (process.env.DISCORD_GUILD_ID) {
      await rest.put(
        Routes.applicationGuildCommands(readyClient.user.id, process.env.DISCORD_GUILD_ID.trim()),
        { body }
      );
      console.log(`[Amphoreus Isekai RPG] Synced ${body.length} guild commands.`);
    } else {
      await rest.put(Routes.applicationCommands(readyClient.user.id), { body });
      console.log(`[Amphoreus Isekai RPG] Synced ${body.length} global commands.`);
    }
  } catch (err) {
    console.error('[Amphoreus Isekai RPG] Slash command sync warning:', err?.message || err);
  }

  startAuctionSweeper();
  await settleExpiredAuctions().catch(() => {});
});

client.on(Events.InteractionCreate, async (interaction) => {
  try {
    if (interaction.guildId && !isGuildAuthorized(interaction.guildId)) {
      if (interaction.isRepliable() && !interaction.replied) {
        await interaction.reply({
          content: 'Bot RPG sedang dinonaktifkan atau belum terhubung ke server ini di Admin Dashboard.',
          ephemeral: true,
        });
      }
      return;
    }

    await handleGameInteraction(interaction);
  } catch (err) {
    console.error('[Amphoreus Isekai RPG] Interaction error:', err);
    if (interaction.isRepliable()) {
      const msg = 'Terjadi kesalahan sistem Isekai RPG saat memproses aksi Anda.';
      if (interaction.replied || interaction.deferred) {
        await interaction.followUp({ content: msg, ephemeral: true }).catch(() => {});
      } else {
        await interaction.reply({ content: msg, ephemeral: true }).catch(() => {});
      }
    }
  }
});

async function startGameBot() {
  try {
    await connectMongoDb();
    stopConfigSync = await startSharedConfigSync();
    await client.login(token);
  } catch (err) {
    console.error('[Amphoreus Isekai RPG] Fatal startup error:', err);
    process.exit(1);
  }
}

async function shutdown(signal) {
  console.log(`[Amphoreus Isekai RPG] Shutting down (${signal})...`);
  if (typeof stopConfigSync === 'function') stopConfigSync();
  await closeMongoDb().catch(() => {});
  client.destroy();
  process.exit(0);
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

void startGameBot();
