import { TIER_ORDER } from '../data/seedData';

const AUTH_STORAGE_KEY = 'amphoreus_discord_session_v1';
const PUBLIC_DISCORD_CLIENT_ID = '1583161795097395244';
export const PUBLIC_DISCORD_GUILD_ID = '1518974724607053937';
const PROD_VERCEL_REDIRECT = 'https://amphoreus-site.vercel.app/';

export function stripDiscordEmoji(raw = '') {
  return String(raw)
    .replace(/[\p{Emoji_Presentation}\p{Extended_Pictographic}]/gu, '')
    .replace(/\uFE0F|\u200D|[\u{E0000}-\u{E007F}]/gu, '')
    .replace(/^[\s•·|\-─⋆⋅]+|[\s•·|\-─⋆⋅]+$/g, '')
    .trim();
}

export const AMPHOREUS_ROLE_IDS = {
  GOD: '1518990158748319855',
  Primodial: '1518990717094072512',
  Titan: '1518991354900779049',
  Olimpus: '1518991596702531584',
  Demigod: '1519005460534005852',
};

export function resolveGodHierarchyFromRoleIds(roleIds = [], dynamicRoles = null) {
  const normalizedIds = Array.isArray(roleIds)
    ? new Set(roleIds.map((id) => String(id).trim()).filter(Boolean))
    : new Set();

  if (normalizedIds.size === 0) {
    return { tier: 'Mortal', hasGodRole: false, isGod: false };
  }

  const godIds = [dynamicRoles?.GOD, AMPHOREUS_ROLE_IDS.GOD].filter(Boolean);
  const hasGodRole = godIds.some((id) => normalizedIds.has(String(id)));

  for (const tierName of ['Primodial', 'Titan', 'Olimpus', 'Demigod']) {
    const candidateIds = [dynamicRoles?.[tierName], AMPHOREUS_ROLE_IDS[tierName]].filter(Boolean);
    if (candidateIds.some((id) => normalizedIds.has(String(id)))) {
      return { tier: tierName, hasGodRole, isGod: true };
    }
  }

  if (hasGodRole) {
    return { tier: 'Demigod', hasGodRole: true, isGod: true };
  }

  return { tier: 'Mortal', hasGodRole: false, isGod: false };
}

export function pickHighestTier(...tiers) {
  let best = 'Mortal';
  let bestRank = TIER_ORDER.Mortal || 5;
  for (const candidate of tiers) {
    if (!candidate) continue;
    const rank = TIER_ORDER[candidate] ?? 99;
    if (rank < bestRank) {
      best = candidate;
      bestRank = rank;
    }
  }
  return best;
}

export function getDiscordRedirectUri() {
  if (typeof window !== 'undefined') {
    const originSlash = `${window.location.origin.replace(/\/+$/, '')}/`;
    if (originSlash === PROD_VERCEL_REDIRECT || originSlash === 'http://localhost:5173/') {
      return originSlash;
    }
    if (window.location.hostname.endsWith('.vercel.app')) {
      return PROD_VERCEL_REDIRECT;
    }
  }
  const configured =
    import.meta.env.VITE_DISCORD_REDIRECT_URI ||
    (typeof window !== 'undefined' ? `${window.location.origin}/` : '');
  return configured ? `${configured.replace(/\/+$/, '')}/` : '';
}

export const DISCORD_CONFIG = {
  clientId: (import.meta.env.VITE_DISCORD_CLIENT_ID || PUBLIC_DISCORD_CLIENT_ID).trim(),
  redirectUri: getDiscordRedirectUri(),
  guildId: (import.meta.env.VITE_DISCORD_GUILD_ID || PUBLIC_DISCORD_GUILD_ID).trim(),
  inviteUrl: import.meta.env.VITE_DISCORD_INVITE_URL || 'https://discord.gg/amphoreus',
};

