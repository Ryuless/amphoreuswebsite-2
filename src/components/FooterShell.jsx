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
              Portal resmi komunitas Discord Amphoreus Universe untuk tempat mabar, ikut event, pantau peringkat, dan berbagi karya bareng member lain.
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
                <span>Gabung Server Discord</span>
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
                Status Bot &amp; Server
              </button>
            </div>
          </div>

          <div>
            <p style={{ color: '#deb162', fontWeight: 600, fontSize: '0.88rem', marginBottom: '14px' }}>Jelajahi</p>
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
            <p style={{ color: '#deb162', fontWeight: 600, fontSize: '0.88rem', marginBottom: '14px' }}>Komunitas</p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '9px', alignItems: 'flex-start' }}>
              {[
                ['staff', 'Dewan GOD'],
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
            <p style={{ color: '#deb162', fontWeight: 600, fontSize: '0.88rem', marginBottom: '14px' }}>Jajaran Dewan GOD</p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '0.88rem', color: 'rgba(244,239,230,0.74)' }}>
              <span>I. Primodial · Pendiri &amp; Penjaga Utama</span>
              <span>II. Titan · Penggerak Ide &amp; Aktivitas</span>
              <span>III. Olimpus · Penjaga &amp; Hakim Peraturan</span>
              <span>IV. Demigod · Pusat Informasi &amp; Media</span>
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
          <span>KOMUNITAS DISCORD AMPHOREUS UNIVERSE</span>
          <span>
            Bot Oracle {botStatus.version} · {liveSyncSource === 'mongodb' ? 'Terhubung ke Discord · Live' : 'Mode Lokal'}
          </span>
        </div>
      </div>
    </footer>
  );
}
