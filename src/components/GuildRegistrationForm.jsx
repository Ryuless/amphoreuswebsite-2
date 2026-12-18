import { useState } from 'react';
import { Compass } from 'lucide-react';
import { useAmphoreus } from '../context/AmphoreusContext';
import {
  GUILD_CLASSES,
  GUILD_RACES,
  getClassMeta,
  getRaceMeta,
  getStarterCoinsForRace,
} from '../utils/reputationHelpers';

export default function GuildRegistrationForm({ onSuccess }) {
  const { registerAdventurer } = useAmphoreus();
  const [selectedRace, setSelectedRace] = useState('Human');
  const [selectedClass, setSelectedClass] = useState('Swordman');
  const [onboardingStep, setOnboardingStep] = useState(1);
  const [specialtyNote, setSpecialtyNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleRegister = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    try {
      const ok = await registerAdventurer({
        guildRace: selectedRace,
        guildClass: selectedClass,
        specialtyNote,
      });
      if (ok) {
        setSpecialtyNote('');
        if (onSuccess) onSuccess();
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: '14px' }}>
        <div className="stats-pill-group" role="tablist" aria-label="Langkah registrasi Human">
          <button
            type="button"
            role="tab"
            aria-selected={onboardingStep === 1}
            className={`stats-pill-btn ${onboardingStep === 1 ? 'active' : ''}`}
            onClick={() => setOnboardingStep(1)}
          >
            1. Pilih Ras ({selectedRace})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={onboardingStep === 2}
            className={`stats-pill-btn ${onboardingStep === 2 ? 'active' : ''}`}
            onClick={() => setOnboardingStep(2)}
          >
            2. Pilih Class ({selectedClass})
          </button>
        </div>
      </div>

      <form onSubmit={handleRegister} style={{ marginTop: '20px' }}>
        {onboardingStep === 1 ? (
          <div key="step-race" className="page-transition">
            <div className="field-label" style={{ marginBottom: '12px' }}>
              Langkah 1 dari 2 — Pilih Ras Asal Amphoreus
            </div>
            <div className="guild-class-list">
              {GUILD_RACES.map((race) => {
                const active = selectedRace === race.id;
                return (
                  <button
                    key={race.id}
                    type="button"
                    onClick={() => setSelectedRace(race.id)}
                    className={`guild-class-option ${active ? 'active' : ''}`}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
                      <strong style={{ fontSize: '1.05rem' }}>{race.label}</strong>
                      <span className="mono" style={{ fontSize: '0.68rem', color: active ? 'var(--accent-terracotta)' : 'var(--ink-muted)' }}>
                        {active ? 'TERPILIH' : race.origin}
                      </span>
                    </div>
                    <div style={{ fontSize: '0.84rem', color: 'var(--ink-secondary)', marginTop: '5px', lineHeight: 1.5 }}>
                      {race.summary}
                    </div>
                    <div className="mono" style={{ fontSize: '0.72rem', color: 'var(--accent-bronze)', marginTop: '8px', fontWeight: 600 }}>
                      {race.trait}
                    </div>
                  </button>
                );
              })}
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '16px', marginTop: '20px' }}>
              <div className="mono" style={{ fontSize: '0.76rem', color: 'var(--ink-secondary)' }}>
                Ras aktif: <strong>{selectedRace}</strong> — {getRaceMeta(selectedRace).trait}
              </div>
              <button type="button" className="action-primary" onClick={() => setOnboardingStep(2)}>
                <span>Lanjut: Pilih Class ({selectedClass})</span>
              </button>
            </div>
          </div>
        ) : (
          <div key="step-class" className="page-transition">
            <div className="field-label" style={{ marginBottom: '12px' }}>
              Langkah 2 dari 2 — Pilih Specialization Class
            </div>
            <div className="guild-class-list">
              {GUILD_CLASSES.map((cls) => {
                const active = selectedClass === cls.id;
                return (
                  <button
                    key={cls.id}
                    type="button"
                    onClick={() => setSelectedClass(cls.id)}
                    className={`guild-class-option ${active ? 'active' : ''}`}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
                      <strong style={{ fontSize: '1.05rem' }}>{cls.label}</strong>
                      <span className="mono" style={{ fontSize: '0.68rem', color: active ? 'var(--accent-terracotta)' : 'var(--ink-muted)' }}>
                        {active ? 'TERPILIH' : 'SELECT'}
                      </span>
                    </div>
                    <div style={{ fontSize: '0.84rem', color: 'var(--ink-secondary)', marginTop: '5px', lineHeight: 1.5 }}>
                      {cls.focus}
                    </div>
                    <div className="mono" style={{ fontSize: '0.72rem', color: 'var(--accent-laurel)', marginTop: '8px', fontWeight: 600 }}>
                      {cls.perk}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="inline-form-grid" style={{ marginTop: '18px' }}>
              <div className="field-stack">
                <label className="field-label" htmlFor="adv-note">Motto / Fokus Petualangan</label>
                <input
                  id="adv-note"
                  className="field-line"
                  placeholder="Misal: Siap raid co-op & lore archives setiap malam"
                  value={specialtyNote}
                  onChange={(e) => setSpecialtyNote(e.target.value)}
                />
              </div>
              <div className="field-stack">
                <span className="field-label">Pratinjau Identitas</span>
                <div style={{ paddingTop: '8px', fontWeight: 700, fontSize: '1.06rem' }}>
                  {selectedRace} · {selectedClass}
                </div>
                <div className="mono" style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>
                  {getRaceMeta(selectedRace).trait} | {getClassMeta(selectedClass).perk}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '14px', flexWrap: 'wrap', marginTop: '12px' }}>
              <button type="button" className="action-outline" onClick={() => setOnboardingStep(1)}>
                <span>Ganti Ras ({selectedRace})</span>
              </button>
              <button type="submit" className="action-primary" disabled={submitting}>
                <Compass size={15} />
                <span>
                  {submitting
                    ? 'Menyimpan ke Firebase...'
                    : `Selesaikan Pendaftaran (+${getStarterCoinsForRace(selectedRace)} Coins, +25 Rep, Title Guild Pioneer)`}
                </span>
              </button>
            </div>
          </div>
        )}
      </form>
    </div>
  );
}
