import { computeLevelFromXp, db, FieldValue } from './db.js';
import { getBotConfig } from './botConfigStore.js';
import { pushActivityPulse } from './activityTracker.js';
import { pushWebsiteNotification } from './notificationsBridge.js';
import { getJakartaDayKey, getLiveStreakSummary } from './streakHelpers.js';
import { evaluateReputationTierUpgrade, notifyLevelUp, notifyTierUp } from './progressionNotifier.js';

export const BOT_XP_BOOST_MS = 24 * 60 * 60 * 1000;
export const BOT_XP_BOOST_MAX_STACK_MS = 72 * 60 * 60 * 1000;
export const BOT_XP_BOOST_MULT = 1.2;
export const BOT_CIVIC_OFFERING_COOLDOWN_MS = 24 * 60 * 60 * 1000;
export const BOT_MIN_COIN_TRANSFER = 10;

const HOUR_MS = 60 * 60 * 1000;

export const BOT_COIN_SHOP_ITEMS = [
  // List 1: EXP Scrolls & Tomes
  {
    id: 'scroll_novice',
    kind: 'xp_scroll',
    category: 'xp',
    name: 'Initiate Field Note',
    cost: 180,
    xpGain: 60,
    cooldownMs: 0,
    summary: '+60 EXP instan (Chat & Voice XP)',
  },
  {
    id: 'scroll_small',
    kind: 'xp_scroll',
    category: 'xp',
    name: "Scholar's Study Scroll",
    cost: 420,
    xpGain: 120,
    cooldownMs: 0,
    summary: '+120 EXP instan (Chat & Voice XP)',
  },
  {
    id: 'scroll_medium',
    kind: 'xp_scroll',
    category: 'xp',
    name: 'Vanguard Mastery Tome',
    cost: 1150,
    xpGain: 280,
    cooldownMs: 6 * HOUR_MS,
    summary: '+280 EXP (cooldown 6 jam)',
  },
  {
    id: 'scroll_large',
    kind: 'xp_scroll',
    category: 'xp',
    name: 'Celestial Chronicle Tome',
    cost: 2800,
    xpGain: 600,
    cooldownMs: 24 * HOUR_MS,
    summary: '+600 EXP (cooldown 24 jam)',
  },
  {
    id: 'scroll_archon',
    kind: 'xp_scroll',
    category: 'xp',
    name: "Archon's Astral Codex",
    cost: 6800,
    xpGain: 1200,
    cooldownMs: 72 * HOUR_MS,
    summary: '+1,200 EXP (1 Level penuh · cooldown 3 hari)',
  },

  // List 2: Specialized & Guild Contracts
  {
    id: 'chat_scroll',
    kind: 'xp_scroll',
    category: 'specialist',
    name: "Orator's Rhetoric Scroll",
    cost: 340,
    chatXpGain: 100,
    voiceXpGain: 0,
    cooldownMs: 6 * HOUR_MS,
    summary: '+100 Chat XP khusus (cooldown 6 jam)',
  },
  {
    id: 'voice_scroll',
    kind: 'xp_scroll',
    category: 'specialist',
    name: 'Chorus Resonance Horn',
    cost: 340,
    chatXpGain: 0,
    voiceXpGain: 100,
    cooldownMs: 6 * HOUR_MS,
    summary: '+100 Voice XP khusus (cooldown 6 jam)',
  },
  {
    id: 'streak_ember',
    kind: 'xp_scroll',
    category: 'specialist',
    name: 'Lantern of Continuity',
    cost: 450,
    streakGain: 1,
    cooldownMs: 24 * HOUR_MS,
    summary: '+1 Streak Day aktif (cooldown 24 jam)',
  },
  {
    id: 'guild_bounty',
    kind: 'xp_scroll',
    category: 'specialist',
    name: 'Guild Expedition Charter',
    cost: 980,
    xpGain: 150,
    repGain: 12,
    cooldownMs: 24 * HOUR_MS,
    summary: '+150 EXP & +12 Reputasi (cooldown 24 jam)',
  },
  {
    id: 'sovereign_charter',
    kind: 'xp_scroll',
    category: 'specialist',
    name: 'Sovereign Treasury Charter',
    cost: 4800,
    xpGain: 500,
    repGain: 45,
    streakGain: 1,
    cooldownMs: 72 * HOUR_MS,
    summary: '+500 EXP · +45 Rep · +1 Streak (cooldown 3 hari)',
  },

  // List 3: Wisdom & Resonance Blessings
  {
    id: 'xp_boost_6h',
    kind: 'xp_boost',
    category: 'blessing',
    name: 'Spark of Focus (6 Jam)',
    cost: 650,
    boostMult: 1.1,
    durationMs: 6 * HOUR_MS,
    summary: '+10% Discord Chat & Voice XP selama 6 jam',
  },
  {
    id: 'xp_boost_12h',
    kind: 'xp_boost',
    category: 'blessing',
    name: 'Dawn Orator Charm (12 Jam)',
    cost: 1450,
    boostMult: 1.15,
    durationMs: 12 * HOUR_MS,
    summary: '+15% Discord Chat & Voice XP selama 12 jam',
  },
  {
    id: 'xp_boost_24h',
    kind: 'xp_boost',
    category: 'blessing',
    name: "Oracle's Wisdom Blessing (24 Jam)",
    cost: 2900,
    boostMult: 1.2,
    durationMs: 24 * HOUR_MS,
    summary: '+20% Discord Chat & Voice XP selama 24 jam',
  },
  {
    id: 'xp_boost_48h',
    kind: 'xp_boost',
    category: 'blessing',
    name: 'Aegis Marathon Seal (48 Jam)',
    cost: 6200,
    boostMult: 1.25,
    durationMs: 48 * HOUR_MS,
    summary: '+25% Discord Chat & Voice XP selama 48 jam',
  },
  {
    id: 'xp_boost_zenith',
    kind: 'xp_boost',
    category: 'blessing',
    name: 'Primordial Zenith Aura (24 Jam)',
    cost: 9800,
    boostMult: 1.35,
    durationMs: 24 * HOUR_MS,
    summary: '+35% Discord Chat & Voice XP selama 24 jam (Luxury)',
  },

  // List 4: Reputation & Civic Offerings
  {
    id: 'civic_tribute',
    kind: 'reputation',
    category: 'reputation',
    name: 'Citadel Alms Token',
    cost: 250,
    repGain: 10,
    cooldownMs: 12 * HOUR_MS,
    summary: '+10 Reputasi (cooldown 12 jam)',
  },
  {
    id: 'civic_offering',
    kind: 'reputation',
    category: 'reputation',
    name: 'Sanctum Civic Offering',
    cost: 750,
    repGain: 25,
    cooldownMs: 24 * HOUR_MS,
    summary: '+25 Reputasi (cooldown 24 jam)',
  },
  {
    id: 'civic_patron',
    kind: 'reputation',
    category: 'reputation',
    name: "Patron's Temple Endowment",
    cost: 1900,
    repGain: 50,
    cooldownMs: 48 * HOUR_MS,
    summary: '+50 Reputasi (cooldown 2 hari)',
  },
  {
    id: 'penance_edict',
    kind: 'reputation',
    category: 'reputation',
    name: 'Writ of Mortal Penance',
    cost: 2600,
    repGain: 85,
    requiresNegativeRep: true,
    cooldownMs: 72 * HOUR_MS,
    summary: '+85 Rep khusus akun reputasi < 0 (cooldown 3 hari)',
  },
  {
    id: 'civic_basilica',
    kind: 'reputation',
    category: 'reputation',
    name: 'Grand Basilica Benefaction',
    cost: 6400,
    repGain: 120,
    cooldownMs: 168 * HOUR_MS,
    summary: '+120 Reputasi agung (cooldown 7 hari)',
  },
];

