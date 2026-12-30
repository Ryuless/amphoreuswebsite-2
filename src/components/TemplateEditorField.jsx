import { useMemo, useRef, useState } from 'react';
import { ChevronDown, Eye, Folder, Hash, Plus, RefreshCw, Search, Shield, Smile } from 'lucide-react';
import CustomSelect from './CustomSelect';
import {
  QUICK_STANDARD_EMOJIS,
  QUICK_VARIABLES_BY_CONTEXT,
  countVariablesForContext,
  formatTemplatePreviewClient,
  getVariableGroupsForContext,
} from '../data/templateVariables';
import { stripDiscordEmoji } from '../utils/discordAuth';

function renderPreviewWithDiscordEmojis(text) {
  const raw = String(text || '');
  if (!raw) return '(Teks masih kosong)';
  const parts = [];
  const re = /<(a?):([a-zA-Z0-9_]+):(\d{17,22})>/g;
  let lastIndex = 0;
  let match;
  let keyIdx = 0;
  while ((match = re.exec(raw)) !== null) {
    if (match.index > lastIndex) {
      parts.push(raw.slice(lastIndex, match.index));
    }
    const animated = match[1] === 'a';
    const name = match[2];
    const id = match[3];
    const src = `https://cdn.discordapp.com/emojis/${id}.${animated ? 'gif' : 'png'}?size=48`;
    parts.push(
      <img
        key={`em-${id}-${keyIdx++}`}
        src={src}
        alt={`:${name}:`}
        title={`:${name}:`}
        className="tpl-preview-emoji"
      />
    );
    lastIndex = re.lastIndex;
  }
  if (lastIndex < raw.length) {
    parts.push(raw.slice(lastIndex));
  }
  return parts;
}

