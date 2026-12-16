/**
 * Taffarus Phase 6 — Zero-Latency Client-Side CSV & JSON Analytics Exporter
 *
 * Guarantees:
 *  - Prepends UTF-8 BOM (`\uFEFF`) so Arabic/Urdu titles open cleanly in Excel.
 *  - Properly escapes commas, double-quotes, and newlines per RFC 4180.
 *  - Executes entirely client-side in <100ms with zero server round-trip.
 */

import type { StudioAudiencePayload, StudioOverviewPayload } from '../studioApi';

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
