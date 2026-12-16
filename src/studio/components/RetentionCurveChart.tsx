import React, { useMemo, useState } from 'react';
import {
  formatStudioDuration,
  formatStudioInt,
  type StudioPalette,
} from '../studioTheme';

export interface RetentionBucketInput {
  bucket_index: number;
  unique_reached_count: number;
  total_hits_count: number;
}

export interface NormalizedRetentionPoint {
  bucket: number;
  timeSec: number;
  retentionPct: number;
  replayIntensityPct: number;
  replays: number;
  uniqueReached: number;
}

export function normalizeRetentionBuckets(
  rawBuckets: RetentionBucketInput[],
  durationSec: number
): NormalizedRetentionPoint[] {
  const byIndex = new Map<number, RetentionBucketInput>();
  for (const b of rawBuckets) {
    if (b.bucket_index >= 0 && b.bucket_index <= 99) {
      byIndex.set(b.bucket_index, b);
    }
  }
  const bucket0 = Math.max(
    1,
    byIndex.get(0)?.unique_reached_count ??
      Math.max(0, ...rawBuckets.map((b) => Number(b.unique_reached_count) || 0))
  );
  const safeDur = Math.max(1, Number(durationSec) || 100);
  const hasAny = rawBuckets.some((b) => (b.unique_reached_count || 0) > 0);

  const out: NormalizedRetentionPoint[] = [];
  for (let i = 0; i < 100; i += 1) {
    const row = byIndex.get(i);
    const uniqueReached = Math.max(0, Number(row?.unique_reached_count) || 0);
    const totalHits = Math.max(uniqueReached, Number(row?.total_hits_count) || 0);
    const replays = Math.max(0, totalHits - uniqueReached);
    const retentionPct = hasAny ? Math.min(100, Number(((uniqueReached / bucket0) * 100).toFixed(1))) : 0;
    const replayIntensityPct = hasAny
      ? Math.min(100, Number(((replays / bucket0) * 100).toFixed(1)))
      : 0;
    out.push({
      bucket: i,
      timeSec: Math.round((i / 100) * safeDur),
      retentionPct,
      replayIntensityPct,
      replays,
      uniqueReached,
    });
  }
  return out;
}

export interface RetentionCurveChartProps {
  buckets: RetentionBucketInput[];
  durationSec: number;
  palette: StudioPalette;
  activeSecond?: number | null;
  onSeekToSecond?: (sec: number) => void;
}

/**
 * Phase 5 — Exact 0–99 Audience Retention & Replay Spike SVG Chart.
 * Plots actual linear segments across all 100 buckets (ZERO fabricated Bezier smoothing).
 * Clicking any bucket seeks the mini-player to that exact second.
 */
