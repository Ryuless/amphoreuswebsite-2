import { getDatabase } from './db.js';
import { recordQuestProgress } from './questEngine.js';
import { RPG_COLORS, buildBar, createRpgEmbed, formatDurationCompact } from './ui/rpgEmbeds.js';
import { addItemsToInventory, grantUnifiedRewards } from './userBridge.js';

export const WORLD_BOSS_ROSTER = [
  {
    id: 'wb_abyssal_cetus',
    name: 'Abyssal Leviathan Cetus',
    title: 'Penguasa Palung Kabut Kuno',
    level: 50,
    element: 'Water',
    maxHp: 32000,
    atk: 190,
    matk: 215,
    def: 95,
    spd: 55,
    skills: ['Abyssal Maelstrom', 'Tidal Oblivion'],
    respawnMs: 45 * 60 * 1000,
    baseReward: { coins: 750, xp: 680 },
  },
  {
    id: 'wb_tartarus_ifrit',
    name: 'Tartarus Overlord Ifrit',
    title: 'Raja Bara Retakan Neraka',
    level: 56,
    element: 'Fire',
    maxHp: 40000,
    atk: 230,
    matk: 245,
    def: 108,
    spd: 62,
    skills: ['Hellfire Cataclysm', 'Scorching Nova'],
    respawnMs: 45 * 60 * 1000,
    baseReward: { coins: 950, xp: 880 },
  },
  {
    id: 'wb_chronos_dragon',
    name: 'Chronos Astral Star-Dragon',
    title: 'Naga Penjaga Puncak Celestial',
    level: 62,
    element: 'Light',
    maxHp: 50000,
    atk: 265,
    matk: 280,
    def: 120,
    spd: 72,
    skills: ['Chrono Collapse', 'Astral Judgement'],
    respawnMs: 45 * 60 * 1000,
    baseReward: { coins: 1250, xp: 1180 },
  },
];

function createSpawnDoc(index = 0) {
  const tpl = WORLD_BOSS_ROSTER[index % WORLD_BOSS_ROSTER.length];
  return {
    _id: 'worldBoss',
    rotationIdx: index % WORLD_BOSS_ROSTER.length,
    bossId: tpl.id,
    name: tpl.name,
    title: tpl.title,
    level: tpl.level,
    element: tpl.element,
    maxHp: tpl.maxHp,
    hp: tpl.maxHp,
    atk: tpl.atk,
    matk: tpl.matk,
    def: tpl.def,
    spd: tpl.spd,
    skills: tpl.skills,
    status: 'alive',
    spawnedAt: Date.now(),
    defeatedAt: null,
    respawnAt: null,
    killerId: null,
    killerName: null,
    participants: {},
  };
}

export async function getOrSpawnWorldBoss() {
  const database = await getDatabase();
  const col = database.collection('rpgWorld');
  let doc = await col.findOne({ _id: 'worldBoss' });

  if (!doc) {
    doc = createSpawnDoc(0);
    await col.replaceOne({ _id: 'worldBoss' }, doc, { upsert: true });
    return doc;
  }

  if (doc.status === 'defeated' && doc.respawnAt && Date.now() >= doc.respawnAt) {
    const nextIdx = (Number(doc.rotationIdx || 0) + 1) % WORLD_BOSS_ROSTER.length;
    doc = createSpawnDoc(nextIdx);
    await col.replaceOne({ _id: 'worldBoss' }, doc, { upsert: true });
    return doc;
  }

  return doc;
}

export async function recordWorldBossHit({ uid, displayName, damage }) {
  const dmg = Math.max(1, Math.round(Number(damage) || 1));
  const database = await getDatabase();
  const col = database.collection('rpgWorld');

  const current = await getOrSpawnWorldBoss();
  if (current.status !== 'alive' || current.hp <= 0) {
    return { ok: false, boss: current, alreadyDefeated: true };
  }

  const nextHp = Math.max(0, Number(current.hp) - dmg);
  const actualDamage = Number(current.hp) - nextHp;
  const tpl = WORLD_BOSS_ROSTER[current.rotationIdx % WORLD_BOSS_ROSTER.length] || WORLD_BOSS_ROSTER[0];
  const killedNow = nextHp === 0;

  const setUpdate = {
    hp: nextHp,
    [`participants.${uid}.name`]: displayName || 'Citizen',
    updatedAt: new Date().toISOString(),
  };
  if (killedNow) {
    setUpdate.status = 'defeated';
    setUpdate.defeatedAt = Date.now();
    setUpdate.respawnAt = Date.now() + (tpl.respawnMs || 45 * 60 * 1000);
    setUpdate.killerId = uid;
    setUpdate.killerName = displayName || 'Citizen';
  }

  const updated = await col.findOneAndUpdate(
    { _id: 'worldBoss', status: 'alive' },
    {
      $set: setUpdate,
      $inc: {
        [`participants.${uid}.totalDamage`]: actualDamage,
        [`participants.${uid}.hits`]: 1,
      },
    },
    { returnDocument: 'after' }
  );

  if (!updated) {
    const latest = await col.findOne({ _id: 'worldBoss' });
    return { ok: false, boss: latest, alreadyDefeated: true };
  }

  await Promise.all([
    database.collection('rpgPlayers').updateOne(
      { _id: uid },
      { $inc: { 'statsCount.worldBossHits': 1 } }
    ),
    recordQuestProgress(uid, { worldBoss: 1 }),
  ]);

  let rewardsDistributed = [];
  if (killedNow) {
    rewardsDistributed = await distributeWorldBossVictory(updated, tpl, uid);
  }

  return {
    ok: true,
    boss: updated,
    damageDealt: actualDamage,
    killedNow,
    rewardsDistributed,
  };
}

