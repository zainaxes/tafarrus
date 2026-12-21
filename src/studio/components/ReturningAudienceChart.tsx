import React, { useMemo, useState } from 'react';
import { formatStudioCompact, formatStudioInt, type StudioPalette } from '../studioTheme';

export interface ReturningAudienceChartProps {
  palette: StudioPalette;
  summary: {
    unique_viewers: number;
    returning_viewers: number;
    new_viewers: number;
    returning_ratio_pct: number;
  };
  daily: Array<{
    date: string;
    new_viewers: number;
    returning_viewers: number;
  }>;
  loading?: boolean;
}

export const ReturningAudienceChart: React.FC<ReturningAudienceChartProps> = React.memo(
  function ReturningAudienceChart({ palette, summary, daily, loading = false }) {
    const [hoverIdx, setHoverIdx] = useState<number | null>(null);

    const width = 760;
    const height = 210;
    const padLeft = 44;
    const padRight = 14;
    const padTop = 16;
    const padBottom = 26;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;

    const { maxVal, returningPath, newPath, coords } = useMemo(() => {
      if (!daily.length) {
        return { maxVal: 1, returningPath: '', newPath: '', coords: [] };
      }
      let peak = 0;
      for (const d of daily) {
        peak = Math.max(peak, d.returning_viewers, d.new_viewers);
      }
      const safeMax = peak <= 0 ? 4 : peak * 1.15;
      const stepX = daily.length > 1 ? plotW / (daily.length - 1) : 0;

      const pts = daily.map((d, i) => {
        const x = padLeft + (daily.length > 1 ? i * stepX : plotW / 2);
        const yRet = padTop + plotH - (Math.max(0, d.returning_viewers) / safeMax) * plotH;
        const yNew = padTop + plotH - (Math.max(0, d.new_viewers) / safeMax) * plotH;
        return { x, yRet, yNew, row: d };
      });

      const toPath = (fn: (p: typeof pts[number]) => number) =>
        pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${fn(p).toFixed(1)}`).join(' ');

      return {
        maxVal: safeMax,
        returningPath: toPath((p) => p.yRet),
        newPath: toPath((p) => p.yNew),
        coords: pts,
      };
    }, [daily, plotW, plotH, padLeft, padTop]);

    const active = hoverIdx !== null && coords[hoverIdx] ? coords[hoverIdx] : null;
    const newLineColor = palette.textSecondary;

    return (
      <section
        aria-label="Returning vs new listeners"
        style={{
          backgroundColor: palette.surface1,
          border: `1px solid ${palette.border}`,
          borderRadius: 8,
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
            borderBottom: `1px solid ${palette.border}`,
          }}
        >
          {[
            { label: 'Unique viewers', val: formatStudioCompact(summary.unique_viewers) },
            { label: 'Returning viewers', val: formatStudioCompact(summary.returning_viewers), dot: palette.accent, dashed: false },
            { label: 'New viewers', val: formatStudioCompact(summary.new_viewers), dot: newLineColor, dashed: true },
            { label: 'Returning ratio', val: `${summary.returning_ratio_pct.toFixed(1)}%` },
          ].map((k, idx) => (
            <div
              key={k.label}
              style={{
                padding: '12px 16px',
                borderRight: idx < 3 ? `1px solid ${palette.border}` : 'none',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: palette.textSecondary }}>
                {k.dot ? (
                  <span
                    aria-hidden="true"
                    style={{
                      width: 14,
                      height: 0,
                      borderTop: `2.5px ${k.dashed ? 'dashed' : 'solid'} ${k.dot}`,
                      display: 'inline-block',
                    }}
                  />
                ) : null}
                <span>{k.label}</span>
              </div>
              <div style={{ fontSize: 20, fontWeight: 700, color: palette.textPrimary, fontVariantNumeric: 'tabular-nums', marginTop: 4 }}>
                {loading ? '—' : k.val}
              </div>
            </div>
          ))}
        </div>

        <div style={{ padding: 14, position: 'relative' }}>
          {loading ? (
            <div style={{ height, backgroundColor: palette.surface2, borderRadius: 6 }} />
          ) : daily.length === 0 ? (
            <div style={{ height, display: 'flex', alignItems: 'center', justifyContent: 'center', color: palette.textMuted, fontSize: 13 }}>
              No daily viewer loyalty data in this period
            </div>
          ) : (
            <>
              <svg
                viewBox={`0 0 ${width} ${height}`}
                role="img"
                aria-label="Returning vs new viewers chart"
                style={{ width: '100%', height, display: 'block' }}
                onMouseLeave={() => setHoverIdx(null)}
                onMouseMove={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  if (!rect.width || !coords.length) return;
                  const relX = ((e.clientX - rect.left) / rect.width) * width;
                  let best = 0;
                  let minDist = Infinity;
                  for (let i = 0; i < coords.length; i += 1) {
                    const dist = Math.abs(coords[i].x - relX);
                    if (dist < minDist) {
                      minDist = dist;
                      best = i;
                    }
                  }
                  setHoverIdx(best);
                }}
              >
                {[0, maxVal / 2, maxVal].map((tick, idx) => {
                  const y = padTop + plotH - (tick / maxVal) * plotH;
                  return (
                    <g key={idx}>
                      <line x1={padLeft} y1={y} x2={width - padRight} y2={y} stroke={palette.chartGrid} strokeWidth={1} />
                      <text x={padLeft - 8} y={y + 4} textAnchor="end" fill={palette.textMuted} fontSize={11} style={{ fontVariantNumeric: 'tabular-nums' }}>
                        {formatStudioCompact(tick)}
                      </text>
                    </g>
                  );
                })}
                <path d={newPath} fill="none" stroke={newLineColor} strokeWidth={2} strokeDasharray="6 4" />
                <path d={returningPath} fill="none" stroke={palette.accent} strokeWidth={2.5} />
                {active ? (
                  <g>
                    <line x1={active.x} y1={padTop} x2={active.x} y2={padTop + plotH} stroke={palette.borderStrong} strokeWidth={1} />
                    <rect x={active.x - 3.5} y={active.yNew - 3.5} width={7} height={7} fill={palette.surface1} stroke={newLineColor} strokeWidth={1.75} />
                    <circle cx={active.x} cy={active.yRet} r={4.5} fill={palette.accent} stroke={palette.surface1} strokeWidth={1.5} />
                  </g>
                ) : null}
              </svg>

              {active ? (
                <div
                  style={{
                    position: 'absolute',
                    top: 16,
                    right: 20,
                    backgroundColor: palette.surface2,
                    border: `1px solid ${palette.borderStrong}`,
                    borderRadius: 6,
                    padding: '8px 10px',
                    fontSize: 12,
                    fontVariantNumeric: 'tabular-nums',
                    pointerEvents: 'none',
                  }}
                >
                  <div style={{ color: palette.textSecondary, marginBottom: 4 }}>{active.row.date}</div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 14, color: palette.textPrimary }}>
                    <span>Returning</span>
                    <strong>{formatStudioInt(active.row.returning_viewers)}</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 14, color: palette.textSecondary }}>
                    <span>New</span>
                    <strong>{formatStudioInt(active.row.new_viewers)}</strong>
                  </div>
                </div>
              ) : null}
            </>
          )}
        </div>
      </section>
    );
  }
);
