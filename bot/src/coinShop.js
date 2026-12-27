import { computeLevelFromXp, db, FieldValue } from './db.js';
import { pushActivityPulse } from './activityTracker.js';
import { evaluateReputationTierUpgrade, notifyLevelUp, notifyTierUp } from './progressionNotifier.js';

export const BOT_XP_BOOST_MS = 24 * 60 * 60 * 1000;
export const BOT_XP_BOOST_MULT = 1.25;
export const BOT_CIVIC_OFFERING_COOLDOWN_MS = 12 * 60 * 60 * 1000;
export const BOT_MIN_COIN_TRANSFER = 10;

export const BOT_COIN_SHOP_ITEMS = [
  {
    id: 'scroll_small',
    kind: 'xp_scroll',
    name: "Scholar's Study Scroll",
    cost: 200,
    xpGain: 240,
    summary: '+240 EXP instan (Chat & Voice XP)',
  },
  {
    id: 'scroll_medium',
    kind: 'xp_scroll',
    name: 'Vanguard Mastery Tome',
    cost: 650,
    xpGain: 850,
    summary: '+850 EXP instan untuk Level & Rank',
  },
  {
    id: 'scroll_large',
    kind: 'xp_scroll',
    name: 'Celestial Chronicle Tome',
    cost: 1800,
    xpGain: 2500,
    summary: '+2,500 EXP besar hemat Coins',
  },
  {
    id: 'xp_boost_24h',
    kind: 'xp_boost',
    name: "Oracle's Wisdom Blessing (24j)",
    cost: 1000,
    durationMs: BOT_XP_BOOST_MS,
    summary: '+25% Discord Chat & Voice XP selama 24 jam',
  },
  {
    id: 'civic_offering',
    kind: 'reputation',
    name: 'Sanctum Civic Offering',
    cost: 350,
    repGain: 60,
    summary: '+60 Reputasi (cooldown 12 jam)',
  },
];

export const BOT_AVATAR_FRAMES = [
  { id: 'frame_bronze', name: 'Bronze Laurel Rim', cost: 500 },
  { id: 'frame_cobalt', name: 'Astrolabe Cobalt Arc', cost: 950 },
  { id: 'frame_crimson', name: 'Chrysos Vanguard Halo', cost: 1600 },
  { id: 'frame_sovereign', name: 'Amphoreus Sovereign Aureole', cost: 3000 },
];

function clampRep(val) {
  return Math.max(-1000, Math.min(1000, Math.round(Number(val) || 0)));
}

