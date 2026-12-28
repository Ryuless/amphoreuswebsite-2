import { useEffect, useMemo, useState } from 'react';
import { Check, Eye, RotateCcw, Sparkles, Store, X } from 'lucide-react';
import {
  AVATAR_FRAMES,
  COSMETIC_GROUPS,
  DRAWER_THEMES,
  LEADERBOARD_BANNERS,
  NAME_EFFECTS,
  PROFILE_BANNERS,
  formatCosmeticTagLine,
  getLeaderboardBannerClass,
  getNameEffectClass,
  getProfileBannerClass,
  handleInteractiveBannerPointerMove,
} from '../utils/coinShopHelpers';
import BannerEffectLayer from './BannerEffectLayer';
import CitizenDrawerContent from './CitizenDrawerContent';
import CosmeticAvatar from './CosmeticAvatar';
import ModalPortal from './ModalPortal';
import ReputationBadge from './ReputationBadge';
import TierBadge, { GodBadge } from './TierBadge';
import TitleChip from './TitleChip';
import { UserStatusDot } from './UserStatusDot';

const COSMETIC_CATALOG_MAP = {
  frames: AVATAR_FRAMES,
  profile_banners: PROFILE_BANNERS,
  leaderboard_banners: LEADERBOARD_BANNERS,
  name_effects: NAME_EFFECTS,
  drawer_themes: DRAWER_THEMES,
};

function buildInitialDraft(member) {
  return {
    favoriteGame: member?.favoriteGame || '',
    bio: member?.bio || '',
    equippedTitleId: member?.equippedTitleId || '',
    equippedFrameId: member?.equippedFrameId || '',
    equippedProfileBannerId: member?.equippedProfileBannerId || '',
    equippedLeaderboardBannerId: member?.equippedLeaderboardBannerId || '',
    equippedNameEffectId: member?.equippedNameEffectId || '',
    equippedDrawerThemeId: member?.equippedDrawerThemeId || '',
  };
}

