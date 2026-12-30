export const UPLOAD_RETENTION_DAYS = 30;
export const UPLOAD_RETENTION_MS = UPLOAD_RETENTION_DAYS * 24 * 60 * 60 * 1000;
export const EXPIRING_MEDIA_COLLECTIONS = new Set(['announcements', 'events', 'agenda', 'gallery']);

const MAX_CONVERTED_TEXT_BYTES = 720 * 1024;
const TARGET_CONVERTED_TEXT_BYTES = 380 * 1024;
const MAX_ANIMATED_GIF_BYTES = 1000 * 1024;
const MAX_SVG_BYTES = 600 * 1024;

/**
 * Normalizes any pasted image URL/snippet (Discord CDN, Imgur, Google Drive, Dropbox, GitHub, Markdown, HTML, Data URI).
 */
export function normalizeImageLinkInput(rawInput) {
  let raw = String(rawInput || '').trim();
  if (!raw) return '';

  // Extract from HTML <img src="...">
  const htmlMatch = raw.match(/<img[^>]+src=["']([^"']+)["']/i);
  if (htmlMatch?.[1]) {
    raw = htmlMatch[1].trim();
  }

  // Extract from Markdown ![alt](url)
  const mdMatch = raw.match(/!\[[^\]]*\]\(([^)\s]+)(?:\s+["'][^"']*["'])?\)/);
  if (mdMatch?.[1]) {
    raw = mdMatch[1].trim();
  }

  // Extract from BBCode [img]url[/img]
  const bbMatch = raw.match(/\[img\](.*?)\[\/img\]/i);
  if (bbMatch?.[1]) {
    raw = bbMatch[1].trim();
  }

  // Strip surrounding angle brackets or quotes
  raw = raw.replace(/^<|>$/g, '').replace(/^["']|["']$/g, '').trim();
  if (!raw) return '';

  // Reject unsafe script schemes
  if (/^(javascript|vbscript):/i.test(raw)) {
    return '';
  }

  // Allow direct image Data URLs
  if (/^data:image\/[a-z0-9.+-]+/i.test(raw)) {
    return raw;
  }

  // Protocol-relative URL
  if (raw.startsWith('//')) {
    raw = `https:${raw}`;
  } else if (!/^[a-z][a-z0-9+.-]*:/i.test(raw)) {
    if (/^[a-z0-9.-]+\.[a-z]{2,}(?:\/|\?|#|$)/i.test(raw)) {
      raw = `https://${raw}`;
    }
  }

  try {
    const u = new URL(raw);
    const host = u.hostname.toLowerCase();

    // Google Drive file share -> direct embeddable endpoint
    if (host === 'drive.google.com' || host === 'docs.google.com') {
      const fileMatch = u.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
      const idParam = fileMatch?.[1] || u.searchParams.get('id');
      if (idParam) {
        return `https://lh3.googleusercontent.com/d/${idParam}`;
      }
    }

    // Dropbox share -> raw media
    if (host === 'www.dropbox.com' || host === 'dropbox.com') {
      u.searchParams.delete('dl');
      u.searchParams.set('raw', '1');
      return u.toString();
    }

    // GitHub blob page -> raw.githubusercontent.com
    if (host === 'github.com' && u.pathname.includes('/blob/')) {
      const parts = u.pathname.split('/blob/');
      if (parts.length === 2) {
        return `https://raw.githubusercontent.com${parts[0]}/${parts[1]}`;
      }
    }

    return u.toString();
  } catch {
    return raw;
  }
}

export function isValidImageValue(val) {
  const clean = normalizeImageLinkInput(val);
  if (!clean) return false;
  if (/^data:image\/[a-z0-9.+-]+/i.test(clean)) return true;
  if (/^https?:\/\/\S+/i.test(clean)) return true;
  if (/^\/\S+/.test(clean)) return true;
  return false;
}

export function isDataImageUrl(url) {
  return /^data:image\//i.test(String(url || '').trim());
}

export function formatByteSize(bytes) {
  const n = Math.max(0, Number(bytes) || 0);
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

function readBlobAsDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.readAsDataURL(blob);
  });
}

function loadImageElement(objectUrl) {
  return new Promise((resolve, reject) => {
    const img = new window.Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Format file gambar tidak dapat dibaca browser.'));
    img.src = objectUrl;
  });
}

/**
 * Converts a picked or dropped image File into a lightweight Base64 Data URL text string
 * suitable for storing directly in MongoDB documents and transmitting cleanly over API/Discord.
 */
