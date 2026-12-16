import React, { useMemo, useState } from 'react';
import type { ContentFormat } from '../../../shared/telemetry';
import type { StudioOverviewPayload } from '../studioApi';
import {
  formatDeltaLabel,
  formatStudioCompact,
  formatStudioDuration,
  formatStudioHours,
  formatStudioInt,
  getTitleTypographyStyle,
  STUDIO_MOTION,
  type StudioPalette,
} from '../studioTheme';
import { StudioTimeSeriesChart } from '../components/StudioTimeSeriesChart';
import { RealtimePulsePanel } from '../components/RealtimePulsePanel';
import { LatestBenchmarkCard } from '../components/LatestBenchmarkCard';
import { MicroTooltip } from '../components/MicroTooltip';

type KpiTabKey = 'views' | 'watch_time' | 'followers' | 'impressions';

export interface OverviewPageProps {
  palette: StudioPalette;
  creatorId: string | null;
  data: StudioOverviewPayload | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onOpenTrackAnalytics: (trackId: string) => void;
  onSelectFormat?: (format: ContentFormat) => void;
}

const FORMAT_LABELS: Record<string, string> = {
  audio: 'Audio',
  video: 'Video',
  clip: 'Clips',
  book: 'Books',
  radio: 'Radio',
};

export const OverviewPage: React.FC<OverviewPageProps> = ({
  palette,
  creatorId,
  data,
  loading,
  error,
  onRetry,
  onOpenTrackAnalytics,
  onSelectFormat,
}) => {
  const [activeKpi, setActiveKpi] = useState<KpiTabKey>('views');

  const kpis = data?.kpis;
  const tabs = useMemo(() => {
    const views = kpis?.views ?? 0;
    const prevViews = kpis?.prev_views ?? 0;
    const watchSec = kpis?.watch_seconds ?? 0;
    const prevWatchSec = kpis?.prev_watch_seconds ?? 0;
    const followersNet = kpis?.followers_net ?? 0;
    const prevFollowersNet = kpis?.prev_followers_net ?? 0;
    const impressions = kpis?.impressions ?? 0;
    const ctrPct = kpis?.ctr_pct ?? 0;

    return [
      {
        key: 'views' as const,
        label: 'Views',
        tooltip: 'Qualified plays lasting at least 10 seconds or 3s clips.',
        primary: formatStudioCompact(views),
        title: `${formatStudioInt(views)} views`,
        delta: formatDeltaLabel(views, prevViews),
      },
      {
        key: 'watch_time' as const,
        label: 'Watch time (hrs)',
        tooltip: 'Total listening and viewing hours accumulated across all surfaces.',
        primary: formatStudioHours(watchSec),
        title: `${formatStudioHours(watchSec)} hours`,
        delta: formatDeltaLabel(watchSec, prevWatchSec),
      },
      {
        key: 'followers' as const,
        label: 'Followers',
        tooltip: 'Net follower change in the selected date range.',
        primary: `${followersNet >= 0 ? '+' : ''}${formatStudioInt(followersNet)}`,
        title: `${formatStudioInt(kpis?.followers_total ?? 0)} total followers`,
        delta: formatDeltaLabel(followersNet, prevFollowersNet),
      },
      {
        key: 'impressions' as const,
        label: 'Impressions / CTR',
        tooltip: 'Cover views in feeds and percentage clicked to play.',
        primary: formatStudioCompact(impressions),
        title: `${formatStudioInt(impressions)} impressions`,
        subLabel: `${ctrPct.toFixed(1)}% CTR`,
      },
    ];
  }, [kpis]);

  const secondaryMetrics = useMemo(
    () => [
      {
        label: 'Unique listeners',
        value: formatStudioCompact(kpis?.unique_listeners ?? 0),
        tooltip: 'Distinct listeners who started at least one playback session.',
      },
      {
        label: 'Streams / listener',
        value: (kpis?.streams_per_listener ?? 0).toFixed(2),
        tooltip: 'Average qualified plays per unique listener.',
      },
      {
        label: 'Avg. duration',
        value: formatStudioDuration(kpis?.avg_view_duration_sec ?? 0),
        tooltip: 'Mean watch time per qualified view.',
      },
      {
        label: 'Completion rate',
        value: `${(kpis?.completion_rate_pct ?? 0).toFixed(1)}%`,
        tooltip: 'Share of views reaching 90% or more of track length.',
      },
      {
        label: 'Early skip rate',
        value: `${(kpis?.early_skip_rate_pct ?? 0).toFixed(1)}%`,
        tooltip: 'Share of starts skipped before 30 seconds.',
      },
    ],
    [kpis]
  );

  const chartPoints = useMemo(() => {
    const cur = data?.daily_series ?? [];
    const prev = data?.prev_daily_series ?? [];
    return cur.map((pt, idx) => {
      const prevPt = prev[idx];
      if (activeKpi === 'watch_time') {
        return {
          date: pt.date,
          current: Number((pt.watch_seconds / 3600).toFixed(2)),
          previous: prevPt ? Number((prevPt.watch_seconds / 3600).toFixed(2)) : undefined,
        };
      }
      if (activeKpi === 'followers') {
        return {
          date: pt.date,
          current: pt.followers_gained,
          previous: prevPt?.followers_gained,
        };
      }
      if (activeKpi === 'impressions') {
        return {
          date: pt.date,
          current: pt.impressions,
          previous: prevPt?.impressions,
        };
      }
      return {
        date: pt.date,
        current: pt.views,
        previous: prevPt?.views,
      };
    });
  }, [data, activeKpi]);

  const activeTabLabel =
    activeKpi === 'watch_time'
      ? 'Watch time (hrs)'
      : activeKpi === 'followers'
      ? 'Followers'
      : activeKpi === 'impressions'
      ? 'Impressions'
      : 'Views';

  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
        gap: 16,
        alignItems: 'start',
      }}
    >
      {/* LEFT COLUMN (Primary Performance) */}
      <div
        className="studio-overview-main"
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
          minWidth: 0,
        }}
      >
        {error ? (
          <div
            role="alert"
            style={{
              backgroundColor: palette.surface1,
              border: `1px solid ${palette.borderStrong}`,
              borderRadius: 8,
              padding: '12px 16px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              fontSize: 13,
              color: palette.negative,
            }}
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={onRetry}
              style={{
                height: 32,
                padding: '0 12px',
                borderRadius: 6,
                border: `1px solid ${palette.borderStrong}`,
                backgroundColor: palette.surface2,
                color: palette.textPrimary,
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Retry
            </button>
          </div>
        ) : null}

        {/* Selectable 4-Tab KPI Strip + Main Time-Series Chart */}
        <section
          aria-label="Channel performance"
          style={{
            backgroundColor: palette.surface1,
            border: `1px solid ${palette.border}`,
            borderRadius: 8,
            overflow: 'hidden',
          }}
        >
          <div
            role="tablist"
            aria-label="Primary metrics"
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
              borderBottom: `1px solid ${palette.border}`,
            }}
          >
            {tabs.map((tab, idx) => {
              const selected = activeKpi === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  title={tab.title}
                  onClick={() => setActiveKpi(tab.key)}
                  style={{
                    padding: '14px 16px',
                    border: 'none',
                    borderRight: idx < tabs.length - 1 ? `1px solid ${palette.border}` : 'none',
                    borderTop: selected ? `2px solid ${palette.accent}` : '2px solid transparent',
                    backgroundColor: selected ? palette.surface2 : 'transparent',
                    color: palette.textPrimary,
                    textAlign: 'left',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4,
                    transition: `background-color ${STUDIO_MOTION}`,
                  }}
                >
                  <span
                    style={{
                      fontSize: 12,
                      fontWeight: 500,
                      color: palette.textSecondary,
                      whiteSpace: 'nowrap',
                      display: 'inline-flex',
                      alignItems: 'center',
                    }}
                  >
                    {tab.label}
                    <MicroTooltip text={tab.tooltip} palette={palette} />
                  </span>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                    <span
                      style={{
                        fontSize: 22,
                        fontWeight: 700,
                        fontVariantNumeric: 'tabular-nums',
                        color: palette.textPrimary,
                      }}
                    >
                      {loading ? '—' : tab.primary}
                    </span>
                    {'subLabel' in tab && tab.subLabel ? (
                      <span
                        style={{
                          fontSize: 12,
                          fontWeight: 600,
                          color: palette.textSecondary,
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        {loading ? '' : tab.subLabel}
                      </span>
                    ) : tab.delta ? (
                      <span
                        style={{
                          fontSize: 12,
                          fontWeight: 600,
                          fontVariantNumeric: 'tabular-nums',
                          color:
                            tab.delta.direction === 'up'
                              ? palette.positive
                              : tab.delta.direction === 'down'
                              ? palette.negative
                              : palette.textMuted,
                        }}
                      >
                        {loading ? '' : tab.delta.text}
                      </span>
                    ) : null}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Secondary Spotify/YouTube Parity Metric Strip */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))',
              borderBottom: `1px solid ${palette.border}`,
              backgroundColor: palette.surface1,
            }}
          >
            {secondaryMetrics.map((m, idx) => (
              <div
                key={m.label}
                style={{
                  padding: '10px 14px',
                  borderRight: idx < secondaryMetrics.length - 1 ? `1px solid ${palette.border}` : 'none',
                }}
              >
                <div
                  style={{
                    fontSize: 11,
                    color: palette.textSecondary,
                    display: 'inline-flex',
                    alignItems: 'center',
                  }}
                >
                  {m.label}
                  <MicroTooltip text={m.tooltip} palette={palette} />
                </div>
                <div
                  style={{
                    fontSize: 15,
                    fontWeight: 600,
                    color: palette.textPrimary,
                    fontVariantNumeric: 'tabular-nums',
                    marginTop: 2,
                  }}
                >
                  {loading ? '—' : m.value}
                </div>
              </div>
            ))}
          </div>

          <div style={{ padding: '16px 16px 12px' }}>
            <StudioTimeSeriesChart
              points={chartPoints}
              palette={palette}
              valueLabel={activeTabLabel}
              formatValue={(v) =>
                activeKpi === 'watch_time' ? `${v.toFixed(1)} hrs` : formatStudioInt(v)
              }
              loading={loading}
              height={236}
            />
          </div>
        </section>

        {/* Format Comparison Strip (Audio | Video | Clips | Books | Radio) */}
        {(data?.format_summary?.length ?? 0) > 0 ? (
          <section
            aria-label="Performance by format"
            style={{
              backgroundColor: palette.surface1,
              border: `1px solid ${palette.border}`,
              borderRadius: 8,
              padding: 14,
            }}
          >
            <div style={{ fontSize: 13, fontWeight: 600, color: palette.textPrimary, marginBottom: 10 }}>
              Performance by format
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(125px, 1fr))', gap: 8 }}>
              {data!.format_summary!.map((fs) => (
                <button
                  key={fs.format}
                  type="button"
                  onClick={() => onSelectFormat?.(fs.format)}
                  style={{
                    textAlign: 'left',
                    padding: '10px 12px',
                    borderRadius: 6,
                    border: `1px solid ${palette.border}`,
                    backgroundColor: palette.surface2,
                    color: palette.textPrimary,
                    cursor: onSelectFormat ? 'pointer' : 'default',
                  }}
                >
                  <div style={{ fontSize: 11, color: palette.textSecondary, display: 'flex', justifyContent: 'space-between' }}>
                    <span>{FORMAT_LABELS[fs.format] || fs.format}</span>
                    <span style={{ fontVariantNumeric: 'tabular-nums' }}>{fs.items_count}</span>
                  </div>
                  <div style={{ fontSize: 16, fontWeight: 700, fontVariantNumeric: 'tabular-nums', marginTop: 4 }}>
                    {formatStudioCompact(fs.views)}
                  </div>
                  <div style={{ fontSize: 11, color: palette.textMuted, fontVariantNumeric: 'tabular-nums', marginTop: 2 }}>
                    {formatStudioHours(fs.watch_seconds)} hrs · {fs.ctr_pct.toFixed(1)}% CTR
                  </div>
                </button>
              ))}
            </div>
          </section>
        ) : null}

        {/* Top Tracks Table (Selected Period) */}
        <section
          aria-label="Top tracks"
          style={{
            backgroundColor: palette.surface1,
            border: `1px solid ${palette.border}`,
            borderRadius: 8,
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              padding: '12px 16px',
              borderBottom: `1px solid ${palette.border}`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <h2 style={{ margin: 0, fontSize: 14, fontWeight: 600, color: palette.textPrimary }}>
              Top content
            </h2>
            <span style={{ fontSize: 12, color: palette.textMuted, fontVariantNumeric: 'tabular-nums' }}>
              {data?.top_tracks?.length ?? 0} items
            </span>
          </div>

          <div style={{ overflowX: 'auto' }}>
            <table
              style={{
                width: '100%',
                borderCollapse: 'collapse',
                fontSize: 13,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              <thead>
                <tr style={{ borderBottom: `1px solid ${palette.border}`, color: palette.textSecondary, fontSize: 12 }}>
                  <th style={{ textAlign: 'left', padding: '10px 16px', fontWeight: 500 }}>Content</th>
                  <th style={{ textAlign: 'right', padding: '10px 12px', fontWeight: 500 }}>Views</th>
                  <th style={{ textAlign: 'right', padding: '10px 12px', fontWeight: 500 }}>Watch time</th>
                  <th style={{ textAlign: 'right', padding: '10px 12px', fontWeight: 500 }}>Retention</th>
                  <th style={{ textAlign: 'right', padding: '10px 12px', fontWeight: 500 }}>Complete</th>
                  <th style={{ textAlign: 'right', padding: '10px 12px', fontWeight: 500 }}>Likes</th>
                  <th style={{ textAlign: 'right', padding: '10px 16px', fontWeight: 500 }}>Saves</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  [0, 1, 2, 3].map((row) => (
                    <tr key={row} style={{ borderBottom: `1px solid ${palette.border}` }}>
                      <td colSpan={7} style={{ padding: '12px 16px' }}>
                        <div style={{ height: 18, backgroundColor: palette.surface2, borderRadius: 4 }} />
                      </td>
                    </tr>
                  ))
                ) : (data?.top_tracks?.length ?? 0) === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ padding: '24px 16px', textAlign: 'center', color: palette.textMuted }}>
                      No track activity in this period
                    </td>
                  </tr>
                ) : (
                  data!.top_tracks.map((track) => (
                    <tr
                      key={track.id}
                      onClick={() => onOpenTrackAnalytics(track.id)}
                      style={{
                        borderBottom: `1px solid ${palette.border}`,
                        cursor: 'pointer',
                        transition: `background-color ${STUDIO_MOTION}`,
                      }}
                    >
                      <td style={{ padding: '10px 16px', maxWidth: 300 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          {track.cover_url ? (
                            <img
                              src={track.cover_url}
                              alt=""
                              referrerPolicy="no-referrer"
                              style={{
                                width: 34,
                                height: 34,
                                borderRadius: 4,
                                objectFit: 'cover',
                                flexShrink: 0,
                                backgroundColor: palette.surface2,
                              }}
                            />
                          ) : (
                            <div
                              style={{
                                width: 34,
                                height: 34,
                                borderRadius: 4,
                                backgroundColor: palette.surface2,
                                border: `1px solid ${palette.border}`,
                                flexShrink: 0,
                              }}
                            />
                          )}
                          <div style={{ minWidth: 0 }}>
                            <div
                              dir="auto"
                              style={{
                                color: palette.textPrimary,
                                fontWeight: 500,
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                                ...getTitleTypographyStyle(track.title),
                              }}
                            >
                              {track.title}
                            </div>
                            <div style={{ fontSize: 11, color: palette.textMuted }}>
                              {FORMAT_LABELS[track.content_format || 'audio'] || 'Audio'}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td style={{ textAlign: 'right', padding: '10px 12px', color: palette.textPrimary }}>
                        {formatStudioInt(track.views)}
                      </td>
                      <td style={{ textAlign: 'right', padding: '10px 12px', color: palette.textSecondary }}>
                        {formatStudioHours(track.watch_seconds)} hrs
                      </td>
                      <td style={{ textAlign: 'right', padding: '10px 12px', color: palette.textSecondary }}>
                        {track.avg_retention_pct.toFixed(1)}%
                      </td>
                      <td style={{ textAlign: 'right', padding: '10px 12px', color: palette.textSecondary }}>
                        {(track.completion_rate_pct ?? 0).toFixed(1)}%
                      </td>
                      <td style={{ textAlign: 'right', padding: '10px 12px', color: palette.textSecondary }}>
                        {formatStudioInt(track.likes)}
                      </td>
                      <td style={{ textAlign: 'right', padding: '10px 16px', color: palette.textSecondary }}>
                        {formatStudioInt(track.saves)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* RIGHT COLUMN — Live Realtime Pulse + Latest 1-of-10 Benchmark */}
      <div className="studio-overview-rail" style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 16 }}>
        <RealtimePulsePanel
          palette={palette}
          creatorId={creatorId}
          concurrentNow={data?.realtime?.concurrent_now ?? 0}
          followersTotal={data?.realtime?.followers_total ?? data?.kpis?.followers_total}
          topSource={data?.realtime?.top_source}
          topCountries={data?.realtime?.top_countries ?? []}
          last60m={data?.realtime?.last_60m ?? []}
          last48h={data?.realtime?.last_48h ?? []}
          topLiveTracks={data?.realtime?.top_live_tracks ?? []}
          loading={loading}
          onSelectTrack={onOpenTrackAnalytics}
        />

        <LatestBenchmarkCard
          benchmark={data?.latest_benchmark}
          palette={palette}
          loading={loading}
          onSelectTrack={onOpenTrackAnalytics}
        />
      </div>
    </div>
  );
};
