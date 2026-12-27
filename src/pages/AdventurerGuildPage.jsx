import { useEffect, useMemo, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Clock,
  Coins,
  Compass,
  EyeOff,
  Lock,
  Scale,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Swords,
  Unlock,
} from 'lucide-react';
import { useAmphoreus } from '../context/AmphoreusContext';
import {
  AVATAR_FRAMES,
  COIN_SHOP_ITEMS,
  MIN_COIN_TRANSFER,
  evaluateCivicCooldown,
  getActiveXpBoostStatus,
  getAvatarFrameClass,
} from '../utils/coinShopHelpers';
import {
  GUILD_RANK_LADDER,
  computeGuildRank,
  evaluateQuestState,
  evaluateRankPromotion,
  evaluateReputationAccess,
  evaluateStipendCooldown,
  getClassMeta,
  getRaceMeta,
} from '../utils/reputationHelpers';
import { AnimatedNumber } from '../components/MotionPrimitives';
import CustomSelect from '../components/CustomSelect';
import ReputationBadge from '../components/ReputationBadge';
import TierBadge from '../components/TierBadge';
import TitleChip from '../components/TitleChip';
import ToggleSwitch from '../components/ToggleSwitch';

const DARK_QUEST_FILTERS = [
  { id: 'all', label: 'Semua Quest' },
  { id: 'daily', label: 'Daily Quest' },
  { id: 'weekly', label: 'Weekly Quest' },
  { id: 'dark', label: 'Dark Contracts' },
];

const LIGHT_QUEST_FILTERS = [
  { id: 'all', label: 'Semua Quest' },
  { id: 'daily', label: 'Daily Quest' },
  { id: 'weekly', label: 'Weekly Quest' },
  { id: 'sanctum', label: 'Sanctum Special' },
];

