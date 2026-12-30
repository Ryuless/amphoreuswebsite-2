import { ActionRowBuilder, ButtonBuilder, ButtonStyle, GatewayIntentBits, SlashCommandBuilder } from 'discord.js';
import {
  computeLevelFromXp,
  db,
  FieldValue,
  GOD_TIERS,
  isGodMember,
  isHighGodMember,
  resolveGodTierFromMember,
  resolveMemberGodIdentity,
} from '../db.js';
import {
  getBotConfig,
  getChannelId,
  getKnownBotIds,
  getPublicSiteUrl,
  getSiteUrl,
  updateBotConfig,
} from '../botConfigStore.js';
import { getMemberAvatarUrl, syncGuildProfiles } from '../profileSync.js';
import {
  buildAgendaEmbed,
  buildAnnouncementEmbed,
  buildEventEmbed,
  buildEventRsvpRow,
  buildGalleryEmbed,
  publishBotLog,
  publishStatusHeartbeat,
  resolveAnnouncementMentionPayload,
} from '../websiteBridge.js';
import { pushWebsiteNotification } from '../notificationsBridge.js';
import { getLiveStreakSummary } from '../streakHelpers.js';
import {
  EMBED_COLORS,
  buildDeniedEmbed,
  buildMeterBar,
  buildNoticeEmbed,
  buildReputationSpectrum,
  buildSplitBar,
  buildSuccessEmbed,
  buildWebLinkRow,
  createAmphoreusEmbed,
  filterPublicUrl,
  formatLevelProgress,
  formatTierCrest,
  prepareDiscordMedia,
} from '../ui/amphoreusEmbeds.js';
import {
  getDayKey,
  getIsoWeekKey,
  markDiscordMemberActive,
  trackLifecycleMetric,
} from '../activityTracker.js';
import {
  buildGuildRegistrationRequiredPayload,
  completeAdventurerRegistration,
  ensureUserGuildRegistered,
} from '../guildRegistry.js';
import { syncMemberRankRole } from '../rankRoleSync.js';
import {
  evaluateReputationTierUpgrade,
  getGuildRankInfo,
  isHigherGuildRank,
  notifyLevelUp,
  notifyTierUp,
} from '../progressionNotifier.js';
import {
  claimReadyQuestsForUser,
  ensureQuestsLoaded,
  evaluateBotRankPromotion,
  formatQuestStatusLines,
  processAdventurerQuestCompletion,
  setUserAutoClaimQuest,
  syncAdventurerCommandProgress,
} from '../questEngine.js';
import {
  BOT_ALL_COSMETICS,
  BOT_AVATAR_FRAMES,
  BOT_COIN_SHOP_ITEMS,
  BOT_COSMETIC_PACKAGES,
  BOT_DRAWER_THEMES,
  BOT_LEADERBOARD_BANNERS,
  BOT_NAME_EFFECTS,
  BOT_PROFILE_BANNERS,
  evaluateBotPackagePricing,
  executeBotCoinShopPurchase,
  grantBotMemberCoins,
  resolveBotShopDiscountedPrice,
  transferBotCoins,
} from '../coinShop.js';

const REPUTATION_TIERS_BOT = [
  { label: 'Sanctified', min: 500, max: 1000 },
  { label: 'Honored', min: 200, max: 499 },
  { label: 'Trusted', min: 50, max: 199 },
  { label: 'Unaligned', min: -49, max: 49 },
  { label: 'Suspect', min: -199, max: -50 },
  { label: 'Judged', min: -499, max: -200 },
  { label: 'Abyssal', min: -1000, max: -500 },
];

function getBotReputationLabel(rep = 0) {
  const score = Math.max(-1000, Math.min(1000, Math.round(Number(rep) || 0)));
  const found = REPUTATION_TIERS_BOT.find((t) => score >= t.min && score <= t.max) || REPUTATION_TIERS_BOT[3];
  return `${found.label} (${score >= 0 ? `+${score}` : score})`;
}

function formatUptimeDuration(seconds = 0) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  const d = Math.floor(total / 86400);
  const h = Math.floor((total % 86400) / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (d > 0) return `${d}h ${h}j ${m}m`;
  if (h > 0) return `${h}j ${m}m ${s}d`;
  return `${m}m ${s}d`;
}

const WEB_PAGES = [
  { name: 'Home', value: 'home' },
  { name: 'Galery', value: 'galery' },
  { name: 'Games Connection', value: 'games-connection' },
  { name: 'Leaderboard', value: 'leaderboard' },
  { name: 'Adventurer Guild', value: 'guild' },
  { name: 'Treasury Shop', value: 'shop' },
  { name: 'Transfer Coins', value: 'transfer' },
  { name: 'Staff (GOD)', value: 'staff' },
  { name: 'Event', value: 'event' },
  { name: 'Agenda', value: 'agenda' },
  { name: 'Annocement', value: 'annocement' },
  { name: 'Profile', value: 'profile' },
  { name: 'Admin Dashboard', value: 'admin' },
];

export const commandDefinitions = [
  new SlashCommandBuilder()
    .setName('ping')
    .setDescription('Cek latency WebSocket bot, kecepatan respon API Discord, dan status bridge.'),

  new SlashCommandBuilder()
    .setName('help')
    .setDescription('Lihat panduan lengkap seluruh command bot Amphoreus dan hak aksesnya.'),

  new SlashCommandBuilder()
    .setName('bot-info')
    .setDescription('Informasi detail Amphoreus Oracle Bot: versi, uptime, mode Intent & status.'),

  new SlashCommandBuilder()
    .setName('server-info')
    .setDescription('Statistik realtime server: jumlah human, bot aktif, voice, dan user online.'),

  new SlashCommandBuilder()
    .setName('website')
    .setDescription('Buka tautan langsung menuju portal website komunitas Amphoreus Universe.')
    .addStringOption((opt) =>
      opt
        .setName('page')
        .setDescription('Pilih halaman tujuan yang ingin langsung dibuka')
        .setRequired(false)
        .addChoices(...WEB_PAGES)
    ),

  new SlashCommandBuilder()
    .setName('avatar')
    .setDescription('Tampilkan dan unduh foto profil Discord HD milik Anda atau member lain.')
    .addUserOption((opt) => opt.setName('member').setDescription('Member yang ingin dilihat avatarnya').setRequired(false))
    .addStringOption((opt) =>
      opt
        .setName('type')
        .setDescription('Pilih avatar khusus server atau avatar global akun')
        .setRequired(false)
        .addChoices(
          { name: 'Avatar Server (Default)', value: 'server' },
          { name: 'Avatar Global Discord', value: 'global' }
        )
    ),

  new SlashCommandBuilder()
    .setName('daily')
    .setDescription('Klaim bonus harian Coins & Reputasi Adventurer Guild sesuai Ras & Class.'),

  new SlashCommandBuilder()
    .setName('quest')
    .setDescription('Pantau progres, klaim hadiah, atau atur Auto-Claim Daily & Weekly Quest.')
    .addSubcommand((sub) =>
      sub.setName('status').setDescription('Lihat progres Daily & Weekly Quest serta syarat naik Rank Anda.')
    )
    .addSubcommand((sub) =>
      sub
        .setName('claim')
        .setDescription('Klaim seluruh hadiah Daily & Weekly Quest yang sudah selesai.')
        .addStringOption((opt) =>
          opt.setName('quest_id').setDescription('ID quest spesifik (opsional, kosongkan untuk klaim semua yang siap)').setRequired(false)
        )
    )
    .addSubcommand((sub) =>
      sub
        .setName('auto-claim')
        .setDescription('Aktifkan atau matikan klaim otomatis saat Daily/Weekly Quest selesai.')
        .addBooleanOption((opt) =>
          opt.setName('enabled').setDescription('True = Auto-Claim aktif, False = Manual Claim (kosongkan untuk toggle)').setRequired(false)
        )
    ),

  new SlashCommandBuilder()
    .setName('shop')
    .setDescription('Belanjakan Coins di Treasury: EXP Scroll, Spesialis, Blessing, Civic, Frame & Title.')
    .addSubcommand((sub) =>
      sub.setName('catalog').setDescription('Lihat saldo Coins dan seluruh daftar barang Treasury Shop (5 item per list).')
    )
    .addSubcommand((sub) =>
      sub
        .setName('buy')
        .setDescription('Tukar Coins untuk Scroll EXP, Blessing, Civic Offering, Kontrak, atau Avatar Frame.')
        .addStringOption((opt) =>
          opt
            .setName('item')
            .setDescription('Cari nama atau ID item / Avatar Frame Treasury')
            .setRequired(true)
            .setAutocomplete(true)
        )
    )
    .addSubcommand((sub) =>
      sub
        .setName('buy-title')
        .setDescription('Beli Title berharga Coins dari katalog Title Atelier.')
        .addStringOption((opt) =>
          opt.setName('title_name').setDescription('Nama atau ID Title yang ingin dibeli').setRequired(true)
        )
    ),

  new SlashCommandBuilder()
    .setName('transfer')
    .setDescription('Kirim / hadiahkan Coins Anda kepada member Discord lain.')
    .addUserOption((opt) => opt.setName('member').setDescription('Member penerima Coins').setRequired(true))
    .addIntegerOption((opt) =>
      opt.setName('amount').setDescription('Jumlah Coins yang dikirim (minimal 10 Coins)').setRequired(true).setMinValue(10)
    )
    .addStringOption((opt) => opt.setName('note').setDescription('Catatan hadiah (opsional)').setRequired(false)),

  new SlashCommandBuilder()
    .setName('leaderboard')
    .setDescription('Pantau klasemen realtime Amphoreus divisi Total EXP, Level, Chat, atau Voice.')
    .addStringOption((opt) =>
      opt
        .setName('division')
        .setDescription('Pilih divisi leaderboard (Total, Level, Chat, atau Voice)')
        .setRequired(false)
        .addChoices(
          { name: 'Keduanya (Total EXP)', value: 'both' },
          { name: 'Divisi Level', value: 'level' },
          { name: 'Divisi Chat', value: 'chat' },
          { name: 'Divisi Voice', value: 'voice' }
        )
    ),

  new SlashCommandBuilder()
    .setName('profile')
    .setDescription('Kartu profil lengkap: avatar server, Title, Reputasi, Coins, Rank & peringkat.')
    .addUserOption((opt) => opt.setName('member').setDescription('Member yang ingin dilihat profilnya').setRequired(false)),

  new SlashCommandBuilder()
    .setName('stats')
    .setDescription('Cek ringkasan cepat Level, Total XP, Chat XP, dan Voice XP milik citizen.')
    .addUserOption((opt) => opt.setName('member').setDescription('Member yang ingin dilihat statistiknya').setRequired(false)),

  new SlashCommandBuilder()
    .setName('guild')
    .setDescription('Adventurer Guild: daftar Ras & Class, cek Rank F-SSS, Coins & promosi.')
    .addSubcommand((sub) =>
      sub
        .setName('register')
        .setDescription('Daftar resmi ke Adventurer Guild dan pilih Ras + Class (khusus manusia).')
        .addStringOption((o) =>
          o
            .setName('race')
            .setDescription('Pilih Ras Amphoreus Anda (+bonus permanen)')
            .setRequired(true)
            .addChoices(
              { name: 'Human (+15 Coins & +6% EXP)', value: 'Human' },
              { name: 'Elf (+10% Chat EXP & +6% Rep)', value: 'Elf' },
              { name: 'Dwaft (+15 Coins & +8% Coins)', value: 'Dwaft' },
              { name: 'Demon (+10% Special Coins & +6% Voice)', value: 'Demon' },
              { name: 'Angel (+10% Rep & +6% Sanctum/Weekly)', value: 'Angel' }
            )
        )
        .addStringOption((o) =>
          o
            .setName('class')
            .setDescription('Pilih Specialization Class Anda')
            .setRequired(true)
            .addChoices(
              { name: 'Swordman (+10% Voice EXP)', value: 'Swordman' },
              { name: 'Archery (+8% Daily EXP)', value: 'Archery' },
              { name: 'Mage (+10% Chat EXP)', value: 'Mage' },
              { name: 'Alchemist (+8% Rep & +5% Coins)', value: 'Alchemist' },
              { name: 'Blacksmith (+10% Quest Coins)', value: 'Blacksmith' }
            )
        )
        .addStringOption((o) => o.setName('motto').setDescription('Motto singkat petualangan Anda').setRequired(false))
    )
    .addSubcommand((sub) =>
      sub
        .setName('status')
        .setDescription('Lihat Adventurer Guild card, Rank F-SSS, Coins & akses Sanctum.')
        .addUserOption((o) => o.setName('member').setDescription('Member yang ingin dicek status guild-nya').setRequired(false))
    )
    .addSubcommand((sub) =>
      sub.setName('info').setDescription('Lihat daftar lengkap bonus 5 Ras, 5 Class & tangga Rank F-SSS.')
    )
    .addSubcommand((sub) =>
      sub
        .setName('request-rank')
        .setDescription('Ajukan verifikasi promosi Rank (F -> SSS) ke Dewan GOD berdasarkan aktivitas.')
    )
    .addSubcommand((sub) =>
      sub
        .setName('promote')
        .setDescription('[GOD] Verifikasi aktivitas & promosikan Rank Adventurer Human (F-SSS).')
        .addUserOption((o) => o.setName('member').setDescription('Target Adventurer Human').setRequired(true))
        .addStringOption((o) =>
          o
            .setName('rank')
            .setDescription('Tingkatan Rank baru yang disetujui (F sampai SSS)')
            .setRequired(true)
            .addChoices(
              { name: 'Rank F (New Human)', value: 'F' },
              { name: 'Rank E', value: 'E' },
              { name: 'Rank D', value: 'D' },
              { name: 'Rank C', value: 'C' },
              { name: 'Rank B', value: 'B' },
              { name: 'Rank A', value: 'A' },
              { name: 'Rank S', value: 'S' },
              { name: 'Rank SS', value: 'SS' },
              { name: 'Rank SSS', value: 'SSS' }
            )
        )
        .addStringOption((o) => o.setName('note').setDescription('Catatan verifikasi dari Dewan GOD').setRequired(false))
    ),

  new SlashCommandBuilder()
    .setName('title')
    .setDescription('Sistem Title profil: pasang Title pribadi atau kelola & berikan Title (GOD).')
    .addSubcommand((sub) =>
      sub
        .setName('create')
        .setDescription('[GOD] Buat Title kustom baru ke katalog resmi MongoDB.')
        .addStringOption((o) => o.setName('name').setDescription('Nama Title').setRequired(true))
        .addStringOption((o) => o.setName('description').setDescription('Deskripsi makna atau syarat Title').setRequired(true))
        .addStringOption((o) =>
          o
            .setName('rarity')
            .setDescription('Tingkat kelangkaan Title')
            .setRequired(false)
            .addChoices(
              { name: 'Celestial', value: 'Celestial' },
              { name: 'Mythic', value: 'Mythic' },
              { name: 'Radiant', value: 'Radiant' },
              { name: 'Oathbound', value: 'Oathbound' },
              { name: 'Abyssal', value: 'Abyssal' }
            )
        )
        .addIntegerOption((o) =>
          o
            .setName('coin_price')
            .setDescription('Harga Coins jika bisa dibeli warga di Shop (0 = khusus anugerah GOD)')
            .setRequired(false)
            .setMinValue(0)
        )
    )
    .addSubcommand((sub) =>
      sub
        .setName('grant')
        .setDescription('[GOD] Anugerahkan Title tertentu kepada seorang citizen.')
        .addUserOption((o) => o.setName('member').setDescription('Penerima Title').setRequired(true))
        .addStringOption((o) => o.setName('title_name').setDescription('Nama atau ID Title').setRequired(true))
    )
    .addSubcommand((sub) =>
      sub
        .setName('equip')
        .setDescription('Pasang salah satu Title yang sudah Anda miliki di Profile.')
        .addStringOption((o) => o.setName('title_name').setDescription('Nama atau ID Title yang ingin dipakai').setRequired(true))
    )
    .addSubcommand((sub) => sub.setName('list').setDescription('Lihat katalog Title server dan Title yang sudah Anda miliki.')),

  new SlashCommandBuilder()
    .setName('reputation')
    .setDescription('Sistem Reputasi: cek akses Sanctum/Dark Veil, Commend, atau Judgement (GOD).')
    .addSubcommand((sub) =>
      sub
        .setName('view')
        .setDescription('Lihat skor Reputasi, status Sanctified/Judged & jalur fitur terbuka.')
        .addUserOption((o) => o.setName('member').setDescription('Member yang ingin dicek reputasinya').setRequired(false))
    )
    .addSubcommand((sub) =>
      sub
        .setName('commend')
        .setDescription('[GOD] Berikan penghargaan penambahan Reputasi (+) ke member.')
        .addUserOption((o) => o.setName('member').setDescription('Member penerima penghargaan').setRequired(true))
        .addIntegerOption((o) => o.setName('amount').setDescription('Jumlah +Reputasi (1 sampai 500)').setRequired(true))
        .addStringOption((o) => o.setName('reason').setDescription('Alasan pemberian penghargaan').setRequired(true))
    )
    .addSubcommand((sub) =>
      sub
        .setName('judge')
        .setDescription('[GOD] Jatuhkan Judgement (-Reputasi) untuk membuka akses Dark Veil.')
        .addUserOption((o) => o.setName('member').setDescription('Member yang dijatuhi Judgement').setRequired(true))
        .addIntegerOption((o) => o.setName('amount').setDescription('Pengurangan Reputasi (1 sampai 500)').setRequired(true))
        .addStringOption((o) => o.setName('reason').setDescription('Alasan Judgement Dewan GOD').setRequired(true))
    ),

  new SlashCommandBuilder()
    .setName('games')
    .setDescription('Tautkan identitas game (RPG, Competitive, Minecraft) atau cari teman mabar.')
    .addSubcommand((sub) =>
      sub
        .setName('link')
        .setDescription('Tautkan akun game Anda ke halaman Games Connection website.')
        .addStringOption((o) =>
          o
            .setName('game')
            .setDescription('Pilih judul game')
            .setRequired(true)
            .addChoices(
              { name: 'Honkai: Star Rail', value: 'Honkai: Star Rail' },
              { name: 'Genshin Impact', value: 'Genshin Impact' },
              { name: 'Wuthering Waves', value: 'Wuthering Waves' },
              { name: 'Zenless Zone Zero', value: 'Zenless Zone Zero' },
              { name: 'Arknights: Endfield', value: 'Arknights: Endfield' },
              { name: 'Silver Palace', value: 'Silver Palace' },
              { name: 'Mobile Legends (MLBB)', value: 'Mobile Legends (MLBB)' },
              { name: 'Valorant', value: 'Valorant' },
              { name: 'Honor of Kings (HoK)', value: 'Honor of Kings (HoK)' },
              { name: 'League of Legends', value: 'League of Legends' },
              { name: 'PUBG Mobile', value: 'PUBG Mobile' },
              { name: 'Counter-Strike 2', value: 'Counter-Strike 2' },
              { name: 'Apex Legends', value: 'Apex Legends' },
              { name: 'Dota 2', value: 'Dota 2' },
              { name: 'Overwatch 2', value: 'Overwatch 2' },
              { name: 'Game Competitive Lainnya', value: '__custom_competitive__' },
              { name: 'Minecraft', value: 'Minecraft' }
            )
        )
        .addStringOption((o) =>
          o.setName('uid').setDescription('UID (RPG) / ID Akun (Competitive) / Username atau Gamertag#ID (Minecraft)').setRequired(true)
        )
        .addStringOption((o) =>
          o.setName('region').setDescription('Server Region resmi game (mis. Asia, SEA, TW, HK, MO, AP - Singapore) / Edition Minecraft').setRequired(true)
        )
        .addStringOption((o) => o.setName('main').setDescription('Highlighted Char (RPG) atau Versi (Minecraft)').setRequired(false))
        .addStringOption((o) => o.setName('ign').setDescription('In-Game Username / Nickname (khusus game competitive)').setRequired(false))
        .addStringOption((o) => o.setName('rank').setDescription('High Rank tertinggi (mis. Mythical Glory, Ascendant, Emerald)').setRequired(false))
        .addStringOption((o) => o.setName('game_mode').setDescription('Mode game in-game (Ranked, Classic, Premier, Solo/Duo, Survival SMP)').setRequired(false))
        .addStringOption((o) => o.setName('server_ip').setDescription('Server IP / Realm Address (khusus Minecraft)').setRequired(false))
        .addStringOption((o) => o.setName('custom_game').setDescription('Isi jika memilih Game Competitive Lainnya').setRequired(false))
        .addBooleanOption((o) => o.setName('lfp').setDescription('Tandai sebagai LFP (Looking For Party)').setRequired(false))
        .addBooleanOption((o) => o.setName('lfg').setDescription('Tandai sebagai LFG (Looking For Guild)').setRequired(false))
        .addBooleanOption((o) => o.setName('solo').setDescription('Tandai sebagai Solo Play').setRequired(false))
        .addStringOption((o) =>
          o
            .setName('mode')
            .setDescription('Khusus game competitive: gaya bermain Competitive atau Fun')
            .setRequired(false)
            .addChoices(
              { name: 'Competitive', value: 'Competitive' },
              { name: 'Fun', value: 'Fun' }
            )
        )
        .addStringOption((o) => o.setName('note').setDescription('Co-op Notes / Party Notes').setRequired(false))
    )
    .addSubcommand((sub) =>
      sub
        .setName('list')
        .setDescription('Cari daftar pemain & akun game yang terhubung di server.')
        .addStringOption((o) => o.setName('game').setDescription('Filter nama game tertentu (opsional)').setRequired(false))
    ),

  new SlashCommandBuilder()
    .setName('god-council')
    .setDescription('Pantau jajaran Staff Dewan GOD (Primodial, Titan, Olimpus, Demigod).')
    .addSubcommand((sub) =>
      sub.setName('roster').setDescription('Tampilkan daftar seluruh Dewan GOD aktif dari Discord.')
    )
    .addSubcommand((sub) =>
      sub.setName('tiers').setDescription('Lihat tingkatan hirarki dan wewenang Dewan GOD Amphoreus.')
    ),

  new SlashCommandBuilder()
    .setName('event')
    .setDescription('Lihat event komunitas, daftar RSVP langsung, atau buat event baru (GOD).')
    .addSubcommand((sub) =>
      sub.setName('list').setDescription('Tampilkan daftar event Amphoreus yang aktif dan akan datang.')
    )
    .addSubcommand((sub) =>
      sub
        .setName('rsvp')
        .setDescription('Ikut atau batalkan RSVP Anda pada sebuah event komunitas.')
        .addStringOption((o) => o.setName('event_id').setDescription('ID Event (lihat di /event list)').setRequired(true))
    )
    .addSubcommand((sub) =>
      sub
        .setName('create')
        .setDescription('[GOD] Buat event baru dan sinkronkan ke website & Discord.')
        .addStringOption((o) => o.setName('title').setDescription('Judul event').setRequired(true))
        .addStringOption((o) => o.setName('description').setDescription('Detail acara & aturan').setRequired(true))
        .addStringOption((o) => o.setName('game').setDescription('Game atau topik utama').setRequired(true))
        .addStringOption((o) =>
          o
            .setName('category')
            .setDescription('Kategori event')
            .setRequired(true)
            .addChoices(
              { name: 'Tournament', value: 'Tournament' },
              { name: 'Symposium', value: 'Symposium' },
              { name: 'Exhibition', value: 'Exhibition' }
            )
        )
        .addStringOption((o) =>
          o.setName('starts_at').setDescription('Waktu mulai (contoh: 2026-12-22T20:00+07:00)').setRequired(true)
        )
        .addStringOption((o) => o.setName('channel').setDescription('Channel pelaksanaan (mis. #colosseum-stage)').setRequired(false))
        .addIntegerOption((o) => o.setName('max_slots').setDescription('Batas maksimal peserta').setRequired(false))
        .addStringOption((o) => o.setName('reward').setDescription('Hadiah atau reward event').setRequired(false))
        .addStringOption((o) => o.setName('image_url').setDescription('URL gambar banner event').setRequired(false))
    ),

  new SlashCommandBuilder()
    .setName('agenda')
    .setDescription('Lihat jadwal kegiatan mingguan komunitas atau tambahkan agenda baru (GOD).')
    .addSubcommand((sub) =>
      sub.setName('list').setDescription('Lihat daftar Agenda mingguan komunitas Amphoreus.')
    )
    .addSubcommand((sub) =>
      sub
        .setName('create')
        .setDescription('[GOD] Jadwalkan slot Agenda baru ke Discord & website.')
        .addStringOption((o) => o.setName('title').setDescription('Judul sesi agenda').setRequired(true))
        .addStringOption((o) => o.setName('day_label').setDescription('Hari pelaksanaan (mis. Saturday)').setRequired(true))
        .addStringOption((o) => o.setName('date_iso').setDescription('Tanggal format YYYY-MM-DD').setRequired(true))
        .addStringOption((o) => o.setName('time_range').setDescription('Jam sesi (mis. 20:00 - 22:00 WIB)').setRequired(true))
        .addStringOption((o) => o.setName('channel').setDescription('Channel Discord (mis. #agora-voice)').setRequired(true))
        .addStringOption((o) =>
          o
            .setName('category')
            .setDescription('Kategori agenda')
            .setRequired(true)
            .addChoices(
              { name: 'Voice & XP', value: 'Voice & XP' },
              { name: 'Lore & Talk', value: 'Lore & Talk' },
              { name: 'Games Co-op', value: 'Games Co-op' },
              { name: 'Council', value: 'Council' }
            )
        )
        .addStringOption((o) => o.setName('description').setDescription('Catatan tambahan sesi').setRequired(false))
    ),

  new SlashCommandBuilder()
    .setName('announce')
    .setDescription('[GOD] Terbitkan pengumuman resmi ke Discord dan halaman Annocement.')
    .addSubcommand((sub) =>
      sub
        .setName('create')
        .setDescription('[GOD] Publikasikan pengumuman baru ke website & channel Discord.')
        .addStringOption((o) => o.setName('title').setDescription('Judul pengumuman').setRequired(true))
        .addStringOption((o) => o.setName('body').setDescription('Isi pengumuman lengkap').setRequired(true))
        .addStringOption((o) =>
          o
            .setName('category')
            .setDescription('Kategori pengumuman')
            .setRequired(false)
            .addChoices(
              { name: 'Decree', value: 'Decree' },
              { name: 'Community', value: 'Community' },
              { name: 'Event', value: 'Event' },
              { name: 'System', value: 'System' }
            )
        )
        .addBooleanOption((o) => o.setName('pinned').setDescription('Sematkan di bagian atas halaman Annocement').setRequired(false))
        .addRoleOption((o) => o.setName('ping_role').setDescription('Role yang ingin di-mention di Discord (opsional)').setRequired(false))
    ),

  new SlashCommandBuilder()
    .setName('gallery')
    .setDescription('Kirim karya visual ke halaman Galery website atau lihat kiriman terbaru.')
    .addSubcommand((sub) =>
      sub
        .setName('create')
        .setDescription('Unggah fanart, screenshot in-game, atau karya ke Galery.')
        .addStringOption((o) => o.setName('title').setDescription('Judul karya visual').setRequired(true))
        .addStringOption((o) =>
          o
            .setName('category')
            .setDescription('Kategori karya')
            .setRequired(true)
            .addChoices(
              { name: 'Fanart', value: 'Fanart' },
              { name: 'In-Game', value: 'In-Game' },
              { name: 'Lore', value: 'Lore' },
              { name: 'Community', value: 'Community' }
            )
        )
        .addAttachmentOption((o) => o.setName('image').setDescription('Upload file gambar langsung').setRequired(false))
        .addStringOption((o) => o.setName('image_url').setDescription('Atau tempel tautan URL gambar').setRequired(false))
        .addStringOption((o) => o.setName('caption').setDescription('Caption atau cerita di balik karya').setRequired(false))
    )
    .addSubcommand((sub) =>
      sub.setName('latest').setDescription('Lihat 5 karya terbaru yang masuk ke Galery Amphoreus.')
    ),

  new SlashCommandBuilder()
    .setName('xp-manage')
    .setDescription('[GOD] Tambahkan atau kurangi EXP Chat, Voice, atau Keduanya milik citizen.')
    .addSubcommand((sub) =>
      sub
        .setName('grant')
        .setDescription('[GOD] Ubah saldo Oracle XP member secara langsung.')
        .addUserOption((o) => o.setName('member').setDescription('Member tujuan').setRequired(true))
        .addIntegerOption((o) => o.setName('amount').setDescription('Jumlah XP (bisa negatif untuk pengurangan)').setRequired(true))
        .addStringOption((o) =>
          o
            .setName('division')
            .setDescription('Target divisi XP (Keduanya, Chat, atau Voice)')
            .setRequired(false)
            .addChoices(
              { name: 'Keduanya (Split)', value: 'both' },
              { name: 'Chat XP', value: 'chat' },
              { name: 'Voice XP', value: 'voice' }
            )
        )
    ),

  new SlashCommandBuilder()
    .setName('coins-manage')
    .setDescription('[GOD] Berikan atau kurangi Gold / Coins milik member di server.')
    .addSubcommand((sub) =>
      sub
        .setName('grant')
        .setDescription('[GOD] Tambahkan atau kurangi saldo Gold / Coins member secara langsung.')
        .addUserOption((o) => o.setName('member').setDescription('Member tujuan').setRequired(true))
        .addIntegerOption((o) =>
          o
            .setName('amount')
            .setDescription('Jumlah Gold / Coins (bisa negatif untuk koreksi)')
            .setRequired(true)
            .setMinValue(-1000000)
            .setMaxValue(1000000)
        )
        .addStringOption((o) =>
          o
            .setName('note')
            .setDescription('Pesan atau catatan untuk member (tampil di notifikasi website)')
            .setRequired(false)
            .setMaxLength(120)
        )
    ),

  new SlashCommandBuilder()
    .setName('server-connect')
    .setDescription('[High GOD] Hubungkan server ke website & sinkronkan profil, GOD & channel.'),

  new SlashCommandBuilder()
    .setName('server-disconnect')
    .setDescription('[High GOD] Putuskan sementara koneksi sinkronisasi server dengan website.'),

  new SlashCommandBuilder()
    .setName('server-sync')
    .setDescription('[High GOD] Sinkronkan ulang foto profil, role GOD, kategori & channel server.'),

  new SlashCommandBuilder()
    .setName('bot-settings')
    .setDescription('[High GOD] Lihat dan ubah pengaturan live bot terhubung Admin Dashboard.')
    .addSubcommand((sub) =>
      sub.setName('view').setDescription('[High GOD] Lihat ringkasan pengaturan bot, channel & filter aktif.')
    )
    .addSubcommand((sub) =>
      sub
        .setName('set')
        .setDescription('[High GOD] Ubah konfigurasi live bot langsung dari Discord.')
        .addNumberOption((o) => o.setName('xp_multiplier').setDescription('Pengali XP (contoh: 1, 1.5, 2, 3)').setRequired(false))
        .addBooleanOption((o) => o.setName('xp_enabled').setDescription('Aktifkan atau jeda perolehan XP').setRequired(false))
        .addStringOption((o) => o.setName('presence').setDescription('Teks status kustom bot di Discord').setRequired(false))
        .addStringOption((o) => o.setName('website_url').setDescription('URL publik website komunitas').setRequired(false))
        .addChannelOption((o) => o.setName('announcements_channel').setDescription('Channel dispatch untuk pengumuman').setRequired(false))
        .addChannelOption((o) => o.setName('events_channel').setDescription('Channel dispatch untuk event').setRequired(false))
        .addChannelOption((o) => o.setName('agenda_channel').setDescription('Channel dispatch untuk agenda').setRequired(false))
        .addChannelOption((o) => o.setName('gallery_channel').setDescription('Channel dispatch untuk galery').setRequired(false))
        .addChannelOption((o) => o.setName('welcome_channel').setDescription('Channel pesan welcome member join').setRequired(false))
        .addChannelOption((o) => o.setName('greeting_channel').setDescription('Channel pesan bot sapaan member join').setRequired(false))
        .addChannelOption((o) => o.setName('goodbye_channel').setDescription('Channel pesan goodbye member leave').setRequired(false))
        .addChannelOption((o) => o.setName('boost_channel').setDescription('Channel highlight server booster').setRequired(false))
        .addChannelOption((o) => o.setName('level_channel').setDescription('Channel khusus notifikasi naik level').setRequired(false))
        .addChannelOption((o) => o.setName('tier_channel').setDescription('Channel khusus notifikasi naik tier').setRequired(false))
        .addStringOption((o) => o.setName('greeting_text').setDescription('Teks sapaan member baru ({user}, {channel}, {server}, {humanCount}, dll.)').setRequired(false))
        .addStringOption((o) => o.setName('level_text').setDescription('Teks naik level ({user}, {channel}, {category}, {newLevel}, {totalXp}, dll.)').setRequired(false))
        .addStringOption((o) => o.setName('tier_text').setDescription('Teks naik tier ({user}, {channel}, {category}, {tierKind}, {newTier}, dll.)').setRequired(false))
        .addBooleanOption((o) => o.setName('welcome_enabled').setDescription('Aktifkan welcome chat otomatis').setRequired(false))
        .addBooleanOption((o) => o.setName('greeting_enabled').setDescription('Aktifkan bot sapaan member baru').setRequired(false))
        .addBooleanOption((o) => o.setName('goodbye_enabled').setDescription('Aktifkan goodbye chat otomatis').setRequired(false))
        .addBooleanOption((o) => o.setName('boost_enabled').setDescription('Aktifkan boost highlight otomatis').setRequired(false))
        .addBooleanOption((o) => o.setName('level_notify_enabled').setDescription('Aktifkan notifikasi naik level otomatis').setRequired(false))
        .addBooleanOption((o) => o.setName('tier_notify_enabled').setDescription('Aktifkan notifikasi naik tier otomatis').setRequired(false))
    ),
];