export function isDiscordOAuthConfigured() {
  return Boolean(DISCORD_CONFIG.clientId && DISCORD_CONFIG.clientId.trim().length > 0);
}

export function buildDiscordOAuthUrl() {
  const params = new URLSearchParams({
    client_id: DISCORD_CONFIG.clientId.trim(),
    redirect_uri: getDiscordRedirectUri(),
    response_type: 'token',
    scope: 'identify guilds guilds.members.read',
    prompt: 'consent',
  });
  return `https://discord.com/oauth2/authorize?${params.toString()}`;
}

export function parseDiscordHashToken() {
  if (typeof window === 'undefined' || !window.location.hash) return null;
  const hash = window.location.hash.replace(/^#/, '');
  if (!hash.includes('access_token=')) return null;
  const params = new URLSearchParams(hash);
  const accessToken = params.get('access_token');
  const tokenType = params.get('token_type') || 'Bearer';
  if (!accessToken) return null;
  return { accessToken, tokenType };
}

export function parseDiscordHashError() {
  if (typeof window === 'undefined' || !window.location.hash) return null;
  const hash = window.location.hash.replace(/^#/, '');
  if (!hash.includes('error=')) return null;
  const params = new URLSearchParams(hash);
  const error = params.get('error');
  if (!error) return null;
  return params.get('error_description') || error;
}

export async function fetchDiscordUserProfile(
  accessToken,
  tokenType = 'Bearer',
  staffRoster = [],
  dynamicRoles = null
) {
  const response = await fetch('https://discord.com/api/v10/users/@me', {
    headers: {
      Authorization: `${tokenType} ${accessToken}`,
    },
  });

  if (!response.ok) {
    throw new Error('Failed to verify Discord OAuth token.');
  }

  const profile = await response.json();

  let guildMember = null;
  if (DISCORD_CONFIG.guildId) {
    try {
      const memberRes = await fetch(
        `https://discord.com/api/v10/users/@me/guilds/${DISCORD_CONFIG.guildId}/member`,
        {
          headers: {
            Authorization: `${tokenType} ${accessToken}`,
          },
        }
      );
      if (memberRes.ok) {
        guildMember = await memberRes.json();
      }
    } catch {
      // Optional scope fallback: bot sync resolves roles asynchronously if unavailable
    }
  }

  const roleIds = Array.isArray(guildMember?.roles) ? guildMember.roles : [];
  const roleIdentity = resolveGodHierarchyFromRoleIds(roleIds, dynamicRoles);

  const matchedGod = staffRoster.find(
    (s) => s.discordId === profile.id || s.handle.replace('@', '').toLowerCase() === profile.username.toLowerCase()
  );

  const avatarUrl = profile.avatar
    ? `https://cdn.discordapp.com/avatars/${profile.id}/${profile.avatar}.${profile.avatar.startsWith('a_') ? 'gif' : 'png'}?size=256`
    : matchedGod?.avatar || `https://cdn.discordapp.com/embed/avatars/${Number(BigInt(profile.id) >> 22n) % 6}.png`;

  const resolvedTier = pickHighestTier(roleIdentity.tier, matchedGod?.tier);
  const hasGodRole = roleIdentity.hasGodRole || Boolean(matchedGod?.hasGodRole);

  return {
    id: profile.id,
    discordId: profile.id,
    username: profile.username,
    displayName: guildMember?.nick || profile.global_name || profile.username,
    avatar: avatarUrl,
    tier: resolvedTier,
    hasGodRole,
    discordRoleIds: roleIds,
    isBot: Boolean(profile.bot),
    isOAuth: true,
    loggedInAt: new Date().toISOString(),
  };
}

export function loadSavedSession() {
  try {
    const raw = localStorage.getItem(AUTH_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function saveSession(user) {
  try {
    if (!user) {
      localStorage.removeItem(AUTH_STORAGE_KEY);
      return;
    }
    localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(user));
  } catch {
    // Ignore storage quota issues
  }
}
