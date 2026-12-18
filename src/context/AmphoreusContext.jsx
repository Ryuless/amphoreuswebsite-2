import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  INITIAL_ACTIVITY_STATS,
  INITIAL_BOT_CONFIG,
  INITIAL_BOT_STATUS,
  SEED_ADVENTURERS,
  SEED_AGENDA,
  SEED_ANNOUNCEMENTS,
  SEED_EVENTS,
  SEED_GALLERY,
  SEED_GAMES_CONNECTIONS,
  SEED_LEADERBOARD,
  SEED_QUESTS,
  SEED_REPUTATION_LOGS,
  SEED_STAFF,
  SEED_TITLES,
  TIER_ORDER,
  isGodTier,
} from '../data/seedData';
import { applyRealtimeActivityPulse, getDayKey, getIsoWeekKey } from '../utils/activityStatsHelpers';
import {
  calculateGuildQuestReward,
  clampReputation,
  computeGuildRank,
  evaluateQuestState,
  evaluateRankPromotion,
  getStarterCoinsForRace,
} from '../utils/reputationHelpers';
import {
  fbDeleteDoc,
  fbGetDoc,
  fbSetDoc,
  fbUpdateDoc,
  isFirebaseConfigured,
  queueBotOutbox,
  subscribeCollection,
  subscribeDoc,
} from '../services/firebaseClient';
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

const STORAGE_KEY = 'amphoreus_realtime_store_v4';
const CHANNEL_NAME = 'amphoreus_realtime_channel_v4';
const THEME_KEY = 'amphoreus_theme_v2';

const AmphoreusContext = createContext(null);

