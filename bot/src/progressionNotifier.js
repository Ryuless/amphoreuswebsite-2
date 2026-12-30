import { TIER_ORDER } from './db.js';
import { getActiveGuild, getBotConfig, getChannelId, isGuildAuthorized } from './botConfigStore.js';
import { pushActivityPulse } from './activityTracker.js';
import { pushWebsiteNotification } from './notificationsBridge.js';
import { renderDiscordTemplate } from './templateEngine.js';
import {
  EMBED_COLORS,
  buildWebLinkRow,
  createAmphoreusEmbed,
  filterPublicUrl,
  formatLevelProgress,
  formatTierCrest,
} from './ui/amphoreusEmbeds.js';

const GUILD_RANK_LIST = [
  { id: 'F', tierName: 'New Human', order: 0 },
  { id: 'E', tierName: 'Copper Initiate', order: 1 },
  { id: 'D', tierName: 'Iron Wanderer', order: 2 },
  { id: 'C', tierName: 'Silver Sentinel', order: 3 },
  { id: 'B', tierName: 'Gold Vanguard', order: 4 },
  { id: 'A', tierName: 'Platinum Tactician', order: 5 },
  { id: 'S', tierName: 'Orichalcum Champion', order: 6 },
  { id: 'SS', tierName: 'Adamantite Paragon', order: 7 },
  { id: 'SSS', tierName: 'Celestial Apex', order: 8 },
];

const REPUTATION_TIERS = [
  { id: 'Sanctified', min: 500, max: 1000, order: 3 },
  { id: 'Honored', min: 200, max: 499, order: 2 },
  { id: 'Trusted', min: 50, max: 199, order: 1 },
  { id: 'Unaligned', min: -49, max: 49, order: 0 },
  { id: 'Suspect', min: -199, max: -50, order: -1 },
  { id: 'Judged', min: -499, max: -200, order: -2 },
  { id: 'Abyssal', min: -1000, max: -500, order: -3 },
];

const recentDispatchCache = new Map();
const DEDUPE_WINDOW_MS = 30_000;

function shouldSkipDuplicate(key, isTest = false) {
  if (isTest) return false;
  const now = Date.now();
  const prev = recentDispatchCache.get(key) || 0;
  if (now - prev < DEDUPE_WINDOW_MS) return true;
  recentDispatchCache.set(key, now);
  if (recentDispatchCache.size > 500) {
    for (const [k, ts] of recentDispatchCache.entries()) {
      if (now - ts > DEDUPE_WINDOW_MS) recentDispatchCache.delete(k);
    }
  }
  return false;
}

export function getGuildRankInfo(rankId = 'F') {
  const clean = String(rankId || 'F').toUpperCase();
  const found = GUILD_RANK_LIST.find((r) => r.id === clean) || GUILD_RANK_LIST[0];
  return {
    ...found,
    label: `Rank ${found.id}`,
    fullLabel: `Rank ${found.id} (${found.tierName})`,
  };
}

export function isHigherGuildRank(oldRank, newRank) {
  return getGuildRankInfo(newRank).order > getGuildRankInfo(oldRank).order;
}

export function isHigherGodTier(oldTier, newTier) {
  const oldRank = TIER_ORDER[oldTier] || 5;
  const newRank = TIER_ORDER[newTier] || 5;
  return newRank < oldRank;
}

export function evaluateReputationTierUpgrade(oldRep = 0, newRep = 0) {
  const findTier = (score) => {
    const s = Math.max(-1000, Math.min(1000, Math.round(Number(score) || 0)));
    return REPUTATION_TIERS.find((t) => s >= t.min && s <= t.max) || REPUTATION_TIERS[3];
  };
  const oldMeta = findTier(oldRep);
  const newMeta = findTier(newRep);
  return {
    upgraded: Number(newRep) > Number(oldRep) && newMeta.order > oldMeta.order,
    oldTier: oldMeta.id,
    newTier: newMeta.id,
  };
}

