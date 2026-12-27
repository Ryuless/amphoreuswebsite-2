import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, ArrowUpRight, ChevronDown, Compass, Heart, Lock, Radio } from 'lucide-react';
import { useAmphoreus } from '../context/AmphoreusContext';
import { getLevelProgress } from '../utils/levelHelpers';
import { GOD_HIERARCHY } from '../data/seedData';
import { DISCORD_CONFIG } from '../utils/discordAuth';
import { AnimatedNumber, ChaliceAstrolabe, FilmstripTrack, Reveal } from '../components/MotionPrimitives';
import RetentionCountdown from '../components/RetentionCountdown';
import TierBadge from '../components/TierBadge';

function useLiveCountdown(targetIso) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  if (!targetIso) return 'LIVE';
  const diff = new Date(targetIso).getTime() - now;
  if (Number.isNaN(diff) || diff <= 0) return 'LIVE NOW';

  const days = Math.floor(diff / 86400000);
  const hours = Math.floor((diff % 86400000) / 3600000);
  const mins = Math.floor((diff % 3600000) / 60000);
  const secs = Math.floor((diff % 60000) / 1000);
  return `${days}d ${String(hours).padStart(2, '0')}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
}

function formatShortDate(iso) {
  try {
    return new Intl.DateTimeFormat('en-GB', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export default function HomePage() {
  const {
    navigate,
    botStatus,
    staff,
    leaderboard,
    chatLeaderboard,
    voiceLeaderboard,
    levelLeaderboard,
    events,
    announcements,
    gallery,
    currentUser,
    isGuildRegistered,
    setAuthModalOpen,
    setGuildModalOpen,
    toggleEventRsvp,
  } = useAmphoreus();

  const [selectedTierId, setSelectedTierId] = useState('Primodial');
  const [expandedDispatchId, setExpandedDispatchId] = useState(null);
  const [activeEventIdx, setActiveEventIdx] = useState(0);
  const [homeLbMode, setHomeLbMode] = useState('both');

  const staffCounts = useMemo(() => {
    const counts = {};
    GOD_HIERARCHY.forEach((t) => {
      counts[t.id] = staff.filter((s) => s.tier === t.name).length;
    });
    return counts;
  }, [staff]);

  const activeEvent = events[activeEventIdx] || events[0];
  const countdownText = useLiveCountdown(activeEvent?.startsAt);
  const homeLbList =
    homeLbMode === 'chat'
      ? chatLeaderboard
      : homeLbMode === 'voice'
        ? voiceLeaderboard
        : homeLbMode === 'level'
          ? levelLeaderboard
          : leaderboard;
  const homeLbMetric = homeLbMode === 'chat' ? 'chatXp' : homeLbMode === 'voice' ? 'voiceXp' : 'xp';
  const maxXp = homeLbList[0]?.[homeLbMetric] || 1;
  const topFive = homeLbList.slice(0, 5);

  const getHomeLbCell = (member) => {
    if (homeLbMode === 'level') {
      const prog = getLevelProgress(member.xp, member.level);
      return {
        pct: Math.max(8, prog.percent),
        text: `LV ${prog.level} · ${prog.percent}%`,
        color: 'var(--accent-bronze)',
      };
    }
    const val = member[homeLbMetric] || 0;
    return {
      pct: Math.max(8, Math.round((val / maxXp) * 100)),
      text: `${val.toLocaleString()} XP`,
      color: 'var(--accent-cobalt)',
    };
  };

  const tickerEntries = [
    `${botStatus.botTag} ONLINE (${botStatus.pingMs}ms)`,
    `${botStatus.onlineCount} USERS ONLINE NOW`,
    `${botStatus.humanCount} HUMANS · ${botStatus.botCount} BOTS`,
    `${botStatus.voiceActiveCount} VOICES IN SANCTUM HALLS`,
    activeEvent ? `NEXT EVENT: ${activeEvent.title.toUpperCase()} (${countdownText})` : 'AMPHOREUS EVENTS OPEN',
    announcements[0] ? `PINNED DECREE: ${announcements[0].title.toUpperCase()}` : 'CHRONICLE SYNCED',
  ];

  return (
    <div className="page-transition">
      {/* 1. Interactive Chalice Orbit Hero */}
      <section className="hero-canvas">
        <div className="wrap hero-grid">
          <div>
            {!isGuildRegistered && (
              <div className="guild-gate-strip" role="region" aria-label="Status Pendaftaran Adventurer Guild">
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                  <span className="guild-gate-icon">
                    <Lock size={14} aria-hidden="true" />
                  </span>
                  <div style={{ fontSize: '0.84rem', lineHeight: 1.45 }}>
                    <strong style={{ color: 'var(--ink-primary)' }}>
                      {currentUser
                        ? 'Akun belum terdaftar di Adventurer Guild — Halaman lain dikunci'
                        : 'Hanya halaman Home yang dapat diakses sebelum terdaftar'}
                    </strong>
                    <div className="mono" style={{ fontSize: '0.72rem', color: 'var(--ink-muted)', marginTop: '2px' }}>
                      {currentUser
                        ? 'Pilih Ras & Class untuk membuka semua halaman website serta command Discord Bot.'
                        : 'Login Discord lalu daftar Guild di website atau via /guild register di Discord.'}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  className="action-primary"
                  style={{ padding: '9px 16px', fontSize: '0.78rem', flexShrink: 0 }}
                  onClick={() => (currentUser ? setGuildModalOpen(true) : setAuthModalOpen(true))}
                >
                  <Compass size={14} />
                  <span>{currentUser ? 'Daftar Guild Sekarang' : 'Login & Daftar Guild'}</span>
                </button>
              </div>
            )}

            <span className="kicker">Discord Community Sanctuary</span>
            <h1 className="hero-display-title">
              Where Legends Orbit the <em>Chalice</em>
            </h1>
            <p className="hero-summary">
              An interactive home for lorekeepers, co-op squads, and visual creators of Amphoreus Universe.
              Stewarded by the four orders of GOD (Primodial, Titan, Olimpus, and Demigod) with live
              leaderboards, events, and dispatches streamed directly from Discord via MongoDB.
            </p>

            <div style={{ display: 'flex', alignItems: 'center', gap: '20px', flexWrap: 'wrap', marginTop: '30px' }}>
              {isGuildRegistered ? (
                <button type="button" className="action-primary" onClick={() => navigate('guild')}>
                  <span>Enter Adventurer Guild</span>
                  <ArrowRight size={16} aria-hidden="true" />
                </button>
              ) : currentUser ? (
                <button type="button" className="action-primary" onClick={() => setGuildModalOpen(true)}>
                  <Compass size={16} />
                  <span>Daftar Adventurer Guild</span>
                </button>
              ) : (
                <button type="button" className="action-primary" onClick={() => setAuthModalOpen(true)}>
                  <span>Login via Discord</span>
                  <ArrowRight size={16} />
                </button>
              )}

              <a href={DISCORD_CONFIG.inviteUrl} target="_blank" rel="noreferrer" className="action-outline">
                <span>Join Discord Server</span>
                <ArrowUpRight size={16} />
              </a>

              <button type="button" className="action-subtle" onClick={() => navigate('staff')}>
                <span>Inspect GOD Pantheon</span>
                {!isGuildRegistered && <Lock size={12} aria-hidden="true" />}
              </button>
            </div>

            <div className="hero-metrics-strip">
              <div className="metric-item" title="Total user Discord aktif yang sedang online (tanpa bot)">
                <span className="metric-figure">
                  <AnimatedNumber value={botStatus.onlineCount} />
                </span>
                <span className="metric-caption">Online Now</span>
              </div>
              <div className="metric-item">
                <span className="metric-figure">
                  <AnimatedNumber value={botStatus.humanCount} />
                </span>
                <span className="metric-caption">Total Humans</span>
              </div>
              <div
                className="metric-item"
                title={
                  typeof botStatus.activeBotCount === 'number'
                    ? `${botStatus.activeBotCount} bot aktif online dari total ${botStatus.botCount} bot`
                    : `${botStatus.botCount} total bot terdaftar di server`
                }
              >
                <span className="metric-figure">
                  <AnimatedNumber
                    value={
                      typeof botStatus.activeBotCount === 'number'
                        ? botStatus.activeBotCount
                        : botStatus.botCount
                    }
                  />
                </span>
                <span className="metric-caption">
                  {typeof botStatus.activeBotCount === 'number' ? 'Active Bots' : 'Total Bots'}
                </span>
              </div>
              <div className="metric-item">
                <span className="metric-figure">
                  <AnimatedNumber value={botStatus.voiceActiveCount} />
                </span>
                <span className="metric-caption">Active in Voice</span>
              </div>
              <div className="metric-item">
                <span className="metric-figure">
                  <AnimatedNumber value={staff.length} />
                </span>
                <span className="metric-caption">GOD Council</span>
              </div>
            </div>
          </div>

          <ChaliceAstrolabe
            activeTierId={selectedTierId}
            onSelectTier={setSelectedTierId}
            staffCounts={staffCounts}
          />
        </div>
      </section>

      {/* 2. Continuous Kinetic Marquee Ticker */}
      <div className="ticker-band" aria-label="Live Community Ticker">
        <div className="ticker-track mono">
          {[...tickerEntries, ...tickerEntries].map((item, idx) => (
            <span key={`${item}-${idx}`} className="ticker-item">
              <span className="ticker-pip" aria-hidden="true" />
              <span>{item}</span>
            </span>
          ))}
        </div>
      </div>

      {/* 3. Sticky Split: Interactive Dispatches */}
      <section className="band-warm">
        <div className="wrap sticky-split">
          <div className="sticky-col">
            <Reveal>
              <span className="kicker">Annocement Stream</span>
              <h2 className="section-title" style={{ marginTop: '10px' }}>
                Council Dispatches
              </h2>
              <p style={{ color: 'var(--ink-secondary)', marginTop: '14px', maxWidth: '38ch', lineHeight: 1.65 }}>
                Select any decree below to expand its full manuscript in place, or open the broadsheet view for
                filtering and archives.
              </p>
              <button
                type="button"
                className="action-outline"
                style={{ marginTop: '22px' }}
                onClick={() => navigate('annocement')}
              >
                <span>Open Full Broadsheet</span>
                {!isGuildRegistered ? <Lock size={14} aria-hidden="true" /> : <ArrowRight size={15} />}
              </button>
            </Reveal>
          </div>

          <div className="stream-list">
            {announcements.length === 0 ? (
              <p style={{ color: 'var(--ink-muted)', padding: '24px 0', fontSize: '0.94rem' }}>
                Belum ada pengumuman resmi. GOD dapat menerbitkan melalui <code>/announce</code> atau Admin Dashboard.
              </p>
            ) : (
              announcements.slice(0, 4).map((item, idx) => {
                const isOpen = expandedDispatchId === item.id;
                const toggleRow = () => setExpandedDispatchId(isOpen ? null : item.id);
                const snippetText = String(item.body || '').replace(/\s+/g, ' ').trim();
                return (
                  <Reveal key={item.id} delay={idx * 70}>
                    <article
                      className="stream-row interactive"
                      role="button"
                      tabIndex={0}
                      aria-expanded={isOpen}
                      onClick={toggleRow}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          toggleRow();
                        }
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px 14px', flexWrap: 'wrap' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                          <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--accent-terracotta)', fontWeight: 600 }}>
                            {item.priority === 'pinned' ? `PINNED ${item.category.toUpperCase()}` : item.category.toUpperCase()}
                          </span>
                          <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>
                            {formatShortDate(item.createdAt)}
                          </span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                          <RetentionCountdown item={item} compact />
                          <TierBadge tier={item.authorTier} />
                          <ChevronDown
                            size={16}
                            aria-hidden="true"
                            style={{
                              transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                              transition: 'transform 0.3s ease',
                              color: 'var(--ink-muted)',
                            }}
                          />
                        </div>
                      </div>

                      <h3 style={{ fontSize: '1.7rem', marginTop: '8px', lineHeight: 1.1 }}>{item.title}</h3>

                      {!isOpen && snippetText && (
                        <p className="dispatch-preview-snippet">
                          {snippetText}
                        </p>
                      )}

                      <div className={`accordion-body ${isOpen ? 'open' : ''}`}>
                        <div className="accordion-inner">
                          {item.imageUrl && (
                            <div className="plate-frame media-article-frame">
                              <img src={item.imageUrl} alt={item.title} referrerPolicy="no-referrer" />
                            </div>
                          )}
                          <p style={{ color: 'var(--ink-secondary)', marginTop: '12px', whiteSpace: 'pre-line', lineHeight: 1.7 }}>
                            {item.body}
                          </p>
                          <div className="mono" style={{ fontSize: '0.74rem', color: 'var(--ink-muted)', marginTop: '12px' }}>
                            Issued by {item.authorName}
                          </div>
                        </div>
                      </div>
                    </article>
                  </Reveal>
                );
              })
            )}
          </div>
        </div>
      </section>

      {/* 4. Interactive Event Spotlight */}
      {activeEvent && (
        <section className="band-base">
          <div className="wrap">
            <Reveal>
              <div className="section-bar">
                <div>
                  <span className="kicker">Live Event Calendar</span>
                  <h2 className="section-title" style={{ marginTop: '8px' }}>
                    Featured Gatherings
                  </h2>
                </div>
                <div className="tab-row">
                  {events.slice(0, 3).map((evt, idx) => (
                    <button
                      key={evt.id}
                      type="button"
                      className={`tab-btn ${idx === activeEventIdx ? 'active' : ''}`}
                      onClick={() => setActiveEventIdx(idx)}
                    >
                      0{idx + 1} {evt.category}
                    </button>
                  ))}
                </div>
              </div>
            </Reveal>

            <div
              key={activeEvent.id}
              className="sticky-split page-transition"
              style={{ alignItems: 'center' }}
            >
              <div className="plate-frame" style={{ aspectRatio: '16 / 10' }}>
                <img src={activeEvent.imageUrl} alt={activeEvent.title} referrerPolicy="no-referrer" />
              </div>

              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                  <span className="mono" style={{ fontSize: '0.76rem', fontWeight: 600, color: 'var(--accent-laurel)' }}>
                    COUNTDOWN {countdownText}
                  </span>
                  <TierBadge tier={activeEvent.hostTier} />
                  <RetentionCountdown item={activeEvent} compact />
                </div>

                <h3 style={{ fontSize: '2.7rem', lineHeight: 1.02, marginTop: '12px' }}>{activeEvent.title}</h3>
                <p style={{ color: 'var(--ink-secondary)', marginTop: '14px', lineHeight: 1.7 }}>
                  {activeEvent.description}
                </p>

                <div className="hero-metrics-strip" style={{ marginTop: '24px', paddingTop: '18px' }}>
                  <div className="metric-item">
                    <span className="mono" style={{ fontSize: '0.92rem', fontWeight: 600 }}>
                      {activeEvent.channelName}
                    </span>
                    <span className="metric-caption">Discord Stage</span>
                  </div>
                  <div className="metric-item">
                    <span className="mono" style={{ fontSize: '0.92rem', fontWeight: 600 }}>
                      {(activeEvent.attendees || []).length} / {activeEvent.maxParticipants}
                    </span>
                    <span className="metric-caption">Roster Joined</span>
                  </div>
                  <div className="metric-item">
                    <span className="mono" style={{ fontSize: '0.92rem', fontWeight: 600 }}>
                      {activeEvent.hostName}
                    </span>
                    <span className="metric-caption">GOD Host</span>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap', marginTop: '26px', alignItems: 'center' }}>
                  {(() => {
                    const joined = currentUser && (activeEvent.attendees || []).includes(currentUser.username);
                    return (
                      <button
                        type="button"
                        className="action-primary"
                        onClick={() => toggleEventRsvp(activeEvent.id)}
                      >
                        <span>{joined ? 'Joined (Click to Leave)' : 'RSVP via Discord'}</span>
                        <ArrowRight size={15} />
                      </button>
                    );
                  })()}
                  <button type="button" className="action-outline" onClick={() => navigate('event')}>
                    <span>All Events</span>
                    {!isGuildRegistered && <Lock size={13} aria-hidden="true" />}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* 5. Horizontal Galery Filmstrip */}
      <section className="band-deep">
        <div className="wrap">
          <Reveal>
            <div className="section-bar">
              <div>
                <span className="kicker">Painted Vault</span>
                <h2 className="section-title" style={{ marginTop: '8px' }}>
                  Galery Exhibition Strip
                </h2>
              </div>
              <button type="button" className="action-outline" onClick={() => navigate('galery')}>
                <span>Enter Full Galery</span>
                {!isGuildRegistered ? <Lock size={14} aria-hidden="true" /> : <ArrowRight size={15} />}
              </button>
            </div>
          </Reveal>

          {gallery.length === 0 ? (
            <p style={{ color: 'var(--ink-muted)', padding: '24px 0', fontSize: '0.94rem' }}>
              Belum ada karya galeri yang diunggah. Kirim melalui <code>/gallery</code> di Discord atau halaman Galery.
            </p>
          ) : (
            <FilmstripTrack>
              {gallery.map((plate) => (
                <figure
                  key={plate.id}
                  className="filmstrip-plate"
                  style={{ margin: 0 }}
                  onClick={() => navigate('galery')}
                >
                  <div className="plate-frame" style={{ aspectRatio: '4 / 3' }}>
                    <img src={plate.imageUrl} alt={plate.title} loading="lazy" referrerPolicy="no-referrer" draggable={false} />
                  </div>
                  <figcaption style={{ paddingTop: '14px', borderBottom: '1px solid var(--rule-hairline)', paddingBottom: '14px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                      <h3 style={{ fontSize: '1.45rem' }}>{plate.title}</h3>
                      <span className="mono" style={{ fontSize: '0.76rem', color: 'var(--ink-muted)', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                        <Heart size={13} /> {plate.likes}
                      </span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '6px', gap: '8px', flexWrap: 'wrap' }}>
                      <span className="mono" style={{ fontSize: '0.74rem', color: 'var(--ink-muted)' }}>
                        {plate.category} by {plate.artistName}
                      </span>
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <RetentionCountdown item={plate} compact />
                        <TierBadge tier={plate.artistTier} />
                      </div>
                    </div>
                  </figcaption>
                </figure>
              ))}
            </FilmstripTrack>
          )}
        </div>
      </section>

      {/* 6. Live Leaderboard Ledger Preview */}
      <section className="band-base">
        <div className="wrap">
          <Reveal>
            <div className="section-bar">
              <div>
                <span className="kicker">
                  <Radio size={13} /> Realtime Bot Sync
                </span>
                <h2 className="section-title" style={{ marginTop: '8px' }}>
                  Vanguard Standings
                </h2>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '20px', flexWrap: 'wrap' }}>
                <div className="tab-row">
                  {[
                    ['chat', 'Chat'],
                    ['voice', 'Voice'],
                    ['both', 'Chat & Voice'],
                    ['level', 'Level'],
                  ].map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      className={`tab-btn ${homeLbMode === id ? 'active' : ''}`}
                      onClick={() => setHomeLbMode(id)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <button type="button" className="action-outline" onClick={() => navigate('leaderboard')}>
                  <span>Inspect Full Leaderboard</span>
                  {!isGuildRegistered ? <Lock size={14} aria-hidden="true" /> : <ArrowRight size={15} />}
                </button>
              </div>
            </div>
          </Reveal>

          <div className="ledger-table-wrap desktop-ledger-only">
            <table className="ledger-table">
              <thead>
                <tr>
                  <th>Rank</th>
                  <th>Citizen</th>
                  <th>Order</th>
                  <th>Level</th>
                  <th>{homeLbMode === 'chat' ? 'Chat XP' : homeLbMode === 'voice' ? 'Voice XP' : homeLbMode === 'level' ? 'Level Progress' : 'Chat & Voice XP'}</th>
                  <th>Voice Time</th>
                </tr>
              </thead>
              <tbody>
                {topFive.map((member, index) => {
                  const cell = getHomeLbCell(member);
                  return (
                    <tr key={member.id} className="clickable-row" onClick={() => navigate('leaderboard')}>
                      <td className="mono" style={{ fontWeight: 600, color: index === 0 ? 'var(--accent-terracotta)' : 'var(--ink-muted)' }}>
                        {String(index + 1).padStart(2, '0')}
                      </td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                          <img src={member.avatar} alt={member.displayName} className="avatar-circle" />
                          <div>
                            <div style={{ fontWeight: 600 }}>{member.displayName}</div>
                            <div className="mono" style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>
                              @{member.username}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td>
                        <TierBadge tier={member.tier} />
                      </td>
                      <td className="mono">LV {member.level}</td>
                      <td>
                        <div className="mono" style={{ fontSize: '0.82rem', fontWeight: 600, marginBottom: '5px' }}>
                          {cell.text}
                        </div>
                        <div className="xp-track">
                          <div className="xp-fill" style={{ width: `${cell.pct}%` }} />
                        </div>
                      </td>
                      <td className="mono">{Math.floor((member.voiceMinutes || 0) / 60)}h {(member.voiceMinutes || 0) % 60}m</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="mobile-ledger-list" role="list" aria-label="Vanguard Standings mobile list">
            {topFive.map((member, index) => {
              const cell = getHomeLbCell(member);
              const voiceH = Math.floor((member.voiceMinutes || 0) / 60);
              const voiceM = (member.voiceMinutes || 0) % 60;
              return (
                <article
                  key={`home-mob-${member.id}`}
                  role="listitem"
                  className="mobile-ledger-row"
                  onClick={() => navigate('leaderboard')}
                >
                  <div className="mobile-ledger-head">
                    <span
                      className="mobile-ledger-rank mono"
                      style={{ color: index === 0 ? 'var(--accent-terracotta)' : 'var(--ink-muted)' }}
                    >
                      #{String(index + 1).padStart(2, '0')}
                    </span>
                    <img
                      src={member.avatar}
                      alt={member.displayName}
                      className="avatar-circle"
                      style={{ width: '38px', height: '38px', flexShrink: 0 }}
                    />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontWeight: 600, fontSize: '0.94rem', lineHeight: 1.2, wordBreak: 'break-word' }}>
                        {member.displayName}
                      </div>
                      <div className="mono" style={{ fontSize: '0.7rem', color: 'var(--ink-muted)', marginTop: '2px' }}>
                        @{member.username} · LV {member.level}
                      </div>
                    </div>
                    <div className="mobile-ledger-xp-col">
                      <span className="mono" style={{ fontSize: '0.78rem', fontWeight: 700, color: cell.color }}>
                        {cell.text}
                      </span>
                      <div className="xp-track" style={{ width: '74px', marginTop: '4px' }}>
                        <div className="xp-fill" style={{ width: `${cell.pct}%` }} />
                      </div>
                    </div>
                  </div>
                  <div className="mobile-ledger-stats mono">
                    <TierBadge tier={member.tier} />
                    <span>{voiceH}h {voiceM}m Voice</span>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}
