import { useEffect, useMemo, useRef, useState } from 'react';
import { Award, Ban, Calendar, Check, Clock, Coins, Compass, Copy, Edit3, Gamepad2, Lock, MessageCircle, MessageSquare, Mic, Scale, Search, Send, Shield, ShieldAlert, Sparkles, Star, UserCheck, UserMinus, UserPlus, Users, X } from 'lucide-react';
import { useAmphoreus } from '../context/AmphoreusContext';
import { isGodTier } from '../data/seedData';
import { pickHighestTier } from '../utils/discordAuth';
import { canViewTargetProfile, getAcceptedFriendIds, getMutualFriendIds, getSharedGamesList, searchCitizens } from '../utils/friendHelpers';
import {
  AVATAR_FRAMES,
  COSMETIC_GROUPS,
  LEADERBOARD_BANNERS,
  MIN_COIN_TRANSFER,
  NAME_EFFECTS,
  PROFILE_BANNERS,
  getActiveXpBoostStatus,
  getNameEffectClass,
  getProfileBannerClass,
  handleInteractiveBannerPointerMove,
} from '../utils/coinShopHelpers';
import BannerEffectLayer from '../components/BannerEffectLayer';
import CosmeticAvatar from '../components/CosmeticAvatar';
import { computeGuildRank, evaluateReputationAccess } from '../utils/reputationHelpers';
import { AnimatedNumber, FilmstripTrack, RadialProgress, Reveal } from '../components/MotionPrimitives';
import PaginationBar from '../components/PaginationBar';
import ReputationBadge from '../components/ReputationBadge';
import TierBadge, { GodBadge } from '../components/TierBadge';
import TitleChip from '../components/TitleChip';
import { UserStatusDot, UserStatusPill } from '../components/UserStatusDot';

const SOCIAL_PAGE_SIZE = 8;

