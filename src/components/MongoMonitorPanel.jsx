import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDownUp,
  CheckCircle2,
  Clock,
  Cloud,
  Database,
  Globe,
  HardDrive,
  Layers,
  RefreshCw,
  RotateCcw,
  Server,
  Zap,
} from 'lucide-react';
import { useAmphoreus } from '../context/AmphoreusContext';
import { AnimatedNumber } from './MotionPrimitives';
import { formatShortDateLabel } from '../utils/activityStatsHelpers';

const JAKARTA_TZ = 'Asia/Jakarta';

function getWibDayKey(date = new Date()) {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: JAKARTA_TZ,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
  } catch {
    const wib = new Date(date.getTime() + 7 * 3600 * 1000);
    return wib.toISOString().slice(0, 10);
  }
}

function getWibHourKey(date = new Date()) {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: JAKARTA_TZ,
      hour: '2-digit',
      hour12: false,
    }).formatToParts(date);
    const hr = parts.find((p) => p.type === 'hour')?.value || '00';
    return hr === '24' ? '00' : hr.padStart(2, '0');
  } catch {
    const wib = new Date(date.getTime() + 7 * 3600 * 1000);
    return String(wib.getUTCHours()).padStart(2, '0');
  }
}

function shiftDayKey(dayKey, offsetDays) {
  const [y, m, d] = String(dayKey || '').split('-').map(Number);
  if (!y || !m || !d) return dayKey;
  const dt = new Date(Date.UTC(y, m - 1, d + offsetDays));
  return dt.toISOString().slice(0, 10);
}

function formatNumber(n) {
  return (Number(n) || 0).toLocaleString('id-ID');
}

