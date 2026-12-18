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
    id: 'Okheman',
    label: 'Okheman',
    origin: 'Citadel of Okhema',
    summary: 'Warga kota suci terakhir yang tangguh dan serba bisa menjaga nyala Coreflame.',
    trait: '+10% Bonus EXP untuk semua Quest Guild',
    iconKey: 'Sun',
  },
  {
    id: 'Chrysos Kin',
    label: 'Chrysos Kin',
    origin: 'Golden Ichors',
    summary: 'Keturunan darah keemasan dengan naluri kepemimpinan dan afinitas perbendaharaan tinggi.',
    trait: '+25 Starter Coins & +10% Coins Yield pada Quest',
    iconKey: 'Sparkles',
  },
  {
    id: 'Castrum Born',
    label: 'Castrum Born',
    origin: 'Castrum Kremnos',
    summary: 'Ksatria benteng barat yang unggul dalam ekspedisi voice raid dan turnamen panjang.',
    trait: '+15% Voice Quest EXP Synergy',
    iconKey: 'Swords',
  },
  {
    id: 'Nymphkin',
    label: 'Nymphkin',
    origin: 'Whispering Grove',
    summary: 'Penjaga ingatan alam, arsiparis seni Galery, serta pemersatu warga baru.',
    trait: '+15% Bonus Reputasi saat menyelesaikan Quest',
    iconKey: 'Compass',
  },
  {
    id: 'Aetherborn',
    label: 'Aetherborn',
    origin: 'Outer Firmament',
    summary: 'Pengembara batas bintang yang cakap membedah lore misteri dan pesan lintas kanal.',
    trait: '+15% Chat Quest EXP Synergy',
    iconKey: 'Eye',
  },
];

export const GUILD_CLASSES = [
  {
    id: 'Vanguard',
    label: 'Vanguard',
    focus: 'Co-op Raid & Tournament Frontline',
    perk: '+15% XP Bonus on Voice Expeditions',
  },
  {
    id: 'Scholar',
    label: 'Scholar',
    focus: 'Lore Archives & Community Discussion',
    perk: '+15% Coins Bonus on Daily Chat Quests',
  },
  {
    id: 'Starweaver',
    label: 'Starweaver',
    focus: 'Galery Artistry & Event Orchestration',
    perk: '+20% Bonus Reputation from Community Events',
  },
  {
    id: 'Warden',
    label: 'Warden',
    focus: 'Welcome Support & Squad Coordination',
    perk: '+10 Reputation Shield per Weekly Cycle',
  },
  {
    id: 'Shadowblade',
    label: 'Shadowblade',
    focus: 'High-Risk Bounties & Twilight Trials',
    perk: '+15% Coins Bonus on Special Guild Contracts',
  },
];

export function getRaceMeta(raceId) {
  return GUILD_RACES.find((r) => r.id.toLowerCase() === String(raceId || '').toLowerCase()) || GUILD_RACES[0];
}

export function getClassMeta(classId) {
  return GUILD_CLASSES.find((c) => c.id.toLowerCase() === String(classId || '').toLowerCase()) || GUILD_CLASSES[0];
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
