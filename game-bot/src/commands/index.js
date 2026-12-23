import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  SlashCommandBuilder,
} from 'discord.js';
import {
  buildAuctionHouseEmbed,
  buyoutAuctionListing,
  cancelAuctionListing,
  createAuctionListing,
  listActiveAuctions,
  placeAuctionBid,
} from '../auctionEngine.js';
import {
  acceptPvpDuel,
  buildBattleComponents,
  buildBattleEmbed,
  createPvpChallenge,
  getPendingDuel,
  processBattleAction,
  rejectPvpDuel,
  startDungeonFloorBattle,
  startHuntBattle,
  startWorldBossBattle,
} from '../combatEngine.js';
import {
  buildDungeonHubComponents,
  buildDungeonHubEmbed,
  buildDungeonMonster,
  rollDungeonTreasureChest,
} from '../dungeonEngine.js';
import {
  allocateStatPoints,
  brewAlchemyRecipe,
  buyShopItem,
  craftForgeRecipe,
  enhanceEquipment,
  equipGearItem,
  gatherFromCurrentLocation,
  getDiscountedBuyPrice,
  getShopCatalog,
  restAtSanctuary,
  selectJob,
  sellAllMaterials,
  sellInventoryItem,
  travelToLocation,
  useInventoryItem,
  workCurrentJob,
} from '../economyEngine.js';
import { buildGachaResultEmbed, rollGachaPulls } from '../gachaEngine.js';
import { buildNpcEmbed, giftItemToNpc, NPCS } from '../npcData.js';
import { buildQuestBoardEmbed, claimRpgQuests } from '../questEngine.js';
import {
  BREW_RECIPES,
  CRAFT_RECIPES,
  GACHA_BANNERS,
  JOBS_CATALOG,
  SKILLS_CATALOG,
  getItemMeta,
} from '../rpgCatalog.js';
import { buildSkillsEmbed, getAvailableSkillsForPlayer, learnOrUpgradeSkill, toggleEquipSkill } from '../skillsEngine.js';
import { RPG_COLORS, buildBar, buildWebLinkRow, createRpgEmbed, formatDurationCompact, formatRarityTag } from '../ui/rpgEmbeds.js';
import { buildGuildGateReply, loadSyncedPlayer } from '../userBridge.js';
import { WORLD_MAPS, getCurrentRealmWeather, getMapById } from '../worldData.js';
import { buildWorldBossEmbed, getOrSpawnWorldBoss } from '../worldBossEngine.js';

function errEmbed(title, description) {
  return createRpgEmbed({
    color: RPG_COLORS.TERRACOTTA,
    section: 'Amphoreus Isekai · Notice',
    title,
    description,
    footerText: 'Amphoreus Isekai Chronicles',
  });
}

function okEmbed(title, description, color = RPG_COLORS.LAUREL) {
  return createRpgEmbed({
    color,
    section: 'Amphoreus Isekai Chronicles',
    title,
    description,
  });
}

const MAP_CHOICES = WORLD_MAPS.map((m) => ({ name: `${m.name} (Lv.${m.minLevel}+)`, value: m.id }));
const JOB_CHOICES = JOBS_CATALOG.map((j) => ({ name: `${j.name} (Lv.${j.minLevel}+)`, value: j.id }));
const NPC_CHOICES = Object.values(NPCS).map((n) => ({ name: `${n.name} · ${n.title}`, value: n.id }));

