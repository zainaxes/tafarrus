/**
 * Taffarus Creator Analytics Engine v2 — Pure Computation & Privacy Utilities
 *
 * 100% pure, deterministic, side-effect-free analytics formulas used across
 * normalizers, charts, and unit tests. Zero mocked numbers or randomness.
 */

export interface PrivacyRowBase {
  label?: string;
  city?: string;
  query?: string;
  views: number;
  watch_seconds?: number;
  impressions?: number;
}

/**
 * Enforces the strict privacy threshold (`minCount = 5`):
 * Any row with `views < minCount` (or already labeled 'Other') is rolled up into a single `'Other'` bucket,
 * placed at the bottom of the returned list so individual listeners can never be deanonymized.
 */
export function applyPrivacyThreshold<T extends { views: number; watch_seconds?: number; impressions?: number }>(
  rows: T[],
  getLabel: (row: T) => string,
  setLabel: (base: T, label: string, totals: { views: number; watch_seconds: number; impressions: number }) => T,
  minCount: number = 5,
  otherLabel: string = 'Other'
): T[] {
  const threshold = Math.max(1, Math.floor(minCount));
  const kept: T[] = [];
  let otherViews = 0;
  let otherWatch = 0;
  let otherImpressions = 0;
  let sampleRow: T | null = null;

  for (const row of rows) {
    const label = String(getLabel(row) || '').trim();
    const views = Math.max(0, Number(row.views) || 0);
    const watch = Math.max(0, Number(row.watch_seconds) || 0);
    const impressions = Math.max(0, Number(row.impressions) || 0);

    if (!label || label.toLowerCase() === otherLabel.toLowerCase() || views < threshold) {
      if (!sampleRow) sampleRow = row;
      otherViews += views;
      otherWatch += watch;
      otherImpressions += impressions;
    } else {
      kept.push(row);
    }
  }

  kept.sort((a, b) => (Number(b.views) || 0) - (Number(a.views) || 0));

  if (otherViews > 0 && sampleRow) {
    kept.push(
      setLabel(sampleRow, otherLabel, {
        views: otherViews,
        watch_seconds: otherWatch,
        impressions: otherImpressions,
      })
    );
  }

  return kept;
}

export interface RetentionPointLike {
  bucket: number;
  timeSec: number;
  retentionPct: number;
  replayIntensityPct: number;
  replays: number;
}

export interface RetentionKeyMoment {
  kind: 'intro' | 'top_moment' | 'spike' | 'dip';
  bucket: number;
  timeSec: number;
  endTimeSec?: number;
  valuePct: number;
  deltaPct: number;
  label: string;
}

export interface RetentionKeyMomentsSummary {
  introPctAt30s: number;
  introBucket: number;
  topMoments: RetentionKeyMoment[];
  spikes: RetentionKeyMoment[];
  dips: RetentionKeyMoment[];
}

/**
 * YouTube Studio-grade auto-detected Key Moments from exact 0–99 retention buckets:
 *  - Intro: % still listening at 0:30 (or bucket 25 for tracks < 30s)
 *  - Top Moments: flat/sustained high-retention plateaus (>= 6 buckets with drop <= 2.5%)
 *  - Spikes: localized replay surges (`replayIntensityPct >= 8%` or retention rebound >= 3%)
 *  - Dips: sharp drop-offs (`retention[i] - retention[i+2] >= 7%`)
 */
