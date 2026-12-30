import { useEffect, useRef, useState } from 'react';
import { Award, BarChart3, Bug, Calendar, Clock, Crown, Database, Edit3, Folder, Hash, Image, Link2, Megaphone, MessageCircle, Percent, Pin, Plus, Power, Radio, RefreshCw, Save, Scale, Search, Send, ShieldAlert, SlidersHorizontal, Smile, Sparkles, Trash2, Trophy, Upload, Volume2, X } from 'lucide-react';
import { useAmphoreus } from '../context/AmphoreusContext';
import { setFastBotConfigPolling } from '../services/mongoClient';
import { GOD_HIERARCHY } from '../data/seedData';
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
import SystemErrorPanel from '../components/SystemErrorPanel';
import TemplateEditorField, { QuickEmojiInsertBar } from '../components/TemplateEditorField';
import TierBadge from '../components/TierBadge';
import ToggleSwitch from '../components/ToggleSwitch';
import { formatVoiceDuration, getDayKey, getIsoWeekKey } from '../utils/activityStatsHelpers';
import { stripDiscordEmoji } from '../utils/discordAuth';
import { GUILD_CLASSES, GUILD_RACES, GUILD_RANK_LADDER } from '../utils/reputationHelpers';

const TAB_GROUPS = [
  {
    label: 'Sistem & Pantauan',
    items: [
      {
        id: 'overview',
        label: 'Ringkasan & Telemetri',
        icon: Radio,
        subtitle: 'Pantau koneksi database server, status bot Discord, dan ringkasan aktivitas komunitas.',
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
        subtitle: 'Statistik operasi baca dan tulis data antara website dan bot Discord, ruang penyimpanan, serta kategori data.',
      },
      {
        id: 'errors',
        label: 'Error & Bug',
        icon: Bug,
        subtitle: 'Pantau kendala sistem website, kegagalan sinkronisasi server, serta error bot Discord secara langsung.',
      },
      {
        id: 'bot-settings',
        label: 'Setting Bot',
        icon: SlidersHorizontal,
        subtitle: 'Konfigurasi server binding, deteksi welcome/goodbye, boost highlight, dan cakupan XP.',
      },
    ],
  },
  {
    label: 'Guild & Ekonomi',
    items: [
      {
        id: 'reputation',
        label: 'Guild & Reputasi',
        icon: Scale,
        subtitle: 'Verifikasi antrean promosi Rank Adventurer Guild serta atur reputasi jalur Sanctum maupun Obsidian.',
      },
      {
        id: 'titles',
        label: 'Title Atelier',
        icon: Award,
        subtitle: 'Buat, ubah, dan berikan Title spesial langsung ke profil member Amphoreus.',
      },
      {
        id: 'shop-discounts',
        label: 'Shop & Diskon',
        icon: Percent,
        subtitle: 'Atur diskon global, diskon per grup (Item, Kosmetik, Package), atau harga satuan Treasury Shop.',
      },
    ],
  },
  {
    label: 'Konten & Roster',
    items: [
      {
        id: 'annocement',
        label: 'Annocement',
        icon: Megaphone,
        subtitle: 'Terbitkan pengumuman resmi ke website dan kanal pengumuman Discord.',
      },
      {
        id: 'event',
        label: 'Event',
        icon: Calendar,
        subtitle: 'Jadwalkan event komunitas beserta kuota partisipasi dan sinkronisasi RSVP.',
      },
      {
        id: 'agenda',
        label: 'Agenda',
        icon: Clock,
        subtitle: 'Susun jadwal kegiatan mingguan di kanal suara dan diskusi komunitas.',
      },
      {
        id: 'galery',
        label: 'Galery',
        icon: Image,
        subtitle: 'Kurasi dan publikasikan karya visual serta dokumentasi komunitas.',
      },
      {
        id: 'god',
        label: 'GOD Roster',
        icon: Crown,
        subtitle: 'Kelola roster Dewan GOD beserta gelar dan domain masing-masing.',
      },
      {
        id: 'leaderboard',
        label: 'Leaderboard XP',
        icon: Trophy,
        subtitle: 'Tinjau klasemen XP dan sesuaikan poin kontribusi member.',
      },
    ],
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
  availableEmojis = [],
  staffEmojis = [],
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
        <QuickEmojiInsertBar
          availableEmojis={availableEmojis}
          staffEmojis={staffEmojis}
          onSelectEmoji={(em) =>
            setForm((prev) => ({
              ...prev,
              body: `${prev.body || ''}${prev.body && !/\s$/.test(prev.body) ? ' ' : ''}${em}`,
            }))
          }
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

function EventFormFields({
  idPrefix,
  form,
  setForm,
  includeStatus = false,
  availableEmojis = [],
  staffEmojis = [],
}) {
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
        helperText="Link gambar / Upload / Drag & Drop (tersimpan permanen hingga dihapus manual)"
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
        <QuickEmojiInsertBar
          availableEmojis={availableEmojis}
          staffEmojis={staffEmojis}
          onSelectEmoji={(em) =>
            setForm((prev) => ({
              ...prev,
              description: `${prev.description || ''}${prev.description && !/\s$/.test(prev.description) ? ' ' : ''}${em}`,
            }))
          }
        />
      </div>
    </>
  );
}

function AgendaFormFields({
  idPrefix,
  form,
  setForm,
  includeStatus = false,
  availableEmojis = [],
  staffEmojis = [],
}) {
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
        <QuickEmojiInsertBar
          availableEmojis={availableEmojis}
          staffEmojis={staffEmojis}
          onSelectEmoji={(em) =>
            setForm((prev) => ({
              ...prev,
              description: `${prev.description || ''}${prev.description && !/\s$/.test(prev.description) ? ' ' : ''}${em}`,
            }))
          }
        />
      </div>
      <ImageUploadField
        id={`${idPrefix}-img`}
        label="Gambar Agenda (Opsional)"
        helperText="Link gambar / Upload / Drag & Drop (tersimpan permanen hingga dihapus manual)"
        value={form.imageUrl}
        onChange={(val) => setForm((prev) => ({ ...prev, imageUrl: val }))}
      />
    </>
  );
}

function GalleryFormFields({
  idPrefix,
  form,
  setForm,
  availableEmojis = [],
  staffEmojis = [],
}) {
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
        <QuickEmojiInsertBar
          availableEmojis={availableEmojis}
          staffEmojis={staffEmojis}
          onSelectEmoji={(em) =>
            setForm((prev) => ({
              ...prev,
              caption: `${prev.caption || ''}${prev.caption && !/\s$/.test(prev.caption) ? ' ' : ''}${em}`,
            }))
          }
        />
      </div>
      <ImageUploadField
        id={`${idPrefix}-url`}
        required
        label="Gambar Karya Galery"
        helperText="Link gambar / Upload / Drag & Drop (tersimpan permanen hingga dihapus manual)"
        value={form.imageUrl}
        onChange={(val) => setForm((prev) => ({ ...prev, imageUrl: val }))}
      />
    </>
  );
}

function createStaffEmojiId(cleanName) {
  return `stf-${cleanName.toLowerCase()}-${Date.now().toString(36).slice(-4)}`;
}

function toDateTimeLocalValue(raw) {
  const s = String(raw || '').trim();
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(s)) return s.slice(0, 16);
  const dt = new Date(s);
  if (Number.isNaN(dt.getTime())) return '2026-12-22T20:00';
  const pad = (n) => String(n).padStart(2, '0');
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
}

