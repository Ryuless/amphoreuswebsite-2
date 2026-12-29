import { pickHighestTier } from './discordAuth';

export const DEFAULT_PRIVACY_SETTINGS = {
  autoRejectFriends: false,
  privateProfile: false,
  allowFriendsViewPrivate: true,
  hideFriendlist: false,
  hideGameUids: false,
  hideFromSearch: false,
  muteFriendWaves: false,
  dmPermission: 'everyone',
  showTypingIndicator: true,
  showReadReceipts: true,
  hideOnlineInChat: false,
  muteChatAlerts: false,
  autoClaimQuest: false,
};

export const USER_STATUS_META = {
  online: {
    key: 'online',
    label: 'Online',
    shortLabel: 'Online',
    detail: 'Aktif dan terlihat tersedia',
    color: 'var(--accent-laurel)',
  },
  idle: {
    key: 'idle',
    label: 'Idle',
    shortLabel: 'Idle',
    detail: 'Sedang menjauh sejenak (Away)',
    color: 'var(--accent-bronze)',
  },
  dnd: {
    key: 'dnd',
    label: 'Do Not Disturb',
    shortLabel: 'DND',
    detail: 'Jangan ganggu / mode fokus',
    color: 'var(--accent-terracotta)',
  },
  invisible: {
    key: 'invisible',
    label: 'Invisible',
    shortLabel: 'Invisible',
    detail: 'Tampak offline / tersembunyi',
    color: 'var(--ink-muted)',
  },
};

export function normalizeUserPresenceStatus(raw, fallback = 'invisible') {
  const val = String(raw || '').toLowerCase().trim();
  if (val === 'online' || val === 'idle' || val === 'dnd' || val === 'invisible') {
    return val;
  }
  if (val === 'offline' || val === 'synced') return fallback;
  return fallback;
}

export function resolveUserStatus({
  presencePreference = 'auto',
  discordStatus = '',
  discordActivity = '',
  isSelf = false,
} = {}) {
  const pref = String(presencePreference || 'auto').toLowerCase().trim();
  const isManual = pref === 'online' || pref === 'idle' || pref === 'dnd' || pref === 'invisible';
  const rawDiscord = discordStatus ? normalizeUserPresenceStatus(discordStatus, 'invisible') : '';
  const effectiveStatus = isManual
    ? pref
    : rawDiscord || (isSelf ? 'online' : 'invisible');
  const meta = USER_STATUS_META[effectiveStatus] || USER_STATUS_META.invisible;
  return {
    status: effectiveStatus,
    meta,
    mode: isManual ? 'manual' : 'auto',
    isManual,
    discordStatus: rawDiscord || 'invisible',
    activityText: String(discordActivity || ''),
  };
}

export function resolveUserPrivacySettings(source) {
  const raw = source?.privacySettings && typeof source.privacySettings === 'object'
    ? source.privacySettings
    : source && typeof source === 'object' && 'privateProfile' in source
      ? source
      : null;
  if (!raw) return { ...DEFAULT_PRIVACY_SETTINGS };
  const rawPerm = String(raw.dmPermission || 'everyone').toLowerCase().trim();
  const dmPermission =
    rawPerm === 'friends' || rawPerm === 'nobody' ? rawPerm : 'everyone';
  return {
    autoRejectFriends: Boolean(raw.autoRejectFriends),
    privateProfile: Boolean(raw.privateProfile),
    allowFriendsViewPrivate: raw.allowFriendsViewPrivate !== false,
    hideFriendlist: Boolean(raw.hideFriendlist),
    hideGameUids: Boolean(raw.hideGameUids),
    hideFromSearch: Boolean(raw.hideFromSearch),
    muteFriendWaves: Boolean(raw.muteFriendWaves),
    dmPermission,
    showTypingIndicator: raw.showTypingIndicator !== false,
    showReadReceipts: raw.showReadReceipts !== false,
    hideOnlineInChat: Boolean(raw.hideOnlineInChat),
    muteChatAlerts: Boolean(raw.muteChatAlerts),
    autoClaimQuest: Boolean(raw.autoClaimQuest),
  };
}

