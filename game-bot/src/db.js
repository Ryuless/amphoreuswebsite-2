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
  'game.env',
  'config.env',
  'mongo.env',
  'env.txt',
  'env.txt.txt',
  '.env.txt',
  'env',
];

function loadEnvFiles() {
  const dirs = Array.from(
    new Set([process.cwd(), BOT_ROOT, path.join(BOT_ROOT, 'src'), path.join(BOT_ROOT, 'game-bot')])
  );
  const foundFiles = [];
  const seen = new Set();

  const tryReadEnv = (fullPath) => {
    if (seen.has(fullPath)) return;
    if (!fs.existsSync(fullPath) || !fs.statSync(fullPath).isFile()) return;
    seen.add(fullPath);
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
      // Ignore unreadable directories
    }
  }
  return foundFiles;
}

const detectedEnvFiles = loadEnvFiles();

const JAKARTA_TZ = 'Asia/Jakarta';
const JAKARTA_FMT = new Intl.DateTimeFormat('en-GB', {
  timeZone: JAKARTA_TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
});

export function getJakartaParts(date = new Date()) {
  const safe = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  const map = {};
  for (const { type, value } of JAKARTA_FMT.formatToParts(safe)) {
    if (type !== 'literal') map[type] = value;
  }
  const hr = String(map.hour || '00').padStart(2, '0');
  return {
    year: map.year || '1970',
    month: map.month || '01',
    day: map.day || '01',
    hour: hr === '24' ? '00' : hr,
    minute: map.minute || '00',
    second: map.second || '00',
  };
}

export function getDayKey(date = new Date()) {
  const { year, month, day } = getJakartaParts(date);
  return `${year}-${month}-${day}`;
}

export function getMonthKey(date = new Date()) {
  const { year, month } = getJakartaParts(date);
  return `${year}-${month}`;
}

export function getJakartaHourNumber(date = new Date()) {
  return Number(getJakartaParts(date).hour) || 0;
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

export function resolveDiscordToken() {
  return String(
    process.env.GAME_BOT_TOKEN || process.env.DISCORD_TOKEN || ''
  ).trim();
}

export function resolveDiscordClientId() {
  return String(
    process.env.GAME_BOT_CLIENT_ID || process.env.DISCORD_CLIENT_ID || ''
  ).trim();
}

function resolveMongoUri() {
  return String(
    process.env.MONGODB_URI || process.env.MONGO_URI || process.env.MONGODB_URL || ''
  ).trim();
}

const MONGO_DB_NAME = String(process.env.MONGODB_DB_NAME || 'amphoreus').trim() || 'amphoreus';

let mongoClient = null;
let connectPromise = null;

function ensureMongoClient() {
  if (mongoClient) return mongoClient;
  const uri = resolveMongoUri();
  if (!uri) {
    const envList = detectedEnvFiles.length > 0 ? detectedEnvFiles.join(', ') : 'none found';
    throw new Error(
      `Missing MONGODB_URI in "${process.cwd()}" (envFilesLoaded=[${envList}]). Configure MONGODB_URI in game-bot/.env or panel environment variables.`
    );
  }
  mongoClient = new MongoClient(uri, {
    maxPoolSize: 15,
    minPoolSize: 1,
    serverSelectionTimeoutMS: 10000,
    socketTimeoutMS: 20000,
  });
  return mongoClient;
}

export async function connectMongoDb() {
  if (!connectPromise) {
    const active = ensureMongoClient();
    connectPromise = active
      .connect()
      .then(() => active.db(MONGO_DB_NAME))
      .catch((err) => {
        connectPromise = null;
        throw err;
      });
  }
  return connectPromise;
}

export async function getDatabase() {
  return connectMongoDb();
}

export async function closeMongoDb() {
  connectPromise = null;
  if (mongoClient) {
    await mongoClient.close().catch(() => {});
  }
}

export function computeLevelFromXp(xp) {
  return Math.max(1, Math.floor(Math.sqrt(Math.max(0, Number(xp) || 0) / 25)) + 1);
}

let cachedBotConfig = {
  connected: true,
  activeGuildId: process.env.DISCORD_GUILD_ID || '',
  activeGuildName: 'Amphoreus Universe',
  websiteUrl: process.env.WEBSITE_URL || 'https://amphoreus-site.vercel.app',
  channels: {},
  roles: {},
};

let configChangeStream = null;
let configPollTimer = null;

export function getSharedBotConfig() {
  return cachedBotConfig;
}

export function getSiteUrl() {
  return String(
    cachedBotConfig.websiteUrl || process.env.WEBSITE_URL || 'https://amphoreus-site.vercel.app'
  )
    .trim()
    .replace(/\/+$/, '');
}

export function isPublicDiscordUrl(rawUrl) {
  try {
    const parsed = new URL(String(rawUrl || ''));
    if (!['http:', 'https:'].includes(parsed.protocol)) return false;
    const host = parsed.hostname.toLowerCase();
    return host !== 'localhost' && host !== '127.0.0.1' && host !== '0.0.0.0' && !host.endsWith('.local');
  } catch {
    return false;
  }
}

export function getPublicSiteUrl() {
  const url = getSiteUrl();
  return isPublicDiscordUrl(url) ? url : null;
}

export function isGuildAuthorized(guildId) {
  if (!cachedBotConfig.connected) return false;
  if (!cachedBotConfig.activeGuildId) return true;
  return cachedBotConfig.activeGuildId === guildId;
}

export async function startSharedConfigSync() {
  const database = await connectMongoDb();
  const col = database.collection('system');

  const refresh = async () => {
    try {
      const doc = await col.findOne({ _id: 'botConfig' });
      if (doc) {
        cachedBotConfig = {
          ...cachedBotConfig,
          ...doc,
          channels: { ...(cachedBotConfig.channels || {}), ...(doc.channels || {}) },
          roles: { ...(cachedBotConfig.roles || {}), ...(doc.roles || {}) },
        };
      }
    } catch {
      // Keep last cached config
    }
  };

  await refresh();

  try {
    configChangeStream = col.watch([{ $match: { 'documentKey._id': 'botConfig' } }]);
    configChangeStream.on('change', () => {
      refresh();
    });
    configChangeStream.on('error', () => {
      configChangeStream?.close().catch(() => {});
      configChangeStream = null;
    });
  } catch {
    // Polling safety timer below keeps config updated
  }

  configPollTimer = setInterval(refresh, 20_000);
  if (typeof configPollTimer.unref === 'function') configPollTimer.unref();

  return () => {
    if (configPollTimer) clearInterval(configPollTimer);
    if (configChangeStream) configChangeStream.close().catch(() => {});
  };
}
