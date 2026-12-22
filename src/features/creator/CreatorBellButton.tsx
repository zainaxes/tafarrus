/**
 * 3-State Creator Bell Button (`All | Important | Off`)
 * Persists locally + syncs to YugabyteDB `public.user_creator_bells` via `notificationEngine`.
 */

import React, { useEffect, useRef, useState } from 'react';
import { Bell, BellOff, Check } from 'lucide-react';
import { notificationEngine } from '../notifications/NotificationEngine';
import type { CreatorBellMode } from '../notifications/types';
import './creatorArchive.css';

const BELL_STORAGE_PREFIX = 'taffarus_creator_bell_';

const BELL_OPTIONS: ReadonlyArray<{ mode: CreatorBellMode; label: string }> = [
  { mode: 'all', label: 'All uploads' },
  { mode: 'important', label: 'Important only' },
  { mode: 'off', label: 'Off' },
];

export function readCreatorBellLocal(creatorId: string): CreatorBellMode {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const val = window.localStorage.getItem(`${BELL_STORAGE_PREFIX}${creatorId}`);
      if (val === 'all' || val === 'important' || val === 'off') return val;
    }
  } catch {
    // ignore storage errors
  }
  return 'important';
}

interface CreatorBellButtonProps {
  creatorId: string;
  creatorName?: string;
  onChange?: (mode: CreatorBellMode) => void;
}

export const CreatorBellButton: React.FC<CreatorBellButtonProps> = ({
  creatorId,
  creatorName,
  onChange,
}) => {
  const [mode, setMode] = useState<CreatorBellMode>(() => readCreatorBellLocal(creatorId));
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setMode(readCreatorBellLocal(creatorId));
  }, [creatorId]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const handleSelect = async (next: CreatorBellMode) => {
    setMode(next);
    setOpen(false);
    try {
      window.localStorage.setItem(`${BELL_STORAGE_PREFIX}${creatorId}`, next);
    } catch {
      // ignore quota errors
    }
    try {
      await notificationEngine.setCreatorBellMode(creatorId, next);
    } catch {
      // Offline / guest: local preference already persisted cleanly
    }
    onChange?.(next);
  };

  const label = mode === 'all' ? 'All' : mode === 'off' ? 'Muted' : 'Important';

  return (
    <div className="tcreator-bell-wrap" ref={wrapRef}>
      <button
        type="button"
        data-testid="creator-bell-btn"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Notifications for ${creatorName || 'creator'}: ${label}`}
        className="tcreator-action-pill"
        onClick={() => setOpen((v) => !v)}
        style={{
          borderColor: mode !== 'off' ? 'rgba(52,136,136,0.45)' : undefined,
        }}
      >
        {mode === 'off' ? (
          <BellOff size={14} color="#8E9696" aria-hidden="true" />
        ) : (
          <Bell size={14} color="#348888" aria-hidden="true" />
        )}
        <span>{label}</span>
      </button>

      {open ? (
        <div role="menu" aria-label="Creator notification mode" className="tcreator-bell-menu">
          {BELL_OPTIONS.map((opt) => (
            <button
              key={opt.mode}
              type="button"
              role="menuitemradio"
              aria-checked={mode === opt.mode}
              data-testid={`creator-bell-opt-${opt.mode}`}
              className="tcreator-bell-opt"
              onClick={() => void handleSelect(opt.mode)}
            >
              <span>{opt.label}</span>
              {mode === opt.mode ? <Check size={14} color="#348888" aria-hidden="true" /> : null}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
};
