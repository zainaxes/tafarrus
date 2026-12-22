/**
 * 1-Tap "Save for Offline" button with exact tabular-nums file size & muted offline-check icon.
 */

import React, { useEffect, useState } from 'react';
import { Check, Download, Loader2 } from 'lucide-react';
import { formatBytesCompact, offlineShield, type PrecacheTarget } from './OfflineShield';

interface SaveForOfflineButtonProps {
  target: PrecacheTarget;
  estimatedBytes?: number;
  compact?: boolean;
  onSaved?: (bytes: number) => void;
}

export const SaveForOfflineButton: React.FC<SaveForOfflineButtonProps> = ({
  target,
  estimatedBytes,
  compact = false,
  onSaved,
}) => {
  const [cachedMeta, setCachedMeta] = useState(() => offlineShield.getItem(target.id));
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    return offlineShield.subscribe((snap) => {
      setCachedMeta(snap.items[target.id] || null);
    });
  }, [target.id]);

  const handlePress = async () => {
    if (busy) return;
    setBusy(true);
    try {
      if (cachedMeta) {
        await offlineShield.removeAsset(target.id);
      } else {
        const res = await offlineShield.saveAssetForOffline(target);
        if (res.ok) onSaved?.(res.bytes);
      }
    } finally {
      setBusy(false);
    }
  };

  const sizeLabel = cachedMeta
    ? formatBytesCompact(cachedMeta.bytes)
    : typeof estimatedBytes === 'number' && estimatedBytes > 0
    ? formatBytesCompact(estimatedBytes)
    : null;

  return (
    <button
      type="button"
      onClick={() => void handlePress()}
      aria-pressed={Boolean(cachedMeta)}
      data-testid="save-for-offline-btn"
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        minHeight: compact ? 32 : 38,
        padding: compact ? '0 10px' : '0 12px',
        borderRadius: 9999,
        border: '1px solid rgba(255,255,255,0.08)',
        backgroundColor: '#1C1D20',
        color: cachedMeta ? '#8E9696' : '#E5E5E7',
        fontSize: 12,
        fontWeight: 500,
        fontVariantNumeric: 'tabular-nums',
        cursor: busy ? 'wait' : 'pointer',
        whiteSpace: 'nowrap',
      }}
    >
      {busy ? (
        <Loader2 size={14} className="taffarus-spin" aria-hidden="true" />
      ) : cachedMeta ? (
        <Check size={14} color="#348888" aria-hidden="true" />
      ) : (
        <Download size={14} aria-hidden="true" />
      )}
      <span>{cachedMeta ? 'Saved offline' : 'Save for Offline'}</span>
      {sizeLabel ? <span style={{ color: '#8E9696' }}>{sizeLabel}</span> : null}
    </button>
  );
};
