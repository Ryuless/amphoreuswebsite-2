import { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Columns3, Heart, LayoutGrid, Plus, Search, X, ZoomIn, ZoomOut } from 'lucide-react';
import { useAmphoreus } from '../context/AmphoreusContext';
import CustomSelect from '../components/CustomSelect';
import ImageUploadField from '../components/ImageUploadField';
import ModalPortal from '../components/ModalPortal';
import { FilmstripTrack, Reveal } from '../components/MotionPrimitives';
import RetentionCountdown from '../components/RetentionCountdown';
import TierBadge from '../components/TierBadge';

const CATEGORIES = ['All', 'Fanart', 'In-Game', 'Lore', 'Community'];

export default function GaleryPage() {
  const { gallery, toggleGalleryLike, createGalleryItem, currentUser, setAuthModalOpen } = useAmphoreus();
  const [category, setCategory] = useState('All');
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState('masonry');
  const [selectedId, setSelectedId] = useState(null);
  const [zoomed, setZoomed] = useState(false);
  const [showSubmit, setShowSubmit] = useState(false);

  const [form, setForm] = useState({
    title: '',
    category: 'Fanart',
    imageUrl: '',
    caption: '',
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return gallery.filter((item) => {
      const catMatch = category === 'All' || item.category === category;
      const textMatch =
        !q ||
        item.title.toLowerCase().includes(q) ||
        item.artistName.toLowerCase().includes(q) ||
        (item.caption || '').toLowerCase().includes(q);
      return catMatch && textMatch;
    });
  }, [gallery, category, search]);

  const selectedIndex = useMemo(
    () => filtered.findIndex((p) => p.id === selectedId),
    [filtered, selectedId]
  );
  const selectedPlate = selectedIndex >= 0 ? filtered[selectedIndex] : null;

  const stepLightbox = useCallback(
    (delta) => {
      if (filtered.length === 0 || selectedIndex < 0) return;
      const nextIdx = (selectedIndex + delta + filtered.length) % filtered.length;
      setSelectedId(filtered[nextIdx].id);
      setZoomed(false);
    },
    [filtered, selectedIndex]
  );

  useEffect(() => {
    if (!showSubmit) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') setShowSubmit(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showSubmit]);

  useEffect(() => {
    if (!selectedPlate) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') setSelectedId(null);
      if (e.key === 'ArrowRight') stepLightbox(1);
      if (e.key === 'ArrowLeft') stepLightbox(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedPlate, stepLightbox]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.title.trim() || !form.imageUrl.trim()) return;
    await createGalleryItem(form, true);
    setForm({ title: '', category: 'Fanart', imageUrl: '', caption: '' });
    setShowSubmit(false);
  };

  return (
    <div className="page-transition">
      <section className="masthead-band">
        <div className="wrap masthead-split">
          <div>
            <span className="kicker">Exhibition Archive</span>
            <h1 className="page-title">Galery</h1>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', alignItems: 'flex-start' }}>
            <p style={{ color: 'var(--ink-secondary)', lineHeight: 1.65 }}>
              Borderless visual works synced from Discord <code>/gallery create</code>. Switch between masonry or
              horizontal filmstrip, or click any artwork to inspect in keyboard-navigable lightbox mode.
            </p>
            <button
              type="button"
              className="action-primary"
              onClick={() => {
                if (!currentUser) {
                  setAuthModalOpen(true);
                  return;
                }
                setShowSubmit(true);
              }}
            >
              <Plus size={16} />
              <span>Submit Artwork</span>
            </button>
          </div>
        </div>
      </section>

      <section className="band-base">
        <div className="wrap">
          <div className="filter-strip">
            <div className="tab-row" role="tablist" aria-label="Galery categories">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  role="tab"
                  aria-selected={category === cat}
                  className={`tab-btn ${category === cat ? 'active' : ''}`}
                  onClick={() => setCategory(cat)}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '18px', flexWrap: 'wrap' }}>
              <div style={{ display: 'inline-flex', gap: '8px', alignItems: 'center' }}>
                <button
                  type="button"
                  className="icon-action"
                  style={{ color: viewMode === 'masonry' ? 'var(--accent-terracotta)' : undefined }}
                  onClick={() => setViewMode('masonry')}
                  title="Masonry View"
                >
                  <LayoutGrid size={16} />
                </button>
                <button
                  type="button"
                  className="icon-action"
                  style={{ color: viewMode === 'filmstrip' ? 'var(--accent-terracotta)' : undefined }}
                  onClick={() => setViewMode('filmstrip')}
                  title="Horizontal Filmstrip View"
                >
                  <Columns3 size={16} />
                </button>
              </div>

              <div className="search-line">
                <Search size={14} color="var(--ink-muted)" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter artworks or artist..."
                />
              </div>
            </div>
          </div>

          {filtered.length === 0 ? (
            <p style={{ color: 'var(--ink-muted)', padding: '48px 0' }}>No exhibition plates match this filter.</p>
          ) : viewMode === 'filmstrip' ? (
            <FilmstripTrack>
              {filtered.map((plate) => {
                const actor = currentUser?.username || 'guest-browser';
                const liked = (plate.likedBy || []).includes(actor);
                return (
                  <article key={plate.id} className="filmstrip-plate">
                    <div
                      className="plate-frame"
                      style={{ aspectRatio: '4 / 5' }}
                      onClick={() => setSelectedId(plate.id)}
                    >
                      <img src={plate.imageUrl} alt={plate.title} referrerPolicy="no-referrer" draggable={false} />
                    </div>
                    <div style={{ paddingTop: '14px', borderBottom: '1px solid var(--rule-hairline)', paddingBottom: '14px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                        <h3 style={{ fontSize: '1.5rem' }}>{plate.title}</h3>
                        <button
                          type="button"
                          onClick={() => toggleGalleryLike(plate.id)}
                          className="mono"
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '5px',
                            fontSize: '0.78rem',
                            color: liked ? 'var(--accent-terracotta)' : 'var(--ink-secondary)',
                          }}
                        >
                          <Heart size={14} fill={liked ? 'currentColor' : 'none'} />
                          {plate.likes || 0}
                        </button>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '8px', gap: '8px', flexWrap: 'wrap' }}>
                        <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>
                          {plate.category} by {plate.artistName}
                        </span>
                        <TierBadge tier={plate.artistTier} />
                      </div>
                      <div style={{ marginTop: '6px' }}>
                        <RetentionCountdown item={plate} compact />
                      </div>
                    </div>
                  </article>
                );
              })}
            </FilmstripTrack>
          ) : (
            <div className="gallery-masonry">
              {filtered.map((plate, idx) => {
                const actor = currentUser?.username || 'guest-browser';
                const liked = (plate.likedBy || []).includes(actor);
                return (
                  <Reveal key={plate.id} delay={idx * 45}>
                    <article className="gallery-plate">
                      <div
                        className="plate-frame"
                        onClick={() => setSelectedId(plate.id)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => e.key === 'Enter' && setSelectedId(plate.id)}
                        style={{ cursor: 'zoom-in' }}
                      >
                        <img src={plate.imageUrl} alt={plate.title} loading="lazy" referrerPolicy="no-referrer" />
                      </div>
                      <div style={{ paddingTop: '14px', borderBottom: '1px solid var(--rule-hairline)', paddingBottom: '16px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '12px' }}>
                          <h3 style={{ fontSize: '1.5rem' }}>{plate.title}</h3>
                          <button
                            type="button"
                            onClick={() => toggleGalleryLike(plate.id)}
                            aria-label={`Like ${plate.title}`}
                            className="mono"
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '5px',
                              fontSize: '0.78rem',
                              color: liked ? 'var(--accent-terracotta)' : 'var(--ink-secondary)',
                            }}
                          >
                            <Heart size={14} fill={liked ? 'currentColor' : 'none'} />
                            {plate.likes || 0}
                          </button>
                        </div>
                        {plate.caption && (
                          <p style={{ fontSize: '0.9rem', color: 'var(--ink-secondary)', marginTop: '6px' }}>
                            {plate.caption}
                          </p>
                        )}
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '10px', flexWrap: 'wrap', gap: '8px' }}>
                          <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>
                            {plate.category} by {plate.artistName}
                          </span>
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                            <RetentionCountdown item={plate} compact />
                            <TierBadge tier={plate.artistTier} />
                          </div>
                        </div>
                      </div>
                    </article>
                  </Reveal>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {selectedPlate && (
        <ModalPortal>
          <div className="scrim-center" role="dialog" aria-modal="true" onClick={() => setSelectedId(null)}>
            <div className="lightbox-frame" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', gap: '16px' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                  <span className="mono" style={{ fontSize: '0.74rem', color: '#deb162' }}>
                    {selectedPlate.category} by {selectedPlate.artistHandle}
                    {selectedPlate.updatedAt ? ' · Diedit' : ''}
                  </span>
                  <RetentionCountdown item={selectedPlate} />
                </div>
                <h2 style={{ fontSize: '2.1rem', color: 'var(--ink-on-dark)' }}>{selectedPlate.title}</h2>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <button type="button" onClick={() => stepLightbox(-1)} aria-label="Previous artwork" style={{ padding: '6px', color: 'var(--ink-on-dark)' }}>
                  <ChevronLeft size={20} />
                </button>
                <span className="mono" style={{ fontSize: '0.76rem', color: 'rgba(244,239,230,0.6)' }}>
                  {selectedIndex + 1} / {filtered.length}
                </span>
                <button type="button" onClick={() => stepLightbox(1)} aria-label="Next artwork" style={{ padding: '6px', color: 'var(--ink-on-dark)' }}>
                  <ChevronRight size={20} />
                </button>
                <button type="button" onClick={() => setZoomed((z) => !z)} aria-label="Toggle zoom" style={{ padding: '6px', color: 'var(--ink-on-dark)' }}>
                  {zoomed ? <ZoomOut size={19} /> : <ZoomIn size={19} />}
                </button>
                <button type="button" onClick={() => setSelectedId(null)} aria-label="Close lightbox" style={{ padding: '6px', color: 'var(--ink-on-dark)' }}>
                  <X size={21} />
                </button>
              </div>
            </div>

            <div style={{ overflow: 'auto', maxHeight: '68vh', textAlign: 'center', background: '#0e0c0a', borderRadius: '12px' }}>
              <img
                src={selectedPlate.imageUrl}
                alt={selectedPlate.title}
                referrerPolicy="no-referrer"
                style={{
                  width: zoomed ? '145%' : '100%',
                  maxHeight: zoomed ? 'none' : '68vh',
                  objectFit: 'contain',
                  marginInline: 'auto',
                  transition: 'width 0.35s ease',
                }}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '16px', flexWrap: 'wrap', gap: '12px' }}>
              <p style={{ color: 'rgba(244,239,230,0.78)', fontSize: '0.94rem' }}>{selectedPlate.caption}</p>
              <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                <button
                  type="button"
                  onClick={() => toggleGalleryLike(selectedPlate.id)}
                  className="mono"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', color: '#df7b5e', fontSize: '0.84rem' }}
                >
                  <Heart size={15} fill="currentColor" />
                  <span>{selectedPlate.likes || 0}</span>
                </button>
                <TierBadge tier={selectedPlate.artistTier} showRank />
              </div>
            </div>
            </div>
          </div>
        </ModalPortal>
      )}

      {showSubmit && (
        <ModalPortal>
          <div
            className="scrim-center"
            role="dialog"
            aria-modal="true"
            aria-label="Publish New Galery Plate"
            onClick={() => setShowSubmit(false)}
          >
            <div
              className="center-sheet"
              style={{ width: 'min(720px, 100%)' }}
              onClick={(e) => e.stopPropagation()}
            >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '16px' }}>
              <div>
                <span className="kicker">Exhibition Archive</span>
                <h2 style={{ fontSize: '2.1rem', lineHeight: 1.05, marginTop: '4px' }}>Publish New Galery Plate</h2>
              </div>
              <button
                type="button"
                className="icon-action"
                onClick={() => setShowSubmit(false)}
                aria-label="Close Publish New Galery Plate popup"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSubmit} style={{ marginTop: '22px' }}>
              <div className="inline-form-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
                <div className="field-stack">
                  <label className="field-label" htmlFor="gal-title">Title</label>
                  <input
                    id="gal-title"
                    required
                    className="field-line"
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                    placeholder="Artwork title"
                  />
                </div>
                <div className="field-stack">
                  <label className="field-label" htmlFor="gal-cat">Category</label>
                  <CustomSelect
                    id="gal-cat"
                    value={form.category}
                    onChange={(val) => setForm({ ...form, category: val })}
                    options={CATEGORIES.filter((c) => c !== 'All')}
                  />
                </div>
                <div className="field-stack" style={{ gridColumn: '1 / -1' }}>
                  <label className="field-label" htmlFor="gal-cap">Caption</label>
                  <input
                    id="gal-cap"
                    className="field-line"
                    value={form.caption}
                    onChange={(e) => setForm({ ...form, caption: e.target.value })}
                    placeholder="Short lore note"
                  />
                </div>
              </div>

              <ImageUploadField
                id="gal-url"
                required
                label="Gambar Karya"
                value={form.imageUrl}
                onChange={(val) => setForm({ ...form, imageUrl: val })}
              />

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', marginTop: '20px', flexWrap: 'wrap' }}>
                <span className="adm-retention-note mono">
                  Karya otomatis terhapus dalam 30 hari.
                </span>
                <div style={{ display: 'flex', gap: '12px' }}>
                  <button type="button" className="action-subtle" onClick={() => setShowSubmit(false)}>
                    Cancel
                  </button>
                  <button type="submit" className="action-primary">
                    Publish Plate
                  </button>
                </div>
              </div>
            </form>
            </div>
          </div>
        </ModalPortal>
      )}
    </div>
  );
}
