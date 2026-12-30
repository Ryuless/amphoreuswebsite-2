export const WIKI_CHAPTERS = [
  {
    id: 'server',
    numeral: '01',
    title: 'Server Discord Amphoreus',
    kicker: 'Arsitektur Realm & Hirarki',
    summary:
      'Ekosistem komunitas Amphoreus Universe yang menyatukan aktivitas Discord secara langsung dengan portal website.',
    iconKey: 'Crown',
    accent: 'var(--accent-bronze)',
  },
  {
    id: 'guild',
    numeral: '02',
    title: 'Adventurer Guild & Progres',
    kicker: 'Ras, Class, Rank F - SSS & Title',
    summary:
      'Sistem pendaftaran wajib human, bonus permanen 5 Ras & 5 Class, tangga promosi Rank F hingga SSS berbasis aktivitas, Quest, Coins, dan Title.',
    iconKey: 'Compass',
    accent: 'var(--accent-terracotta)',
  },
  {
    id: 'reputation',
    numeral: '03',
    title: 'Reputasi: Sanctum & Dark Veil',
    kicker: '7 Tier Reputasi & Akses Eksklusif',
    summary:
      'Mekanisme reputasi positif dan negatif (-1000 s.d. +1000) dengan pemisahan fitur eksklusif antara jalur suci Sanctum dan pasar gelap Obsidian.',
    iconKey: 'Scale',
    accent: 'var(--accent-laurel)',
  },
  {
    id: 'website',
    numeral: '04',
    title: 'Fungsi & Halaman Website',
    kicker: 'Panduan Lengkap Fitur Portal',
    summary:
      'Penjelasan menyeluruh fungsi setiap halaman portal, pencarian global, Friendlist, Live Chat DM, profil, pengaturan tema, hingga Admin Dashboard GOD.',
    iconKey: 'Globe',
    accent: 'var(--accent-cobalt)',
  },
  {
    id: 'bot',
    numeral: '05',
    title: 'Fungsi & Sistem Discord Bot',
    kicker: 'Amphoreus Oracle Engine',
    summary:
      'Cara kerja bot mencatat Chat & Voice XP, filter Channel/Category ID, Welcome/Goodbye deteksi bot, Boost Highlight, DM alert, dan Outbox Bridge.',
    iconKey: 'Cpu',
    accent: 'var(--accent-laurel)',
  },
  {
    id: 'commands',
    numeral: '06',
    title: 'Daftar Command Bot',
    kicker: '24 Slash Commands Resmi Discord',
    summary:
      'Referensi lengkap seluruh slash command beserta subcommand, parameter, contoh penggunaan, dan level role yang berhak menjalankannya.',
    iconKey: 'Terminal',
    accent: 'var(--accent-terracotta)',
  },
];

export const WIKI_SERVER_PILLARS = [
  {
    id: 'realtime-bridge',
    title: 'Sinkronisasi Dua Arah Discord <-> Website',
    tag: 'Sinkronisasi Live',
    description:
      'Seluruh data Leaderboard (Chat XP, Voice XP, Level), Roster Dewan GOD, Foto Profil Discord, Event, Agenda, Annocement, Galery, Quest, dan Pengaturan Bot tersimpan terpusat di server komunitas sehingga perubahan di Discord atau Admin Dashboard langsung tercermin secara realtime.',
  },
  {
    id: 'human-bot-split',
    title: 'Pemisahan Akurat Data Human & Bot',
    tag: 'Presence & Audit',
    description:
      'Metrik server menghitung Total Humans, Total Bots, dan Online Now secara terpisah. Akun bot tidak pernah dihitung ke dalam daftar User Online Now, Leaderboard XP, maupun pendaftaran Adventurer Guild.',
  },
  {
    id: 'activity-scope',
    title: 'Deteksi Channel & Category Terfilter',
    tag: 'Activity Filter',
    description:
      'Dewan High GOD dapat menentukan Channel ID maupun Category ID tertentu lewat Admin Dashboard -> Setting Bot. Jika memilih Category ID, seluruh channel teks, thread, maupun room voice/TempVoice di dalam kategori tersebut otomatis terdeteksi aktivitasnya.',
  },
  {
    id: 'presence-sync',
    title: 'Status Kehadiran & Profil Otomatis',
    tag: 'Live Identity',
    description:
      'Avatar server Discord, display name, role hirarki GOD, dan status (Online, Idle, DND, Invisible) disinkronkan secara otomatis. Setiap user juga dapat menyetel status manual maupun privasi profil melalui menu Settings di website.',
  },
];