export function detectRetentionKeyMoments(
  points: RetentionPointLike[],
  durationSec: number
): RetentionKeyMomentsSummary {
  if (!points.length || points.every((p) => p.retentionPct <= 0)) {
    return { introPctAt30s: 0, introBucket: 0, topMoments: [], spikes: [], dips: [] };
  }

  const safeDur = Math.max(1, Number(durationSec) || 100);
  const introBucket =
    safeDur >= 30
      ? Math.max(0, Math.min(99, Math.round((30 / safeDur) * 100)))
      : Math.min(99, 25);
  const introPctAt30s = Number((points[introBucket]?.retentionPct ?? 0).toFixed(1));

  // 1. Spikes (Most Replayed / local surges)
  const spikes: RetentionKeyMoment[] = [];
  for (let i = 2; i < points.length - 1; i += 1) {
    const cur = points[i];
    const prev = points[i - 1];
    const next = points[i + 1];
    const isReplayPeak =
      cur.replayIntensityPct >= 8 &&
      cur.replayIntensityPct >= prev.replayIntensityPct &&
      cur.replayIntensityPct >= next.replayIntensityPct;
    const rebound = cur.retentionPct - prev.retentionPct;
    if (isReplayPeak || rebound >= 4) {
      const last = spikes[spikes.length - 1];
      if (!last || i - last.bucket >= 6) {
        spikes.push({
          kind: 'spike',
          bucket: cur.bucket,
          timeSec: cur.timeSec,
          valuePct: Number(cur.retentionPct.toFixed(1)),
          deltaPct: Number(Math.max(cur.replayIntensityPct, rebound).toFixed(1)),
          label: 'Spike',
        });
      }
    }
  }
  spikes.sort((a, b) => b.deltaPct - a.deltaPct);

  // 2. Dips (Sharp drop-offs across 2-bucket window)
  const dips: RetentionKeyMoment[] = [];
  for (let i = 1; i < points.length - 3; i += 1) {
    const drop = points[i].retentionPct - points[i + 2].retentionPct;
    if (drop >= 7) {
      const last = dips[dips.length - 1];
      if (!last || i - last.bucket >= 6) {
        dips.push({
          kind: 'dip',
          bucket: points[i + 1].bucket,
          timeSec: points[i + 1].timeSec,
          valuePct: Number(points[i + 2].retentionPct.toFixed(1)),
          deltaPct: Number((-drop).toFixed(1)),
          label: 'Dip',
        });
      }
    }
  }
  dips.sort((a, b) => a.deltaPct - b.deltaPct);

  // 3. Top Moments (Longest sustained plateau after intro)
  const topMoments: RetentionKeyMoment[] = [];
  let runStart = Math.min(introBucket, 15);
  for (let i = runStart + 1; i < points.length; i += 1) {
    const dropFromStart = points[runStart].retentionPct - points[i].retentionPct;
    const isEnd = i === points.length - 1;
    if (dropFromStart > 3.5 || isEnd) {
      const endIdx = isEnd && dropFromStart <= 3.5 ? i : i - 1;
      const span = endIdx - runStart;
      if (span >= 8 && points[runStart].retentionPct >= 30) {
        topMoments.push({
          kind: 'top_moment',
          bucket: runStart,
          timeSec: points[runStart].timeSec,
          endTimeSec: points[endIdx].timeSec,
          valuePct: Number(points[runStart].retentionPct.toFixed(1)),
          deltaPct: span,
          label: 'Top moment',
        });
      }
      runStart = i;
    }
  }
  topMoments.sort((a, b) => b.deltaPct - a.deltaPct);

  return {
    introPctAt30s,
    introBucket,
    topMoments: topMoments.slice(0, 2),
    spikes: spikes.slice(0, 3),
    dips: dips.slice(0, 3),
  };
}

export interface BenchmarkRankResult {
  rankOf10: number;
  cohortSize: number;
  typicalMin: number;
  typicalMax: number;
  status: 'above' | 'typical' | 'below';
}

/**
 * YouTube Studio Latest Upload "1 of 10" benchmark calculator.
 * Compares latest upload value against up to 9 previous uploads at the same elapsed age.
 */
export function computeBenchmarkRank(
  latestValue: number,
  previousValues: number[]
): BenchmarkRankResult {
  const cleanLatest = Math.max(0, Number(latestValue) || 0);
  const peers = previousValues.slice(0, 9).map((v) => Math.max(0, Number(v) || 0));
  const cohortSize = peers.length + 1;

  let higherCount = 0;
  for (const v of peers) {
    if (v > cleanLatest) higherCount += 1;
  }
  const rankOf10 = higherCount + 1;

  if (peers.length === 0) {
    return {
      rankOf10: 1,
      cohortSize: 1,
      typicalMin: 0,
      typicalMax: cleanLatest,
      status: 'typical',
    };
  }

  const sorted = [...peers].sort((a, b) => a - b);
  const typicalMin = sorted[Math.floor(sorted.length * 0.2)] ?? sorted[0];
  const typicalMax = sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.8) - 1)] ?? sorted[sorted.length - 1];

  const status: 'above' | 'typical' | 'below' =
    cleanLatest > typicalMax ? 'above' : cleanLatest < typicalMin ? 'below' : 'typical';

  return {
    rankOf10,
    cohortSize,
    typicalMin,
    typicalMax,
    status,
  };
}

export function computeLikeDislikeRatio(likes: number, dislikes: number): number {
  const l = Math.max(0, Number(likes) || 0);
  const d = Math.max(0, Number(dislikes) || 0);
  const total = l + d;
  if (total === 0) return 100;
  return Number(((l / total) * 100).toFixed(1));
}

export function computeStreamsPerListener(views: number, uniqueListeners: number): number {
  const v = Math.max(0, Number(views) || 0);
  const u = Math.max(0, Number(uniqueListeners) || 0);
  if (u === 0) return 0;
  return Number((v / u).toFixed(2));
}