function ensureConnectedEmbed(interaction) {
  const cfg = getBotConfig();
  if (!cfg.connected) {
    return buildNoticeEmbed({
      section: 'Bridge Offline',
      color: EMBED_COLORS.TERRACOTTA,
      title: 'Website Bridge Sedang Dijeda',
      description:
        'Sinkronisasi server sedang berstatus **disconnected**.\n\n**Tindakan:** **Primodial** atau **Titan GOD** dapat menjalankan `/server-connect` untuk mengaktifkan kembali.',
    });
  }
  if (cfg.activeGuildId && interaction.guildId && cfg.activeGuildId !== interaction.guildId) {
    return buildNoticeEmbed({
      section: 'Guild Binding',
      color: EMBED_COLORS.GOLD,
      title: 'Server Berbeda Terdeteksi',
      description: `Bot saat ini terikat dengan server **${cfg.activeGuildName}**.\n\n**Tindakan:** Jalankan \`/server-connect\` di server ini jika ingin memindahkan bridge aktif.`,
    });
  }
  return null;
}

async function saveDiscordContentMeta(collectionName, docId, { sentMsg = null, replyMsg = null, fallbackChannelId = '' } = {}) {
  const msg = sentMsg || replyMsg;
  if (!collectionName || !docId || !msg?.id) return;
  await db
    .collection(collectionName)
    .doc(docId)
    .set(
      {
        discordMessageId: msg.id,
        discordChannelId: msg.channelId || fallbackChannelId,
        discordHasConfirmEmbed: !sentMsg,
        discordUpdatedAt: new Date().toISOString(),
      },
      { merge: true }
    )
    .catch(() => {});
}

export async function handleShopAutocomplete(interaction) {
  if (interaction.commandName !== 'shop') {
    await interaction.respond([]);
    return;
  }
  const focused = interaction.options.getFocused(true);
  if (focused?.name !== 'item') {
    await interaction.respond([]);
    return;
  }
  const query = String(focused.value || '').trim().toLowerCase();
  const activeDiscounts = getBotConfig()?.shopDiscounts;
  const entries = [
    ...BOT_COSMETIC_PACKAGES.map((p) => {
      const priceInfo = resolveBotShopDiscountedPrice(p.cost, 'package', p.id, activeDiscounts);
      return {
        id: p.id,
        search: `${p.id} ${p.name} package paket ${p.theme}`.toLowerCase(),
        label: `[Package] ${p.name} · ${priceInfo.finalCost.toLocaleString()} Coins${priceInfo.hasDiscount ? ` (-${priceInfo.discountPct}%)` : ''}`,
      };
    }),
    ...BOT_ALL_COSMETICS.map((c) => {
      const priceInfo = resolveBotShopDiscountedPrice(c.cost, 'cosmetic', c.id, activeDiscounts);
      return {
        id: c.id,
        search: `${c.id} ${c.name} ${c.groupTitle} ${c.cosmeticKind} ${c.theme}`.toLowerCase(),
        label: `[${c.groupTitle}] ${c.name} · ${priceInfo.finalCost.toLocaleString()} Coins${priceInfo.hasDiscount ? ` (-${priceInfo.discountPct}%)` : ''}`,
      };
    }),
    ...BOT_COIN_SHOP_ITEMS.map((i) => {
      const priceInfo = resolveBotShopDiscountedPrice(i.cost, 'item', i.id, activeDiscounts);
      return {
        id: i.id,
        search: `${i.id} ${i.name} ${i.summary} ${i.category}`.toLowerCase(),
        label: `${i.name} · ${priceInfo.finalCost.toLocaleString()} Coins${priceInfo.hasDiscount ? ` (-${priceInfo.discountPct}%)` : ''}`,
      };
    }),
  ];
  const filtered = query ? entries.filter((e) => e.search.includes(query)) : entries;
  await interaction.respond(
    filtered.slice(0, 25).map((e) => ({
      name: e.label.slice(0, 100),
      value: e.id,
    }))
  );
}

export function isGodSlashCommand(commandName, subcommandName = '') {
  if (
    [
      'announce',
      'xp-manage',
      'coins-manage',
      'server-connect',
      'server-disconnect',
      'server-sync',
      'bot-settings',
    ].includes(commandName)
  ) {
    return true;
  }
  if (commandName === 'event' && subcommandName === 'create') return true;
  if (commandName === 'agenda' && subcommandName === 'create') return true;
  if (commandName === 'title' && (subcommandName === 'create' || subcommandName === 'grant')) return true;
  if (commandName === 'guild' && subcommandName === 'promote') return true;
  if (commandName === 'reputation' && (subcommandName === 'commend' || subcommandName === 'judge')) return true;
  return false;
}

