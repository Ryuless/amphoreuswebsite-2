import { stripDiscordEmoji } from '../utils/discordAuth';

export const STANDARD_DISCORD_EMOJI_MAP = {
  check: '✅',
  white_check_mark: '✅',
  heavy_check_mark: '✔️',
  x: '❌',
  cross_mark: '❌',
  warning: '⚠️',
  info: 'ℹ️',
  question: '❓',
  exclamation: '❗',
  fire: '🔥',
  flame: '🔥',
  sparkles: '✨',
  star: '⭐',
  star2: '🌟',
  crown: '👑',
  gem: '💎',
  diamond: '💎',
  coin: '🪙',
  coins: '🪙',
  moneybag: '💰',
  trophy: '🏆',
  medal: '🏅',
  military_medal: '🎖️',
  ribbon: '🎗️',
  shield: '🛡️',
  sword: '⚔️',
  swords: '⚔️',
  crossed_swords: '⚔️',
  bow_and_arrow: '🏹',
  magic_wand: '🪄',
  crystal_ball: '🔮',
  scroll: '📜',
  book: '📖',
  books: '📚',
  bookmark: '🔖',
  bell: '🔔',
  mega: '📣',
  megaphone: '📢',
  loudspeaker: '📢',
  tada: '🎉',
  party: '🥳',
  confetti_ball: '🎊',
  gift: '🎁',
  wave: '👋',
  clap: '👏',
  raised_hands: '🙌',
  pray: '🙏',
  muscle: '💪',
  heart: '❤️',
  red_heart: '❤️',
  orange_heart: '🧡',
  yellow_heart: '💛',
  green_heart: '💚',
  blue_heart: '💙',
  purple_heart: '💜',
  white_heart: '🤍',
  rocket: '🚀',
  zap: '⚡',
  100: '💯',
  calendar: '📅',
  date: '📅',
  clock: '🕒',
  hourglass: '⏳',
  alarm_clock: '⏰',
  frame_photo: '🖼️',
  camera: '📷',
  art: '🎨',
  musical_note: '🎵',
  notes: '🎶',
  microphone: '🎙️',
  speech_balloon: '💬',
  eyes: '👀',
  lock: '🔒',
  unlock: '🔓',
  key: '🔑',
  compass: '🧭',
  map: '🗺️',
  pushpin: '📌',
  round_pushpin: '📍',
  link: '🔗',
  busts_in_silhouette: '👥',
  robot: '🤖',
  globe_with_meridians: '🌐',
  crescent_moon: '🌙',
  sun: '☀️',
  sunny: '☀️',
  rainbow: '🌈',
  dragon: '🐉',
  phoenix: '🐦‍🔥',
};

export const QUICK_STANDARD_EMOJIS = [
  { name: 'fire', unicode: '🔥' },
  { name: 'sparkles', unicode: '✨' },
  { name: 'crown', unicode: '👑' },
  { name: 'crossed_swords', unicode: '⚔️' },
  { name: 'shield', unicode: '🛡️' },
  { name: 'tada', unicode: '🎉' },
  { name: 'gem', unicode: '💎' },
  { name: 'trophy', unicode: '🏆' },
  { name: 'scroll', unicode: '📜' },
  { name: 'bell', unicode: '🔔' },
  { name: 'speech_balloon', unicode: '💬' },
  { name: 'heart', unicode: '❤️' },
  { name: 'star2', unicode: '🌟' },
  { name: 'rocket', unicode: '🚀' },
  { name: 'white_check_mark', unicode: '✅' },
  { name: 'warning', unicode: '⚠️' },
];

