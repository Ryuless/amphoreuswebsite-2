import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import { getDatabase, getSharedBotConfig } from './db.js';
import { getNpcAffinityBuffs } from './npcData.js';
import { recordQuestProgress } from './questEngine.js';
import { getItemMeta, getSkillMeta } from './rpgCatalog.js';
import { getElementMultiplier } from './statsEngine.js';
import { RPG_COLORS, buildBar, createRpgEmbed } from './ui/rpgEmbeds.js';
import {
  addItemsToInventory,
  consumeItemFromInventory,
  grantUnifiedRewards,
  loadSyncedPlayer,
  spendUnifiedCoins,
} from './userBridge.js';
import { getCurrentRealmWeather, getMapById, getMonsterById } from './worldData.js';
import { recordWorldBossHit } from './worldBossEngine.js';

const activeBattles = new Map();
const playerActiveBattleMap = new Map();
const pendingDuels = new Map();

const BATTLE_IDLE_TTL_MS = 12 * 60 * 1000;

function randInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function generateId(prefix = 'BTL') {
  return `${prefix}-${Date.now().toString(36).slice(-4).toUpperCase()}${randInt(10, 99)}`;
}

export function getActiveBattleForUser(uid) {
  const bId = playerActiveBattleMap.get(String(uid));
  if (!bId) return null;
  const session = activeBattles.get(bId);
  if (!session || Date.now() - session.updatedAt > BATTLE_IDLE_TTL_MS || session.ended) {
    cleanupBattleSession(bId);
    return null;
  }
  return session;
}

export function cleanupBattleSession(battleId) {
  const session = activeBattles.get(battleId);
  if (!session) return;
  if (session.fighterA?.uid) playerActiveBattleMap.delete(session.fighterA.uid);
  if (session.fighterB?.uid) playerActiveBattleMap.delete(session.fighterB.uid);
  activeBattles.delete(battleId);
}

function buildPlayerCombatant(player, { overrideHp = null, overrideMp = null } = {}) {
  const { uid, advDoc, lbDoc, rpgDoc, stats } = player;
  const maxHp = stats.combat.maxHp;
  const maxMp = stats.combat.maxMp;
  const curHp =
    overrideHp !== null
      ? overrideHp
      : Math.max(Math.round(maxHp * 0.25), Math.min(maxHp, Number(rpgDoc.hp ?? maxHp)));
  const curMp = overrideMp !== null ? overrideMp : Math.min(maxMp, Number(rpgDoc.mp ?? maxMp));

  const actives = Array.isArray(rpgDoc.equippedActives) ? rpgDoc.equippedActives.slice(0, 4) : [];
  const cooldowns = {};
  for (const s of actives) cooldowns[s] = 0;

  return {
    isPlayer: true,
    uid,
    name: advDoc.displayName || lbDoc.displayName || 'Citizen',
    tagLine: `${stats.identity.race} · ${stats.identity.cls} (Lv.${stats.identity.level})`,
    hp: curHp,
    maxHp,
    mp: curMp,
    maxMp,
    shield: 0,
    atk: stats.combat.atk,
    matk: stats.combat.matk,
    def: stats.combat.def,
    mdef: stats.combat.mdef,
    spd: stats.combat.spd,
    critRate: stats.combat.critRate,
    critDmg: stats.combat.critDmg,
    evasion: stats.combat.evasion,
    lifesteal: stats.combat.lifesteal,
    healBonus: stats.combat.healBonus + getNpcAffinityBuffs(rpgDoc).healBonus,
    dropLuck: stats.combat.dropLuck + getNpcAffinityBuffs(rpgDoc).dropLuck,
    element: stats.combat.weaponElement || 'Physical',
    mpRegenTurn: stats.combat.mpRegenTurn,
    hpRegenTurnPct: stats.combat.hpRegenTurnPct,
    immuneStun: stats.combat.immuneStun,
    reviveOncePct: stats.combat.reviveOncePct,
    reviveUsed: false,
    berserkLowHp: stats.combat.berserkLowHp,
    elementBoost: stats.combat.elementBoost || {},
    actives,
    skillLevels: rpgDoc.skillLevels || {},
    cooldowns,
    guarding: false,
    debuffs: {},
    inventory: { ...(rpgDoc.inventory || {}) },
    statsRef: stats,
  };
}

function buildEnemyCombatant(monsterObj, { isBoss = false, floor = 0, worldBossDoc = null } = {}) {
  if (worldBossDoc) {
    return {
      isPlayer: false,
      isWorldBoss: true,
      id: worldBossDoc.bossId,
      name: worldBossDoc.name,
      rarity: 'Boss',
      level: worldBossDoc.level,
      hp: worldBossDoc.hp,
      maxHp: worldBossDoc.maxHp,
      mp: 999,
      maxMp: 999,
      shield: 0,
      atk: worldBossDoc.atk,
      matk: worldBossDoc.matk,
      def: worldBossDoc.def,
      mdef: Math.round(worldBossDoc.def * 0.85),
      spd: worldBossDoc.spd,
      critRate: 14,
      critDmg: 165,
      evasion: 4,
      element: worldBossDoc.element || 'Dark',
      skills: worldBossDoc.skills || ['Cataclysm'],
      guarding: false,
      debuffs: {},
      xp: 0,
      coins: [0, 0],
      drops: [],
    };
  }

  return {
    isPlayer: false,
    id: monsterObj.id,
    name: monsterObj.name,
    rarity: monsterObj.rarity || (isBoss ? 'Boss' : 'Normal'),
    level: monsterObj.level,
    floor,
    hp: monsterObj.hp,
    maxHp: monsterObj.hp,
    mp: 120,
    maxMp: 120,
    shield: 0,
    atk: monsterObj.atk,
    matk: monsterObj.matk,
    def: monsterObj.def,
    mdef: Math.round(monsterObj.def * 0.82),
    spd: monsterObj.spd,
    critRate: isBoss ? 14 : 7,
    critDmg: 155,
    evasion: Math.min(20, Math.floor((monsterObj.spd || 10) / 8)),
    element: monsterObj.element || 'Physical',
    skills: monsterObj.skills || ['Heavy Strike'],
    guarding: false,
    debuffs: {},
    xp: monsterObj.xp || 30,
    coins: monsterObj.coins || [20, 40],
    drops: monsterObj.drops || [],
  };
}

