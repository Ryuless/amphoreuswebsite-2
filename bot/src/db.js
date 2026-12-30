import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { MongoClient } from 'mongodb';

const BOT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ENV_FILE_NAMES = [
  '.env',
  '.env.local',
  '.env.production',
  'bot.env',
  'config.env',
  'mongo.env',
  'env.txt',
  'env.txt.txt',
  '.env.txt',
  'env',
];

function loadEnvFiles() {
  const dirs = Array.from(
    new Set([process.cwd(), BOT_ROOT, path.join(BOT_ROOT, 'src'), path.join(BOT_ROOT, 'bot')])
  );
  const foundFiles = [];
  const seenPaths = new Set();

  const tryReadEnv = (fullPath) => {
    if (seenPaths.has(fullPath)) return;
    if (!fs.existsSync(fullPath) || !fs.statSync(fullPath).isFile()) return;
    seenPaths.add(fullPath);
    foundFiles.push(fullPath);
    try {
      const raw = fs.readFileSync(fullPath, 'utf8').replace(/^\uFEFF/, '');
      const parsed = dotenv.parse(raw);
      for (const [k, v] of Object.entries(parsed)) {
        const cleanKey = String(k || '').trim();
        if (cleanKey && !process.env[cleanKey] && v !== '') {
          process.env[cleanKey] = String(v).trim();
        }
      }
    } catch {
      dotenv.config({ path: fullPath });
    }
  };

  for (const dir of dirs) {
    for (const fileName of ENV_FILE_NAMES) {
      tryReadEnv(path.join(dir, fileName));
    }
    try {
      if (fs.existsSync(dir)) {
        for (const entry of fs.readdirSync(dir)) {
          const lower = entry.toLowerCase();
          if (lower === '.env.example' || lower === 'env.example') continue;
          if (lower.endsWith('.env') || /^(\.?env)(\.|$)/i.test(lower)) {
            tryReadEnv(path.join(dir, entry));
          }
        }
      }
    } catch {
      // Ignore unreadable directory entries
    }
  }
  return foundFiles;
}

const detectedEnvFiles = loadEnvFiles();

function resolveMongoUri() {
  return String(
    process.env.MONGODB_URI || process.env.MONGO_URI || process.env.MONGODB_URL || ''
  ).trim();
}

const MONGO_DB_NAME = String(process.env.MONGODB_DB_NAME || 'amphoreus').trim() || 'amphoreus';

let client = null;
let connectPromise = null;

function ensureMongoClient() {
  if (client) return client;
  const uri = resolveMongoUri();
  if (!uri) {
    const envList = detectedEnvFiles.length > 0 ? detectedEnvFiles.join(', ') : 'none found';
    let cwdEntries = [];
    try {
      cwdEntries = fs.readdirSync(process.cwd()).filter((n) => n !== 'node_modules').slice(0, 25);
    } catch {
      // Ignore
    }
    throw new Error(
      `Missing MONGODB_URI in "${process.cwd()}" (envFilesLoaded=[${envList}], cwdFiles=[${cwdEntries.join(', ')}]). Create a ".env" file (or "env.txt") inside /home/container/ with MONGODB_URI, or add MONGODB_URI in hosting environment variables.`
      );
  }
  client = new MongoClient(uri, {
    maxPoolSize: 20,
    minPoolSize: 2,
    serverSelectionTimeoutMS: 12000,
  });
  return client;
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
  const hourRaw = JAK_HOUR_FMT.format(now).slice(0, 2);
  const hourKey = hourRaw === '24' ? '00' : hourRaw;
  return { dayKey, hourKey };
}

const pendingBotMetrics = {
  reads: 0,
  writes: 0,
  errors: 0,
  latSum: 0,
  latCount: 0,
  lastLatencyMs: 0,
  byCol: new Map(),
  byDay: new Map(),
  byHour: new Map(),
  recentOps: [],
};
let metricsFlushTimer = null;
let metricsFlushInFlight = false;

