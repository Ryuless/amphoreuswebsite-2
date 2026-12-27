import { useEffect, useState } from 'react';
import { Timer } from 'lucide-react';
import { formatRetentionCountdown, subscribeCountdownTick } from '../utils/mediaUploadHelpers';

export default function RetentionCountdown({ item, compact = false }) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => subscribeCountdownTick(setNowMs), []);

  if (!item) return null;
  const info = formatRetentionCountdown(item, nowMs);

  const tooltip = info.expiryDateLabel
    ? `Otomatis terhapus permanen pada ${info.expiryDateLabel} (Masa simpan 30 hari)`
    : 'Otomatis terhapus permanen dalam 30 hari';

  return (
    <span
      className={`retention-badge is-${info.tone} ${compact ? 'is-compact' : ''} mono`}
      title={tooltip}
    >
      <Timer size={compact ? 11 : 12} aria-hidden="true" />
      <span>{compact ? info.compactText : info.fullText}</span>
    </span>
  );
}
