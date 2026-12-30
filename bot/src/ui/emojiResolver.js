import { getActiveGuild, getBotConfig } from '../botConfigStore.js';

let runtimeEmojiClient = null;

export function registerEmojiClient(client) {
  runtimeEmojiClient = client || null;
}

export const STANDARD_DISCORD_SHORTCODES = {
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

const CUSTOM_EMOJI_EXACT_RE = /^<(a?):([a-zA-Z0-9_]+):(\d{17,22})>$/;
const SNOWFLAKE_RE = /^\d{17,22}$/;
const UNICODE_EMOJI_RE = /[\p{Extended_Pictographic}\p{Regional_Indicator}]/u;

function normalizeEmojiKey(raw = '') {
  return String(raw || '')
    .trim()
    .replace(/^:|:$/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9_+-]+/g, '');
}

function buildCustomResult(id, name, animated = false, source = 'discord', extra = {}) {
  const cleanId = String(id || '').trim();
  const cleanName = String(name || 'emoji').replace(/[^a-zA-Z0-9_]/g, '_') || 'emoji';
  const isAnim = Boolean(animated);
  return {
    kind: 'custom',
    id: cleanId,
    name: cleanName,
    animated: isAnim,
    source,
    mention: isAnim ? `<a:${cleanName}:${cleanId}>` : `<:${cleanName}:${cleanId}>`,
    url:
      extra.url ||
      `https://cdn.discordapp.com/emojis/${cleanId}.${isAnim ? 'gif' : 'png'}?size=128`,
  };
}

function findMatchingEntryInList(entries = [], queryLower, queryNorm, predicate = null) {
  for (const item of entries) {
    if (!item) continue;
    if (predicate && !predicate(item)) continue;
    const itemName = String(item.name || '').trim();
    const alias = String(item.alias || '').trim();
    if (
      itemName.toLowerCase() === queryLower ||
      (alias && alias.toLowerCase() === queryLower)
    ) {
      return item;
    }
  }
  if (!queryNorm) return null;
  for (const item of entries) {
    if (!item) continue;
    if (predicate && !predicate(item)) continue;
    const itemNorm = normalizeEmojiKey(item.name);
    const aliasNorm = normalizeEmojiKey(item.alias);
    if (itemNorm === queryNorm || (aliasNorm && aliasNorm === queryNorm)) {
      return item;
    }
  }
  return null;
}

function extractEntryFromStaffItem(item, source = 'staff') {
  if (!item) return null;
  const rawEmoji = String(item.mention || item.emoji || item.value || '').trim();
  if (rawEmoji) {
    const customMatch = rawEmoji.match(CUSTOM_EMOJI_EXACT_RE);
    if (customMatch) {
      return buildCustomResult(customMatch[3], customMatch[2], customMatch[1] === 'a', source, {
        url: item.url,
      });
    }
    if (UNICODE_EMOJI_RE.test(rawEmoji)) {
      return {
        kind: 'unicode',
        name: String(item.name || '').trim(),
        mention: rawEmoji,
        unicode: rawEmoji,
        source,
      };
    }
  }
  if (item.id && SNOWFLAKE_RE.test(String(item.id))) {
    return buildCustomResult(item.id, item.name || 'emoji', Boolean(item.animated), source, {
      url: item.url,
    });
  }
  return null;
}

/**
 * Resolves a custom Discord emoji, staff custom emoji, snowflake ID, or Unicode shortcode.
 * Returns null if the token does not correspond to a known emoji.
 */
