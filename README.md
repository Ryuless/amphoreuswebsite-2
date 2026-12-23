# Amphoreus Universe — Community Portal & Oracle Discord Bot

    Platform komunitas terpadu **Amphoreus Universe** yang menghubungkan **Website Komunitas (React + Vite)**, **Serverless API Gateway (`/api/db`)**, dan **Amphoreus Oracle Discord Bot (`discord.js` v14)** melalui satu basis data **MongoDB Atlas** yang tersinkronisasi secara realtime.

> Untuk panduan instalasi langkah demi langkah, konfigurasi `.env`, dan deployment ke Vercel serta bot hosting, lihat [**SETUP.md**](./SETUP.md).

---

## Ringkasan Arsitektur

```text
+-----------------------------------+        /api/db (HTTP + Cache)        +-----------------------------------+
|      Website Portal (React)       | <----------------------------------> |      Vercel Serverless API        |
|  Vite 8 · History API Routing     |                                      |  api/db.js · Telemetry & Metrics  |
+-----------------------------------+                                      +-----------------------------------+
                                                                                             |
                                                                                             v
+-----------------------------------+      MongoDB Driver & Change Streams       +-----------------------+
|   Amphoreus Oracle Bot (Node)     | <----------------------------------------> |     MongoDB Atlas     |
|  bot/index.js -> bot/src/         |                                            |  Database: amphoreus  |
+-----------------------------------+                                            +-----------------------+
                                                                                             ^
                                                                                             |
+-----------------------------------+      Unified Coins, EXP & Guild Data      +-----------+-----------+
|  Amphoreus Isekai RPG Bot (Node)  | <---------------------------------------->|  Shared Collections   |
|  game-bot/index.js -> game-bot/src|                                           |  rpgPlayers / Auctions|
+-----------------------------------+                                           +-----------------------+
```

- **Website Komunitas (`src/`)**: Dibangun dengan React 19, Vite 8, dan `lucide-react` menggunakan History API routing (`/guild`, `/leaderboard`, `/wiki`, dll.) tanpa hash `/#/...`, mendukung tema otomatis Light/Dark mengikuti perangkat, serta drawer pengaturan & live chat.
- **API Gateway (`api/db.js`)**: Endpoint serverless tunggal di `/api/db` (otomatis terpasang juga saat `npm run dev` via `vite.config.js`) dengan whitelist 19 koleksi, cache baca terkelola, pelacakan Read/Write/Latency web, serta metrik opsional MongoDB Atlas Admin API v2.
- **Amphoreus Oracle Bot — Bot Utama (`bot/`)**: Bot Discord modular ESM (`"type": "module"`) yang membaca & menyinkronkan profil Discord, status online/DND/idle/invisible, channel/kategori, voice session, XP Engine (`chatXp` + `voiceXp`), role Rank Guild (`F`–`SSS`), notifikasi level/tier, serta antrean `botOutbox` secara realtime.
- **Amphoreus Isekai Chronicles — Bot Game #2 (`game-bot/`)**: Bot MMO-RPG Fantasy Isekai terpisah penuh dari folder `bot/` yang memanfaatkan data **Ras, Class, Tier, Rank, Coins, dan EXP** warga secara realtime ke `leaderboard` & `adventurers`, sambil menghadirkan **Quest Isekai eksklusif** dan **Stat Tempur Ras/Class terpisah** dari bot utama.

---

## Fitur Utama

