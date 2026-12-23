import { getDatabase } from './db.js';
import { recordQuestProgress } from './questEngine.js';
import { GACHA_BANNERS, getItemMeta } from './rpgCatalog.js';
import { RARITY_COLORS, RPG_COLORS, createRpgEmbed, formatRarityTag } from './ui/rpgEmbeds.js';
import { addItemsToInventory, consumeItemFromInventory, grantUnifiedRewards, spendUnifiedCoins } from './userBridge.js';

const RARITY_ORDER = ['Common', 'Uncommon', 'Rare', 'Epic', 'Legendary', 'Mythic', 'Celestial'];

function pickWeightedRarity(banner, pityEpic, pityLeg) {
  // Hard Pity for Legendary+ / Mythic / Celestial
  if (pityLeg + 1 >= banner.legendaryPity) {
    const highTiers = ['Celestial', 'Mythic', 'Legendary'].filter(
      (r) => banner.pools[r]?.length && (banner.weights[r] || 0) > 0
    );
    const total = highTiers.reduce((acc, r) => acc + (banner.weights[r] || 1), 0);
    let roll = Math.random() * total;
    for (const r of highTiers) {
      roll -= banner.weights[r] || 1;
      if (roll <= 0) return r;
    }
    return 'Legendary';
  }

  // Soft/Guaranteed Epic+ at epicPity
  if (pityEpic + 1 >= banner.epicPity) {
    const epicUp = ['Celestial', 'Mythic', 'Legendary', 'Epic'].filter(
      (r) => banner.pools[r]?.length && (banner.weights[r] || 0) > 0
    );
    const total = epicUp.reduce((acc, r) => acc + (banner.weights[r] || 1), 0);
    let roll = Math.random() * total;
    for (const r of epicUp) {
      roll -= banner.weights[r] || 1;
      if (roll <= 0) return r;
    }
    return 'Epic';
  }

  const entries = Object.entries(banner.weights).filter(([r, w]) => w > 0 && banner.pools[r]?.length);
  const total = entries.reduce((acc, [, w]) => acc + w, 0);
  let roll = Math.random() * total;
  for (const [r, w] of entries) {
    roll -= w;
    if (roll <= 0) return r;
  }
  return 'Uncommon';
}

