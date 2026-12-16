import React, { useEffect, useMemo, useState } from 'react';
import { REALTIME_CHANNELS } from '../../../shared/telemetry';
import { creatorSupabase } from '../../services/creatorService';
import type { StudioRealtimeBucket } from '../studioApi';
import {
  containsRtlScript,
  formatStudioInt,
  getTitleTypographyStyle,
  STUDIO_MOTION,
  type StudioPalette,
} from '../studioTheme';

export interface RealtimePulsePanelProps {
  palette: StudioPalette;
  creatorId?: string | null;
  trackId?: string | null;
  concurrentNow: number;
  followersTotal?: number;
  topSource?: string;
  topCountries?: Array<{ country_code: string; listeners: number }>;
  last60m: StudioRealtimeBucket[];
  last48h: StudioRealtimeBucket[];
  topLiveTracks?: Array<{
    track_id: string;
    title: string;
    cover_url: string | null;
    views_60m: number;
    views_48h: number;
  }>;
  loading?: boolean;
  onSelectTrack?: (trackId: string) => void;
}

/**
 * YouTube Studio Signature Realtime Pulse Panel (v2)
 *  - Header: `Realtime` + `#348888` live pulse dot + `Updating live`
 *  - Live Followers Ticker (WebSocket-synced on `creator_profiles`)
 *  - Concurrent Now active listeners count (`last_heartbeat_at > 90s`)
 *  - Segmented Toggle: `48 hours` (48 hourly bars) | `60 minutes` (60 per-minute bars)
 *  - Live Top Source & Live Top Countries right now
 *  - Zero polling intervals — strictly Supabase Realtime postgres_changes.
 */