// Cosmetics — Strict 4-Tier Hierarchy matching src/utils/coinShopHelpers.js
export const BOT_AVATAR_FRAMES = [
  { id: 'frame_obsidian', cosmeticKind: 'frame', theme: 'non_animasi', groupTitle: 'Border Profil', unlockedField: 'unlockedFrames', equippedField: 'equippedFrameId', name: 'Obsidian Matte Rim', cost: 160 },
  { id: 'frame_travertine', cosmeticKind: 'frame', theme: 'non_animasi', groupTitle: 'Border Profil', unlockedField: 'unlockedFrames', equippedField: 'equippedFrameId', name: 'Travertine Gold Ring', cost: 220 },
  { id: 'frame_bronze_reactive', cosmeticKind: 'frame', theme: 'non_animasi', groupTitle: 'Border Profil', unlockedField: 'unlockedFrames', equippedField: 'equippedFrameId', name: 'Bronze Seal Reactive Rim', cost: 380 },
  { id: 'frame_bronze', cosmeticKind: 'frame', theme: 'classic_anim', groupTitle: 'Border Profil', unlockedField: 'unlockedFrames', equippedField: 'equippedFrameId', name: 'Bronze Laurel Rim', cost: 750 },
  { id: 'frame_api_ember', cosmeticKind: 'frame', theme: 'api', groupTitle: 'Border Profil', unlockedField: 'unlockedFrames', equippedField: 'equippedFrameId', name: 'Pyre Inferno Halo', cost: 950 },
  { id: 'frame_laurel', cosmeticKind: 'frame', theme: 'classic_anim', groupTitle: 'Border Profil', unlockedField: 'unlockedFrames', equippedField: 'equippedFrameId', name: 'Verdant Canopy Wreath', cost: 1150 },
  { id: 'frame_kny_nichirin', cosmeticKind: 'frame', theme: 'kny', groupTitle: 'Border Profil', unlockedField: 'unlockedFrames', equippedField: 'equippedFrameId', name: 'Hinokami Flame Nichirin Rim', cost: 1350 },
  { id: 'frame_galaksi_orbit', cosmeticKind: 'frame', theme: 'galaksi', groupTitle: 'Border Profil', unlockedField: 'unlockedFrames', equippedField: 'equippedFrameId', name: 'Astral Orbit Ring', cost: 1650 },
  { id: 'frame_soul_wisp', cosmeticKind: 'frame', theme: 'soul', groupTitle: 'Border Profil', unlockedField: 'unlockedFrames', equippedField: 'equippedFrameId', name: 'Eidolon Wisp Crown', cost: 2350 },
  { id: 'frame_sovereign', cosmeticKind: 'frame', theme: 'classic_anim', groupTitle: 'Border Profil', unlockedField: 'unlockedFrames', equippedField: 'equippedFrameId', name: 'Amphoreus Sovereign Aureole', cost: 4800 },
  { id: 'frame_eternity', cosmeticKind: 'frame', theme: 'classic_anim', groupTitle: 'Border Profil', unlockedField: 'unlockedFrames', equippedField: 'equippedFrameId', name: 'Primordial Astral Corona', cost: 8500 },
];

