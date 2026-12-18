import { EmbedBuilder, GatewayIntentBits, SlashCommandBuilder } from 'discord.js';
import {
  computeLevelFromXp,
  db,
  FieldValue,
  GOD_TIERS,
  isGodMember,
  isHighGodMember,
  resolveGodTierFromMember,
  resolveMemberGodIdentity,
} from '../firebase.js';
import {
  getBotConfig,
  getChannelId,
  getKnownBotIds,
  getPublicSiteUrl,
  getSiteUrl,
  updateBotConfig,
} from '../botConfigStore.js';
import { getMemberAvatarUrl, syncGuildProfiles, syncSingleMemberProfile } from '../profileSync.js';
import {
  applyEmbedSiteMeta,
  buildAgendaEmbed,
  buildAnnouncementEmbed,
  buildEventEmbed,
  buildEventRsvpRow,
  buildGalleryEmbed,
  buildWebLinkRow,
  filterPublicUrl,
  publishBotLog,
  publishStatusHeartbeat,
} from '../websiteBridge.js';
import {
  getDayKey,
  getIsoWeekKey,
  markDiscordMemberActive,
  trackLifecycleMetric,
} from '../activityTracker.js';
import {
  buildGuildRegistrationRequiredPayload,
  ensureUserGuildRegistered,
  markUserGuildRegistered,
} from '../guildRegistry.js';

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
    .setDescription('Pantau progres Daily & Weekly Quest Adventurer Guild Anda secara realtime.')
    .addSubcommand((sub) =>
      sub.setName('status').setDescription('Lihat progres pesan chat, voice, dan quest aktif Anda.')
    ),

  new SlashCommandBuilder()
    .setName('leaderboard')
    .setDescription('Pantau klasemen realtime Amphoreus divisi Total EXP, Chat, atau Voice.')
    .addStringOption((opt) =>
      opt
        .setName('division')
        .setDescription('Pilih divisi leaderboard (Total, Chat, atau Voice)')
        .setRequired(false)
        .addChoices(
          { name: 'Keduanya (Total EXP)', value: 'both' },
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
        .setDescription('[GOD] Buat Title kustom baru ke katalog resmi Firebase.')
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
    .setDescription('Tautkan UID game (LFP/LFG/Solo/Competitive) atau cari teman mabar.')
    .addSubcommand((sub) =>
      sub
        .setName('link')
        .setDescription('Tautkan UID game Anda ke halaman Games Connection website.')
        .addStringOption((o) =>
          o
            .setName('game')
            .setDescription('Pilih judul game')
            .setRequired(true)
            .addChoices(
              { name: 'Honkai: Star Rail', value: 'Honkai: Star Rail' },
              { name: 'Genshin Impact', value: 'Genshin Impact' },
              { name: 'Wuthering Waves', value: 'Wuthering Waves' },
              { name: 'Valorant', value: 'Valorant' },
              { name: 'Mobile Legends (MLBB)', value: 'Mobile Legends (MLBB)' },
              { name: 'Honor of Kings (HoK)', value: 'Honor of Kings (HoK)' },
              { name: 'Zenless Zone Zero', value: 'Zenless Zone Zero' },
              { name: 'Minecraft SMP', value: 'Minecraft SMP' }
            )
        )
        .addStringOption((o) => o.setName('uid').setDescription('UID / In-Game Tag Anda').setRequired(true))
        .addStringOption((o) => o.setName('region').setDescription('Server / Region (mis. Asia, SEA)').setRequired(true))
        .addStringOption((o) => o.setName('main').setDescription('Karakter atau role utama').setRequired(false))
        .addBooleanOption((o) => o.setName('lfp').setDescription('Tandai sebagai LFP (Looking For Party)').setRequired(false))
        .addBooleanOption((o) => o.setName('lfg').setDescription('Tandai sebagai LFG (Looking For Guild)').setRequired(false))
        .addBooleanOption((o) => o.setName('solo').setDescription('Tandai sebagai Solo Play').setRequired(false))
        .addStringOption((o) =>
          o
            .setName('mode')
            .setDescription('Khusus game competitive: pilih Competitive atau Fun')
            .setRequired(false)
            .addChoices(
              { name: 'Competitive', value: 'Competitive' },
              { name: 'Fun', value: 'Fun' }
            )
        )
        .addStringOption((o) => o.setName('note').setDescription('Catatan mabar atau jam main').setRequired(false))
    )
    .addSubcommand((sub) =>
      sub
        .setName('list')
        .setDescription('Cari daftar pemain & UID game yang terhubung di server.')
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
        .addChannelOption((o) => o.setName('goodbye_channel').setDescription('Channel pesan goodbye member leave').setRequired(false))
        .addChannelOption((o) => o.setName('boost_channel').setDescription('Channel highlight server booster').setRequired(false))
        .addBooleanOption((o) => o.setName('welcome_enabled').setDescription('Aktifkan welcome chat otomatis').setRequired(false))
        .addBooleanOption((o) => o.setName('goodbye_enabled').setDescription('Aktifkan goodbye chat otomatis').setRequired(false))
        .addBooleanOption((o) => o.setName('boost_enabled').setDescription('Aktifkan boost highlight otomatis').setRequired(false))
    ),
];

function ensureConnectedReply(interaction) {
  const cfg = getBotConfig();
  if (!cfg.connected) {
    return 'Bot sedang **disconnected** dari website bridge. Primodial atau Titan GOD dapat menjalankan `/server-connect` terlebih dahulu.';
  }
  if (cfg.activeGuildId && interaction.guildId && cfg.activeGuildId !== interaction.guildId) {
    return `Bot saat ini terhubung ke **${cfg.activeGuildName}**. Primodial atau Titan GOD dapat menjalankan \`/server-connect\` di sini untuk memindahkan server.`;
  }
  return null;
}

export async function handleSlashCommand(interaction) {
  const { commandName } = interaction;
  const cfg = getBotConfig();
  const siteUrl = getSiteUrl();
  const subcommandName = interaction.options.getSubcommand(false);
  const isGuildRegisterCommand = commandName === 'guild' && subcommandName === 'register';

  if (!isGuildRegisterCommand) {
    const { registered } = await ensureUserGuildRegistered(interaction.user.id);
    if (!registered) {
      await interaction.reply(
        buildGuildRegistrationRequiredPayload({
          siteUrl,
          commandName: subcommandName ? `${commandName} ${subcommandName}` : commandName,
          buildWebLinkRow,
          applyEmbedSiteMeta,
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
  }

  // ---------------- /ping ----------------
  if (commandName === 'ping') {
    const apiLatencyMs = Math.max(1, Date.now() - interaction.createdTimestamp);
    const wsPingMs = Math.max(1, Math.round(interaction.client.ws.ping));
    const hasPresenceIntent = Boolean(
      interaction.client?.options?.intents?.has?.(GatewayIntentBits.GuildPresences)
    );

    const embed = new EmbedBuilder()
      .setColor(wsPingMs < 150 ? 0x48c78e : 0xd9ae5f)
      .setTitle('Amphoreus Oracle Pong')
      .addFields(
        { name: 'Discord WebSocket Ping', value: `\`${wsPingMs} ms\``, inline: true },
        { name: 'Interaction Response', value: `\`${apiLatencyMs} ms\``, inline: true },
        { name: 'Website Bridge', value: cfg.connected ? 'ONLINE & SYNCED' : 'PAUSED (/server-connect)', inline: true },
        { name: 'Gateway Mode', value: hasPresenceIntent ? 'FULL INTENTS (Presisi Realtime)' : 'STANDARD INTENTS', inline: true },
        { name: 'Bot Uptime', value: formatUptimeDuration(process.uptime()), inline: true },
        { name: 'Activity Filter', value: cfg.activityScopeEnabled ? `${(cfg.activityTargets || []).length} Target Aktif` : 'Semua Channel', inline: true }
      )
      .setTimestamp();

    applyEmbedSiteMeta(embed, 'Realtime Diagnostic | Amphoreus Oracle', { pagePath: '' });
    await interaction.reply({ embeds: [embed], ephemeral: true });
    return;
  }

  // ---------------- /bot-info ----------------
  if (commandName === 'bot-info') {
    const hasMembersIntent = Boolean(interaction.client?.options?.intents?.has?.(GatewayIntentBits.GuildMembers));
    const hasPresencesIntent = Boolean(interaction.client?.options?.intents?.has?.(GatewayIntentBits.GuildPresences));
    const avatar = interaction.client.user?.displayAvatarURL({ size: 256, extension: 'png' });

    const embed = new EmbedBuilder()
      .setColor(0xd9ae5f)
      .setTitle(`Bot Info | ${interaction.client.user?.tag || 'Amphoreus Oracle'}`)
      .setDescription(
        'Bot resmi komunitas **Amphoreus Universe** yang menyinkronkan profil, role GOD, XP Chat/Voice, Adventurer Guild, Quest, Event, Agenda, Annocement, dan Galery langsung ke Firebase & Website.'
      )
      .addFields(
        { name: 'Versi Bot', value: 'v2.5.0 (Firebase Integrated)', inline: true },
        { name: 'Uptime Proses', value: formatUptimeDuration(process.uptime()), inline: true },
        { name: 'WebSocket Ping', value: `${Math.max(1, Math.round(interaction.client.ws.ping))} ms`, inline: true },
        { name: 'Gateway Intents', value: hasMembersIntent && hasPresencesIntent ? 'Full Privileged Intents' : 'Standard Intents', inline: true },
        { name: 'Total Slash Commands', value: `${commandDefinitions.length} Commands`, inline: true },
        { name: 'Website Bridge', value: cfg.connected ? 'Terhubung' : 'Terputus', inline: true }
      )
      .setTimestamp();

    if (avatar) embed.setThumbnail(avatar);
    applyEmbedSiteMeta(embed, 'Amphoreus Oracle Core', { pagePath: '' });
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
    const iconUrl = guild?.iconURL({ size: 256, extension: 'png' });

    const embed = new EmbedBuilder()
      .setColor(0x6aa6e8)
      .setTitle(`Server Info | ${guild?.name || bs.guildName || 'Amphoreus Universe'}`)
      .addFields(
        { name: 'Total Humans', value: String(humanTotal), inline: true },
        {
          name: 'Bot Discord',
          value: typeof bs.activeBotCount === 'number' ? `${bs.activeBotCount} Aktif / ${botTotal} Total` : `${botTotal} Total`,
          inline: true,
        },
        { name: 'User Online Now', value: String(bs.onlineCount ?? 0), inline: true },
        { name: 'Aktif di Voice', value: String(bs.voiceActiveCount ?? 0), inline: true },
        { name: 'Server Boost', value: `Level ${guild?.premiumTier ?? 0} (${guild?.premiumSubscriptionCount ?? 0} Boost)`, inline: true },
        { name: 'Filter Aktivitas', value: cfg.activityScopeEnabled ? `${(cfg.activityTargets || []).length} Target` : 'Semua Channel', inline: true }
      )
      .setTimestamp();

    if (iconUrl) embed.setThumbnail(iconUrl);
    applyEmbedSiteMeta(embed, 'Live Discord & Firebase Telemetry', { pagePath: '' });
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

    const embed = new EmbedBuilder()
      .setColor(0x6aa6e8)
      .setTitle(`Avatar HD | ${targetMember?.displayName || targetUser.globalName || targetUser.username}`)
      .setDescription(`Tipe tampilan: **${scope === 'server' && targetMember?.avatar ? 'Server Avatar' : 'Global Discord Avatar'}**\n[Download / Buka Full Resolution](${hdUrl})`)
      .setImage(hdUrl)
      .setTimestamp();

    applyEmbedSiteMeta(embed, `@${targetUser.username}`, { pagePath: 'profile' });
    await interaction.reply({ embeds: [embed] });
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
      await interaction.editReply('Data Adventurer Guild Anda tidak ditemukan. Gunakan `/guild register` terlebih dahulu.');
      return;
    }

    if (adv.lastBlessingDate === todayKey) {
      await interaction.editReply(
        `Anda sudah mengklaim **Daily Blessing** hari ini (${todayKey}). Silakan kembali besok!`
      );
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
        nextCoins = (cur.coins ?? 250) + coinsGain;
        nextRep = Math.min(1000, Math.max(-1000, (cur.reputation ?? 0) + repGain));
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

    const embed = new EmbedBuilder()
      .setColor(0x48c78e)
      .setTitle(`Daily Guild Blessing | ${adv.displayName || interaction.user.username}`)
      .setDescription(`Bonus harian berhasil diklaim untuk tanggal **${todayKey}** (${adv.guildRace} · ${adv.guildClass})!`)
      .addFields(
        { name: 'Coins Diterima', value: `+${coinsGain} Coins (Total: ${nextCoins.toLocaleString()})`, inline: true },
        { name: 'Reputasi Diterima', value: `+${repGain} Rep (${getBotReputationLabel(nextRep)})`, inline: true }
      )
      .setTimestamp();

    applyEmbedSiteMeta(embed, 'Adventurer Guild Daily Stipend', { pagePath: 'guild' });
    const row = buildWebLinkRow([{ label: 'Buka Adventurer Guild', pagePath: 'guild' }]);
    await interaction.editReply({ embeds: [embed], ...(row ? { components: [row] } : {}) });
    return;
  }

  // ---------------- /quest ----------------
  if (commandName === 'quest') {
    await interaction.deferReply({ ephemeral: true });
    const dayKey = getDayKey();
    const weekKey = getIsoWeekKey();
    const advSnap = await db.collection('adventurers').doc(interaction.user.id).get();
    const adv = advSnap.exists ? advSnap.data() : null;
    if (!adv) {
      await interaction.editReply('Profil Adventurer belum ditemukan. Jalankan `/guild register`.');
      return;
    }

    const daily =
      adv.dailyProgress?.dateKey === dayKey
        ? adv.dailyProgress
        : { chatCount: 0, voiceMinutes: 0, claimedIds: [] };
    const weekly =
      adv.weeklyProgress?.weekKey === weekKey
        ? adv.weeklyProgress
        : { chatCount: 0, voiceMinutes: 0, claimedIds: [] };

    const embed = new EmbedBuilder()
      .setColor(0xd9ae5f)
      .setTitle(`Quest Tracker | ${adv.displayName || interaction.user.username}`)
      .setDescription(`Ras & Class: **${adv.guildRace} · ${adv.guildClass}** | Rank **${adv.guildRank || 'F'}**`)
      .addFields(
        {
          name: `Progres Harian (${dayKey})`,
          value: `Pesan Chat: \`${daily.chatCount || 0}\`\nMenit Voice: \`${daily.voiceMinutes || 0} mnt\`\nQuest Diklaim: \`${(daily.claimedIds || []).length}\``,
          inline: true,
        },
        {
          name: `Progres Mingguan (${weekKey})`,
          value: `Pesan Chat: \`${weekly.chatCount || 0}\`\nMenit Voice: \`${weekly.voiceMinutes || 0} mnt\`\nQuest Diklaim: \`${(weekly.claimedIds || []).length}\``,
          inline: true,
        }
      )
      .setTimestamp();

    applyEmbedSiteMeta(embed, 'Klaim hadiah quest langsung di halaman Adventurer Guild website', {
      pagePath: 'guild',
    });
    const row = buildWebLinkRow([{ label: 'Klaim Quest di Website', pagePath: 'guild' }]);
    await interaction.editReply({ embeds: [embed], ...(row ? { components: [row] } : {}) });
    return;
  }

  // ---------------- /server-connect (High GOD) ----------------
  if (commandName === 'server-connect') {
    if (!interaction.guild) {
      await interaction.reply({ content: 'Jalankan `/server-connect` di dalam server Discord.', ephemeral: true });
      return;
    }
    if (!isHighGodMember(interaction.member, cfg.roles)) {
      await interaction.reply({
        content: 'Akses ditolak. Hanya **Primodial** atau **Titan** GOD yang dapat menjalankan `/server-connect`.',
        ephemeral: true,
      });
      return;
    }

    await interaction.deferReply();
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
    const embed = new EmbedBuilder()
      .setColor(0x48c78e)
      .setTitle(`Connected: ${interaction.guild.name}`)
      .setDescription(
        `Bridge server aktif. Foto profil member, klasemen leaderboard, daftar kategori/channel, role, serta Dewan GOD sudah tersinkron ke Firebase Firestore.${!publicSiteUrl ? `\n\n**Local Portal:** ${siteUrl}` : ''}`
      )
      .addFields(
        { name: 'Users Synced', value: String(res.syncedMembers), inline: true },
        { name: 'GOD Stewards Synced', value: String(res.syncedGods), inline: true },
        { name: 'Channels / Roles', value: `${res.channelsCount} ch / ${res.rolesCount} roles`, inline: true }
      )
      .setTimestamp();

    applyEmbedSiteMeta(embed, 'Kelola filter & pengaturan di Admin Dashboard -> Setting Bot', {
      pagePath: '',
      withThumbnail: true,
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
      await interaction.reply({ content: 'Jalankan `/server-disconnect` di dalam server Discord.', ephemeral: true });
      return;
    }
    if (!isHighGodMember(interaction.member, cfg.roles)) {
      await interaction.reply({
        content: 'Akses ditolak. Hanya **Primodial** atau **Titan** GOD yang dapat menjalankan `/server-disconnect`.',
        ephemeral: true,
      });
      return;
    }

    await interaction.deferReply();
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

    const embed = new EmbedBuilder()
      .setColor(0xe66e5e)
      .setTitle(`Disconnected: ${interaction.guild.name}`)
      .setDescription(
        'Bridge website, XP chat/voice, dan dispatch otomatis telah dijeda sementara. Jalankan `/server-connect` kapan saja untuk mengaktifkan kembali.'
      )
      .setTimestamp();

    applyEmbedSiteMeta(embed, 'Amphoreus Oracle Bridge', { pagePath: null });
    await interaction.editReply({ embeds: [embed] });
    return;
  }

  // ---------------- /website (Public) ----------------
  if (commandName === 'website') {
    const page = interaction.options.getString('page') || 'home';
    const pageMeta = WEB_PAGES.find((p) => p.value === page) || WEB_PAGES[0];
    const targetPath = page === 'home' ? '' : page;
    const targetUrl = page === 'home' ? siteUrl : `${siteUrl}/#/${page}`;

    const embed = new EmbedBuilder()
      .setColor(0x6aa6e8)
      .setTitle(`Amphoreus Universe | ${pageMeta.name}`)
      .setDescription(
        `Akses portal komunitas realtime yang terhubung dengan **${cfg.activeGuildName || 'Amphoreus Universe'}**.\n\n**Status Bridge:** ${cfg.connected ? 'Terhubung Live' : 'Dijeda'}\n**Tautan:** ${targetUrl}`
      )
      .setTimestamp();

    applyEmbedSiteMeta(embed, 'Amphoreus Community Portal', {
      pagePath: targetPath,
      withThumbnail: true,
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
    const embed = new EmbedBuilder()
      .setColor(0xd9ae5f)
      .setTitle('Amphoreus Oracle Command Directory')
      .setDescription('Daftar seluruh slash command resmi Discord Bot yang terintegrasi dengan Firebase & Website.')
      .addFields(
        {
          name: 'Utilitas & Informasi Server',
          value: [
            '`/ping` — Cek latency bot & status koneksi bridge',
            '`/help` — Tampilkan direktori command bot ini',
            '`/bot-info` — Versi bot, uptime, intents & jumlah command',
            '`/server-info` — Statistik human, bot aktif, online & voice',
            '`/website [page]` — Tautan cepat ke halaman website',
            '`/avatar [member] [type]` — Unduh foto profil Discord HD',
          ].join('\n'),
        },
        {
          name: 'Aktivitas Citizen, Guild & Komunitas',
          value: [
            '`/daily` — Klaim bonus harian Coins & Reputasi Adventurer Guild',
            '`/quest status` — Cek progres Daily & Weekly Quest hari ini',
            '`/leaderboard [division]` — Klasemen Total, Chat, atau Voice',
            '`/profile [member]` — Kartu profil, Title, Reputasi & ranking',
            '`/stats [member]` — Ringkasan cepat Level & perolehan XP',
            '`/guild register|status|info|request-rank` — Sistem Adventurer Guild',
            '`/title equip|list` — Pasang & lihat katalog Title profil',
            '`/reputation view [member]` — Cek skor Reputasi & akses jalur',
            '`/games link|list` — Tautkan Game UID (LFP/LFG/Solo/Competitive)',
            '`/god-council roster|tiers` — Lihat daftar Dewan GOD & hirarkinya',
            '`/event list|rsvp` — Lihat event aktif & ikut RSVP di Discord',
            '`/agenda list` — Lihat jadwal kegiatan mingguan komunitas',
            '`/gallery create|latest` — Unggah & lihat karya visual Galery',
          ].join('\n'),
        },
        {
          name: 'Stewardship (GOD Roles Only)',
          value: [
            '`/announce create` — Publikasikan pengumuman resmi (+Pin/Mention)',
            '`/event create` & `/agenda create` — Buat event & jadwal mingguan',
            '`/xp-manage grant` — Tambah/kurangi XP Chat, Voice, atau Keduanya',
            '`/title create|grant` — Buat Title kustom & berikan ke citizen',
            '`/reputation commend|judge` — Beri penghargaan atau Judgement',
            '`/guild promote` — Verifikasi & naikkan Rank Adventurer (F-SSS)',
          ].join('\n'),
        },
        {
          name: 'Infrastruktur & Pengaturan (Primodial & Titan)',
          value: [
            '`/server-connect` & `/server-disconnect` — Kontrol koneksi bridge',
            '`/server-sync` — Refresh paksa avatar, GOD, kategori & channel',
            '`/bot-settings view|set` — Lihat/ubah pengaturan bot live',
          ].join('\n'),
        }
      );

    applyEmbedSiteMeta(embed, 'Pengaturan lengkap juga tersedia di Website Admin Dashboard -> Setting Bot', {
      pagePath: '',
      withThumbnail: true,
    });

    await interaction.reply({ embeds: [embed], ephemeral: true });
    return;
  }

  // ---------------- /bot-settings (High GOD) ----------------
  if (commandName === 'bot-settings') {
    if (!isHighGodMember(interaction.member, cfg.roles)) {
      await interaction.reply({
        content: 'Akses ditolak. Hanya **Primodial** atau **Titan** GOD yang dapat mengelola `/bot-settings`.',
        ephemeral: true,
      });
      return;
    }

    const sub = interaction.options.getSubcommand();
    if (sub === 'view') {
      const embed = new EmbedBuilder()
        .setColor(0xd9ae5f)
        .setTitle('Live Amphoreus Bot Settings')
        .addFields(
          { name: 'Status Bridge', value: cfg.connected ? 'Terhubung' : 'Terputus', inline: true },
          { name: 'Server Aktif', value: `${cfg.activeGuildName || 'Unbound'} (${cfg.activeGuildId || 'None'})`, inline: true },
          { name: 'XP Multiplier', value: `${cfg.xpMultiplier}x (${cfg.xpEnabled ? 'Active' : 'Paused'})`, inline: true },
          { name: 'Filter Aktivitas', value: cfg.activityScopeEnabled ? `Aktif (${(cfg.activityTargets || []).length} target)` : 'Semua Channel', inline: true },
          { name: 'Website URL', value: siteUrl, inline: true },
          {
            name: 'Channel Bindings',
            value: [
              `Annocement: ${getChannelId('announcements') ? `<#${getChannelId('announcements')}>` : 'Belum diatur'}`,
              `Event: ${getChannelId('events') ? `<#${getChannelId('events')}>` : 'Belum diatur'}`,
              `Agenda: ${getChannelId('agenda') ? `<#${getChannelId('agenda')}>` : 'Belum diatur'}`,
              `Galery: ${getChannelId('gallery') ? `<#${getChannelId('gallery')}>` : 'Belum diatur'}`,
              `Welcome: ${getChannelId('welcome') ? `<#${getChannelId('welcome')}>` : 'Belum diatur'} (${cfg.welcomeBotMode || 'detect_and_tag'})`,
              `Goodbye: ${getChannelId('goodbye') ? `<#${getChannelId('goodbye')}>` : 'Belum diatur'} (${cfg.goodbyeBotMode || 'ignore_bots'})`,
              `Boost Highlight: ${getChannelId('boostHighlight') ? `<#${getChannelId('boostHighlight')}>` : 'Belum diatur'}`,
            ].join('\n'),
          }
        )
        .setFooter({ text: 'Atur filter channel/category lebih detail di Website Admin Dashboard -> Setting Bot' });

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
      const goodbyeEnabled = interaction.options.getBoolean('goodbye_enabled');
      const boostEnabled = interaction.options.getBoolean('boost_enabled');

      const chAnn = interaction.options.getChannel('announcements_channel');
      const chEvt = interaction.options.getChannel('events_channel');
      const chAgd = interaction.options.getChannel('agenda_channel');
      const chGal = interaction.options.getChannel('gallery_channel');
      const chWel = interaction.options.getChannel('welcome_channel');
      const chBye = interaction.options.getChannel('goodbye_channel');
      const chBoost = interaction.options.getChannel('boost_channel');

      if (mult !== null) patch.xpMultiplier = mult;
      if (xpEnabled !== null) patch.xpEnabled = xpEnabled;
      if (presence !== null) patch.botPresenceText = presence;
      if (webUrl !== null) patch.websiteUrl = webUrl;
      if (welcomeEnabled !== null) patch.welcomeMessageEnabled = welcomeEnabled;
      if (goodbyeEnabled !== null) patch.goodbyeMessageEnabled = goodbyeEnabled;
      if (boostEnabled !== null) patch.boostHighlightEnabled = boostEnabled;

      if (chAnn) channelPatch.announcements = chAnn.id;
      if (chEvt) channelPatch.events = chEvt.id;
      if (chAgd) channelPatch.agenda = chAgd.id;
      if (chGal) channelPatch.gallery = chGal.id;
      if (chWel) channelPatch.welcome = chWel.id;
      if (chBye) channelPatch.goodbye = chBye.id;
      if (chBoost) channelPatch.boostHighlight = chBoost.id;
      if (Object.keys(channelPatch).length > 0) patch.channels = channelPatch;

      patch.updatedBy = interaction.member.displayName || interaction.user.username;
      const updated = await updateBotConfig(patch);

      await interaction.editReply(
        `Pengaturan bot tersimpan ke Firestore! Multiplier: **${updated.xpMultiplier}x**, XP Engine: **${updated.xpEnabled ? 'Active' : 'Paused'}**.`
      );
      return;
    }
  }

  // Check active server connection for remaining data-bound commands
  const blockMsg = ensureConnectedReply(interaction);
  if (blockMsg && !['god-council', 'server-sync'].includes(commandName)) {
    await interaction.reply({ content: blockMsg, ephemeral: true });
    return;
  }

  // ---------------- /leaderboard (Public, 3 Divisions) ----------------
  if (commandName === 'leaderboard') {
    const division = interaction.options.getString('division') || 'both';
    const orderField = division === 'chat' ? 'chatXp' : division === 'voice' ? 'voiceXp' : 'xp';
    await interaction.deferReply();

    const snap = await db.collection('leaderboard').orderBy(orderField, 'desc').limit(10).get();
    if (snap.empty) {
      await interaction.editReply('Belum ada data leaderboard di Firebase.');
      return;
    }

    const lines = snap.docs.map((docSnap, idx) => {
      const m = docSnap.data();
      const score =
        division === 'chat'
          ? `${(m.chatXp || 0).toLocaleString()} Chat XP (${(m.messages || 0).toLocaleString()} msgs)`
          : division === 'voice'
            ? `${(m.voiceXp || 0).toLocaleString()} Voice XP (${Math.floor((m.voiceMinutes || 0) / 60)}h ${(m.voiceMinutes || 0) % 60}m)`
            : `${(m.xp || 0).toLocaleString()} XP`;
      return `\`#${String(idx + 1).padStart(2, '0')}\` **${m.displayName}** (${m.tier || 'Mortal'}) — \`${score}\` · LV.${m.level || 1}`;
    });

    const titleSuffix = division === 'chat' ? 'Divisi Chat' : division === 'voice' ? 'Divisi Voice' : 'Divisi Total (Keduanya)';
    const embed = new EmbedBuilder()
      .setColor(0xd9ae5f)
      .setTitle(`Amphoreus Leaderboard (${titleSuffix})`)
      .setDescription(lines.join('\n'))
      .setTimestamp();

    applyEmbedSiteMeta(embed, 'Disinkronkan realtime dengan Firebase Firestore', {
      pagePath: 'leaderboard',
      withThumbnail: true,
    });

    const row = buildWebLinkRow([{ label: 'Buka Leaderboard Lengkap', pagePath: 'leaderboard' }]);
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
      return { ...data, chatXp, voiceXp, xp: data.xp ?? chatXp + voiceXp };
    });

    const byCombined = [...allRows].sort((a, b) => (b.xp || 0) - (a.xp || 0));
    const byChat = [...allRows].sort((a, b) => (b.chatXp || 0) - (a.chatXp || 0));
    const byVoice = [...allRows].sort((a, b) => (b.voiceXp || 0) - (a.voiceXp || 0));

    const combinedIdx = byCombined.findIndex((r) => r.discordId === targetUser.id);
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

    const embed = new EmbedBuilder()
      .setColor((record?.reputation ?? 0) <= -200 ? 0x992b3b : 0x6aa6e8)
      .setAuthor({
        name: record?.displayName || targetMember?.displayName || targetUser.globalName || targetUser.username,
        ...(safeAvatar ? { iconURL: safeAvatar } : {}),
      })
      .setDescription(record?.bio || 'Citizen of Amphoreus Universe.')
      .addFields(
        { name: 'Status GOD / Order', value: `${godIdentity.hasGodRole ? 'GOD · ' : ''}${godIdentity.tier}`, inline: true },
        { name: 'Title Terpasang', value: equippedTitleName, inline: true },
        { name: 'Reputation', value: getBotReputationLabel(record?.reputation ?? 0), inline: true },
        { name: 'Level & XP', value: `LV.${record?.level || 1} (${(record?.xp || 0).toLocaleString()} XP)`, inline: true },
        { name: 'Guild & Coins', value: `${advData ? `${advData.guildRace || 'Human'} · ${advData.guildClass} (Rank ${advData.guildRank || 'F'})` : 'Unregistered'} | ${(record?.coins ?? 250).toLocaleString()} Coins`, inline: true },
        { name: 'Linked Games', value: String(gamesSnap.size), inline: true },
        { name: 'Combined Rank', value: combinedIdx >= 0 ? `#${combinedIdx + 1}` : 'Unranked', inline: true },
        { name: 'Chat Rank', value: chatIdx >= 0 ? `#${chatIdx + 1}` : 'Unranked', inline: true },
        { name: 'Voice Rank', value: voiceIdx >= 0 ? `#${voiceIdx + 1}` : 'Unranked', inline: true },
        { name: 'Total Chat', value: `${(record?.messages || 0).toLocaleString()} msgs (${(record?.chatXp || 0).toLocaleString()} XP)`, inline: true },
        { name: 'Total Voice', value: `${Math.floor(voiceMin / 60)}h ${voiceMin % 60}m (${(record?.voiceXp || 0).toLocaleString()} XP)`, inline: true }
      )
      .setTimestamp();

    if (safeAvatar) embed.setThumbnail(safeAvatar);
    applyEmbedSiteMeta(embed, 'Amphoreus Citizen Profile', { pagePath: 'profile' });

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
    if (!data) {
      await interaction.editReply(`${targetUser.username} belum memiliki catatan statistik aktivitas XP. Mulai aktif di channel yang dipantau!`);
      return;
    }

    const safeAvatar = filterPublicUrl(data.avatar || targetUser.displayAvatarURL({ size: 256, extension: 'png' }));
    const embed = new EmbedBuilder()
      .setColor(0xd9ae5f)
      .setTitle(`Activity Stats | ${data.displayName || targetUser.username}`)
      .addFields(
        { name: 'Order / Hierarchy', value: `${data.hasGodRole ? 'GOD · ' : ''}${data.tier || 'Mortal'}`, inline: true },
        { name: 'Level', value: `LV.${data.level || 1}`, inline: true },
        { name: 'Total Points', value: `${(data.xp || 0).toLocaleString()} XP`, inline: true },
        { name: 'Chat Activity', value: `${(data.chatXp || 0).toLocaleString()} XP (${data.messages || 0} msgs)`, inline: true },
        { name: 'Voice Activity', value: `${(data.voiceXp || 0).toLocaleString()} XP (${Math.floor((data.voiceMinutes || 0) / 60)}h ${(data.voiceMinutes || 0) % 60}m)`, inline: true },
        { name: 'Streak', value: `${data.streakDays || 1} Hari`, inline: true }
      )
      .setTimestamp();

    if (safeAvatar) embed.setThumbnail(safeAvatar);
    applyEmbedSiteMeta(embed, null, { pagePath: 'profile' });
    await interaction.editReply({ embeds: [embed] });
    return;
  }

  // ---------------- /event (list | rsvp | create) ----------------
  if (commandName === 'event') {
    const sub = interaction.options.getSubcommand();

    if (sub === 'list') {
      await interaction.deferReply();
      const snap = await db.collection('events').orderBy('startsAt', 'asc').limit(8).get();
      if (snap.empty) {
        await interaction.editReply('Belum ada Event aktif saat ini. Pantau terus pengumuman Dewan GOD atau buat via `/event create`.');
        return;
      }

      const lines = snap.docs.map((d) => {
        const e = d.data();
        return `• **${e.title}** (${e.category})\n  ID: \`${e.id}\` | Game: ${e.game} | Mulai: ${e.startsAt} | RSVP: ${(e.attendees || []).length}/${e.maxParticipants || 50}`;
      });

      const embed = new EmbedBuilder()
        .setColor(0xd9ae5f)
        .setTitle('Daftar Event Amphoreus')
        .setDescription(`${lines.join('\n\n')}\n\nGunakan \`/event rsvp event_id:<ID>\` untuk ikut atau batal mendaftar.`)
        .setTimestamp();

      applyEmbedSiteMeta(embed, null, { pagePath: 'event', withThumbnail: true });
      const row = buildWebLinkRow([{ label: 'Buka Halaman Event', pagePath: 'event' }]);
      await interaction.editReply({ embeds: [embed], ...(row ? { components: [row] } : {}) });
      return;
    }

    if (sub === 'rsvp') {
      await interaction.deferReply({ ephemeral: true });
      const eventId = interaction.options.getString('event_id', true).trim();
      const evtRef = db.collection('events').doc(eventId);
      const evtSnap = await evtRef.get();
      if (!evtSnap.exists) {
        await interaction.editReply(`Event ID \`${eventId}\` tidak ditemukan. Cek ID yang valid lewat \`/event list\`.`);
        return;
      }

      const evt = evtSnap.data();
      const handle = interaction.user.username;
      const attendees = Array.isArray(evt.attendees) ? evt.attendees : [];
      const joined = attendees.includes(handle);
      const nextAttendees = joined ? attendees.filter((a) => a !== handle) : [...attendees, handle];
      await evtRef.update({ attendees: nextAttendees, _serverSyncedAt: FieldValue.serverTimestamp() });

      await interaction.editReply(
        joined
          ? `Anda membatalkan RSVP untuk **${evt.title}** (${nextAttendees.length} peserta tersisa).`
          : `Berhasil bergabung RSVP di **${evt.title}**! Total peserta: **${nextAttendees.length}/${evt.maxParticipants || 50}**.`
      );
      return;
    }

    if (!isGodMember(interaction.member, cfg.roles)) {
      await interaction.reply({ content: 'Hanya Dewan GOD (Primodial, Titan, Olimpus, Demigod) yang dapat membuat Event.', ephemeral: true });
      return;
    }
    await interaction.deferReply();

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

    const targetChannelId = getChannelId('events');
    const payload = {
      embeds: [buildEventEmbed(eventDoc)],
      components: [buildEventRsvpRow(id)],
    };

    if (targetChannelId && targetChannelId !== interaction.channelId) {
      const ch = await interaction.client.channels.fetch(targetChannelId).catch(() => null);
      if (ch && ch.isTextBased()) await ch.send(payload);
    }

    await interaction.editReply({ content: 'Event berhasil diterbitkan ke Firebase & website!', ...payload });
    return;
  }

  // ---------------- /agenda (list | create) ----------------
  if (commandName === 'agenda') {
    const sub = interaction.options.getSubcommand();

    if (sub === 'list') {
      await interaction.deferReply();
      const snap = await db.collection('agenda').orderBy('dateISO', 'asc').limit(10).get();
      if (snap.empty) {
        await interaction.editReply('Belum ada jadwal Agenda yang tercatat di Firebase saat ini.');
        return;
      }

      const lines = snap.docs.map((d) => {
        const s = d.data();
        return `• **${s.title}** (${s.category})\n  ${s.dayLabel} (${s.dateISO}) · ${s.timeRange} @ ${s.channelName}`;
      });

      const embed = new EmbedBuilder()
        .setColor(0x48c78e)
        .setTitle('Jadwal Agenda Amphoreus')
        .setDescription(lines.join('\n\n'))
        .setTimestamp();

      applyEmbedSiteMeta(embed, null, { pagePath: 'agenda', withThumbnail: true });
      const row = buildWebLinkRow([{ label: 'Buka Halaman Agenda', pagePath: 'agenda' }]);
      await interaction.editReply({ embeds: [embed], ...(row ? { components: [row] } : {}) });
      return;
    }

    if (!isGodMember(interaction.member, cfg.roles)) {
      await interaction.reply({ content: 'Hanya Dewan GOD yang dapat membuat jadwal Agenda.', ephemeral: true });
      return;
    }
    await interaction.deferReply();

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
    const embed = buildAgendaEmbed(slot);

    const targetChannelId = getChannelId('agenda');
    if (targetChannelId && targetChannelId !== interaction.channelId) {
      const ch = await interaction.client.channels.fetch(targetChannelId).catch(() => null);
      if (ch && ch.isTextBased()) await ch.send({ embeds: [embed] });
    }

    await interaction.editReply({ content: 'Agenda baru berhasil disimpan ke Firebase & website!', embeds: [embed] });
    return;
  }

  // ---------------- /announce create (GOD Only) ----------------
  if (commandName === 'announce') {
    if (!isGodMember(interaction.member, cfg.roles)) {
      await interaction.reply({ content: 'Hanya Dewan GOD yang dapat menerbitkan pengumuman.', ephemeral: true });
      return;
    }
    await interaction.deferReply();

    const id = `ann-${Date.now()}`;
    const pingRole = interaction.options.getRole('ping_role');
    const ann = {
      id,
      title: interaction.options.getString('title', true),
      body: interaction.options.getString('body', true),
      category: interaction.options.getString('category') || 'Decree',
      priority: interaction.options.getBoolean('pinned') ? 'pinned' : 'normal',
      authorName: interaction.member.displayName || interaction.user.username,
      authorTier: resolveGodTierFromMember(interaction.member, cfg.roles),
      authorAvatar: getMemberAvatarUrl(interaction.member, interaction.user),
      tags: ['Discord', 'GOD Dispatch'],
      createdAt: new Date().toISOString(),
      _serverSyncedAt: FieldValue.serverTimestamp(),
    };

    await db.collection('announcements').doc(id).set(ann);
    const embed = buildAnnouncementEmbed(ann);

    const targetChannelId = getChannelId('announcements');
    if (targetChannelId && targetChannelId !== interaction.channelId) {
      const ch = await interaction.client.channels.fetch(targetChannelId).catch(() => null);
      if (ch && ch.isTextBased()) {
        await ch.send({ content: pingRole ? `<@&${pingRole.id}>` : undefined, embeds: [embed] });
      }
    }

    await interaction.editReply({
      content: pingRole ? `<@&${pingRole.id}> Pengumuman tersinkronisasi ke website!` : 'Pengumuman berhasil dipublikasikan ke Discord & website!',
      embeds: [embed],
    });
    return;
  }

  // ---------------- /gallery (create | latest) ----------------
  if (commandName === 'gallery') {
    const sub = interaction.options.getSubcommand();

    if (sub === 'latest') {
      await interaction.deferReply();
      const snap = await db.collection('gallery').orderBy('createdAt', 'desc').limit(5).get();
      if (snap.empty) {
        await interaction.editReply('Galery masih kosong. Jadilah yang pertama mengunggah lewat `/gallery create`!');
        return;
      }

      const lines = snap.docs.map((d, idx) => {
        const g = d.data();
        return `\`#${idx + 1}\` **${g.title}** (${g.category}) — oleh **${g.artistName}** (${g.artistHandle})`;
      });

      const firstImg = filterPublicUrl(snap.docs[0]?.data()?.imageUrl);
      const embed = new EmbedBuilder()
        .setColor(0xd9ae5f)
        .setTitle('Karya Terbaru | Amphoreus Galery')
        .setDescription(lines.join('\n'))
        .setTimestamp();
      if (firstImg) embed.setImage(firstImg);

      applyEmbedSiteMeta(embed, null, { pagePath: 'galery' });
      const row = buildWebLinkRow([{ label: 'Buka Galery Lengkap', pagePath: 'galery' }]);
      await interaction.editReply({ embeds: [embed], ...(row ? { components: [row] } : {}) });
      return;
    }

    await interaction.deferReply();
    const attachment = interaction.options.getAttachment('image');
    const url = attachment?.url || interaction.options.getString('image_url');
    if (!url) {
      await interaction.editReply('Silakan lampirkan file gambar pada opsi `image` atau tempel tautan pada `image_url`.');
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
      artistTier: resolveGodTierFromMember(interaction.member, cfg.roles),
      likes: 0,
      likedBy: [],
      createdAt: new Date().toISOString(),
      _serverSyncedAt: FieldValue.serverTimestamp(),
    };

    await db.collection('gallery').doc(id).set(plate);
    const embed = buildGalleryEmbed(plate);

    const targetChannelId = getChannelId('gallery');
    if (targetChannelId && targetChannelId !== interaction.channelId) {
      const ch = await interaction.client.channels.fetch(targetChannelId).catch(() => null);
      if (ch && ch.isTextBased()) await ch.send({ embeds: [embed] });
    }

    await interaction.editReply({ content: 'Karya visual berhasil dipublikasikan ke Galery website!', embeds: [embed] });
    return;
  }

  // ---------------- /games (link | list) ----------------
  if (commandName === 'games') {
    const sub = interaction.options.getSubcommand();
    await interaction.deferReply({ ephemeral: sub === 'link' });

    if (sub === 'link') {
      const game = interaction.options.getString('game', true);
      const uid = interaction.options.getString('uid', true);
      const docId = `${interaction.user.id}-${game.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
      const competitiveSet = new Set(['Valorant', 'Mobile Legends (MLBB)', 'Honor of Kings (HoK)']);
      const soloInput = interaction.options.getBoolean('solo') ?? false;
      const lfpOpt = interaction.options.getBoolean('lfp');
      const lfgOpt = interaction.options.getBoolean('lfg');
      const soloPlay = soloInput;
      const lookingForParty = soloPlay ? false : lfpOpt ?? !lfgOpt;
      const lookingForGuild = soloPlay ? false : Boolean(lfgOpt);
      const playPreference = competitiveSet.has(game)
        ? interaction.options.getString('mode') || 'Competitive'
        : '';
      const godIdentity = interaction.member
        ? resolveMemberGodIdentity(interaction.member, cfg.roles)
        : { tier: 'Mortal', hasGodRole: false };

      const payload = {
        id: docId,
        discordId: interaction.user.id,
        username: interaction.user.username,
        avatar: getMemberAvatarUrl(interaction.member, interaction.user),
        tier: godIdentity.tier,
        hasGodRole: godIdentity.hasGodRole,
        game,
        uid,
        serverRegion: interaction.options.getString('region', true),
        roleOrMain: interaction.options.getString('main') || '',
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
        playPreference ? `Mode: ${playPreference}` : null,
      ]
        .filter(Boolean)
        .join(' · ');

      await db.collection('gamesConnections').doc(docId).set(payload, { merge: true });
      await interaction.editReply(
        `UID **${game}** (\`${uid}\`) berhasil ditautkan (${statusText}) ke website Games Connection!`
      );
      return;
    }

    if (sub === 'list') {
      const gameFilter = interaction.options.getString('game');
      const snap = await db.collection('gamesConnections').limit(20).get();
      const rows = snap.docs
        .map((d) => d.data())
        .filter((r) => !gameFilter || r.game.toLowerCase().includes(gameFilter.toLowerCase()));

      if (rows.length === 0) {
        await interaction.editReply('Belum ada UID game terdaftar yang sesuai dengan filter tersebut.');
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
            .join('/');
          return `• **@${r.username}** — **${r.game}** (\`${r.uid}\`, ${r.serverRegion}) [${flags || 'Player'}]`;
        })
        .join('\n');

      const embed = new EmbedBuilder()
        .setColor(0x6aa6e8)
        .setTitle(gameFilter ? `Games Connection | ${gameFilter}` : 'Games Connection Directory')
        .setDescription(text);

      applyEmbedSiteMeta(embed, null, { pagePath: 'games-connection' });
      const row = buildWebLinkRow([{ label: 'Buka Games Connection', pagePath: 'games-connection' }]);
      await interaction.editReply({ embeds: [embed], ...(row ? { components: [row] } : {}) });
      return;
    }
  }

  // ---------------- /god-council (roster | tiers) ----------------
  if (commandName === 'god-council') {
    const sub = interaction.options.getSubcommand();

    if (sub === 'tiers') {
      const embed = new EmbedBuilder()
        .setColor(0xe5b95c)
        .setTitle('Hirarki Dewan GOD Amphoreus')
        .setDescription(
          [
            '**I. Primodial** — Pendiri & otoritas puncak infrastruktur bot, konfigurasi penuh, dan arbitrase dewan.',
            '**II. Titan** — Pengatur kampanye besar, event turnamen, dan sinkronisasi server.',
            '**III. Olimpus** — Kurator komunitas, jadwal agenda, galery visual, dan pengumuman.',
            '**IV. Demigod** — Moderator garis depan, squad leader, dan pengawal ketertiban komunitas.',
          ].join('\n\n')
        );
      applyEmbedSiteMeta(embed, 'Amphoreus Staff Pantheon', { pagePath: 'staff' });
      await interaction.reply({ embeds: [embed], ephemeral: true });
      return;
    }

    await interaction.deferReply();
    const snap = await db.collection('staff').orderBy('order', 'asc').get();
    const allGods = snap.docs.map((d) => d.data());

    const sections = GOD_TIERS.map((tier) => {
      const list = allGods.filter((g) => g.tier === tier);
      const body = list.length
        ? list.map((g) => `• **${g.name}** (${g.handle}) — ${g.hasGodRole ? 'GOD Role · ' : ''}${g.title || tier}`).join('\n')
        : '_Belum ada anggota_';
      return `**${tier.toUpperCase()}**\n${body}`;
    });

    const embed = new EmbedBuilder()
      .setColor(0xe5b95c)
      .setTitle('Amphoreus GOD Council Roster')
      .setDescription(sections.join('\n\n'));

    applyEmbedSiteMeta(embed, 'Disinkronkan langsung dari role Discord server', {
      pagePath: 'staff',
      withThumbnail: true,
    });

    const row = buildWebLinkRow([{ label: 'Buka Halaman GOD', pagePath: 'staff' }]);
    await interaction.editReply({ embeds: [embed], ...(row ? { components: [row] } : {}) });
    return;
  }

  // ---------------- /xp-manage grant (GOD Only) ----------------
  if (commandName === 'xp-manage') {
    if (!isGodMember(interaction.member, cfg.roles)) {
      await interaction.reply({ content: 'Hanya Dewan GOD yang dapat menambah atau mengurangi XP member.', ephemeral: true });
      return;
    }
    await interaction.deferReply();

    const targetUser = interaction.options.getUser('member', true);
    const amount = interaction.options.getInteger('amount', true);
    const division = interaction.options.getString('division') || 'both';
    const member = await interaction.guild.members.fetch(targetUser.id).catch(() => null);
    const ref = db.collection('leaderboard').doc(targetUser.id);

    let nextXp = 0;
    let nextLevel = 1;

    await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const cur = snap.exists ? snap.data() : {};
      const curChat = cur.chatXp ?? Math.round((cur.xp || 0) * 0.56);
      const curVoice = cur.voiceXp ?? Math.max(0, (cur.xp || 0) - curChat);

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
          streakDays: cur.streakDays || 1,
          updatedAt: new Date().toISOString(),
          _serverSyncedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
    });

    await publishBotLog(
      interaction.client,
      'XP Adjusted (/xp-manage grant)',
      `<@${interaction.user.id}> menerapkan \`${amount} XP\` (${division}) kepada <@${targetUser.id}>.`
    );

    await interaction.editReply(
      `${amount >= 0 ? 'Menambahkan' : 'Mengurangi'} \`${amount} XP\` (${division}) untuk **${targetUser.username}** → Total: \`${nextXp.toLocaleString()} XP\` (LV.${nextLevel}).`
    );
    return;
  }

  // ---------------- /server-sync (High GOD) ----------------
  if (commandName === 'server-sync') {
    if (!isHighGodMember(interaction.member, cfg.roles)) {
      await interaction.reply({ content: 'Hanya Primodial atau Titan GOD yang dapat menjalankan sinkronisasi penuh.', ephemeral: true });
      return;
    }
    await interaction.deferReply({ ephemeral: true });

    const { syncedMembers, syncedGods, channelsCount } = await syncGuildProfiles(interaction.client, interaction.guild);
    await publishStatusHeartbeat(interaction.client);
    await interaction.editReply(
      `Sinkronisasi selesai: **${syncedMembers}** profil user, **${syncedGods}** anggota Dewan GOD, dan **${channelsCount}** text channel tersimpan ke Firebase.`
    );
    return;
  }

  // ---------------- /title (Create, Grant, Equip, List) ----------------
  if (commandName === 'title') {
    const sub = interaction.options.getSubcommand();
    if (sub === 'create') {
      if (!isGodMember(interaction.member, cfg.roles)) {
        await interaction.reply({ content: 'Hanya GOD Order yang dapat membuat Title baru.', ephemeral: true });
        return;
      }
      await interaction.deferReply();
      const name = interaction.options.getString('name', true);
      const description = interaction.options.getString('description', true);
      const rarity = interaction.options.getString('rarity') || 'Celestial';
      const id = `ttl-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now().toString(36).slice(-4)}`;
      const titleDoc = {
        id,
        name,
        description,
        rarity,
        iconKey: 'Award',
        createdBy: interaction.member.displayName || interaction.user.username,
        createdAt: new Date().toISOString(),
        _serverSyncedAt: FieldValue.serverTimestamp(),
      };
      await db.collection('titles').doc(id).set(titleDoc);
      await publishBotLog(interaction.client, 'Title Created (/title create)', `<@${interaction.user.id}> membuat Title **${name}** (${rarity}).`);
      await interaction.editReply(`Title **${name}** (${rarity}) berhasil dibuat dan tersimpan ke Firebase!`);
      return;
    }

    if (sub === 'grant') {
      if (!isGodMember(interaction.member, cfg.roles)) {
        await interaction.reply({ content: 'Hanya GOD Order yang dapat menganugerahkan Title.', ephemeral: true });
        return;
      }
      await interaction.deferReply();
      const targetUser = interaction.options.getUser('member', true);
      const queryStr = interaction.options.getString('title_name', true).trim().toLowerCase();
      const allTitlesSnap = await db.collection('titles').get();
      const matchDoc = allTitlesSnap.docs.find((d) => {
        const data = d.data();
        return d.id.toLowerCase() === queryStr || String(data.name || '').toLowerCase() === queryStr;
      });
      if (!matchDoc) {
        await interaction.editReply(`Title \`${queryStr}\` tidak ditemukan. Gunakan \`/title list\` atau buat di Admin Dashboard.`);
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
      await interaction.editReply(`Title **${titleObj.name}** telah dianugerahkan kepada **${targetUser.username}** dan langsung terpasang di Profile!`);
      return;
    }

    if (sub === 'equip') {
      await interaction.deferReply({ ephemeral: true });
      const queryStr = interaction.options.getString('title_name', true).trim().toLowerCase();
      const allTitlesSnap = await db.collection('titles').get();
      const matchDoc = allTitlesSnap.docs.find((d) => {
        const data = d.data();
        return d.id.toLowerCase() === queryStr || String(data.name || '').toLowerCase() === queryStr;
      });
      if (!matchDoc) {
        await interaction.editReply(`Title \`${queryStr}\` tidak ditemukan.`);
        return;
      }
      const lbRef = db.collection('leaderboard').doc(interaction.user.id);
      const lbSnap = await lbRef.get();
      const unlocked = lbSnap.exists && Array.isArray(lbSnap.data().unlockedTitles) ? lbSnap.data().unlockedTitles : [];
      if (!unlocked.includes(matchDoc.id)) {
        await interaction.editReply(`Anda belum memiliki Title **${matchDoc.data().name}**.`);
        return;
      }
      await lbRef.set({ equippedTitleId: matchDoc.id, _serverSyncedAt: FieldValue.serverTimestamp() }, { merge: true });
      await interaction.editReply(`Title aktif Profile Anda sekarang: **${matchDoc.data().name}** (${matchDoc.data().rarity}).`);
      return;
    }

    if (sub === 'list') {
      await interaction.deferReply({ ephemeral: true });
      const [allTitlesSnap, lbSnap] = await Promise.all([
        db.collection('titles').get(),
        db.collection('leaderboard').doc(interaction.user.id).get(),
      ]);
      const owned = lbSnap.exists && Array.isArray(lbSnap.data().unlockedTitles) ? lbSnap.data().unlockedTitles : [];
      const equipped = lbSnap.exists ? lbSnap.data().equippedTitleId : '';
      const lines = allTitlesSnap.docs.map((d) => {
        const t = d.data();
        const tag = d.id === equipped ? '[TERPASANG]' : owned.includes(d.id) ? '[DIMILIKI]' : '[TERKUNCI]';
        return `• **${t.name}** (${t.rarity}) ${tag} — *${t.description}*`;
      });
      await interaction.editReply({
        content: lines.length ? `**Katalog Title Amphoreus:**\n${lines.join('\n')}` : 'Belum ada Title di Firestore.',
      });
      return;
    }
  }

  // ---------------- /guild (Register, Info, Request Rank, Promote, Status) ----------------
  if (commandName === 'guild') {
    const sub = interaction.options.getSubcommand();

    if (sub === 'info') {
      const embed = new EmbedBuilder()
        .setColor(0x48c78e)
        .setTitle('Panduan Adventurer Guild Amphoreus')
        .addFields(
          {
            name: '5 Pilihan Ras',
            value: [
              '**Human**: +15 Starter Coins & +6% EXP semua Quest',
              '**Elf**: +10% Chat Quest EXP & +6% Reputasi Quest',
              '**Dwaft**: +15 Starter Coins & +8% Coins semua Quest',
              '**Demon**: +10% Special/Dark Coins & +6% Voice Quest EXP',
              '**Angel**: +10% Bonus Reputasi & +6% Sanctum/Weekly EXP',
            ].join('\n'),
          },
          {
            name: '5 Pilihan Class',
            value: [
              '**Swordman**: +10% EXP Voice Quest',
              '**Archery**: +8% EXP Daily Quest',
              '**Mage**: +10% EXP Chat Quest',
              '**Alchemist**: +8% Bonus Reputasi & +5% Coins',
              '**Blacksmith**: +10% Coins semua Quest',
            ].join('\n'),
          },
          {
            name: 'Jenjang Rank & Perintah',
            value: 'Rank awal **F (New Human)** → **E → D → C → B → A → S → SS → SSS** (divergifikasi GOD lewat `/guild request-rank`). Klaim bonus harian via `/daily` & cek progres via `/quest status`.',
          }
        );
      applyEmbedSiteMeta(embed, null, { pagePath: 'guild' });
      await interaction.reply({ embeds: [embed], ephemeral: true });
      return;
    }

    if (sub === 'register') {
      if (interaction.user.bot) {
        await interaction.reply({ content: 'Akun Bot tidak diizinkan mendaftar Adventurer Guild.', ephemeral: true });
        return;
      }
      await interaction.deferReply();
      const guildRace = interaction.options.getString('race', true);
      const guildClass = interaction.options.getString('class', true);
      const motto = interaction.options.getString('motto') || `${guildRace} ${guildClass} of Amphoreus.`;
      const existingSnap = await db.collection('adventurers').doc(interaction.user.id).get();
      if (existingSnap.exists && existingSnap.data()?.guildRace && existingSnap.data()?.guildClass) {
        const existing = existingSnap.data();
        markUserGuildRegistered({ id: interaction.user.id, discordId: interaction.user.id, ...existing });
        await interaction.editReply(
          `Pemilihan **Ras & Class** hanya dapat dilakukan satu kali saat pendaftaran awal.\nIdentitas Adventurer Anda sudah terkunci sebagai **${existing.guildRace} · ${existing.guildClass}** (Rank **${existing.guildRank || 'F'}**).`
        );
        return;
      }
      const dayKey = getDayKey();
      const weekKey = getIsoWeekKey();
      const avatar = getMemberAvatarUrl(interaction.member, interaction.user);
      const advDoc = {
        id: interaction.user.id,
        discordId: interaction.user.id,
        username: interaction.user.username,
        displayName: interaction.member?.displayName || interaction.user.globalName || interaction.user.username,
        avatar,
        isBot: false,
        guildRace,
        guildClass,
        guildRank: 'F',
        rankVerifiedBy: 'Initial Human Registry',
        rankVerifiedAt: new Date().toISOString(),
        rankRequest: null,
        questsCompleted: 0,
        specialtyNote: motto,
        registeredAt: new Date().toISOString(),
        dailyProgress: { dateKey: dayKey, chatCount: 0, voiceMinutes: 0, commandsCount: 1, claimedIds: [] },
        weeklyProgress: { weekKey, chatCount: 0, voiceMinutes: 0, commandsCount: 1, claimedIds: [] },
        oneTimeClaimedIds: [],
        _serverSyncedAt: FieldValue.serverTimestamp(),
      };
      await db.collection('adventurers').doc(interaction.user.id).set(advDoc, { merge: true });
      markUserGuildRegistered(advDoc);
      const godIdentity = interaction.member
        ? resolveMemberGodIdentity(interaction.member, cfg.roles)
        : null;
      const roleIds = interaction.member?.roles?.cache
        ? interaction.member.roles.cache.filter((r) => r.name !== '@everyone').map((r) => r.id)
        : [];
      const starterCoins = ['Human', 'Dwaft'].includes(guildRace) ? 265 : 250;
      const lbRef = db.collection('leaderboard').doc(interaction.user.id);
      await db.runTransaction(async (tx) => {
        const snap = await tx.get(lbRef);
        const cur = snap.exists ? snap.data() : {};
        const prevUnlocked = Array.isArray(cur.unlockedTitles) ? cur.unlockedTitles : [];
        const nextUnlocked = prevUnlocked.includes('ttl-guild-initiate') ? prevUnlocked : [...prevUnlocked, 'ttl-guild-initiate'];
        tx.set(
          lbRef,
          {
            discordId: interaction.user.id,
            username: interaction.user.username,
            displayName: advDoc.displayName,
            avatar,
            tier: godIdentity?.tier || cur.tier || 'Mortal',
            hasGodRole: godIdentity ? godIdentity.hasGodRole : Boolean(cur.hasGodRole),
            discordRoleIds: roleIds.length ? roleIds : cur.discordRoleIds || [],
            guildRace,
            guildClass,
            guildRank: cur.guildRank || 'F',
            coins: (cur.coins ?? 0) + starterCoins,
            reputation: Math.min(1000, (cur.reputation ?? 0) + 25),
            unlockedTitles: nextUnlocked,
            equippedTitleId: cur.equippedTitleId || 'ttl-guild-initiate',
            updatedAt: new Date().toISOString(),
            _serverSyncedAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
      });
      if (interaction.member) {
        await syncSingleMemberProfile(interaction.member).catch(() => {});
      }
      await interaction.editReply(
        `Selamat datang di **Amphoreus Adventurer Guild**, <@${interaction.user.id}>!\nRas: **${guildRace}** · Class: **${guildClass}** · Rank Awal: **Rank F (New Human)** | Reward: **+${starterCoins} Coins**, **+25 Reputasi**, & Title **Guild Pioneer**.\nKunjungi ${siteUrl}/#/guild untuk klaim Daily & Weekly Quest, atau ketik \`/help\`.`
      );
      return;
    }

    if (sub === 'request-rank') {
      await interaction.deferReply({ ephemeral: true });
      const advRef = db.collection('adventurers').doc(interaction.user.id);
      const [advSnap, lbSnap] = await Promise.all([
        advRef.get(),
        db.collection('leaderboard').doc(interaction.user.id).get(),
      ]);
      if (!advSnap.exists) {
        await interaction.editReply('Anda belum terdaftar di Adventurer Guild. Jalankan `/guild register` terlebih dahulu.');
        return;
      }
      const adv = advSnap.data();
      const ladder = ['F', 'E', 'D', 'C', 'B', 'A', 'S', 'SS', 'SSS'];
      const curRank = String(adv.guildRank || 'F').toUpperCase();
      const idx = ladder.indexOf(curRank);
      if (idx === ladder.length - 1) {
        await interaction.editReply('Anda sudah mencapai Rank tertinggi (**Rank SSS**).');
        return;
      }
      const targetRank = ladder[Math.max(1, idx + 1)];
      const lb = lbSnap.exists ? lbSnap.data() : {};
      const rankRequest = {
        targetRank,
        status: 'pending',
        requestedAt: new Date().toISOString(),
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
      await interaction.editReply(
        `Pengajuan promosi **Rank ${curRank} -> Rank ${targetRank}** telah dikirim ke Dewan GOD untuk verifikasi aktivitas!`
      );
      return;
    }

    if (sub === 'promote') {
      if (!isGodMember(interaction.member, cfg.roles)) {
        await interaction.reply({ content: 'Hanya GOD Order yang dapat memverifikasi dan mempromosikan Rank Human.', ephemeral: true });
        return;
      }
      await interaction.deferReply();
      const targetUser = interaction.options.getUser('member', true);
      const targetRank = interaction.options.getString('rank', true);
      const note = interaction.options.getString('note') || 'Diverifikasi berdasarkan aktivitas oleh Dewan GOD.';
      const advRef = db.collection('adventurers').doc(targetUser.id);
      const advSnap = await advRef.get();
      if (!advSnap.exists) {
        await interaction.editReply(`<@${targetUser.id}> belum terdaftar di Adventurer Guild (\`/guild register\`).`);
        return;
      }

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
      await publishBotLog(
        interaction.client,
        'Guild Rank Verified (/guild promote)',
        `<@${interaction.user.id}> memverifikasi promosi <@${targetUser.id}> ke **Rank ${targetRank}**.\nCatatan: *${note}*`
      );
      await interaction.editReply(
        `<@${targetUser.id}> resmi diverifikasi oleh **${verifierName}** naik menjadi **Rank ${targetRank}** (+15 Reputasi)!`
      );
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

      const embed = new EmbedBuilder()
        .setColor(rep <= -200 ? 0x992b3b : 0x48c78e)
        .setTitle(`Adventurer Card | ${lb.displayName || targetUser.username}`)
        .addFields(
          { name: 'Ras & Class', value: adv ? `${adv.guildRace || 'Human'} · ${adv.guildClass}` : 'Belum Terdaftar (/guild register)', inline: true },
          { name: 'Verified Rank', value: adv ? `Rank ${adv.guildRank || 'F'}` : '-', inline: true },
          { name: 'Coins', value: `${(lb.coins ?? 250).toLocaleString()} Coins`, inline: true },
          { name: 'Reputation', value: getBotReputationLabel(rep), inline: true },
          { name: 'Quests Selesai', value: String(adv?.questsCompleted || 0), inline: true },
          { name: 'Akses Jalur', value: accessLine, inline: true }
        );

      applyEmbedSiteMeta(embed, null, { pagePath: 'guild' });
      await interaction.editReply({ embeds: [embed] });
      return;
    }
  }

  // ---------------- /reputation (View, Commend, Judge) ----------------
  if (commandName === 'reputation') {
    const sub = interaction.options.getSubcommand();
    if (sub === 'view') {
      const targetUser = interaction.options.getUser('member') || interaction.user;
      await interaction.deferReply({ ephemeral: true });
      const [lbSnap, viewerSnap] = await Promise.all([
        db.collection('leaderboard').doc(targetUser.id).get(),
        db.collection('leaderboard').doc(interaction.user.id).get(),
      ]);
      const rep = lbSnap.exists ? lbSnap.data().reputation ?? 0 : 0;
      const viewerRep = viewerSnap.exists ? viewerSnap.data().reputation ?? 0 : 0;
      const viewerIsBad = viewerRep <= -50;

      const accessMsg = viewerIsBad
        ? `• Jalur Obsidian Dark Veil: ${rep <= -50 ? 'Terbuka (Shadow & Black Market)' : 'Target tidak di jalur gelap'}`
        : `• Jalur Sanctum: ${rep >= 50 ? 'Terbuka (Stipend / Celestial)' : rep <= -50 ? 'Terhalang Status Judgement Dewan' : 'Terkunci (Butuh +50 Rep)'}`;

      await interaction.editReply({
        content: `Reputasi **${targetUser.username}**: **${getBotReputationLabel(rep)}**.\n${accessMsg}`,
      });
      return;
    }

    if (!isGodMember(interaction.member, cfg.roles)) {
      await interaction.reply({ content: 'Hanya GOD Order yang dapat mengubah Reputasi atau menjatuhkan Judgement.', ephemeral: true });
      return;
    }

    await interaction.deferReply();
    const targetUser = interaction.options.getUser('member', true);
    const mag = Math.max(1, Math.min(500, interaction.options.getInteger('amount', true)));
    const reason = interaction.options.getString('reason', true);
    const isJudge = sub === 'judge';
    const delta = isJudge ? -mag : mag;

    const targetMember = interaction.guild ? await interaction.guild.members.fetch(targetUser.id).catch(() => null) : null;
    const lbRef = db.collection('leaderboard').doc(targetUser.id);
    let nextRep = 0;

    await db.runTransaction(async (tx) => {
      const snap = await tx.get(lbRef);
      const cur = snap.exists ? snap.data() : {};
      nextRep = Math.max(-1000, Math.min(1000, (cur.reputation ?? 0) + delta));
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

    await interaction.editReply(
      `${isJudge ? 'Judgement dijatuhkan' : 'Penghargaan diberikan'} pada **${targetUser.username}** (${delta >= 0 ? `+${delta}` : delta} Rep → **${getBotReputationLabel(nextRep)}**).`
    );
  }
}