const COMMAND_BUILDERS = [
  new SlashCommandBuilder()
    .setName('rpg-help')
    .setDescription('Panduan lengkap MMO-RPG Fantasy Isekai Amphoreus & sistem terintegrasi.'),

  new SlashCommandBuilder()
    .setName('status')
    .setDescription('Lihat Character Sheet RPG lengkap (Coins & EXP terpadu) atau alokasi Stat Point.')
    .addStringOption((opt) =>
      opt
        .setName('action')
        .setDescription('Lihat profil atau alokasikan poin stat')
        .addChoices(
          { name: 'Lihat Character Sheet', value: 'view' },
          { name: 'Alokasi Stat Points', value: 'allocate' }
        )
    )
    .addStringOption((opt) =>
      opt
        .setName('stat')
        .setDescription('Stat yang ingin dinaikkan (saat allocate)')
        .addChoices(
          { name: 'STR (Physical ATK & Carry)', value: 'str' },
          { name: 'AGI (Speed, Crit & Evasion)', value: 'agi' },
          { name: 'INT (Magic ATK, MP & M.DEF)', value: 'int' },
          { name: 'VIT (Max HP & Physical DEF)', value: 'vit' },
          { name: 'LUK (Crit DMG & Drop Luck)', value: 'luk' }
        )
    )
    .addIntegerOption((opt) =>
      opt.setName('amount').setDescription('Jumlah Stat Point yang dialokasikan (1-100)').setMinValue(1).setMaxValue(100)
    ),

  new SlashCommandBuilder()
    .setName('map')
    .setDescription('Eksplorasi Peta Dunia Amphoreus, Cuaca Realm, Travel wilayah, atau Gather resource.')
    .addStringOption((opt) =>
      opt
        .setName('action')
        .setDescription('Aksi peta dunia')
        .addChoices(
          { name: 'Daftar Wilayah & Cuaca Saat Ini', value: 'list' },
          { name: 'Berpindah Lokasi (Travel)', value: 'travel' },
          { name: 'Panen Material & Herba (Gather)', value: 'gather' }
        )
    )
    .addStringOption((opt) =>
      opt.setName('location').setDescription('Wilayah tujuan travel').addChoices(...MAP_CHOICES)
    ),

  new SlashCommandBuilder()
    .setName('hunt')
    .setDescription('Berburu Monster Liar secara Turn-Based di lokasi Anda saat ini!'),

  new SlashCommandBuilder()
    .setName('dungeon')
    .setDescription('Masuki Tower of Amphoreus (Floor System + Floor Guardian Boss).')
    .addIntegerOption((opt) =>
      opt.setName('floor').setDescription('Tantang nomor lantai tertentu secara langsung').setMinValue(1).setMaxValue(500)
    ),

  new SlashCommandBuilder()
    .setName('worldboss')
    .setDescription('Lihat status & papan damage World Boss Global serta ikut menyerang!'),

  new SlashCommandBuilder()
    .setName('duel')
    .setDescription('Tantang Adventurer lain dalam pertempuran Turn-Based PvP Colosseum.')
    .addUserOption((opt) => opt.setName('target').setDescription('Lawan yang ditantang').setRequired(true))
    .addIntegerOption((opt) =>
      opt.setName('bet').setDescription('Taruhan Coins opsional (0 - 100.000)').setMinValue(0).setMaxValue(100000)
    ),

  new SlashCommandBuilder()
    .setName('skills')
    .setDescription('Kelola Active & Passive Skills khusus Class dan Alignment Anda.')
    .addStringOption((opt) =>
      opt
        .setName('action')
        .setDescription('Aksi terhadap skill')
        .addChoices(
          { name: 'Lihat Daftar Skill', value: 'view' },
          { name: 'Pelajari / Upgrade Skill (1 SP)', value: 'upgrade' },
          { name: 'Pasang / Lepas Slot Skill', value: 'equip' }
        )
    )
    .addStringOption((opt) =>
      opt.setName('skill_id').setDescription('ID skill yang dipilih (ketik untuk autocomplete)').setAutocomplete(true)
    ),

  new SlashCommandBuilder()
    .setName('inventory')
    .setDescription('Lihat isi tas, senjata & zirah terpasang, equip item, atau pakai consumable.')
    .addStringOption((opt) =>
      opt
        .setName('action')
        .setDescription('Aksi tas')
        .addChoices(
          { name: 'Lihat Tas & Gear Terpasang', value: 'view' },
          { name: 'Pasang Equipment (Equip)', value: 'equip' },
          { name: 'Gunakan Potion / Tome (Use)', value: 'use' }
        )
    )
    .addStringOption((opt) =>
      opt.setName('item_id').setDescription('ID item dari tas Anda (autocomplete)').setAutocomplete(true)
    ),

  new SlashCommandBuilder()
    .setName('shop')
    .setDescription('Kunjungi Guild Bazaar untuk membeli gear/potion atau menjual loot monster.')
    .addStringOption((opt) =>
      opt
        .setName('action')
        .setDescription('Aksi pasar')
        .addChoices(
          { name: 'Lihat Etalase Toko', value: 'browse' },
          { name: 'Beli Item (Coins)', value: 'buy' },
          { name: 'Jual Item dari Tas', value: 'sell' },
          { name: 'Jual Semua Material Drop', value: 'sell_materials' }
        )
    )
    .addStringOption((opt) =>
      opt
        .setName('category')
        .setDescription('Filter kategori saat browse')
        .addChoices(
          { name: 'Semua', value: 'all' },
          { name: 'Potion & Consumable', value: 'consumable' },
          { name: 'Tiket Gacha', value: 'ticket' },
          { name: 'Senjata (Weapon)', value: 'weapon' },
          { name: 'Zirah (Armor)', value: 'armor' },
          { name: 'Sepatu & Aksesoris', value: 'boots' },
          { name: 'Batu Tempa / Material', value: 'material' }
        )
    )
    .addStringOption((opt) =>
      opt.setName('item_id').setDescription('ID item yang dibeli/dijual (autocomplete)').setAutocomplete(true)
    )
    .addIntegerOption((opt) =>
      opt.setName('qty').setDescription('Jumlah item (1-99)').setMinValue(1).setMaxValue(99)
    ),

  new SlashCommandBuilder()
    .setName('forge')
    .setDescription('Royal Forge Master Brokk: Tempa Enhance (+1 s/d +15) atau Craft equipment langka.')
    .addStringOption((opt) =>
      opt
        .setName('action')
        .setDescription('Aksi pandai besi')
        .addChoices(
          { name: 'Lihat Resep Craft & Biaya Enhance', value: 'list' },
          { name: 'Enhance Gear (+1 s/d +15)', value: 'enhance' },
          { name: 'Craft Equipment dari Resep', value: 'craft' }
        )
    )
    .addStringOption((opt) =>
      opt.setName('target_id').setDescription('ID gear (enhance) atau ID resep (craft)').setAutocomplete(true)
    ),

  new SlashCommandBuilder()
    .setName('brew')
    .setDescription('Meja Alkimia Lady Seraphina: Meramu Potion kuat & Aether Bomb.')
    .addStringOption((opt) =>
      opt
        .setName('action')
        .setDescription('Aksi alkimia')
        .addChoices(
          { name: 'Lihat Daftar Resep Alkimia', value: 'list' },
          { name: 'Racik Ramuan (Brew)', value: 'brew' }
        )
    )
    .addStringOption((opt) =>
      opt.setName('recipe_id').setDescription('ID resep alkimia (autocomplete)').setAutocomplete(true)
    ),

  new SlashCommandBuilder()
    .setName('job')
    .setDescription('Sistem Profesi Adventurer untuk memperoleh Coins, EXP, dan Material kerja.')
    .addStringOption((opt) =>
      opt
        .setName('action')
        .setDescription('Aksi profesi')
        .addChoices(
          { name: 'Daftar Profesi & Status Shift', value: 'list' },
          { name: 'Bekerja Sekarang (Work Shift)', value: 'work' },
          { name: 'Ganti Profesi', value: 'select' }
        )
    )
    .addStringOption((opt) =>
      opt.setName('job_id').setDescription('Profesi tujuan').addChoices(...JOB_CHOICES)
    ),

  new SlashCommandBuilder()
    .setName('rpg-quest')
    .setDescription('Quest Harian, Mingguan & Bulanan Isekai RPG (Terpisah dari quest chat Bot Utama).')
    .addStringOption((opt) =>
      opt
        .setName('action')
        .setDescription('Lihat progress atau klaim hadiah quest')
        .addChoices(
          { name: 'Lihat Papan Quest RPG', value: 'view' },
          { name: 'Klaim Semua Quest Selesai', value: 'claim' }
        )
    )
    .addStringOption((opt) =>
      opt
        .setName('scope')
        .setDescription('Filter kategori quest')
        .addChoices(
          { name: 'Semua (Daily + Weekly + Monthly)', value: 'all' },
          { name: 'Daily RPG Quest', value: 'daily' },
          { name: 'Weekly RPG Contract', value: 'weekly' },
          { name: 'Monthly Realm Mandate', value: 'monthly' }
        )
    ),

  new SlashCommandBuilder()
    .setName('npc')
    .setDescription('Bicara atau berikan hadiah ke NPC Kerajaan Amphoreus untuk bonus Affinity permanen.')
    .addStringOption((opt) =>
      opt
        .setName('action')
        .setDescription('Interaksi NPC')
        .addChoices(
          { name: 'Bicara / Lihat Direktori NPC', value: 'talk' },
          { name: 'Kirim Hadiah (Gift)', value: 'gift' }
        )
    )
    .addStringOption((opt) =>
      opt.setName('npc').setDescription('Pilih tokoh NPC').addChoices(...NPC_CHOICES)
    )
    .addStringOption((opt) =>
      opt.setName('item_id').setDescription('ID item dari tas sebagai hadiah').setAutocomplete(true)
    ),

  new SlashCommandBuilder()
    .setName('gacha')
    .setDescription('Summon senjata & relik langka melalui Banner Astral (sistem Pity terjamin).')
    .addStringOption((opt) =>
      opt
        .setName('action')
        .setDescription('Lihat banner atau lakukan summon')
        .addChoices(
          { name: 'Lihat Banner & Pity', value: 'banners' },
          { name: 'Lakukan Gacha Summon', value: 'pull' }
        )
    )
    .addStringOption((opt) =>
      opt
        .setName('banner')
        .setDescription('Banner pilihan')
        .addChoices(
          { name: 'Vanguard Arsenal (Standard)', value: 'vanguard_arsenal' },
          { name: 'Astral Relic Celestial (Mythic Up)', value: 'astral_relic' }
        )
    )
    .addIntegerOption((opt) =>
      opt
        .setName('pulls')
        .setDescription('Jumlah tarikan (1x atau 10x)')
        .addChoices({ name: '1x Summon', value: 1 }, { name: '10x Multi-Summon', value: 10 })
    ),

  new SlashCommandBuilder()
    .setName('auction')
    .setDescription('Balai Lelang Pemain: Jual beli equipment & material dengan sistem Bid & Buyout.')
    .addStringOption((opt) =>
      opt
        .setName('action')
        .setDescription('Aksi Balai Lelang')
        .addChoices(
          { name: 'Lihat Daftar Lelang Aktif', value: 'browse' },
          { name: 'Pasang Barang Lelang (Sell)', value: 'sell' },
          { name: 'Tawar Lelang (Bid)', value: 'bid' },
          { name: 'Beli Langsung (Buyout)', value: 'buyout' },
          { name: 'Batalkan Lelang Tanpa Bidder', value: 'cancel' }
        )
    )
    .addStringOption((opt) =>
      opt
        .setName('query_or_id')
        .setDescription('Kata kunci search / Kode AUC-... / Item ID (jika sell)')
        .setAutocomplete(true)
    )
    .addIntegerOption((opt) =>
      opt.setName('price').setDescription('Nominal Bid atau Harga Awal lelang (minimal 20 Coins)').setMinValue(20)
    )
    .addIntegerOption((opt) =>
      opt.setName('buyout').setDescription('Harga Buyout instan opsional (saat sell)').setMinValue(30)
    )
    .addIntegerOption((opt) =>
      opt.setName('qty').setDescription('Jumlah barang dilelang (default 1)').setMinValue(1).setMaxValue(99)
    )
    .addIntegerOption((opt) =>
      opt.setName('hours').setDescription('Durasi lelang dalam jam (1-72, default 12)').setMinValue(1).setMaxValue(72)
    ),

  new SlashCommandBuilder()
    .setName('rest')
    .setDescription('Beristirahat di Guild Sanctuary Inn untuk memulihkan Full HP/MP dan +40 Stamina.'),
];

export function getGameCommandJson() {
  return COMMAND_BUILDERS.map((cmd) => cmd.toJSON());
}

