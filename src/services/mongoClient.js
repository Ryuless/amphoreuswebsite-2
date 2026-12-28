const DB_API_ENDPOINT = '/api/db';
const DB_WRITE_TIMEOUT_MS = 14000;
const CHAT_POLL_MS = 2500;
const LIVE_POLL_MS = 4000;
const COMMUNITY_POLL_MS = 12000;
const BOT_CONFIG_POLL_MS = 30000;
const BOT_CONFIG_FAST_POLL_MS = 4000;
const STATIC_POLL_MS = 60000;
const MIN_SCHEDULER_TICK_MS = 1000;

let fastBotConfigPolling = false;

function getSubscriptionIntervalMs(querySpec) {
  const col = String(querySpec?.collection || '');
  if (col === 'chatMessages' || col === 'chatThreads') {
    return CHAT_POLL_MS;
  }
  if (col === 'system' && querySpec?.docId === 'botConfig') {
    return fastBotConfigPolling ? BOT_CONFIG_FAST_POLL_MS : BOT_CONFIG_POLL_MS;
  }
  if (
    col === 'friendships' ||
    (col === 'system' && (querySpec?.docId === 'botStatus' || querySpec?.docId === 'activityStats'))
  ) {
    return LIVE_POLL_MS;
  }
  if (col === 'leaderboard' || col === 'adventurers') {
    return COMMUNITY_POLL_MS;
  }
  return STATIC_POLL_MS;
}

export function setFastBotConfigPolling(enabled) {
  const next = Boolean(enabled);
  if (fastBotConfigPolling === next) return;
  fastBotConfigPolling = next;
  for (const sub of activeSubscriptions.values()) {
    if (sub.query?.collection === 'system' && sub.query?.docId === 'botConfig') {
      sub.intervalMs = next ? BOT_CONFIG_FAST_POLL_MS : BOT_CONFIG_POLL_MS;
      if (next) sub.dirty = true;
    }
  }
  if (next && activeSubscriptions.size > 0 && isDatabaseConfigured()) {
    runBatchSync();
  } else {
    scheduleNextPoll();
  }
}

export function isDatabaseConfigured() {
  return import.meta.env.VITE_DB_MODE !== 'preview';
}

export function formatDatabaseError(err, fallback = 'Gagal menulis data ke MongoDB.') {
  const code = String(err?.code || '').toUpperCase();
  const rawMsg = String(err?.message || '');
  if (code === 'MONGODB_NOT_CONFIGURED') {
    return 'MONGODB_URI belum disetel pada Environment Variables Vercel (Production) atau file .env, lalu lakukan Redeploy.';
  }
  if (code === 'WRITE_TIMEOUT') {
    return 'Server MongoDB tidak merespons konfirmasi dalam 14 detik. Periksa koneksi jaringan atau Atlas IP Access List (0.0.0.0/0).';
  }
  if (rawMsg.includes('ERR_SSL_TLSV1_ALERT') || rawMsg.includes('Server selection timed out')) {
    return 'Koneksi ke MongoDB Atlas ditolak atau timeout. Pastikan IP Access List di MongoDB Atlas mengizinkan akses (0.0.0.0/0).';
  }
  return rawMsg || fallback;
}

