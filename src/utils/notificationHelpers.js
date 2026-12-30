export const NOTIFICATION_CATEGORIES = {
  all: { id: 'all', label: 'Semua' },
  unread: { id: 'unread', label: 'Belum Dibaca' },
  schedule: { id: 'schedule', label: 'Event & Agenda' },
  announcement: { id: 'announcement', label: 'Annocement' },
  discount: { id: 'discount', label: 'Diskon' },
  progression: { id: 'progression', label: 'Level & Rank' },
  honor: { id: 'honor', label: 'Reputasi & Title' },
  economy: { id: 'economy', label: 'Coins & Quest' },
};

export function createNotificationRecord({
  id = '',
  category = 'system',
  scope = 'global',
  targetDiscordId = '',
  title = '',
  message = '',
  badgeText = '',
  actorName = 'Amphoreus System',
  actorAvatar = '',
  linkPage = 'home',
  linkTargetId = '',
  createdAt = '',
} = {}) {
  const nowIso = createdAt || new Date().toISOString();
  const nowMs = new Date(nowIso).getTime() || Date.now();
  const cleanScope = scope === 'user' ? 'user' : 'global';
  const cleanTarget = cleanScope === 'user' ? String(targetDiscordId || '').trim() : '';

  return {
    id: id || `ntf-${nowMs}-${Math.random().toString(36).slice(2, 6)}`,
    category: String(category || 'system').trim(),
    scope: cleanScope,
    targetDiscordId: cleanTarget,
    title: String(title || 'Pembaruan Komunitas').trim().slice(0, 140),
    message: String(message || '').trim().slice(0, 500),
    badgeText: String(badgeText || '').trim().slice(0, 48),
    actorName: String(actorName || 'Amphoreus System').trim().slice(0, 80),
    actorAvatar: String(actorAvatar || '').trim(),
    linkPage: String(linkPage || 'home').trim(),
    linkTargetId: String(linkTargetId || '').trim(),
    createdAt: nowIso,
    createdAtMs: nowMs,
    readBy: [],
    dismissedBy: [],
  };
}

export function isNotificationVisibleToUser(notif, discordId = '') {
  if (!notif || typeof notif !== 'object') return false;
  const uid = String(discordId || '').trim();
  if (uid && Array.isArray(notif.dismissedBy) && notif.dismissedBy.includes(uid)) {
    return false;
  }
  if (notif.scope === 'user') {
    return Boolean(uid && String(notif.targetDiscordId || '').trim() === uid);
  }
  return true;
}

export function isNotificationReadByUser(notif, discordId = '', localReadIds = null) {
  if (!notif) return true;
  if (localReadIds && typeof localReadIds.has === 'function' && localReadIds.has(notif.id)) {
    return true;
  }
  const uid = String(discordId || '').trim();
  if (uid && Array.isArray(notif.readBy) && notif.readBy.includes(uid)) {
    return true;
  }
  return false;
}

export function matchesNotificationFilter(notif, filterId = 'all', isRead = false) {
  if (!notif) return false;
  if (filterId === 'unread') return !isRead;
  if (filterId === 'schedule') {
    return notif.category === 'event' || notif.category === 'agenda' || notif.category === 'gallery';
  }
  if (filterId === 'announcement') return notif.category === 'announcement';
  if (filterId === 'discount') return notif.category === 'discount';
  if (filterId === 'progression') return notif.category === 'level' || notif.category === 'rank';
  if (filterId === 'honor') return notif.category === 'reputation' || notif.category === 'title';
  if (filterId === 'economy') return notif.category === 'coins' || notif.category === 'quest';
  return true;
}

export function formatNotificationTimeLabel(createdAt) {
  const ms = typeof createdAt === 'number' ? createdAt : new Date(createdAt || '').getTime();
  if (!ms || Number.isNaN(ms)) return 'Baru saja';
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return 'Baru saja';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} mnt lalu`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} jam lalu`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 7) return `${diffDay} hari lalu`;
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date(ms));
}

export function buildDiscountNotificationSummary(prevDiscounts = {}, nextDiscounts = {}) {
  const prevStr = JSON.stringify(prevDiscounts || {});
  const nextStr = JSON.stringify(nextDiscounts || {});
  if (prevStr === nextStr) return null;

  const mode = String(nextDiscounts?.mode || 'none');
  const allPct = Math.max(0, Number(nextDiscounts?.globalAllPct) || 0);
  const itemPct = Math.max(0, Number(nextDiscounts?.globalItemPct) || 0);
  const cosPct = Math.max(0, Number(nextDiscounts?.globalCosmeticPct) || 0);
  const pkgPct = Math.max(0, Number(nextDiscounts?.globalPackagePct) || 0);
  const overrideVals = Object.values(nextDiscounts?.overrides || {})
    .map((v) => Math.max(0, Number(v) || 0))
    .filter((v) => v > 0);

  if (mode === 'all_global' && allPct > 0) {
    return {
      title: `Diskon Global Treasury Shop · ${allPct}% OFF`,
      message: `Diskon menyeluruh ${allPct}% kini aktif untuk semua Item, Kosmetik, dan Package di Treasury Shop.`,
      badgeText: `Diskon ${allPct}%`,
    };
  }

  if (mode === 'category_global' && (itemPct > 0 || cosPct > 0 || pkgPct > 0)) {
    const parts = [];
    if (itemPct > 0) parts.push(`Item -${itemPct}%`);
    if (cosPct > 0) parts.push(`Kosmetik -${cosPct}%`);
    if (pkgPct > 0) parts.push(`Package -${pkgPct}%`);
    const maxPct = Math.max(itemPct, cosPct, pkgPct);
    return {
      title: 'Promo Grup Treasury Shop Diperbarui',
      message: `Diskon kategori kini berlaku: ${parts.join(', ')}. Kunjungi Treasury Shop sebelum promo berakhir.`,
      badgeText: `Hingga ${maxPct}%`,
    };
  }

  if (overrideVals.length > 0) {
    const maxOv = Math.max(...overrideVals);
    return {
      title: `Promo Pilihan Treasury Shop · Hingga ${maxOv}%`,
      message: `Sebanyak ${overrideVals.length} item atau kosmetik di Treasury Shop kini mendapatkan potongan harga spesial hingga ${maxOv}%.`,
      badgeText: `Diskon ${maxOv}%`,
    };
  }

  return null;
}
