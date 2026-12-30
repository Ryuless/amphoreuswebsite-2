import { ActionRowBuilder, AttachmentBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } from 'discord.js';
import { getPublicSiteUrl, isPublicDiscordUrl } from '../botConfigStore.js';
import {
  extractComponentLabelAndEmoji,
  registerEmojiClient,
  resolveBotEmojiText,
  resolveBotPlainEmojiText,
} from './emojiResolver.js';

export const EMBED_COLORS = {
  GOLD: 0xd9ae5f,
  LAUREL: 0x48c78e,
  COBALT: 0x6aa6e8,
  TERRACOTTA: 0xe66e5e,
  BRONZE: 0xa46e26,
  OBSIDIAN: 0x7c5cdb,
  BOOST: 0xe384c8,
  SLATE: 0x6e7687,
};

export const TIER_CRESTS = {
  Primodial: { numeral: 'I', label: 'I · PRIMODIAL', marker: '◆' },
  Titan: { numeral: 'II', label: 'II · TITAN', marker: '◆' },
  Olimpus: { numeral: 'III', label: 'III · OLIMPUS', marker: '◆' },
  Demigod: { numeral: 'IV', label: 'IV · DEMIGOD', marker: '◆' },
  Mortal: { numeral: 'V', label: 'V · MORTAL', marker: '◇' },
};

export function filterPublicUrl(rawUrl) {
  return isPublicDiscordUrl(rawUrl) ? String(rawUrl) : null;
}

/**
 * Converts either a public HTTP(S) image URL or a stored base64 Data URL (`data:image/...;base64,...`)
 * into Discord Embed image input + AttachmentBuilder files if needed.
 */
export function prepareDiscordMedia(rawUrl, filePrefix = 'amphoreus-media') {
  const clean = String(rawUrl || '').trim();
  if (!clean) {
    return { imageUrl: null, files: [], isDataUpload: false };
  }
  const dataMatch = clean.match(/^data:image\/(png|jpeg|jpg|webp|gif);base64,([A-Za-z0-9+/=]+)$/i);
  if (dataMatch) {
    try {
      const extRaw = dataMatch[1].toLowerCase();
      const ext = extRaw === 'jpeg' ? 'jpg' : extRaw;
      const buf = Buffer.from(dataMatch[2], 'base64');
      if (buf.length > 0 && buf.length <= 7.5 * 1024 * 1024) {
        const safePrefix = String(filePrefix || 'amphoreus-media').replace(/[^a-z0-9_-]/gi, '') || 'media';
        const fileName = `${safePrefix}.${ext}`;
        return {
          imageUrl: `attachment://${fileName}`,
          files: [new AttachmentBuilder(buf, { name: fileName })],
          isDataUpload: true,
        };
      }
    } catch {
      return { imageUrl: null, files: [], isDataUpload: true };
    }
  }
  const pub = filterPublicUrl(clean);
  return { imageUrl: pub, files: [], isDataUpload: false };
}

export const DISCORD_LOGO_PATH = '/amphoreus-bot-icon.png';

let runtimeEmbedClient = null;
const hostedLogoState = {
  url: '',
  ok: false,
  checkedAt: 0,
  inFlight: null,
};

function getBotAvatarFallbackUrl() {
  const raw = runtimeEmbedClient?.user?.displayAvatarURL?.({
    extension: 'png',
    size: 512,
  });
  return isPublicDiscordUrl(raw) ? String(raw) : null;
}

/**
 * Probes whether the hosted Discord embed icon returns an actual image (rejects SPA text/html fallbacks).
 */
function probeHostedLogo(targetUrl) {
  if (!targetUrl) return Promise.resolve(false);
  if (hostedLogoState.inFlight && hostedLogoState.url === targetUrl) {
    return hostedLogoState.inFlight;
  }

  hostedLogoState.url = targetUrl;
  hostedLogoState.checkedAt = Date.now();
  const pending = fetch(targetUrl, {
    method: 'HEAD',
    signal: AbortSignal.timeout(4000),
  })
    .then((res) => {
      const contentType = String(res?.headers?.get('content-type') || '').toLowerCase();
      const isImage = Boolean(res?.ok && contentType.startsWith('image/'));
      if (hostedLogoState.url === targetUrl) {
        hostedLogoState.ok = isImage;
        hostedLogoState.checkedAt = Date.now();
      }
      return isImage;
    })
    .catch(() => {
      if (hostedLogoState.url === targetUrl) {
        hostedLogoState.ok = false;
        hostedLogoState.checkedAt = Date.now();
      }
      return false;
    })
    .finally(() => {
      if (hostedLogoState.inFlight === pending) {
        hostedLogoState.inFlight = null;
      }
    });

  hostedLogoState.inFlight = pending;
  return pending;
}

/**
 * Registers the active Discord client so embed icons fall back cleanly to its CDN avatar before Vercel deploys.
 */