export function evaluateChatAccess({
  viewerId = '',
  targetId = '',
  targetPrivacy = null,
  relationKind = 'none',
} = {}) {
  const me = String(viewerId || '').trim();
  const target = String(targetId || '').trim();
  if (!me) {
    return { allowed: false, code: 'auth_required', reason: 'Login Discord untuk memulai Live Chat.' };
  }
  if (!target || me === target) {
    return { allowed: false, code: 'invalid_target', reason: 'Pilih member lain untuk memulai percakapan.' };
  }
  if (relationKind === 'blocked_by_me') {
    return {
      allowed: false,
      code: 'blocked_by_me',
      reason: 'Anda telah memblokir member ini. Buka blokir terlebih dahulu untuk mengirim pesan.',
    };
  }
  if (relationKind === 'blocked_by_them') {
    return {
      allowed: false,
      code: 'blocked_by_them',
      reason: 'Anda tidak dapat mengirim pesan karena interaksi dibatasi oleh pengguna ini.',
    };
  }
  const p = resolveUserPrivacySettings(targetPrivacy);
  if (p.dmPermission === 'nobody') {
    return {
      allowed: false,
      code: 'dm_disabled',
      reason: 'Member ini menonaktifkan pesan langsung (DM Ditutup) dalam pengaturan privasinya.',
    };
  }
  if (p.dmPermission === 'friends' && relationKind !== 'friends') {
    return {
      allowed: false,
      code: 'friends_only',
      reason: 'Member ini mengatur privasi Live Chat hanya untuk Teman (Friendlist).',
    };
  }
  return { allowed: true, code: 'ok', reason: '' };
}

export function canViewTargetProfile({ targetPrivacy, isOwnProfile = false, isFriend = false }) {
  if (isOwnProfile) return true;
  const p = resolveUserPrivacySettings(targetPrivacy);
  if (!p.privateProfile) return true;
  return Boolean(p.allowFriendsViewPrivate && isFriend);
}

export function buildFriendshipId(discordIdA, discordIdB) {
  const a = String(discordIdA || '').trim();
  const b = String(discordIdB || '').trim();
  if (!a || !b) return '';
  return [a, b].sort().join('__');
}

export function getRelationshipState(friendships = [], viewerId, targetId) {
  const me = String(viewerId || '').trim();
  const other = String(targetId || '').trim();
  if (!me || !other) {
    return { id: '', doc: null, kind: 'guest', isFavorite: false };
  }
  if (me === other) {
    return { id: '', doc: null, kind: 'self', isFavorite: false };
  }

  const pairId = buildFriendshipId(me, other);
  const doc = friendships.find((f) => f.id === pairId) || null;
  if (!doc) {
    return { id: pairId, doc: null, kind: 'none', isFavorite: false };
  }

  const favoriteBy = Array.isArray(doc.favoriteBy) ? doc.favoriteBy : [];
  const isFavorite = favoriteBy.includes(me);

  if (doc.status === 'blocked') {
    return {
      id: pairId,
      doc,
      kind: doc.blockedBy === me ? 'blocked_by_me' : 'blocked_by_them',
      isFavorite: false,
    };
  }

  if (doc.status === 'accepted') {
    return {
      id: pairId,
      doc,
      kind: 'friends',
      isFavorite,
    };
  }

  if (doc.status === 'pending') {
    return {
      id: pairId,
      doc,
      kind: doc.requesterId === me ? 'outgoing_pending' : 'incoming_pending',
      isFavorite: false,
    };
  }

  return { id: pairId, doc, kind: 'none', isFavorite: false };
}