function resolveHit({ attacker, defender, scaleStat = 'atk', power = 1.0, element = 'Physical', effect = {}, skillLevel = 1, weather = null }) {
  const weatherAtkMult = attacker.isPlayer && weather ? weather.atkMult || 1 : 1;
  const weatherMatkMult = attacker.isPlayer && weather ? weather.matkMult || 1 : 1;
  const weatherCrit = attacker.isPlayer && weather ? weather.critBonus || 0 : 0;

  // Dodge check (skills cannot be fully dodged easily, halving evasion vs skills)
  const dodgeChance = power > 1 ? defender.evasion * 0.35 : defender.evasion;
  if (Math.random() * 100 < dodgeChance) {
    return { dodged: true, damage: 0, crit: false, elMult: 1, absorbed: 0 };
  }

  let basePower = attacker.atk * weatherAtkMult;
  let useMdef = false;
  if (scaleStat === 'matk') {
    basePower = attacker.matk * weatherMatkMult;
    useMdef = true;
  } else if (scaleStat === 'hybrid') {
    basePower = (attacker.atk * weatherAtkMult + attacker.matk * weatherMatkMult) * 0.6;
  }

  const lvMult = 1 + Math.max(0, skillLevel - 1) * 0.1;
  const berserkMult = attacker.berserkLowHp && attacker.hp <= attacker.maxHp * 0.45 ? 1.25 : 1;
  const elBonus = 1 + (attacker.elementBoost?.[element] || 0);

  let raw = basePower * power * lvMult * berserkMult * elBonus;

  if (effect?.executeMissingHpBonus) {
    const missingPct = Math.max(0, 1 - defender.hp / Math.max(1, defender.maxHp));
    raw *= 1 + effect.executeMissingHpBonus * missingPct;
  }

  const armorMult = defender.debuffs?.armor_break > 0 ? 0.6 : 1;
  const rawDef = useMdef ? defender.mdef : defender.def;
  const effectiveDef = Math.max(0, rawDef * armorMult * (1 - (effect?.ignoreDefPct || 0)));

  const mitigation = 100 / (100 + effectiveDef * 1.15);
  let dmg = raw * mitigation;

  const elMult = getElementMultiplier(element, defender.element);
  dmg *= elMult;

  const totalCritChance = Math.min(95, (attacker.critRate || 5) + (effect?.bonusCrit || 0) + weatherCrit);
  const isCrit = Math.random() * 100 < totalCritChance;
  if (isCrit) {
    dmg *= (attacker.critDmg || 150) / 100;
  }

  if (defender.guarding) {
    dmg *= 0.45;
  }

  dmg *= 0.92 + Math.random() * 0.16;
  let finalDmg = Math.max(3, Math.round(dmg));

  let absorbed = 0;
  if (defender.shield > 0) {
    absorbed = Math.min(defender.shield, finalDmg);
    defender.shield -= absorbed;
    finalDmg -= absorbed;
  }

  defender.hp = Math.max(0, defender.hp - finalDmg);

  // Lifesteal + Human Second Wind revive check
  const totalLs = (attacker.lifesteal || 0) + (effect?.lifestealPct ? effect.lifestealPct * 100 : 0);
  let drained = 0;
  if (totalLs > 0 && finalDmg > 0) {
    drained = Math.max(1, Math.round((finalDmg * totalLs) / 100));
    attacker.hp = Math.min(attacker.maxHp, attacker.hp + drained);
  }

  let revived = false;
  if (defender.hp === 0 && defender.isPlayer && defender.reviveOncePct > 0 && !defender.reviveUsed) {
    defender.reviveUsed = true;
    defender.hp = Math.max(1, Math.round(defender.maxHp * defender.reviveOncePct));
    revived = true;
  }

  // Apply debuffs
  let appliedDebuff = null;
  if (effect?.debuff && defender.hp > 0 && Math.random() <= (effect.chance ?? 0.5)) {
    if (effect.debuff === 'stun' && defender.immuneStun) {
      appliedDebuff = 'immune_stun';
    } else {
      defender.debuffs[effect.debuff] = effect.debuff === 'stun' ? 1 : 3;
      appliedDebuff = effect.debuff;
    }
  }

  return { dodged: false, damage: finalDmg, crit: isCrit, elMult, absorbed, drained, revived, appliedDebuff };
}

function tickTurnMaintenance(fighter, logs) {
  fighter.guarding = false;

  // Cooldown decay
  if (fighter.cooldowns) {
    for (const sk of Object.keys(fighter.cooldowns)) {
      if (fighter.cooldowns[sk] > 0) fighter.cooldowns[sk] -= 1;
    }
  }

  // Player natural MP / HP regen per turn
  if (fighter.isPlayer && fighter.hp > 0) {
    const mpGain = Math.max(4, fighter.mpRegenTurn || 6);
    fighter.mp = Math.min(fighter.maxMp, fighter.mp + mpGain);
    if (fighter.hpRegenTurnPct > 0 && fighter.hp < fighter.maxHp) {
      const regenHp = Math.max(2, Math.round(fighter.maxHp * fighter.hpRegenTurnPct));
      fighter.hp = Math.min(fighter.maxHp, fighter.hp + regenHp);
    }
  }

  // DoT Debuffs (burn, poison, bleed)
  for (const [key, pct] of [
    ['burn', 0.055],
    ['poison', 0.06],
    ['bleed', 0.05],
  ]) {
    if (fighter.debuffs?.[key] > 0 && fighter.hp > 0) {
      const dotDmg = Math.max(4, Math.round(fighter.maxHp * pct));
      fighter.hp = Math.max(0, fighter.hp - dotDmg);
      fighter.debuffs[key] -= 1;
      logs.push(`▸ ${fighter.name} terkena **-${dotDmg} HP** dari efek ${key.toUpperCase()}.`);
      if (fighter.hp === 0 && fighter.isPlayer && fighter.reviveOncePct > 0 && !fighter.reviveUsed) {
        fighter.reviveUsed = true;
        fighter.hp = Math.max(1, Math.round(fighter.maxHp * fighter.reviveOncePct));
        logs.push(`▸ **[Second Wind!]** ${fighter.name} bangkit kembali dengan ${fighter.hp} HP!`);
      }
    }
  }

  if (fighter.debuffs?.armor_break > 0) {
    fighter.debuffs.armor_break -= 1;
  }

  if (fighter.debuffs?.stun > 0) {
    fighter.debuffs.stun -= 1;
    return { stunned: true };
  }
  return { stunned: false };
}