function buildStatusEmbed(player) {
  const { advDoc, lbDoc, rpgDoc, stats } = player;
  const { identity, attrs, combat, economy } = stats;
  const map = getMapById(rpgDoc.locationId);
  const weather = getCurrentRealmWeather();

  const eq = rpgDoc.equipped || {};
  const enh = rpgDoc.gearEnhance || {};
  const fmtSlot = (slot) => {
    const id = eq[slot];
    if (!id) return '*Kosong*';
    const meta = getItemMeta(id);
    const eLv = Number(enh[id] || 0);
    return `**${meta?.name || id}**${eLv > 0 ? ` \`+${eLv}\`` : ''} ${formatRarityTag(meta?.rarity || 'Common')}`;
  };

  const statBonusLine =
    `▸ Ras **${identity.race}**: ${identity.raceMeta.rpgPerk}\n` +
    `▸ Class **${identity.cls}**: ${identity.classMeta.rpgPerk}\n` +
    `▸ Tier **${identity.tier}** & Rank **${identity.rank}**: +${Math.round((economy.xpBonusMult - 1) * 100)}% EXP · ${Math.round(economy.shopDiscount * 100)}% Diskon Toko`;

  return createRpgEmbed({
    color: RPG_COLORS.GOLD,
    section: `RPG Character Sheet · ${identity.rank}-Rank Adventurer`,
    title: `${advDoc.displayName || lbDoc.displayName || 'Citizen'} (Lv.${identity.level})`,
    thumbnailUrl: advDoc.avatar || lbDoc.avatar || null,
    description:
      `◆ Lokasi: **${map.name}** · Cuaca: **${weather.name}**\n` +
      `◆ Saldo & EXP Terpadu: **${(lbDoc.coins ?? 0).toLocaleString('en-US')} Coins** · **${(lbDoc.xp ?? 0).toLocaleString('en-US')} Total EXP** *(RPG: ${(lbDoc.gameXp ?? 0).toLocaleString('en-US')})*\n` +
      `◆ Reputasi & Alignment: **${identity.alignment.label}** (${lbDoc.reputation || 0} Rep)`,
    fields: [
      {
        name: 'Kondisi Vitalitas',
        value:
          `HP: **${rpgDoc.hp}/${combat.maxHp}** ${buildBar(rpgDoc.hp, combat.maxHp, 10)}\n` +
          `MP: **${rpgDoc.mp}/${combat.maxMp}** ${buildBar(rpgDoc.mp, combat.maxMp, 10)}\n` +
          `STA: **${rpgDoc.stamina}/${combat.maxStamina}** ${buildBar(rpgDoc.stamina, combat.maxStamina, 10)}`,
        inline: false,
      },
      {
        name: `Atribut Utama (${rpgDoc.statPoints || 0} Stat Pt · ${rpgDoc.skillPoints || 0} Skill Pt)`,
        value:
          `▸ STR: **${attrs.str}** · AGI: **${attrs.agi}** · INT: **${attrs.int}**\n` +
          `▸ VIT: **${attrs.vit}** · LUK: **${attrs.luk}** · Highest Floor: **F${rpgDoc.dungeon?.maxFloorCleared || 0}**`,
        inline: true,
      },
      {
        name: 'Statistik Tempur',
        value:
          `▸ ATK **${combat.atk}** · MATK **${combat.matk}** · SPD **${combat.spd}**\n` +
          `▸ DEF **${combat.def}** · M.DEF **${combat.mdef}** · CRIT **${combat.critRate}%** (${combat.critDmg}%)`,
        inline: true,
      },
      {
        name: 'Sinergi Ras, Class & Tier (Khusus Game RPG)',
        value: statBonusLine,
        inline: false,
      },
      {
        name: 'Equipment Terpasang',
        value:
          `▸ Weapon: ${fmtSlot('weapon')}\n` +
          `▸ Armor: ${fmtSlot('armor')}\n` +
          `▸ Boots: ${fmtSlot('boots')}\n` +
          `▸ Relic: ${fmtSlot('accessory')}`,
        inline: false,
      },
    ],
    footerText: 'Gunakan /status action:allocate untuk menaikkan STR/AGI/INT/VIT/LUK',
  });
}

function buildInventoryEmbed(player) {
  const { rpgDoc, lbDoc, advDoc } = player;
  const invEntries = Object.entries(rpgDoc.inventory || {})
    .filter(([, q]) => Number(q) > 0)
    .map(([id, q]) => ({ id, qty: Number(q), meta: getItemMeta(id) }))
    .filter((x) => x.meta);

  const grouped = {
    gear: [],
    consumable: [],
    material: [],
  };

  for (const entry of invEntries) {
    const tag = formatRarityTag(entry.meta.rarity);
    const enhLv = Number(rpgDoc.gearEnhance?.[entry.id] || 0);
    const enhSuffix = enhLv > 0 ? ` \`+${enhLv}\`` : '';
    const line = `▸ \`${entry.id}\` · **${entry.qty}x ${entry.meta.name}**${enhSuffix} ${tag}`;
    if (['weapon', 'armor', 'boots', 'accessory'].includes(entry.meta.type)) grouped.gear.push(line);
    else if (entry.meta.type === 'material') grouped.material.push(line);
    else grouped.consumable.push(line);
  }

  return createRpgEmbed({
    color: RPG_COLORS.BRONZE,
    section: 'Adventurer Satchel & Armory',
    title: `Inventori Milik ${advDoc.displayName || 'Citizen'}`,
    description: `◆ Saldo Terpadu: **${(lbDoc.coins ?? 0).toLocaleString('en-US')} Coins** · Total Jenis Item: **${invEntries.length}**`,
    fields: [
      {
        name: 'Senjata, Zirah & Relik',
        value: grouped.gear.slice(0, 12).join('\n') || 'Kosong.',
        inline: false,
      },
      {
        name: 'Potion, Makanan & Tiket Gacha',
        value: grouped.consumable.slice(0, 12).join('\n') || 'Kosong.',
        inline: false,
      },
      {
        name: 'Material Drop & Bijih Tempaan',
        value: grouped.material.slice(0, 14).join('\n') || 'Kosong.',
        inline: false,
      },
    ],
    footerText: 'Gunakan /inventory action:equip atau /inventory action:use · /shop sell_materials untuk jual material',
  });
}

export async function handleGameAutocomplete(interaction) {
  const { commandName, options } = interaction;
  const focused = options.getFocused(true);
  const query = String(focused.value || '').toLowerCase();
  const action = options.getString('action') || '';
  const player = await loadSyncedPlayer(interaction.user).catch(() => null);

  let choices = [];

  if (commandName === 'skills' && focused.name === 'skill_id') {
    const pool = player?.registered ? getAvailableSkillsForPlayer(player) : Object.values(SKILLS_CATALOG);
    choices = pool.map((s) => ({
      name: `${s.name} (${s.kind === 'active' ? `MP ${s.mpCost}` : 'Pasif'}, Lv.${s.unlockLevel})`,
      value: s.id,
    }));
  } else if (commandName === 'forge' && focused.name === 'target_id') {
    if (action === 'craft') {
      choices = CRAFT_RECIPES.map((r) => ({
        name: `Craft ${getItemMeta(r.outputId)?.name || r.outputId} (${r.coinsCost} Coins)`,
        value: r.id,
      }));
    } else {
      const invIds = Object.entries(player?.rpgDoc?.inventory || {})
        .filter(([, q]) => q > 0)
        .map(([id]) => getItemMeta(id))
        .filter((m) => m && ['weapon', 'armor', 'boots', 'accessory'].includes(m.type));
      choices = invIds.map((m) => ({
        name: `${m.name} (+${player?.rpgDoc?.gearEnhance?.[m.id] || 0})`,
        value: m.id,
      }));
    }
  } else if (commandName === 'brew' && focused.name === 'recipe_id') {
    choices = BREW_RECIPES.map((r) => ({
      name: `Brew ${r.outputQty}x ${getItemMeta(r.outputId)?.name || r.outputId} (${r.coinsCost} Coins)`,
      value: r.id,
    }));
  } else if (
    (commandName === 'inventory' && focused.name === 'item_id') ||
    (commandName === 'npc' && focused.name === 'item_id') ||
    (commandName === 'shop' && focused.name === 'item_id' && action === 'sell') ||
    (commandName === 'auction' && focused.name === 'query_or_id' && action === 'sell')
  ) {
    const entries = Object.entries(player?.rpgDoc?.inventory || {}).filter(([, q]) => Number(q) > 0);
    choices = entries
      .map(([id, q]) => {
        const meta = getItemMeta(id);
        return meta ? { name: `${meta.name} (Milik: ${q} · ${meta.rarity})`, value: id } : null;
      })
      .filter(Boolean);
  } else if (commandName === 'shop' && focused.name === 'item_id') {
    choices = getShopCatalog('all').map((m) => ({
      name: `${m.name} (${m.buyPrice} Coins · ${m.rarity})`,
      value: m.id,
    }));
  } else if (commandName === 'auction' && focused.name === 'query_or_id') {
    const active = await listActiveAuctions({ limit: 20 }).catch(() => []);
    choices = active.map((a) => ({
      name: `${a._id} · ${a.qty}x ${a.itemName} (Bid: ${a.currentBid} Coins)`,
      value: a._id,
    }));
  }

  const filtered = choices
    .filter((c) => c.name.toLowerCase().includes(query) || c.value.toLowerCase().includes(query))
    .slice(0, 25);
  await interaction.respond(filtered).catch(() => {});
}

