import { useEffect, useState } from 'react';
import { Award, CheckCircle2, Coins, Edit3, Plus, Save, Scale, Search, ShieldAlert, Swords, Trash2, UserCheck, X } from 'lucide-react';
import { useAmphoreus } from '../context/AmphoreusContext';
import { formatVoiceDuration } from '../utils/activityStatsHelpers';
import { GUILD_RANK_LADDER, TITLE_RARITIES, evaluateRankPromotion } from '../utils/reputationHelpers';
import CoinsGrantModal, { CoinsGrantForm } from './CoinsGrantModal';
import CustomSelect from './CustomSelect';
import ModalPortal from './ModalPortal';
import PaginationBar from './PaginationBar';
import ReputationBadge from './ReputationBadge';
import TierBadge from './TierBadge';
import TitleChip from './TitleChip';
import ToggleSwitch from './ToggleSwitch';

const RARITY_OPTIONS = [
  { value: 'Celestial', label: 'Celestial (Gold Sovereign)' },
  { value: 'Mythic', label: 'Mythic (Terracotta Flame)' },
  { value: 'Radiant', label: 'Radiant (Laurel Emerald)' },
  { value: 'Oathbound', label: 'Oathbound (Cobalt Azure)' },
  { value: 'Abyssal', label: 'Abyssal (Obsidian Violet)' },
  { value: 'Chronicle', label: 'Chronicle (Neutral Slate)' },
];

const CATEGORY_OPTIONS = [
  { value: 'GOD Decree', label: 'GOD Decree' },
  { value: 'Guild Honor', label: 'Guild Honor' },
  { value: 'Sanctum', label: 'Sanctum' },
  { value: 'Abyssal', label: 'Abyssal' },
  { value: 'Community', label: 'Community' },
];

const ICON_OPTIONS = [
  { value: 'Award', label: 'Award Medallion' },
  { value: 'Flame', label: 'Coreflame' },
  { value: 'Sun', label: 'Sanctum Sun' },
  { value: 'Swords', label: 'Crossed Blades' },
  { value: 'Sparkles', label: 'Starlight Sparkles' },
  { value: 'Shield', label: 'GOD Aegis Shield' },
  { value: 'Compass', label: 'Guild Compass' },
  { value: 'EyeOff', label: 'Abyssal Veil' },
];

function TitleFormFields({ idPrefix, form, setForm }) {
  return (
    <>
      <div className="inline-form-grid">
        <div className="field-stack">
          <label className="field-label" htmlFor={`${idPrefix}-name`}>Nama Title</label>
          <input
            id={`${idPrefix}-name`}
            required
            className="field-line"
            placeholder="Contoh: Heir of Chrysos"
            value={form.name}
            onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
          />
        </div>
        <div className="field-stack">
          <label className="field-label" htmlFor={`${idPrefix}-rarity`}>Rarity</label>
          <CustomSelect
            id={`${idPrefix}-rarity`}
            value={form.rarity}
            onChange={(val) => setForm((prev) => ({ ...prev, rarity: val }))}
            options={RARITY_OPTIONS}
          />
        </div>
        <div className="field-stack">
          <label className="field-label" htmlFor={`${idPrefix}-cat`}>Kategori</label>
          <CustomSelect
            id={`${idPrefix}-cat`}
            value={form.category}
            onChange={(val) => setForm((prev) => ({ ...prev, category: val }))}
            options={CATEGORY_OPTIONS}
          />
        </div>
        <div className="field-stack">
          <label className="field-label" htmlFor={`${idPrefix}-icon`}>Ikon Badge</label>
          <CustomSelect
            id={`${idPrefix}-icon`}
            value={form.iconKey}
            onChange={(val) => setForm((prev) => ({ ...prev, iconKey: val }))}
            options={ICON_OPTIONS}
          />
        </div>
        <div className="field-stack">
          <label className="field-label" htmlFor={`${idPrefix}-price`}>Harga Coins (0 = Anugerah GOD)</label>
          <input
            id={`${idPrefix}-price`}
            type="number"
            min="0"
            className="field-line mono"
            value={form.coinPrice}
            onChange={(e) => setForm((prev) => ({ ...prev, coinPrice: e.target.value }))}
          />
        </div>
      </div>

      <div className="field-stack" style={{ marginBottom: '18px' }}>
        <label className="field-label" htmlFor={`${idPrefix}-desc`}>Deskripsi Kehormatan Title</label>
        <input
          id={`${idPrefix}-desc`}
          required
          className="field-line"
          placeholder="Jelaskan makna atau cara memperoleh Title ini..."
          value={form.description}
          onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
        />
      </div>
    </>
  );
}

const TITLE_CATALOG_FILTER_OPTIONS = [
  { value: 'all', label: 'Semua Rarity' },
  ...RARITY_OPTIONS.map((r) => ({ value: r.value, label: r.value })),
];

