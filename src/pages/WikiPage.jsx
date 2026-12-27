import { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Award,
  BookOpen,
  Calendar,
  Check,
  Clock,
  Compass,
  Copy,
  Cpu,
  Crown,
  EyeOff,
  Gamepad2,
  Globe,
  Home,
  Image,
  Lock,
  Megaphone,
  MessageCircle,
  Radio,
  Scale,
  Search,
  Send,
  Settings,
  Shield,
  ShieldCheck,
  Sparkles,
  Store,
  Sun,
  Terminal,
  Trophy,
  Unlock,
  X,
} from 'lucide-react';
import { useAmphoreus } from '../context/AmphoreusContext';
import { GOD_HIERARCHY } from '../data/seedData';
import { DISCORD_CONFIG } from '../utils/discordAuth';
import {
  GUILD_CLASSES,
  GUILD_RACES,
  GUILD_RANK_LADDER,
  REPUTATION_TIERS,
} from '../utils/reputationHelpers';
import {
  WIKI_BOT_COMMANDS,
  WIKI_BOT_SYSTEMS,
  WIKI_CHAPTERS,
  WIKI_SERVER_PILLARS,
  WIKI_WEBSITE_MODULES,
} from '../data/wikiData';
import { Reveal } from '../components/MotionPrimitives';
import TierBadge from '../components/TierBadge';

const ICON_MAP = {
  Award,
  BookOpen,
  Calendar,
  Clock,
  Compass,
  Cpu,
  Crown,
  Gamepad2,
  Globe,
  Home,
  Image,
  Megaphone,
  MessageCircle,
  Radio,
  Scale,
  Send,
  Settings,
  Shield,
  Sparkles,
  Store,
  Sun,
  Terminal,
  Trophy,
};

function resolveRoleLabel(role) {
  if (role === 'high-god') return 'HIGH GOD (PRIMODIAL / TITAN)';
  if (role === 'god') return 'GOD STAFF';
  return 'CITIZEN';
}

function resolveRoleToneClass(role) {
  if (role === 'high-god') return 'is-terracotta';
  if (role === 'god') return 'is-bronze';
  return 'is-laurel';
}

