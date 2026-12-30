import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
  PermissionFlagsBits,
} from 'discord.js';
import { db } from './db.js';
import { getActiveGuild, getBotConfig, getChannelId, isGuildAuthorized, updateBotConfig } from './botConfigStore.js';
import {
  completeAdventurerRegistration,
  ensureUserGuildRegistered,
} from './guildRegistry.js';
import { getMemberAvatarUrl, syncSingleMemberProfile } from './profileSync.js';
import { extractSnowflake, syncMemberRankRole } from './rankRoleSync.js';
import { getGuildRankInfo } from './progressionNotifier.js';
import { EMBED_COLORS, buildNoticeEmbed, buildWebLinkRow, createAmphoreusEmbed, filterPublicUrl } from './ui/amphoreusEmbeds.js';
import { lookupBotEmoji, parseDiscordComponentEmoji } from './ui/emojiResolver.js';

const VARIATION_SELECTOR_RE = new RegExp(String.fromCodePoint(0xfe0f), 'g');

export const REACTION_EMOJI_PRESETS = {
  check: String.fromCodePoint(0x2705),
  shield: String.fromCodePoint(0x1f6e1),
  swords: String.fromCodePoint(0x2694),
  star: String.fromCodePoint(0x2b50),
  scroll: String.fromCodePoint(0x1f4dc),
  crown: String.fromCodePoint(0x1f451),
};

const RACE_CHOICES = [
  { value: 'Human', label: 'Human', description: '+15 Starter Coins · +6% EXP semua Quest' },
  { value: 'Elf', label: 'Elf', description: '+10% Chat Quest EXP · +6% Reputasi Quest' },
  { value: 'Dwaft', label: 'Dwaft', description: '+15 Starter Coins · +8% Coins semua Quest' },
  { value: 'Demon', label: 'Demon', description: '+10% Dark Coins · +6% Voice Quest EXP' },
  { value: 'Angel', label: 'Angel', description: '+10% Bonus Reputasi · +6% Sanctum/Weekly EXP' },
];

const CLASS_CHOICES = [
  { value: 'Swordman', label: 'Swordman', description: '+10% EXP Voice Quest' },
  { value: 'Archery', label: 'Archery', description: '+8% EXP Daily Quest' },
  { value: 'Mage', label: 'Mage', description: '+10% EXP Chat Quest' },
  { value: 'Alchemist', label: 'Alchemist', description: '+8% Bonus Reputasi · +5% Coins' },
  { value: 'Blacksmith', label: 'Blacksmith', description: '+10% Coins semua Quest' },
];

const VALID_RACE_SET = new Set(RACE_CHOICES.map((r) => r.value));
const VALID_CLASS_SET = new Set(CLASS_CHOICES.map((c) => c.value));

// Ephemeral user selections while stepping through Ras -> Class -> Verifikasi (15 min TTL)
const pendingDrafts = new Map();
const activeChannelPrompts = new Map();
const DRAFT_TTL_MS = 15 * 60 * 1000;

function getOrInitDraft(userId, cfg) {
  const now = Date.now();
  for (const [k, v] of pendingDrafts.entries()) {
    if (now - v.updatedAt > DRAFT_TTL_MS) pendingDrafts.delete(k);
  }
  const existing = pendingDrafts.get(userId);
  if (existing) return existing;

  const draft = {
    race: VALID_RACE_SET.has(cfg?.reactionDefaultRace) ? cfg.reactionDefaultRace : 'Human',
    cls: VALID_CLASS_SET.has(cfg?.reactionDefaultClass) ? cfg.reactionDefaultClass : 'Swordman',
    updatedAt: now,
  };
  pendingDrafts.set(userId, draft);
  return draft;
}

export function resolveReactionEmoji(rawEmoji, guild = null) {
  const trimmed = String(rawEmoji || '').trim();
  if (!trimmed) return REACTION_EMOJI_PRESETS.check;
  const presetKey = trimmed.toLowerCase().replace(/^:|:$/g, '');
  if (REACTION_EMOJI_PRESETS[presetKey]) {
    return REACTION_EMOJI_PRESETS[presetKey];
  }
  const hit = lookupBotEmoji(trimmed, { guild });
  if (hit?.mention) {
    return hit.mention;
  }
  return trimmed;
}

function normalizeUnicodeEmoji(str) {
  return String(str || '').replace(VARIATION_SELECTOR_RE, '').trim();
}

