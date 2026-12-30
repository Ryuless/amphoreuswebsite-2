import { useEffect, useMemo, useState } from 'react';
import { Coins, Save, Search, X } from 'lucide-react';
import { useAmphoreus } from '../context/AmphoreusContext';
import CustomSelect from './CustomSelect';
import ModalPortal from './ModalPortal';

const COIN_PRESETS = [100, 250, 500, 1000, 5000, -100, -500];

export function CoinsGrantForm({
  idPrefix = 'guild-coins',
  initialTargetId = '',
  onCancel = null,
  onSuccess = null,
  submitLabel = 'Kirim Gold / Coins ke Member',
}) {
  const { leaderboard, adventurers, staff, grantMemberCoins } = useAmphoreus();

  const memberRecords = useMemo(() => {
    const list = [];
    const seenIds = new Set();
    const pushMember = (item, fallbackName, fallbackTier) => {
      const id = String(item?.discordId || item?.id || '').trim();
      if (!id || item?.isBot || seenIds.has(id)) return;
      seenIds.add(id);
      list.push({
        discordId: id,
        displayName: item?.displayName || item?.name || fallbackName || 'Member',
        username:
          item?.username ||
          String(item?.handle || '').replace(/^@/, '') ||
          `member_${id.slice(-4)}`,
        level: item?.level || 1,
        coins: Math.max(0, Number(item?.coins ?? 250) || 0),
        tier: item?.tier || fallbackTier || 'Mortal',
      });
    };

    (leaderboard || []).forEach((m) => pushMember(m, 'Member', 'Mortal'));
    (adventurers || []).forEach((a) => pushMember(a, 'Adventurer', 'Mortal'));
    (staff || []).forEach((s) => pushMember(s, 'Dewan GOD', 'Demigod'));
    return list;
  }, [leaderboard, adventurers, staff]);

  const [memberFilter, setMemberFilter] = useState('');
  const [discordId, setDiscordId] = useState(
    () => String(initialTargetId || '').trim() || memberRecords[0]?.discordId || ''
  );
  const [amount, setAmount] = useState('250');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const activeTargetId = memberRecords.some((m) => m.discordId === discordId)
    ? discordId
    : discordId || memberRecords[0]?.discordId || '';

  const filteredMembers = useMemo(() => {
    const q = memberFilter.trim().toLowerCase();
    if (!q) return memberRecords;
    return memberRecords.filter((m) =>
      `${m.displayName} ${m.username} ${m.tier} ${m.discordId}`.toLowerCase().includes(q)
    );
  }, [memberFilter, memberRecords]);

  const memberOptions = useMemo(
    () =>
      filteredMembers.map((m) => ({
        value: m.discordId,
        label: `${m.displayName} (@${m.username}) · ${m.tier}`,
        hint: `LV ${m.level} · ${m.coins.toLocaleString()} Coins`,
      })),
    [filteredMembers]
  );

  const selectedMember = memberRecords.find((m) => m.discordId === activeTargetId) || null;
  const parsedAmount = Math.round(Number(amount) || 0);
  const currentCoins = selectedMember?.coins ?? 250;
  const projectedCoins = Math.max(0, currentCoins + parsedAmount);
  const trimmedMsg = String(message || '').trim();

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    try {
      const ok = await grantMemberCoins(activeTargetId, parsedAmount, trimmedMsg);
      if (ok !== false) {
        setMessage('');
        onSuccess?.();
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit}>
      <div className="field-stack" style={{ marginBottom: '12px' }}>
        <label className="field-label" htmlFor={`${idPrefix}-search`}>Cari Member Server</label>
        <div className="title-catalog-search" style={{ width: '100%' }}>
          <Search size={14} className="title-catalog-search-icon" aria-hidden="true" />
          <input
            id={`${idPrefix}-search`}
            type="search"
            className="title-catalog-search-input"
            placeholder="Ketik nama, username, atau ID Discord..."
            value={memberFilter}
            onChange={(e) => setMemberFilter(e.target.value)}
          />
          {memberFilter && (
            <button
              type="button"
              className="title-catalog-search-clear"
              aria-label="Hapus filter member"
              onClick={() => setMemberFilter('')}
            >
              <X size={12} />
            </button>
          )}
        </div>
      </div>

      <div className="form-grid-2" style={{ marginBottom: '14px' }}>
        <div className="field-stack">
          <label className="field-label" htmlFor={`${idPrefix}-member`}>Member Penerima</label>
          <CustomSelect
            id={`${idPrefix}-member`}
            value={activeTargetId}
            placeholder={memberOptions.length > 0 ? 'Pilih member tujuan...' : 'Tidak ada member cocok'}
            onChange={(val) => setDiscordId(val)}
            options={memberOptions}
          />
        </div>
        <div className="field-stack">
          <label className="field-label" htmlFor={`${idPrefix}-did`}>Discord User ID</label>
          <input
            id={`${idPrefix}-did`}
            required
            className="field-line mono"
            placeholder="17-22 digit Discord ID"
            value={activeTargetId}
            onChange={(e) => setDiscordId(e.target.value.trim())}
          />
        </div>
      </div>

      <div className="field-stack" style={{ marginBottom: '14px' }}>
        <label className="field-label" htmlFor={`${idPrefix}-amount`}>Jumlah Gold / Coins</label>
        <input
          id={`${idPrefix}-amount`}
          type="number"
          required
          className="field-line mono"
          placeholder="Contoh: 500 atau -100"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />
      </div>

      <div style={{ marginBottom: '14px' }}>
        <div className="field-label" style={{ marginBottom: '8px' }}>Preset Nominal Cepat</div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          {COIN_PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              className={`title-action-btn ${preset < 0 ? 'is-danger' : 'is-gold'}`}
              style={preset < 0 ? { width: 'auto', padding: '0 10px' } : undefined}
              onClick={() => setAmount(String(preset))}
            >
              {preset > 0 ? `+${preset.toLocaleString()}` : preset.toLocaleString()} Coins
            </button>
          ))}
        </div>
      </div>

      <div className="field-stack" style={{ marginBottom: '14px' }}>
        <label className="field-label" htmlFor={`${idPrefix}-msg`}>Pesan untuk Member (Opsional)</label>
        <textarea
          id={`${idPrefix}-msg`}
          rows={2}
          maxLength={160}
          className="field-line"
          placeholder="Misal: Terima kasih atas kontribusimu menjaga keaktifan Guild pekan ini!"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
        />
      </div>

      {selectedMember && (
        <div
          style={{
            padding: '12px 14px',
            borderRadius: '10px',
            border: '1px solid var(--rule-hairline)',
            background: 'var(--surface-warm)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '12px',
            flexWrap: 'wrap',
            marginBottom: '16px',
          }}
        >
          <div style={{ minWidth: 0, flex: '1 1 200px' }}>
            <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>
              {selectedMember.displayName} (@{selectedMember.username})
            </div>
            <div className="mono" style={{ fontSize: '0.76rem', color: 'var(--ink-muted)', marginTop: '2px' }}>
              Saldo saat ini: {currentCoins.toLocaleString()} Coins
            </div>
            {trimmedMsg && (
              <div style={{ fontSize: '0.78rem', color: 'var(--ink-secondary)', marginTop: '6px' }}>
                Pesan: &ldquo;{trimmedMsg}&rdquo;
              </div>
            )}
          </div>
          <div style={{ textAlign: 'right' }}>
            <div
              className="mono"
              style={{
                fontSize: '0.74rem',
                color: parsedAmount < 0 ? 'var(--accent-terracotta)' : 'var(--accent-laurel)',
              }}
            >
              {parsedAmount >= 0 ? `+${parsedAmount.toLocaleString()}` : parsedAmount.toLocaleString()} Coins
            </div>
            <div className="mono" style={{ fontWeight: 700, fontSize: '0.92rem', color: 'var(--accent-bronze)' }}>
              Saldo Akhir: {projectedCoins.toLocaleString()} Coins
            </div>
          </div>
        </div>
      )}

      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', flexWrap: 'wrap' }}>
        {onCancel && (
          <button type="button" className="action-outline" disabled={submitting} onClick={onCancel}>
            Batal
          </button>
        )}
        <button type="submit" className="action-primary" disabled={submitting}>
          {onCancel ? <Save size={15} /> : <Coins size={15} />}
          <span>{submitting ? 'Memproses...' : submitLabel}</span>
        </button>
      </div>
    </form>
  );
}

