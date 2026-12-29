const DAY_NAMES_ID = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
const MONTH_NAMES_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const JAKARTA_TZ = 'Asia/Jakarta';
const JAKARTA_PARTS_FMT = new Intl.DateTimeFormat('en-GB', {
  timeZone: JAKARTA_TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
});

function getJakartaParts(date = new Date()) {
  const safeDate = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  const parts = {};
  for (const { type, value } of JAKARTA_PARTS_FMT.formatToParts(safeDate)) {
    if (type !== 'literal') parts[type] = value;
  }
  const rawHour = String(parts.hour || '00').padStart(2, '0');
  return {
    year: parts.year || '1970',
    month: parts.month || '01',
    day: parts.day || '01',
    hour: rawHour === '24' ? '00' : rawHour,
    minute: parts.minute || '00',
    second: parts.second || '00',
  };
}

export function getDayKey(date = new Date()) {
  const { year, month, day } = getJakartaParts(date);
  return `${year}-${month}-${day}`;
}

export function getHourKey(date = new Date()) {
  return getJakartaParts(date).hour;
}

export function getJakartaHourNumber(date = new Date()) {
  return Number(getHourKey(date)) || 0;
}

export function formatWibClock(isoStr) {
  if (!isoStr) return '--:--:-- WIB';
  const dt = new Date(isoStr);
  if (Number.isNaN(dt.getTime())) return '--:--:-- WIB';
  const { hour, minute, second } = getJakartaParts(dt);
  return `${hour}:${minute}:${second} WIB`;
}

export function shiftDayKey(dayKey, offsetDays) {
  const [y, m, d] = String(dayKey || '').split('-').map(Number);
  if (!y || !m || !d) return dayKey;
  const dt = new Date(Date.UTC(y, m - 1, d + offsetDays));
  return dt.toISOString().slice(0, 10);
}