export default function EditProfileModal({
  member,
  standing = null,
  adventurer = null,
  combinedRank = 1,
  effectiveTier,
  hasGodBadge,
  memberStatus,
  memberRep = 0,
  staffRecord = null,
  unlockedTitleObjects = [],
  getTitleById,
  onSaveProfile,
  onOpenShop,
  onClose,
}) {
  const [draft, setDraft] = useState(() => buildInitialDraft(member));
  const [cosmeticTab, setCosmeticTab] = useState('frames');
  const [saving, setSaving] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key !== 'Escape') return;
      if (mobileDrawerOpen) {
        setMobileDrawerOpen(false);
        return;
      }
      if (!saving) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileDrawerOpen, onClose, saving]);

  const savedSnapshot = useMemo(() => buildInitialDraft(member), [member]);

  const hasChanges =
    draft.favoriteGame !== savedSnapshot.favoriteGame ||
    draft.bio !== savedSnapshot.bio ||
    draft.equippedTitleId !== savedSnapshot.equippedTitleId ||
    draft.equippedFrameId !== savedSnapshot.equippedFrameId ||
    draft.equippedProfileBannerId !== savedSnapshot.equippedProfileBannerId ||
    draft.equippedLeaderboardBannerId !== savedSnapshot.equippedLeaderboardBannerId ||
    draft.equippedNameEffectId !== savedSnapshot.equippedNameEffectId ||
    draft.equippedDrawerThemeId !== savedSnapshot.equippedDrawerThemeId;

  const previewMember = useMemo(
    () => ({
      ...member,
      tier: effectiveTier || member?.tier || 'Mortal',
      hasGodRole: Boolean(hasGodBadge),
      reputation: memberRep,
      favoriteGame: draft.favoriteGame.trim() || 'Amphoreus',
      bio: draft.bio,
      equippedTitleId: draft.equippedTitleId,
      equippedFrameId: draft.equippedFrameId,
      equippedProfileBannerId: draft.equippedProfileBannerId,
      equippedLeaderboardBannerId: draft.equippedLeaderboardBannerId,
      equippedNameEffectId: draft.equippedNameEffectId,
      equippedDrawerThemeId: draft.equippedDrawerThemeId,
    }),
    [member, effectiveTier, hasGodBadge, memberRep, draft]
  );

  const previewTitleObj = useMemo(() => {
    if (!draft.equippedTitleId) return null;
    return (
      unlockedTitleObjects.find((t) => t.id === draft.equippedTitleId) ||
      getTitleById?.(draft.equippedTitleId) ||
      null
    );
  }, [draft.equippedTitleId, unlockedTitleObjects, getTitleById]);

  const activeGroup = useMemo(
    () => COSMETIC_GROUPS.find((g) => g.id === cosmeticTab) || COSMETIC_GROUPS[0],
    [cosmeticTab]
  );

  const activeGroupCatalog = COSMETIC_CATALOG_MAP[activeGroup.id] || [];
  const activeOwnedIds = Array.isArray(member?.[activeGroup.unlockedField])
    ? member[activeGroup.unlockedField]
    : [];
  const unlockedCosmetics = activeGroupCatalog.filter((it) => activeOwnedIds.includes(it.id));
  const selectedCosId = draft[activeGroup.equippedField] || '';

  const handleReset = () => {
    setDraft(savedSnapshot);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saving) return;

    // Validate ownership strictly before persisting
    const unlockedTitleSet = new Set(Array.isArray(member?.unlockedTitles) ? member.unlockedTitles : []);
    const safeTitleId =
      draft.equippedTitleId && unlockedTitleSet.has(draft.equippedTitleId) ? draft.equippedTitleId : '';

    const patch = {
      favoriteGame: draft.favoriteGame.trim() || 'Amphoreus',
      bio: draft.bio.trim(),
      equippedTitleId: safeTitleId,
    };

    COSMETIC_GROUPS.forEach((grp) => {
      const candidate = String(draft[grp.equippedField] || '').trim();
      const allowed = new Set(Array.isArray(member?.[grp.unlockedField]) ? member[grp.unlockedField] : []);
      patch[grp.equippedField] = candidate && allowed.has(candidate) ? candidate : '';
    });

    setSaving(true);
    try {
      await onSaveProfile(member.discordId, patch);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalPortal>
      <div
        className="scrim-center"
        role="dialog"
        aria-modal="true"
        aria-label="Edit Citizen Profile"
        onClick={() => {
          if (!saving) onClose();
        }}
      >
        <div className="edit-profile-studio-shell" onClick={(e) => e.stopPropagation()}>
        <div
          className="center-sheet edit-profile-modal-sheet"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Modal Header */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '16px' }}>
            <div>
              <h2 style={{ fontSize: '1.9rem', lineHeight: 1.08 }}>
                Edit Profil, Title &amp; Kosmetik
              </h2>
              <p style={{ fontSize: '0.86rem', color: 'var(--ink-secondary)', marginTop: '6px' }}>
                Ubah identitas profil, Title aktif, serta seluruh slot kosmetik dengan pratinjau langsung sebelum menyimpan.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                if (!saving) onClose();
              }}
              aria-label="Tutup popup edit profil"
              style={{ padding: '4px', flexShrink: 0 }}
            >
              <X size={20} color="var(--ink-secondary)" />
            </button>
          </div>

          <form onSubmit={handleSubmit}>
            {/* LIVE FULL PREVIEW */}
            <div style={{ marginTop: '20px' }}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '10px',
                  flexWrap: 'wrap',
                  marginBottom: '10px',
                }}
              >
                <span
                  style={{
                    fontSize: '0.72rem',
                    fontWeight: 600,
                    letterSpacing: '0.07em',
                    textTransform: 'uppercase',
                    color: 'var(--ink-muted)',
                  }}
                >
                  Pratinjau Live (Citizen Drawer Aktif di Samping)
                </span>
                <button
                  type="button"
                  className="action-outline edit-profile-mobile-drawer-trigger"
                  style={{ padding: '6px 12px', fontSize: '0.75rem' }}
                  onClick={() => setMobileDrawerOpen(true)}
                >
                  <Eye size={13} />
                  <span>Pratinjau Citizen Drawer Penuh</span>
                </button>
              </div>

              <div className="cosmetic-stage-grid" style={{ gap: '16px' }}>
                {/* Profile Hero Live Preview */}
                <div
                  className={`cosmetic-stage-card ${getProfileBannerClass(previewMember)}`}
                  onMouseMove={handleInteractiveBannerPointerMove}
                  style={{ padding: '20px 22px' }}
                >
                  <BannerEffectLayer member={previewMember} surface="profile" />
                  <span
                    style={{
                      display: 'block',
                      fontSize: '0.68rem',
                      fontWeight: 600,
                      letterSpacing: '0.06em',
                      textTransform: 'uppercase',
                      color: 'var(--ink-muted)',
                      marginBottom: '12px',
                    }}
                  >
                    Tampilan Profil Utama
                  </span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                    <CosmeticAvatar
                      member={previewMember}
                      alt={previewMember.displayName}
                      size={60}
                      borderWidth="2px"
                      statusDot={<UserStatusDot status={memberStatus.status} size="lg" />}
                    />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                        <GodBadge hasGodRole={hasGodBadge} tier={effectiveTier} compact />
                        <TierBadge tier={effectiveTier} showRank />
                        {previewTitleObj && <TitleChip title={previewTitleObj} compact />}
                        <ReputationBadge reputation={memberRep} showScore={false} />
                        {staffRecord && (
                          <span style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>
                            {staffRecord.title}
                          </span>
                        )}
                      </div>
                      <strong
                        className={getNameEffectClass(previewMember)}
                        style={{ display: 'block', fontSize: '1.38rem', lineHeight: 1.15, marginTop: '5px' }}
                      >
                        {previewMember.displayName}
                      </strong>
                      <div style={{ fontSize: '0.75rem', color: 'var(--ink-muted)', marginTop: '4px' }}>
                        @{previewMember.username} · Primary Game: {previewMember.favoriteGame}
                      </div>
                    </div>
                  </div>
                  <p
                    style={{
                      marginTop: '14px',
                      paddingTop: '12px',
                      borderTop: '1px solid var(--rule-hairline)',
                      fontSize: '0.84rem',
                      lineHeight: 1.55,
                      color: 'var(--ink-secondary)',
                      fontStyle: draft.bio.trim() ? 'normal' : 'italic',
                    }}
                  >
                    {draft.bio.trim() || 'Belum ada bio atau motto profil.'}
                  </p>
                </div>

                {/* Leaderboard Row Live Preview */}
                <div
                  className="cosmetic-stage-card"
                  style={{ padding: '20px 22px', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}
                >
                  <span
                    style={{
                      display: 'block',
                      fontSize: '0.68rem',
                      fontWeight: 600,
                      letterSpacing: '0.06em',
                      textTransform: 'uppercase',
                      color: 'var(--ink-muted)',
                      marginBottom: '12px',
                    }}
                  >
                    Tampilan Baris Leaderboard
                  </span>
                  <div className={`cosmetic-lb-preview ${getLeaderboardBannerClass(previewMember)}`}>
                    <BannerEffectLayer member={previewMember} surface="leaderboard" compact />
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0, flex: 1 }}>
                      <span
                        className="mono"
                        style={{ fontSize: '1.08rem', fontWeight: 700, color: 'var(--accent-terracotta)' }}
                      >
                        #{String(combinedRank || 1).padStart(2, '0')}
                      </span>
                      <CosmeticAvatar
                        member={previewMember}
                        alt={previewMember.displayName}
                        size={38}
                        statusDot={<UserStatusDot status={memberStatus.status} size="sm" />}
                      />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                          <strong
                            className={getNameEffectClass(previewMember)}
                            style={{ fontSize: '0.95rem', lineHeight: 1.2 }}
                          >
                            {previewMember.displayName}
                          </strong>
                          {previewTitleObj && <TitleChip title={previewTitleObj} compact />}
                        </div>
                        <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>
                          @{previewMember.username} · LV {previewMember.level || 1}
                        </span>
                      </div>
                    </div>
                    <span
                      className="mono"
                      style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--accent-cobalt)' }}
                    >
                      {(previewMember.xp || 0).toLocaleString()} XP
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* SECTION 1: PROFILE IDENTITY & BIO */}
            <div style={{ marginTop: '24px', paddingTop: '20px', borderTop: '1px solid var(--rule-hairline)' }}>
              <span className="section-sublabel" style={{ color: 'var(--ink-primary)' }}>Identitas &amp; Bio</span>
              <div className="inline-form-grid" style={{ marginTop: '12px' }}>
                <div className="field-stack">
                  <label className="field-label" htmlFor="modal-prof-game">Primary Game</label>
                  <input
                    id="modal-prof-game"
                    className="field-line"
                    placeholder="Contoh: Honkai: Star Rail, Valorant, Minecraft"
                    maxLength={64}
                    value={draft.favoriteGame}
                    onChange={(e) => setDraft((prev) => ({ ...prev, favoriteGame: e.target.value }))}
                  />
                </div>
                <div className="field-stack">
                  <label className="field-label" htmlFor="modal-prof-bio">
                    Bio / Motto ({draft.bio.length}/220)
                  </label>
                  <input
                    id="modal-prof-bio"
                    className="field-line"
                    placeholder="Tulis bio atau motto singkat profil Anda..."
                    maxLength={220}
                    value={draft.bio}
                    onChange={(e) => setDraft((prev) => ({ ...prev, bio: e.target.value }))}
                  />
                </div>
              </div>
            </div>

            {/* SECTION 2: TITLE SWITCHER */}
            <div style={{ marginTop: '24px', paddingTop: '20px', borderTop: '1px solid var(--rule-hairline)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                <div>
                  <span className="section-sublabel" style={{ color: 'var(--ink-primary)' }}>
                    Title Aktif ({unlockedTitleObjects.length} Dimiliki)
                  </span>
                </div>
                <button
                  type="button"
                  className="action-subtle"
                  style={{ fontSize: '0.78rem' }}
                  onClick={() => {
                    onClose();
                    onOpenShop?.();
                  }}
                >
                  <Store size={13} />
                  <span>Cari Title di Shop</span>
                </button>
              </div>

              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '12px' }}>
                <button
                  type="button"
                  className={`stats-pill-btn ${!draft.equippedTitleId ? 'active' : ''}`}
                  onClick={() => setDraft((prev) => ({ ...prev, equippedTitleId: '' }))}
                >
                  Tanpa Title
                </button>

                {unlockedTitleObjects.map((t) => {
                  const active = draft.equippedTitleId === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      className={`stats-pill-btn ${active ? 'active' : ''}`}
                      onClick={() => setDraft((prev) => ({ ...prev, equippedTitleId: t.id }))}
                      style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                    >
                      {active && <Check size={13} aria-hidden="true" />}
                      <span>{t.name}</span>
                    </button>
                  );
                })}
              </div>

              {unlockedTitleObjects.length === 0 && (
                <p style={{ fontSize: '0.82rem', color: 'var(--ink-muted)', marginTop: '8px' }}>
                  Anda belum memiliki Title. Selesaikan syarat Adventurer Guild atau beli di Treasury Shop.
                </p>
              )}
            </div>

            {/* SECTION 3: COSMETICS CUSTOMIZER (5 SLOTS) */}
            <div style={{ marginTop: '24px', paddingTop: '20px', borderTop: '1px solid var(--rule-hairline)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '12px' }}>
                <div>
                  <span className="section-sublabel" style={{ color: 'var(--ink-primary)' }}>
                    Kosmetik Profil, Leaderboard &amp; Drawer
                  </span>
                </div>
                <button
                  type="button"
                  className="action-subtle"
                  style={{ fontSize: '0.78rem' }}
                  onClick={() => {
                    onClose();
                    onOpenShop?.();
                  }}
                >
                  <Sparkles size={13} />
                  <span>Treasury Shop</span>
                </button>
              </div>

              <div className="stats-pill-group" style={{ flexWrap: 'wrap', borderRadius: '14px', marginBottom: '14px' }}>
                {COSMETIC_GROUPS.map((grp) => {
                  const isTabActive = cosmeticTab === grp.id;
                  const shortLabels = {
                    frames: 'Border Profil',
                    profile_banners: 'Banner Profil',
                    leaderboard_banners: 'Banner Leaderboard',
                    name_effects: 'Efek Nama',
                    drawer_themes: 'Drawer Profil',
                  };
                  const hasPicked = Boolean(draft[grp.equippedField]);
                  return (
                    <button
                      key={grp.id}
                      type="button"
                      className={`stats-pill-btn ${isTabActive ? 'active' : ''}`}
                      onClick={() => setCosmeticTab(grp.id)}
                    >
                      {shortLabels[grp.id] || grp.title}
                      {hasPicked ? ' •' : ''}
                    </button>
                  );
                })}
              </div>

              <div className="stream-list">
                {/* Default / Unequip Row */}
                <button
                  type="button"
                  className="stream-row interactive"
                  onClick={() => setDraft((prev) => ({ ...prev, [activeGroup.equippedField]: '' }))}
                  style={{
                    width: '100%',
                    textAlign: 'left',
                    padding: '12px 10px',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '12px',
                    background: !selectedCosId
                      ? 'color-mix(in srgb, var(--accent-cobalt) 9%, transparent)'
                      : 'transparent',
                    borderRadius: '8px',
                  }}
                >
                  <div>
                    <strong style={{ fontSize: '0.94rem', display: 'block' }}>Default (Tanpa Kosmetik)</strong>
                    <span style={{ fontSize: '0.78rem', color: 'var(--ink-muted)' }}>
                      Tampilan bersih standar tanpa efek tambahan pada slot ini.
                    </span>
                  </div>
                  <span
                    className="mono"
                    style={{
                      fontSize: '0.74rem',
                      fontWeight: 700,
                      color: !selectedCosId ? 'var(--accent-laurel)' : 'var(--ink-muted)',
                    }}
                  >
                    {!selectedCosId ? 'DIPILIH' : 'PILIH'}
                  </span>
                </button>

                {unlockedCosmetics.length === 0 ? (
                  <p style={{ color: 'var(--ink-muted)', fontSize: '0.84rem', padding: '14px 4px' }}>
                    {activeGroup.emptyText} Kunjungi Treasury Shop untuk membuka kosmetik di slot ini.
                  </p>
                ) : (
                  unlockedCosmetics.map((cos) => {
                    const isPicked = selectedCosId === cos.id;
                    return (
                      <button
                        key={cos.id}
                        type="button"
                        className="stream-row interactive"
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            [activeGroup.equippedField]: isPicked ? '' : cos.id,
                          }))
                        }
                        style={{
                          width: '100%',
                          textAlign: 'left',
                          padding: '12px 10px',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: '14px',
                          background: isPicked
                            ? 'color-mix(in srgb, var(--accent-cobalt) 10%, transparent)'
                            : 'transparent',
                          borderRadius: '8px',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '14px', minWidth: 0, flex: 1 }}>
                          {cos.cosmeticKind === 'frame' && (
                            <CosmeticAvatar
                              frameId={cos.id}
                              src={member?.avatar || ''}
                              alt={cos.name}
                              size={40}
                            />
                          )}
                          {cos.cosmeticKind === 'profile_banner' && (
                            <span
                              className={`has-profile-banner ${cos.cssClass}`}
                              aria-hidden="true"
                              style={{
                                position: 'relative',
                                width: '72px',
                                height: '38px',
                                borderRadius: '7px',
                                border: '1px solid var(--rule-hairline)',
                                flexShrink: 0,
                                overflow: 'hidden',
                              }}
                            >
                              <BannerEffectLayer bannerId={cos.id} surface="profile" compact />
                            </span>
                          )}
                          {cos.cosmeticKind === 'leaderboard_banner' && (
                            <span
                              className={`cosmetic-lb-preview has-lb-banner ${cos.cssClass}`}
                              aria-hidden="true"
                              style={{
                                position: 'relative',
                                width: '72px',
                                height: '36px',
                                borderRadius: '7px',
                                padding: 0,
                                border: '1px solid var(--rule-hairline)',
                                flexShrink: 0,
                                overflow: 'hidden',
                              }}
                            >
                              <BannerEffectLayer bannerId={cos.id} surface="leaderboard" compact />
                            </span>
                          )}
                          {cos.cosmeticKind === 'name_effect' && (
                            <span
                              className={`has-name-fx ${cos.cssClass}`}
                              style={{
                                fontFamily: 'var(--font-display)',
                                fontSize: '1.25rem',
                                fontWeight: 700,
                                minWidth: '52px',
                                textAlign: 'center',
                                flexShrink: 0,
                              }}
                            >
                              Abc
                            </span>
                          )}
                          {cos.cosmeticKind === 'drawer_theme' && (
                            <span
                              className={`cosmetic-drawer-preview ${cos.cssClass}`}
                              aria-hidden="true"
                              style={{
                                width: '72px',
                                height: '38px',
                                borderRadius: '7px',
                                padding: 0,
                                display: 'block',
                                flexShrink: 0,
                              }}
                            >
                              <BannerEffectLayer bannerId={cos.id} surface="drawer" compact />
                            </span>
                          )}

                          <div style={{ minWidth: 0 }}>
                            <strong style={{ fontSize: '0.96rem', display: 'block' }}>{cos.name}</strong>
                            <div
                              style={{
                                fontSize: '0.75rem',
                                fontWeight: 600,
                                color: `color-mix(in srgb, ${cos.accent} 76%, var(--ink-secondary))`,
                                marginTop: '2px',
                              }}
                            >
                              {formatCosmeticTagLine(cos)}
                            </div>
                          </div>
                        </div>

                        <span
                          className="mono"
                          style={{
                            fontSize: '0.74rem',
                            fontWeight: 700,
                            flexShrink: 0,
                            color: isPicked ? 'var(--accent-laurel)' : 'var(--ink-muted)',
                          }}
                        >
                          {isPicked ? 'DIPILIH' : 'PILIH'}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            {/* FOOTER ACTIONS */}
            <div
              style={{
                marginTop: '22px',
                paddingTop: '16px',
                borderTop: '1px solid var(--rule-hairline)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '12px',
                flexWrap: 'wrap',
              }}
            >
              <div style={{ fontSize: '0.78rem', color: hasChanges ? 'var(--accent-bronze)' : 'var(--ink-muted)', fontWeight: hasChanges ? 600 : 400 }}>
                {hasChanges ? 'Ada perubahan yang belum disimpan.' : 'Pratinjau sesuai profil tersimpan.'}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                {hasChanges && (
                  <button type="button" className="action-subtle" onClick={handleReset} disabled={saving}>
                    <RotateCcw size={13} />
                    <span>Reset</span>
                  </button>
                )}
                <button
                  type="button"
                  className="action-outline"
                  disabled={saving}
                  onClick={onClose}
                >
                  <span>Batal</span>
                </button>
                <button
                  type="submit"
                  className="action-primary"
                  disabled={saving || !hasChanges}
                  style={{ opacity: saving || !hasChanges ? 0.56 : 1 }}
                >
                  <Check size={14} />
                  <span>{saving ? 'Menyimpan...' : 'Simpan Perubahan'}</span>
                </button>
              </div>
            </div>
          </form>
        </div>

        <CitizenDrawerContent
          isPreview
          isSideDock
          member={previewMember}
          standing={standing}
          adventurer={adventurer}
          titleObj={previewTitleObj}
          memberStatus={memberStatus}
          previewBadgeLabel={hasChanges ? 'BELUM DISIMPAN' : 'LIVE SYNC'}
          showBioPreview
        />
        </div>
      </div>

      {mobileDrawerOpen && (
        <ModalPortal>
          <div
            className="scrim-backdrop is-preview-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Pratinjau Penuh Citizen Drawer"
            onClick={() => setMobileDrawerOpen(false)}
          >
            <CitizenDrawerContent
              isPreview
              member={previewMember}
              standing={standing}
              adventurer={adventurer}
              titleObj={previewTitleObj}
              memberStatus={memberStatus}
              previewBadgeLabel={hasChanges ? 'BELUM DISIMPAN' : 'LIVE SYNC'}
              showBioPreview
              onClose={() => setMobileDrawerOpen(false)}
            />
          </div>
        </ModalPortal>
      )}
    </ModalPortal>
  );
}
