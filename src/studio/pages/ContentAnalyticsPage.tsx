import React from 'react';
import type { ContentFormat } from '../../../shared/telemetry';
import type { StudioContentAnalyticsPayload } from '../studioApi';
import {
  formatStudioDuration,
  formatStudioHours,
  formatStudioInt,
  getTitleTypographyStyle,
  STUDIO_MOTION,
  type StudioPalette,
} from '../studioTheme';
import { MicroTooltip } from '../components/MicroTooltip';

export interface ContentAnalyticsPageProps {
  palette: StudioPalette;
  format: 'all' | ContentFormat;
  onChangeFormat: (fmt: 'all' | ContentFormat) => void;
  data: StudioContentAnalyticsPayload | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onOpenTrackAnalytics?: (trackId: string) => void;
}

const FORMAT_TABS: Array<{ key: 'all' | ContentFormat; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'audio', label: 'Audio' },
  { key: 'video', label: 'Video' },
  { key: 'clip', label: 'Clips' },
  { key: 'book', label: 'Books' },
  { key: 'radio', label: 'Radio' },
];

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

export const ContentAnalyticsPage: React.FC<ContentAnalyticsPageProps> = ({
  palette,
  format,
  onChangeFormat,
  data,
  loading,
  error,
  onRetry,
  onOpenTrackAnalytics,
}) => {
  const funnel = data?.funnel ?? {
    impressions: 0,
    clicks: 0,
    ctr_pct: 0,
    views_from_impressions: 0,
    watch_seconds_from_impressions: 0,
  };
  const clips = data?.clips ?? {
    shown_in_feed: 0,
    viewed: 0,
    stayed: 0,
    swiped_away: 0,
    stayed_pct: 0,
    swiped_pct: 0,
    loops: 0,
    loop_rate_pct: 0,
    full_track_clicks: 0,
    full_track_conversion_pct: 0,
    exports_9_16: 0,
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Format Sub-Filter Pills */}
      <div
        role="tablist"
        aria-label="Content format filter"
        style={{
          display: 'inline-flex',
          flexWrap: 'wrap',
          gap: 6,
        }}
      >
        {FORMAT_TABS.map((t) => {
          const active = format === t.key;
          return (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onChangeFormat(t.key)}
              style={{
                height: 30,
                padding: '0 12px',
                borderRadius: 6,
                border: `1px solid ${active ? palette.accent : palette.border}`,
                backgroundColor: active ? palette.surface2 : palette.surface1,
                color: active ? palette.textPrimary : palette.textSecondary,
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
                transition: `background-color ${STUDIO_MOTION}, border-color ${STUDIO_MOTION}`,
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
            backgroundColor: palette.surface1,
            border: `1px solid ${palette.borderStrong}`,
            borderRadius: 8,
            padding: '12px 16px',
            color: palette.negative,
            fontSize: 13,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={onRetry}
            style={{
              height: 30,
              padding: '0 12px',
              borderRadius: 6,
              border: `1px solid ${palette.borderStrong}`,
              backgroundColor: palette.surface2,
              color: palette.textPrimary,
              fontSize: 12,
              cursor: 'pointer',
            }}
          >
            Retry
          </button>
        </div>
      ) : null}

      {/* Impressions Funnel */}
      <section
        aria-label="Impressions funnel"
        style={{
          backgroundColor: palette.surface1,
          border: `1px solid ${palette.border}`,
          borderRadius: 8,
          padding: 16,
        }}
      >
        <div style={{ fontSize: 14, fontWeight: 600, color: palette.textPrimary, marginBottom: 12 }}>
          Impressions &amp; watch time funnel
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10 }}>
          {[
            {
              label: 'Impressions',
              tooltip: 'Covers shown at least 50% in viewport for 1 second.',
              val: formatStudioInt(funnel.impressions),
            },
            {
              label: 'Impressions CTR',
              tooltip: 'Percentage of impressions that resulted in a click.',
              val: `${funnel.ctr_pct.toFixed(2)}%`,
            },
            {
              label: 'Views from impressions',
              tooltip: 'Qualified plays started directly from platform impressions.',
              val: formatStudioInt(funnel.views_from_impressions),
            },
            {
              label: 'Watch time',
              tooltip: 'Hours watched from impressions in this range.',
              val: `${formatStudioHours(funnel.watch_seconds_from_impressions)} hrs`,
            },
          ].map((item) => (
            <div
              key={item.label}
              style={{
                backgroundColor: palette.surface2,
                border: `1px solid ${palette.border}`,
                borderRadius: 6,
                padding: '12px 14px',
              }}
            >
              <div style={{ fontSize: 11, color: palette.textSecondary, display: 'inline-flex', alignItems: 'center' }}>
                {item.label}
                <MicroTooltip text={item.tooltip} palette={palette} />
              </div>
              <div style={{ fontSize: 20, fontWeight: 700, color: palette.textPrimary, fontVariantNumeric: 'tabular-nums', marginTop: 4 }}>
                {loading ? '—' : item.val}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Traffic Sources + Search Terms */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16, alignItems: 'start' }}>
        <section
          aria-label="Traffic sources"
          style={{ backgroundColor: palette.surface1, border: `1px solid ${palette.border}`, borderRadius: 8, overflow: 'hidden' }}
        >
          <div style={{ padding: '12px 16px', borderBottom: `1px solid ${palette.border}`, fontSize: 14, fontWeight: 600, color: palette.textPrimary }}>
            How listeners find your content
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>
              <thead>
                <tr style={{ borderBottom: `1px solid ${palette.border}`, color: palette.textSecondary }}>
                  <th style={{ textAlign: 'left', padding: '9px 16px', fontWeight: 500 }}>Source</th>
                  <th style={{ textAlign: 'right', padding: '9px 10px', fontWeight: 500 }}>Views</th>
                  <th style={{ textAlign: 'right', padding: '9px 10px', fontWeight: 500 }}>Share</th>
                  <th style={{ textAlign: 'right', padding: '9px 10px', fontWeight: 500 }}>CTR</th>
                  <th style={{ textAlign: 'right', padding: '9px 16px', fontWeight: 500 }}>Avg. dur</th>
                </tr>
              </thead>
              <tbody>
                {(data?.traffic_sources ?? []).length === 0 ? (
                  <tr>
                    <td colSpan={5} style={{ padding: 20, textAlign: 'center', color: palette.textMuted }}>
                      No traffic source data yet
                    </td>
                  </tr>
                ) : (
                  data!.traffic_sources.map((src) => (
                    <tr key={src.source} style={{ borderBottom: `1px solid ${palette.border}` }}>
                      <td style={{ padding: '9px 16px', color: palette.textPrimary }}>
                        <div>{SOURCE_LABELS[src.source] || src.source}</div>
                        <div style={{ height: 3, width: 120, backgroundColor: palette.surface2, borderRadius: 2, marginTop: 4 }}>
                          <div style={{ height: '100%', width: `${Math.min(100, src.share_pct)}%`, backgroundColor: palette.accent, borderRadius: 2 }} />
                        </div>
                      </td>
                      <td style={{ textAlign: 'right', padding: '9px 10px', color: palette.textPrimary }}>{formatStudioInt(src.views)}</td>
                      <td style={{ textAlign: 'right', padding: '9px 10px', color: palette.textSecondary }}>{src.share_pct.toFixed(1)}%</td>
                      <td style={{ textAlign: 'right', padding: '9px 10px', color: palette.textSecondary }}>{src.ctr_pct.toFixed(1)}%</td>
                      <td style={{ textAlign: 'right', padding: '9px 16px', color: palette.textSecondary }}>{formatStudioDuration(src.avg_duration_sec)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section
          aria-label="Top search terms"
          style={{ backgroundColor: palette.surface1, border: `1px solid ${palette.border}`, borderRadius: 8, overflow: 'hidden' }}
        >
          <div style={{ padding: '12px 16px', borderBottom: `1px solid ${palette.border}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: 14, fontWeight: 600, color: palette.textPrimary }}>Top search terms</span>
            <span style={{ fontSize: 11, color: palette.textMuted }}>&lt;5 grouped as Other</span>
          </div>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>
            <thead>
              <tr style={{ borderBottom: `1px solid ${palette.border}`, color: palette.textSecondary }}>
                <th style={{ textAlign: 'left', padding: '9px 16px', fontWeight: 500 }}>Query</th>
                <th style={{ textAlign: 'right', padding: '9px 12px', fontWeight: 500 }}>Views</th>
                <th style={{ textAlign: 'right', padding: '9px 16px', fontWeight: 500 }}>Watch time</th>
              </tr>
            </thead>
            <tbody>
              {(data?.search_terms ?? []).length === 0 ? (
                <tr>
                  <td colSpan={3} style={{ padding: 20, textAlign: 'center', color: palette.textMuted }}>
                    No search term attributions yet
                  </td>
                </tr>
              ) : (
                data!.search_terms.map((row) => (
                  <tr key={row.query} style={{ borderBottom: `1px solid ${palette.border}` }}>
                    <td dir="auto" style={{ padding: '9px 16px', color: row.query === 'Other' ? palette.textMuted : palette.textPrimary, ...getTitleTypographyStyle(row.query) }}>
                      {row.query}
                    </td>
                    <td style={{ textAlign: 'right', padding: '9px 12px', color: palette.textPrimary }}>{formatStudioInt(row.views)}</td>
                    <td style={{ textAlign: 'right', padding: '9px 16px', color: palette.textSecondary }}>{formatStudioHours(row.watch_seconds)} hrs</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </section>
      </div>

      {/* External Sources, Suggested Up-Next Tracks, Top Playlists */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 16 }}>
        <section style={{ backgroundColor: palette.surface1, border: `1px solid ${palette.border}`, borderRadius: 8, padding: 16 }}>
          <h3 style={{ margin: '0 0 12px', fontSize: 14, fontWeight: 600, color: palette.textPrimary }}>Top external sources</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>
            {(data?.external_sources ?? []).length === 0 ? (
              <span style={{ color: palette.textMuted }}>No external referrers yet</span>
            ) : (
              data!.external_sources.map((e) => (
                <div key={e.source_name} style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <span style={{ color: palette.textPrimary }}>{e.source_name}</span>
                  <span style={{ color: palette.textSecondary }}>{formatStudioInt(e.views)}</span>
                </div>
              ))
            )}
          </div>
        </section>

        <section style={{ backgroundColor: palette.surface1, border: `1px solid ${palette.border}`, borderRadius: 8, padding: 16 }}>
          <h3 style={{ margin: '0 0 12px', fontSize: 14, fontWeight: 600, color: palette.textPrimary }}>Content suggesting yours</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>
            {(data?.suggested_tracks ?? []).length === 0 ? (
              <span style={{ color: palette.textMuted }}>No Up Next referrals yet</span>
            ) : (
              data!.suggested_tracks.map((s) => (
                <div key={s.source_track_id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <span dir="auto" style={{ color: palette.textPrimary, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', ...getTitleTypographyStyle(s.source_title) }}>
                    {s.source_title}
                  </span>
                  <span style={{ color: palette.textSecondary, flexShrink: 0 }}>{formatStudioInt(s.views)}</span>
                </div>
              ))
            )}
          </div>
        </section>

        <section style={{ backgroundColor: palette.surface1, border: `1px solid ${palette.border}`, borderRadius: 8, padding: 16 }}>
          <h3 style={{ margin: '0 0 12px', fontSize: 14, fontWeight: 600, color: palette.textPrimary }}>Top playlists driving streams</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>
            {(data?.playlist_sources ?? []).length === 0 ? (
              <span style={{ color: palette.textMuted }}>No playlist streams yet</span>
            ) : (
              data!.playlist_sources.map((p) => (
                <div key={p.playlist_id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <span dir="auto" style={{ color: palette.textPrimary, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', ...getTitleTypographyStyle(p.playlist_name) }}>
                    {p.playlist_name}
                  </span>
                  <span style={{ color: palette.textSecondary, flexShrink: 0 }}>{formatStudioInt(p.views)}</span>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* Clips / Short-Form Analytics */}
      <section
        aria-label="Clips performance"
        style={{ backgroundColor: palette.surface1, border: `1px solid ${palette.border}`, borderRadius: 8, padding: 16 }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
          <div style={{ fontSize: 14, fontWeight: 600, color: palette.textPrimary }}>
            Clips / Short-form performance
          </div>
          <div style={{ fontSize: 12, color: palette.textSecondary, fontVariantNumeric: 'tabular-nums' }}>
            Stayed {clips.stayed_pct.toFixed(1)}% · Swiped away {clips.swiped_pct.toFixed(1)}%
          </div>
        </div>

        <div style={{ height: 8, borderRadius: 4, overflow: 'hidden', display: 'flex', backgroundColor: palette.surface2, marginBottom: 14 }}>
          <div style={{ width: `${Math.min(100, clips.stayed_pct)}%`, backgroundColor: palette.accent }} />
          <div style={{ flex: 1, backgroundColor: palette.textMuted, opacity: 0.35 }} />
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 10 }}>
          {[
            { label: 'Shown in feed', val: formatStudioInt(clips.shown_in_feed) },
            { label: 'Viewed (>=3s)', val: formatStudioInt(clips.viewed) },
            { label: 'Loop rate', val: `${clips.loop_rate_pct.toFixed(1)}%` },
            { label: 'Full-track conversion', val: `${clips.full_track_conversion_pct.toFixed(2)}%` },
            { label: '9:16 exports', val: formatStudioInt(clips.exports_9_16) },
          ].map((c) => (
            <div key={c.label} style={{ backgroundColor: palette.surface2, border: `1px solid ${palette.border}`, borderRadius: 6, padding: '10px 12px' }}>
              <div style={{ fontSize: 11, color: palette.textSecondary }}>{c.label}</div>
              <div style={{ fontSize: 18, fontWeight: 700, color: palette.textPrimary, fontVariantNumeric: 'tabular-nums', marginTop: 4 }}>
                {loading ? '—' : c.val}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Thumbnail A/B Test Results */}
      <section
        aria-label="Thumbnail A/B experiments"
        style={{ backgroundColor: palette.surface1, border: `1px solid ${palette.border}`, borderRadius: 8, overflow: 'hidden' }}
      >
        <div style={{ padding: '12px 16px', borderBottom: `1px solid ${palette.border}`, fontSize: 14, fontWeight: 600, color: palette.textPrimary }}>
          Thumbnail A/B tests
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>
            <thead>
              <tr style={{ borderBottom: `1px solid ${palette.border}`, color: palette.textSecondary }}>
                <th style={{ textAlign: 'left', padding: '9px 16px', fontWeight: 500 }}>Variant</th>
                <th style={{ textAlign: 'right', padding: '9px 10px', fontWeight: 500 }}>Impressions</th>
                <th style={{ textAlign: 'right', padding: '9px 10px', fontWeight: 500 }}>CTR</th>
                <th style={{ textAlign: 'right', padding: '9px 16px', fontWeight: 500 }}>Watch time</th>
              </tr>
            </thead>
            <tbody>
              {(data?.thumbnail_experiments ?? []).length === 0 ? (
                <tr>
                  <td colSpan={4} style={{ padding: 20, textAlign: 'center', color: palette.textMuted }}>
                    No active thumbnail experiments
                  </td>
                </tr>
              ) : (
                data!.thumbnail_experiments.map((th) => (
                  <tr
                    key={`${th.track_id || ''}-${th.variant_id}`}
                    onClick={() => th.track_id && onOpenTrackAnalytics?.(th.track_id)}
                    style={{ borderBottom: `1px solid ${palette.border}`, cursor: th.track_id ? 'pointer' : 'default' }}
                  >
                    <td style={{ padding: '9px 16px', color: palette.textPrimary }}>
                      <span style={{ fontWeight: 600 }}>{th.label}</span>
                      {th.track_title ? (
                        <span style={{ color: palette.textSecondary }}> · {th.track_title}</span>
                      ) : null}
                      {th.is_winner ? (
                        <span style={{ marginLeft: 8, fontSize: 11, color: palette.accent, fontWeight: 600 }}>
                          Winner
                        </span>
                      ) : null}
                    </td>
                    <td style={{ textAlign: 'right', padding: '9px 10px', color: palette.textPrimary }}>{formatStudioInt(th.impressions)}</td>
                    <td style={{ textAlign: 'right', padding: '9px 10px', color: palette.textSecondary }}>{th.ctr_pct.toFixed(2)}%</td>
                    <td style={{ textAlign: 'right', padding: '9px 16px', color: palette.textSecondary }}>{formatStudioHours(th.watch_seconds)} hrs</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
