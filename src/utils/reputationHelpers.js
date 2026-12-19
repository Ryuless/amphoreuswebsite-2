import { getDayKey, getIsoWeekKey } from './activityStatsHelpers';

export const REPUTATION_MIN = -1000;
export const REPUTATION_MAX = 1000;

export const REPUTATION_TIERS = [
  {
    id: 'Sanctified',
    label: 'Sanctified',
    alignment: 'light',
    min: 500,
    max: 1000,
    accent: '#a46e26',
    accentDark: '#e2ac57',
    summary: 'Reputasi tertinggi. Membuka seluruh Celestial Perks, Bonus Coins +20%, dan Quest Sanctum Eksklusif.',
  },
  {
    id: 'Honored',
    label: 'Honored',
    alignment: 'light',
    min: 200,
    max: 499,
    accent: '#1d7652',
    accentDark: '#48c78e',
    summary: 'Warga terhormat Amphoreus. Membuka Quest Sanctum Suci dan prioritas Event Dewan.',
  },
  {
    id: 'Trusted',
    label: 'Trusted',
    alignment: 'light',
    min: 50,
    max: 199,
    accent: '#1e4e79',
    accentDark: '#6aa6e8',
    summary: 'Reputasi positif aktif. Mendapatkan akses Stipend Koin Harian dan Guild Banner.',
  },
  {
    id: 'Unaligned',
    label: 'Unaligned',
    alignment: 'neutral',
    min: -49,
    max: 49,
    accent: '#6b7382',
    accentDark: '#8b94a8',
    summary: 'Status netral awal. Quest harian & mingguan standar terbuka sepenuhnya.',
  },
  {
    id: 'Suspect',
    label: 'Suspect',
    alignment: 'dark',
    min: -199,
    max: -50,
    accent: '#b84b39',
    accentDark: '#e66e5e',
    summary: 'Dalam pengawasan Dewan GOD. Fitur Sanctum terkunci, namun celah Shadow Veil mulai terbuka.',
  },
  {
    id: 'Judged',
    label: 'Judged',
    alignment: 'dark',
    min: -499,
    max: -200,
    accent: '#992b3b',
    accentDark: '#f05d72',
    summary: 'Terkena cap Judgement Dewan GOD. Quest Suci terhalang, namun Black Market & Shadow Contracts terbuka.',
  },
  {
    id: 'Abyssal',
    label: 'Abyssal',
    alignment: 'dark',
    min: -1000,
    max: -500,
    accent: '#5b3fa6',
    accentDark: '#a78bfa',
    summary: 'Otoritas Bayangan terdalam. Seluruh hak Sanctum dicabut hingga Penebusan, tetapi Dark Sanctum aktif penuh.',
  },
];

export const TITLE_RARITIES = {
  Celestial: { label: 'Celestial', color: '#a46e26', colorDark: '#e2ac57' },
  Mythic: { label: 'Mythic', color: '#b84b39', colorDark: '#e66e5e' },
  Radiant: { label: 'Radiant', color: '#1d7652', colorDark: '#48c78e' },
  Oathbound: { label: 'Oathbound', color: '#1e4e79', colorDark: '#6aa6e8' },
  Abyssal: { label: 'Abyssal', color: '#5b3fa6', colorDark: '#a78bfa' },
  Chronicle: { label: 'Chronicle', color: '#6b7382', colorDark: '#8b94a8' },
};

