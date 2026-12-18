import { computeLevelFromXp, db, FieldValue, resolveGodTierFromMember } from './firebase.js';
import { getBotConfig, isGuildAuthorized } from './botConfigStore.js';
import { getMemberAvatarUrl } from './profileSync.js';
import { getDayKey, getIsoWeekKey, syncLiveVoiceSnapshot, trackChatActivity, trackVoiceActivity } from './activityTracker.js';

const messageCooldowns = new Map();
const voiceSessions = new Map();

function clampRep(val) {
  return Math.max(-1000, Math.min(1000, Math.round(Number(val) || 0)));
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
    const cfg = getBotConfig();
    if (!isGuildAuthorized(message.guild.id)) return;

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

    const wasInVoice = Boolean(oldState.channelId);
    const isInVoice = Boolean(newState.channelId);

    // Flush active voice minutes when leaving OR switching voice rooms
    if (wasInVoice && (!isInVoice || oldState.channelId !== newState.channelId)) {
      const session = voiceSessions.get(member.id);
      voiceSessions.delete(member.id);
      if (session?.startedAt) {
        const minutes = Math.max(1, Math.round((Date.now() - session.startedAt) / 60_000));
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
            channelId: session.channelId || oldState.channelId,
            channelName: session.channelName || oldState.channel?.name || 'Voice Room',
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

    if (isInVoice && (!wasInVoice || oldState.channelId !== newState.channelId)) {
      voiceSessions.set(member.id, {
        startedAt: Date.now(),
        channelId: newState.channelId,
        channelName: newState.channel?.name || 'Voice Room',
      });
    }

    syncLiveVoiceSnapshot(member.guild).catch(() => {});
  });
}
