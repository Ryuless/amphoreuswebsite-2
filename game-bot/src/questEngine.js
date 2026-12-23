import { getDatabase } from './db.js';
import { getItemMeta } from './rpgCatalog.js';
import { RPG_COLORS, buildBar, createRpgEmbed } from './ui/rpgEmbeds.js';
import { addItemsToInventory, grantUnifiedRewards } from './userBridge.js';

export const RPG_DAILY_QUESTS = [
  {
    id: 'daily_slay_5',
    scope: 'daily',
    metric: 'kills',
    target: 5,
    title: 'Perburuan Monster Harian',
    description: 'Kalahkan 5 Monster Liar di wilayah eksplorasi mana pun.',
    rewards: { coins: 220, xp: 180, items: { hp_potion_m: 2 } },
  },
  {
    id: 'daily_win_3',
    scope: 'daily',
    metric: 'wins',
    target: 3,
    title: 'Vanguard Pertempuran',
    description: 'Menangkan 3 pertempuran RPG (Hunt / Dungeon / Duel).',
    rewards: { coins: 180, xp: 150, items: { mp_elixir: 2 } },
  },
  {
    id: 'daily_dungeon_1',
    scope: 'daily',
    metric: 'dungeon',
    target: 1,
    title: 'Penjajakan Menara',
    description: 'Taklukkan minimal 1 lantai di Tower of Amphoreus.',
    rewards: { coins: 300, xp: 240, items: { std_ticket: 1 } },
  },
  {
    id: 'daily_jobs_2',
    scope: 'daily',
    metric: 'jobs',
    target: 2,
    title: 'Dedikasi Pekerja Serikat',
    description: 'Selesaikan shift Job atau ekspedisi Gather sebanyak 2x.',
    rewards: { coins: 170, xp: 120, items: { forge_stone: 1 } },
  },
];

export const RPG_WEEKLY_QUESTS = [
  {
    id: 'weekly_slay_25',
    scope: 'weekly',
    metric: 'kills',
    target: 25,
    title: 'Pemburu Elit Mingguan',
    description: 'Tumbangkan total 25 Monster sepanjang minggu ini.',
    rewards: { coins: 1250, xp: 980, items: { astral_ticket: 1, forge_stone: 3 } },
  },
  {
    id: 'weekly_elites_5',
    scope: 'weekly',
    metric: 'elites',
    target: 5,
    title: 'Pembasmi Monster Elite',
    description: 'Kalahkan 5 Monster tier Elite / Rare / Boss.',
    rewards: { coins: 1400, xp: 1100, items: { std_ticket: 3, hp_potion_l: 2 } },
  },
  {
    id: 'weekly_dungeon_boss_2',
    scope: 'weekly',
    metric: 'dungeonBoss',
    target: 2,
    title: 'Penakluk Guardian Menara',
    description: 'Tumbangkan 2 Guardian Lantai Kelipatan 5 di Dungeon.',
    rewards: { coins: 1650, xp: 1350, items: { astral_ticket: 2, chrono_shard: 2 } },
  },
  {
    id: 'weekly_world_boss_2',
    scope: 'weekly',
    metric: 'worldBoss',
    target: 2,
    title: 'Garda Depan World Boss',
    description: 'Serang World Boss Realm minimal 2x dalam seminggu.',
    rewards: { coins: 1150, xp: 900, items: { aether_bomb: 3, astral_ticket: 1 } },
  },
];

export const RPG_MONTHLY_QUESTS = [
  {
    id: 'monthly_wins_75',
    scope: 'monthly',
    metric: 'wins',
    target: 75,
    title: 'Legenda Medan Tempur',
    description: 'Raih 75 kemenangan battle RPG selama bulan berjalan.',
    rewards: { coins: 5800, xp: 4500, items: { astral_ticket: 6, starlight_dust: 4 } },
  },
  {
    id: 'monthly_floor_15',
    scope: 'monthly',
    metric: 'maxFloor',
    target: 15,
    title: 'Puncak Astral Menara',
    description: 'Capai minimal Floor 15 Tower of Amphoreus bulan ini.',
    rewards: { coins: 6500, xp: 5200, items: { astral_ticket: 7, boss_core: 2 } },
  },
  {
    id: 'monthly_gacha_15',
    scope: 'monthly',
    metric: 'gacha',
    target: 15,
    title: 'Kolektor Relik Astral',
    description: 'Lakukan 15x Gacha Summon di banner manapun.',
    rewards: { coins: 3800, xp: 2800, items: { astral_ticket: 4, stat_reset_tome: 1 } },
  },
  {
    id: 'monthly_jobs_20',
    scope: 'monthly',
    metric: 'jobs',
    target: 20,
    title: 'Pilar Ekonomi Kerajaan',
    description: 'Selesaikan 20 shift Job atau Gather sepanjang bulan.',
    rewards: { coins: 4200, xp: 3000, items: { std_ticket: 6, celestial_quartz: 2 } },
  },
];