export function doesReactionMatchConfig(reactionEmoji, cfg, guild = null) {
  if (cfg?.reactionRegisterAnyEmoji) return true;
  if (!reactionEmoji) return false;

  const rawTarget = resolveReactionEmoji(cfg?.guildRegistrationEmoji, guild);
  const customIdMatch = rawTarget.match(/^(?:<a?:[a-zA-Z0-9_]+:)?(\d{17,22})>?$/);
  if (customIdMatch) {
    return String(reactionEmoji.id || '') === customIdMatch[1];
  }

  const namedCustomMatch = rawTarget.match(/^:([a-zA-Z0-9_]+):$/);
  if (namedCustomMatch && reactionEmoji.name) {
    return reactionEmoji.name.toLowerCase() === namedCustomMatch[1].toLowerCase();
  }

  if (reactionEmoji.id) {
    return rawTarget === reactionEmoji.toString() || rawTarget === reactionEmoji.id;
  }

  return normalizeUnicodeEmoji(reactionEmoji.name) === normalizeUnicodeEmoji(rawTarget);
}

function formatWibDate(isoStr) {
  const dt = isoStr ? new Date(isoStr) : new Date();
  if (Number.isNaN(dt.getTime())) return 'Baru saja';
  try {
    return `${new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Jakarta',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(dt)} WIB`;
  } catch {
    return dt.toISOString().slice(0, 16).replace('T', ' ');
  }
}

async function resolveGuildAndMember(client, userId, fallbackGuild = null) {
  const guild = fallbackGuild || getActiveGuild(client);
  if (!guild) return { guild: null, member: null };
  const member =
    guild.members?.cache?.get(userId) ||
    (guild.members?.fetch ? await guild.members.fetch(userId).catch(() => null) : null);
  return { guild, member };
}

async function clearUserTempPrompt(userId) {
  const prev = activeChannelPrompts.get(userId);
  if (!prev) return;
  activeChannelPrompts.delete(userId);
  if (prev.timer) clearTimeout(prev.timer);
  if (prev.message) {
    await prev.message.delete().catch(() => {});
  }
}

function trackTempPrompt(userId, message, ttlMs = 60_000) {
  if (!message) return;
  const timer = setTimeout(() => {
    const entry = activeChannelPrompts.get(userId);
    if (entry?.message?.id === message.id) {
      activeChannelPrompts.delete(userId);
    }
    message.delete().catch(() => {});
  }, ttlMs);
  activeChannelPrompts.set(userId, { message, timer });
}

// Step 1: Pop-up Pilih Ras
function buildStep1RacePopup(userId, draft) {
  const raceLines = RACE_CHOICES.map(
    (r) => `▸ **${r.label}**${draft.race === r.value ? ' _(Default)_' : ''}: ${r.description}`
  ).join('\n');

  const embed = createAmphoreusEmbed({
    section: 'Langkah 1 dari 3 · Pilih Ras',
    color: EMBED_COLORS.GOLD,
    title: 'Pop-up 1/3: Pilih Ras Adventurer',
    description: [
      'Pilih salah satu **Ras** di bawah ini untuk melanjutkan ke pemilihan **Class**.',
      '',
      raceLines,
    ].join('\n'),
    withLogoThumbnail: true,
    footerText: 'Langkah 1: Pilih Ras -> Langkah 2: Pilih Class -> Langkah 3: Verifikasi',
    pagePath: 'guild',
  });

  const row = new ActionRowBuilder().addComponents(
    RACE_CHOICES.map((r) =>
      new ButtonBuilder()
        .setCustomId(`guild_rx_race:${userId}:${r.value}`)
        .setLabel(r.label)
        .setStyle(draft.race === r.value ? ButtonStyle.Primary : ButtonStyle.Secondary)
    )
  );

  return { embeds: [embed], components: [row] };
}

