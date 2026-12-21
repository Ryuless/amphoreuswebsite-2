import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { MongoClient } from 'mongodb';

const BOT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ENV_FILE_NAMES = ['.env', '.env.local', 'bot.env', 'config.env', 'env.txt', '.env.txt', 'env'];

function loadEnvFiles() {
  const dirs = Array.from(new Set([process.cwd(), BOT_ROOT, path.join(BOT_ROOT, 'src')]));
  for (const dir of dirs) {
    for (const fileName of ENV_FILE_NAMES) {
      const fullPath = path.join(dir, fileName);
      if (!fs.existsSync(fullPath) || !fs.statSync(fullPath).isFile()) continue;
      try {
        const raw = fs.readFileSync(fullPath, 'utf8').replace(/^\uFEFF/, '');
        const parsed = dotenv.parse(raw);
        for (const [k, v] of Object.entries(parsed)) {
          if (!process.env[k] && v !== '') {
            process.env[k] = v;
          }
        }
      } catch {
        dotenv.config({ path: fullPath });
      }
    }
  }
}

loadEnvFiles();

const MONGO_URI = String(process.env.MONGODB_URI || '').trim();
const MONGO_DB_NAME = String(process.env.MONGODB_DB_NAME || 'amphoreus').trim() || 'amphoreus';

if (!MONGO_URI) {
  throw new Error(
    `Missing MONGODB_URI in "${process.cwd()}". Set MONGODB_URI in bot/.env or hosting environment variables.`
  );
}

const client = new MongoClient(MONGO_URI, {
  maxPoolSize: 20,
  minPoolSize: 2,
  serverSelectionTimeoutMS: 12000,
});

let connectPromise = null;

export async function connectMongoDb() {
  if (!connectPromise) {
    connectPromise = client
      .connect()
      .then(() => {
        const database = client.db(MONGO_DB_NAME);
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
  connectPromise = null;
  await client.close().catch(() => {});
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

function makeDocSnapshot(docId, data) {
  if (!data) {
    return {
      id: docId,
      exists: false,
      data: () => undefined,
    };
  }
  const clean = normalizeMongoDoc(data);
  return {
    id: clean.id || docId,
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
    const rawDocs = await cursor.toArray();
    const docs = rawDocs.map((raw) => makeDocSnapshot(String(raw._id), raw));
    return {
      docs,
      empty: docs.length === 0,
      size: docs.length,
      docChanges: () => docs.map((d) => ({ type: 'added', doc: d })),
    };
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
  return {
    id: cleanId,
    collectionName,
    async get() {
      const database = await connectMongoDb();
      const raw = await database.collection(collectionName).findOne({ _id: cleanId });
      return makeDocSnapshot(cleanId, raw);
    },
    async set(data, options = {}) {
      const database = await connectMongoDb();
      const col = database.collection(collectionName);
      if (options?.merge) {
        const ops = compileMergeUpdate(data);
        ops.$set.id = cleanId;
        ops.$set._syncedMs = Date.now();
        const updateDoc = {};
        if (Object.keys(ops.$set).length > 0) updateDoc.$set = ops.$set;
        if (Object.keys(ops.$inc).length > 0) updateDoc.$inc = ops.$inc;
        if (Object.keys(ops.$unset).length > 0) updateDoc.$unset = ops.$unset;
        await col.updateOne({ _id: cleanId }, updateDoc, { upsert: true });
      } else {
        const replacement = resolveDocForReplace(data || {});
        await col.replaceOne(
          { _id: cleanId },
          {
            ...replacement,
            _id: cleanId,
            id: cleanId,
            _syncedMs: Date.now(),
          },
          { upsert: true }
        );
      }
    },
    async update(patch) {
      const database = await connectMongoDb();
      const col = database.collection(collectionName);
      const ops = compileMergeUpdate(patch);
      ops.$set.id = cleanId;
      ops.$set._syncedMs = Date.now();
      const updateDoc = {};
      if (Object.keys(ops.$set).length > 0) updateDoc.$set = ops.$set;
      if (Object.keys(ops.$inc).length > 0) updateDoc.$inc = ops.$inc;
      if (Object.keys(ops.$unset).length > 0) updateDoc.$unset = ops.$unset;
      await col.updateOne({ _id: cleanId }, updateDoc, { upsert: true });
    },
    async delete() {
      const database = await connectMongoDb();
      await database.collection(collectionName).deleteOne({ _id: cleanId });
    },
    onSnapshot(onNext, onError) {
      let stopped = false;
      let lastSig = null;
      let changeStream = null;
      let pollTimer = null;

      const emitDoc = async () => {
        if (stopped) return;
        try {
          const database = await connectMongoDb();
          const raw = await database.collection(collectionName).findOne({ _id: cleanId });
          const snap = makeDocSnapshot(cleanId, raw);
          const nextSig = snap.exists ? stableComparableString(snap.data()) : '__MISSING__';
          if (nextSig !== lastSig) {
            lastSig = nextSig;
            onNext(snap);
          }
        } catch (err) {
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
