import React, { useEffect, useMemo, useState } from 'react';
import type { StudioDateRange } from '../../../shared/telemetry';
import {
  fetchStudioCompareTracks,
  type StudioAudiencePayload,
  type StudioCompareTracksPayload,
  type StudioContentAnalyticsPayload,
  type StudioDateOptions,
  type StudioOverviewPayload,
} from '../studioApi';
import {
  formatStudioHours,
  formatStudioInt,
  getTitleTypographyStyle,
  STUDIO_MOTION,
  type StudioPalette,
} from '../studioTheme';
import { StudioTimeSeriesChart } from '../components/StudioTimeSeriesChart';
import { alignTrackSeries } from '../utils/analyticsEngine';
import { downloadAnalyticsExport } from '../utils/exportAnalytics';
import { SolarIcon } from '../../components/icons/SolarIcons';

type PivotDimension =
  | 'track'
  | 'country'
  | 'city'
  | 'traffic_source'
  | 'device'
  | 'playback_mode'
  | 'language';

export interface AdvancedModePageProps {
  palette: StudioPalette;
  accessToken: string;
  range: StudioDateRange;
  dateOpts?: StudioDateOptions;
  overview: StudioOverviewPayload | null;
  content: StudioContentAnalyticsPayload | null;
  audience: StudioAudiencePayload | null;
  onOpenTrackAnalytics: (trackId: string) => void;
}

const DIMENSIONS: Array<{ key: PivotDimension; label: string }> = [
  { key: 'track', label: 'Track' },
  { key: 'country', label: 'Country' },
  { key: 'city', label: 'City' },
  { key: 'traffic_source', label: 'Traffic source' },
  { key: 'device', label: 'Device' },
  { key: 'playback_mode', label: 'Playback mode' },
  { key: 'language', label: 'Language' },
];

