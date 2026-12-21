# Amphoreus Universe — Website & Discord Bot Setup Guide

This repository contains **two tightly synchronized parts** sharing one **MongoDB Atlas** database (`amphoreus`):
1. **Community Website (`src/` + `api/db.js`)** — React + Vite editorial portal paired with a Vercel Serverless MongoDB API (`/api/db`), Discord Login, GOD Admin Dashboard, Realtime Leaderboard, Galery, Games Connection, Staff (GOD Hierarchy), Event, Agenda, Annocement, Adventurer Guild, Live Chat, and Wiki.
2. **Amphoreus Oracle Discord Bot (`bot/`)** — Discord.js v14 + official `mongodb` Node driver with Change Streams that tracks live XP/voice activity, serves slash commands, and bridges events/announcements/agenda/galery in real time.

---

## 1. GOD Hierarchy (Staff Ranks)
From highest to lowest:
1. **Primodial** — Apex Sovereign (full Admin Dashboard + `/server-connect`)
2. **Titan** — Pillar Wardens
3. **Olimpus** — Sanctum Curators
4. **Demigod** — Heralds & Marshals

---

## 2. MongoDB Atlas Setup (Shared by Website & Bot)
1. Open [MongoDB Atlas](https://cloud.mongodb.com/) and create a cluster (e.g. `amphoreus`).
2. Under **Security -> Network Access**, allow IP access (`0.0.0.0/0` for Vercel Serverless & bot hosting).
3. Under **Security -> Database Access**, create a database user with Read/Write permissions and copy the connection string (`MONGODB_URI`).
4. **For the Website (Local & Vercel)**:
   - Copy `.env.example` to `.env` in the repository root and fill `MONGODB_URI` & `MONGODB_DB_NAME=amphoreus`.
   - Set the exact same `MONGODB_URI` and `MONGODB_DB_NAME=amphoreus` in **Vercel Project Settings -> Environment Variables**.
5. **For the Discord Bot**:
   - Copy `bot/.env.example` to `bot/.env` (or configure env vars in your bot host) with `MONGODB_URI` & `MONGODB_DB_NAME=amphoreus`.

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
> Note: `vite.config.js` automatically mounts `api/db.js` at `/api/db` during local development and reads `MONGODB_URI` from `.env`. Set `VITE_DB_MODE=preview` only if you intentionally want an offline browser demo.

### Discord Bot
```bash
cd bot
npm install
npm run deploy
npm start
```

> Tip: Once the bot is running, run `/server-connect` in your Discord server (as a Primodial/Titan GOD or server owner) to sync all member avatars, GOD roles, channels, and roles to MongoDB. Afterward, every bot setting (channels, GOD role IDs, XP multiplier, welcome/goodbye/boost/level/tier embeds, and custom status) can be adjusted live from the Website **Admin Dashboard -> Setting Bot**.
