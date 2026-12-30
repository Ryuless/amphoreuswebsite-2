import { Lock, MessageCircle, User, X } from 'lucide-react';
import {
  getDrawerThemeClass,
  getDrawerThemeMeta,
  getNameEffectClass,
  getProfileBannerClass,
  getProfileBannerMeta,
  handleInteractiveBannerPointerMove,
} from '../utils/coinShopHelpers';
import { getLevelProgress } from '../utils/levelHelpers';
import { getLiveStreakSummary } from '../utils/streakHelpers';
import BannerEffectLayer from './BannerEffectLayer';
import CosmeticAvatar from './CosmeticAvatar';
import { RadialProgress } from './MotionPrimitives';
import ReputationBadge from './ReputationBadge';
import TierBadge, { GodBadge } from './TierBadge';
import TitleChip from './TitleChip';
import { UserStatusDot, UserStatusPill } from './UserStatusDot';

const ANIMATED_BACKDROP_THEMES = new Set(['api', 'galaksi', 'soul', 'kny']);

function resolveDrawerBackdropConflict(member) {
  const drawerThemeMeta = getDrawerThemeMeta(member?.equippedDrawerThemeId);
  const profileBannerMeta = getProfileBannerMeta(member?.equippedProfileBannerId);
  const drawerAnimated = Boolean(drawerThemeMeta && ANIMATED_BACKDROP_THEMES.has(drawerThemeMeta.theme));
  const profileAnimated = Boolean(profileBannerMeta && ANIMATED_BACKDROP_THEMES.has(profileBannerMeta.theme));
  return {
    drawerThemeClass: getDrawerThemeClass(member),
    showHeaderProfileBanner: !(drawerAnimated && profileAnimated),
  };
}

/**
 * Shared Citizen Drawer panel used identically by Leaderboard inspection drawer,
 * Edit Profile side-dock live preview, and Shop full-detail drawer preview.
 */