async function handleButtonInteraction(interaction) {
  const parts = String(interaction.customId || '').split(':');
  const ns = parts[0];

  if (ns === 'rpg_btl') {
    const [, battleId, actionKey] = parts;
    const res = await processBattleAction(interaction, battleId, actionKey);
    if (!res.ok) {
      return interaction.reply({ content: res.error, ephemeral: true });
    }
    return interaction.update({
      embeds: [buildBattleEmbed(res.battle)],
      components: buildBattleComponents(res.battle),
    });
  }

  const player = await loadSyncedPlayer(interaction.user);
  if (!player.registered) {
    return interaction.reply(buildGuildGateReply());
  }

  if (ns === 'rpg_dng') {
    const sub = parts[1];
    if (sub === 'shrine') {
      const restRes = await restAtSanctuary(player);
      if (!restRes.ok) return interaction.reply({ embeds: [errEmbed('Gagal Pulih', restRes.error)], ephemeral: true });
      return interaction.reply({
        embeds: [okEmbed('Sanctuary Inn', `Pemulihan selesai (${restRes.fee === 0 ? 'Gratis pemula' : `-${restRes.fee} Coins`}). HP **${restRes.hp}**, MP **${restRes.mp}**, Stamina **${restRes.stamina}/${restRes.maxStamina}**.`)],
        ephemeral: true,
      });
    }
    if (sub === 'climb') {
      const targetFloor = Math.max(1, Number(parts[2] || 1));
      const maxAllowed = (player.rpgDoc.dungeon?.maxFloorCleared || 0) + 1;
      if (targetFloor > maxAllowed) {
        return interaction.reply({
          embeds: [errEmbed('Lantai Terkunci', `Anda harus menaklukkan **Floor ${maxAllowed}** terlebih dahulu!`)],
          ephemeral: true,
        });
      }
      const { isBoss, monster } = buildDungeonMonster(targetFloor);
      const chest = await rollDungeonTreasureChest(player.uid, targetFloor);
      const bRes = await startDungeonFloorBattle(player, { floor: targetFloor, monster, isBoss, chestReward: chest });
      if (!bRes.ok) {
        return interaction.reply({ embeds: [errEmbed('Tidak Bisa Masuk Dungeon', bRes.error)], ephemeral: true });
      }
      return interaction.reply({
        embeds: [buildBattleEmbed(bRes.battle)],
        components: buildBattleComponents(bRes.battle),
      });
    }
  }

  if (ns === 'rpg_wb' && parts[1] === 'challenge') {
    const boss = await getOrSpawnWorldBoss();
    const res = await startWorldBossBattle(player, boss);
    if (!res.ok) return interaction.reply({ embeds: [errEmbed('World Boss Raid', res.error)], ephemeral: true });
    return interaction.reply({
      embeds: [buildBattleEmbed(res.battle)],
      components: buildBattleComponents(res.battle),
    });
  }

  if (ns === 'rpg_duel') {
    const sub = parts[1];
    const duelId = parts[2];
    const duel = getPendingDuel(duelId);
    if (!duel) {
      return interaction.update({
        embeds: [errEmbed('Tantangan Kedaluwarsa', 'Undangan Duel ini sudah kedaluwarsa atau telah ditutup.')],
        components: [],
      });
    }
    if (interaction.user.id !== duel.targetId) {
      return interaction.reply({ content: 'Hanya petarung yang ditantang yang dapat merespons Duel ini.', ephemeral: true });
    }
    if (sub === 'decline') {
      rejectPvpDuel(duelId);
      return interaction.update({
        embeds: [errEmbed('Duel Ditolak', `<@${duel.targetId}> menolak tantangan Colosseum.`)],
        components: [],
      });
    }
    if (sub === 'accept') {
      const bRes = await acceptPvpDuel(duelId);
      if (!bRes.ok) {
        return interaction.update({ embeds: [errEmbed('Duel Gagal Dimulai', bRes.error)], components: [] });
      }
      return interaction.update({
        content: `<@${duel.challengerId}> vs <@${duel.targetId}> — Pertarungan Dimulai!`,
        embeds: [buildBattleEmbed(bRes.battle)],
        components: buildBattleComponents(bRes.battle),
      });
    }
  }

  if (ns === 'rpg_qst' && parts[1] === 'claim') {
    const res = await claimRpgQuests(player, 'all');
    if (res.claimedCount === 0) {
      return interaction.reply({ embeds: [errEmbed('Belum Ada Quest Selesai', 'Selesaikan target Quest terlebih dahulu sebelum mengklaim.')], ephemeral: true });
    }
    const itemsTxt = Object.entries(res.itemsAdded)
      .map(([id, n]) => `**${n}x ${getItemMeta(id)?.name || id}**`)
      .join(', ');
    return interaction.reply({
      embeds: [
        okEmbed(
          `Berhasil Klaim ${res.claimedCount} Quest RPG!`,
          `◆ Hadiah Terpadu Diterima:\n▸ **+${res.coinsAdded.toLocaleString('en-US')} Coins**\n▸ **+${res.xpAdded.toLocaleString('en-US')} EXP**${res.levelInfo?.leveledUp ? ` (**NAIK LEVEL Lv.${res.levelInfo.nextLevel}!**)` : ''}${itemsTxt ? `\n▸ Item: ${itemsTxt}` : ''}`
        ),
      ],
    });
  }

  if (ns === 'rpg_job' && parts[1] === 'work') {
    const res = await workCurrentJob(player);
    if (!res.ok) {
      const msg = res.cooldownMs
        ? `Profesi **${res.job.name}** masih cooldown **${formatDurationCompact(res.cooldownMs)}** lagi.`
        : res.error;
      return interaction.reply({ embeds: [errEmbed('Shift Kerja Belum Siap', msg)], ephemeral: true });
    }
    const dropTxt = Object.entries(res.drops)
      .map(([id, q]) => `**${q}x ${getItemMeta(id)?.name || id}**`)
      .join(', ');
    return interaction.reply({
      embeds: [
        okEmbed(
          `Shift Selesai: ${res.job.name} (Mastery ${res.masteryLevel})`,
          `◆ Penghasilan: **+${res.coinsAdded} Coins** · **+${res.xpAdded} EXP**\n◆ Material: ${dropTxt || 'Tidak ada'}\n▸ Sisa Stamina: **${res.staminaRemaining}**`
        ),
      ],
    });
  }

  return null;
}