export default function WikiPage() {
  const {
    navigate,
    openChatWithUser,
    setSettingsOpen,
    botStatus,
    botConfig,
    canAccessAdmin,
    notify,
  } = useAmphoreus();

  const [activeChapter, setActiveChapter] = useState('server');
  const [searchQuery, setSearchQuery] = useState('');
  const [cmdRoleFilter, setCmdRoleFilter] = useState('all');
  const [copiedCmd, setCopiedCmd] = useState('');

  const q = searchQuery.trim().toLowerCase();
  const isSearching = q.length > 0;

  const totalSubcommands = useMemo(
    () =>
      WIKI_BOT_COMMANDS.reduce(
        (sum, c) => sum + (Array.isArray(c.subcommands) ? c.subcommands.length : 0),
        0
      ),
    []
  );

  const handleCopyCommand = async (cmdText) => {
    try {
      await navigator.clipboard.writeText(cmdText);
      setCopiedCmd(cmdText);
      notify(`Disalin: ${cmdText}`, 'success');
      window.setTimeout(() => {
        setCopiedCmd((prev) => (prev === cmdText ? '' : prev));
      }, 1800);
    } catch {
      notify('Gagal menyalin perintah.', 'error');
    }
  };

  const handleOpenModule = (mod) => {
    if (mod.actionKey === 'chat') {
      openChatWithUser();
      return;
    }
    if (mod.actionKey === 'settings') {
      setSettingsOpen(true);
      return;
    }
    if (mod.pageId) {
      navigate(mod.pageId);
    }
  };

  const filteredPillars = useMemo(() => {
    if (!q) return WIKI_SERVER_PILLARS;
    return WIKI_SERVER_PILLARS.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        p.tag.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q)
    );
  }, [q]);

  const filteredGodTiers = useMemo(() => {
    if (!q) return GOD_HIERARCHY;
    return GOD_HIERARCHY.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.designation.toLowerCase().includes(q) ||
        t.summary.toLowerCase().includes(q)
    );
  }, [q]);

  const filteredRaces = useMemo(() => {
    if (!q) return GUILD_RACES;
    return GUILD_RACES.filter(
      (r) =>
        r.label.toLowerCase().includes(q) ||
        r.origin.toLowerCase().includes(q) ||
        r.trait.toLowerCase().includes(q) ||
        r.summary.toLowerCase().includes(q)
    );
  }, [q]);

  const filteredClasses = useMemo(() => {
    if (!q) return GUILD_CLASSES;
    return GUILD_CLASSES.filter(
      (c) =>
        c.label.toLowerCase().includes(q) ||
        c.focus.toLowerCase().includes(q) ||
        c.perk.toLowerCase().includes(q)
    );
  }, [q]);

  const filteredRanks = useMemo(() => {
    if (!q) return GUILD_RANK_LADDER;
    return GUILD_RANK_LADDER.filter(
      (r) =>
        r.label.toLowerCase().includes(q) ||
        r.tierName.toLowerCase().includes(q) ||
        r.id.toLowerCase().includes(q)
    );
  }, [q]);

  const filteredReputations = useMemo(() => {
    if (!q) return REPUTATION_TIERS;
    return REPUTATION_TIERS.filter(
      (t) =>
        t.label.toLowerCase().includes(q) ||
        t.alignment.toLowerCase().includes(q) ||
        t.summary.toLowerCase().includes(q)
    );
  }, [q]);

  const filteredWebsiteModules = useMemo(() => {
    if (!q) return WIKI_WEBSITE_MODULES;
    return WIKI_WEBSITE_MODULES.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.access.toLowerCase().includes(q) ||
        m.summary.toLowerCase().includes(q) ||
        m.highlights.some((h) => h.toLowerCase().includes(q))
    );
  }, [q]);

  const filteredBotSystems = useMemo(() => {
    if (!q) return WIKI_BOT_SYSTEMS;
    return WIKI_BOT_SYSTEMS.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        s.badge.toLowerCase().includes(q) ||
        s.points.some((p) => p.toLowerCase().includes(q))
    );
  }, [q]);

  const filteredCommands = useMemo(() => {
    return WIKI_BOT_COMMANDS.filter((cmd) => {
      if (cmdRoleFilter !== 'all') {
        const matchesTop = cmd.role === cmdRoleFilter;
        const matchesSub = cmd.subcommands.some((s) => s.role === cmdRoleFilter);
        if (!matchesTop && !matchesSub) return false;
      }
      if (!q) return true;
      return (
        cmd.name.toLowerCase().includes(q) ||
        cmd.category.toLowerCase().includes(q) ||
        cmd.syntax.toLowerCase().includes(q) ||
        cmd.summary.toLowerCase().includes(q) ||
        cmd.subcommands.some(
          (s) => s.cmd.toLowerCase().includes(q) || s.desc.toLowerCase().includes(q)
        )
      );
    });
  }, [cmdRoleFilter, q]);

  const searchTotalMatches =
    filteredPillars.length +
    filteredGodTiers.length +
    filteredRaces.length +
    filteredClasses.length +
    filteredRanks.length +
    filteredReputations.length +
    filteredWebsiteModules.length +
    filteredBotSystems.length +
    filteredCommands.length;

  const showSection = (id, count) => {
    if (isSearching) return count > 0;
    return activeChapter === id;
  };

  const activeChapterMeta =
    WIKI_CHAPTERS.find((c) => c.id === activeChapter) || WIKI_CHAPTERS[0];

  const activeGuildName = botStatus.guildName || botConfig.activeGuildName || 'Amphoreus Universe';

  return (
    <div className="page-transition">
      {/* Masthead */}
      <section className="masthead-band">
        <div className="wrap masthead-split">
          <div>
            <span className="kicker">Codex &amp; Realm Documentation</span>
            <h1 className="page-title">Amphoreus Wiki</h1>
          </div>
          <div>
            <p style={{ color: 'var(--ink-secondary)', lineHeight: 1.65 }}>
              Panduan resmi dan terstruktur mengenai server Discord <strong>{activeGuildName}</strong>,
              hirarki Dewan GOD, sistem Adventurer Guild &amp; Reputasi, fungsi setiap halaman website, serta
              referensi lengkap <strong>{WIKI_BOT_COMMANDS.length} slash commands</strong> Amphoreus Oracle Bot.
            </p>
            <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', marginTop: '16px', alignItems: 'center' }}>
              <a href={DISCORD_CONFIG.inviteUrl} target="_blank" rel="noreferrer" className="action-primary">
                <span>Masuk Server Discord</span>
                <ArrowUpRight size={15} aria-hidden="true" />
              </a>
              <button type="button" className="action-outline" onClick={() => navigate('guild')}>
                <Compass size={15} aria-hidden="true" />
                <span>Buka Adventurer Guild</span>
              </button>
            </div>
          </div>
        </div>

        <div className="wrap" style={{ marginTop: '28px' }}>
          <div className="wiki-kpi-strip">
            <div className="wiki-kpi-cell">
              <span className="field-label">Bab Dokumentasi</span>
              <strong className="wiki-kpi-val">{WIKI_CHAPTERS.length} Chapters</strong>
              <span className="mono wiki-kpi-sub">Server, Guild, Web &amp; Bot</span>
            </div>
            <div className="wiki-kpi-cell">
              <span className="field-label">Slash Commands</span>
              <strong className="wiki-kpi-val">{WIKI_BOT_COMMANDS.length} Commands</strong>
              <span className="mono wiki-kpi-sub">{totalSubcommands} subcommands aktif</span>
            </div>
            <div className="wiki-kpi-cell">
              <span className="field-label">Hirarki GOD</span>
              <strong className="wiki-kpi-val">4 Orders</strong>
              <span className="mono wiki-kpi-sub">Primodial s.d. Demigod</span>
            </div>
            <div className="wiki-kpi-cell">
              <span className="field-label">Adventurer Ladder</span>
              <strong className="wiki-kpi-val">Rank F - SSS</strong>
              <span className="mono wiki-kpi-sub">5 Ras · 5 Class · 7 Tier Rep</span>
            </div>
          </div>
        </div>
      </section>

      {/* Main Wiki Layout: Sticky Chapter Sidebar + Interactive Content */}
      <section className="band-base">
        <div className="wrap">
          <div className="wiki-search-bar">
            <Search size={17} color="var(--accent-terracotta)" aria-hidden="true" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari di Wiki: misalnya /guild, Primodial, Rank SSS, Dark Veil, Live Chat, Welcome, XP..."
              aria-label="Cari topik atau command di Wiki"
            />
            {searchQuery && (
              <button
                type="button"
                className="action-subtle mono"
                onClick={() => setSearchQuery('')}
                style={{ fontSize: '0.74rem' }}
              >
                <X size={14} aria-hidden="true" />
                <span>Reset</span>
              </button>
            )}
          </div>

          <div className="admin-layout" style={{ marginTop: '28px' }}>
            <aside className="admin-nav" aria-label="Daftar Bab Wiki">
              <div className="admin-nav-head">
                <span className="kicker">Daftar Isi Wiki</span>
                <span className="admin-nav-count mono">{WIKI_CHAPTERS.length} BAB</span>
              </div>

              <div className="admin-nav-list">
                {WIKI_CHAPTERS.map((chap, idx) => {
                  const Icon = ICON_MAP[chap.iconKey] || BookOpen;
                  const isActive = !isSearching && activeChapter === chap.id;
                  return (
                    <button
                      key={chap.id}
                      type="button"
                      aria-current={isActive ? 'page' : undefined}
                      className={`admin-nav-btn${isActive ? ' active' : ''}${idx === 0 ? ' is-lead' : ''}`}
                      onClick={() => {
                        setSearchQuery('');
                        setActiveChapter(chap.id);
                      }}
                    >
                      <span className="admin-nav-main">
                        <span className="admin-nav-icon" aria-hidden="true">
                          <Icon size={14} strokeWidth={1.9} />
                        </span>
                        <span className="admin-nav-label">{chap.title}</span>
                      </span>
                      <span className={`admin-nav-chip mono${isActive ? ' is-live' : ''}`}>
                        {chap.numeral}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="admin-nav-dispatch">
                <span className="kicker" style={{ marginBottom: '8px' }}>Status Ekosistem</span>
                <p style={{ fontSize: '0.8rem', color: 'var(--ink-secondary)', lineHeight: 1.55 }}>
                  Bot <strong>{botStatus.botTag}</strong> ({botStatus.online ? 'ONLINE' : 'STANDBY'}) ·{' '}
                  {botStatus.humanCount} Humans &amp; {botStatus.botCount} Bots tersinkron ke MongoDB.
                </p>
              </div>
            </aside>

            <div key={isSearching ? `search-${q}` : activeChapter} className="page-transition" style={{ minWidth: 0 }}>
              {isSearching ? (
                <div className="wiki-search-banner">
                  <span className="kicker">Hasil Pencarian Wiki</span>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginTop: '4px' }}>
                    <h2 style={{ fontSize: '1.75rem' }}>
                      {searchTotalMatches > 0
                        ? `${searchTotalMatches} Kecocokan untuk "${searchQuery}"`
                        : `Tidak ada hasil untuk "${searchQuery}"`}
                    </h2>
                    <span className="mono" style={{ fontSize: '0.74rem', color: 'var(--ink-muted)' }}>
                      Menyaring seluruh bab &amp; 25 slash commands
                    </span>
                  </div>
                </div>
              ) : (
                <div className="wiki-chapter-banner">
                  <span className="kicker">
                    Bab {activeChapterMeta.numeral} · {activeChapterMeta.kicker}
                  </span>
                  <h2 style={{ fontSize: '2.3rem', marginTop: '6px' }}>{activeChapterMeta.title}</h2>
                  <p style={{ color: 'var(--ink-secondary)', marginTop: '8px', maxWidth: '64ch', lineHeight: 1.65 }}>
                    {activeChapterMeta.summary}
                  </p>
                </div>
              )}

              {/* CHAPTER 1: SERVER DISCORD AMPHOREUS */}
              {showSection('server', filteredPillars.length + filteredGodTiers.length) && (
                <div className="wiki-section-block">
                  {isSearching && <h3 className="wiki-search-sec-title">01. Server Discord Amphoreus Universe</h3>}

                  {filteredPillars.length > 0 && (
                    <div className="stream-list">
                      {filteredPillars.map((pillar) => (
                        <div key={pillar.id} className="stream-row" style={{ padding: '18px 0' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                            <h3 style={{ fontSize: '1.35rem' }}>{pillar.title}</h3>
                            <span className="wiki-tag-pill mono">{pillar.tag}</span>
                          </div>
                          <p style={{ color: 'var(--ink-secondary)', marginTop: '8px', lineHeight: 1.65, maxWidth: '68ch' }}>
                            {pillar.description}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}

                  {filteredGodTiers.length > 0 && (
                    <div style={{ marginTop: '34px' }}>
                      <span className="kicker">Struktur Kepemimpinan Discord (Tertinggi ke Terendah)</span>
                      <h3 style={{ fontSize: '1.85rem', marginTop: '6px', marginBottom: '12px' }}>
                        Empat Tatanan Hirarki Dewan GOD
                      </h3>
                      <div className="stream-list">
                        {filteredGodTiers.map((tier) => (
                          <Reveal key={tier.id}>
                            <div className="stream-row" style={{ padding: '18px 0' }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '16px', flexWrap: 'wrap' }}>
                                <div style={{ flex: '1 1 300px', minWidth: 0 }}>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                                    <span className="mono" style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--ink-muted)' }}>
                                      ORDER {tier.numeral}
                                    </span>
                                    <TierBadge tier={tier.name} showRank />
                                    <span className="mono" style={{ fontSize: '0.74rem', color: 'var(--ink-secondary)' }}>
                                      {tier.designation}
                                    </span>
                                  </div>
                                  <p style={{ color: 'var(--ink-secondary)', marginTop: '8px', lineHeight: 1.65 }}>
                                    {tier.summary}
                                  </p>
                                </div>
                                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', maxWidth: '340px' }}>
                                  {tier.permissions.map((perm) => (
                                    <span key={perm} className="wiki-perm-tag mono">
                                      {perm}
                                    </span>
                                  ))}
                                </div>
                              </div>
                            </div>
                          </Reveal>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* CHAPTER 2: ADVENTURER GUILD (RACES, CLASSES, RANKS) */}
              {showSection('guild', filteredRaces.length + filteredClasses.length + filteredRanks.length) && (
                <div className="wiki-section-block">
                  {isSearching && <h3 className="wiki-search-sec-title">02. Adventurer Guild, Ras, Class &amp; Rank</h3>}

                  {!isSearching && (
                    <div className="wiki-callout">
                      <ShieldCheck size={17} color="var(--accent-laurel)" aria-hidden="true" style={{ flexShrink: 0 }} />
                      <div style={{ fontSize: '0.9rem', color: 'var(--ink-secondary)', lineHeight: 1.6 }}>
                        <strong style={{ color: 'var(--ink-primary)' }}>Aturan Guild Gate &amp; Pendaftaran Sekali:</strong>{' '}
                        Member baru wajib memilih <strong>Ras</strong> dan <strong>Class</strong> sekali saat pendaftaran awal
                        (melalui popup wajib setelah login Discord atau command <code>/guild register</code>). Akun yang belum
                        terdaftar hanya dapat membuka halaman <strong>Home</strong> di website dan tidak bisa menjalankan command bot lain.
                      </div>
                    </div>
                  )}

                  {filteredRaces.length > 0 && (
                    <div style={{ marginTop: '24px' }}>
                      <span className="kicker">5 Pilihan Ras (Pemilihan Awal)</span>
                      <h3 style={{ fontSize: '1.85rem', marginTop: '6px', marginBottom: '10px' }}>Ras Amphoreus</h3>
                      <div className="stream-list">
                        {filteredRaces.map((race) => {
                          const RaceIcon = ICON_MAP[race.iconKey] || Compass;
                          return (
                            <div key={race.id} className="stream-row" style={{ padding: '16px 0' }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '14px', flexWrap: 'wrap' }}>
                                <div style={{ display: 'flex', gap: '12px', flex: '1 1 260px', minWidth: 0 }}>
                                  <span className="wiki-round-icon" aria-hidden="true">
                                    <RaceIcon size={15} />
                                  </span>
                                  <div>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                                      <strong style={{ fontSize: '1.08rem' }}>{race.label}</strong>
                                      <span className="mono" style={{ fontSize: '0.7rem', color: 'var(--ink-muted)' }}>
                                        {race.origin}
                                      </span>
                                    </div>
                                    <p style={{ color: 'var(--ink-secondary)', fontSize: '0.9rem', marginTop: '4px', lineHeight: 1.55 }}>
                                      {race.summary}
                                    </p>
                                  </div>
                                </div>
                                <span className="wiki-bonus-pill mono">{race.trait}</span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {filteredClasses.length > 0 && (
                    <div style={{ marginTop: '34px' }}>
                      <span className="kicker">5 Specialization Class</span>
                      <h3 style={{ fontSize: '1.85rem', marginTop: '6px', marginBottom: '10px' }}>Class Petualang</h3>
                      <div className="stream-list">
                        {filteredClasses.map((cls) => (
                          <div key={cls.id} className="stream-row" style={{ padding: '15px 0' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                              <div>
                                <strong style={{ fontSize: '1.05rem' }}>{cls.label}</strong>
                                <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--ink-muted)', marginLeft: '10px' }}>
                                  {cls.focus}
                                </span>
                              </div>
                              <span className="wiki-bonus-pill is-cobalt mono">{cls.perk}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {filteredRanks.length > 0 && (
                    <div style={{ marginTop: '36px' }}>
                      <span className="kicker">Sistem Promosi Verifikasi GOD</span>
                      <h3 style={{ fontSize: '1.85rem', marginTop: '6px', marginBottom: '8px' }}>
                        Tangga Rank Human (F - SSS)
                      </h3>
                      <p style={{ color: 'var(--ink-secondary)', marginBottom: '16px', maxWidth: '64ch', lineHeight: 1.6 }}>
                        Semua citizen memulai dari <strong>Rank F (New Human)</strong>. Promosi tidak terjadi secara otomatis;
                        setelah memenuhi syarat aktivitas, ajukan lewat tombol website atau <code>/guild request-rank</code> agar
                        Dewan GOD memverifikasi melalui Admin Dashboard atau <code>/guild promote</code>.
                      </p>

                      <div className="ledger-table-wrap desktop-ledger-only">
                        <table className="ledger-table">
                          <thead>
                            <tr>
                              <th>Rank</th>
                              <th>Gelar Tier</th>
                              <th>Min Chat</th>
                              <th>Min Voice</th>
                              <th>Min Quest</th>
                              <th>Min EXP</th>
                            </tr>
                          </thead>
                          <tbody>
                            {filteredRanks.map((r) => (
                              <tr key={r.id}>
                                <td>
                                  <span className="tier-mark mono" style={{ '--tier-color': r.color }}>
                                    {r.label}
                                  </span>
                                </td>
                                <td style={{ fontWeight: 600 }}>{r.tierName}</td>
                                <td className="mono">{r.minMessages.toLocaleString()} msgs</td>
                                <td className="mono">{r.minVoiceMinutes.toLocaleString()} mnt</td>
                                <td className="mono">{r.minQuests} Quests</td>
                                <td className="mono" style={{ fontWeight: 600 }}>{r.minXp.toLocaleString()} XP</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      <div className="mobile-ledger-list">
                        {filteredRanks.map((r) => (
                          <div key={r.id} className="mobile-ledger-row" style={{ cursor: 'default' }}>
                            <div className="mobile-ledger-head" style={{ justifyContent: 'space-between' }}>
                              <span className="tier-mark mono" style={{ '--tier-color': r.color }}>
                                {r.label}
                              </span>
                              <strong style={{ fontSize: '0.9rem' }}>{r.tierName}</strong>
                            </div>
                            <div className="mono" style={{ fontSize: '0.72rem', color: 'var(--ink-secondary)' }}>
                              Chat {r.minMessages.toLocaleString()} · Voice {r.minVoiceMinutes.toLocaleString()}m ·{' '}
                              {r.minQuests} Quests · {r.minXp.toLocaleString()} XP
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* CHAPTER 3: REPUTATION SYSTEM */}
              {showSection('reputation', filteredReputations.length) && (
                <div className="wiki-section-block">
                  {isSearching && <h3 className="wiki-search-sec-title">03. Sistem Reputasi (Sanctum vs Dark Veil)</h3>}

                  {!isSearching && (
                    <div className="wiki-callout">
                      <EyeOff size={17} color="var(--accent-terracotta)" aria-hidden="true" style={{ flexShrink: 0 }} />
                      <div style={{ fontSize: '0.9rem', color: 'var(--ink-secondary)', lineHeight: 1.6 }}>
                        <strong style={{ color: 'var(--ink-primary)' }}>Visibilitas Eksklusif Jalur Reputasi:</strong>{' '}
                        Reputasi bergerak di rentang <strong>-1000 s.d. +1000</strong> (diperoleh dari Daily Chat, Voice, Quest,
                        Commendation, atau Judgement Dewan GOD). User bereputasi positif/netral (<code>&gt; -50</code>) hanya
                        bisa melihat fitur Sanctum (seperti Sanctum Stipend cooldown 24 jam &amp; Sanctum Quests) dan tidak bisa
                        melihat Dark Market; sebaliknya user berstatus negatif/Judged (<code>&lt;= -50</code>) hanya melihat fitur
                        gelap Obsidian beserta opsi Penebusan (<em>Atonement</em> 450 Coins -&gt; +120 Rep).
                      </div>
                    </div>
                  )}

                  <div className="stream-list" style={{ marginTop: '18px' }}>
                    {filteredReputations.map((tier) => {
                      const isDark = tier.alignment === 'dark';
                      const isLight = tier.alignment === 'light';
                      return (
                        <div key={tier.id} className="stream-row" style={{ padding: '17px 0' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                              <span
                                className="tier-mark mono"
                                style={{ '--tier-color': tier.accentDark || tier.accent }}
                              >
                                {isDark ? (
                                  <Lock size={11} aria-hidden="true" />
                                ) : isLight ? (
                                  <Unlock size={11} aria-hidden="true" />
                                ) : (
                                  <Scale size={11} aria-hidden="true" />
                                )}
                                <span>{tier.label}</span>
                              </span>
                              <span className="mono" style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--ink-primary)' }}>
                                {tier.min > 0 ? `+${tier.min}` : tier.min} s.d. {tier.max > 0 ? `+${tier.max}` : tier.max} Rep
                              </span>
                            </div>
                            <span className={`wiki-tag-pill mono ${isDark ? 'is-dark' : isLight ? 'is-laurel' : ''}`}>
                              {isDark ? 'JALUR DARK VEIL' : isLight ? 'JALUR SANCTUM' : 'NETRAL'}
                            </span>
                          </div>
                          <p style={{ color: 'var(--ink-secondary)', marginTop: '8px', lineHeight: 1.6 }}>
                            {tier.summary}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* CHAPTER 4: WEBSITE FUNCTIONS */}
              {showSection('website', filteredWebsiteModules.length) && (
                <div className="wiki-section-block">
                  {isSearching && <h3 className="wiki-search-sec-title">04. Fungsi &amp; Halaman Website</h3>}
                  <div className="stream-list">
                    {filteredWebsiteModules.map((mod) => {
                      const ModIcon = ICON_MAP[mod.iconKey] || Globe;
                      const isAdminMod = mod.pageId === 'admin';
                      return (
                        <div key={mod.id} className="stream-row" style={{ padding: '20px 0' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '16px', flexWrap: 'wrap' }}>
                            <div style={{ flex: '1 1 320px', minWidth: 0 }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                                <span className="wiki-round-icon" aria-hidden="true">
                                  <ModIcon size={15} />
                                </span>
                                <h3 style={{ fontSize: '1.35rem' }}>{mod.name}</h3>
                                <span className="wiki-tag-pill mono">{mod.access}</span>
                              </div>
                              <p style={{ color: 'var(--ink-secondary)', marginTop: '8px', lineHeight: 1.65 }}>
                                {mod.summary}
                              </p>
                              <ul className="wiki-bullet-list">
                                {mod.highlights.map((item) => (
                                  <li key={item}>{item}</li>
                                ))}
                              </ul>
                            </div>

                            {(!isAdminMod || canAccessAdmin) && (
                              <button
                                type="button"
                                className="action-outline"
                                style={{ flexShrink: 0, fontSize: '0.78rem', padding: '7px 14px' }}
                                onClick={() => handleOpenModule(mod)}
                              >
                                <span>{mod.actionKey ? 'Buka Panel' : 'Buka Halaman'}</span>
                                <ArrowUpRight size={14} aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* CHAPTER 5: BOT SYSTEMS */}
              {showSection('bot', filteredBotSystems.length) && (
                <div className="wiki-section-block">
                  {isSearching && <h3 className="wiki-search-sec-title">05. Fungsi &amp; Mekanisme Discord Bot</h3>}
                  <div className="stream-list">
                    {filteredBotSystems.map((sys) => (
                      <div key={sys.id} className="stream-row" style={{ padding: '20px 0' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                          <h3 style={{ fontSize: '1.35rem' }}>{sys.title}</h3>
                          <span className="wiki-tag-pill mono">{sys.badge}</span>
                        </div>
                        <ul className="wiki-bullet-list" style={{ marginTop: '10px' }}>
                          {sys.points.map((pt) => (
                            <li key={pt}>{pt}</li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* CHAPTER 6: BOT SLASH COMMANDS */}
              {showSection('commands', filteredCommands.length) && (
                <div className="wiki-section-block">
                  {isSearching && <h3 className="wiki-search-sec-title">06. Daftar Slash Commands Discord Bot</h3>}

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '18px' }}>
                    <div className="tab-row" role="tablist" aria-label="Filter role command bot">
                      {[
                        ['all', `Semua (${WIKI_BOT_COMMANDS.length})`],
                        ['citizen', 'Citizen'],
                        ['god', 'GOD Staff'],
                        ['high-god', 'High GOD'],
                      ].map(([id, label]) => (
                        <button
                          key={id}
                          type="button"
                          role="tab"
                          aria-selected={cmdRoleFilter === id}
                          className={`tab-btn ${cmdRoleFilter === id ? 'active' : ''}`}
                          onClick={() => setCmdRoleFilter(id)}
                        >
                          {label}
                        </button>
                      ))}
                    </div>

                    <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>
                      Menampilkan {filteredCommands.length} command
                    </span>
                  </div>

                  {filteredCommands.length === 0 ? (
                    <p style={{ color: 'var(--ink-muted)', padding: '20px 0' }}>
                      Tidak ada command yang cocok dengan filter ini.
                    </p>
                  ) : (
                    <div className="stream-list">
                      {filteredCommands.map((cmd) => {
                        const isCopied = copiedCmd === cmd.name;
                        return (
                          <div key={cmd.name} className="stream-row wiki-cmd-row">
                            <div className="wiki-cmd-head">
                              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                                <code className="wiki-cmd-code mono">{cmd.name}</code>
                                <span className={`wiki-role-badge mono ${resolveRoleToneClass(cmd.role)}`}>
                                  {resolveRoleLabel(cmd.role)}
                                </span>
                                <span className="mono" style={{ fontSize: '0.7rem', color: 'var(--ink-muted)' }}>
                                  {cmd.category}
                                </span>
                              </div>

                              <button
                                type="button"
                                className="wiki-copy-btn mono"
                                onClick={() => handleCopyCommand(cmd.name)}
                                title={`Salin perintah ${cmd.name}`}
                              >
                                {isCopied ? (
                                  <>
                                    <Check size={12} aria-hidden="true" />
                                    <span>Tersalin</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy size={12} aria-hidden="true" />
                                    <span>Salin</span>
                                  </>
                                )}
                              </button>
                            </div>

                            <div className="wiki-cmd-syntax mono">{cmd.syntax}</div>
                            <p style={{ color: 'var(--ink-secondary)', marginTop: '6px', lineHeight: 1.6, fontSize: '0.92rem' }}>
                              {cmd.summary}
                            </p>

                            {cmd.subcommands.length > 0 && (
                              <div className="wiki-subcmd-list">
                                {cmd.subcommands.map((sub) => (
                                  <div key={sub.cmd} className="wiki-subcmd-item">
                                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                                      <code className="mono" style={{ fontSize: '0.76rem', color: 'var(--ink-primary)', fontWeight: 600 }}>
                                        {sub.cmd}
                                      </code>
                                      <span className={`wiki-role-badge mono ${resolveRoleToneClass(sub.role)}`}>
                                        {resolveRoleLabel(sub.role)}
                                      </span>
                                    </div>
                                    <p style={{ fontSize: '0.84rem', color: 'var(--ink-secondary)', marginTop: '3px', lineHeight: 1.5 }}>
                                      {sub.desc}
                                    </p>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {isSearching && searchTotalMatches === 0 && (
                <div style={{ padding: '32px 0' }}>
                  <p style={{ color: 'var(--ink-secondary)' }}>
                    Coba kata kunci lain seperti <code>/guild</code>, <code>Primodial</code>, <code>Rank SSS</code>,{' '}
                    <code>Sanctified</code>, <code>Live Chat</code>, atau <code>Bot</code>.
                  </p>
                  <button
                    type="button"
                    className="action-outline"
                    style={{ marginTop: '14px' }}
                    onClick={() => {
                      setSearchQuery('');
                      setCmdRoleFilter('all');
                    }}
                  >
                    Tampilkan Semua Bab Wiki
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
