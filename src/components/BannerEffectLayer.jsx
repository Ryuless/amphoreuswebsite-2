import { useEffect, useId, useMemo, useRef } from 'react';
import { getLeaderboardBannerMeta, getProfileBannerMeta } from '../utils/coinShopHelpers';
import { mountRealisticCosmeticCanvas } from '../utils/realisticVfxEngine';

function resolveBannerTheme(member, bannerId, surface) {
  if (bannerId) {
    const meta =
      surface === 'leaderboard'
        ? getLeaderboardBannerMeta(bannerId)
        : getProfileBannerMeta(bannerId);
    if (meta?.theme) return meta.theme;
  }
  const equippedId =
    surface === 'leaderboard'
      ? member?.equippedLeaderboardBannerId
      : member?.equippedProfileBannerId;
  if (!equippedId) return '';
  const meta =
    surface === 'leaderboard'
      ? getLeaderboardBannerMeta(equippedId)
      : getProfileBannerMeta(equippedId);
  if (meta?.theme) return meta.theme;
  if (String(equippedId).includes('api') || String(equippedId).includes('chrysos')) return 'api';
  if (String(equippedId).includes('galaksi') || String(equippedId).includes('observatory')) return 'galaksi';
  if (String(equippedId).includes('soul') || String(equippedId).includes('celestia')) return 'soul';
  return '';
}

function seedFromUid(uid) {
  let h = 2166136261;
  for (let i = 0; i < uid.length; i++) {
    h ^= uid.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 1000) / 1000;
}

/**
 * Photorealistic GPU volumetric shader + physics particle overlay for Profile & Leaderboard banners:
 * - api: domain-warped blackbody flames, billowing carbon soot & velocity-streaked cinders
 * - galaksi: inclined spiral accretion disk, dark cosmic dust lanes & multi-layer starlight
 * - soul: ridged caustic cold-plasma filaments, nocturnal mist & continuous spectral wisps
 */
export default function BannerEffectLayer({
  member = null,
  bannerId = '',
  surface = 'profile',
  compact = false,
}) {
  const uid = useId();
  const canvasRef = useRef(null);
  const theme = resolveBannerTheme(member, bannerId, surface);
  const isThemed = theme === 'api' || theme === 'galaksi' || theme === 'soul';
  const seed = useMemo(() => seedFromUid(uid), [uid]);

  useEffect(() => {
    if (!isThemed || !canvasRef.current) return undefined;
    return mountRealisticCosmeticCanvas(canvasRef.current, {
      theme,
      surfaceKind: 'banner',
      compact,
      seed,
    });
  }, [isThemed, theme, compact, seed]);

  if (!isThemed) return null;

  return (
    <div
      className={`cosmetic-fx-layer fx-${theme} ${compact ? 'is-compact' : ''}`}
      aria-hidden="true"
    >
      <canvas ref={canvasRef} className="cosmetic-fx-canvas" />
      <span className="cosmetic-fx-vignette" />
    </div>
  );
}
