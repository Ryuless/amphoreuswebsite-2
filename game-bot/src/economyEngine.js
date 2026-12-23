import { getDatabase } from './db.js';
import { getNpcAffinityBuffs } from './npcData.js';
import {
  BREW_RECIPES,
  CRAFT_RECIPES,
  ITEMS_CATALOG,
  JOBS_CATALOG,
  getItemMeta,
} from './rpgCatalog.js';
import { formatRarityTag } from './ui/rpgEmbeds.js';
import {
  addItemsToInventory,
  consumeItemFromInventory,
  grantUnifiedRewards,
  spendUnifiedCoins,
} from './userBridge.js';
import { getCurrentRealmWeather, getMapById } from './worldData.js';
import { recordQuestProgress } from './questEngine.js';

function randInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

export function getShopCatalog(category = 'all') {
  return Object.values(ITEMS_CATALOG).filter((item) => {
    if (!item.shopStock) return false;
    if (category === 'all') return true;
    return item.type === category;
  });
}

export function getDiscountedBuyPrice(item, player) {
  const npcBuff = getNpcAffinityBuffs(player.rpgDoc);
  const discount = Math.min(0.42, (player.stats.economy.shopDiscount || 0) + npcBuff.shopDiscount);
  return Math.max(1, Math.round(item.buyPrice * (1 - discount)));
}

export async function buyShopItem(player, itemId, qty = 1) {
  const count = Math.max(1, Math.min(99, Math.floor(Number(qty) || 1)));
  const item = getItemMeta(itemId);
  if (!item || !item.shopStock) {
    return { ok: false, error: `Item \`${itemId}\` tidak tersedia di Guild Bazaar.` };
  }

  const unitPrice = getDiscountedBuyPrice(item, player);
  const totalCost = unitPrice * count;
  const spend = await spendUnifiedCoins(player.uid, totalCost);
  if (!spend.ok) {
    return {
      ok: false,
      error: `Coins tidak mencukupi. Butuh **${totalCost.toLocaleString('en-US')} Coins**, saldo Anda **${spend.currentCoins.toLocaleString('en-US')} Coins**.`,
    };
  }

  await addItemsToInventory(player.uid, { [item.id]: count });
  return {
    ok: true,
    item,
    qty: count,
    unitPrice,
    totalCost,
    remainingCoins: spend.remainingCoins,
  };
}

export async function sellInventoryItem(player, itemId, qty = 1) {
  const count = Math.max(1, Math.min(999, Math.floor(Number(qty) || 1)));
  const item = getItemMeta(itemId);
  if (!item) return { ok: false, error: `Item \`${itemId}\` tidak dikenal.` };

  const ownedQty = Number(player.rpgDoc.inventory?.[itemId] || 0);
  const eq = player.rpgDoc.equipped || {};
  const isEquipped = Object.values(eq).includes(itemId);
  if (isEquipped && ownedQty <= count) {
    return {
      ok: false,
      error: `**${item.name}** sedang terpasang! Lepas atau ganti equipment dulu sebelum menjual unit terakhir.`,
    };
  }

  const consumed = await consumeItemFromInventory(player.uid, itemId, count);
  if (!consumed) {
    return {
      ok: false,
      error: `Stok **${item.name}** Anda tidak cukup (dimiliki: ${ownedQty}).`,
    };
  }

  const totalGold = Math.max(1, (item.sellPrice || 10) * count);
  const reward = await grantUnifiedRewards(player.uid, { coins: totalGold, xp: 0 });
  return {
    ok: true,
    item,
    qty: count,
    coinsEarned: reward.coinsAdded,
    nextCoins: reward.nextCoins,
  };
}

export async function sellAllMaterials(player) {
  const inv = player.rpgDoc.inventory || {};
  let totalCoins = 0;
  let totalItems = 0;
  const soldLines = [];
  const unsetOps = {};

  for (const [itemId, rawQty] of Object.entries(inv)) {
    const qty = Number(rawQty) || 0;
    if (qty <= 0) continue;
    const item = getItemMeta(itemId);
    if (!item || item.type !== 'material') continue;
    // Keep astral Forge Whetstones so players don't accidentally dump enhance mats
    if (itemId === 'forge_stone') continue;

    const value = Math.max(1, (item.sellPrice || 10) * qty);
    totalCoins += value;
    totalItems += qty;
    soldLines.push(`${qty}x ${item.name} (+${value} Coins)`);
    unsetOps[`inventory.${itemId}`] = '';
  }

  if (totalItems === 0) {
    return { ok: false, error: 'Tidak ada Material drop yang bisa dijual (Forge Whetstone tetap disimpan aman).' };
  }

  const database = await getDatabase();
  await database.collection('rpgPlayers').updateOne(
    { _id: player.uid },
    { $unset: unsetOps, $set: { updatedAt: new Date().toISOString() } }
  );
  const reward = await grantUnifiedRewards(player.uid, { coins: totalCoins, xp: 0 });

  return {
    ok: true,
    totalItems,
    coinsEarned: reward.coinsAdded,
    nextCoins: reward.nextCoins,
    summaryLines: soldLines.slice(0, 12),
  };
}

