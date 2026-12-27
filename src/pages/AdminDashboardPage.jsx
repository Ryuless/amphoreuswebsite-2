import { useEffect, useState } from 'react';
import { Activity, ArrowUpRight, Award, BarChart3, Calendar, Clock, Crown, Database, Edit3, Folder, Hash, Image, Link2, Megaphone, MessageCircle, Percent, Pin, Plus, Power, Radio, RefreshCw, Save, Scale, Send, ShieldAlert, SlidersHorizontal, Sparkles, Trash2, Trophy, Volume2, X } from 'lucide-react';
import { useAmphoreus } from '../context/AmphoreusContext';
import { setFastBotConfigPolling } from '../services/mongoClient';
import { GOD_HIERARCHY } from '../data/seedData';
import AmphoreusLogo from '../components/AmphoreusLogo';
import CustomSelect from '../components/CustomSelect';
import { GuildReputationAdminPanel, TitleAtelierPanel } from '../components/GuildGovernancePanel';
import ImageUploadField from '../components/ImageUploadField';
import ModalPortal from '../components/ModalPortal';
import MongoMonitorPanel from '../components/MongoMonitorPanel';
import { AnimatedNumber } from '../components/MotionPrimitives';
import PaginationBar from '../components/PaginationBar';
import RealtimeStatsPanel from '../components/RealtimeStatsPanel';
import RetentionCountdown from '../components/RetentionCountdown';
import ShopDiscountAdminPanel from '../components/ShopDiscountAdminPanel';
import TemplateEditorField from '../components/TemplateEditorField';
import TierBadge, { GodBadge } from '../components/TierBadge';
import ToggleSwitch from '../components/ToggleSwitch';
import { formatVoiceDuration, getDayKey, getIsoWeekKey } from '../utils/activityStatsHelpers';
import { stripDiscordEmoji } from '../utils/discordAuth';
import { GUILD_CLASSES, GUILD_RACES, GUILD_RANK_LADDER } from '../utils/reputationHelpers';

const TABS = [
  {
    id: 'overview',
    label: 'Bridge & Telemetry',
    icon: Radio,
    subtitle: 'Pantau konektivitas MongoDB, identitas bot aktif, serta aliran sinkronisasi Discord secara menyeluruh.',
  },
  {
    id: 'analytics',
    label: 'Statistik Realtime',
    icon: BarChart3,
    subtitle: 'Analisis aktivitas chat dan durasi voice harian hingga mingguan dari seluruh channel terpantau.',
  },
  {
    id: 'database',
    label: 'Monitor Database',
    icon: Database,
    subtitle: 'Pantau statistik operasi Read & Write MongoDB dari Web API dan Bot Discord, ukuran Atlas, koleksi, serta opcounters.',
  },
  {
    id: 'bot-settings',
    label: 'Setting Bot',
    icon: SlidersHorizontal,
    subtitle: 'Konfigurasi server binding, latency realtime, welcome dan goodbye detector, boost highlight, serta cakupan XP.',
  },
  {
    id: 'titles',
    label: 'Title Atelier',
    icon: Award,
    subtitle: 'Tempa gelar eksklusif komunitas dan anugerahkan langsung ke profil warga Amphoreus.',
  },
  {
    id: 'shop-discounts',
    label: 'Shop & Diskon',
    icon: Percent,
    subtitle: 'Atur diskon global menyeluruh, diskon per grup (Item, Kosmetik, Package), atau override harga satuan di Treasury Shop.',
  },
  {
    id: 'reputation',
    label: 'Guild & Reputasi',
    icon: Scale,
    subtitle: 'Verifikasi antrean promosi Rank Adventurer Guild serta atur reputasi jalur Sanctum maupun Obsidian.',
  },
  {
    id: 'annocement',
    label: 'Annocement',
    icon: Megaphone,
    subtitle: 'Terbitkan dekrit resmi Dewan GOD menuju broadsheet website dan kanal pengumuman Discord.',
  },
  {
    id: 'event',
    label: 'Event',
    icon: Calendar,
    subtitle: 'Jadwalkan turnamen atau acara komunitas beserta kuota partisipasi dan sinkronisasi RSVP.',
  },
  {
    id: 'agenda',
    label: 'Agenda',
    icon: Clock,
    subtitle: 'Susun kalender kegiatan mingguan di berbagai stage suara dan kanal diskusi komunitas.',
  },
  {
    id: 'galery',
    label: 'Galery',
    icon: Image,
    subtitle: 'Kurasi dan publikasikan karya visual serta dokumentasi pilihan warga Amphoreus.',
  },
  {
    id: 'god',
    label: 'GOD Roster',
    icon: Crown,
    subtitle: 'Kelola roster empat tatanan Dewan GOD beserta spesialisasi domain masing-masing.',
  },
  {
    id: 'leaderboard',
    label: 'Leaderboard XP',
    icon: Trophy,
    subtitle: 'Tinjau klasemen XP gabungan dan sesuaikan poin kontribusi warga secara langsung.',
  },
];

function buildAnnouncementMentionOptions(availableRoles = []) {
  return [
    { value: 'everyone', label: '@everyone (Default)', hint: 'Tag seluruh member server/channel' },
    { value: 'here', label: '@here', hint: 'Tag hanya member yang sedang online' },
    { value: 'none', label: 'Tanpa Tag (Silent)', hint: 'Kirim tanpa mention siapapun' },
    ...(availableRoles || []).map((r) => {
      const cleanName = stripDiscordEmoji(r.name) || r.name;
      return {
        value: r.id,
        label: `@${cleanName}`,
        hint: `Tag Role ID ${r.id}`,
      };
    }),
  ];
}

function formatAnnouncementMentionLabel(target, availableRoles = []) {
  const val = String(target || 'everyone').trim();
  if (!val || val === 'everyone') return '@everyone';
  if (val === 'here') return '@here';
  if (val === 'none') return 'Tanpa Tag';
  const found = (availableRoles || []).find((r) => r.id === val);
  if (found) {
    return `@${stripDiscordEmoji(found.name) || found.name}`;
  }
  return `@Role(${val.slice(-4)})`;
}

function AnnouncementFormFields({
  idPrefix,
  form,
  setForm,
  effectiveMention,
  mentionOptions,
  mentionExtra = null,
}) {
  return (
    <>
      <div className="inline-form-grid">
        <div className="field-stack">
          <label className="field-label" htmlFor={`${idPrefix}-title`}>Headline</label>
          <input
            id={`${idPrefix}-title`}
            required
            className="field-line"
            value={form.title}
            onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value }))}
            placeholder="Decree headline"
          />
        </div>
        <div className="field-stack">
          <label className="field-label" htmlFor={`${idPrefix}-cat`}>Category</label>
          <CustomSelect
            id={`${idPrefix}-cat`}
            value={form.category}
            onChange={(val) => setForm((prev) => ({ ...prev, category: val }))}
            options={['Decree', 'Community', 'Event', 'System']}
          />
        </div>
        <div className="field-stack">
          <label className="field-label" htmlFor={`${idPrefix}-prio`}>Priority</label>
          <CustomSelect
            id={`${idPrefix}-prio`}
            value={form.priority}
            onChange={(val) => setForm((prev) => ({ ...prev, priority: val }))}
            options={[
              { value: 'normal', label: 'Normal' },
              { value: 'pinned', label: 'Pinned', hint: 'Sematkan di atas broadsheet' },
            ]}
          />
        </div>
        <div className="field-stack">
          <label className="field-label" htmlFor={`${idPrefix}-mention`}>Tag Role Discord</label>
          <CustomSelect
            id={`${idPrefix}-mention`}
            value={effectiveMention}
            onChange={(val) => setForm((prev) => ({ ...prev, mentionTarget: val }))}
            options={mentionOptions}
          />
        </div>
        <div className="field-stack">
          <label className="field-label" htmlFor={`${idPrefix}-tags`}>Tags</label>
          <input
            id={`${idPrefix}-tags`}
            className="field-line"
            value={form.tags}
            onChange={(e) => setForm((prev) => ({ ...prev, tags: e.target.value }))}
            placeholder="Bot, Patch, Council"
          />
        </div>
      </div>
      {mentionExtra}
      <div className="field-stack">
        <label className="field-label" htmlFor={`${idPrefix}-body`}>Dispatch Body</label>
        <textarea
          id={`${idPrefix}-body`}
          required
          rows={4}
          className="field-line"
          value={form.body}
          onChange={(e) => setForm((prev) => ({ ...prev, body: e.target.value }))}
          placeholder="Write the official dispatch"
        />
      </div>
      <ImageUploadField
        id={`${idPrefix}-img`}
        label="Gambar Pengumuman (Opsional)"
        value={form.imageUrl}
        onChange={(val) => setForm((prev) => ({ ...prev, imageUrl: val }))}
      />
    </>
  );
}

function EventFormFields({ idPrefix, form, setForm, includeStatus = false }) {
  return (
    <>
      <div className="inline-form-grid">
        <div className="field-stack">
          <label className="field-label" htmlFor={`${idPrefix}-title`}>Title</label>
          <input
            id={`${idPrefix}-title`}
            required
            className="field-line"
            value={form.title}
            onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value }))}
          />
        </div>
        <div className="field-stack">
          <label className="field-label" htmlFor={`${idPrefix}-game`}>Game / Topic</label>
          <input
            id={`${idPrefix}-game`}
            className="field-line"
            value={form.game}
            onChange={(e) => setForm((prev) => ({ ...prev, game: e.target.value }))}
          />
        </div>
        <div className="field-stack">
          <label className="field-label" htmlFor={`${idPrefix}-cat`}>Category</label>
          <CustomSelect
            id={`${idPrefix}-cat`}
            value={form.category}
            onChange={(val) => setForm((prev) => ({ ...prev, category: val }))}
            options={['Tournament', 'Symposium', 'Exhibition']}
          />
        </div>
        <div className="field-stack">
          <label className="field-label" htmlFor={`${idPrefix}-date`}>Starts At</label>
          <input
            id={`${idPrefix}-date`}
            type="datetime-local"
            className="field-line"
            value={form.startsAt}
            onChange={(e) => setForm((prev) => ({ ...prev, startsAt: e.target.value }))}
          />
        </div>
        <div className="field-stack">
          <label className="field-label" htmlFor={`${idPrefix}-chan`}>Discord Channel</label>
          <input
            id={`${idPrefix}-chan`}
            className="field-line"
            value={form.channelName}
            onChange={(e) => setForm((prev) => ({ ...prev, channelName: e.target.value }))}
          />
        </div>
        <div className="field-stack">
          <label className="field-label" htmlFor={`${idPrefix}-max`}>Max Slots</label>
          <input
            id={`${idPrefix}-max`}
            type="number"
            className="field-line"
            value={form.maxParticipants}
            onChange={(e) => setForm((prev) => ({ ...prev, maxParticipants: e.target.value }))}
          />
        </div>
        <div className="field-stack">
          <label className="field-label" htmlFor={`${idPrefix}-rew`}>Reward</label>
          <input
            id={`${idPrefix}-rew`}
            className="field-line"
            value={form.reward}
            onChange={(e) => setForm((prev) => ({ ...prev, reward: e.target.value }))}
          />
        </div>
        {includeStatus && (
          <div className="field-stack">
            <label className="field-label" htmlFor={`${idPrefix}-status`}>Status</label>
            <CustomSelect
              id={`${idPrefix}-status`}
              value={form.status || 'upcoming'}
              onChange={(val) => setForm((prev) => ({ ...prev, status: val }))}
              options={[
                { value: 'upcoming', label: 'Upcoming' },
                { value: 'live', label: 'Live Now' },
              ]}
            />
          </div>
        )}
      </div>
      <ImageUploadField
        id={`${idPrefix}-img`}
        label="Banner Event (Opsional)"
        value={form.imageUrl}
        onChange={(val) => setForm((prev) => ({ ...prev, imageUrl: val }))}
      />
      <div className="field-stack">
        <label className="field-label" htmlFor={`${idPrefix}-desc`}>Description</label>
        <textarea
          id={`${idPrefix}-desc`}
          required
          rows={3}
          className="field-line"
          value={form.description}
          onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
        />
      </div>
    </>
  );
}

function AgendaFormFields({ idPrefix, form, setForm, includeStatus = false }) {
  return (
    <>
      <div className="inline-form-grid">
        <div className="field-stack">
          <label className="field-label" htmlFor={`${idPrefix}-title`}>Session Title</label>
          <input
            id={`${idPrefix}-title`}
            required
            className="field-line"
            value={form.title}
            onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value }))}
          />
        </div>
        <div className="field-stack">
          <label className="field-label" htmlFor={`${idPrefix}-day`}>Day Label</label>
          <input
            id={`${idPrefix}-day`}
            className="field-line"
            value={form.dayLabel}
            onChange={(e) => setForm((prev) => ({ ...prev, dayLabel: e.target.value }))}
          />
        </div>
        <div className="field-stack">
          <label className="field-label" htmlFor={`${idPrefix}-date`}>Date</label>
          <input
            id={`${idPrefix}-date`}
            type="date"
            className="field-line"
            value={form.dateISO}
            onChange={(e) => setForm((prev) => ({ ...prev, dateISO: e.target.value }))}
          />
        </div>
        <div className="field-stack">
          <label className="field-label" htmlFor={`${idPrefix}-time`}>Time Range</label>
          <input
            id={`${idPrefix}-time`}
            className="field-line"
            value={form.timeRange}
            onChange={(e) => setForm((prev) => ({ ...prev, timeRange: e.target.value }))}
          />
        </div>
        <div className="field-stack">
          <label className="field-label" htmlFor={`${idPrefix}-chan`}>Channel</label>
          <input
            id={`${idPrefix}-chan`}
            className="field-line"
            value={form.channelName}
            onChange={(e) => setForm((prev) => ({ ...prev, channelName: e.target.value }))}
          />
        </div>
        <div className="field-stack">
          <label className="field-label" htmlFor={`${idPrefix}-cat`}>Category</label>
          <CustomSelect
            id={`${idPrefix}-cat`}
            value={form.category}
            onChange={(val) => setForm((prev) => ({ ...prev, category: val }))}
            options={['Voice & XP', 'Lore & Talk', 'Games Co-op', 'Council']}
          />
        </div>
        {includeStatus && (
          <div className="field-stack">
            <label className="field-label" htmlFor={`${idPrefix}-status`}>Status</label>
            <CustomSelect
              id={`${idPrefix}-status`}
              value={form.status || 'upcoming'}
              onChange={(val) => setForm((prev) => ({ ...prev, status: val }))}
              options={[
                { value: 'upcoming', label: 'Upcoming' },
                { value: 'live', label: 'Live Now' },
              ]}
            />
          </div>
        )}
      </div>
      <div className="field-stack">
        <label className="field-label" htmlFor={`${idPrefix}-desc`}>Notes</label>
        <input
          id={`${idPrefix}-desc`}
          className="field-line"
          value={form.description}
          onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
        />
      </div>
      <ImageUploadField
        id={`${idPrefix}-img`}
        label="Gambar Agenda (Opsional)"
        value={form.imageUrl}
        onChange={(val) => setForm((prev) => ({ ...prev, imageUrl: val }))}
      />
    </>
  );
}

function GalleryFormFields({ idPrefix, form, setForm }) {
  return (
    <>
      <div className="inline-form-grid">
        <div className="field-stack">
          <label className="field-label" htmlFor={`${idPrefix}-title`}>Title</label>
          <input
            id={`${idPrefix}-title`}
            required
            className="field-line"
            value={form.title}
            onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value }))}
          />
        </div>
        <div className="field-stack">
          <label className="field-label" htmlFor={`${idPrefix}-cat`}>Category</label>
          <CustomSelect
            id={`${idPrefix}-cat`}
            value={form.category}
            onChange={(val) => setForm((prev) => ({ ...prev, category: val }))}
            options={['Fanart', 'In-Game', 'Lore', 'Community']}
          />
        </div>
        <div className="field-stack">
          <label className="field-label" htmlFor={`${idPrefix}-artist`}>Artist Credit</label>
          <input
            id={`${idPrefix}-artist`}
            className="field-line"
            value={form.artistName}
            onChange={(e) => setForm((prev) => ({ ...prev, artistName: e.target.value }))}
          />
        </div>
      </div>
      <div className="field-stack">
        <label className="field-label" htmlFor={`${idPrefix}-cap`}>Caption</label>
        <input
          id={`${idPrefix}-cap`}
          className="field-line"
          value={form.caption}
          onChange={(e) => setForm((prev) => ({ ...prev, caption: e.target.value }))}
        />
      </div>
      <ImageUploadField
        id={`${idPrefix}-url`}
        required
        label="Gambar Karya Galery"
        value={form.imageUrl}
        onChange={(val) => setForm((prev) => ({ ...prev, imageUrl: val }))}
      />
    </>
  );
}

function toDateTimeLocalValue(raw) {
  const s = String(raw || '').trim();
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(s)) return s.slice(0, 16);
  const dt = new Date(s);
  if (Number.isNaN(dt.getTime())) return '2026-12-22T20:00';
  const pad = (n) => String(n).padStart(2, '0');
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
}

