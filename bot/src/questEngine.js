import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import { computeLevelFromXp, db, FieldValue } from './db.js';
import { getActiveGuild, getBotConfig, getChannelId, getPublicSiteUrl, isGuildAuthorized } from './botConfigStore.js';
import { getDayKey, getIsoWeekKey, pushActivityPulse } from './activityTracker.js';
import { pushWebsiteNotification } from './notificationsBridge.js';
import { evaluateReputationTierUpgrade, notifyLevelUp, notifyTierUp } from './progressionNotifier.js';
import { EMBED_COLORS, buildMeterBar, createAmphoreusEmbed, filterPublicUrl } from './ui/amphoreusEmbeds.js';

export const BOT_GUILD_RANK_LADDER = [
  { id: 'F', label: 'Rank F', tierName: 'New Human', minMessages: 0, minVoiceMinutes: 0, minQuests: 0, minXp: 0 },
  { id: 'E', label: 'Rank E', tierName: 'Copper Initiate', minMessages: 40, minVoiceMinutes: 25, minQuests: 1, minXp: 1200 },
  { id: 'D', label: 'Rank D', tierName: 'Iron Wanderer', minMessages: 200, minVoiceMinutes: 120, minQuests: 3, minXp: 4500 },
  { id: 'C', label: 'Rank C', tierName: 'Silver Sentinel', minMessages: 600, minVoiceMinutes: 400, minQuests: 6, minXp: 10000 },
  { id: 'B', label: 'Rank B', tierName: 'Gold Vanguard', minMessages: 1400, minVoiceMinutes: 900, minQuests: 12, minXp: 18000 },
  { id: 'A', label: 'Rank A', tierName: 'Platinum Tactician', minMessages: 2400, minVoiceMinutes: 1600, minQuests: 18, minXp: 28000 },
  { id: 'S', label: 'Rank S', tierName: 'Orichalcum Champion', minMessages: 3600, minVoiceMinutes: 2400, minQuests: 24, minXp: 36000 },
  { id: 'SS', label: 'Rank SS', tierName: 'Adamantite Paragon', minMessages: 4800, minVoiceMinutes: 3200, minQuests: 30, minXp: 43000 },
  { id: 'SSS', label: 'Rank SSS', tierName: 'Celestial Apex', minMessages: 6000, minVoiceMinutes: 3900, minQuests: 36, minXp: 47000 },
];

const RACE_BONUS_MAP = {
  human: { expAll: 1.06 },
  elf: { expChat: 1.1, repMult: 1.06 },
  dwaft: { coinAll: 1.08 },
  demon: { coinDark: 1.1, expVoice: 1.06 },
  angel: { repMult: 1.1, expSanctumOrWeekly: 1.06 },
};

const CLASS_BONUS_MAP = {
  swordman: { expVoice: 1.1 },
  archery: { expDaily: 1.08 },
  mage: { expChat: 1.1 },
  alchemist: { repMult: 1.08, coinAll: 1.05 },
  blacksmith: { coinAll: 1.1 },
};

let cachedQuests = [];
let questsLoaded = false;

function clampRep(val) {
  return Math.max(-1000, Math.min(1000, Math.round(Number(val) || 0)));
}

export function calculateBotQuestReward(quest, guildRace = 'Human', guildClass = 'Swordman') {
  const raceB = RACE_BONUS_MAP[String(guildRace || 'Human').toLowerCase()] || RACE_BONUS_MAP.human;
  const classB = CLASS_BONUS_MAP[String(guildClass || 'Swordman').toLowerCase()] || CLASS_BONUS_MAP.swordman;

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
  if (raceB.repMult && (quest.rewardRep || 0) > 0) repMult *= raceB.repMult;
  if (classB.repMult && (quest.rewardRep || 0) > 0) repMult *= classB.repMult;

  return {
    xpBonus: Math.round((quest.rewardXp || 0) * expMult),
    coinsBonus: Math.round((quest.rewardCoins || 0) * coinMult),
    repBonus:
      (quest.rewardRep || 0) > 0
        ? Math.round(quest.rewardRep * repMult)
        : quest.rewardRep || 0,
  };
}

