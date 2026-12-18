import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, GatewayIntentBits } from 'discord.js';
import { computeLevelFromXp, db, FieldValue, GOD_TIERS, resolveGodTierFromMember } from './firebase.js';
import {
  getActiveGuild,
  getBotConfig,
  getChannelId,
  getKnownBotIds,
  getPublicSiteUrl,
  isChannelAllowedForActivity,
  isGuildAuthorized,
  isPublicDiscordUrl,
  updateBotConfig,
} from './botConfigStore.js';
import { syncGuildProfiles, syncMemberByDiscordId } from './profileSync.js';
import {
  flushActivityStats,
  getRecentlyActiveMemberIds,
  syncLiveVoiceSnapshot,
  trackLifecycleMetric,
} from './activityTracker.js';

const ONLINE_STATUSES = new Set(['online', 'idle', 'dnd']);
const knownBotIds = new Set();
let cachedGuildCounts = { guildId: '', fetchedAt: 0, memberCount: 0, approxPresenceCount: 0 };

const GOLD = 0xd9ae5f;
const LAUREL = 0x48c78e;
const TERRACOTTA = 0xe66e5e;
const SAPPHIRE = 0x6aa6e8;
const BOOST_PINK = 0xe384c8;

export function filterPublicUrl(rawUrl) {
  return isPublicDiscordUrl(rawUrl) ? String(rawUrl) : null;
}

export function applyEmbedSiteMeta(embed, footerText, { pagePath = '', withThumbnail = false } = {}) {
  const publicUrl = getPublicSiteUrl();
  if (publicUrl) {
    const logoUrl = `${publicUrl}/amphoreus-logo.png`;
    if (pagePath !== null) {
      const target = pagePath ? `${publicUrl}/#/${pagePath}` : publicUrl;
      embed.setURL(target);
    }
    if (withThumbnail) {
      embed.setThumbnail(logoUrl);
    }
    if (footerText) {
      embed.setFooter({ text: footerText, iconURL: logoUrl });
    }
  } else if (footerText) {
    embed.setFooter({ text: footerText });
  }
  return embed;
}

export function buildWebLinkRow(links) {
  const publicUrl = getPublicSiteUrl();
  if (!publicUrl) return null;
  const buttons = links.slice(0, 5).map(({ label, pagePath = '' }) => {
    const url = pagePath ? `${publicUrl}/#/${pagePath}` : publicUrl;
    return new ButtonBuilder().setLabel(label).setStyle(ButtonStyle.Link).setURL(url);
  });
  return buttons.length > 0 ? new ActionRowBuilder().addComponents(...buttons) : null;
}

function applyTemplate(template, vars) {
  let out = String(template || '');
  Object.entries(vars).forEach(([key, val]) => {
    out = out.replaceAll(`{${key}}`, String(val ?? ''));
  });
  return out;
}

export function buildEventEmbed(evt) {
  const embed = new EmbedBuilder()
    .setColor(evt.status === 'live' ? LAUREL : GOLD)
    .setTitle(evt.title)
    .setDescription(evt.description || 'Community event in Amphoreus Universe.')
    .addFields(
      { name: 'Game / Topic', value: evt.game || 'Community', inline: true },
      { name: 'Category', value: evt.category || 'Event', inline: true },
      { name: 'Channel', value: evt.channelName || '#events', inline: true },
      { name: 'Starts At', value: String(evt.startsAt || 'TBA'), inline: true },
      { name: 'Host', value: `${evt.hostName} (${evt.hostTier})`, inline: true },
      { name: 'RSVPs', value: `${(evt.attendees || []).length}/${evt.maxParticipants || 50}`, inline: true }
    )
    .setTimestamp();

  applyEmbedSiteMeta(embed, 'Amphoreus Universe | Synced with Website', { pagePath: 'event' });

  if (evt.reward) {
    embed.addFields({ name: 'Reward', value: evt.reward, inline: false });
  }
  const safeImageUrl = filterPublicUrl(evt.imageUrl);
  if (safeImageUrl) {
    embed.setImage(safeImageUrl);
  }
  return embed;
}

export function buildEventRsvpRow(eventId) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`evt_rsvp:${eventId}`)
      .setLabel('RSVP / Leave Event')
      .setStyle(ButtonStyle.Primary)
  );
}

