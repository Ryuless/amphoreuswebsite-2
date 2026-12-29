const LOCAL_ERR_KEY = 'amphoreus_local_errors_v1';
const DB_API_ENDPOINT = '/api/db';
const MAX_LOCAL_ERRORS = 40;
const REPORT_COOLDOWN_MS = 8000;
const RESOLVE_DEBOUNCE_MS = 350;
const SESSION_TOKEN = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

let localErrorCache = loadInitialLocalErrors();
let knownRemoteErrors = [];
const listeners = new Set();
const lastReportedAt = new Map();
const reportedRemoteEntries = new Map();
const pendingServerResolutions = [];
let resolveFlushTimer = null;
let onRemoteResolvedHook = null;
let globalHooksInstalled = false;

function sanitizeErrorText(raw, maxLen = 600) {
  const cleaned = String(raw || '')
    .replace(/mongodb(\+srv)?:\/\/[^\s"'`]+@/gi, 'mongodb$1://***@')
    .replace(/\b(Bearer|Bot)\s+[A-Za-z0-9\-_.]{8,}/gi, '$1 ***')
    .trim();
  return cleaned.length > maxLen ? `${cleaned.slice(0, maxLen)}…` : cleaned;
}

function loadInitialLocalErrors() {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_ERR_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.slice(0, MAX_LOCAL_ERRORS) : [];
  } catch {
    return [];
  }
}

function persistLocalErrors(nextList) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOCAL_ERR_KEY, JSON.stringify(nextList.slice(0, MAX_LOCAL_ERRORS)));
  } catch {
    // Ignore storage quota / private mode failures
  }
}

function notifyListeners() {
  for (const cb of listeners) {
    try {
      cb(localErrorCache);
    } catch {
      // Never break telemetry listeners
    }
  }
}

export function getLocalErrorsSnapshot() {
  return localErrorCache;
}

export function subscribeLocalErrors(callback) {
  if (typeof callback !== 'function') return () => {};
  listeners.add(callback);
  return () => {
    listeners.delete(callback);
  };
}

export function clearLocalErrors() {
  localErrorCache = [];
  knownRemoteErrors = [];
  lastReportedAt.clear();
  reportedRemoteEntries.clear();
  pendingServerResolutions.length = 0;
  if (resolveFlushTimer) {
    clearTimeout(resolveFlushTimer);
    resolveFlushTimer = null;
  }
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(LOCAL_ERR_KEY);
    } catch {
      // Ignore
    }
  }
  notifyListeners();
}

export function setKnownRemoteErrors(entries = []) {
  knownRemoteErrors = Array.isArray(entries) ? entries.filter(Boolean) : [];
}

export function registerRemoteResolvedHook(cb) {
  onRemoteResolvedHook = typeof cb === 'function' ? cb : null;
}

export function matchesErrorCriteria(entry, matcher) {
  if (!entry || !matcher || typeof matcher !== 'object') return false;
  if (matcher.fingerprint && entry.fingerprint !== matcher.fingerprint) return false;
  if (matcher.source && entry.source !== matcher.source) return false;
  if (matcher.module && entry.module !== matcher.module) return false;
  if (Array.isArray(matcher.modules) && matcher.modules.length > 0 && !matcher.modules.includes(entry.module)) {
    return false;
  }
  if (matcher.code && entry.code !== matcher.code) return false;
  if (Array.isArray(matcher.codes) && matcher.codes.length > 0 && !matcher.codes.includes(entry.code)) return false;
  if (matcher.route && entry.route !== matcher.route) return false;
  if (matcher.routePrefix && !String(entry.route || '').startsWith(matcher.routePrefix)) return false;
  if (matcher.messageIncludes && !String(entry.message || '').includes(matcher.messageIncludes)) return false;
  if (matcher.excludeSessionToken && entry.sessionToken && entry.sessionToken === matcher.excludeSessionToken) {
    return false;
  }
  return Boolean(
    matcher.fingerprint ||
      matcher.source ||
      matcher.module ||
      (Array.isArray(matcher.modules) && matcher.modules.length > 0) ||
      matcher.code ||
      (Array.isArray(matcher.codes) && matcher.codes.length > 0) ||
      matcher.route ||
      matcher.routePrefix ||
      matcher.messageIncludes
  );
}

function flushServerResolutions() {
  if (resolveFlushTimer) {
    clearTimeout(resolveFlushTimer);
    resolveFlushTimer = null;
  }
  if (
    pendingServerResolutions.length === 0 ||
    typeof window === 'undefined' ||
    import.meta.env.VITE_DB_MODE === 'preview'
  ) {
    pendingServerResolutions.length = 0;
    return;
  }
  const batch = pendingServerResolutions.splice(0, pendingServerResolutions.length);
  fetch(DB_API_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'resolveSystemErrors',
      matchers: batch,
    }),
    keepalive: true,
  })
    .then((res) => {
      if (res.ok && onRemoteResolvedHook) {
        onRemoteResolvedHook();
      }
    })
    .catch(() => {
      // Non-blocking error resolution telemetry
    });
}

