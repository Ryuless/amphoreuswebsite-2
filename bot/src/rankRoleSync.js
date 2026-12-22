import { PermissionFlagsBits } from 'discord.js';
import { db } from './db.js';
import { getActiveGuild, getBotConfig, isGuildAuthorized } from './botConfigStore.js';
import { getGuildRankInfo } from './progressionNotifier.js';

export const GUILD_RANK_IDS = ['F', 'E', 'D', 'C', 'B', 'A', 'S', 'SS', 'SSS'];

export function extractSnowflake(raw) {
  const match = String(raw || '').trim().match(/\d{17,22}/);
  return match ? match[0] : '';
}

export function normalizeGuildRankId(rankId = 'F') {
  const clean = String(rankId || 'F').trim().toUpperCase();
  return GUILD_RANK_IDS.includes(clean) ? clean : 'F';
}

export async function syncMemberRankRole(
  client,
  { discordId, member = null, guild = null, rankId = 'F', reason = 'Amphoreus Adventurer Rank Sync' } = {}
) {
  try {
    if (!client) return { ok: false, skippedReason: 'no_client' };
    const cfg = getBotConfig();
    if (!cfg.connected || cfg.rankRoleSyncEnabled === false) {
      return { ok: false, skippedReason: 'disabled_or_paused' };
    }

    const activeGuild = guild || getActiveGuild(client);
    if (!activeGuild || !isGuildAuthorized(activeGuild.id)) {
      return { ok: false, skippedReason: 'unauthorized_guild' };
    }

    const uid = extractSnowflake(discordId || member?.id);
    if (!uid) return { ok: false, skippedReason: 'invalid_user_id' };

    const cleanRank = normalizeGuildRankId(rankId);
    const rankRolesMap = cfg.rankRoles || {};
    const targetRoleId = extractSnowflake(rankRolesMap[cleanRank]);

    const configuredRoleIds = new Set();
    for (const rKey of GUILD_RANK_IDS) {
      const rId = extractSnowflake(rankRolesMap[rKey]);
      if (rId) configuredRoleIds.add(rId);
    }

    if (!targetRoleId && configuredRoleIds.size === 0) {
      return { ok: false, skippedReason: 'no_rank_roles_configured' };
    }

    const targetMember = member || (await activeGuild.members.fetch(uid).catch(() => null));
    if (!targetMember || targetMember.user?.bot) {
      return { ok: false, skippedReason: 'member_not_found_or_bot' };
    }

    const me = activeGuild.members.me || (await activeGuild.members.fetchMe().catch(() => null));
    if (!me || !me.permissions?.has(PermissionFlagsBits.ManageRoles)) {
      console.warn('[RankRoleSync] Bot missing ManageRoles permission in guild:', activeGuild.id);
      return { ok: false, skippedReason: 'missing_manage_roles' };
    }

    const botHighestPos = me.roles?.highest?.position ?? 0;
    const exclusive = cfg.rankRoleExclusive !== false;
    const removed = [];
    const added = [];

    if (exclusive && configuredRoleIds.size > 0) {
      const toRemove = [];
      for (const roleId of configuredRoleIds) {
        if (roleId === targetRoleId) continue;
        if (!targetMember.roles.cache.has(roleId)) continue;
        const roleObj =
          activeGuild.roles.cache.get(roleId) || (await activeGuild.roles.fetch(roleId).catch(() => null));
        if (!roleObj || roleObj.managed || roleObj.position >= botHighestPos) continue;
        toRemove.push(roleId);
      }
      if (toRemove.length > 0) {
        await targetMember.roles.remove(toRemove, reason).catch((err) => {
          console.warn(`[RankRoleSync] Failed removing old rank roles for ${uid}:`, err.message);
        });
        removed.push(...toRemove);
      }
    }

    if (targetRoleId && !targetMember.roles.cache.has(targetRoleId)) {
      const targetRoleObj =
        activeGuild.roles.cache.get(targetRoleId) ||
        (await activeGuild.roles.fetch(targetRoleId).catch(() => null));
      if (!targetRoleObj) {
        console.warn(`[RankRoleSync] Target role ${targetRoleId} for Rank ${cleanRank} not found in guild.`);
        return { ok: false, removed, skippedReason: 'role_not_found' };
      }
      if (targetRoleObj.managed || targetRoleObj.position >= botHighestPos) {
        console.warn(
          `[RankRoleSync] Cannot grant "${targetRoleObj.name}" (${cleanRank}): role position (${targetRoleObj.position}) >= bot highest (${botHighestPos}).`
        );
        return { ok: false, removed, skippedReason: 'role_hierarchy' };
      }
      const rankMeta = getGuildRankInfo(cleanRank);
      await targetMember.roles.add(targetRoleId, `${reason} (${rankMeta.fullLabel})`).catch((err) => {
        console.warn(`[RankRoleSync] Failed adding rank role ${targetRoleId} to ${uid}:`, err.message);
      });
      added.push(targetRoleId);
    }

    return { ok: true, rankId: cleanRank, added, removed };
  } catch (err) {
    console.warn('[RankRoleSync] Unexpected error:', err.message);
    return { ok: false, skippedReason: err.message };
  }
}

export async function syncAllAdventurerRankRoles(client) {
  const cfg = getBotConfig();
  if (!cfg.connected || cfg.rankRoleSyncEnabled === false) {
    return { total: 0, updated: 0, skipped: 0, failed: 0, reason: 'disabled' };
  }
  const guild = getActiveGuild(client);
  if (!guild || !isGuildAuthorized(guild.id)) {
    return { total: 0, updated: 0, skipped: 0, failed: 0, reason: 'no_guild' };
  }

  const advSnap = await db.collection('adventurers').get().catch(() => null);
  if (!advSnap) return { total: 0, updated: 0, skipped: 0, failed: 1, reason: 'db_error' };

  let total = 0;
  let updated = 0;
  let skipped = 0;
  let failed = 0;

  for (const docSnap of advSnap.docs) {
    const data = docSnap.data();
    if (!data || data.isBot || !data.guildRace || !data.guildClass) continue;
    const uid = extractSnowflake(data.discordId || docSnap.id);
    if (!uid) continue;
    total += 1;

    const cachedMember = guild.members.cache.get(uid) || (await guild.members.fetch(uid).catch(() => null));
    if (!cachedMember || cachedMember.user?.bot) {
      skipped += 1;
      continue;
    }

    const res = await syncMemberRankRole(client, {
      discordId: uid,
      member: cachedMember,
      guild,
      rankId: data.guildRank || 'F',
      reason: 'Bulk Adventurer Rank Role Sync',
    });

    if (res.ok) {
      if ((res.added?.length || 0) > 0 || (res.removed?.length || 0) > 0) {
        updated += 1;
        await new Promise((r) => setTimeout(r, 140));
      } else {
        skipped += 1;
      }
    } else if (res.skippedReason === 'no_rank_roles_configured' || res.skippedReason === 'disabled_or_paused') {
      skipped += 1;
    } else {
      failed += 1;
    }
  }

  return { total, updated, skipped, failed };
}
