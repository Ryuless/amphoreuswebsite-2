# Panduan Setup & Deployment — Amphoreus Universe

Dokumen ini menjelaskan langkah lengkap menyiapkan **Website Komunitas (`src/` + `api/db.js`)**, **Amphoreus Oracle Bot (`bot/`)**, dan **Amphoreus Isekai Chronicles Bot Game (`game-bot/`)** di lingkungan lokal maupun production (**Vercel** + **Bot Hosting**).

> **Catatan Keamanan Penting:**
> Jangan pernah menulis, menempelkan, atau meng-commit token Discord, password database, connection string MongoDB asli, atau Atlas API keys ke dalam dokumentasi maupun repository Git. Selalu simpan kredensial hanya di file `.env` lokal (yang sudah masuk `.gitignore`) atau di menu **Environment Variables** milik platform hosting Anda.

---

## 1. Prasyarat

- **Node.js** versi 20 LTS atau lebih baru beserta **npm**
- Akun **MongoDB Atlas** (Free Tier M0 sudah dapat digunakan)
- Aplikasi Discord di **Discord Developer Portal**
- Akun **Vercel** (untuk hosting website + serverless function `/api/db`)
- Layanan hosting Node.js Discord bot seperti **bot-hosting.net** / panel Pterodactyl (untuk menjalankan bot 24/7)

---

## 2. Instalasi Dependensi

Jalankan instalasi untuk **Website** (root repository) dan **Discord Bot** (`bot/`):

```bash
# 1. Dependensi Website & Serverless API (dari root folder)
npm install

# 2. Dependensi Discord Bot Utama
cd bot
npm install
cd ..

# 3. Dependensi Bot Game #2 (MMO-RPG Fantasy Isekai)
cd game-bot
npm install
cd ..
```

---

## 3. Setup MongoDB Atlas (Database Bersama Website & Bot)

1. Masuk ke **MongoDB Atlas** dan buat sebuah cluster (misalnya nama database target: `amphoreus`).
2. Buka **Security -> Database Access**:
   - Buat database user dengan role **Read and write to any database** (atau akses khusus ke database target).
   - Catat username dan password di pengelola rahasia Anda (jangan dibagikan).
3. Buka **Security -> Network Access**:
   - Tambahkan IP akses yang diizinkan (untuk Vercel Serverless dan panel bot hosting dengan IP dinamis, umumnya menggunakan aturan akses jaringan sesuai kebijakan keamanan cluster Anda, misalnya `0.0.0.0/0` disertai kredensial database yang kuat).
4. Salin connection string **Drivers (Node.js)** berformat:
   ```text
   mongodb+srv://<username>:<password>@<cluster-host>/?retryWrites=true&w=majority
   ```
5. *(Opsional)* Jika ingin menampilkan **Atlas Cloud Admin Metrics** di halaman Admin Dashboard -> MongoDB Monitor, buat API Key di **Organization / Project Access Manager -> API Keys** lalu siapkan nilainya untuk variable server `ATLAS_PUBLIC_KEY` dan `ATLAS_PRIVATE_KEY` (opsional `ATLAS_PROJECT_ID` dan `ATLAS_CLUSTER_NAME`).

---

## 4. Setup Discord Developer Portal