export async function handleGameInteraction(interaction) {
  if (interaction.isAutocomplete()) {
    return handleGameAutocomplete(interaction);
  }
  if (interaction.isButton()) {
    return handleButtonInteraction(interaction);
  }
  if (!interaction.isChatInputCommand()) return null;

  const cmd = interaction.commandName;

  if (cmd === 'rpg-help') {
    const embed = createRpgEmbed({
      color: RPG_COLORS.GOLD,
      section: 'Panduan Resmi MMO-RPG Fantasy Isekai',
      title: 'Amphoreus Isekai Chronicles — Sistem & Fitur',
      description:
        'Bot game MMO-RPG ini berbagi **Saldo Coins, Total EXP, Level, Ras, Class, Tier & Guild Rank** secara realtime dengan Bot Utama & Website Amphoreus!\n' +
        'Namun **Bonus Stat Tempur (Ras/Class)** dan **Daily/Weekly/Monthly RPG Quest** di sini dirancang khusus terpisah untuk petualangan Isekai.',
      withLogoThumbnail: true,
      fields: [
        {
          name: 'Eksplorasi, Dunia & Pertempuran',
          value:
            '▸ `/map` — Peta 6 Wilayah + Cuaca Dinamis + Panen Resource (`gather`)\n' +
            '▸ `/hunt` — Berburu Monster Liar (Turn-Based Interaktif)\n' +
            '▸ `/dungeon` — Tower of Amphoreus (Floor 1..60+ & Guardian Boss)\n' +
            '▸ `/worldboss` — Serang World Boss Global bersama seluruh pemain\n' +
            '▸ `/duel` — Colosseum PvP Turn-Based antar warga (+Taruhan)\n' +
            '▸ `/rest` — Pulih HP/MP penuh & +40 Stamina di Guild Inn',
          inline: false,
        },
        {
          name: 'Karakter, Skill, Ekonomi & Craft',
          value:
            '▸ `/status` — Character Sheet + Alokasi Stat (`STR/AGI/INT/VIT/LUK`)\n' +
            '▸ `/skills` — Pelajari, Upgrade & Equip Active/Passive Skills\n' +
            '▸ `/inventory` — Kelola tas, Equip gear, pakai Potion/Tome\n' +
            '▸ `/shop` — Bazaar (diskon Tier & NPC) + Jual cepat material\n' +
            '▸ `/forge` & `/brew` — Enhance gear (+1..+15), Craft & Alkimia\n' +
            '▸ `/job` — 6 Profesi penambang/pengawal dengan Mastery\n' +
            '▸ `/gacha`, `/auction`, `/npc`, `/rpg-quest` — Summon Pity, Lelang Pemain, NPC Affinity & Quest',
          inline: false,
        },
      ],
    });
    const links = buildWebLinkRow([{ label: 'Buka Portal Website', pagePath: 'leaderboard' }]);
    return interaction.reply({ embeds: [embed], ...(links ? { components: [links] } : {}) });
  }

  const player = await loadSyncedPlayer(interaction.user);
  if (!player.registered) {
    return interaction.reply(buildGuildGateReply());
  }

  if (cmd === 'status') {
    const action = interaction.options.getString('action') || 'view';
    if (action === 'allocate') {
      const stat = interaction.options.getString('stat');
      const amount = interaction.options.getInteger('amount') || 1;
      if (!stat) {
        return interaction.reply({ embeds: [errEmbed('Pilih Stat', 'Sertakan opsi `stat` (STR/AGI/INT/VIT/LUK) saat memilih `allocate`.')], ephemeral: true });
      }
      const res = await allocateStatPoints(player, stat, amount);
      if (!res.ok) return interaction.reply({ embeds: [errEmbed('Alokasi Gagal', res.error)], ephemeral: true });
      const refreshed = await loadSyncedPlayer(interaction.user);
      return interaction.reply({
        content: `Berhasil menaikkan **+${res.spent} ${res.statKey}** (Sisa Stat Points: **${res.remaining}**).`,
        embeds: [buildStatusEmbed(refreshed)],
      });
    }
    return interaction.reply({ embeds: [buildStatusEmbed(player)] });
  }

  if (cmd === 'map') {
    const action = interaction.options.getString('action') || 'list';
    if (action === 'travel') {
      const loc = interaction.options.getString('location');
      if (!loc) return interaction.reply({ embeds: [errEmbed('Pilih Wilayah', 'Sertakan opsi `location` saat memilih travel.')], ephemeral: true });
      const res = await travelToLocation(player, loc);
      if (!res.ok) return interaction.reply({ embeds: [errEmbed('Travel Ditolak', res.error)], ephemeral: true });
      return interaction.reply({
        embeds: [
          okEmbed(
            `Tiba di ${res.map.name}`,
            `${res.map.description}\n\n◆ Elemen: **${res.map.element}** · ${res.map.safeZone ? 'Zona Aman Kerajaan' : `Biaya Berburu: **${res.map.staminaCost} Stamina**`}`
          ),
        ],
      });
    }
    if (action === 'gather') {
      const res = await gatherFromCurrentLocation(player);
      if (!res.ok) return interaction.reply({ embeds: [errEmbed('Gather Gagal', res.error)], ephemeral: true });
      return interaction.reply({
        embeds: [
          okEmbed(
            `Ekspedisi Panen di ${res.map.name}`,
            `◆ Hasil: ${res.dropText}\n◆ Bonus: **+${res.coinsAdded} Coins** · **+${res.xpAdded} EXP**\n▸ Sisa Stamina: **${res.remainingStamina}**`
          ),
        ],
      });
    }

    const weather = getCurrentRealmWeather();
    const curMapId = player.rpgDoc.locationId;
    const fields = WORLD_MAPS.map((m) => ({
      name: `${m.id === curMapId ? '[POSISI ANDA] ' : ''}${m.name} (Min Lv.${m.minLevel})`,
      value:
        `▸ ${m.subtitle} · Elemen **${m.element}**\n` +
        `▸ ${m.safeZone ? 'Zona Aman (NPC, Inn, Forge, Auction)' : `Monster Lv.${m.minLevel}+ · Gather: \`${m.gatherNodes.join('`, `')}\``}`,
      inline: false,
    }));
    const embed = createRpgEmbed({
      color: RPG_COLORS.LAUREL,
      section: 'Peta Dunia Amphoreus & Cuaca Dinamis',
      title: `Cuaca Realm Saat Ini: ${weather.name}`,
      description: `${weather.effectText}\n\nGunakan \`/map action:travel\` untuk pindah wilayah atau \`/map action:gather\` untuk memanen material.`,
      fields,
    });
    return interaction.reply({ embeds: [embed] });
  }

  if (cmd === 'hunt') {
    const res = await startHuntBattle(player);
    if (!res.ok) {
      return interaction.reply({ embeds: [errEmbed('Gagal Memulai Perburuan', res.error)], ephemeral: true });
    }
    return interaction.reply({
      embeds: [buildBattleEmbed(res.battle)],
      components: buildBattleComponents(res.battle),
    });
  }

  if (cmd === 'dungeon') {
    const reqFloor = interaction.options.getInteger('floor');
    if (reqFloor) {
      const maxAllowed = (player.rpgDoc.dungeon?.maxFloorCleared || 0) + 1;
      if (reqFloor > maxAllowed) {
        return interaction.reply({
          embeds: [errEmbed('Lantai Terkunci', `Anda baru bisa menantang maksimal **Floor ${maxAllowed}**.`)],
          ephemeral: true,
        });
      }
      const { isBoss, monster } = buildDungeonMonster(reqFloor);
      const chest = await rollDungeonTreasureChest(player.uid, reqFloor);
      const res = await startDungeonFloorBattle(player, { floor: reqFloor, monster, isBoss, chestReward: chest });
      if (!res.ok) return interaction.reply({ embeds: [errEmbed('Dungeon Gagal', res.error)], ephemeral: true });
      return interaction.reply({
        embeds: [buildBattleEmbed(res.battle)],
        components: buildBattleComponents(res.battle),
      });
    }
    return interaction.reply({
      embeds: [buildDungeonHubEmbed(player)],
      components: buildDungeonHubComponents(player),
    });
  }

  if (cmd === 'worldboss') {
    const boss = await getOrSpawnWorldBoss();
    const row =
      boss.status === 'alive' && boss.hp > 0
        ? [
            new ActionRowBuilder().addComponents(
              new ButtonBuilder()
                .setCustomId('rpg_wb:challenge')
                .setLabel('Serang World Boss (14 Stamina)')
                .setStyle(ButtonStyle.Danger)
            ),
          ]
        : [];
    return interaction.reply({ embeds: [buildWorldBossEmbed(boss)], components: row });
  }

  if (cmd === 'duel') {
    const targetUser = interaction.options.getUser('target', true);
    const bet = interaction.options.getInteger('bet') || 0;
    if (targetUser.bot || targetUser.id === interaction.user.id) {
      return interaction.reply({ embeds: [errEmbed('Target Tidak Valid', 'Anda tidak bisa menantang diri sendiri atau Bot.')], ephemeral: true });
    }
    const targetPlayer = await loadSyncedPlayer(targetUser);
    if (!targetPlayer.registered) {
      return interaction.reply({ embeds: [errEmbed('Lawan Belum Terdaftar', `**${targetUser.username}** belum mendaftar Adventurer Guild.`)], ephemeral: true });
    }
    const res = createPvpChallenge(player, targetPlayer, bet);
    if (!res.ok) return interaction.reply({ embeds: [errEmbed('Duel Tidak Dapat Dibuat', res.error)], ephemeral: true });

    const embed = createRpgEmbed({
      color: RPG_COLORS.TERRACOTTA,
      section: 'Aurelia Grand Colosseum · PvP Challenge',
      title: `${player.advDoc.displayName} Menantang ${targetPlayer.advDoc.displayName}!`,
      description:
        `<@${targetPlayer.uid}>, apakah Anda siap bertarung Turn-Based?\n` +
        `◆ Taruhan: **${bet > 0 ? `${bet.toLocaleString('en-US')} Coins` : 'Pertarungan Kehormatan (Gratis)'}**\n` +
        `▸ Berlaku 3 menit sebelum kedaluwarsa.`,
    });
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`rpg_duel:accept:${res.challengeId}`).setLabel('Terima Duel').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(`rpg_duel:decline:${res.challengeId}`).setLabel('Tolak').setStyle(ButtonStyle.Secondary)
    );
    return interaction.reply({ content: `<@${targetPlayer.uid}>`, embeds: [embed], components: [row] });
  }

  if (cmd === 'skills') {
    const action = interaction.options.getString('action') || 'view';
    const skillId = interaction.options.getString('skill_id');
    if (action === 'upgrade') {
      if (!skillId) return interaction.reply({ embeds: [errEmbed('Pilih Skill', 'Sertakan `skill_id` untuk upgrade.')], ephemeral: true });
      const res = await learnOrUpgradeSkill(player, skillId);
      if (!res.ok) return interaction.reply({ embeds: [errEmbed('Upgrade Gagal', res.error)], ephemeral: true });
      return interaction.reply({
        embeds: [
          okEmbed(
            res.prevLv === 0 ? `Skill Baru Terbuka: ${res.skill.name}` : `Skill Naik Level: ${res.skill.name}`,
            `◆ Level Skill: **Lv.${res.nextLv}/5** · Sisa Skill Points: **${res.remainingSp} SP**\n▸ ${res.skill.description}`
          ),
        ],
      });
    }
    if (action === 'equip') {
      if (!skillId) return interaction.reply({ embeds: [errEmbed('Pilih Skill', 'Sertakan `skill_id` untuk dipasang/lepas.')], ephemeral: true });
      const res = await toggleEquipSkill(player, skillId);
      if (!res.ok) return interaction.reply({ embeds: [errEmbed('Equip Skill Gagal', res.error)], ephemeral: true });
      return interaction.reply({
        embeds: [
          okEmbed(
            res.actionTaken === 'equipped' ? `Skill Dipasang: ${res.skill.name}` : `Skill Dilepas: ${res.skill.name}`,
            `Slot aktif saat ini: ${res.slotList.map((id) => `\`${id}\``).join(', ')}`
          ),
        ],
      });
    }
    return interaction.reply({ embeds: [buildSkillsEmbed(player)] });
  }

  if (cmd === 'inventory') {
    const action = interaction.options.getString('action') || 'view';
    const itemId = interaction.options.getString('item_id');
    if (action === 'equip') {
      if (!itemId) return interaction.reply({ embeds: [errEmbed('Pilih Item', 'Sertakan `item_id` gear yang ingin dipasang.')], ephemeral: true });
      const res = await equipGearItem(player, itemId);
      if (!res.ok) return interaction.reply({ embeds: [errEmbed('Equip Gagal', res.error)], ephemeral: true });
      return interaction.reply({
        embeds: [okEmbed(`Equipment Terpasang (${res.slot.toUpperCase()})`, `Anda kini menggunakan **${res.item.name}** ${formatRarityTag(res.item.rarity)}.`)],
      });
    }
    if (action === 'use') {
      if (!itemId) return interaction.reply({ embeds: [errEmbed('Pilih Item', 'Sertakan `item_id` consumable yang ingin dipakai.')], ephemeral: true });
      const res = await useInventoryItem(player, itemId);
      if (!res.ok) return interaction.reply({ embeds: [errEmbed('Gagal Memakai Item', res.error)], ephemeral: true });
      return interaction.reply({ embeds: [okEmbed(`Item Digunakan: ${res.item.name}`, res.message)] });
    }
    return interaction.reply({ embeds: [buildInventoryEmbed(player)] });
  }

  if (cmd === 'shop') {
    const action = interaction.options.getString('action') || 'browse';
    const category = interaction.options.getString('category') || 'all';
    const itemId = interaction.options.getString('item_id');
    const qty = interaction.options.getInteger('qty') || 1;

    if (action === 'buy') {
      if (!itemId) return interaction.reply({ embeds: [errEmbed('Pilih Item', 'Sertakan `item_id` yang ingin dibeli.')], ephemeral: true });
      const res = await buyShopItem(player, itemId, qty);
      if (!res.ok) return interaction.reply({ embeds: [errEmbed('Pembelian Gagal', res.error)], ephemeral: true });
      return interaction.reply({
        embeds: [
          okEmbed(
            'Pembelian Bazaar Berhasil',
            `◆ Membeli **${res.qty}x ${res.item.name}** (@ ${res.unitPrice.toLocaleString('en-US')} Coins)\n◆ Total Bayar: **-${res.totalCost.toLocaleString('en-US')} Coins**\n▸ Sisa Saldo: **${res.remainingCoins.toLocaleString('en-US')} Coins**`
          ),
        ],
      });
    }
    if (action === 'sell') {
      if (!itemId) return interaction.reply({ embeds: [errEmbed('Pilih Item', 'Sertakan `item_id` dari tas yang ingin dijual.')], ephemeral: true });
      const res = await sellInventoryItem(player, itemId, qty);
      if (!res.ok) return interaction.reply({ embeds: [errEmbed('Penjualan Gagal', res.error)], ephemeral: true });
      return interaction.reply({
        embeds: [
          okEmbed(
            'Barang Terjual',
            `◆ Menjual **${res.qty}x ${res.item.name}** -> **+${res.coinsEarned.toLocaleString('en-US')} Coins**\n▸ Saldo Sekarang: **${res.nextCoins.toLocaleString('en-US')} Coins**`
          ),
        ],
      });
    }
    if (action === 'sell_materials') {
      const res = await sellAllMaterials(player);
      if (!res.ok) return interaction.reply({ embeds: [errEmbed('Tidak Ada Material Dijual', res.error)], ephemeral: true });
      return interaction.reply({
        embeds: [
          okEmbed(
            `Penjualan Massal (${res.totalItems} Unit Material)`,
            `${res.summaryLines.join('\n')}\n\n◆ Total Pendapatan: **+${res.coinsEarned.toLocaleString('en-US')} Coins** · Saldo: **${res.nextCoins.toLocaleString('en-US')} Coins**`
          ),
        ],
      });
    }

    const catalog = getShopCatalog(category).slice(0, 16);
    const lines = catalog.map((item) => {
      const discPrice = getDiscountedBuyPrice(item, player);
      const priceStr =
        discPrice < item.buyPrice
          ? `~~${item.buyPrice}~~ **${discPrice} Coins**`
          : `**${discPrice} Coins**`;
      return `◆ \`${item.id}\` · **${item.name}** ${formatRarityTag(item.rarity)} — ${priceStr}\n▸ ${item.description}`;
    });
    return interaction.reply({
      embeds: [
        createRpgEmbed({
          color: RPG_COLORS.GOLD,
          section: 'Aurelia Grand Bazaar',
          title: `Toko Resmi Guild (Saldo: ${(player.lbDoc.coins ?? 0).toLocaleString('en-US')} Coins)`,
          description: lines.join('\n\n') || 'Kategori ini sedang kosong.',
          footerText: 'Gunakan /shop action:buy item_id:<id> qty:<jumlah>',
        }),
      ],
    });
  }

  if (cmd === 'forge') {
    const action = interaction.options.getString('action') || 'list';
    const targetId = interaction.options.getString('target_id');
    if (action === 'enhance') {
      if (!targetId) return interaction.reply({ embeds: [errEmbed('Pilih Gear', 'Sertakan `target_id` equipment yang ingin ditempa.')], ephemeral: true });
      const res = await enhanceEquipment(player, targetId);
      if (!res.ok) return interaction.reply({ embeds: [errEmbed('Tempaan Ditolak', res.error)], ephemeral: true });
      return interaction.reply({
        embeds: [
          okEmbed(
            res.success ? `ENHANCE SUKSES! ${res.item.name} +${res.nextLevel}` : `Enhance Gagal (Gear Tetap +${res.prevLevel})`,
            res.success
              ? `◆ Status equipment meningkat +8% per level tempa! (Rate sukses tadi: ${res.chancePct}%)\n▸ Terpakai: ${res.stonesSpent} Whetstone & ${res.coinsSpent} Coins`
              : `◆ Besi belum menyatu sempurna (Rate: ${res.chancePct}%). Equipment tetap aman di **+${res.prevLevel}**.\n▸ Terpakai: ${res.stonesSpent} Whetstone & ${res.coinsSpent} Coins`,
            res.success ? RPG_COLORS.GOLD : RPG_COLORS.SLATE
          ),
        ],
      });
    }
    if (action === 'craft') {
      if (!targetId) return interaction.reply({ embeds: [errEmbed('Pilih Resep', 'Sertakan `target_id` resep craft.')], ephemeral: true });
      const res = await craftForgeRecipe(player, targetId);
      if (!res.ok) return interaction.reply({ embeds: [errEmbed('Craft Gagal', res.error)], ephemeral: true });
      return interaction.reply({
        embeds: [
          okEmbed(
            `Craft Berhasil: ${res.outputItem.name}`,
            `◆ Membuat **${res.producedQty}x ${res.outputItem.name}** ${formatRarityTag(res.outputItem.rarity)}\n▸ Biaya: **-${res.coinsSpent} Coins** · Bonus Craft: **+${res.xpEarned} EXP**`
          ),
        ],
      });
    }

    const recipeLines = CRAFT_RECIPES.map((r) => {
      const out = getItemMeta(r.outputId);
      const mats = r.ingredients.map((i) => `${i.qty}x ${getItemMeta(i.itemId)?.name || i.itemId}`).join(' + ');
      return `◆ \`${r.id}\` -> **${out?.name || r.outputId}** ${formatRarityTag(out?.rarity || 'Rare')}\n▸ Bahan: ${mats} · Biaya: **${r.coinsCost} Coins**`;
    });
    return interaction.reply({
      embeds: [
        createRpgEmbed({
          color: RPG_COLORS.BRONZE,
          section: "Brokk's Royal Forge",
          title: 'Resep Tempaan & Enhance Equipment (+1 s/d +15)',
          description:
            `Bonus Blacksmith/Dwarf aktif: **+${Math.round((player.stats.economy.forgeSuccessBonus || 0) * 100)}% Peluang Enhance**.\n\n` +
            recipeLines.join('\n\n'),
          footerText: 'Gunakan /forge action:enhance atau /forge action:craft',
        }),
      ],
    });
  }

  if (cmd === 'brew') {
    const action = interaction.options.getString('action') || 'list';
    const recipeId = interaction.options.getString('recipe_id');
    if (action === 'brew') {
      if (!recipeId) return interaction.reply({ embeds: [errEmbed('Pilih Resep', 'Sertakan `recipe_id` alkimia.')], ephemeral: true });
      const res = await brewAlchemyRecipe(player, recipeId);
      if (!res.ok) return interaction.reply({ embeds: [errEmbed('Alkimia Gagal', res.error)], ephemeral: true });
      return interaction.reply({
        embeds: [
          okEmbed(
            `Racikan Berhasil${res.doubled ? ' [BONUS 2X ALCHEMIST!]' : ''}`,
            `◆ Dihasilkan: **${res.producedQty}x ${res.outputItem.name}**\n▸ Biaya: **-${res.coinsSpent} Coins** · Bonus EXP: **+${res.xpEarned} EXP**`
          ),
        ],
      });
    }
    const brewLines = BREW_RECIPES.map((r) => {
      const out = getItemMeta(r.outputId);
      const mats = r.ingredients.map((i) => `${i.qty}x ${getItemMeta(i.itemId)?.name || i.itemId}`).join(' + ');
      return `◆ \`${r.id}\` -> **${r.outputQty}x ${out?.name || r.outputId}**\n▸ Bahan: ${mats} · Biaya: **${r.coinsCost} Coins**`;
    });
    return interaction.reply({
      embeds: [
        createRpgEmbed({
          color: RPG_COLORS.LAUREL,
          section: "Seraphina's Alchemy Lab",
          title: 'Daftar Resep Ramuan & Aether Bomb',
          description: `Peluang 2x Hasil Alkemis: **${Math.round((player.stats.economy.alchemyDoubleChance || 0.05) * 100)}%**\n\n${brewLines.join('\n\n')}`,
          footerText: 'Gunakan /brew action:brew recipe_id:<id>',
        }),
      ],
    });
  }

  if (cmd === 'job') {
    const action = interaction.options.getString('action') || 'list';
    const jobId = interaction.options.getString('job_id');
    if (action === 'select') {
      if (!jobId) return interaction.reply({ embeds: [errEmbed('Pilih Profesi', 'Sertakan opsi `job_id`.')], ephemeral: true });
      const res = await selectJob(player, jobId);
      if (!res.ok) return interaction.reply({ embeds: [errEmbed('Profesi Terkunci', res.error)], ephemeral: true });
      return interaction.reply({ embeds: [okEmbed('Profesi Diperbarui', `Profesi aktif Anda sekarang adalah **${res.job.name}**.`)] });
    }
    if (action === 'work') {
      const res = await workCurrentJob(player);
      if (!res.ok) {
        const msg = res.cooldownMs
          ? `Profesi **${res.job.name}** masih cooldown **${formatDurationCompact(res.cooldownMs)}** lagi.`
          : res.error;
        return interaction.reply({ embeds: [errEmbed('Shift Kerja Belum Siap', msg)], ephemeral: true });
      }
      const dropTxt = Object.entries(res.drops)
        .map(([id, q]) => `**${q}x ${getItemMeta(id)?.name || id}**`)
        .join(', ');
      return interaction.reply({
        embeds: [
          okEmbed(
            `Shift Selesai: ${res.job.name} (Mastery ${res.masteryLevel})`,
            `◆ Penghasilan: **+${res.coinsAdded} Coins** · **+${res.xpAdded} EXP**\n◆ Material: ${dropTxt || 'Tidak ada'}\n▸ Sisa Stamina: **${res.staminaRemaining}**`
          ),
        ],
      });
    }

    const curId = player.rpgDoc.job?.currentJobId || 'mineral_miner';
    const lastAt = Number(player.rpgDoc.job?.lastWorkAt || 0);
    const lines = JOBS_CATALOG.map((j) => {
      const mast = Number(player.rpgDoc.job?.mastery?.[j.id] || 0);
      const tag = j.id === curId ? '[AKTIF] ' : '';
      return `◆ ${tag}**${j.name}** (Min Lv.${j.minLevel} · Mastery ${mast})\n▸ Upah: **${j.baseCoins[0]}-${j.baseCoins[1]} Coins** · **+${j.baseXp} EXP** · ${j.staminaCost} STA · CD ${Math.round(j.cooldownMs / 60000)}m`;
    });
    const curJob = JOBS_CATALOG.find((j) => j.id === curId) || JOBS_CATALOG[0];
    const cdLeft = Math.max(0, lastAt + curJob.cooldownMs - Date.now());

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('rpg_job:work')
        .setLabel(cdLeft > 0 ? `Cooldown (${formatDurationCompact(cdLeft)})` : `Kerja Shift (${curJob.name})`)
        .setStyle(ButtonStyle.Success)
        .setDisabled(cdLeft > 0)
    );
    return interaction.reply({
      embeds: [
        createRpgEmbed({
          color: RPG_COLORS.GOLD,
          section: 'Guild Labor & Profession Registry',
          title: 'Daftar Profesi Resmi Amphoreus',
          description: lines.join('\n\n'),
        }),
      ],
      components: [row],
    });
  }

  if (cmd === 'rpg-quest') {
    const action = interaction.options.getString('action') || 'view';
    const scope = interaction.options.getString('scope') || 'all';
    if (action === 'claim') {
      const res = await claimRpgQuests(player, scope);
      if (res.claimedCount === 0) {
        return interaction.reply({ embeds: [errEmbed('Belum Ada Quest Siap Klaim', 'Progres quest Anda pada kategori ini belum mencapai target.')], ephemeral: true });
      }
      const itemsTxt = Object.entries(res.itemsAdded)
        .map(([id, n]) => `**${n}x ${getItemMeta(id)?.name || id}**`)
        .join(', ');
      return interaction.reply({
        embeds: [
          okEmbed(
            `Berhasil Klaim ${res.claimedCount} Quest Isekai!`,
            `◆ Hadiah Terpadu Diterima:\n▸ **+${res.coinsAdded.toLocaleString('en-US')} Coins**\n▸ **+${res.xpAdded.toLocaleString('en-US')} EXP**${itemsTxt ? `\n▸ Item: ${itemsTxt}` : ''}`
          ),
        ],
      });
    }
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('rpg_qst:claim').setLabel('Klaim Semua Quest Selesai').setStyle(ButtonStyle.Success)
    );
    return interaction.reply({ embeds: [buildQuestBoardEmbed(player, scope)], components: [row] });
  }

  if (cmd === 'npc') {
    const action = interaction.options.getString('action') || 'talk';
    const npcId = interaction.options.getString('npc');
    const itemId = interaction.options.getString('item_id');

    if (action === 'gift') {
      if (!npcId || !itemId) {
        return interaction.reply({ embeds: [errEmbed('Parameter Kurang', 'Pilih `npc` tujuan dan `item_id` dari tas Anda untuk dikirim.')], ephemeral: true });
      }
      const res = await giftItemToNpc(player, npcId, itemId);
      if (!res.ok) return interaction.reply({ embeds: [errEmbed('Gagal Mengirim Hadiah', res.error)], ephemeral: true });
      return interaction.reply({
        embeds: [
          okEmbed(
            `${res.npc.name} Menerima Hadiah Anda!`,
            `◆ Memberikan **1x ${res.item.name}**${res.isFavorite ? ' **[HADIAH FAVORIT! 2x Poin]**' : ''}\n` +
              `◆ Affinity: **+${res.gainPts} Pts** -> **Lv.${res.newLv}/10** (${res.newPts} Pts)\n` +
              `▸ Balasan NPC: **+${res.coinsAdded} Coins** · **+${res.xpAdded} EXP**` +
              (res.milestoneItem ? `\n▸ Hadiah Naik Affinity: **1x ${getItemMeta(res.milestoneItem)?.name || res.milestoneItem}**!` : '')
          ),
        ],
      });
    }

    return interaction.reply({ embeds: [buildNpcEmbed(player, npcId)] });
  }

  if (cmd === 'gacha') {
    const action = interaction.options.getString('action') || 'banners';
    const bannerId = interaction.options.getString('banner') || 'vanguard_arsenal';
    const pulls = interaction.options.getInteger('pulls') || 1;

    if (action === 'pull') {
      const outcome = await rollGachaPulls(player, bannerId, pulls);
      if (!outcome.ok) return interaction.reply({ embeds: [errEmbed('Summon Gagal', outcome.error)], ephemeral: true });
      return interaction.reply({ embeds: [buildGachaResultEmbed(player, outcome)] });
    }

    const fields = GACHA_BANNERS.map((b) => {
      const pity = player.rpgDoc.gachaPity?.[b.id] || { epic: 0, legendary: 0, totalPulls: 0 };
      const tCount = Number(player.rpgDoc.inventory?.[b.ticketId] || 0);
      const tName = getItemMeta(b.ticketId)?.name || b.ticketId;
      return {
        name: `${b.name} (\`${b.id}\`)`,
        value:
          `▸ ${b.description}\n` +
          `▸ Biaya: **1x ${tName}** (Anda punya: **${tCount}**) atau **${b.coinCost} Coins / roll**\n` +
          `▸ Pity Anda: Epic **${pity.epic}/${b.epicPity}** · Legendary+ **${pity.legendary}/${b.legendaryPity}**`,
        inline: false,
      };
    });
    return interaction.reply({
      embeds: [
        createRpgEmbed({
          color: RPG_COLORS.MYTHIC,
          section: 'Astral Altar · Summon Banners',
          title: 'Pilih Banner & Panggil Artefak Legendaris',
          description: `Saldo Anda: **${(player.lbDoc.coins ?? 0).toLocaleString('en-US')} Coins**. Tiket otomatis terpakai lebih dulu sebelum Coins.`,
          fields,
        }),
      ],
    });
  }

  if (cmd === 'auction') {
    const action = interaction.options.getString('action') || 'browse';
    const queryOrId = interaction.options.getString('query_or_id');
    const price = interaction.options.getInteger('price');
    const buyout = interaction.options.getInteger('buyout') || 0;
    const qty = interaction.options.getInteger('qty') || 1;
    const hours = interaction.options.getInteger('hours') || 12;

    if (action === 'sell') {
      if (!queryOrId || !price) {
        return interaction.reply({ embeds: [errEmbed('Parameter Lelang Kurang', 'Isi `query_or_id` dengan Item ID dari tas Anda dan `price` harga awal lelang.')], ephemeral: true });
      }
      const res = await createAuctionListing(player, {
        itemId: queryOrId,
        qty,
        startPrice: price,
        buyoutPrice: buyout,
        hours,
      });
      if (!res.ok) return interaction.reply({ embeds: [errEmbed('Gagal Memasang Lelang', res.error)], ephemeral: true });
      return interaction.reply({
        embeds: [
          okEmbed(
            `Barang Dipasang di Balai Lelang (${res.auction._id})`,
            `◆ Item: **${res.auction.qty}x ${res.item.name}** ${formatRarityTag(res.item.rarity)}\n▸ Harga Awal: **${res.auction.startPrice.toLocaleString('en-US')} Coins**${res.auction.buyoutPrice > 0 ? ` · Buyout: **${res.auction.buyoutPrice.toLocaleString('en-US')} Coins**` : ''}\n▸ Durasi: **${hours} Jam** (Pajak Guild 5% saat terjual)`
          ),
        ],
      });
    }

    if (action === 'bid') {
      if (!queryOrId || !price) {
        return interaction.reply({ embeds: [errEmbed('Parameter Bid Kurang', 'Isi `query_or_id` dengan kode lelang `AUC-...` dan `price` tawaran Anda.')], ephemeral: true });
      }
      const res = await placeAuctionBid(player, queryOrId, price);
      if (!res.ok) return interaction.reply({ embeds: [errEmbed('Bid Gagal', res.error)], ephemeral: true });
      if (res.paid) {
        return interaction.reply({
          embeds: [okEmbed('Instant Buyout Berhasil!', `Bid Anda memenuhi harga Buyout! Anda mendapatkan **${res.auction.qty}x ${res.auction.itemName}** seharga **${res.paid.toLocaleString('en-US')} Coins**.`)],
        });
      }
      return interaction.reply({
        embeds: [
          okEmbed(
            `Bid Tertinggi Terpasang (${res.auctionId})`,
            `◆ Menawar **${res.qty}x ${res.itemName}** sebesar **${res.bidVal.toLocaleString('en-US')} Coins**.\n▸ Sisa Saldo Anda: **${res.remainingCoins.toLocaleString('en-US')} Coins**`
          ),
        ],
      });
    }

    if (action === 'buyout') {
      if (!queryOrId) return interaction.reply({ embeds: [errEmbed('Masukkan Kode Lelang', 'Isi `query_or_id` dengan kode `AUC-...`.')], ephemeral: true });
      const res = await buyoutAuctionListing(player, queryOrId);
      if (!res.ok) return interaction.reply({ embeds: [errEmbed('Buyout Gagal', res.error)], ephemeral: true });
      return interaction.reply({
        embeds: [
          okEmbed(
            `Buyout Berhasil (${res.auction._id})`,
            `◆ Memenangkan **${res.auction.qty}x ${res.auction.itemName}** dengan harga instan **${res.paid.toLocaleString('en-US')} Coins**!`
          ),
        ],
      });
    }

    if (action === 'cancel') {
      if (!queryOrId) return interaction.reply({ embeds: [errEmbed('Masukkan Kode Lelang', 'Isi `query_or_id` dengan kode `AUC-...`.')], ephemeral: true });
      const res = await cancelAuctionListing(player, queryOrId);
      if (!res.ok) return interaction.reply({ embeds: [errEmbed('Pembatalan Gagal', res.error)], ephemeral: true });
      return interaction.reply({
        embeds: [okEmbed(`Lelang ${res.auction._id} Dibatalkan`, `Barang **${res.auction.qty}x ${res.auction.itemName}** dikembalikan ke tas Anda.`)],
      });
    }

    const listings = await listActiveAuctions({ search: queryOrId || '', limit: 10 });
    return interaction.reply({ embeds: [buildAuctionHouseEmbed(listings, { search: queryOrId || '' })] });
  }

  if (cmd === 'rest') {
    const res = await restAtSanctuary(player);
    if (!res.ok) return interaction.reply({ embeds: [errEmbed('Gagal Istirahat', res.error)], ephemeral: true });
    return interaction.reply({
      embeds: [
        okEmbed(
          'Beristirahat di Guild Sanctuary Inn',
          `◆ Biaya: **${res.fee === 0 ? 'Gratis (Pemula Lv <= 5)' : `-${res.fee} Coins`}**\n▸ HP Pulih Penuh: **${res.hp}** · MP Pulih Penuh: **${res.mp}** · Stamina: **${res.stamina}/${res.maxStamina}**`
        ),
      ],
    });
  }

  return null;
}
