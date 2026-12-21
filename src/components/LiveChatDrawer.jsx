import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Ban,
  Check,
  CheckCheck,
  Lock,
  MessageCircle,
  Reply,
  RotateCcw,
  Search,
  Send,
  Settings,
  ShieldAlert,
  Trash2,
  User,
  UserPlus,
  X,
} from 'lucide-react';
import { useAmphoreus } from '../context/AmphoreusContext';
import {
  getChatMessageTimeMs,
  isMessagePendingOrUnsent,
  searchCitizens,
  toTimestampMs,
} from '../utils/friendHelpers';
import { UserStatusDot, UserStatusPill } from './UserStatusDot';
import TierBadge from './TierBadge';

function formatClock(tsOrIso) {
  if (!tsOrIso) return '';
  const ms = typeof tsOrIso === 'number' ? tsOrIso : new Date(tsOrIso).getTime();
  if (!ms || Number.isNaN(ms)) return '';
  return new Date(ms).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
}

function formatDayDivider(tsOrIso) {
  if (!tsOrIso) return '';
  const ms = typeof tsOrIso === 'number' ? tsOrIso : new Date(tsOrIso).getTime();
  if (!ms || Number.isNaN(ms)) return '';
  const d = new Date(ms);
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) return 'Hari Ini';
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (
    d.getFullYear() === yesterday.getFullYear() &&
    d.getMonth() === yesterday.getMonth() &&
    d.getDate() === yesterday.getDate()
  ) {
    return 'Kemarin';
  }
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(d);
}

