import { getDatabase } from './db.js';
import { getItemMeta } from './rpgCatalog.js';
import { RARITY_COLORS, createRpgEmbed, formatDurationCompact, formatRarityTag } from './ui/rpgEmbeds.js';
import { addItemsToInventory, consumeItemFromInventory, grantUnifiedRewards, spendUnifiedCoins } from './userBridge.js';

const AUCTION_TAX_RATE = 0.05; // 5% Royal Guild Auction tax

function generateAuctionId() {
  const num = Math.floor(1000 + Math.random() * 9000);
  const tag = Date.now().toString(36).slice(-3).toUpperCase();
  return `AUC-${tag}${num}`;
}

export async function settleExpiredAuctions() {
  const database = await getDatabase();
  const col = database.collection('rpgAuctions');
  const now = Date.now();

  const expiredList = await col
    .find({ status: 'active', endsAt: { $lte: now } })
    .limit(40)
    .toArray();

  for (const auc of expiredList) {
    // Acquire exclusive lock by transitioning status active -> settling
    const locked = await col.findOneAndUpdate(
      { _id: auc._id, status: 'active' },
      { $set: { status: 'settling', settlingAt: now } },
      { returnDocument: 'after' }
    );
    if (!locked) continue;

    try {
      if (locked.highestBidderId && locked.currentBid > 0) {
        const netCoins = Math.max(1, Math.round(locked.currentBid * (1 - AUCTION_TAX_RATE)));
        await addItemsToInventory(locked.highestBidderId, { [locked.itemId]: locked.qty });
        await grantUnifiedRewards(locked.sellerId, { coins: netCoins, xp: 20 });
        await database.collection('rpgPlayers').updateOne(
          { _id: locked.sellerId },
          { $inc: { 'statsCount.auctionsCompleted': 1 } }
        );
        await col.updateOne(
          { _id: locked._id },
          { $set: { status: 'sold', settledAt: Date.now(), sellerPayout: netCoins } }
        );
      } else {
        await addItemsToInventory(locked.sellerId, { [locked.itemId]: locked.qty });
        await col.updateOne(
          { _id: locked._id },
          { $set: { status: 'expired', settledAt: Date.now() } }
        );
      }
    } catch (err) {
      console.error(`[GameBot/Auction] Failed settling ${locked._id}:`, err?.message || err);
    }
  }
}

export async function listActiveAuctions({ search = '', limit = 10 } = {}) {
  await settleExpiredAuctions();
  const database = await getDatabase();
  const query = { status: 'active', endsAt: { $gt: Date.now() } };
  if (search && search.trim()) {
    const clean = search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    query.$or = [
      { itemName: { $regex: clean, $options: 'i' } },
      { itemId: { $regex: clean, $options: 'i' } },
      { _id: { $regex: clean, $options: 'i' } },
    ];
  }
  return database.collection('rpgAuctions').find(query).sort({ endsAt: 1 }).limit(limit).toArray();
}

export async function createAuctionListing(
  player,
  { itemId, qty = 1, startPrice, buyoutPrice = 0, hours = 12 }
) {
  const item = getItemMeta(itemId);
  if (!item) return { ok: false, error: `Item \`${itemId}\` tidak ditemukan di katalog.` };

  const count = Math.max(1, Math.min(99, Math.floor(Number(qty) || 1)));
  const start = Math.max(20, Math.floor(Number(startPrice) || 0));
  const buyout = buyoutPrice > 0 ? Math.max(start + 10, Math.floor(Number(buyoutPrice))) : 0;
  const durationHrs = Math.max(1, Math.min(72, Math.floor(Number(hours) || 12)));

  const owned = Number(player.rpgDoc.inventory?.[itemId] || 0);
  const eq = player.rpgDoc.equipped || {};
  const isEquipped = Object.values(eq).includes(itemId);
  if (isEquipped && owned <= count) {
    return {
      ok: false,
      error: `**${item.name}** sedang terpasang! Lepas atau ganti dulu sebelum melelang unit terakhir.`,
    };
  }
  if (owned < count) {
    return { ok: false, error: `Jumlah **${item.name}** Anda tidak mencukupi (dimiliki: ${owned}).` };
  }

  const database = await getDatabase();
  const activeCount = await database
    .collection('rpgAuctions')
    .countDocuments({ sellerId: player.uid, status: 'active' });
  if (activeCount >= 5) {
    return { ok: false, error: 'Anda sudah memiliki 5 lelang aktif (maksimal 5 listing bersamaan).' };
  }

  const escrowed = await consumeItemFromInventory(player.uid, itemId, count);
  if (!escrowed) {
    return { ok: false, error: `Gagal mengunci **${item.name}** untuk lelang.` };
  }

  const now = Date.now();
  const doc = {
    _id: generateAuctionId(),
    itemId: item.id,
    itemName: item.name,
    rarity: item.rarity,
    qty: count,
    sellerId: player.uid,
    sellerName: player.advDoc.displayName || player.lbDoc.displayName || 'Citizen',
    startPrice: start,
    buyoutPrice: buyout,
    currentBid: start,
    highestBidderId: null,
    highestBidderName: null,
    bidCount: 0,
    status: 'active',
    createdAt: now,
    endsAt: now + durationHrs * 3600 * 1000,
  };

  await database.collection('rpgAuctions').insertOne(doc);
  return { ok: true, auction: doc, item };
}

