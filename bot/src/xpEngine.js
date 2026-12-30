import { computeLevelFromXp, db, FieldValue, resolveGodTierFromMember } from './db.js';
import {
  getBotConfig,
  isChannelAllowedForActivity,
  isGuildAuthorized,
  resolveChannelWithParent,
} from './botConfigStore.js';
import { getMemberAvatarUrl } from './profileSync.js';
import { isUserCachedAsRegistered } from './guildRegistry.js';
import {
  getDayKey,
  getIsoWeekKey,
  markDiscordMemberActive,
  pushActivityPulse,
  syncLiveVoiceSnapshot,
  trackChatActivity,
  trackVoiceActivity,
} from './activityTracker.js';
import { computeNextChatStreak } from './streakHelpers.js';
import { pushWebsiteNotification } from './notificationsBridge.js';
import {
  evaluateReputationTierUpgrade,
  notifyLevelUp,
  notifyTierUp,
} from './progressionNotifier.js';
import { processAdventurerQuestCompletion } from './questEngine.js';
import { BOT_XP_BOOST_MULT } from './coinShop.js';

const messageCooldowns = new Map();
const voiceSessions = new Map();

function clampRep(val) {
  return Math.max(-1000, Math.min(1000, Math.round(Number(val) || 0)));
}

export function isCommandOrNonChatMessage(message, client) {
  if (!message || message.system || message.webhookId) return true;
  if (message.interaction || message.interactionMetadata) return true;

  if (
    client?.user &&
    message.mentions?.has(client.user, { ignoreEveryone: true, ignoreRoles: true })
  ) {
    return true;
  }

  const content = String(message.content || '').trim();
  if (!content) return false;

  if (/^\/[a-z0-9_-]{1,32}(?:\s|$)/i.test(content)) return true;
  if (/^\.[a-z][a-z0-9_-]{0,31}(?:\s|$)/i.test(content)) return true;
  if (/^[!?;~%&$-][a-z][a-z0-9_-]{0,31}(?:\s|$)/i.test(content)) return true;

  return false;
}

async function syncAdventurerQuestProgress(memberId, { messagesDelta = 0, voiceMinutesDelta = 0 }) {
  if (!messagesDelta && !voiceMinutesDelta) return;
  if (!isUserCachedAsRegistered(memberId)) return;
  const advRef = db.collection('adventurers').doc(memberId);
  const dayKey = getDayKey();
  const weekKey = getIsoWeekKey();

  await db
    .runTransaction(async (tx) => {
      const snap = await tx.get(advRef);
      if (!snap.exists) return;
      const cur = snap.data();

      const prevDaily =
        cur.dailyProgress?.dateKey === dayKey
          ? cur.dailyProgress
          : { dateKey: dayKey, chatCount: 0, voiceMinutes: 0, commandsCount: 0, claimedIds: [], notifiedIds: [] };
      const prevWeekly =
        cur.weeklyProgress?.weekKey === weekKey
          ? cur.weeklyProgress
          : { weekKey, chatCount: 0, voiceMinutes: 0, commandsCount: 0, claimedIds: [], notifiedIds: [] };

      tx.set(
        advRef,
        {
          dailyProgress: {
            ...prevDaily,
            chatCount: (prevDaily.chatCount || 0) + messagesDelta,
            voiceMinutes: (prevDaily.voiceMinutes || 0) + voiceMinutesDelta,
          },
          weeklyProgress: {
            ...prevWeekly,
            chatCount: (prevWeekly.chatCount || 0) + messagesDelta,
            voiceMinutes: (prevWeekly.voiceMinutes || 0) + voiceMinutesDelta,
          },
        },
        { merge: true }
      );
    })
    .catch(() => {});
}

