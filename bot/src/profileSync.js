import { ChannelType, GatewayIntentBits } from 'discord.js';
import {
  db,
  FieldValue,
  GOD_TIERS,
  resolveGodIdentityFromRoleList,
  resolveMemberGodIdentity,
  TIER_ORDER,
} from './db.js';
import {
  addKnownBotIds,
  getActiveGuild,
  getBotConfig,
  getKnownBotIds,
  isGuildAuthorized,
  updateBotConfig,
} from './botConfigStore.js';
import { isHigherGodTier, notifyTierUp } from './progressionNotifier.js';

const SEARCH_PREFIXES = 'eariotnslcudpmhgbfywkvxzjq0123456789_-.!@#';
const presenceWriteCache = new Map();
const PRESENCE_ACTIVITY_THROTTLE_MS = 120_000;
const FULL_SYNC_INTERVAL_MS = 1_800_000; // 30 min background reconciliation; live events already sync immediately

function sameStringArray(a = [], b = []) {
  const left = Array.isArray(a) ? a : [];
  const right = Array.isArray(b) ? b : [];
  if (left.length !== right.length) return false;
  for (let i = 0; i < left.length; i += 1) {
    if (left[i] !== right[i]) return false;
  }
  return true;
}

function sameSimpleJson(a, b) {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

function hasLeaderboardProfileChanged(existing = {}, next = {}) {
  if (!existing?.discordId) return true;
  if ((existing.username || '') !== (next.username || '')) return true;
  if ((existing.displayName || '') !== (next.displayName || '')) return true;
  if ((existing.avatar || '') !== (next.avatar || '')) return true;
  if (Boolean(existing.isBot) !== Boolean(next.isBot)) return true;
  if ((existing.tier || 'Mortal') !== (next.tier || 'Mortal')) return true;
  if (Boolean(existing.hasGodRole) !== Boolean(next.hasGodRole)) return true;
  if (!sameStringArray(existing.discordRoleIds, next.discordRoleIds)) return true;
  if ((existing.joinedGuildAt || null) !== (next.joinedGuildAt || null)) return true;
  if ((existing.discordStatus || 'invisible') !== (next.discordStatus || 'invisible')) return true;
  if (next.discordActivity && (existing.discordActivity || '') !== next.discordActivity) return true;
  return false;
}

function hasStaffProfileChanged(existing = {}, next = {}) {
  if (!existing?.discordId) return true;
  if ((existing.name || '') !== (next.name || '')) return true;
  if ((existing.handle || '') !== (next.handle || '')) return true;
  if ((existing.avatar || '') !== (next.avatar || '')) return true;
  if ((existing.tier || 'Demigod') !== (next.tier || 'Demigod')) return true;
  if (Boolean(existing.hasGodRole) !== Boolean(next.hasGodRole)) return true;
  if (!sameStringArray(existing.discordRoleNames, next.discordRoleNames)) return true;
  if ((existing.title || '') !== (next.title || '')) return true;
  if ((existing.domain || '') !== (next.domain || '')) return true;
  if ((existing.joinedAt || null) !== (next.joinedAt || null)) return true;
  if ((existing.status || 'synced') !== (next.status || 'synced')) return true;
  if (Number(existing.order || 10) !== Number(next.order || 10)) return true;
  return false;
}

function isSnowflake(val) {
  return /^\d{17,22}$/.test(String(val || '').trim());
}

function normalizePresenceStatus(rawStatus, inVoice = false) {
  const s = String(rawStatus || '').toLowerCase().trim();
  if (s === 'online' || s === 'idle' || s === 'dnd') return s;
  if (s === 'offline' || s === 'invisible') return 'invisible';
  return inVoice ? 'online' : null;
}

function extractActivitySummary(presence) {
  const acts = presence?.activities;
  if (!Array.isArray(acts) || acts.length === 0) return '';
  const primary = acts.find((a) => a && a.type !== 4 && a.name) || acts[0];
  if (!primary) return '';
  if (primary.type === 4 && primary.state) return String(primary.state).slice(0, 80);
  return primary.name ? String(primary.name).slice(0, 80) : '';
}

export function getMemberAvatarUrl(member, userFallback = null) {
  if (member && typeof member.displayAvatarURL === 'function') {
    return member.displayAvatarURL({ size: 256, extension: 'png', forceStatic: false });
  }
  const u = member?.user || userFallback;
  if (u && typeof u.displayAvatarURL === 'function') {
    return u.displayAvatarURL({ size: 256, extension: 'png', forceStatic: false });
  }
  return null;
}

function resolveRawMemberAvatarUrl(guildId, rawMember) {
  const user = rawMember?.user;
  if (!user?.id) return '';
  if (rawMember?.avatar) {
    const ext = String(rawMember.avatar).startsWith('a_') ? 'gif' : 'png';
    return `https://cdn.discordapp.com/guilds/${guildId}/users/${user.id}/avatars/${rawMember.avatar}.${ext}?size=256`;
  }
  if (user.avatar) {
    const ext = String(user.avatar).startsWith('a_') ? 'gif' : 'png';
    return `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.${ext}?size=256`;
  }
  try {
    return `https://cdn.discordapp.com/embed/avatars/${Number(BigInt(user.id) >> 22n) % 6}.png`;
  } catch {
    return 'https://cdn.discordapp.com/embed/avatars/0.png';
  }
}

function buildRoleEntriesFromGuildCache(guild, roleIds = []) {
  const entries = [];
  for (const id of roleIds || []) {
    const cached = guild?.roles?.cache?.get(id);
    if (cached && cached.name !== '@everyone') {
      entries.push(cached);
    } else if (id) {
      entries.push({ id, name: '', position: 0 });
    }
  }
  return entries.sort((a, b) => (b.position || 0) - (a.position || 0));
}

function normalizeGuildMemberEntry(guild, member) {
  const roleEntries = [...(member.roles?.cache?.values() || [])]
    .filter((r) => r.name !== '@everyone')
    .sort((a, b) => (b.position || 0) - (a.position || 0));
  const inVoice = Boolean(guild.voiceStates?.cache?.get(member.id)?.channelId);
  return {
    id: member.id,
    username: member.user.username,
    displayName: member.displayName || member.user.globalName || member.user.username,
    avatar: getMemberAvatarUrl(member) || resolveRawMemberAvatarUrl(guild.id, { user: member.user }),
    isBot: Boolean(member.user?.bot),
    roleEntries,
    roleIds: roleEntries.map((r) => r.id),
    roleNames: roleEntries.map((r) => r.name).filter(Boolean),
    joinedAt: member.joinedAt ? member.joinedAt.toISOString() : null,
    presenceStatus: normalizePresenceStatus(member.presence?.status, inVoice),
    activitySummary: extractActivitySummary(member.presence),
    isGuildOwner: guild.ownerId === member.id,
  };
}

function normalizeRawMemberEntry(guild, rawMember) {
  const user = rawMember?.user;
  if (!user?.id) return null;
  const roleEntries = buildRoleEntriesFromGuildCache(guild, rawMember.roles);
  const inVoice = Boolean(guild.voiceStates?.cache?.get(user.id)?.channelId);
  return {
    id: user.id,
    username: user.username,
    displayName: rawMember.nick || user.global_name || user.username,
    avatar: resolveRawMemberAvatarUrl(guild.id, rawMember),
    isBot: Boolean(user.bot),
    roleEntries,
    roleIds: roleEntries.map((r) => r.id),
    roleNames: roleEntries.map((r) => r.name).filter(Boolean),
    joinedAt: rawMember.joined_at ? new Date(rawMember.joined_at).toISOString() : null,
    presenceStatus: inVoice ? 'online' : null,
    activitySummary: '',
    isGuildOwner: guild.ownerId === user.id,
  };
}

async function discoverAllGuildMembers(client, guild, extraKnownIds = []) {
  if (guild.roles.cache.size <= 1) {
    await guild.roles.fetch().catch(() => {});
  }

  const entryMap = new Map();
  const botIds = new Set();

  for (const [, role] of guild.roles.cache) {
    if (role.managed && role.tags?.botId) {
      botIds.add(role.tags.botId);
    }
  }

  const hasMembersIntent = Boolean(client?.options?.intents?.has?.(GatewayIntentBits.GuildMembers));
  const hasPresencesIntent = Boolean(client?.options?.intents?.has?.(GatewayIntentBits.GuildPresences));
  if (hasMembersIntent) {
    const fetchedMembers = await guild.members
      .fetch(hasPresencesIntent ? { withPresences: true } : undefined)
      .catch(() => guild.members.cache);
    for (const [, m] of fetchedMembers) {
      const entry = normalizeGuildMemberEntry(guild, m);
      entryMap.set(entry.id, entry);
      if (entry.isBot) botIds.add(entry.id);
    }
  } else {
    for (const [, m] of guild.members.cache) {
      const entry = normalizeGuildMemberEntry(guild, m);
      entryMap.set(entry.id, entry);
      if (entry.isBot) botIds.add(entry.id);
    }
  }

  const targetCount = Number(guild.memberCount) || 0;
  // Fallback REST member discovery when Privileged Server Members Intent is off
  if (entryMap.size < Math.max(1, targetCount - 2)) {
    for (const ch of SEARCH_PREFIXES) {
      if (targetCount > 0 && entryMap.size >= targetCount) break;
      try {
        const list = await client.rest.get(
          `/guilds/${guild.id}/members/search?query=${encodeURIComponent(ch)}&limit=1000`
        );
        if (Array.isArray(list)) {
          for (const raw of list) {
            if (!raw?.user?.id || entryMap.has(raw.user.id)) continue;
            const entry = normalizeRawMemberEntry(guild, raw);
            if (entry) {
              entryMap.set(entry.id, entry);
              if (entry.isBot) botIds.add(entry.id);
            }
          }
        }
      } catch (err) {
        if (err?.status === 429 && err?.retryAfter) {
          await new Promise((r) => setTimeout(r, err.retryAfter * 1000 + 50));
        }
      }
    }

    // Collect additional user IDs from audit logs, active voice rooms, and existing MongoDB records
    const candidateIds = new Set(extraKnownIds.filter(isSnowflake));
    for (const [uid] of guild.voiceStates.cache) {
      if (isSnowflake(uid)) candidateIds.add(uid);
    }
    try {
      const audit = await client.rest.get(`/guilds/${guild.id}/audit-logs?limit=100`);
      for (const u of audit?.users || []) {
        if (isSnowflake(u?.id)) candidateIds.add(u.id);
      }
    } catch {
      // Optional audit log permission fallback
    }

    for (const uid of candidateIds) {
      if (entryMap.has(uid)) continue;
      const raw = await client.rest.get(`/guilds/${guild.id}/members/${uid}`).catch(() => null);
      if (raw?.user?.id) {
        const entry = normalizeRawMemberEntry(guild, raw);
        if (entry) {
          entryMap.set(entry.id, entry);
          if (entry.isBot) botIds.add(entry.id);
        }
      }
    }
  }

  addKnownBotIds(botIds);
  return { entries: [...entryMap.values()], entryMap, discoveredBotCount: botIds.size };
}

export async function syncSingleMemberProfile(member, client = null) {
  if (!member || member.user?.bot) return null;
  const cfg = getBotConfig();
  if (!isGuildAuthorized(member.guild?.id)) return null;

  const entry = normalizeGuildMemberEntry(member.guild, member);
  const { tier, hasGodRole, isGod } = resolveMemberGodIdentity(member, cfg.roles);

  const lbRef = db.collection('leaderboard').doc(entry.id);
  const lbSnap = await lbRef.get();
  const existing = lbSnap.exists ? lbSnap.data() : {};
  const previousTier = existing.tier || 'Mortal';

  const lbPayload = {
    discordId: entry.id,
    username: entry.username,
    displayName: entry.displayName,
    avatar: entry.avatar || existing.avatar || '',
    isBot: false,
    tier,
    hasGodRole,
    discordRoleIds: entry.roleIds,
    chatXp: existing.chatXp ?? Math.round((existing.xp || 0) * 0.56),
    voiceXp: existing.voiceXp ?? Math.max(0, (existing.xp || 0) - Math.round((existing.xp || 0) * 0.56)),
    xp: existing.xp || 0,
    level: existing.level || 1,
    messages: existing.messages || 0,
    voiceMinutes: existing.voiceMinutes || 0,
    streakDays: Number(existing.streakDays) || 0,
    favoriteGame: existing.favoriteGame || 'Amphoreus',
    joinedGuildAt: entry.joinedAt || existing.joinedGuildAt || null,
    discordStatus: entry.presenceStatus || existing.discordStatus || 'invisible',
    ...(entry.activitySummary ? { discordActivity: entry.activitySummary } : {}),
  };

  if (hasLeaderboardProfileChanged(existing, lbPayload)) {
    await lbRef.set(
      {
        ...lbPayload,
        updatedAt: existing.updatedAt || new Date().toISOString(),
        _serverSyncedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
  }

  const staffRef = db.collection('staff').doc(entry.id);
  const existingStaffSnap = await staffRef.get();
  const existingStaff = existingStaffSnap.exists ? existingStaffSnap.data() : {};
  const isManualGod = Boolean(existingStaff?.manualAppoint);
  if (isGod || GOD_TIERS.includes(tier) || isManualGod) {
    const resolvedTier = isGod || GOD_TIERS.includes(tier) ? tier : existingStaff.tier || 'Demigod';
    const staffPayload = {
      id: entry.id,
      discordId: entry.id,
      name: entry.displayName,
      handle: `@${entry.username}`,
      avatar: entry.avatar || existingStaff.avatar || '',
      tier: resolvedTier,
      hasGodRole: Boolean(hasGodRole || isManualGod),
      discordRoleNames: entry.roleNames,
      title:
        existingStaff.title && !existingStaff.title.endsWith('Steward')
          ? existingStaff.title
          : `${resolvedTier} · Discord GOD`,
      domain:
        existingStaff.domain && existingStaff.domain !== 'Community Stewardship'
          ? existingStaff.domain
          : member.guild?.name || 'Amphoreus Universe',
      joinedAt: entry.joinedAt || existingStaff.joinedAt || null,
      status: entry.presenceStatus || existingStaff.status || 'synced',
      order: TIER_ORDER[resolvedTier] || 10,
    };
    if (hasStaffProfileChanged(existingStaff, staffPayload)) {
      await staffRef.set(
        {
          ...staffPayload,
          _serverSyncedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
    }
  } else if (existingStaffSnap.exists) {
    // Automatically remove from GOD roster if role was revoked in Discord
    await staffRef.delete().catch(() => {});
  }

  const resolvedClient = client || member.client;
  if (resolvedClient && existing?.discordId && isHigherGodTier(previousTier, tier)) {
    notifyTierUp(resolvedClient, {
      member,
      discordId: entry.id,
      username: entry.username,
      displayName: entry.displayName,
      avatar: entry.avatar,
      tierKind: 'GOD Hierarchy Tier',
      oldTier: previousTier,
      newTier: tier,
      note: 'Kenaikan tatanan role Dewan GOD pada server Discord.',
    }).catch(() => {});
  }

  return { discordId: entry.id, username: entry.username, displayName: entry.displayName, tier, hasGodRole };
}

export async function syncMemberByDiscordId(client, discordId) {
  const uid = String(discordId || '').trim();
  if (!isSnowflake(uid)) return null;
  const guild = getActiveGuild(client);
  if (!guild) return null;
  const member = await guild.members.fetch(uid).catch(() => null);
  if (!member) return null;
  return syncSingleMemberProfile(member, client);
}

async function collectGuildChannelAndRoleMetadata(guild, { forceFetch = false, client = null } = {}) {
  if (!guild) {
    return {
      availableChannels: [],
      availableVoiceChannels: [],
      availableCategories: [],
      availableRoles: [],
      availableEmojis: [],
    };
  }

  if (forceFetch || guild.channels.cache.size === 0) {
    await guild.channels.fetch().catch(() => {});
  }
  if (forceFetch || guild.roles.cache.size === 0) {
    await guild.roles.fetch().catch(() => {});
  }
  if (forceFetch || guild.emojis.cache.size === 0) {
    await guild.emojis.fetch().catch(() => {});
  }
  if (client?.application?.emojis?.fetch && (forceFetch || client.application.emojis.cache.size === 0)) {
    await client.application.emojis.fetch().catch(() => {});
  }

  const allChannels = [...guild.channels.cache.values()];

  const availableChannels = allChannels
    .filter((ch) => ch.isTextBased() && !ch.isThread() && !ch.isVoiceBased())
    .sort((a, b) => (a.rawPosition ?? 0) - (b.rawPosition ?? 0))
    .map((ch) => ({ id: ch.id, name: ch.name, parentId: ch.parentId || '' }))
    .slice(0, 200);

  const availableVoiceChannels = allChannels
    .filter((ch) => ch.isVoiceBased())
    .sort((a, b) => (a.rawPosition ?? 0) - (b.rawPosition ?? 0))
    .map((ch) => ({ id: ch.id, name: ch.name, parentId: ch.parentId || '' }))
    .slice(0, 100);

  const availableCategories = allChannels
    .filter((ch) => ch.type === ChannelType.GuildCategory)
    .sort((a, b) => (a.rawPosition ?? 0) - (b.rawPosition ?? 0))
    .map((ch) => ({ id: ch.id, name: ch.name }))
    .slice(0, 80);

  const availableRoles = [...guild.roles.cache.values()]
    .filter((r) => r.name !== '@everyone' && !r.managed)
    .sort((a, b) => (b.position || 0) - (a.position || 0))
    .map((r) => ({ id: r.id, name: r.name }))
    .slice(0, 120);

  const emojiMap = new Map();
  const pushSyncedEmoji = (em, source = 'discord') => {
    if (!em?.id || !em?.name) return;
    const eid = String(em.id);
    if (emojiMap.has(eid)) return;
    const animated = Boolean(em.animated);
    const name = String(em.name);
    emojiMap.set(eid, {
      id: eid,
      name,
      animated,
      mention: animated ? `<a:${name}:${eid}>` : `<:${name}:${eid}>`,
      url:
        typeof em.imageURL === 'function'
          ? em.imageURL({ extension: animated ? 'gif' : 'png', size: 128 })
          : `https://cdn.discordapp.com/emojis/${eid}.${animated ? 'gif' : 'png'}?size=128`,
      source,
    });
  };

  for (const em of guild.emojis.cache.values()) {
    pushSyncedEmoji(em, 'discord');
  }
  if (client?.application?.emojis?.cache) {
    for (const em of client.application.emojis.cache.values()) {
      pushSyncedEmoji(em, 'app');
    }
  }
  const availableEmojis = [...emojiMap.values()].slice(0, 250);

  return {
    availableChannels,
    availableVoiceChannels,
    availableCategories,
    availableRoles,
    availableEmojis,
  };
}

export async function syncGuildChannelsAndRoles(client, guildOverride = null, { forceFetch = false, ignoreAuth = false } = {}) {
  const cfg = getBotConfig();
  const guild = guildOverride || getActiveGuild(client);
  if (!guild) return null;
  if (!ignoreAuth && (!cfg.connected || !isGuildAuthorized(guild.id))) {
    return null;
  }

  const {
    availableChannels,
    availableVoiceChannels,
    availableCategories,
    availableRoles,
    availableEmojis,
  } = await collectGuildChannelAndRoleMetadata(guild, { forceFetch, client });

  const knownBots = [...getKnownBotIds()];
  const cfgChanged =
    cfg.activeGuildId !== guild.id ||
    cfg.activeGuildName !== guild.name ||
    !sameStringArray(cfg.knownBotIds || [], knownBots) ||
    !sameSimpleJson(cfg.availableChannels || [], availableChannels) ||
    !sameSimpleJson(cfg.availableVoiceChannels || [], availableVoiceChannels) ||
    !sameSimpleJson(cfg.availableCategories || [], availableCategories) ||
    !sameSimpleJson(cfg.availableRoles || [], availableRoles) ||
    !sameSimpleJson(cfg.availableEmojis || [], availableEmojis);

  if (cfgChanged) {
    await updateBotConfig({
      activeGuildId: guild.id,
      activeGuildName: guild.name,
      knownBotIds: knownBots,
      availableChannels,
      availableVoiceChannels,
      availableCategories,
      availableRoles,
      availableEmojis,
    });
  }

  return {
    changed: cfgChanged,
    channelsCount: availableChannels.length,
    voiceCount: availableVoiceChannels.length,
    categoriesCount: availableCategories.length,
    rolesCount: availableRoles.length,
    emojisCount: availableEmojis.length,
  };
}

export async function syncGuildProfiles(client, explicitGuild = null) {
  const cfg = getBotConfig();
  const guild = explicitGuild || getActiveGuild(client);
  if (!guild) {
    return { syncedMembers: 0, syncedGods: 0, botCount: 0, humanCount: 0, channelsCount: 0, rolesCount: 0, guildName: 'None' };
  }

  const [existingLb, existingAdv, existingStaff] = await Promise.all([
    db.collection('leaderboard').get(),
    db.collection('adventurers').get(),
    db.collection('staff').get(),
  ]);

  const lbMap = new Map();
  const staffMap = new Map();
  const trackedMemberIds = new Set();

  existingLb.forEach((docSnap) => {
    lbMap.set(docSnap.id, docSnap.data());
    if (isSnowflake(docSnap.id)) trackedMemberIds.add(docSnap.id);
  });
  existingAdv.forEach((docSnap) => {
    if (isSnowflake(docSnap.id)) trackedMemberIds.add(docSnap.id);
  });
  existingStaff.forEach((docSnap) => {
    staffMap.set(docSnap.id, docSnap.data());
    if (isSnowflake(docSnap.id)) trackedMemberIds.add(docSnap.id);
  });

  const { entries, entryMap, discoveredBotCount } = await discoverAllGuildMembers(client, guild, [
    ...trackedMemberIds,
  ]);

  let batch = db.batch();
  let ops = 0;
  let syncedMembers = 0;
  let syncedGods = 0;
  const activeGodIds = new Set();

  const commitIfFull = async () => {
    if (ops >= 400) {
      await batch.commit();
      batch = db.batch();
      ops = 0;
    }
  };

  for (const entry of entries) {
    if (entry.isBot) continue;

    const { tier, hasGodRole, isGod } = resolveGodIdentityFromRoleList(
      entry.roleEntries,
      cfg.roles,
      entry.isGuildOwner
    );

    const existing = lbMap.get(entry.id) || {};
    const nextLbPayload = {
      discordId: entry.id,
      username: entry.username,
      displayName: entry.displayName,
      avatar: entry.avatar || existing.avatar || '',
      isBot: false,
      tier,
      hasGodRole,
      discordRoleIds: entry.roleIds,
      chatXp: existing.chatXp ?? Math.round((existing.xp || 0) * 0.56),
      voiceXp: existing.voiceXp ?? Math.max(0, (existing.xp || 0) - Math.round((existing.xp || 0) * 0.56)),
      xp: existing.xp || 0,
      level: existing.level || 1,
      messages: existing.messages || 0,
      voiceMinutes: existing.voiceMinutes || 0,
      streakDays: Number(existing.streakDays) || 0,
      favoriteGame: existing.favoriteGame || 'Amphoreus',
      joinedGuildAt: entry.joinedAt || existing.joinedGuildAt || null,
      discordStatus: entry.presenceStatus || existing.discordStatus || 'invisible',
      ...(entry.activitySummary ? { discordActivity: entry.activitySummary } : {}),
    };
    syncedMembers += 1;

    if (hasLeaderboardProfileChanged(existing, nextLbPayload)) {
      const lbRef = db.collection('leaderboard').doc(entry.id);
      batch.set(
        lbRef,
        {
          ...nextLbPayload,
          updatedAt: existing.updatedAt || new Date().toISOString(),
          _serverSyncedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
      ops += 1;
      await commitIfFull();

      if (existing?.discordId && isHigherGodTier(existing.tier || 'Mortal', tier)) {
        notifyTierUp(client, {
          discordId: entry.id,
          username: entry.username,
          displayName: entry.displayName,
          avatar: entry.avatar,
          tierKind: 'GOD Hierarchy Tier',
          oldTier: existing.tier || 'Mortal',
          newTier: tier,
          note: 'Kenaikan tatanan role Dewan GOD pada server Discord.',
        }).catch(() => {});
      }
    }

    const prevStaff = staffMap.get(entry.id) || {};
    const isManualGod = Boolean(prevStaff.manualAppoint);
    if (isGod || GOD_TIERS.includes(tier) || isManualGod) {
      const resolvedTier = isGod || GOD_TIERS.includes(tier) ? tier : prevStaff.tier || 'Demigod';
      syncedGods += 1;
      activeGodIds.add(entry.id);
      const nextStaffPayload = {
        id: entry.id,
        discordId: entry.id,
        name: entry.displayName,
        handle: `@${entry.username}`,
        avatar: entry.avatar || prevStaff.avatar || '',
        tier: resolvedTier,
        hasGodRole: Boolean(hasGodRole || isManualGod),
        discordRoleNames: entry.roleNames,
        title:
          prevStaff.title && !prevStaff.title.endsWith('Steward')
            ? prevStaff.title
            : `${resolvedTier} · Discord GOD`,
        domain:
          prevStaff.domain && prevStaff.domain !== 'Community Stewardship'
            ? prevStaff.domain
            : guild.name,
        joinedAt: entry.joinedAt || prevStaff.joinedAt || null,
        status: entry.presenceStatus || prevStaff.status || 'synced',
        order: TIER_ORDER[resolvedTier] || 10,
      };
      if (hasStaffProfileChanged(prevStaff, nextStaffPayload)) {
        const staffRef = db.collection('staff').doc(entry.id);
        batch.set(
          staffRef,
          {
            ...nextStaffPayload,
            _serverSyncedAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
        ops += 1;
        await commitIfFull();
      }
    }
  }

  // Remove dummy/bot entries or members whose GOD role was removed on Discord (keep manualAppoint entries)
  if (entries.length > 0) {
    const knownBots = getKnownBotIds();
    for (const [lbDocId] of lbMap) {
      if (!isSnowflake(lbDocId) || knownBots.has(lbDocId) || entryMap.get(lbDocId)?.isBot) {
        batch.delete(db.collection('leaderboard').doc(lbDocId));
        ops += 1;
        await commitIfFull();
      }
    }
    for (const [staffDocId, staffData] of staffMap) {
      if (
        !isSnowflake(staffDocId) ||
        (!staffData?.manualAppoint && entryMap.has(staffDocId) && !activeGodIds.has(staffDocId))
      ) {
        batch.delete(db.collection('staff').doc(staffDocId));
        ops += 1;
        await commitIfFull();
      }
    }
  }

  if (ops > 0) {
    await batch.commit();
  }

  const metaRes = await syncGuildChannelsAndRoles(client, guild, {
    forceFetch: true,
    ignoreAuth: true,
  });

  const humanCount = entries.filter((e) => !e.isBot).length;
  return {
    syncedMembers,
    syncedGods,
    botCount: discoveredBotCount,
    humanCount,
    channelsCount: metaRes?.channelsCount || 0,
    rolesCount: metaRes?.rolesCount || 0,
    guildName: guild.name,
  };
}

export function registerProfileSyncListeners(client) {
  let metadataSyncTimer = null;
  const scheduleChannelRoleSync = (guild, delayMs = 1000) => {
    if (!guild?.id) return;
    const cfg = getBotConfig();
    if (!cfg.connected || !isGuildAuthorized(guild.id)) return;
    if (metadataSyncTimer) clearTimeout(metadataSyncTimer);
    metadataSyncTimer = setTimeout(() => {
      metadataSyncTimer = null;
      syncGuildChannelsAndRoles(client, guild, { forceFetch: false }).catch((err) => {
        console.error('[ProfileSync] Realtime channel/role sync error:', err.message);
      });
    }, delayMs);
  };

  const onChannelCreate = (channel) => scheduleChannelRoleSync(channel?.guild);
  const onChannelDelete = (channel) => scheduleChannelRoleSync(channel?.guild);
  const onChannelUpdate = (oldCh, newCh) => {
    if (!newCh?.guild) return;
    if (
      oldCh?.name !== newCh?.name ||
      oldCh?.parentId !== newCh?.parentId ||
      oldCh?.type !== newCh?.type ||
      oldCh?.rawPosition !== newCh?.rawPosition
    ) {
      scheduleChannelRoleSync(newCh.guild);
    }
  };
  const onRoleCreate = (role) => scheduleChannelRoleSync(role?.guild);
  const onRoleDelete = (role) => scheduleChannelRoleSync(role?.guild);
  const onRoleUpdate = (oldRole, newRole) => {
    if (!newRole?.guild) return;
    if (
      oldRole?.name !== newRole?.name ||
      oldRole?.position !== newRole?.position ||
      oldRole?.managed !== newRole?.managed
    ) {
      scheduleChannelRoleSync(newRole.guild);
    }
  };

  const onEmojiCreate = (emoji) => scheduleChannelRoleSync(emoji?.guild);
  const onEmojiDelete = (emoji) => scheduleChannelRoleSync(emoji?.guild);
  const onEmojiUpdate = (_oldEm, newEm) => scheduleChannelRoleSync(newEm?.guild);

  client.on('channelCreate', onChannelCreate);
  client.on('channelDelete', onChannelDelete);
  client.on('channelUpdate', onChannelUpdate);
  client.on('roleCreate', onRoleCreate);
  client.on('roleDelete', onRoleDelete);
  client.on('roleUpdate', onRoleUpdate);
  client.on('emojiCreate', onEmojiCreate);
  client.on('emojiDelete', onEmojiDelete);
  client.on('emojiUpdate', onEmojiUpdate);

  const onMemberAdd = async (member) => {
    try {
      const cfg = getBotConfig();
      if (!cfg.connected || !cfg.autoSyncAvatars) return;
      await syncSingleMemberProfile(member, client);
    } catch (err) {
      console.error('[ProfileSync] guildMemberAdd error:', err.message);
    }
  };

  const onMemberRemove = async (member) => {
    try {
      await db.collection('staff').doc(member.id).delete().catch(() => {});
    } catch {
      // Non-blocking cleanup
    }
  };

  const onMemberUpdate = async (_oldMember, newMember) => {
    try {
      const cfg = getBotConfig();
      if (!cfg.connected || !cfg.autoSyncAvatars) return;
      await syncSingleMemberProfile(newMember, client);
    } catch (err) {
      console.error('[ProfileSync] guildMemberUpdate error:', err.message);
    }
  };

  const onUserUpdate = async (_oldUser, newUser) => {
    try {
      const cfg = getBotConfig();
      if (!cfg.connected || !cfg.autoSyncAvatars) return;
      const guild = getActiveGuild(client);
      if (!guild) return;
      const member = await guild.members.fetch(newUser.id).catch(() => null);
      if (member) await syncSingleMemberProfile(member, client);
    } catch (err) {
      console.error('[ProfileSync] userUpdate error:', err.message);
    }
  };

  const onPresenceUpdate = async (oldPresence, newPresence) => {
    try {
      const member = newPresence?.member;
      if (!member || member.user?.bot) return;
      const cfg = getBotConfig();
      if (!cfg.connected || !isGuildAuthorized(member.guild?.id)) return;

      const inVoice = Boolean(member.guild?.voiceStates?.cache?.get(member.id)?.channelId);
      const nextStatus = normalizePresenceStatus(newPresence?.status, inVoice) || 'invisible';
      const prevStatus = normalizePresenceStatus(oldPresence?.status, inVoice);
      const nextActivity = extractActivitySummary(newPresence);
      const prevActivity = extractActivitySummary(oldPresence);

      if (prevStatus === nextStatus && prevActivity === nextActivity) return;

      const cachedPresence = presenceWriteCache.get(member.id);
      const nowMs = Date.now();
      const statusChanged = !cachedPresence ? prevStatus !== nextStatus : cachedPresence.status !== nextStatus;
      const activityChanged = !cachedPresence ? prevActivity !== nextActivity : cachedPresence.activity !== nextActivity;

      if (!statusChanged) {
        if (!activityChanged) return;
        if (cachedPresence && nowMs - cachedPresence.writtenAt < PRESENCE_ACTIVITY_THROTTLE_MS) {
          return;
        }
      }

      presenceWriteCache.set(member.id, {
        status: nextStatus,
        activity: nextActivity,
        writtenAt: nowMs,
      });

      const { isGod } = resolveMemberGodIdentity(member, cfg.roles);
      const writes = [
        db
          .collection('leaderboard')
          .doc(member.id)
          .set(
            {
              discordId: member.id,
              discordStatus: nextStatus,
              discordActivity: nextActivity,
              _serverSyncedAt: FieldValue.serverTimestamp(),
            },
            { merge: true }
          ),
      ];

      if (isGod) {
        writes.push(
          db
            .collection('staff')
            .doc(member.id)
            .set(
              {
                status: nextStatus,
                discordActivity: nextActivity,
                _serverSyncedAt: FieldValue.serverTimestamp(),
              },
              { merge: true }
            )
        );
      }

      await Promise.all(writes);
    } catch {
      // Non-blocking presence update
    }
  };

  client.on('guildMemberAdd', onMemberAdd);
  client.on('guildMemberRemove', onMemberRemove);
  client.on('guildMemberUpdate', onMemberUpdate);
  client.on('userUpdate', onUserUpdate);
  client.on('presenceUpdate', onPresenceUpdate);

  const interval = setInterval(() => {
    const cfg = getBotConfig();
    if (!cfg.connected) return;
    if (cfg.autoSyncAvatars) {
      syncGuildProfiles(client).catch((err) =>
        console.error('[ProfileSync] periodic sync error:', err.message)
      );
    } else {
      syncGuildChannelsAndRoles(client, null, { forceFetch: true }).catch((err) =>
        console.error('[ProfileSync] periodic channel/role sync error:', err.message)
      );
    }
  }, FULL_SYNC_INTERVAL_MS);

  return () => {
    clearInterval(interval);
    if (metadataSyncTimer) clearTimeout(metadataSyncTimer);
    client.off('channelCreate', onChannelCreate);
    client.off('channelDelete', onChannelDelete);
    client.off('channelUpdate', onChannelUpdate);
    client.off('roleCreate', onRoleCreate);
    client.off('roleDelete', onRoleDelete);
    client.off('roleUpdate', onRoleUpdate);
    client.off('emojiCreate', onEmojiCreate);
    client.off('emojiDelete', onEmojiDelete);
    client.off('emojiUpdate', onEmojiUpdate);
    client.off('guildMemberAdd', onMemberAdd);
    client.off('guildMemberRemove', onMemberRemove);
    client.off('guildMemberUpdate', onMemberUpdate);
    client.off('userUpdate', onUserUpdate);
    client.off('presenceUpdate', onPresenceUpdate);
  };
}
