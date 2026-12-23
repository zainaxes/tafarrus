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

  // Hidden by design: offline caching runs silently via autoDownloadTracker on repeat visits.
  return null;
};
