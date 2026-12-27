export const XP_BOOST_DURATION_MS = 24 * 60 * 60 * 1000;
export const XP_BOOST_MULTIPLIER = 1.25;
export const CIVIC_OFFERING_COOLDOWN_MS = 12 * 60 * 60 * 1000;
export const MIN_COIN_TRANSFER = 10;

export const COIN_SHOP_ITEMS = [
  {
    id: 'scroll_small',
    kind: 'xp_scroll',
    category: 'xp',
    name: "Scholar's Study Scroll",
    subtitle: '+240 EXP instan (dibagi rata Chat & Voice XP)',
    cost: 200,
    xpGain: 240,
    repGain: 0,
    badge: '+240 XP',
    accent: 'var(--accent-cobalt)',
  },
  {
    id: 'scroll_medium',
    kind: 'xp_scroll',
    category: 'xp',
    name: 'Vanguard Mastery Tome',
    subtitle: '+850 EXP instan untuk mempercepat Level & syarat Rank',
    cost: 650,
    xpGain: 850,
    repGain: 0,
    badge: '+850 XP',
    accent: 'var(--accent-cobalt)',
  },
  {
    id: 'scroll_large',
    kind: 'xp_scroll',
    category: 'xp',
    name: 'Celestial Chronicle Tome',
    subtitle: '+2,500 EXP besar dengan efisiensi Coins tertinggi',
    cost: 1800,
    xpGain: 2500,
    repGain: 0,
    badge: '+2,500 XP',
    accent: 'var(--accent-bronze)',
  },
  {
    id: 'xp_boost_24h',
    kind: 'xp_boost',
    category: 'xp',
    name: "Oracle's Wisdom Blessing (24 Jam)",
    subtitle: 'Bonus +25% Discord Chat & Voice XP otomatis selama 24 jam',
    cost: 1000,
    durationMs: XP_BOOST_DURATION_MS,
    badge: '+25% XP · 24j',
    accent: 'var(--accent-laurel)',
  },
  {
    id: 'civic_offering',
    kind: 'reputation',
    category: 'xp',
    name: 'Sanctum Civic Offering',
    subtitle: 'Persembahan treasury warga untuk menambah +60 Reputasi (cooldown 12 jam)',
    cost: 350,
    repGain: 60,
    cooldownMs: CIVIC_OFFERING_COOLDOWN_MS,
    badge: '+60 Rep',
    accent: 'var(--accent-laurel)',
  },
];

export const AVATAR_FRAMES = [
  {
    id: 'frame_bronze',
    name: 'Bronze Laurel Rim',
    subtitle: 'Bingkai perunggu elegan di sekitar avatar pada Profil & Leaderboard',
    cost: 500,
    cssClass: 'avatar-frame-bronze',
    previewColor: '#a46e26',
  },
  {
    id: 'frame_cobalt',
    name: 'Astrolabe Cobalt Arc',
    subtitle: 'Cincin langit cobalt presisi bercahaya lembut',
    cost: 950,
    cssClass: 'avatar-frame-cobalt',
    previewColor: '#6aa6e8',
  },
  {
    id: 'frame_crimson',
    name: 'Chrysos Vanguard Halo',
    subtitle: 'Lingkar terracotta berlapis cahaya emas pahlawan',
    cost: 1600,
    cssClass: 'avatar-frame-crimson',
    previewColor: '#e66e5e',
  },
  {
    id: 'frame_sovereign',
    name: 'Amphoreus Sovereign Aureole',
    subtitle: 'Mahkota cahaya ganda eksklusif bagi kolektor tertinggi',
    cost: 3000,
    cssClass: 'avatar-frame-sovereign',
    previewColor: '#e2ac57',
  },
];

export function getCoinShopItem(itemId) {
  return COIN_SHOP_ITEMS.find((it) => it.id === String(itemId || '').trim()) || null;
}

export function getAvatarFrameMeta(frameId) {
  return AVATAR_FRAMES.find((f) => f.id === String(frameId || '').trim()) || null;
}

export function getAvatarFrameClass(member) {
  const custom = getAvatarFrameMeta(member?.equippedFrameId);
  if (custom) return custom.cssClass;
  const rep = Number(member?.reputation ?? 0);
  if (rep >= 500) return 'avatar-sanctified';
  if (rep <= -50) return 'avatar-dark-veil';
  return '';
}

export function getActiveXpBoostStatus(xpBoostExpiresAt, nowMs = Date.now()) {
  if (!xpBoostExpiresAt) {
    return { active: false, remainingMs: 0, label: '', expiresAt: '' };
  }
  const expMs = new Date(xpBoostExpiresAt).getTime();
  if (!Number.isFinite(expMs) || expMs <= nowMs) {
    return { active: false, remainingMs: 0, label: '', expiresAt: '' };
  }
  const remainingMs = expMs - nowMs;
  const totalSec = Math.ceil(remainingMs / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return {
    active: true,
    remainingMs,
    expiresAt: new Date(expMs).toISOString(),
    label: `${h}j ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}d`,
  };
}

export function evaluateCivicCooldown(lastCivicOfferingAt, nowMs = Date.now()) {
  if (!lastCivicOfferingAt) {
    return { onCooldown: false, remainingMs: 0, label: '' };
  }
  const prevMs = new Date(lastCivicOfferingAt).getTime();
  if (!Number.isFinite(prevMs) || prevMs <= 0) {
    return { onCooldown: false, remainingMs: 0, label: '' };
  }
  const remainingMs = Math.max(0, prevMs + CIVIC_OFFERING_COOLDOWN_MS - nowMs);
  if (remainingMs <= 0) {
    return { onCooldown: false, remainingMs: 0, label: '' };
  }
  const totalSec = Math.ceil(remainingMs / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  return {
    onCooldown: true,
    remainingMs,
    label: `${h}j ${String(m).padStart(2, '0')}m`,
  };
}
