import { useState } from 'react';
import { Check, ChevronDown, Copy, RefreshCw, User } from 'lucide-react';
import { useAmphoreus } from '../context/AmphoreusContext';
import { GOD_HIERARCHY } from '../data/seedData';
import AmphoreusLogo from '../components/AmphoreusLogo';
import { Reveal } from '../components/MotionPrimitives';
import TierBadge, { GodBadge } from '../components/TierBadge';
import { UserStatusDot, UserStatusPill } from '../components/UserStatusDot';
import { stripDiscordEmoji } from '../utils/discordAuth';

function formatDiscordJoinDate(raw) {
  if (!raw) return 'Discord Member';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return String(raw);
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(d);
}

export default function StaffPage() {
  const { staff, citizenDirectory, theme, botStatus, canAccessAdmin, triggerBotAction, openProfilePage, getMemberStatus, notify } = useAmphoreus();
  const [activeTierFilter, setActiveTierFilter] = useState('All');
  const [expandedId, setExpandedId] = useState(null);
  const [copiedHandle, setCopiedHandle] = useState(null);
  const [syncing, setSyncing] = useState(false);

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

  const handleManualSync = async () => {
    setSyncing(true);
    try {
      await triggerBotAction('SYNC_GUILD');
    } finally {
      setTimeout(() => setSyncing(false), 1500);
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
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap', marginTop: '12px' }}>
              <span className="mono" style={{ fontSize: '0.76rem', color: 'var(--accent-laurel)', fontWeight: 600 }}>
                LIVE DISCORD SYNC · {staff.length} GOD{staff.length === 1 ? '' : 'S'} ({botStatus.guildName || 'Amphoreus Universe'})
              </span>
              {canAccessAdmin && (
                <button
                  type="button"
                  className="action-subtle"
                  onClick={handleManualSync}
                  disabled={syncing}
                  style={{ fontSize: '0.74rem' }}
                >
                  <RefreshCw size={12} />
                  <span>{syncing ? 'Syncing Discord...' : 'Sync GODs Now'}</span>
                </button>
              )}
            </div>
          </div>
          <div>
            <p style={{ color: 'var(--ink-secondary)', lineHeight: 1.65 }}>
              In Amphoreus Universe, staff stewards hold the title of <strong>GOD</strong> across four
              hierarchical orders from apex to frontline: Primodial, Titan, Olimpus, and Demigod. Roster data
              streams live from Discord server roles via the Amphoreus Bot.
            </p>
            <div className="tab-row" style={{ marginTop: '18px' }}>
              <button
                type="button"
                className={`tab-btn ${activeTierFilter === 'All' ? 'active' : ''}`}
                onClick={() => setActiveTierFilter('All')}
              >
                All Orders ({staff.length})
              </button>
              {GOD_HIERARCHY.map((tier) => {
                const count = staff.filter((s) => s.tier === tier.name).length;
                return (
                  <button
                    key={tier.id}
                    type="button"
                    className={`tab-btn ${activeTierFilter === tier.id ? 'active' : ''}`}
                    onClick={() => setActiveTierFilter(tier.id)}
                  >
                    {tier.numeral} {tier.name} ({count})
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {visibleTiers.map((tier, tierIdx) => {
        const members = staff.filter((s) => s.tier === tier.name);
        const tierInk = theme === 'dark' ? tier.accentDark : tier.accent;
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
                    {members.length} Active Discord {members.length === 1 ? 'GOD' : 'GODs'}
                  </div>
                </Reveal>
              </div>

              <div className="stream-list">
                {members.length === 0 ? (
                  <p style={{ color: 'var(--ink-muted)', padding: '24px 0' }}>
                    Belum ada member Discord dengan role hirarki {tier.name}.
                  </p>
                ) : (
                  members.map((member, mIdx) => {
                    const isOpen = expandedId === member.id;
                    const roleList = Array.isArray(member.discordRoleNames) ? member.discordRoleNames : [];
                    const memberStatus = getMemberStatus(member.discordId || member.id);
                    return (
                      <Reveal key={member.id} delay={mIdx * 60}>
                        <article
                          className="stream-row interactive"
                          onClick={() => setExpandedId(isOpen ? null : member.id)}
                        >
                          <div className="staff-row-head">
                            <div className="staff-row-identity">
                              <span className="avatar-status-anchor" style={{ flexShrink: 0 }}>
                                <img
                                  src={member.avatar}
                                  alt={member.name}
                                  className="avatar-circle staff-row-avatar"
                                />
                                <span className="avatar-status-corner">
                                  <UserStatusDot status={memberStatus.status} size="md" />
                                </span>
                              </span>
                              <div style={{ minWidth: 0, flex: 1 }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                                  <h3 className="staff-member-name">{member.name}</h3>
                                  <GodBadge hasGodRole={member.hasGodRole} tier={member.tier} compact />
                                  <TierBadge tier={member.tier} showRank />
                                </div>
                                <div className="mono" style={{ fontSize: '0.76rem', color: 'var(--ink-secondary)', marginTop: '4px', wordBreak: 'break-word' }}>
                                  {member.handle} · {member.title || `${member.tier} · Discord GOD`}
                                </div>
                              </div>
                            </div>

                            <div className="staff-row-aside">
                              <UserStatusPill
                                status={memberStatus.status}
                                mode={memberStatus.mode}
                                activityText={memberStatus.activityText}
                                compact
                              />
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
                              <div className="staff-accordion-body">
                                {member.loreQuote && (
                                  <p style={{ fontFamily: 'var(--font-display)', fontStyle: 'italic', fontSize: '1.25rem', color: 'var(--ink-primary)' }}>
                                    "{member.loreQuote}"
                                  </p>
                                )}

                                <div style={{ display: 'flex', gap: '28px', flexWrap: 'wrap', marginTop: member.loreQuote ? '14px' : '4px' }}>
                                  <div>
                                    <span className="field-label">Server</span>
                                    <div style={{ fontSize: '0.92rem', fontWeight: 500 }}>{member.domain || 'Amphoreus Universe'}</div>
                                  </div>
                                  <div>
                                    <span className="field-label">Joined Discord Server</span>
                                    <div className="mono" style={{ fontSize: '0.84rem' }}>{formatDiscordJoinDate(member.joinedAt)}</div>
                                  </div>
                                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '4px' }}>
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
                                  </div>
                                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '4px' }}>
                                    <span className="field-label">Profile</span>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        const cleanHandle = String(member.handle || '').replace(/^@/, '').toLowerCase();
                                        const targetId =
                                          member.discordId ||
                                          (/^\d{15,22}$/.test(String(member.id || '')) ? String(member.id) : '') ||
                                          citizenDirectory.find((c) => c.username?.toLowerCase() === cleanHandle)?.discordId ||
                                          member.id;
                                        openProfilePage(targetId, 'overview');
                                      }}
                                      style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.84rem', color: 'var(--accent-terracotta)', fontWeight: 600 }}
                                    >
                                      <User size={13} />
                                      <span>Open Profile</span>
                                    </button>
                                  </div>
                                </div>

                                {roleList.length > 0 && (
                                  <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginTop: '14px' }}>
                                    {roleList
                                      .map((roleName) => stripDiscordEmoji(roleName))
                                      .filter(Boolean)
                                      .map((cleanRole, rIdx) => (
                                        <span
                                          key={`${cleanRole}-${rIdx}`}
                                          className="mono"
                                          style={{
                                            fontSize: '0.72rem',
                                            color: 'var(--ink-secondary)',
                                            border: '1px solid var(--rule-hairline)',
                                            borderRadius: '999px',
                                            padding: '3px 10px',
                                          }}
                                        >
                                          {cleanRole}
                                        </span>
                                      ))}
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
