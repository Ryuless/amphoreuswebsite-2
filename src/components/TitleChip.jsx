import { Award, Compass, EyeOff, Flame, Shield, Sparkles, Sun, Swords } from 'lucide-react';
import { TITLE_RARITIES } from '../utils/reputationHelpers';

const TITLE_ICONS = {
  Award,
  Compass,
  EyeOff,
  Flame,
  Shield,
  Sparkles,
  Sun,
  Swords,
};

export default function TitleChip({ title, compact = false }) {
  if (!title) return null;
  const rarity = TITLE_RARITIES[title.rarity] || TITLE_RARITIES.Chronicle;
  const Icon = TITLE_ICONS[title.iconKey] || Award;

  return (
    <span
      className={`title-chip mono ${compact ? 'is-compact' : ''}`}
      style={{ '--title-color': rarity.color, '--title-color-dark': rarity.colorDark }}
      title={`${title.name} (${title.rarity}) — ${title.description}`}
    >
      <Icon size={compact ? 10 : 12} />
      <span>{title.name}</span>
    </span>
  );
}