export async function flushBotDbMetrics() {
  if (metricsFlushInFlight) return;
  if (
    pendingBotMetrics.reads === 0 &&
    pendingBotMetrics.writes === 0 &&
    pendingBotMetrics.errors === 0
  ) {
    return;
  }
  if (metricsFlushTimer) {
    clearTimeout(metricsFlushTimer);
    metricsFlushTimer = null;
  }

  metricsFlushInFlight = true;
  const snapReads = pendingBotMetrics.reads;
  const snapWrites = pendingBotMetrics.writes;
  const snapErrors = pendingBotMetrics.errors;
  const snapLatSum = pendingBotMetrics.latSum;
  const snapLatCount = pendingBotMetrics.latCount;
  const snapLastLat = pendingBotMetrics.lastLatencyMs;
  const snapByCol = new Map(pendingBotMetrics.byCol);
  const snapByDay = new Map(pendingBotMetrics.byDay);
  const snapByHour = new Map(pendingBotMetrics.byHour);
  const snapRecent = pendingBotMetrics.recentOps.splice(0, 12);

  pendingBotMetrics.reads = 0;
  pendingBotMetrics.writes = 0;
  pendingBotMetrics.errors = 0;
  pendingBotMetrics.latSum = 0;
  pendingBotMetrics.latCount = 0;
  pendingBotMetrics.byCol.clear();
  pendingBotMetrics.byDay.clear();
  pendingBotMetrics.byHour.clear();

  try {
    const database = await connectMongoDb();
    const incObj = {};
    if (snapReads > 0) incObj['bot.readsTotal'] = snapReads;
    if (snapWrites > 0) incObj['bot.writesTotal'] = snapWrites;
    if (snapErrors > 0) incObj['bot.errorsTotal'] = snapErrors;

    for (const [col, c] of snapByCol.entries()) {
      if (c.reads > 0) incObj[`bot.byCollection.${col}.reads`] = c.reads;
      if (c.writes > 0) incObj[`bot.byCollection.${col}.writes`] = c.writes;
    }
    for (const [dayKey, d] of snapByDay.entries()) {
      if (d.reads > 0) incObj[`bot.daily.${dayKey}.reads`] = d.reads;
      if (d.writes > 0) incObj[`bot.daily.${dayKey}.writes`] = d.writes;
    }
    for (const [comp, h] of snapByHour.entries()) {
      const [dayKey, hourKey] = comp.split('|');
      if (h.reads > 0) incObj[`bot.hourlyByDate.${dayKey}.${hourKey}.reads`] = h.reads;
      if (h.writes > 0) incObj[`bot.hourlyByDate.${dayKey}.${hourKey}.writes`] = h.writes;
    }

    const avgLat = snapLatCount > 0 ? Math.round(snapLatSum / snapLatCount) : snapLastLat;
    const nowIso = new Date().toISOString();
    const updateDoc = {
      $set: {
        id: 'dbMetrics',
        'bot.lastLatencyMs': snapLastLat,
        'bot.avgLatencyMs': avgLat,
        updatedAt: nowIso,
        _syncedMs: Date.now(),
      },
    };
    if (Object.keys(incObj).length > 0) {
      updateDoc.$inc = incObj;
    }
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
    // Non-blocking metrics flush; avoid retry storms
  } finally {
    metricsFlushInFlight = false;
  }
}

const MAX_BOT_ERROR_LOGS = 60;
const BOT_PROCESS_TOKEN = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
const pendingBotErrors = [];
const pendingBotResolutions = [];
let knownBotErrors = [];
let botErrFlushTimer = null;
let botErrFlushInFlight = false;

