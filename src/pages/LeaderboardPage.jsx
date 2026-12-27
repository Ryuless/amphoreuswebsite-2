import { useMemo, useRef, useState } from 'react';
import { Award, Check, Clock, Lock, MessageCircle, MessageSquare, Mic, Radio, Search, Trophy, User, UserCheck, UserPlus, X } from 'lucide-react';
import { useAmphoreus } from '../context/AmphoreusContext';
import { canViewTargetProfile } from '../utils/friendHelpers';
import {
  getLeaderboardBannerClass,
  getNameEffectClass,
  getProfileBannerClass,
  handleInteractiveBannerPointerMove,
} from '../utils/coinShopHelpers';
import { getLevelProgress } from '../utils/levelHelpers';
import BannerEffectLayer from '../components/BannerEffectLayer';
import CosmeticAvatar from '../components/CosmeticAvatar';
import { RadialProgress, Reveal } from '../components/MotionPrimitives';
import ModalPortal from '../components/ModalPortal';
import PaginationBar from '../components/PaginationBar';
import ReputationBadge from '../components/ReputationBadge';
import TierBadge, { GodBadge } from '../components/TierBadge';
import TitleChip from '../components/TitleChip';
import { UserStatusDot, UserStatusPill } from '../components/UserStatusDot';

const PAGE_SIZE = 10;

const MODES = [
  { id: 'chat', label: 'Chat', icon: MessageSquare, desc: 'Text Activity & Messages' },
  { id: 'voice', label: 'Voice', icon: Mic, desc: 'Voice Lounge Time & Voice XP' },
  { id: 'both', label: 'Chat & Voice', icon: Trophy, desc: 'Combined Chat & Voice XP' },
  { id: 'level', label: 'Level', icon: Award, desc: 'Highest Level & Next-Level Progress' },
];

