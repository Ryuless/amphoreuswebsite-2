import { useEffect, useMemo, useRef, useState } from 'react';
import { Activity, CheckCircle2, Gauge, Layers, Radio, WifiOff } from 'lucide-react';
import { useAmphoreus } from '../context/AmphoreusContext';
import AmphoreusLogo from './AmphoreusLogo';

const EMPTY_MEDIA_PROGRESS = { loaded: 0, total: 0 };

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
    databaseEnabled,
    databaseError,
    theme,
  } = useAmphoreus();

  const dataTotalGroups = Math.max(1, Number(hydrationState.dataTotalGroups) || 6);
  const dataGroupsCount = Math.min(
    dataTotalGroups,
    Math.max(0, Number(hydrationState.dataGroupsCount ?? hydrationState.hydratedCount) || 0)
  );
  const oauthReady = hydrationState.oauthReady !== false;
  const dataReady =
    (!databaseEnabled || (Boolean(hydrationState.bridgeReady) && dataGroupsCount >= dataTotalGroups)) &&
    oauthReady;

  const [mediaProgress, setMediaProgress] = useState({ loaded: 0, total: 0 });
  const [webContentReady, setWebContentReady] = useState(false);
  const [visualPct, setVisualPct] = useState(2);
  const [exiting, setExiting] = useState(false);

  const effectiveWebContentReady = dataReady && webContentReady;
  const effectiveMediaProgress = useMemo(
    () => (dataReady ? mediaProgress : EMPTY_MEDIA_PROGRESS),
    [dataReady, mediaProgress]
  );

  const primaryWaveRef = useRef(null);
  const secondaryWaveRef = useRef(null);
  const echoWaveRef = useRef(null);

  const latestRef = useRef({
    networkTelemetry,
    hydrationState,
    dataGroupsCount,
    dataReady,
    webContentReady: effectiveWebContentReady,
    mediaProgress: effectiveMediaProgress,
    exiting,
    databaseEnabled,
  });

  useEffect(() => {
    latestRef.current = {
      networkTelemetry,
      hydrationState,
      dataGroupsCount,
      dataReady,
      webContentReady: effectiveWebContentReady,
      mediaProgress: effectiveMediaProgress,
      exiting,
      databaseEnabled,
    };
  }, [
    networkTelemetry,
    hydrationState,
    dataGroupsCount,
    dataReady,
    effectiveWebContentReady,
    effectiveMediaProgress,
    exiting,
    databaseEnabled,
  ]);

  // Step 7: Real DOM, fonts & rendered website images readiness (never settles until page content is loaded)
  useEffect(() => {
    if (!networkSceneOpen || !dataReady) return undefined;

    let cancelled = false;
    const cleanups = [];

    const waitNextFrame = () =>
      new Promise((resolve) => {
        const id = window.requestAnimationFrame(() => resolve());
        cleanups.push(() => window.cancelAnimationFrame(id));
      });

    const waitDocumentComplete = () =>
      new Promise((resolve) => {
        if (typeof document === 'undefined' || document.readyState === 'complete') {
          resolve();
          return;
        }
        const onLoad = () => resolve();
        window.addEventListener('load', onLoad, { once: true });
        cleanups.push(() => window.removeEventListener('load', onLoad));
      });

    const waitSingleImage = (img) =>
      new Promise((resolve) => {
        if (img.complete) {
          if (img.naturalWidth > 0 && typeof img.decode === 'function') {
            img.decode().catch(() => {}).finally(resolve);
          } else {
            resolve();
          }
          return;
        }
        let finished = false;
        let stuckTimer = null;
        const done = () => {
          if (finished) return;
          finished = true;
          if (stuckTimer) window.clearTimeout(stuckTimer);
          img.removeEventListener('load', onLoad);
          img.removeEventListener('error', onError);
          resolve();
        };
        const onLoad = () => {
          if (img.naturalWidth > 0 && typeof img.decode === 'function') {
            img.decode().catch(() => {}).finally(done);
          } else {
            done();
          }
        };
        const onError = () => done();
        img.addEventListener('load', onLoad, { once: true });
        img.addEventListener('error', onError, { once: true });
        // Safeguard only for an unresponsive external host silently dropping packets
        stuckTimer = window.setTimeout(done, 15000);
        cleanups.push(() => {
          if (stuckTimer) window.clearTimeout(stuckTimer);
          img.removeEventListener('load', onLoad);
          img.removeEventListener('error', onError);
        });
      });

    const verifyAllWebContent = async () => {
      await waitDocumentComplete();
      if (cancelled) return;

      if (typeof document !== 'undefined' && document.fonts?.ready) {
        await document.fonts.ready.catch(() => {});
      }
      if (cancelled) return;

      // Allow React 2 animation frames to mount fetched records (avatars, gallery, events)
      await waitNextFrame();
      if (cancelled) return;
      await waitNextFrame();
      if (cancelled) return;

      for (let pass = 0; pass < 3; pass += 1) {
        const allImgs = Array.from(document.images || []).filter((img) =>
          Boolean(img.currentSrc || img.getAttribute('src'))
        );

        if (allImgs.length === 0) {
          setMediaProgress({ loaded: 0, total: 0 });
          break;
        }

        let loadedCount = allImgs.filter((img) => img.complete).length;
        setMediaProgress({ loaded: loadedCount, total: allImgs.length });

        const incompleteImgs = allImgs.filter((img) => !img.complete);
        if (incompleteImgs.length === 0) {
          await Promise.all(allImgs.map((img) => waitSingleImage(img)));
          break;
        }

        await Promise.all(
          incompleteImgs.map((img) =>
            waitSingleImage(img).then(() => {
              if (cancelled) return;
              loadedCount += 1;
              setMediaProgress({
                loaded: Math.min(allImgs.length, loadedCount),
                total: allImgs.length,
              });
            })
          )
        );

        if (cancelled) return;
        await waitNextFrame();
      }

      if (!cancelled) {
        setWebContentReady(true);
      }
    };

    verifyAllWebContent();

    return () => {
      cancelled = true;
      cleanups.forEach((fn) => {
        try {
          fn();
        } catch {
          // Ignore
        }
      });
    };
  }, [networkSceneOpen, dataReady]);

  // Main network-calibrated waveform + strict realtime progress loop
  useEffect(() => {
    if (!networkSceneOpen) return undefined;

    let rafId = null;
    let exitTimer = null;
    let lastTs = performance.now();
    const mountedAt = lastTs;
    let reached100At = null;
    let progress = 2;
    let phase = 0;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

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

      // Update live harmonic SVG waveform paths via DOM refs (zero React re-renders per frame)
      const speedFactor = tel?.speedFactor ?? 1;
      const ampScale = tel?.amplitudeFactor ?? 1;
      const waveVelocity = prefersReducedMotion ? 0.5 : 2.1 * (tel?.waveSpeedFactor ?? speedFactor);
      phase += dt * waveVelocity;

      const cyclesPrimary = tel?.tierKey === 'fiber' ? 3.2 : tel?.tierKey === '2g' ? 1.5 : 2.3;
      const ampPrimary = tel?.online === false ? 5 : 16 * ampScale;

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

      // Compute realtime readiness strictly from the 6 data groups + Step 7 web content readiness
      const allReady = snap.dataReady && snap.webContentReady;
      let targetPct;

      if (allReady) {
        targetPct = 100;
      } else {
        const probeContrib = tel?.probeSource === 'live-probe' ? 3 : 1;
        const groupsContrib = (snap.dataGroupsCount / 7) * 84;
        const mediaRatio =
          snap.mediaProgress.total > 0 ? snap.mediaProgress.loaded / snap.mediaProgress.total : 0.25;
        const webContentContrib = snap.dataReady ? 6 + mediaRatio * 10 : 0;
        targetPct = Math.min(98, probeContrib + groupsContrib + webContentContrib);
      }

      const lerpRate = prefersReducedMotion ? 12 : 4.2 * Math.max(0.6, speedFactor);
      progress = progress + (targetPct - progress) * Math.min(1, dt * lerpRate);
      if (Math.abs(targetPct - progress) < 0.35) progress = targetPct;

      const displayPct = allReady ? Math.min(100, Math.round(progress)) : Math.min(98, Math.round(progress));
      setVisualPct(displayPct);

      if (allReady && displayPct >= 100) {
        if (reached100At === null) reached100At = now;
        if (elapsedMs >= (tel?.minSceneMs ?? 550) && now - reached100At >= 280) {
          beginExit();
          return;
        }
      } else {
        reached100At = null;
      }

      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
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

  const totalSteps = 7;
  const completedSteps = Math.min(totalSteps, dataGroupsCount + (effectiveWebContentReady ? 1 : 0));
  const isComplete = completedSteps >= totalSteps && visualPct >= 100;
  const themeLabel = theme === 'dark' ? 'Eclipse Night' : 'Sunlit Travertine';

  let stageKey = 'data';
  if (isComplete) {
    stageKey = 'ready';
  } else if (dataReady && !effectiveWebContentReady) {
    stageKey = 'assets';
  }

  const stageHeadline = `Menyiapkan data komunitas (${completedSteps}/${totalSteps})`;
  let stageDetail = 'Mengkalibrasi koneksi & menyinkronkan data komunitas secara realtime...';

  if (isComplete) {
    stageDetail =
      effectiveMediaProgress.total > 0
        ? `Seluruh data komunitas & ${effectiveMediaProgress.total} konten visual siap · ${themeLabel}`
        : `Seluruh data komunitas & konten website siap · ${themeLabel}`;
  } else if (!isOnline) {
    stageDetail = 'Koneksi jaringan terputus, menunggu sinyal untuk memuat data...';
  } else if (databaseError && !dataReady) {
    stageDetail = 'Gangguan koneksi server terdeteksi, menghubungkan ulang secara otomatis...';
  } else if (!dataReady) {
    stageDetail =
      hydrationState.nextPendingLabel || 'Menyinkronkan data komunitas secara realtime...';
  } else if (!effectiveWebContentReady) {
    stageDetail =
      effectiveMediaProgress.total > 0
        ? `Memuat font & konten visual website (${effectiveMediaProgress.loaded}/${effectiveMediaProgress.total})...`
        : 'Memverifikasi font dan kesiapan seluruh konten halaman...';
  }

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
              <span className="loading-masthead-kicker">
                <span className={`pulse-beacon ${isOnline ? '' : 'offline'}`} aria-hidden="true" />
                <span>{isOnline ? 'Realtime Link Telemetry' : 'Offline Link Detected'}</span>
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

          <span className="section-sublabel" style={{ marginTop: '24px', color: accent }}>
            <Gauge size={14} aria-hidden="true" />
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
              <span>Sinkronisasi Realtime</span>
              <span style={{ color: accent, fontWeight: 700 }}>{visualPct}%</span>
            </div>

            <div className="loading-live-stage">
              <div className="loading-live-stage-main">
                {stageKey === 'ready' ? (
                  <CheckCircle2 size={14} color={accent} aria-hidden="true" />
                ) : stageKey === 'assets' ? (
                  <Layers size={14} color={accent} aria-hidden="true" />
                ) : stageKey === 'data' ? (
                  <Radio size={14} color={accent} aria-hidden="true" />
                ) : (
                  <Activity size={14} color={accent} aria-hidden="true" />
                )}
                <span>{stageHeadline}</span>
              </div>
              <div className="loading-live-stage-sub">{stageDetail}</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
