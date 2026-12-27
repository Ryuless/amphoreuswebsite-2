import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Coins,
  Compass,
  Search,
  Send,
  Store,
  User,
} from 'lucide-react';
import { useAmphoreus } from '../context/AmphoreusContext';
import { MIN_COIN_TRANSFER, getNameEffectClass } from '../utils/coinShopHelpers';
import CosmeticAvatar from '../components/CosmeticAvatar';
import { AnimatedNumber } from '../components/MotionPrimitives';
import CustomSelect from '../components/CustomSelect';
import ReputationBadge from '../components/ReputationBadge';
import TierBadge from '../components/TierBadge';

const AMOUNT_PRESETS = [25, 50, 100, 250, 500];

export default function TransferPage() {
  const {
    currentUser,
    setAuthModalOpen,
    leaderboard,
    activityStats,
    getMemberAdventurer,
    transferCoins,
    navigate,
    openProfilePage,
  } = useAmphoreus();

  const [giftTargetId, setGiftTargetId] = useState('');
  const [giftAmount, setGiftAmount] = useState(50);
  const [giftNote, setGiftNote] = useState('');
  const [recipientQuery, setRecipientQuery] = useState('');
  const [sendingGift, setSendingGift] = useState(false);

  const myLeaderboard = useMemo(
    () =>
      currentUser
        ? leaderboard.find(
            (m) => m.discordId === currentUser.discordId || m.username === currentUser.username
          )
        : null,
    [currentUser, leaderboard]
  );

  const myCoins = myLeaderboard?.coins ?? currentUser?.coins ?? 0;
  const myRep = myLeaderboard?.reputation ?? currentUser?.reputation ?? 0;

  const humanRecipients = useMemo(
    () =>
      leaderboard.filter(
        (m) => !m.isBot && m.discordId && m.discordId !== currentUser?.discordId
      ),
    [leaderboard, currentUser]
  );

  const recipientOptions = useMemo(
    () =>
      humanRecipients.map((m) => ({
        value: m.discordId,
        label: `${m.displayName} (@${m.username})`,
        hint: `LV ${m.level || 1} · ${(m.coins ?? 250).toLocaleString()} Coins`,
      })),
    [humanRecipients]
  );

  const activeRecipientId = recipientOptions.some((o) => o.value === giftTargetId)
    ? giftTargetId
    : recipientOptions[0]?.value || '';

  const selectedRecipient = useMemo(
    () => humanRecipients.find((m) => m.discordId === activeRecipientId) || null,
    [humanRecipients, activeRecipientId]
  );

  const selectedRecipientAdv = useMemo(
    () =>
      selectedRecipient
        ? getMemberAdventurer(selectedRecipient.discordId, selectedRecipient.username)
        : null,
    [selectedRecipient, getMemberAdventurer]
  );

  const filteredDirectory = useMemo(() => {
    const q = recipientQuery.trim().toLowerCase();
    const list = !q
      ? humanRecipients
      : humanRecipients.filter(
          (m) =>
            String(m.displayName || '').toLowerCase().includes(q) ||
            String(m.username || '').toLowerCase().includes(q)
        );
    return list.slice(0, 12);
  }, [humanRecipients, recipientQuery]);

  const transferHistory = useMemo(() => {
    const feed = Array.isArray(activityStats?.liveFeed) ? activityStats.liveFeed : [];
    return feed
      .filter((item) => {
        const d = String(item?.detail || '');
        return d.includes('Mengirim') && d.includes('Coins ke');
      })
      .slice(0, 10);
  }, [activityStats]);

  const numericAmount = Math.max(0, Math.round(Number(giftAmount) || 0));
  const projectedBalance = Math.max(0, (myCoins || 0) - numericAmount);
  const canSend =
    Boolean(currentUser) &&
    !sendingGift &&
    Boolean(activeRecipientId) &&
    numericAmount >= MIN_COIN_TRANSFER &&
    (myCoins || 0) >= numericAmount;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!canSend) return;
    setSendingGift(true);
    try {
      const ok = await transferCoins(activeRecipientId, numericAmount, giftNote);
      if (ok) {
        setGiftNote('');
      }
    } finally {
      setSendingGift(false);
    }
  };

  return (
    <div className="page-transition">
      {/* Masthead */}
      <section className="masthead-band">
        <div className="wrap masthead-split">
          <div>
            <span className="kicker">Citizen-to-Citizen Coin Ledger</span>
            <h1 className="page-title">Transfer Coins</h1>
          </div>
          <div>
            <p style={{ color: 'var(--ink-secondary)', lineHeight: 1.65 }}>
              Kirimkan <strong>Amphoreus Coins</strong> antar warga server secara langsung dan realtime ke
              MongoDB. Minimal pengiriman <strong>{MIN_COIN_TRANSFER} Coins</strong> per transaksi.
            </p>
            {currentUser ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', marginTop: '14px' }}>
                <ReputationBadge reputation={myRep} />
                <span className="guild-coin-pill mono">
                  <Coins size={13} />
                  <span><AnimatedNumber value={myCoins} /> Coins Tersedia</span>
                </span>
              </div>
            ) : (
              <div style={{ marginTop: '14px' }}>
                <button type="button" className="action-primary" onClick={() => setAuthModalOpen(true)}>
                  <Send size={14} />
                  <span>Login Discord untuk Transfer</span>
                </button>
              </div>
            )}
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', marginTop: '14px' }}>
              <button type="button" className="action-primary" onClick={() => navigate('shop')}>
                <Store size={14} />
                <span>Treasury Shop</span>
              </button>
              <button type="button" className="action-outline" onClick={() => navigate('guild')}>
                <Compass size={14} />
                <span>Adventurer Guild</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Band 1: Transfer Form & Recipient Live Summary */}
      <section className="band-warm">
        <div
          className="wrap"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))',
            gap: '44px',
            alignItems: 'start',
          }}
        >
          {/* Left: Form */}
          <div>
            <div style={{ marginBottom: '18px' }}>
              <span className="kicker">Form Pengiriman</span>
              <h2 className="section-title" style={{ marginTop: '6px' }}>Kirim Coins ke Warga</h2>
            </div>

            <form onSubmit={handleSubmit}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                <div className="field-stack">
                  <label className="field-label" htmlFor="transfer-recipient">Warga Penerima</label>
                  <CustomSelect
                    id="transfer-recipient"
                    value={activeRecipientId}
                    onChange={setGiftTargetId}
                    placeholder={recipientOptions.length === 0 ? 'Belum ada warga lain tersedia...' : 'Pilih warga penerima...'}
                    options={recipientOptions}
                  />
                </div>

                <div>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: '8px',
                      marginBottom: '8px',
                    }}
                  >
                    <label className="field-label" htmlFor="transfer-amount" style={{ marginBottom: 0 }}>
                      Jumlah Coins (Min {MIN_COIN_TRANSFER})
                    </label>
                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
                      {AMOUNT_PRESETS.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          className={`stats-pill-btn mono ${numericAmount === preset ? 'active' : ''}`}
                          style={{ padding: '4px 10px', fontSize: '0.72rem' }}
                          disabled={(myCoins || 0) < preset}
                          onClick={() => setGiftAmount(preset)}
                        >
                          {preset}
                        </button>
                      ))}
                      {(myCoins || 0) >= MIN_COIN_TRANSFER && (
                        <button
                          type="button"
                          className="action-subtle mono"
                          style={{ fontSize: '0.72rem', padding: '2px 6px' }}
                          onClick={() => setGiftAmount(myCoins)}
                        >
                          Maks
                        </button>
                      )}
                    </div>
                  </div>
                  <input
                    id="transfer-amount"
                    type="number"
                    min={MIN_COIN_TRANSFER}
                    max={Math.max(MIN_COIN_TRANSFER, myCoins || 0)}
                    required
                    className="field-line mono"
                    value={giftAmount}
                    onChange={(e) => setGiftAmount(e.target.value)}
                  />
                </div>

                <div className="field-stack">
                  <label className="field-label" htmlFor="transfer-note">Pesan / Catatan (Opsional)</label>
                  <input
                    id="transfer-note"
                    className="field-line"
                    placeholder="Contoh: Apresiasi bantuan co-op & quest..."
                    maxLength={140}
                    value={giftNote}
                    onChange={(e) => setGiftNote(e.target.value)}
                  />
                </div>

                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '12px',
                    paddingTop: '12px',
                    borderTop: '1px solid var(--rule-hairline)',
                  }}
                >
                  <div className="mono" style={{ fontSize: '0.78rem', color: 'var(--ink-secondary)' }}>
                    Estimasi sisa saldo:{' '}
                    <strong style={{ color: numericAmount > myCoins ? 'var(--accent-terracotta)' : 'var(--accent-bronze)' }}>
                      {projectedBalance.toLocaleString()} Coins
                    </strong>
                  </div>
                  <button
                    type="submit"
                    className="action-primary"
                    disabled={!canSend}
                    style={{ opacity: canSend ? 1 : 0.52 }}
                  >
                    <Send size={14} />
                    <span>
                      {sendingGift
                        ? 'Mengirim...'
                        : `Kirim ${numericAmount > 0 ? numericAmount.toLocaleString() : 0} Coins`}
                    </span>
                  </button>
                </div>
              </div>
            </form>
          </div>

          {/* Right: Live Recipient Preview */}
          <div>
            <div style={{ marginBottom: '18px' }}>
              <span className="kicker">Ringkasan Penerima</span>
              <h2 className="section-title" style={{ marginTop: '6px' }}>Target Akun</h2>
            </div>

            {selectedRecipient ? (
              <div className="stream-list">
                <div
                  className="stream-row"
                  style={{
                    padding: '16px 0',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '14px',
                    flexWrap: 'wrap',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '14px', minWidth: 0 }}>
                    <CosmeticAvatar member={selectedRecipient} alt={selectedRecipient.displayName} size={52} />
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <strong className={getNameEffectClass(selectedRecipient)} style={{ fontSize: '1.15rem' }}>{selectedRecipient.displayName}</strong>
                        <TierBadge tier={selectedRecipient.tier || 'Mortal'} />
                      </div>
                      <div className="mono" style={{ fontSize: '0.76rem', color: 'var(--ink-muted)', marginTop: '3px' }}>
                        @{selectedRecipient.username} · LV {selectedRecipient.level || 1}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="action-outline"
                    onClick={() => openProfilePage(selectedRecipient.discordId, 'overview')}
                  >
                    <User size={14} />
                    <span>Buka Profil</span>
                  </button>
                </div>

                <div className="stream-row" style={{ padding: '13px 0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ color: 'var(--ink-muted)' }}>Saldo Penerima Saat Ini</span>
                  <span className="mono" style={{ fontWeight: 700, color: 'var(--accent-bronze)' }}>
                    {(selectedRecipient.coins ?? 250).toLocaleString()} Coins
                  </span>
                </div>

                <div className="stream-row" style={{ padding: '13px 0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ color: 'var(--ink-muted)' }}>Saldo Setelah Transfer</span>
                  <span className="mono" style={{ fontWeight: 700, color: 'var(--accent-laurel)' }}>
                    {((selectedRecipient.coins ?? 250) + numericAmount).toLocaleString()} Coins
                  </span>
                </div>

                <div className="stream-row" style={{ padding: '13px 0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ color: 'var(--ink-muted)' }}>Identitas Guild</span>
                  <span className="mono" style={{ fontSize: '0.82rem', fontWeight: 600 }}>
                    {selectedRecipientAdv?.guildRace
                      ? `${selectedRecipientAdv.guildRace} · ${selectedRecipientAdv.guildClass}`
                      : 'Belum Terdaftar Guild'}
                  </span>
                </div>

                <div className="stream-row" style={{ padding: '13px 0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ color: 'var(--ink-muted)' }}>Reputasi Penerima</span>
                  <ReputationBadge reputation={selectedRecipient.reputation ?? 0} />
                </div>
              </div>
            ) : (
              <p style={{ color: 'var(--ink-muted)', padding: '16px 0' }}>
                Belum ada warga lain yang tersedia di daftar leaderboard saat ini.
              </p>
            )}
          </div>
        </div>
      </section>

      {/* Band 2: Quick Citizen Selector & Live Transfer History */}
      <section className="band-base">
        <div
          className="wrap"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))',
            gap: '44px',
          }}
        >
          {/* Quick Recipient Directory */}
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: '14px', flexWrap: 'wrap', marginBottom: '16px' }}>
              <div>
                <span className="kicker">Pilih Cepat Warga</span>
                <h2 className="section-title" style={{ marginTop: '6px' }}>Direktori Penerima</h2>
              </div>
              <div style={{ position: 'relative', flex: '1 1 200px', maxWidth: '260px' }}>
                <Search
                  size={14}
                  style={{
                    position: 'absolute',
                    left: 0,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    color: 'var(--ink-muted)',
                  }}
                />
                <input
                  type="text"
                  className="field-line"
                  style={{ paddingLeft: '22px' }}
                  placeholder="Cari nama / @handle..."
                  value={recipientQuery}
                  onChange={(e) => setRecipientQuery(e.target.value)}
                />
              </div>
            </div>

            {filteredDirectory.length === 0 ? (
              <p style={{ color: 'var(--ink-muted)', padding: '14px 0', fontSize: '0.88rem' }}>
                Tidak ada warga yang cocok dengan pencarian Anda.
              </p>
            ) : (
              <div className="stream-list">
                {filteredDirectory.map((m) => {
                  const isSelected = m.discordId === activeRecipientId;
                  return (
                    <div
                      key={m.discordId}
                      className="stream-row"
                      style={{
                        padding: '12px 0',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: '12px',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
                        <CosmeticAvatar member={m} alt={m.displayName} size={36} />
                        <div style={{ minWidth: 0 }}>
                          <strong style={{ display: 'block', fontSize: '0.96rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {m.displayName}
                          </strong>
                          <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>
                            @{m.username} · {(m.coins ?? 250).toLocaleString()} Coins
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        className={isSelected ? 'action-primary' : 'action-outline'}
                        style={{ padding: '6px 12px', fontSize: '0.76rem' }}
                        onClick={() => setGiftTargetId(m.discordId)}
                      >
                        {isSelected ? 'Terpilih' : 'Pilih'}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Transfer Feed */}
          <div>
            <div style={{ marginBottom: '16px' }}>
              <span className="kicker">Live Economy Feed &amp; Discord /transfer</span>
              <h2 className="section-title" style={{ marginTop: '6px' }}>Riwayat Transfer Terbaru</h2>
            </div>

            {transferHistory.length === 0 ? (
              <p style={{ color: 'var(--ink-muted)', padding: '14px 0', fontSize: '0.88rem' }}>
                Belum ada riwayat transfer Coins tercatat di feed terbaru. Transaksi dari website maupun{' '}
                <code>/transfer</code> di Discord akan otomatis muncul di sini.
              </p>
            ) : (
              <div className="stream-list">
                {transferHistory.map((item, idx) => (
                  <div
                    key={item.id || `${item.actor}-${idx}`}
                    className="stream-row"
                    style={{
                      padding: '13px 0',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '12px',
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <strong>{item.actor || 'Citizen'}</strong>
                        {item.time && (
                          <span className="mono" style={{ fontSize: '0.7rem', color: 'var(--ink-muted)' }}>
                            {item.time}
                          </span>
                        )}
                      </div>
                      <p style={{ fontSize: '0.84rem', color: 'var(--ink-secondary)', marginTop: '3px' }}>
                        {item.detail}
                      </p>
                    </div>
                    {item.metric && (
                      <span
                        className="mono"
                        style={{
                          fontSize: '0.76rem',
                          fontWeight: 700,
                          color: 'var(--accent-bronze)',
                          flexShrink: 0,
                        }}
                      >
                        {item.metric}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}

            <div style={{ marginTop: '22px', paddingTop: '16px', borderTop: '1px solid var(--rule-hairline)' }}>
              <button type="button" className="action-outline" onClick={() => navigate('shop')}>
                <span>Belanjakan Coins di Treasury Shop</span>
                <ArrowRight size={14} />
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
