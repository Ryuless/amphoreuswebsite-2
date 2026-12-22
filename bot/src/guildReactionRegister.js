import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
} from 'discord.js';
import { db } from './db.js';
import { getActiveGuild, getBotConfig, getChannelId, isGuildAuthorized, updateBotConfig } from './botConfigStore.js';
import {
  completeAdventurerRegistration,
  ensureUserGuildRegistered,
} from './guildRegistry.js';
import { syncSingleMemberProfile } from './profileSync.js';
import { syncMemberRankRole } from './rankRoleSync.js';
import { EMBED_COLORS, buildNoticeEmbed, buildSuccessEmbed, buildWebLinkRow, createAmphoreusEmbed } from './ui/amphoreusEmbeds.js';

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

// Ephemeral user selections while choosing Race & Class from a Reaction prompt (15 min TTL)
const pendingDrafts = new Map();
const DRAFT_TTL_MS = 15 * 60 * 1000;

function getOrInitDraft(userId, cfg) {
  const now = Date.now();
  for (const [k, v] of pendingDrafts.entries()) {
    if (now - v.updatedAt > DRAFT_TTL_MS) pendingDrafts.delete(k);
  }
  const existing = pendingDrafts.get(userId);
  if (existing) return existing;

  const validRaces = new Set(RACE_CHOICES.map((r) => r.value));
  const validClasses = new Set(CLASS_CHOICES.map((c) => c.value));
  const draft = {
    race: validRaces.has(cfg?.reactionDefaultRace) ? cfg.reactionDefaultRace : 'Human',
    cls: validClasses.has(cfg?.reactionDefaultClass) ? cfg.reactionDefaultClass : 'Swordman',
    updatedAt: now,
  };
  pendingDrafts.set(userId, draft);
  return draft;
}

export function resolveReactionEmoji(rawEmoji) {
  const trimmed = String(rawEmoji || '').trim();
  if (!trimmed) return REACTION_EMOJI_PRESETS.check;
  const presetKey = trimmed.toLowerCase().replace(/^:|:$/g, '');
  if (REACTION_EMOJI_PRESETS[presetKey]) {
    return REACTION_EMOJI_PRESETS[presetKey];
  }
  return trimmed;
}

function normalizeUnicodeEmoji(str) {
  return String(str || '').replace(VARIATION_SELECTOR_RE, '').trim();
}