function formatHitTag(res) {
  const tags = [];
  if (res.crit) tags.push('[CRIT!]');
  if (res.elMult > 1.05) tags.push('[WEAK]');
  if (res.elMult < 0.95) tags.push('[RESIST]');
  return tags.length ? ` ${tags.join(' ')}` : '';
}

function executeAiTurn(session) {
  const enemy = session.fighterB;
  const player = session.fighterA;
  const logs = [];

  const maint = tickTurnMaintenance(enemy, logs);
  if (enemy.hp <= 0) return logs;
  if (maint.stunned) {
    logs.push(`▸ **${enemy.name}** terkena STUN dan melewatkan gilirannya!`);
    return logs;
  }

  const useSkill = Math.random() < 0.35 && enemy.skills?.length > 0;
  const chosenSkillName = useSkill
    ? enemy.skills[Math.floor(Math.random() * enemy.skills.length)]
    : 'Serangan Biasa';
  const useMagic = enemy.matk > enemy.atk;
  const res = resolveHit({
    attacker: enemy,
    defender: player,
    scaleStat: useMagic ? 'matk' : 'atk',
    power: useSkill ? 1.25 : 1.0,
    element: enemy.element,
    weather: session.weather,
  });

  if (res.dodged) {
    logs.push(`▸ ${enemy.name} melancarkan ${chosenSkillName}, namun **${player.name} berhasil menghindar!**`);
  } else {
    const absTxt = res.absorbed > 0 ? ` (${res.absorbed} ditahan Shield)` : '';
    logs.push(
      `▸ ${enemy.name} memakai **${chosenSkillName}** -> **-${res.damage} HP** ke ${player.name}${absTxt}${formatHitTag(res)}`
    );
    if (res.revived) {
      logs.push(`▸ **[Second Wind!]** Pasif Human menyelamatkan ${player.name} dari kekalahan!`);
    }
  }
  return logs;
}

export async function startHuntBattle(player) {
  const existing = getActiveBattleForUser(player.uid);
  if (existing) {
    return { ok: false, error: 'Anda masih memiliki pertempuran aktif! Selesaikan atau klik Flee terlebih dahulu.', battle: existing };
  }

  const map = player.map || getMapById(player.rpgDoc?.locationId);
  if (!map || map.safeZone || !map.monsterIds?.length) {
    return { ok: false, error: `Wilayah **${map?.name || 'Safe Zone'}** adalah Zona Aman! Gunakan \`/map travel\` ke wilayah berburu dahulu.` };
  }

  const cost = map.staminaCost || 6;
  const curStam = Number(player.rpgDoc.stamina || 0);
  if (curStam < cost) {
    return { ok: false, error: `Stamina tidak cukup untuk berburu (Butuh **${cost}**, tersisa **${curStam}**). Gunakan \`/rest\` atau makan makanan.` };
  }

  const database = await getDatabase();
  await database.collection('rpgPlayers').updateOne(
    { _id: player.uid },
    { $inc: { stamina: -cost }, $set: { updatedAt: new Date().toISOString() } }
  );

  const weather = getCurrentRealmWeather();
  // Weather rareSpawnBonus weights higher-index Elite/Rare monsters
  let idx = Math.floor(Math.random() * map.monsterIds.length);
  if (Math.random() < (weather.rareSpawnBonus || 0)) {
    idx = map.monsterIds.length - 1;
  }
  const monster = getMonsterById(map.monsterIds[idx]);

  const fighterA = buildPlayerCombatant(player);
  const fighterB = buildEnemyCombatant(monster);
  const battleId = generateId('HNT');

  const session = {
    id: battleId,
    mode: 'hunt',
    mapId: map.id,
    mapName: map.name,
    weather,
    round: 1,
    turn: 'A',
    fighterA,
    fighterB,
    worldBossDamageDealt: 0,
    logs: [`Anda bertemu **[Lv.${monster.level}] ${monster.name}** (${monster.element}) di ${map.name}!`],
    ended: false,
    outcome: null,
    processing: false,
    updatedAt: Date.now(),
  };

  if (fighterB.spd > fighterA.spd) {
    session.logs.push(...executeAiTurn(session));
    if (fighterA.hp <= 0) {
      session.ended = true;
      session.outcome = 'lose';
    }
  }

  activeBattles.set(battleId, session);
  playerActiveBattleMap.set(fighterA.uid, battleId);
  return { ok: true, battle: session };
}

