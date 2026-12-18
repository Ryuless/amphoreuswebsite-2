import { db, FieldValue } from './firebase.js';

const DEFAULT_CONFIG = {
  connected: true,
  activeGuildId: process.env.DISCORD_GUILD_ID || '',
  activeGuildName: 'Amphoreus Universe',
  websiteUrl: process.env.WEBSITE_URL || 'http://localhost:5173',
  botPresenceText: 'Amphoreus Universe | /web',
  xpEnabled: true,
  xpMultiplier: 1,
  chatXpMin: 15,
  chatXpMax: 25,
  chatCooldownSeconds: 45,
  voiceXpPerMinute: 12,
  autoSyncAvatars: true,
  autoPostOutbox: true,

  welcomeMessageEnabled: true,
  welcomeBotMode: 'detect_and_tag',
  welcomeMessageTemplate:
    'Welcome {user} to {server}! You are Citizen #{memberCount}. Account detected: {accountType}.',

  goodbyeMessageEnabled: true,
  goodbyeBotMode: 'ignore_bots',
  goodbyeMessageTemplate:
    '{username} ({accountType}) has departed from {server}. Remaining citizens: {memberCount}.',

  boostHighlightEnabled: true,
  boostTagGodStaff: true,
  boostBonusXp: 500,
  boostMessageTemplate:
    '{user} ({roleOrder}) just boosted {server}! Server Boost Level {boostTier} ({boostCount} total boosts).',

  autoRoleMemberId: '',

  channels: {
    announcements: process.env.CHANNEL_ANNOUNCEMENTS || '',
    events: process.env.CHANNEL_EVENTS || '',
    agenda: process.env.CHANNEL_AGENDA || '',
    gallery: process.env.CHANNEL_GALLERY || '',
    welcome: process.env.CHANNEL_WELCOME || '',
    goodbye: process.env.CHANNEL_GOODBYE || '',
    boostHighlight: process.env.CHANNEL_BOOST_HIGHLIGHT || '',
    botLogs: process.env.CHANNEL_BOT_LOGS || '',
  },
  roles: {
    Primodial: process.env.ROLE_PRIMODIAL_ID || '',
    Titan: process.env.ROLE_TITAN_ID || '',
    Olimpus: process.env.ROLE_OLIMPUS_ID || '',
    Demigod: process.env.ROLE_DEMIGOD_ID || '',
  },
};

let runtimeConfig = structuredClone(DEFAULT_CONFIG);

export function getBotConfig() {
  return runtimeConfig;
}

export function getSiteUrl() {
  return (runtimeConfig.websiteUrl || process.env.WEBSITE_URL || 'http://localhost:5173').replace(/\/+$/, '');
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
    goodbye: process.env.CHANNEL_GOODBYE,
    boostHighlight: process.env.CHANNEL_BOOST_HIGHLIGHT,
    botLogs: process.env.CHANNEL_BOT_LOGS,
  };
  return envMap[kind] || '';
}

export function isGuildAuthorized(guildId) {
  if (!runtimeConfig.connected) return false;
  if (!runtimeConfig.activeGuildId) return true;
  return runtimeConfig.activeGuildId === guildId;
}

export function getActiveGuild(client) {
  const targetId = runtimeConfig.activeGuildId || process.env.DISCORD_GUILD_ID;
  if (targetId && client.guilds.cache.has(targetId)) {
    return client.guilds.cache.get(targetId);
  }
  return client.guilds.cache.first() || null;
}

export async function updateBotConfig(patch) {
  const next = {
    ...runtimeConfig,
    ...patch,
    channels: { ...runtimeConfig.channels, ...(patch.channels || {}) },
    roles: { ...runtimeConfig.roles, ...(patch.roles || {}) },
    updatedAt: new Date().toISOString(),
    _serverSyncedAt: FieldValue.serverTimestamp(),
  };
  runtimeConfig = next;
  await db.collection('system').doc('botConfig').set(next, { merge: true });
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
      }
    })
    .catch(() => {});

  const applyPresence = (cfg) => {
    if (!client?.user) return;
    const text = cfg.connected
      ? cfg.botPresenceText || 'Amphoreus Universe | /web'
      : 'Disconnected (/connect)';
    client.user.setPresence({
      status: cfg.connected ? 'online' : 'idle',
      activities: [{ name: text }],
    });
  };

  return docRef.onSnapshot(
    (snap) => {
      if (!snap.exists) return;
      const data = snap.data();
      runtimeConfig = {
        ...DEFAULT_CONFIG,
        ...data,
        channels: { ...DEFAULT_CONFIG.channels, ...(data.channels || {}) },
        roles: { ...DEFAULT_CONFIG.roles, ...(data.roles || {}) },
      };
      applyPresence(runtimeConfig);
    },
    (err) => {
      console.error('[BotConfig] Firestore listener error:', err.message);
    }
  );
}
