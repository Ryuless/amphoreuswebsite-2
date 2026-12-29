import { useMemo, useState } from 'react';
import { ArrowRight, Calendar, Check, Clock, Compass, Lock, MessageCircle, Search, UserCheck, UserPlus, Users, X } from 'lucide-react';
import { useAmphoreus } from '../context/AmphoreusContext';
import { WIKI_BOT_COMMANDS } from '../data/wikiData';
import { searchCitizens } from '../utils/friendHelpers';
import AmphoreusLogo from './AmphoreusLogo';
import TierBadge from './TierBadge';
import { UserStatusDot } from './UserStatusDot';

const STATIC_PAGES = [
  { id: 'home', title: 'Home', subtitle: 'Halaman utama, pengumuman, & status server live' },
  { id: 'galery', title: 'Galery', subtitle: 'Kumpulan karya visual & gambar dari member' },
  { id: 'games-connection', title: 'Games Connection', subtitle: 'Daftar UID game member & cari teman mabar' },
  { id: 'leaderboard', title: 'Leaderboard', subtitle: 'Papan peringkat XP chat, voice, dan level dari Discord' },
  { id: 'guild', title: 'Adventurer Guild', subtitle: 'Pendaftaran member, quest harian, rank F-SSS & reputasi' },
  { id: 'shop', title: 'Treasury Shop', subtitle: 'Tukar Coins untuk Scroll EXP, Buff XP, Kosmetik & Title' },
  { id: 'transfer', title: 'Transfer Coins', subtitle: 'Kirim Coins antar member Discord & cek riwayat transfer' },
  { id: 'staff', title: 'Dewan GOD', subtitle: 'Primodial, Titan, Olimpus, Demigod' },
  { id: 'event', title: 'Event', subtitle: 'Turnamen, acara komunitas, dan jadwal mabar' },
  { id: 'agenda', title: 'Agenda', subtitle: 'Jadwal kegiatan mingguan dan obrolan voice' },
  { id: 'annocement', title: 'Annocement', subtitle: 'Pengumuman dan info resmi dari Dewan GOD' },
  { id: 'wiki', title: 'Wiki & Panduan', subtitle: 'Panduan lengkap server Discord, fitur website, bot & commands' },
];