export const RealtimePulsePanel: React.FC<RealtimePulsePanelProps> = React.memo(
  function RealtimePulsePanel({
    palette,
    creatorId,
    trackId,
    concurrentNow,
    followersTotal,
    topSource,
    topCountries = [],
    last60m,
    last48h,
    topLiveTracks = [],
    loading = false,
    onSelectTrack,
  }) {
    const [windowMode, setWindowMode] = useState<'48h' | '60m'>('48h');
    const [hoverIndex, setHoverIndex] = useState<number | null>(null);
    const [live60mDelta, setLive60mDelta] = useState<number>(0);
    const [live48hDelta, setLive48hDelta] = useState<number>(0);
    const [liveConcurrentBump, setLiveConcurrentBump] = useState<number>(0);
    const [liveFollowersCount, setLiveFollowersCount] = useState<number | null>(null);
    const [trackLiveBumps, setTrackLiveBumps] = useState<Record<string, number>>({});

    useEffect(() => {
      setLive60mDelta(0);
      setLive48hDelta(0);
      setLiveConcurrentBump(0);
      setTrackLiveBumps({});
      setLiveFollowersCount(null);
    }, [last60m, last48h, concurrentNow, followersTotal]);

    // Supabase Realtime subscription on `track_metrics_minutely` + `creator_profiles` (zero polling)
    useEffect(() => {
      const scopeId = trackId || creatorId;
      if (!scopeId) return;

      const channelName = creatorId
        ? REALTIME_CHANNELS.studioRealtime(creatorId)
        : `studio:realtime:track:${scopeId}`;

      const filter = trackId ? `track_id=eq.${trackId}` : undefined;
      let ch = creatorSupabase
        .channel(channelName)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'track_metrics_minutely',
            ...(filter ? { filter } : {}),
          },
          (payload: any) => {
            const row = payload?.new;
            const prev = payload?.old;
            if (!row) return;
            const viewDiff = Math.max(
              0,
              (Number(row.views) || 0) - (Number(prev?.views) || 0)
            );
            if (viewDiff > 0) {
              setLive60mDelta((n) => n + viewDiff);
              setLive48hDelta((n) => n + viewDiff);
              setLiveConcurrentBump((n) => Math.max(n, 1));
              if (row.track_id) {
                setTrackLiveBumps((map) => ({
                  ...map,
                  [row.track_id]: (map[row.track_id] || 0) + viewDiff,
                }));
              }
            }
          }
        );

      if (creatorId && !trackId) {
        ch = ch.on(
          'postgres_changes',
          {
            event: 'UPDATE',
            schema: 'public',
            table: 'creator_profiles',
            filter: `user_id=eq.${creatorId}`,
          },
          (payload: any) => {
            const nextFollowers = Number(payload?.new?.followers_count);
            if (Number.isFinite(nextFollowers) && nextFollowers >= 0) {
              setLiveFollowersCount(nextFollowers);
            }
          }
        );
      }

      ch.subscribe();

      return () => {
        void creatorSupabase.removeChannel(ch);
      };
    }, [creatorId, trackId]);

    const bars = useMemo(() => {
      const targetLen = windowMode === '60m' ? 60 : 48;
      const source = windowMode === '60m' ? last60m : last48h;
      const normalized: StudioRealtimeBucket[] = [];
      const now = Date.now();
      const stepMs = windowMode === '60m' ? 60_000 : 3_600_000;

      if (source.length >= targetLen) {
        for (const item of source.slice(-targetLen)) {
          normalized.push({ bucket: item.bucket, views: Math.max(0, Number(item.views) || 0) });
        }
      } else {
        const byBucket = new Map(source.map((s) => [s.bucket, Math.max(0, Number(s.views) || 0)]));
        for (let i = targetLen - 1; i >= 0; i -= 1) {
          const ts = new Date(now - i * stepMs);
          const iso =
            windowMode === '60m'
              ? ts.toISOString().slice(0, 16) + ':00Z'
              : ts.toISOString().slice(0, 13) + ':00:00Z';
          normalized.push({ bucket: iso, views: byBucket.get(iso) ?? 0 });
        }
      }

      if (normalized.length > 0) {
        const delta = windowMode === '60m' ? live60mDelta : live48hDelta;
        if (delta > 0) {
          const last = normalized[normalized.length - 1];
          normalized[normalized.length - 1] = { ...last, views: last.views + delta };
        }
      }
      return normalized;
    }, [windowMode, last60m, last48h, live60mDelta, live48hDelta]);

    const totalWindowViews = useMemo(
      () => bars.reduce((acc, b) => acc + b.views, 0),
      [bars]
    );
    const maxBarViews = useMemo(
      () => Math.max(1, ...bars.map((b) => b.views)),
      [bars]
    );
    const activeBar = hoverIndex !== null ? bars[hoverIndex] : null;
    const displayConcurrent = Math.max(0, concurrentNow + liveConcurrentBump);
    const displayFollowers = liveFollowersCount ?? followersTotal;

    return (
      <section
        aria-label="Realtime analytics"
        style={{
          backgroundColor: palette.surface1,
          border: `1px solid ${palette.border}`,
          borderRadius: 8,
          padding: 16,
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ fontSize: 14, fontWeight: 600, color: palette.textPrimary }}>
            Realtime
          </div>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: palette.textSecondary }}>
            <span
              aria-hidden="true"
              style={{
                width: 7,
                height: 7,
                borderRadius: '50%',
                backgroundColor: palette.accent,
                display: 'inline-block',
              }}
            />
            <span>Updating live</span>
          </div>
        </div>

        {/* Live Follower Ticker (channel overview only) */}
        {!trackId && displayFollowers !== undefined ? (
          <div
            style={{
              borderTop: `1px solid ${palette.border}`,
              paddingTop: 10,
              display: 'flex',
              alignItems: 'baseline',
              justifyContent: 'space-between',
            }}
          >
            <span style={{ fontSize: 12, color: palette.textSecondary }}>Followers</span>
            <span
              style={{
                fontSize: 20,
                fontWeight: 700,
                color: palette.textPrimary,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {loading ? '—' : formatStudioInt(displayFollowers)}
            </span>
          </div>
        ) : null}

        {/* Concurrent Now */}
        <div
          style={{
            borderTop: `1px solid ${palette.border}`,
            borderBottom: `1px solid ${palette.border}`,
            padding: '10px 0',
            display: 'flex',
            alignItems: 'baseline',
            justifyContent: 'space-between',
          }}
        >
          <span style={{ fontSize: 12, color: palette.textSecondary }}>Listening now</span>
          <span
            style={{
              fontSize: 22,
              fontWeight: 700,
              color: palette.textPrimary,
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {loading ? '—' : formatStudioInt(displayConcurrent)}
          </span>
        </div>

        {/* Window segmented toggle + total */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <div>
            <div
              style={{
                fontSize: 20,
                fontWeight: 700,
                color: palette.textPrimary,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {loading ? '—' : formatStudioInt(totalWindowViews)}
            </div>
            <div style={{ fontSize: 11, color: palette.textSecondary }}>
              Views · Last {windowMode === '48h' ? '48 hours' : '60 minutes'}
            </div>
          </div>

          <div
            role="tablist"
            aria-label="Realtime window"
            style={{
              display: 'inline-flex',
              backgroundColor: palette.surface2,
              border: `1px solid ${palette.border}`,
              borderRadius: 6,
              padding: 2,
            }}
          >
            {(
              [
                { key: '48h', label: '48h' },
                { key: '60m', label: '60m' },
              ] as const
            ).map((opt) => {
              const selected = windowMode === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => {
                    setWindowMode(opt.key);
                    setHoverIndex(null);
                  }}
                  style={{
                    height: 26,
                    padding: '0 10px',
                    borderRadius: 4,
                    border: 'none',
                    backgroundColor: selected ? palette.hover : 'transparent',
                    color: selected ? palette.textPrimary : palette.textSecondary,
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                    transition: `background-color ${STUDIO_MOTION}, color ${STUDIO_MOTION}`,
                  }}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Live Bar Chart */}
        <div style={{ position: 'relative' }}>
          <div
            style={{
              height: 92,
              display: 'flex',
              alignItems: 'flex-end',
              gap: 2,
              paddingTop: 10,
              borderBottom: `1px solid ${palette.border}`,
            }}
            onMouseLeave={() => setHoverIndex(null)}
          >
            {bars.map((b, idx) => {
              const pct = b.views > 0 ? Math.max(6, Math.round((b.views / maxBarViews) * 100)) : 2;
              const isHovered = hoverIndex === idx;
              const isRightmost = idx === bars.length - 1;
              return (
                <div
                  key={`${b.bucket}-${idx}`}
                  onMouseEnter={() => setHoverIndex(idx)}
                  style={{
                    flex: 1,
                    height: '100%',
                    display: 'flex',
                    alignItems: 'flex-end',
                    cursor: 'crosshair',
                  }}
                >
                  <div
                    style={{
                      width: '100%',
                      height: `${pct}%`,
                      backgroundColor:
                        b.views === 0
                          ? palette.surface2
                          : isHovered || isRightmost
                          ? palette.accent
                          : palette.textSecondary,
                      opacity: b.views === 0 ? 0.6 : isHovered || isRightmost ? 1 : 0.65,
                      borderTopLeftRadius: 1,
                      borderTopRightRadius: 1,
                      transition: `height ${STUDIO_MOTION}, background-color ${STUDIO_MOTION}`,
                    }}
                  />
                </div>
              );
            })}
          </div>

          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              marginTop: 5,
              fontSize: 11,
              color: palette.textMuted,
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            <span>{windowMode === '48h' ? '-48h' : '-60m'}</span>
            <span>
              {activeBar
                ? `${activeBar.bucket.slice(11, 16)} UTC · ${formatStudioInt(activeBar.views)} views`
                : 'Now'}
            </span>
          </div>
        </div>

        {/* Live Top Source & Live Top Countries */}
        {!trackId && (topSource || topCountries.length > 0) ? (
          <div
            style={{
              borderTop: `1px solid ${palette.border}`,
              paddingTop: 10,
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
            }}
          >
            {topSource ? (
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                <span style={{ color: palette.textSecondary }}>Top live source</span>
                <span style={{ color: palette.textPrimary, fontWeight: 500, textTransform: 'capitalize' }}>
                  {topSource.replace(/_/g, ' ')}
                </span>
              </div>
            ) : null}
            {topCountries.length > 0 ? (
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, gap: 8 }}>
                <span style={{ color: palette.textSecondary }}>Top live countries</span>
                <span
                  style={{
                    color: palette.textPrimary,
                    fontWeight: 500,
                    fontVariantNumeric: 'tabular-nums',
                    textAlign: 'right',
                  }}
                >
                  {topCountries
                    .slice(0, 3)
                    .map((c) => `${c.country_code} (${formatStudioInt(c.listeners)})`)
                    .join(' · ')}
                </span>
              </div>
            ) : null}
          </div>
        ) : null}

        {/* Live Top Content (only on channel Overview) */}
        {!trackId && topLiveTracks.length > 0 ? (
          <div style={{ borderTop: `1px solid ${palette.border}`, paddingTop: 12 }}>
            <div style={{ fontSize: 12, fontWeight: 600, color: palette.textSecondary, marginBottom: 8 }}>
              Top content ({windowMode})
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {topLiveTracks.slice(0, 5).map((item) => {
                const liveCount =
                  (windowMode === '60m' ? item.views_60m : item.views_48h) +
                  (trackLiveBumps[item.track_id] || 0);
                return (
                  <button
                    key={item.track_id}
                    type="button"
                    onClick={() => onSelectTrack?.(item.track_id)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      padding: '6px 6px',
                      borderRadius: 6,
                      border: 'none',
                      backgroundColor: 'transparent',
                      color: palette.textPrimary,
                      cursor: onSelectTrack ? 'pointer' : 'default',
                      textAlign: 'left',
                    }}
                  >
                    <span
                      dir="auto"
                      style={{
                        fontSize: 12,
                        fontWeight: 500,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: containsRtlScript(item.title) ? 'normal' : 'nowrap',
                        flex: 1,
                        ...getTitleTypographyStyle(item.title),
                      }}
                    >
                      {item.title}
                    </span>
                    <span
                      style={{
                        fontSize: 12,
                        fontWeight: 600,
                        color: palette.textSecondary,
                        fontVariantNumeric: 'tabular-nums',
                        flexShrink: 0,
                      }}
                    >
                      {formatStudioInt(liveCount)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}
      </section>
    );
  }
);