export const WIKI_WEBSITE_MODULES = [
  {
    id: 'home',
    pageId: 'home',
    name: 'Home (Portal Utama)',
    access: 'Terbuka untuk Semua Pengunjung',
    iconKey: 'Home',
    summary:
      'Halaman utama portal Amphoreus Universe yang menampilkan countdown Event terdekat, pengumuman terbaru, papan peringkat ringkas, serta gerbang login Discord & pendaftaran Adventurer Guild.',
    highlights: [
      'Menampilkan jumlah Member Sedang Online, Total Member, Bot Aktif, serta peserta Voice tanpa menghitung akun bot.',
      'Jika akun belum terdaftar di Adventurer Guild, halaman lain terkunci dan hanya Home yang bisa diakses sampai pemilihan Ras & Class selesai.',
    ],
  },
  {
    id: 'guild',
    pageId: 'guild',
    name: 'Adventurer Guild Hub',
    access: 'Akses lewat Profile Dropdown (Wajib Terdaftar)',
    iconKey: 'Compass',
    summary:
      'Pusat progres petualangan member Amphoreus untuk melihat kartu identitas Ras & Class, tangga syarat promosi Rank F - SSS, papan Daily/Weekly/Sanctum/Dark Quest, serta klaim Coins & Reputasi.',
    highlights: [
      'Tampilan fitur otomatis mengikuti jalur reputasi member: reputasi positif melihat Sanctum Stipend (cooldown 24 jam) & Sanctum Quests, sedangkan reputasi negatif melihat Black Market, Dark Contracts & ritual Atonement.',
      'Fitur belanja Coins dan pengiriman Coins antar member kini memiliki halaman khusus masing-masing di Treasury Shop dan Transfer Coins.',
      'Bot Discord otomatis memberi tahu user saat Daily/Weekly Quest selesai tanpa auto-claim (default Manual); user bisa menyalakan Auto-Claim di Website Settings, Quest Board, atau /quest auto-claim agar hadiah & hitungan Quests Selesai langsung masuk ke syarat naik Rank.',
      'Pengajuan verifikasi promosi Rank ke Dewan GOD bisa dilakukan langsung begitu target Chat, Voice, Quest, dan EXP terpenuhi.',
    ],
  },
  {
    id: 'shop',
    pageId: 'shop',
    name: 'Treasury Shop',
    access: 'Terdaftar Guild',
    iconKey: 'Store',
    summary:
      'Halaman khusus penukaran Amphoreus Coins yang terstruktur 5 item per list: EXP Scrolls & Tomes, Specialized Scrolls (Chat/Voice/Streak/Kontrak), Discord XP Blessings (+10% hingga +35%), Civic Reputasi, Studio Pratinjau Interaktif + 25 kosmetik beranimasi (Border Profil, Banner Profil kursor-interaktif, Banner Leaderboard & Efek Nama), serta Title berbayar Coins.',
    highlights: [
      'Biaya per XP meningkat pada paket besar serta dibekali cooldown ketat agar progresi tetap adil dan tidak pay-to-win.',
      'Terhubung penuh dengan slash command /shop catalog, /shop buy (autocomplete), dan /shop buy-title di Discord.',
    ],
  },
  {
    id: 'transfer',
    pageId: 'transfer',
    name: 'Transfer Coins',
    access: 'Terdaftar Guild',
    iconKey: 'Send',
    summary:
      'Halaman khusus pengiriman Coins antar member Amphoreus lengkap dengan preset nominal cepat, pratinjau saldo penerima, direktori pencarian member, serta log riwayat transfer live.',
    highlights: [
      'Minimal pengiriman 10 Coins per transaksi dengan catatan pesan opsional.',
      'Terhubung dua arah dengan slash command /transfer di Discord dan tersimpan langsung ke server.',
    ],
  },
  {
    id: 'leaderboard',
    pageId: 'leaderboard',
    name: 'Leaderboard Realtime (4 Divisi)',
    access: 'Terdaftar Guild',
    iconKey: 'Trophy',
    summary:
      'Papan klasemen langsung dari aktivitas Discord yang dibagi menjadi 4 mode: Chat, Voice, Chat & Voice (Total), serta Level, lengkap dengan paginasi tiap 10 user.',
    highlights: [
      'Menampilkan posisi peringkat, Level & progress level berikutnya, XP bar, durasi Voice, jumlah pesan Chat, Title aktif, serta aura Sanctified/Dark Veil.',
      'Klik baris user mana saja untuk membuka halaman Profile lengkapnya dan menambah teman atau memulai chat.',
    ],
  },
  {
    id: 'games-connection',
    pageId: 'games-connection',
    name: 'Games Connection & Squad Finder',
    access: 'Terdaftar Guild',
    iconKey: 'Gamepad2',
    summary:
      'Direktori identitas game lintas genre dengan form dinamis sesuai data resmi tiap game: RPG & Co-op, Competitive, hingga Minecraft.',
    highlights: [
      'Game RPG (Honkai: Star Rail, Genshin Impact, Wuthering Waves, Zenless Zone Zero, Arknights: Endfield, Silver Palace) mencatat UID, Server Region resmi game tersebut, Highlighted Char, Co-op Notes, serta status LFP/LFG/Solo Play.',
      'Game Competitive (Mobile Legends, Valorant, Honor of Kings, League of Legends, CS2, Apex, Dota 2, PUBG Mobile, Overwatch 2, dll.) mencatat ID, In-Game Username, Server Region, High Rank resmi, Mode Game, gaya bermain Competitive/Fun, dan Party Notes.',
      'Minecraft mencatat Username / Gamertag#ID, Edition (Java/Bedrock/Crossplay), Server IP / Realm, Versi & Mode World, serta Co-op Notes.',
    ],
  },
  {
    id: 'staff',
    pageId: 'staff',
    name: 'Dewan GOD',
    access: 'Terdaftar Guild',
    iconKey: 'Crown',
    summary:
      'Menampilkan jajaran Dewan GOD aktif langsung dari role Discord Amphoreus Universe: Primodial, Titan, Olimpus, dan Demigod.',
    highlights: [
      'Tidak memakai data dummy: penambahan atau pencabutan role GOD di Discord otomatis memperbarui roster website.',
      'Menampilkan spesialisasi domain, gelar resmi, dan status aktivitas setiap pengurus.',
    ],
  },
  {
    id: 'galery',
    pageId: 'galery',
    name: 'Galery Komunitas',
    access: 'Terdaftar Guild',
    iconKey: 'Image',
    summary:
      'Pameran visual karya komunitas dengan kategori Fanart, In-Game, Lore, dan Community lengkap dengan tombol apresiasi Like realtime.',
    highlights: [
      'Karya dapat ditambahkan oleh anggota melalui slash command /gallery create di Discord maupun Admin Dashboard.',
    ],
  },
  {
    id: 'event',
    pageId: 'event',
    name: 'Event & RSVP Interaktif',
    access: 'Terdaftar Guild',
    iconKey: 'Calendar',
    summary:
      'Daftar acara besar dan turnamen komunitas lengkap dengan countdown live, kuota slot peserta, dan sinkronisasi tombol Join/Leave RSVP dua arah antara website dan Discord.',
    highlights: [
      'Setiap event yang dibuat lewat Admin Dashboard atau /event create dapat otomatis diposting sebagai embed ber-tombol RSVP di Discord.',
    ],
  },
  {
    id: 'agenda',
    pageId: 'agenda',
    name: 'Agenda Mingguan',
    access: 'Terdaftar Guild',
    iconKey: 'Clock',
    summary:
      'Jadwal kegiatan rutin komunitas per hari & jam (seperti Voice & XP, Lore & Talk, Games Co-op, dan Council Session) beserta channel pelaksanaannya.',
    highlights: [
      'Dikelola lewat Admin Dashboard -> Agenda atau /agenda create di Discord.',
    ],
  },
  {
    id: 'annocement',
    pageId: 'annocement',
    name: 'Annocement',
    access: 'Terdaftar Guild',
    iconKey: 'Megaphone',
    summary:
      'Arsip resmi dekrit dan pengumuman Dewan GOD dengan kategori Decree, Community, Event, dan System serta dukungan sematan prioritas (Pinned).',
    highlights: [
      'Mendukung auto-post pengumuman ke channel Discord lengkap dengan mention role opsional via /announce create.',
    ],
  },
  {
    id: 'social-chat',
    actionKey: 'chat',
    name: 'Pencarian Member, Pertemanan & Live Chat',
    access: 'Terdaftar Guild',
    iconKey: 'MessageCircle',
    summary:
      'Sistem sosial langsung di portal: pencarian member (Ctrl+K), pertemanan (kirim, terima, tolak, favorit, blokir), dan obrolan Live Chat DM realtime.',
    highlights: [
      'Urutan pesan Live Chat mengacu pada waktu server agar balasan selalu rapi meskipun jam perangkat berbeda.',
      'Notifikasi unread otomatis hilang begitu chat dibuka, disertai centang 1 (tidak terkirim), centang 2 abu-abu (terkirim), dan centang 2 biru (sudah dibaca).',
      'Bot Discord dapat mengirim notifikasi DM ke penerima ketika mendapat pesan baru di Live Chat website.',
    ],
  },
  {
    id: 'profile-settings',
    actionKey: 'settings',
    name: 'Profile Menu, Profile Page & Website Settings',
    access: 'Akun Discord Login',
    iconKey: 'Settings',
    summary:
      'Dropdown profil di pojok kanan atas menampilkan posisi 4 leaderboard, total chat, total voice, XP, Coins, Reputasi, serta pintasan menuju Profile Page, Guild, Friendlist, Linked Games, Wiki, dan Admin.',
    highlights: [
      'Website Settings mengatur Tema (Dark, Light, atau Mengikuti Device), Animasi (Default / Reduced Motion), Status User (Auto Discord, Online, Idle, DND, Invisible), serta kontrol privasi penuh (Private Profile, Auto Reject Friends, DM Permission, Read Receipts).',
      'Dilengkapi pula loading scene adaptif yang membaca kecepatan jaringan client secara realtime.',
    ],
  },
  {
    id: 'admin',
    pageId: 'admin',
    name: 'Admin Dashboard (GOD Control Console)',
    access: 'Khusus Role GOD (Primodial, Titan, Olimpus, Demigod)',
    iconKey: 'Shield',
    summary:
      'Konsol manajemen terpusat untuk memantau status koneksi bot, statistik komunitas & database server, mengelola konten, Title Atelier, Verifikasi Rank, Reputasi, serta seluruh konfigurasi bot Discord.',
    highlights: [
      'Modul tersedia: Ringkasan & Telemetri, Statistik Realtime, Monitor Database, Error & Bug, Setting Bot, Title Atelier, Guild & Reputasi, Annocement, Event, Agenda, Galery, GOD Roster, dan Leaderboard XP.',
      'Memiliki sakelar Auto-post Discord untuk memilih publikasi ke website saja atau otomatis diposting ke channel Discord.',
    ],
  },
];

