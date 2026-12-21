import { useMemo, useRef, useState } from 'react';
import { ChevronDown, Eye, Folder, Hash, Plus, Shield } from 'lucide-react';
import CustomSelect from './CustomSelect';
import {
  QUICK_VARIABLES_BY_CONTEXT,
  countVariablesForContext,
  formatTemplatePreviewClient,
  getVariableGroupsForContext,
} from '../data/templateVariables';
import { stripDiscordEmoji } from '../utils/discordAuth';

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
}) {
  const inputRef = useRef(null);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [selectedGroupId, setSelectedGroupId] = useState('all');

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

      {previewOpen && (
        <div className="tpl-preview-box">
          <span className="tpl-preview-kicker mono">CONTOH HASIL DISCORD</span>
          <p className="tpl-preview-text">{previewText || '(Teks masih kosong)'}</p>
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
            Tips sintaks dinamis: ketik <code>{'{#nama-channel}'}</code> atau <code>{'{#ID_CHANNEL}'}</code> untuk mention channel mana saja, <code>{'{cat:Nama Category}'}</code> untuk category, dan <code>{'{@NamaRole}'}</code> untuk role.
          </div>
        </div>
      )}
    </div>
  );
}
