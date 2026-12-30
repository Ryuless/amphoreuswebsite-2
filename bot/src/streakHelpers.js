const JAKARTA_TZ = 'Asia/Jakarta';
const JAKARTA_DATE_FMT = new Intl.DateTimeFormat('en-GB', {
  timeZone: JAKARTA_TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/**
 * Returns Asia/Jakarta calendar date key `YYYY-MM-DD`.
 */
export function getJakartaDayKey(date = new Date()) {
  const safeDate = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date(date || Date.now());
  const valid = Number.isNaN(safeDate.getTime()) ? new Date() : safeDate;
  const parts = {};
  for (const { type, value } of JAKARTA_DATE_FMT.formatToParts(valid)) {
    if (type !== 'literal') parts[type] = value;
  }
  return `${parts.year || '1970'}-${parts.month || '01'}-${parts.day || '01'}`;
}

/**
 * Shifts a `YYYY-MM-DD` calendar key by `offsetDays` using UTC date math.
 */
export function shiftDayKey(dayKey, offsetDays = 0) {
  const [y, m, d] = String(dayKey || '').split('-').map(Number);
  if (!y || !m || !d) return String(dayKey || '');
  const dt = new Date(Date.UTC(y, m - 1, d + offsetDays));
  return dt.toISOString().slice(0, 10);
}

/**
 * Rolls consecutive streak days upward:
 * - > 7 days -> week, day (7 days = 1 week)
 * - > 4 weeks -> month, week, day (4 weeks = 1 month)
 * - > 12 months -> years, month, week, day (12 months = 1 year)
 */
export function decomposeStreakDays(totalDaysInput = 0) {
  const totalDays = Math.max(0, Math.floor(Number(totalDaysInput) || 0));
  if (totalDays <= 7) {
    return { totalDays, years: 0, months: 0, weeks: 0, days: totalDays };
  }
  const totalWeeks = Math.floor(totalDays / 7);
  const days = totalDays % 7;
  if (totalWeeks <= 4) {
    return { totalDays, years: 0, months: 0, weeks: totalWeeks, days };
  }
  const totalMonths = Math.floor(totalWeeks / 4);
  const weeks = totalWeeks % 4;
  if (totalMonths <= 12) {
    return { totalDays, years: 0, months: totalMonths, weeks, days };
  }
  const years = Math.floor(totalMonths / 12);
  const months = totalMonths % 12;
  return { totalDays, years, months, weeks, days };
}

export function formatStreakCompact(totalDaysInput = 0) {
  const b =
    typeof totalDaysInput === 'object' && totalDaysInput !== null
      ? totalDaysInput
      : decomposeStreakDays(totalDaysInput);
  if (!b.totalDays) return '0d';
  const parts = [];
  if (b.years > 0) parts.push(`${b.years}y`);
  if (b.months > 0) parts.push(`${b.months}mo`);
  if (b.weeks > 0) parts.push(`${b.weeks}w`);
  if (b.days > 0 || parts.length === 0) parts.push(`${b.days}d`);
  return parts.join(' ');
}

export function formatStreakLong(totalDaysInput = 0) {
  const b =
    typeof totalDaysInput === 'object' && totalDaysInput !== null
      ? totalDaysInput
      : decomposeStreakDays(totalDaysInput);
  if (!b.totalDays) return '0 Hari';
  const parts = [];
  if (b.years > 0) parts.push(`${b.years} Tahun`);
  if (b.months > 0) parts.push(`${b.months} Bulan`);
  if (b.weeks > 0) parts.push(`${b.weeks} Minggu`);
  if (b.days > 0 || parts.length === 0) parts.push(`${b.days} Hari`);
  return parts.join(' ');
}

function resolveLegacyLastDayKey(existing = {}) {
  if (existing.lastStreakDayKey) return '';
  const priorMessages = Math.max(0, Number(existing.messages) || 0);
  const rawTs = existing.lastChatAt || (priorMessages > 0 ? existing.updatedAt : '');
  if (!rawTs) return '';
  const dt = new Date(rawTs);
  if (Number.isNaN(dt.getTime())) return '';
  return getJakartaDayKey(dt);
}

/**
 * Evaluates live consecutive daily streak and its rolled-up Years / Month / Week / Day units.
 * Resets automatically to 0 if a full calendar day elapsed without any chat.
 */
export function getLiveStreakSummary(record = {}, nowDate = new Date()) {
  const todayKey = getJakartaDayKey(nowDate);
  const yesterdayKey = shiftDayKey(todayKey, -1);

  const rawDays = Math.max(0, Number(record?.streakDays) || 0);
  const lastDayKey = String(record?.lastStreakDayKey || '').trim();
  const lastBonusDayKey = String(record?.lastStreakBonusDayKey || '').trim();
  const hasBonusToday = lastBonusDayKey === todayKey;
  const legacyDayKey = resolveLegacyLastDayKey(record);

  let totalDays = 0;
  let dayStatus = 'idle';
  if (lastDayKey) {
    if (lastDayKey === todayKey) {
      totalDays = Math.max(1, rawDays);
      dayStatus = 'active_today';
    } else if (lastDayKey === yesterdayKey) {
      totalDays = Math.max(1, rawDays);
      dayStatus = 'pending_today';
    } else if (hasBonusToday) {
      totalDays = Math.max(1, rawDays);
      dayStatus = 'bonus_today';
    } else {
      totalDays = 0;
      dayStatus = rawDays > 0 ? 'broken' : 'idle';
    }
  } else if (hasBonusToday || rawDays > 1) {
    totalDays = rawDays;
    dayStatus = hasBonusToday ? 'bonus_today' : legacyDayKey === todayKey ? 'active_today' : 'pending_today';
  } else if (legacyDayKey) {
    if (legacyDayKey === todayKey) {
      totalDays = Math.max(1, rawDays);
      dayStatus = 'active_today';
    } else if (legacyDayKey === yesterdayKey) {
      totalDays = Math.max(1, rawDays);
      dayStatus = 'pending_today';
    }
  }

  const breakdown = decomposeStreakDays(totalDays);
  const bestTotalDays = Math.max(totalDays, rawDays, Number(record?.bestStreakDays) || 0);
  const bestBreakdown = decomposeStreakDays(bestTotalDays);

  return {
    totalDays,
    ...breakdown,
    compactLabel: formatStreakCompact(breakdown),
    longLabel: formatStreakLong(breakdown),
    bestTotalDays,
    bestCompactLabel: formatStreakCompact(bestBreakdown),
    bestLongLabel: formatStreakLong(bestBreakdown),
    checkedInToday: dayStatus === 'active_today',
    dayStatus,
    lastStreakDayKey: lastDayKey,
    todayKey,
  };
}

/**
 * Updates consecutive daily streak when a member sends a chat message.
 * Increments by +1 on the first chat per Asia/Jakarta day; resets to 1 if a full day was missed.
 */
export function computeNextChatStreak(existing = {}, nowDate = new Date()) {
  const safeDate = nowDate instanceof Date && !Number.isNaN(nowDate.getTime()) ? nowDate : new Date();
  const todayKey = getJakartaDayKey(safeDate);
  const yesterdayKey = shiftDayKey(todayKey, -1);

  const legacyDayKey = resolveLegacyLastDayKey(existing);
  const effectivePrevDayKey = String(existing.lastStreakDayKey || legacyDayKey || '').trim();
  const hasBonusToday = String(existing.lastStreakBonusDayKey || '').trim() === todayKey;

  let nextTotalDays;
  let incrementedDay = false;
  if (existing.lastStreakDayKey === todayKey) {
    nextTotalDays = Math.max(1, Number(existing.streakDays) || 1);
  } else if (effectivePrevDayKey === yesterdayKey) {
    nextTotalDays = Math.max(0, Number(existing.streakDays) || 0) + 1;
    incrementedDay = true;
  } else if (!existing.lastStreakDayKey && legacyDayKey === todayKey) {
    nextTotalDays = Math.max(1, Number(existing.streakDays) || 1);
  } else if (hasBonusToday) {
    nextTotalDays = Math.max(1, Number(existing.streakDays) || 0) + 1;
    incrementedDay = true;
  } else {
    nextTotalDays = 1;
    incrementedDay = true;
  }

  const breakdown = decomposeStreakDays(nextTotalDays);
  const bestStreakDays = Math.max(
    Number(existing.bestStreakDays) || 0,
    Number(existing.streakDays) || 0,
    nextTotalDays
  );

  return {
    patch: {
      streakDays: nextTotalDays,
      streakWeeks: breakdown.weeks,
      streakMonths: breakdown.months,
      streakYears: breakdown.years,
      bestStreakDays,
      lastStreakDayKey: todayKey,
      lastChatAt: safeDate.toISOString(),
    },
    incrementedDay,
    streakDays: nextTotalDays,
    breakdown,
    compactLabel: formatStreakCompact(breakdown),
    longLabel: formatStreakLong(breakdown),
  };
}