export async function startDungeonFloorBattle(player, { floor, monster, isBoss, chestReward = null }) {
  const existing = getActiveBattleForUser(player.uid);
  if (existing) {
    return { ok: false, error: 'Anda masih memiliki pertempuran aktif! Selesaikan dahulu sebelum menantang Menara.' };
  }

  const stamCost = isBoss ? 12 : 8;
  const curStam = Number(player.rpgDoc.stamina || 0);
  if (curStam < stamCost) {
    return { ok: false, error: `Stamina tidak cukup untuk Lantai ${floor} (Butuh **${stamCost}**, tersisa **${curStam}**).` };
  }

  const database = await getDatabase();
  await database.collection('rpgPlayers').updateOne(
    { _id: player.uid },
    { $inc: { stamina: -stamCost }, $set: { updatedAt: new Date().toISOString() } }
  );

  const weather = getCurrentRealmWeather();
  const fighterA = buildPlayerCombatant(player);
  const fighterB = buildEnemyCombatant(monster, { isBoss, floor });
  const battleId = generateId('DNG');

  const initLogs = [`Memasuki **Menara Amphoreus Lantai ${floor}**: Hadapi **${monster.name}**!`];
  if (chestReward) {
    initLogs.push(`▸ [Bonus Lantai] Menemukan peti harta: **${chestReward}**!`);
  }

  const session = {
    id: battleId,
    mode: 'dungeon',
    floor,
    isDungeonBoss: isBoss,
    mapName: `Tower Floor ${floor}`,
    weather,
    round: 1,
    turn: 'A',
    fighterA,
    fighterB,
    logs: initLogs,
    ended: false,
    outcome: null,
    processing: false,
    updatedAt: Date.now(),
  };

  activeBattles.set(battleId, session);
  playerActiveBattleMap.set(fighterA.uid, battleId);
  return { ok: true, battle: session };
}

export async function startWorldBossBattle(player, bossDoc) {
  const existing = getActiveBattleForUser(player.uid);
  if (existing) {
    return { ok: false, error: 'Anda masih berada di dalam pertempuran aktif lain.' };
  }
  if (!bossDoc || bossDoc.status !== 'alive' || bossDoc.hp <= 0) {
    return { ok: false, error: 'World Boss saat ini telah tumbang dan sedang menunggu respawn.' };
  }

  const stamCost = 14;
  const curStam = Number(player.rpgDoc.stamina || 0);
  if (curStam < stamCost) {
    return { ok: false, error: `Butuh **${stamCost} Stamina** untuk menghadapi World Boss (tersisa **${curStam}**).` };
  }

  const database = await getDatabase();
  await database.collection('rpgPlayers').updateOne(
    { _id: player.uid },
    { $inc: { stamina: -stamCost }, $set: { updatedAt: new Date().toISOString() } }
  );

  const weather = getCurrentRealmWeather();
  const fighterA = buildPlayerCombatant(player);
  const fighterB = buildEnemyCombatant(null, { worldBossDoc: bossDoc });
  const battleId = generateId('WBR');

  const session = {
    id: battleId,
    mode: 'worldboss',
    maxRounds: 6,
    mapName: 'Astral World Boss Arena',
    weather,
    round: 1,
    turn: 'A',
    fighterA,
    fighterB,
    worldBossDamageDealt: 0,
    worldBossKilledNow: false,
    worldBossRewardsSummary: [],
    logs: [`Anda menantang **${bossDoc.name}**! Bertahanlah hingga 6 Ronde untuk memaksimalkan total damage.`],
    ended: false,
    outcome: null,
    processing: false,
    updatedAt: Date.now(),
  };

  activeBattles.set(battleId, session);
  playerActiveBattleMap.set(fighterA.uid, battleId);
  return { ok: true, battle: session };
}

export function createPvpChallenge(challenger, targetPlayer, betCoins = 0) {
  const cBusy = getActiveBattleForUser(challenger.uid);
  const tBusy = getActiveBattleForUser(targetPlayer.uid);
  if (cBusy || tBusy) {
    return { ok: false, error: 'Salah satu pemain sedang berada di tengah pertempuran.' };
  }
  const bet = Math.max(0, Math.floor(Number(betCoins) || 0));
  if (Number(challenger.lbDoc.coins || 0) < bet || Number(targetPlayer.lbDoc.coins || 0) < bet) {
    return { ok: false, error: `Kedua petarung harus memiliki minimal **${bet.toLocaleString('en-US')} Coins** untuk taruhan.` };
  }
  const challengeId = generateId('DUEL');
  pendingDuels.set(challengeId, {
    id: challengeId,
    challengerId: challenger.uid,
    targetId: targetPlayer.uid,
    betCoins: bet,
    createdAt: Date.now(),
  });
  return { ok: true, challengeId, betCoins: bet };
}

export function getPendingDuel(challengeId) {
  const d = pendingDuels.get(challengeId);
  if (!d) return null;
  if (Date.now() - d.createdAt > 180_000) {
    pendingDuels.delete(challengeId);
    return null;
  }
  return d;
}

export async function acceptPvpDuel(challengeId) {
  const duel = getPendingDuel(challengeId);
  if (!duel) return { ok: false, error: 'Tantangan Duel sudah kedaluwarsa atau tidak ditemukan.' };
  pendingDuels.delete(challengeId);

  const [pA, pB] = await Promise.all([loadSyncedPlayer(duel.challengerId), loadSyncedPlayer(duel.targetId)]);
  if (!pA.registered || !pB.registered) {
    return { ok: false, error: 'Salah satu pemain belum terdaftar di Adventurer Guild.' };
  }

  if (duel.betCoins > 0) {
    const sA = await spendUnifiedCoins(pA.uid, duel.betCoins);
    if (!sA.ok) return { ok: false, error: 'Saldo Penantang tidak cukup untuk taruhan Duel.' };
    const sB = await spendUnifiedCoins(pB.uid, duel.betCoins);
    if (!sB.ok) {
      await grantUnifiedRewards(pA.uid, { coins: duel.betCoins, xp: 0 });
      return { ok: false, error: 'Saldo Penerima tantangan tidak cukup untuk taruhan Duel.' };
    }
  }

  const fighterA = buildPlayerCombatant(pA, {
    overrideHp: pA.stats.combat.maxHp,
    overrideMp: pA.stats.combat.maxMp,
  });
  const fighterB = buildPlayerCombatant(pB, {
    overrideHp: pB.stats.combat.maxHp,
    overrideMp: pB.stats.combat.maxMp,
  });

  const battleId = generateId('PVP');
  const firstTurn = fighterB.spd > fighterA.spd ? 'B' : 'A';
  const session = {
    id: battleId,
    mode: 'pvp',
    betCoins: duel.betCoins,
    mapName: 'Aurelia Grand Colosseum',
    weather: getCurrentRealmWeather(),
    round: 1,
    turn: firstTurn,
    fighterA,
    fighterB,
    logs: [
      `Arena Colosseum dibuka! **${fighterA.name}** vs **${fighterB.name}**${duel.betCoins > 0 ? ` (Taruhan: **${duel.betCoins} Coins**)` : ''}.`,
      `▸ **${firstTurn === 'A' ? fighterA.name : fighterB.name}** bergerak lebih cepat!`,
    ],
    ended: false,
    outcome: null,
    processing: false,
    updatedAt: Date.now(),
  };

  activeBattles.set(battleId, session);
  playerActiveBattleMap.set(fighterA.uid, battleId);
  playerActiveBattleMap.set(fighterB.uid, battleId);
  return { ok: true, battle: session };
}