async function awardMemberStats(
  client,
  member,
  {
    chatXpDelta = 0,
    voiceXpDelta = 0,
    messagesDelta = 0,
    voiceMinutesDelta = 0,
    repDelta = 0,
    source = 'Chat & Voice Activity',
    sourceChannel = null,
  }
) {
  if (!member || member.user?.bot) return null;
  const cfg = getBotConfig();

  const userRef = db.collection('leaderboard').doc(member.id);
  const tier = resolveGodTierFromMember(member, cfg.roles);
  const avatar = getMemberAvatarUrl(member);

  let prevLevel = 1;
  let nextLevel = 1;
  let nextXp = 0;
  let prevRep = 0;
  let nextRep = 0;
  let guildRank = 'F';
  let hasPriorRecord = false;
  let boostActiveNow = false;
  let boostPctApplied = 20;
  let streakUpdate = null;

  await db.runTransaction(async (tx) => {
    const snap = await tx.get(userRef);
    hasPriorRecord = snap.exists;
    const existing = snap.exists ? snap.data() : {};

    const prevChat = existing.chatXp ?? Math.round((existing.xp || 0) * 0.56);
    const prevVoice = existing.voiceXp ?? Math.max(0, (existing.xp || 0) - prevChat);
    const prevTotal = existing.xp ?? prevChat + prevVoice;

    const boostExpMs = existing.xpBoostExpiresAt ? new Date(existing.xpBoostExpiresAt).getTime() : 0;
    boostActiveNow = Number.isFinite(boostExpMs) && boostExpMs > Date.now();
    const rawRate = Number(existing.xpBoostRate);
    const activeBoostMult =
      Number.isFinite(rawRate) && rawRate > 1 ? Math.min(1.5, rawRate) : BOT_XP_BOOST_MULT;
    boostPctApplied = Math.max(5, Math.round((activeBoostMult - 1) * 100));
    const effChatDelta = boostActiveNow && chatXpDelta > 0 ? Math.round(chatXpDelta * activeBoostMult) : chatXpDelta;
    const effVoiceDelta = boostActiveNow && voiceXpDelta > 0 ? Math.round(voiceXpDelta * activeBoostMult) : voiceXpDelta;

    prevLevel = existing.level || computeLevelFromXp(prevTotal);
    const nextChat = Math.max(0, prevChat + effChatDelta);
    const nextVoice = Math.max(0, prevVoice + effVoiceDelta);
    nextXp = nextChat + nextVoice;
    nextLevel = computeLevelFromXp(nextXp);
    guildRank = existing.guildRank || 'F';

    prevRep = clampRep(existing.reputation ?? 0);
    nextRep = clampRep(prevRep + repDelta);
    streakUpdate = messagesDelta > 0 ? computeNextChatStreak(existing, new Date()) : null;

    tx.set(
      userRef,
      {
        discordId: member.id,
        username: member.user.username,
        displayName: member.displayName || member.user.globalName || member.user.username,
        avatar: avatar || existing.avatar || '',
        tier,
        chatXp: nextChat,
        voiceXp: nextVoice,
        xp: nextXp,
        level: nextLevel,
        coins: existing.coins ?? 250,
        reputation: nextRep,
        unlockedTitles: Array.isArray(existing.unlockedTitles) ? existing.unlockedTitles : [],
        equippedTitleId: existing.equippedTitleId || '',
        messages: (existing.messages || 0) + messagesDelta,
        voiceMinutes: (existing.voiceMinutes || 0) + voiceMinutesDelta,
        ...(streakUpdate
          ? streakUpdate.patch
          : { streakDays: Number(existing.streakDays) || 0 }),
        favoriteGame: existing.favoriteGame || 'Amphoreus',
        updatedAt: new Date().toISOString(),
        _serverSyncedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
  });

  await syncAdventurerQuestProgress(member.id, { messagesDelta, voiceMinutesDelta });
  if (client && isUserCachedAsRegistered(member.id) && (messagesDelta > 0 || voiceMinutesDelta > 0 || chatXpDelta > 0 || voiceXpDelta > 0)) {
    processAdventurerQuestCompletion(client, {
      discordId: member.id,
      member,
      guild: member.guild,
      sourceChannel,
      triggerReason: source,
    }).catch((err) => {
      console.error('[QuestEngine] completion check error:', err.message);
    });
  }

  const actor = member.displayName || member.user.username;
  const userStats = { level: nextLevel, xp: nextXp, guildRank, reputation: nextRep, tier };
  if (client && nextLevel > prevLevel) {
    notifyLevelUp(client, {
      member,
      discordId: member.id,
      username: member.user.username,
      displayName: actor,
      avatar,
      oldLevel: prevLevel,
      newLevel: nextLevel,
      totalXp: nextXp,
      source: boostActiveNow ? `${source} (XP Boost +${boostPctApplied}%)` : source,
      sourceChannel,
      userStats,
    }).catch(() => {});
  }

  if (client && hasPriorRecord && repDelta > 0) {
    const repUpgrade = evaluateReputationTierUpgrade(prevRep, nextRep);
    if (repUpgrade.upgraded) {
      notifyTierUp(client, {
        member,
        discordId: member.id,
        username: member.user.username,
        displayName: actor,
        avatar,
        tierKind: 'Reputation Tier',
        oldTier: repUpgrade.oldTier,
        newTier: repUpgrade.newTier,
        note: `Peningkatan reputasi aktif (${nextRep >= 0 ? `+${nextRep}` : nextRep} Rep)`,
        sourceChannel,
        userStats,
      }).catch(() => {});
    }
  }

  const STREAK_MILESTONES = [3, 7, 14, 30, 60, 90, 180, 365];
  if (streakUpdate?.incrementedDay) {
    pushActivityPulse({
      type: 'boost',
      actor,
      tier,
      detail: `Daily Streak ${streakUpdate.longLabel}`,
      metric: `${streakUpdate.compactLabel} Streak`,
    });
    if (STREAK_MILESTONES.includes(streakUpdate.streakDays)) {
      pushWebsiteNotification({
        category: 'progression',
        scope: 'user',
        targetDiscordId: member.id,
        title: `Daily Streak: ${streakUpdate.longLabel}`,
        message: `Konsistensi chat harian tercatat (${streakUpdate.longLabel} berturut-turut).`,
        badgeText: streakUpdate.compactLabel,
        actorName: actor,
        actorAvatar: avatar || '',
        linkPage: 'profile',
        linkTargetId: member.id,
      }).catch(() => {});
    }
  }

  return {
    actor,
    tier,
  };
}

const VOICE_TICK_INTERVAL_MS = 30_000;
let voiceTickerStarted = false;
let voiceTickInProgress = false;

async function creditVoiceDuration({ client, member, channel = null, channelId, channelName, minutes, repDelta = 0 }) {
  const mins = Math.max(1, Math.round(Number(minutes) || 0));
  if (!member || member.user?.bot || mins <= 0) return;

  const cfg = getBotConfig();
  const perMin = Math.max(1, Number(cfg.voiceXpPerMinute) || 12);
  const mult = Math.max(0.5, Number(cfg.xpMultiplier) || 1);
  const voiceXpGain = cfg.xpEnabled ? Math.round(mins * perMin * mult) : 0;
  const resolvedVoiceChan =
    channel || (channelId && member.guild?.channels?.cache?.get(channelId)) || null;

  try {
    const awarded = await awardMemberStats(client, member, {
      voiceXpDelta: voiceXpGain,
      voiceMinutesDelta: mins,
      repDelta,
      source: `Voice · ${channelName || 'Voice Room'}`,
      sourceChannel: resolvedVoiceChan,
    });
    trackVoiceActivity({
      channelId,
      channelName: channelName || 'Voice Room',
      actor: awarded?.actor || member.displayName || member.user?.username || 'Citizen',
      tier: awarded?.tier || 'Mortal',
      minutes: mins,
      xpGain: voiceXpGain,
    });
  } catch (err) {
    console.error('[XP Engine] voice credit error:', err.message);
  }
}

async function flushSessionExit(client, member, session, fallbackChannelName) {
  if (!session) return;
  const elapsedMs = Math.max(0, Date.now() - (session.lastCreditedAt || session.startedAt || Date.now()));
  let remainderMinutes = Math.floor(elapsedMs / 60_000);
  const remSec = elapsedMs - remainderMinutes * 60_000;
  // Credit a partial session if >= 30s (or >= 20s on initial exit so quick checks count without false TempVoice-hop inflation)
  if ((session.creditedMinutes === 0 && remSec >= 20_000) || (session.creditedMinutes > 0 && remSec >= 30_000)) {
    remainderMinutes += 1;
  }
  if (remainderMinutes > 0) {
    session.repBucketMinutes = (session.repBucketMinutes || 0) + remainderMinutes;
    const repDelta = Math.min(12, Math.floor(session.repBucketMinutes / 3) || (session.creditedMinutes === 0 ? 1 : 0));
    await creditVoiceDuration({
      client,
      member,
      channelId: session.channelId,
      channelName: session.channelName || fallbackChannelName,
      minutes: remainderMinutes,
      repDelta,
    });
  }
}

function buildVoiceSession({ guildId, member, channelId, channelName }) {
  const now = Date.now();
  return {
    guildId,
    member,
    startedAt: now,
    lastCreditedAt: now,
    creditedMinutes: 0,
    repBucketMinutes: 0,
    channelId,
    channelName: channelName || 'Voice Room',
  };
}

/**
 * Ensures all non-bot members currently inside allowed Discord voice channels
 * have active tracking sessions (recovers cleanly after bot restart or config changes).
 */
export async function reconcileActiveVoiceSessions(client) {
  if (!client?.guilds?.cache) return;

  for (const guild of client.guilds.cache.values()) {
    if (!isGuildAuthorized(guild.id)) continue;
    let changed = false;

    for (const vs of guild.voiceStates.cache.values()) {
      if (!vs.channelId) continue;
      const member = vs.member || (await guild.members.fetch(vs.id).catch(() => null));
      if (!member || member.user?.bot) continue;

      const vc = await resolveChannelWithParent(guild, vs.channel, vs.channelId);
      const allowed = Boolean(vc && isChannelAllowedForActivity(vc, 'voice'));
      const existing = voiceSessions.get(member.id);

      if (allowed && !existing) {
        voiceSessions.set(
          member.id,
          buildVoiceSession({
            guildId: guild.id,
            member,
            channelId: vs.channelId,
            channelName: vc?.name,
          })
        );
        markDiscordMemberActive(member.id);
        changed = true;
      } else if (!allowed && existing) {
        voiceSessions.delete(member.id);
        await flushSessionExit(client, member, existing, vc?.name || existing.channelName);
        changed = true;
      } else if (allowed && existing) {
        existing.member = member;
        if (vc?.name && existing.channelName !== vc.name) {
          existing.channelName = vc.name;
        }
        markDiscordMemberActive(member.id);
      }
    }

    if (changed) {
      await syncLiveVoiceSnapshot(guild).catch(() => {});
    }
  }
}

async function tickActiveVoiceSessions(client) {
  if (voiceTickInProgress || !client?.isReady?.()) return;
  voiceTickInProgress = true;
  try {
    await reconcileActiveVoiceSessions(client);

    const now = Date.now();
    const touchedGuilds = new Set();

    for (const [memberId, session] of Array.from(voiceSessions.entries())) {
      const guild = client.guilds.cache.get(session.guildId);
      if (!guild || !isGuildAuthorized(guild.id)) {
        voiceSessions.delete(memberId);
        continue;
      }

      const vs = guild.voiceStates.cache.get(memberId);
      if (!vs || !vs.channelId) {
        voiceSessions.delete(memberId);
        await flushSessionExit(client, session.member, session, session.channelName);
        touchedGuilds.add(guild);
        continue;
      }

      const vc = await resolveChannelWithParent(guild, vs.channel, vs.channelId);
      if (!vc || !isChannelAllowedForActivity(vc, 'voice')) {
        voiceSessions.delete(memberId);
        await flushSessionExit(client, vs.member || session.member, session, vc?.name || session.channelName);
        touchedGuilds.add(guild);
        continue;
      }

      session.member = vs.member || session.member;
      if (vc?.name) session.channelName = vc.name;
      markDiscordMemberActive(memberId);

      const elapsedMs = now - session.lastCreditedAt;
      if (elapsedMs >= 60_000) {
        const wholeMinutes = Math.floor(elapsedMs / 60_000);
        session.lastCreditedAt += wholeMinutes * 60_000;
        session.creditedMinutes = (session.creditedMinutes || 0) + wholeMinutes;
        session.repBucketMinutes = (session.repBucketMinutes || 0) + wholeMinutes;
        const repDelta = Math.min(12, Math.floor(session.repBucketMinutes / 3));
        session.repBucketMinutes %= 3;

        await creditVoiceDuration({
          client,
          member: session.member,
          channel: vc,
          channelId: session.channelId,
          channelName: session.channelName,
          minutes: wholeMinutes,
          repDelta,
        });
        touchedGuilds.add(guild);
      }
    }

    for (const guild of touchedGuilds) {
      await syncLiveVoiceSnapshot(guild).catch(() => {});
    }
  } catch (err) {
    console.error('[XP Engine] voice tick error:', err.message);
  } finally {
    voiceTickInProgress = false;
  }
}

export function registerXpEngine(client) {
  if (!voiceTickerStarted) {
    voiceTickerStarted = true;
    const timer = setInterval(() => {
      tickActiveVoiceSessions(client);
    }, VOICE_TICK_INTERVAL_MS);
    if (typeof timer.unref === 'function') timer.unref();
  }

  client.on('messageCreate', async (message) => {
    if (!message.guild || message.author.bot) return;
    if (isCommandOrNonChatMessage(message, client)) return;
    const cfg = getBotConfig();
    if (!isGuildAuthorized(message.guild.id)) return;
    const resolvedChannel = await resolveChannelWithParent(message.guild, message.channel, message.channelId);
    if (!isChannelAllowedForActivity(resolvedChannel || message.channel, 'chat')) return;
    markDiscordMemberActive(message.author.id);

    const cooldownMs = Math.max(5, Number(cfg.chatCooldownSeconds) || 45) * 1000;
    const now = Date.now();
    const last = messageCooldowns.get(message.author.id) || 0;
    const canGainXp = cfg.xpEnabled && now - last >= cooldownMs;
    if (canGainXp) {
      messageCooldowns.set(message.author.id, now);
    }

    const minXp = Math.max(1, Number(cfg.chatXpMin) || 15);
    const maxXp = Math.max(minXp, Number(cfg.chatXpMax) || 25);
    const mult = Math.max(0.5, Number(cfg.xpMultiplier) || 1);
    const baseGain = minXp + Math.floor(Math.random() * (maxXp - minXp + 1));
    const chatXpGain = canGainXp ? Math.round(baseGain * mult) : 0;
    const dailyRepDelta = canGainXp ? 1 : 0;

    try {
      const chatMember =
        message.member || (await message.guild.members.fetch(message.author.id).catch(() => null));
      const awarded = await awardMemberStats(client, chatMember, {
        chatXpDelta: chatXpGain,
        messagesDelta: 1,
        repDelta: dailyRepDelta,
        source: `Chat · #${message.channel?.name || 'general'}`,
        sourceChannel: resolvedChannel || message.channel,
      });
      trackChatActivity({
        channelId: message.channel?.id,
        channelName: message.channel?.name || 'general',
        actor: awarded?.actor || chatMember?.displayName || message.author.username,
        tier: awarded?.tier || 'Mortal',
        xpGain: chatXpGain,
      });
    } catch (err) {
      console.error('[XP Engine] messageCreate error:', err.message);
    }
  });

  client.on('voiceStateUpdate', async (oldState, newState) => {
    const member = newState.member || oldState.member;
    if (!member || member.user.bot) return;
    if (!isGuildAuthorized(member.guild?.id)) return;

    const oldVoiceChannel = oldState.channelId
      ? await resolveChannelWithParent(oldState.guild, oldState.channel, oldState.channelId)
      : null;
    const newVoiceChannel = newState.channelId
      ? await resolveChannelWithParent(newState.guild, newState.channel, newState.channelId)
      : null;

    const isAllowed = Boolean(newState.channelId && isChannelAllowedForActivity(newVoiceChannel, 'voice'));

    if (isAllowed) {
      markDiscordMemberActive(member.id);
    }

    const activeSession = voiceSessions.get(member.id);
    if (activeSession && (!isAllowed || oldState.channelId !== newState.channelId)) {
      voiceSessions.delete(member.id);
      await flushSessionExit(client, member, activeSession, oldVoiceChannel?.name);
    }

    if (isAllowed && (!voiceSessions.has(member.id) || oldState.channelId !== newState.channelId)) {
      voiceSessions.set(
        member.id,
        buildVoiceSession({
          guildId: member.guild.id,
          member,
          channelId: newState.channelId,
          channelName: newVoiceChannel?.name,
        })
      );
    }

    syncLiveVoiceSnapshot(member.guild).catch(() => {});
  });
}
