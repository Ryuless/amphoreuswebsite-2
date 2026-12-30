import 'dotenv/config';
import { Client, GatewayIntentBits, Partials, Routes } from 'discord.js';
import { closeMongoDb, connectMongoDb, db, FieldValue, flushBotErrorLogs, reportBotError, resolveBotError, syncBotActiveErrorCache } from './db.js';
import { commandDefinitions, handleShopAutocomplete, handleSlashCommand, isGodSlashCommand } from './commands/index.js';
import { preloadBotConfig, setOnBotConfigUpdate, startBotConfigListener } from './botConfigStore.js';
import { reconcileActiveVoiceSessions, registerXpEngine } from './xpEngine.js';
import { flushActivityStats } from './activityTracker.js';
import { registerProfileSyncListeners, syncGuildProfiles } from './profileSync.js';
import { buildEventEmbed, buildEventRsvpRow, publishBotLog, startWebsiteBridge } from './websiteBridge.js';
import {
  EMBED_COLORS,
  buildDeniedEmbed,
  buildNoticeEmbed,
  buildSuccessEmbed,
  buildWebLinkRow,
  createAmphoreusEmbed,
  registerEmbedBrandClient,
} from './ui/amphoreusEmbeds.js';
import {
  ensureUserGuildRegistered,
  isUserCachedAsRegistered,
  startGuildRegistryListener,
} from './guildRegistry.js';
import {
  handleGuildReactionAdd,
  handleGuildReactionInteraction,
} from './guildReactionRegister.js';
import {
  claimReadyQuestsForUser,
  setUserAutoClaimQuest,
  startQuestEngine,
  submitGuildRankRequestFromBot,
} from './questEngine.js';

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
  GatewayIntentBits.GuildMessageReactions,
  GatewayIntentBits.GuildExpressions,
  GatewayIntentBits.GuildVoiceStates,
  GatewayIntentBits.GuildPresences,
  GatewayIntentBits.MessageContent,
];

const STANDARD_INTENTS = [
  GatewayIntentBits.Guilds,
  GatewayIntentBits.GuildMessages,
  GatewayIntentBits.GuildMessageReactions,
  GatewayIntentBits.GuildExpressions,
  GatewayIntentBits.GuildVoiceStates,
];

let activeClient = null;
let stopConfig = null;
let stopBridge = null;
let stopProfileSync = null;
let stopGuildRegistry = null;
let stopQuestEngine = null;

