import { useState } from 'react';
import { Compass, ExternalLink, ShieldCheck, UserPlus, X } from 'lucide-react';
import { useAmphoreus } from '../context/AmphoreusContext';
import { DEMO_DISCORD_PERSONAS, isDiscordOAuthConfigured } from '../utils/discordAuth';
import AmphoreusLogo from './AmphoreusLogo';
import TierBadge from './TierBadge';

export default function DiscordAuthModal() {
  const {
    authModalOpen,
    setAuthModalOpen,
    loginWithDiscordOAuth,
    loginWithPersona,
    signInNewHuman,
    getMemberAdventurer,
  } = useAmphoreus();

  const [newHumanForm, setNewHumanForm] = useState({ displayName: '', username: '' });

  if (!authModalOpen) return null;

  const oauthReady = isDiscordOAuthConfigured();

  const handleNewHumanSubmit = async (e) => {
    e.preventDefault();
    await signInNewHuman(newHumanForm);
    setNewHumanForm({ displayName: '', username: '' });
  };

  return (
    <div className="scrim-center" role="dialog" aria-modal="true" aria-label="Discord Authentication" onClick={() => setAuthModalOpen(false)}>
      <div className="center-sheet" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '16px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
            <AmphoreusLogo size={42} showText={false} />
            <div>
              <span className="kicker">Discord Authentication</span>
              <h2 style={{ fontSize: '2.35rem', lineHeight: 1, marginTop: '4px' }}>Enter Amphoreus</h2>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setAuthModalOpen(false)}
            aria-label="Close modal"
            style={{ padding: '6px', color: 'var(--ink-secondary)' }}
          >
            <X size={20} />
          </button>
        </div>

        <p style={{ color: 'var(--ink-secondary)', marginTop: '14px', fontSize: '0.94rem', lineHeight: 1.65 }}>
          Masuk dengan Discord atau daftar sebagai <strong>Human Baru</strong> untuk memilih{' '}
          <strong>Ras &amp; Class</strong> Adventurer Guild, membuka seluruh halaman website dan seluruh command
          Discord Bot, serta mengklaim quest.
        </p>

        <div
          style={{
            marginTop: '20px',
            padding: '16px 0',
            borderTop: '1px solid var(--rule-hairline)',
            borderBottom: '1px solid var(--rule-hairline)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '16px',
            flexWrap: 'wrap',
          }}
        >
          <div>
            <div style={{ fontWeight: 600 }}>Official Discord OAuth2</div>
            <div className="mono" style={{ fontSize: '0.72rem', color: 'var(--ink-muted)', marginTop: '4px' }}>
              {oauthReady
                ? 'OAuth Client ID configured'
                : 'Client ID not set in .env; daftar Human Baru atau pilih Persona'}
            </div>
          </div>
          <button type="button" className="action-primary" onClick={loginWithDiscordOAuth}>
            <span>Continue with Discord</span>
            <ExternalLink size={15} />
          </button>
        </div>

        {/* New Human Registration Form -> Redirects immediately to Race & Class selection */}
        <form
          onSubmit={handleNewHumanSubmit}
          style={{
            marginTop: '18px',
            paddingBottom: '18px',
            borderBottom: '1px solid var(--rule-hairline)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
            <UserPlus size={15} color="var(--accent-laurel)" />
            <span className="kicker">Daftar Human Baru (Pilih Ras &amp; Class)</span>
          </div>
          <div className="inline-form-grid" style={{ margin: '10px 0 12px', gap: '14px' }}>
            <div className="field-stack">
              <label className="field-label" htmlFor="auth-new-name">Nama Panggilan Citizen</label>
              <input
                id="auth-new-name"
                required
                className="field-line"
                placeholder="Contoh: Kaeden Dawn"
                value={newHumanForm.displayName}
                onChange={(e) => setNewHumanForm({ ...newHumanForm, displayName: e.target.value })}
              />
            </div>
            <div className="field-stack">
              <label className="field-label" htmlFor="auth-new-user">Username Discord</label>
              <input
                id="auth-new-user"
                required
                className="field-line"
                placeholder="contoh: kaeden.star"
                value={newHumanForm.username}
                onChange={(e) => setNewHumanForm({ ...newHumanForm, username: e.target.value })}
              />
            </div>
          </div>
          <button type="submit" className="action-outline" style={{ fontSize: '0.82rem' }}>
            <Compass size={14} />
            <span>Daftar &amp; Lanjut Pilih Ras + Class</span>
          </button>
        </form>

        <div style={{ marginTop: '20px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px' }}>
            <ShieldCheck size={16} color="var(--accent-terracotta)" />
            <span className="kicker">Realm Persona Switcher</span>
          </div>

          <div className="stream-list">
            {DEMO_DISCORD_PERSONAS.map((persona) => {
              const advMatch = getMemberAdventurer(persona.discordId, persona.username);
              const registered = Boolean(advMatch?.guildRace && advMatch?.guildClass);
              return (
                <button
                  key={persona.id}
                  type="button"
                  className="stream-row interactive"
                  onClick={() => loginWithPersona(persona)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '16px',
                    width: '100%',
                    textAlign: 'left',
                    padding: '13px 4px',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <img src={persona.avatar} alt={persona.displayName} className="avatar-circle" />
                    <div>
                      <div style={{ fontWeight: 600, fontSize: '0.94rem' }}>{persona.displayName}</div>
                      <div className="mono" style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>
                        @{persona.username} | {registered ? `${advMatch.guildRace} · ${advMatch.guildClass}` : 'Baru — Pilih Ras & Class'}
                      </div>
                    </div>
                  </div>
                  <TierBadge tier={persona.tier} showRank />
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
