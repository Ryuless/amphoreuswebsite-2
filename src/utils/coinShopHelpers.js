export const XP_BOOST_DURATION_MS = 24 * 60 * 60 * 1000;
export const XP_BOOST_MAX_STACK_MS = 72 * 60 * 60 * 1000;
export const XP_BOOST_MULTIPLIER = 1.2;
export const CIVIC_OFFERING_COOLDOWN_MS = 24 * 60 * 60 * 1000;
export const MIN_COIN_TRANSFER = 10;
export const SHOP_ITEMS_PER_LIST = 5;

const HOUR_MS = 60 * 60 * 1000;

export const DEFAULT_SHOP_DISCOUNTS = {
  mode: 'none', // 'none' | 'all_global' | 'category_global'
  globalAllPct: 0,
  globalItemPct: 0,
  globalCosmeticPct: 0,
  globalPackagePct: 0,
  overrides: {},
};

export const COSMETIC_TIER_LABELS = {
  1: 'Beranimasi · Interaktif',
  2: 'Beranimasi · Non-Interaktif',
  3: 'Non-Animasi · Interaktif',
  4: 'Non-Animasi · Non-Interaktif',
};

export const COSMETIC_THEME_META = {
  api: { id: 'api', label: 'Tema Api', accent: '#f97316' },
  galaksi: { id: 'galaksi', label: 'Tema Galaksi', accent: '#6aa6e8' },
  soul: { id: 'soul', label: 'Tema Soul', accent: '#2dd4bf' },
  kny: { id: 'kny', label: 'Kimetsu no Yaiba', accent: '#dc2626' },
  classic_anim: { id: 'classic_anim', label: 'Klasik Beranimasi', accent: '#e2ac57' },
  non_animasi: { id: 'non_animasi', label: 'Non-Animasi (Terpisah)', accent: '#8b94a8' },
};

export const SHOP_CATEGORY_SECTIONS = [
  {
    id: 'xp',
    kicker: 'List 01 · Progresi & Level',
    title: 'EXP Scrolls & Tomes',
    description:
      'Tambahan EXP instan yang dibagi rata ke Chat & Voice XP. Biaya per XP meningkat di paket besar agar progres tetap seimbang.',
  },
  {
    id: 'specialist',
    kicker: 'List 02 · Spesialisasi & Kontrak',
    title: 'Specialized & Guild Contracts',
    description:
      'Dorong divisi Chat atau Voice Leaderboard secara spesifik, jaga Streak harian, hingga kontrak ekspedisi kelas atas.',
  },
  {
    id: 'blessing',
    kicker: 'List 03 · Buff Discord Aktif',
    title: 'Wisdom & Resonance Blessings',
    description:
      'Bonus persentase Discord Chat & Voice XP selama aktif mengobrol atau berada di Voice (durasi stack maksimal 72 jam).',
  },
  {
    id: 'reputation',
    kicker: 'List 04 · Kehormatan & Penebusan',
    title: 'Reputation & Civic Offerings',
    description:
      'Persembahan Treasury berbatas cooldown ketat untuk menaikkan Reputasi atau meredam skor negatif tanpa merusak keseimbangan.',
  },
];

export const COSMETIC_GROUPS = [
  {
    id: 'frames',
    kind: 'frame',
    kicker: 'List 05 · Border Avatar Profil',
    title: 'Avatar & Profile Borders',
    description:
      'Koleksi Border bertema Api, Galaksi, Soul hingga Non-Animasi terpisah. Urutan harga: Non-Animasi < Beranimasi < Beranimasi Interaktif.',
    unlockedField: 'unlockedFrames',
    equippedField: 'equippedFrameId',
    emptyText: 'Belum memiliki Avatar Border khusus.',
  },
  {
    id: 'profile_banners',
    kind: 'profile_banner',
    kicker: 'List 06 · Latar Hero Profil & Dropdown',
    title: 'Profile Masthead Banners',
    description:
      'Banner latar Profil bertema Api, Galaksi, Soul, dan Non-Animasi terpisah — mendukung sorot kursor interaktif.',
    unlockedField: 'unlockedProfileBanners',
    equippedField: 'equippedProfileBannerId',
    emptyText: 'Belum memiliki Profile Banner khusus.',
  },
  {
    id: 'leaderboard_banners',
    kind: 'leaderboard_banner',
    kicker: 'List 07 · Pita Baris Klasemen',
    title: 'Leaderboard Row Banners',
    description:
      'Pita baris pada Top 3, Tabel, Mobile List Leaderboard & Guild — terpisah antara Non-Animasi, Beranimasi & Set Tema.',
    unlockedField: 'unlockedLeaderboardBanners',
    equippedField: 'equippedLeaderboardBannerId',
    emptyText: 'Belum memiliki Leaderboard Banner.',
  },
  {
    id: 'name_effects',
    kind: 'name_effect',
    kicker: 'List 08 · Tipografi & Aura Nama',
    title: 'Nameplate Styles & Effects',
    description:
      'Tampilan warna nama mulai dari tinta Non-Animasi hemat hingga efek api, galaksi, dan kilau interaktif Soul.',
    unlockedField: 'unlockedNameEffects',
    equippedField: 'equippedNameEffectId',
    emptyText: 'Belum memiliki Efek Nama khusus.',
  },
  {
    id: 'drawer_themes',
    kind: 'drawer_theme',
    kicker: 'List 09 · Latar & Aura Drawer Profil',
    title: 'Citizen Drawer Themes',
    description:
      'Dekorasi penuh untuk Panel Drawer Detail Warga saat dibuka di Leaderboard maupun Games Directory.',
    unlockedField: 'unlockedDrawerThemes',
    equippedField: 'equippedDrawerThemeId',
    emptyText: 'Belum memiliki Drawer Profil khusus.',
  },
];

