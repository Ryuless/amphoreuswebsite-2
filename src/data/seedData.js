import { buildInitialActivityStats } from '../utils/activityStatsHelpers';

export const GOD_HIERARCHY = [
  {
    id: 'Primodial',
    name: 'Primodial',
    rank: 1,
    numeral: 'I',
    designation: 'Pendiri & Penjaga Utama',
    summary:
      'Pencipta dan penjaga utama Amphoreus Universe dan yang mengatur sistematis inti server.',
    accent: '#a46e26',
    accentDark: '#e2ac57',
    permissions: ['all', 'manage_gods', 'manage_system', 'publish_decree', 'moderate'],
  },
  {
    id: 'Titan',
    name: 'Titan',
    rank: 2,
    numeral: 'II',
    designation: 'Penggerak Ide & Aktivitas',
    summary:
      'Pembuat ide dan aktivitas server Amphoreus Universe dan terhubung langsung dengan Primodial.',
    accent: '#b84b39',
    accentDark: '#e66e5e',
    permissions: ['manage_events', 'manage_agenda', 'publish_decree', 'manage_gallery', 'moderate'],
  },
  {
    id: 'Olimpus',
    name: 'Olimpus',
    rank: 3,
    numeral: 'III',
    designation: 'Penjaga & Hakim Peraturan',
    summary:
      'Penjaga, hakim, sekaligus penghukum seluruh pelanggaran peraturan Amphoreus Universe.',
    accent: '#1d7652',
    accentDark: '#48c78e',
    permissions: ['manage_events', 'manage_agenda', 'manage_gallery', 'moderate'],
  },
  {
    id: 'Demigod',
    name: 'Demigod',
    rank: 4,
    numeral: 'IV',
    designation: 'Pusat Informasi & Media',
    summary:
      'Pemegang seluruh informasi, media, dan terkoneksi langsung dengan para human.',
    accent: '#1e4e79',
    accentDark: '#6aa6e8',
    permissions: ['manage_gallery', 'manage_agenda'],
  },
];

export const TIER_ORDER = {
  Primodial: 1,
  Titan: 2,
  Olimpus: 3,
  Demigod: 4,
  Mortal: 5,
};

export function getTierMeta(tierName) {
  return (
    GOD_HIERARCHY.find((t) => t.id.toLowerCase() === String(tierName || '').toLowerCase()) || {
      id: 'Mortal',
      name: 'Mortal',
      rank: 5,
      numeral: 'V',
      designation: 'Member Amphoreus',
      summary: 'Member aktif komunitas Amphoreus Universe.',
      accent: '#6E655B',
      accentDark: '#9C9385',
      permissions: [],
    }
  );
}

export function isGodTier(tierName) {
  return ['Primodial', 'Titan', 'Olimpus', 'Demigod'].includes(tierName);
}

export const INITIAL_BOT_STATUS = {
  online: false,
  botTag: 'Amphoreus Oracle',
  guildName: 'Amphoreus Universe',
  guildId: '',
  memberCount: 0,
  humanCount: 0,
  botCount: 0,
  activeBotCount: 0,
  memberSplitExact: false,
  onlineCount: 0,
  voiceActiveCount: 0,
  pingMs: 0,
  lastHeartbeat: null,
  version: '2.5.0',
  syncedCollections: [
    'leaderboard',
    'staff',
    'events',
    'agenda',
    'announcements',
    'gallery',
    'gamesConnections',
    'botConfig',
  ],
};

