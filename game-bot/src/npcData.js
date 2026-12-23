import { getDatabase } from './db.js';
import { getItemMeta } from './rpgCatalog.js';
import { RPG_COLORS, buildBar, createRpgEmbed } from './ui/rpgEmbeds.js';
import { addItemsToInventory, consumeItemFromInventory, grantUnifiedRewards } from './userBridge.js';

export const NPCS = {
  lyra: {
    id: 'lyra',
    name: 'Grandmaster Lyra',
    title: 'Komandan Tertinggi Adventurer Guild',
    locationId: 'aurelia_capital',
    favoriteGifts: ['boss_core', 'starlight_dust', 'hp_potion_l', 'moonlight_herb'],
    affinityPerkText: 'Lv 3+: +3% Quest Coins · Lv 6+: +6% Quest Coins · Lv 10: +10% Quest Coins',
    quotes: [
      'Selamat datang kembali, petualang. Setiap tebasan pedangmu menentukan nasib perbatasan Aurelia.',
      'Jangan remehkan Menara Amphoreus—Guardian lantai 10 jauh lebih cerdas dari monster hutan.',
      'Saldo guild dan reputasimu terus dipantau oleh Oracle Kerajaan secara realtime.',
    ],
    perks: { questCoinsPerLevel: 0.01 },
  },
  brokk: {
    id: 'brokk',
    name: 'Master Brokk Ironbeard',
    title: 'Pandai Besi Kerajaan (Royal Forge)',
    locationId: 'ashen_mines',
    favoriteGifts: ['cobalt_ore', 'mythril_ore', 'forge_stone', 'celestial_quartz'],
    affinityPerkText: 'Lv 3+: +3% Forge Rate · Lv 6+: +6% Forge Rate · Lv 10: +10% Forge Rate',
    quotes: [
      'Hahaha! Bawa bijih Cobalt dan Mythril terbaikmu, akan kutempa menjadi senjata legendaris!',
      'Besi tidak pernah berbohong. Kalau tempaanmu gagal, tempa lagi dengan Astral Whetstone!',
      'Bangsa Dwarf dan para Blacksmith mendapat kehormatan khusus di landasan tempa ini.',
    ],
    perks: { forgeBonusPerLevel: 0.01 },
  },
  seraphina: {
    id: 'seraphina',
    name: 'Lady Seraphina',
    title: 'Alkemis Utama Sanctuary Hutan',
    locationId: 'sylvan_glade',
    favoriteGifts: ['moonlight_herb', 'emerald_sap', 'wild_herb', 'abyssal_pearl'],
    affinityPerkText: 'Lv 3+: +4% Heal Power · Lv 6+: +8% Heal Power · Lv 10: +15% Heal Power',
    quotes: [
      'Hutan Whispering Glade menyimpan rahasia kehidupan—panenlah secukupnya dengan hormat.',
      'Ramuan terbaik bukan sekadar menyembuhkan luka fisik, melainkan mengembalikan kejernihan mana.',
      'Bawakan aku Moonlight Dewleaf kapan pun kau singgah, akan kubagikan rahasia alkimia kuno.',
    ],
    perks: { healBonusPerLevel: 0.015 },
  },
  aurelius: {
    id: 'aurelius',
    name: 'Lord Aurelius Vane',
    title: 'Kepala Konsorsium Dagang & Balai Lelang',
    locationId: 'aurelia_capital',
    favoriteGifts: ['chrono_shard', 'demon_bloodstone', 'abyssal_pearl', 'astral_ticket'],
    affinityPerkText: 'Lv 3+: +2% Diskon Toko · Lv 6+: +4% Diskon Toko · Lv 10: +7% Diskon Toko',
    quotes: [
      'Uang yang mengendap adalah uang yang mati. Putar kekayaanmu melalui Job, Toko, dan Lelang pemain!',
      'Pajak Balai Lelang hanya 5%—taruh equipment langkamu sebelum para kolektor lain menawar.',
      'Tier Olimpus dan Primodial selalu mendapat perhatian istimewa di pasar bangsawan.',
    ],
    perks: { shopDiscountPerLevel: 0.007 },
  },
  cassiopeia: {
    id: 'cassiopeia',
    name: 'Oracle Cassiopeia',
    title: 'Penjaga Retakan Astral & Gacha Altar',
    locationId: 'astral_spire',
    favoriteGifts: ['starlight_dust', 'celestial_quartz', 'obsidian_core', 'chrono_shard'],
    affinityPerkText: 'Lv 3+: +2% Drop Luck · Lv 6+: +4% Drop Luck · Lv 10: +7% Drop Luck',
    quotes: [
      'Benang takdir berkumpul di sekelilingmu. Tarikan Astral Banner berikutnya mungkin mengubah sejarah.',
      'Cuaca di Amphoreus berubah setiap jam. Manfaatkan Crimson Blood Moon untuk memburu monster langka.',
      'Aku mencatat setiap keajaiban dan kutukan yang terukir di catatan jiwamu.',
    ],
    perks: { dropLuckPerLevel: 0.007 },
  },
};

export function getNpcById(npcId) {
  return NPCS[npcId] || null;
}

export function getAffinityLevel(points = 0) {
  const pts = Math.max(0, Number(points) || 0);
  if (pts >= 1000) return 10;
  return Math.min(10, Math.floor(pts / 100) + 1);
}

