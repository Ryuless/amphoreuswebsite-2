import { USER_STATUS_META, normalizeUserPresenceStatus } from '../utils/friendHelpers';

export function UserStatusDot({ status = 'invisible', size = 'md', bordered = true, title }) {
  const safe = normalizeUserPresenceStatus(status, 'invisible');
  const meta = USER_STATUS_META[safe] || USER_STATUS_META.invisible;

  return (
    <span
      className={`user-status-dot is-${safe} size-${size} ${bordered ? 'has-ring' : ''}`}
      title={title || meta.label}
      aria-label={meta.label}
    >
      {safe === 'dnd' && <span className="user-status-dnd-bar" aria-hidden="true" />}
      {safe === 'idle' && <span className="user-status-idle-cut" aria-hidden="true" />}
    </span>
  );
}

export function UserStatusPill({
  status = 'invisible',
  mode = 'auto',
  activityText = '',
  showMode = false,
  compact = false,
}) {
  const safe = normalizeUserPresenceStatus(status, 'invisible');
  const meta = USER_STATUS_META[safe] || USER_STATUS_META.invisible;

  return (
    <span
      className={`user-status-pill is-${safe} ${compact ? 'is-compact' : ''} mono`}
      title={activityText ? `${meta.label} · ${activityText}` : meta.detail}
    >
      <UserStatusDot status={safe} size="sm" bordered={false} />
      <span>{compact ? meta.shortLabel : meta.label}</span>
      {showMode && (
        <span style={{ opacity: 0.68 }}>
          ({mode === 'manual' ? 'Manual' : 'Discord'})
        </span>
      )}
    </span>
  );
}