export async function buyoutAuctionListing(player, auctionId) {
  await settleExpiredAuctions();
  const database = await getDatabase();
  const col = database.collection('rpgAuctions');
  const idClean = String(auctionId || '').trim().toUpperCase();
  const existing = await col.findOne({ _id: idClean });

  if (!existing || existing.status !== 'active' || existing.endsAt <= Date.now()) {
    return { ok: false, error: `Lelang \`${idClean}\` tidak ditemukan atau sudah berakhir.` };
  }
  if (existing.sellerId === player.uid) {
    return { ok: false, error: 'Anda tidak bisa membeli lelang milik sendiri.' };
  }
  if (!existing.buyoutPrice || existing.buyoutPrice <= 0) {
    return { ok: false, error: 'Lelang ini tidak menyediakan harga Buyout instan.' };
  }

  const spend = await spendUnifiedCoins(player.uid, existing.buyoutPrice);
  if (!spend.ok) {
    return {
      ok: false,
      error: `Coins kurang untuk Buyout (**${existing.buyoutPrice.toLocaleString('en-US')} Coins**, saldo Anda **${spend.currentCoins.toLocaleString('en-US')} Coins**).`,
    };
  }

  const closed = await col.findOneAndUpdate(
    { _id: idClean, status: 'active', currentBid: existing.currentBid },
    {
      $set: {
        status: 'sold',
        currentBid: existing.buyoutPrice,
        highestBidderId: player.uid,
        highestBidderName: player.advDoc.displayName || 'Citizen',
        settledAt: Date.now(),
      },
      $inc: { bidCount: 1 },
    },
    { returnDocument: 'before' }
  );

  if (!closed) {
    // Refund buyer if race happened
    await grantUnifiedRewards(player.uid, { coins: existing.buyoutPrice, xp: 0 });
    return { ok: false, error: 'Lelang baru saja berubah oleh pemain lain. Dana dikembalikan otomatis, silakan cek ulang.' };
  }

  // Refund previous highest bidder if one existed
  if (closed.highestBidderId && closed.bidCount > 0 && closed.currentBid > 0) {
    await grantUnifiedRewards(closed.highestBidderId, { coins: closed.currentBid, xp: 0 });
  }

  const sellerNet = Math.max(1, Math.round(existing.buyoutPrice * (1 - AUCTION_TAX_RATE)));
  await Promise.all([
    addItemsToInventory(player.uid, { [closed.itemId]: closed.qty }),
    grantUnifiedRewards(closed.sellerId, { coins: sellerNet, xp: 25 }),
    database.collection('rpgPlayers').updateOne(
      { _id: closed.sellerId },
      { $inc: { 'statsCount.auctionsCompleted': 1 } }
    ),
  ]);

  return {
    ok: true,
    auction: closed,
    paid: existing.buyoutPrice,
    sellerNet,
    remainingCoins: spend.remainingCoins,
  };
}

