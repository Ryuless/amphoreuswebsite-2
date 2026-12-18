import { Check } from 'lucide-react';

export default function ToggleSwitch({
  checked = false,
  onChange,
  label,
  hint,
  compact = false,
}) {
  const isOn = Boolean(checked);

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isOn}
      onClick={() => onChange(!isOn)}
      className={`toggle-control ${isOn ? 'is-on' : ''} ${compact ? 'is-compact' : ''}`.trim()}
    >
      <span className="toggle-track" aria-hidden="true">
        <span className="toggle-thumb">
          {isOn && <Check size={10} strokeWidth={3} />}
        </span>
      </span>
      <span className="toggle-copy">
        <span className="toggle-label">{label}</span>
        {hint && <span className="toggle-hint mono">{hint}</span>}
      </span>
      {!compact && (
        <span className="toggle-state mono">
          {isOn ? 'ON' : 'OFF'}
        </span>
      )}
    </button>
  );
}