export async function rollGachaPulls(player, bannerId = 'vanguard_arsenal', pulls = 1) {
  const banner = GACHA_BANNERS.find((b) => b.id === bannerId) || GACHA_BANNERS[0];
  const count = pulls === 10 ? 10 : 1;

  // Use tickets first, cover shortfall using unified Coins
  const ownedTickets = Number(player.rpgDoc.inventory?.[banner.ticketId] || 0);
  const ticketsUsed = Math.min(count, ownedTickets);
  const coinPulls = count - ticketsUsed;
  const totalCoinCost = coinPulls * banner.coinCost;

  if (totalCoinCost > 0) {
    const spend = await spendUnifiedCoins(player.uid, totalCoinCost);
    if (!spend.ok) {
      const ticketMeta = getItemMeta(banner.ticketId);
      return {
        ok: false,
        error: `Butuh **${totalCoinCost.toLocaleString('en-US')} Coins** (setelah pakai ${ticketsUsed}x ${ticketMeta?.name || banner.ticketId}), saldo Anda **${spend.currentCoins.toLocaleString('en-US')} Coins**.`,
      };
    }
  }

  if (ticketsUsed > 0) {
    const consumed = await consumeItemFromInventory(player.uid, banner.ticketId, ticketsUsed);
    if (!consumed) {
      if (totalCoinCost > 0) {
        await grantUnifiedRewards(player.uid, { coins: totalCoinCost, xp: 0 });
      }
      return { ok: false, error: 'Gagal memproses Tiket Summon. Silakan coba lagi.' };
    }
  }

  const pityState = {
    epic: Number(player.rpgDoc.gachaPity?.[banner.id]?.epic || 0),
    legendary: Number(player.rpgDoc.gachaPity?.[banner.id]?.legendary || 0),
    totalPulls: Number(player.rpgDoc.gachaPity?.[banner.id]?.totalPulls || 0),
  };

  const results = [];
  const dropMap = {};
  let bestRarityIdx = 0;

  for (let i = 0; i < count; i += 1) {
    const rarity = pickWeightedRarity(banner, pityState.epic, pityState.legendary);
    const pool = banner.pools[rarity] || banner.pools.Uncommon;
    const itemId = pool[Math.floor(Math.random() * pool.length)];
    const item = getItemMeta(itemId);

    results.push({ itemId, item, rarity });
    dropMap[itemId] = (dropMap[itemId] || 0) + 1;

    const rIdx = RARITY_ORDER.indexOf(rarity);
    if (rIdx > bestRarityIdx) bestRarityIdx = rIdx;

    pityState.totalPulls += 1;
    if (['Celestial', 'Mythic', 'Legendary'].includes(rarity)) {
      pityState.legendary = 0;
      pityState.epic = 0;
    } else if (rarity === 'Epic') {
      pityState.epic = 0;
      pityState.legendary += 1;
    } else {
      pityState.epic += 1;
      pityState.legendary += 1;
    }
  }

  const database = await getDatabase();
  await Promise.all([
    addItemsToInventory(player.uid, dropMap),
    database.collection('rpgPlayers').updateOne(
      { _id: player.uid },
      {
        $set: {
          [`gachaPity.${banner.id}`]: pityState,
          updatedAt: new Date().toISOString(),
        },
        $inc: { 'statsCount.gachaPulls': count },
      }
    ),
    recordQuestProgress(player.uid, { gacha: count }),
  ]);

  const bonusXp = bestRarityIdx >= 5 ? 90 : bestRarityIdx === 4 ? 45 : 15 * count;
  const rewardRes = await grantUnifiedRewards(player.uid, { coins: 0, xp: bonusXp });

  const bestRarity = RARITY_ORDER[bestRarityIdx] || 'Uncommon';
  return {
    ok: true,
    banner,
    pulls: count,
    ticketsUsed,
    coinsSpent: totalCoinCost,
    results,
    bestRarity,
    pityState,
    xpBonus: rewardRes.xpAdded,
  };
}

export function buildGachaResultEmbed(player, outcome) {
  const { banner, pulls, ticketsUsed, coinsSpent, results, bestRarity, pityState, xpBonus } = outcome;
  const lines = results.map((r, idx) => {
    const tag = formatRarityTag(r.rarity);
    return `\`${String(idx + 1).padStart(2, '0')}\` ${tag} **${r.item?.name || r.itemId}** · \`${r.itemId}\``;
  });

  const ticketName = getItemMeta(banner.ticketId)?.name || banner.ticketId;
  const paidParts = [];
  if (ticketsUsed > 0) paidParts.push(`${ticketsUsed}x ${ticketName}`);
  if (coinsSpent > 0) paidParts.push(`${coinsSpent.toLocaleString('en-US')} Coins`);

  return createRpgEmbed({
    color: RARITY_COLORS[bestRarity] || RPG_COLORS.MYTHIC,
    section: `Gacha Summon · ${banner.name}`,
    title: `Hasil ${pulls}x Summon (Terbaik: ${bestRarity})`,
    description: lines.join('\n'),
    fields: [
      {
        name: 'Ringkasan Transaksi',
        value: `Dibayar: **${paidParts.join(' + ') || 'Gratis'}** · Bonus: **+${xpBonus} EXP**`,
        inline: false,
      },
      {
        name: 'Pelacakan Pity Banner',
        value: `Epic Pity: **${pityState.epic}/${banner.epicPity}** · Legendary+ Pity: **${pityState.legendary}/${banner.legendaryPity}** · Total Roll: **${pityState.totalPulls}x**`,
        inline: false,
      },
    ],
    footerText: 'Seluruh item otomatis masuk ke Tas (/inventory)',
  });
}
