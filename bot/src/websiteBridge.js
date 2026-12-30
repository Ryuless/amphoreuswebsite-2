import { ActionRowBuilder, ButtonBuilder, ButtonStyle, GatewayIntentBits } from 'discord.js';
import { computeLevelFromXp, db, FieldValue, GOD_TIERS, resolveBotError, resolveGodTierFromMember } from './db.js';
import {
  EMBED_COLORS,
  applyEmbedSiteMeta,
  buildMeterBar,
  buildWebLinkRow,
  createAmphoreusEmbed,
  filterPublicUrl,
  formatTierCrest,
  prepareDiscordMedia,
} from './ui/amphoreusEmbeds.js';
import {
  getActiveGuild,
  getBotConfig,
  getChannelId,
  getKnownBotIds,
  isChannelAllowedForActivity,
  isGuildAuthorized,
  updateBotConfig,
} from './botConfigStore.js';
import { syncGuildChannelsAndRoles, syncGuildProfiles, syncMemberByDiscordId } from './profileSync.js';
import { syncAllAdventurerRankRoles, syncMemberRankRole } from './rankRoleSync.js';
import { ensureUserGuildRegistered } from './guildRegistry.js';
import { deployGuildRegistrationMessage } from './guildReactionRegister.js';
import {
  flushActivityStats,
  getRecentlyActiveMemberIds,
  syncLiveVoiceSnapshot,
  trackLifecycleMetric,
} from './activityTracker.js';
import { notifyLevelUp, notifyTierUp } from './progressionNotifier.js';
import { processAdventurerQuestCompletion, sendTestQuestNotification } from './questEngine.js';
import { renderDiscordTemplate, setLiveGuildMetrics } from './templateEngine.js';

const ONLINE_STATUSES = new Set(['online', 'idle', 'dnd']);
const knownBotIds = new Set();
const chatDmCooldownMap = new Map();
let cachedGuildCounts = { guildId: '', fetchedAt: 0, memberCount: 0, approxPresenceCount: 0 };
let lastHeartbeatWrite = { sig: '', pingMs: 0, writtenAt: 0 };
const HEARTBEAT_INTERVAL_MS = 60_000;
const HEARTBEAT_KEEPALIVE_MS = 180_000;

const GOLD = EMBED_COLORS.GOLD;
const LAUREL = EMBED_COLORS.LAUREL;
const TERRACOTTA = EMBED_COLORS.TERRACOTTA;
const SAPPHIRE = EMBED_COLORS.COBALT;
const BOOST_PINK = EMBED_COLORS.BOOST;

export { applyEmbedSiteMeta, buildWebLinkRow, filterPublicUrl };

export function buildEventEmbed(evt, resolvedImageUrl = null) {
  const attendeesCount = (evt.attendees || []).length;
  const maxSlots = Math.max(1, Number(evt.maxParticipants) || 50);
  const fillPct = Math.round((attendeesCount / maxSlots) * 100);
  const statusTag = evt.status === 'live' ? '[ LIVE SESSION ]' : '[ UPCOMING EVENT ]';

  const fields = [
    { name: '▸ Game / Topic', value: evt.game || 'Community', inline: true },
    { name: '▸ Category', value: evt.category || 'Event', inline: true },
    { name: '▸ Discord Channel', value: evt.channelName || '#events', inline: true },
    { name: '▸ Schedule', value: `\`${String(evt.startsAt || 'TBA')}\``, inline: true },
    { name: '▸ GOD Host', value: `${evt.hostName}\n${formatTierCrest(evt.hostTier, true)}`, inline: true },
    { name: '▸ Roster Slots', value: `${attendeesCount} / ${maxSlots} Citizen\n${buildMeterBar(fillPct, 8)}`, inline: true },
  ];

  if (evt.reward) {
    fields.push({ name: '◆ Reward & Honor', value: `> ${evt.reward}`, inline: false });
  }

  const editedTag = evt.updatedAt ? ' · Diedit' : '';
  return createAmphoreusEmbed({
    section: 'Event Archive',
    color: evt.status === 'live' ? LAUREL : GOLD,
    title: `${statusTag} ${evt.title}`,
    description: evt.description || 'Community gathering in Amphoreus Universe.',
    fields,
    imageUrl: resolvedImageUrl ?? evt.imageUrl,
    footerText: `Event ID: ${evt.id || 'live'}${editedTag} · Klik tombol untuk RSVP`,
    pagePath: 'event',
  });
}

export function buildEventRsvpRow(eventId) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`evt_rsvp:${eventId}`)
      .setLabel('Join / Leave Event')
      .setStyle(ButtonStyle.Primary)
  );
}

export function resolveAnnouncementMentionPayload(rawTarget, guild = null) {
  const target = String(rawTarget ?? '').trim();
  const normalized = target.toLowerCase();
  if (!target || normalized === 'everyone' || normalized === '@everyone') {
    return { content: '@everyone', allowedMentions: { parse: ['everyone'] } };
  }
  if (normalized === 'here' || normalized === '@here') {
    return { content: '@here', allowedMentions: { parse: ['everyone'] } };
  }
  if (normalized === 'none' || normalized === 'off' || normalized === 'silent') {
    return {};
  }
  const roleMatch = target.match(/\d{17,22}/);
  const roleId = roleMatch ? roleMatch[0] : '';
  if (roleId) {
    if (guild && roleId === String(guild.id)) {
      return { content: '@everyone', allowedMentions: { parse: ['everyone'] } };
    }
    return { content: `<@&${roleId}>`, allowedMentions: { roles: [roleId] } };
  }
  return { content: '@everyone', allowedMentions: { parse: ['everyone'] } };
}

export function buildAnnouncementEmbed(ann, resolvedImageUrl = null) {
  const isPinned = ann.priority === 'pinned';
  const catLabel = String(ann.category || 'Announcement').trim();
  const cleanTags = Array.isArray(ann.tags)
    ? ann.tags.map((t) => String(t || '').trim().replace(/^#+/, '')).filter(Boolean)
    : [];
  const tagsLine =
    cleanTags.length > 0 ? `\n\n${cleanTags.map((t) => `\`#${t}\``).join('  ')}` : '';

  const headerEyebrow = isPinned
    ? `PINNED · ${catLabel.toUpperCase()}`
    : `${catLabel.toUpperCase()} · ANNOUNCEMENT`;

  const editedTag = ann.updatedAt ? ' · Diedit' : '';
  const footerLabel = ann.authorName
    ? `${ann.authorName} · Amphoreus Broadsheet${editedTag}`
    : `Amphoreus Broadsheet${editedTag} · Aktif 30 Hari`;

  return createAmphoreusEmbed({
    section: catLabel,
    authorName: headerEyebrow,
    color: isPinned ? TERRACOTTA : GOLD,
    title: String(ann.title || '').trim(),
    description: `${ann.body || ''}${tagsLine}`,
    fields: [],
    imageUrl: resolvedImageUrl ?? ann.imageUrl,
    withLogoThumbnail: false,
    footerText: footerLabel,
    pagePath: 'annocement',
  });
}

const DISCORD_CONTENT_SPEC = {
  ANNOUNCEMENT_CREATED: { kind: 'announcement', collection: 'announcements', channelKind: 'announcements' },
  ANNOUNCEMENT_UPDATED: { kind: 'announcement', collection: 'announcements', channelKind: 'announcements' },
  EVENT_CREATED: { kind: 'event', collection: 'events', channelKind: 'events' },
  EVENT_UPDATED: { kind: 'event', collection: 'events', channelKind: 'events' },
  AGENDA_CREATED: { kind: 'agenda', collection: 'agenda', channelKind: 'agenda' },
  AGENDA_UPDATED: { kind: 'agenda', collection: 'agenda', channelKind: 'agenda' },
  GALLERY_CREATED: { kind: 'gallery', collection: 'gallery', channelKind: 'gallery' },
  GALLERY_UPDATED: { kind: 'gallery', collection: 'gallery', channelKind: 'gallery' },
};

function normalizePublishedTitleKey(rawTitle = '') {
  return String(rawTitle || '')
    .replace(/^\[\s*(?:pinned|live session|upcoming event)\s*\]\s*/i, '')
    .trim()
    .toLowerCase();
}

async function findPublishedDiscordMessage(client, payload, fallbackChannelId) {
  const channelIds = [
    ...new Set(
      [payload?.discordChannelId, fallbackChannelId]
        .map((v) => String(v || '').trim())
        .filter(Boolean)
    ),
  ];
  if (channelIds.length === 0) return null;

  if (payload?.discordMessageId) {
    for (const cid of channelIds) {
      const ch = await client.channels.fetch(cid).catch(() => null);
      if (!ch || !ch.isTextBased()) continue;
      const exact = await ch.messages.fetch(String(payload.discordMessageId)).catch(() => null);
      if (exact && exact.author?.id === client.user?.id) {
        return exact;
      }
    }
  }

  const docId = String(payload?.id || '').trim();
  const titleKeys = new Set(
    [normalizePublishedTitleKey(payload?.previousTitle), normalizePublishedTitleKey(payload?.title)].filter(
      Boolean
    )
  );
  if (!docId && titleKeys.size === 0) return null;

  for (const cid of channelIds) {
    const ch = await client.channels.fetch(cid).catch(() => null);
    if (!ch || !ch.isTextBased()) continue;

    const [recent, pinned] = await Promise.all([
      ch.messages.fetch({ limit: 100 }).catch(() => null),
      ch.messages.fetchPinned().catch(() => null),
    ]);
    const candidates = new Map();
    for (const msg of pinned?.values?.() || []) candidates.set(msg.id, msg);
    for (const msg of recent?.values?.() || []) candidates.set(msg.id, msg);

    const sorted = [...candidates.values()].sort(
      (a, b) => (b.createdTimestamp || 0) - (a.createdTimestamp || 0)
    );
    const matched = sorted.find(
      (msg) =>
        msg.author?.id === client.user?.id &&
        Array.isArray(msg.embeds) &&
        msg.embeds.some((emb) => {
          const footerText = String(emb?.footer?.text || '');
          if (docId && footerText.includes(docId)) return true;
          const k = normalizePublishedTitleKey(emb?.title);
          return Boolean(k && titleKeys.has(k));
        })
    );
    if (matched) return matched;
  }

  return null;
}

export function buildAgendaEmbed(slot, resolvedImageUrl = null) {
  const editedTag = slot.updatedAt ? ' · Diedit' : '';
  return createAmphoreusEmbed({
    section: 'Community Agenda',
    color: LAUREL,
    title: slot.title,
    description: slot.description || 'Scheduled Amphoreus community session.',
    fields: [
      { name: '▸ Schedule', value: `**${slot.dayLabel}** · \`${slot.dateISO}\` (\`${slot.timeRange}\`)`, inline: false },
      { name: '▸ Voice / Channel', value: slot.channelName || '#agora-voice', inline: true },
      { name: '▸ Category', value: slot.category || 'Session', inline: true },
      { name: '▸ Steward', value: `**${slot.hostName}**\n${formatTierCrest(slot.hostTier, true)}`, inline: true },
    ],
    imageUrl: resolvedImageUrl ?? slot.imageUrl,
    footerText: `Amphoreus Weekly Timetable${editedTag}`,
    pagePath: 'agenda',
  });
}

