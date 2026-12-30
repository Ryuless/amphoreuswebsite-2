import { db, DEFAULT_AMPHOREUS_ROLE_IDS, FieldValue } from './db.js';

const DEFAULT_CONFIG = {
  connected: true,
  activeGuildId: process.env.DISCORD_GUILD_ID || '1518974724607053937',
  activeGuildName: 'Amphoreus Universe',
  websiteUrl: process.env.WEBSITE_URL || 'https://amphoreus-site.vercel.app',
  botPresenceText: 'Amphoreus Universe | /website',
  xpEnabled: true,
  xpMultiplier: 1,
  chatXpMin: 15,
  chatXpMax: 25,
  chatCooldownSeconds: 45,
  voiceXpPerMinute: 12,
  autoSyncAvatars: true,
  autoPostOutbox: true,
  announcementMentionTarget: 'everyone',

  // Activity detection scope (restrict chat/voice XP & stats to selected channels/categories)
  activityScopeEnabled: false,
  activityTargets: [],

  welcomeMessageEnabled: true,
  welcomeBotMode: 'detect_and_tag',
  welcomeMessageTemplate:
    'Welcome {user} to {server}! You are Citizen #{memberCount}. Account detected: {accountType}.',

  greetingMessageEnabled: true,
  greetingBotMode: 'ignore_bots',
  greetingAsEmbed: false,
  greetingMessageTemplate:
    'Halo {user}, selamat datang di {server}! Kamu adalah member ke-{humanCount}, yuk kenalan dan ngobrol bareng member lain di {channel}!',

  goodbyeMessageEnabled: true,
  goodbyeBotMode: 'ignore_bots',
  goodbyeMessageTemplate:
    '{username} ({accountType}) has departed from {server}. Remaining citizens: {memberCount}.',

  boostHighlightEnabled: true,
  boostTagGodStaff: true,
  boostBonusXp: 500,
  boostMessageTemplate:
    '{user} ({roleOrder}) just boosted {server}! Server Boost Level {boostTier} ({boostCount} total boosts).',

  // Level & Tier Up Notification (Separate Channels & Customizable Texts)
  levelUpNotifyEnabled: true,
  levelUpMentionUser: true,
  levelUpTitleTemplate: 'Naik Level · LV.{oldLevel} -> LV.{newLevel}',
  levelUpMessageTemplate:
    'Selamat {user}, Anda naik ke Level {newLevel} ({totalXp} XP) di {server}!',

  tierUpNotifyEnabled: true,
  tierUpMentionUser: true,
  tierUpTitleTemplate: 'Naik Tier · {newTier}',
  tierUpMessageTemplate:
    'Pencapaian baru {user}! {tierKind} Anda naik dari {oldTier} menjadi {newTier} di {server}!',

  // Quest Completion Notification (Daily & Weekly)
  questNotifyEnabled: true,
  questNotifyMentionUser: true,
  questNotifyDelivery: 'dm_first',

  // Website Live Chat -> Discord DM Notification
  chatDmNotifyEnabled: true,
  chatDmIncludePreview: true,
  chatDmRespectUserMute: true,
  chatDmCooldownSeconds: 60,
  chatDmTemplate:
    'Halo {receiver}, Anda menerima pesan baru di Website Live Chat dari {sender}.',

  // Auto-role per Adventurer Guild Rank (F -> SSS)
  rankRoleSyncEnabled: true,
  rankRoleExclusive: true,
  rankRoles: {
    F: '',
    E: '',
    D: '',
    C: '',
    B: '',
    A: '',
    S: '',
    SS: '',
    SSS: '',
  },

  // Adventurer Guild Registration via Discord Message Reaction
  reactionRegisterEnabled: false,
  reactionRegisterFlow: 'interactive',
  reactionRegisterAnyEmoji: false,
  guildRegistrationMessageId: '',
  guildRegistrationEmoji: 'check',
  reactionDefaultRace: 'Human',
  reactionDefaultClass: 'Swordman',
  reactionRegisterTitle: 'Pendaftaran Amphoreus Adventurer Guild',
  reactionRegisterDescription:
    'Berikan reaction pada pesan ini untuk mendaftar ke Amphoreus Adventurer Guild, memilih Ras & Class, dan mendapatkan Role Rank awal secara otomatis.',

  autoRoleMemberId: '',

  shopDiscounts: {
    mode: 'none',
    globalAllPct: 0,
    globalItemPct: 0,
    globalCosmeticPct: 0,
    globalPackagePct: 0,
    overrides: {},
  },

  channels: {
    announcements: process.env.CHANNEL_ANNOUNCEMENTS || '',
    events: process.env.CHANNEL_EVENTS || '',
    agenda: process.env.CHANNEL_AGENDA || '',
    gallery: process.env.CHANNEL_GALLERY || '',
    welcome: process.env.CHANNEL_WELCOME || '',
    greeting: process.env.CHANNEL_GREETING || '',
    goodbye: process.env.CHANNEL_GOODBYE || '',
    boostHighlight: process.env.CHANNEL_BOOST_HIGHLIGHT || '',
    levelUp: process.env.CHANNEL_LEVEL_UP || '',
    tierUp: process.env.CHANNEL_TIER_UP || '',
    questNotify: process.env.CHANNEL_QUEST_NOTIFY || '',
    guildRegistration: process.env.CHANNEL_GUILD_REGISTER || '',
    botLogs: process.env.CHANNEL_BOT_LOGS || '',
  },
  roles: {
    GOD: process.env.ROLE_GOD_ID || DEFAULT_AMPHOREUS_ROLE_IDS.GOD,
    Primodial: process.env.ROLE_PRIMODIAL_ID || DEFAULT_AMPHOREUS_ROLE_IDS.Primodial,
    Titan: process.env.ROLE_TITAN_ID || DEFAULT_AMPHOREUS_ROLE_IDS.Titan,
    Olimpus: process.env.ROLE_OLIMPUS_ID || DEFAULT_AMPHOREUS_ROLE_IDS.Olimpus,
    Demigod: process.env.ROLE_DEMIGOD_ID || DEFAULT_AMPHOREUS_ROLE_IDS.Demigod,
  },
  availableEmojis: [],
  staffEmojis: [],
};