export const COIN_SHOP_ITEMS = [
  // List 1: EXP Scrolls & Tomes (5 items)
  {
    id: 'scroll_novice',
    kind: 'xp_scroll',
    category: 'xp',
    name: 'Initiate Field Note',
    subtitle: '+60 EXP instan (+30 Chat / +30 Voice XP) untuk dorongan awal ringan',
    cost: 180,
    xpGain: 60,
    cooldownMs: 0,
    badge: '+60 XP',
    accent: 'var(--accent-cobalt)',
  },
  {
    id: 'scroll_small',
    kind: 'xp_scroll',
    category: 'xp',
    name: "Scholar's Study Scroll",
    subtitle: '+120 EXP instan (+60 Chat / +60 Voice XP) tanpa cooldown',
    cost: 420,
    xpGain: 120,
    cooldownMs: 0,
    badge: '+120 XP',
    accent: 'var(--accent-cobalt)',
  },
  {
    id: 'scroll_medium',
    kind: 'xp_scroll',
    category: 'xp',
    name: 'Vanguard Mastery Tome',
    subtitle: '+280 EXP instan (+140 Chat / +140 Voice XP · cooldown 6 jam)',
    cost: 1150,
    xpGain: 280,
    cooldownMs: 6 * HOUR_MS,
    badge: '+280 XP · 6j',
    accent: 'var(--accent-cobalt)',
  },
  {
    id: 'scroll_large',
    kind: 'xp_scroll',
    category: 'xp',
    name: 'Celestial Chronicle Tome',
    subtitle: '+600 EXP besar (+300 Chat / +300 Voice XP · cooldown 24 jam)',
    cost: 2800,
    xpGain: 600,
    cooldownMs: 24 * HOUR_MS,
    badge: '+600 XP · 24j',
    accent: 'var(--accent-bronze)',
  },
  {
    id: 'scroll_archon',
    kind: 'xp_scroll',
    category: 'xp',
    name: "Archon's Astral Codex",
    subtitle: '+1,200 EXP (lompatan 1 Level penuh · item prestise mahal, cooldown 3 hari)',
    cost: 6800,
    xpGain: 1200,
    cooldownMs: 72 * HOUR_MS,
    badge: '+1,200 XP · 3h',
    accent: 'var(--accent-terracotta)',
  },

  // List 2: Specialized & Guild Contracts (5 items)
  {
    id: 'chat_scroll',
    kind: 'xp_scroll',
    category: 'specialist',
    name: "Orator's Rhetoric Scroll",
    subtitle: '+100 Chat XP khusus untuk mendongkrak peringkat Chat Leaderboard (cooldown 6 jam)',
    cost: 340,
    chatXpGain: 100,
    voiceXpGain: 0,
    cooldownMs: 6 * HOUR_MS,
    badge: '+100 Chat',
    accent: 'var(--accent-cobalt)',
  },
  {
    id: 'voice_scroll',
    kind: 'xp_scroll',
    category: 'specialist',
    name: 'Chorus Resonance Horn',
    subtitle: '+100 Voice XP khusus untuk klasemen Voice Leaderboard (cooldown 6 jam)',
    cost: 340,
    chatXpGain: 0,
    voiceXpGain: 100,
    cooldownMs: 6 * HOUR_MS,
    badge: '+100 Voice',
    accent: 'var(--accent-laurel)',
  },
  {
    id: 'streak_ember',
    kind: 'xp_scroll',
    category: 'specialist',
    name: 'Lantern of Continuity',
    subtitle: 'Menambah +1 Streak Day aktif pada catatan konsistensi profil (cooldown 24 jam)',
    cost: 450,
    streakGain: 1,
    cooldownMs: 24 * HOUR_MS,
    badge: '+1 Streak',
    accent: 'var(--accent-bronze)',
  },
  {
    id: 'guild_bounty',
    kind: 'xp_scroll',
    category: 'specialist',
    name: 'Guild Expedition Charter',
    subtitle: 'Kontrak ekspedisi terpadu: +150 EXP & +12 Reputasi (cooldown 24 jam)',
    cost: 980,
    xpGain: 150,
    repGain: 12,
    cooldownMs: 24 * HOUR_MS,
    badge: '+150 XP · +12 Rep',
    accent: 'var(--accent-laurel)',
  },
  {
    id: 'sovereign_charter',
    kind: 'xp_scroll',
    category: 'specialist',
    name: 'Sovereign Treasury Charter',
    subtitle: 'Dekrit lengkap high-tier: +500 EXP, +45 Reputasi & +1 Streak Day (cooldown 3 hari)',
    cost: 4800,
    xpGain: 500,
    repGain: 45,
    streakGain: 1,
    cooldownMs: 72 * HOUR_MS,
    badge: '+500 XP · +45 Rep',
    accent: 'var(--accent-terracotta)',
  },

  // List 3: Wisdom & Resonance Blessings (5 items)
  {
    id: 'xp_boost_6h',
    kind: 'xp_boost',
    category: 'blessing',
    name: 'Spark of Focus (6 Jam)',
    subtitle: 'Bonus +10% Discord Chat & Voice XP otomatis selama 6 jam sesi aktif',
    cost: 650,
    boostMult: 1.1,
    durationMs: 6 * HOUR_MS,
    badge: '+10% XP · 6j',
    accent: 'var(--accent-cobalt)',
  },
  {
    id: 'xp_boost_12h',
    kind: 'xp_boost',
    category: 'blessing',
    name: 'Dawn Orator Charm (12 Jam)',
    subtitle: 'Bonus +15% Discord Chat & Voice XP otomatis selama 12 jam',
    cost: 1450,
    boostMult: 1.15,
    durationMs: 12 * HOUR_MS,
    badge: '+15% XP · 12j',
    accent: 'var(--accent-laurel)',
  },
  {
    id: 'xp_boost_24h',
    kind: 'xp_boost',
    category: 'blessing',
    name: "Oracle's Wisdom Blessing (24 Jam)",
    subtitle: 'Bonus +20% Discord Chat & Voice XP otomatis selama 24 jam penuh',
    cost: 2900,
    boostMult: 1.2,
    durationMs: 24 * HOUR_MS,
    badge: '+20% XP · 24j',
    accent: 'var(--accent-laurel)',
  },
  {
    id: 'xp_boost_48h',
    kind: 'xp_boost',
    category: 'blessing',
    name: 'Aegis Marathon Seal (48 Jam)',
    subtitle: 'Bonus +25% Discord Chat & Voice XP otomatis selama 48 jam nonstop',
    cost: 6200,
    boostMult: 1.25,
    durationMs: 48 * HOUR_MS,
    badge: '+25% XP · 48j',
    accent: 'var(--accent-bronze)',
  },
  {
    id: 'xp_boost_zenith',
    kind: 'xp_boost',
    category: 'blessing',
    name: 'Primordial Zenith Aura (24 Jam)',
    subtitle: 'Blessing mewah +35% Discord Chat & Voice XP selama 24 jam untuk push maksimal',
    cost: 9800,
    boostMult: 1.35,
    durationMs: 24 * HOUR_MS,
    badge: '+35% XP · 24j',
    accent: 'var(--accent-terracotta)',
  },

  // List 4: Reputation & Civic Offerings (5 items)
  {
    id: 'civic_tribute',
    kind: 'reputation',
    category: 'reputation',
    name: 'Citadel Alms Token',
    subtitle: 'Sumbangan warga ringan untuk menambah +10 Reputasi (cooldown 12 jam)',
    cost: 250,
    repGain: 10,
    cooldownMs: 12 * HOUR_MS,
    badge: '+10 Rep · 12j',
    accent: 'var(--accent-laurel)',
  },
  {
    id: 'civic_offering',
    kind: 'reputation',
    category: 'reputation',
    name: 'Sanctum Civic Offering',
    subtitle: 'Persembahan resmi Sanctum untuk menambah +25 Reputasi (cooldown 24 jam)',
    cost: 750,
    repGain: 25,
    cooldownMs: 24 * HOUR_MS,
    badge: '+25 Rep · 24j',
    accent: 'var(--accent-laurel)',
  },
  {
    id: 'civic_patron',
    kind: 'reputation',
    category: 'reputation',
    name: "Patron's Temple Endowment",
    subtitle: 'Wakaf kehormatan warga untuk menambah +50 Reputasi (cooldown 2 hari)',
    cost: 1900,
    repGain: 50,
    cooldownMs: 48 * HOUR_MS,
    badge: '+50 Rep · 2h',
    accent: 'var(--accent-cobalt)',
  },
  {
    id: 'penance_edict',
    kind: 'reputation',
    category: 'reputation',
    name: 'Writ of Mortal Penance',
    subtitle: 'Penebusan +85 Reputasi khusus akun dengan reputasi negatif < 0 (cooldown 3 hari)',
    cost: 2600,
    repGain: 85,
    requiresNegativeRep: true,
    cooldownMs: 72 * HOUR_MS,
    badge: '+85 Rep · Negatif',
    accent: 'var(--accent-terracotta)',
  },
  {
    id: 'civic_basilica',
    kind: 'reputation',
    category: 'reputation',
    name: 'Grand Basilica Benefaction',
    subtitle: 'Donasi agung Treasury untuk +120 Reputasi sekaligus (cooldown 7 hari)',
    cost: 6400,
    repGain: 120,
    cooldownMs: 168 * HOUR_MS,
    badge: '+120 Rep · 7h',
    accent: 'var(--accent-bronze)',
  },
];

