import { useEffect, useRef, useState } from 'react';
import { BookOpen, ChevronDown, Coins, Compass, Copy, Gamepad2, Lock, LogOut, MessageCircle, Shield, User, Users } from 'lucide-react';
import { useAmphoreus } from '../context/AmphoreusContext';
import ReputationBadge from './ReputationBadge';
import TierBadge, { GodBadge } from './TierBadge';
import TitleChip from './TitleChip';
import { UserStatusDot, UserStatusPill } from './UserStatusDot';

export default function ProfileDropdown() {
  const {
    currentUser,
    isGuildRegistered,
    setGuildModalOpen,
    canAccessAdmin,
    setAdminTab,
    getMemberStanding,
    getTitleById,
    getMemberAdventurer,
    myStatusState,
    setSettingsOpen,
    myFriends,
    incomingFriendRequests,
    totalUnreadChatMessages,
    openChatWithUser,
    openProfilePage,
    navigate,
    logout,
    notify,
  } = useAmphoreus();

  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  if (!currentUser) return null;

  const standing = getMemberStanding(currentUser.discordId, currentUser.username);
  const stats = standing.record || {
    xp: 0,
    chatXp: 0,
    voiceXp: 0,
    level: 1,
    messages: 0,
    voiceMinutes: 0,
    coins: currentUser.coins ?? 250,
    reputation: currentUser.reputation ?? 0,
    equippedTitleId: currentUser.equippedTitleId || '',
  };
  const equippedTitle = getTitleById(stats.equippedTitleId || currentUser.equippedTitleId);
  const advRecord = getMemberAdventurer(currentUser.discordId, currentUser.username);
  const voiceHours = Math.floor((stats.voiceMinutes || 0) / 60);
  const voiceMins = (stats.voiceMinutes || 0) % 60;
  const levelProgress = Math.min(100, Math.round(((stats.xp % 1200) / 1200) * 100));

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(`@${currentUser.username}`);
      notify(`Copied @${currentUser.username}`, 'success');
    } catch {
      notify('Copy failed.', 'error');
    }
  };

  return (
    <div className="profile-menu-wrap" ref={wrapRef}>
      <button
        type="button"
        className={`profile-trigger ${open ? 'open' : ''}`}
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
      >
        <span className="avatar-status-anchor" style={{ flexShrink: 0 }}>
          <img src={currentUser.avatar} alt={currentUser.displayName} className="avatar-circle" />
          <span className="avatar-status-corner">
            <UserStatusDot status={myStatusState?.status} size="sm" />
          </span>
        </span>
        <span className="profile-trigger-name hide-tablet">
          {currentUser.displayName}
        </span>
        {(incomingFriendRequests.length > 0 || totalUnreadChatMessages > 0) && (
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
          style={{
            color: 'var(--ink-muted)',
            flexShrink: 0,
            transform: open ? 'rotate(180deg)' : 'rotate(0deg)',
            transition: 'transform 0.25s ease',
          }}
        />
      </button>

      {open && (
        <div className="profile-popover" role="menu" aria-label="Profile Menu">
          {/* Identity & Discord Avatar */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <span className="avatar-status-anchor" style={{ flexShrink: 0 }}>
              <img
                src={currentUser.avatar}
                alt={currentUser.displayName}
                className="avatar-circle"
                style={{ width: '48px', height: '48px' }}
              />
              <span className="avatar-status-corner">
                <UserStatusDot status={myStatusState?.status} size="md" />
              </span>
            </span>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ fontWeight: 700, fontSize: '0.96rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {currentUser.displayName}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '2px' }}>
                <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>
                  @{currentUser.username}
                </span>
                <button type="button" onClick={handleCopy} title="Copy Discord username" style={{ color: 'var(--ink-muted)' }}>
                  <Copy size={11} />
                </button>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap', marginTop: '5px' }}>
                <GodBadge hasGodRole={currentUser.hasGodRole} tier={currentUser.tier} compact />
                <TierBadge tier={currentUser.tier} showRank />
                {equippedTitle && <TitleChip title={equippedTitle} compact />}
              </div>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  setSettingsOpen(true);
                }}
                title="Ubah status user di Settings"
                style={{
                  marginTop: '6px',
                  padding: 0,
                  background: 'transparent',
                  border: 'none',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                }}
              >
                <UserStatusPill
                  status={myStatusState?.status}
                  mode={myStatusState?.mode}
                  activityText={myStatusState?.activityText}
                  showMode
                  compact
                />
              </button>
            </div>
          </div>

          {/* 3-Mode Leaderboard Positions */}
          <div className="profile-rank-row">
            <div className="profile-rank-cell">
              <span className="field-label" style={{ fontSize: '0.62rem' }}>Combined</span>
              <span className="mono" style={{ fontWeight: 700, fontSize: '0.95rem', color: 'var(--accent-terracotta)' }}>
                {standing.combinedRank ? `#${standing.combinedRank}` : 'Unranked'}
              </span>
            </div>
            <div className="profile-rank-cell">
              <span className="field-label" style={{ fontSize: '0.62rem' }}>Chat Rank</span>
              <span className="mono" style={{ fontWeight: 700, fontSize: '0.95rem', color: 'var(--accent-cobalt)' }}>
                {standing.chatRank ? `#${standing.chatRank}` : 'Unranked'}
              </span>
            </div>
            <div className="profile-rank-cell">
              <span className="field-label" style={{ fontSize: '0.62rem' }}>Voice Rank</span>
              <span className="mono" style={{ fontWeight: 700, fontSize: '0.95rem', color: 'var(--accent-laurel)' }}>
                {standing.voiceRank ? `#${standing.voiceRank}` : 'Unranked'}
              </span>
            </div>
          </div>

          {/* Live Voice, Chat & Point Telemetry */}
          <div style={{ padding: '12px 0', borderBottom: '1px solid var(--rule-hairline)', display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '0.82rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--ink-muted)' }}>Total Voice</span>
              <span className="mono" style={{ fontWeight: 600 }}>{voiceHours}h {voiceMins}m</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--ink-muted)' }}>Total Chat</span>
              <span className="mono" style={{ fontWeight: 600 }}>{(stats.messages || 0).toLocaleString()} msgs</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ color: 'var(--ink-muted)' }}>Coins &amp; Reputasi</span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                <span className="mono" style={{ fontWeight: 600, color: 'var(--accent-bronze)' }}>
                  <Coins size={11} style={{ display: 'inline', marginRight: '3px' }} />
                  {(stats.coins ?? 250).toLocaleString()}
                </span>
                <ReputationBadge reputation={stats.reputation ?? 0} showScore />
              </span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--ink-muted)' }}>Total Points</span>
              <span className="mono" style={{ fontWeight: 600, color: 'var(--accent-bronze)' }}>
                {(stats.xp || 0).toLocaleString()} XP (LV {stats.level || 1})
              </span>
            </div>
            <div className="xp-track" style={{ width: '100%', marginTop: '2px' }}>
              <div className="xp-fill" style={{ width: `${Math.max(8, levelProgress)}%` }} />
            </div>
          </div>

          {/* Navigation & Admin Actions */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', marginTop: '10px' }}>
            <button
              type="button"
              className="profile-menu-btn"
              onClick={() => {
                setOpen(false);
                if (!isGuildRegistered) {
                  setGuildModalOpen(true);
                } else {
                  navigate('guild');
                }
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '9px' }}>
                <Compass size={15} color={isGuildRegistered ? 'var(--accent-bronze)' : 'var(--accent-terracotta)'} />
                <span>Adventurer Guild</span>
              </span>
              <span className="mono" style={{ fontSize: '0.68rem', color: advRecord?.guildRace ? 'var(--accent-laurel)' : 'var(--accent-terracotta)', fontWeight: 700 }}>
                {advRecord?.guildRace ? `${advRecord.guildRace} · ${advRecord.guildClass}` : 'DAFTAR SEKARANG'}
              </span>
            </button>

            <button
              type="button"
              className="profile-menu-btn"
              onClick={() => {
                setOpen(false);
                openProfilePage(currentUser.discordId, 'overview');
              }}
              style={!isGuildRegistered ? { opacity: 0.68 } : undefined}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '9px' }}>
                <User size={15} color="var(--accent-cobalt)" />
                <span>Profile Page</span>
              </span>
              {!isGuildRegistered ? (
                <span className="mono" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '0.66rem', color: 'var(--ink-muted)' }}>
                  <Lock size={11} />
                  <span>TERKUNCI</span>
                </span>
              ) : (
                <span className="mono" style={{ fontSize: '0.7rem', color: 'var(--ink-muted)' }}>LV {stats.level || 1}</span>
              )}
            </button>

            <button
              type="button"
              className="profile-menu-btn"
              onClick={() => {
                setOpen(false);
                openChatWithUser();
              }}
              style={!isGuildRegistered ? { opacity: 0.68 } : undefined}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '9px' }}>
                <MessageCircle size={15} color="var(--accent-cobalt)" />
                <span>Live Chat</span>
              </span>
              {!isGuildRegistered ? (
                <span className="mono" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '0.66rem', color: 'var(--ink-muted)' }}>
                  <Lock size={11} />
                  <span>TERKUNCI</span>
                </span>
              ) : totalUnreadChatMessages > 0 ? (
                <span className="live-chat-unread-pill is-pulsing mono">
                  {totalUnreadChatMessages} Belum Dibaca
                </span>
              ) : (
                <span className="mono" style={{ fontSize: '0.7rem', color: 'var(--ink-muted)' }}>
                  DM
                </span>
              )}
            </button>

            <button
              type="button"
              className="profile-menu-btn"
              onClick={() => {
                setOpen(false);
                openProfilePage(currentUser.discordId, 'friends');
              }}
              style={!isGuildRegistered ? { opacity: 0.68 } : undefined}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '9px' }}>
                <Users size={15} color="var(--accent-laurel)" />
                <span>Friendlist &amp; Cari User</span>
              </span>
              {!isGuildRegistered ? (
                <span className="mono" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '0.66rem', color: 'var(--ink-muted)' }}>
                  <Lock size={11} />
                  <span>TERKUNCI</span>
                </span>
              ) : incomingFriendRequests.length > 0 ? (
                <span
                  className="mono"
                  style={{
                    fontSize: '0.66rem',
                    fontWeight: 700,
                    padding: '2px 7px',
                    borderRadius: '999px',
                    background: 'color-mix(in srgb, var(--accent-terracotta) 16%, transparent)',
                    color: 'var(--accent-terracotta)',
                  }}
                >
                  +{incomingFriendRequests.length} Baru
                </span>
              ) : (
                <span className="mono" style={{ fontSize: '0.7rem', color: 'var(--ink-muted)' }}>
                  {myFriends.length} Teman
                </span>
              )}
            </button>

            {canAccessAdmin && (
              <button
                type="button"
                className="profile-menu-btn"
                onClick={() => {
                  setOpen(false);
                  setAdminTab('overview');
                  navigate('admin');
                }}
                style={{ color: 'var(--accent-terracotta)' }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '9px' }}>
                  <Shield size={15} />
                  <span>Admin Dashboard</span>
                </span>
                <span className="mono" style={{ fontSize: '0.7rem' }}>{currentUser.tier}</span>
              </button>
            )}

            <button
              type="button"
              className="profile-menu-btn"
              onClick={() => {
                setOpen(false);
                navigate('wiki');
              }}
              style={!isGuildRegistered ? { opacity: 0.68 } : undefined}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '9px' }}>
                <BookOpen size={15} color="var(--accent-bronze)" />
                <span>Wiki &amp; Panduan</span>
              </span>
              {!isGuildRegistered ? (
                <span className="mono" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '0.66rem', color: 'var(--ink-muted)' }}>
                  <Lock size={11} />
                  <span>TERKUNCI</span>
                </span>
              ) : (
                <span className="mono" style={{ fontSize: '0.7rem', color: 'var(--ink-muted)' }}>CODEX</span>
              )}
            </button>

            <button
              type="button"
              className="profile-menu-btn"
              onClick={() => {
                setOpen(false);
                navigate('games-connection');
              }}
              style={!isGuildRegistered ? { opacity: 0.68 } : undefined}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '9px' }}>
                <Gamepad2 size={15} color="var(--accent-laurel)" />
                <span>My Linked Games</span>
              </span>
              {!isGuildRegistered && (
                <span className="mono" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '0.66rem', color: 'var(--ink-muted)' }}>
                  <Lock size={11} />
                  <span>TERKUNCI</span>
                </span>
              )}
            </button>

            <button
              type="button"
              className="profile-menu-btn"
              onClick={() => {
                setOpen(false);
                logout();
              }}
              style={{ color: 'var(--ink-muted)', marginTop: '4px', borderTop: '1px solid var(--rule-hairline)', borderRadius: '0 0 10px 10px', paddingTop: '12px' }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '9px' }}>
                <LogOut size={15} />
                <span>Disconnect Discord</span>
              </span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
