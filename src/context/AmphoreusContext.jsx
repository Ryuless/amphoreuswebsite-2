import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  INITIAL_ACTIVITY_STATS,
  INITIAL_BOT_CONFIG,
  INITIAL_BOT_STATUS,
  TIER_ORDER,
  isGodTier,
} from '../data/seedData';
import { applyRealtimeActivityPulse, getDayKey, getIsoWeekKey } from '../utils/activityStatsHelpers';
import {
  MIN_COIN_TRANSFER,
  XP_BOOST_DURATION_MS,
  XP_BOOST_MAX_STACK_MS,
  XP_BOOST_MULTIPLIER,
  evaluateItemCooldown,
  evaluatePackagePurchasePricing,
  getAnyCosmeticMeta,
  getCoinShopItem,
  getCosmeticGroupMeta,
  getCosmeticPackageMeta,
  normalizeShopDiscounts,
  resolveShopDiscountedPrice,
} from '../utils/coinShopHelpers';
import { computeLevelFromXp } from '../utils/levelHelpers';
import {
  GUILD_RANK_LADDER,
  calculateGuildQuestReward,
  clampReputation,
  computeGuildRank,
  evaluateQuestState,
  evaluateRankPromotion,
  evaluateStipendCooldown,
  getGuildRankMeta,
  getReputationMeta,
  getStarterCoinsForRace,
} from '../utils/reputationHelpers';
import {
  clearRemoteErrorLogs,
  dbDeleteDoc,
  dbGetDoc,
  dbCreateDoc,
  dbSetDoc,
  dbUpdateDoc,
  fetchDbSnapshot,
  getClientDbStats,
  getServerTimestampSentinel,
  getUnsetFieldSentinel,
  isDatabaseConfigured,
  queueBotOutbox,
  resetDbTelemetry as resetMongoMetricsApi,
  subscribeCollection,
  subscribeWhereCollection,
  subscribeDoc,
  triggerImmediateSync,
} from '../services/mongoClient';
import {
  clearLocalErrors,
  getLocalErrorsSnapshot,
  markRouteHealthy,
  mergeSystemErrorLists,
  setKnownRemoteErrors,
  subscribeLocalErrors,
} from '../services/errorMonitor';
import {
  buildDiscordOAuthUrl,
  fetchDiscordUserProfile,
  isDiscordOAuthConfigured,
  loadSavedSession,
  parseDiscordHashError,
  parseDiscordHashToken,
  pickHighestTier,
  resolveGodHierarchyFromRoleIds,
  saveSession,
} from '../utils/discordAuth';
import {
  buildExpiryMetadata,
  isGalleryItemPoster,
  isUploadedItemExpired,
  normalizeImageLinkInput,
} from '../utils/mediaUploadHelpers';
import {
  buildNetworkTelemetry,
  getBrowserConnectionApi,
  measureLiveNetworkSpeed,
} from '../utils/networkTelemetry';
import {
  DEFAULT_PRIVACY_SETTINGS,
  buildFriendshipId,
  compareChatMessages,
  evaluateChatAccess,
  getChatMessageTimeMs,
  getRelationshipState,
  mergeCitizenDirectory,
  resolveUserPrivacySettings,
  resolveUserStatus,
  toTimestampMs,
} from '../utils/friendHelpers';
import {
  buildDiscountNotificationSummary,
  createNotificationRecord,
  isNotificationReadByUser,
  isNotificationVisibleToUser,
} from '../utils/notificationHelpers';
import { getJakartaDayKey, getLiveStreakSummary } from '../utils/streakHelpers';

const STORAGE_KEY = 'amphoreus_realtime_store_v5';
const LEGACY_STORAGE_KEY = 'amphoreus_realtime_store_v4';
const CHANNEL_NAME = 'amphoreus_realtime_channel_v5';
const THEME_KEY = 'amphoreus_theme_v3';
const LEGACY_THEME_KEY = 'amphoreus_theme_v2';

const VALID_ROUTE_PAGES = new Set([
  'home',
  'galery',
  'games-connection',
  'leaderboard',
  'guild',
  'shop',
  'transfer',
  'staff',
  'event',
  'agenda',
  'annocement',
  'wiki',
  'profile',
  'admin',
]);

function buildRoutePath(page = 'home', profileId = null) {
  const safePage = VALID_ROUTE_PAGES.has(String(page || '').toLowerCase())
    ? String(page).toLowerCase()
    : 'home';
  if (safePage === 'home') return '/';
  if (safePage === 'profile' && profileId) {
    return `/profile/${encodeURIComponent(String(profileId).trim())}`;
  }
  return `/${safePage}`;
}

function parseRouteSegments(rawRoute, fromLegacyHash = false) {
  const clean = String(rawRoute || '').replace(/^\/+|\/+$/g, '');
  if (!clean) return null;
  const [firstSeg, ...restSegs] = clean.split('/');
  const pageCandidate = (firstSeg || '').toLowerCase();
  const joinedRest = restSegs.join('/');
  let decodedRest = null;
  if (joinedRest) {
    try {
      decodedRest = decodeURIComponent(joinedRest).trim() || null;
    } catch {
      decodedRest = joinedRest.trim() || null;
    }
  }
  if (pageCandidate === 'chat') {
    return {
      page: 'home',
      profileId: null,
      chatTargetId: decodedRest,
      shouldOpenChat: true,
      fromLegacyHash,
    };
  }
  if (!VALID_ROUTE_PAGES.has(pageCandidate)) return null;
  if (pageCandidate === 'home') {
    return { page: 'home', profileId: null, chatTargetId: null, shouldOpenChat: false, fromLegacyHash };
  }
  return {
    page: pageCandidate,
    profileId: pageCandidate === 'profile' ? decodedRest : null,
    chatTargetId: null,
    shouldOpenChat: false,
    fromLegacyHash,
  };
}

function parseRouteFromLocation() {
  if (typeof window === 'undefined') {
    return { page: 'home', profileId: null, fromLegacyHash: false };
  }
  const rawHash = window.location.hash || '';
  const isOAuthHash = rawHash.includes('access_token=') || rawHash.includes('error=');

  // Convert legacy /#/page links smoothly once without interfering with OAuth fragments
  if (!isOAuthHash && rawHash.startsWith('#/')) {
    const legacyParsed = parseRouteSegments(rawHash.slice(2), true);
    if (legacyParsed) return legacyParsed;
  }

  return parseRouteSegments(window.location.pathname, false) || {
    page: 'home',
    profileId: null,
    fromLegacyHash: false,
  };
}

function getDevicePreferredTheme() {
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'light';
}

const AmphoreusContext = createContext(null);