export function rejectPvpDuel(challengeId) {
  pendingDuels.delete(challengeId);
}

async function maybeNotifyLevelUp(client, uid, displayName, prevLevel, nextLevel) {
  if (!client || nextLevel <= prevLevel) return;
  try {
    const cfg = getSharedBotConfig();
    const channelId = cfg?.progression?.levelUpChannelId;
    if (!channelId) return;
    const ch = await client.channels.fetch(channelId).catch(() => null);
    if (!ch || typeof ch.send !== 'function') return;
    const template =
      cfg.progression?.levelUpMessage ||
      'Selamat **{user}**! Kamu berhasil naik ke **Level {level}** melalui petualangan Isekai Amphoreus!';
    const content = String(template)
      .replace(/\{user\}/gi, `<@${uid}>`)
      .replace(/\{username\}/gi, displayName || 'Adventurer')
      .replace(/\{level\}/gi, String(nextLevel))
      .replace(/\{prevLevel\}/gi, String(prevLevel));
    await ch.send({ content }).catch(() => {});
  } catch {
    // Non-fatal progression announcement guard
  }
}

async function finalizeBattle(session, client) {
  session.ended = true;
  const database = await getDatabase();
  const fA = session.fighterA;
  const fB = session.fighterB;

  if (session.mode === 'pvp') {
    const winner = session.outcome === 'win_A' ? fA : fB;
    const loser = session.outcome === 'win_A' ? fB : fA;
    const potCoins = (session.betCoins || 0) * 2 + 120;
    const winXp = 95;
    const loseXp = 25;

    const [winRes] = await Promise.all([
      grantUnifiedRewards(winner.uid, { coins: potCoins, xp: winXp }),
      grantUnifiedRewards(loser.uid, { coins: 15, xp: loseXp }),
      database.collection('rpgPlayers').updateOne(
        { _id: winner.uid },
        { $inc: { 'statsCount.pvpWins': 1, 'statsCount.battlesWon': 1 } }
      ),
      recordQuestProgress(winner.uid, { wins: 1 }),
    ]);

    session.summaryText =
      `◆ Pemenang: **${winner.name}**! Memperoleh **+${winRes.coinsAdded} Coins** & **+${winRes.xpAdded} EXP**.\n` +
      `▸ ${loser.name} memperoleh **+15 Coins** & **+${loseXp} EXP** pengalaman arena.`;
    await maybeNotifyLevelUp(client, winner.uid, winner.name, winRes.prevLevel, winRes.nextLevel);
    cleanupBattleSession(session.id);
    return;
  }

  // Persist survivor HP/MP for solo battles (or revive at 35% HP / 40% MP on defeat)
  const savedHp = session.outcome === 'lose' ? Math.max(25, Math.round(fA.maxHp * 0.35)) : Math.max(1, fA.hp);
  const savedMp = session.outcome === 'lose' ? Math.max(15, Math.round(fA.maxMp * 0.4)) : Math.max(0, fA.mp);
  await database.collection('rpgPlayers').updateOne(
    { _id: fA.uid },
    {
      $set: {
        hp: savedHp,
        mp: savedMp,
        updatedAt: new Date().toISOString(),
      },
    }
  );

  if (session.mode === 'worldboss') {
    const dealt = session.worldBossDamageDealt || 0;
    const wbCoins = Math.min(450, Math.max(35, Math.round(dealt * 0.08)));
    const wbXp = Math.min(500, Math.max(40, Math.round(dealt * 0.1)));
    const res = await grantUnifiedRewards(fA.uid, { coins: wbCoins, xp: wbXp });
    await maybeNotifyLevelUp(client, fA.uid, fA.name, res.prevLevel, res.nextLevel);
    session.summaryText =
      `◆ Total Kontribusi Damage ke World Boss: **${dealt.toLocaleString('en-US')} DMG**\n` +
      `▸ Imbalan Pertempuran: **+${res.coinsAdded} Coins** · **+${res.xpAdded} EXP**` +
      (session.worldBossKilledNow
        ? `\n◆ **VICTORY GLOBAL!** World Boss TUMBANG oleh pukulan Anda! Hadiah Global telah dikirim ke semua peserta.`
        : '');
    cleanupBattleSession(session.id);
    return;
  }

  if (session.outcome === 'win') {
    const baseCoins = randInt(fB.coins[0], fB.coins[1]);
    const coinsFinal = Math.round(baseCoins * (session.weather.coinsMult || 1));
    const xpFinal = Math.round(fB.xp * (session.weather.xpMult || 1) * (fA.statsRef?.economy?.xpBonusMult || 1));

    const itemDrops = {};
    for (const d of fB.drops || []) {
      const chance = Math.min(0.98, d.chance + (fA.dropLuck || 0) + (session.weather.dropLuckBonus || 0));
      if (Math.random() <= chance) {
        itemDrops[d.itemId] = (itemDrops[d.itemId] || 0) + randInt(d.qty[0], d.qty[1]);
      }
    }

    const isElite = ['Elite', 'Rare', 'Boss'].includes(fB.rarity);
    const incOps = { 'statsCount.monstersKilled': 1, 'statsCount.battlesWon': 1 };
    if (isElite) incOps['statsCount.elitesKilled'] = 1;
    if (session.mode === 'dungeon') incOps['statsCount.dungeonClears'] = 1;

    const questEv = { kills: 1, wins: 1 };
    if (isElite) questEv.elites = 1;
    if (session.mode === 'dungeon') {
      questEv.dungeon = 1;
      questEv.maxFloor = session.floor;
      if (session.isDungeonBoss) questEv.dungeonBoss = 1;
    }

    const updatePlayer = { $inc: incOps, $set: { updatedAt: new Date().toISOString() } };
    if (session.mode === 'dungeon') {
      updatePlayer.$max = {
        'dungeon.maxFloorCleared': session.floor,
        'dungeon.highestCheckpoint': session.floor % 5 === 0 ? session.floor : 1,
      };
    }

    const [rewardRes] = await Promise.all([
      grantUnifiedRewards(fA.uid, { coins: coinsFinal, xp: xpFinal }),
      addItemsToInventory(fA.uid, itemDrops),
      database.collection('rpgPlayers').updateOne({ _id: fA.uid }, updatePlayer),
      recordQuestProgress(fA.uid, questEv),
    ]);

    await maybeNotifyLevelUp(client, fA.uid, fA.name, rewardRes.prevLevel, rewardRes.nextLevel);

    const dropStr =
      Object.keys(itemDrops).length > 0
        ? Object.entries(itemDrops)
            .map(([id, q]) => `**${q}x ${getItemMeta(id)?.name || id}**`)
            .join(', ')
        : 'Tidak ada item drop';

    session.summaryText =
      `◆ **VICTORY!** Mengalahkan **${fB.name}**.\n` +
      `▸ Hadiah: **+${rewardRes.coinsAdded} Coins** · **+${rewardRes.xpAdded} EXP**` +
      (rewardRes.leveledUp ? ` (**NAIK LEVEL ke Lv.${rewardRes.nextLevel}!** +3 Stat & +1 Skill Pt)` : '') +
      `\n▸ Loot: ${dropStr}`;
  } else if (session.outcome === 'flee') {
    session.summaryText = `◆ Anda berhasil melarikan diri dengan selamat.`;
  } else {
    session.summaryText =
      `◆ **DEFEAT!** Anda tumbang di hadapan **${fB.name}**.\n` +
      `▸ Para healer Guild mengevakuasi Anda ke pos aman (**HP pulih 35%, MP pulih 40%**).`;
  }

  cleanupBattleSession(session.id);
}

