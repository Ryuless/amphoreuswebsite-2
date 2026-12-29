import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';

export default function CustomSelect({
  id,
  ariaLabel,
  value,
  onChange,
  options = [],
  placeholder = 'Select option',
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);

  const normalized = useMemo(
    () =>
      options.map((opt) =>
        typeof opt === 'object' && opt !== null
          ? opt
          : { value: opt, label: String(opt) }
      ),
    [options]
  );

  const selectedIndex = normalized.findIndex((o) => String(o.value) === String(value));
  const selected = selectedIndex >= 0 ? normalized[selectedIndex] : null;

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setOpen(false);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        const nextIdx = (Math.max(-1, selectedIndex) + 1) % normalized.length;
        if (normalized[nextIdx]) onChange(normalized[nextIdx].value);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        const prevIdx = (Math.max(0, selectedIndex) - 1 + normalized.length) % normalized.length;
        if (normalized[prevIdx]) onChange(normalized[prevIdx].value);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        setOpen(false);
      }
    };

    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, normalized, selectedIndex, onChange]);

  return (
    <div className="custom-select-wrap" ref={wrapRef}>
      <button
        id={id}
        type="button"
        role="combobox"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-haspopup="listbox"
        className={`custom-select-trigger ${open ? 'open' : ''}`}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="custom-select-value">
          {selected ? selected.label : placeholder}
        </span>
        <ChevronDown
          size={15}
          className="custom-select-chevron"
          style={{ transform: open ? 'rotate(180deg)' : 'rotate(0deg)' }}
        />
      </button>

      {open && (
        <div className="custom-select-menu" role="listbox">
          {normalized.length === 0 ? (
            <div style={{ padding: '10px 12px', fontSize: '0.82rem', color: 'var(--ink-muted)' }}>
              Belum ada opsi tersedia.
            </div>
          ) : (
            normalized.map((opt) => {
              const isSelected = String(opt.value) === String(value);
              return (
                <button
                  key={String(opt.value)}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  className={`custom-select-option ${isSelected ? 'selected' : ''}`}
                  onClick={() => {
                    onChange(opt.value);
                    setOpen(false);
                  }}
                >
                  <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', textAlign: 'left', gap: '2px' }}>
                    <span>{opt.label}</span>
                    {opt.hint && (
                      <span className="mono" style={{ fontSize: '0.68rem', color: 'var(--ink-muted)' }}>
                        {opt.hint}
                      </span>
                    )}
                  </span>
                  {isSelected && <Check size={14} className="custom-select-check" />}
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
