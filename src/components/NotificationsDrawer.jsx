import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Bell,
  BellOff,
  Calendar,
  CheckCheck,
  Clock,
  Coins,
  Image as ImageIcon,
  LogIn,
  Megaphone,
  Percent,
  Scale,
  Shield,
  Swords,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react';
import { useAmphoreus } from '../context/AmphoreusContext';
import {
  NOTIFICATION_CATEGORIES,
  formatNotificationTimeLabel,
  matchesNotificationFilter,
} from '../utils/notificationHelpers';

const CATEGORY_VISUALS = {
  event: { label: 'Event', Icon: Calendar, tone: 'laurel' },
  agenda: { label: 'Agenda', Icon: Clock, tone: 'cobalt' },
  announcement: { label: 'Annocement', Icon: Megaphone, tone: 'terracotta' },
  gallery: { label: 'Galery', Icon: ImageIcon, tone: 'bronze' },
  discount: { label: 'Diskon Shop', Icon: Percent, tone: 'terracotta' },
  title: { label: 'Title', Icon: Award, tone: 'bronze' },
  rank: { label: 'Rank Guild', Icon: Shield, tone: 'laurel' },
  level: { label: 'Naik Level', Icon: TrendingUp, tone: 'cobalt' },
  reputation: { label: 'Reputasi', Icon: Scale, tone: 'cobalt' },
  coins: { label: 'Gold / Coins', Icon: Coins, tone: 'bronze' },
  quest: { label: 'Quest', Icon: Swords, tone: 'laurel' },
  system: { label: 'Sistem', Icon: Bell, tone: 'cobalt' },
};