export function resolveFrontendErrors(matcherOrList, { syncToServer = true } = {}) {
  const matchers = (Array.isArray(matcherOrList) ? matcherOrList : [matcherOrList]).filter(
    (m) => m && typeof m === 'object'
  );
  if (matchers.length === 0) return 0;

  let removedLocal = 0;
  if (localErrorCache.length > 0) {
    const nextLocal = localErrorCache.filter((entry) => {
      const matched = matchers.some((m) => matchesErrorCriteria(entry, m));
      if (matched) {
        removedLocal += 1;
        lastReportedAt.delete(entry.fingerprint);
        reportedRemoteEntries.delete(entry.fingerprint);
        return false;
      }
      return true;
    });
    if (removedLocal > 0) {
      localErrorCache = nextLocal;
      persistLocalErrors(localErrorCache);
      notifyListeners();
    }
  }

  let matchedRemote = false;
  if (knownRemoteErrors.length > 0) {
    knownRemoteErrors = knownRemoteErrors.filter((entry) => {
      const matched = matchers.some((m) => matchesErrorCriteria(entry, m));
      if (matched) matchedRemote = true;
      return !matched;
    });
  }
  if (!matchedRemote && reportedRemoteEntries.size > 0) {
    for (const [fp, entry] of reportedRemoteEntries.entries()) {
      if (matchers.some((m) => matchesErrorCriteria(entry, m))) {
        matchedRemote = true;
        reportedRemoteEntries.delete(fp);
      }
    }
  }

  if (syncToServer && matchedRemote && typeof window !== 'undefined' && import.meta.env.VITE_DB_MODE !== 'preview') {
    for (const m of matchers) {
      const sig = JSON.stringify(m);
      if (!pendingServerResolutions.some((p) => JSON.stringify(p) === sig)) {
        pendingServerResolutions.push(m);
      }
    }
    if (!resolveFlushTimer) {
      resolveFlushTimer = setTimeout(flushServerResolutions, RESOLVE_DEBOUNCE_MS);
    }
  }

  return removedLocal + (matchedRemote ? 1 : 0);
}

export function markRouteHealthy(routePath) {
  const cleanRoute = sanitizeErrorText(routePath || '/', 120) || '/';
  const routeMatcherBase = {
    source: 'frontend',
    modules: ['WindowRuntime', 'AsyncPromise', 'ReactBoundary', 'AssetLoader'],
    excludeSessionToken: SESSION_TOKEN,
  };
  const matchers = [
    { ...routeMatcherBase, route: cleanRoute },
    ...(cleanRoute === '/' ? [{ ...routeMatcherBase, route: '/home' }] : []),
    { source: 'frontend', module: 'ReactBoundary', excludeSessionToken: SESSION_TOKEN },
  ];
  return resolveFrontendErrors(matchers, { syncToServer: true });
}

export function mergeSystemErrorLists(remoteEntries = [], localEntries = []) {
  const byFingerprint = new Map();
  const pushItem = (raw) => {
    if (!raw || !raw.message) return;
    const fp =
      raw.fingerprint ||
      `${raw.source || 'frontend'}|${raw.module || 'System'}|${raw.code || ''}|${String(raw.message).slice(0, 140)}|${raw.route || ''}`;
    const existing = byFingerprint.get(fp);
    if (!existing) {
      byFingerprint.set(fp, { ...raw, fingerprint: fp });
      return;
    }
    const existingLast = String(existing.lastSeenAt || '');
    const nextLast = String(raw.lastSeenAt || '');
    const keepNewer = nextLast > existingLast;
    byFingerprint.set(fp, {
      ...existing,
      ...(keepNewer ? raw : {}),
      fingerprint: fp,
      count: Math.max(Number(existing.count) || 1, Number(raw.count) || 1),
      firstSeenAt:
        existing.firstSeenAt && raw.firstSeenAt
          ? existing.firstSeenAt < raw.firstSeenAt
            ? existing.firstSeenAt
            : raw.firstSeenAt
          : existing.firstSeenAt || raw.firstSeenAt,
      lastSeenAt: keepNewer ? nextLast : existingLast,
      detail: (keepNewer ? raw.detail : existing.detail) || existing.detail || raw.detail || '',
    });
  };

  for (const item of remoteEntries) pushItem(item);
  for (const item of localEntries) pushItem(item);

  return Array.from(byFingerprint.values()).sort((a, b) =>
    String(b.lastSeenAt || '').localeCompare(String(a.lastSeenAt || ''))
  );
}

