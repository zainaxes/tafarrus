import React from 'react';
import type { StudioOverviewPayload } from '../studioApi';
import {
  formatStudioInt,
  getTitleTypographyStyle,
  STUDIO_MOTION,
  type StudioPalette,
} from '../studioTheme';
import { MicroTooltip } from '../components/MicroTooltip';

export interface EngagementAnalyticsPageProps {
  palette: StudioPalette;
  data: StudioOverviewPayload | null;
  loading: boolean;
  onOpenTrackAnalytics: (trackId: string) => void;
}

export const EngagementAnalyticsPage: React.FC<EngagementAnalyticsPageProps> = ({
  palette,
  data,
  loading,
  onOpenTrackAnalytics,
}) => {
  const k = data?.kpis;
  const views = k?.views ?? 0;
  const likes = k?.likes ?? 0;
  const dislikes = k?.dislikes ?? 0;
  const likeVsDislikePct = k?.like_vs_dislike_pct ?? (likes + dislikes > 0 ? (likes / (likes + dislikes)) * 100 : 100);
  const saves = k?.saves ?? 0;
  const saveRatePct = views > 0 ? (saves / views) * 100 : 0;
  const playlistAdds = k?.playlist_adds ?? 0;
  const offlineDownloads = k?.offline_downloads ?? 0;
  const shares = k?.shares ?? 0;
  const comments = k?.comments ?? 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Top Engagement KPI Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
        {[
          {
            label: 'Likes',
            val: formatStudioInt(likes),
            tooltip: 'Total positive reactions across all content in this range.',
          },
          {
            label: 'Like vs. dislike (Private)',
            val: `${likeVsDislikePct.toFixed(1)}%`,
            tooltip: 'Strictly private to Studio. Never exposed publicly to listeners.',
          },
          {
            label: 'Saves / Save rate',
            val: `${formatStudioInt(saves)} (${saveRatePct.toFixed(1)}%)`,
            tooltip: 'Bookmark count and percentage of views saved.',
          },
          {
            label: 'Playlist adds',
            val: formatStudioInt(playlistAdds),
            tooltip: 'Times listeners added your tracks to custom playlists.',
          },
          {
            label: 'Offline downloads',
            val: formatStudioInt(offlineDownloads),
            tooltip: 'Tracks cached for offline listening.',
          },
          {
            label: 'Shares',
            val: formatStudioInt(shares),
            tooltip: 'Total external and copy-link shares.',
          },
          {
            label: 'Comments',
            val: formatStudioInt(comments),
            tooltip: 'Listener comments posted in this date range.',
          },
        ].map((item) => (
          <div
            key={item.label}
            style={{
              backgroundColor: palette.surface1,
              border: `1px solid ${palette.border}`,
              borderRadius: 8,
              padding: '12px 14px',
            }}
          >
            <div style={{ fontSize: 11, color: palette.textSecondary, display: 'inline-flex', alignItems: 'center' }}>
              {item.label}
              <MicroTooltip text={item.tooltip} palette={palette} />
            </div>
            <div style={{ fontSize: 18, fontWeight: 700, color: palette.textPrimary, fontVariantNumeric: 'tabular-nums', marginTop: 4 }}>
              {loading ? '—' : item.val}
            </div>
          </div>
        ))}
      </div>

      {/* Private Like vs. Dislike Ratio Bar */}
      <section
        aria-label="Private like vs dislike ratio"
        style={{ backgroundColor: palette.surface1, border: `1px solid ${palette.border}`, borderRadius: 8, padding: 16 }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, gap: 8, flexWrap: 'wrap' }}>
          <div style={{ fontSize: 14, fontWeight: 600, color: palette.textPrimary }}>
            Likes vs. dislikes (Creator private)
          </div>
          <div style={{ fontSize: 12, color: palette.textSecondary, fontVariantNumeric: 'tabular-nums' }}>
            {formatStudioInt(likes)} likes · {formatStudioInt(dislikes)} dislikes ({likeVsDislikePct.toFixed(1)}%)
          </div>
        </div>
        <div style={{ height: 8, borderRadius: 4, overflow: 'hidden', display: 'flex', backgroundColor: palette.surface2 }}>
          <div style={{ width: `${Math.min(100, likeVsDislikePct)}%`, backgroundColor: palette.accent }} />
          <div style={{ flex: 1, backgroundColor: palette.textMuted, opacity: 0.4 }} />
        </div>
      </section>

      {/* Per-Track Engagement & Follower Conversion Table */}
      <section
        aria-label="Track engagement breakdown"
        style={{ backgroundColor: palette.surface1, border: `1px solid ${palette.border}`, borderRadius: 8, overflow: 'hidden' }}
      >
        <div style={{ padding: '12px 16px', borderBottom: `1px solid ${palette.border}`, fontSize: 14, fontWeight: 600, color: palette.textPrimary }}>
          Engagement &amp; conversion by track
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>
            <thead>
              <tr style={{ borderBottom: `1px solid ${palette.border}`, color: palette.textSecondary }}>
                <th style={{ textAlign: 'left', padding: '10px 16px', fontWeight: 500 }}>Track</th>
                <th style={{ textAlign: 'right', padding: '10px 10px', fontWeight: 500 }}>Likes</th>
                <th style={{ textAlign: 'right', padding: '10px 10px', fontWeight: 500 }}>Like % (Private)</th>
                <th style={{ textAlign: 'right', padding: '10px 10px', fontWeight: 500 }}>Saves</th>
                <th style={{ textAlign: 'right', padding: '10px 10px', fontWeight: 500 }}>Playlists</th>
                <th style={{ textAlign: 'right', padding: '10px 10px', fontWeight: 500 }}>Offline</th>
                <th style={{ textAlign: 'right', padding: '10px 10px', fontWeight: 500 }}>Completion</th>
                <th style={{ textAlign: 'right', padding: '10px 16px', fontWeight: 500 }}>Followers</th>
              </tr>
            </thead>
            <tbody>
              {(data?.top_tracks ?? []).length === 0 ? (
                <tr>
                  <td colSpan={8} style={{ padding: 24, textAlign: 'center', color: palette.textMuted }}>
                    No engagement activity in this period
                  </td>
                </tr>
              ) : (
                data!.top_tracks.map((tr) => (
                  <tr
                    key={tr.id}
                    onClick={() => onOpenTrackAnalytics(tr.id)}
                    style={{
                      borderBottom: `1px solid ${palette.border}`,
                      cursor: 'pointer',
                      transition: `background-color ${STUDIO_MOTION}`,
                    }}
                  >
                    <td style={{ padding: '10px 16px', maxWidth: 260 }}>
                      <div
                        dir="auto"
                        style={{
                          color: palette.textPrimary,
                          fontWeight: 500,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                          ...getTitleTypographyStyle(tr.title),
                        }}
                      >
                        {tr.title}
                      </div>
                    </td>
                    <td style={{ textAlign: 'right', padding: '10px 10px', color: palette.textPrimary }}>{formatStudioInt(tr.likes)}</td>
                    <td style={{ textAlign: 'right', padding: '10px 10px', color: palette.textSecondary }}>
                      {(tr.like_vs_dislike_pct ?? 100).toFixed(1)}%
                    </td>
                    <td style={{ textAlign: 'right', padding: '10px 10px', color: palette.textSecondary }}>{formatStudioInt(tr.saves)}</td>
                    <td style={{ textAlign: 'right', padding: '10px 10px', color: palette.textSecondary }}>{formatStudioInt(tr.playlist_adds ?? 0)}</td>
                    <td style={{ textAlign: 'right', padding: '10px 10px', color: palette.textSecondary }}>{formatStudioInt(tr.offline_downloads ?? 0)}</td>
                    <td style={{ textAlign: 'right', padding: '10px 10px', color: palette.textSecondary }}>{(tr.completion_rate_pct ?? 0).toFixed(1)}%</td>
                    <td style={{ textAlign: 'right', padding: '10px 16px', color: palette.textSecondary }}>
                      <span style={{ color: palette.positive }}>+{formatStudioInt(tr.followers_gained ?? 0)}</span>
                      {' / '}
                      <span style={{ color: palette.negative }}>-{formatStudioInt(tr.followers_lost ?? 0)}</span>
                    </td>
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
