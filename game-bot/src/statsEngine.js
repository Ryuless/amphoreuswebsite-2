import { getItemMeta, getSkillMeta } from './rpgCatalog.js';

/**
 * Distinct Isekai RPG racial traits & stat modifiers (completely separate from main bot Chat/Voice XP bonuses).
 */
export const RPG_RACE_MODS = {
  Human: {
    title: 'Adaptable Tactician',
    traitName: 'Indomitable Will',
    traitDesc: '+10% semua stat dasar, +10% Gold Job/Quest, & 1x bangkit (20% HP) saat terkena lethal hit.',
    attrMult: { str: 1.1, agi: 1.1, int: 1.1, vit: 1.1, luk: 1.1 },
    bonus: { jobCoinsMult: 0.1, questCoinsMult: 0.1, reviveOncePct: 0.2 },
  },
  Elf: {
    title: 'Sylvan Windweaver',
    traitName: 'Astral Reflex',
    traitDesc: '+18% AGI, +14% INT, +10% Evasion, & +15% Wind DMG.',
    attrMult: { str: 0.95, agi: 1.18, int: 1.14, vit: 0.96, luk: 1.08 },
    bonus: { evasion: 10, critRate: 5, elementBoost: { Wind: 0.15 } },
  },
  Dwaft: {
    title: 'Ironclad Runesmith',
    traitName: 'Stoneheart Bulwark',
    traitDesc: '+22% VIT, +15% STR, +18% DEF, +15% Forge Enhance Rate, & kebal Stun.',
    attrMult: { str: 1.15, agi: 0.92, int: 0.95, vit: 1.22, luk: 1.05 },
    bonus: { defMult: 0.18, forgeSuccessBonus: 0.15, immuneStun: true },
  },
  Demon: {
    title: 'Hellfire Sovereign',
    traitName: 'Abyssal Bloodpact',
    traitDesc: '+22% STR, +15% INT, +16% Crit DMG, +8% Lifesteal, & semakin kuat saat HP rendah.',
    attrMult: { str: 1.22, agi: 1.06, int: 1.15, vit: 0.98, luk: 1.02 },
    bonus: { critDmg: 16, lifesteal: 8, berserkLowHp: true },
  },
  Angel: {
    title: 'Celestial Seraph',
    traitName: 'Seraphic Grace',
    traitDesc: '+20% INT, +18% Max MP, +15% Heal Power, +15% Light DMG, & +6% HP/MP regen per giliran.',
    attrMult: { str: 0.96, agi: 1.04, int: 1.2, vit: 1.08, luk: 1.1 },
    bonus: { maxMpMult: 0.18, healBonus: 0.15, hpRegenTurnPct: 0.06, mpRegenTurnPct: 0.08, elementBoost: { Light: 0.15 } },
  },
};

/**
 * Distinct Isekai RPG class base growth & combat focus (separate from main bot Chat/Voice roles).
 */
export const RPG_CLASS_ARCHETYPES = {
  Swordman: {
    roleLabel: 'Vanguard Striker',
    base: { str: 14, agi: 10, int: 6, vit: 13, luk: 7 },
    perLevel: { str: 2.6, agi: 1.5, int: 0.8, vit: 2.2, luk: 1.0 },
    combatFocus: '+12% Sword/Physical DMG & pertahanan seimbang.',
  },
  Archery: {
    roleLabel: 'Precision Marksman',
    base: { str: 11, agi: 16, int: 7, vit: 8, luk: 12 },
    perLevel: { str: 1.8, agi: 2.8, int: 0.9, vit: 1.3, luk: 2.1 },
    combatFocus: 'Crit Rate, kecepatan SPD & tembus armor tertinggi.',
  },
  Mage: {
    roleLabel: 'Arcane Weaver',
    base: { str: 5, agi: 9, int: 18, vit: 8, luk: 10 },
    perLevel: { str: 0.6, agi: 1.4, int: 3.1, vit: 1.3, luk: 1.5 },
    combatFocus: 'Burst MATK & pool MP maksimal untuk sihir elemen.',
  },
  Alchemist: {
    roleLabel: 'Tactical Bio-Brewer',
    base: { str: 7, agi: 10, int: 15, vit: 10, luk: 11 },
    perLevel: { str: 1.0, agi: 1.6, int: 2.4, vit: 1.7, luk: 1.8 },
    combatFocus: 'DoT Poison/Acid, Sustain Heal & +25% bonus Potion / Brew double.',
  },
  Blacksmith: {
    roleLabel: 'Forge Juggernaut',
    base: { str: 15, agi: 7, int: 8, vit: 16, luk: 8 },
    perLevel: { str: 2.5, agi: 1.0, int: 1.1, vit: 2.8, luk: 1.2 },
    combatFocus: 'Max HP/DEF tertinggi, Shield kuat & +20% bonus stat Equipment.',
  },
};