export async function equipGearItem(player, itemId) {
  const item = getItemMeta(itemId);
  if (!item) return { ok: false, error: `Item \`${itemId}\` tidak ditemukan.` };
  if (!['weapon', 'armor', 'boots', 'accessory'].includes(item.type)) {
    return { ok: false, error: `**${item.name}** bukan equipment tempur.` };
  }
  const owned = Number(player.rpgDoc.inventory?.[itemId] || 0);
  if (owned <= 0) {
    return { ok: false, error: `Anda belum memiliki **${item.name}** di tas.` };
  }

  const database = await getDatabase();
  await database.collection('rpgPlayers').updateOne(
    { _id: player.uid },
    {
      $set: {
        [`equipped.${item.type}`]: item.id,
        updatedAt: new Date().toISOString(),
      },
    }
  );
  return { ok: true, slot: item.type, item };
}

export async function useInventoryItem(player, itemId) {
  const item = getItemMeta(itemId);
  if (!item || item.type !== 'consumable') {
    return { ok: false, error: `Item \`${itemId}\` tidak dapat digunakan secara langsung.` };
  }
  if (item.effect?.battleDamage) {
    return { ok: false, error: `**${item.name}** hanya dapat dilempar saat pertempuran berlangsung.` };
  }

  const consumed = await consumeItemFromInventory(player.uid, itemId, 1);
  if (!consumed) return { ok: false, error: `Anda tidak memiliki **${item.name}**.` };

  const database = await getDatabase();
  const maxHp = player.stats.combat.maxHp;
  const maxMp = player.stats.combat.maxMp;
  const maxStam = player.stats.combat.maxStamina;
  const healMult = 1 + (player.stats.combat.healBonus || 0) + getNpcAffinityBuffs(player.rpgDoc).healBonus;

  if (item.effect?.resetStats) {
    const curAlloc = player.rpgDoc.statAllocation || {};
    const refunded = Object.values(curAlloc).reduce((acc, v) => acc + Math.max(0, Number(v) || 0), 0);
    await database.collection('rpgPlayers').updateOne(
      { _id: player.uid },
      {
        $set: {
          statAllocation: { str: 0, agi: 0, int: 0, vit: 0, luk: 0 },
          updatedAt: new Date().toISOString(),
        },
        $inc: { statPoints: refunded },
      }
    );
    return {
      ok: true,
      item,
      message: `Seluruh alokasi atribut direset! **+${refunded} Stat Points** dikembalikan untuk ditata ulang.`,
    };
  }

  const nextHp = Math.min(
    maxHp,
    (player.rpgDoc.hp ?? maxHp) + Math.round((item.effect?.hpRestore || 0) * healMult)
  );
  const nextMp = Math.min(maxMp, (player.rpgDoc.mp ?? maxMp) + (item.effect?.mpRestore || 0));
  const nextStam = Math.min(
    maxStam,
    (player.rpgDoc.stamina ?? maxStam) + (item.effect?.staminaRestore || 0)
  );

  await database.collection('rpgPlayers').updateOne(
    { _id: player.uid },
    {
      $set: {
        hp: nextHp,
        mp: nextMp,
        stamina: nextStam,
        updatedAt: new Date().toISOString(),
      },
    }
  );

  return {
    ok: true,
    item,
    message: `Digunakan **${item.name}**! HP: **${nextHp}/${maxHp}** · MP: **${nextMp}/${maxMp}** · Stamina: **${nextStam}/${maxStam}**`,
  };
}