export function mergeCitizenDirectory({
  leaderboard = [],
  staff = [],
  adventurers = [],
  gamesConnections = [],
  currentUser = null,
}) {
  const map = new Map();

  const ensureEntry = (id) => {
    const cleanId = String(id || '').trim();
    if (!cleanId) return null;
    if (!map.has(cleanId)) {
      map.set(cleanId, {
        discordId: cleanId,
        username: '',
        displayName: '',
        avatar: '',
        tier: 'Mortal',
        hasGodRole: false,
        xp: 0,
        chatXp: 0,
        voiceXp: 0,
        level: 1,
        messages: 0,
        voiceMinutes: 0,
        reputation: 0,
        favoriteGame: '',
        bio: '',
        guildRace: '',
        guildClass: '',
        guildRank: '',
        staffTitle: '',
        linkedGames: [],
        updatedAt: '',
        discordStatus: '',
        discordActivity: '',
        presencePreference: 'auto',
        privacySettings: { ...DEFAULT_PRIVACY_SETTINGS },
      });
    }
    return map.get(cleanId);
  };

  for (const m of leaderboard) {
    if (m.isBot) continue;
    const entry = ensureEntry(m.discordId || m.id);
    if (!entry) continue;
    entry.username = m.username || entry.username;
    entry.displayName = m.displayName || m.username || entry.displayName;
    entry.avatar = m.avatar || entry.avatar;
    entry.tier = pickHighestTier(entry.tier, m.tier);
    entry.hasGodRole = Boolean(entry.hasGodRole || m.hasGodRole);
    entry.xp = Number(m.xp) || entry.xp;
    entry.chatXp = Number(m.chatXp) || entry.chatXp;
    entry.voiceXp = Number(m.voiceXp) || entry.voiceXp;
    entry.level = Number(m.level) || entry.level;
    entry.messages = Number(m.messages) || entry.messages;
    entry.voiceMinutes = Number(m.voiceMinutes) || entry.voiceMinutes;
    entry.reputation = Number(m.reputation ?? entry.reputation) || 0;
    entry.favoriteGame = m.favoriteGame || entry.favoriteGame;
    entry.bio = m.bio || entry.bio;
    entry.updatedAt = m.updatedAt || entry.updatedAt;
    if (m.discordStatus) {
      entry.discordStatus = normalizeUserPresenceStatus(m.discordStatus, 'invisible');
    }
    if (typeof m.discordActivity === 'string' && m.discordActivity) {
      entry.discordActivity = m.discordActivity;
    }
    if (m.presencePreference) {
      entry.presencePreference = m.presencePreference;
    }
    if (m.privacySettings) {
      entry.privacySettings = resolveUserPrivacySettings(m.privacySettings);
    }
  }

  for (const s of staff) {
    if (s.isBot) continue;
    const entry = ensureEntry(s.discordId || s.id);
    if (!entry) continue;
    entry.username = entry.username || String(s.handle || '').replace(/^@/, '');
    entry.displayName = entry.displayName || s.name || entry.username;
    entry.avatar = entry.avatar || s.avatar || '';
    entry.tier = pickHighestTier(entry.tier, s.tier);
    entry.hasGodRole = Boolean(entry.hasGodRole || s.hasGodRole);
    entry.staffTitle = s.title || entry.staffTitle;
    if (!entry.discordStatus && s.status) {
      entry.discordStatus = normalizeUserPresenceStatus(s.status, 'invisible');
    }
    if (!entry.discordActivity && s.discordActivity) {
      entry.discordActivity = s.discordActivity;
    }
  }

  for (const a of adventurers) {
    if (a.isBot) continue;
    const entry = ensureEntry(a.discordId || a.id);
    if (!entry) continue;
    entry.username = entry.username || a.username || '';
    entry.displayName = entry.displayName || a.displayName || a.username || '';
    entry.avatar = entry.avatar || a.avatar || '';
    entry.guildRace = a.guildRace || entry.guildRace;
    entry.guildClass = a.guildClass || entry.guildClass;
    entry.guildRank = a.guildRank || entry.guildRank;
  }

  for (const g of gamesConnections) {
    const entry = map.get(String(g.discordId || '').trim());
    if (!entry || !g.game) continue;
    if (!entry.linkedGames.includes(g.game)) {
      entry.linkedGames.push(g.game);
    }
    if (!entry.favoriteGame) {
      entry.favoriteGame = g.game;
    }
  }

  if (currentUser?.discordId && !currentUser.isBot) {
    const entry = ensureEntry(currentUser.discordId);
    if (entry) {
      entry.username = entry.username || currentUser.username || '';
      entry.displayName = entry.displayName || currentUser.displayName || currentUser.username || '';
      entry.avatar = entry.avatar || currentUser.avatar || '';
      entry.tier = pickHighestTier(entry.tier, currentUser.tier);
      entry.hasGodRole = Boolean(entry.hasGodRole || currentUser.hasGodRole);
    }
  }

  return Array.from(map.values())
    .filter((c) => Boolean(c.displayName || c.username))
    .sort((a, b) => (b.xp || 0) - (a.xp || 0) || a.displayName.localeCompare(b.displayName));
}

export function searchCitizens(directory = [], rawQuery = '') {
  const q = String(rawQuery || '').trim().toLowerCase().replace(/^@/, '');
  if (!q) return directory;

  const scored = [];
  for (const c of directory) {
    const name = String(c.displayName || '').toLowerCase();
    const handle = String(c.username || '').toLowerCase();
    const race = String(c.guildRace || '').toLowerCase();
    const cls = String(c.guildClass || '').toLowerCase();
    const tier = String(c.tier || '').toLowerCase();
    const favGame = String(c.favoriteGame || '').toLowerCase();
    const linked = (c.linkedGames || []).join(' ').toLowerCase();
    const id = String(c.discordId || '').toLowerCase();

    let score = 0;
    if (handle === q || name === q) score = 100;
    else if (name.startsWith(q) || handle.startsWith(q)) score = 75;
    else if (name.includes(q) || handle.includes(q)) score = 50;
    else if (race.includes(q) || cls.includes(q) || tier.includes(q)) score = 30;
    else if (favGame.includes(q) || linked.includes(q) || id === q) score = 20;

    if (score > 0) {
      scored.push({ citizen: c, score });
    }
  }

  return scored
    .sort((a, b) => b.score - a.score || (b.citizen.xp || 0) - (a.citizen.xp || 0))
    .map((item) => item.citizen);
}