export function doesReactionMatchConfig(reactionEmoji, cfg) {
  if (cfg?.reactionRegisterAnyEmoji) return true;
  if (!reactionEmoji) return false;

  const rawTarget = resolveReactionEmoji(cfg?.guildRegistrationEmoji);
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

function buildReactionPickerPayload(userId, draft, { disabled = false, registered = false } = {}) {
  const starterCoins = ['Human', 'Dwaft'].includes(draft.race) ? 265 : 250;
  const raceMeta = RACE_CHOICES.find((r) => r.value === draft.race) || RACE_CHOICES[0];
  const classMeta = CLASS_CHOICES.find((c) => c.value === draft.cls) || CLASS_CHOICES[0];

  const embed = createAmphoreusEmbed({
    section: 'Adventurer Guild · Reaction Registry',
    color: registered ? EMBED_COLORS.LAUREL : EMBED_COLORS.GOLD,
    title: registered ? 'Pendaftaran Guild Disahkan' : 'Pilih Ras & Class Anda',
    description: registered
      ? 'Identitas **Adventurer Guild** Anda telah resmi terkunci dan sinkron dengan website serta role Discord.'
      : 'Gunakan dua menu pilihan di bawah untuk memilih **Ras** dan **Class** (hanya dapat dipilih satu kali), lalu klik tombol konfirmasi.',
    fields: [
      { name: '▸ Ras Dipilih', value: `**${draft.race}**\n_${raceMeta.description}_`, inline: true },
      { name: '▸ Class Dipilih', value: `**${draft.cls}**\n_${classMeta.description}_`, inline: true },
      {
        name: '▸ Reward & Role Awal',
        value: `\`Rank F\` (+Role Discord otomatis) · **+${starterCoins} Coins** · **+25 Rep**`,
        inline: false,
      },
    ],
    withLogoThumbnail: true,
    footerText: 'Amphoreus Adventurer Guild · Realtime Sync',
    pagePath: 'guild',
  });

  if (disabled || registered) {
    const guildRow = buildWebLinkRow([{ label: 'Buka Adventurer Guild', pagePath: 'guild' }]);
    return {
      embeds: [embed],
      components: guildRow ? [guildRow] : [],
    };
  }

  const raceMenu = new StringSelectMenuBuilder()
    .setCustomId(`guild_rx_race:${userId}`)
    .setPlaceholder('Pilih Ras Adventurer...')
    .addOptions(
      RACE_CHOICES.map((r) => ({
        label: r.label,
        value: r.value,
        description: r.description,
        default: r.value === draft.race,
      }))
    );

  const classMenu = new StringSelectMenuBuilder()
    .setCustomId(`guild_rx_class:${userId}`)
    .setPlaceholder('Pilih Class Specialization...')
    .addOptions(
      CLASS_CHOICES.map((c) => ({
        label: c.label,
        value: c.value,
        description: c.description,
        default: c.value === draft.cls,
      }))
    );

  const confirmBtn = new ButtonBuilder()
    .setCustomId(`guild_rx_confirm:${userId}`)
    .setLabel(`Sahkan: ${draft.race} · ${draft.cls}`)
    .setStyle(ButtonStyle.Success);

  return {
    embeds: [embed],
    components: [
      new ActionRowBuilder().addComponents(raceMenu),
      new ActionRowBuilder().addComponents(classMenu),
      new ActionRowBuilder().addComponents(confirmBtn),
    ],
  };
}

async function resolveGuildAndMember(client, userId, fallbackGuild = null) {
  const guild = fallbackGuild || getActiveGuild(client);
  if (!guild) return { guild: null, member: null };
  const member = guild.members.cache.get(userId) || (await guild.members.fetch(userId).catch(() => null));
  return { guild, member };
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
  const emojiResolved = resolveReactionEmoji(emoji || cfg.guildRegistrationEmoji);
  const embedTitle = String(title || cfg.reactionRegisterTitle || 'Pendaftaran Amphoreus Adventurer Guild').trim();
  const embedDesc = String(
    description ||
      cfg.reactionRegisterDescription ||
      'Berikan reaction pada pesan di bawah ini untuk mendaftar ke Adventurer Guild, memilih Ras & Class, serta memperoleh Role Rank F secara otomatis.'
  ).trim();

  const embed = createAmphoreusEmbed({
    section: 'Amphoreus Adventurer Guild',
    color: EMBED_COLORS.GOLD,
    title: embedTitle,
    description: [
      embedDesc,
      '',
      '**Panduan Pilihan Awal (Dipilih 1x):**',
      '▸ **5 Ras:** Human · Elf · Dwaft · Demon · Angel',
      '▸ **5 Class:** Swordman · Archery · Mage · Alchemist · Blacksmith',
    ].join('\n'),
    fields: [
      { name: '▸ Cara Daftar', value: `Klik reaction ${emojiResolved} di bawah pesan ini`, inline: true },
      { name: '▸ Bonus & Rank', value: '`Rank F` (+Auto Role) · `+250/+265 Coins` · `+25 Rep`', inline: true },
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

  await sentMsg.react(emojiResolved).catch(async () => {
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
    if (!message?.guild) return;

    const cfg = getBotConfig();
    if (!cfg.connected || !cfg.reactionRegisterEnabled) return;
    if (!isGuildAuthorized(message.guild.id)) return;

    const targetChannelId = String(cfg.channels?.guildRegistration || '').trim();
    const targetMessageId = String(cfg.guildRegistrationMessageId || '').trim();
    if (!targetChannelId || !targetMessageId) return;
    if (message.channelId !== targetChannelId || message.id !== targetMessageId) return;
    if (!doesReactionMatchConfig(reaction.emoji, cfg)) return;

    // Self-heal Discord Rank Role if user already registered earlier
    const { registered, adventurer } = await ensureUserGuildRegistered(user.id);
    if (registered && adventurer) {
      await syncMemberRankRole(client, {
        discordId: user.id,
        guild: message.guild,
        rankId: adventurer.guildRank || 'F',
        reason: 'Reaction Guild Check (Already Registered)',
      }).catch(() => {});
      return;
    }

    const member =
      message.guild.members.cache.get(user.id) ||
      (await message.guild.members.fetch(user.id).catch(() => null));
    if (!member || member.user?.bot) return;

    // Double check DB doc cleanly in case of immediate concurrent double reaction
    const existingSnap = await db.collection('adventurers').doc(user.id).get().catch(() => null);
    if (existingSnap?.exists && existingSnap.data()?.guildRace && existingSnap.data()?.guildClass) {
      const existingAdv = existingSnap.data();
      await syncMemberRankRole(client, {
        discordId: user.id,
        member,
        guild: message.guild,
        rankId: existingAdv.guildRank || 'F',
        reason: 'Reaction Guild Check (Already Registered)',
      }).catch(() => {});
      return;
    }

    if (cfg.reactionRegisterFlow === 'instant') {
      const validRaces = new Set(RACE_CHOICES.map((r) => r.value));
      const validClasses = new Set(CLASS_CHOICES.map((c) => c.value));
      const guildRace = validRaces.has(cfg.reactionDefaultRace) ? cfg.reactionDefaultRace : 'Human';
      const guildClass = validClasses.has(cfg.reactionDefaultClass) ? cfg.reactionDefaultClass : 'Swordman';

      const result = await completeAdventurerRegistration({
        client,
        guild: message.guild,
        member,
        user,
        guildRace,
        guildClass,
        specialtyNote: `${guildRace} ${guildClass} of Amphoreus.`,
        registeredVia: 'Discord Reaction (Instant)',
      });

      if (result?.advDoc) {
        await dispatchReactionRegistrationLog(client, user.id, result.advDoc, result.rankRoleResult, 'Reaction Instant');
        const confirmEmbed = buildSuccessEmbed({
          section: 'Adventurer Guild',
          title: `Selamat Datang · ${result.advDoc.displayName}`,
          description: 'Pendaftaran Adventurer Guild melalui **Reaction** berhasil disahkan!',
          fields: [
            { name: '▸ Ras & Class', value: `**${guildRace}** · **${guildClass}**`, inline: true },
            { name: '▸ Rank Awal', value: '`Rank F (New Human)`', inline: true },
            { name: '▸ Reward Awal', value: `**+${result.starterCoins} Coins** · **+25 Rep**`, inline: true },
          ],
          pagePath: 'guild',
        });
        const row = buildWebLinkRow([{ label: 'Buka Website & Guild', pagePath: 'guild' }]);
        await user.send({ embeds: [confirmEmbed], ...(row ? { components: [row] } : {}) }).catch(async () => {
          const tempMsg = await message.channel
            .send({
              content: `<@${user.id}> pendaftaran Guild Anda berhasil! (\`${guildRace} · ${guildClass}\` · \`Rank F\`)`,
            })
            .catch(() => null);
          if (tempMsg) setTimeout(() => tempMsg.delete().catch(() => {}), 15000);
        });
      }
      return;
    }

    // Interactive Flow: try sending DM picker first, fall back to ephemeral button prompt in channel
    const draft = getOrInitDraft(user.id, cfg);
    const pickerPayload = buildReactionPickerPayload(user.id, draft);
    try {
      await user.send(pickerPayload);
    } catch {
      const openBtn = new ButtonBuilder()
        .setCustomId(`guild_rx_open:${user.id}`)
        .setLabel('Pilih Ras & Class Saya')
        .setStyle(ButtonStyle.Primary);
      const promptMsg = await message.channel
        .send({
          content: `<@${user.id}> DM Anda tertutup — klik tombol di bawah dalam 45 detik untuk memilih **Ras & Class** secara privat:`,
          components: [new ActionRowBuilder().addComponents(openBtn)],
          allowedMentions: { users: [user.id] },
        })
        .catch(() => null);
      if (promptMsg) {
        setTimeout(() => promptMsg.delete().catch(() => {}), 45_000);
      }
    }
  } catch (err) {
    console.error('[GuildReactionRegister] messageReactionAdd error:', err.message);
  }
}

export async function handleGuildReactionInteraction(client, interaction) {
  const customId = String(interaction?.customId || '');
  if (!customId.startsWith('guild_rx_')) return false;

  const [prefix, targetUserId] = customId.split(':');
  if (!targetUserId || interaction.user.id !== targetUserId) {
    await interaction.reply({
      embeds: [
        buildNoticeEmbed({
          section: 'Guild Gate',
          color: EMBED_COLORS.TERRACOTTA,
          title: 'Tombol Pendaftaran Pribadi',
          description: 'Menu pendaftaran ini hanya berlaku untuk akun yang melakukan reaction tersebut.',
        }),
      ],
      ephemeral: true,
    });
    return true;
  }

  const cfg = getBotConfig();
  const { registered, adventurer } = await ensureUserGuildRegistered(targetUserId);
  if (registered && adventurer) {
    const donePayload = buildReactionPickerPayload(
      targetUserId,
      { race: adventurer.guildRace || 'Human', cls: adventurer.guildClass || 'Swordman' },
      { disabled: true, registered: true }
    );
    if (prefix === 'guild_rx_open') {
      await interaction.reply({ ...donePayload, ephemeral: true });
    } else {
      await interaction.update(donePayload).catch(() => interaction.reply({ ...donePayload, ephemeral: true }));
    }
    return true;
  }

  const draft = getOrInitDraft(targetUserId, cfg);

  if (prefix === 'guild_rx_open') {
    const payload = buildReactionPickerPayload(targetUserId, draft);
    await interaction.reply({ ...payload, ephemeral: true });
    return true;
  }

  if (prefix === 'guild_rx_race' && interaction.isStringSelectMenu()) {
    const picked = interaction.values?.[0];
    if (RACE_CHOICES.some((r) => r.value === picked)) {
      draft.race = picked;
      draft.updatedAt = Date.now();
    }
    await interaction.update(buildReactionPickerPayload(targetUserId, draft));
    return true;
  }

  if (prefix === 'guild_rx_class' && interaction.isStringSelectMenu()) {
    const picked = interaction.values?.[0];
    if (CLASS_CHOICES.some((c) => c.value === picked)) {
      draft.cls = picked;
      draft.updatedAt = Date.now();
    }
    await interaction.update(buildReactionPickerPayload(targetUserId, draft));
    return true;
  }

  if (prefix === 'guild_rx_confirm' && interaction.isButton()) {
    await interaction.deferUpdate();
    const { guild, member } = await resolveGuildAndMember(client, targetUserId, interaction.guild);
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

    if (result?.advDoc) {
      await dispatchReactionRegistrationLog(client, targetUserId, result.advDoc, result.rankRoleResult, 'Reaction');
      const donePayload = buildReactionPickerPayload(targetUserId, draft, {
        disabled: true,
        registered: true,
      });
      await interaction.editReply(donePayload).catch(() => {});
    }
    return true;
  }

  return false;
}