export function buildAnnouncementEmbed(ann) {
  const embed = new EmbedBuilder()
    .setColor(ann.priority === 'pinned' ? TERRACOTTA : GOLD)
    .setTitle(`${ann.priority === 'pinned' ? '[PINNED] ' : ''}${ann.title}`)
    .setDescription(ann.body)
    .addFields(
      { name: 'Category', value: ann.category || 'Decree', inline: true },
      { name: 'Issued By', value: `${ann.authorName} (${ann.authorTier})`, inline: true }
    )
    .setTimestamp();

  return applyEmbedSiteMeta(embed, 'Amphoreus Council Dispatch', {
    pagePath: 'annocement',
    withThumbnail: true,
  });
}

export function buildAgendaEmbed(slot) {
  const embed = new EmbedBuilder()
    .setColor(LAUREL)
    .setTitle(`Agenda: ${slot.title}`)
    .setDescription(slot.description || 'Scheduled Amphoreus community session.')
    .addFields(
      { name: 'Schedule', value: `${slot.dayLabel} | ${slot.dateISO} (${slot.timeRange})`, inline: false },
      { name: 'Channel', value: slot.channelName || '#agora-voice', inline: true },
      { name: 'Host', value: `${slot.hostName} (${slot.hostTier})`, inline: true }
    )
    .setTimestamp();

  return applyEmbedSiteMeta(embed, 'Amphoreus Community Agenda', { pagePath: 'agenda' });
}

export function buildGalleryEmbed(plate) {
  const embed = new EmbedBuilder()
    .setColor(GOLD)
    .setTitle(`Galery Plate: ${plate.title}`)
    .setDescription(plate.caption || 'Submitted to the Painted Vault.')
    .addFields(
      { name: 'Category', value: plate.category || 'Fanart', inline: true },
      { name: 'Creator', value: `${plate.artistName} (${plate.artistTier})`, inline: true }
    )
    .setTimestamp();

  applyEmbedSiteMeta(embed, 'Amphoreus Painted Vault', { pagePath: 'galery' });

  const safeImageUrl = filterPublicUrl(plate.imageUrl);
  if (safeImageUrl) {
    embed.setImage(safeImageUrl);
  }
  return embed;
}

function buildWelcomeEmbed({ mention, username, avatar, serverName, memberCount, isBot, botMode, template }) {
  const accountType = isBot ? 'BOT ACCOUNT' : 'HUMAN CITIZEN';
  const desc = applyTemplate(template, {
    user: mention,
    username,
    server: serverName,
    memberCount,
    accountType,
  });

  const embed = new EmbedBuilder()
    .setColor(isBot ? SAPPHIRE : LAUREL)
    .setTitle(isBot ? `Automated Unit Joined: ${username}` : `Welcome to ${serverName}`)
    .setDescription(desc)
    .setTimestamp();

  const safeAvatar = filterPublicUrl(avatar);
  if (safeAvatar) {
    embed.setThumbnail(safeAvatar);
  }
  applyEmbedSiteMeta(embed, 'Amphoreus Arrival Gate', { pagePath: '' });

  if (botMode === 'detect_and_tag') {
    embed.addFields(
      { name: 'Account Detection', value: accountType, inline: true },
      { name: 'Server Population', value: String(memberCount), inline: true }
    );
  }
  return embed;
}

function buildGoodbyeEmbed({ username, avatar, serverName, memberCount, isBot, botMode, template }) {
  const accountType = isBot ? 'BOT ACCOUNT' : 'HUMAN CITIZEN';
  const desc = applyTemplate(template, {
    username,
    user: username,
    server: serverName,
    memberCount,
    accountType,
  });

  const embed = new EmbedBuilder()
    .setColor(TERRACOTTA)
    .setTitle(`Farewell from ${serverName}`)
    .setDescription(desc)
    .setTimestamp();

  const safeAvatar = filterPublicUrl(avatar);
  if (safeAvatar) {
    embed.setThumbnail(safeAvatar);
  }
  applyEmbedSiteMeta(embed, 'Amphoreus Departure Chronicle', { pagePath: null });

  if (botMode === 'detect_and_tag') {
    embed.addFields(
      { name: 'Account Detection', value: accountType, inline: true },
      { name: 'Remaining Members', value: String(memberCount), inline: true }
    );
  }
  return embed;
}

