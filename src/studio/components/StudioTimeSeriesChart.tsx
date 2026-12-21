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
  secondary?: number;
}

export interface MultiSeriesTrackLine {
  id: string;
  label: string;
  values: number[];
}

export interface StudioTimeSeriesChartProps {
  points: TimeSeriesChartPoint[];
  palette: StudioPalette;
  valueLabel: string;
  formatValue?: (val: number) => string;
  secondaryLabel?: string;
  formatSecondaryValue?: (val: number) => string;
  multiSeries?: MultiSeriesTrackLine[];
  height?: number;
  loading?: boolean;
}

/**
 * Lightweight, zero-dependency SVG monochrome time-series chart with:
 *  - Deep Ceramic Teal (#767676) primary line
 *  - Dashed previous-period comparison line
 *  - Optional secondary axis overlay (Dual-Metric Overlay)
 *  - Optional 2–3 track comparison multi-series lines (Calendar or Day-0 aligned)
 */
export const StudioTimeSeriesChart: React.FC<StudioTimeSeriesChartProps> = React.memo(
  function StudioTimeSeriesChart({
    points,
    palette,
    valueLabel,
    formatValue = formatStudioInt,
    secondaryLabel,
    formatSecondaryValue = formatStudioInt,
    multiSeries,
    height = 240,
    loading = false,
  }) {
    const [hoverIdx, setHoverIdx] = useState<number | null>(null);

    const hasMulti = Array.isArray(multiSeries) && multiSeries.length > 0;
    const hasSecondary = !hasMulti && Boolean(secondaryLabel) && points.some((p) => p.secondary !== undefined);

    const width = 760;
    const padLeft = 48;
    const padRight = hasSecondary ? 48 : 14;
    const padTop = 18;
    const padBottom = 30;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;

    const multiStyles = [
      { color: palette.accent, dash: undefined, width: 2.5, marker: 'circle' as const },
      { color: palette.textPrimary, dash: '7 4', width: 2, marker: 'square' as const },
      { color: palette.textSecondary, dash: '2 3', width: 2, marker: 'diamond' as const },
    ];

    const { maxVal, maxSecondary, curPath, prevPath, secPath, multiPaths, coords, yTicks } = useMemo(() => {
      if (!points.length) {
        return {
          maxVal: 1,
          maxSecondary: 1,
          curPath: '',
          prevPath: '',
          secPath: '',
          multiPaths: [] as Array<{ id: string; label: string; color: string; dash?: string; strokeWidth: number; marker: 'circle' | 'square' | 'diamond'; d: string; ys: number[] }>,
          coords: [],
          yTicks: [0, 1],
        };
      }

      let peak = 0;
      let secPeak = 0;
      if (hasMulti && multiSeries) {
        for (const line of multiSeries) {
          for (const v of line.values) {
            if (v > peak) peak = v;
          }
        }
      } else {
        for (const p of points) {
          if (p.current > peak) peak = p.current;
          if ((p.previous ?? 0) > peak) peak = p.previous ?? 0;
          if ((p.secondary ?? 0) > secPeak) secPeak = p.secondary ?? 0;
        }
      }

      const safeMax = peak <= 0 ? 4 : peak * 1.12;
      const safeSecMax = secPeak <= 0 ? 4 : secPeak * 1.12;
      const stepX = points.length > 1 ? plotW / (points.length - 1) : 0;

      const pts = points.map((p, i) => {
        const x = padLeft + (points.length > 1 ? i * stepX : plotW / 2);
        const y = padTop + plotH - (Math.max(0, p.current) / safeMax) * plotH;
        const py =
          p.previous !== undefined
            ? padTop + plotH - (Math.max(0, p.previous) / safeMax) * plotH
            : null;
        const sy =
          hasSecondary && p.secondary !== undefined
            ? padTop + plotH - (Math.max(0, p.secondary) / safeSecMax) * plotH
            : null;
        return { x, y, py, sy, point: p };
      });

      const toPath = (list: Array<{ x: number; y: number }>) =>
        list.map((pt, idx) => `${idx === 0 ? 'M' : 'L'}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(' ');

      const cur = hasMulti ? '' : toPath(pts.map((pt) => ({ x: pt.x, y: pt.y })));
      const prevPts = hasMulti
        ? []
        : pts
            .filter((pt): pt is typeof pt & { py: number } => pt.py !== null)
            .map((pt) => ({ x: pt.x, y: pt.py }));
      const prev = prevPts.length > 1 ? toPath(prevPts) : '';

      const secPts = hasSecondary
        ? pts
            .filter((pt): pt is typeof pt & { sy: number } => pt.sy !== null)
            .map((pt) => ({ x: pt.x, y: pt.sy }))
        : [];
      const sec = secPts.length > 1 ? toPath(secPts) : '';

      const mPaths = hasMulti && multiSeries
        ? multiSeries.slice(0, 3).map((line, lIdx) => {
            const ys = pts.map((pt, idx) => {
              const v = Math.max(0, line.values[idx] ?? 0);
              return padTop + plotH - (v / safeMax) * plotH;
            });
            const d = toPath(pts.map((pt, idx) => ({ x: pt.x, y: ys[idx] })));
            const st = multiStyles[lIdx] || multiStyles[multiStyles.length - 1];
            return {
              id: line.id,
              label: line.label,
              color: st.color,
              dash: st.dash,
              strokeWidth: st.width,
              marker: st.marker,
              d,
              ys,
            };
          })
        : [];

      const ticks = [0, safeMax / 2, safeMax];
      return {
        maxVal: safeMax,
        maxSecondary: safeSecMax,
        curPath: cur,
        prevPath: prev,
        secPath: sec,
        multiPaths: mPaths,
        coords: pts,
        yTicks: ticks,
      };
    }, [points, multiSeries, hasMulti, hasSecondary, plotW, plotH, padLeft, padTop, palette.accent, palette.textPrimary, palette.textSecondary]);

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
            const secTick = (tick / maxVal) * maxSecondary;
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
                {hasSecondary ? (
                  <text
                    x={width - padRight + 8}
                    y={y + 4}
                    textAnchor="start"
                    fill={palette.textMuted}
                    fontSize={11}
                    style={{ fontVariantNumeric: 'tabular-nums' }}
                  >
                    {formatStudioCompact(secTick)}
                  </text>
                ) : null}
              </g>
            );
          })}

          {/* Multi-series comparison lines (distinct stroke patterns & weights) */}
          {multiPaths.map((mp) => (
            <path
              key={mp.id}
              d={mp.d}
              fill="none"
              stroke={mp.color}
              strokeWidth={mp.strokeWidth}
              strokeDasharray={mp.dash}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          ))}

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

          {/* Secondary dual-metric line */}
          {secPath ? (
            <path
              d={secPath}
              fill="none"
              stroke={palette.textSecondary}
              strokeWidth={1.75}
              strokeDasharray="2 3"
              strokeLinejoin="round"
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

          {/* Crosshair & active markers */}
          {active && hoverIdx !== null ? (
            <g>
              <line
                x1={active.x}
                y1={padTop}
                x2={active.x}
                y2={padTop + plotH}
                stroke={palette.borderStrong}
                strokeWidth={1}
              />
              {hasMulti
                ? multiPaths.map((mp) => {
                    const cy = mp.ys[hoverIdx];
                    if (mp.marker === 'square') {
                      return (
                        <rect
                          key={mp.id}
                          x={active.x - 3.5}
                          y={cy - 3.5}
                          width={7}
                          height={7}
                          fill={mp.color}
                          stroke={palette.surface1}
                          strokeWidth={1.5}
                        />
                      );
                    }
                    if (mp.marker === 'diamond') {
                      return (
                        <polygon
                          key={mp.id}
                          points={`${active.x},${cy - 5} ${active.x + 5},${cy} ${active.x},${cy + 5} ${active.x - 5},${cy}`}
                          fill={palette.surface1}
                          stroke={mp.color}
                          strokeWidth={1.75}
                        />
                      );
                    }
                    return (
                      <circle
                        key={mp.id}
                        cx={active.x}
                        cy={cy}
                        r={4.2}
                        fill={mp.color}
                        stroke={palette.surface1}
                        strokeWidth={1.5}
                      />
                    );
                  })
                : (
                  <>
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
                    {active.sy !== null ? (
                      <circle
                        cx={active.x}
                        cy={active.sy}
                        r={3.5}
                        fill={palette.surface1}
                        stroke={palette.textSecondary}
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
                  </>
                )}
            </g>
          ) : null}
        </svg>

        {active && hoverIdx !== null ? (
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
              minWidth: 164,
              transition: `opacity ${STUDIO_MOTION}`,
              fontVariantNumeric: 'tabular-nums',
              zIndex: 4,
            }}
          >
            <div style={{ color: palette.textSecondary, marginBottom: 4 }}>{active.point.date}</div>
            {hasMulti && multiSeries ? (
              multiSeries.slice(0, 3).map((line, lIdx) => (
                <div
                  key={line.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    gap: 10,
                    color: lIdx === 0 ? palette.textPrimary : palette.textSecondary,
                    fontWeight: lIdx === 0 ? 600 : 500,
                    marginTop: lIdx > 0 ? 2 : 0,
                  }}
                >
                  <span style={{ maxWidth: 120, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {line.label}
                  </span>
                  <span>{formatValue(line.values[hoverIdx] ?? 0)}</span>
                </div>
              ))
            ) : (
              <>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, color: palette.textPrimary, fontWeight: 600 }}>
                  <span>{valueLabel}</span>
                  <span>{formatValue(active.point.current)}</span>
                </div>
                {hasSecondary && active.point.secondary !== undefined && secondaryLabel ? (
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, color: palette.textSecondary, marginTop: 2 }}>
                    <span>{secondaryLabel}</span>
                    <span>{formatSecondaryValue(active.point.secondary)}</span>
                  </div>
                ) : null}
                {active.point.previous !== undefined ? (
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, color: palette.textMuted, marginTop: 2 }}>
                    <span>Previous</span>
                    <span>{formatValue(active.point.previous)}</span>
                  </div>
                ) : null}
              </>
            )}
          </div>
        ) : null}
      </div>
    );
  }
);
