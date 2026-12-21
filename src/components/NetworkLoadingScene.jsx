import { useEffect, useRef, useState } from 'react';
import { Activity, ArrowRight, CheckCircle2, Gauge, Layers, Radio, RefreshCw, WifiOff } from 'lucide-react';
import { useAmphoreus } from '../context/AmphoreusContext';
import AmphoreusLogo from './AmphoreusLogo';

function SignalStrengthBars({ level = 3, online = true, accent = 'var(--accent-cobalt)' }) {
  if (!online) {
    return (
      <span className="loading-signal-offline" aria-hidden="true">
        <WifiOff size={16} />
      </span>
    );
  }
  const activeCount = Math.max(0, Math.min(4, Number(level) || 0));
  return (
    <span className="loading-signal-bars" aria-hidden="true">
      {[1, 2, 3, 4].map((bar) => {
        const isLit = bar <= activeCount;
        return (
          <span
            key={bar}
            className={`loading-signal-bar ${isLit ? 'is-lit' : ''}`}
            style={{
              height: `${4 + bar * 3}px`,
              backgroundColor: isLit ? accent : 'var(--rule-strong)',
              animationDelay: `${bar * 0.14}s`,
            }}
          />
        );
      })}
    </span>
  );
}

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
    refreshNetworkTelemetry,
    databaseEnabled,
    theme,
  } = useAmphoreus();

  const [assetsReady, setAssetsReady] = useState(
    () => typeof document === 'undefined' || document.readyState === 'complete'
  );
  const [visualPct, setVisualPct] = useState(8);
  const [allowSkip, setAllowSkip] = useState(false);
  const [exiting, setExiting] = useState(false);
  const [probing, setProbing] = useState(false);

  const primaryWaveRef = useRef(null);
  const secondaryWaveRef = useRef(null);
  const echoWaveRef = useRef(null);

  const latestRef = useRef({
    networkTelemetry,
    hydrationState,
    assetsReady,
    exiting,
    databaseEnabled,
  });

  useEffect(() => {
    latestRef.current = {
      networkTelemetry,
      hydrationState,
      assetsReady,
      exiting,
      databaseEnabled,
    };
  }, [networkTelemetry, hydrationState, assetsReady, exiting, databaseEnabled]);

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

      // Compute true readiness target from network link + assets + MongoDB hydration
      const netShare = tel?.probeSource === 'live-probe' ? 22 : 15;
      const assetShare = snap.assetsReady ? 20 : Math.min(18, (elapsedMs / 900) * 18);
      const streamRatio = hyd.totalStreams > 0 ? hyd.hydratedCount / hyd.totalStreams : 1;
      const dbShare = snap.databaseEnabled ? streamRatio * 58 : 58;
      const timedGraceReady = elapsedMs >= (tel?.maxWaitMs ?? 5600);

      let targetPct = Math.min(100, netShare + assetShare + dbShare);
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
  const signalBars = networkTelemetry?.signalBars ?? (isOnline ? 3 : 0);
  const downlinkMbps = Number(networkTelemetry?.downlinkMbps ?? 0);
  const bandwidthFillPct = isOnline ? Math.min(100, Math.max(8, Math.round((downlinkMbps / 25) * 100))) : 0;
  const latencyGrade = networkTelemetry?.latencyGrade || (isOnline ? 'STABLE' : 'OFFLINE');
  const latencyColor =
    latencyGrade === 'OPTIMAL'
      ? 'var(--accent-laurel)'
      : latencyGrade === 'STABLE'
        ? 'var(--accent-bronze)'
        : 'var(--accent-terracotta)';
  const probeLabel = !isOnline
    ? 'LOCAL ARCHIVE'
    : networkTelemetry?.probeSource === 'live-probe'
      ? 'HTTP LIVE PROBE'
      : networkTelemetry?.probeSource === 'navigator'
        ? 'DEVICE LINK API'
        : 'TIMING ESTIMATE';

  const handleManualReprobe = async () => {
    if (probing || typeof refreshNetworkTelemetry !== 'function') return;
    setProbing(true);
    try {
      await refreshNetworkTelemetry();
    } finally {
      window.setTimeout(() => setProbing(false), 320);
    }
  };

  const totalStreams = Math.max(1, Number(hydrationState.totalStreams) || 7);
  const hydratedCount = Math.min(totalStreams, Math.max(0, Number(hydrationState.hydratedCount) || 0));
  const streamPct = Math.round((hydratedCount / totalStreams) * 100);
  const probeDone = !isOnline || networkTelemetry?.probeSource === 'live-probe' || visualPct >= 28;
  const streamDone = !databaseEnabled || hydratedCount >= totalStreams;
  const themeLabel = theme === 'dark' ? 'Eclipse Night' : 'Sunlit Travertine';

  return (
    <div
      className={`loading-scene-veil ${exiting ? 'is-exiting' : ''}`}
      role="status"
      aria-live="polite"
      aria-label="Memuat Amphoreus Universe sesuai kecepatan jaringan"
      style={{ '--scene-accent': accent, '--scene-orbit-dur': orbitSec }}
    >
      <div className="loading-scene-inner wrap">
        <header className="loading-masthead" aria-label="Telemetri Koneksi Realtime">
          <div className="loading-masthead-brand">
            <SignalStrengthBars level={signalBars} online={isOnline} accent={accent} />
            <div className="loading-masthead-identity">
              <span className="loading-masthead-kicker mono">
                <span className={`pulse-beacon ${isOnline ? '' : 'offline'}`} aria-hidden="true" />
                <span>{isOnline ? 'REALTIME LINK TELEMETRY' : 'OFFLINE LINK DETECTED'}</span>
              </span>
              <strong className="loading-masthead-tier mono" style={{ color: accent }}>
                {networkTelemetry?.effectiveLabel || 'CALIBRATING'}
              </strong>
            </div>
          </div>

          <div className="loading-masthead-metrics">
            <div className="loading-metric-cell">
              <span className="loading-metric-label mono">BANDWIDTH</span>
              <div className="loading-metric-val-row">
                <strong className="loading-metric-val mono">
                  {networkTelemetry?.downlinkLabel || '0.0 Mbps'}
                </strong>
                <span className="loading-metric-meter" aria-hidden="true">
                  <span
                    className="loading-metric-meter-fill"
                    style={{ width: `${bandwidthFillPct}%`, backgroundColor: accent }}
                  />
                </span>
              </div>
            </div>

            <div className="loading-metric-cell">
              <span className="loading-metric-label mono">LATENCY RTT</span>
              <div className="loading-metric-val-row">
                <strong className="loading-metric-val mono">
                  {networkTelemetry?.rttMs ?? 0} ms
                </strong>
                <span className="loading-metric-tag mono" style={{ color: latencyColor }}>
                  {latencyGrade}
                </span>
              </div>
            </div>

            <div className="loading-metric-cell">
              <span className="loading-metric-label mono">SIGNAL ENGINE</span>
              <div className="loading-metric-val-row">
                <strong className="loading-metric-val mono">{probeLabel}</strong>
              </div>
            </div>
          </div>

          <div className="loading-masthead-actions">
            <button
              type="button"
              className={`loading-probe-btn ${probing ? 'is-probing' : ''}`}
              onClick={handleManualReprobe}
              disabled={probing}
              aria-label="Uji ulang kecepatan jaringan"
              title="Ukur ulang kecepatan jaringan"
            >
              <RefreshCw size={12} aria-hidden="true" className="loading-probe-icon" />
              <span>{probing ? 'Mengukur...' : 'Uji Ulang'}</span>
            </button>

            {allowSkip && (
              <button
                type="button"
                className="loading-skip-btn"
                onClick={() => {
                  setExiting(true);
                  window.setTimeout(dismissNetworkScene, 280);
                }}
              >
                <span>Masuk</span>
                <ArrowRight size={13} aria-hidden="true" />
              </button>
            )}
          </div>
        </header>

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

        <footer className="loading-pipeline" aria-label="Tahapan Kalibrasi Sistem">
          <div className={`loading-pipe-step ${probeDone ? 'is-done' : 'is-active'}`}>
            <div className="loading-pipe-track" aria-hidden="true">
              <div
                className="loading-pipe-track-fill"
                style={{
                  width: probeDone ? '100%' : '52%',
                  backgroundColor: probeDone ? accent : 'var(--rule-strong)',
                }}
              />
            </div>
            <div className="loading-pipe-head">
              <span className="loading-pipe-index mono">01 · LINK CALIBRATION</span>
              <span
                className={`loading-pipe-status mono ${probeDone ? 'is-complete' : ''}`}
                style={probeDone ? { color: accent } : undefined}
              >
                {probeDone ? <CheckCircle2 size={11} aria-hidden="true" /> : <Activity size={11} aria-hidden="true" />}
                <span>{!isOnline ? 'OFFLINE' : probeDone ? 'TERKALIBRASI' : 'MENGUKUR'}</span>
              </span>
            </div>
            <strong className="loading-pipe-title">
              Tempo {Number(networkTelemetry?.speedFactor ?? 1).toFixed(2)}x · Orbit {networkTelemetry?.orbitSeconds || 18}s
            </strong>
            <span className="loading-pipe-sub mono">
              {isOnline ? `Animasi & prefetch disesuaikan ke ${networkTelemetry?.effectiveLabel || 'jaringan'}` : 'Menggunakan arsip lokal sementara'}
            </span>
          </div>

          <div className={`loading-pipe-step ${assetsReady ? 'is-done' : 'is-active'}`}>
            <div className="loading-pipe-track" aria-hidden="true">
              <div
                className="loading-pipe-track-fill"
                style={{
                  width: assetsReady ? '100%' : `${Math.max(25, Math.min(82, visualPct))}%`,
                  backgroundColor: assetsReady ? accent : 'var(--rule-strong)',
                }}
              />
            </div>
            <div className="loading-pipe-head">
              <span className="loading-pipe-index mono">02 · SANCTUM ASSETS</span>
              <span
                className={`loading-pipe-status mono ${assetsReady ? 'is-complete' : ''}`}
                style={assetsReady ? { color: accent } : undefined}
              >
                {assetsReady ? <CheckCircle2 size={11} aria-hidden="true" /> : <Layers size={11} aria-hidden="true" />}
                <span>{assetsReady ? 'SIAP' : 'MEMUAT'}</span>
              </span>
            </div>
            <strong className="loading-pipe-title">
              {assetsReady ? 'Tipografi & Lambang Terpasang' : 'Menyiapkan Font & Emblem...'}
            </strong>
            <span className="loading-pipe-sub mono">
              Tema aktif: {themeLabel} · Dual Palette Ready
            </span>
          </div>

          <div className={`loading-pipe-step ${streamDone ? 'is-done' : 'is-active'}`}>
            <div className="loading-pipe-track" aria-hidden="true">
              <div
                className="loading-pipe-track-fill"
                style={{
                  width: `${databaseEnabled ? streamPct : 100}%`,
                  backgroundColor: accent,
                }}
              />
            </div>
            <div className="loading-pipe-head">
              <span className="loading-pipe-index mono">03 · MONGODB STREAM</span>
              <span
                className={`loading-pipe-status mono ${streamDone ? 'is-complete' : ''}`}
                style={{ color: accent }}
              >
                {streamDone ? <CheckCircle2 size={11} aria-hidden="true" /> : <Radio size={11} aria-hidden="true" />}
                <span>{databaseEnabled ? `${streamPct}%` : 'LOCAL 100%'}</span>
              </span>
            </div>
            <strong className="loading-pipe-title">
              {databaseEnabled ? `${hydratedCount} / ${totalStreams} Koleksi Tersinkron` : 'Mode Preview Lokal Aktif'}
            </strong>
            <div className="loading-stream-pips" aria-hidden="true">
              {Array.from({ length: totalStreams }).map((_, idx) => {
                const lit = !databaseEnabled || idx < hydratedCount;
                return (
                  <span
                    key={idx}
                    className={`loading-stream-pip ${lit ? 'is-lit' : ''}`}
                    style={lit ? { backgroundColor: accent } : undefined}
                  />
                );
              })}
            </div>
          </div>
        </footer>
      </div>
    </div>
  );
}
