import { useMemo, useState } from 'react';
import { ArrowRight, Lock, Search, X } from 'lucide-react';
import { useAmphoreus } from '../context/AmphoreusContext';
import AmphoreusLogo from './AmphoreusLogo';

const STATIC_PAGES = [
  { id: 'home', title: 'Home', subtitle: 'Orbital sanctuary and live realm chronicle' },
  { id: 'galery', title: 'Galery', subtitle: 'Exhibition plates and community artworks' },
  { id: 'games-connection', title: 'Games Connection', subtitle: 'Member UID directory and squad LFG' },
  { id: 'leaderboard', title: 'Leaderboard', subtitle: 'Realtime XP and voice standings from Discord bot' },
  { id: 'guild', title: 'Adventurer Guild', subtitle: 'Human registry, quests, coins & reputation gates' },
  { id: 'staff', title: 'Staff (GOD Pantheon)', subtitle: 'Primodial, Titan, Olimpus, Demigod' },
  { id: 'event', title: 'Event', subtitle: 'Tournaments, symposiums, and live countdown' },
  { id: 'agenda', title: 'Agenda', subtitle: 'Weekly community schedule and voice channels' },
  { id: 'annocement', title: 'Annocement', subtitle: 'Official GOD decrees and dispatches' },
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
  } = useAmphoreus();
  const [query, setQuery] = useState('');

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const pages = [...STATIC_PAGES];
    if (currentUser) {
      pages.push({ id: 'profile', title: 'Profile Page', subtitle: 'Your Discord avatar, chat & voice ranks' });
    }
    if (canAccessAdmin) {
      pages.push({ id: 'admin', title: 'Admin Dashboard', subtitle: 'GOD Council Control Console' });
    }

    const pageHits = pages
      .filter((p) => !q || p.title.toLowerCase().includes(q) || p.subtitle.toLowerCase().includes(q))
      .map((p) => ({ kind: 'Page', label: p.title, meta: p.subtitle, page: p.id }));

    if (!q) return pageHits;

    const godHits = staff
      .filter((s) => s.name.toLowerCase().includes(q) || s.tier.toLowerCase().includes(q))
      .slice(0, 4)
      .map((s) => ({ kind: `GOD ${s.tier}`, label: s.name, meta: s.title, page: 'staff' }));

    const eventHits = events
      .filter((e) => e.title.toLowerCase().includes(q) || e.game.toLowerCase().includes(q))
      .slice(0, 3)
      .map((e) => ({ kind: 'Event', label: e.title, meta: e.game, page: 'event' }));

    const annHits = announcements
      .filter((a) => a.title.toLowerCase().includes(q))
      .slice(0, 3)
      .map((a) => ({ kind: 'Annocement', label: a.title, meta: a.category, page: 'annocement' }));

    return [...pageHits, ...godHits, ...eventHits, ...annHits];
  }, [query, currentUser, canAccessAdmin, staff, events, announcements]);

  if (!commandPaletteOpen) return null;

  const choose = (page) => {
    if (page === 'profile' && currentUser) {
      openProfilePage(currentUser.discordId);
    } else {
      navigate(page);
    }
    setCommandPaletteOpen(false);
    setQuery('');
  };

  return (
    <div
      className="scrim-center"
      role="dialog"
      aria-modal="true"
      aria-label="Command Search"
      onClick={() => setCommandPaletteOpen(false)}
    >
      <div className="center-sheet" onClick={(e) => e.stopPropagation()} style={{ padding: '26px' }}>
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
            placeholder="Jump to page, GOD order, event, or dispatch..."
            style={{
              flex: 1,
              background: 'transparent',
              border: 'none',
              outline: 'none',
              fontSize: '1rem',
            }}
          />
          <AmphoreusLogo size={22} showText={false} />
          <button type="button" onClick={() => setCommandPaletteOpen(false)} aria-label="Close search">
            <X size={18} color="var(--ink-secondary)" />
          </button>
        </div>

        <div className="stream-list" style={{ marginTop: '8px' }}>
          {results.length === 0 ? (
            <p style={{ padding: '20px 0', color: 'var(--ink-muted)', fontSize: '0.9rem' }}>
              No matching records in the Amphoreus Chronicle.
            </p>
          ) : (
            results.map((item, idx) => {
              const locked = !isGuildRegistered && item.page !== 'home';
              return (
                <button
                  key={`${item.kind}-${item.label}-${idx}`}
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
            })
          )}
        </div>
      </div>
    </div>
  );
}