export function getIsoWeekKey(date = new Date()) {
  const { year, month, day } = getJakartaParts(date);
  const d = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function getIsoWeekKeyFromDayKey(dayKey) {
  const [y, m, d] = String(dayKey || '').split('-').map(Number);
  if (!y || !m || !d) return getIsoWeekKey(new Date());
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dayNum = dt.getUTCDay() || 7;
  dt.setUTCDate(dt.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((dt - yearStart) / 86400000 + 1) / 7);
  return `${dt.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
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

export function formatVoiceDuration(totalMinutes, { compact = false } = {}) {
  const mins = Math.max(0, Math.round(Number(totalMinutes) || 0));
  if (mins <= 60) return compact ? `${mins}m` : `${mins} mnt`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  if (rem > 0) return `${hrs}j ${rem}m`;
  return compact ? `${hrs}j` : `${hrs} jam`;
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
 * Returns an empty realtime telemetry skeleton populated exclusively by live MongoDB bot updates.
 */
export function buildInitialActivityStats(now = new Date()) {
  const todayKey = getDayKey(now);
  return {
    hourlyByDate: {},
    daily: {},
    weekly: {},
    channels: {},
    liveFeed: [],
    memberFlowFeed: [],
    liveVoiceRooms: {
      totalActive: 0,
      peakToday: 0,
      peakDayKey: todayKey,
    },
    updatedAt: null,
  };
}

/**
 * Extracts normalized daily/weekly chart series, deltas, channel rankings,
 * and tier breakdowns from `system/activityStats` + `leaderboard`.
 */
export function selectRealtimeAnalytics(activityStats, leaderboard = [], timeframe = 'daily') {
  const now = new Date();
  const todayKey = getDayKey(now);
  const currentHourWib = getJakartaHourNumber(now);
  const yesterdayKey = shiftDayKey(todayKey, -1);
  const currentWeekKey = getIsoWeekKey(now);
  const prevWeekKey = getIsoWeekKeyFromDayKey(shiftDayKey(todayKey, -7));

  const dailyMap = activityStats?.daily || {};
  const weeklyMap = activityStats?.weekly || {};
  const hourlyMap = activityStats?.hourlyByDate?.[todayKey] || {};

  // Build 24-hour series for Today in canonical WIB (Asia/Jakarta)
  const hourlySeries = [];
  for (let h = 0; h < 24; h += 1) {
    const hk = String(h).padStart(2, '0');
    const rec = hourlyMap[hk] || {};
    hourlySeries.push({
      key: hk,
      label: `${hk}:00 WIB`,
      shortLabel: h % 3 === 0 ? `${hk}` : '',
      chatMessages: Number(rec.chatMessages) || 0,
      voiceMinutes: Number(rec.voiceMinutes) || 0,
      xpEarned: Number(rec.xpEarned) || 0,
      joins: Number(rec.joins) || 0,
      leaves: Number(rec.leaves) || 0,
      isFuture: h > currentHourWib,
      isCurrent: h === currentHourWib,
    });
  }

  // Build 7-day rolling series ending Today
  const daily7Series = [];
  for (let offset = 6; offset >= 0; offset -= 1) {
    const dk = shiftDayKey(todayKey, -offset);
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
    const wk = getIsoWeekKeyFromDayKey(shiftDayKey(todayKey, -wOffset * 7));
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
  const joinsDelta = computeDeltaPct(joinsTotal, baselineStats.joins || 0);
  const leavesDelta = computeDeltaPct(leavesTotal, baselineStats.leaves || 0);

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
    .sort(
      (a, b) =>
        (Number(b.xp) || 0) - (Number(a.xp) || 0) ||
        (Number(b.messages) || 0) - (Number(a.messages) || 0) ||
        (Number(b.voiceMinutes) || 0) - (Number(a.voiceMinutes) || 0)
    )
    .slice(0, 5);

  const liveFeed = (Array.isArray(activityStats?.liveFeed) ? [...activityStats.liveFeed] : [])
    .sort((a, b) => new Date(b?.timestamp || 0).getTime() - new Date(a?.timestamp || 0).getTime())
    .slice(0, 8);

  const explicitFlow = Array.isArray(activityStats?.memberFlowFeed) ? activityStats.memberFlowFeed : [];
  const fallbackFlow =
    explicitFlow.length > 0
      ? []
      : liveFeed
          .filter((ev) => ev?.type === 'join' || ev?.type === 'leave')
          .map((ev) => ({
            id: ev.id,
            type: ev.type,
            discordId: '',
            username: ev.actor,
            displayName: ev.actor,
            avatar: '',
            isBot: ev.tier === 'Bot',
            memberCountAfter: 0,
            timestamp: ev.timestamp,
          }));

  const memberFlowFeed = [...explicitFlow, ...fallbackFlow]
    .sort((a, b) => new Date(b?.timestamp || 0).getTime() - new Date(a?.timestamp || 0).getTime())
    .slice(0, 12);

  return {
    todayKey,
    currentWeekKey,
    chatTotal,
    voiceTotal,
    xpTotal,
    joinsTotal,
    leavesTotal,
    netGrowth: joinsTotal - leavesTotal,
    joinsDelta,
    leavesDelta,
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
    peakVoiceToday: activityStats?.liveVoiceRooms?.peakToday ?? 0,
    liveFeed,
    memberFlowFeed,
  };
}

/**
 * Applies an incremental realtime pulse to local `activityStats` state (used in Local Preview mode).
 */
export function applyRealtimeActivityPulse(
  prevStats,
  { chatDelta = 0, voiceDelta = 0, xpDelta = 0, commandsDelta = 0, textChannelId = '', voiceChannelId = '', nextVoiceTotal = null, pulse = null }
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
      ].slice(0, 8)
    : prevFeed.slice(0, 8);

  const prevVoiceMeta = prevStats?.liveVoiceRooms || { totalActive: 0, peakToday: 0, peakDayKey: dk };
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