async function resolveTargetChannel(client, channelKind, explicitChannelId) {
  const cfg = getBotConfig();
  if (!cfg.connected) return null;
  const guild = getActiveGuild(client);
  if (guild && !isGuildAuthorized(guild.id)) return null;

  const targetChannelId = String(explicitChannelId || getChannelId(channelKind) || '').trim();
  if (!targetChannelId) return null;

  const ch = await client.channels.fetch(targetChannelId).catch(() => null);
  if (!ch || !ch.isTextBased()) return null;
  return { channel: ch, guild, cfg };
}

export async function notifyLevelUp(
  client,
  {
    member = null,
    discordId = '',
    username = 'Citizen',
    displayName = 'Citizen',
    avatar = null,
    oldLevel = 1,
    newLevel = 2,
    totalXp = 0,
    source = 'Chat & Voice Activity',
    sourceChannel = null,
    userStats = null,
    explicitChannelId = '',
    explicitTitleTemplate = '',
    explicitMessageTemplate = '',
    explicitMentionUser = null,
    isTest = false,
  } = {}
) {
  try {
    if (!client) return false;
    const cfg = getBotConfig();
    if (!isTest && cfg.levelUpNotifyEnabled === false) return false;

    const uid = String(discordId || member?.id || '').trim();
    const prevLvl = Math.max(1, Number(oldLevel) || 1);
    const nextLvl = Math.max(1, Number(newLevel) || 1);
    if (!isTest && nextLvl <= prevLvl) return false;
    if (shouldSkipDuplicate(`lvl:${uid}:${nextLvl}`, isTest)) return false;

    if (!isTest && uid) {
      pushWebsiteNotification({
        category: 'level',
        scope: 'user',
        targetDiscordId: uid,
        title: `Naik Level · LV.${nextLvl}`,
        message: `Selamat! Level Anda naik dari LV.${prevLvl} menjadi LV.${nextLvl} (${Number(totalXp || 0).toLocaleString()} XP) melalui ${source}.`,
        badgeText: `LV.${nextLvl}`,
        actorName: 'Amphoreus Oracle',
        linkPage: 'profile',
        linkTargetId: uid,
      }).catch(() => {});
    }

    const resolved = await resolveTargetChannel(client, 'levelUp', explicitChannelId);
    if (!resolved) return false;
    const { channel, guild } = resolved;

    const safeName = member?.displayName || displayName || username || 'Citizen';
    const safeUsername = member?.user?.username || username || safeName;
    const mention = uid ? `<@${uid}>` : `**${safeName}**`;
    const shouldMention =
      explicitMentionUser !== null ? Boolean(explicitMentionUser) : cfg.levelUpMentionUser !== false;
    const safeAvatar =
      filterPublicUrl(avatar) ||
      (typeof member?.displayAvatarURL === 'function'
        ? filterPublicUrl(member.displayAvatarURL({ size: 256, extension: 'png' }))
        : null);

    const prog = formatLevelProgress(totalXp, nextLvl);
    const templateContext = {
      guild,
      member,
      user: member?.user || null,
      channel: sourceChannel || channel,
      targetChannel: channel,
      botConfig: cfg,
      discordId: uid,
      username: safeUsername,
      displayName: safeName,
      userStats: {
        ...(userStats || {}),
        level: nextLvl,
        xp: Number(totalXp || 0),
      },
      extraVars: {
        oldLevel: prevLvl,
        newLevel: nextLvl,
        levelGain: Math.max(1, nextLvl - prevLvl),
        totalXp: Number(totalXp || 0).toLocaleString(),
        nextLevelXp: Number(prog.nextTotalXp || 0).toLocaleString(),
        source,
      },
    };

    const customTitle = renderDiscordTemplate(
      explicitTitleTemplate || cfg.levelUpTitleTemplate || 'Naik Level · LV.{oldLevel} -> LV.{newLevel}',
      templateContext
    ).trim();
    const desc = renderDiscordTemplate(
      explicitMessageTemplate ||
        cfg.levelUpMessageTemplate ||
        'Selamat {user}, Anda naik ke Level {newLevel} ({totalXp} XP) di {server}!',
      templateContext
    );

    const embed = createAmphoreusEmbed({
      section: isTest ? 'Level Ascension (Simulasi)' : 'Level Ascension',
      color: EMBED_COLORS.GOLD,
      title: customTitle || `Naik Level · LV.${prevLvl} -> LV.${nextLvl}`,
      description: `${desc}\n\n**Progress Menuju LV.${nextLvl + 1}**\n${prog.bar} · \`${Number(totalXp || 0).toLocaleString()} / ${prog.nextTotalXp.toLocaleString()} XP\``,
      fields: [
        { name: '▸ Citizen', value: `${mention}\n(\`@${safeUsername}\`)`, inline: true },
        { name: '▸ Level Baru', value: `\`LV.${nextLvl}\` (+${Math.max(1, nextLvl - prevLvl)})`, inline: true },
        { name: '▸ Sumber XP', value: source, inline: true },
      ],
      thumbnailUrl: safeAvatar,
      withLogoThumbnail: !safeAvatar,
      footerText: isTest
        ? 'Simulasi Notifikasi Naik Level · Setting Bot'
        : 'Amphoreus Oracle · Notifikasi Kenaikan Level',
      pagePath: uid && !isTest ? `profile/${uid}` : 'leaderboard',
    });

    const links = [
      { label: 'Buka Leaderboard', pagePath: 'leaderboard' },
      ...(uid && !isTest ? [{ label: 'Lihat Profil', pagePath: `profile/${uid}` }] : []),
    ];
    const row = buildWebLinkRow(links);

    await channel.send({
      content: shouldMention && uid ? `<@${uid}>` : undefined,
      embeds: [embed],
      ...(row ? { components: [row] } : {}),
      allowedMentions: { parse: ['users'] },
    });

    if (!isTest) {
      pushActivityPulse({
        type: 'boost',
        actor: safeName,
        tier: 'Level Up',
        detail: `Mencapai Level ${nextLvl} (${source})`,
        metric: `LV ${nextLvl}`,
      });
    }
    return true;
  } catch (err) {
    console.error('[ProgressionNotifier] levelUp error:', err.message);
    return false;
  }
}

