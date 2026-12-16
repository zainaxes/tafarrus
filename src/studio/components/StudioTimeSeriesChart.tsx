import React, { useMemo, useState } from 'react';
import {
  formatStudioCompact,
  formatStudioInt,
  STUDIO_MOTION,
  type StudioPalette,
} from '../studioTheme';

export interface TimeSeriesChartPoint {
  date: string;
  current: number;
  previous?: number;
}

export interface StudioTimeSeriesChartProps {
  points: TimeSeriesChartPoint[];
  palette: StudioPalette;
  valueLabel: string;
  formatValue?: (val: number) => string;
  height?: number;
  loading?: boolean;
}

/**
 * Lightweight, zero-dependency SVG monochrome time-series chart with:
 *  - Deep Ceramic Teal (#348888) primary line
 *  - Dashed previous-period comparison line
 *  - Precision vertical crosshair + tabular-nums hover tooltip
 */
export const StudioTimeSeriesChart: React.FC<StudioTimeSeriesChartProps> = React.memo(
  function StudioTimeSeriesChart({
    points,
    palette,
    valueLabel,
    formatValue = formatStudioInt,
    height = 240,
    loading = false,
  }) {
    const [hoverIdx, setHoverIdx] = useState<number | null>(null);

    const width = 760;
    const padLeft = 48;
    const padRight = 14;
    const padTop = 18;
    const padBottom = 30;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;

    const { maxVal, curPath, prevPath, coords, yTicks } = useMemo(() => {
      if (!points.length) {
        return { maxVal: 1, curPath: '', prevPath: '', coords: [], yTicks: [0, 1] };
      }
      let peak = 0;
      for (const p of points) {
        if (p.current > peak) peak = p.current;
        if ((p.previous ?? 0) > peak) peak = p.previous ?? 0;
      }
      const safeMax = peak <= 0 ? 4 : peak * 1.12;
      const stepX = points.length > 1 ? plotW / (points.length - 1) : 0;

      const pts = points.map((p, i) => {
        const x = padLeft + (points.length > 1 ? i * stepX : plotW / 2);
        const y = padTop + plotH - (Math.max(0, p.current) / safeMax) * plotH;
        const py =
          p.previous !== undefined
            ? padTop + plotH - (Math.max(0, p.previous) / safeMax) * plotH
            : null;
        return { x, y, py, point: p };
      });

      const toPath = (list: Array<{ x: number; y: number }>) =>
        list.map((pt, idx) => `${idx === 0 ? 'M' : 'L'}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(' ');

      const cur = toPath(pts.map((pt) => ({ x: pt.x, y: pt.y })));
      const prevPts = pts
        .filter((pt): pt is typeof pt & { py: number } => pt.py !== null)
        .map((pt) => ({ x: pt.x, y: pt.py }));
      const prev = prevPts.length > 1 ? toPath(prevPts) : '';

      const ticks = [0, safeMax / 2, safeMax];
      return { maxVal: safeMax, curPath: cur, prevPath: prev, coords: pts, yTicks: ticks };
    }, [points, plotW, plotH, padLeft, padTop]);

    if (loading) {
      return (
        <div
          aria-busy="true"
          style={{
            height,
            width: '100%',
            backgroundColor: palette.surface2,
            borderRadius: 6,
          }}
        />
      );
    }

    if (!points.length) {
      return (
        <div
          style={{
            height,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: palette.textMuted,
            fontSize: 13,
            borderTop: `1px solid ${palette.border}`,
          }}
        >
          No data for selected range
        </div>
      );
    }

    const active = hoverIdx !== null && coords[hoverIdx] ? coords[hoverIdx] : null;
    const xLabelIndices =
      points.length <= 4
        ? points.map((_, i) => i)
        : [0, Math.floor(points.length / 2), points.length - 1];

    return (
      <div style={{ position: 'relative', width: '100%', userSelect: 'none' }}>
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={`${valueLabel} time series chart`}
          style={{ width: '100%', height, display: 'block', overflow: 'visible' }}
          onMouseLeave={() => setHoverIdx(null)}
          onMouseMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            if (!rect.width || !coords.length) return;
            const relX = ((e.clientX - rect.left) / rect.width) * width;
            let nearest = 0;
            let minDist = Infinity;
            for (let i = 0; i < coords.length; i += 1) {
              const dist = Math.abs(coords[i].x - relX);
              if (dist < minDist) {
                minDist = dist;
                nearest = i;
              }
            }
            setHoverIdx(nearest);
          }}
        >
          {/* Horizontal gridlines & Y-axis ticks */}
          {yTicks.map((tick, idx) => {
            const y = padTop + plotH - (tick / maxVal) * plotH;
            return (
              <g key={idx}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke={palette.chartGrid}
                  strokeWidth={1}
                />
                <text
                  x={padLeft - 8}
                  y={y + 4}
                  textAnchor="end"
                  fill={palette.textMuted}
                  fontSize={11}
                  style={{ fontVariantNumeric: 'tabular-nums' }}
                >
                  {formatStudioCompact(tick)}
                </text>
              </g>
            );
          })}

          {/* Previous period dashed comparison line */}
          {prevPath ? (
            <path
              d={prevPath}
              fill="none"
              stroke={palette.chartCompare}
              strokeWidth={1.5}
              strokeDasharray="4 4"
            />
          ) : null}

          {/* Current period primary series */}
          {curPath ? (
            <path
              d={curPath}
              fill="none"
              stroke={palette.accent}
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          ) : null}

          {/* X-axis labels */}
          {xLabelIndices.map((idx) => {
            const pt = coords[idx];
            if (!pt) return null;
            return (
              <text
                key={idx}
                x={pt.x}
                y={height - 8}
                textAnchor={idx === 0 ? 'start' : idx === points.length - 1 ? 'end' : 'middle'}
                fill={palette.textMuted}
                fontSize={11}
                style={{ fontVariantNumeric: 'tabular-nums' }}
              >
                {pt.point.date}
              </text>
            );
          })}

          {/* Crosshair & active marker */}
          {active ? (
            <g>
              <line
                x1={active.x}
                y1={padTop}
                x2={active.x}
                y2={padTop + plotH}
                stroke={palette.borderStrong}
                strokeWidth={1}
              />
              {active.py !== null ? (
                <circle
                  cx={active.x}
                  cy={active.py}
                  r={3.5}
                  fill={palette.surface1}
                  stroke={palette.chartCompare}
                  strokeWidth={1.5}
                />
              ) : null}
              <circle
                cx={active.x}
                cy={active.y}
                r={4.5}
                fill={palette.accent}
                stroke={palette.surface1}
                strokeWidth={2}
              />
            </g>
          ) : null}
        </svg>

        {active ? (
          <div
            style={{
              position: 'absolute',
              top: 8,
              left: active.x > width * 0.62 ? undefined : Math.min(480, Math.max(52, (active.x / width) * 100)) + '%',
              right: active.x > width * 0.62 ? '16px' : undefined,
              backgroundColor: palette.surface2,
              border: `1px solid ${palette.borderStrong}`,
              borderRadius: 6,
              padding: '8px 10px',
              pointerEvents: 'none',
              fontSize: 12,
              minWidth: 152,
              transition: `opacity ${STUDIO_MOTION}`,
              fontVariantNumeric: 'tabular-nums',
              zIndex: 4,
            }}
          >
            <div style={{ color: palette.textSecondary, marginBottom: 4 }}>{active.point.date}</div>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, color: palette.textPrimary, fontWeight: 600 }}>
              <span>{valueLabel}</span>
              <span>{formatValue(active.point.current)}</span>
            </div>
            {active.point.previous !== undefined ? (
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, color: palette.textSecondary, marginTop: 2 }}>
                <span>Previous</span>
                <span>{formatValue(active.point.previous)}</span>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    );
  }
);
