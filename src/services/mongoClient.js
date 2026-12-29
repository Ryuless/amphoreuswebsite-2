import { recordFrontendError, registerRemoteResolvedHook, resolveFrontendErrors } from './errorMonitor';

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
    (col === 'system' &&
      (querySpec?.docId === 'botStatus' ||
        querySpec?.docId === 'activityStats' ||
        querySpec?.docId === 'errorLogs'))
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

export function formatDatabaseError(err, fallback = 'Gagal menyimpan data ke server.') {
  const code = String(err?.code || '').toUpperCase();
  const rawMsg = String(err?.message || '');
  if (code === 'MONGODB_NOT_CONFIGURED') {
    return 'Konfigurasi database server belum terpasang di environment produksi.';
  }
  if (code === 'WRITE_TIMEOUT') {
    return 'Server tidak merespons dalam 14 detik. Periksa koneksi jaringan Anda lalu coba lagi.';
  }
  if (rawMsg.includes('ERR_SSL_TLSV1_ALERT') || rawMsg.includes('Server selection timed out')) {
    return 'Koneksi ke database server terputus atau timeout. Silakan coba beberapa saat lagi.';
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
      const code = json.code || `HTTP_${res.status}`;
      const apiMsg = json.error || `HTTP ${res.status} (${opName})`;
      recordFrontendError({
        source: 'frontend',
        severity: code === 'MONGODB_NOT_CONFIGURED' ? 'warn' : 'error',
        module: 'MongoClient',
        code,
        message: apiMsg,
        route: opName,
        syncToServer: false,
      });
      const apiErr = new Error(apiMsg);
      apiErr.code = code;
      throw apiErr;
    }
    recordClientApiTelemetry(payload, opName, rttMs, false, json);
    resolveFrontendErrors(
      [
        { source: 'frontend', module: 'MongoClient', route: opName },
        { source: 'frontend', module: 'NetworkAPI', route: opName },
        {
          source: 'frontend',
          module: 'MongoClient',
          codes: ['MONGODB_NOT_CONFIGURED', 'WRITE_TIMEOUT', 'HTTP_500', 'HTTP_502', 'HTTP_503', 'HTTP_504'],
        },
        {
          source: 'frontend',
          module: 'NetworkAPI',
          codes: ['FETCH_FAILED', 'MONGODB_FAILED'],
        },
      ],
      { syncToServer: true }
    );
    return json;
  } catch (err) {
    const rttMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
    if (err?.name === 'AbortError') {
      recordClientApiTelemetry(payload, opName, rttMs, true);
      const timeoutErr = new Error(
        `${opName} melewati batas waktu tunggu server (${Math.round(DB_WRITE_TIMEOUT_MS / 1000)} dtk).`,
        { cause: err }
      );
      timeoutErr.code = 'WRITE_TIMEOUT';
      recordFrontendError({
        source: 'frontend',
        severity: 'error',
        module: 'MongoClient',
        code: 'WRITE_TIMEOUT',
        message: formatDatabaseError(timeoutErr),
        route: opName,
        syncToServer: false,
      });
      throw new Error(formatDatabaseError(timeoutErr), { cause: err });
    }
    if (!err?.code || (!String(err.code).startsWith('HTTP_') && err.code !== 'MONGODB_NOT_CONFIGURED' && err.code !== 'INVALID_COLLECTION')) {
      recordFrontendError({
        source: 'frontend',
        severity: 'error',
        module: 'NetworkAPI',
        code: err?.code || 'FETCH_FAILED',
        message: err?.message || `Network failure on ${opName}`,
        route: opName,
        syncToServer: false,
      });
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
        const isHotStats =
          col === 'system' &&
          (docId === 'activityStats' || docId === 'botStatus' || docId === 'errorLogs');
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
    if (sub.retryAfterMs > now) {
      minDelay = Math.min(minDelay, Math.max(MIN_SCHEDULER_TICK_MS, sub.retryAfterMs - now));
      continue;
    }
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

async function runBatchChunk(chunkSubs) {
  if (!Array.isArray(chunkSubs) || chunkSubs.length === 0) return;

  try {
    const queries = chunkSubs.map((sub) => ({
      key: sub.key,
      ...sub.query,
    }));

    const json = await callDbApi({ action: 'batchSync', queries }, 'batchSync');
    const results = json.results || {};
    const fetchedAt = Date.now();
    const resolvedBatchMatchers = [];

    for (const sub of chunkSubs) {
      if (!activeSubscriptions.has(sub.key)) continue;
      const entryRes = results[sub.key];
      if (!entryRes) {
        if (!sub.settledOnce) {
          sub.lastFetchedAt = 0;
          sub.dirty = true;
          sub.retryAfterMs = fetchedAt + 2000;
          sub.onSettled?.(false);
        }
        continue;
      }
      if (!entryRes.ok) {
        if (!sub.settledOnce) {
          sub.lastFetchedAt = 0;
          sub.dirty = true;
          sub.retryAfterMs = fetchedAt + 2000;
          sub.onSettled?.(false);
        } else {
          sub.lastFetchedAt = fetchedAt;
          sub.dirty = false;
        }
        sub.onError?.(new Error(entryRes.error || 'Gangguan sinkronisasi server'));
        continue;
      }

      sub.lastFetchedAt = fetchedAt;
      sub.retryAfterMs = 0;
      sub.dirty = false;
      sub.settledOnce = true;

      resolvedBatchMatchers.push({
        source: 'api',
        module: 'BatchSync',
        route: `${sub.query.collection}:${sub.query.type || 'query'}`,
      });

      if (sub.query.type === 'doc' && !entryRes.data) {
        sub.onSettled?.(true);
        continue;
      }

      const nextSig = JSON.stringify(entryRes.data);
      if (nextSig !== sub.lastSig) {
        sub.lastSig = nextSig;
        sub.onData(entryRes.data);
      }
      sub.onSettled?.(true);
    }

    if (resolvedBatchMatchers.length > 0) {
      resolveFrontendErrors(resolvedBatchMatchers, { syncToServer: false });
    }
  } catch (err) {
    const failedAt = Date.now();
    for (const sub of chunkSubs) {
      if (!activeSubscriptions.has(sub.key)) continue;
      if (!sub.settledOnce) {
        sub.lastFetchedAt = 0;
        sub.dirty = true;
        sub.retryAfterMs = failedAt + 2000;
        sub.onSettled?.(false);
      }
      sub.onError?.(err);
    }
  }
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
    if (sub.retryAfterMs > now) continue;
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
    // Partition initial unsettled subscriptions by bootstrapGroup so each server group
    // settles concurrently and reports authentic realtime (0/7 -> 6/7) hydration steps.
    const bootstrapByGroup = new Map();
    const regularChunk = [];

    for (const sub of dueEntries) {
      if (!sub.settledOnce && sub.bootstrapGroup) {
        const list = bootstrapByGroup.get(sub.bootstrapGroup) || [];
        list.push(sub);
        bootstrapByGroup.set(sub.bootstrapGroup, list);
      } else {
        regularChunk.push(sub);
      }
    }

    const tasks = [];
    for (const groupChunk of bootstrapByGroup.values()) {
      tasks.push(runBatchChunk(groupChunk));
    }
    if (regularChunk.length > 0) {
      tasks.push(runBatchChunk(regularChunk));
    }

    await Promise.all(tasks);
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

function registerSubscription(querySpec, onData, onError, options = {}) {
  if (!isDatabaseConfigured()) return () => {};
  ensureVisibilityHook();

  const key = `sub_${nextSubId++}`;
  activeSubscriptions.set(key, {
    key,
    query: querySpec,
    intervalMs: getSubscriptionIntervalMs(querySpec),
    lastFetchedAt: 0,
    retryAfterMs: 0,
    dirty: true,
    bootstrapGroup: options?.bootstrapGroup || null,
    onSettled: typeof options?.onSettled === 'function' ? options.onSettled : null,
    settledOnce: false,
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
        sub.retryAfterMs = 0;
      }
    }
  } else {
    for (const sub of activeSubscriptions.values()) {
      sub.dirty = true;
      sub.retryAfterMs = 0;
    }
  }
  runBatchSync();
}

export function subscribeCollection(collectionName, sortField, sortDir, onData, onError, options) {
  return registerSubscription(
    { type: 'collection', collection: collectionName, sortField: sortField || '', sortDir: sortDir || 'desc' },
    onData,
    onError,
    options
  );
}

export function subscribeWhereCollection(collectionName, field, op, value, onData, onError, options) {
  if (!field || value === undefined || value === null || value === '') {
    return () => {};
  }
  return registerSubscription(
    { type: 'where', collection: collectionName, field, op: op || '==', value },
    onData,
    onError,
    options
  );
}

export function subscribeDoc(collectionName, docId, onData, onError, options) {
  if (!docId) return () => {};
  return registerSubscription(
    { type: 'doc', collection: collectionName, docId },
    onData,
    onError,
    options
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

registerRemoteResolvedHook(() => triggerImmediateSync('system'));

export async function clearRemoteErrorLogs() {
  if (!isDatabaseConfigured()) return null;
  const json = await callDbApi({ action: 'clearErrorLogs' }, 'clearErrorLogs');
  triggerImmediateSync('system');
  return json;
}

registerRemoteResolvedHook(() => triggerImmediateSync('system'));