export default function CommandPalette() {
  const {
    commandPaletteOpen,
    setCommandPaletteOpen,
    navigate,
    openProfilePage,
    currentUser,
    isGuildRegistered,
    canAccessAdmin,
    staff,
    events,
    announcements,
    citizenDirectory,
    getFriendRelation,
    getMemberStatus,
    sendFriendRequest,
    acceptFriendRequest,
    declineOrCancelFriendRequest,
    openChatWithUser,
  } = useAmphoreus();
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState('all');

  const citizenHits = useMemo(() => {
    const rel = getFriendRelation;
    const meId = currentUser?.discordId;
    const visibleDirectory = citizenDirectory.filter((c) => {
      if (!c.privacySettings?.hideFromSearch) return true;
      if (meId && c.discordId === meId) return true;
      return rel(c.discordId).kind === 'friends';
    });
    const matched = searchCitizens(visibleDirectory, query);
    return matched.slice(0, query.trim() ? 10 : 5);
  }, [citizenDirectory, query, currentUser?.discordId, getFriendRelation]);

  const pageHits = useMemo(() => {
    const q = query.trim().toLowerCase();
    const pages = [...STATIC_PAGES];
    if (currentUser) {
      pages.push({ id: 'profile', title: 'Profile & Friendlist', subtitle: 'Profil Anda, daftar teman, dan cari member lain' });
    }
    if (canAccessAdmin) {
      pages.push({ id: 'admin', title: 'Admin Dashboard', subtitle: 'Konsol Pengaturan Dewan GOD' });
    }

    const filtered = pages
      .filter((p) => !q || p.title.toLowerCase().includes(q) || p.subtitle.toLowerCase().includes(q))
      .map((p) => ({ kind: 'Page', label: p.title, meta: p.subtitle, page: p.id }));

    return !q && scope === 'all' ? filtered.slice(0, 6) : filtered;
  }, [query, scope, currentUser, canAccessAdmin]);

  const archiveHits = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      const limitEach = scope === 'archive' ? 4 : 2;
      return [
        ...events.slice(0, limitEach).map((e) => ({ kind: 'Event', label: e.title, meta: e.game || e.category, page: 'event' })),
        ...announcements.slice(0, limitEach).map((a) => ({ kind: 'Annocement', label: a.title, meta: a.category || 'Decree', page: 'annocement' })),
        ...staff.slice(0, limitEach).map((s) => ({ kind: `GOD ${s.tier}`, label: s.name, meta: s.title, page: 'staff' })),
      ];
    }

    const godHits = staff
      .filter((s) => s.name.toLowerCase().includes(q) || s.tier.toLowerCase().includes(q))
      .slice(0, 4)
      .map((s) => ({ kind: `GOD ${s.tier}`, label: s.name, meta: s.title, page: 'staff' }));

    const eventHits = events
      .filter((e) => e.title.toLowerCase().includes(q) || (e.game || '').toLowerCase().includes(q))
      .slice(0, 3)
      .map((e) => ({ kind: 'Event', label: e.title, meta: e.game, page: 'event' }));

    const annHits = announcements
      .filter((a) => a.title.toLowerCase().includes(q))
      .slice(0, 3)
      .map((a) => ({ kind: 'Annocement', label: a.title, meta: a.category, page: 'annocement' }));

    const cmdHits = WIKI_BOT_COMMANDS
      .filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          c.summary.toLowerCase().includes(q) ||
          c.category.toLowerCase().includes(q)
      )
      .slice(0, 3)
      .map((c) => ({ kind: 'Bot Command', label: c.name, meta: c.summary.slice(0, 62), page: 'wiki' }));

    return [...godHits, ...eventHits, ...annHits, ...cmdHits];
  }, [query, scope, staff, events, announcements]);

  if (!commandPaletteOpen) return null;

  const choose = (page) => {
    if (page === 'profile' && currentUser) {
      openProfilePage(currentUser.discordId, 'overview');
    } else {
      navigate(page);
    }
    setCommandPaletteOpen(false);
    setQuery('');
  };

  const openCitizen = (citizen) => {
    openProfilePage(citizen.discordId, 'overview');
    setCommandPaletteOpen(false);
    setQuery('');
  };

  const showCitizens = (scope === 'all' || scope === 'users') && citizenHits.length > 0;
  const showPages = (scope === 'all' || scope === 'pages') && pageHits.length > 0;
  const showArchive = (scope === 'all' || scope === 'archive') && archiveHits.length > 0;

  return (
    <div
      className="scrim-center"
      role="dialog"
      aria-modal="true"
      aria-label="Global Search User and Command Palette"
      onClick={() => setCommandPaletteOpen(false)}
    >
      <div className="center-sheet" onClick={(e) => e.stopPropagation()} style={{ padding: '24px' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '12px',
            borderBottom: '1.5px solid var(--rule-strong)',
            paddingBottom: '14px',
          }}
        >
          <Search size={18} color="var(--accent-terracotta)" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari nama user, @username, halaman, event, atau dekret..."
            style={{
              flex: 1,
              background: 'transparent',
              border: 'none',
              outline: 'none',
              fontSize: '0.98rem',
            }}
          />
          <AmphoreusLogo size={22} showText={false} />
          <button type="button" onClick={() => setCommandPaletteOpen(false)} aria-label="Close search">
            <X size={18} color="var(--ink-secondary)" />
          </button>
        </div>

        <div className="palette-filter-row">
          {[
            { id: 'all', label: 'Semua' },
            { id: 'users', label: `Member Amphoreus (${citizenDirectory.length})` },
            { id: 'pages', label: 'Halaman' },
            { id: 'archive', label: 'Event & Arsip' },
          ].map((tabItem) => (
            <button
              key={tabItem.id}
              type="button"
              onClick={() => setScope(tabItem.id)}
              className={`palette-filter-pill ${scope === tabItem.id ? 'active' : ''}`}
            >
              {tabItem.label}
            </button>
          ))}
        </div>

        <div className="stream-list" style={{ marginTop: '6px' }}>
          {showCitizens && (
            <div className="palette-group">
              <div className="palette-group-head">
                <span className="field-label" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', color: 'var(--accent-terracotta)' }}>
                  <Users size={12} aria-hidden="true" />
                  <span>Member Amphoreus ({citizenHits.length})</span>
                </span>
                <span className="mono palette-group-note">Profil member &amp; tambah teman</span>
              </div>

              {citizenHits.map((citizen) => {
                const locked = !isGuildRegistered;
                const rel = getFriendRelation(citizen.discordId);
                const citizenStatus = getMemberStatus(citizen.discordId);
                return (
                  <div
                    key={citizen.discordId}
                    className="stream-row interactive palette-user-row"
                    onClick={() => openCitizen(citizen)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        openCitizen(citizen);
                      }
                    }}
                    style={{ opacity: locked ? 0.72 : 1 }}
                  >
                    <div className="palette-user-left">
                      <span className="avatar-status-anchor" style={{ flexShrink: 0 }}>
                        {citizen.avatar ? (
                          <img src={citizen.avatar} alt={citizen.displayName} className="avatar-circle" style={{ width: '36px', height: '36px' }} />
                        ) : (
                          <span className="admin-operator-fallback" style={{ width: '36px', height: '36px', flexShrink: 0 }}>
                            {citizen.displayName?.charAt(0).toUpperCase() || 'C'}
                          </span>
                        )}
                        <span className="avatar-status-corner">
                          <UserStatusDot status={citizenStatus.status} size="sm" />
                        </span>
                      </span>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '7px', flexWrap: 'wrap' }}>
                          <strong style={{ fontSize: '0.92rem' }}>{citizen.displayName}</strong>
                          <TierBadge tier={citizen.tier} />
                          {locked && <Lock size={11} color="var(--accent-terracotta)" aria-hidden="true" />}
                        </div>
                        <div className="mono" style={{ fontSize: '0.7rem', color: 'var(--ink-muted)' }}>
                          @{citizen.username || 'citizen'}
                          {citizen.guildRace ? ` · ${citizen.guildRace} ${citizen.guildClass}` : ''}
                          {citizen.level ? ` · LV ${citizen.level}` : ''}
                        </div>
                      </div>
                    </div>

                    <div
                      className="palette-user-actions"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {rel.kind === 'self' ? (
                        <span className="mono" style={{ fontSize: '0.68rem', color: 'var(--ink-muted)' }}>ANDA</span>
                      ) : rel.kind === 'friends' ? (
                        <span className="friend-chip is-friend mono">
                          <UserCheck size={12} aria-hidden="true" />
                          <span>Teman</span>
                        </span>
                      ) : rel.kind === 'outgoing_pending' ? (
                        <button
                          type="button"
                          className="friend-chip is-pending mono"
                          onClick={() => declineOrCancelFriendRequest(citizen.discordId)}
                          title="Klik untuk membatalkan permintaan"
                        >
                          <Clock size={12} aria-hidden="true" />
                          <span>Pending</span>
                        </button>
                      ) : rel.kind === 'incoming_pending' ? (
                        <button
                          type="button"
                          className="friend-chip is-accept mono"
                          onClick={() => acceptFriendRequest(citizen.discordId)}
                        >
                          <Check size={12} aria-hidden="true" />
                          <span>Terima</span>
                        </button>
                      ) : rel.kind === 'blocked_by_me' || rel.kind === 'blocked_by_them' ? (
                        <span className="mono" style={{ fontSize: '0.68rem', color: 'var(--accent-terracotta)' }}>BLOCKED</span>
                      ) : citizen.privacySettings?.autoRejectFriends ? (
                        <span className="friend-chip mono" style={{ color: 'var(--ink-muted)' }}>
                          <span>Auto-Reject</span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          className="friend-chip is-add mono"
                          onClick={() => sendFriendRequest(citizen)}
                        >
                          <UserPlus size={12} aria-hidden="true" />
                          <span>Add Friend</span>
                        </button>
                      )}
                      {rel.kind !== 'self' && currentUser && rel.kind !== 'blocked_by_me' && rel.kind !== 'blocked_by_them' && (
                        <button
                          type="button"
                          className="friend-chip mono"
                          onClick={() => {
                            setCommandPaletteOpen(false);
                            openChatWithUser(citizen);
                          }}
                          title="Kirim Live Chat"
                        >
                          <MessageCircle size={12} aria-hidden="true" />
                          <span>Chat</span>
                        </button>
                      )}
                      <ArrowRight size={14} color="var(--ink-muted)" aria-hidden="true" />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {showPages && (
            <div className="palette-group">
              <div className="palette-group-head">
                <span className="field-label" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', color: 'var(--accent-cobalt)' }}>
                  <Compass size={12} aria-hidden="true" />
                  <span>Pages ({pageHits.length})</span>
                </span>
                <span className="mono palette-group-note">Halaman &amp; navigasi website</span>
              </div>

              {pageHits.map((item, idx) => {
                const locked = !isGuildRegistered && item.page !== 'home';
                return (
                  <button
                    key={`page-${item.page}-${idx}`}
                    type="button"
                    className="stream-row interactive"
                    onClick={() => choose(item.page)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '13px 4px',
                      textAlign: 'left',
                      gap: '12px',
                      width: '100%',
                      opacity: locked ? 0.68 : 1,
                    }}
                  >
                    <div>
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', fontWeight: 600 }}>
                        <span>{item.label}</span>
                        {locked && <Lock size={12} color="var(--accent-terracotta)" aria-hidden="true" />}
                      </div>
                      <div className="mono" style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>
                        {locked ? 'Pages / Perlu Pendaftaran Guild' : `Pages / ${item.meta}`}
                      </div>
                    </div>
                    {locked ? <Lock size={14} color="var(--ink-muted)" /> : <ArrowRight size={15} color="var(--ink-muted)" />}
                  </button>
                );
              })}
            </div>
          )}

          {showArchive && (
            <div className="palette-group">
              <div className="palette-group-head">
                <span className="field-label" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', color: 'var(--accent-bronze)' }}>
                  <Calendar size={12} aria-hidden="true" />
                  <span>Event &amp; Arsip ({archiveHits.length})</span>
                </span>
                <span className="mono palette-group-note">Event komunitas, dekret &amp; Dewan GOD</span>
              </div>

              {archiveHits.map((item, idx) => {
                const locked = !isGuildRegistered;
                return (
                  <button
                    key={`archive-${item.kind}-${item.label}-${idx}`}
                    type="button"
                    className="stream-row interactive"
                    onClick={() => choose(item.page)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '13px 4px',
                      textAlign: 'left',
                      gap: '12px',
                      width: '100%',
                      opacity: locked ? 0.68 : 1,
                    }}
                  >
                    <div>
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', fontWeight: 600 }}>
                        <span>{item.label}</span>
                        {locked && <Lock size={12} color="var(--accent-terracotta)" aria-hidden="true" />}
                      </div>
                      <div className="mono" style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>
                        {locked ? `${item.kind} / Perlu Pendaftaran Guild` : `${item.kind} / ${item.meta}`}
                      </div>
                    </div>
                    {locked ? <Lock size={14} color="var(--ink-muted)" /> : <ArrowRight size={15} color="var(--ink-muted)" />}
                  </button>
                );
              })}
            </div>
          )}

          {!showCitizens && !showPages && !showArchive && (
            <p style={{ padding: '24px 0', color: 'var(--ink-muted)', fontSize: '0.9rem', textAlign: 'center' }}>
              Tidak ditemukan member, halaman, atau arsip yang sesuai dengan pencarian tersebut.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
