import { useMemo, useState } from 'react';
import {
  Activity,
  Award,
  Clock,
  Hash,
  MessageSquare,
  Mic,
  Minus,
  Radio,
  Sparkles,
  Terminal,
  TrendingDown,
  TrendingUp,
  UserMinus,
  UserPlus,
  Users,
  Volume2,
} from 'lucide-react';
import { useAmphoreus } from '../context/AmphoreusContext';
import { getTierMeta } from '../data/seedData';
import { formatVoiceDuration, formatWibClock, getJakartaHourNumber, selectRealtimeAnalytics } from '../utils/activityStatsHelpers';
import { AnimatedNumber } from './MotionPrimitives';
import TierBadge from './TierBadge';

function DeltaBadge({ delta, suffix }) {
  if (!delta) return null;
  const isUp = delta.direction === 'up';
  const isDown = delta.direction === 'down';
  const toneClass = isUp ? 'is-up' : isDown ? 'is-down' : 'is-flat';

  return (
    <span className={`stats-delta mono ${toneClass}`}>
      {isUp ? <TrendingUp size={11} /> : isDown ? <TrendingDown size={11} /> : <Minus size={11} />}
      <span>
        {delta.label} {suffix}
      </span>
    </span>
  );
}

function InteractiveDualBarChart({
  series,
  focusMode,
  modeLabel,
  primarySpec,
  secondarySpec,
  renderExtraReadout = null,
}) {
  const [hoveredIdx, setHoveredIdx] = useState(null);

  const width = 820;
  const height = 258;
  const padLeft = 42;
  const padRight = 18;
  const padTop = 24;
  const padBottom = 34;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const pKey = primarySpec.key;
  const sKey = secondarySpec.key;
  const pMinMax = primarySpec.minMax ?? 10;
  const sMinMax = secondarySpec.minMax ?? 10;

  const normalized = useMemo(() => {
    const safe = series.length > 0 ? series : [];
    const maxPrimary = Math.max(pMinMax, ...safe.map((d) => d[pKey] || 0));
    const maxSecondary = Math.max(sMinMax, ...safe.map((d) => d[sKey] || 0));
    return { safe, maxPrimary, maxSecondary };
  }, [series, pKey, sKey, pMinMax, sMinMax]);

  const { safe, maxPrimary, maxSecondary } = normalized;
  const count = Math.max(1, safe.length);
  const colW = plotW / count;

  const defaultIdx = useMemo(() => {
    for (let i = safe.length - 1; i >= 0; i -= 1) {
      if (!safe[i].isFuture && ((safe[i][pKey] || 0) > 0 || (safe[i][sKey] || 0) > 0)) {
        return i;
      }
    }
    return Math.max(0, safe.length - 1);
  }, [safe, pKey, sKey]);

  const activeIdx = hoveredIdx !== null && safe[hoveredIdx] ? hoveredIdx : defaultIdx;
  const activePoint = safe[activeIdx];

  const buildPolyline = (metricKey, maxVal) =>
    safe
      .map((item, idx) => {
        const x = padLeft + colW * idx + colW / 2;
        const ratio = (item[metricKey] || 0) / maxVal;
        const y = padTop + plotH - ratio * (plotH - 6);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');

  const primaryLinePoints = focusMode !== 'secondary' ? buildPolyline(pKey, maxPrimary) : '';
  const secondaryLinePoints = focusMode !== 'primary' ? buildPolyline(sKey, maxSecondary) : '';
  const gridLevels = [0, 0.33, 0.66, 1];
  const primaryText = (val) => (primarySpec.formatVal ? primarySpec.formatVal(val) : (val || 0).toLocaleString());
  const secondaryText = (val) => (secondarySpec.formatVal ? secondarySpec.formatVal(val) : (val || 0).toLocaleString());

  return (
    <div className="stats-chart-shell">
      {activePoint && (
        <div className="stats-readout-bar">
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <span className="stats-focus-chip mono">{modeLabel}</span>
            <strong style={{ fontSize: '0.96rem', color: 'var(--ink-primary)' }}>{activePoint.label}</strong>
            {activePoint.isFuture && (
              <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>
                (Belum terlewati)
              </span>
            )}
          </div>

          <div className="stats-readout-metrics mono">
            {focusMode !== 'secondary' && (
              <span className="stats-readout-item">
                <span className={`stats-legend-dot ${primarySpec.dotClass}`} />
                <strong>{primaryText(activePoint[pKey] || 0)}</strong> {primarySpec.label}
              </span>
            )}
            {focusMode !== 'primary' && (
              <span className="stats-readout-item">
                <span className={`stats-legend-dot ${secondarySpec.dotClass}`} />
                <strong>{secondaryText(activePoint[sKey] || 0)}</strong> {secondarySpec.label}
              </span>
            )}
            {renderExtraReadout ? renderExtraReadout(activePoint) : null}
          </div>
        </div>
      )}

      <div className="stats-svg-wrap" onMouseLeave={() => setHoveredIdx(null)}>
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="stats-chart-svg"
          role="img"
          aria-label={`Grafik statistik realtime ${modeLabel}`}
        >
          {gridLevels.map((lvl) => {
            const y = padTop + plotH - lvl * (plotH - 6);
            const tick = Math.round(maxPrimary * lvl);
            return (
              <g key={lvl}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="var(--rule-hairline)"
                  strokeWidth="1"
                />
                <text
                  x={padLeft - 8}
                  y={y + 3}
                  textAnchor="end"
                  fill="var(--ink-muted)"
                  fontSize="10"
                  fontFamily="var(--font-sans)"
                >
                  {tick >= 1000 ? `${(tick / 1000).toFixed(1)}k` : tick}
                </text>
              </g>
            );
          })}

          {safe.map((item, idx) => {
            const cx = padLeft + colW * idx;
            const centerX = cx + colW / 2;
            const isHovered = idx === activeIdx;
            const dimOpacity = item.isFuture ? 0.22 : 1;

            const pVal = item[pKey] || 0;
            const sVal = item[sKey] || 0;
            const primaryH = Math.max(pVal > 0 ? 3 : 0, (pVal / maxPrimary) * (plotH - 6));
            const secondaryH = Math.max(sVal > 0 ? 3 : 0, (sVal / maxSecondary) * (plotH - 6));

            const singleW = Math.min(26, Math.max(6, colW * 0.44));
            const dualW = Math.min(14, Math.max(4, colW * 0.28));
            const gap = focusMode === 'both' ? 3 : 0;

            return (
              <g
                key={item.key}
                style={{ cursor: 'pointer', opacity: dimOpacity }}
                onMouseEnter={() => setHoveredIdx(idx)}
                onFocus={() => setHoveredIdx(idx)}
                onClick={() => setHoveredIdx(idx)}
                tabIndex={0}
                role="button"
                aria-label={`${item.label}: ${pVal} ${primarySpec.label}, ${sVal} ${secondarySpec.label}`}
              >
                <rect
                  x={cx + 1}
                  y={padTop - 4}
                  width={Math.max(4, colW - 2)}
                  height={plotH + 6}
                  rx="6"
                  fill={isHovered ? 'var(--surface-nav-capsule)' : 'transparent'}
                />

                {focusMode !== 'secondary' && (
                  <rect
                    x={focusMode === 'both' ? centerX - dualW - gap / 2 : centerX - singleW / 2}
                    y={padTop + plotH - primaryH}
                    width={focusMode === 'both' ? dualW : singleW}
                    height={primaryH}
                    rx="4"
                    fill={primarySpec.color}
                    opacity={isHovered ? 1 : 0.78}
                    className="stats-bar-rect"
                  />
                )}

                {focusMode !== 'primary' && (
                  <rect
                    x={focusMode === 'both' ? centerX + gap / 2 : centerX - singleW / 2}
                    y={padTop + plotH - secondaryH}
                    width={focusMode === 'both' ? dualW : singleW}
                    height={secondaryH}
                    rx="4"
                    fill={secondarySpec.color}
                    opacity={isHovered ? 1 : 0.78}
                    className="stats-bar-rect"
                  />
                )}

                {item.shortLabel && (
                  <text
                    x={centerX}
                    y={height - 10}
                    textAnchor="middle"
                    fill={isHovered ? 'var(--ink-primary)' : 'var(--ink-muted)'}
                    fontWeight={isHovered ? '700' : '500'}
                    fontSize="10"
                    fontFamily="var(--font-sans)"
                  >
                    {item.shortLabel}
                  </text>
                )}
              </g>
            );
          })}

          {focusMode === 'primary' && primaryLinePoints && (
            <polyline
              fill="none"
              stroke={primarySpec.color}
              strokeWidth="2"
              strokeLinejoin="round"
              strokeLinecap="round"
              opacity="0.9"
              points={primaryLinePoints}
              pointerEvents="none"
            />
          )}
          {focusMode === 'secondary' && secondaryLinePoints && (
            <polyline
              fill="none"
              stroke={secondarySpec.color}
              strokeWidth="2"
              strokeLinejoin="round"
              strokeLinecap="round"
              opacity="0.9"
              points={secondaryLinePoints}
              pointerEvents="none"
            />
          )}
        </svg>
      </div>
    </div>
  );
}

function ChannelRankBlock({ title, kicker, channels, isWeekly, isVoice }) {
  const maxVal = Math.max(
    1,
    ...channels.map((c) => (isWeekly ? c.weekCount : c.todayCount) || 0)
  );
  const accentColor = isVoice ? 'var(--accent-laurel)' : 'var(--accent-cobalt)';

  return (
    <div style={{ paddingTop: '6px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '14px' }}>
        <div>
          <span className="kicker">{kicker}</span>
          <h3 style={{ fontSize: '1.55rem', marginTop: '4px' }}>{title}</h3>
        </div>
        <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>
          {isWeekly ? 'AKUMULASI MINGGU INI' : 'AKTIVITAS HARI INI'}
        </span>
      </div>

      {channels.length === 0 ? (
        <p style={{ color: 'var(--ink-muted)', fontSize: '0.88rem' }}>
          Belum ada traffic channel tercatat pada rentang waktu ini.
        </p>
      ) : (
        <div className="stream-list">
          {channels.map((ch) => {
            const val = isWeekly ? ch.weekCount : ch.todayCount;
            const pct = Math.max(4, Math.round((val / maxVal) * 100));
            return (
              <div key={ch.id} style={{ padding: '12px 0', borderBottom: '1px solid var(--rule-hairline)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                    {isVoice ? (
                      <Volume2 size={14} style={{ color: accentColor, flexShrink: 0 }} />
                    ) : (
                      <Hash size={14} style={{ color: accentColor, flexShrink: 0 }} />
                    )}
                    <span style={{ fontWeight: 600, fontSize: '0.94rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {ch.name}
                    </span>
                    {isVoice && ch.liveActive > 0 && (
                      <span className="stats-live-room mono">
                        <span className="pulse-beacon" />
                        <span>{ch.liveActive} on mic</span>
                      </span>
                    )}
                  </div>

                  <div className="mono" style={{ fontSize: '0.84rem', fontWeight: 600, flexShrink: 0 }}>
                    {isVoice ? formatVoiceDuration(val) : `${val.toLocaleString()} pesan`}
                  </div>
                </div>

                <div className="stats-bar-track" style={{ marginTop: '8px' }}>
                  <div
                    className="stats-bar-fill"
                    style={{ width: `${pct}%`, background: accentColor }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function RealtimeStatsPanel() {
  const { activityStats, botStatus, botConfig, leaderboard, liveSyncSource } = useAmphoreus();
  const [timeframe, setTimeframe] = useState('daily'); // 'daily' | 'weekly'
  const [dailyGranularity, setDailyGranularity] = useState('hourly'); // 'hourly' | '7d'
  const [focusMode, setFocusMode] = useState('both'); // 'both' | 'chat' | 'voice'
  const [memberFocusMode, setMemberFocusMode] = useState('both'); // 'both' | 'primary' | 'secondary'

  const analytics = useMemo(
    () => selectRealtimeAnalytics(activityStats, leaderboard, timeframe),
    [activityStats, leaderboard, timeframe]
  );

  const isWeekly = timeframe === 'weekly';
  const chartSeries = isWeekly
    ? analytics.weeklySeries
    : dailyGranularity === 'hourly'
      ? analytics.hourlySeries
      : analytics.daily7Series;

  const chartModeLabel = isWeekly
    ? '8 MINGGU TERAKHIR'
    : dailyGranularity === 'hourly'
      ? `PER JAM (${analytics.todayKey} · WIB)`
      : '7 HARI TERAKHIR';

  const compareSuffix = isWeekly ? 'vs minggu lalu' : 'vs kemarin';

  const totalTierXp = Math.max(
    1,
    analytics.tierBreakdown.reduce((sum, t) => sum + t.xp, 0)
  );

  const formatPulseIcon = (type) => {
    if (type === 'voice') return <Mic size={13} style={{ color: 'var(--accent-laurel)' }} />;
    if (type === 'boost') return <Sparkles size={13} style={{ color: 'var(--accent-bronze)' }} />;
    if (type === 'join') return <UserPlus size={13} style={{ color: 'var(--accent-laurel)' }} />;
    if (type === 'leave') return <UserMinus size={13} style={{ color: 'var(--accent-terracotta)' }} />;
    if (type === 'command') return <Terminal size={13} style={{ color: 'var(--accent-bronze)' }} />;
    return <MessageSquare size={13} style={{ color: 'var(--accent-cobalt)' }} />;
  };

  return (
    <div>
      {/* Header & Interactive Controls */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-end',
          flexWrap: 'wrap',
          gap: '18px',
          marginBottom: '22px',
        }}
      >
        <div>
          <span className="kicker">
            <Radio size={12} /> Telemetri Aktivitas Server
          </span>
          <h2 style={{ fontSize: '2.35rem', marginTop: '4px' }}>Statistik Realtime</h2>
          <p style={{ color: 'var(--ink-secondary)', marginTop: '4px', maxWidth: '58ch' }}>
            Pantau trafik chat harian &amp; mingguan, durasi voice channel, pertumbuhan member, pemakaian
            slash command, serta kontribusi tier GOD secara langsung.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <span className="stats-sync-pill mono">
            <span className={`pulse-beacon ${botStatus.online && botConfig.connected ? '' : 'offline'}`} />
            <span>{liveSyncSource === 'mongodb' ? 'MONGODB LIVE' : 'LOCAL REALTIME'}</span>
          </span>

          {/* Timeframe Switcher (Harian / Mingguan) */}
          <div className="stats-pill-group" role="tablist" aria-label="Rentang waktu statistik">
            <button
              type="button"
              role="tab"
              aria-selected={timeframe === 'daily'}
              className={`stats-pill-btn ${timeframe === 'daily' ? 'active' : ''}`}
              onClick={() => setTimeframe('daily')}
            >
              Harian
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={timeframe === 'weekly'}
              className={`stats-pill-btn ${timeframe === 'weekly' ? 'active' : ''}`}
              onClick={() => setTimeframe('weekly')}
            >
              Mingguan
            </button>
          </div>
        </div>
      </div>

      {/* Hero Realtime KPI Strip (No Cards, Clean Hairline Columns) */}
      <div className="stats-kpi-grid">
        <div className="stats-kpi-cell">
          <div className="stats-kpi-head">
            <span className="field-label">
              <MessageSquare size={12} /> {isWeekly ? 'Total Chat Minggu Ini' : 'Total Chat Hari Ini'}
            </span>
          </div>
          <div className="stats-kpi-value" style={{ color: 'var(--accent-cobalt)' }}>
            <AnimatedNumber value={analytics.chatTotal} />
          </div>
          <div className="stats-kpi-meta">
            <DeltaBadge delta={analytics.chatDelta} suffix={compareSuffix} />
            <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>
              {isWeekly
                ? `~${Math.round(analytics.chatTotal / 7).toLocaleString()} / hari`
                : `~${Math.max(1, Math.round(analytics.chatTotal / Math.max(1, getJakartaHourNumber() + 1))).toLocaleString()} / jam`}
            </span>
          </div>
        </div>

        <div className="stats-kpi-cell">
          <div className="stats-kpi-head">
            <span className="field-label">
              <Mic size={12} /> {isWeekly ? 'Voice Minggu Ini' : 'Voice Hari Ini'}
            </span>
          </div>
          <div className="stats-kpi-value" style={{ color: 'var(--accent-laurel)' }}>
            <AnimatedNumber value={analytics.voiceTotal} suffix=" mnt" />
          </div>
          <div className="stats-kpi-meta">
            <DeltaBadge delta={analytics.voiceDelta} suffix={compareSuffix} />
            <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>
              {formatVoiceDuration(analytics.voiceTotal)} total durasi
            </span>
          </div>
        </div>

        <div className="stats-kpi-cell">
          <div className="stats-kpi-head">
            <span className="field-label">
              <Users size={12} /> Kehadiran &amp; Voice Live
            </span>
          </div>
          <div className="stats-kpi-value">
            <AnimatedNumber value={botStatus.onlineCount} />
          </div>
          <div className="stats-kpi-meta">
            <span className="mono" style={{ fontSize: '0.75rem', color: 'var(--accent-laurel)', fontWeight: 600 }}>
              <AnimatedNumber value={analytics.liveVoiceTotal} /> di voice sekarang
            </span>
            <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>
              Dari {botStatus.humanCount} total human · Peak: {analytics.peakVoiceToday} mic
            </span>
          </div>
        </div>

        <div className="stats-kpi-cell">
          <div className="stats-kpi-head">
            <span className="field-label">
              <Activity size={12} /> Pertumbuhan, Boost &amp; XP
            </span>
          </div>
          <div className="stats-kpi-value" style={{ color: 'var(--accent-bronze)' }}>
            <AnimatedNumber value={analytics.xpTotal} />
          </div>
          <div className="stats-kpi-meta">
            <DeltaBadge delta={analytics.xpDelta} suffix="XP" />
            <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>
              +{analytics.joinsTotal} join / -{analytics.leavesTotal} leave | {analytics.boostsTotal} boost | {analytics.commandsTotal} cmd
            </span>
          </div>
        </div>
      </div>

      {/* Interactive Chart Control Bar */}
      <div style={{ padding: '26px 0 8px' }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '12px',
            marginBottom: '14px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
            <h3 style={{ fontSize: '1.6rem' }}>
              {isWeekly ? 'Tren Aktivitas Mingguan' : 'Distribusi Chat & Voice Harian'}
            </h3>
            {!isWeekly && (
              <div className="stats-pill-group is-subtle" role="group" aria-label="Granularitas harian">
                <button
                  type="button"
                  className={`stats-pill-btn ${dailyGranularity === 'hourly' ? 'active' : ''}`}
                  onClick={() => setDailyGranularity('hourly')}
                >
                  Per Jam Hari Ini
                </button>
                <button
                  type="button"
                  className={`stats-pill-btn ${dailyGranularity === '7d' ? 'active' : ''}`}
                  onClick={() => setDailyGranularity('7d')}
                >
                  7 Hari Terakhir
                </button>
              </div>
            )}
          </div>

          <div className="stats-pill-group is-subtle" role="group" aria-label="Filter metrik grafik">
            <button
              type="button"
              className={`stats-pill-btn ${focusMode === 'both' ? 'active' : ''}`}
              onClick={() => setFocusMode('both')}
            >
              Semua
            </button>
            <button
              type="button"
              className={`stats-pill-btn ${focusMode === 'chat' ? 'active' : ''}`}
              onClick={() => setFocusMode('chat')}
            >
              Chat
            </button>
            <button
              type="button"
              className={`stats-pill-btn ${focusMode === 'voice' ? 'active' : ''}`}
              onClick={() => setFocusMode('voice')}
            >
              Voice
            </button>
          </div>
        </div>

        <InteractiveDualBarChart
          series={chartSeries}
          focusMode={focusMode === 'chat' ? 'primary' : focusMode === 'voice' ? 'secondary' : 'both'}
          modeLabel={chartModeLabel}
          primarySpec={{
            key: 'chatMessages',
            label: 'pesan',
            dotClass: 'is-chat',
            color: 'var(--accent-cobalt)',
            minMax: 10,
          }}
          secondarySpec={{
            key: 'voiceMinutes',
            label: 'voice',
            dotClass: 'is-voice',
            color: 'var(--accent-laurel)',
            minMax: 10,
            formatVal: formatVoiceDuration,
          }}
          renderExtraReadout={(activePoint) => (
            <>
              <span className="stats-readout-item">
                <Sparkles size={12} style={{ color: 'var(--accent-bronze)' }} />
                <strong>{(activePoint.xpEarned || 0).toLocaleString()}</strong> XP
              </span>
              <span className="stats-readout-item">
                <UserPlus size={12} style={{ color: 'var(--accent-laurel)' }} />
                <strong>+{activePoint.joins || 0}</strong> / -{activePoint.leaves || 0}
              </span>
              {!(!isWeekly && dailyGranularity === 'hourly') && (
                <span className="stats-readout-item">
                  <Terminal size={12} />
                  <strong>{activePoint.commandsRun || 0}</strong> cmd
                </span>
              )}
            </>
          )}
        />
      </div>

      {/* Statistik Join & Leave Member Realtime */}
      <div style={{ paddingTop: '28px', marginTop: '24px', borderTop: '1px solid var(--rule-hairline)' }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '12px',
            marginBottom: '16px',
          }}
        >
          <div>
            <span className="kicker">
              <Users size={12} /> Pertumbuhan Populasi Server
            </span>
            <h3 style={{ fontSize: '1.6rem', marginTop: '4px' }}>
              Statistik Join &amp; Leave Member Realtime
            </h3>
          </div>

          <div className="stats-pill-group is-subtle" role="group" aria-label="Filter grafik join dan leave">
            <button
              type="button"
              className={`stats-pill-btn ${memberFocusMode === 'both' ? 'active' : ''}`}
              onClick={() => setMemberFocusMode('both')}
            >
              Join &amp; Leave
            </button>
            <button
              type="button"
              className={`stats-pill-btn ${memberFocusMode === 'primary' ? 'active' : ''}`}
              onClick={() => setMemberFocusMode('primary')}
            >
              Join
            </button>
            <button
              type="button"
              className={`stats-pill-btn ${memberFocusMode === 'secondary' ? 'active' : ''}`}
              onClick={() => setMemberFocusMode('secondary')}
            >
              Leave
            </button>
          </div>
        </div>

        <div className="stats-kpi-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', marginBottom: '20px' }}>
          <div className="stats-kpi-cell">
            <div className="stats-kpi-head">
              <span className="field-label">
                <UserPlus size={12} /> {isWeekly ? 'Member Join Minggu Ini' : 'Member Join Hari Ini'}
              </span>
            </div>
            <div className="stats-kpi-value" style={{ color: 'var(--accent-laurel)' }}>
              +<AnimatedNumber value={analytics.joinsTotal} />
            </div>
            <div className="stats-kpi-meta">
              <DeltaBadge delta={analytics.joinsDelta} suffix={compareSuffix} />
            </div>
          </div>

          <div className="stats-kpi-cell">
            <div className="stats-kpi-head">
              <span className="field-label">
                <UserMinus size={12} /> {isWeekly ? 'Member Leave Minggu Ini' : 'Member Leave Hari Ini'}
              </span>
            </div>
            <div className="stats-kpi-value" style={{ color: 'var(--accent-terracotta)' }}>
              -<AnimatedNumber value={analytics.leavesTotal} />
            </div>
            <div className="stats-kpi-meta">
              <DeltaBadge delta={analytics.leavesDelta} suffix={compareSuffix} />
            </div>
          </div>

          <div className="stats-kpi-cell">
            <div className="stats-kpi-head">
              <span className="field-label">
                <Activity size={12} /> {isWeekly ? 'Net Growth Mingguan' : 'Net Growth Hari Ini'}
              </span>
            </div>
            <div
              className="stats-kpi-value"
              style={{
                color:
                  analytics.netGrowth > 0
                    ? 'var(--accent-laurel)'
                    : analytics.netGrowth < 0
                      ? 'var(--accent-terracotta)'
                      : 'var(--ink-primary)',
              }}
            >
              {analytics.netGrowth > 0 ? '+' : ''}
              <AnimatedNumber value={analytics.netGrowth} />
            </div>
            <div className="stats-kpi-meta">
              <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>
                {botStatus.humanCount} human · {botStatus.botCount} bot ({botStatus.memberCount} total)
              </span>
            </div>
          </div>
        </div>

        <div className="stats-split-grid">
          <div>
            <InteractiveDualBarChart
              series={chartSeries}
              focusMode={memberFocusMode}
              modeLabel={chartModeLabel}
              primarySpec={{
                key: 'joins',
                label: 'join',
                dotClass: 'is-join',
                color: 'var(--accent-laurel)',
                minMax: 4,
              }}
              secondarySpec={{
                key: 'leaves',
                label: 'leave',
                dotClass: 'is-leave',
                color: 'var(--accent-terracotta)',
                minMax: 4,
              }}
              renderExtraReadout={(activePoint) => {
                const net = (activePoint.joins || 0) - (activePoint.leaves || 0);
                return (
                  <span
                    className="stats-readout-item"
                    style={{
                      color:
                        net > 0
                          ? 'var(--accent-laurel)'
                          : net < 0
                            ? 'var(--accent-terracotta)'
                            : 'var(--ink-secondary)',
                    }}
                  >
                    <strong>Net: {net > 0 ? `+${net}` : net}</strong>
                  </span>
                );
              }}
            />
          </div>

          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '12px' }}>
              <div>
                <span className="kicker">Arus Member Langsung</span>
                <h4 style={{ fontSize: '1.35rem', marginTop: '3px' }}>Log Join &amp; Leave Terbaru</h4>
              </div>
              <span className="mono" style={{ fontSize: '0.7rem', color: 'var(--ink-muted)' }}>
                {analytics.memberFlowFeed.length} PERISTIWA
              </span>
            </div>

            {analytics.memberFlowFeed.length === 0 ? (
              <p style={{ color: 'var(--ink-muted)', fontSize: '0.88rem', padding: '14px 0' }}>
                Belum ada log join/leave member tercatat sejak bot aktif. Data otomatis masuk setiap ada member bergabung atau keluar server.
              </p>
            ) : (
              <div className="stream-list">
                {analytics.memberFlowFeed.slice(0, 8).map((ev) => {
                  const isJoin = ev.type !== 'leave';
                  return (
                    <div key={ev.id} className="stats-pulse-row">
                      <div className="stats-pulse-icon">
                        {isJoin ? (
                          <UserPlus size={13} style={{ color: 'var(--accent-laurel)' }} />
                        ) : (
                          <UserMinus size={13} style={{ color: 'var(--accent-terracotta)' }} />
                        )}
                      </div>
                      {ev.avatar && (
                        <img
                          src={ev.avatar}
                          alt={ev.displayName}
                          className="avatar-circle"
                          style={{ width: '28px', height: '28px', flexShrink: 0 }}
                        />
                      )}
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                          <strong style={{ fontSize: '0.9rem' }}>{ev.displayName}</strong>
                          {ev.isBot && (
                            <span className="tier-mark mono" style={{ '--tier-color': 'var(--accent-cobalt)' }}>
                              Bot
                            </span>
                          )}
                        </div>
                        <p className="mono" style={{ fontSize: '0.74rem', color: 'var(--ink-muted)', marginTop: '2px' }}>
                          @{ev.username}
                          {ev.memberCountAfter > 0 ? ` · Total ${ev.memberCountAfter} member` : ''}
                        </p>
                      </div>
                      <div style={{ textAlign: 'right', flexShrink: 0 }}>
                        <div
                          className="mono"
                          style={{
                            fontSize: '0.78rem',
                            fontWeight: 700,
                            color: isJoin ? 'var(--accent-laurel)' : 'var(--accent-terracotta)',
                          }}
                        >
                          {isJoin ? '+Join' : '-Leave'}
                        </div>
                        <div className="mono" style={{ fontSize: '0.68rem', color: 'var(--ink-muted)', marginTop: '2px' }}>
                          {ev.timestamp ? formatWibClock(ev.timestamp) : ''}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Top Text & Voice Channels Breakdown */}
      <div className="stats-split-grid" style={{ paddingTop: '28px', borderTop: '1px solid var(--rule-hairline)' }}>
        <ChannelRankBlock
          kicker="Channel Teks"
          title="Top Chat Channels"
          channels={analytics.textChannels}
          isWeekly={isWeekly}
          isVoice={false}
        />
        <ChannelRankBlock
          kicker="Ruang Suara"
          title="Top Voice Channels"
          channels={analytics.voiceChannels}
          isWeekly={isWeekly}
          isVoice
        />
      </div>

      {/* GOD Tier Split, Top Contributors & Live Activity Stream */}
      <div className="stats-split-grid" style={{ paddingTop: '34px', marginTop: '32px', borderTop: '1px solid var(--rule-hairline)' }}>
        {/* Left: GOD Order Proportion + Top Contributors */}
        <div>
          <span className="kicker">
            <Award size={12} /> Kontribusi Hierarki &amp; Citizen
          </span>
          <h3 style={{ fontSize: '1.55rem', marginTop: '4px', marginBottom: '14px' }}>
            Porsi Aktivitas GOD &amp; Mortal
          </h3>

          {/* Stacked Proportion Bar (Zero Dashed Lines, Border Radius) */}
          <div className="stats-tier-bar" role="img" aria-label="Proporsi XP per Order">
            {analytics.tierBreakdown.map((item) => {
              const pct = Math.max(2, (item.xp / totalTierXp) * 100);
              const meta = getTierMeta(item.tier);
              return (
                <div
                  key={item.tier}
                  title={`${item.tier}: ${item.xp.toLocaleString()} XP (${item.members} tracked)`}
                  style={{
                    width: `${pct}%`,
                    background: `var(--tier-${meta.id.toLowerCase()}, ${meta.accent})`,
                    transition: 'width 0.5s cubic-bezier(0.22, 1, 0.36, 1)',
                  }}
                />
              );
            })}
          </div>

          <div className="stats-tier-legend">
            {analytics.tierBreakdown.map((item) => {
              const sharePct = Math.round((item.xp / totalTierXp) * 100);
              return (
                <div key={item.tier} className="stats-tier-row">
                  <TierBadge tier={item.tier} />
                  <span className="mono" style={{ fontSize: '0.78rem', color: 'var(--ink-secondary)' }}>
                    {item.messages.toLocaleString()} chat | {formatVoiceDuration(item.voiceMinutes)}
                  </span>
                  <span className="mono" style={{ fontSize: '0.78rem', fontWeight: 700 }}>
                    {sharePct}%
                  </span>
                </div>
              );
            })}
          </div>

          <h4 style={{ fontSize: '1.25rem', marginTop: '28px', marginBottom: '10px' }}>
            Top Aktif Citizens (Chat vs Voice)
          </h4>
          <div className="stream-list">
            {analytics.topContributors.slice(0, 5).map((m, i) => {
              const chatXp = Number(m.chatXp ?? Math.round((m.xp || 0) * 0.55)) || 0;
              const voiceXp = Number(m.voiceXp ?? Math.max(0, (m.xp || 0) - chatXp)) || 0;
              const sumXp = chatXp + voiceXp;
              const chatWidth = sumXp > 0 ? Math.round((chatXp / sumXp) * 100) : 0;
              const voiceWidth = sumXp > 0 ? 100 - chatWidth : 0;
              return (
                <div key={m.id || i} style={{ padding: '11px 0', borderBottom: '1px solid var(--rule-hairline)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                      <span className="mono" style={{ fontSize: '0.76rem', color: 'var(--ink-muted)', width: '22px' }}>
                        #{i + 1}
                      </span>
                      <img src={m.avatar} alt={m.displayName} className="avatar-circle" />
                      <span style={{ fontWeight: 600, fontSize: '0.9rem' }}>{m.displayName}</span>
                      <TierBadge tier={m.tier} />
                    </div>
                    <span className="mono" style={{ fontSize: '0.78rem', color: 'var(--ink-secondary)' }}>
                      {(m.messages || 0).toLocaleString()} chat | {formatVoiceDuration(m.voiceMinutes || 0)}
                    </span>
                  </div>
                  <div className="stats-dual-mini-bar" style={{ marginTop: '7px' }}>
                    <div style={{ width: `${chatWidth}%`, background: 'var(--accent-cobalt)' }} />
                    <div style={{ width: `${voiceWidth}%`, background: 'var(--accent-laurel)' }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right: Realtime Activity Stream */}
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '14px' }}>
            <div>
              <span className="kicker">
                <Clock size={12} /> Stream Peristiwa Bot
              </span>
              <h3 style={{ fontSize: '1.55rem', marginTop: '4px' }}>Live Pulse Log</h3>
            </div>
            <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>
              {activityStats?.updatedAt
                ? `Sync ${formatWibClock(activityStats.updatedAt)}`
                : 'Listening'}
            </span>
          </div>

          <div className="stream-list">
            {analytics.liveFeed.length === 0 ? (
              <p style={{ color: 'var(--ink-muted)', fontSize: '0.88rem' }}>
                Menunggu aktivitas member dari Discord Bot...
              </p>
            ) : (
              analytics.liveFeed.slice(0, 8).map((ev) => (
                <div key={ev.id} className="stats-pulse-row">
                  <div className="stats-pulse-icon">{formatPulseIcon(ev.type)}</div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: '0.9rem' }}>{ev.actor}</strong>
                      {ev.tier && ev.tier !== 'Bot' && <TierBadge tier={ev.tier} />}
                      {ev.tier === 'Bot' && (
                        <span className="tier-mark mono" style={{ '--tier-color': 'var(--accent-cobalt)' }}>
                          Bot
                        </span>
                      )}
                    </div>
                    <p style={{ fontSize: '0.82rem', color: 'var(--ink-secondary)', marginTop: '2px' }}>
                      {ev.detail}
                    </p>
                  </div>
                  <div style={{ textAlign: 'right', flexShrink: 0 }}>
                    <div className="mono" style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--ink-primary)' }}>
                      {ev.metric}
                    </div>
                    <div className="mono" style={{ fontSize: '0.68rem', color: 'var(--ink-muted)', marginTop: '2px' }}>
                      {ev.timestamp ? formatWibClock(ev.timestamp) : ''}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
