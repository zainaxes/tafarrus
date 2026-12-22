import React, { useMemo, useState } from 'react';
import type { RetentionSegment } from '../../../shared/telemetry';
import {
  formatStudioDuration,
  formatStudioInt,
  STUDIO_MOTION,
  type StudioPalette,
} from '../studioTheme';
import { detectRetentionKeyMoments } from '../utils/analyticsEngine';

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
  segmentedBuckets?: Partial<Record<RetentionSegment, RetentionBucketInput[]>>;
  relativeMedian?: Array<{ bucket_index: number; median_pct: number }>;
  durationSec: number;
  palette: StudioPalette;
  activeSecond?: number | null;
  showKeyMoments?: boolean;
  onSeekToSecond?: (sec: number) => void;
}

const SEGMENT_OPTIONS: Array<{ key: RetentionSegment; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'follower', label: 'Followers' },
  { key: 'non_follower', label: 'Non-followers' },
  { key: 'new', label: 'New' },
  { key: 'returning', label: 'Returning' },
];

/**
 * Exact 0–99 Audience Retention, Relative Benchmark, Segmented Overlay & Key Moments Chart.
 * Plots actual linear segments across all 100 buckets (ZERO fabricated Bezier smoothing).
 * Clicking any bucket or Key Moment seeks the synced mini-scrubber to that exact second.
 */