// ============================================================
// KOSMETIK SATUAN — Strict 4-Tier Hierarchy:
// 1. Beranimasi + Interaktif > 2. Beranimasi + Non-Interaktif > 3. Non-Animasi + Interaktif > 4. Non-Animasi + Non-Interaktif
// Non-Animasi berdiri terpisah (TIDAK masuk package). Tema Api, Galaksi, Soul masuk package & bisa dibeli satuan.
// ============================================================

// List 5: Avatar & Profile Borders (10 items -> 2 exact pages of 5)
export const AVATAR_FRAMES = [
  {
    id: 'frame_obsidian',
    cosmeticKind: 'frame',
    theme: 'non_animasi',
    packageId: null,
    animated: false,
    interactive: false,
    priceTier: 4,
    name: 'Obsidian Matte Rim',
    subtitle: 'Bingkai batu obsidian statis bersih & minimalis (Non-Animasi, terpisah dari package)',
    cost: 160,
    badge: 'Non-Animasi',
    accent: '#7c8598',
    cssClass: 'avatar-frame-obsidian-static',
  },
  {
    id: 'frame_travertine',
    cosmeticKind: 'frame',
    theme: 'non_animasi',
    packageId: null,
    animated: false,
    interactive: false,
    priceTier: 4,
    name: 'Travertine Gold Ring',
    subtitle: 'Bingkai batu keemasan polos bernuansa arsitektur klasik (Non-Animasi, non-package)',
    cost: 220,
    badge: 'Non-Animasi',
    accent: '#a46e26',
    cssClass: 'avatar-frame-travertine-static',
  },
  {
    id: 'frame_bronze_reactive',
    cosmeticKind: 'frame',
    theme: 'non_animasi',
    packageId: null,
    animated: false,
    interactive: true,
    priceTier: 3,
    name: 'Bronze Seal Reactive Rim',
    subtitle: 'Bingkai perunggu statis yang menyala dan membesar saat disorot kursor (Non-Animasi · Interaktif)',
    cost: 380,
    badge: 'Interaktif · Non-Animasi',
    accent: '#d99b43',
    cssClass: 'avatar-frame-bronze-reactive',
  },
  {
    id: 'frame_bronze',
    cosmeticKind: 'frame',
    theme: 'classic_anim',
    packageId: null,
    animated: true,
    interactive: false,
    priceTier: 2,
    name: 'Bronze Laurel Rim',
    subtitle: 'Bingkai perunggu klasik beranimasi denyut cahaya hangat (Beranimasi · Non-Interaktif)',
    cost: 750,
    badge: 'Beranimasi · Klasik',
    accent: '#d99b43',
    cssClass: 'avatar-frame-bronze',
  },
  {
    id: 'frame_api_ember',
    cosmeticKind: 'frame',
    theme: 'api',
    packageId: 'pkg_api',
    animated: true,
    interactive: false,
    priceTier: 2,
    name: 'Pyre Inferno Halo',
    subtitle: 'Cincin bara api membara berputar konstan (Set Api · Beranimasi)',
    cost: 950,
    badge: 'Tema Api · Beranimasi',
    accent: '#f97316',
    cssClass: 'avatar-frame-api',
  },
  {
    id: 'frame_laurel',
    cosmeticKind: 'frame',
    theme: 'classic_anim',
    packageId: null,
    animated: true,
    interactive: false,
    priceTier: 2,
    name: 'Verdant Canopy Wreath',
    subtitle: 'Lingkar zamrud bercahaya lembut bernapas ritmis (Beranimasi · Non-Interaktif)',
    cost: 1150,
    badge: 'Beranimasi · Klasik',
    accent: '#48c78e',
    cssClass: 'avatar-frame-laurel',
  },
  {
    id: 'frame_kny_nichirin',
    cosmeticKind: 'frame',
    theme: 'kny',
    packageId: 'pkg_kny',
    animated: true,
    interactive: false,
    priceTier: 2,
    name: 'Hinokami Flame Nichirin Rim',
    subtitle: 'Bingkai ink-crescent kompak dengan animasi pedang api Tanjiro Hinokami Kagura menebas (Set Kimetsu no Yaiba · Beranimasi · Non-Interaktif)',
    cost: 1350,
    badge: 'Kimetsu no Yaiba · Beranimasi',
    accent: '#dc2626',
    cssClass: 'avatar-frame-kny',
  },
  {
    id: 'frame_galaksi_orbit',
    cosmeticKind: 'frame',
    theme: 'galaksi',
    packageId: 'pkg_galaksi',
    animated: true,
    interactive: true,
    priceTier: 1,
    name: 'Astral Orbit Ring',
    subtitle: 'Cincin orbit galaksi biru-violet berputar yang memancarkan suar nova saat di-hover (Set Galaksi · Beranimasi + Interaktif)',
    cost: 1650,
    badge: 'Tema Galaksi · Anim + Interaktif',
    accent: '#6aa6e8',
    cssClass: 'avatar-frame-galaksi',
  },
  {
    id: 'frame_soul_wisp',
    cosmeticKind: 'frame',
    theme: 'soul',
    packageId: 'pkg_soul',
    animated: true,
    interactive: true,
    priceTier: 1,
    name: 'Eidolon Wisp Crown',
    subtitle: 'Mahkota cahaya arwah cyan-amethyst berputar dengan suar spektral reaktif (Set Soul · Beranimasi + Interaktif)',
    cost: 2350,
    badge: 'Tema Soul · Anim + Interaktif',
    accent: '#2dd4bf',
    cssClass: 'avatar-frame-soul',
  },
  {
    id: 'frame_sovereign',
    cosmeticKind: 'frame',
    theme: 'classic_anim',
    packageId: null,
    animated: true,
    interactive: true,
    priceTier: 1,
    name: 'Amphoreus Sovereign Aureole',
    subtitle: 'Cincin ganda emas-cobalt imperial berputar cepat & interaktif saat hover',
    cost: 4800,
    badge: 'Beranimasi + Interaktif',
    accent: '#e2ac57',
    cssClass: 'avatar-frame-sovereign',
  },
  {
    id: 'frame_eternity',
    cosmeticKind: 'frame',
    theme: 'classic_anim',
    packageId: null,
    animated: true,
    interactive: true,
    priceTier: 1,
    name: 'Primordial Astral Corona',
    subtitle: 'Orbit kosmik prismatik penuh emas-aurora puncak kolektor Treasury',
    cost: 8500,
    badge: 'Apex · Anim + Interaktif',
    accent: '#fde68a',
    cssClass: 'avatar-frame-eternity',
  },
];

