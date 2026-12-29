import { useEffect, useState } from 'react';
import { ArrowUpRight, Compass, Lock, ShieldCheck, X } from 'lucide-react';
import { useAmphoreus } from '../context/AmphoreusContext';
import { DISCORD_CONFIG, isDiscordOAuthConfigured } from '../utils/discordAuth';
import AmphoreusLogo from './AmphoreusLogo';

const ACCESS_STEPS = [
  {
    numeral: '01',
    title: 'OAuth2 Discord Resmi',
    detail: 'Sinkronisasi profil Discord, foto avatar, dan pangkat GOD Hierarchy langsung dari server.',
    icon: ShieldCheck,
  },
  {
    numeral: '02',
    title: 'Daftar Adventurer Guild',
    detail: 'Pilih Ras & Class satu kali setelah login Discord untuk membuka seluruh menu member.',
    icon: Compass,
  },
  {
    numeral: '03',
    title: 'Buka Seluruh Halaman & Bot',
    detail: 'Akses penuh ke Galery, Leaderboard, Event, Agenda, Annocement, serta seluruh slash command.',
    icon: Lock,
  },
];

export default function DiscordAuthModal() {
  const { authModalOpen, setAuthModalOpen, loginWithDiscordOAuth, botStatus } = useAmphoreus();
  const [activeStepIdx, setActiveStepIdx] = useState(0);

  useEffect(() => {
    if (!authModalOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setAuthModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [authModalOpen, setAuthModalOpen]);

  if (!authModalOpen) return null;

  const oauthReady = isDiscordOAuthConfigured();

  return (
    <div
      className="scrim-center"
      role="dialog"
      aria-modal="true"
      aria-label="Masuk atau Daftar via Discord"
      onClick={() => setAuthModalOpen(false)}
    >
      <div className="center-sheet auth-portal-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="auth-portal-grid">
          {/* Left Emblem & Live Telemetry Sanctuary Column */}
          <aside className="auth-portal-emblem-pane">
            <div className="auth-emblem-header mono">
              <span className="pulse-beacon-wrap">
                <span className={`pulse-beacon ${botStatus.online ? '' : 'offline'}`} aria-hidden="true" />
                <span>{botStatus.online ? 'Bot Online' : 'Menunggu Koneksi'}</span>
              </span>
              <span>Login Discord</span>
            </div>

            <div className="auth-emblem-orbit" aria-hidden="true">
              <div className="auth-emblem-ring outer" />
              <div className="auth-emblem-ring inner" />
              <div className="auth-emblem-core">
                <AmphoreusLogo size={68} showText={false} />
              </div>
            </div>

            <div className="auth-emblem-footer">
              <div className="auth-emblem-stat-row">
                <span className="field-label">Server Discord</span>
                <span style={{ fontWeight: 600, fontSize: '0.9rem' }}>
                  {botStatus.guildName || 'Amphoreus Universe'}
                </span>
              </div>
              <div className="auth-emblem-stat-row">
                <span className="field-label">Jumlah Anggota</span>
                <span className="mono" style={{ fontSize: '0.76rem', color: 'var(--ink-secondary)', fontWeight: 600 }}>
                  {botStatus.humanCount || 0} Member · {botStatus.botCount || 0} Bot
                </span>
              </div>
              <div className="auth-emblem-stat-row">
                <span className="field-label">Aktif Sekarang</span>
                <span className="mono" style={{ fontSize: '0.78rem', color: 'var(--accent-laurel)', fontWeight: 600 }}>
                  {botStatus.onlineCount || 0} Online · {botStatus.voiceActiveCount || 0} Voice
                </span>
              </div>
            </div>
          </aside>

          {/* Right Action & Editorial Authentication Column */}
          <div className="auth-portal-form-pane">
            <div className="auth-portal-topbar" style={{ justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="icon-action"
                onClick={() => setAuthModalOpen(false)}
                aria-label="Tutup popup login"
              >
                <X size={16} />
              </button>
            </div>

            <h2 className="auth-portal-title">
              Masuk ke <span className="auth-title-accent">Amphoreus Universe</span>
            </h2>

            <p style={{ color: 'var(--ink-secondary)', fontSize: '0.92rem', lineHeight: 1.65, marginTop: '10px' }}>
              Masuk atau daftar menggunakan akun Discord resmi untuk membuka seluruh halaman portal dan perintah bot
              Amphoreus Universe.
            </p>

            {/* Interactive 3-Step Sanctuary Access Track */}
            <div className="auth-journey-list" role="list" aria-label="Alur Akses Website & Discord">
              {ACCESS_STEPS.map((step, idx) => {
                const Icon = step.icon;
                const active = activeStepIdx === idx;
                return (
                  <button
                    key={step.numeral}
                    type="button"
                    role="listitem"
                    className={`auth-journey-row ${active ? 'active' : ''}`}
                    onMouseEnter={() => setActiveStepIdx(idx)}
                    onFocus={() => setActiveStepIdx(idx)}
                    onClick={() => setActiveStepIdx(idx)}
                  >
                    <span className="auth-journey-num mono">{step.numeral}</span>
                    <div style={{ flex: 1, minWidth: 0, textAlign: 'left' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 600, fontSize: '0.9rem' }}>
                        <Icon size={14} color={active ? 'var(--accent-terracotta)' : 'var(--ink-muted)'} aria-hidden="true" />
                        <span>{step.title}</span>
                      </div>
                      <p className="auth-journey-detail">{step.detail}</p>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Official Discord OAuth2 Primary Trigger */}
            <div className="auth-portal-actions">
              <button
                type="button"
                className="auth-discord-cta"
                onClick={loginWithDiscordOAuth}
                disabled={!oauthReady}
              >
                <span className="auth-discord-cta-left">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994.021-.041.001-.09-.041-.106a13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028ZM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418Zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418Z" />
                  </svg>
                  <span>Masuk / Daftar via Discord</span>
                </span>
                <ArrowUpRight size={17} className="auth-discord-cta-arrow" />
              </button>

              <div className="auth-portal-footnote">
                <span className="mono" style={{ fontSize: '0.7rem', color: 'var(--ink-muted)' }}>
                  OAuth2 · {oauthReady ? 'Terkoneksi ke Discord App' : 'Client ID belum aktif'}
                </span>
                <a
                  href={DISCORD_CONFIG.inviteUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="auth-invite-link"
                >
                  <span>Gabung Server Discord</span>
                  <ArrowUpRight size={13} />
                </a>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