export async function processBattleAction(interaction, battleId, actionKey) {
  const session = activeBattles.get(battleId);
  if (!session || session.ended) {
    return { ok: false, error: 'Sesi pertempuran ini sudah berakhir atau kedaluwarsa.' };
  }

  const actorUid = interaction.user.id;
  const isPvp = session.mode === 'pvp';
  const currentActor = session.turn === 'A' ? session.fighterA : session.fighterB;
  const opponent = session.turn === 'A' ? session.fighterB : session.fighterA;

  if (actorUid !== currentActor.uid) {
    return {
      ok: false,
      error: isPvp
        ? `Sekarang giliran **${currentActor.name}**!`
        : 'Ini adalah pertempuran pribadi pemain lain.',
    };
  }

  if (session.processing) {
    return { ok: false, error: 'Sedang memproses giliran sebelumnya, tunggu sebentar...' };
  }

  session.processing = true;
  session.updatedAt = Date.now();
  const roundLogs = [];

  try {
    const actorMaint = tickTurnMaintenance(currentActor, roundLogs);
    if (currentActor.hp <= 0) {
      session.outcome = isPvp ? (session.turn === 'A' ? 'win_B' : 'win_A') : 'lose';
      await finalizeBattle(session, interaction.client);
      session.logs = [...session.logs, ...roundLogs].slice(-6);
      return { ok: true, battle: session };
    }

    if (actorMaint.stunned && actionKey !== 'flee') {
      roundLogs.push(`▸ **${currentActor.name}** terkena STUN dan tidak bisa bergerak!`);
    } else if (actionKey === 'atk') {
      const res = resolveHit({
        attacker: currentActor,
        defender: opponent,
        scaleStat: currentActor.element === 'Light' && currentActor.matk > currentActor.atk ? 'matk' : 'atk',
        power: 1.0,
        element: currentActor.element,
        weather: session.weather,
      });
      if (res.dodged) {
        roundLogs.push(`▸ ${currentActor.name} menyerang, namun **${opponent.name} menghindar!**`);
      } else {
        roundLogs.push(
          `▸ ${currentActor.name} menyerang -> **-${res.damage} HP** ke ${opponent.name}${formatHitTag(res)}` +
            (res.drained > 0 ? ` (+${res.drained} HP Lifesteal)` : '')
        );
        if (session.mode === 'worldboss' && res.damage > 0) {
          session.worldBossDamageDealt += res.damage;
          const wbRes = await recordWorldBossHit({
            uid: currentActor.uid,
            displayName: currentActor.name,
            damage: res.damage,
          });
          if (wbRes.killedNow) session.worldBossKilledNow = true;
        }
      }
    } else if (actionKey.startsWith('sk')) {
      const idx = Number(actionKey.slice(2));
      const skillId = currentActor.actives[idx];
      const sk = getSkillMeta(skillId);
      if (!sk) return { ok: false, error: 'Skill tidak ditemukan di slot ini.' };
      if ((currentActor.cooldowns[sk.id] || 0) > 0) {
        return { ok: false, error: `Skill **${sk.name}** masih cooldown ${currentActor.cooldowns[sk.id]} giliran.` };
      }
      if (currentActor.mp < sk.mpCost) {
        return { ok: false, error: `MP tidak mencukupi untuk **${sk.name}** (Butuh ${sk.mpCost} MP, punya ${currentActor.mp} MP).` };
      }

      currentActor.mp -= sk.mpCost;
      currentActor.cooldowns[sk.id] = sk.cooldown || 1;
      const skLv = Number(currentActor.skillLevels?.[sk.id] || 1);

      if (sk.effect?.healPct) {
        const healAmt = Math.max(10, Math.round(currentActor.maxHp * sk.effect.healPct * (1 + (currentActor.healBonus || 0))));
        currentActor.hp = Math.min(currentActor.maxHp, currentActor.hp + healAmt);
        roundLogs.push(`▸ **${currentActor.name}** memakai **${sk.name}** -> Pulih **+${healAmt} HP**!`);
      }
      if (sk.effect?.selfShieldPct) {
        const sh = Math.round(currentActor.maxHp * sk.effect.selfShieldPct);
        currentActor.shield += sh;
        roundLogs.push(`▸ Mendapat **+${sh} Shield** pelindung!`);
      }

      if (sk.power > 0 && !(sk.id === 'al_elixir_mist')) {
        const res = resolveHit({
          attacker: currentActor,
          defender: opponent,
          scaleStat: sk.scaleStat,
          power: sk.power,
          element: sk.element,
          effect: sk.effect,
          skillLevel: skLv,
          weather: session.weather,
        });
        if (res.dodged) {
          roundLogs.push(`▸ **${sk.name}** meleset karena ${opponent.name} menghindar!`);
        } else {
          roundLogs.push(
            `▸ **[${sk.name}]** -> **-${res.damage} HP** ke ${opponent.name}${formatHitTag(res)}` +
              (res.appliedDebuff && res.appliedDebuff !== 'immune_stun' ? ` [+${res.appliedDebuff.toUpperCase()}]` : '')
          );
          if (session.mode === 'worldboss' && res.damage > 0) {
            session.worldBossDamageDealt += res.damage;
            const wbRes = await recordWorldBossHit({
              uid: currentActor.uid,
              displayName: currentActor.name,
              damage: res.damage,
            });
            if (wbRes.killedNow) session.worldBossKilledNow = true;
          }
        }
      }
    } else if (actionKey === 'guard') {
      currentActor.guarding = true;
      currentActor.mp = Math.min(currentActor.maxMp, currentActor.mp + 15);
      roundLogs.push(`▸ **${currentActor.name}** bertahan (**-55% DMG masuk** & memulihkan **+15 MP**).`);
    } else if (actionKey === 'pot') {
      const potOrder = ['hp_potion_l', 'hp_potion_m', 'hp_potion_s'];
      const chosenId = potOrder.find((id) => (currentActor.inventory?.[id] || 0) > 0);
      if (!chosenId) {
        return { ok: false, error: 'Anda tidak memiliki Healing Potion di tas! Beli di `/shop` atau buat via `/brew`.' };
      }
      const okConsume = await consumeItemFromInventory(currentActor.uid, chosenId, 1);
      if (!okConsume) {
        return { ok: false, error: 'Stok potion Anda habis.' };
      }
      currentActor.inventory[chosenId] = Math.max(0, (currentActor.inventory[chosenId] || 1) - 1);
      const item = getItemMeta(chosenId);
      const healAmt = Math.round((item?.effect?.hpRestore || 140) * (1 + (currentActor.healBonus || 0)));
      currentActor.hp = Math.min(currentActor.maxHp, currentActor.hp + healAmt);
      if (item?.effect?.clearDebuffs) currentActor.debuffs = {};
      roundLogs.push(`▸ Meminum **${item?.name || chosenId}** -> Pulih **+${healAmt} HP**!`);
    } else if (actionKey === 'bomb') {
      if ((currentActor.inventory?.aether_bomb || 0) <= 0) {
        return { ok: false, error: 'Anda tidak memiliki **Alchemical Aether Bomb** (`aether_bomb`).' };
      }
      const okConsume = await consumeItemFromInventory(currentActor.uid, 'aether_bomb', 1);
      if (!okConsume) return { ok: false, error: 'Aether Bomb Anda habis.' };
      currentActor.inventory.aether_bomb -= 1;
      const bombDmg = 320;
      opponent.hp = Math.max(0, opponent.hp - bombDmg);
      opponent.debuffs.burn = 3;
      roundLogs.push(`▸ Melempar **Aether Bomb** -> **-${bombDmg} True Fire DMG** + Burn ke ${opponent.name}!`);
      if (session.mode === 'worldboss') {
        session.worldBossDamageDealt += bombDmg;
        const wbRes = await recordWorldBossHit({
          uid: currentActor.uid,
          displayName: currentActor.name,
          damage: bombDmg,
        });
        if (wbRes.killedNow) session.worldBossKilledNow = true;
      }
    } else if (actionKey === 'flee') {
      if (isPvp) {
        session.outcome = session.turn === 'A' ? 'win_B' : 'win_A';
        roundLogs.push(`▸ **${currentActor.name}** menyerah dan mundur dari Colosseum.`);
        await finalizeBattle(session, interaction.client);
        session.logs = [...session.logs, ...roundLogs].slice(-6);
        return { ok: true, battle: session };
      }
      if (session.mode === 'worldboss' || Math.random() < 0.85) {
        session.outcome = 'flee';
        roundLogs.push(`▸ **${currentActor.name}** mundur secara taktis dari medan perang.`);
        await finalizeBattle(session, interaction.client);
        session.logs = [...session.logs, ...roundLogs].slice(-6);
        return { ok: true, battle: session };
      }
      roundLogs.push(`▸ Upaya kabur gagal! Musuh menghalangi jalan keluar!`);
    }

    // Check enemy / opponent KO immediately
    if (opponent.hp <= 0) {
      if (isPvp) {
        session.outcome = session.turn === 'A' ? 'win_A' : 'win_B';
      } else {
        session.outcome = 'win';
      }
      await finalizeBattle(session, interaction.client);
      session.logs = [...session.logs, ...roundLogs].slice(-6);
      return { ok: true, battle: session };
    }

    if (isPvp) {
      session.turn = session.turn === 'A' ? 'B' : 'A';
      if (session.turn === 'A') session.round += 1;
    } else {
      // AI Monster / World Boss retaliates
      const aiLogs = executeAiTurn(session);
      roundLogs.push(...aiLogs);

      if (currentActor.hp <= 0) {
        session.outcome = 'lose';
        await finalizeBattle(session, interaction.client);
      } else if (session.mode === 'worldboss' && session.round >= (session.maxRounds || 6)) {
        session.outcome = 'win';
        roundLogs.push(`▸ Sesi serangan 6 Ronde World Boss selesai!`);
        await finalizeBattle(session, interaction.client);
      } else {
        session.round += 1;
      }
    }

    session.logs = [...session.logs, ...roundLogs].slice(-6);
    return { ok: true, battle: session };
  } finally {
    session.processing = false;
  }
}