let runtimeConfig = structuredClone(DEFAULT_CONFIG);
const discoveredBotIds = new Set();
let onConfigUpdateCallback = null;

export function setOnBotConfigUpdate(fn) {
  onConfigUpdateCallback = typeof fn === 'function' ? fn : null;
}

export function addKnownBotIds(ids = []) {
  for (const id of ids) {
    if (/^\d{17,22}$/.test(String(id || '').trim())) {
      discoveredBotIds.add(String(id).trim());
    }
  }
}

export function getKnownBotIds() {
  return discoveredBotIds;
}

export async function preloadBotConfig() {
  try {
    const snap = await db.collection('system').doc('botConfig').get();
    if (snap.exists) {
      const data = snap.data();
      if (Array.isArray(data?.knownBotIds)) {
        addKnownBotIds(data.knownBotIds);
      }
      runtimeConfig = {
        ...DEFAULT_CONFIG,
        ...data,
        channels: { ...DEFAULT_CONFIG.channels, ...(data.channels || {}) },
        roles: mergeNonEmptyRoles(DEFAULT_CONFIG.roles, data.roles),
        rankRoles: mergeRankRoles(DEFAULT_CONFIG.rankRoles, data.rankRoles),
        shopDiscounts: mergeShopDiscounts(DEFAULT_CONFIG.shopDiscounts, data.shopDiscounts),
        activityTargets: Array.isArray(data?.activityTargets) ? data.activityTargets : [],
        availableEmojis: Array.isArray(data?.availableEmojis) ? data.availableEmojis : [],
        staffEmojis: Array.isArray(data?.staffEmojis) ? data.staffEmojis : [],
      };
    }
  } catch {
    // Fallback to DEFAULT_CONFIG on transient read error
  }
  return runtimeConfig;
}

function mergeShopDiscounts(baseDiscounts, incoming = {}) {
  const src = incoming && typeof incoming === 'object' ? incoming : {};
  const validModes = new Set(['none', 'all_global', 'category_global']);
  const clamp = (v) => Math.max(0, Math.min(90, Math.round(Number(v) || 0)));
  const cleanOverrides = {};
  for (const [k, v] of Object.entries(src.overrides || {})) {
    if (k && v !== '' && v !== null && v !== undefined && Number.isFinite(Number(v))) {
      cleanOverrides[k] = clamp(v);
    }
  }
  return {
    ...baseDiscounts,
    mode: validModes.has(src.mode) ? src.mode : baseDiscounts.mode,
    globalAllPct: clamp(src.globalAllPct),
    globalItemPct: clamp(src.globalItemPct),
    globalCosmeticPct: clamp(src.globalCosmeticPct),
    globalPackagePct: clamp(src.globalPackagePct),
    overrides: cleanOverrides,
  };
}

function mergeNonEmptyRoles(baseRoles, incomingRoles = {}) {
  const merged = { ...baseRoles };
  for (const [key, val] of Object.entries(incomingRoles || {})) {
    if (typeof val === 'string' && val.trim()) {
      merged[key] = val.trim();
    }
  }
  return merged;
}

function mergeRankRoles(baseRankRoles, incoming = {}) {
  const merged = { ...baseRankRoles };
  for (const [key, val] of Object.entries(incoming || {})) {
    if (key in baseRankRoles && typeof val === 'string') {
      merged[key] = val.trim();
    }
  }
  return merged;
}