function formatBytes(bytes) {
  const num = Number(bytes) || 0;
  if (num <= 0) return '0 B';
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
  if (num < 1024 * 1024 * 1024) return `${(num / (1024 * 1024)).toFixed(2)} MB`;
  return `${(num / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function formatUptime(seconds) {
  const s = Math.max(0, Math.floor(Number(seconds) || 0));
  const days = Math.floor(s / 86400);
  const hours = Math.floor((s % 86400) / 3600);
  const mins = Math.floor((s % 3600) / 60);
  if (days > 0) return `${days}h ${hours}j ${mins}m`;
  if (hours > 0) return `${hours}j ${mins}m`;
  return `${mins}m`;
}

function formatWibClock(isoStr) {
  if (!isoStr) return '--:--:--';
  const dt = new Date(isoStr);
  if (Number.isNaN(dt.getTime())) return '--:--:--';
  try {
    return `${new Intl.DateTimeFormat('en-GB', {
      timeZone: JAKARTA_TZ,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(dt)} WIB`;
  } catch {
    return dt.toISOString().slice(11, 19);
  }
}

function formatWibMinute(isoStr) {
  if (!isoStr) return '--:--';
  const dt = new Date(isoStr);
  if (Number.isNaN(dt.getTime())) return '--:--';
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: JAKARTA_TZ,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(dt);
  } catch {
    return dt.toISOString().slice(11, 16);
  }
}

const SLICE_PALETTE = [
  'var(--accent-cobalt)',
  'var(--accent-bronze)',
  'var(--accent-laurel)',
  'var(--accent-terracotta)',
  'var(--accent-amber)',
  'var(--ink-muted)',
];

function polarToXY(cx, cy, r, angleDeg) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function buildDonutArcPath(cx, cy, rOuter, rInner, startDeg, endDeg) {
  const p1 = polarToXY(cx, cy, rOuter, startDeg);
  const p2 = polarToXY(cx, cy, rOuter, endDeg);
  const p3 = polarToXY(cx, cy, rInner, endDeg);
  const p4 = polarToXY(cx, cy, rInner, startDeg);
  const largeArc = endDeg - startDeg > 180 ? 1 : 0;
  return [
    `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`,
    `A ${rOuter} ${rOuter} 0 ${largeArc} 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`,
    `L ${p3.x.toFixed(2)} ${p3.y.toFixed(2)}`,
    `A ${rInner} ${rInner} 0 ${largeArc} 0 ${p4.x.toFixed(2)} ${p4.y.toFixed(2)}`,
    'Z',
  ].join(' ');
}

function mergeMetricBuckets(webStats = {}, botStats = {}, sourceFilter = 'all') {
  const pickSources = [];
  if (sourceFilter === 'all' || sourceFilter === 'web') pickSources.push(webStats || {});
  if (sourceFilter === 'all' || sourceFilter === 'bot') pickSources.push(botStats || {});

  let readsTotal = 0;
  let writesTotal = 0;
  let errorsTotal = 0;
  const daily = {};
  const hourlyByDate = {};
  const byCollection = {};

  for (const src of pickSources) {
    readsTotal += Number(src.readsTotal || 0);
    writesTotal += Number(src.writesTotal || 0);
    errorsTotal += Number(src.errorsTotal || 0);

    for (const [dayKey, vals] of Object.entries(src.daily || {})) {
      if (!daily[dayKey]) daily[dayKey] = { reads: 0, writes: 0 };
      daily[dayKey].reads += Number(vals?.reads || 0);
      daily[dayKey].writes += Number(vals?.writes || 0);
    }

    for (const [dayKey, hours] of Object.entries(src.hourlyByDate || {})) {
      if (!hourlyByDate[dayKey]) hourlyByDate[dayKey] = {};
      for (const [hrKey, vals] of Object.entries(hours || {})) {
        if (!hourlyByDate[dayKey][hrKey]) hourlyByDate[dayKey][hrKey] = { reads: 0, writes: 0 };
        hourlyByDate[dayKey][hrKey].reads += Number(vals?.reads || 0);
        hourlyByDate[dayKey][hrKey].writes += Number(vals?.writes || 0);
      }
    }

    for (const [col, vals] of Object.entries(src.byCollection || {})) {
      if (!byCollection[col]) byCollection[col] = { reads: 0, writes: 0 };
      byCollection[col].reads += Number(vals?.reads || 0);
      byCollection[col].writes += Number(vals?.writes || 0);
    }
  }

  return {
    readsTotal,
    writesTotal,
    errorsTotal,
    daily,
    hourlyByDate,
    byCollection,
  };
}

export default function MongoMonitorPanel() {
  const {
    currentUser,
    databaseEnabled,
    liveSyncSource,
    dbMetrics,
    dbSnapshot,
    clientDbStats,
    refreshDbSnapshot,
    resetDbTelemetry,
  } = useAmphoreus();

  const [timeframe, setTimeframe] = useState('24h');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [hoveredIdx, setHoveredIdx] = useState(null);
  const [collectionView, setCollectionView] = useState('ops');
  const [hoveredColName, setHoveredColName] = useState(null);
  const [showAllCols, setShowAllCols] = useState(false);
  const [loadingSnapshot, setLoadingSnapshot] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);
  const [panelNotice, setPanelNotice] = useState(null);

  const isHighGod =
    currentUser?.tier === 'Primodial' || currentUser?.tier === 'Titan';

  const triggerManualRefresh = useCallback(async () => {
    setLoadingSnapshot(true);
    setPanelNotice(null);
    try {
      const snap = await refreshDbSnapshot();
      if (!snap && databaseEnabled) {
        setPanelNotice({
          tone: 'error',
          text: 'Gagal mengambil snapshot langsung dari /api/db. Pastikan Vercel / dev server dan MONGODB_URI aktif.',
        });
      }
    } finally {
      setLoadingSnapshot(false);
    }
  }, [refreshDbSnapshot, databaseEnabled]);

  useEffect(() => {
    let active = true;
    const syncNow = () => {
      refreshDbSnapshot()
        .catch(() => {})
        .finally(() => {
          if (active) setLoadingSnapshot(false);
        });
    };

    const initTimer = setTimeout(syncNow, 40);
    const intervalId = setInterval(syncNow, 15_000);
    return () => {
      active = false;
      clearTimeout(initTimer);
      clearInterval(intervalId);
    };
  }, [refreshDbSnapshot]);

  useEffect(() => {
    if (!confirmReset) return undefined;
    const t = setTimeout(() => setConfirmReset(false), 5000);
    return () => clearTimeout(t);
  }, [confirmReset]);

  const effectiveMetrics = useMemo(() => {
    if (dbSnapshot?.metrics) return dbSnapshot.metrics;
    return dbMetrics || { bot: {}, web: {}, recentOps: [], updatedAt: null };
  }, [dbSnapshot, dbMetrics]);

  const webStats = useMemo(() => effectiveMetrics.web || {}, [effectiveMetrics]);
  const botStats = useMemo(() => effectiveMetrics.bot || {}, [effectiveMetrics]);

  const combined = useMemo(
    () => mergeMetricBuckets(webStats, botStats, sourceFilter),
    [webStats, botStats, sourceFilter]
  );

  const todayKey = getWibDayKey();
  const currentHourKey = getWibHourKey();
  const todayBucket = combined.daily[todayKey] || { reads: 0, writes: 0 };
  const atlasCloud = dbSnapshot?.atlasCloud || null;

  const series = useMemo(() => {
    if (timeframe === '1h') {
      const pts = Array.isArray(atlasCloud?.series1h) ? atlasCloud.series1h : [];
      return pts.map((pt, idx) => {
        const hhmm = formatWibMinute(pt.timestamp);
        const showLabel = idx % 10 === 0 || idx === pts.length - 1;
        return {
          key: pt.timestamp || String(idx),
          label: showLabel ? hhmm : '',
          fullLabel: `${hhmm} WIB · Atlas Primary`,
          reads: Number(pt.readsPerSec || 0),
          writes: Number(pt.writesPerSec || 0),
          cmdPerSec: Number(pt.cmdPerSec || 0),
          connections: Number(pt.connections || 0),
          netInBps: Number(pt.netInBps || 0),
          netOutBps: Number(pt.netOutBps || 0),
          isRate: true,
          isCurrent: idx === pts.length - 1,
        };
      });
    }

    if (timeframe === '24h') {
      const todayHours = combined.hourlyByDate[todayKey] || {};
      return Array.from({ length: 24 }, (_, idx) => {
        const hrKey = String(idx).padStart(2, '0');
        const row = todayHours[hrKey] || { reads: 0, writes: 0 };
        return {
          key: hrKey,
          label: idx % 3 === 0 || idx === Number(currentHourKey) ? hrKey : '',
          fullLabel: `${hrKey}:00 WIB`,
          reads: Number(row.reads || 0),
          writes: Number(row.writes || 0),
          isRate: false,
          isCurrent: hrKey === currentHourKey,
        };
      });
    }

    const days = [];
    for (let offset = -6; offset <= 0; offset += 1) {
      const dKey = shiftDayKey(todayKey, offset);
      const row = combined.daily[dKey] || { reads: 0, writes: 0 };
      const lbl = formatShortDateLabel(dKey);
      days.push({
        key: dKey,
        label: typeof lbl === 'string' ? lbl : `${lbl.dayShort} ${lbl.dateShort}`,
        fullLabel: typeof lbl === 'string' ? dKey : `${lbl.dayShort}, ${lbl.dateShort}`,
        reads: Number(row.reads || 0),
        writes: Number(row.writes || 0),
        isRate: false,
        isCurrent: dKey === todayKey,
      });
    }
    return days;
  }, [timeframe, combined, todayKey, currentHourKey, atlasCloud]);

  const chartMax = useMemo(() => {
    let peak = timeframe === '1h' ? 1 : 4;
    for (const pt of series) {
      if (pt.reads > peak) peak = pt.reads;
      if (pt.writes > peak) peak = pt.writes;
    }
    return peak;
  }, [series, timeframe]);

  const activePoint = useMemo(() => {
    if (hoveredIdx !== null && series[hoveredIdx]) return series[hoveredIdx];
    const curr = series.find((p) => p.isCurrent);
    return curr || series[series.length - 1] || {
      fullLabel: '-',
      reads: 0,
      writes: 0,
      isRate: timeframe === '1h',
    };
  }, [hoveredIdx, series, timeframe]);

  const collectionRows = useMemo(() => {
    const snapMap = new Map();
    for (const item of dbSnapshot?.collections || []) {
      if (item?.name) snapMap.set(item.name, Number(item.count || 0));
    }

    const allNames = new Set([
      ...snapMap.keys(),
      ...Object.keys(combined.byCollection || {}),
    ]);

    return Array.from(allNames)
      .map((name) => {
        const opRow = combined.byCollection?.[name] || { reads: 0, writes: 0 };
        const reads = Number(opRow.reads || 0);
        const writes = Number(opRow.writes || 0);
        const totalOps = reads + writes;
        const docs = snapMap.has(name) ? snapMap.get(name) : null;
        return { name, reads, writes, totalOps, docs };
      })
      .sort((a, b) => b.totalOps - a.totalOps || (b.docs || 0) - (a.docs || 0));
  }, [dbSnapshot, combined]);

  const totalCollectionDocs = useMemo(() => {
    if (dbSnapshot?.dbStats?.objects !== undefined) {
      return Number(dbSnapshot.dbStats.objects || 0);
    }
    return collectionRows.reduce((sum, r) => sum + (r.docs || 0), 0);
  }, [dbSnapshot, collectionRows]);

  const collectionStats = useMemo(() => {
    const sumOps = collectionRows.reduce((s, r) => s + r.totalOps, 0);
    const sumDocs = collectionRows.reduce((s, r) => s + (r.docs || 0), 0);
    const maxOps = collectionRows.reduce((m, r) => (r.totalOps > m ? r.totalOps : m), 1);
    const maxDocs = collectionRows.reduce((m, r) => ((r.docs || 0) > m ? (r.docs || 0) : m), 1);
    const nonEmptyCount = collectionRows.filter((r) => (r.docs || 0) > 0).length;

    const topOpsCol = collectionRows[0] || null;
    const docsSorted = [...collectionRows].sort(
      (a, b) => (b.docs || 0) - (a.docs || 0) || b.totalOps - a.totalOps
    );
    const topDocsCol = docsSorted[0] || null;

    const opsShareSegments = [];
    if (sumOps > 0) {
      const top5 = collectionRows.slice(0, 5).filter((r) => r.totalOps > 0);
      top5.forEach((col, idx) => {
        opsShareSegments.push({
          name: col.name,
          ops: col.totalOps,
          pct: (col.totalOps / sumOps) * 100,
          color: SLICE_PALETTE[idx % SLICE_PALETTE.length],
        });
      });
      const restOps = collectionRows.slice(5).reduce((s, r) => s + r.totalOps, 0);
      if (restOps > 0) {
        opsShareSegments.push({
          name: 'Lainnya',
          ops: restOps,
          pct: (restOps / sumOps) * 100,
          color: 'var(--ink-muted)',
        });
      }
    }

    const docSlices = [];
    const nonEmptyDocs = docsSorted.filter((r) => (r.docs || 0) > 0);
    if (sumDocs > 0) {
      let angleCursor = 0;
      nonEmptyDocs.forEach((col, idx) => {
        const docsVal = col.docs || 0;
        const pct = (docsVal / sumDocs) * 100;
        const sweep = (docsVal / sumDocs) * 360;
        const startDeg = angleCursor;
        const endDeg = angleCursor + sweep;
        angleCursor = endDeg;
        docSlices.push({
          name: col.name,
          docs: docsVal,
          pct,
          startDeg,
          endDeg,
          sweep,
          color: SLICE_PALETTE[idx % SLICE_PALETTE.length],
        });
      });
    }

    return {
      sumOps,
      sumDocs,
      maxOps,
      maxDocs,
      nonEmptyCount,
      topOpsCol,
      topDocsCol,
      docsSorted,
      emptyCount: collectionRows.length - nonEmptyCount,
      opsShareSegments,
      docSlices,
    };
  }, [collectionRows]);

  const activeColRow = useMemo(() => {
    if (hoveredColName) {
      const hit = collectionRows.find((r) => r.name === hoveredColName);
      if (hit) return hit;
    }
    return collectionRows[0] || null;
  }, [hoveredColName, collectionRows]);

  const filteredRecentOps = useMemo(() => {
    const list = Array.isArray(effectiveMetrics.recentOps) ? effectiveMetrics.recentOps : [];
    const filtered = sourceFilter === 'all'
      ? list
      : list.filter((item) => item?.source === sourceFilter);
    return filtered.slice(0, 5);
  }, [effectiveMetrics, sourceFilter]);

  const opcounters = dbSnapshot?.serverStatus?.opcounters || null;
  const opcounterEntries = useMemo(() => {
    if (!opcounters) return [];
    return [
      { key: 'query', label: 'Query', value: Number(opcounters.query || 0) },
      { key: 'insert', label: 'Insert', value: Number(opcounters.insert || 0) },
      { key: 'update', label: 'Update', value: Number(opcounters.update || 0) },
      { key: 'delete', label: 'Delete', value: Number(opcounters.delete || 0) },
      { key: 'getmore', label: 'GetMore', value: Number(opcounters.getmore || 0) },
      { key: 'command', label: 'Command', value: Number(opcounters.command || 0) },
    ];
  }, [opcounters]);

  const handleReset = async () => {
    if (!confirmReset) {
      setConfirmReset(true);
      return;
    }
    setResetBusy(true);
    setPanelNotice(null);
    try {
      const ok = await resetDbTelemetry();
      setConfirmReset(false);
      if (ok) {
        setPanelNotice({
          tone: 'ok',
          text: 'Counter Read & Write aplikasi (Web & Bot) berhasil di-reset ke 0.',
        });
      } else {
        setPanelNotice({
          tone: 'error',
          text: 'Gagal mereset counter MongoDB. Periksa koneksi /api/db.',
        });
      }
    } finally {
      setResetBusy(false);
    }
  };

  // Chart SVG coordinates
  const svgW = 820;
  const svgH = 236;
  const padL = 44;
  const padR = 16;
  const padT = 18;
  const padB = 34;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;
  const slotW = plotW / Math.max(1, series.length);
  const barW = Math.max(3, Math.min(18, slotW * 0.34));
  const barGap = Math.max(1.5, Math.min(5, slotW * 0.08));

  const readWriteTotal = combined.readsTotal + combined.writesTotal;
  const writeRatioPct = readWriteTotal > 0
    ? ((combined.writesTotal / readWriteTotal) * 100).toFixed(1)
    : '0.0';
  const activeOpsSum = activePoint.reads + activePoint.writes;
  const activeWritePct = activeOpsSum > 0
    ? ((activePoint.writes / activeOpsSum) * 100).toFixed(1)
    : '0.0';

  return (
    <div className="dbmon-wrap">
      {/* Header & Controls */}
      <div className="dbmon-header">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <Database size={20} style={{ color: 'var(--accent-cobalt)' }} />
            <h2 style={{ fontSize: '2.15rem', margin: 0 }}>Monitor Database MongoDB</h2>
            <span className="stats-sync-pill">
              <span
                className="stats-legend-dot"
                style={{
                  background: liveSyncSource === 'mongodb' ? 'var(--accent-laurel)' : 'var(--accent-amber)',
                }}
              />
              {liveSyncSource === 'mongodb'
                ? `ATLAS LIVE · ${dbSnapshot?.pingMs ?? clientDbStats?.avgRttMs ?? '--'} MS`
                : 'PREVIEW MODE'}
            </span>
          </div>
          <p style={{ color: 'var(--ink-secondary)', marginTop: '8px', maxWidth: '68ch', lineHeight: 1.6 }}>
            Pantau trafik Read &amp; Write dari API Web dan Bot Discord secara non-rekursif (teragregasi di{' '}
            <code>system/dbMetrics</code>), digabungkan dengan ukuran storage, jumlah dokumen per koleksi, dan{' '}
            <code>opcounters</code> MongoDB Atlas.
          </p>
        </div>

        <div className="dbmon-controls">
          <div className="stats-pill-group" role="tablist" aria-label="Rentang waktu database">
            <button
              type="button"
              className={`stats-pill-btn${timeframe === '1h' ? ' active' : ''}`}
              disabled={!atlasCloud?.series1h?.length}
              title={
                atlasCloud?.series1h?.length
                  ? 'Grafik per menit langsung dari MongoDB Atlas Cloud'
                  : 'Aktif jika ATLAS_PUBLIC_KEY & ATLAS_PRIVATE_KEY terhubung'
              }
              onClick={() => {
                setTimeframe('1h');
                setHoveredIdx(null);
              }}
            >
              1 Jam (Atlas/mnt)
            </button>
            <button
              type="button"
              className={`stats-pill-btn${timeframe === '24h' ? ' active' : ''}`}
              onClick={() => {
                setTimeframe('24h');
                setHoveredIdx(null);
              }}
            >
              24 Jam (WIB)
            </button>
            <button
              type="button"
              className={`stats-pill-btn${timeframe === '7d' ? ' active' : ''}`}
              onClick={() => {
                setTimeframe('7d');
                setHoveredIdx(null);
              }}
            >
              7 Hari
            </button>
          </div>

          <div className="stats-pill-group is-subtle" role="tablist" aria-label="Filter sumber operasi">
            {[
              ['all', 'Semua'],
              ['web', 'Web API'],
              ['bot', 'Discord Bot'],
            ].map(([val, lbl]) => (
              <button
                key={val}
                type="button"
                className={`stats-pill-btn${sourceFilter === val ? ' active' : ''}`}
                onClick={() => setSourceFilter(val)}
              >
                {lbl}
              </button>
            ))}
          </div>

          <button
            type="button"
            className="action-outline"
            onClick={triggerManualRefresh}
            disabled={loadingSnapshot}
            style={{ padding: '7px 14px', fontSize: '0.78rem' }}
          >
            <RefreshCw size={14} className={loadingSnapshot ? 'spin-slow' : ''} />
            <span>{loadingSnapshot ? 'Menyinkronkan...' : 'Refresh Snapshot'}</span>
          </button>

          {isHighGod && (
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
              <button
                type="button"
                className="action-outline"
                onClick={handleReset}
                disabled={resetBusy}
                style={{
                  padding: '7px 14px',
                  fontSize: '0.78rem',
                  borderColor: confirmReset ? 'var(--accent-terracotta)' : undefined,
                  color: confirmReset ? 'var(--accent-terracotta)' : undefined,
                }}
              >
                <RotateCcw size={14} />
                <span>{resetBusy ? 'Mereset...' : confirmReset ? 'Konfirmasi Reset?' : 'Reset Counter'}</span>
              </button>
              {confirmReset && (
                <button
                  type="button"
                  className="action-subtle"
                  onClick={() => setConfirmReset(false)}
                  style={{ fontSize: '0.74rem' }}
                >
                  Batal
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {panelNotice && (
        <div
          className="dbmon-notice"
          style={{
            borderColor: panelNotice.tone === 'error' ? 'var(--accent-terracotta)' : 'var(--accent-laurel)',
            color: panelNotice.tone === 'error' ? 'var(--accent-terracotta)' : 'var(--accent-laurel)',
          }}
        >
          {panelNotice.tone === 'error' ? <AlertTriangle size={15} /> : <CheckCircle2 size={15} />}
          <span>{panelNotice.text}</span>
        </div>
      )}

      {/* 4 Architectural KPI Cells */}
      <div className="stats-kpi-grid" style={{ marginTop: '20px' }}>
        <div className="stats-kpi-cell">
          <div className="stats-kpi-head">
            <span className="field-label">
              <ArrowDownUp size={13} />
              Total Read ({sourceFilter === 'all' ? 'Web + Bot' : sourceFilter.toUpperCase()})
            </span>
          </div>
          <div className="stats-kpi-value" style={{ color: 'var(--accent-cobalt)' }}>
            <AnimatedNumber value={combined.readsTotal} />
          </div>
          <div className="stats-kpi-meta">
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <span className="stats-delta is-up">Hari ini +{formatNumber(todayBucket.reads)}</span>
            </div>
            <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>
              Web: {formatNumber(webStats.readsTotal)} · Bot: {formatNumber(botStats.readsTotal)}
            </span>
          </div>
        </div>

        <div className="stats-kpi-cell">
          <div className="stats-kpi-head">
            <span className="field-label">
              <Zap size={13} />
              Total Write &amp; Error
            </span>
          </div>
          <div className="stats-kpi-value" style={{ color: 'var(--accent-terracotta)' }}>
            <AnimatedNumber value={combined.writesTotal} />
          </div>
          <div className="stats-kpi-meta">
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <span className="stats-delta is-flat">Hari ini +{formatNumber(todayBucket.writes)}</span>
              <span className="mono" style={{ fontSize: '0.7rem', color: 'var(--ink-muted)' }}>
                W/Total: {writeRatioPct}%
              </span>
            </div>
            <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>
              Web: {formatNumber(webStats.writesTotal)} · Bot: {formatNumber(botStats.writesTotal)} · Err: {formatNumber(combined.errorsTotal)}
            </span>
          </div>
        </div>

        <div className="stats-kpi-cell">
          <div className="stats-kpi-head">
            <span className="field-label">
              <HardDrive size={13} />
              Storage &amp; Dokumen Atlas
            </span>
          </div>
          <div className="stats-kpi-value">
            <AnimatedNumber value={totalCollectionDocs} />
          </div>
          <div className="stats-kpi-meta">
            <span className="mono" style={{ fontSize: '0.74rem', color: 'var(--ink-secondary)' }}>
              Data {formatBytes(dbSnapshot?.dbStats?.dataSize)} · Alokasi {formatBytes(dbSnapshot?.dbStats?.storageSize)}
            </span>
            <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>
              {formatNumber(dbSnapshot?.dbStats?.collections || collectionRows.length)} koleksi ·{' '}
              {formatNumber(dbSnapshot?.dbStats?.indexes || 0)} index ({formatBytes(dbSnapshot?.dbStats?.indexSize)})
            </span>
          </div>
        </div>

        <div className="stats-kpi-cell">
          <div className="stats-kpi-head">
            <span className="field-label">
              <Server size={13} />
              Latensi &amp; Ping Cluster
            </span>
          </div>
          <div className="stats-kpi-value" style={{ color: 'var(--accent-laurel)' }}>
            {dbSnapshot?.pingMs !== undefined ? `${dbSnapshot.pingMs} ms` : `${clientDbStats?.lastRttMs || 0} ms`}
          </div>
          <div className="stats-kpi-meta">
            <span className="mono" style={{ fontSize: '0.74rem', color: 'var(--ink-secondary)' }}>
              Avg Web: {webStats.avgLatencyMs || 0} ms · Avg Bot: {botStats.avgLatencyMs || 0} ms
            </span>
            <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>
              {dbSnapshot?.serverStatus?.available
                ? `Koneksi: ${dbSnapshot.serverStatus.connections?.current ?? 0} aktif · v${dbSnapshot.serverStatus.version || '-'}`
                : dbSnapshot?.fetchedAt
                  ? `Snapshot ${formatWibClock(dbSnapshot.fetchedAt)}`
                  : 'Menunggu snapshot /api/db'}
            </span>
          </div>
        </div>
      </div>

      {/* Browser Session Telemetry Strip */}
      <div className="dbmon-session-bar">
        <div className="dbmon-session-left">
          <Activity size={14} style={{ color: 'var(--accent-cobalt)', flexShrink: 0 }} />
          <span className="field-label">Sesi Tab Browser Ini</span>
        </div>
        <div className="dbmon-session-metrics mono">
          <span>HTTP Call: <strong>{formatNumber(clientDbStats?.httpRequests)}</strong></span>
          <span>Read Batch: <strong style={{ color: 'var(--accent-cobalt)' }}>{formatNumber(clientDbStats?.sessionReads)}</strong></span>
          <span>Write: <strong style={{ color: 'var(--accent-terracotta)' }}>{formatNumber(clientDbStats?.sessionWrites)}</strong></span>
          <span>Last RTT: <strong>{clientDbStats?.lastRttMs || 0} ms</strong> (Avg {clientDbStats?.avgRttMs || 0} ms)</span>
          <span>Last Sync: <strong>{clientDbStats?.lastSyncAt ? formatWibClock(clientDbStats.lastSyncAt) : 'Belum sync'}</strong></span>
        </div>
      </div>

      {/* MongoDB Atlas Cloud Admin Telemetry */}
      {atlasCloud?.available ? (
        <div className="dbmon-atlas-shell">
          <div className="dbmon-atlas-head">
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <Cloud size={16} style={{ color: 'var(--accent-cobalt)' }} />
              <span className="field-label">MongoDB Atlas Cloud (Live Admin API)</span>
              <span className="dbmon-doc-pill mono">
                {atlasCloud.clusterName} · {atlasCloud.instanceSize} · {atlasCloud.region || 'AP'}
              </span>
              <span
                className="dbmon-doc-pill mono"
                style={{
                  color: atlasCloud.stateName === 'IDLE' || atlasCloud.stateName === 'HEALTHY'
                    ? 'var(--accent-laurel)'
                    : 'var(--accent-amber)',
                }}
              >
                {atlasCloud.stateName} · v{String(atlasCloud.mongoDBVersion || '').split('-')[0] || '-'}
              </span>
            </div>

            {atlasCloud.storageLimitBytes ? (() => {
              const usedBytes = atlasCloud.latest?.logicalSizeBytes || dbSnapshot?.dbStats?.storageSize || 0;
              const pct = Math.min(100, (usedBytes / atlasCloud.storageLimitBytes) * 100);
              return (
                <div className="dbmon-quota-wrap">
                  <div className="mono" style={{ fontSize: '0.7rem', color: 'var(--ink-secondary)' }}>
                    Kuota M0: <strong>{formatBytes(usedBytes)}</strong> / {formatBytes(atlasCloud.storageLimitBytes)} ({pct.toFixed(2)}%)
                  </div>
                  <div className="stats-bar-track" style={{ width: '160px' }}>
                    <div
                      className="stats-bar-fill"
                      style={{
                        width: `${Math.max(1.5, pct)}%`,
                        background: pct > 80 ? 'var(--accent-terracotta)' : 'var(--accent-cobalt)',
                      }}
                    />
                  </div>
                </div>
              );
            })() : null}
          </div>

          {atlasCloud.latest && (
            <div className="dbmon-atlas-grid">
              <div className="dbmon-opcounter-cell">
                <span className="field-label">Atlas Read Ops / dtk</span>
                <strong className="mono" style={{ fontSize: '1.15rem', color: 'var(--accent-cobalt)', display: 'block', marginTop: '4px' }}>
                  {atlasCloud.latest.readPerSec} /s
                </strong>
                <span className="mono" style={{ fontSize: '0.68rem', color: 'var(--ink-muted)' }}>
                  Query {atlasCloud.latest.queryPerSec}/s · GetMore {atlasCloud.latest.getmorePerSec}/s
                </span>
              </div>
              <div className="dbmon-opcounter-cell">
                <span className="field-label">Atlas Write Ops / dtk</span>
                <strong className="mono" style={{ fontSize: '1.15rem', color: 'var(--accent-terracotta)', display: 'block', marginTop: '4px' }}>
                  {atlasCloud.latest.writePerSec} /s
                </strong>
                <span className="mono" style={{ fontSize: '0.68rem', color: 'var(--ink-muted)' }}>
                  Ins {atlasCloud.latest.insertPerSec} · Upd {atlasCloud.latest.updatePerSec} · Del {atlasCloud.latest.deletePerSec}
                </span>
              </div>
              <div className="dbmon-opcounter-cell">
                <span className="field-label">Koneksi &amp; Request</span>
                <strong className="mono" style={{ fontSize: '1.15rem', color: 'var(--accent-laurel)', display: 'block', marginTop: '4px' }}>
                  {formatNumber(atlasCloud.latest.connections)} koneksi
                </strong>
                <span className="mono" style={{ fontSize: '0.68rem', color: 'var(--ink-muted)' }}>
                  {atlasCloud.latest.networkRequestsPerSec} req/s · Cmd {atlasCloud.latest.cmdPerSec}/s
                </span>
              </div>
              <div className="dbmon-opcounter-cell">
                <span className="field-label">
                  <Globe size={11} style={{ marginRight: '4px' }} />
                  Bandwidth Network
                </span>
                <strong className="mono" style={{ fontSize: '1.15rem', display: 'block', marginTop: '4px' }}>
                  {formatBytes(atlasCloud.latest.networkBytesOutPerSec)}/s
                </strong>
                <span className="mono" style={{ fontSize: '0.68rem', color: 'var(--ink-muted)' }}>
                  In {formatBytes(atlasCloud.latest.networkBytesInPerSec)}/s · Logikal {formatBytes(atlasCloud.latest.logicalSizeBytes)}
                </span>
              </div>
            </div>
          )}

          {Array.isArray(atlasCloud.replicaNodes) && atlasCloud.replicaNodes.length > 0 && (
            <div className="dbmon-nodes-strip">
              {atlasCloud.replicaNodes.map((node) => {
                const isPrimary = node.typeName === 'REPLICA_PRIMARY';
                return (
                  <span key={node.host} className="dbmon-node-chip mono">
                    <span
                      className="stats-legend-dot"
                      style={{ background: isPrimary ? 'var(--accent-laurel)' : 'var(--ink-muted)' }}
                    />
                    <span>{isPrimary ? 'PRIMARY' : 'SECONDARY'}</span>
                    <span style={{ color: 'var(--ink-muted)' }}>{node.host.split('.')[0]}</span>
                  </span>
                );
              })}
            </div>
          )}
        </div>
      ) : atlasCloud && !atlasCloud.available ? (
        <div className="dbmon-notice" style={{ marginTop: '14px' }}>
          <Cloud size={15} style={{ color: 'var(--ink-muted)', flexShrink: 0 }} />
          <span className="mono" style={{ fontSize: '0.76rem', color: 'var(--ink-secondary)' }}>
            Atlas Cloud Admin Metrics nonaktif: {atlasCloud.reason}. Tambahkan{' '}
            <code>ATLAS_PUBLIC_KEY</code> &amp; <code>ATLAS_PRIVATE_KEY</code> di Environment Variables server untuk metrik cluster langsung.
          </span>
        </div>
      ) : null}

      {/* Interactive Dual-Bar Chart */}
      <div className="stats-chart-shell" style={{ marginTop: '24px' }}>
        <div className="stats-readout-bar">
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <span className="stats-focus-chip">{activePoint.fullLabel}</span>
            <span className="mono" style={{ fontSize: '0.75rem', color: 'var(--ink-muted)' }}>
              {timeframe === '1h'
                ? 'Atlas Cloud Primary Ops/dtk (Granularitas 1 Menit)'
                : timeframe === '24h'
                  ? 'Distribusi Per Jam App (WIB)'
                  : 'Distribusi 7 Hari Terakhir App (WIB)'}
            </span>
          </div>

          <div className="stats-readout-metrics">
            <span className="stats-readout-item">
              <span className="stats-legend-dot is-read" />
              <span>
                Read: <strong>{activePoint.isRate ? `${activePoint.reads}/s` : formatNumber(activePoint.reads)}</strong>
              </span>
            </span>
            <span className="stats-readout-item">
              <span className="stats-legend-dot is-write" />
              <span>
                Write: <strong>{activePoint.isRate ? `${activePoint.writes}/s` : formatNumber(activePoint.writes)}</strong>
              </span>
            </span>
            {activePoint.isRate ? (
              <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>
                Conn: {activePoint.connections || 0} · Out: {formatBytes(activePoint.netOutBps || 0)}/s
              </span>
            ) : (
              <span className="mono" style={{ fontSize: '0.74rem', color: 'var(--ink-muted)' }}>
                Rasio Write: {activeWritePct}%
              </span>
            )}
          </div>
        </div>

        <div className="stats-svg-wrap">
          <svg
            viewBox={`0 0 ${svgW} ${svgH}`}
            className="stats-chart-svg"
            role="img"
            aria-label="Grafik operasi Read dan Write MongoDB"
            onMouseLeave={() => setHoveredIdx(null)}
          >
            {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
              const y = padT + plotH * (1 - ratio);
              const rawVal = chartMax * ratio;
              const val = timeframe === '1h' && chartMax < 8 ? Number(rawVal.toFixed(1)) : Math.round(rawVal);
              return (
                <g key={ratio}>
                  <line
                    x1={padL}
                    y1={y}
                    x2={svgW - padR}
                    y2={y}
                    stroke="var(--rule-hairline)"
                    strokeWidth={ratio === 0 ? 1.2 : 1}
                  />
                  <text
                    x={padL - 8}
                    y={y + 3}
                    textAnchor="end"
                    fill="var(--ink-muted)"
                    fontSize="10"
                    fontFamily="var(--font-mono)"
                  >
                    {val}
                  </text>
                </g>
              );
            })}

            {series.map((pt, idx) => {
              const cx = padL + idx * slotW + slotW / 2;
              const readH = pt.reads > 0 ? Math.max(3, (pt.reads / chartMax) * plotH) : 0;
              const writeH = pt.writes > 0 ? Math.max(3, (pt.writes / chartMax) * plotH) : 0;
              const rx = cx - barGap / 2 - barW;
              const wx = cx + barGap / 2;
              const ry = padT + plotH - readH;
              const wy = padT + plotH - writeH;
              const isFocus = hoveredIdx === idx || (hoveredIdx === null && pt.isCurrent);

              return (
                <g
                  key={pt.key}
                  style={{ cursor: 'pointer' }}
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onFocus={() => setHoveredIdx(idx)}
                >
                  <rect
                    x={padL + idx * slotW}
                    y={padT}
                    width={slotW}
                    height={plotH + padB}
                    fill={isFocus ? 'var(--surface-nav-capsule)' : 'transparent'}
                    opacity={isFocus ? 0.45 : 0}
                    rx="4"
                  />

                  <rect
                    x={rx}
                    y={readH > 0 ? ry : padT + plotH - 1}
                    width={barW}
                    height={readH > 0 ? readH : 1}
                    rx="2"
                    className="stats-bar-rect"
                    fill="var(--accent-cobalt)"
                    opacity={readH > 0 ? (isFocus ? 1 : 0.78) : 0.2}
                  />

                  <rect
                    x={wx}
                    y={writeH > 0 ? wy : padT + plotH - 1}
                    width={barW}
                    height={writeH > 0 ? writeH : 1}
                    rx="2"
                    className="stats-bar-rect"
                    fill="var(--accent-terracotta)"
                    opacity={writeH > 0 ? (isFocus ? 1 : 0.82) : 0.2}
                  />

                  {pt.label && (
                    <text
                      x={cx}
                      y={svgH - 10}
                      textAnchor="middle"
                      fill={pt.isCurrent ? 'var(--ink-primary)' : 'var(--ink-muted)'}
                      fontWeight={pt.isCurrent ? '700' : '500'}
                      fontSize="10"
                      fontFamily="var(--font-mono)"
                    >
                      {pt.label}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        </div>
      </div>

      {/* Split Detail: Per-Collection Breakdown + Atlas Opcounters & Recent Ops */}
      <div className="stats-split-grid" style={{ marginTop: '30px' }}>
        {/* Left: Collection Statistical Analytics */}
        <div>
          <div className="dbmon-col-section-head">
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <Layers size={16} style={{ color: 'var(--accent-bronze)' }} />
              <h3 style={{ margin: 0, fontSize: '1.35rem' }}>Statistik Koleksi &amp; Dokumen</h3>
              <span className="dbmon-doc-pill mono">
                {collectionStats.nonEmptyCount}/{collectionRows.length} terisi
              </span>
            </div>

            <div className="stats-pill-group is-subtle" role="tablist" aria-label="Mode statistik koleksi">
              {[
                ['ops', 'Grafik Trafik'],
                ['docs', 'Dokumen'],
                ['table', 'Tabel 16'],
              ].map(([val, lbl]) => (
                <button
                  key={val}
                  type="button"
                  className={`stats-pill-btn${collectionView === val ? ' active' : ''}`}
                  style={{ padding: '5px 11px', fontSize: '0.72rem' }}
                  onClick={() => {
                    setCollectionView(val);
                    setHoveredColName(null);
                  }}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          {collectionRows.length === 0 ? (
            <p className="mono" style={{ color: 'var(--ink-muted)', fontSize: '0.82rem' }}>
              Belum ada operasi koleksi yang tercatat.
            </p>
          ) : (
            <div className="dbmon-col-stats-wrap">
              {/* Mini KPI Summary Row */}
              <div className="dbmon-col-summary-grid">
                <div className="dbmon-opcounter-cell">
                  <span className="field-label">Trafik Terpadat</span>
                  <strong className="mono" style={{ fontSize: '0.86rem', display: 'block', marginTop: '3px' }}>
                    {collectionStats.topOpsCol?.name || '-'}
                  </strong>
                  <span className="mono" style={{ fontSize: '0.68rem', color: 'var(--accent-cobalt)' }}>
                    {collectionStats.sumOps > 0 && collectionStats.topOpsCol
                      ? `${((collectionStats.topOpsCol.totalOps / collectionStats.sumOps) * 100).toFixed(1)}% (${formatNumber(collectionStats.topOpsCol.totalOps)} ops)`
                      : '0 ops'}
                  </span>
                </div>
                <div className="dbmon-opcounter-cell">
                  <span className="field-label">Dokumen Terbanyak</span>
                  <strong className="mono" style={{ fontSize: '0.86rem', display: 'block', marginTop: '3px' }}>
                    {collectionStats.topDocsCol?.name || '-'}
                  </strong>
                  <span className="mono" style={{ fontSize: '0.68rem', color: 'var(--accent-bronze)' }}>
                    {collectionStats.sumDocs > 0 && collectionStats.topDocsCol
                      ? `${(((collectionStats.topDocsCol.docs || 0) / collectionStats.sumDocs) * 100).toFixed(1)}% (${formatNumber(collectionStats.topDocsCol.docs)} dok)`
                      : '0 dok'}
                  </span>
                </div>
                <div className="dbmon-opcounter-cell">
                  <span className="field-label">Total Ops Koleksi</span>
                  <strong className="mono" style={{ fontSize: '0.86rem', display: 'block', marginTop: '3px' }}>
                    {formatNumber(collectionStats.sumOps)}
                  </strong>
                  <span className="mono" style={{ fontSize: '0.68rem', color: 'var(--ink-muted)' }}>
                    {formatNumber(collectionStats.sumDocs)} total dok
                  </span>
                </div>
              </div>

              {collectionView === 'ops' && (
                <div>
                  {/* Proportional Traffic Share Stacked Bar */}
                  {collectionStats.opsShareSegments.length > 0 && (
                    <div className="dbmon-share-strip">
                      <div className="stats-tier-bar">
                        {collectionStats.opsShareSegments.map((seg) => (
                          <div
                            key={seg.name}
                            title={`${seg.name}: ${formatNumber(seg.ops)} ops (${seg.pct.toFixed(1)}%)`}
                            style={{
                              width: `${Math.max(1.5, seg.pct)}%`,
                              background: seg.color,
                              cursor: seg.name === 'Lainnya' ? 'default' : 'pointer',
                            }}
                            onMouseEnter={() => {
                              if (seg.name !== 'Lainnya') setHoveredColName(seg.name);
                            }}
                            onMouseLeave={() => setHoveredColName(null)}
                          />
                        ))}
                      </div>
                      <div className="dbmon-share-legend">
                        {collectionStats.opsShareSegments.map((seg) => (
                          <span key={seg.name} className="mono dbmon-share-item">
                            <span className="stats-legend-dot" style={{ background: seg.color }} />
                            <span>{seg.name}</span>
                            <strong style={{ color: 'var(--ink-primary)' }}>{seg.pct.toFixed(0)}%</strong>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Hovered / Focused Collection Readout */}
                  {activeColRow && (
                    <div className="stats-readout-bar" style={{ marginTop: '12px', marginBottom: '8px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <span className="stats-focus-chip">{activeColRow.name}</span>
                        <span className="mono" style={{ fontSize: '0.7rem', color: 'var(--ink-muted)' }}>
                          {activeColRow.docs !== null ? `${formatNumber(activeColRow.docs)} dok` : '-'}
                        </span>
                      </div>
                      <div className="stats-readout-metrics" style={{ fontSize: '0.72rem', gap: '10px' }}>
                        <span className="stats-readout-item">
                          <span className="stats-legend-dot is-read" />
                          <span>R <strong>{formatNumber(activeColRow.reads)}</strong></span>
                        </span>
                        <span className="stats-readout-item">
                          <span className="stats-legend-dot is-write" />
                          <span>W <strong>{formatNumber(activeColRow.writes)}</strong></span>
                        </span>
                        <span className="mono" style={{ color: 'var(--ink-muted)' }}>
                          Share {collectionStats.sumOps > 0 ? ((activeColRow.totalOps / collectionStats.sumOps) * 100).toFixed(1) : '0.0'}%
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Global-Scaled Horizontal Bar Chart SVG */}
                  {(() => {
                    const visibleCols = showAllCols ? collectionRows : collectionRows.slice(0, 8);
                    const rowH = 30;
                    const cPadT = 18;
                    const cPadB = 10;
                    const cPadL = 118;
                    const cPadR = 86;
                    const cW = 500;
                    const cPlotW = cW - cPadL - cPadR;
                    const cH = cPadT + visibleCols.length * rowH + cPadB;

                    return (
                      <div>
                        <div className="stats-svg-wrap">
                          <svg
                            viewBox={`0 0 ${cW} ${cH}`}
                            className="stats-chart-svg"
                            role="img"
                            aria-label="Grafik skala operasi Read dan Write per koleksi MongoDB"
                            onMouseLeave={() => setHoveredColName(null)}
                          >
                            {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                              const gx = cPadL + cPlotW * t;
                              const tickVal = Math.round(collectionStats.maxOps * t);
                              return (
                                <g key={t}>
                                  <line
                                    x1={gx}
                                    y1={cPadT}
                                    x2={gx}
                                    y2={cH - cPadB}
                                    stroke="var(--rule-hairline)"
                                    strokeWidth="1"
                                  />
                                  <text
                                    x={gx}
                                    y={11}
                                    textAnchor={t === 0 ? 'start' : t === 1 ? 'end' : 'middle'}
                                    fill="var(--ink-muted)"
                                    fontSize="9"
                                    fontFamily="var(--font-mono)"
                                  >
                                    {tickVal}
                                  </text>
                                </g>
                              );
                            })}

                            {visibleCols.map((col, idx) => {
                              const ry = cPadT + idx * rowH;
                              const barY = ry + 8;
                              const barH = 12;
                              const totalW = col.totalOps > 0
                                ? Math.max(3, (col.totalOps / collectionStats.maxOps) * cPlotW)
                                : 0;
                              const readW = col.totalOps > 0 ? totalW * (col.reads / col.totalOps) : 0;
                              const writeW = col.totalOps > 0 ? totalW - readW : 0;
                              const isActive = hoveredColName === col.name || (!hoveredColName && idx === 0);

                              return (
                                <g
                                  key={col.name}
                                  style={{ cursor: 'pointer' }}
                                  onMouseEnter={() => setHoveredColName(col.name)}
                                >
                                  <rect
                                    x={0}
                                    y={ry}
                                    width={cW}
                                    height={rowH}
                                    rx="4"
                                    fill={isActive ? 'var(--surface-nav-capsule)' : 'transparent'}
                                    opacity={isActive ? 0.55 : 0}
                                  />
                                  <text
                                    x={6}
                                    y={ry + 18}
                                    fill={isActive ? 'var(--ink-primary)' : 'var(--ink-secondary)'}
                                    fontWeight={isActive ? '700' : '500'}
                                    fontSize="10.5"
                                    fontFamily="var(--font-mono)"
                                  >
                                    {col.name.length > 15 ? `${col.name.slice(0, 14)}.` : col.name}
                                  </text>

                                  <rect
                                    x={cPadL}
                                    y={barY}
                                    width={cPlotW}
                                    height={barH}
                                    rx="6"
                                    fill="var(--surface-deep)"
                                  />

                                  {readW > 0 && (
                                    <rect
                                      x={cPadL}
                                      y={barY}
                                      width={readW}
                                      height={barH}
                                      rx="3"
                                      fill="var(--accent-cobalt)"
                                      opacity={isActive ? 1 : 0.85}
                                    />
                                  )}

                                  {writeW > 0 && (
                                    <rect
                                      x={cPadL + readW}
                                      y={barY}
                                      width={Math.max(2, writeW)}
                                      height={barH}
                                      rx="3"
                                      fill="var(--accent-terracotta)"
                                      opacity={isActive ? 1 : 0.88}
                                    />
                                  )}

                                  <text
                                    x={cW - 4}
                                    y={ry + 18}
                                    textAnchor="end"
                                    fill="var(--ink-secondary)"
                                    fontSize="9.5"
                                    fontFamily="var(--font-mono)"
                                  >
                                    {`${formatNumber(col.totalOps)} · ${col.docs ?? 0}d`}
                                  </text>
                                </g>
                              );
                            })}
                          </svg>
                        </div>

                        {collectionRows.length > 8 && (
                          <button
                            type="button"
                            className="action-subtle mono"
                            style={{ marginTop: '8px', fontSize: '0.72rem' }}
                            onClick={() => setShowAllCols((v) => !v)}
                          >
                            {showAllCols ? 'Tampilkan Top 8 Koleksi' : `Tampilkan Semua (${collectionRows.length} Koleksi)`}
                          </button>
                        )}
                      </div>
                    );
                  })()}
                </div>
              )}

              {collectionView === 'docs' && (
                <div className="dbmon-docs-chart-grid">
                  {/* Geometric Annular Sector Donut SVG (zero dasharray) */}
                  <div className="dbmon-donut-box">
                    <svg viewBox="0 0 180 180" className="dbmon-donut-svg" role="img" aria-label="Proporsi dokumen per koleksi">
                      {collectionStats.docSlices.length === 0 ? (
                        <circle
                          cx={90}
                          cy={90}
                          r={62}
                          fill="none"
                          stroke="var(--surface-deep)"
                          strokeWidth="24"
                        />
                      ) : collectionStats.docSlices.length === 1 ? (
                        <circle
                          cx={90}
                          cy={90}
                          r={62}
                          fill="none"
                          stroke={collectionStats.docSlices[0].color}
                          strokeWidth="24"
                        />
                      ) : (
                        collectionStats.docSlices.map((sl) => {
                          const isFocused = hoveredColName === sl.name;
                          return (
                            <path
                              key={sl.name}
                              d={buildDonutArcPath(90, 90, isFocused ? 78 : 74, 48, sl.startDeg, sl.endDeg)}
                              fill={sl.color}
                              stroke="var(--surface-ground)"
                              strokeWidth="1.5"
                              style={{ cursor: 'pointer', transition: 'opacity 0.2s ease' }}
                              opacity={!hoveredColName || isFocused ? 1 : 0.55}
                              onMouseEnter={() => setHoveredColName(sl.name)}
                              onMouseLeave={() => setHoveredColName(null)}
                            />
                          );
                        })
                      )}
                      <text
                        x={90}
                        y={86}
                        textAnchor="middle"
                        fill="var(--ink-primary)"
                        fontSize="22"
                        fontWeight="700"
                        fontFamily="var(--font-display)"
                      >
                        {formatNumber(collectionStats.sumDocs)}
                      </text>
                      <text
                        x={90}
                        y={104}
                        textAnchor="middle"
                        fill="var(--ink-muted)"
                        fontSize="9.5"
                        fontFamily="var(--font-mono)"
                      >
                        DOKUMEN
                      </text>
                    </svg>
                  </div>

                  {/* Scaled Horizontal Bars for Document Counts */}
                  <div className="dbmon-doc-bars">
                    {collectionStats.docsSorted
                      .filter((c) => (c.docs || 0) > 0)
                      .map((col, idx) => {
                        const pctTotal = collectionStats.sumDocs > 0
                          ? ((col.docs || 0) / collectionStats.sumDocs) * 100
                          : 0;
                        const barWidthPct = ((col.docs || 0) / collectionStats.maxDocs) * 100;
                        const color = SLICE_PALETTE[idx % SLICE_PALETTE.length];
                        const isHover = hoveredColName === col.name;
                        return (
                          <div
                            key={col.name}
                            className={`dbmon-doc-bar-row${isHover ? ' is-active' : ''}`}
                            onMouseEnter={() => setHoveredColName(col.name)}
                            onMouseLeave={() => setHoveredColName(null)}
                          >
                            <div className="dbmon-doc-bar-head mono">
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                                <span className="stats-legend-dot" style={{ background: color }} />
                                <strong style={{ fontSize: '0.78rem' }}>{col.name}</strong>
                              </span>
                              <span style={{ fontSize: '0.72rem', color: 'var(--ink-secondary)' }}>
                                <strong>{formatNumber(col.docs)}</strong> ({pctTotal.toFixed(1)}%)
                              </span>
                            </div>
                            <div className="stats-bar-track" style={{ marginTop: '5px' }}>
                              <div
                                className="stats-bar-fill"
                                style={{ width: `${Math.max(2, barWidthPct)}%`, background: color }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    {collectionStats.emptyCount > 0 && (
                      <div className="mono" style={{ fontSize: '0.7rem', color: 'var(--ink-muted)', paddingTop: '4px' }}>
                        +{collectionStats.emptyCount} koleksi lain belum memiliki dokumen (0 dok).
                      </div>
                    )}
                  </div>
                </div>
              )}

              {collectionView === 'table' && (
                <div className="dbmon-col-table">
                  <div className="dbmon-col-table-head mono">
                    <span>Koleksi</span>
                    <span>Dok</span>
                    <span>Read</span>
                    <span>Write</span>
                    <span>Share</span>
                  </div>
                  {collectionRows.map((col) => {
                    const sharePct = collectionStats.sumOps > 0
                      ? ((col.totalOps / collectionStats.sumOps) * 100).toFixed(1)
                      : '0.0';
                    const scalePct = (col.totalOps / collectionStats.maxOps) * 100;
                    const readPortion = col.totalOps > 0 ? (col.reads / col.totalOps) * 100 : 0;
                    return (
                      <div key={col.name} className="dbmon-col-table-row mono">
                        <div className="dbmon-col-table-name">
                          <span>{col.name}</span>
                          <div className="stats-bar-track" style={{ height: '3px', marginTop: '4px' }}>
                            <div
                              style={{
                                width: `${scalePct}%`,
                                height: '100%',
                                display: 'flex',
                                borderRadius: '999px',
                                overflow: 'hidden',
                              }}
                            >
                              <div style={{ width: `${readPortion}%`, background: 'var(--accent-cobalt)' }} />
                              <div style={{ width: `${100 - readPortion}%`, background: 'var(--accent-terracotta)' }} />
                            </div>
                          </div>
                        </div>
                        <span style={{ color: 'var(--ink-muted)' }}>{formatNumber(col.docs ?? 0)}</span>
                        <span style={{ color: 'var(--accent-cobalt)' }}>{formatNumber(col.reads)}</span>
                        <span style={{ color: 'var(--accent-terracotta)' }}>{formatNumber(col.writes)}</span>
                        <span style={{ color: 'var(--ink-secondary)' }}>{sharePct}%</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right: Atlas Opcounters & Recent Ops Stream */}
        <div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px', flexWrap: 'wrap', gap: '8px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Clock size={16} style={{ color: 'var(--accent-bronze)' }} />
              <h3 style={{ margin: 0, fontSize: '1.35rem' }}>Atlas Opcounters &amp; Log Terbaru</h3>
              <span className="dbmon-doc-pill mono">Maks 5 log</span>
            </div>
            {dbSnapshot?.serverStatus?.uptimeSeconds ? (
              <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>
                Uptime {formatUptime(dbSnapshot.serverStatus.uptimeSeconds)}
              </span>
            ) : null}
          </div>

          {dbSnapshot?.serverStatus?.available && opcounterEntries.length > 0 && (
            <div className="dbmon-opcounter-grid">
              {opcounterEntries.map((item) => (
                <div key={item.key} className="dbmon-opcounter-cell">
                  <span className="field-label">{item.label}</span>
                  <strong className="mono" style={{ fontSize: '0.96rem', marginTop: '4px', display: 'block' }}>
                    {formatNumber(item.value)}
                  </strong>
                </div>
              ))}
            </div>
          )}

          {dbSnapshot?.serverStatus && !dbSnapshot.serverStatus.available && (
            <p className="mono" style={{ fontSize: '0.75rem', color: 'var(--ink-muted)', marginBottom: '14px' }}>
              Server opcounters Atlas: {dbSnapshot.serverStatus.reason || 'Tidak tersedia di tier cluster ini'}
            </p>
          )}

          <div style={{ marginTop: opcounterEntries.length > 0 ? '18px' : 0 }}>
            {filteredRecentOps.length === 0 ? (
              <p className="mono" style={{ color: 'var(--ink-muted)', fontSize: '0.82rem', paddingTop: '6px' }}>
                Belum ada log operasi terbaru pada filter ini. Counter terisi otomatis saat Web API dan Discord Bot melakukan operasi database.
              </p>
            ) : (
              filteredRecentOps.map((op, index) => {
                const isBot = op.source === 'bot';
                const isErr = op.op === 'error';
                const isWrite = !isErr && !['read', 'sync'].includes(op.op);
                const badgeColor = isErr
                  ? 'var(--accent-terracotta)'
                  : isWrite
                    ? 'var(--accent-bronze)'
                    : 'var(--accent-cobalt)';

                return (
                  <div key={`${op.at}-${op.collection}-${index}`} className="stats-pulse-row">
                    <div className="stats-pulse-icon" style={{ color: badgeColor }}>
                      {isErr ? <AlertTriangle size={14} /> : isWrite ? <Zap size={14} /> : <ArrowDownUp size={14} />}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '7px', flexWrap: 'wrap' }}>
                          <span
                            className="mono"
                            style={{
                              fontSize: '0.68rem',
                              fontWeight: 700,
                              padding: '2px 7px',
                              borderRadius: '999px',
                              background: 'var(--surface-nav-capsule)',
                              color: isBot ? 'var(--accent-laurel)' : 'var(--accent-cobalt)',
                            }}
                          >
                            {isBot ? 'BOT' : 'WEB'}
                          </span>
                          <span className="mono" style={{ fontSize: '0.8rem', fontWeight: 700 }}>
                            {op.collection || '-'}
                          </span>
                          <span className="mono" style={{ fontSize: '0.72rem', color: badgeColor }}>
                            {op.detail || op.op}
                          </span>
                        </div>
                        <span className="mono" style={{ fontSize: '0.7rem', color: 'var(--ink-muted)' }}>
                          {op.latencyMs !== undefined ? `${op.latencyMs} ms · ` : ''}
                          {formatWibClock(op.at)}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