export function resolveClientEmojiToken(rawToken, { availableEmojis = [], staffEmojis = [] } = {}) {
  const trimmed = String(rawToken || '').trim();
  if (!trimmed) return null;
  if (/^<a?:[a-zA-Z0-9_]+:\d{17,22}>$/.test(trimmed)) return trimmed;

  const cleanKey = trimmed.replace(/^\{(?:emoji:|:)?/i, '').replace(/:?\}$/, '').replace(/^:|:$/g, '').trim();
  const lower = cleanKey.toLowerCase();
  const norm = lower.replace(/[^a-z0-9_+-]+/g, '');
  if (!cleanKey) return null;

  const matchInList = (list = []) => {
    const exact = list.find(
      (item) =>
        item &&
        (String(item.name || '').toLowerCase() === lower ||
          (item.alias && String(item.alias).toLowerCase() === lower) ||
          String(item.id || '') === cleanKey)
    );
    if (exact) return exact;
    if (!norm) return null;
    return list.find(
      (item) =>
        item &&
        (String(item.name || '').toLowerCase().replace(/[^a-z0-9_+-]+/g, '') === norm ||
          (item.alias && String(item.alias).toLowerCase().replace(/[^a-z0-9_+-]+/g, '') === norm))
    );
  };

  const staffHit = matchInList(staffEmojis);
  if (staffHit) {
    return staffHit.mention || staffHit.emoji || staffHit.unicode || null;
  }

  const syncedHit = matchInList(availableEmojis);
  if (syncedHit) {
    return syncedHit.mention || (syncedHit.id ? `<${syncedHit.animated ? 'a' : ''}:${syncedHit.name || 'emoji'}:${syncedHit.id}>` : null);
  }

  return STANDARD_DISCORD_EMOJI_MAP[lower] || STANDARD_DISCORD_EMOJI_MAP[norm] || null;
}

const CONTEXT_SPECIFIC_GROUPS = {
  welcome: {
    id: 'welcome-special',
    label: 'Khusus Welcome',
    items: [
      { token: '{citizenNumber}', desc: 'Nomor urut citizen (#128)' },
      { token: '{accountType}', desc: 'Deteksi akun: MEMBER MANUSIA / AKUN BOT' },
      { token: '{accountAge}', desc: 'Umur akun Discord member' },
      { token: '{createdAt}', desc: 'Tanggal pembuatan akun Discord' },
    ],
  },
  greeting: {
    id: 'greeting-special',
    label: 'Khusus Bot Sapaan',
    items: [
      { token: '{citizenNumber}', desc: 'Nomor urut member (#128)' },
      { token: '{accountType}', desc: 'Deteksi akun: MEMBER MANUSIA / AKUN BOT' },
      { token: '{accountAge}', desc: 'Umur akun Discord member' },
      { token: '{createdAt}', desc: 'Tanggal pembuatan akun Discord' },
      { token: '{welcomeChannel}', desc: 'Mention channel Welcome formal' },
    ],
  },
  goodbye: {
    id: 'goodbye-special',
    label: 'Khusus Goodbye',
    items: [
      { token: '{stayDuration}', desc: 'Lama berada di server sebelum keluar' },
      { token: '{joinedAt}', desc: 'Tanggal awal bergabung ke server' },
      { token: '{accountType}', desc: 'Deteksi akun: MEMBER MANUSIA / AKUN BOT' },
      { token: '{accountAge}', desc: 'Umur akun Discord' },
    ],
  },
  boost: {
    id: 'boost-special',
    label: 'Khusus Boost',
    items: [
      { token: '{roleOrder}', desc: 'Status booster (GOD Staff / Member Booster)' },
      { token: '{boostCount}', desc: 'Total Server Boost aktif saat ini' },
      { token: '{boostTier}', desc: 'Level Boost server (0 - 3)' },
      { token: '{bonusXp}', desc: 'Bonus XP otomatis untuk booster' },
    ],
  },
  levelUp: {
    id: 'level-special',
    label: 'Khusus Naik Level',
    items: [
      { token: '{oldLevel}', desc: 'Level sebelum naik' },
      { token: '{newLevel}', desc: 'Level baru yang dicapai' },
      { token: '{levelGain}', desc: 'Jumlah kenaikan level (+1)' },
      { token: '{totalXp}', desc: 'Total XP saat ini' },
      { token: '{nextLevelXp}', desc: 'Target XP level berikutnya' },
      { token: '{source}', desc: 'Sumber XP (Chat #channel / Voice / Quest)' },
    ],
  },
  tierUp: {
    id: 'tier-special',
    label: 'Khusus Naik Tier',
    items: [
      { token: '{tierKind}', desc: 'Jenis tier (Guild Rank / GOD Hierarchy / Reputation)' },
      { token: '{oldTier}', desc: 'Tier atau rank sebelumnya' },
      { token: '{newTier}', desc: 'Tier atau rank baru' },
      { token: '{note}', desc: 'Catatan verifikasi dari Dewan GOD / sistem' },
    ],
  },
  chatDm: {
    id: 'dm-special',
    label: 'Khusus Live Chat DM',
    items: [
      { token: '{receiver}', desc: 'Nama penerima notifikasi DM' },
      { token: '{sender}', desc: 'Nama pengirim pesan Live Chat' },
      { token: '{senderTag}', desc: 'Handle pengirim (@username)' },
      { token: '{senderTier}', desc: 'Hierarki pengirim (Primodial - Mortal)' },
      { token: '{preview}', desc: 'Cuplikan isi pesan (sesuai privasi)' },
    ],
  },
};