export async function executeBotCoinShopPurchase(client, userOrMember, rawItemId, { sourceChannel = null } = {}) {
  const uid = String(userOrMember?.id || '').trim();
  const key = String(rawItemId || '').trim();
  if (!uid || !key) return { ok: false, reason: 'invalid_input' };

  const shopItem = BOT_COIN_SHOP_ITEMS.find((i) => i.id.toLowerCase() === key.toLowerCase());
  const frameItem = BOT_AVATAR_FRAMES.find((f) => f.id.toLowerCase() === key.toLowerCase());

  let customTitle = null;
  if (!shopItem && !frameItem) {
    const titlesSnap = await db.collection('titles').get();
    const match = titlesSnap.docs.find((d) => {
      const data = d.data();
      return d.id.toLowerCase() === key.toLowerCase() || String(data?.name || '').toLowerCase() === key.toLowerCase();
    });
    if (match) {
      customTitle = { id: match.id, ...match.data() };
    }
  }

  if (!shopItem && !frameItem && !customTitle) {
    return { ok: false, reason: 'item_not_found' };
  }

  const lbRef = db.collection('leaderboard').doc(uid);
  const userObj = userOrMember?.user || userOrMember;
  const fallbackName = userOrMember?.displayName || userObj?.globalName || userObj?.username || 'Citizen';
  const fallbackHandle = userObj?.username || `citizen_${uid.slice(-4)}`;

  const txResult = await db.runTransaction(async (tx) => {
    const snap = await tx.get(lbRef);
    const cur = snap.exists ? snap.data() : {};
    const curCoins = Math.max(0, Number(cur.coins ?? 250) || 0);
    const curRep = clampRep(cur.reputation ?? 0);
    const curChat = cur.chatXp ?? Math.round((cur.xp || 0) * 0.56);
    const curVoice = cur.voiceXp ?? Math.max(0, (cur.xp || 0) - curChat);
    const curXp = cur.xp ?? curChat + curVoice;
    const prevLevel = cur.level || computeLevelFromXp(curXp);
    const unlockedTitles = Array.isArray(cur.unlockedTitles) ? [...cur.unlockedTitles] : [];
    const unlockedFrames = Array.isArray(cur.unlockedFrames) ? [...cur.unlockedFrames] : [];

    let cost = 0;
    let patch = {};
    let detailLabel = '';
    let rewardLabel = '';

    if (shopItem) {
      cost = shopItem.cost;
      if (curCoins < cost) return { ok: false, reason: 'insufficient_coins', needed: cost, balance: curCoins };

      if (shopItem.kind === 'xp_scroll') {
        const half = Math.round(shopItem.xpGain / 2);
        const nextChat = curChat + half;
        const nextVoice = curVoice + (shopItem.xpGain - half);
        const nextXp = nextChat + nextVoice;
        const nextLevel = computeLevelFromXp(nextXp);
        patch = {
          coins: curCoins - cost,
          chatXp: nextChat,
          voiceXp: nextVoice,
          xp: nextXp,
          level: nextLevel,
        };
        detailLabel = `Membeli ${shopItem.name} (+${shopItem.xpGain} XP)`;
        rewardLabel = `+${shopItem.xpGain} XP (LV.${nextLevel})`;
      } else if (shopItem.kind === 'xp_boost') {
        const now = Date.now();
        const prevExpMs = cur.xpBoostExpiresAt ? new Date(cur.xpBoostExpiresAt).getTime() : 0;
        const baseStart = Number.isFinite(prevExpMs) && prevExpMs > now ? prevExpMs : now;
        const maxCap = now + 72 * 60 * 60 * 1000;
        const nextExpMs = Math.min(maxCap, baseStart + shopItem.durationMs);
        patch = {
          coins: curCoins - cost,
          xpBoostExpiresAt: new Date(nextExpMs).toISOString(),
        };
        detailLabel = `Mengaktifkan ${shopItem.name}`;
        rewardLabel = '+25% XP Discord (24j)';
      } else if (shopItem.kind === 'reputation') {
        const now = Date.now();
        const lastAtMs = cur.lastCivicOfferingAt ? new Date(cur.lastCivicOfferingAt).getTime() : 0;
        const rem = Math.max(0, lastAtMs + BOT_CIVIC_OFFERING_COOLDOWN_MS - now);
        if (rem > 0) {
          const hrs = Math.floor(rem / 3_600_000);
          const mins = Math.ceil((rem % 3_600_000) / 60_000);
          return { ok: false, reason: 'cooldown', cooldownLabel: `${hrs}j ${mins}m` };
        }
        const nextRep = clampRep(curRep + shopItem.repGain);
        patch = {
          coins: curCoins - cost,
          reputation: nextRep,
          lastCivicOfferingAt: new Date(now).toISOString(),
        };
        detailLabel = `Persembahan ${shopItem.name} (+${shopItem.repGain} Rep)`;
        rewardLabel = `+${shopItem.repGain} Rep`;
      }
    } else if (frameItem) {
      cost = frameItem.cost;
      if (unlockedFrames.includes(frameItem.id)) {
        tx.set(
          lbRef,
          { equippedFrameId: frameItem.id, updatedAt: new Date().toISOString(), _serverSyncedAt: FieldValue.serverTimestamp() },
          { merge: true }
        );
        return {
          ok: true,
          reEquipped: true,
          itemName: frameItem.name,
          cost: 0,
          balanceAfter: curCoins,
          rewardLabel: 'Frame Dipasang',
        };
      }
      if (curCoins < cost) return { ok: false, reason: 'insufficient_coins', needed: cost, balance: curCoins };
      patch = {
        coins: curCoins - cost,
        unlockedFrames: [...unlockedFrames, frameItem.id],
        equippedFrameId: frameItem.id,
      };
      detailLabel = `Membeli Avatar Frame "${frameItem.name}"`;
      rewardLabel = 'Frame Terbuka & Terpasang';
    } else if (customTitle) {
      const price = Math.max(0, Number(customTitle.coinPrice) || 0);
      if (price <= 0) return { ok: false, reason: 'title_not_for_sale', titleName: customTitle.name };
      if (typeof customTitle.minReputation === 'number' && curRep < customTitle.minReputation) {
        return { ok: false, reason: 'rep_locked', minRep: customTitle.minReputation };
      }
      if (unlockedTitles.includes(customTitle.id)) {
        return { ok: false, reason: 'already_owned', itemName: customTitle.name };
      }
      cost = price;
      if (curCoins < cost) return { ok: false, reason: 'insufficient_coins', needed: cost, balance: curCoins };
      patch = {
        coins: curCoins - cost,
        unlockedTitles: [...unlockedTitles, customTitle.id],
        equippedTitleId: customTitle.id,
      };
      detailLabel = `Membeli Title "${customTitle.name}"`;
      rewardLabel = 'Title Terpasang';
    }

    const updated = {
      ...cur,
      discordId: uid,
      username: cur.username || fallbackHandle,
      displayName: cur.displayName || fallbackName,
      ...patch,
      updatedAt: new Date().toISOString(),
      _serverSyncedAt: FieldValue.serverTimestamp(),
    };
    tx.set(lbRef, updated, { merge: true });

    return {
      ok: true,
      itemName: shopItem?.name || frameItem?.name || customTitle?.name,
      kind: shopItem?.kind || (frameItem ? 'avatar_frame' : 'title'),
      cost,
      balanceAfter: updated.coins,
      prevLevel,
      nextLevel: updated.level || prevLevel,
      nextXp: updated.xp || curXp,
      prevRep: curRep,
      nextRep: updated.reputation ?? curRep,
      rewardLabel,
      detailLabel,
      actorName: updated.displayName,
      tier: updated.tier || 'Mortal',
      avatar: updated.avatar || '',
    };
  });

  if (txResult?.ok && !txResult.reEquipped) {
    if (txResult.nextLevel > txResult.prevLevel) {
      notifyLevelUp(client, {
        discordId: uid,
        username: fallbackHandle,
        displayName: txResult.actorName,
        avatar: txResult.avatar,
        oldLevel: txResult.prevLevel,
        newLevel: txResult.nextLevel,
        totalXp: txResult.nextXp,
        source: `Treasury Shop (${txResult.itemName})`,
        sourceChannel,
      }).catch(() => {});
    }

    if (txResult.nextRep > txResult.prevRep) {
      const repUpgrade = evaluateReputationTierUpgrade(txResult.prevRep, txResult.nextRep);
      if (repUpgrade.upgraded) {
        notifyTierUp(client, {
          discordId: uid,
          username: fallbackHandle,
          displayName: txResult.actorName,
          avatar: txResult.avatar,
          tierKind: 'Reputation Tier',
          oldTier: repUpgrade.oldTier,
          newTier: repUpgrade.newTier,
          note: `Sanctum Civic Offering (+${txResult.nextRep - txResult.prevRep} Rep)`,
          sourceChannel,
        }).catch(() => {});
      }
      await db
        .collection('reputationLogs')
        .doc(`replog-${Date.now()}`)
        .set({
          id: `replog-${Date.now()}`,
          targetId: uid,
          targetName: txResult.actorName,
          targetUsername: fallbackHandle,
          delta: txResult.nextRep - txResult.prevRep,
          mode: 'commend',
          reason: 'Sanctum Civic Offering (Treasury Coins)',
          actorName: txResult.actorName,
          actorTier: txResult.tier,
          createdAt: new Date().toISOString(),
          _serverSyncedAt: FieldValue.serverTimestamp(),
        })
        .catch(() => {});
    }

    pushActivityPulse({
      type: 'boost',
      actor: txResult.actorName,
      tier: txResult.tier,
      detail: txResult.detailLabel,
      metric: `-${txResult.cost} Coins`,
    });
  }

  return txResult;
}

