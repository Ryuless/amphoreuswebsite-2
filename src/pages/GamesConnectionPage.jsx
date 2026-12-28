import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Gamepad2, Lock, MessageCircle, Plus, Search, Swords, Trash2, User, X } from 'lucide-react';
import { useAmphoreus } from '../context/AmphoreusContext';
import {
  CORE_GAMES,
  GAME_CATEGORIES,
  isCompetitiveCategory,
  resolveGameMeta,
} from '../data/gameCatalog';
import { canViewTargetProfile } from '../utils/friendHelpers';
import {
  getDrawerThemeClass,
  getDrawerThemeMeta,
  getNameEffectClass,
  getProfileBannerClass,
  getProfileBannerMeta,
  handleInteractiveBannerPointerMove,
} from '../utils/coinShopHelpers';
import BannerEffectLayer from '../components/BannerEffectLayer';
import CosmeticAvatar from '../components/CosmeticAvatar';
import CustomSelect from '../components/CustomSelect';
import ModalPortal from '../components/ModalPortal';
import TierBadge, { GodBadge } from '../components/TierBadge';
import ToggleSwitch from '../components/ToggleSwitch';
import { UserStatusDot, UserStatusPill } from '../components/UserStatusDot';

const CORE_FILTER_TABS = [
  'All',
  'Honkai: Star Rail',
  'Genshin Impact',
  'Wuthering Waves',
  'Zenless Zone Zero',
  'Arknights: Endfield',
  'Silver Palace',
  'Mobile Legends (MLBB)',
  'Valorant',
  'Honor of Kings (HoK)',
  'League of Legends',
  'Minecraft',
];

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

function buildFormDefaults(gameId = 'Honkai: Star Rail') {
  const meta = resolveGameMeta(gameId);
  if (meta.category === GAME_CATEGORIES.MINECRAFT) {
    return {
      gameSelection: 'Minecraft',
      customGameName: '',
      uid: '',
      serverRegion: 'Java Edition',
      inGameUsername: '',
      highRank: '',
      gameMode: meta.modes?.[0] || 'Survival SMP',
      highlightedChar: '',
      serverIp: '',
      minecraftEdition: meta.editions?.[0]?.value || 'Java Edition',
      minecraftVersion: '1.21.4',
      lookingForParty: true,
      lookingForGuild: false,
      soloPlay: false,
      playPreference: '',
      note: '',
    };
  }
  if (meta.category === GAME_CATEGORIES.COMPETITIVE) {
    return {
      gameSelection: meta.isCustom ? '__custom_competitive__' : meta.id,
      customGameName: '',
      uid: '',
      serverRegion: meta.servers?.[0]?.value || 'Asia / SEA',
      inGameUsername: '',
      highRank: meta.ranks?.[0]?.value || 'Unranked',
      gameMode: meta.modes?.[0] || 'Ranked',
      highlightedChar: '',
      serverIp: '',
      minecraftEdition: '',
      minecraftVersion: '',
      lookingForParty: true,
      lookingForGuild: false,
      soloPlay: false,
      playPreference: 'Competitive',
      note: '',
    };
  }
  return {
    gameSelection: meta.id,
    customGameName: '',
    uid: '',
    serverRegion: meta.servers?.[0]?.value || 'Asia',
    inGameUsername: '',
    highRank: '',
    gameMode: '',
    highlightedChar: '',
    serverIp: '',
    minecraftEdition: '',
    minecraftVersion: '',
    lookingForParty: true,
    lookingForGuild: false,
    soloPlay: false,
    playPreference: '',
    note: '',
  };
}

function getCategoryBadgeLabel(category) {
  if (category === GAME_CATEGORIES.COMPETITIVE) return 'Competitive Squad';
  if (category === GAME_CATEGORIES.MINECRAFT) return 'Minecraft Sandbox';
  return 'RPG & Co-op';
}

function renderDetailSummary(item) {
  const meta = resolveGameMeta(item.game);
  if (meta.category === GAME_CATEGORIES.COMPETITIVE) {
    const ign = item.inGameUsername;
    const rank = item.highRank;
    const mode = item.gameMode;
    const headline = [ign ? `IGN: ${ign}` : '', rank, mode].filter(Boolean).join(' · ') || item.roleOrMain || 'Competitive Player';
    return { headline, note: item.note };
  }
  if (meta.category === GAME_CATEGORIES.MINECRAFT) {
    const edition = item.minecraftEdition || item.serverRegion || 'Java Edition';
    const ver = item.minecraftVersion ? `v${item.minecraftVersion}` : '';
    const mode = item.gameMode || '';
    const headline = [edition, ver, mode].filter(Boolean).join(' · ') || item.roleOrMain || 'Survival SMP';
    return { headline, note: item.note };
  }
  const char = item.highlightedChar || item.roleOrMain;
  return {
    headline: char ? `Showcase: ${char}` : 'Co-op Open Squad',
    note: item.note,
  };
}