export function TitleAtelierPanel() {
  const {
    titles,
    leaderboard,
    createTitle,
    updateTitle,
    deleteTitle,
    grantTitleToMember,
    revokeTitleFromMember,
  } = useAmphoreus();

  const [form, setForm] = useState({
    name: '',
    description: '',
    rarity: 'Celestial',
    category: 'GOD Decree',
    iconKey: 'Flame',
    minReputation: 0,
    coinPrice: 0,
  });

  const [targetUserId, setTargetUserId] = useState(leaderboard[0]?.discordId || '');
  const [selectedTitleId, setSelectedTitleId] = useState(titles[0]?.id || '');
  const [autoEquip, setAutoEquip] = useState(true);
  const [submittingTitle, setSubmittingTitle] = useState(false);
  const [grantingTitle, setGrantingTitle] = useState(false);
  const [atelierTab, setAtelierTab] = useState('catalog');
  const [showCreateTitleModal, setShowCreateTitleModal] = useState(false);
  const [catalogQuery, setCatalogQuery] = useState('');
  const [catalogRarity, setCatalogRarity] = useState('all');
  const [catalogPage, setCatalogPage] = useState(1);
  const [editingTitle, setEditingTitle] = useState(null);
  const [savingTitleEdit, setSavingTitleEdit] = useState(false);

  useEffect(() => {
    if (!editingTitle && !showCreateTitleModal) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !savingTitleEdit && !submittingTitle) {
        setEditingTitle(null);
        setShowCreateTitleModal(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editingTitle, showCreateTitleModal, savingTitleEdit, submittingTitle]);

  const activeTargetUserId = leaderboard.some((m) => m.discordId === targetUserId)
    ? targetUserId
    : leaderboard[0]?.discordId || '';
  const activeTitleId = titles.some((t) => t.id === selectedTitleId)
    ? selectedTitleId
    : titles[0]?.id || '';

  const memberOptions = leaderboard.map((m) => ({
    value: m.discordId,
    label: `${m.displayName} (@${m.username}) · ${m.tier}`,
  }));

  const titleOptions = titles.map((t) => ({
    value: t.id,
    label: `${t.name} (${t.rarity})`,
  }));

  const handleCreate = async (e) => {
    e.preventDefault();
    if (submittingTitle) return;
    setSubmittingTitle(true);
    try {
      const created = await createTitle(form);
      if (created) {
        setSelectedTitleId(created.id);
        setForm({
          name: '',
          description: '',
          rarity: 'Celestial',
          category: 'GOD Decree',
          iconKey: 'Flame',
          minReputation: 0,
          coinPrice: 0,
        });
        setShowCreateTitleModal(false);
        setAtelierTab('catalog');
        setCatalogQuery('');
        setCatalogPage(1);
      }
    } finally {
      setSubmittingTitle(false);
    }
  };

  const handleGrant = async (e) => {
    e.preventDefault();
    if (grantingTitle || !activeTargetUserId || !activeTitleId) return;
    setGrantingTitle(true);
    try {
      await grantTitleToMember(activeTargetUserId, activeTitleId, autoEquip);
    } finally {
      setGrantingTitle(false);
    }
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editingTitle || savingTitleEdit) return;
    setSavingTitleEdit(true);
    try {
      const ok = await updateTitle(editingTitle.id, editingTitle);
      if (ok !== false) {
        setEditingTitle(null);
      }
    } finally {
      setSavingTitleEdit(false);
    }
  };

  const openEditModal = (t) => {
    setEditingTitle({
      id: t.id,
      name: t.name || '',
      description: t.description || '',
      rarity: t.rarity || 'Oathbound',
      category: t.category || 'GOD Decree',
      iconKey: t.iconKey || 'Award',
      minReputation: Number(t.minReputation) || 0,
      coinPrice: Number(t.coinPrice) || 0,
    });
  };

  const normalizedQuery = catalogQuery.trim().toLowerCase();
  const filteredTitles = titles.filter((t) => {
    if (catalogRarity !== 'all' && t.rarity !== catalogRarity) return false;
    if (!normalizedQuery) return true;
    const holders = leaderboard.filter((m) => (m.unlockedTitles || []).includes(t.id));
    const haystack = [
      t.name,
      t.category,
      t.rarity,
      t.description,
      t.createdBy,
      ...holders.map((h) => `${h.displayName} ${h.username || ''}`),
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(normalizedQuery);
  });

  const catalogPageSize = 8;
  const totalCatalogPages = Math.max(1, Math.ceil(filteredTitles.length / catalogPageSize));
  const safeCatalogPage = Math.min(catalogPage, totalCatalogPages);
  const pagedTitles = filteredTitles.slice(
    (safeCatalogPage - 1) * catalogPageSize,
    safeCatalogPage * catalogPageSize
  );

  return (
    <div>
      <div className="adm-panel-head">
        <div className="adm-panel-title-wrap">
          <h2 className="adm-panel-title">Title Atelier ({titles.length})</h2>
          <p className="adm-panel-desc">
            Kelola katalog Title komunitas dan anugerahkan ke member Amphoreus.
          </p>
        </div>
        <div className="adm-panel-actions">
          <button
            type="button"
            className="action-primary"
            onClick={() => setShowCreateTitleModal(true)}
          >
            <Plus size={15} aria-hidden="true" />
            <span>Buat Title Baru</span>
          </button>
        </div>
      </div>

      <div className="adm-subtabs" role="tablist" aria-label="Menu Title Atelier">
        {[
          { id: 'catalog', label: 'Katalog Title', count: titles.length },
          { id: 'grant', label: 'Berikan ke Member' },
        ].map((st) => (
          <button
            key={st.id}
            type="button"
            role="tab"
            aria-selected={atelierTab === st.id}
            className={`adm-subtab-btn${atelierTab === st.id ? ' active' : ''}`}
            onClick={() => setAtelierTab(st.id)}
          >
            <span>{st.label}</span>
            {typeof st.count === 'number' && st.count > 0 && (
              <span className="adm-subtab-count mono">{st.count}</span>
            )}
          </button>
        ))}
      </div>

      {atelierTab === 'grant' && (
        <form onSubmit={handleGrant} className="adm-section-card">
          <div className="adm-section-head">
            <div>
              <h3>Berikan Title ke Member</h3>
            </div>
          </div>
          <div className="inline-form-grid">
            <div className="field-stack">
              <label className="field-label" htmlFor="ttl-target-user">Target Member</label>
              <CustomSelect
                id="ttl-target-user"
                value={activeTargetUserId}
                onChange={setTargetUserId}
                options={memberOptions}
              />
            </div>
            <div className="field-stack">
              <label className="field-label" htmlFor="ttl-select-item">Pilih Title</label>
              <CustomSelect
                id="ttl-select-item"
                value={activeTitleId}
                onChange={setSelectedTitleId}
                options={titleOptions}
              />
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '16px', marginTop: '14px' }}>
            <ToggleSwitch
              checked={autoEquip}
              onChange={setAutoEquip}
              label="Langsung Pasang (Equip) di Profile Penerima"
            />
            <button
              type="submit"
              className="action-primary"
              disabled={grantingTitle || !activeTargetUserId || !activeTitleId}
              style={{ opacity: activeTargetUserId && activeTitleId ? 1 : 0.45 }}
            >
              <UserCheck size={15} />
              <span>{grantingTitle ? 'Menyimpan...' : 'Berikan Title ke Member'}</span>
            </button>
          </div>
        </form>
      )}

      {atelierTab === 'catalog' && (
      <section className="title-catalog-section" style={{ marginTop: 0, paddingTop: 0, borderTop: 'none' }} aria-label="Katalog Title Aktif">
        {titles.length > 0 && (
          <div className="title-catalog-controls" style={{ justifyContent: 'space-between', marginBottom: '16px' }}>
            <div className="title-catalog-search" style={{ flex: '1 1 240px' }}>
              <Search size={14} className="title-catalog-search-icon" aria-hidden="true" />
              <input
                type="search"
                className="title-catalog-search-input"
                aria-label="Cari title berdasarkan nama, kategori, atau pemegang"
                placeholder="Cari title atau pemegang..."
                value={catalogQuery}
                onChange={(e) => {
                  setCatalogQuery(e.target.value);
                  setCatalogPage(1);
                }}
              />
              {catalogQuery && (
                <button
                  type="button"
                  className="title-catalog-search-clear"
                  aria-label="Bersihkan pencarian"
                  onClick={() => {
                    setCatalogQuery('');
                    setCatalogPage(1);
                  }}
                >
                  <X size={12} />
                </button>
              )}
            </div>

            <div className="title-catalog-filter">
              <CustomSelect
                id="ttl-filter-rarity"
                ariaLabel="Filter rarity title"
                value={catalogRarity}
                onChange={(val) => {
                  setCatalogRarity(val);
                  setCatalogPage(1);
                }}
                options={TITLE_CATALOG_FILTER_OPTIONS}
              />
            </div>
          </div>
        )}

        <div className="title-catalog-list" role="list">
          {titles.length === 0 ? (
            <div className="title-catalog-empty" role="status">
              <p>
                Belum ada Title dibuat. Buat Title pertama melalui form di atas atau command Discord{' '}
                <code>/title create</code>.
              </p>
            </div>
          ) : filteredTitles.length === 0 ? (
            <div className="title-catalog-empty" role="status">
              <p>Tidak ada Title yang cocok dengan kata kunci atau filter rarity tersebut.</p>
              <button
                type="button"
                className="action-outline"
                onClick={() => {
                  setCatalogQuery('');
                  setCatalogRarity('all');
                  setCatalogPage(1);
                }}
              >
                Reset Filter
              </button>
            </div>
          ) : (
            pagedTitles.map((t) => {
              const rarityMeta = TITLE_RARITIES[t.rarity] || TITLE_RARITIES.Chronicle;
              const holders = leaderboard.filter((m) => (m.unlockedTitles || []).includes(t.id));
              const priceVal = Number(t.coinPrice) || 0;

              return (
                <article
                  key={t.id}
                  role="listitem"
                  className="title-catalog-row"
                  style={{
                    '--row-rarity': rarityMeta.color,
                    '--row-rarity-dark': rarityMeta.colorDark,
                  }}
                >
                  <div className="title-catalog-main">
                    <div className="title-catalog-top">
                      <TitleChip title={t} />
                      <div className="title-catalog-meta-group">
                        <span className="title-catalog-meta-tag">{t.category}</span>
                        {priceVal > 0 ? (
                          <span className="title-catalog-meta-tag is-price mono">
                            {priceVal.toLocaleString()} Coins
                          </span>
                        ) : (
                          <span className="title-catalog-meta-tag">Anugerah GOD</span>
                        )}
                      </div>
                      <span className="title-catalog-author">
                        oleh {t.createdBy || 'GOD Council'}
                        {t.editedBy ? ` · diedit ${t.editedBy}` : ''}
                      </span>
                    </div>

                    <p className="title-catalog-desc">{t.description}</p>

                    <div className="title-catalog-holders">
                      {holders.length > 0 ? (
                        <>
                          <span className="title-catalog-holders-label">
                            Pemegang ({holders.length}):
                          </span>
                          {holders.map((h) => {
                            const isEquipped = h.equippedTitleId === t.id;
                            return (
                              <button
                                key={h.discordId}
                                type="button"
                                className="title-holder-pill"
                                title={`Klik untuk cabut "${t.name}" dari ${h.displayName}`}
                                aria-label={`Cabut Title ${t.name} dari ${h.displayName}`}
                                onClick={() => revokeTitleFromMember(h.discordId, t.id)}
                              >
                                <span>{h.displayName}</span>
                                {isEquipped && (
                                  <span className="title-holder-equipped-badge">Terpasang</span>
                                )}
                                <X size={11} aria-hidden="true" />
                              </button>
                            );
                          })}
                        </>
                      ) : (
                        <span className="title-holder-empty">Belum memiliki pemegang</span>
                      )}
                    </div>
                  </div>

                  <div className="title-catalog-actions">
                    <button
                      type="button"
                      className="title-action-btn"
                      onClick={() => openEditModal(t)}
                      aria-label={`Edit Title ${t.name}`}
                      title={`Edit ${t.name}`}
                    >
                      <Edit3 size={13} aria-hidden="true" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      className="title-action-btn is-danger"
                      onClick={() => deleteTitle(t.id)}
                      aria-label={`Hapus Title ${t.name}`}
                      title={`Hapus ${t.name} dari katalog`}
                    >
                      <Trash2 size={14} aria-hidden="true" />
                    </button>
                  </div>
                </article>
              );
            })
          )}
        </div>

        <PaginationBar
          page={safeCatalogPage}
          totalItems={filteredTitles.length}
          pageSize={catalogPageSize}
          itemLabel="title"
          onPageChange={setCatalogPage}
        />
      </section>
      )}

      {showCreateTitleModal && (
        <ModalPortal>
          <div
            className="scrim-center"
            role="dialog"
            aria-modal="true"
            aria-label="Buat Title Baru"
            onClick={() => {
              if (!submittingTitle) setShowCreateTitleModal(false);
            }}
          >
            <div
              className="center-sheet"
              style={{ width: 'min(720px, 100%)' }}
              onClick={(e) => e.stopPropagation()}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '16px', marginBottom: '18px' }}>
                <div>
                  <h2 style={{ fontSize: '1.65rem', lineHeight: 1.15 }}>Buat Title Baru</h2>
                  <div style={{ marginTop: '10px', display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                    <span className="field-label" style={{ margin: 0 }}>Pratinjau:</span>
                    <TitleChip
                      title={{
                        ...form,
                        name: form.name.trim() || 'Pratinjau Title',
                      }}
                    />
                  </div>
                </div>
                <button
                  type="button"
                  className="icon-action"
                  disabled={submittingTitle}
                  onClick={() => setShowCreateTitleModal(false)}
                  aria-label="Tutup popup buat title"
                >
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleCreate}>
                <TitleFormFields idPrefix="ttl" form={form} setForm={setForm} />
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '18px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="action-outline"
                    disabled={submittingTitle}
                    onClick={() => setShowCreateTitleModal(false)}
                  >
                    Batal
                  </button>
                  <button type="submit" className="action-primary" disabled={submittingTitle}>
                    <Plus size={15} />
                    <span>{submittingTitle ? 'Menyimpan...' : 'Simpan Title'}</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        </ModalPortal>
      )}

      {editingTitle && (
        <ModalPortal>
          <div
            className="scrim-center"
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-title-modal-heading"
            onClick={() => {
              if (!savingTitleEdit) setEditingTitle(null);
            }}
          >
            <div
              className="center-sheet"
              style={{ width: 'min(720px, 100%)' }}
              onClick={(e) => e.stopPropagation()}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '16px', marginBottom: '18px' }}>
                <div>
                  <h2 id="edit-title-modal-heading" style={{ fontSize: '1.85rem', lineHeight: 1.08 }}>
                    Edit Title Katalog
                  </h2>
                  <p style={{ fontSize: '0.84rem', color: 'var(--ink-secondary)', marginTop: '6px' }}>
                    Perubahan nama, rarity, kategori, ikon, harga, atau deskripsi langsung diperbarui di seluruh profil pemegang &amp; bot Discord.
                  </p>
                  <div style={{ marginTop: '12px', display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                    <span className="field-label" style={{ margin: 0 }}>Pratinjau:</span>
                    <TitleChip
                      title={{
                        ...editingTitle,
                        name: editingTitle.name.trim() || 'Pratinjau Title',
                      }}
                    />
                  </div>
                </div>
                <button
                  type="button"
                  className="icon-action"
                  disabled={savingTitleEdit}
                  onClick={() => setEditingTitle(null)}
                  aria-label="Tutup popup edit title"
                >
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleSaveEdit}>
                <TitleFormFields idPrefix="ttl-edit" form={editingTitle} setForm={setEditingTitle} />

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '18px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="action-outline"
                    disabled={savingTitleEdit}
                    onClick={() => setEditingTitle(null)}
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    className="action-primary"
                    disabled={savingTitleEdit}
                  >
                    <Save size={15} />
                    <span>{savingTitleEdit ? 'Menyimpan...' : 'Simpan Perubahan Title'}</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        </ModalPortal>
      )}
    </div>
  );
}