export const RetentionCurveChart: React.FC<RetentionCurveChartProps> = React.memo(
  function RetentionCurveChart({
    buckets,
    segmentedBuckets,
    relativeMedian = [],
    durationSec,
    palette,
    activeSecond,
    showKeyMoments = true,
    onSeekToSecond,
  }) {
    const [hoverBucket, setHoverBucket] = useState<number | null>(null);
    const [segment, setSegment] = useState<RetentionSegment>('all');

    const activeBuckets = useMemo(() => {
      if (segment === 'all') return buckets;
      const segRows = segmentedBuckets?.[segment];
      return Array.isArray(segRows) ? segRows : [];
    }, [segment, buckets, segmentedBuckets]);

    const points = useMemo(
      () => normalizeRetentionBuckets(activeBuckets, durationSec),
      [activeBuckets, durationSec]
    );

    const keyMoments = useMemo(
      () => detectRetentionKeyMoments(points, durationSec),
      [points, durationSec]
    );

    const medianByBucket = useMemo(() => {
      const m = new Map<number, number>();
      for (const row of relativeMedian) {
        if (row.bucket_index >= 0 && row.bucket_index <= 99) {
          m.set(row.bucket_index, Math.max(0, Math.min(100, Number(row.median_pct) || 0)));
        }
      }
      return m;
    }, [relativeMedian]);

    const width = 760;
    const height = 220;
    const padLeft = 44;
    const padRight = 14;
    const padTop = 16;
    const padBottom = 28;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;

    const { linePath, replayAreaPath, medianPath, coords } = useMemo(() => {
      const stepX = plotW / 99;
      const mapped = points.map((pt, idx) => {
        const x = padLeft + idx * stepX;
        const y = padTop + plotH - (pt.retentionPct / 100) * plotH;
        const replayTopY =
          padTop + plotH - (Math.min(100, pt.retentionPct + pt.replayIntensityPct) / 100) * plotH;
        const medPct = medianByBucket.get(idx);
        const medY = medPct !== undefined ? padTop + plotH - (medPct / 100) * plotH : null;
        return { x, y, replayTopY, medPct, medY, pt };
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

      const medPts = mapped.filter((c): c is typeof c & { medY: number } => c.medY !== null);
      const med =
        medPts.length > 1
          ? medPts.map((c, idx) => `${idx === 0 ? 'M' : 'L'}${c.x.toFixed(1)},${c.medY.toFixed(1)}`).join(' ')
          : '';

      return {
        linePath: line,
        replayAreaPath: `${topEdge} ${bottomEdge} Z`,
        medianPath: med,
        coords: mapped,
      };
    }, [points, medianByBucket, plotW, plotH, padLeft, padTop]);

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

    const hasSegments = segmentedBuckets && Object.keys(segmentedBuckets).length > 0;

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, width: '100%', userSelect: 'none' }}>
        {/* Segmented retention filter + relative benchmark legend */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
          {hasSegments ? (
            <div
              role="tablist"
              aria-label="Retention audience segment"
              style={{
                display: 'inline-flex',
                flexWrap: 'wrap',
                gap: 4,
                backgroundColor: palette.surface2,
                border: `1px solid ${palette.border}`,
                borderRadius: 6,
                padding: 2,
              }}
            >
              {SEGMENT_OPTIONS.map((opt) => {
                const selected = segment === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setSegment(opt.key)}
                    style={{
                      height: 24,
                      padding: '0 8px',
                      borderRadius: 4,
                      border: 'none',
                      backgroundColor: selected ? palette.hover : 'transparent',
                      color: selected ? palette.textPrimary : palette.textSecondary,
                      fontSize: 11,
                      fontWeight: 600,
                      cursor: 'pointer',
                      transition: `background-color ${STUDIO_MOTION}, color ${STUDIO_MOTION}`,
                    }}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          ) : (
            <div />
          )}

          {medianPath ? (
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 12, fontSize: 11, color: palette.textSecondary }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <span style={{ width: 12, height: 2, backgroundColor: palette.accent, display: 'inline-block' }} />
                This track
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <span
                  style={{
                    width: 12,
                    borderTop: `1.5px dashed ${palette.textSecondary}`,
                    display: 'inline-block',
                  }}
                />
                Platform median
              </span>
            </div>
          ) : null}
        </div>

        <div style={{ position: 'relative', width: '100%' }}>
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

            {/* Relative retention platform median dotted overlay */}
            {medianPath ? (
              <path
                d={medianPath}
                fill="none"
                stroke={palette.chartCompare}
                strokeWidth={1.5}
                strokeDasharray="3 3"
              />
            ) : null}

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
                minWidth: 172,
              }}
            >
              <div style={{ color: palette.textSecondary, marginBottom: 4 }}>
                {formatStudioDuration(hovered.pt.timeSec)} · Bucket {hovered.pt.bucket}%
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', color: palette.textPrimary, fontWeight: 600 }}>
                <span>Still watching</span>
                <span>{hovered.pt.retentionPct.toFixed(1)}%</span>
              </div>
              {hovered.medPct !== undefined ? (
                <div style={{ display: 'flex', justifyContent: 'space-between', color: palette.textSecondary, marginTop: 2 }}>
                  <span>Typical median</span>
                  <span>{hovered.medPct.toFixed(1)}%</span>
                </div>
              ) : null}
              <div style={{ display: 'flex', justifyContent: 'space-between', color: palette.textSecondary, marginTop: 2 }}>
                <span>Replays</span>
                <span>{formatStudioInt(hovered.pt.replays)}</span>
              </div>
            </div>
          ) : null}
        </div>

        {/* Auto-detected Key Moments strip (open columns, zero boxes) */}
        {showKeyMoments ? (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
              gap: 16,
              borderTop: `1px solid ${palette.border}`,
              paddingTop: 14,
            }}
          >
            <button
              type="button"
              className="studio-btn-subtle"
              onClick={() => onSeekToSecond?.(points[keyMoments.introBucket]?.timeSec ?? 30)}
              style={{
                textAlign: 'left',
                padding: '6px 8px',
                margin: '0 -8px',
                borderRadius: 6,
                border: 'none',
                backgroundColor: 'transparent',
                color: palette.textPrimary,
                cursor: onSeekToSecond ? 'pointer' : 'default',
              }}
            >
              <div style={{ fontSize: 11.5, color: palette.textSecondary }}>Intro (0:30)</div>
              <div style={{ fontSize: 16, fontWeight: 700, fontVariantNumeric: 'tabular-nums', marginTop: 2 }}>
                {keyMoments.introPctAt30s.toFixed(1)}%
              </div>
            </button>

            <button
              type="button"
              className="studio-btn-subtle"
              disabled={!keyMoments.topMoments.length}
              onClick={() =>
                keyMoments.topMoments[0] && onSeekToSecond?.(keyMoments.topMoments[0].timeSec)
              }
              style={{
                textAlign: 'left',
                padding: '6px 8px',
                margin: '0 -8px',
                borderRadius: 6,
                border: 'none',
                backgroundColor: 'transparent',
                color: palette.textPrimary,
                cursor: keyMoments.topMoments.length && onSeekToSecond ? 'pointer' : 'default',
              }}
            >
              <div style={{ fontSize: 11.5, color: palette.textSecondary }}>Top moments</div>
              <div style={{ fontSize: 14, fontWeight: 600, fontVariantNumeric: 'tabular-nums', marginTop: 3 }}>
                {keyMoments.topMoments.length
                  ? `${formatStudioDuration(keyMoments.topMoments[0].timeSec)} to ${formatStudioDuration(
                      keyMoments.topMoments[0].endTimeSec ?? keyMoments.topMoments[0].timeSec
                    )}`
                  : 'None detected'}
              </div>
            </button>

            <button
              type="button"
              className="studio-btn-subtle"
              disabled={!keyMoments.spikes.length}
              onClick={() => keyMoments.spikes[0] && onSeekToSecond?.(keyMoments.spikes[0].timeSec)}
              style={{
                textAlign: 'left',
                padding: '6px 8px',
                margin: '0 -8px',
                borderRadius: 6,
                border: 'none',
                backgroundColor: 'transparent',
                color: palette.textPrimary,
                cursor: keyMoments.spikes.length && onSeekToSecond ? 'pointer' : 'default',
              }}
            >
              <div style={{ fontSize: 11.5, color: palette.textSecondary }}>
                Spikes ({keyMoments.spikes.length})
              </div>
              <div style={{ fontSize: 14, fontWeight: 600, fontVariantNumeric: 'tabular-nums', marginTop: 3 }}>
                {keyMoments.spikes.length
                  ? keyMoments.spikes.map((s) => formatStudioDuration(s.timeSec)).join(', ')
                  : 'None'}
              </div>
            </button>

            <button
              type="button"
              className="studio-btn-subtle"
              disabled={!keyMoments.dips.length}
              onClick={() => keyMoments.dips[0] && onSeekToSecond?.(keyMoments.dips[0].timeSec)}
              style={{
                textAlign: 'left',
                padding: '6px 8px',
                margin: '0 -8px',
                borderRadius: 6,
                border: 'none',
                backgroundColor: 'transparent',
                color: palette.textPrimary,
                cursor: keyMoments.dips.length && onSeekToSecond ? 'pointer' : 'default',
              }}
            >
              <div style={{ fontSize: 11.5, color: palette.textSecondary }}>
                Dips ({keyMoments.dips.length})
              </div>
              <div style={{ fontSize: 14, fontWeight: 600, fontVariantNumeric: 'tabular-nums', marginTop: 3 }}>
                {keyMoments.dips.length
                  ? keyMoments.dips.map((d) => formatStudioDuration(d.timeSec)).join(', ')
                  : 'None'}
              </div>
            </button>
          </div>
        ) : null}
      </div>
    );
  }
);