export default function ProfilePage() {
  const {
    currentUser,
    canAccessAdmin,
    profileTargetId,
    profileSectionTab,
    setProfileSectionTab,
    openProfilePage,
    leaderboard,
    getMemberStanding,
    getTitleById,
    getMemberAdventurer,
    titles,
    reputationLogs,
    equipMemberTitle,
    equipCosmetic,
    transferCoins,
    gamesConnections,
    events,
    gallery,
    staff,
    friendships,
    citizenDirectory,
    myFriends,
    incomingFriendRequests,
    outgoingFriendRequests,
    blockedRelations,
    getFriendRelation,
    getUserPrivacy,
    getMemberStatus,
    sendFriendRequest,
    acceptFriendRequest,
    declineOrCancelFriendRequest,
    removeFriend,
    toggleBlockUser,
    toggleFavoriteFriend,
    sendFriendWave,
    openChatWithUser,
    updateMemberProfile,
    setAuthModalOpen,
    navigate,
    notify,
  } = useAmphoreus();

  const cleanTargetId = String(profileTargetId || '').trim();
  const meId = String(currentUser?.discordId || '').trim();
  const isViewingExplicitOther = Boolean(cleanTargetId && cleanTargetId !== meId);
  const targetId = cleanTargetId || meId || leaderboard[0]?.discordId || '';

  const directoryMatch = useMemo(() => {
    if (!cleanTargetId) return null;
    return citizenDirectory.find((c) => c.discordId === cleanTargetId) || null;
  }, [citizenDirectory, cleanTargetId]);

  const friendshipSnapshot = useMemo(() => {
    if (!cleanTargetId) return null;
    for (const f of friendships) {
      if (Array.isArray(f.users) && f.users.includes(cleanTargetId)) {
        const snap = f.profiles?.[cleanTargetId];
        if (snap) return snap;
      }
    }
    return null;
  }, [friendships, cleanTargetId]);

  const lookupUsername = isViewingExplicitOther
    ? directoryMatch?.username || friendshipSnapshot?.username || undefined
    : currentUser?.username;
  const standing = getMemberStanding(targetId, lookupUsername);

  const member = useMemo(() => {
    if (standing.record) return standing.record;
    if (isViewingExplicitOther) {
      const source = directoryMatch || friendshipSnapshot;
      const fallbackHandle = source?.username || `citizen_${cleanTargetId.slice(-4) || 'user'}`;
      return {
        discordId: cleanTargetId,
        username: fallbackHandle,
        displayName: source?.displayName || source?.username || fallbackHandle,
        avatar: source?.avatar || '',
        tier: source?.tier || 'Mortal',
        hasGodRole: Boolean(source?.hasGodRole),
        chatXp: Number(source?.chatXp) || 0,
        voiceXp: Number(source?.voiceXp) || 0,
        xp: Number(source?.xp) || 0,
        level: Number(source?.level) || 1,
        messages: Number(source?.messages) || 0,
        voiceMinutes: Number(source?.voiceMinutes) || 0,
        streakDays: 1,
        reputation: Number(source?.reputation) || 0,
        coins: 250,
        unlockedTitles: [],
        equippedTitleId: '',
        favoriteGame: source?.favoriteGame || source?.linkedGames?.[0]?.game || 'Amphoreus',
        bio: source?.bio || 'Citizen of the Amphoreus Universe Discord realm.',
        updatedAt: source?.updatedAt || new Date().toISOString(),
      };
    }
    if (currentUser) {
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
  }, [standing.record, isViewingExplicitOther, directoryMatch, friendshipSnapshot, cleanTargetId, currentUser, leaderboard]);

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
  const [socialTab, setSocialTab] = useState('friends');
  const [socialQuery, setSocialQuery] = useState('');
  const [socialPage, setSocialPage] = useState(1);
  const [giftOpen, setGiftOpen] = useState(false);
  const [giftCoinsAmount, setGiftCoinsAmount] = useState(50);
  const [giftCoinsNote, setGiftCoinsNote] = useState('');
  const [sendingGiftCoins, setSendingGiftCoins] = useState(false);
  const [cosmeticTab, setCosmeticTab] = useState('frames');
  const [boostNowMs, setBoostNowMs] = useState(() => Date.now());
  const friendsHubRef = useRef(null);

  const memberBoostStatus = getActiveXpBoostStatus(member?.xpBoostExpiresAt, boostNowMs, member?.xpBoostRate);

  useEffect(() => {
    if (!memberBoostStatus.active) return undefined;
    const id = window.setInterval(() => setBoostNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [memberBoostStatus.active]);

  useEffect(() => {
    if (profileSectionTab === 'friends' && friendsHubRef.current) {
      friendsHubRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [profileSectionTab]);

  const effectiveSocialTab =
    !isOwnProfile && !['friends', 'discover'].includes(socialTab) ? 'friends' : socialTab;
  const meDiscordId = currentUser?.discordId || '';
  const profileMemberId = member?.discordId || '';
  const targetPrivacy = getUserPrivacy(profileMemberId);
  const targetRelation = getFriendRelation(profileMemberId);
  const isTargetFriend = targetRelation.kind === 'friends';
  const canViewProfileDetails = canViewTargetProfile({
    targetPrivacy,
    isOwnProfile,
    isFriend: isTargetFriend,
  });
  const canViewGameUids =
    isOwnProfile || (canViewProfileDetails && (!targetPrivacy.hideGameUids || isTargetFriend));
  const canViewFriendlist = isOwnProfile || (canViewProfileDetails && !targetPrivacy.hideFriendlist);

  const targetMutualIds = useMemo(
    () =>
      !isOwnProfile && meDiscordId && profileMemberId
        ? getMutualFriendIds(friendships, meDiscordId, profileMemberId)
        : [],
    [isOwnProfile, meDiscordId, profileMemberId, friendships]
  );

  const targetSharedGames = useMemo(
    () =>
      !isOwnProfile && meDiscordId && profileMemberId
        ? getSharedGamesList(gamesConnections, meDiscordId, profileMemberId)
        : [],
    [isOwnProfile, meDiscordId, profileMemberId, gamesConnections]
  );

  const viewedProfileFriends = useMemo(() => {
    if (!profileMemberId) return [];
    if (isOwnProfile) return myFriends;
    const acceptedSet = getAcceptedFriendIds(friendships, profileMemberId);
    const list = [];
    for (const fid of acceptedSet) {
      const fromDir = citizenDirectory.find((c) => c.discordId === fid);
      if (fromDir) {
        list.push(fromDir);
      } else {
        const relDoc = friendships.find(
          (f) => f.status === 'accepted' && Array.isArray(f.users) && f.users.includes(profileMemberId) && f.users.includes(fid)
        );
        const snap = relDoc?.profiles?.[fid];
        if (snap) list.push(snap);
      }
    }
    return list.sort((a, b) => (a.displayName || '').localeCompare(b.displayName || ''));
  }, [profileMemberId, isOwnProfile, myFriends, friendships, citizenDirectory]);

  const discoverList = useMemo(() => {
    const pool = citizenDirectory.filter((c) => {
      if (c.discordId === meDiscordId) return false;
      if (c.privacySettings?.hideFromSearch) {
        return Boolean(meDiscordId && getFriendRelation(c.discordId).kind === 'friends');
      }
      return true;
    });
    const filtered = searchCitizens(pool, socialQuery);
    if (socialQuery.trim()) return filtered;
    return [...filtered].sort((a, b) => {
      const sharedB = meDiscordId ? getSharedGamesList(gamesConnections, meDiscordId, b.discordId).length : 0;
      const sharedA = meDiscordId ? getSharedGamesList(gamesConnections, meDiscordId, a.discordId).length : 0;
      if (sharedB !== sharedA) return sharedB - sharedA;
      const mutB = meDiscordId ? getMutualFriendIds(friendships, meDiscordId, b.discordId).length : 0;
      const mutA = meDiscordId ? getMutualFriendIds(friendships, meDiscordId, a.discordId).length : 0;
      if (mutB !== mutA) return mutB - mutA;
      return (b.xp || 0) - (a.xp || 0);
    });
  }, [citizenDirectory, meDiscordId, socialQuery, gamesConnections, friendships, getFriendRelation]);

  const activeSocialList = useMemo(() => {
    if (effectiveSocialTab === 'requests') {
      return searchCitizens(incomingFriendRequests, socialQuery);
    }
    if (effectiveSocialTab === 'outgoing') {
      return searchCitizens(outgoingFriendRequests, socialQuery);
    }
    if (effectiveSocialTab === 'blocked') {
      return searchCitizens(blockedRelations, socialQuery);
    }
    if (effectiveSocialTab === 'discover') {
      return discoverList;
    }
    return searchCitizens(viewedProfileFriends, socialQuery);
  }, [
    effectiveSocialTab,
    incomingFriendRequests,
    outgoingFriendRequests,
    blockedRelations,
    discoverList,
    viewedProfileFriends,
    socialQuery,
  ]);

  const socialTotalPages = Math.max(1, Math.ceil(activeSocialList.length / SOCIAL_PAGE_SIZE));
  const safeSocialPage = Math.min(socialPage, socialTotalPages);
  const paginatedSocial = useMemo(() => {
    const start = (safeSocialPage - 1) * SOCIAL_PAGE_SIZE;
    return activeSocialList.slice(start, start + SOCIAL_PAGE_SIZE);
  }, [activeSocialList, safeSocialPage]);

  const scrollToFriends = (targetSubTab = 'friends') => {
    setSocialTab(targetSubTab);
    setSocialPage(1);
    friendsHubRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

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

  const memberStatus = getMemberStatus(member.discordId);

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
      <section
        className={`masthead-band ${getProfileBannerClass(member)}`}
        onMouseMove={handleInteractiveBannerPointerMove}
      >
        <BannerEffectLayer member={member} surface="profile" />
        <div className="wrap">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '28px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '22px', flexWrap: 'wrap' }}>
              <CosmeticAvatar
                member={member}
                alt={member.displayName}
                size={92}
                borderWidth="2px"
                statusDot={<UserStatusDot status={memberStatus.status} size="lg" />}
              />
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                  <GodBadge hasGodRole={hasGodBadge} tier={effectiveTier} />
                  <TierBadge tier={effectiveTier} showRank />
                  {equippedTitle && <TitleChip title={equippedTitle} />}
                  <ReputationBadge reputation={memberRep} />
                  <UserStatusPill
                    status={memberStatus.status}
                    mode={memberStatus.mode}
                    activityText={memberStatus.activityText}
                    showMode
                  />
                  {staffRecord && (
                    <span className="mono" style={{ fontSize: '0.74rem', color: 'var(--ink-muted)' }}>
                      {staffRecord.title}
                    </span>
                  )}
                </div>
                <h1 className={`page-title ${getNameEffectClass(member)}`} style={{ marginTop: '6px' }}>{member.displayName}</h1>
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
                {!isOwnProfile && currentUser && (
                  <div className="mono" style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap', marginTop: '8px', fontSize: '0.72rem', color: 'var(--ink-secondary)' }}>
                    <span>{targetMutualIds.length} Mutual Friends</span>
                    {targetSharedGames.length > 0 && (
                      <span style={{ color: 'var(--accent-cobalt)', fontWeight: 600 }}>
                        Main bersama: {targetSharedGames.join(', ')}
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="profile-hero-aside">
              <div className="profile-dock-row">
                {isOwnProfile && (
                  <>
                    <button
                      type="button"
                      className={`profile-dock-btn ${editing ? 'is-active' : ''}`}
                      onClick={toggleEditing}
                    >
                      <Edit3 size={14} aria-hidden="true" />
                      <span>{editing ? 'Cancel Edit' : 'Edit Profile'}</span>
                    </button>
                    <button
                      type="button"
                      className="profile-dock-btn"
                      onClick={() => scrollToFriends(incomingFriendRequests.length > 0 ? 'requests' : 'friends')}
                    >
                      <Users size={14} aria-hidden="true" />
                      <span>
                        Friendlist ({myFriends.length})
                        {incomingFriendRequests.length > 0 ? ` · +${incomingFriendRequests.length}` : ''}
                      </span>
                    </button>
                    {canAccessAdmin && (
                      <button
                        type="button"
                        className="profile-dock-btn is-primary"
                        onClick={() => navigate('admin')}
                      >
                        <Shield size={14} aria-hidden="true" />
                        <span>Admin Dashboard</span>
                      </button>
                    )}
                  </>
                )}
                {!isOwnProfile && currentUser && (
                  <>
                    {(() => {
                      const rel = getFriendRelation(member.discordId);
                      if (rel.kind === 'friends') {
                        return (
                          <>
                            <button
                              type="button"
                              className="profile-dock-btn is-primary"
                              onClick={() => sendFriendWave(member)}
                            >
                              <Send size={14} aria-hidden="true" />
                              <span>Sapa Teman</span>
                            </button>
                            <button
                              type="button"
                              className={`profile-dock-btn ${rel.isFavorite ? 'is-active' : ''}`}
                              onClick={() => toggleFavoriteFriend(member.discordId)}
                              title="Tandai Sahabat Prioritas"
                            >
                              <Star
                                size={14}
                                color={rel.isFavorite ? 'var(--accent-bronze)' : undefined}
                                fill={rel.isFavorite ? 'var(--accent-bronze)' : 'none'}
                                aria-hidden="true"
                              />
                              <span>{rel.isFavorite ? 'Prioritas' : 'Favorit'}</span>
                            </button>
                            <button
                              type="button"
                              className="profile-dock-btn is-danger"
                              onClick={() => removeFriend(member.discordId, member.displayName)}
                            >
                              <UserMinus size={14} aria-hidden="true" />
                              <span>Hapus Teman</span>
                            </button>
                          </>
                        );
                      }
                      if (rel.kind === 'outgoing_pending') {
                        return (
                          <button
                            type="button"
                            className="profile-dock-btn"
                            onClick={() => declineOrCancelFriendRequest(member.discordId)}
                          >
                            <Clock size={14} aria-hidden="true" />
                            <span>Batalkan Permintaan</span>
                          </button>
                        );
                      }
                      if (rel.kind === 'incoming_pending') {
                        return (
                          <>
                            <button
                              type="button"
                              className="profile-dock-btn is-primary"
                              onClick={() => acceptFriendRequest(member.discordId)}
                            >
                              <Check size={14} aria-hidden="true" />
                              <span>Terima Teman</span>
                            </button>
                            <button
                              type="button"
                              className="profile-dock-btn is-danger"
                              onClick={() => declineOrCancelFriendRequest(member.discordId)}
                            >
                              <X size={14} aria-hidden="true" />
                              <span>Tolak</span>
                            </button>
                          </>
                        );
                      }
                      if (rel.kind === 'blocked_by_me') {
                        return (
                          <button
                            type="button"
                            className="profile-dock-btn"
                            onClick={() => toggleBlockUser(member)}
                          >
                            <Ban size={14} aria-hidden="true" />
                            <span>Buka Blokir</span>
                          </button>
                        );
                      }
                      if (rel.kind === 'blocked_by_them') {
                        return (
                          <span className="mono" style={{ fontSize: '0.76rem', color: 'var(--ink-muted)' }}>
                            Akses pertemanan dibatasi
                          </span>
                        );
                      }
                      return (
                        <>
                          {targetPrivacy.autoRejectFriends ? (
                            <span className="profile-dock-btn" style={{ color: 'var(--ink-muted)', cursor: 'default' }}>
                              <Lock size={14} aria-hidden="true" />
                              <span>Auto-Reject Aktif</span>
                            </span>
                          ) : (
                            <button
                              type="button"
                              className="profile-dock-btn is-primary"
                              onClick={() => sendFriendRequest(member)}
                            >
                              <UserPlus size={14} aria-hidden="true" />
                              <span>Add Friend</span>
                            </button>
                          )}
                          <button
                            type="button"
                            className="profile-dock-btn is-danger"
                            onClick={() => toggleBlockUser(member)}
                            title="Blokir pengguna ini"
                          >
                            <Ban size={14} aria-hidden="true" />
                            <span>Blokir</span>
                          </button>
                        </>
                      );
                    })()}
                    <button
                      type="button"
                      className="profile-dock-btn"
                      onClick={() => openChatWithUser(member)}
                    >
                      <MessageCircle size={14} aria-hidden="true" />
                      <span>Live Chat</span>
                    </button>
                    <button
                      type="button"
                      className={`profile-dock-btn ${giftOpen ? 'is-active' : ''}`}
                      onClick={() => setGiftOpen((v) => !v)}
                    >
                      <Coins size={14} aria-hidden="true" />
                      <span>Kirim Coins</span>
                    </button>
                    <button
                      type="button"
                      className="profile-dock-btn"
                      onClick={() => openProfilePage(currentUser.discordId, 'overview')}
                    >
                      <span>Profil Saya</span>
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>

          {!isOwnProfile && currentUser && giftOpen && (
            <form
              style={{
                marginTop: '18px',
                paddingTop: '16px',
                borderTop: '1px solid var(--rule-hairline)',
                display: 'flex',
                alignItems: 'flex-end',
                gap: '14px',
                flexWrap: 'wrap',
              }}
              onSubmit={async (e) => {
                e.preventDefault();
                if (sendingGiftCoins) return;
                setSendingGiftCoins(true);
                try {
                  const ok = await transferCoins(member.discordId, giftCoinsAmount, giftCoinsNote);
                  if (ok) {
                    setGiftCoinsNote('');
                    setGiftOpen(false);
                  }
                } finally {
                  setSendingGiftCoins(false);
                }
              }}
            >
              <div className="field-stack" style={{ minWidth: '140px' }}>
                <label className="field-label" htmlFor="prof-gift-amt">Jumlah Coins (Min {MIN_COIN_TRANSFER})</label>
                <input
                  id="prof-gift-amt"
                  type="number"
                  min={MIN_COIN_TRANSFER}
                  className="field-line mono"
                  value={giftCoinsAmount}
                  onChange={(e) => setGiftCoinsAmount(e.target.value)}
                />
              </div>
              <div className="field-stack" style={{ flex: '1 1 200px' }}>
                <label className="field-label" htmlFor="prof-gift-note">Pesan (Opsional)</label>
                <input
                  id="prof-gift-note"
                  className="field-line"
                  placeholder={`Hadiah untuk ${member.displayName}`}
                  value={giftCoinsNote}
                  onChange={(e) => setGiftCoinsNote(e.target.value)}
                />
              </div>
              <button type="submit" className="action-primary" disabled={sendingGiftCoins}>
                <Coins size={14} />
                <span>{sendingGiftCoins ? 'Mengirim...' : 'Kirim Coins'}</span>
              </button>
            </form>
          )}

          {member.bio && (
            <p style={{ marginTop: '20px', maxWidth: '68ch', color: 'var(--ink-secondary)', fontSize: '1.02rem', lineHeight: 1.65 }}>
              {member.bio}
            </p>
          )}
        </div>
      </section>

      {/* Inline Profile Editor */}
      <div className={`accordion-body ${editing && isOwnProfile ? 'open' : ''}`}>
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

      {/* Private Profile Veil vs Open Stats & Activity */}
      {!canViewProfileDetails ? (
        <section className="band-base">
          <div className="wrap" style={{ padding: '48px 0', maxWidth: '640px' }}>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', color: 'var(--accent-bronze)' }}>
              <Lock size={16} aria-hidden="true" />
              <span className="kicker">Private Sanctuary</span>
            </div>
            <h2 className="section-title" style={{ marginTop: '8px' }}>Profil Ini Disetel Privat</h2>
            <p style={{ color: 'var(--ink-secondary)', marginTop: '14px', lineHeight: 1.7 }}>
              {member.displayName} membatasi visibilitas statistik aktivitas, Title Arsenal, Game UID, dan arsip profil lainnya.
              {targetPrivacy.allowFriendsViewPrivate && !isTargetFriend && !targetPrivacy.autoRejectFriends
                ? ' Tambahkan sebagai teman untuk meminta akses melihat profil lengkapnya.'
                : ''}
            </p>
          </div>
        </section>
      ) : (
        <>
      {/* 3-Mode Leaderboard Positions & Chat/Voice Split */}
      <section className="band-base">
        <div className="wrap">
          <div className="section-bar" style={{ alignItems: 'center' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '20px', flexWrap: 'wrap' }}>
              <RadialProgress
                progress={(member.xp % 1200) / 1200}
                size={84}
                label={`LV ${member.level}`}
              />
              <div>
                <span className="kicker">Discord Telemetry</span>
                <h2 className="section-title" style={{ marginTop: '6px' }}>Rankings &amp; Activity</h2>
                <div className="mono" style={{ fontSize: '0.76rem', color: 'var(--ink-muted)', marginTop: '4px' }}>
                  {(member.xp % 1200).toLocaleString()} / 1,200 XP menuju LV {(member.level || 1) + 1}
                </div>
              </div>
            </div>
            <button type="button" className="action-outline" onClick={() => navigate('leaderboard')}>
              Open Full Leaderboard
            </button>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))',
              gap: '24px',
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
              <span className="field-label">Level Leaderboard</span>
              <div style={{ fontFamily: 'var(--font-display)', fontSize: '2.9rem', lineHeight: 1.05, color: 'var(--accent-bronze)', marginTop: '6px' }}>
                {standing.levelRank ? `#${standing.levelRank}` : 'Unranked'}
              </div>
              <div className="mono" style={{ fontSize: '0.8rem', color: 'var(--ink-secondary)', marginTop: '4px' }}>
                LV {member.level || 1} Standing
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
              <div style={{ fontFamily: 'var(--font-display)', fontSize: '2.9rem', lineHeight: 1.05, color: 'var(--ink-primary)', marginTop: '6px' }}>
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
              {isOwnProfile && (() => {
                const groupMap = {
                  frames: AVATAR_FRAMES,
                  profile_banners: PROFILE_BANNERS,
                  leaderboard_banners: LEADERBOARD_BANNERS,
                  name_effects: NAME_EFFECTS,
                };
                const activeGroup =
                  COSMETIC_GROUPS.find((g) => g.id === cosmeticTab) || COSMETIC_GROUPS[0];
                const allInGroup = groupMap[activeGroup.id] || [];
                const ownedIds = Array.isArray(member[activeGroup.unlockedField])
                  ? member[activeGroup.unlockedField]
                  : [];
                const equippedCosId = member[activeGroup.equippedField] || '';
                const unlockedItems = allInGroup.filter((it) => ownedIds.includes(it.id));

                return (
                  <div style={{ marginTop: '28px', paddingTop: '20px', borderTop: '1px solid var(--rule-hairline)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '12px' }}>
                      <div>
                        <span className="kicker">Kosmetik Profil &amp; Leaderboard</span>
                        <h3 style={{ fontSize: '1.35rem', marginTop: '3px' }}>Koleksi Kosmetik Saya</h3>
                      </div>
                      <button type="button" className="action-subtle mono" style={{ fontSize: '0.74rem' }} onClick={() => navigate('shop')}>
                        Beli Kosmetik di Treasury Shop
                      </button>
                    </div>

                    <div className="stats-pill-group" style={{ flexWrap: 'wrap', borderRadius: '14px', marginBottom: '14px' }}>
                      {[
                        ['frames', 'Border Profil'],
                        ['profile_banners', 'Banner Profil'],
                        ['leaderboard_banners', 'Banner Leaderboard'],
                        ['name_effects', 'Efek Nama'],
                      ].map(([id, label]) => (
                        <button
                          key={id}
                          type="button"
                          className={`stats-pill-btn ${cosmeticTab === id ? 'active' : ''}`}
                          onClick={() => setCosmeticTab(id)}
                        >
                          {label}
                        </button>
                      ))}
                    </div>

                    {unlockedItems.length === 0 ? (
                      <p style={{ color: 'var(--ink-muted)', fontSize: '0.84rem' }}>
                        {activeGroup.emptyText} Dapatkan di halaman Treasury Shop.
                      </p>
                    ) : (
                      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className={`stats-pill-btn ${!equippedCosId ? 'active' : ''}`}
                          onClick={() => equipCosmetic(activeGroup.kind, '')}
                        >
                          Default
                        </button>
                        {unlockedItems.map((it) => (
                          <button
                            key={it.id}
                            type="button"
                            className={`stats-pill-btn ${equippedCosId === it.id ? 'active' : ''}`}
                            onClick={() => equipCosmetic(activeGroup.kind, it.id)}
                          >
                            {it.name}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()}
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
                <div className="stream-row" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 0', gap: '10px', flexWrap: 'wrap' }}>
                  <span style={{ color: 'var(--ink-muted)' }}>Amphoreus Coins</span>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                    <span className="mono" style={{ fontWeight: 700, color: 'var(--accent-bronze)', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                      <Coins size={13} />
                      <AnimatedNumber value={member.coins ?? 250} /> Coins
                    </span>
                    {isOwnProfile && (
                      <>
                        <button
                          type="button"
                          className="action-subtle mono"
                          style={{ fontSize: '0.72rem' }}
                          onClick={() => navigate('shop')}
                        >
                          Treasury Shop &rarr;
                        </button>
                        <button
                          type="button"
                          className="action-subtle mono"
                          style={{ fontSize: '0.72rem' }}
                          onClick={() => navigate('transfer')}
                        >
                          Transfer &rarr;
                        </button>
                      </>
                    )}
                  </div>
                </div>
                {memberBoostStatus.active && (
                  <div className="stream-row" style={{ display: 'flex', justifyContent: 'space-between', padding: '12px 0' }}>
                    <span style={{ color: 'var(--ink-muted)' }}>Active XP Blessing</span>
                    <span className="mono" style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--accent-laurel)' }}>
                      +{memberBoostStatus.pct}% Discord XP · {memberBoostStatus.label}
                    </span>
                  </div>
                )}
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
                        <div style={{ fontSize: '0.8rem', color: 'var(--ink-muted)' }}>
                          {g.serverRegion || g.minecraftEdition || 'Global'}
                          {g.highRank ? ` · ${g.highRank}` : g.highlightedChar ? ` · ${g.highlightedChar}` : g.roleOrMain ? ` · ${g.roleOrMain}` : ''}
                        </div>
                      </div>
                      <span className="mono" style={{ color: canViewGameUids ? 'var(--accent-cobalt)' : 'var(--ink-muted)', fontWeight: 600 }}>
                        {canViewGameUids ? g.uid : 'Terlindungi Privasi'}
                      </span>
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
        </>
      )}

      {/* Citizen Search & Friendlist Hub */}
      {(isOwnProfile || canViewProfileDetails) && (
      <section ref={friendsHubRef} id="friends-hub" className="band-base">
        <div className="wrap">
          <div className="section-bar" style={{ marginBottom: '22px' }}>
            <div>
              <span className="kicker">Social Constellation &amp; Directory</span>
              <h2 className="section-title" style={{ marginTop: '6px' }}>
                {isOwnProfile ? 'Friendlist & Pencarian Warga' : `Jaringan Teman · ${member.displayName}`}
              </h2>
            </div>

            <div className="friends-search-box">
              <Search size={15} color="var(--ink-muted)" aria-hidden="true" />
              <input
                value={socialQuery}
                onChange={(e) => {
                  const val = e.target.value;
                  setSocialQuery(val);
                  setSocialPage(1);
                  if (val.trim() && isOwnProfile && effectiveSocialTab === 'friends' && viewedProfileFriends.length === 0) {
                    setSocialTab('discover');
                  }
                }}
                placeholder="Cari nama user, @username, Ras, Class, atau Game..."
                aria-label="Cari nama user"
              />
              {socialQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSocialQuery('');
                    setSocialPage(1);
                  }}
                  aria-label="Bersihkan pencarian"
                  style={{ color: 'var(--ink-muted)' }}
                >
                  <X size={14} />
                </button>
              )}
            </div>
          </div>

          <div className="friends-tab-bar">
            <div className="stats-pill-group" role="tablist" aria-label="Friendlist sections">
              <button
                type="button"
                role="tab"
                aria-selected={effectiveSocialTab === 'friends'}
                className={`stats-pill-btn ${effectiveSocialTab === 'friends' ? 'active' : ''}`}
                onClick={() => {
                  setSocialTab('friends');
                  setSocialPage(1);
                  setProfileSectionTab('friends');
                }}
              >
                Teman ({viewedProfileFriends.length})
              </button>

              {isOwnProfile && (
                <>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={effectiveSocialTab === 'requests'}
                    className={`stats-pill-btn ${effectiveSocialTab === 'requests' ? 'active' : ''}`}
                    onClick={() => {
                      setSocialTab('requests');
                      setSocialPage(1);
                      setProfileSectionTab('friends');
                    }}
                  >
                    Permintaan Masuk ({incomingFriendRequests.length})
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={effectiveSocialTab === 'outgoing'}
                    className={`stats-pill-btn ${effectiveSocialTab === 'outgoing' ? 'active' : ''}`}
                    onClick={() => {
                      setSocialTab('outgoing');
                      setSocialPage(1);
                      setProfileSectionTab('friends');
                    }}
                  >
                    Terkirim ({outgoingFriendRequests.length})
                  </button>
                </>
              )}

              <button
                type="button"
                role="tab"
                aria-selected={effectiveSocialTab === 'discover'}
                className={`stats-pill-btn ${effectiveSocialTab === 'discover' ? 'active' : ''}`}
                onClick={() => {
                  setSocialTab('discover');
                  setSocialPage(1);
                  setProfileSectionTab('friends');
                }}
              >
                Cari &amp; Rekomendasi Warga ({citizenDirectory.length})
              </button>

              {isOwnProfile && blockedRelations.length > 0 && (
                <button
                  type="button"
                  role="tab"
                  aria-selected={effectiveSocialTab === 'blocked'}
                  className={`stats-pill-btn ${effectiveSocialTab === 'blocked' ? 'active' : ''}`}
                  onClick={() => {
                    setSocialTab('blocked');
                    setSocialPage(1);
                  }}
                >
                  Diblokir ({blockedRelations.length})
                </button>
              )}
            </div>

            {isOwnProfile && (
              <span className="mono" style={{ fontSize: '0.74rem', color: 'var(--ink-muted)' }}>
                {myFriends.length} Teman · {incomingFriendRequests.length} Masuk · {outgoingFriendRequests.length} Terkirim
              </span>
            )}
          </div>

          <div className="stream-list" style={{ marginTop: '14px', borderTop: '1px solid var(--rule-hairline)' }}>
            {effectiveSocialTab === 'friends' && !canViewFriendlist ? (
              <div style={{ padding: '28px 0', display: 'inline-flex', alignItems: 'center', gap: '10px', color: 'var(--ink-muted)' }}>
                <Lock size={15} aria-hidden="true" />
                <span>{member.displayName} menyembunyikan daftar temannya berdasarkan pengaturan privasi.</span>
              </div>
            ) : paginatedSocial.length === 0 ? (
              <div style={{ padding: '32px 0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '16px' }}>
                <p style={{ color: 'var(--ink-muted)' }}>
                  {socialQuery.trim()
                    ? `Tidak ditemukan user dengan kata kunci "${socialQuery}" di tab ini.`
                    : effectiveSocialTab === 'requests'
                      ? 'Tidak ada permintaan pertemanan masuk saat ini.'
                      : effectiveSocialTab === 'outgoing'
                        ? 'Tidak ada permintaan pertemanan terkirim yang menunggu.'
                        : effectiveSocialTab === 'blocked'
                          ? 'Daftar blokir bersih.'
                          : isOwnProfile
                            ? 'Friendlist Anda masih kosong. Cari warga Amphoreus atau tambahkan dari saran di sebelah.'
                            : `${member.displayName} belum memiliki teman terdaftar.`}
                </p>
                {effectiveSocialTab !== 'discover' && (
                  <button
                    type="button"
                    className="action-outline"
                    onClick={() => {
                      setSocialTab('discover');
                      setSocialPage(1);
                    }}
                  >
                    <UserPlus size={14} />
                    <span>Cari &amp; Tambah Teman</span>
                  </button>
                )}
              </div>
            ) : (
              paginatedSocial.map((citizen) => {
                const rel = getFriendRelation(citizen.discordId);
                const citizenStatus = getMemberStatus(citizen.discordId);
                const mutuals = currentUser?.discordId && citizen.discordId !== currentUser.discordId
                  ? getMutualFriendIds(friendships, currentUser.discordId, citizen.discordId)
                  : [];
                const sharedGames = currentUser?.discordId && citizen.discordId !== currentUser.discordId
                  ? getSharedGamesList(gamesConnections, currentUser.discordId, citizen.discordId)
                  : [];
                const lastWaveTime = rel.doc?.lastWaveAt
                  ? new Date(rel.doc.lastWaveAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                  : '';

                return (
                  <div key={citizen.discordId} className="stream-row friends-row">
                    <div
                      className="friends-row-main"
                      onClick={() => openProfilePage(citizen.discordId, 'overview')}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          openProfilePage(citizen.discordId, 'overview');
                        }
                      }}
                    >
                      <span className="avatar-status-anchor" style={{ flexShrink: 0 }}>
                        {citizen.avatar ? (
                          <img
                            src={citizen.avatar}
                            alt={citizen.displayName}
                            className="avatar-circle"
                            style={{ width: '44px', height: '44px', flexShrink: 0 }}
                          />
                        ) : (
                          <span className="admin-operator-fallback" style={{ width: '44px', height: '44px', flexShrink: 0 }}>
                            {citizen.displayName?.charAt(0).toUpperCase() || 'C'}
                          </span>
                        )}
                        <span className="avatar-status-corner">
                          <UserStatusDot status={citizenStatus.status} size="md" />
                        </span>
                      </span>

                      <div style={{ minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                          <strong style={{ fontSize: '1rem' }}>{citizen.displayName}</strong>
                          {rel.isFavorite && (
                            <span className="friend-chip is-fav mono" title="Sahabat Prioritas">
                              <Star size={11} fill="currentColor" aria-hidden="true" />
                              <span>Prioritas</span>
                            </span>
                          )}
                          <GodBadge hasGodRole={citizen.hasGodRole} tier={citizen.tier} compact />
                          <TierBadge tier={citizen.tier} />
                          <UserStatusPill
                            status={citizenStatus.status}
                            mode={citizenStatus.mode}
                            activityText={citizenStatus.activityText}
                            compact
                          />
                        </div>

                        <div className="mono" style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', fontSize: '0.74rem', color: 'var(--ink-muted)', marginTop: '3px' }}>
                          <span>@{citizen.username || 'citizen'}</span>
                          {citizen.guildRace && (
                            <span>
                              {citizen.guildRace} · {citizen.guildClass}
                              {citizen.guildRank ? ` (Rank ${citizen.guildRank})` : ''}
                            </span>
                          )}
                          {citizen.level > 0 && <span>LV {citizen.level}</span>}
                          {mutuals.length > 0 && (
                            <span style={{ color: 'var(--accent-cobalt)', fontWeight: 600 }}>
                              {mutuals.length} Mutual
                            </span>
                          )}
                          {sharedGames.length > 0 && (
                            <span style={{ color: 'var(--accent-laurel)', fontWeight: 600 }}>
                              Game sama: {sharedGames.slice(0, 2).join(', ')}
                            </span>
                          )}
                          {rel.kind === 'friends' && lastWaveTime && (
                            <span style={{ color: 'var(--accent-bronze)' }}>
                              {rel.doc?.lastWaveBy === currentUser?.discordId
                                ? `Anda menyapa ${lastWaveTime}`
                                : `Menyapa Anda ${lastWaveTime}`}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="friends-row-actions">
                      {currentUser && rel.kind !== 'self' && rel.kind !== 'blocked_by_me' && rel.kind !== 'blocked_by_them' && (
                        <button
                          type="button"
                          className="friend-action-btn"
                          onClick={() => openChatWithUser(citizen)}
                          title="Kirim Live Chat"
                        >
                          <MessageCircle size={13} aria-hidden="true" />
                          <span>Chat</span>
                        </button>
                      )}
                      <button
                        type="button"
                        className="friend-action-btn"
                        onClick={() => openProfilePage(citizen.discordId, 'overview')}
                      >
                        <span>Profil</span>
                      </button>

                      {currentUser && rel.kind === 'friends' && (
                        <>
                          <button
                            type="button"
                            className="friend-action-btn"
                            onClick={() => sendFriendWave(citizen)}
                            title="Kirim sapaan persahabatan"
                          >
                            <Send size={13} aria-hidden="true" />
                            <span>Sapa</span>
                          </button>
                          <button
                            type="button"
                            className={`friend-action-btn ${rel.isFavorite ? 'is-gold' : ''}`}
                            onClick={() => toggleFavoriteFriend(citizen.discordId)}
                            title={rel.isFavorite ? 'Lepas Prioritas' : 'Tandai Prioritas'}
                            aria-label="Toggle sahabat prioritas"
                          >
                            <Star size={13} fill={rel.isFavorite ? 'currentColor' : 'none'} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className="friend-action-btn is-danger"
                            onClick={() => removeFriend(citizen.discordId, citizen.displayName)}
                            title="Hapus dari Friendlist"
                          >
                            <UserMinus size={13} aria-hidden="true" />
                            <span>Hapus</span>
                          </button>
                        </>
                      )}

                      {currentUser && rel.kind === 'incoming_pending' && (
                        <>
                          <button
                            type="button"
                            className="friend-action-btn is-primary"
                            onClick={() => acceptFriendRequest(citizen.discordId)}
                          >
                            <Check size={13} aria-hidden="true" />
                            <span>Terima</span>
                          </button>
                          <button
                            type="button"
                            className="friend-action-btn is-danger"
                            onClick={() => declineOrCancelFriendRequest(citizen.discordId)}
                          >
                            <X size={13} aria-hidden="true" />
                            <span>Tolak</span>
                          </button>
                        </>
                      )}

                      {currentUser && rel.kind === 'outgoing_pending' && (
                        <button
                          type="button"
                          className="friend-action-btn"
                          onClick={() => declineOrCancelFriendRequest(citizen.discordId)}
                        >
                          <Clock size={13} aria-hidden="true" />
                          <span>Batalkan</span>
                        </button>
                      )}

                      {currentUser && rel.kind === 'blocked_by_me' && (
                        <button
                          type="button"
                          className="friend-action-btn"
                          onClick={() => toggleBlockUser(citizen)}
                        >
                          <UserCheck size={13} aria-hidden="true" />
                          <span>Buka Blokir</span>
                        </button>
                      )}

                      {currentUser && rel.kind === 'none' && (
                        <>
                          {citizen.privacySettings?.autoRejectFriends ? (
                            <span className="friend-chip mono" style={{ color: 'var(--ink-muted)' }}>
                              <Lock size={11} aria-hidden="true" />
                              <span>Auto-Reject</span>
                            </span>
                          ) : (
                            <button
                              type="button"
                              className="friend-action-btn is-primary"
                              onClick={() => sendFriendRequest(citizen)}
                            >
                              <UserPlus size={13} aria-hidden="true" />
                              <span>Add Friend</span>
                            </button>
                          )}
                          <button
                            type="button"
                            className="friend-action-btn is-danger"
                            onClick={() => toggleBlockUser(citizen)}
                            title="Blokir pengguna"
                            aria-label="Blokir pengguna"
                          >
                            <Ban size={13} aria-hidden="true" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <PaginationBar
            currentPage={safeSocialPage}
            totalPages={socialTotalPages}
            onPageChange={setSocialPage}
            totalItems={activeSocialList.length}
            pageSize={SOCIAL_PAGE_SIZE}
            itemLabel={effectiveSocialTab === 'discover' ? 'warga' : 'entri'}
          />
        </div>
      </section>
      )}
    </div>
  );
}