export const BOT_PROFILE_BANNERS = [
  { id: 'pbanner_parchment', cosmeticKind: 'profile_banner', theme: 'non_animasi', groupTitle: 'Banner Profil', unlockedField: 'unlockedProfileBanners', equippedField: 'equippedProfileBannerId', name: 'Travertine Chronicle Canvas', cost: 220 },
  { id: 'pbanner_cursor_lamp', cosmeticKind: 'profile_banner', theme: 'non_animasi', groupTitle: 'Banner Profil', unlockedField: 'unlockedProfileBanners', equippedField: 'equippedProfileBannerId', name: 'Lantern Spotlight Canvas', cost: 520 },
  { id: 'pbanner_dawn', cosmeticKind: 'profile_banner', theme: 'classic_anim', groupTitle: 'Banner Profil', unlockedField: 'unlockedProfileBanners', equippedField: 'equippedProfileBannerId', name: 'Aegean Dawn Horizon', cost: 980 },
  { id: 'pbanner_canopy', cosmeticKind: 'profile_banner', theme: 'classic_anim', groupTitle: 'Banner Profil', unlockedField: 'unlockedProfileBanners', equippedField: 'equippedProfileBannerId', name: 'Whispering Canopy Mist', cost: 1350 },
  { id: 'pbanner_kny_hinokami', cosmeticKind: 'profile_banner', theme: 'kny', groupTitle: 'Banner Profil', unlockedField: 'unlockedProfileBanners', equippedField: 'equippedProfileBannerId', name: 'Hinokami Kagura: Sun Waltz Banner', cost: 1550 },
  { id: 'pbanner_api_forge', cosmeticKind: 'profile_banner', theme: 'api', groupTitle: 'Banner Profil', unlockedField: 'unlockedProfileBanners', equippedField: 'equippedProfileBannerId', name: 'Ignis Crucible Horizon', cost: 1850 },
  { id: 'pbanner_galaksi_nebula', cosmeticKind: 'profile_banner', theme: 'galaksi', groupTitle: 'Banner Profil', unlockedField: 'unlockedProfileBanners', equippedField: 'equippedProfileBannerId', name: 'Starlight Nebula Veil', cost: 2950 },
  { id: 'pbanner_soul_sanctum', cosmeticKind: 'profile_banner', theme: 'soul', groupTitle: 'Banner Profil', unlockedField: 'unlockedProfileBanners', equippedField: 'equippedProfileBannerId', name: 'Phantom Soul Sanctum', cost: 4200 },
];

export const BOT_LEADERBOARD_BANNERS = [
  { id: 'lbanner_hairline', cosmeticKind: 'leaderboard_banner', theme: 'non_animasi', groupTitle: 'Banner Leaderboard', unlockedField: 'unlockedLeaderboardBanners', equippedField: 'equippedLeaderboardBannerId', name: 'Parchment Ledger Stripe', cost: 180 },
  { id: 'lbanner_hover_glint', cosmeticKind: 'leaderboard_banner', theme: 'non_animasi', groupTitle: 'Banner Leaderboard', unlockedField: 'unlockedLeaderboardBanners', equippedField: 'equippedLeaderboardBannerId', name: 'Gilded Edge Reactive Bar', cost: 440 },
  { id: 'lbanner_amber', cosmeticKind: 'leaderboard_banner', theme: 'classic_anim', groupTitle: 'Banner Leaderboard', unlockedField: 'unlockedLeaderboardBanners', equippedField: 'equippedLeaderboardBannerId', name: 'Citadel Amber Ribbon', cost: 780 },
  { id: 'lbanner_api_wake', cosmeticKind: 'leaderboard_banner', theme: 'api', groupTitle: 'Banner Leaderboard', unlockedField: 'unlockedLeaderboardBanners', equippedField: 'equippedLeaderboardBannerId', name: 'Cinder Flame Wake', cost: 1150 },
  { id: 'lbanner_verdant', cosmeticKind: 'leaderboard_banner', theme: 'classic_anim', groupTitle: 'Banner Leaderboard', unlockedField: 'unlockedLeaderboardBanners', equippedField: 'equippedLeaderboardBannerId', name: 'Sanctum Emerald Surge', cost: 1450 },
  { id: 'lbanner_kny_water', cosmeticKind: 'leaderboard_banner', theme: 'kny', groupTitle: 'Banner Leaderboard', unlockedField: 'unlockedLeaderboardBanners', equippedField: 'equippedLeaderboardBannerId', name: 'Mizu no Kokyu: Woodblock Surge', cost: 1650 },
  { id: 'lbanner_galaksi_rift', cosmeticKind: 'leaderboard_banner', theme: 'galaksi', groupTitle: 'Banner Leaderboard', unlockedField: 'unlockedLeaderboardBanners', equippedField: 'equippedLeaderboardBannerId', name: 'Celestial Starlight Stream', cost: 1950 },
  { id: 'lbanner_soul_current', cosmeticKind: 'leaderboard_banner', theme: 'soul', groupTitle: 'Banner Leaderboard', unlockedField: 'unlockedLeaderboardBanners', equippedField: 'equippedLeaderboardBannerId', name: 'Spectral Soul Current', cost: 2750 },
];

export const BOT_NAME_EFFECTS = [
  { id: 'name_parchment', cosmeticKind: 'name_effect', theme: 'non_animasi', groupTitle: 'Efek Nama', unlockedField: 'unlockedNameEffects', equippedField: 'equippedNameEffectId', name: 'Sepia Archivist Ink', cost: 150 },
  { id: 'name_reactive_tint', cosmeticKind: 'name_effect', theme: 'non_animasi', groupTitle: 'Efek Nama', unlockedField: 'unlockedNameEffects', equippedField: 'equippedNameEffectId', name: 'Sunlit Bronze Highlight', cost: 340 },
  { id: 'name_bronze', cosmeticKind: 'name_effect', theme: 'classic_anim', groupTitle: 'Efek Nama', unlockedField: 'unlockedNameEffects', equippedField: 'equippedNameEffectId', name: 'Gilded Bronze Ink', cost: 650 },
  { id: 'name_api_blaze', cosmeticKind: 'name_effect', theme: 'api', groupTitle: 'Efek Nama', unlockedField: 'unlockedNameEffects', equippedField: 'equippedNameEffectId', name: 'Blazing Pyre Script', cost: 850 },
  { id: 'name_galaksi_prism', cosmeticKind: 'name_effect', theme: 'galaksi', groupTitle: 'Efek Nama', unlockedField: 'unlockedNameEffects', equippedField: 'equippedNameEffectId', name: 'Galactic Prism Ink', cost: 1350 },
  { id: 'name_kny_crimson', cosmeticKind: 'name_effect', theme: 'kny', groupTitle: 'Efek Nama', unlockedField: 'unlockedNameEffects', equippedField: 'equippedNameEffectId', name: 'Nichirin Crimson-Gold Ink', cost: 1450 },
  { id: 'name_soul_ethereal', cosmeticKind: 'name_effect', theme: 'soul', groupTitle: 'Efek Nama', unlockedField: 'unlockedNameEffects', equippedField: 'equippedNameEffectId', name: 'Soulbound Ethereal Glow', cost: 1900 },
];

