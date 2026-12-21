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

function getMongoConfig() {
  const uri = String(process.env.MONGODB_URI || '').trim();
  const dbName = String(process.env.MONGODB_DB_NAME || 'amphoreus').trim() || 'amphoreus';
  return { uri, dbName };
}

async function getDatabase() {
  const { uri, dbName } = getMongoConfig();
  if (!uri) {
    const err = new Error(
      'MONGODB_URI belum diatur pada environment server (Vercel Environment Variables atau file .env).'
    );
    err.code = 'MONGODB_NOT_CONFIGURED';
    throw err;
  }

  if (!globalThis.__amphoreusMongoPromise) {
    const client = new MongoClient(uri, {
      maxPoolSize: 15,
      minPoolSize: 1,
      serverSelectionTimeoutMS: 10000,
    });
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
          ]).catch(() => {});
        }
        return database;
      })
      .catch((err) => {
        globalThis.__amphoreusMongoPromise = null;
        throw err;
      });
  }

  return globalThis.__amphoreusMongoPromise;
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

function normalizeDoc(raw) {
  if (!raw) return null;
  const copy = { ...raw };
  const id = String(copy._id ?? copy.id ?? '');
  delete copy._id;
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

async function runSingleSyncQuery(database, item) {
  const colName = assertAllowedCollection(item.collection);
  const col = database.collection(colName);

  if (item.type === 'doc') {
    const docId = String(item.docId || '').trim();
    if (!docId) return null;
    const raw = await col.findOne({ _id: docId });
    return normalizeDoc(raw);
  }

  if (item.type === 'where') {
    if (!item.field || item.value === undefined || item.value === null || item.value === '') {
      return [];
    }
    const filter = buildWhereFilter(item.field, item.op || '==', item.value);
    const docs = await col.find(filter).toArray();
    return docs.map((d) => ({ ...normalizeDoc(d), _hasPendingWrites: false }));
  }

  let cursor = col.find({});
  if (item.sortField) {
    const key = item.sortField === 'id' ? '_id' : item.sortField;
    cursor = cursor.sort({ [key]: String(item.sortDir || 'desc').toLowerCase() === 'asc' ? 1 : -1 });
  }
  const docs = await cursor.toArray();
  return docs.map((d) => normalizeDoc(d));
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
        const t0 = Date.now();
        const database = await getDatabase();
        await database.command({ ping: 1 });
        sendJson(res, 200, {
          ok: true,
          provider: 'mongodb',
          db: database.databaseName,
          pingMs: Date.now() - t0,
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
    const database = await getDatabase();

    if (action === 'batchSync') {
      const queries = Array.isArray(body?.queries) ? body.queries.slice(0, 32) : [];
      const entries = await Promise.all(
        queries.map(async (q) => {
          try {
            const data = await runSingleSyncQuery(database, q);
            return [q.key, { ok: true, data }];
          } catch (err) {
            return [q.key, { ok: false, error: err.message }];
          }
        })
      );
      sendJson(res, 200, {
        ok: true,
        results: Object.fromEntries(entries),
        syncedAt: Date.now(),
      });
      return;
    }

    if (action === 'getDoc') {
      const colName = assertAllowedCollection(body.collection);
      const docId = String(body.docId || '').trim();
      if (!docId) {
        sendJson(res, 400, { ok: false, error: 'docId wajib diisi' });
        return;
      }
      const raw = await database.collection(colName).findOne({ _id: docId });
      sendJson(res, 200, { ok: true, data: normalizeDoc(raw) });
      return;
    }

    if (action === 'createDoc') {
      const colName = assertAllowedCollection(body.collection);
      const cleanData = resolveFieldSentinels(body.data || {});
      const id = String(cleanData.id || `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
      const nowIso = new Date().toISOString();
      await database.collection(colName).replaceOne(
        { _id: id },
        {
          ...cleanData,
          _id: id,
          id,
          createdAt: cleanData.createdAt || nowIso,
          _serverSyncedAt: nowIso,
          _syncedMs: Date.now(),
        },
        { upsert: true }
      );
      sendJson(res, 200, { ok: true, id });
      return;
    }

    if (action === 'setDoc') {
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
      const updateDoc = {};
      if (Object.keys(ops.$set).length > 0) updateDoc.$set = ops.$set;
      if (Object.keys(ops.$inc).length > 0) updateDoc.$inc = ops.$inc;
      if (Object.keys(ops.$unset).length > 0) updateDoc.$unset = ops.$unset;
      await database.collection(colName).updateOne({ _id: docId }, updateDoc, { upsert: true });
      sendJson(res, 200, { ok: true, id: docId });
      return;
    }

    if (action === 'updateDoc') {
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
      const updateDoc = {};
      if (Object.keys(ops.$set).length > 0) updateDoc.$set = ops.$set;
      if (Object.keys(ops.$inc).length > 0) updateDoc.$inc = ops.$inc;
      if (Object.keys(ops.$unset).length > 0) updateDoc.$unset = ops.$unset;
      await database.collection(colName).updateOne({ _id: docId }, updateDoc);
      sendJson(res, 200, { ok: true, id: docId });
      return;
    }

    if (action === 'deleteDoc') {
      const colName = assertAllowedCollection(body.collection);
      const docId = String(body.docId || '').trim();
      if (!docId) {
        sendJson(res, 400, { ok: false, error: 'docId wajib diisi' });
        return;
      }
      await database.collection(colName).deleteOne({ _id: docId });
      sendJson(res, 200, { ok: true, id: docId });
      return;
    }

    if (action === 'queueBotOutbox') {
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
      sendJson(res, 200, { ok: true, id });
      return;
    }

    sendJson(res, 400, { ok: false, error: `Unknown action: ${action}` });
  } catch (err) {
    const code = err?.code || 'MONGODB_ERROR';
    const status = code === 'MONGODB_NOT_CONFIGURED' ? 503 : code === 'INVALID_COLLECTION' ? 400 : 500;
    sendJson(res, status, {
      ok: false,
      code,
      error: err?.message || 'Gagal berkomunikasi dengan MongoDB.',
    });
  }
}
