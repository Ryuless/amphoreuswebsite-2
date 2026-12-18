import { Crown } from 'lucide-react';
import { getTierMeta, isGodTier } from '../data/seedData';
import { useAmphoreus } from '../context/AmphoreusContext';

export function GodBadge({ hasGodRole = false, tier = 'Mortal', compact = false }) {
  const { theme } = useAmphoreus();
  if (!hasGodRole && !isGodTier(tier)) return null;
  const ink = theme === 'dark' ? '#e2ac57' : '#a46e26';

  return (
    <span
      className="tier-seal"
      style={{
        '--tier-ink': ink,
        padding: compact ? '2px 7px' : '3px 10px',
        borderRadius: '999px',
        border: `1px solid ${ink}`,
        fontSize: compact ? '0.62rem' : '0.68rem',
      }}
      title="Amphoreus GOD Role"
    >
      <Crown size={compact ? 10 : 12} strokeWidth={2.2} />
      <span>GOD</span>
    </span>
  );
}

export default function TierBadge({ tier, showRank = false }) {
  const { theme } = useAmphoreus();
  const meta = getTierMeta(tier);
  const ink = theme === 'dark' ? meta.accentDark : meta.accent;

  return (
    <span
      className="tier-seal"
      style={{ '--tier-ink': ink }}
      title={`${meta.name} (${meta.designation})`}
    >
      <span className="tier-seal-gem" aria-hidden="true" />
      <span>{meta.name}</span>
      {showRank && meta.rank <= 4 && <span className="mono">{meta.numeral}</span>}
    </span>
  );
}
