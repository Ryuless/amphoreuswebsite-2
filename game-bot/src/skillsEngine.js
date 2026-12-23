import { getDatabase } from './db.js';
import { SKILLS_CATALOG, getSkillMeta } from './rpgCatalog.js';
import { RPG_COLORS, createRpgEmbed } from './ui/rpgEmbeds.js';

export function getAvailableSkillsForPlayer(player) {
  const cls = player.stats.identity.cls;
  const align = player.stats.identity.alignment.kind;
  return Object.values(SKILLS_CATALOG).filter((sk) => {
    if (sk.classReq !== cls && sk.classReq !== 'Any') return false;
    if (sk.alignReq && sk.alignReq !== align) return false;
    return true;
  });
}

export async function learnOrUpgradeSkill(player, skillId) {
  const sk = getSkillMeta(skillId);
  if (!sk) return { ok: false, error: `Skill \`${skillId}\` tidak ditemukan.` };

  const cls = player.stats.identity.cls;
  const align = player.stats.identity.alignment.kind;
  if (sk.classReq !== cls && sk.classReq !== 'Any') {
    return {
      ok: false,
      error: `Skill **${sk.name}** khusus untuk Class **${sk.classReq}** (Class Anda: **${cls}**).`,
    };
  }
  if (sk.alignReq && sk.alignReq !== align) {
    return {
      ok: false,
      error: `Skill **${sk.name}** membutuhkan Alignment Reputasi **${sk.alignReq === 'light' ? 'Trusted (+50 Rep)' : 'Shadow Suspect (-50 Rep)'}**.`,
    };
  }
  if (player.stats.identity.level < sk.unlockLevel) {
    return {
      ok: false,
      error: `Skill **${sk.name}** terbuka di **Level ${sk.unlockLevel}** (Level Anda sekarang: **Lv.${player.stats.identity.level}**).`,
    };
  }

  const curLv = Number(player.rpgDoc.skillLevels?.[sk.id] || 0);
  if (curLv >= 5) {
    return { ok: false, error: `**${sk.name}** sudah mencapai level maksimum (**Lv.5 Master**)!` };
  }

  const sp = Number(player.rpgDoc.skillPoints || 0);
  if (sp < 1) {
    return { ok: false, error: `Skill Points Anda habis (**0 SP**). Naikkan Level untuk mendapat +1 SP/level.` };
  }

  const nextLv = curLv + 1;
  const database = await getDatabase();
  const update = {
    $inc: { skillPoints: -1 },
    $set: {
      [`skillLevels.${sk.id}`]: nextLv,
      updatedAt: new Date().toISOString(),
    },
  };

  // Auto-equip newly unlocked skill if a slot is open
  if (curLv === 0) {
    if (sk.kind === 'active' && (player.rpgDoc.equippedActives?.length || 0) < 4) {
      update.$addToSet = { equippedActives: sk.id };
    } else if (sk.kind === 'passive' && (player.rpgDoc.equippedPassives?.length || 0) < 3) {
      update.$addToSet = { equippedPassives: sk.id };
    }
  }

  await database.collection('rpgPlayers').updateOne({ _id: player.uid }, update);
  return { ok: true, skill: sk, prevLv: curLv, nextLv, remainingSp: sp - 1 };
}

export async function toggleEquipSkill(player, skillId) {
  const sk = getSkillMeta(skillId);
  if (!sk) return { ok: false, error: `Skill \`${skillId}\` tidak ditemukan.` };

  const curLv = Number(player.rpgDoc.skillLevels?.[sk.id] || 0);
  if (curLv <= 0) {
    return { ok: false, error: `Anda belum mempelajari **${sk.name}**. Gunakan \`/skills action:upgrade\` dulu!` };
  }

  const field = sk.kind === 'active' ? 'equippedActives' : 'equippedPassives';
  const maxSlots = sk.kind === 'active' ? 4 : 3;
  const currentList = Array.isArray(player.rpgDoc[field]) ? [...player.rpgDoc[field]] : [];

  let actionTaken = 'equipped';
  if (currentList.includes(sk.id)) {
    if (sk.kind === 'active' && currentList.length <= 1) {
      return { ok: false, error: 'Minimal 1 Active Skill harus tetap terpasang.' };
    }
    const filtered = currentList.filter((s) => s !== sk.id);
    actionTaken = 'unequipped';
    const database = await getDatabase();
    await database.collection('rpgPlayers').updateOne(
      { _id: player.uid },
      { $set: { [field]: filtered, updatedAt: new Date().toISOString() } }
    );
    return { ok: true, skill: sk, actionTaken, slotList: filtered };
  }

  if (currentList.length >= maxSlots) {
    // Rotate oldest out so user can cleanly equip new unlocked skill in 1 click
    currentList.shift();
  }
  currentList.push(sk.id);

  const database = await getDatabase();
  await database.collection('rpgPlayers').updateOne(
    { _id: player.uid },
    { $set: { [field]: currentList, updatedAt: new Date().toISOString() } }
  );
  return { ok: true, skill: sk, actionTaken, slotList: currentList };
}

export function buildSkillsEmbed(player) {
  const list = getAvailableSkillsForPlayer(player);
  const levels = player.rpgDoc.skillLevels || {};
  const actEq = new Set(player.rpgDoc.equippedActives || []);
  const pasEq = new Set(player.rpgDoc.equippedPassives || []);

  const fmt = (sk) => {
    const lv = Number(levels[sk.id] || 0);
    const equipped = actEq.has(sk.id) || pasEq.has(sk.id);
    const lockNote = player.stats.identity.level < sk.unlockLevel ? ` [Terkunci Lv.${sk.unlockLevel}]` : '';
    const status = lv > 0 ? `Lv.${lv}/5${equipped ? ' [EQUIPPED]' : ''}` : `Belum dipelajari${lockNote}`;
    const metaInfo = sk.kind === 'active' ? `MP ${sk.mpCost} · CD ${sk.cooldown}t · ${sk.element}` : 'Pasif Permanen';
    return `◆ **${sk.name}** (\`${sk.id}\`) — **${status}**\n▸ ${metaInfo} · ${sk.description}`;
  };

  const activeLines = list.filter((s) => s.kind === 'active').map(fmt).join('\n\n');
  const passiveLines = list.filter((s) => s.kind === 'passive').map(fmt).join('\n\n');

  return createRpgEmbed({
    color: RPG_COLORS.COBALT,
    section: `Skill Tome · ${player.stats.identity.cls}`,
    title: `Katalog Skill Aktif & Pasif (${player.advDoc.displayName})`,
    description:
      `◆ Skill Points Tersedia: **${player.rpgDoc.skillPoints || 0} SP** · Alignment: **${player.stats.identity.alignment.label}**\n` +
      `◆ Slot Aktif: **${(player.rpgDoc.equippedActives || []).length}/4** · Slot Pasif: **${(player.rpgDoc.equippedPassives || []).length}/3**`,
    fields: [
      { name: 'Active Skills (Tempur)', value: activeLines || 'Tidak ada.', inline: false },
      { name: 'Passive Skills (Aura Permanen)', value: passiveLines || 'Tidak ada.', inline: false },
    ],
    footerText: 'Gunakan /skills upgrade atau /skills equip untuk mengatur build tempur Anda.',
  });
}
