import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Globe,
  Search,
  Server,
  Trash2,
  X,
} from 'lucide-react';
import { useAmphoreus } from '../context/AmphoreusContext';
import CustomSelect from './CustomSelect';
import PaginationBar from './PaginationBar';

const JAKARTA_TZ = 'Asia/Jakarta';

const SOURCE_OPTIONS = [
  { value: 'all', label: 'Semua Sumber' },
  { value: 'frontend', label: 'Website (Frontend)' },
  { value: 'api', label: 'API Server' },
  { value: 'bot', label: 'Discord Bot' },
];

const SEVERITY_OPTIONS = [
  { value: 'all', label: 'Semua Level' },
  { value: 'error', label: 'Error Kritis' },
  { value: 'warn', label: 'Peringatan (Warn)' },
];

const SOURCE_META = {
  frontend: { label: 'Website', icon: Globe },
  api: { label: 'API Server', icon: Server },
  bot: { label: 'Discord Bot', icon: Bot },
};

function formatWibDateTime(isoStr) {
  if (!isoStr) return '-';
  const dt = new Date(isoStr);
  if (Number.isNaN(dt.getTime())) return '-';
  try {
    return `${new Intl.DateTimeFormat('id-ID', {
      timeZone: JAKARTA_TZ,
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(dt)} WIB`;
  } catch {
    return dt.toISOString().slice(0, 19).replace('T', ' ');
  }
}