export function getAcceptedFriendIds(friendships = [], discordId) {
  const me = String(discordId || '').trim();
  if (!me) return new Set();
  const ids = new Set();
  for (const f of friendships) {
    if (f.status !== 'accepted' || !Array.isArray(f.users)) continue;
    if (!f.users.includes(me)) continue;
    const other = f.users.find((u) => u !== me);
    if (other) ids.add(other);
  }
  return ids;
}

export function getMutualFriendIds(friendships = [], userAId, userBId) {
  if (!userAId || !userBId || userAId === userBId) return [];
  const aFriends = getAcceptedFriendIds(friendships, userAId);
  const bFriends = getAcceptedFriendIds(friendships, userBId);
  const mutuals = [];
  for (const id of aFriends) {
    if (bFriends.has(id)) mutuals.push(id);
  }
  return mutuals;
}

export function getSharedGamesList(gamesConnections = [], userAId, userBId) {
  if (!userAId || !userBId || userAId === userBId) return [];
  const aGames = new Set(
    gamesConnections.filter((g) => g.discordId === userAId && g.game).map((g) => g.game)
  );
  const shared = new Set();
  for (const g of gamesConnections) {
    if (g.discordId === userBId && g.game && aGames.has(g.game)) {
      shared.add(g.game);
    }
  }
  return Array.from(shared);
}

export function toTimestampMs(rawTs) {
  if (!rawTs) return 0;
  if (typeof rawTs === 'number') return Number.isFinite(rawTs) ? rawTs : 0;
  if (typeof rawTs?.toMillis === 'function') return rawTs.toMillis();
  if (typeof rawTs?.seconds === 'number') {
    return rawTs.seconds * 1000 + Math.floor((rawTs.nanoseconds || 0) / 1e6);
  }
  const parsed = new Date(rawTs).getTime();
  return Number.isNaN(parsed) ? 0 : parsed;
}

export function isMessagePendingOrUnsent(msg, databaseEnabled = true) {
  if (!msg) return false;
  if (msg.deliveryStatus === 'failed' || msg.deliveryStatus === 'sending') return true;
  if (msg._hasPendingWrites) return true;
  if (databaseEnabled && !msg._serverSyncedAt && !msg.serverCreatedAt && msg.deliveryStatus !== 'sent') {
    return true;
  }
  return false;
}

export function getChatMessageTimeMs(msg) {
  if (!msg) return 0;
  const serverCreatedMs = toTimestampMs(msg.serverCreatedAt);
  if (serverCreatedMs > 0) return serverCreatedMs;
  if (!msg.deleted) {
    const serverSyncedMs = toTimestampMs(msg._serverSyncedAt);
    if (serverSyncedMs > 0) return serverSyncedMs;
  }
  const clientFloorMs = Number(msg.sentAfterMs) || 0;
  const createdMs = toTimestampMs(msg.createdAt);
  return Math.max(createdMs, clientFloorMs > 0 ? clientFloorMs + 1 : 0);
}

export function compareChatMessages(a, b, databaseEnabled = true) {
  const aUnconfirmed = isMessagePendingOrUnsent(a, databaseEnabled);
  const bUnconfirmed = isMessagePendingOrUnsent(b, databaseEnabled);
  if (aUnconfirmed !== bUnconfirmed) {
    return aUnconfirmed ? 1 : -1;
  }

  const timeA = getChatMessageTimeMs(a);
  const timeB = getChatMessageTimeMs(b);
  if (timeA !== timeB) return timeA - timeB;

  const createdA = toTimestampMs(a?.createdAt);
  const createdB = toTimestampMs(b?.createdAt);
  if (createdA !== createdB) return createdA - createdB;

  const seqA = Number(a?.clientSeq) || 0;
  const seqB = Number(b?.clientSeq) || 0;
  if (seqA !== seqB) return seqA - seqB;

  return String(a?.id || '').localeCompare(String(b?.id || ''));
}