function loadLocalStore() {
  try {
    if (localStorage.getItem(LEGACY_STORAGE_KEY)) {
      localStorage.removeItem(LEGACY_STORAGE_KEY);
    }
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function saveLocalStore(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage full errors
  }
}

const HYDRATION_GROUP_SPECS = [
  {
    key: 'system',
    label: 'Mengambil konfigurasi bot & status server...',
    streams: ['botConfig', 'botStatus', 'activityStats', 'dbMetrics'],
  },
  {
    key: 'council',
    label: 'Memuat data Dewan GOD & katalog Title...',
    streams: ['staff', 'titles'],
  },
  {
    key: 'members',
    label: 'Memuat profil member, XP & Adventurer Guild...',
    streams: ['leaderboard', 'adventurers'],
  },
  {
    key: 'social',
    label: 'Memuat daftar Quest, Reputasi & Koneksi Game...',
    streams: ['quests', 'reputationLogs', 'gamesConnections', 'friendships'],
  },
  {
    key: 'schedule',
    label: 'Memuat Event, Agenda & Pengumuman terbaru...',
    streams: ['events', 'agenda', 'announcements'],
  },
  {
    key: 'gallery',
    label: 'Memuat Galeri karya & aset visual komunitas...',
    streams: ['gallery'],
  },
];

export function AmphoreusProvider({ children }) {
  const databaseEnabled = isDatabaseConfigured();

  const initialLocal = useMemo(() => loadLocalStore(), []);
  const [staff, setStaff] = useState(() => (databaseEnabled ? [] : initialLocal?.staff || []));
  const [leaderboard, setLeaderboard] = useState(() =>
    databaseEnabled ? [] : initialLocal?.leaderboard || []
  );
  const [events, setEvents] = useState(() =>
    databaseEnabled ? [] : initialLocal?.events || []
  );
  const [agenda, setAgenda] = useState(() =>
    databaseEnabled ? [] : initialLocal?.agenda || []
  );
  const [announcements, setAnnouncements] = useState(() =>
    databaseEnabled ? [] : (initialLocal?.announcements || []).filter((d) => !isUploadedItemExpired(d))
  );
  const [gallery, setGallery] = useState(() =>
    databaseEnabled ? [] : initialLocal?.gallery || []
  );
  const [gamesConnections, setGamesConnections] = useState(() =>
    databaseEnabled ? [] : initialLocal?.gamesConnections || []
  );
  const [botStatus, setBotStatus] = useState(() =>
    databaseEnabled ? INITIAL_BOT_STATUS : initialLocal?.botStatus || INITIAL_BOT_STATUS
  );
  const [pingHistory, setPingHistory] = useState(() => {
    if (databaseEnabled) return [];
    return initialLocal?.botStatus?.pingMs ? [initialLocal.botStatus.pingMs] : [];
  });
  const [botConfig, setBotConfig] = useState(() =>
    databaseEnabled ? INITIAL_BOT_CONFIG : initialLocal?.botConfig || INITIAL_BOT_CONFIG
  );
  const [activityStats, setActivityStats] = useState(() =>
    databaseEnabled ? INITIAL_ACTIVITY_STATS : initialLocal?.activityStats || INITIAL_ACTIVITY_STATS
  );
  const [dbMetrics, setDbMetrics] = useState(() => ({
    bot: { readsTotal: 0, writesTotal: 0, errorsTotal: 0, daily: {}, hourlyByDate: {}, byCollection: {} },
    web: { readsTotal: 0, writesTotal: 0, errorsTotal: 0, daily: {}, hourlyByDate: {}, byCollection: {} },
    recentOps: [],
    updatedAt: null,
  }));
  const [dbSnapshot, setDbSnapshot] = useState(null);
  const [remoteErrorLogs, setRemoteErrorLogs] = useState([]);
  const [errorLogsUpdatedAt, setErrorLogsUpdatedAt] = useState(null);
  const [localErrorLogs, setLocalErrorLogs] = useState(() => getLocalErrorsSnapshot());
  const [titles, setTitles] = useState(() => (databaseEnabled ? [] : initialLocal?.titles || []));
  const [quests, setQuests] = useState(() => (databaseEnabled ? [] : initialLocal?.quests || []));
  const [adventurers, setAdventurers] = useState(() =>
    databaseEnabled ? [] : initialLocal?.adventurers || []
  );
  const [reputationLogs, setReputationLogs] = useState(() =>
    databaseEnabled ? [] : initialLocal?.reputationLogs || []
  );
  const [friendships, setFriendships] = useState(() =>
    databaseEnabled ? [] : initialLocal?.friendships || []
  );
  const [chatThreads, setChatThreads] = useState(() =>
    databaseEnabled ? [] : initialLocal?.chatThreads || []
  );
  const [chatMessages, setChatMessages] = useState(() =>
    databaseEnabled ? [] : initialLocal?.chatMessages || []
  );
  const [chatDrawerOpen, setChatDrawerOpen] = useState(false);
  const [activeChatTargetId, setActiveChatTargetId] = useState(null);
  const [chatNowMs, setChatNowMs] = useState(() => Date.now());
  const [locallyClearedThreads, setLocallyClearedThreads] = useState({});
  const [notifications, setNotifications] = useState(() =>
    databaseEnabled ? [] : initialLocal?.notifications || []
  );
  const [notificationsDrawerOpen, setNotificationsDrawerOpen] = useState(false);
  const [localReadNotifIds, setLocalReadNotifIds] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('amphoreus_notif_read_v1') || '[]');
      return new Set(Array.isArray(saved) ? saved : []);
    } catch {
      return new Set();
    }
  });

  const [currentUser, setCurrentUser] = useState(() => loadSavedSession());
  const [initialOAuth] = useState(() => parseDiscordHashToken());
  const [initialOAuthError] = useState(() => parseDiscordHashError());
  const [oauthSettled, setOauthSettled] = useState(() => !initialOAuth);
  const [adventurersHydrated, setAdventurersHydrated] = useState(!databaseEnabled);
  const [hydrationState, setHydrationState] = useState(() => ({
    hydratedCount: databaseEnabled ? 0 : 6,
    dataGroupsCount: databaseEnabled ? 0 : 6,
    dataTotalGroups: HYDRATION_GROUP_SPECS.length,
    totalStreams: 7,
    bridgeReady: !databaseEnabled,
    nextPendingLabel: databaseEnabled ? HYDRATION_GROUP_SPECS[0].label : '',
  }));
  const settledStreamsRef = useRef({});
  const autoClaimInFlightRef = useRef(false);
  const [networkTelemetry, setNetworkTelemetry] = useState(() => buildNetworkTelemetry());
  const [networkSceneOpen, setNetworkSceneOpen] = useState(true);
  const [networkSceneCycle, setNetworkSceneCycle] = useState(0);
  const [initialRoute] = useState(() => parseRouteFromLocation());
  const [activePage, setActivePage] = useState(initialRoute.page);
  const [adminTab, setAdminTab] = useState('overview');
  const [profileTargetId, setProfileTargetId] = useState(initialRoute.profileId);
  const [profileSectionTab, setProfileSectionTab] = useState('overview');
  const [themeMode, setThemeMode] = useState(() => {
    try {
      if (localStorage.getItem(LEGACY_THEME_KEY)) {
        localStorage.removeItem(LEGACY_THEME_KEY);
      }
      const saved = localStorage.getItem(THEME_KEY);
      if (saved === 'light' || saved === 'dark' || saved === 'system') return saved;
      return 'system';
    } catch {
      return 'system';
    }
  });
  const [deviceTheme, setDeviceTheme] = useState(() => getDevicePreferredTheme());
  const theme = themeMode === 'system' ? deviceTheme : themeMode;
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [guildPromptTick, setGuildPromptTick] = useState(0);
  const [telemetryOpen, setTelemetryOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [privacyOverrides, setPrivacyOverrides] = useState(() => {
    try {
      const raw = localStorage.getItem('amphoreus_privacy_v1');
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });
  const [statusOverrides, setStatusOverrides] = useState(() => {
    try {
      const raw = localStorage.getItem('amphoreus_user_status_v1');
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });
  const [stipendClaimOverrides, setStipendClaimOverrides] = useState(() => {
    try {
      const raw = localStorage.getItem('amphoreus_stipend_cd_v1');
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });
  const [reducedMotion, setReducedMotion] = useState(() => {
    try {
      return localStorage.getItem('amphoreus_reduce_motion_v1') === 'true';
    } catch {
      return false;
    }
  });
  const oauthStartedRef = useRef(false);
  const autoSyncedMembersRef = useRef(new Set());
  const typingThrottleRef = useRef(new Map());
  const threadsHydratedRef = useRef(false);
  const seenThreadMsgAtRef = useRef(new Map());
  const botConfigRef = useRef(botConfig);
  useEffect(() => {
    botConfigRef.current = botConfig;
  }, [botConfig]);
  const [toast, setToast] = useState(null);
  const [liveSyncSource, setLiveSyncSource] = useState(databaseEnabled ? 'mongodb' : 'preview');
  const [databaseError, setDatabaseError] = useState(null);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const syncDeviceTheme = (e) => {
      setDeviceTheme(e.matches ? 'dark' : 'light');
    };
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', syncDeviceTheme);
    } else if (typeof mq.addListener === 'function') {
      mq.addListener(syncDeviceTheme);
    }
    return () => {
      if (typeof mq.removeEventListener === 'function') {
        mq.removeEventListener('change', syncDeviceTheme);
      } else if (typeof mq.removeListener === 'function') {
        mq.removeListener(syncDeviceTheme);
      }
    };
  }, []);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.theme = theme;
      document.documentElement.dataset.motion = reducedMotion ? 'reduced' : 'default';
    }
    try {
      localStorage.setItem(THEME_KEY, themeMode);
      localStorage.setItem('amphoreus_reduce_motion_v1', String(reducedMotion));
    } catch {
      // Ignore
    }
  }, [theme, themeMode, reducedMotion]);

  const broadcastRef = useRef(null);
  const resolvedUserRef = useRef(null);

  const notify = useCallback((message, tone = 'info') => {
    const id = Date.now();
    setToast({ id, message, tone });
    setTimeout(() => {
      setToast((prev) => (prev && prev.id === id ? null : prev));
    }, 3800);
  }, []);

  const toggleTheme = useCallback(() => {
    const opposite = deviceTheme === 'dark' ? 'light' : 'dark';
    const nextMode =
      themeMode === 'system'
        ? opposite
        : themeMode === opposite
          ? deviceTheme
          : 'system';
    setThemeMode(nextMode);
    const nextLabel =
      nextMode === 'system'
        ? `Mengikuti Default Device (${deviceTheme === 'dark' ? 'Dark' : 'Light'})`
        : nextMode === 'dark'
          ? 'Dark Theme'
          : 'Light Theme';
    notify(`Theme: ${nextLabel}`, 'info');
  }, [themeMode, deviceTheme, notify]);

  // Persist local preview store & broadcast across tabs when not using MongoDB
  const persistAndBroadcast = useCallback(
    (nextPartial) => {
      if (databaseEnabled) return;
      const snapshot = {
        staff: nextPartial.staff ?? staff,
        leaderboard: nextPartial.leaderboard ?? leaderboard,
        events: nextPartial.events ?? events,
        agenda: nextPartial.agenda ?? agenda,
        announcements: nextPartial.announcements ?? announcements,
        gallery: nextPartial.gallery ?? gallery,
        gamesConnections: nextPartial.gamesConnections ?? gamesConnections,
        botStatus: nextPartial.botStatus ?? botStatus,
        botConfig: nextPartial.botConfig ?? botConfig,
        activityStats: nextPartial.activityStats ?? activityStats,
        titles: nextPartial.titles ?? titles,
        quests: nextPartial.quests ?? quests,
        adventurers: nextPartial.adventurers ?? adventurers,
        reputationLogs: nextPartial.reputationLogs ?? reputationLogs,
        friendships: nextPartial.friendships ?? friendships,
        chatThreads: nextPartial.chatThreads ?? chatThreads,
        chatMessages: nextPartial.chatMessages ?? chatMessages,
        notifications: nextPartial.notifications ?? notifications,
      };
      saveLocalStore(snapshot);
      if (broadcastRef.current) {
        broadcastRef.current.postMessage({ type: 'SYNC_STATE', payload: snapshot });
      }
    },
    [databaseEnabled, staff, leaderboard, events, agenda, announcements, gallery, gamesConnections, botStatus, botConfig, activityStats, titles, quests, adventurers, reputationLogs, friendships, chatThreads, chatMessages, notifications]
  );

  const emitWebsiteNotification = useCallback(
    async (opts = {}) => {
      const actor = resolvedUserRef.current;
      const doc = createNotificationRecord({
        actorName: actor?.displayName || 'Amphoreus System',
        actorAvatar: actor?.avatar || '',
        ...opts,
      });
      if (doc.scope === 'user' && !doc.targetDiscordId) return null;

      setNotifications((prev) => {
        const next = [doc, ...prev.filter((item) => item.id !== doc.id)].slice(0, 150);
        persistAndBroadcast({ notifications: next });
        return next;
      });

      if (databaseEnabled) {
        dbSetDoc('notifications', doc.id, doc).catch(() => {});
      }
      return doc;
    },
    [databaseEnabled, persistAndBroadcast]
  );

  // Cross-tab BroadcastChannel sync for local preview mode
  useEffect(() => {
    if (databaseEnabled || typeof BroadcastChannel === 'undefined') return undefined;
    const channel = new BroadcastChannel(CHANNEL_NAME);
    broadcastRef.current = channel;
    channel.onmessage = (event) => {
      if (event.data?.type === 'SYNC_STATE' && event.data.payload) {
        const p = event.data.payload;
        if (p.staff) setStaff(p.staff);
        if (p.leaderboard) setLeaderboard(p.leaderboard);
        if (p.events) setEvents(p.events);
        if (p.agenda) setAgenda(p.agenda);
        if (p.announcements) setAnnouncements(p.announcements);
        if (p.gallery) setGallery(p.gallery);
        if (p.gamesConnections) setGamesConnections(p.gamesConnections);
        if (p.botStatus) setBotStatus(p.botStatus);
        if (p.botConfig) setBotConfig(p.botConfig);
        if (p.activityStats) setActivityStats(p.activityStats);
        if (p.titles) setTitles(p.titles);
        if (p.quests) setQuests(p.quests);
        if (p.adventurers) setAdventurers(p.adventurers);
        if (p.reputationLogs) setReputationLogs(p.reputationLogs);
        if (p.friendships) setFriendships(p.friendships);
        if (p.chatThreads) setChatThreads(p.chatThreads);
        if (p.chatMessages) setChatMessages(p.chatMessages);
        if (p.notifications) setNotifications(p.notifications);
      }
    };
    return () => {
      channel.close();
      broadcastRef.current = null;
    };
  }, [databaseEnabled]);

  // Server Real-time Subscriptions (6 concurrent hydration groups -> Step 7 checks web content & media)
  useEffect(() => {
    if (!databaseEnabled) return undefined;

    const groupSets = {};
    for (const spec of HYDRATION_GROUP_SPECS) {
      groupSets[spec.key] = new Set();
    }
    settledStreamsRef.current = groupSets;

    const markStreamSettled = (groupKey, streamKey, healthy = true) => {
      if (!healthy) return;
      setDatabaseError(null);
      const set = settledStreamsRef.current[groupKey];
      if (!set || set.has(streamKey)) return;
      set.add(streamKey);

      let completedGroups = 0;
      let nextPendingLabel = '';
      for (const spec of HYDRATION_GROUP_SPECS) {
        const curSize = settledStreamsRef.current[spec.key]?.size || 0;
        if (curSize >= spec.streams.length) {
          completedGroups += 1;
        } else if (!nextPendingLabel) {
          nextPendingLabel = spec.label;
        }
      }

      setHydrationState((prev) => ({
        ...prev,
        hydratedCount: completedGroups,
        dataGroupsCount: completedGroups,
        dataTotalGroups: HYDRATION_GROUP_SPECS.length,
        totalStreams: 7,
        bridgeReady: completedGroups >= HYDRATION_GROUP_SPECS.length,
        nextPendingLabel,
      }));
    };

    const handleErr = (err) => {
      setDatabaseError(err?.message || 'Koneksi server database bermasalah.');
    };

    const unsubs = [
      subscribeCollection(
        'staff',
        'order',
        'asc',
        (items) => {
          const syncedDiscordGods = (items || []).filter((s) =>
            /^\d{17,22}$/.test(String(s.discordId || s.id || ''))
          );
          setStaff(syncedDiscordGods);
          setLiveSyncSource('mongodb');
        },
        handleErr,
        {
          bootstrapGroup: 'council',
          onSettled: (ok) => markStreamSettled('council', 'staff', ok),
        }
      ),
      subscribeCollection(
        'leaderboard',
        'xp',
        'desc',
        (items) => {
          const syncedCitizens = (items || []).filter(
            (m) => /^\d{17,22}$/.test(String(m.discordId || m.id || '')) && !m.isBot
          );
          setLeaderboard(syncedCitizens);
        },
        handleErr,
        {
          bootstrapGroup: 'members',
          onSettled: (ok) => markStreamSettled('members', 'leaderboard', ok),
        }
      ),
      subscribeCollection(
        'events',
        'startsAt',
        'asc',
        (items) => {
          setEvents(items || []);
        },
        handleErr,
        {
          bootstrapGroup: 'schedule',
          onSettled: (ok) => markStreamSettled('schedule', 'events', ok),
        }
      ),
      subscribeCollection(
        'agenda',
        'dateISO',
        'asc',
        (items) => {
          setAgenda(items || []);
        },
        handleErr,
        {
          bootstrapGroup: 'schedule',
          onSettled: (ok) => markStreamSettled('schedule', 'agenda', ok),
        }
      ),
      subscribeCollection(
        'announcements',
        'createdAt',
        'desc',
        (items) => {
          setAnnouncements((items || []).filter((item) => !isUploadedItemExpired(item)));
        },
        handleErr,
        {
          bootstrapGroup: 'schedule',
          onSettled: (ok) => markStreamSettled('schedule', 'announcements', ok),
        }
      ),
      subscribeCollection(
        'gallery',
        'createdAt',
        'desc',
        (items) => {
          setGallery(items || []);
        },
        handleErr,
        {
          bootstrapGroup: 'gallery',
          onSettled: (ok) => markStreamSettled('gallery', 'gallery', ok),
        }
      ),
      subscribeCollection(
        'gamesConnections',
        'updatedAt',
        'desc',
        (items) => {
          setGamesConnections(items || []);
        },
        handleErr,
        {
          bootstrapGroup: 'social',
          onSettled: (ok) => markStreamSettled('social', 'gamesConnections', ok),
        }
      ),
      subscribeDoc(
        'system',
        'botStatus',
        (docData) => {
          setBotStatus((prev) => ({ ...prev, ...docData }));
          if (typeof docData.pingMs === 'number') {
            setPingHistory((prev) => [...prev.slice(-15), docData.pingMs]);
          }
        },
        handleErr,
        {
          bootstrapGroup: 'system',
          onSettled: (ok) => markStreamSettled('system', 'botStatus', ok),
        }
      ),
      subscribeDoc(
        'system',
        'botConfig',
        (docData) => {
          setBotConfig((prev) => ({
            ...prev,
            ...docData,
            channels: { ...prev.channels, ...(docData.channels || {}) },
            roles: { ...prev.roles, ...(docData.roles || {}) },
            rankRoles: { ...(prev.rankRoles || {}), ...(docData.rankRoles || {}) },
            shopDiscounts: normalizeShopDiscounts(docData.shopDiscounts ?? prev.shopDiscounts),
          }));
        },
        handleErr,
        {
          bootstrapGroup: 'system',
          onSettled: (ok) => markStreamSettled('system', 'botConfig', ok),
        }
      ),
      subscribeDoc(
        'system',
        'activityStats',
        (docData) => {
          setActivityStats({
            hourlyByDate: docData.hourlyByDate || {},
            daily: docData.daily || {},
            weekly: docData.weekly || {},
            channels: docData.channels || {},
            liveFeed: Array.isArray(docData.liveFeed) ? docData.liveFeed : [],
            liveVoiceRooms: docData.liveVoiceRooms || {
              totalActive: 0,
              peakToday: 0,
              peakDayKey: getDayKey(),
            },
            updatedAt: docData.updatedAt || null,
          });
        },
        handleErr,
        {
          bootstrapGroup: 'system',
          onSettled: (ok) => markStreamSettled('system', 'activityStats', ok),
        }
      ),
      subscribeDoc(
        'system',
        'dbMetrics',
        (docData) => {
          setDbMetrics({
            bot: docData.bot || { readsTotal: 0, writesTotal: 0, errorsTotal: 0, daily: {}, hourlyByDate: {}, byCollection: {} },
            web: docData.web || { readsTotal: 0, writesTotal: 0, errorsTotal: 0, daily: {}, hourlyByDate: {}, byCollection: {} },
            recentOps: Array.isArray(docData.recentOps) ? docData.recentOps : [],
            updatedAt: docData.updatedAt || null,
          });
        },
        handleErr,
        {
          bootstrapGroup: 'system',
          onSettled: (ok) => markStreamSettled('system', 'dbMetrics', ok),
        }
      ),
      subscribeCollection(
        'titles',
        'createdAt',
        'desc',
        (items) => {
          setTitles(items || []);
        },
        handleErr,
        {
          bootstrapGroup: 'council',
          onSettled: (ok) => markStreamSettled('council', 'titles', ok),
        }
      ),
      subscribeCollection(
        'quests',
        null,
        null,
        (items) => {
          setQuests(items || []);
        },
        handleErr,
        {
          bootstrapGroup: 'social',
          onSettled: (ok) => markStreamSettled('social', 'quests', ok),
        }
      ),
      subscribeCollection(
        'adventurers',
        null,
        null,
        (items) => {
          setAdventurers(items || []);
          setAdventurersHydrated(true);
        },
        handleErr,
        {
          bootstrapGroup: 'members',
          onSettled: (ok) => {
            if (ok) {
              setAdventurersHydrated(true);
              markStreamSettled('members', 'adventurers', true);
            }
          },
        }
      ),
      subscribeCollection(
        'reputationLogs',
        'createdAt',
        'desc',
        (items) => {
          setReputationLogs(items || []);
        },
        handleErr,
        {
          bootstrapGroup: 'social',
          onSettled: (ok) => markStreamSettled('social', 'reputationLogs', ok),
        }
      ),
      subscribeCollection(
        'friendships',
        'updatedAt',
        'desc',
        (items) => {
          setFriendships(items || []);
        },
        handleErr,
        {
          bootstrapGroup: 'social',
          onSettled: (ok) => markStreamSettled('social', 'friendships', ok),
        }
      ),
      subscribeCollection(
        'notifications',
        'createdAtMs',
        'desc',
        (items) => {
          setNotifications((items || []).slice(0, 150));
        },
        handleErr
      ),
    ];

    return () => {
      unsubs.forEach((unsub) => {
        if (typeof unsub === 'function') unsub();
      });
    };
  }, [databaseEnabled]);

  // Realtime network speed monitoring & adaptive loading probe
  useEffect(() => {
    let active = true;
    const refreshNetworkStats = async () => {
      const next = await measureLiveNetworkSpeed();
      if (active) setNetworkTelemetry(next);
    };

    refreshNetworkStats();

    const conn = getBrowserConnectionApi();
    const handleConnChange = () => {
      if (active) setNetworkTelemetry((prev) => buildNetworkTelemetry({ online: prev.online }));
      refreshNetworkStats();
    };
    const handleOnline = () => {
      refreshNetworkStats();
    };
    const handleOffline = () => {
      if (active) setNetworkTelemetry(buildNetworkTelemetry({ online: false }));
    };

    if (conn && typeof conn.addEventListener === 'function') {
      conn.addEventListener('change', handleConnChange);
    }
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    const intervalId = window.setInterval(refreshNetworkStats, networkSceneOpen ? 2200 : 18000);

    return () => {
      active = false;
      window.clearInterval(intervalId);
      if (conn && typeof conn.removeEventListener === 'function') {
        conn.removeEventListener('change', handleConnChange);
      }
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [networkSceneOpen, networkSceneCycle]);

  // Automatic 30-day retention sweeper: purges expired announcements live (Event, Agenda, Galery are manual-delete only)
  useEffect(() => {
    if (announcements.length === 0) return undefined;

    const sweepExpired = () => {
      const nowMs = Date.now();
      const expired = announcements.filter((item) => isUploadedItemExpired(item, nowMs));
      if (expired.length === 0) return;
      setAnnouncements(announcements.filter((item) => !isUploadedItemExpired(item, nowMs)));
      if (databaseEnabled) {
        for (const exp of expired) {
          if (exp?.id) dbDeleteDoc('announcements', exp.id).catch(() => {});
        }
      }
    };

    sweepExpired();
    const id = window.setInterval(sweepExpired, 15_000);
    return () => window.clearInterval(id);
  }, [announcements, databaseEnabled]);

  const dismissNetworkScene = useCallback(() => {
    setNetworkSceneOpen(false);
  }, []);

  const replayNetworkScene = useCallback(() => {
    setNetworkTelemetry(buildNetworkTelemetry());
    if (databaseEnabled) {
      triggerImmediateSync();
    }
    setNetworkSceneCycle((c) => c + 1);
    setNetworkSceneOpen(true);
  }, [databaseEnabled]);

  const refreshNetworkTelemetry = useCallback(async () => {
    const next = await measureLiveNetworkSpeed();
    setNetworkTelemetry(next);
    return next;
  }, []);

  const getMemberAdventurer = useCallback(
    (discordId, username) =>
      adventurers.find(
        (a) => (discordId && a.discordId === discordId) || (username && a.username === username)
      ) || null,
    [adventurers]
  );

  // Enrich currentUser with latest synced Discord avatar & GOD hierarchy role from MongoDB + OAuth
  const resolvedUser = useMemo(() => {
    if (!currentUser) return null;
    const lbMatch = leaderboard.find(
      (m) => m.discordId === currentUser.discordId || m.username === currentUser.username
    );
    const staffMatch = staff.find(
      (s) => s.discordId === currentUser.discordId || s.handle.replace('@', '') === currentUser.username
    );
    const mergedRoleIds =
      Array.isArray(lbMatch?.discordRoleIds) && lbMatch.discordRoleIds.length > 0
        ? lbMatch.discordRoleIds
        : currentUser.discordRoleIds || [];
    const roleIdentity = resolveGodHierarchyFromRoleIds(mergedRoleIds, botConfig.roles);
    const bestTier = pickHighestTier(
      staffMatch?.tier,
      lbMatch?.tier,
      roleIdentity.tier,
      currentUser.tier
    );
    const hasGodRole = Boolean(
      staffMatch?.hasGodRole ||
        lbMatch?.hasGodRole ||
        roleIdentity.hasGodRole ||
        currentUser.hasGodRole ||
        isGodTier(bestTier)
    );
    return {
      ...currentUser,
      avatar: lbMatch?.avatar || staffMatch?.avatar || currentUser.avatar,
      displayName: lbMatch?.displayName || staffMatch?.name || currentUser.displayName,
      tier: bestTier,
      hasGodRole,
      discordRoleIds: mergedRoleIds,
      equippedTitleId: lbMatch?.equippedTitleId || currentUser.equippedTitleId || '',
      unlockedFrames: Array.isArray(lbMatch?.unlockedFrames) ? lbMatch.unlockedFrames : [],
      equippedFrameId: lbMatch?.equippedFrameId || currentUser.equippedFrameId || '',
      unlockedProfileBanners: Array.isArray(lbMatch?.unlockedProfileBanners) ? lbMatch.unlockedProfileBanners : [],
      equippedProfileBannerId: lbMatch?.equippedProfileBannerId || currentUser.equippedProfileBannerId || '',
      unlockedLeaderboardBanners: Array.isArray(lbMatch?.unlockedLeaderboardBanners) ? lbMatch.unlockedLeaderboardBanners : [],
      equippedLeaderboardBannerId: lbMatch?.equippedLeaderboardBannerId || currentUser.equippedLeaderboardBannerId || '',
      unlockedNameEffects: Array.isArray(lbMatch?.unlockedNameEffects) ? lbMatch.unlockedNameEffects : [],
      equippedNameEffectId: lbMatch?.equippedNameEffectId || currentUser.equippedNameEffectId || '',
      unlockedDrawerThemes: Array.isArray(lbMatch?.unlockedDrawerThemes) ? lbMatch.unlockedDrawerThemes : [],
      equippedDrawerThemeId: lbMatch?.equippedDrawerThemeId || currentUser.equippedDrawerThemeId || '',
      xpBoostExpiresAt: lbMatch?.xpBoostExpiresAt || '',
      xpBoostRate: lbMatch?.xpBoostRate || null,
      lastCivicOfferingAt: lbMatch?.lastCivicOfferingAt || '',
      shopCooldowns: lbMatch?.shopCooldowns && typeof lbMatch.shopCooldowns === 'object' ? lbMatch.shopCooldowns : {},
      reputation: lbMatch?.reputation ?? currentUser.reputation ?? 0,
      coins: lbMatch?.coins ?? currentUser.coins ?? 250,
    };
  }, [currentUser, leaderboard, staff, botConfig.roles]);

  const myAdventurer = useMemo(
    () => (resolvedUser ? getMemberAdventurer(resolvedUser.discordId, resolvedUser.username) : null),
    [resolvedUser, getMemberAdventurer]
  );

  useEffect(() => {
    resolvedUserRef.current = resolvedUser;
  }, [resolvedUser]);

  const isGuildRegistered = Boolean(
    resolvedUser && !resolvedUser.isBot && myAdventurer?.guildRace && myAdventurer?.guildClass
  );

  const canAccessAdmin = Boolean(isGuildRegistered && resolvedUser && isGodTier(resolvedUser.tier));

  useEffect(() => subscribeLocalErrors((next) => setLocalErrorLogs(next)), []);

  useEffect(() => {
    if (!canAccessAdmin || !databaseEnabled) {
      return undefined;
    }
    const unsub = subscribeDoc(
      'system',
      'errorLogs',
      (docData) => {
        const nextEntries = Array.isArray(docData?.entries) ? docData.entries : [];
        setRemoteErrorLogs(nextEntries);
        setKnownRemoteErrors(nextEntries);
        setErrorLogsUpdatedAt(docData?.updatedAt || null);
      },
      () => {}
    );
    return () => unsub();
  }, [canAccessAdmin, databaseEnabled]);

  const systemErrors = useMemo(
    () => mergeSystemErrorLists(remoteErrorLogs, localErrorLogs),
    [remoteErrorLogs, localErrorLogs]
  );

  const effectiveGuildModalOpen = Boolean(
    adventurersHydrated && resolvedUser && !resolvedUser.isBot && !isGuildRegistered
  );

  const setGuildModalOpen = useCallback((open) => {
    if (open) {
      setGuildPromptTick((t) => t + 1);
    }
  }, []);

  const effectiveActivePage = !adventurersHydrated || isGuildRegistered ? activePage : 'home';

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const healthyPath = buildRoutePath(
      effectiveActivePage,
      effectiveActivePage === 'profile' ? profileTargetId : null
    );
    const timer = window.setTimeout(() => {
      markRouteHealthy(healthyPath);
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [effectiveActivePage, profileTargetId]);

  const promptGuildGate = useCallback(
    (customMessage) => {
      if (!resolvedUser) {
        setAuthModalOpen(true);
        notify(
          customMessage || 'Akses halaman dikunci. Login Discord & daftar Adventurer Guild terlebih dahulu.',
          'info'
        );
        return;
      }
      if (resolvedUser.isBot) {
        notify('Akun Bot tidak diizinkan mendaftar Adventurer Guild untuk membuka halaman.', 'error');
        return;
      }
      setGuildPromptTick((t) => t + 1);
      notify(
        customMessage || 'Halaman terkunci! Selesaikan pendaftaran Ras & Class Adventurer Guild terlebih dahulu.',
        'info'
      );
    },
    [resolvedUser, notify]
  );

  // Keep browser URL synced to root / when unregistered users are gated
  useEffect(() => {
    if (typeof window === 'undefined' || !adventurersHydrated || isGuildRegistered) return;
    const rawHash = window.location.hash || '';
    if (rawHash.includes('access_token=') || rawHash.includes('error=')) return;
    const cleanPath = window.location.pathname.replace(/^\/+|\/+$/g, '').toLowerCase();
    const hasLegacyHash = rawHash.startsWith('#/');
    if ((cleanPath && cleanPath !== 'home') || hasLegacyHash) {
      window.history.replaceState(null, '', '/');
    }
  }, [adventurersHydrated, isGuildRegistered]);

  // Handle Discord OAuth2 callback fragment once on initial mount (StrictMode-safe)
  useEffect(() => {
    if (oauthStartedRef.current) return;
    if (initialOAuthError) {
      oauthStartedRef.current = true;
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
      Promise.resolve().then(() => {
        notify(`Login Discord dibatalkan / gagal: ${initialOAuthError}`, 'error');
      });
      return;
    }
    if (!initialOAuth) return;

    oauthStartedRef.current = true;
    window.history.replaceState(null, '', window.location.pathname + window.location.search);

    fetchDiscordUserProfile(initialOAuth.accessToken, initialOAuth.tokenType, staff, botConfig.roles)
      .then(async (profile) => {
        setCurrentUser(profile);
        saveSession(profile);
        setAuthModalOpen(false);
        if (databaseEnabled && !profile.isBot) {
          if (profile.discordRoleIds?.length > 0 || profile.hasGodRole || isGodTier(profile.tier)) {
            dbSetDoc('leaderboard', profile.discordId, {
              discordId: profile.discordId,
              username: profile.username,
              displayName: profile.displayName,
              avatar: profile.avatar,
              tier: profile.tier,
              hasGodRole: Boolean(profile.hasGodRole),
              discordRoleIds: profile.discordRoleIds || [],
              updatedAt: new Date().toISOString(),
            }).catch(() => {});
            if (profile.hasGodRole || isGodTier(profile.tier)) {
              dbSetDoc('staff', profile.discordId, {
                id: profile.discordId,
                discordId: profile.discordId,
                name: profile.displayName,
                handle: `@${profile.username}`,
                avatar: profile.avatar,
                tier: profile.tier,
                hasGodRole: true,
                domain: 'Amphoreus Discord Realm',
                status: 'online',
                order: TIER_ORDER[profile.tier] || 4,
              }).catch(() => {});
            }
          }
          queueBotOutbox('SYNC_MEMBER_PROFILE', {
            discordId: profile.discordId,
            username: profile.username,
          }).catch(() => {});
        }
        let existingAdv = adventurers.find(
          (a) => a.discordId === profile.discordId || a.username === profile.username
        );
        if (!existingAdv && databaseEnabled) {
          existingAdv = await dbGetDoc('adventurers', profile.discordId).catch(() => null);
        }
        if (!profile.isBot && (!existingAdv || !existingAdv.guildRace || !existingAdv.guildClass)) {
          setActivePage('home');
          window.history.replaceState(null, '', '/');
          notify(
            `Selamat datang, ${profile.displayName}! Pilih Ras & Class untuk menyelesaikan pendaftaran Guild.`,
            'info'
          );
        } else {
          notify(
            `Signed in via Discord as ${profile.displayName} (${profile.hasGodRole ? 'GOD · ' : ''}${profile.tier})`,
            'success'
          );
        }
      })
      .catch(() => {
        notify('Discord OAuth verification failed. Please retry.', 'error');
      })
      .finally(() => {
        setOauthSettled(true);
      });
  }, [initialOAuth, initialOAuthError, adventurers, databaseEnabled, staff, botConfig.roles, notify]);

  // Auto-trigger bot role/avatar sync throttled (max 1x per 30 min per user) to protect MongoDB quota
  useEffect(() => {
    if (!databaseEnabled || !currentUser?.discordId || currentUser.isBot) return;
    if (autoSyncedMembersRef.current.has(currentUser.discordId)) return;
    const syncKey = `amphoreus_last_member_sync_${currentUser.discordId}`;
    try {
      const lastMs = Number(localStorage.getItem(syncKey) || 0);
      if (Date.now() - lastMs < 30 * 60 * 1000) {
        autoSyncedMembersRef.current.add(currentUser.discordId);
        return;
      }
      localStorage.setItem(syncKey, String(Date.now()));
    } catch {
      // Ignore storage restriction
    }
    autoSyncedMembersRef.current.add(currentUser.discordId);
    queueBotOutbox('SYNC_MEMBER_PROFILE', {
      discordId: currentUser.discordId,
      username: currentUser.username,
    }).catch(() => {});
  }, [databaseEnabled, currentUser?.discordId, currentUser?.username, currentUser?.isBot]);

  // Sync URL clean path routes (/leaderboard, /profile/<id>, etc.) with Browser Back/Forward (popstate)
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const syncFromLocation = () => {
      const rawHash = window.location.hash || '';
      if (rawHash.includes('access_token=') || rawHash.includes('error=')) return;
      const parsed = parseRouteFromLocation();
      if (parsed.fromLegacyHash) {
        const normalizedTarget =
          parsed.page !== 'home' && adventurersHydrated && !isGuildRegistered
            ? '/'
            : buildRoutePath(parsed.page, parsed.profileId);
        window.history.replaceState(null, '', normalizedTarget);
      }
      if ((parsed.page !== 'home' || parsed.shouldOpenChat) && !isGuildRegistered) {
        setActivePage('home');
        if (adventurersHydrated) {
          window.history.replaceState(null, '', '/');
          promptGuildGate();
        }
        return;
      }
      if (parsed.shouldOpenChat) {
        window.history.replaceState(null, '', '/');
        const targetId = parsed.chatTargetId;
        window.setTimeout(() => {
          if (targetId) setActiveChatTargetId(targetId);
          setChatDrawerOpen(true);
        }, 40);
      }
      setProfileTargetId(parsed.page === 'profile' ? parsed.profileId : null);
      setProfileSectionTab('overview');
      setActivePage(parsed.page);
    };
    syncFromLocation();
    window.addEventListener('popstate', syncFromLocation);
    window.addEventListener('hashchange', syncFromLocation);
    return () => {
      window.removeEventListener('popstate', syncFromLocation);
      window.removeEventListener('hashchange', syncFromLocation);
    };
  }, [adventurersHydrated, isGuildRegistered, promptGuildGate]);

  const navigate = useCallback(
    (page) => {
      const rawTarget = String(page || 'home').toLowerCase();
      const target = VALID_ROUTE_PAGES.has(rawTarget) ? rawTarget : 'home';
      if (target !== 'home' && !isGuildRegistered) {
        setActivePage('home');
        if (typeof window !== 'undefined') {
          window.history.replaceState(null, '', '/');
        }
        promptGuildGate();
        return;
      }
      if (target !== 'profile') {
        setProfileTargetId(null);
      }
      setActivePage(target);
      if (typeof window !== 'undefined') {
        const nextPath = buildRoutePath(target, target === 'profile' ? profileTargetId : null);
        const currentPath = window.location.pathname || '/';
        if (currentPath !== nextPath || window.location.hash.startsWith('#/')) {
          window.history.pushState({ page: target }, '', nextPath);
        }
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [isGuildRegistered, profileTargetId, promptGuildGate]
  );

  const openProfilePage = useCallback(
    (discordId = null, sectionTab = 'overview') => {
      if (!isGuildRegistered) {
        promptGuildGate();
        return;
      }
      const cleanId = discordId ? String(discordId).trim() : null;
      const nextPath = buildRoutePath('profile', cleanId);
      setProfileTargetId(cleanId);
      setProfileSectionTab(sectionTab || 'overview');
      setActivePage('profile');
      if (typeof window !== 'undefined') {
        const currentPath = window.location.pathname || '/';
        if (currentPath !== nextPath || window.location.hash.startsWith('#/')) {
          window.history.pushState({ page: 'profile', profileId: cleanId }, '', nextPath);
        }
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [isGuildRegistered, promptGuildGate]
  );

  // Global Ctrl+K / Cmd+K shortcut for Command Palette
  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Auth helpers
  const loginWithDiscordOAuth = useCallback(() => {
    if (!isDiscordOAuthConfigured()) {
      notify('Discord OAuth2 Client ID belum dikonfigurasi.', 'error');
      return;
    }
    window.location.href = buildDiscordOAuthUrl();
  }, [notify]);

  const logout = useCallback(() => {
    setCurrentUser(null);
    saveSession(null);
    setChatDrawerOpen(false);
    setActiveChatTargetId(null);
    setChatThreads([]);
    setChatMessages([]);
    setLocallyClearedThreads({});
    threadsHydratedRef.current = false;
    seenThreadMsgAtRef.current.clear();
    setActivePage('home');
    if (typeof window !== 'undefined') {
      window.history.replaceState(null, '', '/');
    }
    notify('Disconnected Discord session.', 'info');
  }, [notify]);

  const resolvedBotStatus = useMemo(() => {
    const total = Number(botStatus.memberCount) || 0;
    const bots = Number(botStatus.botCount) || 0;
    const humans =
      typeof botStatus.humanCount === 'number'
        ? botStatus.humanCount
        : Math.max(0, total - bots);
    const activeWebUser = resolvedUser && !resolvedUser.isBot ? 1 : 0;
    const onlineCount = Math.max(Number(botStatus.onlineCount) || 0, activeWebUser);
    return {
      ...botStatus,
      humanCount: humans,
      botCount: bots,
      onlineCount,
    };
  }, [botStatus, resolvedUser]);

  // Sorted derived views (Combined, Chat, Voice)
  const normalizedLeaderboard = useMemo(
    () =>
      leaderboard.map((m) => {
        const chatXp = m.chatXp ?? Math.round((m.xp || 0) * 0.56);
        const voiceXp = m.voiceXp ?? Math.max(0, (m.xp || 0) - chatXp);
        const totalXp = m.xp ?? chatXp + voiceXp;
        const streakSummary = getLiveStreakSummary(m);
        return {
          ...m,
          discordId: String(m.discordId || m.id || '').trim(),
          chatXp,
          voiceXp,
          xp: totalXp,
          level: Math.max(1, Number(m.level) || computeLevelFromXp(totalXp)),
          streakDays: streakSummary.totalDays,
          streakCompact: streakSummary.compactLabel,
          streakLong: streakSummary.longLabel,
          streakBreakdown: {
            years: streakSummary.years,
            months: streakSummary.months,
            weeks: streakSummary.weeks,
            days: streakSummary.days,
          },
          bestStreakDays: streakSummary.bestTotalDays,
          bestStreakCompact: streakSummary.bestCompactLabel,
          streakCheckedInToday: streakSummary.checkedInToday,
          streakDayStatus: streakSummary.dayStatus,
          coins: m.coins ?? 250,
          reputation: clampReputation(m.reputation ?? 0),
          unlockedTitles: Array.isArray(m.unlockedTitles) ? m.unlockedTitles : [],
          equippedTitleId: m.equippedTitleId || '',
          unlockedFrames: Array.isArray(m.unlockedFrames) ? m.unlockedFrames : [],
          equippedFrameId: m.equippedFrameId || '',
          unlockedProfileBanners: Array.isArray(m.unlockedProfileBanners) ? m.unlockedProfileBanners : [],
          equippedProfileBannerId: m.equippedProfileBannerId || '',
          unlockedLeaderboardBanners: Array.isArray(m.unlockedLeaderboardBanners) ? m.unlockedLeaderboardBanners : [],
          equippedLeaderboardBannerId: m.equippedLeaderboardBannerId || '',
          unlockedNameEffects: Array.isArray(m.unlockedNameEffects) ? m.unlockedNameEffects : [],
          equippedNameEffectId: m.equippedNameEffectId || '',
          unlockedDrawerThemes: Array.isArray(m.unlockedDrawerThemes) ? m.unlockedDrawerThemes : [],
          equippedDrawerThemeId: m.equippedDrawerThemeId || '',
          xpBoostExpiresAt: m.xpBoostExpiresAt || '',
          xpBoostRate: m.xpBoostRate || null,
          lastCivicOfferingAt: m.lastCivicOfferingAt || '',
          shopCooldowns: m.shopCooldowns && typeof m.shopCooldowns === 'object' ? m.shopCooldowns : {},
        };
      }),
    [leaderboard]
  );

  const getTitleById = useCallback(
    (titleId) => titles.find((t) => t.id === titleId) || null,
    [titles]
  );

  const sortedLeaderboard = useMemo(
    () =>
      [...normalizedLeaderboard].sort(
        (a, b) =>
          (b.xp || 0) - (a.xp || 0) ||
          (b.messages || 0) - (a.messages || 0) ||
          (b.voiceMinutes || 0) - (a.voiceMinutes || 0) ||
          (TIER_ORDER[a.tier] || 5) - (TIER_ORDER[b.tier] || 5) ||
          String(a.displayName || '').localeCompare(String(b.displayName || ''))
      ),
    [normalizedLeaderboard]
  );

  const sortedChatLeaderboard = useMemo(
    () =>
      [...normalizedLeaderboard].sort(
        (a, b) =>
          (b.chatXp || 0) - (a.chatXp || 0) ||
          (b.messages || 0) - (a.messages || 0) ||
          (TIER_ORDER[a.tier] || 5) - (TIER_ORDER[b.tier] || 5) ||
          String(a.displayName || '').localeCompare(String(b.displayName || ''))
      ),
    [normalizedLeaderboard]
  );

  const sortedVoiceLeaderboard = useMemo(
    () =>
      [...normalizedLeaderboard].sort(
        (a, b) =>
          (b.voiceXp || 0) - (a.voiceXp || 0) ||
          (b.voiceMinutes || 0) - (a.voiceMinutes || 0) ||
          (TIER_ORDER[a.tier] || 5) - (TIER_ORDER[b.tier] || 5) ||
          String(a.displayName || '').localeCompare(String(b.displayName || ''))
      ),
    [normalizedLeaderboard]
  );

  const sortedLevelLeaderboard = useMemo(
    () =>
      [...normalizedLeaderboard].sort(
        (a, b) =>
          (b.level || 1) - (a.level || 1) ||
          (b.xp || 0) - (a.xp || 0) ||
          (b.streakDays || 0) - (a.streakDays || 0) ||
          (TIER_ORDER[a.tier] || 5) - (TIER_ORDER[b.tier] || 5) ||
          String(a.displayName || '').localeCompare(String(b.displayName || ''))
      ),
    [normalizedLeaderboard]
  );

  const getMemberStanding = useCallback(
    (discordId, username) => {
      const targetId = String(discordId || '').trim();
      const targetName = String(username || '').trim();
      const byId = (m) => targetId && (m.discordId === targetId || m.id === targetId);
      const byUsername = (m) => targetName && m.username === targetName;

      let combinedIdx = targetId ? sortedLeaderboard.findIndex(byId) : -1;
      let chatIdx = targetId ? sortedChatLeaderboard.findIndex(byId) : -1;
      let voiceIdx = targetId ? sortedVoiceLeaderboard.findIndex(byId) : -1;
      let levelIdx = targetId ? sortedLevelLeaderboard.findIndex(byId) : -1;

      if (combinedIdx < 0 && targetName) {
        combinedIdx = sortedLeaderboard.findIndex(byUsername);
        chatIdx = sortedChatLeaderboard.findIndex(byUsername);
        voiceIdx = sortedVoiceLeaderboard.findIndex(byUsername);
        levelIdx = sortedLevelLeaderboard.findIndex(byUsername);
      }

      const record = combinedIdx >= 0 ? sortedLeaderboard[combinedIdx] : null;
      return {
        record,
        combinedRank: combinedIdx >= 0 ? combinedIdx + 1 : null,
        chatRank: chatIdx >= 0 ? chatIdx + 1 : null,
        voiceRank: voiceIdx >= 0 ? voiceIdx + 1 : null,
        levelRank: levelIdx >= 0 ? levelIdx + 1 : null,
        totalTracked: sortedLeaderboard.length,
      };
    },
    [sortedLeaderboard, sortedChatLeaderboard, sortedVoiceLeaderboard, sortedLevelLeaderboard]
  );

  const sortedStaff = useMemo(
    () =>
      [...staff].sort((a, b) => {
        const tierDiff = (TIER_ORDER[a.tier] || 99) - (TIER_ORDER[b.tier] || 99);
        if (tierDiff !== 0) return tierDiff;
        return (a.order || 99) - (b.order || 99);
      }),
    [staff]
  );

  const sortedAnnouncements = useMemo(
    () =>
      [...announcements].sort((a, b) => {
        if (a.priority === 'pinned' && b.priority !== 'pinned') return -1;
        if (b.priority === 'pinned' && a.priority !== 'pinned') return 1;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      }),
    [announcements]
  );

  // Interactive member actions
  const toggleEventRsvp = useCallback(
    async (eventId) => {
      if (!isGuildRegistered) {
        promptGuildGate('Daftar Adventurer Guild terlebih dahulu untuk mengikuti RSVP Event.');
        return;
      }
      const handle = resolvedUser.username;
      const target = events.find((e) => e.id === eventId);
      if (!target) return;

      const currentAttendees = target.attendees || [];
      const alreadyJoined = currentAttendees.includes(handle);
      const nextAttendees = alreadyJoined
        ? currentAttendees.filter((u) => u !== handle)
        : [...currentAttendees, handle];

      const nextEvents = events.map((e) => (e.id === eventId ? { ...e, attendees: nextAttendees } : e));
      setEvents(nextEvents);
      persistAndBroadcast({ events: nextEvents });

      if (databaseEnabled) {
        await dbUpdateDoc('events', eventId, { attendees: nextAttendees });
      }
      notify(alreadyJoined ? `Removed RSVP from ${target.title}` : `Joined ${target.title}`, 'success');
    },
    [events, databaseEnabled, isGuildRegistered, notify, persistAndBroadcast, promptGuildGate, resolvedUser]
  );

  const toggleGalleryLike = useCallback(
    async (galleryId) => {
      if (!isGuildRegistered) {
        promptGuildGate('Daftar Adventurer Guild terlebih dahulu untuk berinteraksi dengan Galery.');
        return;
      }
      const actor = resolvedUser?.username || 'guest-browser';
      const target = gallery.find((g) => g.id === galleryId);
      if (!target) return;

      const likedBy = target.likedBy || [];
      const hasLiked = likedBy.includes(actor);
      const nextLikedBy = hasLiked ? likedBy.filter((u) => u !== actor) : [...likedBy, actor];
      const nextLikes = Math.max(0, (target.likes || 0) + (hasLiked ? -1 : 1));

      const nextGallery = gallery.map((g) =>
        g.id === galleryId ? { ...g, likes: nextLikes, likedBy: nextLikedBy } : g
      );
      setGallery(nextGallery);
      persistAndBroadcast({ gallery: nextGallery });

      if (databaseEnabled) {
        await dbUpdateDoc('gallery', galleryId, { likes: nextLikes, likedBy: nextLikedBy });
      }
    },
    [databaseEnabled, gallery, isGuildRegistered, persistAndBroadcast, promptGuildGate, resolvedUser]
  );

  const upsertGameConnection = useCallback(
    async (payload) => {
      if (!resolvedUser) {
        setAuthModalOpen(true);
        return;
      }
      const id = payload.id || `gc-${Date.now()}`;
      const isSolo = Boolean(payload.soloPlay);
      const isLfp = !isSolo && Boolean(payload.lookingForParty);
      const isLfg = !isSolo && Boolean(payload.lookingForGuild ?? payload.lookingForGroup);
      const cleanGame = String(payload.game || '').trim();
      const cleanUid = String(payload.uid || '').trim();
      const cleanRegion = String(payload.serverRegion || '').trim();
      const cleanIgn = String(payload.inGameUsername || '').trim();
      const cleanRank = String(payload.highRank || '').trim();
      const cleanMode = String(payload.gameMode || '').trim();
      const cleanChar = String(payload.highlightedChar || '').trim();
      const cleanServerIp = String(payload.serverIp || '').trim();
      const cleanEdition = String(payload.minecraftEdition || '').trim();
      const cleanVersion = String(payload.minecraftVersion || '').trim();
      const summaryRole =
        String(payload.roleOrMain || '').trim() ||
        cleanChar ||
        [cleanIgn, cleanRank, cleanMode].filter(Boolean).join(' · ') ||
        [cleanEdition, cleanVersion ? `v${cleanVersion}` : '', cleanMode].filter(Boolean).join(' · ');

      const record = {
        id,
        discordId: resolvedUser.discordId,
        username: resolvedUser.username,
        avatar: resolvedUser.avatar,
        tier: resolvedUser.tier || 'Mortal',
        hasGodRole: Boolean(resolvedUser.hasGodRole),
        category: payload.category || '',
        game: cleanGame,
        uid: cleanUid,
        serverRegion: cleanRegion || cleanEdition,
        inGameUsername: cleanIgn,
        highRank: cleanRank,
        gameMode: cleanMode,
        highlightedChar: cleanChar,
        serverIp: cleanServerIp,
        minecraftEdition: cleanEdition,
        minecraftVersion: cleanVersion,
        roleOrMain: summaryRole,
        lookingForParty: isLfp,
        lookingForGuild: isLfg,
        soloPlay: isSolo,
        lookingForGroup: isLfg,
        playPreference: payload.playPreference || '',
        note: String(payload.note || '').trim(),
        updatedAt: new Date().toISOString(),
      };

      const exists = gamesConnections.some((g) => g.id === id);
      const nextList = exists
        ? gamesConnections.map((g) => (g.id === id ? record : g))
        : [record, ...gamesConnections];

      setGamesConnections(nextList);
      persistAndBroadcast({ gamesConnections: nextList });

      if (databaseEnabled) {
        await dbSetDoc('gamesConnections', id, record);
      }
      notify(`Linked ${record.game} UID (${record.uid})`, 'success');
    },
    [resolvedUser, databaseEnabled, gamesConnections, notify, persistAndBroadcast]
  );

  const deleteGameConnection = useCallback(
    async (id) => {
      const nextList = gamesConnections.filter((g) => g.id !== id);
      setGamesConnections(nextList);
      persistAndBroadcast({ gamesConnections: nextList });
      if (databaseEnabled) {
        await dbDeleteDoc('gamesConnections', id);
      }
      notify('Removed game connection.', 'info');
    },
    [databaseEnabled, gamesConnections, notify, persistAndBroadcast]
  );

  // Admin Dashboard CRUD
  const dispatchBotOutboxSafe = useCallback(
    async (type, payload, label) => {
      try {
        await queueBotOutbox(type, payload);
        return true;
      } catch (err) {
        const msg = err?.message || `Gagal antrekan notifikasi ${label} ke Discord.`;
        setDatabaseError(msg);
        notify(`${label} tersimpan, namun auto-post Discord tertunda: ${msg}`, 'error');
        return false;
      }
    },
    [notify]
  );

  const persistEditedDocument = useCallback(
    async ({
      collectionName,
      outboxType,
      label,
      items,
      setItems,
      storageKey,
      id,
      patch,
      dispatchToDiscord = true,
    }) => {
      const target = items.find((item) => item.id === id);
      if (!target) {
        notify(`${label} tidak ditemukan untuk diedit.`, 'error');
        return false;
      }
      const prevImageUrl = String(target.imageUrl || '');
      const nextItem = { ...target, ...patch };
      const nextList = items.map((item) => (item.id === id ? nextItem : item));
      setItems(nextList);
      persistAndBroadcast({ [storageKey]: nextList });

      if (databaseEnabled) {
        try {
          await dbUpdateDoc(collectionName, id, patch);
          setDatabaseError(null);
        } catch (err) {
          setItems(items);
          const msg = err?.message || `Gagal memperbarui ${label} di server.`;
          setDatabaseError(msg);
          notify(`Gagal edit ${label}: ${msg}`, 'error');
          return false;
        }
        if (dispatchToDiscord) {
          const nextImg = String(patch.imageUrl ?? target.imageUrl ?? '');
          const imageChanged = nextImg !== prevImageUrl;
          const isUnchangedDataUrl = !imageChanged && nextImg.startsWith('data:');
          await dispatchBotOutboxSafe(
            outboxType,
            {
              ...nextItem,
              previousTitle: target.title || '',
              imageChanged,
              imageUrl: isUnchangedDataUrl ? '[uploaded-media-unchanged]' : nextImg,
            },
            `Edit ${label}`
          );
        }
      }
      notify(`${label} "${nextItem.title}" diperbarui.`, 'success');
      return true;
    },
    [databaseEnabled, dispatchBotOutboxSafe, notify, persistAndBroadcast]
  );

  const createEvent = useCallback(
    async (input, dispatchToDiscord = true) => {
      const id = `evt-${Date.now()}`;
      const cleanImageUrl = normalizeImageLinkInput(input.imageUrl);
      const newEvent = {
        id,
        title: input.title,
        description: input.description,
        game: input.game || 'Community Event',
        category: input.category || 'Tournament',
        startsAt: input.startsAt || new Date().toISOString(),
        location: input.location || `Discord ${input.channelName || '#events'}`,
        channelName: input.channelName || '#events',
        hostName: currentUser?.displayName || input.hostName || 'Amphoreus GOD',
        hostTier: currentUser?.tier || 'Titan',
        imageUrl:
          cleanImageUrl ||
          'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?auto=format&fit=crop&w=1400&q=80',
        hasCustomImage: Boolean(cleanImageUrl),
        maxParticipants: Number(input.maxParticipants) || 50,
        attendees: [],
        status: input.status || 'upcoming',
        reward: input.reward || 'Community Glory + XP',
        createdAt: new Date().toISOString(),
      };

      const prev = events;
      const next = [newEvent, ...events];
      setEvents(next);
      persistAndBroadcast({ events: next });

      if (databaseEnabled) {
        try {
          await dbSetDoc('events', id, newEvent);
          setDatabaseError(null);
        } catch (err) {
          setEvents(prev);
          const msg = err?.message || 'Gagal menyimpan Event ke server.';
          setDatabaseError(msg);
          notify(`Gagal menyimpan Event: ${msg}`, 'error');
          return false;
        }
        if (dispatchToDiscord) {
          await dispatchBotOutboxSafe('EVENT_CREATED', newEvent, 'Event');
        }
      }
      emitWebsiteNotification({
        category: 'event',
        scope: 'global',
        title: `Event Baru · ${newEvent.title}`,
        message: `${newEvent.game} di ${newEvent.channelName} (${newEvent.startsAt}).`,
        badgeText: newEvent.category || 'Event',
        linkPage: 'event',
      });
      notify(`Event "${newEvent.title}" published.`, 'success');
      return true;
    },
    [currentUser, dispatchBotOutboxSafe, emitWebsiteNotification, events, databaseEnabled, notify, persistAndBroadcast]
  );

  const updateEvent = useCallback(
    async (id, input, dispatchToDiscord = true) => {
      const target = events.find((e) => e.id === id);
      if (!target) {
        notify('Event tidak ditemukan untuk diedit.', 'error');
        return false;
      }
      const hasImageProp = Object.prototype.hasOwnProperty.call(input || {}, 'imageUrl');
      const cleanImageUrl = hasImageProp
        ? normalizeImageLinkInput(input.imageUrl)
        : String(target.imageUrl || '');
      const fallbackBanner =
        'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?auto=format&fit=crop&w=1400&q=80';
      const nextChannelName = String(input?.channelName ?? target.channelName ?? '#events').trim() || '#events';
      const patch = {
        title: String(input?.title ?? target.title ?? '').trim() || target.title,
        description: String(input?.description ?? target.description ?? ''),
        game: String(input?.game ?? target.game ?? 'Community Event').trim() || 'Community Event',
        category: input?.category || target.category || 'Tournament',
        startsAt: input?.startsAt || target.startsAt || new Date().toISOString(),
        channelName: nextChannelName,
        location: input?.location || `Discord ${nextChannelName}`,
        maxParticipants: Math.max(1, Number(input?.maxParticipants ?? target.maxParticipants) || 50),
        reward: String(input?.reward ?? target.reward ?? ''),
        status: input?.status || target.status || 'upcoming',
        imageUrl: cleanImageUrl || fallbackBanner,
        hasCustomImage: Boolean(cleanImageUrl && cleanImageUrl !== fallbackBanner),
        updatedAt: new Date().toISOString(),
        editedBy: currentUser?.displayName || target.hostName || 'Amphoreus GOD',
      };
      return persistEditedDocument({
        collectionName: 'events',
        outboxType: 'EVENT_UPDATED',
        label: 'Event',
        items: events,
        setItems: setEvents,
        storageKey: 'events',
        id,
        patch,
        dispatchToDiscord,
      });
    },
    [currentUser?.displayName, events, notify, persistEditedDocument]
  );

  const deleteEvent = useCallback(
    async (id) => {
      const prev = events;
      const next = events.filter((e) => e.id !== id);
      setEvents(next);
      persistAndBroadcast({ events: next });
      if (databaseEnabled) {
        try {
          await dbDeleteDoc('events', id);
          setDatabaseError(null);
        } catch (err) {
          setEvents(prev);
          const msg = err?.message || 'Gagal menghapus Event di server.';
          setDatabaseError(msg);
          notify(`Gagal menghapus Event: ${msg}`, 'error');
          return false;
        }
      }
      notify('Event removed.', 'info');
      return true;
    },
    [events, databaseEnabled, notify, persistAndBroadcast]
  );

  const createAgenda = useCallback(
    async (input, dispatchToDiscord = true) => {
      const id = `agd-${Date.now()}`;
      const cleanImageUrl = normalizeImageLinkInput(input.imageUrl);
      const newAgenda = {
        id,
        title: input.title,
        dayLabel: input.dayLabel || 'Upcoming',
        dateISO: input.dateISO || new Date().toISOString().slice(0, 10),
        timeRange: input.timeRange || '20:00 WIB',
        channelName: input.channelName || '#agora-voice',
        hostName: currentUser?.displayName || input.hostName || 'Olimpus Host',
        hostTier: currentUser?.tier || 'Olimpus',
        category: input.category || 'Community',
        description: input.description || '',
        imageUrl: cleanImageUrl || '',
        status: input.status || 'upcoming',
        createdAt: new Date().toISOString(),
      };
      const prev = agenda;
      const next = [...agenda, newAgenda];
      setAgenda(next);
      persistAndBroadcast({ agenda: next });

      if (databaseEnabled) {
        try {
          await dbSetDoc('agenda', id, newAgenda);
          setDatabaseError(null);
        } catch (err) {
          setAgenda(prev);
          const msg = err?.message || 'Gagal menyimpan Agenda ke server.';
          setDatabaseError(msg);
          notify(`Gagal menyimpan Agenda: ${msg}`, 'error');
          return false;
        }
        if (dispatchToDiscord) await dispatchBotOutboxSafe('AGENDA_CREATED', newAgenda, 'Agenda');
      }
      emitWebsiteNotification({
        category: 'agenda',
        scope: 'global',
        title: `Agenda Baru · ${newAgenda.title}`,
        message: `${newAgenda.dayLabel} (${newAgenda.dateISO}, ${newAgenda.timeRange}) di ${newAgenda.channelName}.`,
        badgeText: newAgenda.category || 'Agenda',
        linkPage: 'agenda',
      });
      notify(`Agenda "${newAgenda.title}" scheduled.`, 'success');
      return true;
    },
    [agenda, currentUser, dispatchBotOutboxSafe, emitWebsiteNotification, databaseEnabled, notify, persistAndBroadcast]
  );

  const updateAgenda = useCallback(
    async (id, input, dispatchToDiscord = true) => {
      const target = agenda.find((a) => a.id === id);
      if (!target) {
        notify('Agenda tidak ditemukan untuk diedit.', 'error');
        return false;
      }
      const hasImageProp = Object.prototype.hasOwnProperty.call(input || {}, 'imageUrl');
      const cleanImageUrl = hasImageProp
        ? normalizeImageLinkInput(input.imageUrl)
        : String(target.imageUrl || '');
      const patch = {
        title: String(input?.title ?? target.title ?? '').trim() || target.title,
        dayLabel: String(input?.dayLabel ?? target.dayLabel ?? 'Upcoming').trim() || 'Upcoming',
        dateISO: String(input?.dateISO ?? target.dateISO ?? new Date().toISOString().slice(0, 10)),
        timeRange: String(input?.timeRange ?? target.timeRange ?? '20:00 WIB').trim() || '20:00 WIB',
        channelName: String(input?.channelName ?? target.channelName ?? '#agora-voice').trim() || '#agora-voice',
        category: input?.category || target.category || 'Community',
        description: String(input?.description ?? target.description ?? ''),
        status: input?.status || target.status || 'upcoming',
        imageUrl: cleanImageUrl || '',
        updatedAt: new Date().toISOString(),
        editedBy: currentUser?.displayName || target.hostName || 'Olimpus Host',
      };
      return persistEditedDocument({
        collectionName: 'agenda',
        outboxType: 'AGENDA_UPDATED',
        label: 'Agenda',
        items: agenda,
        setItems: setAgenda,
        storageKey: 'agenda',
        id,
        patch,
        dispatchToDiscord,
      });
    },
    [agenda, currentUser?.displayName, notify, persistEditedDocument]
  );

  const deleteAgenda = useCallback(
    async (id) => {
      const prev = agenda;
      const next = agenda.filter((a) => a.id !== id);
      setAgenda(next);
      persistAndBroadcast({ agenda: next });
      if (databaseEnabled) {
        try {
          await dbDeleteDoc('agenda', id);
          setDatabaseError(null);
        } catch (err) {
          setAgenda(prev);
          const msg = err?.message || 'Gagal menghapus Agenda di server.';
          setDatabaseError(msg);
          notify(`Gagal menghapus Agenda: ${msg}`, 'error');
          return false;
        }
      }
      notify('Agenda entry removed.', 'info');
      return true;
    },
    [agenda, databaseEnabled, notify, persistAndBroadcast]
  );

  const createAnnouncement = useCallback(
    async (input, dispatchToDiscord = true) => {
      const id = `ann-${Date.now()}`;
      const cleanImageUrl = normalizeImageLinkInput(input.imageUrl);
      const retention = buildExpiryMetadata();
      const mentionTarget =
        String(input.mentionTarget || botConfig.announcementMentionTarget || 'everyone').trim() || 'everyone';
      const cleanedTags = input.tags
        ? String(input.tags)
            .split(',')
            .map((t) => t.trim().replace(/^#+/, ''))
            .filter(Boolean)
        : ['Realm'];
      const item = {
        id,
        title: input.title,
        body: input.body,
        category: input.category || 'Decree',
        priority: input.priority || 'normal',
        mentionTarget,
        imageUrl: cleanImageUrl || '',
        authorName: currentUser?.displayName || 'Primodial Council',
        authorTier: currentUser?.tier || 'Primodial',
        authorAvatar:
          currentUser?.avatar ||
          'https://api.dicebear.com/9.x/notionists/svg?seed=AmphoreusCouncil&backgroundColor=1e1b16',
        tags: cleanedTags.length > 0 ? cleanedTags : ['Realm'],
        ...retention,
      };
      const prev = announcements;
      const next = [item, ...announcements];
      setAnnouncements(next);
      persistAndBroadcast({ announcements: next });

      if (databaseEnabled) {
        try {
          await dbSetDoc('announcements', id, item);
          setDatabaseError(null);
        } catch (err) {
          setAnnouncements(prev);
          const msg = err?.message || 'Gagal menyimpan Annocement ke server.';
          setDatabaseError(msg);
          notify(`Gagal menyimpan Annocement: ${msg}`, 'error');
          return false;
        }
        if (dispatchToDiscord) await dispatchBotOutboxSafe('ANNOUNCEMENT_CREATED', item, 'Annocement');
      }
      emitWebsiteNotification({
        category: 'announcement',
        scope: 'global',
        title: `Annocement Baru · ${item.title}`,
        message: String(item.body || '').replace(/\s+/g, ' ').trim().slice(0, 180),
        badgeText: item.priority === 'pinned' ? 'Pinned' : item.category || 'Decree',
        linkPage: 'annocement',
      });
      notify(`Announcement "${item.title}" posted.`, 'success');
      return true;
    },
    [announcements, botConfig.announcementMentionTarget, currentUser, dispatchBotOutboxSafe, emitWebsiteNotification, databaseEnabled, notify, persistAndBroadcast]
  );

  const updateAnnouncement = useCallback(
    async (id, input, dispatchToDiscord = true) => {
      const target = announcements.find((a) => a.id === id);
      if (!target) {
        notify('Annocement tidak ditemukan untuk diedit.', 'error');
        return false;
      }
      const hasImageProp = Object.prototype.hasOwnProperty.call(input || {}, 'imageUrl');
      const cleanImageUrl = hasImageProp
        ? normalizeImageLinkInput(input.imageUrl)
        : String(target.imageUrl || '');
      const prevImageUrl = String(target.imageUrl || '');
      const imageChanged = cleanImageUrl !== prevImageUrl;

      const mentionTarget =
        String(
          (input?.mentionTarget !== undefined
            ? input.mentionTarget
            : target.mentionTarget || botConfig.announcementMentionTarget || 'everyone') || 'everyone'
        ).trim() || 'everyone';

      const cleanedTags =
        input?.tags !== undefined
          ? String(input.tags)
              .split(',')
              .map((t) => t.trim().replace(/^#+/, ''))
              .filter(Boolean)
          : Array.isArray(target.tags)
            ? target.tags
            : ['Realm'];

      const updatedAt = new Date().toISOString();
      const patch = {
        title: String(input?.title ?? target.title ?? '').trim() || target.title,
        body: String(input?.body ?? target.body ?? ''),
        category: input?.category || target.category || 'Decree',
        priority: input?.priority || target.priority || 'normal',
        mentionTarget,
        imageUrl: cleanImageUrl || '',
        tags: cleanedTags.length > 0 ? cleanedTags : ['Realm'],
        updatedAt,
        editedBy: currentUser?.displayName || target.authorName || 'Primodial Council',
      };

      const prev = announcements;
      const updatedItem = { ...target, ...patch };
      const next = announcements.map((a) => (a.id === id ? updatedItem : a));
      setAnnouncements(next);
      persistAndBroadcast({ announcements: next });

      if (databaseEnabled) {
        try {
          await dbUpdateDoc('announcements', id, patch);
          setDatabaseError(null);
        } catch (err) {
          setAnnouncements(prev);
          const msg = err?.message || 'Gagal memperbarui Annocement di server.';
          setDatabaseError(msg);
          notify(`Gagal edit Annocement: ${msg}`, 'error');
          return false;
        }
        if (dispatchToDiscord) {
          const isUnchangedDataUrl = !imageChanged && String(cleanImageUrl).startsWith('data:');
          await dispatchBotOutboxSafe(
            'ANNOUNCEMENT_UPDATED',
            {
              ...updatedItem,
              previousTitle: target.title || '',
              imageChanged,
              imageUrl: isUnchangedDataUrl ? '[uploaded-media-unchanged]' : cleanImageUrl || '',
            },
            'Edit Annocement'
          );
        }
      }
      notify(`Announcement "${patch.title}" diperbarui.`, 'success');
      return true;
    },
    [announcements, botConfig.announcementMentionTarget, currentUser, dispatchBotOutboxSafe, databaseEnabled, notify, persistAndBroadcast]
  );

  const togglePinAnnouncement = useCallback(
    async (id, dispatchToDiscord = true) => {
      const target = announcements.find((a) => a.id === id);
      if (!target) return;
      const prev = announcements;
      const priority = target.priority === 'pinned' ? 'normal' : 'pinned';
      const updatedAt = new Date().toISOString();
      const updatedItem = { ...target, priority, updatedAt };
      const next = announcements.map((a) => (a.id === id ? updatedItem : a));
      setAnnouncements(next);
      persistAndBroadcast({ announcements: next });
      if (databaseEnabled) {
        try {
          await dbUpdateDoc('announcements', id, { priority, updatedAt });
          setDatabaseError(null);
        } catch (err) {
          setAnnouncements(prev);
          const msg = err?.message || 'Gagal memperbarui status Pin di server.';
          setDatabaseError(msg);
          notify(`Gagal update Pin: ${msg}`, 'error');
          return;
        }
        if (dispatchToDiscord) {
          await dispatchBotOutboxSafe(
            'ANNOUNCEMENT_UPDATED',
            {
              ...updatedItem,
              previousTitle: target.title || '',
              imageChanged: false,
              imageUrl: String(target.imageUrl || '').startsWith('data:')
                ? '[uploaded-media-unchanged]'
                : target.imageUrl || '',
            },
            'Pin Annocement'
          );
        }
      }
    },
    [announcements, databaseEnabled, dispatchBotOutboxSafe, notify, persistAndBroadcast]
  );

  const deleteAnnouncement = useCallback(
    async (id) => {
      const prev = announcements;
      const next = announcements.filter((a) => a.id !== id);
      setAnnouncements(next);
      persistAndBroadcast({ announcements: next });
      if (databaseEnabled) {
        try {
          await dbDeleteDoc('announcements', id);
          setDatabaseError(null);
        } catch (err) {
          setAnnouncements(prev);
          const msg = err?.message || 'Gagal menghapus Annocement di server.';
          setDatabaseError(msg);
          notify(`Gagal menghapus Annocement: ${msg}`, 'error');
          return false;
        }
      }
      notify('Announcement deleted.', 'info');
      return true;
    },
    [announcements, databaseEnabled, notify, persistAndBroadcast]
  );

  const canEditGalleryItem = useCallback(
    (plate) => isGalleryItemPoster(plate, resolvedUser),
    [resolvedUser]
  );

  const createGalleryItem = useCallback(
    async (input, dispatchToDiscord = true) => {
      const cleanImageUrl = normalizeImageLinkInput(input.imageUrl);
      if (!cleanImageUrl) {
        notify('Gambar Galery wajib diisi (tempel link atau upload/drop file).', 'error');
        return false;
      }
      const id = `gal-${Date.now()}`;
      const posterUser = resolvedUser || currentUser;
      const item = {
        id,
        title: input.title,
        caption: input.caption || '',
        imageUrl: cleanImageUrl,
        category: input.category || 'Fanart',
        artistName: input.artistName || posterUser?.displayName || 'Community Creator',
        artistHandle: input.artistHandle || `@${posterUser?.username || 'wanderer'}`,
        artistDiscordId: posterUser?.discordId || '',
        artistTier: posterUser?.tier || 'Olimpus',
        likes: 0,
        likedBy: [],
        createdAt: new Date().toISOString(),
      };
      const prev = gallery;
      const next = [item, ...gallery];
      setGallery(next);
      persistAndBroadcast({ gallery: next });

      if (databaseEnabled) {
        try {
          await dbSetDoc('gallery', id, item);
          setDatabaseError(null);
        } catch (err) {
          setGallery(prev);
          const msg = err?.message || 'Gagal menyimpan item Galery ke server.';
          setDatabaseError(msg);
          notify(`Gagal menyimpan Galery: ${msg}`, 'error');
          return false;
        }
        if (dispatchToDiscord) await dispatchBotOutboxSafe('GALLERY_CREATED', item, 'Galery');
      }
      emitWebsiteNotification({
        category: 'gallery',
        scope: 'global',
        title: `Karya Galery Baru · ${item.title}`,
        message: item.caption ? String(item.caption).slice(0, 160) : `Dipublikasikan oleh ${item.artistName}.`,
        badgeText: item.category || 'Galery',
        linkPage: 'galery',
      });
      notify(`Added "${item.title}" to Galery.`, 'success');
      return true;
    },
    [currentUser, resolvedUser, dispatchBotOutboxSafe, emitWebsiteNotification, databaseEnabled, gallery, notify, persistAndBroadcast]
  );

  const updateGalleryItem = useCallback(
    async (id, input, dispatchToDiscord = true) => {
      const target = gallery.find((g) => g.id === id);
      if (!target) {
        notify('Karya Galery tidak ditemukan untuk diedit.', 'error');
        return false;
      }
      if (!resolvedUser) {
        setAuthModalOpen(true);
        return false;
      }
      if (!isGalleryItemPoster(target, resolvedUser)) {
        notify('Hanya pemosting asli karya Galery ini yang dapat mengeditnya.', 'error');
        return false;
      }
      const hasImageProp = Object.prototype.hasOwnProperty.call(input || {}, 'imageUrl');
      const cleanImageUrl = hasImageProp
        ? normalizeImageLinkInput(input.imageUrl)
        : String(target.imageUrl || '');
      if (!cleanImageUrl) {
        notify('Gambar Galery wajib diisi (tempel link atau upload/drop file).', 'error');
        return false;
      }
      const patch = {
        title: String(input?.title ?? target.title ?? '').trim() || target.title,
        caption: String(input?.caption ?? target.caption ?? ''),
        imageUrl: cleanImageUrl,
        category: input?.category || target.category || 'Fanart',
        artistName: String(input?.artistName ?? target.artistName ?? 'Community Creator').trim() || 'Community Creator',
        ...(target.artistDiscordId ? {} : { artistDiscordId: resolvedUser.discordId }),
        updatedAt: new Date().toISOString(),
        editedBy: resolvedUser.displayName || target.artistName || 'Community Creator',
      };
      return persistEditedDocument({
        collectionName: 'gallery',
        outboxType: 'GALLERY_UPDATED',
        label: 'Galery',
        items: gallery,
        setItems: setGallery,
        storageKey: 'gallery',
        id,
        patch,
        dispatchToDiscord,
      });
    },
    [gallery, notify, persistEditedDocument, resolvedUser]
  );

  const deleteGalleryItem = useCallback(
    async (id) => {
      const prev = gallery;
      const next = gallery.filter((g) => g.id !== id);
      setGallery(next);
      persistAndBroadcast({ gallery: next });
      if (databaseEnabled) {
        try {
          await dbDeleteDoc('gallery', id);
          setDatabaseError(null);
        } catch (err) {
          setGallery(prev);
          const msg = err?.message || 'Gagal menghapus item Galery di server.';
          setDatabaseError(msg);
          notify(`Gagal menghapus Galery: ${msg}`, 'error');
          return false;
        }
      }
      notify('Removed item from Galery.', 'info');
      return true;
    },
    [databaseEnabled, gallery, notify, persistAndBroadcast]
  );

  const upsertStaffMember = useCallback(
    async (input) => {
      const rawInputId = String(input.discordId || input.id || '').trim();
      const rawHandle = String(input.handle || '').replace(/^@/, '').trim().toLowerCase();
      const dirMatch =
        (/^\d{17,22}$/.test(rawInputId)
          ? leaderboard.find((m) => m.discordId === rawInputId || m.id === rawInputId) ||
            staff.find((s) => s.discordId === rawInputId || s.id === rawInputId)
          : null) ||
        (rawHandle
          ? leaderboard.find((m) => String(m.username || '').toLowerCase() === rawHandle) ||
            staff.find((s) => String(s.handle || '').replace(/^@/, '').toLowerCase() === rawHandle)
          : null);

      const resolvedDiscordId = /^\d{17,22}$/.test(rawInputId)
        ? rawInputId
        : /^\d{17,22}$/.test(String(dirMatch?.discordId || dirMatch?.id || ''))
          ? String(dirMatch.discordId || dirMatch.id)
          : '';

      if (!resolvedDiscordId) {
        notify('Pilih Member atau masukkan Discord User ID valid (17-22 digit) agar tersimpan otomatis.', 'error');
        return false;
      }

      const prevStaff = staff.find((s) => s.discordId === resolvedDiscordId || s.id === resolvedDiscordId);
      const tier = input.tier || prevStaff?.tier || 'Demigod';
      const cleanName =
        String(input.name || '').trim() ||
        dirMatch?.displayName ||
        prevStaff?.name ||
        'GOD Steward';
      const cleanHandleRaw =
        String(input.handle || '').replace(/^@/, '').trim() ||
        dirMatch?.username ||
        String(prevStaff?.handle || '').replace(/^@/, '').trim() ||
        cleanName.toLowerCase().replace(/[^a-z0-9_]+/g, '');

      const member = {
        id: resolvedDiscordId,
        discordId: resolvedDiscordId,
        name: cleanName,
        handle: `@${cleanHandleRaw}`,
        avatar:
          input.avatar ||
          prevStaff?.avatar ||
          dirMatch?.avatar ||
          `https://cdn.discordapp.com/embed/avatars/0.png`,
        tier,
        hasGodRole: true,
        manualAppoint: true,
        title: String(input.title || '').trim() || prevStaff?.title || `${tier} · Discord GOD`,
        domain: String(input.domain || '').trim() || prevStaff?.domain || 'Amphoreus Universe',
        loreQuote: String(input.loreQuote || '').trim() || prevStaff?.loreQuote || 'In service of the Amphoreus firmament.',
        status: input.status || prevStaff?.status || 'online',
        responsibilities: Array.isArray(input.responsibilities)
          ? input.responsibilities
          : String(input.responsibilities || '').trim()
            ? String(input.responsibilities)
                .split(',')
                .map((r) => r.trim())
                .filter(Boolean)
            : Array.isArray(prevStaff?.responsibilities)
              ? prevStaff.responsibilities
              : [],
        joinedAt: input.joinedAt || prevStaff?.joinedAt || dirMatch?.joinedGuildAt || new Date().toISOString(),
        order: TIER_ORDER[tier] || Number(input.order) || 10,
      };
      const prevStaffList = staff;
      const exists = staff.some((s) => s.id === resolvedDiscordId || s.discordId === resolvedDiscordId);
      const prevTierForNotice = prevStaff?.tier || dirMatch?.tier || 'Mortal';
      const next = exists
        ? staff.map((s) => (s.id === resolvedDiscordId || s.discordId === resolvedDiscordId ? member : s))
        : [...staff, member];
      setStaff(next);
      persistAndBroadcast({ staff: next });

      if (databaseEnabled) {
        try {
          await dbSetDoc('staff', resolvedDiscordId, member);
          await dbSetDoc('leaderboard', resolvedDiscordId, {
            discordId: resolvedDiscordId,
            tier,
            hasGodRole: true,
            staffTitle: member.title,
            updatedAt: new Date().toISOString(),
          });
          setDatabaseError(null);
          if (
            botConfigRef.current?.tierUpNotifyEnabled !== false &&
            (TIER_ORDER[tier] || 5) < (TIER_ORDER[prevTierForNotice] || 5)
          ) {
            queueBotOutbox('TIER_UP_NOTIFY', {
              discordId: resolvedDiscordId,
              username: cleanHandleRaw,
              displayName: member.name,
              avatar: member.avatar,
              tierKind: 'GOD Hierarchy Tier',
              oldTier: prevTierForNotice,
              newTier: tier,
              note: member.title,
            }).catch(() => {});
          }
        } catch (err) {
          setStaff(prevStaffList);
          const msg = err?.message || 'Gagal menyimpan data GOD ke server.';
          setDatabaseError(msg);
          notify(`Gagal menyimpan GOD Roster: ${msg}`, 'error');
          return false;
        }
      }
      notify(`Updated GOD roster: ${member.name} (${member.tier})`, 'success');
      return true;
    },
    [databaseEnabled, leaderboard, notify, persistAndBroadcast, staff]
  );

  const deleteStaffMember = useCallback(
    async (id) => {
      const prev = staff;
      const next = staff.filter((s) => s.id !== id && s.discordId !== id);
      setStaff(next);
      persistAndBroadcast({ staff: next });
      if (databaseEnabled) {
        try {
          await dbDeleteDoc('staff', id);
          setDatabaseError(null);
        } catch (err) {
          setStaff(prev);
          const msg = err?.message || 'Gagal menghapus GOD di server.';
          setDatabaseError(msg);
          notify(`Gagal menghapus GOD: ${msg}`, 'error');
          return false;
        }
      }
      notify('Removed GOD member from roster.', 'info');
      return true;
    },
    [databaseEnabled, notify, persistAndBroadcast, staff]
  );

  const grantLeaderboardXp = useCallback(
    async (discordId, deltaXp, source = 'both') => {
      const target = leaderboard.find((m) => m.discordId === discordId || m.id === discordId);
      if (!target) return false;
      const prevList = leaderboard;
      const curChat = target.chatXp ?? Math.round((target.xp || 0) * 0.56);
      const curVoice = target.voiceXp ?? Math.max(0, (target.xp || 0) - curChat);
      const delta = Number(deltaXp);
      const nextChat = source === 'chat' ? Math.max(0, curChat + delta) : source === 'both' ? Math.max(0, curChat + Math.round(delta / 2)) : curChat;
      const nextVoice = source === 'voice' ? Math.max(0, curVoice + delta) : source === 'both' ? Math.max(0, curVoice + Math.round(delta / 2)) : curVoice;
      const nextXp = nextChat + nextVoice;
      const nextLevel = computeLevelFromXp(nextXp);
      const updated = {
        ...target,
        chatXp: nextChat,
        voiceXp: nextVoice,
        xp: nextXp,
        level: nextLevel,
        updatedAt: new Date().toISOString(),
      };
      const nextList = leaderboard.map((m) => (m.id === target.id ? updated : m));
      setLeaderboard(nextList);
      persistAndBroadcast({ leaderboard: nextList });

      if (databaseEnabled) {
        try {
          await dbSetDoc('leaderboard', target.id || target.discordId, {
            discordId: target.discordId || target.id,
            chatXp: nextChat,
            voiceXp: nextVoice,
            xp: nextXp,
            level: nextLevel,
            updatedAt: updated.updatedAt,
          });
          setDatabaseError(null);
          const oldLevel = target.level || computeLevelFromXp(target.xp || 0);
          if (
            botConfigRef.current?.levelUpNotifyEnabled !== false &&
            nextLevel > oldLevel &&
            /^\d{17,22}$/.test(String(target.discordId || target.id || ''))
          ) {
            queueBotOutbox('LEVEL_UP_NOTIFY', {
              discordId: target.discordId || target.id,
              username: target.username,
              displayName: target.displayName,
              avatar: target.avatar,
              oldLevel,
              newLevel: nextLevel,
              totalXp: nextXp,
              source: 'Admin Leaderboard XP',
            }).catch(() => {});
          }
        } catch (err) {
          setLeaderboard(prevList);
          const msg = err?.message || 'Gagal memperbarui XP di server.';
          setDatabaseError(msg);
          notify(`Gagal update XP: ${msg}`, 'error');
          return false;
        }
      }
      const oldLevel = target.level || computeLevelFromXp(target.xp || 0);
      if (nextLevel > oldLevel) {
        emitWebsiteNotification({
          category: 'level',
          scope: 'user',
          targetDiscordId: target.discordId || target.id,
          title: `Naik Level · LV.${nextLevel}`,
          message: `Selamat! Level Anda meningkat dari LV.${oldLevel} menjadi LV.${nextLevel} (${nextXp.toLocaleString()} XP).`,
          badgeText: `LV.${nextLevel}`,
          linkPage: 'profile',
          linkTargetId: target.discordId || target.id,
        });
      }
      notify(`${delta >= 0 ? '+' : ''}${delta} XP applied to ${target.displayName}`, 'success');
      return true;
    },
    [databaseEnabled, emitWebsiteNotification, leaderboard, notify, persistAndBroadcast]
  );

  const mutateLeaderboardRecord = useCallback(
    async (discordId, mutatorFn, fallbackUser = null) => {
      const existing = leaderboard.find((m) => m.discordId === discordId || m.id === discordId);
      const base = existing || {
        id: discordId,
        discordId,
        username: fallbackUser?.username || resolvedUser?.username || `citizen_${discordId.slice(-4)}`,
        displayName: fallbackUser?.displayName || resolvedUser?.displayName || 'Member',
        avatar:
          fallbackUser?.avatar ||
          resolvedUser?.avatar ||
          `https://api.dicebear.com/9.x/glass/svg?seed=${encodeURIComponent(discordId)}`,
        tier: fallbackUser?.tier || resolvedUser?.tier || 'Mortal',
        chatXp: 0,
        voiceXp: 0,
        xp: 0,
        level: 1,
        messages: 0,
        voiceMinutes: 0,
        streakDays: 0,
        coins: 250,
        reputation: 0,
        unlockedTitles: [],
        equippedTitleId: '',
        favoriteGame: 'Amphoreus',
        bio: 'Member aktif di komunitas Discord Amphoreus Universe.',
      };

      const patch = mutatorFn(base) || {};
      const nextChat = patch.chatXp ?? base.chatXp ?? Math.round((base.xp || 0) * 0.56);
      const nextVoice = patch.voiceXp ?? base.voiceXp ?? Math.max(0, (base.xp || 0) - nextChat);
      const nextXp = patch.xp ?? nextChat + nextVoice;
      const updated = {
        ...base,
        ...patch,
        chatXp: nextChat,
        voiceXp: nextVoice,
        xp: nextXp,
        level: computeLevelFromXp(nextXp),
        reputation: clampReputation(patch.reputation ?? base.reputation ?? 0),
        coins: Math.max(0, Math.round(patch.coins ?? base.coins ?? 250)),
        unlockedTitles: Array.isArray(patch.unlockedTitles)
          ? patch.unlockedTitles
          : Array.isArray(base.unlockedTitles)
            ? base.unlockedTitles
            : [],
        unlockedFrames: Array.isArray(patch.unlockedFrames)
          ? patch.unlockedFrames
          : Array.isArray(base.unlockedFrames)
            ? base.unlockedFrames
            : [],
        unlockedDrawerThemes: Array.isArray(patch.unlockedDrawerThemes)
          ? patch.unlockedDrawerThemes
          : Array.isArray(base.unlockedDrawerThemes)
            ? base.unlockedDrawerThemes
            : [],
        updatedAt: new Date().toISOString(),
      };

      const prevList = leaderboard;
      const nextList = existing
        ? leaderboard.map((m) => (m.id === existing.id ? updated : m))
        : [...leaderboard, updated];
      setLeaderboard(nextList);
      persistAndBroadcast({ leaderboard: nextList });

      if (databaseEnabled) {
        try {
          await dbSetDoc('leaderboard', updated.id || discordId, updated);
          setDatabaseError(null);
          if (existing && /^\d{17,22}$/.test(String(updated.discordId || discordId || ''))) {
            const prevLvl = existing.level || computeLevelFromXp(existing.xp || 0);
            if (updated.level > prevLvl) {
              emitWebsiteNotification({
                category: 'level',
                scope: 'user',
                targetDiscordId: updated.discordId || discordId,
                title: `Naik Level · LV.${updated.level}`,
                message: `Selamat! Level Anda meningkat dari LV.${prevLvl} ke LV.${updated.level} (Total ${updated.xp.toLocaleString()} XP).`,
                badgeText: `LV.${updated.level}`,
                linkPage: 'profile',
                linkTargetId: updated.discordId || discordId,
              });
              if (botConfigRef.current?.levelUpNotifyEnabled !== false) {
                queueBotOutbox('LEVEL_UP_NOTIFY', {
                  discordId: updated.discordId || discordId,
                  username: updated.username,
                  displayName: updated.displayName,
                  avatar: updated.avatar,
                  oldLevel: prevLvl,
                  newLevel: updated.level,
                  totalXp: updated.xp,
                  source: 'Quest & Activity Progression',
                }).catch(() => {});
              }
            }
            const oldRepMeta = getReputationMeta(existing.reputation ?? 0);
            const nextRepMeta = getReputationMeta(updated.reputation ?? 0);
            if (
              updated.reputation > (existing.reputation ?? 0) &&
              nextRepMeta.id !== oldRepMeta.id &&
              nextRepMeta.min > oldRepMeta.min
            ) {
              emitWebsiteNotification({
                category: 'reputation',
                scope: 'user',
                targetDiscordId: updated.discordId || discordId,
                title: `Tingkatan Reputasi Naik · ${nextRepMeta.label}`,
                message: `Reputasi Anda naik dari ${oldRepMeta.label} menjadi ${nextRepMeta.label} (${updated.reputation >= 0 ? `+${updated.reputation}` : updated.reputation} Rep).`,
                badgeText: nextRepMeta.label,
                linkPage: 'guild',
              });
              if (botConfigRef.current?.tierUpNotifyEnabled !== false) {
                queueBotOutbox('TIER_UP_NOTIFY', {
                  discordId: updated.discordId || discordId,
                  username: updated.username,
                  displayName: updated.displayName,
                  avatar: updated.avatar,
                  tierKind: 'Reputation Tier',
                  oldTier: oldRepMeta.label,
                  newTier: nextRepMeta.label,
                  note: 'Pencapaian reputasi komunitas Amphoreus',
                }).catch(() => {});
              }
            }
          }
        } catch (err) {
          setLeaderboard(prevList);
          const msg = err?.message || 'Gagal menyimpan data member ke server.';
          setDatabaseError(msg);
          notify(`Gagal menyimpan ke server: ${msg}`, 'error');
          throw err;
        }
      }
      return updated;
    },
    [databaseEnabled, emitWebsiteNotification, leaderboard, notify, persistAndBroadcast, resolvedUser]
  );

  const updateMemberProfile = useCallback(
    async (discordId, patch) => {
      await mutateLeaderboardRecord(discordId, () => patch, resolvedUser);
      notify('Profile details updated.', 'success');
    },
    [mutateLeaderboardRecord, notify, resolvedUser]
  );

  // ---------------- Title System Actions (GOD & Member) ----------------
  const buildNormalizedTitle = useCallback(
    (input, titleId, existing = null) => {
      const cleanName = String(input?.name ?? existing?.name ?? '').trim();
      const rawDesc = input?.description ?? existing?.description ?? '';
      return {
        id: titleId,
        name: cleanName,
        description: String(rawDesc).trim() || 'Dianugerahkan oleh Dewan GOD Amphoreus.',
        rarity: input?.rarity || existing?.rarity || 'Oathbound',
        category: input?.category || existing?.category || 'GOD Decree',
        iconKey: input?.iconKey || existing?.iconKey || 'Award',
        minReputation: Number(input?.minReputation ?? existing?.minReputation) || 0,
        coinPrice: Math.max(0, Math.round(Number(input?.coinPrice ?? existing?.coinPrice) || 0)),
        createdBy: existing?.createdBy || resolvedUser?.displayName || 'GOD Council',
        createdAt: existing?.createdAt || new Date().toISOString(),
      };
    },
    [resolvedUser?.displayName]
  );

  const createTitle = useCallback(
    async (input) => {
      const cleanName = String(input.name || '').trim();
      if (!cleanName) return null;
      const safeSlug = cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'custom';
      const id = `ttl-${safeSlug}-${Date.now().toString(36).slice(-4)}`;
      const item = buildNormalizedTitle(input, id);
      const next = [item, ...titles];
      setTitles(next);
      persistAndBroadcast({ titles: next });
      if (databaseEnabled) {
        try {
          await dbSetDoc('titles', id, item);
          setDatabaseError(null);
        } catch (err) {
          setTitles(titles);
          const msg = err?.message || 'Gagal menyimpan Title ke server.';
          setDatabaseError(msg);
          notify(`Gagal membuat Title: ${msg}`, 'error');
          return null;
        }
      }
      notify(`Title "${item.name}" berhasil dibuat oleh ${item.createdBy}.`, 'success');
      return item;
    },
    [buildNormalizedTitle, databaseEnabled, notify, persistAndBroadcast, titles]
  );

  const updateTitle = useCallback(
    async (titleId, input) => {
      const target = titles.find((t) => t.id === titleId);
      if (!target) {
        notify('Title tidak ditemukan untuk diedit.', 'error');
        return false;
      }
      const cleanName = String(input?.name || '').trim();
      if (!cleanName) {
        notify('Nama Title tidak boleh kosong.', 'error');
        return false;
      }
      const nextItem = {
        ...buildNormalizedTitle(input, titleId, target),
        updatedAt: new Date().toISOString(),
        editedBy: resolvedUser?.displayName || 'GOD Council',
      };
      const prev = titles;
      const next = titles.map((t) => (t.id === titleId ? nextItem : t));
      setTitles(next);
      persistAndBroadcast({ titles: next });
      if (databaseEnabled) {
        try {
          await dbUpdateDoc('titles', titleId, nextItem);
          setDatabaseError(null);
        } catch (err) {
          setTitles(prev);
          const msg = err?.message || 'Gagal memperbarui Title di server.';
          setDatabaseError(msg);
          notify(`Gagal edit Title: ${msg}`, 'error');
          return false;
        }
      }
      notify(`Title "${nextItem.name}" berhasil diperbarui.`, 'success');
      return true;
    },
    [buildNormalizedTitle, databaseEnabled, notify, persistAndBroadcast, resolvedUser?.displayName, titles]
  );

  const deleteTitle = useCallback(
    async (titleId) => {
      const prev = titles;
      const next = titles.filter((t) => t.id !== titleId);
      setTitles(next);
      persistAndBroadcast({ titles: next });
      if (databaseEnabled) {
        try {
          await dbDeleteDoc('titles', titleId);
          setDatabaseError(null);
        } catch (err) {
          setTitles(prev);
          const msg = err?.message || 'Gagal menghapus Title di server.';
          setDatabaseError(msg);
          notify(`Gagal menghapus Title: ${msg}`, 'error');
          return false;
        }
      }
      notify('Title dihapus dari katalog Dewan.', 'info');
      return true;
    },
    [databaseEnabled, notify, persistAndBroadcast, titles]
  );

  const grantTitleToMember = useCallback(
    async (discordId, titleId, autoEquip = true) => {
      const titleObj = titles.find((t) => t.id === titleId);
      if (!titleObj) return false;
      try {
        const updated = await mutateLeaderboardRecord(discordId, (cur) => {
          const unlocked = Array.isArray(cur.unlockedTitles) ? cur.unlockedTitles : [];
          const nextUnlocked = unlocked.includes(titleId) ? unlocked : [...unlocked, titleId];
          return {
            unlockedTitles: nextUnlocked,
            equippedTitleId: autoEquip || !cur.equippedTitleId ? titleId : cur.equippedTitleId,
          };
        });
        setActivityStats((prev) =>
          applyRealtimeActivityPulse(prev, {
            pulse: {
              type: 'boost',
              actor: updated.displayName,
              tier: updated.tier,
              detail: `Menerima Title "${titleObj.name}" (${titleObj.rarity}) dari GOD`,
              metric: titleObj.name,
            },
          })
        );
        emitWebsiteNotification({
          category: 'title',
          scope: 'user',
          targetDiscordId: discordId,
          title: `Title Baru Didapatkan · ${titleObj.name}`,
          message: `Dewan GOD menganugerahkan Title "${titleObj.name}" (${titleObj.rarity}) ke profil Anda.`,
          badgeText: titleObj.rarity || 'Title',
          linkPage: 'profile',
          linkTargetId: discordId,
        });
        notify(`Title "${titleObj.name}" diberikan kepada ${updated.displayName}.`, 'success');
        return true;
      } catch {
        return false;
      }
    },
    [emitWebsiteNotification, mutateLeaderboardRecord, notify, titles]
  );

  const revokeTitleFromMember = useCallback(
    async (discordId, titleId) => {
      const titleObj = titles.find((t) => t.id === titleId);
      try {
        const updated = await mutateLeaderboardRecord(discordId, (cur) => {
          const nextUnlocked = (cur.unlockedTitles || []).filter((id) => id !== titleId);
          return {
            unlockedTitles: nextUnlocked,
            equippedTitleId: cur.equippedTitleId === titleId ? nextUnlocked[0] || '' : cur.equippedTitleId,
          };
        });
        notify(`Title "${titleObj?.name || titleId}" dicabut dari ${updated.displayName}.`, 'info');
        return true;
      } catch {
        return false;
      }
    },
    [mutateLeaderboardRecord, notify, titles]
  );

  const equipMemberTitle = useCallback(
    async (discordId, titleId) => {
      const titleObj = titleId ? titles.find((t) => t.id === titleId) : null;
      await mutateLeaderboardRecord(discordId, () => ({
        equippedTitleId: titleId || '',
      }));
      notify(titleObj ? `Title "${titleObj.name}" kini terpasang di Profile.` : 'Title dilepas dari Profile.', 'success');
    },
    [mutateLeaderboardRecord, notify, titles]
  );

  // ---------------- Reputation & Judgement Actions ----------------
  const recordReputationLog = useCallback(
    async ({ discordId, updated, delta, reason, mode }) => {
      const logItem = {
        id: `replog-${Date.now()}`,
        targetId: discordId,
        targetName: updated.displayName || 'Member',
        targetUsername: updated.username || '',
        delta,
        mode,
        reason: String(reason || '').trim() || (delta > 0 ? 'Penghargaan Dewan GOD' : 'Judgement Dewan GOD'),
        actorName: resolvedUser?.displayName || 'GOD Council',
        actorTier: resolvedUser?.tier || 'Primodial',
        createdAt: new Date().toISOString(),
      };

      const prevLogs = reputationLogs;
      const nextLogs = [logItem, ...reputationLogs];
      setReputationLogs(nextLogs);
      persistAndBroadcast({ reputationLogs: nextLogs });
      if (databaseEnabled) {
        try {
          await dbSetDoc('reputationLogs', logItem.id, logItem);
          setDatabaseError(null);
        } catch (err) {
          setReputationLogs(prevLogs);
          const msg = err?.message || 'Gagal menyimpan log reputasi ke server.';
          setDatabaseError(msg);
          notify(`Gagal mencatat riwayat reputasi: ${msg}`, 'error');
          throw err;
        }
      }

      setActivityStats((prev) =>
        applyRealtimeActivityPulse(prev, {
          pulse: {
            type: delta >= 0 ? 'boost' : 'leave',
            actor: updated.displayName,
            tier: updated.tier,
            detail: `${mode === 'judge' ? 'Judgement' : 'Commendation'}: ${logItem.reason}`,
            metric: `${delta >= 0 ? '+' : ''}${delta} Rep`,
          },
        })
      );
    },
    [databaseEnabled, notify, persistAndBroadcast, reputationLogs, resolvedUser]
  );

  const adjustReputation = useCallback(
    async (discordId, { delta, reason, mode = 'commend' }) => {
      const numDelta = Number(delta) || 0;
      if (!numDelta) return false;
      try {
        const beforeRec = leaderboard.find((m) => m.discordId === discordId || m.id === discordId);
        const beforeMeta = getReputationMeta(beforeRec?.reputation ?? 0);
        const updated = await mutateLeaderboardRecord(discordId, (cur) => ({
          reputation: clampReputation((cur.reputation ?? 0) + numDelta),
        }));

        await recordReputationLog({ discordId, updated, delta: numDelta, reason, mode });
        const afterMeta = getReputationMeta(updated.reputation ?? 0);
        const didUpgradeTier =
          numDelta > 0 && afterMeta.id !== beforeMeta.id && afterMeta.min > beforeMeta.min;
        if (!didUpgradeTier) {
          emitWebsiteNotification({
            category: 'reputation',
            scope: 'user',
            targetDiscordId: discordId,
            title:
              mode === 'judge'
                ? `Judgement Dewan GOD · ${numDelta} Rep`
                : `Penghargaan Reputasi · +${numDelta} Rep`,
            message: `${String(reason || '').trim() || 'Pembaruan reputasi komunitas'}. Peringkat reputasi kini ${afterMeta.label} (${updated.reputation >= 0 ? `+${updated.reputation}` : updated.reputation}).`,
            badgeText: `${numDelta >= 0 ? '+' : ''}${numDelta} Rep`,
            linkPage: 'guild',
          });
        }

        notify(
          `${mode === 'judge' ? 'Judgement diterapkan pada' : 'Penghargaan diberikan kepada'} ${updated.displayName} (${numDelta >= 0 ? '+' : ''}${numDelta} Rep -> ${updated.reputation})`,
          numDelta >= 0 ? 'success' : 'error'
        );
        return true;
      } catch {
        return false;
      }
    },
    [emitWebsiteNotification, leaderboard, mutateLeaderboardRecord, notify, recordReputationLog]
  );

  // ---------------- Adventurer Guild System Actions ----------------
  const registerAdventurer = useCallback(
    async ({ guildRace = 'Human', guildClass = 'Swordman', specialtyNote = '' }) => {
      if (!resolvedUser) {
        setAuthModalOpen(true);
        return false;
      }
      if (resolvedUser.isBot) {
        notify('Deteksi Sistem: Akun Bot tidak diizinkan mendaftar di Adventurer Guild.', 'error');
        return false;
      }
      const already = adventurers.find((a) => a.discordId === resolvedUser.discordId);
      if (already && already.guildRace && already.guildClass) {
        notify(
          `Pemilihan Ras & Class (${already.guildRace} · ${already.guildClass}) hanya dilakukan satu kali saat pendaftaran awal.`,
          'info'
        );
        return false;
      }

      const todayKey = getDayKey();
      const weekKey = getIsoWeekKey();
      const newAdventurer = {
        id: resolvedUser.discordId,
        discordId: resolvedUser.discordId,
        username: resolvedUser.username,
        displayName: resolvedUser.displayName,
        avatar: resolvedUser.avatar,
        isBot: false,
        guildRace,
        guildClass,
        guildRank: already?.guildRank || 'F',
        rankVerifiedBy: already?.rankVerifiedBy || 'Initial Human Registry',
        rankVerifiedAt: already?.rankVerifiedAt || new Date().toISOString(),
        rankRequest: already?.rankRequest || null,
        questsCompleted: already?.questsCompleted || 0,
        specialtyNote: String(specialtyNote || '').trim() || `${guildRace} ${guildClass} of Amphoreus.`,
        registeredAt: already?.registeredAt || new Date().toISOString(),
        lastBlessingDate: already?.lastBlessingDate || '',
        dailyProgress: already?.dailyProgress || { dateKey: todayKey, chatCount: 0, voiceMinutes: 0, commandsCount: 1, claimedIds: [] },
        weeklyProgress: already?.weeklyProgress || { weekKey, chatCount: 0, voiceMinutes: 0, commandsCount: 1, claimedIds: [] },
        oneTimeClaimedIds: already?.oneTimeClaimedIds || [],
      };

      const nextAdv = already
        ? adventurers.map((a) => (a.discordId === resolvedUser.discordId ? newAdventurer : a))
        : [newAdventurer, ...adventurers];
      setAdventurers(nextAdv);
      persistAndBroadcast({ adventurers: nextAdv });
      if (databaseEnabled) {
        await dbSetDoc('adventurers', resolvedUser.discordId, newAdventurer);
      }

      const starterCoins = getStarterCoinsForRace(guildRace);
      await mutateLeaderboardRecord(
        resolvedUser.discordId,
        (cur) => ({
          guildRace,
          guildClass,
          guildRank: already?.guildRank || 'F',
          coins: (cur.coins ?? 0) + starterCoins,
          reputation: (cur.reputation ?? 0) + 25,
          unlockedTitles: Array.isArray(cur.unlockedTitles) ? cur.unlockedTitles : [],
          equippedTitleId: cur.equippedTitleId || '',
        }),
        resolvedUser
      );

      setActivityStats((prev) =>
        applyRealtimeActivityPulse(prev, {
          pulse: {
            type: 'join',
            actor: resolvedUser.displayName,
            tier: resolvedUser.tier,
            detail: `Memilih Ras ${guildRace} & Class ${guildClass} (Human Verified)`,
            metric: `+${starterCoins} Coins`,
          },
        })
      );

      if (databaseEnabled && /^\d{17,22}$/.test(String(resolvedUser.discordId || ''))) {
        queueBotOutbox('SYNC_RANK_ROLE', {
          discordId: resolvedUser.discordId,
          rankId: already?.guildRank || 'F',
          reason: 'Website Guild Registration',
        }).catch(() => {});
      }

      notify(`Pendaftaran selesai! Ras ${guildRace} · Class ${guildClass} · Rank F (+${starterCoins} Coins, +25 Rep).`, 'success');
      return true;
    },
    [adventurers, databaseEnabled, mutateLeaderboardRecord, notify, persistAndBroadcast, resolvedUser]
  );

  const requestRankPromotion = useCallback(async () => {
    if (!resolvedUser) {
      setAuthModalOpen(true);
      return;
    }
    const adv = adventurers.find((a) => a.discordId === resolvedUser.discordId);
    if (!adv) {
      notify('Daftar Adventurer Guild terlebih dahulu.', 'error');
      return;
    }
    const memberRec = leaderboard.find((m) => m.discordId === resolvedUser.discordId);
    const evalRes = evaluateRankPromotion(adv, memberRec);
    if (evalRes.isMaxRank) {
      notify('Anda sudah mencapai Rank tertinggi (Rank SSS).', 'info');
      return;
    }
    if (evalRes.hasPendingRequest) {
      notify(`Permintaan promosi ke Rank ${adv.rankRequest?.targetRank} sedang ditinjau Dewan GOD.`, 'info');
      return;
    }

    const reqObj = {
      targetRank: evalRes.nextRank,
      status: 'pending',
      requestedAt: new Date().toISOString(),
      allMet: evalRes.allMet,
      activitySnapshot: {
        messages: memberRec?.messages || adv.weeklyProgress?.chatCount || 0,
        voiceMinutes: memberRec?.voiceMinutes || adv.weeklyProgress?.voiceMinutes || 0,
        questsCompleted: adv.questsCompleted || 0,
        xp: memberRec?.xp || 0,
      },
    };
    const updatedAdv = { ...adv, rankRequest: reqObj };
    const nextAdvList = adventurers.map((a) => (a.discordId === resolvedUser.discordId ? updatedAdv : a));
    setAdventurers(nextAdvList);
    persistAndBroadcast({ adventurers: nextAdvList });
    if (databaseEnabled) {
      await dbUpdateDoc('adventurers', adv.id, { rankRequest: reqObj });
    }

    setActivityStats((prev) =>
      applyRealtimeActivityPulse(prev, {
        pulse: {
          type: 'command',
          actor: resolvedUser.displayName,
          tier: resolvedUser.tier,
          detail: `Mengajukan verifikasi promosi ke Rank ${evalRes.nextRank}`,
          metric: `Rank ${evalRes.nextRank}`,
        },
      })
    );

    notify(
      `Pengajuan promosi ke Rank ${evalRes.nextRank} terkirim ke Dewan GOD untuk verifikasi aktivitas.`,
      'success'
    );
  }, [adventurers, databaseEnabled, leaderboard, notify, persistAndBroadcast, resolvedUser]);

  const verifyPromoteAdventurer = useCallback(
    async (discordId, { targetRank, approved = true, note = '' }) => {
      const adv = adventurers.find((a) => a.discordId === discordId || a.id === discordId);
      if (!adv) {
        notify('Data Adventurer tidak ditemukan.', 'error');
        return;
      }
      const verifierName = resolvedUser?.displayName || 'GOD Council';
      const nowIso = new Date().toISOString();

      if (!approved) {
        const rejectedReq = {
          ...(adv.rankRequest || {}),
          status: 'rejected',
          reviewedBy: verifierName,
          reviewedAt: nowIso,
          reviewNote: note || 'Aktivitas chat/voice atau quest belum memadai. Tingkatkan aktivitas terlebih dahulu.',
        };
        const updatedAdv = { ...adv, rankRequest: rejectedReq };
        const prevAdvList = adventurers;
        const nextAdvList = adventurers.map((a) => (a.id === adv.id ? updatedAdv : a));
        setAdventurers(nextAdvList);
        persistAndBroadcast({ adventurers: nextAdvList });
        if (databaseEnabled) {
          try {
            await dbUpdateDoc('adventurers', adv.id, { rankRequest: rejectedReq });
            setDatabaseError(null);
          } catch (err) {
            setAdventurers(prevAdvList);
            const msg = err?.message || 'Gagal memperbarui status Rank di server.';
            setDatabaseError(msg);
            notify(`Gagal menolak pengajuan Rank: ${msg}`, 'error');
            return false;
          }
        }
        notify(`Pengajuan promosi ${adv.displayName} dikembalikan untuk evaluasi aktivitas lanjutan.`, 'info');
        return true;
      }

      const memberRec = leaderboard.find((m) => m.discordId === discordId);
      const evalRes = evaluateRankPromotion(adv, memberRec);
      const finalRank = String(targetRank || evalRes.nextRank || adv.guildRank || 'E').toUpperCase();

      const approvedReq = {
        ...(adv.rankRequest || {}),
        targetRank: finalRank,
        status: 'approved',
        verifiedBy: verifierName,
        verifiedAt: nowIso,
        reviewNote: note || `Diverifikasi berdasarkan aktivitas oleh ${verifierName}.`,
      };

      const updatedAdv = {
        ...adv,
        guildRank: finalRank,
        rankVerifiedBy: verifierName,
        rankVerifiedAt: nowIso,
        rankRequest: approvedReq,
      };

      const prevAdvList = adventurers;
      const nextAdvList = adventurers.map((a) => (a.id === adv.id ? updatedAdv : a));
      setAdventurers(nextAdvList);
      persistAndBroadcast({ adventurers: nextAdvList });
      if (databaseEnabled) {
        try {
          await dbSetDoc('adventurers', adv.id, updatedAdv);
          setDatabaseError(null);
        } catch (err) {
          setAdventurers(prevAdvList);
          const msg = err?.message || 'Gagal menyimpan promosi Rank ke server.';
          setDatabaseError(msg);
          notify(`Gagal verifikasi Rank: ${msg}`, 'error');
          return false;
        }
      }

      try {
        await mutateLeaderboardRecord(discordId, (cur) => ({
          guildRank: finalRank,
          reputation: clampReputation((cur.reputation ?? 0) + 15),
        }));
      } catch {
        return false;
      }

      const prevRankMeta = getGuildRankMeta(adv.guildRank || 'F');
      const nextRankMeta = getGuildRankMeta(finalRank);
      const prevRankIdx = GUILD_RANK_LADDER.findIndex((r) => r.id === prevRankMeta.id);
      const nextRankIdx = GUILD_RANK_LADDER.findIndex((r) => r.id === nextRankMeta.id);
      if (nextRankIdx > prevRankIdx) {
        emitWebsiteNotification({
          category: 'rank',
          scope: 'user',
          targetDiscordId: discordId,
          title: `Rank Guild Naik · ${nextRankMeta.label}`,
          message: `Selamat! Rank Adventurer Anda resmi naik dari ${prevRankMeta.label} menjadi ${nextRankMeta.label} (${nextRankMeta.tierName}).${approvedReq.reviewNote ? ` Catatan GOD: "${approvedReq.reviewNote}"` : ''}`,
          badgeText: nextRankMeta.label,
          linkPage: 'guild',
        });
      }
      if (databaseEnabled && /^\d{17,22}$/.test(String(discordId || ''))) {
        queueBotOutbox('SYNC_RANK_ROLE', {
          discordId,
          rankId: finalRank,
          reason: `Website Rank Verified by ${verifierName}`,
        }).catch(() => {});
        if (botConfigRef.current?.tierUpNotifyEnabled !== false && nextRankIdx > prevRankIdx) {
          queueBotOutbox('TIER_UP_NOTIFY', {
            discordId,
            username: adv.username || memberRec?.username || '',
            displayName: adv.displayName,
            avatar: adv.avatar,
            tierKind: 'Adventurer Guild Rank',
            oldTier: `${prevRankMeta.label} (${prevRankMeta.tierName})`,
            newTier: `${nextRankMeta.label} (${nextRankMeta.tierName})`,
            note: approvedReq.reviewNote,
          }).catch(() => {});
        }
      }

      setActivityStats((prev) =>
        applyRealtimeActivityPulse(prev, {
          pulse: {
            type: 'boost',
            actor: adv.displayName,
            tier: memberRec?.tier || 'Mortal',
            detail: `GOD (${verifierName}) memverifikasi promosi ke Rank ${finalRank}`,
            metric: `Rank ${finalRank}`,
          },
        })
      );

      notify(`${adv.displayName} resmi diverifikasi naik ke Rank ${finalRank} (+15 Rep)!`, 'success');
      return true;
    },
    [adventurers, databaseEnabled, emitWebsiteNotification, leaderboard, mutateLeaderboardRecord, notify, persistAndBroadcast, resolvedUser]
  );

  const buildNormalizedQuest = useCallback((input, id, existing = null) => {
    const cycle = ['daily', 'weekly', 'sanctum', 'dark'].includes(input?.cycle)
      ? input.cycle
      : existing?.cycle || 'daily';
    const metricType = ['chat', 'voice', 'commands', 'xp', 'manual'].includes(input?.metricType)
      ? input.metricType
      : existing?.metricType || 'manual';
    const rawXp = Number(input?.rewardXp);
    const rawCoins = Number(input?.rewardCoins);
    const rawRep = Number(input?.rewardRep);
    const category =
      cycle === 'dark'
        ? 'Dark Contract'
        : cycle === 'sanctum'
          ? 'Sanctum Exclusive'
          : cycle === 'weekly'
            ? 'Weekly'
            : 'Daily';

    const base = {
      id,
      title: String(input?.title ?? existing?.title ?? '').trim(),
      description: String(input?.description ?? existing?.description ?? '').trim(),
      cycle,
      metricType,
      targetCount: Math.max(1, Number(input?.targetCount ?? existing?.targetCount) || 1),
      rewardXp: Number.isFinite(rawXp) ? Math.max(0, rawXp) : (existing?.rewardXp ?? 150),
      rewardCoins: Number.isFinite(rawCoins) ? Math.max(0, rawCoins) : (existing?.rewardCoins ?? 100),
      rewardRep: Number.isFinite(rawRep) ? rawRep : (existing?.rewardRep ?? 15),
      requiredGuild: existing?.requiredGuild ?? true,
      category,
    };

    if (cycle === 'dark') {
      const rawMaxRep = Number(input?.maxReputation);
      base.maxReputation = Number.isFinite(rawMaxRep)
        ? rawMaxRep
        : typeof existing?.maxReputation === 'number'
          ? existing.maxReputation
          : -50;
    } else {
      const fallbackMin = cycle === 'sanctum' ? 200 : -1000;
      const rawMinRep = Number(input?.minReputation);
      base.minReputation = Number.isFinite(rawMinRep)
        ? rawMinRep
        : typeof existing?.minReputation === 'number' && existing.cycle === cycle
          ? existing.minReputation
          : fallbackMin;
    }
    return base;
  }, []);

  const createQuest = useCallback(
    async (input) => {
      const id = `qst-${Date.now()}`;
      const newQuest = buildNormalizedQuest(input, id);
      const prev = quests;
      const next = [...quests, newQuest];
      setQuests(next);
      persistAndBroadcast({ quests: next });
      if (databaseEnabled) {
        try {
          await dbSetDoc('quests', id, newQuest);
          setDatabaseError(null);
        } catch (err) {
          setQuests(prev);
          const msg = err?.message || 'Gagal menyimpan Quest ke server.';
          setDatabaseError(msg);
          notify(`Gagal menyimpan Quest: ${msg}`, 'error');
          return false;
        }
      }
      notify(`Quest "${newQuest.title}" ditambahkan ke Guild Board.`, 'success');
      return true;
    },
    [buildNormalizedQuest, databaseEnabled, notify, persistAndBroadcast, quests]
  );

  const updateQuest = useCallback(
    async (questId, input) => {
      const target = quests.find((q) => q.id === questId);
      if (!target) {
        notify('Quest tidak ditemukan untuk diedit.', 'error');
        return false;
      }
      const nextQuest = {
        ...buildNormalizedQuest(input, questId, target),
        updatedAt: new Date().toISOString(),
        editedBy: currentUser?.displayName || 'Amphoreus GOD',
      };
      const prev = quests;
      const next = quests.map((q) => (q.id === questId ? nextQuest : q));
      setQuests(next);
      persistAndBroadcast({ quests: next });
      if (databaseEnabled) {
        try {
          const mongoPatch = {
            ...nextQuest,
            ...(nextQuest.cycle === 'dark'
              ? { minReputation: getUnsetFieldSentinel() }
              : { maxReputation: getUnsetFieldSentinel() }),
          };
          await dbUpdateDoc('quests', questId, mongoPatch);
          setDatabaseError(null);
        } catch (err) {
          setQuests(prev);
          const msg = err?.message || 'Gagal memperbarui Quest di server.';
          setDatabaseError(msg);
          notify(`Gagal edit Quest: ${msg}`, 'error');
          return false;
        }
      }
      notify(`Quest "${nextQuest.title}" diperbarui.`, 'success');
      return true;
    },
    [buildNormalizedQuest, currentUser?.displayName, databaseEnabled, notify, persistAndBroadcast, quests]
  );

  const deleteQuest = useCallback(
    async (questId) => {
      const prev = quests;
      const next = quests.filter((q) => q.id !== questId);
      setQuests(next);
      persistAndBroadcast({ quests: next });
      if (databaseEnabled) {
        try {
          await dbDeleteDoc('quests', questId);
          setDatabaseError(null);
        } catch (err) {
          setQuests(prev);
          const msg = err?.message || 'Gagal menghapus Quest di server.';
          setDatabaseError(msg);
          notify(`Gagal menghapus Quest: ${msg}`, 'error');
          return false;
        }
      }
      notify('Quest dihapus dari papan Adventurer Guild.', 'info');
      return true;
    },
    [databaseEnabled, notify, persistAndBroadcast, quests]
  );

  const applyQuestClaimBatch = useCallback(
    async ({ questsToClaim = [], isAuto = false } = {}) => {
      if (!resolvedUser?.discordId || !Array.isArray(questsToClaim) || questsToClaim.length === 0) {
        return null;
      }
      const adv = adventurers.find((a) => a.discordId === resolvedUser.discordId);
      if (!adv) {
        if (!isAuto) notify('Silakan daftar di Adventurer Guild terlebih dahulu.', 'error');
        return null;
      }
      const memberRec = leaderboard.find((m) => m.discordId === resolvedUser.discordId);
      const rep = memberRec?.reputation ?? 0;

      const eligible = [];
      let totalXpBonus = 0;
      let totalCoinsBonus = 0;
      let totalRepBonus = 0;
      for (const quest of questsToClaim) {
        const qState = evaluateQuestState(quest, memberRec, adv, rep);
        if (!qState.canClaim) {
          if (!isAuto && questsToClaim.length === 1) {
            notify(qState.lockedReason || 'Syarat quest belum terpenuhi atau sudah diklaim.', 'error');
          }
          continue;
        }
        const bonus = calculateGuildQuestReward(quest, adv.guildRace, adv.guildClass);
        totalXpBonus += bonus.xpBonus;
        totalCoinsBonus += bonus.coinsBonus;
        totalRepBonus += bonus.repBonus;
        eligible.push({ quest, bonus });
      }

      if (eligible.length === 0) return null;

      const todayKey = getDayKey();
      const weekKey = getIsoWeekKey();
      const dedupe = (arr) => [...new Set(arr)];
      const baseDaily =
        adv.dailyProgress?.dateKey === todayKey
          ? adv.dailyProgress
          : { dateKey: todayKey, chatCount: 0, voiceMinutes: 0, commandsCount: 0, claimedIds: [], notifiedIds: [] };
      const baseWeekly =
        adv.weeklyProgress?.weekKey === weekKey
          ? adv.weeklyProgress
          : { weekKey, chatCount: 0, voiceMinutes: 0, commandsCount: 0, claimedIds: [], notifiedIds: [] };

      const dailyIds = eligible.filter((e) => e.quest.cycle === 'daily').map((e) => e.quest.id);
      const weeklyIds = eligible.filter((e) => e.quest.cycle === 'weekly').map((e) => e.quest.id);
      const oneTimeIds = eligible
        .filter((e) => e.quest.cycle !== 'daily' && e.quest.cycle !== 'weekly')
        .map((e) => e.quest.id);

      const nextQuestsCompleted = (adv.questsCompleted || 0) + eligible.length;
      const nextMemberSnapshot = {
        ...(memberRec || {}),
        xp: (memberRec?.xp ?? 0) + totalXpBonus,
        messages: memberRec?.messages ?? 0,
        voiceMinutes: memberRec?.voiceMinutes ?? 0,
      };
      const rankEval = evaluateRankPromotion(
        { ...adv, questsCompleted: nextQuestsCompleted },
        nextMemberSnapshot
      );

      let nextRankRequest = adv.rankRequest || null;
      if (adv.rankRequest?.status === 'pending') {
        nextRankRequest = {
          ...adv.rankRequest,
          allMet: rankEval.allMet,
          activitySnapshot: {
            ...(adv.rankRequest.activitySnapshot || {}),
            messages: nextMemberSnapshot.messages,
            voiceMinutes: nextMemberSnapshot.voiceMinutes,
            questsCompleted: nextQuestsCompleted,
            xp: nextMemberSnapshot.xp,
          },
        };
      }

      const nextAdvObj = {
        ...adv,
        questsCompleted: nextQuestsCompleted,
        rankRequest: nextRankRequest,
        dailyProgress:
          dailyIds.length > 0
            ? {
                ...baseDaily,
                claimedIds: dedupe([...(baseDaily.claimedIds || []), ...dailyIds]),
                notifiedIds: dedupe([...(baseDaily.notifiedIds || []), ...dailyIds]),
              }
            : adv.dailyProgress,
        weeklyProgress:
          weeklyIds.length > 0
            ? {
                ...baseWeekly,
                claimedIds: dedupe([...(baseWeekly.claimedIds || []), ...weeklyIds]),
                notifiedIds: dedupe([...(baseWeekly.notifiedIds || []), ...weeklyIds]),
              }
            : adv.weeklyProgress,
        oneTimeClaimedIds:
          oneTimeIds.length > 0
            ? dedupe([...(adv.oneTimeClaimedIds || []), ...oneTimeIds])
            : adv.oneTimeClaimedIds || [],
      };

      const nextAdvList = adventurers.map((a) => (a.discordId === resolvedUser.discordId ? nextAdvObj : a));
      setAdventurers(nextAdvList);
      persistAndBroadcast({ adventurers: nextAdvList });
      if (databaseEnabled) {
        await dbSetDoc('adventurers', nextAdvObj.id, nextAdvObj);
      }

      await mutateLeaderboardRecord(
        resolvedUser.discordId,
        (cur) => ({
          chatXp: (cur.chatXp ?? 0) + Math.round(totalXpBonus / 2),
          voiceXp: (cur.voiceXp ?? 0) + (totalXpBonus - Math.round(totalXpBonus / 2)),
          xp: (cur.xp ?? 0) + totalXpBonus,
          coins: (cur.coins ?? 0) + totalCoinsBonus,
          reputation: (cur.reputation ?? 0) + totalRepBonus,
        }),
        resolvedUser
      );

      const rankNow = computeGuildRank(nextAdvObj);
      const firstTitle = eligible[0].quest.title;
      const summaryLabel =
        eligible.length === 1 ? firstTitle : `${eligible.length} Quest (${firstTitle})`;
      setActivityStats((prev) =>
        applyRealtimeActivityPulse(prev, {
          xpDelta: totalXpBonus,
          pulse: {
            type: eligible.some((e) => e.quest.cycle === 'dark') ? 'leave' : 'boost',
            actor: resolvedUser.displayName,
            tier: resolvedUser.tier,
            detail: `${isAuto ? 'Auto-Claim' : 'Klaim'} "${summaryLabel}" (Rank ${rankNow})`,
            metric: `+${totalCoinsBonus} Coins`,
          },
        })
      );

      const rankSuffix =
        !rankEval.isMaxRank && rankEval.allMet
          ? ` Syarat naik Rank ${rankEval.nextRank} kini terpenuhi!`
          : !rankEval.isMaxRank
            ? ` (Quests Selesai: ${nextQuestsCompleted}/${rankEval.nextMeta?.minQuests})`
            : '';

      notify(
        `${isAuto ? 'Auto-Claim ' : ''}Quest selesai! +${totalXpBonus} XP, +${totalCoinsBonus} Coins, ${totalRepBonus >= 0 ? '+' : ''}${totalRepBonus} Reputasi.${rankSuffix}`,
        'success'
      );
      emitWebsiteNotification({
        category: 'quest',
        scope: 'user',
        targetDiscordId: resolvedUser.discordId,
        title: `${isAuto ? 'Auto-Claim ' : ''}Quest Selesai · ${summaryLabel}`,
        message: `Hadiah masuk: +${totalXpBonus} XP, +${totalCoinsBonus} Coins, dan ${totalRepBonus >= 0 ? `+${totalRepBonus}` : totalRepBonus} Reputasi.${rankSuffix}`,
        badgeText: `+${totalCoinsBonus} Coins`,
        linkPage: 'guild',
      });
      return { claimedCount: eligible.length, totalXpBonus, totalCoinsBonus, totalRepBonus, rankEval };
    },
    [adventurers, databaseEnabled, emitWebsiteNotification, leaderboard, mutateLeaderboardRecord, notify, persistAndBroadcast, resolvedUser]
  );

  const claimQuestReward = useCallback(
    async (questId) => {
      if (!resolvedUser) {
        setAuthModalOpen(true);
        return;
      }
      const quest = quests.find((q) => q.id === questId);
      if (!quest) return;
      await applyQuestClaimBatch({ questsToClaim: [quest], isAuto: false });
    },
    [applyQuestClaimBatch, quests, resolvedUser]
  );

  const myLastStipendAt = useMemo(() => {
    const meId = resolvedUser?.discordId;
    if (!meId) return '';
    const advRec = adventurers.find((a) => a.discordId === meId || a.username === resolvedUser?.username);
    const lbRec = leaderboard.find((m) => m.discordId === meId || m.username === resolvedUser?.username);
    const candidates = [
      advRec?.lastStipendClaimAt,
      lbRec?.lastStipendClaimAt,
      stipendClaimOverrides[meId],
    ].filter(Boolean);
    let latestMs = 0;
    let latestIso = '';
    for (const iso of candidates) {
      const ms = new Date(iso).getTime();
      if (!Number.isNaN(ms) && ms > latestMs) {
        latestMs = ms;
        latestIso = iso;
      }
    }
    return latestIso;
  }, [adventurers, leaderboard, resolvedUser?.discordId, resolvedUser?.username, stipendClaimOverrides]);

  const activateSanctumBlessing = useCallback(async () => {
    if (!resolvedUser) {
      setAuthModalOpen(true);
      return;
    }
    const member = leaderboard.find((m) => m.discordId === resolvedUser.discordId);
    const rep = member?.reputation ?? 0;
    if (rep < 50) {
      notify('Butuh reputasi minimal +50 (Trusted) untuk membuka Sanctum Stipend.', 'error');
      return;
    }
    const adv = adventurers.find((a) => a.discordId === resolvedUser.discordId);
    const cooldown = evaluateStipendCooldown(myLastStipendAt, Date.now());
    if (cooldown.onCooldown) {
      notify(
        `Sanctum Stipend sedang cooldown 24 jam (${cooldown.humanLabel} lagi, buka pukul ${cooldown.unlockTimeLabel}).`,
        'info'
      );
      return;
    }

    const coinReward = rep >= 500 ? 360 : rep >= 200 ? 250 : 150;
    const xpReward = rep >= 500 ? 220 : 140;
    const claimedAtIso = new Date().toISOString();

    setStipendClaimOverrides((prev) => {
      const next = { ...prev, [resolvedUser.discordId]: claimedAtIso };
      try {
        localStorage.setItem('amphoreus_stipend_cd_v1', JSON.stringify(next));
      } catch {
        // Ignore storage error
      }
      return next;
    });

    if (adv) {
      const nextAdv = adventurers.map((a) =>
        a.discordId === resolvedUser.discordId ? { ...a, lastStipendClaimAt: claimedAtIso } : a
      );
      setAdventurers(nextAdv);
      persistAndBroadcast({ adventurers: nextAdv });
      if (databaseEnabled) {
        await dbUpdateDoc('adventurers', adv.id, { lastStipendClaimAt: claimedAtIso }).catch(() => {});
      }
    }

    await mutateLeaderboardRecord(
      resolvedUser.discordId,
      (cur) => ({
        chatXp: (cur.chatXp ?? 0) + xpReward,
        xp: (cur.xp ?? 0) + xpReward,
        coins: (cur.coins ?? 0) + coinReward,
        lastStipendClaimAt: claimedAtIso,
      }),
      resolvedUser
    );
    notify(`Sanctum Stipend aktif! +${coinReward} Coins & +${xpReward} XP. Cooldown 24 jam dimulai.`, 'success');
  }, [adventurers, databaseEnabled, leaderboard, mutateLeaderboardRecord, myLastStipendAt, notify, persistAndBroadcast, resolvedUser]);

  const exchangeDarkRelic = useCallback(
    async (titleId, coinCost = 900) => {
      if (!resolvedUser) {
        setAuthModalOpen(true);
        return;
      }
      const member = leaderboard.find((m) => m.discordId === resolvedUser.discordId);
      const rep = member?.reputation ?? 0;
      if (rep > -50) {
        notify('Pasar Gelap Obsidian hanya terbuka untuk reputasi negatif / Judged (<= -50 Rep).', 'error');
        return;
      }
      const curCoins = member?.coins ?? 0;
      if (curCoins < coinCost) {
        notify(`Butuh ${coinCost} Coins untuk menukar Dark Relic ini.`, 'error');
        return;
      }

      const titleObj = titles.find((t) => t.id === titleId);
      await mutateLeaderboardRecord(resolvedUser.discordId, (cur) => {
        const unlocked = Array.isArray(cur.unlockedTitles) ? cur.unlockedTitles : [];
        return {
          coins: Math.max(0, (cur.coins ?? 0) - coinCost),
          unlockedTitles: unlocked.includes(titleId) ? unlocked : [...unlocked, titleId],
          equippedTitleId: titleId,
        };
      });
      notify(`Kontrak Black Market berhasil! Title "${titleObj?.name || 'Dark Title'}" terbuka.`, 'success');
    },
    [leaderboard, mutateLeaderboardRecord, notify, resolvedUser, titles]
  );

  const performAtonement = useCallback(async () => {
    if (!resolvedUser) {
      setAuthModalOpen(true);
      return;
    }
    const member = leaderboard.find((m) => m.discordId === resolvedUser.discordId);
    const curRep = member?.reputation ?? 0;
    const curCoins = member?.coins ?? 0;
    if (curRep >= 0) {
      notify('Reputasi Anda sudah bersih dan positif.', 'info');
      return;
    }
    const fee = 450;
    if (curCoins < fee) {
      notify(`Ritual Penebusan membutuhkan ${fee} Coins (Coins Anda: ${curCoins}).`, 'error');
      return;
    }
    const updated = await mutateLeaderboardRecord(resolvedUser.discordId, (cur) => ({
      coins: Math.max(0, (cur.coins ?? 0) - fee),
      reputation: clampReputation((cur.reputation ?? 0) + 120),
    }));
    await recordReputationLog({
      discordId: resolvedUser.discordId,
      updated,
      delta: 120,
      reason: 'Ritual Penebusan (Atonement) diselesaikan.',
      mode: 'commend',
    });
    notify('Penebusan berhasil! Reputasi pulih +120 poin.', 'success');
  }, [leaderboard, mutateLeaderboardRecord, notify, recordReputationLog, resolvedUser]);

  const purchaseCoinShopItem = useCallback(
    async (itemId) => {
      if (!resolvedUser) {
        setAuthModalOpen(true);
        return false;
      }
      const member = leaderboard.find((m) => m.discordId === resolvedUser.discordId);
      const curCoins = member?.coins ?? 250;

      const activeDiscounts = botConfig.shopDiscounts;

      const pkgMeta = getCosmeticPackageMeta(itemId);
      if (pkgMeta) {
        const pricing = evaluatePackagePurchasePricing(pkgMeta, member, activeDiscounts);
        if (!pricing || pricing.allOwned) {
          notify(`Seluruh kosmetik dalam "${pkgMeta.name}" sudah Anda miliki.`, 'info');
          return false;
        }
        if (curCoins < pricing.finalCost) {
          notify(
            `Butuh ${pricing.finalCost.toLocaleString()} Coins untuk membeli "${pkgMeta.name}".`,
            'error'
          );
          return false;
        }
        await mutateLeaderboardRecord(
          resolvedUser.discordId,
          (cur) => {
            const patch = { coins: Math.max(0, (cur.coins ?? 250) - pricing.finalCost) };
            pricing.members.forEach((m) => {
              const curOwned = Array.isArray(cur[m.unlockedField]) ? cur[m.unlockedField] : [];
              patch[m.unlockedField] = [...new Set([...curOwned, m.id])];
              patch[m.equippedField] = m.id;
            });
            return patch;
          },
          resolvedUser
        );
        setActivityStats((prev) =>
          applyRealtimeActivityPulse(prev, {
            pulse: {
              type: 'boost',
              actor: resolvedUser.displayName,
              tier: resolvedUser.tier,
              detail: `Membeli Package "${pkgMeta.name}" (${pricing.missingItems.length} kosmetik dibuka)`,
              metric: `-${pricing.finalCost} Coins`,
            },
          })
        );
        notify(`"${pkgMeta.name}" berhasil dibeli dan langsung terpasang!`, 'success');
        return true;
      }

      const cosmeticMeta = getAnyCosmeticMeta(itemId);
      if (cosmeticMeta) {
        const owned = Array.isArray(member?.[cosmeticMeta.unlockedField])
          ? member[cosmeticMeta.unlockedField]
          : [];
        if (owned.includes(cosmeticMeta.id)) {
          await mutateLeaderboardRecord(
            resolvedUser.discordId,
            () => ({ [cosmeticMeta.equippedField]: cosmeticMeta.id }),
            resolvedUser
          );
          notify(`"${cosmeticMeta.name}" dipasang di Profil Anda.`, 'success');
          return true;
        }
        const priceInfo = resolveShopDiscountedPrice(
          cosmeticMeta.cost,
          'cosmetic',
          cosmeticMeta.id,
          activeDiscounts
        );
        if (curCoins < priceInfo.finalCost) {
          notify(
            `Butuh ${priceInfo.finalCost.toLocaleString()} Coins untuk membeli "${cosmeticMeta.name}".`,
            'error'
          );
          return false;
        }
        await mutateLeaderboardRecord(
          resolvedUser.discordId,
          (cur) => ({
            coins: Math.max(0, (cur.coins ?? 250) - priceInfo.finalCost),
            [cosmeticMeta.unlockedField]: [
              ...new Set([...(cur[cosmeticMeta.unlockedField] || []), cosmeticMeta.id]),
            ],
            [cosmeticMeta.equippedField]: cosmeticMeta.id,
          }),
          resolvedUser
        );
        setActivityStats((prev) =>
          applyRealtimeActivityPulse(prev, {
            pulse: {
              type: 'boost',
              actor: resolvedUser.displayName,
              tier: resolvedUser.tier,
              detail: `Membeli kosmetik ${cosmeticMeta.groupTitle}: "${cosmeticMeta.name}"`,
              metric: `-${priceInfo.finalCost} Coins`,
            },
          })
        );
        notify(`"${cosmeticMeta.name}" dibeli dan langsung terpasang!`, 'success');
        return true;
      }

      const item = getCoinShopItem(itemId);
      if (!item) return false;
      const itemPriceInfo = resolveShopDiscountedPrice(
        item.cost,
        'item',
        item.id,
        activeDiscounts
      );
      const effectiveItemCost = itemPriceInfo.finalCost;

      if (curCoins < effectiveItemCost) {
        notify(`Butuh ${effectiveItemCost.toLocaleString()} Coins untuk "${item.name}".`, 'error');
        return false;
      }

      if (item.requiresNegativeRep && (member?.reputation ?? 0) >= 0) {
        notify(`"${item.name}" hanya tersedia bagi akun dengan Reputasi negatif (< 0).`, 'info');
        return false;
      }

      const now = Date.now();
      const nowIso = new Date(now).toISOString();
      const cdState = evaluateItemCooldown(item, member, now);
      if (cdState.onCooldown) {
        notify(`"${item.name}" masih cooldown (${cdState.label} lagi).`, 'info');
        return false;
      }

      if (item.kind === 'xp_scroll') {
        const splitTotal = Math.max(0, Number(item.xpGain) || 0);
        const half = Math.round(splitTotal / 2);
        const chatGain =
          typeof item.chatXpGain === 'number' ? Math.max(0, item.chatXpGain) : half;
        const voiceGain =
          typeof item.voiceXpGain === 'number'
            ? Math.max(0, item.voiceXpGain)
            : Math.max(0, splitTotal - half);
        const totalXpGain = chatGain + voiceGain;
        const repGain = Math.max(0, Number(item.repGain) || 0);
        const streakGain = Math.max(0, Number(item.streakGain) || 0);

        const updated = await mutateLeaderboardRecord(
          resolvedUser.discordId,
          (cur) => {
            const curCooldowns =
              cur.shopCooldowns && typeof cur.shopCooldowns === 'object' ? cur.shopCooldowns : {};
            const liveStreak = streakGain > 0 ? getLiveStreakSummary(cur) : null;
            const nextStreakDays = streakGain > 0 ? (liveStreak?.totalDays || 0) + streakGain : undefined;
            return {
              coins: Math.max(0, (cur.coins ?? 250) - effectiveItemCost),
              ...(chatGain > 0 ? { chatXp: (cur.chatXp ?? 0) + chatGain } : {}),
              ...(voiceGain > 0 ? { voiceXp: (cur.voiceXp ?? 0) + voiceGain } : {}),
              ...(totalXpGain > 0 ? { xp: (cur.xp ?? 0) + totalXpGain } : {}),
              ...(repGain > 0 ? { reputation: clampReputation((cur.reputation ?? 0) + repGain) } : {}),
              ...(streakGain > 0
                ? {
                    streakDays: nextStreakDays,
                    bestStreakDays: Math.max(Number(cur.bestStreakDays) || 0, nextStreakDays),
                    lastStreakBonusDayKey: getJakartaDayKey(),
                  }
                : {}),
              ...(item.cooldownMs > 0
                ? { shopCooldowns: { ...curCooldowns, [item.id]: nowIso } }
                : {}),
            };
          },
          resolvedUser
        );

        if (repGain > 0) {
          await recordReputationLog({
            discordId: resolvedUser.discordId,
            updated,
            delta: repGain,
            reason: `${item.name} (Treasury Coins)`,
            mode: 'commend',
          });
        }

        const rewardParts = [];
        if (totalXpGain > 0) {
          if (chatGain > 0 && voiceGain === 0) rewardParts.push(`+${chatGain} Chat XP`);
          else if (voiceGain > 0 && chatGain === 0) rewardParts.push(`+${voiceGain} Voice XP`);
          else rewardParts.push(`+${totalXpGain} XP`);
        }
        if (repGain > 0) rewardParts.push(`+${repGain} Rep`);
        if (streakGain > 0) rewardParts.push(`+${streakGain} Streak Day`);

        setActivityStats((prev) =>
          applyRealtimeActivityPulse(prev, {
            xpDelta: totalXpGain,
            pulse: {
              type: 'boost',
              actor: resolvedUser.displayName,
              tier: resolvedUser.tier,
              detail: `Menukar ${item.name} (${rewardParts.join(' · ')})`,
              metric: `-${effectiveItemCost} Coins`,
            },
          })
        );
        notify(`${item.name} aktif! ${rewardParts.join(' · ')} ditambahkan ke profil Anda.`, 'success');
        return true;
      }

      if (item.kind === 'xp_boost') {
        const prevMs = member?.xpBoostExpiresAt ? new Date(member.xpBoostExpiresAt).getTime() : 0;
        const boostStillActive = Number.isFinite(prevMs) && prevMs > now;
        const baseStart = boostStillActive ? prevMs : now;
        const duration = Math.max(3600000, Number(item.durationMs) || XP_BOOST_DURATION_MS);
        const maxCap = now + XP_BOOST_MAX_STACK_MS;
        const nextExp = Math.min(maxCap, baseStart + duration);
        const prevRate = boostStillActive && Number(member?.xpBoostRate) > 1 ? Number(member.xpBoostRate) : 1;
        const itemRate = Number(item.boostMult) > 1 ? Number(item.boostMult) : XP_BOOST_MULTIPLIER;
        const appliedRate = Math.max(prevRate, itemRate);
        const appliedPct = Math.round((appliedRate - 1) * 100);

        await mutateLeaderboardRecord(
          resolvedUser.discordId,
          (cur) => ({
            coins: Math.max(0, (cur.coins ?? 250) - effectiveItemCost),
            xpBoostExpiresAt: new Date(nextExp).toISOString(),
            xpBoostRate: appliedRate,
          }),
          resolvedUser
        );
        setActivityStats((prev) =>
          applyRealtimeActivityPulse(prev, {
            pulse: {
              type: 'boost',
              actor: resolvedUser.displayName,
              tier: resolvedUser.tier,
              detail: `Mengaktifkan ${item.name} (+${appliedPct}% XP Discord)`,
              metric: `-${effectiveItemCost} Coins`,
            },
          })
        );
        notify(`Blessing +${appliedPct}% XP Discord aktif!`, 'success');
        return true;
      }

      if (item.kind === 'reputation') {
        const updated = await mutateLeaderboardRecord(
          resolvedUser.discordId,
          (cur) => {
            const curCooldowns =
              cur.shopCooldowns && typeof cur.shopCooldowns === 'object' ? cur.shopCooldowns : {};
            return {
              coins: Math.max(0, (cur.coins ?? 250) - effectiveItemCost),
              reputation: clampReputation((cur.reputation ?? 0) + item.repGain),
              shopCooldowns: { ...curCooldowns, [item.id]: nowIso },
              ...(item.id === 'civic_offering' ? { lastCivicOfferingAt: nowIso } : {}),
            };
          },
          resolvedUser
        );
        await recordReputationLog({
          discordId: resolvedUser.discordId,
          updated,
          delta: item.repGain,
          reason: `${item.name} (Treasury Coins)`,
          mode: 'commend',
        });
        setActivityStats((prev) =>
          applyRealtimeActivityPulse(prev, {
            pulse: {
              type: 'boost',
              actor: resolvedUser.displayName,
              tier: resolvedUser.tier,
              detail: `Persembahan ${item.name} (+${item.repGain} Rep)`,
              metric: `-${effectiveItemCost} Coins`,
            },
          })
        );
        notify(`${item.name} berhasil! Reputasi bertambah +${item.repGain} poin.`, 'success');
        return true;
      }
      return false;
    },
    [botConfig.shopDiscounts, leaderboard, mutateLeaderboardRecord, notify, recordReputationLog, resolvedUser]
  );

  const equipCosmeticPackage = useCallback(
    async (pkgId) => {
      if (!resolvedUser) {
        setAuthModalOpen(true);
        return false;
      }
      const pkg = getCosmeticPackageMeta(pkgId);
      if (!pkg) return false;
      const member = leaderboard.find((m) => m.discordId === resolvedUser.discordId);
      const pricing = evaluatePackagePurchasePricing(pkg, member, botConfig.shopDiscounts);
      if (!pricing?.allOwned) {
        notify(`Beli atau lengkapi "${pkg.name}" terlebih dahulu untuk memasang seluruh set.`, 'error');
        return false;
      }
      await mutateLeaderboardRecord(
        resolvedUser.discordId,
        () => {
          const patch = {};
          pricing.members.forEach((m) => {
            patch[m.equippedField] = m.id;
          });
          return patch;
        },
        resolvedUser
      );
      notify(`Seluruh set "${pkg.name}" terpasang di Profil & Leaderboard!`, 'success');
      return true;
    },
    [botConfig.shopDiscounts, leaderboard, mutateLeaderboardRecord, notify, resolvedUser]
  );

  const equipCosmetic = useCallback(
    async (kind, cosmeticId) => {
      if (!resolvedUser) {
        setAuthModalOpen(true);
        return false;
      }
      const group = getCosmeticGroupMeta(kind);
      if (!group) return false;
      const cleanId = String(cosmeticId || '').trim();
      const member = leaderboard.find((m) => m.discordId === resolvedUser.discordId);
      const owned = Array.isArray(member?.[group.unlockedField]) ? member[group.unlockedField] : [];
      if (cleanId && !owned.includes(cleanId)) {
        notify('Beli kosmetik ini terlebih dahulu di Treasury Shop.', 'error');
        return false;
      }
      await mutateLeaderboardRecord(
        resolvedUser.discordId,
        () => ({ [group.equippedField]: cleanId }),
        resolvedUser
      );
      const meta = cleanId ? getAnyCosmeticMeta(cleanId) : null;
      notify(
        meta ? `"${meta.name}" terpasang.` : `Kosmetik ${group.title} dilepas (Default).`,
        'success'
      );
      return true;
    },
    [leaderboard, mutateLeaderboardRecord, notify, resolvedUser]
  );

  const equipAvatarFrame = useCallback(
    (frameId) => equipCosmetic('frame', frameId),
    [equipCosmetic]
  );

  const purchaseTitleWithCoins = useCallback(
    async (titleId) => {
      if (!resolvedUser) {
        setAuthModalOpen(true);
        return false;
      }
      const titleObj = titles.find((t) => t.id === titleId);
      if (!titleObj) return false;
      const price = Math.max(0, Number(titleObj.coinPrice) || 0);
      if (price <= 0) {
        notify('Title ini hanya dianugerahkan oleh Dewan GOD.', 'info');
        return false;
      }
      const member = leaderboard.find((m) => m.discordId === resolvedUser.discordId);
      const curCoins = member?.coins ?? 250;
      const curRep = member?.reputation ?? 0;
      const owned = Array.isArray(member?.unlockedTitles) ? member.unlockedTitles : [];
      if (owned.includes(titleId)) {
        await equipMemberTitle(resolvedUser.discordId, titleId);
        return true;
      }
      if (typeof titleObj.minReputation === 'number' && curRep < titleObj.minReputation) {
        notify(`Butuh minimal Reputasi ${titleObj.minReputation} untuk membeli Title ini.`, 'error');
        return false;
      }
      if (curCoins < price) {
        notify(`Butuh ${price.toLocaleString()} Coins untuk membeli Title "${titleObj.name}".`, 'error');
        return false;
      }
      await mutateLeaderboardRecord(
        resolvedUser.discordId,
        (cur) => ({
          coins: Math.max(0, (cur.coins ?? 250) - price),
          unlockedTitles: [...new Set([...(cur.unlockedTitles || []), titleId])],
          equippedTitleId: titleId,
        }),
        resolvedUser
      );
      setActivityStats((prev) =>
        applyRealtimeActivityPulse(prev, {
          pulse: {
            type: 'boost',
            actor: resolvedUser.displayName,
            tier: resolvedUser.tier,
            detail: `Membeli Title "${titleObj.name}" (${titleObj.rarity})`,
            metric: `-${price} Coins`,
          },
        })
      );
      emitWebsiteNotification({
        category: 'title',
        scope: 'user',
        targetDiscordId: resolvedUser.discordId,
        title: `Title Baru Dibuka · ${titleObj.name}`,
        message: `Title "${titleObj.name}" (${titleObj.rarity}) berhasil dibeli seharga ${price.toLocaleString()} Coins dan dipasang di profil Anda.`,
        badgeText: titleObj.rarity || 'Title',
        linkPage: 'profile',
        linkTargetId: resolvedUser.discordId,
      });
      notify(`Title "${titleObj.name}" berhasil dibeli dan dipasang di Profile!`, 'success');
      return true;
    },
    [emitWebsiteNotification, equipMemberTitle, leaderboard, mutateLeaderboardRecord, notify, resolvedUser, titles]
  );

  const transferCoins = useCallback(
    async (targetDiscordId, rawAmount, note = '') => {
      if (!resolvedUser) {
        setAuthModalOpen(true);
        return false;
      }
      const tid = String(targetDiscordId || '').trim();
      const amount = Math.round(Number(rawAmount) || 0);
      if (!tid || tid === resolvedUser.discordId) {
        notify('Pilih member penerima lain yang valid.', 'error');
        return false;
      }
      if (amount < MIN_COIN_TRANSFER) {
        notify(`Minimal transfer Coins adalah ${MIN_COIN_TRANSFER} Coins.`, 'error');
        return false;
      }
      const senderRec = leaderboard.find((m) => m.discordId === resolvedUser.discordId);
      const senderCoins = senderRec?.coins ?? 250;
      if (senderCoins < amount) {
        notify(`Saldo Coins Anda (${senderCoins.toLocaleString()}) tidak mencukupi.`, 'error');
        return false;
      }
      const targetRec =
        leaderboard.find((m) => m.discordId === tid || m.id === tid) ||
        adventurers.find((a) => a.discordId === tid) ||
        staff.find((s) => s.discordId === tid);
      const targetFallback = targetRec
        ? {
            discordId: tid,
            username: targetRec.username || String(targetRec.handle || '').replace(/^@/, '') || `citizen_${tid.slice(-4)}`,
            displayName: targetRec.displayName || targetRec.name || 'Member',
            avatar: targetRec.avatar || '',
            tier: targetRec.tier || 'Mortal',
          }
        : null;

      await mutateLeaderboardRecord(
        resolvedUser.discordId,
        (cur) => ({ coins: Math.max(0, (cur.coins ?? 250) - amount) }),
        resolvedUser
      );
      const updatedTarget = await mutateLeaderboardRecord(
        tid,
        (cur) => ({ coins: Math.max(0, (cur.coins ?? 250) + amount) }),
        targetFallback
      );

      setActivityStats((prev) =>
        applyRealtimeActivityPulse(prev, {
          pulse: {
            type: 'boost',
            actor: resolvedUser.displayName,
            tier: resolvedUser.tier,
            detail: `Mengirim ${amount.toLocaleString()} Coins ke ${updatedTarget.displayName}${note ? ` (${String(note).trim()})` : ''}`,
            metric: `${amount.toLocaleString()} Coins`,
          },
        })
      );
      emitWebsiteNotification({
        category: 'coins',
        scope: 'user',
        targetDiscordId: tid,
        title: `Transfer Coins Diterima · +${amount.toLocaleString()} Coins`,
        message: `${resolvedUser.displayName} mengirimkan ${amount.toLocaleString()} Coins kepada Anda${note ? ` dengan pesan: "${String(note).trim()}"` : ''}. Saldo kini: ${updatedTarget.coins.toLocaleString()} Coins.`,
        badgeText: `+${amount.toLocaleString()} Coins`,
        linkPage: 'transfer',
      });
      notify(`Berhasil mengirim ${amount.toLocaleString()} Coins kepada ${updatedTarget.displayName}!`, 'success');
      return true;
    },
    [adventurers, emitWebsiteNotification, leaderboard, mutateLeaderboardRecord, notify, resolvedUser, staff]
  );

  const grantMemberCoins = useCallback(
    async (targetDiscordId, rawAmount, note = '') => {
      if (!canAccessAdmin) {
        notify('Hanya Dewan GOD yang dapat memberikan atau mengatur Gold / Coins member.', 'error');
        return false;
      }
      const tid = String(targetDiscordId || '').trim();
      const amount = Math.round(Number(rawAmount) || 0);
      if (!tid) {
        notify('Pilih member tujuan yang valid.', 'error');
        return false;
      }
      if (!amount) {
        notify('Nominal Gold / Coins tidak boleh 0.', 'error');
        return false;
      }

      const targetRec =
        leaderboard.find((m) => m.discordId === tid || m.id === tid) ||
        adventurers.find((a) => a.discordId === tid) ||
        staff.find((s) => s.discordId === tid);

      if (targetRec?.isBot) {
        notify('Akun Bot tidak dapat menerima Gold / Coins.', 'error');
        return false;
      }

      const targetFallback = targetRec
        ? {
            discordId: tid,
            username:
              targetRec.username ||
              String(targetRec.handle || '').replace(/^@/, '') ||
              `citizen_${tid.slice(-4)}`,
            displayName: targetRec.displayName || targetRec.name || 'Member',
            avatar: targetRec.avatar || '',
            tier: targetRec.tier || 'Mortal',
          }
        : null;

      try {
        const cleanNote = String(note || '').trim();
        const updatedTarget = await mutateLeaderboardRecord(
          tid,
          (cur) => ({ coins: Math.max(0, Math.round((cur.coins ?? 250) + amount)) }),
          targetFallback
        );
        if (!updatedTarget) return false;

        setActivityStats((prev) =>
          applyRealtimeActivityPulse(prev, {
            pulse: {
              type: 'boost',
              actor: resolvedUser?.displayName || 'Dewan GOD',
              tier: resolvedUser?.tier || 'GOD',
              detail: `${amount >= 0 ? 'Memberikan' : 'Menyesuaikan'} ${amount >= 0 ? `+${amount.toLocaleString()}` : amount.toLocaleString()} Coins untuk ${updatedTarget.displayName}${cleanNote ? ` (${cleanNote})` : ''}`,
              metric: `${updatedTarget.coins.toLocaleString()} Coins`,
            },
          })
        );

        emitWebsiteNotification({
          category: 'coins',
          scope: 'user',
          targetDiscordId: tid,
          title:
            amount >= 0
              ? `Gold / Coins dari Dewan GOD · +${amount.toLocaleString()} Coins`
              : `Penyesuaian Coins Dewan GOD · ${amount.toLocaleString()} Coins`,
          message: cleanNote
            ? `${resolvedUser?.displayName || 'Dewan GOD'} menyertakan pesan: "${cleanNote}". Saldo Anda sekarang ${updatedTarget.coins.toLocaleString()} Coins.`
            : `${resolvedUser?.displayName || 'Dewan GOD'} memperbarui saldo Gold / Coins Anda menjadi ${updatedTarget.coins.toLocaleString()} Coins.`,
          badgeText: `${amount >= 0 ? `+${amount.toLocaleString()}` : amount.toLocaleString()} Coins`,
          linkPage: 'guild',
        });

        notify(
          amount >= 0
            ? `Berhasil memberikan +${amount.toLocaleString()} Coins ke ${updatedTarget.displayName} (Saldo: ${updatedTarget.coins.toLocaleString()} Coins).`
            : `Saldo ${updatedTarget.displayName} dikurangi ${Math.abs(amount).toLocaleString()} Coins (Saldo: ${updatedTarget.coins.toLocaleString()} Coins).`,
          'success'
        );
        return true;
      } catch {
        return false;
      }
    },
    [adventurers, canAccessAdmin, emitWebsiteNotification, leaderboard, mutateLeaderboardRecord, notify, resolvedUser, staff]
  );

  // ---------------- Citizen Search Directory & Friendlist System ----------------
  const citizenDirectory = useMemo(
    () =>
      mergeCitizenDirectory({
        leaderboard,
        staff,
        adventurers,
        gamesConnections,
        currentUser: resolvedUser,
      }),
    [leaderboard, staff, adventurers, gamesConnections, resolvedUser]
  );

  const getFriendRelation = useCallback(
    (targetDiscordId) => getRelationshipState(friendships, resolvedUser?.discordId, targetDiscordId),
    [friendships, resolvedUser?.discordId]
  );

  const buildProfileSnapshot = useCallback(
    (target) => {
      if (!target) return null;
      const fromDir = citizenDirectory.find((c) => c.discordId === target.discordId);
      const source = fromDir || target;
      return {
        discordId: String(source.discordId || ''),
        username: String(source.username || ''),
        displayName: String(source.displayName || source.username || 'Member'),
        avatar: String(source.avatar || ''),
        tier: String(source.tier || 'Mortal'),
      };
    },
    [citizenDirectory]
  );

  const resolveFriendRecordCounterpart = useCallback(
    (doc, meId) => {
      const otherId = Array.isArray(doc.users) ? doc.users.find((u) => u !== meId) : '';
      const dirMatch = citizenDirectory.find((c) => c.discordId === otherId);
      const stored = doc.profiles?.[otherId] || {};
      return {
        discordId: otherId,
        username: dirMatch?.username || stored.username || 'citizen',
        displayName: dirMatch?.displayName || stored.displayName || stored.username || 'Member',
        avatar: dirMatch?.avatar || stored.avatar || '',
        tier: dirMatch?.tier || stored.tier || 'Mortal',
        hasGodRole: Boolean(dirMatch?.hasGodRole),
        level: dirMatch?.level || 1,
        xp: dirMatch?.xp || 0,
        guildRace: dirMatch?.guildRace || '',
        guildClass: dirMatch?.guildClass || '',
        guildRank: dirMatch?.guildRank || '',
        favoriteGame: dirMatch?.favoriteGame || '',
        linkedGames: dirMatch?.linkedGames || [],
        isFavorite: Array.isArray(doc.favoriteBy) && doc.favoriteBy.includes(meId),
        friendshipDoc: doc,
      };
    },
    [citizenDirectory]
  );

  const myFriends = useMemo(() => {
    const meId = resolvedUser?.discordId;
    if (!meId) return [];
    return friendships
      .filter((f) => f.status === 'accepted' && Array.isArray(f.users) && f.users.includes(meId))
      .map((f) => resolveFriendRecordCounterpart(f, meId))
      .filter((item) => Boolean(item.discordId))
      .sort((a, b) => Number(b.isFavorite) - Number(a.isFavorite) || a.displayName.localeCompare(b.displayName));
  }, [friendships, resolvedUser?.discordId, resolveFriendRecordCounterpart]);

  const incomingFriendRequests = useMemo(() => {
    const meId = resolvedUser?.discordId;
    if (!meId) return [];
    return friendships
      .filter((f) => f.status === 'pending' && f.receiverId === meId)
      .map((f) => resolveFriendRecordCounterpart(f, meId))
      .filter((item) => Boolean(item.discordId));
  }, [friendships, resolvedUser?.discordId, resolveFriendRecordCounterpart]);

  const outgoingFriendRequests = useMemo(() => {
    const meId = resolvedUser?.discordId;
    if (!meId) return [];
    return friendships
      .filter((f) => f.status === 'pending' && f.requesterId === meId)
      .map((f) => resolveFriendRecordCounterpart(f, meId))
      .filter((item) => Boolean(item.discordId));
  }, [friendships, resolvedUser?.discordId, resolveFriendRecordCounterpart]);

  const blockedRelations = useMemo(() => {
    const meId = resolvedUser?.discordId;
    if (!meId) return [];
    return friendships
      .filter((f) => f.status === 'blocked' && f.blockedBy === meId)
      .map((f) => resolveFriendRecordCounterpart(f, meId))
      .filter((item) => Boolean(item.discordId));
  }, [friendships, resolvedUser?.discordId, resolveFriendRecordCounterpart]);

  const upsertFriendshipState = useCallback(
    async (record) => {
      const nextList = [record, ...friendships.filter((f) => f.id !== record.id)];
      setFriendships(nextList);
      persistAndBroadcast({ friendships: nextList });
      if (databaseEnabled) {
        await dbSetDoc('friendships', record.id, record);
      }
      return record;
    },
    [databaseEnabled, friendships, persistAndBroadcast]
  );

  const deleteFriendshipState = useCallback(
    async (pairId) => {
      const nextList = friendships.filter((f) => f.id !== pairId);
      setFriendships(nextList);
      persistAndBroadcast({ friendships: nextList });
      if (databaseEnabled) {
        await dbDeleteDoc('friendships', pairId);
      }
    },
    [databaseEnabled, friendships, persistAndBroadcast]
  );

  const sendFriendRequest = useCallback(
    async (targetUser) => {
      if (!resolvedUser) {
        setAuthModalOpen(true);
        return;
      }
      if (!isGuildRegistered) {
        promptGuildGate();
        return;
      }
      const targetId = String(targetUser?.discordId || '').trim();
      if (!targetId || targetId === resolvedUser.discordId) return;

      const rel = getRelationshipState(friendships, resolvedUser.discordId, targetId);
      if (rel.kind === 'friends') {
        notify(`Anda sudah berteman dengan ${targetUser.displayName || targetUser.username}.`, 'info');
        return;
      }
      if (rel.kind === 'outgoing_pending') {
        notify(`Permintaan pertemanan ke ${targetUser.displayName || targetUser.username} sudah terkirim.`, 'info');
        return;
      }
      if (rel.kind === 'blocked_by_me' || rel.kind === 'blocked_by_them') {
        notify('Tidak dapat mengirim permintaan pertemanan karena status blokir aktif.', 'error');
        return;
      }
      const targetPrivacy = resolveUserPrivacySettings(
        leaderboard.find((m) => m.discordId === targetId) || targetUser
      );
      if (rel.kind === 'none' && targetPrivacy.autoRejectFriends) {
        notify(
          `${targetUser.displayName || targetUser.username} menonaktifkan permintaan pertemanan baru (Auto Reject).`,
          'info'
        );
        return;
      }

      const pairId = buildFriendshipId(resolvedUser.discordId, targetId);
      const nowIso = new Date().toISOString();

      // Auto-accept when mutual pending request already exists from target
      if (rel.kind === 'incoming_pending' && rel.doc) {
        const accepted = {
          ...rel.doc,
          status: 'accepted',
          acceptedAt: nowIso,
          updatedAt: nowIso,
        };
        await upsertFriendshipState(accepted);
        notify(`Permintaan diterima! Anda kini berteman dengan ${targetUser.displayName || targetUser.username}.`, 'success');
        return;
      }

      const meSnap = buildProfileSnapshot(resolvedUser);
      const targetSnap = buildProfileSnapshot(targetUser);
      const nextDoc = {
        id: pairId,
        users: [resolvedUser.discordId, targetId].sort(),
        requesterId: resolvedUser.discordId,
        receiverId: targetId,
        profiles: {
          [resolvedUser.discordId]: meSnap,
          [targetId]: targetSnap,
        },
        status: 'pending',
        blockedBy: '',
        favoriteBy: [],
        lastWaveBy: '',
        lastWaveAt: '',
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await upsertFriendshipState(nextDoc);
      notify(`Permintaan pertemanan dikirim ke ${targetSnap?.displayName || 'Member'}.`, 'success');
    },
    [
      buildProfileSnapshot,
      friendships,
      isGuildRegistered,
      leaderboard,
      notify,
      promptGuildGate,
      resolvedUser,
      upsertFriendshipState,
    ]
  );

  const acceptFriendRequest = useCallback(
    async (otherOrPairId) => {
      if (!resolvedUser) return;
      const doc =
        friendships.find((f) => f.id === otherOrPairId) ||
        friendships.find((f) => f.id === buildFriendshipId(resolvedUser.discordId, otherOrPairId));
      if (!doc) return;
      const nowIso = new Date().toISOString();
      const updated = {
        ...doc,
        status: 'accepted',
        acceptedAt: nowIso,
        updatedAt: nowIso,
      };
      await upsertFriendshipState(updated);
      const counterpart = resolveFriendRecordCounterpart(updated, resolvedUser.discordId);
      notify(`Anda sekarang berteman dengan ${counterpart.displayName}!`, 'success');
    },
    [friendships, notify, resolveFriendRecordCounterpart, resolvedUser, upsertFriendshipState]
  );

  const declineOrCancelFriendRequest = useCallback(
    async (otherOrPairId) => {
      if (!resolvedUser) return;
      const pairId = otherOrPairId.includes('__')
        ? otherOrPairId
        : buildFriendshipId(resolvedUser.discordId, otherOrPairId);
      const existing = friendships.find((f) => f.id === pairId);
      if (!existing) return;
      const wasOutgoing = existing.requesterId === resolvedUser.discordId;
      await deleteFriendshipState(pairId);
      notify(wasOutgoing ? 'Permintaan pertemanan dibatalkan.' : 'Permintaan pertemanan ditolak.', 'info');
    },
    [deleteFriendshipState, friendships, notify, resolvedUser]
  );

  const removeFriend = useCallback(
    async (otherDiscordId, label = '') => {
      if (!resolvedUser || !otherDiscordId) return;
      const pairId = buildFriendshipId(resolvedUser.discordId, otherDiscordId);
      await deleteFriendshipState(pairId);
      notify(label ? `${label} dihapus dari friendlist.` : 'Teman dihapus dari friendlist.', 'info');
    },
    [deleteFriendshipState, notify, resolvedUser]
  );

  const toggleBlockUser = useCallback(
    async (targetUser) => {
      if (!resolvedUser || !targetUser?.discordId || targetUser.discordId === resolvedUser.discordId) return;
      const pairId = buildFriendshipId(resolvedUser.discordId, targetUser.discordId);
      const existing = friendships.find((f) => f.id === pairId);
      if (existing?.status === 'blocked' && existing.blockedBy === resolvedUser.discordId) {
        await deleteFriendshipState(pairId);
        notify(`Blokir untuk ${targetUser.displayName || targetUser.username} dibuka.`, 'info');
        return;
      }
      const nowIso = new Date().toISOString();
      const blockedDoc = {
        id: pairId,
        users: [resolvedUser.discordId, targetUser.discordId].sort(),
        requesterId: resolvedUser.discordId,
        receiverId: targetUser.discordId,
        profiles: {
          [resolvedUser.discordId]: buildProfileSnapshot(resolvedUser),
          [targetUser.discordId]: buildProfileSnapshot(targetUser),
        },
        status: 'blocked',
        blockedBy: resolvedUser.discordId,
        favoriteBy: [],
        createdAt: existing?.createdAt || nowIso,
        updatedAt: nowIso,
      };
      await upsertFriendshipState(blockedDoc);
      notify(`${targetUser.displayName || targetUser.username} diblokir.`, 'info');
    },
    [buildProfileSnapshot, deleteFriendshipState, friendships, notify, resolvedUser, upsertFriendshipState]
  );

  const toggleFavoriteFriend = useCallback(
    async (otherDiscordId) => {
      if (!resolvedUser || !otherDiscordId) return;
      const pairId = buildFriendshipId(resolvedUser.discordId, otherDiscordId);
      const doc = friendships.find((f) => f.id === pairId);
      if (!doc || doc.status !== 'accepted') return;
      const curFavs = Array.isArray(doc.favoriteBy) ? doc.favoriteBy : [];
      const isFav = curFavs.includes(resolvedUser.discordId);
      const nextFavs = isFav
        ? curFavs.filter((id) => id !== resolvedUser.discordId)
        : [...curFavs, resolvedUser.discordId];
      await upsertFriendshipState({
        ...doc,
        favoriteBy: nextFavs,
        updatedAt: new Date().toISOString(),
      });
      notify(isFav ? 'Dilepas dari Sahabat Prioritas.' : 'Ditandai sebagai Sahabat Prioritas.', 'success');
    },
    [friendships, notify, resolvedUser, upsertFriendshipState]
  );

  const sendFriendWave = useCallback(
    async (targetUser) => {
      if (!resolvedUser || !targetUser?.discordId) return;
      const targetPrivacy = resolveUserPrivacySettings(
        leaderboard.find((m) => m.discordId === targetUser.discordId) || targetUser
      );
      if (targetPrivacy.muteFriendWaves) {
        notify(`${targetUser.displayName || targetUser.username} membisukan notifikasi sapaan pertemanan.`, 'info');
        return;
      }
      const pairId = buildFriendshipId(resolvedUser.discordId, targetUser.discordId);
      const doc = friendships.find((f) => f.id === pairId);
      if (!doc || doc.status !== 'accepted') return;
      const nowIso = new Date().toISOString();
      await upsertFriendshipState({
        ...doc,
        lastWaveBy: resolvedUser.discordId,
        lastWaveAt: nowIso,
        updatedAt: nowIso,
      });
      setActivityStats((prev) =>
        applyRealtimeActivityPulse(prev, {
          pulse: {
            type: 'chat',
            actor: resolvedUser.displayName,
            tier: resolvedUser.tier,
            detail: `Mengirim sapaan persahabatan ke ${targetUser.displayName || targetUser.username}`,
            metric: 'WAVE',
          },
        })
      );
      notify(`Sapaan persahabatan dikirim ke ${targetUser.displayName || targetUser.username}!`, 'success');
    },
    [friendships, leaderboard, notify, resolvedUser, upsertFriendshipState]
  );

  const getUserPrivacy = useCallback(
    (targetDiscordId) => {
      const id = String(targetDiscordId || '').trim();
      if (!id) return { ...DEFAULT_PRIVACY_SETTINGS };
      const lbRec = leaderboard.find((m) => m.discordId === id || m.id === id);
      const override = privacyOverrides[id];
      if (override && typeof override === 'object') {
        return resolveUserPrivacySettings({ privacySettings: { ...(lbRec?.privacySettings || {}), ...override } });
      }
      return resolveUserPrivacySettings(lbRec);
    },
    [leaderboard, privacyOverrides]
  );

  const myPrivacySettings = useMemo(
    () => (resolvedUser?.discordId ? getUserPrivacy(resolvedUser.discordId) : { ...DEFAULT_PRIVACY_SETTINGS }),
    [resolvedUser, getUserPrivacy]
  );

  const updatePrivacySettings = useCallback(
    async (patch) => {
      if (!resolvedUser?.discordId) {
        setAuthModalOpen(true);
        return;
      }
      const meId = resolvedUser.discordId;
      const next = resolveUserPrivacySettings({
        privacySettings: {
          ...myPrivacySettings,
          ...patch,
        },
      });
      setPrivacyOverrides((prev) => {
        const nextMap = { ...prev, [meId]: next };
        try {
          localStorage.setItem('amphoreus_privacy_v1', JSON.stringify(nextMap));
        } catch {
          // Ignore storage error
        }
        return nextMap;
      });
      await mutateLeaderboardRecord(meId, () => ({ privacySettings: next }), resolvedUser);
    },
    [mutateLeaderboardRecord, myPrivacySettings, resolvedUser]
  );

  const getMemberStatus = useCallback(
    (targetDiscordId) => {
      const id = String(targetDiscordId || '').trim();
      const lbRec = id ? leaderboard.find((m) => m.discordId === id || m.id === id) : null;
      const staffRec = id ? staff.find((s) => s.discordId === id || s.id === id) : null;
      const isSelf = Boolean(resolvedUser?.discordId && id && resolvedUser.discordId === id);
      const localPref = id ? statusOverrides[id] : null;
      return resolveUserStatus({
        presencePreference: localPref || lbRec?.presencePreference || 'auto',
        discordStatus: lbRec?.discordStatus || staffRec?.status || '',
        discordActivity: lbRec?.discordActivity || staffRec?.discordActivity || '',
        isSelf,
      });
    },
    [leaderboard, staff, resolvedUser, statusOverrides]
  );

  const myStatusState = useMemo(
    () => (resolvedUser?.discordId ? getMemberStatus(resolvedUser.discordId) : resolveUserStatus({ isSelf: false })),
    [resolvedUser, getMemberStatus]
  );

  const updateUserStatusPreference = useCallback(
    async (nextMode) => {
      if (!resolvedUser?.discordId) {
        setAuthModalOpen(true);
        return;
      }
      const allowed = new Set(['auto', 'online', 'idle', 'dnd', 'invisible']);
      const normalizedMode = allowed.has(String(nextMode)) ? String(nextMode) : 'auto';
      const meId = resolvedUser.discordId;
      setStatusOverrides((prev) => {
        const nextMap = { ...prev, [meId]: normalizedMode };
        try {
          localStorage.setItem('amphoreus_user_status_v1', JSON.stringify(nextMap));
        } catch {
          // Ignore storage errors
        }
        return nextMap;
      });
      await mutateLeaderboardRecord(
        meId,
        () => ({
          presencePreference: normalizedMode,
          manualStatus: normalizedMode === 'auto' ? '' : normalizedMode,
        }),
        resolvedUser
      );
    },
    [mutateLeaderboardRecord, resolvedUser]
  );

  // Enforce Auto Reject Friends automatically on incoming pending requests
  useEffect(() => {
    if (!resolvedUser?.discordId || !myPrivacySettings.autoRejectFriends) return;
    if (incomingFriendRequests.length === 0) return;

    const pendingIds = incomingFriendRequests
      .map((req) => req.friendshipDoc?.id)
      .filter(Boolean);
    if (pendingIds.length === 0) return;

    const idSet = new Set(pendingIds);
    const timer = window.setTimeout(async () => {
      setFriendships((prev) => {
        const next = prev.filter((f) => !idSet.has(f.id));
        persistAndBroadcast({ friendships: next });
        return next;
      });
      if (databaseEnabled) {
        await Promise.all(pendingIds.map((pid) => dbDeleteDoc('friendships', pid).catch(() => {})));
      }
    }, 120);

    return () => window.clearTimeout(timer);
  }, [
    databaseEnabled,
    incomingFriendRequests,
    myPrivacySettings.autoRejectFriends,
    persistAndBroadcast,
    resolvedUser?.discordId,
  ]);

  const autoClaimableQuests = useMemo(() => {
    const uid = resolvedUser?.discordId;
    if (!uid || !myPrivacySettings.autoClaimQuest) return [];
    const adv = adventurers.find((a) => a.discordId === uid);
    if (!adv) return [];
    const memberRec = leaderboard.find((m) => m.discordId === uid);
    const rep = memberRec?.reputation ?? 0;
    return quests.filter((q) => {
      if (q.cycle !== 'daily' && q.cycle !== 'weekly') return false;
      if (!q.metricType || q.metricType === 'manual') return false;
      return evaluateQuestState(q, memberRec, adv, rep).canClaim;
    });
  }, [adventurers, leaderboard, myPrivacySettings.autoClaimQuest, quests, resolvedUser?.discordId]);

  // Enforce Auto-Claim Quest automatically when enabled and Daily/Weekly target completes
  useEffect(() => {
    if (!resolvedUser?.discordId || !myPrivacySettings.autoClaimQuest) return undefined;
    if (autoClaimableQuests.length === 0 || autoClaimInFlightRef.current) return undefined;

    const timer = window.setTimeout(async () => {
      if (autoClaimInFlightRef.current) return;
      autoClaimInFlightRef.current = true;
      try {
        await applyQuestClaimBatch({ questsToClaim: autoClaimableQuests, isAuto: true });
      } finally {
        autoClaimInFlightRef.current = false;
      }
    }, 150);

    return () => window.clearTimeout(timer);
  }, [applyQuestClaimBatch, autoClaimableQuests, myPrivacySettings.autoClaimQuest, resolvedUser?.discordId]);

  // ---------------- Realtime Website Live Chat (DM antar User) ----------------
  const activeChatThreadId = useMemo(() => {
    const meId = resolvedUser?.discordId;
    if (!meId || !activeChatTargetId || meId === activeChatTargetId) return '';
    return buildFriendshipId(meId, activeChatTargetId);
  }, [resolvedUser?.discordId, activeChatTargetId]);

  useEffect(() => {
    if (!databaseEnabled) return undefined;
    const meId = resolvedUser?.discordId;
    if (!meId) return undefined;
    return subscribeWhereCollection(
      'chatThreads',
      'participants',
      'array-contains',
      meId,
      (items) => {
        setChatNowMs(Date.now());
        setChatThreads(items || []);
      },
      (err) => setDatabaseError(err?.message || 'Chat thread sync error')
    );
  }, [databaseEnabled, resolvedUser?.discordId]);

  useEffect(() => {
    if (!databaseEnabled || !activeChatThreadId) return undefined;
    return subscribeWhereCollection(
      'chatMessages',
      'threadId',
      '==',
      activeChatThreadId,
      (items) => {
        setChatMessages((prev) => {
          const otherThreads = prev.filter((m) => m.threadId !== activeChatThreadId);
          const remoteItems = items || [];
          const pendingOrFailedLocal = prev.filter(
            (m) =>
              m.threadId === activeChatThreadId &&
              (m.deliveryStatus === 'failed' || m.deliveryStatus === 'sending') &&
              !remoteItems.some((remote) => remote.id === m.id)
          );
          return [...otherThreads, ...remoteItems, ...pendingOrFailedLocal];
        });
      },
      (err) => setDatabaseError(err?.message || 'Chat message sync error')
    );
  }, [databaseEnabled, activeChatThreadId]);

  // Keep typing clock fresh while any chat thread shows active typing
  const hasAnyTyping = useMemo(
    () =>
      chatThreads.some((t) =>
        Object.values(t.typingAt || {}).some((iso) => Boolean(iso))
      ),
    [chatThreads]
  );

  useEffect(() => {
    if (!hasAnyTyping) return undefined;
    const id = window.setInterval(() => {
      setChatNowMs(Date.now());
    }, 2000);
    return () => window.clearInterval(id);
  }, [hasAnyTyping]);

  const sortedChatThreads = useMemo(() => {
    const meId = resolvedUser?.discordId;
    if (!meId) return [];
    return chatThreads
      .filter((t) => Array.isArray(t.participants) && t.participants.includes(meId))
      .map((t) => {
        const otherId = t.participants.find((id) => id !== meId) || '';
        const dirMatch = citizenDirectory.find((c) => c.discordId === otherId);
        const snap = t.profiles?.[otherId] || {};
        const counterpart = {
          discordId: otherId,
          username: dirMatch?.username || snap.username || 'citizen',
          displayName: dirMatch?.displayName || snap.displayName || snap.username || 'Member',
          avatar: dirMatch?.avatar || snap.avatar || '',
          tier: dirMatch?.tier || snap.tier || 'Mortal',
          hasGodRole: Boolean(dirMatch?.hasGodRole),
        };
        const rawUnread = t.unreadBy?.[meId];
        const lastMsgMs = Math.max(
          toTimestampMs(t.lastMessageAt),
          !t.lastMessageSenderId || t.lastMessageSenderId === meId ? 0 : toTimestampMs(t._serverSyncedAt)
        );
        const myReadMs = toTimestampMs(t.lastReadAt?.[meId]);
        let unreadCount = 0;
        if (rawUnread !== undefined && rawUnread !== null) {
          unreadCount = Math.max(0, Number(rawUnread) || 0);
        } else if (t.lastMessageSenderId && t.lastMessageSenderId !== meId) {
          if (!myReadMs || lastMsgMs > myReadMs) {
            unreadCount = 1;
          }
        }
        const localClearedMs = Number(locallyClearedThreads[`${meId}__${t.id}`]) || 0;
        if (localClearedMs > 0 && (localClearedMs >= lastMsgMs || lastMsgMs === 0)) {
          unreadCount = 0;
        }
        const otherPrivacy = getUserPrivacy(otherId);
        const typingIso = t.typingAt?.[otherId];
        const typingFresh =
          Boolean(typingIso) &&
          chatNowMs - new Date(typingIso).getTime() < 6000 &&
          otherPrivacy.showTypingIndicator;
        return {
          ...t,
          otherId,
          counterpart,
          unreadCount,
          isOtherTyping: typingFresh,
        };
      })
      .filter((t) => Boolean(t.otherId))
      .sort(
        (a, b) =>
          Math.max(toTimestampMs(b.lastMessageAt), toTimestampMs(b.updatedAt), toTimestampMs(b.createdAt)) -
          Math.max(toTimestampMs(a.lastMessageAt), toTimestampMs(a.updatedAt), toTimestampMs(a.createdAt))
      );
  }, [chatThreads, resolvedUser?.discordId, citizenDirectory, getUserPrivacy, chatNowMs, locallyClearedThreads]);

  const totalUnreadChatMessages = useMemo(
    () => sortedChatThreads.reduce((sum, t) => sum + (t.unreadCount || 0), 0),
    [sortedChatThreads]
  );

  const activeThreadMessages = useMemo(() => {
    if (!activeChatThreadId) return [];
    return chatMessages
      .filter((m) => m.threadId === activeChatThreadId)
      .sort((a, b) => compareChatMessages(a, b, databaseEnabled));
  }, [chatMessages, activeChatThreadId, databaseEnabled]);

  const getChatAccessForTarget = useCallback(
    (targetDiscordId) => {
      const meId = resolvedUser?.discordId || '';
      const rel = getRelationshipState(friendships, meId, targetDiscordId);
      const targetPrivacy = getUserPrivacy(targetDiscordId);
      return evaluateChatAccess({
        viewerId: meId,
        targetId: targetDiscordId,
        targetPrivacy,
        relationKind: rel.kind,
      });
    },
    [friendships, getUserPrivacy, resolvedUser?.discordId]
  );

  const markChatThreadRead = useCallback(
    async (targetDiscordId) => {
      const meId = resolvedUser?.discordId;
      const otherId = String(targetDiscordId || '').trim();
      if (!meId || !otherId || meId === otherId) return;
      const pairId = buildFriendshipId(meId, otherId);
      const thread = chatThreads.find((t) => t.id === pairId);

      // Clear active DM toast notification immediately once user opens the chat
      setToast((prev) =>
        prev && String(prev.message || '').startsWith('Pesan baru dari ') ? null : prev
      );

      const latestMsgMsInMemory = chatMessages
        .filter((m) => m.threadId === pairId && m.deliveryStatus !== 'failed')
        .reduce((maxMs, m) => Math.max(maxMs, getChatMessageTimeMs(m)), 0);
      const lastMsgTime = Math.max(
        toTimestampMs(thread?.lastMessageAt),
        latestMsgMsInMemory,
        thread?.lastMessageSenderId === otherId ? toTimestampMs(thread?._serverSyncedAt) : 0
      );
      const safeReadMs = Math.max(Date.now(), lastMsgTime);
      const nowIso = new Date(safeReadMs).toISOString();

      setLocallyClearedThreads((prev) => {
        const key = `${meId}__${pairId}`;
        if ((prev[key] || 0) >= safeReadMs) return prev;
        return { ...prev, [key]: safeReadMs };
      });

      if (!thread) return;

      const rawUnread = thread.unreadBy?.[meId];
      const hasUnread =
        rawUnread !== undefined && rawUnread !== null
          ? Number(rawUnread) > 0
          : thread.lastMessageSenderId === otherId;
      const canEmitReceipt = myPrivacySettings.showReadReceipts;
      const myLastRead = toTimestampMs(thread.lastReadAt?.[meId]);
      const needsReceipt =
        canEmitReceipt &&
        (thread.lastMessageSenderId === otherId || latestMsgMsInMemory > 0) &&
        (!myLastRead || lastMsgTime > myLastRead);

      if (!hasUnread && !needsReceipt && rawUnread === 0) return;

      const updated = {
        ...thread,
        unreadBy: {
          ...(thread.unreadBy || {}),
          [meId]: 0,
        },
        lastReadAt: canEmitReceipt
          ? {
              ...(thread.lastReadAt || {}),
              [meId]: nowIso,
            }
          : thread.lastReadAt || {},
      };

      setChatThreads((prev) => {
        const next = prev.map((t) => (t.id === pairId ? updated : t));
        persistAndBroadcast({ chatThreads: next });
        return next;
      });
      if (databaseEnabled) {
        await dbSetDoc('chatThreads', pairId, {
          unreadBy: updated.unreadBy,
          ...(canEmitReceipt ? { lastReadAt: updated.lastReadAt } : {}),
        }).catch(() => {});
      }
    },
    [
      chatMessages,
      chatThreads,
      databaseEnabled,
      myPrivacySettings.showReadReceipts,
      persistAndBroadcast,
      resolvedUser?.discordId,
    ]
  );

  // Mark active open chat thread read immediately when opened or when new message arrives
  const activeOpenThreadLastAt =
    sortedChatThreads.find((t) => t.otherId === activeChatTargetId)?.lastMessageAt || '';
  const activeOpenThreadUnread =
    sortedChatThreads.find((t) => t.otherId === activeChatTargetId)?.unreadCount || 0;

  useEffect(() => {
    if (!chatDrawerOpen || !activeChatTargetId) return undefined;
    const syncReadNow = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      markChatThreadRead(activeChatTargetId);
    };
    syncReadNow();
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', syncReadNow);
    }
    window.addEventListener('focus', syncReadNow);
    return () => {
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', syncReadNow);
      }
      window.removeEventListener('focus', syncReadNow);
    };
  }, [
    activeChatTargetId,
    chatDrawerOpen,
    activeThreadMessages.length,
    activeOpenThreadLastAt,
    activeOpenThreadUnread,
    markChatThreadRead,
  ]);

  // Reflect unread Live Chat messages in browser tab title
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const baseTitle = 'Amphoreus Universe | Discord Community';
    if (totalUnreadChatMessages > 0) {
      const badge = totalUnreadChatMessages > 99 ? '99+' : totalUnreadChatMessages;
      document.title = `(${badge}) Pesan Belum Dibaca · ${baseTitle}`;
    } else {
      document.title = baseTitle;
    }
  }, [totalUnreadChatMessages]);

  // Toast alert for newly incoming DMs (respects muteChatAlerts)
  useEffect(() => {
    const meId = resolvedUser?.discordId;
    if (!meId) return;
    if (!threadsHydratedRef.current) {
      if (sortedChatThreads.length > 0 || !databaseEnabled) {
        for (const t of sortedChatThreads) {
          seenThreadMsgAtRef.current.set(t.id, t.lastMessageAt || '');
        }
        threadsHydratedRef.current = true;
      }
      return;
    }

    const pendingAlerts = [];
    for (const t of sortedChatThreads) {
      const prevAt = seenThreadMsgAtRef.current.get(t.id) || '';
      const nextAt = t.lastMessageAt || '';
      if (nextAt && nextAt !== prevAt) {
        seenThreadMsgAtRef.current.set(t.id, nextAt);
        const isIncoming = t.lastMessageSenderId && t.lastMessageSenderId !== meId;
        const isOpenHere = chatDrawerOpen && activeChatTargetId === t.otherId;
        if (isIncoming && !isOpenHere && !myPrivacySettings.muteChatAlerts) {
          pendingAlerts.push(
            `Pesan baru dari ${t.counterpart.displayName}: ${(t.lastMessageText || '').slice(0, 48)}`
          );
        }
      }
    }
    if (pendingAlerts.length === 0) return undefined;
    const alertMsg = pendingAlerts[0];
    const timer = window.setTimeout(() => {
      notify(alertMsg, 'info');
    }, 40);
    return () => window.clearTimeout(timer);
  }, [
    activeChatTargetId,
    chatDrawerOpen,
    databaseEnabled,
    myPrivacySettings.muteChatAlerts,
    notify,
    resolvedUser?.discordId,
    sortedChatThreads,
  ]);

  const openChatWithUser = useCallback(
    (targetOrId = null) => {
      if (!resolvedUser) {
        setAuthModalOpen(true);
        return;
      }
      if (!isGuildRegistered) {
        promptGuildGate('Daftar Adventurer Guild terlebih dahulu untuk membuka Live Chat.');
        return;
      }
      const nextTargetId =
        typeof targetOrId === 'string'
          ? targetOrId.trim()
          : String(targetOrId?.discordId || targetOrId?.id || '').trim();
      if (nextTargetId && nextTargetId !== resolvedUser.discordId) {
        setActiveChatTargetId(nextTargetId);
        markChatThreadRead(nextTargetId);
      } else {
        setActiveChatTargetId(null);
      }
      setChatDrawerOpen(true);
    },
    [isGuildRegistered, markChatThreadRead, promptGuildGate, resolvedUser]
  );

  const sendDirectMessage = useCallback(
    async ({ targetDiscordId, text, replyTo = null, existingLocalId = null }) => {
      if (!resolvedUser) {
        setAuthModalOpen(true);
        return { ok: false };
      }
      if (!isGuildRegistered) {
        promptGuildGate();
        return { ok: false };
      }
      const targetId = String(targetDiscordId || '').trim();
      const access = getChatAccessForTarget(targetId);
      if (!access.allowed) {
        notify(access.reason, 'error');
        return { ok: false, reason: access.reason };
      }
      const cleanText = String(text || '').trim().slice(0, 1000);
      if (!cleanText) return { ok: false };

      const meId = resolvedUser.discordId;
      const pairId = buildFriendshipId(meId, targetId);
      const targetUser = citizenDirectory.find((c) => c.discordId === targetId) || { discordId: targetId };
      const localThread = chatThreads.find((t) => t.id === pairId);
      const existingThread =
        localThread || (databaseEnabled ? await dbGetDoc('chatThreads', pairId).catch(() => null) : null);

      const latestConfirmedMs = chatMessages
        .filter((m) => m.threadId === pairId && m.deliveryStatus !== 'failed')
        .reduce((maxMs, m) => Math.max(maxMs, getChatMessageTimeMs(m)), 0);
      const nowRealMs = Date.now();
      const monotonicMs = Math.max(nowRealMs, latestConfirmedMs + 1);
      const nowIso = new Date(monotonicMs).toISOString();

      const dbMessagePayload = {
        threadId: pairId,
        participants: [meId, targetId].sort(),
        senderId: meId,
        senderName: resolvedUser.displayName,
        senderAvatar: resolvedUser.avatar,
        text: cleanText,
        replyTo: replyTo
          ? {
              id: replyTo.id,
              senderName: replyTo.senderName,
              text: String(replyTo.text || '').slice(0, 110),
            }
          : null,
        deleted: false,
        sentAfterMs: latestConfirmedMs,
        clientSeq: nowRealMs,
        createdAt: nowIso,
      };
      const localId =
        existingLocalId || `msg-${nowRealMs}-${Math.random().toString(36).slice(2, 7)}`;
      const newMsg = {
        id: localId,
        ...dbMessagePayload,
        deliveryStatus: databaseEnabled ? 'sending' : 'sent',
      };

      const nextUnread = {
        ...(existingThread?.unreadBy || {}),
        [meId]: 0,
        [targetId]: (Number(existingThread?.unreadBy?.[targetId]) || 0) + 1,
      };

      const nextReadAt = myPrivacySettings.showReadReceipts
        ? { ...(existingThread?.lastReadAt || {}), [meId]: nowIso }
        : existingThread?.lastReadAt || {};

      const nextThread = {
        id: pairId,
        participants: [meId, targetId].sort(),
        profiles: {
          [meId]: buildProfileSnapshot(resolvedUser),
          [targetId]: buildProfileSnapshot(targetUser),
        },
        lastMessageText: cleanText,
        lastMessageSenderId: meId,
        lastMessageAt: nowIso,
        unreadBy: nextUnread,
        lastReadAt: nextReadAt,
        typingAt: {
          ...(existingThread?.typingAt || {}),
          [meId]: '',
        },
        createdAt: existingThread?.createdAt || nowIso,
        updatedAt: nowIso,
      };

      setChatMessages((prev) => {
        const exists = prev.some((m) => m.id === localId);
        const nextMsgs = exists
          ? prev.map((m) => (m.id === localId ? { ...newMsg, errorReason: '' } : m))
          : [...prev, newMsg];
        persistAndBroadcast({ chatMessages: nextMsgs });
        return nextMsgs;
      });

      if (!databaseEnabled) {
        seenThreadMsgAtRef.current.set(pairId, nowIso);
        const nextThreads = [nextThread, ...chatThreads.filter((t) => t.id !== pairId)];
        setChatThreads(nextThreads);
        persistAndBroadcast({ chatThreads: nextThreads });
        return { ok: true };
      }

      try {
        const createdId = await dbCreateDoc('chatMessages', {
          ...dbMessagePayload,
          serverCreatedAt: getServerTimestampSentinel(),
        });
        if (createdId) {
          setChatMessages((prev) => {
            const hasRemoteCopy = prev.some((m) => m.id === createdId);
            if (hasRemoteCopy) {
              return prev.filter((m) => m.id !== localId);
            }
            return prev.map((m) =>
              m.id === localId ? { ...m, id: createdId, deliveryStatus: 'sent' } : m
            );
          });
        }
        seenThreadMsgAtRef.current.set(pairId, nowIso);
        setLocallyClearedThreads((prev) => ({
          ...prev,
          [`${meId}__${pairId}`]: Math.max(prev[`${meId}__${pairId}`] || 0, monotonicMs),
        }));
        setChatThreads((prev) => [nextThread, ...prev.filter((t) => t.id !== pairId)]);
        await dbSetDoc('chatThreads', pairId, nextThread);
        setDatabaseError(null);

        if (botConfig.chatDmNotifyEnabled !== false && /^\d{17,22}$/.test(targetId)) {
          queueBotOutbox('CHAT_MESSAGE_NOTIFY', {
            threadId: pairId,
            messageId: createdId || localId,
            senderId: meId,
            senderName: resolvedUser.displayName,
            senderUsername: resolvedUser.username,
            senderAvatar: resolvedUser.avatar,
            senderTier: resolvedUser.tier,
            receiverId: targetId,
            receiverName: targetUser.displayName || targetUser.username || 'Member',
            previewText: cleanText.slice(0, 180),
            createdAt: nowIso,
          }).catch(() => {});
        }
        return { ok: true };
      } catch (err) {
        const errMsg = err?.message || 'Pesan gagal terkirim ke server.';
        setChatMessages((prev) =>
          prev.map((m) =>
            m.id === localId ? { ...m, deliveryStatus: 'failed', errorReason: errMsg } : m
          )
        );
        setDatabaseError(errMsg);
        notify(`Pesan tidak terkirim: ${errMsg}`, 'error');
        return { ok: false, failedId: localId, reason: errMsg };
      }
    },
    [
      botConfig.chatDmNotifyEnabled,
      buildProfileSnapshot,
      chatMessages,
      chatThreads,
      citizenDirectory,
      databaseEnabled,
      getChatAccessForTarget,
      isGuildRegistered,
      myPrivacySettings.showReadReceipts,
      notify,
      persistAndBroadcast,
      promptGuildGate,
      resolvedUser,
    ]
  );

  const retryDirectMessage = useCallback(
    async (failedMsgId) => {
      const targetMsg = chatMessages.find(
        (m) => m.id === failedMsgId && m.senderId === resolvedUser?.discordId
      );
      if (!targetMsg || !activeChatTargetId) return { ok: false };
      return sendDirectMessage({
        targetDiscordId: activeChatTargetId,
        text: targetMsg.text,
        replyTo: targetMsg.replyTo || null,
        existingLocalId: targetMsg.id,
      });
    },
    [activeChatTargetId, chatMessages, resolvedUser?.discordId, sendDirectMessage]
  );

  const setChatTypingState = useCallback(
    async (targetDiscordId, isTyping) => {
      const meId = resolvedUser?.discordId;
      const targetId = String(targetDiscordId || '').trim();
      if (!meId || !targetId || meId === targetId) return;
      if (isTyping && !myPrivacySettings.showTypingIndicator) return;
      const access = getChatAccessForTarget(targetId);
      if (!access.allowed) return;

      const pairId = buildFriendshipId(meId, targetId);
      const thread = chatThreads.find((t) => t.id === pairId);
      if (!thread) return;

      const now = Date.now();
      const lastSent = typingThrottleRef.current.get(pairId) || 0;
      if (isTyping && now - lastSent < 2200) return;
      typingThrottleRef.current.set(pairId, isTyping ? now : 0);

      const typingIso = isTyping ? new Date(now).toISOString() : '';
      const nextTyping = {
        ...(thread.typingAt || {}),
        [meId]: typingIso,
      };
      setChatThreads((prev) => {
        const next = prev.map((t) => (t.id === pairId ? { ...t, typingAt: nextTyping } : t));
        persistAndBroadcast({ chatThreads: next });
        return next;
      });
      if (databaseEnabled) {
        await dbSetDoc('chatThreads', pairId, { typingAt: nextTyping }).catch(() => {});
      }
    },
    [
      chatThreads,
      databaseEnabled,
      getChatAccessForTarget,
      myPrivacySettings.showTypingIndicator,
      persistAndBroadcast,
      resolvedUser?.discordId,
    ]
  );

  const deleteDirectMessage = useCallback(
    async (messageId) => {
      const meId = resolvedUser?.discordId;
      if (!meId || !messageId) return;
      const targetMsg = chatMessages.find((m) => m.id === messageId);
      if (!targetMsg || targetMsg.senderId !== meId || targetMsg.deleted) return;

      const nextMsgs = chatMessages.map((m) =>
        m.id === messageId ? { ...m, deleted: true, text: '' } : m
      );
      setChatMessages(nextMsgs);

      const thread = chatThreads.find((t) => t.id === targetMsg.threadId);
      let nextThreads = chatThreads;
      const isLatest = thread && thread.lastMessageAt === targetMsg.createdAt;
      if (isLatest) {
        nextThreads = chatThreads.map((t) =>
          t.id === thread.id ? { ...t, lastMessageText: 'Pesan ditarik oleh pengirim' } : t
        );
        setChatThreads(nextThreads);
      }
      persistAndBroadcast({ chatMessages: nextMsgs, chatThreads: nextThreads });

      if (databaseEnabled) {
        await dbUpdateDoc('chatMessages', messageId, { deleted: true, text: '' }).catch(() => {});
        if (isLatest && thread) {
          await dbUpdateDoc('chatThreads', thread.id, {
            lastMessageText: 'Pesan ditarik oleh pengirim',
          }).catch(() => {});
        }
      }
    },
    [chatMessages, chatThreads, databaseEnabled, persistAndBroadcast, resolvedUser?.discordId]
  );

  const updateBotConfig = useCallback(
    async (patch) => {
      const latest = botConfigRef.current || INITIAL_BOT_CONFIG;
      const nowIso = new Date().toISOString();
      const actorName = resolvedUser?.displayName || 'GOD Admin';
      const nextConfig = {
        ...latest,
        ...patch,
        channels: { ...(latest.channels || {}), ...(patch.channels || {}) },
        roles: { ...(latest.roles || {}), ...(patch.roles || {}) },
        rankRoles: { ...(latest.rankRoles || {}), ...(patch.rankRoles || {}) },
        updatedBy: actorName,
        updatedAt: nowIso,
      };
      botConfigRef.current = nextConfig;
      setBotConfig(nextConfig);
      persistAndBroadcast({ botConfig: nextConfig });

      if (databaseEnabled) {
        const dbPatch = {
          ...patch,
          ...(patch.channels ? { channels: nextConfig.channels } : {}),
          ...(patch.roles ? { roles: nextConfig.roles } : {}),
          ...(patch.rankRoles ? { rankRoles: nextConfig.rankRoles } : {}),
          updatedBy: actorName,
          updatedAt: nowIso,
        };
        try {
          await dbSetDoc('system', 'botConfig', dbPatch);
          setDatabaseError(null);
        } catch (err) {
          botConfigRef.current = latest;
          setBotConfig(latest);
          const msg = err?.message || 'Gagal menyimpan Setting Bot ke server.';
          setDatabaseError(msg);
          notify(`Gagal menyimpan Setting Bot: ${msg}`, 'error');
          return false;
        }
      }
      if (patch.shopDiscounts) {
        const discountSummary = buildDiscountNotificationSummary(latest.shopDiscounts, nextConfig.shopDiscounts);
        if (discountSummary) {
          emitWebsiteNotification({
            category: 'discount',
            scope: 'global',
            title: discountSummary.title,
            message: discountSummary.message,
            badgeText: discountSummary.badgeText,
            linkPage: 'shop',
          });
        }
      }
      notify('Bot settings saved & synchronized.', 'success');
      return true;
    },
    [databaseEnabled, emitWebsiteNotification, notify, persistAndBroadcast, resolvedUser]
  );

  const userNotifications = useMemo(() => {
    const uid = resolvedUser?.discordId || '';
    return [...(notifications || [])]
      .filter((n) => isNotificationVisibleToUser(n, uid))
      .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0))
      .slice(0, 80)
      .map((n) => ({
        ...n,
        isRead: isNotificationReadByUser(n, uid, localReadNotifIds),
      }));
  }, [notifications, resolvedUser?.discordId, localReadNotifIds]);

  const unreadNotificationsCount = useMemo(
    () => userNotifications.filter((n) => !n.isRead).length,
    [userNotifications]
  );

  const persistLocalReadNotifSet = useCallback((nextSet) => {
    try {
      localStorage.setItem('amphoreus_notif_read_v1', JSON.stringify([...nextSet].slice(-200)));
    } catch {
      // Ignore storage error
    }
  }, []);

  const markNotificationRead = useCallback(
    async (notifId) => {
      if (!notifId) return;
      const uid = resolvedUser?.discordId || '';
      setLocalReadNotifIds((prev) => {
        const next = new Set(prev);
        next.add(notifId);
        persistLocalReadNotifSet(next);
        return next;
      });
      if (!uid) return;
      const targetNotif = notifications.find((n) => n.id === notifId);
      const prevReadBy = Array.isArray(targetNotif?.readBy) ? targetNotif.readBy : [];
      if (prevReadBy.includes(uid)) return;
      const nextReadBy = [...prevReadBy, uid].slice(-180);
      setNotifications((prev) => {
        const next = prev.map((n) => (n.id === notifId ? { ...n, readBy: nextReadBy } : n));
        persistAndBroadcast({ notifications: next });
        return next;
      });
      if (databaseEnabled && targetNotif) {
        dbUpdateDoc('notifications', notifId, { readBy: nextReadBy }).catch(() => {});
      }
    },
    [databaseEnabled, notifications, persistAndBroadcast, persistLocalReadNotifSet, resolvedUser?.discordId]
  );

  const markAllNotificationsRead = useCallback(async () => {
    const uid = resolvedUser?.discordId || '';
    const unreadItems = userNotifications.filter((n) => !n.isRead);
    if (unreadItems.length === 0) return;

    const unreadIds = new Set(unreadItems.map((n) => n.id));
    setLocalReadNotifIds((prev) => {
      const next = new Set(prev);
      unreadIds.forEach((id) => next.add(id));
      persistLocalReadNotifSet(next);
      return next;
    });

    if (!uid) return;
    setNotifications((prev) => {
      const next = prev.map((n) => {
        if (!unreadIds.has(n.id)) return n;
        const cur = Array.isArray(n.readBy) ? n.readBy : [];
        return cur.includes(uid) ? n : { ...n, readBy: [...cur, uid].slice(-180) };
      });
      persistAndBroadcast({ notifications: next });
      return next;
    });

    if (databaseEnabled) {
      await Promise.all(
        unreadItems.slice(0, 40).map((item) => {
          const cur = Array.isArray(item.readBy) ? item.readBy : [];
          if (cur.includes(uid)) return Promise.resolve();
          return dbUpdateDoc('notifications', item.id, { readBy: [...cur, uid].slice(-180) }).catch(() => {});
        })
      );
    }
    notify('Semua notifikasi ditandai sudah dibaca.', 'info');
  }, [databaseEnabled, notify, persistAndBroadcast, persistLocalReadNotifSet, resolvedUser?.discordId, userNotifications]);

  const dismissNotification = useCallback(
    async (notifId) => {
      if (!notifId) return;
      const uid = resolvedUser?.discordId || '';
      const targetNotif = notifications.find((n) => n.id === notifId);
      if (targetNotif && targetNotif.scope === 'user' && databaseEnabled) {
        setNotifications((prev) => {
          const next = prev.filter((n) => n.id !== notifId);
          persistAndBroadcast({ notifications: next });
          return next;
        });
        dbDeleteDoc('notifications', notifId).catch(() => {});
        return;
      }
      if (!uid) return;
      const prevDismissed = Array.isArray(targetNotif?.dismissedBy) ? targetNotif.dismissedBy : [];
      const nextDismissed = prevDismissed.includes(uid) ? prevDismissed : [...prevDismissed, uid].slice(-180);
      setNotifications((prev) => {
        const next = prev.map((n) =>
          n.id === notifId ? { ...n, dismissedBy: nextDismissed } : n
        );
        persistAndBroadcast({ notifications: next });
        return next;
      });
      if (databaseEnabled && targetNotif) {
        dbUpdateDoc('notifications', notifId, { dismissedBy: nextDismissed }).catch(() => {});
      }
    },
    [databaseEnabled, notifications, persistAndBroadcast, resolvedUser?.discordId]
  );

  const clearReadNotifications = useCallback(async () => {
    const uid = resolvedUser?.discordId || '';
    if (!uid) return;
    const readItems = userNotifications.filter((n) => n.isRead);
    if (readItems.length === 0) return;
    const readIds = new Set(readItems.map((n) => n.id));

    setNotifications((prev) => {
      const next = prev
        .filter((n) => !(readIds.has(n.id) && n.scope === 'user'))
        .map((n) => {
          if (!readIds.has(n.id) || n.scope === 'user') return n;
          const prevDismissed = Array.isArray(n.dismissedBy) ? n.dismissedBy : [];
          return prevDismissed.includes(uid) ? n : { ...n, dismissedBy: [...prevDismissed, uid].slice(-180) };
        });
      persistAndBroadcast({ notifications: next });
      return next;
    });

    if (databaseEnabled) {
      await Promise.all(
        readItems.slice(0, 40).map((item) => {
          if (item.scope === 'user') {
            return dbDeleteDoc('notifications', item.id).catch(() => {});
          }
          const prevDismissed = Array.isArray(item.dismissedBy) ? item.dismissedBy : [];
          if (prevDismissed.includes(uid)) return Promise.resolve();
          return dbUpdateDoc('notifications', item.id, {
            dismissedBy: [...prevDismissed, uid].slice(-180),
          }).catch(() => {});
        })
      );
    }
    notify('Notifikasi yang sudah dibaca dibersihkan.', 'info');
  }, [databaseEnabled, notify, persistAndBroadcast, resolvedUser?.discordId, userNotifications]);

  const triggerBotAction = useCallback(
    async (actionType, payload = {}) => {
      if (!databaseEnabled) {
        if (actionType === 'DISCONNECT_GUILD') {
          await updateBotConfig({ connected: false });
          setBotStatus((prev) => ({ ...prev, online: false }));
        } else if (actionType === 'CONNECT_GUILD') {
          await updateBotConfig({ connected: true });
          setBotStatus((prev) => ({ ...prev, online: true, lastHeartbeat: new Date().toISOString() }));
        } else {
          notify(`Preview mode: queued ${actionType} command.`, 'info');
        }
        return;
      }

      try {
        await queueBotOutbox(actionType, {
          ...payload,
          requestedBy: resolvedUser?.displayName || 'GOD Admin',
          requestedByDiscordId: resolvedUser?.discordId || '',
        });
        setDatabaseError(null);
        if (
          [
            'SYNC_GUILD',
            'SYNC_EMOJIS',
            'REGISTER_STAFF_EMOJI',
            'DEPLOY_GUILD_REGISTER_MESSAGE',
            'CONNECT_GUILD',
            'DISCONNECT_GUILD',
            'SYNC_ALL_RANK_ROLES',
          ].includes(actionType)
        ) {
          setTimeout(() => triggerImmediateSync('system'), 2000);
          setTimeout(() => triggerImmediateSync('system'), 4500);
        }
        notify(`Dispatched ${actionType} to Discord Bot.`, 'success');
        return true;
      } catch (err) {
        const msg = err?.message || `Gagal mengirim perintah ${actionType} ke server.`;
        setDatabaseError(msg);
        notify(`Gagal mengirim ke bot: ${msg}`, 'error');
        return false;
      }
    },
    [databaseEnabled, notify, resolvedUser, updateBotConfig]
  );

  const refreshDbSnapshot = useCallback(async () => {
    if (!databaseEnabled) return null;
    try {
      const snap = await fetchDbSnapshot();
      if (snap?.ok) {
        setDbSnapshot(snap);
        if (snap.metrics) {
          setDbMetrics({
            bot: snap.metrics.bot || { readsTotal: 0, writesTotal: 0, errorsTotal: 0, daily: {}, hourlyByDate: {}, byCollection: {} },
            web: snap.metrics.web || { readsTotal: 0, writesTotal: 0, errorsTotal: 0, daily: {}, hourlyByDate: {}, byCollection: {} },
            recentOps: Array.isArray(snap.metrics.recentOps) ? snap.metrics.recentOps : [],
            updatedAt: snap.metrics.updatedAt || null,
          });
        }
      }
      return snap;
    } catch (err) {
      notify(`Gagal mengambil ringkasan data server: ${err.message}`, 'error');
      return null;
    }
  }, [databaseEnabled, notify]);

  const resetDbTelemetry = useCallback(async () => {
    if (!databaseEnabled) {
      notify('Mode lokal aktif, metrik database server belum tersedia.', 'info');
      return false;
    }
    try {
      await resetMongoMetricsApi();
      setDbMetrics({
        bot: { readsTotal: 0, writesTotal: 0, errorsTotal: 0, daily: {}, hourlyByDate: {}, byCollection: {} },
        web: { readsTotal: 0, writesTotal: 0, errorsTotal: 0, daily: {}, hourlyByDate: {}, byCollection: {} },
        recentOps: [],
        updatedAt: new Date().toISOString(),
      });
      await refreshDbSnapshot();
      notify('Statistik baca dan tulis database berhasil direset.', 'success');
      return true;
    } catch (err) {
      notify(`Gagal mereset statistik database: ${err.message}`, 'error');
      return false;
    }
  }, [databaseEnabled, notify, refreshDbSnapshot]);

  const refreshSystemErrors = useCallback(async () => {
    if (!databaseEnabled) {
      setLocalErrorLogs(getLocalErrorsSnapshot());
      return true;
    }
    try {
      const doc = await dbGetDoc('system', 'errorLogs');
      const nextEntries = Array.isArray(doc?.entries) ? doc.entries : [];
      setRemoteErrorLogs(nextEntries);
      setKnownRemoteErrors(nextEntries);
      setErrorLogsUpdatedAt(doc?.updatedAt || new Date().toISOString());
      return true;
    } catch (err) {
      notify(`Gagal menyegarkan log error: ${err.message}`, 'error');
      return false;
    }
  }, [databaseEnabled, notify]);

  const clearSystemErrors = useCallback(async () => {
    clearLocalErrors();
    setLocalErrorLogs([]);
    setRemoteErrorLogs([]);
    setKnownRemoteErrors([]);
    if (!databaseEnabled) {
      notify('Log error lokal berhasil dibersihkan.', 'info');
      return true;
    }
    try {
      await clearRemoteErrorLogs();
      setErrorLogsUpdatedAt(new Date().toISOString());
      notify('Seluruh log error sistem berhasil dibersihkan.', 'success');
      return true;
    } catch (err) {
      notify(`Log lokal dibersihkan, namun gagal menghapus di server: ${err.message}`, 'error');
      return false;
    }
  }, [databaseEnabled, notify]);

  const seedMongoFromPreview = useCallback(async () => {
    if (!databaseEnabled) {
      notify('Aktifkan koneksi server di environment (.env / Vercel) terlebih dahulu.', 'info');
      return;
    }
    try {
      await dbSetDoc('system', 'botConfig', INITIAL_BOT_CONFIG);
      notify('Pengaturan default bot berhasil disinkronkan ke server.', 'success');
    } catch (err) {
      notify(`Gagal menyinkronkan pengaturan ke server: ${err.message}`, 'error');
    }
  }, [databaseEnabled, notify]);

  const resetPreviewData = useCallback(() => {
    if (databaseEnabled) {
      notify('Mode Server Live aktif, semua data dibaca langsung dari server.', 'info');
      return;
    }
    setStaff([]);
    setLeaderboard([]);
    setEvents([]);
    setAgenda([]);
    setAnnouncements([]);
    setGallery([]);
    setGamesConnections([]);
    setBotStatus(INITIAL_BOT_STATUS);
    setBotConfig(INITIAL_BOT_CONFIG);
    setActivityStats(INITIAL_ACTIVITY_STATS);
    setTitles([]);
    setQuests([]);
    setAdventurers([]);
    setReputationLogs([]);
    setFriendships([]);
    setChatThreads([]);
    setChatMessages([]);
    saveLocalStore({
      staff: [],
      leaderboard: [],
      events: [],
      agenda: [],
      announcements: [],
      gallery: [],
      gamesConnections: [],
      botStatus: INITIAL_BOT_STATUS,
      botConfig: INITIAL_BOT_CONFIG,
      activityStats: INITIAL_ACTIVITY_STATS,
      titles: [],
      quests: [],
      adventurers: [],
      reputationLogs: [],
      friendships: [],
      chatThreads: [],
      chatMessages: [],
    });
    notify('Cache lokal dibersihkan tanpa menyisakan data contoh.', 'info');
  }, [databaseEnabled, notify]);

  const exposedHydrationState = useMemo(
    () => ({
      ...hydrationState,
      oauthReady: oauthSettled,
    }),
    [hydrationState, oauthSettled]
  );

  const value = {
    // State
    staff: sortedStaff,
    leaderboard: sortedLeaderboard,
    chatLeaderboard: sortedChatLeaderboard,
    voiceLeaderboard: sortedVoiceLeaderboard,
    levelLeaderboard: sortedLevelLeaderboard,
    getMemberStanding,
    events,
    agenda,
    announcements: sortedAnnouncements,
    gallery,
    gamesConnections,
    botStatus: resolvedBotStatus,
    pingHistory,
    botConfig,
    activityStats,
    titles,
    quests,
    adventurers,
    reputationLogs,
    friendships,
    citizenDirectory,
    myFriends,
    incomingFriendRequests,
    outgoingFriendRequests,
    blockedRelations,
    getFriendRelation,
    myPrivacySettings,
    getUserPrivacy,
    updatePrivacySettings,
    myStatusState,
    getMemberStatus,
    updateUserStatusPreference,
    chatDrawerOpen,
    setChatDrawerOpen,
    activeChatTargetId,
    setActiveChatTargetId,
    activeChatThreadId,
    chatThreads: sortedChatThreads,
    activeThreadMessages,
    totalUnreadChatMessages,
    getChatAccessForTarget,
    openChatWithUser,
    markChatThreadRead,
    sendDirectMessage,
    retryDirectMessage,
    setChatTypingState,
    deleteDirectMessage,
    getTitleById,
    getMemberAdventurer,
    liveSyncSource,
    databaseEnabled,
    databaseError,
    clearDatabaseError: () => setDatabaseError(null),
    dbMetrics,
    dbSnapshot,
    systemErrors,
    errorLogsUpdatedAt,
    refreshSystemErrors,
    clearSystemErrors,
    clientDbStats: getClientDbStats(),
    refreshDbSnapshot,
    resetDbTelemetry,
    networkTelemetry,
    hydrationState: exposedHydrationState,
    networkSceneOpen,
    networkSceneCycle,
    dismissNetworkScene,
    replayNetworkScene,
    refreshNetworkTelemetry,

    // Navigation & UI
    activePage: effectiveActivePage,
    navigate,
    adminTab,
    setAdminTab,
    profileTargetId,
    setProfileTargetId,
    profileSectionTab,
    setProfileSectionTab,
    openProfilePage,
    theme,
    deviceTheme,
    themeMode,
    setThemeMode,
    toggleTheme,
    reducedMotion,
    setReducedMotion,
    commandPaletteOpen,
    setCommandPaletteOpen,
    authModalOpen,
    setAuthModalOpen,
    guildModalOpen: effectiveGuildModalOpen,
    guildPromptTick,
    setGuildModalOpen,
    promptGuildGate,
    telemetryOpen,
    setTelemetryOpen,
    settingsOpen,
    setSettingsOpen,
    userNotifications,
    unreadNotificationsCount,
    notificationsDrawerOpen,
    setNotificationsDrawerOpen,
    markNotificationRead,
    markAllNotificationsRead,
    dismissNotification,
    clearReadNotifications,
    toast,
    notify,

    // Auth & Guild Registration
    currentUser: resolvedUser,
    myAdventurer,
    isGuildRegistered,
    canAccessAdmin,
    loginWithDiscordOAuth,
    logout,
    updateMemberProfile,

    // Member actions
    toggleEventRsvp,
    toggleGalleryLike,
    upsertGameConnection,
    deleteGameConnection,
    equipMemberTitle,
    registerAdventurer,
    requestRankPromotion,
    claimQuestReward,
    activateSanctumBlessing,
    myLastStipendAt,
    exchangeDarkRelic,
    performAtonement,
    purchaseCoinShopItem,
    equipCosmetic,
    equipCosmeticPackage,
    equipAvatarFrame,
    purchaseTitleWithCoins,
    transferCoins,
    sendFriendRequest,
    acceptFriendRequest,
    declineOrCancelFriendRequest,
    removeFriend,
    toggleBlockUser,
    toggleFavoriteFriend,
    sendFriendWave,

    // Admin actions
    createEvent,
    updateEvent,
    deleteEvent,
    createAgenda,
    updateAgenda,
    deleteAgenda,
    createAnnouncement,
    updateAnnouncement,
    togglePinAnnouncement,
    deleteAnnouncement,
    createGalleryItem,
    updateGalleryItem,
    canEditGalleryItem,
    deleteGalleryItem,
    upsertStaffMember,
    deleteStaffMember,
    grantLeaderboardXp,
    grantMemberCoins,
    createTitle,
    updateTitle,
    deleteTitle,
    grantTitleToMember,
    revokeTitleFromMember,
    adjustReputation,
    verifyPromoteAdventurer,
    createQuest,
    updateQuest,
    deleteQuest,
    updateBotConfig,
    triggerBotAction,
    seedMongoFromPreview,
    resetPreviewData,
  };

  return <AmphoreusContext.Provider value={value}>{children}</AmphoreusContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAmphoreus() {
  const ctx = useContext(AmphoreusContext);
  if (!ctx) throw new Error('useAmphoreus must be used within AmphoreusProvider');
  return ctx;
}

