import { useMemo, useState } from 'react';
import { Check, Copy, Pin } from 'lucide-react';
import { useAmphoreus } from '../context/AmphoreusContext';
import AmphoreusLogo from '../components/AmphoreusLogo';
import RetentionCountdown from '../components/RetentionCountdown';
import TierBadge from '../components/TierBadge';

const CATEGORIES = ['All', 'Decree', 'Community', 'Event', 'System'];

function formatDate(iso) {
  try {
    return new Intl.DateTimeFormat('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export default function AnnocementPage() {
  const { announcements, notify } = useAmphoreus();
  const [category, setCategory] = useState('All');
  const [selectedId, setSelectedId] = useState(announcements[0]?.id || null);
  const [copied, setCopied] = useState(false);

  const filtered = useMemo(
    () => announcements.filter((a) => category === 'All' || a.category === category),
    [announcements, category]
  );

  const activeArticle =
    filtered.find((a) => a.id === selectedId) || filtered[0] || announcements[0];

  const copyDispatch = async () => {
    if (!activeArticle) return;
    try {
      await navigator.clipboard.writeText(`${activeArticle.title}\n\n${activeArticle.body}`);
      setCopied(true);
      notify('Copied dispatch manuscript.', 'success');
      setTimeout(() => setCopied(false), 1800);
    } catch {
      notify('Copy failed.', 'error');
    }
  };

  return (
    <div className="page-transition">
      <section className="masthead-band">
        <div className="wrap masthead-split">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
              <AmphoreusLogo size={38} showText={false} />
              <h1 className="page-title">Annocement</h1>
            </div>
          </div>
          <p style={{ color: 'var(--ink-secondary)', lineHeight: 1.65 }}>
            Pengumuman dan info resmi dari Dewan GOD melalui <code>/announce create</code> di Discord atau Admin Dashboard. Pilih salah satu judul di sebelah kiri untuk membaca isi lengkapnya.
          </p>
        </div>
      </section>

      <section className="band-base">
        <div className="wrap">
          <div className="filter-strip">
            <div className="tab-row">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  className={`tab-btn ${category === cat ? 'active' : ''}`}
                  onClick={() => setCategory(cat)}
                >
                  {cat === 'All' ? 'Semua' : cat}
                </button>
              ))}
            </div>
            <span className="mono" style={{ fontSize: '0.74rem', color: 'var(--ink-muted)' }}>
              {filtered.length} Pengumuman
            </span>
          </div>

          {filtered.length === 0 ? (
            <p style={{ color: 'var(--ink-muted)', padding: '32px 0' }}>
              Belum ada pengumuman resmi. GOD dapat menerbitkan melalui <code>/announce</code> di Discord atau Admin Dashboard.
            </p>
          ) : (
            <div className="sticky-split">
            {/* Selectable Dispatch Index */}
            <div className="stream-list">
              {filtered.map((item) => {
                const isSelected = activeArticle?.id === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className="stream-row interactive"
                    onClick={() => setSelectedId(item.id)}
                    style={{
                      textAlign: 'left',
                      width: '100%',
                      paddingLeft: isSelected ? '12px' : undefined,
                      borderBottomColor: isSelected ? 'var(--accent-terracotta)' : undefined,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px' }}>
                      <span
                        className="mono"
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                          fontSize: '0.72rem',
                          fontWeight: 600,
                          color: item.priority === 'pinned' ? 'var(--accent-terracotta)' : 'var(--accent-bronze)',
                        }}
                      >
                        {item.priority === 'pinned' && <Pin size={12} />}
                        <span>{item.priority === 'pinned' ? `PINNED ${item.category.toUpperCase()}` : item.category.toUpperCase()}</span>
                      </span>
                      <span className="mono" style={{ fontSize: '0.7rem', color: 'var(--ink-muted)' }}>
                        {formatDate(item.createdAt)}
                      </span>
                    </div>
                    <h3 style={{ fontSize: '1.55rem', lineHeight: 1.12, marginTop: '8px', color: isSelected ? 'var(--accent-terracotta)' : 'var(--ink-primary)' }}>
                      {item.title}
                    </h3>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '8px', gap: '10px', flexWrap: 'wrap' }}>
                      <TierBadge tier={item.authorTier} />
                      <RetentionCountdown item={item} compact />
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Sticky Reading Pane */}
            {activeArticle && (
              <article key={activeArticle.id} className="sticky-col page-transition" style={{ paddingLeft: '16px', borderLeft: '1.5px solid var(--rule-strong)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
                  <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--accent-terracotta)' }}>
                    {activeArticle.priority === 'pinned' ? `Pinned ${activeArticle.category}` : activeArticle.category}
                  </span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                    <RetentionCountdown item={activeArticle} />
                    <span className="mono" style={{ fontSize: '0.74rem', color: 'var(--ink-muted)' }}>
                      {formatDate(activeArticle.createdAt)}
                      {activeArticle.updatedAt ? ` · Diedit ${formatDate(activeArticle.updatedAt)}` : ''}
                    </span>
                  </div>
                </div>

                <h2 style={{ fontSize: '2.7rem', lineHeight: 1.04, marginTop: '12px' }}>{activeArticle.title}</h2>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '18px', paddingBottom: '18px', borderBottom: '1px solid var(--rule-hairline)', flexWrap: 'wrap', gap: '12px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <img src={activeArticle.authorAvatar} alt={activeArticle.authorName} className="avatar-circle" />
                    <div>
                      <div style={{ fontWeight: 600 }}>{activeArticle.authorName}</div>
                      <TierBadge tier={activeArticle.authorTier} showRank />
                    </div>
                  </div>
                  <button type="button" className="action-outline" onClick={copyDispatch}>
                    {copied ? <Check size={14} /> : <Copy size={14} />}
                    <span>{copied ? 'Tersalin' : 'Salin Teks'}</span>
                  </button>
                </div>

                {activeArticle.imageUrl && (
                  <div className="plate-frame media-article-frame">
                    <img
                      src={activeArticle.imageUrl}
                      alt={activeArticle.title}
                      referrerPolicy="no-referrer"
                    />
                  </div>
                )}

                <p style={{ marginTop: '20px', whiteSpace: 'pre-line', color: 'var(--ink-secondary)', lineHeight: 1.8, fontSize: '1.02rem' }}>
                  {activeArticle.body}
                </p>

                {activeArticle.tags && activeArticle.tags.length > 0 && (
                  <div style={{ display: 'flex', gap: '14px', flexWrap: 'wrap', marginTop: '22px' }} className="mono">
                    {activeArticle.tags.map((tag) => (
                      <span key={tag} style={{ fontSize: '0.74rem', color: 'var(--ink-muted)' }}>
                        #{tag}
                      </span>
                    ))}
                  </div>
                )}
              </article>
            )}
          </div>
          )}
        </div>
      </section>
    </div>
  );
}
