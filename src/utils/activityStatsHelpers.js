const DAY_NAMES_ID = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
const MONTH_NAMES_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

export function getDayKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getHourKey(date = new Date()) {
  return String(date.getHours()).padStart(2, '0');
}

export function getIsoWeekKey(date = new Date()) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function shiftDateDays(date, offsetDays) {
  const next = new Date(date.getTime());
  next.setDate(next.getDate() + offsetDays);
  return next;
}

export function formatShortDateLabel(dayKey) {
  const [y, m, d] = String(dayKey || '').split('-').map(Number);
  if (!y || !m || !d) return dayKey;
  const dt = new Date(y, m - 1, d);
  return {
    dayShort: DAY_NAMES_ID[dt.getDay()],
    dateShort: `${d} ${MONTH_NAMES_ID[m - 1]}`,
  };
}

export function formatVoiceDuration(totalMinutes) {
  const mins = Math.max(0, Math.round(Number(totalMinutes) || 0));
  if (mins < 60) return `${mins} mnt`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `${hrs}j ${rem}m` : `${hrs} jam`;
}

export function computeDeltaPct(current, previous) {
  const cur = Number(current) || 0;
  const prev = Number(previous) || 0;
  if (prev <= 0 && cur <= 0) return { pct: 0, direction: 'flat', label: '0%' };
  if (prev <= 0) return { pct: 100, direction: 'up', label: '+100%' };
  const raw = Math.round(((cur - prev) / prev) * 100);
  if (raw === 0) return { pct: 0, direction: 'flat', label: '0%' };
  return {
    pct: Math.abs(raw),
    direction: raw > 0 ? 'up' : 'down',
    label: `${raw > 0 ? '+' : '-'}${Math.abs(raw)}%`,
  };
}

/**
 * Generates deterministic yet natural community telemetry seed data anchored
 * on the current local day & ISO week so preview charts always look live.
 */
