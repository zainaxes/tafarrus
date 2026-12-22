import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { StudioDateRange } from '../../../shared/telemetry';
import type { StudioTrackSummary } from '../studioApi';
import { getTitleTypographyStyle, STUDIO_MOTION, type StudioPalette } from '../studioTheme';
import { SolarIcon, type SolarIconName } from '../../components/icons/SolarIcons';

export type StudioAnalyticsTab = 'overview' | 'content' | 'audience' | 'engagement' | 'advanced';

export interface StudioCommandPaletteProps {
  open: boolean;
  onClose: () => void;
  palette: StudioPalette;
  tracks: StudioTrackSummary[];
  onSelectAnalyticsTab: (tab: StudioAnalyticsTab) => void;
  onSelectTrack: (trackId: string) => void;
  onSelectRange: (range: StudioDateRange) => void;
  onExportCsv: () => void;
  onExportJson: () => void;
  onToggleTheme?: () => void;
}

interface CommandItem {
  id: string;
  group: string;
  label: string;
  icon: SolarIconName;
  keywords: string;
  action: () => void;
}

/**
 * Global Cmd/Ctrl+K Studio Command Palette — strictly monochrome, keyboard-first.
 */
export const StudioCommandPalette: React.FC<StudioCommandPaletteProps> = ({
  open,
  onClose,
  palette,
  tracks,
  onSelectAnalyticsTab,
  onSelectTrack,
  onSelectRange,
  onExportCsv,
  onExportJson,
  onToggleTheme,
}) => {
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIdx(0);
      setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [open]);

  const items = useMemo<CommandItem[]>(() => {
    const base: CommandItem[] = [
      { id: 'tab-overview', group: 'Analytics', label: 'Overview & Realtime', icon: 'widget', keywords: 'overview realtime kpi home', action: () => onSelectAnalyticsTab('overview') },
      { id: 'tab-content', group: 'Analytics', label: 'Content & Reach (Funnel, Clips, Search)', icon: 'chart-square', keywords: 'content reach funnel traffic clips search', action: () => onSelectAnalyticsTab('content') },
      { id: 'tab-audience', group: 'Analytics', label: 'Audience (Loyalty, Geo, Bell, Modes)', icon: 'users-group', keywords: 'audience geo cities loyalty bell heatmap', action: () => onSelectAnalyticsTab('audience') },
      { id: 'tab-engagement', group: 'Analytics', label: 'Engagement (Likes, Private Dislike %, Saves)', icon: 'heart', keywords: 'engagement likes dislikes saves shares', action: () => onSelectAnalyticsTab('engagement') },
      { id: 'tab-advanced', group: 'Analytics', label: 'Advanced Mode (Compare Tracks & Pivot)', icon: 'graph-up', keywords: 'advanced compare pivot overlay', action: () => onSelectAnalyticsTab('advanced') },
      { id: 'range-7d', group: 'Date Range', label: 'Last 7 days', icon: 'calendar', keywords: '7d week range', action: () => onSelectRange('7d') },
      { id: 'range-28d', group: 'Date Range', label: 'Last 28 days', icon: 'calendar', keywords: '28d month range', action: () => onSelectRange('28d') },
      { id: 'range-90d', group: 'Date Range', label: 'Last 90 days', icon: 'calendar', keywords: '90d quarter range', action: () => onSelectRange('90d') },
      { id: 'range-365d', group: 'Date Range', label: 'Last 365 days', icon: 'calendar', keywords: '365d year range', action: () => onSelectRange('365d') },
      { id: 'range-lifetime', group: 'Date Range', label: 'Lifetime', icon: 'calendar', keywords: 'lifetime all time range', action: () => onSelectRange('lifetime') },
      { id: 'export-csv', group: 'Export', label: 'Download UTF-8 BOM CSV', icon: 'export', keywords: 'export csv spreadsheet excel', action: onExportCsv },
      { id: 'export-json', group: 'Export', label: 'Download JSON snapshot', icon: 'export', keywords: 'export json raw', action: onExportJson },
    ];
    if (onToggleTheme) {
      base.push({
        id: 'toggle-theme',
        group: 'Preferences',
        label: 'Toggle Dark / Light theme',
        icon: palette.mode === 'dark' ? 'sun' : 'moon',
        keywords: 'theme dark light appearance',
        action: onToggleTheme,
      });
    }
    for (const tr of tracks.slice(0, 20)) {
      base.push({
        id: `track-${tr.id}`,
        group: 'Track Analytics',
        label: tr.title,
        icon: 'soundwave',
        keywords: `${tr.title} track analytics retention`,
        action: () => onSelectTrack(tr.id),
      });
    }
    return base;
  }, [tracks, palette.mode, onSelectAnalyticsTab, onSelectTrack, onSelectRange, onExportCsv, onExportJson, onToggleTheme]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items.slice(0, 14);
    return items
      .filter((it) => it.label.toLowerCase().includes(q) || it.keywords.toLowerCase().includes(q))
      .slice(0, 14);
  }, [items, query]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Studio command palette"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(0, 0, 0, 0.65)',
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'center',
        paddingTop: '12vh',
        zIndex: 1000,
        fontFamily: palette.fontSans,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 'min(560px, 92vw)',
          backgroundColor: palette.surface1,
          border: `1px solid ${palette.borderStrong}`,
          borderRadius: 12,
          overflow: 'hidden',
        }}
      >
        <div style={{ padding: '12px 16px', borderBottom: `1px solid ${palette.border}`, display: 'flex', alignItems: 'center', gap: 10 }}>
          <SolarIcon name="search" weight="LineDuotone" size={16} color={palette.textMuted} />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIdx(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                onClose();
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIdx((i) => Math.min(filtered.length - 1, i + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIdx((i) => Math.max(0, i - 1));
              } else if (e.key === 'Enter' && filtered[activeIdx]) {
                e.preventDefault();
                filtered[activeIdx].action();
                onClose();
              }
            }}
            placeholder="Jump to analytics view, track, range, or export..."
            style={{
              flex: 1,
              backgroundColor: 'transparent',
              border: 'none',
              outline: 'none',
              color: palette.textPrimary,
              fontSize: 13,
            }}
          />
          <span style={{ fontSize: 11, color: palette.textMuted }}>ESC</span>
        </div>

        <div style={{ maxHeight: 360, overflowY: 'auto', padding: 6 }}>
          {filtered.length === 0 ? (
            <div style={{ padding: 20, textAlign: 'center', fontSize: 12, color: palette.textMuted }}>
              No matching Studio commands
            </div>
          ) : (
            filtered.map((item, idx) => {
              const selected = idx === activeIdx;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setActiveIdx(idx)}
                  onClick={() => {
                    item.action();
                    onClose();
                  }}
                  style={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    padding: '9px 10px',
                    borderRadius: 8,
                    border: 'none',
                    backgroundColor: selected ? palette.hover : 'transparent',
                    color: palette.textPrimary,
                    cursor: 'pointer',
                    textAlign: 'left',
                    transition: `background-color ${STUDIO_MOTION}`,
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10, minWidth: 0, flex: 1 }}>
                    <SolarIcon
                      name={item.icon}
                      weight={selected ? 'BoldDuotone' : 'LineDuotone'}
                      size={16}
                      color={selected ? palette.textPrimary : palette.textSecondary}
                    />
                    <span
                      dir="auto"
                      style={{
                        fontSize: 13,
                        fontWeight: 500,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                        ...getTitleTypographyStyle(item.label),
                      }}
                    >
                      {item.label}
                    </span>
                  </span>
                  <span style={{ fontSize: 11, color: palette.textMuted, flexShrink: 0 }}>
                    {item.group}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