### Website Komunitas (`src/`)
- **Discord OAuth2 & Sinkronisasi Profil**: Login via Discord OAuth2 dengan status aktivitas (`Online`, `DND`, `Idle`, `Invisible`) realtime dari Discord atau mode manual di panel Settings.
- **Adventurer Guild**: Pendaftaran Ras (`Human`, `Elf`, `Dwaft`, `Demon`, `Angel`) & Class (`Swordman`, `Archery`, `Mage`, `Alchemist`, `Blacksmith`), Coins, Quest harian/mingguan, tombol ajuan promosi Rank (`F`–`SSS`), dan ID Card.
- **Leaderboard & Profil Warga**: Peringkat Total EXP, Chat EXP, dan Voice EXP dengan pencarian user, spektrum Reputasi (`-1000` hingga `+1000` dengan titik netral `0` di tengah), Title kustom, serta cooldown reputasi.
- **Sistem Pertemanan & Live Chat**: Search warga, add/accept/reject friend, pengaturan privasi (*auto reject friends*, *private profile*, pembatasan DM/chat), status pesan (*centang 1*, *centang 2 abu-abu*, *centang 2 biru*), dan notifikasi DM Discord otomatis.
- **Games Connection**: Direktori UID game warga dengan modal pop-up pendaftaran, tag `LFP` (*Looking For Party*), `LFG` (*Looking For Guild*), `Solo Play`, serta pilihan mode `Competitive` / `Fun` untuk game kompetitif.
- **Komunitas & Informasi**: Halaman **Event** (dengan RSVP sinkron Discord), **Agenda**, **Annocement**, **Galery**, **Staff (GOD Hierarchy)**, dan **Wiki** interaktif yang merangkum seluruh sistem server, website, dan bot.
- **GOD Admin Dashboard**: Panel manajemen data realtime, pengaturan **Setting Bot** (channel dispatch, cakupan deteksi XP per channel/kategori, mapping role Rank `F`–`SSS`, pengaturan reaction register, template pesan dengan 40+ variabel dinamis), dan **MongoDB Monitor**.

### Amphoreus Oracle Discord Bot (`bot/`)
- **XP Engine & Activity Scope**: Menghitung Chat XP (dengan cooldown anti-spam) dan Voice XP per menit di voice channel sambil menjaga `gameXp` dari bot game tetap utuh; deteksi dapat dibatasi ke daftar Channel ID atau Category ID tertentu lewat Admin Dashboard.
- **Guild Reaction Registration & Rank Auto-Role**: Kirim pesan pendaftaran reaction dari Setting Bot; member menekan reaction -> menjalani wizard pop-up **Ras -> Class -> Verifikasi -> ID Card (beserta kirim DM)** -> jumlah reaction dikembalikan ke `1`, serta role Discord Rank `F`–`SSS` tersinkronisasi otomatis.
- **Notifikasi Otomatis & Dispatch**: Pengiriman embed terpisah untuk *Welcome*, *Goodbye*, *Server Boost*, *Naik Level*, *Naik Tier*, *Live Chat DM*, serta dispatch dari website (`Event`, `Agenda`, `Annocement`, `Galery`).

### Amphoreus Isekai Chronicles Discord Bot (`game-bot/`)
- **Sinkronisasi Identitas, Keuangan & EXP Terpadu**: Menggunakan data terdaftar `Ras`, `Class`, `Tier`, `Rank`, `Coins`, dan `EXP`/`Level` secara langsung tanpa akun terpisah. Segala pendapatan Coins & `gameXp` dari berburu, Dungeon, Gacha, Lelang, dan Job langsung tersinkron ke saldo & leaderboard utama.
- **Stat Tempur & Quest Isekai Terpisah**: Bonus tempur Ras (`Human`, `Elf`, `Dwaft`, `Demon`, `Angel`) dan Class (`Swordman`, `Archery`, `Mage`, `Alchemist`, `Blacksmith`) dirancang khusus untuk battle RPG (ATK, MATK, DEF, SPD, CRIT, Evasion, Lifesteal, Forge/Alchemy perks), dan memiliki papan Quest Harian/Mingguan/Bulanan tersendiri (`/rpg-quest`).
- **Fitur MMO-RPG Lengkap (18 Slash Commands + Tombol Interaktif)**: Peta 6 Wilayah + Cuaca Dinamis + Resource Gather (`/map`), Monster Liar Turn-Based (`/hunt`), Menara Dungeon Floor System + Floor Guardian Boss (`/dungeon`), World Boss Global (`/worldboss`), Colosseum PvP Turn-Based (`/duel`), Active & Passive Skills (`/skills`), Inventory & Gear (`/inventory`), Bazaar Diskon Tier/NPC (`/shop`), Royal Forge Enhance +1..+15 & Craft (`/forge`), Meja Alkimia (`/brew`), 6 Profesi & Mastery (`/job`), NPC Affinity Lv.1..10 (`/npc`), Gacha Banner dengan Pity (`/gacha`), dan Balai Lelang Pemain dengan Escrow & Refund otomatis (`/auction`).