// List 6: Profile Masthead Banners (7 items)
export const PROFILE_BANNERS = [
  {
    id: 'pbanner_parchment',
    cosmeticKind: 'profile_banner',
    theme: 'non_animasi',
    packageId: null,
    animated: false,
    interactive: false,
    priceTier: 4,
    name: 'Travertine Chronicle Canvas',
    subtitle: 'Latar hangat batu tulis & pasir klasik tanpa animasi (Non-Animasi, non-package)',
    cost: 220,
    badge: 'Non-Animasi',
    accent: '#8b94a8',
    cssClass: 'profile-banner-parchment',
  },
  {
    id: 'pbanner_cursor_lamp',
    cosmeticKind: 'profile_banner',
    theme: 'non_animasi',
    packageId: null,
    animated: false,
    interactive: true,
    priceTier: 3,
    name: 'Lantern Spotlight Canvas',
    subtitle: 'Latar statis dengan sorot lampu hangat mengikuti posisi kursor Anda (Non-Animasi · Interaktif)',
    cost: 520,
    badge: 'Interaktif · Non-Animasi',
    accent: '#d99b43',
    cssClass: 'profile-banner-cursor-lamp',
  },
  {
    id: 'pbanner_dawn',
    cosmeticKind: 'profile_banner',
    theme: 'classic_anim',
    packageId: null,
    animated: true,
    interactive: false,
    priceTier: 2,
    name: 'Aegean Dawn Horizon',
    subtitle: 'Gradien langit fajar hangat mengalir lembut otomatis di Hero Profil (Beranimasi · Non-Interaktif)',
    cost: 980,
    badge: 'Beranimasi · Klasik',
    accent: '#e2ac57',
    cssClass: 'profile-banner-dawn',
  },
  {
    id: 'pbanner_canopy',
    cosmeticKind: 'profile_banner',
    theme: 'classic_anim',
    packageId: null,
    animated: true,
    interactive: false,
    priceTier: 2,
    name: 'Whispering Canopy Mist',
    subtitle: 'Aliran kabut zamrud diagonal bergerak tenang di latar Profile & Dropdown (Beranimasi · Non-Interaktif)',
    cost: 1350,
    badge: 'Beranimasi · Klasik',
    accent: '#48c78e',
    cssClass: 'profile-banner-canopy',
  },
  {
    id: 'pbanner_kny_hinokami',
    cosmeticKind: 'profile_banner',
    theme: 'kny',
    packageId: 'pkg_kny',
    animated: true,
    interactive: false,
    priceTier: 2,
    name: 'Hinokami Kagura: Sun Waltz Banner',
    subtitle: 'Adegan animasi asli Tanjiro Kamado memutar katana Nichirin dengan tarian api Hinokami Kagura di latar Hero Profil (Set Kimetsu no Yaiba · Beranimasi · Non-Interaktif)',
    cost: 1550,
    badge: 'Kimetsu no Yaiba · Beranimasi',
    accent: '#dc2626',
    cssClass: 'profile-banner-kny',
  },
  {
    id: 'pbanner_api_forge',
    cosmeticKind: 'profile_banner',
    theme: 'api',
    packageId: 'pkg_api',
    animated: true,
    interactive: true,
    priceTier: 1,
    name: 'Ignis Crucible Horizon',
    subtitle: 'Gelombang bara api terracotta-emas menyala lengkap dengan pendar panas mengikuti kursor (Set Api · Beranimasi + Interaktif)',
    cost: 1850,
    badge: 'Tema Api · Anim + Interaktif',
    accent: '#f97316',
    cssClass: 'profile-banner-api',
  },
  {
    id: 'pbanner_galaksi_nebula',
    cosmeticKind: 'profile_banner',
    theme: 'galaksi',
    packageId: 'pkg_galaksi',
    animated: true,
    interactive: true,
    priceTier: 1,
    name: 'Starlight Nebula Veil',
    subtitle: 'Kabut galaksi biru-violet dengan kisi bintang bergerak & lensa debu kosmik reaktif kursor (Set Galaksi · Beranimasi + Interaktif)',
    cost: 2950,
    badge: 'Tema Galaksi · Anim + Interaktif',
    accent: '#6aa6e8',
    cssClass: 'profile-banner-galaksi',
  },
  {
    id: 'pbanner_soul_sanctum',
    cosmeticKind: 'profile_banner',
    theme: 'soul',
    packageId: 'pkg_soul',
    animated: true,
    interactive: true,
    priceTier: 1,
    name: 'Phantom Soul Sanctum',
    subtitle: 'Selubung kabut arwah cyan-amethyst bernapas dengan aura spirit mengikuti gerak kursor (Set Soul · Beranimasi + Interaktif)',
    cost: 4200,
    badge: 'Tema Soul · Anim + Interaktif',
    accent: '#2dd4bf',
    cssClass: 'profile-banner-soul',
  },
];

// List 7: Leaderboard Row Banners (7 items)
export const LEADERBOARD_BANNERS = [
  {
    id: 'lbanner_hairline',
    cosmeticKind: 'leaderboard_banner',
    theme: 'non_animasi',
    packageId: null,
    animated: false,
    interactive: false,
    priceTier: 4,
    name: 'Parchment Ledger Stripe',
    subtitle: 'Penanda pita perunggu polos tanpa animasi pada baris Leaderboard (Non-Animasi, non-package)',
    cost: 180,
    badge: 'Non-Animasi',
    accent: '#8b94a8',
    cssClass: 'lb-banner-hairline',
  },
  {
    id: 'lbanner_hover_glint',
    cosmeticKind: 'leaderboard_banner',
    theme: 'non_animasi',
    packageId: null,
    animated: false,
    interactive: true,
    priceTier: 3,
    name: 'Gilded Edge Reactive Bar',
    subtitle: 'Pita statis dengan kilau tepi emas yang menyala cerah saat baris disorot kursor (Non-Animasi · Interaktif)',
    cost: 440,
    badge: 'Interaktif · Non-Animasi',
    accent: '#d99b43',
    cssClass: 'lb-banner-hover-glint',
  },
  {
    id: 'lbanner_amber',
    cosmeticKind: 'leaderboard_banner',
    theme: 'classic_anim',
    packageId: null,
    animated: true,
    interactive: false,
    priceTier: 2,
    name: 'Citadel Amber Ribbon',
    subtitle: 'Aliran cahaya keemasan lembut sepanjang baris klasemen Top 3 & tabel (Beranimasi · Non-Interaktif)',
    cost: 780,
    badge: 'Beranimasi · Klasik',
    accent: '#e2ac57',
    cssClass: 'lb-banner-amber',
  },
  {
    id: 'lbanner_api_wake',
    cosmeticKind: 'leaderboard_banner',
    theme: 'api',
    packageId: 'pkg_api',
    animated: true,
    interactive: false,
    priceTier: 2,
    name: 'Cinder Flame Wake',
    subtitle: 'Jejak aliran api terracotta-emas menyala di baris Leaderboard Anda (Set Api · Beranimasi)',
    cost: 1150,
    badge: 'Tema Api · Beranimasi',
    accent: '#f97316',
    cssClass: 'lb-banner-api',
  },
  {
    id: 'lbanner_verdant',
    cosmeticKind: 'leaderboard_banner',
    theme: 'classic_anim',
    packageId: null,
    animated: true,
    interactive: false,
    priceTier: 2,
    name: 'Sanctum Emerald Surge',
    subtitle: 'Aliran banner zamrud harmonis beranimasi tenang (Beranimasi · Non-Interaktif)',
    cost: 1450,
    badge: 'Beranimasi · Klasik',
    accent: '#48c78e',
    cssClass: 'lb-banner-verdant',
  },
  {
    id: 'lbanner_kny_water',
    cosmeticKind: 'leaderboard_banner',
    theme: 'kny',
    packageId: 'pkg_kny',
    animated: true,
    interactive: false,
    priceTier: 2,
    name: 'Mizu no Kokyu: Woodblock Surge',
    subtitle: 'Adegan animasi Naga Air Mizu no Kokyu yang bertransformasi menjadi Naga Api Hinokami melintasi baris Leaderboard Anda (Set Kimetsu no Yaiba · Beranimasi · Non-Interaktif)',
    cost: 1650,
    badge: 'Kimetsu no Yaiba · Beranimasi',
    accent: '#38bdf8',
    cssClass: 'lb-banner-kny',
  },
  {
    id: 'lbanner_galaksi_rift',
    cosmeticKind: 'leaderboard_banner',
    theme: 'galaksi',
    packageId: 'pkg_galaksi',
    animated: true,
    interactive: true,
    priceTier: 1,
    name: 'Celestial Starlight Stream',
    subtitle: 'Arus galaksi indigo-cobalt beranimasi dengan suar komet menyala saat hover (Set Galaksi · Beranimasi + Interaktif)',
    cost: 1950,
    badge: 'Tema Galaksi · Anim + Interaktif',
    accent: '#6aa6e8',
    cssClass: 'lb-banner-galaksi',
  },
  {
    id: 'lbanner_soul_current',
    cosmeticKind: 'leaderboard_banner',
    theme: 'soul',
    packageId: 'pkg_soul',
    animated: true,
    interactive: true,
    priceTier: 1,
    name: 'Spectral Soul Current',
    subtitle: 'Gelombang energi arwah cyan-amethyst dengan pendar riak spektral interaktif (Set Soul · Beranimasi + Interaktif)',
    cost: 2750,
    badge: 'Tema Soul · Anim + Interaktif',
    accent: '#2dd4bf',
    cssClass: 'lb-banner-soul',
  },
];