async function syncCommandsForGuild(client, guild) {
  if (!client?.user || !guild) return;
  const payload = commandDefinitions.map((cmd) => cmd.toJSON());
  try {
    await client.rest.put(Routes.applicationGuildCommands(client.user.id, guild.id), { body: payload });
    resolveBotError({ module: 'SlashSync', route: `guild:${guild.id}` });
    console.log(`[SlashSync] Registered ${payload.length} guild commands in "${guild.name}" (${guild.id}).`);
  } catch (err) {
    console.error(`[SlashSync] Failed registering commands in "${guild.name}" (${guild.id}):`, err.message);
    reportBotError({
      severity: 'warn',
      module: 'SlashSync',
      code: err?.code,
      message: err?.message || 'Failed registering guild slash commands',
      detail: err?.stack || '',
      route: `guild:${guild.id}`,
      actor: guild.name,
    });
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
    partials: [Partials.Channel, Partials.Message, Partials.Reaction, Partials.User, Partials.GuildMember],
  });

  client.on('error', (err) => {
    console.error('[Amphoreus Oracle] Client error:', err.message);
    reportBotError({
      module: 'DiscordClient',
      code: err?.code,
      message: err?.message || 'Discord client error',
      detail: err?.stack || '',
      route: 'gateway:error',
    });
  });

  client.on('shardReady', () => {
    resolveBotError({ module: 'DiscordClient', route: 'gateway:error' });
  });

  client.on('shardResume', () => {
    resolveBotError({ module: 'DiscordClient', route: 'gateway:error' });
  });

  client.once('clientReady', async () => {
    console.log(`[Amphoreus Oracle] Logged in as ${client.user.tag} (${client.guilds.cache.size} guilds)`);
    resolveBotError([
      { module: 'DiscordClient', route: 'gateway:error' },
      { module: 'BotStartup', route: 'startBot' },
      { module: 'NodeProcess', excludeCurrentProcess: true },
    ]);
    await syncAllGuildSlashCommands(client);

    await preloadBotConfig();
    registerEmbedBrandClient(client);
    setOnBotConfigUpdate(() => {
      registerEmbedBrandClient(client);
      return reconcileActiveVoiceSessions(client);
    });
    stopConfig = startBotConfigListener(client);
    stopBridge = startWebsiteBridge(client);
    stopProfileSync = registerProfileSyncListeners(client);
    stopGuildRegistry = startGuildRegistryListener(client);
    stopQuestEngine = startQuestEngine();

    try {
      const result = await syncGuildProfiles(client);
      resolveBotError({ module: 'ProfileSync' });
      console.log(
        `[ProfileSync] Synced ${result.syncedMembers} server avatars/profiles (${result.syncedGods} GODs) from ${result.guildName}.`
      );
    } catch (err) {
      console.error('[ProfileSync] Initial guild sync skipped/partial:', err.message);
      reportBotError({
        severity: 'warn',
        module: 'ProfileSync',
        code: err?.code,
        message: err?.message || 'Initial guild profile sync skipped',
        detail: err?.stack || '',
        route: 'clientReady:profileSync',
      });
    }

    await reconcileActiveVoiceSessions(client)
      .then(() => resolveBotError({ module: 'VoiceReconcile' }))
      .catch((err) => {
        reportBotError({
          severity: 'warn',
          module: 'VoiceReconcile',
          code: err?.code,
          message: err?.message || 'Voice reconcile warning',
          route: 'clientReady:voiceReconcile',
        });
      });
  });

  client.on('guildCreate', async (guild) => {
    console.log(`[Amphoreus Oracle] Joined guild "${guild.name}" (${guild.id})`);
    await syncCommandsForGuild(client, guild);
  });

  registerXpEngine(client);

  client.on('messageReactionAdd', (reaction, user) => {
    handleGuildReactionAdd(client, reaction, user);
  });

  // Friendly fallback reply when a user @mentions the bot directly in chat
  client.on('messageCreate', async (message) => {
    if (!message.guild || message.author.bot || !client.user) return;
    if (message.mentions.has(client.user, { ignoreEveryone: true, ignoreRoles: true })) {
      const registered = isUserCachedAsRegistered(message.author.id);
      const embed = createAmphoreusEmbed({
        section: 'Oracle Core',
        color: registered ? EMBED_COLORS.GOLD : EMBED_COLORS.TERRACOTTA,
        title: registered ? 'Amphoreus Oracle Aktif' : 'Pendaftaran Guild Diperlukan',
        description: registered
          ? 'Gunakan slash commands berikut untuk berinteraksi dengan ekosistem Amphoreus Universe:'
          : 'Akun Anda belum terdaftar di **Adventurer Guild**. Daftarkan Ras & Class untuk membuka semua command bot serta halaman website.',
        fields: registered
          ? [
              { name: '▸ Utilitas', value: '`/help` · `/ping` · `/website` · `/bot-info`', inline: true },
              { name: '▸ Progres & Guild', value: '`/profile` · `/daily` · `/quest status` · `/leaderboard`', inline: true },
            ]
          : [
              { name: '▸ Langkah Aktivasi', value: 'Jalankan **`/guild register`** sekarang untuk memilih **Ras** dan **Class**.', inline: false },
            ],
        withLogoThumbnail: true,
        footerText: 'Amphoreus Universe · Realtime Bridge',
        pagePath: '',
      });
      const row = buildWebLinkRow([{ label: 'Buka Portal Amphoreus', pagePath: '' }]);
      await message.reply({ embeds: [embed], ...(row ? { components: [row] } : {}) }).catch(() => {});
    }
  });

  client.on('interactionCreate', async (interaction) => {
    const interactionRoute = interaction.isChatInputCommand?.()
      ? `/${interaction.commandName}`
      : interaction.customId || `interaction:${interaction.type}`;
    let interactionSucceeded = true;
    try {
      if (interaction.isAutocomplete()) {
        await handleShopAutocomplete(interaction);
        return;
      }

      if (interaction.isChatInputCommand()) {
        console.log(
          `[SlashCommand] /${interaction.commandName} by ${interaction.user.tag} in ${interaction.guild?.name || 'DM'}`
        );
        await handleSlashCommand(interaction);
        return;
      }

      if (await handleGuildReactionInteraction(client, interaction)) {
        return;
      }

      if (
        interaction.isButton() &&
        (interaction.customId.startsWith('quest_claim_all:') ||
          interaction.customId.startsWith('quest_toggle_auto:') ||
          interaction.customId.startsWith('guild_request_rank:'))
      ) {
        const parts = interaction.customId.split(':');
        const ownerId = parts[1];
        if (ownerId && ownerId !== interaction.user.id) {
          await interaction.reply({
            embeds: [
              buildDeniedEmbed({
                section: 'Akses Pribadi',
                title: 'Bukan Milik Anda',
                description: 'Tombol quest & progres ini hanya dapat digunakan oleh pemilik notifikasinya.',
              }),
            ],
            ephemeral: true,
          });
          return;
        }

        await interaction.deferReply({ ephemeral: true });
        const guildRow = buildWebLinkRow([{ label: 'Buka Adventurer Guild', pagePath: 'guild' }]);

        if (interaction.customId.startsWith('quest_claim_all:')) {
          const res = await claimReadyQuestsForUser(client, interaction.user.id, {
            sourceChannel: interaction.channel,
          });
          if (!res?.ok) {
            await interaction.editReply({
              embeds: [
                buildNoticeEmbed({
                  section: 'Quest Claim',
                  color: EMBED_COLORS.COBALT,
                  title: 'Tidak Ada Quest Siap Klaim',
                  description:
                    res?.reason === 'not_registered'
                      ? 'Anda belum terdaftar di Adventurer Guild. Jalankan `/guild register`.'
                      : 'Semua Daily/Weekly Quest yang memenuhi target sudah diklaim atau progresnya belum selesai.',
                  pagePath: 'guild',
                }),
              ],
              ...(guildRow ? { components: [guildRow] } : {}),
            });
            return;
          }

          const qc = res.rankEval?.questsCheck;
          const rankLine = res.rankEval?.isMaxRank
            ? 'Rank tertinggi **Rank SSS** telah tercapai.'
            : qc
              ? `**Quests Selesai:** \`${qc.current}/${qc.required}\` ${qc.met ? '✅ `TERPENUHI`' : `(${qc.pct}%)`} untuk **Rank ${res.rankEval.nextRank}**`
              : '';

          await interaction.editReply({
            embeds: [
              buildSuccessEmbed({
                section: 'Quest Claimed',
                title: `${res.items.length} Hadiah Quest Diklaim`,
                description: [
                  res.items.map((x) => `◆ **${x.quest.title}** (\`+${x.bonus.xpBonus} XP · +${x.bonus.coinsBonus} Coins\`)`).join('\n'),
                  '',
                  `**Total Diterima:** \`+${res.totalXpBonus} XP\` · \`+${res.totalCoinsBonus} Coins\` · \`${res.totalRepBonus >= 0 ? `+${res.totalRepBonus}` : res.totalRepBonus} Rep\``,
                  rankLine,
                ]
                  .filter(Boolean)
                  .join('\n'),
                pagePath: 'guild',
              }),
            ],
            ...(guildRow ? { components: [guildRow] } : {}),
          });
          return;
        }

        if (interaction.customId.startsWith('quest_toggle_auto:')) {
          const desired = parts[2] === 'on';
          const res = await setUserAutoClaimQuest(client, interaction.user, desired, interaction.channel);
          const claimedNow = res.immediateClaimResult?.ok ? res.immediateClaimResult.items.length : 0;
          const qc = res.rankEval?.questsCheck;
          await interaction.editReply({
            embeds: [
              buildSuccessEmbed({
                section: 'Quest Settings',
                title: res.autoClaimQuest ? 'Auto-Claim Quest: AKTIF' : 'Auto-Claim Quest: NONAKTIF (Manual)',
                description: [
                  res.autoClaimQuest
                    ? 'Mulai sekarang, Daily & Weekly Quest yang selesai **otomatis terclaim** dan langsung terdeteksi oleh syarat naik Tier/Rank.'
                    : 'Mode kembali ke **Manual Claim**. Bot tetap memberi tahu Anda saat quest selesai, tanpa mengklaim otomatis.',
                  claimedNow > 0
                    ? `\n🎁 **${claimedNow} quest selesai** langsung terclaim otomatis saat ini!`
                    : '',
                  res.rankEval && !res.rankEval.isMaxRank && qc
                    ? `\n📊 Syarat Rank ${res.rankEval.nextRank}: \`Quests Selesai ${qc.current}/${qc.required}\` ${qc.met ? '✅' : ''}`
                    : '',
                ]
                  .filter(Boolean)
                  .join('\n'),
                pagePath: 'guild',
              }),
            ],
            ...(guildRow ? { components: [guildRow] } : {}),
          });
          return;
        }

        if (interaction.customId.startsWith('guild_request_rank:')) {
          const res = await submitGuildRankRequestFromBot(interaction.user.id);
          if (!res.ok) {
            await interaction.editReply({
              embeds: [
                buildNoticeEmbed({
                  section: 'Rank Ascension',
                  color: EMBED_COLORS.COBALT,
                  title:
                    res.reason === 'already_pending'
                      ? 'Permohonan Sedang Ditinjau'
                      : res.reason === 'max_rank'
                        ? 'Puncak Rank SSS Tercapai'
                        : 'Gagal Mengajukan Promosi',
                  description:
                    res.reason === 'already_pending'
                      ? `Permintaan naik ke **Rank ${res.rankEval?.nextRank}** sudah masuk antrean Dewan GOD.`
                      : 'Silakan cek status Anda melalui `/guild status` atau website Adventurer Guild.',
                  pagePath: 'guild',
                }),
              ],
              ...(guildRow ? { components: [guildRow] } : {}),
            });
            return;
          }
          await publishBotLog(
            client,
            'Rank Promotion Requested (Quest Auto-Claim Button)',
            `<@${interaction.user.id}> mengajukan verifikasi promosi **Rank ${res.rankEval.currentRank} -> Rank ${res.rankEval.nextRank}** (${res.lb.messages || 0} chat, ${res.lb.voiceMinutes || 0} mnt voice, ${res.adv.questsCompleted || 0} quests).`
          ).catch(() => {});
          await interaction.editReply({
            embeds: [
              buildSuccessEmbed({
                section: 'Rank Ascension',
                title: `Permohonan Promosi · Rank ${res.rankEval.currentRank} → Rank ${res.rankEval.nextRank}`,
                description: 'Pengajuan promosi Rank Anda telah dikirim ke antrean verifikasi **Dewan GOD**!',
                pagePath: 'guild',
              }),
            ],
            ...(guildRow ? { components: [guildRow] } : {}),
          });
          return;
        }
      }

      if (interaction.isButton() && interaction.customId.startsWith('evt_rsvp:')) {
        const { registered } = await ensureUserGuildRegistered(interaction.user.id);
        if (!registered) {
          await interaction.reply({
            embeds: [
              buildDeniedEmbed({
                section: 'Guild Gate',
                title: 'Pendaftaran Guild Diperlukan',
                description: 'Anda belum terdaftar di **Adventurer Guild**.',
                hint: 'Jalankan `/guild register` terlebih dahulu untuk melakukan RSVP & memakai fitur bot.',
              }),
            ],
            ephemeral: true,
          });
          return;
        }
        const eventId = interaction.customId.slice('evt_rsvp:'.length);
        const evtRef = db.collection('events').doc(eventId);
        const snap = await evtRef.get();

        if (!snap.exists) {
          await interaction.reply({
            embeds: [
              buildNoticeEmbed({
                section: 'Event Archive',
                title: 'Event Tidak Ditemukan',
                description: 'Event ini sudah tidak tersedia atau telah dihapus dari database.',
                color: EMBED_COLORS.TERRACOTTA,
              }),
            ],
            ephemeral: true,
          });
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
      interactionSucceeded = false;
      console.error('[Interaction Error]', err);
      reportBotError({
        module: 'Interaction',
        code: err?.code,
        message: err?.message || 'Discord interaction failed',
        detail: err?.stack || '',
        route: interactionRoute,
        actor: interaction.user?.username || interaction.user?.id || '',
      });
      const errEmbed = buildDeniedEmbed({
        section: 'System Fault',
        title: 'Terjadi Kesalahan Sinkronisasi',
        description: 'Gagal memproses permintaan ke server. Silakan coba beberapa saat lagi.',
      });
      const useEphemeralError =
        !interaction.isChatInputCommand?.() ||
        isGodSlashCommand(interaction.commandName, interaction.options?.getSubcommand?.(false));
      const errPayload = {
        embeds: [errEmbed],
        ...(useEphemeralError ? { ephemeral: true } : {}),
      };
      if (interaction.deferred || interaction.replied) {
        await interaction.followUp(errPayload).catch(() => {});
      } else {
        await interaction.reply(errPayload).catch(() => {});
      }
    } finally {
      if (interactionSucceeded) {
        resolveBotError({ module: 'Interaction', route: interactionRoute });
      }
    }
  });

  return client;
}

async function startBot() {
  await connectMongoDb();
  await syncBotActiveErrorCache().catch(() => {});
  console.log('[Amphoreus Oracle] Connected to MongoDB.');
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

async function shutdownBot() {
  if (stopConfig) stopConfig();
  if (stopBridge) stopBridge();
  if (stopProfileSync) stopProfileSync();
  if (stopGuildRegistry) stopGuildRegistry();
  if (stopQuestEngine) stopQuestEngine();
  await flushActivityStats().catch(() => {});
  await flushBotErrorLogs().catch(() => {});
  if (activeClient) activeClient.destroy();
  await closeMongoDb();
  process.exit(0);
}

process.on('SIGINT', shutdownBot);
process.on('SIGTERM', shutdownBot);
process.on('unhandledRejection', (reason) => {
  console.error('[Amphoreus Oracle] Unhandled rejection:', reason);
  reportBotError({
    module: 'NodeProcess',
    code: reason?.code || 'UNHANDLED_REJECTION',
    message: reason?.message || String(reason || 'Unhandled promise rejection'),
    detail: reason?.stack || '',
    route: 'process:unhandledRejection',
  });
});
process.on('uncaughtExceptionMonitor', (err) => {
  reportBotError({
    module: 'NodeProcess',
    code: err?.code || 'UNCAUGHT_EXCEPTION',
    message: err?.message || String(err || 'Uncaught exception'),
    detail: err?.stack || '',
    route: 'process:uncaughtException',
  });
});

startBot().catch(async (err) => {
  console.error('[Amphoreus Oracle] Fatal startup error:', err);
  reportBotError({
    module: 'BotStartup',
    code: err?.code || 'STARTUP_FATAL',
    message: err?.message || String(err || 'Fatal startup error'),
    detail: err?.stack || '',
    route: 'startBot',
  });
  await flushBotErrorLogs().catch(() => {});
  process.exit(1);
});
