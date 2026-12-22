import React from 'react';
import type { StudioLatestBenchmarkPayload } from '../studioApi';
import {
  formatStudioDuration,
  formatStudioInt,
  getTitleTypographyStyle,
  STUDIO_MOTION,
  type StudioPalette,
} from '../studioTheme';
import { SolarIcon } from '../../components/icons/SolarIcons';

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
            borderTop: `1px solid ${palette.border}`,
            paddingTop: 24,
            minHeight: 160,
          }}
        >
          <div className="taffarus-shimmer" style={{ height: 18, width: '60%', borderRadius: 4, marginBottom: 14 }} />
          <div className="taffarus-shimmer" style={{ height: 48, borderRadius: 6 }} />
        </section>
      );
    }

    if (!benchmark) {
      return (
        <section
          aria-label="Latest upload performance"
          style={{
            borderTop: `1px solid ${palette.border}`,
            paddingTop: 24,
          }}
        >
          <div style={{ fontSize: 14, fontWeight: 600, color: palette.textPrimary, marginBottom: 6 }}>
            Latest content
          </div>
          <div style={{ fontSize: 12.5, color: palette.textMuted }}>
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
        typical: `${formatStudioInt(benchmark.typical_views_min)} to ${formatStudioInt(benchmark.typical_views_max)}`,
        status: getBandStatus(benchmark.views, benchmark.typical_views_min, benchmark.typical_views_max),
      },
      {
        label: 'Impressions CTR',
        value: `${benchmark.ctr_pct.toFixed(1)}%`,
        typical: `${benchmark.typical_ctr_min.toFixed(1)}% to ${benchmark.typical_ctr_max.toFixed(1)}%`,
        status: getBandStatus(benchmark.ctr_pct, benchmark.typical_ctr_min, benchmark.typical_ctr_max),
      },
      {
        label: 'Avg. view duration',
        value: formatStudioDuration(benchmark.avg_duration_sec),
        typical: `${formatStudioDuration(benchmark.typical_duration_min)} to ${formatStudioDuration(benchmark.typical_duration_max)}`,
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
          borderTop: `1px solid ${palette.border}`,
          paddingTop: 24,
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <div style={{ fontSize: 15, fontWeight: 600, color: palette.textPrimary, letterSpacing: '-0.01em' }}>
            Latest content
          </div>
          <span
            style={{
              fontSize: 11.5,
              color: palette.textMuted,
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            First {benchmark.elapsed_days}d
          </span>
        </div>

        <button
          type="button"
          className="studio-btn-subtle"
          onClick={() => onSelectTrack?.(benchmark.track_id)}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            padding: '8px 8px',
            margin: '0 -8px',
            borderRadius: 8,
            border: 'none',
            backgroundColor: 'transparent',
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
              borderRadius: 6,
              backgroundColor: palette.surface2,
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
                fontSize: 13.5,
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
                fontSize: 11.5,
                color: palette.textSecondary,
                marginTop: 2,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              Rank {benchmark.rank_of_10} of {benchmark.cohort_size}
            </div>
          </div>
        </button>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {rows.map((r) => {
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
                  paddingTop: 10,
                  borderTop: `1px solid ${palette.border}`,
                }}
              >
                <div>
                  <div style={{ fontSize: 12.5, color: palette.textSecondary }}>{r.label}</div>
                  {r.typical ? (
                    <div
                      style={{
                        fontSize: 11,
                        color: palette.textMuted,
                        fontVariantNumeric: 'tabular-nums',
                        marginTop: 1,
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
                    gap: 5,
                    fontSize: 13.5,
                    fontWeight: 600,
                    color: palette.textPrimary,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  <span>{r.value}</span>
                  <span style={{ color: indicatorColor, display: 'inline-flex', alignItems: 'center' }} aria-label={r.status}>
                    <SolarIcon
                      name={r.status === 'above' ? 'arrow-up' : r.status === 'below' ? 'arrow-down' : 'check-circle'}
                      weight="LineDuotone"
                      size={13}
                      color="currentColor"
                    />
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