export const AdvancedModePage: React.FC<AdvancedModePageProps> = ({
  palette,
  accessToken,
  range,
  dateOpts,
  overview,
  content,
  audience,
  onOpenTrackAnalytics,
}) => {
  const [dimension, setDimension] = useState<PivotDimension>('track');
  const [sortCol, setSortCol] = useState<'views' | 'watch_seconds' | 'secondary'>('views');
  const [sortAsc, setSortAsc] = useState(false);

  // Dual-metric overlay on channel series
  const [dualOverlay, setDualOverlay] = useState<'none' | 'watch_hours' | 'ctr'>('watch_hours');

  // Track-vs-Track comparison (2-3 tracks, Calendar OR Day 0)
  const availableTracks = overview?.top_tracks ?? [];
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [alignDayZero, setAlignDayZero] = useState(false);
  const [compareMetric, setCompareMetric] = useState<'views' | 'watch_hours'>('views');
  const [compareData, setCompareData] = useState<StudioCompareTracksPayload | null>(null);
  const [compareLoading, setCompareLoading] = useState(false);

  // Auto-select top 2 tracks when available
  useEffect(() => {
    if (selectedIds.length === 0 && availableTracks.length >= 2) {
      setSelectedIds(availableTracks.slice(0, 2).map((t) => t.id));
    }
  }, [availableTracks, selectedIds.length]);

  useEffect(() => {
    if (!accessToken || selectedIds.length < 2) {
      setCompareData(null);
      return;
    }
    let cancelled = false;
    setCompareLoading(true);
    void fetchStudioCompareTracks(accessToken, selectedIds, alignDayZero, range, dateOpts).then((res) => {
      if (cancelled) return;
      setCompareData(res.ok && res.data ? res.data : null);
      setCompareLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [accessToken, selectedIds, alignDayZero, range, dateOpts?.start, dateOpts?.end]);

  const toggleTrackId = (id: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 3) return [...prev.slice(1), id];
      return [...prev, id];
    });
  };

  // Dual-metric channel chart points
  const dualPoints = useMemo(() => {
    return (overview?.daily_series ?? []).map((pt) => ({
      date: pt.date,
      current: pt.views,
      secondary:
        dualOverlay === 'watch_hours'
          ? Number((pt.watch_seconds / 3600).toFixed(2))
          : dualOverlay === 'ctr'
          ? pt.impressions > 0
            ? Number(((pt.clicks / pt.impressions) * 100).toFixed(2))
            : 0
          : undefined,
    }));
  }, [overview, dualOverlay]);

  // Aligned multi-series comparison
  const alignedComparison = useMemo(() => {
    if (!compareData?.tracks?.length) return { points: [], multiSeries: [] };
    const aligned = alignTrackSeries(
      compareData.tracks.map((t) => ({
        id: t.id,
        publishedAt: t.created_at,
        series: t.series,
      })),
      compareMetric,
      alignDayZero
    );
    const points = aligned.map((row) => ({ date: row.axisLabel, current: 0 }));
    const multiSeries = compareData.tracks.map((t) => ({
      id: t.id,
      label: t.title,
      values: aligned.map((row) => row.values[t.id] ?? 0),
    }));
    return { points, multiSeries };
  }, [compareData, compareMetric, alignDayZero]);

  // Pivot table rows across selected dimension
  const pivotRows = useMemo(() => {
    let rows: Array<{
      id: string;
      label: string;
      views: number;
      watch_seconds: number;
      secondaryLabel: string;
      secondaryNum: number;
      trackId?: string;
    }> = [];

    if (dimension === 'track') {
      rows = (overview?.top_tracks ?? []).map((t) => ({
        id: t.id,
        label: t.title,
        views: t.views,
        watch_seconds: t.watch_seconds,
        secondaryLabel: `${t.avg_retention_pct.toFixed(1)}% retention`,
        secondaryNum: t.avg_retention_pct,
        trackId: t.id,
      }));
    } else if (dimension === 'country') {
      rows = (audience?.countries ?? []).map((c) => ({
        id: c.country_code,
        label: `${c.country_code} · ${c.country_name}`,
        views: c.views,
        watch_seconds: c.watch_seconds,
        secondaryLabel: `${c.share_pct.toFixed(1)}% share`,
        secondaryNum: c.share_pct,
      }));
    } else if (dimension === 'city') {
      rows = (audience?.countries ?? []).flatMap((c) =>
        c.cities.map((ct) => ({
          id: `${c.country_code}-${ct.city}`,
          label: `${ct.city} (${c.country_code})`,
          views: ct.views,
          watch_seconds: ct.watch_seconds,
          secondaryLabel: `${formatStudioHours(ct.watch_seconds)} hrs`,
          secondaryNum: ct.watch_seconds,
        }))
      );
    } else if (dimension === 'traffic_source') {
      rows = (content?.traffic_sources ?? []).map((s) => ({
        id: s.source,
        label: s.source.replace(/_/g, ' '),
        views: s.views,
        watch_seconds: s.views * s.avg_duration_sec,
        secondaryLabel: `${s.ctr_pct.toFixed(1)}% CTR`,
        secondaryNum: s.ctr_pct,
      }));
    } else if (dimension === 'device') {
      rows = (audience?.devices ?? []).map((d) => ({
        id: d.device_type,
        label: d.device_type,
        views: d.views,
        watch_seconds: 0,
        secondaryLabel: `${d.share_pct.toFixed(1)}% share`,
        secondaryNum: d.share_pct,
      }));
    } else if (dimension === 'playback_mode') {
      rows = (audience?.playback_modes ?? []).map((m) => ({
        id: m.playback_mode,
        label: m.playback_mode,
        views: m.views,
        watch_seconds: m.watch_seconds,
        secondaryLabel: `${m.share_pct.toFixed(1)}% share`,
        secondaryNum: m.share_pct,
      }));
    } else {
      rows = (audience?.content_languages ?? []).map((l) => ({
        id: l.language,
        label: l.language.toUpperCase(),
        views: l.views,
        watch_seconds: 0,
        secondaryLabel: `${l.share_pct.toFixed(1)}% share`,
        secondaryNum: l.share_pct,
      }));
    }

    rows.sort((a, b) => {
      const av = sortCol === 'views' ? a.views : sortCol === 'watch_seconds' ? a.watch_seconds : a.secondaryNum;
      const bv = sortCol === 'views' ? b.views : sortCol === 'watch_seconds' ? b.watch_seconds : b.secondaryNum;
      return sortAsc ? av - bv : bv - av;
    });
    return rows;
  }, [dimension, overview, content, audience, sortCol, sortAsc]);

  const toggleSort = (col: 'views' | 'watch_seconds' | 'secondary') => {
    if (sortCol === col) setSortAsc((x) => !x);
    else {
      setSortCol(col);
      setSortAsc(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 32 }}>
      {/* Header Bar with Dimension Selector + Export */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          borderBottom: `1px solid ${palette.border}`,
        }}
      >
        <div role="tablist" aria-label="Pivot dimension" style={{ display: 'flex', flexWrap: 'wrap', gap: 14 }}>
          {DIMENSIONS.map((d) => {
            const active = dimension === d.key;
            return (
              <button
                key={d.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setDimension(d.key)}
                style={{
                  height: 36,
                  padding: '0 2px',
                  border: 'none',
                  borderBottom: active ? `2px solid ${palette.accent}` : '2px solid transparent',
                  marginBottom: -1,
                  backgroundColor: 'transparent',
                  color: active ? palette.textPrimary : palette.textSecondary,
                  fontSize: 13,
                  fontWeight: active ? 600 : 500,
                  cursor: 'pointer',
                  transition: `color ${STUDIO_MOTION}, border-color ${STUDIO_MOTION}`,
                }}
              >
                {d.label}
              </button>
            );
          })}
        </div>

        <div style={{ display: 'inline-flex', gap: 4, paddingBottom: 6 }}>
          <button
            type="button"
            className="studio-btn-subtle"
            onClick={() => downloadAnalyticsExport('csv', { range, overview, audience, content })}
            style={{
              height: 30,
              padding: '0 10px',
              borderRadius: 6,
              border: 'none',
              backgroundColor: 'transparent',
              color: palette.textPrimary,
              fontSize: 12,
              fontWeight: 500,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
            }}
          >
            <SolarIcon name="export" weight="LineDuotone" size={14} color="currentColor" />
            <span>CSV</span>
          </button>
          <button
            type="button"
            className="studio-btn-subtle"
            onClick={() => downloadAnalyticsExport('json', { range, overview, audience, content })}
            style={{
              height: 30,
              padding: '0 10px',
              borderRadius: 6,
              border: 'none',
              backgroundColor: 'transparent',
              color: palette.textSecondary,
              fontSize: 12,
              fontWeight: 500,
              cursor: 'pointer',
            }}
          >
            JSON
          </button>
        </div>
      </div>

      {/* Dual-Metric Overlay Chart */}
      <section aria-label="Dual metric overlay">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 8 }}>
          <div style={{ fontSize: 15, fontWeight: 600, color: palette.textPrimary }}>
            Dual-metric overlay
          </div>
          <div style={{ display: 'inline-flex', gap: 12 }}>
            {(
              [
                { key: 'watch_hours', label: 'Views + Watch hrs' },
                { key: 'ctr', label: 'Views + CTR %' },
                { key: 'none', label: 'Views only' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setDualOverlay(opt.key)}
                style={{
                  height: 28,
                  padding: '0 2px',
                  border: 'none',
                  borderBottom: dualOverlay === opt.key ? `2px solid ${palette.accent}` : '2px solid transparent',
                  backgroundColor: 'transparent',
                  color: dualOverlay === opt.key ? palette.textPrimary : palette.textSecondary,
                  fontSize: 12,
                  fontWeight: dualOverlay === opt.key ? 600 : 500,
                  cursor: 'pointer',
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <StudioTimeSeriesChart
          points={dualPoints}
          palette={palette}
          valueLabel="Views"
          secondaryLabel={
            dualOverlay === 'watch_hours'
              ? 'Watch hrs'
              : dualOverlay === 'ctr'
              ? 'CTR %'
              : undefined
          }
          formatSecondaryValue={(v) =>
            dualOverlay === 'ctr' ? `${v.toFixed(2)}%` : `${v.toFixed(1)} hrs`
          }
          height={215}
        />
      </section>

      {/* Track vs. Track Comparison (Calendar Date OR Day 0) */}
      <section aria-label="Track comparison" style={{ paddingTop: 24, borderTop: `1px solid ${palette.border}` }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
          <div style={{ fontSize: 15, fontWeight: 600, color: palette.textPrimary }}>
            Compare up to 3 tracks
          </div>
          <div style={{ display: 'inline-flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
            <button
              type="button"
              onClick={() => setAlignDayZero(false)}
              style={{
                height: 28,
                padding: '0 2px',
                border: 'none',
                borderBottom: !alignDayZero ? `2px solid ${palette.accent}` : '2px solid transparent',
                backgroundColor: 'transparent',
                color: !alignDayZero ? palette.textPrimary : palette.textSecondary,
                fontSize: 12,
                fontWeight: !alignDayZero ? 600 : 500,
                cursor: 'pointer',
              }}
            >
              Calendar date
            </button>
            <button
              type="button"
              onClick={() => setAlignDayZero(true)}
              style={{
                height: 28,
                padding: '0 2px',
                border: 'none',
                borderBottom: alignDayZero ? `2px solid ${palette.accent}` : '2px solid transparent',
                backgroundColor: 'transparent',
                color: alignDayZero ? palette.textPrimary : palette.textSecondary,
                fontSize: 12,
                fontWeight: alignDayZero ? 600 : 500,
                cursor: 'pointer',
              }}
            >
              Day 0 (first 30d)
            </button>
            <button
              type="button"
              onClick={() => setCompareMetric((m) => (m === 'views' ? 'watch_hours' : 'views'))}
              style={{
                height: 28,
                padding: '0 10px',
                borderRadius: 6,
                border: 'none',
                backgroundColor: palette.surface2,
                color: palette.textPrimary,
                fontSize: 12,
                fontWeight: 500,
                cursor: 'pointer',
              }}
            >
              Metric: {compareMetric === 'views' ? 'Views' : 'Watch hrs'}
            </button>
          </div>
        </div>

        {/* Track Picker Strip */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 14 }}>
          {availableTracks.slice(0, 8).map((t) => {
            const idx = selectedIds.indexOf(t.id);
            const active = idx >= 0;
            const swatch = idx === 0 ? palette.accent : idx === 1 ? palette.textPrimary : palette.textSecondary;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => toggleTrackId(t.id)}
                style={{
                  height: 30,
                  padding: '0 12px',
                  borderRadius: 9999,
                  border: 'none',
                  backgroundColor: active ? palette.surface2 : 'transparent',
                  color: active ? palette.textPrimary : palette.textSecondary,
                  fontSize: 12,
                  fontWeight: active ? 600 : 500,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  maxWidth: 210,
                }}
              >
                {active ? (
                  <span style={{ width: 6, height: 6, borderRadius: '50%', backgroundColor: swatch, flexShrink: 0 }} />
                ) : null}
                <span dir="auto" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {t.title}
                </span>
              </button>
            );
          })}
        </div>

        {selectedIds.length < 2 ? (
          <div style={{ padding: '24px 0', textAlign: 'center', fontSize: 12.5, color: palette.textMuted }}>
            Select at least 2 tracks to compare performance trajectories
          </div>
        ) : (
          <StudioTimeSeriesChart
            points={alignedComparison.points}
            multiSeries={alignedComparison.multiSeries}
            palette={palette}
            valueLabel={compareMetric === 'views' ? 'Views' : 'Watch hrs'}
            formatValue={(v) => (compareMetric === 'watch_hours' ? `${v.toFixed(1)} hrs` : formatStudioInt(v))}
            loading={compareLoading}
            height={215}
          />
        )}
      </section>

      {/* Dense Sortable Pivot Table */}
      <section aria-label="Advanced pivot table" style={{ paddingTop: 24, borderTop: `1px solid ${palette.border}` }}>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5, fontVariantNumeric: 'tabular-nums' }}>
            <thead>
              <tr style={{ borderBottom: `1px solid ${palette.border}`, color: palette.textMuted }}>
                <th style={{ textAlign: 'left', padding: '10px 12px 10px 0', fontWeight: 500, textTransform: 'capitalize' }}>
                  {dimension.replace(/_/g, ' ')}
                </th>
                <th style={{ textAlign: 'right', padding: '10px 12px', fontWeight: 500 }}>
                  <button
                    type="button"
                    onClick={() => toggleSort('views')}
                    style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 4 }}
                  >
                    <span>Views</span>
                    {sortCol === 'views' ? <SolarIcon name={sortAsc ? 'arrow-up' : 'arrow-down'} weight="LineDuotone" size={12} color="currentColor" /> : null}
                  </button>
                </th>
                <th style={{ textAlign: 'right', padding: '10px 12px', fontWeight: 500 }}>
                  <button
                    type="button"
                    onClick={() => toggleSort('watch_seconds')}
                    style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 4 }}
                  >
                    <span>Watch time</span>
                    {sortCol === 'watch_seconds' ? <SolarIcon name={sortAsc ? 'arrow-up' : 'arrow-down'} weight="LineDuotone" size={12} color="currentColor" /> : null}
                  </button>
                </th>
                <th style={{ textAlign: 'right', padding: '10px 0 10px 12px', fontWeight: 500 }}>
                  <button
                    type="button"
                    onClick={() => toggleSort('secondary')}
                    style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 4 }}
                  >
                    <span>Metric</span>
                    {sortCol === 'secondary' ? <SolarIcon name={sortAsc ? 'arrow-up' : 'arrow-down'} weight="LineDuotone" size={12} color="currentColor" /> : null}
                  </button>
                </th>
              </tr>
            </thead>
            <tbody>
              {pivotRows.length === 0 ? (
                <tr>
                  <td colSpan={4} style={{ padding: '24px 0', textAlign: 'center', color: palette.textMuted }}>
                    No rows for this dimension
                  </td>
                </tr>
              ) : (
                pivotRows.map((row) => (
                  <tr
                    key={row.id}
                    className="studio-table-row"
                    onClick={() => row.trackId && onOpenTrackAnalytics(row.trackId)}
                    style={{
                      borderBottom: `1px solid ${palette.border}`,
                      cursor: row.trackId ? 'pointer' : 'default',
                    }}
                  >
                    <td
                      dir="auto"
                      style={{
                        padding: '10px 12px 10px 0',
                        color: palette.textPrimary,
                        maxWidth: 320,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                        ...getTitleTypographyStyle(row.label),
                      }}
                    >
                      {row.label}
                    </td>
                    <td style={{ textAlign: 'right', padding: '10px 12px', color: palette.textPrimary }}>
                      {formatStudioInt(row.views)}
                    </td>
                    <td style={{ textAlign: 'right', padding: '10px 12px', color: palette.textSecondary }}>
                      {row.watch_seconds > 0 ? `${formatStudioHours(row.watch_seconds)} hrs` : '—'}
                    </td>
                    <td style={{ textAlign: 'right', padding: '10px 0 10px 12px', color: palette.textSecondary }}>
                      {row.secondaryLabel}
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