// Step 2: Pop-up Pilih Class
function buildStep2ClassPopup(userId, draft) {
  const raceMeta = RACE_CHOICES.find((r) => r.value === draft.race) || RACE_CHOICES[0];
  const classLines = CLASS_CHOICES.map(
    (c) => `▸ **${c.label}**${draft.cls === c.value ? ' _(Default)_' : ''}: ${c.description}`
  ).join('\n');

  const embed = createAmphoreusEmbed({
    section: 'Langkah 2 dari 3 · Pilih Class',
    color: EMBED_COLORS.COBALT,
    title: 'Pop-up 2/3: Pilih Specialization Class',
    description: [
      `Ras terpilih: **${draft.race}** (${raceMeta.description})`,
      '',
      'Pilih **Class** di bawah ini untuk menuju tahap **Verifikasi**:',
      '',
      classLines,
    ].join('\n'),
    withLogoThumbnail: true,
    footerText: 'Langkah 2: Pilih Class -> Langkah 3: Verifikasi -> ID Card',
    pagePath: 'guild',
  });

  const classRow = new ActionRowBuilder().addComponents(
    CLASS_CHOICES.map((c) =>
      new ButtonBuilder()
        .setCustomId(`guild_rx_cls:${userId}:${c.value}`)
        .setLabel(c.label)
        .setStyle(draft.cls === c.value ? ButtonStyle.Primary : ButtonStyle.Secondary)
    )
  );

  const navRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`guild_rx_step1:${userId}`)
      .setLabel('Kembali: Ganti Ras')
      .setStyle(ButtonStyle.Secondary)
  );

  return { embeds: [embed], components: [classRow, navRow] };
}

// Step 3: Pop-up Verifikasi Sebelum Pengesahan
function buildStep3VerifyPopup(userId, draft, user, member) {
  const raceMeta = RACE_CHOICES.find((r) => r.value === draft.race) || RACE_CHOICES[0];
  const classMeta = CLASS_CHOICES.find((c) => c.value === draft.cls) || CLASS_CHOICES[0];
  const starterCoins = ['Human', 'Dwaft'].includes(draft.race) ? 265 : 250;
  const displayName = member?.displayName || user?.globalName || user?.username || 'Citizen';
  const avatarUrl = filterPublicUrl(getMemberAvatarUrl(member, user));

  const embed = createAmphoreusEmbed({
    section: 'Langkah 3 dari 3 · Verifikasi Data',
    color: EMBED_COLORS.BRONZE,
    title: `Pop-up Verifikasi · ${displayName}`,
    description: [
      'Periksa kembali pilihan **Ras & Class** Anda sebelum disahkan.',
      'Setelah klik **Verifikasi & Terbitkan ID Card**, identitas terkunci permanen dan **ID Card** akan ditampilkan sekaligus dikirim ke **DM Discord** Anda.',
    ].join('\n'),
    fields: [
      { name: '▸ Ras Dipilih', value: `**${draft.race}**\n${raceMeta.description}`, inline: true },
      { name: '▸ Class Dipilih', value: `**${draft.cls}**\n${classMeta.description}`, inline: true },
      {
        name: '▸ Rank & Reward Awal',
        value: `\`Rank F (New Human)\` (+Role Discord otomatis)\n**+${starterCoins} Coins** · **+25 Reputasi**`,
        inline: false,
      },
    ],
    thumbnailUrl: avatarUrl,
    withLogoThumbnail: !avatarUrl,
    footerText: 'Klik Verifikasi untuk menerbitkan Adventurer ID Card Anda',
    pagePath: 'guild',
  });

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`guild_rx_verify:${userId}`)
      .setLabel('Verifikasi & Terbitkan ID Card')
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(`guild_rx_step1:${userId}`)
      .setLabel('Ubah Ras')
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`guild_rx_step2:${userId}`)
      .setLabel('Ubah Class')
      .setStyle(ButtonStyle.Secondary)
  );

  return { embeds: [embed], components: [row] };
}

