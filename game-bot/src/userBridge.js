import { computeLevelFromXp, getDatabase, getDayKey, getIsoWeekKey, getMonthKey } from './db.js';
import { getDefaultClassSkills } from './rpgCatalog.js';
import { computePlayerStats } from './statsEngine.js';
import { RPG_COLORS, buildWebLinkRow, createRpgEmbed } from './ui/rpgEmbeds.js';

const STAMINA_REGEN_MS = 3 * 60 * 1000; // +1 stamina every 3 minutes automatically

function buildStarterRpgProfile(uid, advDoc, lbDoc) {
  const cls = advDoc?.guildClass || 'Swordman';
  const defaults = getDefaultClassSkills(cls);
  const starterWeapon = cls === 'Mage' || cls === 'Alchemist' ? 'apprentice_staff' : 'iron_shortsword';
  const skillLevels = {};
  for (const s of [...defaults.actives, ...defaults.passives]) {
    skillLevels[s] = 1;
  }

  return {
    _id: uid,
    id: uid,
    discordId: uid,
    locationId: 'aurelia_capital',
    hp: 260,
    mp: 120,
    stamina: 100,
    lastStaminaAt: Date.now(),
    statPoints: Math.max(0, ((Number(lbDoc?.level) || 1) - 1) * 3),
    statAllocation: { str: 0, agi: 0, int: 0, vit: 0, luk: 0 },
    skillPoints: Math.max(2, Number(lbDoc?.level) || 1),
    skillLevels,
    equippedActives: defaults.actives,
    equippedPassives: defaults.passives,
    equipped: {
      weapon: starterWeapon,
      armor: 'leather_tunic',
      boots: 'traveler_boots',
      accessory: null,
    },
    gearEnhance: {},
    inventory: {
      [starterWeapon]: 1,
      leather_tunic: 1,
      traveler_boots: 1,
      hp_potion_s: 5,
      mp_elixir: 2,
      std_ticket: 2,
    },
    dungeon: {
      maxFloorCleared: 0,
      highestCheckpoint: 1,
    },
    job: {
      currentJobId: 'mineral_miner',
      mastery: {},
      lastWorkAt: 0,
    },
    gachaPity: {
      astral_relic: { epic: 0, legendary: 0, totalPulls: 0 },
      vanguard_arsenal: { epic: 0, legendary: 0, totalPulls: 0 },
    },
    npcAffinity: {},
    statsCount: {
      monstersKilled: 0,
      elitesKilled: 0,
      battlesWon: 0,
      dungeonClears: 0,
      pvpWins: 0,
      worldBossHits: 0,
      craftsDone: 0,
      auctionsCompleted: 0,
      gachaPulls: 0,
      jobsDone: 0,
    },
    rpgQuests: {
      dailyKey: getDayKey(),
      daily: { kills: 0, wins: 0, dungeon: 0, jobs: 0, claimed: [] },
      weeklyKey: getIsoWeekKey(),
      weekly: { kills: 0, elites: 0, dungeonBoss: 0, worldBoss: 0, claimed: [] },
      monthlyKey: getMonthKey(),
      monthly: { wins: 0, maxFloor: 0, gacha: 0, jobs: 0, claimed: [] },
    },
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Ensures periodic stamina recovery and period resets for Isekai RPG quests (Daily/Weekly/Monthly in WIB).
 */
export function normalizeRpgDocLifecycle(rpgDoc, maxStamina = 100) {
  const now = Date.now();
  const next = { ...rpgDoc };

  const lastAt = Number(next.lastStaminaAt) || now;
  const elapsedTicks = Math.floor(Math.max(0, now - lastAt) / STAMINA_REGEN_MS);
  if (elapsedTicks > 0) {
    const curStam = Number(next.stamina ?? maxStamina);
    next.stamina = curStam < maxStamina ? Math.min(maxStamina, curStam + elapsedTicks) : curStam;
    next.lastStaminaAt = lastAt + elapsedTicks * STAMINA_REGEN_MS;
  }

  const todayKey = getDayKey();
  const weekKey = getIsoWeekKey();
  const monthKey = getMonthKey();
  const q = { ...(next.rpgQuests || {}) };

  if (q.dailyKey !== todayKey) {
    q.dailyKey = todayKey;
    q.daily = { kills: 0, wins: 0, dungeon: 0, jobs: 0, claimed: [] };
  }
  if (q.weeklyKey !== weekKey) {
    q.weeklyKey = weekKey;
    q.weekly = { kills: 0, elites: 0, dungeonBoss: 0, worldBoss: 0, claimed: [] };
  }
  if (q.monthlyKey !== monthKey) {
    q.monthlyKey = monthKey;
    q.monthly = { wins: 0, maxFloor: next.dungeon?.maxFloorCleared || 0, gacha: 0, jobs: 0, claimed: [] };
  }

  next.rpgQuests = q;
  return next;
}

/**
 * Loads synced existing user data (`adventurers` + `leaderboard`) and their RPG state (`rpgPlayers`).
 * Returns `{ registered: false }` if user has not joined Adventurer Guild on the main bot/website yet.
 */
export async function loadSyncedPlayer(discordUser) {
  const uid = String(discordUser?.id || discordUser || '').trim();
  if (!uid) return { registered: false };

  const database = await getDatabase();
  const [advDoc, lbDocRaw, rpgRaw] = await Promise.all([
    database.collection('adventurers').findOne({ _id: uid }),
    database.collection('leaderboard').findOne({ _id: uid }),
    database.collection('rpgPlayers').findOne({ _id: uid }),
  ]);

  if (!advDoc || advDoc.isBot || !advDoc.guildRace || !advDoc.guildClass) {
    return { registered: false };
  }

  const lbDoc = lbDocRaw || {
    _id: uid,
    id: uid,
    discordId: uid,
    username: advDoc.username || discordUser?.username || 'Citizen',
    displayName: advDoc.displayName || discordUser?.globalName || 'Citizen',
    avatar: advDoc.avatar || '',
    tier: 'Mortal',
    hasGodRole: false,
    coins: 250,
    xp: 0,
    gameXp: 0,
    chatXp: 0,
    voiceXp: 0,
    level: 1,
    reputation: 0,
  };

  let rpgDoc = rpgRaw;
  if (!rpgDoc) {
    rpgDoc = buildStarterRpgProfile(uid, advDoc, lbDoc);
    const computedInit = computePlayerStats({ advDoc, lbDoc, rpgDoc });
    rpgDoc.hp = computedInit.combat.maxHp;
    rpgDoc.mp = computedInit.combat.maxMp;
    rpgDoc.stamina = computedInit.combat.maxStamina;
    await database.collection('rpgPlayers').replaceOne({ _id: uid }, rpgDoc, { upsert: true });
  }

  const preStats = computePlayerStats({ advDoc, lbDoc, rpgDoc });
  const normalized = normalizeRpgDocLifecycle(rpgDoc, preStats.combat.maxStamina);
  normalized.hp = Math.min(preStats.combat.maxHp, Math.max(0, normalized.hp ?? preStats.combat.maxHp));
  normalized.mp = Math.min(preStats.combat.maxMp, Math.max(0, normalized.mp ?? preStats.combat.maxMp));

  if (
    normalized.stamina !== rpgDoc.stamina ||
    normalized.rpgQuests?.dailyKey !== rpgDoc.rpgQuests?.dailyKey ||
    normalized.rpgQuests?.weeklyKey !== rpgDoc.rpgQuests?.weeklyKey ||
    normalized.rpgQuests?.monthlyKey !== rpgDoc.rpgQuests?.monthlyKey
  ) {
    await database.collection('rpgPlayers').updateOne(
      { _id: uid },
      {
        $set: {
          stamina: normalized.stamina,
          lastStaminaAt: normalized.lastStaminaAt,
          rpgQuests: normalized.rpgQuests,
          updatedAt: new Date().toISOString(),
        },
      }
    );
  }

  const stats = computePlayerStats({ advDoc, lbDoc, rpgDoc: normalized });
  return {
    registered: true,
    uid,
    advDoc,
    lbDoc,
    rpgDoc: normalized,
    stats,
  };
}

export function buildGuildGateReply() {
  const embed = createRpgEmbed({
    section: 'Adventurer Guild Required',
    color: RPG_COLORS.TERRACOTTA,
    title: 'Identitas Adventurer Belum Terdaftar',
    description: [
      'Bot **Amphoreus Isekai Chronicles** memakai data resmi **Ras, Class, Tier, Rank, Coins, dan EXP** Anda dari sistem utama.',
      '',
      '**Cara Mendaftar:**',
      '▸ Gunakan **`/guild register`** pada Bot Utama (atau tekan reaction di channel pendaftaran Guild), lalu pilih **Ras & Class** Anda.',
      '▸ Atau login via Discord di Website **Amphoreus Universe** untuk mendaftar.',
    ].join('\n'),
    withLogoThumbnail: true,
    pagePath: 'guild',
  });
  const row = buildWebLinkRow([{ label: 'Buka Portal Guild', pagePath: 'guild' }]);
  return { embeds: [embed], ...(row ? { components: [row] } : {}), ephemeral: true };
}

/**
 * Atomically credits unified Coins + EXP (`leaderboard.coins`, `leaderboard.gameXp`, `leaderboard.xp`, `leaderboard.level`)
 * and grants RPG Stat Points + Skill Points if the player levels up!
 */
export async function grantUnifiedRewards(uid, { coins = 0, xp = 0 } = {}) {
  const addCoins = Math.max(0, Math.round(Number(coins) || 0));
  const addXp = Math.max(0, Math.round(Number(xp) || 0));
  const database = await getDatabase();
  const lbCol = database.collection('leaderboard');
  const rpgCol = database.collection('rpgPlayers');
  const nowIso = new Date().toISOString();

  const cur = await lbCol.findOne({ _id: uid });
  const prevCoins = Number(cur?.coins ?? 250);
  const prevChat = Math.max(0, Number(cur?.chatXp) || 0);
  const prevVoice = Math.max(0, Number(cur?.voiceXp) || 0);
  const prevGame = Math.max(0, Number(cur?.gameXp) || 0);
  const prevTotalXp = Math.max(Number(cur?.xp) || 0, prevChat + prevVoice + prevGame);
  const prevLevel = Number(cur?.level) || computeLevelFromXp(prevTotalXp);

  const nextCoins = prevCoins + addCoins;
  const nextGame = prevGame + addXp;
  const nextTotalXp = prevTotalXp + addXp;
  const nextLevel = computeLevelFromXp(nextTotalXp);

  await lbCol.updateOne(
    { _id: uid },
    {
      $set: {
        id: uid,
        discordId: uid,
        coins: nextCoins,
        gameXp: nextGame,
        xp: nextTotalXp,
        level: nextLevel,
        updatedAt: nowIso,
        _serverSyncedAt: nowIso,
        _syncedMs: Date.now(),
      },
    },
    { upsert: true }
  );

  const levelGained = Math.max(0, nextLevel - prevLevel);
  if (levelGained > 0) {
    await rpgCol.updateOne(
      { _id: uid },
      {
        $inc: {
          statPoints: levelGained * 3,
          skillPoints: levelGained,
        },
        $set: { updatedAt: nowIso },
      }
    );
  }

  return {
    coinsAdded: addCoins,
    xpAdded: addXp,
    nextCoins,
    nextTotalXp,
    prevLevel,
    nextLevel,
    leveledUp: levelGained > 0,
    levelGained,
  };
}

/**
 * Safely spends unified Coins from `leaderboard.coins` using atomic conditional balance guard.
 */
export async function spendUnifiedCoins(uid, amount) {
  const cost = Math.max(0, Math.round(Number(amount) || 0));
  if (cost <= 0) return { ok: true, remainingCoins: null };
  const database = await getDatabase();
  const lbCol = database.collection('leaderboard');
  const nowIso = new Date().toISOString();

  // Atomic check-and-decrement prevents negative balance from rapid parallel clicks.
  const res = await lbCol.findOneAndUpdate(
    { _id: uid, coins: { $gte: cost } },
    {
      $inc: { coins: -cost },
      $set: { updatedAt: nowIso, _syncedMs: Date.now() },
    },
    { returnDocument: 'after' }
  );

  if (!res) {
    const snap = await lbCol.findOne({ _id: uid });
    return { ok: false, currentCoins: Number(snap?.coins ?? 0), needed: cost };
  }

  return { ok: true, remainingCoins: Number(res.coins ?? 0) };
}

export async function addItemsToInventory(uid, itemMap = {}) {
  const database = await getDatabase();
  const incDoc = {};
  for (const [itemId, qty] of Object.entries(itemMap)) {
    const n = Math.floor(Number(qty) || 0);
    if (n > 0) {
      incDoc[`inventory.${itemId}`] = n;
    }
  }
  if (Object.keys(incDoc).length === 0) return;
  await database.collection('rpgPlayers').updateOne(
    { _id: uid },
    {
      $inc: incDoc,
      $set: { updatedAt: new Date().toISOString() },
    }
  );
}

export async function consumeItemFromInventory(uid, itemId, qty = 1) {
  const need = Math.max(1, Math.floor(Number(qty) || 1));
  const database = await getDatabase();
  const res = await database.collection('rpgPlayers').findOneAndUpdate(
    { _id: uid, [`inventory.${itemId}`]: { $gte: need } },
    {
      $inc: { [`inventory.${itemId}`]: -need },
      $set: { updatedAt: new Date().toISOString() },
    },
    { returnDocument: 'after' }
  );
  if (!res) return false;
  if ((res.inventory?.[itemId] || 0) <= 0) {
    await database.collection('rpgPlayers').updateOne(
      { _id: uid },
      { $unset: { [`inventory.${itemId}`]: '' } }
    );
  }
  return true;
}