export async function notifyTierUp(
  client,
  {
    member = null,
    discordId = '',
    username = 'Citizen',
    displayName = 'Citizen',
    avatar = null,
    tierKind = 'Adventurer Guild Rank',
    oldTier = 'Rank F',
    newTier = 'Rank E',
    note = '',
    sourceChannel = null,
    userStats = null,
    explicitChannelId = '',
    explicitTitleTemplate = '',
    explicitMessageTemplate = '',
    explicitMentionUser = null,
    isTest = false,
  } = {}
) {
  try {
    if (!client) return false;
    const cfg = getBotConfig();
    if (!isTest && cfg.tierUpNotifyEnabled === false) return false;

    const uid = String(discordId || member?.id || '').trim();
    if (!isTest && String(oldTier) === String(newTier)) return false;
    if (shouldSkipDuplicate(`tier:${uid}:${tierKind}:${newTier}`, isTest)) return false;

    if (!isTest && uid) {
      const notifCategory =
        tierKind === 'Adventurer Guild Rank'
          ? 'rank'
          : tierKind === 'Reputation Tier'
            ? 'reputation'
            : 'level';
      const notifPage = tierKind === 'GOD Hierarchy Tier' ? 'staff' : 'guild';
      pushWebsiteNotification({
        category: notifCategory,
        scope: 'user',
        targetDiscordId: uid,
        title:
          notifCategory === 'rank'
            ? `Rank Guild Naik · ${newTier}`
            : notifCategory === 'reputation'
              ? `Tingkatan Reputasi Naik · ${newTier}`
              : `Kenaikan Tier · ${newTier}`,
        message: `${tierKind} Anda meningkat dari ${oldTier} menjadi ${newTier}.${note ? ` ${String(note).slice(0, 180)}` : ''}`,
        badgeText: String(newTier || '').slice(0, 48),
        actorName: 'Amphoreus Oracle',
        linkPage: notifPage,
      }).catch(() => {});
    }

    const resolved = await resolveTargetChannel(client, 'tierUp', explicitChannelId);
    if (!resolved) return false;
    const { channel, guild } = resolved;

    const safeName = member?.displayName || displayName || username || 'Citizen';
    const safeUsername = member?.user?.username || username || safeName;
    const mention = uid ? `<@${uid}>` : `**${safeName}**`;
    const shouldMention =
      explicitMentionUser !== null ? Boolean(explicitMentionUser) : cfg.tierUpMentionUser !== false;
    const safeAvatar =
      filterPublicUrl(avatar) ||
      (typeof member?.displayAvatarURL === 'function'
        ? filterPublicUrl(member.displayAvatarURL({ size: 256, extension: 'png' }))
        : null);

    const templateContext = {
      guild,
      member,
      user: member?.user || null,
      channel: sourceChannel || channel,
      targetChannel: channel,
      botConfig: cfg,
      discordId: uid,
      username: safeUsername,
      displayName: safeName,
      userStats,
      extraVars: {
        tierKind,
        oldTier,
        newTier,
        note: note || '',
      },
    };

    const customTitle = renderDiscordTemplate(
      explicitTitleTemplate || cfg.tierUpTitleTemplate || 'Naik Tier · {newTier}',
      templateContext
    ).trim();
    const desc = renderDiscordTemplate(
      explicitMessageTemplate ||
        cfg.tierUpMessageTemplate ||
        'Pencapaian baru {user}! {tierKind} Anda naik dari {oldTier} menjadi {newTier} di {server}!',
      templateContext
    );

    const isGodPromotion = tierKind === 'GOD Hierarchy Tier';
    const formattedNewTier = isGodPromotion ? formatTierCrest(newTier, true) : `**${newTier}**`;
    const embedColor = isGodPromotion
      ? EMBED_COLORS.TERRACOTTA
      : tierKind === 'Reputation Tier'
        ? EMBED_COLORS.COBALT
        : EMBED_COLORS.LAUREL;

    const fields = [
      { name: '▸ Citizen', value: `${mention}\n(\`@${safeUsername}\`)`, inline: true },
      { name: '▸ Kategori Tier', value: `**${tierKind}**`, inline: true },
      { name: '▸ Kenaikan', value: `\`${oldTier}\` -> ${formattedNewTier}`, inline: true },
    ];
    if (note) {
      fields.push({ name: '◆ Catatan', value: `> *${String(note).slice(0, 240)}*`, inline: false });
    }

    const targetPage = isGodPromotion ? 'staff' : 'guild';
    const embed = createAmphoreusEmbed({
      section: isTest ? 'Tier Ascension (Simulasi)' : 'Tier Ascension',
      color: embedColor,
      title: customTitle || `Naik Tier · ${newTier}`,
      description: desc,
      fields,
      thumbnailUrl: safeAvatar,
      withLogoThumbnail: !safeAvatar,
      footerText: isTest
        ? 'Simulasi Notifikasi Naik Tier · Setting Bot'
        : 'Amphoreus Oracle · Notifikasi Kenaikan Tier',
      pagePath: uid && !isTest ? `profile/${uid}` : targetPage,
    });

    const links = [
      { label: isGodPromotion ? 'Lihat GOD Pantheon' : 'Buka Adventurer Guild', pagePath: targetPage },
      ...(uid && !isTest ? [{ label: 'Lihat Profil', pagePath: `profile/${uid}` }] : []),
    ];
    const row = buildWebLinkRow(links);

    await channel.send({
      content: shouldMention && uid ? `<@${uid}>` : undefined,
      embeds: [embed],
      ...(row ? { components: [row] } : {}),
      allowedMentions: { parse: ['users'] },
    });

    if (!isTest) {
      pushActivityPulse({
        type: 'boost',
        actor: safeName,
        tier: newTier,
        detail: `${tierKind}: ${oldTier} -> ${newTier}`,
        metric: newTier,
      });
    }
    return true;
  } catch (err) {
    console.error('[ProgressionNotifier] tierUp error:', err.message);
    return false;
  }
}