export function evaluateBotRankPromotion(adventurer, memberStats) {
  const curId = String(adventurer?.guildRank || 'F').toUpperCase();
  const idx = BOT_GUILD_RANK_LADDER.findIndex((r) => r.id === curId);
  const currentMeta = BOT_GUILD_RANK_LADDER[Math.max(0, idx)];
  const nextMeta = idx >= 0 && idx < BOT_GUILD_RANK_LADDER.length - 1 ? BOT_GUILD_RANK_LADDER[idx + 1] : null;

  if (!nextMeta) {
    return {
      currentRank: currentMeta.id,
      currentMeta,
      nextRank: null,
      nextMeta: null,
      isMaxRank: true,
      checks: [],
      questsCheck: null,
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
    questsCheck: checks[2],
    allMet,
    overallPct,
    hasPendingRequest: adventurer?.rankRequest?.status === 'pending',
  };
}

export function evaluateBotQuestState(quest, memberStats, adventurer, reputation = 0, now = new Date()) {
  const rep = clampRep(reputation);
  const todayKey = getDayKey(now);
  const weekKey = getIsoWeekKey(now);
  const isRegistered = Boolean(adventurer && adventurer.guildRace && adventurer.guildClass);

  const dailyProg =
    adventurer?.dailyProgress?.dateKey === todayKey
      ? adventurer.dailyProgress
      : { dateKey: todayKey, chatCount: 0, voiceMinutes: 0, commandsCount: 0, claimedIds: [], notifiedIds: [] };

  const weeklyProg =
    adventurer?.weeklyProgress?.weekKey === weekKey
      ? adventurer.weeklyProgress
      : { weekKey, chatCount: 0, voiceMinutes: 0, commandsCount: 0, claimedIds: [], notifiedIds: [] };

  const claimedList =
    quest.cycle === 'weekly'
      ? dailyOrWeeklyArr(weeklyProg.claimedIds)
      : quest.cycle === 'daily'
        ? dailyOrWeeklyArr(dailyProg.claimedIds)
        : dailyOrWeeklyArr(adventurer?.oneTimeClaimedIds);

  const notifiedList =
    quest.cycle === 'weekly'
      ? dailyOrWeeklyArr(weeklyProg.notifiedIds)
      : quest.cycle === 'daily'
        ? dailyOrWeeklyArr(dailyProg.notifiedIds)
        : [];

  const alreadyClaimed = claimedList.includes(quest.id);
  const alreadyNotified = notifiedList.includes(quest.id);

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

  let lockedReason = '';
  if (!isRegistered && quest.requiredGuild !== false) {
    lockedReason = 'Daftar Adventurer Guild terlebih dahulu';
  } else if (typeof quest.minReputation === 'number' && rep < quest.minReputation) {
    lockedReason = `Butuh Reputasi minimal ${quest.minReputation >= 0 ? `+${quest.minReputation}` : quest.minReputation}`;
  } else if (typeof quest.maxReputation === 'number' && rep > quest.maxReputation) {
    lockedReason = `Hanya terbuka pada Reputasi <= ${quest.maxReputation}`;
  }

  return {
    currentValue: Math.min(currentValue, target),
    target,
    pct,
    requirementMet,
    alreadyClaimed,
    alreadyNotified,
    lockedReason,
    canClaim: isRegistered && !alreadyClaimed && !lockedReason && requirementMet,
  };
}

function dailyOrWeeklyArr(arr) {
  return Array.isArray(arr) ? arr : [];
}

export function startQuestEngine() {
  const unsub = db.collection('quests').onSnapshot(
    (snap) => {
      cachedQuests = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      questsLoaded = true;
    },
    (err) => {
      console.error('[QuestEngine] listener error:', err.message);
    }
  );
  return () => {
    unsub();
  };
}

export async function ensureQuestsLoaded() {
  if (questsLoaded) return cachedQuests;
  try {
    const snap = await db.collection('quests').get();
    cachedQuests = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    questsLoaded = true;
  } catch {
    // Keep existing cache
  }
  return cachedQuests;
}

export function getCachedQuests() {
  return cachedQuests;
}

function buildQuestNotificationComponents({ uid, mode = 'manual', rankEval = null }) {
  const rows = [];
  const btnRow = new ActionRowBuilder();

  if (mode === 'manual') {
    btnRow.addComponents(
      new ButtonBuilder()
        .setCustomId(`quest_claim_all:${uid}`)
        .setLabel('Klaim Hadiah Sekarang')
        .setStyle(ButtonStyle.Success),
      new ButtonBuilder()
        .setCustomId(`quest_toggle_auto:${uid}:on`)
        .setLabel('Aktifkan Auto-Claim')
        .setStyle(ButtonStyle.Primary)
    );
  } else {
    if (rankEval && !rankEval.isMaxRank && rankEval.allMet && !rankEval.hasPendingRequest) {
      btnRow.addComponents(
        new ButtonBuilder()
          .setCustomId(`guild_request_rank:${uid}`)
          .setLabel(`Ajukan Naik Rank ${rankEval.nextRank}`)
          .setStyle(ButtonStyle.Success)
      );
    }
    btnRow.addComponents(
      new ButtonBuilder()
        .setCustomId(`quest_toggle_auto:${uid}:off`)
        .setLabel('Matikan Auto-Claim')
        .setStyle(ButtonStyle.Secondary)
    );
  }

  const publicSiteUrl = getPublicSiteUrl();
  if (publicSiteUrl) {
    btnRow.addComponents(
      new ButtonBuilder()
        .setLabel('Buka Quest Board')
        .setStyle(ButtonStyle.Link)
        .setURL(`${publicSiteUrl}/#guild`)
    );
  }

  if (btnRow.components.length > 0) {
    rows.push(btnRow);
  }
  return rows;
}

function buildRankRequirementSummary(rankEval, mode = 'manual', newlyCompletedCount = 0) {
  if (!rankEval) return 'Progres Rank tidak tersedia.';
  if (rankEval.isMaxRank) {
    return 'Anda telah mencapai peringkat tertinggi (**Rank SSS**).';
  }
  const qc = rankEval.questsCheck;
  const questsPart = qc
    ? `Quests Selesai: **${qc.current} / ${qc.required}** ${qc.met ? '✅ `TERPENUHI`' : `(${qc.pct}%)`}`
    : '';
  const targetLabel = `**Rank ${rankEval.nextRank}** (${rankEval.nextMeta?.tierName || ''})`;

  if (mode === 'auto') {
    if (rankEval.allMet) {
      return `🎯 **Syarat Naik ${targetLabel} TERPENUHI 100%!**\n${questsPart}\nGunakan tombol di bawah atau \`/guild request-rank\` untuk mengirim permohonan verifikasi ke Dewan GOD.`;
    }
    return `Target berikutnya: ${targetLabel} · Progres Total **${rankEval.overallPct}%**\n${questsPart} *(otomatis bertambah dari Auto-Claim)*`;
  }

  return `Target berikutnya: ${targetLabel} · Progres Total **${rankEval.overallPct}%**\n${questsPart}\n*Klaim ${newlyCompletedCount} quest selesai ini agar langsung terhitung pada requirement naik Rank/Tier.*`;
}

async function deliverQuestNotification(client, { discordId, member = null, guild = null, sourceChannel = null, embed, components = [], explicitChannelId = '', mentionUser = null, isTest = false }) {
  const cfg = getBotConfig();
  if (!cfg.connected) return false;
  if (!isTest && cfg.questNotifyEnabled === false) return false;
  const activeGuild = guild || getActiveGuild(client);
  if (activeGuild && !isGuildAuthorized(activeGuild.id)) return false;

  const uid = String(discordId || member?.id || '').trim();
  const shouldMention = mentionUser !== null ? Boolean(mentionUser) : cfg.questNotifyMentionUser !== false;
  const delivery = String(cfg.questNotifyDelivery || 'dm_first').trim();
  const configuredChannelId = String(explicitChannelId || getChannelId('questNotify') || '').trim();
  const fallbackChannel =
    (configuredChannelId ? await client.channels.fetch(configuredChannelId).catch(() => null) : null) ||
    (sourceChannel && sourceChannel.isTextBased?.() ? sourceChannel : null) ||
    (getChannelId('levelUp') ? await client.channels.fetch(getChannelId('levelUp')).catch(() => null) : null);

  let targetUser = member?.user || null;
  if (!targetUser && /^\d{17,22}$/.test(uid)) {
    targetUser = await client.users.fetch(uid).catch(() => null);
  }

  const sendToChannel = async (ch) => {
    if (!ch || !ch.isTextBased?.()) return false;
    await ch.send({
      content: shouldMention && uid ? `<@${uid}>` : undefined,
      embeds: [embed],
      ...(components.length > 0 ? { components } : {}),
      allowedMentions: { parse: ['users'] },
    });
    return true;
  };

  let sentAnywhere = false;

  if ((delivery === 'dm_first' || delivery === 'both') && targetUser && !targetUser.bot) {
    try {
      await targetUser.send({
        embeds: [embed],
        ...(components.length > 0 ? { components } : {}),
      });
      sentAnywhere = true;
    } catch {
      // DM closed by user privacy settings; fall back below if dm_first
      if (delivery === 'dm_first' && fallbackChannel) {
        sentAnywhere = await sendToChannel(fallbackChannel).catch(() => false);
      }
    }
  }

  if (delivery === 'channel_only' || (delivery === 'both' && !sentAnywhere) || (delivery === 'both' && configuredChannelId)) {
    if (fallbackChannel) {
      const chSent = await sendToChannel(fallbackChannel).catch(() => false);
      sentAnywhere = sentAnywhere || chSent;
    }
  }

  if (!sentAnywhere && delivery === 'dm_first' && !targetUser && fallbackChannel) {
    sentAnywhere = await sendToChannel(fallbackChannel).catch(() => false);
  }

  return sentAnywhere;
}

export async function syncAdventurerCommandProgress(client, member, sourceChannel = null) {
  const uid = String(member?.id || '').trim();
  if (!uid || member?.user?.bot) return;

  const advRef = db.collection('adventurers').doc(uid);
  const dayKey = getDayKey();
  const weekKey = getIsoWeekKey();
  let isRegisteredAdv = false;

  await db
    .runTransaction(async (tx) => {
      const snap = await tx.get(advRef);
      if (!snap.exists) return;
      const cur = snap.data();
      if (!cur?.guildRace || !cur?.guildClass) return;
      isRegisteredAdv = true;

      const prevDaily =
        cur.dailyProgress?.dateKey === dayKey
          ? cur.dailyProgress
          : { dateKey: dayKey, chatCount: 0, voiceMinutes: 0, commandsCount: 0, claimedIds: [], notifiedIds: [] };
      const prevWeekly =
        cur.weeklyProgress?.weekKey === weekKey
          ? cur.weeklyProgress
          : { weekKey, chatCount: 0, voiceMinutes: 0, commandsCount: 0, claimedIds: [], notifiedIds: [] };

      tx.set(
        advRef,
        {
          dailyProgress: {
            ...prevDaily,
            commandsCount: (prevDaily.commandsCount || 0) + 1,
          },
          weeklyProgress: {
            ...prevWeekly,
            commandsCount: (prevWeekly.commandsCount || 0) + 1,
          },
        },
        { merge: true }
      );
    })
    .catch(() => {});

  if (isRegisteredAdv) {
    await processAdventurerQuestCompletion(client, {
      discordId: uid,
      member,
      guild: member.guild,
      sourceChannel,
      triggerReason: 'Eksekusi Slash Command',
    }).catch(() => {});
  }
}

export async function processAdventurerQuestCompletion(
  client,
  { discordId, member = null, guild = null, sourceChannel = null, triggerReason = 'Aktivitas Discord' } = {}
) {
  const uid = String(discordId || member?.id || '').trim();
  if (!uid) return null;

  await ensureQuestsLoaded();
  const activeDailyWeekly = cachedQuests.filter(
    (q) => (q.cycle === 'daily' || q.cycle === 'weekly') && q.metricType && q.metricType !== 'manual'
  );
  if (activeDailyWeekly.length === 0) return null;

  const now = new Date();
  const dayKey = getDayKey(now);
  const weekKey = getIsoWeekKey(now);
  const advRef = db.collection('adventurers').doc(uid);
  const lbRef = db.collection('leaderboard').doc(uid);

  const txResult = await db.runTransaction(async (tx) => {
    const [advSnap, lbSnap] = await Promise.all([tx.get(advRef), tx.get(lbRef)]);
    if (!advSnap.exists) return null;

    const adv = { id: advSnap.id, ...advSnap.data() };
    if (!adv.guildRace || !adv.guildClass) return null;

    const lb = lbSnap.exists ? lbSnap.data() : {};
    const rep = clampRep(lb.reputation ?? 0);
    const autoClaimEnabled = Boolean(lb.privacySettings?.autoClaimQuest);

    const baseDaily =
      adv.dailyProgress?.dateKey === dayKey
        ? adv.dailyProgress
        : { dateKey: dayKey, chatCount: 0, voiceMinutes: 0, commandsCount: 0, claimedIds: [], notifiedIds: [] };
    const baseWeekly =
      adv.weeklyProgress?.weekKey === weekKey
        ? adv.weeklyProgress
        : { weekKey, chatCount: 0, voiceMinutes: 0, commandsCount: 0, claimedIds: [], notifiedIds: [] };

    const normalizedAdv = {
      ...adv,
      dailyProgress: baseDaily,
      weeklyProgress: baseWeekly,
    };

    const newlyTriggered = [];
    for (const q of activeDailyWeekly) {
      const qState = evaluateBotQuestState(q, lb, normalizedAdv, rep, now);
      if (!qState.canClaim) continue;
      if (!autoClaimEnabled && qState.alreadyNotified) continue;
      const bonus = calculateBotQuestReward(q, adv.guildRace, adv.guildClass);
      newlyTriggered.push({ quest: q, state: qState, bonus });
    }

    if (newlyTriggered.length === 0) return null;

    const dailyIds = newlyTriggered.filter((x) => x.quest.cycle === 'daily').map((x) => x.quest.id);
    const weeklyIds = newlyTriggered.filter((x) => x.quest.cycle === 'weekly').map((x) => x.quest.id);
    const dedupe = (arr) => [...new Set(arr)];

    if (!autoClaimEnabled) {
      tx.set(
        advRef,
        {
          dailyProgress: {
            ...baseDaily,
            notifiedIds: dedupe([...dailyOrWeeklyArr(baseDaily.notifiedIds), ...dailyIds]),
          },
          weeklyProgress: {
            ...baseWeekly,
            notifiedIds: dedupe([...dailyOrWeeklyArr(baseWeekly.notifiedIds), ...weeklyIds]),
          },
        },
        { merge: true }
      );

      const rankEval = evaluateBotRankPromotion(normalizedAdv, lb);
      return {
        mode: 'manual',
        adv: normalizedAdv,
        lb,
        items: newlyTriggered,
        rankEval,
        autoClaimed: false,
      };
    }

    // Auto-Claim ON: Claim quests atomically, increment questsCompleted, and grant rewards immediately
    const totalXpBonus = newlyTriggered.reduce((s, x) => s + x.bonus.xpBonus, 0);
    const totalCoinsBonus = newlyTriggered.reduce((s, x) => s + x.bonus.coinsBonus, 0);
    const totalRepBonus = newlyTriggered.reduce((s, x) => s + x.bonus.repBonus, 0);

    const nextQuestsCompleted = (adv.questsCompleted || 0) + newlyTriggered.length;
    const prevChat = lb.chatXp ?? Math.round((lb.xp || 0) * 0.56);
    const prevVoice = lb.voiceXp ?? Math.max(0, (lb.xp || 0) - prevChat);
    const chatPart = Math.round(totalXpBonus / 2);
    const voicePart = totalXpBonus - chatPart;
    const nextChat = Math.max(0, prevChat + chatPart);
    const nextVoice = Math.max(0, prevVoice + voicePart);
    const nextXp = nextChat + nextVoice;
    const prevLevel = lb.level || computeLevelFromXp(lb.xp || 0);
    const nextLevel = computeLevelFromXp(nextXp);
    const prevRep = clampRep(lb.reputation ?? 0);
    const nextRep = clampRep(prevRep + totalRepBonus);
    const nextCoins = Math.max(0, Math.round((lb.coins ?? 250) + totalCoinsBonus));

    const updatedAdv = {
      ...normalizedAdv,
      questsCompleted: nextQuestsCompleted,
      dailyProgress: {
        ...baseDaily,
        claimedIds: dedupe([...dailyOrWeeklyArr(baseDaily.claimedIds), ...dailyIds]),
        notifiedIds: dedupe([...dailyOrWeeklyArr(baseDaily.notifiedIds), ...dailyIds]),
      },
      weeklyProgress: {
        ...baseWeekly,
        claimedIds: dedupe([...dailyOrWeeklyArr(baseWeekly.claimedIds), ...weeklyIds]),
        notifiedIds: dedupe([...dailyOrWeeklyArr(baseWeekly.notifiedIds), ...weeklyIds]),
      },
    };

    const updatedLb = {
      ...lb,
      discordId: uid,
      username: lb.username || adv.username || member?.user?.username || 'Citizen',
      displayName: lb.displayName || adv.displayName || member?.displayName || 'Citizen',
      chatXp: nextChat,
      voiceXp: nextVoice,
      xp: nextXp,
      level: nextLevel,
      coins: nextCoins,
      reputation: nextRep,
      updatedAt: new Date().toISOString(),
    };

    const prevRankEval = evaluateBotRankPromotion(normalizedAdv, lb);
    const nextRankEval = evaluateBotRankPromotion(updatedAdv, updatedLb);

    const advPatch = {
      questsCompleted: nextQuestsCompleted,
      dailyProgress: updatedAdv.dailyProgress,
      weeklyProgress: updatedAdv.weeklyProgress,
    };

    if (adv.rankRequest?.status === 'pending') {
      advPatch.rankRequest = {
        ...adv.rankRequest,
        allMet: nextRankEval.allMet,
        activitySnapshot: {
          ...(adv.rankRequest.activitySnapshot || {}),
          messages: updatedLb.messages || 0,
          voiceMinutes: updatedLb.voiceMinutes || 0,
          questsCompleted: nextQuestsCompleted,
          xp: nextXp,
        },
      };
    }

    tx.set(advRef, advPatch, { merge: true });
    tx.set(
      lbRef,
      {
        discordId: uid,
        username: updatedLb.username,
        displayName: updatedLb.displayName,
        chatXp: nextChat,
        voiceXp: nextVoice,
        xp: nextXp,
        level: nextLevel,
        coins: nextCoins,
        reputation: nextRep,
        updatedAt: updatedLb.updatedAt,
        _serverSyncedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

    return {
      mode: 'auto',
      adv: updatedAdv,
      lb: updatedLb,
      items: newlyTriggered,
      totalXpBonus,
      totalCoinsBonus,
      totalRepBonus,
      prevLevel,
      nextLevel,
      prevRep,
      nextRep,
      prevRankEval,
      nextRankEval,
      autoClaimed: true,
    };
  });

  if (!txResult) return null;

  const actorName = member?.displayName || txResult.lb.displayName || txResult.adv.displayName || 'Adventurer';
  const safeAvatar =
    filterPublicUrl(txResult.lb.avatar || txResult.adv.avatar) ||
    (typeof member?.displayAvatarURL === 'function'
      ? filterPublicUrl(member.displayAvatarURL({ size: 256, extension: 'png' }))
      : null);

  if (txResult.autoClaimed) {
    if (txResult.nextLevel > txResult.prevLevel) {
      notifyLevelUp(client, {
        member,
        discordId: uid,
        username: txResult.lb.username,
        displayName: actorName,
        avatar: safeAvatar,
        oldLevel: txResult.prevLevel,
        newLevel: txResult.nextLevel,
        totalXp: txResult.lb.xp,
        source: `Auto-Claim Quest (${txResult.items.map((x) => x.quest.title).join(', ')})`,
        sourceChannel,
        userStats: txResult.lb,
      }).catch(() => {});
    }

    const repUpgrade = evaluateReputationTierUpgrade(txResult.prevRep, txResult.nextRep);
    if (repUpgrade.upgraded) {
      notifyTierUp(client, {
        member,
        discordId: uid,
        username: txResult.lb.username,
        displayName: actorName,
        avatar: safeAvatar,
        tierKind: 'Reputation Tier',
        oldTier: repUpgrade.oldTier,
        newTier: repUpgrade.newTier,
        note: `Auto-Claim Quest (+${txResult.totalRepBonus} Reputasi)`,
        sourceChannel,
        userStats: txResult.lb,
      }).catch(() => {});
    }

    pushActivityPulse({
      type: 'boost',
      actor: actorName,
      tier: `Rank ${txResult.adv.guildRank || 'F'}`,
      detail: `Auto-Claim ${txResult.items.length} Quest (${txResult.items[0].quest.title})`,
      metric: `+${txResult.totalCoinsBonus} Coins`,
    });
  }

  pushWebsiteNotification({
    category: 'quest',
    scope: 'user',
    targetDiscordId: uid,
    title: txResult.autoClaimed
      ? `Auto-Claim Quest · ${txResult.items[0].quest.title}`
      : `Quest Siap Diklaim · ${txResult.items.length} Quest Selesai`,
    message: txResult.autoClaimed
      ? `Hadiah otomatis masuk: +${txResult.totalXpBonus} XP, +${txResult.totalCoinsBonus} Coins, dan ${txResult.totalRepBonus >= 0 ? `+${txResult.totalRepBonus}` : txResult.totalRepBonus} Reputasi.`
      : `Target quest telah tercapai. Buka Guild atau jalankan /quest claim untuk mengambil hadiah Anda.`,
    badgeText: txResult.autoClaimed ? `+${txResult.totalCoinsBonus} Coins` : 'Siap Diklaim',
    actorName: 'Adventurer Guild',
    linkPage: 'guild',
  }).catch(() => {});

  const hasDaily = txResult.items.some((x) => x.quest.cycle === 'daily');
  const hasWeekly = txResult.items.some((x) => x.quest.cycle === 'weekly');
  const cycleHeading = hasDaily && hasWeekly ? 'Daily & Weekly' : hasWeekly ? 'Weekly' : 'Daily';

  const questLines = txResult.items
    .map((x) => {
      const cycleTag = x.quest.cycle === 'weekly' ? 'WEEKLY' : 'DAILY';
      return `◆ **[${cycleTag}] ${x.quest.title}**\n   Progres: \`${x.state.currentValue}/${x.state.target}\` (100%) · Hadiah: \`+${x.bonus.xpBonus} XP\` · \`+${x.bonus.coinsBonus} Coins\` · \`${x.bonus.repBonus >= 0 ? `+${x.bonus.repBonus}` : x.bonus.repBonus} Rep\``;
    })
    .join('\n');

  const isAuto = txResult.mode === 'auto';
  const rankEval = isAuto ? txResult.nextRankEval : txResult.rankEval;

  const embed = createAmphoreusEmbed({
    section: isAuto ? 'Quest Auto-Claimed' : 'Quest Completed',
    color: isAuto ? EMBED_COLORS.LAUREL : EMBED_COLORS.GOLD,
    title: isAuto
      ? `Quest ${cycleHeading} Selesai · Auto-Claim Berhasil`
      : `Quest ${cycleHeading} Selesai · Siap Diklaim`,
    description: isAuto
      ? `Selamat <@${uid}>! Quest berikut telah **otomatis terclaim** dan jumlah **Quests Selesai** langsung diperbarui.`
      : `Selamat <@${uid}>! Target quest berikut telah terpenuhi.\nQuest **tidak otomatis terclaim** karena mode **Manual Claim** sedang aktif. Silakan klaim hadiahnya sekarang.`,
    fields: [
      {
        name: `▸ Daftar Quest Selesai (${txResult.items.length})`,
        value: questLines,
        inline: false,
      },
      isAuto
        ? {
            name: '▸ Total Hadiah Masuk',
            value: `**+${txResult.totalXpBonus.toLocaleString()} XP** ┃ **+${txResult.totalCoinsBonus.toLocaleString()} Coins** ┃ **${txResult.totalRepBonus >= 0 ? `+${txResult.totalRepBonus}` : txResult.totalRepBonus} Rep**`,
            inline: false,
          }
        : {
            name: '▸ Pengaturan Auto-Claim Anda',
            value: '`OFF (Manual)`. Aktifkan di **Website Settings** atau `/quest auto-claim` bila ingin klaim otomatis.',
            inline: false,
          },
      {
        name: '▸ Requirement Naik Tier / Rank',
        value: buildRankRequirementSummary(rankEval, txResult.mode, txResult.items.length),
        inline: false,
      },
    ],
    thumbnailUrl: safeAvatar,
    withLogoThumbnail: !safeAvatar,
    footerText: `Amphoreus Quest Tracker · ${triggerReason}`,
    pagePath: 'guild',
  });

  const components = buildQuestNotificationComponents({
    uid,
    mode: txResult.mode,
    rankEval,
  });

  await deliverQuestNotification(client, {
    discordId: uid,
    member,
    guild,
    sourceChannel,
    embed,
    components,
  });

  return txResult;
}

export async function claimReadyQuestsForUser(client, discordId, { questIdFilter = null, sourceChannel = null } = {}) {
  const uid = String(discordId || '').trim();
  if (!uid) return { ok: false, reason: 'missing_user' };

  await ensureQuestsLoaded();
  const now = new Date();
  const dayKey = getDayKey(now);
  const weekKey = getIsoWeekKey(now);
  const advRef = db.collection('adventurers').doc(uid);
  const lbRef = db.collection('leaderboard').doc(uid);

  const txResult = await db.runTransaction(async (tx) => {
    const [advSnap, lbSnap] = await Promise.all([tx.get(advRef), tx.get(lbRef)]);
    if (!advSnap.exists) return { ok: false, reason: 'not_registered' };
    const adv = { id: advSnap.id, ...advSnap.data() };
    if (!adv.guildRace || !adv.guildClass) return { ok: false, reason: 'not_registered' };

    const lb = lbSnap.exists ? lbSnap.data() : {};
    const rep = clampRep(lb.reputation ?? 0);

    const baseDaily =
      adv.dailyProgress?.dateKey === dayKey
        ? adv.dailyProgress
        : { dateKey: dayKey, chatCount: 0, voiceMinutes: 0, commandsCount: 0, claimedIds: [], notifiedIds: [] };
    const baseWeekly =
      adv.weeklyProgress?.weekKey === weekKey
        ? adv.weeklyProgress
        : { weekKey, chatCount: 0, voiceMinutes: 0, commandsCount: 0, claimedIds: [], notifiedIds: [] };

    const normalizedAdv = {
      ...adv,
      dailyProgress: baseDaily,
      weeklyProgress: baseWeekly,
    };

    const claimable = [];
    for (const q of cachedQuests) {
      if (questIdFilter && q.id !== questIdFilter) continue;
      if (!questIdFilter && q.cycle !== 'daily' && q.cycle !== 'weekly') continue;
      const qState = evaluateBotQuestState(q, lb, normalizedAdv, rep, now);
      if (!qState.canClaim) continue;
      const bonus = calculateBotQuestReward(q, adv.guildRace, adv.guildClass);
      claimable.push({ quest: q, state: qState, bonus });
    }

    if (claimable.length === 0) {
      return { ok: false, reason: 'nothing_ready', adv: normalizedAdv, lb };
    }

    const dedupe = (arr) => [...new Set(arr)];
    const dailyIds = claimable.filter((x) => x.quest.cycle === 'daily').map((x) => x.quest.id);
    const weeklyIds = claimable.filter((x) => x.quest.cycle === 'weekly').map((x) => x.quest.id);
    const oneTimeIds = claimable
      .filter((x) => x.quest.cycle !== 'daily' && x.quest.cycle !== 'weekly')
      .map((x) => x.quest.id);

    const totalXpBonus = claimable.reduce((s, x) => s + x.bonus.xpBonus, 0);
    const totalCoinsBonus = claimable.reduce((s, x) => s + x.bonus.coinsBonus, 0);
    const totalRepBonus = claimable.reduce((s, x) => s + x.bonus.repBonus, 0);

    const nextQuestsCompleted = (adv.questsCompleted || 0) + claimable.length;
    const prevChat = lb.chatXp ?? Math.round((lb.xp || 0) * 0.56);
    const prevVoice = lb.voiceXp ?? Math.max(0, (lb.xp || 0) - prevChat);
    const chatPart = Math.round(totalXpBonus / 2);
    const voicePart = totalXpBonus - chatPart;
    const nextChat = Math.max(0, prevChat + chatPart);
    const nextVoice = Math.max(0, prevVoice + voicePart);
    const nextXp = nextChat + nextVoice;
    const prevLevel = lb.level || computeLevelFromXp(lb.xp || 0);
    const nextLevel = computeLevelFromXp(nextXp);
    const prevRep = clampRep(lb.reputation ?? 0);
    const nextRep = clampRep(prevRep + totalRepBonus);
    const nextCoins = Math.max(0, Math.round((lb.coins ?? 250) + totalCoinsBonus));

    const updatedAdv = {
      ...normalizedAdv,
      questsCompleted: nextQuestsCompleted,
      dailyProgress: {
        ...baseDaily,
        claimedIds: dedupe([...dailyOrWeeklyArr(baseDaily.claimedIds), ...dailyIds]),
        notifiedIds: dedupe([...dailyOrWeeklyArr(baseDaily.notifiedIds), ...dailyIds]),
      },
      weeklyProgress: {
        ...baseWeekly,
        claimedIds: dedupe([...dailyOrWeeklyArr(baseWeekly.claimedIds), ...weeklyIds]),
        notifiedIds: dedupe([...dailyOrWeeklyArr(baseWeekly.notifiedIds), ...weeklyIds]),
      },
      oneTimeClaimedIds: dedupe([...dailyOrWeeklyArr(adv.oneTimeClaimedIds), ...oneTimeIds]),
    };

    const updatedLb = {
      ...lb,
      discordId: uid,
      username: lb.username || adv.username || 'Citizen',
      displayName: lb.displayName || adv.displayName || 'Citizen',
      chatXp: nextChat,
      voiceXp: nextVoice,
      xp: nextXp,
      level: nextLevel,
      coins: nextCoins,
      reputation: nextRep,
      updatedAt: new Date().toISOString(),
    };

    const nextRankEval = evaluateBotRankPromotion(updatedAdv, updatedLb);
    const advPatch = {
      questsCompleted: nextQuestsCompleted,
      dailyProgress: updatedAdv.dailyProgress,
      weeklyProgress: updatedAdv.weeklyProgress,
      oneTimeClaimedIds: updatedAdv.oneTimeClaimedIds,
    };

    if (adv.rankRequest?.status === 'pending') {
      advPatch.rankRequest = {
        ...adv.rankRequest,
        allMet: nextRankEval.allMet,
        activitySnapshot: {
          ...(adv.rankRequest.activitySnapshot || {}),
          messages: updatedLb.messages || 0,
          voiceMinutes: updatedLb.voiceMinutes || 0,
          questsCompleted: nextQuestsCompleted,
          xp: nextXp,
        },
      };
    }

    tx.set(advRef, advPatch, { merge: true });
    tx.set(
      lbRef,
      {
        discordId: uid,
        username: updatedLb.username,
        displayName: updatedLb.displayName,
        chatXp: nextChat,
        voiceXp: nextVoice,
        xp: nextXp,
        level: nextLevel,
        coins: nextCoins,
        reputation: nextRep,
        updatedAt: updatedLb.updatedAt,
        _serverSyncedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

    return {
      ok: true,
      items: claimable,
      totalXpBonus,
      totalCoinsBonus,
      totalRepBonus,
      prevLevel,
      nextLevel,
      prevRep,
      nextRep,
      updatedAdv,
      updatedLb,
      rankEval: nextRankEval,
    };
  });

  if (txResult?.ok) {
    if (txResult.nextLevel > txResult.prevLevel) {
      notifyLevelUp(client, {
        discordId: uid,
        username: txResult.updatedLb.username,
        displayName: txResult.updatedLb.displayName,
        avatar: txResult.updatedLb.avatar,
        oldLevel: txResult.prevLevel,
        newLevel: txResult.nextLevel,
        totalXp: txResult.updatedLb.xp,
        source: 'Klaim Hadiah Quest',
        sourceChannel,
        userStats: txResult.updatedLb,
      }).catch(() => {});
    }

    const repUpgrade = evaluateReputationTierUpgrade(txResult.prevRep, txResult.nextRep);
    if (repUpgrade.upgraded) {
      notifyTierUp(client, {
        discordId: uid,
        username: txResult.updatedLb.username,
        displayName: txResult.updatedLb.displayName,
        avatar: txResult.updatedLb.avatar,
        tierKind: 'Reputation Tier',
        oldTier: repUpgrade.oldTier,
        newTier: repUpgrade.newTier,
        note: `Klaim Quest (+${txResult.totalRepBonus} Reputasi)`,
        sourceChannel,
        userStats: txResult.updatedLb,
      }).catch(() => {});
    }

    pushActivityPulse({
      type: 'boost',
      actor: txResult.updatedLb.displayName,
      tier: `Rank ${txResult.updatedAdv.guildRank || 'F'}`,
      detail: `Klaim ${txResult.items.length} Quest`,
      metric: `+${txResult.totalCoinsBonus} Coins`,
    });
  }

  return txResult;
}

export async function setUserAutoClaimQuest(client, userOrId, desiredState = null, sourceChannel = null) {
  const uid = String(typeof userOrId === 'string' ? userOrId : userOrId?.id || '').trim();
  if (!uid) return { ok: false, reason: 'missing_user' };

  const lbRef = db.collection('leaderboard').doc(uid);
  const nextAuto = await db.runTransaction(async (tx) => {
    const snap = await tx.get(lbRef);
    const cur = snap.exists ? snap.data() : {};
    const prevPrivacy = cur.privacySettings && typeof cur.privacySettings === 'object' ? cur.privacySettings : {};
    const currentAuto = Boolean(prevPrivacy.autoClaimQuest);
    const resolvedAuto = typeof desiredState === 'boolean' ? desiredState : !currentAuto;

    tx.set(
      lbRef,
      {
        discordId: uid,
        ...(cur.username ? {} : { username: userOrId?.username || `citizen_${uid.slice(-4)}` }),
        ...(cur.displayName ? {} : { displayName: userOrId?.globalName || userOrId?.username || 'Citizen' }),
        privacySettings: {
          ...prevPrivacy,
          autoClaimQuest: resolvedAuto,
        },
        updatedAt: new Date().toISOString(),
        _serverSyncedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
    return resolvedAuto;
  });

  let immediateClaimResult = null;
  if (nextAuto) {
    immediateClaimResult = await claimReadyQuestsForUser(client, uid, { sourceChannel }).catch(() => null);
  }

  const [advSnap, lbSnap] = await Promise.all([
    db.collection('adventurers').doc(uid).get(),
    db.collection('leaderboard').doc(uid).get(),
  ]);
  const adv = advSnap.exists ? advSnap.data() : null;
  const lb = lbSnap.exists ? lbSnap.data() : {};

  return {
    ok: true,
    autoClaimQuest: nextAuto,
    immediateClaimResult,
    rankEval: adv ? evaluateBotRankPromotion(adv, lb) : null,
  };
}

export async function submitGuildRankRequestFromBot(discordId) {
  const uid = String(discordId || '').trim();
  if (!uid) return { ok: false, reason: 'missing_user' };

  const advRef = db.collection('adventurers').doc(uid);
  const [advSnap, lbSnap] = await Promise.all([advRef.get(), db.collection('leaderboard').doc(uid).get()]);
  if (!advSnap.exists) return { ok: false, reason: 'not_registered' };

  const adv = advSnap.data();
  const lb = lbSnap.exists ? lbSnap.data() : {};
  const rankEval = evaluateBotRankPromotion(adv, lb);
  if (rankEval.isMaxRank) return { ok: false, reason: 'max_rank', rankEval };
  if (rankEval.hasPendingRequest) return { ok: false, reason: 'already_pending', rankEval };

  const rankRequest = {
    targetRank: rankEval.nextRank,
    status: 'pending',
    requestedAt: new Date().toISOString(),
    allMet: rankEval.allMet,
    activitySnapshot: {
      messages: lb.messages || 0,
      voiceMinutes: lb.voiceMinutes || 0,
      questsCompleted: adv.questsCompleted || 0,
      xp: lb.xp || 0,
    },
  };
  await advRef.set({ rankRequest }, { merge: true });
  return { ok: true, rankRequest, rankEval, adv, lb };
}

export async function sendTestQuestNotification(
  client,
  { discordId = '', member = null, explicitChannelId = '', mentionUser = null } = {}
) {
  const uid = String(discordId || member?.id || '').trim();
  const safeAvatar =
    (typeof member?.displayAvatarURL === 'function'
      ? filterPublicUrl(member.displayAvatarURL({ size: 256, extension: 'png' }))
      : null) || filterPublicUrl(client.user?.displayAvatarURL({ size: 256, extension: 'png' }));

  const embed = createAmphoreusEmbed({
    section: 'Quest Completed (Simulasi)',
    color: EMBED_COLORS.GOLD,
    title: 'Quest Daily Selesai · Siap Diklaim',
    description: `Contoh notifikasi saat quest **Daily / Weekly** selesai (${uid ? `<@${uid}>` : 'Citizen'}).\nJika **Auto-Claim OFF**, quest menunggu klaim manual. Jika **Auto-Claim ON**, quest otomatis terclaim dan langsung terdeteksi oleh syarat naik Rank.`,
    fields: [
      {
        name: '▸ Daftar Quest Selesai',
        value: '◆ **[DAILY] Chat 50 Pesan dalam 1 hari**\n   Progres: `50/50` (100%) · Hadiah: `+150 XP` · `+50 Coins` · `+15 Rep`',
        inline: false,
      },
      {
        name: '▸ Requirement Naik Tier / Rank',
        value: 'Target berikutnya: **Rank E** (Copper Initiate)\nQuests Selesai: **1 / 1** ✅ `TERPENUHI`',
        inline: false,
      },
    ],
    thumbnailUrl: safeAvatar,
    withLogoThumbnail: !safeAvatar,
    footerText: 'Simulasi Notifikasi Quest · Setting Bot',
    pagePath: 'guild',
  });

  return deliverQuestNotification(client, {
    discordId: uid,
    member,
    explicitChannelId,
    mentionUser,
    embed,
    isTest: true,
  });
}

export function formatQuestStatusLines(quests = [], lb = {}, adv = null, now = new Date()) {
  const rep = clampRep(lb?.reputation ?? 0);
  const daily = quests.filter((q) => q.cycle === 'daily');
  const weekly = quests.filter((q) => q.cycle === 'weekly');

  const renderGroup = (list, emptyText) => {
    if (list.length === 0) return emptyText;
    return list
      .slice(0, 8)
      .map((q) => {
        const st = evaluateBotQuestState(q, lb, adv, rep, now);
        const tag = st.alreadyClaimed
          ? '✅ DIKLAIM'
          : st.lockedReason
            ? '🔒 TERKUNCI'
            : st.requirementMet
              ? '🎁 SIAP KLAIM'
              : '⚔️ PROGRES';
        return `${tag} **${q.title}**\n   \`${st.currentValue}/${st.target}\` ${buildMeterBar(st.pct, 8)} (\`${st.pct}%\`)`;
      })
      .join('\n');
  };

  return {
    dailyText: renderGroup(daily, '_Belum ada Daily Quest aktif di board._'),
    weeklyText: renderGroup(weekly, '_Belum ada Weekly Quest aktif di board._'),
    readyCount: [...daily, ...weekly].filter((q) => evaluateBotQuestState(q, lb, adv, rep, now).canClaim).length,
  };
}
