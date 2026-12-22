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
import { SolarIcon, type SolarIconName } from '../../components/icons/SolarIcons';

type KpiTabKey = 'views' | 'watch_time' | 'followers' | 'impressions';

const FORMAT_ICONS: Record<string, SolarIconName> = {
  audio: 'music',
  video: 'videocam',
  clip: 'film',
  book: 'book',
  radio: 'radio',
};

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
    <div className="studio-overview-grid">
      {/* LEFT COLUMN (Primary Performance — open editorial canvas, zero nested boxes) */}
      <div
        className="studio-overview-main"
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 32,
          minWidth: 0,
        }}
      >
        {error ? (
          <div
            role="alert"
            style={{
              borderBottom: `1px solid ${palette.borderStrong}`,
              padding: '10px 0 14px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              fontSize: 13,
              color: palette.textPrimary,
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <SolarIcon name="danger-circle" weight="LineDuotone" size={16} color="currentColor" />
              {error}
            </span>
            <button
              type="button"
              onClick={onRetry}
              style={{
                height: 32,
                padding: '0 14px',
                borderRadius: 9999,
                border: `1px solid ${palette.borderStrong}`,
                backgroundColor: 'transparent',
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
        <section aria-label="Channel performance" style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div
            role="tablist"
            aria-label="Primary metrics"
            className="studio-kpi-grid"
            style={{
              borderBottom: `1px solid ${palette.border}`,
              gap: 0,
            }}
          >
            {tabs.map((tab) => {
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
                    padding: '4px 16px 16px 0',
                    border: 'none',
                    borderBottom: selected ? `2px solid ${palette.accent}` : '2px solid transparent',
                    backgroundColor: 'transparent',
                    color: palette.textPrimary,
                    textAlign: 'left',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                    minWidth: 0,
                    marginBottom: -1,
                    transition: `color ${STUDIO_MOTION}, border-color ${STUDIO_MOTION}`,
                  }}
                >
                  <span
                    style={{
                      fontSize: 12.5,
                      fontWeight: 500,
                      color: selected ? palette.textPrimary : palette.textSecondary,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      display: 'inline-flex',
                      alignItems: 'center',
                    }}
                  >
                    {tab.label}
                    <MicroTooltip text={tab.tooltip} palette={palette} />
                  </span>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
                    <span
                      style={{
                        fontSize: 28,
                        fontWeight: 700,
                        letterSpacing: '-0.03em',
                        fontVariantNumeric: 'tabular-nums',
                        color: selected ? palette.textPrimary : palette.textSecondary,
                        lineHeight: 1.15,
                      }}
                    >
                      {loading ? '—' : tab.primary}
                    </span>
                    {'subLabel' in tab && tab.subLabel ? (
                      <span
                        style={{
                          fontSize: 12,
                          fontWeight: 500,
                          color: palette.textMuted,
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        {loading ? '' : tab.subLabel}
                      </span>
                    ) : tab.delta ? (
                      <span
                        style={{
                          fontSize: 12,
                          fontWeight: 500,
                          fontVariantNumeric: 'tabular-nums',
                          color: palette.textMuted,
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

          <div style={{ paddingTop: 2 }}>
            <StudioTimeSeriesChart
              points={chartPoints}
              palette={palette}
              valueLabel={activeTabLabel}
              formatValue={(v) =>
                activeKpi === 'watch_time' ? `${v.toFixed(1)} hrs` : formatStudioInt(v)
              }
              loading={loading}
              height={240}
            />
          </div>

          {/* Quiet Secondary Metric Row (no boxes, single hairline) */}
          <div
            className="studio-secondary-grid"
            style={{
              paddingTop: 18,
              borderTop: `1px solid ${palette.border}`,
              gap: 16,
            }}
          >
            {secondaryMetrics.map((m) => (
              <div key={m.label} style={{ minWidth: 0 }}>
                <div
                  style={{
                    fontSize: 11.5,
                    color: palette.textMuted,
                    display: 'inline-flex',
                    alignItems: 'center',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {m.label}
                  <MicroTooltip text={m.tooltip} palette={palette} />
                </div>
                <div
                  style={{
                    fontSize: 16,
                    fontWeight: 600,
                    color: palette.textPrimary,
                    fontVariantNumeric: 'tabular-nums',
                    marginTop: 4,
                  }}
                >
                  {loading ? '—' : m.value}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Format Comparison Strip (open horizontal list, zero mini-cards) */}
        {(data?.format_summary?.length ?? 0) > 0 ? (
          <section
            aria-label="Performance by format"
            style={{
              paddingTop: 24,
              borderTop: `1px solid ${palette.border}`,
            }}
          >
            <div style={{ fontSize: 14, fontWeight: 600, color: palette.textPrimary, marginBottom: 14 }}>
              Performance by format
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(135px, 1fr))', gap: 12 }}>
              {data!.format_summary!.map((fs) => (
                <button
                  key={fs.format}
                  type="button"
                  className="studio-btn-subtle"
                  onClick={() => onSelectFormat?.(fs.format)}
                  style={{
                    textAlign: 'left',
                    padding: '10px 10px',
                    margin: '0 -10px',
                    borderRadius: 8,
                    border: 'none',
                    backgroundColor: 'transparent',
                    color: palette.textPrimary,
                    cursor: onSelectFormat ? 'pointer' : 'default',
                    transition: `background-color ${STUDIO_MOTION}`,
                  }}
                >
                  <div style={{ fontSize: 12, color: palette.textSecondary, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <SolarIcon name={FORMAT_ICONS[fs.format] || 'music'} weight="LineDuotone" size={14} color="currentColor" />
                      {FORMAT_LABELS[fs.format] || fs.format}
                    </span>
                    <span style={{ fontVariantNumeric: 'tabular-nums', color: palette.textMuted }}>{fs.items_count}</span>
                  </div>
                  <div style={{ fontSize: 20, fontWeight: 700, fontVariantNumeric: 'tabular-nums', marginTop: 6, letterSpacing: '-0.02em' }}>
                    {formatStudioCompact(fs.views)}
                  </div>
                  <div style={{ fontSize: 11.5, color: palette.textMuted, fontVariantNumeric: 'tabular-nums', marginTop: 2 }}>
                    {formatStudioHours(fs.watch_seconds)} hrs · {fs.ctr_pct.toFixed(1)}% CTR
                  </div>
                </button>
              ))}
            </div>
          </section>
        ) : null}

        {/* Top Content Table (open rows with horizontal rules only) */}
        <section
          aria-label="Top tracks"
          style={{
            paddingTop: 24,
            borderTop: `1px solid ${palette.border}`,
          }}
        >
          <div
            style={{
              marginBottom: 10,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <h2 style={{ margin: 0, fontSize: 15, fontWeight: 600, color: palette.textPrimary, letterSpacing: '-0.01em' }}>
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
                <tr style={{ borderBottom: `1px solid ${palette.border}`, color: palette.textMuted, fontSize: 12 }}>
                  <th style={{ textAlign: 'left', padding: '10px 12px 10px 0', fontWeight: 500 }}>Content</th>
                  <th style={{ textAlign: 'right', padding: '10px 12px', fontWeight: 500 }}>Views</th>
                  <th style={{ textAlign: 'right', padding: '10px 12px', fontWeight: 500 }}>Watch time</th>
                  <th style={{ textAlign: 'right', padding: '10px 12px', fontWeight: 500 }}>Retention</th>
                  <th style={{ textAlign: 'right', padding: '10px 12px', fontWeight: 500 }}>Complete</th>
                  <th style={{ textAlign: 'right', padding: '10px 12px', fontWeight: 500 }}>Likes</th>
                  <th style={{ textAlign: 'right', padding: '10px 0 10px 12px', fontWeight: 500 }}>Saves</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  [0, 1, 2, 3].map((row) => (
                    <tr key={row} style={{ borderBottom: `1px solid ${palette.border}` }}>
                      <td colSpan={7} style={{ padding: '12px 0' }}>
                        <div className="taffarus-shimmer" style={{ height: 18, borderRadius: 4 }} />
                      </td>
                    </tr>
                  ))
                ) : (data?.top_tracks?.length ?? 0) === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ padding: '28px 0', textAlign: 'center', color: palette.textMuted }}>
                      No track activity in this period. Published releases will appear here once listeners play them.
                    </td>
                  </tr>
                ) : (
                  data!.top_tracks.map((track) => (
                    <tr
                      key={track.id}
                      className="studio-table-row"
                      onClick={() => onOpenTrackAnalytics(track.id)}
                      style={{
                        borderBottom: `1px solid ${palette.border}`,
                        cursor: 'pointer',
                        transition: `background-color ${STUDIO_MOTION}`,
                      }}
                    >
                      <td style={{ padding: '11px 12px 11px 0', maxWidth: 300 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                          {track.cover_url ? (
                            <img
                              src={track.cover_url}
                              alt=""
                              referrerPolicy="no-referrer"
                              style={{
                                width: 38,
                                height: 38,
                                borderRadius: 6,
                                objectFit: 'cover',
                                flexShrink: 0,
                                backgroundColor: palette.surface2,
                              }}
                            />
                          ) : (
                            <div
                              style={{
                                width: 38,
                                height: 38,
                                borderRadius: 6,
                                backgroundColor: palette.surface2,
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                color: palette.textMuted,
                                flexShrink: 0,
                              }}
                            >
                              <SolarIcon name={FORMAT_ICONS[track.content_format || 'audio'] || 'music'} weight="LineDuotone" size={16} color="currentColor" />
                            </div>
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
                            <div style={{ fontSize: 11.5, color: palette.textMuted }}>
                              {FORMAT_LABELS[track.content_format || 'audio'] || 'Audio'}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td style={{ textAlign: 'right', padding: '11px 12px', color: palette.textPrimary, fontWeight: 500 }}>
                        {formatStudioInt(track.views)}
                      </td>
                      <td style={{ textAlign: 'right', padding: '11px 12px', color: palette.textSecondary }}>
                        {formatStudioHours(track.watch_seconds)} hrs
                      </td>
                      <td style={{ textAlign: 'right', padding: '11px 12px', color: palette.textSecondary }}>
                        {track.avg_retention_pct.toFixed(1)}%
                      </td>
                      <td style={{ textAlign: 'right', padding: '11px 12px', color: palette.textSecondary }}>
                        {(track.completion_rate_pct ?? 0).toFixed(1)}%
                      </td>
                      <td style={{ textAlign: 'right', padding: '11px 12px', color: palette.textSecondary }}>
                        {formatStudioInt(track.likes)}
                      </td>
                      <td style={{ textAlign: 'right', padding: '11px 0 11px 12px', color: palette.textSecondary }}>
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

      {/* RIGHT COLUMN — Open rail separated by single subtle vertical hairline */}
      <div className="studio-overview-rail" style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 32 }}>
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
