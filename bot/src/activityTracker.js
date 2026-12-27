import { db, FieldValue } from './db.js';
import { isChannelAllowedForActivity, resolveChannelWithParent } from './botConfigStore.js';

const MAX_FEED_ITEMS = 8;
const MAX_MEMBER_FLOW_ITEMS = 15;
const FLUSH_DELAY_MS = 2000;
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
  };
}

export function getDayKey(date = new Date()) {
  const { year, month, day } = getJakartaParts(date);
  return `${year}-${month}-${day}`;
}

export function getHourKey(date = new Date()) {
  return getJakartaParts(date).hour;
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

const pending = {
  daily: new Map(),
  hourly: new Map(),
  weekly: new Map(),
  channels: new Map(),
};

const pulseBuffer = [];
const memberFlowBuffer = [];
let buffersHydrated = false;
const recentActiveMembers = new Map();
const ACTIVE_WINDOW_MS = 15 * 60 * 1000;
let flushTimer = null;
let lastPruneAt = 0;

export function markDiscordMemberActive(userId) {
  const uid = String(userId || '').trim();
  if (!uid) return;
  recentActiveMembers.set(uid, Date.now());
}

export function getRecentlyActiveMemberIds(windowMs = ACTIVE_WINDOW_MS) {
  const cutoff = Date.now() - windowMs;
  const active = new Set();
  for (const [uid, ts] of recentActiveMembers.entries()) {
    if (ts >= cutoff) {
      active.add(uid);
    } else {
      recentActiveMembers.delete(uid);
    }
  }
  return active;
}

function addCounter(bucketMap, key, field, amount) {
  if (!amount) return;
  let rec = bucketMap.get(key);
  if (!rec) {
    rec = {};
    bucketMap.set(key, rec);
  }
  rec[field] = (rec[field] || 0) + amount;
}

/**
 * Queues a realtime pulse entry kept in the bounded `liveFeed` array.
 */
export function pushActivityPulse(entry) {
  if (!entry?.actor) return;
  pulseBuffer.unshift({
    id: `pulse-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    type: entry.type || 'chat',
    actor: entry.actor,
    tier: entry.tier || 'Mortal',
    detail: entry.detail || '',
    metric: entry.metric || '',
    timestamp: new Date().toISOString(),
  });
  if (pulseBuffer.length > MAX_FEED_ITEMS) {
    pulseBuffer.length = MAX_FEED_ITEMS;
  }
}

function pushMemberFlowEvent(entry) {
  if (!entry?.discordId && !entry?.username) return;
  memberFlowBuffer.unshift({
    id: `mflow-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    type: entry.type === 'leave' ? 'leave' : 'join',
    discordId: String(entry.discordId || ''),
    username: String(entry.username || 'member'),
    displayName: String(entry.displayName || entry.username || 'Member'),
    avatar: String(entry.avatar || ''),
    isBot: Boolean(entry.isBot),
    memberCountAfter: Number(entry.memberCountAfter) || 0,
    timestamp: new Date().toISOString(),
  });
  if (memberFlowBuffer.length > MAX_MEMBER_FLOW_ITEMS) {
    memberFlowBuffer.length = MAX_MEMBER_FLOW_ITEMS;
  }
}

async function ensureFeedBuffersHydrated() {
  if (buffersHydrated) return;
  buffersHydrated = true;
  try {
    const snap = await db.collection('system').doc('activityStats').get();
    if (!snap.exists) return;
    const data = snap.data() || {};
    if (Array.isArray(data.liveFeed) && data.liveFeed.length > 0) {
      const seenPulse = new Set(pulseBuffer.map((p) => p.id));
      for (const item of data.liveFeed) {
        if (pulseBuffer.length >= MAX_FEED_ITEMS) break;
        if (item?.id && !seenPulse.has(item.id)) {
          seenPulse.add(item.id);
          pulseBuffer.push(item);
        }
      }
    }
    if (Array.isArray(data.memberFlowFeed) && data.memberFlowFeed.length > 0) {
      const seenFlow = new Set(memberFlowBuffer.map((m) => m.id));
      for (const item of data.memberFlowFeed) {
        if (memberFlowBuffer.length >= MAX_MEMBER_FLOW_ITEMS) break;
        if (item?.id && !seenFlow.has(item.id)) {
          seenFlow.add(item.id);
          memberFlowBuffer.push(item);
        }
      }
    }
  } catch {
    // Non-blocking hydration fallback
  }
}

/**
 * Flushes batched realtime chat, voice, join/leave, boost, and command increments
 * into MongoDB `system/activityStats` using atomic FieldValue increments.
 */
export async function flushActivityStats() {
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }

  if (
    pending.daily.size === 0 &&
    pending.hourly.size === 0 &&
    pending.weekly.size === 0 &&
    pending.channels.size === 0
  ) {
    return;
  }

  await ensureFeedBuffersHydrated();

  const dailySnap = new Map(pending.daily);
  const hourlySnap = new Map(pending.hourly);
  const weeklySnap = new Map(pending.weekly);
  const channelsSnap = new Map(pending.channels);

  pending.daily.clear();
  pending.hourly.clear();
  pending.weekly.clear();
  pending.channels.clear();

  const dailyPayload = {};
  for (const [dayKey, counters] of dailySnap.entries()) {
    dailyPayload[dayKey] = { date: dayKey };
    for (const [field, val] of Object.entries(counters)) {
      dailyPayload[dayKey][field] = FieldValue.increment(val);
    }
  }

  const hourlyByDatePayload = {};
  for (const [composite, counters] of hourlySnap.entries()) {
    const [dayKey, hourKey] = composite.split('|');
    if (!hourlyByDatePayload[dayKey]) hourlyByDatePayload[dayKey] = {};
    hourlyByDatePayload[dayKey][hourKey] = {};
    for (const [field, val] of Object.entries(counters)) {
      hourlyByDatePayload[dayKey][hourKey][field] = FieldValue.increment(val);
    }
  }

  const weeklyPayload = {};
  for (const [weekKey, counters] of weeklySnap.entries()) {
    weeklyPayload[weekKey] = { weekKey, label: weekKey.split('-')[1] || weekKey };
    for (const [field, val] of Object.entries(counters)) {
      weeklyPayload[weekKey][field] = FieldValue.increment(val);
    }
  }

  const channelsPayload = {};
  for (const [channelId, info] of channelsSnap.entries()) {
    channelsPayload[channelId] = {
      id: channelId,
      name: info.name,
      type: info.type,
      byDay: { [info.dayKey]: FieldValue.increment(info.delta) },
      byWeek: { [info.weekKey]: FieldValue.increment(info.delta) },
    };
  }

  const payload = {
    daily: dailyPayload,
    hourlyByDate: hourlyByDatePayload,
    weekly: weeklyPayload,
    channels: channelsPayload,
    updatedAt: new Date().toISOString(),
    _serverSyncedAt: FieldValue.serverTimestamp(),
  };

  if (pulseBuffer.length > 0) {
    payload.liveFeed = pulseBuffer.slice(0, MAX_FEED_ITEMS);
  }
  if (memberFlowBuffer.length > 0) {
    payload.memberFlowFeed = memberFlowBuffer.slice(0, MAX_MEMBER_FLOW_ITEMS);
  }

  try {
    await db.collection('system').doc('activityStats').set(payload, { merge: true });
  } catch (err) {
    console.error('[ActivityTracker] Flush error:', err.message);
  }
}