export default function GamesConnectionPage() {
  const {
    gamesConnections,
    leaderboard,
    upsertGameConnection,
    deleteGameConnection,
    openProfilePage,
    getUserPrivacy,
    getFriendRelation,
    getMemberStatus,
    openChatWithUser,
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
  const [form, setForm] = useState(() => buildFormDefaults('Honkai: Star Rail'));

  const selectedMeta = useMemo(() => resolveGameMeta(form.gameSelection), [form.gameSelection]);
  const selectedCategory = selectedMeta.category;
  const showCompetitiveFilter = gameFilter === 'All' || isCompetitiveCategory(gameFilter);

  const filterTabs = useMemo(() => {
    const dynamicExtras = [];
    const seenLower = new Set(CORE_FILTER_TABS.map((t) => t.toLowerCase()));
    seenLower.add('minecraft smp');
    for (const item of gamesConnections) {
      const name = String(item.game || '').trim();
      if (!name) continue;
      const lower = name.toLowerCase();
      if (!seenLower.has(lower)) {
        seenLower.add(lower);
        dynamicExtras.push(name);
      }
    }
    return [...CORE_FILTER_TABS, ...dynamicExtras];
  }, [gamesConnections]);

  const gameSelectOptions = useMemo(
    () =>
      CORE_GAMES.map((g) => ({
        value: g.id,
        label: g.label,
        hint: getCategoryBadgeLabel(g.category),
      })),
    []
  );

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
      const itemGameLower = String(item.game || '').toLowerCase();
      const gOk =
        gameFilter === 'All' ||
        (gameFilter === 'Minecraft'
          ? itemGameLower === 'minecraft' || itemGameLower === 'minecraft smp'
          : item.game === gameFilter);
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
      const isMine = Boolean(currentUser && currentUser.discordId === item.discordId);
      const priv = getUserPrivacy(item.discordId);
      const isFriend = getFriendRelation(item.discordId).kind === 'friends';
      const uidHidden =
        !isMine &&
        ((priv.hideGameUids && !isFriend) ||
          !canViewTargetProfile({ targetPrivacy: priv, isOwnProfile: isMine, isFriend }));

      const searchableText = [
        item.username,
        item.game,
        item.serverRegion,
        item.inGameUsername,
        item.highRank,
        item.gameMode,
        item.highlightedChar,
        item.roleOrMain,
        item.note,
        ...(uidHidden ? [] : [item.uid, item.serverIp]),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      const qOk = !q || searchableText.includes(q);
      return gOk && statusOk && modeOk && qOk;
    });
  }, [gamesConnections, gameFilter, statusFilter, playModeFilter, showCompetitiveFilter, search, currentUser, getUserPrivacy, getFriendRelation]);

  const playerGames = useMemo(() => {
    if (!inspectPlayer) return [];
    return gamesConnections.filter((g) => g.discordId === inspectPlayer.discordId);
  }, [gamesConnections, inspectPlayer]);

  const copyText = async (e, key, text, label = 'UID') => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(key);
      notify(`Copied ${label} ${text}`, 'success');
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      notify('Copy failed. Please copy manually.', 'error');
    }
  };

  const handleGameChange = (nextGameId) => {
    setForm((prev) => {
      const next = buildFormDefaults(nextGameId);
      return {
        ...next,
        lookingForParty: prev.lookingForParty,
        lookingForGuild: prev.lookingForGuild,
        soloPlay: prev.soloPlay,
      };
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const cleanUid = form.uid.trim();
    if (!cleanUid) {
      notify('Isi ID / UID / Username game terlebih dahulu.', 'error');
      return;
    }
    if (selectedMeta.isCustom && !form.customGameName.trim()) {
      notify('Isi nama game competitive terlebih dahulu.', 'error');
      return;
    }

    const resolvedGame = selectedMeta.isCustom ? form.customGameName.trim() : selectedMeta.id;
    const isComp = selectedCategory === GAME_CATEGORIES.COMPETITIVE;
    const isMc = selectedCategory === GAME_CATEGORIES.MINECRAFT;

    await upsertGameConnection({
      category: selectedCategory,
      game: resolvedGame,
      uid: cleanUid,
      serverRegion: isMc ? form.minecraftEdition : form.serverRegion.trim() || 'Asia',
      inGameUsername: isComp ? form.inGameUsername.trim() : '',
      highRank: isComp ? form.highRank.trim() : '',
      gameMode: isComp || isMc ? form.gameMode.trim() : '',
      highlightedChar: selectedCategory === GAME_CATEGORIES.RPG ? form.highlightedChar.trim() : '',
      serverIp: isMc ? form.serverIp.trim() : '',
      minecraftEdition: isMc ? form.minecraftEdition : '',
      minecraftVersion: isMc ? form.minecraftVersion.trim() : '',
      lookingForParty: form.lookingForParty,
      lookingForGuild: form.lookingForGuild,
      soloPlay: form.soloPlay,
      playPreference: isComp ? form.playPreference || 'Competitive' : '',
      note: form.note.trim(),
    });

    setForm(buildFormDefaults('Honkai: Star Rail'));
    setShowForm(false);
  };

  return (
    <div className="page-transition">
      <section className="masthead-band">
        <div className="wrap masthead-split">
          <div>
            <h1 className="page-title">Games Connection</h1>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', alignItems: 'flex-start' }}>
            <p style={{ color: 'var(--ink-secondary)', lineHeight: 1.65 }}>
              Klik baris citizen untuk melihat seluruh profil game mereka, atau daftarkan UID / Riot ID / Server IP
              Anda dengan opsi server &amp; rank konkret in-game, LFP (Looking For Party), LFG (Looking For Guild),
              Solo Play, dan mode Competitive/Fun via pop-up atau <code>/games link</code> di Discord.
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
              {filterTabs.map((g) => (
                <button
                  key={g}
                  type="button"
                  role="tab"
                  aria-selected={gameFilter === g}
                  className={`tab-btn ${gameFilter === g ? 'active' : ''}`}
                  onClick={() => {
                    setGameFilter(g);
                    if (g !== 'All' && !isCompetitiveCategory(g)) {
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
                placeholder="Search UID, IGN, Rank, Char..."
              />
            </div>
          </div>

          <div className="ledger-table-wrap desktop-ledger-only">
            <table className="ledger-table">
              <thead>
                <tr>
                  <th>Citizen</th>
                  <th>Game &amp; Region</th>
                  <th>ID / UID / Handle</th>
                  <th>Char, Rank &amp; Notes</th>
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
                    const priv = getUserPrivacy(item.discordId);
                    const isFriend = getFriendRelation(item.discordId).kind === 'friends';
                    const uidProtected =
                      !isMine &&
                      ((priv.hideGameUids && !isFriend) ||
                        !canViewTargetProfile({ targetPrivacy: priv, isOwnProfile: isMine, isFriend }));
                    const st = getConnectionStatuses(item);
                    const isCompGame = isCompetitiveCategory(item.game);
                    const isMcGame = resolveGameMeta(item.game).category === GAME_CATEGORIES.MINECRAFT;
                    const rowStatus = getMemberStatus(item.discordId);
                    const detail = renderDetailSummary(item);

                    return (
                      <tr key={item.id} className="clickable-row" onClick={() => setInspectPlayer(item)}>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                            <span className="avatar-status-anchor" style={{ flexShrink: 0 }}>
                              <img src={item.avatar} alt={item.username} className="avatar-circle" />
                              <span className="avatar-status-corner">
                                <UserStatusDot status={rowStatus.status} size="sm" />
                              </span>
                            </span>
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
                            {item.serverRegion || item.minecraftEdition || 'Global'}
                          </div>
                        </td>
                        <td>
                          <div className="mono" style={{ color: uidProtected ? 'var(--ink-muted)' : 'var(--accent-cobalt)', fontWeight: 600 }}>
                            {uidProtected ? 'Terlindungi Privasi' : item.uid}
                          </div>
                          {isMcGame && item.serverIp && !uidProtected && (
                            <div className="mono" style={{ fontSize: '0.72rem', color: 'var(--ink-secondary)', marginTop: '2px' }}>
                              IP: {item.serverIp}
                            </div>
                          )}
                          {isCompGame && item.inGameUsername && (
                            <div className="mono" style={{ fontSize: '0.72rem', color: 'var(--ink-secondary)', marginTop: '2px' }}>
                              IGN: {item.inGameUsername}
                            </div>
                          )}
                        </td>
                        <td>
                          <div style={{ fontWeight: 500 }}>{detail.headline}</div>
                          {detail.note && (
                            <div style={{ fontSize: '0.8rem', color: 'var(--ink-muted)', marginTop: '2px' }}>
                              {detail.note}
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
                            {uidProtected ? (
                              <span className="mono" style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '0.74rem', color: 'var(--ink-muted)' }}>
                                <Lock size={12} aria-hidden="true" />
                                <span>Private</span>
                              </span>
                            ) : (
                              <button
                                type="button"
                                className="action-outline"
                                style={{ padding: '5px 8px', fontSize: '0.76rem' }}
                                onClick={(e) => copyText(e, item.id, item.uid, isMcGame ? 'Username' : 'ID')}
                              >
                                {copiedId === item.id ? <Check size={13} /> : <Copy size={13} />}
                                <span>{copiedId === item.id ? 'Copied' : 'Copy'}</span>
                              </button>
                            )}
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

          <div className="mobile-ledger-list" role="list" aria-label="Games Connection mobile list">
            {filtered.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '28px 12px', color: 'var(--ink-muted)', fontSize: '0.88rem' }}>
                {gamesConnections.length === 0
                  ? 'Belum ada data Game Connection realtime. Klik Link Your Game UID atau jalankan /games link di Discord.'
                  : 'Tidak ada Game Connection yang cocok dengan filter pencarian.'}
              </div>
            ) : (
              filtered.map((item) => {
                const isMine = currentUser && currentUser.discordId === item.discordId;
                const priv = getUserPrivacy(item.discordId);
                const isFriend = getFriendRelation(item.discordId).kind === 'friends';
                const uidProtected =
                  !isMine &&
                  ((priv.hideGameUids && !isFriend) ||
                    !canViewTargetProfile({ targetPrivacy: priv, isOwnProfile: isMine, isFriend }));
                const st = getConnectionStatuses(item);
                const isCompGame = isCompetitiveCategory(item.game);
                const isMcGame = resolveGameMeta(item.game).category === GAME_CATEGORIES.MINECRAFT;
                const rowStatus = getMemberStatus(item.discordId);
                const detail = renderDetailSummary(item);

                return (
                  <article
                    key={`game-mob-${item.id}`}
                    role="listitem"
                    className="mobile-ledger-row"
                    onClick={() => setInspectPlayer(item)}
                  >
                    <div className="mobile-ledger-head">
                      <span className="avatar-status-anchor" style={{ flexShrink: 0 }}>
                        <img
                          src={item.avatar}
                          alt={item.username}
                          className="avatar-circle"
                          style={{ width: '38px', height: '38px' }}
                        />
                        <span className="avatar-status-corner">
                          <UserStatusDot status={rowStatus.status} size="sm" />
                        </span>
                      </span>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontWeight: 600, fontSize: '0.94rem' }}>@{item.username}</div>
                        <div style={{ fontSize: '0.78rem', color: 'var(--ink-secondary)', marginTop: '2px' }}>
                          {item.game} · <span className="mono">{item.serverRegion || item.minecraftEdition || 'Global'}</span>
                        </div>
                      </div>
                      <div onClick={(e) => e.stopPropagation()} style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
                        {uidProtected ? (
                          <span className="mono" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '0.72rem', color: 'var(--ink-muted)' }}>
                            <Lock size={11} aria-hidden="true" />
                            <span>Private</span>
                          </span>
                        ) : (
                          <button
                            type="button"
                            className="friend-action-btn"
                            onClick={(e) => copyText(e, item.id, item.uid, isMcGame ? 'Username' : 'ID')}
                          >
                            {copiedId === item.id ? <Check size={12} /> : <Copy size={12} />}
                            <span>{copiedId === item.id ? 'Copied' : item.uid}</span>
                          </button>
                        )}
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
                    </div>

                    <div className="mobile-ledger-tags">
                      <GodBadge hasGodRole={item.hasGodRole} tier={item.tier} compact />
                      <TierBadge tier={item.tier} />
                      {st.lfp && <span className="friend-chip mono" style={{ color: 'var(--accent-laurel)', borderColor: 'var(--accent-laurel)' }}>LFP · PARTY</span>}
                      {st.lfg && <span className="friend-chip mono" style={{ color: 'var(--accent-bronze)', borderColor: 'var(--accent-bronze)' }}>LFG · GUILD</span>}
                      {st.solo && <span className="friend-chip mono">SOLO PLAY</span>}
                      {isCompGame && item.playPreference && (
                        <span
                          className="friend-chip mono"
                          style={{
                            color: item.playPreference === 'Competitive' ? 'var(--accent-terracotta)' : 'var(--accent-cobalt)',
                            borderColor: item.playPreference === 'Competitive' ? 'var(--accent-terracotta)' : 'var(--accent-cobalt)',
                          }}
                        >
                          {item.playPreference.toUpperCase()}
                        </span>
                      )}
                    </div>

                    <div className="mono" style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>
                      {detail.headline}
                      {isMcGame && item.serverIp && !uidProtected ? ` · IP: ${item.serverIp}` : ''}
                      {detail.note ? ` · ${detail.note}` : ''}
                    </div>
                  </article>
                );
              })
            )}
          </div>
        </div>
      </section>

      {/* Register Game UID Popup Modal */}
      {showForm && (
        <ModalPortal>
          <div
            className="scrim-center"
            role="dialog"
            aria-modal="true"
            aria-label="Register Game UID"
            onClick={() => setShowForm(false)}
          >
            <div
              className="center-sheet"
              style={{ width: 'min(760px, 100%)' }}
              onClick={(e) => e.stopPropagation()}
            >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '16px' }}>
              <div>
                <h2 style={{ fontSize: '2rem', lineHeight: 1.05 }}>Register Game Identity</h2>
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
                  <label className="field-label" htmlFor="gc-game">Pilih Game</label>
                  <CustomSelect
                    id="gc-game"
                    value={form.gameSelection}
                    onChange={handleGameChange}
                    options={gameSelectOptions}
                  />
                </div>

                {selectedMeta.isCustom && (
                  <div className="field-stack">
                    <label className="field-label" htmlFor="gc-custom-name">Nama Game Competitive</label>
                    <input
                      id="gc-custom-name"
                      required
                      className="field-line"
                      value={form.customGameName}
                      onChange={(e) => setForm({ ...form, customGameName: e.target.value })}
                      placeholder="Mis. Rocket League / Fortnite / Rainbow Six"
                    />
                  </div>
                )}

                {/* RPG / CO-OP FIELDS */}
                {selectedCategory === GAME_CATEGORIES.RPG && (
                  <>
                    <div className="field-stack">
                      <label className="field-label" htmlFor="gc-uid">{selectedMeta.idLabel || 'UID'}</label>
                      <input
                        id="gc-uid"
                        required
                        className="field-line"
                        value={form.uid}
                        onChange={(e) => setForm({ ...form, uid: e.target.value })}
                        placeholder={selectedMeta.idPlaceholder || 'Masukkan UID in-game'}
                      />
                    </div>
                    <div className="field-stack">
                      <label className="field-label" htmlFor="gc-region">Server Region ({selectedMeta.label})</label>
                      <CustomSelect
                        id="gc-region"
                        value={form.serverRegion}
                        onChange={(val) => setForm({ ...form, serverRegion: val })}
                        options={selectedMeta.servers || []}
                      />
                    </div>
                    <div className="field-stack">
                      <label className="field-label" htmlFor="gc-char">Highlighted Char</label>
                      <input
                        id="gc-char"
                        className="field-line"
                        value={form.highlightedChar}
                        onChange={(e) => setForm({ ...form, highlightedChar: e.target.value })}
                        placeholder={selectedMeta.charPlaceholder || 'Karakter showcase di profil'}
                      />
                    </div>
                  </>
                )}

                {/* COMPETITIVE GAMES FIELDS */}
                {selectedCategory === GAME_CATEGORIES.COMPETITIVE && (
                  <>
                    <div className="field-stack">
                      <label className="field-label" htmlFor="gc-uid">{selectedMeta.idLabel || 'ID Akun'}</label>
                      <input
                        id="gc-uid"
                        required
                        className="field-line"
                        value={form.uid}
                        onChange={(e) => setForm({ ...form, uid: e.target.value })}
                        placeholder={selectedMeta.idPlaceholder || 'ID / Riot ID / Player UID'}
                      />
                    </div>
                    <div className="field-stack">
                      <label className="field-label" htmlFor="gc-ign">In-Game Username</label>
                      <input
                        id="gc-ign"
                        required
                        className="field-line"
                        value={form.inGameUsername}
                        onChange={(e) => setForm({ ...form, inGameUsername: e.target.value })}
                        placeholder={selectedMeta.ignPlaceholder || 'Nickname yang tampil di dalam game'}
                      />
                    </div>
                    <div className="field-stack">
                      <label className="field-label" htmlFor="gc-region">Server Region</label>
                      {selectedMeta.isCustom ? (
                        <input
                          id="gc-region"
                          required
                          className="field-line"
                          value={form.serverRegion}
                          onChange={(e) => setForm({ ...form, serverRegion: e.target.value })}
                          placeholder="Asia / SEA / Singapore / Global"
                        />
                      ) : (
                        <CustomSelect
                          id="gc-region"
                          value={form.serverRegion}
                          onChange={(val) => setForm({ ...form, serverRegion: val })}
                          options={selectedMeta.servers || []}
                        />
                      )}
                    </div>
                    <div className="field-stack">
                      <label className="field-label" htmlFor="gc-rank">High Rank</label>
                      {selectedMeta.isCustom ? (
                        <input
                          id="gc-rank"
                          className="field-line"
                          value={form.highRank}
                          onChange={(e) => setForm({ ...form, highRank: e.target.value })}
                          placeholder="Peak / High Rank tertinggi Anda"
                        />
                      ) : (
                        <CustomSelect
                          id="gc-rank"
                          value={form.highRank}
                          onChange={(val) => setForm({ ...form, highRank: val })}
                          options={selectedMeta.ranks || []}
                        />
                      )}
                    </div>
                    <div className="field-stack">
                      <label className="field-label" htmlFor="gc-mode">Mode Game</label>
                      {selectedMeta.isCustom ? (
                        <input
                          id="gc-mode"
                          className="field-line"
                          value={form.gameMode}
                          onChange={(e) => setForm({ ...form, gameMode: e.target.value })}
                          placeholder="Ranked / Casual / Premier"
                        />
                      ) : (
                        <CustomSelect
                          id="gc-mode"
                          value={form.gameMode}
                          onChange={(val) => setForm({ ...form, gameMode: val })}
                          options={selectedMeta.modes || []}
                        />
                      )}
                    </div>
                  </>
                )}

                {/* MINECRAFT SANDBOX FIELDS */}
                {selectedCategory === GAME_CATEGORIES.MINECRAFT && (
                  <>
                    <div className="field-stack">
                      <label className="field-label" htmlFor="gc-uid">{selectedMeta.idLabel}</label>
                      <input
                        id="gc-uid"
                        required
                        className="field-line"
                        value={form.uid}
                        onChange={(e) => setForm({ ...form, uid: e.target.value })}
                        placeholder={selectedMeta.idPlaceholder}
                      />
                    </div>
                    <div className="field-stack">
                      <label className="field-label" htmlFor="gc-mc-edition">Edition</label>
                      <CustomSelect
                        id="gc-mc-edition"
                        value={form.minecraftEdition}
                        onChange={(val) => setForm({ ...form, minecraftEdition: val, serverRegion: val })}
                        options={selectedMeta.editions || []}
                      />
                    </div>
                    <div className="field-stack">
                      <label className="field-label" htmlFor="gc-mc-ip">Server IP / Realm Address</label>
                      <input
                        id="gc-mc-ip"
                        className="field-line"
                        value={form.serverIp}
                        onChange={(e) => setForm({ ...form, serverIp: e.target.value })}
                        placeholder="play.amphoreus.net:25565 atau Realms"
                      />
                    </div>
                    <div className="field-stack">
                      <label className="field-label" htmlFor="gc-mc-mode">Mode World</label>
                      <CustomSelect
                        id="gc-mc-mode"
                        value={form.gameMode}
                        onChange={(val) => setForm({ ...form, gameMode: val })}
                        options={selectedMeta.modes || []}
                      />
                    </div>
                    <div className="field-stack">
                      <label className="field-label" htmlFor="gc-mc-ver">Versi Minecraft</label>
                      <input
                        id="gc-mc-ver"
                        className="field-line"
                        value={form.minecraftVersion}
                        onChange={(e) => setForm({ ...form, minecraftVersion: e.target.value })}
                        placeholder="1.21.4 / 1.20.1 Forge / Latest Bedrock"
                      />
                    </div>
                  </>
                )}
              </div>

              <div className="field-stack" style={{ marginTop: '14px' }}>
                <label className="field-label" htmlFor="gc-note">
                  {selectedCategory === GAME_CATEGORIES.COMPETITIVE ? 'Party Notes' : 'Co-op Notes'}
                </label>
                <input
                  id="gc-note"
                  className="field-line"
                  value={form.note}
                  onChange={(e) => setForm({ ...form, note: e.target.value })}
                  placeholder={selectedMeta.notePlaceholder || 'Catatan mabar, role, atau jam online'}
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

              {/* Competitive vs Fun Selector — Shown for Competitive Games */}
              {selectedCategory === GAME_CATEGORIES.COMPETITIVE && (
                <div style={{ marginTop: '20px' }}>
                  <span className="field-label">Gaya Bermain ({selectedMeta.isCustom ? form.customGameName || 'Competitive' : selectedMeta.label})</span>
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
        </ModalPortal>
      )}

      {inspectPlayer && (() => {
        const inspectLbMember =
          leaderboard.find((m) => m.discordId === inspectPlayer.discordId) || inspectPlayer;
        const drawerThemeClass = getDrawerThemeClass(inspectLbMember);
        const drawerThemeMeta = getDrawerThemeMeta(inspectLbMember?.equippedDrawerThemeId);
        const profileBannerMeta = getProfileBannerMeta(inspectLbMember?.equippedProfileBannerId);
        const drawerHasShader =
          drawerThemeMeta &&
          (drawerThemeMeta.theme === 'api' ||
            drawerThemeMeta.theme === 'galaksi' ||
            drawerThemeMeta.theme === 'soul' ||
            drawerThemeMeta.theme === 'kny');
        const profileBannerHasShader =
          profileBannerMeta &&
          (profileBannerMeta.theme === 'api' ||
            profileBannerMeta.theme === 'galaksi' ||
            profileBannerMeta.theme === 'soul' ||
            profileBannerMeta.theme === 'kny');
        const showHeaderProfileBanner = !(drawerHasShader && profileBannerHasShader);

        return (
        <ModalPortal>
          <div className="scrim-backdrop" role="dialog" aria-modal="true" onClick={() => setInspectPlayer(null)}>
            <aside
              className={`side-drawer ${drawerThemeClass}`.trim()}
              onMouseMove={handleInteractiveBannerPointerMove}
              onClick={(e) => e.stopPropagation()}
            >
              <BannerEffectLayer member={inspectLbMember} surface="drawer" />
              <div className={drawerThemeClass ? 'side-drawer-body' : undefined}>
            {(() => {
              const drawerStatus = getMemberStatus(inspectPlayer.discordId);
              return (
                <div
                  className={showHeaderProfileBanner ? getProfileBannerClass(inspectLbMember) : ''}
                  onMouseMove={showHeaderProfileBanner ? handleInteractiveBannerPointerMove : undefined}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    margin: '-12px -12px 0',
                    padding: '14px 12px',
                    borderRadius: '10px',
                  }}
                >
                  {showHeaderProfileBanner && (
                    <BannerEffectLayer member={inspectLbMember} surface="profile" compact />
                  )}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                    <CosmeticAvatar
                      member={inspectLbMember}
                      src={inspectPlayer.avatar}
                      alt={inspectPlayer.username}
                      size={48}
                      statusDot={<UserStatusDot status={drawerStatus.status} size="md" />}
                    />
                    <div>
                      <h2 className={getNameEffectClass(inspectLbMember)} style={{ fontSize: '1.9rem', lineHeight: 1 }}>@{inspectPlayer.username}</h2>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap', marginTop: '4px' }}>
                        <GodBadge hasGodRole={inspectPlayer.hasGodRole} tier={inspectPlayer.tier} compact />
                        <TierBadge tier={inspectPlayer.tier} showRank />
                        <UserStatusPill
                          status={drawerStatus.status}
                          mode={drawerStatus.mode}
                          activityText={drawerStatus.activityText}
                          compact
                        />
                      </div>
                    </div>
                  </div>
                  <button type="button" onClick={() => setInspectPlayer(null)} aria-label="Close briefing">
                    <X size={20} color="var(--ink-secondary)" />
                  </button>
                </div>
              );
            })()}

            <div className="stream-list" style={{ marginTop: '28px' }}>
              {playerGames.map((g) => {
                const isDrawerMine = currentUser && currentUser.discordId === g.discordId;
                const drawerPriv = getUserPrivacy(g.discordId);
                const drawerIsFriend = getFriendRelation(g.discordId).kind === 'friends';
                const drawerUidProtected =
                  !isDrawerMine &&
                  ((drawerPriv.hideGameUids && !drawerIsFriend) ||
                    !canViewTargetProfile({ targetPrivacy: drawerPriv, isOwnProfile: isDrawerMine, isFriend: drawerIsFriend }));
                const st = getConnectionStatuses(g);
                const gMeta = resolveGameMeta(g.game);
                const isCompGame = gMeta.category === GAME_CATEGORIES.COMPETITIVE;
                const isMcGame = gMeta.category === GAME_CATEGORIES.MINECRAFT;
                const detail = renderDetailSummary(g);
                const statusLabels = [
                  st.lfp ? 'LFP (Looking For Party)' : null,
                  st.lfg ? 'LFG (Looking For Guild)' : null,
                  st.solo ? 'Solo Play' : null,
                  isCompGame && g.playPreference ? `Style: ${g.playPreference}` : null,
                ].filter(Boolean);
                return (
                  <div key={g.id} className="stream-row">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                      <strong style={{ fontSize: '1.05rem' }}>{g.game}</strong>
                      <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>
                        {g.serverRegion || g.minecraftEdition || 'Global'}
                      </span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '10px' }}>
                      <span className="mono" style={{ fontSize: '1rem', color: drawerUidProtected ? 'var(--ink-muted)' : 'var(--accent-cobalt)', fontWeight: 600 }}>
                        {drawerUidProtected ? 'Terlindungi Privasi' : g.uid}
                      </span>
                      {drawerUidProtected ? (
                        <span className="mono" style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '0.74rem', color: 'var(--ink-muted)' }}>
                          <Lock size={12} aria-hidden="true" />
                          <span>Private</span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          className="action-outline"
                          style={{ padding: '4px 8px', fontSize: '0.76rem' }}
                          onClick={(e) => copyText(e, g.id, g.uid, isMcGame ? 'Username' : 'ID')}
                        >
                          {copiedId === g.id ? <Check size={13} /> : <Copy size={13} />}
                          <span>{copiedId === g.id ? 'Copied' : 'Copy'}</span>
                        </button>
                      )}
                    </div>
                    {isMcGame && g.serverIp && !drawerUidProtected && (
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '8px' }}>
                        <span className="mono" style={{ fontSize: '0.8rem', color: 'var(--ink-secondary)' }}>
                          Server IP: {g.serverIp}
                        </span>
                        <button
                          type="button"
                          className="action-outline"
                          style={{ padding: '3px 8px', fontSize: '0.72rem' }}
                          onClick={(e) => copyText(e, `${g.id}-ip`, g.serverIp, 'Server IP')}
                        >
                          {copiedId === `${g.id}-ip` ? <Check size={12} /> : <Copy size={12} />}
                          <span>{copiedId === `${g.id}-ip` ? 'Copied' : 'Copy IP'}</span>
                        </button>
                      </div>
                    )}
                    {statusLabels.length > 0 && (
                      <div className="mono" style={{ fontSize: '0.72rem', color: 'var(--accent-laurel)', marginTop: '8px' }}>
                        {statusLabels.join(' · ')}
                      </div>
                    )}
                    <p style={{ fontSize: '0.86rem', color: 'var(--ink-secondary)', marginTop: '6px' }}>
                      {detail.headline}
                    </p>
                    {detail.note && (
                      <p style={{ fontSize: '0.84rem', color: 'var(--ink-muted)', marginTop: '4px' }}>
                        {detail.note}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>

            <div style={{ display: 'flex', gap: '10px', marginTop: '24px', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="action-primary"
                style={{ flex: 1, justifyContent: 'center' }}
                onClick={() => {
                  const id = inspectPlayer.discordId || inspectPlayer.id;
                  setInspectPlayer(null);
                  openProfilePage(id, 'overview');
                }}
              >
                <User size={15} />
                <span>Open Full Profile Page</span>
              </button>

              {currentUser && currentUser.discordId !== (inspectPlayer.discordId || inspectPlayer.id) && (
                <button
                  type="button"
                  className="action-outline"
                  onClick={() => {
                    const target = inspectPlayer;
                    setInspectPlayer(null);
                    openChatWithUser(target);
                  }}
                >
                  <MessageCircle size={15} />
                  <span>Live Chat</span>
                </button>
              )}
            </div>
              </div>
            </aside>
          </div>
        </ModalPortal>
        );
      })()}
    </div>
  );
}