export async function allocateStatPoints(player, statKey, amount = 1) {
  const valid = ['str', 'agi', 'int', 'vit', 'luk'];
  const key = String(statKey || '').toLowerCase();
  if (!valid.includes(key)) {
    return { ok: false, error: `Stat \`${statKey}\` tidak valid. Pilih: STR, AGI, INT, VIT, atau LUK.` };
  }
  const pts = Math.max(1, Math.min(100, Math.floor(Number(amount) || 1)));
  const available = Number(player.rpgDoc.statPoints || 0);
  if (available < pts) {
    return { ok: false, error: `Stat Points tersisa hanya **${available} Poin**. Naikkan Level untuk mendapat +3 poin/level.` };
  }

  const database = await getDatabase();
  await database.collection('rpgPlayers').updateOne(
    { _id: player.uid },
    {
      $inc: {
        statPoints: -pts,
        [`statAllocation.${key}`]: pts,
      },
      $set: { updatedAt: new Date().toISOString() },
    }
  );

  return { ok: true, statKey: key.toUpperCase(), spent: pts, remaining: available - pts };
}

export async function enhanceEquipment(player, itemId) {
  const item = getItemMeta(itemId);
  if (!item || !['weapon', 'armor', 'boots', 'accessory'].includes(item.type)) {
    return { ok: false, error: `\`${itemId}\` bukan item Equipment yang bisa ditempa.` };
  }
  const isEquipped = Object.values(player.rpgDoc.equipped || {}).includes(itemId);
  if (!isEquipped && Number(player.rpgDoc.inventory?.[itemId] || 0) <= 0) {
    return { ok: false, error: `Kamu tidak memiliki **${item.name}** di tas.` };
  }

  const currentEnh = Math.max(0, Number(player.rpgDoc.gearEnhance?.[itemId] || 0));
  if (currentEnh >= 15) {
    return { ok: false, error: `**${item.name}** sudah mencapai batas maksimum **+15 Astral Perfection**!` };
  }

  const stonesNeeded = Math.max(1, Math.floor(currentEnh / 3) + 1);
  const coinsNeeded = 120 + currentEnh * 140;
  const ownedStones = Number(player.rpgDoc.inventory?.forge_stone || 0);
  if (ownedStones < stonesNeeded) {
    return {
      ok: false,
      error: `Butuh **${stonesNeeded}x Astral Forge Whetstone** (\`forge_stone\`), kamu baru punya ${ownedStones}.`,
    };
  }

  const spend = await spendUnifiedCoins(player.uid, coinsNeeded);
  if (!spend.ok) {
    return {
      ok: false,
      error: `Biaya tempa butuh **${coinsNeeded.toLocaleString('en-US')} Coins**, saldo Anda **${spend.currentCoins.toLocaleString('en-US')} Coins**.`,
    };
  }

  await consumeItemFromInventory(player.uid, 'forge_stone', stonesNeeded);

  const npcBuff = getNpcAffinityBuffs(player.rpgDoc);
  const baseChance = Math.max(0.18, 0.96 - currentEnh * 0.055);
  const finalChance = Math.min(0.98, baseChance + (player.stats.economy.forgeSuccessBonus || 0) + npcBuff.forgeBonus);
  const rolled = Math.random();
  const success = rolled <= finalChance;

  const nextLevel = success ? currentEnh + 1 : currentEnh;
  const database = await getDatabase();
  const update = {
    $set: {
      [`gearEnhance.${itemId}`]: nextLevel,
      updatedAt: new Date().toISOString(),
    },
    $inc: { 'statsCount.craftsDone': 1 },
  };
  await database.collection('rpgPlayers').updateOne({ _id: player.uid }, update);

  return {
    ok: true,
    success,
    item,
    prevLevel: currentEnh,
    nextLevel,
    chancePct: Math.round(finalChance * 100),
    coinsSpent: coinsNeeded,
    stonesSpent: stonesNeeded,
    remainingCoins: spend.remainingCoins,
  };
}

async function runRecipe(player, recipe, { isAlchemy = false } = {}) {
  const outputItem = getItemMeta(recipe.outputId);
  if (!outputItem) return { ok: false, error: 'Resep tidak valid.' };

  // Check ingredients upfront
  for (const ing of recipe.ingredients) {
    const owned = Number(player.rpgDoc.inventory?.[ing.itemId] || 0);
    if (owned < ing.qty) {
      const meta = getItemMeta(ing.itemId);
      return {
        ok: false,
        error: `Bahan kurang: butuh **${ing.qty}x ${meta?.name || ing.itemId}** (\`${ing.itemId}\`), dimiliki **${owned}**.`,
      };
    }
  }

  const spend = await spendUnifiedCoins(player.uid, recipe.coinsCost);
  if (!spend.ok) {
    return {
      ok: false,
      error: `Biaya produksi butuh **${recipe.coinsCost} Coins**, saldo Anda **${spend.currentCoins} Coins**.`,
    };
  }

  for (const ing of recipe.ingredients) {
    await consumeItemFromInventory(player.uid, ing.itemId, ing.qty);
  }

  const doubled = isAlchemy && Math.random() < (player.stats.economy.alchemyDoubleChance || 0.05);
  const producedQty = recipe.outputQty * (doubled ? 2 : 1);
  await addItemsToInventory(player.uid, { [outputItem.id]: producedQty });

  const database = await getDatabase();
  await database.collection('rpgPlayers').updateOne(
    { _id: player.uid },
    { $inc: { 'statsCount.craftsDone': 1 }, $set: { updatedAt: new Date().toISOString() } }
  );
  const reward = await grantUnifiedRewards(player.uid, { coins: 0, xp: isAlchemy ? 35 : 65 });

  return {
    ok: true,
    outputItem,
    producedQty,
    doubled,
    coinsSpent: recipe.coinsCost,
    xpEarned: reward.xpAdded,
    levelInfo: reward,
  };
}