function scheduleFlush() {
  if (!flushTimer) {
    flushTimer = setTimeout(() => {
      flushActivityStats().catch(() => {});
    }, FLUSH_DELAY_MS);
  }
}

/**
 * Records realtime chat message activity into hourly, daily, weekly, and channel buckets.
 */
export function trackChatActivity({ channelId, channelName, actor, tier, xpGain = 0 }) {
  const now = new Date();
  const dayKey = getDayKey(now);
  const hourKey = getHourKey(now);
  const weekKey = getIsoWeekKey(now);

  addCounter(pending.daily, dayKey, 'chatMessages', 1);
  addCounter(pending.daily, dayKey, 'xpEarned', xpGain);
  addCounter(pending.hourly, `${dayKey}|${hourKey}`, 'chatMessages', 1);
  addCounter(pending.hourly, `${dayKey}|${hourKey}`, 'xpEarned', xpGain);
  addCounter(pending.weekly, weekKey, 'chatMessages', 1);
  addCounter(pending.weekly, weekKey, 'xpEarned', xpGain);

  if (channelId) {
    const prev = pending.channels.get(channelId);
    pending.channels.set(channelId, {
      name: channelName ? `#${channelName.replace(/^#/, '')}` : '#general',
      type: 'text',
      dayKey,
      weekKey,
      delta: (prev?.delta || 0) + 1,
    });
  }

  pushActivityPulse({
    type: 'chat',
    actor: actor || 'Citizen',
    tier: tier || 'Mortal',
    detail: `${channelName ? `#${channelName.replace(/^#/, '')}` : '#chat'} mengirim pesan`,
    metric: xpGain > 0 ? `+${xpGain} XP` : 'Chat',
  });

  scheduleFlush();
}

