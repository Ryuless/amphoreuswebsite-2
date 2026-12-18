import fs from 'node:fs';
import path from 'node:path';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';

function loadCredential() {
  const saPath = process.env.FIREBASE_SERVICE_ACCOUNT_PATH;
  if (saPath) {
    const resolved = path.resolve(process.cwd(), saPath);
    if (fs.existsSync(resolved)) {
      const json = JSON.parse(fs.readFileSync(resolved, 'utf8'));
      return cert(json);
    }
  }

  const projectId = process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n');

  if (projectId && clientEmail && privateKey) {
    return cert({ projectId, clientEmail, privateKey });
  }

  throw new Error(
    'Missing Firebase Admin credentials. Provide FIREBASE_SERVICE_ACCOUNT_PATH or FIREBASE_PROJECT_ID / FIREBASE_CLIENT_EMAIL / FIREBASE_PRIVATE_KEY.'
  );
}

const app = getApps().length > 0 ? getApps()[0] : initializeApp({ credential: loadCredential() });
export const db = getFirestore(app);
export { FieldValue };

export const GOD_TIERS = ['Primodial', 'Titan', 'Olimpus', 'Demigod'];

export const TIER_ORDER = {
  Primodial: 1,
  Titan: 2,
  Olimpus: 3,
  Demigod: 4,
  Mortal: 5,
};

/**
 * Resolves a GuildMember's GOD hierarchy tier (highest to lowest):
 * Primodial -> Titan -> Olimpus -> Demigod -> Mortal
 * Reads dynamic role IDs from botConfig first, then env vars, then role names.
 */
export function resolveGodTierFromMember(member, dynamicRoles = {}) {
  if (!member?.roles?.cache) return 'Mortal';

  const roleMappings = [
    { tier: 'Primodial', id: dynamicRoles.Primodial || process.env.ROLE_PRIMODIAL_ID },
    { tier: 'Titan', id: dynamicRoles.Titan || process.env.ROLE_TITAN_ID },
    { tier: 'Olimpus', id: dynamicRoles.Olimpus || process.env.ROLE_OLIMPUS_ID },
    { tier: 'Demigod', id: dynamicRoles.Demigod || process.env.ROLE_DEMIGOD_ID },
  ];

  for (const mapping of roleMappings) {
    if (mapping.id && member.roles.cache.has(mapping.id)) {
      return mapping.tier;
    }
    const byName = member.roles.cache.find(
      (role) => role.name.trim().toLowerCase() === mapping.tier.toLowerCase()
    );
    if (byName) return mapping.tier;
  }

  // Server owner fallback so fresh servers can run /connect & configure GOD roles
  if (member.guild && member.id === member.guild.ownerId) {
    return 'Primodial';
  }

  return 'Mortal';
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
