import 'dotenv/config';
import { Client, GatewayIntentBits, Partials, Routes } from 'discord.js';
import { db, FieldValue } from './firebase.js';
import { commandDefinitions, handleSlashCommand } from './commands/index.js';
import { preloadBotConfig, setOnBotConfigUpdate, startBotConfigListener } from './botConfigStore.js';
import { reconcileActiveVoiceSessions, registerXpEngine } from './xpEngine.js';
import { registerProfileSyncListeners, syncGuildProfiles } from './profileSync.js';
import { buildEventEmbed, buildEventRsvpRow, startWebsiteBridge } from './websiteBridge.js';
import {
  ensureUserGuildRegistered,
  isUserCachedAsRegistered,
  startGuildRegistryListener,
} from './guildRegistry.js';

const token = process.env.DISCORD_TOKEN;
if (!token) {
  console.error(
    `Missing DISCORD_TOKEN in "${process.cwd()}". Create/upload .env (or env.txt / bot.env) into /home/container/ with DISCORD_TOKEN, or set DISCORD_TOKEN in panel environment.`
  );
  process.exit(1);
}

const FULL_INTENTS = [
  GatewayIntentBits.Guilds,
  GatewayIntentBits.GuildMembers,
  GatewayIntentBits.GuildMessages,
  GatewayIntentBits.GuildVoiceStates,
  GatewayIntentBits.GuildPresences,
  GatewayIntentBits.MessageContent,
];

const STANDARD_INTENTS = [
  GatewayIntentBits.Guilds,
  GatewayIntentBits.GuildMessages,
  GatewayIntentBits.GuildVoiceStates,
];

let activeClient = null;
let stopConfig = null;
let stopBridge = null;
let stopProfileSync = null;
let stopGuildRegistry = null;

async function syncCommandsForGuild(client, guild) {
  if (!client?.user || !guild) return;
  const payload = commandDefinitions.map((cmd) => cmd.toJSON());
  try {
    await client.rest.put(Routes.applicationGuildCommands(client.user.id, guild.id), { body: payload });
    console.log(`[SlashSync] Registered ${payload.length} guild commands in "${guild.name}" (${guild.id}).`);
  } catch (err) {
    console.error(`[SlashSync] Failed registering commands in "${guild.name}" (${guild.id}):`, err.message);
    if (err?.code === 50001 || String(err?.message || '').includes('Missing Access')) {
      console.error(
        `[SlashSync] Invite URL needs "applications.commands" scope: https://discord.com/oauth2/authorize?client_id=${client.user.id}&permissions=8&scope=bot%20applications.commands`
      );
    }
  }
}

async function syncAllGuildSlashCommands(client) {
  for (const [, guild] of client.guilds.cache) {
    await syncCommandsForGuild(client, guild);
  }
  // Clear global commands once guild commands succeed so users never see duplicate slash commands
  if (client.guilds.cache.size > 0) {
    await client.rest.put(Routes.applicationCommands(client.user.id), { body: [] }).catch(() => {});
  }
}

