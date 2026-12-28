import { useEffect, useId, useMemo, useRef } from 'react';
import { getAvatarFrameClass, getAvatarFrameMeta } from '../utils/coinShopHelpers';
import { mountRealisticCosmeticCanvas } from '../utils/realisticVfxEngine';
import useReducedMotionPref from '../utils/useReducedMotionPref';

function resolveFrameTheme(frameClass = '', frameId = '') {
  if (frameClass.includes('avatar-frame-kny') || frameId.includes('kny')) return 'kny';
  if (frameClass.includes('avatar-frame-api') || frameId.includes('api')) return 'api';
  if (frameClass.includes('avatar-frame-galaksi') || frameId.includes('galaksi')) return 'galaksi';
  if (frameClass.includes('avatar-frame-soul') || frameId.includes('soul')) return 'soul';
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
 * Discord-style Avatar + Volumetric / Genuine Anime Decoration wrapper.
 * Renders real blackbody corona (api), inclined accretion halo (galaksi),
 * spectral caustic vortex (soul), or tight Discord-style Tanjiro Nichirin katana
 * fire-slash overlay (kny).
 */
export default function CosmeticAvatar({
  member = null,
  frameId = '',
  src = '',
  alt = 'Citizen',
  size = 40,
  borderWidth,
  className = '',
  statusDot = null,
}) {
  const uid = useId();
  const canvasRef = useRef(null);
  const reducedMotion = useReducedMotionPref();
  const resolvedSrc = src || member?.avatar || '';
  const explicitFrame = frameId ? getAvatarFrameMeta(frameId) : null;
  const frameClass = explicitFrame ? explicitFrame.cssClass : getAvatarFrameClass(member);
  const theme = resolveFrameTheme(frameClass, explicitFrame?.id || member?.equippedFrameId || '');
  const isShaderRing = theme === 'api' || theme === 'galaksi' || theme === 'soul';
  const isAnimeRing = theme === 'kny';
  const seed = useMemo(() => seedFromUid(uid), [uid]);

  const numericSize = typeof size === 'number' ? size : parseFloat(size) || 40;
  const sizePx = typeof size === 'number' ? `${size}px` : size;
  const imgStyle = {
    width: sizePx,
    height: sizePx,
    ...(borderWidth ? { borderWidth } : {}),
  };

  useEffect(() => {
    if (!isShaderRing || !canvasRef.current) return undefined;
    return mountRealisticCosmeticCanvas(canvasRef.current, {
      theme,
      surfaceKind: 'ring',
      compact: numericSize <= 46,
      seed,
    });
  }, [isShaderRing, theme, numericSize, seed]);

  return (
    <span
      className={`cosmetic-avatar-wrap ${theme ? `has-deco-${theme}` : ''} ${className}`}
      style={{ width: sizePx, height: sizePx }}
    >
      {resolvedSrc ? (
        <img
          src={resolvedSrc}
          alt={alt}
          className={`avatar-circle ${frameClass}`}
          style={imgStyle}
        />
      ) : (
        <span
          className={`admin-operator-fallback ${frameClass}`}
          style={{
            ...imgStyle,
            fontSize: typeof size === 'number' ? `${Math.max(0.8, size * 0.025)}rem` : '1rem',
          }}
        >
          {(alt || 'C').charAt(0).toUpperCase()}
        </span>
      )}

      {isShaderRing && (
        <canvas
          ref={canvasRef}
          className={`cosmetic-avatar-deco deco-${theme}`}
          aria-hidden="true"
        />
      )}

      {isAnimeRing && (
        <span className="cosmetic-avatar-deco-media deco-kny" aria-hidden="true">
          <img
            src={
              reducedMotion
                ? '/cosmetics/kny/kny-avatar-frame-still.webp'
                : '/cosmetics/kny/kny-avatar-frame.webp'
            }
            alt=""
            className="cosmetic-avatar-frame-img"
            loading="eager"
            decoding="async"
          />
        </span>
      )}

      {statusDot && <span className="avatar-status-corner">{statusDot}</span>}
    </span>
  );
}