export const GUILD_RACES = [
  {
    id: 'Human',
    label: 'Human',
    origin: 'Citadel Commons',
    summary: 'Warga serba bisa yang cepat beradaptasi di kanal komunitas maupun kerja tim guild.',
    trait: '+15 Starter Coins & +6% Bonus EXP semua Quest',
    starterCoins: 265,
    bonuses: { expAll: 1.06 },
    iconKey: 'Compass',
  },
  {
    id: 'Elf',
    label: 'Elf',
    origin: 'Whispering Canopy',
    summary: 'Penjaga arsip kuno dengan ketelitian tinggi pada diskusi lore, seni, dan kanal teks.',
    trait: '+10% Chat Quest EXP & +6% Bonus Reputasi Quest',
    starterCoins: 250,
    bonuses: { expChat: 1.1, repMult: 1.06 },
    iconKey: 'Sparkles',
  },
  {
    id: 'Dwaft',
    label: 'Dwaft',
    origin: 'Deepforge Bastion',
    summary: 'Penempa berdisiplin tinggi yang unggul mengelola perbekalan Coins dan raid panjang.',
    trait: '+15 Starter Coins & +8% Coins Yield semua Quest',
    starterCoins: 265,
    bonuses: { coinAll: 1.08 },
    iconKey: 'Shield',
  },
  {
    id: 'Demon',
    label: 'Demon',
    origin: 'Abyssal Frontier',
    summary: 'Petarung berisiko tinggi yang terbiasa menuntaskan misi khusus dan voice ekspedisi.',
    trait: '+10% Coins pada Dark & Special Quest, +6% Voice Quest EXP',
    starterCoins: 250,
    bonuses: { coinDark: 1.1, expVoice: 1.06 },
    iconKey: 'Flame',
  },
  {
    id: 'Angel',
    label: 'Angel',
    origin: 'Celestial Zenith',
    summary: 'Utusan bercahaya yang menumbuhkan harmoni komunitas serta kehormatan Sanctum.',
    trait: '+10% Bonus Reputasi Quest & +6% Sanctum / Weekly EXP',
    starterCoins: 250,
    bonuses: { repMult: 1.1, expSanctumOrWeekly: 1.06 },
    iconKey: 'Sun',
  },
];

export const GUILD_CLASSES = [
  {
    id: 'Swordman',
    label: 'Swordman',
    focus: 'Frontline Co-op & Voice Squad',
    perk: '+10% EXP Bonus pada Voice Quest',
    bonuses: { expVoice: 1.1 },
  },
  {
    id: 'Archery',
    label: 'Archery',
    focus: 'Precision Recon & Daily Momentum',
    perk: '+8% EXP Bonus pada Daily Quest',
    bonuses: { expDaily: 1.08 },
  },
  {
    id: 'Mage',
    label: 'Mage',
    focus: 'Arcane Archives & Chat Discussions',
    perk: '+10% EXP Bonus pada Chat Quest',
    bonuses: { expChat: 1.1 },
  },
  {
    id: 'Alchemist',
    label: 'Alchemist',
    focus: 'Elixir Crafting & Reputation Diplomacy',
    perk: '+8% Bonus Reputasi & +5% Coins pada Quest',
    bonuses: { repMult: 1.08, coinAll: 1.05 },
  },
  {
    id: 'Blacksmith',
    label: 'Blacksmith',
    focus: 'Forge Treasury & Guild Logistics',
    perk: '+10% Coins Bonus pada semua Quest',
    bonuses: { coinAll: 1.1 },
  },
];

export function getRaceMeta(raceId) {
  return GUILD_RACES.find((r) => r.id.toLowerCase() === String(raceId || '').toLowerCase()) || GUILD_RACES[0];
}

export function getClassMeta(classId) {
  return GUILD_CLASSES.find((c) => c.id.toLowerCase() === String(classId || '').toLowerCase()) || GUILD_CLASSES[0];
}

export function getStarterCoinsForRace(raceId) {
  return getRaceMeta(raceId).starterCoins || 250;
}

/**
 * Computes balanced quest reward multipliers from combined Race + Class traits.
 */
export function calculateGuildQuestReward(quest, guildRace, guildClass) {
  const raceB = getRaceMeta(guildRace).bonuses || {};
  const classB = getClassMeta(guildClass).bonuses || {};

  let expMult = 1;
  if (raceB.expAll) expMult *= raceB.expAll;
  if (raceB.expChat && quest.metricType === 'chat') expMult *= raceB.expChat;
  if (raceB.expVoice && quest.metricType === 'voice') expMult *= raceB.expVoice;
  if (raceB.expSanctumOrWeekly && (quest.cycle === 'sanctum' || quest.cycle === 'weekly')) {
    expMult *= raceB.expSanctumOrWeekly;
  }
  if (classB.expVoice && quest.metricType === 'voice') expMult *= classB.expVoice;
  if (classB.expDaily && quest.cycle === 'daily') expMult *= classB.expDaily;
  if (classB.expChat && quest.metricType === 'chat') expMult *= classB.expChat;

  let coinMult = 1;
  if (raceB.coinAll) coinMult *= raceB.coinAll;
  if (raceB.coinDark && (quest.cycle === 'dark' || quest.cycle === 'sanctum')) coinMult *= raceB.coinDark;
  if (classB.coinAll) coinMult *= classB.coinAll;

  let repMult = 1;
  if (raceB.repMult && quest.rewardRep > 0) repMult *= raceB.repMult;
  if (classB.repMult && quest.rewardRep > 0) repMult *= classB.repMult;

  return {
    xpBonus: Math.round((quest.rewardXp || 0) * expMult),
    coinsBonus: Math.round((quest.rewardCoins || 0) * coinMult),
    repBonus:
      (quest.rewardRep || 0) > 0
        ? Math.round(quest.rewardRep * repMult)
        : quest.rewardRep || 0,
  };
}