function sanitizeBotErrorText(raw, maxLen = 600) {
  const cleaned = String(raw || '')
    .replace(/mongodb(\+srv)?:\/\/[^\s"'`]+@/gi, 'mongodb$1://***@')
    .replace(/\b(Bearer|Bot)\s+[A-Za-z0-9\-_.]{8,}/gi, '$1 ***')
    .trim();
  return cleaned.length > maxLen ? `${cleaned.slice(0, maxLen)}…` : cleaned;
}

function normalizeBotErrorEntry(entry = {}) {
  const nowIso = new Date().toISOString();
  const severity = entry.severity === 'warn' ? 'warn' : 'error';
  const mod = sanitizeBotErrorText(entry.module || 'Bot', 60) || 'Bot';
  const code = sanitizeBotErrorText(entry.code || '', 60);
  const message = sanitizeBotErrorText(entry.message || 'Unknown bot error', 400) || 'Unknown bot error';
  const detail = sanitizeBotErrorText(entry.detail || '', 900);
  const route = sanitizeBotErrorText(entry.route || '', 120);
  const actor = sanitizeBotErrorText(entry.actor || '', 80);
  const fingerprint = `bot|${mod}|${code}|${message.slice(0, 140)}|${route}`;

  return {
    id: `err-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    fingerprint,
    source: 'bot',
    severity,
    module: mod,
    code,
    message,
    detail,
    route,
    actor,
    processToken: BOT_PROCESS_TOKEN,
    count: Math.max(1, Number(entry.count) || 1),
    firstSeenAt: entry.firstSeenAt || nowIso,
    lastSeenAt: entry.lastSeenAt || nowIso,
  };
}

function matchesBotErrorCriteria(entry, matcher) {
  if (!entry || !matcher || typeof matcher !== 'object') return false;
  if (matcher.fingerprint && entry.fingerprint !== matcher.fingerprint) return false;
  if (matcher.source && entry.source !== matcher.source) return false;
  if (matcher.module && entry.module !== matcher.module) return false;
  if (Array.isArray(matcher.modules) && matcher.modules.length > 0 && !matcher.modules.includes(entry.module)) {
    return false;
  }
  if (matcher.code && entry.code !== matcher.code) return false;
  if (Array.isArray(matcher.codes) && matcher.codes.length > 0 && !matcher.codes.includes(entry.code)) return false;
  if (matcher.route && entry.route !== matcher.route) return false;
  if (matcher.excludeCurrentProcess && entry.processToken && entry.processToken === BOT_PROCESS_TOKEN) {
    return false;
  }
  return Boolean(
    matcher.fingerprint ||
      matcher.module ||
      (Array.isArray(matcher.modules) && matcher.modules.length > 0) ||
      matcher.code ||
      (Array.isArray(matcher.codes) && matcher.codes.length > 0) ||
      matcher.route
  );
}

function mergeBotErrorEntries(existingEntries = [], incomingEntries = []) {
  const byFingerprint = new Map();
  for (const item of existingEntries) {
    if (item && item.fingerprint) {
      byFingerprint.set(item.fingerprint, { ...item });
    }
  }
  for (const inc of incomingEntries) {
    if (!inc || !inc.fingerprint) continue;
    const prev = byFingerprint.get(inc.fingerprint);
    if (prev) {
      byFingerprint.set(inc.fingerprint, {
        ...prev,
        severity: inc.severity === 'error' ? 'error' : prev.severity,
        detail: inc.detail || prev.detail,
        actor: inc.actor || prev.actor,
        processToken: inc.processToken || prev.processToken,
        count: (Number(prev.count) || 1) + (Number(inc.count) || 1),
        lastSeenAt: inc.lastSeenAt || new Date().toISOString(),
      });
    } else {
      byFingerprint.set(inc.fingerprint, { ...inc });
    }
  }
  return Array.from(byFingerprint.values())
    .sort((a, b) => String(b.lastSeenAt || '').localeCompare(String(a.lastSeenAt || '')))
    .slice(0, MAX_BOT_ERROR_LOGS);
}

export async function syncBotActiveErrorCache() {
  try {
    const database = await connectMongoDb();
    const existing = await database.collection('system').findOne({ _id: 'errorLogs' });
    const entries = Array.isArray(existing?.entries) ? existing.entries : [];
    knownBotErrors = entries.filter((e) => e && e.source === 'bot');
  } catch {
    // Non-blocking startup cache preload
  }
}

export async function flushBotErrorLogs() {
  if (botErrFlushInFlight || (pendingBotErrors.length === 0 && pendingBotResolutions.length === 0)) return;
  if (botErrFlushTimer) {
    clearTimeout(botErrFlushTimer);
    botErrFlushTimer = null;
  }
  botErrFlushInFlight = true;
  const batchErrors = pendingBotErrors.splice(0, pendingBotErrors.length);
  const batchResolutions = pendingBotResolutions.splice(0, pendingBotResolutions.length);
  try {
    const database = await connectMongoDb();
    const col = database.collection('system');
    const existing = await col.findOne({ _id: 'errorLogs' });
    const existingEntries = Array.isArray(existing?.entries) ? existing.entries : [];
    const merged = mergeBotErrorEntries(existingEntries, batchErrors);
    const filtered =
      batchResolutions.length > 0
        ? merged.filter((entry) => !batchResolutions.some((m) => matchesBotErrorCriteria(entry, m)))
        : merged;

    knownBotErrors = filtered.filter((e) => e && e.source === 'bot');

    const prevSig = JSON.stringify(existingEntries.map((e) => `${e.fingerprint}:${e.count}:${e.lastSeenAt}`));
    const nextSig = JSON.stringify(filtered.map((e) => `${e.fingerprint}:${e.count}:${e.lastSeenAt}`));
    if (prevSig === nextSig) return;

    const nowIso = new Date().toISOString();
    await col.replaceOne(
      { _id: 'errorLogs' },
      {
        _id: 'errorLogs',
        id: 'errorLogs',
        entries: filtered,
        updatedAt: nowIso,
        _syncedMs: Date.now(),
      },
      { upsert: true }
    );
  } catch {
    if (batchErrors.length > 0) {
      const restored = mergeBotErrorEntries(pendingBotErrors, batchErrors).slice(0, 25);
      pendingBotErrors.splice(0, pendingBotErrors.length, ...restored);
    }
    if (batchResolutions.length > 0) {
      pendingBotResolutions.push(...batchResolutions);
    }
  } finally {
    botErrFlushInFlight = false;
  }
}

export function reportBotError(entry = {}) {
  try {
    const normalized = normalizeBotErrorEntry(entry);
    const merged = mergeBotErrorEntries(pendingBotErrors, [normalized]);
    pendingBotErrors.splice(0, pendingBotErrors.length, ...merged.slice(0, 25));
    knownBotErrors = mergeBotErrorEntries(knownBotErrors, [normalized]);
    if (pendingBotErrors.length >= 5) {
      flushBotErrorLogs().catch(() => {});
    } else if (!botErrFlushTimer) {
      botErrFlushTimer = setTimeout(() => {
        botErrFlushTimer = null;
        flushBotErrorLogs().catch(() => {});
      }, 1500);
      if (typeof botErrFlushTimer.unref === 'function') botErrFlushTimer.unref();
    }
  } catch {
    // Non-blocking error capture
  }
}

export function resolveBotError(matcherOrList) {
  try {
    const matchers = (Array.isArray(matcherOrList) ? matcherOrList : [matcherOrList])
      .filter((m) => m && typeof m === 'object')
      .map((m) => ({ source: 'bot', ...m }));
    if (matchers.length === 0) return;

    if (pendingBotErrors.length > 0) {
      const remaining = pendingBotErrors.filter((entry) => !matchers.some((m) => matchesBotErrorCriteria(entry, m)));
      pendingBotErrors.splice(0, pendingBotErrors.length, ...remaining);
    }

    const hasKnown = knownBotErrors.some((entry) => matchers.some((m) => matchesBotErrorCriteria(entry, m)));
    if (!hasKnown) return;

    knownBotErrors = knownBotErrors.filter((entry) => !matchers.some((m) => matchesBotErrorCriteria(entry, m)));
    for (const m of matchers) {
      const sig = JSON.stringify(m);
      if (!pendingBotResolutions.some((p) => JSON.stringify(p) === sig)) {
        pendingBotResolutions.push(m);
      }
    }

    if (pendingBotResolutions.length >= 5) {
      flushBotErrorLogs().catch(() => {});
    } else if (!botErrFlushTimer) {
      botErrFlushTimer = setTimeout(() => {
        botErrFlushTimer = null;
        flushBotErrorLogs().catch(() => {});
      }, 800);
      if (typeof botErrFlushTimer.unref === 'function') botErrFlushTimer.unref();
    }
  } catch {
    // Non-blocking resolution check
  }
}

function recordBotDbOp({ kind = 'read', collectionName = '', opName = 'read', count = 1, latencyMs = 0, isError = false }) {
  if (!collectionName) return;
  const qty = Math.max(1, Number(count) || 1);
  const { dayKey, hourKey } = getJakartaDayHour();
  const safeLat = Math.max(0, Math.round(latencyMs));

  if (isError) {
    pendingBotMetrics.errors += 1;
  } else if (kind === 'write') {
    pendingBotMetrics.writes += qty;
  } else {
    pendingBotMetrics.reads += qty;
  }

  pendingBotMetrics.lastLatencyMs = safeLat;
  pendingBotMetrics.latSum += safeLat;
  pendingBotMetrics.latCount += 1;

  const colEntry = pendingBotMetrics.byCol.get(collectionName) || { reads: 0, writes: 0 };
  if (kind === 'write') colEntry.writes += qty;
  else if (!isError) colEntry.reads += qty;
  pendingBotMetrics.byCol.set(collectionName, colEntry);

  const dayEntry = pendingBotMetrics.byDay.get(dayKey) || { reads: 0, writes: 0 };
  if (kind === 'write') dayEntry.writes += qty;
  else if (!isError) dayEntry.reads += qty;
  pendingBotMetrics.byDay.set(dayKey, dayEntry);

  const hk = `${dayKey}|${hourKey}`;
  const hourEntry = pendingBotMetrics.byHour.get(hk) || { reads: 0, writes: 0 };
  if (kind === 'write') hourEntry.writes += qty;
  else if (!isError) hourEntry.reads += qty;
  pendingBotMetrics.byHour.set(hk, hourEntry);

  if (kind === 'write' || isError || pendingBotMetrics.recentOps.length < 3) {
    pendingBotMetrics.recentOps.unshift({
      source: 'bot',
      op: isError ? 'error' : kind === 'write' ? opName : 'read',
      collection: collectionName,
      detail: `${opName} (${qty})`,
      latencyMs: safeLat,
      at: new Date().toISOString(),
    });
    if (pendingBotMetrics.recentOps.length > 12) {
      pendingBotMetrics.recentOps.length = 12;
    }
  }

  if (pendingBotMetrics.reads + pendingBotMetrics.writes >= 25) {
    flushBotDbMetrics().catch(() => {});
  } else if (!metricsFlushTimer) {
    metricsFlushTimer = setTimeout(() => {
      metricsFlushTimer = null;
      flushBotDbMetrics().catch(() => {});
    }, 30_000);
    if (typeof metricsFlushTimer.unref === 'function') metricsFlushTimer.unref();
  }
}

export const UPLOAD_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
const EXPIRING_COLLECTIONS = new Set(['announcements']);
const PERMANENT_MANUAL_COLLECTIONS = ['events', 'agenda', 'gallery'];
let expiringIndexesReady = false;

function resolveExpiringMs(doc) {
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
    if (Number.isFinite(baseMs) && baseMs > 0) return baseMs + UPLOAD_RETENTION_MS;
  }
  return null;
}

function buildRetentionStamp(input = {}) {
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

export async function connectMongoDb() {
  if (!connectPromise) {
    const activeClient = ensureMongoClient();
    connectPromise = activeClient
      .connect()
      .then(() => {
        const database = activeClient.db(MONGO_DB_NAME);
        if (!expiringIndexesReady) {
          expiringIndexesReady = true;
          Promise.allSettled([
            ...Array.from(EXPIRING_COLLECTIONS).map((colName) =>
              database.collection(colName).createIndex({ expireAt: 1 }, { expireAfterSeconds: 0 })
            ),
            ...PERMANENT_MANUAL_COLLECTIONS.flatMap((colName) => [
              database.collection(colName).dropIndex('expireAt_1').catch(() => {}),
              database
                .collection(colName)
                .updateMany(
                  {
                    $or: [
                      { expireAt: { $exists: true } },
                      { expiresAt: { $exists: true } },
                      { expiresAtMs: { $exists: true } },
                    ],
                  },
                  { $unset: { expireAt: '', expiresAt: '', expiresAtMs: '' } }
                )
                .catch(() => {}),
            ]),
          ]).catch(() => {});
        }
        return database;
      })
      .catch((err) => {
        connectPromise = null;
        throw err;
      });
  }
  return connectPromise;
}

export async function closeMongoDb() {
  await flushBotDbMetrics().catch(() => {});
  connectPromise = null;
  if (client) {
    await client.close().catch(() => {});
  }
}

export const FieldValue = {
  increment(value = 1) {
    return { __mongoOp: 'inc', value: Number(value) || 0 };
  },
  delete() {
    return { __mongoOp: 'unset' };
  },
  serverTimestamp() {
    return { __mongoOp: 'serverTimestamp' };
  },
};

function isPlainObject(val) {
  if (!val || typeof val !== 'object' || Array.isArray(val) || val instanceof Date) return false;
  if (val.__mongoOp) return false;
  const proto = Object.getPrototypeOf(val);
  return proto === Object.prototype || proto === null;
}

function resolveDocForReplace(input) {
  if (input === null || input === undefined) return input;
  if (input && typeof input === 'object' && input.__mongoOp) {
    if (input.__mongoOp === 'serverTimestamp') return new Date().toISOString();
    if (input.__mongoOp === 'inc') return input.value;
    if (input.__mongoOp === 'unset') return undefined;
  }
  if (Array.isArray(input)) {
    return input.filter((v) => v !== undefined).map((v) => resolveDocForReplace(v));
  }
  if (isPlainObject(input)) {
    const out = {};
    for (const [k, v] of Object.entries(input)) {
      if (v === undefined || k === '_id') continue;
      const resolved = resolveDocForReplace(v);
      if (resolved !== undefined) {
        out[k] = resolved;
      }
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
    ops.$set[dotPath] = resolveDocForReplace(val);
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

function normalizeMongoDoc(doc) {
  if (!doc) return null;
  const copy = { ...doc };
  const docId = String(copy._id ?? copy.id ?? '');
  delete copy._id;
  return {
    id: docId,
    ...copy,
  };
}

function makeDocSnapshot(collectionName, docId, data) {
  const cleanId = String(docId ?? data?._id ?? data?.id ?? '');
  const docRef = createDocRef(collectionName, cleanId);
  if (!data) {
    return {
      id: cleanId,
      ref: docRef,
      exists: false,
      data: () => undefined,
    };
  }
  const clean = normalizeMongoDoc(data);
  const resolvedId = clean.id || cleanId;
  return {
    id: resolvedId,
    ref: createDocRef(collectionName, resolvedId),
    exists: true,
    data: () => clean,
  };
}

function buildMongoFilter(filters = []) {
  const mongoQuery = {};
  for (const f of filters) {
    const field = f.field === 'id' ? '_id' : f.field;
    const val = f.value;
    if (f.op === '==') {
      mongoQuery[field] = val;
    } else if (f.op === '!=') {
      mongoQuery[field] = { $ne: val };
    } else if (f.op === '>') {
      mongoQuery[field] = { ...(mongoQuery[field] || {}), $gt: val };
    } else if (f.op === '>=') {
      mongoQuery[field] = { ...(mongoQuery[field] || {}), $gte: val };
    } else if (f.op === '<') {
      mongoQuery[field] = { ...(mongoQuery[field] || {}), $lt: val };
    } else if (f.op === '<=') {
      mongoQuery[field] = { ...(mongoQuery[field] || {}), $lte: val };
    } else if (f.op === 'in') {
      mongoQuery[field] = { $in: Array.isArray(val) ? val : [val] };
    } else if (f.op === 'array-contains') {
      mongoQuery[field] = val;
    }
  }
  return mongoQuery;
}

function stableComparableString(docData) {
  const clone = { ...(docData || {}) };
  delete clone._syncedMs;
  delete clone._serverSyncedAt;
  return JSON.stringify(clone);
}

function createQueryWrapper(collectionName, state = { filters: [], sorts: [], limitVal: null }) {
  const runFind = async () => {
    const t0 = Date.now();
    try {
      const database = await connectMongoDb();
      const col = database.collection(collectionName);
      const filter = buildMongoFilter(state.filters);
      let cursor = col.find(filter);
      if (state.sorts.length > 0) {
        const sortObj = {};
        for (const s of state.sorts) {
          const key = s.field === 'id' ? '_id' : s.field;
          sortObj[key] = s.dir === 'asc' ? 1 : -1;
        }
        cursor = cursor.sort(sortObj);
      }
      if (typeof state.limitVal === 'number' && state.limitVal > 0) {
        cursor = cursor.limit(state.limitVal);
      }
      let rawDocs = await cursor.toArray();
      if (EXPIRING_COLLECTIONS.has(collectionName) && rawDocs.length > 0) {
        const nowMs = Date.now();
        const expiredIds = [];
        rawDocs = rawDocs.filter((raw) => {
          const expMs = resolveExpiringMs(raw);
          if (expMs && expMs <= nowMs) {
            if (raw._id !== undefined) expiredIds.push(raw._id);
            return false;
          }
          return true;
        });
        if (expiredIds.length > 0) {
          col.deleteMany({ _id: { $in: expiredIds } }).catch(() => {});
        }
      }
      recordBotDbOp({ kind: 'read', collectionName, opName: 'find', count: 1, latencyMs: Date.now() - t0 });
      if (collectionName !== 'system') {
        resolveBotError({ module: 'BotMongoQuery', route: `${collectionName}:find` });
      }
      const docs = rawDocs.map((raw) => makeDocSnapshot(collectionName, String(raw._id), raw));
      return {
        docs,
        empty: docs.length === 0,
        size: docs.length,
        forEach: (cb) => docs.forEach(cb),
        docChanges: () => docs.map((d) => ({ type: 'added', doc: d })),
      };
    } catch (err) {
      recordBotDbOp({ kind: 'read', collectionName, opName: 'find', latencyMs: Date.now() - t0, isError: true });
      if (collectionName !== 'system') {
        reportBotError({
          module: 'BotMongoQuery',
          code: err?.code,
          message: err?.message || 'Mongo query failed',
          detail: err?.stack || '',
          route: `${collectionName}:find`,
        });
      }
      throw err;
    }
  };

  return {
    where(field, op, value) {
      return createQueryWrapper(collectionName, {
        ...state,
        filters: [...state.filters, { field, op, value }],
      });
    },
    orderBy(field, dir = 'asc') {
      return createQueryWrapper(collectionName, {
        ...state,
        sorts: [...state.sorts, { field, dir: String(dir || 'asc').toLowerCase() }],
      });
    },
    limit(count) {
      return createQueryWrapper(collectionName, {
        ...state,
        limitVal: Number(count) || null,
      });
    },
    async get() {
      return runFind();
    },
    onSnapshot(onNext, onError) {
      let stopped = false;
      let prevMap = new Map();
      let initialEmitted = false;
      let changeStream = null;
      let pollTimer = null;
      let emitInFlight = false;

      const emitSnapshot = async () => {
        if (stopped || emitInFlight) return;
        emitInFlight = true;
        try {
          const snap = await runFind();
          const nextMap = new Map();
          const changes = [];

          for (const docSnap of snap.docs) {
            const sig = stableComparableString(docSnap.data());
            nextMap.set(docSnap.id, { docSnap, sig });
            if (!initialEmitted) {
              changes.push({ type: 'added', doc: docSnap });
            } else if (!prevMap.has(docSnap.id)) {
              changes.push({ type: 'added', doc: docSnap });
            } else if (prevMap.get(docSnap.id).sig !== sig) {
              changes.push({ type: 'modified', doc: docSnap });
            }
          }

          if (initialEmitted) {
            for (const [oldId, oldEntry] of prevMap.entries()) {
              if (!nextMap.has(oldId)) {
                changes.push({ type: 'removed', doc: oldEntry.docSnap });
              }
            }
          }

          if (!initialEmitted || changes.length > 0) {
            initialEmitted = true;
            prevMap = nextMap;
            onNext({
              docs: snap.docs,
              empty: snap.empty,
              size: snap.size,
              forEach: (cb) => snap.docs.forEach(cb),
              docChanges: () => changes,
            });
          }
        } catch (err) {
          if (onError) onError(err);
        } finally {
          emitInFlight = false;
        }
      };

      const startWatch = async () => {
        await emitSnapshot();
        if (stopped) return;
        try {
          const database = await connectMongoDb();
          const col = database.collection(collectionName);
          changeStream = col.watch([], { fullDocument: 'updateLookup' });
          changeStream.on('change', () => {
            emitSnapshot();
          });
          changeStream.on('error', () => {
            changeStream?.close().catch(() => {});
            changeStream = null;
          });
        } catch {
          // Graceful polling fallback handles non-replica environments automatically
        }
        pollTimer = setInterval(() => {
          emitSnapshot();
        }, 3500);
        if (typeof pollTimer.unref === 'function') pollTimer.unref();
      };

      startWatch();

      return () => {
        stopped = true;
        if (pollTimer) clearInterval(pollTimer);
        if (changeStream) changeStream.close().catch(() => {});
      };
    },
  };
}

function createDocRef(collectionName, docId) {
  const cleanId = String(docId);
  const skipMetrics = collectionName === 'system' && (cleanId === 'dbMetrics' || cleanId === 'errorLogs');
  const skipErrLog = collectionName === 'system' && (cleanId === 'errorLogs' || cleanId === 'dbMetrics');
  return {
    id: cleanId,
    collectionName,
    async get() {
      const t0 = Date.now();
      try {
        const database = await connectMongoDb();
        const raw = await database.collection(collectionName).findOne({ _id: cleanId });
        if (!skipMetrics) {
          recordBotDbOp({ kind: 'read', collectionName, opName: 'get', count: 1, latencyMs: Date.now() - t0 });
        }
        if (!skipErrLog) {
          resolveBotError({ module: 'BotMongoDoc', route: `${collectionName}:${cleanId}:get` });
        }
        return makeDocSnapshot(collectionName, cleanId, raw);
      } catch (err) {
        if (!skipMetrics) {
          recordBotDbOp({ kind: 'read', collectionName, opName: 'get', latencyMs: Date.now() - t0, isError: true });
        }
        if (!skipErrLog) {
          reportBotError({
            module: 'BotMongoDoc',
            code: err?.code,
            message: err?.message || 'Mongo doc get failed',
            detail: err?.stack || '',
            route: `${collectionName}:${cleanId}:get`,
          });
        }
        throw err;
      }
    },
    async set(data, options = {}) {
      const t0 = Date.now();
      try {
        const database = await connectMongoDb();
        const col = database.collection(collectionName);
        if (options?.merge) {
          const ops = compileMergeUpdate(data);
          ops.$set.id = cleanId;
          ops.$set._syncedMs = Date.now();
          const setOnInsert = {};
          if (EXPIRING_COLLECTIONS.has(collectionName)) {
            const ret = buildRetentionStamp(data || {});
            const hasExplicitExp =
              (typeof ops.$set.expiresAtMs === 'number' && ops.$set.expiresAtMs > 0) || Boolean(ops.$set.expiresAt);
            if (hasExplicitExp) {
              ops.$set.expiresAtMs = ret.expiresAtMs;
              ops.$set.expiresAt = ret.expiresAt;
              ops.$set.expireAt = ret.expireAt;
              if (!ops.$set.createdAt) setOnInsert.createdAt = ret.createdAt;
            } else {
              if (!ops.$set.createdAt) setOnInsert.createdAt = ret.createdAt;
              setOnInsert.expiresAtMs = ret.expiresAtMs;
              setOnInsert.expiresAt = ret.expiresAt;
              setOnInsert.expireAt = ret.expireAt;
            }
          }
          await executeSafeMergeUpdate(col, cleanId, ops, setOnInsert, true);
        } else {
          const replacement = resolveDocForReplace(data || {});
          const retention = EXPIRING_COLLECTIONS.has(collectionName) ? buildRetentionStamp(replacement) : {};
          await col.replaceOne(
            { _id: cleanId },
            {
              ...replacement,
              ...retention,
              _id: cleanId,
              id: cleanId,
              _syncedMs: Date.now(),
            },
            { upsert: true }
          );
        }
        if (!skipMetrics) {
          recordBotDbOp({ kind: 'write', collectionName, opName: 'set', count: 1, latencyMs: Date.now() - t0 });
        }
        if (!skipErrLog) {
          resolveBotError({ module: 'BotMongoDoc', route: `${collectionName}:${cleanId}:set` });
        }
      } catch (err) {
        if (!skipMetrics) {
          recordBotDbOp({ kind: 'write', collectionName, opName: 'set', latencyMs: Date.now() - t0, isError: true });
        }
        if (!skipErrLog) {
          reportBotError({
            module: 'BotMongoDoc',
            code: err?.code,
            message: err?.message || 'Mongo doc set failed',
            detail: err?.stack || '',
            route: `${collectionName}:${cleanId}:set`,
          });
        }
        throw err;
      }
    },
    async update(patch) {
      const t0 = Date.now();
      try {
        const database = await connectMongoDb();
        const col = database.collection(collectionName);
        const ops = compileMergeUpdate(patch);
        ops.$set.id = cleanId;
        ops.$set._syncedMs = Date.now();
        await executeSafeMergeUpdate(col, cleanId, ops, {}, true);
        if (!skipMetrics) {
          recordBotDbOp({ kind: 'write', collectionName, opName: 'update', count: 1, latencyMs: Date.now() - t0 });
        }
        if (!skipErrLog) {
          resolveBotError({ module: 'BotMongoDoc', route: `${collectionName}:${cleanId}:update` });
        }
      } catch (err) {
        if (!skipMetrics) {
          recordBotDbOp({ kind: 'write', collectionName, opName: 'update', latencyMs: Date.now() - t0, isError: true });
        }
        if (!skipErrLog) {
          reportBotError({
            module: 'BotMongoDoc',
            code: err?.code,
            message: err?.message || 'Mongo doc update failed',
            detail: err?.stack || '',
            route: `${collectionName}:${cleanId}:update`,
          });
        }
        throw err;
      }
    },
    async delete() {
      const t0 = Date.now();
      try {
        const database = await connectMongoDb();
        await database.collection(collectionName).deleteOne({ _id: cleanId });
        if (!skipMetrics) {
          recordBotDbOp({ kind: 'write', collectionName, opName: 'delete', count: 1, latencyMs: Date.now() - t0 });
        }
        if (!skipErrLog) {
          resolveBotError({ module: 'BotMongoDoc', route: `${collectionName}:${cleanId}:delete` });
        }
      } catch (err) {
        if (!skipMetrics) {
          recordBotDbOp({ kind: 'write', collectionName, opName: 'delete', latencyMs: Date.now() - t0, isError: true });
        }
        if (!skipErrLog) {
          reportBotError({
            module: 'BotMongoDoc',
            code: err?.code,
            message: err?.message || 'Mongo doc delete failed',
            detail: err?.stack || '',
            route: `${collectionName}:${cleanId}:delete`,
          });
        }
        throw err;
      }
    },
    onSnapshot(onNext, onError) {
      let stopped = false;
      let lastSig = null;
      let changeStream = null;
      let pollTimer = null;

      const emitDoc = async () => {
        if (stopped) return;
        const t0 = Date.now();
        try {
          const database = await connectMongoDb();
          const raw = await database.collection(collectionName).findOne({ _id: cleanId });
          if (!skipMetrics) {
            recordBotDbOp({ kind: 'read', collectionName, opName: 'watch', count: 1, latencyMs: Date.now() - t0 });
          }
          if (!skipErrLog) {
            resolveBotError({ module: 'BotMongoWatch', route: `${collectionName}:${cleanId}:watch` });
          }
          const snap = makeDocSnapshot(collectionName, cleanId, raw);
          const nextSig = snap.exists ? stableComparableString(snap.data()) : '__MISSING__';
          if (nextSig !== lastSig) {
            lastSig = nextSig;
            onNext(snap);
          }
        } catch (err) {
          if (!skipMetrics) {
            recordBotDbOp({ kind: 'read', collectionName, opName: 'watch', latencyMs: Date.now() - t0, isError: true });
          }
          if (!skipErrLog) {
            reportBotError({
              module: 'BotMongoWatch',
              severity: 'warn',
              code: err?.code,
              message: err?.message || 'Mongo watch poll failed',
              route: `${collectionName}:${cleanId}:watch`,
            });
          }
          if (onError) onError(err);
        }
      };

      const startWatch = async () => {
        await emitDoc();
        if (stopped) return;
        try {
          const database = await connectMongoDb();
          const col = database.collection(collectionName);
          changeStream = col.watch([{ $match: { 'documentKey._id': cleanId } }]);
          changeStream.on('change', () => {
            emitDoc();
          });
          changeStream.on('error', () => {
            changeStream?.close().catch(() => {});
            changeStream = null;
          });
        } catch {
          // Polling safety timer covers transient/standalone cases
        }
        pollTimer = setInterval(() => {
          emitDoc();
        }, 4000);
        if (typeof pollTimer.unref === 'function') pollTimer.unref();
      };

      startWatch();

      return () => {
        stopped = true;
        if (pollTimer) clearInterval(pollTimer);
        if (changeStream) changeStream.close().catch(() => {});
      };
    },
  };
}

let txQueue = Promise.resolve();

export const db = {
  collection(name) {
    const queryWrapper = createQueryWrapper(name);
    return {
      ...queryWrapper,
      doc(docId) {
        return createDocRef(name, docId);
      },
      async add(data) {
        const genId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        const ref = createDocRef(name, genId);
        await ref.set(data || {});
        return ref;
      },
    };
  },
  batch() {
    const ops = [];
    return {
      set(docRef, data, options = {}) {
        ops.push({ type: 'set', docRef, data, options });
      },
      update(docRef, patch) {
        ops.push({ type: 'update', docRef, data: patch });
      },
      delete(docRef) {
        ops.push({ type: 'delete', docRef });
      },
      async commit() {
        for (const op of ops) {
          if (op.type === 'set') await op.docRef.set(op.data, op.options);
          else if (op.type === 'update') await op.docRef.update(op.data);
          else if (op.type === 'delete') await op.docRef.delete();
        }
      },
    };
  },
  async runTransaction(fn) {
    const run = async () => {
      const stagedOps = [];
      const tx = {
        async get(docRef) {
          return docRef.get();
        },
        set(docRef, data, options = {}) {
          stagedOps.push({ type: 'set', docRef, data, options });
        },
        update(docRef, patch) {
          stagedOps.push({ type: 'update', docRef, data: patch });
        },
        delete(docRef) {
          stagedOps.push({ type: 'delete', docRef });
        },
      };
      const result = await fn(tx);
      for (const op of stagedOps) {
        if (op.type === 'set') await op.docRef.set(op.data, op.options);
        else if (op.type === 'update') await op.docRef.update(op.data);
        else if (op.type === 'delete') await op.docRef.delete();
      }
      return result;
    };

    const next = txQueue.then(run, run);
    txQueue = next.catch(() => {});
    return next;
  },
};

export const GOD_TIERS = ['Primodial', 'Titan', 'Olimpus', 'Demigod'];

export const DEFAULT_AMPHOREUS_ROLE_IDS = {
  GOD: '1518990158748319855',
  Primodial: '1518990717094072512',
  Titan: '1518991354900779049',
  Olimpus: '1518991596702531584',
  Demigod: '1519005460534005852',
};

export const TIER_ORDER = {
  Primodial: 1,
  Titan: 2,
  Olimpus: 3,
  Demigod: 4,
  Mortal: 5,
};

function normalizeRoleTokens(roleName = '') {
  return String(roleName)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function roleMatchesKeyword(roleName, keyword) {
  const clean = normalizeRoleTokens(roleName);
  if (!clean) return false;
  if (keyword === 'GOD') {
    if (clean.includes('inactive god') || clean.includes('godling')) return false;
    return /\bgod\b/.test(clean);
  }
  if (keyword === 'Primodial') return /\bprimodial\b|\bprimordial\b/.test(clean);
  if (keyword === 'Titan') return /\btitan\b/.test(clean);
  if (keyword === 'Olimpus') return /\bolimpus\b|\bolympus\b/.test(clean);
  if (keyword === 'Demigod') return /\bdemigod\b/.test(clean);
  return clean === keyword.toLowerCase();
}

/**
 * Resolves a member's GOD badge status & hierarchy tier (highest to lowest):
 * Primodial -> Titan -> Olimpus -> Demigod -> Mortal
 * Works identically for discord.js GuildMember caches AND raw REST role arrays.
 */
export function resolveGodIdentityFromRoleList(roleEntries = [], dynamicRoles = {}, isGuildOwner = false) {
  const list = Array.isArray(roleEntries) ? roleEntries.filter(Boolean) : [];
  const hasRoleId = (targetId) => Boolean(targetId && list.some((r) => r.id === targetId));

  const godRoleId = dynamicRoles.GOD || process.env.ROLE_GOD_ID || DEFAULT_AMPHOREUS_ROLE_IDS.GOD;
  const hasGodRole = Boolean(
    hasRoleId(godRoleId) || list.some((role) => roleMatchesKeyword(role.name, 'GOD'))
  );

  const roleMappings = [
    { tier: 'Primodial', id: dynamicRoles.Primodial || process.env.ROLE_PRIMODIAL_ID || DEFAULT_AMPHOREUS_ROLE_IDS.Primodial },
    { tier: 'Titan', id: dynamicRoles.Titan || process.env.ROLE_TITAN_ID || DEFAULT_AMPHOREUS_ROLE_IDS.Titan },
    { tier: 'Olimpus', id: dynamicRoles.Olimpus || process.env.ROLE_OLIMPUS_ID || DEFAULT_AMPHOREUS_ROLE_IDS.Olimpus },
    { tier: 'Demigod', id: dynamicRoles.Demigod || process.env.ROLE_DEMIGOD_ID || DEFAULT_AMPHOREUS_ROLE_IDS.Demigod },
  ];

  for (const mapping of roleMappings) {
    if (hasRoleId(mapping.id) || list.some((role) => roleMatchesKeyword(role.name, mapping.tier))) {
      return { tier: mapping.tier, hasGodRole, isGod: true };
    }
  }

  if (isGuildOwner) {
    return { tier: 'Primodial', hasGodRole: true, isGod: true };
  }

  if (hasGodRole) {
    return { tier: 'Demigod', hasGodRole: true, isGod: true };
  }

  return { tier: 'Mortal', hasGodRole: false, isGod: false };
}

export function resolveMemberGodIdentity(member, dynamicRoles = {}) {
  const cache = member?.roles?.cache;
  if (!cache) {
    return { tier: 'Mortal', hasGodRole: false, isGod: false };
  }
  const roleEntries = [...cache.values()].filter((r) => r.name !== '@everyone');
  const isGuildOwner = Boolean(member.guild && member.id === member.guild.ownerId);
  return resolveGodIdentityFromRoleList(roleEntries, dynamicRoles, isGuildOwner);
}

export function resolveGodTierFromMember(member, dynamicRoles = {}) {
  return resolveMemberGodIdentity(member, dynamicRoles).tier;
}

export function isGodMember(member, dynamicRoles = {}) {
  return GOD_TIERS.includes(resolveGodTierFromMember(member, dynamicRoles));
}

export function isHighGodMember(member, dynamicRoles = {}) {
  const tier = resolveGodTierFromMember(member, dynamicRoles);
  return tier === 'Primodial' || tier === 'Titan';
}

export function computeLevelFromXp(xp) {
  return Math.max(1, Math.floor(Math.sqrt(Math.max(0, xp) / 25)) + 1);
}