export const RPG_TIER_BLESSINGS = {
  Primodial: { allStatMult: 1.2, dropLuck: 0.25, shopDiscount: 0.2, xpBonus: 0.15 },
  Titan: { allStatMult: 1.15, dropLuck: 0.18, shopDiscount: 0.15, xpBonus: 0.1 },
  Olimpus: { allStatMult: 1.1, dropLuck: 0.12, shopDiscount: 0.1, xpBonus: 0.08 },
  Demigod: { allStatMult: 1.06, dropLuck: 0.06, shopDiscount: 0.05, xpBonus: 0.05 },
  Mortal: { allStatMult: 1.0, dropLuck: 0.02, shopDiscount: 0, xpBonus: 0.05 },
};

const RANK_MULTIPLIER = {
  F: 1.0,
  E: 1.05,
  D: 1.1,
  C: 1.16,
  B: 1.22,
  A: 1.28,
  S: 1.34,
  SS: 1.4,
  SSS: 1.48,
};

const RANK_STAMINA_BONUS = {
  F: 0,
  E: 10,
  D: 20,
  C: 35,
  B: 50,
  A: 65,
  S: 80,
  SS: 100,
  SSS: 120,
};

const ELEMENT_CHART = {
  Fire: { strong: 'Wind', weak: 'Water' },
  Wind: { strong: 'Earth', weak: 'Fire' },
  Earth: { strong: 'Water', weak: 'Wind' },
  Water: { strong: 'Fire', weak: 'Earth' },
  Light: { strong: 'Dark', weak: null },
  Dark: { strong: 'Light', weak: null },
  Physical: { strong: null, weak: null },
  Neutral: { strong: null, weak: null },
};

export function getElementMultiplier(attackerEl = 'Physical', defenderEl = 'Neutral') {
  const row = ELEMENT_CHART[attackerEl];
  if (!row) return 1;
  if (row.strong && row.strong === defenderEl) return 1.25;
  if (row.weak && row.weak === defenderEl) return 0.82;
  return 1;
}

export function getReputationAlignment(rep = 0) {
  const score = Math.max(-1000, Math.min(1000, Math.round(Number(rep) || 0)));
  if (score >= 500) return { label: 'Sanctified Light', kind: 'light', bonusText: '+12% Light DMG & +10% Heal' };
  if (score >= 50) return { label: 'Trusted Halo', kind: 'light', bonusText: '+6% Light DMG & +5% Shop Discount' };
  if (score <= -500) return { label: 'Abyssal Eclipse', kind: 'dark', bonusText: '+10% Crit DMG & +6% Lifesteal' };
  if (score <= -50) return { label: 'Shadow Suspect', kind: 'dark', bonusText: '+5% Crit DMG & +3% Lifesteal' };
  return { label: 'Unaligned Balance', kind: 'neutral', bonusText: 'Netral (Bebas pindah jalur Cahaya / Gelap)' };
}

/**
 * Computes complete Isekai MMO-RPG combat stats for a synced citizen.
 */