export async function craftForgeRecipe(player, recipeId) {
  const recipe = CRAFT_RECIPES.find((r) => r.id === recipeId);
  if (!recipe) return { ok: false, error: `Resep Forge \`${recipeId}\` tidak ditemukan.` };
  return runRecipe(player, recipe, { isAlchemy: false });
}

export async function brewAlchemyRecipe(player, recipeId) {
  const recipe = BREW_RECIPES.find((r) => r.id === recipeId);
  if (!recipe) return { ok: false, error: `Resep Alkimia \`${recipeId}\` tidak ditemukan.` };
  return runRecipe(player, recipe, { isAlchemy: true });
}

export async function travelToLocation(player, mapId) {
  const map = getMapById(mapId);
  if (!map) return { ok: false, error: `Lokasi \`${mapId}\` tidak ada di peta dunia.` };
  if (player.stats.identity.level < map.minLevel) {
    return {
      ok: false,
      error: `Wilayah **${map.name}** memerlukan minimal **Level ${map.minLevel}** (Level Anda sekarang: **Lv.${player.stats.identity.level}**).`,
    };
  }
  const database = await getDatabase();
  await database.collection('rpgPlayers').updateOne(
    { _id: player.uid },
    { $set: { locationId: map.id, updatedAt: new Date().toISOString() } }
  );
  return { ok: true, map };
}

export async function gatherFromCurrentLocation(player) {
  const map = getMapById(player.rpgDoc.locationId);
  if (!map || !map.gatherNodes?.length) {
    return { ok: false, error: 'Tidak ada titik sumber daya di lokasi ini.' };
  }
  const cost = 8;
  const curStam = Number(player.rpgDoc.stamina || 0);
  if (curStam < cost) {
    return { ok: false, error: `Stamina tidak cukup untuk Gather (Butuh **${cost}**, tersisa **${curStam}**). Gunakan \`/rest\` atau makan Honey Roast.` };
  }

  const weather = getCurrentRealmWeather();
  const npcBuff = getNpcAffinityBuffs(player.rpgDoc);
  const luckBonus = (player.stats.combat.dropLuck || 0) + (weather.dropLuckBonus || 0) + npcBuff.dropLuck;

  const pickedId = map.gatherNodes[Math.floor(Math.random() * map.gatherNodes.length)];
  const extraYield = Math.random() < Math.min(0.65, 0.2 + luckBonus) ? 2 : 1;
  const drops = { [pickedId]: extraYield };

  if (Math.random() < Math.min(0.45, 0.14 + luckBonus)) {
    drops.forge_stone = 1;
  }

  const database = await getDatabase();
  await database.collection('rpgPlayers').updateOne(
    { _id: player.uid },
    {
      $inc: { stamina: -cost },
      $set: { updatedAt: new Date().toISOString() },
    }
  );
  await addItemsToInventory(player.uid, drops);
  await recordQuestProgress(player.uid, { jobs: 1 });
  const reward = await grantUnifiedRewards(player.uid, {
    coins: randInt(12, 28),
    xp: Math.round(25 * (player.stats.economy.xpBonusMult || 1)),
  });

  const dropText = Object.entries(drops)
    .map(([id, n]) => `**${n}x ${getItemMeta(id)?.name || id}** ${formatRarityTag(getItemMeta(id)?.rarity || 'Common')}`)
    .join(', ');

  return {
    ok: true,
    map,
    dropText,
    staminaUsed: cost,
    remainingStamina: curStam - cost,
    coinsAdded: reward.coinsAdded,
    xpAdded: reward.xpAdded,
  };
}