export function clampReputation(val) {
  return Math.max(REPUTATION_MIN, Math.min(REPUTATION_MAX, Math.round(Number(val) || 0)));
}

export function getReputationMeta(reputation = 0) {
  const score = clampReputation(reputation);
  const found =
    REPUTATION_TIERS.find((t) => score >= t.min && score <= t.max) || REPUTATION_TIERS[3];
  const spectrumPct = Math.round(((score - REPUTATION_MIN) / (REPUTATION_MAX - REPUTATION_MIN)) * 100);
  return {
    ...found,
    score,
    spectrumPct,
    isJudged: score <= -200,
    isDark: score <= -50,
    isGood: score >= 50,
  };
}

/**
 * Evaluates which Sanctum Privileges vs Dark Features are open or blocked for a given reputation score.
 */
export function evaluateReputationAccess(reputation = 0) {
  const rep = clampReputation(reputation);
  return {
    reputation: rep,
    meta: getReputationMeta(rep),
    // Light Sanctum Features
    canAccessDailyStipend: rep >= 50,
    canAccessSanctumQuests: rep >= 200,
    canAccessCelestialHalo: rep >= 500,
    // Obstacles for negative / judged users
    isBlockedFromSanctum: rep <= -50,
    isBlockedFromStandardBonus: rep <= -200,
    // Dark Features (ONLY accessible when reputation is negative / Judged)
    canAccessShadowVeil: rep <= -50,
    canAccessDarkContracts: rep <= -200,
    canAccessAbyssalRelics: rep <= -500,
  };
}

export const GUILD_RANK_LADDER = [
  { id: 'F', label: 'Rank F', tierName: 'New Human', minMessages: 0, minVoiceMinutes: 0, minQuests: 0, minXp: 0, color: '#6b7382' },
  { id: 'E', label: 'Rank E', tierName: 'Copper Initiate', minMessages: 40, minVoiceMinutes: 25, minQuests: 1, minXp: 1200, color: '#1e4e79' },
  { id: 'D', label: 'Rank D', tierName: 'Iron Wanderer', minMessages: 200, minVoiceMinutes: 120, minQuests: 3, minXp: 4500, color: '#1d7652' },
  { id: 'C', label: 'Rank C', tierName: 'Silver Sentinel', minMessages: 600, minVoiceMinutes: 400, minQuests: 6, minXp: 10000, color: '#1d7652' },
  { id: 'B', label: 'Rank B', tierName: 'Gold Vanguard', minMessages: 1400, minVoiceMinutes: 900, minQuests: 12, minXp: 18000, color: '#a46e26' },
  { id: 'A', label: 'Rank A', tierName: 'Platinum Tactician', minMessages: 2400, minVoiceMinutes: 1600, minQuests: 18, minXp: 28000, color: '#a46e26' },
  { id: 'S', label: 'Rank S', tierName: 'Orichalcum Champion', minMessages: 3600, minVoiceMinutes: 2400, minQuests: 24, minXp: 36000, color: '#b84b39' },
  { id: 'SS', label: 'Rank SS', tierName: 'Adamantite Paragon', minMessages: 4800, minVoiceMinutes: 3200, minQuests: 30, minXp: 43000, color: '#b84b39' },
  { id: 'SSS', label: 'Rank SSS', tierName: 'Celestial Apex', minMessages: 6000, minVoiceMinutes: 3900, minQuests: 36, minXp: 47000, color: '#e2ac57' },
];