1. Buka [Discord Developer Portal](https://discord.com/developers/applications) dan buat aplikasi baru.
2. **Bagian OAuth2 (Login Website)**:
   - Masuk ke menu **OAuth2 -> General**.
   - Pada **Redirects**, tambahkan URL pengembangan lokal dan URL Vercel Anda, misalnya:
     - `http://localhost:5173`
     - `https://<domain-vercel-anda>.vercel.app`
   - Salin **Client ID** untuk diisi ke `VITE_DISCORD_CLIENT_ID`.
3. **Bagian Bot (Oracle Bot)**:
   - Masuk ke menu **Bot** dan aktifkan ketiga **Privileged Gateway Intents** berikut:
     - **Presence Intent** *(wajib untuk status user & jumlah member online realtime)*
     - **Server Members Intent** *(wajib untuk daftar member, avatar, role GOD, & auto-role Rank)*
     - **Message Content Intent** *(wajib untuk XP Engine & deteksi mention bot)*
   - Reset/salin **Bot Token** untuk diisi ke environment bot (`DISCORD_TOKEN`), lalu jaga kerahasiaannya.
   - Ambil **Public Key** dan **Client ID** aplikasi jika diperlukan pada konfigurasi bot hosting.
4. **Undang Bot ke Server Discord**:
   - Buka **OAuth2 -> URL Generator**, centang scope `bot` dan `applications.commands`, lalu pilih permission yang dibutuhkan (seperti mengelola role di bawah posisi role tertinggi bot, mengelola reaction/pesan, membaca riwayat pesan, dan melihat channel).
   - **Penting untuk fitur Auto-Role Rank & GOD**: pastikan posisi **Role milik Bot** di Discord *Server Settings -> Roles* diletakkan **lebih tinggi** daripada seluruh role Rank (`F`–`SSS`) yang akan diberikan/dilepas bot.

---

## 5. Konfigurasi Environment Variables

Salin file contoh menjadi `.env` di masing-masing lokasi. **Jangan isi dengan data asli di file `.env.example`.**

### A. Root `.env` (Website & `/api/db`)
Salin dari [`.env.example`](./.env.example):

```env
# Koneksi MongoDB Server-Side (digunakan api/db.js)
MONGODB_URI=mongodb+srv://<username>:<password>@<cluster-host>/
MONGODB_DB_NAME=amphoreus

# Opsional: MongoDB Atlas Admin API v2 (khusus server-side, JANGAN pakai prefix VITE_)
ATLAS_PUBLIC_KEY=<your_atlas_public_key>
ATLAS_PRIVATE_KEY=<your_atlas_private_key>
ATLAS_PROJECT_ID=<your_atlas_project_id>

# Discord OAuth2 (SPA Client)
VITE_DISCORD_CLIENT_ID=<your_discord_client_id>
VITE_DISCORD_REDIRECT_URI=http://localhost:5173
VITE_DISCORD_GUILD_ID=<your_discord_guild_id>
VITE_DISCORD_INVITE_URL=https://discord.gg/<your_invite_code>

# Aktifkan HANYA jika ingin menjalankan demo UI offline tanpa MongoDB
# VITE_DB_MODE=preview
```

### B. `bot/.env` (Discord Bot)
Salin dari [`bot/.env.example`](./bot/.env.example):

```env
# Kredensial Aplikasi Bot Discord
DISCORD_TOKEN=<your_discord_bot_token>
DISCORD_CLIENT_ID=<your_discord_client_id>
DISCORD_PUBLIC_KEY=<your_discord_public_key>
DISCORD_GUILD_ID=<your_discord_guild_id>

# URL publik website untuk link & thumbnail embed Discord
WEBSITE_URL=http://localhost:5173

# Opsional: ID Channel default (dapat diatur live lewat Website Admin Dashboard -> Setting Bot)
CHANNEL_ANNOUNCEMENTS=
CHANNEL_EVENTS=
CHANNEL_AGENDA=
CHANNEL_GALLERY=
CHANNEL_WELCOME=
CHANNEL_GOODBYE=
CHANNEL_BOOST_HIGHLIGHT=
CHANNEL_LEVEL_UP=
CHANNEL_TIER_UP=
CHANNEL_BOT_LOGS=

# Opsional: ID Role Hierarki Dewan GOD (atau cocokkan nama role Primodial/Titan/Olimpus/Demigod)
ROLE_PRIMODIAL_ID=
ROLE_TITAN_ID=
ROLE_OLIMPUS_ID=
ROLE_DEMIGOD_ID=

# Koneksi MongoDB Atlas (harus sama dengan database website)
MONGODB_URI=mongodb+srv://<username>:<password>@<cluster-host>/
MONGODB_DB_NAME=amphoreus
```

> Catatan pembacaan env oleh `bot/src/db.js`: Selain membaca environment variables dari panel hosting, bot juga otomatis mencari file `.env`, `.env.local`, `.env.production`, `bot.env`, `config.env`, `mongo.env`, maupun `env.txt` pada direktori kerja aktif dan folder `bot/`.

### C. `game-bot/.env` (Bot #2 — MMO-RPG Fantasy Isekai)
Salin dari [`game-bot/.env.example`](./game-bot/.env.example). **Gunakan aplikasi bot Discord yang berbeda dari Bot Utama (`bot/`), namun arahkan `MONGODB_URI` dan `MONGODB_DB_NAME` ke database MongoDB yang SAMA:**

```env
# Kredensial Bot Game #2 (isi GAME_BOT_TOKEN atau DISCORD_TOKEN)
GAME_BOT_TOKEN=<your_game_bot_token>
GAME_BOT_CLIENT_ID=<your_game_bot_client_id>
DISCORD_GUILD_ID=<your_discord_guild_id>

# URL publik website untuk link & thumbnail embed Discord
WEBSITE_URL=http://localhost:5173

# Koneksi MongoDB Atlas (harus menunjuk ke cluster & DB yang sama: amphoreus)
MONGODB_URI=mongodb+srv://<username>:<password>@<cluster-host>/
MONGODB_DB_NAME=amphoreus
```

---

## 6. Menjalankan di Lingkungan Lokal

### Menjalankan Website
```bash
npm run dev
```
- Website berjalan di `http://localhost:5173`.
- Plugin dev pada [`vite.config.js`](./vite.config.js) otomatis memasang handler [`api/db.js`](./api/db.js) pada rute `/api/db` dan memuat variabel environment server (`MONGODB_URI`, `MONGODB_DB_NAME`, dan `ATLAS_*`) dari root `.env`.

### Menjalankan Discord Bot Utama (`bot/`) & Bot Game #2 (`game-bot/`)
```bash
# Terminal 1: Jalankan Bot Utama
cd bot
npm run deploy   # Opsional: registrasi 25 command bot utama
npm start

# Terminal 2: Jalankan Bot Game #2 (folder terpisah)
cd game-bot
npm run deploy   # Opsional: registrasi 18 command RPG (auto-sync saat start)
npm start
```

---

## 7. Aktivasi Pertama Kali di Server Discord

Setelah website dan bot sama-sama online dan terhubung ke MongoDB:

1. Masuk ke server Discord Anda sebagai pemilik server atau pemilik role `Primodial` / `Titan`.
2. Jalankan slash command **`/server-connect`** untuk menghubungkan guild ke website sekaligus menyinkronkan avatar warga, daftar Dewan GOD, channel, kategori, dan role ke MongoDB.
3. Buka website -> masuk via Discord -> buka halaman **Admin Dashboard -> Setting Bot** untuk mengatur:
   - Channel dispatch (*Announcements*, *Events*, *Agenda*, *Gallery*, *Welcome*, *Goodbye*, *Boost Highlight*, *Level Up*, *Tier Up*, *Bot Logs*).
   - **Activity Detection Scope** (opsional membatasi deteksi Chat & Voice XP ke Channel ID atau Category ID tertentu).
   - **Auto-Role Adventurer Rank (`F`–`SSS`)** dan **Pesan Pendaftaran Reaction** (channel target, emoji preset, mode wizard pop-up vs instan).
   - Variabel teks kustom dan *Custom Status* bot.

---

## 8. Panduan Deployment Production

### A. Deploy Website ke Vercel
1. Hubungkan repository ke project **Vercel** (Framework Preset: **Vite**).
2. Konfigurasi build default:
   - Build Command: `npm run build`
   - Output Directory: `dist`
   - File [`vercel.json`](./vercel.json) sudah mengatur rewrite SPA agar rute bersih (`/guild`, `/leaderboard`, `/wiki`, dll.) diarahkan ke `/index.html`, sementara `/api/db` tetap berjalan sebagai Serverless Function.
3. Isi **Environment Variables** di dashboard Vercel (untuk Production/Preview):
   - `MONGODB_URI`, `MONGODB_DB_NAME`
   - `VITE_DISCORD_CLIENT_ID`, `VITE_DISCORD_REDIRECT_URI` (isi dengan domain `https://...` Vercel Anda), `VITE_DISCORD_GUILD_ID`, `VITE_DISCORD_INVITE_URL`
   - *(Opsional)* `ATLAS_PUBLIC_KEY`, `ATLAS_PRIVATE_KEY`, `ATLAS_PROJECT_ID`
4. Pastikan URL domain Vercel sudah terdaftar di **Discord Developer Portal -> OAuth2 -> Redirects**, lalu lakukan **Redeploy** agar variabel `VITE_*` ter-inject ke bundle produksi.

### B. Deploy Bot Utama (`bot/`) & Bot Game (`game-bot/`) ke Hosting Terpisah
Setiap bot (`bot/` dan `game-bot/`) dijalankan pada instance container terpisah (misalnya 2 server terpisah di **bot-hosting.net** / Pterodactyl):
1. Panel hosting umumnya menjalankan `node /home/container/index.js`. Untuk **Bot Utama**, letakkan isi folder `bot/` langsung ke root `/home/container/` server ke-1 (`bot/index.js`, `bot/package.json`, `bot/src/`, `bot/assets/`). Untuk **Bot Game #2**, letakkan isi folder `game-bot/` langsung ke root `/home/container/` server ke-2 (`game-bot/index.js`, `game-bot/package.json`, `game-bot/src/`, `game-bot/assets/`).
2. Set nilai rahasia masing-masing melalui tab **Startup / Environment Variables** atau unggah `.env` / `env.txt` ke `/home/container/`:
   - Bot #1 (`bot/`): `DISCORD_TOKEN`, `DISCORD_CLIENT_ID`, `DISCORD_GUILD_ID`, `WEBSITE_URL`, `MONGODB_URI`, `MONGODB_DB_NAME`.
   - Bot #2 (`game-bot/`): `GAME_BOT_TOKEN` (atau `DISCORD_TOKEN`), `GAME_BOT_CLIENT_ID` (atau `DISCORD_CLIENT_ID`), `DISCORD_GUILD_ID`, `WEBSITE_URL`, `MONGODB_URI`, `MONGODB_DB_NAME`.
3. Jalankan instalasi package (`npm install`) di masing-masing panel hosting lalu **Start / Restart** kedua bot.

---

## 9. Verifikasi & Troubleshooting

### Perintah Pemeriksaan Lokal
```bash
# Cek aturan linting frontend
npm run lint

# Uji production build Vite (dist/)
npm run build

# Cek sintaks seluruh file bot utama & bot game
node --check bot/src/index.js
node --check game-bot/src/index.js
```

### Kendala Umum & Solusinya
| Gejala / Error | Penyebab Umum | Cara Mengatasi |
| :--- | :--- | :--- |
| `Cannot find module '/home/container/index.js'` | Isi subfolder `bot/` belum diletakkan di root `/home/container/` | Pindahkan `bot/index.js`, `bot/package.json`, `bot/src/`, dan `bot/assets/` langsung ke root `/home/container/`. |
| `Missing DISCORD_TOKEN` / `Missing MONGODB_URI` | File `.env` / `env.txt` belum diunggah ke root container atau panel env kosong | Isi token/URI di panel Environment Variables host atau unggah `.env` di `/home/container/.env`. |
| Website tidak terhubung ke database saat deploy Vercel | `MONGODB_URI` belum diisi di Vercel atau IP Vercel diblokir MongoDB Atlas | Isi `MONGODB_URI` di Vercel Environment Variables, allow IP di MongoDB Atlas Network Access, lalu Redeploy. |
| Role Rank `F`–`SSS` gagal diberikan bot | Posisi role Bot berada di bawah target role Rank atau tidak memiliki izin `Manage Roles` | Naikkan posisi role Bot di *Discord Server Settings -> Roles* di atas role Rank & aktifkan `Manage Roles`. |
| OAuth2 Discord gagal redirect setelah login | `VITE_DISCORD_REDIRECT_URI` tidak sama persis dengan URL browser atau daftar Redirect Portal | Samakan persis URL pada `.env` / Vercel Env dan di Discord Developer Portal (termasuk `https://` & tanpa trailing slash berlebih). |
| Atlas Cloud Admin Metrics berstatus `401 Unauthorized` | Key `ATLAS_PUBLIC_KEY` / `ATLAS_PRIVATE_KEY` belum memiliki role akses read metrics project di MongoDB Atlas | Pastikan API Key memiliki role *Project Read Only* / *Monitoring* pada project Atlas yang sama serta whitelist IP yang sesuai. |
