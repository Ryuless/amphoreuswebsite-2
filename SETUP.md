# Amphoreus Universe — Website & Discord Bot Setup Guide

This repository contains **two tightly synchronized parts** sharing one **Firebase Firestore** database:
1. **Community Website (`src/`)** — React + Vite editorial portal with Discord Login, GOD Admin Dashboard, Realtime Leaderboard, Galery, Games Connection, Staff (GOD Hierarchy), Event, Agenda, and Annocement.
2. **Amphoreus Oracle Discord Bot (`bot/`)** — Discord.js v14 + Firebase Admin bot that tracks live XP/voice activity, serves slash commands, and bridges events/announcements/agenda/galery in real time.

---

## 1. GOD Hierarchy (Staff Ranks)
From highest to lowest:
1. **Primodial** — Apex Sovereign (full Admin Dashboard + `/sync-guild`)
2. **Titan** — Pillar Wardens
3. **Olimpus** — Sanctum Curators
4. **Demigod** — Heralds & Marshals

---

## 2. Firebase Project Setup (Shared by Website & Bot)
1. Open the [Firebase Console](https://console.firebase.google.com/) and create a project (e.g. `amphoreus-universe`).
2. Enable **Cloud Firestore**.
3. **For the Website**:
   - Add a **Web App** in Firebase Project Settings.
   - Copy `.env.example` to `.env` in the repository root and fill `VITE_FIREBASE_*`.
4. **For the Discord Bot**:
   - Go to **Project Settings -> Service Accounts -> Generate new private key**.
   - Save the JSON file as `bot/serviceAccountKey.json` (or fill inline credentials in `bot/.env`).
   - Copy `bot/.env.example` to `bot/.env`.

---

## 3. Discord Developer Portal Setup
1. Create an application at [Discord Developer Portal](https://discord.com/developers/applications).
2. **OAuth2 (Website Login)**:
   - Add Redirect URI (e.g. `http://localhost:5173`).
   - Copy your Client ID into root `.env` as `VITE_DISCORD_CLIENT_ID`.
3. **Bot (Oracle Bot)**:
   - Enable **Server Members Intent**, **Presence Intent**, and **Message Content Intent**.
   - Copy Bot Token into `bot/.env` as `DISCORD_TOKEN`, Client ID as `DISCORD_CLIENT_ID`, and Server ID as `DISCORD_GUILD_ID`.
   - Optionally fill `CHANNEL_ANNOUNCEMENTS`, `CHANNEL_EVENTS`, `CHANNEL_AGENDA`, `CHANNEL_GALLERY`, and `ROLE_PRIMODIAL_ID` / `ROLE_TITAN_ID` / `ROLE_OLIMPUS_ID` / `ROLE_DEMIGOD_ID` (or name your Discord roles `Primodial`, `Titan`, `Olimpus`, `Demigod`).

---

## 4. Running Locally

### Website
```bash
npm install
npm run dev
```
> Note: Even before adding `.env` keys, the website runs in **Local Realtime Preview Mode** with demo Discord GOD personas so you can test every page and the Admin Dashboard immediately. Once `.env` Firebase keys are added, open **Admin Dashboard -> Bridge & Telemetry -> Push Seed Collections to Firestore** to initialize Firestore collections in one click.

### Discord Bot
```bash
cd bot
npm install
npm run deploy   # Registers slash commands (/connect, /disconnect, /leaderboard, /profile, /web, /botconfig, /event create, /agenda create, /announcement create, /gallery create, /game link, /god roster, /sync-guild, /xp grant, /help)
npm start
```

> Tip: Once the bot is running, run `/connect` in your Discord server (as a Primodial/Titan GOD or server owner) to sync all member avatars, GOD roles, channels, and roles to Firebase. Afterward, every bot setting (channels, GOD role IDs, XP multiplier, welcome embeds, and custom status) can be adjusted live from the Website **Admin Dashboard -> Bot Settings**.