function createConfiguredClient(intents) {
  const client = new Client({
    intents,
    partials: [Partials.Channel],
  });

  client.on('error', (err) => {
    console.error('[Amphoreus Oracle] Client error:', err.message);
  });

  client.once('clientReady', async () => {
    console.log(`[Amphoreus Oracle] Logged in as ${client.user.tag} (${client.guilds.cache.size} guilds)`);
    await syncAllGuildSlashCommands(client);

    await preloadBotConfig();
    setOnBotConfigUpdate(() => reconcileActiveVoiceSessions(client));
    stopConfig = startBotConfigListener(client);
    stopBridge = startWebsiteBridge(client);
    stopProfileSync = registerProfileSyncListeners(client);
    stopGuildRegistry = startGuildRegistryListener();

    try {
      const result = await syncGuildProfiles(client);
      console.log(
        `[ProfileSync] Synced ${result.syncedMembers} server avatars/profiles (${result.syncedGods} GODs) from ${result.guildName}.`
      );
    } catch (err) {
      console.error('[ProfileSync] Initial guild sync skipped/partial:', err.message);
    }

    await reconcileActiveVoiceSessions(client).catch(() => {});
  });

  client.on('guildCreate', async (guild) => {
    console.log(`[Amphoreus Oracle] Joined guild "${guild.name}" (${guild.id})`);
    await syncCommandsForGuild(client, guild);
  });

  registerXpEngine(client);

  // Friendly fallback reply when a user @mentions the bot directly in chat
  client.on('messageCreate', async (message) => {
    if (!message.guild || message.author.bot || !client.user) return;
    if (message.mentions.has(client.user, { ignoreEveryone: true, ignoreRoles: true })) {
      const registered = isUserCachedAsRegistered(message.author.id);
      await message
        .reply(
          registered
            ? 'Amphoreus Oracle aktif. Gunakan slash commands seperti `/help`, `/ping`, `/server-connect`, `/leaderboard`, `/profile`, `/daily`, `/quest status`, atau `/guild status`.'
            : 'Anda belum terdaftar di **Adventurer Guild**. Jalankan **`/guild register`** (pilih Ras & Class) terlebih dahulu untuk membuka semua command bot dan seluruh halaman website!'
        )
        .catch(() => {});
    }
  });

  client.on('interactionCreate', async (interaction) => {
    try {
      if (interaction.isChatInputCommand()) {
        console.log(
          `[SlashCommand] /${interaction.commandName} by ${interaction.user.tag} in ${interaction.guild?.name || 'DM'}`
        );
        await handleSlashCommand(interaction);
        return;
      }

      if (interaction.isButton() && interaction.customId.startsWith('evt_rsvp:')) {
        const { registered } = await ensureUserGuildRegistered(interaction.user.id);
        if (!registered) {
          await interaction.reply({
            content: 'Akses ditolak: Anda belum terdaftar di **Adventurer Guild**. Jalankan `/guild register` terlebih dahulu untuk RSVP & memakai fitur bot.',
            ephemeral: true,
          });
          return;
        }
        const eventId = interaction.customId.slice('evt_rsvp:'.length);
        const evtRef = db.collection('events').doc(eventId);
        const snap = await evtRef.get();

        if (!snap.exists) {
          await interaction.reply({ content: 'This event no longer exists in Firebase.', ephemeral: true });
          return;
        }

        const evt = snap.data();
        const handle = interaction.user.username;
        const attendees = Array.isArray(evt.attendees) ? evt.attendees : [];
        const joined = attendees.includes(handle);
        const nextAttendees = joined ? attendees.filter((u) => u !== handle) : [...attendees, handle];

        await evtRef.update({
          attendees: nextAttendees,
          _serverSyncedAt: FieldValue.serverTimestamp(),
        });

        const updatedEvt = { ...evt, attendees: nextAttendees };
        await interaction.update({
          embeds: [buildEventEmbed(updatedEvt)],
          components: [buildEventRsvpRow(eventId)],
        });
      }
    } catch (err) {
      console.error('[Interaction Error]', err);
      if (interaction.deferred || interaction.replied) {
        await interaction.followUp({ content: 'An error occurred while syncing with Firebase.', ephemeral: true }).catch(() => {});
      } else {
        await interaction.reply({ content: 'An error occurred while syncing with Firebase.', ephemeral: true }).catch(() => {});
      }
    }
  });

  return client;
}

async function startBot() {
  const fullClient = createConfiguredClient(FULL_INTENTS);
  activeClient = fullClient;

  try {
    await fullClient.login(token);
  } catch (err) {
    const isDisallowed =
      String(err?.message || '').toLowerCase().includes('disallowed intents') || err?.code === 4014;

    if (!isDisallowed) {
      throw err;
    }

    console.warn(
      '[Amphoreus Oracle] Privileged Gateway Intents (Server Members / Presence) belum diaktifkan di Discord Developer Portal.'
    );
    console.warn(
      '[Amphoreus Oracle] Beralih ke Standard Intents mode (Slash commands, chat XP, voice XP, dan bridge tetap aktif).'
    );
    fullClient.destroy();

    const fallbackClient = createConfiguredClient(STANDARD_INTENTS);
    activeClient = fallbackClient;
    await fallbackClient.login(token);
  }
}

process.on('SIGINT', () => {
  if (stopConfig) stopConfig();
  if (stopBridge) stopBridge();
  if (stopProfileSync) stopProfileSync();
  if (stopGuildRegistry) stopGuildRegistry();
  if (activeClient) activeClient.destroy();
  process.exit(0);
});

startBot().catch((err) => {
  console.error('[Amphoreus Oracle] Fatal startup error:', err);
  process.exit(1);
});
