import { db, FieldValue, resolveMemberGodIdentity } from './db.js';
import { getBotConfig } from './botConfigStore.js';
import { getDayKey, getIsoWeekKey } from './activityTracker.js';
import { getMemberAvatarUrl, syncSingleMemberProfile } from './profileSync.js';
import { syncMemberRankRole } from './rankRoleSync.js';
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

export function startGuildRegistryListener(client = null) {
  const unsub = db.collection('adventurers').onSnapshot(
    (snapshot) => {
      const prevMap = new Map(registeredAdventurers);
      registeredAdventurers.clear();
      const changedRanks = [];
      snapshot.docs.forEach((docSnap) => {
        const data = docSnap.data();
        const uid = String(data?.discordId || docSnap.id).trim();
        if (uid && isCompletedAdventurer(data)) {
          const fullDoc = { id: docSnap.id, ...data };
          registeredAdventurers.set(uid, fullDoc);
          if (cacheInitialized && client) {
            const prev = prevMap.get(uid);
            const prevRank = String(prev?.guildRank || '').toUpperCase();
            const nextRank = String(data?.guildRank || 'F').toUpperCase();
            if (prev && prevRank !== nextRank) {
              changedRanks.push({ uid, nextRank });
            }
          }
        }
      });
      resolveInitialWaiters();
      if (changedRanks.length > 0 && client) {
        for (const { uid, nextRank } of changedRanks) {
          syncMemberRankRole(client, {
            discordId: uid,
            rankId: nextRank,
            reason: 'Realtime Adventurer Rank Change Sync',
          }).catch(() => {});
        }
      }
    },
    (err) => {
      console.error('[GuildRegistry] MongoDB listener error:', err.message);
      resolveInitialWaiters();
    }
  );

  return () => {
    unsub();
  };
}

export async function completeAdventurerRegistration({
  client,
  guild = null,
  member = null,
  user,
  guildRace = 'Human',
  guildClass = 'Swordman',
  specialtyNote = '',
  registeredVia = 'Discord Bot',
}) {
  const uid = String(user?.id || member?.id || '').trim();
  if (!uid || user?.bot || member?.user?.bot) {
    return { alreadyRegistered: false, rejectedBot: true };
  }

  const existingSnap = await db.collection('adventurers').doc(uid).get();
  if (existingSnap.exists && isCompletedAdventurer(existingSnap.data())) {
    const existing = { id: existingSnap.id, ...existingSnap.data() };
    markUserGuildRegistered(existing);
    if (client) {
      await syncMemberRankRole(client, {
        discordId: uid,
        member,
        guild,
        rankId: existing.guildRank || 'F',
        reason: 'Restore Adventurer Rank Role',
      }).catch(() => {});
    }
    return { alreadyRegistered: true, existing };
  }

  const cfg = getBotConfig();
  const dayKey = getDayKey();
  const weekKey = getIsoWeekKey();
  const displayName = member?.displayName || user?.globalName || user?.username || 'Citizen';
  const username = user?.username || member?.user?.username || displayName;
  const avatar = getMemberAvatarUrl(member, user);
  const motto = String(specialtyNote || '').trim() || `${guildRace} ${guildClass} of Amphoreus.`;

  const advDoc = {
    id: uid,
    discordId: uid,
    username,
    displayName,
    avatar,
    isBot: false,
    guildRace,
    guildClass,
    guildRank: 'F',
    rankVerifiedBy: registeredVia === 'Discord Reaction' || registeredVia === 'Discord Reaction (Instant)'
      ? 'Reaction Guild Registry'
      : 'Initial Human Registry',
    rankVerifiedAt: new Date().toISOString(),
    rankRequest: null,
    questsCompleted: 0,
    specialtyNote: motto,
    registeredVia,
    registeredAt: new Date().toISOString(),
    dailyProgress: { dateKey: dayKey, chatCount: 0, voiceMinutes: 0, commandsCount: 1, claimedIds: [] },
    weeklyProgress: { weekKey, chatCount: 0, voiceMinutes: 0, commandsCount: 1, claimedIds: [] },
    oneTimeClaimedIds: [],
    _serverSyncedAt: FieldValue.serverTimestamp(),
  };

  await db.collection('adventurers').doc(uid).set(advDoc, { merge: true });
  markUserGuildRegistered(advDoc);

  const godIdentity = member ? resolveMemberGodIdentity(member, cfg.roles) : null;
  const roleIds = member?.roles?.cache
    ? member.roles.cache.filter((r) => r.name !== '@everyone').map((r) => r.id)
    : [];
  const starterCoins = ['Human', 'Dwaft'].includes(guildRace) ? 265 : 250;
  const lbRef = db.collection('leaderboard').doc(uid);

  await db.runTransaction(async (tx) => {
    const snap = await tx.get(lbRef);
    const cur = snap.exists ? snap.data() : {};
    const prevUnlocked = Array.isArray(cur.unlockedTitles) ? cur.unlockedTitles : [];
    tx.set(
      lbRef,
      {
        discordId: uid,
        username,
        displayName,
        avatar,
        tier: godIdentity?.tier || cur.tier || 'Mortal',
        hasGodRole: godIdentity ? godIdentity.hasGodRole : Boolean(cur.hasGodRole),
        discordRoleIds: roleIds.length ? roleIds : cur.discordRoleIds || [],
        guildRace,
        guildClass,
        guildRank: cur.guildRank || 'F',
        coins: (cur.coins ?? 0) + starterCoins,
        reputation: Math.min(1000, (cur.reputation ?? 0) + 25),
        unlockedTitles: prevUnlocked,
        equippedTitleId: cur.equippedTitleId || '',
        updatedAt: new Date().toISOString(),
        _serverSyncedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
  });

  if (member) {
    await syncSingleMemberProfile(member).catch(() => {});
  }

  let rankRoleResult = null;
  if (client) {
    rankRoleResult = await syncMemberRankRole(client, {
      discordId: uid,
      member,
      guild,
      rankId: advDoc.guildRank || 'F',
      reason: `Guild Registration (${registeredVia})`,
    }).catch(() => null);
  }

  return {
    alreadyRegistered: false,
    advDoc,
    starterCoins,
    motto,
    rankRoleResult,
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
 * (both guildRace and guildClass saved in MongoDB `adventurers/{id}`).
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

export function buildGuildRegistrationRequiredPayload({ siteUrl, commandName, buildWebLinkRow, ephemeral = false }) {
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
      { name: '◆ Sinkronisasi', value: 'Realtime MongoDB & Website', inline: true },
    ],
    withLogoThumbnail: true,
    footerText: 'Amphoreus Adventurer Guild Gate',
    pagePath: '',
  });

  const row = buildWebLinkRow([{ label: 'Buka Website & Daftar Guild', pagePath: '' }]);

  return {
    embeds: [embed],
    ...(row ? { components: [row] } : {}),
    ...(ephemeral ? { ephemeral: true } : {}),
  };
}