export default function NotificationsDrawer() {
  const {
    currentUser,
    isGuildRegistered,
    userNotifications,
    unreadNotificationsCount,
    notificationsDrawerOpen,
    setNotificationsDrawerOpen,
    markNotificationRead,
    markAllNotificationsRead,
    dismissNotification,
    clearReadNotifications,
    navigate,
    openProfilePage,
    setAuthModalOpen,
    setGuildModalOpen,
  } = useAmphoreus();

  const [activeFilter, setActiveFilter] = useState('all');
  const closeBtnRef = useRef(null);

  useEffect(() => {
    if (!notificationsDrawerOpen) return undefined;
    closeBtnRef.current?.focus();
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setNotificationsDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [notificationsDrawerOpen, setNotificationsDrawerOpen]);

  const filteredItems = useMemo(
    () =>
      (userNotifications || []).filter((n) =>
        matchesNotificationFilter(n, activeFilter, Boolean(n.isRead))
      ),
    [userNotifications, activeFilter]
  );

  const readCount = useMemo(
    () => (userNotifications || []).filter((n) => n.isRead).length,
    [userNotifications]
  );

  if (!notificationsDrawerOpen) return null;

  const handleOpenItem = async (item) => {
    await markNotificationRead(item.id);
    setNotificationsDrawerOpen(false);
    if (!isGuildRegistered && item.linkPage && item.linkPage !== 'home') {
      if (!currentUser) {
        setAuthModalOpen(true);
      } else {
        setGuildModalOpen(true);
      }
      return;
    }
    if (item.linkPage === 'profile') {
      openProfilePage(item.linkTargetId || currentUser?.discordId || '');
      return;
    }
    navigate(item.linkPage || 'home');
  };

  return (
    <div
      className="scrim-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Pusat Notifikasi"
      onClick={() => setNotificationsDrawerOpen(false)}
    >
      <aside className="side-drawer notif-drawer" onClick={(e) => e.stopPropagation()}>
        <div className="notif-drawer-head">
          <div>
            <h2 style={{ fontSize: '1.9rem', lineHeight: 1 }}>Notifikasi</h2>
            <p className="mono notif-drawer-sub">
              {unreadNotificationsCount > 0
                ? `${unreadNotificationsCount} notifikasi belum dibaca`
                : 'Semua notifikasi sudah terbaca'}
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            {unreadNotificationsCount > 0 && (
              <button
                type="button"
                className="notif-head-action"
                onClick={markAllNotificationsRead}
                title="Tandai seluruh notifikasi sebagai dibaca"
              >
                <CheckCheck size={14} aria-hidden="true" />
                <span>Tandai Dibaca</span>
              </button>
            )}
            <button
              ref={closeBtnRef}
              type="button"
              className="icon-action"
              onClick={() => setNotificationsDrawerOpen(false)}
              aria-label="Tutup panel notifikasi"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="notif-filter-strip" role="tablist" aria-label="Filter kategori notifikasi">
          {Object.values(NOTIFICATION_CATEGORIES).map((cat) => {
            const isSelected = activeFilter === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                className={`notif-filter-pill ${isSelected ? 'is-active' : ''}`}
                onClick={() => setActiveFilter(cat.id)}
              >
                <span>{cat.label}</span>
                {cat.id === 'unread' && unreadNotificationsCount > 0 && (
                  <span className="notif-filter-count mono">{unreadNotificationsCount}</span>
                )}
              </button>
            );
          })}
        </div>

        {!currentUser && (
          <div className="notif-guest-banner">
            <p>
              Masuk dengan Discord untuk menerima notifikasi personal seperti Gold / Coins, Title, Rank, Level, dan Reputasi.
            </p>
            <button
              type="button"
              className="action-primary"
              onClick={() => {
                setNotificationsDrawerOpen(false);
                setAuthModalOpen(true);
              }}
            >
              <LogIn size={14} aria-hidden="true" />
              <span>Login Discord</span>
            </button>
          </div>
        )}

        <div className="notif-list" role="list">
          {filteredItems.length === 0 ? (
            <div className="notif-empty" role="status">
              <BellOff size={26} aria-hidden="true" />
              <strong>Belum ada notifikasi</strong>
              <p>
                {activeFilter === 'all'
                  ? 'Notifikasi Event, Annocement, Agenda, Diskon Shop, Title, Rank, Level, Reputasi, dan Gold / Coins akan muncul di sini.'
                  : 'Tidak ada notifikasi yang cocok pada filter ini.'}
              </p>
            </div>
          ) : (
            filteredItems.map((item) => {
              const meta = CATEGORY_VISUALS[item.category] || CATEGORY_VISUALS.system;
              const CatIcon = meta.Icon;
              return (
                <div
                  key={item.id}
                  role="listitem"
                  className={`notif-row tone-${meta.tone} ${item.isRead ? 'is-read' : 'is-unread'}`}
                >
                  <button
                    type="button"
                    className="notif-row-main"
                    onClick={() => handleOpenItem(item)}
                  >
                    <span className={`notif-icon tone-${meta.tone}`} aria-hidden="true">
                      <CatIcon size={16} />
                    </span>
                    <div className="notif-content">
                      <div className="notif-meta-row">
                        <span className="notif-cat mono">{meta.label}</span>
                        <span className="notif-time mono">
                          {formatNotificationTimeLabel(item.createdAtMs || item.createdAt)}
                        </span>
                        {!item.isRead && <span className="notif-unread-dot" aria-label="Belum dibaca" />}
                      </div>
                      <div className="notif-title">{item.title}</div>
                      {item.message && <p className="notif-msg">{item.message}</p>}
                      {item.badgeText && (
                        <span className={`notif-badge tone-${meta.tone} mono`}>{item.badgeText}</span>
                      )}
                    </div>
                  </button>
                  <button
                    type="button"
                    className="notif-dismiss"
                    aria-label={`Hapus notifikasi ${item.title}`}
                    title="Hapus notifikasi"
                    onClick={() => dismissNotification(item.id)}
                  >
                    <X size={14} />
                  </button>
                </div>
              );
            })
          )}
        </div>

        {readCount > 0 && (
          <div className="notif-drawer-foot">
            <button
              type="button"
              className="action-subtle"
              style={{ color: 'var(--ink-muted)', fontSize: '0.78rem' }}
              onClick={clearReadNotifications}
            >
              <Trash2 size={13} aria-hidden="true" />
              <span>Bersihkan yang sudah dibaca ({readCount})</span>
            </button>
          </div>
        )}
      </aside>
    </div>
  );
}