export const BOT_DRAWER_THEMES = [
  { id: 'dbanner_slate', cosmeticKind: 'drawer_theme', theme: 'non_animasi', groupTitle: 'Drawer Profil', unlockedField: 'unlockedDrawerThemes', equippedField: 'equippedDrawerThemeId', name: 'Obsidian Slate Drawer', cost: 240 },
  { id: 'dbanner_cursor_aura', cosmeticKind: 'drawer_theme', theme: 'non_animasi', groupTitle: 'Drawer Profil', unlockedField: 'unlockedDrawerThemes', equippedField: 'equippedDrawerThemeId', name: 'Gilded Tracer Drawer', cost: 560 },
  { id: 'dbanner_kny_wisteria', cosmeticKind: 'drawer_theme', theme: 'kny', groupTitle: 'Drawer Profil', unlockedField: 'unlockedDrawerThemes', equippedField: 'equippedDrawerThemeId', name: 'Fujikasane Wisteria & Kocho Drawer', cost: 1850 },
  { id: 'dbanner_api_sanctum', cosmeticKind: 'drawer_theme', theme: 'api', groupTitle: 'Drawer Profil', unlockedField: 'unlockedDrawerThemes', equippedField: 'equippedDrawerThemeId', name: 'Cinder Pyre Drawer', cost: 2150 },
  { id: 'dbanner_galaksi_void', cosmeticKind: 'drawer_theme', theme: 'galaksi', groupTitle: 'Drawer Profil', unlockedField: 'unlockedDrawerThemes', equippedField: 'equippedDrawerThemeId', name: 'Astral Deep Drawer', cost: 3450 },
  { id: 'dbanner_soul_sanctuary', cosmeticKind: 'drawer_theme', theme: 'soul', groupTitle: 'Drawer Profil', unlockedField: 'unlockedDrawerThemes', equippedField: 'equippedDrawerThemeId', name: 'Eidolon Veil Drawer', cost: 4800 },
];

export const BOT_ALL_COSMETICS = [
  ...BOT_AVATAR_FRAMES,
  ...BOT_PROFILE_BANNERS,
  ...BOT_LEADERBOARD_BANNERS,
  ...BOT_NAME_EFFECTS,
  ...BOT_DRAWER_THEMES,
];

export const BOT_COSMETIC_PACKAGES = [
  {
    id: 'pkg_api',
    theme: 'api',
    name: 'Inferno Sovereign Package (Tema Api)',
    itemIds: ['frame_api_ember', 'pbanner_api_forge', 'lbanner_api_wake', 'name_api_blaze', 'dbanner_api_sanctum'],
    cost: 5950,
  },
  {
    id: 'pkg_galaksi',
    theme: 'galaksi',
    name: 'Astral Galaxy Package (Tema Galaksi)',
    itemIds: ['frame_galaksi_orbit', 'pbanner_galaksi_nebula', 'lbanner_galaksi_rift', 'name_galaksi_prism', 'dbanner_galaksi_void'],
    cost: 9650,
  },
  {
    id: 'pkg_soul',
    theme: 'soul',
    name: 'Spectral Soul Package (Tema Soul)',
    itemIds: ['frame_soul_wisp', 'pbanner_soul_sanctum', 'lbanner_soul_current', 'name_soul_ethereal', 'dbanner_soul_sanctuary'],
    cost: 13500,
  },
  {
    id: 'pkg_kny',
    theme: 'kny',
    name: 'Kimetsu no Yaiba: Demon Slayer Package',
    itemIds: ['frame_kny_nichirin', 'pbanner_kny_hinokami', 'lbanner_kny_water', 'name_kny_crimson', 'dbanner_kny_wisteria'],
    cost: 6700,
  },
];

export function resolveBotShopDiscountedPrice(baseCost, targetKind, targetId, rawDiscounts = null) {
  const cleanBase = Math.max(0, Math.round(Number(baseCost) || 0));
  const d = rawDiscounts || getBotConfig()?.shopDiscounts || {};
  const clamp = (v) => Math.max(0, Math.min(90, Math.round(Number(v) || 0)));
  const overrides = d.overrides && typeof d.overrides === 'object' ? d.overrides : {};

  let pct = 0;
  if (targetId && Object.prototype.hasOwnProperty.call(overrides, targetId)) {
    pct = clamp(overrides[targetId]);
  } else if (d.mode === 'all_global') {
    pct = clamp(d.globalAllPct);
  } else if (d.mode === 'category_global') {
    if (targetKind === 'item') pct = clamp(d.globalItemPct);
    else if (targetKind === 'cosmetic') pct = clamp(d.globalCosmeticPct);
    else if (targetKind === 'package') pct = clamp(d.globalPackagePct);
  }

  const finalCost =
    cleanBase <= 0 ? 0 : Math.max(1, Math.round((cleanBase * (100 - pct)) / 100));
  return { baseCost: cleanBase, discountPct: pct, finalCost, hasDiscount: pct > 0 && finalCost < cleanBase };
}

export function evaluateBotPackagePricing(pkg, memberDoc, rawDiscounts = null) {
  const members = (pkg?.itemIds || [])
    .map((id) => BOT_ALL_COSMETICS.find((c) => c.id === id))
    .filter(Boolean);
  const separateTotal = members.reduce((s, m) => s + (Number(m.cost) || 0), 0);
  const missingItems = members.filter((m) => {
    const arr = Array.isArray(memberDoc?.[m.unlockedField]) ? memberDoc[m.unlockedField] : [];
    return !arr.includes(m.id);
  });
  const ratio = separateTotal > 0 ? pkg.cost / separateTotal : 1;
  const missingSum = missingItems.reduce((s, m) => s + (Number(m.cost) || 0), 0);
  const proratedBase =
    missingItems.length === members.length
      ? pkg.cost
      : missingItems.length === 0
        ? 0
        : Math.max(1, Math.round(missingSum * ratio));

  const disc = resolveBotShopDiscountedPrice(proratedBase, 'package', pkg.id, rawDiscounts);
  return {
    members,
    missingItems,
    allOwned: missingItems.length === 0 && members.length > 0,
    separateTotal,
    ...disc,
  };
}

