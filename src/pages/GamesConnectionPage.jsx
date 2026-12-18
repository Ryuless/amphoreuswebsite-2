import { useMemo, useState } from 'react';
import { Check, Copy, Plus, Search, Trash2, User, X } from 'lucide-react';
import { useAmphoreus } from '../context/AmphoreusContext';
import CustomSelect from '../components/CustomSelect';
import TierBadge from '../components/TierBadge';
import ToggleSwitch from '../components/ToggleSwitch';

const GAMES = [
  'All',
  'Honkai: Star Rail',
  'Genshin Impact',
  'Wuthering Waves',
  'Valorant',
  'Zenless Zone Zero',
  'Minecraft SMP',
];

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
  const [lfgOnly, setLfgOnly] = useState(false);
  const [search, setSearch] = useState('');
  const [copiedId, setCopiedId] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [inspectPlayer, setInspectPlayer] = useState(null);

  const [form, setForm] = useState({
    game: 'Honkai: Star Rail',
    uid: '',
    serverRegion: 'Asia',
    roleOrMain: '',
    lookingForGroup: true,
    note: '',
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return gamesConnections.filter((item) => {
      const gOk = gameFilter === 'All' || item.game === gameFilter;
      const lfgOk = !lfgOnly || item.lookingForGroup;
      const qOk =
        !q ||
        item.username.toLowerCase().includes(q) ||
        item.uid.toLowerCase().includes(q) ||
        (item.roleOrMain || '').toLowerCase().includes(q);
      return gOk && lfgOk && qOk;
    });
  }, [gamesConnections, gameFilter, lfgOnly, search]);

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

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.uid.trim()) return;
    await upsertGameConnection(form);
    setForm({
      game: 'Honkai: Star Rail',
      uid: '',
      serverRegion: 'Asia',
      roleOrMain: '',
      lookingForGroup: true,
      note: '',
    });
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
              Click any citizen row to inspect all game handles linked to their Discord profile, or link your own
              UID directly from here or via <code>/game link</code> in Discord.
            </p>
            <button
              type="button"
              className="action-primary"
              onClick={() => {
                if (!currentUser) {
                  setAuthModalOpen(true);
                  return;
                }
                setShowForm((v) => !v);
              }}
            >
              <Plus size={16} />
              <span>{showForm ? 'Close Form' : 'Link Your Game UID'}</span>
            </button>
          </div>
        </div>
      </section>

      <div className={`accordion-body ${showForm ? 'open' : ''}`}>
        <div className="accordion-inner">
          <section className="band-deep" style={{ padding: '36px 0' }}>
            <div className="wrap">
              <form onSubmit={handleSubmit}>
                <h2 style={{ fontSize: '1.85rem' }}>Register Game UID</h2>
                <div className="inline-form-grid">
                  <div className="field-stack">
                    <label className="field-label" htmlFor="gc-game">Game</label>
                    <CustomSelect
                      id="gc-game"
                      value={form.game}
                      onChange={(val) => setForm({ ...form, game: val })}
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
                  <div className="field-stack">
                    <label className="field-label" htmlFor="gc-note">Co-op Note</label>
                    <input
                      id="gc-note"
                      className="field-line"
                      value={form.note}
                      onChange={(e) => setForm({ ...form, note: e.target.value })}
                      placeholder="Weekly boss carries"
                    />
                  </div>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '14px' }}>
                  <ToggleSwitch
                    checked={form.lookingForGroup}
                    onChange={(val) => setForm({ ...form, lookingForGroup: val })}
                    label="Mark as Looking For Group (LFG)"
                  />
                  <div style={{ display: 'flex', gap: '16px' }}>
                    <button type="submit" className="action-primary">Save Connection</button>
                    <button type="button" className="action-subtle" onClick={() => setShowForm(false)}>Cancel</button>
                  </div>
                </div>
              </form>
            </div>
          </section>
        </div>
      </div>

      <section className="band-base">
        <div className="wrap">
          <div className="filter-strip">
            <div className="tab-row">
              {GAMES.map((g) => (
                <button
                  key={g}
                  type="button"
                  className={`tab-btn ${gameFilter === g ? 'active' : ''}`}
                  onClick={() => setGameFilter(g)}
                >
                  {g}
                </button>
              ))}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
              <ToggleSwitch
                compact
                checked={lfgOnly}
                onChange={setLfgOnly}
                label="LFG ONLY"
              />
              <div className="search-line">
                <Search size={14} color="var(--ink-muted)" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search UID or player..."
                />
              </div>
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
                {filtered.map((item) => {
                  const isMine = currentUser && currentUser.discordId === item.discordId;
                  return (
                    <tr key={item.id} className="clickable-row" onClick={() => setInspectPlayer(item)}>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                          <img src={item.avatar} alt={item.username} className="avatar-circle" />
                          <div>
                            <div style={{ fontWeight: 600 }}>@{item.username}</div>
                            <TierBadge tier={item.tier} />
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
                      <td className="mono" style={{ fontSize: '0.74rem', fontWeight: 600, color: item.lookingForGroup ? 'var(--accent-laurel)' : 'var(--ink-muted)' }}>
                        {item.lookingForGroup ? 'LFG OPEN' : 'CHILL'}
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
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {inspectPlayer && (
        <div className="scrim-backdrop" role="dialog" aria-modal="true" onClick={() => setInspectPlayer(null)}>
          <aside className="side-drawer" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                <img src={inspectPlayer.avatar} alt={inspectPlayer.username} className="avatar-circle" style={{ width: '48px', height: '48px' }} />
                <div>
                  <span className="kicker">Squad Briefing</span>
                  <h2 style={{ fontSize: '1.9rem', lineHeight: 1 }}>@{inspectPlayer.username}</h2>
                  <div style={{ marginTop: '4px' }}>
                    <TierBadge tier={inspectPlayer.tier} showRank />
                  </div>
                </div>
              </div>
              <button type="button" onClick={() => setInspectPlayer(null)} aria-label="Close briefing">
                <X size={20} color="var(--ink-secondary)" />
              </button>
            </div>

            <div className="stream-list" style={{ marginTop: '28px' }}>
              {playerGames.map((g) => (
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
                  {g.roleOrMain && (
                    <p style={{ fontSize: '0.86rem', color: 'var(--ink-secondary)', marginTop: '8px' }}>
                      Role: {g.roleOrMain}
                    </p>
                  )}
                  {g.note && (
                    <p style={{ fontSize: '0.84rem', color: 'var(--ink-muted)', marginTop: '4px' }}>
                      {g.note}
                    </p>
                  )}
                </div>
              ))}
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
