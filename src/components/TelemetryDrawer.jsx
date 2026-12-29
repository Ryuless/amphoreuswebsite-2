import { Radio, X } from 'lucide-react';
import { useAmphoreus } from '../context/AmphoreusContext';
import AmphoreusLogo from './AmphoreusLogo';

export default function TelemetryDrawer() {
  const {
    telemetryOpen,
    setTelemetryOpen,
    botStatus,
    staff,
    liveSyncSource,
    leaderboard,
    events,
    gamesConnections,
    networkTelemetry,
  } = useAmphoreus();

  if (!telemetryOpen) return null;

  return (
    <div
      className="scrim-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Status Koneksi Bot Discord & Server"
      onClick={() => setTelemetryOpen(false)}
    >
      <aside className="side-drawer" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <AmphoreusLogo size={34} showText={false} />
            <div>
              <h2 style={{ fontSize: '1.8rem', lineHeight: 1.05 }}>Status Koneksi</h2>
            </div>
          </div>
          <button type="button" onClick={() => setTelemetryOpen(false)} aria-label="Tutup panel">
            <X size={20} color="var(--ink-secondary)" />
          </button>
        </div>

        <div style={{ marginTop: '24px', display: 'flex', alignItems: 'center', gap: '10px', color: 'var(--accent-laurel)' }}>
          <Radio size={16} />
          <span className="mono" style={{ fontSize: '0.78rem', fontWeight: 600 }}>
            {liveSyncSource === 'mongodb' ? 'Terhubung ke Server · Live' : 'Mode Pratinjau Lokal'}
          </span>
        </div>

        <div className="stream-list" style={{ marginTop: '20px' }}>
          {[
            ['Bot Discord', `${botStatus.botTag}`],
            ['Status Bot', botStatus.online ? 'Online' : 'Offline'],
            ['Latensi Server', `${botStatus.pingMs} ms`],
            ['Sedang Online', `${botStatus.onlineCount} Member${botStatus.presenceIntentActive === false ? ' (Perkiraan)' : ''}`],
            ['Total Dewan GOD', `${staff.length}`],
            ['Total Member (Discord)', `${botStatus.humanCount}`],
            [
              'Bot Discord',
              typeof botStatus.activeBotCount === 'number'
                ? `${botStatus.activeBotCount} Aktif / ${botStatus.botCount} Total`
                : `${botStatus.botCount} Total`,
            ],
            [
              'Pelacakan Kehadiran',
              botStatus.presenceIntentActive
                ? 'Sinkron Langsung'
                : 'Mode Perkiraan',
            ],
            ['Total Akun Discord', `${botStatus.memberCount}`],
            ['Aktif di Voice', `${botStatus.voiceActiveCount}`],
            ['Member Terdata', `${leaderboard.length}`],
            ['Event Aktif', `${events.length}`],
            ['Akun Game Terhubung', `${gamesConnections.length}`],
            [
              'Jaringan Pengguna',
              networkTelemetry
                ? `${networkTelemetry.effectiveLabel} · ${networkTelemetry.downlinkLabel} · ${networkTelemetry.rttMs} ms`
                : 'Mengukur...',
            ],
            ['Update Terakhir', botStatus.lastHeartbeat ? new Date(botStatus.lastHeartbeat).toLocaleTimeString() : 'Menunggu...'],
          ].map(([label, val]) => (
            <div
              key={label}
              className="stream-row"
              style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', padding: '14px 0' }}
            >
              <span style={{ fontSize: '0.84rem', color: 'var(--ink-muted)' }}>{label}</span>
              <span className="mono" style={{ fontSize: '0.86rem', fontWeight: 600 }}>{val}</span>
            </div>
          ))}
        </div>

        <div style={{ marginTop: '26px' }}>
          <span className="section-sublabel">Bagian Data Tersinkron</span>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '14px', marginTop: '12px' }} className="mono">
            {(botStatus.syncedCollections || []).map((col) => (
              <span key={col} style={{ fontSize: '0.76rem', borderBottom: '1px solid var(--rule-strong)', paddingBottom: '2px' }}>
                {col}
              </span>
            ))}
          </div>
        </div>
      </aside>
    </div>
  );
}
