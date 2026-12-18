import { computeLevelFromXp, db, FieldValue, resolveGodTierFromMember } from './firebase.js';
import { getBotConfig, isChannelAllowedForActivity, isGuildAuthorized } from './botConfigStore.js';
import { getMemberAvatarUrl } from './profileSync.js';
import {
  getDayKey,
  getIsoWeekKey,
  markDiscordMemberActive,
  syncLiveVoiceSnapshot,
  trackChatActivity,
  trackVoiceActivity,
} from './activityTracker.js';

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
          : { dateKey: dayKey, chatCount: 0, voiceMinutes: 0, commandsCount: 0, claimedIds: [] };
      const prevWeekly =
        cur.weeklyProgress?.weekKey === weekKey
          ? cur.weeklyProgress
          : { weekKey, chatCount: 0, voiceMinutes: 0, commandsCount: 0, claimedIds: [] };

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
  member,
  { chatXpDelta = 0, voiceXpDelta = 0, messagesDelta = 0, voiceMinutesDelta = 0, repDelta = 0 }
) {
  if (!member || member.user?.bot) return null;
  const cfg = getBotConfig();

  const userRef = db.collection('leaderboard').doc(member.id);
  const tier = resolveGodTierFromMember(member, cfg.roles);
  const avatar = getMemberAvatarUrl(member);

  await db.runTransaction(async (tx) => {
    const snap = await tx.get(userRef);
    const existing = snap.exists ? snap.data() : {};

    const prevChat = existing.chatXp ?? Math.round((existing.xp || 0) * 0.56);
    const prevVoice = existing.voiceXp ?? Math.max(0, (existing.xp || 0) - prevChat);

    const nextChat = Math.max(0, prevChat + chatXpDelta);
    const nextVoice = Math.max(0, prevVoice + voiceXpDelta);
    const nextXp = nextChat + nextVoice;
    const nextLevel = computeLevelFromXp(nextXp);
    const nextRep = clampRep((existing.reputation ?? 0) + repDelta);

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
        streakDays: existing.streakDays || 1,
        favoriteGame: existing.favoriteGame || 'Amphoreus',
        updatedAt: new Date().toISOString(),
        _serverSyncedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
  });

  await syncAdventurerQuestProgress(member.id, { messagesDelta, voiceMinutesDelta });

  return {
    actor: member.displayName || member.user.username,
    tier,
  };
}

export function registerXpEngine(client) {
  client.on('messageCreate', async (message) => {
    if (!message.guild || message.author.bot) return;
    if (isCommandOrNonChatMessage(message, client)) return;
    const cfg = getBotConfig();
    if (!isGuildAuthorized(message.guild.id)) return;
    if (!isChannelAllowedForActivity(message.channel, 'chat')) return;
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
      const awarded = await awardMemberStats(message.member, {
        chatXpDelta: chatXpGain,
        messagesDelta: 1,
        repDelta: dailyRepDelta,
      });
      trackChatActivity({
        channelId: message.channel?.id,
        channelName: message.channel?.name || 'general',
        actor: awarded?.actor || message.member?.displayName || message.author.username,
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
    const cfg = getBotConfig();
    if (!isGuildAuthorized(member.guild?.id)) return;

    const resolveVoiceChannel = (state) =>
      state?.channel || (state?.channelId ? state.guild?.channels?.cache?.get(state.channelId) : null);

    const oldVoiceChannel = resolveVoiceChannel(oldState);
    const newVoiceChannel = resolveVoiceChannel(newState);

    const wasAllowed = Boolean(oldState.channelId && isChannelAllowedForActivity(oldVoiceChannel, 'voice'));
    const isAllowed = Boolean(newState.channelId && isChannelAllowedForActivity(newVoiceChannel, 'voice'));

    if (isAllowed) {
      markDiscordMemberActive(member.id);
    }

    const activeSession = voiceSessions.get(member.id);
    // Flush accumulated voice minutes when leaving tracked voice OR switching channels
    if (activeSession && (!isAllowed || oldState.channelId !== newState.channelId)) {
      voiceSessions.delete(member.id);
      if (activeSession.startedAt) {
        const minutes = Math.max(1, Math.round((Date.now() - activeSession.startedAt) / 60_000));
        const perMin = Math.max(1, Number(cfg.voiceXpPerMinute) || 12);
        const mult = Math.max(0.5, Number(cfg.xpMultiplier) || 1);
        const voiceXpGain = cfg.xpEnabled ? Math.round(minutes * perMin * mult) : 0;
        const voiceRepDelta = Math.min(12, Math.max(2, Math.round(minutes / 3)));

        try {
          const awarded = await awardMemberStats(member, {
            voiceXpDelta: voiceXpGain,
            voiceMinutesDelta: minutes,
            repDelta: voiceRepDelta,
          });
          trackVoiceActivity({
            channelId: activeSession.channelId || oldState.channelId,
            channelName: activeSession.channelName || oldVoiceChannel?.name || 'Voice Room',
            actor: awarded?.actor || member.displayName || member.user.username,
            tier: awarded?.tier || 'Mortal',
            minutes,
            xpGain: voiceXpGain,
          });
        } catch (err) {
          console.error('[XP Engine] voiceStateUpdate error:', err.message);
        }
      }
    }

    if (isAllowed && (!wasAllowed || oldState.channelId !== newState.channelId)) {
      voiceSessions.set(member.id, {
        startedAt: Date.now(),
        channelId: newState.channelId,
        channelName: newVoiceChannel?.name || 'Voice Room',
      });
    }

    syncLiveVoiceSnapshot(member.guild).catch(() => {});
  });
}