export function lookupBotEmoji(rawToken, { guild = null, client = null, botConfig = null } = {}) {
  const trimmed = String(rawToken || '').trim();
  if (!trimmed) return null;

  const exactMatch = trimmed.match(CUSTOM_EMOJI_EXACT_RE);
  if (exactMatch) {
    return buildCustomResult(exactMatch[3], exactMatch[2], exactMatch[1] === 'a', 'discord');
  }

  const activeClient = client || runtimeEmojiClient;
  const activeGuild = guild || (activeClient ? getActiveGuild(activeClient) : null);
  const cfg = botConfig || getBotConfig();

  const staffList = Array.isArray(cfg?.staffEmojis) ? cfg.staffEmojis : [];
  const syncedList = Array.isArray(cfg?.availableEmojis) ? cfg.availableEmojis : [];

  if (SNOWFLAKE_RE.test(trimmed)) {
    const staffHit = staffList.find((item) => String(item?.id || '').trim() === trimmed);
    if (staffHit) {
      const parsed = extractEntryFromStaffItem(staffHit, 'staff');
      if (parsed) return parsed;
    }

    const guildEmoji = activeGuild?.emojis?.cache?.get(trimmed);
    if (guildEmoji) {
      return buildCustomResult(guildEmoji.id, guildEmoji.name, guildEmoji.animated, 'discord');
    }

    const appEmoji = activeClient?.application?.emojis?.cache?.get(trimmed);
    if (appEmoji) {
      return buildCustomResult(appEmoji.id, appEmoji.name, appEmoji.animated, 'app');
    }

    const globalEmoji = activeClient?.emojis?.cache?.get(trimmed);
    if (globalEmoji) {
      return buildCustomResult(globalEmoji.id, globalEmoji.name, globalEmoji.animated, 'discord');
    }

    const syncedHit = syncedList.find((item) => String(item?.id || '').trim() === trimmed);
    if (syncedHit) {
      return buildCustomResult(syncedHit.id, syncedHit.name, syncedHit.animated, syncedHit.source || 'discord', {
        url: syncedHit.url,
      });
    }

    return null;
  }

  const withoutBraces = trimmed
    .replace(/^\{(?:emoji:)?([^}]+)\}$/i, '$1')
    .trim();

  const braceExact = withoutBraces.match(CUSTOM_EMOJI_EXACT_RE);
  if (braceExact) {
    return buildCustomResult(braceExact[3], braceExact[2], braceExact[1] === 'a', 'discord');
  }

  const queryRaw = withoutBraces.replace(/^:|:$/g, '').trim();
  const queryLower = queryRaw.toLowerCase();
  const queryNorm = normalizeEmojiKey(queryRaw);

  if (!queryRaw) return null;

  // 1) Staff-configured emojis & aliases
  const staffMatch = findMatchingEntryInList(staffList, queryLower, queryNorm);
  if (staffMatch) {
    const parsed = extractEntryFromStaffItem(staffMatch, 'staff');
    if (parsed) return parsed;
  }

  // 2) Active Discord server custom emojis
  const guildEmojis = activeGuild?.emojis?.cache ? [...activeGuild.emojis.cache.values()] : [];
  const guildMatch = findMatchingEntryInList(guildEmojis, queryLower, queryNorm);
  if (guildMatch) {
    return buildCustomResult(guildMatch.id, guildMatch.name, guildMatch.animated, 'discord');
  }

  // 3) Discord Bot Application Emojis
  const appEmojis = activeClient?.application?.emojis?.cache
    ? [...activeClient.application.emojis.cache.values()]
    : [];
  const appMatch = findMatchingEntryInList(appEmojis, queryLower, queryNorm);
  if (appMatch) {
    return buildCustomResult(appMatch.id, appMatch.name, appMatch.animated, 'app');
  }

  // 4) Other Discord servers shared by this bot
  const clientEmojis = activeClient?.emojis?.cache ? [...activeClient.emojis.cache.values()] : [];
  const clientMatch = findMatchingEntryInList(clientEmojis, queryLower, queryNorm);
  if (clientMatch) {
    return buildCustomResult(clientMatch.id, clientMatch.name, clientMatch.animated, 'discord');
  }

  // 5) Persisted availableEmojis fallback from config
  const syncedMatch = findMatchingEntryInList(syncedList, queryLower, queryNorm);
  if (syncedMatch) {
    return buildCustomResult(
      syncedMatch.id,
      syncedMatch.name,
      syncedMatch.animated,
      syncedMatch.source || 'discord',
      { url: syncedMatch.url }
    );
  }

  // 6) Standard Unicode Discord shortcodes
  const unicodeFromMap =
    STANDARD_DISCORD_SHORTCODES[queryLower] || STANDARD_DISCORD_SHORTCODES[queryNorm];
  if (unicodeFromMap) {
    return {
      kind: 'unicode',
      name: queryLower,
      mention: unicodeFromMap,
      unicode: unicodeFromMap,
      source: 'unicode',
    };
  }

  // 7) Direct Unicode emoji string
  if (!/^[a-zA-Z0-9_+-]+$/.test(withoutBraces) && UNICODE_EMOJI_RE.test(withoutBraces)) {
    return {
      kind: 'unicode',
      name: '',
      mention: withoutBraces,
      unicode: withoutBraces,
      source: 'unicode',
    };
  }

  return null;
}

/**
 * Resolves custom/staff emojis, `{emoji:name}`, `{:name:}`, and `:shortcode:` tokens inside rich Discord text
 * (embed titles, descriptions, field names/values, message content) without touching URLs, mentions, or timestamps.
 */
