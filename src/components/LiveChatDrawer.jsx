import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Ban,
  CheckCheck,
  Lock,
  MessageCircle,
  Reply,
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
import { searchCitizens } from '../utils/friendHelpers';
import { UserStatusDot, UserStatusPill } from './UserStatusDot';
import TierBadge from './TierBadge';

function formatClock(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
}

function formatDayDivider(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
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

  // Keep read state synced cleanly when opening a thread
  useEffect(() => {
    if (chatDrawerOpen && activeChatTargetId) {
      markChatThreadRead(activeChatTargetId);
    }
  }, [activeChatTargetId, chatDrawerOpen, markChatThreadRead]);

  // Auto-scroll conversation to latest message
  useEffect(() => {
    if (chatDrawerOpen && activeChatTargetId) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [activeChatTargetId, activeThreadMessages.length, chatDrawerOpen]);

  // Keyboard Escape handling
  useEffect(() => {
    if (!chatDrawerOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (replyingTo) {
          setReplyingTo(null);
        } else {
          setChatDrawerOpen(false);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [chatDrawerOpen, replyingTo, setChatDrawerOpen]);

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
    if (result?.ok) {
      setDraft('');
      setReplyingTo(null);
      setChatTypingState(activeTarget.discordId, false);
    }
  };

  const latestOutgoingId = (() => {
    for (let i = activeThreadMessages.length - 1; i >= 0; i -= 1) {
      const m = activeThreadMessages[i];
      if (m.senderId === meId && !m.deleted) return m.id;
    }
    return null;
  })();

  const canShowReadReceipt = Boolean(
    activeTarget &&
      myPrivacySettings.showReadReceipts &&
      activeTargetPrivacy?.showReadReceipts &&
      activeThread?.lastReadAt?.[activeTarget.discordId]
  );
  const targetLastReadMs = canShowReadReceipt
    ? new Date(activeThread.lastReadAt[activeTarget.discordId]).getTime()
    : 0;

  return (
    <div
      className="scrim-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Amphoreus Live Chat"
      onClick={() => setChatDrawerOpen(false)}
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
                  <span className="live-chat-badge mono">{totalUnreadChatMessages} BARU</span>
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
                setChatDrawerOpen(false);
                setSettingsOpen(true);
              }}
            >
              <Settings size={15} />
            </button>
            <button
              type="button"
              onClick={() => setChatDrawerOpen(false)}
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
                setChatDrawerOpen(false);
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
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    role="tab"
                    aria-selected={filterTab === f.id}
                    className={`stats-pill-btn ${filterTab === f.id ? 'active' : ''}`}
                    onClick={() => setFilterTab(f.id)}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="live-chat-thread-list">
                {filteredThreads.length > 0 && (
                  <>
                    <span className="field-label" style={{ padding: '6px 4px 4px' }}>
                      Percakapan Aktif ({filteredThreads.length})
                    </span>
                    {filteredThreads.map((t) => {
                      const isSel = activeChatTargetId === t.otherId;
                      const st = getMaskedChatStatus(t.otherId);
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => selectConversation(t.otherId)}
                          className={`live-chat-thread-row ${isSel ? 'active' : ''}`}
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
                              <strong style={{ fontSize: '0.88rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                {t.counterpart.displayName}
                              </strong>
                              <span className="mono" style={{ fontSize: '0.66rem', color: 'var(--ink-muted)', flexShrink: 0 }}>
                                {formatClock(t.lastMessageAt)}
                              </span>
                            </span>
                            <span style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px', marginTop: '2px' }}>
                              <span
                                style={{
                                  fontSize: '0.76rem',
                                  color: t.isOtherTyping ? 'var(--accent-laurel)' : 'var(--ink-muted)',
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
                              {t.unreadCount > 0 && (
                                <span className="live-chat-unread-pill mono">{t.unreadCount}</span>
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
                        onClick={() => setActiveChatTargetId(null)}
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
                          setChatDrawerOpen(false);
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
                        const dayNow = formatDayDivider(msg.createdAt);
                        const dayPrev = prev ? formatDayDivider(prev.createdAt) : '';
                        const showDay = !prev || dayNow !== dayPrev;
                        const isMine = msg.senderId === meId;
                        const isLatestMine = msg.id === latestOutgoingId;
                        const isReadByTarget =
                          isLatestMine &&
                          canShowReadReceipt &&
                          targetLastReadMs >= new Date(msg.createdAt || 0).getTime();

                        return (
                          <div key={msg.id}>
                            {showDay && (
                              <div className="live-chat-day-divider">
                                <span className="mono">{dayNow}</span>
                              </div>
                            )}

                            <div className={`live-chat-msg-wrap ${isMine ? 'is-mine' : 'is-theirs'}`}>
                              <div className={`live-chat-bubble ${isMine ? 'is-mine' : 'is-theirs'} ${msg.deleted ? 'is-deleted' : ''}`}>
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
                                  <span>{formatClock(msg.createdAt)}</span>
                                  {isReadByTarget && (
                                    <span className="live-chat-read-flag" title="Dibaca">
                                      <CheckCheck size={12} aria-hidden="true" />
                                      <span>Dibaca</span>
                                    </span>
                                  )}
                                </div>
                              </div>

                              {!msg.deleted && (
                                <div className="live-chat-msg-tools">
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
