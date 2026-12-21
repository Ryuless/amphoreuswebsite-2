const DB_API_ENDPOINT = '/api/db';
const DB_WRITE_TIMEOUT_MS = 9500;
const STANDARD_POLL_MS = 2500;
const FAST_CHAT_POLL_MS = 1100;

export function isDatabaseConfigured() {
  return import.meta.env.VITE_DB_MODE !== 'preview';
}

export function formatDatabaseError(err, fallback = 'Gagal menulis data ke MongoDB.') {
  const code = String(err?.code || '').toUpperCase();
  const rawMsg = String(err?.message || '');
  if (code === 'MONGODB_NOT_CONFIGURED') {
    return 'MONGODB_URI belum disetel pada environment Vercel atau file .env.';
  }
  if (code === 'WRITE_TIMEOUT') {
    return 'Server MongoDB tidak merespons konfirmasi simpan dalam 10 detik. Periksa koneksi jaringan atau Atlas Network Access.';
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

async function callDbApi(payload, opName = 'db') {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = setTimeout(() => controller?.abort(), DB_WRITE_TIMEOUT_MS);

  try {
    const res = await fetch(DB_API_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller?.signal,
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || json.ok === false) {
      const apiErr = new Error(json.error || `HTTP ${res.status} (${opName})`);
      apiErr.code = json.code || `HTTP_${res.status}`;
      throw apiErr;
    }
    return json;
  } catch (err) {
    if (err?.name === 'AbortError') {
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
      runBatchSync();
    }
  });
}

function getPollDelay() {
  for (const sub of activeSubscriptions.values()) {
    if (sub.query.collection === 'chatMessages' || sub.query.collection === 'chatThreads') {
      return FAST_CHAT_POLL_MS;
    }
  }
  return STANDARD_POLL_MS;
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
  }, getPollDelay());
}

async function runBatchSync() {
  if (activeSubscriptions.size === 0 || !isDatabaseConfigured()) return;
  if (syncInFlight) {
    pendingImmediateResync = true;
    return;
  }
  syncInFlight = true;

  try {
    const entries = Array.from(activeSubscriptions.values());
    const queries = entries.map((sub) => ({
      key: sub.key,
      ...sub.query,
    }));

    const json = await callDbApi({ action: 'batchSync', queries }, 'batchSync');
    const results = json.results || {};

    for (const sub of entries) {
      if (!activeSubscriptions.has(sub.key)) continue;
      const entryRes = results[sub.key];
      if (!entryRes) continue;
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
    for (const sub of activeSubscriptions.values()) {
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

export function triggerImmediateSync() {
  if (activeSubscriptions.size > 0 && isDatabaseConfigured()) {
    runBatchSync();
  }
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
  triggerImmediateSync();
  return json.id;
}

export async function dbSetDoc(collectionName, docId, data) {
  if (!isDatabaseConfigured()) return;
  const cleanData = stripUndefinedDeep(data || {});
  await callDbApi(
    { action: 'setDoc', collection: collectionName, docId, data: cleanData },
    `set:${collectionName}/${docId}`
  );
  triggerImmediateSync();
}

export async function dbUpdateDoc(collectionName, docId, patch) {
  if (!isDatabaseConfigured()) return;
  const cleanPatch = stripUndefinedDeep(patch || {});
  await callDbApi(
    { action: 'updateDoc', collection: collectionName, docId, patch: cleanPatch },
    `update:${collectionName}/${docId}`
  );
  triggerImmediateSync();
}

export async function dbDeleteDoc(collectionName, docId) {
  if (!isDatabaseConfigured()) return;
  await callDbApi(
    { action: 'deleteDoc', collection: collectionName, docId },
    `delete:${collectionName}/${docId}`
  );
  triggerImmediateSync();
}

export async function queueBotOutbox(type, payload) {
  if (!isDatabaseConfigured()) return null;
  const cleanPayload = stripUndefinedDeep(payload || {});
  const json = await callDbApi(
    { action: 'queueBotOutbox', type, payload: cleanPayload },
    `outbox:${type}`
  );
  triggerImmediateSync();
  return json.id;
}