function isPlainObject(value) {
  if (!value || typeof value !== 'object') return false;
  if (value.__mongoOp) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export function stripUndefinedDeep(value) {
  if (Array.isArray(value)) {
    return value.filter((item) => item !== undefined).map((item) => stripUndefinedDeep(item));
  }
  if (isPlainObject(value)) {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out;
  }
  return value;
}

export function getServerTimestampSentinel() {
  return { __mongoOp: 'serverTimestamp' };
}

export function getUnsetFieldSentinel() {
  return { __mongoOp: 'unset' };
}

const clientTelemetry = {
  httpRequests: 0,
  sessionReads: 0,
  sessionWrites: 0,
  sessionErrors: 0,
  lastRttMs: 0,
  rttSum: 0,
  rttCount: 0,
  lastSyncAt: null,
  recentClientOps: [],
};

export function getClientDbStats() {
  const avgRttMs = clientTelemetry.rttCount > 0 ? Math.round(clientTelemetry.rttSum / clientTelemetry.rttCount) : 0;
  return {
    httpRequests: clientTelemetry.httpRequests,
    sessionReads: clientTelemetry.sessionReads,
    sessionWrites: clientTelemetry.sessionWrites,
    sessionErrors: clientTelemetry.sessionErrors,
    lastRttMs: clientTelemetry.lastRttMs,
    avgRttMs,
    lastSyncAt: clientTelemetry.lastSyncAt,
    recentClientOps: [...clientTelemetry.recentClientOps],
  };
}

function recordClientApiTelemetry(payload, opName, rttMs, isError = false, responseJson = null) {
  const safeRtt = Math.max(1, Math.round(rttMs));
  clientTelemetry.httpRequests += 1;
  clientTelemetry.lastRttMs = safeRtt;
  clientTelemetry.rttSum += safeRtt;
  clientTelemetry.rttCount += 1;
  clientTelemetry.lastSyncAt = new Date().toISOString();

  const action = payload?.action || opName;
  let readQty = 0;
  let writeQty = 0;
  if (isError) {
    clientTelemetry.sessionErrors += 1;
  } else if (action === 'batchSync') {
    const rawCount = Array.isArray(payload?.queries) ? payload.queries.length : 1;
    const cacheHits = Number(responseJson?.cacheHits || 0);
    readQty = Math.max(0, rawCount - cacheHits);
    clientTelemetry.sessionReads += readQty;
  } else if (action === 'getDoc') {
    readQty = 1;
    clientTelemetry.sessionReads += 1;
  } else if (['createDoc', 'setDoc', 'updateDoc', 'deleteDoc', 'queueBotOutbox'].includes(action)) {
    writeQty = 1;
    clientTelemetry.sessionWrites += 1;
  }

  if (writeQty > 0 || isError || clientTelemetry.recentClientOps.length < 4) {
    clientTelemetry.recentClientOps.unshift({
      action,
      collection: payload?.collection || (action === 'queueBotOutbox' ? 'botOutbox' : action === 'batchSync' ? 'multi' : 'system'),
      reads: readQty,
      writes: writeQty,
      rttMs: safeRtt,
      isError,
      at: clientTelemetry.lastSyncAt,
    });
    if (clientTelemetry.recentClientOps.length > 15) {
      clientTelemetry.recentClientOps.length = 15;
    }
  }
}

async function callDbApi(payload, opName = 'db') {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = setTimeout(() => controller?.abort(), DB_WRITE_TIMEOUT_MS);
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();

  try {
    const res = await fetch(DB_API_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller?.signal,
    });
    const rttMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
    const json = await res.json().catch(() => ({}));
    if (!res.ok || json.ok === false) {
      recordClientApiTelemetry(payload, opName, rttMs, true);
      const apiErr = new Error(json.error || `HTTP ${res.status} (${opName})`);
      apiErr.code = json.code || `HTTP_${res.status}`;
      throw apiErr;
    }
    recordClientApiTelemetry(payload, opName, rttMs, false, json);
    return json;
  } catch (err) {
    const rttMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
    if (err?.name === 'AbortError') {
      recordClientApiTelemetry(payload, opName, rttMs, true);
      const timeoutErr = new Error(
        `${opName} melewati batas waktu tunggu MongoDB (${Math.round(DB_WRITE_TIMEOUT_MS / 1000)}s).`,
        { cause: err }
      );
      timeoutErr.code = 'WRITE_TIMEOUT';
      throw new Error(formatDatabaseError(timeoutErr), { cause: err });
    }
    const friendly = new Error(formatDatabaseError(err), { cause: err });
    friendly.code = err?.code || 'MONGODB_FAILED';
    throw friendly;
  } finally {
    clearTimeout(timer);
  }
}

// Centralized batched polling manager so all active subscriptions share 1 HTTP request per tick
const activeSubscriptions = new Map();
let nextSubId = 1;
let microFlushScheduled = false;
let pollTimeoutId = null;
let syncInFlight = false;
let pendingImmediateResync = false;
let visibilityBound = false;