export function resolveBotEmojiText(text, opts = {}) {
  const raw = String(text ?? '');
  if (!raw) return '';

  // Pass 1: explicit `{emoji:...}` or `{:...:}` tokens
  const afterBraces = raw.replace(/\{(?:emoji:|:)([^{}]+?)(?::)?\}/gi, (full, inner) => {
    const cleanInner = String(inner || '').trim();
    const hit = lookupBotEmoji(cleanInner, opts);
    return hit ? hit.mention : full;
  });

  // Pass 2: `:shortcode:` tokens outside URLs, custom emojis, mentions, and Discord timestamps
  return afterBraces.replace(
    /(https?:\/\/[^\s]+)|(<a?:[^:>\s]+:\d{17,22}>)|(<[@#t][!&]?[^>]+>)|:([a-zA-Z0-9_+-]{2,48}):/g,
    (full, url, existingCustom, mentionOrTs, shortcode) => {
      if (url || existingCustom || mentionOrTs) return full;
      if (!shortcode) return full;
      const hit = lookupBotEmoji(shortcode, opts);
      return hit ? hit.mention : full;
    }
  );
}

/**
 * Embed Author and Footer fields in Discord only render Unicode emojis (custom `<:name:id>` renders as raw text).
 * Resolves Unicode shortcodes cleanly and converts accidental `<a?:name:id>` tags to `:name:`.
 */
export function resolveBotPlainEmojiText(text, opts = {}) {
  const raw = String(text ?? '');
  if (!raw) return '';

  return raw
    .replace(/<a?:([a-zA-Z0-9_]+):(\d{17,22})>/g, (_m, name) => `:${name}:`)
    .replace(/\{(?:emoji:|:)([^{}]+?)(?::)?\}/gi, (full, inner) => {
      const hit = lookupBotEmoji(inner, opts);
      if (hit?.kind === 'unicode') return hit.unicode;
      return hit?.name ? `:${hit.name}:` : full;
    })
    .replace(
      /(https?:\/\/[^\s]+)|:([a-zA-Z0-9_+-]{2,48}):/g,
      (full, url, shortcode) => {
        if (url || !shortcode) return full;
        const hit = lookupBotEmoji(shortcode, opts);
        return hit?.kind === 'unicode' ? hit.unicode : full;
      }
    );
}

/**
 * Parses an emoji input into what `ButtonBuilder.setEmoji`, `StringSelectMenuOptionBuilder.setEmoji`,
 * and `message.react()` accept: either `{ id, name, animated }` for custom emojis or a Unicode string.
 */
export function parseDiscordComponentEmoji(rawInput, opts = {}) {
  if (!rawInput) return null;
  if (typeof rawInput === 'object' && rawInput.id && SNOWFLAKE_RE.test(String(rawInput.id))) {
    return {
      id: String(rawInput.id),
      name: String(rawInput.name || 'emoji'),
      animated: Boolean(rawInput.animated),
    };
  }
  const hit = lookupBotEmoji(String(rawInput), opts);
  if (!hit) {
    const trimmed = String(rawInput || '').trim();
    if (trimmed && !/[<>:\s]/.test(trimmed) && UNICODE_EMOJI_RE.test(trimmed)) {
      return trimmed;
    }
    return null;
  }
  if (hit.kind === 'custom') {
    return {
      id: hit.id,
      name: hit.name,
      animated: Boolean(hit.animated),
    };
  }
  return hit.unicode;
}

/**
 * Supports custom/staff/Discord emojis inside Button labels & explicit `emoji` specs
 * without modifying any button that has only plain text.
 */
export function extractComponentLabelAndEmoji(rawLabel, explicitEmoji = null, opts = {}) {
  const originalLabel = String(rawLabel || '').trim();
  let componentEmoji = explicitEmoji ? parseDiscordComponentEmoji(explicitEmoji, opts) : null;
  let cleanedLabel = originalLabel;

  const customTagMatch = cleanedLabel.match(/<(a?):([a-zA-Z0-9_]+):(\d{17,22})>/);
  if (customTagMatch) {
    if (!componentEmoji) {
      componentEmoji = {
        id: customTagMatch[3],
        name: customTagMatch[2],
        animated: customTagMatch[1] === 'a',
      };
    }
    cleanedLabel = cleanedLabel.replace(/<a?:[a-zA-Z0-9_]+:\d{17,22}>/g, ' ').replace(/\s+/g, ' ').trim();
  }

  const braceTagMatch = cleanedLabel.match(/\{(?:emoji:|:)([^{}]+?)(?::)?\}/i);
  if (braceTagMatch) {
    const hit = lookupBotEmoji(braceTagMatch[1], opts);
    if (hit) {
      if (!componentEmoji) {
        componentEmoji =
          hit.kind === 'custom'
            ? { id: hit.id, name: hit.name, animated: Boolean(hit.animated) }
            : hit.unicode;
      }
      cleanedLabel = cleanedLabel
        .replace(/\{(?:emoji:|:)([^{}]+?)(?::)?\}/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    }
  }

  const leadingShortcodeMatch = cleanedLabel.match(/^:([a-zA-Z0-9_+-]{2,48}):\s*(.+)$/);
  if (leadingShortcodeMatch && !componentEmoji) {
    const hit = lookupBotEmoji(leadingShortcodeMatch[1], opts);
    if (hit) {
      componentEmoji =
        hit.kind === 'custom'
          ? { id: hit.id, name: hit.name, animated: Boolean(hit.animated) }
          : hit.unicode;
      cleanedLabel = leadingShortcodeMatch[2].trim();
    }
  }

  return {
    label: (cleanedLabel || originalLabel || 'Open').slice(0, 80),
    emoji: componentEmoji,
  };
}