export async function placeAuctionBid(player, auctionId, amount) {
  await settleExpiredAuctions();
  const database = await getDatabase();
  const col = database.collection('rpgAuctions');
  const idClean = String(auctionId || '').trim().toUpperCase();
  const existing = await col.findOne({ _id: idClean });

  if (!existing || existing.status !== 'active' || existing.endsAt <= Date.now()) {
    return { ok: false, error: `Lelang \`${idClean}\` tidak ditemukan atau sudah berakhir.` };
  }
  if (existing.sellerId === player.uid) {
    return { ok: false, error: 'Pemilik barang tidak dapat menawar lelangnya sendiri.' };
  }
  if (existing.highestBidderId === player.uid) {
    return { ok: false, error: 'Anda sudah memegang tawaran tertinggi saat ini!' };
  }

  const bidVal = Math.floor(Number(amount) || 0);
  if (existing.buyoutPrice > 0 && bidVal >= existing.buyoutPrice) {
    return buyoutAuctionListing(player, idClean);
  }

  const minRequired =
    existing.bidCount === 0 ? existing.startPrice : Math.max(existing.currentBid + 10, Math.ceil(existing.currentBid * 1.05));
  if (bidVal < minRequired) {
    return {
      ok: false,
      error: `Tawaran minimal saat ini adalah **${minRequired.toLocaleString('en-US')} Coins**.`,
    };
  }

  const spend = await spendUnifiedCoins(player.uid, bidVal);
  if (!spend.ok) {
    return {
      ok: false,
      error: `Coins tidak cukup untuk menawar **${bidVal.toLocaleString('en-US')} Coins** (saldo Anda **${spend.currentCoins.toLocaleString('en-US')} Coins**).`,
    };
  }

  const bidderName = player.advDoc.displayName || player.lbDoc.displayName || 'Citizen';
  const prev = await col.findOneAndUpdate(
    { _id: idClean, status: 'active', currentBid: existing.currentBid, bidCount: existing.bidCount },
    {
      $set: {
        currentBid: bidVal,
        highestBidderId: player.uid,
        highestBidderName: bidderName,
      },
      $inc: { bidCount: 1 },
    },
    { returnDocument: 'before' }
  );

  if (!prev) {
    await grantUnifiedRewards(player.uid, { coins: bidVal, xp: 0 });
    return { ok: false, error: 'Seseorang baru saja mendahului bid Anda. Dana Anda telah dikembalikan otomatis!' };
  }

  // Atomically refund outbid player
  if (prev.highestBidderId && prev.bidCount > 0 && prev.currentBid > 0) {
    await grantUnifiedRewards(prev.highestBidderId, { coins: prev.currentBid, xp: 0 });
  }

  return {
    ok: true,
    auctionId: idClean,
    itemName: existing.itemName,
    qty: existing.qty,
    bidVal,
    previousBidderId: prev.highestBidderId,
    remainingCoins: spend.remainingCoins,
  };
}

export async function cancelAuctionListing(player, auctionId) {
  await settleExpiredAuctions();
  const database = await getDatabase();
  const col = database.collection('rpgAuctions');
  const idClean = String(auctionId || '').trim().toUpperCase();

  const deleted = await col.findOneAndUpdate(
    { _id: idClean, sellerId: player.uid, status: 'active', bidCount: 0 },
    { $set: { status: 'cancelled', settledAt: Date.now() } },
    { returnDocument: 'before' }
  );

  if (!deleted) {
    return {
      ok: false,
      error: `Tidak dapat membatalkan \`${idClean}\` (pastikan ID benar, milik Anda, dan belum ada penawar).`,
    };
  }

  await addItemsToInventory(player.uid, { [deleted.itemId]: deleted.qty });
  return { ok: true, auction: deleted };
}

export function buildAuctionHouseEmbed(listings, { search = '' } = {}) {
  const now = Date.now();
  const lines = listings.map((auc) => {
    const buyoutTxt = auc.buyoutPrice > 0 ? ` · Buyout **${auc.buyoutPrice.toLocaleString('en-US')}**` : '';
    const bidLabel = auc.bidCount > 0 ? `Bid Tertinggi (${auc.bidCount}x)` : 'Harga Awal';
    const remTxt = formatDurationCompact(Math.max(0, auc.endsAt - now));
    return (
      `◆ **\`${auc._id}\` · ${auc.qty}x ${auc.itemName}** ${formatRarityTag(auc.rarity)}\n` +
      `▸ ${bidLabel}: **${auc.currentBid.toLocaleString('en-US')} Coins**${buyoutTxt} · Sisa: **${remTxt}**\n` +
      `▸ Penjual: ${auc.sellerName} · Bidder: ${auc.highestBidderName || 'Belum ada'}`
    );
  });

  return createRpgEmbed({
    color: RARITY_COLORS.Epic,
    section: 'Amphoreus Grand Auction House',
    title: search ? `Hasil Pencarian Lelang: "${search}"` : 'Balai Lelang Pemain Antar Warga',
    description:
      lines.length > 0
        ? lines.join('\n\n')
        : 'Belum ada barang dilelang saat ini. Gunakan `/auction sell` untuk menjual equipment atau material langkamu!',
    footerText: 'Gunakan /auction bid, /auction buyout, atau /auction sell (Pajak Guild 5%)',
  });
}

let sweeperHandle = null;
export function startAuctionSweeper() {
  if (sweeperHandle) return;
  sweeperHandle = setInterval(() => {
    void settleExpiredAuctions();
  }, 60_000);
  if (typeof sweeperHandle.unref === 'function') sweeperHandle.unref();
}
