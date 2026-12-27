import { ArrowUpRight, Lock } from 'lucide-react';
import { useAmphoreus } from '../context/AmphoreusContext';
import { DISCORD_CONFIG } from '../utils/discordAuth';
import AmphoreusLogo from './AmphoreusLogo';

export default function FooterShell() {
  const { navigate, botStatus, liveSyncSource, setTelemetryOpen, isGuildRegistered } = useAmphoreus();

  return (
    <footer className="site-footer">
      <div className="wrap">
        <div className="footer-columns">
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <AmphoreusLogo size={42} showText onDark />
            <p style={{ color: 'rgba(244,239,230,0.72)', fontSize: '0.92rem', maxWidth: '38ch', lineHeight: 1.65 }}>
              Sanctuary for lorekeepers, co-op squads, and visual creators across the Amphoreus Universe.
              Synchronized directly with our Discord Oracle bot via MongoDB.
            </p>
            <div style={{ display: 'flex', gap: '18px', alignItems: 'center', flexWrap: 'wrap' }}>
              <a
                href={DISCORD_CONFIG.inviteUrl}
                target="_blank"
                rel="noreferrer"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  borderBottom: '1px solid rgba(244,239,230,0.45)',
                  paddingBottom: '4px',
                  fontSize: '0.86rem',
                  fontWeight: 600,
                }}
              >
                <span>Enter Discord Realm</span>
                <ArrowUpRight size={15} />
              </a>
              <button
                type="button"
                onClick={() => setTelemetryOpen(true)}
                style={{
                  fontSize: '0.82rem',
                  color: '#77b795',
                  fontWeight: 600,
                }}
              >
                Bot Telemetry
              </button>
            </div>
          </div>

          <div>
            <p style={{ color: '#deb162', fontWeight: 600, fontSize: '0.88rem', marginBottom: '14px' }}>Explore</p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '9px', alignItems: 'flex-start' }}>
              {[
                ['home', 'Home'],
                ['galery', 'Galery'],
                ['games-connection', 'Games Connection'],
                ['leaderboard', 'Leaderboard'],
                ['guild', 'Adventurer Guild'],
                ['shop', 'Treasury Shop'],
                ['transfer', 'Transfer Coins'],
              ].map(([id, label]) => {
                const locked = !isGuildRegistered && id !== 'home';
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => navigate(id)}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      color: locked ? 'rgba(244,239,230,0.48)' : 'rgba(244,239,230,0.78)',
                      fontSize: '0.9rem',
                    }}
                  >
                    <span>{label}</span>
                    {locked && <Lock size={11} aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <p style={{ color: '#deb162', fontWeight: 600, fontSize: '0.88rem', marginBottom: '14px' }}>Chronicles</p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '9px', alignItems: 'flex-start' }}>
              {[
                ['staff', 'Staff (GOD Pantheon)'],
                ['event', 'Event'],
                ['agenda', 'Agenda'],
                ['annocement', 'Annocement'],
                ['wiki', 'Wiki & Panduan'],
              ].map(([id, label]) => {
                const locked = !isGuildRegistered && id !== 'home';
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => navigate(id)}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      color: locked ? 'rgba(244,239,230,0.48)' : 'rgba(244,239,230,0.78)',
                      fontSize: '0.9rem',
                    }}
                  >
                    <span>{label}</span>
                    {locked && <Lock size={11} aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <p style={{ color: '#deb162', fontWeight: 600, fontSize: '0.88rem', marginBottom: '14px' }}>GOD Hierarchy</p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '0.88rem', color: 'rgba(244,239,230,0.74)' }}>
              <span>I. Primodial (Apex Sovereign)</span>
              <span>II. Titan (Pillar Wardens)</span>
              <span>III. Olimpus (Sanctum Curators)</span>
              <span>IV. Demigod (Heralds & Marshals)</span>
            </div>
          </div>
        </div>

        <div
          className="mono"
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '12px',
            paddingTop: '24px',
            fontSize: '0.74rem',
            color: 'rgba(244,239,230,0.52)',
          }}
        >
          <span>AMPHOREUS UNIVERSE DISCORD COMMUNITY</span>
          <span>
            ORACLE BOT {botStatus.version} | {liveSyncSource === 'mongodb' ? 'MONGODB LIVE' : 'LOCAL REALTIME PREVIEW'}
          </span>
        </div>
      </div>
    </footer>
  );
}