export function getAllRpgQuests() {
  return [...RPG_DAILY_QUESTS, ...RPG_WEEKLY_QUESTS, ...RPG_MONTHLY_QUESTS];
}

/**
 * Atomically records RPG quest counter increments and highest floor reached.
 * Deliberately decoupled from main bot dailyProgress / weeklyProgress.
 */
export async function recordQuestProgress(uid, events = {}) {
  if (!uid) return;
  const database = await getDatabase();
  const inc = {};
  const maxUpdate = {};

  if (events.kills) {
    inc['rpgQuests.daily.kills'] = (inc['rpgQuests.daily.kills'] || 0) + events.kills;
    inc['rpgQuests.weekly.kills'] = (inc['rpgQuests.weekly.kills'] || 0) + events.kills;
  }
  if (events.wins) {
    inc['rpgQuests.daily.wins'] = (inc['rpgQuests.daily.wins'] || 0) + events.wins;
    inc['rpgQuests.monthly.wins'] = (inc['rpgQuests.monthly.wins'] || 0) + events.wins;
  }
  if (events.dungeon) {
    inc['rpgQuests.daily.dungeon'] = (inc['rpgQuests.daily.dungeon'] || 0) + events.dungeon;
  }
  if (events.elites) {
    inc['rpgQuests.weekly.elites'] = (inc['rpgQuests.weekly.elites'] || 0) + events.elites;
  }
  if (events.dungeonBoss) {
    inc['rpgQuests.weekly.dungeonBoss'] = (inc['rpgQuests.weekly.dungeonBoss'] || 0) + events.dungeonBoss;
  }
  if (events.worldBoss) {
    inc['rpgQuests.weekly.worldBoss'] = (inc['rpgQuests.weekly.worldBoss'] || 0) + events.worldBoss;
  }
  if (events.jobs) {
    inc['rpgQuests.daily.jobs'] = (inc['rpgQuests.daily.jobs'] || 0) + events.jobs;
    inc['rpgQuests.monthly.jobs'] = (inc['rpgQuests.monthly.jobs'] || 0) + events.jobs;
  }
  if (events.gacha) {
    inc['rpgQuests.monthly.gacha'] = (inc['rpgQuests.monthly.gacha'] || 0) + events.gacha;
  }
  if (events.maxFloor) {
    maxUpdate['rpgQuests.monthly.maxFloor'] = Number(events.maxFloor) || 0;
  }

  const updateDoc = { $set: { updatedAt: new Date().toISOString() } };
  if (Object.keys(inc).length > 0) updateDoc.$inc = inc;
  if (Object.keys(maxUpdate).length > 0) updateDoc.$max = maxUpdate;

  await database.collection('rpgPlayers').updateOne({ _id: String(uid) }, updateDoc);
}

function getScopeQuests(scope) {
  if (scope === 'daily') return RPG_DAILY_QUESTS;
  if (scope === 'weekly') return RPG_WEEKLY_QUESTS;
  if (scope === 'monthly') return RPG_MONTHLY_QUESTS;
  return getAllRpgQuests();
}