export function registerEmbedBrandClient(client) {
  runtimeEmbedClient = client || null;
  registerEmojiClient(client || null);
  const publicUrl = getPublicSiteUrl();
  if (publicUrl) {
    return probeHostedLogo(`${publicUrl}${DISCORD_LOGO_PATH}`);
  }
  return Promise.resolve(false);
}

export function getPublicLogoUrl() {
  const publicUrl = getPublicSiteUrl();
  const hostedUrl = publicUrl ? `${publicUrl}${DISCORD_LOGO_PATH}` : null;
  const avatarFallback = getBotAvatarFallbackUrl();

  if (!hostedUrl) {
    return avatarFallback;
  }

  if (hostedLogoState.url !== hostedUrl) {
    hostedLogoState.url = hostedUrl;
    hostedLogoState.ok = false;
    hostedLogoState.checkedAt = 0;
  }

  if (hostedLogoState.ok || !runtimeEmbedClient) {
    return hostedUrl;
  }

  // Re-probe at most once per minute until the static PNG is reachable on Vercel.
  if (!hostedLogoState.inFlight && Date.now() - hostedLogoState.checkedAt > 60_000) {
    void probeHostedLogo(hostedUrl);
  }

  if (avatarFallback) {
    return avatarFallback;
  }

  return hostedLogoState.checkedAt === 0 ? hostedUrl : null;
}

export function formatTierCrest(tier = 'Mortal', hasGodRole = false) {
  const key = Object.keys(TIER_CRESTS).find(
    (t) => t.toLowerCase() === String(tier || 'Mortal').toLowerCase()
  );
  const meta = TIER_CRESTS[key || 'Mortal'];
  return hasGodRole && key && key !== 'Mortal'
    ? `${meta.marker} GOD · ${meta.label}`
    : `${meta.marker} ${meta.label}`;
}

export function buildMeterBar(percent, width = 10) {
  const clamped = Math.max(0, Math.min(100, Math.round(Number(percent) || 0)));
  const filled = Math.round((clamped / 100) * width);
  const empty = Math.max(0, width - filled);
  return `\`${'▰'.repeat(filled)}${'▱'.repeat(empty)}\` **${clamped}%**`;
}

export function buildSplitBar(leftVal = 0, rightVal = 0, width = 12) {
  const l = Math.max(0, Number(leftVal) || 0);
  const r = Math.max(0, Number(rightVal) || 0);
  const sum = l + r;
  if (sum <= 0) {
    return `\`${'▱'.repeat(width)}\` **0% / 0%**`;
  }
  const leftPct = Math.round((l / sum) * 100);
  const rightPct = 100 - leftPct;
  const filled = Math.max(l > 0 ? 1 : 0, Math.min(width - (r > 0 ? 1 : 0), Math.round((l / sum) * width)));
  const empty = Math.max(0, width - filled);
  return `\`${'▰'.repeat(filled)}${'▱'.repeat(empty)}\` **${leftPct}%** Chat · **${rightPct}%** Voice`;
}

export function buildReputationSpectrum(rep = 0) {
  const clamped = Math.max(-1000, Math.min(1000, Math.round(Number(rep) || 0)));
  const ratio = (clamped + 1000) / 2000;
  const slots = 11;
  const pos = Math.min(slots - 1, Math.max(0, Math.round(ratio * (slots - 1))));
  const chars = Array.from({ length: slots }, (_, idx) => {
    if (idx === pos) return '◆';
    if (idx === 5) return '┃';
    return '▱';
  });
  return `\`[${chars.join('')}]\``;
}

export function formatLevelProgress(xp = 0, level = 1) {
  const safeXp = Math.max(0, Number(xp) || 0);
  const lvl = Math.max(1, Number(level) || 1);
  const curBase = Math.pow(lvl - 1, 2) * 25;
  const nextBase = Math.pow(lvl, 2) * 25;
  const span = Math.max(25, nextBase - curBase);
  const gained = Math.max(0, safeXp - curBase);
  const pct = Math.min(100, Math.round((gained / span) * 100));
  return {
    pct,
    bar: buildMeterBar(pct, 10),
    nextTotalXp: nextBase,
  };
}

export function applyEmbedSiteMeta(embed, footerText, { pagePath = '', withThumbnail = false } = {}) {
  const publicUrl = getPublicSiteUrl();
  const logoUrl = getPublicLogoUrl();

  if (publicUrl && pagePath !== null) {
    const cleanPath = String(pagePath || '').replace(/^\/+|\/+$/g, '');
    const target = cleanPath ? `${publicUrl}/${cleanPath}` : publicUrl;
    embed.setURL(target);
  }

  if (withThumbnail && logoUrl) {
    embed.setThumbnail(logoUrl);
  }

  if (footerText) {
    embed.setFooter(logoUrl ? { text: footerText, iconURL: logoUrl } : { text: footerText });
  }

  return embed;
}