export function buildBattleEmbed(session) {
  const fA = session.fighterA;
  const fB = session.fighterB;
  const turnName = session.turn === 'A' ? fA.name : fB.name;

  const debuffsStr = (f) => {
    const active = Object.entries(f.debuffs || {})
      .filter(([, turns]) => turns > 0)
      .map(([k, t]) => `[${k.toUpperCase()} ${t}]`);
    return active.length > 0 ? `\n▸ Status: ${active.join(' ')}` : '';
  };

  const fields = [
    {
      name: `${fA.name} (${fA.element})`,
      value:
        `HP: **${fA.hp}/${fA.maxHp}** ${buildBar(fA.hp, fA.maxHp, 10)}\n` +
        `MP: **${fA.mp}/${fA.maxMp}** ${buildBar(fA.mp, fA.maxMp, 8)}` +
        (fA.shield > 0 ? `\n▸ Shield: **${fA.shield}**` : '') +
        debuffsStr(fA),
      inline: true,
    },
    {
      name: `${fB.name} (${fB.element})`,
      value:
        `HP: **${fB.hp}/${fB.maxHp}** ${buildBar(fB.hp, fB.maxHp, 10)}\n` +
        (fB.isPlayer
          ? `MP: **${fB.mp}/${fB.maxMp}** ${buildBar(fB.mp, fB.maxMp, 8)}`
          : `Lv.${fB.level} · **${fB.rarity}** · ATK ${fB.atk}`) +
        debuffsStr(fB),
      inline: true,
    },
  ];

  if (session.logs?.length > 0) {
    fields.push({
      name: 'Log Pertempuran',
      value: session.logs.join('\n'),
      inline: false,
    });
  }

  if (session.ended && session.summaryText) {
    fields.push({
      name: 'Hasil Akhir',
      value: session.summaryText,
      inline: false,
    });
  }

  const color = session.ended
    ? session.outcome === 'lose'
      ? RPG_COLORS.TERRACOTTA
      : session.outcome === 'flee'
      ? RPG_COLORS.SLATE
      : RPG_COLORS.LAUREL
    : RPG_COLORS.COBALT;

  return createRpgEmbed({
    color,
    section: `${session.mapName} · Cuaca: ${session.weather?.name || 'Normal'}`,
    title: session.ended
      ? `Pertempuran Selesai · Ronde ${session.round}`
      : `Turn-Based Battle · Ronde ${session.round} (Giliran: ${turnName})`,
    fields,
    footerText: session.ended
      ? 'HP, MP, EXP & Coins tersinkronisasi realtime ke akun Amphoreus Anda.'
      : 'Pilih aksi menggunakan tombol interaktif di bawah.',
  });
}