export function getBotConfig() {
  return runtimeConfig;
}

export function getSiteUrl() {
  return (runtimeConfig.websiteUrl || process.env.WEBSITE_URL || 'https://amphoreus-site.vercel.app').replace(/\/+$/, '');
}

export function isPublicDiscordUrl(rawUrl) {
  try {
    const parsed = new URL(String(rawUrl || ''));
    if (!['http:', 'https:'].includes(parsed.protocol)) return false;
    const host = parsed.hostname.toLowerCase();
    return host !== 'localhost' && host !== '127.0.0.1' && host !== '0.0.0.0' && !host.endsWith('.local');
  } catch {
    return false;
  }
}

export function getPublicSiteUrl() {
  const url = getSiteUrl();
  return isPublicDiscordUrl(url) ? url : null;
}

export function getChannelId(kind) {
  const fromCfg = runtimeConfig.channels?.[kind];
  if (fromCfg) return fromCfg;
  const envMap = {
    announcements: process.env.CHANNEL_ANNOUNCEMENTS,
    events: process.env.CHANNEL_EVENTS,
    agenda: process.env.CHANNEL_AGENDA,
    gallery: process.env.CHANNEL_GALLERY,
    welcome: process.env.CHANNEL_WELCOME,
    greeting: process.env.CHANNEL_GREETING,
    goodbye: process.env.CHANNEL_GOODBYE,
    boostHighlight: process.env.CHANNEL_BOOST_HIGHLIGHT,
    levelUp: process.env.CHANNEL_LEVEL_UP,
    tierUp: process.env.CHANNEL_TIER_UP,
    questNotify: process.env.CHANNEL_QUEST_NOTIFY,
    guildRegistration: process.env.CHANNEL_GUILD_REGISTER,
    botLogs: process.env.CHANNEL_BOT_LOGS,
  };
  return envMap[kind] || '';
}

export function isGuildAuthorized(guildId) {
  if (!runtimeConfig.connected) return false;
  if (!runtimeConfig.activeGuildId) return true;
  return runtimeConfig.activeGuildId === guildId;
}

export async function resolveChannelWithParent(guild, stateChannel = null, channelId = null) {
  let ch = stateChannel || (channelId ? guild?.channels?.cache?.get(channelId) : null);
  const targetId = channelId || ch?.id;
  if (guild && targetId && (!ch || (!ch.parentId && !ch.parent))) {
    try {
      const fetched = await guild.channels.fetch(targetId);
      if (fetched) ch = fetched;
    } catch {
      // Channel might already have been deleted (e.g., TempVoice teardown)
    }
  }
  // Hydrate parent channel for threads so category scope rules match reliably.
  if (guild && ch?.parentId && !ch.parent && typeof ch.isThread === 'function' && ch.isThread()) {
    const cachedParent = guild.channels.cache.get(ch.parentId);
    const parentCh = cachedParent || (await guild.channels.fetch(ch.parentId).catch(() => null));
    if (parentCh) {
      return {
        id: ch.id,
        name: ch.name,
        guild,
        parentId: ch.parentId,
        parent: parentCh,
      };
    }
  }
  return ch || null;
}

export function isChannelAllowedForActivity(channel, activityType = 'chat') {
  if (!channel) return false;
  const cfg = getBotConfig();
  if (!cfg.activityScopeEnabled) return true;

  const targets = Array.isArray(cfg.activityTargets) ? cfg.activityTargets : [];
  if (targets.length === 0) return false;

  const parentId = String(channel.parentId || channel.parent?.id || '').trim();
  const cachedParent = parentId ? channel.guild?.channels?.cache?.get(parentId) : null;
  const grandParentId = String(channel.parent?.parentId || cachedParent?.parentId || '').trim();
  const channelId = String(channel.id || '').trim();
  const candidateIds = new Set([channelId, parentId, grandParentId].filter(Boolean));

  for (const rule of targets) {
    const rawId = String(rule?.id || '').trim();
    const idMatch = rawId.match(/\d{17,22}/);
    const ruleId = idMatch ? idMatch[0] : rawId;
    if (!ruleId) continue;
    const scope = String(rule?.scope || 'both').toLowerCase();
    if (scope !== 'both' && scope !== activityType) continue;

    if (rule.kind === 'category') {
      if (parentId === ruleId || grandParentId === ruleId || channelId === ruleId) {
        return true;
      }
    } else if (candidateIds.has(ruleId)) {
      return true;
    }
  }

  return false;
}

export function getActiveGuild(client) {
  const targetId = runtimeConfig.activeGuildId || process.env.DISCORD_GUILD_ID;
  if (targetId && client.guilds.cache.has(targetId)) {
    return client.guilds.cache.get(targetId);
  }
  return client.guilds.cache.first() || null;
}

