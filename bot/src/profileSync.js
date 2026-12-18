import { db, FieldValue, GOD_TIERS, resolveGodTierFromMember, TIER_ORDER } from './firebase.js';
import { getActiveGuild, getBotConfig, isGuildAuthorized, updateBotConfig } from './botConfigStore.js';

export function getMemberAvatarUrl(member, userFallback = null) {
  if (member && typeof member.displayAvatarURL === 'function') {
    return member.displayAvatarURL({ size: 256, extension: 'png', forceStatic: false });
  }
  const u = member?.user || userFallback;
  if (u && typeof u.displayAvatarURL === 'function') {
    return u.displayAvatarURL({ size: 256, extension: 'png', forceStatic: false });
  }
  return null;
}

export async function syncSingleMemberProfile(member) {
  if (!member || member.user?.bot) return;
  const cfg = getBotConfig();
  if (!isGuildAuthorized(member.guild?.id)) return;

  const avatar = getMemberAvatarUrl(member);
  const tier = resolveGodTierFromMember(member, cfg.roles);
  const displayName = member.displayName || member.user.globalName || member.user.username;
  const username = member.user.username;

  const lbRef = db.collection('leaderboard').doc(member.id);
  const lbSnap = await lbRef.get();
  const existing = lbSnap.exists ? lbSnap.data() : {};

  await lbRef.set(
    {
      discordId: member.id,
      username,
      displayName,
      avatar: avatar || existing.avatar || '',
      tier,
      chatXp: existing.chatXp ?? Math.round((existing.xp || 0) * 0.56),
      voiceXp: existing.voiceXp ?? Math.max(0, (existing.xp || 0) - Math.round((existing.xp || 0) * 0.56)),
      xp: existing.xp || 0,
      level: existing.level || 1,
      messages: existing.messages || 0,
      voiceMinutes: existing.voiceMinutes || 0,
      streakDays: existing.streakDays || 1,
      favoriteGame: existing.favoriteGame || 'Amphoreus',
      joinedGuildAt: member.joinedAt ? member.joinedAt.toISOString() : existing.joinedGuildAt || null,
      updatedAt: existing.updatedAt || new Date().toISOString(),
      _serverSyncedAt: FieldValue.serverTimestamp(),
    },
    { merge: true }
  );

  if (GOD_TIERS.includes(tier)) {
    await db
      .collection('staff')
      .doc(member.id)
      .set(
        {
          id: member.id,
          discordId: member.id,
          name: displayName,
          handle: `@${username}`,
          avatar: avatar || '',
          tier,
          title: `${tier} Steward`,
          domain: member.guild?.name || 'Amphoreus Discord Realm',
          loreQuote: 'Sworn beneath the Amphoreus Chalice.',
          status: member.presence?.status || 'online',
          order: TIER_ORDER[tier] || 10,
          _serverSyncedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
  }
}

export async function syncGuildProfiles(client, explicitGuild = null) {
  const cfg = getBotConfig();
  const guild = explicitGuild || getActiveGuild(client);
  if (!guild) {
    return { syncedMembers: 0, syncedGods: 0, channelsCount: 0, rolesCount: 0, guildName: 'None' };
  }

  const members = await guild.members.fetch().catch(() => guild.members.cache);
  let batch = db.batch();
  let ops = 0;
  let syncedMembers = 0;
  let syncedGods = 0;

  const existingLb = await db.collection('leaderboard').get();
  const lbMap = new Map();
  existingLb.forEach((docSnap) => lbMap.set(docSnap.id, docSnap.data()));

  const commitIfFull = async () => {
    if (ops >= 400) {
      await batch.commit();
      batch = db.batch();
      ops = 0;
    }
  };

  for (const [, member] of members) {
    if (member.user.bot) continue;

    const avatar = getMemberAvatarUrl(member);
    const tier = resolveGodTierFromMember(member, cfg.roles);
    const displayName = member.displayName || member.user.globalName || member.user.username;
    const username = member.user.username;
    const existing = lbMap.get(member.id) || {};

    const lbRef = db.collection('leaderboard').doc(member.id);
    batch.set(
      lbRef,
      {
        discordId: member.id,
        username,
        displayName,
        avatar: avatar || existing.avatar || '',
        tier,
        chatXp: existing.chatXp ?? Math.round((existing.xp || 0) * 0.56),
        voiceXp: existing.voiceXp ?? Math.max(0, (existing.xp || 0) - Math.round((existing.xp || 0) * 0.56)),
        xp: existing.xp || 0,
        level: existing.level || 1,
        messages: existing.messages || 0,
        voiceMinutes: existing.voiceMinutes || 0,
        streakDays: existing.streakDays || 1,
        favoriteGame: existing.favoriteGame || 'Amphoreus',
        joinedGuildAt: member.joinedAt ? member.joinedAt.toISOString() : existing.joinedGuildAt || null,
        updatedAt: existing.updatedAt || new Date().toISOString(),
        _serverSyncedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
    ops += 1;
    syncedMembers += 1;
    await commitIfFull();

    if (GOD_TIERS.includes(tier)) {
      syncedGods += 1;
      const staffRef = db.collection('staff').doc(member.id);
      batch.set(
        staffRef,
        {
          id: member.id,
          discordId: member.id,
          name: displayName,
          handle: `@${username}`,
          avatar: avatar || '',
          tier,
          title: `${tier} Steward`,
          domain: guild.name,
          loreQuote: 'Sworn beneath the Amphoreus Chalice.',
          status: member.presence?.status || 'online',
          order: TIER_ORDER[tier] || 10,
          _serverSyncedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
      ops += 1;
      await commitIfFull();
    }
  }

  if (ops > 0) {
    await batch.commit();
  }

  // Publish available text channels & roles so Admin Dashboard has instant autocomplete suggestions
  const availableChannels = guild.channels.cache
    .filter((ch) => ch.isTextBased())
    .map((ch) => ({ id: ch.id, name: ch.name }))
    .slice(0, 40);

  const availableRoles = guild.roles.cache
    .filter((r) => r.name !== '@everyone' && !r.managed)
    .map((r) => ({ id: r.id, name: r.name }))
    .slice(0, 40);

  await updateBotConfig({
    activeGuildId: guild.id,
    activeGuildName: guild.name,
    availableChannels,
    availableRoles,
  });

  return {
    syncedMembers,
    syncedGods,
    channelsCount: availableChannels.length,
    rolesCount: availableRoles.length,
    guildName: guild.name,
  };
}

export function registerProfileSyncListeners(client) {
  client.on('guildMemberAdd', async (member) => {
    try {
      const cfg = getBotConfig();
      if (!cfg.connected || !cfg.autoSyncAvatars) return;
      await syncSingleMemberProfile(member);
    } catch (err) {
      console.error('[ProfileSync] guildMemberAdd error:', err.message);
    }
  });

  client.on('guildMemberUpdate', async (_oldMember, newMember) => {
    try {
      const cfg = getBotConfig();
      if (!cfg.connected || !cfg.autoSyncAvatars) return;
      await syncSingleMemberProfile(newMember);
    } catch (err) {
      console.error('[ProfileSync] guildMemberUpdate error:', err.message);
    }
  });

  client.on('userUpdate', async (_oldUser, newUser) => {
    try {
      const cfg = getBotConfig();
      if (!cfg.connected || !cfg.autoSyncAvatars) return;
      const guild = getActiveGuild(client);
      if (!guild) return;
      const member = await guild.members.fetch(newUser.id).catch(() => null);
      if (member) await syncSingleMemberProfile(member);
    } catch (err) {
      console.error('[ProfileSync] userUpdate error:', err.message);
    }
  });

  const interval = setInterval(() => {
    const cfg = getBotConfig();
    if (!cfg.connected || !cfg.autoSyncAvatars) return;
    syncGuildProfiles(client).catch((err) =>
      console.error('[ProfileSync] periodic sync error:', err.message)
    );
  }, 600_000);

  return () => clearInterval(interval);
}