const SHARED_VARIABLE_GROUPS = [
  {
    id: 'channel-category',
    label: 'Channel & Category',
    items: [
      { token: '{channel}', desc: 'Mention channel aktif/tujuan (#channel)' },
      { token: '{channelName}', desc: 'Nama channel dengan # (#general)' },
      { token: '{channelRawName}', desc: 'Nama channel tanpa tanda #' },
      { token: '{channelId}', desc: 'ID Discord channel tersebut' },
      { token: '{channelTopic}', desc: 'Topik / deskripsi channel Discord' },
      { token: '{channelType}', desc: 'Tipe channel (Text / Voice / Thread / Forum)' },
      { token: '{category}', desc: 'Nama Category induk dari channel' },
      { token: '{categoryName}', desc: 'Alias nama Category induk' },
      { token: '{categoryId}', desc: 'ID Category induk channel' },
      { token: '{targetChannel}', desc: 'Mention channel tempat pesan dikirim' },
      { token: '{targetCategory}', desc: 'Category dari channel tempat pesan dikirim' },
    ],
  },
  {
    id: 'bot-channels',
    label: 'Pintasan Channel Bot',
    items: [
      { token: '{welcomeChannel}', desc: 'Mention channel Welcome' },
      { token: '{greetingChannel}', desc: 'Mention channel Bot Sapaan' },
      { token: '{goodbyeChannel}', desc: 'Mention channel Goodbye' },
      { token: '{boostChannel}', desc: 'Mention channel Boost Highlight' },
      { token: '{levelChannel}', desc: 'Mention channel Naik Level' },
      { token: '{tierChannel}', desc: 'Mention channel Naik Tier' },
      { token: '{announcementsChannel}', desc: 'Mention channel Annocement' },
      { token: '{eventsChannel}', desc: 'Mention channel Event' },
      { token: '{agendaChannel}', desc: 'Mention channel Agenda' },
      { token: '{galleryChannel}', desc: 'Mention channel Galery' },
    ],
  },
  {
    id: 'user-identity',
    label: 'Member & Identitas',
    items: [
      { token: '{user}', desc: 'Tag / Mention member (@user)' },
      { token: '{username}', desc: 'Nama tampilan di server' },
      { token: '{displayName}', desc: 'Display name / nickname server' },
      { token: '{handle}', desc: 'Username Discord asli' },
      { token: '{userTag}', desc: 'Handle Discord (@username)' },
      { token: '{userId}', desc: 'Discord User ID' },
      { token: '{joinedAt}', desc: 'Tanggal join server' },
      { token: '{createdAt}', desc: 'Tanggal akun dibuat' },
      { token: '{accountAge}', desc: 'Umur akun Discord' },
    ],
  },
  {
    id: 'progression',
    label: 'Progres, Rank & Reputasi',
    items: [
      { token: '{level}', desc: 'Level EXP user saat ini' },
      { token: '{xp}', desc: 'Total XP user saat ini' },
      { token: '{guildRank}', desc: 'Rank Adventurer Guild (Rank F - SSS)' },
      { token: '{rep}', desc: 'Skor reputasi (+75 / -20)' },
      { token: '{repTier}', desc: 'Tier reputasi (Sanctified - Abyssal)' },
      { token: '{tier}', desc: 'Hierarki GOD / Mortal' },
    ],
  },
  {
    id: 'server-stats',
    label: 'Server & Statistik',
    items: [
      { token: '{server}', desc: 'Nama server Discord' },
      { token: '{serverId}', desc: 'Discord Guild ID' },
      { token: '{memberCount}', desc: 'Total member (Human + Bot)' },
      { token: '{humanCount}', desc: 'Total member manusia' },
      { token: '{botCount}', desc: 'Total akun bot' },
      { token: '{onlineCount}', desc: 'Member manusia yang sedang online' },
      { token: '{boostCount}', desc: 'Total Server Boost aktif' },
      { token: '{boostTier}', desc: 'Level Server Boost' },
      { token: '{website}', desc: 'URL website komunitas' },
    ],
  },
  {
    id: 'time-date',
    label: 'Waktu & Tanggal',
    items: [
      { token: '{date}', desc: 'Tanggal hari ini (WIB)' },
      { token: '{time}', desc: 'Jam saat ini (HH:MM WIB)' },
      { token: '{day}', desc: 'Nama hari (Senin - Minggu)' },
      { token: '{timestamp}', desc: 'Tanggal & jam dinamis Discord (<t:...:F>)' },
      { token: '{relativeTime}', desc: 'Waktu relatif Discord (<t:...:R>)' },
    ],
  },
];