function EmojiPickerPanel({
  availableEmojis = [],
  staffEmojis = [],
  onSelectEmoji,
  onSyncEmojis = null,
  marginTop = '8px',
}) {
  const [query, setQuery] = useState('');
  const [syncing, setSyncing] = useState(false);

  const staffList = useMemo(() => (Array.isArray(staffEmojis) ? staffEmojis : []), [staffEmojis]);
  const discordList = useMemo(() => (Array.isArray(availableEmojis) ? availableEmojis : []), [availableEmojis]);

  const duplicateDiscordNames = useMemo(() => {
    const counts = new Map();
    for (const em of discordList) {
      const k = String(em?.name || '').toLowerCase();
      if (k) counts.set(k, (counts.get(k) || 0) + 1);
    }
    return counts;
  }, [discordList]);

  const q = query.trim().toLowerCase().replace(/^:|:$/g, '');
  const filteredStaff = useMemo(
    () =>
      q
        ? staffList.filter(
            (em) =>
              String(em?.name || '').toLowerCase().includes(q) ||
              String(em?.alias || '').toLowerCase().includes(q)
          )
        : staffList,
    [staffList, q]
  );
  const filteredDiscord = useMemo(
    () =>
      q
        ? discordList.filter((em) => String(em?.name || '').toLowerCase().includes(q))
        : discordList,
    [discordList, q]
  );
  const filteredStandard = useMemo(
    () =>
      q
        ? QUICK_STANDARD_EMOJIS.filter((em) => String(em.name || '').toLowerCase().includes(q))
        : QUICK_STANDARD_EMOJIS,
    [q]
  );

  const handleSyncClick = async () => {
    if (!onSyncEmojis || syncing) return;
    setSyncing(true);
    try {
      await onSyncEmojis();
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="tpl-emoji-panel" style={{ marginTop }}>
      <div className="tpl-emoji-toolbar">
        <div className="tpl-emoji-search">
          <Search size={12} color="var(--ink-muted)" aria-hidden="true" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari emoji (contoh: seriuslu, flower, Itaiyo)..."
            aria-label="Cari emoji"
          />
        </div>
        {onSyncEmojis && (
          <button
            type="button"
            className="tpl-action-toggle"
            disabled={syncing}
            onClick={handleSyncClick}
            title="Sinkronkan ulang custom emoji dari server Discord"
          >
            <RefreshCw size={11} aria-hidden="true" />
            <span>{syncing ? 'Menyinkronkan...' : 'Sync Emoji'}</span>
          </button>
        )}
      </div>

      {filteredStaff.length > 0 && (
        <div className="tpl-emoji-group">
          <div className="tpl-picker-head mono">
            Emoji Kustom Staff ({filteredStaff.length}{q ? `/${staffList.length}` : ''})
          </div>
          <div className="tpl-emoji-grid">
            {filteredStaff.map((em, idx) => {
              const token = em.mention || em.emoji || em.unicode || '';
              if (!token) return null;
              return (
                <button
                  key={`st-${em.id || em.name || idx}`}
                  type="button"
                  className="tpl-emoji-btn"
                  title={`:${em.name || em.alias || 'staff'}: · ${token}`}
                  onClick={() => onSelectEmoji?.(token)}
                >
                  {em.url ? (
                    <img src={em.url} alt={em.name || 'emoji'} className="tpl-emoji-chip-img" />
                  ) : (
                    <span>{token}</span>
                  )}
                  <span className="mono tpl-emoji-btn-name">{em.name || em.alias || 'emoji'}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="tpl-emoji-group">
        <div className="tpl-picker-head mono">
          Emoji Custom Server Discord ({filteredDiscord.length}{q ? `/${discordList.length}` : ''})
        </div>
        {discordList.length === 0 ? (
          <p className="tpl-emoji-empty">
            Belum ada emoji custom tersinkronisasi dari Discord. Pastikan bot aktif lalu klik{' '}
            <strong>Sync Emoji</strong>, atau tempel manual format Discord <code className="mono">{'<:nama:id>'}</code>.
          </p>
        ) : filteredDiscord.length === 0 ? (
          <p className="tpl-emoji-empty">Tidak ada emoji custom yang cocok dengan &quot;{query.trim()}&quot;.</p>
        ) : (
          <div className="tpl-emoji-grid">
            {filteredDiscord.map((em) => {
              const isDup = (duplicateDiscordNames.get(String(em.name || '').toLowerCase()) || 0) > 1;
              const shortId = String(em.id || '').slice(-4);
              const label = isDup && shortId ? `${em.name}·${shortId}` : em.name;
              return (
                <button
                  key={`dc-${em.id}`}
                  type="button"
                  className="tpl-emoji-btn"
                  title={`:${em.name}: · ${em.mention}`}
                  onClick={() => onSelectEmoji?.(em.mention)}
                >
                  <img src={em.url} alt={em.name} className="tpl-emoji-chip-img" />
                  <span className="mono tpl-emoji-btn-name">{label}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {filteredStandard.length > 0 && (
        <div className="tpl-emoji-group">
          <div className="tpl-picker-head mono">Emoji Standar Discord</div>
          <div className="tpl-emoji-grid">
            {filteredStandard.map((em) => (
              <button
                key={em.name}
                type="button"
                className="tpl-emoji-btn is-unicode"
                title={`:${em.name}:`}
                onClick={() => onSelectEmoji?.(em.unicode)}
              >
                <span>{em.unicode}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function QuickEmojiInsertBar({
  availableEmojis = [],
  staffEmojis = [],
  onSelectEmoji,
  onSyncEmojis = null,
  label = 'Sisipkan Emoji (Discord & Staff)',
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className="tpl-emoji-inline-wrap">
      <button
        type="button"
        className={`tpl-action-toggle ${open ? 'is-active' : ''}`}
        onClick={() => setOpen((v) => !v)}
      >
        <Smile size={12} aria-hidden="true" />
        <span>{label}</span>
      </button>

      {open && (
        <EmojiPickerPanel
          availableEmojis={availableEmojis}
          staffEmojis={staffEmojis}
          onSelectEmoji={onSelectEmoji}
          onSyncEmojis={onSyncEmojis}
        />
      )}
    </div>
  );
}

export default function TemplateEditorField({
  id,
  label,
  value,
  onChange,
  placeholder = '',
  rows = 2,
  multiline = true,
  contextKey = 'welcome',
  channelId = '',
  botConfig = {},
  botStatus = {},
  availableChannels = [],
  availableCategories = [],
  availableRoles = [],
  onSyncEmojis = null,
}) {
  const inputRef = useRef(null);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [selectedGroupId, setSelectedGroupId] = useState('all');

  const availableEmojis = useMemo(() => botConfig?.availableEmojis || [], [botConfig?.availableEmojis]);
  const staffEmojis = useMemo(() => botConfig?.staffEmojis || [], [botConfig?.staffEmojis]);

  const variableGroups = useMemo(() => getVariableGroupsForContext(contextKey), [contextKey]);
  const totalCount = useMemo(() => countVariablesForContext(contextKey), [contextKey]);
  const quickTokens = QUICK_VARIABLES_BY_CONTEXT[contextKey] || QUICK_VARIABLES_BY_CONTEXT.welcome;

  const visibleGroups = useMemo(() => {
    if (selectedGroupId === 'all') return variableGroups;
    return variableGroups.filter((g) => g.id === selectedGroupId);
  }, [variableGroups, selectedGroupId]);

  const channelInsertOptions = useMemo(
    () =>
      availableChannels.map((ch) => {
        const clean = stripDiscordEmoji(ch.name) || ch.name;
        return {
          value: `{#${clean}}`,
          label: `#${clean}`,
          hint: `Sisipkan tag {#${clean}} -> #channel di Discord`,
        };
      }),
    [availableChannels]
  );

  const categoryInsertOptions = useMemo(
    () =>
      availableCategories.map((cat) => {
        const clean = stripDiscordEmoji(cat.name) || cat.name;
        return {
          value: `{cat:${clean}}`,
          label: clean,
          hint: `Sisipkan nama Category {cat:${clean}}`,
        };
      }),
    [availableCategories]
  );

  const roleInsertOptions = useMemo(
    () =>
      availableRoles.map((r) => {
        const clean = stripDiscordEmoji(r.name) || r.name;
        return {
          value: `{@${clean}}`,
          label: `@${clean}`,
          hint: `Sisipkan mention role {@${clean}}`,
        };
      }),
    [availableRoles]
  );

  const previewText = useMemo(() => {
    if (!previewOpen) return '';
    return formatTemplatePreviewClient(value, {
      contextKey,
      botConfig,
      botStatus,
      channelId,
      availableChannels,
      availableCategories,
    });
  }, [previewOpen, value, contextKey, botConfig, botStatus, channelId, availableChannels, availableCategories]);

  const insertTokenAtCursor = (token) => {
    const current = String(value || '');
    const el = inputRef.current;
    if (!el || typeof el.selectionStart !== 'number') {
      const sep = current && !/\s$/.test(current) ? ' ' : '';
      onChange(`${current}${sep}${token}`);
      return;
    }

    const start = el.selectionStart;
    const end = el.selectionEnd;
    const before = current.slice(0, start);
    const after = current.slice(end);
    const needLeadSpace = before && !/[\s(]$/.test(before);
    const needTrailSpace = after && !/^[\s.,!?;:)]/.test(after);
    const inserted = `${needLeadSpace ? ' ' : ''}${token}${needTrailSpace ? ' ' : ''}`;
    const nextValue = `${before}${inserted}${after}`;

    onChange(nextValue);

    requestAnimationFrame(() => {
      if (!inputRef.current) return;
      const nextCaret = before.length + inserted.length;
      inputRef.current.focus();
      try {
        inputRef.current.setSelectionRange(nextCaret, nextCaret);
      } catch {
        // Ignore if element cannot set range
      }
    });
  };

  return (
    <div className="field-stack tpl-editor-wrap">
      <div className="tpl-label-row">
        <label className="field-label" htmlFor={id}>
          {label}
        </label>
        <div className="tpl-head-actions">
          <button
            type="button"
            className={`tpl-action-toggle ${previewOpen ? 'is-active' : ''}`}
            onClick={() => setPreviewOpen((v) => !v)}
          >
            <Eye size={12} aria-hidden="true" />
            <span>Preview</span>
          </button>
          <button
            type="button"
            className={`tpl-action-toggle ${emojiOpen ? 'is-active' : ''}`}
            onClick={() => setEmojiOpen((v) => !v)}
          >
            <Smile size={12} aria-hidden="true" />
            <span>Emoji</span>
          </button>
          <button
            type="button"
            className={`tpl-action-toggle ${libraryOpen ? 'is-active' : ''}`}
            onClick={() => setLibraryOpen((v) => !v)}
          >
            <span>Semua Variabel ({totalCount}+)</span>
            <ChevronDown
              size={12}
              aria-hidden="true"
              style={{
                transform: libraryOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                transition: 'transform 0.2s ease',
              }}
            />
          </button>
        </div>
      </div>

      {multiline ? (
        <textarea
          ref={inputRef}
          id={id}
          rows={rows}
          className="field-line"
          value={value || ''}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <input
          ref={inputRef}
          id={id}
          type="text"
          className="field-line"
          value={value || ''}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
        />
      )}

      {/* Quick insert bar */}
      <div className="tpl-quick-bar" aria-label="Pintasan cepat variabel">
        <span className="tpl-quick-label mono">Klik sisipkan:</span>
        {quickTokens.map((tok) => (
          <button
            key={tok}
            type="button"
            className="tpl-token-chip mono"
            onClick={() => insertTokenAtCursor(tok)}
            title={`Sisipkan ${tok} ke posisi kursor`}
          >
            <Plus size={10} aria-hidden="true" />
            <span>{tok}</span>
          </button>
        ))}
      </div>

      {emojiOpen && (
        <EmojiPickerPanel
          availableEmojis={availableEmojis}
          staffEmojis={staffEmojis}
          onSelectEmoji={insertTokenAtCursor}
          onSyncEmojis={onSyncEmojis}
          marginTop="10px"
        />
      )}

      {previewOpen && (
        <div className="tpl-preview-box">
          <span className="tpl-preview-kicker">Contoh Hasil Discord</span>
          <p className="tpl-preview-text">{renderPreviewWithDiscordEmojis(previewText)}</p>
        </div>
      )}

      {libraryOpen && (
        <div className="tpl-library-drawer">
          <div className="tpl-filter-strip">
            <button
              type="button"
              className={`tpl-group-tab ${selectedGroupId === 'all' ? 'is-active' : ''}`}
              onClick={() => setSelectedGroupId('all')}
            >
              Semua Kategori
            </button>
            {variableGroups.map((grp) => (
              <button
                key={grp.id}
                type="button"
                className={`tpl-group-tab ${selectedGroupId === grp.id ? 'is-active' : ''}`}
                onClick={() => setSelectedGroupId(grp.id)}
              >
                {grp.label} ({grp.items.length})
              </button>
            ))}
          </div>

          {/* Live Server Channel / Category / Role dynamic tag pickers */}
          {(channelInsertOptions.length > 0 || categoryInsertOptions.length > 0 || roleInsertOptions.length > 0) && (
            <div className="tpl-dynamic-pickers">
              {channelInsertOptions.length > 0 && (
                <div className="tpl-picker-col">
                  <span className="tpl-picker-head mono">
                    <Hash size={11} aria-hidden="true" /> Tag Channel Spesifik
                  </span>
                  <CustomSelect
                    id={`${id}-pick-ch`}
                    value=""
                    placeholder="Sisipkan {#channel}..."
                    onChange={(tok) => tok && insertTokenAtCursor(tok)}
                    options={channelInsertOptions}
                  />
                </div>
              )}
              {categoryInsertOptions.length > 0 && (
                <div className="tpl-picker-col">
                  <span className="tpl-picker-head mono">
                    <Folder size={11} aria-hidden="true" /> Sisipkan Category
                  </span>
                  <CustomSelect
                    id={`${id}-pick-cat`}
                    value=""
                    placeholder="Sisipkan {cat:Nama}..."
                    onChange={(tok) => tok && insertTokenAtCursor(tok)}
                    options={categoryInsertOptions}
                  />
                </div>
              )}
              {roleInsertOptions.length > 0 && (
                <div className="tpl-picker-col">
                  <span className="tpl-picker-head mono">
                    <Shield size={11} aria-hidden="true" /> Tag Role Server
                  </span>
                  <CustomSelect
                    id={`${id}-pick-role`}
                    value=""
                    placeholder="Sisipkan {@role}..."
                    onChange={(tok) => tok && insertTokenAtCursor(tok)}
                    options={roleInsertOptions}
                  />
                </div>
              )}
            </div>
          )}

          <div className="tpl-groups-grid">
            {visibleGroups.map((grp) => (
              <div key={grp.id} className="tpl-group-section">
                <div className="tpl-group-title">{grp.label}</div>
                <div className="tpl-token-list">
                  {grp.items.map((item) => (
                    <button
                      key={item.token}
                      type="button"
                      className="tpl-var-row"
                      onClick={() => insertTokenAtCursor(item.token)}
                      title={`Klik untuk sisipkan ${item.token}`}
                    >
                      <code className="tpl-var-code mono">{item.token}</code>
                      <span className="tpl-var-desc">{item.desc}</span>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>

          <div className="tpl-syntax-tip mono">
            Tips sintaks dinamis: ketik <code>{'{#nama-channel}'}</code> atau <code>{'{#ID_CHANNEL}'}</code> untuk mention channel mana saja, <code>{'{cat:Nama Category}'}</code> untuk category, <code>{'{@NamaRole}'}</code> untuk role, dan <code>{':nama_emoji:'}</code> atau <code>{'{emoji:nama_emoji}'}</code> untuk emoji Discord maupun Staff.
          </div>
        </div>
      )}
    </div>
  );
}
