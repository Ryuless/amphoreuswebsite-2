import { useMemo, useState } from 'react';
import { Award, Calendar, Check, Coins, Compass, Copy, Edit3, Gamepad2, MessageSquare, Mic, Scale, Shield, ShieldAlert, Sparkles } from 'lucide-react';
import { useAmphoreus } from '../context/AmphoreusContext';
import { isGodTier } from '../data/seedData';
import { pickHighestTier } from '../utils/discordAuth';
import { computeGuildRank, evaluateReputationAccess } from '../utils/reputationHelpers';
import { AnimatedNumber, FilmstripTrack, RadialProgress, Reveal } from '../components/MotionPrimitives';
import ReputationBadge from '../components/ReputationBadge';
import TierBadge, { GodBadge } from '../components/TierBadge';
import TitleChip from '../components/TitleChip';

export default function ProfilePage() {
  const {
    currentUser,
    canAccessAdmin,
    profileTargetId,
    setProfileTargetId,
    leaderboard,
    getMemberStanding,
    getTitleById,
    getMemberAdventurer,
    titles,
    reputationLogs,
    equipMemberTitle,
    gamesConnections,
    events,
    gallery,
    staff,
    updateMemberProfile,
    setAuthModalOpen,
    navigate,
    notify,
  } = useAmphoreus();

  const targetId = profileTargetId || currentUser?.discordId || leaderboard[0]?.discordId;
  const standing = getMemberStanding(targetId, currentUser?.username);

  const member = useMemo(() => {
    if (standing.record) return standing.record;
    if (currentUser && (!profileTargetId || profileTargetId === currentUser.discordId)) {
      return {
        discordId: currentUser.discordId,
        username: currentUser.username,
        displayName: currentUser.displayName,
        avatar: currentUser.avatar,
        tier: currentUser.tier || 'Mortal',
        hasGodRole: Boolean(currentUser.hasGodRole),
        chatXp: 0,
        voiceXp: 0,
        xp: 0,
        level: 1,
        messages: 0,
        voiceMinutes: 0,
        streakDays: 1,
        favoriteGame: 'Honkai: Star Rail',
        bio: 'Citizen of the Amphoreus Universe Discord realm.',
        updatedAt: new Date().toISOString(),
      };
    }
    return leaderboard[0] || null;
  }, [standing.record, currentUser, profileTargetId, leaderboard]);

  const isOwnProfile = Boolean(currentUser && member && currentUser.discordId === member.discordId);
  const staffRecord = useMemo(
    () => staff.find((s) => s.discordId === member?.discordId),
    [staff, member]
  );
  const effectiveTier = pickHighestTier(
    staffRecord?.tier,
    member?.tier,
    isOwnProfile ? currentUser?.tier : null
  );
  const hasGodBadge = Boolean(
    member?.hasGodRole || staffRecord?.hasGodRole || (isOwnProfile && currentUser?.hasGodRole) || isGodTier(effectiveTier)
  );

  const [editing, setEditing] = useState(false);
  const [editForm, setEditForm] = useState({ favoriteGame: '', bio: '' });
  const [copied, setCopied] = useState(false);

  const toggleEditing = () => {
    if (!editing && member) {
      setEditForm({
        favoriteGame: member.favoriteGame || '',
        bio: member.bio || '',
      });
    }
    setEditing((v) => !v);
  };

  const linkedGames = useMemo(
    () => (member ? gamesConnections.filter((g) => g.discordId === member.discordId) : []),
    [gamesConnections, member]
  );

  const joinedEvents = useMemo(
    () => (member ? events.filter((e) => (e.attendees || []).includes(member.username)) : []),
    [events, member]
  );

  const uploadedPlates = useMemo(
    () =>
      member
        ? gallery.filter(
            (g) => g.artistHandle?.replace('@', '').toLowerCase() === member.username?.toLowerCase()
          )
        : [],
    [gallery, member]
  );

  if (!member) {
    return (
      <div className="page-transition">
        <section className="band-base">
          <div className="wrap" style={{ padding: '48px 0' }}>
            <h1 className="page-title">Profile</h1>
            <p style={{ color: 'var(--ink-secondary)', marginTop: '14px' }}>
              Connect your Discord account to inspect your stats and rankings.
            </p>
            <button type="button" className="action-primary" style={{ marginTop: '20px' }} onClick={() => setAuthModalOpen(true)}>
              Login Discord
            </button>
          </div>
        </section>
      </div>
    );
  }

  const totalXp = Math.max(1, member.xp || 0);
  const chatPct = Math.round(((member.chatXp || 0) / totalXp) * 100);
  const voicePct = Math.max(0, 100 - chatPct);
  const voiceHours = Math.floor((member.voiceMinutes || 0) / 60);
  const voiceMins = (member.voiceMinutes || 0) % 60;

  const memberRep = member.reputation ?? 0;
  const repAccess = evaluateReputationAccess(memberRep);
  const viewerLb = currentUser
    ? leaderboard.find((m) => m.discordId === currentUser.discordId || m.username === currentUser.username)
    : null;
  const viewerRep = currentUser ? (viewerLb?.reputation ?? currentUser.reputation ?? 0) : 0;
  const viewerIsDark = viewerRep <= -50;
  const equippedTitle = getTitleById(member.equippedTitleId);
  const unlockedTitleObjects = (member.unlockedTitles || [])
    .map((tid) => getTitleById(tid))
    .filter(Boolean);
  const advRecord = getMemberAdventurer(member.discordId, member.username);
  const memberGuildRank = advRecord ? computeGuildRank(advRecord) : null;
  const memberRepLogs = reputationLogs.filter(
    (l) => l.targetId === member.discordId || l.targetUsername === member.username
  );

  const milestones = [
    {
      label: 'GOD Council Order',
      earned: isGodTier(member.tier),
      detail: isGodTier(member.tier) ? `Holding ${member.tier} stewardship` : 'Citizen standing',
      icon: Shield,
    },
    {
      label: 'Agora Orator',
      earned: (member.messages || 0) >= 3000,
      detail: `${(member.messages || 0).toLocaleString()} chat messages recorded`,
      icon: MessageSquare,
    },
    {
      label: 'Voice Chronicler',
      earned: (member.voiceMinutes || 0) >= 1800,
      detail: `${voiceHours}h ${voiceMins}m spent in Discord voice lounges`,
      icon: Mic,
    },
    {
      label: 'Squad Architect',
      earned: linkedGames.length > 0,
      detail: `${linkedGames.length} game accounts linked`,
      icon: Gamepad2,
    },
    {
      label: 'Event Vanguard',
      earned: joinedEvents.length > 0,
      detail: `${joinedEvents.length} community events RSVP'd`,
      icon: Calendar,
    },
    {
      label: 'Painted Vault Creator',
      earned: uploadedPlates.length > 0,
      detail: `${uploadedPlates.length} gallery submissions`,
      icon: Sparkles,
    },
  ];

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    await updateMemberProfile(member.discordId, editForm);
    setEditing(false);
  };

  const copyHandle = async () => {
    try {
      await navigator.clipboard.writeText(`@${member.username}`);
      setCopied(true);
      notify(`Copied @${member.username}`, 'success');
      setTimeout(() => setCopied(false), 1800);
    } catch {
      notify('Copy failed.', 'error');
    }
  };

  return (
    <div className="page-transition">
      {/* Profile Hero Masthead */}
      <section className="masthead-band">
        <div className="wrap">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '28px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '22px', flexWrap: 'wrap' }}>
              <img
                src={member.avatar}
                alt={member.displayName}
                className={`avatar-circle ${repAccess.canAccessCelestialHalo ? 'avatar-sanctified' : repAccess.canAccessShadowVeil ? 'avatar-dark-veil' : ''}`}
                style={{ width: '92px', height: '92px', borderWidth: '2px' }}
              />
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                  <GodBadge hasGodRole={hasGodBadge} tier={effectiveTier} />
                  <TierBadge tier={effectiveTier} showRank />
                  {equippedTitle && <TitleChip title={equippedTitle} />}
                  <ReputationBadge reputation={memberRep} />
                  {staffRecord && (
                    <span className="mono" style={{ fontSize: '0.74rem', color: 'var(--ink-muted)' }}>
                      {staffRecord.title}
                    </span>
                  )}
                </div>
                <h1 className="page-title" style={{ marginTop: '6px' }}>{member.displayName}</h1>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginTop: '6px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={copyHandle}
                    className="mono"
                    style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.82rem', color: 'var(--accent-cobalt)', fontWeight: 600 }}
                  >
                    <span>@{member.username}</span>
                    {copied ? <Check size={13} /> : <Copy size={13} />}
                  </button>
                  <span className="mono" style={{ fontSize: '0.78rem', color: 'var(--ink-muted)' }}>
                    Primary Game: {member.favoriteGame || 'Amphoreus'}
                  </span>
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '18px', flexWrap: 'wrap' }}>
              <RadialProgress
                progress={(member.xp % 1200) / 1200}
                size={96}
                label={`LV ${member.level}`}
              />
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', alignItems: 'flex-start' }}>
                {isOwnProfile && (
                  <button type="button" className="action-outline" onClick={toggleEditing}>
                    <Edit3 size={14} />
                    <span>{editing ? 'Cancel Edit' : 'Edit Profile'}</span>
                  </button>
                )}
                {isOwnProfile && canAccessAdmin && (
                  <button type="button" className="action-primary" onClick={() => navigate('admin')}>
                    <Shield size={15} />
                    <span>Admin Dashboard</span>
                  </button>
                )}
                {!isOwnProfile && currentUser && (
                  <button type="button" className="action-outline" onClick={() => setProfileTargetId(currentUser.discordId)}>
                    <span>View My Own Profile</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {member.bio && (
            <p style={{ marginTop: '20px', maxWidth: '68ch', color: 'var(--ink-secondary)', fontSize: '1.02rem', lineHeight: 1.65 }}>
              {member.bio}
            </p>
          )}
        </div>
      </section>

      {/* Inline Profile Editor */}
      <div className={`accordion-body ${editing ? 'open' : ''}`}>
        <div className="accordion-inner">
          <section className="band-deep" style={{ padding: '32px 0' }}>
            <div className="wrap">
              <form onSubmit={handleSaveProfile}>
                <h2 style={{ fontSize: '1.8rem' }}>Edit Citizen Profile</h2>
                <div className="inline-form-grid">
                  <div className="field-stack">
                    <label className="field-label" htmlFor="prof-game">Primary Game</label>
                    <input
                      id="prof-game"
                      className="field-line"
                      value={editForm.favoriteGame}
                      onChange={(e) => setEditForm({ ...editForm, favoriteGame: e.target.value })}
                    />
                  </div>
                  <div className="field-stack">
                    <label className="field-label" htmlFor="prof-bio">Bio / Motto</label>
                    <input
                      id="prof-bio"
                      className="field-line"
                      value={editForm.bio}
                      onChange={(e) => setEditForm({ ...editForm, bio: e.target.value })}
                    />
                  </div>
                </div>
                <button type="submit" className="action-primary">Save Profile</button>
              </form>
            </div>
          </section>
        </div>
      </div>

      {/* 3-Mode Leaderboard Positions & Chat/Voice Split */}
      <section className="band-base">
        <div className="wrap">
          <div className="section-bar">
            <div>
              <span className="kicker">Discord Telemetry</span>
              <h2 className="section-title" style={{ marginTop: '6px' }}>Rankings & Activity</h2>
            </div>
            <button type="button" className="action-outline" onClick={() => navigate('leaderboard')}>
              Open Full Leaderboard
            </button>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
              gap: '32px',
              padding: '24px 0',
              borderTop: '1px solid var(--rule-hairline)',
              borderBottom: '1px solid var(--rule-hairline)',
            }}
          >
            <div>
              <span className="field-label">Combined Leaderboard</span>
              <div style={{ fontFamily: 'var(--font-display)', fontSize: '2.9rem', lineHeight: 1.05, color: 'var(--accent-terracotta)', marginTop: '6px' }}>
                {standing.combinedRank ? `#${standing.combinedRank}` : 'Unranked'}
              </div>
              <div className="mono" style={{ fontSize: '0.8rem', color: 'var(--ink-secondary)', marginTop: '4px' }}>
                <AnimatedNumber value={member.xp} /> Total XP
              </div>
            </div>

            <div>
              <span className="field-label">Chat Leaderboard</span>
              <div style={{ fontFamily: 'var(--font-display)', fontSize: '2.9rem', lineHeight: 1.05, color: 'var(--accent-cobalt)', marginTop: '6px' }}>
                {standing.chatRank ? `#${standing.chatRank}` : 'Unranked'}
              </div>
              <div className="mono" style={{ fontSize: '0.8rem', color: 'var(--ink-secondary)', marginTop: '4px' }}>
                <AnimatedNumber value={member.messages} /> Messages ({(member.chatXp || 0).toLocaleString()} XP)
              </div>
            </div>

            <div>
              <span className="field-label">Voice Leaderboard</span>
              <div style={{ fontFamily: 'var(--font-display)', fontSize: '2.9rem', lineHeight: 1.05, color: 'var(--accent-laurel)', marginTop: '6px' }}>
                {standing.voiceRank ? `#${standing.voiceRank}` : 'Unranked'}
              </div>
              <div className="mono" style={{ fontSize: '0.8rem', color: 'var(--ink-secondary)', marginTop: '4px' }}>
                {voiceHours}h {voiceMins}m Voice ({(member.voiceXp || 0).toLocaleString()} XP)
              </div>
            </div>

            <div>
              <span className="field-label">Daily Streak</span>
              <div style={{ fontFamily: 'var(--font-display)', fontSize: '2.9rem', lineHeight: 1.05, color: 'var(--accent-bronze)', marginTop: '6px' }}>
                <AnimatedNumber value={member.streakDays || 1} suffix="d" />
              </div>
              <div className="mono" style={{ fontSize: '0.8rem', color: 'var(--ink-secondary)', marginTop: '4px' }}>
                Active Participation
              </div>
            </div>
          </div>

          {/* Chat vs Voice Ratio Bar */}
          <div style={{ marginTop: '28px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px', fontSize: '0.82rem' }} className="mono">
              <span style={{ color: 'var(--accent-cobalt)', fontWeight: 600 }}>CHAT {chatPct}% ({(member.chatXp || 0).toLocaleString()} XP)</span>
              <span style={{ color: 'var(--accent-laurel)', fontWeight: 600 }}>VOICE {voicePct}% ({(member.voiceXp || 0).toLocaleString()} XP)</span>
            </div>
            <div style={{ display: 'flex', height: '8px', borderRadius: '999px', overflow: 'hidden', background: 'var(--surface-deep)' }}>
              <div style={{ width: `${chatPct}%`, background: 'var(--accent-cobalt)', transition: 'width 0.6s ease' }} />
              <div style={{ width: `${voicePct}%`, background: 'var(--accent-laurel)', transition: 'width 0.6s ease' }} />
            </div>
          </div>
        </div>
      </section>

      {/* Titles, Adventurer Guild & Reputation Section */}
      <section className="band-deep">
        <div className="wrap stats-split-grid">
          {/* Left: Title Arsenal */}
          <div>
            <Reveal>
              <span className="kicker">GOD Bestowed &amp; Unlocked Titles</span>
              <h2 className="section-title" style={{ marginTop: '6px', marginBottom: '10px' }}>
                Title Arsenal ({unlockedTitleObjects.length})
              </h2>
              <p style={{ color: 'var(--ink-secondary)', fontSize: '0.92rem', marginBottom: '18px' }}>
                Title dapat dibuat dan dianugerahkan oleh Dewan GOD atau dibuka melalui pencapaian Adventurer Guild.
                Total {titles.length} Title terdaftar di seluruh realm.
              </p>

              {unlockedTitleObjects.length === 0 ? (
                <p style={{ color: 'var(--ink-muted)', padding: '14px 0', borderTop: '1px solid var(--rule-hairline)' }}>
                  Belum ada Title yang dimiliki. Daftarkan diri ke Adventurer Guild untuk membuka Title perdana!
                </p>
              ) : (
                <div className="stream-list">
                  {unlockedTitleObjects.map((t) => {
                    const isEquipped = member.equippedTitleId === t.id;
                    return (
                      <div key={t.id} className="stream-row" style={{ padding: '14px 0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                            <TitleChip title={t} />
                            <span className="mono" style={{ fontSize: '0.7rem', color: 'var(--ink-muted)' }}>
                              {t.rarity} | oleh {t.createdBy}
                            </span>
                          </div>
                          <p style={{ fontSize: '0.84rem', color: 'var(--ink-secondary)', marginTop: '5px' }}>
                            {t.description}
                          </p>
                        </div>

                        {isOwnProfile && (
                          <button
                            type="button"
                            className={isEquipped ? 'action-primary' : 'action-outline'}
                            style={{ padding: '6px 12px', fontSize: '0.76rem' }}
                            onClick={() => equipMemberTitle(member.discordId, isEquipped ? '' : t.id)}
                          >
                            {isEquipped ? 'Lepas Title' : 'Pasang Title'}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </Reveal>
          </div>

          {/* Right: Guild Standing & Reputation Ledger */}
          <div>
            <Reveal delay={90}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: '12px', marginBottom: '16px' }}>
                <div>
                  <span className="kicker">Guild &amp; Karma Record</span>
                  <h2 className="section-title" style={{ marginTop: '6px' }}>Reputation &amp; Guild</h2>
                </div>
                <button type="button" className="action-outline" onClick={() => navigate('guild')}>
                  <Compass size={14} />
                  <span>Adventurer Guild</span>
                </button>
              </div>

              <div className="stream-list">
                <div className="stream-row" style={{ display: 'flex', justifyContent: 'space-between', padding: '12px 0' }}>
                  <span style={{ color: 'var(--ink-muted)' }}>Guild Registry</span>
                  <span className="mono" style={{ fontWeight: 600 }}>
                    {advRecord ? `Rank ${memberGuildRank} (${advRecord.guildRace || 'Human'} · ${advRecord.guildClass})` : 'Belum Terdaftar'}
                  </span>
                </div>
                <div className="stream-row" style={{ display: 'flex', justifyContent: 'space-between', padding: '12px 0' }}>
                  <span style={{ color: 'var(--ink-muted)' }}>Amphoreus Coins</span>
                  <span className="mono" style={{ fontWeight: 700, color: 'var(--accent-bronze)', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                    <Coins size={13} />
                    <AnimatedNumber value={member.coins ?? 250} /> Coins
                  </span>
                </div>
                <div className="stream-row" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 0' }}>
                  <span style={{ color: 'var(--ink-muted)' }}>Reputation Standing</span>
                  <ReputationBadge reputation={memberRep} />
                </div>
                <div className="stream-row" style={{ display: 'flex', justifyContent: 'space-between', padding: '12px 0' }}>
                  <span style={{ color: 'var(--ink-muted)' }}>Akses Jalur Reputasi</span>
                  <span className="mono" style={{ fontSize: '0.76rem', fontWeight: 600, color: repAccess.meta.isDark ? '#a78bfa' : 'var(--accent-laurel)' }}>
                    {repAccess.meta.isDark
                      ? viewerIsDark
                        ? 'Obsidian Dark Veil & Black Market Terbuka'
                        : 'Dalam Status Judgement Dewan'
                      : viewerIsDark
                        ? 'Terhalang (Reputasi Anda di Jalur Gelap)'
                        : repAccess.canAccessSanctumQuests
                          ? 'Sanctum Privileges & Celestial Quests Aktif'
                          : repAccess.canAccessDailyStipend
                            ? 'Trusted Daily Stipend Aktif'
                            : 'Citizen Standar'}
                  </span>
                </div>
              </div>

              {memberRepLogs.length > 0 && (
                <div style={{ marginTop: '22px' }}>
                  <div className="field-label" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', marginBottom: '8px' }}>
                    <Scale size={12} /> Riwayat Reputasi &amp; Judgement
                  </div>
                  <div className="stream-list">
                    {memberRepLogs.slice(0, 4).map((l) => (
                      <div key={l.id} className="stream-row" style={{ padding: '10px 0' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem' }}>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontWeight: 600 }}>
                            {l.delta < 0 ? <ShieldAlert size={12} color="var(--accent-terracotta)" /> : <Award size={12} color="var(--accent-laurel)" />}
                            {l.reason}
                          </span>
                          <span className="mono" style={{ fontWeight: 700, color: l.delta < 0 ? 'var(--accent-terracotta)' : 'var(--accent-laurel)' }}>
                            {l.delta >= 0 ? `+${l.delta}` : l.delta}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </Reveal>
          </div>
        </div>
      </section>

      {/* Milestones & Linked Games / Events Split */}
      <section className="band-warm">
        <div className="wrap sticky-split">
          <div>
            <Reveal>
              <span className="kicker">Milestones</span>
              <h2 className="section-title" style={{ marginTop: '8px', marginBottom: '18px' }}>Realm Honors</h2>
              <div className="stream-list">
                {milestones.map((m) => {
                  const Icon = m.icon;
                  return (
                    <div key={m.label} className="stream-row" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', opacity: m.earned ? 1 : 0.48 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                        <Icon size={17} color={m.earned ? 'var(--accent-bronze)' : 'var(--ink-muted)'} />
                        <div>
                          <div style={{ fontWeight: 600 }}>{m.label}</div>
                          <div style={{ fontSize: '0.82rem', color: 'var(--ink-muted)' }}>{m.detail}</div>
                        </div>
                      </div>
                      <span className="mono" style={{ fontSize: '0.7rem', fontWeight: 600, color: m.earned ? 'var(--accent-laurel)' : 'var(--ink-muted)' }}>
                        {m.earned ? 'EARNED' : 'LOCKED'}
                      </span>
                    </div>
                  );
                })}
              </div>
            </Reveal>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '42px' }}>
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '14px' }}>
                <h3 style={{ fontSize: '1.9rem' }}>Linked Games ({linkedGames.length})</h3>
                <button type="button" className="action-subtle" onClick={() => navigate('games-connection')}>
                  Manage UIDs
                </button>
              </div>
              {linkedGames.length === 0 ? (
                <p style={{ color: 'var(--ink-muted)' }}>No linked games recorded yet.</p>
              ) : (
                <div className="stream-list">
                  {linkedGames.map((g) => (
                    <div key={g.id} className="stream-row" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', padding: '14px 0' }}>
                      <div>
                        <div style={{ fontWeight: 600 }}>{g.game}</div>
                        <div style={{ fontSize: '0.8rem', color: 'var(--ink-muted)' }}>{g.serverRegion} | {g.roleOrMain || 'Player'}</div>
                      </div>
                      <span className="mono" style={{ color: 'var(--accent-cobalt)', fontWeight: 600 }}>{g.uid}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <h3 style={{ fontSize: '1.9rem', marginBottom: '14px' }}>Joined Events ({joinedEvents.length})</h3>
              {joinedEvents.length === 0 ? (
                <p style={{ color: 'var(--ink-muted)' }}>Not currently RSVP'd to upcoming events.</p>
              ) : (
                <div className="stream-list">
                  {joinedEvents.map((e) => (
                    <div key={e.id} className="stream-row interactive" onClick={() => navigate('event')} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 0' }}>
                      <div>
                        <div style={{ fontWeight: 600 }}>{e.title}</div>
                        <div className="mono" style={{ fontSize: '0.74rem', color: 'var(--ink-muted)' }}>{e.game} | {e.channelName}</div>
                      </div>
                      <Award size={16} color="var(--accent-terracotta)" />
                    </div>
                  ))}
                </div>
              )}
            </div>

            {uploadedPlates.length > 0 && (
              <div>
                <h3 style={{ fontSize: '1.9rem', marginBottom: '14px' }}>Galery Works ({uploadedPlates.length})</h3>
                <FilmstripTrack>
                  {uploadedPlates.map((plate) => (
                    <div key={plate.id} className="filmstrip-plate" style={{ flex: '0 0 240px' }} onClick={() => navigate('galery')}>
                      <div className="plate-frame" style={{ aspectRatio: '4 / 3' }}>
                        <img src={plate.imageUrl} alt={plate.title} draggable={false} />
                      </div>
                      <div style={{ fontWeight: 600, marginTop: '8px' }}>{plate.title}</div>
                    </div>
                  ))}
                </FilmstripTrack>
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
