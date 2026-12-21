import React from 'react';
import type { StudioLatestBenchmarkPayload } from '../studioApi';
import {
  formatStudioDuration,
  formatStudioInt,
  getTitleTypographyStyle,
  STUDIO_MOTION,
  type StudioPalette,
} from '../studioTheme';

export interface LatestBenchmarkCardProps {
  benchmark: StudioLatestBenchmarkPayload | null | undefined;
  palette: StudioPalette;
  loading?: boolean;
  onSelectTrack?: (trackId: string) => void;
}

function getBandStatus(val: number, min: number, max: number): 'above' | 'typical' | 'below' {
  if (max > 0 && val > max) return 'above';
  if (min > 0 && val < min) return 'below';
  return 'typical';
}

export const LatestBenchmarkCard: React.FC<LatestBenchmarkCardProps> = React.memo(
  function LatestBenchmarkCard({ benchmark, palette, loading = false, onSelectTrack }) {
    if (loading) {
      return (
        <section
          aria-busy="true"
          style={{
            backgroundColor: palette.surface1,
            border: `1px solid ${palette.border}`,
            borderRadius: 10,
            padding: 18,
            minHeight: 160,
          }}
        />
      );
    }

    if (!benchmark) {
      return (
        <section
          aria-label="Latest upload performance"
          style={{
            backgroundColor: palette.surface1,
            border: `1px solid ${palette.border}`,
            borderRadius: 10,
            padding: 18,
          }}
        >
          <div style={{ fontSize: 13, fontWeight: 600, color: palette.textPrimary, marginBottom: 8 }}>
            Latest content performance
          </div>
          <div style={{ fontSize: 12, color: palette.textMuted }}>
            No published tracks yet
          </div>
        </section>
      );
    }

    const rows = [
      {
        label: 'Ranking by views',
        value: `${benchmark.rank_of_10} of ${benchmark.cohort_size}`,
        typical: null as string | null,
        status: benchmark.rank_of_10 <= 3 ? ('above' as const) : ('typical' as const),
      },
      {
        label: 'Views',
        value: formatStudioInt(benchmark.views),
        typical: `${formatStudioInt(benchmark.typical_views_min)} – ${formatStudioInt(benchmark.typical_views_max)}`,
        status: getBandStatus(benchmark.views, benchmark.typical_views_min, benchmark.typical_views_max),
      },
      {
        label: 'Impressions CTR',
        value: `${benchmark.ctr_pct.toFixed(1)}%`,
        typical: `${benchmark.typical_ctr_min.toFixed(1)}% – ${benchmark.typical_ctr_max.toFixed(1)}%`,
        status: getBandStatus(benchmark.ctr_pct, benchmark.typical_ctr_min, benchmark.typical_ctr_max),
      },
      {
        label: 'Avg. view duration',
        value: formatStudioDuration(benchmark.avg_duration_sec),
        typical: `${formatStudioDuration(benchmark.typical_duration_min)} – ${formatStudioDuration(benchmark.typical_duration_max)}`,
        status: getBandStatus(
          benchmark.avg_duration_sec,
          benchmark.typical_duration_min,
          benchmark.typical_duration_max
        ),
      },
    ];

    return (
      <section
        aria-label="Latest upload benchmark"
        style={{
          backgroundColor: palette.surface1,
          border: `1px solid ${palette.border}`,
          borderRadius: 10,
          padding: 18,
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <div style={{ fontSize: 13, fontWeight: 600, color: palette.textPrimary }}>
            Latest content performance
          </div>
          <span
            style={{
              fontSize: 11,
              color: palette.textSecondary,
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            First {benchmark.elapsed_days}d
          </span>
        </div>

        <button
          type="button"
          onClick={() => onSelectTrack?.(benchmark.track_id)}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: 8,
            borderRadius: 6,
            border: `1px solid ${palette.border}`,
            backgroundColor: palette.surface2,
            color: palette.textPrimary,
            cursor: onSelectTrack ? 'pointer' : 'default',
            textAlign: 'left',
            transition: `background-color ${STUDIO_MOTION}`,
          }}
        >
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: 4,
              backgroundColor: palette.canvas,
              overflow: 'hidden',
              flexShrink: 0,
            }}
          >
            {benchmark.cover_url ? (
              <img
                src={benchmark.cover_url}
                alt=""
                style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
              />
            ) : null}
          </div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div
              dir="auto"
              style={{
                fontSize: 13,
                fontWeight: 600,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
                ...getTitleTypographyStyle(benchmark.title),
              }}
            >
              {benchmark.title}
            </div>
            <div
              style={{
                fontSize: 11,
                color: palette.textSecondary,
                marginTop: 2,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              Rank {benchmark.rank_of_10} of {benchmark.cohort_size}
            </div>
          </div>
        </button>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {rows.map((r) => {
            const indicator =
              r.status === 'above' ? '▲' : r.status === 'below' ? '▼' : '●';
            const indicatorColor =
              r.status === 'above'
                ? palette.positive
                : r.status === 'below'
                ? palette.negative
                : palette.textMuted;
            return (
              <div
                key={r.label}
                style={{
                  display: 'flex',
                  alignItems: 'baseline',
                  justifyContent: 'space-between',
                  gap: 8,
                  paddingTop: 6,
                  borderTop: `1px solid ${palette.border}`,
                }}
              >
                <div>
                  <div style={{ fontSize: 12, color: palette.textSecondary }}>{r.label}</div>
                  {r.typical ? (
                    <div
                      style={{
                        fontSize: 11,
                        color: palette.textMuted,
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      Typical: {r.typical}
                    </div>
                  ) : null}
                </div>
                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    fontSize: 13,
                    fontWeight: 600,
                    color: palette.textPrimary,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  <span>{r.value}</span>
                  <span style={{ fontSize: 9, color: indicatorColor }} aria-label={r.status}>
                    {indicator}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    );
  }
);