function buildBoostEmbed({ mention, username, avatar, serverName, boostCount, boostTier, roleOrder, bonusXp, tagGodStaff, template }) {
  const isGod = GOD_TIERS.includes(roleOrder);
  const roleLabel = tagGodStaff && isGod ? `GOD Staff (${roleOrder})` : 'Citizen Booster';
  const desc = applyTemplate(template, {
    user: mention,
    username,
    server: serverName,
    boostCount,
    boostTier,
    roleOrder: roleLabel,
  });

  const embed = new EmbedBuilder()
    .setColor(BOOST_PINK)
    .setTitle(tagGodStaff && isGod ? `GOD Staff Boost Highlight: ${username}` : `Server Boost Highlight: ${username}`)
    .setDescription(desc)
    .addFields(
      { name: 'Booster Standing', value: roleLabel, inline: true },
      { name: 'Server Boost Level', value: `Tier ${boostTier} (${boostCount} Boosts)`, inline: true }
    )
    .setTimestamp();

  const safeAvatar = filterPublicUrl(avatar);
  if (safeAvatar) {
    embed.setThumbnail(safeAvatar);
  }
  applyEmbedSiteMeta(embed, 'Amphoreus Boost Celebration', { pagePath: 'leaderboard' });

  if (bonusXp > 0) {
    embed.addFields({ name: 'Reward Granted', value: `+${bonusXp} Bonus XP`, inline: true });
  }
  return embed;
}

export async function publishBotLog(client, title, description) {
  try {
    const logChannelId = getChannelId('botLogs');
    if (!logChannelId) return;
    const ch = await client.channels.fetch(logChannelId).catch(() => null);
    if (!ch || !ch.isTextBased()) return;
    const embed = new EmbedBuilder()
      .setColor(GOLD)
      .setTitle(title)
      .setDescription(description)
      .setTimestamp();
    await ch.send({ embeds: [embed] });
  } catch {
    // Non-blocking audit log
  }
}

