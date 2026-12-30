import { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  ChevronDown,
  Coins,
  Compass,
  Copy,
  Crown,
  Gamepad2,
  Lock,
  LogOut,
  MessageCircle,
  MessageSquare,
  Mic,
  Send,
  Settings,
  Shield,
  Store,
  User,
  Users,
} from 'lucide-react';
import { useAmphoreus } from '../context/AmphoreusContext';
import { isGodTier } from '../data/seedData';
import { USER_STATUS_META, normalizeUserPresenceStatus } from '../utils/friendHelpers';
import {
  getNameEffectClass,
  getProfileBannerClass,
  handleInteractiveBannerPointerMove,
} from '../utils/coinShopHelpers';
import BannerEffectLayer from './BannerEffectLayer';
import CosmeticAvatar from './CosmeticAvatar';
import { getReputationMeta } from '../utils/reputationHelpers';
import TierBadge from './TierBadge';
import TitleChip from './TitleChip';
import { UserStatusDot } from './UserStatusDot';

export default function ProfileDropdown({ open: controlledOpen, onOpenChange } = {}) {
  const {
    currentUser,
    theme,
    isGuildRegistered,
    setGuildModalOpen,
    canAccessAdmin,
    setAdminTab,
    getMemberStanding,
    getTitleById,
    getMemberAdventurer,
    gamesConnections,
    myStatusState,
    setSettingsOpen,
    openChatWithUser,
    myFriends,
    incomingFriendRequests,
    totalUnreadChatMessages,
    openProfilePage,
    navigate,
    logout,
    notify,
  } = useAmphoreus();

  const [internalOpen, setInternalOpen] = useState(false);
  const isControlled = typeof controlledOpen === 'boolean';
  const open = isControlled ? controlledOpen : internalOpen;
  const setOpen = (next) => {
    const resolved = typeof next === 'function' ? Boolean(next(open)) : Boolean(next);
    if (!isControlled) setInternalOpen(resolved);
    if (onOpenChange) onOpenChange(resolved);
  };
  const [copied, setCopied] = useState(false);
  const wrapRef = useRef(null);
  const triggerRef = useRef(null);
  const copyTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        if (!isControlled) setInternalOpen(false);
        if (onOpenChange) onOpenChange(false);
      }
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (!isControlled) setInternalOpen(false);
        if (onOpenChange) onOpenChange(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, isControlled, onOpenChange]);

  if (!currentUser) return null;

  const standing = getMemberStanding(currentUser.discordId, currentUser.username);
  const stats = standing.record || {
    xp: 0,
    level: 1,
    messages: 0,
    voiceMinutes: 0,
    coins: currentUser.coins ?? 250,
    reputation: currentUser.reputation ?? 0,
    equippedTitleId: currentUser.equippedTitleId || '',
    equippedFrameId: currentUser.equippedFrameId || '',
  };
  const equippedTitle = getTitleById(stats.equippedTitleId || currentUser.equippedTitleId);
  const advRecord = getMemberAdventurer(currentUser.discordId, currentUser.username);
  const myLinkedGamesCount = (gamesConnections || []).filter(
    (g) => g.discordId === currentUser.discordId || g.username === currentUser.username
  ).length;
  const voiceHours = Math.floor((stats.voiceMinutes || 0) / 60);
  const voiceMins = (stats.voiceMinutes || 0) % 60;
  const levelProgress = Math.min(100, Math.round((((stats.xp || 0) % 1200) / 1200) * 100));

  const safeStatus = normalizeUserPresenceStatus(myStatusState?.status, 'invisible');
  const statusMeta = USER_STATUS_META[safeStatus] || USER_STATUS_META.invisible;
  const hasUnreadOrReq = incomingFriendRequests.length > 0 || totalUnreadChatMessages > 0;
  const hasGodMarker = Boolean(currentUser.hasGodRole || isGodTier(currentUser.tier));

  const repMeta = getReputationMeta(stats.reputation ?? 0);
  const repColor = theme === 'dark' ? repMeta.accentDark : repMeta.accent;
  const repScoreText = repMeta.score >= 0 ? `+${repMeta.score}` : `${repMeta.score}`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(`@${currentUser.username}`);
      setCopied(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopied(false), 1600);
      notify(`Disalin: @${currentUser.username}`, 'success');
    } catch {
      notify('Gagal menyalin username.', 'error');
    }
  };

  const popoverId = 'profile-popover-panel';

  return (
    <div className="profile-menu-wrap" ref={wrapRef}>
      <button
        ref={triggerRef}
        type="button"
        className={`profile-trigger ${open ? 'open' : ''}`}
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={popoverId}
        aria-label={`Menu akun ${currentUser.displayName}`}
      >
        <CosmeticAvatar
          member={stats}
          src={currentUser.avatar}
          alt={currentUser.displayName}
          size={28}
          statusDot={<UserStatusDot status={safeStatus} size="sm" />}
        />
        <span className="profile-trigger-name hide-tablet">
          {currentUser.displayName}
        </span>
        {hasUnreadOrReq && (
          <span
            className="profile-notif-dot"
            title={
              incomingFriendRequests.length > 0 && totalUnreadChatMessages > 0
                ? `${incomingFriendRequests.length} permintaan pertemanan & ${totalUnreadChatMessages} pesan belum dibaca`
                : incomingFriendRequests.length > 0
                  ? `${incomingFriendRequests.length} permintaan pertemanan masuk`
                  : `${totalUnreadChatMessages} pesan Live Chat belum dibaca`
            }
          />
        )}
        <ChevronDown
          size={14}
          aria-hidden="true"
          style={{
            color: 'var(--ink-muted)',
            flexShrink: 0,
            transform: open ? 'rotate(180deg)' : 'rotate(0deg)',
            transition: 'transform 0.22s ease',
          }}
        />
      </button>

      {open && (
        <div
          id={popoverId}
          className="profile-popover"
          role="region"
          aria-label="Panel Akun & Navigasi Cepat"
        >
          {/* 1. Open Identity Header */}
          <div
            className={`profile-dd-head ${getProfileBannerClass(stats)}`}
            onMouseMove={handleInteractiveBannerPointerMove}
          >
            <BannerEffectLayer member={stats} surface="profile" compact />
            <CosmeticAvatar
              member={stats}
              src={currentUser.avatar}
              alt={currentUser.displayName}
              size={38}
              statusDot={<UserStatusDot status={safeStatus} size="md" />}
            />

            <div className="profile-dd-identity">
              <div className="profile-dd-title-row">
                <span className={`profile-dd-name ${getNameEffectClass(stats)}`} title={currentUser.displayName}>
                  {currentUser.displayName}
                </span>
                <button
                  type="button"
                  className="profile-dd-status-link mono"
                  onClick={() => {
                    setOpen(false);
                    setSettingsOpen(true);
                  }}
                  title={`Status: ${statusMeta.label} (${myStatusState?.mode === 'manual' ? 'Manual' : 'Discord'}), klik untuk ubah`}
                >
                  <UserStatusDot status={safeStatus} size="sm" bordered={false} />
                  <span>{statusMeta.shortLabel}</span>
                </button>
              </div>

              <div className="profile-dd-sub-row">
                <button
                  type="button"
                  className="profile-dd-handle mono"
                  onClick={handleCopy}
                  title="Salin username Discord"
                  aria-label={`Salin username @${currentUser.username}`}
                >
                  <span className="profile-dd-handle-text">@{currentUser.username}</span>
                  {copied ? <Check size={11} aria-hidden="true" /> : <Copy size={11} aria-hidden="true" />}
                </button>
                <span className="profile-dd-sep" aria-hidden="true">·</span>
                <span className="profile-dd-tier-wrap">
                  {hasGodMarker && (
                    <span className="profile-dd-god-inline mono" title="Amphoreus GOD Order">
                      <Crown size={11} aria-hidden="true" />
                      <span>GOD</span>
                    </span>
                  )}
                  <TierBadge tier={currentUser.tier} showRank />
                  {equippedTitle && <TitleChip title={equippedTitle} compact />}
                </span>
              </div>
            </div>
          </div>

          {/* 2. Open Hairline Telemetry (No Inner Boxes) */}
          <div className="profile-dd-section">
            <div className="profile-dd-ranks">
              <div className="profile-dd-rank-item">
                <span className="profile-dd-micro">Combined</span>
                <span className="profile-dd-rank-val mono" style={{ color: 'var(--accent-terracotta)' }}>
                  {standing.combinedRank ? `#${standing.combinedRank}` : '--'}
                </span>
              </div>
              <div className="profile-dd-rank-item">
                <span className="profile-dd-micro">Level</span>
                <span className="profile-dd-rank-val mono" style={{ color: 'var(--accent-bronze)' }}>
                  {standing.levelRank ? `#${standing.levelRank}` : '--'}
                </span>
              </div>
              <div className="profile-dd-rank-item">
                <span className="profile-dd-micro">Chat</span>
                <span className="profile-dd-rank-val mono" style={{ color: 'var(--accent-cobalt)' }}>
                  {standing.chatRank ? `#${standing.chatRank}` : '--'}
                </span>
              </div>
              <div className="profile-dd-rank-item">
                <span className="profile-dd-micro">Voice</span>
                <span className="profile-dd-rank-val mono" style={{ color: 'var(--accent-laurel)' }}>
                  {standing.voiceRank ? `#${standing.voiceRank}` : '--'}
                </span>
              </div>
            </div>

            <div className="profile-dd-kv-grid">
              <div className="profile-dd-kv-item">
                <span className="profile-dd-micro">
                  <Mic size={10} aria-hidden="true" />
                  <span>Voice</span>
                </span>
                <span className="profile-dd-kv-val mono">{voiceHours}h {voiceMins}m</span>
              </div>

              <div className="profile-dd-kv-item">
                <span className="profile-dd-micro">
                  <MessageSquare size={10} aria-hidden="true" />
                  <span>Chat</span>
                </span>
                <span className="profile-dd-kv-val mono">{(stats.messages || 0).toLocaleString()} msgs</span>
              </div>

              <div className="profile-dd-kv-item">
                <span className="profile-dd-micro">
                  <Coins size={10} aria-hidden="true" />
                  <span>Coins</span>
                </span>
                <span className="profile-dd-kv-val mono" style={{ color: 'var(--accent-bronze)' }}>
                  {(stats.coins ?? 250).toLocaleString()}
                </span>
              </div>

              <div className="profile-dd-kv-item">
                <span className="profile-dd-micro">Rep</span>
                <span
                  className="profile-dd-kv-val mono"
                  style={{ color: repColor }}
                  title={repMeta.summary}
                >
                  {repMeta.isJudged ? 'JUDGED' : repMeta.label} {repScoreText}
                </span>
              </div>
            </div>

            <div className="profile-dd-xp-row">
              <div className="profile-dd-xp-meta mono">
                <span>LV {stats.level || 1}</span>
                <span style={{ color: 'var(--accent-bronze)' }}>
                  {(stats.xp || 0).toLocaleString()} XP
                </span>
              </div>
              <div className="profile-dd-xp-track" aria-hidden="true">
                <div
                  className="profile-dd-xp-fill"
                  style={{ width: `${Math.max(6, levelProgress)}%` }}
                />
              </div>
            </div>
          </div>

          {/* 3. Borderless Flat Menu Links (Zero Kotak) */}
          <nav className="profile-dd-nav" aria-label="Menu Akun">
            <button
              type="button"
              className="profile-dd-link is-lead"
              onClick={() => {
                setOpen(false);
                if (!isGuildRegistered) {
                  setGuildModalOpen(true);
                } else {
                  navigate('guild');
                }
              }}
            >
              <span className="profile-dd-link-main">
                <Compass
                  size={14}
                  color={isGuildRegistered ? 'var(--accent-bronze)' : 'var(--accent-terracotta)'}
                  aria-hidden="true"
                />
                <span>Adventurer Guild</span>
              </span>
              <span
                className="profile-dd-link-meta mono"
                style={{ color: advRecord?.guildRace ? 'var(--accent-laurel)' : 'var(--accent-terracotta)' }}
              >
                {advRecord?.guildRace
                  ? `${advRecord.guildRace} · ${advRecord.guildClass}`
                  : 'Daftar'}
              </span>
            </button>

            <div className="profile-dd-links-grid">
              <button
                type="button"
                className={`profile-dd-link ${!isGuildRegistered ? 'is-muted' : ''}`}
                onClick={() => {
                  setOpen(false);
                  openProfilePage(currentUser.discordId, 'overview');
                }}
                title="Buka Profile Page"
              >
                <span className="profile-dd-link-main">
                  <User size={14} color="var(--accent-cobalt)" aria-hidden="true" />
                  <span>Profile</span>
                </span>
                {!isGuildRegistered ? (
                  <Lock size={11} className="profile-dd-link-meta" aria-label="Terkunci" />
                ) : (
                  <span className="profile-dd-link-meta mono">LV {stats.level || 1}</span>
                )}
              </button>

              <button
                type="button"
                className={`profile-dd-link ${!isGuildRegistered ? 'is-muted' : ''}`}
                onClick={() => {
                  setOpen(false);
                  openProfilePage(currentUser.discordId, 'friends');
                }}
                title="Buka Friendlist & Cari User"
              >
                <span className="profile-dd-link-main">
                  <Users size={14} color="var(--accent-laurel)" aria-hidden="true" />
                  <span>Friendlist</span>
                </span>
                {!isGuildRegistered ? (
                  <Lock size={11} className="profile-dd-link-meta" aria-label="Terkunci" />
                ) : incomingFriendRequests.length > 0 ? (
                  <span className="profile-dd-link-meta is-alert mono">+{incomingFriendRequests.length}</span>
                ) : (
                  <span className="profile-dd-link-meta mono">{myFriends.length}</span>
                )}
              </button>

              <button
                type="button"
                className={`profile-dd-link ${!isGuildRegistered ? 'is-muted' : ''}`}
                onClick={() => {
                  setOpen(false);
                  navigate('shop');
                }}
                title="Buka Treasury Shop"
              >
                <span className="profile-dd-link-main">
                  <Store size={14} color="var(--accent-bronze)" aria-hidden="true" />
                  <span>Shop</span>
                </span>
                {!isGuildRegistered ? (
                  <Lock size={11} className="profile-dd-link-meta" aria-label="Terkunci" />
                ) : (
                  <span className="profile-dd-link-meta mono" style={{ color: 'var(--accent-bronze)' }}>
                    {(stats.coins ?? 250).toLocaleString()}
                  </span>
                )}
              </button>

              <button
                type="button"
                className={`profile-dd-link ${!isGuildRegistered ? 'is-muted' : ''}`}
                onClick={() => {
                  setOpen(false);
                  navigate('transfer');
                }}
                title="Buka Transfer Coins"
              >
                <span className="profile-dd-link-main">
                  <Send size={14} color="var(--accent-laurel)" aria-hidden="true" />
                  <span>Transfer</span>
                </span>
                {!isGuildRegistered && (
                  <Lock size={11} className="profile-dd-link-meta" aria-label="Terkunci" />
                )}
              </button>

              <button
                type="button"
                className={`profile-dd-link ${!isGuildRegistered ? 'is-muted' : ''}`}
                onClick={() => {
                  setOpen(false);
                  navigate('games-connection');
                }}
                title="Buka Linked Games"
              >
                <span className="profile-dd-link-main">
                  <Gamepad2 size={14} color="var(--accent-laurel)" aria-hidden="true" />
                  <span>My Games</span>
                </span>
                {!isGuildRegistered ? (
                  <Lock size={11} className="profile-dd-link-meta" aria-label="Terkunci" />
                ) : myLinkedGamesCount > 0 ? (
                  <span className="profile-dd-link-meta mono">{myLinkedGamesCount}</span>
                ) : null}
              </button>

              <button
                type="button"
                className={`profile-dd-link ${!isGuildRegistered ? 'is-muted' : ''}`}
                onClick={() => {
                  setOpen(false);
                  navigate('wiki');
                }}
                title="Buka Wiki & Panduan"
              >
                <span className="profile-dd-link-main">
                  <BookOpen size={14} color="var(--accent-bronze)" aria-hidden="true" />
                  <span>Wiki</span>
                </span>
                {!isGuildRegistered && (
                  <Lock size={11} className="profile-dd-link-meta" aria-label="Terkunci" />
                )}
              </button>

              <button
                type="button"
                className={`profile-dd-link ${!isGuildRegistered ? 'is-muted' : ''}`}
                onClick={() => {
                  setOpen(false);
                  openChatWithUser();
                }}
                title={
                  totalUnreadChatMessages > 0
                    ? `Buka Live Chat (${totalUnreadChatMessages} belum dibaca)`
                    : 'Buka Live Chat Antar User'
                }
              >
                <span className="profile-dd-link-main">
                  <MessageCircle size={14} color="var(--accent-cobalt)" aria-hidden="true" />
                  <span>Live Chat</span>
                </span>
                {!isGuildRegistered ? (
                  <Lock size={11} className="profile-dd-link-meta" aria-label="Terkunci" />
                ) : totalUnreadChatMessages > 0 ? (
                  <span className="profile-dd-link-meta is-alert mono">
                    {totalUnreadChatMessages > 99 ? '99+' : totalUnreadChatMessages}
                  </span>
                ) : null}
              </button>

              <button
                type="button"
                className="profile-dd-link"
                onClick={() => {
                  setOpen(false);
                  setSettingsOpen(true);
                }}
                title="Pengaturan Website & Tema"
              >
                <span className="profile-dd-link-main">
                  <Settings size={14} color="var(--ink-secondary)" aria-hidden="true" />
                  <span>Setting</span>
                </span>
              </button>

              {canAccessAdmin && (
                <button
                  type="button"
                  className="profile-dd-link is-admin is-span"
                  onClick={() => {
                    setOpen(false);
                    setAdminTab('overview');
                    navigate('admin');
                  }}
                >
                  <span className="profile-dd-link-main">
                    <Shield size={14} aria-hidden="true" />
                    <span>Admin Panel</span>
                  </span>
                </button>
              )}
            </div>
          </nav>

          {/* 4. Flat Footer Action */}
          <div className="profile-dd-foot">
            <button
              type="button"
              className="profile-dd-link is-danger"
              onClick={() => {
                setOpen(false);
                logout();
              }}
            >
              <span className="profile-dd-link-main">
                <LogOut size={14} aria-hidden="true" />
                <span>Disconnect Discord</span>
              </span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
