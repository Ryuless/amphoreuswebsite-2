import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } from 'discord.js';
import { getPublicSiteUrl, isPublicDiscordUrl } from '../db.js';

export const RPG_COLORS = {
  GOLD: 0xd9ae5f,
  LAUREL: 0x48c78e,
  COBALT: 0x6aa6e8,
  TERRACOTTA: 0xe66e5e,
  OBSIDIAN: 0x7c5cdb,
  MYTHIC: 0xe384c8,
  BRONZE: 0xa46e26,
  SLATE: 0x6e7687,
};

export const RARITY_COLORS = {
  Common: RPG_COLORS.SLATE,
  Uncommon: RPG_COLORS.LAUREL,
  Rare: RPG_COLORS.COBALT,
  Epic: RPG_COLORS.OBSIDIAN,
  Legendary: RPG_COLORS.GOLD,
  Mythic: RPG_COLORS.TERRACOTTA,
  Celestial: RPG_COLORS.MYTHIC,
};

export const DISCORD_LOGO_PATH = '/amphoreus-bot-icon.png';

let runtimeClient = null;
const hostedLogoState = { url: '', ok: false, checkedAt: 0, inFlight: null };

function getBotAvatarFallbackUrl() {
  const raw = runtimeClient?.user?.displayAvatarURL?.({
    extension: 'png',
    size: 512,
  });
  return isPublicDiscordUrl(raw) ? String(raw) : null;
}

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
      const ct = String(res?.headers?.get('content-type') || '').toLowerCase();
      const ok = Boolean(res?.ok && ct.startsWith('image/'));
      if (hostedLogoState.url === targetUrl) {
        hostedLogoState.ok = ok;
        hostedLogoState.checkedAt = Date.now();
      }
      return ok;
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

export function registerGameEmbedClient(client) {
  runtimeClient = client || null;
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

  if (!hostedUrl) return avatarFallback;

  if (hostedLogoState.url !== hostedUrl) {
    hostedLogoState.url = hostedUrl;
    hostedLogoState.ok = false;
    hostedLogoState.checkedAt = 0;
  }

  if (hostedLogoState.ok || !runtimeClient) return hostedUrl;

  if (!hostedLogoState.inFlight && Date.now() - hostedLogoState.checkedAt > 60_000) {
    void probeHostedLogo(hostedUrl);
  }

  return avatarFallback || (hostedLogoState.checkedAt === 0 ? hostedUrl : null);
}

export function filterPublicUrl(rawUrl) {
  return isPublicDiscordUrl(rawUrl) ? String(rawUrl) : null;
}

export function buildBar(current = 0, max = 100, width = 10) {
  const safeMax = Math.max(1, Number(max) || 1);
  const safeCur = Math.max(0, Number(current) || 0);
  const pct = Math.max(0, Math.min(100, Math.round((safeCur / safeMax) * 100)));
  const filled = Math.round((pct / 100) * width);
  const empty = Math.max(0, width - filled);
  return `\`${'▰'.repeat(filled)}${'▱'.repeat(empty)}\``;
}

export function formatDurationCompact(ms = 0) {
  const sec = Math.max(0, Math.ceil(ms / 1000));
  if (sec < 60) return `${sec}d`;
  const mins = Math.floor(sec / 60);
  const remSec = sec % 60;
  if (mins < 60) return remSec > 0 ? `${mins}m ${remSec}d` : `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const remMin = mins % 60;
  return remMin > 0 ? `${hrs}j ${remMin}m` : `${hrs}j`;
}

export function formatRarityTag(rarity = 'Common') {
  const map = {
    Common: '[COMMON]',
    Uncommon: '[UNCOMMON]',
    Rare: '[RARE]',
    Epic: '[EPIC]',
    Legendary: '[LEGENDARY]',
    Mythic: '[MYTHIC]',
    Celestial: '[CELESTIAL]',
  };
  return map[rarity] || `[${String(rarity).toUpperCase()}]`;
}

export function buildWebLinkRow(links = []) {
  const publicUrl = getPublicSiteUrl();
  if (!publicUrl) return null;
  const buttons = links.slice(0, 5).map(({ label, pagePath = '' }) => {
    const clean = String(pagePath || '').replace(/^\/+|\/+$/g, '');
    const url = clean ? `${publicUrl}/${clean}` : publicUrl;
    return new ButtonBuilder().setLabel(label).setStyle(ButtonStyle.Link).setURL(url);
  });
  return buttons.length > 0 ? new ActionRowBuilder().addComponents(...buttons) : null;
}

export function createRpgEmbed({
  section = 'Isekai Realm',
  title,
  description,
  color = RPG_COLORS.GOLD,
  fields = [],
  thumbnailUrl = null,
  imageUrl = null,
  authorName = null,
  authorIconUrl = null,
  footerText = 'Amphoreus Isekai Chronicles · Shared Wallet & EXP',
  pagePath = 'guild',
  withLogoThumbnail = false,
  timestamp = true,
} = {}) {
  const publicUrl = getPublicSiteUrl();
  const logoUrl = getPublicLogoUrl();
  const embed = new EmbedBuilder().setColor(color);

  const resolvedAuthor = authorName || `AMPHOREUS ISEKAI · ${String(section).toUpperCase()}`;
  const safeAuthorIcon = filterPublicUrl(authorIconUrl) || logoUrl;
  embed.setAuthor(
    safeAuthorIcon ? { name: resolvedAuthor, iconURL: safeAuthorIcon } : { name: resolvedAuthor }
  );

  if (title) embed.setTitle(String(title).slice(0, 256));
  if (description) embed.setDescription(String(description).slice(0, 4096));
  if (Array.isArray(fields) && fields.length > 0) {
    embed.addFields(fields.slice(0, 25));
  }

  const safeThumb = filterPublicUrl(thumbnailUrl);
  if (safeThumb) {
    embed.setThumbnail(safeThumb);
  } else if (withLogoThumbnail && logoUrl) {
    embed.setThumbnail(logoUrl);
  }

  const safeImg = filterPublicUrl(imageUrl);
  if (safeImg) embed.setImage(safeImg);

  if (publicUrl && pagePath !== null) {
    const clean = String(pagePath || '').replace(/^\/+|\/+$/g, '');
    embed.setURL(clean ? `${publicUrl}/${clean}` : publicUrl);
  }

  if (footerText) {
    embed.setFooter(logoUrl ? { text: footerText, iconURL: logoUrl } : { text: footerText });
  }
  if (timestamp) embed.setTimestamp();
  return embed;
}