export async function updateBotConfig(patch) {
  const safePatch = { ...(patch || {}) };
  const mergedChannels = safePatch.channels
    ? { ...runtimeConfig.channels, ...safePatch.channels }
    : runtimeConfig.channels;
  const mergedRoles = safePatch.roles
    ? mergeNonEmptyRoles(runtimeConfig.roles, safePatch.roles)
    : runtimeConfig.roles;
  const mergedRankRoles = safePatch.rankRoles
    ? mergeRankRoles(runtimeConfig.rankRoles, safePatch.rankRoles)
    : runtimeConfig.rankRoles;
  const mergedShopDiscounts = safePatch.shopDiscounts
    ? mergeShopDiscounts(runtimeConfig.shopDiscounts, safePatch.shopDiscounts)
    : runtimeConfig.shopDiscounts;
  const next = {
    ...runtimeConfig,
    ...safePatch,
    channels: mergedChannels,
    roles: mergedRoles,
    rankRoles: mergedRankRoles,
    shopDiscounts: mergedShopDiscounts,
    activityTargets: Array.isArray(safePatch.activityTargets)
      ? safePatch.activityTargets
      : Array.isArray(runtimeConfig.activityTargets)
        ? runtimeConfig.activityTargets
        : [],
    updatedAt: new Date().toISOString(),
  };
  runtimeConfig = next;

  // Write ONLY patched fields so bot metadata sync never overwrites website Admin settings
  const dbPatch = {
    ...safePatch,
    ...(safePatch.channels ? { channels: mergedChannels } : {}),
    ...(safePatch.roles ? { roles: mergedRoles } : {}),
    ...(safePatch.rankRoles ? { rankRoles: mergedRankRoles } : {}),
    ...(safePatch.shopDiscounts ? { shopDiscounts: mergedShopDiscounts } : {}),
    updatedAt: next.updatedAt,
    _serverSyncedAt: FieldValue.serverTimestamp(),
  };
  await db.collection('system').doc('botConfig').set(dbPatch, { merge: true });
  return next;
}

export function startBotConfigListener(client) {
  const docRef = db.collection('system').doc('botConfig');

  docRef
    .get()
    .then((snap) => {
      if (!snap.exists) {
        docRef
          .set(
            {
              ...DEFAULT_CONFIG,
              updatedAt: new Date().toISOString(),
              _serverSyncedAt: FieldValue.serverTimestamp(),
            },
            { merge: true }
          )
          .catch(() => {});
      } else {
        const cur = snap.data();
        const envUrl = String(process.env.WEBSITE_URL || '').trim().replace(/\/+$/, '');
        if (envUrl && isPublicDiscordUrl(envUrl) && cur?.websiteUrl && !isPublicDiscordUrl(cur.websiteUrl)) {
          docRef.set({ websiteUrl: envUrl, updatedAt: new Date().toISOString() }, { merge: true }).catch(() => {});
        }
      }
    })
    .catch(() => {});

  const applyPresence = (cfg) => {
    if (!client?.user) return;
    const rawText = cfg.connected
      ? cfg.botPresenceText || 'Amphoreus Universe | /website'
      : 'Disconnected (/server-connect)';
    const text = String(rawText).replace(/<a?:([a-zA-Z0-9_]+):\d{17,22}>/g, ':$1:').slice(0, 128);
    client.user.setPresence({
      status: cfg.connected ? 'online' : 'idle',
      activities: [{ name: text }],
    });
  };

  return docRef.onSnapshot(
    (snap) => {
      if (!snap.exists) return;
      const data = snap.data();
      if (Array.isArray(data?.knownBotIds)) {
        addKnownBotIds(data.knownBotIds);
      }
      runtimeConfig = {
        ...DEFAULT_CONFIG,
        ...data,
        channels: { ...DEFAULT_CONFIG.channels, ...(data.channels || {}) },
        roles: mergeNonEmptyRoles(DEFAULT_CONFIG.roles, data.roles),
        rankRoles: mergeRankRoles(DEFAULT_CONFIG.rankRoles, data.rankRoles),
        shopDiscounts: mergeShopDiscounts(DEFAULT_CONFIG.shopDiscounts, data.shopDiscounts),
        activityTargets: Array.isArray(data?.activityTargets) ? data.activityTargets : [],
        availableEmojis: Array.isArray(data?.availableEmojis) ? data.availableEmojis : [],
        staffEmojis: Array.isArray(data?.staffEmojis) ? data.staffEmojis : [],
      };
      applyPresence(runtimeConfig);
      if (onConfigUpdateCallback) {
        Promise.resolve(onConfigUpdateCallback(runtimeConfig)).catch(() => {});
      }
    },
    (err) => {
      console.error('[BotConfig] MongoDB listener error:', err.message);
    }
  );
}
