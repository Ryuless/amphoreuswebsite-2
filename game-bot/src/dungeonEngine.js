import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import { getMonsterById, MONSTERS } from './worldData.js';
import { RPG_COLORS, createRpgEmbed } from './ui/rpgEmbeds.js';
import { addItemsToInventory, grantUnifiedRewards } from './userBridge.js';

const FLOOR_BOSS_NAMES = [
  'Ironbound Vanguard Minotaur',
  'Crimson Obsidian Wyvern General',
  'Abyssal Sunken Archon',
  'Tartarus Void Executioner Lord',
  'Celestial Chronos Seraph',
];

const NON_BOSS_POOL = Object.keys(MONSTERS);

export function buildDungeonMonster(floor = 1) {
  const f = Math.max(1, Math.floor(Number(floor) || 1));
  const isBoss = f % 5 === 0;
  const baseIdx = Math.min(NON_BOSS_POOL.length - 1, Math.floor((f - 1) / 2.2));
  const template = getMonsterById(NON_BOSS_POOL[baseIdx]);

  const scale = 1 + (f - 1) * 0.24 + (isBoss ? 0.65 : 0);
  const bossTitle = FLOOR_BOSS_NAMES[Math.floor((f / 5 - 1) % FLOOR_BOSS_NAMES.length)];

  const drops = [
    ...(template.drops || []),
    { itemId: 'forge_stone', chance: isBoss ? 0.95 : 0.35, qty: isBoss ? [2, 4] : [1, 1] },
  ];

  if (isBoss) {
    drops.push({ itemId: 'boss_core', chance: 0.9, qty: [1, 2] });
    drops.push({ itemId: f >= 15 ? 'astral_ticket' : 'std_ticket', chance: 0.85, qty: [1, 2] });
  } else if (f >= 6) {
    drops.push({ itemId: 'std_ticket', chance: 0.18, qty: [1, 1] });
  }

  return {
    isBoss,
    monster: {
      id: `tower_f${f}_${template.id}`,
      name: isBoss ? `[Floor ${f} Guardian] ${bossTitle}` : `[Floor ${f}] Empowered ${template.name}`,
      rarity: isBoss ? 'Boss' : template.rarity === 'Normal' ? 'Elite' : template.rarity,
      level: Math.max(template.level, f * 2),
      element: template.element,
      hp: Math.round(template.hp * scale),
      atk: Math.round(template.atk * (1 + (f - 1) * 0.16) * (isBoss ? 1.25 : 1)),
      matk: Math.round((template.matk || template.atk) * (1 + (f - 1) * 0.16) * (isBoss ? 1.25 : 1)),
      def: Math.round(template.def * (1 + (f - 1) * 0.14) * (isBoss ? 1.2 : 1)),
      spd: Math.round(template.spd * (1 + (f - 1) * 0.08)),
      xp: Math.round((template.xp + f * 18) * (isBoss ? 2.4 : 1.3)),
      coins: [
        Math.round((template.coins[0] + f * 16) * (isBoss ? 2.2 : 1.25)),
        Math.round((template.coins[1] + f * 26) * (isBoss ? 2.4 : 1.35)),
      ],
      drops,
      skills: template.skills || ['Tower Cleave', 'Abyssal Burst'],
    },
  };
}

export async function rollDungeonTreasureChest(uid, floor) {
  // Floors 3, 7, 13, 17... have a 45% chance to drop a hidden bonus chest on entry
  if (floor % 5 === 0 || Math.random() > 0.4) return null;
  const bonusCoins = 45 + floor * 15;
  const extraItems = floor >= 12 ? { std_ticket: 1, chrono_shard: 1 } : { hp_potion_m: 1, forge_stone: 1 };
  await Promise.all([
    grantUnifiedRewards(uid, { coins: bonusCoins, xp: 15 + floor * 3 }),
    addItemsToInventory(uid, extraItems),
  ]);
  const itemText = Object.entries(extraItems)
    .map(([id, n]) => `${n}x \`${id}\``)
    .join(', ');
  return `+${bonusCoins} Coins & ${itemText}`;
}

export function buildDungeonHubEmbed(player) {
  const cleared = Number(player.rpgDoc.dungeon?.maxFloorCleared || 0);
  const checkpoint = Number(player.rpgDoc.dungeon?.highestCheckpoint || 1);
  const nextFloor = cleared + 1;
  const preview = buildDungeonMonster(nextFloor);

  return createRpgEmbed({
    color: RPG_COLORS.OBSIDIAN,
    section: 'Tower of Amphoreus · Endless Dungeon',
    title: 'Menara Ujian Kerajaan Amphoreus',
    description:
      'Setiap lantai menghadirkan monster yang lebih buas. Setiap **kelipatan 5 (Floor 5, 10, 15...)** dijaga oleh **Floor Guardian Boss** yang menjatuhkan *Boss Core*, *Gacha Ticket*, & EXP masif!\n\n' +
      `◆ Rekor Lantai Tertinggi: **Floor ${cleared}**\n` +
      `◆ Checkpoint Tersimpan: **Floor ${checkpoint}**\n` +
      `◆ Stamina Tersedia: **${player.rpgDoc.stamina}/${player.stats.combat.maxStamina}**`,
    fields: [
      {
        name: `Target Lantai Berikutnya (Floor ${nextFloor}${preview.isBoss ? ' · GUARDIAN BOSS' : ''})`,
        value:
          `▸ Penjaga: **${preview.monster.name}** (${preview.monster.element})\n` +
          `▸ HP: **${preview.monster.hp.toLocaleString('en-US')}** · ATK: **${preview.monster.atk}** · Biaya: **${preview.isBoss ? 12 : 8} Stamina**`,
        inline: false,
      },
    ],
    footerText: 'Gunakan tombol di bawah untuk memanjat lantai berikutnya atau mengulang checkpoint.',
  });
}

export function buildDungeonHubComponents(player) {
  const cleared = Number(player.rpgDoc.dungeon?.maxFloorCleared || 0);
  const checkpoint = Number(player.rpgDoc.dungeon?.highestCheckpoint || 1);
  const nextFloor = cleared + 1;

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`rpg_dng:climb:${nextFloor}`)
      .setLabel(`Tantang Floor ${nextFloor}`)
      .setStyle(ButtonStyle.Danger)
  );

  if (checkpoint > 1) {
    row.addComponents(
      new ButtonBuilder()
        .setCustomId(`rpg_dng:climb:${checkpoint}`)
        .setLabel(`Farm Checkpoint F${checkpoint}`)
        .setStyle(ButtonStyle.Primary)
    );
  }

  row.addComponents(
    new ButtonBuilder()
      .setCustomId('rpg_dng:shrine')
      .setLabel('Pulih di Sanctuary')
      .setStyle(ButtonStyle.Secondary)
  );

  return [row];
}
