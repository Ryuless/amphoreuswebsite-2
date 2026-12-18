const AUTH_STORAGE_KEY = 'amphoreus_discord_session_v1';

export const DISCORD_CONFIG = {
  clientId: import.meta.env.VITE_DISCORD_CLIENT_ID || '',
  redirectUri: import.meta.env.VITE_DISCORD_REDIRECT_URI || (typeof window !== 'undefined' ? window.location.origin : ''),
  guildId: import.meta.env.VITE_DISCORD_GUILD_ID || '',
  inviteUrl: import.meta.env.VITE_DISCORD_INVITE_URL || 'https://discord.gg/amphoreus',
};

export function isDiscordOAuthConfigured() {
  return Boolean(DISCORD_CONFIG.clientId && DISCORD_CONFIG.clientId.trim().length > 0);
}

export function buildDiscordOAuthUrl() {
  const params = new URLSearchParams({
    client_id: DISCORD_CONFIG.clientId,
    redirect_uri: DISCORD_CONFIG.redirectUri,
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

export async function fetchDiscordUserProfile(accessToken, tokenType = 'Bearer', staffRoster = []) {
  const response = await fetch('https://discord.com/api/users/@me', {
    headers: {
      Authorization: `${tokenType} ${accessToken}`,
    },
  });

  if (!response.ok) {
    throw new Error('Failed to verify Discord OAuth token.');
  }

  const profile = await response.json();
  const matchedGod = staffRoster.find(
    (s) => s.discordId === profile.id || s.handle.replace('@', '').toLowerCase() === profile.username.toLowerCase()
  );

  const avatarUrl = profile.avatar
    ? `https://cdn.discordapp.com/avatars/${profile.id}/${profile.avatar}.${profile.avatar.startsWith('a_') ? 'gif' : 'png'}?size=256`
    : matchedGod?.avatar || `https://cdn.discordapp.com/embed/avatars/${Number(BigInt(profile.id) >> 22n) % 6}.png`;

  return {
    id: profile.id,
    discordId: profile.id,
    username: profile.username,
    displayName: profile.global_name || profile.username,
    avatar: avatarUrl,
    tier: matchedGod ? matchedGod.tier : 'Mortal',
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

export const DEMO_DISCORD_PERSONAS = [
  {
    id: '104920194810294001',
    discordId: '104920194810294001',
    username: 'aurelius.primodial',
    displayName: 'Aurelius Vey',
    avatar: 'https://api.dicebear.com/9.x/glass/svg?seed=AureliusVey',
    tier: 'Primodial',
    title: 'Keeper of the First Flame',
    isOAuth: false,
  },
  {
    id: '104920194810294003',
    discordId: '104920194810294003',
    username: 'kratos.titan',
    displayName: 'Kratos Nereus',
    avatar: 'https://api.dicebear.com/9.x/glass/svg?seed=KratosNereus',
    tier: 'Titan',
    title: 'Warden of the Iron Arena',
    isOAuth: false,
  },
  {
    id: '104920194810294005',
    discordId: '104920194810294005',
    username: 'orion.olimpus',
    displayName: 'Orion Castiel',
    avatar: 'https://api.dicebear.com/9.x/glass/svg?seed=OrionCastiel',
    tier: 'Olimpus',
    title: 'Curator of the Painted Vault',
    isOAuth: false,
  },
  {
    id: '104920194810294007',
    discordId: '104920194810294007',
    username: 'cyrus.demigod',
    displayName: 'Cyrus Phobos',
    avatar: 'https://api.dicebear.com/9.x/glass/svg?seed=CyrusPhobos',
    tier: 'Demigod',
    title: 'Herald of New Wanderers',
    isOAuth: false,
  },
  {
    id: '104920194810294014',
    discordId: '104920194810294014',
    username: 'phainon.dawn',
    displayName: 'Phainon Dawn',
    avatar: 'https://api.dicebear.com/9.x/glass/svg?seed=PhainonDawn',
    tier: 'Mortal',
    title: 'Citizen of Amphoreus',
    isOAuth: false,
  },
];
