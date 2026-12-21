const PROBE_ASSET_PATH = '/amphoreus-logo.png';
const FALLBACK_ASSET_BYTES = 12549;

export function getBrowserConnectionApi() {
  if (typeof navigator === 'undefined') return null;
  return navigator.connection || navigator.mozConnection || navigator.webkitConnection || null;
}

function readNavigationTimingHints() {
  if (typeof performance === 'undefined' || typeof performance.getEntriesByType !== 'function') {
    return null;
  }
  const nav = performance.getEntriesByType('navigation')?.[0];
  if (!nav) return null;
  const rttHint = nav.responseStart > nav.requestStart ? Math.round(nav.responseStart - nav.requestStart) : null;
  const transferBytes = Number(nav.transferSize || nav.encodedBodySize || 0);
  const transferMs = nav.responseEnd > nav.responseStart ? nav.responseEnd - nav.responseStart : 0;
  let mbpsHint = null;
  if (transferBytes > 1024 && transferMs > 8) {
    mbpsHint = Number(((transferBytes * 8) / (transferMs / 1000) / 1_000_000).toFixed(2));
  }
  return { rttHint, mbpsHint };
}

export function buildNetworkTelemetry({
  online = typeof navigator !== 'undefined' ? navigator.onLine !== false : true,
  measuredMbps = null,
  measuredRttMs = null,
} = {}) {
  const conn = getBrowserConnectionApi();
  const navHint = readNavigationTimingHints();
  const saveData = Boolean(conn?.saveData);

  if (!online) {
    return {
      online: false,
      saveData,
      effectiveType: 'offline',
      tierKey: 'offline',
      effectiveLabel: 'OFFLINE LINK',
      tierTitle: 'Mode Cache Offline',
      statusHeadline: 'Koneksi jaringan terputus. Memuat arsip lokal dan menunggu sinyal kembali...',
      downlinkMbps: 0,
      downlinkLabel: '0.0 Mbps',
      rttMs: 0,
      signalBars: 0,
      latencyGrade: 'OFFLINE',
      speedFactor: 0.28,
      orbitSeconds: 42,
      waveSpeedFactor: 0.35,
      amplitudeFactor: 0.45,
      accentVar: 'var(--accent-terracotta)',
      minSceneMs: 900,
      maxWaitMs: 2400,
      probeSource: 'navigator',
      measuredAt: new Date().toISOString(),
    };
  }

  const connDownlink = typeof conn?.downlink === 'number' && conn.downlink > 0 ? conn.downlink : null;
  const connRtt = typeof conn?.rtt === 'number' && conn.rtt > 0 ? conn.rtt : null;
  const rawEffective = String(conn?.effectiveType || '').toLowerCase();

  let effectiveRtt = measuredRttMs ?? connRtt ?? navHint?.rttHint ?? 48;
  if (connRtt && measuredRttMs) {
    effectiveRtt = Math.round(measuredRttMs * 0.65 + connRtt * 0.35);
  }

  let effectiveMbps = measuredMbps ?? connDownlink ?? navHint?.mbpsHint ?? 12;
  if (connDownlink && measuredMbps) {
    // Respect DevTools / cellular caps when browser reports throttling
    effectiveMbps = Number(Math.min(Math.max(measuredMbps, connDownlink * 0.45), Math.max(connDownlink * 1.4, 2)).toFixed(2));
  }
  if (rawEffective === 'slow-2g') effectiveMbps = Math.min(effectiveMbps, 0.15);
  if (rawEffective === '2g') effectiveMbps = Math.min(effectiveMbps, 0.45);
  if (rawEffective === '3g') effectiveMbps = Math.min(effectiveMbps, 1.8);

  effectiveMbps = Math.max(0.05, Math.min(250, Number(effectiveMbps.toFixed(2))));
  effectiveRtt = Math.max(1, Math.round(effectiveRtt));

  let tierKey = '4g';
  let effectiveLabel = '4G CELESTIAL';
  let tierTitle = 'Koneksi Stabil 4G';
  let statusHeadline = 'Menyelaraskan aliran aset visual dan koleksi MongoDB secara realtime.';
  let signalBars = 3;
  let speedFactor = 1.05;
  let orbitSeconds = 18;
  let waveSpeedFactor = 1.05;
  let amplitudeFactor = 1.0;
  let accentVar = 'var(--accent-cobalt)';
  let minSceneMs = 950;

  if ((effectiveMbps >= 8 && effectiveRtt <= 85 && !saveData && rawEffective !== '3g' && rawEffective !== '2g' && rawEffective !== 'slow-2g')) {
    tierKey = 'fiber';
    effectiveLabel = 'FIBER OPTIC';
    tierTitle = 'Jaringan Berkecepatan Tinggi';
    statusHeadline = 'Koneksi sangat cepat terdeteksi. Menyelaraskan jembatan MongoDB pada kecepatan penuh.';
    signalBars = 4;
    speedFactor = 1.55;
    orbitSeconds = 11.5;
    waveSpeedFactor = 1.6;
    amplitudeFactor = 0.85;
    accentVar = 'var(--accent-laurel)';
    minSceneMs = 680;
  } else if (effectiveMbps < 0.5 || effectiveRtt > 500 || rawEffective === '2g' || rawEffective === 'slow-2g' || saveData) {
    tierKey = '2g';
    effectiveLabel = rawEffective === 'slow-2g' ? 'SLOW-2G SHIELD' : '2G LOW BANDWIDTH';
    tierTitle = 'Mode Hemat Bandwidth';
    statusHeadline = 'Jaringan lambat terdeteksi. Mengalibrasi pemuatan aset ringan & paket MongoDB bertahap.';
    signalBars = 1;
    speedFactor = 0.38;
    orbitSeconds = 38;
    waveSpeedFactor = 0.42;
    amplitudeFactor = 1.45;
    accentVar = 'var(--accent-terracotta)';
    minSceneMs = 1900;
  } else if (effectiveMbps < 2.2 || effectiveRtt > 180 || rawEffective === '3g') {
    tierKey = '3g';
    effectiveLabel = '3G CALIBRATING';
    tierTitle = 'Jaringan Menengah (3G)';
    statusHeadline = 'Menyeimbangkan tempo sinkronisasi aset dan aliran realtime agar tetap responsif.';
    signalBars = 2;
    speedFactor = 0.62;
    orbitSeconds = 27;
    waveSpeedFactor = 0.68;
    amplitudeFactor = 1.25;
    accentVar = 'var(--accent-bronze)';
    minSceneMs = 1450;
  }

  const latencyGrade = effectiveRtt <= 85 ? 'OPTIMAL' : effectiveRtt <= 180 ? 'STABLE' : 'ELEVATED';

  return {
    online: true,
    saveData,
    effectiveType: rawEffective || (tierKey === 'fiber' ? '4g' : tierKey),
    tierKey,
    effectiveLabel,
    tierTitle,
    statusHeadline,
    downlinkMbps: effectiveMbps,
    downlinkLabel: `${effectiveMbps >= 10 ? effectiveMbps.toFixed(1) : effectiveMbps.toFixed(2)} Mbps`,
    rttMs: effectiveRtt,
    signalBars,
    latencyGrade,
    speedFactor,
    orbitSeconds,
    waveSpeedFactor,
    amplitudeFactor,
    accentVar,
    minSceneMs,
    maxWaitMs: 5600,
    probeSource: measuredMbps !== null ? 'live-probe' : connDownlink !== null ? 'navigator' : 'timing-api',
    measuredAt: new Date().toISOString(),
  };
}

