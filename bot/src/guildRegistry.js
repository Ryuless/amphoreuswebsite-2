import { db } from './firebase.js';
import { EMBED_COLORS, createAmphoreusEmbed } from './ui/amphoreusEmbeds.js';

const registeredAdventurers = new Map();
let cacheInitialized = false;
let initialWaiters = [];

function isCompletedAdventurer(data) {
  return Boolean(data && !data.isBot && data.guildRace && data.guildClass);
}

function resolveInitialWaiters() {
  if (!cacheInitialized) {
    cacheInitialized = true;
    const waiters = initialWaiters;
    initialWaiters = [];
    waiters.forEach((resolve) => resolve());
  }
}

export function markUserGuildRegistered(advDoc) {
  if (!advDoc) return;
  const uid = String(advDoc.discordId || advDoc.id || '').trim();
  if (!uid) return;
  if (isCompletedAdventurer(advDoc)) {
    registeredAdventurers.set(uid, advDoc);
  } else {
    registeredAdventurers.delete(uid);
  }
}

export function startGuildRegistryListener() {
  const unsub = db.collection('adventurers').onSnapshot(
    (snapshot) => {
      registeredAdventurers.clear();
      snapshot.docs.forEach((docSnap) => {
        const data = docSnap.data();
        const uid = String(data?.discordId || docSnap.id).trim();
        if (uid && isCompletedAdventurer(data)) {
          registeredAdventurers.set(uid, { id: docSnap.id, ...data });
        }
      });
      resolveInitialWaiters();
    },
    (err) => {
      console.error('[GuildRegistry] Firestore listener error:', err.message);
      resolveInitialWaiters();
    }
  );

  return () => {
    unsub();
  };
}

function waitForInitialSnapshot(timeoutMs = 1500) {
  if (cacheInitialized) return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, timeoutMs);
    initialWaiters.push(() => {
      clearTimeout(timer);
      resolve();
    });
  });
}

export function isUserCachedAsRegistered(discordId) {
  return registeredAdventurers.has(String(discordId || '').trim());
}

/**
 * Checks whether a Discord user has completed Adventurer Guild registration
 * (both guildRace and guildClass saved in Firestore `adventurers/{id}`).
 * Uses zero-latency in-memory snapshot cache first, then a bounded single-doc check on miss.
 */
export async function ensureUserGuildRegistered(discordId) {
  const uid = String(discordId || '').trim();
  if (!uid) return { registered: false, adventurer: null };

  if (registeredAdventurers.has(uid)) {
    return { registered: true, adventurer: registeredAdventurers.get(uid) };
  }

  if (!cacheInitialized) {
    await waitForInitialSnapshot(1200);
    if (registeredAdventurers.has(uid)) {
      return { registered: true, adventurer: registeredAdventurers.get(uid) };
    }
  }

  // Fallback bounded single-doc lookup in case user just registered on the website milliseconds ago
  try {
    const snap = await Promise.race([
      db.collection('adventurers').doc(uid).get(),
      new Promise((_, reject) => setTimeout(() => reject(new Error('lookup_timeout')), 1400)),
    ]);
    if (snap && snap.exists) {
      const data = { id: snap.id, ...snap.data() };
      if (isCompletedAdventurer(data)) {
        registeredAdventurers.set(uid, data);
        return { registered: true, adventurer: data };
      }
    }
  } catch {
    // Non-blocking: fall back to current snapshot cache result cleanly
  }

  return { registered: false, adventurer: null };
}

export function buildGuildRegistrationRequiredPayload({ siteUrl, commandName, buildWebLinkRow }) {
  const embed = createAmphoreusEmbed({
    section: 'Guild Gate',
    color: EMBED_COLORS.TERRACOTTA,
    title: 'Pendaftaran Adventurer Guild Diperlukan',
    description: [
      commandName
        ? `Perintah \`/${commandName}\` terkunci sementara hingga akun Anda terdaftar di **Amphoreus Adventurer Guild**.`
        : 'Akses fitur Discord Bot terkunci hingga Anda menyelesaikan pendaftaran **Amphoreus Adventurer Guild**.',
      '',
      '**Langkah Membuka Akses Penuh:**',
      '▸ Jalankan **`/guild register`** lalu pilih **Ras** dan **Class** Anda.',
      `▸ Atau login via Discord di portal web (**${siteUrl}**) untuk mendaftar langsung.`,
    ].join('\n'),
    fields: [
      { name: '◆ Reward Awal', value: '`+250/+265 Coins` · `+25 Rep` · `Rank F`', inline: true },
      { name: '◆ Sinkronisasi', value: 'Realtime Firebase & Website', inline: true },
    ],
    withLogoThumbnail: true,
    footerText: 'Amphoreus Adventurer Guild Gate',
    pagePath: '',
  });

  const row = buildWebLinkRow([{ label: 'Buka Website & Daftar Guild', pagePath: '' }]);

  return {
    embeds: [embed],
    ...(row ? { components: [row] } : {}),
    ephemeral: true,
  };
}