export function buildWebLinkRow(links = [], emojiOpts = {}) {
  const publicUrl = getPublicSiteUrl();
  if (!publicUrl) return null;
  const buttons = links.slice(0, 5).map(({ label, pagePath = '', emoji = null }) => {
    const cleanPath = String(pagePath || '').replace(/^\/+|\/+$/g, '');
    const url = cleanPath ? `${publicUrl}/${cleanPath}` : publicUrl;
    const resolvedBtn = extractComponentLabelAndEmoji(label, emoji, emojiOpts);
    const btn = new ButtonBuilder().setLabel(resolvedBtn.label).setStyle(ButtonStyle.Link).setURL(url);
    if (resolvedBtn.emoji) {
      btn.setEmoji(resolvedBtn.emoji);
    }
    return btn;
  });
  return buttons.length > 0 ? new ActionRowBuilder().addComponents(...buttons) : null;
}

export function createAmphoreusEmbed({
  section = 'Oracle',
  title,
  description,
  color = EMBED_COLORS.GOLD,
  fields = [],
  thumbnailUrl = null,
  imageUrl = null,
  authorName = null,
  authorIconUrl = null,
  footerText = 'Amphoreus Universe · MongoDB Synchronized',
  pagePath = '',
  withLogoThumbnail = false,
  timestamp = true,
  guild = null,
} = {}) {
  const logoUrl = getPublicLogoUrl();
  const embed = new EmbedBuilder().setColor(color);
  const emojiOpts = { guild };

  const rawAuthorName = authorName || `AMPHOREUS UNIVERSE · ${String(section).toUpperCase()}`;
  const resolvedAuthorName = resolveBotPlainEmojiText(rawAuthorName, emojiOpts).slice(0, 256);
  const safeAuthorIcon = filterPublicUrl(authorIconUrl) || logoUrl;
  embed.setAuthor(safeAuthorIcon ? { name: resolvedAuthorName, iconURL: safeAuthorIcon } : { name: resolvedAuthorName });

  if (title) {
    const resolvedTitle = resolveBotEmojiText(title, emojiOpts);
    if (resolvedTitle) embed.setTitle(resolvedTitle.slice(0, 256));
  }
  if (description) {
    const resolvedDesc = resolveBotEmojiText(description, emojiOpts);
    if (resolvedDesc) embed.setDescription(resolvedDesc.slice(0, 4096));
  }
  if (Array.isArray(fields) && fields.length > 0) {
    const resolvedFields = fields.slice(0, 25).map((f) => ({
      ...f,
      name: (resolveBotEmojiText(f?.name, emojiOpts) || '\u200b').slice(0, 256),
      value: (resolveBotEmojiText(f?.value, emojiOpts) || '\u200b').slice(0, 1024),
    }));
    embed.addFields(resolvedFields);
  }

  const resolvedFooter = footerText ? resolveBotPlainEmojiText(footerText, emojiOpts).slice(0, 2048) : '';

  const safeThumb = filterPublicUrl(thumbnailUrl);
  if (safeThumb) {
    embed.setThumbnail(safeThumb);
  }

  const safeImg = String(imageUrl || '').startsWith('attachment://')
    ? String(imageUrl)
    : filterPublicUrl(imageUrl);
  if (safeImg) {
    embed.setImage(safeImg);
  }

  if (timestamp) {
    embed.setTimestamp();
  }

  return applyEmbedSiteMeta(embed, resolvedFooter, {
    pagePath,
    withThumbnail: Boolean(withLogoThumbnail && !safeThumb),
  });
}

export function buildNoticeEmbed({
  section = 'Notice',
  title,
  description,
  fields = [],
  color = EMBED_COLORS.GOLD,
  pagePath = null,
  footerText = 'Amphoreus Universe · Sanctuary Notice',
} = {}) {
  return createAmphoreusEmbed({
    section,
    title,
    description,
    color,
    fields,
    pagePath,
    footerText,
  });
}

export function buildSuccessEmbed({
  section = 'Confirmed',
  title,
  description,
  fields = [],
  pagePath = '',
  footerText = 'Amphoreus Universe · Action Recorded',
} = {}) {
  return createAmphoreusEmbed({
    section,
    title,
    description,
    color: EMBED_COLORS.LAUREL,
    fields,
    pagePath,
    footerText,
  });
}

export function buildDeniedEmbed({
  section = 'Access Restricted',
  title = 'Akses Ditolak',
  description,
  hint = '',
  pagePath = null,
} = {}) {
  const body = hint ? `${description}\n\n**Tindakan:** ${hint}` : description;
  return createAmphoreusEmbed({
    section,
    title,
    description: body,
    color: EMBED_COLORS.TERRACOTTA,
    pagePath,
    footerText: 'Amphoreus Universe · Council Security',
  });
}