function clampRep(val) {
  return Math.max(-1000, Math.min(1000, Math.round(Number(val) || 0)));
}

function formatBotCooldown(remMs) {
  const totalMins = Math.ceil(Math.max(0, remMs) / 60000);
  const days = Math.floor(totalMins / (24 * 60));
  const hrs = Math.floor((totalMins % (24 * 60)) / 60);
  const mins = totalMins % 60;
  if (days > 0) return `${days}h ${hrs}j`;
  return `${hrs}j ${String(mins).padStart(2, '0')}m`;
}

export async function executeBotCoinShopPurchase(client, userOrMember, rawItemId, { sourceChannel = null } = {}) {
  const uid = String(userOrMember?.id || '').trim();
  const key = String(rawItemId || '').trim().toLowerCase();
  if (!uid || !key) return { ok: false, reason: 'invalid_input' };

  const pkgItem = BOT_COSMETIC_PACKAGES.find(
    (p) => p.id.toLowerCase() === key || p.name.toLowerCase() === key
  );
  const shopItem = BOT_COIN_SHOP_ITEMS.find(
    (i) => i.id.toLowerCase() === key || i.name.toLowerCase() === key
  );
  const cosmeticItem = BOT_ALL_COSMETICS.find(
    (c) => c.id.toLowerCase() === key || c.name.toLowerCase() === key
  );

  let customTitle = null;
  if (!pkgItem && !shopItem && !cosmeticItem) {
    const titlesSnap = await db.collection('titles').get();
    const match = titlesSnap.docs.find((d) => {
      const data = d.data();
      return d.id.toLowerCase() === key || String(data?.name || '').toLowerCase() === key;
    });
    if (match) {
      customTitle = { id: match.id, ...match.data() };
    }
  }

  if (!pkgItem && !shopItem && !cosmeticItem && !customTitle) {
    return { ok: false, reason: 'item_not_found' };
  }

  const lbRef = db.collection('leaderboard').doc(uid);
  const userObj = userOrMember?.user || userOrMember;
  const fallbackName = userOrMember?.displayName || userObj?.globalName || userObj?.username || 'Citizen';
  const fallbackHandle = userObj?.username || `citizen_${uid.slice(-4)}`;
  const activeDiscounts = getBotConfig()?.shopDiscounts;

  const txResult = await db.runTransaction(async (tx) => {
    const snap = await tx.get(lbRef);
    const cur = snap.exists ? snap.data() : {};
    const curCoins = Math.max(0, Number(cur.coins ?? 250) || 0);
    const curRep = clampRep(cur.reputation ?? 0);
    const curChat = cur.chatXp ?? Math.round((cur.xp || 0) * 0.56);
    const curVoice = cur.voiceXp ?? Math.max(0, (cur.xp || 0) - curChat);
    const curXp = cur.xp ?? curChat + curVoice;
    const prevLevel = cur.level || computeLevelFromXp(curXp);
    const unlockedTitles = Array.isArray(cur.unlockedTitles) ? [...cur.unlockedTitles] : [];
    const curCooldowns = cur.shopCooldowns && typeof cur.shopCooldowns === 'object' ? { ...cur.shopCooldowns } : {};

    let cost = 0;
    let patch = {};
    let detailLabel = '';
    let rewardLabel = '';
    let itemLogReason = '';
    const now = Date.now();
    const nowIso = new Date(now).toISOString();

    if (pkgItem) {
      const evalPkg = evaluateBotPackagePricing(pkgItem, cur, activeDiscounts);
      if (evalPkg.allOwned) {
        const equipPatch = {};
        evalPkg.members.forEach((m) => {
          equipPatch[m.equippedField] = m.id;
        });
        tx.set(
          lbRef,
          { ...equipPatch, updatedAt: nowIso, _serverSyncedAt: FieldValue.serverTimestamp() },
          { merge: true }
        );
        return {
          ok: true,
          reEquipped: true,
          itemName: pkgItem.name,
          cost: 0,
          balanceAfter: curCoins,
          rewardLabel: 'Seluruh Set Package Dipasang',
        };
      }
      cost = evalPkg.finalCost;
      if (curCoins < cost) return { ok: false, reason: 'insufficient_coins', needed: cost, balance: curCoins };
      patch = { coins: curCoins - cost };
      evalPkg.members.forEach((m) => {
        const owned = Array.isArray(cur[m.unlockedField]) ? cur[m.unlockedField] : [];
        patch[m.unlockedField] = [...new Set([...owned, m.id])];
        patch[m.equippedField] = m.id;
      });
      detailLabel = `Membeli Package "${pkgItem.name}" (${evalPkg.missingItems.length} kosmetik dibuka)`;
      rewardLabel = `Set ${pkgItem.theme.toUpperCase()} Terbuka & Terpasang`;
    } else if (shopItem) {
      cost = resolveBotShopDiscountedPrice(shopItem.cost, 'item', shopItem.id, activeDiscounts).finalCost;
      if (curCoins < cost) return { ok: false, reason: 'insufficient_coins', needed: cost, balance: curCoins };

      if (shopItem.requiresNegativeRep && curRep >= 0) {
        return { ok: false, reason: 'neg_rep_only', itemName: shopItem.name };
      }

      if (shopItem.cooldownMs > 0) {
        const lastRaw =
          curCooldowns[shopItem.id] ||
          (shopItem.id === 'civic_offering' ? cur.lastCivicOfferingAt : '');
        const lastMs = lastRaw ? new Date(lastRaw).getTime() : 0;
        const rem = Number.isFinite(lastMs) && lastMs > 0 ? Math.max(0, lastMs + shopItem.cooldownMs - now) : 0;
        if (rem > 0) {
          return { ok: false, reason: 'cooldown', cooldownLabel: formatBotCooldown(rem) };
        }
      }

      if (shopItem.kind === 'xp_scroll') {
        const splitTotal = Math.max(0, Number(shopItem.xpGain) || 0);
        const half = Math.round(splitTotal / 2);
        const chatGain =
          typeof shopItem.chatXpGain === 'number' ? Math.max(0, shopItem.chatXpGain) : half;
        const voiceGain =
          typeof shopItem.voiceXpGain === 'number'
            ? Math.max(0, shopItem.voiceXpGain)
            : Math.max(0, splitTotal - half);
        const totalXpGain = chatGain + voiceGain;
        const repGain = Math.max(0, Number(shopItem.repGain) || 0);
        const streakGain = Math.max(0, Number(shopItem.streakGain) || 0);

        const nextChat = curChat + chatGain;
        const nextVoice = curVoice + voiceGain;
        const nextXp = nextChat + nextVoice;
        const nextLevel = computeLevelFromXp(nextXp);
        const nextRep = clampRep(curRep + repGain);

        const rewardParts = [];
        if (totalXpGain > 0) {
          if (chatGain > 0 && voiceGain === 0) rewardParts.push(`+${chatGain} Chat XP`);
          else if (voiceGain > 0 && chatGain === 0) rewardParts.push(`+${voiceGain} Voice XP`);
          else rewardParts.push(`+${totalXpGain} XP`);
        }
        if (repGain > 0) rewardParts.push(`+${repGain} Rep`);
        if (streakGain > 0) rewardParts.push(`+${streakGain} Streak`);

        const liveStreak = streakGain > 0 ? getLiveStreakSummary(cur) : null;
        const nextStreakDays = streakGain > 0 ? (liveStreak?.totalDays || 0) + streakGain : undefined;
        patch = {
          coins: curCoins - cost,
          ...(chatGain > 0 ? { chatXp: nextChat } : {}),
          ...(voiceGain > 0 ? { voiceXp: nextVoice } : {}),
          ...(totalXpGain > 0 ? { xp: nextXp, level: nextLevel } : {}),
          ...(repGain > 0 ? { reputation: nextRep } : {}),
          ...(streakGain > 0
            ? {
                streakDays: nextStreakDays,
                bestStreakDays: Math.max(Number(cur.bestStreakDays) || 0, nextStreakDays),
                lastStreakBonusDayKey: getJakartaDayKey(),
              }
            : {}),
          ...(shopItem.cooldownMs > 0 ? { shopCooldowns: { ...curCooldowns, [shopItem.id]: nowIso } } : {}),
        };
        detailLabel = `Membeli ${shopItem.name} (${rewardParts.join(' · ')})`;
        rewardLabel = `${rewardParts.join(' · ')} (LV.${nextLevel})`;
        itemLogReason = `${shopItem.name} (Treasury Coins)`;
      } else if (shopItem.kind === 'xp_boost') {
        const prevExpMs = cur.xpBoostExpiresAt ? new Date(cur.xpBoostExpiresAt).getTime() : 0;
        const boostStillActive = Number.isFinite(prevExpMs) && prevExpMs > now;
        const baseStart = boostStillActive ? prevExpMs : now;
        const maxCap = now + BOT_XP_BOOST_MAX_STACK_MS;
        const nextExpMs = Math.min(maxCap, baseStart + shopItem.durationMs);
        const prevRate = boostStillActive && Number(cur.xpBoostRate) > 1 ? Number(cur.xpBoostRate) : 1;
        const itemRate = Number(shopItem.boostMult) > 1 ? Number(shopItem.boostMult) : BOT_XP_BOOST_MULT;
        const appliedRate = Math.max(prevRate, itemRate);
        const appliedPct = Math.round((appliedRate - 1) * 100);
        const durHours = Math.round(shopItem.durationMs / HOUR_MS);

        patch = {
          coins: curCoins - cost,
          xpBoostExpiresAt: new Date(nextExpMs).toISOString(),
          xpBoostRate: appliedRate,
        };
        detailLabel = `Mengaktifkan ${shopItem.name} (+${appliedPct}% XP)`;
        rewardLabel = `+${appliedPct}% XP Discord (+${durHours}j)`;
      } else if (shopItem.kind === 'reputation') {
        const nextRep = clampRep(curRep + shopItem.repGain);
        patch = {
          coins: curCoins - cost,
          reputation: nextRep,
          shopCooldowns: { ...curCooldowns, [shopItem.id]: nowIso },
          ...(shopItem.id === 'civic_offering' ? { lastCivicOfferingAt: nowIso } : {}),
        };
        detailLabel = `Persembahan ${shopItem.name} (+${shopItem.repGain} Rep)`;
        rewardLabel = `+${shopItem.repGain} Rep`;
        itemLogReason = `${shopItem.name} (Treasury Coins)`;
      }
    } else if (cosmeticItem) {
      const owned = Array.isArray(cur[cosmeticItem.unlockedField]) ? [...cur[cosmeticItem.unlockedField]] : [];
      if (owned.includes(cosmeticItem.id)) {
        tx.set(
          lbRef,
          { [cosmeticItem.equippedField]: cosmeticItem.id, updatedAt: nowIso, _serverSyncedAt: FieldValue.serverTimestamp() },
          { merge: true }
        );
        return {
          ok: true,
          reEquipped: true,
          itemName: cosmeticItem.name,
          cost: 0,
          balanceAfter: curCoins,
          rewardLabel: `${cosmeticItem.groupTitle} Dipasang`,
        };
      }
      cost = resolveBotShopDiscountedPrice(
        cosmeticItem.cost,
        'cosmetic',
        cosmeticItem.id,
        activeDiscounts
      ).finalCost;
      if (curCoins < cost) return { ok: false, reason: 'insufficient_coins', needed: cost, balance: curCoins };
      patch = {
        coins: curCoins - cost,
        [cosmeticItem.unlockedField]: [...owned, cosmeticItem.id],
        [cosmeticItem.equippedField]: cosmeticItem.id,
      };
      detailLabel = `Membeli kosmetik ${cosmeticItem.groupTitle}: "${cosmeticItem.name}"`;
      rewardLabel = `${cosmeticItem.groupTitle} Terpasang`;
    } else if (customTitle) {
      const price = Math.max(0, Number(customTitle.coinPrice) || 0);
      if (price <= 0) return { ok: false, reason: 'title_not_for_sale', titleName: customTitle.name };
      if (typeof customTitle.minReputation === 'number' && curRep < customTitle.minReputation) {
        return { ok: false, reason: 'rep_locked', minRep: customTitle.minReputation };
      }
      if (unlockedTitles.includes(customTitle.id)) {
        return { ok: false, reason: 'already_owned', itemName: customTitle.name };
      }
      cost = price;
      if (curCoins < cost) return { ok: false, reason: 'insufficient_coins', needed: cost, balance: curCoins };
      patch = {
        coins: curCoins - cost,
        unlockedTitles: [...unlockedTitles, customTitle.id],
        equippedTitleId: customTitle.id,
      };
      detailLabel = `Membeli Title "${customTitle.name}"`;
      rewardLabel = 'Title Terpasang';
    }

    const updated = {
      ...cur,
      discordId: uid,
      username: cur.username || fallbackHandle,
      displayName: cur.displayName || fallbackName,
      ...patch,
      updatedAt: nowIso,
      _serverSyncedAt: FieldValue.serverTimestamp(),
    };
    tx.set(lbRef, updated, { merge: true });

    return {
      ok: true,
      itemName: pkgItem?.name || shopItem?.name || cosmeticItem?.name || customTitle?.name,
      kind: pkgItem ? 'package' : shopItem?.kind || cosmeticItem?.cosmeticKind || 'title',
      cost,
      balanceAfter: updated.coins,
      prevLevel,
      nextLevel: updated.level || prevLevel,
      nextXp: updated.xp || curXp,
      prevRep: curRep,
      nextRep: updated.reputation ?? curRep,
      rewardLabel,
      detailLabel,
      itemLogReason,
      actorName: updated.displayName,
      tier: updated.tier || 'Mortal',
      avatar: updated.avatar || '',
    };
  });

  if (txResult?.ok && !txResult.reEquipped) {
    if (txResult.nextLevel > txResult.prevLevel) {
      notifyLevelUp(client, {
        discordId: uid,
        username: fallbackHandle,
        displayName: txResult.actorName,
        avatar: txResult.avatar,
        oldLevel: txResult.prevLevel,
        newLevel: txResult.nextLevel,
        totalXp: txResult.nextXp,
        source: `Treasury Shop (${txResult.itemName})`,
        sourceChannel,
      }).catch(() => {});
    }

    if (txResult.nextRep > txResult.prevRep) {
      const repUpgrade = evaluateReputationTierUpgrade(txResult.prevRep, txResult.nextRep);
      if (repUpgrade.upgraded) {
        notifyTierUp(client, {
          discordId: uid,
          username: fallbackHandle,
          displayName: txResult.actorName,
          avatar: txResult.avatar,
          tierKind: 'Reputation Tier',
          oldTier: repUpgrade.oldTier,
          newTier: repUpgrade.newTier,
          note: `${txResult.itemName} (+${txResult.nextRep - txResult.prevRep} Rep)`,
          sourceChannel,
        }).catch(() => {});
      }
      await db
        .collection('reputationLogs')
        .doc(`replog-${Date.now()}`)
        .set({
          id: `replog-${Date.now()}`,
          targetId: uid,
          targetName: txResult.actorName,
          targetUsername: fallbackHandle,
          delta: txResult.nextRep - txResult.prevRep,
          mode: 'commend',
          reason: txResult.itemLogReason || `${txResult.itemName} (Treasury Coins)`,
          actorName: txResult.actorName,
          actorTier: txResult.tier,
          createdAt: new Date().toISOString(),
          _serverSyncedAt: FieldValue.serverTimestamp(),
        })
        .catch(() => {});
    }

    pushActivityPulse({
      type: 'boost',
      actor: txResult.actorName,
      tier: txResult.tier,
      detail: txResult.detailLabel,
      metric: `-${txResult.cost} Coins`,
    });

    if (txResult.kind === 'title' && uid) {
      pushWebsiteNotification({
        category: 'title',
        scope: 'user',
        targetDiscordId: uid,
        title: `Title Baru Dibuka · ${txResult.itemName}`,
        message: `Title "${txResult.itemName}" berhasil dibeli seharga ${Number(txResult.cost || 0).toLocaleString()} Coins lewat Discord Bot.`,
        badgeText: 'Title',
        actorName: txResult.actorName,
        linkPage: 'profile',
        linkTargetId: uid,
      }).catch(() => {});
    }
  }

  return txResult;
}

