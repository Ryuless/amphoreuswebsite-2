import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';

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

function tryParseServiceAccountFile(filePath) {
  try {
    const json = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    if (json && json.type === 'service_account' && json.client_email && json.private_key) {
      return json;
    }
  } catch {
    // Ignore malformed or unrelated JSON files
  }
  return null;
}

function loadCredential() {
  if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    try {
      const rawJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON.trim();
      const decoded = rawJson.startsWith('{')
        ? rawJson
        : Buffer.from(rawJson, 'base64').toString('utf8');
      const parsed = JSON.parse(decoded);
      if (parsed?.client_email && parsed?.private_key) {
        return cert(parsed);
      }
    } catch {
      // Fall through to file-based lookup
    }
  }

  const searchDirs = Array.from(new Set([process.cwd(), BOT_ROOT, path.join(BOT_ROOT, 'src')]));
  const explicitCandidates = [
    process.env.FIREBASE_SERVICE_ACCOUNT_PATH,
    './serviceAccountKey.json',
    'serviceAccountKey.json',
  ].filter(Boolean);

  for (const candidate of explicitCandidates) {
    for (const base of searchDirs) {
      const resolved = path.resolve(base, candidate);
      if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
        const json = JSON.parse(fs.readFileSync(resolved, 'utf8'));
        return cert(json);
      }
    }
  }

  // Auto-detect case-insensitive serviceAccountKey.json or Firebase Admin SDK JSON (e.g. *-firebase-adminsdk-*.json) on Linux hosts
  for (const dir of searchDirs) {
    if (!fs.existsSync(dir)) continue;
    const entries = fs.readdirSync(dir);
    for (const name of entries) {
      if (!name.toLowerCase().endsWith('.json')) continue;
      if (name === 'package.json' || name === 'package-lock.json') continue;
      const parsed = tryParseServiceAccountFile(path.join(dir, name));
      if (parsed) {
        return cert(parsed);
      }
    }
  }

  const projectId = process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n');

  if (projectId && clientEmail && privateKey) {
    return cert({ projectId, clientEmail, privateKey });
  }

  const foundEnv = searchDirs.some((d) => fs.existsSync(path.join(d, '.env')));
  throw new Error(
    `Missing Firebase Admin credentials in "${process.cwd()}" (envDetected=${foundEnv}). Upload serviceAccountKey.json AND .env into the container root (/home/container/), or set FIREBASE_PROJECT_ID / FIREBASE_CLIENT_EMAIL / FIREBASE_PRIVATE_KEY.`
  );
}

const app = getApps().length > 0 ? getApps()[0] : initializeApp({ credential: loadCredential() });
export const db = getFirestore(app);
export { FieldValue };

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
