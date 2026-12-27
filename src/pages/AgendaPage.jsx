import { useMemo, useState } from 'react';
import { Bell, Check, ChevronDown } from 'lucide-react';
import { useAmphoreus } from '../context/AmphoreusContext';
import { Reveal } from '../components/MotionPrimitives';
import RetentionCountdown from '../components/RetentionCountdown';
import TierBadge from '../components/TierBadge';

const CATEGORIES = ['All', 'Voice & XP', 'Lore & Talk', 'Games Co-op', 'Council'];

export default function AgendaPage() {
  const { agenda, notify } = useAmphoreus();
  const [category, setCategory] = useState('All');
  const [dayFilter, setDayFilter] = useState('All');
  const [expandedId, setExpandedId] = useState(agenda[0]?.id || null);
  const [reminders, setReminders] = useState({});

  const days = useMemo(() => {
    const uniq = Array.from(new Set(agenda.map((a) => a.dayLabel)));
    return ['All', ...uniq];
  }, [agenda]);

  const filtered = useMemo(
    () =>
      [...agenda]
        .filter((item) => (category === 'All' || item.category === category) && (dayFilter === 'All' || item.dayLabel === dayFilter))
        .sort((a, b) => String(a.dateISO).localeCompare(String(b.dateISO))),
    [agenda, category, dayFilter]
  );

  const toggleReminder = (e, slot) => {
    e.stopPropagation();
    const nextState = !reminders[slot.id];
    setReminders((prev) => ({ ...prev, [slot.id]: nextState }));
    notify(nextState ? `Reminder set for ${slot.title}` : `Reminder cleared for ${slot.title}`, 'success');
  };

  return (
    <div className="page-transition">
      <section className="masthead-band">
        <div className="wrap masthead-split">
          <div>
            <span className="kicker">Community Timetable</span>
            <h1 className="page-title">Agenda</h1>
          </div>
          <p style={{ color: 'var(--ink-secondary)', lineHeight: 1.65 }}>
            Weekly Discord voice lounges, lore talks, and co-op sessions synchronized via <code>/agenda create</code>.
            Select any node to view host notes or set a session reminder.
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
                  {cat}
                </button>
              ))}
            </div>

            <div className="tab-row">
              {days.map((d) => (
                <button
                  key={d}
                  type="button"
                  className={`tab-btn ${dayFilter === d ? 'active' : ''}`}
                  onClick={() => setDayFilter(d)}
                >
                  {d}
                </button>
              ))}
            </div>
          </div>

          <div className="solid-timeline">
            {filtered.length === 0 ? (
              <p style={{ color: 'var(--ink-muted)', padding: '32px 0' }}>
                Belum ada jadwal agenda mingguan. GOD dapat menambahkan melalui <code>/agenda</code> atau Admin Dashboard.
              </p>
            ) : (
              filtered.map((slot, idx) => {
              const isLive = slot.status === 'live';
              const isOpen = expandedId === slot.id;
              const reminded = Boolean(reminders[slot.id]);

              return (
                <Reveal key={slot.id} delay={idx * 65}>
                  <article
                    className={`timeline-node ${isLive ? 'live' : ''}`}
                    style={{ cursor: 'pointer' }}
                    onClick={() => setExpandedId(isOpen ? null : slot.id)}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
                      <div className="mono" style={{ fontSize: '0.76rem', fontWeight: 600, color: isLive ? 'var(--accent-laurel)' : 'var(--accent-terracotta)' }}>
                        {isLive ? 'ACTIVE NOW | ' : ''}
                        {slot.dayLabel.toUpperCase()} | {slot.dateISO} | {slot.timeRange}
                        {slot.updatedAt ? ' · DIEDIT' : ''}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                        <RetentionCountdown item={slot} compact />
                        <TierBadge tier={slot.hostTier} />
                        <ChevronDown
                          size={16}
                          style={{
                            transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                            transition: 'transform 0.3s ease',
                            color: 'var(--ink-muted)',
                          }}
                        />
                      </div>
                    </div>

                    <h2 style={{ fontSize: '2.1rem', lineHeight: 1.06, marginTop: '8px' }}>{slot.title}</h2>
                    <div className="mono" style={{ display: 'flex', gap: '18px', flexWrap: 'wrap', marginTop: '8px', fontSize: '0.74rem', color: 'var(--ink-muted)' }}>
                      <span>{slot.channelName}</span>
                      <span>{slot.category}</span>
                      <span>Host: {slot.hostName}</span>
                    </div>

                    <div className={`accordion-body ${isOpen ? 'open' : ''}`}>
                      <div className="accordion-inner">
                        {slot.imageUrl && (
                          <div className="plate-frame media-article-frame">
                            <img src={slot.imageUrl} alt={slot.title} referrerPolicy="no-referrer" />
                          </div>
                        )}
                        <p style={{ color: 'var(--ink-secondary)', marginTop: '14px', maxWidth: '66ch', lineHeight: 1.68 }}>
                          {slot.description}
                        </p>
                        <button
                          type="button"
                          className={reminded ? 'action-outline' : 'action-primary'}
                          style={{ marginTop: '16px', padding: '9px 16px' }}
                          onClick={(e) => toggleReminder(e, slot)}
                        >
                          {reminded ? <Check size={14} /> : <Bell size={14} />}
                          <span>{reminded ? 'Reminder Saved' : 'Remind Me'}</span>
                        </button>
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