// Step 4 & 5: Official Adventurer ID Card Embed (ditampilkan di layar & dikirim via DM)
export function buildAdventurerIdCardEmbed({ user, member, guild, advDoc, coins = 250, reputation = 25, dmFailed = false }) {
  const cfg = getBotConfig();
  const uid = String(advDoc?.discordId || user?.id || member?.id || '');
  const serialNo = `AMP-${uid.slice(-6).toUpperCase()}`;
  const displayName = advDoc?.displayName || member?.displayName || user?.globalName || user?.username || 'Citizen';
  const username = advDoc?.username || user?.username || member?.user?.username || displayName;
  const raceName = advDoc?.guildRace || 'Human';
  const className = advDoc?.guildClass || 'Swordman';
  const rankMeta = getGuildRankInfo(advDoc?.guildRank || 'F');
  const raceMeta = RACE_CHOICES.find((r) => r.value === raceName) || RACE_CHOICES[0];
  const classMeta = CLASS_CHOICES.find((c) => c.value === className) || CLASS_CHOICES[0];
  const rankRoleId = extractSnowflake(cfg.rankRoles?.[rankMeta.id]);
  const avatarUrl = filterPublicUrl(advDoc?.avatar || getMemberAvatarUrl(member, user));
  const registeredText = formatWibDate(advDoc?.registeredAt);

  const lines = [
    `**Nomor Seri Kartu:** \`${serialNo}\``,
    `**Pemegang Kartu:** <@${uid}> (\`@${username}\`)`,
    `**Server:** ${guild?.name || cfg.activeGuildName || 'Amphoreus Universe'}`,
    '',
    `▸ **Ras:** **${raceName}** (_${raceMeta.description}_)`,
    `▸ **Class:** **${className}** (_${classMeta.description}_)`,
  ];

  if (dmFailed) {
    lines.push(
      '',
      '_Catatan: Pengiriman salinan ke DM gagal karena privasi DM akun Anda tertutup, namun ID Card ini resmi aktif._'
    );
  }

  return createAmphoreusEmbed({
    section: 'Amphoreus Adventurer Guild · Official ID Card',
    color: EMBED_COLORS.LAUREL,
    title: `ID CARD · ${displayName}`,
    description: lines.join('\n'),
    fields: [
      {
        name: '◆ Rank Resmi',
        value: rankRoleId ? `\`${rankMeta.fullLabel}\` (<@&${rankRoleId}>)` : `\`${rankMeta.fullLabel}\``,
        inline: true,
      },
      { name: '◆ Saldo & Reputasi', value: `**${Number(coins).toLocaleString()} Coins** · **+${reputation} Rep**`, inline: true },
      { name: '◆ Disahkan Pada', value: registeredText, inline: true },
    ],
    thumbnailUrl: avatarUrl,
    withLogoThumbnail: !avatarUrl,
    footerText: `Kartu Identitas Resmi · ${serialNo}`,
    pagePath: 'guild',
  });
}

async function sendIdCardViaDm({ user, member, guild, advDoc, coins, reputation }) {
  if (!user) return false;
  const dmEmbed = buildAdventurerIdCardEmbed({ user, member, guild, advDoc, coins, reputation, dmFailed: false });
  const webRow = buildWebLinkRow([
    { label: 'Buka Website Guild', pagePath: 'guild' },
    { label: 'Lihat Profil Saya', pagePath: `profile/${user.id}` },
  ]);
  try {
    await user.send({
      content: 'Berikut adalah **Adventurer Guild ID Card** resmi Anda:',
      embeds: [dmEmbed],
      ...(webRow ? { components: [webRow] } : {}),
    });
    return true;
  } catch {
    return false;
  }
}

async function dispatchReactionRegistrationLog(client, userId, advDoc, roleResult, modeLabel) {
  const cfg = getBotConfig();
  const logChId = getChannelId('botLogs');
  if (!logChId || !cfg.connected) return;
  const ch = await client.channels.fetch(logChId).catch(() => null);
  if (!ch || !ch.isTextBased()) return;

  const roleNote = roleResult?.added?.length
    ? ` · Role Rank F granted (<@&${roleResult.added[0]}>)`
    : '';
  const embed = createAmphoreusEmbed({
    section: 'Oracle Audit Log',
    color: EMBED_COLORS.BRONZE,
    title: `Guild Registered (${modeLabel})`,
    description: `<@${userId}> resmi mendaftar ke Adventurer Guild sebagai **${advDoc.guildRace} · ${advDoc.guildClass}** (\`Rank F\`)${roleNote}.`,
    footerText: 'Amphoreus Guild Registry Log',
    pagePath: 'guild',
  });
  await ch.send({ embeds: [embed] }).catch(() => {});
}