export function buildGalleryEmbed(plate, resolvedImageUrl = null) {
  const editedTag = plate.updatedAt ? ' · Diedit' : '';
  return createAmphoreusEmbed({
    section: 'Painted Vault',
    color: GOLD,
    title: plate.title,
    description: plate.caption ? `> ${plate.caption}` : 'Curated visual work in the Amphoreus Painted Vault.',
    fields: [
      { name: '▸ Category', value: `**${plate.category || 'Fanart'}**`, inline: true },
      {
        name: '▸ Creator',
        value: `**${plate.artistName}** (${plate.artistHandle || ''})\n${formatTierCrest(plate.artistTier, false)}`,
        inline: true,
      },
    ],
    imageUrl: resolvedImageUrl ?? plate.imageUrl,
    footerText: `Amphoreus Galery Exhibition${editedTag}`,
    pagePath: 'galery',
  });
}

function buildWelcomeEmbed({
  mention,
  discordId = '',
  member = null,
  guild = null,
  channel = null,
  botConfig = null,
  username,
  avatar,
  serverName,
  memberCount,
  isBot,
  botMode,
  template,
}) {
  const accountType = isBot ? 'BOT ACCOUNT' : 'HUMAN CITIZEN';
  const desc = renderDiscordTemplate(template, {
    guild,
    member,
    user: member?.user || null,
    channel,
    targetChannel: channel,
    botConfig,
    discordId,
    username: member?.user?.username || username,
    displayName: username,
    extraVars: {
      user: mention,
      username,
      server: serverName,
      memberCount,
      accountType,
    },
  });

  const fields =
    botMode === 'detect_and_tag'
      ? [
          { name: '▸ Identity Scan', value: `\`${accountType}\``, inline: true },
          { name: '▸ Citizen Number', value: `\`#${memberCount}\``, inline: true },
          { name: '▸ Guild Gate', value: isBot ? 'Automated Unit' : 'Jalankan `/guild register`', inline: true },
        ]
      : [];

  return createAmphoreusEmbed({
    section: 'Arrival Sanctum',
    color: isBot ? SAPPHIRE : LAUREL,
    title: isBot ? `Automated Unit Registered · ${username}` : `Selamat Datang di ${serverName}`,
    description: desc,
    fields,
    thumbnailUrl: avatar,
    footerText: 'Amphoreus Arrival Gate · Discord Sanctuary',
    pagePath: '',
  });
}

function buildGreetingMessagePayload({
  mention,
  discordId = '',
  member = null,
  guild = null,
  channel = null,
  botConfig = null,
  username,
  avatar,
  serverName,
  memberCount,
  isBot,
  botMode,
  asEmbed = false,
  template,
}) {
  const accountType = isBot ? 'BOT ACCOUNT' : 'HUMAN CITIZEN';
  const safeTemplate =
    template ||
    'Halo {user}, selamat datang di {server}! Kamu adalah member ke-{humanCount}, yuk kenalan dan ngobrol bareng member lain di {channel}!';

  const rendered = renderDiscordTemplate(safeTemplate, {
    guild,
    member,
    user: member?.user || null,
    channel,
    targetChannel: channel,
    botConfig,
    discordId,
    username: member?.user?.username || username,
    displayName: username,
    extraVars: {
      user: mention,
      username,
      server: serverName,
      memberCount,
      accountType,
    },
  });

  if (asEmbed) {
    const fields =
      botMode === 'detect_and_tag'
        ? [{ name: '▸ Status Akun', value: `\`${accountType}\``, inline: true }]
        : [];
    const embed = createAmphoreusEmbed({
      section: 'Bot Sapaan',
      color: isBot ? SAPPHIRE : LAUREL,
      title: `Sapaan Member Baru · ${username}`,
      description: rendered || `Halo ${mention}, selamat bergabung di **${serverName}**!`,
      fields,
      thumbnailUrl: avatar,
      footerText: 'Amphoreus Community Greeting',
      pagePath: '',
    });
    return {
      ...(discordId && /^\d{17,22}$/.test(String(discordId)) ? { content: `<@${discordId}>` } : {}),
      embeds: [embed],
    };
  }

  return {
    content: (rendered || `Halo ${mention}, selamat datang di **${serverName}**!`).slice(0, 2000),
  };
}

function buildGoodbyeEmbed({
  discordId = '',
  member = null,
  guild = null,
  channel = null,
  botConfig = null,
  username,
  avatar,
  serverName,
  memberCount,
  isBot,
  botMode,
  template,
}) {
  const accountType = isBot ? 'BOT ACCOUNT' : 'HUMAN CITIZEN';
  const desc = renderDiscordTemplate(template, {
    guild,
    member,
    user: member?.user || null,
    channel,
    targetChannel: channel,
    botConfig,
    discordId,
    username: member?.user?.username || username,
    displayName: username,
    extraVars: {
      username,
      user: discordId ? `<@${discordId}>` : `**${username}**`,
      server: serverName,
      memberCount,
      accountType,
    },
  });

  const fields =
    botMode === 'detect_and_tag'
      ? [
          { name: '▸ Account Classification', value: `\`${accountType}\``, inline: true },
          { name: '▸ Remaining Citizens', value: `\`${memberCount}\``, inline: true },
        ]
      : [];

  return createAmphoreusEmbed({
    section: 'Departure Chronicle',
    color: TERRACOTTA,
    title: `Keberangkatan dari ${serverName}`,
    description: desc,
    fields,
    thumbnailUrl: avatar,
    footerText: 'Amphoreus Departure Ledger',
    pagePath: null,
  });
}

function buildBoostEmbed({
  mention,
  discordId = '',
  member = null,
  guild = null,
  channel = null,
  botConfig = null,
  username,
  avatar,
  serverName,
  boostCount,
  boostTier,
  roleOrder,
  bonusXp,
  tagGodStaff,
  template,
}) {
  const isGod = GOD_TIERS.includes(roleOrder);
  const roleLabel = tagGodStaff && isGod ? `GOD Staff (${roleOrder})` : 'Citizen Booster';
  const desc = renderDiscordTemplate(template, {
    guild,
    member,
    user: member?.user || null,
    channel,
    targetChannel: channel,
    botConfig,
    discordId,
    username: member?.user?.username || username,
    displayName: username,
    extraVars: {
      user: mention,
      username,
      server: serverName,
      boostCount,
      boostTier,
      roleOrder: roleLabel,
      tier: roleOrder,
      bonusXp: Number(bonusXp || 0).toLocaleString(),
    },
  });

  const fields = [
    { name: '▸ Booster Order', value: tagGodStaff && isGod ? formatTierCrest(roleOrder, true) : roleLabel, inline: true },
    { name: '▸ Server Boost Tier', value: `**Level ${boostTier}** · \`${boostCount} Boosts\``, inline: true },
  ];
  if (bonusXp > 0) {
    fields.push({ name: '◆ Bonus Granted', value: `\`+${bonusXp.toLocaleString()} XP\``, inline: true });
  }

  return createAmphoreusEmbed({
    section: 'Sanctum Boost',
    color: BOOST_PINK,
    title: tagGodStaff && isGod ? `GOD Sovereign Boost · ${username}` : `Sanctum Boost · ${username}`,
    description: desc,
    fields,
    thumbnailUrl: avatar,
    footerText: 'Amphoreus Boost Celebration',
    pagePath: 'leaderboard',
  });
}

