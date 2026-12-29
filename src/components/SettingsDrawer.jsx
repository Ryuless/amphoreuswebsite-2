import { useEffect } from 'react';
import { Activity, Award, Check, Globe, Lock, MessageCircle, Monitor, Moon, Radio, RotateCcw, ShieldOff, Sun, Users, X } from 'lucide-react';
import { useAmphoreus } from '../context/AmphoreusContext';
import { DEFAULT_PRIVACY_SETTINGS, USER_STATUS_META } from '../utils/friendHelpers';
import AmphoreusLogo from './AmphoreusLogo';
import ToggleSwitch from './ToggleSwitch';
import { UserStatusDot, UserStatusPill } from './UserStatusDot';

export default function SettingsDrawer() {
  const {
    settingsOpen,
    setSettingsOpen,
    setTelemetryOpen,
    setAuthModalOpen,
    currentUser,
    theme,
    deviceTheme,
    themeMode,
    setThemeMode,
    reducedMotion,
    setReducedMotion,
    myPrivacySettings,
    updatePrivacySettings,
    myStatusState,
    updateUserStatusPreference,
    networkTelemetry,
    liveSyncSource,
    replayNetworkScene,
    notify,
  } = useAmphoreus();

  useEffect(() => {
    if (!settingsOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setSettingsOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [settingsOpen, setSettingsOpen]);

  if (!settingsOpen) return null;

  const themeOptions = [
    {
      id: 'system',
      label: 'Default Device',
      detail: `Otomatis mengikuti sistem (${deviceTheme === 'dark' ? 'Dark' : 'Light'})`,
      icon: Monitor,
    },
    {
      id: 'light',
      label: 'Light Mode',
      detail: 'Sunlit Travertine siang yang cerah dan hangat',
      icon: Sun,
    },
    {
      id: 'dark',
      label: 'Dark Mode',
      detail: 'Eclipse Obsidian malam dengan kontras lembut',
      icon: Moon,
    },
  ];

  const handleSelectTheme = (nextMode) => {
    setThemeMode(nextMode);
    const label =
      nextMode === 'system'
        ? `Mengikuti Default Device (${deviceTheme === 'dark' ? 'Dark' : 'Light'})`
        : nextMode === 'dark'
          ? 'Dark Mode'
          : 'Light Mode';
    notify(`Theme diubah ke: ${label}`, 'info');
  };

  const handlePrivacyToggle = async (key, nextVal, labelOn, labelOff) => {
    await updatePrivacySettings({ [key]: nextVal });
    notify(nextVal ? labelOn : labelOff, 'info');
  };

  const handleStatusSelect = async (nextMode) => {
    await updateUserStatusPreference(nextMode);
    if (nextMode === 'auto') {
      notify(
        `Status disinkronkan realtime dengan Discord (${USER_STATUS_META[myStatusState.discordStatus]?.label || 'Online'}).`,
        'info'
      );
    } else {
      notify(`Status user diubah manual ke: ${USER_STATUS_META[nextMode]?.label || nextMode}`, 'info');
    }
  };

  const dmPermissionOptions = [
    {
      id: 'everyone',
      label: 'Semua Member Amphoreus',
      detail: 'Siapa saja (selain yang diblokir) bisa memulai Live Chat',
      icon: Globe,
    },
    {
      id: 'friends',
      label: 'Hanya Teman (Friendlist)',
      detail: 'Hanya teman yang sudah diterima yang dapat mengirim pesan',
      icon: Users,
    },
    {
      id: 'nobody',
      label: 'Tutup Live Chat Masuk',
      detail: 'Tidak ada member lain yang bisa mengirim DM ke Anda',
      icon: ShieldOff,
    },
  ];

  const handleResetDefaults = async () => {
    setThemeMode('system');
    setReducedMotion(false);
    if (currentUser) {
      await Promise.all([
        updatePrivacySettings({ ...DEFAULT_PRIVACY_SETTINGS }),
        updateUserStatusPreference('auto'),
      ]);
    }
    notify('Pengaturan tampilan, status & privasi dikembalikan ke default.', 'success');
  };

  return (
    <div
      className="scrim-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Website Settings"
      onClick={() => setSettingsOpen(false)}
    >
      <aside className="side-drawer" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <AmphoreusLogo size={34} showText={false} />
            <div>
              <h2 style={{ fontSize: '1.9rem', lineHeight: 1 }}>Settings</h2>
            </div>
          </div>
          <button type="button" onClick={() => setSettingsOpen(false)} aria-label="Tutup pengaturan">
            <X size={20} color="var(--ink-secondary)" />
          </button>
        </div>

        {/* 1. Theme Switcher (Moved from Navbar) */}
        <div className="settings-section">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '12px' }}>
            <span className="section-sublabel">Tampilan &amp; Tema</span>
            <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>
              Aktif: {theme === 'dark' ? 'Dark' : 'Light'}
            </span>
          </div>

          <div className="settings-theme-list" role="radiogroup" aria-label="Pilih mode tema website">
            {themeOptions.map((opt) => {
              const Icon = opt.icon;
              const isSelected = themeMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  onClick={() => handleSelectTheme(opt.id)}
                  className={`settings-theme-option ${isSelected ? 'active' : ''}`}
                >
                  <span className="settings-theme-left">
                    <span className="settings-theme-icon">
                      <Icon size={16} aria-hidden="true" />
                    </span>
                    <span>
                      <span className="settings-theme-name">{opt.label}</span>
                      <span className="settings-theme-detail">{opt.detail}</span>
                    </span>
                  </span>
                  {isSelected && (
                    <span className="settings-theme-check" aria-hidden="true">
                      <Check size={13} strokeWidth={2.5} />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* 2. Status Aktivitas User (Realtime Discord / Manual) */}
        <div className="settings-section">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <span className="section-sublabel">Status User</span>
            {currentUser && (
              <UserStatusPill
                status={myStatusState.status}
                mode={myStatusState.mode}
                activityText={myStatusState.activityText}
                showMode
              />
            )}
          </div>

          {!currentUser ? (
            <p style={{ fontSize: '0.84rem', color: 'var(--ink-muted)', marginTop: '10px' }}>
              Login Discord untuk menyinkronkan status Online / DND / Idle / Invisible Anda.
            </p>
          ) : (
            <div style={{ marginTop: '12px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <button
                type="button"
                onClick={() => handleStatusSelect('auto')}
                className={`settings-theme-option ${myStatusState.mode === 'auto' ? 'active' : ''}`}
              >
                <span className="settings-theme-left">
                  <span className="settings-theme-icon">
                    <Radio size={15} aria-hidden="true" />
                  </span>
                  <span>
                    <span className="settings-theme-name">Realtime Data Discord (Otomatis)</span>
                    <span className="settings-theme-detail">
                      Saat ini terdeteksi: {USER_STATUS_META[myStatusState.discordStatus]?.label || 'Invisible'}
                    </span>
                  </span>
                </span>
                {myStatusState.mode === 'auto' && (
                  <span className="settings-theme-check" aria-hidden="true">
                    <Check size={13} strokeWidth={2.5} />
                  </span>
                )}
              </button>

              <div className="settings-status-grid" role="radiogroup" aria-label="Status user manual">
                {['online', 'idle', 'dnd', 'invisible'].map((stKey) => {
                  const meta = USER_STATUS_META[stKey];
                  const activeManual = myStatusState.mode === 'manual' && myStatusState.status === stKey;
                  return (
                    <button
                      key={stKey}
                      type="button"
                      role="radio"
                      aria-checked={activeManual}
                      onClick={() => handleStatusSelect(stKey)}
                      className={`settings-status-btn ${activeManual ? 'active' : ''}`}
                    >
                      <UserStatusDot status={stKey} size="md" bordered={false} />
                      <span style={{ flex: 1, textAlign: 'left' }}>
                        <span style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600 }}>{meta.label}</span>
                        <span style={{ display: 'block', fontSize: '0.68rem', color: 'var(--ink-muted)' }}>{meta.shortLabel}</span>
                      </span>
                      {activeManual && <Check size={13} color="var(--accent-terracotta)" aria-hidden="true" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* 3. Privasi & Pengaturan Pertemanan */}
        <div className="settings-section">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '10px', marginBottom: '12px' }}>
            <span className="section-sublabel">Privasi &amp; Pertemanan</span>
            {currentUser && (
              <span className="mono" style={{ fontSize: '0.7rem', color: 'var(--accent-laurel)' }}>
                Tersinkron ke akun
              </span>
            )}
          </div>

          {!currentUser ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', alignItems: 'flex-start' }}>
              <p style={{ fontSize: '0.84rem', color: 'var(--ink-secondary)', lineHeight: 1.55 }}>
                Masuk dengan akun Discord Anda untuk mengatur Auto Reject Friends, Private Profile, dan visibilitas UID.
              </p>
              <button
                type="button"
                className="action-primary"
                onClick={() => {
                  setSettingsOpen(false);
                  setAuthModalOpen(true);
                }}
              >
                <Lock size={14} aria-hidden="true" />
                <span>Login Discord</span>
              </button>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <ToggleSwitch
                checked={myPrivacySettings.autoRejectFriends}
                onChange={(val) =>
                  handlePrivacyToggle(
                    'autoRejectFriends',
                    val,
                    'Auto Reject Friends aktif: permintaan masuk ditolak otomatis.',
                    'Auto Reject Friends dimatikan.'
                  )
                }
                label="Auto Reject Friends"
                hint={
                  myPrivacySettings.autoRejectFriends
                    ? 'Permintaan pertemanan baru otomatis ditolak'
                    : 'Menerima permintaan pertemanan dari member lain'
                }
              />

              <ToggleSwitch
                checked={myPrivacySettings.privateProfile}
                onChange={(val) =>
                  handlePrivacyToggle(
                    'privateProfile',
                    val,
                    'Private Profile diaktifkan.',
                    'Profil kembali terbuka untuk komunitas.'
                  )
                }
                label="Private Profile"
                hint={
                  myPrivacySettings.privateProfile
                    ? 'Statistik, Title Arsenal, Game UID & riwayat disembunyikan'
                    : 'Semua member dapat melihat halaman profil Anda'
                }
              />

              {myPrivacySettings.privateProfile && (
                <div className="settings-sub-toggle">
                  <ToggleSwitch
                    compact
                    checked={myPrivacySettings.allowFriendsViewPrivate}
                    onChange={(val) =>
                      handlePrivacyToggle(
                        'allowFriendsViewPrivate',
                        val,
                        'Teman diizinkan melihat profil privat Anda.',
                        'Profil dikunci total untuk semua pengguna lain.'
                      )
                    }
                    label="Izinkan Teman Lihat Profil Privat"
                    hint="Kecualikan teman dari penguncian profil"
                  />
                </div>
              )}

              <ToggleSwitch
                checked={myPrivacySettings.hideFriendlist}
                onChange={(val) =>
                  handlePrivacyToggle(
                    'hideFriendlist',
                    val,
                    'Daftar teman disembunyikan dari profil publik.',
                    'Daftar teman ditampilkan kembali di profil.'
                  )
                }
                label="Sembunyikan Friendlist"
                hint="Pengunjung tidak bisa melihat daftar teman Anda"
              />

              <ToggleSwitch
                checked={myPrivacySettings.hideGameUids}
                onChange={(val) =>
                  handlePrivacyToggle(
                    'hideGameUids',
                    val,
                    'UID Game disembunyikan dari pengguna non-teman.',
                    'UID Game kembali terlihat di direktori.'
                  )
                }
                label="Sembunyikan Game UID (Non-Teman)"
                hint="Masking kode UID di Games Connection & Profil"
              />

              <ToggleSwitch
                checked={myPrivacySettings.hideFromSearch}
                onChange={(val) =>
                  handlePrivacyToggle(
                    'hideFromSearch',
                    val,
                    'Akun disembunyikan dari pencarian member publik.',
                    'Akun tampil kembali di pencarian member.'
                  )
                }
                label="Sembunyikan dari Pencarian Member"
                hint="Tidak tampil di hasil Search untuk non-teman"
              />

              <ToggleSwitch
                checked={myPrivacySettings.muteFriendWaves}
                onChange={(val) =>
                  handlePrivacyToggle(
                    'muteFriendWaves',
                    val,
                    'Sapaan pertemanan dibisukan.',
                    'Sapaan pertemanan diaktifkan kembali.'
                  )
                }
                label="Mute Friend Waves (Tolak Sapaan)"
                hint="Nonaktifkan sapaan wave masuk dari teman"
              />
            </div>
          )}
        </div>

        {/* 3B. Adventurer Quest & Auto-Claim */}
        <div className="settings-section">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '10px', marginBottom: '12px' }}>
            <span className="section-sublabel" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
              <Award size={14} aria-hidden="true" />
              <span>Adventurer Quest &amp; Klaim</span>
            </span>
            {currentUser && (
              <span
                className="mono"
                style={{
                  fontSize: '0.68rem',
                  color: myPrivacySettings.autoClaimQuest ? 'var(--accent-laurel)' : 'var(--ink-muted)',
                }}
              >
                {myPrivacySettings.autoClaimQuest ? 'AUTO-CLAIM AKTIF' : 'MANUAL CLAIM'}
              </span>
            )}
          </div>

          {!currentUser ? (
            <p style={{ fontSize: '0.84rem', color: 'var(--ink-muted)' }}>
              Masuk Discord untuk mengatur mode Auto-Claim Daily &amp; Weekly Quest Anda.
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <ToggleSwitch
                checked={Boolean(myPrivacySettings.autoClaimQuest)}
                onChange={(val) =>
                  handlePrivacyToggle(
                    'autoClaimQuest',
                    val,
                    'Auto-Claim Quest diaktifkan! Quest selesai otomatis terclaim & dihitung untuk syarat naik Rank.',
                    'Mode kembali ke Manual Claim. Bot akan memberi tahu Anda ketika quest selesai.'
                  )
                }
                label="Auto-Claim Quest (Daily / Weekly)"
                hint={
                  myPrivacySettings.autoClaimQuest
                    ? 'Quest Daily/Weekly yang selesai langsung terclaim otomatis & langsung masuk hitungan syarat naik Tier/Rank.'
                    : 'Default: quest tidak otomatis terclaim; bot akan memberi tahu Anda saat selesai untuk diklaim manual.'
                }
              />
            </div>
          )}
        </div>

        {/* 4. Privasi Live Chat (Direct Messaging) */}
        <div className="settings-section">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '10px', marginBottom: '12px' }}>
            <span className="section-sublabel" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
              <MessageCircle size={14} aria-hidden="true" />
              <span>Privasi Live Chat</span>
            </span>
            {currentUser && (
              <span className="mono" style={{ fontSize: '0.68rem', color: 'var(--accent-cobalt)' }}>
                {myPrivacySettings.dmPermission === 'nobody'
                  ? 'DM DITUTUP'
                  : myPrivacySettings.dmPermission === 'friends'
                    ? 'KHUSUS TEMAN'
                    : 'TERBUKA'}
              </span>
            )}
          </div>

          {!currentUser ? (
            <p style={{ fontSize: '0.84rem', color: 'var(--ink-muted)' }}>
              Masuk Discord untuk mengatur siapa yang boleh mengirim Live Chat, tanda Dibaca, dan status mengetik.
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <span className="field-label" style={{ marginTop: '2px' }}>
                Siapa yang Bisa Mengirim Live Chat ke Anda
              </span>
              <div className="settings-theme-list" role="radiogroup" aria-label="Izin pengirim Live Chat" style={{ marginTop: '2px', marginBottom: '4px' }}>
                {dmPermissionOptions.map((opt) => {
                  const Icon = opt.icon;
                  const active = (myPrivacySettings.dmPermission || 'everyone') === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() =>
                        handlePrivacyToggle(
                          'dmPermission',
                          opt.id,
                          `Izin Live Chat diubah ke: ${opt.label}`,
                          `Izin Live Chat diubah ke: ${opt.label}`
                        )
                      }
                      className={`settings-theme-option ${active ? 'active' : ''}`}
                    >
                      <span className="settings-theme-left">
                        <span className="settings-theme-icon">
                          <Icon size={15} aria-hidden="true" />
                        </span>
                        <span>
                          <span className="settings-theme-name">{opt.label}</span>
                          <span className="settings-theme-detail">{opt.detail}</span>
                        </span>
                      </span>
                      {active && (
                        <span className="settings-theme-check" aria-hidden="true">
                          <Check size={13} strokeWidth={2.5} />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              <ToggleSwitch
                checked={myPrivacySettings.showTypingIndicator}
                onChange={(val) =>
                  handlePrivacyToggle(
                    'showTypingIndicator',
                    val,
                    'Indikator Sedang Mengetik diaktifkan.',
                    'Indikator Sedang Mengetik disembunyikan.'
                  )
                }
                label='Tampilkan "Sedang Mengetik"'
                hint={
                  myPrivacySettings.showTypingIndicator
                    ? 'Lawan chat melihat saat Anda sedang mengetik pesan'
                    : 'Aktivitas mengetik Anda bersifat privat'
                }
              />

              <ToggleSwitch
                checked={myPrivacySettings.showReadReceipts}
                onChange={(val) =>
                  handlePrivacyToggle(
                    'showReadReceipts',
                    val,
                    'Tanda Dibaca (Read Receipt) diaktifkan.',
                    'Tanda Dibaca disembunyikan.'
                  )
                }
                label='Kirim Tanda "Dibaca"'
                hint={
                  myPrivacySettings.showReadReceipts
                    ? 'Pengirim tahu saat Anda sudah membuka pesannya'
                    : 'Membaca pesan tanpa mengirim laporan waktu baca'
                }
              />

              <ToggleSwitch
                checked={myPrivacySettings.hideOnlineInChat}
                onChange={(val) =>
                  handlePrivacyToggle(
                    'hideOnlineInChat',
                    val,
                    'Status aktif Anda disembunyikan di jendela Live Chat.',
                    'Status aktif Anda tampil normal di Live Chat.'
                  )
                }
                label="Sembunyikan Status Online di Chat"
                hint="Tampak tersembunyi/offline pada header dan daftar percakapan"
              />

              <ToggleSwitch
                checked={myPrivacySettings.muteChatAlerts}
                onChange={(val) =>
                  handlePrivacyToggle(
                    'muteChatAlerts',
                    val,
                    'Notifikasi toast Live Chat dibisukan.',
                    'Notifikasi pesan masuk diaktifkan kembali.'
                  )
                }
                label="Bisukan Notifikasi Pesan Baru"
                hint="Matikan popup toast ketika ada DM masuk (badge unread tetap aktif)"
              />
            </div>
          )}
        </div>

        {/* 3. Motion & Accessibility */}
        <div className="settings-section">
          <span className="section-sublabel" style={{ marginBottom: '12px' }}>Animasi &amp; Kenyamanan</span>
          <ToggleSwitch
            checked={reducedMotion}
            onChange={(val) => {
              setReducedMotion(val);
              notify(val ? 'Mode Reduce Motion diaktifkan.' : 'Animasi penuh diaktifkan kembali.', 'info');
            }}
            label="Reduce Motion (Kurangi Animasi)"
            hint={reducedMotion ? 'Rotasi astrolabe & transisi diredam' : 'Animasi halus penuh aktif'}
          />
        </div>

        {/* 4. Network & Bridge Telemetry Controls */}
        <div className="settings-section">
          <span className="section-sublabel" style={{ marginBottom: '10px' }}>Jaringan &amp; Diagnostik</span>
          <div className="stream-list">
            <div className="stream-row" style={{ display: 'flex', justifyContent: 'space-between', padding: '12px 0' }}>
              <span style={{ fontSize: '0.84rem', color: 'var(--ink-muted)' }}>Kecepatan Jaringan</span>
              <span className="mono" style={{ fontSize: '0.82rem', fontWeight: 600 }}>
                {networkTelemetry?.effectiveLabel} · {networkTelemetry?.downlinkLabel}
              </span>
            </div>
            <div className="stream-row" style={{ display: 'flex', justifyContent: 'space-between', padding: '12px 0' }}>
              <span style={{ fontSize: '0.84rem', color: 'var(--ink-muted)' }}>Latensi / RTT</span>
              <span className="mono" style={{ fontSize: '0.82rem', fontWeight: 600 }}>
                {networkTelemetry?.rttMs ?? 0} ms
              </span>
            </div>
            <div className="stream-row" style={{ display: 'flex', justifyContent: 'space-between', padding: '12px 0' }}>
              <span style={{ fontSize: '0.84rem', color: 'var(--ink-muted)' }}>Status Sinkronisasi</span>
              <span className="mono" style={{ fontSize: '0.82rem', fontWeight: 600, color: liveSyncSource === 'mongodb' ? 'var(--accent-laurel)' : 'var(--accent-bronze)' }}>
                {liveSyncSource === 'mongodb' ? 'Terhubung ke Discord · Live' : 'Mode Lokal'}
              </span>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginTop: '16px' }}>
            <button
              type="button"
              className="action-outline"
              onClick={() => {
                setSettingsOpen(false);
                replayNetworkScene();
              }}
            >
              <Radio size={14} aria-hidden="true" />
              <span>Uji Kecepatan &amp; Loading Scene</span>
            </button>
            <button
              type="button"
              className="action-outline"
              onClick={() => {
                setSettingsOpen(false);
                setTelemetryOpen(true);
              }}
            >
              <Activity size={14} aria-hidden="true" />
              <span>Live Telemetry</span>
            </button>
          </div>
        </div>

        {/* 5. Reset */}
        <div className="settings-section" style={{ borderBottom: 'none', paddingBottom: 0 }}>
          <button
            type="button"
            className="action-subtle"
            onClick={handleResetDefaults}
            style={{ fontSize: '0.82rem', color: 'var(--ink-muted)' }}
          >
            <RotateCcw size={14} aria-hidden="true" />
            <span>Kembalikan Pengaturan ke Default</span>
          </button>
        </div>
      </aside>
    </div>
  );
}