export async function deployGuildRegistrationMessage(
  client,
  { channelId = '', title = '', description = '', emoji = '', requestedBy = 'Admin' } = {}
) {
  const cfg = getBotConfig();
  const targetChannelId = String(channelId || cfg.channels?.guildRegistration || '').trim();
  if (!targetChannelId) {
    return { ok: false, error: 'Channel ID pendaftaran reaction belum diatur.' };
  }

  const ch = await client.channels.fetch(targetChannelId).catch(() => null);
  if (!ch || !ch.isTextBased()) {
    return { ok: false, error: 'Channel pendaftaran tidak ditemukan atau bukan Text Channel.' };
  }

  const guild = ch.guild || getActiveGuild(client);
  const emojiResolved = resolveReactionEmoji(emoji || cfg.guildRegistrationEmoji, guild);
  const embedTitle = String(title || cfg.reactionRegisterTitle || 'Pendaftaran Amphoreus Adventurer Guild').trim();
  const embedDesc = String(
    description ||
      cfg.reactionRegisterDescription ||
      'Berikan reaction pada pesan di bawah ini untuk mendaftar ke Adventurer Guild, memilih Ras & Class, serta memperoleh Role Rank F & ID Card secara otomatis.'
  ).trim();

  const embed = createAmphoreusEmbed({
    section: 'Amphoreus Adventurer Guild',
    color: EMBED_COLORS.GOLD,
    title: embedTitle,
    description: [
      embedDesc,
      '',
      '**Alur Pendaftaran:**',
      `1. Klik reaction ${emojiResolved} di bawah pesan ini`,
      '2. Pilih **Ras** -> pilih **Class** -> klik **Verifikasi**',
      '3. **ID Card** otomatis tampil & dikirim ke **DM Discord**, plus Role **Rank F** langsung aktif',
      '',
      '**5 Ras:** Human · Elf · Dwaft · Demon · Angel',
      '**5 Class:** Swordman · Archery · Mage · Alchemist · Blacksmith',
    ].join('\n'),
    fields: [
      { name: '▸ Pemicu Reaction', value: `Klik ${emojiResolved} di bawah pesan ini`, inline: true },
      { name: '▸ Bonus & Rank Awal', value: '`Rank F` (+Auto Role) · `+250/+265 Coins` · `+25 Rep`', inline: true },
    ],
    withLogoThumbnail: true,
    footerText: `Diterbitkan oleh ${requestedBy} · Reaction Guild Gate`,
    pagePath: 'guild',
  });

  const webRow = buildWebLinkRow([{ label: 'Buka Portal Adventurer Guild', pagePath: '' }]);
  const sentMsg = await ch.send({
    embeds: [embed],
    ...(webRow ? { components: [webRow] } : {}),
  });

  const reactInput = parseDiscordComponentEmoji(emojiResolved, { guild }) || emojiResolved;
  await sentMsg.react(reactInput).catch(async () => {
    await sentMsg.react(REACTION_EMOJI_PRESETS.check).catch(() => {});
  });

  await updateBotConfig({
    reactionRegisterEnabled: true,
    guildRegistrationMessageId: sentMsg.id,
    channels: {
      guildRegistration: targetChannelId,
    },
    ...(emoji ? { guildRegistrationEmoji: emoji } : {}),
    ...(title ? { reactionRegisterTitle: embedTitle } : {}),
    ...(description ? { reactionRegisterDescription: embedDesc } : {}),
  });

  return {
    ok: true,
    channelId: targetChannelId,
    messageId: sentMsg.id,
    guildName: guild?.name || cfg.activeGuildName,
  };
}

async function removeUserReactionBackToOne(reaction, userId, guild) {
  try {
    const me = guild?.members?.me || (guild ? await guild.members.fetchMe().catch(() => null) : null);
    if (me && !me.permissions?.has(PermissionFlagsBits.ManageMessages)) {
      console.warn('[GuildReactionRegister] Bot needs ManageMessages permission to reset reaction count back to 1.');
      return false;
    }
    await reaction.users.remove(userId);
    return true;
  } catch (err) {
    console.warn('[GuildReactionRegister] Could not reset reaction count:', err.message);
    return false;
  }
}