export default function AdventurerGuildPage() {
  const {
    currentUser,
    setAuthModalOpen,
    leaderboard,
    adventurers,
    quests,
    titles,
    reputationLogs,
    getTitleById,
    getMemberAdventurer,
    requestRankPromotion,
    claimQuestReward,
    activateSanctumBlessing,
    myLastStipendAt,
    exchangeDarkRelic,
    performAtonement,
    purchaseCoinShopItem,
    equipAvatarFrame,
    purchaseTitleWithCoins,
    transferCoins,
    openProfilePage,
    myPrivacySettings,
    updatePrivacySettings,
    notify,
  } = useAmphoreus();

  const [questFilter, setQuestFilter] = useState('all');
  const [shopTab, setShopTab] = useState('all');
  const [giftTargetId, setGiftTargetId] = useState('');
  const [giftAmount, setGiftAmount] = useState(50);
  const [giftNote, setGiftNote] = useState('');
  const [sendingGift, setSendingGift] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const stipendCooldown = evaluateStipendCooldown(myLastStipendAt, nowMs);

  const myLeaderboard = useMemo(
    () =>
      currentUser
        ? leaderboard.find((m) => m.discordId === currentUser.discordId || m.username === currentUser.username)
        : null,
    [currentUser, leaderboard]
  );

  const xpBoostStatus = getActiveXpBoostStatus(myLeaderboard?.xpBoostExpiresAt, nowMs);
  const civicCooldown = evaluateCivicCooldown(myLeaderboard?.lastCivicOfferingAt, nowMs);
  const hasActiveShopTimer =
    stipendCooldown.onCooldown || xpBoostStatus.active || civicCooldown.onCooldown;

  useEffect(() => {
    if (!hasActiveShopTimer) return undefined;
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, [hasActiveShopTimer]);

  const myAdventurer = useMemo(
    () => (currentUser ? getMemberAdventurer(currentUser.discordId, currentUser.username) : null),
    [currentUser, getMemberAdventurer]
  );

  const myRep = myLeaderboard?.reputation ?? currentUser?.reputation ?? 0;
  const myCoins = myLeaderboard?.coins ?? currentUser?.coins ?? 0;
  const myXp = myLeaderboard?.xp ?? 0;
  const myTitle = getTitleById(myLeaderboard?.equippedTitleId || currentUser?.equippedTitleId);
  const myRank = computeGuildRank(myAdventurer);
  const rankPromotion = evaluateRankPromotion(myAdventurer, myLeaderboard);
  const repAccess = evaluateReputationAccess(myRep);
  const isBadRep = Number(myRep) <= -50;
  const visibleQuestFilters = isBadRep ? DARK_QUEST_FILTERS : LIGHT_QUEST_FILTERS;

  const activeQuestFilter =
    (isBadRep && questFilter === 'sanctum') || (!isBadRep && questFilter === 'dark')
      ? 'all'
      : questFilter;

  const allowedQuests = quests.filter((q) => (isBadRep ? q.cycle !== 'sanctum' : q.cycle !== 'dark'));
  const filteredQuests =
    activeQuestFilter === 'all'
      ? allowedQuests
      : allowedQuests.filter((q) => q.cycle === activeQuestFilter);

  const enrichedAdventurers = useMemo(
    () =>
      adventurers.map((adv) => {
        const lb = leaderboard.find((m) => m.discordId === adv.discordId) || {};
        const xp = lb.xp || 0;
        const coins = lb.coins ?? 250;
        const rep = lb.reputation ?? 0;
        return {
          ...adv,
          tier: lb.tier || 'Mortal',
          xp,
          coins,
          reputation: rep,
          equippedFrameId: lb.equippedFrameId || '',
          guildRank: computeGuildRank(adv),
          titleObj: getTitleById(lb.equippedTitleId),
        };
      }),
    [adventurers, leaderboard, getTitleById]
  );

  const darkTitleTarget = useMemo(
    () => titles.find((t) => t.id === 'ttl-exiled-cipher') || titles.find((t) => t.rarity === 'Abyssal'),
    [titles]
  );

  return (
    <div className="page-transition">
      {/* Masthead */}
      <section className="masthead-band">
        <div className="wrap masthead-split">
          <div>
            <span className="kicker">Human Citizen Registry &amp; Reputation Ledger</span>
            <h1 className="page-title">Adventurer Guild</h1>
          </div>
          <div>
            <p style={{ color: 'var(--ink-secondary)', lineHeight: 1.65 }}>
              Gerbang registrasi resmi member baru manusia untuk menyimpan progres ke MongoDB, mengambil
              <strong> Daily &amp; Weekly Quest</strong>, mengumpulkan <strong>EXP &amp; Coins</strong>, serta
              membuka keistimewaan reputasi.
            </p>
            {currentUser && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', marginTop: '14px' }}>
                {myTitle && <TitleChip title={myTitle} />}
                <ReputationBadge reputation={myRep} />
                <span className="guild-coin-pill mono">
                  <Coins size={13} />
                  <span><AnimatedNumber value={myCoins} /> Coins</span>
                </span>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Band 1: Guild Registration (New Member / Human) OR Live Guild Card */}
      <section className="band-warm">
        <div className="wrap">
          {!currentUser ? (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '20px' }}>
              <div>
                <span className="kicker">New Citizen Onboarding</span>
                <h2 className="section-title" style={{ marginTop: '6px' }}>Daftar ke Adventurer Guild</h2>
                <p style={{ color: 'var(--ink-secondary)', marginTop: '8px', maxWidth: '58ch' }}>
                  Hubungkan akun Discord Anda untuk memverifikasi status manusia, mendaftarkan data Adventurer ke
                  MongoDB, dan mengklaim bonus awal <strong>+250 Coins &amp; +25 Reputasi</strong>.
                </p>
              </div>
              <button type="button" className="action-primary" onClick={() => setAuthModalOpen(true)}>
                <Compass size={16} />
                <span>Login Discord &amp; Daftar</span>
              </button>
            </div>
          ) : currentUser.isBot ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: '14px', padding: '16px 0' }}>
              <ShieldAlert size={22} color="var(--accent-terracotta)" />
              <div>
                <strong>Akses Ditolak — Akun Bot Terdeteksi</strong>
                <p style={{ color: 'var(--ink-secondary)', fontSize: '0.9rem' }}>
                  Sistem Adventurer Guild hanya diperuntukkan bagi member manusia (Human Citizens).
                </p>
              </div>
            </div>
          ) : !myAdventurer || !myAdventurer.guildRace || !myAdventurer.guildClass ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: '14px', padding: '16px 0' }}>
              <Lock size={20} color="var(--accent-terracotta)" />
              <div>
                <strong>Menunggu Pendaftaran Ras &amp; Class</strong>
                <p style={{ color: 'var(--ink-secondary)', fontSize: '0.9rem', marginTop: '4px' }}>
                  Pemilihan Ras &amp; Class wajib diselesaikan pada popup pendaftaran setelah login Discord.
                </p>
              </div>
            </div>
          ) : (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: '18px', marginBottom: '22px' }}>
                <div>
                  <span className="kicker">Registered Human Adventurer</span>
                  <h2 className="section-title" style={{ marginTop: '6px' }}>
                    {currentUser.displayName} — Rank {myRank}
                  </h2>
                  <p style={{ color: 'var(--ink-secondary)', marginTop: '4px' }}>
                    Ras <strong>{myAdventurer.guildRace}</strong> · Class <strong>{myAdventurer.guildClass}</strong> |{' '}
                    {getRaceMeta(myAdventurer.guildRace).trait} · {getClassMeta(myAdventurer.guildClass).perk}
                  </p>
                </div>
                <button type="button" className="action-outline" onClick={() => openProfilePage(currentUser.discordId)}>
                  <span>Kelola Title &amp; Profile</span>
                </button>
              </div>

              <div className="stats-kpi-grid">
                <div className="stats-kpi-cell">
                  <span className="field-label">Guild Rank</span>
                  <div className="stats-kpi-value" style={{ color: 'var(--accent-terracotta)' }}>Rank {myRank}</div>
                  <div className="mono" style={{ fontSize: '0.74rem', color: 'var(--ink-muted)', marginTop: '6px' }}>
                    {rankPromotion.currentMeta.tierName} ({myAdventurer.questsCompleted || 0} Quests)
                  </div>
                </div>
                <div className="stats-kpi-cell">
                  <span className="field-label">Amphoreus Coins</span>
                  <div className="stats-kpi-value" style={{ color: 'var(--accent-bronze)' }}>
                    <AnimatedNumber value={myCoins} />
                  </div>
                  <div className="mono" style={{ fontSize: '0.74rem', color: 'var(--ink-muted)', marginTop: '6px' }}>
                    Saldo Treasury Aktif
                  </div>
                </div>
                <div className="stats-kpi-cell">
                  <span className="field-label">Reputasi &amp; Jalur</span>
                  <div className="stats-kpi-value" style={{ color: repAccess.meta.isDark ? 'var(--accent-terracotta)' : 'var(--accent-laurel)' }}>
                    {repAccess.reputation >= 0 ? `+${repAccess.reputation}` : repAccess.reputation}
                  </div>
                  <div style={{ marginTop: '6px' }}>
                    <ReputationBadge reputation={repAccess.reputation} showScore={false} />
                  </div>
                </div>
                <div className="stats-kpi-cell">
                  <span className="field-label">Total EXP</span>
                  <div className="stats-kpi-value" style={{ color: 'var(--accent-cobalt)' }}>
                    <AnimatedNumber value={myXp} />
                  </div>
                  <div className="mono" style={{ fontSize: '0.74rem', color: 'var(--ink-muted)', marginTop: '6px' }}>
                    Level {myLeaderboard?.level || 1} ({currentUser.tier})
                  </div>
                </div>
              </div>

              {/* Rank Promotion F -> SSS & GOD Activity Verification Tracker */}
              <div style={{ marginTop: '28px', paddingTop: '24px', borderTop: '1px solid var(--rule-hairline)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: '14px', marginBottom: '14px' }}>
                  <div>
                    <span className="kicker">Activity Verified Progression (F — SSS)</span>
                    <h3 style={{ fontSize: '1.55rem', marginTop: '4px' }}>
                      {rankPromotion.isMaxRank
                        ? 'Rank SSS (Celestial Apex Tercapai)'
                        : `Evaluasi Promosi: Rank ${rankPromotion.currentRank} -> Rank ${rankPromotion.nextRank} (${rankPromotion.nextMeta.tierName})`}
                    </h3>
                    {myAdventurer.rankVerifiedBy && (
                      <div className="mono" style={{ fontSize: '0.72rem', color: 'var(--ink-muted)', marginTop: '3px' }}>
                        Terakhir diverifikasi oleh: {myAdventurer.rankVerifiedBy}
                      </div>
                    )}
                  </div>

                  {!rankPromotion.isMaxRank && (
                    rankPromotion.hasPendingRequest ? (
                      <span className="stats-sync-pill mono" style={{ color: 'var(--accent-bronze)' }}>
                        Menunggu Verifikasi Dewan GOD (-&gt; Rank {myAdventurer.rankRequest?.targetRank})
                      </span>
                    ) : (
                      <button
                        type="button"
                        className={rankPromotion.allMet ? 'action-primary' : 'action-outline'}
                        onClick={requestRankPromotion}
                      >
                        <Award size={15} />
                        <span>
                          {rankPromotion.allMet
                            ? `Ajukan Verifikasi Promosi -> Rank ${rankPromotion.nextRank}`
                            : `Minta Peninjauan GOD (${rankPromotion.overallPct}% Activity)`}
                        </span>
                      </button>
                    )
                  )}
                </div>

                {/* F to SSS Rank Ladder Strip */}
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '16px' }}>
                  {GUILD_RANK_LADDER.map((tier) => {
                    const isCurrent = tier.id === rankPromotion.currentRank;
                    const tierIdx = GUILD_RANK_LADDER.findIndex((r) => r.id === tier.id);
                    const curIdx = GUILD_RANK_LADDER.findIndex((r) => r.id === rankPromotion.currentRank);
                    const cleared = tierIdx < curIdx;
                    return (
                      <span
                        key={tier.id}
                        className="tier-mark mono"
                        title={`${tier.label} (${tier.tierName})`}
                        style={{
                          '--tier-color': isCurrent ? 'var(--accent-terracotta)' : cleared ? 'var(--accent-laurel)' : 'var(--ink-muted)',
                          opacity: isCurrent || cleared ? 1 : 0.45,
                          fontWeight: isCurrent ? 700 : 500,
                        }}
                      >
                        {tier.label}
                      </span>
                    );
                  })}
                </div>

                {myAdventurer.rankRequest?.status === 'rejected' && myAdventurer.rankRequest?.reviewNote && (
                  <p className="mono" style={{ fontSize: '0.78rem', color: 'var(--accent-terracotta)', marginBottom: '14px' }}>
                    Catatan Dewan GOD ({myAdventurer.rankRequest.reviewedBy}): {myAdventurer.rankRequest.reviewNote}
                  </p>
                )}

                {!rankPromotion.isMaxRank && (
                  <div className="guild-class-list">
                    {rankPromotion.checks.map((chk) => (
                      <div key={chk.key} className="guild-class-option" style={{ cursor: 'default' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', alignItems: 'center' }}>
                          <span className="field-label">{chk.label}</span>
                          <span className="mono" style={{ fontSize: '0.7rem', fontWeight: 700, color: chk.met ? 'var(--accent-laurel)' : 'var(--accent-bronze)' }}>
                            {chk.met ? 'TERPENUHI' : `${chk.pct}%`}
                          </span>
                        </div>
                        <div className="mono" style={{ fontSize: '0.94rem', fontWeight: 700, marginTop: '6px' }}>
                          {chk.current.toLocaleString()} / {chk.required.toLocaleString()}
                        </div>
                        <div className="stats-bar-track" style={{ marginTop: '8px' }}>
                          <div
                            className="stats-bar-fill"
                            style={{
                              width: `${chk.pct}%`,
                              background: chk.met ? 'var(--accent-laurel)' : 'var(--accent-cobalt)',
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Band 2: Reputation Alignment & Exclusive Path Features (Strictly Mutual Exclusive) */}
      <section className="band-base">
        <div className="wrap">
          <div className="section-bar">
            <div>
              <span className="kicker">
                {isBadRep ? 'Judgement & Obsidian Authority' : 'Honor & Sanctum Standing'}
              </span>
              <h2 className="section-title" style={{ marginTop: '6px' }}>
                {isBadRep ? 'Obsidian Dark Veil' : 'Sanctum Privileges'}
              </h2>
            </div>
            <div className="mono" style={{ fontSize: '0.76rem', color: 'var(--ink-muted)' }}>
              {isBadRep
                ? 'Akses khusus bagi warga bereputasi negatif / status Judgement'
                : 'Didapat dari Daily Chat, Daily Voice, Quests, serta penghargaan Dewan GOD'}
            </div>
          </div>

          {/* Unified Reputation Spectrum Gauge (Bad Left | 0 Center | Good Right) */}
          <div className="rep-spectrum-panel">
            <div className="rep-spectrum-head">
              <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--accent-terracotta)', fontWeight: 600 }}>
                REPUTASI BURUK (-1000)
              </span>
              <span className="mono" style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--ink-primary)' }}>
                Posisi Anda: {repAccess.meta.label} ({repAccess.reputation > 0 ? `+${repAccess.reputation}` : repAccess.reputation})
              </span>
              <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--accent-bronze)', fontWeight: 600 }}>
                REPUTASI BAIK (+1000)
              </span>
            </div>

            <div className="rep-spectrum-bar is-unified" aria-label="Spektrum Reputasi dari -1000 sampai +1000">
              <span className="rep-spectrum-zero-tick" aria-hidden="true" />
              <div
                className="rep-spectrum-marker"
                style={{
                  left: `clamp(8px, ${repAccess.meta.spectrumPct}%, calc(100% - 8px))`,
                }}
                title={`Reputasi Anda: ${repAccess.reputation > 0 ? `+${repAccess.reputation}` : repAccess.reputation}`}
              />
            </div>

            <div className="rep-spectrum-scale mono">
              <span>-1000 · Buruk</span>
              <span className="rep-spectrum-zero-label">0 · Netral</span>
              <span>+1000 · Baik</span>
            </div>

            <p style={{ fontSize: '0.88rem', color: 'var(--ink-secondary)', marginTop: '12px' }}>
              {repAccess.meta.summary}
            </p>
          </div>

          {/* Strictly Exclusive Feature Panel: Only Bad Rep sees Dark Features; Only Good/Neutral Rep sees Sanctum */}
          <div style={{ marginTop: '28px' }}>
            {isBadRep ? (
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '14px' }}>
                  <EyeOff size={18} color="#a78bfa" />
                  <h3 style={{ fontSize: '1.65rem' }}>Hak Akses Gelap &amp; Penebusan</h3>
                </div>

                <div className="stream-list">
                  <div className="stream-row" style={{ padding: '16px 0' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <Unlock size={14} color="#a78bfa" />
                          <strong>Obsidian Black Market</strong>
                        </div>
                        <p style={{ fontSize: '0.84rem', color: 'var(--ink-secondary)', marginTop: '4px' }}>
                          Pasar rahasia khusus akun bereputasi negatif. Tukar 900 Coins untuk Dark Title{' '}
                          {darkTitleTarget ? (
                            <strong>{darkTitleTarget.name}</strong>
                          ) : (
                            'Abyssal (buat Title rarity Abyssal di Title Atelier Admin)'
                          )}
                          .
                        </p>
                      </div>
                      <button
                        type="button"
                        className="action-primary"
                        disabled={!darkTitleTarget}
                        onClick={() => darkTitleTarget && exchangeDarkRelic(darkTitleTarget.id, 900)}
                      >
                        Buka Relic Gelap (900 Coins)
                      </button>
                    </div>
                  </div>

                  <div className="stream-row" style={{ padding: '16px 0' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                      <div style={{ flex: '1 1 220px', minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          {repAccess.canAccessDarkContracts ? <Unlock size={14} color="#a78bfa" /> : <Lock size={14} color="var(--ink-muted)" />}
                          <strong>Shadow &amp; Abyssal Contracts (&lt;= -200 Judged)</strong>
                        </div>
                        <p style={{ fontSize: '0.84rem', color: 'var(--ink-secondary)', marginTop: '4px' }}>
                          Kontrak bayangan eksklusif berimbalan Coins tinggi pada Guild Quest Board di bawah.
                        </p>
                      </div>
                      <span className="mono" style={{ fontSize: '0.74rem', fontWeight: 700, color: repAccess.canAccessDarkContracts ? '#a78bfa' : 'var(--ink-muted)' }}>
                        {repAccess.canAccessDarkContracts ? 'DARK OPEN' : 'BUTUH <= -200 REP'}
                      </span>
                    </div>
                  </div>

                  <div className="stream-row" style={{ padding: '16px 0' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <Scale size={14} color="var(--accent-cobalt)" />
                          <strong>Path of Atonement (Penebusan Dosa)</strong>
                        </div>
                        <p style={{ fontSize: '0.84rem', color: 'var(--ink-secondary)', marginTop: '4px' }}>
                          Persembahkan 450 Coins dari Adventurer Guild untuk membersihkan catatan Judgement (+120 Rep).
                        </p>
                      </div>
                      <button
                        type="button"
                        className="action-outline"
                        onClick={performAtonement}
                      >
                        Jalankan Penebusan (+120 Rep)
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '14px' }}>
                  <ShieldCheck size={18} color="var(--accent-laurel)" />
                  <h3 style={{ fontSize: '1.65rem' }}>Penghargaan &amp; Akses Istimewa Reputasi Baik</h3>
                </div>

                <div className="stream-list">
                  <div className="stream-row" style={{ padding: '16px 0' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          {repAccess.canAccessDailyStipend ? <Unlock size={14} color="var(--accent-laurel)" /> : <Lock size={14} color="var(--ink-muted)" />}
                          <strong>Sanctum Coin Stipend (+50 Rep)</strong>
                        </div>
                        <p style={{ fontSize: '0.84rem', color: 'var(--ink-secondary)', marginTop: '4px' }}>
                          Klaim bantuan harian +150 hingga +360 Coins &amp; bonus XP dari Perbendaharaan Sanctum (cooldown 24 jam).
                        </p>
                        {repAccess.canAccessDailyStipend && stipendCooldown.onCooldown && (
                          <div className="mono" style={{ fontSize: '0.72rem', color: 'var(--accent-bronze)', marginTop: '6px' }}>
                            Cooldown 24 jam aktif — siap lagi dalam {stipendCooldown.humanLabel} (pukul {stipendCooldown.unlockTimeLabel})
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        className={
                          !repAccess.canAccessDailyStipend || stipendCooldown.onCooldown
                            ? 'action-outline'
                            : 'action-primary'
                        }
                        style={{
                          opacity: !repAccess.canAccessDailyStipend ? 0.45 : stipendCooldown.onCooldown ? 0.72 : 1,
                          cursor: !repAccess.canAccessDailyStipend || stipendCooldown.onCooldown ? 'not-allowed' : 'pointer',
                        }}
                        disabled={!repAccess.canAccessDailyStipend || stipendCooldown.onCooldown}
                        onClick={activateSanctumBlessing}
                      >
                        {!repAccess.canAccessDailyStipend ? (
                          <span>Butuh +50 Rep</span>
                        ) : stipendCooldown.onCooldown ? (
                          <>
                            <Clock size={14} aria-hidden="true" />
                            <span className="mono">Cooldown {stipendCooldown.clockText}</span>
                          </>
                        ) : (
                          <span>Klaim Stipend Harian</span>
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="stream-row" style={{ padding: '16px 0' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                      <div style={{ flex: '1 1 220px', minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          {repAccess.canAccessSanctumQuests ? <Unlock size={14} color="var(--accent-laurel)" /> : <Lock size={14} color="var(--ink-muted)" />}
                          <strong>Celestial Exclusive Quests (+200 Rep)</strong>
                        </div>
                        <p style={{ fontSize: '0.84rem', color: 'var(--ink-secondary)', marginTop: '4px' }}>
                          Membuka quest dekrit suci dengan reward +1,600 XP &amp; +1,200 Coins di Guild Quest Board.
                        </p>
                      </div>
                      <span className="mono" style={{ fontSize: '0.74rem', fontWeight: 700, color: repAccess.canAccessSanctumQuests ? 'var(--accent-laurel)' : 'var(--ink-muted)' }}>
                        {repAccess.canAccessSanctumQuests ? 'TERBUKA' : 'BUTUH +200 REP'}
                      </span>
                    </div>
                  </div>

                  <div className="stream-row" style={{ padding: '16px 0' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                      <div style={{ flex: '1 1 220px', minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          {repAccess.canAccessCelestialHalo ? <Sparkles size={14} color="var(--accent-bronze)" /> : <Lock size={14} color="var(--ink-muted)" />}
                          <strong>Sanctified Halo Frame (+500 Rep)</strong>
                        </div>
                        <p style={{ fontSize: '0.84rem', color: 'var(--ink-secondary)', marginTop: '4px' }}>
                          Bingkai cahaya emas pada avatar di Profile &amp; Leaderboard serta prioritas penuh di Event Council.
                        </p>
                      </div>
                      <span className="mono" style={{ fontSize: '0.74rem', fontWeight: 700, color: repAccess.canAccessCelestialHalo ? 'var(--accent-bronze)' : 'var(--ink-muted)' }}>
                        {repAccess.canAccessCelestialHalo ? 'AKTIF' : 'BUTUH +500 REP'}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Band 2B: Amphoreus Coin Treasury & Exchange (Utility for Coins) */}
      <section className="band-warm">
        <div className="wrap">
          <div className="section-bar">
            <div>
              <span className="kicker">Amphoreus Treasury &amp; Coin Utility</span>
              <h2 className="section-title" style={{ marginTop: '6px' }}>Gunakan &amp; Tukar Coins</h2>
              <p style={{ color: 'var(--ink-secondary)', fontSize: '0.9rem', marginTop: '6px', maxWidth: '62ch' }}>
                Belanjakan Coins dari Quest dan Daily Bonus untuk membeli Scroll EXP, Blessing +25% XP Discord, Avatar Frame, Title eksklusif, atau kirim ke sesama warga.
              </p>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '10px' }}>
              <div className="mono" style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', fontSize: '0.84rem', fontWeight: 700 }}>
                <span style={{ color: 'var(--accent-bronze)' }}>
                  SALDO ANDA: {(myCoins || 0).toLocaleString()} Coins
                </span>
                {xpBoostStatus.active && (
                  <span style={{ color: 'var(--accent-laurel)' }}>
                    · +25% XP BOOST AKTIF ({xpBoostStatus.label})
                  </span>
                )}
              </div>
              <div className="stats-pill-group">
                {[
                  ['all', 'Semua'],
                  ['xp', 'XP & Blessing'],
                  ['frames', 'Avatar Frame'],
                  ['titles', 'Title Market'],
                  ['transfer', 'Kirim Coins'],
                ].map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    className={`stats-pill-btn ${shopTab === id ? 'active' : ''}`}
                    onClick={() => setShopTab(id)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* 1. XP Scrolls, Wisdom Blessing 24h & Civic Offering */}
          {(shopTab === 'all' || shopTab === 'xp') && (
            <div className="stream-list" style={{ marginBottom: '26px' }}>
              {COIN_SHOP_ITEMS.map((item) => {
                const isCivic = item.kind === 'reputation';
                const blockedCooldown = isCivic && civicCooldown.onCooldown;
                const cantAfford = (myCoins || 0) < item.cost;
                return (
                  <div key={item.id} className="stream-row" style={{ padding: '16px 0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
                    <div style={{ flex: '1 1 240px', minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                        <span className="tier-mark mono" style={{ '--tier-color': item.accent }}>
                          {item.badge}
                        </span>
                        <strong style={{ fontSize: '1.08rem' }}>{item.name}</strong>
                        {item.kind === 'xp_boost' && xpBoostStatus.active && (
                          <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--accent-laurel)', fontWeight: 700 }}>
                            AKTIF · sisa {xpBoostStatus.label} (klik untuk perpanjang +24j)
                          </span>
                        )}
                        {blockedCooldown && (
                          <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--accent-bronze)', fontWeight: 600 }}>
                            Cooldown · {civicCooldown.label}
                          </span>
                        )}
                      </div>
                      <p style={{ fontSize: '0.84rem', color: 'var(--ink-secondary)', marginTop: '4px' }}>
                        {item.subtitle}
                      </p>
                    </div>
                    <button
                      type="button"
                      className={cantAfford || blockedCooldown ? 'action-outline' : 'action-primary'}
                      disabled={cantAfford || blockedCooldown}
                      style={{ opacity: cantAfford || blockedCooldown ? 0.5 : 1 }}
                      onClick={() => purchaseCoinShopItem(item.id)}
                    >
                      <Coins size={14} />
                      <span>
                        {blockedCooldown
                          ? `Tunggu ${civicCooldown.label}`
                          : `Tukar ${item.cost.toLocaleString()} Coins`}
                      </span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {/* 2. Avatar Frame Cosmetics */}
          {(shopTab === 'all' || shopTab === 'frames') && (
            <div style={{ marginBottom: '26px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: '10px', marginBottom: '10px' }}>
                <span className="kicker">Kosmetik Profil &amp; Leaderboard</span>
                {myLeaderboard?.equippedFrameId && (
                  <button
                    type="button"
                    className="action-subtle mono"
                    style={{ fontSize: '0.74rem' }}
                    onClick={() => equipAvatarFrame('')}
                  >
                    Lepas Bingkai Saat Ini
                  </button>
                )}
              </div>
              <div className="stream-list">
                {AVATAR_FRAMES.map((frame) => {
                  const ownedFrames = Array.isArray(myLeaderboard?.unlockedFrames) ? myLeaderboard.unlockedFrames : [];
                  const isOwned = ownedFrames.includes(frame.id);
                  const isEquipped = myLeaderboard?.equippedFrameId === frame.id;
                  const cantAfford = !isOwned && (myCoins || 0) < frame.cost;
                  return (
                    <div key={frame.id} className="stream-row" style={{ padding: '16px 0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flex: '1 1 240px', minWidth: 0 }}>
                        {currentUser?.avatar && (
                          <img
                            src={currentUser.avatar}
                            alt={frame.name}
                            className={`avatar-circle ${frame.cssClass}`}
                            style={{ width: '44px', height: '44px', flexShrink: 0 }}
                          />
                        )}
                        <div style={{ minWidth: 0 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                            <strong style={{ fontSize: '1.05rem' }}>{frame.name}</strong>
                            {isEquipped && (
                              <span className="mono" style={{ fontSize: '0.7rem', color: 'var(--accent-laurel)', fontWeight: 700 }}>
                                TERPASANG
                              </span>
                            )}
                          </div>
                          <p style={{ fontSize: '0.84rem', color: 'var(--ink-secondary)', marginTop: '3px' }}>
                            {frame.subtitle}
                          </p>
                        </div>
                      </div>
                      {isOwned ? (
                        <button
                          type="button"
                          className={isEquipped ? 'action-outline' : 'action-primary'}
                          onClick={() => equipAvatarFrame(isEquipped ? '' : frame.id)}
                        >
                          <span>{isEquipped ? 'Lepas Bingkai' : 'Pasang Bingkai'}</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          className={cantAfford ? 'action-outline' : 'action-primary'}
                          disabled={cantAfford}
                          style={{ opacity: cantAfford ? 0.5 : 1 }}
                          onClick={() => purchaseCoinShopItem(frame.id)}
                        >
                          <Coins size={14} />
                          <span>Beli {frame.cost.toLocaleString()} Coins</span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 3. Title Market (Purchasable Titles with coinPrice > 0) */}
          {(shopTab === 'all' || shopTab === 'titles') && (() => {
            const pricedTitles = titles.filter((t) => Number(t.coinPrice) > 0);
            if (pricedTitles.length === 0 && shopTab === 'all') return null;
            return (
              <div style={{ marginBottom: '26px' }}>
                <span className="kicker">Title Marketplace</span>
                {pricedTitles.length === 0 ? (
                  <p style={{ color: 'var(--ink-muted)', padding: '14px 0', fontSize: '0.88rem' }}>
                    Belum ada Title berbayar Coins. Dewan GOD dapat membuat Title dengan harga Coins melalui Admin Dashboard &rarr; Title Atelier.
                  </p>
                ) : (
                  <div className="stream-list" style={{ marginTop: '8px' }}>
                    {pricedTitles.map((t) => {
                      const price = Math.max(0, Number(t.coinPrice) || 0);
                      const isOwned = (myLeaderboard?.unlockedTitles || []).includes(t.id);
                      const isEquipped = myLeaderboard?.equippedTitleId === t.id;
                      const cantAfford = !isOwned && (myCoins || 0) < price;
                      const repBlocked = typeof t.minReputation === 'number' && (myRep || 0) < t.minReputation;
                      return (
                        <div key={t.id} className="stream-row" style={{ padding: '16px 0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
                          <div style={{ flex: '1 1 240px', minWidth: 0 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                              <TitleChip title={t} />
                              <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>
                                {t.rarity}
                                {typeof t.minReputation === 'number' && t.minReputation > 0 ? ` · Min +${t.minReputation} Rep` : ''}
                              </span>
                            </div>
                            <p style={{ fontSize: '0.84rem', color: 'var(--ink-secondary)', marginTop: '5px' }}>
                              {t.description}
                            </p>
                          </div>
                          {isOwned ? (
                            <span className="mono" style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--accent-laurel)' }}>
                              {isEquipped ? 'TERPASANG' : 'SUDAH DIMILIKI'}
                            </span>
                          ) : (
                            <button
                              type="button"
                              className={cantAfford || repBlocked ? 'action-outline' : 'action-primary'}
                              disabled={cantAfford || repBlocked}
                              style={{ opacity: cantAfford || repBlocked ? 0.5 : 1 }}
                              onClick={() => purchaseTitleWithCoins(t.id)}
                            >
                              <Coins size={14} />
                              <span>{repBlocked ? `Butuh +${t.minReputation} Rep` : `Beli ${price.toLocaleString()} Coins`}</span>
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })()}

          {/* 4. Kirim / Transfer Coins ke Warga Lain */}
          {(shopTab === 'all' || shopTab === 'transfer') && (() => {
            const recipientOptions = leaderboard
              .filter((m) => m.discordId && m.discordId !== currentUser?.discordId)
              .map((m) => ({
                value: m.discordId,
                label: `${m.displayName} (@${m.username})`,
                hint: `LV ${m.level} · ${(m.coins ?? 250).toLocaleString()} Coins`,
              }));
            const activeRecipientId = recipientOptions.some((o) => o.value === giftTargetId)
              ? giftTargetId
              : recipientOptions[0]?.value || '';
            return (
              <div style={{ paddingTop: '12px', borderTop: shopTab === 'all' ? '1px solid var(--rule-hairline)' : undefined }}>
                <span className="kicker">Transfer Coins Antar Warga</span>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (sendingGift || !activeRecipientId) return;
                    setSendingGift(true);
                    try {
                      const ok = await transferCoins(activeRecipientId, giftAmount, giftNote);
                      if (ok) {
                        setGiftNote('');
                      }
                    } finally {
                      setSendingGift(false);
                    }
                  }}
                >
                  <div className="inline-form-grid">
                    <div className="field-stack">
                      <label className="field-label" htmlFor="coin-gift-target">Warga Penerima</label>
                      <CustomSelect
                        id="coin-gift-target"
                        value={activeRecipientId}
                        onChange={setGiftTargetId}
                        placeholder="Pilih penerima..."
                        options={recipientOptions}
                      />
                    </div>
                    <div className="field-stack">
                      <label className="field-label" htmlFor="coin-gift-amt">Jumlah Coins (Min {MIN_COIN_TRANSFER})</label>
                      <input
                        id="coin-gift-amt"
                        type="number"
                        min={MIN_COIN_TRANSFER}
                        max={Math.max(MIN_COIN_TRANSFER, myCoins || 0)}
                        required
                        className="field-line mono"
                        value={giftAmount}
                        onChange={(e) => setGiftAmount(e.target.value)}
                      />
                    </div>
                    <div className="field-stack">
                      <label className="field-label" htmlFor="coin-gift-note">Pesan / Catatan (Opsional)</label>
                      <input
                        id="coin-gift-note"
                        className="field-line"
                        placeholder="Hadiah bantuan quest..."
                        value={giftNote}
                        onChange={(e) => setGiftNote(e.target.value)}
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    className="action-primary"
                    disabled={sendingGift || !activeRecipientId || (myCoins || 0) < MIN_COIN_TRANSFER}
                  >
                    <Coins size={14} />
                    <span>{sendingGift ? 'Mengirim...' : 'Kirim Coins'}</span>
                  </button>
                </form>
              </div>
            );
          })()}
        </div>
      </section>

      {/* Band 3: Interactive Quest Board */}
      <section className="band-deep">
        <div className="wrap">
          <div className="section-bar">
            <div>
              <span className="kicker">
                {isBadRep ? 'Guild Missions & Shadow Contracts' : 'Guild Missions & Sanctum Orders'}
              </span>
              <h2 className="section-title" style={{ marginTop: '6px' }}>Guild Quest Board</h2>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
              {myAdventurer && (
                <ToggleSwitch
                  compact
                  checked={Boolean(myPrivacySettings?.autoClaimQuest)}
                  onChange={(val) => {
                    updatePrivacySettings({ autoClaimQuest: val });
                    notify(
                      val
                        ? 'Auto-Claim Quest aktif — quest selesai otomatis terclaim & masuk syarat naik Rank.'
                        : 'Manual Claim aktif — bot memberi tahu Anda saat quest selesai tanpa auto-claim.',
                      val ? 'success' : 'info'
                    );
                  }}
                  label="Auto-Claim"
                  hint={
                    myPrivacySettings?.autoClaimQuest
                      ? 'Langsung klaim & hitung ke Rank'
                      : 'Manual · Bot kirim notifikasi saat selesai'
                  }
                />
              )}
              <div className="stats-pill-group">
                {visibleQuestFilters.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    className={`stats-pill-btn ${activeQuestFilter === f.id ? 'active' : ''}`}
                    onClick={() => setQuestFilter(f.id)}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="stream-list">
            {filteredQuests.length === 0 ? (
              <p style={{ color: 'var(--ink-muted)', padding: '24px 0' }}>
                Belum ada quest tersedia. GOD dapat menambahkan quest baru melalui tab Guild &amp; Reputasi di Admin Dashboard.
              </p>
            ) : (
              filteredQuests.map((q) => {
              const qState = evaluateQuestState(q, myLeaderboard, myAdventurer, myRep);
              const isDark = q.cycle === 'dark';
              const isSanctum = q.cycle === 'sanctum';
              return (
                <div key={q.id} className="stream-row" style={{ padding: '20px 0' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '20px', flexWrap: 'wrap' }}>
                    <div style={{ flex: '1 1 240px', minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                        <span
                          className="tier-mark mono"
                          style={{
                            '--tier-color': isDark
                              ? '#a78bfa'
                              : isSanctum
                                ? 'var(--accent-bronze)'
                                : q.cycle === 'weekly'
                                  ? 'var(--accent-cobalt)'
                                  : 'var(--accent-laurel)',
                          }}
                        >
                          {q.category || q.cycle.toUpperCase()}
                        </span>
                        <strong style={{ fontSize: '1.15rem' }}>{q.title}</strong>
                      </div>
                      <p style={{ fontSize: '0.88rem', color: 'var(--ink-secondary)', marginTop: '6px', maxWidth: '62ch' }}>
                        {q.description}
                      </p>

                      {/* Progress Bar */}
                      <div style={{ marginTop: '12px', maxWidth: '420px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.74rem', marginBottom: '5px' }} className="mono">
                          <span>Progress: {qState.currentValue} / {qState.target}</span>
                          <span>{qState.pct}%</span>
                        </div>
                        <div className="stats-bar-track">
                          <div
                            className="stats-bar-fill"
                            style={{
                              width: `${qState.pct}%`,
                              background: isDark ? '#a78bfa' : isSanctum ? 'var(--accent-bronze)' : 'var(--accent-laurel)',
                            }}
                          />
                        </div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '10px' }}>
                      <div className="mono" style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', fontSize: '0.78rem', fontWeight: 600 }}>
                        <span style={{ color: 'var(--accent-cobalt)' }}>+{q.rewardXp} XP</span>
                        <span style={{ color: 'var(--accent-bronze)' }}>+{q.rewardCoins} Coins</span>
                        <span style={{ color: q.rewardRep >= 0 ? 'var(--accent-laurel)' : '#a78bfa' }}>
                          {q.rewardRep >= 0 ? `+${q.rewardRep}` : q.rewardRep} Rep
                        </span>
                      </div>

                      {qState.alreadyClaimed ? (
                        <span className="mono" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.78rem', color: 'var(--accent-laurel)', fontWeight: 700 }}>
                          <CheckCircle2 size={14} /> DIKLAIM
                        </span>
                      ) : qState.lockedReason ? (
                        <span className="mono" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.74rem', color: 'var(--accent-terracotta)' }}>
                          <Lock size={13} /> {qState.lockedReason}
                        </span>
                      ) : (
                        <button
                          type="button"
                          className="action-primary"
                          disabled={!qState.canClaim}
                          style={{ opacity: qState.canClaim ? 1 : 0.45, padding: '9px 16px' }}
                          onClick={() => claimQuestReward(q.id)}
                        >
                          <Swords size={14} />
                          <span>{qState.requirementMet ? 'Klaim Reward' : 'Dalam Progres'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
            )}
          </div>
        </div>
      </section>

      {/* Band 4: Adventurer Directory & GOD Judgement Audit Log */}
      <section className="band-base">
        <div className="wrap stats-split-grid">
          <div>
            <span className="kicker">Verified Human Roster</span>
            <h2 className="section-title" style={{ marginTop: '6px', marginBottom: '18px' }}>
              Guild Directory ({enrichedAdventurers.length})
            </h2>
            <div className="stream-list">
              {enrichedAdventurers.length === 0 ? (
                <p style={{ color: 'var(--ink-muted)', padding: '16px 0', fontSize: '0.88rem' }}>
                  Belum ada member manusia terdaftar di Adventurer Guild.
                </p>
              ) : (
                enrichedAdventurers.map((adv) => (
                  <div
                    key={adv.id}
                    className="stream-row interactive"
                    onClick={() => openProfilePage(adv.discordId || adv.id, 'overview')}
                    style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', padding: '14px 4px' }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
                      <img src={adv.avatar} alt={adv.displayName} className={`avatar-circle ${getAvatarFrameClass(adv)}`} />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                          <strong>{adv.displayName}</strong>
                          <TierBadge tier={adv.tier} />
                          {adv.titleObj && <TitleChip title={adv.titleObj} compact />}
                        </div>
                        <div className="mono" style={{ fontSize: '0.74rem', color: 'var(--ink-muted)', marginTop: '3px' }}>
                          Rank {adv.guildRank} | {adv.guildRace || 'Human'} · {adv.guildClass} | {adv.questsCompleted || 0} Quests
                        </div>
                      </div>
                    </div>
                    <div style={{ textAlign: 'right', flexShrink: 0 }}>
                      <ReputationBadge reputation={adv.reputation} />
                      <div className="mono" style={{ fontSize: '0.74rem', color: 'var(--accent-bronze)', marginTop: '4px', fontWeight: 600 }}>
                        {adv.coins.toLocaleString()} Coins
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div>
            <span className="kicker">Council Decrees &amp; Sanctions</span>
            <h2 className="section-title" style={{ marginTop: '6px', marginBottom: '18px' }}>
              Reputation &amp; Judgement Log
            </h2>
            <div className="stream-list">
              {reputationLogs.length === 0 ? (
                <p style={{ color: 'var(--ink-muted)', padding: '16px 0', fontSize: '0.88rem' }}>
                  Belum ada riwayat reputasi maupun judgement dari Dewan GOD.
                </p>
              ) : (
                reputationLogs.slice(0, 8).map((log) => {
                  const isJudge = log.mode === 'judge' || log.delta < 0;
                  return (
                    <div key={log.id} className="stream-row" style={{ padding: '14px 0' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                          {isJudge ? <ShieldAlert size={14} color="var(--accent-terracotta)" /> : <Award size={14} color="var(--accent-laurel)" />}
                          <strong>{log.targetName}</strong>
                          <span className="mono" style={{ fontSize: '0.72rem', color: isJudge ? 'var(--accent-terracotta)' : 'var(--accent-laurel)', fontWeight: 700 }}>
                            {log.delta >= 0 ? `+${log.delta}` : log.delta} Rep
                          </span>
                        </div>
                        <span className="mono" style={{ fontSize: '0.7rem', color: 'var(--ink-muted)' }}>
                          oleh {log.actorName} ({log.actorTier})
                        </span>
                      </div>
                      <p style={{ fontSize: '0.84rem', color: 'var(--ink-secondary)', marginTop: '5px' }}>
                        {log.reason}
                      </p>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
