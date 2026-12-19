import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Gamepad2, Plus, Search, Swords, Trash2, User, X } from 'lucide-react';
import { useAmphoreus } from '../context/AmphoreusContext';
import CustomSelect from '../components/CustomSelect';
import TierBadge, { GodBadge } from '../components/TierBadge';
import ToggleSwitch from '../components/ToggleSwitch';

const GAMES = [
  'All',
  'Honkai: Star Rail',
  'Genshin Impact',
  'Wuthering Waves',
  'Valorant',
  'Mobile Legends (MLBB)',
  'Honor of Kings (HoK)',
  'Zenless Zone Zero',
  'Minecraft SMP',
];

const COMPETITIVE_GAMES = new Set([
  'Valorant',
  'Mobile Legends (MLBB)',
  'Honor of Kings (HoK)',
]);

const STATUS_FILTERS = [
  { id: 'all', label: 'All Status' },
  { id: 'lfp', label: 'LFP (Party)' },
  { id: 'lfg', label: 'LFG (Guild)' },
  { id: 'solo', label: 'Solo Play' },
];

const PLAY_MODE_FILTERS = ['All', 'Competitive', 'Fun'];

function getConnectionStatuses(item) {
  const solo = Boolean(item.soloPlay);
  const lfp = !solo && Boolean(item.lookingForParty);
  const lfg = !solo && Boolean(item.lookingForGuild ?? item.lookingForGroup);
  return {
    lfp,
    lfg,
    solo: solo || (!lfp && !lfg),
  };
}

