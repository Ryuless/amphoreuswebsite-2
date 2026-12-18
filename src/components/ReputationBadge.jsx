import { EyeOff, Scale, ShieldCheck, Sparkles } from 'lucide-react';
import { getReputationMeta } from '../utils/reputationHelpers';

export default function ReputationBadge({ reputation = 0, showScore = true }) {
  const meta = getReputationMeta(reputation);
  const Icon = meta.isJudged ? EyeOff : meta.isDark ? Scale : meta.score >= 500 ? Sparkles : ShieldCheck;

  return (
    <span
      className={`rep-badge mono ${meta.isDark ? 'is-dark' : meta.isGood ? 'is-good' : 'is-neutral'}`}
      style={{ '--rep-color': meta.accent, '--rep-color-dark': meta.accentDark }}
      title={meta.summary}
    >
      <Icon size={11} />
      <span>{meta.isJudged ? 'JUDGED' : meta.label}</span>
      {showScore && (
        <span style={{ opacity: 0.86 }}>
          {meta.score >= 0 ? `+${meta.score}` : meta.score}
        </span>
      )}
    </span>
  );
}