export const QUICK_VARIABLES_BY_CONTEXT = {
  welcome: ['{user}', '{channel}', '{category}', '{announcementsChannel}', '{server}', '{humanCount}', '{accountAge}', '{date}'],
  greeting: ['{user}', '{channel}', '{category}', '{welcomeChannel}', '{server}', '{humanCount}', '{accountAge}', '{date}'],
  goodbye: ['{username}', '{channel}', '{category}', '{stayDuration}', '{server}', '{humanCount}', '{accountType}', '{date}'],
  boost: ['{user}', '{channel}', '{category}', '{roleOrder}', '{boostCount}', '{boostTier}', '{bonusXp}', '{server}'],
  levelUp: ['{user}', '{channel}', '{category}', '{oldLevel}', '{newLevel}', '{totalXp}', '{source}', '{date}'],
  tierUp: ['{user}', '{channel}', '{category}', '{tierKind}', '{oldTier}', '{newTier}', '{guildRank}', '{server}'],
  chatDm: ['{receiver}', '{sender}', '{senderTag}', '{senderTier}', '{server}', '{website}', '{date}', '{time}'],
};

export function getVariableGroupsForContext(contextKey = 'welcome') {
  const specific = CONTEXT_SPECIFIC_GROUPS[contextKey];
  if (contextKey === 'chatDm') {
    const filtered = SHARED_VARIABLE_GROUPS.filter((g) => g.id !== 'channel-category' && g.id !== 'user-identity');
    return [specific, ...filtered, SHARED_VARIABLE_GROUPS.find((g) => g.id === 'channel-category')].filter(Boolean);
  }
  return specific ? [specific, ...SHARED_VARIABLE_GROUPS] : SHARED_VARIABLE_GROUPS;
}

export function countVariablesForContext(contextKey = 'welcome') {
  return getVariableGroupsForContext(contextKey).reduce((acc, grp) => acc + grp.items.length, 0);
}

function normalizeKey(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
}

