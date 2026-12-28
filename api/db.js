import crypto from 'node:crypto';
import { MongoClient } from 'mongodb';

const ALLOWED_COLLECTIONS = new Set([
  'staff',
  'leaderboard',
  'events',
  'agenda',
  'announcements',
  'gallery',
  'gamesConnections',
  'titles',
  'quests',
  'adventurers',
  'reputationLogs',
  'friendships',
  'chatThreads',
  'chatMessages',
  'botOutbox',
  'system',
]);

const EXPIRING_COLLECTIONS = new Set(['announcements', 'events', 'agenda', 'gallery']);
const UPLOAD_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

function resolveUploadedDocExpiryMs(doc) {
  if (!doc || typeof doc !== 'object') return null;
  if (typeof doc.expiresAtMs === 'number' && Number.isFinite(doc.expiresAtMs) && doc.expiresAtMs > 0) {
    return doc.expiresAtMs;
  }
  if (doc.expiresAt) {
    const ms = new Date(doc.expiresAt).getTime();
    if (Number.isFinite(ms) && ms > 0) return ms;
  }
  if (doc.expireAt) {
    const ms = new Date(doc.expireAt).getTime();
    if (Number.isFinite(ms) && ms > 0) return ms;
  }
  const baseRaw = doc.createdAt || doc._syncedMs;
  if (baseRaw) {
    const baseMs = typeof baseRaw === 'number' ? baseRaw : new Date(baseRaw).getTime();
    if (Number.isFinite(baseMs) && baseMs > 0) {
      return baseMs + UPLOAD_RETENTION_MS;
    }
  }
  return null;
}

function computeRetentionWindow(input = {}) {
  const createdParsed = input?.createdAt ? new Date(input.createdAt).getTime() : NaN;
  const createdMs = Number.isFinite(createdParsed) && createdParsed > 0 ? createdParsed : Date.now();
  const explicitExpMs =
    typeof input?.expiresAtMs === 'number' && Number.isFinite(input.expiresAtMs) && input.expiresAtMs > 0
      ? input.expiresAtMs
      : input?.expiresAt
        ? new Date(input.expiresAt).getTime()
        : NaN;
  const expiresAtMs =
    Number.isFinite(explicitExpMs) && explicitExpMs > 0 ? explicitExpMs : createdMs + UPLOAD_RETENTION_MS;
  return {
    createdAt: new Date(createdMs).toISOString(),
    expiresAtMs,
    expiresAt: new Date(expiresAtMs).toISOString(),
    expireAt: new Date(expiresAtMs),
  };
}

const JAK_DATE_FMT = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Jakarta',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
const JAK_HOUR_FMT = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Jakarta',
  hour: '2-digit',
  hour12: false,
});

function getJakartaDayHour(now = new Date()) {
  const dayKey = JAK_DATE_FMT.format(now);
  const rawH = JAK_HOUR_FMT.format(now).slice(0, 2);
  return { dayKey, hourKey: rawH === '24' ? '00' : rawH };
}

function getWebMetricsBuffer() {
  if (!globalThis.__amphoreusWebDbBuf) {
    globalThis.__amphoreusWebDbBuf = {
      reads: 0,
      writes: 0,
      errors: 0,
      latSum: 0,
      latCount: 0,
      lastLatencyMs: 0,
      byCol: {},
      byDay: {},
      byHour: {},
      recentOps: [],
      lastFlushedAt: Date.now(),
      flushing: false,
    };
  }
  return globalThis.__amphoreusWebDbBuf;
}

function recordWebDbOp({ kind = 'read', collectionName = '', opName = 'read', count = 1, latencyMs = 0, isError = false }) {
  if (!collectionName) return;
  const qty = Math.max(1, Number(count) || 1);
  const buf = getWebMetricsBuffer();
  const { dayKey, hourKey } = getJakartaDayHour();
  const safeLat = Math.max(0, Math.round(latencyMs));

  if (isError) buf.errors += 1;
  else if (kind === 'write') buf.writes += qty;
  else buf.reads += qty;

  buf.lastLatencyMs = safeLat;
  buf.latSum += safeLat;
  buf.latCount += 1;

  if (!buf.byCol[collectionName]) buf.byCol[collectionName] = { reads: 0, writes: 0 };
  if (kind === 'write') buf.byCol[collectionName].writes += qty;
  else if (!isError) buf.byCol[collectionName].reads += qty;

  if (!buf.byDay[dayKey]) buf.byDay[dayKey] = { reads: 0, writes: 0 };
  if (kind === 'write') buf.byDay[dayKey].writes += qty;
  else if (!isError) buf.byDay[dayKey].reads += qty;

  const hk = `${dayKey}|${hourKey}`;
  if (!buf.byHour[hk]) buf.byHour[hk] = { reads: 0, writes: 0 };
  if (kind === 'write') buf.byHour[hk].writes += qty;
  else if (!isError) buf.byHour[hk].reads += qty;

  if (kind === 'write' || isError || buf.recentOps.length < 3) {
    buf.recentOps.unshift({
      source: 'web',
      op: isError ? 'error' : kind === 'write' ? opName : 'read',
      collection: collectionName,
      detail: `${opName} (${qty})`,
      latencyMs: safeLat,
      at: new Date().toISOString(),
    });
    if (buf.recentOps.length > 12) buf.recentOps.length = 12;
  }
}