export async function transferBotCoins(senderUser, targetUser, amount, note = '') {
  const senderId = String(senderUser?.id || '').trim();
  const targetId = String(targetUser?.id || '').trim();
  const cleanAmount = Math.round(Number(amount) || 0);

  if (!senderId || !targetId) return { ok: false, reason: 'invalid_user' };
  if (senderId === targetId) return { ok: false, reason: 'self_transfer' };
  if (targetUser?.bot) return { ok: false, reason: 'target_bot' };
  if (cleanAmount < BOT_MIN_COIN_TRANSFER) {
    return { ok: false, reason: 'min_amount', minAmount: BOT_MIN_COIN_TRANSFER };
  }

  const senderRef = db.collection('leaderboard').doc(senderId);
  const targetRef = db.collection('leaderboard').doc(targetId);

  const txResult = await db.runTransaction(async (tx) => {
    const [sSnap, tSnap] = await Promise.all([tx.get(senderRef), tx.get(targetRef)]);
    const sCur = sSnap.exists ? sSnap.data() : {};
    const tCur = tSnap.exists ? tSnap.data() : {};

    const sCoins = Math.max(0, Number(sCur.coins ?? 250) || 0);
    if (sCoins < cleanAmount) {
      return { ok: false, reason: 'insufficient_coins', balance: sCoins, needed: cleanAmount };
    }
    const tCoins = Math.max(0, Number(tCur.coins ?? 250) || 0);
    const nextSenderCoins = sCoins - cleanAmount;
    const nextTargetCoins = tCoins + cleanAmount;
    const nowIso = new Date().toISOString();

    tx.set(
      senderRef,
      {
        discordId: senderId,
        username: sCur.username || senderUser.username,
        displayName: sCur.displayName || senderUser.globalName || senderUser.username,
        coins: nextSenderCoins,
        updatedAt: nowIso,
        _serverSyncedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
    tx.set(
      targetRef,
      {
        discordId: targetId,
        username: tCur.username || targetUser.username,
        displayName: tCur.displayName || targetUser.globalName || targetUser.username,
        coins: nextTargetCoins,
        updatedAt: nowIso,
        _serverSyncedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

    return {
      ok: true,
      amount: cleanAmount,
      note: String(note || '').trim(),
      senderName: sCur.displayName || senderUser.username,
      targetName: tCur.displayName || targetUser.username,
      senderBalanceAfter: nextSenderCoins,
      targetBalanceAfter: nextTargetCoins,
      senderTier: sCur.tier || 'Mortal',
    };
  });

  if (txResult?.ok) {
    pushActivityPulse({
      type: 'boost',
      actor: txResult.senderName,
      tier: txResult.senderTier,
      detail: `Mengirim ${cleanAmount.toLocaleString()} Coins ke ${txResult.targetName}${txResult.note ? ` (${txResult.note})` : ''}`,
      metric: `${cleanAmount.toLocaleString()} Coins`,
    });
    pushWebsiteNotification({
      category: 'coins',
      scope: 'user',
      targetDiscordId: targetId,
      title: `Transfer Coins Diterima · +${cleanAmount.toLocaleString()} Coins`,
      message: `${txResult.senderName} mengirimkan ${cleanAmount.toLocaleString()} Coins kepada Anda${txResult.note ? ` dengan pesan: "${txResult.note}"` : ''}. Saldo kini: ${txResult.targetBalanceAfter.toLocaleString()} Coins.`,
      badgeText: `+${cleanAmount.toLocaleString()} Coins`,
      actorName: txResult.senderName,
      linkPage: 'transfer',
    }).catch(() => {});
  }

  return txResult;
}

export async function grantBotMemberCoins({
  targetUser,
  member = null,
  amount = 0,
  note = '',
  actorName = 'Dewan GOD',
  actorTier = 'GOD',
  tierOverride = '',
  avatarUrl = '',
} = {}) {
  const targetId = String(targetUser?.id || '').trim();
  const cleanAmount = Math.round(Number(amount) || 0);
  const cleanNote = String(note || '').trim().slice(0, 120);

  if (!targetId) return { ok: false, reason: 'invalid_user' };
  if (targetUser?.bot) return { ok: false, reason: 'target_bot' };
  if (!cleanAmount) return { ok: false, reason: 'zero_amount' };

  const targetRef = db.collection('leaderboard').doc(targetId);

  const txResult = await db.runTransaction(async (tx) => {
    const tSnap = await tx.get(targetRef);
    const tCur = tSnap.exists ? tSnap.data() : {};
    const prevCoins = Math.max(0, Number(tCur.coins ?? 250) || 0);
    const nextCoins = Math.max(0, prevCoins + cleanAmount);
    const nowIso = new Date().toISOString();
    const resolvedName =
      member?.displayName ||
      tCur.displayName ||
      targetUser?.globalName ||
      targetUser?.username ||
      'Member';

    const payload = {
      discordId: targetId,
      username: targetUser?.username || tCur.username || `citizen_${targetId.slice(-4)}`,
      displayName: resolvedName,
      coins: nextCoins,
      updatedAt: nowIso,
      _serverSyncedAt: FieldValue.serverTimestamp(),
    };
    if (avatarUrl) payload.avatar = avatarUrl;
    if (tierOverride) payload.tier = tierOverride;

    tx.set(targetRef, payload, { merge: true });

    return {
      ok: true,
      amount: cleanAmount,
      deltaApplied: nextCoins - prevCoins,
      previousBalance: prevCoins,
      balanceAfter: nextCoins,
      note: cleanNote,
      targetName: resolvedName,
      targetTier: tierOverride || tCur.tier || 'Mortal',
    };
  });

  if (txResult?.ok) {
    pushActivityPulse({
      type: 'boost',
      actor: actorName,
      tier: actorTier,
      detail: `${cleanAmount >= 0 ? 'Memberikan' : 'Menyesuaikan'} ${cleanAmount >= 0 ? `+${cleanAmount.toLocaleString()}` : cleanAmount.toLocaleString()} Coins untuk ${txResult.targetName}${cleanNote ? ` (${cleanNote})` : ''}`,
      metric: `${txResult.balanceAfter.toLocaleString()} Coins`,
    });
    pushWebsiteNotification({
      category: 'coins',
      scope: 'user',
      targetDiscordId: targetId,
      title:
        cleanAmount >= 0
          ? `Gold / Coins dari Dewan GOD · +${cleanAmount.toLocaleString()} Coins`
          : `Penyesuaian Coins Dewan GOD · ${cleanAmount.toLocaleString()} Coins`,
      message: cleanNote
        ? `${actorName} menyertakan pesan: "${cleanNote}". Saldo Anda sekarang ${txResult.balanceAfter.toLocaleString()} Coins.`
        : `${actorName} memperbarui saldo Gold / Coins Anda menjadi ${txResult.balanceAfter.toLocaleString()} Coins.`,
      badgeText: `${cleanAmount >= 0 ? `+${cleanAmount.toLocaleString()}` : cleanAmount.toLocaleString()} Coins`,
      actorName,
      linkPage: 'guild',
    }).catch(() => {});
  }

  return txResult;
}