export function getGuildRankMeta(rankId) {
  return GUILD_RANK_LADDER.find((r) => r.id === String(rankId || 'F').toUpperCase()) || GUILD_RANK_LADDER[0];
}

export function computeGuildRank(adventurerOrQuests) {
  if (adventurerOrQuests && typeof adventurerOrQuests === 'object' && adventurerOrQuests.guildRank) {
    return getGuildRankMeta(adventurerOrQuests.guildRank).id;
  }
  return 'F';
}

/**
 * Evaluates activity benchmarks for promoting from current GOD-verified rank (`F`..`SS`) to next (`E`..`SSS`).
 * Actual promotion never happens automatically — GOD verification is required.
 */
export function evaluateRankPromotion(adventurer, memberStats) {
  const currentId = getGuildRankMeta(adventurer?.guildRank || 'F').id;
  const idx = GUILD_RANK_LADDER.findIndex((r) => r.id === currentId);
  const currentMeta = GUILD_RANK_LADDER[Math.max(0, idx)];
  const nextMeta = idx >= 0 && idx < GUILD_RANK_LADDER.length - 1 ? GUILD_RANK_LADDER[idx + 1] : null;

  if (!nextMeta) {
    return {
      currentRank: currentMeta.id,
      currentMeta,
      nextRank: null,
      nextMeta: null,
      isMaxRank: true,
      checks: [],
      allMet: true,
      overallPct: 100,
      hasPendingRequest: false,
    };
  }

  const msgs = Number(memberStats?.messages) || Number(adventurer?.weeklyProgress?.chatCount) || 0;
  const voice = Number(memberStats?.voiceMinutes) || Number(adventurer?.weeklyProgress?.voiceMinutes) || 0;
  const quests = Number(adventurer?.questsCompleted) || 0;
  const xp = Number(memberStats?.xp) || 0;

  const makeCheck = (key, label, current, required) => {
    const req = Math.max(1, required);
    return {
      key,
      label,
      current,
      required,
      pct: Math.min(100, Math.round((current / req) * 100)),
      met: current >= required,
    };
  };

  const checks = [
    makeCheck('messages', 'Chat Messages', msgs, nextMeta.minMessages),
    makeCheck('voice', 'Voice Time (Menit)', voice, nextMeta.minVoiceMinutes),
    makeCheck('quests', 'Quests Selesai', quests, nextMeta.minQuests),
    makeCheck('xp', 'Total EXP', xp, nextMeta.minXp),
  ];

  const overallPct = Math.round(checks.reduce((s, c) => s + c.pct, 0) / checks.length);
  const allMet = checks.every((c) => c.met);

  return {
    currentRank: currentMeta.id,
    currentMeta,
    nextRank: nextMeta.id,
    nextMeta,
    isMaxRank: false,
    checks,
    allMet,
    overallPct,
    hasPendingRequest: adventurer?.rankRequest?.status === 'pending',
  };
}

/**
 * Evaluates real progress, lock status, and claimability for a single Quest.
 */