export default function SystemErrorPanel() {
  const {
    systemErrors,
    errorLogsUpdatedAt,
    clearSystemErrors,
    databaseEnabled,
    databaseError,
  } = useAmphoreus();

  const [sourceFilter, setSourceFilter] = useState('all');
  const [severityFilter, setSeverityFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [expandedMap, setExpandedMap] = useState({});
  const [copiedId, setCopiedId] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearing, setClearing] = useState(false);

  const summary = useMemo(() => {
    let errors = 0;
    let warns = 0;
    let totalEvents = 0;
    const bySource = { frontend: 0, api: 0, bot: 0 };

    for (const item of systemErrors) {
      const qty = Math.max(1, Number(item.count) || 1);
      totalEvents += qty;
      if (item.severity === 'warn') warns += 1;
      else errors += 1;
      if (item.source && Object.prototype.hasOwnProperty.call(bySource, item.source)) {
        bySource[item.source] += 1;
      }
    }

    return {
      uniqueCount: systemErrors.length,
      totalEvents,
      errors,
      warns,
      bySource,
    };
  }, [systemErrors]);

  const normalizedQuery = query.trim().toLowerCase();
  const filteredErrors = useMemo(
    () =>
      systemErrors.filter((item) => {
        if (sourceFilter !== 'all' && item.source !== sourceFilter) return false;
        if (severityFilter !== 'all' && item.severity !== severityFilter) return false;
        if (!normalizedQuery) return true;
        const haystack = [
          item.source,
          item.module,
          item.code,
          item.message,
          item.detail,
          item.route,
          item.actor,
        ]
          .join(' ')
          .toLowerCase();
        return haystack.includes(normalizedQuery);
      }),
    [systemErrors, sourceFilter, severityFilter, normalizedQuery]
  );

  const pageSize = 10;
  const totalPages = Math.max(1, Math.ceil(filteredErrors.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedErrors = filteredErrors.slice((safePage - 1) * pageSize, safePage * pageSize);

  const toggleExpand = (key) => {
    setExpandedMap((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleClearAll = async () => {
    if (clearing) return;
    if (!confirmClear) {
      setConfirmClear(true);
      return;
    }
    setClearing(true);
    try {
      await clearSystemErrors();
      setConfirmClear(false);
      setExpandedMap({});
      setPage(1);
    } finally {
      setClearing(false);
    }
  };

  const handleCopyTrace = async (entry) => {
    const payload = [
      `[${String(entry.severity || 'error').toUpperCase()}] ${entry.source || 'system'} / ${entry.module || 'Runtime'}${entry.code ? ` (${entry.code})` : ''}`,
      `Message: ${entry.message}`,
      entry.route ? `Route: ${entry.route}` : '',
      entry.actor ? `Actor: ${entry.actor}` : '',
      `Count: ${entry.count || 1}x | Last: ${entry.lastSeenAt || '-'}`,
      entry.detail ? `\nTrace / Detail:\n${entry.detail}` : '',
    ]
      .filter(Boolean)
      .join('\n');
    try {
      await navigator.clipboard.writeText(payload);
      setCopiedId(entry.fingerprint || entry.id);
      window.setTimeout(() => setCopiedId(''), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div>
      <div className="syserr-head adm-panel-head">
        <div className="adm-panel-title-wrap">
          <h2 className="adm-panel-title">Monitor Bug &amp; Error Realtime</h2>
          <p className="adm-panel-desc">
            Mencatat exception website, API `/api/db`, dan Discord Bot. Error otomatis hilang saat masalah terselesaikan.
          </p>
        </div>

        <div className="syserr-head-actions">
          <span className="syserr-live-tag mono">
            <span className="pulse-beacon" aria-hidden="true" />
            <span>{databaseEnabled ? 'Auto-sync 4 dtk' : 'Mode Lokal'}</span>
            {errorLogsUpdatedAt ? ` · ${formatWibDateTime(errorLogsUpdatedAt)}` : ''}
          </span>

          {systemErrors.length > 0 && (
            <button
              type="button"
              className={`action-outline syserr-btn ${confirmClear ? 'is-danger-confirm' : ''}`}
              disabled={clearing}
              onClick={handleClearAll}
              onBlur={() => setConfirmClear(false)}
            >
              <Trash2 size={14} aria-hidden="true" />
              <span>{clearing ? 'Menghapus...' : confirmClear ? 'Konfirmasi Hapus' : 'Bersihkan Log'}</span>
            </button>
          )}
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="stats-kpi-grid" style={{ marginTop: '20px' }}>
        <div className="stats-kpi-cell">
          <span className="field-label">Error Unik / Total</span>
          <div className="stats-kpi-value" style={{ fontSize: '1.75rem' }}>
            {summary.uniqueCount}
            <span className="mono" style={{ fontSize: '0.8rem', color: 'var(--ink-muted)', marginLeft: '8px' }}>
              ({summary.totalEvents} kejadian)
            </span>
          </div>
        </div>
        <div className="stats-kpi-cell">
          <span className="field-label">Error Kritis</span>
          <div
            className="stats-kpi-value"
            style={{
              fontSize: '1.75rem',
              color: summary.errors > 0 ? 'var(--accent-terracotta)' : 'var(--accent-laurel)',
            }}
          >
            {summary.errors}
          </div>
        </div>
        <div className="stats-kpi-cell">
          <span className="field-label">Peringatan (Warn)</span>
          <div
            className="stats-kpi-value"
            style={{
              fontSize: '1.75rem',
              color: summary.warns > 0 ? 'var(--accent-bronze)' : 'var(--ink-primary)',
            }}
          >
            {summary.warns}
          </div>
        </div>
        <div className="stats-kpi-cell">
          <span className="field-label">Per Sumber</span>
          <div className="mono" style={{ fontSize: '0.82rem', fontWeight: 600, marginTop: '6px', color: 'var(--ink-secondary)' }}>
            Web {summary.bySource.frontend} · API {summary.bySource.api} · Bot {summary.bySource.bot}
          </div>
        </div>
      </div>

      {databaseError && (
        <div className="syserr-active-banner" role="status">
          <AlertTriangle size={15} color="var(--accent-terracotta)" style={{ flexShrink: 0 }} />
          <span className="mono" style={{ fontSize: '0.78rem' }}>
            Status koneksi aktif: {databaseError}
          </span>
        </div>
      )}

      {/* Filter Toolbar */}
      <div className="syserr-toolbar">
        <div className="title-catalog-search" style={{ flex: '1 1 240px' }}>
          <Search size={14} className="title-catalog-search-icon" aria-hidden="true" />
          <input
            type="search"
            className="title-catalog-search-input"
            aria-label="Cari pesan error, kode, modul, atau route"
            placeholder="Cari pesan, kode, modul, route..."
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
          />
          {query && (
            <button
              type="button"
              className="title-catalog-search-clear"
              aria-label="Hapus pencarian error"
              onClick={() => {
                setQuery('');
                setPage(1);
              }}
            >
              <X size={12} />
            </button>
          )}
        </div>

        <div className="syserr-select-wrap">
          <CustomSelect
            id="syserr-source-filter"
            ariaLabel="Filter sumber error"
            value={sourceFilter}
            onChange={(val) => {
              setSourceFilter(val);
              setPage(1);
            }}
            options={SOURCE_OPTIONS}
          />
        </div>

        <div className="syserr-select-wrap">
          <CustomSelect
            id="syserr-severity-filter"
            ariaLabel="Filter tingkat error"
            value={severityFilter}
            onChange={(val) => {
              setSeverityFilter(val);
              setPage(1);
            }}
            options={SEVERITY_OPTIONS}
          />
        </div>
      </div>

      {/* Error List */}
      <div className="syserr-list" role="list">
        {systemErrors.length === 0 ? (
          <div className="syserr-empty" role="status">
            <CheckCircle2 size={26} color="var(--accent-laurel)" aria-hidden="true" />
            <div style={{ fontWeight: 600, color: 'var(--ink-primary)' }}>
              Belum ada bug atau error sistem tercatat
            </div>
            <p style={{ fontSize: '0.84rem', color: 'var(--ink-secondary)', maxWidth: '54ch' }}>
              Monitor aktif menangkap <code>window.error</code>, <code>unhandledrejection</code>, React crash, kegagalan <code>/api/db</code>, serta exception Discord Bot.
            </p>
          </div>
        ) : filteredErrors.length === 0 ? (
          <div className="syserr-empty" role="status">
            <p style={{ fontSize: '0.88rem', color: 'var(--ink-secondary)' }}>
              Tidak ada log error yang sesuai dengan filter atau kata kunci.
            </p>
            <button
              type="button"
              className="action-outline"
              onClick={() => {
                setSourceFilter('all');
                setSeverityFilter('all');
                setQuery('');
                setPage(1);
              }}
            >
              Reset Filter
            </button>
          </div>
        ) : (
          pagedErrors.map((entry) => {
            const key = entry.fingerprint || entry.id;
            const isExpanded = Boolean(expandedMap[key]);
            const isWarn = entry.severity === 'warn';
            const srcMeta = SOURCE_META[entry.source] || SOURCE_META.frontend;
            const SrcIcon = srcMeta.icon;
            const isCopied = copiedId === key;

            return (
              <article
                key={key}
                role="listitem"
                className={`syserr-row ${isWarn ? 'is-warn' : 'is-error'}`}
              >
                <div className="syserr-row-top">
                  <div className="syserr-badges">
                    <span className={`syserr-sev mono ${isWarn ? 'is-warn' : 'is-error'}`}>
                      {isWarn ? 'WARN' : 'ERROR'}
                    </span>
                    <span className="syserr-src">
                      <SrcIcon size={12} aria-hidden="true" />
                      <span>{srcMeta.label}</span>
                    </span>
                    <span className="syserr-mod mono">
                      {entry.module || 'System'}
                      {entry.code ? ` · ${entry.code}` : ''}
                    </span>
                    {(Number(entry.count) || 1) > 1 && (
                      <span className="syserr-count mono" title={`Terulang ${entry.count} kali`}>
                        {entry.count}x
                      </span>
                    )}
                  </div>

                  <div className="syserr-row-meta">
                    <time className="mono syserr-time" dateTime={entry.lastSeenAt || ''}>
                      {formatWibDateTime(entry.lastSeenAt)}
                    </time>
                    <button
                      type="button"
                      className="syserr-expand-btn"
                      aria-expanded={isExpanded}
                      aria-label={isExpanded ? 'Tutup detail trace' : 'Lihat detail trace'}
                      onClick={() => toggleExpand(key)}
                    >
                      <ChevronDown
                        size={15}
                        style={{
                          transform: isExpanded ? 'rotate(180deg)' : 'rotate(0deg)',
                          transition: 'transform 0.2s ease',
                        }}
                      />
                    </button>
                  </div>
                </div>

                <button
                  type="button"
                  className="syserr-msg-btn"
                  onClick={() => toggleExpand(key)}
                >
                  {entry.message}
                </button>

                {(entry.route || entry.actor) && (
                  <div className="syserr-subline mono">
                    {entry.route ? `Target: ${entry.route}` : ''}
                    {entry.route && entry.actor ? ' · ' : ''}
                    {entry.actor ? `Oleh: ${entry.actor}` : ''}
                  </div>
                )}

                {isExpanded && (
                  <div className="syserr-detail-box">
                    <div className="syserr-detail-meta mono">
                      <span>Pertama: {formatWibDateTime(entry.firstSeenAt)}</span>
                      <span>Terakhir: {formatWibDateTime(entry.lastSeenAt)}</span>
                      <button
                        type="button"
                        className="syserr-copy-btn"
                        onClick={() => handleCopyTrace(entry)}
                      >
                        {isCopied ? <Check size={12} /> : <Copy size={12} />}
                        <span>{isCopied ? 'Tersalin' : 'Salin Trace'}</span>
                      </button>
                    </div>
                    <pre className="syserr-trace mono">
                      {entry.detail || 'Tidak ada stack trace tambahan.'}
                    </pre>
                  </div>
                )}
              </article>
            );
          })
        )}
      </div>

      <PaginationBar
        page={safePage}
        totalItems={filteredErrors.length}
        pageSize={pageSize}
        itemLabel="error"
        onPageChange={setPage}
      />
    </div>
  );
}