export async function handleGuildReactionAdd(client, reaction, user) {
  try {
    if (!user || user.bot) return;

    if (reaction.partial) {
      await reaction.fetch().catch(() => null);
    }
    if (reaction.message?.partial) {
      await reaction.message.fetch().catch(() => null);
    }

    const message = reaction.message;
    const channelId = message?.channelId;
    const messageId = message?.id;
    const guildId = message?.guildId || message?.guild?.id;
    const guild = message?.guild || (guildId ? client.guilds.cache.get(guildId) : null);
    if (!guild || !channelId || !messageId) return;

    const cfg = getBotConfig();
    if (!cfg.connected || !cfg.reactionRegisterEnabled) return;
    if (!isGuildAuthorized(guild.id)) return;

    const targetChannelId = String(cfg.channels?.guildRegistration || '').trim();
    const targetMessageId = String(cfg.guildRegistrationMessageId || '').trim();
    if (!targetChannelId || !targetMessageId) return;
    if (channelId !== targetChannelId || messageId !== targetMessageId) return;
    if (!doesReactionMatchConfig(reaction.emoji, cfg, guild)) return;

    // Immediately reset reaction count on the registration message back to 1 (bot's seed reaction)
    await removeUserReactionBackToOne(reaction, user.id, guild);

    const member =
      guild.members.cache.get(user.id) ||
      (await guild.members.fetch(user.id).catch(() => null));
    if (!member || member.user?.bot) return;

    const textChannel = message.channel || (await client.channels.fetch(channelId).catch(() => null));
    const { registered, adventurer } = await ensureUserGuildRegistered(user.id);
    let existingAdv = registered ? adventurer : null;

    if (!existingAdv) {
      const existingSnap = await db.collection('adventurers').doc(user.id).get().catch(() => null);
      if (existingSnap?.exists && existingSnap.data()?.guildRace && existingSnap.data()?.guildClass) {
        existingAdv = { id: existingSnap.id, ...existingSnap.data() };
      }
    }

    // Already registered user: restore Rank role + send ID Card via DM + brief channel button to preview ID Card
    if (existingAdv) {
      await syncMemberRankRole(client, {
        discordId: user.id,
        member,
        guild,
        rankId: existingAdv.guildRank || 'F',
        reason: 'Reaction Guild Check (Already Registered)',
      }).catch(() => {});

      const lbSnap = await db.collection('leaderboard').doc(user.id).get().catch(() => null);
      const lb = lbSnap?.exists ? lbSnap.data() : {};
      const dmSent = await sendIdCardViaDm({
        user,
        member,
        guild,
        advDoc: existingAdv,
        coins: lb.coins ?? 250,
        reputation: lb.reputation ?? 25,
      });

      if (textChannel?.isTextBased()) {
        await clearUserTempPrompt(user.id);
        const showBtn = new ButtonBuilder()
          .setCustomId(`guild_rx_idcard:${user.id}`)
          .setLabel('Tampilkan ID Card Saya')
          .setStyle(ButtonStyle.Secondary);
        const promptMsg = await textChannel
          .send({
            content: `<@${user.id}> Anda sudah terdaftar di Adventurer Guild (\`${existingAdv.guildRace} · ${existingAdv.guildClass}\` · \`Rank ${existingAdv.guildRank || 'F'}\`).${dmSent ? ' Salinan **ID Card** sudah dikirim ke DM Anda.' : ''}`,
            components: [new ActionRowBuilder().addComponents(showBtn)],
            allowedMentions: { users: [user.id] },
          })
          .catch(() => null);
        trackTempPrompt(user.id, promptMsg, 25_000);
      }
      return;
    }

    // Instant mode: complete registration immediately -> send ID Card via DM + channel preview button
    if (cfg.reactionRegisterFlow === 'instant') {
      const guildRace = VALID_RACE_SET.has(cfg.reactionDefaultRace) ? cfg.reactionDefaultRace : 'Human';
      const guildClass = VALID_CLASS_SET.has(cfg.reactionDefaultClass) ? cfg.reactionDefaultClass : 'Swordman';

      const result = await completeAdventurerRegistration({
        client,
        guild,
        member,
        user,
        guildRace,
        guildClass,
        specialtyNote: `${guildRace} ${guildClass} of Amphoreus.`,
        registeredVia: 'Discord Reaction (Instant)',
      });

      if (result?.advDoc) {
        await dispatchReactionRegistrationLog(client, user.id, result.advDoc, result.rankRoleResult, 'Reaction Instant');
        const dmSent = await sendIdCardViaDm({
          user,
          member,
          guild,
          advDoc: result.advDoc,
          coins: result.starterCoins,
          reputation: 25,
        });
        if (textChannel?.isTextBased()) {
          await clearUserTempPrompt(user.id);
          const showBtn = new ButtonBuilder()
            .setCustomId(`guild_rx_idcard:${user.id}`)
            .setLabel('Lihat Adventurer ID Card')
            .setStyle(ButtonStyle.Success);
          const promptMsg = await textChannel
            .send({
              content: `<@${user.id}> Pendaftaran berhasil! (\`${guildRace} · ${guildClass}\` · \`Rank F\`).${dmSent ? ' **ID Card** Anda sudah dikirim via DM.' : ''}`,
              components: [new ActionRowBuilder().addComponents(showBtn)],
              allowedMentions: { users: [user.id] },
            })
            .catch(() => null);
          trackTempPrompt(user.id, promptMsg, 30_000);
        }
      }
      return;
    }

    // Interactive Step-by-Step Flow: Post clean temporary trigger button right in chat so Discord can open Ephemeral Pop-ups (Ras -> Class -> Verifikasi -> ID Card -> DM)
    pendingDrafts.delete(user.id);
    getOrInitDraft(user.id, cfg);

    if (textChannel?.isTextBased()) {
      await clearUserTempPrompt(user.id);
      const startBtn = new ButtonBuilder()
        .setCustomId(`guild_rx_step1:${user.id}`)
        .setLabel('Mulai Pilih Ras & Class (Pop-up)')
        .setStyle(ButtonStyle.Primary);

      const promptEmbed = createAmphoreusEmbed({
        section: 'Adventurer Guild · Reaction Diterima',
        color: EMBED_COLORS.GOLD,
        title: `Siap Mendaftar · ${member.displayName || user.username}`,
        description: [
          `<@${user.id}> klik tombol di bawah untuk membuka **Pop-up Pendaftaran Privat**:`,
          '**1. Pop-up Ras** -> **2. Pop-up Class** -> **3. Verifikasi** -> **ID Card (+DM)**.',
          '',
          '_Pesan pemicu ini otomatis terhapus setelah selesai atau dalam 60 detik._',
        ].join('\n'),
        footerText: 'Jumlah reaction otomatis dikembalikan ke 1',
      });

      const promptMsg = await textChannel
        .send({
          content: `<@${user.id}>`,
          embeds: [promptEmbed],
          components: [new ActionRowBuilder().addComponents(startBtn)],
          allowedMentions: { users: [user.id] },
        })
        .catch(() => null);

      trackTempPrompt(user.id, promptMsg, 60_000);
    }
  } catch (err) {
    console.error('[GuildReactionRegister] messageReactionAdd error:', err.message);
  }
}