---

## Rute Halaman Website

| Path | Halaman | Keterangan |
| :--- | :--- | :--- |
| `/` | Home | Ringkasan portal komunitas, hero, dan pintasan status |
| `/guild` | Adventurer Guild | Status adventurer, quest, daftar Ras/Class, dan ajuan Rank |
| `/leaderboard` | Leaderboard | Klasemen EXP Total, Chat, dan Voice warga |
| `/games-connection` | Games Connection | Direktori UID game, filter `LFP`/`LFG`/`Solo`, dan mode `Competitive`/`Fun` |
| `/staff` | Staff (GOD) | Daftar Dewan GOD (`Primodial`, `Titan`, `Olimpus`, `Demigod`) |
| `/event` | Event | Daftar event komunitas dan sistem RSVP |
| `/agenda` | Agenda | Jadwal mingguan aktivitas komunitas |
| `/annocement` | Annocement | Pengumuman resmi komunitas & Dewan GOD |
| `/galery` | Galery | Arsip karya visual, fanart, dan dokumentasi |
| `/wiki` | Wiki | Dokumentasi lengkap server, website, bot, dan slash commands |
| `/profile` / `/profile/:id` | Profile | Profil pribadi atau profil citizen lain beserta friend/reputasi/title |
| `/admin` | Admin Dashboard | Panel manajemen konten, Setting Bot, dan MongoDB Monitor (khusus GOD) |
| `/chat/:userId` | Live Chat | Membuka drawer Live Chat langsung ke target user |

---

## Katalog Slash Command Bot (25 Command)

### Umum, Profil & Statistik
- `/ping` — Cek latency WebSocket bot, API Discord, dan status bridge.
- `/help` — Panduan seluruh command bot beserta hak aksesnya.
- `/bot-info` — Versi bot, uptime, mode Intent, dan status koneksi.
- `/server-info` — Statistik server realtime (human, bot aktif, voice, dan user online).
- `/website [page]` — Tautan langsung ke halaman portal website Amphoreus.
- `/avatar [member] [type]` — Tampilkan avatar server atau avatar global HD.
- `/profile [member]` — Kartu profil lengkap (avatar, Title, Reputasi, Coins, Rank, peringkat).
- `/stats [member]` — Ringkasan Level, Total XP, Chat XP, dan Voice XP.
- `/leaderboard [division]` — Klasemen Total EXP, Chat, atau Voice.

### Adventurer Guild, Quest, Title & Reputasi
- `/daily` — Klaim bonus harian Coins & Reputasi sesuai Ras & Class.
- `/quest status` — Pantau progres Daily & Weekly Quest secara realtime.
- `/guild register|status|info|request-rank|promote` — Kelola pendaftaran Adventurer Guild, cek kartu status, ajukan kenaikan rank, dan promosi rank `[GOD]`.
- `/title create|grant|equip|list` — Pasang Title pribadi atau kelola/berikan Title `[GOD]`.
- `/reputation view|commend|judge` — Cek spektrum reputasi dan jalur Sanctum/Dark Veil, atau berikan Commend/Judgement `[GOD]`.