export default function CitizenDrawerContent({
  member,
  standing = null,
  adventurer = null,
  titleObj = null,
  memberStatus = null,
  isPreview = false,
  isSideDock = false,
  canViewDetails = true,
  previewBadgeLabel = 'MODE PRATINJAU',
  showBioPreview = false,
  onClose = null,
  footerNode = null,
  extraSection = null,
}) {
  if (!member) return null;

  const { drawerThemeClass, showHeaderProfileBanner } = resolveDrawerBackdropConflict(member);
  const resolvedStatus = memberStatus || {
    status: 'online',
    mode: 'auto',
    activityText: '',
  };
  const levelProg = getLevelProgress(member.xp || 0, member.level || 1);
  const voiceHours = Math.floor((member.voiceMinutes || 0) / 60);
  const voiceMins = (member.voiceMinutes || 0) % 60;
  const streakSummary = getLiveStreakSummary(member);
  const guildLabel = adventurer
    ? `${adventurer.guildRace || 'Human'} · ${adventurer.guildClass}`
    : 'Belum Terdaftar';

  const asideClass = [
    'side-drawer',
    drawerThemeClass,
    isSideDock ? 'edit-profile-drawer-dock' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <aside
      className={asideClass}
      onMouseMove={handleInteractiveBannerPointerMove}
      onClick={(e) => e.stopPropagation()}
    >
      <BannerEffectLayer member={member} surface="drawer" />
      <div className={drawerThemeClass ? 'side-drawer-body' : undefined}>
        {isPreview && (
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '8px',
              marginBottom: '12px',
            }}
          >
            <span
              className="mono"
              style={{
                fontSize: '0.72rem',
                fontWeight: 600,
                color: 'var(--ink-muted)',
              }}
            >
              Pratinjau Kartu Member
            </span>
            <span
              className="mono"
              style={{
                fontSize: '0.66rem',
                fontWeight: 700,
                color: 'var(--accent-bronze)',
              }}
            >
              {previewBadgeLabel}
            </span>
          </div>
        )}

        <div
          className={showHeaderProfileBanner ? getProfileBannerClass(member) : ''}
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
            <BannerEffectLayer member={member} surface="profile" compact />
          )}
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px', minWidth: 0, flex: 1 }}>
            <CosmeticAvatar
              member={member}
              alt={member.displayName || 'Member'}
              size={54}
              statusDot={<UserStatusDot status={resolvedStatus.status} size="md" />}
            />
            <div style={{ minWidth: 0 }}>
              <h2 className={getNameEffectClass(member)} style={{ fontSize: '2.05rem', lineHeight: 1 }}>
                {member.displayName || 'Member Amphoreus'}
              </h2>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginTop: '4px' }}>
                <span className="mono" style={{ fontSize: '0.74rem', color: 'var(--ink-muted)' }}>
                  @{member.username || 'citizen'}
                </span>
                <UserStatusPill
                  status={resolvedStatus.status}
                  mode={resolvedStatus.mode}
                  activityText={resolvedStatus.activityText}
                  showMode
                  compact
                />
              </div>
            </div>
          </div>
          {onClose && (
            <button type="button" onClick={onClose} aria-label="Tutup Drawer Profil">
              <X size={20} color="var(--ink-secondary)" />
            </button>
          )}
        </div>

        {!canViewDetails ? (
          <div
            style={{
              marginTop: '24px',
              padding: '20px 0',
              borderTop: '1px solid var(--rule-hairline)',
              borderBottom: '1px solid var(--rule-hairline)',
            }}
          >
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '7px', color: 'var(--accent-bronze)' }}>
              <Lock size={14} aria-hidden="true" />
              <strong style={{ fontSize: '0.9rem' }}>Private Profile</strong>
            </div>
            <p style={{ color: 'var(--ink-secondary)', marginTop: '8px', fontSize: '0.88rem', lineHeight: 1.6 }}>
              Member ini mengaktifkan mode Private Profile. Statistik rinci dan riwayat aktivitas disembunyikan.
            </p>
          </div>
        ) : (
          <>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '12px',
                marginTop: '22px',
                padding: '18px 0',
                borderTop: '1px solid var(--rule-hairline)',
                borderBottom: '1px solid var(--rule-hairline)',
              }}
            >
              <div style={{ minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <GodBadge hasGodRole={Boolean(member.hasGodRole)} tier={member.tier || 'Mortal'} compact />
                  <TierBadge tier={member.tier || 'Mortal'} showRank />
                  {titleObj && <TitleChip title={titleObj} compact />}
                  <ReputationBadge reputation={member.reputation ?? 0} />
                </div>
                <div style={{ fontFamily: 'var(--font-display)', fontSize: '2.4rem', marginTop: '6px' }}>
                  {(member.xp || 0).toLocaleString()} XP
                </div>
                <span className="mono" style={{ fontSize: '0.74rem', color: 'var(--ink-muted)' }}>
                  Combined #{standing?.combinedRank || '--'} | Level #{standing?.levelRank || '--'} | Chat #{standing?.chatRank || '--'} | Voice #{standing?.voiceRank || '--'}
                </span>
              </div>
              <RadialProgress progress={levelProg.ratio} label={`LV ${member.level || 1}`} />
            </div>

            {showBioPreview && member.bio && (
              <p
                style={{
                  fontSize: '0.82rem',
                  lineHeight: 1.5,
                  color: 'var(--ink-secondary)',
                  marginTop: '12px',
                  paddingBottom: '10px',
                  borderBottom: '1px solid var(--rule-hairline)',
                }}
              >
                {member.bio}
              </p>
            )}

            <div className="stream-list" style={{ marginTop: '8px' }}>
              {[
                ['Chat Points', `${(member.chatXp || 0).toLocaleString()} XP`],
                ['Total Messages', (member.messages || 0).toLocaleString()],
                ['Voice Points', `${(member.voiceXp || 0).toLocaleString()} XP`],
                ['Voice Lounge Time', `${voiceHours}h ${voiceMins}m`],
                ['Amphoreus Coins', `${(member.coins ?? 250).toLocaleString()} Coins`],
                ['Adventurer Guild', guildLabel],
                ['Daily Streak', streakSummary.longLabel],
                ['Primary Realm Game', member.favoriteGame || 'Amphoreus'],
              ].map(([k, v]) => (
                <div key={k} className="stream-row" style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', padding: '12px 0' }}>
                  <span style={{ fontSize: '0.84rem', color: 'var(--ink-muted)' }}>{k}</span>
                  <span className="mono" style={{ fontWeight: 600, fontSize: '0.86rem', textAlign: 'right' }}>
                    {v}
                  </span>
                </div>
              ))}
            </div>
          </>
        )}

        {footerNode || (
          isPreview ? (
            <div style={{ display: 'flex', gap: '10px', marginTop: '20px', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="action-primary"
                style={{ flex: 1, justifyContent: 'center', opacity: 0.92, cursor: 'default' }}
                disabled
              >
                <User size={15} />
                <span>Open Full Profile</span>
              </button>
              <button
                type="button"
                className="action-outline"
                style={{ opacity: 0.88, cursor: 'default' }}
                disabled
              >
                <MessageCircle size={15} />
                <span>Live Chat</span>
              </button>
            </div>
          ) : null
        )}

        {extraSection}
      </div>
    </aside>
  );
}