export function formatTemplatePreviewClient(
  template,
  {
    contextKey = 'welcome',
    botConfig = {},
    botStatus = {},
    channelId = '',
    availableChannels = [],
    availableCategories = [],
    availableEmojis = null,
    staffEmojis = null,
  } = {}
) {
  const raw = String(template || '');
  if (!raw.trim()) return '';
  const emojiCtx = {
    availableEmojis: Array.isArray(availableEmojis) ? availableEmojis : botConfig?.availableEmojis || [],
    staffEmojis: Array.isArray(staffEmojis) ? staffEmojis : botConfig?.staffEmojis || [],
  };

  const matchedChan =
    availableChannels.find((c) => c.id === String(channelId || '').trim()) ||
    availableChannels[0] ||
    null;
  const matchedCat =
    (matchedChan?.parentId && availableCategories.find((cat) => cat.id === matchedChan.parentId)) ||
    availableCategories[0] ||
    null;

  const cleanChanName = matchedChan ? stripDiscordEmoji(matchedChan.name) || matchedChan.name : 'general';
  const cleanCatName = matchedCat ? stripDiscordEmoji(matchedCat.name) || matchedCat.name : 'Agora Realm';

  const chMap = botConfig.channels || {};
  const resolveShortcut = (id, fallbackLabel) => {
    const hit = id ? availableChannels.find((c) => c.id === id) : null;
    if (hit) return `#${stripDiscordEmoji(hit.name) || hit.name}`;
    return id ? `#channel-${String(id).slice(-4)}` : `#${fallbackLabel}`;
  };

  const baseVars = {
    user: '@MemberAmphoreus',
    userMention: '@MemberAmphoreus',
    username: 'Member Amphoreus',
    displayName: 'Member Amphoreus',
    handle: 'member.amphoreus',
    userTag: '@member.amphoreus',
    userId: '1518974724607053937',
    accountType: 'MEMBER MANUSIA',
    joinedAt: '12 Agu 2026',
    createdAt: '04 Mei 2023',
    accountAge: '3 thn 7 bln',
    stayDuration: '4 bln 9 hari',
    citizenNumber: `#${botStatus.memberCount || 128}`,
    level: contextKey === 'levelUp' ? '5' : '4',
    xp: '420',
    guildRank: contextKey === 'tierUp' ? 'Rank E' : 'Rank F',
    rank: contextKey === 'tierUp' ? 'Rank E' : 'Rank F',
    rep: '+75',
    reputation: '+75',
    repTier: 'Trusted',
    tier: 'Primodial',
    roleOrder: botConfig.boostTagGodStaff !== false ? 'GOD Staff (Primodial)' : 'Member Booster',
    channel: `#${cleanChanName}`,
    channelName: `#${cleanChanName}`,
    channelRawName: cleanChanName,
    channelId: matchedChan?.id || '1518974724607053937',
    channelTopic: 'Obrolan santai & aktivitas member',
    channelType: 'Text Channel',
    category: cleanCatName,
    categoryName: cleanCatName,
    categoryId: matchedCat?.id || '1518974724607053000',
    targetChannel: `#${cleanChanName}`,
    targetCategory: cleanCatName,
    welcomeChannel: resolveShortcut(chMap.welcome, 'welcome'),
    greetingChannel: resolveShortcut(chMap.greeting, 'sapaan'),
    goodbyeChannel: resolveShortcut(chMap.goodbye, 'goodbye'),
    boostChannel: resolveShortcut(chMap.boostHighlight, 'boost'),
    levelChannel: resolveShortcut(chMap.levelUp, 'level-up'),
    tierChannel: resolveShortcut(chMap.tierUp, 'tier-up'),
    announcementsChannel: resolveShortcut(chMap.announcements, 'annocement'),
    eventsChannel: resolveShortcut(chMap.events, 'event'),
    agendaChannel: resolveShortcut(chMap.agenda, 'agenda'),
    galleryChannel: resolveShortcut(chMap.gallery, 'galery'),
    server: botConfig.activeGuildName || 'Amphoreus Universe',
    serverId: botConfig.activeGuildId || '1518974724607053937',
    memberCount: String(botStatus.memberCount || 128),
    humanCount: String(botStatus.humanCount || 119),
    botCount: String(botStatus.botCount || 9),
    onlineCount: String(botStatus.onlineCount || 34),
    boostCount: '14',
    boostTier: '3',
    bonusXp: String(botConfig.boostBonusXp ?? 500),
    website: botConfig.websiteUrl || 'https://amphoreus-site.vercel.app',
    websiteUrl: botConfig.websiteUrl || 'https://amphoreus-site.vercel.app',
    date: '21 Des 2026',
    time: '21:45 WIB',
    day: 'Senin',
    timestamp: 'Senin, 21 Des 2026 21:45',
    relativeTime: 'baru saja',
    oldLevel: '4',
    newLevel: '5',
    levelGain: '1',
    totalXp: '420',
    nextLevelXp: '650',
    source: `Chat · #${cleanChanName}`,
    tierKind: 'Adventurer Guild Rank',
    oldTier: 'Rank F (New Human)',
    newTier: 'Rank E (Copper Initiate)',
    note: 'Promosi aktif berdasarkan verifikasi Dewan GOD',
    receiver: 'Member Amphoreus',
    receiverHandle: 'member.amphoreus',
    sender: 'Chronicle Keeper',
    senderTag: '@keeper',
    senderTier: 'Primodial',
    preview: 'Halo, apakah sudah siap ikut event malam ini?',
  };

  const lowerMap = new Map(Object.entries(baseVars).map(([k, v]) => [k.toLowerCase(), v]));

  const afterTokens = raw.replace(/\{([^{}]{1,80})\}/g, (fullMatch, tokenRaw) => {
    const token = String(tokenRaw || '').trim();
    if (!token) return fullMatch;
    const lower = token.toLowerCase();
    if (lowerMap.has(lower)) {
      return String(lowerMap.get(lower));
    }
    if (/^emoji:/i.test(token) || (token.startsWith(':') && token.endsWith(':') && token.length > 2)) {
      const emojiQuery = token.replace(/^emoji:/i, '').trim();
      const resolvedEmoji = resolveClientEmojiToken(emojiQuery, emojiCtx);
      if (resolvedEmoji) return resolvedEmoji;
    }
    if (token.startsWith('#')) {
      const q = token.slice(1).trim();
      const qNorm = normalizeKey(q);
      const found = availableChannels.find(
        (c) => c.id === q || String(c.name || '').toLowerCase() === q.toLowerCase() || normalizeKey(c.name) === qNorm
      );
      if (found) return `#${stripDiscordEmoji(found.name) || found.name}`;
      return `#${q}`;
    }
    if (/^(?:cat|category):/i.test(token)) {
      const q = token.replace(/^(?:cat|category):/i, '').trim();
      const qNorm = normalizeKey(q);
      const found = availableCategories.find(
        (c) => c.id === q || String(c.name || '').toLowerCase() === q.toLowerCase() || normalizeKey(c.name) === qNorm
      );
      if (found) return stripDiscordEmoji(found.name) || found.name;
      return q;
    }
    if (token.startsWith('@') || /^role:/i.test(token)) {
      const q = token.startsWith('@') ? token.slice(1).trim() : token.replace(/^role:/i, '').trim();
      return `@${q}`;
    }
    return fullMatch;
  });

  return afterTokens.replace(
    /(https?:\/\/[^\s]+)|(<a?:[^:>\s]+:\d{17,22}>)|(<[@#t][!&]?[^>]+>)|:([a-zA-Z0-9_+-]{2,48}):/g,
    (full, url, custom, mentionOrTs, shortcode) => {
      if (url || custom || mentionOrTs || !shortcode) return full;
      const resolved = resolveClientEmojiToken(shortcode, emojiCtx);
      return resolved || full;
    }
  );
}
