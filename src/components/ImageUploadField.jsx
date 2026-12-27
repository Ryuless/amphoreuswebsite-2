import { useId, useRef, useState } from 'react';
import { AlertCircle, Check, Clipboard, Copy, FileText, Image as ImageIcon, Link2, Trash2, UploadCloud } from 'lucide-react';
import {
  convertImageFileToDbText,
  formatByteSize,
  isDataImageUrl,
  normalizeImageLinkInput,
} from '../utils/mediaUploadHelpers';
import CustomSelect from './CustomSelect';

const SOURCE_OPTIONS = [
  {
    value: 'link',
    label: 'Link Gambar (Semua URL)',
    hint: 'Imgur, Discord CDN, Google Drive, Dropbox, GitHub, WebP/PNG/GIF/JPG, dll.',
  },
  {
    value: 'upload',
    label: 'Upload / Drag & Drop File',
    hint: 'Otomatis convert menjadi file teks (Data URL Base64) untuk disimpan di database',
  },
];

export default function ImageUploadField({
  id,
  label = 'Gambar',
  value = '',
  onChange,
  required = false,
  helperText = '',
}) {
  const autoId = useId();
  const fieldId = id || `media-field-${autoId}`;
  const fileInputRef = useRef(null);

  const [mode, setMode] = useState(() => (isDataImageUrl(value) ? 'upload' : 'link'));
  const [dragging, setDragging] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [fileMeta, setFileMeta] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [brokenUrl, setBrokenUrl] = useState('');
  const [rawTextUrl, setRawTextUrl] = useState('');
  const [copiedText, setCopiedText] = useState(false);

  const cleanValue = String(value || '').trim();
  const isDbText = isDataImageUrl(cleanValue);
  const previewBroken = Boolean(cleanValue && brokenUrl === cleanValue);
  const showRawText = Boolean(cleanValue && rawTextUrl === cleanValue);
  const activeFileMeta = fileMeta && fileMeta.dataUrl === cleanValue ? fileMeta : null;

  const handleSelectedFile = async (file) => {
    if (!file) return;
    setProcessing(true);
    setErrorMsg('');
    setBrokenUrl('');
    try {
      const converted = await convertImageFileToDbText(file);
      setMode('upload');
      setFileMeta(converted);
      onChange(converted.dataUrl);
    } catch (err) {
      setErrorMsg(err?.message || 'Gagal memproses file gambar.');
    } finally {
      setProcessing(false);
    }
  };

  const handleModeSwitch = (nextMode) => {
    setMode(nextMode);
    setErrorMsg('');
  };

  const handleLinkChange = (raw) => {
    setErrorMsg('');
    setBrokenUrl('');
    setFileMeta(null);
    onChange(raw);
  };

  const handleLinkBlur = () => {
    if (!cleanValue) return;
    const normalized = normalizeImageLinkInput(cleanValue);
    if (normalized !== cleanValue) {
      onChange(normalized);
    }
  };

  const handlePasteInZone = async (e) => {
    const items = Array.from(e.clipboardData?.items || []);
    const imageItem = items.find((item) => item.type.startsWith('image/'));
    if (imageItem) {
      e.preventDefault();
      const file = imageItem.getAsFile();
      if (file) await handleSelectedFile(file);
      return;
    }
    const text = e.clipboardData?.getData('text/plain');
    if (text && mode === 'upload') {
      const normalized = normalizeImageLinkInput(text);
      if (normalized) {
        setErrorMsg('');
        onChange(normalized);
      }
    }
  };

  const handlePasteClipboardBtn = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text && text.trim()) {
        const normalized = normalizeImageLinkInput(text);
        setErrorMsg('');
        setBrokenUrl('');
        setFileMeta(null);
        setMode(isDataImageUrl(normalized) ? 'upload' : 'link');
        onChange(normalized);
      }
    } catch {
      setErrorMsg('Izin clipboard ditolak browser. Tempel langsung dengan Ctrl+V.');
    }
  };

  const handleCopyDbText = async () => {
    if (!cleanValue) return;
    try {
      await navigator.clipboard.writeText(cleanValue);
      setCopiedText(true);
      setTimeout(() => setCopiedText(false), 1600);
    } catch {
      setErrorMsg('Gagal menyalin teks.');
    }
  };

  const clearImage = () => {
    setFileMeta(null);
    setErrorMsg('');
    setBrokenUrl('');
    setRawTextUrl('');
    if (fileInputRef.current) fileInputRef.current.value = '';
    onChange('');
  };

  return (
    <div
      className="media-upload-field"
      onDragOver={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!dragging) setDragging(true);
      }}
      onDragLeave={(e) => {
        e.preventDefault();
        if (!e.currentTarget.contains(e.relatedTarget)) {
          setDragging(false);
        }
      }}
      onDrop={async (e) => {
        e.preventDefault();
        e.stopPropagation();
        setDragging(false);
        const file = e.dataTransfer?.files?.[0];
        if (file) {
          await handleSelectedFile(file);
        } else {
          const droppedUrl = e.dataTransfer?.getData('text/uri-list') || e.dataTransfer?.getData('text/plain');
          if (droppedUrl) {
            setMode('link');
            onChange(normalizeImageLinkInput(droppedUrl));
          }
        }
      }}
    >
      <div className="media-upload-header">
        <div style={{ minWidth: 0 }}>
          <label className="field-label" htmlFor={`${fieldId}-input`}>
            {label} {required && <span style={{ color: 'var(--accent-terracotta)' }}>*</span>}
          </label>
          <p className="media-upload-sub mono">
            {helperText || 'Link gambar / Upload / Drag & Drop (otomatis terhapus 30 hari)'}
          </p>
        </div>

        <div className="media-mode-select">
          <CustomSelect
            id={`${fieldId}-mode`}
            value={mode}
            onChange={handleModeSwitch}
            options={SOURCE_OPTIONS}
          />
        </div>
      </div>

      {mode === 'link' ? (
        <div className="media-link-box">
          <div className="media-link-input-wrap">
            <Link2 size={15} className="media-link-icon" aria-hidden="true" />
            <input
              id={`${fieldId}-input`}
              type="text"
              required={required && !cleanValue}
              className="field-line media-link-input"
              value={isDbText ? '' : value}
              onChange={(e) => handleLinkChange(e.target.value)}
              onBlur={handleLinkBlur}
              onPaste={handlePasteInZone}
              placeholder={
                isDbText
                  ? 'Sudah terisi file teks DB — tempel link URL baru untuk mengganti'
                  : 'Tempel link gambar (https://..., Imgur, Discord CDN, GDrive, Dropbox, Markdown, data:image/...)'
              }
            />
            <button
              type="button"
              className="media-inline-btn mono"
              onClick={handlePasteClipboardBtn}
              title="Tempel link dari clipboard"
            >
              <Clipboard size={12} aria-hidden="true" />
              <span>Tempel</span>
            </button>
          </div>
          <div className="media-drop-hint mono">
            Mendukung berbagai link gambar langsung, share link Google Drive / Dropbox / GitHub, maupun Drag &amp; Drop file langsung ke kotak ini.
          </div>
        </div>
      ) : (
        <div
          id={`${fieldId}-input`}
          role="button"
          tabIndex={0}
          className={`media-dropzone ${dragging ? 'is-dragging' : ''} ${processing ? 'is-processing' : ''}`}
          onClick={() => !processing && fileInputRef.current?.click()}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              if (!processing) fileInputRef.current?.click();
            }
          }}
          onPaste={handlePasteInZone}
          aria-label="Upload atau seret file gambar ke sini"
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="sr-only-file"
            tabIndex={-1}
            onChange={(e) => {
              const picked = e.target.files?.[0];
              if (picked) void handleSelectedFile(picked);
            }}
          />
          {/* Focusable validation anchor so required checks fail with clear inline message */}
          {required && (
            <input
              type="text"
              required
              value={cleanValue}
              onChange={() => {}}
              onInvalid={(e) => {
                e.preventDefault();
                setErrorMsg('Gambar wajib diisi — tempel link gambar atau upload / drag & drop file.');
              }}
              aria-label={`${label} wajib diisi`}
              className="media-required-anchor"
            />
          )}
          <UploadCloud size={22} className="media-dropzone-icon" aria-hidden="true" />
          <div className="media-dropzone-copy">
            <strong>
              {processing
                ? 'Mengonversi gambar ke format teks database...'
                : dragging
                  ? 'Lepaskan gambar di sini'
                  : 'Klik untuk Upload, Drag & Drop file, atau Paste (Ctrl+V)'}
            </strong>
            <span className="mono">
              PNG, JPG, WebP, GIF, SVG, AVIF · Otomatis di-convert jadi teks Data URL untuk MongoDB
            </span>
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="media-error-line mono" role="alert">
          <AlertCircle size={13} aria-hidden="true" />
          <span>{errorMsg}</span>
        </div>
      )}

      {cleanValue && (
        <div className="media-preview-panel">
          <div className="media-preview-thumb-wrap">
            {!previewBroken ? (
              <img
                src={cleanValue}
                alt="Pratinjau gambar"
                referrerPolicy="no-referrer"
                onError={() => setBrokenUrl(cleanValue)}
                className="media-preview-thumb"
              />
            ) : (
              <div className="media-preview-broken mono">
                <ImageIcon size={18} aria-hidden="true" />
                <span>Preview Gagal</span>
              </div>
            )}
          </div>

          <div className="media-preview-info">
            <div className="media-preview-badges mono">
              <span className={`media-type-chip ${isDbText ? 'is-db' : 'is-link'}`}>
                {isDbText ? 'File Teks Database (Data URL)' : 'Link Gambar Eksternal'}
              </span>
              {activeFileMeta ? (
                <span style={{ color: 'var(--ink-secondary)' }}>
                  {activeFileMeta.fileName} ({formatByteSize(activeFileMeta.originalBytes)} → {formatByteSize(activeFileMeta.storedBytes)} teks)
                </span>
              ) : isDbText ? (
                <span style={{ color: 'var(--ink-secondary)' }}>
                  Ukuran teks tersimpan: {formatByteSize(cleanValue.length)}
                </span>
              ) : null}
            </div>

            {previewBroken && (
              <p className="media-broken-note">
                Browser gagal memuat gambar dari link ini. Pastikan tautan mengarah ke gambar publik atau gunakan Upload/Drop File.
              </p>
            )}

            <div className="media-preview-actions">
              <button
                type="button"
                className="media-inline-btn mono"
                onClick={() => setRawTextUrl((prev) => (prev === cleanValue ? '' : cleanValue))}
              >
                <FileText size={12} aria-hidden="true" />
                <span>{showRawText ? 'Sembunyikan Teks DB' : 'Lihat Teks / Link'}</span>
              </button>
              <button
                type="button"
                className="media-inline-btn mono"
                onClick={handleCopyDbText}
              >
                {copiedText ? <Check size={12} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}
                <span>{copiedText ? 'Tersalin' : 'Salin Teks'}</span>
              </button>
              <button
                type="button"
                className="media-inline-btn is-danger mono"
                onClick={clearImage}
              >
                <Trash2 size={12} aria-hidden="true" />
                <span>Hapus</span>
              </button>
            </div>

            {showRawText && (
              <textarea
                readOnly
                rows={2}
                className="media-raw-text mono"
                value={cleanValue}
                onFocus={(e) => e.target.select()}
                aria-label="Nilai teks atau link gambar yang disimpan ke database"
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