export async function claimRpgQuests(player, scope = 'all') {
  const { uid, rpgDoc, stats } = player;
  const rpgQuests = rpgDoc.rpgQuests || {};
  const list = getScopeQuests(scope);

  const newlyClaimed = [];
  let rawCoins = 0;
  let rawXp = 0;
  const itemDrops = {};
  const addToSetMap = {};

  for (const q of list) {
    const bucket = rpgQuests[q.scope] || {};
    const claimedArr = Array.isArray(bucket.claimed) ? bucket.claimed : [];
    const progress = Number(bucket[q.metric] || 0);
    if (claimedArr.includes(q.id) || progress < q.target) continue;

    newlyClaimed.push(q);
    rawCoins += q.rewards.coins || 0;
    rawXp += q.rewards.xp || 0;
    for (const [itemId, qty] of Object.entries(q.rewards.items || {})) {
      itemDrops[itemId] = (itemDrops[itemId] || 0) + qty;
    }
    const fieldKey = `rpgQuests.${q.scope}.claimed`;
    if (!addToSetMap[fieldKey]) addToSetMap[fieldKey] = [];
    addToSetMap[fieldKey].push(q.id);
  }

  if (newlyClaimed.length === 0) {
    return {
      claimedCount: 0,
      quests: [],
      coinsAdded: 0,
      xpAdded: 0,
      itemsAdded: {},
      levelInfo: null,
    };
  }

  const database = await getDatabase();
  const addToSetOps = {};
  for (const [field, ids] of Object.entries(addToSetMap)) {
    addToSetOps[field] = { $each: ids };
  }

  await database.collection('rpgPlayers').updateOne(
    { _id: uid },
    {
      $addToSet: addToSetOps,
      $set: { updatedAt: new Date().toISOString() },
    }
  );

  const totalCoins = Math.round(rawCoins * (stats.economy.questCoinsMult || 1));
  const totalXp = Math.round(rawXp * (stats.economy.xpBonusMult || 1));

  const [levelInfo] = await Promise.all([
    grantUnifiedRewards(uid, { coins: totalCoins, xp: totalXp }),
    addItemsToInventory(uid, itemDrops),
  ]);

  return {
    claimedCount: newlyClaimed.length,
    quests: newlyClaimed,
    coinsAdded: levelInfo.coinsAdded,
    xpAdded: levelInfo.xpAdded,
    itemsAdded: itemDrops,
    levelInfo,
  };
}

function formatScopeSection(quests, bucketData) {
  return quests
    .map((q) => {
      const current = Math.min(q.target, Number(bucketData?.[q.metric] || 0));
      const claimed = Array.isArray(bucketData?.claimed) && bucketData.claimed.includes(q.id);
      const statusTag = claimed ? '[CLAIMED]' : current >= q.target ? '[READY]' : `[${current}/${q.target}]`;
      const rewardItems = Object.entries(q.rewards.items || {})
        .map(([id, n]) => `${n}x ${getItemMeta(id)?.name || id}`)
        .join(', ');
      return (
        `◆ **${q.title}** ${statusTag}\n` +
        `${buildBar(current, q.target, 10)} · ${q.description}\n` +
        `▸ Reward: **+${q.rewards.coins} Coins** · **+${q.rewards.xp} EXP**${rewardItems ? ` · ${rewardItems}` : ''}`
      );
    })
    .join('\n\n');
}

export function buildQuestBoardEmbed(player, scope = 'all') {
  const qData = player.rpgDoc.rpgQuests || {};
  const bonusCoinsPct = Math.round(((player.stats.economy.questCoinsMult || 1) - 1) * 100);
  const bonusXpPct = Math.round(((player.stats.economy.xpBonusMult || 1) - 1) * 100);

  const fields = [];
  if (scope === 'all' || scope === 'daily') {
    fields.push({
      name: `Papan Misi Harian (${qData.dailyKey || '-'})`,
      value: formatScopeSection(RPG_DAILY_QUESTS, qData.daily),
      inline: false,
    });
  }
  if (scope === 'all' || scope === 'weekly') {
    fields.push({
      name: `Kontrak Mingguan (${qData.weeklyKey || '-'})`,
      value: formatScopeSection(RPG_WEEKLY_QUESTS, qData.weekly),
      inline: false,
    });
  }
  if (scope === 'all' || scope === 'monthly') {
    fields.push({
      name: `Mandat Bulanan (${qData.monthlyKey || '-'})`,
      value: formatScopeSection(RPG_MONTHLY_QUESTS, qData.monthly),
      inline: false,
    });
  }

  return createRpgEmbed({
    color: RPG_COLORS.GOLD,
    section: 'AMPHOREUS ISEKAI · QUEST BOARD',
    title: 'Misi Isekai Eksklusif (Terintegrasi Saldo & EXP Utama)',
    description:
      `Quest di sini **terpisah** dari Quest Chat/Voice bot utama, namun hadiah **Coins & EXP langsung masuk ke akun utama Anda**.\n` +
      `Bonus Ras/Class/Tier Aktif: **+${bonusCoinsPct}% Quest Coins** · **+${bonusXpPct}% EXP Rate**`,
    fields,
    footerText: 'Gunakan tombol Klaim Semua atau /rpg-quest action:claim',
  });
}