export const WIKI_BOT_SYSTEMS = [
  {
    id: 'xp-engine',
    title: 'XP Engine & Aturan Anti-Spam',
    badge: 'xpEngine.js',
    points: [
      'Chat XP dihitung acak dalam rentang Chat XP Min - Max (default 15 - 25 XP) dengan cooldown antar pesan (default 45 detik) dan pengali XP Multiplier (1x s.d. 3x).',
      'Eksekusi slash command, pesan prefix command (/, ., !, ?), bot, serta @mention ke bot TIDAK dihitung ke statistik chat XP maupun jumlah chat.',
      'Voice XP (default 12 XP/menit) dicatat oleh tick berkala setiap 30 detik serta dihitung saat keluar/pindah voice room (mendukung sesi singkat >= 20 detik pertama dan TempVoice di dalam kategori terdaftar).',
    ],
  },
  {
    id: 'channel-scope',
    title: 'Filter Channel ID & Category ID',
    badge: 'botConfigStore.js',
    points: [
      'Jika Filter Deteksi Chat & Voice aktif, bot memeriksa ID channel beserta parent/grandparent Category ID dari channel atau thread tempat aktivitas berlangsung.',
      'Setiap target dapat disetel cakupannya ke Chat & Voice, Hanya Chat, atau Hanya Voice langsung melalui Setting Bot di Admin Dashboard.',
    ],
  },
  {
    id: 'welcome-goodbye-boost',
    title: 'Otomatisasi Welcome, Goodbye, Boost & Level/Tier',
    badge: 'websiteBridge.js & progressionNotifier.js',
    points: [
      'Welcome Chat, Bot Sapaan (member baru di channel obrolan terpisah), dan Goodbye Chat mendukung pemilihan deteksi bot: Deteksi & Tandai (Akun Bot vs Member Manusia), Abaikan Bot, atau Kirim Semua.',
      'Auto-Role member baru secara otomatis melewati akun bot agar bot baru tidak mendapat role member manusia.',
      'Auto-Role Adventurer Rank (F - SSS): mapping Role Discord untuk masing-masing Rank F hingga SSS dapat diatur di Setting Bot; bot otomatis memberikan role baru dan melepas role rank lama setiap user mendaftar atau naik rank.',
      'Daftar Guild via Reaction Chat: admin dapat memilih channel pendaftaran dan mengirim pesan reaction dari Setting Bot; member tinggal menekan reaction untuk membuka pemilihan Ras & Class (atau daftar instan) lalu otomatis mendapat Rank F dan role Discord-nya.',
      'Server Boost Highlight otomatis mendeteksi booster baru, membedakan highlight khusus jika Staff GOD yang melakukan boost, serta memberikan Bonus XP otomatis.',
      'Notifikasi Naik Level & Naik Tier otomatis mengirim embed ke dua channel terpisah yang diatur di Setting Bot setiap kali member naik Level EXP, Guild Rank (F - SSS), GOD Hierarchy Tier, atau Reputation Tier.',
      'Semua template pesan (Welcome, Bot Sapaan, Goodbye, Boost, Level Up, Tier Up, dan Live Chat DM) mendukung 45+ variabel dinamis termasuk {channel}, {category}, pintasan channel ({welcomeChannel}, {greetingChannel}, {announcementsChannel}), tag langsung {#nama-channel} / {cat:Nama} / {@role}, statistik server, hingga {date} & {time}.',
    ],
  },
  {
    id: 'telemetry-outbox',
    title: 'Telemetri Live, Statistik 24H/7D & Outbox Bridge',
    badge: 'activityTracker.js',
    points: [
      'Mencatat log aktivitas terbaru (8 entri teratas), grafik chat & voice per jam (24H) dan mingguan (7D), serta jumlah room voice aktif.',
      'Mendengarkan antrean sistem secara langsung untuk menjalankan SYNC_GUILD, CONNECT/DISCONNECT_GUILD, TEST_WELCOME/GREETING/GOODBYE/BOOST, CHAT_MESSAGE_NOTIFY (DM alert Live Chat), serta auto-post Event/Agenda/Annocement/Galery ke Discord.',
    ],
  },
];