export async function handleSlashCommand(interaction) {
  const { commandName } = interaction;
  const cfg = getBotConfig();
  const siteUrl = getSiteUrl();
  const subcommandName = interaction.options.getSubcommand(false);
  const isGodCommand = isGodSlashCommand(commandName, subcommandName);
  const isGuildRegisterCommand = commandName === 'guild' && subcommandName === 'register';

  if (!isGuildRegisterCommand) {
    const { registered } = await ensureUserGuildRegistered(interaction.user.id);
    if (!registered) {
      await interaction.reply(
        buildGuildRegistrationRequiredPayload({
          siteUrl,
          commandName: subcommandName ? `${commandName} ${subcommandName}` : commandName,
          buildWebLinkRow,
          ephemeral: isGodCommand,
        })
      );
      return;
    }
  }

  if (interaction.guild && !interaction.user.bot) {
    markDiscordMemberActive(interaction.user.id);
    const invokerTier = resolveGodTierFromMember(interaction.member, cfg.roles);
    trackLifecycleMetric({
      field: 'commandsRun',
      type: 'command',
      actor: interaction.member?.displayName || interaction.user.username,
      tier: invokerTier,
      detail: `Menjalankan slash command /${commandName}${subcommandName ? ` ${subcommandName}` : ''}`,
      metric: `/${commandName}`,
    });
    if (!isGuildRegisterCommand && commandName !== 'quest') {
      await syncAdventurerCommandProgress(interaction.client, interaction.member, interaction.channel);
    }
  }

  // ---------------- /ping ----------------
  if (commandName === 'ping') {
    const apiLatencyMs = Math.max(1, Date.now() - interaction.createdTimestamp);
    const wsPingMs = Math.max(1, Math.round(interaction.client.ws.ping));
    const hasPresenceIntent = Boolean(
      interaction.client?.options?.intents?.has?.(GatewayIntentBits.GuildPresences)
    );
    const pingHealth = wsPingMs < 120 ? 'OPTIMAL' : wsPingMs < 240 ? 'NORMAL' : 'ELEVATED';

    const embed = createAmphoreusEmbed({
      section: 'Diagnostics',
      color: wsPingMs < 150 ? EMBED_COLORS.LAUREL : EMBED_COLORS.GOLD,
      title: `Oracle Telemetry · [ ${pingHealth} ]`,
      description: 'Status latensi gateway Discord, MongoDB listener, dan website bridge secara realtime.',
      fields: [
        { name: '▸ WebSocket Ping', value: `\`${wsPingMs} ms\``, inline: true },
        { name: '▸ API Response', value: `\`${apiLatencyMs} ms\``, inline: true },
        { name: '▸ Bot Uptime', value: `\`${formatUptimeDuration(process.uptime())}\``, inline: true },
        { name: '▸ Website Bridge', value: cfg.connected ? '**ONLINE** · Synced' : '**PAUSED**', inline: true },
        { name: '▸ Gateway Mode', value: hasPresenceIntent ? 'Full Intents (Exact)' : 'Standard Intents', inline: true },
        { name: '▸ Activity Scope', value: cfg.activityScopeEnabled ? `${(cfg.activityTargets || []).length} Target Aktif` : 'Semua Channel', inline: true },
      ],
      footerText: 'Amphoreus Oracle · Realtime Diagnostic',
      pagePath: '',
    });

    await interaction.reply({ embeds: [embed] });
    return;
  }

  // ---------------- /bot-info ----------------
  if (commandName === 'bot-info') {
    const hasMembersIntent = Boolean(interaction.client?.options?.intents?.has?.(GatewayIntentBits.GuildMembers));
    const hasPresencesIntent = Boolean(interaction.client?.options?.intents?.has?.(GatewayIntentBits.GuildPresences));
    const avatar = interaction.client.user?.displayAvatarURL({ size: 256, extension: 'png' });

    const embed = createAmphoreusEmbed({
      section: 'Oracle Core',
      color: EMBED_COLORS.GOLD,
      title: interaction.client.user?.tag || 'Amphoreus Oracle',
      description:
        'Sistem bot resmi komunitas **Amphoreus Universe**. Menyinkronkan profil server, role **GOD**, aktivitas **Chat & Voice**, **Adventurer Guild**, **Quest**, **Event**, **Agenda**, **Annocement**, dan **Galery** ke MongoDB & Website.',
      fields: [
        { name: '▸ Engine Build', value: '`v2.6.0 · MongoDB`', inline: true },
        { name: '▸ Uptime Proses', value: `\`${formatUptimeDuration(process.uptime())}\``, inline: true },
        { name: '▸ Gateway Ping', value: `\`${Math.max(1, Math.round(interaction.client.ws.ping))} ms\``, inline: true },
        { name: '▸ Gateway Intents', value: hasMembersIntent && hasPresencesIntent ? 'Full Privileged Intents' : 'Standard Intents', inline: true },
        { name: '▸ Slash Commands', value: `\`${commandDefinitions.length} Terdaftar\``, inline: true },
        { name: '▸ Bridge Status', value: cfg.connected ? '**Terhubung Live**' : '**Dijeda**', inline: true },
      ],
      thumbnailUrl: avatar,
      withLogoThumbnail: !avatar,
      footerText: 'Amphoreus Oracle Core System',
      pagePath: '',
    });

    const row = buildWebLinkRow([
      { label: 'Buka Website', pagePath: '' },
      { label: 'Admin Dashboard', pagePath: 'admin' },
    ]);
    await interaction.reply({ embeds: [embed], ...(row ? { components: [row] } : {}) });
    return;
  }

  // ---------------- /server-info ----------------
  if (commandName === 'server-info') {
    await interaction.deferReply();
    const guild = interaction.guild;
    const statusSnap = await db.collection('system').doc('botStatus').get().catch(() => null);
    const bs = statusSnap?.exists ? statusSnap.data() : {};
    const knownBots = getKnownBotIds();

    const totalAccounts = bs.memberCount ?? guild?.memberCount ?? 0;
    const botTotal = bs.botCount ?? knownBots.size ?? 0;
    const humanTotal = bs.humanCount ?? Math.max(0, totalAccounts - botTotal);
    const onlineHumans = bs.onlineCount ?? 0;
    const onlinePct = humanTotal > 0 ? Math.round((onlineHumans / humanTotal) * 100) : 0;
    const iconUrl = guild?.iconURL({ size: 256, extension: 'png' });

    const embed = createAmphoreusEmbed({
      section: 'Realm Telemetry',
      color: EMBED_COLORS.COBALT,
      title: guild?.name || bs.guildName || 'Amphoreus Universe',
      description: [
        `**Kehadiran Citizen Online:** ${onlineHumans} / ${humanTotal} Human`,
        buildMeterBar(onlinePct, 12),
      ].join('\n'),
      fields: [
        { name: '▸ Total Humans', value: `\`${humanTotal.toLocaleString()}\``, inline: true },
        {
          name: '▸ Discord Bots',
          value: typeof bs.activeBotCount === 'number' ? `\`${bs.activeBotCount} Aktif / ${botTotal} Total\`` : `\`${botTotal} Total\``,
          inline: true,
        },
        { name: '▸ Active in Voice', value: `\`${bs.voiceActiveCount ?? 0} User\``, inline: true },
        { name: '▸ Server Boost', value: `**Level ${guild?.premiumTier ?? 0}** · \`${guild?.premiumSubscriptionCount ?? 0} Boosts\``, inline: true },
        { name: '▸ Filter Aktivitas', value: cfg.activityScopeEnabled ? `${(cfg.activityTargets || []).length} Channel/Category` : 'Semua Channel', inline: true },
        { name: '▸ Telemetry Mode', value: bs.presenceIntentActive ? 'Exact Gateway Realtime' : 'Hybrid Estimate', inline: true },
      ],
      thumbnailUrl: iconUrl,
      withLogoThumbnail: !iconUrl,
      footerText: 'Live Discord & MongoDB Telemetry',
      pagePath: '',
    });

    await interaction.editReply({ embeds: [embed] });
    return;
  }

  // ---------------- /avatar ----------------
  if (commandName === 'avatar') {
    const targetUser = interaction.options.getUser('member') || interaction.user;
    const scope = interaction.options.getString('type') || 'server';
    const targetMember =
      scope === 'server' && interaction.guild
        ? await interaction.guild.members.fetch(targetUser.id).catch(() => null)
        : null;

    const hdUrl =
      targetMember && typeof targetMember.displayAvatarURL === 'function'
        ? targetMember.displayAvatarURL({ size: 1024, extension: 'png', forceStatic: false })
        : targetUser.displayAvatarURL({ size: 1024, extension: 'png', forceStatic: false });

    const displayName = targetMember?.displayName || targetUser.globalName || targetUser.username;
    const modeLabel = scope === 'server' && targetMember?.avatar ? 'Server Portrait (Guild)' : 'Global Discord Portrait';

    const embed = createAmphoreusEmbed({
      section: 'Portrait Archive',
      color: EMBED_COLORS.COBALT,
      title: displayName,
      description: `**Handle:** \`@${targetUser.username}\`\n**Sumber Gambar:** ${modeLabel} · 1024px HD`,
      imageUrl: hdUrl,
      footerText: `Portrait of @${targetUser.username}`,
      pagePath: 'profile',
    });

    const dlBtn = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setLabel('Unduh Gambar Resolusi Penuh').setStyle(ButtonStyle.Link).setURL(hdUrl)
    );
    await interaction.reply({ embeds: [embed], components: [dlBtn] });
    return;
  }

  // ---------------- /daily ----------------
  if (commandName === 'daily') {
    await interaction.deferReply();
    const todayKey = getDayKey();
    const advRef = db.collection('adventurers').doc(interaction.user.id);
    const lbRef = db.collection('leaderboard').doc(interaction.user.id);

    const advSnap = await advRef.get();
    const adv = advSnap.exists ? advSnap.data() : null;
    if (!adv) {
      await interaction.editReply({
        embeds: [
          buildDeniedEmbed({
            section: 'Adventurer Guild',
            title: 'Profil Adventurer Belum Terdaftar',
            description: 'Data keanggotaan Anda tidak ditemukan di **Adventurer Guild**.',
            hint: 'Jalankan `/guild register` untuk memilih Ras & Class terlebih dahulu.',
          }),
        ],
      });
      return;
    }

    if (adv.lastBlessingDate === todayKey) {
      await interaction.editReply({
        embeds: [
          buildNoticeEmbed({
            section: 'Guild Stipend',
            color: EMBED_COLORS.GOLD,
            title: 'Daily Blessing Sudah Diklaim',
            description: `Anda telah menerima stipendium harian untuk tanggal \`${todayKey}\`.\n\n**Catatan:** Kembali lagi besok setelah pergantian hari untuk klaim berikutnya.`,
            pagePath: 'guild',
          }),
        ],
      });
      return;
    }

    let coinsGain = 45;
    let repGain = 5;
    if (adv.guildRace === 'Dwaft') coinsGain = Math.round(coinsGain * 1.08);
    if (adv.guildRace === 'Elf') repGain = Math.round(repGain * 1.06);
    if (adv.guildRace === 'Angel') repGain = Math.round(repGain * 1.1);
    if (adv.guildClass === 'Alchemist') {
      repGain = Math.round(repGain * 1.08);
      coinsGain = Math.round(coinsGain * 1.05);
    }
    if (adv.guildClass === 'Blacksmith') coinsGain = Math.round(coinsGain * 1.1);

    let nextCoins = coinsGain;
    let prevRep = 0;
    let nextRep = repGain;

    await Promise.all([
      advRef.set(
        {
          lastBlessingDate: todayKey,
          _serverSyncedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      ),
      db.runTransaction(async (tx) => {
        const snap = await tx.get(lbRef);
        const cur = snap.exists ? snap.data() : {};
        prevRep = Math.min(1000, Math.max(-1000, cur.reputation ?? 0));
        nextCoins = (cur.coins ?? 250) + coinsGain;
        nextRep = Math.min(1000, Math.max(-1000, prevRep + repGain));
        tx.set(
          lbRef,
          {
            discordId: interaction.user.id,
            coins: nextCoins,
            reputation: nextRep,
            updatedAt: new Date().toISOString(),
            _serverSyncedAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
      }),
    ]);

    const repUpgrade = evaluateReputationTierUpgrade(prevRep, nextRep);
    if (repUpgrade.upgraded) {
      notifyTierUp(interaction.client, {
        member: interaction.member,
        discordId: interaction.user.id,
        username: interaction.user.username,
        displayName: adv.displayName || interaction.member?.displayName || interaction.user.username,
        avatar: getMemberAvatarUrl(interaction.member, interaction.user),
        tierKind: 'Reputation Tier',
        oldTier: repUpgrade.oldTier,
        newTier: repUpgrade.newTier,
        note: 'Klaim Daily Blessing Adventurer Guild',
        sourceChannel: interaction.channel,
      }).catch(() => {});
    }

    const embed = createAmphoreusEmbed({
      section: 'Guild Stipend',
      color: EMBED_COLORS.LAUREL,
      title: `Daily Blessing · ${adv.displayName || interaction.user.username}`,
      description: `Stipendium harian tanggal \`${todayKey}\` telah dikirim ke kas Adventurer Anda.\n**Identitas:** ${adv.guildRace} · ${adv.guildClass} (Rank **${adv.guildRank || 'F'}**)`,
      fields: [
        { name: '▸ Coins Diterima', value: `\`+${coinsGain} Coins\`\nSaldo: **${nextCoins.toLocaleString()} Coins**`, inline: true },
        { name: '▸ Reputasi', value: `\`+${repGain} Rep\`\nStatus: **${getBotReputationLabel(nextRep)}**`, inline: true },
        { name: '◆ Spektrum Reputasi', value: buildReputationSpectrum(nextRep), inline: false },
      ],
      thumbnailUrl: getMemberAvatarUrl(interaction.member, interaction.user),
      footerText: 'Adventurer Guild Daily Stipend',
      pagePath: 'guild',
    });

    const row = buildWebLinkRow([{ label: 'Buka Adventurer Guild', pagePath: 'guild' }]);
    await interaction.editReply({ embeds: [embed], ...(row ? { components: [row] } : {}) });
    return;
  }

  // ---------------- /quest (status | claim | auto-claim) ----------------
  if (commandName === 'quest') {
    const sub = interaction.options.getSubcommand(false) || 'status';
    await interaction.deferReply();
    const guildRow = buildWebLinkRow([{ label: 'Buka Quest Board Website', pagePath: 'guild' }]);

    if (sub === 'auto-claim') {
      const explicitVal = interaction.options.getBoolean('enabled');
      const res = await setUserAutoClaimQuest(
        interaction.client,
        interaction.user,
        explicitVal === null ? null : explicitVal,
        interaction.channel
      );
      const claimedNow = res.immediateClaimResult?.ok ? res.immediateClaimResult.items.length : 0;
      const qc = res.rankEval?.questsCheck;
      await interaction.editReply({
        embeds: [
          buildSuccessEmbed({
            section: 'Quest Settings',
            title: res.autoClaimQuest ? 'Auto-Claim Quest: AKTIF' : 'Auto-Claim Quest: NONAKTIF (Manual)',
            description: [
              res.autoClaimQuest
                ? 'Saat Daily/Weekly Quest selesai, hadiah langsung diklaim otomatis dan hitungan **Quests Selesai** langsung masuk ke syarat naik Rank/Tier.'
                : 'Mode kembali ke **Manual Claim**. Bot akan mengirim notifikasi ketika Daily/Weekly Quest selesai tanpa mengklaim otomatis.',
              claimedNow > 0
                ? `\n🎁 **${claimedNow} quest selesai** langsung terclaim otomatis sekarang!`
                : '',
              res.rankEval && !res.rankEval.isMaxRank && qc
                ? `\n📊 Requirement **Rank ${res.rankEval.nextRank}**: Quests Selesai \`${qc.current}/${qc.required}\` ${qc.met ? '✅ `TERPENUHI`' : `(${qc.pct}%)`}`
                : '',
            ]
              .filter(Boolean)
              .join('\n'),
            pagePath: 'guild',
          }),
        ],
        ...(guildRow ? { components: [guildRow] } : {}),
      });
      return;
    }

    if (sub === 'claim') {
      const specificQuestId = interaction.options.getString('quest_id');
      const res = await claimReadyQuestsForUser(interaction.client, interaction.user.id, {
        questIdFilter: specificQuestId || null,
        sourceChannel: interaction.channel,
      });
      if (!res?.ok) {
        await interaction.editReply({
          embeds: [
            res?.reason === 'not_registered'
              ? buildDeniedEmbed({
                  section: 'Quest Ledger',
                  title: 'Profil Adventurer Tidak Ditemukan',
                  description: 'Anda belum memiliki kartu Adventurer.',
                  hint: 'Jalankan `/guild register` terlebih dahulu.',
                })
              : buildNoticeEmbed({
                  section: 'Quest Claim',
                  color: EMBED_COLORS.COBALT,
                  title: 'Belum Ada Quest Siap Klaim',
                  description:
                    'Belum ada Daily/Weekly Quest yang memenuhi syarat untuk diklaim saat ini, atau semuanya sudah diklaim.',
                  pagePath: 'guild',
                }),
          ],
          ...(guildRow ? { components: [guildRow] } : {}),
        });
        return;
      }

      const qc = res.rankEval?.questsCheck;
      await interaction.editReply({
        embeds: [
          buildSuccessEmbed({
            section: 'Quest Claimed',
            title: `${res.items.length} Hadiah Quest Berhasil Diklaim`,
            description: [
              res.items.map((x) => `◆ **${x.quest.title}** (\`+${x.bonus.xpBonus} XP · +${x.bonus.coinsBonus} Coins\`)`).join('\n'),
              '',
              `**Total Reward:** \`+${res.totalXpBonus} XP\` · \`+${res.totalCoinsBonus} Coins\` · \`${res.totalRepBonus >= 0 ? `+${res.totalRepBonus}` : res.totalRepBonus} Rep\``,
              res.rankEval && !res.rankEval.isMaxRank && qc
                ? `📊 Requirement **Rank ${res.rankEval.nextRank}**: Quests Selesai \`${qc.current}/${qc.required}\` ${qc.met ? '✅ `TERPENUHI`' : `(${qc.pct}%)`}`
                : '',
            ]
              .filter(Boolean)
              .join('\n'),
            pagePath: 'guild',
          }),
        ],
        ...(guildRow ? { components: [guildRow] } : {}),
      });
      return;
    }

    const dayKey = getDayKey();
    const weekKey = getIsoWeekKey();
    const [advSnap, lbSnap, questsList] = await Promise.all([
      db.collection('adventurers').doc(interaction.user.id).get(),
      db.collection('leaderboard').doc(interaction.user.id).get(),
      ensureQuestsLoaded(),
    ]);
    const adv = advSnap.exists ? advSnap.data() : null;
    if (!adv) {
      await interaction.editReply({
        embeds: [
          buildDeniedEmbed({
            section: 'Quest Ledger',
            title: 'Profil Adventurer Tidak Ditemukan',
            description: 'Anda belum memiliki kartu Adventurer.',
            hint: 'Jalankan `/guild register` terlebih dahulu.',
          }),
        ],
      });
      return;
    }

    const lb = lbSnap.exists ? lbSnap.data() : {};
    const autoClaimOn = Boolean(lb?.privacySettings?.autoClaimQuest);
    const rankEval = evaluateBotRankPromotion(adv, lb);
    const { dailyText, weeklyText, readyCount } = formatQuestStatusLines(questsList, lb, adv);

    const qc = rankEval.questsCheck;
    const rankSummary = rankEval.isMaxRank
      ? 'Rank Tertinggi (`Rank SSS`) tercapai.'
      : `Next **Rank ${rankEval.nextRank}** (${rankEval.overallPct}%) · Quests Selesai: \`${qc?.current ?? adv.questsCompleted ?? 0}/${qc?.required ?? 0}\` ${qc?.met ? '✅' : ''}`;

    const embed = createAmphoreusEmbed({
      section: 'Quest Ledger',
      color: autoClaimOn ? EMBED_COLORS.LAUREL : EMBED_COLORS.GOLD,
      title: `Progres Misi · ${adv.displayName || interaction.user.username}`,
      description: `**Identitas:** ${adv.guildRace} · ${adv.guildClass}  |  **Rank:** \`${adv.guildRank || 'F'}\`  |  **Quest Selesai:** \`${adv.questsCompleted || 0}\`\n**Mode Klaim:** ${autoClaimOn ? '`AUTO-CLAIM AKTIF`' : '`MANUAL CLAIM (Default)`'} · ${rankSummary}`,
      fields: [
        {
          name: `▸ Daily Quests (${dayKey})`,
          value: dailyText,
          inline: false,
        },
        {
          name: `▸ Weekly Quests (${weekKey})`,
          value: weeklyText,
          inline: false,
        },
      ],
      thumbnailUrl: getMemberAvatarUrl(interaction.member, interaction.user),
      footerText: 'Gunakan tombol di bawah, /quest claim, atau Website Settings untuk mengatur Auto-Claim',
      pagePath: 'guild',
    });

    const actionBtnRow = new ActionRowBuilder();
    if (readyCount > 0) {
      actionBtnRow.addComponents(
        new ButtonBuilder()
          .setCustomId(`quest_claim_all:${interaction.user.id}`)
          .setLabel(`Klaim ${readyCount} Quest Siap`)
          .setStyle(ButtonStyle.Success)
      );
    }
    actionBtnRow.addComponents(
      new ButtonBuilder()
        .setCustomId(`quest_toggle_auto:${interaction.user.id}:${autoClaimOn ? 'off' : 'on'}`)
        .setLabel(autoClaimOn ? 'Matikan Auto-Claim' : 'Aktifkan Auto-Claim')
        .setStyle(autoClaimOn ? ButtonStyle.Secondary : ButtonStyle.Primary)
    );
    const pubSite = getPublicSiteUrl();
    if (pubSite) {
      actionBtnRow.addComponents(
        new ButtonBuilder()
          .setLabel('Buka Quest Board')
          .setStyle(ButtonStyle.Link)
          .setURL(`${pubSite}/#guild`)
      );
    }

    await interaction.editReply({
      embeds: [embed],
      components: [actionBtnRow],
    });
    return;
  }

  // ---------------- /shop (catalog | buy | buy-title) ----------------
  if (commandName === 'shop') {
    const sub = interaction.options.getSubcommand(false) || 'catalog';
    await interaction.deferReply();
    const guildRow = buildWebLinkRow([
      { label: 'Buka Treasury Shop', pagePath: 'shop' },
      { label: 'Transfer Coins', pagePath: 'transfer' },
    ]);

    if (sub === 'catalog') {
      const [lbSnap, titlesSnap] = await Promise.all([
        db.collection('leaderboard').doc(interaction.user.id).get(),
        db.collection('titles').get(),
      ]);
      const cur = lbSnap.exists ? lbSnap.data() : {};
      const balance = Math.max(0, Number(cur.coins ?? 250) || 0);
      const ownedTitles = Array.isArray(cur.unlockedTitles) ? cur.unlockedTitles : [];

      const boostExpMs = cur.xpBoostExpiresAt ? new Date(cur.xpBoostExpiresAt).getTime() : 0;
      const boostRemMs = Number.isFinite(boostExpMs) ? Math.max(0, boostExpMs - Date.now()) : 0;
      const activeRate = Number(cur.xpBoostRate) > 1 ? Math.min(1.5, Number(cur.xpBoostRate)) : 1.2;
      const activePct = Math.round((activeRate - 1) * 100);
      const boostText =
        boostRemMs > 0
          ? `Aktif (+${activePct}% XP Discord · ${Math.floor(boostRemMs / 3600000)}j ${Math.ceil((boostRemMs % 3600000) / 60000)}m)`
          : 'Tidak Aktif';

      const activeDiscounts = getBotConfig()?.shopDiscounts;
      const formatCategoryField = (categoryId) =>
        BOT_COIN_SHOP_ITEMS.filter((i) => i.category === categoryId)
          .map((i) => {
            const p = resolveBotShopDiscountedPrice(i.cost, 'item', i.id, activeDiscounts);
            const priceTxt = p.hasDiscount
              ? `~~${p.baseCost.toLocaleString()}~~ **${p.finalCost.toLocaleString()} Coins** (-${p.discountPct}%)`
              : `\`${p.finalCost.toLocaleString()} Coins\``;
            return `◆ **${i.name}** · ${priceTxt} (${i.summary})`;
          })
          .join('\n');

      const packagesText = BOT_COSMETIC_PACKAGES.map((pkg) => {
        const ep = evaluateBotPackagePricing(pkg, cur, activeDiscounts);
        if (ep.allOwned) return `▸ **${pkg.name}** (\`SUDAH LENGKAP\`)`;
        return `▸ **${pkg.name}** · **${ep.finalCost.toLocaleString()} Coins**${ep.hasDiscount ? ` (-${ep.discountPct}%)` : ''} _(Terpisah ${ep.separateTotal.toLocaleString()})_`;
      }).join('\n');

      const formatCosmeticField = (list, unlockedField, equippedField) => {
        const ownedArr = Array.isArray(cur[unlockedField]) ? cur[unlockedField] : [];
        return list
          .map((c) => {
            const p = resolveBotShopDiscountedPrice(c.cost, 'cosmetic', c.id, activeDiscounts);
            const tag =
              cur[equippedField] === c.id
                ? 'TERPASANG'
                : ownedArr.includes(c.id)
                  ? 'DIMILIKI'
                  : p.hasDiscount
                    ? `${p.finalCost.toLocaleString()} (-${p.discountPct}%)`
                    : `${p.finalCost.toLocaleString()} Coins`;
            return `▸ **${c.name}** (\`${tag}\`)`;
          })
          .join('\n');
      };

      const pricedTitles = titlesSnap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .filter((t) => Number(t.coinPrice) > 0);
      const titlesText =
        pricedTitles.length > 0
          ? pricedTitles
              .slice(0, 5)
              .map((t) => {
                const tag = ownedTitles.includes(t.id) ? 'DIMILIKI' : `${Number(t.coinPrice).toLocaleString()} Coins`;
                return `▸ **${t.name}** (\`${t.rarity}\`) · \`${tag}\``;
              })
              .join('\n')
          : '_Belum ada Title berbayar Coins saat ini._';

      const embed = createAmphoreusEmbed({
        section: 'Amphoreus Treasury',
        color: EMBED_COLORS.GOLD,
        title: `Treasury Coin Exchange · Saldo: ${balance.toLocaleString()} Coins`,
        description: `Gunakan \`/shop buy <item>\` (mendukung pencarian Package, Kosmetik & Item) atau \`/shop buy-title <title_name>\`.\n**XP Blessing Status:** \`${boostText}\``,
        fields: [
          { name: '▸ Kosmetik Package (Api · Galaksi · Soul · Kimetsu no Yaiba)', value: packagesText, inline: false },
          { name: '▸ Item List 1 · EXP Scrolls & Tomes (5)', value: formatCategoryField('xp'), inline: false },
          { name: '▸ Item List 2 · Spesialis & Kontrak (5)', value: formatCategoryField('specialist'), inline: false },
          { name: '▸ Item List 3 · Wisdom & XP Blessings (5)', value: formatCategoryField('blessing'), inline: false },
          { name: '▸ Item List 4 · Reputasi & Civic Offerings (5)', value: formatCategoryField('reputation'), inline: false },
          { name: `▸ Border Profil (${BOT_AVATAR_FRAMES.length})`, value: formatCosmeticField(BOT_AVATAR_FRAMES, 'unlockedFrames', 'equippedFrameId'), inline: false },
          { name: `▸ Banner Profil (${BOT_PROFILE_BANNERS.length})`, value: formatCosmeticField(BOT_PROFILE_BANNERS, 'unlockedProfileBanners', 'equippedProfileBannerId'), inline: false },
          { name: `▸ Banner Leaderboard (${BOT_LEADERBOARD_BANNERS.length})`, value: formatCosmeticField(BOT_LEADERBOARD_BANNERS, 'unlockedLeaderboardBanners', 'equippedLeaderboardBannerId'), inline: false },
          { name: `▸ Efek Nama (${BOT_NAME_EFFECTS.length})`, value: formatCosmeticField(BOT_NAME_EFFECTS, 'unlockedNameEffects', 'equippedNameEffectId'), inline: false },
          { name: `▸ Drawer Profil (${BOT_DRAWER_THEMES.length})`, value: formatCosmeticField(BOT_DRAWER_THEMES, 'unlockedDrawerThemes', 'equippedDrawerThemeId'), inline: false },
          { name: '▸ Title Marketplace', value: titlesText, inline: false },
        ],
        thumbnailUrl: getMemberAvatarUrl(interaction.member, interaction.user),
        pagePath: 'shop',
        footerText: 'Semua kategori disusun 5 item per list di halaman Treasury Shop web',
      });

      await interaction.editReply({ embeds: [embed], ...(guildRow ? { components: [guildRow] } : {}) });
      return;
    }

    const itemKey =
      sub === 'buy-title'
        ? interaction.options.getString('title_name', true)
        : interaction.options.getString('item', true);

    const res = await executeBotCoinShopPurchase(
      interaction.client,
      interaction.member || interaction.user,
      itemKey,
      { sourceChannel: interaction.channel }
    );

    if (!res?.ok) {
      let msg = 'Transaksi gagal diproses.';
      if (res?.reason === 'insufficient_coins') {
        msg = `Saldo Coins Anda (**${res.balance.toLocaleString()}**) belum cukup (butuh **${res.needed.toLocaleString()} Coins**).`;
      } else if (res?.reason === 'cooldown') {
        msg = `Item ini sedang cooldown (**${res.cooldownLabel}** lagi).`;
      } else if (res?.reason === 'neg_rep_only') {
        msg = `**${res.itemName}** hanya dapat digunakan oleh akun dengan Reputasi negatif (\`< 0\`).`;
      } else if (res?.reason === 'title_not_for_sale') {
        msg = `Title **${res.titleName}** tidak dijual bebas dan hanya dianugerahkan oleh Dewan GOD.`;
      } else if (res?.reason === 'rep_locked') {
        msg = `Butuh Reputasi minimal **${res.minRep}** untuk membeli Title ini.`;
      } else if (res?.reason === 'already_owned') {
        msg = `Anda sudah memiliki **${res.itemName}**. Gunakan \`/title equip\` untuk memasangnya.`;
      } else if (res?.reason === 'item_not_found') {
        msg = `Item atau Title \`${itemKey}\` tidak ditemukan di Treasury Shop.`;
      }
      await interaction.editReply({
        embeds: [
          buildDeniedEmbed({
            section: 'Treasury Shop',
            title: 'Pembelian Tidak Dapat Diproses',
            description: msg,
            pagePath: 'shop',
          }),
        ],
        ...(guildRow ? { components: [guildRow] } : {}),
      });
      return;
    }

    await interaction.editReply({
      embeds: [
        buildSuccessEmbed({
          section: 'Treasury Shop',
          title: res.reEquipped ? `Dipasang · ${res.itemName}` : `Berhasil Membeli · ${res.itemName}`,
          description: res.reEquipped
            ? `Kosmetik **${res.itemName}** kini terpasang di profil website Anda.`
            : `Transaksi sukses sebesar **${res.cost.toLocaleString()} Coins**.`,
          fields: [
            { name: '▸ Efek / Item', value: `\`${res.rewardLabel}\``, inline: true },
            { name: '▸ Sisa Saldo Coins', value: `**${res.balanceAfter.toLocaleString()} Coins**`, inline: true },
          ],
          pagePath: 'shop',
        }),
      ],
      ...(guildRow ? { components: [guildRow] } : {}),
    });
    return;
  }

  // ---------------- /transfer (Coin Gifting) ----------------
  if (commandName === 'transfer') {
    await interaction.deferReply();
    const targetUser = interaction.options.getUser('member', true);
    const amount = interaction.options.getInteger('amount', true);
    const note = interaction.options.getString('note') || '';
    const guildRow = buildWebLinkRow([
      { label: 'Buka Halaman Transfer', pagePath: 'transfer' },
      { label: 'Treasury Shop', pagePath: 'shop' },
    ]);

    const res = await transferBotCoins(interaction.user, targetUser, amount, note);
    if (!res?.ok) {
      let errMsg = 'Transfer Coins gagal.';
      if (res?.reason === 'self_transfer') errMsg = 'Anda tidak dapat mengirim Coins ke akun sendiri.';
      else if (res?.reason === 'target_bot') errMsg = 'Akun Bot tidak dapat menerima transfer Coins.';
      else if (res?.reason === 'min_amount') errMsg = `Minimal transfer adalah **${res.minAmount} Coins**.`;
      else if (res?.reason === 'insufficient_coins') {
        errMsg = `Saldo Coins Anda (**${res.balance.toLocaleString()}**) tidak mencukupi untuk mengirim **${res.needed.toLocaleString()} Coins**.`;
      }
      await interaction.editReply({
        embeds: [
          buildDeniedEmbed({
            section: 'Treasury Transfer',
            title: 'Transfer Coins Ditolak',
            description: errMsg,
          }),
        ],
      });
      return;
    }

    await interaction.editReply({
      embeds: [
        buildSuccessEmbed({
          section: 'Treasury Transfer',
          title: `Transfer Berhasil · ${res.amount.toLocaleString()} Coins`,
          description: `<@${interaction.user.id}> mengirimkan **${res.amount.toLocaleString()} Coins** kepada <@${targetUser.id}>!${res.note ? `\n> *${res.note}*` : ''}`,
          fields: [
            { name: '▸ Sisa Saldo Pengirim', value: `\`${res.senderBalanceAfter.toLocaleString()} Coins\``, inline: true },
            { name: '▸ Saldo Penerima', value: `\`${res.targetBalanceAfter.toLocaleString()} Coins\``, inline: true },
          ],
          pagePath: 'transfer',
        }),
      ],
      ...(guildRow ? { components: [guildRow] } : {}),
    });
    return;
  }

  // ---------------- /server-connect (High GOD) ----------------
  if (commandName === 'server-connect') {
    if (!interaction.guild) {
      await interaction.reply({
        embeds: [buildNoticeEmbed({ section: 'Bridge Control', title: 'Server Diperlukan', description: 'Jalankan `/server-connect` di dalam server Discord.', color: EMBED_COLORS.TERRACOTTA })],
        ephemeral: true,
      });
      return;
    }
    if (!isHighGodMember(interaction.member, cfg.roles)) {
      await interaction.reply({
        embeds: [
          buildDeniedEmbed({
            title: 'Otoritas Tidak Mencukupi',
            description: 'Hanya **Primodial** atau **Titan GOD** yang dapat menjalankan `/server-connect`.',
          }),
        ],
        ephemeral: true,
      });
      return;
    }

    await interaction.deferReply({ ephemeral: true });
    await updateBotConfig({
      connected: true,
      activeGuildId: interaction.guild.id,
      activeGuildName: interaction.guild.name,
      updatedBy: interaction.member.displayName || interaction.user.username,
    });

    const res = await syncGuildProfiles(interaction.client, interaction.guild);
    await publishStatusHeartbeat(interaction.client);
    await publishBotLog(
      interaction.client,
      'Server Connected (/server-connect)',
      `Terhubung ke **${interaction.guild.name}** oleh <@${interaction.user.id}>. Synced **${res.syncedMembers}** user & **${res.syncedGods}** GODs.`
    );

    const publicSiteUrl = getPublicSiteUrl();
    const embed = createAmphoreusEmbed({
      section: 'Bridge Activated',
      color: EMBED_COLORS.LAUREL,
      title: `Connected · ${interaction.guild.name}`,
      description: `Bridge server aktif penuh. Foto profil member, klasemen leaderboard, daftar kategori/channel, role, serta Dewan GOD sudah tersinkron ke MongoDB.${!publicSiteUrl ? `\n\n**Local Portal:** ${siteUrl}` : ''}`,
      fields: [
        { name: '▸ Users Synced', value: `\`${res.syncedMembers}\``, inline: true },
        { name: '▸ GOD Stewards', value: `\`${res.syncedGods}\``, inline: true },
        { name: '▸ Channels / Roles', value: `\`${res.channelsCount} ch · ${res.rolesCount} roles\``, inline: true },
      ],
      withLogoThumbnail: true,
      footerText: 'Kelola filter channel/category di Admin Dashboard -> Setting Bot',
      pagePath: '',
    });

    const row = buildWebLinkRow([
      { label: 'Buka Website', pagePath: '' },
      { label: 'Setting Bot (Admin)', pagePath: 'admin' },
    ]);

    await interaction.editReply({ embeds: [embed], ...(row ? { components: [row] } : {}) });
    return;
  }

  // ---------------- /server-disconnect (High GOD) ----------------
  if (commandName === 'server-disconnect') {
    if (!interaction.guild) {
      await interaction.reply({
        embeds: [buildNoticeEmbed({ section: 'Bridge Control', title: 'Server Diperlukan', description: 'Jalankan `/server-disconnect` di dalam server Discord.', color: EMBED_COLORS.TERRACOTTA })],
        ephemeral: true,
      });
      return;
    }
    if (!isHighGodMember(interaction.member, cfg.roles)) {
      await interaction.reply({
        embeds: [
          buildDeniedEmbed({
            title: 'Otoritas Tidak Mencukupi',
            description: 'Hanya **Primodial** atau **Titan GOD** yang dapat menjalankan `/server-disconnect`.',
          }),
        ],
        ephemeral: true,
      });
      return;
    }

    await interaction.deferReply({ ephemeral: true });
    await updateBotConfig({
      connected: false,
      updatedBy: interaction.member.displayName || interaction.user.username,
    });
    await publishStatusHeartbeat(interaction.client);
    await publishBotLog(
      interaction.client,
      'Server Disconnected (/server-disconnect)',
      `Koneksi **${interaction.guild.name}** diputus sementara oleh <@${interaction.user.id}>.`
    );

    const embed = createAmphoreusEmbed({
      section: 'Bridge Paused',
      color: EMBED_COLORS.TERRACOTTA,
      title: `Disconnected · ${interaction.guild.name}`,
      description: 'Bridge website, pelacakan XP chat/voice, dan dispatch otomatis telah dijeda sementara.\n\n**Catatan:** Jalankan `/server-connect` kapan saja untuk mengaktifkan kembali.',
      withLogoThumbnail: true,
      footerText: 'Amphoreus Oracle Bridge',
      pagePath: null,
    });
    await interaction.editReply({ embeds: [embed] });
    return;
  }

  // ---------------- /website (Public) ----------------
  if (commandName === 'website') {
    const page = interaction.options.getString('page') || 'home';
    const pageMeta = WEB_PAGES.find((p) => p.value === page) || WEB_PAGES[0];
    const targetPath = page === 'home' ? '' : page;
    const targetUrl = page === 'home' ? siteUrl : `${siteUrl}/${page}`;

    const embed = createAmphoreusEmbed({
      section: 'Community Portal',
      color: EMBED_COLORS.COBALT,
      title: `Portal Website · ${pageMeta.name}`,
      description: `Akses portal komunitas realtime untuk **${cfg.activeGuildName || 'Amphoreus Universe'}**.\n\n▸ **Tujuan:** ${pageMeta.name}\n▸ **Tautan:** ${targetUrl}`,
      fields: [
        { name: '▸ Status Bridge', value: cfg.connected ? '**TERHUBUNG LIVE**' : '**DIJEDA**', inline: true },
        { name: '▸ Realtime Database', value: 'MongoDB Atlas', inline: true },
      ],
      withLogoThumbnail: true,
      footerText: 'Amphoreus Community Portal',
      pagePath: targetPath,
    });

    const row = buildWebLinkRow([
      { label: `Buka ${pageMeta.name}`, pagePath: targetPath },
      { label: 'Leaderboard', pagePath: 'leaderboard' },
      { label: 'Profil Saya', pagePath: 'profile' },
    ]);

    await interaction.reply({ embeds: [embed], ...(row ? { components: [row] } : {}) });
    return;
  }

  // ---------------- /help (Public) ----------------
  if (commandName === 'help') {
    const embed = createAmphoreusEmbed({
      section: 'Command Codex',
      color: EMBED_COLORS.GOLD,
      title: 'Direktori Perintah Amphoreus Oracle',
      description: 'Daftar seluruh slash command resmi Discord Bot yang terintegrasi secara langsung dengan Server & Website.',
      fields: [
        {
          name: '◆ Utilitas & Informasi Server',
          value: [
            '▸ `/ping`: Cek latency bot & status koneksi',
            '▸ `/help`: Tampilkan direktori command bot',
            '▸ `/bot-info`: Versi bot, uptime, intents & statistik core',
            '▸ `/server-info`: Statistik human, bot aktif, online & voice',
            '▸ `/website [page]`: Tautan cepat ke halaman website',
            '▸ `/avatar [member] [type]`: Unduh foto profil Discord HD',
          ].join('\n'),
        },
        {
          name: '◆ Aktivitas Member, Guild & Komunitas',
          value: [
            '▸ `/daily`: Klaim bonus harian Coins & Reputasi Guild',
            '▸ `/shop catalog|buy|buy-title`: Belanjakan Coins (XP, Boost, Frame, Title)',
            '▸ `/transfer <member> <amount>`: Kirim Coins antar member',
            '▸ `/quest status|claim|auto-claim`: Progres, klaim & mode Auto-Claim Quest',
            '▸ `/leaderboard [division]`: Klasemen Level, Chat, Voice & Total',
            '▸ `/profile [member]`: Dossier lengkap, Title & ranking',
            '▸ `/stats [member]`: Ringkasan cepat Level & perolehan XP',
            '▸ `/guild register|status|info|request-rank`: Adventurer Guild',
            '▸ `/title equip|list`: Pasang & lihat katalog Title profil',
            '▸ `/reputation view [member]`: Cek skor Reputasi & akses',
            '▸ `/games link|list`: Tautkan UID game (LFP/LFG/Solo/Style)',
            '▸ `/god-council roster|tiers`: Daftar Dewan GOD & hirarki',
            '▸ `/event list|rsvp`: Lihat event aktif & ikut RSVP',
            '▸ `/agenda list`: Lihat jadwal kegiatan mingguan',
            '▸ `/gallery create|latest`: Unggah & lihat karya Galery',
          ].join('\n'),
        },
        {
          name: '◆ Stewardship (GOD Roles Only)',
          value: [
            '▸ `/announce create`: Publikasikan pengumuman (+Pin/Mention)',
            '▸ `/event create` & `/agenda create`: Buat event & jadwal',
            '▸ `/xp-manage grant`: Tambah/kurangi XP Chat/Voice/Total',
            '▸ `/coins-manage grant`: Berikan atau kurangi Gold / Coins member',
            '▸ `/title create|grant`: Buat Title kustom & berikan ke member',
            '▸ `/reputation commend|judge`: Beri penghargaan atau Judgement',
            '▸ `/guild promote`: Verifikasi promosi Rank Human (F-SSS)',
          ].join('\n'),
        },
        {
          name: '◆ Infrastruktur & Pengaturan (Primodial & Titan)',
          value: [
            '▸ `/server-connect` & `/server-disconnect`: Kontrol koneksi',
            '▸ `/server-sync`: Refresh paksa avatar, GOD & channel',
            '▸ `/bot-settings view|set`: Lihat/ubah pengaturan bot live',
          ].join('\n'),
        },
      ],
      withLogoThumbnail: true,
      footerText: 'Pengaturan lengkap juga tersedia di Website Admin Dashboard -> Setting Bot',
      pagePath: '',
    });

    const row = buildWebLinkRow([{ label: 'Buka Portal Amphoreus', pagePath: '' }]);
    await interaction.reply({ embeds: [embed], ...(row ? { components: [row] } : {}) });
    return;
  }

  // ---------------- /bot-settings (High GOD) ----------------
  if (commandName === 'bot-settings') {
    if (!isHighGodMember(interaction.member, cfg.roles)) {
      await interaction.reply({
        embeds: [
          buildDeniedEmbed({
            title: 'Otoritas Tidak Mencukupi',
            description: 'Hanya **Primodial** atau **Titan GOD** yang dapat mengelola `/bot-settings`.',
          }),
        ],
        ephemeral: true,
      });
      return;
    }

    const sub = interaction.options.getSubcommand();
    if (sub === 'view') {
      const embed = createAmphoreusEmbed({
        section: 'Bot Configuration',
        color: EMBED_COLORS.GOLD,
        title: 'Konfigurasi Live Amphoreus Oracle',
        fields: [
          { name: '▸ Status Bridge', value: cfg.connected ? '**TERHUBUNG**' : '**TERPUTUS**', inline: true },
          { name: '▸ Server Aktif', value: `${cfg.activeGuildName || 'Unbound'}\n\`${cfg.activeGuildId || 'None'}\``, inline: true },
          { name: '▸ XP Engine', value: `**${cfg.xpMultiplier}x** (${cfg.xpEnabled ? 'Active' : 'Paused'})`, inline: true },
          { name: '▸ Filter Aktivitas', value: cfg.activityScopeEnabled ? `Aktif (\`${(cfg.activityTargets || []).length}\` target)` : 'Semua Channel', inline: true },
          { name: '▸ Website URL', value: siteUrl, inline: true },
          {
            name: '◆ Channel Bindings',
            value: [
              `▸ Annocement: ${getChannelId('announcements') ? `<#${getChannelId('announcements')}>` : '_Belum diatur_'}`,
              `▸ Event: ${getChannelId('events') ? `<#${getChannelId('events')}>` : '_Belum diatur_'}`,
              `▸ Agenda: ${getChannelId('agenda') ? `<#${getChannelId('agenda')}>` : '_Belum diatur_'}`,
              `▸ Galery: ${getChannelId('gallery') ? `<#${getChannelId('gallery')}>` : '_Belum diatur_'}`,
              `▸ Welcome: ${getChannelId('welcome') ? `<#${getChannelId('welcome')}>` : '_Belum diatur_'} (\`${cfg.welcomeBotMode || 'detect_and_tag'}\`)`,
              `▸ Bot Sapaan: ${getChannelId('greeting') ? `<#${getChannelId('greeting')}>` : '_Belum diatur_'} (${cfg.greetingMessageEnabled !== false ? 'On' : 'Off'})`,
              `▸ Goodbye: ${getChannelId('goodbye') ? `<#${getChannelId('goodbye')}>` : '_Belum diatur_'} (\`${cfg.goodbyeBotMode || 'ignore_bots'}\`)`,
              `▸ Boost Highlight: ${getChannelId('boostHighlight') ? `<#${getChannelId('boostHighlight')}>` : '_Belum diatur_'}`,
              `▸ Notif Naik Level: ${getChannelId('levelUp') ? `<#${getChannelId('levelUp')}>` : '_Belum diatur_'} (${cfg.levelUpNotifyEnabled !== false ? 'On' : 'Off'})`,
              `▸ Notif Naik Tier: ${getChannelId('tierUp') ? `<#${getChannelId('tierUp')}>` : '_Belum diatur_'} (${cfg.tierUpNotifyEnabled !== false ? 'On' : 'Off'})`,
            ].join('\n'),
          },
        ],
        withLogoThumbnail: true,
        footerText: 'Atur filter channel/category di Website Admin Dashboard -> Setting Bot',
        pagePath: 'admin',
      });

      await interaction.reply({ embeds: [embed], ephemeral: true });
      return;
    }

    if (sub === 'set') {
      await interaction.deferReply({ ephemeral: true });
      const patch = {};
      const channelPatch = {};

      const mult = interaction.options.getNumber('xp_multiplier');
      const xpEnabled = interaction.options.getBoolean('xp_enabled');
      const presence = interaction.options.getString('presence');
      const webUrl = interaction.options.getString('website_url');
      const welcomeEnabled = interaction.options.getBoolean('welcome_enabled');
      const greetingEnabled = interaction.options.getBoolean('greeting_enabled');
      const goodbyeEnabled = interaction.options.getBoolean('goodbye_enabled');
      const boostEnabled = interaction.options.getBoolean('boost_enabled');
      const levelNotifyEnabled = interaction.options.getBoolean('level_notify_enabled');
      const tierNotifyEnabled = interaction.options.getBoolean('tier_notify_enabled');

      const chAnn = interaction.options.getChannel('announcements_channel');
      const chEvt = interaction.options.getChannel('events_channel');
      const chAgd = interaction.options.getChannel('agenda_channel');
      const chGal = interaction.options.getChannel('gallery_channel');
      const chWel = interaction.options.getChannel('welcome_channel');
      const chGreet = interaction.options.getChannel('greeting_channel');
      const chBye = interaction.options.getChannel('goodbye_channel');
      const chBoost = interaction.options.getChannel('boost_channel');
      const chLevel = interaction.options.getChannel('level_channel');
      const chTier = interaction.options.getChannel('tier_channel');
      const greetingText = interaction.options.getString('greeting_text');
      const levelText = interaction.options.getString('level_text');
      const tierText = interaction.options.getString('tier_text');

      if (mult !== null) patch.xpMultiplier = mult;
      if (xpEnabled !== null) patch.xpEnabled = xpEnabled;
      if (presence !== null) patch.botPresenceText = presence;
      if (webUrl !== null) patch.websiteUrl = webUrl;
      if (welcomeEnabled !== null) patch.welcomeMessageEnabled = welcomeEnabled;
      if (greetingEnabled !== null) patch.greetingMessageEnabled = greetingEnabled;
      if (goodbyeEnabled !== null) patch.goodbyeMessageEnabled = goodbyeEnabled;
      if (boostEnabled !== null) patch.boostHighlightEnabled = boostEnabled;
      if (levelNotifyEnabled !== null) patch.levelUpNotifyEnabled = levelNotifyEnabled;
      if (tierNotifyEnabled !== null) patch.tierUpNotifyEnabled = tierNotifyEnabled;
      if (greetingText !== null) patch.greetingMessageTemplate = greetingText;
      if (levelText !== null) patch.levelUpMessageTemplate = levelText;
      if (tierText !== null) patch.tierUpMessageTemplate = tierText;

      if (chAnn) channelPatch.announcements = chAnn.id;
      if (chEvt) channelPatch.events = chEvt.id;
      if (chAgd) channelPatch.agenda = chAgd.id;
      if (chGal) channelPatch.gallery = chGal.id;
      if (chWel) channelPatch.welcome = chWel.id;
      if (chGreet) channelPatch.greeting = chGreet.id;
      if (chBye) channelPatch.goodbye = chBye.id;
      if (chBoost) channelPatch.boostHighlight = chBoost.id;
      if (chLevel) channelPatch.levelUp = chLevel.id;
      if (chTier) channelPatch.tierUp = chTier.id;
      if (Object.keys(channelPatch).length > 0) patch.channels = channelPatch;

      patch.updatedBy = interaction.member.displayName || interaction.user.username;
      const updated = await updateBotConfig(patch);

      await interaction.editReply({
        embeds: [
          buildSuccessEmbed({
            section: 'Bot Configuration',
            title: 'Pengaturan Bot Diperbarui',
            description: 'Perubahan konfigurasi langsung tersinkronisasi ke MongoDB & runtime bot.',
            fields: [
              { name: '▸ XP Multiplier', value: `\`${updated.xpMultiplier}x\``, inline: true },
              { name: '▸ XP Engine', value: updated.xpEnabled ? '**Active**' : '**Paused**', inline: true },
              { name: '▸ Welcome / Sapaan / Goodbye', value: `${updated.welcomeMessageEnabled ? 'On' : 'Off'} / ${updated.greetingMessageEnabled !== false ? 'On' : 'Off'} / ${updated.goodbyeMessageEnabled ? 'On' : 'Off'}`, inline: true },
            ],
            pagePath: 'admin',
          }),
        ],
      });
      return;
    }
  }

  // Check active server connection for remaining data-bound commands
  const blockEmbed = ensureConnectedEmbed(interaction);
  if (blockEmbed && !['god-council', 'server-sync'].includes(commandName)) {
    await interaction.reply({ embeds: [blockEmbed], ...(isGodCommand ? { ephemeral: true } : {}) });
    return;
  }

  // ---------------- /leaderboard (Public, 4 Divisions) ----------------
  if (commandName === 'leaderboard') {
    const division = interaction.options.getString('division') || 'both';
    const orderField = division === 'chat' ? 'chatXp' : division === 'voice' ? 'voiceXp' : 'xp';
    await interaction.deferReply();

    const lbQuery = db.collection('leaderboard');
    const snap = await (
      division === 'level'
        ? lbQuery.orderBy('level', 'desc').orderBy('xp', 'desc')
        : lbQuery.orderBy(orderField, 'desc')
    )
      .limit(10)
      .get();
    const row = buildWebLinkRow([{ label: 'Buka Leaderboard Lengkap', pagePath: 'leaderboard' }]);

    if (snap.empty) {
      await interaction.editReply({
        embeds: [
          buildNoticeEmbed({
            section: 'Hall of Fame',
            color: EMBED_COLORS.GOLD,
            title: 'Leaderboard Masih Kosong',
            description: 'Belum ada aktivitas warga Amphoreus yang tercatat di MongoDB.',
            pagePath: 'leaderboard',
            footerText: 'Amphoreus Universe · Leaderboard',
          }),
        ],
        ...(row ? { components: [row] } : {}),
      });
      return;
    }

    const lines = snap.docs.map((docSnap, idx) => {
      const m = docSnap.data();
      const rankNum = String(idx + 1).padStart(2, '0');
      const marker = idx < 3 ? '◆' : '◇';
      const tierTag = m.hasGodRole ? `GOD · ${m.tier || 'Mortal'}` : m.tier || 'Mortal';
      const lvl = Math.max(1, Number(m.level) || computeLevelFromXp(m.xp || 0));
      if (division === 'level') {
        const lvlProg = formatLevelProgress(m.xp || 0, lvl);
        return `${marker} \`#${rankNum}\` **${m.displayName || m.username}** · \`${tierTag}\`\n   \`LV.${lvl}\` ┃ **${lvlProg.pct}%** ke \`LV.${lvl + 1}\` · ${(m.xp || 0).toLocaleString()} XP`;
      }
      const score =
        division === 'chat'
          ? `**${(m.chatXp || 0).toLocaleString()} XP** · ${(m.messages || 0).toLocaleString()} msgs`
          : division === 'voice'
            ? `**${(m.voiceXp || 0).toLocaleString()} XP** · ${Math.floor((m.voiceMinutes || 0) / 60)}h ${(m.voiceMinutes || 0) % 60}m`
            : `**${(m.xp || 0).toLocaleString()} XP**`;
      return `${marker} \`#${rankNum}\` **${m.displayName || m.username}** · \`${tierTag}\`\n   \`LV.${lvl}\` ┃ ${score}`;
    });

    const titleSuffix =
      division === 'chat'
        ? 'Divisi Chat'
        : division === 'voice'
          ? 'Divisi Voice'
          : division === 'level'
            ? 'Divisi Level'
            : 'Divisi Chat & Voice';
    const divColor =
      division === 'chat'
        ? EMBED_COLORS.COBALT
        : division === 'voice'
          ? EMBED_COLORS.LAUREL
          : division === 'level'
            ? EMBED_COLORS.BRONZE
            : EMBED_COLORS.GOLD;
    const leaderAvatar = filterPublicUrl(snap.docs[0]?.data()?.avatar);

    const embed = createAmphoreusEmbed({
      section: 'Hall of Fame',
      color: divColor,
      title: `Amphoreus Leaderboard · ${titleSuffix}`,
      description: `Top **${snap.size}** warga paling aktif pada kategori **${titleSuffix}**.\n\n${lines.join('\n')}`,
      thumbnailUrl: leaderAvatar,
      withLogoThumbnail: true,
      pagePath: 'leaderboard',
      footerText: 'Disinkronkan realtime dengan MongoDB Atlas',
    });

    await interaction.editReply({ embeds: [embed], ...(row ? { components: [row] } : {}) });
    return;
  }

  // ---------------- /profile (Public) ----------------
  if (commandName === 'profile') {
    const targetUser = interaction.options.getUser('member') || interaction.user;
    await interaction.deferReply();

    const targetMember = interaction.guild
      ? await interaction.guild.members.fetch(targetUser.id).catch(() => null)
      : null;
    const allSnap = await db.collection('leaderboard').get();
    const allRows = allSnap.docs.map((d) => {
      const data = d.data();
      const chatXp = data.chatXp ?? Math.round((data.xp || 0) * 0.56);
      const voiceXp = data.voiceXp ?? Math.max(0, (data.xp || 0) - chatXp);
      const totalXp = data.xp ?? chatXp + voiceXp;
      return {
        ...data,
        chatXp,
        voiceXp,
        xp: totalXp,
        level: Math.max(1, Number(data.level) || computeLevelFromXp(totalXp)),
      };
    });

    const byCombined = [...allRows].sort((a, b) => (b.xp || 0) - (a.xp || 0));
    const byLevel = [...allRows].sort((a, b) => (b.level || 1) - (a.level || 1) || (b.xp || 0) - (a.xp || 0));
    const byChat = [...allRows].sort((a, b) => (b.chatXp || 0) - (a.chatXp || 0));
    const byVoice = [...allRows].sort((a, b) => (b.voiceXp || 0) - (a.voiceXp || 0));

    const combinedIdx = byCombined.findIndex((r) => r.discordId === targetUser.id);
    const levelIdx = byLevel.findIndex((r) => r.discordId === targetUser.id);
    const chatIdx = byChat.findIndex((r) => r.discordId === targetUser.id);
    const voiceIdx = byVoice.findIndex((r) => r.discordId === targetUser.id);
    const record = combinedIdx >= 0 ? byCombined[combinedIdx] : null;

    const gamesSnap = await db.collection('gamesConnections').where('discordId', '==', targetUser.id).get();
    const advSnap = await db.collection('adventurers').doc(targetUser.id).get();
    const advData = advSnap.exists ? advSnap.data() : null;
    let equippedTitleName = 'Belum Dipasang';
    if (record?.equippedTitleId) {
      const ttlSnap = await db.collection('titles').doc(record.equippedTitleId).get();
      if (ttlSnap.exists) equippedTitleName = `${ttlSnap.data().name} (${ttlSnap.data().rarity})`;
    }
    const avatar = getMemberAvatarUrl(targetMember, targetUser) || record?.avatar;
    const safeAvatar = filterPublicUrl(avatar);
    const godIdentity = targetMember
      ? resolveMemberGodIdentity(targetMember, cfg.roles)
      : { tier: record?.tier || 'Mortal', hasGodRole: Boolean(record?.hasGodRole) };
    const voiceMin = record?.voiceMinutes || 0;
    const repScore = record?.reputation ?? 0;
    const lvlProg = formatLevelProgress(record?.xp || 0, record?.level || 1);
    const splitBar = buildSplitBar(record?.chatXp || 0, record?.voiceXp || 0, 10);
    const repSpectrum = buildReputationSpectrum(repScore);
    const displayName = record?.displayName || targetMember?.displayName || targetUser.globalName || targetUser.username;
    const streakSummary = getLiveStreakSummary(record || {});

    const embed = createAmphoreusEmbed({
      section: 'Citizen Dossier',
      color: repScore <= -200 ? EMBED_COLORS.OBSIDIAN : godIdentity.hasGodRole ? EMBED_COLORS.GOLD : EMBED_COLORS.COBALT,
      authorName: `${displayName} · @${targetUser.username}`,
      authorIconUrl: safeAvatar,
      title: equippedTitleName !== 'Belum Dipasang' ? `Title: ${equippedTitleName}` : `Arsip Warga · ${displayName}`,
      description: [
        record?.bio ? `> *${record.bio}*` : '> *Citizen of Amphoreus Universe.*',
        `**Progress Level \`LV.${record?.level || 1}\`**`,
        `${lvlProg.bar} · \`${(record?.xp || 0).toLocaleString()} / ${lvlProg.nextTotalXp.toLocaleString()} XP\``,
      ].join('\n\n'),
      fields: [
        { name: '▸ Order & Status', value: formatTierCrest(godIdentity.tier, godIdentity.hasGodRole), inline: true },
        {
          name: '▸ Adventurer Guild',
          value: advData
            ? `${advData.guildRace || 'Human'} · ${advData.guildClass} (\`Rank ${advData.guildRank || 'F'}\`)`
            : 'Belum Terdaftar',
          inline: true,
        },
        {
          name: '▸ Treasury & Game',
          value: `**${(record?.coins ?? 250).toLocaleString()}** Coins · **${gamesSnap.size}** Game`,
          inline: true,
        },
        {
          name: '▸ Daily Streak',
          value: `**${streakSummary.longLabel}**`,
          inline: true,
        },
        {
          name: '▸ Posisi Peringkat',
          value: `Total **${combinedIdx >= 0 ? `#${combinedIdx + 1}` : '--'}** ┃ Level **${levelIdx >= 0 ? `#${levelIdx + 1}` : '--'}** ┃ Chat **${chatIdx >= 0 ? `#${chatIdx + 1}` : '--'}** ┃ Voice **${voiceIdx >= 0 ? `#${voiceIdx + 1}` : '--'}**`,
          inline: false,
        },
        {
          name: '▸ Distribusi Aktivitas',
          value: `${splitBar}\nChat: \`${(record?.messages || 0).toLocaleString()} msgs\` (${(record?.chatXp || 0).toLocaleString()} XP) · Voice: \`${Math.floor(voiceMin / 60)}h ${voiceMin % 60}m\` (${(record?.voiceXp || 0).toLocaleString()} XP)`,
          inline: false,
        },
        {
          name: '▸ Spektrum Reputasi',
          value: `${repSpectrum} **${getBotReputationLabel(repScore)}**`,
          inline: false,
        },
      ],
      thumbnailUrl: safeAvatar,
      withLogoThumbnail: true,
      pagePath: 'profile',
      footerText: 'Amphoreus Citizen Profile · Synchronized',
    });

    const row = buildWebLinkRow([
      { label: 'Buka Halaman Profil', pagePath: 'profile' },
      { label: 'Adventurer Guild', pagePath: 'guild' },
      { label: 'Leaderboard', pagePath: 'leaderboard' },
    ]);

    await interaction.editReply({ embeds: [embed], ...(row ? { components: [row] } : {}) });
    return;
  }

  // ---------------- /stats (Public) ----------------
  if (commandName === 'stats') {
    const targetUser = interaction.options.getUser('member') || interaction.user;
    await interaction.deferReply();

    const docSnap = await db.collection('leaderboard').doc(targetUser.id).get();
    const data = docSnap.exists ? docSnap.data() : null;
    const row = buildWebLinkRow([{ label: 'Buka Profil Lengkap', pagePath: 'profile' }]);

    if (!data) {
      await interaction.editReply({
        embeds: [
          buildNoticeEmbed({
            section: 'Activity Telemetry',
            color: EMBED_COLORS.SLATE,
            title: 'Statistik Aktivitas Belum Tersedia',
            description: `**@${targetUser.username}** belum memiliki catatan XP.\nMulai berinteraksi di channel teks atau voice yang dipantau untuk mencatat aktivitas.`,
            pagePath: 'profile',
          }),
        ],
        ...(row ? { components: [row] } : {}),
      });
      return;
    }

    const safeAvatar = filterPublicUrl(data.avatar || targetUser.displayAvatarURL({ size: 256, extension: 'png' }));
    const lvlProg = formatLevelProgress(data.xp || 0, data.level || 1);
    const splitBar = buildSplitBar(data.chatXp || 0, data.voiceXp || 0, 10);
    const voiceMin = data.voiceMinutes || 0;
    const streakSummary = getLiveStreakSummary(data);

    const embed = createAmphoreusEmbed({
      section: 'Activity Telemetry',
      color: data.hasGodRole ? EMBED_COLORS.GOLD : EMBED_COLORS.LAUREL,
      title: `Telemetri Aktivitas · ${data.displayName || targetUser.username}`,
      description: `**Progress Level \`LV.${data.level || 1}\`**\n${lvlProg.bar} · \`${(data.xp || 0).toLocaleString()} / ${lvlProg.nextTotalXp.toLocaleString()} XP\``,
      fields: [
        { name: '▸ Order / Hierarchy', value: formatTierCrest(data.tier || 'Mortal', Boolean(data.hasGodRole)), inline: true },
        { name: '▸ Total Points', value: `**${(data.xp || 0).toLocaleString()} XP**`, inline: true },
        {
          name: '▸ Active Streak',
          value: `**${streakSummary.longLabel}**`,
          inline: true,
        },
        { name: '▸ Keseimbangan Aktivitas', value: splitBar, inline: false },
        { name: '▸ Chat Record', value: `\`${(data.messages || 0).toLocaleString()} pesan\` · **${(data.chatXp || 0).toLocaleString()} XP**`, inline: true },
        { name: '▸ Voice Record', value: `\`${Math.floor(voiceMin / 60)}h ${voiceMin % 60}m\` · **${(data.voiceXp || 0).toLocaleString()} XP**`, inline: true },
      ],
      thumbnailUrl: safeAvatar,
      withLogoThumbnail: true,
      pagePath: 'profile',
      footerText: 'Amphoreus Activity Telemetry · Real-time',
    });

    await interaction.editReply({ embeds: [embed], ...(row ? { components: [row] } : {}) });
    return;
  }

  // ---------------- /event (list | rsvp | create) ----------------
  if (commandName === 'event') {
    const sub = interaction.options.getSubcommand();

    if (sub === 'list') {
      await interaction.deferReply();
      const snap = await db.collection('events').orderBy('startsAt', 'asc').limit(8).get();
      const row = buildWebLinkRow([{ label: 'Buka Halaman Event', pagePath: 'event' }]);

      if (snap.empty) {
        await interaction.editReply({
          embeds: [
            buildNoticeEmbed({
              section: 'Sanctuary Events',
              color: EMBED_COLORS.GOLD,
              title: 'Belum Ada Event Aktif',
              description: 'Saat ini belum ada event terjadwal di MongoDB.\nPantau pengumuman Dewan GOD atau buat via `/event create`.',
              pagePath: 'event',
            }),
          ],
          ...(row ? { components: [row] } : {}),
        });
        return;
      }

      const lines = snap.docs.map((d) => {
        const e = d.data();
        const slots = `${(e.attendees || []).length}/${e.maxParticipants || 50}`;
        return `◆ **${e.title}** · \`${e.category}\`\n• ID: \`${e.id}\` ┃ Game: \`${e.game}\` ┃ Mulai: \`${e.startsAt}\` ┃ RSVP: \`${slots}\``;
      });

      const embed = createAmphoreusEmbed({
        section: 'Sanctuary Events',
        color: EMBED_COLORS.GOLD,
        title: 'Kalender Event Amphoreus',
        description: `${lines.join('\n\n')}\n\nGunakan \`/event rsvp event_id:<ID>\` untuk ikut atau membatalkan partisipasi.`,
        withLogoThumbnail: true,
        pagePath: 'event',
        footerText: 'Amphoreus Event Chronicle',
      });

      await interaction.editReply({ embeds: [embed], ...(row ? { components: [row] } : {}) });
      return;
    }

    if (sub === 'rsvp') {
      await interaction.deferReply();
      const eventId = interaction.options.getString('event_id', true).trim();
      const evtRef = db.collection('events').doc(eventId);
      const evtSnap = await evtRef.get();
      if (!evtSnap.exists) {
        await interaction.editReply({
          embeds: [
            buildDeniedEmbed({
              section: 'Event RSVP',
              title: 'Event Tidak Ditemukan',
              description: `Event dengan ID \`${eventId}\` tidak ditemukan di database.`,
              hint: 'Periksa daftar Event yang tersedia menggunakan `/event list`.',
              pagePath: 'event',
            }),
          ],
        });
        return;
      }

      const evt = evtSnap.data();
      const handle = interaction.user.username;
      const attendees = Array.isArray(evt.attendees) ? evt.attendees : [];
      const joined = attendees.includes(handle);
      const nextAttendees = joined ? attendees.filter((a) => a !== handle) : [...attendees, handle];
      await evtRef.update({ attendees: nextAttendees, _serverSyncedAt: FieldValue.serverTimestamp() });

      const maxSlots = evt.maxParticipants || 50;
      const pct = Math.min(100, Math.round((nextAttendees.length / Math.max(1, maxSlots)) * 100));
      const row = buildWebLinkRow([{ label: 'Lihat Detail Event', pagePath: 'event' }]);

      const statusEmbed = joined
        ? buildNoticeEmbed({
            section: 'Event RSVP',
            color: EMBED_COLORS.SLATE,
            title: `Partisipasi Dibatalkan · ${evt.title}`,
            description: 'Nama Anda telah dihapus dari daftar peserta Event.',
            fields: [
              { name: '▸ Slot Terisi', value: `${buildMeterBar(pct, 10)} (\`${nextAttendees.length}/${maxSlots}\`)`, inline: false },
            ],
            pagePath: 'event',
          })
        : buildSuccessEmbed({
            section: 'Event RSVP',
            title: `RSVP Terkonfirmasi · ${evt.title}`,
            description: 'Kehadiran Anda telah dicatat dan disinkronkan ke website Amphoreus.',
            fields: [
              { name: '▸ Jadwal & Kanal', value: `\`${evt.startsAt}\` @ \`${evt.channelName || 'Discord'}\``, inline: true },
              { name: '▸ Slot Terisi', value: `${buildMeterBar(pct, 10)} (\`${nextAttendees.length}/${maxSlots}\`)`, inline: false },
            ],
            pagePath: 'event',
          });

      await interaction.editReply({ embeds: [statusEmbed], ...(row ? { components: [row] } : {}) });
      return;
    }

    if (!isGodMember(interaction.member, cfg.roles)) {
      await interaction.reply({
        embeds: [
          buildDeniedEmbed({
            section: 'Council Gate',
            title: 'Akses Terbatas Dewan GOD',
            description: 'Hanya **Dewan GOD** (Primodial, Titan, Olimpus, Demigod) yang dapat menerbitkan Event.',
            pagePath: 'staff',
          }),
        ],
        ephemeral: true,
      });
      return;
    }
    await interaction.deferReply({ ephemeral: true });

    const hostTier = resolveGodTierFromMember(interaction.member, cfg.roles);
    const id = `evt-${Date.now()}`;
    const eventDoc = {
      id,
      title: interaction.options.getString('title', true),
      description: interaction.options.getString('description', true),
      game: interaction.options.getString('game', true),
      category: interaction.options.getString('category', true),
      startsAt: interaction.options.getString('starts_at', true),
      channelName: interaction.options.getString('channel') || `#${interaction.channel?.name || 'events'}`,
      location: `Discord ${interaction.options.getString('channel') || `#${interaction.channel?.name || 'events'}`}`,
      hostName: interaction.member.displayName || interaction.user.username,
      hostTier,
      imageUrl:
        interaction.options.getString('image_url') ||
        'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?auto=format&fit=crop&w=1400&q=80',
      maxParticipants: interaction.options.getInteger('max_slots') || 50,
      attendees: [],
      status: 'upcoming',
      reward: interaction.options.getString('reward') || 'Community Laurel & XP',
      createdAt: new Date().toISOString(),
      _serverSyncedAt: FieldValue.serverTimestamp(),
    };

    await db.collection('events').doc(id).set(eventDoc);
    pushWebsiteNotification({
      category: 'event',
      scope: 'global',
      title: `Event Baru · ${eventDoc.title}`,
      message: `${eventDoc.game} di ${eventDoc.channelName} (${eventDoc.startsAt}).`,
      badgeText: eventDoc.category || 'Event',
      actorName: eventDoc.hostName,
      linkPage: 'event',
    }).catch(() => {});

    const targetChannelId = getChannelId('events');
    const eventEmbed = buildEventEmbed(eventDoc);
    const payload = {
      embeds: [eventEmbed],
      components: [buildEventRsvpRow(id)],
    };

    let broadcastNote = 'Diterbitkan ke database & halaman Event website.';
    let sentMsg = null;
    const destChannel = targetChannelId
      ? await interaction.client.channels.fetch(targetChannelId).catch(() => null)
      : interaction.channel;
    if (destChannel && destChannel.isTextBased()) {
      sentMsg = await destChannel.send(payload).catch(() => null);
      if (sentMsg?.id) {
        broadcastNote = `Diterbitkan ke <#${destChannel.id}>, database & halaman Event website.`;
      }
    }

    const confirmEmbed = buildSuccessEmbed({
      section: 'Sanctuary Events',
      title: 'Event Baru Berhasil Diterbitkan',
      description: `${broadcastNote}\nEvent ID: \`${id}\``,
      pagePath: 'event',
    });

    const replyMsg = await interaction.editReply({ embeds: [confirmEmbed, eventEmbed], components: [buildEventRsvpRow(id)] });
    await saveDiscordContentMeta('events', id, {
      sentMsg,
      replyMsg,
      fallbackChannelId: sentMsg?.channelId || targetChannelId || interaction.channelId,
    });
    return;
  }

  // ---------------- /agenda (list | create) ----------------
  if (commandName === 'agenda') {
    const sub = interaction.options.getSubcommand();

    if (sub === 'list') {
      await interaction.deferReply();
      const snap = await db.collection('agenda').orderBy('dateISO', 'asc').limit(10).get();
      const row = buildWebLinkRow([{ label: 'Buka Halaman Agenda', pagePath: 'agenda' }]);

      if (snap.empty) {
        await interaction.editReply({
          embeds: [
            buildNoticeEmbed({
              section: 'Sanctuary Schedule',
              color: EMBED_COLORS.LAUREL,
              title: 'Jadwal Agenda Kosong',
              description: 'Belum ada jadwal Agenda yang tercatat di MongoDB saat ini.',
              pagePath: 'agenda',
            }),
          ],
          ...(row ? { components: [row] } : {}),
        });
        return;
      }

      const lines = snap.docs.map((d) => {
        const s = d.data();
        return `◆ **${s.title}** · \`${s.category}\`\n• \`${s.dayLabel}\` (\`${s.dateISO}\`) ┃ \`${s.timeRange}\` @ \`${s.channelName}\``;
      });

      const embed = createAmphoreusEmbed({
        section: 'Sanctuary Schedule',
        color: EMBED_COLORS.LAUREL,
        title: 'Jadwal Agenda Amphoreus',
        description: lines.join('\n\n'),
        withLogoThumbnail: true,
        pagePath: 'agenda',
        footerText: 'Amphoreus Weekly Dispatch',
      });

      await interaction.editReply({ embeds: [embed], ...(row ? { components: [row] } : {}) });
      return;
    }

    if (!isGodMember(interaction.member, cfg.roles)) {
      await interaction.reply({
        embeds: [
          buildDeniedEmbed({
            section: 'Council Gate',
            title: 'Akses Terbatas Dewan GOD',
            description: 'Hanya **Dewan GOD** yang dapat menambahkan jadwal Agenda.',
            pagePath: 'staff',
          }),
        ],
        ephemeral: true,
      });
      return;
    }
    await interaction.deferReply({ ephemeral: true });

    const id = `agd-${Date.now()}`;
    const slot = {
      id,
      title: interaction.options.getString('title', true),
      dayLabel: interaction.options.getString('day_label', true),
      dateISO: interaction.options.getString('date_iso', true),
      timeRange: interaction.options.getString('time_range', true),
      channelName: interaction.options.getString('channel', true),
      category: interaction.options.getString('category', true),
      description: interaction.options.getString('description') || '',
      hostName: interaction.member.displayName || interaction.user.username,
      hostTier: resolveGodTierFromMember(interaction.member, cfg.roles),
      status: 'upcoming',
      createdAt: new Date().toISOString(),
      _serverSyncedAt: FieldValue.serverTimestamp(),
    };

    await db.collection('agenda').doc(id).set(slot);
    pushWebsiteNotification({
      category: 'agenda',
      scope: 'global',
      title: `Agenda Baru · ${slot.title}`,
      message: `${slot.dayLabel} (${slot.dateISO}, ${slot.timeRange}) di ${slot.channelName}.`,
      badgeText: slot.category || 'Agenda',
      actorName: slot.hostName,
      linkPage: 'agenda',
    }).catch(() => {});
    const embed = buildAgendaEmbed(slot);
    const row = buildWebLinkRow([{ label: 'Buka Halaman Agenda', pagePath: 'agenda' }]);

    const targetChannelId = getChannelId('agenda');
    let broadcastNote = 'Agenda baru tersimpan ke database & website.';
    let sentMsg = null;
    const destChannel = targetChannelId
      ? await interaction.client.channels.fetch(targetChannelId).catch(() => null)
      : interaction.channel;
    if (destChannel && destChannel.isTextBased()) {
      sentMsg = await destChannel.send({ embeds: [embed] }).catch(() => null);
      if (sentMsg?.id) {
        broadcastNote = `Agenda dikirim ke <#${destChannel.id}> dan disinkronkan ke website.`;
      }
    }

    const confirmEmbed = buildSuccessEmbed({
      section: 'Sanctuary Schedule',
      title: 'Agenda Baru Disimpan',
      description: `${broadcastNote}\nSlot ID: \`${id}\``,
      pagePath: 'agenda',
    });

    const replyMsg = await interaction.editReply({ embeds: [confirmEmbed, embed], ...(row ? { components: [row] } : {}) });
    await saveDiscordContentMeta('agenda', id, {
      sentMsg,
      replyMsg,
      fallbackChannelId: sentMsg?.channelId || targetChannelId || interaction.channelId,
    });
    return;
  }

  // ---------------- /announce create (GOD Only) ----------------
  if (commandName === 'announce') {
    if (!isGodMember(interaction.member, cfg.roles)) {
      await interaction.reply({
        embeds: [
          buildDeniedEmbed({
            section: 'Council Gate',
            title: 'Akses Terbatas Dewan GOD',
            description: 'Hanya **Dewan GOD** yang berwenang menerbitkan pengumuman resmi.',
            pagePath: 'staff',
          }),
        ],
        ephemeral: true,
      });
      return;
    }
    await interaction.deferReply({ ephemeral: true });

    const id = `ann-${Date.now()}`;
    const pingRole = interaction.options.getRole('ping_role');
    const resolvedMentionTarget = pingRole
      ? pingRole.id === interaction.guildId
        ? 'everyone'
        : pingRole.id
      : cfg.announcementMentionTarget || 'everyone';
    const mentionOpts = resolveAnnouncementMentionPayload(resolvedMentionTarget, interaction.guild);
    const ann = {
      id,
      title: interaction.options.getString('title', true),
      body: interaction.options.getString('body', true),
      category: interaction.options.getString('category') || 'Decree',
      priority: interaction.options.getBoolean('pinned') ? 'pinned' : 'normal',
      mentionTarget: resolvedMentionTarget,
      authorName: interaction.member.displayName || interaction.user.username,
      authorTier: resolveGodTierFromMember(interaction.member, cfg.roles),
      authorAvatar: getMemberAvatarUrl(interaction.member, interaction.user),
      tags: ['Discord', 'GOD Dispatch'],
      createdAt: new Date().toISOString(),
      _serverSyncedAt: FieldValue.serverTimestamp(),
    };

    await db.collection('announcements').doc(id).set(ann);
    pushWebsiteNotification({
      category: 'announcement',
      scope: 'global',
      title: `Annocement Baru · ${ann.title}`,
      message: String(ann.body || '').replace(/\s+/g, ' ').trim().slice(0, 180),
      badgeText: ann.priority === 'pinned' ? 'Pinned' : ann.category || 'Decree',
      actorName: ann.authorName,
      actorAvatar: ann.authorAvatar || '',
      linkPage: 'annocement',
    }).catch(() => {});
    const embed = buildAnnouncementEmbed(ann);
    const row = buildWebLinkRow([{ label: 'Buka Pengumuman Website', pagePath: 'annocement' }]);

    const targetChannelId = getChannelId('announcements');
    let broadcastNote = 'Pengumuman tersinkronisasi ke database & halaman Announcement website.';
    let postedMessageMeta = null;
    const destChannel = targetChannelId
      ? await interaction.client.channels.fetch(targetChannelId).catch(() => null)
      : interaction.channel;
    if (destChannel && destChannel.isTextBased()) {
      const sentMsg = await destChannel.send({ ...mentionOpts, embeds: [embed] }).catch(() => null);
      if (sentMsg?.id) {
        broadcastNote = `Dikirim ke <#${destChannel.id}> dan disinkronkan ke website.`;
        postedMessageMeta = {
          discordMessageId: sentMsg.id,
          discordChannelId: sentMsg.channelId || destChannel.id,
          discordUpdatedAt: new Date().toISOString(),
        };
      }
    }

    const confirmEmbed = buildSuccessEmbed({
      section: 'GOD Decree',
      title: 'Dekret Pengumuman Diterbitkan',
      description: `${broadcastNote}\nArsip ID: \`${id}\``,
      pagePath: 'annocement',
    });

    await interaction.editReply({
      embeds: [confirmEmbed, embed],
      ...(row ? { components: [row] } : {}),
    });

    if (postedMessageMeta) {
      await db.collection('announcements').doc(id).set(postedMessageMeta, { merge: true }).catch(() => {});
    }
    return;
  }

  // ---------------- /gallery (create | latest) ----------------
  if (commandName === 'gallery') {
    const sub = interaction.options.getSubcommand();
    const row = buildWebLinkRow([{ label: 'Buka Galery Lengkap', pagePath: 'galery' }]);

    if (sub === 'latest') {
      await interaction.deferReply();
      const snap = await db.collection('gallery').orderBy('createdAt', 'desc').limit(5).get();
      if (snap.empty) {
        await interaction.editReply({
          embeds: [
            buildNoticeEmbed({
              section: 'Visual Archive',
              color: EMBED_COLORS.GOLD,
              title: 'Galery Masih Kosong',
              description: 'Belum ada karya visual tersimpan.\nJadilah yang pertama mengunggah karya melalui `/gallery create`.',
              pagePath: 'galery',
            }),
          ],
          ...(row ? { components: [row] } : {}),
        });
        return;
      }

      const lines = snap.docs.map((d, idx) => {
        const g = d.data();
        return `◆ \`#${idx + 1}\` **${g.title}** · \`${g.category}\`\n• Seniman: **${g.artistName}** (\`${g.artistHandle}\`)`;
      });

      const firstMedia = prepareDiscordMedia(snap.docs[0]?.data()?.imageUrl, 'gallery-latest');
      const embed = createAmphoreusEmbed({
        section: 'Visual Archive',
        color: EMBED_COLORS.GOLD,
        title: 'Kurasi Karya Terbaru · Amphoreus Galery',
        description: lines.join('\n\n'),
        imageUrl: firstMedia.imageUrl,
        withLogoThumbnail: !firstMedia.imageUrl,
        pagePath: 'galery',
        footerText: 'Amphoreus Curated Plates · Live Archive',
      });

      await interaction.editReply({
        embeds: [embed],
        ...(firstMedia.files.length > 0 ? { files: firstMedia.files } : {}),
        ...(row ? { components: [row] } : {}),
      });
      return;
    }

    await interaction.deferReply();
    const attachment = interaction.options.getAttachment('image');
    const url = attachment?.url || interaction.options.getString('image_url');
    if (!url) {
      await interaction.editReply({
        embeds: [
          buildDeniedEmbed({
            section: 'Visual Archive',
            title: 'Berkas Gambar Diperlukan',
            description: 'Silakan lampirkan file gambar pada opsi `image` atau tempel tautan publik pada `image_url`.',
            pagePath: 'galery',
          }),
        ],
      });
      return;
    }

    const id = `gal-${Date.now()}`;
    const plate = {
      id,
      title: interaction.options.getString('title', true),
      category: interaction.options.getString('category', true),
      imageUrl: url,
      caption: interaction.options.getString('caption') || '',
      artistName: interaction.member?.displayName || interaction.user.username,
      artistHandle: `@${interaction.user.username}`,
      artistDiscordId: interaction.user.id,
      artistTier: resolveGodTierFromMember(interaction.member, cfg.roles),
      likes: 0,
      likedBy: [],
      createdAt: new Date().toISOString(),
      _serverSyncedAt: FieldValue.serverTimestamp(),
    };

    await db.collection('gallery').doc(id).set(plate);
    pushWebsiteNotification({
      category: 'gallery',
      scope: 'global',
      title: `Karya Galery Baru · ${plate.title}`,
      message: plate.caption ? String(plate.caption).slice(0, 160) : `Dipublikasikan oleh ${plate.artistName}.`,
      badgeText: plate.category || 'Galery',
      actorName: plate.artistName,
      linkPage: 'galery',
    }).catch(() => {});
    const embed = buildGalleryEmbed(plate);

    const targetChannelId = getChannelId('gallery');
    let broadcastNote = 'Karya visual berhasil diterbitkan ke halaman Galery website.';
    let sentMsg = null;
    if (targetChannelId && targetChannelId !== interaction.channelId) {
      const ch = await interaction.client.channels.fetch(targetChannelId).catch(() => null);
      if (ch && ch.isTextBased()) {
        sentMsg = await ch.send({ embeds: [embed] });
        broadcastNote = `Dipublikasikan ke <#${targetChannelId}> dan halaman Galery website.`;
      }
    }

    const confirmEmbed = buildSuccessEmbed({
      section: 'Visual Archive',
      title: 'Karya Visual Diterbitkan',
      description: `${broadcastNote}\nPlate ID: \`${id}\``,
      pagePath: 'galery',
    });

    const replyMsg = await interaction.editReply({ embeds: [confirmEmbed, embed], ...(row ? { components: [row] } : {}) });
    await saveDiscordContentMeta('gallery', id, {
      sentMsg,
      replyMsg,
      fallbackChannelId: sentMsg ? targetChannelId : interaction.channelId,
    });
    return;
  }

  // ---------------- /games (link | list) ----------------
  if (commandName === 'games') {
    const sub = interaction.options.getSubcommand();
    await interaction.deferReply();
    const row = buildWebLinkRow([{ label: 'Buka Games Connection', pagePath: 'games-connection' }]);

    if (sub === 'link') {
      const selectedGame = interaction.options.getString('game', true);
      const customGame = String(interaction.options.getString('custom_game') || '').trim();
      const game = selectedGame === '__custom_competitive__' ? customGame || 'Competitive Game' : selectedGame;
      const uid = interaction.options.getString('uid', true);
      const region = interaction.options.getString('region', true);
      const mainOpt = String(interaction.options.getString('main') || '').trim();
      const ign = String(interaction.options.getString('ign') || '').trim();
      const rank = String(interaction.options.getString('rank') || '').trim();
      const gameMode = String(interaction.options.getString('game_mode') || '').trim();
      const serverIp = String(interaction.options.getString('server_ip') || '').trim();
      const docId = `${interaction.user.id}-${game.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;

      const rpgSet = new Set([
        'Honkai: Star Rail',
        'Genshin Impact',
        'Wuthering Waves',
        'Zenless Zone Zero',
        'Arknights: Endfield',
        'Silver Palace',
      ]);
      const isMc = game.toLowerCase().startsWith('minecraft');
      const category = isMc ? 'minecraft' : rpgSet.has(game) ? 'rpg' : 'competitive';
      const isComp = category === 'competitive';

      const soloInput = interaction.options.getBoolean('solo') ?? false;
      const lfpOpt = interaction.options.getBoolean('lfp');
      const lfgOpt = interaction.options.getBoolean('lfg');
      const soloPlay = soloInput;
      const lookingForParty = soloPlay ? false : lfpOpt ?? !lfgOpt;
      const lookingForGuild = soloPlay ? false : Boolean(lfgOpt);
      const playPreference = isComp ? interaction.options.getString('mode') || 'Competitive' : '';
      const godIdentity = interaction.member
        ? resolveMemberGodIdentity(interaction.member, cfg.roles)
        : { tier: 'Mortal', hasGodRole: false };

      const roleSummary =
        category === 'rpg'
          ? mainOpt
          : category === 'minecraft'
            ? [region, mainOpt ? `v${mainOpt}` : '', gameMode].filter(Boolean).join(' · ')
            : [ign, rank, gameMode].filter(Boolean).join(' · ') || mainOpt;

      const payload = {
        id: docId,
        discordId: interaction.user.id,
        username: interaction.user.username,
        avatar: getMemberAvatarUrl(interaction.member, interaction.user),
        tier: godIdentity.tier,
        hasGodRole: godIdentity.hasGodRole,
        category,
        game,
        uid,
        serverRegion: region,
        inGameUsername: isComp ? ign : '',
        highRank: isComp ? rank : '',
        gameMode: isComp || isMc ? gameMode : '',
        highlightedChar: category === 'rpg' ? mainOpt : '',
        serverIp: isMc ? serverIp : '',
        minecraftEdition: isMc ? region : '',
        minecraftVersion: isMc ? mainOpt : '',
        roleOrMain: roleSummary,
        lookingForParty,
        lookingForGuild,
        soloPlay,
        lookingForGroup: lookingForGuild,
        playPreference,
        note: interaction.options.getString('note') || '',
        updatedAt: new Date().toISOString(),
        _serverSyncedAt: FieldValue.serverTimestamp(),
      };

      const statusText = [
        lookingForParty ? 'LFP (Looking For Party)' : null,
        lookingForGuild ? 'LFG (Looking For Guild)' : null,
        soloPlay ? 'Solo Play' : null,
        playPreference ? `Gaya: ${playPreference}` : null,
      ]
        .filter(Boolean)
        .join(' · ');

      const detailFieldName =
        category === 'rpg'
          ? '▸ UID & Highlighted Char'
          : category === 'minecraft'
            ? '▸ Username & Server IP'
            : '▸ ID, IGN & High Rank';
      const detailFieldVal =
        category === 'rpg'
          ? `\`${uid}\` · ${mainOpt || 'Open Squad'}`
          : category === 'minecraft'
            ? `\`${uid}\` · ${serverIp || 'Private / Friends'}${gameMode ? ` (${gameMode})` : ''}`
            : `\`${uid}\`${ign ? ` · **${ign}**` : ''}${rank ? ` · \`${rank}\`` : ''}${gameMode ? ` (${gameMode})` : ''}`;

      await db.collection('gamesConnections').doc(docId).set(payload, { merge: true });
      await interaction.editReply({
        embeds: [
          buildSuccessEmbed({
            section: 'Games Connection',
            title: `Identitas ${game} Berhasil Ditautkan`,
            description: 'Profil game Anda kini tampil secara realtime di direktori Games Connection website.',
            fields: [
              { name: '▸ Game & Server/Edition', value: `**${game}** (\`${region}\`)`, inline: true },
              { name: detailFieldName, value: detailFieldVal, inline: true },
              { name: '▸ Status Bermain', value: statusText || 'Active Player', inline: false },
            ],
            pagePath: 'games-connection',
          }),
        ],
        ...(row ? { components: [row] } : {}),
      });
      return;
    }

    if (sub === 'list') {
      const gameFilter = interaction.options.getString('game');
      const snap = await db.collection('gamesConnections').limit(20).get();
      const rows = snap.docs
        .map((d) => d.data())
        .filter((r) => !gameFilter || r.game.toLowerCase().includes(gameFilter.toLowerCase()));

      if (rows.length === 0) {
        await interaction.editReply({
          embeds: [
            buildNoticeEmbed({
              section: 'Games Connection',
              color: EMBED_COLORS.COBALT,
              title: 'Direktori UID Kosong',
              description: gameFilter
                ? `Belum ada akun game terdaftar yang cocok dengan filter \`${gameFilter}\`.`
                : 'Belum ada pemain yang menautkan akun game. Gunakan `/games link` untuk mendaftar.',
              pagePath: 'games-connection',
            }),
          ],
          ...(row ? { components: [row] } : {}),
        });
        return;
      }

      const text = rows
        .map((r) => {
          const flags = [
            r.lookingForParty ? 'LFP' : null,
            r.lookingForGuild ?? r.lookingForGroup ? 'LFG' : null,
            r.soloPlay ? 'Solo' : null,
            r.playPreference || null,
          ]
            .filter(Boolean)
            .join(' · ');
          const extra = [
            r.inGameUsername ? `IGN: ${r.inGameUsername}` : null,
            r.highRank ? `Rank: ${r.highRank}` : null,
            r.highlightedChar ? `Char: ${r.highlightedChar}` : null,
            r.serverIp ? `IP: ${r.serverIp}` : null,
          ]
            .filter(Boolean)
            .join(' · ');
          return `◆ **@${r.username}** · **${r.game}**\n• ID/UID: \`${r.uid}\` (${r.serverRegion || r.minecraftEdition || 'Global'})${extra ? ` ┃ ${extra}` : ''} ┃ \`${flags || 'Player'}\``;
        })
        .join('\n\n');

      const embed = createAmphoreusEmbed({
        section: 'Games Connection',
        color: EMBED_COLORS.COBALT,
        title: gameFilter ? `Direktori Pemain · ${gameFilter}` : 'Direktori Pemain Amphoreus',
        description: text,
        withLogoThumbnail: true,
        pagePath: 'games-connection',
        footerText: 'Gunakan /games link untuk menautkan UID Anda',
      });

      await interaction.editReply({ embeds: [embed], ...(row ? { components: [row] } : {}) });
      return;
    }
  }

  // ---------------- /god-council (roster | tiers) ----------------
  if (commandName === 'god-council') {
    const sub = interaction.options.getSubcommand();
    const row = buildWebLinkRow([{ label: 'Buka Halaman GOD', pagePath: 'staff' }]);

    if (sub === 'tiers') {
      const embed = createAmphoreusEmbed({
        section: 'Council Hierarchy',
        color: EMBED_COLORS.GOLD,
        title: 'Hirarki Dewan GOD Amphoreus',
        description: 'Struktur kepemimpinan tertinggi ke terendah yang membimbing komunitas Amphoreus Universe.',
        fields: [
          {
            name: '◆ I · PRIMODIAL',
            value: 'Pendiri & otoritas puncak infrastruktur bot, konfigurasi penuh, dan arbitrase dewan.',
            inline: false,
          },
          {
            name: '◆ II · TITAN',
            value: 'Pengatur kampanye besar, event turnamen, dan sinkronisasi server.',
            inline: false,
          },
          {
            name: '◆ III · OLIMPUS',
            value: 'Kurator komunitas, jadwal agenda, galery visual, dan dekret pengumuman.',
            inline: false,
          },
          {
            name: '◆ IV · DEMIGOD',
            value: 'Moderator garis depan, squad leader, dan pengawal ketertiban komunitas.',
            inline: false,
          },
        ],
        withLogoThumbnail: true,
        pagePath: 'staff',
        footerText: 'Amphoreus Staff Pantheon',
      });

      await interaction.reply({ embeds: [embed], ...(row ? { components: [row] } : {}) });
      return;
    }

    await interaction.deferReply();
    const snap = await db.collection('staff').orderBy('order', 'asc').get();
    const allGods = snap.docs.map((d) => d.data());

    const tierFields = GOD_TIERS.map((tier) => {
      const list = allGods.filter((g) => g.tier === tier);
      const bodyLines = list.map(
        (g) => `• **${g.name}** (\`${g.handle}\`) · ${g.hasGodRole ? 'GOD Role · ' : ''}${g.title || tier}`
      );
      let body = bodyLines.length ? bodyLines.join('\n') : '_Belum ada anggota terdaftar_';
      if (body.length > 980) {
        body = `${body.slice(0, 960)}\n...`;
      }
      return {
        name: `${formatTierCrest(tier, true)} (${list.length})`,
        value: body,
        inline: false,
      };
    });

    const embed = createAmphoreusEmbed({
      section: 'Council Roster',
      color: EMBED_COLORS.GOLD,
      title: 'Amphoreus GOD Council Roster',
      description: `Total **${allGods.length}** anggota Dewan GOD tersinkronkan secara realtime dari role server Discord.`,
      fields: tierFields,
      withLogoThumbnail: true,
      pagePath: 'staff',
      footerText: 'Disinkronkan langsung dari role Discord server',
    });

    await interaction.editReply({ embeds: [embed], ...(row ? { components: [row] } : {}) });
    return;
  }

  // ---------------- /xp-manage grant (GOD Only) ----------------
  if (commandName === 'xp-manage') {
    if (!isGodMember(interaction.member, cfg.roles)) {
      await interaction.reply({
        embeds: [
          buildDeniedEmbed({
            section: 'Council Gate',
            title: 'Akses Terbatas Dewan GOD',
            description: 'Hanya **Dewan GOD** yang dapat menambah atau mengurangi XP member.',
            pagePath: 'staff',
          }),
        ],
        ephemeral: true,
      });
      return;
    }
    await interaction.deferReply({ ephemeral: true });

    const targetUser = interaction.options.getUser('member', true);
    const amount = interaction.options.getInteger('amount', true);
    const division = interaction.options.getString('division') || 'both';
    const member = await interaction.guild.members.fetch(targetUser.id).catch(() => null);
    const ref = db.collection('leaderboard').doc(targetUser.id);

    let prevLevel = 1;
    let nextXp = 0;
    let nextLevel = 1;

    await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const cur = snap.exists ? snap.data() : {};
      const curChat = cur.chatXp ?? Math.round((cur.xp || 0) * 0.56);
      const curVoice = cur.voiceXp ?? Math.max(0, (cur.xp || 0) - curChat);
      const curTotal = cur.xp ?? curChat + curVoice;
      prevLevel = cur.level || computeLevelFromXp(curTotal);

      const nextChat =
        division === 'chat'
          ? Math.max(0, curChat + amount)
          : division === 'both'
            ? Math.max(0, curChat + Math.round(amount / 2))
            : curChat;
      const nextVoice =
        division === 'voice'
          ? Math.max(0, curVoice + amount)
          : division === 'both'
            ? Math.max(0, curVoice + Math.round(amount / 2))
            : curVoice;

      nextXp = nextChat + nextVoice;
      nextLevel = computeLevelFromXp(nextXp);
      tx.set(
        ref,
        {
          discordId: targetUser.id,
          username: targetUser.username,
          displayName: member?.displayName || targetUser.globalName || targetUser.username,
          avatar: getMemberAvatarUrl(member, targetUser),
          tier: member ? resolveGodTierFromMember(member, cfg.roles) : cur.tier || 'Mortal',
          chatXp: nextChat,
          voiceXp: nextVoice,
          xp: nextXp,
          level: nextLevel,
          messages: cur.messages || 0,
          voiceMinutes: cur.voiceMinutes || 0,
          streakDays: Number(cur.streakDays) || 0,
          updatedAt: new Date().toISOString(),
          _serverSyncedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
    });

    if (nextLevel > prevLevel) {
      notifyLevelUp(interaction.client, {
        member,
        discordId: targetUser.id,
        username: targetUser.username,
        displayName: member?.displayName || targetUser.globalName || targetUser.username,
        avatar: getMemberAvatarUrl(member, targetUser),
        oldLevel: prevLevel,
        newLevel: nextLevel,
        totalXp: nextXp,
        source: `GOD XP Grant (/xp-manage grant · ${division})`,
        sourceChannel: interaction.channel,
      }).catch(() => {});
    }

    await publishBotLog(
      interaction.client,
      'XP Adjusted (/xp-manage grant)',
      `<@${interaction.user.id}> menerapkan \`${amount} XP\` (${division}) kepada <@${targetUser.id}>.`
    );

    if (amount > 0) {
      processAdventurerQuestCompletion(interaction.client, {
        discordId: targetUser.id,
        member,
        guild: interaction.guild,
        sourceChannel: interaction.channel,
        triggerReason: 'GOD XP Grant (/xp-manage grant)',
      }).catch(() => {});
    }

    const lvlProg = formatLevelProgress(nextXp, nextLevel);
    const row = buildWebLinkRow([{ label: 'Buka Leaderboard', pagePath: 'leaderboard' }]);
    const embed = createAmphoreusEmbed({
      section: 'XP Adjustment',
      color: amount >= 0 ? EMBED_COLORS.LAUREL : EMBED_COLORS.BRONZE,
      title: `${amount >= 0 ? 'Penambahan' : 'Pengurangan'} XP · ${member?.displayName || targetUser.username}`,
      description: `Penyesuaian **${amount >= 0 ? `+${amount}` : amount} XP** pada divisi \`${division}\` telah disinkronkan.\n\n**Progress Level \`LV.${nextLevel}\`**\n${lvlProg.bar} · \`${nextXp.toLocaleString()} / ${lvlProg.nextTotalXp.toLocaleString()} XP\``,
      fields: [
        { name: '▸ Warga Target', value: `<@${targetUser.id}>`, inline: true },
        { name: '▸ Total XP', value: `**${nextXp.toLocaleString()} XP**`, inline: true },
        { name: '▸ Level Aktif', value: `\`LV.${nextLevel}\``, inline: true },
      ],
      thumbnailUrl: filterPublicUrl(getMemberAvatarUrl(member, targetUser)),
      withLogoThumbnail: true,
      pagePath: 'leaderboard',
    });

    await interaction.editReply({ embeds: [embed], ...(row ? { components: [row] } : {}) });
    return;
  }

  // ---------------- /coins-manage grant (GOD Only) ----------------
  if (commandName === 'coins-manage') {
    if (!isGodMember(interaction.member, cfg.roles)) {
      await interaction.reply({
        embeds: [
          buildDeniedEmbed({
            section: 'Council Gate',
            title: 'Akses Terbatas Dewan GOD',
            description: 'Hanya **Dewan GOD** yang dapat memberikan atau mengurangi Gold / Coins member.',
            pagePath: 'staff',
          }),
        ],
        ephemeral: true,
      });
      return;
    }
    await interaction.deferReply({ ephemeral: true });

    const targetUser = interaction.options.getUser('member', true);
    const amount = interaction.options.getInteger('amount', true);
    const note = interaction.options.getString('note') || '';

    if (targetUser.bot) {
      await interaction.editReply({
        embeds: [
          buildDeniedEmbed({
            section: 'Treasury Vault',
            title: 'Target Tidak Valid',
            description: 'Akun Bot tidak dapat menerima Gold / Coins.',
          }),
        ],
      });
      return;
    }
    if (!amount) {
      await interaction.editReply({
        embeds: [
          buildDeniedEmbed({
            section: 'Treasury Vault',
            title: 'Nominal Tidak Valid',
            description: 'Nominal Gold / Coins tidak boleh **0**.',
          }),
        ],
      });
      return;
    }

    const member = await interaction.guild.members.fetch(targetUser.id).catch(() => null);
    const actorName = interaction.member?.displayName || interaction.user.username;
    const actorTier = resolveGodTierFromMember(interaction.member, cfg.roles);
    const targetAvatar = getMemberAvatarUrl(member, targetUser);
    const targetTier = member ? resolveGodTierFromMember(member, cfg.roles) : '';

    const res = await grantBotMemberCoins({
      targetUser,
      member,
      amount,
      note,
      actorName,
      actorTier,
      tierOverride: targetTier,
      avatarUrl: targetAvatar,
    });

    if (!res?.ok) {
      await interaction.editReply({
        embeds: [
          buildDeniedEmbed({
            section: 'Treasury Vault',
            title: 'Gagal Memperbarui Coins',
            description: 'Terjadi kendala saat memperbarui saldo Gold / Coins member.',
          }),
        ],
      });
      return;
    }

    await publishBotLog(
      interaction.client,
      'Coins Adjusted (/coins-manage grant)',
      `<@${interaction.user.id}> menerapkan \`${amount >= 0 ? `+${amount.toLocaleString()}` : amount.toLocaleString()} Coins\` kepada <@${targetUser.id}> (Saldo akhir: **${res.balanceAfter.toLocaleString()} Coins**)${res.note ? ` dengan catatan: "${res.note}"` : ''}.`
    );

    const row = buildWebLinkRow([
      { label: 'Buka Treasury Shop', pagePath: 'shop' },
      { label: 'Halaman Transfer', pagePath: 'transfer' },
    ]);
    const fields = [
      { name: '▸ Member Target', value: `<@${targetUser.id}>`, inline: true },
      {
        name: '▸ Perubahan',
        value: `\`${amount >= 0 ? `+${amount.toLocaleString()}` : amount.toLocaleString()} Coins\``,
        inline: true,
      },
      { name: '▸ Saldo Akhir', value: `**${res.balanceAfter.toLocaleString()} Coins**`, inline: true },
      { name: '▸ Saldo Sebelumnya', value: `${res.previousBalance.toLocaleString()} Coins`, inline: true },
    ];
    if (res.note) {
      fields.push({ name: '▸ Catatan', value: res.note, inline: false });
    }

    const embed = createAmphoreusEmbed({
      section: 'Treasury Grant',
      color: amount >= 0 ? EMBED_COLORS.LAUREL : EMBED_COLORS.BRONZE,
      title: `${amount >= 0 ? 'Pemberian' : 'Penyesuaian'} Coins · ${res.targetName}`,
      description: `Saldo Gold / Coins milik <@${targetUser.id}> telah diperbarui menjadi **${res.balanceAfter.toLocaleString()} Coins** dan tersinkron ke website.`,
      fields,
      thumbnailUrl: filterPublicUrl(targetAvatar),
      withLogoThumbnail: true,
      pagePath: 'shop',
    });

    await interaction.editReply({ embeds: [embed], ...(row ? { components: [row] } : {}) });
    return;
  }

  // ---------------- /server-sync (High GOD) ----------------
  if (commandName === 'server-sync') {
    if (!isHighGodMember(interaction.member, cfg.roles)) {
      await interaction.reply({
        embeds: [
          buildDeniedEmbed({
            section: 'High Council Gate',
            title: 'Otoritas Primodial / Titan Diperlukan',
            description: 'Hanya **Primodial** atau **Titan GOD** yang dapat menjalankan sinkronisasi penuh server.',
            pagePath: 'staff',
          }),
        ],
        ephemeral: true,
      });
      return;
    }
    await interaction.deferReply({ ephemeral: true });

    const { syncedMembers, syncedGods, channelsCount } = await syncGuildProfiles(interaction.client, interaction.guild);
    await publishStatusHeartbeat(interaction.client);

    const row = buildWebLinkRow([{ label: 'Buka Admin Dashboard', pagePath: 'admin' }]);
    await interaction.editReply({
      embeds: [
        buildSuccessEmbed({
          section: 'Full Synchronization',
          title: 'Sinkronisasi Penuh Server Selesai',
          description: `Data anggota server **${interaction.guild.name}** berhasil diperbarui ke MongoDB.`,
          fields: [
            { name: '▸ Profil User', value: `**${syncedMembers}** akun`, inline: true },
            { name: '▸ Dewan GOD', value: `**${syncedGods}** anggota`, inline: true },
            { name: '▸ Text Channels', value: `**${channelsCount}** kanal`, inline: true },
          ],
          pagePath: 'admin',
        }),
      ],
      ...(row ? { components: [row] } : {}),
    });
    return;
  }

  // ---------------- /title (Create, Grant, Equip, List) ----------------
  if (commandName === 'title') {
    const sub = interaction.options.getSubcommand();
    const row = buildWebLinkRow([{ label: 'Buka Profil & Title', pagePath: 'profile' }]);

    if (sub === 'create') {
      if (!isGodMember(interaction.member, cfg.roles)) {
        await interaction.reply({
          embeds: [
            buildDeniedEmbed({
              section: 'Title Foundry',
              title: 'Akses Terbatas Dewan GOD',
              description: 'Hanya **Dewan GOD** yang berwenang menempa Title baru.',
              pagePath: 'staff',
            }),
          ],
          ephemeral: true,
        });
        return;
      }
      await interaction.deferReply({ ephemeral: true });
      const name = interaction.options.getString('name', true);
      const description = interaction.options.getString('description', true);
      const rarity = interaction.options.getString('rarity') || 'Celestial';
      const coinPrice = Math.max(0, Number(interaction.options.getInteger('coin_price')) || 0);
      const safeSlug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'custom';
      const id = `ttl-${safeSlug}-${Date.now().toString(36).slice(-4)}`;
      const titleDoc = {
        id,
        name,
        description,
        rarity,
        iconKey: 'Award',
        coinPrice,
        createdBy: interaction.member.displayName || interaction.user.username,
        createdAt: new Date().toISOString(),
        _serverSyncedAt: FieldValue.serverTimestamp(),
      };
      await db.collection('titles').doc(id).set(titleDoc);
      await publishBotLog(interaction.client, 'Title Created (/title create)', `<@${interaction.user.id}> membuat Title **${name}** (${rarity}${coinPrice > 0 ? ` · ${coinPrice} Coins` : ''}).`);

      await interaction.editReply({
        embeds: [
          buildSuccessEmbed({
            section: 'Title Foundry',
            title: `Title Baru Ditempa · ${name}`,
            description: `> *${description}*`,
            fields: [
              { name: '▸ Kelangkaan', value: `\`${rarity}\``, inline: true },
              { name: '▸ Harga Shop', value: coinPrice > 0 ? `\`${coinPrice.toLocaleString()} Coins\`` : '`Khusus GOD`', inline: true },
              { name: '▸ Title ID', value: `\`${id}\``, inline: true },
            ],
            pagePath: 'profile',
          }),
        ],
        ...(row ? { components: [row] } : {}),
      });
      return;
    }

    if (sub === 'grant') {
      if (!isGodMember(interaction.member, cfg.roles)) {
        await interaction.reply({
          embeds: [
            buildDeniedEmbed({
              section: 'Title Foundry',
              title: 'Akses Terbatas Dewan GOD',
              description: 'Hanya **Dewan GOD** yang dapat menganugerahkan Title.',
              pagePath: 'staff',
            }),
          ],
          ephemeral: true,
        });
        return;
      }
      await interaction.deferReply({ ephemeral: true });
      const targetUser = interaction.options.getUser('member', true);
      const queryStr = interaction.options.getString('title_name', true).trim().toLowerCase();
      const allTitlesSnap = await db.collection('titles').get();
      const matchDoc = allTitlesSnap.docs.find((d) => {
        const data = d.data();
        return d.id.toLowerCase() === queryStr || String(data.name || '').toLowerCase() === queryStr;
      });
      if (!matchDoc) {
        await interaction.editReply({
          embeds: [
            buildDeniedEmbed({
              section: 'Title Foundry',
              title: 'Title Tidak Ditemukan',
              description: `Title \`${queryStr}\` tidak terdaftar di katalog.`,
              hint: 'Periksa nama atau ID Title melalui `/title list`.',
            }),
          ],
        });
        return;
      }
      const titleObj = { id: matchDoc.id, ...matchDoc.data() };
      const member = interaction.guild ? await interaction.guild.members.fetch(targetUser.id).catch(() => null) : null;
      const lbRef = db.collection('leaderboard').doc(targetUser.id);
      await db.runTransaction(async (tx) => {
        const snap = await tx.get(lbRef);
        const cur = snap.exists ? snap.data() : {};
        const prev = Array.isArray(cur.unlockedTitles) ? cur.unlockedTitles : [];
        const nextUnlocked = prev.includes(titleObj.id) ? prev : [...prev, titleObj.id];
        tx.set(
          lbRef,
          {
            discordId: targetUser.id,
            username: targetUser.username,
            displayName: member?.displayName || targetUser.globalName || targetUser.username,
            avatar: getMemberAvatarUrl(member, targetUser),
            tier: member ? resolveGodTierFromMember(member, cfg.roles) : cur.tier || 'Mortal',
            unlockedTitles: nextUnlocked,
            equippedTitleId: titleObj.id,
            updatedAt: new Date().toISOString(),
            _serverSyncedAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
      });
      await publishBotLog(interaction.client, 'Title Granted (/title grant)', `<@${interaction.user.id}> menganugerahkan Title **${titleObj.name}** kepada <@${targetUser.id}>.`);
      pushWebsiteNotification({
        category: 'title',
        scope: 'user',
        targetDiscordId: targetUser.id,
        title: `Title Baru Didapatkan · ${titleObj.name}`,
        message: `${interaction.member?.displayName || interaction.user.username} menganugerahkan Title "${titleObj.name}" (${titleObj.rarity}) ke profil Anda.`,
        badgeText: titleObj.rarity || 'Title',
        actorName: interaction.member?.displayName || interaction.user.username,
        linkPage: 'profile',
        linkTargetId: targetUser.id,
      }).catch(() => {});

      await interaction.editReply({
        embeds: [
          buildSuccessEmbed({
            section: 'Title Conferral',
            title: `Title Dianugerahkan · ${titleObj.name}`,
            description: `Gelar **${titleObj.name}** (\`${titleObj.rarity}\`) resmi disematkan dan langsung aktif pada profil **${targetUser.username}**.`,
            fields: [
              { name: '▸ Penerima', value: `<@${targetUser.id}>`, inline: true },
              { name: '▸ Penganugerah', value: `<@${interaction.user.id}>`, inline: true },
              { name: '▸ Status', value: 'Langsung Terpasang', inline: true },
            ],
            pagePath: 'profile',
          }),
        ],
        ...(row ? { components: [row] } : {}),
      });
      return;
    }

    if (sub === 'equip') {
      await interaction.deferReply();
      const queryStr = interaction.options.getString('title_name', true).trim().toLowerCase();
      const allTitlesSnap = await db.collection('titles').get();
      const matchDoc = allTitlesSnap.docs.find((d) => {
        const data = d.data();
        return d.id.toLowerCase() === queryStr || String(data.name || '').toLowerCase() === queryStr;
      });
      if (!matchDoc) {
        await interaction.editReply({
          embeds: [
            buildDeniedEmbed({
              section: 'Title Wardrobe',
              title: 'Title Tidak Ditemukan',
              description: `Title \`${queryStr}\` tidak ditemukan di katalog.`,
              hint: 'Lihat daftar Title yang tersedia dengan `/title list`.',
            }),
          ],
        });
        return;
      }
      const lbRef = db.collection('leaderboard').doc(interaction.user.id);
      const lbSnap = await lbRef.get();
      const unlocked = lbSnap.exists && Array.isArray(lbSnap.data().unlockedTitles) ? lbSnap.data().unlockedTitles : [];
      if (!unlocked.includes(matchDoc.id)) {
        await interaction.editReply({
          embeds: [
            buildDeniedEmbed({
              section: 'Title Wardrobe',
              title: 'Title Masih Terkunci',
              description: `Anda belum memiliki gelar **${matchDoc.data().name}**.`,
              hint: 'Dapatkan melalui penghargaan Dewan GOD atau event komunitas.',
            }),
          ],
        });
        return;
      }
      await lbRef.set({ equippedTitleId: matchDoc.id, _serverSyncedAt: FieldValue.serverTimestamp() }, { merge: true });
      await interaction.editReply({
        embeds: [
          buildSuccessEmbed({
            section: 'Title Wardrobe',
            title: `Title Dipasang · ${matchDoc.data().name}`,
            description: `Gelar **${matchDoc.data().name}** (\`${matchDoc.data().rarity}\`) kini tampil di Profile & Leaderboard.`,
            pagePath: 'profile',
          }),
        ],
        ...(row ? { components: [row] } : {}),
      });
      return;
    }

    if (sub === 'list') {
      await interaction.deferReply();
      const [allTitlesSnap, lbSnap] = await Promise.all([
        db.collection('titles').get(),
        db.collection('leaderboard').doc(interaction.user.id).get(),
      ]);
      const owned = lbSnap.exists && Array.isArray(lbSnap.data().unlockedTitles) ? lbSnap.data().unlockedTitles : [];
      const equipped = lbSnap.exists ? lbSnap.data().equippedTitleId : '';

      if (allTitlesSnap.empty) {
        await interaction.editReply({
          embeds: [
            buildNoticeEmbed({
              section: 'Title Catalog',
              color: EMBED_COLORS.GOLD,
              title: 'Katalog Title Masih Kosong',
              description: 'Belum ada Title yang diciptakan oleh Dewan GOD saat ini.',
              pagePath: 'profile',
            }),
          ],
          ...(row ? { components: [row] } : {}),
        });
        return;
      }

      const lines = allTitlesSnap.docs.map((d) => {
        const t = d.data();
        const isEquipped = d.id === equipped;
        const isOwned = owned.includes(d.id);
        const marker = isEquipped ? '◆' : isOwned ? '▸' : '◇';
        const tag = isEquipped ? 'TERPASANG' : isOwned ? 'DIMILIKI' : Number(t.coinPrice) > 0 ? `${Number(t.coinPrice).toLocaleString()} COINS` : 'TERKUNCI';
        return `${marker} **${t.name}** · \`${t.rarity}\` · \`[${tag}]\`\n   *${t.description}*`;
      });

      const joined = lines.join('\n\n');
      const embed = createAmphoreusEmbed({
        section: 'Title Catalog',
        color: EMBED_COLORS.GOLD,
        title: `Katalog Title Amphoreus (${owned.length}/${allTitlesSnap.size} Dimiliki)`,
        description: joined.length > 3800 ? `${joined.slice(0, 3800)}...` : joined,
        withLogoThumbnail: true,
        pagePath: 'profile',
        footerText: 'Pasang gelar yang dimiliki dengan /title equip',
      });

      await interaction.editReply({ embeds: [embed], ...(row ? { components: [row] } : {}) });
      return;
    }
  }

  // ---------------- /guild (Register, Info, Request Rank, Promote, Status) ----------------
  if (commandName === 'guild') {
    const sub = interaction.options.getSubcommand();
    const guildRow = buildWebLinkRow([{ label: 'Buka Adventurer Guild', pagePath: 'guild' }]);

    if (sub === 'info') {
      const embed = createAmphoreusEmbed({
        section: 'Adventurer Guild',
        color: EMBED_COLORS.LAUREL,
        title: 'Panduan Adventurer Guild Amphoreus',
        description: 'Pilih **Ras** dan **Class** untuk menempa identitas Adventurer Anda di Amphoreus Universe.',
        fields: [
          {
            name: '◆ 5 Pilihan Ras',
            value: [
              '• **Human**: +15 Starter Coins & +6% EXP semua Quest',
              '• **Elf**: +10% Chat Quest EXP & +6% Reputasi Quest',
              '• **Dwaft**: +15 Starter Coins & +8% Coins semua Quest',
              '• **Demon**: +10% Dark Coins & +6% Voice Quest EXP',
              '• **Angel**: +10% Bonus Reputasi & +6% Sanctum/Weekly EXP',
            ].join('\n'),
            inline: false,
          },
          {
            name: '◆ 5 Pilihan Class',
            value: [
              '• **Swordman**: +10% EXP Voice Quest',
              '• **Archery**: +8% EXP Daily Quest',
              '• **Mage**: +10% EXP Chat Quest',
              '• **Alchemist**: +8% Bonus Reputasi & +5% Coins',
              '• **Blacksmith**: +10% Coins semua Quest',
            ].join('\n'),
            inline: false,
          },
          {
            name: '◆ Jenjang Rank & Perintah',
            value:
              'Rank awal `F (New Human)` → `E → D → C → B → A → S → SS → SSS` (verifikasi Dewan GOD via `/guild request-rank`). Klaim bonus harian via `/daily` & cek progres via `/quest status`.',
            inline: false,
          },
        ],
        withLogoThumbnail: true,
        pagePath: 'guild',
        footerText: 'Daftar awal melalui /guild register',
      });
      await interaction.reply({ embeds: [embed], ...(guildRow ? { components: [guildRow] } : {}) });
      return;
    }

    if (sub === 'register') {
      if (interaction.user.bot) {
        await interaction.reply({
          embeds: [
            buildDeniedEmbed({
              section: 'Adventurer Guild',
              title: 'Pendaftaran Ditolak',
              description: 'Akun Bot tidak diizinkan mendaftar ke Adventurer Guild.',
            }),
          ],
          ephemeral: true,
        });
        return;
      }
      await interaction.deferReply();
      const guildRace = interaction.options.getString('race', true);
      const guildClass = interaction.options.getString('class', true);
      const motto = interaction.options.getString('motto') || `${guildRace} ${guildClass} of Amphoreus.`;

      const regResult = await completeAdventurerRegistration({
        client: interaction.client,
        guild: interaction.guild,
        member: interaction.member,
        user: interaction.user,
        guildRace,
        guildClass,
        specialtyNote: motto,
        registeredVia: 'Discord /guild register',
      });

      if (regResult.alreadyRegistered && regResult.existing) {
        const existing = regResult.existing;
        await interaction.editReply({
          embeds: [
            buildNoticeEmbed({
              section: 'Adventurer Guild',
              color: EMBED_COLORS.COBALT,
              title: 'Identitas Adventurer Sudah Terkunci',
              description: 'Pemilihan **Ras & Class** hanya dapat dilakukan **satu kali** saat pendaftaran awal.',
              fields: [
                { name: '▸ Ras', value: existing.guildRace || 'Human', inline: true },
                { name: '▸ Class', value: existing.guildClass || 'Swordman', inline: true },
                { name: '▸ Rank Saat Ini', value: `\`Rank ${existing.guildRank || 'F'}\``, inline: true },
              ],
              pagePath: 'guild',
            }),
          ],
          ...(guildRow ? { components: [guildRow] } : {}),
        });
        return;
      }

      const { advDoc, starterCoins } = regResult;

      const embed = buildSuccessEmbed({
        section: 'Adventurer Guild',
        title: `Selamat Datang · ${advDoc.displayName}`,
        description: `Pendaftaran **Amphoreus Adventurer Guild** Anda telah resmi disahkan.\n> *${motto}*`,
        fields: [
          { name: '▸ Ras & Class', value: `**${guildRace}** · **${guildClass}**`, inline: true },
          { name: '▸ Rank Awal', value: '`Rank F (New Human)`', inline: true },
          { name: '▸ Bonus Awal', value: `**+${starterCoins} Coins** · **+25 Rep**`, inline: true },
        ],
        pagePath: 'guild',
        footerText: 'Gunakan /daily, /quest status, atau /help untuk memulai',
      });

      await interaction.editReply({ embeds: [embed], ...(guildRow ? { components: [guildRow] } : {}) });
      return;
    }

    if (sub === 'request-rank') {
      await interaction.deferReply();
      const advRef = db.collection('adventurers').doc(interaction.user.id);
      const [advSnap, lbSnap] = await Promise.all([
        advRef.get(),
        db.collection('leaderboard').doc(interaction.user.id).get(),
      ]);
      if (!advSnap.exists) {
        await interaction.editReply({
          embeds: [
            buildDeniedEmbed({
              section: 'Guild Registry',
              title: 'Belum Terdaftar di Guild',
              description: 'Anda belum memiliki profil Adventurer Guild.',
              hint: 'Jalankan `/guild register` terlebih dahulu untuk memilih Ras & Class.',
            }),
          ],
        });
        return;
      }
      const adv = advSnap.data();
      const ladder = ['F', 'E', 'D', 'C', 'B', 'A', 'S', 'SS', 'SSS'];
      const curRank = String(adv.guildRank || 'F').toUpperCase();
      const idx = ladder.indexOf(curRank);
      if (idx === ladder.length - 1) {
        await interaction.editReply({
          embeds: [
            buildNoticeEmbed({
              section: 'Rank Ascension',
              color: EMBED_COLORS.GOLD,
              title: 'Puncak Rank SSS Tercapai',
              description: 'Anda telah mencapai jenjang tertinggi (**Rank SSS**) di Amphoreus Adventurer Guild.',
              pagePath: 'guild',
            }),
          ],
          ...(guildRow ? { components: [guildRow] } : {}),
        });
        return;
      }
      const targetRank = ladder[Math.max(1, idx + 1)];
      const lb = lbSnap.exists ? lbSnap.data() : {};
      const rankEval = evaluateBotRankPromotion(adv, lb);
      const rankRequest = {
        targetRank,
        status: 'pending',
        requestedAt: new Date().toISOString(),
        allMet: rankEval.allMet,
        activitySnapshot: {
          messages: lb.messages || 0,
          voiceMinutes: lb.voiceMinutes || 0,
          questsCompleted: adv.questsCompleted || 0,
          xp: lb.xp || 0,
        },
      };
      await advRef.set({ rankRequest }, { merge: true });
      await publishBotLog(
        interaction.client,
        'Rank Promotion Requested (/guild request-rank)',
        `<@${interaction.user.id}> mengajukan verifikasi promosi **Rank ${curRank} -> Rank ${targetRank}** (${lb.messages || 0} chat, ${lb.voiceMinutes || 0} mnt voice, ${adv.questsCompleted || 0} quests).`
      );
      await interaction.editReply({
        embeds: [
          buildSuccessEmbed({
            section: 'Rank Ascension',
            title: `Permohonan Promosi · Rank ${curRank} → Rank ${targetRank}`,
            description: 'Pengajuan verifikasi aktivitas Anda telah diteruskan ke **Dewan GOD** untuk peninjauan.',
            fields: [
              { name: '▸ Aktivitas Chat & Voice', value: `\`${lb.messages || 0} msgs\` · \`${lb.voiceMinutes || 0} mnt\``, inline: true },
              { name: '▸ Quest & XP', value: `\`${adv.questsCompleted || 0} quest\` · \`${(lb.xp || 0).toLocaleString()} XP\``, inline: true },
            ],
            pagePath: 'guild',
          }),
        ],
        ...(guildRow ? { components: [guildRow] } : {}),
      });
      return;
    }

    if (sub === 'promote') {
      if (!isGodMember(interaction.member, cfg.roles)) {
        await interaction.reply({
          embeds: [
            buildDeniedEmbed({
              section: 'Council Gate',
              title: 'Akses Terbatas Dewan GOD',
              description: 'Hanya **Dewan GOD** yang dapat memverifikasi dan mempromosikan Rank Human.',
              pagePath: 'staff',
            }),
          ],
          ephemeral: true,
        });
        return;
      }
      await interaction.deferReply({ ephemeral: true });
      const targetUser = interaction.options.getUser('member', true);
      const targetRank = interaction.options.getString('rank', true);
      const note = interaction.options.getString('note') || 'Diverifikasi berdasarkan aktivitas oleh Dewan GOD.';
      const advRef = db.collection('adventurers').doc(targetUser.id);
      const advSnap = await advRef.get();
      if (!advSnap.exists) {
        await interaction.editReply({
          embeds: [
            buildDeniedEmbed({
              section: 'Guild Registry',
              title: 'Member Belum Terdaftar',
              description: `<@${targetUser.id}> belum terdaftar di Adventurer Guild.`,
              hint: 'Minta warga tersebut mendaftar dengan `/guild register`.',
            }),
          ],
        });
        return;
      }

      const prevRank = advSnap.data().guildRank || 'F';
      const verifierName = interaction.member.displayName || interaction.user.username;
      const nowIso = new Date().toISOString();
      await advRef.set(
        {
          guildRank: targetRank,
          rankVerifiedBy: verifierName,
          rankVerifiedAt: nowIso,
          rankRequest: {
            ...(advSnap.data().rankRequest || {}),
            targetRank,
            status: 'approved',
            verifiedBy: verifierName,
            verifiedAt: nowIso,
            reviewNote: note,
          },
          _serverSyncedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
      await db.collection('leaderboard').doc(targetUser.id).set(
        {
          guildRank: targetRank,
          reputation: FieldValue.increment(15),
          updatedAt: nowIso,
          _serverSyncedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
      const targetMember = interaction.guild
        ? await interaction.guild.members.fetch(targetUser.id).catch(() => null)
        : null;
      await syncMemberRankRole(interaction.client, {
        discordId: targetUser.id,
        member: targetMember,
        guild: interaction.guild,
        rankId: targetRank,
        reason: `/guild promote by ${verifierName}`,
      }).catch(() => {});

      if (isHigherGuildRank(prevRank, targetRank)) {
        const oldRankMeta = getGuildRankInfo(prevRank);
        const newRankMeta = getGuildRankInfo(targetRank);
        notifyTierUp(interaction.client, {
          member: targetMember,
          discordId: targetUser.id,
          username: targetUser.username,
          displayName: targetMember?.displayName || advSnap.data().displayName || targetUser.username,
          avatar: advSnap.data().avatar || getMemberAvatarUrl(targetMember, targetUser),
          tierKind: 'Adventurer Guild Rank',
          oldTier: oldRankMeta.fullLabel,
          newTier: newRankMeta.fullLabel,
          note: `Diverifikasi oleh ${verifierName}: ${note}`,
          sourceChannel: interaction.channel,
        }).catch(() => {});
      }
      await publishBotLog(
        interaction.client,
        'Guild Rank Verified (/guild promote)',
        `<@${interaction.user.id}> memverifikasi promosi <@${targetUser.id}> ke **Rank ${targetRank}**.\nCatatan: *${note}*`
      );
      await interaction.editReply({
        embeds: [
          buildSuccessEmbed({
            section: 'Rank Ascension',
            title: `Promosi Diverifikasi · Rank ${targetRank}`,
            description: `<@${targetUser.id}> resmi dinaikkan ke **Rank ${targetRank}** dan memperoleh **+15 Reputasi**.\n> *${note}*`,
            fields: [
              { name: '▸ Verifikator', value: verifierName, inline: true },
              { name: '▸ Rank Resmi', value: `\`Rank ${targetRank}\``, inline: true },
            ],
            pagePath: 'guild',
          }),
        ],
        ...(guildRow ? { components: [guildRow] } : {}),
      });
      return;
    }

    if (sub === 'status') {
      const targetUser = interaction.options.getUser('member') || interaction.user;
      await interaction.deferReply();
      const [advSnap, lbSnap, viewerLbSnap] = await Promise.all([
        db.collection('adventurers').doc(targetUser.id).get(),
        db.collection('leaderboard').doc(targetUser.id).get(),
        db.collection('leaderboard').doc(interaction.user.id).get(),
      ]);
      const adv = advSnap.exists ? advSnap.data() : null;
      const lb = lbSnap.exists ? lbSnap.data() : {};
      const viewerRep = viewerLbSnap.exists ? viewerLbSnap.data().reputation ?? 0 : 0;
      const viewerIsBad = viewerRep <= -50;
      const rep = lb.reputation ?? 0;

      let accessLine;
      if (viewerIsBad) {
        accessLine = rep <= -50 ? 'Obsidian Dark Veil & Shadow Contracts Aktif' : 'Hanya Jalur Gelap yang Terlihat';
      } else {
        accessLine = rep <= -50 ? 'Terhalang Status Judgement Dewan' : rep >= 200 ? 'Sanctum Special & Stipend Aktif' : rep >= 50 ? 'Trusted Daily Stipend Aktif' : 'Reguler / Standar';
      }

      const cardAvatar = filterPublicUrl(adv?.avatar || lb.avatar || targetUser.displayAvatarURL({ size: 256, extension: 'png' }));
      const embed = createAmphoreusEmbed({
        section: 'Adventurer Card',
        color: rep <= -200 ? EMBED_COLORS.OBSIDIAN : EMBED_COLORS.LAUREL,
        title: `Kartu Petualang · ${lb.displayName || targetUser.username}`,
        description: adv?.specialtyNote ? `> *${adv.specialtyNote}*` : undefined,
        fields: [
          { name: '▸ Ras & Class', value: adv ? `**${adv.guildRace || 'Human'}** · **${adv.guildClass}**` : 'Belum Terdaftar (`/guild register`)', inline: true },
          { name: '▸ Verified Rank', value: adv ? `\`Rank ${adv.guildRank || 'F'}\`` : '--', inline: true },
          { name: '▸ Coins & Quests', value: `**${(lb.coins ?? 250).toLocaleString()}** Coins · **${adv?.questsCompleted || 0}** Quest`, inline: true },
          { name: '▸ Spektrum Reputasi', value: `${buildReputationSpectrum(rep)} **${getBotReputationLabel(rep)}**`, inline: false },
          { name: '▸ Akses Jalur', value: accessLine, inline: false },
        ],
        thumbnailUrl: cardAvatar,
        withLogoThumbnail: true,
        pagePath: 'guild',
        footerText: 'Amphoreus Adventurer Guild · Synchronized',
      });

      await interaction.editReply({ embeds: [embed], ...(guildRow ? { components: [guildRow] } : {}) });
      return;
    }
  }

  // ---------------- /reputation (View, Commend, Judge) ----------------
  if (commandName === 'reputation') {
    const sub = interaction.options.getSubcommand();
    const guildRow = buildWebLinkRow([{ label: 'Buka Adventurer Guild', pagePath: 'guild' }]);

    if (sub === 'view') {
      const targetUser = interaction.options.getUser('member') || interaction.user;
      await interaction.deferReply();
      const [lbSnap, viewerSnap] = await Promise.all([
        db.collection('leaderboard').doc(targetUser.id).get(),
        db.collection('leaderboard').doc(interaction.user.id).get(),
      ]);
      const rep = lbSnap.exists ? lbSnap.data().reputation ?? 0 : 0;
      const viewerRep = viewerSnap.exists ? viewerSnap.data().reputation ?? 0 : 0;
      const viewerIsBad = viewerRep <= -50;

      const accessMsg = viewerIsBad
        ? `• **Jalur Obsidian Dark Veil:** ${rep <= -50 ? 'Terbuka (Shadow Contracts & Black Market)' : 'Target tidak berada di jalur gelap'}`
        : `• **Jalur Sanctum:** ${rep >= 50 ? 'Terbuka (Stipend / Celestial)' : rep <= -50 ? 'Terhalang Status Judgement Dewan' : 'Terkunci (Butuh +50 Reputasi)'}`;

      const embed = createAmphoreusEmbed({
        section: 'Reputation Ledger',
        color: rep <= -200 ? EMBED_COLORS.OBSIDIAN : rep >= 200 ? EMBED_COLORS.GOLD : EMBED_COLORS.COBALT,
        title: `Status Reputasi · ${targetUser.username}`,
        description: `${buildReputationSpectrum(rep)}\n**Peringkat:** ${getBotReputationLabel(rep)}\n\n${accessMsg}`,
        withLogoThumbnail: true,
        pagePath: 'guild',
        footerText: 'Amphoreus Alignment Registry',
      });

      await interaction.editReply({ embeds: [embed], ...(guildRow ? { components: [guildRow] } : {}) });
      return;
    }

    if (!isGodMember(interaction.member, cfg.roles)) {
      await interaction.reply({
        embeds: [
          buildDeniedEmbed({
            section: 'Council Gate',
            title: 'Akses Terbatas Dewan GOD',
            description: 'Hanya **Dewan GOD** yang berwenang mengubah Reputasi atau menjatuhkan Judgement.',
            pagePath: 'staff',
          }),
        ],
        ephemeral: true,
      });
      return;
    }

    await interaction.deferReply({ ephemeral: true });
    const targetUser = interaction.options.getUser('member', true);
    const mag = Math.max(1, Math.min(500, interaction.options.getInteger('amount', true)));
    const reason = interaction.options.getString('reason', true);
    const isJudge = sub === 'judge';
    const delta = isJudge ? -mag : mag;

    const targetMember = interaction.guild ? await interaction.guild.members.fetch(targetUser.id).catch(() => null) : null;
    const lbRef = db.collection('leaderboard').doc(targetUser.id);
    let prevRep = 0;
    let nextRep = 0;

    await db.runTransaction(async (tx) => {
      const snap = await tx.get(lbRef);
      const cur = snap.exists ? snap.data() : {};
      prevRep = Math.max(-1000, Math.min(1000, cur.reputation ?? 0));
      nextRep = Math.max(-1000, Math.min(1000, prevRep + delta));
      tx.set(
        lbRef,
        {
          discordId: targetUser.id,
          username: targetUser.username,
          displayName: targetMember?.displayName || targetUser.globalName || targetUser.username,
          avatar: getMemberAvatarUrl(targetMember, targetUser),
          tier: targetMember ? resolveGodTierFromMember(targetMember, cfg.roles) : cur.tier || 'Mortal',
          reputation: nextRep,
          updatedAt: new Date().toISOString(),
          _serverSyncedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
    });

    const repUpgrade = !isJudge ? evaluateReputationTierUpgrade(prevRep, nextRep) : { upgraded: false };
    if (!isJudge && repUpgrade.upgraded) {
      notifyTierUp(interaction.client, {
        member: targetMember,
        discordId: targetUser.id,
        username: targetUser.username,
        displayName: targetMember?.displayName || targetUser.globalName || targetUser.username,
        avatar: getMemberAvatarUrl(targetMember, targetUser),
        tierKind: 'Reputation Tier',
        oldTier: repUpgrade.oldTier,
        newTier: repUpgrade.newTier,
        note: `Penghargaan Dewan GOD: ${reason}`,
        sourceChannel: interaction.channel,
      }).catch(() => {});
    } else {
      pushWebsiteNotification({
        category: 'reputation',
        scope: 'user',
        targetDiscordId: targetUser.id,
        title: isJudge
          ? `Judgement Dewan GOD · ${delta} Rep`
          : `Penghargaan Reputasi · +${delta} Rep`,
        message: `${reason}. Reputasi Anda sekarang ${getBotReputationLabel(nextRep)}.`,
        badgeText: `${delta >= 0 ? `+${delta}` : delta} Rep`,
        actorName: interaction.member.displayName || interaction.user.username,
        linkPage: 'guild',
      }).catch(() => {});
    }

    const logId = `replog-${Date.now()}`;
    await db.collection('reputationLogs').doc(logId).set({
      id: logId,
      targetId: targetUser.id,
      targetName: targetMember?.displayName || targetUser.username,
      targetUsername: targetUser.username,
      delta,
      mode: isJudge ? 'judge' : 'commend',
      reason,
      actorName: interaction.member.displayName || interaction.user.username,
      actorTier: resolveGodTierFromMember(interaction.member, cfg.roles),
      createdAt: new Date().toISOString(),
      _serverSyncedAt: FieldValue.serverTimestamp(),
    });

    await publishBotLog(
      interaction.client,
      isJudge ? 'Council Judgement (/reputation judge)' : 'Council Commendation (/reputation commend)',
      `<@${interaction.user.id}> menerapkan **${delta >= 0 ? `+${delta}` : delta} Rep** kepada <@${targetUser.id}>\nAlasan: *${reason}*`
    );

    const repEmbed = createAmphoreusEmbed({
      section: isJudge ? 'Council Judgement' : 'Council Commendation',
      color: isJudge ? EMBED_COLORS.TERRACOTTA : EMBED_COLORS.LAUREL,
      title: `${isJudge ? 'Judgement Dijatuhkan' : 'Penghargaan Diberikan'} · ${targetMember?.displayName || targetUser.username}`,
      description: `> *${reason}*\n\n${buildReputationSpectrum(nextRep)}\n**Reputasi Baru:** ${getBotReputationLabel(nextRep)}`,
      fields: [
        { name: '▸ Target', value: `<@${targetUser.id}>`, inline: true },
        { name: '▸ Perubahan', value: `**${delta >= 0 ? `+${delta}` : delta} Rep**`, inline: true },
        { name: '▸ Dewan Pelaksana', value: `<@${interaction.user.id}>`, inline: true },
      ],
      thumbnailUrl: filterPublicUrl(getMemberAvatarUrl(targetMember, targetUser)),
      withLogoThumbnail: true,
      pagePath: 'guild',
    });

    await interaction.editReply({ embeds: [repEmbed], ...(guildRow ? { components: [guildRow] } : {}) });
  }
}