export function evaluateQuestState(quest, memberStats, adventurer, reputation = 0) {
  const rep = clampReputation(reputation);
  const now = new Date();
  const todayKey = getDayKey(now);
  const weekKey = getIsoWeekKey(now);

  const isRegistered = Boolean(adventurer);
  const dailyProg =
    adventurer?.dailyProgress?.dateKey === todayKey
      ? adventurer.dailyProgress
      : { dateKey: todayKey, chatCount: Math.min(Number(memberStats?.messages) || 0, 42), voiceMinutes: Math.min(Number(memberStats?.voiceMinutes) || 0, 28), commandsCount: 2, claimedIds: [] };

  const weeklyProg =
    adventurer?.weeklyProgress?.weekKey === weekKey
      ? adventurer.weeklyProgress
      : { weekKey, chatCount: Math.min(Number(memberStats?.messages) || 0, 290), voiceMinutes: Math.min(Number(memberStats?.voiceMinutes) || 0, 195), commandsCount: 9, claimedIds: [] };

  const claimedList =
    quest.cycle === 'weekly'
      ? weeklyProg.claimedIds || []
      : quest.cycle === 'daily'
        ? dailyProg.claimedIds || []
        : adventurer?.oneTimeClaimedIds || [];

  const alreadyClaimed = claimedList.includes(quest.id);

  // Determine raw progress based on metricType
  let currentValue;
  if (quest.metricType === 'chat') {
    currentValue = quest.cycle === 'weekly' ? weeklyProg.chatCount || 0 : dailyProg.chatCount || 0;
  } else if (quest.metricType === 'voice') {
    currentValue = quest.cycle === 'weekly' ? weeklyProg.voiceMinutes || 0 : dailyProg.voiceMinutes || 0;
  } else if (quest.metricType === 'commands') {
    currentValue = quest.cycle === 'weekly' ? weeklyProg.commandsCount || 0 : dailyProg.commandsCount || 0;
  } else if (quest.metricType === 'xp') {
    currentValue = Number(memberStats?.xp) || 0;
  } else {
    currentValue = isRegistered ? quest.targetCount : 0;
  }

  const target = Math.max(1, Number(quest.targetCount) || 1);
  const pct = Math.min(100, Math.round((currentValue / target) * 100));
  const requirementMet = currentValue >= target;

  // Reputation lock validation
  let lockedReason = '';
  if (!isRegistered && quest.requiredGuild !== false) {
    lockedReason = 'Daftar Adventurer Guild terlebih dahulu';
  } else if (typeof quest.minReputation === 'number' && rep < quest.minReputation) {
    lockedReason =
      rep <= -200
        ? `Terhalang oleh status Judgement (Butuh Reputasi ${quest.minReputation >= 0 ? `+${quest.minReputation}` : quest.minReputation})`
        : `Butuh Reputasi minimal ${quest.minReputation >= 0 ? `+${quest.minReputation}` : quest.minReputation}`;
  } else if (typeof quest.maxReputation === 'number' && rep > quest.maxReputation) {
    lockedReason = `Fitur Dark hanya terbuka pada Reputasi <= ${quest.maxReputation}`;
  }

  return {
    currentValue: Math.min(currentValue, target),
    target,
    pct,
    requirementMet,
    alreadyClaimed,
    lockedReason,
    canClaim: isRegistered && !alreadyClaimed && !lockedReason && requirementMet,
  };
}

export const STIPEND_COOLDOWN_MS = 24 * 60 * 60 * 1000;

export function formatStipendCooldown(remainingMs = 0) {
  const clamped = Math.max(0, Number(remainingMs) || 0);
  const totalSeconds = Math.ceil(clamped / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return {
    clockText: `${pad(hours)}:${pad(mins)}:${pad(secs)}`,
    humanLabel: `${hours}j ${pad(mins)}m ${pad(secs)}d`,
  };
}

export function evaluateStipendCooldown(lastClaimAt, nowMs = 0) {
  if (!lastClaimAt) {
    return {
      onCooldown: false,
      remainingMs: 0,
      nextAvailableAt: null,
      clockText: '00:00:00',
      humanLabel: '',
      unlockTimeLabel: '',
    };
  }
  const claimMs = new Date(lastClaimAt).getTime();
  if (Number.isNaN(claimMs) || claimMs <= 0) {
    return {
      onCooldown: false,
      remainingMs: 0,
      nextAvailableAt: null,
      clockText: '00:00:00',
      humanLabel: '',
      unlockTimeLabel: '',
    };
  }
  const unlockMs = claimMs + STIPEND_COOLDOWN_MS;
  const remainingMs = Math.max(0, Math.min(STIPEND_COOLDOWN_MS, unlockMs - nowMs));
  if (remainingMs <= 0) {
    return {
      onCooldown: false,
      remainingMs: 0,
      nextAvailableAt: null,
      clockText: '00:00:00',
      humanLabel: '',
      unlockTimeLabel: '',
    };
  }
  const formatted = formatStipendCooldown(remainingMs);
  const nextDate = new Date(unlockMs);
  const unlockTimeLabel = nextDate.toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
  });
  return {
    onCooldown: true,
    remainingMs,
    nextAvailableAt: nextDate.toISOString(),
    clockText: formatted.clockText,
    humanLabel: formatted.humanLabel,
    unlockTimeLabel,
  };
}