export function recordFrontendError({
  source = 'frontend',
  severity = 'error',
  module = 'Runtime',
  code = '',
  message = '',
  detail = '',
  route = '',
  actor = '',
  syncToServer = true,
} = {}) {
  const cleanMessage = sanitizeErrorText(message, 400);
  if (!cleanMessage) return null;

  const cleanSource = ['frontend', 'api', 'bot'].includes(source) ? source : 'frontend';
  const cleanSeverity = severity === 'warn' ? 'warn' : 'error';
  const cleanModule = sanitizeErrorText(module, 60) || 'Runtime';
  const cleanCode = sanitizeErrorText(code, 60);
  const cleanDetail = sanitizeErrorText(detail, 900);
  const currentPath =
    route ||
    (typeof window !== 'undefined' ? `${window.location.pathname}${window.location.search}` : '');
  const cleanRoute = sanitizeErrorText(currentPath, 120);
  const cleanActor = sanitizeErrorText(actor, 80);
  const fingerprint = `${cleanSource}|${cleanModule}|${cleanCode}|${cleanMessage.slice(0, 140)}|${cleanRoute}`;
  const nowIso = new Date().toISOString();

  const prevIdx = localErrorCache.findIndex((item) => item.fingerprint === fingerprint);
  let storedEntry;
  if (prevIdx >= 0) {
    const prev = localErrorCache[prevIdx];
    storedEntry = {
      ...prev,
      severity: cleanSeverity === 'error' ? 'error' : prev.severity,
      detail: cleanDetail || prev.detail,
      actor: cleanActor || prev.actor,
      count: (Number(prev.count) || 1) + 1,
      lastSeenAt: nowIso,
    };
    localErrorCache = [storedEntry, ...localErrorCache.filter((_, idx) => idx !== prevIdx)].slice(
      0,
      MAX_LOCAL_ERRORS
    );
  } else {
    storedEntry = {
      id: `local-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      fingerprint,
      source: cleanSource,
      severity: cleanSeverity,
      module: cleanModule,
      code: cleanCode,
      message: cleanMessage,
      detail: cleanDetail,
      route: cleanRoute,
      actor: cleanActor,
      sessionToken: SESSION_TOKEN,
      count: 1,
      firstSeenAt: nowIso,
      lastSeenAt: nowIso,
    };
    localErrorCache = [storedEntry, ...localErrorCache].slice(0, MAX_LOCAL_ERRORS);
  }

  persistLocalErrors(localErrorCache);
  notifyListeners();

  if (
    syncToServer &&
    cleanSource === 'frontend' &&
    typeof window !== 'undefined' &&
    import.meta.env.VITE_DB_MODE !== 'preview'
  ) {
    const nowMs = Date.now();
    const lastSent = lastReportedAt.get(fingerprint) || 0;
    if (nowMs - lastSent >= REPORT_COOLDOWN_MS) {
      lastReportedAt.set(fingerprint, nowMs);
      reportedRemoteEntries.set(fingerprint, storedEntry);
      fetch(DB_API_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'reportClientError',
          error: storedEntry,
        }),
        keepalive: true,
      }).catch(() => {
        // Non-blocking error telemetry upload
      });
    }
  }

  return storedEntry;
}

export function installGlobalErrorMonitors() {
  if (globalHooksInstalled || typeof window === 'undefined') return () => {};
  globalHooksInstalled = true;

  const onWindowError = (event) => {
    if (event && event.message) {
      const loc = event.filename
        ? `${event.filename}:${event.lineno || 0}:${event.colno || 0}`
        : '';
      recordFrontendError({
        module: 'WindowRuntime',
        code: event.error?.name || 'RUNTIME_ERROR',
        message: event.message,
        detail: [loc, event.error?.stack || ''].filter(Boolean).join('\n'),
      });
      return;
    }

    const target = event?.target;
    if (target && target !== window && (target.src || target.href)) {
      const tag = String(target.tagName || 'ASSET').toLowerCase();
      const assetUrl = target.src || target.href || '';
      if (assetUrl && !assetUrl.startsWith('data:')) {
        recordFrontendError({
          severity: 'warn',
          module: 'AssetLoader',
          code: `LOAD_${tag.toUpperCase()}`,
          message: `Gagal memuat resource <${tag}>: ${assetUrl}`,
          detail: `Tag: ${tag}\nSource: ${assetUrl}`,
          syncToServer: false,
        });
      }
    }
  };

  const onUnhandledRejection = (event) => {
    const reason = event?.reason;
    const msg =
      reason?.message ||
      (typeof reason === 'string' ? reason : 'Unhandled Promise rejection');
    recordFrontendError({
      module: 'AsyncPromise',
      code: reason?.code || reason?.name || 'UNHANDLED_REJECTION',
      message: msg,
      detail: reason?.stack || '',
    });
  };

  const onWindowAssetLoad = (event) => {
    const target = event?.target;
    if (target && target !== window && (target.src || target.href)) {
      const tag = String(target.tagName || 'ASSET').toLowerCase();
      const assetUrl = target.src || target.href || '';
      if (assetUrl && !assetUrl.startsWith('data:')) {
        resolveFrontendErrors(
          {
            source: 'frontend',
            module: 'AssetLoader',
            code: `LOAD_${tag.toUpperCase()}`,
            messageIncludes: sanitizeErrorText(assetUrl, 220),
          },
          { syncToServer: false }
        );
      }
    }
  };

  window.addEventListener('error', onWindowError, true);
  window.addEventListener('load', onWindowAssetLoad, true);
  window.addEventListener('unhandledrejection', onUnhandledRejection);

  return () => {
    window.removeEventListener('error', onWindowError, true);
    window.removeEventListener('load', onWindowAssetLoad, true);
    window.removeEventListener('unhandledrejection', onUnhandledRejection);
    globalHooksInstalled = false;
  };
}