export const INITIAL_BOT_CONFIG = {
  connected: true,
  activeGuildId: '',
  activeGuildName: 'Amphoreus Universe',
  websiteUrl: 'https://amphoreus-site.vercel.app',
  botPresenceText: 'Amphoreus Universe | /web',
  xpEnabled: true,
  xpMultiplier: 1,
  chatXpMin: 15,
  chatXpMax: 25,
  chatCooldownSeconds: 45,
  voiceXpPerMinute: 12,
  autoSyncAvatars: true,
  autoPostOutbox: true,
  announcementMentionTarget: 'everyone',

  // Activity detection scope (restrict chat/voice XP & stats to selected channels/categories)
  activityScopeEnabled: false,
  activityTargets: [],

  // Welcome Chat (Member Join)
  welcomeMessageEnabled: true,
  welcomeBotMode: 'detect_and_tag',
  welcomeMessageTemplate:
    'Selamat datang {user} di {server}! Kamu adalah Member ke-{memberCount}. Tipe akun: {accountType}.',

  // Bot Sapaan Member Baru (Terpisah dari Welcome Chat)
  greetingMessageEnabled: true,
  greetingBotMode: 'ignore_bots',
  greetingAsEmbed: false,
  greetingMessageTemplate:
    'Halo {user}, selamat datang di {server}! Kamu adalah member ke-{humanCount}, yuk kenalan dan ngobrol bareng member lain di {channel}!',

  // Goodbye Chat (Member Leave)
  goodbyeMessageEnabled: true,
  goodbyeBotMode: 'ignore_bots',
  goodbyeMessageTemplate:
    '{username} ({accountType}) telah meninggalkan {server}. Tersisa {memberCount} member.',

  // Server Boost Highlight Chat
  boostHighlightEnabled: true,
  boostTagGodStaff: true,
  boostBonusXp: 500,
  boostMessageTemplate:
    '{user} ({roleOrder}) just boosted {server}! Server Boost Level {boostTier} ({boostCount} total boosts).',

  // Level & Tier Up Notification (Separate Channels & Customizable Texts)
  levelUpNotifyEnabled: true,
  levelUpMentionUser: true,
  levelUpTitleTemplate: 'Naik Level · LV.{oldLevel} -> LV.{newLevel}',
  levelUpMessageTemplate:
    'Selamat {user}, Anda naik ke Level {newLevel} ({totalXp} XP) di {server}!',

  tierUpNotifyEnabled: true,
  tierUpMentionUser: true,
  tierUpTitleTemplate: 'Naik Tier · {newTier}',
  tierUpMessageTemplate:
    'Pencapaian baru {user}! {tierKind} Anda naik dari {oldTier} menjadi {newTier} di {server}!',

  // Quest Completion Notification (Daily & Weekly)
  questNotifyEnabled: true,
  questNotifyMentionUser: true,
  questNotifyDelivery: 'dm_first',

  // Website Live Chat -> Discord DM Notification
  chatDmNotifyEnabled: true,
  chatDmIncludePreview: true,
  chatDmRespectUserMute: true,
  chatDmCooldownSeconds: 60,
  chatDmTemplate:
    'Halo {receiver}, Anda menerima pesan baru di Website Live Chat dari {sender}.',

  // Auto-role for human newcomers
  autoRoleMemberId: '',

  // Auto-role per Adventurer Guild Rank (F -> SSS)
  rankRoleSyncEnabled: true,
  rankRoleExclusive: true,
  rankRoles: {
    F: '',
    E: '',
    D: '',
    C: '',
    B: '',
    A: '',
    S: '',
    SS: '',
    SSS: '',
  },

  // Adventurer Guild Registration via Discord Message Reaction
  reactionRegisterEnabled: false,
  reactionRegisterFlow: 'interactive',
  reactionRegisterAnyEmoji: false,
  guildRegistrationMessageId: '',
  guildRegistrationEmoji: 'check',
  reactionDefaultRace: 'Human',
  reactionDefaultClass: 'Swordman',
  reactionRegisterTitle: 'Pendaftaran Amphoreus Adventurer Guild',
  reactionRegisterDescription:
    'Berikan reaction pada pesan ini untuk mendaftar ke Amphoreus Adventurer Guild, memilih Ras & Class, dan mendapatkan Role Rank awal secara otomatis.',

  shopDiscounts: {
    mode: 'none',
    globalAllPct: 0,
    globalItemPct: 0,
    globalCosmeticPct: 0,
    globalPackagePct: 0,
    overrides: {},
  },

  channels: {
    announcements: '',
    events: '',
    agenda: '',
    gallery: '',
    welcome: '',
    greeting: '',
    goodbye: '',
    boostHighlight: '',
    levelUp: '',
    tierUp: '',
    questNotify: '',
    guildRegistration: '',
    botLogs: '',
  },
  roles: {
    Primodial: '',
    Titan: '',
    Olimpus: '',
    Demigod: '',
  },
  availableChannels: [],
  availableVoiceChannels: [],
  availableCategories: [],
  availableRoles: [],
  availableEmojis: [],
  staffEmojis: [],
  updatedBy: 'System',
  updatedAt: null,
};

export const SEED_STAFF = [];
export const SEED_LEADERBOARD = [];
export const SEED_EVENTS = [];
export const SEED_AGENDA = [];
export const SEED_ANNOUNCEMENTS = [];
export const SEED_GALLERY = [];
export const SEED_GAMES_CONNECTIONS = [];
export const INITIAL_ACTIVITY_STATS = buildInitialActivityStats();
export const SEED_TITLES = [];
export const SEED_QUESTS = [];
export const SEED_ADVENTURERS = [];
export const SEED_REPUTATION_LOGS = [];