export async function selectJob(player, jobId) {
  const job = JOBS_CATALOG.find((j) => j.id === jobId);
  if (!job) return { ok: false, error: `Profesi \`${jobId}\` tidak tersedia.` };
  if (player.stats.identity.level < job.minLevel) {
    return {
      ok: false,
      error: `Profesi **${job.name}** membutuhkan minimal **Lv.${job.minLevel}** (Anda saat ini Lv.${player.stats.identity.level}).`,
    };
  }
  const database = await getDatabase();
  await database.collection('rpgPlayers').updateOne(
    { _id: player.uid },
    {
      $set: {
        'job.currentJobId': job.id,
        updatedAt: new Date().toISOString(),
      },
    }
  );
  return { ok: true, job };
}

export async function workCurrentJob(player) {
  const curJobId = player.rpgDoc.job?.currentJobId || 'mineral_miner';
  const job = JOBS_CATALOG.find((j) => j.id === curJobId) || JOBS_CATALOG[0];

  const now = Date.now();
  const lastWorkAt = Number(player.rpgDoc.job?.lastWorkAt || 0);
  const remainingMs = lastWorkAt + job.cooldownMs - now;
  if (remainingMs > 0) {
    return { ok: false, cooldownMs: remainingMs, job };
  }

  const curStam = Number(player.rpgDoc.stamina || 0);
  if (curStam < job.staminaCost) {
    return {
      ok: false,
      error: `Stamina tidak cukup untuk bekerja sebagai **${job.name}** (Butuh **${job.staminaCost}**, tersisa **${curStam}**).`,
    };
  }

  const masteryCount = Number(player.rpgDoc.job?.mastery?.[job.id] || 0);
  const masteryMult = 1 + Math.min(0.6, masteryCount * 0.02);
  const baseCoins = randInt(job.baseCoins[0], job.baseCoins[1]);
  const totalCoins = Math.round(baseCoins * masteryMult * (player.stats.economy.jobCoinsMult || 1));
  const totalXp = Math.round(job.baseXp * masteryMult * (player.stats.economy.xpBonusMult || 1));

  const dropMap = {};
  for (const d of job.drops) {
    if (Math.random() <= d.chance + (player.stats.combat.dropLuck || 0) * 0.5) {
      const q = randInt(d.qty[0], d.qty[1]);
      dropMap[d.itemId] = (dropMap[d.itemId] || 0) + q;
    }
  }

  const database = await getDatabase();
  await database.collection('rpgPlayers').updateOne(
    { _id: player.uid },
    {
      $inc: {
        stamina: -job.staminaCost,
        [`job.mastery.${job.id}`]: 1,
        'statsCount.jobsDone': 1,
      },
      $set: {
        'job.lastWorkAt': now,
        updatedAt: new Date().toISOString(),
      },
    }
  );

  await addItemsToInventory(player.uid, dropMap);
  await recordQuestProgress(player.uid, { jobs: 1 });
  const levelInfo = await grantUnifiedRewards(player.uid, { coins: totalCoins, xp: totalXp });

  return {
    ok: true,
    job,
    masteryLevel: masteryCount + 1,
    coinsAdded: levelInfo.coinsAdded,
    xpAdded: levelInfo.xpAdded,
    levelInfo,
    drops: dropMap,
    staminaRemaining: curStam - job.staminaCost,
  };
}

export async function restAtSanctuary(player) {
  const maxHp = player.stats.combat.maxHp;
  const maxMp = player.stats.combat.maxMp;
  const maxStam = player.stats.combat.maxStamina;

  const isFree = player.stats.identity.level <= 5;
  const fee = isFree ? 0 : 40;
  if (fee > 0) {
    const spend = await spendUnifiedCoins(player.uid, fee);
    if (!spend.ok) {
      return {
        ok: false,
        error: `Biaya penginapan Guild Inn adalah **${fee} Coins**, saldo Anda **${spend.currentCoins} Coins**.`,
      };
    }
  }

  const nextStam = Math.min(maxStam, Number(player.rpgDoc.stamina || 0) + 40);
  const database = await getDatabase();
  await database.collection('rpgPlayers').updateOne(
    { _id: player.uid },
    {
      $set: {
        hp: maxHp,
        mp: maxMp,
        stamina: nextStam,
        lastStaminaAt: Date.now(),
        updatedAt: new Date().toISOString(),
      },
    }
  );

  return {
    ok: true,
    fee,
    hp: maxHp,
    mp: maxMp,
    stamina: nextStam,
    maxStamina: maxStam,
  };
}