// List 8: Nameplate Styles & Effects (6 items -> Total All Cosmetics = 10 + 7 + 7 + 6 = 30 items = 6 exact pages of 5!)
export const NAME_EFFECTS = [
  {
    id: 'name_parchment',
    cosmeticKind: 'name_effect',
    theme: 'non_animasi',
    packageId: null,
    animated: false,
    interactive: false,
    priceTier: 4,
    name: 'Sepia Archivist Ink',
    subtitle: 'Tinta nama berwarna perunggu klasik statis tanpa animasi (Non-Animasi, non-package)',
    cost: 150,
    badge: 'Non-Animasi',
    accent: '#a46e26',
    cssClass: 'name-fx-parchment',
  },
  {
    id: 'name_reactive_tint',
    cosmeticKind: 'name_effect',
    theme: 'non_animasi',
    packageId: null,
    animated: false,
    interactive: true,
    priceTier: 3,
    name: 'Sunlit Bronze Highlight',
    subtitle: 'Warna nama keemasan yang bersinar lembut saat disorot kursor (Non-Animasi · Interaktif)',
    cost: 340,
    badge: 'Interaktif · Non-Animasi',
    accent: '#e2ac57',
    cssClass: 'name-fx-reactive-tint',
  },
  {
    id: 'name_bronze',
    cosmeticKind: 'name_effect',
    theme: 'classic_anim',
    packageId: null,
    animated: true,
    interactive: false,
    priceTier: 2,
    name: 'Gilded Bronze Ink',
    subtitle: 'Kilau gradien perunggu hangat mengalir lembut (Beranimasi · Non-Interaktif)',
    cost: 650,
    badge: 'Beranimasi · Klasik',
    accent: '#e2ac57',
    cssClass: 'name-fx-bronze',
  },
  {
    id: 'name_api_blaze',
    cosmeticKind: 'name_effect',
    theme: 'api',
    packageId: 'pkg_api',
    animated: true,
    interactive: false,
    priceTier: 2,
    name: 'Blazing Pyre Script',
    subtitle: 'Teks gradasi nyala api terracotta-jingga-emas mengalir konstan (Set Api · Beranimasi)',
    cost: 850,
    badge: 'Tema Api · Beranimasi',
    accent: '#f97316',
    cssClass: 'name-fx-api',
  },
  {
    id: 'name_galaksi_prism',
    cosmeticKind: 'name_effect',
    theme: 'galaksi',
    packageId: 'pkg_galaksi',
    animated: true,
    interactive: false,
    priceTier: 2,
    name: 'Galactic Prism Ink',
    subtitle: 'Spektrum teks nebula cyan-cobalt-indigo bergerak mulus (Set Galaksi · Beranimasi)',
    cost: 1350,
    badge: 'Tema Galaksi · Beranimasi',
    accent: '#6aa6e8',
    cssClass: 'name-fx-galaksi',
  },
  {
    id: 'name_kny_crimson',
    cosmeticKind: 'name_effect',
    theme: 'kny',
    packageId: 'pkg_kny',
    animated: true,
    interactive: false,
    priceTier: 2,
    name: 'Nichirin Crimson-Gold Ink',
    subtitle: 'Kilau bilah Nichirin merah-hitam bertabur gradien emas matahari Hinokami bergerak konstan (Set Kimetsu no Yaiba · Beranimasi · Non-Interaktif)',
    cost: 1450,
    badge: 'Kimetsu no Yaiba · Beranimasi',
    accent: '#dc2626',
    cssClass: 'name-fx-kny',
  },
  {
    id: 'name_soul_ethereal',
    cosmeticKind: 'name_effect',
    theme: 'soul',
    packageId: 'pkg_soul',
    animated: true,
    interactive: true,
    priceTier: 1,
    name: 'Soulbound Ethereal Glow',
    subtitle: 'Gradien arwah cyan-violet bercahaya yang memancar lebih terang saat di-hover (Set Soul · Beranimasi + Interaktif)',
    cost: 1900,
    badge: 'Tema Soul · Anim + Interaktif',
    accent: '#2dd4bf',
    cssClass: 'name-fx-soul',
  },
];

