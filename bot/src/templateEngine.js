import { ChannelType } from 'discord.js';
import { computeLevelFromXp, GOD_TIERS, resolveGodTierFromMember } from './db.js';
import { getBotConfig, getChannelId, getKnownBotIds, getSiteUrl } from './botConfigStore.js';
import { lookupBotEmoji, resolveBotEmojiText } from './ui/emojiResolver.js';

let liveGuildMetrics = {
  guildId: '',
  memberCount: 0,
  humanCount: 0,
  botCount: 0,
  onlineCount: 0,
};

export function setLiveGuildMetrics(metrics = {}) {
  liveGuildMetrics = {
    guildId: String(metrics.guildId || liveGuildMetrics.guildId || ''),
    memberCount: Math.max(0, Number(metrics.memberCount) || 0),
    humanCount: Math.max(0, Number(metrics.humanCount) || 0),
    botCount: Math.max(0, Number(metrics.botCount) || 0),
    onlineCount: Math.max(0, Number(metrics.onlineCount) || 0),
  };
}

function normalizeLookupKey(raw) {
  return String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
}

function formatDateId(dateInput) {
  if (!dateInput) return '-';
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) return '-';
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  }).format(d);
}

function formatTimeWib(dateInput = new Date()) {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) return '-';
  const hhmm = new Intl.DateTimeFormat('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Jakarta',
  }).format(d);
  return `${hhmm} WIB`;
}

function formatDayId(dateInput = new Date()) {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) return '-';
  return new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    timeZone: 'Asia/Jakarta',
  }).format(d);
}

function formatDurationId(ms) {
  const totalMinutes = Math.max(0, Math.floor((Number(ms) || 0) / 60_000));
  if (totalMinutes < 1) return 'Baru saja';
  const days = Math.floor(totalMinutes / 1440);
  if (days >= 365) {
    const years = Math.floor(days / 365);
    const months = Math.floor((days % 365) / 30);
    return months > 0 ? `${years} thn ${months} bln` : `${years} thn`;
  }
  if (days >= 30) {
    const months = Math.floor(days / 30);
    const remDays = days % 30;
    return remDays > 0 ? `${months} bln ${remDays} hari` : `${months} bln`;
  }
  if (days >= 1) {
    return `${days} hari`;
  }
  const hours = Math.floor(totalMinutes / 60);
  if (hours >= 1) {
    return `${hours} jam`;
  }
  return `${totalMinutes} mnt`;
}

function resolveChannelTypeLabel(ch) {
  if (!ch) return 'Text Channel';
  if (typeof ch.isThread === 'function' && ch.isThread()) return 'Thread';
  if (ch.type === ChannelType.GuildVoice || ch.type === ChannelType.GuildStageVoice) return 'Voice Room';
  if (ch.type === ChannelType.GuildForum) return 'Forum';
  if (ch.type === ChannelType.GuildAnnouncement) return 'Announcement';
  if (ch.type === ChannelType.GuildCategory) return 'Category';
  return 'Text Channel';
}

function resolveChannelCategory(channel, guild) {
  if (!channel) return { id: '-', name: 'Umum' };
  const parentObj =
    channel.parent ||
    (channel.parentId && guild?.channels?.cache ? guild.channels.cache.get(channel.parentId) : null);

  if (parentObj?.type === ChannelType.GuildCategory) {
    return { id: parentObj.id, name: parentObj.name };
  }
  if (parentObj?.parent) {
    return { id: parentObj.parent.id, name: parentObj.parent.name };
  }
  if (parentObj?.parentId && guild?.channels?.cache) {
    const grandParent = guild.channels.cache.get(parentObj.parentId);
    if (grandParent) return { id: grandParent.id, name: grandParent.name };
  }
  if (channel.type === ChannelType.GuildCategory) {
    return { id: channel.id, name: channel.name };
  }
  if (channel.categoryName) {
    return { id: channel.parentId || '-', name: channel.categoryName };
  }
  return { id: channel.parentId || '-', name: 'Umum' };
}

function formatChannelShortcut(channelId) {
  const clean = String(channelId || '').trim();
  return /^\d{17,22}$/.test(clean) ? `<#${clean}>` : '#belum-diatur';
}