export function buildInitialActivityStats(now = new Date()) {
  const currentHour = now.getHours();
  const todayKey = getDayKey(now);
  const yesterdayKey = getDayKey(shiftDateDays(now, -1));

  // Realistic circadian Discord rhythm (low early AM, rising afternoon, peak 19:00-23:00)
  const hourlyWave = [
    0.48, 0.34, 0.22, 0.16, 0.14, 0.18, 0.28, 0.42, 0.56, 0.68, 0.74, 0.82,
    0.91, 0.86, 0.88, 0.94, 1.05, 1.18, 1.32, 1.48, 1.62, 1.71, 1.54, 1.16,
  ];

  const makeHoursMap = (maxHour, seedFactor = 1) => {
    const out = {};
    for (let h = 0; h <= maxHour; h += 1) {
      const k = String(h).padStart(2, '0');
      const w = hourlyWave[h];
      const chatMessages = Math.round(62 * w * seedFactor + ((h * 17) % 19));
      const voiceMinutes = Math.round(34 * w * seedFactor + ((h * 13) % 14));
      out[k] = {
        chatMessages,
        voiceMinutes,
        xpEarned: chatMessages * 18 + voiceMinutes * 12,
      };
    }
    return out;
  };

  const hourlyByDate = {
    [yesterdayKey]: makeHoursMap(23, 0.94),
    [todayKey]: makeHoursMap(currentHour, 1.06),
  };

  const daily = {};
  const weeklyAcc = new Map();

  for (let offset = 13; offset >= 0; offset -= 1) {
    const d = shiftDateDays(now, -offset);
    const dk = getDayKey(d);
    const wk = getIsoWeekKey(d);
    const dayOfWeek = d.getDay();
    const weekendBoost = dayOfWeek === 0 || dayOfWeek === 6 ? 1.24 : 1;

    let chatMessages;
    let voiceMinutes;
    let xpEarned;

    if (dk === todayKey) {
      const todayHours = Object.values(hourlyByDate[todayKey]);
      chatMessages = todayHours.reduce((s, x) => s + x.chatMessages, 0);
      voiceMinutes = todayHours.reduce((s, x) => s + x.voiceMinutes, 0);
      xpEarned = todayHours.reduce((s, x) => s + x.xpEarned, 0);
    } else if (dk === yesterdayKey) {
      const yHours = Object.values(hourlyByDate[yesterdayKey]);
      chatMessages = yHours.reduce((s, x) => s + x.chatMessages, 0);
      voiceMinutes = yHours.reduce((s, x) => s + x.voiceMinutes, 0);
      xpEarned = yHours.reduce((s, x) => s + x.xpEarned, 0);
    } else {
      const variance = 0.88 + ((offset * 19) % 28) / 100;
      chatMessages = Math.round(1420 * variance * weekendBoost);
      voiceMinutes = Math.round(780 * variance * weekendBoost);
      xpEarned = chatMessages * 18 + voiceMinutes * 12;
    }

    const joins = dk === todayKey ? 7 : 4 + (offset % 6);
    const leaves = dk === todayKey ? 1 : offset % 3;
    const boosts = dk === todayKey ? 2 : offset % 4 === 0 ? 2 : 0;
    const commandsRun = dk === todayKey ? Math.max(18, Math.round(chatMessages * 0.042)) : Math.round(chatMessages * 0.04);

    daily[dk] = {
      date: dk,
      chatMessages,
      voiceMinutes,
      xpEarned,
      joins,
      leaves,
      boosts,
      commandsRun,
    };

    const existingW = weeklyAcc.get(wk) || {
      weekKey: wk,
      label: wk.split('-')[1] || wk,
      chatMessages: 0,
      voiceMinutes: 0,
      xpEarned: 0,
      joins: 0,
      leaves: 0,
      boosts: 0,
      commandsRun: 0,
    };
    existingW.chatMessages += chatMessages;
    existingW.voiceMinutes += voiceMinutes;
    existingW.xpEarned += xpEarned;
    existingW.joins += joins;
    existingW.leaves += leaves;
    existingW.boosts += boosts;
    existingW.commandsRun += commandsRun;
    weeklyAcc.set(wk, existingW);
  }

  // Ensure 8 continuous historical weeks (filling earlier 6 weeks cleanly)
  const weekly = {};
  for (let wOffset = 7; wOffset >= 0; wOffset -= 1) {
    const sampleDate = shiftDateDays(now, -wOffset * 7);
    const wk = getIsoWeekKey(sampleDate);
    if (weeklyAcc.has(wk)) {
      const merged = weeklyAcc.get(wk);
      // Scale partial week if fewer than 7 days in this bucket except current week
      weekly[wk] = merged;
    } else {
      const factor = 0.84 + ((wOffset * 13) % 24) / 100;
      const chatMessages = Math.round(9800 * factor);
      const voiceMinutes = Math.round(5450 * factor);
      weekly[wk] = {
        weekKey: wk,
        label: wk.split('-')[1] || wk,
        chatMessages,
        voiceMinutes,
        xpEarned: chatMessages * 18 + voiceMinutes * 12,
        joins: 34 + (wOffset % 14),
        leaves: 8 + (wOffset % 5),
        boosts: 3 + (wOffset % 4),
        commandsRun: Math.round(chatMessages * 0.041),
      };
    }
  }

  const currentWeekKey = getIsoWeekKey(now);
  const channelDefs = [
    { id: 'ch-agora-chat', name: '#agora-chat', type: 'text', today: 540, week: 3680, liveActive: 0 },
    { id: 'ch-hsr-amphoreus', name: '#hsr-amphoreus', type: 'text', today: 392, week: 2740, liveActive: 0 },
    { id: 'ch-lfg-sanctum', name: '#lfg-sanctum', type: 'text', today: 268, week: 1920, liveActive: 0 },
    { id: 'ch-lore-chronicles', name: '#lore-chronicles', type: 'text', today: 184, week: 1210, liveActive: 0 },
    { id: 'ch-art-sanctuary', name: '#art-sanctuary', type: 'text', today: 112, week: 790, liveActive: 0 },
    { id: 'vc-agora-hall', name: 'Agora Voice Hall', type: 'voice', today: 265, week: 1860, liveActive: 11 },
    { id: 'vc-colosseum', name: 'Colosseum Stage', type: 'voice', today: 215, week: 1520, liveActive: 8 },
    { id: 'vc-star-rail', name: 'Star Rail Co-op', type: 'voice', today: 162, week: 1140, liveActive: 5 },
    { id: 'vc-midnight', name: 'Midnight Lounge', type: 'voice', today: 94, week: 710, liveActive: 3 },
  ];

  const channels = {};
  channelDefs.forEach((ch) => {
    channels[ch.id] = {
      id: ch.id,
      name: ch.name,
      type: ch.type,
      liveActive: ch.liveActive,
      byDay: { [todayKey]: ch.today },
      byWeek: { [currentWeekKey]: ch.week },
    };
  });

  const liveFeed = [
    {
      id: 'pulse-seed-1',
      type: 'voice',
      actor: 'Mydei of Castrum',
      tier: 'Titan',
      detail: 'Colosseum Stage aktif 45 menit bersama 7 member',
      metric: '+540 XP',
      timestamp: new Date(now.getTime() - 95_000).toISOString(),
    },
    {
      id: 'pulse-seed-2',
      type: 'chat',
      actor: 'Castorice',
      tier: 'Olimpus',
      detail: '#lore-chronicles memicu diskusi teori Chrysos Heirs',
      metric: '+24 XP',
      timestamp: new Date(now.getTime() - 210_000).toISOString(),
    },
    {
      id: 'pulse-seed-3',
      type: 'command',
      actor: 'Aglaea Weaver',
      tier: 'Demigod',
      detail: 'Menjalankan slash command /leaderboard (Voice)',
      metric: '/leaderboard',
      timestamp: new Date(now.getTime() - 420_000).toISOString(),
    },
    {
      id: 'pulse-seed-4',
      type: 'boost',
      actor: 'Aurelius Vey',
      tier: 'Primodial',
      detail: 'Server Boost Level 3 aktif dengan highlight staff',
      metric: '+500 XP',
      timestamp: new Date(now.getTime() - 920_000).toISOString(),
    },
    {
      id: 'pulse-seed-5',
      type: 'join',
      actor: 'Membrane Wanderer',
      tier: 'Mortal',
      detail: 'Member baru bergabung (Terdeteksi: Human Citizen)',
      metric: '+Join',
      timestamp: new Date(now.getTime() - 1_540_000).toISOString(),
    },
  ];

  return {
    hourlyByDate,
    daily,
    weekly,
    channels,
    liveFeed,
    liveVoiceRooms: {
      totalActive: 27,
      peakToday: 38,
      peakDayKey: todayKey,
    },
    updatedAt: now.toISOString(),
  };
}