// List 9: Citizen Drawer Themes (5 items -> Total All Cosmetics = 10 + 7 + 7 + 6 + 5 = 35 items = 7 exact pages of 5!)
export const DRAWER_THEMES = [
  {
    id: 'dbanner_slate',
    cosmeticKind: 'drawer_theme',
    theme: 'non_animasi',
    packageId: null,
    animated: false,
    interactive: false,
    priceTier: 4,
    name: 'Obsidian Slate Drawer',
    subtitle: 'Bingkai panel arsitektural travertine-obsidian statis yang rapi sepanjang drawer detail warga (Non-Animasi, non-package)',
    cost: 240,
    badge: 'Non-Animasi',
    accent: '#8b94a8',
    cssClass: 'drawer-theme-slate',
  },
  {
    id: 'dbanner_cursor_aura',
    cosmeticKind: 'drawer_theme',
    theme: 'non_animasi',
    packageId: null,
    animated: false,
    interactive: true,
    priceTier: 3,
    name: 'Gilded Tracer Drawer',
    subtitle: 'Panel detail warga statis dengan pendar cahaya perunggu hangat yang mengikuti pergerakan kursor (Non-Animasi · Interaktif)',
    cost: 560,
    badge: 'Interaktif · Non-Animasi',
    accent: '#d99b43',
    cssClass: 'drawer-theme-tracer',
  },
  {
    id: 'dbanner_kny_wisteria',
    cosmeticKind: 'drawer_theme',
    theme: 'kny',
    packageId: 'pkg_kny',
    animated: true,
    interactive: false,
    priceTier: 2,
    name: 'Fujikasane Wisteria & Kocho Drawer',
    subtitle: 'Live wallpaper animasi GIF Shinobu Kocho dengan kupu-kupu biru, wisteria Fujikasane & pedang Nichirin di Drawer Warga (Set Kimetsu no Yaiba · Beranimasi · Non-Interaktif)',
    cost: 1850,
    badge: 'Kimetsu no Yaiba · Beranimasi',
    accent: '#a78bfa',
    cssClass: 'drawer-theme-kny',
  },
  {
    id: 'dbanner_api_sanctum',
    cosmeticKind: 'drawer_theme',
    theme: 'api',
    packageId: 'pkg_api',
    animated: true,
    interactive: true,
    priceTier: 1,
    name: 'Cinder Pyre Drawer',
    subtitle: 'Selubung penuh nyala api hitam-emas dengan bara beterbangan dan bias panas interaktif sepanjang Drawer Warga (Set Api · Beranimasi + Interaktif)',
    cost: 2150,
    badge: 'Tema Api · Anim + Interaktif',
    accent: '#f97316',
    cssClass: 'drawer-theme-api',
  },
  {
    id: 'dbanner_galaksi_void',
    cosmeticKind: 'drawer_theme',
    theme: 'galaksi',
    packageId: 'pkg_galaksi',
    animated: true,
    interactive: true,
    priceTier: 1,
    name: 'Astral Deep Drawer',
    subtitle: 'Nebula galaksi indigo berputar penuh, jalur debu kosmik, dan medan bintang reaktif sepanjang Drawer Warga (Set Galaksi · Beranimasi + Interaktif)',
    cost: 3450,
    badge: 'Tema Galaksi · Anim + Interaktif',
    accent: '#6aa6e8',
    cssClass: 'drawer-theme-galaksi',
  },
  {
    id: 'dbanner_soul_sanctuary',
    cosmeticKind: 'drawer_theme',
    theme: 'soul',
    packageId: 'pkg_soul',
    animated: true,
    interactive: true,
    priceTier: 1,
    name: 'Eidolon Veil Drawer',
    subtitle: 'Kabut plasma spektral cyan-ungu dengan wisp melayang dan responsivitas kursor di seluruh Drawer Warga (Set Soul · Beranimasi + Interaktif)',
    cost: 4800,
    badge: 'Tema Soul · Anim + Interaktif',
    accent: '#2dd4bf',
    cssClass: 'drawer-theme-soul',
  },
];

// ============================================================
// KOSMETIK PACKAGES — Harga Bundel sedikit lebih murah dari beli terpisah
// Non-Animasi TIDAK masuk package!
// ============================================================
export const COSMETIC_PACKAGES = [
  {
    id: 'pkg_api',
    theme: 'api',
    name: 'Inferno Sovereign Package (Tema Api)',
    subtitle:
      'Set lengkap bertema Api (5 kosmetik beranimasi): Pyre Inferno Halo + Ignis Crucible Horizon + Cinder Flame Wake + Blazing Pyre Script + Cinder Pyre Drawer.',
    itemIds: ['frame_api_ember', 'pbanner_api_forge', 'lbanner_api_wake', 'name_api_blaze', 'dbanner_api_sanctum'],
    cost: 5950, // vs 950 + 1850 + 1150 + 850 + 2150 = 6950 terpisah (Hemat 1000 Coins)
    badge: 'Package Api · 5 Kosmetik',
    accent: '#f97316',
  },
  {
    id: 'pkg_galaksi',
    theme: 'galaksi',
    name: 'Astral Galaxy Package (Tema Galaksi)',
    subtitle:
      'Set lengkap bertema Galaksi (5 kosmetik beranimasi & interaktif): Astral Orbit Ring + Starlight Nebula Veil + Celestial Starlight Stream + Galactic Prism Ink + Astral Deep Drawer.',
    itemIds: ['frame_galaksi_orbit', 'pbanner_galaksi_nebula', 'lbanner_galaksi_rift', 'name_galaksi_prism', 'dbanner_galaksi_void'],
    cost: 9650, // vs 1650 + 2950 + 1950 + 1350 + 3450 = 11350 terpisah (Hemat 1700 Coins)
    badge: 'Package Galaksi · 5 Kosmetik',
    accent: '#6aa6e8',
  },
  {
    id: 'pkg_soul',
    theme: 'soul',
    name: 'Spectral Soul Package (Tema Soul)',
    subtitle:
      'Set puncak bertema Soul (5 kosmetik beranimasi penuh interaktif): Eidolon Wisp Crown + Phantom Soul Sanctum + Spectral Soul Current + Soulbound Ethereal Glow + Eidolon Veil Drawer.',
    itemIds: ['frame_soul_wisp', 'pbanner_soul_sanctum', 'lbanner_soul_current', 'name_soul_ethereal', 'dbanner_soul_sanctuary'],
    cost: 13500, // vs 2350 + 4200 + 2750 + 1900 + 4800 = 16000 terpisah (Hemat 2500 Coins)
    badge: 'Package Soul · 5 Kosmetik',
    accent: '#2dd4bf',
  },
  {
    id: 'pkg_kny',
    theme: 'kny',
    name: 'Kimetsu no Yaiba: Demon Slayer Package',
    subtitle:
      'Set lengkap anime Kimetsu no Yaiba (5 kosmetik Beranimasi Tier 2): Hinokami Flame Nichirin Rim (Pedang Api Tanjiro) + Hinokami Kagura: Sun Waltz Banner + Mizu no Kokyu: Woodblock Surge (Naga Air/Api) + Nichirin Crimson-Gold Ink + Fujikasane Wisteria & Kocho Drawer (Shinobu Live Wallpaper GIF).',
    itemIds: ['frame_kny_nichirin', 'pbanner_kny_hinokami', 'lbanner_kny_water', 'name_kny_crimson', 'dbanner_kny_wisteria'],
    cost: 6700, // vs 1350 + 1550 + 1650 + 1450 + 1850 = 7850 terpisah (Hemat 1150 Coins)
    badge: 'Package Kimetsu no Yaiba · 5 Kosmetik',
    accent: '#dc2626',
  },
];

// Legacy CSS aliases (ensure previously unlocked pre-theme cosmetic IDs continue rendering cleanly)
const LEGACY_FRAME_ALIASES = {
  frame_cobalt: 'avatar-frame-cobalt',
  frame_amethyst: 'avatar-frame-amethyst',
  frame_crimson: 'avatar-frame-crimson',
  frame_glacier: 'avatar-frame-glacier',
  frame_eclipse: 'avatar-frame-eclipse',
};

const LEGACY_PBANNER_ALIASES = {
  pbanner_observatory: 'profile-banner-observatory',
  pbanner_chrysos: 'profile-banner-chrysos',
  pbanner_celestia: 'profile-banner-celestia',
};

const LEGACY_LBANNER_ALIASES = {
  lbanner_cobalt: 'lb-banner-cobalt',
  lbanner_crimson: 'lb-banner-crimson',
  lbanner_astral: 'lb-banner-astral',
};

const LEGACY_NAMEFX_ALIASES = {
  name_cobalt: 'name-fx-cobalt',
  name_emerald: 'name-fx-emerald',
  name_crimson: 'name-fx-crimson',
  name_celestial: 'name-fx-celestial',
};

export const ALL_COSMETIC_ITEMS = [
  ...AVATAR_FRAMES,
  ...PROFILE_BANNERS,
  ...LEADERBOARD_BANNERS,
  ...NAME_EFFECTS,
  ...DRAWER_THEMES,
];