function resolveDynamicChannel(guild, rawToken) {
  const query = String(rawToken || '').trim();
  if (!query) return null;
  if (/^\d{17,22}$/.test(query)) return `<#${query}>`;

  const cache = guild?.channels?.cache;
  if (!cache || cache.size === 0) return `#${query}`;

  const qLower = query.toLowerCase();
  const qNorm = normalizeLookupKey(query);

  let found =
    cache.find(
      (ch) => ch.type !== ChannelType.GuildCategory && String(ch.name || '').toLowerCase() === qLower
    ) || null;

  if (!found && qNorm) {
    found =
      cache.find(
        (ch) => ch.type !== ChannelType.GuildCategory && normalizeLookupKey(ch.name) === qNorm
      ) || null;
  }

  if (!found && qNorm) {
    found =
      cache.find(
        (ch) => ch.type !== ChannelType.GuildCategory && normalizeLookupKey(ch.name).includes(qNorm)
      ) || null;
  }

  return found ? `<#${found.id}>` : `#${query}`;
}

function resolveDynamicCategory(guild, rawToken) {
  const query = String(rawToken || '').trim();
  if (!query) return null;

  const cache = guild?.channels?.cache;
  if (!cache || cache.size === 0) return query;

  if (/^\d{17,22}$/.test(query)) {
    const byId = cache.get(query);
    return byId?.name || query;
  }

  const qLower = query.toLowerCase();
  const qNorm = normalizeLookupKey(query);

  let found =
    cache.find(
      (ch) => ch.type === ChannelType.GuildCategory && String(ch.name || '').toLowerCase() === qLower
    ) || null;

  if (!found && qNorm) {
    found =
      cache.find(
        (ch) => ch.type === ChannelType.GuildCategory && normalizeLookupKey(ch.name) === qNorm
      ) || null;
  }

  if (!found && qNorm) {
    found =
      cache.find(
        (ch) => ch.type === ChannelType.GuildCategory && normalizeLookupKey(ch.name).includes(qNorm)
      ) || null;
  }

  return found?.name || query;
}

function resolveDynamicRole(guild, rawToken) {
  const query = String(rawToken || '').trim();
  if (!query) return null;
  if (/^\d{17,22}$/.test(query)) return `<@&${query}>`;

  const cache = guild?.roles?.cache;
  if (!cache || cache.size === 0) return `@${query}`;

  const qLower = query.toLowerCase();
  const qNorm = normalizeLookupKey(query);

  let found = cache.find((r) => String(r.name || '').toLowerCase() === qLower) || null;
  if (!found && qNorm) {
    found = cache.find((r) => normalizeLookupKey(r.name) === qNorm) || null;
  }
  return found ? `<@&${found.id}>` : `@${query}`;
}