export default function LiveChatDrawer() {
  const {
    currentUser,
    databaseEnabled,
    chatDrawerOpen,
    setChatDrawerOpen,
    activeChatTargetId,
    setActiveChatTargetId,
    chatThreads,
    activeThreadMessages,
    totalUnreadChatMessages,
    citizenDirectory,
    getFriendRelation,
    getUserPrivacy,
    myPrivacySettings,
    getMemberStatus,
    getChatAccessForTarget,
    markChatThreadRead,
    sendDirectMessage,
    retryDirectMessage,
    setChatTypingState,
    deleteDirectMessage,
    sendFriendRequest,
    toggleBlockUser,
    openProfilePage,
    setSettingsOpen,
    setAuthModalOpen,
  } = useAmphoreus();

  const [filterTab, setFilterTab] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [draft, setDraft] = useState('');
  const [replyingTo, setReplyingTo] = useState(null);
  const [sending, setSending] = useState(false);

  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);

  const meId = currentUser?.discordId || '';

  const getMaskedChatStatus = (targetId) => {
    const raw = getMemberStatus(targetId);
    const priv = getUserPrivacy(targetId);
    const rel = getFriendRelation(targetId);
    const hidden =
      (priv.hideOnlineInChat && targetId !== meId) ||
      rel.kind === 'blocked_by_me' ||
      rel.kind === 'blocked_by_them';
    if (!hidden) return raw;
    return {
      ...raw,
      status: 'invisible',
      activityText: '',
    };
  };

  const activeThread = useMemo(
    () => chatThreads.find((t) => t.otherId === activeChatTargetId) || null,
    [chatThreads, activeChatTargetId]
  );

  const activeTarget = useMemo(() => {
    if (!activeChatTargetId) return null;
    const fromDir = citizenDirectory.find((c) => c.discordId === activeChatTargetId);
    if (fromDir) return fromDir;
    if (activeThread?.counterpart) return activeThread.counterpart;
    return {
      discordId: activeChatTargetId,
      username: `citizen_${activeChatTargetId.slice(-4)}`,
      displayName: `Citizen ${activeChatTargetId.slice(-4)}`,
      avatar: '',
      tier: 'Mortal',
    };
  }, [activeChatTargetId, activeThread, citizenDirectory]);

  const activeRelation = activeTarget ? getFriendRelation(activeTarget.discordId) : { kind: 'none' };
  const activeTargetPrivacy = activeTarget ? getUserPrivacy(activeTarget.discordId) : null;
  const activeChatAccess = activeTarget
    ? getChatAccessForTarget(activeTarget.discordId)
    : { allowed: false, code: 'no_target', reason: '' };
  const activeTargetStatus = activeTarget ? getMaskedChatStatus(activeTarget.discordId) : null;

  const filteredThreads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase().replace(/^@/, '');
    return chatThreads.filter((t) => {
      if (filterTab === 'unread' && t.unreadCount <= 0) return false;
      if (filterTab === 'friends' && getFriendRelation(t.otherId).kind !== 'friends') return false;
      if (!q) return true;
      const name = String(t.counterpart.displayName || '').toLowerCase();
      const handle = String(t.counterpart.username || '').toLowerCase();
      const snippet = String(t.lastMessageText || '').toLowerCase();
      return name.includes(q) || handle.includes(q) || snippet.includes(q);
    });
  }, [chatThreads, filterTab, getFriendRelation, searchQuery]);

  const directorySuggestions = useMemo(() => {
    const existingIds = new Set(chatThreads.map((t) => t.otherId));
    const pool = citizenDirectory.filter((c) => {
      if (!c.discordId || c.discordId === meId) return false;
      if (existingIds.has(c.discordId)) return false;
      if (c.privacySettings?.hideFromSearch && getFriendRelation(c.discordId).kind !== 'friends') {
        return false;
      }
      if (filterTab === 'friends' && getFriendRelation(c.discordId).kind !== 'friends') return false;
      return true;
    });
    const matched = searchQuery.trim() ? searchCitizens(pool, searchQuery) : pool;
    return matched.slice(0, searchQuery.trim() ? 10 : 6);
  }, [chatThreads, citizenDirectory, filterTab, getFriendRelation, meId, searchQuery]);

  // Auto-scroll conversation to latest message
  useEffect(() => {
    if (chatDrawerOpen && activeChatTargetId) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [activeChatTargetId, activeThreadMessages.length, chatDrawerOpen]);

  const closeChatDrawer = () => {
    setChatDrawerOpen(false);
    setActiveChatTargetId(null);
    setReplyingTo(null);
  };

  // Keyboard Escape handling
  useEffect(() => {
    if (!chatDrawerOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (replyingTo) {
          setReplyingTo(null);
        } else {
          setChatDrawerOpen(false);
          setActiveChatTargetId(null);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [chatDrawerOpen, replyingTo, setActiveChatTargetId, setChatDrawerOpen]);

  if (!chatDrawerOpen) return null;

  const selectConversation = (discordId) => {
    setActiveChatTargetId(discordId);
    setReplyingTo(null);
    markChatThreadRead(discordId);
    window.setTimeout(() => inputRef.current?.focus(), 60);
  };

  const handleDraftChange = (e) => {
    const val = e.target.value;
    setDraft(val);
    if (activeTarget?.discordId) {
      setChatTypingState(activeTarget.discordId, Boolean(val.trim()));
    }
  };

  const handleSend = async (e) => {
    e?.preventDefault();
    if (!activeTarget?.discordId || !draft.trim() || sending) return;
    setSending(true);
    const result = await sendDirectMessage({
      targetDiscordId: activeTarget.discordId,
      text: draft,
      replyTo: replyingTo,
    });
    setSending(false);
    if (result?.ok || result?.failedId) {
      setDraft('');
      setReplyingTo(null);
      setChatTypingState(activeTarget.discordId, false);
    }
  };

  const canShowReadReceipt = Boolean(
    activeTarget &&
      myPrivacySettings.showReadReceipts &&
      activeTargetPrivacy?.showReadReceipts &&
      activeThread?.lastReadAt?.[activeTarget.discordId]
  );
  const targetLastReadMs = canShowReadReceipt
    ? toTimestampMs(activeThread.lastReadAt[activeTarget.discordId])
    : 0;
  const targetThreadUnread = activeTarget
    ? Number(activeThread?.unreadBy?.[activeTarget.discordId] ?? 0)
    : 0;
  const targetReadWatermarkMs = canShowReadReceipt
    ? Math.max(
        targetLastReadMs,
        targetThreadUnread === 0 ? toTimestampMs(activeThread?.lastMessageAt) : 0
      )
    : 0;

  return (
    <div
      className="scrim-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Amphoreus Live Chat"
      onClick={closeChatDrawer}
    >
      <aside className="side-drawer live-chat-drawer" onClick={(e) => e.stopPropagation()}>
        {/* Top Header */}
        <div className="live-chat-topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <span className="live-chat-brand-icon" aria-hidden="true">
              <MessageCircle size={18} />
            </span>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span className="kicker">Realtime Encrypted DM</span>
                {totalUnreadChatMessages > 0 && (
                  <span className="live-chat-badge mono">{totalUnreadChatMessages} BELUM DIBACA</span>
                )}
              </div>
              <h2 style={{ fontSize: '1.75rem', lineHeight: 1.05 }}>Live Chat</h2>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <button
              type="button"
              className="icon-action"
              title="Pengaturan Privasi Live Chat"
              aria-label="Pengaturan Privasi Live Chat"
              onClick={() => {
                closeChatDrawer();
                setSettingsOpen(true);
              }}
            >
              <Settings size={15} />
            </button>
            <button
              type="button"
              onClick={closeChatDrawer}
              aria-label="Tutup Live Chat"
            >
              <X size={20} color="var(--ink-secondary)" />
            </button>
          </div>
        </div>

        {!currentUser ? (
          <div style={{ padding: '48px 12px', textAlign: 'center' }}>
            <Lock size={22} color="var(--accent-bronze)" style={{ margin: '0 auto 10px' }} />
            <h3 style={{ fontSize: '1.45rem' }}>Login Discord Diperlukan</h3>
            <p style={{ color: 'var(--ink-secondary)', marginTop: '8px', fontSize: '0.88rem' }}>
              Masuk dengan akun Discord Anda untuk memulai Live Chat realtime dengan warga Amphoreus.
            </p>
            <button
              type="button"
              className="action-primary"
              style={{ marginTop: '18px' }}
              onClick={() => {
                closeChatDrawer();
                setAuthModalOpen(true);
              }}
            >
              Login Discord
            </button>
          </div>
        ) : (
          <div className={`live-chat-shell ${activeTarget ? 'has-active' : ''}`}>
            {/* Left Pane: Thread Inbox & Citizen Starter */}
            <div className="live-chat-sidebar">
              <div className="live-chat-search">
                <Search size={14} color="var(--ink-muted)" aria-hidden="true" />
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari percakapan atau warga..."
                  aria-label="Cari percakapan atau nama warga"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Bersihkan pencarian"
                    style={{ color: 'var(--ink-muted)' }}
                  >
                    <X size={13} />
                  </button>
                )}
              </div>

              <div className="live-chat-filters" role="tablist" aria-label="Filter percakapan">
                {[
                  { id: 'all', label: 'Semua' },
                  { id: 'friends', label: 'Teman' },
                  { id: 'unread', label: `Unread (${totalUnreadChatMessages})` },
                ].map((f) => {
                  const highlightUnread = f.id === 'unread' && totalUnreadChatMessages > 0;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      role="tab"
                      aria-selected={filterTab === f.id}
                      className={`stats-pill-btn ${filterTab === f.id ? 'active' : ''} ${highlightUnread ? 'has-unread' : ''}`}
                      onClick={() => setFilterTab(f.id)}
                    >
                      {highlightUnread && <span className="live-chat-unread-dot" aria-hidden="true" />}
                      <span>{f.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="live-chat-thread-list">
                {filteredThreads.length > 0 && (
                  <>
                    <span className="field-label" style={{ padding: '6px 4px 4px' }}>
                      Percakapan Aktif ({filteredThreads.length})
                    </span>
                    {filteredThreads.map((t) => {
                      const isSel = activeChatTargetId === t.otherId;
                      const isUnread = t.unreadCount > 0;
                      const st = getMaskedChatStatus(t.otherId);
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => selectConversation(t.otherId)}
                          className={`live-chat-thread-row ${isSel ? 'active' : ''} ${isUnread ? 'is-unread' : ''}`}
                        >
                          <span className="avatar-status-anchor">
                            {t.counterpart.avatar ? (
                              <img
                                src={t.counterpart.avatar}
                                alt={t.counterpart.displayName}
                                className="avatar-circle"
                                style={{ width: '40px', height: '40px' }}
                              />
                            ) : (
                              <span
                                className="admin-operator-fallback"
                                style={{ width: '40px', height: '40px' }}
                              >
                                {t.counterpart.displayName?.charAt(0).toUpperCase() || 'C'}
                              </span>
                            )}
                            <span className="avatar-status-corner">
                              <UserStatusDot status={st.status} size="sm" />
                            </span>
                          </span>

                          <span style={{ flex: 1, minWidth: 0, textAlign: 'left' }}>
                            <span style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' }}>
                              <strong
                                style={{
                                  fontSize: '0.88rem',
                                  fontWeight: isUnread ? 700 : 600,
                                  color: 'var(--ink-primary)',
                                  whiteSpace: 'nowrap',
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                }}
                              >
                                {t.counterpart.displayName}
                              </strong>
                              <span
                                className="mono"
                                style={{
                                  fontSize: '0.66rem',
                                  color: isUnread ? 'var(--accent-terracotta)' : 'var(--ink-muted)',
                                  fontWeight: isUnread ? 700 : 500,
                                  flexShrink: 0,
                                }}
                              >
                                {formatClock(t.lastMessageAt)}
                              </span>
                            </span>
                            <span style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px', marginTop: '2px' }}>
                              <span
                                style={{
                                  fontSize: '0.76rem',
                                  color: t.isOtherTyping
                                    ? 'var(--accent-laurel)'
                                    : isUnread
                                      ? 'var(--ink-primary)'
                                      : 'var(--ink-muted)',
                                  fontWeight: !t.isOtherTyping && isUnread ? 600 : 400,
                                  fontStyle: t.isOtherTyping ? 'italic' : 'normal',
                                  whiteSpace: 'nowrap',
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                }}
                              >
                                {t.isOtherTyping
                                  ? 'Sedang mengetik...'
                                  : t.lastMessageSenderId === meId
                                    ? `Anda: ${t.lastMessageText || ''}`
                                    : t.lastMessageText || 'Belum ada pesan'}
                              </span>
                              {isUnread && (
                                <span className="live-chat-unread-pill is-pulsing mono">{t.unreadCount}</span>
                              )}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </>
                )}

                {directorySuggestions.length > 0 && (
                  <>
                    <span className="field-label" style={{ padding: '12px 4px 4px' }}>
                      Mulai Chat Baru
                    </span>
                    {directorySuggestions.map((c) => {
                      const isSel = activeChatTargetId === c.discordId;
                      const st = getMaskedChatStatus(c.discordId);
                      const access = getChatAccessForTarget(c.discordId);
                      return (
                        <button
                          key={c.discordId}
                          type="button"
                          onClick={() => selectConversation(c.discordId)}
                          className={`live-chat-thread-row ${isSel ? 'active' : ''}`}
                        >
                          <span className="avatar-status-anchor">
                            {c.avatar ? (
                              <img
                                src={c.avatar}
                                alt={c.displayName}
                                className="avatar-circle"
                                style={{ width: '36px', height: '36px' }}
                              />
                            ) : (
                              <span
                                className="admin-operator-fallback"
                                style={{ width: '36px', height: '36px' }}
                              >
                                {c.displayName?.charAt(0).toUpperCase() || 'C'}
                              </span>
                            )}
                            <span className="avatar-status-corner">
                              <UserStatusDot status={st.status} size="sm" />
                            </span>
                          </span>

                          <span style={{ flex: 1, minWidth: 0, textAlign: 'left' }}>
                            <strong style={{ display: 'block', fontSize: '0.84rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                              {c.displayName}
                            </strong>
                            <span className="mono" style={{ display: 'block', fontSize: '0.68rem', color: 'var(--ink-muted)' }}>
                              @{c.username || 'citizen'}
                              {!access.allowed ? ' · Terbatas' : ''}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </>
                )}

                {filteredThreads.length === 0 && directorySuggestions.length === 0 && (
                  <p style={{ fontSize: '0.82rem', color: 'var(--ink-muted)', padding: '20px 6px' }}>
                    Tidak ada percakapan atau warga yang cocok dengan filter ini.
                  </p>
                )}
              </div>
            </div>

            {/* Right Pane: Active DM Conversation */}
            <div className="live-chat-stage">
              {!activeTarget ? (
                <div className="live-chat-empty">
                  <MessageCircle size={28} color="var(--ink-muted)" />
                  <h3 style={{ fontSize: '1.35rem', marginTop: '12px' }}>Pilih Warga untuk Chat</h3>
                  <p style={{ color: 'var(--ink-muted)', fontSize: '0.84rem', maxWidth: '34ch', marginTop: '6px', lineHeight: 1.6 }}>
                    Pilih percakapan di daftar kiri atau cari nama warga Amphoreus untuk memulai obrolan realtime.
                  </p>
                </div>
              ) : (
                <>
                  {/* Conversation Header */}
                  <div className="live-chat-conv-head">
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                      <button
                        type="button"
                        className="live-chat-back-btn icon-action"
                        onClick={() => {
                          setActiveChatTargetId(null);
                        }}
                        aria-label="Kembali ke daftar chat"
                      >
                        <ArrowLeft size={15} />
                      </button>

                      <span className="avatar-status-anchor">
                        {activeTarget.avatar ? (
                          <img
                            src={activeTarget.avatar}
                            alt={activeTarget.displayName}
                            className="avatar-circle"
                            style={{ width: '40px', height: '40px' }}
                          />
                        ) : (
                          <span className="admin-operator-fallback" style={{ width: '40px', height: '40px' }}>
                            {activeTarget.displayName?.charAt(0).toUpperCase() || 'C'}
                          </span>
                        )}
                        <span className="avatar-status-corner">
                          <UserStatusDot status={activeTargetStatus?.status} size="sm" />
                        </span>
                      </span>

                      <div style={{ minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                          <strong style={{ fontSize: '0.96rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {activeTarget.displayName}
                          </strong>
                          <TierBadge tier={activeTarget.tier} />
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginTop: '2px' }}>
                          <span className="mono" style={{ fontSize: '0.68rem', color: 'var(--ink-muted)' }}>
                            @{activeTarget.username || 'citizen'}
                          </span>
                          <UserStatusPill status={activeTargetStatus?.status} compact />
                        </div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                      <button
                        type="button"
                        className="friend-action-btn"
                        onClick={() => {
                          closeChatDrawer();
                          openProfilePage(activeTarget.discordId, 'overview');
                        }}
                        title="Lihat Profil Lengkap"
                      >
                        <User size={13} aria-hidden="true" />
                        <span>Profil</span>
                      </button>
                      {activeRelation.kind === 'none' && !activeTargetPrivacy?.autoRejectFriends && (
                        <button
                          type="button"
                          className="friend-action-btn is-primary"
                          onClick={() => sendFriendRequest(activeTarget)}
                          title="Tambah Teman"
                        >
                          <UserPlus size={13} aria-hidden="true" />
                        </button>
                      )}
                      {activeRelation.kind !== 'blocked_by_them' && (
                        <button
                          type="button"
                          className={`friend-action-btn ${activeRelation.kind === 'blocked_by_me' ? '' : 'is-danger'}`}
                          onClick={() => toggleBlockUser(activeTarget)}
                          title={activeRelation.kind === 'blocked_by_me' ? 'Buka Blokir' : 'Blokir User'}
                          aria-label={activeRelation.kind === 'blocked_by_me' ? 'Buka Blokir' : 'Blokir User'}
                        >
                          <Ban size={13} aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Privacy Guard Strip (if restricted) */}
                  {!activeChatAccess.allowed && (
                    <div className="live-chat-privacy-banner">
                      <ShieldAlert size={15} color="var(--accent-terracotta)" style={{ flexShrink: 0 }} />
                      <div style={{ flex: 1, fontSize: '0.8rem', color: 'var(--ink-secondary)', lineHeight: 1.45 }}>
                        {activeChatAccess.reason}
                      </div>
                      {activeChatAccess.code === 'friends_only' && !activeTargetPrivacy?.autoRejectFriends && (
                        <button
                          type="button"
                          className="friend-action-btn is-primary"
                          onClick={() => sendFriendRequest(activeTarget)}
                        >
                          <UserPlus size={12} aria-hidden="true" />
                          <span>Add Friend</span>
                        </button>
                      )}
                      {activeChatAccess.code === 'blocked_by_me' && (
                        <button
                          type="button"
                          className="friend-action-btn"
                          onClick={() => toggleBlockUser(activeTarget)}
                        >
                          <span>Buka Blokir</span>
                        </button>
                      )}
                    </div>
                  )}

                  {/* Realtime Message Stream */}
                  <div className="live-chat-messages">
                    {activeThreadMessages.length === 0 ? (
                      <div style={{ textAlign: 'center', margin: 'auto 0', padding: '24px 12px' }}>
                        <p style={{ color: 'var(--ink-muted)', fontSize: '0.84rem' }}>
                          Belum ada riwayat pesan dengan {activeTarget.displayName}. Mulai sapa sekarang.
                        </p>
                      </div>
                    ) : (
                      activeThreadMessages.map((msg, idx) => {
                        const prev = idx > 0 ? activeThreadMessages[idx - 1] : null;
                        const msgTimeMs = getChatMessageTimeMs(msg) || toTimestampMs(msg.createdAt);
                        const prevTimeMs = prev
                          ? getChatMessageTimeMs(prev) || toTimestampMs(prev.createdAt)
                          : 0;
                        const dayNow = formatDayDivider(msgTimeMs);
                        const dayPrev = prev ? formatDayDivider(prevTimeMs) : '';
                        const showDay = !prev || dayNow !== dayPrev;
                        const isMine = msg.senderId === meId;
                        const isFailed = msg.deliveryStatus === 'failed';
                        const isUnsent = isMine && !msg.deleted && isMessagePendingOrUnsent(msg, databaseEnabled);
                        const isReadByTarget =
                          isMine &&
                          !msg.deleted &&
                          !isUnsent &&
                          canShowReadReceipt &&
                          targetReadWatermarkMs >= msgTimeMs;

                        return (
                          <div key={msg.id}>
                            {showDay && (
                              <div className="live-chat-day-divider">
                                <span className="mono">{dayNow}</span>
                              </div>
                            )}

                            <div className={`live-chat-msg-wrap ${isMine ? 'is-mine' : 'is-theirs'}`}>
                              <div
                                className={`live-chat-bubble ${isMine ? 'is-mine' : 'is-theirs'} ${msg.deleted ? 'is-deleted' : ''} ${isFailed ? 'is-failed' : ''}`}
                              >
                                {msg.replyTo && !msg.deleted && (
                                  <div className="live-chat-reply-quote">
                                    <span className="mono" style={{ fontSize: '0.66rem', fontWeight: 700 }}>
                                      {msg.replyTo.senderName}
                                    </span>
                                    <span style={{ fontSize: '0.74rem', opacity: 0.85, display: 'block', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                      {msg.replyTo.text}
                                    </span>
                                  </div>
                                )}

                                <div style={{ fontSize: '0.88rem', lineHeight: 1.5, wordBreak: 'break-word' }}>
                                  {msg.deleted ? (
                                    <span style={{ fontStyle: 'italic', opacity: 0.68 }}>
                                      Pesan ditarik oleh pengirim
                                    </span>
                                  ) : (
                                    msg.text
                                  )}
                                </div>

                                <div className="live-chat-msg-meta mono">
                                  {isFailed && (
                                    <button
                                      type="button"
                                      className="live-chat-retry-btn mono"
                                      onClick={() => retryDirectMessage(msg.id)}
                                      title={msg.errorReason || 'Klik untuk mengirim ulang'}
                                    >
                                      <RotateCcw size={10} aria-hidden="true" />
                                      <span>Tidak terkirim</span>
                                    </button>
                                  )}
                                  <span>{formatClock(msgTimeMs)}</span>
                                  {isMine && !msg.deleted && (
                                    <span
                                      className={`live-chat-check ${
                                        isFailed
                                          ? 'is-failed'
                                          : isUnsent
                                            ? 'is-unsent'
                                            : isReadByTarget
                                              ? 'is-read'
                                              : 'is-sent'
                                      }`}
                                      title={
                                        isFailed
                                          ? 'Tidak terkirim'
                                          : isUnsent
                                            ? 'Mengirim / belum terkirim ke server'
                                            : isReadByTarget
                                              ? 'Sudah dibaca'
                                              : 'Terkirim'
                                      }
                                      aria-label={
                                        isUnsent
                                          ? 'Tidak terkirim'
                                          : isReadByTarget
                                            ? 'Sudah dibaca'
                                            : 'Terkirim'
                                      }
                                    >
                                      {isUnsent ? (
                                        <Check size={13} strokeWidth={2.2} aria-hidden="true" />
                                      ) : (
                                        <CheckCheck size={14} strokeWidth={2.2} aria-hidden="true" />
                                      )}
                                    </span>
                                  )}
                                </div>
                              </div>

                              {!msg.deleted && (
                                <div className="live-chat-msg-tools">
                                  {!isFailed && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setReplyingTo(msg);
                                        inputRef.current?.focus();
                                      }}
                                      title="Balas pesan"
                                      aria-label="Balas pesan"
                                    >
                                      <Reply size={13} />
                                    </button>
                                  )}
                                  {isMine && (
                                    <button
                                      type="button"
                                      onClick={() => deleteDirectMessage(msg.id)}
                                      title="Tarik pesan"
                                      aria-label="Tarik pesan"
                                    >
                                      <Trash2 size={13} />
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}

                    {activeThread?.isOtherTyping && (
                      <div className="live-chat-typing mono">
                        <span className="live-chat-typing-dots" aria-hidden="true">
                          <span />
                          <span />
                          <span />
                        </span>
                        <span>{activeTarget.displayName} sedang mengetik...</span>
                      </div>
                    )}
                    <div ref={messagesEndRef} />
                  </div>

                  {/* Composer */}
                  <div className="live-chat-composer-wrap">
                    {replyingTo && (
                      <div className="live-chat-reply-bar">
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <span className="mono" style={{ fontSize: '0.68rem', color: 'var(--accent-cobalt)', fontWeight: 700 }}>
                            Membalas {replyingTo.senderName}
                          </span>
                          <div style={{ fontSize: '0.76rem', color: 'var(--ink-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {replyingTo.text}
                          </div>
                        </div>
                        <button type="button" onClick={() => setReplyingTo(null)} aria-label="Batal balas">
                          <X size={14} />
                        </button>
                      </div>
                    )}

                    <form onSubmit={handleSend} className="live-chat-composer">
                      <input
                        ref={inputRef}
                        value={draft}
                        onChange={handleDraftChange}
                        onBlur={() => {
                          if (activeTarget?.discordId) {
                            setChatTypingState(activeTarget.discordId, false);
                          }
                        }}
                        disabled={!activeChatAccess.allowed || sending}
                        placeholder={
                          activeChatAccess.allowed
                            ? `Kirim pesan ke ${activeTarget.displayName}...`
                            : 'Chat dinonaktifkan oleh aturan privasi'
                        }
                        aria-label="Tulis pesan Live Chat"
                        maxLength={1000}
                      />
                      <button
                        type="submit"
                        disabled={!activeChatAccess.allowed || !draft.trim() || sending}
                        className="action-primary"
                        style={{ padding: '8px 14px', borderRadius: '999px' }}
                        aria-label="Kirim pesan"
                      >
                        <Send size={14} />
                        <span>Kirim</span>
                      </button>
                    </form>
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
