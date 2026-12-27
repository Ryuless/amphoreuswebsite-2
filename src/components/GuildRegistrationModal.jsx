import { useCallback, useEffect, useRef, useState } from 'react';
import { Lock } from 'lucide-react';
import { useAmphoreus } from '../context/AmphoreusContext';
import AmphoreusLogo from './AmphoreusLogo';
import GuildRegistrationForm from './GuildRegistrationForm';

export default function GuildRegistrationModal() {
  const {
    guildModalOpen,
    guildPromptTick,
    currentUser,
    isGuildRegistered,
    notify,
  } = useAmphoreus();

  const [localNotice, setLocalNotice] = useState(false);
  const sheetRef = useRef(null);

  const replayShake = useCallback(() => {
    const el = sheetRef.current;
    if (!el) return;
    el.classList.remove('is-shaking');
    void el.offsetWidth;
    el.classList.add('is-shaking');
  }, []);

  const triggerLockedNotice = useCallback(() => {
    setLocalNotice(true);
    replayShake();
  }, [replayShake]);

  useEffect(() => {
    if (!guildModalOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        triggerLockedNotice();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [guildModalOpen, triggerLockedNotice]);

  useEffect(() => {
    if (guildPromptTick > 0 && guildModalOpen) {
      replayShake();
    }
  }, [guildPromptTick, guildModalOpen, replayShake]);

  if (!guildModalOpen || !currentUser || currentUser.isBot || isGuildRegistered) {
    return null;
  }

  const showLockedNotice = localNotice || guildPromptTick > 0;

  return (
    <div
      className="scrim-center"
      role="dialog"
      aria-modal="true"
      aria-label="Pemilihan Ras dan Class Adventurer Guild (Wajib)"
      onClick={triggerLockedNotice}
    >
      <div
        ref={sheetRef}
        className="center-sheet"
        style={{ maxWidth: '820px', maxHeight: '88vh', overflowY: 'auto' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: '16px',
            flexWrap: 'wrap',
            paddingBottom: '18px',
            borderBottom: '1px solid var(--rule-hairline)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
            <AmphoreusLogo size={40} showText={false} />
            <div>
              <h2 style={{ fontSize: '2.05rem', lineHeight: 1.05 }}>
                Pilih Ras &amp; Class Anda
              </h2>
              <span style={{ display: 'block', fontSize: '0.78rem', color: 'var(--ink-muted)', marginTop: '4px' }}>
                Wajib sekali setelah daftar Discord
              </span>
            </div>
          </div>

          <div className="guild-lock-pill mono">
            <Lock size={12} aria-hidden="true" />
            <span>TIDAK DAPAT DITUTUP</span>
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '12px',
            padding: '14px 0',
            borderBottom: '1px solid var(--rule-hairline)',
          }}
        >
          <img src={currentUser.avatar} alt={currentUser.displayName} className="avatar-circle" />
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 700, fontSize: '0.96rem' }}>{currentUser.displayName}</div>
            <div className="mono" style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>
              @{currentUser.username} · Sesi Discord Terhubung
            </div>
          </div>
        </div>

        {showLockedNotice && (
          <div className="guild-lock-warning" role="alert">
            <Lock size={14} aria-hidden="true" />
            <span>
              Pemilihan Ras &amp; Class wajib diselesaikan terlebih dahulu dan hanya muncul satu kali saat pendaftaran awal.
            </span>
          </div>
        )}

        <div style={{ paddingTop: '16px' }}>
          <p style={{ color: 'var(--ink-secondary)', lineHeight: 1.65, marginBottom: '18px' }}>
            Selesaikan pemilihan <strong>Ras</strong> dan <strong>Class</strong> sekali ini untuk mengaktifkan
            identitas <strong>Adventurer Guild</strong> Anda serta membuka seluruh halaman website dan semua command
            Discord Bot.
          </p>

          <GuildRegistrationForm
            onSuccess={() => {
              setLocalNotice(false);
              notify(
                'Identitas Ras & Class resmi terdaftar! Seluruh halaman website dan command Discord kini terbuka.',
                'success'
              );
            }}
          />
        </div>
      </div>
    </div>
  );
}
