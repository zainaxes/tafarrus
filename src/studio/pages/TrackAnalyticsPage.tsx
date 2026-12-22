import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  fetchStudioTrackAnalytics,
  type StudioDateOptions,
  type StudioTrackAnalyticsPayload,
} from '../studioApi';
import {
  computeCtrPercent,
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
import { RetentionCurveChart } from '../components/RetentionCurveChart';
import { MicroTooltip } from '../components/MicroTooltip';
import { SolarIcon } from '../../components/icons/SolarIcons';

export interface TrackAnalyticsPageProps {
  palette: StudioPalette;
  trackId: string;
  creatorId: string;
  accessToken: string;
  initialRange?: string;
  dateOpts?: StudioDateOptions;
  onBack: () => void;
}

type TrackTab = 'overview' | 'reach' | 'engagement' | 'audience';

const SOURCE_LABELS: Record<string, string> = {
  home_browse: 'Home & Browse',
  search: 'Search',
  clips_feed: 'Clips Feed',
  up_next: 'Up Next',
  creator_profile: 'Creator Profile',
  playlist: 'Playlists',
  external: 'External',
  direct: 'Direct',
  notification: 'Notifications',
  explore: 'Explore',
};

const CHANNEL_LABELS: Record<string, string> = {
  whatsapp: 'WhatsApp',
  copy_link: 'Copy Link',
  telegram: 'Telegram',
  native_share: 'Native Share',
  x: 'X',
  instagram: 'Instagram',
  embed: 'Embed',
  other: 'Other',
};

export const TrackAnalyticsPage: React.FC<TrackAnalyticsPageProps> = ({
  palette,
  trackId,
  creatorId,
  accessToken,
  initialRange = '28d',
  dateOpts,
  onBack,
}) => {
  const [range, setRange] = useState<string>(initialRange);
  const [tab, setTab] = useState<TrackTab>('overview');
  const [overviewMetric, setOverviewMetric] = useState<'views' | 'watch_time' | 'avg_duration' | 'followers'>('views');
  const [data, setData] = useState<StudioTrackAnalyticsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState<number>(200);
  const [error, setError] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playerPlaying, setPlayerPlaying] = useState(false);
  const [playerSec, setPlayerSec] = useState<number>(0);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await fetchStudioTrackAnalytics(accessToken, trackId, range, dateOpts);
    setStatus(res.status);
    if (!res.ok || !res.data) {
      setData(null);
      setError(res.error || 'Could not load track analytics');
    } else {
      setData(res.data);
    }
    setLoading(false);
  }, [accessToken, trackId, range, dateOpts?.start, dateOpts?.end]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSeekToSecond = useCallback((sec: number) => {
    setPlayerSec(sec);
    const el = audioRef.current;
    if (el) {
      el.currentTime = sec;
      void el.play().then(() => setPlayerPlaying(true)).catch(() => {});
    }
  }, []);

  const chartPoints = useMemo(() => {
    const cur = data?.daily_series ?? [];
    const prev = data?.prev_daily_series ?? [];
    return cur.map((pt, i) => {
      const p = prev[i];
      if (overviewMetric === 'watch_time') {
        return {
          date: pt.date,
          current: Number((pt.watch_seconds / 3600).toFixed(2)),
          previous: p ? Number((p.watch_seconds / 3600).toFixed(2)) : undefined,
        };
      }
      if (overviewMetric === 'avg_duration') {
        const curAvg = pt.views > 0 ? Math.round(pt.watch_seconds / pt.views) : 0;
        const prevAvg = p && p.views > 0 ? Math.round(p.watch_seconds / p.views) : undefined;
        return { date: pt.date, current: curAvg, previous: prevAvg };
      }
      if (overviewMetric === 'followers') {
        return { date: pt.date, current: pt.followers_gained, previous: p?.followers_gained };
      }
      return { date: pt.date, current: pt.views, previous: p?.views };
    });
  }, [data, overviewMetric]);

  if (status === 403) {
    return (
      <div
        role="alert"
        style={{
          backgroundColor: palette.surface1,
          border: `1px solid ${palette.borderStrong}`,
          borderRadius: 8,
          padding: 28,
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
          maxWidth: 460,
        }}
      >
        <div style={{ fontSize: 16, fontWeight: 600, color: palette.textPrimary }}>Access Denied</div>
        <div style={{ fontSize: 13, color: palette.textSecondary }}>
          You do not have permission to view analytics for this track.
        </div>
        <button
          type="button"
          onClick={onBack}
          style={{
            alignSelf: 'flex-start',
            height: 34,
            padding: '0 14px',
            borderRadius: 6,
            border: `1px solid ${palette.borderStrong}`,
            backgroundColor: palette.surface2,
            color: palette.textPrimary,
            fontSize: 12,
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          Back to Content
        </button>
      </div>
    );
  }

  const track = data?.track;
  const kpis = data?.kpis;
  const exactCtr = computeCtrPercent(kpis?.clicks ?? 0, kpis?.impressions ?? 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      {/* Persistent Track Header (open, single bottom rule) */}
      <div
        style={{
          paddingBottom: 18,
          borderBottom: `1px solid ${palette.border}`,
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 14,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0, flex: 1 }}>
          <button
            type="button"
            className="studio-btn-subtle"
            onClick={onBack}
            aria-label="Back to content"
            style={{
              height: 34,
              padding: '0 10px',
              marginLeft: -10,
              borderRadius: 8,
              border: 'none',
              backgroundColor: 'transparent',
              color: palette.textSecondary,
              fontSize: 13,
              fontWeight: 500,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              flexShrink: 0,
            }}
          >
            <SolarIcon name="arrow-left" weight="LineDuotone" size={16} color="currentColor" />
            <span>Back</span>
          </button>
          {track?.cover_url ? (
            <img
              src={track.cover_url}
              alt=""
              referrerPolicy="no-referrer"
              style={{ width: 44, height: 44, borderRadius: 6, objectFit: 'cover', flexShrink: 0 }}
            />
          ) : null}
          <div style={{ minWidth: 0 }}>
            <h2
              dir="auto"
              style={{
                margin: 0,
                fontSize: 18,
                fontWeight: 600,
                letterSpacing: '-0.02em',
                color: palette.textPrimary,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
                ...getTitleTypographyStyle(track?.title),
              }}
            >
              {loading ? 'Loading...' : track?.title || 'Track'}
            </h2>
            <div style={{ fontSize: 12.5, color: palette.textSecondary, fontVariantNumeric: 'tabular-nums', marginTop: 2 }}>
              {track?.created_at?.slice(0, 10) || '—'} · {formatStudioDuration(track?.duration_sec)} ·{' '}
              {track?.visibility || 'public'} · {formatStudioInt(data?.realtime?.concurrent_now ?? 0)} listening now
            </div>
          </div>
        </div>

        <select
          aria-label="Track analytics date range"
          value={range}
          onChange={(e) => setRange(e.target.value)}
          style={{
            height: 34,
            padding: '0 10px',
            borderRadius: 8,
            border: `1px solid ${palette.border}`,
            backgroundColor: palette.surface1,
            color: palette.textPrimary,
            fontSize: 12.5,
            fontWeight: 500,
          }}
        >
          <option value="7d">Last 7 days</option>
          <option value="28d">Last 28 days</option>
          <option value="90d">Last 90 days</option>
          <option value="365d">Last 365 days</option>
          <option value="lifetime">Lifetime</option>
          <option value="since_published">Since published</option>
        </select>
      </div>

      {/* 4 Diagnostic Tabs */}
      <div
        role="tablist"
        aria-label="Track diagnostic tabs"
        style={{
          display: 'flex',
          gap: 18,
          borderBottom: `1px solid ${palette.border}`,
        }}
      >
        {(
          [
            { key: 'overview', label: 'Overview' },
            { key: 'reach', label: 'Reach' },
            { key: 'engagement', label: 'Engagement' },
            { key: 'audience', label: 'Audience' },
          ] as const
        ).map((t) => {
          const active = tab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(t.key)}
              style={{
                height: 38,
                padding: '0 2px',
                border: 'none',
                borderBottom: active ? `2px solid ${palette.accent}` : '2px solid transparent',
                marginBottom: -1,
                backgroundColor: 'transparent',
                color: active ? palette.textPrimary : palette.textSecondary,
                fontSize: 13.5,
                fontWeight: active ? 600 : 500,
                cursor: 'pointer',
                transition: `color ${STUDIO_MOTION}`,
              }}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {error ? (
        <div
          role="alert"
          style={{
            borderBottom: `1px solid ${palette.borderStrong}`,
            padding: '10px 0 14px',
            color: palette.negative,
            fontSize: 13,
            display: 'flex',
            justifyContent: 'space-between',
          }}
        >
          <span>{error}</span>
          <button type="button" onClick={() => void load()} style={{ background: 'none', border: 'none', color: palette.accent, cursor: 'pointer', fontWeight: 600 }}>
            Retry
          </button>
        </div>
      ) : null}

      {/* TAB 1: OVERVIEW */}
      {tab === 'overview' ? (
        <div className="studio-overview-grid">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 20, minWidth: 0 }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 12, borderBottom: `1px solid ${palette.border}` }}>
              {(
                [
                  {
                    key: 'views' as const,
                    label: 'Views',
                    val: formatStudioCompact(kpis?.views ?? 0),
                    delta: formatDeltaLabel(kpis?.views ?? 0, kpis?.prev_views ?? 0),
                  },
                  {
                    key: 'watch_time' as const,
                    label: 'Watch time (hrs)',
                    val: formatStudioHours(kpis?.watch_seconds ?? 0),
                    delta: formatDeltaLabel(kpis?.watch_seconds ?? 0, kpis?.prev_watch_seconds ?? 0),
                  },
                  {
                    key: 'avg_duration' as const,
                    label: 'Avg. view duration',
                    val: formatStudioDuration(kpis?.avg_view_duration_sec ?? 0),
                  },
                  {
                    key: 'followers' as const,
                    label: 'Followers',
                    val: `+${formatStudioInt(kpis?.followers_gained ?? 0)} / -${formatStudioInt(kpis?.followers_lost ?? 0)}`,
                  },
                ]
              ).map((m) => (
                <button
                  key={m.key}
                  type="button"
                  onClick={() => setOverviewMetric(m.key)}
                  style={{
                    padding: '4px 12px 14px 0',
                    border: 'none',
                    borderBottom: overviewMetric === m.key ? `2px solid ${palette.accent}` : '2px solid transparent',
                    marginBottom: -1,
                    backgroundColor: 'transparent',
                    textAlign: 'left',
                    cursor: 'pointer',
                  }}
                >
                  <div style={{ fontSize: 12, color: overviewMetric === m.key ? palette.textPrimary : palette.textSecondary }}>{m.label}</div>
                  <div style={{ fontSize: 24, fontWeight: 700, letterSpacing: '-0.025em', color: overviewMetric === m.key ? palette.textPrimary : palette.textSecondary, fontVariantNumeric: 'tabular-nums', marginTop: 4 }}>
                    {loading ? '—' : m.val}
                  </div>
                </button>
              ))}
            </div>

            <div style={{ paddingTop: 2 }}>
              <StudioTimeSeriesChart
                points={chartPoints}
                palette={palette}
                valueLabel={overviewMetric === 'watch_time' ? 'Watch time (hrs)' : overviewMetric === 'avg_duration' ? 'Avg. duration (s)' : overviewMetric === 'followers' ? 'Followers' : 'Views'}
                loading={loading}
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 16, borderTop: `1px solid ${palette.border}`, paddingTop: 16 }}>
              {[
                { label: 'Avg. % viewed', val: `${(kpis?.avg_percent_viewed ?? 0).toFixed(1)}%` },
                { label: 'Completion rate', val: `${(kpis?.completion_rate_pct ?? 0).toFixed(1)}%` },
                { label: 'Early skip rate', val: `${(kpis?.early_skip_rate_pct ?? 0).toFixed(1)}%` },
                { label: 'Private like %', val: `${(kpis?.like_vs_dislike_pct ?? 100).toFixed(1)}%` },
              ].map((s) => (
                <div key={s.label}>
                  <div style={{ fontSize: 11.5, color: palette.textMuted }}>{s.label}</div>
                  <div style={{ fontSize: 16, fontWeight: 600, color: palette.textPrimary, fontVariantNumeric: 'tabular-nums', marginTop: 3 }}>
                    {loading ? '—' : s.val}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="studio-overview-rail">
            <RealtimePulsePanel
              palette={palette}
              creatorId={creatorId}
              trackId={trackId}
              concurrentNow={data?.realtime?.concurrent_now ?? 0}
              last60m={data?.realtime?.last_60m ?? []}
              last48h={data?.realtime?.last_48h ?? []}
              loading={loading}
            />
          </div>
        </div>
      ) : null}

      {/* TAB 2: REACH */}
      {tab === 'reach' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 32 }}>
          <section>
            <h3 style={{ margin: '0 0 16px', fontSize: 15, fontWeight: 600, color: palette.textPrimary }}>
              Impressions funnel
            </h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 20 }}>
              {[
                { label: 'Impressions', value: formatStudioInt(kpis?.impressions ?? 0) },
                { label: 'Impression CTR', value: `${exactCtr.toFixed(2)}%` },
                { label: 'Views from impressions', value: formatStudioInt(kpis?.views_from_impressions ?? 0) },
                { label: 'Watch time from impressions', value: `${formatStudioHours(kpis?.watch_seconds_from_impressions ?? 0)} hrs` },
              ].map((step) => (
                <div key={step.label}>
                  <div style={{ fontSize: 12, color: palette.textSecondary }}>{step.label}</div>
                  <div style={{ fontSize: 24, fontWeight: 700, letterSpacing: '-0.025em', color: palette.textPrimary, fontVariantNumeric: 'tabular-nums', marginTop: 4 }}>
                    {loading ? '—' : step.value}
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section style={{ paddingTop: 24, borderTop: `1px solid ${palette.border}` }}>
            <h3 style={{ margin: '0 0 10px', fontSize: 15, fontWeight: 600, color: palette.textPrimary }}>
              Traffic sources
            </h3>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, fontVariantNumeric: 'tabular-nums' }}>
                <thead>
                  <tr style={{ borderBottom: `1px solid ${palette.border}`, color: palette.textMuted, fontSize: 12 }}>
                    <th style={{ textAlign: 'left', padding: '10px 12px 10px 0', fontWeight: 500 }}>Source</th>
                    <th style={{ textAlign: 'right', padding: '10px 12px', fontWeight: 500 }}>Views</th>
                    <th style={{ textAlign: 'right', padding: '10px 12px', fontWeight: 500 }}>Share</th>
                    <th style={{ textAlign: 'right', padding: '10px 12px', fontWeight: 500 }}>CTR</th>
                    <th style={{ textAlign: 'right', padding: '10px 0 10px 12px', fontWeight: 500 }}>Avg. duration</th>
                  </tr>
                </thead>
                <tbody>
                  {(data?.traffic_sources ?? []).length === 0 ? (
                    <tr>
                      <td colSpan={5} style={{ padding: '24px 0', textAlign: 'center', color: palette.textMuted }}>
                        No traffic source records yet
                      </td>
                    </tr>
                  ) : (
                    data!.traffic_sources.map((src) => (
                      <tr key={src.source} style={{ borderBottom: `1px solid ${palette.border}` }}>
                        <td style={{ padding: '11px 12px 11px 0', color: palette.textPrimary }}>
                          <div>{SOURCE_LABELS[src.source] || src.source}</div>
                          <div style={{ height: 3, width: '100%', maxWidth: 180, backgroundColor: palette.surface2, marginTop: 5, borderRadius: 2 }}>
                            <div style={{ height: '100%', width: `${Math.min(100, src.share_pct)}%`, backgroundColor: palette.accent, borderRadius: 2 }} />
                          </div>
                        </td>
                        <td style={{ textAlign: 'right', padding: '11px 12px', color: palette.textPrimary }}>{formatStudioInt(src.views)}</td>
                        <td style={{ textAlign: 'right', padding: '11px 12px', color: palette.textSecondary }}>{src.share_pct.toFixed(1)}%</td>
                        <td style={{ textAlign: 'right', padding: '11px 12px', color: palette.textSecondary }}>{src.ctr_pct.toFixed(1)}%</td>
                        <td style={{ textAlign: 'right', padding: '11px 0 11px 12px', color: palette.textSecondary }}>{formatStudioDuration(src.avg_duration_sec)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 32, paddingTop: 24, borderTop: `1px solid ${palette.border}` }}>
            <section>
              <h3 style={{ margin: '0 0 12px', fontSize: 14, fontWeight: 600, color: palette.textPrimary }}>Search terms (&lt;5 as Other)</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 13, fontVariantNumeric: 'tabular-nums' }}>
                {(data?.search_terms ?? []).length === 0 ? (
                  <span style={{ color: palette.textMuted }}>No search queries yet</span>
                ) : (
                  data!.search_terms!.map((s) => (
                    <div key={s.query} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, paddingBottom: 8, borderBottom: `1px solid ${palette.border}` }}>
                      <span dir="auto" style={{ color: palette.textPrimary }}>{s.query}</span>
                      <span style={{ color: palette.textSecondary }}>{formatStudioInt(s.views)}</span>
                    </div>
                  ))
                )}
              </div>
            </section>

            <section>
              <h3 style={{ margin: '0 0 12px', fontSize: 14, fontWeight: 600, color: palette.textPrimary }}>External &amp; playlists</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 13, fontVariantNumeric: 'tabular-nums' }}>
                {(data?.external_sources ?? []).map((e) => (
                  <div key={`ext-${e.source_name}`} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, paddingBottom: 8, borderBottom: `1px solid ${palette.border}` }}>
                    <span style={{ color: palette.textPrimary }}>{e.source_name}</span>
                    <span style={{ color: palette.textSecondary }}>{formatStudioInt(e.views)}</span>
                  </div>
                ))}
                {(data?.playlist_sources ?? []).map((p) => (
                  <div key={`pl-${p.playlist_id}`} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, paddingBottom: 8, borderBottom: `1px solid ${palette.border}` }}>
                    <span dir="auto" style={{ color: palette.textPrimary }}>{p.playlist_name}</span>
                    <span style={{ color: palette.textSecondary }}>{formatStudioInt(p.views)}</span>
                  </div>
                ))}
                {(data?.external_sources?.length ?? 0) === 0 && (data?.playlist_sources?.length ?? 0) === 0 ? (
                  <span style={{ color: palette.textMuted }}>No external or playlist referrals yet</span>
                ) : null}
              </div>
            </section>

            {(data?.thumbnail_experiments?.length ?? 0) > 0 ? (
              <section>
                <h3 style={{ margin: '0 0 12px', fontSize: 14, fontWeight: 600, color: palette.textPrimary }}>Thumbnail A/B test</h3>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 13, fontVariantNumeric: 'tabular-nums' }}>
                  {data!.thumbnail_experiments!.map((th) => (
                    <div key={th.variant_id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, paddingBottom: 8, borderBottom: `1px solid ${palette.border}` }}>
                      <span style={{ color: palette.textPrimary, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        {th.label}
                        {th.is_winner ? <SolarIcon name="check-circle" weight="BoldDuotone" size={14} color={palette.accent} /> : null}
                      </span>
                      <span style={{ color: palette.textSecondary }}>
                        {th.ctr_pct.toFixed(1)}% · {formatStudioHours(th.watch_seconds)} hrs
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* TAB 3: ENGAGEMENT */}
      {tab === 'engagement' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 32 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(135px, 1fr))', gap: 20 }}>
            {[
              { label: 'Likes', val: formatStudioInt(kpis?.likes ?? 0) },
              {
                label: 'Like vs. dislike',
                val: `${(kpis?.like_vs_dislike_pct ?? 100).toFixed(1)}%`,
                tooltip: 'Private to Studio. Dislike counts are never shown publicly.',
              },
              { label: 'Saves', val: formatStudioInt(kpis?.saves ?? 0) },
              { label: 'Playlist adds', val: formatStudioInt(kpis?.playlist_adds ?? 0) },
              { label: 'Offline downloads', val: formatStudioInt(kpis?.offline_downloads ?? 0) },
              { label: 'Shares', val: formatStudioInt(kpis?.shares ?? 0) },
              { label: 'Comments', val: formatStudioInt(kpis?.comments ?? 0) },
              { label: 'Completion rate', val: `${(kpis?.completion_rate_pct ?? 0).toFixed(1)}%` },
            ].map((k) => (
              <div key={k.label}>
                <div style={{ fontSize: 12, color: palette.textSecondary, display: 'inline-flex', alignItems: 'center' }}>
                  {k.label}
                  {'tooltip' in k && k.tooltip ? <MicroTooltip text={k.tooltip} palette={palette} /> : null}
                </div>
                <div style={{ fontSize: 22, fontWeight: 700, letterSpacing: '-0.02em', color: palette.textPrimary, fontVariantNumeric: 'tabular-nums', marginTop: 4 }}>
                  {loading ? '—' : k.val}
                </div>
              </div>
            ))}
          </div>

          {/* 0-99 Retention Curve + Relative Benchmark + Segmented Overlay + Key Moments + Synced Scrubber */}
          <section style={{ paddingTop: 24, borderTop: `1px solid ${palette.border}` }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14, gap: 12, flexWrap: 'wrap' }}>
              <h3 style={{ margin: 0, fontSize: 15, fontWeight: 600, color: palette.textPrimary }}>
                Key moments for audience retention
              </h3>
              {track?.audio_url ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <button
                    type="button"
                    onClick={() => {
                      const el = audioRef.current;
                      if (!el) return;
                      if (el.paused) {
                        void el.play().then(() => setPlayerPlaying(true)).catch(() => {});
                      } else {
                        el.pause();
                        setPlayerPlaying(false);
                      }
                    }}
                    style={{
                      height: 32,
                      padding: '0 14px',
                      borderRadius: 9999,
                      border: `1px solid ${palette.borderStrong}`,
                      backgroundColor: 'transparent',
                      color: palette.textPrimary,
                      fontSize: 12.5,
                      fontWeight: 600,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    <SolarIcon name={playerPlaying ? 'pause' : 'play'} weight="BoldDuotone" size={14} color="currentColor" />
                    <span>{playerPlaying ? 'Pause' : 'Play'} · {formatStudioDuration(playerSec)}</span>
                  </button>
                  <audio
                    ref={audioRef}
                    src={track.audio_url}
                    onTimeUpdate={(e) => setPlayerSec(Math.floor(e.currentTarget.currentTime || 0))}
                    onPause={() => setPlayerPlaying(false)}
                    onPlay={() => setPlayerPlaying(true)}
                  />
                </div>
              ) : (
                <span style={{ fontSize: 12, color: palette.textMuted, fontVariantNumeric: 'tabular-nums' }}>
                  Playhead: {formatStudioDuration(playerSec)}
                </span>
              )}
            </div>

            <RetentionCurveChart
              buckets={data?.retention_buckets ?? []}
              segmentedBuckets={data?.segmented_retention}
              relativeMedian={data?.relative_retention_median}
              durationSec={track?.duration_sec ?? 0}
              palette={palette}
              activeSecond={playerSec}
              showKeyMoments
              onSeekToSecond={handleSeekToSecond}
            />
          </section>

          {/* Shares by Channel */}
          <section style={{ paddingTop: 24, borderTop: `1px solid ${palette.border}` }}>
            <h3 style={{ margin: '0 0 10px', fontSize: 15, fontWeight: 600, color: palette.textPrimary }}>
              Shares by channel
            </h3>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, fontVariantNumeric: 'tabular-nums' }}>
              <tbody>
                {(data?.shares_by_channel ?? []).length === 0 ? (
                  <tr>
                    <td style={{ padding: '20px 0', color: palette.textMuted }}>No shares recorded yet</td>
                  </tr>
                ) : (
                  data!.shares_by_channel.map((row) => (
                    <tr key={row.channel} style={{ borderBottom: `1px solid ${palette.border}` }}>
                      <td style={{ padding: '10px 12px 10px 0', color: palette.textPrimary }}>{CHANNEL_LABELS[row.channel] || row.channel}</td>
                      <td style={{ padding: '10px 12px', textAlign: 'right', color: palette.textPrimary }}>{formatStudioInt(row.count)}</td>
                      <td style={{ padding: '10px 0 10px 12px', textAlign: 'right', color: palette.textSecondary }}>{row.share_pct.toFixed(1)}%</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </section>
        </div>
      ) : null}

      {/* TAB 4: TRACK-SPECIFIC AUDIENCE */}
      {tab === 'audience' ? (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 36 }}>
          <section>
            <h3 style={{ margin: '0 0 10px', fontSize: 15, fontWeight: 600, color: palette.textPrimary }}>
              Top regions &amp; cities
            </h3>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, fontVariantNumeric: 'tabular-nums' }}>
              <thead>
                <tr style={{ borderBottom: `1px solid ${palette.border}`, color: palette.textMuted, fontSize: 12 }}>
                  <th style={{ textAlign: 'left', padding: '10px 12px 10px 0', fontWeight: 500 }}>Region</th>
                  <th style={{ textAlign: 'right', padding: '10px 12px', fontWeight: 500 }}>Views</th>
                  <th style={{ textAlign: 'right', padding: '10px 0 10px 12px', fontWeight: 500 }}>Share</th>
                </tr>
              </thead>
              <tbody>
                {(data?.countries ?? []).length === 0 ? (
                  <tr><td colSpan={3} style={{ padding: '20px 0', color: palette.textMuted }}>No region data yet</td></tr>
                ) : (
                  data!.countries.map((c) => (
                    <React.Fragment key={c.country_code}>
                      <tr style={{ borderBottom: `1px solid ${palette.border}` }}>
                        <td style={{ padding: '10px 12px 10px 0', color: palette.textPrimary, fontWeight: 500 }}>
                          {c.country_code} · {c.country_name}
                        </td>
                        <td style={{ textAlign: 'right', padding: '10px 12px', color: palette.textPrimary }}>{formatStudioInt(c.views)}</td>
                        <td style={{ textAlign: 'right', padding: '10px 0 10px 12px', color: palette.textSecondary }}>{c.share_pct.toFixed(1)}%</td>
                      </tr>
                      {c.cities.slice(0, 3).map((city) => (
                        <tr key={`${c.country_code}-${city.city}`} style={{ borderBottom: `1px solid ${palette.border}` }}>
                          <td style={{ padding: '6px 12px 6px 20px', color: palette.textSecondary, fontSize: 12 }}>{city.city}</td>
                          <td style={{ textAlign: 'right', padding: '6px 12px', color: palette.textSecondary, fontSize: 12 }}>{formatStudioInt(city.views)}</td>
                          <td style={{ textAlign: 'right', padding: '6px 0 6px 12px', color: palette.textMuted, fontSize: 12 }}>{formatStudioHours(city.watch_seconds)} hrs</td>
                        </tr>
                      ))}
                    </React.Fragment>
                  ))
                )}
              </tbody>
            </table>
          </section>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>
            <section>
              <div style={{ fontSize: 15, fontWeight: 600, color: palette.textPrimary, marginBottom: 12 }}>
                New vs. returning viewers
              </div>
              {(() => {
                const nv = data?.new_vs_returning?.new_viewers ?? 0;
                const rv = data?.new_vs_returning?.returning_viewers ?? 0;
                const tot = Math.max(1, nv + rv);
                const retPct = Math.round((rv / tot) * 100);
                return (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontVariantNumeric: 'tabular-nums' }}>
                    <div style={{ height: 8, borderRadius: 4, overflow: 'hidden', display: 'flex', backgroundColor: palette.surface2 }}>
                      <div style={{ width: `${retPct}%`, backgroundColor: palette.accent }} />
                      <div style={{ flex: 1, backgroundColor: palette.textMuted, opacity: 0.4 }} />
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: palette.textSecondary }}>
                      <span>Returning: {formatStudioInt(rv)} ({retPct}%)</span>
                      <span>New: {formatStudioInt(nv)} ({100 - retPct}%)</span>
                    </div>
                  </div>
                );
              })()}
            </section>

            <section style={{ paddingTop: 24, borderTop: `1px solid ${palette.border}` }}>
              <div style={{ fontSize: 15, fontWeight: 600, color: palette.textPrimary, marginBottom: 12 }}>
                Surfaces &amp; languages
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 13, fontVariantNumeric: 'tabular-nums' }}>
                {(data?.surfaces ?? []).map((s) => (
                  <div key={s.app_surface} style={{ display: 'flex', justifyContent: 'space-between', color: palette.textSecondary, paddingBottom: 6, borderBottom: `1px solid ${palette.border}` }}>
                    <span>{s.app_surface}</span>
                    <span>{formatStudioInt(s.views)} ({s.share_pct.toFixed(1)}%)</span>
                  </div>
                ))}
                {(data?.content_languages ?? []).map((l) => (
                  <div key={l.language} style={{ display: 'flex', justifyContent: 'space-between', color: palette.textSecondary, paddingBottom: 6, borderBottom: `1px solid ${palette.border}` }}>
                    <span>Lang: {l.language.toUpperCase()}</span>
                    <span>{formatStudioInt(l.views)} ({l.share_pct.toFixed(1)}%)</span>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </div>
      ) : null}
    </div>
  );
};
