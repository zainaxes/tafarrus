/**
 * Taffarus Creator Studio — Zero-Latency Client-Side CSV & JSON Analytics Exporter
 *
 * Guarantees:
 *  - Prepends UTF-8 BOM (`\uFEFF`) so Arabic/Urdu titles open cleanly in Excel.
 *  - Properly escapes commas, double-quotes, and newlines per RFC 4180.
 *  - Executes entirely client-side in <100ms with zero server round-trip.
 */

import type {
  StudioAudiencePayload,
  StudioContentAnalyticsPayload,
  StudioOverviewPayload,
} from '../studioApi';

export const UTF8_BOM = '\uFEFF';

export function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCsvDocument(headers: string[], rows: Array<Array<unknown>>): string {
  const lines: string[] = [headers.map(escapeCsvCell).join(',')];
  for (const row of rows) {
    lines.push(row.map(escapeCsvCell).join(','));
  }
  return `${UTF8_BOM}${lines.join('\r\n')}\r\n`;
}

export function buildStudioAnalyticsCsv(params: {
  range: string;
  overview?: StudioOverviewPayload | null;
  audience?: StudioAudiencePayload | null;
  content?: StudioContentAnalyticsPayload | null;
}): string {
  const rows: Array<Array<unknown>> = [];

  if (params.overview?.daily_series?.length) {
    for (const d of params.overview.daily_series) {
      rows.push([
        'daily_series',
        d.date,
        d.views,
        d.watch_seconds,
        d.impressions,
        d.clicks,
        d.likes,
        d.saves,
        d.shares,
        d.followers_gained,
      ]);
    }
  }

  if (params.overview?.top_tracks?.length) {
    for (const t of params.overview.top_tracks) {
      rows.push([
        'top_track',
        t.title,
        t.views,
        t.watch_seconds,
        t.impressions,
        t.clicks,
        t.likes,
        t.saves,
        t.shares,
        `${t.avg_retention_pct}%`,
      ]);
    }
  }

  if (params.content?.traffic_sources?.length) {
    for (const src of params.content.traffic_sources) {
      rows.push([
        'traffic_source',
        src.source,
        src.views,
        src.avg_duration_sec,
        `${src.share_pct}%`,
        src.impressions,
        `${src.ctr_pct}%`,
        '',
        '',
        '',
      ]);
    }
  }

  if (params.content?.search_terms?.length) {
    for (const term of params.content.search_terms) {
      rows.push([
        'search_term',
        term.query,
        term.views,
        term.watch_seconds,
        term.impressions,
        '',
        '',
        '',
        '',
        '',
      ]);
    }
  }

  if (params.content?.external_sources?.length) {
    for (const ext of params.content.external_sources) {
      rows.push(['external_source', ext.source_name, ext.views, ext.watch_seconds, '', '', '', '', '', '']);
    }
  }

  if (params.content?.playlist_sources?.length) {
    for (const pl of params.content.playlist_sources) {
      rows.push(['playlist_source', pl.playlist_name, pl.views, pl.watch_seconds, '', '', '', '', '', '']);
    }
  }

  if (params.content?.clips) {
    const c = params.content.clips;
    rows.push([
      'clips_summary',
      'clips',
      c.viewed,
      c.shown_in_feed,
      `${c.stayed_pct}%`,
      `${c.swiped_pct}%`,
      `${c.loop_rate_pct}%`,
      c.full_track_clicks,
      c.exports_9_16,
      `${c.full_track_conversion_pct}%`,
    ]);
  }

  if (params.audience?.countries?.length) {
    for (const c of params.audience.countries) {
      rows.push([
        'geo_country',
        `${c.country_code} - ${c.country_name}`,
        c.views,
        c.watch_seconds,
        `${c.share_pct}%`,
        '',
        '',
        '',
        '',
        '',
      ]);
      for (const city of c.cities) {
        rows.push([
          'geo_city',
          `${c.country_code} / ${city.city}`,
          city.views,
          city.watch_seconds,
          '',
          '',
          '',
          '',
          '',
          '',
        ]);
      }
    }
  }

  if (params.audience?.playback_modes?.length) {
    for (const m of params.audience.playback_modes) {
      rows.push(['playback_mode', m.playback_mode, m.views, m.watch_seconds, `${m.share_pct}%`, '', '', '', '', '']);
    }
  }

  if (params.audience?.surfaces?.length) {
    for (const s of params.audience.surfaces) {
      rows.push(['app_surface', s.app_surface, s.views, s.avg_duration_sec, `${s.share_pct}%`, '', '', '', '', '']);
    }
  }

  if (params.audience?.content_languages?.length) {
    for (const l of params.audience.content_languages) {
      rows.push(['content_language', l.language, l.views, '', `${l.share_pct}%`, '', '', '', '', '']);
    }
  }

  if (params.audience?.loyalty_segments) {
    const ls = params.audience.loyalty_segments;
    rows.push(['loyalty_segment', 'super_listeners', ls.super_listeners, '', '', '', '', '', '', '']);
    rows.push(['loyalty_segment', 'regular_listeners', ls.regular_listeners, '', '', '', '', '', '', '']);
    rows.push(['loyalty_segment', 'casual_listeners', ls.casual_listeners, '', '', '', '', '', '', '']);
  }

  return buildCsvDocument(
    [
      'section',
      'label_or_date',
      'views',
      'watch_seconds_or_avg',
      'impressions_or_share',
      'clicks',
      'likes',
      'saves',
      'shares',
      'followers_or_retention',
    ],
    rows
  );
}

export function triggerClientFileDownload(
  filename: string,
  content: string,
  mimeType: string
): boolean {
  if (typeof document === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined') {
    return false;
  }
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

export function downloadAnalyticsExport(
  format: 'csv' | 'json',
  params: {
    range: string;
    overview?: StudioOverviewPayload | null;
    audience?: StudioAudiencePayload | null;
    content?: StudioContentAnalyticsPayload | null;
  }
): boolean {
  const stamp = new Date().toISOString().slice(0, 10);
  if (format === 'json') {
    const json = JSON.stringify(
      {
        exported_at: new Date().toISOString(),
        range: params.range,
        overview: params.overview ?? null,
        audience: params.audience ?? null,
        content: params.content ?? null,
      },
      null,
      2
    );
    return triggerClientFileDownload(
      `taffarus-studio-${params.range}-${stamp}.json`,
      json,
      'application/json;charset=utf-8'
    );
  }

  const csv = buildStudioAnalyticsCsv(params);
  return triggerClientFileDownload(
    `taffarus-studio-${params.range}-${stamp}.csv`,
    csv,
    'text/csv;charset=utf-8'
  );
}