export function buildBattleComponents(session) {
  if (session.ended) {
    if (session.mode === 'dungeon' && session.outcome === 'win') {
      const nextFloor = (session.floor || 1) + 1;
      return [
        new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId(`rpg_dng:climb:${nextFloor}`)
            .setLabel(`Lanjut ke Lantai ${nextFloor}`)
            .setStyle(ButtonStyle.Success),
          new ButtonBuilder()
            .setCustomId(`rpg_dng:shrine`)
            .setLabel('Pulih di Sanctuary Inn')
            .setStyle(ButtonStyle.Secondary)
        ),
      ];
    }
    return [];
  }

  const actor = session.turn === 'A' ? session.fighterA : session.fighterB;
  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`rpg_btl:${session.id}:atk`)
      .setLabel('Attack')
      .setStyle(ButtonStyle.Danger)
  );

  for (let i = 0; i < (actor.actives?.length || 0); i += 1) {
    const sk = getSkillMeta(actor.actives[i]);
    if (!sk) continue;
    const cd = actor.cooldowns?.[sk.id] || 0;
    const disabled = cd > 0 || actor.mp < sk.mpCost;
    const label = cd > 0 ? `${sk.name} (CD ${cd})` : `${sk.name} (${sk.mpCost}MP)`;
    row1.addComponents(
      new ButtonBuilder()
        .setCustomId(`rpg_btl:${session.id}:sk${i}`)
        .setLabel(label.slice(0, 80))
        .setStyle(ButtonStyle.Primary)
        .setDisabled(disabled)
    );
  }

  const potCount =
    (actor.inventory?.hp_potion_l || 0) +
    (actor.inventory?.hp_potion_m || 0) +
    (actor.inventory?.hp_potion_s || 0);
  const bombCount = actor.inventory?.aether_bomb || 0;

  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`rpg_btl:${session.id}:guard`)
      .setLabel('Guard (+15 MP)')
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`rpg_btl:${session.id}:pot`)
      .setLabel(`Potion (${potCount})`)
      .setStyle(ButtonStyle.Success)
      .setDisabled(potCount <= 0),
    new ButtonBuilder()
      .setCustomId(`rpg_btl:${session.id}:bomb`)
      .setLabel(`Aether Bomb (${bombCount})`)
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(bombCount <= 0),
    new ButtonBuilder()
      .setCustomId(`rpg_btl:${session.id}:flee`)
      .setLabel(session.mode === 'pvp' ? 'Menyerah' : 'Flee')
      .setStyle(ButtonStyle.Secondary)
  );

  return [row1, row2];
}
