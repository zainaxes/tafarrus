/**
 * Taffarus Universal Vault — Backup Export & Validated Import Modal
 *
 * Supports:
 *  - 1-click `.taffarus.json` export (Web/Tauri download, Android share sheet)
 *  - File picker + Drag-and-Drop import (<= 10 MB, SHA-256 checksum verified)
 *  - Import Preview Card with tabular-nums counts & export date
 *  - Merge (default) vs Replace radio choices
 *  - Calm monochrome matte aesthetic (#0A0B0C / #141416 / #1C1D20 / #348888 focus)
 */

import React, { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import {
  Check,
  Download,
  FileJson,
  Upload,
  X,
} from 'lucide-react';
import { vaultStore } from './VaultStore';
import {
  exportVaultBackupToPlatform,
  formatBackupSummaryLine,
  INVALID_BACKUP_MESSAGE,
  validateAndParseVaultBackup,
  type VaultBackupValidationResult,
} from './VaultBackup';
import { useVaultStats } from './useVault';
import './universalVault.css';

export interface VaultBackupModalProps {
  visible: boolean;
  onClose: () => void;
  onToast?: (msg: string) => void;
  initialMode?: 'overview' | 'import';
}

export const VaultBackupModal: React.FC<VaultBackupModalProps> = ({
  visible,
  onClose,
  onToast,
}) => {
  const stats = useVaultStats();
  const [dragging, setDragging] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [preview, setPreview] = useState<Extract<VaultBackupValidationResult, { ok: true }> | null>(null);
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');
  const [selectedFileName, setSelectedFileName] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!visible) return;
    setErrorMsg(null);
    setPreview(null);
    setSelectedFileName(null);
    setImportMode('merge');
    setDragging(false);
  }, [visible]);

  useEffect(() => {
    if (!visible || Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [visible, onClose]);

  if (!visible || Platform.OS !== 'web') return null;

  const handleExport = async () => {
    if (exporting) return;
    setExporting(true);
    setErrorMsg(null);
    try {
      const res = await exportVaultBackupToPlatform(vaultStore);
      const count = res.summary.total_items;
      onToast?.(`Backup saved (${count} ${count === 1 ? 'item' : 'items'})`);
      onClose();
    } catch {
      setErrorMsg('Could not create backup file.');
    } finally {
      setExporting(false);
    }
  };

  const inspectFile = async (file: File) => {
    setErrorMsg(null);
    setPreview(null);
    setSelectedFileName(file.name);
    if (file.size > 10 * 1024 * 1024) {
      setErrorMsg('Backup file exceeds the 10 MB size limit.');
      return;
    }
    try {
      const text = await file.text();
      const result = await validateAndParseVaultBackup(text, file.size);
      if (!result.ok) {
        setErrorMsg(result.error || INVALID_BACKUP_MESSAGE);
        return;
      }
      setPreview(result);
    } catch {
      setErrorMsg(INVALID_BACKUP_MESSAGE);
    }
  };

  const handleCommitImport = async () => {
    if (!preview || importing) return;
    setImporting(true);
    setErrorMsg(null);
    try {
      const { totalActive } = await vaultStore.applyImport(preview.backup.payload, importMode);
      const restoredCount = preview.summary.total_items;
      onToast?.(
        importMode === 'replace'
          ? `Restored ${totalActive} ${totalActive === 1 ? 'item' : 'items'} to your library.`
          : `Restored ${restoredCount} ${restoredCount === 1 ? 'item' : 'items'} to your library.`
      );
      onClose();
    } catch {
      setErrorMsg('Could not restore this backup.');
    } finally {
      setImporting(false);
    }
  };

  const formatDate = (iso: string): string => {
    try {
      return new Date(iso).toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      });
    } catch {
      return iso.slice(0, 10);
    }
  };

  return (
    <div
      className="tvault-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Backup and restore"
      onClick={onClose}
    >
      <div className="tvault-modal-card" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 17, fontWeight: 600 }}>Backup &amp; restore</h2>
            <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--tv-ink-muted)', fontVariantNumeric: 'tabular-nums' }}>
              {formatBackupSummaryLine(stats)}
            </p>
          </div>
          <button
            type="button"
            className="tvault-icon-btn"
            aria-label="Close backup dialog"
            onClick={onClose}
          >
            <X size={16} />
          </button>
        </div>

        {/* Export Section */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            padding: '12px 14px',
            borderRadius: 10,
            backgroundColor: 'var(--tv-bg)',
            border: '1px solid var(--tv-border)',
          }}
        >
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 13.5, fontWeight: 600 }}>Export backup</div>
            <div style={{ fontSize: 12, color: 'var(--tv-ink-muted)', marginTop: 2 }}>
              Lightweight .taffarus.json with IDs, notes, positions &amp; collections
            </div>
          </div>
          <button
            type="button"
            className="tvault-btn"
            onClick={() => void handleExport()}
            disabled={exporting}
            data-testid="vault-export-btn"
          >
            <Download size={14} />
            <span>{exporting ? 'Saving…' : 'Export'}</span>
          </button>
        </div>

        {/* Import Dropzone or Preview */}
        {!preview ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <input
              ref={fileInputRef}
              type="file"
              accept=".taffarus.json,.json,application/json"
              style={{ display: 'none' }}
              data-testid="vault-import-input"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) void inspectFile(file);
              }}
            />
            <div
              className="tvault-dropzone"
              data-dragging={dragging ? 'true' : 'false'}
              role="button"
              tabIndex={0}
              onClick={() => fileInputRef.current?.click()}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                const file = e.dataTransfer.files?.[0];
                if (file) void inspectFile(file);
              }}
            >
              <Upload size={20} color="var(--tv-ink-muted)" />
              <div style={{ fontSize: 13.5, fontWeight: 500 }}>
                {selectedFileName ? selectedFileName : 'Import .taffarus.json backup'}
              </div>
              <div style={{ fontSize: 12, color: 'var(--tv-ink-muted)' }}>
                Click to choose a file or drag and drop here
              </div>
            </div>
          </div>
        ) : (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
              padding: 14,
              borderRadius: 10,
              border: '1px solid var(--tv-border)',
              backgroundColor: 'var(--tv-bg)',
            }}
            data-testid="vault-import-preview"
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                <FileJson size={16} color="var(--tv-teal)" />
                <span
                  style={{
                    fontSize: 13,
                    fontWeight: 600,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {selectedFileName || 'Backup preview'}
                </span>
              </div>
              <span style={{ fontSize: 11.5, color: 'var(--tv-ink-muted)', whiteSpace: 'nowrap' }}>
                {formatDate(preview.exportedAt)}
              </span>
            </div>

            <div
              style={{
                fontSize: 12.5,
                color: 'var(--tv-ink)',
                fontVariantNumeric: 'tabular-nums',
                padding: '8px 10px',
                borderRadius: 7,
                backgroundColor: 'var(--tv-surface)',
                border: '1px solid var(--tv-border)',
              }}
            >
              {formatBackupSummaryLine(preview.summary)}
            </div>

            {preview.droppedCount > 0 ? (
              <div style={{ fontSize: 11.5, color: 'var(--tv-ink-muted)', fontVariantNumeric: 'tabular-nums' }}>
                {preview.droppedCount} unsupported {preview.droppedCount === 1 ? 'entry' : 'entries'} skipped
              </div>
            ) : null}

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <label
                className="tvault-radio-row"
                data-selected={importMode === 'merge' ? 'true' : 'false'}
              >
                <input
                  type="radio"
                  name="vault-import-mode"
                  checked={importMode === 'merge'}
                  onChange={() => setImportMode('merge')}
                  style={{ accentColor: '#348888', marginTop: 2 }}
                />
                <div>
                  <div style={{ fontSize: 13, fontWeight: 500 }}>Merge with current library</div>
                  <div style={{ fontSize: 11.5, color: 'var(--tv-ink-muted)' }}>
                    Adds missing items and keeps everything already on this device
                  </div>
                </div>
              </label>

              <label
                className="tvault-radio-row"
                data-selected={importMode === 'replace' ? 'true' : 'false'}
              >
                <input
                  type="radio"
                  name="vault-import-mode"
                  checked={importMode === 'replace'}
                  onChange={() => setImportMode('replace')}
                  style={{ accentColor: '#348888', marginTop: 2 }}
                />
                <div>
                  <div style={{ fontSize: 13, fontWeight: 500 }}>Replace current library</div>
                  <div style={{ fontSize: 11.5, color: 'var(--tv-ink-muted)' }}>
                    Replaces items on this device with this backup
                  </div>
                </div>
              </label>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button
                type="button"
                className="tvault-btn"
                onClick={() => {
                  setPreview(null);
                  setSelectedFileName(null);
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="tvault-btn tvault-btn-primary"
                onClick={() => void handleCommitImport()}
                disabled={importing}
                data-testid="vault-import-confirm-btn"
              >
                <Check size={14} />
                <span>{importing ? 'Restoring…' : 'Restore'}</span>
              </button>
            </div>
          </div>
        )}

        {errorMsg ? (
          <div
            role="alert"
            data-testid="vault-backup-error"
            style={{
              fontSize: 12.5,
              color: 'var(--tv-ink)',
              padding: '8px 12px',
              borderRadius: 8,
              border: '1px solid var(--tv-border-strong)',
              backgroundColor: 'var(--tv-elevated)',
            }}
          >
            {errorMsg}
          </div>
        ) : null}
      </div>
    </div>
  );
};