function ensureVisibilityHook() {
  if (visibilityBound || typeof document === 'undefined') return;
  visibilityBound = true;
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && activeSubscriptions.size > 0) {
      const now = Date.now();
      for (const sub of activeSubscriptions.values()) {
        const col = sub.query?.collection;
        const docId = sub.query?.docId;
        const isHotChat = col === 'chatMessages' || col === 'chatThreads';
        const isHotStats = col === 'system' && (docId === 'activityStats' || docId === 'botStatus');
        if ((isHotChat || isHotStats) && now - sub.lastFetchedAt >= CHAT_POLL_MS) {
          sub.dirty = true;
        }
      }
      runBatchSync();
    }
  });
}

function getNextPollDelayMs(now = Date.now()) {
  let minDelay = STATIC_POLL_MS;
  for (const sub of activeSubscriptions.values()) {
    if (sub.dirty || sub.lastFetchedAt === 0) {
      return MIN_SCHEDULER_TICK_MS;
    }
    const elapsed = Math.max(0, now - sub.lastFetchedAt);
    const remaining = Math.max(MIN_SCHEDULER_TICK_MS, sub.intervalMs - elapsed);
    if (remaining < minDelay) {
      minDelay = remaining;
    }
  }
  return minDelay;
}

function scheduleNextPoll() {
  if (pollTimeoutId) {
    clearTimeout(pollTimeoutId);
    pollTimeoutId = null;
  }
  if (activeSubscriptions.size === 0 || !isDatabaseConfigured()) return;
  pollTimeoutId = setTimeout(() => {
    pollTimeoutId = null;
    if (typeof document !== 'undefined' && document.hidden) {
      scheduleNextPoll();
      return;
    }
    runBatchSync();
  }, getNextPollDelayMs());
}

async function runBatchSync() {
  if (activeSubscriptions.size === 0 || !isDatabaseConfigured()) return;
  if (syncInFlight) {
    pendingImmediateResync = true;
    return;
  }
  if (typeof document !== 'undefined' && document.hidden) {
    scheduleNextPoll();
    return;
  }

  const now = Date.now();
  const dueEntries = [];
  for (const sub of activeSubscriptions.values()) {
    if (sub.dirty || sub.lastFetchedAt === 0 || now - sub.lastFetchedAt >= sub.intervalMs) {
      dueEntries.push(sub);
    }
  }

  if (dueEntries.length === 0) {
    scheduleNextPoll();
    return;
  }

  syncInFlight = true;

  try {
    const queries = dueEntries.map((sub) => ({
      key: sub.key,
      ...sub.query,
    }));

    const json = await callDbApi({ action: 'batchSync', queries }, 'batchSync');
    const results = json.results || {};
    const fetchedAt = Date.now();

    for (const sub of dueEntries) {
      if (!activeSubscriptions.has(sub.key)) continue;
      const entryRes = results[sub.key];
      if (!entryRes) continue;
      sub.lastFetchedAt = fetchedAt;
      sub.dirty = false;
      if (!entryRes.ok) {
        if (sub.onError) sub.onError(new Error(entryRes.error || 'MongoDB sync error'));
        continue;
      }
      if (sub.query.type === 'doc' && !entryRes.data) {
        continue;
      }
      const nextSig = JSON.stringify(entryRes.data);
      if (nextSig !== sub.lastSig) {
        sub.lastSig = nextSig;
        sub.onData(entryRes.data);
      }
    }
  } catch (err) {
    for (const sub of dueEntries) {
      if (sub.onError) sub.onError(err);
    }
  } finally {
    syncInFlight = false;
    if (pendingImmediateResync && activeSubscriptions.size > 0) {
      pendingImmediateResync = false;
      runBatchSync();
    } else {
      scheduleNextPoll();
    }
  }
}

function registerSubscription(querySpec, onData, onError) {
  if (!isDatabaseConfigured()) return () => {};
  ensureVisibilityHook();

  const key = `sub_${nextSubId++}`;
  activeSubscriptions.set(key, {
    key,
    query: querySpec,
    intervalMs: getSubscriptionIntervalMs(querySpec),
    lastFetchedAt: 0,
    dirty: true,
    onData,
    onError,
    lastSig: null,
  });

  if (!microFlushScheduled) {
    microFlushScheduled = true;
    queueMicrotask(() => {
      microFlushScheduled = false;
      runBatchSync();
    });
  }

  return () => {
    activeSubscriptions.delete(key);
    if (activeSubscriptions.size === 0 && pollTimeoutId) {
      clearTimeout(pollTimeoutId);
      pollTimeoutId = null;
    }
  };
}

