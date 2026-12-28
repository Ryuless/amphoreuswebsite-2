import { useEffect, useId, useMemo, useRef } from 'react';
import {
  getDrawerThemeMeta,
  getLeaderboardBannerMeta,
  getProfileBannerMeta,
} from '../utils/coinShopHelpers';
import { mountRealisticCosmeticCanvas } from '../utils/realisticVfxEngine';
import useReducedMotionPref from '../utils/useReducedMotionPref';

const KNY_BANNER_MEDIA = {
  kny_hinokami: {
    src: '/cosmetics/kny/kny-hinokami-banner.webp',
    stillSrc: '/cosmetics/kny/kny-hinokami-banner-still.webp',
  },
  kny_water: {
    src: '/cosmetics/kny/kny-water-dragon.webp',
    stillSrc: '/cosmetics/kny/kny-water-dragon-still.webp',
  },
  kny_wisteria: {
    src: '/cosmetics/kny/kny-wisteria-drawer.gif',
    stillSrc: '/cosmetics/kny/kny-wisteria-drawer-still.webp',
  },
};

function resolveBannerTheme(member, bannerId, surface) {
  const resolveByMeta = (id) => {
    if (surface === 'leaderboard') return getLeaderboardBannerMeta(id);
    if (surface === 'drawer') return getDrawerThemeMeta(id);
    return getProfileBannerMeta(id);
  };
  const mapThemeToEngine = (rawTheme) => {
    if (rawTheme !== 'kny') return rawTheme;
    if (surface === 'leaderboard') return 'kny_water';
    if (surface === 'drawer') return 'kny_wisteria';
    return 'kny_hinokami';
  };
  if (bannerId) {
    const meta = resolveByMeta(bannerId);
    if (meta?.theme) return mapThemeToEngine(meta.theme);
  }
  const equippedId =
    surface === 'leaderboard'
      ? member?.equippedLeaderboardBannerId
      : surface === 'drawer'
        ? member?.equippedDrawerThemeId
        : member?.equippedProfileBannerId;
  if (!equippedId) return '';
  const meta = resolveByMeta(equippedId);
  if (meta?.theme) return mapThemeToEngine(meta.theme);
  if (String(equippedId).includes('kny')) return mapThemeToEngine('kny');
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
 * Renders volumetric GPU shader backdrops for Api / Galaksi / Soul AND
 * mobile-safe animated WebP / GIF loops for Kimetsu no Yaiba cosmetics.
 */
export default function BannerEffectLayer({
  member = null,
  bannerId = '',
  surface = 'profile',
  compact = false,
}) {
  const uid = useId();
  const canvasRef = useRef(null);
  const reducedMotion = useReducedMotionPref();
  const theme = resolveBannerTheme(member, bannerId, surface);
  const isShaderTheme = theme === 'api' || theme === 'galaksi' || theme === 'soul';
  const knyMedia = KNY_BANNER_MEDIA[theme] || null;
  const seed = useMemo(() => seedFromUid(uid), [uid]);

  useEffect(() => {
    if (!isShaderTheme || !canvasRef.current) return undefined;
    return mountRealisticCosmeticCanvas(canvasRef.current, {
      theme,
      surfaceKind: 'banner',
      compact,
      seed,
    });
  }, [isShaderTheme, theme, compact, seed]);

  if (!isShaderTheme && !knyMedia) return null;

  if (knyMedia) {
    return (
      <div
        className={`cosmetic-fx-layer cosmetic-anime-layer fx-${theme} ${surface === 'drawer' ? 'is-drawer' : ''} ${compact ? 'is-compact' : ''}`}
        aria-hidden="true"
      >
        <img
          src={reducedMotion ? knyMedia.stillSrc : knyMedia.src}
          alt=""
          className="cosmetic-anime-img"
          loading="eager"
          decoding="async"
        />
        <span className="cosmetic-anime-scrim" />
        <span className="cosmetic-fx-vignette" />
      </div>
    );
  }

  return (
    <div
      className={`cosmetic-fx-layer fx-${theme} ${surface === 'drawer' ? 'is-drawer' : ''} ${compact ? 'is-compact' : ''}`}
      aria-hidden="true"
    >
      <canvas ref={canvasRef} className="cosmetic-fx-canvas" />
      <span className="cosmetic-fx-vignette" />
    </div>
  );
}
