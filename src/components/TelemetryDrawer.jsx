import { Radio, Shield, X } from 'lucide-react';
import { useAmphoreus } from '../context/AmphoreusContext';
import AmphoreusLogo from './AmphoreusLogo';

export default function TelemetryDrawer() {
  const {
    telemetryOpen,
    setTelemetryOpen,
    botStatus,
    staff,
    liveSyncSource,
    canAccessAdmin,
    navigate,
    leaderboard,
    events,
    gamesConnections,
  } = useAmphoreus();

  if (!telemetryOpen) return null;

  return (
    <div
      className="scrim-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Live Discord and Firebase Telemetry"
      onClick={() => setTelemetryOpen(false)}
    >
      <aside className="side-drawer" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <AmphoreusLogo size={34} showText={false} />
            <div>
              <span className="kicker">Oracle Bridge</span>
              <h2 style={{ fontSize: '1.9rem', lineHeight: 1 }}>Live Telemetry</h2>
            </div>
          </div>
          <button type="button" onClick={() => setTelemetryOpen(false)} aria-label="Close drawer">
            <X size={20} color="var(--ink-secondary)" />
          </button>
        </div>

        <div style={{ marginTop: '24px', display: 'flex', alignItems: 'center', gap: '10px', color: 'var(--accent-laurel)' }}>
          <Radio size={16} />
          <span className="mono" style={{ fontSize: '0.78rem', fontWeight: 600 }}>
            {liveSyncSource === 'firebase' ? 'FIRESTORE REALTIME STREAM ACTIVE' : 'LOCAL REALTIME PREVIEW ACTIVE'}
          </span>
        </div>

        <div className="stream-list" style={{ marginTop: '20px' }}>
          {[
            ['Discord Bot', `${botStatus.botTag}`],
            ['Bridge Status', botStatus.online ? 'ONLINE' : 'DISCONNECTED'],
            ['WebSocket Latency', `${botStatus.pingMs} ms`],
            ['Online Now', `${botStatus.onlineCount} Users${botStatus.presenceIntentActive === false ? ' (Est.)' : ''}`],
            ['GOD Council Total', `${staff.length}`],
            ['Total Humans (Discord)', `${botStatus.humanCount}`],
            [
              'Discord Bots',
              typeof botStatus.activeBotCount === 'number'
                ? `${botStatus.activeBotCount} Active / ${botStatus.botCount} Total`
                : `${botStatus.botCount} Total`,
            ],
            [
              'Presence Tracking',
              botStatus.presenceIntentActive
                ? 'EXACT GATEWAY REALTIME'
                : 'REST APPROX (Enable Presence Intent)',
            ],
            ['Total Discord Accounts', `${botStatus.memberCount}`],
            ['Active in Voice', `${botStatus.voiceActiveCount}`],
            ['Tracked Citizens', `${leaderboard.length}`],
            ['Active Events', `${events.length}`],
            ['Linked Game UIDs', `${gamesConnections.length}`],
            ['Last Heartbeat', botStatus.lastHeartbeat ? new Date(botStatus.lastHeartbeat).toLocaleTimeString() : 'Menunggu...'],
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
          <span className="kicker">Synced Firestore Collections</span>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '14px', marginTop: '12px' }} className="mono">
            {(botStatus.syncedCollections || []).map((col) => (
              <span key={col} style={{ fontSize: '0.76rem', borderBottom: '1px solid var(--rule-strong)', paddingBottom: '2px' }}>
                {col}
              </span>
            ))}
          </div>
        </div>

        {canAccessAdmin && (
          <button
            type="button"
            className="action-primary"
            style={{ marginTop: '30px', width: '100%', justifyContent: 'center' }}
            onClick={() => {
              setTelemetryOpen(false);
              navigate('admin');
            }}
          >
            <Shield size={16} />
            <span>Open GOD Admin Console</span>
          </button>
        )}
      </aside>
    </div>
  );
}