export async function measureLiveNetworkSpeed() {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return buildNetworkTelemetry({ online: false });
  }

  if (typeof fetch !== 'function' || typeof performance === 'undefined') {
    return buildNetworkTelemetry();
  }

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 4200);
  const start = performance.now();

  try {
    const res = await fetch(`${PROBE_ASSET_PATH}?netprobe=${Date.now()}`, {
      cache: 'no-store',
      signal: controller.signal,
    });
    const ttfbMs = Math.max(1, performance.now() - start);
    const bodyStart = performance.now();
    const buffer = await res.arrayBuffer();
    const bodyTransferMs = Math.max(0.2, performance.now() - bodyStart);
    const totalMs = Math.max(1, performance.now() - start);
    window.clearTimeout(timer);

    const bytes = buffer.byteLength || Number(res.headers.get('content-length')) || FALLBACK_ASSET_BYTES;
    const conn = getBrowserConnectionApi();
    const rawEffective = String(conn?.effectiveType || '').toLowerCase();
    const isExplicitSlowLink = rawEffective === 'slow-2g' || rawEffective === '2g' || rawEffective === '3g';

    // Tiny 12KB probe files finish body transfer in < 14ms on fast links even when WAN handshake/TTFB is ~60ms;
    // avoid misclassifying fast broadband/Wi-Fi as 1 Mbps 3G due to TTFB overhead alone.
    let measuredMbps;
    if (totalMs <= 6 || (bodyTransferMs <= 14 && ttfbMs <= 140 && !isExplicitSlowLink)) {
      if (typeof conn?.downlink === 'number' && conn.downlink > 0) {
        measuredMbps = conn.downlink;
      } else {
        measuredMbps = ttfbMs <= 45 ? 42.0 : ttfbMs <= 95 ? 18.5 : 10.4;
      }
    } else {
      const effectiveSeconds = Math.max(0.01, (bodyTransferMs > 18 ? bodyTransferMs : totalMs) / 1000);
      measuredMbps = Number(((bytes * 8) / effectiveSeconds / 1_000_000).toFixed(2));
    }

    return buildNetworkTelemetry({
      online: true,
      measuredMbps,
      measuredRttMs: Math.round(ttfbMs),
    });
  } catch {
    window.clearTimeout(timer);
    return buildNetworkTelemetry({
      online: typeof navigator !== 'undefined' ? navigator.onLine !== false : true,
    });
  }
}