export async function handleGuildReactionInteraction(client, interaction) {
  const customId = String(interaction?.customId || '');
  if (!customId.startsWith('guild_rx_')) return false;

  const [prefix, targetUserId, valueArg] = customId.split(':');
  if (!targetUserId || interaction.user.id !== targetUserId) {
    await interaction.reply({
      embeds: [
        buildNoticeEmbed({
          section: 'Guild Gate',
          color: EMBED_COLORS.TERRACOTTA,
          title: 'Tombol Pendaftaran Pribadi',
          description: 'Pop-up pendaftaran ini hanya berlaku untuk akun yang menekan reaction tersebut.',
        }),
      ],
      ephemeral: true,
    });
    return true;
  }

  const cfg = getBotConfig();
  const { guild, member } = await resolveGuildAndMember(client, targetUserId, interaction.guild);
  const { registered, adventurer } = await ensureUserGuildRegistered(targetUserId);

  // If user requests ID Card or is already registered -> show their ID Card cleanly
  if (prefix === 'guild_rx_idcard' || (registered && adventurer)) {
    const advDoc = adventurer;
    if (!advDoc) {
      await interaction.reply({
        embeds: [
          buildNoticeEmbed({
            section: 'Adventurer Guild',
            color: EMBED_COLORS.TERRACOTTA,
            title: 'Belum Terdaftar',
            description: 'Silakan tekan reaction pada pesan pendaftaran terlebih dahulu.',
          }),
        ],
        ephemeral: true,
      });
      return true;
    }

    const lbSnap = await db.collection('leaderboard').doc(targetUserId).get().catch(() => null);
    const lb = lbSnap?.exists ? lbSnap.data() : {};
    const cardEmbed = buildAdventurerIdCardEmbed({
      user: interaction.user,
      member,
      guild,
      advDoc,
      coins: lb.coins ?? 250,
      reputation: lb.reputation ?? 25,
      dmFailed: false,
    });
    const webRow = buildWebLinkRow([
      { label: 'Buka Portal Guild', pagePath: 'guild' },
      { label: 'Lihat Profil', pagePath: `profile/${targetUserId}` },
    ]);
    const payload = {
      embeds: [cardEmbed],
      components: webRow ? [webRow] : [],
    };
    const isEphemeralMsg = Boolean(interaction.message?.flags?.has?.(MessageFlags.Ephemeral));
    if (!isEphemeralMsg) {
      await interaction.reply({ ...payload, ephemeral: true });
      await clearUserTempPrompt(targetUserId);
    } else {
      await interaction.update(payload).catch(() => interaction.reply({ ...payload, ephemeral: true }));
    }
    return true;
  }

  const draft = getOrInitDraft(targetUserId, cfg);
  const isPublicPromptBtn = !interaction.message?.flags?.has?.(MessageFlags.Ephemeral);

  // Helper to either open fresh Ephemeral Pop-up (from public trigger button) or update current Ephemeral Pop-up
  const respondEphemeralStep = async (payload) => {
    if (isPublicPromptBtn) {
      await interaction.reply({ ...payload, ephemeral: true });
      await clearUserTempPrompt(targetUserId);
    } else {
      await interaction.update(payload);
    }
  };

  // Step 1: Open Pop-up Ras (also accepts guild_rx_open for backward compatibility)
  if (prefix === 'guild_rx_step1' || prefix === 'guild_rx_open') {
    await respondEphemeralStep(buildStep1RacePopup(targetUserId, draft));
    return true;
  }

  // Step 1 selection -> Immediately advance to Pop-up Class!
  if (prefix === 'guild_rx_race') {
    const pickedRace = valueArg || interaction.values?.[0];
    if (VALID_RACE_SET.has(pickedRace)) {
      draft.race = pickedRace;
      draft.updatedAt = Date.now();
    }
    await respondEphemeralStep(buildStep2ClassPopup(targetUserId, draft));
    return true;
  }

  // Step 2: Back/Open Pop-up Class
  if (prefix === 'guild_rx_step2') {
    await respondEphemeralStep(buildStep2ClassPopup(targetUserId, draft));
    return true;
  }

  // Step 2 selection -> Immediately advance to Pop-up Verifikasi!
  if (prefix === 'guild_rx_cls' || prefix === 'guild_rx_class') {
    const pickedCls = valueArg || interaction.values?.[0];
    if (VALID_CLASS_SET.has(pickedCls)) {
      draft.cls = pickedCls;
      draft.updatedAt = Date.now();
    }
    await respondEphemeralStep(buildStep3VerifyPopup(targetUserId, draft, interaction.user, member));
    return true;
  }

  // Step 3: Verifikasi clicked -> Commit registration, assign Rank F role, Show ID Card & Send ID Card via DM!
  if (prefix === 'guild_rx_verify' || prefix === 'guild_rx_confirm') {
    await interaction.deferUpdate();
    if (member) {
      await syncSingleMemberProfile(member).catch(() => {});
    }
    const result = await completeAdventurerRegistration({
      client,
      guild,
      member,
      user: interaction.user,
      guildRace: draft.race,
      guildClass: draft.cls,
      specialtyNote: `${draft.race} ${draft.cls} of Amphoreus.`,
      registeredVia: 'Discord Reaction',
    });
    pendingDrafts.delete(targetUserId);
    await clearUserTempPrompt(targetUserId);

    const finalAdv = result?.advDoc || result?.existing;
    const finalCoins = result?.starterCoins ?? (['Human', 'Dwaft'].includes(draft.race) ? 265 : 250);

    if (finalAdv) {
      if (result?.advDoc) {
        await dispatchReactionRegistrationLog(client, targetUserId, finalAdv, result.rankRoleResult, 'Reaction');
      }
      const dmSent = await sendIdCardViaDm({
        user: interaction.user,
        member,
        guild,
        advDoc: finalAdv,
        coins: finalCoins,
        reputation: 25,
      });

      const idCardEmbed = buildAdventurerIdCardEmbed({
        user: interaction.user,
        member,
        guild,
        advDoc: finalAdv,
        coins: finalCoins,
        reputation: 25,
        dmFailed: !dmSent,
      });
      const webRow = buildWebLinkRow([
        { label: 'Buka Portal Guild', pagePath: 'guild' },
        { label: 'Lihat Profil Saya', pagePath: `profile/${targetUserId}` },
      ]);

      await interaction
        .editReply({
          content: dmSent
            ? 'Verifikasi selesai! **ID Card** resmi Anda ditampilkan di bawah dan juga telah dikirim via **DM Discord**.'
            : 'Verifikasi selesai! **ID Card** resmi Anda sudah diterbitkan di bawah (aktifkan DM server agar bot dapat mengirim salinan DM).',
          embeds: [idCardEmbed],
          components: webRow ? [webRow] : [],
        })
        .catch(() => {});
    }
    return true;
  }

  return false;
}