### Komunitas & Konten
- `/games link|list` — Tautkan UID game (`LFP`, `LFG`, `Solo Play`, `Competitive`/`Fun`) dan cari teman mabar.
- `/god-council roster|tiers` — Lihat daftar Dewan GOD aktif dan struktur hirarki tier.
- `/event list|rsvp|create` — Lihat event, RSVP langsung, atau buat event baru `[GOD]`.
- `/agenda list|create` — Lihat jadwal mingguan atau tambah agenda baru `[GOD]`.
- `/announce create` — Terbitkan pengumuman resmi ke Discord dan website `[GOD]`.
- `/gallery create|latest` — Unggah karya ke Galery website atau lihat 5 karya terbaru.

### Administrasi & Sinkronisasi Server
- `/xp-manage grant` — Tambah/kurangi EXP Chat, Voice, atau keduanya `[GOD]`.
- `/server-connect` — Hubungkan server ke website & sinkronkan profil, GOD, channel, dan role `[High GOD]`.
- `/server-disconnect` — Putuskan sementara sinkronisasi server dengan website `[High GOD]`.
- `/server-sync` — Sinkronkan ulang profil, role GOD, kategori, dan channel server `[High GOD]`.
- `/bot-settings view|set` — Lihat dan ubah pengaturan live bot langsung dari Discord `[High GOD]`.

---

## Struktur Proyek

```text
amphoreuswebsite-2/
├── api/
│   └── db.js                   # Vercel Serverless API & middleware dev (/api/db)
├── bot/
│   ├── index.js                # Entry point hosting (/home/container/index.js)
│   ├── package.json            # Dependensi & script Discord bot
│   ├── .env.example            # Template environment bot (tanpa rahasia)
│   ├── assets/                 # Aset logo milik bot
│   └── src/
│       ├── index.js            # Boot client Discord, intents & listeners
│       ├── db.js               # Koneksi MongoDB Atlas + Change Streams + metrics
│       ├── botConfigStore.js   # Konfigurasi live bot & cakupan channel/kategori
│       ├── activityTracker.js  # Pelacak chat, voice & lifecycle metrics
│       ├── xpEngine.js         # Mesin EXP chat & voice cooldown/interval
│       ├── guildRegistry.js    # Data & pendaftaran Adventurer Guild
│       ├── guildReactionRegister.js # Alur wizard pendaftaran via reaction + DM
│       ├── rankRoleSync.js     # Auto-role Rank F -> SSS di Discord
│       ├── progressionNotifier.js   # Notifikasi level up & tier up terpisah
│       ├── profileSync.js      # Sinkronisasi profil, role, channel & kategori
│       ├── templateEngine.js   # Parser 40+ variabel template pesan bot
│       ├── websiteBridge.js    # Outbox listener & dispatch Discord <-> Website
│       ├── deploy-commands.js  # Script registrasi slash command ke Discord API
│       ├── commands/
│       │   └── index.js        # Definisi & handler 25 slash commands
│       └── ui/
│           └── amphoreusEmbeds.js # Builder embed terstandarisasi & ikon bot
├── game-bot/                   # Bot #2 MMO-RPG Fantasy Isekai (folder terpisah)
│   ├── index.js                # Entry point hosting (/home/container/index.js)
│   ├── package.json            # Dependensi & script bot game
│   ├── .env.example            # Template environment bot game (tanpa rahasia)
│   ├── assets/                 # Aset logo bot game
│   └── src/
│       ├── index.js            # Boot client Discord bot #2, auto-sync command & sweeper
│       ├── db.js               # Multi-env loader, koneksi MongoDB & shared botConfig
│       ├── userBridge.js       # Jembatan wallet Coins, gameXp/EXP & guild gating
│       ├── statsEngine.js      # Mesin kalkulasi stat tempur Ras/Class/Tier/Rank/Gear
│       ├── worldData.js        # 6 wilayah dunia, cuaca dinamis & 20+ monster liar
│       ├── rpgCatalog.js       # Katalog item, resep craft/brew, skill, banner & job
│       ├── skillsEngine.js     # Upgrade SP & pasang slot Active/Passive skills
│       ├── questEngine.js      # Quest Harian, Mingguan & Bulanan khusus game-bot
│       ├── npcData.js          # 5 NPC kerajaan dengan dialog, gift & Affinity Lv.1-10
│       ├── economyEngine.js    # Shop, Bazaar, Enhance +1..+15, Craft, Brew, Gather, Job
│       ├── auctionEngine.js    # Balai lelang pemain (Bid/Buyout/Escrow/Auto-Refund)
│       ├── gachaEngine.js      # Mesin Gacha Banner & pelacakan Pity Epic/Legendary+
│       ├── worldBossEngine.js  # Raid World Boss global & papan kontribusi damage
│       ├── dungeonEngine.js    # Menara Dungeon Tower of Amphoreus & Floor Boss
│       ├── combatEngine.js     # Mesin Turn-Based Battle (Hunt/Dungeon/WorldBoss/PvP)
│       ├── deploy-commands.js  # Script registrasi 18 slash commands bot game
│       ├── commands/
│       │   └── index.js        # Definisi & handler 18 slash commands + autocomplete
│       └── ui/
│           └── rpgEmbeds.js    # Builder embed RPG terstandarisasi
├── public/                     # Aset statis publik (logo website, favicon, ikon bot)
├── src/
│   ├── App.jsx                 # Shell aplikasi & routing halaman
│   ├── context/                # State management & sinkronisasi API MongoDB
│   ├── components/             # Header, Footer, Modals, Drawers, Monitor UI
│   ├── pages/                  # Halaman utama (Home, Guild, Admin, Wiki, dll.)
│   ├── services/               # Klien HTTP API (/api/db) & local caching
│   ├── data/                   # Definisi seed struktur, variabel template & wiki
│   ├── utils/                  # Helper OAuth Discord, status, reputasi & telemetri
│   └── styles/                 # Desain sistem & stylesheet responsif
├── .env.example                # Template environment website (tanpa rahasia)
├── vercel.json                 # Konfigurasi SPA rewrites untuk Vercel
├── vite.config.js              # Konfigurasi Vite + mount /api/db untuk dev lokal
├── README.md                   # Dokumentasi ringkas & arsitektur proyek
└── SETUP.md                    # Panduan setup lokal, environment & deployment
```