function LatencySparkline({ history, currentPing }) {
  const points = history && history.length > 1 ? history : [currentPing || 32, currentPing || 32];
  const width = 220;
  const height = 44;
  const maxVal = Math.max(80, ...points);
  const minVal = 0;

  const coords = points.map((val, idx) => {
    const x = (idx / Math.max(1, points.length - 1)) * (width - 8) + 4;
    const y = height - 6 - ((val - minVal) / (maxVal - minVal)) * (height - 12);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  const last = coords[coords.length - 1].split(',');
  const pingColor =
    currentPing < 80 ? 'var(--accent-laurel)' : currentPing < 160 ? 'var(--accent-bronze)' : 'var(--accent-terracotta)';

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-label="Realtime Bot Latency">
        <polyline
          fill="none"
          stroke={pingColor}
          strokeWidth="2"
          strokeLinejoin="round"
          strokeLinecap="round"
          points={coords.join(' ')}
        />
        <circle cx={last[0]} cy={last[1]} r="4" fill={pingColor} />
      </svg>
      <div>
        <div className="mono" style={{ fontSize: '1.35rem', fontWeight: 700, color: pingColor, lineHeight: 1 }}>
          {currentPing} ms
        </div>
        <div className="mono" style={{ fontSize: '0.68rem', color: 'var(--ink-muted)', marginTop: '3px' }}>
          LIVE LATENCY
        </div>
      </div>
    </div>
  );
}

function ProgressionNotifyBlock({
  idPrefix,
  contextKey,
  kicker,
  heading,
  description,
  icon: HeaderIcon,
  enabled,
  onToggleEnabled,
  enabledLabel,
  mentionEnabled,
  onToggleMention,
  channelId,
  onChangeChannel,
  channelLabel,
  channelPlaceholder,
  botConfig = {},
  botStatus = {},
  availableChannels = [],
  availableCategories = [],
  availableRoles = [],
  titleValue,
  onChangeTitle,
  titlePlaceholder,
  messageValue,
  onChangeMessage,
  testLabel,
  onTest,
}) {
  const channelOptions = availableChannels.map((ch) => ({
    value: ch.id,
    label: `#${stripDiscordEmoji(ch.name) || ch.name}`,
    hint: `ID ${ch.id}`,
  }));

  return (
    <div style={{ padding: '24px 0', borderBottom: '1px solid var(--rule-hairline)' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <span className="kicker" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
            <HeaderIcon size={13} aria-hidden="true" /> {kicker}
          </span>
          <h3 style={{ fontSize: '1.85rem', marginTop: '4px' }}>{heading}</h3>
          <p style={{ color: 'var(--ink-secondary)', fontSize: '0.88rem', marginTop: '4px', maxWidth: '64ch' }}>
            {description}
          </p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
          <ToggleSwitch checked={enabled} onChange={onToggleEnabled} label={enabledLabel} />
          <button
            type="button"
            className="action-outline"
            style={{ padding: '6px 12px', fontSize: '0.78rem' }}
            onClick={onTest}
          >
            <Send size={13} aria-hidden="true" />
            <span>{testLabel}</span>
          </button>
        </div>
      </div>

      <div className="inline-form-grid">
        {channelOptions.length > 0 && (
          <div className="field-stack">
            <label className="field-label" htmlFor={`${idPrefix}-ch-pick`}>Pilih Channel Discord</label>
            <CustomSelect
              id={`${idPrefix}-ch-pick`}
              value={channelId || ''}
              placeholder="Pilih channel tujuan..."
              onChange={onChangeChannel}
              options={channelOptions}
            />
          </div>
        )}

        <div className="field-stack">
          <label className="field-label" htmlFor={`${idPrefix}-ch-id`}>{channelLabel}</label>
          <input
            id={`${idPrefix}-ch-id`}
            list={availableChannels.length > 0 ? 'discord-channel-list' : undefined}
            className="field-line mono"
            value={channelId || ''}
            onChange={(e) => onChangeChannel(e.target.value)}
            placeholder={channelPlaceholder}
          />
        </div>
      </div>

      <div style={{ marginBottom: '16px' }}>
        <TemplateEditorField
          id={`${idPrefix}-title`}
          label="Judul Embed Notifikasi"
          multiline={false}
          value={titleValue}
          onChange={onChangeTitle}
          placeholder={titlePlaceholder}
          contextKey={contextKey}
          channelId={channelId}
          botConfig={botConfig}
          botStatus={botStatus}
          availableChannels={availableChannels}
          availableCategories={availableCategories}
          availableRoles={availableRoles}
        />
      </div>

      <div style={{ marginBottom: '14px' }}>
        <ToggleSwitch
          compact
          checked={mentionEnabled}
          onChange={onToggleMention}
          label="Tag / Mention user (@user) di pesan notifikasi Discord"
          hint="Matikan jika hanya ingin menampilkan nama tanpa ping notifikasi"
        />
      </div>

      <TemplateEditorField
        id={`${idPrefix}-msg`}
        label="Teks Pesan Notifikasi"
        rows={2}
        value={messageValue}
        onChange={onChangeMessage}
        contextKey={contextKey}
        channelId={channelId}
        botConfig={botConfig}
        botStatus={botStatus}
        availableChannels={availableChannels}
        availableCategories={availableCategories}
        availableRoles={availableRoles}
      />
    </div>
  );
}

function BotSettingsPanel({
  botConfig,
  botStatus,
  pingHistory,
  updateBotConfig,
  triggerBotAction,
  draftPatch,
  setDraftPatch,
}) {
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setFastBotConfigPolling(true);
    return () => setFastBotConfigPolling(false);
  }, []);
  const cfg = {
    ...botConfig,
    ...draftPatch,
    activityScopeEnabled:
      draftPatch.activityScopeEnabled !== undefined
        ? Boolean(draftPatch.activityScopeEnabled)
        : Boolean(botConfig.activityScopeEnabled),
    activityTargets:
      draftPatch.activityTargets !== undefined
        ? draftPatch.activityTargets
        : Array.isArray(botConfig.activityTargets)
          ? botConfig.activityTargets
          : [],
    channels: { ...(botConfig.channels || {}), ...(draftPatch.channels || {}) },
    roles: { ...(botConfig.roles || {}), ...(draftPatch.roles || {}) },
    rankRoles: { ...(botConfig.rankRoles || {}), ...(draftPatch.rankRoles || {}) },
  };
  const setCfg = (updaterOrObj) => {
    setDraftPatch((prevDraft) => {
      const currentCfg = {
        ...botConfig,
        ...prevDraft,
        activityScopeEnabled:
          prevDraft.activityScopeEnabled !== undefined
            ? Boolean(prevDraft.activityScopeEnabled)
            : Boolean(botConfig.activityScopeEnabled),
        activityTargets:
          prevDraft.activityTargets !== undefined
            ? prevDraft.activityTargets
            : Array.isArray(botConfig.activityTargets)
              ? botConfig.activityTargets
              : [],
        channels: { ...(botConfig.channels || {}), ...(prevDraft.channels || {}) },
        roles: { ...(botConfig.roles || {}), ...(prevDraft.roles || {}) },
        rankRoles: { ...(botConfig.rankRoles || {}), ...(prevDraft.rankRoles || {}) },
      };
      const nextFull = typeof updaterOrObj === 'function' ? updaterOrObj(currentCfg) : updaterOrObj;
      const nextDraft = { ...prevDraft };
      for (const [k, v] of Object.entries(nextFull || {})) {
        if (k === 'channels' || k === 'roles' || k === 'rankRoles') {
          const baseNested = botConfig[k] || {};
          const patchNested = { ...(prevDraft[k] || {}) };
          for (const [nk, nv] of Object.entries(v || {})) {
            if (nv !== baseNested[nk] || nk in patchNested) {
              patchNested[nk] = nv;
            }
          }
          if (Object.keys(patchNested).length > 0) {
            nextDraft[k] = patchNested;
          }
        } else if (v !== currentCfg[k] || k in prevDraft) {
          nextDraft[k] = v;
        }
      }
      return nextDraft;
    });
  };
  const hasUnsavedChanges = Object.keys(draftPatch).length > 0;
  const [newTarget, setNewTarget] = useState({ id: '', kind: 'category', scope: 'both', name: '' });
  const [targetError, setTargetError] = useState('');

  const availableChannels = botConfig.availableChannels || [];
  const availableVoiceChannels = botConfig.availableVoiceChannels || [];
  const availableCategories = botConfig.availableCategories || [];
  const availableRoles = botConfig.availableRoles || [];

  const activeTargets = Array.isArray(cfg.activityTargets) ? cfg.activityTargets : [];

  const discordTargetOptions = [
    ...availableCategories.map((c) => {
      const cleanName = stripDiscordEmoji(c.name) || c.name;
      return {
        value: `category:${c.id}`,
        label: `[CATEGORY] ${cleanName}`,
        hint: `Seluruh channel chat, thread & voice di kategori ${cleanName}`,
        meta: { id: c.id, kind: 'category', scope: 'both', name: cleanName },
      };
    }),
    ...availableChannels.map((ch) => {
      const cleanName = stripDiscordEmoji(ch.name) || ch.name;
      return {
        value: `channel:${ch.id}`,
        label: `[CHAT] #${cleanName}`,
        hint: `Text Channel ID ${ch.id}`,
        meta: { id: ch.id, kind: 'channel', scope: 'chat', name: `#${cleanName}` },
      };
    }),
    ...availableVoiceChannels.map((vc) => {
      const cleanName = stripDiscordEmoji(vc.name) || vc.name;
      return {
        value: `voice:${vc.id}`,
        label: `[VOICE] ${cleanName}`,
        hint: `Voice Channel ID ${vc.id}`,
        meta: { id: vc.id, kind: 'channel', scope: 'voice', name: cleanName },
      };
    }),
  ];

  const resolveKnownTargetMeta = (rawId) => {
    const rawStr = String(rawId || '').trim();
    const idMatch = rawStr.match(/\d{17,22}/);
    const clean = idMatch ? idMatch[0] : rawStr;
    const cat = availableCategories.find((c) => c.id === clean);
    if (cat) return { kind: 'category', name: stripDiscordEmoji(cat.name) || cat.name, suggestedScope: 'both' };
    const tc = availableChannels.find((c) => c.id === clean);
    if (tc) return { kind: 'channel', name: `#${stripDiscordEmoji(tc.name) || tc.name}`, suggestedScope: 'chat' };
    const vc = availableVoiceChannels.find((c) => c.id === clean);
    if (vc) return { kind: 'channel', name: stripDiscordEmoji(vc.name) || vc.name, suggestedScope: 'voice' };
    return null;
  };

  const clearActivityDraftKeys = () => {
    setDraftPatch((prev) => {
      const next = { ...prev };
      delete next.activityScopeEnabled;
      delete next.activityTargets;
      return next;
    });
  };

  const handleToggleActivityScope = async (nextEnabled) => {
    if (saving) return;
    const prevDraft = draftPatch;
    setSaving(true);
    setCfg((prev) => ({ ...prev, activityScopeEnabled: nextEnabled }));
    try {
      const ok = await updateBotConfig({
        activityScopeEnabled: nextEnabled,
        activityTargets: activeTargets,
      });
      if (ok !== false) {
        clearActivityDraftKeys();
      } else {
        setDraftPatch(prevDraft);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleAddActivityTarget = async () => {
    if (saving) return;
    const raw = String(newTarget.id || '').trim();
    const idMatch = raw.match(/\d{17,22}/);
    const cleanId = idMatch ? idMatch[0] : raw;
    if (!/^\d{17,22}$/.test(cleanId)) {
      setTargetError('Masukkan Channel ID / Category ID Discord yang valid (17-22 digit angka).');
      return;
    }
    setTargetError('');
    const known = resolveKnownTargetMeta(cleanId);
    const entry = {
      id: cleanId,
      kind: known?.kind || newTarget.kind || 'channel',
      scope: newTarget.scope || known?.suggestedScope || 'both',
      name:
        String(newTarget.name || '').trim() ||
        known?.name ||
        (newTarget.kind === 'category' ? `Category ${cleanId.slice(-4)}` : `Channel ${cleanId.slice(-4)}`),
    };
    const nextTargets = [entry, ...activeTargets.filter((t) => t.id !== cleanId)];
    const prevDraft = draftPatch;
    setSaving(true);
    setCfg((prev) => ({
      ...prev,
      activityScopeEnabled: true,
      activityTargets: nextTargets,
    }));
    try {
      const ok = await updateBotConfig({
        activityScopeEnabled: true,
        activityTargets: nextTargets,
      });
      if (ok !== false) {
        setNewTarget({ id: '', kind: 'category', scope: 'both', name: '' });
        clearActivityDraftKeys();
      } else {
        setDraftPatch(prevDraft);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveActivityTarget = async (targetId) => {
    if (saving) return;
    const prevDraft = draftPatch;
    const nextTargets = activeTargets.filter((t) => t.id !== targetId);
    setSaving(true);
    setCfg((prev) => ({
      ...prev,
      activityTargets: nextTargets,
    }));
    try {
      const ok = await updateBotConfig({
        activityScopeEnabled: Boolean(cfg.activityScopeEnabled),
        activityTargets: nextTargets,
      });
      if (ok !== false) {
        clearActivityDraftKeys();
      } else {
        setDraftPatch(prevDraft);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleCycleTargetScope = async (targetId) => {
    if (saving) return;
    const prevDraft = draftPatch;
    const order = ['both', 'chat', 'voice'];
    const nextTargets = activeTargets.map((t) => {
      if (t.id !== targetId) return t;
      const idx = order.indexOf(t.scope || 'both');
      const nextScope = order[(idx + 1) % order.length];
      return { ...t, scope: nextScope };
    });
    setSaving(true);
    setCfg((prev) => ({ ...prev, activityTargets: nextTargets }));
    try {
      const ok = await updateBotConfig({
        activityScopeEnabled: Boolean(cfg.activityScopeEnabled),
        activityTargets: nextTargets,
      });
      if (ok !== false) {
        clearActivityDraftKeys();
      } else {
        setDraftPatch(prevDraft);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleChannelChange = (key, value) => {
    setCfg((prev) => ({
      ...prev,
      channels: { ...prev.channels, [key]: value },
    }));
  };

  const handleRoleChange = (tier, value) => {
    setCfg((prev) => ({
      ...prev,
      roles: { ...prev.roles, [tier]: value },
    }));
  };

  const handleRankRoleChange = (rankId, value) => {
    setCfg((prev) => ({
      ...prev,
      rankRoles: { ...prev.rankRoles, [rankId]: value },
    }));
  };

  const rankRoleSelectOptions = [
    { value: '', label: '-- Tidak Ada Role Rank --', hint: 'Kosongkan jika rank ini tidak memberi role' },
    ...availableRoles.map((r) => {
      const cleanName = stripDiscordEmoji(r.name) || r.name;
      return {
        value: r.id,
        label: `@${cleanName}`,
        hint: `Role ID ${r.id}`,
      };
    }),
  ];

  const textChannelSelectOptions = [
    { value: '', label: '-- Pilih Text Channel --', hint: 'Pilih channel dari server Discord' },
    ...availableChannels.map((ch) => {
      const cleanName = stripDiscordEmoji(ch.name) || ch.name;
      return {
        value: ch.id,
        label: `#${cleanName}`,
        hint: `Channel ID ${ch.id}`,
      };
    }),
  ];

  const reactionPresetOptions = [
    { value: 'check', label: 'Check Mark (:white_check_mark:)', hint: 'Default aman di semua server' },
    { value: 'shield', label: 'Shield (:shield:)', hint: 'Tema Guild / Pelindung' },
    { value: 'swords', label: 'Crossed Swords (:crossed_swords:)', hint: 'Tema Adventurer / Petarung' },
    { value: 'scroll', label: 'Scroll (:scroll:)', hint: 'Tema Piagam / Pendaftaran' },
    { value: 'crown', label: 'Crown (:crown:)', hint: 'Tema Kerajaan / Sanctum' },
    { value: 'star', label: 'Star (:star:)', hint: 'Bintang Emas' },
  ];

  const saveAll = async (e) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      const ok = await updateBotConfig({
        activeGuildId: cfg.activeGuildId,
        activeGuildName: cfg.activeGuildName,
        websiteUrl: cfg.websiteUrl,
        botPresenceText: cfg.botPresenceText,
        xpEnabled: cfg.xpEnabled,
        xpMultiplier: Number(cfg.xpMultiplier) || 1,
        chatXpMin: Number(cfg.chatXpMin) || 15,
        chatXpMax: Number(cfg.chatXpMax) || 25,
        chatCooldownSeconds: Number(cfg.chatCooldownSeconds) || 45,
        voiceXpPerMinute: Number(cfg.voiceXpPerMinute) || 12,
        autoSyncAvatars: cfg.autoSyncAvatars,
        autoPostOutbox: cfg.autoPostOutbox,
        activityScopeEnabled: Boolean(cfg.activityScopeEnabled),
        activityTargets: activeTargets,
        welcomeMessageEnabled: cfg.welcomeMessageEnabled,
        welcomeBotMode: cfg.welcomeBotMode,
        welcomeMessageTemplate: cfg.welcomeMessageTemplate,
        goodbyeMessageEnabled: cfg.goodbyeMessageEnabled,
        goodbyeBotMode: cfg.goodbyeBotMode,
        goodbyeMessageTemplate: cfg.goodbyeMessageTemplate,
        boostHighlightEnabled: cfg.boostHighlightEnabled,
        boostTagGodStaff: cfg.boostTagGodStaff,
        boostBonusXp: Number(cfg.boostBonusXp) || 0,
        boostMessageTemplate: cfg.boostMessageTemplate,
        levelUpNotifyEnabled: cfg.levelUpNotifyEnabled !== false,
        levelUpMentionUser: cfg.levelUpMentionUser !== false,
        levelUpTitleTemplate: cfg.levelUpTitleTemplate,
        levelUpMessageTemplate: cfg.levelUpMessageTemplate,
        tierUpNotifyEnabled: cfg.tierUpNotifyEnabled !== false,
        tierUpMentionUser: cfg.tierUpMentionUser !== false,
        tierUpTitleTemplate: cfg.tierUpTitleTemplate,
        tierUpMessageTemplate: cfg.tierUpMessageTemplate,
        questNotifyEnabled: cfg.questNotifyEnabled !== false,
        questNotifyMentionUser: cfg.questNotifyMentionUser !== false,
        questNotifyDelivery: cfg.questNotifyDelivery || 'dm_first',
        chatDmNotifyEnabled: cfg.chatDmNotifyEnabled !== false,
        chatDmIncludePreview: cfg.chatDmIncludePreview !== false,
        chatDmRespectUserMute: cfg.chatDmRespectUserMute !== false,
        chatDmCooldownSeconds: Math.max(0, Number(cfg.chatDmCooldownSeconds ?? 60) || 0),
        chatDmTemplate: cfg.chatDmTemplate,
        autoRoleMemberId: cfg.autoRoleMemberId || '',
        rankRoleSyncEnabled: cfg.rankRoleSyncEnabled !== false,
        rankRoleExclusive: cfg.rankRoleExclusive !== false,
        rankRoles: cfg.rankRoles || {},
        reactionRegisterEnabled: Boolean(cfg.reactionRegisterEnabled),
        reactionRegisterFlow: cfg.reactionRegisterFlow || 'interactive',
        reactionRegisterAnyEmoji: Boolean(cfg.reactionRegisterAnyEmoji),
        guildRegistrationMessageId: String(cfg.guildRegistrationMessageId || '').trim(),
        guildRegistrationEmoji: String(cfg.guildRegistrationEmoji || 'check').trim() || 'check',
        reactionDefaultRace: cfg.reactionDefaultRace || 'Human',
        reactionDefaultClass: cfg.reactionDefaultClass || 'Swordman',
        reactionRegisterTitle: cfg.reactionRegisterTitle || '',
        reactionRegisterDescription: cfg.reactionRegisterDescription || '',
        channels: cfg.channels,
        roles: cfg.roles,
      });
      if (ok !== false) {
        setDraftPatch({});
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={saveAll}>
      {/* Live Status, Connected Server & Realtime Latency Banner */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '20px', marginBottom: '22px' }}>
        <div>
          <span className="kicker">Live Discord Control Plane</span>
          <h2 style={{ fontSize: '2.35rem', marginTop: '4px' }}>Setting Bot</h2>
          <p style={{ color: 'var(--ink-secondary)', marginTop: '4px', maxWidth: '58ch' }}>
            Kelola koneksi server, pantau status & latency realtime, atur Welcome Chat, Goodbye Chat (dengan
            deteksi Bot/Manusia), serta Server Boost Highlight secara langsung.
          </p>
          <div className="mono" style={{ fontSize: '0.72rem', color: 'var(--ink-muted)', marginTop: '6px' }}>
            Tersinkron realtime: {availableChannels.length} chat · {availableVoiceChannels.length} voice ·{' '}
            {availableCategories.length} kategori · {availableRoles.length} role
          </div>
        </div>

        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <button type="button" className="action-outline" onClick={() => triggerBotAction('SYNC_GUILD')}>
            <RefreshCw size={14} />
            <span>Sync Channel, Role &amp; Server</span>
          </button>
          {botConfig.connected ? (
            <button
              type="button"
              className="action-outline"
              style={{ color: 'var(--accent-terracotta)', borderBottomColor: 'var(--accent-terracotta)' }}
              onClick={() => triggerBotAction('DISCONNECT_GUILD')}
            >
              <Power size={14} />
              <span>Disconnect</span>
            </button>
          ) : (
            <button type="button" className="action-primary" onClick={() => triggerBotAction('CONNECT_GUILD')}>
              <Link2 size={14} />
              <span>Connect Server</span>
            </button>
          )}
        </div>
      </div>

      {/* 1. Server Terkoneksi, 2. Status Bot, 3. Latency Bot Realtime */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
          gap: '24px',
          padding: '20px 0',
          borderTop: '1.5px solid var(--rule-strong)',
          borderBottom: '1px solid var(--rule-hairline)',
          alignItems: 'center',
        }}
      >
        <div>
          <span className="field-label">Server Terkoneksi</span>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: '1.7rem', lineHeight: 1.1, marginTop: '4px' }}>
            {botStatus.guildName || cfg.activeGuildName || 'Unbound'}
          </div>
          <div className="mono" style={{ fontSize: '0.72rem', color: 'var(--ink-muted)', marginTop: '4px' }}>
            ID: {cfg.activeGuildId || botStatus.guildId || 'Run /server-connect'} | {botStatus.humanCount} Humans · {botStatus.botCount} Bots
          </div>
        </div>

        <div>
          <span className="field-label">Status Bot</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '6px' }}>
            <span className={`pulse-beacon ${botStatus.online && botConfig.connected ? '' : 'offline'}`} />
            <strong className="mono" style={{ fontSize: '1rem', color: botStatus.online && botConfig.connected ? 'var(--accent-laurel)' : 'var(--accent-terracotta)' }}>
              {botStatus.online && botConfig.connected ? 'ONLINE & SYNCED' : botConfig.connected ? 'OFFLINE' : 'DISCONNECTED'}
            </strong>
          </div>
          <div className="mono" style={{ fontSize: '0.72rem', color: 'var(--ink-muted)', marginTop: '4px' }}>
            {botStatus.botTag} | {botStatus.onlineCount} Users Online | {botStatus.voiceActiveCount} Voice
          </div>
        </div>

        <div>
          <span className="field-label" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
            <Activity size={12} /> Latency Bot Realtime
          </span>
          <div style={{ marginTop: '6px' }}>
            <LatencySparkline history={pingHistory} currentPing={botStatus.pingMs} />
          </div>
        </div>
      </div>

      {/* Shared autocomplete datalists */}
      {availableChannels.length > 0 && (
        <datalist id="discord-channel-list">
          {availableChannels.map((ch) => (
            <option key={ch.id} value={ch.id}>
              #{ch.name}
            </option>
          ))}
        </datalist>
      )}
      {availableRoles.length > 0 && (
        <datalist id="discord-role-list">
          {availableRoles.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </datalist>
      )}

      {/* 4. Welcome Chat (Member Baru Join + Deteksi Bot) */}
      <div style={{ padding: '24px 0', borderBottom: '1px solid var(--rule-hairline)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
          <div>
            <span className="kicker">Member Join Automation</span>
            <h3 style={{ fontSize: '1.85rem', marginTop: '4px' }}>Welcome Chat</h3>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
            <ToggleSwitch
              checked={Boolean(cfg.welcomeMessageEnabled)}
              onChange={(val) => setCfg({ ...cfg, welcomeMessageEnabled: val })}
              label="Aktifkan Welcome Chat"
            />
            <button
              type="button"
              className="action-outline"
              style={{ padding: '6px 12px', fontSize: '0.78rem' }}
              onClick={() =>
                triggerBotAction('TEST_WELCOME', {
                  channelId: cfg.channels?.welcome,
                  template: cfg.welcomeMessageTemplate,
                  botMode: cfg.welcomeBotMode,
                })
              }
            >
              <Send size={13} />
              <span>Test Welcome</span>
            </button>
          </div>
        </div>

        <div className="inline-form-grid">
          <div className="field-stack">
            <label className="field-label" htmlFor="bs-ch-welcome">Channel Welcome ID</label>
            <input
              id="bs-ch-welcome"
              list={availableChannels.length > 0 ? 'discord-channel-list' : undefined}
              className="field-line mono"
              value={cfg.channels?.welcome || ''}
              onChange={(e) => handleChannelChange('welcome', e.target.value)}
              placeholder="Channel ID untuk welcome"
            />
          </div>

          <div className="field-stack">
            <label className="field-label" htmlFor="bs-wel-botmode">Deteksi Bot / Manusia</label>
            <CustomSelect
              id="bs-wel-botmode"
              value={cfg.welcomeBotMode || 'detect_and_tag'}
              onChange={(val) => setCfg({ ...cfg, welcomeBotMode: val })}
              options={[
                { value: 'detect_and_tag', label: 'Deteksi & Tandai (Bot vs Manusia)', hint: 'Tandai otomatis [BOT ACCOUNT] vs [HUMAN CITIZEN]' },
                { value: 'ignore_bots', label: 'Abaikan Bot (Hanya Member Manusia)', hint: 'Skip akun bot saat join' },
                { value: 'allow_all', label: 'Kirim Semua Tanpa Label Deteksi', hint: 'Sama untuk seluruh akun' },
              ]}
            />
          </div>

          <div className="field-stack">
            <label className="field-label" htmlFor="bs-autorole">Auto-Role Member Baru (Skip Bot)</label>
            <input
              id="bs-autorole"
              list={availableRoles.length > 0 ? 'discord-role-list' : undefined}
              className="field-line mono"
              value={cfg.autoRoleMemberId || ''}
              onChange={(e) => setCfg({ ...cfg, autoRoleMemberId: e.target.value })}
              placeholder="Role ID otomatis saat join"
            />
          </div>
        </div>

        <TemplateEditorField
          id="bs-wel-tpl"
          label="Template Pesan Welcome"
          rows={2}
          value={cfg.welcomeMessageTemplate || ''}
          onChange={(val) => setCfg({ ...cfg, welcomeMessageTemplate: val })}
          contextKey="welcome"
          channelId={cfg.channels?.welcome || ''}
          botConfig={cfg}
          botStatus={botStatus}
          availableChannels={availableChannels}
          availableCategories={availableCategories}
          availableRoles={availableRoles}
        />
      </div>

      {/* 5. Goodbye Chat (Member Leave + Deteksi Bot) */}
      <div style={{ padding: '24px 0', borderBottom: '1px solid var(--rule-hairline)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
          <div>
            <span className="kicker">Member Leave Automation</span>
            <h3 style={{ fontSize: '1.85rem', marginTop: '4px' }}>Goodbye Chat</h3>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
            <ToggleSwitch
              checked={Boolean(cfg.goodbyeMessageEnabled)}
              onChange={(val) => setCfg({ ...cfg, goodbyeMessageEnabled: val })}
              label="Aktifkan Goodbye Chat"
            />
            <button
              type="button"
              className="action-outline"
              style={{ padding: '6px 12px', fontSize: '0.78rem' }}
              onClick={() =>
                triggerBotAction('TEST_GOODBYE', {
                  channelId: cfg.channels?.goodbye,
                  template: cfg.goodbyeMessageTemplate,
                  botMode: cfg.goodbyeBotMode,
                })
              }
            >
              <Send size={13} />
              <span>Test Goodbye</span>
            </button>
          </div>
        </div>

        <div className="inline-form-grid">
          <div className="field-stack">
            <label className="field-label" htmlFor="bs-ch-goodbye">Channel Goodbye ID</label>
            <input
              id="bs-ch-goodbye"
              list={availableChannels.length > 0 ? 'discord-channel-list' : undefined}
              className="field-line mono"
              value={cfg.channels?.goodbye || ''}
              onChange={(e) => handleChannelChange('goodbye', e.target.value)}
              placeholder="Channel ID untuk goodbye"
            />
          </div>

          <div className="field-stack">
            <label className="field-label" htmlFor="bs-bye-botmode">Deteksi Bot / Manusia</label>
            <CustomSelect
              id="bs-bye-botmode"
              value={cfg.goodbyeBotMode || 'ignore_bots'}
              onChange={(val) => setCfg({ ...cfg, goodbyeBotMode: val })}
              options={[
                { value: 'ignore_bots', label: 'Abaikan Bot (Hanya Member Manusia)', hint: 'Skip akun bot saat leave' },
                { value: 'detect_and_tag', label: 'Deteksi & Tandai (Bot vs Manusia)', hint: 'Tandai otomatis [BOT ACCOUNT] vs [HUMAN CITIZEN]' },
                { value: 'allow_all', label: 'Kirim Semua Tanpa Label Deteksi', hint: 'Sama untuk seluruh akun' },
              ]}
            />
          </div>
        </div>

        <TemplateEditorField
          id="bs-bye-tpl"
          label="Template Pesan Goodbye"
          rows={2}
          value={cfg.goodbyeMessageTemplate || ''}
          onChange={(val) => setCfg({ ...cfg, goodbyeMessageTemplate: val })}
          contextKey="goodbye"
          channelId={cfg.channels?.goodbye || ''}
          botConfig={cfg}
          botStatus={botStatus}
          availableChannels={availableChannels}
          availableCategories={availableCategories}
          availableRoles={availableRoles}
        />
      </div>

      {/* 6. Highlight Chat (Server Boosting oleh Member / Staff GOD) */}
      <div style={{ padding: '24px 0', borderBottom: '1px solid var(--rule-hairline)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
          <div>
            <span className="kicker" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
              <Sparkles size={13} /> Server Booster Celebration
            </span>
            <h3 style={{ fontSize: '1.85rem', marginTop: '4px' }}>Highlight Chat (Server Boost)</h3>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
            <ToggleSwitch
              checked={Boolean(cfg.boostHighlightEnabled)}
              onChange={(val) => setCfg({ ...cfg, boostHighlightEnabled: val })}
              label="Aktifkan Boost Highlight"
            />
            <button
              type="button"
              className="action-outline"
              style={{ padding: '6px 12px', fontSize: '0.78rem' }}
              onClick={() =>
                triggerBotAction('TEST_BOOST', {
                  channelId: cfg.channels?.boostHighlight,
                  template: cfg.boostMessageTemplate,
                  bonusXp: cfg.boostBonusXp,
                  tagGodStaff: cfg.boostTagGodStaff,
                })
              }
            >
              <Send size={13} />
              <span>Test Boost Highlight</span>
            </button>
          </div>
        </div>

        <div className="inline-form-grid">
          <div className="field-stack">
            <label className="field-label" htmlFor="bs-ch-boost">Channel Boost Highlight ID</label>
            <input
              id="bs-ch-boost"
              list={availableChannels.length > 0 ? 'discord-channel-list' : undefined}
              className="field-line mono"
              value={cfg.channels?.boostHighlight || ''}
              onChange={(e) => handleChannelChange('boostHighlight', e.target.value)}
              placeholder="Channel ID untuk highlight booster"
            />
          </div>
          <div className="field-stack">
            <label className="field-label" htmlFor="bs-boost-xp">Bonus XP Booster (Otomatis)</label>
            <input
              id="bs-boost-xp"
              type="number"
              className="field-line mono"
              value={cfg.boostBonusXp ?? 500}
              onChange={(e) => setCfg({ ...cfg, boostBonusXp: e.target.value })}
            />
          </div>
        </div>

        <div style={{ marginBottom: '14px' }}>
          <ToggleSwitch
            checked={Boolean(cfg.boostTagGodStaff)}
            onChange={(val) => setCfg({ ...cfg, boostTagGodStaff: val })}
            label="Bedakan Highlight saat Staff GOD (Primodial / Titan / Olimpus / Demigod) melakukan Boost"
          />
        </div>

        <TemplateEditorField
          id="bs-boost-tpl"
          label="Template Highlight Boost"
          rows={2}
          value={cfg.boostMessageTemplate || ''}
          onChange={(val) => setCfg({ ...cfg, boostMessageTemplate: val })}
          contextKey="boost"
          channelId={cfg.channels?.boostHighlight || ''}
          botConfig={cfg}
          botStatus={botStatus}
          availableChannels={availableChannels}
          availableCategories={availableCategories}
          availableRoles={availableRoles}
        />
      </div>

      {/* 6B. Notifikasi Naik Level (Channel & Teks Terpisah) */}
      <ProgressionNotifyBlock
        idPrefix="bs-lvl"
        contextKey="levelUp"
        kicker="Level Progression Channel"
        heading="Notifikasi Naik Level"
        description="Channel terpisah khusus pengumuman saat member naik Level EXP dari Chat Discord, Voice Room, maupun Reward."
        icon={Trophy}
        enabled={cfg.levelUpNotifyEnabled !== false}
        onToggleEnabled={(val) => setCfg({ ...cfg, levelUpNotifyEnabled: val })}
        enabledLabel="Aktifkan Notif Naik Level"
        mentionEnabled={cfg.levelUpMentionUser !== false}
        onToggleMention={(val) => setCfg({ ...cfg, levelUpMentionUser: val })}
        channelId={cfg.channels?.levelUp || ''}
        onChangeChannel={(val) => handleChannelChange('levelUp', val)}
        channelLabel="Channel Naik Level ID"
        channelPlaceholder="Channel ID khusus notifikasi naik level"
        botConfig={cfg}
        botStatus={botStatus}
        availableChannels={availableChannels}
        availableCategories={availableCategories}
        availableRoles={availableRoles}
        titleValue={cfg.levelUpTitleTemplate || ''}
        onChangeTitle={(val) => setCfg({ ...cfg, levelUpTitleTemplate: val })}
        titlePlaceholder="Naik Level · LV.{oldLevel} -> LV.{newLevel}"
        messageValue={cfg.levelUpMessageTemplate || ''}
        onChangeMessage={(val) => setCfg({ ...cfg, levelUpMessageTemplate: val })}
        testLabel="Test Naik Level"
        onTest={() =>
          triggerBotAction('TEST_LEVEL_UP', {
            channelId: cfg.channels?.levelUp,
            titleTemplate: cfg.levelUpTitleTemplate,
            messageTemplate: cfg.levelUpMessageTemplate,
            mentionUser: cfg.levelUpMentionUser !== false,
          })
        }
      />

      {/* 6C. Notifikasi Naik Tier (Channel & Teks Terpisah) */}
      <ProgressionNotifyBlock
        idPrefix="bs-tier"
        contextKey="tierUp"
        kicker="Tier Ascension Channel"
        heading="Notifikasi Naik Tier (Rank / GOD / Reputasi)"
        description="Channel terpisah khusus pengumuman saat member naik Guild Rank (F-SSS), GOD Hierarchy Tier, atau Reputation Tier."
        icon={Crown}
        enabled={cfg.tierUpNotifyEnabled !== false}
        onToggleEnabled={(val) => setCfg({ ...cfg, tierUpNotifyEnabled: val })}
        enabledLabel="Aktifkan Notif Naik Tier"
        mentionEnabled={cfg.tierUpMentionUser !== false}
        onToggleMention={(val) => setCfg({ ...cfg, tierUpMentionUser: val })}
        channelId={cfg.channels?.tierUp || ''}
        onChangeChannel={(val) => handleChannelChange('tierUp', val)}
        channelLabel="Channel Naik Tier ID"
        channelPlaceholder="Channel ID khusus notifikasi naik tier"
        botConfig={cfg}
        botStatus={botStatus}
        availableChannels={availableChannels}
        availableCategories={availableCategories}
        availableRoles={availableRoles}
        titleValue={cfg.tierUpTitleTemplate || ''}
        onChangeTitle={(val) => setCfg({ ...cfg, tierUpTitleTemplate: val })}
        titlePlaceholder="Naik Tier · {newTier}"
        messageValue={cfg.tierUpMessageTemplate || ''}
        onChangeMessage={(val) => setCfg({ ...cfg, tierUpMessageTemplate: val })}
        testLabel="Test Naik Tier"
        onTest={() =>
          triggerBotAction('TEST_TIER_UP', {
            channelId: cfg.channels?.tierUp,
            titleTemplate: cfg.tierUpTitleTemplate,
            messageTemplate: cfg.tierUpMessageTemplate,
            mentionUser: cfg.tierUpMentionUser !== false,
          })
        }
      />

      {/* 6C-2. Notifikasi Quest Selesai (Daily & Weekly) */}
      <div style={{ padding: '24px 0', borderBottom: '1px solid var(--rule-hairline)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
          <div>
            <span className="kicker" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
              <Award size={13} aria-hidden="true" /> Quest Completion Alert
            </span>
            <h3 style={{ fontSize: '1.85rem', marginTop: '4px' }}>Notifikasi Quest Daily &amp; Weekly Selesai</h3>
            <p style={{ color: 'var(--ink-secondary)', fontSize: '0.88rem', marginTop: '4px', maxWidth: '64ch' }}>
              Bot memberitahu user secara otomatis ketika target Daily/Weekly Quest selesai (manual maupun auto-claim sesuai setting user).
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
            <ToggleSwitch
              checked={cfg.questNotifyEnabled !== false}
              onChange={(val) => setCfg({ ...cfg, questNotifyEnabled: val })}
              label="Aktifkan Notif Quest"
            />
            <button
              type="button"
              className="action-outline"
              style={{ padding: '6px 12px', fontSize: '0.78rem' }}
              onClick={() =>
                triggerBotAction('TEST_QUEST_NOTIFY', {
                  channelId: cfg.channels?.questNotify,
                  mentionUser: cfg.questNotifyMentionUser !== false,
                })
              }
            >
              <Send size={13} aria-hidden="true" />
              <span>Test Notif Quest</span>
            </button>
          </div>
        </div>

        <div className="inline-form-grid">
          <div className="field-stack">
            <label className="field-label" htmlFor="bs-quest-delivery">Metode Pengiriman</label>
            <CustomSelect
              id="bs-quest-delivery"
              value={cfg.questNotifyDelivery || 'dm_first'}
              onChange={(val) => setCfg({ ...cfg, questNotifyDelivery: val })}
              options={[
                {
                  value: 'dm_first',
                  label: 'DM User Utama (+Fallback Channel)',
                  hint: 'Kirim ke DM user; bila DM tertutup, otomatis kirim ke Channel Quest/Asal',
                },
                {
                  value: 'channel_only',
                  label: 'Channel Notifikasi Saja',
                  hint: 'Selalu kirim ke Channel Quest (atau channel aktivitas terakhir)',
                },
                {
                  value: 'both',
                  label: 'Kirim ke DM & Channel Sekaligus',
                  hint: 'Notifikasi ganda ke DM user dan Channel Quest',
                },
              ]}
            />
          </div>

          {availableChannels.length > 0 && (
            <div className="field-stack">
              <label className="field-label" htmlFor="bs-quest-ch-pick">Channel Notifikasi Quest (Opsional)</label>
              <CustomSelect
                id="bs-quest-ch-pick"
                value={cfg.channels?.questNotify || ''}
                placeholder="Default: ikuti DM / channel aktivitas"
                onChange={(val) => handleChannelChange('questNotify', val)}
                options={availableChannels.map((ch) => ({
                  value: ch.id,
                  label: `#${stripDiscordEmoji(ch.name) || ch.name}`,
                  hint: `ID ${ch.id}`,
                }))}
              />
            </div>
          )}

          <div className="field-stack">
            <label className="field-label" htmlFor="bs-quest-ch-id">Channel Quest Notify ID</label>
            <input
              id="bs-quest-ch-id"
              list={availableChannels.length > 0 ? 'discord-channel-list' : undefined}
              className="field-line mono"
              value={cfg.channels?.questNotify || ''}
              onChange={(e) => handleChannelChange('questNotify', e.target.value)}
              placeholder="Kosongkan untuk DM / channel asal"
            />
          </div>
        </div>

        <div style={{ marginTop: '6px' }}>
          <ToggleSwitch
            compact
            checked={cfg.questNotifyMentionUser !== false}
            onChange={(val) => setCfg({ ...cfg, questNotifyMentionUser: val })}
            label="Mention User saat dikirim ke Channel"
            hint="Sertakan ping <@user> jika notifikasi dikirim di channel server"
          />
        </div>
      </div>

      {/* 6D. Website Live Chat -> Discord DM Notification */}
      <div style={{ padding: '24px 0', borderBottom: '1px solid var(--rule-hairline)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
          <div>
            <span className="kicker" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
              <MessageCircle size={13} /> Realtime Live Chat Alert
            </span>
            <h3 style={{ fontSize: '1.85rem', marginTop: '4px' }}>Notifikasi DM Live Chat Website</h3>
            <p style={{ color: 'var(--ink-secondary)', fontSize: '0.88rem', marginTop: '4px', maxWidth: '62ch' }}>
              Bot otomatis mengirimkan DM Discord ke penerima ketika mendapat pesan Live Chat baru di website.
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
            <ToggleSwitch
              checked={cfg.chatDmNotifyEnabled !== false}
              onChange={(val) => setCfg({ ...cfg, chatDmNotifyEnabled: val })}
              label="Aktifkan Notifikasi DM"
            />
            <button
              type="button"
              className="action-outline"
              style={{ padding: '6px 12px', fontSize: '0.78rem' }}
              onClick={() =>
                triggerBotAction('TEST_CHAT_DM_NOTIFY', {
                  template: cfg.chatDmTemplate,
                  includePreview: cfg.chatDmIncludePreview !== false,
                })
              }
            >
              <Send size={13} />
              <span>Test DM ke Saya</span>
            </button>
          </div>
        </div>

        <div className="inline-form-grid">
          <div className="field-stack">
            <label className="field-label" htmlFor="bs-chat-dm-cd">Cooldown Notifikasi per Pengirim (detik)</label>
            <input
              id="bs-chat-dm-cd"
              type="number"
              min={0}
              className="field-line mono"
              value={cfg.chatDmCooldownSeconds ?? 60}
              onChange={(e) => setCfg({ ...cfg, chatDmCooldownSeconds: e.target.value })}
            />
          </div>
          <div className="field-stack" style={{ justifyContent: 'center', gap: '10px' }}>
            <ToggleSwitch
              compact
              checked={cfg.chatDmIncludePreview !== false}
              onChange={(val) => setCfg({ ...cfg, chatDmIncludePreview: val })}
              label="Sertakan Cuplikan Pesan di DM"
              hint="Matikan jika hanya ingin mengirim pemberitahuan tanpa isi teks"
            />
            <ToggleSwitch
              compact
              checked={cfg.chatDmRespectUserMute !== false}
              onChange={(val) => setCfg({ ...cfg, chatDmRespectUserMute: val })}
              label="Hormati Settingan Mute Notifikasi User"
              hint="Skip DM jika penerima mengaktifkan Mute Chat Alerts di Settings"
            />
          </div>
        </div>

        <TemplateEditorField
          id="bs-chat-dm-tpl"
          label="Template Pesan Notifikasi DM"
          rows={2}
          value={cfg.chatDmTemplate || ''}
          onChange={(val) => setCfg({ ...cfg, chatDmTemplate: val })}
          contextKey="chatDm"
          botConfig={cfg}
          botStatus={botStatus}
          availableChannels={availableChannels}
          availableCategories={availableCategories}
          availableRoles={availableRoles}
        />
      </div>

      {/* 7. Channel Dispatch, GOD Role Mapping, Presence & XP Engine */}
      <div style={{ padding: '24px 0' }}>
        <span className="kicker">Server Binding, Channel Dispatch & XP Engine</span>
        <div className="inline-form-grid">
          <div className="field-stack">
            <label className="field-label" htmlFor="bs-guild-name">Nama Server</label>
            <input
              id="bs-guild-name"
              className="field-line"
              value={cfg.activeGuildName || ''}
              onChange={(e) => setCfg({ ...cfg, activeGuildName: e.target.value })}
            />
          </div>
          <div className="field-stack">
            <label className="field-label" htmlFor="bs-guild-id">Discord Guild ID</label>
            <input
              id="bs-guild-id"
              className="field-line mono"
              value={cfg.activeGuildId || ''}
              onChange={(e) => setCfg({ ...cfg, activeGuildId: e.target.value })}
              placeholder="Otomatis terisi oleh /server-connect"
            />
          </div>
          <div className="field-stack">
            <label className="field-label" htmlFor="bs-web-url">Website Public URL (/website)</label>
            <input
              id="bs-web-url"
              className="field-line mono"
              value={cfg.websiteUrl || ''}
              onChange={(e) => setCfg({ ...cfg, websiteUrl: e.target.value })}
            />
          </div>
          <div className="field-stack">
            <label className="field-label" htmlFor="bs-presence">Bot Custom Status Text</label>
            <input
              id="bs-presence"
              className="field-line"
              value={cfg.botPresenceText || ''}
              onChange={(e) => setCfg({ ...cfg, botPresenceText: e.target.value })}
            />
          </div>
        </div>

        <div className="inline-form-grid" style={{ paddingTop: '6px' }}>
          {[
            ['announcements', 'Annocement Channel ID'],
            ['events', 'Event Channel ID'],
            ['agenda', 'Agenda Channel ID'],
            ['gallery', 'Galery Channel ID'],
            ['botLogs', 'Bot Audit Log Channel ID'],
          ].map(([key, label]) => (
            <div key={key} className="field-stack">
              <label className="field-label" htmlFor={`bs-ch-${key}`}>{label}</label>
              <input
                id={`bs-ch-${key}`}
                list={availableChannels.length > 0 ? 'discord-channel-list' : undefined}
                className="field-line mono"
                value={cfg.channels?.[key] || ''}
                onChange={(e) => handleChannelChange(key, e.target.value)}
                placeholder="Channel ID"
              />
            </div>
          ))}
        </div>

        <div className="inline-form-grid" style={{ paddingTop: '6px' }}>
          <div className="field-stack">
            <label className="field-label" htmlFor="bs-ann-mention">Default Tag / Mention Annocement</label>
            <CustomSelect
              id="bs-ann-mention"
              value={cfg.announcementMentionTarget || 'everyone'}
              onChange={(val) => setCfg({ ...cfg, announcementMentionTarget: val })}
              options={buildAnnouncementMentionOptions(availableRoles)}
            />
          </div>
          {['Primodial', 'Titan', 'Olimpus', 'Demigod'].map((tier) => (
            <div key={tier} className="field-stack">
              <label className="field-label" htmlFor={`bs-role-${tier}`}>{tier} Role ID</label>
              <input
                id={`bs-role-${tier}`}
                list={availableRoles.length > 0 ? 'discord-role-list' : undefined}
                className="field-line mono"
                value={cfg.roles?.[tier] || ''}
                onChange={(e) => handleRoleChange(tier, e.target.value)}
                placeholder={`Cocokkan nama "${tier}"`}
              />
            </div>
          ))}
        </div>

        <div className="inline-form-grid" style={{ paddingTop: '6px' }}>
          <div className="field-stack">
            <label className="field-label" htmlFor="bs-mult">XP Multiplier</label>
            <CustomSelect
              id="bs-mult"
              value={cfg.xpMultiplier}
              onChange={(val) => setCfg({ ...cfg, xpMultiplier: Number(val) })}
              options={[
                { value: 1, label: '1x Standard', hint: 'Rate normal' },
                { value: 1.5, label: '1.5x Boost', hint: 'Bonus +50% XP' },
                { value: 2, label: '2x Weekend Event', hint: 'Double XP' },
                { value: 3, label: '3x Realm Festival', hint: 'Triple XP' },
              ]}
            />
          </div>
          <div className="field-stack">
            <label className="field-label" htmlFor="bs-cmin">Chat XP Min</label>
            <input
              id="bs-cmin"
              type="number"
              className="field-line mono"
              value={cfg.chatXpMin}
              onChange={(e) => setCfg({ ...cfg, chatXpMin: e.target.value })}
            />
          </div>
          <div className="field-stack">
            <label className="field-label" htmlFor="bs-cmax">Chat XP Max</label>
            <input
              id="bs-cmax"
              type="number"
              className="field-line mono"
              value={cfg.chatXpMax}
              onChange={(e) => setCfg({ ...cfg, chatXpMax: e.target.value })}
            />
          </div>
          <div className="field-stack">
            <label className="field-label" htmlFor="bs-cd">Chat Cooldown (sec)</label>
            <input
              id="bs-cd"
              type="number"
              className="field-line mono"
              value={cfg.chatCooldownSeconds}
              onChange={(e) => setCfg({ ...cfg, chatCooldownSeconds: e.target.value })}
            />
          </div>
          <div className="field-stack">
            <label className="field-label" htmlFor="bs-vxp">Voice XP / Minute</label>
            <input
              id="bs-vxp"
              type="number"
              className="field-line mono"
              value={cfg.voiceXpPerMinute}
              onChange={(e) => setCfg({ ...cfg, voiceXpPerMinute: e.target.value })}
            />
          </div>
        </div>

        <div style={{ display: 'flex', gap: '14px', flexWrap: 'wrap', paddingTop: '10px' }}>
          <ToggleSwitch
            checked={Boolean(cfg.xpEnabled)}
            onChange={(val) => setCfg({ ...cfg, xpEnabled: val })}
            label="XP Engine Active"
          />
          <ToggleSwitch
            checked={Boolean(cfg.autoSyncAvatars)}
            onChange={(val) => setCfg({ ...cfg, autoSyncAvatars: val })}
            label="Auto-Sync Foto Profil Discord"
          />
          <ToggleSwitch
            checked={Boolean(cfg.autoPostOutbox)}
            onChange={(val) => setCfg({ ...cfg, autoPostOutbox: val })}
            label="Auto-Post Konten Website ke Discord"
          />
        </div>
      </div>

      {/* 8. Auto-Role Adventurer Guild Rank (F -> SSS) */}
      <div style={{ padding: '24px 0', borderTop: '1px solid var(--rule-hairline)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px' }}>
          <div>
            <span className="kicker" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
              <Award size={13} /> Auto-Role Per Rank Adventurer
            </span>
            <h3 style={{ fontSize: '1.85rem', marginTop: '4px' }}>Sinkronisasi Role Discord Rank (F - SSS)</h3>
            <p style={{ color: 'var(--ink-secondary)', fontSize: '0.88rem', marginTop: '4px', maxWidth: '64ch' }}>
              Bot otomatis memberikan Role Discord yang sesuai ketika citizen mendaftar (`Rank F`), naik rank lewat
              verifikasi GOD di website maupun `/guild promote`, atau saat melakukan sinkronisasi massal.
            </p>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
            <ToggleSwitch
              checked={cfg.rankRoleSyncEnabled !== false}
              onChange={(val) => setCfg({ ...cfg, rankRoleSyncEnabled: val })}
              label="Aktifkan Auto-Role Rank"
            />
            <button
              type="button"
              className="action-outline"
              style={{ padding: '7px 14px', fontSize: '0.78rem' }}
              onClick={() => triggerBotAction('SYNC_ALL_RANK_ROLES')}
            >
              <RefreshCw size={13} />
              <span>Sync Semua Role Rank</span>
            </button>
          </div>
        </div>

        <div style={{ marginTop: '12px' }}>
          <ToggleSwitch
            compact
            checked={cfg.rankRoleExclusive !== false}
            onChange={(val) => setCfg({ ...cfg, rankRoleExclusive: val })}
            label="Hapus Role Rank Sebelumnya Saat Naik Rank"
            hint="Jika aktif, role rank lama otomatis dilepas ketika warga dipromosikan ke rank baru"
          />
        </div>

        <div className="rank-role-grid">
          {GUILD_RANK_LADDER.map((rankMeta) => {
            const currentVal = cfg.rankRoles?.[rankMeta.id] || '';
            const matchedRole = availableRoles.find((r) => r.id === currentVal);
            return (
              <div key={rankMeta.id} className="rank-role-card">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginBottom: '8px' }}>
                  <span className="field-label" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                    <span
                      style={{
                        width: '8px',
                        height: '8px',
                        borderRadius: '50%',
                        background: rankMeta.color,
                        display: 'inline-block',
                      }}
                    />
                    {rankMeta.label} ({rankMeta.tierName})
                  </span>
                  {matchedRole && (
                    <span className="mono" style={{ fontSize: '0.68rem', color: 'var(--accent-laurel)', fontWeight: 600 }}>
                      @{stripDiscordEmoji(matchedRole.name) || matchedRole.name}
                    </span>
                  )}
                </div>

                {availableRoles.length > 0 && (
                  <div style={{ marginBottom: '8px' }}>
                    <CustomSelect
                      value={currentVal}
                      onChange={(val) => handleRankRoleChange(rankMeta.id, val)}
                      options={rankRoleSelectOptions}
                      placeholder={`Pilih Role ${rankMeta.label}...`}
                    />
                  </div>
                )}

                <input
                  id={`bs-rank-role-${rankMeta.id}`}
                  list={availableRoles.length > 0 ? 'discord-role-list' : undefined}
                  className="field-line mono"
                  style={{ fontSize: '0.78rem', padding: '7px 4px' }}
                  value={currentVal}
                  onChange={(e) => handleRankRoleChange(rankMeta.id, e.target.value)}
                  placeholder={`Role ID ${rankMeta.label}`}
                />
              </div>
            );
          })}
        </div>
      </div>

      {/* 9. Adventurer Guild Registration via Discord Message Reaction */}
      <div style={{ padding: '24px 0', borderTop: '1px solid var(--rule-hairline)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px' }}>
          <div>
            <span className="kicker" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
              <Sparkles size={13} /> Discord Reaction Onboarding
            </span>
            <h3 style={{ fontSize: '1.85rem', marginTop: '4px' }}>Daftar Adventurer Guild via Reaction Chat</h3>
            <p style={{ color: 'var(--ink-secondary)', fontSize: '0.88rem', marginTop: '4px', maxWidth: '64ch' }}>
              Citizen dapat mendaftar ke Adventurer Guild hanya dengan menekan <strong>Reaction</strong> pada pesan
              tertentu di Discord. Pilih channel lalu klik kirim pesan otomatis atau tempel Message ID yang sudah ada.
            </p>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
            <ToggleSwitch
              checked={Boolean(cfg.reactionRegisterEnabled)}
              onChange={(val) => setCfg({ ...cfg, reactionRegisterEnabled: val })}
              label="Aktifkan Daftar via Reaction"
            />
            <button
              type="button"
              className="action-primary"
              style={{ padding: '8px 14px', fontSize: '0.78rem' }}
              onClick={async () => {
                setDraftPatch((prev) => {
                  const next = { ...prev };
                  delete next.guildRegistrationMessageId;
                  return next;
                });
                await triggerBotAction('DEPLOY_GUILD_REGISTER_MESSAGE', {
                  channelId: cfg.channels?.guildRegistration || '',
                  title: cfg.reactionRegisterTitle || '',
                  description: cfg.reactionRegisterDescription || '',
                  emoji: cfg.guildRegistrationEmoji || 'check',
                });
              }}
            >
              <Send size={13} />
              <span>Kirim Pesan Pendaftaran ke Channel</span>
            </button>
          </div>
        </div>

        <div className="inline-form-grid" style={{ marginTop: '14px' }}>
          <div className="field-stack">
            <label className="field-label" htmlFor="bs-ch-guildreg">Channel Chat Pendaftaran</label>
            {availableChannels.length > 0 && (
              <div style={{ marginBottom: '6px' }}>
                <CustomSelect
                  value={cfg.channels?.guildRegistration || ''}
                  onChange={(val) => handleChannelChange('guildRegistration', val)}
                  options={textChannelSelectOptions}
                  placeholder="Pilih Channel Pendaftaran..."
                />
              </div>
            )}
            <input
              id="bs-ch-guildreg"
              list={availableChannels.length > 0 ? 'discord-channel-list' : undefined}
              className="field-line mono"
              value={cfg.channels?.guildRegistration || ''}
              onChange={(e) => handleChannelChange('guildRegistration', e.target.value)}
              placeholder="Channel ID untuk pesan reaction"
            />
          </div>

          <div className="field-stack">
            <label className="field-label" htmlFor="bs-rx-msgid">Message ID Target Reaction</label>
            <input
              id="bs-rx-msgid"
              className="field-line mono"
              value={cfg.guildRegistrationMessageId || ''}
              onChange={(e) => setCfg({ ...cfg, guildRegistrationMessageId: e.target.value })}
              placeholder="Otomatis terisi saat klik Kirim Pesan, atau tempel ID pesan"
            />
            <span className="mono" style={{ fontSize: '0.7rem', color: 'var(--ink-muted)', marginTop: '4px' }}>
              {cfg.guildRegistrationMessageId
                ? `Memantau Message ID: ${cfg.guildRegistrationMessageId}`
                : 'Belum ada Message ID aktif — klik "Kirim Pesan Pendaftaran ke Channel" setelah memilih channel.'}
            </span>
          </div>
        </div>

        <div className="inline-form-grid" style={{ paddingTop: '8px' }}>
          <div className="field-stack">
            <label className="field-label" htmlFor="bs-rx-emoji-preset">Preset Emoji Pemicu Reaction</label>
            <CustomSelect
              id="bs-rx-emoji-preset"
              value={
                reactionPresetOptions.some((o) => o.value === (cfg.guildRegistrationEmoji || 'check'))
                  ? cfg.guildRegistrationEmoji || 'check'
                  : 'check'
              }
              onChange={(val) => setCfg({ ...cfg, guildRegistrationEmoji: val })}
              options={reactionPresetOptions}
            />
          </div>

          <div className="field-stack">
            <label className="field-label" htmlFor="bs-rx-emoji-custom">Atau Custom Emoji / Emoji ID</label>
            <input
              id="bs-rx-emoji-custom"
              className="field-line mono"
              value={cfg.guildRegistrationEmoji || ''}
              onChange={(e) => setCfg({ ...cfg, guildRegistrationEmoji: e.target.value })}
              placeholder="check, shield, atau <:nama:1234567890>"
            />
          </div>

          <div className="field-stack">
            <label className="field-label" htmlFor="bs-rx-flow">Alur Saat User Klik Reaction</label>
            <CustomSelect
              id="bs-rx-flow"
              value={cfg.reactionRegisterFlow || 'interactive'}
              onChange={(val) => setCfg({ ...cfg, reactionRegisterFlow: val })}
              options={[
                {
                  value: 'interactive',
                  label: 'Pilih Ras & Class Interaktif (Rekomendasi)',
                  hint: 'Kirim menu pilihan Ras & Class (DM atau tombol privat di channel)',
                },
                {
                  value: 'instant',
                  label: 'Daftar Langsung Otomatis (Instant Rank F)',
                  hint: 'Langsung sahkan pakai Ras & Class default di bawah tanpa menu tambahan',
                },
              ]}
            />
          </div>
        </div>

        <div className="inline-form-grid" style={{ paddingTop: '8px' }}>
          <div className="field-stack">
            <label className="field-label" htmlFor="bs-rx-race">Ras Default (Pre-select / Mode Instant)</label>
            <CustomSelect
              id="bs-rx-race"
              value={cfg.reactionDefaultRace || 'Human'}
              onChange={(val) => setCfg({ ...cfg, reactionDefaultRace: val })}
              options={GUILD_RACES.map((r) => ({ value: r.id, label: r.label, hint: r.trait }))}
            />
          </div>

          <div className="field-stack">
            <label className="field-label" htmlFor="bs-rx-class">Class Default (Pre-select / Mode Instant)</label>
            <CustomSelect
              id="bs-rx-class"
              value={cfg.reactionDefaultClass || 'Swordman'}
              onChange={(val) => setCfg({ ...cfg, reactionDefaultClass: val })}
              options={GUILD_CLASSES.map((c) => ({ value: c.id, label: c.label, hint: c.trait }))}
            />
          </div>

          <div className="field-stack" style={{ justifyContent: 'center' }}>
            <ToggleSwitch
              compact
              checked={Boolean(cfg.reactionRegisterAnyEmoji)}
              onChange={(val) => setCfg({ ...cfg, reactionRegisterAnyEmoji: val })}
              label="Izinkan Reaction Emoji Apa Saja"
              hint="Jika aktif, emoji apapun pada Message ID target memicu pendaftaran"
            />
          </div>
        </div>

        <div className="inline-form-grid" style={{ paddingTop: '8px' }}>
          <div className="field-stack">
            <label className="field-label" htmlFor="bs-rx-title">Judul Embed Pesan Pendaftaran</label>
            <input
              id="bs-rx-title"
              className="field-line"
              value={cfg.reactionRegisterTitle || ''}
              onChange={(e) => setCfg({ ...cfg, reactionRegisterTitle: e.target.value })}
              placeholder="Pendaftaran Amphoreus Adventurer Guild"
            />
          </div>

          <div className="field-stack">
            <label className="field-label" htmlFor="bs-rx-desc">Deskripsi Pesan Pendaftaran</label>
            <input
              id="bs-rx-desc"
              className="field-line"
              value={cfg.reactionRegisterDescription || ''}
              onChange={(e) => setCfg({ ...cfg, reactionRegisterDescription: e.target.value })}
              placeholder="Berikan reaction pada pesan ini untuk mendaftar..."
            />
          </div>
        </div>
      </div>

      {/* 8. Filter Channel & Category Deteksi Aktivitas Chat & Voice */}
      <div style={{ padding: '24px 0', borderTop: '1px solid var(--rule-hairline)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
          <div>
            <span className="kicker">Channel & Category Activity Filter</span>
            <h3 style={{ fontSize: '1.85rem', marginTop: '4px' }}>Filter Deteksi Chat &amp; Voice</h3>
            <p style={{ color: 'var(--ink-secondary)', fontSize: '0.88rem', marginTop: '4px', maxWidth: '64ch' }}>
              Batasi penghitungan aktivitas chat, voice, statistik, dan XP hanya pada Channel ID atau Category ID
              tertentu. Jika memakai <strong>Category ID</strong>, seluruh channel (chat, thread, dan voice) di
              dalam kategori tersebut otomatis ikut terdeteksi.
            </p>
          </div>
          <ToggleSwitch
            checked={Boolean(cfg.activityScopeEnabled)}
            onChange={handleToggleActivityScope}
            label="Hanya Deteksi Channel / Category Terdaftar"
          />
        </div>

        <div className="inline-form-grid" style={{ marginTop: '16px' }}>
          {discordTargetOptions.length > 0 && (
            <div className="field-stack">
              <label className="field-label" htmlFor="bs-act-pick">Pilih dari Server Discord</label>
              <CustomSelect
                id="bs-act-pick"
                value=""
                placeholder="Pilih Category / Chat / Voice..."
                onChange={(val) => {
                  const found = discordTargetOptions.find((o) => o.value === val);
                  if (found) {
                    setTargetError('');
                    setNewTarget(found.meta);
                  }
                }}
                options={discordTargetOptions}
              />
            </div>
          )}

          <div className="field-stack">
            <label className="field-label" htmlFor="bs-act-id">Channel ID / Category ID</label>
            <input
              id="bs-act-id"
              className="field-line mono"
              value={newTarget.id}
              onChange={(e) => {
                const val = e.target.value;
                const known = resolveKnownTargetMeta(val);
                setTargetError('');
                setNewTarget((prev) => ({
                  ...prev,
                  id: val,
                  kind: known?.kind || prev.kind,
                  scope: known?.suggestedScope || prev.scope,
                  name: known?.name || prev.name,
                }));
              }}
              placeholder="Tempel Channel ID atau Category ID"
            />
          </div>

          <div className="field-stack">
            <label className="field-label" htmlFor="bs-act-kind">Tipe ID</label>
            <CustomSelect
              id="bs-act-kind"
              value={newTarget.kind}
              onChange={(val) => setNewTarget((prev) => ({ ...prev, kind: val }))}
              options={[
                { value: 'category', label: 'Category ID (Seluruh Isi Kategori)', hint: 'Deteksi semua channel di dalam kategori' },
                { value: 'channel', label: 'Channel ID (Channel Tunggal)', hint: 'Deteksi hanya channel & thread terkait' },
              ]}
            />
          </div>

          <div className="field-stack">
            <label className="field-label" htmlFor="bs-act-scope">Aktivitas yang Dideteksi</label>
            <CustomSelect
              id="bs-act-scope"
              value={newTarget.scope}
              onChange={(val) => setNewTarget((prev) => ({ ...prev, scope: val }))}
              options={[
                { value: 'both', label: 'Chat & Voice', hint: 'Deteksi pesan dan voice room' },
                { value: 'chat', label: 'Hanya Chat', hint: 'Deteksi pesan text saja' },
                { value: 'voice', label: 'Hanya Voice', hint: 'Deteksi voice channel saja' },
              ]}
            />
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginTop: '10px' }}>
          <span className="mono" style={{ fontSize: '0.74rem', color: targetError ? 'var(--accent-terracotta)' : 'var(--ink-muted)' }}>
            {targetError ||
              (cfg.activityScopeEnabled
                ? activeTargets.length > 0
                  ? `AKTIF: Hanya mendeteksi ${activeTargets.length} Channel/Category terdaftar.`
                  : 'PERHATIAN: Filter aktif tetapi belum ada target — semua aktivitas chat & voice tidak dicatat.'
                : 'MODE NON-TERFILTER: Semua channel chat & voice saat ini terdeteksi (tambahkan target untuk membatasi).')}
          </span>
          <button
            type="button"
            className="action-primary"
            style={{ padding: '8px 16px', fontSize: '0.8rem' }}
            onClick={handleAddActivityTarget}
          >
            <Plus size={14} />
            <span>Tambah Target</span>
          </button>
        </div>

        <div className="stream-list" style={{ marginTop: '16px' }}>
          {activeTargets.length === 0 ? (
            <p style={{ color: 'var(--ink-muted)', padding: '14px 0', fontSize: '0.86rem' }}>
              Belum ada Channel ID atau Category ID yang didaftarkan.
            </p>
          ) : (
            activeTargets.map((item) => {
              const Icon = item.kind === 'category' ? Folder : item.scope === 'voice' ? Volume2 : Hash;
              const scopeLabel =
                item.scope === 'chat' ? 'HANYA CHAT' : item.scope === 'voice' ? 'HANYA VOICE' : 'CHAT & VOICE';
              return (
                <div
                  key={item.id}
                  className="stream-row"
                  style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', padding: '12px 0' }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
                    <Icon size={16} color={item.kind === 'category' ? 'var(--accent-bronze)' : 'var(--accent-cobalt)'} />
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <strong>{stripDiscordEmoji(item.name || '') || item.name || item.id}</strong>
                        <span
                          className="mono"
                          style={{
                            fontSize: '0.68rem',
                            fontWeight: 600,
                            border: '1px solid var(--rule-hairline)',
                            borderRadius: '999px',
                            padding: '2px 8px',
                            color: item.kind === 'category' ? 'var(--accent-bronze)' : 'var(--ink-secondary)',
                          }}
                        >
                          {item.kind === 'category' ? 'CATEGORY' : 'CHANNEL'}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCycleTargetScope(item.id)}
                          title="Klik untuk ganti cakupan (Chat & Voice / Hanya Chat / Hanya Voice)"
                          className="mono"
                          style={{
                            fontSize: '0.68rem',
                            fontWeight: 600,
                            border: '1px solid var(--accent-laurel)',
                            borderRadius: '999px',
                            padding: '2px 8px',
                            color: 'var(--accent-laurel)',
                          }}
                        >
                          {scopeLabel}
                        </button>
                      </div>
                      <div className="mono" style={{ fontSize: '0.72rem', color: 'var(--ink-muted)', marginTop: '2px' }}>
                        ID: {item.id}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    className="action-subtle"
                    onClick={() => handleRemoveActivityTarget(item.id)}
                    style={{ color: 'var(--accent-terracotta)', fontSize: '0.78rem' }}
                  >
                    <Trash2 size={14} />
                    <span>Hapus</span>
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '16px', paddingTop: '18px', borderTop: '1px solid var(--rule-strong)' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
          <span className="mono" style={{ fontSize: '0.74rem', color: 'var(--ink-muted)' }}>
            Updated by {botConfig.updatedBy || 'System'} | {botConfig.updatedAt ? new Date(botConfig.updatedAt).toLocaleTimeString() : 'Ready'}
          </span>
          {hasUnsavedChanges && (
            <span className="mono" style={{ fontSize: '0.72rem', fontWeight: 600, color: 'var(--accent-bronze)' }}>
              Ada perubahan belum disimpan ke MongoDB — klik Save Setting Bot
            </span>
          )}
        </div>
        <button type="submit" className="action-primary" disabled={saving}>
          <Save size={15} />
          <span>{saving ? 'Menyimpan...' : 'Save Setting Bot'}</span>
        </button>
      </div>
    </form>
  );
}

export default function AdminDashboardPage() {
  const {
    currentUser,
    canAccessAdmin,
    setAuthModalOpen,
    openProfilePage,
    setTelemetryOpen,
    botStatus,
    pingHistory,
    botConfig,
    activityStats,
    adminTab,
    setAdminTab,
    liveSyncSource,
    databaseError,
    clearDatabaseError,
    networkTelemetry,
    replayNetworkScene,
    dbMetrics,
    clientDbStats,
    staff,
    leaderboard,
    adventurers,
    events,
    agenda,
    announcements,
    gallery,
    titles,
    quests,
    createAnnouncement,
    updateAnnouncement,
    togglePinAnnouncement,
    deleteAnnouncement,
    createEvent,
    updateEvent,
    deleteEvent,
    createAgenda,
    updateAgenda,
    deleteAgenda,
    createGalleryItem,
    updateGalleryItem,
    deleteGalleryItem,
    upsertStaffMember,
    deleteStaffMember,
    grantLeaderboardXp,
    updateBotConfig,
    triggerBotAction,
  } = useAmphoreus();

  const tab = adminTab || 'overview';
  const setTab = setAdminTab;
  const [dispatchToBot, setDispatchToBot] = useState(true);
  const [syncingGuild, setSyncingGuild] = useState(false);
  const [submittingForm, setSubmittingForm] = useState('');
  const [botDraftPatch, setBotDraftPatch] = useState({});
  const [lbPage, setLbPage] = useState(1);

  const [annForm, setAnnForm] = useState({
    title: '',
    category: 'Decree',
    priority: 'normal',
    mentionTarget: '',
    tags: '',
    imageUrl: '',
    body: '',
  });
  const [editingRecord, setEditingRecord] = useState(null);
  const [saveMentionAsDefault, setSaveMentionAsDefault] = useState(false);
  const [evtForm, setEvtForm] = useState({
    title: '',
    game: 'Honkai: Star Rail',
    category: 'Tournament',
    startsAt: '2026-12-22T20:00',
    channelName: '#colosseum-stage',
    maxParticipants: 48,
    reward: '',
    imageUrl: '',
    description: '',
  });
  const [agdForm, setAgdForm] = useState({
    title: '',
    dayLabel: 'Saturday',
    dateISO: '2026-12-19',
    timeRange: '20:00 to 22:00 WIB',
    channelName: '#agora-voice',
    category: 'Games Co-op',
    imageUrl: '',
    status: 'upcoming',
    description: '',
  });
  const [galForm, setGalForm] = useState({ title: '', category: 'Fanart', imageUrl: '', artistName: '', caption: '' });
  const [godForm, setGodForm] = useState({
    discordId: '',
    name: '',
    handle: '',
    tier: 'Demigod',
    title: '',
    domain: '',
    loreQuote: '',
    responsibilities: '',
  });

  if (!canAccessAdmin) {
    return (
      <div className="page-transition">
        <section className="band-base">
          <div className="wrap" style={{ maxWidth: '640px', padding: '48px 0' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', color: 'var(--accent-terracotta)' }}>
              <ShieldAlert size={20} />
              <span className="kicker">Restricted to GOD Orders</span>
            </div>
            <h1 className="page-title" style={{ marginTop: '14px' }}>Council Sanctum Locked</h1>
            <p style={{ color: 'var(--ink-secondary)', marginTop: '16px', lineHeight: 1.7 }}>
              {currentUser
                ? `Signed in as ${currentUser.displayName} (${currentUser.tier}). Only Primodial, Titan, Olimpus, or Demigod accounts may enter the Admin Dashboard.`
                : 'Authenticate via Discord with a GOD role (Primodial, Titan, Olimpus, or Demigod) to manage community chronicles, events, and MongoDB sync.'}
            </p>
            <button type="button" className="action-primary" style={{ marginTop: '24px' }} onClick={() => setAuthModalOpen(true)}>
              Switch or Login Discord Account
            </button>
          </div>
        </section>
      </div>
    );
  }

  const activeTabIdx = Math.max(0, TABS.findIndex((t) => t.id === tab));
  const activeTabMeta = TABS[activeTabIdx] || TABS[0];
  const todayStatsSnap = activityStats?.daily?.[getDayKey()] || {};
  const todayChat = todayStatsSnap.chatMessages || 0;
  const todayVoice = todayStatsSnap.voiceMinutes || 0;
  const pendingRankCount = adventurers.filter((a) => a.rankRequest?.status === 'pending').length;
  const botConnectedAndOnline = Boolean(botStatus.online && botConfig.connected);
  const operatorInitial = String(currentUser?.displayName || currentUser?.username || 'G').trim().charAt(0).toUpperCase();

  const handleHeaderSync = async () => {
    if (syncingGuild) return;
    setSyncingGuild(true);
    try {
      await triggerBotAction('SYNC_GUILD');
    } finally {
      window.setTimeout(() => setSyncingGuild(false), 850);
    }
  };

  return (
    <div className="page-transition">
      <section className="admin-masthead">
        <div className="wrap">
          <div className="admin-masthead-bar">
            <div className="admin-status-cluster">
              <button
                type="button"
                className={`admin-status-pill ${botConnectedAndOnline ? 'is-online' : 'is-offline'}`}
                onClick={() => setTelemetryOpen(true)}
                title="Buka panel telemetri live"
              >
                <span className={`pulse-beacon ${botConnectedAndOnline ? '' : 'offline'}`} aria-hidden="true" />
                <span className="mono">
                  {botConnectedAndOnline ? 'BOT ONLINE' : botConfig.connected ? 'BOT OFFLINE' : 'DISCONNECTED'}
                </span>
                <span className="admin-status-sep" aria-hidden="true" />
                <span className="mono">{botStatus.pingMs ?? 0} ms</span>
                <span className="admin-status-sep" aria-hidden="true" />
                <span>{botStatus.guildName || botConfig.activeGuildName || 'Unbound Guild'}</span>
              </button>

              <button
                type="button"
                className="admin-status-pill"
                onClick={() => setTab('overview')}
                title="Buka ringkasan MongoDB Bridge"
              >
                <Radio
                  size={12}
                  color={liveSyncSource === 'mongodb' ? 'var(--accent-laurel)' : 'var(--accent-bronze)'}
                  aria-hidden="true"
                />
                <span className="mono">
                  {liveSyncSource === 'mongodb' ? 'MONGODB LIVE' : 'LOCAL PREVIEW'}
                </span>
              </button>

              <span className="admin-module-crumb mono">
                {String(activeTabIdx + 1).padStart(2, '0')} / {activeTabMeta.label}
              </span>
            </div>

            <button
              type="button"
              className="admin-operator-plate"
              onClick={() => openProfilePage(currentUser.discordId)}
              title="Buka halaman profil operator"
            >
              <span className="admin-operator-avatar-wrap">
                {currentUser.avatar ? (
                  <img
                    src={currentUser.avatar}
                    alt={currentUser.displayName}
                    className="admin-operator-avatar"
                  />
                ) : (
                  <span className="admin-operator-fallback">{operatorInitial}</span>
                )}
              </span>
              <span className="admin-operator-meta">
                <span className="admin-operator-name-row">
                  <span className="admin-operator-name">{currentUser.displayName}</span>
                  <GodBadge compact hasGodRole={Boolean(currentUser.hasGodRole)} tier={currentUser.tier} />
                  <TierBadge tier={currentUser.tier} showRank />
                </span>
                <span className="admin-operator-handle mono">
                  SOVEREIGN OPERATOR · @{currentUser.username || 'admin'}
                </span>
              </span>
              <ArrowUpRight size={14} className="admin-operator-arrow" aria-hidden="true" />
            </button>
          </div>

          <div className="admin-masthead-main">
            <div className="admin-masthead-heading">
              <div className="admin-kicker-row">
                <div className="admin-crest-orbit" aria-hidden="true">
                  <svg className="admin-crest-ring" viewBox="0 0 48 48">
                    <circle
                      cx="24"
                      cy="24"
                      r="22"
                      fill="none"
                      stroke="var(--rule-strong)"
                      strokeWidth="1"
                    />
                    <circle
                      cx="24"
                      cy="2"
                      r="1.8"
                      fill="var(--accent-bronze)"
                    />
                    <circle
                      cx="24"
                      cy="24"
                      r="17"
                      fill="none"
                      stroke="var(--rule-hairline)"
                      strokeWidth="1"
                    />
                  </svg>
                  <AmphoreusLogo size={26} showText={false} />
                </div>
                <span className="kicker">GOD Control Console · Sovereign Command</span>
              </div>

              <h1 className="page-title">Admin Dashboard</h1>
              <p className="admin-masthead-sub">{activeTabMeta.subtitle}</p>
            </div>

            <div className="admin-command-dock">
              <div className="admin-dock-actions">
                <button
                  type="button"
                  className="admin-dock-btn"
                  disabled={syncingGuild}
                  onClick={handleHeaderSync}
                  title="Sinkronkan ulang profil member, avatar, dan Dewan GOD dari Discord"
                >
                  <RefreshCw size={14} className={syncingGuild ? 'admin-spin' : ''} aria-hidden="true" />
                  <span>{syncingGuild ? 'Menyinkronkan...' : 'Sync Server'}</span>
                </button>

                <button
                  type="button"
                  className={`admin-dock-btn ${tab === 'bot-settings' ? 'is-active' : ''}`}
                  onClick={() => setTab('bot-settings')}
                >
                  <SlidersHorizontal size={14} aria-hidden="true" />
                  <span>Setting Bot</span>
                </button>

                <button
                  type="button"
                  className="admin-dock-btn is-primary"
                  onClick={() => setTelemetryOpen(true)}
                >
                  <Activity size={14} aria-hidden="true" />
                  <span>Live Telemetry</span>
                </button>
              </div>
            </div>
          </div>

          <div className="admin-telemetry-rail" role="navigation" aria-label="Ringkasan kendali realtime">
            <button
              type="button"
              className="admin-rail-cell"
              onClick={() => setTab('bot-settings')}
            >
              <span className="admin-rail-head">
                <span className="admin-rail-label">Server &amp; Citizens</span>
                <ArrowUpRight size={13} className="admin-rail-arrow" aria-hidden="true" />
              </span>
              <span className="admin-rail-value">
                <AnimatedNumber value={botStatus.onlineCount || 0} />
                <span className="mono" style={{ fontSize: '0.78rem', color: 'var(--accent-laurel)', fontWeight: 600 }}>
                  ONLINE
                </span>
              </span>
              <span className="admin-rail-sub mono">
                {botStatus.humanCount || 0} Humans · {botStatus.botCount || 0} Bots · {botStatus.voiceActiveCount || 0} Voice
              </span>
            </button>

            <button
              type="button"
              className="admin-rail-cell"
              onClick={() => setTab('analytics')}
            >
              <span className="admin-rail-head">
                <span className="admin-rail-label">Aktivitas Hari Ini</span>
                <ArrowUpRight size={13} className="admin-rail-arrow" aria-hidden="true" />
              </span>
              <span className="admin-rail-value">
                <span style={{ color: 'var(--accent-cobalt)' }}>
                  <AnimatedNumber value={todayChat} />
                </span>
                <span className="mono" style={{ fontSize: '0.76rem', color: 'var(--ink-muted)' }}>CHAT</span>
                <span style={{ color: 'var(--accent-laurel)' }}>
                  <AnimatedNumber value={todayVoice} suffix="m" />
                </span>
                <span className="mono" style={{ fontSize: '0.76rem', color: 'var(--ink-muted)' }}>VOICE</span>
              </span>
              <span className="admin-rail-sub mono">
                {formatVoiceDuration(todayVoice)} voice · Grafik 24H / 7D
              </span>
            </button>

            <button
              type="button"
              className="admin-rail-cell"
              onClick={() => setTab(pendingRankCount > 0 ? 'reputation' : 'god')}
            >
              <span className="admin-rail-head">
                <span className="admin-rail-label">Antrean Rank &amp; GOD</span>
                <ArrowUpRight size={13} className="admin-rail-arrow" aria-hidden="true" />
              </span>
              <span className="admin-rail-value">
                <AnimatedNumber value={pendingRankCount > 0 ? pendingRankCount : staff.length} />
                <span
                  className="mono"
                  style={{
                    fontSize: '0.76rem',
                    fontWeight: 600,
                    color: pendingRankCount > 0 ? 'var(--accent-terracotta)' : 'var(--accent-bronze)',
                  }}
                >
                  {pendingRankCount > 0 ? 'PENDING RANK' : 'DEWAN GOD'}
                </span>
              </span>
              <span className="admin-rail-sub mono">
                {pendingRankCount > 0
                  ? `${pendingRankCount} pengajuan promosi · ${staff.length} Dewan GOD`
                  : `${adventurers.length} Adventurer terdaftar · ${titles.length} Title`}
              </span>
            </button>

            <button
              type="button"
              className="admin-rail-cell"
              onClick={() => setTab('annocement')}
            >
              <span className="admin-rail-head">
                <span className="admin-rail-label">Arsip Komunitas</span>
                <ArrowUpRight size={13} className="admin-rail-arrow" aria-hidden="true" />
              </span>
              <span className="admin-rail-value">
                <AnimatedNumber value={announcements.length + events.length + gallery.length} />
                <span className="mono" style={{ fontSize: '0.76rem', color: 'var(--ink-muted)' }}>PUBLIKASI</span>
              </span>
              <span className="admin-rail-sub mono">
                {announcements.length} Decree · {events.length} Event · {gallery.length} Karya
              </span>
            </button>
          </div>
        </div>
      </section>

      <section className="band-base" style={{ paddingTop: 0 }}>
        <div className="wrap">
          <div className="admin-layout">
            <aside className="admin-nav" aria-label="Admin sections">
              <div className="admin-nav-head">
                <span className="kicker">Command Modules</span>
                <span className="admin-nav-count mono">{TABS.length} MODULES</span>
              </div>

              <div className="admin-nav-list">
                {(() => {
                  const navChipMap = {
                    overview: { label: 'LIVE', tone: 'is-live' },
                    analytics: { label: '24H/7D', tone: '' },
                    database: { label: 'R/W', tone: '' },
                    'bot-settings': {
                      label: botConfig.connected ? 'ON' : 'OFF',
                      tone: botConfig.connected ? 'is-on' : 'is-off',
                    },
                    titles: { label: titles.length, tone: '' },
                    reputation: {
                      label: pendingRankCount > 0 ? `${pendingRankCount} REQ` : quests.length,
                      tone: pendingRankCount > 0 ? 'is-alert' : '',
                    },
                    annocement: { label: announcements.length, tone: '' },
                    event: { label: events.length, tone: '' },
                    agenda: { label: agenda.length, tone: '' },
                    galery: { label: gallery.length, tone: '' },
                    god: { label: staff.length, tone: '' },
                    leaderboard: { label: leaderboard.length, tone: '' },
                  };

                  return TABS.map((t) => {
                    const TabIcon = t.icon;
                    const isActive = tab === t.id;
                    const chip = navChipMap[t.id] || { label: 'LIVE', tone: '' };

                    return (
                      <button
                        key={t.id}
                        type="button"
                        aria-current={isActive ? 'page' : undefined}
                        className={`admin-nav-btn${isActive ? ' active' : ''}${t.id === 'overview' ? ' is-lead' : ''}`}
                        onClick={() => setTab(t.id)}
                      >
                        <span className="admin-nav-main">
                          <span className="admin-nav-icon" aria-hidden="true">
                            <TabIcon size={14} strokeWidth={1.9} />
                          </span>
                          <span className="admin-nav-label">{t.label}</span>
                        </span>
                        <span className={`admin-nav-chip mono${chip.tone ? ` ${chip.tone}` : ''}`}>
                          {chip.label}
                        </span>
                      </button>
                    );
                  });
                })()}
              </div>

              <div className="admin-nav-dispatch">
                <span className="kicker" style={{ marginBottom: '10px' }}>Discord Dispatch</span>
                <ToggleSwitch
                  checked={dispatchToBot}
                  onChange={setDispatchToBot}
                  label="Auto-post ke Discord Bot"
                  hint={dispatchToBot ? 'Publikasi ke botOutbox aktif' : 'Simpan website saja'}
                />
              </div>
            </aside>

            <div key={tab} className="page-transition">
              {databaseError && (
                <div
                  role="alert"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '12px',
                    flexWrap: 'wrap',
                    padding: '12px 16px',
                    marginBottom: '20px',
                    borderRadius: '12px',
                    background: 'color-mix(in srgb, var(--accent-terracotta) 12%, var(--surface-nav-capsule))',
                    border: '1px solid color-mix(in srgb, var(--accent-terracotta) 42%, transparent)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                    <ShieldAlert size={16} color="var(--accent-terracotta)" style={{ flexShrink: 0 }} />
                    <span className="mono" style={{ fontSize: '0.78rem', color: 'var(--accent-terracotta)', fontWeight: 600 }}>
                      MongoDB Sync Notice: {databaseError}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="action-subtle"
                    onClick={clearDatabaseError}
                    style={{ fontSize: '0.74rem' }}
                  >
                    Tutup
                  </button>
                </div>
              )}

              {tab === 'overview' && (
                <div>
                  <h2 style={{ fontSize: '2.2rem', marginBottom: '12px' }}>MongoDB & Discord Bot Bridge</h2>
                  <p style={{ color: 'var(--ink-secondary)', maxWidth: '62ch', lineHeight: 1.65 }}>
                    Website collections mirror the exact MongoDB schema written by the Discord bot in{' '}
                    <code>bot/src/</code>. When <code>MONGODB_URI</code> is configured in <code>.env</code> /{' '}
                    Vercel Environment Variables, every action here persists directly to MongoDB Atlas and queues{' '}
                    <code>botOutbox</code> dispatches.
                  </p>

                  {(() => {
                    const todaySnap = activityStats?.daily?.[getDayKey()] || {};
                    const weekSnap = activityStats?.weekly?.[getIsoWeekKey()] || {};
                    return (
                      <div className="stats-kpi-grid" style={{ marginTop: '24px' }}>
                        <div className="stats-kpi-cell">
                          <span className="field-label">Chat Hari Ini</span>
                          <div className="stats-kpi-value" style={{ fontSize: '1.85rem', color: 'var(--accent-cobalt)' }}>
                            <AnimatedNumber value={todaySnap.chatMessages || 0} />
                          </div>
                        </div>
                        <div className="stats-kpi-cell">
                          <span className="field-label">Voice Hari Ini</span>
                          <div className="stats-kpi-value" style={{ fontSize: '1.85rem', color: 'var(--accent-laurel)' }}>
                            <AnimatedNumber value={todaySnap.voiceMinutes || 0} suffix=" mnt" />
                          </div>
                          <div className="mono" style={{ fontSize: '0.7rem', color: 'var(--ink-muted)', marginTop: '4px' }}>
                            {formatVoiceDuration(todaySnap.voiceMinutes || 0)}
                          </div>
                        </div>
                        <div className="stats-kpi-cell">
                          <span className="field-label">Chat Minggu Ini</span>
                          <div className="stats-kpi-value" style={{ fontSize: '1.85rem', color: 'var(--accent-cobalt)' }}>
                            <AnimatedNumber value={weekSnap.chatMessages || 0} />
                          </div>
                        </div>
                        <div className="stats-kpi-cell">
                          <span className="field-label">Voice Minggu Ini</span>
                          <div className="stats-kpi-value" style={{ fontSize: '1.85rem', color: 'var(--accent-laurel)' }}>
                            <AnimatedNumber value={weekSnap.voiceMinutes || 0} suffix=" mnt" />
                          </div>
                          <div className="mono" style={{ fontSize: '0.7rem', color: 'var(--ink-muted)', marginTop: '4px' }}>
                            {formatVoiceDuration(weekSnap.voiceMinutes || 0)}
                          </div>
                        </div>
                      </div>
                    );
                  })()}

                  <div className="stream-list" style={{ marginTop: '24px' }}>
                    {[
                      ['Sync Mode', liveSyncSource === 'mongodb' ? 'MongoDB Atlas Live' : 'Local Realtime Preview'],
                      ['Bot Identity', `${botStatus.botTag} (${botStatus.online ? 'ONLINE' : 'OFFLINE'})`],
                      ['Guild', `${botStatus.guildName} (${botStatus.humanCount} humans · ${botStatus.botCount} bots)`],
                      ['Latency', `${botStatus.pingMs} ms`],
                      [
                        'MongoDB Read / Write',
                        `${(((dbMetrics?.web?.readsTotal || 0) + (dbMetrics?.bot?.readsTotal || 0))).toLocaleString('id-ID')} Read · ${(((dbMetrics?.web?.writesTotal || 0) + (dbMetrics?.bot?.writesTotal || 0))).toLocaleString('id-ID')} Write (Tab: ${clientDbStats?.sessionReads || 0}R / ${clientDbStats?.sessionWrites || 0}W)`,
                      ],
                      [
                        'Client Network',
                        networkTelemetry
                          ? `${networkTelemetry.effectiveLabel} · ${networkTelemetry.downlinkLabel} (${networkTelemetry.rttMs} ms)`
                          : 'Calibrating...',
                      ],
                      ['Last Heartbeat', botStatus.lastHeartbeat ? new Date(botStatus.lastHeartbeat).toLocaleString() : 'Menunggu bot...'],
                    ].map(([k, v]) => (
                      <div key={k} className="stream-row" style={{ display: 'flex', justifyContent: 'space-between', padding: '14px 0' }}>
                        <span className="field-label">{k}</span>
                        <span className="mono" style={{ fontSize: '0.88rem', fontWeight: 600 }}>{v}</span>
                      </div>
                    ))}
                  </div>

                  {databaseError && (
                    <p className="mono" style={{ color: 'var(--accent-terracotta)', fontSize: '0.82rem', marginTop: '14px' }}>
                      MongoDB Notice: {databaseError}
                    </p>
                  )}

                  <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap', marginTop: '28px' }}>
                    <button
                      type="button"
                      className="action-primary"
                      onClick={() => setTab('analytics')}
                    >
                      <BarChart3 size={15} />
                      <span>Lihat Statistik Chat &amp; Voice</span>
                    </button>
                    <button
                      type="button"
                      className="action-outline"
                      onClick={() => setTab('database')}
                    >
                      <Database size={15} />
                      <span>Monitor Database (R/W)</span>
                    </button>
                    <button
                      type="button"
                      className="action-outline"
                      onClick={() => setTab('bot-settings')}
                    >
                      <Activity size={15} />
                      <span>Buka Setting Bot</span>
                    </button>
                    <button
                      type="button"
                      className="action-outline"
                      onClick={replayNetworkScene}
                    >
                      <Radio size={15} />
                      <span>Uji Kecepatan &amp; Loading Scene</span>
                    </button>
                  </div>
                </div>
              )}

              {tab === 'analytics' && <RealtimeStatsPanel />}

              {tab === 'database' && <MongoMonitorPanel />}

              {tab === 'titles' && <TitleAtelierPanel />}

              {tab === 'shop-discounts' && <ShopDiscountAdminPanel />}

              {tab === 'reputation' && <GuildReputationAdminPanel />}

              {tab === 'bot-settings' && (
                <BotSettingsPanel
                  botConfig={botConfig}
                  botStatus={botStatus}
                  pingHistory={pingHistory}
                  updateBotConfig={updateBotConfig}
                  triggerBotAction={triggerBotAction}
                  draftPatch={botDraftPatch}
                  setDraftPatch={setBotDraftPatch}
                />
              )}

              {tab === 'annocement' && (() => {
                const defaultAnnMention = botConfig?.announcementMentionTarget || 'everyone';
                const effectiveAnnMention = annForm.mentionTarget || defaultAnnMention;
                const mentionOptions = buildAnnouncementMentionOptions(botConfig?.availableRoles || []);
                return (
                <div>
                  <h2 style={{ fontSize: '2.2rem', marginBottom: '12px' }}>Publish Annocement</h2>
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (submittingForm) return;
                      setSubmittingForm('annocement');
                      try {
                        if (saveMentionAsDefault && effectiveAnnMention !== defaultAnnMention) {
                          await updateBotConfig({ announcementMentionTarget: effectiveAnnMention });
                        }
                        const ok = await createAnnouncement(
                          { ...annForm, mentionTarget: effectiveAnnMention },
                          dispatchToBot
                        );
                        if (ok !== false) {
                          setAnnForm({
                            title: '',
                            category: 'Decree',
                            priority: 'normal',
                            mentionTarget: '',
                            tags: '',
                            imageUrl: '',
                            body: '',
                          });
                          setSaveMentionAsDefault(false);
                        }
                      } finally {
                        setSubmittingForm('');
                      }
                    }}
                  >
                    <AnnouncementFormFields
                      idPrefix="adm-ann"
                      form={annForm}
                      setForm={setAnnForm}
                      effectiveMention={effectiveAnnMention}
                      mentionOptions={mentionOptions}
                      mentionExtra={(
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px', marginBottom: '14px' }}>
                          <ToggleSwitch
                            checked={saveMentionAsDefault}
                            onChange={setSaveMentionAsDefault}
                            label={`Jadikan ${formatAnnouncementMentionLabel(effectiveAnnMention, botConfig?.availableRoles)} sebagai Tag Default`}
                          />
                          {effectiveAnnMention !== defaultAnnMention && (
                            <button
                              type="button"
                              className="media-inline-btn mono"
                              onClick={() => updateBotConfig({ announcementMentionTarget: effectiveAnnMention })}
                            >
                              Simpan Default Sekarang
                            </button>
                          )}
                        </div>
                      )}
                    />
                    <div className="adm-submit-row">
                      <button type="submit" className="action-primary" disabled={submittingForm === 'annocement'}>
                        <Plus size={15} />
                        <span>{submittingForm === 'annocement' ? 'Menyimpan...' : 'Publish Dispatch'}</span>
                      </button>
                      <span className="adm-retention-note mono">
                        Semua unggahan &amp; gambar akan terhapus otomatis dalam 30 hari.
                      </span>
                    </div>
                  </form>

                  <div className="stream-list" style={{ marginTop: '32px' }}>
                    {announcements.length === 0 ? (
                      <p style={{ color: 'var(--ink-muted)', padding: '14px 0' }}>
                        Belum ada announcement. Terbitkan announcement melalui form di atas atau command Discord /announce.
                      </p>
                    ) : (
                      announcements.map((item) => (
                        <div key={item.id} className="stream-row" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flex: '1 1 200px', minWidth: 0 }}>
                            {item.imageUrl && (
                              <img
                                src={item.imageUrl}
                                alt={item.title}
                                referrerPolicy="no-referrer"
                                style={{ width: '64px', height: '48px', objectFit: 'cover', borderRadius: '8px', flexShrink: 0 }}
                              />
                            )}
                            <div style={{ minWidth: 0 }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                                <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--accent-terracotta)' }}>
                                  {item.priority === 'pinned' ? 'PINNED ' : ''}
                                  {item.category} by {item.authorName}
                                </span>
                                <span className="mono" style={{ fontSize: '0.68rem', color: 'var(--accent-cobalt)' }}>
                                  {formatAnnouncementMentionLabel(item.mentionTarget || defaultAnnMention, botConfig?.availableRoles)}
                                </span>
                                {item.updatedAt && (
                                  <span className="mono" style={{ fontSize: '0.68rem', color: 'var(--accent-laurel)' }}>
                                    Diedit
                                  </span>
                                )}
                                <RetentionCountdown item={item} compact />
                              </div>
                              <h3 style={{ fontSize: '1.45rem', marginTop: '4px' }}>{item.title}</h3>
                            </div>
                          </div>
                          <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                            <button
                              type="button"
                              className="action-outline"
                              onClick={() =>
                                setEditingRecord({
                                  kind: 'annocement',
                                  data: {
                                    id: item.id,
                                    title: item.title || '',
                                    category: item.category || 'Decree',
                                    priority: item.priority || 'normal',
                                    mentionTarget: item.mentionTarget || defaultAnnMention,
                                    tags: Array.isArray(item.tags) ? item.tags.join(', ') : String(item.tags || ''),
                                    imageUrl: item.imageUrl || '',
                                    body: item.body || '',
                                  },
                                })
                              }
                            >
                              <Edit3 size={13} />
                              <span>Edit</span>
                            </button>
                            <button type="button" className="action-outline" onClick={() => togglePinAnnouncement(item.id, dispatchToBot)}>
                              <Pin size={13} />
                              <span>{item.priority === 'pinned' ? 'Unpin' : 'Pin'}</span>
                            </button>
                            <button
                              type="button"
                              className="icon-action"
                              style={{ color: 'var(--accent-terracotta)' }}
                              onClick={() => deleteAnnouncement(item.id)}
                              aria-label={`Hapus announcement ${item.title}`}
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
                );
              })()}

              {tab === 'event' && (
                <div>
                  <h2 style={{ fontSize: '2.2rem', marginBottom: '12px' }}>Create Community Event</h2>
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (submittingForm) return;
                      setSubmittingForm('event');
                      try {
                        const ok = await createEvent(evtForm, dispatchToBot);
                        if (ok !== false) {
                          setEvtForm({
                            title: '',
                            game: 'Honkai: Star Rail',
                            category: 'Tournament',
                            startsAt: '2026-12-22T20:00',
                            channelName: '#colosseum-stage',
                            maxParticipants: 48,
                            reward: '',
                            imageUrl: '',
                            description: '',
                          });
                        }
                      } finally {
                        setSubmittingForm('');
                      }
                    }}
                  >
                    <EventFormFields idPrefix="adm-evt" form={evtForm} setForm={setEvtForm} />
                    <div className="adm-submit-row">
                      <button type="submit" className="action-primary" disabled={submittingForm === 'event'}>
                        <Plus size={15} />
                        <span>{submittingForm === 'event' ? 'Menyimpan...' : 'Create Event'}</span>
                      </button>
                      <span className="adm-retention-note mono">
                        Semua unggahan &amp; gambar akan terhapus otomatis dalam 30 hari.
                      </span>
                    </div>
                  </form>

                  <div className="stream-list" style={{ marginTop: '32px' }}>
                    {events.length === 0 ? (
                      <p style={{ color: 'var(--ink-muted)', padding: '14px 0' }}>
                        Belum ada event. Buat event melalui form di atas atau command Discord /event.
                      </p>
                    ) : (
                      events.map((evt) => (
                        <div key={evt.id} className="stream-row" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flex: '1 1 200px', minWidth: 0 }}>
                            {evt.imageUrl && (
                              <img
                                src={evt.imageUrl}
                                alt={evt.title}
                                referrerPolicy="no-referrer"
                                style={{ width: '64px', height: '48px', objectFit: 'cover', borderRadius: '8px', flexShrink: 0 }}
                              />
                            )}
                            <div style={{ minWidth: 0 }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                                <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--accent-bronze)' }}>
                                  {evt.category} | {evt.game} | {(evt.attendees || []).length}/{evt.maxParticipants} RSVPs
                                </span>
                                {evt.updatedAt && (
                                  <span className="mono" style={{ fontSize: '0.68rem', color: 'var(--accent-laurel)' }}>
                                    Diedit
                                  </span>
                                )}
                                <RetentionCountdown item={evt} compact />
                              </div>
                              <h3 style={{ fontSize: '1.45rem', marginTop: '4px' }}>{evt.title}</h3>
                            </div>
                          </div>
                          <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                            <button
                              type="button"
                              className="action-outline"
                              onClick={() =>
                                setEditingRecord({
                                  kind: 'event',
                                  data: {
                                    id: evt.id,
                                    title: evt.title || '',
                                    game: evt.game || 'Community Event',
                                    category: evt.category || 'Tournament',
                                    startsAt: toDateTimeLocalValue(evt.startsAt),
                                    channelName: evt.channelName || '#events',
                                    maxParticipants: evt.maxParticipants || 50,
                                    reward: evt.reward || '',
                                    status: evt.status || 'upcoming',
                                    imageUrl: evt.hasCustomImage === false ? '' : evt.imageUrl || '',
                                    description: evt.description || '',
                                  },
                                })
                              }
                            >
                              <Edit3 size={13} />
                              <span>Edit</span>
                            </button>
                            <button
                              type="button"
                              className="icon-action"
                              style={{ color: 'var(--accent-terracotta)' }}
                              onClick={() => deleteEvent(evt.id)}
                              aria-label={`Hapus event ${evt.title}`}
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {tab === 'agenda' && (
                <div>
                  <h2 style={{ fontSize: '2.2rem', marginBottom: '12px' }}>Schedule Agenda Slot</h2>
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (submittingForm) return;
                      setSubmittingForm('agenda');
                      try {
                        const ok = await createAgenda(agdForm, dispatchToBot);
                        if (ok !== false) {
                          setAgdForm({
                            title: '',
                            dayLabel: 'Saturday',
                            dateISO: '2026-12-19',
                            timeRange: '20:00 to 22:00 WIB',
                            channelName: '#agora-voice',
                            category: 'Games Co-op',
                            imageUrl: '',
                            status: 'upcoming',
                            description: '',
                          });
                        }
                      } finally {
                        setSubmittingForm('');
                      }
                    }}
                  >
                    <AgendaFormFields idPrefix="adm-agd" form={agdForm} setForm={setAgdForm} />
                    <div className="adm-submit-row">
                      <button type="submit" className="action-primary" disabled={submittingForm === 'agenda'}>
                        <Plus size={15} />
                        <span>{submittingForm === 'agenda' ? 'Menyimpan...' : 'Add Agenda Slot'}</span>
                      </button>
                      <span className="adm-retention-note mono">
                        Semua unggahan &amp; gambar akan terhapus otomatis dalam 30 hari.
                      </span>
                    </div>
                  </form>

                  <div className="stream-list" style={{ marginTop: '32px' }}>
                    {agenda.length === 0 ? (
                      <p style={{ color: 'var(--ink-muted)', padding: '14px 0' }}>
                        Belum ada agenda mingguan. Tambahkan jadwal melalui form di atas atau command Discord /agenda.
                      </p>
                    ) : (
                      agenda.map((slot) => (
                        <div key={slot.id} className="stream-row" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flex: '1 1 200px', minWidth: 0 }}>
                            {slot.imageUrl && (
                              <img
                                src={slot.imageUrl}
                                alt={slot.title}
                                referrerPolicy="no-referrer"
                                style={{ width: '64px', height: '48px', objectFit: 'cover', borderRadius: '8px', flexShrink: 0 }}
                              />
                            )}
                            <div style={{ minWidth: 0 }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                                <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--accent-bronze)' }}>
                                  {slot.dateISO} | {slot.timeRange} | {slot.channelName}
                                </span>
                                {slot.updatedAt && (
                                  <span className="mono" style={{ fontSize: '0.68rem', color: 'var(--accent-laurel)' }}>
                                    Diedit
                                  </span>
                                )}
                                <RetentionCountdown item={slot} compact />
                              </div>
                              <h3 style={{ fontSize: '1.35rem', marginTop: '4px' }}>{slot.title}</h3>
                            </div>
                          </div>
                          <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                            <button
                              type="button"
                              className="action-outline"
                              onClick={() =>
                                setEditingRecord({
                                  kind: 'agenda',
                                  data: {
                                    id: slot.id,
                                    title: slot.title || '',
                                    dayLabel: slot.dayLabel || 'Upcoming',
                                    dateISO: slot.dateISO || new Date().toISOString().slice(0, 10),
                                    timeRange: slot.timeRange || '20:00 WIB',
                                    channelName: slot.channelName || '#agora-voice',
                                    category: slot.category || 'Community',
                                    status: slot.status || 'upcoming',
                                    description: slot.description || '',
                                    imageUrl: slot.imageUrl || '',
                                  },
                                })
                              }
                            >
                              <Edit3 size={13} />
                              <span>Edit</span>
                            </button>
                            <button
                              type="button"
                              className="icon-action"
                              style={{ color: 'var(--accent-terracotta)' }}
                              onClick={() => deleteAgenda(slot.id)}
                              aria-label={`Hapus agenda ${slot.title}`}
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {tab === 'galery' && (
                <div>
                  <h2 style={{ fontSize: '2.2rem', marginBottom: '12px' }}>Curate Galery</h2>
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (submittingForm) return;
                      setSubmittingForm('galery');
                      try {
                        const ok = await createGalleryItem(galForm, dispatchToBot);
                        if (ok !== false) {
                          setGalForm({ title: '', category: 'Fanart', imageUrl: '', artistName: '', caption: '' });
                        }
                      } finally {
                        setSubmittingForm('');
                      }
                    }}
                  >
                    <GalleryFormFields idPrefix="adm-gal" form={galForm} setForm={setGalForm} />
                    <div className="adm-submit-row">
                      <button type="submit" className="action-primary" disabled={submittingForm === 'galery'}>
                        <Plus size={15} />
                        <span>{submittingForm === 'galery' ? 'Menyimpan...' : 'Add Plate'}</span>
                      </button>
                      <span className="adm-retention-note mono">
                        Semua unggahan &amp; gambar akan terhapus otomatis dalam 30 hari.
                      </span>
                    </div>
                  </form>

                  <div className="stream-list" style={{ marginTop: '32px' }}>
                    {gallery.length === 0 ? (
                      <p style={{ color: 'var(--ink-muted)', padding: '14px 0' }}>
                        Belum ada karya galeri. Tambahkan karya melalui form di atas atau command Discord /gallery.
                      </p>
                    ) : (
                      gallery.map((g) => (
                        <div key={g.id} className="stream-row" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flex: '1 1 200px', minWidth: 0 }}>
                            <img
                              src={g.imageUrl}
                              alt={g.title}
                              referrerPolicy="no-referrer"
                              style={{ width: '64px', height: '48px', objectFit: 'cover', borderRadius: '8px', flexShrink: 0 }}
                            />
                            <div style={{ minWidth: 0 }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                                <span className="mono" style={{ fontSize: '0.7rem', color: 'var(--ink-muted)' }}>
                                  {g.category} | {g.artistName} | {g.likes} likes
                                </span>
                                {g.updatedAt && (
                                  <span className="mono" style={{ fontSize: '0.68rem', color: 'var(--accent-laurel)' }}>
                                    Diedit
                                  </span>
                                )}
                                <RetentionCountdown item={g} compact />
                              </div>
                              <h3 style={{ fontSize: '1.35rem', marginTop: '2px' }}>{g.title}</h3>
                            </div>
                          </div>
                          <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                            <button
                              type="button"
                              className="action-outline"
                              onClick={() =>
                                setEditingRecord({
                                  kind: 'galery',
                                  data: {
                                    id: g.id,
                                    title: g.title || '',
                                    category: g.category || 'Fanart',
                                    artistName: g.artistName || '',
                                    caption: g.caption || '',
                                    imageUrl: g.imageUrl || '',
                                  },
                                })
                              }
                            >
                              <Edit3 size={13} />
                              <span>Edit</span>
                            </button>
                            <button
                              type="button"
                              className="icon-action"
                              style={{ color: 'var(--accent-terracotta)' }}
                              onClick={() => deleteGalleryItem(g.id)}
                              aria-label={`Hapus karya galery ${g.title}`}
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {tab === 'god' && (() => {
                const citizenChoices = leaderboard.map((m) => ({
                  value: m.discordId || m.id,
                  label: `${m.displayName} (@${m.username}) — ${m.tier || 'Mortal'}`,
                  hint: `ID ${m.discordId || m.id}`,
                }));
                return (
                <div>
                  <h2 style={{ fontSize: '2.2rem', marginBottom: '12px' }}>Manage GOD Pantheon</h2>
                  <p style={{ color: 'var(--ink-secondary)', marginBottom: '18px', maxWidth: '62ch' }}>
                    Pilih member Discord atau masukkan Discord User ID valid (17-22 digit) agar gelar, domain, dan
                    jabatan GOD tersinkronisasi realtime ke halaman GOD dan Profil.
                  </p>
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (submittingForm) return;
                      setSubmittingForm('god');
                      try {
                        const ok = await upsertStaffMember(godForm);
                        if (ok !== false) {
                          setGodForm({
                            discordId: '',
                            name: '',
                            handle: '',
                            tier: 'Demigod',
                            title: '',
                            domain: '',
                            loreQuote: '',
                            responsibilities: '',
                          });
                        }
                      } finally {
                        setSubmittingForm('');
                      }
                    }}
                  >
                    <div className="inline-form-grid">
                      {citizenChoices.length > 0 && (
                        <div className="field-stack">
                          <label className="field-label" htmlFor="adm-god-pick">Pilih Citizen Server</label>
                          <CustomSelect
                            id="adm-god-pick"
                            value={godForm.discordId}
                            placeholder="Pilih akun Discord..."
                            onChange={(val) => {
                              const lbRec = leaderboard.find((m) => (m.discordId || m.id) === val);
                              const stRec = staff.find((s) => (s.discordId || s.id) === val);
                              setGodForm((prev) => ({
                                ...prev,
                                discordId: val,
                                name: stRec?.name || lbRec?.displayName || prev.name,
                                handle: stRec?.handle || (lbRec?.username ? `@${lbRec.username}` : prev.handle),
                                tier: stRec?.tier || (lbRec?.hasGodRole ? lbRec.tier : prev.tier),
                                title: stRec?.title || prev.title,
                                domain: stRec?.domain || prev.domain,
                                loreQuote: stRec?.loreQuote || prev.loreQuote,
                                responsibilities: Array.isArray(stRec?.responsibilities)
                                  ? stRec.responsibilities.join(', ')
                                  : prev.responsibilities,
                              }));
                            }}
                            options={citizenChoices}
                          />
                        </div>
                      )}
                      <div className="field-stack">
                        <label className="field-label" htmlFor="adm-god-did">Discord User ID</label>
                        <input
                          id="adm-god-did"
                          required
                          className="field-line mono"
                          placeholder="17-22 digit Discord ID"
                          value={godForm.discordId}
                          onChange={(e) => setGodForm({ ...godForm, discordId: e.target.value.trim() })}
                        />
                      </div>
                      <div className="field-stack">
                        <label className="field-label" htmlFor="adm-god-name">GOD Name</label>
                        <input
                          id="adm-god-name"
                          required
                          className="field-line"
                          value={godForm.name}
                          onChange={(e) => setGodForm({ ...godForm, name: e.target.value })}
                        />
                      </div>
                      <div className="field-stack">
                        <label className="field-label" htmlFor="adm-god-handle">Discord Handle</label>
                        <input
                          id="adm-god-handle"
                          required
                          className="field-line"
                          value={godForm.handle}
                          onChange={(e) => setGodForm({ ...godForm, handle: e.target.value })}
                        />
                      </div>
                      <div className="field-stack">
                        <label className="field-label" htmlFor="adm-god-tier">Hierarchy Tier</label>
                        <CustomSelect
                          id="adm-god-tier"
                          value={godForm.tier}
                          onChange={(val) => setGodForm({ ...godForm, tier: val })}
                          options={GOD_HIERARCHY.map((t) => ({
                            value: t.name,
                            label: `${t.numeral}. ${t.name}`,
                            hint: t.designation,
                          }))}
                        />
                      </div>
                      <div className="field-stack">
                        <label className="field-label" htmlFor="adm-god-title">Epithet / Title</label>
                        <input
                          id="adm-god-title"
                          className="field-line"
                          value={godForm.title}
                          onChange={(e) => setGodForm({ ...godForm, title: e.target.value })}
                        />
                      </div>
                      <div className="field-stack">
                        <label className="field-label" htmlFor="adm-god-domain">Domain</label>
                        <input
                          id="adm-god-domain"
                          className="field-line"
                          value={godForm.domain}
                          onChange={(e) => setGodForm({ ...godForm, domain: e.target.value })}
                        />
                      </div>
                      <div className="field-stack">
                        <label className="field-label" htmlFor="adm-god-resp">Responsibilities</label>
                        <input
                          id="adm-god-resp"
                          className="field-line"
                          value={godForm.responsibilities}
                          onChange={(e) => setGodForm({ ...godForm, responsibilities: e.target.value })}
                        />
                      </div>
                    </div>
                    <div className="field-stack">
                      <label className="field-label" htmlFor="adm-god-quote">Lore Quote</label>
                      <input
                        id="adm-god-quote"
                        className="field-line"
                        value={godForm.loreQuote}
                        onChange={(e) => setGodForm({ ...godForm, loreQuote: e.target.value })}
                      />
                    </div>
                    <button type="submit" className="action-primary" style={{ marginTop: '20px' }} disabled={submittingForm === 'god'}>
                      <Plus size={15} />
                      <span>{submittingForm === 'god' ? 'Menyimpan...' : 'Appoint / Update GOD'}</span>
                    </button>
                  </form>

                  <div className="stream-list" style={{ marginTop: '32px' }}>
                    {staff.map((s) => (
                      <div key={s.id} className="stream-row" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                          <img src={s.avatar} alt={s.name} className="avatar-circle" />
                          <div>
                            <div style={{ fontWeight: 600 }}>{s.name}</div>
                            <div className="mono" style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>
                              {s.handle} | {s.title}
                            </div>
                          </div>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                          <TierBadge tier={s.tier} showRank />
                          <button
                            type="button"
                            className="action-outline"
                            style={{ padding: '4px 10px', fontSize: '0.74rem' }}
                            onClick={() =>
                              setGodForm({
                                discordId: s.discordId || s.id,
                                name: s.name || '',
                                handle: s.handle || '',
                                tier: s.tier || 'Demigod',
                                title: s.title || '',
                                domain: s.domain || '',
                                loreQuote: s.loreQuote || '',
                                responsibilities: Array.isArray(s.responsibilities)
                                  ? s.responsibilities.join(', ')
                                  : String(s.responsibilities || ''),
                              })
                            }
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="icon-action"
                            style={{ color: 'var(--accent-terracotta)' }}
                            onClick={() => deleteStaffMember(s.id)}
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
                );
              })()}

              {tab === 'leaderboard' && (() => {
                const lbPageSize = 10;
                const lbTotalPages = Math.max(1, Math.ceil(leaderboard.length / lbPageSize));
                const safeLbPage = Math.min(lbPage, lbTotalPages);
                const lbStart = (safeLbPage - 1) * lbPageSize;
                const pagedLeaderboard = leaderboard.slice(lbStart, lbStart + lbPageSize);
                return (
                <div>
                  <h2 style={{ fontSize: '2.2rem', marginBottom: '12px' }}>Leaderboard XP Adjustments</h2>
                  <p style={{ color: 'var(--ink-secondary)', marginBottom: '20px' }}>
                    Grant bonus event XP or apply adjustments directly to MongoDB <code>leaderboard</code> records.
                  </p>

                  <div className="ledger-table-wrap desktop-ledger-only">
                    <table className="ledger-table">
                      <thead>
                        <tr>
                          <th>Rank</th>
                          <th>Citizen</th>
                          <th>Level</th>
                          <th>Current XP</th>
                          <th>Adjustments</th>
                        </tr>
                      </thead>
                      <tbody>
                        {pagedLeaderboard.length === 0 ? (
                          <tr>
                            <td colSpan={5} style={{ textAlign: 'center', padding: '24px 12px', color: 'var(--ink-muted)' }}>
                              Belum ada user tersinkron di leaderboard.
                            </td>
                          </tr>
                        ) : (
                          pagedLeaderboard.map((m, idx) => (
                            <tr key={m.id}>
                              <td className="mono">{String(lbStart + idx + 1).padStart(2, '0')}</td>
                              <td>
                                <div style={{ fontWeight: 600 }}>{m.displayName}</div>
                                <TierBadge tier={m.tier} />
                              </td>
                              <td className="mono">LV {m.level}</td>
                              <td className="mono" style={{ fontWeight: 600 }}>
                                {m.xp.toLocaleString()} XP
                              </td>
                              <td>
                                <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
                                  <button
                                    type="button"
                                    className="action-outline"
                                    style={{ padding: '4px 8px', fontSize: '0.76rem' }}
                                    onClick={() => grantLeaderboardXp(m.discordId, 100)}
                                  >
                                    +100 XP
                                  </button>
                                  <button
                                    type="button"
                                    className="action-outline"
                                    style={{ padding: '4px 8px', fontSize: '0.76rem' }}
                                    onClick={() => grantLeaderboardXp(m.discordId, 500)}
                                  >
                                    +500 XP
                                  </button>
                                  <button
                                    type="button"
                                    className="action-subtle"
                                    style={{ padding: '4px 8px', fontSize: '0.76rem', color: 'var(--accent-terracotta)' }}
                                    onClick={() => grantLeaderboardXp(m.discordId, -100)}
                                  >
                                    -100
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>

                  <div className="mobile-ledger-list">
                    {pagedLeaderboard.length === 0 ? (
                      <p style={{ color: 'var(--ink-muted)', padding: '20px 0' }}>
                        Belum ada user tersinkron di leaderboard.
                      </p>
                    ) : (
                      pagedLeaderboard.map((m, idx) => (
                        <div key={m.id} className="mobile-ledger-row" style={{ cursor: 'default' }}>
                          <div className="mobile-ledger-head" style={{ justifyContent: 'space-between' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0, flex: 1 }}>
                              <span className="mobile-ledger-rank mono">
                                {String(lbStart + idx + 1).padStart(2, '0')}
                              </span>
                              <div style={{ minWidth: 0, flex: 1 }}>
                                <div style={{ fontWeight: 600, wordBreak: 'break-word' }}>{m.displayName}</div>
                                <div style={{ marginTop: '3px' }}>
                                  <TierBadge tier={m.tier} />
                                </div>
                              </div>
                            </div>
                            <div className="mobile-ledger-xp-col">
                              <span className="mono" style={{ fontWeight: 700, fontSize: '0.84rem' }}>
                                {m.xp.toLocaleString()} XP
                              </span>
                              <span className="mono" style={{ fontSize: '0.7rem', color: 'var(--ink-muted)' }}>
                                LV {m.level}
                              </span>
                            </div>
                          </div>
                          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              className="action-outline"
                              style={{ padding: '5px 10px', fontSize: '0.76rem' }}
                              onClick={() => grantLeaderboardXp(m.discordId, 100)}
                            >
                              +100 XP
                            </button>
                            <button
                              type="button"
                              className="action-outline"
                              style={{ padding: '5px 10px', fontSize: '0.76rem' }}
                              onClick={() => grantLeaderboardXp(m.discordId, 500)}
                            >
                              +500 XP
                            </button>
                            <button
                              type="button"
                              className="action-subtle"
                              style={{ padding: '5px 10px', fontSize: '0.76rem', color: 'var(--accent-terracotta)' }}
                              onClick={() => grantLeaderboardXp(m.discordId, -100)}
                            >
                              -100
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  <PaginationBar
                    page={safeLbPage}
                    totalItems={leaderboard.length}
                    pageSize={lbPageSize}
                    itemLabel="user"
                    onPageChange={setLbPage}
                  />
                </div>
                );
              })()}
            </div>
          </div>
        </div>
      </section>

      {editingRecord && (
        <ModalPortal>
          <div
            className="scrim-center"
            role="dialog"
            aria-modal="true"
            aria-label={`Edit ${editingRecord.kind}`}
            onClick={() => {
              if (!submittingForm) setEditingRecord(null);
            }}
          >
            <div
              className="center-sheet"
              style={{ width: 'min(760px, 100%)' }}
              onClick={(e) => e.stopPropagation()}
            >
              {(() => {
                const kindMeta = {
                  annocement: { kicker: 'Edit Council Dispatch', title: 'Edit Annocement' },
                  event: { kicker: 'Edit Sanctuary Event', title: 'Edit Community Event' },
                  agenda: { kicker: 'Edit Sanctuary Schedule', title: 'Edit Agenda Slot' },
                  galery: { kicker: 'Edit Visual Vault', title: 'Edit Karya Galery' },
                }[editingRecord.kind];
                const defaultMention = botConfig?.announcementMentionTarget || 'everyone';
                const mentionOpts = buildAnnouncementMentionOptions(botConfig?.availableRoles || []);
                const setModalForm = (updater) =>
                  setEditingRecord((prev) =>
                    prev
                      ? {
                          ...prev,
                          data: typeof updater === 'function' ? updater(prev.data) : updater,
                        }
                      : null
                  );

                return (
                  <>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '16px', marginBottom: '18px' }}>
                      <div>
                        <span className="kicker">{kindMeta.kicker}</span>
                        <h2 style={{ fontSize: '2rem', lineHeight: 1.06, marginTop: '4px' }}>{kindMeta.title}</h2>
                        <p style={{ fontSize: '0.84rem', color: 'var(--ink-secondary)', marginTop: '6px' }}>
                          {dispatchToBot
                            ? 'Perubahan teks, jadwal, kategori, dan gambar akan diperbarui di website sekaligus mengedit pesan bot di Discord.'
                            : 'Mode saat ini hanya menyimpan ke website (Dispatch to Bot sedang nonaktif).'}
                        </p>
                      </div>
                      <button
                        type="button"
                        className="icon-action"
                        disabled={submittingForm === 'modal-edit'}
                        onClick={() => setEditingRecord(null)}
                        aria-label="Tutup popup edit"
                      >
                        <X size={18} />
                      </button>
                    </div>

                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (submittingForm) return;
                        setSubmittingForm('modal-edit');
                        try {
                          let ok = false;
                          if (editingRecord.kind === 'annocement') {
                            ok = await updateAnnouncement(editingRecord.data.id, editingRecord.data, dispatchToBot);
                          } else if (editingRecord.kind === 'event') {
                            ok = await updateEvent(editingRecord.data.id, editingRecord.data, dispatchToBot);
                          } else if (editingRecord.kind === 'agenda') {
                            ok = await updateAgenda(editingRecord.data.id, editingRecord.data, dispatchToBot);
                          } else if (editingRecord.kind === 'galery') {
                            ok = await updateGalleryItem(editingRecord.data.id, editingRecord.data, dispatchToBot);
                          }
                          if (ok !== false) {
                            setEditingRecord(null);
                          }
                        } finally {
                          setSubmittingForm('');
                        }
                      }}
                    >
                      {editingRecord.kind === 'annocement' && (
                        <AnnouncementFormFields
                          idPrefix="adm-ann-edit"
                          form={editingRecord.data}
                          setForm={setModalForm}
                          effectiveMention={editingRecord.data.mentionTarget || defaultMention}
                          mentionOptions={mentionOpts}
                        />
                      )}
                      {editingRecord.kind === 'event' && (
                        <EventFormFields
                          idPrefix="adm-evt-edit"
                          form={editingRecord.data}
                          setForm={setModalForm}
                          includeStatus
                        />
                      )}
                      {editingRecord.kind === 'agenda' && (
                        <AgendaFormFields
                          idPrefix="adm-agd-edit"
                          form={editingRecord.data}
                          setForm={setModalForm}
                          includeStatus
                        />
                      )}
                      {editingRecord.kind === 'galery' && (
                        <GalleryFormFields
                          idPrefix="adm-gal-edit"
                          form={editingRecord.data}
                          setForm={setModalForm}
                        />
                      )}

                      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '20px', flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="action-outline"
                          disabled={submittingForm === 'modal-edit'}
                          onClick={() => setEditingRecord(null)}
                        >
                          Batal
                        </button>
                        <button
                          type="submit"
                          className="action-primary"
                          disabled={submittingForm === 'modal-edit'}
                        >
                          <Save size={15} />
                          <span>{submittingForm === 'modal-edit' ? 'Menyimpan...' : 'Simpan & Update Discord'}</span>
                        </button>
                      </div>
                    </form>
                  </>
                );
              })()}
            </div>
          </div>
        </ModalPortal>
      )}
    </div>
  );
}