/**
 * Extracts normalized daily/weekly chart series, deltas, channel rankings,
 * and tier breakdowns from `system/activityStats` + `leaderboard`.
 */
export function selectRealtimeAnalytics(activityStats, leaderboard = [], timeframe = 'daily') {
  const now = new Date();
  const todayKey = getDayKey(now);
  const yesterdayKey = getDayKey(shiftDateDays(now, -1));
  const currentWeekKey = getIsoWeekKey(now);
  const prevWeekKey = getIsoWeekKey(shiftDateDays(now, -7));

  const dailyMap = activityStats?.daily || {};
  const weeklyMap = activityStats?.weekly || {};
  const hourlyMap = activityStats?.hourlyByDate?.[todayKey] || {};

  // Build 24-hour series for Today
  const hourlySeries = [];
  for (let h = 0; h < 24; h += 1) {
    const hk = String(h).padStart(2, '0');
    const rec = hourlyMap[hk] || {};
    hourlySeries.push({
      key: hk,
      label: `${hk}:00`,
      shortLabel: h % 3 === 0 ? `${hk}` : '',
      chatMessages: Number(rec.chatMessages) || 0,
      voiceMinutes: Number(rec.voiceMinutes) || 0,
      xpEarned: Number(rec.xpEarned) || 0,
      isFuture: h > now.getHours(),
    });
  }

  // Build 7-day rolling series ending Today
  const daily7Series = [];
  for (let offset = 6; offset >= 0; offset -= 1) {
    const d = shiftDateDays(now, -offset);
    const dk = getDayKey(d);
    const rec = dailyMap[dk] || {};
    const fmt = formatShortDateLabel(dk);
    daily7Series.push({
      key: dk,
      label: `${fmt.dayShort}, ${fmt.dateShort}`,
      shortLabel: offset === 0 ? 'Hari Ini' : fmt.dayShort,
      chatMessages: Number(rec.chatMessages) || 0,
      voiceMinutes: Number(rec.voiceMinutes) || 0,
      xpEarned: Number(rec.xpEarned) || 0,
      joins: Number(rec.joins) || 0,
      leaves: Number(rec.leaves) || 0,
      boosts: Number(rec.boosts) || 0,
      commandsRun: Number(rec.commandsRun) || 0,
    });
  }

  // Build 8-week chronological series
  const weeklySeries = [];
  for (let wOffset = 7; wOffset >= 0; wOffset -= 1) {
    const wk = getIsoWeekKey(shiftDateDays(now, -wOffset * 7));
    const rec = weeklyMap[wk] || {};
    const wShort = wk.split('-')[1] || wk;
    weeklySeries.push({
      key: wk,
      label: wOffset === 0 ? `${wk} (Minggu Ini)` : wk,
      shortLabel: wOffset === 0 ? 'Minggu Ini' : wShort,
      chatMessages: Number(rec.chatMessages) || 0,
      voiceMinutes: Number(rec.voiceMinutes) || 0,
      xpEarned: Number(rec.xpEarned) || 0,
      joins: Number(rec.joins) || 0,
      leaves: Number(rec.leaves) || 0,
      boosts: Number(rec.boosts) || 0,
      commandsRun: Number(rec.commandsRun) || 0,
    });
  }

  const todayStats = dailyMap[todayKey] || {};
  const yesterdayStats = dailyMap[yesterdayKey] || {};
  const currentWeekStats = weeklyMap[currentWeekKey] || {};
  const prevWeekStats = weeklyMap[prevWeekKey] || {};

  const activeStats = timeframe === 'weekly' ? currentWeekStats : todayStats;
  const baselineStats = timeframe === 'weekly' ? prevWeekStats : yesterdayStats;

  const chatTotal = Number(activeStats.chatMessages) || 0;
  const voiceTotal = Number(activeStats.voiceMinutes) || 0;
  const xpTotal = Number(activeStats.xpEarned) || 0;
  const joinsTotal = Number(activeStats.joins) || 0;
  const leavesTotal = Number(activeStats.leaves) || 0;
  const boostsTotal = Number(activeStats.boosts) || 0;
  const commandsTotal = Number(activeStats.commandsRun) || 0;

  const chatDelta = computeDeltaPct(chatTotal, baselineStats.chatMessages || 0);
  const voiceDelta = computeDeltaPct(voiceTotal, baselineStats.voiceMinutes || 0);
  const xpDelta = computeDeltaPct(xpTotal, baselineStats.xpEarned || 0);

  // Peak hour today
  const peakHourEntry = hourlySeries.reduce(
    (best, cur) => ((cur.chatMessages + cur.voiceMinutes * 1.4) > (best.chatMessages + best.voiceMinutes * 1.4) ? cur : best),
    hourlySeries[0] || { label: '--:--', chatMessages: 0, voiceMinutes: 0 }
  );

  // Channel rankings split by text vs voice
  const allChannels = Object.values(activityStats?.channels || {});
  const textChannels = allChannels
    .filter((ch) => ch?.type === 'text')
    .map((ch) => ({
      ...ch,
      todayCount: Number(ch.byDay?.[todayKey]) || 0,
      weekCount: Number(ch.byWeek?.[currentWeekKey]) || 0,
    }))
    .sort((a, b) => (timeframe === 'weekly' ? b.weekCount - a.weekCount : b.todayCount - a.todayCount))
    .slice(0, 6);

  const voiceChannels = allChannels
    .filter((ch) => ch?.type === 'voice')
    .map((ch) => ({
      ...ch,
      todayCount: Number(ch.byDay?.[todayKey]) || 0,
      weekCount: Number(ch.byWeek?.[currentWeekKey]) || 0,
      liveActive: Number(ch.liveActive) || 0,
    }))
    .sort((a, b) => (timeframe === 'weekly' ? b.weekCount - a.weekCount : b.todayCount - a.todayCount))
    .slice(0, 6);

  // Live tier share from synced leaderboard
  const tierTotals = {};
  let totalCombinedMessages = 0;
  let totalCombinedVoice = 0;
  leaderboard.forEach((m) => {
    const tier = m.tier || 'Mortal';
    const msgs = Number(m.messages) || 0;
    const mins = Number(m.voiceMinutes) || 0;
    totalCombinedMessages += msgs;
    totalCombinedVoice += mins;
    if (!tierTotals[tier]) {
      tierTotals[tier] = { tier, members: 0, xp: 0, messages: 0, voiceMinutes: 0 };
    }
    tierTotals[tier].members += 1;
    tierTotals[tier].xp += Number(m.xp) || 0;
    tierTotals[tier].messages += msgs;
    tierTotals[tier].voiceMinutes += mins;
  });

  const tierBreakdown = ['Primodial', 'Titan', 'Olimpus', 'Demigod', 'Mortal'].map(
    (t) => tierTotals[t] || { tier: t, members: 0, xp: 0, messages: 0, voiceMinutes: 0 }
  );

  const topContributors = [...leaderboard]
    .sort((a, b) => (Number(b.xp) || 0) - (Number(a.xp) || 0))
    .slice(0, 5);

  return {
    todayKey,
    currentWeekKey,
    chatTotal,
    voiceTotal,
    xpTotal,
    joinsTotal,
    leavesTotal,
    netGrowth: joinsTotal - leavesTotal,
    boostsTotal,
    commandsTotal,
    chatDelta,
    voiceDelta,
    xpDelta,
    peakHourEntry,
    hourlySeries,
    daily7Series,
    weeklySeries,
    textChannels,
    voiceChannels,
    tierBreakdown,
    topContributors,
    totalCombinedMessages,
    totalCombinedVoice,
    liveVoiceTotal: activityStats?.liveVoiceRooms?.totalActive ?? voiceChannels.reduce((s, c) => s + (c.liveActive || 0), 0),
    peakVoiceToday: activityStats?.liveVoiceRooms?.peakToday ?? 38,
    liveFeed: Array.isArray(activityStats?.liveFeed) ? activityStats.liveFeed : [],
  };
}