export async function convertImageFileToDbText(file) {
  if (!file) throw new Error('Tidak ada file yang dipilih.');
  const fileType = String(file.type || '').toLowerCase();
  const fileName = String(file.name || 'image');
  const looksLikeImage =
    fileType.startsWith('image/') ||
    /\.(png|jpe?g|webp|gif|svg|avif|bmp|ico)$/i.test(fileName);

  if (!looksLikeImage) {
    throw new Error('File harus berupa gambar (PNG, JPG, WebP, GIF, SVG, atau AVIF).');
  }

  // Keep animated GIF or SVG intact when within database text budget
  if (fileType === 'image/gif' || /\.gif$/i.test(fileName)) {
    if (file.size <= MAX_ANIMATED_GIF_BYTES) {
      const dataUrl = await readBlobAsDataUrl(file);
      return {
        dataUrl,
        mimeType: 'image/gif',
        fileName,
        originalBytes: file.size,
        storedBytes: dataUrl.length,
        width: null,
        height: null,
      };
    }
    throw new Error(
      `File GIF terlalu besar (${formatByteSize(file.size)}). Batas GIF agar tersimpan ke database adalah 1 MB; gunakan tautan link atau kompres terlebih dahulu.`
    );
  }

  if (fileType === 'image/svg+xml' || /\.svg$/i.test(fileName)) {
    if (file.size <= MAX_SVG_BYTES) {
      const dataUrl = await readBlobAsDataUrl(file);
      return {
        dataUrl,
        mimeType: 'image/svg+xml',
        fileName,
        originalBytes: file.size,
        storedBytes: dataUrl.length,
        width: null,
        height: null,
      };
    }
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(objectUrl);
    const naturalW = Math.max(1, img.naturalWidth || img.width || 1);
    const naturalH = Math.max(1, img.naturalHeight || img.height || 1);

    const maxEdgeSteps = [1440, 1120, 880, 680];
    const qualitySteps = [0.84, 0.74, 0.62, 0.5];
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');

    if (!ctx) {
      const fallbackUrl = await readBlobAsDataUrl(file);
      if (fallbackUrl.length > MAX_CONVERTED_TEXT_BYTES) {
        throw new Error('Ukuran gambar terlalu besar untuk disimpan langsung ke database.');
      }
      return {
        dataUrl: fallbackUrl,
        mimeType: fileType || 'image/png',
        fileName,
        originalBytes: file.size,
        storedBytes: fallbackUrl.length,
        width: naturalW,
        height: naturalH,
      };
    }

    let bestDataUrl = '';
    let bestWidth = naturalW;
    let bestHeight = naturalH;

    for (const maxEdge of maxEdgeSteps) {
      const scale = Math.min(1, maxEdge / Math.max(naturalW, naturalH));
      const w = Math.max(1, Math.round(naturalW * scale));
      const h = Math.max(1, Math.round(naturalH * scale));
      canvas.width = w;
      canvas.height = h;
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);

      for (const mime of ['image/webp', 'image/jpeg']) {
        for (const q of qualitySteps) {
          const candidate = canvas.toDataURL(mime, q);
          if (!candidate.startsWith(`data:${mime}`)) continue;
          bestDataUrl = candidate;
          bestWidth = w;
          bestHeight = h;
          if (candidate.length <= TARGET_CONVERTED_TEXT_BYTES) {
            return {
              dataUrl: candidate,
              mimeType: mime,
              fileName,
              originalBytes: file.size,
              storedBytes: candidate.length,
              width: w,
              height: h,
            };
          }
        }
      }
    }

    if (bestDataUrl && bestDataUrl.length <= MAX_CONVERTED_TEXT_BYTES) {
      return {
        dataUrl: bestDataUrl,
        mimeType: bestDataUrl.startsWith('data:image/jpeg') ? 'image/jpeg' : 'image/webp',
        fileName,
        originalBytes: file.size,
        storedBytes: bestDataUrl.length,
        width: bestWidth,
        height: bestHeight,
      };
    }

    throw new Error('Ukuran gambar masih terlalu besar setelah kompresi. Gunakan gambar lebih kecil atau Link URL.');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function buildExpiryMetadata(createdAtInput) {
  const parsed = createdAtInput ? new Date(createdAtInput).getTime() : NaN;
  const createdMs = Number.isFinite(parsed) && parsed > 0 ? parsed : Date.now();
  const expiresAtMs = createdMs + UPLOAD_RETENTION_MS;
  return {
    createdAt: new Date(createdMs).toISOString(),
    expiresAt: new Date(expiresAtMs).toISOString(),
    expiresAtMs,
  };
}

export function resolveItemExpiryMs(item) {
  if (!item || typeof item !== 'object') return null;
  if (typeof item.expiresAtMs === 'number' && Number.isFinite(item.expiresAtMs) && item.expiresAtMs > 0) {
    return item.expiresAtMs;
  }
  if (item.expiresAt) {
    const t = new Date(item.expiresAt).getTime();
    if (Number.isFinite(t) && t > 0) return t;
  }
  if (item.expireAt) {
    const t = new Date(item.expireAt).getTime();
    if (Number.isFinite(t) && t > 0) return t;
  }
  const baseRaw = item.createdAt || item._syncedMs;
  if (baseRaw) {
    const baseMs = typeof baseRaw === 'number' ? baseRaw : new Date(baseRaw).getTime();
    if (Number.isFinite(baseMs) && baseMs > 0) {
      return baseMs + UPLOAD_RETENTION_MS;
    }
  }
  return null;
}

export function isUploadedItemExpired(item, nowMs = Date.now()) {
  const expMs = resolveItemExpiryMs(item);
  return Boolean(expMs && expMs <= nowMs);
}

const EXPIRY_DATE_FMT = new Intl.DateTimeFormat('id-ID', {
  timeZone: 'Asia/Jakarta',
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

export function formatRetentionCountdown(itemOrMs, nowMs = Date.now()) {
  const expMs = typeof itemOrMs === 'number' ? itemOrMs : resolveItemExpiryMs(itemOrMs);
  if (!expMs) {
    return {
      expired: false,
      remainingMs: UPLOAD_RETENTION_MS,
      compactText: '30 hr',
      fullText: 'Aktif 30 hari',
      expiryDateLabel: '',
      tone: 'normal',
    };
  }

  const diff = Math.max(0, expMs - nowMs);
  const expiryDateLabel = (() => {
    try {
      return `${EXPIRY_DATE_FMT.format(new Date(expMs))} WIB`;
    } catch {
      return '';
    }
  })();

  if (diff <= 0) {
    return {
      expired: true,
      remainingMs: 0,
      compactText: '00:00:00',
      fullText: 'Kadaluarsa (Segera Dihapus)',
      expiryDateLabel,
      tone: 'critical',
    };
  }

  const days = Math.floor(diff / 86400000);
  const hours = Math.floor((diff % 86400000) / 3600000);
  const mins = Math.floor((diff % 3600000) / 60000);
  const secs = Math.floor((diff % 60000) / 1000);
  const clock = `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

  const compactText = days > 0 ? `${days} hr · ${clock}` : clock;
  const fullText = days > 0 ? `Hilang ${days} hr · ${clock}` : `Hilang ${clock}`;
  const tone = days < 1 ? 'critical' : days < 7 ? 'warning' : 'normal';

  return {
    expired: false,
    remainingMs: diff,
    days,
    hours,
    mins,
    secs,
    compactText,
    fullText,
    expiryDateLabel,
    tone,
  };
}

// Single shared 1-second timer for all live RetentionCountdown components
const subscribers = new Set();
let tickerId = null;

export function subscribeCountdownTick(cb) {
  subscribers.add(cb);
  if (!tickerId && typeof window !== 'undefined') {
    tickerId = window.setInterval(() => {
      const now = Date.now();
      for (const fn of subscribers) {
        fn(now);
      }
    }, 1000);
  }
  return () => {
    subscribers.delete(cb);
    if (subscribers.size === 0 && tickerId) {
      clearInterval(tickerId);
      tickerId = null;
    }
  };
}

/**
 * Checks whether the given user is the original creator of a Galery post.
 * Prefers immutable Discord ID matching and falls back to Discord handle for older posts.
 */
export function isGalleryItemPoster(plate, user) {
  if (!plate || !user) return false;
  const ownerId = String(plate.artistDiscordId || plate.createdByDiscordId || '').trim();
  const userId = String(user.discordId || user.id || '').trim();
  if (ownerId) {
    return Boolean(userId && ownerId === userId);
  }
  const cleanHandle = String(plate.artistHandle || '')
    .trim()
    .replace(/^@+/, '')
    .toLowerCase();
  const userHandle = String(user.username || '')
    .trim()
    .replace(/^@+/, '')
    .toLowerCase();
  if (cleanHandle && userHandle) {
    return cleanHandle === userHandle;
  }
  const cleanArtistName = String(plate.artistName || '').trim().toLowerCase();
  const userDisplay = String(user.displayName || '').trim().toLowerCase();
  return Boolean(!cleanHandle && cleanArtistName && userDisplay && cleanArtistName === userDisplay);
}