function buildChatDmNotificationEmbed({
  guild = null,
  botConfig = null,
  receiverId = '',
  receiverName,
  senderId,
  senderName,
  senderUsername,
  senderAvatar,
  senderTier,
  serverName,
  previewText,
  includePreview,
  template,
  isTest = false,
}) {
  const safeSender = senderName || senderUsername || 'Warga Amphoreus';
  const safeReceiver = receiverName || 'Citizen';
  const cleanPreview = String(previewText || '').trim();
  const baseLine = renderDiscordTemplate(
    template || 'Halo {receiver}, Anda menerima pesan baru di Website Live Chat dari {sender}.',
    {
      guild,
      channel: { id: '', name: 'website-live-chat', topic: 'Website Realtime Direct Message', categoryName: 'Direct Message' },
      botConfig,
      discordId: receiverId,
      username: safeReceiver,
      displayName: safeReceiver,
      extraVars: {
        receiver: safeReceiver,
        receiverHandle: safeReceiver,
        sender: safeSender,
        senderTag: senderUsername ? `@${senderUsername}` : safeSender,
        senderTier: senderTier || 'Mortal',
        server: serverName || 'Amphoreus Universe',
        preview: includePreview && cleanPreview ? cleanPreview : '(isi pesan disembunyikan)',
      },
    }
  );

  const excerptBlock =
    includePreview && cleanPreview
      ? `\n\n> ${cleanPreview.replace(/\n+/g, '\n> ').slice(0, 240)}`
      : '\n\n> *Cuplikan isi pesan disembunyikan oleh pengaturan privasi bot. Buka website untuk membaca.*';

  const embed = createAmphoreusEmbed({
    section: isTest ? 'Website Live Chat (Simulasi)' : 'Website Live Chat',
    color: SAPPHIRE,
    title: `Pesan Live Chat Baru · ${safeSender}`,
    description: `${baseLine}${excerptBlock}`,
    fields: [
      {
        name: '▸ Pengirim',
        value: `**${safeSender}**${senderUsername ? ` (\`@${senderUsername}\`)` : ''}\n${formatTierCrest(senderTier || 'Mortal', false)}`,
        inline: true,
      },
      {
        name: '▸ Jalur Pesan',
        value: 'Website Realtime DM\nKlik tombol di bawah untuk membalas',
        inline: true,
      },
    ],
    thumbnailUrl: senderAvatar || null,
    withLogoThumbnail: !senderAvatar,
    footerText: isTest ? 'Simulasi Notifikasi DM · Setting Bot' : 'Amphoreus Website Live Chat · Notifikasi DM',
    pagePath: senderId ? `chat/${senderId}` : 'chat',
  });

  const actionLinks = [
    { label: 'Balas di Live Chat', pagePath: senderId ? `chat/${senderId}` : 'chat' },
    ...(senderId ? [{ label: 'Profil Pengirim', pagePath: `profile/${senderId}` }] : []),
  ];
  const row = buildWebLinkRow(actionLinks);

  return { embed, row };
}

export async function publishBotLog(client, title, description) {
  try {
    const logChannelId = getChannelId('botLogs');
    if (!logChannelId) return;
    const ch = await client.channels.fetch(logChannelId).catch(() => null);
    if (!ch || !ch.isTextBased()) return;
    const embed = createAmphoreusEmbed({
      section: 'Audit Ledger',
      color: GOLD,
      title,
      description,
      footerText: 'Amphoreus Automated Audit Trail',
      pagePath: 'admin',
    });
    await ch.send({ embeds: [embed] });
  } catch {
    // Non-blocking audit log
  }
}

export async function publishStatusHeartbeat(client) {
  try {
    const cfg = getBotConfig();
    const guild = getActiveGuild(client);
    let memberCount = 0;
    let humanCount = 0;
    let botCount = 0;
    let memberSplitExact = false;
    let onlineCount = 0;
    let activeBotCount = null;
    let presenceIntentActive = false;
    let voiceActiveCount = 0;

    if (client.user?.id) {
      knownBotIds.add(client.user.id);
    }
    for (const botId of getKnownBotIds()) {
      knownBotIds.add(botId);
    }

    if (guild) {
      const now = Date.now();
      if (cachedGuildCounts.guildId !== guild.id || now - cachedGuildCounts.fetchedAt >= 30_000) {
        try {
          const restGuild = await client.rest.get(`/guilds/${guild.id}?with_counts=true`);
          cachedGuildCounts = {
            guildId: guild.id,
            fetchedAt: now,
            memberCount: Number(restGuild?.approximate_member_count) || guild.memberCount || 0,
            approxPresenceCount: Number(restGuild?.approximate_presence_count) || 0,
          };
        } catch {
          cachedGuildCounts = {
            guildId: guild.id,
            fetchedAt: cachedGuildCounts.guildId === guild.id ? cachedGuildCounts.fetchedAt : 0,
            memberCount: guild.memberCount || 0,
            approxPresenceCount: cachedGuildCounts.guildId === guild.id ? cachedGuildCounts.approxPresenceCount : 0,
          };
        }
      }

      memberCount = Number(guild.memberCount) || cachedGuildCounts.memberCount || 0;
      for (const [, m] of guild.members.cache) {
        if (m.user?.bot) knownBotIds.add(m.id);
      }
      for (const [uid, vs] of guild.voiceStates.cache) {
        if (vs.member?.user?.bot) knownBotIds.add(uid);
      }
      // Every integrated Discord bot owns a dedicated managed role carrying tags.botId
      for (const [, role] of guild.roles.cache) {
        if (role.managed && role.tags?.botId) {
          knownBotIds.add(role.tags.botId);
        }
      }

      const isFullCache = guild.members.cache.size >= Math.max(1, memberCount - 2);
      if (isFullCache) {
        botCount = guild.members.cache.filter((m) => Boolean(m.user?.bot)).size;
        humanCount = Math.max(0, memberCount - botCount);
        memberSplitExact = true;
      } else {
        botCount = Math.min(memberCount, Math.max(1, knownBotIds.size));
        humanCount = Math.max(0, memberCount - botCount);
        memberSplitExact = knownBotIds.size > 1;
      }

      const activeRecentIds = getRecentlyActiveMemberIds();
      const onlineUserIds = new Set();
      const onlineBotIds = new Set();
      const hasPresenceIntent = Boolean(
        client?.options?.intents?.has?.(GatewayIntentBits.GuildPresences)
      );
      const hasPresenceData =
        hasPresenceIntent &&
        (guild.members.cache.some((m) => Boolean(m.presence)) || guild.presences.cache.size > 0);
      presenceIntentActive = hasPresenceData;

      for (const [, m] of guild.members.cache) {
        const presenceStatus = m.presence?.status || guild.presences.cache.get(m.id)?.status;
        if (m.user?.bot || knownBotIds.has(m.id)) {
          if (hasPresenceData && ONLINE_STATUSES.has(presenceStatus)) {
            onlineBotIds.add(m.id);
          }
          continue;
        }
        const inVoice = Boolean(guild.voiceStates.cache.get(m.id)?.channelId);
        const hasOnlinePresence = ONLINE_STATUSES.has(presenceStatus);
        const recentlyActive = !hasPresenceData && activeRecentIds.has(m.id);

        if (hasOnlinePresence || inVoice || recentlyActive) {
          onlineUserIds.add(m.id);
        }
      }

      for (const [uid, vs] of guild.voiceStates.cache) {
        if (vs.channelId && !vs.member?.user?.bot && !knownBotIds.has(uid)) {
          onlineUserIds.add(uid);
        }
      }

      if (hasPresenceData) {
        onlineCount = onlineUserIds.size;
        activeBotCount = onlineBotIds.size;
      } else {
        for (const uid of activeRecentIds) {
          if (!knownBotIds.has(uid)) {
            onlineUserIds.add(uid);
          }
        }
        // Subtract discovered server bots from Discord's approximate presence total so bots never count as online users
        const estimatedOnlineBots = Math.min(cachedGuildCounts.approxPresenceCount, knownBotIds.size);
        const restNonBotOnline = Math.max(0, cachedGuildCounts.approxPresenceCount - estimatedOnlineBots);
        onlineCount = Math.max(restNonBotOnline, onlineUserIds.size);
      }

      voiceActiveCount = guild.voiceStates.cache.filter((vs) => {
        if (!vs.channelId || vs.member?.user?.bot || knownBotIds.has(vs.id)) return false;
        const vc = vs.channel || guild.channels.cache.get(vs.channelId);
        return isChannelAllowedForActivity(vc, 'voice');
      }).size;
    }

    if (guild) {
      setLiveGuildMetrics({
        guildId: guild.id,
        memberCount,
        humanCount,
        botCount,
        onlineCount,
      });
    }

    const nextPingMs = Math.max(1, Math.round(client.ws.ping));
    const statusSig = [
      Boolean(cfg.connected),
      guild?.id || cfg.activeGuildId || '',
      guild?.name || cfg.activeGuildName || 'Amphoreus Universe',
      memberCount,
      humanCount,
      botCount,
      activeBotCount,
      presenceIntentActive,
      memberSplitExact,
      onlineCount,
      voiceActiveCount,
    ].join('|');

    const nowHeartbeatMs = Date.now();
    const pingShifted = Math.abs(nextPingMs - lastHeartbeatWrite.pingMs) >= 15;
    const heartbeatStale = nowHeartbeatMs - lastHeartbeatWrite.writtenAt >= HEARTBEAT_KEEPALIVE_MS;

    if (statusSig !== lastHeartbeatWrite.sig || pingShifted || heartbeatStale) {
      await db
        .collection('system')
        .doc('botStatus')
        .set(
          {
            online: Boolean(cfg.connected),
            botTag: client.user?.tag || 'Amphoreus Oracle',
            guildId: guild?.id || cfg.activeGuildId || '',
            guildName: guild?.name || cfg.activeGuildName || 'Amphoreus Universe',
            memberCount,
            humanCount,
            botCount,
            activeBotCount,
            presenceIntentActive,
            memberSplitExact,
            onlineCount,
            godOnlineCount: FieldValue.delete(),
            voiceActiveCount,
            pingMs: nextPingMs,
            lastHeartbeat: new Date().toISOString(),
            version: '2.5.0',
            _serverSyncedAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
      lastHeartbeatWrite = { sig: statusSig, pingMs: nextPingMs, writtenAt: nowHeartbeatMs };
    }

    if (guild && cfg.connected) {
      await syncLiveVoiceSnapshot(guild);
    }
  } catch (err) {
    console.error('[WebsiteBridge] Heartbeat error:', err.message);
  }
}

export function startWebsiteBridge(client) {
  publishStatusHeartbeat(client);
  const heartbeatInterval = setInterval(() => publishStatusHeartbeat(client), HEARTBEAT_INTERVAL_MS);

  // 1) Welcome Chat + Bot Detection + Auto-Role on Join
  const onMemberJoin = async (member) => {
    try {
      const cfg = getBotConfig();
      if (!cfg.connected || !isGuildAuthorized(member.guild.id)) return;

      const isBot = Boolean(member.user?.bot);
      if (isBot) knownBotIds.add(member.id);

      const joinName = member.displayName || member.user?.globalName || member.user?.username || 'Newcomer';
      const joinAvatar =
        typeof member.displayAvatarURL === 'function'
          ? member.displayAvatarURL({ size: 128, extension: 'png' })
          : typeof member.user?.displayAvatarURL === 'function'
            ? member.user.displayAvatarURL({ size: 128, extension: 'png' })
            : '';

      trackLifecycleMetric({
        field: 'joins',
        type: 'join',
        actor: joinName,
        tier: isBot ? 'Bot' : 'Mortal',
        detail: `${isBot ? 'Bot integration' : 'Member baru'} bergabung ke server`,
        metric: '+Join',
        immediate: true,
        memberFlow: {
          type: 'join',
          discordId: member.id,
          username: member.user?.username || joinName,
          displayName: joinName,
          avatar: joinAvatar,
          isBot,
          memberCountAfter: Number(member.guild?.memberCount) || 0,
        },
      });
      lastHeartbeatWrite.writtenAt = 0;
      publishStatusHeartbeat(client).catch(() => {});

      // Auto-role for human newcomers (never auto-assign member role to bots)
      if (!isBot) {
        if (cfg.autoRoleMemberId) {
          await member.roles.add(cfg.autoRoleMemberId).catch(() => {});
        }
        const { registered, adventurer } = await ensureUserGuildRegistered(member.id).catch(() => ({
          registered: false,
          adventurer: null,
        }));
        if (registered && adventurer?.guildRank) {
          await syncMemberRankRole(client, {
            discordId: member.id,
            member,
            guild: member.guild,
            rankId: adventurer.guildRank,
            reason: 'Rejoin Adventurer Rank Restore',
          }).catch(() => {});
        }
      }

      // 1A) Formal Welcome Chat
      if (cfg.welcomeMessageEnabled) {
        const botMode = cfg.welcomeBotMode || 'detect_and_tag';
        if (botMode !== 'ignore_bots' || !isBot) {
          const welcomeChannelId = getChannelId('welcome');
          if (welcomeChannelId) {
            const ch = await client.channels.fetch(welcomeChannelId).catch(() => null);
            if (ch && ch.isTextBased()) {
              const embed = buildWelcomeEmbed({
                mention: `<@${member.id}>`,
                discordId: member.id,
                member,
                guild: member.guild,
                channel: ch,
                botConfig: cfg,
                username: member.displayName || member.user.username,
                avatar: member.displayAvatarURL({ size: 256, extension: 'png' }),
                serverName: member.guild.name,
                memberCount: member.guild.memberCount,
                isBot,
                botMode,
                template:
                  cfg.welcomeMessageTemplate ||
                  'Selamat datang {user} di {server}! Kamu adalah Member ke-{memberCount}. Tipe akun: {accountType}.',
              });

              await ch.send({ embeds: [embed] });
            }
          }
        }
      }

      // 1B) Bot Sapaan Member Baru (terpisah dari Welcome Chat, channel & teks dapat diatur sendiri)
      if (cfg.greetingMessageEnabled !== false) {
        try {
          const greetBotMode = cfg.greetingBotMode || 'ignore_bots';
          if (greetBotMode !== 'ignore_bots' || !isBot) {
            const greetingChannelId = getChannelId('greeting');
            if (greetingChannelId) {
              const greetCh = await client.channels.fetch(greetingChannelId).catch(() => null);
              if (greetCh && greetCh.isTextBased()) {
                const msgPayload = buildGreetingMessagePayload({
                  mention: `<@${member.id}>`,
                  discordId: member.id,
                  member,
                  guild: member.guild,
                  channel: greetCh,
                  botConfig: cfg,
                  username: member.displayName || member.user.username,
                  avatar: member.displayAvatarURL({ size: 256, extension: 'png' }),
                  serverName: member.guild.name,
                  memberCount: member.guild.memberCount,
                  isBot,
                  botMode: greetBotMode,
                  asEmbed: Boolean(cfg.greetingAsEmbed),
                  template: cfg.greetingMessageTemplate,
                });

                await greetCh.send(msgPayload);
              }
            }
          }
        } catch (greetErr) {
          console.error('[WebsiteBridge] greeting error:', greetErr.message);
        }
      }
    } catch (err) {
      console.error('[WebsiteBridge] welcome error:', err.message);
    }
  };

  // 2) Goodbye Chat + Bot Detection on Leave
  const onMemberLeave = async (member) => {
    try {
      const cfg = getBotConfig();
      if (!cfg.connected || !isGuildAuthorized(member.guild?.id)) return;

      const isBot = Boolean(member.user?.bot);
      if (isBot) knownBotIds.add(member.id);
      const leaveName = member.displayName || member.user?.globalName || member.user?.username || `Member ${String(member.id || '').slice(-4)}`;
      const leaveAvatar =
        typeof member.displayAvatarURL === 'function'
          ? member.displayAvatarURL({ size: 128, extension: 'png' })
          : typeof member.user?.displayAvatarURL === 'function'
            ? member.user.displayAvatarURL({ size: 128, extension: 'png' })
            : '';

      trackLifecycleMetric({
        field: 'leaves',
        type: 'leave',
        actor: leaveName,
        tier: isBot ? 'Bot' : 'Mortal',
        detail: `${isBot ? 'Bot integration' : 'Member'} keluar dari server`,
        metric: '-Leave',
        immediate: true,
        memberFlow: {
          type: 'leave',
          discordId: member.id,
          username: member.user?.username || leaveName,
          displayName: leaveName,
          avatar: leaveAvatar,
          isBot,
          memberCountAfter: Number(member.guild?.memberCount) || 0,
        },
      });
      lastHeartbeatWrite.writtenAt = 0;
      publishStatusHeartbeat(client).catch(() => {});

      if (!cfg.goodbyeMessageEnabled) return;
      const botMode = cfg.goodbyeBotMode || 'ignore_bots';
      if (botMode === 'ignore_bots' && isBot) return;

      const goodbyeChannelId = getChannelId('goodbye');
      if (!goodbyeChannelId) return;
      const ch = await client.channels.fetch(goodbyeChannelId).catch(() => null);
      if (!ch || !ch.isTextBased()) return;

      const embed = buildGoodbyeEmbed({
        discordId: member.id,
        member,
        guild: member.guild,
        channel: ch,
        botConfig: cfg,
        username: member.displayName || member.user?.username || 'Member',
        avatar: member.displayAvatarURL({ size: 256, extension: 'png' }),
        serverName: member.guild.name,
        memberCount: member.guild.memberCount,
        isBot,
        botMode,
        template:
          cfg.goodbyeMessageTemplate ||
          '{username} ({accountType}) has departed from {server}. Remaining citizens: {memberCount}.',
      });

      await ch.send({ embeds: [embed] });
    } catch (err) {
      console.error('[WebsiteBridge] goodbye error:', err.message);
    }
  };

  // 3) Server Boost Highlight Chat (Member & GOD Staff Boost Detection)
  const onMemberUpdate = async (oldMember, newMember) => {
    try {
      const startedBoosting = !oldMember.premiumSince && Boolean(newMember.premiumSince);
      if (!startedBoosting) return;

      const cfg = getBotConfig();
      if (!cfg.connected || !cfg.boostHighlightEnabled || !isGuildAuthorized(newMember.guild.id)) return;

      const roleOrder = resolveGodTierFromMember(newMember, cfg.roles);
      const bonusXp = Math.max(0, Number(cfg.boostBonusXp) || 0);
      trackLifecycleMetric({
        field: 'boosts',
        type: 'boost',
        actor: newMember.displayName || newMember.user?.username || 'Booster',
        tier: roleOrder,
        detail: `Server Boost Tier ${newMember.guild.premiumTier || 1}`,
        metric: bonusXp > 0 ? `+${bonusXp} XP` : 'Boost',
        xpGain: bonusXp,
      });

      if (bonusXp > 0) {
        const lbRef = db.collection('leaderboard').doc(newMember.id);
        let boostOldLevel = 1;
        let boostNextLevel = 1;
        let boostNextXp = 0;
        await db.runTransaction(async (tx) => {
          const snap = await tx.get(lbRef);
          const cur = snap.exists ? snap.data() : {};
          const curChat = cur.chatXp ?? Math.round((cur.xp || 0) * 0.56);
          const curVoice = cur.voiceXp ?? Math.max(0, (cur.xp || 0) - curChat);
          const curTotal = cur.xp ?? curChat + curVoice;
          boostOldLevel = cur.level || computeLevelFromXp(curTotal);
          const nextChat = curChat + Math.round(bonusXp / 2);
          const nextVoice = curVoice + (bonusXp - Math.round(bonusXp / 2));
          boostNextXp = nextChat + nextVoice;
          boostNextLevel = computeLevelFromXp(boostNextXp);
          tx.set(
            lbRef,
            {
              discordId: newMember.id,
              username: newMember.user.username,
              displayName: newMember.displayName || newMember.user.username,
              avatar: newMember.displayAvatarURL({ size: 256, extension: 'png' }),
              tier: roleOrder,
              chatXp: nextChat,
              voiceXp: nextVoice,
              xp: boostNextXp,
              level: boostNextLevel,
              updatedAt: new Date().toISOString(),
              _serverSyncedAt: FieldValue.serverTimestamp(),
            },
            { merge: true }
          );
        });
        if (boostNextLevel > boostOldLevel) {
          notifyLevelUp(client, {
            member: newMember,
            discordId: newMember.id,
            username: newMember.user.username,
            displayName: newMember.displayName || newMember.user.username,
            avatar: newMember.displayAvatarURL({ size: 256, extension: 'png' }),
            oldLevel: boostOldLevel,
            newLevel: boostNextLevel,
            totalXp: boostNextXp,
            source: 'Server Boost Bonus XP',
          }).catch(() => {});
        }
      }

      const boostChannelId = getChannelId('boostHighlight');
      if (!boostChannelId) return;
      const ch = await client.channels.fetch(boostChannelId).catch(() => null);
      if (!ch || !ch.isTextBased()) return;

      const embed = buildBoostEmbed({
        mention: `<@${newMember.id}>`,
        discordId: newMember.id,
        member: newMember,
        guild: newMember.guild,
        channel: ch,
        botConfig: cfg,
        username: newMember.displayName || newMember.user.username,
        avatar: newMember.displayAvatarURL({ size: 256, extension: 'png' }),
        serverName: newMember.guild.name,
        boostCount: newMember.guild.premiumSubscriptionCount || 1,
        boostTier: newMember.guild.premiumTier || 1,
        roleOrder,
        bonusXp,
        tagGodStaff: Boolean(cfg.boostTagGodStaff),
        template:
          cfg.boostMessageTemplate ||
          '{user} ({roleOrder}) just boosted {server}! Server Boost Level {boostTier} ({boostCount} total boosts).',
      });

      await ch.send({ embeds: [embed] });
    } catch (err) {
      console.error('[WebsiteBridge] boostHighlight error:', err.message);
    }
  };

  client.on('guildMemberAdd', onMemberJoin);
  client.on('guildMemberRemove', onMemberLeave);
  client.on('guildMemberUpdate', onMemberUpdate);

  let presenceDebounce = null;
  const onPresenceRefresh = () => {
    if (presenceDebounce) return;
    presenceDebounce = setTimeout(() => {
      presenceDebounce = null;
      publishStatusHeartbeat(client);
    }, 15_000);
  };
  client.on('presenceUpdate', onPresenceRefresh);

  // 4) Listen to Website Admin Dashboard `botOutbox` for dispatches, remote control & test embeds
  const unsubOutbox = db
    .collection('botOutbox')
    .where('status', '==', 'pending')
    .onSnapshot(
      async (snapshot) => {
        for (const change of snapshot.docChanges()) {
          if (change.type !== 'added') continue;
          const docData = change.doc.data();
          const { type, payload } = docData;
          const cfg = getBotConfig();

          try {
            if (type === 'SYNC_MEMBER_PROFILE') {
              await syncMemberByDiscordId(client, payload?.discordId);
              await change.doc.ref.delete().catch(() =>
                change.doc.ref.update({ status: 'dispatched', dispatchedAt: new Date().toISOString() })
              );
              continue;
            }

            if (type === 'SYNC_EMOJIS') {
              const metaRes = await syncGuildChannelsAndRoles(client, null, {
                forceFetch: true,
                ignoreAuth: true,
              });
              await publishBotLog(
                client,
                'Server Emojis Synced',
                `Triggered by **${payload?.requestedBy || 'Admin'}**. Synced ${metaRes?.emojisCount || 0} custom server & application emojis.`
              );
              await change.doc.ref.update({ status: 'dispatched', dispatchedAt: new Date().toISOString() });
              continue;
            }

            if (type === 'SYNC_GUILD') {
              const res = await syncGuildProfiles(client);
              resolveBotError({ module: 'ProfileSync' });
              const rankRes = await syncAllAdventurerRankRoles(client).catch(() => ({ updated: 0 }));
              await publishStatusHeartbeat(client);
              await publishBotLog(
                client,
                'Website Admin Synced Guild',
                `Triggered by **${payload?.requestedBy || 'Admin'}**. Synced ${res.syncedMembers} members, ${res.syncedGods} GODs, and ${rankRes.updated || 0} rank roles.`
              );
              await change.doc.ref.update({ status: 'dispatched', dispatchedAt: new Date().toISOString() });
              continue;
            }

            if (type === 'SYNC_RANK_ROLE') {
              const syncRes = await syncMemberRankRole(client, {
                discordId: payload?.discordId || '',
                rankId: payload?.rankId || 'F',
                reason: payload?.reason || 'Website Rank Sync',
              });
              await change.doc.ref.delete().catch(() =>
                change.doc.ref.update({
                  status: syncRes.ok ? 'dispatched' : 'skipped',
                  dispatchedAt: new Date().toISOString(),
                })
              );
              continue;
            }

            if (type === 'SYNC_ALL_RANK_ROLES') {
              const rankRes = await syncAllAdventurerRankRoles(client);
              await publishBotLog(
                client,
                'Bulk Rank Role Sync Completed',
                `Triggered by **${payload?.requestedBy || 'Admin'}**. Checked **${rankRes.total}** adventurers: **${rankRes.updated}** updated, **${rankRes.skipped}** already synced/unconfigured, **${rankRes.failed}** failed.`
              );
              await change.doc.ref.update({ status: 'dispatched', dispatchedAt: new Date().toISOString() });
              continue;
            }

            if (type === 'DEPLOY_GUILD_REGISTER_MESSAGE') {
              const deployRes = await deployGuildRegistrationMessage(client, {
                channelId: payload?.channelId || '',
                title: payload?.title || '',
                description: payload?.description || '',
                emoji: payload?.emoji || '',
                requestedBy: payload?.requestedBy || 'Admin',
              });
              if (deployRes.ok) {
                await publishBotLog(
                  client,
                  'Reaction Guild Registration Message Deployed',
                  `Triggered by **${payload?.requestedBy || 'Admin'}** in <#${deployRes.channelId}> (Message ID: \`${deployRes.messageId}\`).`
                );
                await change.doc.ref.update({ status: 'dispatched', dispatchedAt: new Date().toISOString() });
              } else {
                await change.doc.ref.update({
                  status: 'failed',
                  error: deployRes.error || 'Deploy message failed',
                  dispatchedAt: new Date().toISOString(),
                });
              }
              continue;
            }

            if (type === 'CONNECT_GUILD') {
              const res = await syncGuildProfiles(client);
              resolveBotError({ module: 'ProfileSync' });
              await updateBotConfig({ connected: true });
              await publishStatusHeartbeat(client);
              await publishBotLog(
                client,
                'Bot Connected from Admin Dashboard',
                `Triggered by **${payload?.requestedBy || 'Admin'}**. Synced ${res.syncedMembers} members.`
              );
              await change.doc.ref.update({ status: 'dispatched', dispatchedAt: new Date().toISOString() });
              continue;
            }

            if (type === 'DISCONNECT_GUILD') {
              await updateBotConfig({ connected: false });
              await publishStatusHeartbeat(client);
              await publishBotLog(
                client,
                'Bot Disconnected from Admin Dashboard',
                `Triggered by **${payload?.requestedBy || 'Admin'}**.`
              );
              await change.doc.ref.update({ status: 'dispatched', dispatchedAt: new Date().toISOString() });
              continue;
            }

            if (type === 'REGISTER_STAFF_EMOJI') {
              const activeGuild = getActiveGuild(client);
              const rawName = String(payload?.name || '')
                .trim()
                .replace(/[^a-zA-Z0-9_]/g, '_')
                .replace(/^_+|_+$/g, '')
                .slice(0, 32);
              const safeName = rawName.length >= 2 ? rawName : `staff_${Date.now().toString(36).slice(-4)}`;
              const imageInput = String(payload?.imageDataUrl || payload?.imageUrl || '').trim();
              if (!imageInput) {
                await change.doc.ref.update({
                  status: 'failed',
                  error: 'Gambar emoji kosong.',
                  dispatchedAt: new Date().toISOString(),
                });
                continue;
              }

              let createdEmoji = null;
              let sourceKind = 'staff';
              if (client.application?.emojis?.create) {
                createdEmoji = await client.application.emojis
                  .create({ attachment: imageInput, name: safeName })
                  .catch(() => null);
              }
              if (!createdEmoji && activeGuild?.emojis?.create) {
                createdEmoji = await activeGuild.emojis
                  .create({ attachment: imageInput, name: safeName })
                  .catch(() => null);
                if (createdEmoji) sourceKind = 'discord';
              }

              if (!createdEmoji?.id) {
                await change.doc.ref.update({
                  status: 'failed',
                  error: 'Gagal mendaftarkan gambar menjadi emoji Discord (pastikan ukuran <= 256 KB & format PNG/JPG/GIF/WEBP).',
                  dispatchedAt: new Date().toISOString(),
                });
                continue;
              }

              const animated = Boolean(createdEmoji.animated);
              const mention = animated
                ? `<a:${createdEmoji.name}:${createdEmoji.id}>`
                : `<:${createdEmoji.name}:${createdEmoji.id}>`;
              const url =
                typeof createdEmoji.imageURL === 'function'
                  ? createdEmoji.imageURL({ extension: animated ? 'gif' : 'png', size: 128 })
                  : `https://cdn.discordapp.com/emojis/${createdEmoji.id}.${animated ? 'gif' : 'png'}?size=128`;

              const entry = {
                id: String(createdEmoji.id),
                name: String(createdEmoji.name || safeName),
                animated,
                mention,
                url,
                source: sourceKind,
                addedBy: payload?.requestedBy || 'Staff',
                createdAt: new Date().toISOString(),
              };

              const latestCfg = getBotConfig();
              const prevStaffEmojis = Array.isArray(latestCfg.staffEmojis) ? latestCfg.staffEmojis : [];
              const nextStaffEmojis = [
                entry,
                ...prevStaffEmojis.filter(
                  (e) =>
                    String(e?.id || '') !== entry.id &&
                    String(e?.name || '').toLowerCase() !== entry.name.toLowerCase()
                ),
              ].slice(0, 100);

              const prevAvailable = Array.isArray(latestCfg.availableEmojis) ? latestCfg.availableEmojis : [];
              const nextAvailable = [
                entry,
                ...prevAvailable.filter((e) => String(e?.id || '') !== entry.id),
              ].slice(0, 250);

              await updateBotConfig({
                staffEmojis: nextStaffEmojis,
                availableEmojis: nextAvailable,
              });

              await publishBotLog(
                client,
                'Staff Emoji Added',
                `**${payload?.requestedBy || 'Staff'}** menambahkan emoji ${mention} (\`:${entry.name}:\`).`
              );
              await change.doc.ref.update({
                status: 'dispatched',
                'payload.imageDataUrl': '[uploaded-emoji-dispatched]',
                dispatchedAt: new Date().toISOString(),
              });
              continue;
            }

            if (type === 'TEST_LEVEL_UP' || type === 'TEST_TIER_UP') {
              const guild = getActiveGuild(client);
              const simId = String(payload?.requestedByDiscordId || '').trim();
              const simMember =
                guild && /^\d{17,22}$/.test(simId) ? await guild.members.fetch(simId).catch(() => null) : null;
              const avatar =
                simMember?.displayAvatarURL({ size: 256, extension: 'png' }) ||
                client.user?.displayAvatarURL({ size: 256, extension: 'png' });
              if (type === 'TEST_LEVEL_UP') {
                await notifyLevelUp(client, {
                  member: simMember,
                  discordId: simId,
                  username: simMember?.user?.username || payload?.requestedBy || 'Citizen',
                  displayName: `${simMember?.displayName || payload?.requestedBy || 'Citizen'} (Simulasi)`,
                  avatar,
                  oldLevel: 4,
                  newLevel: 5,
                  totalXp: 420,
                  source: 'Simulasi Setting Bot',
                  explicitChannelId: payload?.channelId,
                  explicitTitleTemplate: payload?.titleTemplate || '',
                  explicitMessageTemplate: payload?.messageTemplate || '',
                  explicitMentionUser: payload?.mentionUser ?? null,
                  isTest: true,
                });
              } else {
                await notifyTierUp(client, {
                  member: simMember,
                  discordId: simId,
                  username: simMember?.user?.username || payload?.requestedBy || 'Citizen',
                  displayName: `${simMember?.displayName || payload?.requestedBy || 'Citizen'} (Simulasi)`,
                  avatar,
                  tierKind: 'Adventurer Guild Rank',
                  oldTier: 'Rank F (New Human)',
                  newTier: 'Rank E (Copper Initiate)',
                  note: 'Contoh notifikasi promosi tier otomatis dari Setting Bot.',
                  explicitChannelId: payload?.channelId,
                  explicitTitleTemplate: payload?.titleTemplate || '',
                  explicitMessageTemplate: payload?.messageTemplate || '',
                  explicitMentionUser: payload?.mentionUser ?? null,
                  isTest: true,
                });
              }
              await change.doc.ref.delete().catch(() =>
                change.doc.ref.update({ status: 'dispatched', dispatchedAt: new Date().toISOString() })
              );
              continue;
            }

            if (type === 'TEST_QUEST_NOTIFY' || type === 'SYNC_USER_QUESTS') {
              const guild = getActiveGuild(client);
              const uid = String((type === 'TEST_QUEST_NOTIFY' ? payload?.requestedByDiscordId : payload?.discordId) || '').trim();
              const targetMember =
                guild && /^\d{17,22}$/.test(uid) ? await guild.members.fetch(uid).catch(() => null) : null;
              if (type === 'TEST_QUEST_NOTIFY') {
                await sendTestQuestNotification(client, {
                  discordId: uid,
                  member: targetMember,
                  explicitChannelId: payload?.channelId || '',
                  mentionUser: payload?.mentionUser ?? null,
                });
                await change.doc.ref.delete().catch(() =>
                  change.doc.ref.update({ status: 'dispatched', dispatchedAt: new Date().toISOString() })
                );
              } else {
                await processAdventurerQuestCompletion(client, {
                  discordId: uid,
                  member: targetMember,
                  guild,
                  triggerReason: payload?.triggerReason || 'Website Sync',
                });
                await change.doc.ref.update({ status: 'dispatched', dispatchedAt: new Date().toISOString() });
              }
              continue;
            }

            if (type === 'LEVEL_UP_NOTIFY' || type === 'TIER_UP_NOTIFY') {
              if (!cfg.connected) {
                await change.doc.ref.update({ status: 'skipped_paused', dispatchedAt: new Date().toISOString() });
                continue;
              }
              const guild = getActiveGuild(client);
              const targetMember =
                guild && /^\d{17,22}$/.test(String(payload?.discordId || ''))
                  ? await guild.members.fetch(payload.discordId).catch(() => null)
                  : null;
              if (type === 'LEVEL_UP_NOTIFY') {
                await notifyLevelUp(client, {
                  member: targetMember,
                  discordId: payload?.discordId || '',
                  username: payload?.username || 'Citizen',
                  displayName: payload?.displayName || payload?.username || 'Citizen',
                  avatar: payload?.avatar || null,
                  oldLevel: payload?.oldLevel || 1,
                  newLevel: payload?.newLevel || 2,
                  totalXp: payload?.totalXp || 0,
                  source: payload?.source || 'Website Admin / Quest',
                });
              } else {
                await notifyTierUp(client, {
                  member: targetMember,
                  discordId: payload?.discordId || '',
                  username: payload?.username || 'Citizen',
                  displayName: payload?.displayName || payload?.username || 'Citizen',
                  avatar: payload?.avatar || null,
                  tierKind: payload?.tierKind || 'Adventurer Guild Rank',
                  oldTier: payload?.oldTier || 'Rank F',
                  newTier: payload?.newTier || 'Rank E',
                  note: payload?.note || '',
                });
              }
              await change.doc.ref.delete().catch(() =>
                change.doc.ref.update({ status: 'dispatched', dispatchedAt: new Date().toISOString() })
              );
              continue;
            }

            if (type === 'TEST_WELCOME' || type === 'TEST_GOODBYE' || type === 'TEST_BOOST' || type === 'TEST_GREETING') {
              const guild = getActiveGuild(client);
              const simId = String(payload?.requestedByDiscordId || '').trim();
              const simMember =
                guild && /^\d{17,22}$/.test(simId) ? await guild.members.fetch(simId).catch(() => null) : null;
              const targetId =
                payload?.channelId ||
                (type === 'TEST_WELCOME'
                  ? getChannelId('welcome')
                  : type === 'TEST_GREETING'
                    ? getChannelId('greeting')
                    : type === 'TEST_GOODBYE'
                      ? getChannelId('goodbye')
                      : getChannelId('boostHighlight'));

              if (targetId) {
                const ch = await client.channels.fetch(targetId).catch(() => null);
                if (ch && ch.isTextBased()) {
                  const avatar =
                    simMember?.displayAvatarURL({ size: 256, extension: 'png' }) ||
                    client.user?.displayAvatarURL({ size: 256, extension: 'png' });
                  const simName = simMember?.displayName || payload?.requestedBy || 'Member';
                  if (type === 'TEST_GREETING') {
                    const greetPayload = buildGreetingMessagePayload({
                      mention: simId ? `<@${simId}>` : `**${simName}**`,
                      discordId: simId,
                      member: simMember,
                      guild,
                      channel: ch,
                      botConfig: cfg,
                      username: simName,
                      avatar,
                      serverName: guild?.name || cfg.activeGuildName,
                      memberCount: guild?.memberCount || 1,
                      isBot: false,
                      botMode: payload?.botMode || cfg.greetingBotMode || 'ignore_bots',
                      asEmbed:
                        payload?.asEmbed !== undefined
                          ? Boolean(payload.asEmbed)
                          : Boolean(cfg.greetingAsEmbed),
                      template: payload?.template || cfg.greetingMessageTemplate,
                    });
                    await ch.send(greetPayload);
                  } else {
                    const embed =
                      type === 'TEST_WELCOME'
                        ? buildWelcomeEmbed({
                            mention: simId ? `<@${simId}>` : `**${simName}**`,
                            discordId: simId,
                            member: simMember,
                            guild,
                            channel: ch,
                            botConfig: cfg,
                            username: simName,
                            avatar,
                            serverName: guild?.name || cfg.activeGuildName,
                            memberCount: guild?.memberCount || 1,
                            isBot: false,
                            botMode: payload?.botMode || cfg.welcomeBotMode || 'detect_and_tag',
                            template: payload?.template || cfg.welcomeMessageTemplate,
                          })
                        : type === 'TEST_GOODBYE'
                          ? buildGoodbyeEmbed({
                              discordId: simId,
                              member: simMember,
                              guild,
                              channel: ch,
                              botConfig: cfg,
                              username: simName,
                              avatar,
                              serverName: guild?.name || cfg.activeGuildName,
                              memberCount: Math.max(0, (guild?.memberCount || 1) - 1),
                              isBot: false,
                              botMode: payload?.botMode || cfg.goodbyeBotMode || 'ignore_bots',
                              template: payload?.template || cfg.goodbyeMessageTemplate,
                            })
                          : buildBoostEmbed({
                              mention: simId ? `<@${simId}>` : `**${simName}**`,
                              discordId: simId,
                              member: simMember,
                              guild,
                              channel: ch,
                              botConfig: cfg,
                              username: simName || 'GOD Booster',
                              avatar,
                              serverName: guild?.name || cfg.activeGuildName,
                              boostCount: guild?.premiumSubscriptionCount || 14,
                              boostTier: guild?.premiumTier || 3,
                              roleOrder: 'Primodial',
                              bonusXp: Number(payload?.bonusXp ?? cfg.boostBonusXp) || 500,
                              tagGodStaff:
                                payload?.tagGodStaff !== undefined ? Boolean(payload.tagGodStaff) : Boolean(cfg.boostTagGodStaff),
                              template: payload?.template || cfg.boostMessageTemplate,
                            });
                    await ch.send({ embeds: [embed] });
                  }
                }
              }
              await change.doc.ref.update({ status: 'dispatched', dispatchedAt: new Date().toISOString() });
              continue;
            }

            if (type === 'CHAT_MESSAGE_NOTIFY' || type === 'TEST_CHAT_DM_NOTIFY') {
              const isTest = type === 'TEST_CHAT_DM_NOTIFY';
              if (!cfg.connected) {
                await change.doc.ref.update({ status: 'skipped_paused', dispatchedAt: new Date().toISOString() });
                continue;
              }
              if (!isTest && cfg.chatDmNotifyEnabled === false) {
                await change.doc.ref.update({ status: 'skipped_disabled', dispatchedAt: new Date().toISOString() });
                continue;
              }

              const receiverId = String(
                (isTest ? payload?.requestedByDiscordId : payload?.receiverId) || ''
              ).trim();
              const senderId = String(
                (isTest ? payload?.requestedByDiscordId : payload?.senderId) || ''
              ).trim();

              if (!/^\d{17,22}$/.test(receiverId)) {
                await change.doc.ref.update({ status: 'skipped_invalid_target', dispatchedAt: new Date().toISOString() });
                continue;
              }

              if (!isTest && cfg.chatDmRespectUserMute !== false) {
                const receiverSnap = await db.collection('leaderboard').doc(receiverId).get().catch(() => null);
                const receiverData = receiverSnap?.exists ? receiverSnap.data() : null;
                if (receiverData?.privacySettings?.muteChatAlerts) {
                  await change.doc.ref.update({ status: 'skipped_user_muted', dispatchedAt: new Date().toISOString() });
                  continue;
                }
              }

              const cooldownSec = Math.max(0, Number(cfg.chatDmCooldownSeconds ?? 60) || 0);
              const pairKey = `${senderId}__${receiverId}`;
              if (!isTest && cooldownSec > 0) {
                const lastDmAt = chatDmCooldownMap.get(pairKey) || 0;
                if (Date.now() - lastDmAt < cooldownSec * 1000) {
                  await change.doc.ref.update({ status: 'skipped_cooldown', dispatchedAt: new Date().toISOString() });
                  continue;
                }
              }

              const targetUser = await client.users.fetch(receiverId).catch(() => null);
              if (!targetUser || targetUser.bot) {
                await change.doc.ref.update({ status: 'skipped_no_user', dispatchedAt: new Date().toISOString() });
                continue;
              }

              const guild = getActiveGuild(client);
              const { embed, row } = buildChatDmNotificationEmbed({
                guild,
                botConfig: cfg,
                receiverId,
                receiverName: isTest
                  ? targetUser.displayName || targetUser.username
                  : payload?.receiverName || targetUser.displayName || targetUser.username,
                senderId: isTest ? '' : senderId,
                senderName: isTest
                  ? `${payload?.requestedBy || targetUser.username} (Simulasi)`
                  : payload?.senderName,
                senderUsername: isTest ? targetUser.username : payload?.senderUsername,
                senderAvatar: isTest
                  ? targetUser.displayAvatarURL({ size: 256, extension: 'png' })
                  : payload?.senderAvatar,
                senderTier: isTest ? 'Primodial' : payload?.senderTier,
                serverName: guild?.name || cfg.activeGuildName,
                previewText: isTest
                  ? 'Ini adalah simulasi notifikasi DM Discord untuk pesan baru Website Live Chat.'
                  : payload?.previewText,
                includePreview:
                  payload?.includePreview !== undefined
                    ? Boolean(payload.includePreview)
                    : cfg.chatDmIncludePreview !== false,
                template: payload?.template || cfg.chatDmTemplate,
                isTest,
              });

              try {
                await targetUser.send({
                  embeds: [embed],
                  ...(row ? { components: [row] } : {}),
                });
                if (!isTest) {
                  chatDmCooldownMap.set(pairKey, Date.now());
                }
                await change.doc.ref.update({ status: 'dispatched', dispatchedAt: new Date().toISOString() });
              } catch (dmErr) {
                await change.doc.ref.update({
                  status: 'failed_dm_closed',
                  error: dmErr?.message || 'DM closed by user privacy settings',
                });
              }
              continue;
            }

            if (!cfg.connected || !cfg.autoPostOutbox) {
              await change.doc.ref.update({ status: 'skipped_paused', dispatchedAt: new Date().toISOString() });
              continue;
            }

            const contentSpec = DISCORD_CONTENT_SPEC[type];
            if (
              contentSpec &&
              (type === 'ANNOUNCEMENT_UPDATED' ||
                type === 'EVENT_UPDATED' ||
                type === 'AGENDA_UPDATED' ||
                type === 'GALLERY_UPDATED')
            ) {
              const targetChannelId = getChannelId(contentSpec.channelKind);
              const activeGuild = getActiveGuild(client);
              const targetMsg = await findPublishedDiscordMessage(client, payload, targetChannelId);
              if (!targetMsg) {
                await change.doc.ref.update({
                  status: 'skipped_not_found',
                  dispatchedAt: new Date().toISOString(),
                });
                continue;
              }

              let resolvedImg = null;
              let nextFiles = [];
              let nextAttachments = [];
              let mediaWasDataUpload = false;
              const rawImgInput = String(payload?.imageUrl || '').trim();

              if (rawImgInput === '[uploaded-media-unchanged]') {
                const existingAtt = targetMsg.attachments?.first();
                if (existingAtt) {
                  resolvedImg = `attachment://${existingAtt.name}`;
                  nextAttachments = null;
                } else if (payload?.id) {
                  const docSnap = await db.collection(contentSpec.collection).doc(payload.id).get().catch(() => null);
                  const storedMedia = prepareDiscordMedia(docSnap?.data()?.imageUrl, `${payload.id}-${Date.now()}`);
                  resolvedImg = storedMedia.imageUrl;
                  nextFiles = storedMedia.files;
                  mediaWasDataUpload = storedMedia.isDataUpload;
                }
              } else {
                const editMedia = prepareDiscordMedia(rawImgInput, `${payload?.id || contentSpec.kind}-${Date.now()}`);
                resolvedImg = editMedia.imageUrl;
                nextFiles = editMedia.files;
                mediaWasDataUpload = editMedia.isDataUpload;
              }

              let updatedEmbed;
              const editOptions = {};
              if (contentSpec.kind === 'announcement') {
                const mentionTarget =
                  payload?.mentionTarget !== undefined
                    ? payload.mentionTarget
                    : cfg.announcementMentionTarget || 'everyone';
                const mentionOpts = resolveAnnouncementMentionPayload(mentionTarget, activeGuild);
                updatedEmbed = buildAnnouncementEmbed(payload, resolvedImg);
                editOptions.content = mentionOpts.content ?? '';
                editOptions.allowedMentions = mentionOpts.allowedMentions || { parse: [] };
              } else if (contentSpec.kind === 'event') {
                updatedEmbed = buildEventEmbed(payload, resolvedImg);
                editOptions.components = [buildEventRsvpRow(payload.id)];
              } else if (contentSpec.kind === 'agenda') {
                updatedEmbed = buildAgendaEmbed(payload, resolvedImg);
              } else {
                updatedEmbed = buildGalleryEmbed(payload, resolvedImg);
              }

              const preserveConfirmPrefix =
                Array.isArray(targetMsg.embeds) &&
                targetMsg.embeds.length >= 2 &&
                Boolean(payload?.discordHasConfirmEmbed || String(targetMsg.embeds[0]?.author?.name || '').toUpperCase().includes('GOD DECREE'));
              editOptions.embeds = preserveConfirmPrefix ? [targetMsg.embeds[0], updatedEmbed] : [updatedEmbed];

              if (nextAttachments !== null) {
                editOptions.attachments = nextAttachments;
                editOptions.files = nextFiles;
              }

              await targetMsg.edit(editOptions);

              if (payload?.id) {
                await db
                  .collection(contentSpec.collection)
                  .doc(payload.id)
                  .set(
                    {
                      discordMessageId: targetMsg.id,
                      discordChannelId: targetMsg.channelId,
                      discordUpdatedAt: new Date().toISOString(),
                    },
                    { merge: true }
                  )
                  .catch(() => {});
              }

              const outboxEditPatch = {
                status: 'dispatched',
                dispatchedAt: new Date().toISOString(),
              };
              if (mediaWasDataUpload) {
                outboxEditPatch['payload.imageUrl'] = '[uploaded-media-dispatched]';
              }
              await change.doc.ref.update(outboxEditPatch);
              continue;
            }

            let channelId = null;
            let messageOptions = null;
            const media = prepareDiscordMedia(payload?.imageUrl, payload?.id || type.toLowerCase());

            if (type === 'ANNOUNCEMENT_CREATED') {
              channelId = getChannelId('announcements');
              const activeGuild = getActiveGuild(client);
              const mentionTarget =
                payload?.mentionTarget !== undefined
                  ? payload.mentionTarget
                  : cfg.announcementMentionTarget || 'everyone';
              const mentionOpts = resolveAnnouncementMentionPayload(mentionTarget, activeGuild);
              messageOptions = {
                ...mentionOpts,
                embeds: [buildAnnouncementEmbed(payload, media.imageUrl)],
                ...(media.files.length > 0 ? { files: media.files } : {}),
              };
            } else if (type === 'EVENT_CREATED') {
              channelId = getChannelId('events');
              messageOptions = {
                embeds: [buildEventEmbed(payload, media.imageUrl)],
                components: [buildEventRsvpRow(payload.id)],
                ...(media.files.length > 0 ? { files: media.files } : {}),
              };
            } else if (type === 'AGENDA_CREATED') {
              channelId = getChannelId('agenda');
              messageOptions = {
                embeds: [buildAgendaEmbed(payload, media.imageUrl)],
                ...(media.files.length > 0 ? { files: media.files } : {}),
              };
            } else if (type === 'GALLERY_CREATED') {
              channelId = getChannelId('gallery');
              messageOptions = {
                embeds: [buildGalleryEmbed(payload, media.imageUrl)],
                ...(media.files.length > 0 ? { files: media.files } : {}),
              };
            }

            if (channelId && messageOptions) {
              const ch = await client.channels.fetch(channelId).catch(() => null);
              if (ch && ch.isTextBased()) {
                const sentMsg = await ch.send(messageOptions);
                if (contentSpec?.collection && payload?.id && sentMsg?.id) {
                  await db
                    .collection(contentSpec.collection)
                    .doc(payload.id)
                    .set(
                      {
                        discordMessageId: sentMsg.id,
                        discordChannelId: sentMsg.channelId || channelId,
                        discordUpdatedAt: new Date().toISOString(),
                      },
                      { merge: true }
                    )
                    .catch(() => {});
                }
              }
            }

            const outboxFinishPatch = {
              status: 'dispatched',
              dispatchedAt: new Date().toISOString(),
            };
            if (media.isDataUpload) {
              outboxFinishPatch['payload.imageUrl'] = '[uploaded-media-dispatched]';
            }
            await change.doc.ref.update(outboxFinishPatch);
          } catch (err) {
            console.error('[WebsiteBridge] Outbox dispatch error:', err.message);
            await change.doc.ref
              .update({
                status: 'failed',
                error: err.message,
              })
              .catch(() => {});
          }
        }
      },
      (err) => console.error('[WebsiteBridge] Outbox snapshot error:', err.message)
    );

  return () => {
    clearInterval(heartbeatInterval);
    if (presenceDebounce) clearTimeout(presenceDebounce);
    client.off('guildMemberAdd', onMemberJoin);
    client.off('guildMemberRemove', onMemberLeave);
    client.off('guildMemberUpdate', onMemberUpdate);
    client.off('presenceUpdate', onPresenceRefresh);
    unsubOutbox();
    flushActivityStats().catch(() => {});
  };
}
