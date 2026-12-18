import { getTierMeta } from '../data/seedData';
import { useAmphoreus } from '../context/AmphoreusContext';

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