async function flushWebDbMetrics(database, force = false) {
  const buf = getWebMetricsBuffer();
  if (buf.flushing) return;
  const totalPending = buf.reads + buf.writes + buf.errors;
  if (totalPending === 0) return;

  const elapsed = Date.now() - buf.lastFlushedAt;
  if (!force && buf.writes === 0 && buf.errors === 0 && buf.reads < 35 && elapsed < 45_000) {
    return;
  }

  buf.flushing = true;
  const snapReads = buf.reads;
  const snapWrites = buf.writes;
  const snapErrors = buf.errors;
  const snapLatSum = buf.latSum;
  const snapLatCount = buf.latCount;
  const snapLastLat = buf.lastLatencyMs;
  const snapByCol = buf.byCol;
  const snapByDay = buf.byDay;
  const snapByHour = buf.byHour;
  const snapRecent = buf.recentOps.splice(0, 12);

  buf.reads = 0;
  buf.writes = 0;
  buf.errors = 0;
  buf.latSum = 0;
  buf.latCount = 0;
  buf.byCol = {};
  buf.byDay = {};
  buf.byHour = {};
  buf.lastFlushedAt = Date.now();

  try {
    const incObj = {};
    if (snapReads > 0) incObj['web.readsTotal'] = snapReads;
    if (snapWrites > 0) incObj['web.writesTotal'] = snapWrites;
    if (snapErrors > 0) incObj['web.errorsTotal'] = snapErrors;

    for (const [col, c] of Object.entries(snapByCol)) {
      if (c.reads > 0) incObj[`web.byCollection.${col}.reads`] = c.reads;
      if (c.writes > 0) incObj[`web.byCollection.${col}.writes`] = c.writes;
    }
    for (const [dayKey, d] of Object.entries(snapByDay)) {
      if (d.reads > 0) incObj[`web.daily.${dayKey}.reads`] = d.reads;
      if (d.writes > 0) incObj[`web.daily.${dayKey}.writes`] = d.writes;
    }
    for (const [comp, h] of Object.entries(snapByHour)) {
      const [dayKey, hourKey] = comp.split('|');
      if (h.reads > 0) incObj[`web.hourlyByDate.${dayKey}.${hourKey}.reads`] = h.reads;
      if (h.writes > 0) incObj[`web.hourlyByDate.${dayKey}.${hourKey}.writes`] = h.writes;
    }

    const avgLat = snapLatCount > 0 ? Math.round(snapLatSum / snapLatCount) : snapLastLat;
    const nowIso = new Date().toISOString();
    const updateDoc = {
      $set: {
        id: 'dbMetrics',
        'web.lastLatencyMs': snapLastLat,
        'web.avgLatencyMs': avgLat,
        updatedAt: nowIso,
        _syncedMs: Date.now(),
      },
    };
    if (Object.keys(incObj).length > 0) updateDoc.$inc = incObj;
    if (snapRecent.length > 0) {
      updateDoc.$push = {
        recentOps: {
          $each: snapRecent,
          $position: 0,
          $slice: 20,
        },
      };
    }

    await database.collection('system').updateOne({ _id: 'dbMetrics' }, updateDoc, { upsert: true });
  } catch {
    // Non-blocking telemetry write
  } finally {
    buf.flushing = false;
  }
}