function loadLocalStore() {
  try {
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

function computeLevelFromXp(xp) {
  return Math.max(1, Math.floor(Math.sqrt(Math.max(0, xp) / 25)) + 1);
}

export function AmphoreusProvider({ children }) {
  const firebaseEnabled = isFirebaseConfigured();

  const initialLocal = useMemo(() => loadLocalStore(), []);
  const [staff, setStaff] = useState(() => (firebaseEnabled ? [] : initialLocal?.staff || SEED_STAFF));
  const [leaderboard, setLeaderboard] = useState(() =>
    firebaseEnabled ? [] : initialLocal?.leaderboard || SEED_LEADERBOARD
  );
  const [events, setEvents] = useState(() => initialLocal?.events || SEED_EVENTS);
  const [agenda, setAgenda] = useState(() => initialLocal?.agenda || SEED_AGENDA);
  const [announcements, setAnnouncements] = useState(() => initialLocal?.announcements || SEED_ANNOUNCEMENTS);
  const [gallery, setGallery] = useState(() => initialLocal?.gallery || SEED_GALLERY);
  const [gamesConnections, setGamesConnections] = useState(() =>
    firebaseEnabled ? [] : initialLocal?.gamesConnections || SEED_GAMES_CONNECTIONS
  );
  const [botStatus, setBotStatus] = useState(() => initialLocal?.botStatus || INITIAL_BOT_STATUS);
  const [pingHistory, setPingHistory] = useState(() => [
    initialLocal?.botStatus?.pingMs || INITIAL_BOT_STATUS.pingMs,
  ]);
  const [botConfig, setBotConfig] = useState(() => initialLocal?.botConfig || INITIAL_BOT_CONFIG);
  const [activityStats, setActivityStats] = useState(() => initialLocal?.activityStats || INITIAL_ACTIVITY_STATS);
  const [titles, setTitles] = useState(() => initialLocal?.titles || SEED_TITLES);
  const [quests, setQuests] = useState(() => initialLocal?.quests || SEED_QUESTS);
  const [adventurers, setAdventurers] = useState(() => initialLocal?.adventurers || SEED_ADVENTURERS);
  const [reputationLogs, setReputationLogs] = useState(() => initialLocal?.reputationLogs || SEED_REPUTATION_LOGS);

  const [currentUser, setCurrentUser] = useState(() => loadSavedSession());
  const [initialOAuth] = useState(() => parseDiscordHashToken());
  const [initialOAuthError] = useState(() => parseDiscordHashError());
  const [adventurersHydrated, setAdventurersHydrated] = useState(!firebaseEnabled);
  const [activePage, setActivePage] = useState('home');
  const [adminTab, setAdminTab] = useState('overview');
  const [profileTargetId, setProfileTargetId] = useState(null);
  const [theme, setTheme] = useState(() => {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      if (saved === 'dark' || saved === 'eclipse') return 'dark';
      return 'light';
    } catch {
      return 'light';
    }
  });
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [guildPromptTick, setGuildPromptTick] = useState(0);
  const [telemetryOpen, setTelemetryOpen] = useState(false);
  const oauthStartedRef = useRef(false);
  const autoSyncedMembersRef = useRef(new Set());
  const [toast, setToast] = useState(null);
  const [liveSyncSource, setLiveSyncSource] = useState(firebaseEnabled ? 'firebase' : 'preview');
  const [firebaseError, setFirebaseError] = useState(null);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.theme = theme;
    }
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // Ignore
    }
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  }, []);

  const broadcastRef = useRef(null);
  const pingRef = useRef(botStatus.pingMs || 34);

  const notify = useCallback((message, tone = 'info') => {
    const id = Date.now();
    setToast({ id, message, tone });
    setTimeout(() => {
      setToast((prev) => (prev && prev.id === id ? null : prev));
    }, 3800);
  }, []);

  // Persist local preview store & broadcast across tabs when not using Firebase
  const persistAndBroadcast = useCallback(
    (nextPartial) => {
      if (firebaseEnabled) return;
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
      };
      saveLocalStore(snapshot);
      if (broadcastRef.current) {
        broadcastRef.current.postMessage({ type: 'SYNC_STATE', payload: snapshot });
      }
    },
    [firebaseEnabled, staff, leaderboard, events, agenda, announcements, gallery, gamesConnections, botStatus, botConfig, activityStats, titles, quests, adventurers, reputationLogs]
  );

  // Cross-tab BroadcastChannel sync for local preview mode
  useEffect(() => {
    if (firebaseEnabled || typeof BroadcastChannel === 'undefined') return undefined;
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
      }
    };
    return () => {
      channel.close();
      broadcastRef.current = null;
    };
  }, [firebaseEnabled]);

  // Firebase Firestore Real-time Subscriptions
  useEffect(() => {
    if (!firebaseEnabled) return undefined;

    const handleErr = (err) => {
      setFirebaseError(err?.message || 'Firestore connection error');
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
          setLiveSyncSource('firebase');
        },
        handleErr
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
        handleErr
      ),
      subscribeCollection(
        'events',
        'startsAt',
        'asc',
        (items) => {
          if (items.length > 0) setEvents(items);
        },
        handleErr
      ),
      subscribeCollection(
        'agenda',
        'dateISO',
        'asc',
        (items) => {
          if (items.length > 0) setAgenda(items);
        },
        handleErr
      ),
      subscribeCollection(
        'announcements',
        'createdAt',
        'desc',
        (items) => {
          if (items.length > 0) setAnnouncements(items);
        },
        handleErr
      ),
      subscribeCollection(
        'gallery',
        'createdAt',
        'desc',
        (items) => {
          if (items.length > 0) setGallery(items);
        },
        handleErr
      ),
      subscribeCollection(
        'gamesConnections',
        'updatedAt',
        'desc',
        (items) => {
          setGamesConnections(items || []);
        },
        handleErr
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
        handleErr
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
          }));
        },
        handleErr
      ),
      subscribeDoc(
        'system',
        'activityStats',
        (docData) => {
          setActivityStats((prev) => ({
            ...prev,
            ...docData,
            daily: { ...(prev.daily || {}), ...(docData.daily || {}) },
            weekly: { ...(prev.weekly || {}), ...(docData.weekly || {}) },
            hourlyByDate: { ...(prev.hourlyByDate || {}), ...(docData.hourlyByDate || {}) },
            channels: { ...(prev.channels || {}), ...(docData.channels || {}) },
            liveVoiceRooms: { ...(prev.liveVoiceRooms || {}), ...(docData.liveVoiceRooms || {}) },
          }));
        },
        handleErr
      ),
      subscribeCollection(
        'titles',
        'createdAt',
        'desc',
        (items) => {
          if (items.length > 0) setTitles(items);
        },
        handleErr
      ),
      subscribeCollection(
        'quests',
        null,
        null,
        (items) => {
          if (items.length > 0) setQuests(items);
        },
        handleErr
      ),
      subscribeCollection(
        'adventurers',
        null,
        null,
        (items) => {
          setAdventurers(items);
          setAdventurersHydrated(true);
        },
        (err) => {
          setAdventurersHydrated(true);
          handleErr(err);
        }
      ),
      subscribeCollection(
        'reputationLogs',
        'createdAt',
        'desc',
        (items) => {
          if (items.length > 0) setReputationLogs(items);
        },
        handleErr
      ),
    ];

    return () => {
      unsubs.forEach((unsub) => {
        if (typeof unsub === 'function') unsub();
      });
    };
  }, [firebaseEnabled]);

  // Simulated realtime bot telemetry & chat/voice heartbeat when in preview mode
  useEffect(() => {
    if (firebaseEnabled) return undefined;
    const textKeys = ['ch-agora-chat', 'ch-hsr-amphoreus', 'ch-lfg-sanctum', 'ch-lore-chronicles'];
    const voiceKeys = ['vc-agora-hall', 'vc-colosseum', 'vc-star-rail', 'vc-midnight'];
    const sampleActors = [
      { actor: 'Castorice', tier: 'Olimpus', ch: '#lore-chronicles' },
      { actor: 'Mydei of Castrum', tier: 'Titan', ch: 'Colosseum Stage' },
      { actor: 'Aglaea Weaver', tier: 'Demigod', ch: '#agora-chat' },
      { actor: 'Phainon Dawn', tier: 'Mortal', ch: '#lfg-sanctum' },
      { actor: 'Selene Kaelis', tier: 'Primodial', ch: '#hsr-amphoreus' },
    ];

    const timer = setInterval(() => {
      const nextPing = Math.max(16, Math.min(62, pingRef.current + Math.round((Math.random() - 0.5) * 10)));
      pingRef.current = nextPing;
      setPingHistory((hist) => [...hist.slice(-15), nextPing]);

      let nextVoiceTotal = 27;
      setBotStatus((prev) => {
        nextVoiceTotal = botConfig.connected
          ? Math.max(8, prev.voiceActiveCount + Math.round((Math.random() - 0.5) * 2))
          : 0;
        return {
          ...prev,
          online: Boolean(botConfig.connected),
          pingMs: nextPing,
          onlineCount: botConfig.connected
            ? Math.max(240, prev.onlineCount + Math.round((Math.random() - 0.5) * 4))
            : 0,
          voiceActiveCount: nextVoiceTotal,
          lastHeartbeat: new Date().toISOString(),
        };
      });

      if (botConfig.connected) {
        const chatDelta = Math.floor(Math.random() * 3) + 1;
        const voiceDelta = Math.random() < 0.65 ? Math.floor(Math.random() * 2) + 1 : 0;
        const xpDelta = chatDelta * 18 + voiceDelta * 12;
        const commandsDelta = Math.random() < 0.25 ? 1 : 0;
        const pickedText = textKeys[Math.floor(Math.random() * textKeys.length)];
        const pickedVoice = voiceKeys[Math.floor(Math.random() * voiceKeys.length)];
        const shouldEmitPulse = Math.random() < 0.45;
        const sample = sampleActors[Math.floor(Math.random() * sampleActors.length)];

        setActivityStats((prev) =>
          applyRealtimeActivityPulse(prev, {
            chatDelta,
            voiceDelta,
            xpDelta,
            commandsDelta,
            textChannelId: pickedText,
            voiceChannelId: pickedVoice,
            nextVoiceTotal,
            pulse: shouldEmitPulse
              ? {
                  type: voiceDelta > 0 && Math.random() < 0.45 ? 'voice' : 'chat',
                  actor: sample.actor,
                  tier: sample.tier,
                  detail:
                    voiceDelta > 0 && Math.random() < 0.45
                      ? `Aktif di voice channel (${voiceDelta} mnt terakumulasi)`
                      : `${sample.ch} mengirim ${chatDelta} pesan baru`,
                  metric: `+${xpDelta} XP`,
                }
              : null,
          })
        );
      }
    }, 4500);
    return () => clearInterval(timer);
  }, [firebaseEnabled, botConfig.connected]);

  const getMemberAdventurer = useCallback(
    (discordId, username) =>
      adventurers.find(
        (a) => (discordId && a.discordId === discordId) || (username && a.username === username)
      ) || null,
    [adventurers]
  );

  // Enrich currentUser with latest synced Discord avatar & GOD hierarchy role from Firestore + OAuth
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
      reputation: lbMatch?.reputation ?? currentUser.reputation ?? 0,
      coins: lbMatch?.coins ?? currentUser.coins ?? 250,
    };
  }, [currentUser, leaderboard, staff, botConfig.roles]);

  const myAdventurer = useMemo(
    () => (resolvedUser ? getMemberAdventurer(resolvedUser.discordId, resolvedUser.username) : null),
    [resolvedUser, getMemberAdventurer]
  );

  const isGuildRegistered = Boolean(
    resolvedUser && !resolvedUser.isBot && myAdventurer?.guildRace && myAdventurer?.guildClass
  );

  const canAccessAdmin = Boolean(isGuildRegistered && resolvedUser && isGodTier(resolvedUser.tier));

  const effectiveGuildModalOpen = Boolean(
    adventurersHydrated && resolvedUser && !resolvedUser.isBot && !isGuildRegistered
  );

  const setGuildModalOpen = useCallback((open) => {
    if (open) {
      setGuildPromptTick((t) => t + 1);
    }
  }, []);

  const effectiveActivePage = !adventurersHydrated || isGuildRegistered ? activePage : 'home';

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

  // Keep browser URL hash synced to #/home when unregistered users are gated
  useEffect(() => {
    if (
      typeof window !== 'undefined' &&
      adventurersHydrated &&
      !isGuildRegistered &&
      window.location.hash &&
      window.location.hash !== '#/home' &&
      !window.location.hash.includes('access_token=') &&
      !window.location.hash.includes('error=')
    ) {
      window.history.replaceState(null, '', '#/home');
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
        if (firebaseEnabled && !profile.isBot) {
          if (profile.discordRoleIds?.length > 0 || profile.hasGodRole || isGodTier(profile.tier)) {
            fbSetDoc('leaderboard', profile.discordId, {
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
              fbSetDoc('staff', profile.discordId, {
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
        if (!existingAdv && firebaseEnabled) {
          existingAdv = await fbGetDoc('adventurers', profile.discordId).catch(() => null);
        }
        if (!profile.isBot && (!existingAdv || !existingAdv.guildRace || !existingAdv.guildClass)) {
          setActivePage('home');
          window.history.replaceState(null, '', '#/home');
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
      });
  }, [initialOAuth, initialOAuthError, adventurers, firebaseEnabled, staff, botConfig.roles, notify]);

  // Auto-trigger bot role/avatar sync once per session for already-signed-in users
  useEffect(() => {
    if (!firebaseEnabled || !currentUser?.discordId || currentUser.isBot) return;
    if (autoSyncedMembersRef.current.has(currentUser.discordId)) return;
    autoSyncedMembersRef.current.add(currentUser.discordId);
    queueBotOutbox('SYNC_MEMBER_PROFILE', {
      discordId: currentUser.discordId,
      username: currentUser.username,
    }).catch(() => {});
  }, [firebaseEnabled, currentUser?.discordId, currentUser?.username, currentUser?.isBot]);

  // Sync URL hash page route (#/page)
  useEffect(() => {
    const validPages = new Set([
      'home',
      'galery',
      'games-connection',
      'leaderboard',
      'guild',
      'staff',
      'event',
      'agenda',
      'annocement',
      'profile',
      'admin',
    ]);
    const syncFromHash = () => {
      const h = window.location.hash.replace(/^#\/?/, '').toLowerCase();
      if (h && validPages.has(h) && !h.includes('access_token=')) {
        if (h !== 'home' && !isGuildRegistered) {
          setActivePage('home');
          window.history.replaceState(null, '', '#/home');
          if (adventurersHydrated) {
            promptGuildGate();
          }
          return;
        }
        setActivePage(h);
      }
    };
    syncFromHash();
    window.addEventListener('hashchange', syncFromHash);
    return () => window.removeEventListener('hashchange', syncFromHash);
  }, [adventurersHydrated, isGuildRegistered, promptGuildGate]);

  const navigate = useCallback(
    (page) => {
      const target = String(page || 'home');
      if (target !== 'home' && !isGuildRegistered) {
        setActivePage('home');
        if (typeof window !== 'undefined') {
          window.history.replaceState(null, '', '#/home');
        }
        promptGuildGate();
        return;
      }
      setActivePage(target);
      if (typeof window !== 'undefined') {
        window.history.replaceState(null, '', `#/${target}`);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [isGuildRegistered, promptGuildGate]
  );

  const openProfilePage = useCallback(
    (discordId = null) => {
      if (!isGuildRegistered) {
        promptGuildGate();
        return;
      }
      setProfileTargetId(discordId);
      navigate('profile');
    },
    [isGuildRegistered, navigate, promptGuildGate]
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
    setActivePage('home');
    if (typeof window !== 'undefined') {
      window.history.replaceState(null, '', '#/home');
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
        return {
          ...m,
          chatXp,
          voiceXp,
          xp: totalXp,
          coins: m.coins ?? 250,
          reputation: clampReputation(m.reputation ?? 0),
          unlockedTitles: Array.isArray(m.unlockedTitles) ? m.unlockedTitles : [],
          equippedTitleId: m.equippedTitleId || '',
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

  const getMemberStanding = useCallback(
    (discordId, username) => {
      const match = (m) => (discordId && m.discordId === discordId) || (username && m.username === username);
      const combinedIdx = sortedLeaderboard.findIndex(match);
      const chatIdx = sortedChatLeaderboard.findIndex(match);
      const voiceIdx = sortedVoiceLeaderboard.findIndex(match);
      const record = combinedIdx >= 0 ? sortedLeaderboard[combinedIdx] : null;
      return {
        record,
        combinedRank: combinedIdx >= 0 ? combinedIdx + 1 : null,
        chatRank: chatIdx >= 0 ? chatIdx + 1 : null,
        voiceRank: voiceIdx >= 0 ? voiceIdx + 1 : null,
        totalTracked: sortedLeaderboard.length,
      };
    },
    [sortedLeaderboard, sortedChatLeaderboard, sortedVoiceLeaderboard]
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

      if (firebaseEnabled) {
        await fbUpdateDoc('events', eventId, { attendees: nextAttendees });
      }
      notify(alreadyJoined ? `Removed RSVP from ${target.title}` : `Joined ${target.title}`, 'success');
    },
    [events, firebaseEnabled, isGuildRegistered, notify, persistAndBroadcast, promptGuildGate, resolvedUser]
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

      if (firebaseEnabled) {
        await fbUpdateDoc('gallery', galleryId, { likes: nextLikes, likedBy: nextLikedBy });
      }
    },
    [firebaseEnabled, gallery, isGuildRegistered, persistAndBroadcast, promptGuildGate, resolvedUser]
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
      const record = {
        id,
        discordId: resolvedUser.discordId,
        username: resolvedUser.username,
        avatar: resolvedUser.avatar,
        tier: resolvedUser.tier || 'Mortal',
        hasGodRole: Boolean(resolvedUser.hasGodRole),
        game: payload.game,
        uid: payload.uid,
        serverRegion: payload.serverRegion,
        roleOrMain: payload.roleOrMain,
        lookingForParty: isLfp,
        lookingForGuild: isLfg,
        soloPlay: isSolo,
        lookingForGroup: isLfg,
        playPreference: payload.playPreference || '',
        note: payload.note || '',
        updatedAt: new Date().toISOString(),
      };

      const exists = gamesConnections.some((g) => g.id === id);
      const nextList = exists
        ? gamesConnections.map((g) => (g.id === id ? record : g))
        : [record, ...gamesConnections];

      setGamesConnections(nextList);
      persistAndBroadcast({ gamesConnections: nextList });

      if (firebaseEnabled) {
        await fbSetDoc('gamesConnections', id, record);
      }
      notify(`Linked ${record.game} UID (${record.uid})`, 'success');
    },
    [resolvedUser, firebaseEnabled, gamesConnections, notify, persistAndBroadcast]
  );

  const deleteGameConnection = useCallback(
    async (id) => {
      const nextList = gamesConnections.filter((g) => g.id !== id);
      setGamesConnections(nextList);
      persistAndBroadcast({ gamesConnections: nextList });
      if (firebaseEnabled) {
        await fbDeleteDoc('gamesConnections', id);
      }
      notify('Removed game connection.', 'info');
    },
    [firebaseEnabled, gamesConnections, notify, persistAndBroadcast]
  );

  // Admin Dashboard CRUD
  const createEvent = useCallback(
    async (input, dispatchToDiscord = true) => {
      const id = `evt-${Date.now()}`;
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
          input.imageUrl ||
          'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?auto=format&fit=crop&w=1400&q=80',
        maxParticipants: Number(input.maxParticipants) || 50,
        attendees: [],
        status: input.status || 'upcoming',
        reward: input.reward || 'Community Glory + XP',
      };

      const next = [newEvent, ...events];
      setEvents(next);
      persistAndBroadcast({ events: next });

      if (firebaseEnabled) {
        await fbSetDoc('events', id, newEvent);
        if (dispatchToDiscord) {
          await queueBotOutbox('EVENT_CREATED', newEvent);
        }
      }
      notify(`Event "${newEvent.title}" published.`, 'success');
    },
    [currentUser, events, firebaseEnabled, notify, persistAndBroadcast]
  );

  const deleteEvent = useCallback(
    async (id) => {
      const next = events.filter((e) => e.id !== id);
      setEvents(next);
      persistAndBroadcast({ events: next });
      if (firebaseEnabled) await fbDeleteDoc('events', id);
      notify('Event removed.', 'info');
    },
    [events, firebaseEnabled, notify, persistAndBroadcast]
  );

  const createAgenda = useCallback(
    async (input, dispatchToDiscord = true) => {
      const id = `agd-${Date.now()}`;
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
        status: input.status || 'upcoming',
      };
      const next = [...agenda, newAgenda];
      setAgenda(next);
      persistAndBroadcast({ agenda: next });

      if (firebaseEnabled) {
        await fbSetDoc('agenda', id, newAgenda);
        if (dispatchToDiscord) await queueBotOutbox('AGENDA_CREATED', newAgenda);
      }
      notify(`Agenda "${newAgenda.title}" scheduled.`, 'success');
    },
    [agenda, currentUser, firebaseEnabled, notify, persistAndBroadcast]
  );

  const deleteAgenda = useCallback(
    async (id) => {
      const next = agenda.filter((a) => a.id !== id);
      setAgenda(next);
      persistAndBroadcast({ agenda: next });
      if (firebaseEnabled) await fbDeleteDoc('agenda', id);
      notify('Agenda entry removed.', 'info');
    },
    [agenda, firebaseEnabled, notify, persistAndBroadcast]
  );

  const createAnnouncement = useCallback(
    async (input, dispatchToDiscord = true) => {
      const id = `ann-${Date.now()}`;
      const item = {
        id,
        title: input.title,
        body: input.body,
        category: input.category || 'Decree',
        priority: input.priority || 'normal',
        authorName: currentUser?.displayName || 'Primodial Council',
        authorTier: currentUser?.tier || 'Primodial',
        authorAvatar:
          currentUser?.avatar ||
          'https://api.dicebear.com/9.x/notionists/svg?seed=AmphoreusCouncil&backgroundColor=1e1b16',
        tags: input.tags
          ? String(input.tags)
              .split(',')
              .map((t) => t.trim())
              .filter(Boolean)
          : ['Realm'],
        createdAt: new Date().toISOString(),
      };
      const next = [item, ...announcements];
      setAnnouncements(next);
      persistAndBroadcast({ announcements: next });

      if (firebaseEnabled) {
        await fbSetDoc('announcements', id, item);
        if (dispatchToDiscord) await queueBotOutbox('ANNOUNCEMENT_CREATED', item);
      }
      notify(`Announcement "${item.title}" posted.`, 'success');
    },
    [announcements, currentUser, firebaseEnabled, notify, persistAndBroadcast]
  );

  const togglePinAnnouncement = useCallback(
    async (id) => {
      const target = announcements.find((a) => a.id === id);
      if (!target) return;
      const priority = target.priority === 'pinned' ? 'normal' : 'pinned';
      const next = announcements.map((a) => (a.id === id ? { ...a, priority } : a));
      setAnnouncements(next);
      persistAndBroadcast({ announcements: next });
      if (firebaseEnabled) await fbUpdateDoc('announcements', id, { priority });
    },
    [announcements, firebaseEnabled, persistAndBroadcast]
  );

  const deleteAnnouncement = useCallback(
    async (id) => {
      const next = announcements.filter((a) => a.id !== id);
      setAnnouncements(next);
      persistAndBroadcast({ announcements: next });
      if (firebaseEnabled) await fbDeleteDoc('announcements', id);
      notify('Announcement deleted.', 'info');
    },
    [announcements, firebaseEnabled, notify, persistAndBroadcast]
  );

  const createGalleryItem = useCallback(
    async (input, dispatchToDiscord = true) => {
      const id = `gal-${Date.now()}`;
      const item = {
        id,
        title: input.title,
        caption: input.caption || '',
        imageUrl: input.imageUrl,
        category: input.category || 'Fanart',
        artistName: input.artistName || currentUser?.displayName || 'Community Creator',
        artistHandle: input.artistHandle || `@${currentUser?.username || 'wanderer'}`,
        artistTier: currentUser?.tier || 'Olimpus',
        likes: 0,
        likedBy: [],
        createdAt: new Date().toISOString(),
      };
      const next = [item, ...gallery];
      setGallery(next);
      persistAndBroadcast({ gallery: next });

      if (firebaseEnabled) {
        await fbSetDoc('gallery', id, item);
        if (dispatchToDiscord) await queueBotOutbox('GALLERY_CREATED', item);
      }
      notify(`Added "${item.title}" to Galery.`, 'success');
    },
    [currentUser, firebaseEnabled, gallery, notify, persistAndBroadcast]
  );

  const deleteGalleryItem = useCallback(
    async (id) => {
      const next = gallery.filter((g) => g.id !== id);
      setGallery(next);
      persistAndBroadcast({ gallery: next });
      if (firebaseEnabled) await fbDeleteDoc('gallery', id);
      notify('Removed item from Galery.', 'info');
    },
    [firebaseEnabled, gallery, notify, persistAndBroadcast]
  );

  const upsertStaffMember = useCallback(
    async (input) => {
      const id = input.id || `god-${Date.now()}`;
      const member = {
        id,
        discordId: input.discordId || id,
        name: input.name,
        handle: input.handle.startsWith('@') ? input.handle : `@${input.handle}`,
        avatar:
          input.avatar ||
          `https://api.dicebear.com/9.x/notionists/svg?seed=${encodeURIComponent(input.name)}&backgroundColor=1e1b16`,
        tier: input.tier || 'Demigod',
        title: input.title || 'Sanctum Steward',
        domain: input.domain || 'Community Stewardship',
        loreQuote: input.loreQuote || 'In service of the Amphoreus firmament.',
        status: input.status || 'online',
        responsibilities: Array.isArray(input.responsibilities)
          ? input.responsibilities
          : String(input.responsibilities || '')
              .split(',')
              .map((r) => r.trim())
              .filter(Boolean),
        joinedAt: input.joinedAt || new Date().toISOString().slice(0, 10),
        order: Number(input.order) || 10,
      };
      const exists = staff.some((s) => s.id === id);
      const next = exists ? staff.map((s) => (s.id === id ? member : s)) : [...staff, member];
      setStaff(next);
      persistAndBroadcast({ staff: next });

      if (firebaseEnabled) {
        await fbSetDoc('staff', id, member);
      }
      notify(`Updated GOD roster: ${member.name} (${member.tier})`, 'success');
    },
    [firebaseEnabled, notify, persistAndBroadcast, staff]
  );

  const deleteStaffMember = useCallback(
    async (id) => {
      const next = staff.filter((s) => s.id !== id);
      setStaff(next);
      persistAndBroadcast({ staff: next });
      if (firebaseEnabled) await fbDeleteDoc('staff', id);
      notify('Removed GOD member from roster.', 'info');
    },
    [firebaseEnabled, notify, persistAndBroadcast, staff]
  );

  const grantLeaderboardXp = useCallback(
    async (discordId, deltaXp, source = 'both') => {
      const target = leaderboard.find((m) => m.discordId === discordId || m.id === discordId);
      if (!target) return;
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

      if (firebaseEnabled) {
        await fbUpdateDoc('leaderboard', target.id, {
          chatXp: nextChat,
          voiceXp: nextVoice,
          xp: nextXp,
          level: nextLevel,
          updatedAt: updated.updatedAt,
        });
      }
      notify(`${delta >= 0 ? '+' : ''}${delta} XP applied to ${target.displayName}`, 'success');
    },
    [firebaseEnabled, leaderboard, notify, persistAndBroadcast]
  );

  const mutateLeaderboardRecord = useCallback(
    async (discordId, mutatorFn, fallbackUser = null) => {
      const existing = leaderboard.find((m) => m.discordId === discordId || m.id === discordId);
      const base = existing || {
        id: discordId,
        discordId,
        username: fallbackUser?.username || resolvedUser?.username || `citizen_${discordId.slice(-4)}`,
        displayName: fallbackUser?.displayName || resolvedUser?.displayName || 'Citizen',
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
        streakDays: 1,
        coins: 250,
        reputation: 0,
        unlockedTitles: [],
        equippedTitleId: '',
        favoriteGame: 'Amphoreus',
        bio: 'Citizen of the Amphoreus Universe Discord realm.',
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
        updatedAt: new Date().toISOString(),
      };

      const nextList = existing
        ? leaderboard.map((m) => (m.id === existing.id ? updated : m))
        : [...leaderboard, updated];
      setLeaderboard(nextList);
      persistAndBroadcast({ leaderboard: nextList });

      if (firebaseEnabled) {
        await fbSetDoc('leaderboard', updated.id || discordId, updated);
      }
      return updated;
    },
    [firebaseEnabled, leaderboard, persistAndBroadcast, resolvedUser]
  );

  const updateMemberProfile = useCallback(
    async (discordId, patch) => {
      await mutateLeaderboardRecord(discordId, () => patch, resolvedUser);
      notify('Profile details updated.', 'success');
    },
    [mutateLeaderboardRecord, notify, resolvedUser]
  );

  // ---------------- Title System Actions (GOD & Member) ----------------
  const createTitle = useCallback(
    async (input) => {
      const cleanName = String(input.name || '').trim();
      if (!cleanName) return null;
      const id = `ttl-${cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now().toString(36).slice(-4)}`;
      const item = {
        id,
        name: cleanName,
        description: String(input.description || '').trim() || 'Dianugerahkan oleh Dewan GOD Amphoreus.',
        rarity: input.rarity || 'Oathbound',
        category: input.category || 'GOD Decree',
        iconKey: input.iconKey || 'Award',
        minReputation: Number(input.minReputation) || 0,
        createdBy: resolvedUser?.displayName || 'GOD Council',
        createdAt: new Date().toISOString(),
      };
      const next = [item, ...titles];
      setTitles(next);
      persistAndBroadcast({ titles: next });
      if (firebaseEnabled) {
        await fbSetDoc('titles', id, item);
      }
      notify(`Title "${item.name}" berhasil dibuat oleh ${item.createdBy}.`, 'success');
      return item;
    },
    [firebaseEnabled, notify, persistAndBroadcast, resolvedUser, titles]
  );

  const deleteTitle = useCallback(
    async (titleId) => {
      const next = titles.filter((t) => t.id !== titleId);
      setTitles(next);
      persistAndBroadcast({ titles: next });
      if (firebaseEnabled) {
        await fbDeleteDoc('titles', titleId);
      }
      notify('Title dihapus dari katalog Dewan.', 'info');
    },
    [firebaseEnabled, notify, persistAndBroadcast, titles]
  );

  const grantTitleToMember = useCallback(
    async (discordId, titleId, autoEquip = true) => {
      const titleObj = titles.find((t) => t.id === titleId);
      if (!titleObj) return;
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
      notify(`Title "${titleObj.name}" diberikan kepada ${updated.displayName}.`, 'success');
    },
    [mutateLeaderboardRecord, notify, titles]
  );

  const revokeTitleFromMember = useCallback(
    async (discordId, titleId) => {
      const titleObj = titles.find((t) => t.id === titleId);
      const updated = await mutateLeaderboardRecord(discordId, (cur) => {
        const nextUnlocked = (cur.unlockedTitles || []).filter((id) => id !== titleId);
        return {
          unlockedTitles: nextUnlocked,
          equippedTitleId: cur.equippedTitleId === titleId ? nextUnlocked[0] || '' : cur.equippedTitleId,
        };
      });
      notify(`Title "${titleObj?.name || titleId}" dicabut dari ${updated.displayName}.`, 'info');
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
        targetName: updated.displayName || 'Citizen',
        targetUsername: updated.username || '',
        delta,
        mode,
        reason: String(reason || '').trim() || (delta > 0 ? 'Penghargaan Dewan GOD' : 'Judgement Dewan GOD'),
        actorName: resolvedUser?.displayName || 'GOD Council',
        actorTier: resolvedUser?.tier || 'Primodial',
        createdAt: new Date().toISOString(),
      };

      const nextLogs = [logItem, ...reputationLogs];
      setReputationLogs(nextLogs);
      persistAndBroadcast({ reputationLogs: nextLogs });
      if (firebaseEnabled) {
        await fbSetDoc('reputationLogs', logItem.id, logItem);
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
    [firebaseEnabled, persistAndBroadcast, reputationLogs, resolvedUser]
  );

  const adjustReputation = useCallback(
    async (discordId, { delta, reason, mode = 'commend' }) => {
      const numDelta = Number(delta) || 0;
      if (!numDelta) return;
      const updated = await mutateLeaderboardRecord(discordId, (cur) => ({
        reputation: clampReputation((cur.reputation ?? 0) + numDelta),
      }));

      await recordReputationLog({ discordId, updated, delta: numDelta, reason, mode });

      notify(
        `${mode === 'judge' ? 'Judgement diterapkan pada' : 'Penghargaan diberikan kepada'} ${updated.displayName} (${numDelta >= 0 ? '+' : ''}${numDelta} Rep -> ${updated.reputation})`,
        numDelta >= 0 ? 'success' : 'error'
      );
    },
    [mutateLeaderboardRecord, notify, recordReputationLog]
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
      if (firebaseEnabled) {
        await fbSetDoc('adventurers', resolvedUser.discordId, newAdventurer);
      }

      const starterCoins = getStarterCoinsForRace(guildRace);
      await mutateLeaderboardRecord(
        resolvedUser.discordId,
        (cur) => {
          const unlocked = Array.isArray(cur.unlockedTitles) ? cur.unlockedTitles : [];
          const nextUnlocked = unlocked.includes('ttl-guild-initiate') ? unlocked : [...unlocked, 'ttl-guild-initiate'];
          return {
            guildRace,
            guildClass,
            guildRank: already?.guildRank || 'F',
            coins: (cur.coins ?? 0) + starterCoins,
            reputation: (cur.reputation ?? 0) + 25,
            unlockedTitles: nextUnlocked,
            equippedTitleId: cur.equippedTitleId || 'ttl-guild-initiate',
          };
        },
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

      notify(`Pendaftaran selesai! Ras ${guildRace} · Class ${guildClass} · Rank F (+${starterCoins} Coins, +25 Rep, Title Guild Pioneer).`, 'success');
      return true;
    },
    [adventurers, firebaseEnabled, mutateLeaderboardRecord, notify, persistAndBroadcast, resolvedUser]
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
    if (firebaseEnabled) {
      await fbUpdateDoc('adventurers', adv.id, { rankRequest: reqObj });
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
  }, [adventurers, firebaseEnabled, leaderboard, notify, persistAndBroadcast, resolvedUser]);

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
        const nextAdvList = adventurers.map((a) => (a.id === adv.id ? updatedAdv : a));
        setAdventurers(nextAdvList);
        persistAndBroadcast({ adventurers: nextAdvList });
        if (firebaseEnabled) {
          await fbUpdateDoc('adventurers', adv.id, { rankRequest: rejectedReq });
        }
        notify(`Pengajuan promosi ${adv.displayName} dikembalikan untuk evaluasi aktivitas lanjutan.`, 'info');
        return;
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

      const nextAdvList = adventurers.map((a) => (a.id === adv.id ? updatedAdv : a));
      setAdventurers(nextAdvList);
      persistAndBroadcast({ adventurers: nextAdvList });
      if (firebaseEnabled) {
        await fbSetDoc('adventurers', adv.id, updatedAdv);
      }

      await mutateLeaderboardRecord(discordId, (cur) => ({
        guildRank: finalRank,
        reputation: clampReputation((cur.reputation ?? 0) + 15),
      }));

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
    },
    [adventurers, firebaseEnabled, leaderboard, mutateLeaderboardRecord, notify, persistAndBroadcast, resolvedUser]
  );

  const createQuest = useCallback(
    async (input) => {
      const id = `qst-${Date.now()}`;
      const newQuest = {
        id,
        title: input.title,
        description: input.description,
        cycle: input.cycle || 'daily',
        metricType: input.metricType || 'manual',
        targetCount: Math.max(1, Number(input.targetCount) || 1),
        rewardXp: Math.max(0, Number(input.rewardXp) || 150),
        rewardCoins: Math.max(0, Number(input.rewardCoins) || 100),
        rewardRep: Number(input.rewardRep) || 15,
        minReputation: input.cycle === 'dark' ? undefined : Number(input.minReputation ?? -1000),
        maxReputation: input.cycle === 'dark' ? Number(input.maxReputation ?? -50) : undefined,
        requiredGuild: true,
        category: input.cycle === 'dark' ? 'Dark Contract' : input.cycle === 'sanctum' ? 'Sanctum Exclusive' : input.cycle === 'weekly' ? 'Weekly' : 'Daily',
      };
      const next = [...quests, newQuest];
      setQuests(next);
      persistAndBroadcast({ quests: next });
      if (firebaseEnabled) await fbSetDoc('quests', id, newQuest);
      notify(`Quest "${newQuest.title}" ditambahkan ke Guild Board.`, 'success');
    },
    [firebaseEnabled, notify, persistAndBroadcast, quests]
  );

  const deleteQuest = useCallback(
    async (questId) => {
      const next = quests.filter((q) => q.id !== questId);
      setQuests(next);
      persistAndBroadcast({ quests: next });
      if (firebaseEnabled) await fbDeleteDoc('quests', questId);
      notify('Quest dihapus dari papan Adventurer Guild.', 'info');
    },
    [firebaseEnabled, notify, persistAndBroadcast, quests]
  );

  const claimQuestReward = useCallback(
    async (questId) => {
      if (!resolvedUser) {
        setAuthModalOpen(true);
        return;
      }
      const adv = adventurers.find((a) => a.discordId === resolvedUser.discordId);
      if (!adv) {
        notify('Silakan daftar di Adventurer Guild terlebih dahulu.', 'error');
        return;
      }
      const quest = quests.find((q) => q.id === questId);
      if (!quest) return;

      const memberRec = leaderboard.find((m) => m.discordId === resolvedUser.discordId);
      const qState = evaluateQuestState(quest, memberRec, adv, memberRec?.reputation ?? 0);
      if (!qState.canClaim) {
        notify(qState.lockedReason || 'Syarat quest belum terpenuhi atau sudah diklaim.', 'error');
        return;
      }

      const { xpBonus, coinsBonus, repBonus } = calculateGuildQuestReward(
        quest,
        adv.guildRace,
        adv.guildClass
      );

      const todayKey = getDayKey();
      const weekKey = getIsoWeekKey();
      const nextAdvObj = {
        ...adv,
        questsCompleted: (adv.questsCompleted || 0) + 1,
        dailyProgress:
          quest.cycle === 'daily'
            ? {
                ...(adv.dailyProgress?.dateKey === todayKey
                  ? adv.dailyProgress
                  : { dateKey: todayKey, chatCount: 0, voiceMinutes: 0, commandsCount: 0 }),
                claimedIds: [...(adv.dailyProgress?.dateKey === todayKey ? adv.dailyProgress.claimedIds || [] : []), quest.id],
              }
            : adv.dailyProgress,
        weeklyProgress:
          quest.cycle === 'weekly'
            ? {
                ...(adv.weeklyProgress?.weekKey === weekKey
                  ? adv.weeklyProgress
                  : { weekKey, chatCount: 0, voiceMinutes: 0, commandsCount: 0 }),
                claimedIds: [...(adv.weeklyProgress?.weekKey === weekKey ? adv.weeklyProgress.claimedIds || [] : []), quest.id],
              }
            : adv.weeklyProgress,
        oneTimeClaimedIds:
          quest.cycle !== 'daily' && quest.cycle !== 'weekly'
            ? [...(adv.oneTimeClaimedIds || []), quest.id]
            : adv.oneTimeClaimedIds || [],
      };

      const nextAdvList = adventurers.map((a) => (a.discordId === resolvedUser.discordId ? nextAdvObj : a));
      setAdventurers(nextAdvList);
      persistAndBroadcast({ adventurers: nextAdvList });
      if (firebaseEnabled) {
        await fbSetDoc('adventurers', nextAdvObj.id, nextAdvObj);
      }

      await mutateLeaderboardRecord(
        resolvedUser.discordId,
        (cur) => ({
          chatXp: (cur.chatXp ?? 0) + Math.round(xpBonus / 2),
          voiceXp: (cur.voiceXp ?? 0) + (xpBonus - Math.round(xpBonus / 2)),
          xp: (cur.xp ?? 0) + xpBonus,
          coins: (cur.coins ?? 0) + coinsBonus,
          reputation: (cur.reputation ?? 0) + repBonus,
        }),
        resolvedUser
      );

      const rankNow = computeGuildRank(nextAdvObj);
      setActivityStats((prev) =>
        applyRealtimeActivityPulse(prev, {
          xpDelta: xpBonus,
          pulse: {
            type: quest.cycle === 'dark' ? 'leave' : 'boost',
            actor: resolvedUser.displayName,
            tier: resolvedUser.tier,
            detail: `Klaim "${quest.title}" (Rank ${rankNow})`,
            metric: `+${coinsBonus} Coins`,
          },
        })
      );

      notify(
        `Quest selesai! +${xpBonus} XP, +${coinsBonus} Coins, ${repBonus >= 0 ? '+' : ''}${repBonus} Reputasi.`,
        'success'
      );
    },
    [adventurers, firebaseEnabled, leaderboard, mutateLeaderboardRecord, notify, persistAndBroadcast, quests, resolvedUser]
  );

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
    const todayKey = getDayKey();
    if (adv?.lastBlessingDate === todayKey) {
      notify('Sanctum Stipend harian sudah diklaim hari ini.', 'info');
      return;
    }

    const coinReward = rep >= 500 ? 360 : rep >= 200 ? 250 : 150;
    const xpReward = rep >= 500 ? 220 : 140;

    if (adv) {
      const nextAdv = adventurers.map((a) =>
        a.discordId === resolvedUser.discordId ? { ...a, lastBlessingDate: todayKey } : a
      );
      setAdventurers(nextAdv);
      persistAndBroadcast({ adventurers: nextAdv });
      if (firebaseEnabled) await fbUpdateDoc('adventurers', adv.id, { lastBlessingDate: todayKey });
    }

    await mutateLeaderboardRecord(
      resolvedUser.discordId,
      (cur) => ({
        chatXp: (cur.chatXp ?? 0) + xpReward,
        xp: (cur.xp ?? 0) + xpReward,
        coins: (cur.coins ?? 0) + coinReward,
      }),
      resolvedUser
    );
    notify(`Sanctum Stipend aktif! +${coinReward} Coins & +${xpReward} XP.`, 'success');
  }, [adventurers, firebaseEnabled, leaderboard, mutateLeaderboardRecord, notify, persistAndBroadcast, resolvedUser]);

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

  const updateBotConfig = useCallback(
    async (patch) => {
      const nextConfig = {
        ...botConfig,
        ...patch,
        channels: { ...botConfig.channels, ...(patch.channels || {}) },
        roles: { ...botConfig.roles, ...(patch.roles || {}) },
        updatedBy: resolvedUser?.displayName || 'GOD Admin',
        updatedAt: new Date().toISOString(),
      };
      setBotConfig(nextConfig);
      persistAndBroadcast({ botConfig: nextConfig });

      if (firebaseEnabled) {
        await fbSetDoc('system', 'botConfig', nextConfig);
      }
      notify('Bot settings saved & synchronized.', 'success');
    },
    [botConfig, firebaseEnabled, notify, persistAndBroadcast, resolvedUser]
  );

  const triggerBotAction = useCallback(
    async (actionType, payload = {}) => {
      if (!firebaseEnabled) {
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

      await queueBotOutbox(actionType, {
        ...payload,
        requestedBy: resolvedUser?.displayName || 'GOD Admin',
      });
      notify(`Dispatched ${actionType} to Discord Bot.`, 'success');
    },
    [firebaseEnabled, notify, resolvedUser, updateBotConfig]
  );

  const seedFirestoreFromPreview = useCallback(async () => {
    if (!firebaseEnabled) {
      notify('Configure Firebase keys in .env first to push seed data.', 'info');
      return;
    }
    try {
      await Promise.all([
        ...SEED_EVENTS.map((item) => fbSetDoc('events', item.id, item)),
        ...SEED_AGENDA.map((item) => fbSetDoc('agenda', item.id, item)),
        ...SEED_ANNOUNCEMENTS.map((item) => fbSetDoc('announcements', item.id, item)),
        ...SEED_GALLERY.map((item) => fbSetDoc('gallery', item.id, item)),
        ...SEED_TITLES.map((item) => fbSetDoc('titles', item.id, item)),
        ...SEED_QUESTS.map((item) => fbSetDoc('quests', item.id, item)),
        ...SEED_ADVENTURERS.map((item) => fbSetDoc('adventurers', item.id, item)),
        ...SEED_REPUTATION_LOGS.map((item) => fbSetDoc('reputationLogs', item.id, item)),
        fbSetDoc('system', 'botStatus', INITIAL_BOT_STATUS),
        fbSetDoc('system', 'botConfig', INITIAL_BOT_CONFIG),
        fbSetDoc('system', 'activityStats', INITIAL_ACTIVITY_STATS),
      ]);
      notify('Seeded all Amphoreus collections into Firebase Firestore.', 'success');
    } catch (err) {
      notify(`Failed to seed Firestore: ${err.message}`, 'error');
    }
  }, [firebaseEnabled, notify]);

  const resetPreviewData = useCallback(() => {
    setStaff(SEED_STAFF);
    setLeaderboard(SEED_LEADERBOARD);
    setEvents(SEED_EVENTS);
    setAgenda(SEED_AGENDA);
    setAnnouncements(SEED_ANNOUNCEMENTS);
    setGallery(SEED_GALLERY);
    setGamesConnections(SEED_GAMES_CONNECTIONS);
    setBotStatus(INITIAL_BOT_STATUS);
    setBotConfig(INITIAL_BOT_CONFIG);
    setActivityStats(INITIAL_ACTIVITY_STATS);
    setTitles(SEED_TITLES);
    setQuests(SEED_QUESTS);
    setAdventurers(SEED_ADVENTURERS);
    setReputationLogs(SEED_REPUTATION_LOGS);
    saveLocalStore({
      staff: SEED_STAFF,
      leaderboard: SEED_LEADERBOARD,
      events: SEED_EVENTS,
      agenda: SEED_AGENDA,
      announcements: SEED_ANNOUNCEMENTS,
      gallery: SEED_GALLERY,
      gamesConnections: SEED_GAMES_CONNECTIONS,
      botStatus: INITIAL_BOT_STATUS,
      botConfig: INITIAL_BOT_CONFIG,
      activityStats: INITIAL_ACTIVITY_STATS,
      titles: SEED_TITLES,
      quests: SEED_QUESTS,
      adventurers: SEED_ADVENTURERS,
      reputationLogs: SEED_REPUTATION_LOGS,
    });
    notify('Restored default Amphoreus Chronicle dataset.', 'info');
  }, [notify]);

  const value = {
    // State
    staff: sortedStaff,
    leaderboard: sortedLeaderboard,
    chatLeaderboard: sortedChatLeaderboard,
    voiceLeaderboard: sortedVoiceLeaderboard,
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
    getTitleById,
    getMemberAdventurer,
    liveSyncSource,
    firebaseEnabled,
    firebaseError,

    // Navigation & UI
    activePage: effectiveActivePage,
    navigate,
    adminTab,
    setAdminTab,
    profileTargetId,
    setProfileTargetId,
    openProfilePage,
    theme,
    toggleTheme,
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
    exchangeDarkRelic,
    performAtonement,

    // Admin actions
    createEvent,
    deleteEvent,
    createAgenda,
    deleteAgenda,
    createAnnouncement,
    togglePinAnnouncement,
    deleteAnnouncement,
    createGalleryItem,
    deleteGalleryItem,
    upsertStaffMember,
    deleteStaffMember,
    grantLeaderboardXp,
    createTitle,
    deleteTitle,
    grantTitleToMember,
    revokeTitleFromMember,
    adjustReputation,
    verifyPromoteAdventurer,
    createQuest,
    deleteQuest,
    updateBotConfig,
    triggerBotAction,
    seedFirestoreFromPreview,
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