export default function LeaderboardPage() {
  const {
    leaderboard,
    chatLeaderboard,
    voiceLeaderboard,
    levelLeaderboard,
    getMemberStanding,
    getTitleById,
    getMemberAdventurer,
    openProfilePage,
    gamesConnections,
    friendships,
    currentUser,
    getFriendRelation,
    getUserPrivacy,
    getMemberStatus,
    sendFriendRequest,
    acceptFriendRequest,
    declineOrCancelFriendRequest,
    openChatWithUser,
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
    if (mode === 'level') return levelLeaderboard;
    return leaderboard;
  }, [mode, leaderboard, chatLeaderboard, voiceLeaderboard, levelLeaderboard]);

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
    if (mode === 'level') {
      const prog = getLevelProgress(m.xp, m.level);
      return `LV ${prog.level} (${prog.percent}% to LV ${prog.level + 1})`;
    }
    return `${(m.xp || 0).toLocaleString()} XP`;
  };

  const getDivisionCell = (m) => {
    if (mode === 'level') {
      const prog = getLevelProgress(m.xp, m.level);
      return {
        pct: Math.max(6, prog.percent),
        primaryText: `LV ${prog.level} · ${prog.percent}%`,
        subText: `${prog.safeXp.toLocaleString()} / ${prog.nextTotalXp.toLocaleString()} XP`,
      };
    }
    const val = m[metricKey] || 0;
    return {
      pct: Math.max(6, Math.round((val / maxMetric) * 100)),
      primaryText: `${val.toLocaleString()} XP`,
      subText: null,
    };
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
              Divided into four live divisions: <strong>Chat</strong>, <strong>Voice</strong>,{' '}
              <strong>Chat &amp; Voice</strong>, and <strong>Level</strong>. Avatars, levels, message counts, and voice duration sync directly from Discord.
            </p>
            <div className="mono" style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '12px', fontSize: '0.74rem', color: 'var(--accent-laurel)', fontWeight: 600 }}>
              <Radio size={14} />
              <span>
                {liveSyncSource === 'mongodb' ? 'LIVE MONGODB STREAM' : 'REALTIME PREVIEW STREAM'} | LAST SYNC{' '}
                {botStatus.lastHeartbeat ? new Date(botStatus.lastHeartbeat).toLocaleTimeString() : 'Menunggu...'}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* 4-Division Selector & Monumental Top 3 */}
      <section className="band-warm">
        <div className="wrap">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '16px', marginBottom: '26px' }}>
            <div
              className="leaderboard-mode-switch"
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
                    className={`leaderboard-mode-btn ${active ? 'active' : ''}`}
                    onClick={() => {
                      setMode(m.id);
                      setPage(1);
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
            {topThree.map((member, idx) => {
              const memberStatus = getMemberStatus(member.discordId);
              return (
              <Reveal key={`${mode}-${member.id}`} delay={idx * 65}>
                <article
                  className={`standing-row ${getLeaderboardBannerClass(member)}`}
                  onClick={() => setSelectedCitizen(member)}
                >
                  <BannerEffectLayer member={member} surface="leaderboard" compact />
                  <span className="monument-numeral standing-rank">0{idx + 1}</span>
                  <div className="standing-identity">
                    <CosmeticAvatar
                      member={member}
                      alt={member.displayName}
                      size={50}
                      statusDot={<UserStatusDot status={memberStatus.status} size="md" />}
                    />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <h2 className={`standing-name ${getNameEffectClass(member)}`}>{member.displayName}</h2>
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
                  <div className="standing-badges">
                    <GodBadge hasGodRole={member.hasGodRole} tier={member.tier} compact />
                    <TierBadge tier={member.tier} showRank />
                  </div>
                  <div className="mono standing-metric">
                    {formatMetricValue(member)}
                  </div>
                  <span className="action-subtle standing-inspect">Inspect</span>
                </article>
              </Reveal>
              );
            })}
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

          <div className="ledger-table-wrap desktop-ledger-only">
            <div className="ledger-grid-table" role="table" aria-label="Citizen leaderboard">
              <div role="rowgroup">
                <div role="row" className="ledger-grid-head">
                  <div role="columnheader">Rank</div>
                  <div role="columnheader">Citizen</div>
                  <div role="columnheader">Order</div>
                  <div role="columnheader">Level</div>
                  <div role="columnheader">
                    {mode === 'chat' ? 'Chat XP' : mode === 'voice' ? 'Voice XP' : mode === 'level' ? 'Level Progress' : 'Chat & Voice XP'}
                  </div>
                  <div role="columnheader">Messages</div>
                  <div role="columnheader">Voice Time</div>
                  <div role="columnheader">Streak</div>
                  <div role="columnheader">Primary Game</div>
                </div>
              </div>
              <div role="rowgroup" className="ledger-grid-body">
                {paginated.length === 0 ? (
                  <div
                    role="row"
                    style={{ textAlign: 'center', padding: '32px 12px', color: 'var(--ink-muted)' }}
                  >
                    <div role="cell">Tidak ada user yang cocok dengan filter ini.</div>
                  </div>
                ) : (
                  paginated.map((m) => {
                    const cell = getDivisionCell(m);
                    const rowStatus = getMemberStatus(m.discordId);
                    return (
                      <div
                        key={m.id}
                        role="row"
                        tabIndex={0}
                        className={`ledger-grid-row clickable-row ${getLeaderboardBannerClass(m)}`}
                        onClick={() => setSelectedCitizen(m)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedCitizen(m);
                          }
                        }}
                      >
                        <BannerEffectLayer member={m} surface="leaderboard" compact />
                        <div
                          role="cell"
                          className="mono"
                          style={{ fontWeight: 600, color: m.modeRank <= 3 ? 'var(--accent-terracotta)' : 'var(--ink-muted)' }}
                        >
                          {String(m.modeRank).padStart(2, '0')}
                        </div>
                        <div role="cell" style={{ minWidth: 0 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
                            <CosmeticAvatar
                              member={m}
                              alt={m.displayName}
                              size={34}
                              statusDot={<UserStatusDot status={rowStatus.status} size="sm" />}
                            />
                            <div style={{ minWidth: 0 }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                                <span className={getNameEffectClass(m)} style={{ fontWeight: 600 }}>
                                  {m.displayName}
                                </span>
                                {getTitleById(m.equippedTitleId) && (
                                  <TitleChip title={getTitleById(m.equippedTitleId)} compact />
                                )}
                              </div>
                              <div className="mono" style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>
                                @{m.username}
                              </div>
                            </div>
                          </div>
                        </div>
                        <div role="cell">
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '5px', alignItems: 'flex-start' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                              <GodBadge hasGodRole={m.hasGodRole} tier={m.tier} compact />
                              <TierBadge tier={m.tier} />
                            </div>
                            <ReputationBadge reputation={m.reputation ?? 0} showScore={false} />
                          </div>
                        </div>
                        <div role="cell" className="mono">LV {m.level}</div>
                        <div role="cell" style={{ minWidth: 0 }}>
                          <div className="mono" style={{ fontSize: '0.82rem', fontWeight: 600, marginBottom: '5px' }}>
                            {cell.primaryText}
                            {cell.subText && (
                              <span style={{ fontSize: '0.7rem', color: 'var(--ink-muted)', fontWeight: 500, marginLeft: '6px' }}>
                                ({cell.subText})
                              </span>
                            )}
                          </div>
                          <div className="xp-track">
                            <div className="xp-fill" style={{ width: `${cell.pct}%` }} />
                          </div>
                        </div>
                        <div role="cell" className="mono">{(m.messages || 0).toLocaleString()}</div>
                        <div role="cell" className="mono">
                          {Math.floor((m.voiceMinutes || 0) / 60)}h {(m.voiceMinutes || 0) % 60}m
                        </div>
                        <div role="cell" className="mono">{m.streakDays || 1}d</div>
                        <div role="cell" style={{ color: 'var(--ink-secondary)', fontSize: '0.88rem' }}>
                          {m.favoriteGame}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          <div className="mobile-ledger-list" role="list" aria-label="Leaderboard mobile list">
            {paginated.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '28px 12px', color: 'var(--ink-muted)', fontSize: '0.88rem' }}>
                Tidak ada user yang cocok dengan filter ini.
              </div>
            ) : (
              paginated.map((m) => {
                const cell = getDivisionCell(m);
                const rowStatus = getMemberStatus(m.discordId);
                const equippedTitle = getTitleById(m.equippedTitleId);
                const voiceH = Math.floor((m.voiceMinutes || 0) / 60);
                const voiceM = (m.voiceMinutes || 0) % 60;
                return (
                  <article
                    key={`mob-${m.id}`}
                    role="listitem"
                    className={`mobile-ledger-row ${getLeaderboardBannerClass(m)}`}
                    onClick={() => setSelectedCitizen(m)}
                  >
                    <BannerEffectLayer member={m} surface="leaderboard" compact />
                    <div className="mobile-ledger-head">
                      <span
                        className="mobile-ledger-rank mono"
                        style={{ color: m.modeRank <= 3 ? 'var(--accent-terracotta)' : 'var(--ink-muted)' }}
                      >
                        #{String(m.modeRank).padStart(2, '0')}
                      </span>

                      <CosmeticAvatar
                        member={m}
                        alt={m.displayName}
                        size={40}
                        statusDot={<UserStatusDot status={rowStatus.status} size="sm" />}
                      />

                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div
                          className={getNameEffectClass(m)}
                          style={{ fontWeight: 600, fontSize: '0.95rem', lineHeight: 1.2, wordBreak: 'break-word' }}
                        >
                          {m.displayName}
                        </div>
                        <div className="mono" style={{ fontSize: '0.7rem', color: 'var(--ink-muted)', marginTop: '2px' }}>
                          @{m.username} · LV {m.level}
                        </div>
                      </div>

                      <div className="mobile-ledger-xp-col">
                        <span
                          className="mono"
                          style={{
                            fontSize: '0.8rem',
                            fontWeight: 700,
                            color: mode === 'level' ? 'var(--accent-bronze)' : 'var(--accent-cobalt)',
                          }}
                        >
                          {cell.primaryText}
                        </span>
                        <div className="xp-track" style={{ width: '78px', marginTop: '4px' }}>
                          <div className="xp-fill" style={{ width: `${cell.pct}%` }} />
                        </div>
                      </div>
                    </div>

                    <div className="mobile-ledger-tags">
                      <GodBadge hasGodRole={m.hasGodRole} tier={m.tier} compact />
                      <TierBadge tier={m.tier} />
                      {equippedTitle && <TitleChip title={equippedTitle} compact />}
                      <ReputationBadge reputation={m.reputation ?? 0} showScore={false} />
                    </div>

                    <div className="mobile-ledger-stats mono">
                      <span>{(m.messages || 0).toLocaleString()} Chat</span>
                      <span>{voiceH}h {voiceM}m Voice</span>
                      <span>{m.streakDays || 1}d Streak</span>
                      <span>{m.favoriteGame || 'Amphoreus'}</span>
                    </div>
                  </article>
                );
              })
            )}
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
        <ModalPortal>
          <div className="scrim-backdrop" role="dialog" aria-modal="true" onClick={() => setSelectedCitizen(null)}>
            <aside className="side-drawer" onClick={(e) => e.stopPropagation()}>
            {(() => {
              const drawerStatus = getMemberStatus(selectedCitizen.discordId);
              return (
                <div
                  className={getProfileBannerClass(selectedCitizen)}
                  onMouseMove={handleInteractiveBannerPointerMove}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    margin: '-12px -12px 0',
                    padding: '14px 12px',
                    borderRadius: '10px',
                  }}
                >
                  <BannerEffectLayer member={selectedCitizen} surface="profile" compact />
                  <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                    <CosmeticAvatar
                      member={selectedCitizen}
                      alt={selectedCitizen.displayName}
                      size={54}
                      statusDot={<UserStatusDot status={drawerStatus.status} size="md" />}
                    />
                    <div>
                      <span className="kicker">Citizen Chronicle</span>
                      <h2 className={getNameEffectClass(selectedCitizen)} style={{ fontSize: '2.1rem', lineHeight: 1 }}>
                        {selectedCitizen.displayName}
                      </h2>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginTop: '4px' }}>
                        <span className="mono" style={{ fontSize: '0.74rem', color: 'var(--ink-muted)' }}>
                          @{selectedCitizen.username}
                        </span>
                        <UserStatusPill
                          status={drawerStatus.status}
                          mode={drawerStatus.mode}
                          activityText={drawerStatus.activityText}
                          showMode
                          compact
                        />
                      </div>
                    </div>
                  </div>
                  <button type="button" onClick={() => setSelectedCitizen(null)} aria-label="Close drawer">
                    <X size={20} color="var(--ink-secondary)" />
                  </button>
                </div>
              );
            })()}

            {(() => {
              const selPrivacy = getUserPrivacy(selectedCitizen.discordId);
              const selRel = getFriendRelation(selectedCitizen.discordId);
              const selIsSelf = currentUser?.discordId === selectedCitizen.discordId;
              const selCanView = canViewTargetProfile({
                targetPrivacy: selPrivacy,
                isOwnProfile: selIsSelf,
                isFriend: selRel.kind === 'friends',
              });
              const selCanViewUids =
                selIsSelf || (selCanView && (!selPrivacy.hideGameUids || selRel.kind === 'friends'));

              return (
                <>
                  {!selCanView ? (
                    <div style={{ marginTop: '24px', padding: '20px 0', borderTop: '1px solid var(--rule-hairline)', borderBottom: '1px solid var(--rule-hairline)' }}>
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: '7px', color: 'var(--accent-bronze)' }}>
                        <Lock size={14} aria-hidden="true" />
                        <span className="kicker">Private Profile</span>
                      </div>
                      <p style={{ color: 'var(--ink-secondary)', marginTop: '8px', fontSize: '0.88rem', lineHeight: 1.6 }}>
                        Warga ini mengaktifkan mode Private Profile. Statistik rinci dan riwayat aktivitas disembunyikan.
                      </p>
                    </div>
                  ) : (
                    <>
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
                            Combined #{selectedStanding.combinedRank || '—'} | Level #{selectedStanding.levelRank || '—'} | Chat #{selectedStanding.chatRank || '—'} | Voice #{selectedStanding.voiceRank || '—'}
                          </span>
                        </div>
                        <RadialProgress
                          progress={getLevelProgress(selectedCitizen.xp, selectedCitizen.level).ratio}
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
                    </>
                  )}

                  <div style={{ display: 'flex', gap: '10px', marginTop: '22px', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="action-primary"
                      style={{ flex: 1, justifyContent: 'center' }}
                      onClick={() => {
                        const id = selectedCitizen.discordId || selectedCitizen.id;
                        setSelectedCitizen(null);
                        openProfilePage(id, 'overview');
                      }}
                    >
                      <User size={15} />
                      <span>Open Full Profile</span>
                    </button>

                    {currentUser && currentUser.discordId !== selectedCitizen.discordId && (
                      <button
                        type="button"
                        className="action-outline"
                        onClick={() => {
                          const target = selectedCitizen;
                          setSelectedCitizen(null);
                          openChatWithUser(target);
                        }}
                      >
                        <MessageCircle size={15} />
                        <span>Live Chat</span>
                      </button>
                    )}

                    {(() => {
                      if (selRel.kind === 'self' || !currentUser) return null;
                      if (selRel.kind === 'friends') {
                        return (
                          <button
                            type="button"
                            className="action-outline"
                            onClick={() => {
                              const id = selectedCitizen.discordId || selectedCitizen.id;
                              setSelectedCitizen(null);
                              openProfilePage(id, 'friends');
                            }}
                          >
                            <UserCheck size={15} color="var(--accent-laurel)" />
                            <span>Teman</span>
                          </button>
                        );
                      }
                      if (selRel.kind === 'outgoing_pending') {
                        return (
                          <button
                            type="button"
                            className="action-outline"
                            onClick={() => declineOrCancelFriendRequest(selectedCitizen.discordId)}
                          >
                            <Clock size={15} />
                            <span>Batalkan</span>
                          </button>
                        );
                      }
                      if (selRel.kind === 'incoming_pending') {
                        return (
                          <button
                            type="button"
                            className="action-primary"
                            onClick={() => acceptFriendRequest(selectedCitizen.discordId)}
                          >
                            <Check size={15} />
                            <span>Terima Teman</span>
                          </button>
                        );
                      }
                      if (selRel.kind === 'blocked_by_me' || selRel.kind === 'blocked_by_them') {
                        return null;
                      }
                      if (selPrivacy.autoRejectFriends) {
                        return (
                          <span className="friend-chip mono" style={{ color: 'var(--ink-muted)' }}>
                            <Lock size={12} aria-hidden="true" />
                            <span>Auto-Reject</span>
                          </span>
                        );
                      }
                      return (
                        <button
                          type="button"
                          className="action-outline"
                          onClick={() => sendFriendRequest(selectedCitizen)}
                        >
                          <UserPlus size={15} />
                          <span>Add Friend</span>
                        </button>
                      );
                    })()}
                  </div>

                  {currentUser && currentUser.discordId !== selectedCitizen.discordId && (
                    <div className="mono" style={{ fontSize: '0.72rem', color: 'var(--ink-muted)', marginTop: '8px' }}>
                      {(() => {
                        const mutualCount = friendships.filter(
                          (f) =>
                            f.status === 'accepted' &&
                            Array.isArray(f.users) &&
                            f.users.includes(currentUser.discordId) &&
                            friendships.some(
                              (f2) =>
                                f2.status === 'accepted' &&
                                Array.isArray(f2.users) &&
                                f2.users.includes(selectedCitizen.discordId) &&
                                f2.users.find((u) => u !== selectedCitizen.discordId) ===
                                  f.users.find((u) => u !== currentUser.discordId)
                            )
                        ).length;
                        return `${mutualCount} mutual friends di Amphoreus`;
                      })()}
                    </div>
                  )}

                  {selCanView && citizenGames.length > 0 && (
                    <div style={{ marginTop: '26px' }}>
                      <span className="kicker">Linked Game Accounts</span>
                      <div className="stream-list" style={{ marginTop: '8px' }}>
                        {citizenGames.map((g) => (
                          <div key={g.id} className="stream-row" style={{ display: 'flex', justifyContent: 'space-between', padding: '12px 0' }}>
                            <span>{g.game}</span>
                            <span className="mono" style={{ color: selCanViewUids ? 'var(--accent-cobalt)' : 'var(--ink-muted)', fontWeight: 600 }}>
                              {selCanViewUids ? g.uid : 'Terlindungi Privasi'}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              );
            })()}
            </aside>
          </div>
        </ModalPortal>
      )}
    </div>
  );
}