export default function CoinsGrantModal({ isOpen, initialTargetId = '', onClose }) {
  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <ModalPortal>
      <div
        className="scrim-center"
        role="dialog"
        aria-modal="true"
        aria-labelledby="guild-coins-modal-title"
        onClick={() => onClose?.()}
      >
        <div
          className="center-sheet"
          style={{ width: 'min(720px, 100%)' }}
          onClick={(e) => e.stopPropagation()}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '16px', marginBottom: '18px' }}>
            <div>
              <h2 id="guild-coins-modal-title" style={{ fontSize: '1.7rem', lineHeight: 1.15 }}>
                Beri Gold / Coins Member Guild
              </h2>
              <p style={{ fontSize: '0.84rem', color: 'var(--ink-secondary)', marginTop: '6px' }}>
                Tambahkan atau sesuaikan Gold / Coins milik member beserta pesan yang langsung dikirim ke Notifikasi Website mereka.
              </p>
            </div>
            <button
              type="button"
              className="icon-action"
              onClick={() => onClose?.()}
              aria-label="Tutup popup pemberian Coins"
            >
              <X size={18} />
            </button>
          </div>

          <CoinsGrantForm
            key={initialTargetId || 'default'}
            idPrefix="guild-coins-modal"
            initialTargetId={initialTargetId}
            onCancel={onClose}
            onSuccess={onClose}
            submitLabel="Kirim Coins & Pesan"
          />
        </div>
      </div>
    </ModalPortal>
  );
}