/**
 * Records completed or checkpointed voice minutes into hourly, daily, weekly, and voice room buckets.
 */
export function trackVoiceActivity({ channelId, channelName, actor, tier, minutes = 1, xpGain = 0 }) {
  const mins = Math.max(1, Number(minutes) || 1);
  const now = new Date();
  const dayKey = getDayKey(now);
  const hourKey = getHourKey(now);
  const weekKey = getIsoWeekKey(now);

  addCounter(pending.daily, dayKey, 'voiceMinutes', mins);
  addCounter(pending.daily, dayKey, 'xpEarned', xpGain);
  addCounter(pending.hourly, `${dayKey}|${hourKey}`, 'voiceMinutes', mins);
  addCounter(pending.hourly, `${dayKey}|${hourKey}`, 'xpEarned', xpGain);
  addCounter(pending.weekly, weekKey, 'voiceMinutes', mins);
  addCounter(pending.weekly, weekKey, 'xpEarned', xpGain);

  if (channelId) {
    const prev = pending.channels.get(channelId);
    pending.channels.set(channelId, {
      name: channelName || 'Voice Sanctuary',
      type: 'voice',
      dayKey,
      weekKey,
      delta: (prev?.delta || 0) + mins,
    });
  }

  pushActivityPulse({
    type: 'voice',
    actor: actor || 'Citizen',
    tier: tier || 'Mortal',
    detail: `${channelName || 'Voice Room'} aktif ${mins} menit`,
    metric: xpGain > 0 ? `+${xpGain} XP` : `${mins}m`,
  });

  scheduleFlush();
}

/**
 * Records community lifecycle events (`joins`, `leaves`, `boosts`, `commandsRun`) cleanly.
 */
export function trackLifecycleMetric({
  field,
  actor,
  tier,
  detail,
  metric,
  type = 'command',
  xpGain = 0,
  memberFlow = null,
  immediate = false,
}) {
  const now = new Date();
  const dayKey = getDayKey(now);
  const hourKey = getHourKey(now);
  const weekKey = getIsoWeekKey(now);

  if (field) {
    addCounter(pending.daily, dayKey, field, 1);
    addCounter(pending.weekly, weekKey, field, 1);
    if (field === 'joins' || field === 'leaves') {
      addCounter(pending.hourly, `${dayKey}|${hourKey}`, field, 1);
    }
  }
  if (xpGain > 0) {
    addCounter(pending.daily, dayKey, 'xpEarned', xpGain);
    addCounter(pending.hourly, `${dayKey}|${hourKey}`, 'xpEarned', xpGain);
    addCounter(pending.weekly, weekKey, 'xpEarned', xpGain);
  }

  if (memberFlow) {
    pushMemberFlowEvent(memberFlow);
  }

  if (actor) {
    pushActivityPulse({ type, actor, tier, detail, metric });
  }

  if (immediate) {
    flushActivityStats().catch(() => {});
  } else {
    scheduleFlush();
  }
}

let voiceCacheInitialized = false;
let lastVoiceSnapshotSig = '';
let cachedPeakVoice = { dayKey: '', peakToday: 0 };
let knownLiveVoiceChannelIds = new Set();

/**
 * Updates live concurrent voice occupancy per channel & prunes stale daily/hourly keys occasionally.
 */