export function triggerImmediateSync(targetCollection = '') {
  if (activeSubscriptions.size === 0 || !isDatabaseConfigured()) return;
  if (targetCollection) {
    for (const sub of activeSubscriptions.values()) {
      const col = sub.query?.collection;
      if (
        col === targetCollection ||
        (targetCollection === 'chatMessages' && col === 'chatThreads')
      ) {
        sub.dirty = true;
      }
    }
  } else {
    for (const sub of activeSubscriptions.values()) {
      sub.dirty = true;
    }
  }
  runBatchSync();
}

export function subscribeCollection(collectionName, sortField, sortDir, onData, onError) {
  return registerSubscription(
    { type: 'collection', collection: collectionName, sortField: sortField || '', sortDir: sortDir || 'desc' },
    onData,
    onError
  );
}

export function subscribeWhereCollection(collectionName, field, op, value, onData, onError) {
  if (!field || value === undefined || value === null || value === '') {
    return () => {};
  }
  return registerSubscription(
    { type: 'where', collection: collectionName, field, op: op || '==', value },
    onData,
    onError
  );
}

export function subscribeDoc(collectionName, docId, onData, onError) {
  if (!docId) return () => {};
  return registerSubscription(
    { type: 'doc', collection: collectionName, docId },
    onData,
    onError
  );
}

export async function dbGetDoc(collectionName, docId) {
  if (!isDatabaseConfigured()) return null;
  const json = await callDbApi({ action: 'getDoc', collection: collectionName, docId }, `get:${collectionName}/${docId}`);
  return json.data || null;
}

export async function dbCreateDoc(collectionName, data) {
  if (!isDatabaseConfigured()) return null;
  const cleanData = stripUndefinedDeep(data || {});
  const json = await callDbApi(
    { action: 'createDoc', collection: collectionName, data: cleanData },
    `create:${collectionName}`
  );
  triggerImmediateSync(collectionName);
  return json.id;
}

export async function dbSetDoc(collectionName, docId, data) {
  if (!isDatabaseConfigured()) return;
  const cleanData = stripUndefinedDeep(data || {});
  await callDbApi(
    { action: 'setDoc', collection: collectionName, docId, data: cleanData },
    `set:${collectionName}/${docId}`
  );
  triggerImmediateSync(collectionName);
}

export async function dbUpdateDoc(collectionName, docId, patch) {
  if (!isDatabaseConfigured()) return;
  const cleanPatch = stripUndefinedDeep(patch || {});
  await callDbApi(
    { action: 'updateDoc', collection: collectionName, docId, patch: cleanPatch },
    `update:${collectionName}/${docId}`
  );
  triggerImmediateSync(collectionName);
}

export async function dbDeleteDoc(collectionName, docId) {
  if (!isDatabaseConfigured()) return;
  await callDbApi(
    { action: 'deleteDoc', collection: collectionName, docId },
    `delete:${collectionName}/${docId}`
  );
  triggerImmediateSync(collectionName);
}

export async function queueBotOutbox(type, payload) {
  if (!isDatabaseConfigured()) return null;
  const cleanPayload = stripUndefinedDeep(payload || {});
  const json = await callDbApi(
    { action: 'queueBotOutbox', type, payload: cleanPayload },
    `outbox:${type}`
  );
  triggerImmediateSync('system');
  return json.id;
}

export async function fetchDbSnapshot() {
  if (!isDatabaseConfigured()) return null;
  return callDbApi({ action: 'dbSnapshot' }, 'dbSnapshot');
}

export async function resetDbTelemetry() {
  if (!isDatabaseConfigured()) return null;
  const json = await callDbApi({ action: 'resetDbMetrics' }, 'resetDbMetrics');
  clientTelemetry.sessionReads = 0;
  clientTelemetry.sessionWrites = 0;
  clientTelemetry.sessionErrors = 0;
  clientTelemetry.recentClientOps = [];
  triggerImmediateSync('system');
  return json;
}
