import { Compass, ShieldAlert, X } from 'lucide-react';
import { useAmphoreus } from '../context/AmphoreusContext';
import AmphoreusLogo from './AmphoreusLogo';
import GuildRegistrationForm from './GuildRegistrationForm';

export default function GuildRegistrationModal() {
  const {
    guildModalOpen,
    setGuildModalOpen,
    currentUser,
    isGuildRegistered,
    setAuthModalOpen,
    notify,
  } = useAmphoreus();

  if (!guildModalOpen) return null;

  return (
    <div
      className="scrim-center"
      role="dialog"
      aria-modal="true"
      aria-label="Pendaftaran Adventurer Guild"
      onClick={() => setGuildModalOpen(false)}
    >
      <div
        className="center-sheet"
        style={{ maxWidth: '820px', maxHeight: '88vh', overflowY: 'auto' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '16px', paddingBottom: '18px', borderBottom: '1px solid var(--rule-hairline)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
            <AmphoreusLogo size={40} showText={false} />
            <div>
              <span className="kicker">Gerbang Akses Website &amp; Discord Bot</span>
              <h2 style={{ fontSize: '2.1rem', lineHeight: 1.05, marginTop: '4px' }}>
                Daftar Adventurer Guild
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setGuildModalOpen(false)}
            aria-label="Tutup modal pendaftaran Guild"
            style={{ padding: '6px', color: 'var(--ink-secondary)' }}
          >
            <X size={20} />
          </button>
        </div>

        {!currentUser ? (
          <div style={{ padding: '24px 0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '16px' }}>
            <p style={{ color: 'var(--ink-secondary)', maxWidth: '50ch', lineHeight: 1.6 }}>
              Login dengan akun Discord Anda terlebih dahulu sebelum memilih Ras &amp; Class Adventurer Guild.
            </p>
            <button
              type="button"
              className="action-primary"
              onClick={() => {
                setGuildModalOpen(false);
                setAuthModalOpen(true);
              }}
            >
              <Compass size={15} />
              <span>Login Discord</span>
            </button>
          </div>
        ) : currentUser.isBot ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px', padding: '24px 0' }}>
            <ShieldAlert size={22} color="var(--accent-terracotta)" />
            <div>
              <strong>Akses Ditolak — Akun Bot Terdeteksi</strong>
              <p style={{ color: 'var(--ink-secondary)', fontSize: '0.9rem', marginTop: '4px' }}>
                Sistem Adventurer Guild hanya diperuntukkan bagi member manusia (Human Citizens).
              </p>
            </div>
          </div>
        ) : isGuildRegistered ? (
          <div style={{ padding: '22px 0' }}>
            <p style={{ color: 'var(--ink-secondary)', lineHeight: 1.6 }}>
              Akun <strong>{currentUser.displayName}</strong> sudah terdaftar di Adventurer Guild. Seluruh halaman website dan command Discord Bot telah terbuka.
            </p>
            <button
              type="button"
              className="action-primary"
              style={{ marginTop: '14px' }}
              onClick={() => setGuildModalOpen(false)}
            >
              Lanjut Menjelajahi Website
            </button>
          </div>
        ) : (
          <div style={{ paddingTop: '18px' }}>
            <p style={{ color: 'var(--ink-secondary)', lineHeight: 1.65, marginBottom: '18px' }}>
              Akun <strong>{currentUser.displayName}</strong> terverifikasi sebagai Human Citizen. Pilih{' '}
              <strong>Ras</strong> dan <strong>Class</strong> di bawah untuk membuka akses seluruh halaman website serta seluruh command Discord Bot secara real-time.
            </p>

            <GuildRegistrationForm
              onSuccess={() => {
                setGuildModalOpen(false);
                notify('Pendaftaran Guild selesai! Seluruh halaman website & command Discord kini terbuka.', 'success');
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