function toSafeNumber(val, fallback = 0) {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string') {
    const cleaned = val.replace(/[^\d.-]/g, '');
    const parsed = Number(cleaned);
    if (cleaned && Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function resolveReputationTierLabel(repScore = 0) {
  const s = Math.max(-1000, Math.min(1000, Math.round(toSafeNumber(repScore, 0))));
  if (s >= 500) return 'Sanctified';
  if (s >= 200) return 'Honored';
  if (s >= 50) return 'Trusted';
  if (s >= -49) return 'Unaligned';
  if (s >= -199) return 'Suspect';
  if (s >= -499) return 'Judged';
  return 'Abyssal';
}

export function buildDiscordTemplateVars({
  guild = null,
  member = null,
  user = null,
  channel = null,
  targetChannel = null,
  botConfig = null,
  discordId = '',
  username = '',
  displayName = '',
  userStats = null,
  extraVars = {},
} = {}) {
  const cfg = botConfig || getBotConfig();
  const targetUser = member?.user || user || null;
  const uid = String(discordId || member?.id || targetUser?.id || '').trim();
  const safeDisplayName =
    displayName || member?.displayName || targetUser?.globalName || username || targetUser?.username || 'Citizen';
  const safeHandle = targetUser?.username || username || safeDisplayName;
  const isBot = Boolean(targetUser?.bot);
  const accountType = isBot ? 'BOT ACCOUNT' : 'HUMAN CITIZEN';

  const now = new Date();
  const unixNow = Math.floor(now.getTime() / 1000);
  const createdMs = targetUser?.createdTimestamp || null;
  const joinedMs = member?.joinedTimestamp || null;

  const activeChan = channel || targetChannel || null;
  const activeCat = resolveChannelCategory(activeChan, guild);
  const destChan = targetChannel || activeChan || null;
  const destCat = resolveChannelCategory(destChan, guild);

  const memberCount = toSafeNumber(
    extraVars.memberCount ??
      guild?.memberCount ??
      (liveGuildMetrics.guildId === guild?.id ? liveGuildMetrics.memberCount : 0),
    0
  );
  const knownBots = getKnownBotIds();
  const cachedBots = guild?.members?.cache
    ? guild.members.cache.filter((m) => Boolean(m.user?.bot)).size
    : 0;
  const botCount = toSafeNumber(
    extraVars.botCount ??
      (liveGuildMetrics.guildId === guild?.id && liveGuildMetrics.botCount > 0
        ? liveGuildMetrics.botCount
        : Math.max(cachedBots, knownBots.size || 0)),
    0
  );
  const humanCount = toSafeNumber(
    extraVars.humanCount ??
      (liveGuildMetrics.guildId === guild?.id && liveGuildMetrics.humanCount > 0
        ? liveGuildMetrics.humanCount
        : Math.max(0, memberCount - botCount)),
    0
  );
  const onlineCount = toSafeNumber(
    extraVars.onlineCount ??
      (liveGuildMetrics.guildId === guild?.id ? liveGuildMetrics.onlineCount : 0),
    0
  );

  const resolvedTier =
    extraVars.tier ||
    extraVars.roleOrder ||
    userStats?.tier ||
    (member ? resolveGodTierFromMember(member, cfg.roles) : 'Mortal');
  const resolvedXp = toSafeNumber(extraVars.totalXp ?? extraVars.xp ?? userStats?.xp, 0);
  const resolvedLevel = toSafeNumber(
    extraVars.level ?? extraVars.newLevel ?? userStats?.level ?? computeLevelFromXp(resolvedXp),
    1
  );
  const resolvedRep = toSafeNumber(extraVars.reputation ?? extraVars.rep ?? userStats?.reputation, 0);
  const resolvedRepFormatted = resolvedRep > 0 ? `+${resolvedRep}` : `${resolvedRep}`;
  const resolvedRepTier = extraVars.repTier || userStats?.repTier || resolveReputationTierLabel(resolvedRep);

  const mentionValue = uid ? `<@${uid}>` : `**${safeDisplayName}**`;
  const siteUrl = getSiteUrl();

  const vars = {
    // Member & Identity
    user: mentionValue,
    userMention: mentionValue,
    username: safeDisplayName,
    displayName: safeDisplayName,
    handle: safeHandle,
    userTag: `@${safeHandle}`,
    userId: uid || '-',
    accountType,
    joinedAt: joinedMs ? formatDateId(joinedMs) : '-',
    createdAt: createdMs ? formatDateId(createdMs) : '-',
    accountAge: createdMs ? formatDurationId(now.getTime() - createdMs) : '-',
    stayDuration: joinedMs ? formatDurationId(now.getTime() - joinedMs) : '-',
    citizenNumber: `#${memberCount || 1}`,

    // Progression & Orders
    level: resolvedLevel,
    xp: resolvedXp.toLocaleString(),
    guildRank: userStats?.guildRank ? `Rank ${String(userStats.guildRank).replace(/^Rank\s*/i, '')}` : 'Rank F',
    rank: userStats?.guildRank ? `Rank ${String(userStats.guildRank).replace(/^Rank\s*/i, '')}` : 'Rank F',
    rep: resolvedRepFormatted,
    reputation: resolvedRepFormatted,
    repTier: resolvedRepTier,
    tier: resolvedTier,
    roleOrder: GOD_TIERS.includes(resolvedTier) ? resolvedTier : 'Mortal',

    // Context Channel & Category
    channel: activeChan?.id
      ? `<#${activeChan.id}>`
      : activeChan?.name
        ? `#${activeChan.name}`
        : '#general',
    channelName: activeChan?.name ? `#${activeChan.name}` : '#general',
    channelRawName: activeChan?.name || 'general',
    channelId: activeChan?.id || '-',
    channelTopic: activeChan?.topic ? String(activeChan.topic).slice(0, 140) : 'Diskusi Komunitas',
    channelType: resolveChannelTypeLabel(activeChan),
    category: activeCat.name,
    categoryName: activeCat.name,
    categoryId: activeCat.id,
    targetChannel: destChan?.id ? `<#${destChan.id}>` : destChan?.name ? `#${destChan.name}` : '#general',
    targetCategory: destCat.name,

    // Configured Bot Channel Shortcuts
    welcomeChannel: formatChannelShortcut(getChannelId('welcome')),
    greetingChannel: formatChannelShortcut(getChannelId('greeting')),
    goodbyeChannel: formatChannelShortcut(getChannelId('goodbye')),
    boostChannel: formatChannelShortcut(getChannelId('boostHighlight')),
    levelChannel: formatChannelShortcut(getChannelId('levelUp')),
    tierChannel: formatChannelShortcut(getChannelId('tierUp')),
    announcementsChannel: formatChannelShortcut(getChannelId('announcements')),
    eventsChannel: formatChannelShortcut(getChannelId('events')),
    agendaChannel: formatChannelShortcut(getChannelId('agenda')),
    galleryChannel: formatChannelShortcut(getChannelId('gallery')),

    // Server Stats
    server: guild?.name || cfg.activeGuildName || 'Amphoreus Universe',
    serverId: guild?.id || cfg.activeGuildId || '-',
    memberCount: memberCount.toLocaleString(),
    humanCount: humanCount.toLocaleString(),
    botCount: botCount.toLocaleString(),
    onlineCount: onlineCount.toLocaleString(),
    boostCount: Number(guild?.premiumSubscriptionCount ?? 0).toLocaleString(),
    boostTier: guild?.premiumTier ?? 0,
    website: siteUrl,
    websiteUrl: siteUrl,

    // Date & Time
    date: formatDateId(now),
    time: formatTimeWib(now),
    day: formatDayId(now),
    timestamp: `<t:${unixNow}:F>`,
    relativeTime: `<t:${unixNow}:R>`,

    ...extraVars,
  };

  return vars;
}

export function renderDiscordTemplate(template, context = {}) {
  const raw = String(template || '');
  if (!raw) return '';

  const vars = buildDiscordTemplateVars(context);
  const lowerMap = new Map();
  for (const [k, v] of Object.entries(vars)) {
    lowerMap.set(k.toLowerCase(), v);
  }

  const emojiCtx = { guild: context.guild, botConfig: context.botConfig };
  const rendered = raw.replace(/\{([^{}]{1,80})\}/g, (fullMatch, tokenRaw) => {
    const token = String(tokenRaw || '').trim();
    if (!token) return fullMatch;

    const lower = token.toLowerCase();
    if (lowerMap.has(lower)) {
      return String(lowerMap.get(lower) ?? '');
    }

    if (/^emoji:/i.test(token) || (token.startsWith(':') && token.endsWith(':') && token.length > 2)) {
      const emojiQuery = token.replace(/^emoji:/i, '').trim();
      const emojiHit = lookupBotEmoji(emojiQuery, emojiCtx);
      if (emojiHit) return emojiHit.mention;
    }

    if (token.startsWith('#')) {
      return resolveDynamicChannel(context.guild, token.slice(1)) || fullMatch;
    }

    if (/^(?:cat|category):/i.test(token)) {
      const target = token.replace(/^(?:cat|category):/i, '');
      return resolveDynamicCategory(context.guild, target) || fullMatch;
    }

    if (token.startsWith('@') || /^role:/i.test(token)) {
      const target = token.startsWith('@') ? token.slice(1) : token.replace(/^role:/i, '');
      return resolveDynamicRole(context.guild, target) || fullMatch;
    }

    return fullMatch;
  });

  return resolveBotEmojiText(rendered, emojiCtx);
}
