import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { GOD_HIERARCHY } from '../data/seedData';
import AmphoreusLogo from './AmphoreusLogo';

export function Reveal({ children, delay = 0, className = '' }) {
  const ref = useRef(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            setVisible(true);
            observer.disconnect();
          }
        });
      },
      { threshold: 0.12 }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      className={`reveal-block ${visible ? 'is-visible' : ''} ${className}`.trim()}
      style={{ '--reveal-delay': `${delay}ms` }}
    >
      {children}
    </div>
  );
}

export function AnimatedNumber({ value, duration = 700, suffix = '', formatter = null }) {
  const target = Number(value) || 0;
  const [display, setDisplay] = useState(target);
  const prevRef = useRef(target);

  useEffect(() => {
    const startVal = prevRef.current;
    if (startVal === target) return undefined;

    let frameId = null;
    const startTime = performance.now();

    const step = (now) => {
      const progress = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      const next = Math.round(startVal + (target - startVal) * eased);
      prevRef.current = next;
      setDisplay(next);

      if (progress < 1) {
        frameId = requestAnimationFrame(step);
      } else {
        prevRef.current = target;
      }
    };

    frameId = requestAnimationFrame(step);
    return () => {
      if (frameId) cancelAnimationFrame(frameId);
    };
  }, [target, duration]);

  return (
    <span>
      {formatter ? formatter(display) : `${display.toLocaleString()}${suffix}`}
    </span>
  );
}

export function RadialProgress({ progress = 0, size = 92, strokeWidth = 4, label = '' }) {
  const pct = Math.max(0, Math.min(1, progress));
  const r = (size - strokeWidth) / 2;
  const cx = size / 2;
  const cy = size / 2;

  // Draw a continuous solid SVG arc path (zero stroke-dasharray anywhere)
  const angle = pct * 359.9;
  const rad = ((angle - 90) * Math.PI) / 180;
  const endX = cx + r * Math.cos(rad);
  const endY = cy + r * Math.sin(rad);
  const largeArc = angle > 180 ? 1 : 0;
  const arcPath =
    pct <= 0.005
      ? ''
      : `M ${cx} ${cy - r} A ${r} ${r} 0 ${largeArc} 1 ${endX.toFixed(2)} ${endY.toFixed(2)}`;

  return (
    <div style={{ position: 'relative', width: size, height: size, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle
          cx={cx}
          cy={cy}
          r={r}
          fill="none"
          stroke="var(--rule-hairline)"
          strokeWidth={strokeWidth}
        />
        {arcPath && (
          <path
            d={arcPath}
            fill="none"
            stroke="var(--accent-terracotta)"
            strokeWidth={strokeWidth}
            strokeLinecap="round"
          />
        )}
      </svg>
      <span className="mono" style={{ position: 'absolute', fontSize: '0.82rem', fontWeight: 600 }}>
        {label}
      </span>
    </div>
  );
}

const NODE_POSITIONS = ['node-top', 'node-right', 'node-bottom', 'node-left'];

export function ChaliceAstrolabe({ activeTierId, onSelectTier, staffCounts }) {
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const activeTier = GOD_HIERARCHY.find((t) => t.id === activeTierId) || GOD_HIERARCHY[0];

  const handlePointerMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 14;
    const ny = ((e.clientY - rect.top) / rect.height - 0.5) * -14;
    setTilt({ x: nx, y: ny });
  };

  return (
    <div
      className="astrolabe-stage"
      onPointerMove={handlePointerMove}
      onPointerLeave={() => setTilt({ x: 0, y: 0 })}
    >
      <div
        className="astrolabe-orb"
        style={{
          transform: `perspective(900px) rotateY(${tilt.x}deg) rotateX(${tilt.y}deg)`,
        }}
      >
        <div className="orbit-ring outer" />
        <div className="orbit-ring inner" />

        {GOD_HIERARCHY.map((tier, idx) => {
          const posClass = NODE_POSITIONS[idx];
          const isActive = tier.id === activeTier.id;
          return (
            <button
              key={tier.id}
              type="button"
              className={`orbit-node ${posClass} ${isActive ? 'active' : ''}`}
              onClick={() => onSelectTier(tier.id)}
            >
              <span className="mono" style={{ fontSize: '0.68rem', color: 'var(--accent-terracotta)' }}>
                {tier.numeral}
              </span>
              <span>{tier.name}</span>
            </button>
          );
        })}

        <div className="astrolabe-core">
          <AmphoreusLogo size={146} showText={false} />
        </div>
      </div>

      <div key={activeTier.id} className="astrolabe-readout">
        <div className="section-sublabel" style={{ justifyContent: 'center', color: 'var(--ink-muted)' }}>
          <span>GOD Order {activeTier.numeral} · {staffCounts[activeTier.id] || 0} Active</span>
        </div>
        <h2 style={{ fontSize: '2.1rem', marginTop: '4px' }}>
          {activeTier.name} ({activeTier.designation})
        </h2>
        <p style={{ fontSize: '0.9rem', color: 'var(--ink-secondary)', marginTop: '6px' }}>
          {activeTier.summary}
        </p>
      </div>
    </div>
  );
}

export function FilmstripTrack({ children }) {
  const trackRef = useRef(null);
  const dragRef = useRef({ active: false, startX: 0, startScroll: 0, moved: false });
  const [dragging, setDragging] = useState(false);

  const scrollByStep = (dir) => {
    const el = trackRef.current;
    if (!el) return;
    const step = Math.max(280, Math.round(el.clientWidth * 0.68));
    el.scrollBy({ left: dir * step, behavior: 'smooth' });
  };

  const onPointerDown = (e) => {
    const el = trackRef.current;
    if (!el || e.button !== 0) return;
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startScroll: el.scrollLeft,
      moved: false,
    };
  };

  const onPointerMove = (e) => {
    const el = trackRef.current;
    if (!el || !dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    if (Math.abs(dx) > 5) {
      dragRef.current.moved = true;
      setDragging(true);
    }
    el.scrollLeft = dragRef.current.startScroll - dx;
  };

  const stopDrag = () => {
    dragRef.current.active = false;
    setTimeout(() => {
      dragRef.current.moved = false;
      setDragging(false);
    }, 40);
  };

  const onClickCapture = (e) => {
    if (dragRef.current.moved) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  return (
    <div style={{ position: 'relative' }}>
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginBottom: '12px' }}>
        <button
          type="button"
          className="icon-action"
          onClick={() => scrollByStep(-1)}
          aria-label="Scroll left"
          title="Scroll left"
        >
          <ChevronLeft size={16} />
        </button>
        <button
          type="button"
          className="icon-action"
          onClick={() => scrollByStep(1)}
          aria-label="Scroll right"
          title="Scroll right"
        >
          <ChevronRight size={16} />
        </button>
      </div>

      <div
        ref={trackRef}
        className="filmstrip-scroll"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={stopDrag}
        onPointerCancel={stopDrag}
        onPointerLeave={stopDrag}
        onClickCapture={onClickCapture}
        style={{
          cursor: dragging ? 'grabbing' : 'grab',
          userSelect: dragging ? 'none' : undefined,
        }}
      >
        {children}
      </div>
    </div>
  );
}