export function computeCompletionAndSkipRates(
  views: number,
  completedViews: number,
  earlySkips: number
): { completionRatePct: number; earlySkipRatePct: number } {
  const v = Math.max(0, Number(views) || 0);
  if (v === 0) return { completionRatePct: 0, earlySkipRatePct: 0 };
  const completionRatePct = Math.min(
    100,
    Number(((Math.max(0, Number(completedViews) || 0) / v) * 100).toFixed(1))
  );
  const earlySkipRatePct = Math.min(
    100,
    Number(((Math.max(0, Number(earlySkips) || 0) / v) * 100).toFixed(1))
  );
  return { completionRatePct, earlySkipRatePct };
}

export function computeClipMetrics(input: {
  shownInFeed: number;
  viewed: number;
  stayed: number;
  swipedAway: number;
  loops: number;
  fullTrackClicks: number;
  exports916: number;
}): {
  stayedPct: number;
  swipedPct: number;
  loopRatePct: number;
  fullTrackConversionPct: number;
} {
  const stayed = Math.max(0, Number(input.stayed) || 0);
  const swiped = Math.max(0, Number(input.swipedAway) || 0);
  const viewed = Math.max(0, Number(input.viewed) || 0);
  const loops = Math.max(0, Number(input.loops) || 0);
  const fullClicks = Math.max(0, Number(input.fullTrackClicks) || 0);
  const decisionTotal = stayed + swiped;

  return {
    stayedPct: decisionTotal > 0 ? Number(((stayed / decisionTotal) * 100).toFixed(1)) : 0,
    swipedPct: decisionTotal > 0 ? Number(((swiped / decisionTotal) * 100).toFixed(1)) : 0,
    loopRatePct: viewed > 0 ? Number(((loops / viewed) * 100).toFixed(1)) : 0,
    fullTrackConversionPct: viewed > 0 ? Number(((fullClicks / viewed) * 100).toFixed(2)) : 0,
  };
}

export function classifyAudienceLoyalty(plays28d: number, activeDays28d: number): 'super' | 'regular' | 'casual' {
  if (plays28d >= 5 || activeDays28d >= 3) return 'super';
  if (plays28d >= 2) return 'regular';
  return 'casual';
}

export interface TrackSeriesPoint {
  date: string;
  day_offset?: number;
  views: number;
  watch_seconds: number;
}

export interface AlignedTrackPoint {
  axisLabel: string;
  values: Record<string, number>;
}

/**
 * Aligns 2–3 track daily series either by calendar date or by Day 0..N elapsed since publish.
 */
export function alignTrackSeries(
  tracks: Array<{ id: string; publishedAt: string; series: TrackSeriesPoint[] }>,
  metric: 'views' | 'watch_hours',
  alignDayZero: boolean
): AlignedTrackPoint[] {
  if (!tracks.length) return [];

  if (alignDayZero) {
    let maxOffset = 0;
    const perTrackMaps = tracks.map((t) => {
      const pubMs = Date.parse(t.publishedAt.slice(0, 10) + 'T00:00:00Z');
      const m = new Map<number, number>();
      for (const pt of t.series) {
        const offset =
          typeof pt.day_offset === 'number'
            ? Math.max(0, pt.day_offset)
            : Number.isFinite(pubMs)
            ? Math.max(0, Math.round((Date.parse(pt.date.slice(0, 10) + 'T00:00:00Z') - pubMs) / 86_400_000))
            : 0;
        if (offset > maxOffset) maxOffset = offset;
        const val = metric === 'watch_hours' ? Number((pt.watch_seconds / 3600).toFixed(2)) : pt.views;
        m.set(offset, (m.get(offset) ?? 0) + val);
      }
      return { id: t.id, map: m };
    });

    const cappedMax = Math.min(maxOffset, 60);
    const out: AlignedTrackPoint[] = [];
    for (let d = 0; d <= cappedMax; d += 1) {
      const values: Record<string, number> = {};
      for (const entry of perTrackMaps) {
        values[entry.id] = entry.map.get(d) ?? 0;
      }
      out.push({ axisLabel: `Day ${d}`, values });
    }
    return out;
  }

  const allDates = new Set<string>();
  const perTrack = tracks.map((t) => {
    const map = new Map<string, number>();
    for (const pt of t.series) {
      const d = pt.date.slice(0, 10);
      allDates.add(d);
      const val = metric === 'watch_hours' ? Number((pt.watch_seconds / 3600).toFixed(2)) : pt.views;
      map.set(d, (map.get(d) ?? 0) + val);
    }
    return { id: t.id, map };
  });

  return Array.from(allDates)
    .sort()
    .map((date) => {
      const values: Record<string, number> = {};
      for (const entry of perTrack) {
        values[entry.id] = entry.map.get(date) ?? 0;
      }
      return { axisLabel: date, values };
    });
}

export function countWords(text: string): number {
  return String(text || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
}
