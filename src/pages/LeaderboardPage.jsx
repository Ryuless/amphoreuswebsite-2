import { useMemo, useRef, useState } from 'react';
import { MessageSquare, Mic, Radio, Search, Trophy, User, X } from 'lucide-react';
import { useAmphoreus } from '../context/AmphoreusContext';
import { RadialProgress, Reveal } from '../components/MotionPrimitives';
import PaginationBar from '../components/PaginationBar';
import ReputationBadge from '../components/ReputationBadge';
import TierBadge, { GodBadge } from '../components/TierBadge';
import TitleChip from '../components/TitleChip';

const PAGE_SIZE = 10;

const MODES = [
  { id: 'chat', label: 'Chat', icon: MessageSquare, desc: 'Text Activity & Messages' },
  { id: 'voice', label: 'Voice', icon: Mic, desc: 'Voice Lounge Time & Voice XP' },
  { id: 'both', label: 'Chat & Voice', icon: Trophy, desc: 'Combined Chat & Voice XP' },
];

export default function LeaderboardPage() {
  const {
    leaderboard,
    chatLeaderboard,
    voiceLeaderboard,
    getMemberStanding,
    getTitleById,
    getMemberAdventurer,
    openProfilePage,
    gamesConnections,
    botStatus,
    liveSyncSource,
  } = useAmphoreus();

  const [mode, setMode] = useState('both');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [selectedCitizen, setSelectedCitizen] = useState(null);
  const ledgerRef = useRef(null);

  const activeList = useMemo(() => {
    if (mode === 'chat') return chatLeaderboard;
    if (mode === 'voice') return voiceLeaderboard;
    return leaderboard;
  }, [mode, leaderboard, chatLeaderboard, voiceLeaderboard]);

  const metricKey = mode === 'chat' ? 'chatXp' : mode === 'voice' ? 'voiceXp' : 'xp';
  const maxMetric = activeList[0]?.[metricKey] || 1;
  const topThree = activeList.slice(0, 3);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeList
      .map((member, index) => ({ ...member, modeRank: index + 1 }))
      .filter((member) => {
        if (!q) return true;
        return (
          member.displayName.toLowerCase().includes(q) ||
          member.username.toLowerCase().includes(q) ||
          (member.tier || '').toLowerCase().includes(q) ||
          (member.favoriteGame || '').toLowerCase().includes(q)
        );
      });
  }, [activeList, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginated = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filtered.slice(start, start + PAGE_SIZE);
  }, [filtered, safePage]);

  const handlePageChange = (nextPage) => {
    setPage(nextPage);
    ledgerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const citizenGames = useMemo(() => {
    if (!selectedCitizen) return [];
    return gamesConnections.filter((g) => g.discordId === selectedCitizen.discordId);
  }, [gamesConnections, selectedCitizen]);

  const selectedStanding = selectedCitizen
    ? getMemberStanding(selectedCitizen.discordId, selectedCitizen.username)
    : null;

  const formatMetricValue = (m) => {
    if (mode === 'chat') {
      return `${(m.chatXp || 0).toLocaleString()} XP (${(m.messages || 0).toLocaleString()} msgs)`;
    }
    if (mode === 'voice') {
      const h = Math.floor((m.voiceMinutes || 0) / 60);
      const min = (m.voiceMinutes || 0) % 60;
      return `${(m.voiceXp || 0).toLocaleString()} XP (${h}h ${min}m)`;
    }
    return `${(m.xp || 0).toLocaleString()} XP`;
  };

  return (
    <div className="page-transition">
      <section className="masthead-band">
        <div className="wrap masthead-split">
          <div>
            <span className="kicker">Realtime Discord Bot Standings</span>
            <h1 className="page-title">Leaderboard</h1>
          </div>
          <div>
            <p style={{ color: 'var(--ink-secondary)', lineHeight: 1.65 }}>
              Divided into three live divisions: <strong>Chat</strong>, <strong>Voice</strong>, and{' '}
              <strong>Chat &amp; Voice</strong>. Avatars, message counts, and voice duration sync directly from Discord.
            </p>
            <div className="mono" style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '12px', fontSize: '0.74rem', color: 'var(--accent-laurel)', fontWeight: 600 }}>
              <Radio size={14} />
              <span>
                {liveSyncSource === 'firebase' ? 'LIVE FIRESTORE STREAM' : 'REALTIME PREVIEW STREAM'} | LAST SYNC{' '}
                {botStatus.lastHeartbeat ? new Date(botStatus.lastHeartbeat).toLocaleTimeString() : 'Menunggu...'}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* 3-Division Selector & Monumental Top 3 */}
      <section className="band-warm">
        <div className="wrap">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '16px', marginBottom: '26px' }}>
            <div
              style={{
                display: 'inline-flex',
                gap: '4px',
                padding: '4px',
                borderRadius: '999px',
                background: 'var(--surface-nav-capsule)',
                border: '1px solid var(--rule-hairline)',
              }}
              role="tablist"
              aria-label="Leaderboard divisions"
            >
              {MODES.map((m) => {
                const Icon = m.icon;
                const active = mode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => {
                      setMode(m.id);
                      setPage(1);
                    }}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '8px',
                      padding: '8px 16px',
                      borderRadius: '999px',
                      fontSize: '0.82rem',
                      fontWeight: active ? 600 : 500,
                      background: active ? 'var(--surface-nav-active)' : 'transparent',
                      color: active ? 'var(--ink-primary)' : 'var(--ink-secondary)',
                      border: active ? '1px solid var(--rule-hairline)' : '1px solid transparent',
                      transition: 'all 0.22s ease',
                    }}
                  >
                    <Icon size={14} />
                    <span>{m.label}</span>
                  </button>
                );
              })}
            </div>

            <span className="mono" style={{ fontSize: '0.74rem', color: 'var(--ink-muted)' }}>
              {MODES.find((m) => m.id === mode)?.desc}
            </span>
          </div>

          <div key={mode} className="standings-showcase page-transition">
            {topThree.map((member, idx) => (
              <Reveal key={`${mode}-${member.id}`} delay={idx * 65}>
                <article className="standing-row" onClick={() => setSelectedCitizen(member)}>
                  <span className="monument-numeral">0{idx + 1}</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                    <img
                      src={member.avatar}
                      alt={member.displayName}
                      className="avatar-circle"
                      style={{ width: '50px', height: '50px' }}
                    />
                    <div>
                      <h2 style={{ fontSize: '1.9rem', lineHeight: 1.05 }}>{member.displayName}</h2>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginTop: '4px' }}>
                        <span className="mono" style={{ fontSize: '0.74rem', color: 'var(--ink-muted)' }}>
                          @{member.username}
                        </span>
                        {getTitleById(member.equippedTitleId) && (
                          <TitleChip title={getTitleById(member.equippedTitleId)} compact />
                        )}
                      </div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <GodBadge hasGodRole={member.hasGodRole} tier={member.tier} compact />
                    <TierBadge tier={member.tier} showRank />
                  </div>
                  <div className="mono" style={{ fontWeight: 600, fontSize: '0.96rem', color: 'var(--accent-cobalt)' }}>
                    {formatMetricValue(member)}
                  </div>
                  <span className="action-subtle">Inspect</span>
                </article>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* Open Data Ledger */}
      <section className="band-base" ref={ledgerRef}>
        <div className="wrap">
          <div className="filter-strip">
            <div className="tab-row" role="tablist" aria-label="Leaderboard divisions">
              {MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  role="tab"
                  aria-selected={mode === m.id}
                  className={`tab-btn ${mode === m.id ? 'active' : ''}`}
                  onClick={() => {
                    setMode(m.id);
                    setPage(1);
                  }}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <div className="search-line">
              <Search size={14} color="var(--ink-muted)" />
              <input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search citizen, order, or game..."
              />
            </div>
          </div>

          <div className="ledger-table-wrap">
            <table className="ledger-table">
              <thead>
                <tr>
                  <th>Rank</th>
                  <th>Citizen</th>
                  <th>Order</th>
                  <th>Level</th>
                  <th>{mode === 'chat' ? 'Chat XP' : mode === 'voice' ? 'Voice XP' : 'Chat & Voice XP'}</th>
                  <th>Messages</th>
                  <th>Voice Time</th>
                  <th>Streak</th>
                  <th>Primary Game</th>
                </tr>
              </thead>
              <tbody>
                {paginated.length === 0 ? (
                  <tr>
                    <td colSpan={9} style={{ textAlign: 'center', padding: '32px 12px', color: 'var(--ink-muted)' }}>
                      Tidak ada user yang cocok dengan filter ini.
                    </td>
                  </tr>
                ) : (
                  paginated.map((m) => {
                  const pct = Math.max(6, Math.round(((m[metricKey] || 0) / maxMetric) * 100));
                  return (
                    <tr key={m.id} className="clickable-row" onClick={() => setSelectedCitizen(m)}>
                      <td className="mono" style={{ fontWeight: 600, color: m.modeRank <= 3 ? 'var(--accent-terracotta)' : 'var(--ink-muted)' }}>
                        {String(m.modeRank).padStart(2, '0')}
                      </td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                          <img
                            src={m.avatar}
                            alt={m.displayName}
                            className={`avatar-circle ${(m.reputation ?? 0) >= 500 ? 'avatar-sanctified' : (m.reputation ?? 0) <= -50 ? 'avatar-dark-veil' : ''}`}
                          />
                          <div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                              <span style={{ fontWeight: 600 }}>{m.displayName}</span>
                              {getTitleById(m.equippedTitleId) && (
                                <TitleChip title={getTitleById(m.equippedTitleId)} compact />
                              )}
                            </div>
                            <div className="mono" style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>
                              @{m.username}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '5px', alignItems: 'flex-start' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                            <GodBadge hasGodRole={m.hasGodRole} tier={m.tier} compact />
                            <TierBadge tier={m.tier} />
                          </div>
                          <ReputationBadge reputation={m.reputation ?? 0} showScore={false} />
                        </div>
                      </td>
                      <td className="mono">LV {m.level}</td>
                      <td>
                        <div className="mono" style={{ fontSize: '0.82rem', fontWeight: 600, marginBottom: '5px' }}>
                          {(m[metricKey] || 0).toLocaleString()} XP
                        </div>
                        <div className="xp-track">
                          <div className="xp-fill" style={{ width: `${pct}%` }} />
                        </div>
                      </td>
                      <td className="mono">{(m.messages || 0).toLocaleString()}</td>
                      <td className="mono">{Math.floor((m.voiceMinutes || 0) / 60)}h {(m.voiceMinutes || 0) % 60}m</td>
                      <td className="mono">{m.streakDays || 1}d</td>
                      <td style={{ color: 'var(--ink-secondary)', fontSize: '0.88rem' }}>{m.favoriteGame}</td>
                    </tr>
                  );
                })
                )}
              </tbody>
            </table>
          </div>

          <PaginationBar
            page={safePage}
            totalItems={filtered.length}
            pageSize={PAGE_SIZE}
            itemLabel="user"
            onPageChange={handlePageChange}
          />
        </div>
      </section>

      {/* Citizen Chronicle Inspection Drawer */}
      {selectedCitizen && selectedStanding && (
        <div className="scrim-backdrop" role="dialog" aria-modal="true" onClick={() => setSelectedCitizen(null)}>
          <aside className="side-drawer" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                <img
                  src={selectedCitizen.avatar}
                  alt={selectedCitizen.displayName}
                  className="avatar-circle"
                  style={{ width: '54px', height: '54px' }}
                />
                <div>
                  <span className="kicker">Citizen Chronicle</span>
                  <h2 style={{ fontSize: '2.1rem', lineHeight: 1 }}>{selectedCitizen.displayName}</h2>
                  <div className="mono" style={{ fontSize: '0.74rem', color: 'var(--ink-muted)', marginTop: '4px' }}>
                    @{selectedCitizen.username}
                  </div>
                </div>
              </div>
              <button type="button" onClick={() => setSelectedCitizen(null)} aria-label="Close drawer">
                <X size={20} color="var(--ink-secondary)" />
              </button>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '24px', padding: '18px 0', borderTop: '1px solid var(--rule-hairline)', borderBottom: '1px solid var(--rule-hairline)' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <GodBadge hasGodRole={selectedCitizen.hasGodRole} tier={selectedCitizen.tier} compact />
                  <TierBadge tier={selectedCitizen.tier} showRank />
                  {getTitleById(selectedCitizen.equippedTitleId) && (
                    <TitleChip title={getTitleById(selectedCitizen.equippedTitleId)} compact />
                  )}
                  <ReputationBadge reputation={selectedCitizen.reputation ?? 0} />
                </div>
                <div style={{ fontFamily: 'var(--font-display)', fontSize: '2.5rem', marginTop: '6px' }}>
                  {(selectedCitizen.xp || 0).toLocaleString()} XP
                </div>
                <span className="mono" style={{ fontSize: '0.74rem', color: 'var(--ink-muted)' }}>
                  Combined #{selectedStanding.combinedRank} | Chat #{selectedStanding.chatRank} | Voice #{selectedStanding.voiceRank}
                </span>
              </div>
              <RadialProgress
                progress={((selectedCitizen.xp % 1200) / 1200)}
                label={`LV ${selectedCitizen.level}`}
              />
            </div>

            <div className="stream-list" style={{ marginTop: '8px' }}>
              {[
                ['Chat Points', `${(selectedCitizen.chatXp || 0).toLocaleString()} XP`],
                ['Total Messages', (selectedCitizen.messages || 0).toLocaleString()],
                ['Voice Points', `${(selectedCitizen.voiceXp || 0).toLocaleString()} XP`],
                ['Voice Lounge Time', `${Math.floor((selectedCitizen.voiceMinutes || 0) / 60)}h ${(selectedCitizen.voiceMinutes || 0) % 60}m`],
                ['Amphoreus Coins', `${(selectedCitizen.coins ?? 250).toLocaleString()} Coins`],
                [
                  'Adventurer Guild',
                  (() => {
                    const adv = getMemberAdventurer(selectedCitizen.discordId, selectedCitizen.username);
                    return adv ? `${adv.guildRace || 'Human'} · ${adv.guildClass}` : 'Not Registered';
                  })(),
                ],
                ['Daily Streak', `${selectedCitizen.streakDays || 1} Days`],
                ['Primary Realm Game', selectedCitizen.favoriteGame],
              ].map(([k, v]) => (
                <div key={k} className="stream-row" style={{ display: 'flex', justifyContent: 'space-between', padding: '12px 0' }}>
                  <span style={{ fontSize: '0.84rem', color: 'var(--ink-muted)' }}>{k}</span>
                  <span className="mono" style={{ fontWeight: 600, fontSize: '0.86rem' }}>{v}</span>
                </div>
              ))}
            </div>

            <button
              type="button"
              className="action-primary"
              style={{ marginTop: '22px', width: '100%', justifyContent: 'center' }}
              onClick={() => {
                const id = selectedCitizen.discordId;
                setSelectedCitizen(null);
                openProfilePage(id);
              }}
            >
              <User size={15} />
              <span>Open Full Profile Page</span>
            </button>

            {citizenGames.length > 0 && (
              <div style={{ marginTop: '26px' }}>
                <span className="kicker">Linked Game Accounts</span>
                <div className="stream-list" style={{ marginTop: '8px' }}>
                  {citizenGames.map((g) => (
                    <div key={g.id} className="stream-row" style={{ display: 'flex', justifyContent: 'space-between', padding: '12px 0' }}>
                      <span>{g.game}</span>
                      <span className="mono" style={{ color: 'var(--accent-cobalt)', fontWeight: 600 }}>{g.uid}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