const COSMETIC_SLOT_SHORT_LABEL = {
  frame: 'Border Profil',
  profile_banner: 'Banner Profil',
  leaderboard_banner: 'Banner Leaderboard',
  name_effect: 'Efek Nama',
  drawer_theme: 'Drawer Profil',
};

/**
 * Formats Shop item heading strictly as:
 * `Nama (Buff/Reward - Durasi)` (duration omitted when instantaneous).
 */
export function formatShopItemHeading(item) {
  if (!item) return '';
  if (item.kind === 'xp_boost') {
    const baseTitle = String(item.name || '').replace(/\s*\(\d+\s*Jam\)\s*$/i, '').trim();
    const pct = Math.max(5, Math.round(((Number(item.boostMult) || 1.2) - 1) * 100));
    const hours = Math.max(1, Math.round((Number(item.durationMs) || XP_BOOST_DURATION_MS) / HOUR_MS));
    return `${baseTitle} (+${pct}% Discord XP - ${hours} Jam)`;
  }

  const rewardParts = [];
  if (Number(item.chatXpGain) > 0 && !Number(item.voiceXpGain)) {
    rewardParts.push(`+${Number(item.chatXpGain).toLocaleString()} Chat XP`);
  } else if (Number(item.voiceXpGain) > 0 && !Number(item.chatXpGain)) {
    rewardParts.push(`+${Number(item.voiceXpGain).toLocaleString()} Voice XP`);
  } else if (Number(item.xpGain) > 0) {
    rewardParts.push(`+${Number(item.xpGain).toLocaleString()} EXP`);
  }
  if (Number(item.repGain) > 0) rewardParts.push(`+${Number(item.repGain)} Reputasi`);
  if (Number(item.streakGain) > 0) rewardParts.push(`+${Number(item.streakGain)} Streak Day`);

  const rewardText = rewardParts.join(' & ');
  return rewardText ? `${item.name} (${rewardText})` : item.name;
}

/**
 * Formats Cosmetic feature tag line strictly separating animation & interactivity tags
 * plus theme & slot indicator.
 */
export function formatCosmeticTagLine(cos) {
  if (!cos) return '';
  const animPart = cos.animated ? 'Animasi' : 'Non-Animasi';
  const intPart = cos.interactive ? 'Interaktif' : 'Non-Interaktif';
  const primaryTag =
    cos.animated && cos.interactive
      ? `${animPart} + ${intPart}`
      : `${animPart} · ${intPart}`;
  const themeLabel = COSMETIC_THEME_META[cos.theme]?.label || '';
  const slotLabel = COSMETIC_SLOT_SHORT_LABEL[cos.cosmeticKind] || '';
  return [primaryTag, themeLabel, slotLabel].filter(Boolean).join(' · ');
}

export function clampDiscountPct(val) {
  const n = Math.round(Number(val) || 0);
  return Math.max(0, Math.min(90, n));
}

export function normalizeShopDiscounts(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const validModes = new Set(['none', 'all_global', 'category_global']);
  const overrides = {};
  for (const [k, v] of Object.entries(src.overrides || {})) {
    if (k && v !== '' && v !== null && v !== undefined && Number.isFinite(Number(v))) {
      overrides[k] = clampDiscountPct(v);
    }
  }
  return {
    mode: validModes.has(src.mode) ? src.mode : 'none',
    globalAllPct: clampDiscountPct(src.globalAllPct),
    globalItemPct: clampDiscountPct(src.globalItemPct),
    globalCosmeticPct: clampDiscountPct(src.globalCosmeticPct),
    globalPackagePct: clampDiscountPct(src.globalPackagePct),
    overrides,
  };
}

export function resolveShopDiscountedPrice(baseCost, targetKind, targetId, rawDiscounts = null) {
  const cleanBase = Math.max(0, Math.round(Number(baseCost) || 0));
  const d = normalizeShopDiscounts(rawDiscounts);

  let pct = 0;
  let source = 'none';
  if (targetId && Object.prototype.hasOwnProperty.call(d.overrides, targetId)) {
    pct = clampDiscountPct(d.overrides[targetId]);
    source = 'override';
  } else if (d.mode === 'all_global') {
    pct = d.globalAllPct;
    source = pct > 0 ? 'all_global' : 'none';
  } else if (d.mode === 'category_global') {
    if (targetKind === 'item') pct = d.globalItemPct;
    else if (targetKind === 'cosmetic') pct = d.globalCosmeticPct;
    else if (targetKind === 'package') pct = d.globalPackagePct;
    source = pct > 0 ? 'category_global' : 'none';
  }

  const finalCost =
    cleanBase <= 0 ? 0 : Math.max(1, Math.round((cleanBase * (100 - pct)) / 100));
  return {
    baseCost: cleanBase,
    discountPct: pct,
    finalCost,
    hasDiscount: pct > 0 && finalCost < cleanBase,
    source,
  };
}

export function getCosmeticPackageMeta(pkgId) {
  const key = String(pkgId || '').trim().toLowerCase();
  if (!key) return null;
  return (
    COSMETIC_PACKAGES.find(
      (p) => p.id.toLowerCase() === key || p.name.toLowerCase() === key
    ) || null
  );
}

export function evaluatePackagePurchasePricing(pkg, memberRecord, shopDiscounts = null) {
  if (!pkg) return null;
  const members = (pkg.itemIds || []).map((id) => getAnyCosmeticMeta(id)).filter(Boolean);
  const separateTotal = members.reduce((s, m) => s + (Number(m.cost) || 0), 0);
  const ownedItems = [];
  const missingItems = [];

  members.forEach((m) => {
    const ownedArr = Array.isArray(memberRecord?.[m.unlockedField])
      ? memberRecord[m.unlockedField]
      : [];
    if (ownedArr.includes(m.id)) ownedItems.push(m);
    else missingItems.push(m);
  });

  const bundleRatio = separateTotal > 0 ? pkg.cost / separateTotal : 1;
  const missingSeparateSum = missingItems.reduce((s, m) => s + (Number(m.cost) || 0), 0);
  const rawProratedBase =
    ownedItems.length === 0
      ? pkg.cost
      : missingItems.length === 0
        ? 0
        : Math.max(1, Math.round(missingSeparateSum * bundleRatio));

  const discounted = resolveShopDiscountedPrice(rawProratedBase, 'package', pkg.id, shopDiscounts);
  const fullPackageDiscount = resolveShopDiscountedPrice(pkg.cost, 'package', pkg.id, shopDiscounts);
  const bundleSavingsPct =
    separateTotal > 0 ? Math.max(0, Math.round((1 - pkg.cost / separateTotal) * 100)) : 0;

  return {
    members,
    ownedItems,
    missingItems,
    allOwned: missingItems.length === 0 && members.length > 0,
    partialOwned: ownedItems.length > 0 && missingItems.length > 0,
    separateTotal,
    missingSeparateSum,
    proratedBaseCost: rawProratedBase,
    finalCost: discounted.finalCost,
    discountPct: discounted.discountPct,
    hasDiscount: discounted.hasDiscount,
    fullBaseCost: pkg.cost,
    fullFinalCost: fullPackageDiscount.finalCost,
    bundleSavingsPct,
  };
}

export function getCosmeticGroupMeta(kind) {
  return COSMETIC_GROUPS.find((g) => g.kind === kind || g.id === kind) || null;
}

