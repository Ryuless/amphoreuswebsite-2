import { useState } from 'react';
import { Check, ChevronDown, Copy, User } from 'lucide-react';
import { useAmphoreus } from '../context/AmphoreusContext';
import { GOD_HIERARCHY } from '../data/seedData';
import AmphoreusLogo from '../components/AmphoreusLogo';
import { Reveal } from '../components/MotionPrimitives';
import TierBadge from '../components/TierBadge';

export default function StaffPage() {
  const { staff, theme, openProfilePage, notify } = useAmphoreus();
  const [activeTierFilter, setActiveTierFilter] = useState('All');
  const [expandedId, setExpandedId] = useState(staff[0]?.id || null);
  const [copiedHandle, setCopiedHandle] = useState(null);

  const visibleTiers =
    activeTierFilter === 'All'
      ? GOD_HIERARCHY
      : GOD_HIERARCHY.filter((t) => t.id === activeTierFilter);

  const copyHandle = async (e, handle) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(handle);
      setCopiedHandle(handle);
      notify(`Copied Discord handle ${handle}`, 'success');
      setTimeout(() => setCopiedHandle(null), 1800);
    } catch {
      notify('Could not copy handle.', 'error');
    }
  };

  return (
    <div className="page-transition">
      <section className="masthead-band">
        <div className="wrap masthead-split">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <AmphoreusLogo size={38} showText={false} />
              <span className="kicker">Staff Pantheon Designated as GOD</span>
            </div>
            <h1 className="page-title">The Orders of GOD</h1>
          </div>
          <div>
            <p style={{ color: 'var(--ink-secondary)', lineHeight: 1.65 }}>
              In Amphoreus Universe, staff stewards hold the title of <strong>GOD</strong> across four
              hierarchical orders from apex to frontline: Primodial, Titan, Olimpus, and Demigod. Click any
              member row to inspect their full dossier.
            </p>
            <div className="tab-row" style={{ marginTop: '18px' }}>
              <button
                type="button"
                className={`tab-btn ${activeTierFilter === 'All' ? 'active' : ''}`}
                onClick={() => setActiveTierFilter('All')}
              >
                All Orders
              </button>
              {GOD_HIERARCHY.map((tier) => (
                <button
                  key={tier.id}
                  type="button"
                  className={`tab-btn ${activeTierFilter === tier.id ? 'active' : ''}`}
                  onClick={() => setActiveTierFilter(tier.id)}
                >
                  {tier.numeral} {tier.name}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {visibleTiers.map((tier, tierIdx) => {
        const members = staff.filter((s) => s.tier === tier.name);
        const tierInk = theme === 'eclipse' ? tier.accentDark : tier.accent;
        const bandClass = tierIdx % 2 === 0 ? 'band-base' : 'band-warm';

        return (
          <section key={tier.id} className={bandClass}>
            <div className="wrap sticky-split">
              <div className="sticky-col">
                <Reveal>
                  <span className="mono" style={{ fontSize: '0.76rem', fontWeight: 600, letterSpacing: '0.14em', color: tierInk }}>
                    ORDER {tier.numeral} ({tier.designation.toUpperCase()})
                  </span>
                  <h2 style={{ fontSize: '3.2rem', lineHeight: 0.95, marginTop: '8px', color: tierInk }}>
                    {tier.name}
                  </h2>
                  <p style={{ color: 'var(--ink-secondary)', marginTop: '14px', maxWidth: '38ch', lineHeight: 1.65 }}>
                    {tier.summary}
                  </p>
                  <div className="mono" style={{ fontSize: '0.74rem', color: 'var(--ink-muted)', marginTop: '16px' }}>
                    {members.length} Active {members.length === 1 ? 'Steward' : 'Stewards'}
                  </div>
                </Reveal>
              </div>

              <div className="stream-list">
                {members.length === 0 ? (
                  <p style={{ color: 'var(--ink-muted)', padding: '24px 0' }}>
                    No stewards currently assigned to {tier.name}.
                  </p>
                ) : (
                  members.map((member, mIdx) => {
                    const isOpen = expandedId === member.id;
                    return (
                      <Reveal key={member.id} delay={mIdx * 60}>
                        <article
                          className="stream-row interactive"
                          onClick={() => setExpandedId(isOpen ? null : member.id)}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '16px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                              <img
                                src={member.avatar}
                                alt={member.name}
                                className="avatar-circle"
                                style={{ width: '54px', height: '54px' }}
                              />
                              <div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                                  <h3 style={{ fontSize: '1.85rem', lineHeight: 1.05 }}>{member.name}</h3>
                                  <TierBadge tier={member.tier} />
                                  <div>
                                    <span className="field-label">Profile</span>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        openProfilePage(member.discordId);
                                      }}
                                      style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.84rem', color: 'var(--accent-terracotta)', fontWeight: 600 }}
                                    >
                                      <User size={13} />
                                      <span>Open Profile</span>
                                    </button>
                                  </div>
                                </div>
                                <div style={{ fontSize: '0.88rem', color: 'var(--ink-secondary)', marginTop: '3px' }}>
                                  {member.title}
                                  <div>
                                    <span className="field-label">Profile</span>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        openProfilePage(member.discordId);
                                      }}
                                      style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.84rem', color: 'var(--accent-terracotta)', fontWeight: 600 }}
                                    >
                                      <User size={13} />
                                      <span>Open Profile</span>
                                    </button>
                                  </div>
                                </div>
                              </div>
                            </div>

                            <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                              <span
                                className="mono"
                                style={{
                                  fontSize: '0.72rem',
                                  fontWeight: 600,
                                  color:
                                    member.status === 'online'
                                      ? 'var(--accent-laurel)'
                                      : member.status === 'dnd'
                                        ? 'var(--accent-terracotta)'
                                        : 'var(--accent-bronze)',
                                }}
                              >
                                {(member.status || 'online').toUpperCase()}
                              </span>
                              <ChevronDown
                                size={17}
                                style={{
                                  transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                                  transition: 'transform 0.3s ease',
                                  color: 'var(--ink-muted)',
                                }}
                              />
                            </div>
                          </div>

                          <div className={`accordion-body ${isOpen ? 'open' : ''}`}>
                            <div className="accordion-inner">
                              <div style={{ paddingTop: '18px', paddingLeft: '70px' }}>
                                <p style={{ fontFamily: 'var(--font-display)', fontStyle: 'italic', fontSize: '1.3rem', color: 'var(--ink-primary)' }}>
                                  "{member.loreQuote}"
                                </p>

                                <div style={{ display: 'flex', gap: '28px', flexWrap: 'wrap', marginTop: '14px' }}>
                                  <div>
                                    <span className="field-label">Domain</span>
                                    <div style={{ fontSize: '0.92rem', fontWeight: 500 }}>{member.domain}</div>
                                    <div>
                                    <span className="field-label">Profile</span>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        openProfilePage(member.discordId);
                                      }}
                                      style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.84rem', color: 'var(--accent-terracotta)', fontWeight: 600 }}
                                    >
                                      <User size={13} />
                                      <span>Open Profile</span>
                                    </button>
                                  </div>
                                </div>
                                  <div>
                                    <span className="field-label">Joined</span>
                                    <div className="mono" style={{ fontSize: '0.84rem' }}>{member.joinedAt}</div>
                                    <div>
                                    <span className="field-label">Profile</span>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        openProfilePage(member.discordId);
                                      }}
                                      style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.84rem', color: 'var(--accent-terracotta)', fontWeight: 600 }}
                                    >
                                      <User size={13} />
                                      <span>Open Profile</span>
                                    </button>
                                  </div>
                                </div>
                                  <div>
                                    <span className="field-label">Discord</span>
                                    <button
                                      type="button"
                                      onClick={(e) => copyHandle(e, member.handle)}
                                      className="mono"
                                      style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.84rem', color: 'var(--accent-cobalt)', fontWeight: 600 }}
                                    >
                                      <span>{member.handle}</span>
                                      {copiedHandle === member.handle ? <Check size={13} /> : <Copy size={13} />}
                                    </button>
                                    <div>
                                    <span className="field-label">Profile</span>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        openProfilePage(member.discordId);
                                      }}
                                      style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.84rem', color: 'var(--accent-terracotta)', fontWeight: 600 }}
                                    >
                                      <User size={13} />
                                      <span>Open Profile</span>
                                    </button>
                                  </div>
                                </div>
                                  <div>
                                    <span className="field-label">Profile</span>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        openProfilePage(member.discordId);
                                      }}
                                      style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.84rem', color: 'var(--accent-terracotta)', fontWeight: 600 }}
                                    >
                                      <User size={13} />
                                      <span>Open Profile</span>
                                    </button>
                                  </div>
                                </div>

                                {member.responsibilities && member.responsibilities.length > 0 && (
                                  <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap', marginTop: '14px' }}>
                                    {member.responsibilities.map((r) => (
                                      <span
                                        key={r}
                                        className="mono"
                                        style={{ fontSize: '0.72rem', color: 'var(--ink-muted)', borderBottom: '1px solid var(--rule-hairline)', paddingBottom: '2px' }}
                                      >
                                        {r}
                                      </span>
                                    ))}
                                    <div>
                                    <span className="field-label">Profile</span>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        openProfilePage(member.discordId);
                                      }}
                                      style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.84rem', color: 'var(--accent-terracotta)', fontWeight: 600 }}
                                    >
                                      <User size={13} />
                                      <span>Open Profile</span>
                                    </button>
                                  </div>
                                </div>
                                )}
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
        );
      })}
    </div>
  );
}
