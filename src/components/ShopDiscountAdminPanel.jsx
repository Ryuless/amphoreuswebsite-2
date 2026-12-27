import { useMemo, useState } from 'react';
import { Percent, RotateCcw, Save, Search, Tag } from 'lucide-react';
import { useAmphoreus } from '../context/AmphoreusContext';
import {
  ALL_COSMETIC_ITEMS,
  COIN_SHOP_ITEMS,
  COSMETIC_PACKAGES,
  COSMETIC_TIER_LABELS,
  DEFAULT_SHOP_DISCOUNTS,
  SHOP_ITEMS_PER_LIST,
  clampDiscountPct,
  normalizeShopDiscounts,
  resolveShopDiscountedPrice,
} from '../utils/coinShopHelpers';
import PaginationBar from './PaginationBar';

const DISCOUNT_MODES = [
  {
    id: 'none',
    title: 'Tanpa Diskon Global',
    desc: 'Harga normal kecuali entitas yang diberi diskon spesifik (override) di daftar bawah.',
  },
  {
    id: 'all_global',
    title: 'Global Menyeluruh (Semua)',
    desc: 'Satu persentase diskon berlaku sekaligus untuk seluruh Item, Kosmetik, maupun Package.',
  },
  {
    id: 'category_global',
    title: 'Global Terpisah per Grup',
    desc: 'Atur persentase diskon berbeda secara global untuk Item, Kosmetik Satuan, dan Package.',
  },
];

const ENTRY_FILTERS = [
  { id: 'all', label: 'Semua' },
  { id: 'item', label: 'Item' },
  { id: 'cosmetic', label: 'Kosmetik' },
  { id: 'package', label: 'Package' },
];