---

## Koleksi MongoDB (`amphoreus`)

API server (`/api/db`) hanya mengizinkan akses ke 19 koleksi resmi berikut:
- `staff`, `leaderboard`, `adventurers`, `titles`, `quests`, `reputationLogs`
- `events`, `agenda`, `announcements`, `gallery`, `gamesConnections`
- `friendships`, `chatThreads`, `chatMessages`, `botOutbox`, `system`
- `rpgPlayers`, `rpgAuctions`, `rpgWorld` *(data profil tempur, lelang pemain & World Boss untuk `game-bot/`)*

---

## Praktik Keamanan

- **Jangan pernah menyimpan atau meng-commit** nilai nyata untuk `MONGODB_URI`, `DISCORD_TOKEN`, `DISCORD_CLIENT_SECRET`, `ATLAS_PRIVATE_KEY`, atau file `.env` / `bot.env` / `env.txt`.
- Variabel server sensitif (`MONGODB_URI`, `ATLAS_PUBLIC_KEY`, `ATLAS_PRIVATE_KEY`) **tidak boleh** diberi prefix `VITE_` agar tidak ikut ter-bundle ke kode browser klien.
- Seluruh contoh konfigurasi pada repositori ini menggunakan placeholder kosong di [`.env.example`](./.env.example), [`bot/.env.example`](./bot/.env.example), dan [`game-bot/.env.example`](./game-bot/.env.example).