export async function syncLiveVoiceSnapshot(guild) {
  if (!guild) return;
  try {
    const now = new Date();
    const dayKey = getDayKey(now);
    const roomCounts = new Map();
    let totalVoice = 0;

    for (const vs of guild.voiceStates.cache.values()) {
      if (!vs.channelId) continue;
      const member = vs.member || (await guild.members.fetch(vs.id).catch(() => null));
      if (!member || member.user?.bot) continue;
      const vc = await resolveChannelWithParent(guild, vs.channel, vs.channelId);
      if (!isChannelAllowedForActivity(vc, 'voice')) continue;
      totalVoice += 1;
      const cur = roomCounts.get(vs.channelId) || {
        id: vs.channelId,
        name: vc?.name || 'Voice Room',
        type: 'voice',
        count: 0,
      };
      cur.count += 1;
      roomCounts.set(vs.channelId, cur);
    }

    const roomEntries = [...roomCounts.entries()].sort((a, b) => a[0].localeCompare(b[0]));
    const nextSig = `${dayKey}|${totalVoice}|${roomEntries.map(([id, r]) => `${id}:${r.name}:${r.count}`).join(',')}`;
    if (voiceCacheInitialized && nextSig === lastVoiceSnapshotSig) {
      return;
    }

    const docRef = db.collection('system').doc('activityStats');
    let existingHourly = null;

    if (!voiceCacheInitialized) {
      const snap = await docRef.get();
      const existing = snap.exists ? snap.data() : {};
      cachedPeakVoice = {
        dayKey,
        peakToday: existing.liveVoiceRooms?.peakDayKey === dayKey ? existing.liveVoiceRooms?.peakToday || 0 : 0,
      };
      knownLiveVoiceChannelIds = new Set(
        Object.entries(existing.channels || {})
          .filter(([, chData]) => chData?.type === 'voice' && (chData?.liveActive || 0) > 0)
          .map(([chId]) => chId)
      );
      existingHourly = existing.hourlyByDate || null;
      voiceCacheInitialized = true;
    }

    const prevPeak = cachedPeakVoice.dayKey === dayKey ? cachedPeakVoice.peakToday : 0;
    const peakToday = Math.max(prevPeak, totalVoice);
    cachedPeakVoice = { dayKey, peakToday };

    const nextChannels = {};
    for (const chId of knownLiveVoiceChannelIds) {
      if (!roomCounts.has(chId)) {
        nextChannels[chId] = { liveActive: 0 };
      }
    }
    const nextActiveSet = new Set();
    for (const [chId, room] of roomEntries) {
      nextActiveSet.add(chId);
      nextChannels[chId] = {
        id: chId,
        name: room.name,
        type: 'voice',
        liveActive: room.count,
      };
    }
    knownLiveVoiceChannelIds = nextActiveSet;

    const updateDoc = {
      liveVoiceRooms: {
        totalActive: totalVoice,
        peakToday,
        peakDayKey: dayKey,
      },
      ...(Object.keys(nextChannels).length > 0 ? { channels: nextChannels } : {}),
      updatedAt: new Date().toISOString(),
      _serverSyncedAt: FieldValue.serverTimestamp(),
    };

    // Prune older hourlyByDate keys (> 3 days) once every 10 minutes to keep document compact
    if (Date.now() - lastPruneAt > 600_000) {
      lastPruneAt = Date.now();
      let hourlyMap = existingHourly;
      if (!hourlyMap) {
        const snap = await docRef.get();
        hourlyMap = snap.exists ? snap.data()?.hourlyByDate || null : null;
      }
      if (hourlyMap) {
        const sortedDates = Object.keys(hourlyMap).sort();
        if (sortedDates.length > 3) {
          updateDoc.hourlyByDate = {};
          for (const oldDate of sortedDates.slice(0, sortedDates.length - 3)) {
            updateDoc.hourlyByDate[oldDate] = FieldValue.delete();
          }
        }
      }
    }

    await docRef.set(updateDoc, { merge: true });
    lastVoiceSnapshotSig = nextSig;
  } catch (err) {
    console.error('[ActivityTracker] Voice snapshot error:', err.message);
  }
}