async function distributeWorldBossVictory(bossDoc, tpl, killerId) {
  const entries = Object.entries(bossDoc.participants || {}).sort(
    (a, b) => (b[1]?.totalDamage || 0) - (a[1]?.totalDamage || 0)
  );
  const summary = [];

  for (let i = 0; i < entries.length; i += 1) {
    const [pid, info] = entries[i];
    const rank = i + 1;
    const isKiller = pid === killerId;
    const rankMult = rank === 1 ? 2.0 : rank === 2 ? 1.55 : rank === 3 ? 1.3 : 1.0;
    const killerBonus = isKiller ? 1.25 : 1.0;

    const coins = Math.round(tpl.baseReward.coins * rankMult * killerBonus);
    const xp = Math.round(tpl.baseReward.xp * rankMult * killerBonus);
    const items = {
      boss_core: rank === 1 || isKiller ? 2 : 1,
      astral_ticket: rank <= 3 ? 2 : 1,
      starlight_dust: rank === 1 ? 3 : 1,
    };

    await Promise.all([
      grantUnifiedRewards(pid, { coins, xp }),
      addItemsToInventory(pid, items),
    ]);

    summary.push({
      uid: pid,
      name: info?.name || 'Citizen',
      rank,
      totalDamage: info?.totalDamage || 0,
      isKiller,
      coins,
      xp,
      items,
    });
  }

  return summary;
}

export function buildWorldBossEmbed(bossDoc) {
  const isAlive = bossDoc.status === 'alive' && bossDoc.hp > 0;
  const participants = Object.entries(bossDoc.participants || {})
    .map(([uid, info]) => ({ uid, ...info }))
    .sort((a, b) => (b.totalDamage || 0) - (a.totalDamage || 0))
    .slice(0, 8);

  const rankingLines =
    participants.length > 0
      ? participants
          .map(
            (p, idx) =>
              `\`#${idx + 1}\` **${p.name}** — **${(p.totalDamage || 0).toLocaleString('en-US')} DMG** (${p.hits || 0} serangan)`
          )
          .join('\n')
      : 'Belum ada Adventurer yang menyerang World Boss siklus ini.';

  if (!isAlive) {
    const waitMs = Math.max(0, (bossDoc.respawnAt || 0) - Date.now());
    return createRpgEmbed({
      color: RPG_COLORS.LAUREL,
      section: 'Amphoreus Global Raid · Defeated',
      title: `${bossDoc.name} Telah Ditaklukkan!`,
      description:
        `Pukulan Terakhir oleh **${bossDoc.killerName || 'Pahlawan'}**.\n` +
        `Hadiah **Boss Core, Astral Ticket, Coins & EXP** telah dibagikan kepada seluruh kontributor.\n\n` +
        `◆ Boss Berikutnya Muncul Dalam: **${formatDurationCompact(waitMs)}**`,
      fields: [
        { name: 'Klasemen Kontribusi Damage', value: rankingLines, inline: false },
      ],
    });
  }

  return createRpgEmbed({
    color: RPG_COLORS.TERRACOTTA,
    section: `World Boss Raid · ${bossDoc.element}`,
    title: `[Lv.${bossDoc.level}] ${bossDoc.name}`,
    description:
      `*${bossDoc.title}*\n\n` +
      `◆ **HP Boss:** **${bossDoc.hp.toLocaleString('en-US')} / ${bossDoc.maxHp.toLocaleString('en-US')}**\n` +
      `${buildBar(bossDoc.hp, bossDoc.maxHp, 16)}\n` +
      `▸ Stat: **ATK ${bossDoc.atk}** · **MATK ${bossDoc.matk}** · **DEF ${bossDoc.def}** · **SPD ${bossDoc.spd}**`,
    fields: [
      { name: 'Klasemen Damage Saat Ini', value: rankingLines, inline: false },
      {
        name: 'Hadiah Kemenangan Global',
        value: 'Coins & EXP besar + **Boss Core**, **Astral Ticket**, & **Starlight Dust** (2x untuk Top #1 Damage + Bonus Last Hit!).',
        inline: false,
      },
    ],
    footerText: 'Tekan tombol Tantang World Boss di bawah (Butuh 14 Stamina)',
  });
}