export default function GamesConnectionPage() {
  const {
    gamesConnections,
    upsertGameConnection,
    deleteGameConnection,
    openProfilePage,
    currentUser,
    setAuthModalOpen,
    notify,
  } = useAmphoreus();

  const [gameFilter, setGameFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('all');
  const [playModeFilter, setPlayModeFilter] = useState('All');
  const [search, setSearch] = useState('');
  const [copiedId, setCopiedId] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [inspectPlayer, setInspectPlayer] = useState(null);

  const [form, setForm] = useState({
    game: 'Honkai: Star Rail',
    uid: '',
    serverRegion: 'Asia',
    roleOrMain: '',
    lookingForParty: true,
    lookingForGuild: false,
    soloPlay: false,
    playPreference: 'Competitive',
    note: '',
  });

  const isSelectedGameCompetitive = COMPETITIVE_GAMES.has(form.game);
  const showCompetitiveFilter = gameFilter === 'All' || COMPETITIVE_GAMES.has(gameFilter);

  useEffect(() => {
    if (!showForm && !inspectPlayer) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (showForm) setShowForm(false);
        if (inspectPlayer) setInspectPlayer(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showForm, inspectPlayer]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return gamesConnections.filter((item) => {
      const gOk = gameFilter === 'All' || item.game === gameFilter;
      const st = getConnectionStatuses(item);
      const statusOk =
        statusFilter === 'all' ||
        (statusFilter === 'lfp' && st.lfp) ||
        (statusFilter === 'lfg' && st.lfg) ||
        (statusFilter === 'solo' && st.solo);
      const modeOk =
        !showCompetitiveFilter ||
        playModeFilter === 'All' ||
        item.playPreference === playModeFilter;
      const qOk =
        !q ||
        item.username.toLowerCase().includes(q) ||
        item.uid.toLowerCase().includes(q) ||
        (item.roleOrMain || '').toLowerCase().includes(q);
      return gOk && statusOk && modeOk && qOk;
    });
  }, [gamesConnections, gameFilter, statusFilter, playModeFilter, showCompetitiveFilter, search]);

  const playerGames = useMemo(() => {
    if (!inspectPlayer) return [];
    return gamesConnections.filter((g) => g.discordId === inspectPlayer.discordId);
  }, [gamesConnections, inspectPlayer]);

  const copyUid = async (e, id, uid) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(uid);
      setCopiedId(id);
      notify(`Copied UID ${uid}`, 'success');
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      notify('Copy failed. Please copy manually.', 'error');
    }
  };

  const resetForm = () => {
    setForm({
      game: 'Honkai: Star Rail',
      uid: '',
      serverRegion: 'Asia',
      roleOrMain: '',
      lookingForParty: true,
      lookingForGuild: false,
      soloPlay: false,
      playPreference: 'Competitive',
      note: '',
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.uid.trim()) return;
    await upsertGameConnection({
      ...form,
      playPreference: isSelectedGameCompetitive ? form.playPreference || 'Competitive' : '',
    });
    resetForm();
    setShowForm(false);
  };

  return (
    <div className="page-transition">
      <section className="masthead-band">
        <div className="wrap masthead-split">
          <div>
            <span className="kicker">Cross-Realm Co-op Directory</span>
            <h1 className="page-title">Games Connection</h1>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', alignItems: 'flex-start' }}>
            <p style={{ color: 'var(--ink-secondary)', lineHeight: 1.65 }}>
              Click any citizen row to inspect all game handles linked to their Discord profile, or register your own
              UID with LFP (Looking For Party), LFG (Looking For Guild), Solo Play, and Competitive/Fun mode via popup or{' '}
              <code>/games link</code> in Discord.
            </p>
            <button
              type="button"
              className="action-primary"
              onClick={() => {
                if (!currentUser) {
                  setAuthModalOpen(true);
                  return;
                }
                setShowForm(true);
              }}
            >
              <Plus size={16} />
              <span>Link Your Game UID</span>
            </button>
          </div>
        </div>
      </section>

      <section className="band-base">
        <div className="wrap">
          <div className="filter-strip-games">
            <div className="tab-row" role="tablist" aria-label="Filter game">
              {GAMES.map((g) => (
                <button
                  key={g}
                  type="button"
                  role="tab"
                  aria-selected={gameFilter === g}
                  className={`tab-btn ${gameFilter === g ? 'active' : ''}`}
                  onClick={() => {
                    setGameFilter(g);
                    if (g !== 'All' && !COMPETITIVE_GAMES.has(g)) {
                      setPlayModeFilter('All');
                    }
                  }}
                >
                  {g}
                </button>
              ))}
            </div>
          </div>

          <div className="filter-subbar">
            <div className="filter-controls-wrap">
              <div className="filter-group">
                <span className="filter-group-label mono">Status</span>
                <div className="stats-pill-group" role="tablist" aria-label="Filter status bermain">
                  {STATUS_FILTERS.map((sf) => (
                    <button
                      key={sf.id}
                      type="button"
                      role="tab"
                      aria-selected={statusFilter === sf.id}
                      className={`stats-pill-btn ${statusFilter === sf.id ? 'active' : ''}`}
                      onClick={() => setStatusFilter(sf.id)}
                    >
                      {sf.id === 'all' ? 'All' : sf.label}
                    </button>
                  ))}
                </div>
              </div>

              {showCompetitiveFilter && (
                <div className="filter-group">
                  <span className="filter-group-label mono">Style</span>
                  <div className="stats-pill-group" role="tablist" aria-label="Filter gaya bermain">
                    {PLAY_MODE_FILTERS.map((pm) => (
                      <button
                        key={pm}
                        type="button"
                        role="tab"
                        aria-selected={playModeFilter === pm}
                        className={`stats-pill-btn ${playModeFilter === pm ? 'active' : ''}`}
                        onClick={() => setPlayModeFilter(pm)}
                      >
                        {pm}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="search-line">
              <Search size={14} color="var(--ink-muted)" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search UID or player..."
              />
            </div>
          </div>

          <div className="ledger-table-wrap">
            <table className="ledger-table">
              <thead>
                <tr>
                  <th>Citizen</th>
                  <th>Game & Region</th>
                  <th>UID / Tag</th>
                  <th>Build & Note</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ textAlign: 'center', padding: '40px 16px', color: 'var(--ink-muted)' }}>
                      {gamesConnections.length === 0
                        ? 'Belum ada data Game Connection realtime. Klik Link Your Game UID atau jalankan /games link di Discord.'
                        : 'Tidak ada Game Connection yang cocok dengan filter pencarian.'}
                    </td>
                  </tr>
                ) : (
                  filtered.map((item) => {
                    const isMine = currentUser && currentUser.discordId === item.discordId;
                    const st = getConnectionStatuses(item);
                    const isCompGame = COMPETITIVE_GAMES.has(item.game);
                    return (
                      <tr key={item.id} className="clickable-row" onClick={() => setInspectPlayer(item)}>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                            <img src={item.avatar} alt={item.username} className="avatar-circle" />
                            <div>
                              <div style={{ fontWeight: 600 }}>@{item.username}</div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap', marginTop: '2px' }}>
                                <GodBadge hasGodRole={item.hasGodRole} tier={item.tier} compact />
                                <TierBadge tier={item.tier} />
                              </div>
                            </div>
                          </div>
                        </td>
                        <td>
                          <div style={{ fontWeight: 600 }}>{item.game}</div>
                          <div className="mono" style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>
                            {item.serverRegion}
                          </div>
                        </td>
                        <td className="mono" style={{ color: 'var(--accent-cobalt)', fontWeight: 600 }}>
                          {item.uid}
                        </td>
                        <td>
                          <div>{item.roleOrMain || 'Open Squad'}</div>
                          {item.note && (
                            <div style={{ fontSize: '0.8rem', color: 'var(--ink-muted)', marginTop: '2px' }}>
                              {item.note}
                            </div>
                          )}
                        </td>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                            {st.lfp && (
                              <span
                                className="mono"
                                style={{
                                  fontSize: '0.7rem',
                                  fontWeight: 600,
                                  color: 'var(--accent-laurel)',
                                  border: '1px solid var(--accent-laurel)',
                                  borderRadius: '999px',
                                  padding: '2px 8px',
                                }}
                              >
                                LFP · PARTY
                              </span>
                            )}
                            {st.lfg && (
                              <span
                                className="mono"
                                style={{
                                  fontSize: '0.7rem',
                                  fontWeight: 600,
                                  color: 'var(--accent-bronze)',
                                  border: '1px solid var(--accent-bronze)',
                                  borderRadius: '999px',
                                  padding: '2px 8px',
                                }}
                              >
                                LFG · GUILD
                              </span>
                            )}
                            {st.solo && (
                              <span
                                className="mono"
                                style={{
                                  fontSize: '0.7rem',
                                  fontWeight: 600,
                                  color: 'var(--ink-muted)',
                                  border: '1px solid var(--rule-hairline)',
                                  borderRadius: '999px',
                                  padding: '2px 8px',
                                }}
                              >
                                SOLO PLAY
                              </span>
                            )}
                            {isCompGame && item.playPreference && (
                              <span
                                className="mono"
                                style={{
                                  fontSize: '0.7rem',
                                  fontWeight: 600,
                                  color: item.playPreference === 'Competitive' ? 'var(--accent-terracotta)' : 'var(--accent-cobalt)',
                                  border: `1px solid ${item.playPreference === 'Competitive' ? 'var(--accent-terracotta)' : 'var(--accent-cobalt)'}`,
                                  borderRadius: '999px',
                                  padding: '2px 8px',
                                }}
                              >
                                {item.playPreference.toUpperCase()}
                              </span>
                            )}
                          </div>
                        </td>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                            <button
                              type="button"
                              className="action-outline"
                              style={{ padding: '5px 8px', fontSize: '0.76rem' }}
                              onClick={(e) => copyUid(e, item.id, item.uid)}
                            >
                              {copiedId === item.id ? <Check size={13} /> : <Copy size={13} />}
                              <span>{copiedId === item.id ? 'Copied' : 'Copy'}</span>
                            </button>
                            {isMine && (
                              <button
                                type="button"
                                className="icon-action"
                                title="Remove my UID"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  deleteGameConnection(item.id);
                                }}
                                style={{ color: 'var(--accent-terracotta)' }}
                              >
                                <Trash2 size={14} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Register Game UID Popup Modal */}
      {showForm && (
        <div
          className="scrim-center"
          role="dialog"
          aria-modal="true"
          aria-label="Register Game UID"
          onClick={() => setShowForm(false)}
        >
          <div
            className="center-sheet"
            style={{ width: 'min(740px, 100%)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '16px' }}>
              <div>
                <span className="kicker">Cross-Realm UID Registry</span>
                <h2 style={{ fontSize: '2.1rem', lineHeight: 1.05, marginTop: '4px' }}>Register Game UID</h2>
              </div>
              <button
                type="button"
                className="icon-action"
                onClick={() => setShowForm(false)}
                aria-label="Close Register Game UID popup"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSubmit} style={{ marginTop: '22px' }}>
              <div className="inline-form-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
                <div className="field-stack">
                  <label className="field-label" htmlFor="gc-game">Game</label>
                  <CustomSelect
                    id="gc-game"
                    value={form.game}
                    onChange={(val) =>
                      setForm((prev) => ({
                        ...prev,
                        game: val,
                        playPreference: COMPETITIVE_GAMES.has(val) ? prev.playPreference || 'Competitive' : '',
                      }))
                    }
                    options={GAMES.filter((g) => g !== 'All')}
                  />
                </div>
                <div className="field-stack">
                  <label className="field-label" htmlFor="gc-uid">UID / Handle</label>
                  <input
                    id="gc-uid"
                    required
                    className="field-line"
                    value={form.uid}
                    onChange={(e) => setForm({ ...form, uid: e.target.value })}
                    placeholder="800419283 or TAG#ID"
                  />
                </div>
                <div className="field-stack">
                  <label className="field-label" htmlFor="gc-region">Server Region</label>
                  <input
                    id="gc-region"
                    className="field-line"
                    value={form.serverRegion}
                    onChange={(e) => setForm({ ...form, serverRegion: e.target.value })}
                  />
                </div>
                <div className="field-stack">
                  <label className="field-label" htmlFor="gc-main">Main / Role</label>
                  <input
                    id="gc-main"
                    className="field-line"
                    value={form.roleOrMain}
                    onChange={(e) => setForm({ ...form, roleOrMain: e.target.value })}
                    placeholder="E2 Aglaea Support"
                  />
                </div>
              </div>

              <div className="field-stack" style={{ marginTop: '14px' }}>
                <label className="field-label" htmlFor="gc-note">Co-op / Squad Note</label>
                <input
                  id="gc-note"
                  className="field-line"
                  value={form.note}
                  onChange={(e) => setForm({ ...form, note: e.target.value })}
                  placeholder="Weekly boss carries, rank push, or chill coop"
                />
              </div>

              {/* Status Mode Options: LFP (Looking For Party), LFG (Looking For Guild), Solo Play */}
              <div style={{ marginTop: '20px' }}>
                <span className="field-label">Status Bermain (LFP / LFG / Solo Play)</span>
                <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', marginTop: '10px' }}>
                  <ToggleSwitch
                    compact
                    checked={form.lookingForParty}
                    onChange={(val) =>
                      setForm((prev) => ({
                        ...prev,
                        lookingForParty: val,
                        soloPlay: val ? false : !prev.lookingForGuild,
                      }))
                    }
                    label="LFP (Looking For Party)"
                  />
                  <ToggleSwitch
                    compact
                    checked={form.lookingForGuild}
                    onChange={(val) =>
                      setForm((prev) => ({
                        ...prev,
                        lookingForGuild: val,
                        soloPlay: val ? false : !prev.lookingForParty,
                      }))
                    }
                    label="LFG (Looking For Guild)"
                  />
                  <ToggleSwitch
                    compact
                    checked={form.soloPlay}
                    onChange={(val) =>
                      setForm((prev) => ({
                        ...prev,
                        soloPlay: val,
                        lookingForParty: val ? false : !prev.lookingForGuild,
                        lookingForGuild: val ? false : prev.lookingForGuild,
                      }))
                    }
                    label="Solo Play"
                  />
                </div>
              </div>

              {/* Competitive vs Fun Selector — Only shown for Competitive Games */}
              {isSelectedGameCompetitive && (
                <div style={{ marginTop: '20px' }}>
                  <span className="field-label">Mode Game Competitive ({form.game})</span>
                  <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginTop: '10px' }}>
                    {[
                      { id: 'Competitive', label: 'Competitive (Push Rank)', icon: Swords, accent: 'var(--accent-terracotta)' },
                      { id: 'Fun', label: 'Fun (Casual / Enjoy)', icon: Gamepad2, accent: 'var(--accent-cobalt)' },
                    ].map((opt) => {
                      const Icon = opt.icon;
                      const active = (form.playPreference || 'Competitive') === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setForm((prev) => ({ ...prev, playPreference: opt.id }))}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '8px',
                            padding: '8px 16px',
                            borderRadius: '999px',
                            fontSize: '0.82rem',
                            fontWeight: 600,
                            border: `1px solid ${active ? opt.accent : 'var(--rule-hairline)'}`,
                            color: active ? opt.accent : 'var(--ink-secondary)',
                            background: active ? 'var(--surface-nav-active)' : 'transparent',
                            transition: 'all 0.2s ease',
                          }}
                        >
                          <Icon size={14} />
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '26px', flexWrap: 'wrap' }}>
                <button type="button" className="action-subtle" onClick={() => setShowForm(false)}>
                  Cancel
                </button>
                <button type="submit" className="action-primary">
                  Save Connection
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {inspectPlayer && (
        <div className="scrim-backdrop" role="dialog" aria-modal="true" onClick={() => setInspectPlayer(null)}>
          <aside className="side-drawer" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                <img src={inspectPlayer.avatar} alt={inspectPlayer.username} className="avatar-circle" style={{ width: '48px', height: '48px' }} />
                <div>
                  <span className="kicker">Squad Briefing</span>
                  <h2 style={{ fontSize: '1.9rem', lineHeight: 1 }}>@{inspectPlayer.username}</h2>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap', marginTop: '4px' }}>
                    <GodBadge hasGodRole={inspectPlayer.hasGodRole} tier={inspectPlayer.tier} compact />
                    <TierBadge tier={inspectPlayer.tier} showRank />
                  </div>
                </div>
              </div>
              <button type="button" onClick={() => setInspectPlayer(null)} aria-label="Close briefing">
                <X size={20} color="var(--ink-secondary)" />
              </button>
            </div>

            <div className="stream-list" style={{ marginTop: '28px' }}>
              {playerGames.map((g) => {
                const st = getConnectionStatuses(g);
                const statusLabels = [
                  st.lfp ? 'LFP (Looking For Party)' : null,
                  st.lfg ? 'LFG (Looking For Guild)' : null,
                  st.solo ? 'Solo Play' : null,
                  COMPETITIVE_GAMES.has(g.game) && g.playPreference ? `Mode: ${g.playPreference}` : null,
                ].filter(Boolean);
                return (
                  <div key={g.id} className="stream-row">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                      <strong style={{ fontSize: '1.05rem' }}>{g.game}</strong>
                      <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>{g.serverRegion}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '10px' }}>
                      <span className="mono" style={{ fontSize: '1rem', color: 'var(--accent-cobalt)', fontWeight: 600 }}>
                        {g.uid}
                      </span>
                      <button
                        type="button"
                        className="action-outline"
                        style={{ padding: '4px 8px', fontSize: '0.76rem' }}
                        onClick={(e) => copyUid(e, g.id, g.uid)}
                      >
                        {copiedId === g.id ? <Check size={13} /> : <Copy size={13} />}
                        <span>{copiedId === g.id ? 'Copied' : 'Copy UID'}</span>
                      </button>
                    </div>
                    {statusLabels.length > 0 && (
                      <div className="mono" style={{ fontSize: '0.72rem', color: 'var(--accent-laurel)', marginTop: '8px' }}>
                        {statusLabels.join(' · ')}
                      </div>
                    )}
                    {g.roleOrMain && (
                      <p style={{ fontSize: '0.86rem', color: 'var(--ink-secondary)', marginTop: '6px' }}>
                        Role: {g.roleOrMain}
                      </p>
                    )}
                    {g.note && (
                      <p style={{ fontSize: '0.84rem', color: 'var(--ink-muted)', marginTop: '4px' }}>
                        {g.note}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              className="action-primary"
              style={{ marginTop: '24px', width: '100%', justifyContent: 'center' }}
              onClick={() => {
                const id = inspectPlayer.discordId;
                setInspectPlayer(null);
                openProfilePage(id);
              }}
            >
              <User size={15} />
              <span>Open Full Profile Page</span>
            </button>
          </aside>
        </div>
      )}
    </div>
  );
}