export function getNpcAffinityBuffs(rpgDoc) {
  const aff = rpgDoc?.npcAffinity || {};
  const lyraLv = getAffinityLevel(aff.lyra || 0) - 1;
  const brokkLv = getAffinityLevel(aff.brokk || 0) - 1;
  const seraLv = getAffinityLevel(aff.seraphina || 0) - 1;
  const aureLv = getAffinityLevel(aff.aurelius || 0) - 1;
  const cassLv = getAffinityLevel(aff.cassiopeia || 0) - 1;

  return {
    questCoinsBonus: Number((lyraLv * 0.01).toFixed(3)),
    forgeBonus: Number((brokkLv * 0.01).toFixed(3)),
    healBonus: Number((seraLv * 0.015).toFixed(3)),
    shopDiscount: Number((aureLv * 0.007).toFixed(3)),
    dropLuck: Number((cassLv * 0.007).toFixed(3)),
  };
}

export async function giftItemToNpc(player, npcId, itemId) {
  const npc = getNpcById(npcId);
  if (!npc) return { ok: false, error: 'NPC tidak ditemukan.' };
  const item = getItemMeta(itemId);
  if (!item) return { ok: false, error: `Item \`${itemId}\` tidak ada di katalog.` };

  const consumed = await consumeItemFromInventory(player.uid, itemId, 1);
  if (!consumed) {
    return { ok: false, error: `Kamu tidak memiliki **${item.name}** di tas.` };
  }

  const isFavorite = npc.favoriteGifts.includes(itemId);
  const rarityPts = {
    Common: 12,
    Uncommon: 22,
    Rare: 38,
    Epic: 65,
    Legendary: 110,
    Mythic: 160,
    Celestial: 240,
  };
  const gainPts = Math.round((rarityPts[item.rarity] || 15) * (isFavorite ? 2 : 1));
  const oldPts = Number(player.rpgDoc.npcAffinity?.[npcId] || 0);
  const newPts = oldPts + gainPts;
  const oldLv = getAffinityLevel(oldPts);
  const newLv = getAffinityLevel(newPts);

  const database = await getDatabase();
  await database.collection('rpgPlayers').updateOne(
    { _id: player.uid },
    {
      $set: {
        [`npcAffinity.${npcId}`]: newPts,
        updatedAt: new Date().toISOString(),
      },
    }
  );

  // Thank-you Coins/EXP gift + milestone item
  const coinsGift = isFavorite ? 95 : 40;
  const xpGift = isFavorite ? 75 : 30;
  let milestoneItem = null;
  if (newLv > oldLv) {
    milestoneItem = newLv >= 8 ? 'astral_ticket' : 'std_ticket';
    await addItemsToInventory(player.uid, { [milestoneItem]: 1 });
  }
  const rewardRes = await grantUnifiedRewards(player.uid, { coins: coinsGift, xp: xpGift });

  return {
    ok: true,
    npc,
    item,
    isFavorite,
    gainPts,
    oldPts,
    newPts,
    oldLv,
    newLv,
    coinsAdded: rewardRes.coinsAdded,
    xpAdded: rewardRes.xpAdded,
    milestoneItem,
  };
}

export function buildNpcEmbed(player, npcId = null) {
  if (npcId && NPCS[npcId]) {
    const npc = NPCS[npcId];
    const pts = Number(player.rpgDoc.npcAffinity?.[npc.id] || 0);
    const lv = getAffinityLevel(pts);
    const nextCap = lv >= 10 ? 1000 : lv * 100;
    const progressPts = lv >= 10 ? 100 : pts % 100;
    const quote = npc.quotes[Math.floor(Math.random() * npc.quotes.length)];
    const favNames = npc.favoriteGifts
      .map((id) => `\`${id}\` (${getItemMeta(id)?.name || id})`)
      .join('\n▸ ');

    return createRpgEmbed({
      color: RPG_COLORS.OBSIDIAN,
      section: `NPC Encounter · ${npc.title}`,
      title: `${npc.name} (Affinity Lv.${lv}/10)`,
      description: `> "${quote}"\n\n◆ Progress Affinity: **${pts} / ${nextCap} Poin**\n${buildBar(progressPts, 100, 12)}`,
      fields: [
        {
          name: 'Hadiah Favorit (2x Affinity Bonus)',
          value: `▸ ${favNames}`,
          inline: false,
        },
        {
          name: 'Bonus Pasif Persahabatan',
          value: npc.affinityPerkText,
          inline: false,
        },
      ],
      footerText: 'Berikan hadiah via /npc gift atau lihat seluruh NPC via /npc talk',
    });
  }

  const lines = Object.values(NPCS).map((npc) => {
    const pts = Number(player.rpgDoc.npcAffinity?.[npc.id] || 0);
    const lv = getAffinityLevel(pts);
    return `◆ **${npc.name}** — ${npc.title}\n▸ Affinity **Lv.${lv}/10** (${pts} pts) · Bonus: ${npc.affinityPerkText}`;
  });

  return createRpgEmbed({
    color: RPG_COLORS.OBSIDIAN,
    section: 'Amphoreus Realm · Directory NPC',
    title: 'Tokoh & Penjaga Kerajaan Amphoreus',
    description: lines.join('\n\n'),
    footerText: 'Gunakan /npc talk npc:<nama> atau /npc gift untuk mempererat aliansi',
  });
}
