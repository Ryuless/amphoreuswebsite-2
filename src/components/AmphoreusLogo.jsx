export default function AmphoreusLogo({
  size = 38,
  showText = true,
  onDark = false,
  className = '',
}) {
  return (
    <span className={`amphoreus-logo-lockup ${className}`.trim()}>
      <img
        src="/amphoreus-logo.png"
        alt="Amphoreus Universe Emblem"
        width={size}
        height={size}
        className={`amphoreus-logo-img ${onDark ? 'tone-on-dark' : ''}`.trim()}
      />
      {showText && (
        <span className="brand-wordmark">
          <span className="brand-title" style={onDark ? { color: 'var(--ink-on-dark)' } : undefined}>
            Amphoreus
          </span>
          <span className="brand-sub" style={onDark ? { color: 'rgba(244,239,230,0.62)' } : undefined}>
            Discord Universe
          </span>
        </span>
      )}
    </span>
  );
}