export const WIKI_BOT_COMMANDS = [
  {
    name: '/ping',
    role: 'citizen',
    category: 'Utilitas & Telemetri',
    syntax: '/ping',
    summary: 'Cek latensi WebSocket bot, kecepatan respon API Discord, uptime proses, status bridge, dan jumlah target filter aktif.',
    subcommands: [],
  },
  {
    name: '/help',
    role: 'citizen',
    category: 'Utilitas & Telemetri',
    syntax: '/help',
    summary: 'Menampilkan panduan ringkas seluruh command bot Amphoreus dan pengelompokan hak aksesnya langsung di Discord.',
    subcommands: [],
  },
  {
    name: '/bot-info',
    role: 'citizen',
    category: 'Utilitas & Telemetri',
    syntax: '/bot-info',
    summary: 'Menampilkan identitas bot Amphoreus Oracle, versi aktif, uptime, mode Gateway Intents (Full vs Standard), dan status sinkronisasi.',
    subcommands: [],
  },
  {
    name: '/server-info',
    role: 'citizen',
    category: 'Utilitas & Telemetri',
    syntax: '/server-info',
    summary: 'Menampilkan statistik realtime server: total Member, total Bot aktif, jumlah Sedang Online, serta peserta Voice aktif.',
    subcommands: [],
  },
  {
    name: '/website',
    role: 'citizen',
    category: 'Utilitas & Telemetri',
    syntax: '/website [page]',
    summary: 'Mengirimkan tombol tautan langsung menuju halaman tertentu di portal web Amphoreus (Home, Galery, Games Connection, Leaderboard, Guild, Treasury Shop, Transfer Coins, Staff, Event, Agenda, Annocement, Profile, Admin).',
    subcommands: [],
  },
  {
    name: '/avatar',
    role: 'citizen',
    category: 'Profil & Sosial',
    syntax: '/avatar [member] [type: server | global]',
    summary: 'Menampilkan dan mengunduh foto profil Discord beresolusi tinggi (avatar khusus server atau avatar global akun).',
    subcommands: [],
  },
  {
    name: '/profile',
    role: 'citizen',
    category: 'Profil & Sosial',
    syntax: '/profile [member]',
    summary: 'Menampilkan kartu profil lengkap member: avatar server, hierarki GOD, Title aktif, skor Reputasi, Coins, Rank Guild, dan posisi Leaderboard.',
    subcommands: [],
  },
  {
    name: '/stats',
    role: 'citizen',
    category: 'Profil & Sosial',
    syntax: '/stats [member]',
    summary: 'Cek ringkasan cepat Level, Total XP, Chat XP, Voice XP, dan progress bar level milik member.',
    subcommands: [],
  },
  {
    name: '/leaderboard',
    role: 'citizen',
    category: 'Profil & Sosial',
    syntax: '/leaderboard [division: both | level | chat | voice]',
    summary: 'Menampilkan 10 peringkat teratas klasemen realtime untuk divisi Gabungan (Total EXP), Divisi Level, Divisi Chat, atau Divisi Voice.',
    subcommands: [],
  },
  {
    name: '/daily',
    role: 'citizen',
    category: 'Guild & Progres',
    syntax: '/daily',
    summary: 'Mengklaim bonus harian Coins & Reputasi Adventurer Guild yang skalanya disesuaikan oleh kombinasi Ras & Class.',
    subcommands: [],
  },
  {
    name: '/quest',
    role: 'citizen',
    category: 'Guild & Progres',
    syntax: '/quest status | claim | auto-claim',
    summary: 'Memantau progres Daily & Weekly Quest, mengklaim hadiah quest yang selesai, serta mengatur mode Auto-Claim pribadi.',
    subcommands: [
      { cmd: '/quest status', role: 'citizen', desc: 'Lihat progres Daily/Weekly Quest aktif, mode klaim, dan syarat naik Rank secara realtime.' },
      { cmd: '/quest claim [quest_id]', role: 'citizen', desc: 'Klaim hadiah seluruh Daily/Weekly Quest yang sudah memenuhi target langsung di Discord.' },
      { cmd: '/quest auto-claim [enabled]', role: 'citizen', desc: 'Aktifkan/matikan klaim otomatis saat quest selesai (bila aktif, langsung dihitung oleh syarat naik Tier/Rank).' },
    ],
  },
  {
    name: '/shop',
    role: 'citizen',
    category: 'Guild & Progres',
    syntax: '/shop catalog | buy <item> | buy-title <title_name>',
    summary: 'Treasury Coin Exchange seimbang di Discord: 20 item utilitas, 25 kosmetik beranimasi (Border, Banner Profil, Banner Leaderboard, Efek Nama), dan Title Marketplace.',
    subcommands: [
      { cmd: '/shop catalog', role: 'citizen', desc: 'Lihat saldo Coins, status XP Boost, serta katalog lengkap Treasury.' },
      { cmd: '/shop buy <item>', role: 'citizen', desc: 'Cari dan beli item Treasury atau Avatar Frame via autocomplete.' },
      { cmd: '/shop buy-title <title_name>', role: 'citizen', desc: 'Beli Title kustom berbayar Coins yang dirilis Dewan GOD.' },
    ],
  },
  {
    name: '/transfer',
    role: 'citizen',
    category: 'Guild & Progres',
    syntax: '/transfer <member> <amount> [note]',
    summary: 'Mengirim atau menghadiahkan Coins (minimal 10 Coins) kepada member Discord lain secara realtime.',
    subcommands: [],
  },
  {
    name: '/guild',
    role: 'citizen',
    category: 'Guild & Progres',
    syntax: '/guild <subcommand>',
    summary: 'Gerbang utama Adventurer Guild di Discord untuk registrasi manusia, cek status kartu guild, info bonus Ras/Class, pengajuan naik Rank, dan verifikasi promosi oleh GOD.',
    subcommands: [
      { cmd: '/guild register <race> <class> [motto]', role: 'citizen', desc: 'Terbuka sebelum terdaftar! Daftar wajib Human & pilih Ras + Class sekali di awal untuk membuka semua command & halaman web.' },
      { cmd: '/guild status [member]', role: 'citizen', desc: 'Lihat kartu Adventurer Guild, Rank F - SSS, Coins, & akses Sanctum/Dark Veil.' },
      { cmd: '/guild info', role: 'citizen', desc: 'Lihat ringkasan bonus seluruh 5 Ras, 5 Class, dan tangga syarat Rank F - SSS.' },
      { cmd: '/guild request-rank', role: 'citizen', desc: 'Ajukan permintaan verifikasi promosi Rank berikutnya ke Dewan GOD.' },
      { cmd: '/guild promote <member> <rank> [note]', role: 'god', desc: 'Khusus GOD: Verifikasi aktivitas & promosikan Rank Adventurer Human (F - SSS).' },
    ],
  },
  {
    name: '/title',
    role: 'citizen',
    category: 'Guild & Progres',
    syntax: '/title <subcommand>',
    summary: 'Sistem Title kehormatan di profil user: melihat katalog, memasang Title yang dimiliki, serta membuat dan menganugerahkan Title (khusus GOD).',
    subcommands: [
      { cmd: '/title list', role: 'citizen', desc: 'Lihat katalog Title resmi server dan daftar Title yang telah Anda buka.' },
      { cmd: '/title equip <title_name>', role: 'citizen', desc: 'Pasang salah satu Title milik Anda agar tampil di Profile & Website.' },
      { cmd: '/title create <name> <description> [rarity]', role: 'god', desc: 'Khusus GOD: Buat Title kustom baru ke katalog server.' },
      { cmd: '/title grant <member> <title_name>', role: 'god', desc: 'Khusus GOD: Anugerahkan Title tertentu ke seorang member.' },
    ],
  },
  {
    name: '/reputation',
    role: 'citizen',
    category: 'Reputasi & Hukum',
    syntax: '/reputation <subcommand>',
    summary: 'Melihat skor & akses spektrum Reputasi serta memberikan penghargaan (+Rep) atau Judgement (-Rep) oleh Dewan GOD.',
    subcommands: [
      { cmd: '/reputation view [member]', role: 'citizen', desc: 'Lihat skor reputasi, tier (Sanctified hingga Abyssal), dan hak fitur yang terbuka.' },
      { cmd: '/reputation commend <member> <amount> <reason>', role: 'god', desc: 'Khusus GOD: Berikan penghargaan penambahan poin reputasi (+).' },
      { cmd: '/reputation judge <member> <amount> <reason>', role: 'god', desc: 'Khusus GOD: Jatuhkan Judgement (-Reputasi) yang membuka akses Dark Veil.' },
    ],
  },
  {
    name: '/games',
    role: 'citizen',
    category: 'Komunitas & Konten',
    syntax: '/games <subcommand>',
    summary: 'Menghubungkan UID game Anda (LFP/LFG/Solo/Competitive/Fun) ke halaman Games Connection atau mencari squad mabar.',
    subcommands: [
      { cmd: '/games link <game> <uid> <region> [main] [lfp] [lfg] [solo] [mode] [note]', role: 'citizen', desc: 'Tautkan atau perbarui UID game Anda ke direktori website.' },
      { cmd: '/games list [game]', role: 'citizen', desc: 'Cari daftar pemain & UID game yang terhubung di server.' },
    ],
  },
  {
    name: '/god-council',
    role: 'citizen',
    category: 'Komunitas & Konten',
    syntax: '/god-council <roster | tiers>',
    summary: 'Menampilkan jajaran pengurus Dewan GOD aktif langsung dari server Discord beserta penjelasan empat tingkatan hirarkinya.',
    subcommands: [
      { cmd: '/god-council roster', role: 'citizen', desc: 'Tampilkan daftar seluruh Dewan GOD aktif tersinkron dari Discord.' },
      { cmd: '/god-council tiers', role: 'citizen', desc: 'Lihat tingkatan hirarki Primodial, Titan, Olimpus, dan Demigod.' },
    ],
  },
  {
    name: '/event',
    role: 'citizen',
    category: 'Komunitas & Konten',
    syntax: '/event <list | rsvp | create>',
    summary: 'Pantau jadwal event komunitas, lakukan RSVP langsung, atau buat event baru oleh GOD yang tersinkron ke website.',
    subcommands: [
      { cmd: '/event list', role: 'citizen', desc: 'Lihat daftar event aktif & mendatang beserta ID event.' },
      { cmd: '/event rsvp <event_id>', role: 'citizen', desc: 'Daftar atau batalkan keikutsertaan RSVP Anda pada sebuah event.' },
      { cmd: '/event create <title> <description> <game> <category> <starts_at> ...', role: 'god', desc: 'Khusus GOD: Terbitkan event baru lengkap dengan embed tombol RSVP.' },
    ],
  },
  {
    name: '/agenda',
    role: 'citizen',
    category: 'Komunitas & Konten',
    syntax: '/agenda <list | create>',
    summary: 'Lihat daftar jadwal kegiatan mingguan komunitas atau jadwalkan slot agenda baru ke website dan channel Discord.',
    subcommands: [
      { cmd: '/agenda list', role: 'citizen', desc: 'Tampilkan jadwal agenda mingguan Amphoreus.' },
      { cmd: '/agenda create <title> <day_label> <date_iso> <time_range> <channel> <category>', role: 'god', desc: 'Khusus GOD: Tambah jadwal agenda baru.' },
    ],
  },
  {
    name: '/gallery',
    role: 'citizen',
    category: 'Komunitas & Konten',
    syntax: '/gallery <create | latest>',
    summary: 'Unggah fanart atau tangkapan layar in-game ke halaman Galery website maupun melihat 5 karya terbaru.',
    subcommands: [
      { cmd: '/gallery create <title> <category> [image | image_url] [caption]', role: 'citizen', desc: 'Publikasikan karya visual ke Galery dan channel galeri Discord.' },
      { cmd: '/gallery latest', role: 'citizen', desc: 'Lihat 5 karya visual terbaru dari Galeri Amphoreus.' },
    ],
  },
  {
    name: '/announce',
    role: 'god',
    category: 'Manajemen Dewan GOD',
    syntax: '/announce create <title> <body> [category] [pinned] [ping_role]',
    summary: 'Menerbitkan pengumuman resmi Dewan GOD ke channel pengumuman Discord dan halaman Annocement website.',
    subcommands: [
      { cmd: '/announce create', role: 'god', desc: 'Publikasikan pengumuman baru dengan opsi Pinned & mention role.' },
    ],
  },
  {
    name: '/xp-manage',
    role: 'god',
    category: 'Manajemen Dewan GOD',
    syntax: '/xp-manage grant <member> <amount> [division: both | chat | voice]',
    summary: 'Menambahkan atau mengurangi poin XP member pada divisi Chat, Voice, atau Keduanya untuk hadiah event maupun koreksi.',
    subcommands: [
      { cmd: '/xp-manage grant', role: 'god', desc: 'Ubah saldo XP member secara langsung di papan peringkat server.' },
    ],
  },
  {
    name: '/coins-manage',
    role: 'god',
    category: 'Manajemen Dewan GOD',
    syntax: '/coins-manage grant <member> <amount> [note]',
    summary: 'Memberikan atau mengurangi saldo Gold / Coins member di server untuk hadiah event, apresiasi komunitas, maupun koreksi saldo.',
    subcommands: [
      { cmd: '/coins-manage grant', role: 'god', desc: 'Tambahkan atau sesuaikan Gold / Coins milik member secara langsung.' },
    ],
  },
  {
    name: '/server-connect',
    role: 'high-god',
    category: 'Kontrol Bridge High GOD',
    syntax: '/server-connect',
    summary: 'Menghubungkan bot ke server Discord saat ini serta menyinkronkan profil, foto, role GOD, kategori, dan channel ke website.',
    subcommands: [],
  },
  {
    name: '/server-disconnect',
    role: 'high-god',
    category: 'Kontrol Bridge High GOD',
    syntax: '/server-disconnect',
    summary: 'Memutus sementara jembatan sinkronisasi server dengan website tanpa menghapus arsip data yang sudah tersimpan.',
    subcommands: [],
  },
  {
    name: '/server-sync',
    role: 'high-god',
    category: 'Kontrol Bridge High GOD',
    syntax: '/server-sync',
    summary: 'Memicu sinkronisasi penuh manual seluruh foto profil member, hirarki role GOD, channel, dan daftar role server ke Admin Dashboard.',
    subcommands: [],
  },
  {
    name: '/bot-settings',
    role: 'high-god',
    category: 'Kontrol Bridge High GOD',
    syntax: '/bot-settings <view | set>',
    summary: 'Melihat ringkasan pengaturan aktif bot atau mengubah konfigurasi XP, presence, website URL, welcome/goodbye/boost & channel langsung dari Discord.',
    subcommands: [
      { cmd: '/bot-settings view', role: 'high-god', desc: 'Lihat ringkasan status bridge, XP engine, channel dispatch & filter aktif.' },
      { cmd: '/bot-settings set [xp_multiplier] [xp_enabled] [presence] ...', role: 'high-god', desc: 'Ubah pengaturan live bot langsung tersinkron ke Admin Dashboard.' },
    ],
  },
];