export function computePlayerStats({ advDoc, lbDoc, rpgDoc }) {
  const race = RPG_RACE_MODS[advDoc?.guildRace] ? advDoc.guildRace : 'Human';
  const cls = RPG_CLASS_ARCHETYPES[advDoc?.guildClass] ? advDoc.guildClass : 'Swordman';
  const tier = RPG_TIER_BLESSINGS[lbDoc?.tier] ? lbDoc.tier : 'Mortal';
  const rank = RANK_MULTIPLIER[advDoc?.guildRank] ? advDoc.guildRank : 'F';
  const level = Math.max(1, Number(lbDoc?.level) || 1);

  const raceMeta = RPG_RACE_MODS[race];
  const classMeta = RPG_CLASS_ARCHETYPES[cls];
  const tierMeta = RPG_TIER_BLESSINGS[tier];
  const rankMult = RANK_MULTIPLIER[rank] || 1;
  const alignment = getReputationAlignment(lbDoc?.reputation ?? 0);

  const alloc = rpgDoc?.statAllocation || { str: 0, agi: 0, int: 0, vit: 0, luk: 0 };

  const gearSummary = {
    atk: 0,
    matk: 0,
    def: 0,
    mdef: 0,
    maxHp: 0,
    maxMp: 0,
    spd: 0,
    str: 0,
    agi: 0,
    int: 0,
    vit: 0,
    luk: 0,
    critRate: 0,
    critDmg: 0,
    evasion: 0,
    lifesteal: 0,
    healBonus: 0,
    dropLuck: 0,
    weaponElement: 'Physical',
  };

  const blacksmithGearMult = cls === 'Blacksmith' ? 1.2 : 1;
  const equipped = rpgDoc?.equipped || {};
  const enhanceLevels = rpgDoc?.gearEnhance || {};

  for (const slot of ['weapon', 'armor', 'boots', 'accessory']) {
    const itemId = equipped[slot];
    if (!itemId) continue;
    const item = getItemMeta(itemId);
    if (!item?.stats) continue;
    const enh = Math.max(0, Number(enhanceLevels[itemId] || 0));
    const enhMult = (1 + enh * 0.08) * blacksmithGearMult;
    if (slot === 'weapon' && item.element) {
      gearSummary.weaponElement = item.element;
    }
    for (const [k, v] of Object.entries(item.stats)) {
      if (typeof v !== 'number') continue;
      if (['critRate', 'critDmg', 'evasion', 'lifesteal', 'healBonus', 'dropLuck'].includes(k)) {
        gearSummary[k] = (gearSummary[k] || 0) + v;
      } else {
        gearSummary[k] = (gearSummary[k] || 0) + Math.round(v * enhMult);
      }
    }
  }

  // Passive skills aggregate
  const skillLevels = rpgDoc?.skillLevels || {};
  const passiveBonuses = {
    atkPct: 0,
    matkPct: 0,
    defPct: 0,
    mdefPct: 0,
    maxHpPct: 0,
    maxMpPct: 0,
    spdPct: 0,
    lukPct: 0,
    critRate: 0,
    critDmg: 0,
    evasion: 0,
    healBonus: 0,
    dropLuck: 0,
    mpRegenTurn: 0,
    hpRegenTurnPct: 0,
  };

  const equippedPassives = Array.isArray(rpgDoc?.equippedPassives) ? rpgDoc.equippedPassives : [];
  for (const skId of equippedPassives) {
    const sk = getSkillMeta(skId);
    if (!sk || sk.kind !== 'passive' || !sk.statBonuses) continue;
    const skLv = Math.max(1, Number(skillLevels[skId] || 1));
    const lvScale = 1 + (skLv - 1) * 0.2;
    for (const [bk, bv] of Object.entries(sk.statBonuses)) {
      passiveBonuses[bk] = (passiveBonuses[bk] || 0) + bv * lvScale;
    }
  }

  const calcAttr = (key) => {
    const raw =
      classMeta.base[key] +
      classMeta.perLevel[key] * (level - 1) +
      (Number(alloc[key]) || 0) +
      gearSummary[key];
    const extraLuk = key === 'luk' ? 1 + passiveBonuses.lukPct : 1;
    return Math.round(raw * (raceMeta.attrMult[key] || 1) * tierMeta.allStatMult * rankMult * extraLuk);
  };

  const str = calcAttr('str');
  const agi = calcAttr('agi');
  const int = calcAttr('int');
  const vit = calcAttr('vit');
  const luk = calcAttr('luk');

  const maxHp = Math.round(
    (110 + vit * 14 + level * 18 + gearSummary.maxHp) *
      (1 + passiveBonuses.maxHpPct)
  );
  const maxMp = Math.round(
    (60 + int * 6 + level * 4 + gearSummary.maxMp) *
      (1 + (raceMeta.bonus.maxMpMult || 0) + passiveBonuses.maxMpPct)
  );
  const atk = Math.round(
    (12 + str * 2.4 + agi * 0.7 + gearSummary.atk) * (1 + passiveBonuses.atkPct)
  );
  const matk = Math.round(
    (12 + int * 2.6 + gearSummary.matk) * (1 + passiveBonuses.matkPct)
  );
  const def = Math.round(
    (6 + vit * 1.6 + str * 0.4 + gearSummary.def) *
      (1 + (raceMeta.bonus.defMult || 0) + passiveBonuses.defPct)
  );
  const mdef = Math.round(
    (6 + int * 1.2 + vit * 0.9 + gearSummary.mdef) * (1 + passiveBonuses.mdefPct)
  );
  const spd = Math.round(
    (10 + agi * 1.8 + level * 0.8 + gearSummary.spd) * (1 + passiveBonuses.spdPct)
  );

  const critRate = Math.min(
    75,
    Math.round(
      5 +
        luk * 0.35 +
        agi * 0.15 +
        gearSummary.critRate +
        (raceMeta.bonus.critRate || 0) +
        passiveBonuses.critRate
    )
  );
  const critDmg = Math.round(
    150 +
      luk * 0.4 +
      gearSummary.critDmg +
      (raceMeta.bonus.critDmg || 0) +
      passiveBonuses.critDmg +
      (alignment.kind === 'dark' ? 8 : 0)
  );
  const evasion = Math.min(
    45,
    Math.round(3 + agi * 0.25 + gearSummary.evasion + (raceMeta.bonus.evasion || 0) + passiveBonuses.evasion)
  );
  const lifesteal =
    gearSummary.lifesteal +
    (raceMeta.bonus.lifesteal || 0) +
    (alignment.kind === 'dark' ? 4 : 0);
  const healBonus =
    gearSummary.healBonus +
    (raceMeta.bonus.healBonus || 0) +
    (cls === 'Alchemist' ? 0.25 : 0) +
    passiveBonuses.healBonus +
    (alignment.kind === 'light' ? 0.08 : 0);
  const dropLuck =
    gearSummary.dropLuck + tierMeta.dropLuck + passiveBonuses.dropLuck + luk * 0.002;
  const maxStamina = 100 + (RANK_STAMINA_BONUS[rank] || 0);

  return {
    identity: {
      race,
      cls,
      tier,
      rank,
      level,
      alignment,
      raceMeta,
      classMeta,
    },
    attrs: { str, agi, int, vit, luk },
    combat: {
      maxHp,
      maxMp,
      maxStamina,
      atk,
      matk,
      def,
      mdef,
      spd,
      critRate,
      critDmg,
      evasion,
      lifesteal,
      healBonus,
      dropLuck,
      weaponElement: gearSummary.weaponElement,
      mpRegenTurn: Math.round((raceMeta.bonus.mpRegenTurnPct || 0) * maxMp) + passiveBonuses.mpRegenTurn + 6,
      hpRegenTurnPct: (raceMeta.bonus.hpRegenTurnPct || 0) + passiveBonuses.hpRegenTurnPct,
      immuneStun: Boolean(raceMeta.bonus.immuneStun),
      reviveOncePct: raceMeta.bonus.reviveOncePct || 0,
      berserkLowHp: Boolean(raceMeta.bonus.berserkLowHp),
      elementBoost: {
        ...(raceMeta.bonus.elementBoost || {}),
        ...(alignment.kind === 'light' ? { Light: ((raceMeta.bonus.elementBoost?.Light || 0) + 0.1) } : {}),
      },
    },
    economy: {
      shopDiscount: Math.min(0.35, tierMeta.shopDiscount + (alignment.kind === 'light' ? 0.05 : 0)),
      forgeSuccessBonus: (raceMeta.bonus.forgeSuccessBonus || 0) + (cls === 'Blacksmith' ? 0.15 : 0),
      jobCoinsMult: 1 + (raceMeta.bonus.jobCoinsMult || 0),
      questCoinsMult: 1 + (raceMeta.bonus.questCoinsMult || 0),
      xpBonusMult: 1 + (tierMeta.xpBonus || 0),
      alchemyDoubleChance: cls === 'Alchemist' ? 0.35 : 0.05,
    },
  };
}