const RANK_SELECT_OPTIONS = GUILD_RANK_LADDER.map((r) => ({
  value: r.id,
  label: `${r.label} (${r.tierName})`,
}));

function AdventurerVerificationRow({ adv, memberRec, verifyPromoteAdventurer }) {
  const evalRes = evaluateRankPromotion(adv, memberRec);
  const [targetRank, setTargetRank] = useState(
    adv.rankRequest?.status === 'pending' && adv.rankRequest?.targetRank
      ? adv.rankRequest.targetRank
      : evalRes.nextRank || evalRes.currentRank
  );
  const [note, setNote] = useState('');
  const [verifyingRank, setVerifyingRank] = useState(false);
  const isPending = adv.rankRequest?.status === 'pending';

  return (
    <div className="adm-list-row" style={{ alignItems: 'flex-start' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '16px', flexWrap: 'wrap', width: '100%' }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', minWidth: 0, flex: '1 1 240px' }}>
          <img src={adv.avatar} alt={adv.displayName} className="avatar-circle" />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <strong>{adv.displayName}</strong>
              <span className="tier-mark mono" style={{ '--tier-color': evalRes.currentMeta.color }}>
                Rank {evalRes.currentRank}
              </span>
              {isPending && (
                <span className="adm-meta-pill is-pin mono">
                  Pending · Rank {adv.rankRequest.targetRank}
                </span>
              )}
              {!evalRes.isMaxRank && (
                <span
                  className="mono"
                  style={{
                    fontSize: '0.72rem',
                    fontWeight: 600,
                    color: evalRes.allMet ? 'var(--accent-laurel)' : 'var(--ink-muted)',
                  }}
                >
                  {evalRes.allMet ? 'Syarat aktivitas terpenuhi' : `${evalRes.overallPct}% ke Rank ${evalRes.nextRank}`}
                </span>
              )}
            </div>

            <div className="mono" style={{ fontSize: '0.72rem', color: 'var(--ink-secondary)', marginTop: '4px' }}>
              {adv.guildRace || 'Human'} · {adv.guildClass} | Chat {(memberRec?.messages || 0).toLocaleString()} msgs | Voice{' '}
              {formatVoiceDuration(memberRec?.voiceMinutes || 0)} | {adv.questsCompleted || 0} Quests |{' '}
              {(memberRec?.xp || 0).toLocaleString()} XP
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', flex: '1 1 200px', minWidth: 0, maxWidth: '100%' }}>
          <div style={{ width: 'min(215px, 100%)', flex: '1 1 150px', minWidth: 0 }}>
            <CustomSelect
              value={targetRank}
              onChange={setTargetRank}
              options={RANK_SELECT_OPTIONS}
            />
          </div>
          <input
            className="field-line"
            placeholder="Catatan verifikasi GOD..."
            value={note}
            onChange={(e) => setNote(e.target.value)}
            style={{ width: 'min(190px, 100%)', flex: '1 1 130px', minWidth: 0, padding: '8px 4px', fontSize: '0.82rem' }}
          />
          <button
            type="button"
            className="action-primary"
            style={{ padding: '8px 14px', fontSize: '0.78rem' }}
            disabled={verifyingRank}
            onClick={async () => {
              if (verifyingRank) return;
              setVerifyingRank(true);
              try {
                const ok = await verifyPromoteAdventurer(adv.discordId, { targetRank, approved: true, note });
                if (ok !== false) setNote('');
              } finally {
                setVerifyingRank(false);
              }
            }}
          >
            <CheckCircle2 size={14} />
            <span>{verifyingRank ? 'Menyimpan...' : 'Verifikasi & Promosi'}</span>
          </button>
          {isPending && (
            <button
              type="button"
              className="action-subtle"
              style={{ color: 'var(--accent-terracotta)', fontSize: '0.76rem' }}
              disabled={verifyingRank}
              onClick={async () => {
                if (verifyingRank) return;
                setVerifyingRank(true);
                try {
                  const ok = await verifyPromoteAdventurer(adv.discordId, { approved: false, note });
                  if (ok !== false) setNote('');
                } finally {
                  setVerifyingRank(false);
                }
              }}
            >
              Tolak
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

const QUEST_CYCLE_OPTIONS = [
  { value: 'daily', label: 'Daily Quest' },
  { value: 'weekly', label: 'Weekly Quest' },
  { value: 'sanctum', label: 'Sanctum Special (Butuh +200 Rep)' },
  { value: 'dark', label: 'Dark Contract (Khusus Judged <= -200 Rep)' },
];

const QUEST_METRIC_OPTIONS = [
  { value: 'chat', label: 'Pesan Chat Discord' },
  { value: 'voice', label: 'Menit Voice Discord' },
  { value: 'commands', label: 'Eksekusi Slash Command' },
  { value: 'xp', label: 'Total EXP Discord' },
  { value: 'manual', label: 'Klaim / Check-in Langsung' },
];

function formatQuestMetricBadge(quest) {
  const target = Math.max(1, Number(quest?.targetCount) || 1);
  if (quest?.metricType === 'chat') return `${target} Chat`;
  if (quest?.metricType === 'voice') return `${target} Mnt Voice`;
  if (quest?.metricType === 'commands') return `${target} Command`;
  if (quest?.metricType === 'xp') return `${target.toLocaleString()} XP`;
  return 'Check-in';
}

function QuestFormFields({ idPrefix, form, setForm }) {
  const handleCycleChange = (nextCycle) => {
    setForm((prev) => {
      const updated = { ...prev, cycle: nextCycle };
      if (nextCycle === 'dark') {
        if (!Number.isFinite(Number(prev.maxReputation)) || prev.cycle !== 'dark') {
          updated.maxReputation = -200;
        }
      } else if (nextCycle === 'sanctum') {
        if (!Number.isFinite(Number(prev.minReputation)) || Number(prev.minReputation) < 0) {
          updated.minReputation = 200;
        }
      } else {
        updated.minReputation = -1000;
      }
      return updated;
    });
  };

  return (
    <>
      <div className="inline-form-grid">
        <div className="field-stack">
          <label className="field-label" htmlFor={`${idPrefix}-title`}>Judul Quest</label>
          <input
            id={`${idPrefix}-title`}
            required
            className="field-line"
            value={form.title}
            onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value }))}
          />
        </div>
        <div className="field-stack">
          <label className="field-label" htmlFor={`${idPrefix}-cycle`}>Tipe &amp; Gate</label>
          <CustomSelect
            id={`${idPrefix}-cycle`}
            value={form.cycle}
            onChange={handleCycleChange}
            options={QUEST_CYCLE_OPTIONS}
          />
        </div>
        <div className="field-stack">
          <label className="field-label" htmlFor={`${idPrefix}-metric`}>Pelacakan Progres</label>
          <CustomSelect
            id={`${idPrefix}-metric`}
            value={form.metricType}
            onChange={(val) => setForm((prev) => ({ ...prev, metricType: val }))}
            options={QUEST_METRIC_OPTIONS}
          />
        </div>
        <div className="field-stack">
          <label className="field-label" htmlFor={`${idPrefix}-target`}>Target Jumlah</label>
          <input
            id={`${idPrefix}-target`}
            type="number"
            min="1"
            required
            className="field-line"
            value={form.targetCount}
            onChange={(e) => setForm((prev) => ({ ...prev, targetCount: e.target.value }))}
          />
        </div>
        <div className="field-stack">
          <label className="field-label" htmlFor={`${idPrefix}-xp`}>Reward EXP</label>
          <input
            id={`${idPrefix}-xp`}
            type="number"
            min="0"
            className="field-line"
            value={form.rewardXp}
            onChange={(e) => setForm((prev) => ({ ...prev, rewardXp: e.target.value }))}
          />
        </div>
        <div className="field-stack">
          <label className="field-label" htmlFor={`${idPrefix}-coins`}>Reward Coins</label>
          <input
            id={`${idPrefix}-coins`}
            type="number"
            min="0"
            className="field-line"
            value={form.rewardCoins}
            onChange={(e) => setForm((prev) => ({ ...prev, rewardCoins: e.target.value }))}
          />
        </div>
        <div className="field-stack">
          <label className="field-label" htmlFor={`${idPrefix}-rep`}>Delta Reputasi</label>
          <input
            id={`${idPrefix}-rep`}
            type="number"
            className="field-line"
            value={form.rewardRep}
            onChange={(e) => setForm((prev) => ({ ...prev, rewardRep: e.target.value }))}
          />
        </div>
        {form.cycle === 'sanctum' && (
          <div className="field-stack">
            <label className="field-label" htmlFor={`${idPrefix}-minrep`}>Min Reputasi Gate</label>
            <input
              id={`${idPrefix}-minrep`}
              type="number"
              className="field-line"
              value={form.minReputation ?? 200}
              onChange={(e) => setForm((prev) => ({ ...prev, minReputation: e.target.value }))}
            />
          </div>
        )}
        {form.cycle === 'dark' && (
          <div className="field-stack">
            <label className="field-label" htmlFor={`${idPrefix}-maxrep`}>Max Reputasi Gate</label>
            <input
              id={`${idPrefix}-maxrep`}
              type="number"
              className="field-line"
              value={form.maxReputation ?? -200}
              onChange={(e) => setForm((prev) => ({ ...prev, maxReputation: e.target.value }))}
            />
          </div>
        )}
      </div>

      <div className="field-stack" style={{ marginBottom: '18px' }}>
        <label className="field-label" htmlFor={`${idPrefix}-desc`}>Deskripsi Misi</label>
        <input
          id={`${idPrefix}-desc`}
          required
          className="field-line"
          value={form.description}
          onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
        />
      </div>
    </>
  );
}

export function GuildReputationAdminPanel() {
  const {
    leaderboard,
    adventurers,
    quests,
    reputationLogs,
    getTitleById,
    adjustReputation,
    verifyPromoteAdventurer,
    grantMemberCoins,
    createQuest,
    updateQuest,
    deleteQuest,
  } = useAmphoreus();

  const [repForm, setRepForm] = useState({
    discordId: leaderboard[0]?.discordId || '',
    mode: 'commend',
    amount: 75,
    reason: '',
  });
  const [rosterPage, setRosterPage] = useState(1);
  const [repSubTab, setRepSubTab] = useState('ranks');
  const [submittingRep, setSubmittingRep] = useState(false);
  const [coinsModalTargetId, setCoinsModalTargetId] = useState(null);
  const [editingQuest, setEditingQuest] = useState(null);
  const [savingQuestEdit, setSavingQuestEdit] = useState(false);

  useEffect(() => {
    if (!editingQuest) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !savingQuestEdit) {
        setEditingQuest(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editingQuest, savingQuestEdit]);

  const openCreateQuestModal = () =>
    setEditingQuest({
      mode: 'create',
      title: '',
      description: '',
      cycle: 'daily',
      metricType: 'chat',
      targetCount: 30,
      rewardXp: 240,
      rewardCoins: 180,
      rewardRep: 25,
      minReputation: -1000,
      maxReputation: -200,
    });

  const memberOptions = leaderboard.map((m) => ({
    value: m.discordId,
    label: `${m.displayName} (${m.reputation >= 0 ? `+${m.reputation}` : m.reputation} Rep)`,
  }));

  const activeRepMemberId = leaderboard.some((m) => m.discordId === repForm.discordId)
    ? repForm.discordId
    : leaderboard[0]?.discordId || '';
  const selectedMember = leaderboard.find((m) => m.discordId === activeRepMemberId) || leaderboard[0];

  const handleApplyRep = async (e) => {
    e.preventDefault();
    if (submittingRep || !activeRepMemberId) return;
    setSubmittingRep(true);
    try {
      const mag = Math.abs(Number(repForm.amount) || 50);
      const delta = repForm.mode === 'judge' ? -mag : mag;
      const ok = await adjustReputation(activeRepMemberId, {
        delta,
        reason: repForm.reason,
        mode: repForm.mode,
      });
      if (ok !== false) {
        setRepForm((prev) => ({ ...prev, reason: '' }));
      }
    } finally {
      setSubmittingRep(false);
    }
  };

  const handleSaveQuestEdit = async (e) => {
    e.preventDefault();
    if (!editingQuest || savingQuestEdit) return;
    setSavingQuestEdit(true);
    try {
      const payload = {
        ...editingQuest,
        ...(editingQuest.cycle === 'dark'
          ? { maxReputation: Number(editingQuest.maxReputation ?? -200) }
          : { minReputation: editingQuest.cycle === 'sanctum' ? Number(editingQuest.minReputation ?? 200) : -1000 }),
      };
      const ok =
        editingQuest.mode === 'create'
          ? await createQuest(payload)
          : await updateQuest(editingQuest.id, payload);
      if (ok !== false) {
        setEditingQuest(null);
      }
    } finally {
      setSavingQuestEdit(false);
    }
  };

  const pendingRankCount = adventurers.filter((a) => a.rankRequest?.status === 'pending').length;

  return (
    <div>
      <div className="adm-panel-head">
        <div className="adm-panel-title-wrap">
          <h2 className="adm-panel-title">Guild &amp; Reputasi</h2>
          <p className="adm-panel-desc">
            Verifikasi promosi Rank F hingga SSS, atur reputasi member, berikan Gold / Coins dengan pesan, dan kelola papan Quest Guild.
          </p>
        </div>
        <div className="adm-panel-actions" style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className={repSubTab === 'quests' ? 'action-outline' : 'action-primary'}
            onClick={() => setCoinsModalTargetId(leaderboard.find((m) => !m.isBot)?.discordId || '')}
          >
            <Coins size={15} aria-hidden="true" />
            <span>Beri Coins + Pesan</span>
          </button>
          {repSubTab === 'quests' && (
            <button
              type="button"
              className="action-primary"
              onClick={openCreateQuestModal}
            >
              <Swords size={15} aria-hidden="true" />
              <span>Buat Quest Baru</span>
            </button>
          )}
        </div>
      </div>

      <div className="adm-subtabs" role="tablist" aria-label="Menu Guild & Reputasi">
        {[
          { id: 'ranks', label: 'Antrean Rank', count: pendingRankCount },
          { id: 'reputation', label: 'Reputasi & Roster' },
          { id: 'coins', label: 'Pemberian Coins' },
          { id: 'quests', label: 'Quest Guild', count: quests.length },
        ].map((st) => (
          <button
            key={st.id}
            type="button"
            role="tab"
            aria-selected={repSubTab === st.id}
            className={`adm-subtab-btn${repSubTab === st.id ? ' active' : ''}`}
            onClick={() => setRepSubTab(st.id)}
          >
            <span>{st.label}</span>
            {typeof st.count === 'number' && st.count > 0 && (
              <span className="adm-subtab-count mono">{st.count}</span>
            )}
          </button>
        ))}
      </div>

      {repSubTab === 'ranks' && (
      /* GOD Rank Verification Console (F -> SSS) */
      <div className="adm-section-card">
        <div className="adm-section-head">
          <div>
            <h3>Verifikasi Promosi Rank Human (F hingga SSS)</h3>
          </div>
          <span className="adm-meta-pill is-accent mono">
            {pendingRankCount} Antrean Pending · {adventurers.length} Terdaftar
          </span>
        </div>

        <div className="stream-list">
          {adventurers.length === 0 ? (
            <p style={{ color: 'var(--ink-muted)', padding: '12px 0' }}>
              Belum ada Adventurer terdaftar untuk diverifikasi.
            </p>
          ) : (
            [...adventurers]
              .sort((a, b) => {
                const pa = a.rankRequest?.status === 'pending' ? 1 : 0;
                const pb = b.rankRequest?.status === 'pending' ? 1 : 0;
                return pb - pa;
              })
              .map((adv) => {
                const memberRec = leaderboard.find((m) => m.discordId === adv.discordId);
                return (
                  <AdventurerVerificationRow
                    key={`${adv.id}-${adv.guildRank || 'F'}-${adv.rankRequest?.status || 'none'}`}
                    adv={adv}
                    memberRec={memberRec}
                    verifyPromoteAdventurer={verifyPromoteAdventurer}
                  />
                );
              })
          )}
        </div>
      </div>
      )}

      {repSubTab === 'reputation' && (
        <>
      {/* Judge / Commend Form */}
      <form onSubmit={handleApplyRep} className="adm-section-card">
        <div className="adm-section-head">
          <div>
            <h3>Keputusan Reputasi Dewan GOD</h3>
          </div>
          {selectedMember && <ReputationBadge reputation={selectedMember.reputation ?? 0} />}
        </div>

        <div className="inline-form-grid">
          <div className="field-stack">
            <label className="field-label" htmlFor="rep-member">Target Member</label>
            <CustomSelect
              id="rep-member"
              value={activeRepMemberId}
              onChange={(val) => setRepForm({ ...repForm, discordId: val })}
              options={memberOptions}
            />
          </div>

          <div className="field-stack">
            <label className="field-label" htmlFor="rep-mode">Jenis Keputusan</label>
            <CustomSelect
              id="rep-mode"
              value={repForm.mode}
              onChange={(val) => setRepForm({ ...repForm, mode: val })}
              options={[
                { value: 'commend', label: 'Berikan Penghargaan (+Reputasi)' },
                { value: 'judge', label: 'Jatuhkan Judgement (-Reputasi)' },
              ]}
            />
          </div>

          <div className="field-stack">
            <label className="field-label" htmlFor="rep-amt">Jumlah Poin Reputasi</label>
            <input
              id="rep-amt"
              type="number"
              min="5"
              max="1000"
              required
              className="field-line"
              value={repForm.amount}
              onChange={(e) => setRepForm({ ...repForm, amount: e.target.value })}
            />
          </div>
        </div>

        <div className="field-stack" style={{ marginBottom: '18px' }}>
          <label className="field-label" htmlFor="rep-reason">Alasan / Catatan Dewan</label>
          <input
            id="rep-reason"
            required
            className="field-line"
            placeholder={
              repForm.mode === 'judge'
                ? 'Contoh: Pelanggaran aturan event / mengaktifkan kontrak terlarang...'
                : 'Contoh: Berkontribusi aktif membimbing newcomer di Adventurer Guild...'
            }
            value={repForm.reason}
            onChange={(e) => setRepForm({ ...repForm, reason: e.target.value })}
          />
        </div>

        <button
          type="submit"
          className="action-primary"
          disabled={submittingRep}
          style={repForm.mode === 'judge' ? { background: 'var(--accent-terracotta)', color: '#fff' } : undefined}
        >
          <Scale size={15} />
          <span>
            {submittingRep
              ? 'Menyimpan...'
              : repForm.mode === 'judge'
                ? 'Jatuhkan Judgement Sekarang'
                : 'Berikan Penghargaan Reputasi'}
          </span>
        </button>
      </form>

      {/* Citizen Reputation Roster Summary */}
      {(() => {
        const pageSize = 10;
        const totalPages = Math.max(1, Math.ceil(leaderboard.length / pageSize));
        const safeRosterPage = Math.min(rosterPage, totalPages);
        const startIdx = (safeRosterPage - 1) * pageSize;
        const pagedRoster = leaderboard.slice(startIdx, startIdx + pageSize);
        return (
          <div className="adm-section-card">
            <div className="adm-section-head">
              <div>
                <h3>Roster Reputasi Member ({leaderboard.length})</h3>
              </div>
            </div>
            <div className="ledger-table-wrap desktop-ledger-only">
              <table className="ledger-table">
                <thead>
                  <tr>
                    <th>Member</th>
                    <th>Title</th>
                    <th>Reputasi</th>
                    <th>Coins</th>
                    <th>Aksi Cepat Dewan</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedRoster.map((m) => (
                    <tr key={m.id}>
                      <td>
                        <div style={{ fontWeight: 600 }}>{m.displayName}</div>
                        <TierBadge tier={m.tier} />
                      </td>
                      <td>
                        {getTitleById(m.equippedTitleId) ? (
                          <TitleChip title={getTitleById(m.equippedTitleId)} compact />
                        ) : (
                          <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>-</span>
                        )}
                      </td>
                      <td>
                        <ReputationBadge reputation={m.reputation ?? 0} />
                      </td>
                      <td className="mono" style={{ fontWeight: 600, color: 'var(--accent-bronze)' }}>
                        {(m.coins ?? 250).toLocaleString()}
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            className="title-action-btn"
                            onClick={() => adjustReputation(m.discordId, { delta: 50, reason: 'Apresiasi Cepat GOD', mode: 'commend' })}
                          >
                            +50 Rep
                          </button>
                          <button
                            type="button"
                            className="title-action-btn is-danger"
                            onClick={() => adjustReputation(m.discordId, { delta: -150, reason: 'Sanction Cepat Dewan GOD', mode: 'judge' })}
                          >
                            Judge -150
                          </button>
                          {!m.isBot && (
                            <>
                              <button
                                type="button"
                                className="title-action-btn is-gold"
                                onClick={() => grantMemberCoins(m.discordId, 100, 'Apresiasi Guild dari Dewan GOD')}
                              >
                                +100 Coins
                              </button>
                              <button
                                type="button"
                                className="title-action-btn is-gold"
                                onClick={() => setCoinsModalTargetId(m.discordId || m.id)}
                              >
                                <Coins size={12} />
                                <span>Beri Coins + Pesan</span>
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mobile-ledger-list" style={{ marginTop: '12px' }}>
              {pagedRoster.map((m) => {
                const eqTitle = getTitleById(m.equippedTitleId);
                return (
                  <div key={m.id} className="mobile-ledger-row" style={{ cursor: 'default' }}>
                    <div className="mobile-ledger-head" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
                      <div style={{ minWidth: 0, flex: '1 1 160px' }}>
                        <div style={{ fontWeight: 600, wordBreak: 'break-word' }}>{m.displayName}</div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap', marginTop: '4px' }}>
                          <TierBadge tier={m.tier} />
                          {eqTitle && <TitleChip title={eqTitle} compact />}
                        </div>
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '4px' }}>
                        <ReputationBadge reputation={m.reputation ?? 0} />
                        <span className="mono" style={{ fontSize: '0.74rem', fontWeight: 600, color: 'var(--accent-bronze)' }}>
                          {(m.coins ?? 250).toLocaleString()} Coins
                        </span>
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="title-action-btn"
                        onClick={() => adjustReputation(m.discordId, { delta: 50, reason: 'Apresiasi Cepat GOD', mode: 'commend' })}
                      >
                        +50 Rep
                      </button>
                      <button
                        type="button"
                        className="title-action-btn is-danger"
                        onClick={() => adjustReputation(m.discordId, { delta: -150, reason: 'Sanction Cepat Dewan GOD', mode: 'judge' })}
                      >
                        Judge -150
                      </button>
                      {!m.isBot && (
                        <>
                          <button
                            type="button"
                            className="title-action-btn is-gold"
                            onClick={() => grantMemberCoins(m.discordId, 100, 'Apresiasi Guild dari Dewan GOD')}
                          >
                            +100 Coins
                          </button>
                          <button
                            type="button"
                            className="title-action-btn is-gold"
                            onClick={() => setCoinsModalTargetId(m.discordId || m.id)}
                          >
                            <Coins size={12} />
                            <span>Beri Coins + Pesan</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <PaginationBar
              page={safeRosterPage}
              totalItems={leaderboard.length}
              pageSize={pageSize}
              itemLabel="user"
              onPageChange={setRosterPage}
            />
          </div>
        );
      })()}

      {/* Audit Logs */}
      <div className="adm-section-card">
        <div className="adm-section-head">
          <div>
            <h3>Riwayat Reputasi &amp; Judgement ({reputationLogs.length})</h3>
          </div>
        </div>
        <div className="stream-list">
          {reputationLogs.length === 0 ? (
            <p style={{ color: 'var(--ink-muted)', padding: '12px 0' }}>
              Belum ada riwayat reputasi maupun judgement tercatat.
            </p>
          ) : (
            reputationLogs.slice(0, 10).map((l) => (
              <div key={l.id} className="adm-list-row">
                <div style={{ width: '100%' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontWeight: 600 }}>
                      {l.delta < 0 ? <ShieldAlert size={13} color="var(--accent-terracotta)" /> : <Award size={13} color="var(--accent-laurel)" />}
                      {l.targetName}
                    </span>
                    <span className="mono" style={{ fontSize: '0.76rem', fontWeight: 700, color: l.delta < 0 ? 'var(--accent-terracotta)' : 'var(--accent-laurel)' }}>
                      {l.delta >= 0 ? `+${l.delta}` : l.delta} Rep
                    </span>
                  </div>
                  <div style={{ fontSize: '0.82rem', color: 'var(--ink-secondary)', marginTop: '4px' }}>
                    {l.reason} (oleh <span className="mono">{l.actorName}</span>)
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
        </>
      )}

      {repSubTab === 'coins' && (
        <div className="adm-section-card">
          <div className="adm-section-head">
            <div>
              <h3>Pemberian Gold / Coins Dewan GOD</h3>
            </div>
            <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--accent-bronze)' }}>
              Tersinkronisasi ke Notifikasi Member
            </span>
          </div>
          <p style={{ fontSize: '0.86rem', color: 'var(--ink-secondary)', marginBottom: '16px', lineHeight: 1.55 }}>
            Pilih member tujuan, tentukan nominal Gold / Coins, dan sertakan pesan dari Dewan GOD yang langsung muncul di halaman Notifikasi website member.
          </p>
          <CoinsGrantForm idPrefix="adm-guild-coins" submitLabel="Kirim Coins & Pesan ke Member" />
        </div>
      )}

      {repSubTab === 'quests' && (
      <div className="adm-section-card">
        <div className="adm-section-head">
          <div>
            <h3>Papan Quest Aktif ({quests.length})</h3>
          </div>
        </div>

        <div className="stream-list">
          {quests.length === 0 ? (
            <p style={{ color: 'var(--ink-muted)', padding: '16px 0' }}>
              Belum ada quest diterbitkan. Klik <strong>Buat Quest Baru</strong> di atas.
            </p>
          ) : (
            quests.map((q) => {
              const cycleMap = {
                daily: 'Daily',
                weekly: 'Weekly',
                sanctum: 'Sanctum',
                dark: 'Dark Contract',
              };
              const cycleText = cycleMap[q.cycle] || String(q.cycle || 'Daily');
              return (
                <div key={q.id} className="adm-list-row">
                  <div style={{ minWidth: 0, flex: '1 1 240px' }}>
                    <div className="adm-row-meta">
                      <span className={`adm-meta-pill ${q.cycle === 'dark' ? 'is-pin' : 'is-accent'}`}>
                        {cycleText}
                      </span>
                      <span className="adm-meta-pill mono">{formatQuestMetricBadge(q)}</span>
                      <span className="adm-meta-pill mono">+{q.rewardXp} XP</span>
                      <span className="adm-meta-pill mono">+{q.rewardCoins} Coins</span>
                      <span className="adm-meta-pill mono">{q.rewardRep >= 0 ? `+${q.rewardRep}` : q.rewardRep} Rep</span>
                    </div>
                    <h4 className="adm-row-title">{q.title}</h4>
                  </div>
                  <div className="adm-row-actions">
                    <button
                      type="button"
                      className="title-action-btn"
                      aria-label={`Edit quest ${q.title}`}
                      title={`Edit ${q.title}`}
                      onClick={() =>
                        setEditingQuest({
                          mode: 'edit',
                          id: q.id,
                          title: q.title || '',
                          description: q.description || '',
                          cycle: q.cycle || 'daily',
                          metricType: q.metricType || 'manual',
                          targetCount: q.targetCount ?? 1,
                          rewardXp: q.rewardXp ?? 0,
                          rewardCoins: q.rewardCoins ?? 0,
                          rewardRep: q.rewardRep ?? 0,
                          minReputation: typeof q.minReputation === 'number' ? q.minReputation : (q.cycle === 'sanctum' ? 200 : -1000),
                          maxReputation: typeof q.maxReputation === 'number' ? q.maxReputation : -200,
                        })
                      }
                    >
                      <Edit3 size={13} aria-hidden="true" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      className="title-action-btn is-danger"
                      aria-label={`Hapus quest ${q.title}`}
                      title={`Hapus ${q.title}`}
                      onClick={() => deleteQuest(q.id)}
                    >
                      <Trash2 size={14} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
      )}

      {editingQuest && (
        <ModalPortal>
          <div
            className="scrim-center"
            role="dialog"
            aria-modal="true"
            aria-label="Edit Quest Adventurer Guild"
            onClick={() => {
              if (!savingQuestEdit) setEditingQuest(null);
            }}
          >
            <div
              className="center-sheet"
              style={{ width: 'min(740px, 100%)' }}
              onClick={(e) => e.stopPropagation()}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '16px', marginBottom: '18px' }}>
                <div>
                  <h2 style={{ fontSize: '1.75rem', lineHeight: 1.1 }}>
                    {editingQuest.mode === 'create' ? 'Buat Quest Baru' : 'Edit Guild Quest'}
                  </h2>
                  <p style={{ fontSize: '0.84rem', color: 'var(--ink-secondary)', marginTop: '6px' }}>
                    {editingQuest.mode === 'create'
                      ? 'Terbitkan misi baru agar member dapat menyelesaikannya lewat website maupun bot Discord.'
                      : 'Perubahan judul, tipe, target, maupun hadiah EXP / Coins / Reputasi langsung disinkronkan ke Adventurer Guild & bot Discord.'}
                  </p>
                </div>
                <button
                  type="button"
                  className="icon-action"
                  disabled={savingQuestEdit}
                  onClick={() => setEditingQuest(null)}
                  aria-label="Tutup popup quest"
                >
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleSaveQuestEdit}>
                <QuestFormFields idPrefix="q-edit" form={editingQuest} setForm={setEditingQuest} />

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '18px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="action-outline"
                    disabled={savingQuestEdit}
                    onClick={() => setEditingQuest(null)}
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    className="action-primary"
                    disabled={savingQuestEdit}
                  >
                    <Save size={15} />
                    <span>
                      {savingQuestEdit
                        ? 'Menyimpan...'
                        : editingQuest.mode === 'create'
                          ? 'Terbitkan Quest'
                          : 'Simpan Perubahan Quest'}
                    </span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        </ModalPortal>
      )}

      <CoinsGrantModal
        isOpen={coinsModalTargetId !== null}
        initialTargetId={coinsModalTargetId || ''}
        onClose={() => setCoinsModalTargetId(null)}
      />
    </div>
  );
}
