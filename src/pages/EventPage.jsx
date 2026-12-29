import { useEffect, useMemo, useState } from 'react';
import { Calendar, Check, ChevronDown, MapPin, Users } from 'lucide-react';
import { useAmphoreus } from '../context/AmphoreusContext';
import { Reveal } from '../components/MotionPrimitives';
import RetentionCountdown from '../components/RetentionCountdown';
import TierBadge from '../components/TierBadge';

const CATEGORIES = ['All', 'Tournament', 'Symposium', 'Exhibition'];

function formatEventDate(iso) {
  try {
    return new Intl.DateTimeFormat('id-ID', {
      weekday: 'short',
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

function useLiveCountdown(targetIso) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  if (!targetIso) return 'LIVE';
  const diff = new Date(targetIso).getTime() - now;
  if (Number.isNaN(diff) || diff <= 0) return 'SEDANG BERLANGSUNG';

  const days = Math.floor(diff / 86400000);
  const hours = Math.floor((diff % 86400000) / 3600000);
  const mins = Math.floor((diff % 3600000) / 60000);
  const secs = Math.floor((diff % 60000) / 1000);
  return `${days}h ${String(hours).padStart(2, '0')}j ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}d`;
}

export default function EventPage() {
  const { events, toggleEventRsvp, currentUser } = useAmphoreus();
  const [filter, setFilter] = useState('All');
  const [showRosterId, setShowRosterId] = useState(null);

  const filtered = useMemo(
    () => events.filter((e) => filter === 'All' || e.category === filter),
    [events, filter]
  );

  const featured = filtered[0] || events[0];
  const rest = filtered.filter((e) => e.id !== featured?.id);
  const countdown = useLiveCountdown(featured?.startsAt);

  return (
    <div className="page-transition">
      <section className="masthead-band">
        <div className="wrap masthead-split">
          <div>
            <h1 className="page-title">Event</h1>
          </div>
          <p style={{ color: 'var(--ink-secondary)', lineHeight: 1.65 }}>
            Event dan turnamen komunitas dari <code>/event create</code> di Discord atau Admin Dashboard. Daftar ikut event dengan satu klik dan lihat daftar pesertanya secara langsung.
          </p>
        </div>
      </section>

      {featured && (
        <section className="band-base">
          <div className="wrap">
            <div className="sticky-split" style={{ alignItems: 'center' }}>
              <div className="plate-frame" style={{ aspectRatio: '16 / 10' }}>
                <img src={featured.imageUrl} alt={featured.title} referrerPolicy="no-referrer" />
              </div>

              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                  <span className="mono" style={{ fontSize: '0.74rem', fontWeight: 600, color: 'var(--accent-laurel)' }}>
                    {featured.status === 'live' ? 'SEDANG BERLANGSUNG' : countdown === 'SEDANG BERLANGSUNG' ? 'SEDANG BERLANGSUNG' : `MULAI DALAM ${countdown}`}
                  </span>
                  {featured.updatedAt && (
                    <span className="mono" style={{ fontSize: '0.68rem', color: 'var(--accent-laurel)' }}>
                      Diedit
                    </span>
                  )}
                  <TierBadge tier={featured.hostTier} />
                  <RetentionCountdown item={featured} />
                </div>

                <h2 style={{ fontSize: '2.8rem', lineHeight: 1.02, marginTop: '12px' }}>{featured.title}</h2>
                <p style={{ color: 'var(--ink-secondary)', marginTop: '14px', lineHeight: 1.7 }}>
                  {featured.description}
                </p>

                <div style={{ display: 'flex', gap: '24px', flexWrap: 'wrap', marginTop: '20px', padding: '16px 0', borderTop: '1px solid var(--rule-hairline)', borderBottom: '1px solid var(--rule-hairline)', fontSize: '0.84rem' }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '7px' }}>
                    <Calendar size={14} color="var(--accent-terracotta)" />
                    <span className="mono">{formatEventDate(featured.startsAt)}</span>
                  </span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '7px' }}>
                    <MapPin size={14} color="var(--accent-terracotta)" />
                    <span>{featured.location}</span>
                  </span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '7px' }}>
                    <Users size={14} color="var(--accent-terracotta)" />
                    <span className="mono">{(featured.attendees || []).length} / {featured.maxParticipants}</span>
                  </span>
                </div>

                {featured.reward && (
                  <div className="mono" style={{ fontSize: '0.78rem', color: 'var(--accent-bronze)', fontWeight: 600, marginTop: '12px' }}>
                    Hadiah: {featured.reward}
                  </div>
                )}

                <div style={{ display: 'flex', alignItems: 'center', gap: '18px', flexWrap: 'wrap', marginTop: '22px' }}>
                  {(() => {
                    const joined = currentUser && (featured.attendees || []).includes(currentUser.username);
                    return (
                      <button
                        type="button"
                        className="action-primary"
                        onClick={() => toggleEventRsvp(featured.id)}
                      >
                        {joined ? (
                          <>
                            <Check size={15} />
                            <span>Terdaftar (Batal Ikut)</span>
                          </>
                        ) : (
                          <span>Daftar Ikut Event</span>
                        )}
                      </button>
                    );
                  })()}

                  <button
                    type="button"
                    className="action-outline"
                    onClick={() => setShowRosterId(showRosterId === featured.id ? null : featured.id)}
                  >
                    <span>Lihat Peserta ({(featured.attendees || []).length})</span>
                    <ChevronDown
                      size={15}
                      style={{
                        transform: showRosterId === featured.id ? 'rotate(180deg)' : 'rotate(0deg)',
                        transition: 'transform 0.25s ease',
                      }}
                    />
                  </button>
                </div>

                <div className={`accordion-body ${showRosterId === featured.id ? 'open' : ''}`}>
                  <div className="accordion-inner">
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', marginTop: '16px' }} className="mono">
                      {(featured.attendees || []).length === 0 ? (
                        <span style={{ fontSize: '0.8rem', color: 'var(--ink-muted)' }}>Belum ada peserta yang mendaftar.</span>
                      ) : (
                        featured.attendees.map((u) => (
                          <span key={u} style={{ fontSize: '0.78rem', borderBottom: '1px solid var(--rule-strong)', paddingBottom: '2px' }}>
                            @{u}
                          </span>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      <section className="band-warm">
        <div className="wrap">
          <div className="filter-strip">
            <div className="tab-row">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  className={`tab-btn ${filter === cat ? 'active' : ''}`}
                  onClick={() => setFilter(cat)}
                >
                  {cat === 'All' ? 'Semua' : cat}
                </button>
              ))}
            </div>
            <span className="mono" style={{ fontSize: '0.74rem', color: 'var(--ink-muted)' }}>
              {filtered.length} Event Terjadwal
            </span>
          </div>

          <div className="stream-list">
            {filtered.length === 0 ? (
              <p style={{ color: 'var(--ink-muted)', padding: '32px 0' }}>
                Belum ada event terjadwal. GOD dapat membuat event melalui <code>/event</code> di Discord atau Admin Dashboard.
              </p>
            ) : (
              (rest.length > 0 ? rest : filtered).map((evt, idx) => {
              const joined = currentUser && (evt.attendees || []).includes(currentUser.username);
              const rosterOpen = showRosterId === evt.id;
              return (
                <Reveal key={evt.id} delay={idx * 60}>
                  <article className="stream-row">
                    <div className="event-stream-grid">
                      <div>
                        <span className="mono" style={{ fontSize: '0.74rem', fontWeight: 600, color: evt.status === 'live' ? 'var(--accent-laurel)' : 'var(--accent-terracotta)' }}>
                          {evt.status === 'live' ? 'LIVE NOW' : evt.category.toUpperCase()}
                          {evt.updatedAt ? ' · DIEDIT' : ''}
                        </span>
                        <div className="mono" style={{ fontSize: '0.78rem', color: 'var(--ink-secondary)', marginTop: '4px' }}>
                          {formatEventDate(evt.startsAt)}
                        </div>
                        <div style={{ marginTop: '6px' }}>
                          <RetentionCountdown item={evt} compact />
                        </div>
                      </div>

                      <div>
                        {evt.imageUrl && (
                          <div className="plate-frame media-inline-banner">
                            <img src={evt.imageUrl} alt={evt.title} referrerPolicy="no-referrer" />
                          </div>
                        )}
                        <h3 style={{ fontSize: '1.75rem', lineHeight: 1.08 }}>{evt.title}</h3>
                        <p style={{ color: 'var(--ink-secondary)', fontSize: '0.92rem', marginTop: '6px' }}>
                          {evt.description}
                        </p>
                        <div className="mono" style={{ fontSize: '0.72rem', color: 'var(--ink-muted)', marginTop: '8px' }}>
                          {evt.game} | {evt.location}
                        </div>
                      </div>

                      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                        <TierBadge tier={evt.hostTier} />
                        <span className="mono" style={{ fontSize: '0.74rem', color: 'var(--ink-muted)' }}>
                          Host: {evt.hostName}
                        </span>
                        <button
                          type="button"
                          onClick={() => setShowRosterId(rosterOpen ? null : evt.id)}
                          className="mono"
                          style={{ textAlign: 'left', fontSize: '0.74rem', color: 'var(--accent-cobalt)', fontWeight: 600 }}
                        >
                          {(evt.attendees || []).length} / {evt.maxParticipants} Peserta
                        </button>
                      </div>

                      <button
                        type="button"
                        className={joined ? 'action-outline' : 'action-primary'}
                        onClick={() => toggleEventRsvp(evt.id)}
                      >
                        {joined ? 'Terdaftar' : 'Ikut Event'}
                      </button>
                    </div>

                    <div className={`accordion-body ${rosterOpen ? 'open' : ''}`}>
                      <div className="accordion-inner">
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', paddingTop: '14px' }} className="mono">
                          {(evt.attendees || []).map((u) => (
                            <span key={u} style={{ fontSize: '0.76rem', borderBottom: '1px solid var(--rule-strong)' }}>
                              @{u}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>
                  </article>
                </Reveal>
              );
            })
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