export async function publishStatusHeartbeat(client) {
  try {
    const cfg = getBotConfig();
    const guild = getActiveGuild(client);
    let memberCount = 0;
    let humanCount = 0;
    let botCount = 0;
    let memberSplitExact = false;
    let onlineCount = 0;
    let activeBotCount = null;
    let presenceIntentActive = false;
    let voiceActiveCount = 0;

    if (client.user?.id) {
      knownBotIds.add(client.user.id);
    }
    for (const botId of getKnownBotIds()) {
      knownBotIds.add(botId);
    }

    if (guild) {
      const now = Date.now();
      if (cachedGuildCounts.guildId !== guild.id || now - cachedGuildCounts.fetchedAt >= 30_000) {
        try {
          const restGuild = await client.rest.get(`/guilds/${guild.id}?with_counts=true`);
          cachedGuildCounts = {
            guildId: guild.id,
            fetchedAt: now,
            memberCount: Number(restGuild?.approximate_member_count) || guild.memberCount || 0,
            approxPresenceCount: Number(restGuild?.approximate_presence_count) || 0,
          };
        } catch {
          cachedGuildCounts = {
            guildId: guild.id,
            fetchedAt: cachedGuildCounts.guildId === guild.id ? cachedGuildCounts.fetchedAt : 0,
            memberCount: guild.memberCount || 0,
            approxPresenceCount: cachedGuildCounts.guildId === guild.id ? cachedGuildCounts.approxPresenceCount : 0,
          };
        }
      }

      memberCount = Number(guild.memberCount) || cachedGuildCounts.memberCount || 0;
      for (const [, m] of guild.members.cache) {
        if (m.user?.bot) knownBotIds.add(m.id);
      }
      for (const [uid, vs] of guild.voiceStates.cache) {
        if (vs.member?.user?.bot) knownBotIds.add(uid);
      }
      // Every integrated Discord bot owns a dedicated managed role carrying tags.botId
      for (const [, role] of guild.roles.cache) {
        if (role.managed && role.tags?.botId) {
          knownBotIds.add(role.tags.botId);
        }
      }

      const isFullCache = guild.members.cache.size >= Math.max(1, memberCount - 2);
      if (isFullCache) {
        botCount = guild.members.cache.filter((m) => Boolean(m.user?.bot)).size;
        humanCount = Math.max(0, memberCount - botCount);
        memberSplitExact = true;
      } else {
        botCount = Math.min(memberCount, Math.max(1, knownBotIds.size));
        humanCount = Math.max(0, memberCount - botCount);
        memberSplitExact = knownBotIds.size > 1;
      }

      const activeRecentIds = getRecentlyActiveMemberIds();
      const onlineUserIds = new Set();
      const onlineBotIds = new Set();
      const hasPresenceIntent = Boolean(
        client?.options?.intents?.has?.(GatewayIntentBits.GuildPresences)
      );
      const hasPresenceData =
        hasPresenceIntent &&
        (guild.members.cache.some((m) => Boolean(m.presence)) || guild.presences.cache.size > 0);
      presenceIntentActive = hasPresenceData;

      for (const [, m] of guild.members.cache) {
        const presenceStatus = m.presence?.status || guild.presences.cache.get(m.id)?.status;
        if (m.user?.bot || knownBotIds.has(m.id)) {
          if (hasPresenceData && ONLINE_STATUSES.has(presenceStatus)) {
            onlineBotIds.add(m.id);
          }
          continue;
        }
        const inVoice = Boolean(guild.voiceStates.cache.get(m.id)?.channelId);
        const hasOnlinePresence = ONLINE_STATUSES.has(presenceStatus);
        const recentlyActive = !hasPresenceData && activeRecentIds.has(m.id);

        if (hasOnlinePresence || inVoice || recentlyActive) {
          onlineUserIds.add(m.id);
        }
      }

      for (const [uid, vs] of guild.voiceStates.cache) {
        if (vs.channelId && !vs.member?.user?.bot && !knownBotIds.has(uid)) {
          onlineUserIds.add(uid);
        }
      }

      if (hasPresenceData) {
        onlineCount = onlineUserIds.size;
        activeBotCount = onlineBotIds.size;
      } else {
        for (const uid of activeRecentIds) {
          if (!knownBotIds.has(uid)) {
            onlineUserIds.add(uid);
          }
        }
        // Subtract discovered server bots from Discord's approximate presence total so bots never count as online users
        const estimatedOnlineBots = Math.min(cachedGuildCounts.approxPresenceCount, knownBotIds.size);
        const restNonBotOnline = Math.max(0, cachedGuildCounts.approxPresenceCount - estimatedOnlineBots);
        onlineCount = Math.max(restNonBotOnline, onlineUserIds.size);
      }

      voiceActiveCount = guild.voiceStates.cache.filter((vs) => {
        if (!vs.channelId || vs.member?.user?.bot || knownBotIds.has(vs.id)) return false;
        const vc = vs.channel || guild.channels.cache.get(vs.channelId);
        return isChannelAllowedForActivity(vc, 'voice');
      }).size;
    }

    await db
      .collection('system')
      .doc('botStatus')
      .set(
        {
          online: Boolean(cfg.connected),
          botTag: client.user?.tag || 'Amphoreus Oracle',
          guildId: guild?.id || cfg.activeGuildId || '',
          guildName: guild?.name || cfg.activeGuildName || 'Amphoreus Universe',
          memberCount,
          humanCount,
          botCount,
          activeBotCount,
          presenceIntentActive,
          memberSplitExact,
          onlineCount,
          godOnlineCount: FieldValue.delete(),
          voiceActiveCount,
          pingMs: Math.max(1, Math.round(client.ws.ping)),
          lastHeartbeat: new Date().toISOString(),
          version: '2.5.0',
          _serverSyncedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );

    if (guild && cfg.connected) {
      await syncLiveVoiceSnapshot(guild);
    }
  } catch (err) {
    console.error('[WebsiteBridge] Heartbeat error:', err.message);
  }
}

export function startWebsiteBridge(client) {
  publishStatusHeartbeat(client);
  const heartbeatInterval = setInterval(() => publishStatusHeartbeat(client), 15_000);

  // 1) Welcome Chat + Bot Detection + Auto-Role on Join
  const onMemberJoin = async (member) => {
    try {
      const cfg = getBotConfig();
      if (!cfg.connected || !isGuildAuthorized(member.guild.id)) return;

      const isBot = Boolean(member.user?.bot);
      if (isBot) knownBotIds.add(member.id);

      trackLifecycleMetric({
        field: 'joins',
        type: 'join',
        actor: member.displayName || member.user?.username || 'Newcomer',
        tier: isBot ? 'Bot' : 'Mortal',
        detail: `${isBot ? 'Bot integration' : 'Member baru'} bergabung ke server`,
        metric: '+Join',
      });

      // Auto-role for human newcomers (never auto-assign member role to bots)
      if (!isBot && cfg.autoRoleMemberId) {
        await member.roles.add(cfg.autoRoleMemberId).catch(() => {});
      }

      if (!cfg.welcomeMessageEnabled) return;
      const botMode = cfg.welcomeBotMode || 'detect_and_tag';
      if (botMode === 'ignore_bots' && isBot) return;

      const welcomeChannelId = getChannelId('welcome');
      if (!welcomeChannelId) return;
      const ch = await client.channels.fetch(welcomeChannelId).catch(() => null);
      if (!ch || !ch.isTextBased()) return;

      const embed = buildWelcomeEmbed({
        mention: `<@${member.id}>`,
        username: member.displayName || member.user.username,
        avatar: member.displayAvatarURL({ size: 256, extension: 'png' }),
        serverName: member.guild.name,
        memberCount: member.guild.memberCount,
        isBot,
        botMode,
        template:
          cfg.welcomeMessageTemplate ||
          'Welcome {user} to {server}! You are Citizen #{memberCount}. Account detected: {accountType}.',
      });

      await ch.send({ embeds: [embed] });
    } catch (err) {
      console.error('[WebsiteBridge] welcome error:', err.message);
    }
  };

  // 2) Goodbye Chat + Bot Detection on Leave
  const onMemberLeave = async (member) => {
    try {
      const cfg = getBotConfig();
      if (!cfg.connected || !cfg.goodbyeMessageEnabled || !isGuildAuthorized(member.guild.id)) return;

      const isBot = Boolean(member.user?.bot);
      if (isBot) knownBotIds.add(member.id);
      trackLifecycleMetric({
        field: 'leaves',
        type: 'leave',
        actor: member.displayName || member.user?.username || 'Member',
        tier: isBot ? 'Bot' : 'Mortal',
        detail: `${isBot ? 'Bot integration' : 'Member'} keluar dari server`,
        metric: '-Leave',
      });
      const botMode = cfg.goodbyeBotMode || 'ignore_bots';
      if (botMode === 'ignore_bots' && isBot) return;

      const goodbyeChannelId = getChannelId('goodbye');
      if (!goodbyeChannelId) return;
      const ch = await client.channels.fetch(goodbyeChannelId).catch(() => null);
      if (!ch || !ch.isTextBased()) return;

      const embed = buildGoodbyeEmbed({
        username: member.displayName || member.user?.username || 'Member',
        avatar: member.displayAvatarURL({ size: 256, extension: 'png' }),
        serverName: member.guild.name,
        memberCount: member.guild.memberCount,
        isBot,
        botMode,
        template:
          cfg.goodbyeMessageTemplate ||
          '{username} ({accountType}) has departed from {server}. Remaining citizens: {memberCount}.',
      });

      await ch.send({ embeds: [embed] });
    } catch (err) {
      console.error('[WebsiteBridge] goodbye error:', err.message);
    }
  };

  // 3) Server Boost Highlight Chat (Member & GOD Staff Boost Detection)
  const onMemberUpdate = async (oldMember, newMember) => {
    try {
      const startedBoosting = !oldMember.premiumSince && Boolean(newMember.premiumSince);
      if (!startedBoosting) return;

      const cfg = getBotConfig();
      if (!cfg.connected || !cfg.boostHighlightEnabled || !isGuildAuthorized(newMember.guild.id)) return;

      const roleOrder = resolveGodTierFromMember(newMember, cfg.roles);
      const bonusXp = Math.max(0, Number(cfg.boostBonusXp) || 0);
      trackLifecycleMetric({
        field: 'boosts',
        type: 'boost',
        actor: newMember.displayName || newMember.user?.username || 'Booster',
        tier: roleOrder,
        detail: `Server Boost Tier ${newMember.guild.premiumTier || 1}`,
        metric: bonusXp > 0 ? `+${bonusXp} XP` : 'Boost',
        xpGain: bonusXp,
      });

      if (bonusXp > 0) {
        const lbRef = db.collection('leaderboard').doc(newMember.id);
        await db.runTransaction(async (tx) => {
          const snap = await tx.get(lbRef);
          const cur = snap.exists ? snap.data() : {};
          const curChat = cur.chatXp ?? Math.round((cur.xp || 0) * 0.56);
          const curVoice = cur.voiceXp ?? Math.max(0, (cur.xp || 0) - curChat);
          const nextChat = curChat + Math.round(bonusXp / 2);
          const nextVoice = curVoice + (bonusXp - Math.round(bonusXp / 2));
          const nextXp = nextChat + nextVoice;
          tx.set(
            lbRef,
            {
              discordId: newMember.id,
              username: newMember.user.username,
              displayName: newMember.displayName || newMember.user.username,
              avatar: newMember.displayAvatarURL({ size: 256, extension: 'png' }),
              tier: roleOrder,
              chatXp: nextChat,
              voiceXp: nextVoice,
              xp: nextXp,
              level: computeLevelFromXp(nextXp),
              updatedAt: new Date().toISOString(),
              _serverSyncedAt: FieldValue.serverTimestamp(),
            },
            { merge: true }
          );
        });
      }

      const boostChannelId = getChannelId('boostHighlight');
      if (!boostChannelId) return;
      const ch = await client.channels.fetch(boostChannelId).catch(() => null);
      if (!ch || !ch.isTextBased()) return;

      const embed = buildBoostEmbed({
        mention: `<@${newMember.id}>`,
        username: newMember.displayName || newMember.user.username,
        avatar: newMember.displayAvatarURL({ size: 256, extension: 'png' }),
        serverName: newMember.guild.name,
        boostCount: newMember.guild.premiumSubscriptionCount || 1,
        boostTier: newMember.guild.premiumTier || 1,
        roleOrder,
        bonusXp,
        tagGodStaff: Boolean(cfg.boostTagGodStaff),
        template:
          cfg.boostMessageTemplate ||
          '{user} ({roleOrder}) just boosted {server}! Server Boost Level {boostTier} ({boostCount} total boosts).',
      });

      await ch.send({ embeds: [embed] });
    } catch (err) {
      console.error('[WebsiteBridge] boostHighlight error:', err.message);
    }
  };

  client.on('guildMemberAdd', onMemberJoin);
  client.on('guildMemberRemove', onMemberLeave);
  client.on('guildMemberUpdate', onMemberUpdate);

  let presenceDebounce = null;
  const onPresenceRefresh = () => {
    if (presenceDebounce) return;
    presenceDebounce = setTimeout(() => {
      presenceDebounce = null;
      publishStatusHeartbeat(client);
    }, 2500);
  };
  client.on('presenceUpdate', onPresenceRefresh);

  // 4) Listen to Website Admin Dashboard `botOutbox` for dispatches, remote control & test embeds
  const unsubOutbox = db
    .collection('botOutbox')
    .where('status', '==', 'pending')
    .onSnapshot(
      async (snapshot) => {
        for (const change of snapshot.docChanges()) {
          if (change.type !== 'added') continue;
          const docData = change.doc.data();
          const { type, payload } = docData;
          const cfg = getBotConfig();

          try {
            if (type === 'SYNC_MEMBER_PROFILE') {
              await syncMemberByDiscordId(client, payload?.discordId);
              await publishStatusHeartbeat(client);
              await change.doc.ref.update({ status: 'dispatched', dispatchedAt: new Date().toISOString() });
              continue;
            }

            if (type === 'SYNC_GUILD') {
              const res = await syncGuildProfiles(client);
              await publishStatusHeartbeat(client);
              await publishBotLog(
                client,
                'Website Admin Synced Guild',
                `Triggered by **${payload?.requestedBy || 'Admin'}**. Synced ${res.syncedMembers} members & ${res.syncedGods} GODs.`
              );
              await change.doc.ref.update({ status: 'dispatched', dispatchedAt: new Date().toISOString() });
              continue;
            }

            if (type === 'CONNECT_GUILD') {
              const res = await syncGuildProfiles(client);
              await updateBotConfig({ connected: true });
              await publishStatusHeartbeat(client);
              await publishBotLog(
                client,
                'Bot Connected from Admin Dashboard',
                `Triggered by **${payload?.requestedBy || 'Admin'}**. Synced ${res.syncedMembers} members.`
              );
              await change.doc.ref.update({ status: 'dispatched', dispatchedAt: new Date().toISOString() });
              continue;
            }

            if (type === 'DISCONNECT_GUILD') {
              await updateBotConfig({ connected: false });
              await publishStatusHeartbeat(client);
              await publishBotLog(
                client,
                'Bot Disconnected from Admin Dashboard',
                `Triggered by **${payload?.requestedBy || 'Admin'}**.`
              );
              await change.doc.ref.update({ status: 'dispatched', dispatchedAt: new Date().toISOString() });
              continue;
            }

            if (type === 'TEST_WELCOME' || type === 'TEST_GOODBYE' || type === 'TEST_BOOST') {
              const guild = getActiveGuild(client);
              const targetId =
                payload?.channelId ||
                (type === 'TEST_WELCOME'
                  ? getChannelId('welcome')
                  : type === 'TEST_GOODBYE'
                    ? getChannelId('goodbye')
                    : getChannelId('boostHighlight'));

              if (targetId) {
                const ch = await client.channels.fetch(targetId).catch(() => null);
                if (ch && ch.isTextBased()) {
                  const avatar = client.user?.displayAvatarURL({ size: 256, extension: 'png' });
                  const embed =
                    type === 'TEST_WELCOME'
                      ? buildWelcomeEmbed({
                          mention: `**${payload?.requestedBy || 'Citizen'}**`,
                          username: payload?.requestedBy || 'Citizen',
                          avatar,
                          serverName: guild?.name || cfg.activeGuildName,
                          memberCount: guild?.memberCount || 1842,
                          isBot: false,
                          botMode: cfg.welcomeBotMode || 'detect_and_tag',
                          template: cfg.welcomeMessageTemplate,
                        })
                      : type === 'TEST_GOODBYE'
                        ? buildGoodbyeEmbed({
                            username: payload?.requestedBy || 'Citizen',
                            avatar,
                            serverName: guild?.name || cfg.activeGuildName,
                            memberCount: guild?.memberCount || 1841,
                            isBot: false,
                            botMode: cfg.goodbyeBotMode || 'ignore_bots',
                            template: cfg.goodbyeMessageTemplate,
                          })
                        : buildBoostEmbed({
                            mention: `**${payload?.requestedBy || 'GOD Booster'}**`,
                            username: payload?.requestedBy || 'GOD Booster',
                            avatar,
                            serverName: guild?.name || cfg.activeGuildName,
                            boostCount: guild?.premiumSubscriptionCount || 14,
                            boostTier: guild?.premiumTier || 3,
                            roleOrder: 'Primodial',
                            bonusXp: Number(cfg.boostBonusXp) || 500,
                            tagGodStaff: Boolean(cfg.boostTagGodStaff),
                            template: cfg.boostMessageTemplate,
                          });
                  await ch.send({ embeds: [embed] });
                }
              }
              await change.doc.ref.update({ status: 'dispatched', dispatchedAt: new Date().toISOString() });
              continue;
            }

            if (!cfg.connected || !cfg.autoPostOutbox) {
              await change.doc.ref.update({ status: 'skipped_paused', dispatchedAt: new Date().toISOString() });
              continue;
            }

            let channelId = null;
            let messageOptions = null;

            if (type === 'ANNOUNCEMENT_CREATED') {
              channelId = getChannelId('announcements');
              messageOptions = { embeds: [buildAnnouncementEmbed(payload)] };
            } else if (type === 'EVENT_CREATED') {
              channelId = getChannelId('events');
              messageOptions = {
                embeds: [buildEventEmbed(payload)],
                components: [buildEventRsvpRow(payload.id)],
              };
            } else if (type === 'AGENDA_CREATED') {
              channelId = getChannelId('agenda');
              messageOptions = { embeds: [buildAgendaEmbed(payload)] };
            } else if (type === 'GALLERY_CREATED') {
              channelId = getChannelId('gallery');
              messageOptions = { embeds: [buildGalleryEmbed(payload)] };
            }

            if (channelId && messageOptions) {
              const ch = await client.channels.fetch(channelId).catch(() => null);
              if (ch && ch.isTextBased()) {
                await ch.send(messageOptions);
              }
            }

            await change.doc.ref.update({
              status: 'dispatched',
              dispatchedAt: new Date().toISOString(),
            });
          } catch (err) {
            console.error('[WebsiteBridge] Outbox dispatch error:', err.message);
            await change.doc.ref.update({
              status: 'failed',
              error: err.message,
            });
          }
        }
      },
      (err) => console.error('[WebsiteBridge] Outbox snapshot error:', err.message)
    );

  return () => {
    clearInterval(heartbeatInterval);
    if (presenceDebounce) clearTimeout(presenceDebounce);
    client.off('guildMemberAdd', onMemberJoin);
    client.off('guildMemberRemove', onMemberLeave);
    client.off('guildMemberUpdate', onMemberUpdate);
    client.off('presenceUpdate', onPresenceRefresh);
    unsubOutbox();
    flushActivityStats().catch(() => {});
  };
}