function GodFormFields({ idPrefix, form, setForm, citizenChoices = [], leaderboard = [], staff = [] }) {
  return (
    <>
      <div className="inline-form-grid">
        {citizenChoices.length > 0 && (
          <div className="field-stack">
            <label className="field-label" htmlFor={`${idPrefix}-pick`}>Pilih Member Server</label>
            <CustomSelect
              id={`${idPrefix}-pick`}
              value={form.discordId}
              placeholder="Pilih akun Discord..."
              onChange={(val) => {
                const lbRec = leaderboard.find((m) => (m.discordId || m.id) === val);
                const stRec = staff.find((s) => (s.discordId || s.id) === val);
                setForm((prev) => ({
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
          <label className="field-label" htmlFor={`${idPrefix}-did`}>Discord User ID</label>
          <input
            id={`${idPrefix}-did`}
            required
            className="field-line mono"
            placeholder="17-22 digit Discord ID"
            value={form.discordId}
            onChange={(e) => setForm((prev) => ({ ...prev, discordId: e.target.value.trim() }))}
          />
        </div>
        <div className="field-stack">
          <label className="field-label" htmlFor={`${idPrefix}-name`}>Nama GOD</label>
          <input
            id={`${idPrefix}-name`}
            required
            className="field-line"
            value={form.name}
            onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
          />
        </div>
        <div className="field-stack">
          <label className="field-label" htmlFor={`${idPrefix}-handle`}>Discord Handle</label>
          <input
            id={`${idPrefix}-handle`}
            required
            className="field-line"
            value={form.handle}
            onChange={(e) => setForm((prev) => ({ ...prev, handle: e.target.value }))}
          />
        </div>
        <div className="field-stack">
          <label className="field-label" htmlFor={`${idPrefix}-tier`}>Hierarchy Tier</label>
          <CustomSelect
            id={`${idPrefix}-tier`}
            value={form.tier}
            onChange={(val) => setForm((prev) => ({ ...prev, tier: val }))}
            options={GOD_HIERARCHY.map((t) => ({
              value: t.name,
              label: `${t.numeral}. ${t.name}`,
              hint: t.designation,
            }))}
          />
        </div>
        <div className="field-stack">
          <label className="field-label" htmlFor={`${idPrefix}-title`}>Epithet / Title</label>
          <input
            id={`${idPrefix}-title`}
            className="field-line"
            value={form.title}
            onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value }))}
          />
        </div>
        <div className="field-stack">
          <label className="field-label" htmlFor={`${idPrefix}-domain`}>Domain</label>
          <input
            id={`${idPrefix}-domain`}
            className="field-line"
            value={form.domain}
            onChange={(e) => setForm((prev) => ({ ...prev, domain: e.target.value }))}
          />
        </div>
        <div className="field-stack">
          <label className="field-label" htmlFor={`${idPrefix}-resp`}>Responsibilities</label>
          <input
            id={`${idPrefix}-resp`}
            className="field-line"
            value={form.responsibilities}
            onChange={(e) => setForm((prev) => ({ ...prev, responsibilities: e.target.value }))}
          />
        </div>
      </div>
      <div className="field-stack">
        <label className="field-label" htmlFor={`${idPrefix}-quote`}>Lore Quote</label>
        <input
          id={`${idPrefix}-quote`}
          className="field-line"
          value={form.loreQuote}
          onChange={(e) => setForm((prev) => ({ ...prev, loreQuote: e.target.value }))}
        />
      </div>
    </>
  );
}

function ProgressionNotifyBlock({
  idPrefix,
  contextKey,
  heading,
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
  onSyncEmojis = null,
}) {
  const channelOptions = availableChannels.map((ch) => ({
    value: ch.id,
    label: `#${stripDiscordEmoji(ch.name) || ch.name}`,
    hint: `ID ${ch.id}`,
  }));

  return (
    <div className="adm-section-card">
      <div className="adm-section-head">
        <div>
          <h3>
            <HeaderIcon size={17} color="var(--accent-bronze)" aria-hidden="true" />
            <span>{heading}</span>
          </h3>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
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
        {channelOptions.length > 0 ? (
          <div className="field-stack">
            <label className="field-label" htmlFor={`${idPrefix}-ch-pick`}>{channelLabel}</label>
            <CustomSelect
              id={`${idPrefix}-ch-pick`}
              value={channelId || ''}
              placeholder="Pilih channel tujuan..."
              onChange={onChangeChannel}
              options={channelOptions}
            />
          </div>
        ) : (
          <div className="field-stack">
            <label className="field-label" htmlFor={`${idPrefix}-ch-id`}>{channelLabel}</label>
            <input
              id={`${idPrefix}-ch-id`}
              className="field-line mono"
              value={channelId || ''}
              onChange={(e) => onChangeChannel(e.target.value)}
              placeholder={channelPlaceholder}
            />
          </div>
        )}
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
          onSyncEmojis={onSyncEmojis}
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
        onSyncEmojis={onSyncEmojis}
      />
    </div>
  );
}

function BotSettingsPanel({
  botConfig,
  botStatus,
  updateBotConfig,
  triggerBotAction,
  draftPatch,
  setDraftPatch,
}) {
  const [saving, setSaving] = useState(false);
  const [syncingEmojis, setSyncingEmojis] = useState(false);
  const [emojiListQuery, setEmojiListQuery] = useState('');
  const [copiedEmojiKey, setCopiedEmojiKey] = useState('');
  const [botSubTab, setBotSubTab] = useState('connection');
  const handleSyncServerEmojis = async () => {
    if (syncingEmojis) return;
    setSyncingEmojis(true);
    try {
      await triggerBotAction('SYNC_EMOJIS');
    } finally {
      setSyncingEmojis(false);
    }
  };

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
      const isSameFieldValue = (nextVal, baseVal) => {
        if (nextVal === baseVal) return true;
        if ((nextVal === '' || nextVal === undefined) && (baseVal === '' || baseVal === undefined)) return true;
        if (typeof baseVal === 'number' && typeof nextVal === 'string' && nextVal.trim() !== '' && Number(nextVal) === baseVal) {
          return true;
        }
        if (Array.isArray(nextVal) && Array.isArray(baseVal)) {
          return JSON.stringify(nextVal) === JSON.stringify(baseVal);
        }
        return false;
      };
      for (const [k, v] of Object.entries(nextFull || {})) {
        if (k === 'channels' || k === 'roles' || k === 'rankRoles') {
          const baseNested = botConfig[k] || {};
          const patchNested = { ...(prevDraft[k] || {}) };
          for (const [nk, nv] of Object.entries(v || {})) {
            if (isSameFieldValue(nv, baseNested[nk])) {
              delete patchNested[nk];
            } else {
              patchNested[nk] = nv;
            }
          }
          if (Object.keys(patchNested).length > 0) {
            nextDraft[k] = patchNested;
          } else {
            delete nextDraft[k];
          }
        } else if (isSameFieldValue(v, botConfig[k])) {
          delete nextDraft[k];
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
  const availableEmojis = botConfig.availableEmojis || [];
  const staffEmojis = Array.isArray(cfg.staffEmojis) ? cfg.staffEmojis : [];

  const [staffEmojiDraft, setStaffEmojiDraft] = useState({
    name: '',
    mention: '',
    uploadName: '',
    uploadDataUrl: '',
    error: '',
    uploading: false,
  });

  const handleAddStaffEmoji = async () => {
    const rawVal = String(staffEmojiDraft.mention || '').trim();
    if (!rawVal) {
      setStaffEmojiDraft((p) => ({ ...p, error: 'Masukkan Unicode emoji atau kode <:nama:id>.' }));
      return;
    }
    const customMatch = rawVal.match(/^<(a?):([a-zA-Z0-9_]+):(\d{17,22})>$/);
    const cleanName = String(staffEmojiDraft.name || customMatch?.[2] || '')
      .trim()
      .replace(/^:|:$/g, '')
      .replace(/\s+/g, '_');
    if (!cleanName) {
      setStaffEmojiDraft((p) => ({ ...p, error: 'Masukkan nama panggilan emoji (misal: emblem_god).' }));
      return;
    }

    const animated = customMatch ? customMatch[1] === 'a' : false;
    const id = customMatch ? customMatch[3] : '';
    const url = id
      ? `https://cdn.discordapp.com/emojis/${id}.${animated ? 'gif' : 'png'}?size=128`
      : '';
    const entry = {
      id: id || createStaffEmojiId(cleanName),
      name: cleanName,
      animated,
      mention: rawVal,
      ...(url ? { url } : {}),
      source: 'staff',
    };
    const nextList = [
      entry,
      ...staffEmojis.filter((e) => String(e?.name || '').toLowerCase() !== cleanName.toLowerCase()),
    ].slice(0, 100);
    setCfg((prev) => ({ ...prev, staffEmojis: nextList }));
    await updateBotConfig({ staffEmojis: nextList });
    setStaffEmojiDraft((p) => ({ ...p, name: '', mention: '', error: '' }));
  };

  const handleRemoveStaffEmoji = async (targetKey) => {
    const nextList = staffEmojis.filter((e) => String(e?.id || e?.name || '') !== targetKey);
    setCfg((prev) => ({ ...prev, staffEmojis: nextList }));
    await updateBotConfig({ staffEmojis: nextList });
  };

  const handleStaffEmojiFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 256 * 1024) {
      setStaffEmojiDraft((p) => ({ ...p, error: 'Ukuran file emoji maksimal 256 KB sesuai batas Discord.' }));
      return;
    }
    const baseName = file.name
      .replace(/\.[^.]+$/, '')
      .replace(/[^a-zA-Z0-9_]/g, '_')
      .slice(0, 32);
    const reader = new FileReader();
    reader.onload = () => {
      setStaffEmojiDraft((p) => ({
        ...p,
        uploadName: p.uploadName || baseName || 'staff_emoji',
        uploadDataUrl: String(reader.result || ''),
        error: '',
      }));
    };
    reader.readAsDataURL(file);
  };

  const handleUploadStaffEmojiToDiscord = async () => {
    const cleanName = String(staffEmojiDraft.uploadName || '')
      .trim()
      .replace(/[^a-zA-Z0-9_]/g, '_')
      .slice(0, 32);
    if (cleanName.length < 2) {
      setStaffEmojiDraft((p) => ({ ...p, error: 'Nama emoji upload minimal 2 karakter (huruf, angka, atau garis bawah).' }));
      return;
    }
    if (!staffEmojiDraft.uploadDataUrl) {
      setStaffEmojiDraft((p) => ({ ...p, error: 'Pilih file PNG, JPG, GIF, atau WEBP terlebih dahulu.' }));
      return;
    }
    setStaffEmojiDraft((p) => ({ ...p, uploading: true, error: '' }));
    try {
      await triggerBotAction('REGISTER_STAFF_EMOJI', {
        name: cleanName,
        imageDataUrl: staffEmojiDraft.uploadDataUrl,
      });
      setStaffEmojiDraft((p) => ({ ...p, uploadName: '', uploadDataUrl: '', uploading: false, error: '' }));
    } catch {
      setStaffEmojiDraft((p) => ({ ...p, uploading: false }));
    }
  };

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
        greetingMessageEnabled: cfg.greetingMessageEnabled !== false,
        greetingBotMode: cfg.greetingBotMode || 'ignore_bots',
        greetingAsEmbed: Boolean(cfg.greetingAsEmbed),
        greetingMessageTemplate: cfg.greetingMessageTemplate,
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
        staffEmojis: Array.isArray(cfg.staffEmojis) ? cfg.staffEmojis : [],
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
      {/* Header & Server Connection Action */}
      <div className="adm-panel-head">
        <div className="adm-panel-title-wrap">
          <h2 className="adm-panel-title">Setting Bot</h2>
          <p className="adm-panel-desc">
            Konfigurasi server Discord, notifikasi event &amp; DM, sinkronisasi role rank, serta filter cakupan XP.
          </p>
        </div>

        <div className="adm-panel-actions">
          {botConfig.connected ? (
            <button
              type="button"
              className="action-outline"
              style={{ color: 'var(--accent-terracotta)', borderBottomColor: 'var(--accent-terracotta)' }}
              onClick={() => triggerBotAction('DISCONNECT_GUILD')}
            >
              <Power size={14} aria-hidden="true" />
              <span>Disconnect</span>
            </button>
          ) : (
            <button type="button" className="action-primary" onClick={() => triggerBotAction('CONNECT_GUILD')}>
              <Link2 size={14} aria-hidden="true" />
              <span>Connect Server</span>
            </button>
          )}
        </div>
      </div>

      {/* Sub-navigation for Bot Setting groups */}
      <div className="adm-subtabs" role="tablist" aria-label="Kategori Pengaturan Bot">
        {[
          { id: 'connection', label: 'Koneksi & XP' },
          { id: 'notifications', label: 'Notifikasi & DM' },
          { id: 'rank', label: 'Rank & Registrasi' },
          { id: 'scope', label: 'Filter Aktivitas', count: activeTargets.length },
        ].map((st) => (
          <button
            key={st.id}
            type="button"
            role="tab"
            aria-selected={botSubTab === st.id}
            className={`adm-subtab-btn${botSubTab === st.id ? ' active' : ''}`}
            onClick={() => setBotSubTab(st.id)}
          >
            <span>{st.label}</span>
            {Number(st.count) > 0 && (
              <span className="adm-subtab-count mono">{st.count}</span>
            )}
          </button>
        ))}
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

      {botSubTab === 'notifications' && (
        <>
      {/* 4. Welcome Chat (Member Baru Join + Deteksi Bot) */}
      <div className="adm-section-card">
        <div className="adm-section-head">
          <div>
            <h3>Welcome Chat</h3>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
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
                { value: 'detect_and_tag', label: 'Deteksi & Tandai (Bot vs Manusia)', hint: 'Tandai otomatis [AKUN BOT] vs [MEMBER MANUSIA]' },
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
          onSyncEmojis={handleSyncServerEmojis}
        />
      </div>

      {/* 4B. Bot Sapaan Member Baru (Terpisah dari Welcome Chat) */}
      <div className="adm-section-card">
        <div className="adm-section-head">
          <div>
            <h3>Bot Sapaan (Member Baru Join)</h3>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
            <ToggleSwitch
              checked={cfg.greetingMessageEnabled !== false}
              onChange={(val) => setCfg({ ...cfg, greetingMessageEnabled: val })}
              label="Aktifkan Bot Sapaan"
            />
            <button
              type="button"
              className="action-outline"
              style={{ padding: '6px 12px', fontSize: '0.78rem' }}
              onClick={() =>
                triggerBotAction('TEST_GREETING', {
                  channelId: cfg.channels?.greeting,
                  template: cfg.greetingMessageTemplate,
                  botMode: cfg.greetingBotMode || 'ignore_bots',
                  asEmbed: Boolean(cfg.greetingAsEmbed),
                })
              }
            >
              <Send size={13} />
              <span>Test Bot Sapaan</span>
            </button>
          </div>
        </div>

        <div className="inline-form-grid">
          {availableChannels.length > 0 ? (
            <div className="field-stack">
              <label className="field-label" htmlFor="bs-ch-greeting-pick">Channel Sapaan Member</label>
              <CustomSelect
                id="bs-ch-greeting-pick"
                value={cfg.channels?.greeting || ''}
                placeholder="Pilih channel untuk sapaan member baru..."
                onChange={(val) => handleChannelChange('greeting', val)}
                options={textChannelSelectOptions}
              />
            </div>
          ) : (
            <div className="field-stack">
              <label className="field-label" htmlFor="bs-ch-greeting">Channel Sapaan ID</label>
              <input
                id="bs-ch-greeting"
                className="field-line mono"
                value={cfg.channels?.greeting || ''}
                onChange={(e) => handleChannelChange('greeting', e.target.value)}
                placeholder="Channel ID untuk sapaan (mis. #general)"
              />
            </div>
          )}

          <div className="field-stack">
            <label className="field-label" htmlFor="bs-greet-botmode">Deteksi Bot / Manusia</label>
            <CustomSelect
              id="bs-greet-botmode"
              value={cfg.greetingBotMode || 'ignore_bots'}
              onChange={(val) => setCfg({ ...cfg, greetingBotMode: val })}
              options={[
                { value: 'ignore_bots', label: 'Abaikan Bot (Hanya Member Manusia)', hint: 'Skip akun bot saat sapaan' },
                { value: 'detect_and_tag', label: 'Deteksi & Tandai (Bot vs Manusia)', hint: 'Tandai otomatis [AKUN BOT] vs [MEMBER MANUSIA]' },
                { value: 'allow_all', label: 'Kirim Semua Tanpa Label Deteksi', hint: 'Sama untuk seluruh akun' },
              ]}
            />
          </div>

          <div className="field-stack">
            <label className="field-label" htmlFor="bs-greet-format">Format Tampilan Pesan</label>
            <CustomSelect
              id="bs-greet-format"
              value={cfg.greetingAsEmbed ? 'embed' : 'chat'}
              onChange={(val) => setCfg({ ...cfg, greetingAsEmbed: val === 'embed' })}
              options={[
                { value: 'chat', label: 'Pesan Chat Biasa (Teks Langsung)', hint: 'Sapaan santai menyatu di chat seperti member/bot ngobrol' },
                { value: 'embed', label: 'Kartu Embed Rapi', hint: 'Tampilkan sapaan di dalam kartu embed bergaya Amphoreus' },
              ]}
            />
          </div>
        </div>

        <TemplateEditorField
          id="bs-greet-tpl"
          label="Template Pesan Bot Sapaan"
          rows={2}
          value={cfg.greetingMessageTemplate || ''}
          onChange={(val) => setCfg({ ...cfg, greetingMessageTemplate: val })}
          contextKey="greeting"
          channelId={cfg.channels?.greeting || ''}
          botConfig={cfg}
          botStatus={botStatus}
          availableChannels={availableChannels}
          availableCategories={availableCategories}
          availableRoles={availableRoles}
          onSyncEmojis={handleSyncServerEmojis}
        />
      </div>

      {/* 5. Goodbye Chat (Member Leave + Deteksi Bot) */}
      <div className="adm-section-card">
        <div className="adm-section-head">
          <div>
            <h3>Goodbye Chat</h3>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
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
                { value: 'detect_and_tag', label: 'Deteksi & Tandai (Bot vs Manusia)', hint: 'Tandai otomatis [AKUN BOT] vs [MEMBER MANUSIA]' },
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
          onSyncEmojis={handleSyncServerEmojis}
        />
      </div>

      {/* 6. Highlight Chat (Server Boosting oleh Member / Staff GOD) */}
      <div className="adm-section-card">
        <div className="adm-section-head">
          <div>
            <h3>
              <Sparkles size={17} color="var(--accent-bronze)" aria-hidden="true" />
              <span>Highlight Chat (Server Boost)</span>
            </h3>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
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
          onSyncEmojis={handleSyncServerEmojis}
        />
      </div>

      {/* 6B. Notifikasi Naik Level (Channel & Teks Terpisah) */}
      <ProgressionNotifyBlock
        idPrefix="bs-lvl"
        contextKey="levelUp"
        heading="Notifikasi Naik Level"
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
        onSyncEmojis={handleSyncServerEmojis}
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
        heading="Notifikasi Naik Tier (Rank / GOD / Reputasi)"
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
        onSyncEmojis={handleSyncServerEmojis}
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
      <div className="adm-section-card">
        <div className="adm-section-head">
          <div>
            <h3>
              <Award size={17} color="var(--accent-bronze)" aria-hidden="true" />
              <span>Notifikasi Quest Daily &amp; Weekly Selesai</span>
            </h3>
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

          {availableChannels.length > 0 ? (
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
          ) : (
            <div className="field-stack">
              <label className="field-label" htmlFor="bs-quest-ch-id">Channel Quest Notify ID</label>
              <input
                id="bs-quest-ch-id"
                className="field-line mono"
                value={cfg.channels?.questNotify || ''}
                onChange={(e) => handleChannelChange('questNotify', e.target.value)}
                placeholder="Kosongkan untuk DM / channel asal"
              />
            </div>
          )}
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
      <div className="adm-section-card">
        <div className="adm-section-head">
          <div>
            <h3>
              <MessageCircle size={17} color="var(--accent-cobalt)" aria-hidden="true" />
              <span>Notifikasi DM Live Chat Website</span>
            </h3>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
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
          onSyncEmojis={handleSyncServerEmojis}
        />
      </div>
        </>
      )}

      {botSubTab === 'connection' && (
        <>
      {/* 7. Channel Dispatch, GOD Role Mapping, Presence & XP Engine */}
      <div className="adm-section-card">
        <div className="adm-section-head">
          <div>
            <h3>Server Binding, Channel Dispatch &amp; XP Engine</h3>
          </div>
        </div>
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

      <div className="adm-section-card" style={{ marginTop: '18px' }}>
        <div className="adm-section-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Smile size={18} color="var(--accent-bronze)" aria-hidden="true" />
            <h3>Emoji UI Bot (Discord &amp; Staff)</h3>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>
              {availableEmojis.length} Emoji Discord · {staffEmojis.length} Emoji Staff
            </span>
            <button
              type="button"
              className="action-outline"
              style={{ padding: '6px 12px', fontSize: '0.76rem' }}
              disabled={syncingEmojis}
              onClick={handleSyncServerEmojis}
            >
              <RefreshCw size={13} aria-hidden="true" />
              <span>{syncingEmojis ? 'Menyinkronkan...' : 'Sync Emoji Discord'}</span>
            </button>
          </div>
        </div>

        <p style={{ fontSize: '0.84rem', color: 'var(--ink-secondary)', marginTop: '6px', lineHeight: 1.55 }}>
          Seluruh UI bot (Annocement, Event, Agenda, Galery, Template Notifikasi, Button, dan Reaction) mendukung emoji Unicode, emoji server Discord, serta emoji kustom dari Staff via kode{' '}
          <code className="mono">:nama_emoji:</code> atau <code className="mono">{'<:nama:id>'}</code>.
        </p>

        <div className="inline-form-grid" style={{ paddingTop: '12px' }}>
          <div className="field-stack">
            <label className="field-label" htmlFor="bs-stf-emoji-name">Nama Panggilan Emoji Staff</label>
            <input
              id="bs-stf-emoji-name"
              className="field-line mono"
              placeholder="Contoh: mahkota_god"
              value={staffEmojiDraft.name}
              onChange={(e) => setStaffEmojiDraft((p) => ({ ...p, name: e.target.value, error: '' }))}
            />
          </div>
          <div className="field-stack">
            <label className="field-label" htmlFor="bs-stf-emoji-val">Kode Emoji Discord / Unicode</label>
            <input
              id="bs-stf-emoji-val"
              className="field-line mono"
              placeholder="<:nama:1234567890> atau 🔥"
              value={staffEmojiDraft.mention}
              onChange={(e) => setStaffEmojiDraft((p) => ({ ...p, mention: e.target.value, error: '' }))}
            />
          </div>
          <div className="field-stack" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="action-outline" onClick={handleAddStaffEmoji}>
              <Plus size={14} aria-hidden="true" />
              <span>Simpan Emoji Staff</span>
            </button>
          </div>
        </div>

        <div className="inline-form-grid" style={{ paddingTop: '10px' }}>
          <div className="field-stack">
            <label className="field-label" htmlFor="bs-stf-up-name">Upload Emoji Baru ke Bot Discord</label>
            <input
              id="bs-stf-up-name"
              className="field-line mono"
              placeholder="Nama emoji (2-32 karakter, a-z 0-9 _)"
              value={staffEmojiDraft.uploadName}
              onChange={(e) => setStaffEmojiDraft((p) => ({ ...p, uploadName: e.target.value, error: '' }))}
            />
          </div>
          <div className="field-stack">
            <label className="field-label" htmlFor="bs-stf-up-file">File Gambar (PNG / GIF / WEBP, maks 256 KB)</label>
            <input
              id="bs-stf-up-file"
              type="file"
              accept="image/png,image/jpeg,image/gif,image/webp"
              className="field-line"
              onChange={handleStaffEmojiFileChange}
            />
          </div>
          <div className="field-stack" style={{ justifyContent: 'flex-end' }}>
            <button
              type="button"
              className="action-primary"
              disabled={staffEmojiDraft.uploading || !staffEmojiDraft.uploadDataUrl}
              onClick={handleUploadStaffEmojiToDiscord}
            >
              <Upload size={14} aria-hidden="true" />
              <span>{staffEmojiDraft.uploading ? 'Mengunggah...' : 'Daftarkan ke Bot'}</span>
            </button>
          </div>
        </div>

        {staffEmojiDraft.error && (
          <p className="mono" style={{ fontSize: '0.74rem', color: 'var(--accent-terracotta)', marginTop: '8px' }}>
            {staffEmojiDraft.error}
          </p>
        )}

          <div className="tpl-emoji-panel" style={{ marginTop: '12px' }}>
            {staffEmojis.length > 0 && (
              <div className="tpl-emoji-group">
                <div className="tpl-picker-head mono">Daftar Emoji Kustom Staff ({staffEmojis.length})</div>
                <div className="tpl-emoji-grid">
                  {staffEmojis.map((em) => {
                    const key = String(em.id || em.name || '');
                    return (
                      <div key={`cfg-st-${key}`} className="tpl-emoji-btn" style={{ cursor: 'default' }}>
                        {em.url ? (
                          <img src={em.url} alt={em.name} className="tpl-emoji-chip-img" />
                        ) : (
                          <span>{em.mention || em.emoji}</span>
                        )}
                        <span className="mono tpl-emoji-btn-name">:{em.name}:</span>
                        <button
                          type="button"
                          onClick={() => handleRemoveStaffEmoji(key)}
                          aria-label={`Hapus emoji ${em.name}`}
                          style={{ color: 'var(--accent-terracotta)', display: 'inline-flex', alignItems: 'center' }}
                        >
                          <X size={12} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {availableEmojis.length > 0 ? (
              <div className="tpl-emoji-group">
                <div className="tpl-emoji-toolbar">
                  <div className="tpl-picker-head mono">
                    Tersinkronisasi dari Discord ({availableEmojis.length}) · Klik emoji untuk salin kode
                  </div>
                  <div className="tpl-emoji-search" style={{ maxWidth: '260px' }}>
                    <Search size={12} color="var(--ink-muted)" aria-hidden="true" />
                    <input
                      type="text"
                      value={emojiListQuery}
                      onChange={(e) => setEmojiListQuery(e.target.value)}
                      placeholder="Filter custom emoji server..."
                      aria-label="Filter custom emoji server"
                    />
                  </div>
                </div>
                <div className="tpl-emoji-grid">
                  {availableEmojis
                    .filter((em) => {
                      const q = emojiListQuery.trim().toLowerCase().replace(/^:|:$/g, '');
                      return !q || String(em.name || '').toLowerCase().includes(q);
                    })
                    .map((em) => {
                      const isCopied = copiedEmojiKey === em.id;
                      return (
                        <button
                          key={`cfg-dc-${em.id}`}
                          type="button"
                          className="tpl-emoji-btn"
                          title={`Klik untuk salin ${em.mention}`}
                          onClick={() => {
                            if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
                              navigator.clipboard.writeText(em.mention).catch(() => {});
                            }
                            setCopiedEmojiKey(em.id);
                            setTimeout(() => setCopiedEmojiKey((cur) => (cur === em.id ? '' : cur)), 1800);
                          }}
                        >
                          <img src={em.url} alt={em.name} className="tpl-emoji-chip-img" />
                          <span className="mono tpl-emoji-btn-name">
                            {isCopied ? 'Tersalin!' : `:${em.name}:`}
                          </span>
                        </button>
                      );
                    })}
                </div>
              </div>
            ) : (
              <p className="tpl-emoji-empty">
                Belum ada custom emoji server Discord yang tersinkron. Klik{' '}
                <strong>Sync Emoji Discord</strong> di atas (pastikan proses bot terbaru aktif) untuk menarik seluruh custom emoji server.
              </p>
            )}
          </div>
      </div>
      </>
      )}

      {botSubTab === 'rank' && (
        <>
      {/* 8. Auto-Role Adventurer Guild Rank (F -> SSS) */}
      <div className="adm-section-card">
        <div className="adm-section-head">
          <div>
            <h3>
              <Award size={17} color="var(--accent-bronze)" aria-hidden="true" />
              <span>Sinkronisasi Role Discord Rank (F - SSS)</span>
            </h3>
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
            hint="Jika aktif, role rank lama otomatis dilepas ketika member dipromosikan ke rank baru"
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

                {availableRoles.length > 0 ? (
                  <CustomSelect
                    value={currentVal}
                    onChange={(val) => handleRankRoleChange(rankMeta.id, val)}
                    options={rankRoleSelectOptions}
                    placeholder={`Pilih Role ${rankMeta.label}...`}
                  />
                ) : (
                  <input
                    id={`bs-rank-role-${rankMeta.id}`}
                    className="field-line mono"
                    style={{ fontSize: '0.78rem', padding: '7px 4px' }}
                    value={currentVal}
                    onChange={(e) => handleRankRoleChange(rankMeta.id, e.target.value)}
                    placeholder={`Role ID ${rankMeta.label}`}
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* 9. Adventurer Guild Registration via Discord Message Reaction */}
      <div className="adm-section-card">
        <div className="adm-section-head">
          <div>
            <h3>
              <Sparkles size={17} color="var(--accent-bronze)" aria-hidden="true" />
              <span>Daftar Adventurer Guild via Reaction Chat</span>
            </h3>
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
            {availableChannels.length > 0 ? (
              <CustomSelect
                id="bs-ch-guildreg"
                value={cfg.channels?.guildRegistration || ''}
                onChange={(val) => handleChannelChange('guildRegistration', val)}
                options={textChannelSelectOptions}
                placeholder="Pilih Channel Pendaftaran..."
              />
            ) : (
              <input
                id="bs-ch-guildreg"
                className="field-line mono"
                value={cfg.channels?.guildRegistration || ''}
                onChange={(e) => handleChannelChange('guildRegistration', e.target.value)}
                placeholder="Channel ID untuk pesan reaction"
              />
            )}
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
                : 'Belum ada Message ID aktif. Klik "Kirim Pesan Pendaftaran ke Channel" setelah memilih channel.'}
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
              placeholder="check, shield, :nama:, atau <:nama:1234567890>"
            />
            {(staffEmojis.length > 0 || availableEmojis.length > 0) && (
              <div className="tpl-emoji-grid" style={{ marginTop: '6px' }}>
                {[...staffEmojis, ...availableEmojis].slice(0, 12).map((em, idx) => {
                  const val = em.mention || em.emoji || em.id || '';
                  if (!val) return null;
                  return (
                    <button
                      key={`rx-pick-${em.id || em.name || idx}`}
                      type="button"
                      className="tpl-emoji-btn"
                      title={`Gunakan :${em.name}:`}
                      onClick={() => setCfg({ ...cfg, guildRegistrationEmoji: val })}
                    >
                      {em.url ? (
                        <img src={em.url} alt={em.name} className="tpl-emoji-chip-img" />
                      ) : (
                        <span>{val}</span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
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
        </>
      )}

      {botSubTab === 'scope' && (
      /* 10. Filter Channel & Category Deteksi Aktivitas Chat & Voice */
      <div className="adm-section-card">
        <div className="adm-section-head">
          <div>
            <h3>Filter Deteksi Chat &amp; Voice</h3>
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
                  : 'PERHATIAN: Filter aktif tetapi belum ada target, sehingga semua aktivitas chat & voice tidak dicatat.'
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
      )}

      {(hasUnsavedChanges || saving) && (
        <div className="adm-bot-savebar">
          <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
            <span className="mono" style={{ fontSize: '0.74rem', color: 'var(--accent-bronze)', fontWeight: 600 }}>
              Ada perubahan pengaturan yang belum disimpan
            </span>
            <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>
              Terakhir diperbarui oleh {botConfig.updatedBy || 'System'} ·{' '}
              {botConfig.updatedAt ? new Date(botConfig.updatedAt).toLocaleTimeString() : 'Ready'}
            </span>
          </div>
          <button type="submit" className="action-primary" disabled={saving}>
            <Save size={15} />
            <span>{saving ? 'Menyimpan...' : 'Simpan Pengaturan Bot'}</span>
          </button>
        </div>
      )}
    </form>
  );
}

export default function AdminDashboardPage() {
  const {
    currentUser,
    canAccessAdmin,
    setAuthModalOpen,
    setTelemetryOpen,
    botStatus,
    botConfig,
    activityStats,
    adminTab,
    setAdminTab,
    liveSyncSource,
    networkTelemetry,
    dbMetrics,
    clientDbStats,
    systemErrors,
    staff,
    leaderboard,
    adventurers,
    events,
    agenda,
    announcements,
    gallery,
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
    canEditGalleryItem,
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
  const [lbQuery, setLbQuery] = useState('');
  const [editingRecord, setEditingRecord] = useState(null);
  const [saveMentionAsDefault, setSaveMentionAsDefault] = useState(false);
  const contentPaneRef = useRef(null);

  const handleSelectAdminTab = (nextTabId) => {
    setTab(nextTabId);
    if (contentPaneRef.current) {
      contentPaneRef.current.scrollTop = 0;
    }
  };

  useEffect(() => {
    if (!editingRecord) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !submittingForm) {
        setEditingRecord(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editingRecord, submittingForm]);

  if (!canAccessAdmin) {
    return (
      <div className="page-transition">
        <section className="band-base">
          <div className="wrap" style={{ maxWidth: '640px', padding: '48px 0' }}>
            <h1 className="page-title" style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <ShieldAlert size={26} color="var(--accent-terracotta)" aria-hidden="true" />
              <span>Akses Panel Admin Terbatas</span>
            </h1>
            <p style={{ color: 'var(--ink-secondary)', marginTop: '16px', lineHeight: 1.7 }}>
              {currentUser
                ? `Masuk sebagai ${currentUser.displayName} (${currentUser.tier}). Hanya jajaran Dewan GOD (Primodial, Titan, Olimpus, atau Demigod) yang dapat membuka Admin Dashboard.`
                : 'Masuk dengan akun Discord yang memiliki role Dewan GOD (Primodial, Titan, Olimpus, atau Demigod) untuk mengelola konten komunitas, event, dan pengaturan server.'}
            </p>
            <button type="button" className="action-primary" style={{ marginTop: '24px' }} onClick={() => setAuthModalOpen(true)}>
              Ganti atau Masuk Akun Discord
            </button>
          </div>
        </section>
      </div>
    );
  }

  const pendingRankCount = adventurers.filter((a) => a.rankRequest?.status === 'pending').length;
  const activeErrorCount = systemErrors.filter((e) => e.severity !== 'warn').length;
  const botConnectedAndOnline = Boolean(botStatus.online && botConfig.connected);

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
      <header className="admin-header">
        <div className="wrap">
          <div className="admin-header-row">
            <div className="admin-header-copy">
              <h1 className="admin-header-title">Admin Dashboard</h1>
            </div>

            <div className="admin-header-actions">
              <button
                type="button"
                className={`admin-status-chip ${botConnectedAndOnline ? 'is-online' : 'is-offline'}`}
                onClick={() => setTelemetryOpen(true)}
                title="Lihat detail koneksi bot dan server"
              >
                <span className={`pulse-beacon ${botConnectedAndOnline ? '' : 'offline'}`} aria-hidden="true" />
                <span>
                  {botConnectedAndOnline
                    ? `Bot Online · ${botStatus.pingMs ?? 0} ms`
                    : botConfig.connected
                      ? 'Bot Offline'
                      : 'Bot Terputus'}
                </span>
              </button>

              <button
                type="button"
                className="action-outline admin-sync-btn"
                disabled={syncingGuild}
                onClick={handleHeaderSync}
                title="Sinkronkan ulang profil member dan Dewan GOD dari Discord"
              >
                <RefreshCw size={14} className={syncingGuild ? 'admin-spin' : ''} aria-hidden="true" />
                <span>{syncingGuild ? 'Menyinkronkan...' : 'Sync Server'}</span>
              </button>
            </div>
          </div>
        </div>
      </header>

      <section className="band-base" style={{ paddingTop: 0 }}>
        <div className="wrap">
          <div className="admin-layout">
            <aside className="admin-nav" aria-label="Menu Admin Dashboard">
              <nav className="admin-nav-groups" aria-label="Daftar modul admin">
                {TAB_GROUPS.map((group) => (
                  <div key={group.label} className="admin-nav-group">
                    <div className="admin-nav-group-label">{group.label}</div>
                    <div className="admin-nav-list">
                      {group.items.map((t) => {
                        const TabIcon = t.icon;
                        const isActive = tab === t.id;

                        return (
                          <button
                            key={t.id}
                            type="button"
                            aria-current={isActive ? 'page' : undefined}
                            className={`admin-nav-btn${isActive ? ' active' : ''}`}
                            onClick={() => handleSelectAdminTab(t.id)}
                          >
                            <span className="admin-nav-main">
                              <TabIcon size={15} strokeWidth={1.85} className="admin-nav-icon" aria-hidden="true" />
                              <span className="admin-nav-label">{t.label}</span>
                            </span>

                            {t.id === 'bot-settings' && (
                              <span
                                className={`admin-nav-dot ${botConnectedAndOnline ? 'is-online' : 'is-offline'}`}
                                aria-label={botConnectedAndOnline ? 'Bot online' : 'Bot offline'}
                              />
                            )}
                            {t.id === 'reputation' && pendingRankCount > 0 && (
                              <span className="admin-nav-badge mono" title={`${pendingRankCount} pengajuan promosi rank`}>
                                {pendingRankCount}
                              </span>
                            )}
                            {t.id === 'errors' && (activeErrorCount > 0 || systemErrors.length > 0) && (
                              <span
                                className="admin-nav-badge mono"
                                title={`${activeErrorCount || systemErrors.length} error/peringatan sistem tercatat`}
                              >
                                {activeErrorCount > 0 ? activeErrorCount : systemErrors.length}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </nav>

              <div className="admin-nav-dispatch">
                <ToggleSwitch
                  checked={dispatchToBot}
                  onChange={setDispatchToBot}
                  label="Auto-post Discord"
                  hint={dispatchToBot ? 'Kirim ke Discord' : 'Website saja'}
                />
              </div>
            </aside>

            <div ref={contentPaneRef} className="admin-content-pane">
              <div key={tab} className="page-transition">

              {tab === 'overview' && (
                <div>
                  <div className="adm-panel-head">
                    <div className="adm-panel-title-wrap">
                      <h2 className="adm-panel-title">Koneksi Server &amp; Bot Discord</h2>
                      <p className="adm-panel-desc">
                        Semua perubahan di Admin Dashboard otomatis tersimpan ke server dan langsung diteruskan ke bot Discord.
                      </p>
                    </div>
                  </div>

                  {(() => {
                    const todaySnap = activityStats?.daily?.[getDayKey()] || {};
                    const weekSnap = activityStats?.weekly?.[getIsoWeekKey()] || {};
                    const totalReads = (dbMetrics?.web?.readsTotal || 0) + (dbMetrics?.bot?.readsTotal || 0);
                    const totalWrites = (dbMetrics?.web?.writesTotal || 0) + (dbMetrics?.bot?.writesTotal || 0);
                    return (
                      <>
                        <div className="stats-kpi-grid">
                          <div className="stats-kpi-cell">
                            <span className="field-label">Chat Hari Ini</span>
                            <div className="stats-kpi-value" style={{ fontSize: '1.85rem', color: 'var(--accent-cobalt)' }}>
                              <AnimatedNumber value={todaySnap.chatMessages || 0} />
                            </div>
                          </div>
                          <div className="stats-kpi-cell">
                            <span className="field-label">Voice Hari Ini</span>
                            <div className="stats-kpi-value" style={{ fontSize: '1.85rem', color: 'var(--accent-laurel)' }}>
                              <AnimatedNumber value={todaySnap.voiceMinutes || 0} formatter={formatVoiceDuration} />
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
                              <AnimatedNumber value={weekSnap.voiceMinutes || 0} formatter={formatVoiceDuration} />
                            </div>
                          </div>
                        </div>

                        <div className="adm-spec-grid">
                          <div className="adm-spec-card">
                            <div className="adm-spec-card-title">Koneksi &amp; Identitas Bot</div>
                            {[
                              ['Mode Sinkronisasi', liveSyncSource === 'mongodb' ? 'Server Aktif · Live' : 'Mode Lokal'],
                              ['Identitas Bot', `${botStatus.botTag} (${botStatus.online ? 'Online' : 'Offline'})`],
                              ['Server Discord', `${botStatus.guildName || botConfig.activeGuildName || 'Amphoreus'} (${botStatus.humanCount} human · ${botStatus.botCount} bot)`],
                              ['Heartbeat Terakhir', botStatus.lastHeartbeat ? new Date(botStatus.lastHeartbeat).toLocaleString() : 'Menunggu bot...'],
                            ].map(([k, v]) => (
                              <div key={k} className="adm-spec-row">
                                <span className="adm-spec-key">{k}</span>
                                <span className="adm-spec-val mono">{v}</span>
                              </div>
                            ))}
                          </div>

                          <div className="adm-spec-card">
                            <div className="adm-spec-card-title">Performa &amp; Trafik Data</div>
                            {[
                              ['Latency Bot', `${botStatus.pingMs} ms`],
                              ['Total Baca / Tulis Data', `${totalReads.toLocaleString('id-ID')} Read · ${totalWrites.toLocaleString('id-ID')} Write`],
                              ['Session Tab Ini', `${clientDbStats?.sessionReads || 0} Read · ${clientDbStats?.sessionWrites || 0} Write`],
                              [
                                'Jaringan Klien',
                                networkTelemetry
                                  ? `${networkTelemetry.effectiveLabel} · ${networkTelemetry.downlinkLabel} (${networkTelemetry.rttMs} ms)`
                                  : 'Calibrating...',
                              ],
                            ].map(([k, v]) => (
                              <div key={k} className="adm-spec-row">
                                <span className="adm-spec-key">{k}</span>
                                <span className="adm-spec-val mono">{v}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      </>
                    );
                  })()}
                </div>
              )}

              {tab === 'analytics' && <RealtimeStatsPanel />}

              {tab === 'database' && <MongoMonitorPanel />}

              {tab === 'errors' && <SystemErrorPanel />}

              {tab === 'titles' && <TitleAtelierPanel />}

              {tab === 'shop-discounts' && <ShopDiscountAdminPanel />}

              {tab === 'reputation' && <GuildReputationAdminPanel />}

              {tab === 'bot-settings' && (
                <BotSettingsPanel
                  botConfig={botConfig}
                  botStatus={botStatus}
                  updateBotConfig={updateBotConfig}
                  triggerBotAction={triggerBotAction}
                  draftPatch={botDraftPatch}
                  setDraftPatch={setBotDraftPatch}
                />
              )}

              {tab === 'annocement' && (() => {
                const defaultAnnMention = botConfig?.announcementMentionTarget || 'everyone';
                return (
                <div>
                  <div className="adm-panel-head">
                    <div className="adm-panel-title-wrap">
                      <h2 className="adm-panel-title">Annocement ({announcements.length})</h2>
                      <p className="adm-panel-desc">
                        Kelola pengumuman resmi untuk website dan Discord. Semua unggahan &amp; gambar akan terhapus otomatis dalam 30 hari.
                      </p>
                    </div>
                    <div className="adm-panel-actions">
                      <button
                        type="button"
                        className="action-primary"
                        onClick={() => {
                          setSaveMentionAsDefault(false);
                          setEditingRecord({
                            kind: 'annocement',
                            mode: 'create',
                            data: {
                              title: '',
                              category: 'Decree',
                              priority: 'normal',
                              mentionTarget: defaultAnnMention,
                              tags: '',
                              imageUrl: '',
                              body: '',
                            },
                          });
                        }}
                      >
                        <Plus size={15} aria-hidden="true" />
                        <span>Buat Annocement</span>
                      </button>
                    </div>
                  </div>

                  <div className="stream-list">
                    {announcements.length === 0 ? (
                      <p style={{ color: 'var(--ink-muted)', padding: '18px 0' }}>
                        Belum ada announcement. Klik <strong>Buat Annocement</strong> di atas atau gunakan command Discord <code>/announce</code>.
                      </p>
                    ) : (
                      announcements.map((item) => (
                        <div key={item.id} className="adm-list-row">
                          <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flex: '1 1 240px', minWidth: 0 }}>
                            {item.imageUrl && (
                              <img
                                src={item.imageUrl}
                                alt={item.title}
                                referrerPolicy="no-referrer"
                                className="adm-thumb"
                              />
                            )}
                            <div style={{ minWidth: 0 }}>
                              <div className="adm-row-meta">
                                {item.priority === 'pinned' && (
                                  <span className="adm-meta-pill is-pin">Pinned</span>
                                )}
                                <span className="adm-meta-pill">
                                  {item.category} · {item.authorName}
                                </span>
                                <span className="adm-meta-pill is-accent mono">
                                  {formatAnnouncementMentionLabel(item.mentionTarget || defaultAnnMention, botConfig?.availableRoles)}
                                </span>
                                <RetentionCountdown item={item} compact />
                              </div>
                              <h3 className="adm-row-title">{item.title}</h3>
                            </div>
                          </div>
                          <div className="adm-row-actions">
                            <button
                              type="button"
                              className="title-action-btn"
                              onClick={() => {
                                setSaveMentionAsDefault(false);
                                setEditingRecord({
                                  kind: 'annocement',
                                  mode: 'edit',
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
                                });
                              }}
                            >
                              <Edit3 size={13} aria-hidden="true" />
                              <span>Edit</span>
                            </button>
                            <button type="button" className="title-action-btn" onClick={() => togglePinAnnouncement(item.id, dispatchToBot)}>
                              <Pin size={13} aria-hidden="true" />
                              <span>{item.priority === 'pinned' ? 'Unpin' : 'Pin'}</span>
                            </button>
                            <button
                              type="button"
                              className="title-action-btn is-danger"
                              onClick={() => deleteAnnouncement(item.id)}
                              aria-label={`Hapus announcement ${item.title}`}
                            >
                              <Trash2 size={14} aria-hidden="true" />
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
                  <div className="adm-panel-head">
                    <div className="adm-panel-title-wrap">
                      <h2 className="adm-panel-title">Community Event ({events.length})</h2>
                      <p className="adm-panel-desc">
                        Jadwalkan turnamen atau kegiatan komunitas serta kelola kuota RSVP. Event tersimpan permanen hingga dihapus secara manual.
                      </p>
                    </div>
                    <div className="adm-panel-actions">
                      <button
                        type="button"
                        className="action-primary"
                        onClick={() =>
                          setEditingRecord({
                            kind: 'event',
                            mode: 'create',
                            data: {
                              title: '',
                              game: 'Honkai: Star Rail',
                              category: 'Tournament',
                              startsAt: '2026-12-22T20:00',
                              channelName: '#colosseum-stage',
                              maxParticipants: 48,
                              reward: '',
                              imageUrl: '',
                              description: '',
                            },
                          })
                        }
                      >
                        <Plus size={15} aria-hidden="true" />
                        <span>Buat Event</span>
                      </button>
                    </div>
                  </div>

                  <div className="stream-list">
                    {events.length === 0 ? (
                      <p style={{ color: 'var(--ink-muted)', padding: '18px 0' }}>
                        Belum ada event. Klik <strong>Buat Event</strong> di atas atau gunakan command Discord <code>/event</code>.
                      </p>
                    ) : (
                      events.map((evt) => (
                        <div key={evt.id} className="adm-list-row">
                          <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flex: '1 1 240px', minWidth: 0 }}>
                            {evt.imageUrl && (
                              <img
                                src={evt.imageUrl}
                                alt={evt.title}
                                referrerPolicy="no-referrer"
                                className="adm-thumb"
                              />
                            )}
                            <div style={{ minWidth: 0 }}>
                              <div className="adm-row-meta">
                                <span className="adm-meta-pill">{evt.category}</span>
                                <span className="adm-meta-pill">{evt.game}</span>
                                <span className="adm-meta-pill is-accent mono">
                                  {(evt.attendees || []).length}/{evt.maxParticipants} RSVPs
                                </span>
                              </div>
                              <h3 className="adm-row-title">{evt.title}</h3>
                            </div>
                          </div>
                          <div className="adm-row-actions">
                            <button
                              type="button"
                              className="title-action-btn"
                              onClick={() =>
                                setEditingRecord({
                                  kind: 'event',
                                  mode: 'edit',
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
                              <Edit3 size={13} aria-hidden="true" />
                              <span>Edit</span>
                            </button>
                            <button
                              type="button"
                              className="title-action-btn is-danger"
                              onClick={() => deleteEvent(evt.id)}
                              aria-label={`Hapus event ${evt.title}`}
                            >
                              <Trash2 size={14} aria-hidden="true" />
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
                  <div className="adm-panel-head">
                    <div className="adm-panel-title-wrap">
                      <h2 className="adm-panel-title">Agenda Mingguan ({agenda.length})</h2>
                      <p className="adm-panel-desc">
                        Kelola slot jadwal suara &amp; diskusi rutin mingguan. Agenda tersimpan permanen hingga dihapus secara manual.
                      </p>
                    </div>
                    <div className="adm-panel-actions">
                      <button
                        type="button"
                        className="action-primary"
                        onClick={() =>
                          setEditingRecord({
                            kind: 'agenda',
                            mode: 'create',
                            data: {
                              title: '',
                              dayLabel: 'Saturday',
                              dateISO: '2026-12-19',
                              timeRange: '20:00 to 22:00 WIB',
                              channelName: '#agora-voice',
                              category: 'Games Co-op',
                              imageUrl: '',
                              status: 'upcoming',
                              description: '',
                            },
                          })
                        }
                      >
                        <Plus size={15} aria-hidden="true" />
                        <span>Tambah Agenda</span>
                      </button>
                    </div>
                  </div>

                  <div className="stream-list">
                    {agenda.length === 0 ? (
                      <p style={{ color: 'var(--ink-muted)', padding: '18px 0' }}>
                        Belum ada agenda mingguan. Klik <strong>Tambah Agenda</strong> di atas atau gunakan command Discord <code>/agenda</code>.
                      </p>
                    ) : (
                      agenda.map((slot) => (
                        <div key={slot.id} className="adm-list-row">
                          <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flex: '1 1 240px', minWidth: 0 }}>
                            {slot.imageUrl && (
                              <img
                                src={slot.imageUrl}
                                alt={slot.title}
                                referrerPolicy="no-referrer"
                                className="adm-thumb"
                              />
                            )}
                            <div style={{ minWidth: 0 }}>
                              <div className="adm-row-meta">
                                <span className="adm-meta-pill mono">{slot.dateISO}</span>
                                <span className="adm-meta-pill mono">{slot.timeRange}</span>
                                <span className="adm-meta-pill is-accent mono">{slot.channelName}</span>
                              </div>
                              <h3 className="adm-row-title">{slot.title}</h3>
                            </div>
                          </div>
                          <div className="adm-row-actions">
                            <button
                              type="button"
                              className="title-action-btn"
                              onClick={() =>
                                setEditingRecord({
                                  kind: 'agenda',
                                  mode: 'edit',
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
                              <Edit3 size={13} aria-hidden="true" />
                              <span>Edit</span>
                            </button>
                            <button
                              type="button"
                              className="title-action-btn is-danger"
                              onClick={() => deleteAgenda(slot.id)}
                              aria-label={`Hapus agenda ${slot.title}`}
                            >
                              <Trash2 size={14} aria-hidden="true" />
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
                  <div className="adm-panel-head">
                    <div className="adm-panel-title-wrap">
                      <h2 className="adm-panel-title">Kurasi Galery ({gallery.length})</h2>
                      <p className="adm-panel-desc">
                        Kurasi fanart, screenshot event, serta dokumentasi komunitas. Postingan Galery tersimpan permanen hingga dihapus manual dan hanya dapat diedit oleh pemostingnya.
                      </p>
                    </div>
                    <div className="adm-panel-actions">
                      <button
                        type="button"
                        className="action-primary"
                        onClick={() =>
                          setEditingRecord({
                            kind: 'galery',
                            mode: 'create',
                            data: { title: '', category: 'Fanart', imageUrl: '', artistName: '', caption: '' },
                          })
                        }
                      >
                        <Plus size={15} aria-hidden="true" />
                        <span>Tambah Karya</span>
                      </button>
                    </div>
                  </div>

                  <div className="stream-list">
                    {gallery.length === 0 ? (
                      <p style={{ color: 'var(--ink-muted)', padding: '18px 0' }}>
                        Belum ada karya galeri. Klik <strong>Tambah Karya</strong> di atas atau gunakan command Discord <code>/gallery</code>.
                      </p>
                    ) : (
                      gallery.map((g) => (
                        <div key={g.id} className="adm-list-row">
                          <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flex: '1 1 240px', minWidth: 0 }}>
                            <img
                              src={g.imageUrl}
                              alt={g.title}
                              referrerPolicy="no-referrer"
                              className="adm-thumb"
                            />
                            <div style={{ minWidth: 0 }}>
                              <div className="adm-row-meta">
                                <span className="adm-meta-pill">{g.category}</span>
                                <span className="adm-meta-pill">{g.artistName}</span>
                                <span className="adm-meta-pill is-accent mono">{g.likes} likes</span>
                              </div>
                              <h3 className="adm-row-title">{g.title}</h3>
                            </div>
                          </div>
                          <div className="adm-row-actions">
                            {canEditGalleryItem(g) && (
                              <button
                                type="button"
                                className="title-action-btn"
                                onClick={() =>
                                  setEditingRecord({
                                    kind: 'galery',
                                    mode: 'edit',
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
                                <Edit3 size={13} aria-hidden="true" />
                                <span>Edit</span>
                              </button>
                            )}
                            <button
                              type="button"
                              className="title-action-btn is-danger"
                              onClick={() => deleteGalleryItem(g.id)}
                              aria-label={`Hapus karya galery ${g.title}`}
                            >
                              <Trash2 size={14} aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {tab === 'god' && (
                <div>
                  <div className="adm-panel-head">
                    <div className="adm-panel-title-wrap">
                      <h2 className="adm-panel-title">Roster Dewan GOD ({staff.length})</h2>
                      <p className="adm-panel-desc">
                        Angkat, perbarui gelar, atau kelola domain Dewan GOD agar tersinkron otomatis ke halaman GOD dan Profil member.
                      </p>
                    </div>
                    <div className="adm-panel-actions">
                      <button
                        type="button"
                        className="action-primary"
                        onClick={() =>
                          setEditingRecord({
                            kind: 'god',
                            mode: 'create',
                            data: {
                              discordId: '',
                              name: '',
                              handle: '',
                              tier: 'Demigod',
                              title: '',
                              domain: '',
                              loreQuote: '',
                              responsibilities: '',
                            },
                          })
                        }
                      >
                        <Plus size={15} aria-hidden="true" />
                        <span>Angkat / Tambah GOD</span>
                      </button>
                    </div>
                  </div>

                  <div className="stream-list">
                    {staff.length === 0 ? (
                      <p style={{ color: 'var(--ink-muted)', padding: '18px 0' }}>
                        Belum ada anggota Dewan GOD terdaftar. Klik <strong>Angkat / Tambah GOD</strong> untuk menambahkan.
                      </p>
                    ) : (
                      staff.map((s) => (
                        <div key={s.id} className="adm-list-row">
                          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0, flex: '1 1 220px' }}>
                            <img src={s.avatar} alt={s.name} className="avatar-circle" />
                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontWeight: 600, fontSize: '0.96rem' }}>{s.name}</div>
                              <div className="mono" style={{ fontSize: '0.74rem', color: 'var(--ink-muted)', marginTop: '2px' }}>
                                {s.handle} {s.title ? `· ${s.title}` : ''}
                              </div>
                            </div>
                          </div>
                          <div className="adm-row-actions" style={{ flexWrap: 'wrap' }}>
                            <TierBadge tier={s.tier} showRank />
                            <button
                              type="button"
                              className="title-action-btn"
                              onClick={() =>
                                setEditingRecord({
                                  kind: 'god',
                                  mode: 'edit',
                                  data: {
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
                                  },
                                })
                              }
                            >
                              <Edit3 size={13} aria-hidden="true" />
                              <span>Edit</span>
                            </button>
                            <button
                              type="button"
                              className="title-action-btn is-danger"
                              onClick={() => deleteStaffMember(s.id)}
                              aria-label={`Hapus GOD ${s.name}`}
                            >
                              <Trash2 size={14} aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {tab === 'leaderboard' && (() => {
                const q = lbQuery.trim().toLowerCase();
                const indexedLeaderboard = leaderboard.map((m, idx) => ({ ...m, rankNum: idx + 1 }));
                const filteredLeaderboard = q
                  ? indexedLeaderboard.filter((m) =>
                      `${m.displayName || ''} ${m.username || ''} ${m.tier || ''} ${m.discordId || ''}`
                        .toLowerCase()
                        .includes(q)
                    )
                  : indexedLeaderboard;
                const lbPageSize = 10;
                const lbTotalPages = Math.max(1, Math.ceil(filteredLeaderboard.length / lbPageSize));
                const safeLbPage = Math.min(lbPage, lbTotalPages);
                const lbStart = (safeLbPage - 1) * lbPageSize;
                const pagedLeaderboard = filteredLeaderboard.slice(lbStart, lbStart + lbPageSize);
                return (
                <div>
                  <div className="adm-panel-head">
                    <div className="adm-panel-title-wrap">
                      <h2 className="adm-panel-title">Leaderboard XP ({leaderboard.length})</h2>
                      <p className="adm-panel-desc">
                        Tinjau klasemen XP member dan berikan bonus atau penyesuaian XP secara langsung.
                      </p>
                    </div>
                    <div className="adm-panel-actions">
                      <div className="title-catalog-search" style={{ minWidth: 'min(260px, 100%)' }}>
                        <Search size={14} className="title-catalog-search-icon" aria-hidden="true" />
                        <input
                          type="search"
                          className="title-catalog-search-input"
                          aria-label="Cari member di leaderboard"
                          placeholder="Cari nama, username, ID..."
                          value={lbQuery}
                          onChange={(e) => {
                            setLbQuery(e.target.value);
                            setLbPage(1);
                          }}
                        />
                        {lbQuery && (
                          <button
                            type="button"
                            className="title-catalog-search-clear"
                            aria-label="Bersihkan pencarian"
                            onClick={() => {
                              setLbQuery('');
                              setLbPage(1);
                            }}
                          >
                            <X size={12} />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="ledger-table-wrap desktop-ledger-only">
                    <table className="ledger-table">
                      <thead>
                        <tr>
                          <th>Peringkat</th>
                          <th>Member</th>
                          <th>Level</th>
                          <th>Total XP</th>
                          <th>Penyesuaian</th>
                        </tr>
                      </thead>
                      <tbody>
                        {pagedLeaderboard.length === 0 ? (
                          <tr>
                            <td colSpan={5} style={{ textAlign: 'center', padding: '24px 12px', color: 'var(--ink-muted)' }}>
                              {q ? 'Tidak ada member yang cocok dengan pencarian.' : 'Belum ada member tersinkron di leaderboard.'}
                            </td>
                          </tr>
                        ) : (
                          pagedLeaderboard.map((m) => (
                            <tr key={m.id}>
                              <td className="mono">{String(m.rankNum).padStart(2, '0')}</td>
                              <td>
                                <div style={{ fontWeight: 600 }}>{m.displayName}</div>
                                <TierBadge tier={m.tier} />
                              </td>
                              <td className="mono">LV {m.level}</td>
                              <td className="mono" style={{ fontWeight: 600 }}>
                                {m.xp.toLocaleString()} XP
                              </td>
                              <td>
                                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                                  <button
                                    type="button"
                                    className="title-action-btn"
                                    onClick={() => grantLeaderboardXp(m.discordId, 100)}
                                  >
                                    +100 XP
                                  </button>
                                  <button
                                    type="button"
                                    className="title-action-btn"
                                    onClick={() => grantLeaderboardXp(m.discordId, 500)}
                                  >
                                    +500 XP
                                  </button>
                                  <button
                                    type="button"
                                    className="title-action-btn is-danger"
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
                        {q ? 'Tidak ada member yang cocok dengan pencarian.' : 'Belum ada member tersinkron di leaderboard.'}
                      </p>
                    ) : (
                      pagedLeaderboard.map((m) => (
                        <div key={m.id} className="mobile-ledger-row" style={{ cursor: 'default' }}>
                          <div className="mobile-ledger-head" style={{ justifyContent: 'space-between' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0, flex: 1 }}>
                              <span className="mobile-ledger-rank mono">
                                {String(m.rankNum).padStart(2, '0')}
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
                          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              className="title-action-btn"
                              onClick={() => grantLeaderboardXp(m.discordId, 100)}
                            >
                              +100 XP
                            </button>
                            <button
                              type="button"
                              className="title-action-btn"
                              onClick={() => grantLeaderboardXp(m.discordId, 500)}
                            >
                              +500 XP
                            </button>
                            <button
                              type="button"
                              className="title-action-btn is-danger"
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
                    totalItems={filteredLeaderboard.length}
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
        </div>
      </section>

      {editingRecord && (
        <ModalPortal>
          <div
            className="scrim-center"
            role="dialog"
            aria-modal="true"
            aria-label={`${editingRecord.mode === 'create' ? 'Tambah' : 'Edit'} ${editingRecord.kind}`}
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
                const isCreate = editingRecord.mode === 'create';
                const kindMeta = {
                  annocement: {
                    title: isCreate ? 'Buat Annocement' : 'Edit Annocement',
                    submitLabel: isCreate ? 'Terbitkan Annocement' : 'Simpan & Update Discord',
                  },
                  event: {
                    title: isCreate ? 'Buat Community Event' : 'Edit Community Event',
                    submitLabel: isCreate ? 'Simpan Event' : 'Simpan & Update Discord',
                  },
                  agenda: {
                    title: isCreate ? 'Tambah Agenda Mingguan' : 'Edit Agenda Slot',
                    submitLabel: isCreate ? 'Simpan Agenda' : 'Simpan & Update Discord',
                  },
                  galery: {
                    title: isCreate ? 'Tambah Karya Galery' : 'Edit Karya Galery',
                    submitLabel: isCreate ? 'Simpan Karya' : 'Simpan & Update Discord',
                  },
                  god: {
                    title: isCreate ? 'Angkat Anggota Dewan GOD' : 'Edit Anggota Dewan GOD',
                    submitLabel: isCreate ? 'Angkat GOD' : 'Simpan Perubahan GOD',
                  },
                }[editingRecord.kind];
                const defaultMention = botConfig?.announcementMentionTarget || 'everyone';
                const mentionOpts = buildAnnouncementMentionOptions(botConfig?.availableRoles || []);
                const effectiveModalMention = editingRecord.data.mentionTarget || defaultMention;
                const citizenChoices = leaderboard.map((m) => ({
                  value: m.discordId || m.id,
                  label: `${m.displayName} (@${m.username}) · ${m.tier || 'Mortal'}`,
                  hint: `ID ${m.discordId || m.id}`,
                }));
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
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '16px', marginBottom: '18px' }}>
                      <h2 style={{ fontSize: '1.65rem', lineHeight: 1.15 }}>{kindMeta.title}</h2>
                      <button
                        type="button"
                        className="icon-action"
                        disabled={submittingForm === 'modal-edit'}
                        onClick={() => setEditingRecord(null)}
                        aria-label="Tutup popup"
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
                            if (saveMentionAsDefault && effectiveModalMention !== defaultMention) {
                              await updateBotConfig({ announcementMentionTarget: effectiveModalMention });
                            }
                            ok = isCreate
                              ? await createAnnouncement(
                                  { ...editingRecord.data, mentionTarget: effectiveModalMention },
                                  dispatchToBot
                                )
                              : await updateAnnouncement(editingRecord.data.id, editingRecord.data, dispatchToBot);
                          } else if (editingRecord.kind === 'event') {
                            ok = isCreate
                              ? await createEvent(editingRecord.data, dispatchToBot)
                              : await updateEvent(editingRecord.data.id, editingRecord.data, dispatchToBot);
                          } else if (editingRecord.kind === 'agenda') {
                            ok = isCreate
                              ? await createAgenda(editingRecord.data, dispatchToBot)
                              : await updateAgenda(editingRecord.data.id, editingRecord.data, dispatchToBot);
                          } else if (editingRecord.kind === 'galery') {
                            ok = isCreate
                              ? await createGalleryItem(editingRecord.data, dispatchToBot)
                              : await updateGalleryItem(editingRecord.data.id, editingRecord.data, dispatchToBot);
                          } else if (editingRecord.kind === 'god') {
                            ok = await upsertStaffMember(editingRecord.data);
                          }
                          if (ok !== false) {
                            setEditingRecord(null);
                            setSaveMentionAsDefault(false);
                          }
                        } finally {
                          setSubmittingForm('');
                        }
                      }}
                    >
                      {editingRecord.kind === 'annocement' && (
                        <AnnouncementFormFields
                          idPrefix="adm-ann-modal"
                          form={editingRecord.data}
                          setForm={setModalForm}
                          effectiveMention={effectiveModalMention}
                          mentionOptions={mentionOpts}
                          availableEmojis={botConfig?.availableEmojis || []}
                          staffEmojis={botConfig?.staffEmojis || []}
                          mentionExtra={(
                            <div style={{ marginBottom: '14px' }}>
                              <ToggleSwitch
                                checked={saveMentionAsDefault}
                                onChange={setSaveMentionAsDefault}
                                label={`Jadikan ${formatAnnouncementMentionLabel(effectiveModalMention, botConfig?.availableRoles)} sebagai Tag Default`}
                              />
                            </div>
                          )}
                        />
                      )}
                      {editingRecord.kind === 'event' && (
                        <EventFormFields
                          idPrefix="adm-evt-modal"
                          form={editingRecord.data}
                          setForm={setModalForm}
                          includeStatus={!isCreate}
                          availableEmojis={botConfig?.availableEmojis || []}
                          staffEmojis={botConfig?.staffEmojis || []}
                        />
                      )}
                      {editingRecord.kind === 'agenda' && (
                        <AgendaFormFields
                          idPrefix="adm-agd-modal"
                          form={editingRecord.data}
                          setForm={setModalForm}
                          includeStatus={!isCreate}
                          availableEmojis={botConfig?.availableEmojis || []}
                          staffEmojis={botConfig?.staffEmojis || []}
                        />
                      )}
                      {editingRecord.kind === 'galery' && (
                        <GalleryFormFields
                          idPrefix="adm-gal-modal"
                          form={editingRecord.data}
                          setForm={setModalForm}
                          availableEmojis={botConfig?.availableEmojis || []}
                          staffEmojis={botConfig?.staffEmojis || []}
                        />
                      )}
                      {editingRecord.kind === 'god' && (
                        <GodFormFields
                          idPrefix="adm-god-modal"
                          form={editingRecord.data}
                          setForm={setModalForm}
                          citizenChoices={citizenChoices}
                          leaderboard={leaderboard}
                          staff={staff}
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
                          <span>{submittingForm === 'modal-edit' ? 'Menyimpan...' : kindMeta.submitLabel}</span>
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