export function getCoinShopItem(itemId) {
  const key = String(itemId || '').trim().toLowerCase();
  return (
    COIN_SHOP_ITEMS.find(
      (it) => it.id.toLowerCase() === key || it.name.toLowerCase() === key
    ) || null
  );
}

export function getAvatarFrameMeta(frameId) {
  const key = String(frameId || '').trim().toLowerCase();
  return (
    AVATAR_FRAMES.find(
      (f) => f.id.toLowerCase() === key || f.name.toLowerCase() === key
    ) || null
  );
}

export function getProfileBannerMeta(bannerId) {
  const key = String(bannerId || '').trim().toLowerCase();
  return (
    PROFILE_BANNERS.find(
      (b) => b.id.toLowerCase() === key || b.name.toLowerCase() === key
    ) || null
  );
}

export function getLeaderboardBannerMeta(bannerId) {
  const key = String(bannerId || '').trim().toLowerCase();
  return (
    LEADERBOARD_BANNERS.find(
      (b) => b.id.toLowerCase() === key || b.name.toLowerCase() === key
    ) || null
  );
}

export function getNameEffectMeta(effectId) {
  const key = String(effectId || '').trim().toLowerCase();
  return (
    NAME_EFFECTS.find(
      (n) => n.id.toLowerCase() === key || n.name.toLowerCase() === key
    ) || null
  );
}

export function getDrawerThemeMeta(drawerId) {
  const key = String(drawerId || '').trim().toLowerCase();
  return (
    DRAWER_THEMES.find(
      (d) => d.id.toLowerCase() === key || d.name.toLowerCase() === key
    ) || null
  );
}

export function getAnyCosmeticMeta(cosmeticId) {
  const key = String(cosmeticId || '').trim().toLowerCase();
  if (!key) return null;
  const found = ALL_COSMETIC_ITEMS.find(
    (c) => c.id.toLowerCase() === key || c.name.toLowerCase() === key
  );
  if (!found) return null;
  const group = getCosmeticGroupMeta(found.cosmeticKind);
  return {
    ...found,
    unlockedField: group.unlockedField,
    equippedField: group.equippedField,
    groupTitle: group.title,
  };
}

export function getAvatarFrameClass(member) {
  const custom = getAvatarFrameMeta(member?.equippedFrameId);
  if (custom) return custom.cssClass;
  if (LEGACY_FRAME_ALIASES[member?.equippedFrameId]) {
    return LEGACY_FRAME_ALIASES[member.equippedFrameId];
  }
  const rep = Number(member?.reputation ?? 0);
  if (rep >= 500) return 'avatar-sanctified';
  if (rep <= -50) return 'avatar-dark-veil';
  return '';
}

export function getProfileBannerClass(member) {
  const custom = getProfileBannerMeta(member?.equippedProfileBannerId);
  if (custom) return `has-profile-banner ${custom.cssClass}`;
  if (LEGACY_PBANNER_ALIASES[member?.equippedProfileBannerId]) {
    return `has-profile-banner ${LEGACY_PBANNER_ALIASES[member.equippedProfileBannerId]}`;
  }
  return '';
}

export function getLeaderboardBannerClass(member) {
  const custom = getLeaderboardBannerMeta(member?.equippedLeaderboardBannerId);
  if (custom) return `has-lb-banner ${custom.cssClass}`;
  if (LEGACY_LBANNER_ALIASES[member?.equippedLeaderboardBannerId]) {
    return `has-lb-banner ${LEGACY_LBANNER_ALIASES[member.equippedLeaderboardBannerId]}`;
  }
  return '';
}

export function getNameEffectClass(member) {
  const custom = getNameEffectMeta(member?.equippedNameEffectId);
  if (custom) return `has-name-fx ${custom.cssClass}`;
  if (LEGACY_NAMEFX_ALIASES[member?.equippedNameEffectId]) {
    return `has-name-fx ${LEGACY_NAMEFX_ALIASES[member.equippedNameEffectId]}`;
  }
  return '';
}

export function getDrawerThemeClass(member) {
  const custom = getDrawerThemeMeta(member?.equippedDrawerThemeId);
  if (custom) return `has-drawer-theme ${custom.cssClass}`;
  return '';
}

export function handleInteractiveBannerPointerMove(e) {
  const el = e.currentTarget;
  if (!el) return;
  const rect = el.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const xPct = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
  const yPct = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
  el.style.setProperty('--pointer-x', `${xPct.toFixed(1)}%`);
  el.style.setProperty('--pointer-y', `${yPct.toFixed(1)}%`);
}

export function getActiveXpBoostStatus(xpBoostExpiresAt, nowMs = Date.now(), xpBoostRate = null) {
  if (!xpBoostExpiresAt) {
    return { active: false, remainingMs: 0, label: '', expiresAt: '', pct: 20, rate: 1.2 };
  }
  const expMs = new Date(xpBoostExpiresAt).getTime();
  if (!Number.isFinite(expMs) || expMs <= nowMs) {
    return { active: false, remainingMs: 0, label: '', expiresAt: '', pct: 20, rate: 1.2 };
  }
  const numRate = Number(xpBoostRate);
  const safeRate = Number.isFinite(numRate) && numRate > 1 ? Math.min(1.5, numRate) : XP_BOOST_MULTIPLIER;
  const pct = Math.max(5, Math.round((safeRate - 1) * 100));
  const remainingMs = expMs - nowMs;
  const totalSec = Math.ceil(remainingMs / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return {
    active: true,
    remainingMs,
    expiresAt: new Date(expMs).toISOString(),
    pct,
    rate: safeRate,
    label: `${h}j ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}d`,
  };
}

export function formatRemainingDurationLabel(remainingMs = 0) {
  const rem = Math.max(0, Number(remainingMs) || 0);
  if (rem <= 0) return '';
  const totalMinutes = Math.ceil(rem / 60000);
  const days = Math.floor(totalMinutes / (24 * 60));
  const hours = Math.floor((totalMinutes % (24 * 60)) / 60);
  const mins = totalMinutes % 60;
  if (days > 0) return `${days}h ${hours}j`;
  return `${hours}j ${String(mins).padStart(2, '0')}m`;
}

export function evaluateItemCooldown(item, memberRecord, nowMs = Date.now()) {
  const cdMs = Math.max(0, Number(item?.cooldownMs) || 0);
  if (!cdMs || !memberRecord) {
    return { onCooldown: false, remainingMs: 0, label: '' };
  }
  const mapEntry = memberRecord?.shopCooldowns?.[item.id];
  const rawTs = mapEntry || (item.id === 'civic_offering' ? memberRecord?.lastCivicOfferingAt : '');
  if (!rawTs) {
    return { onCooldown: false, remainingMs: 0, label: '' };
  }
  const prevMs = new Date(rawTs).getTime();
  if (!Number.isFinite(prevMs) || prevMs <= 0) {
    return { onCooldown: false, remainingMs: 0, label: '' };
  }
  const remainingMs = Math.max(0, prevMs + cdMs - nowMs);
  if (remainingMs <= 0) {
    return { onCooldown: false, remainingMs: 0, label: '' };
  }
  return {
    onCooldown: true,
    remainingMs,
    label: formatRemainingDurationLabel(remainingMs),
  };
}

export function evaluateCivicCooldown(lastCivicOfferingAt, nowMs = Date.now()) {
  return evaluateItemCooldown(
    { id: 'civic_offering', cooldownMs: CIVIC_OFFERING_COOLDOWN_MS },
    { lastCivicOfferingAt },
    nowMs
  );
}