export async function transferBotCoins(senderUser, targetUser, amount, note = '') {
  const senderId = String(senderUser?.id || '').trim();
  const targetId = String(targetUser?.id || '').trim();
  const cleanAmount = Math.round(Number(amount) || 0);

  if (!senderId || !targetId) return { ok: false, reason: 'invalid_user' };
  if (senderId === targetId) return { ok: false, reason: 'self_transfer' };
  if (targetUser?.bot) return { ok: false, reason: 'target_bot' };
  if (cleanAmount < BOT_MIN_COIN_TRANSFER) {
    return { ok: false, reason: 'min_amount', minAmount: BOT_MIN_COIN_TRANSFER };
  }

  const senderRef = db.collection('leaderboard').doc(senderId);
  const targetRef = db.collection('leaderboard').doc(targetId);

  const txResult = await db.runTransaction(async (tx) => {
    const [sSnap, tSnap] = await Promise.all([tx.get(senderRef), tx.get(targetRef)]);
    const sCur = sSnap.exists ? sSnap.data() : {};
    const tCur = tSnap.exists ? tSnap.data() : {};

    const sCoins = Math.max(0, Number(sCur.coins ?? 250) || 0);
    if (sCoins < cleanAmount) {
      return { ok: false, reason: 'insufficient_coins', balance: sCoins, needed: cleanAmount };
    }
    const tCoins = Math.max(0, Number(tCur.coins ?? 250) || 0);
    const nextSenderCoins = sCoins - cleanAmount;
    const nextTargetCoins = tCoins + cleanAmount;
    const nowIso = new Date().toISOString();

    tx.set(
      senderRef,
      {
        discordId: senderId,
        username: sCur.username || senderUser.username,
        displayName: sCur.displayName || senderUser.globalName || senderUser.username,
        coins: nextSenderCoins,
        updatedAt: nowIso,
        _serverSyncedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
    tx.set(
      targetRef,
      {
        discordId: targetId,
        username: tCur.username || targetUser.username,
        displayName: tCur.displayName || targetUser.globalName || targetUser.username,
        coins: nextTargetCoins,
        updatedAt: nowIso,
        _serverSyncedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

    return {
      ok: true,
      amount: cleanAmount,
      note: String(note || '').trim(),
      senderName: sCur.displayName || senderUser.username,
      targetName: tCur.displayName || targetUser.username,
      senderBalanceAfter: nextSenderCoins,
      targetBalanceAfter: nextTargetCoins,
      senderTier: sCur.tier || 'Mortal',
    };
  });

  if (txResult?.ok) {
    pushActivityPulse({
      type: 'boost',
      actor: txResult.senderName,
      tier: txResult.senderTier,
      detail: `Mengirim ${cleanAmount.toLocaleString()} Coins ke ${txResult.targetName}${txResult.note ? ` (${txResult.note})` : ''}`,
      metric: `${cleanAmount.toLocaleString()} Coins`,
    });
  }

  return txResult;
}