export default function ShopDiscountAdminPanel() {
  const { botConfig, updateBotConfig, notify } = useAmphoreus();

  const savedDiscounts = useMemo(
    () => normalizeShopDiscounts(botConfig?.shopDiscounts || DEFAULT_SHOP_DISCOUNTS),
    [botConfig?.shopDiscounts]
  );

  const [draft, setDraft] = useState(null);
  const [filterKind, setFilterKind] = useState('all');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [saving, setSaving] = useState(false);

  const working = draft || savedDiscounts;
  const hasUnsaved = draft !== null;

  const catalogRows = useMemo(() => {
    const items = COIN_SHOP_ITEMS.map((it) => ({
      id: it.id,
      targetKind: 'item',
      groupLabel: `Item · ${it.category}`,
      name: it.name,
      tierLabel: it.badge,
      baseCost: it.cost,
    }));
    const cosmetics = ALL_COSMETIC_ITEMS.map((cos) => ({
      id: cos.id,
      targetKind: 'cosmetic',
      groupLabel: `Kosmetik · ${cos.theme}`,
      name: cos.name,
      tierLabel: COSMETIC_TIER_LABELS[cos.priceTier] || cos.badge,
      baseCost: cos.cost,
    }));
    const pkgs = COSMETIC_PACKAGES.map((pkg) => ({
      id: pkg.id,
      targetKind: 'package',
      groupLabel: `Package · ${pkg.theme}`,
      name: pkg.name,
      tierLabel: 'Bundel 4 Kosmetik',
      baseCost: pkg.cost,
    }));
    return [...pkgs, ...cosmetics, ...items];
  }, []);

  const filteredRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return catalogRows.filter((row) => {
      if (filterKind !== 'all' && row.targetKind !== filterKind) return false;
      if (!q) return true;
      return (
        row.name.toLowerCase().includes(q) ||
        row.id.toLowerCase().includes(q) ||
        row.groupLabel.toLowerCase().includes(q)
      );
    });
  }, [catalogRows, filterKind, query]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / SHOP_ITEMS_PER_LIST));
  const safePage = Math.max(1, Math.min(page, totalPages));
  const pageRows = useMemo(() => {
    const start = (safePage - 1) * SHOP_ITEMS_PER_LIST;
    return filteredRows.slice(start, start + SHOP_ITEMS_PER_LIST);
  }, [filteredRows, safePage]);

  const patchDraft = (updater) => {
    setDraft((prev) => {
      const base = prev || savedDiscounts;
      return typeof updater === 'function' ? updater(base) : { ...base, ...updater };
    });
  };

  const setOverridePct = (id, rawVal) => {
    patchDraft((base) => {
      const nextOverrides = { ...(base.overrides || {}) };
      if (rawVal === '' || rawVal === null || rawVal === undefined) {
        delete nextOverrides[id];
      } else {
        nextOverrides[id] = clampDiscountPct(rawVal);
      }
      return { ...base, overrides: nextOverrides };
    });
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      const normalized = normalizeShopDiscounts(working);
      const ok = await updateBotConfig({ shopDiscounts: normalized });
      if (ok !== false) {
        setDraft(null);
        notify('Pengaturan diskon Treasury Shop berhasil disimpan ke MongoDB & Bot Discord.', 'success');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleResetAll = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const clean = normalizeShopDiscounts(DEFAULT_SHOP_DISCOUNTS);
      const ok = await updateBotConfig({ shopDiscounts: clean });
      if (ok !== false) {
        setDraft(null);
        notify('Seluruh diskon Treasury Shop direset ke harga normal (0%).', 'info');
      }
    } finally {
      setSaving(false);
    }
  };

  const overrideCount = Object.keys(working.overrides || {}).length;

  return (
    <form onSubmit={handleSave}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '16px', marginBottom: '22px' }}>
        <div>
          <span className="kicker">Treasury Economy &amp; Promotions</span>
          <h2 style={{ fontSize: '2.2rem', marginTop: '4px' }}>Shop &amp; Diskon</h2>
          <p style={{ color: 'var(--ink-secondary)', marginTop: '4px', maxWidth: '62ch' }}>
            Atur diskon global menyeluruh, diskon global terpisah (Item, Kosmetik, Package), atau override diskon spesifik per item/kosmetik/package hingga maksimal 90%. Perubahan langsung tersinkron ke Website &amp; Bot `/shop`.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="action-outline"
            disabled={saving}
            onClick={handleResetAll}
          >
            <RotateCcw size={14} />
            <span>Reset Semua ke 0%</span>
          </button>
          <button type="submit" className="action-primary" disabled={saving}>
            <Save size={15} />
            <span>{saving ? 'Menyimpan...' : 'Simpan Pengaturan Diskon'}</span>
          </button>
        </div>
      </div>

      {/* Band 1: Global Discount Mode Selector */}
      <div style={{ padding: '20px 0', borderTop: '1px solid var(--rule-hairline)', borderBottom: '1px solid var(--rule-hairline)' }}>
        <span className="kicker">1. Mode Diskon Global</span>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
            gap: '12px',
            marginTop: '12px',
          }}
        >
          {DISCOUNT_MODES.map((m) => {
            const active = working.mode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                className={`guild-class-option ${active ? 'active' : ''}`}
                onClick={() => patchDraft({ mode: m.id })}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                  <Percent size={14} color={active ? 'var(--accent-terracotta)' : 'var(--accent-bronze)'} />
                  <strong>{m.title}</strong>
                </div>
                <span style={{ fontSize: '0.82rem', color: 'var(--ink-secondary)', lineHeight: 1.5 }}>
                  {m.desc}
                </span>
              </button>
            );
          })}
        </div>

        {working.mode === 'all_global' && (
          <div className="inline-form-grid" style={{ marginTop: '18px' }}>
            <div className="field-stack">
              <label className="field-label" htmlFor="disc-all-pct">
                Diskon Global Menyeluruh — Semua Item, Kosmetik &amp; Package (%)
              </label>
              <input
                id="disc-all-pct"
                type="number"
                min={0}
                max={90}
                className="field-line mono"
                value={working.globalAllPct}
                onChange={(e) => patchDraft({ globalAllPct: clampDiscountPct(e.target.value) })}
              />
            </div>
          </div>
        )}

        {working.mode === 'category_global' && (
          <div className="inline-form-grid" style={{ marginTop: '18px' }}>
            <div className="field-stack">
              <label className="field-label" htmlFor="disc-item-pct">
                Diskon Global Item Utilitas (%)
              </label>
              <input
                id="disc-item-pct"
                type="number"
                min={0}
                max={90}
                className="field-line mono"
                value={working.globalItemPct}
                onChange={(e) => patchDraft({ globalItemPct: clampDiscountPct(e.target.value) })}
              />
            </div>
            <div className="field-stack">
              <label className="field-label" htmlFor="disc-cos-pct">
                Diskon Global Kosmetik Satuan (%)
              </label>
              <input
                id="disc-cos-pct"
                type="number"
                min={0}
                max={90}
                className="field-line mono"
                value={working.globalCosmeticPct}
                onChange={(e) => patchDraft({ globalCosmeticPct: clampDiscountPct(e.target.value) })}
              />
            </div>
            <div className="field-stack">
              <label className="field-label" htmlFor="disc-pkg-pct">
                Diskon Global Kosmetik Package (%)
              </label>
              <input
                id="disc-pkg-pct"
                type="number"
                min={0}
                max={90}
                className="field-line mono"
                value={working.globalPackagePct}
                onChange={(e) => patchDraft({ globalPackagePct: clampDiscountPct(e.target.value) })}
              />
            </div>
          </div>
        )}
      </div>

      {/* Band 2: Per-Entity Specific Discount Overrides (5 rows per page) */}
      <div style={{ paddingTop: '24px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: '14px', marginBottom: '14px' }}>
          <div>
            <span className="kicker">2. Diskon Spesifik Per Item / Kosmetik / Package</span>
            <h3 style={{ fontSize: '1.5rem', marginTop: '4px' }}>
              Override Per Entitas ({overrideCount} Aktif)
            </h3>
            <p style={{ fontSize: '0.84rem', color: 'var(--ink-muted)', marginTop: '4px' }}>
              Isi persentase spesifik untuk mengganti diskon global pada entitas tertentu (kosongkan untuk kembali mengikuti diskon global).
            </p>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
            <div className="stats-pill-group">
              {ENTRY_FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  className={`stats-pill-btn ${filterKind === f.id ? 'active' : ''}`}
                  onClick={() => {
                    setFilterKind(f.id);
                    setPage(1);
                  }}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <div className="search-line">
              <Search size={14} color="var(--ink-muted)" />
              <input
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
                placeholder="Cari item, tema, package..."
              />
            </div>
          </div>
        </div>

        <div className="stream-list">
          {pageRows.length === 0 ? (
            <p style={{ color: 'var(--ink-muted)', padding: '16px 0' }}>
              Tidak ada entitas Treasury yang cocok dengan pencarian Anda.
            </p>
          ) : (
            pageRows.map((row) => {
              const hasExplicitOverride = Object.prototype.hasOwnProperty.call(
                working.overrides || {},
                row.id
              );
              const overrideVal = hasExplicitOverride ? working.overrides[row.id] : '';
              const priceInfo = resolveShopDiscountedPrice(
                row.baseCost,
                row.targetKind,
                row.id,
                working
              );

              return (
                <div
                  key={row.id}
                  className="stream-row"
                  style={{
                    padding: '15px 0',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '16px',
                    flexWrap: 'wrap',
                  }}
                >
                  <div style={{ flex: '1 1 250px', minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <span className="mono" style={{ fontSize: '0.68rem', color: 'var(--accent-cobalt)', fontWeight: 700, textTransform: 'uppercase' }}>
                        {row.groupLabel}
                      </span>
                      <span className="mono" style={{ fontSize: '0.68rem', color: 'var(--ink-muted)' }}>
                        {row.tierLabel}
                      </span>
                      {priceInfo.hasDiscount && (
                        <span className="mono" style={{ fontSize: '0.7rem', color: 'var(--accent-laurel)', fontWeight: 700 }}>
                          <Tag size={10} style={{ verticalAlign: '-1px', marginRight: '3px' }} />
                          -{priceInfo.discountPct}% ({priceInfo.source === 'override' ? 'Override' : 'Global'})
                        </span>
                      )}
                    </div>
                    <strong style={{ display: 'block', fontSize: '1.05rem', marginTop: '3px' }}>
                      {row.name}
                    </strong>
                    <div className="mono" style={{ fontSize: '0.76rem', color: 'var(--ink-secondary)', marginTop: '3px' }}>
                      Harga Dasar: {row.baseCost.toLocaleString()} Coins &rarr;{' '}
                      <strong style={{ color: priceInfo.hasDiscount ? 'var(--accent-laurel)' : 'var(--accent-bronze)' }}>
                        {priceInfo.finalCost.toLocaleString()} Coins
                      </strong>
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                    <div style={{ width: '110px' }}>
                      <input
                        type="number"
                        min={0}
                        max={90}
                        className="field-line mono"
                        placeholder="Global"
                        value={overrideVal}
                        onChange={(e) => setOverridePct(row.id, e.target.value)}
                        aria-label={`Diskon override ${row.name}`}
                      />
                    </div>
                    <span className="mono" style={{ fontSize: '0.78rem', color: 'var(--ink-muted)' }}>%</span>
                    {hasExplicitOverride && (
                      <button
                        type="button"
                        className="action-subtle mono"
                        style={{ fontSize: '0.72rem' }}
                        onClick={() => setOverridePct(row.id, '')}
                      >
                        Ikuti Global
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        <PaginationBar
          page={safePage}
          totalItems={filteredRows.length}
          pageSize={SHOP_ITEMS_PER_LIST}
          itemLabel="entitas"
          onPageChange={setPage}
        />
      </div>

      {hasUnsaved && (
        <div
          className="mono"
          style={{
            marginTop: '14px',
            fontSize: '0.76rem',
            fontWeight: 600,
            color: 'var(--accent-bronze)',
          }}
        >
          Ada perubahan diskon yang belum disimpan — klik &quot;Simpan Pengaturan Diskon&quot;.
        </div>
      )}
    </form>
  );
}