/**
 * Applies an incremental realtime pulse to local `activityStats` state (used in Local Preview mode).
 */
export function applyRealtimeActivityPulse(
  prevStats,
  { chatDelta = 0, voiceDelta = 0, xpDelta = 0, commandsDelta = 0, textChannelId = 'ch-agora-chat', voiceChannelId = 'vc-agora-hall', nextVoiceTotal = null, pulse = null }
) {
  const now = new Date();
  const dk = getDayKey(now);
  const hk = getHourKey(now);
  const wk = getIsoWeekKey(now);

  const prevDaily = prevStats?.daily?.[dk] || {
    date: dk,
    chatMessages: 0,
    voiceMinutes: 0,
    xpEarned: 0,
    joins: 0,
    leaves: 0,
    boosts: 0,
    commandsRun: 0,
  };
  const prevHour = prevStats?.hourlyByDate?.[dk]?.[hk] || {
    chatMessages: 0,
    voiceMinutes: 0,
    xpEarned: 0,
  };
  const prevWeek = prevStats?.weekly?.[wk] || {
    weekKey: wk,
    label: wk.split('-')[1] || wk,
    chatMessages: 0,
    voiceMinutes: 0,
    xpEarned: 0,
    joins: 0,
    leaves: 0,
    boosts: 0,
    commandsRun: 0,
  };

  const nextChannels = { ...(prevStats?.channels || {}) };
  if (chatDelta > 0 && nextChannels[textChannelId]) {
    const ch = nextChannels[textChannelId];
    nextChannels[textChannelId] = {
      ...ch,
      byDay: { ...(ch.byDay || {}), [dk]: (ch.byDay?.[dk] || 0) + chatDelta },
      byWeek: { ...(ch.byWeek || {}), [wk]: (ch.byWeek?.[wk] || 0) + chatDelta },
    };
  }
  if (voiceDelta > 0 && nextChannels[voiceChannelId]) {
    const vc = nextChannels[voiceChannelId];
    nextChannels[voiceChannelId] = {
      ...vc,
      byDay: { ...(vc.byDay || {}), [dk]: (vc.byDay?.[dk] || 0) + voiceDelta },
      byWeek: { ...(vc.byWeek || {}), [wk]: (vc.byWeek?.[wk] || 0) + voiceDelta },
    };
  }

  const prevFeed = Array.isArray(prevStats?.liveFeed) ? prevStats.liveFeed : [];
  const nextFeed = pulse
    ? [
        {
          id: `pulse-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          timestamp: now.toISOString(),
          ...pulse,
        },
        ...prevFeed,
      ].slice(0, 16)
    : prevFeed;

  const prevVoiceMeta = prevStats?.liveVoiceRooms || { totalActive: 27, peakToday: 38, peakDayKey: dk };
  const resolvedVoiceTotal = nextVoiceTotal !== null ? nextVoiceTotal : prevVoiceMeta.totalActive;
  const resolvedPeak =
    prevVoiceMeta.peakDayKey === dk
      ? Math.max(prevVoiceMeta.peakToday || 0, resolvedVoiceTotal)
      : resolvedVoiceTotal;

  return {
    ...prevStats,
    daily: {
      ...(prevStats?.daily || {}),
      [dk]: {
        ...prevDaily,
        chatMessages: (prevDaily.chatMessages || 0) + chatDelta,
        voiceMinutes: (prevDaily.voiceMinutes || 0) + voiceDelta,
        xpEarned: (prevDaily.xpEarned || 0) + xpDelta,
        commandsRun: (prevDaily.commandsRun || 0) + commandsDelta,
      },
    },
    hourlyByDate: {
      ...(prevStats?.hourlyByDate || {}),
      [dk]: {
        ...(prevStats?.hourlyByDate?.[dk] || {}),
        [hk]: {
          chatMessages: (prevHour.chatMessages || 0) + chatDelta,
          voiceMinutes: (prevHour.voiceMinutes || 0) + voiceDelta,
          xpEarned: (prevHour.xpEarned || 0) + xpDelta,
        },
      },
    },
    weekly: {
      ...(prevStats?.weekly || {}),
      [wk]: {
        ...prevWeek,
        chatMessages: (prevWeek.chatMessages || 0) + chatDelta,
        voiceMinutes: (prevWeek.voiceMinutes || 0) + voiceDelta,
        xpEarned: (prevWeek.xpEarned || 0) + xpDelta,
        commandsRun: (prevWeek.commandsRun || 0) + commandsDelta,
      },
    },
    channels: nextChannels,
    liveVoiceRooms: {
      totalActive: resolvedVoiceTotal,
      peakToday: resolvedPeak,
      peakDayKey: dk,
    },
    liveFeed: nextFeed,
    updatedAt: now.toISOString(),
  };
}