export const RetentionCurveChart: React.FC<RetentionCurveChartProps> = React.memo(
  function RetentionCurveChart({
    buckets,
    durationSec,
    palette,
    activeSecond,
    onSeekToSecond,
  }) {
    const [hoverBucket, setHoverBucket] = useState<number | null>(null);

    const points = useMemo(
      () => normalizeRetentionBuckets(buckets, durationSec),
      [buckets, durationSec]
    );

    const width = 760;
    const height = 220;
    const padLeft = 44;
    const padRight = 14;
    const padTop = 16;
    const padBottom = 28;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;

    const { linePath, replayAreaPath, coords } = useMemo(() => {
      const stepX = plotW / 99;
      const mapped = points.map((pt, idx) => {
        const x = padLeft + idx * stepX;
        const y = padTop + plotH - (pt.retentionPct / 100) * plotH;
        const replayTopY =
          padTop + plotH - (Math.min(100, pt.retentionPct + pt.replayIntensityPct) / 100) * plotH;
        return { x, y, replayTopY, pt };
      });

      const line = mapped
        .map((c, idx) => `${idx === 0 ? 'M' : 'L'}${c.x.toFixed(1)},${c.y.toFixed(1)}`)
        .join(' ');

      const topEdge = mapped
        .map((c, idx) => `${idx === 0 ? 'M' : 'L'}${c.x.toFixed(1)},${c.replayTopY.toFixed(1)}`)
        .join(' ');
      const bottomEdge = [...mapped]
        .reverse()
        .map((c) => `L${c.x.toFixed(1)},${c.y.toFixed(1)}`)
        .join(' ');

      return {
        linePath: line,
        replayAreaPath: `${topEdge} ${bottomEdge} Z`,
        coords: mapped,
      };
    }, [points, plotW, plotH, padLeft, padTop]);

    const hovered = hoverBucket !== null ? coords[hoverBucket] : null;
    const activeBucketIdx =
      activeSecond !== null && activeSecond !== undefined && durationSec > 0
        ? Math.max(0, Math.min(99, Math.floor((activeSecond / durationSec) * 100)))
        : null;

    const resolveBucketFromPointer = (clientX: number, rect: DOMRect) => {
      if (!rect.width) return 0;
      const relX = ((clientX - rect.left) / rect.width) * width;
      const ratio = Math.max(0, Math.min(1, (relX - padLeft) / plotW));
      return Math.max(0, Math.min(99, Math.round(ratio * 99)));
    };

    return (
      <div style={{ position: 'relative', width: '100%', userSelect: 'none' }}>
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label="Audience retention and replay curve"
          style={{ width: '100%', height, display: 'block', cursor: onSeekToSecond ? 'pointer' : 'crosshair' }}
          onMouseLeave={() => setHoverBucket(null)}
          onMouseMove={(e) => {
            setHoverBucket(resolveBucketFromPointer(e.clientX, e.currentTarget.getBoundingClientRect()));
          }}
          onClick={(e) => {
            if (!onSeekToSecond) return;
            const idx = resolveBucketFromPointer(e.clientX, e.currentTarget.getBoundingClientRect());
            onSeekToSecond(points[idx].timeSec);
          }}
        >
          {[0, 25, 50, 75, 100].map((pct) => {
            const y = padTop + plotH - (pct / 100) * plotH;
            return (
              <g key={pct}>
                <line x1={padLeft} y1={y} x2={width - padRight} y2={y} stroke={palette.chartGrid} strokeWidth={1} />
                <text
                  x={padLeft - 8}
                  y={y + 4}
                  textAnchor="end"
                  fill={palette.textMuted}
                  fontSize={11}
                  style={{ fontVariantNumeric: 'tabular-nums' }}
                >
                  {pct}%
                </text>
              </g>
            );
          })}

          {/* Replay spike shaded band */}
          <path d={replayAreaPath} fill={palette.accent} opacity={0.18} />

          {/* Exact 0..99 retention polyline */}
          <path
            d={linePath}
            fill="none"
            stroke={palette.accent}
            strokeWidth={2}
            strokeLinejoin="miter"
          />

          {/* Active audio scrubber marker */}
          {activeBucketIdx !== null && coords[activeBucketIdx] ? (
            <line
              x1={coords[activeBucketIdx].x}
              y1={padTop}
              x2={coords[activeBucketIdx].x}
              y2={padTop + plotH}
              stroke={palette.textPrimary}
              strokeWidth={1.5}
              strokeDasharray="3 3"
            />
          ) : null}

          {/* Hover scrubber */}
          {hovered ? (
            <g>
              <line
                x1={hovered.x}
                y1={padTop}
                x2={hovered.x}
                y2={padTop + plotH}
                stroke={palette.borderStrong}
                strokeWidth={1}
              />
              <circle
                cx={hovered.x}
                cy={hovered.y}
                r={4.5}
                fill={palette.accent}
                stroke={palette.surface1}
                strokeWidth={2}
              />
            </g>
          ) : null}

          {/* X-axis timestamps */}
          {[0, 25, 50, 75, 99].map((bIdx) => (
            <text
              key={bIdx}
              x={coords[bIdx].x}
              y={height - 6}
              textAnchor={bIdx === 0 ? 'start' : bIdx === 99 ? 'end' : 'middle'}
              fill={palette.textMuted}
              fontSize={11}
              style={{ fontVariantNumeric: 'tabular-nums' }}
            >
              {formatStudioDuration(coords[bIdx].pt.timeSec)}
            </text>
          ))}
        </svg>

        {hovered ? (
          <div
            style={{
              position: 'absolute',
              top: 8,
              right: 14,
              backgroundColor: palette.surface2,
              border: `1px solid ${palette.borderStrong}`,
              borderRadius: 6,
              padding: '8px 10px',
              fontSize: 12,
              pointerEvents: 'none',
              fontVariantNumeric: 'tabular-nums',
              minWidth: 165,
            }}
          >
            <div style={{ color: palette.textSecondary, marginBottom: 4 }}>
              {formatStudioDuration(hovered.pt.timeSec)} · Bucket {hovered.pt.bucket}%
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', color: palette.textPrimary, fontWeight: 600 }}>
              <span>Still watching</span>
              <span>{hovered.pt.retentionPct.toFixed(1)}%</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', color: palette.textSecondary, marginTop: 2 }}>
              <span>Replays</span>
              <span>{formatStudioInt(hovered.pt.replays)}</span>
            </div>
          </div>
        ) : null}
      </div>
    );
  }
);
