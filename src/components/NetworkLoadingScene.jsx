import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Gauge, Radio, Wifi, WifiOff } from 'lucide-react';
import { useAmphoreus } from '../context/AmphoreusContext';
import AmphoreusLogo from './AmphoreusLogo';

function buildHarmonicPath(phase, amplitude, cycles, yMid = 56, width = 760, steps = 48) {
  const parts = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const x = t * width;
    const envelope = Math.sin(t * Math.PI);
    const y =
      yMid +
      Math.sin(t * Math.PI * 2 * cycles - phase) * amplitude * envelope +
      Math.cos(t * Math.PI * 4 * cycles - phase * 1.4) * (amplitude * 0.28) * envelope;
    parts.push(`${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`);
  }
  return parts.join(' ');
}

export default function NetworkLoadingScene() {
  const {
    networkTelemetry,
    hydrationState,
    networkSceneOpen,
    dismissNetworkScene,
    firebaseEnabled,
  } = useAmphoreus();

  const [assetsReady, setAssetsReady] = useState(
    () => typeof document === 'undefined' || document.readyState === 'complete'
  );
  const [visualPct, setVisualPct] = useState(8);
  const [allowSkip, setAllowSkip] = useState(false);
  const [exiting, setExiting] = useState(false);

  const primaryWaveRef = useRef(null);
  const secondaryWaveRef = useRef(null);
  const echoWaveRef = useRef(null);

  const latestRef = useRef({
    networkTelemetry,
    hydrationState,
    assetsReady,
    exiting,
    firebaseEnabled,
  });

  useEffect(() => {
    latestRef.current = {
      networkTelemetry,
      hydrationState,
      assetsReady,
      exiting,
      firebaseEnabled,
    };
  }, [networkTelemetry, hydrationState, assetsReady, exiting, firebaseEnabled]);

  // Real font & DOM asset readiness check
  useEffect(() => {
    let active = true;
    const markAssets = () => {
      if (active) setAssetsReady(true);
    };

    const fontPromise =
      typeof document !== 'undefined' && document.fonts?.ready
        ? document.fonts.ready.catch(() => {})
        : Promise.resolve();

    fontPromise.then(() => {
      if (typeof document === 'undefined' || document.readyState === 'complete') {
        markAssets();
      } else {
        window.addEventListener('load', markAssets, { once: true });
      }
    });

    const fallbackAssetTimer = window.setTimeout(markAssets, 1600);
    return () => {
      active = false;
      window.clearTimeout(fallbackAssetTimer);
      window.removeEventListener('load', markAssets);
    };
  }, []);

  // Main network-calibrated waveform + readiness progression loop
  useEffect(() => {
    if (!networkSceneOpen) return undefined;

    let rafId = null;
    let exitTimer = null;
    let lastTs = performance.now();
    const mountedAt = lastTs;
    let progress = 8;
    let phase = 0;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const skipTimer = window.setTimeout(() => {
      setAllowSkip(true);
    }, 1700);

    const beginExit = () => {
      if (latestRef.current.exiting) return;
      setExiting(true);
      exitTimer = window.setTimeout(() => {
        dismissNetworkScene();
      }, 360);
    };

    const step = (now) => {
      const dt = Math.min(0.05, Math.max(0.008, (now - lastTs) / 1000));
      lastTs = now;
      const elapsedMs = now - mountedAt;
      const snap = latestRef.current;
      const tel = snap.networkTelemetry;
      const hyd = snap.hydrationState;

      // Update live harmonic SVG waveform paths via DOM refs (zero React re-renders per frame)
      const speedFactor = tel?.speedFactor ?? 1;
      const ampScale = tel?.amplitudeFactor ?? 1;
      const waveVelocity = prefersReducedMotion ? 0.5 : 2.1 * (tel?.waveSpeedFactor ?? speedFactor);
      phase += dt * waveVelocity;

      const cyclesPrimary = tel?.tierKey === 'fiber' ? 3.2 : tel?.tierKey === '2g' ? 1.5 : 2.3;
      const ampPrimary = (tel?.online === false ? 5 : 16 * ampScale);

      if (primaryWaveRef.current) {
        primaryWaveRef.current.setAttribute('d', buildHarmonicPath(phase, ampPrimary, cyclesPrimary, 56));
      }
      if (secondaryWaveRef.current) {
        secondaryWaveRef.current.setAttribute(
          'd',
          buildHarmonicPath(phase * 0.72 + 1.15, ampPrimary * 0.62, cyclesPrimary * 1.35, 56)
        );
      }
      if (echoWaveRef.current) {
        echoWaveRef.current.setAttribute(
          'd',
          buildHarmonicPath(phase * 0.48 + 2.4, ampPrimary * 0.36, cyclesPrimary * 0.85, 56)
        );
      }

      // Compute true readiness target from network link + assets + Firestore hydration
      const netShare = tel?.probeSource === 'live-probe' ? 22 : 15;
      const assetShare = snap.assetsReady ? 20 : Math.min(18, (elapsedMs / 900) * 18);
      const streamRatio = hyd.totalStreams > 0 ? hyd.hydratedCount / hyd.totalStreams : 1;
      const firestoreShare = snap.firebaseEnabled ? streamRatio * 58 : 58;
      const timedGraceReady = elapsedMs >= (tel?.maxWaitMs ?? 5600);

      let targetPct = Math.min(100, netShare + assetShare + firestoreShare);
      const allReady = (hyd.bridgeReady && snap.assetsReady) || timedGraceReady;

      if (allReady && elapsedMs >= (tel?.minSceneMs ?? 700)) {
        targetPct = 100;
      } else if (!allReady) {
        targetPct = Math.min(94, targetPct);
      }

      const lerpRate = prefersReducedMotion ? 10 : 3.2 * Math.max(0.55, speedFactor);
      progress = progress + (targetPct - progress) * Math.min(1, dt * lerpRate);
      if (Math.abs(targetPct - progress) < 0.35) progress = targetPct;

      setVisualPct(Math.round(progress));

      if (allReady && elapsedMs >= (tel?.minSceneMs ?? 700) && progress >= 99) {
        beginExit();
        return;
      }

      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.clearTimeout(skipTimer);
      if (exitTimer) window.clearTimeout(exitTimer);
    };
  }, [networkSceneOpen, dismissNetworkScene]);

  if (!networkSceneOpen) return null;

  const isOnline = networkTelemetry?.online !== false;
  const accent = networkTelemetry?.accentVar || 'var(--accent-cobalt)';
  const orbitSec = `${networkTelemetry?.orbitSeconds || 18}s`;
  const streamPct = hydrationState.totalStreams
    ? Math.round((hydrationState.hydratedCount / hydrationState.totalStreams) * 100)
    : 100;

  return (
    <div
      className={`loading-scene-veil ${exiting ? 'is-exiting' : ''}`}
      role="status"
      aria-live="polite"
      aria-label="Memuat Amphoreus Universe sesuai kecepatan jaringan"
      style={{ '--scene-accent': accent, '--scene-orbit-dur': orbitSec }}
    >
      <div className="loading-scene-inner wrap">
        <div className="loading-scene-top">
          <div className="loading-speed-pill">
            <span className={`pulse-beacon ${isOnline ? '' : 'offline'}`} aria-hidden="true" />
            {isOnline ? <Wifi size={13} aria-hidden="true" /> : <WifiOff size={13} aria-hidden="true" />}
            <span className="mono">{networkTelemetry?.effectiveLabel || 'CALIBRATING'}</span>
            <span className="loading-sep" aria-hidden="true" />
            <span className="mono">{networkTelemetry?.downlinkLabel || '0.0 Mbps'}</span>
            <span className="loading-sep" aria-hidden="true" />
            <span className="mono">{networkTelemetry?.rttMs ?? 0} ms</span>
          </div>

          {allowSkip && (
            <button
              type="button"
              className="loading-skip-btn"
              onClick={() => {
                setExiting(true);
                window.setTimeout(dismissNetworkScene, 280);
              }}
            >
              <span>Masuk Sekarang</span>
              <ArrowRight size={13} aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="loading-scene-center">
          <div className="loading-astrolabe" aria-hidden="true">
            <svg className="loading-ring-outer" viewBox="0 0 180 180">
              <circle cx="90" cy="90" r="84" fill="none" stroke="var(--rule-hairline)" strokeWidth="1" />
              <circle cx="90" cy="6" r="3" fill={accent} />
            </svg>
            <svg className="loading-ring-mid" viewBox="0 0 180 180">
              <circle cx="90" cy="90" r="68" fill="none" stroke="var(--rule-strong)" strokeWidth="1.2" />
              <circle cx="158" cy="90" r="2.4" fill="var(--accent-bronze)" />
              <circle cx="22" cy="90" r="2.4" fill="var(--accent-cobalt)" />
            </svg>
            <svg className="loading-ring-inner" viewBox="0 0 180 180">
              <circle cx="90" cy="90" r="50" fill="none" stroke={accent} strokeOpacity="0.45" strokeWidth="1" />
            </svg>
            <div className="loading-crest-core">
              <AmphoreusLogo size={46} showText={false} />
            </div>
          </div>

          <span className="kicker" style={{ marginTop: '24px', color: accent }}>
            <Gauge size={13} aria-hidden="true" />
            <span>{networkTelemetry?.tierTitle || 'Mengukur Koneksi'}</span>
          </span>

          <h1 className="loading-scene-title">Amphoreus Universe</h1>
          <p className="loading-scene-desc">
            {networkTelemetry?.statusHeadline}
          </p>

          <div className="loading-wave-frame" aria-hidden="true">
            <svg viewBox="0 0 760 112" preserveAspectRatio="none" className="loading-wave-svg">
              <line x1="0" y1="56" x2="760" y2="56" stroke="var(--rule-hairline)" strokeWidth="1" />
              <path ref={echoWaveRef} fill="none" stroke="var(--rule-strong)" strokeWidth="1" />
              <path ref={secondaryWaveRef} fill="none" stroke="var(--accent-cobalt)" strokeOpacity="0.55" strokeWidth="1.4" />
              <path ref={primaryWaveRef} fill="none" stroke={accent} strokeWidth="2.1" strokeLinecap="round" />
            </svg>
          </div>

          <div className="loading-progress-wrap">
            <div className="loading-progress-track">
              <div
                className="loading-progress-fill"
                style={{ width: `${Math.min(100, Math.max(4, visualPct))}%`, background: accent }}
              />
            </div>
            <div className="loading-progress-meta mono">
              <span>SYNCHRONIZATION PROGRESS</span>
              <span style={{ color: accent, fontWeight: 700 }}>{visualPct}%</span>
            </div>
          </div>
        </div>

        <div className="loading-stage-rail">
          <div className="loading-stage-cell">
            <span className="loading-stage-label mono">01 · NETWORK PROBE</span>
            <strong className="loading-stage-val mono">
              {networkTelemetry?.downlinkLabel || 'Calibrating'} · {networkTelemetry?.rttMs ?? 0} ms
            </strong>
          </div>

          <div className="loading-stage-cell">
            <span className="loading-stage-label mono">02 · SANCTUM ASSETS</span>
            <strong className="loading-stage-val mono">
              {assetsReady ? 'Typography & Emblem Ready' : 'Loading Font & Crest...'}
            </strong>
          </div>

          <div className="loading-stage-cell">
            <span className="loading-stage-label mono">03 · FIRESTORE STREAM</span>
            <strong className="loading-stage-val mono" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
              <Radio size={12} color={accent} aria-hidden="true" />
              <span>
                {firebaseEnabled
                  ? `${hydrationState.hydratedCount}/${hydrationState.totalStreams} Streams (${streamPct}%)`
                  : 'Preview Ready (100%)'}
              </span>
            </strong>
          </div>
        </div>
      </div>
    </div>
  );
}
