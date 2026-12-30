import { db, FieldValue } from './db.js';

export async function pushWebsiteNotification({
  id = '',
  category = 'system',
  scope = 'global',
  targetDiscordId = '',
  title = '',
  message = '',
  badgeText = '',
  actorName = 'Amphoreus Oracle',
  actorAvatar = '',
  linkPage = 'home',
  linkTargetId = '',
} = {}) {
  try {
    const cleanScope = scope === 'user' ? 'user' : 'global';
    const cleanTarget = cleanScope === 'user' ? String(targetDiscordId || '').trim() : '';
    if (cleanScope === 'user' && !cleanTarget) return null;

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const docId = id || `ntf-${nowMs}-${Math.random().toString(36).slice(2, 6)}`;

    const docPayload = {
      id: docId,
      category: String(category || 'system').trim(),
      scope: cleanScope,
      targetDiscordId: cleanTarget,
      title: String(title || 'Pembaruan Komunitas').trim().slice(0, 140),
      message: String(message || '').trim().slice(0, 500),
      badgeText: String(badgeText || '').trim().slice(0, 48),
      actorName: String(actorName || 'Amphoreus Oracle').trim().slice(0, 80),
      actorAvatar: String(actorAvatar || '').trim(),
      linkPage: String(linkPage || 'home').trim(),
      linkTargetId: String(linkTargetId || '').trim(),
      createdAt: nowIso,
      createdAtMs: nowMs,
      readBy: [],
      dismissedBy: [],
      _serverSyncedAt: FieldValue.serverTimestamp(),
    };

    await db.collection('notifications').doc(docId).set(docPayload);
    return docPayload;
  } catch (err) {
    console.warn('[NotificationsBridge] Failed writing website notification:', err?.message || err);
    return null;
  }
}