function getMongoConfig() {
  const rawUri = String(process.env.MONGODB_URI || process.env.MONGO_URL || '').trim();
  const uri = rawUri.replace(/^['"]|['"]$/g, '').trim();
  const rawDb = String(process.env.MONGODB_DB_NAME || 'amphoreus')
    .trim()
    .replace(/^['"]|['"]$/g, '')
    .trim();
  return { uri, dbName: rawDb || 'amphoreus' };
}

function isTransientMongoError(err) {
  const msg = String(err?.message || '');
  const code = String(err?.code || err?.cause?.code || '');
  const name = String(err?.name || '');
  return (
    code === 'ECONNRESET' ||
    code === 'ETIMEDOUT' ||
    code === 'EPIPE' ||
    name === 'MongoNetworkError' ||
    name === 'MongoServerSelectionError' ||
    /ECONNRESET|ETIMEDOUT|Topology is closed|Client must be connected|Connection.*closed/i.test(msg)
  );
}

async function resetDatabaseConnection() {
  const oldClient = globalThis.__amphoreusMongoClient;
  globalThis.__amphoreusMongoClient = null;
  globalThis.__amphoreusMongoPromise = null;
  if (oldClient && typeof oldClient.close === 'function') {
    await oldClient.close().catch(() => {});
  }
}

async function getDatabase(forceReconnect = false) {
  const { uri, dbName } = getMongoConfig();
  if (!uri) {
    const err = new Error(
      'MONGODB_URI belum diatur pada environment server (Vercel Environment Variables -> Production).'
    );
    err.code = 'MONGODB_NOT_CONFIGURED';
    throw err;
  }

  if (forceReconnect) {
    await resetDatabaseConnection();
  }

  if (!globalThis.__amphoreusMongoPromise) {
    const client = new MongoClient(uri, {
      maxPoolSize: 8,
      minPoolSize: 0,
      maxIdleTimeMS: 30000,
      serverSelectionTimeoutMS: 8000,
      connectTimeoutMS: 8000,
      socketTimeoutMS: 15000,
      retryReads: true,
      retryWrites: true,
    });
    globalThis.__amphoreusMongoClient = client;
    globalThis.__amphoreusMongoPromise = client
      .connect()
      .then(async (connected) => {
        const database = connected.db(dbName);
        if (!globalThis.__amphoreusMongoIndexesReady) {
          globalThis.__amphoreusMongoIndexesReady = true;
          Promise.allSettled([
            database.collection('chatMessages').createIndex({ threadId: 1 }),
            database.collection('chatThreads').createIndex({ participants: 1 }),
            database.collection('botOutbox').createIndex({ status: 1 }),
            ...Array.from(EXPIRING_COLLECTIONS).map((col) =>
              database.collection(col).createIndex({ expireAt: 1 }, { expireAfterSeconds: 0 })
            ),
          ]).catch(() => {});
        }
        return database;
      })
      .catch(async (err) => {
        await resetDatabaseConnection();
        throw err;
      });
  }

  return globalThis.__amphoreusMongoPromise;
}

async function runMongoOp(fn, allowRetry = true) {
  try {
    const database = await getDatabase(false);
    return await fn(database);
  } catch (err) {
    if (allowRetry && isTransientMongoError(err)) {
      await resetDatabaseConnection();
      const freshDb = await getDatabase(false);
      return await fn(freshDb);
    }
    if (isTransientMongoError(err)) {
      await resetDatabaseConnection();
    }
    throw err;
  }
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.end(body);
}

function parseQueryParams(req) {
  try {
    const url = new URL(req.url || '/', 'http://localhost');
    const out = {};
    for (const [k, v] of url.searchParams.entries()) {
      out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
}

async function readJsonBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string' && req.body.trim()) {
    return JSON.parse(req.body);
  }
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  return raw ? JSON.parse(raw) : {};
}

function assertAllowedCollection(name) {
  const clean = String(name || '').trim();
  if (!ALLOWED_COLLECTIONS.has(clean)) {
    const err = new Error(`Koleksi "${clean}" tidak diizinkan.`);
    err.code = 'INVALID_COLLECTION';
    throw err;
  }
  return clean;
}

function isPlainObject(val) {
  if (!val || typeof val !== 'object' || Array.isArray(val) || val instanceof Date) return false;
  if (val.__mongoOp) return false;
  const proto = Object.getPrototypeOf(val);
  return proto === Object.prototype || proto === null;
}

function resolveFieldSentinels(input) {
  if (input === null || input === undefined) return input;
  if (input && typeof input === 'object' && input.__mongoOp) {
    if (input.__mongoOp === 'serverTimestamp') return new Date().toISOString();
    if (input.__mongoOp === 'inc') return Number(input.value) || 0;
    if (input.__mongoOp === 'unset') return undefined;
  }
  if (Array.isArray(input)) {
    return input.filter((item) => item !== undefined).map((item) => resolveFieldSentinels(item));
  }
  if (isPlainObject(input)) {
    const out = {};
    for (const [k, v] of Object.entries(input)) {
      if (v === undefined || k === '_id') continue;
      const next = resolveFieldSentinels(v);
      if (next !== undefined) out[k] = next;
    }
    return out;
  }
  return input;
}

function compileMergeUpdate(input, prefix = '', ops = { $set: {}, $inc: {}, $unset: {} }) {
  if (!isPlainObject(input)) return ops;
  for (const [key, val] of Object.entries(input)) {
    if (val === undefined || key === '_id') continue;
    const dotPath = prefix ? `${prefix}.${key}` : key;
    if (val && typeof val === 'object' && val.__mongoOp) {
      if (val.__mongoOp === 'serverTimestamp') {
        ops.$set[dotPath] = new Date().toISOString();
      } else if (val.__mongoOp === 'inc') {
        ops.$inc[dotPath] = (ops.$inc[dotPath] || 0) + (Number(val.value) || 0);
      } else if (val.__mongoOp === 'unset') {
        ops.$unset[dotPath] = '';
      }
      continue;
    }
    if (isPlainObject(val)) {
      const keys = Object.keys(val).filter((k) => val[k] !== undefined);
      if (keys.length === 0) {
        ops.$set[dotPath] = {};
      } else {
        compileMergeUpdate(val, dotPath, ops);
      }
      continue;
    }
    ops.$set[dotPath] = resolveFieldSentinels(val);
  }
  return ops;
}

const DISALLOWED_MERGE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function buildMergeUpdateDoc(ops, setOnInsert = {}) {
  const updateDoc = {};
  if (ops?.$set && Object.keys(ops.$set).length > 0) updateDoc.$set = ops.$set;
  if (ops?.$inc && Object.keys(ops.$inc).length > 0) updateDoc.$inc = ops.$inc;
  if (ops?.$unset && Object.keys(ops.$unset).length > 0) updateDoc.$unset = ops.$unset;
  if (setOnInsert && Object.keys(setOnInsert).length > 0) updateDoc.$setOnInsert = setOnInsert;
  return updateDoc;
}

function isNonObjectParentError(err) {
  if (!err) return false;
  if (err.code === 9 || err.code === 28) return true;
  const msg = String(err.message || '');
  return (
    /Cannot create field .* in element/i.test(msg) ||
    /PathNotViable/i.test(msg) ||
    /Updating the path .* would create a conflict/i.test(msg)
  );
}

function setNestedPlainValue(rootObj, parts, value) {
  let cursor = rootObj;
  for (let i = 0; i < parts.length - 1; i += 1) {
    const seg = parts[i];
    if (DISALLOWED_MERGE_KEYS.has(seg)) return;
    if (!isPlainObject(cursor[seg])) {
      cursor[seg] = {};
    }
    cursor = cursor[seg];
  }
  const leaf = parts[parts.length - 1];
  if (!DISALLOWED_MERGE_KEYS.has(leaf)) {
    cursor[leaf] = value;
  }
}

function findNonObjectAncestorPrefix(existingDoc, parts) {
  if (!isPlainObject(existingDoc) || parts.length <= 1) return null;
  let cursor = existingDoc;
  for (let i = 0; i < parts.length - 1; i += 1) {
    const seg = parts[i];
    if (DISALLOWED_MERGE_KEYS.has(seg)) return null;
    if (!Object.prototype.hasOwnProperty.call(cursor, seg)) {
      return null;
    }
    const next = cursor[seg];
    if (Array.isArray(next)) {
      const nextSeg = parts[i + 1];
      if (/^\d+$/.test(nextSeg) && i + 1 < parts.length - 1) {
        cursor = next;
        continue;
      }
      return null;
    }
    if (!isPlainObject(next)) {
      return parts.slice(0, i + 1);
    }
    cursor = next;
  }
  return null;
}

function collapseNonObjectAncestors(ops, existingDoc) {
  const nextOps = {
    $set: { ...(ops?.$set || {}) },
    $inc: { ...(ops?.$inc || {}) },
    $unset: { ...(ops?.$unset || {}) },
  };
  const collapsedRoots = {};
  let changed = false;

  const processBucket = (bucketName) => {
    for (const [dotPath, value] of Object.entries(nextOps[bucketName])) {
      const parts = dotPath.split('.');
      const ancestorParts = findNonObjectAncestorPrefix(existingDoc, parts);
      if (!ancestorParts) continue;
      changed = true;
      delete nextOps[bucketName][dotPath];
      if (bucketName === '$unset') continue;
      const ancestorKey = ancestorParts.join('.');
      if (!collapsedRoots[ancestorKey]) {
        collapsedRoots[ancestorKey] = isPlainObject(nextOps.$set[ancestorKey])
          ? { ...nextOps.$set[ancestorKey] }
          : {};
      }
      const subParts = parts.slice(ancestorParts.length);
      const resolvedVal = bucketName === '$inc' ? Number(value) || 0 : value;
      setNestedPlainValue(collapsedRoots[ancestorKey], subParts, resolvedVal);
    }
  };

  processBucket('$set');
  processBucket('$inc');
  processBucket('$unset');

  for (const [ancestorKey, treeVal] of Object.entries(collapsedRoots)) {
    nextOps.$set[ancestorKey] = treeVal;
  }

  return { ops: nextOps, changed };
}

/**
 * Executes a dot-notation merge update and recovers when an existing parent field
 * in MongoDB is null or non-object by collapsing affected subpaths into a whole-object $set.
 */
async function executeSafeMergeUpdate(collection, docId, ops, setOnInsert = {}, upsert = false) {
  const updateDoc = buildMergeUpdateDoc(ops, setOnInsert);
  if (Object.keys(updateDoc).length === 0) return;

  const options = upsert ? { upsert: true } : {};
  try {
    await collection.updateOne({ _id: docId }, updateDoc, options);
  } catch (err) {
    if (!isNonObjectParentError(err)) throw err;
    const existingDoc = await collection.findOne({ _id: docId });
    if (!existingDoc) throw err;

    const { ops: safeOps, changed } = collapseNonObjectAncestors(ops, existingDoc);
    if (!changed) throw err;

    const safeUpdateDoc = buildMergeUpdateDoc(safeOps, setOnInsert);
    if (Object.keys(safeUpdateDoc).length === 0) return;
    await collection.updateOne({ _id: docId }, safeUpdateDoc, options);
  }
}

function normalizeDoc(raw) {
  if (!raw) return null;
  const copy = { ...raw };
  const id = String(copy._id ?? copy.id ?? '');
  delete copy._id;
  delete copy.expireAt;
  return { id, ...copy };
}

function buildWhereFilter(field, op, value) {
  const f = field === 'id' ? '_id' : field;
  if (op === '==') return { [f]: value };
  if (op === '!=') return { [f]: { $ne: value } };
  if (op === '>') return { [f]: { $gt: value } };
  if (op === '>=') return { [f]: { $gte: value } };
  if (op === '<') return { [f]: { $lt: value } };
  if (op === '<=') return { [f]: { $lte: value } };
  if (op === 'in') return { [f]: { $in: Array.isArray(value) ? value : [value] } };
  if (op === 'array-contains') return { [f]: value };
  return {};
}

function getQueryCacheStore() {
  if (!globalThis.__amphoreusQueryCache) {
    globalThis.__amphoreusQueryCache = new Map();
  }
  return globalThis.__amphoreusQueryCache;
}

function getSyncCacheTtlMs(item) {
  const col = String(item?.collection || '');
  if (!col || col === 'chatMessages' || col === 'chatThreads' || col === 'botOutbox') return 0;
  if (col === 'system' && item?.docId === 'dbMetrics') return 0;
  if (col === 'system' && item?.docId === 'botConfig') return 3_000;
  if (col === 'system' && (item?.docId === 'botStatus' || item?.docId === 'activityStats')) return 1_500;
  if (col === 'leaderboard' || col === 'adventurers' || col === 'friendships') return 12_000;
  return 30_000;
}

function buildSyncCacheKey(item) {
  return JSON.stringify([
    item?.collection || '',
    item?.type || '',
    item?.docId || '',
    item?.field || '',
    item?.op || '',
    item?.value ?? '',
    item?.sortField || '',
    item?.sortDir || '',
  ]);
}

function invalidateQueryCache(collectionName = '') {
  const store = getQueryCacheStore();
  if (!collectionName) {
    store.clear();
    return;
  }
  for (const [key, entry] of store.entries()) {
    if (entry.collection === collectionName) {
      store.delete(key);
    }
  }
}

async function runSingleSyncQuery(database, item) {
  const colName = assertAllowedCollection(item.collection);
  const col = database.collection(colName);
  const isExpiringCol = EXPIRING_COLLECTIONS.has(colName);
  const nowMs = Date.now();

  const filterAndPurgeExpired = (docs) => {
    if (!isExpiringCol || !Array.isArray(docs) || docs.length === 0) return docs;
    const active = [];
    const expiredIds = [];
    for (const d of docs) {
      const expMs = resolveUploadedDocExpiryMs(d);
      if (expMs && expMs <= nowMs) {
        if (d._id !== undefined) expiredIds.push(d._id);
      } else {
        active.push(d);
      }
    }
    if (expiredIds.length > 0) {
      col.deleteMany({ _id: { $in: expiredIds } }).catch(() => {});
      invalidateQueryCache(colName);
    }
    return active;
  };

  if (item.type === 'doc') {
    const docId = String(item.docId || '').trim();
    if (!docId) return null;
    const raw = await col.findOne({ _id: docId });
    if (isExpiringCol && raw) {
      const expMs = resolveUploadedDocExpiryMs(raw);
      if (expMs && expMs <= nowMs) {
        col.deleteOne({ _id: docId }).catch(() => {});
        invalidateQueryCache(colName);
        return null;
      }
    }
    return normalizeDoc(raw);
  }

  if (item.type === 'where') {
    if (!item.field || item.value === undefined || item.value === null || item.value === '') {
      return [];
    }
    const filter = buildWhereFilter(item.field, item.op || '==', item.value);
    const docs = filterAndPurgeExpired(await col.find(filter).toArray());
    return docs.map((d) => ({ ...normalizeDoc(d), _hasPendingWrites: false }));
  }

  let cursor = col.find({});
  if (item.sortField) {
    const key = item.sortField === 'id' ? '_id' : item.sortField;
    cursor = cursor.sort({ [key]: String(item.sortDir || 'desc').toLowerCase() === 'asc' ? 1 : -1 });
  }
  const docs = filterAndPurgeExpired(await cursor.toArray());
  return docs.map((d) => normalizeDoc(d));
}

const ATLAS_ACCEPT = 'application/vnd.atlas.2024-08-05+json';
const ATLAS_META_TTL_MS = 10 * 60 * 1000;
const ATLAS_MEAS_TTL_MS = 15 * 1000;
const ATLAS_METRICS_LIST = [
  'CONNECTIONS',
  'NETWORK_BYTES_IN',
  'NETWORK_BYTES_OUT',
  'NETWORK_NUM_REQUESTS',
  'OPCOUNTER_QUERY',
  'OPCOUNTER_GETMORE',
  'OPCOUNTER_INSERT',
  'OPCOUNTER_UPDATE',
  'OPCOUNTER_DELETE',
  'OPCOUNTER_CMD',
  'LOGICAL_SIZE',
];

function parseDigestChallenge(header) {
  const out = {};
  const str = String(header || '').replace(/^Digest\s+/i, '');
  const re = /([a-zA-Z0-9_-]+)=("([^"]*)"|([^,]*))/g;
  let match;
  while ((match = re.exec(str)) !== null) {
    out[match[1]] = match[3] !== undefined ? match[3] : (match[4] || '').trim();
  }
  return out;
}

const ATLAS_UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

function normalizeAtlasCredential(raw, kind = 'generic') {
  const cleaned = String(raw || '').replace(/['"`]/g, ' ').trim();
  if (!cleaned) return '';
  if (kind === 'privateKey') {
    const uuidMatch = cleaned.match(ATLAS_UUID_RE);
    if (uuidMatch) return uuidMatch[0];
  }
  const withoutLabel = cleaned
    .replace(/(?:ATLAS_PUBLIC_KEY|ATLAS_PRIVATE_KEY|ATLAS_PROJECT_ID|ATLAS_CLUSTER_NAME)\s*=/gi, ' ')
    .replace(/\b(?:public|private)\s*key\s*:/gi, ' ');
  const tokens = withoutLabel.trim().split(/\s+/).filter(Boolean);
  return tokens[0] || '';
}

function hashDigestToken(alg, value) {
  const algo = String(alg || 'MD5').toUpperCase().startsWith('SHA-256') ? 'sha256' : 'md5';
  return crypto.createHash(algo).update(value).digest('hex');
}

async function fetchAtlasDigestJson(pathAndQuery, publicKey, privateKey, attempt = 0) {
  const cleanPub = normalizeAtlasCredential(publicKey, 'publicKey');
  const cleanPriv = normalizeAtlasCredential(privateKey, 'privateKey');
  const url = `https://cloud.mongodb.com${pathAndQuery}`;

  try {
    const res1 = await fetch(url, {
      headers: { Accept: ATLAS_ACCEPT },
      signal: AbortSignal.timeout(5500),
    });
    if (res1.status !== 401) {
      if (!res1.ok) {
        throw new Error(`Atlas HTTP ${res1.status}`);
      }
      return await res1.json();
    }

    const ch = parseDigestChallenge(res1.headers.get('www-authenticate') || '');
    if (!ch.realm || !ch.nonce) {
      throw new Error('Atlas Digest challenge tidak valid');
    }

    const alg = ch.algorithm || 'MD5';
    const nc = '00000001';
    const cnonce = crypto.randomBytes(8).toString('hex');
    const qop = String(ch.qop || '')
      .split(',')
      .map((s) => s.trim())
      .includes('auth')
      ? 'auth'
      : '';
    const ha1 = hashDigestToken(alg, `${cleanPub}:${ch.realm}:${cleanPriv}`);
    const ha2 = hashDigestToken(alg, `GET:${pathAndQuery}`);
    const response = qop
      ? hashDigestToken(alg, `${ha1}:${ch.nonce}:${nc}:${cnonce}:${qop}:${ha2}`)
      : hashDigestToken(alg, `${ha1}:${ch.nonce}:${ha2}`);

    const parts = [
      `username="${cleanPub}"`,
      `realm="${ch.realm}"`,
      `nonce="${ch.nonce}"`,
      `uri="${pathAndQuery}"`,
      `algorithm="${alg}"`,
      `response="${response}"`,
    ];
    if (qop) parts.push(`qop=${qop}`, `nc=${nc}`, `cnonce="${cnonce}"`);
    if (ch.opaque) parts.push(`opaque="${ch.opaque}"`);

    const res2 = await fetch(url, {
      headers: {
        Accept: ATLAS_ACCEPT,
        Authorization: `Digest ${parts.join(', ')}`,
      },
      signal: AbortSignal.timeout(6500),
    });
    if (!res2.ok) {
      const errText = await res2.text().catch(() => '');
      throw new Error(`Atlas HTTP ${res2.status}${errText ? `: ${errText.slice(0, 220)}` : ''}`);
    }
    return await res2.json();
  } catch (err) {
    const msg = String(err?.message || '');
    const retryableStatus = !msg.startsWith('Atlas HTTP 4') || msg.startsWith('Atlas HTTP 401');
    if (attempt < 1 && retryableStatus && !/invalid header/i.test(msg)) {
      return fetchAtlasDigestJson(pathAndQuery, cleanPub, cleanPriv, attempt + 1);
    }
    throw err;
  }
}

async function resolveAtlasMetadata(publicKey, privateKey) {
  const now = Date.now();
  const cached = globalThis.__amphoreusAtlasMetaCache;
  if (cached && cached.expiresAt > now) {
    return cached.data;
  }

  let projectId = normalizeAtlasCredential(process.env.ATLAS_PROJECT_ID);
  let projectName = '';

  const groupsData = await fetchAtlasDigestJson('/api/atlas/v2/groups', publicKey, privateKey);
  const groups = Array.isArray(groupsData?.results) ? groupsData.results : [];
  const chosenGroup = projectId ? groups.find((g) => g.id === projectId) || groups[0] : groups[0];
  if (!chosenGroup?.id && !projectId) {
    throw new Error('Project Atlas tidak ditemukan pada API key ini');
  }
  if (!projectId) projectId = chosenGroup.id;
  projectName = chosenGroup?.name || projectId;

  const targetCluster = normalizeAtlasCredential(process.env.ATLAS_CLUSTER_NAME).toLowerCase();
  const [clustersData, processesData] = await Promise.all([
    fetchAtlasDigestJson(`/api/atlas/v2/groups/${projectId}/clusters`, publicKey, privateKey),
    fetchAtlasDigestJson(`/api/atlas/v2/groups/${projectId}/processes`, publicKey, privateKey),
  ]);

  const clusters = Array.isArray(clustersData?.results) ? clustersData.results : [];
  const cluster = targetCluster
    ? clusters.find((c) => String(c.name || '').toLowerCase() === targetCluster) || clusters[0]
    : clusters[0];
  const processes = Array.isArray(processesData?.results) ? processesData.results : [];
  const primaryProc =
    processes.find((p) => p.typeName === 'REPLICA_PRIMARY') || processes[0] || null;

  const regionSpec = cluster?.replicationSpecs?.[0]?.regionConfigs?.[0];
  const instanceSize = regionSpec?.electableSpecs?.instanceSize || 'M0';

  const meta = {
    projectId,
    projectName,
    clusterName: cluster?.name || process.env.MONGODB_DB_NAME || 'cluster',
    stateName: cluster?.stateName || 'UNKNOWN',
    mongoDBVersion: cluster?.mongoDBVersion || primaryProc?.version || '',
    provider: regionSpec?.providerName || '',
    region: regionSpec?.regionName || '',
    instanceSize,
    storageLimitBytes: instanceSize === 'M0' ? 512 * 1024 * 1024 : null,
    primaryId: primaryProc?.id || '',
    primaryHost: primaryProc?.userAlias || primaryProc?.id || '',
    replicaNodes: processes.map((p) => ({
      host: p.userAlias || p.id,
      typeName: p.typeName || 'NODE',
      version: p.version || '',
    })),
  };

  globalThis.__amphoreusAtlasMetaCache = {
    data: meta,
    expiresAt: now + ATLAS_META_TTL_MS,
  };
  return meta;
}

function buildAtlasSeriesFromMeasurements(measurements = []) {
  const byTs = new Map();
  const latestVal = {};

  for (const metric of measurements) {
    const name = metric?.name;
    if (!name) continue;
    const pts = Array.isArray(metric.dataPoints) ? metric.dataPoints : [];
    for (const pt of pts) {
      if (pt?.value === null || pt?.value === undefined || !pt?.timestamp) continue;
      latestVal[name] = { value: Number(pt.value), timestamp: pt.timestamp };
      if (!byTs.has(pt.timestamp)) {
        byTs.set(pt.timestamp, {
          timestamp: pt.timestamp,
          readsPerSec: 0,
          writesPerSec: 0,
          cmdPerSec: 0,
          connections: 0,
          netInBps: 0,
          netOutBps: 0,
        });
      }
      const row = byTs.get(pt.timestamp);
      const val = Number(pt.value) || 0;
      if (name === 'OPCOUNTER_QUERY' || name === 'OPCOUNTER_GETMORE') {
        row.readsPerSec += val;
      } else if (name === 'OPCOUNTER_INSERT' || name === 'OPCOUNTER_UPDATE' || name === 'OPCOUNTER_DELETE') {
        row.writesPerSec += val;
      } else if (name === 'OPCOUNTER_CMD') {
        row.cmdPerSec = val;
      } else if (name === 'CONNECTIONS') {
        row.connections = val;
      } else if (name === 'NETWORK_BYTES_IN') {
        row.netInBps = val;
      } else if (name === 'NETWORK_BYTES_OUT') {
        row.netOutBps = val;
      }
    }
  }

  const series1h = Array.from(byTs.values())
    .sort((a, b) => a.timestamp.localeCompare(b.timestamp))
    .slice(-60)
    .map((pt) => ({
      ...pt,
      readsPerSec: Number(pt.readsPerSec.toFixed(2)),
      writesPerSec: Number(pt.writesPerSec.toFixed(2)),
      cmdPerSec: Number(pt.cmdPerSec.toFixed(2)),
      netInBps: Math.round(pt.netInBps),
      netOutBps: Math.round(pt.netOutBps),
    }));

  const readPerSec = Number(
    ((latestVal.OPCOUNTER_QUERY?.value || 0) + (latestVal.OPCOUNTER_GETMORE?.value || 0)).toFixed(2)
  );
  const writePerSec = Number(
    (
      (latestVal.OPCOUNTER_INSERT?.value || 0) +
      (latestVal.OPCOUNTER_UPDATE?.value || 0) +
      (latestVal.OPCOUNTER_DELETE?.value || 0)
    ).toFixed(2)
  );

  return {
    series1h,
    latest: {
      connections: Math.round(latestVal.CONNECTIONS?.value || 0),
      networkBytesInPerSec: Math.round(latestVal.NETWORK_BYTES_IN?.value || 0),
      networkBytesOutPerSec: Math.round(latestVal.NETWORK_BYTES_OUT?.value || 0),
      networkRequestsPerSec: Number((latestVal.NETWORK_NUM_REQUESTS?.value || 0).toFixed(2)),
      logicalSizeBytes: Math.round(latestVal.LOGICAL_SIZE?.value || 0),
      queryPerSec: Number((latestVal.OPCOUNTER_QUERY?.value || 0).toFixed(2)),
      getmorePerSec: Number((latestVal.OPCOUNTER_GETMORE?.value || 0).toFixed(2)),
      insertPerSec: Number((latestVal.OPCOUNTER_INSERT?.value || 0).toFixed(2)),
      updatePerSec: Number((latestVal.OPCOUNTER_UPDATE?.value || 0).toFixed(2)),
      deletePerSec: Number((latestVal.OPCOUNTER_DELETE?.value || 0).toFixed(2)),
      cmdPerSec: Number((latestVal.OPCOUNTER_CMD?.value || 0).toFixed(2)),
      readPerSec,
      writePerSec,
      timestamp:
        latestVal.CONNECTIONS?.timestamp ||
        latestVal.OPCOUNTER_QUERY?.timestamp ||
        series1h[series1h.length - 1]?.timestamp ||
        null,
    },
  };
}

async function fetchAtlasClusterTelemetry() {
  const publicKey = normalizeAtlasCredential(process.env.ATLAS_PUBLIC_KEY, 'publicKey');
  const privateKey = normalizeAtlasCredential(process.env.ATLAS_PRIVATE_KEY, 'privateKey');
  if (!publicKey || !privateKey) {
    return {
      available: false,
      reason: 'ATLAS_PUBLIC_KEY / ATLAS_PRIVATE_KEY belum dikonfigurasi pada environment server',
    };
  }
  const isPrivUuid = ATLAS_UUID_RE.test(privateKey);
  if (!isPrivUuid) {
    return {
      available: false,
      reason: `ATLAS_PRIVATE_KEY tidak valid (bukan UUID penuh, len=${privateKey.length}). Periksa nilai ATLAS_PRIVATE_KEY di Environment Variables Vercel -> Production.`,
    };
  }

  const now = Date.now();
  const cached = globalThis.__amphoreusAtlasMeasCache;
  if (cached && cached.expiresAt > now) {
    return cached.data;
  }

  try {
    const meta = await resolveAtlasMetadata(publicKey, privateKey);
    let series1h = [];
    let latest = null;

    if (meta.primaryId) {
      const mParams = ATLAS_METRICS_LIST.map((m) => `m=${encodeURIComponent(m)}`).join('&');
      const measData = await fetchAtlasDigestJson(
        `/api/atlas/v2/groups/${meta.projectId}/processes/${encodeURIComponent(meta.primaryId)}/measurements?granularity=PT1M&period=PT1H&${mParams}`,
        publicKey,
        privateKey
      );
      const parsed = buildAtlasSeriesFromMeasurements(measData?.measurements || []);
      series1h = parsed.series1h;
      latest = parsed.latest;
    }

    const result = {
      available: true,
      projectName: meta.projectName,
      projectId: meta.projectId,
      clusterName: meta.clusterName,
      stateName: meta.stateName,
      mongoDBVersion: meta.mongoDBVersion,
      provider: meta.provider,
      region: meta.region,
      instanceSize: meta.instanceSize,
      storageLimitBytes: meta.storageLimitBytes,
      primaryHost: meta.primaryHost,
      replicaNodes: meta.replicaNodes,
      latest,
      series1h,
      fetchedAt: new Date().toISOString(),
    };

    globalThis.__amphoreusAtlasMeasCache = {
      data: result,
      expiresAt: now + ATLAS_MEAS_TTL_MS,
    };
    return result;
  } catch (err) {
    const rawMsg = String(err?.message || '');
    const safeReason = /Digest|username=|Authorization|invalid header value/i.test(rawMsg)
      ? 'Format header autentikasi Atlas API key tidak valid (periksa nilai ATLAS_PUBLIC_KEY & ATLAS_PRIVATE_KEY).'
      : rawMsg.startsWith('Atlas HTTP 401')
        ? `Atlas menolak autentikasi API Key (HTTP 401 · pubLen=${publicKey.length}, privUuid=${isPrivUuid}). Periksa nilai ATLAS_PRIVATE_KEY & ATLAS_PUBLIC_KEY pada Vercel Environment Variables -> Production (pastikan tidak ada salah paste/duplikat/sisa karakter dan API Key aktif di Atlas).`
        : rawMsg || 'Gagal menghubungi MongoDB Atlas Admin API';
    return {
      available: false,
      reason: safeReason,
    };
  }
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  try {
    const queryParams = req.query || parseQueryParams(req);

    if (req.method === 'GET') {
      const action = queryParams.action || 'health';
      if (action === 'health') {
        const healthResult = await runMongoOp(async (database) => {
          const t0 = Date.now();
          await database.command({ ping: 1 });
          return {
            db: database.databaseName,
            pingMs: Date.now() - t0,
          };
        }, true);
        sendJson(res, 200, {
          ok: true,
          provider: 'mongodb',
          ...healthResult,
        });
        return;
      }
      sendJson(res, 400, { ok: false, error: 'Unsupported GET action' });
      return;
    }

    if (req.method !== 'POST') {
      sendJson(res, 405, { ok: false, error: 'Method not allowed' });
      return;
    }

    const body = await readJsonBody(req);
    const action = String(body?.action || '').trim();

    if (action === 'batchSync') {
      const payload = await runMongoOp(async (database) => {
        const tStart = Date.now();
        const queries = Array.isArray(body?.queries) ? body.queries.slice(0, 32) : [];
        const cacheStore = getQueryCacheStore();
        if (cacheStore.size > 200) {
          cacheStore.clear();
        }
        let cacheHits = 0;

        const entries = await Promise.all(
          queries.map(async (q) => {
            const ttlMs = getSyncCacheTtlMs(q);
            const cacheKey = ttlMs > 0 ? buildSyncCacheKey(q) : '';
            const now = Date.now();
            if (cacheKey) {
              const hit = cacheStore.get(cacheKey);
              if (hit && hit.expiresAt > now) {
                cacheHits += 1;
                return [q.key, { ok: true, data: hit.data }];
              }
            }

            const qt0 = Date.now();
            try {
              const data = await runSingleSyncQuery(database, q);
              if (cacheKey) {
                cacheStore.set(cacheKey, {
                  collection: q.collection,
                  data,
                  expiresAt: Date.now() + ttlMs,
                });
              }
              if (!(q.collection === 'system' && q.docId === 'dbMetrics')) {
                recordWebDbOp({
                  kind: 'read',
                  collectionName: q.collection,
                  opName: 'sync',
                  count: 1,
                  latencyMs: Date.now() - qt0,
                });
              }
              return [q.key, { ok: true, data }];
            } catch (err) {
              if (isTransientMongoError(err)) {
                throw err;
              }
              recordWebDbOp({
                kind: 'read',
                collectionName: q.collection,
                opName: 'sync',
                latencyMs: Date.now() - qt0,
                isError: true,
              });
              return [q.key, { ok: false, error: err.message }];
            }
          })
        );
        await flushWebDbMetrics(database, false);
        return {
          ok: true,
          results: Object.fromEntries(entries),
          cacheHits,
          syncedAt: Date.now(),
          durationMs: Date.now() - tStart,
        };
      }, true);
      sendJson(res, 200, payload);
      return;
    }

    if (action === 'dbSnapshot') {
      const snapPayload = await runMongoOp(async (database) => {
        const t0 = Date.now();
        await flushWebDbMetrics(database, true);
        await database.command({ ping: 1 });
        const pingMs = Date.now() - t0;

        const [dbStatsRaw, metricsRaw, atlasCloud, ...colCounts] = await Promise.all([
          database.stats().catch(() => null),
          database.collection('system').findOne({ _id: 'dbMetrics' }).catch(() => null),
          fetchAtlasClusterTelemetry().catch((err) => ({
            available: false,
            reason: err?.message || 'Atlas telemetry error',
          })),
          ...Array.from(ALLOWED_COLLECTIONS).map(async (colName) => {
            try {
              const count = await database.collection(colName).countDocuments({});
              return { name: colName, count };
            } catch {
              return { name: colName, count: 0 };
            }
          }),
        ]);

        let serverStatus = { available: false };
        try {
          const srv = await database.admin().command({ serverStatus: 1 });
          serverStatus = {
            available: true,
            opcounters: srv.opcounters || {},
            connections: srv.connections || null,
            uptimeSeconds: srv.uptime || 0,
            version: srv.version || '',
          };
        } catch (srvErr) {
          serverStatus = {
            available: false,
            reason: srvErr?.codeName || srvErr?.message || 'Restricted by cluster tier',
          };
        }

        return {
          ok: true,
          pingMs,
          dbStats: dbStatsRaw
            ? {
                db: dbStatsRaw.db || database.databaseName,
                collections: dbStatsRaw.collections || 0,
                objects: dbStatsRaw.objects || 0,
                avgObjSize: Math.round(dbStatsRaw.avgObjSize || 0),
                dataSize: dbStatsRaw.dataSize || 0,
                storageSize: dbStatsRaw.storageSize || 0,
                indexes: dbStatsRaw.indexes || 0,
                indexSize: dbStatsRaw.indexSize || 0,
              }
            : null,
          serverStatus,
          atlasCloud,
          collections: colCounts.sort((a, b) => b.count - a.count),
          metrics: normalizeDoc(metricsRaw),
          fetchedAt: new Date().toISOString(),
        };
      }, true);
      sendJson(res, 200, snapPayload);
      return;
    }

    const database = await getDatabase(false);

    if (action === 'resetDbMetrics') {
      const buf = getWebMetricsBuffer();
      buf.reads = 0;
      buf.writes = 0;
      buf.errors = 0;
      buf.byCol = {};
      buf.byDay = {};
      buf.byHour = {};
      buf.recentOps = [];
      const emptyStats = {
        _id: 'dbMetrics',
        id: 'dbMetrics',
        bot: { readsTotal: 0, writesTotal: 0, errorsTotal: 0, daily: {}, hourlyByDate: {}, byCollection: {} },
        web: { readsTotal: 0, writesTotal: 0, errorsTotal: 0, daily: {}, hourlyByDate: {}, byCollection: {} },
        recentOps: [],
        updatedAt: new Date().toISOString(),
        _syncedMs: Date.now(),
      };
      await database.collection('system').replaceOne({ _id: 'dbMetrics' }, emptyStats, { upsert: true });
      sendJson(res, 200, { ok: true });
      return;
    }

    if (action === 'getDoc') {
      const qt0 = Date.now();
      const colName = assertAllowedCollection(body.collection);
      const docId = String(body.docId || '').trim();
      if (!docId) {
        sendJson(res, 400, { ok: false, error: 'docId wajib diisi' });
        return;
      }
      const raw = await database.collection(colName).findOne({ _id: docId });
      if (!(colName === 'system' && docId === 'dbMetrics')) {
        recordWebDbOp({ kind: 'read', collectionName: colName, opName: 'getDoc', count: 1, latencyMs: Date.now() - qt0 });
      }
      sendJson(res, 200, { ok: true, data: normalizeDoc(raw) });
      return;
    }

    if (action === 'createDoc') {
      const qt0 = Date.now();
      const colName = assertAllowedCollection(body.collection);
      const cleanData = resolveFieldSentinels(body.data || {});
      const id = String(cleanData.id || `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
      const nowIso = new Date().toISOString();
      const retentionFields = EXPIRING_COLLECTIONS.has(colName) ? computeRetentionWindow(cleanData) : {};
      await database.collection(colName).replaceOne(
        { _id: id },
        {
          ...cleanData,
          ...retentionFields,
          _id: id,
          id,
          createdAt: retentionFields.createdAt || cleanData.createdAt || nowIso,
          _serverSyncedAt: nowIso,
          _syncedMs: Date.now(),
        },
        { upsert: true }
      );
      invalidateQueryCache(colName);
      recordWebDbOp({ kind: 'write', collectionName: colName, opName: 'create', count: 1, latencyMs: Date.now() - qt0 });
      await flushWebDbMetrics(database, true);
      sendJson(res, 200, { ok: true, id });
      return;
    }

    if (action === 'setDoc') {
      const qt0 = Date.now();
      const colName = assertAllowedCollection(body.collection);
      const docId = String(body.docId || '').trim();
      if (!docId) {
        sendJson(res, 400, { ok: false, error: 'docId wajib diisi' });
        return;
      }
      const ops = compileMergeUpdate(body.data || {});
      const nowIso = new Date().toISOString();
      ops.$set.id = docId;
      ops.$set._serverSyncedAt = nowIso;
      ops.$set._syncedMs = Date.now();

      const setOnInsert = {};
      if (EXPIRING_COLLECTIONS.has(colName)) {
        const ret = computeRetentionWindow(body.data || {});
        const hasExplicitExp =
          (typeof ops.$set.expiresAtMs === 'number' && ops.$set.expiresAtMs > 0) || Boolean(ops.$set.expiresAt);
        if (hasExplicitExp) {
          ops.$set.expiresAtMs = ret.expiresAtMs;
          ops.$set.expiresAt = ret.expiresAt;
          ops.$set.expireAt = ret.expireAt;
          if (!ops.$set.createdAt) {
            setOnInsert.createdAt = ret.createdAt;
          }
        } else {
          if (!ops.$set.createdAt) setOnInsert.createdAt = ret.createdAt;
          setOnInsert.expiresAtMs = ret.expiresAtMs;
          setOnInsert.expiresAt = ret.expiresAt;
          setOnInsert.expireAt = ret.expireAt;
        }
      }

      await executeSafeMergeUpdate(database.collection(colName), docId, ops, setOnInsert, true);
      invalidateQueryCache(colName);
      if (!(colName === 'system' && docId === 'dbMetrics')) {
        recordWebDbOp({ kind: 'write', collectionName: colName, opName: 'set', count: 1, latencyMs: Date.now() - qt0 });
        await flushWebDbMetrics(database, true);
      }
      sendJson(res, 200, { ok: true, id: docId });
      return;
    }

    if (action === 'updateDoc') {
      const qt0 = Date.now();
      const colName = assertAllowedCollection(body.collection);
      const docId = String(body.docId || '').trim();
      if (!docId) {
        sendJson(res, 400, { ok: false, error: 'docId wajib diisi' });
        return;
      }
      const ops = compileMergeUpdate(body.patch || {});
      const nowIso = new Date().toISOString();
      ops.$set.id = docId;
      ops.$set._serverSyncedAt = nowIso;
      ops.$set._syncedMs = Date.now();
      await executeSafeMergeUpdate(database.collection(colName), docId, ops, {}, false);
      invalidateQueryCache(colName);
      if (!(colName === 'system' && docId === 'dbMetrics')) {
        recordWebDbOp({ kind: 'write', collectionName: colName, opName: 'update', count: 1, latencyMs: Date.now() - qt0 });
        await flushWebDbMetrics(database, true);
      }
      sendJson(res, 200, { ok: true, id: docId });
      return;
    }

    if (action === 'deleteDoc') {
      const qt0 = Date.now();
      const colName = assertAllowedCollection(body.collection);
      const docId = String(body.docId || '').trim();
      if (!docId) {
        sendJson(res, 400, { ok: false, error: 'docId wajib diisi' });
        return;
      }
      await database.collection(colName).deleteOne({ _id: docId });
      invalidateQueryCache(colName);
      recordWebDbOp({ kind: 'write', collectionName: colName, opName: 'delete', count: 1, latencyMs: Date.now() - qt0 });
      await flushWebDbMetrics(database, true);
      sendJson(res, 200, { ok: true, id: docId });
      return;
    }

    if (action === 'queueBotOutbox') {
      const qt0 = Date.now();
      const cleanPayload = resolveFieldSentinels(body.payload || {});
      const type = String(body.type || '').trim();
      if (!type) {
        sendJson(res, 400, { ok: false, error: 'type outbox wajib diisi' });
        return;
      }
      const id = `outbox-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const nowIso = new Date().toISOString();
      await database.collection('botOutbox').insertOne({
        _id: id,
        id,
        type,
        payload: cleanPayload,
        status: 'pending',
        createdAt: nowIso,
        _serverSyncedAt: nowIso,
        _syncedMs: Date.now(),
      });
      recordWebDbOp({ kind: 'write', collectionName: 'botOutbox', opName: `outbox:${type}`, count: 1, latencyMs: Date.now() - qt0 });
      await flushWebDbMetrics(database, true);
      sendJson(res, 200, { ok: true, id });
      return;
    }

    sendJson(res, 400, { ok: false, error: `Unknown action: ${action}` });
  } catch (err) {
    if (isTransientMongoError(err)) {
      await resetDatabaseConnection();
    }
    const code = err?.code || 'MONGODB_ERROR';
    const status = code === 'MONGODB_NOT_CONFIGURED' ? 503 : code === 'INVALID_COLLECTION' ? 400 : 500;
    sendJson(res, status, {
      ok: false,
      code,
      error: err?.message || 'Gagal berkomunikasi dengan MongoDB.',
    });
  }
}
