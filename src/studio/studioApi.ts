/**
 * Taffarus Creator Studio — Typed API Client (v2 Parity Engine)
 *
 * Strictly zero hardcoded fake/demo metric fallbacks:
 *  - Returns real server data or surfaces explicit HTTP error / 403 Access Denied states.
 *  - Uses keyset cursor pagination (`created_at, id`) for Content Manager & Community Inbox.
 */

import type { ContentFormat, StudioDateRange } from '../../shared/telemetry';
import { getApiOrigin } from '../platform/detect';
import { creatorSupabase } from '../services/creatorService';
import {
  normalizeOverviewPayload,
  normalizeTrackAnalyticsPayload,
  normalizeAudiencePayload,
  normalizeContentAnalyticsPayload,
  normalizeLatestBenchmarkPayload,
  normalizeCompareTracksPayload,
  type StudioDailyPoint,
  type StudioRealtimeBucket,
  type StudioTrackSummary,
  type StudioFormatSummaryItem,
  type StudioLatestBenchmarkPayload,
  type StudioOverviewPayload,
  type StudioTrackAnalyticsPayload,
  type StudioAudiencePayload,
  type StudioContentAnalyticsPayload,
  type StudioCompareTracksPayload,
  type StudioRetentionBucket,
  type StudioSearchTermRow,
  type StudioExternalSourceRow,
  type StudioSuggestedTrackRow,
  type StudioPlaylistSourceRow,
  type StudioThumbnailExperimentRow,
} from './studioNormalizers';

export {
  normalizeOverviewPayload,
  normalizeTrackAnalyticsPayload,
  normalizeAudiencePayload,
  normalizeContentAnalyticsPayload,
  normalizeLatestBenchmarkPayload,
  normalizeCompareTracksPayload,
  type StudioDailyPoint,
  type StudioRealtimeBucket,
  type StudioTrackSummary,
  type StudioFormatSummaryItem,
  type StudioLatestBenchmarkPayload,
  type StudioOverviewPayload,
  type StudioTrackAnalyticsPayload,
  type StudioAudiencePayload,
  type StudioContentAnalyticsPayload,
  type StudioCompareTracksPayload,
  type StudioRetentionBucket,
  type StudioSearchTermRow,
  type StudioExternalSourceRow,
  type StudioSuggestedTrackRow,
  type StudioPlaylistSourceRow,
  type StudioThumbnailExperimentRow,
};

export interface StudioDateOptions {
  start?: string;
  end?: string;
}

export interface ContentKeysetCursor {
  created_at: string;
  id: string;
}

export interface ContentManagerPageResult {
  items: StudioTrackSummary[];
  nextCursor: ContentKeysetCursor | null;
  hasMore: boolean;
}

export interface ApiFetchResult<T> {
  ok: boolean;
  status: number;
  data?: T;
  error?: string;
}

function buildRangeQuery(range: string, dateOpts?: StudioDateOptions): string {
  const qs = new URLSearchParams({ range });
  if (dateOpts?.start) qs.set('start', dateOpts.start);
  if (dateOpts?.end) qs.set('end', dateOpts.end);
  return qs.toString();
}

async function studioAuthFetch<T>(
  path: string,
  accessToken: string,
  init: RequestInit = {}
): Promise<ApiFetchResult<T>> {
  try {
    const res = await fetch(`${getApiOrigin().replace(/\/+$/, '')}${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
        ...(init.headers || {}),
      },
    });
    const json = await res.json().catch(() => null);
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        error: json?.error || (res.status === 403 ? 'Access Denied' : `Request failed (${res.status})`),
      };
    }
    return {
      ok: true,
      status: res.status,
      data: (json?.data ?? json) as T,
    };
  } catch (err: any) {
    return {
      ok: false,
      status: 0,
      error: err?.message || 'Network error',
    };
  }
}

export async function fetchStudioOverview(
  accessToken: string,
  range: StudioDateRange,
  dateOpts?: StudioDateOptions
): Promise<ApiFetchResult<StudioOverviewPayload>> {
  const res = await studioAuthFetch<any>(
    `/api/studio/overview?${buildRangeQuery(range, dateOpts)}`,
    accessToken
  );
  return res.ok && res.data ? { ...res, data: normalizeOverviewPayload(res.data) } : res;
}

export async function fetchStudioTrackAnalytics(
  accessToken: string,
  trackId: string,
  range: string,
  dateOpts?: StudioDateOptions
): Promise<ApiFetchResult<StudioTrackAnalyticsPayload>> {
  const res = await studioAuthFetch<any>(
    `/api/studio/tracks/${encodeURIComponent(trackId)}/analytics?${buildRangeQuery(range, dateOpts)}`,
    accessToken
  );
  return res.ok && res.data ? { ...res, data: normalizeTrackAnalyticsPayload(res.data) } : res;
}

export async function fetchStudioAudience(
  accessToken: string,
  range: StudioDateRange,
  dateOpts?: StudioDateOptions
): Promise<ApiFetchResult<StudioAudiencePayload>> {
  const res = await studioAuthFetch<any>(
    `/api/studio/audience?${buildRangeQuery(range, dateOpts)}`,
    accessToken
  );
  return res.ok && res.data ? { ...res, data: normalizeAudiencePayload(res.data) } : res;
}

export async function fetchStudioContentAnalytics(
  accessToken: string,
  format: 'all' | ContentFormat,
  range: StudioDateRange,
  dateOpts?: StudioDateOptions
): Promise<ApiFetchResult<StudioContentAnalyticsPayload>> {
  const qs = new URLSearchParams({ range, format });
  if (dateOpts?.start) qs.set('start', dateOpts.start);
  if (dateOpts?.end) qs.set('end', dateOpts.end);
  const res = await studioAuthFetch<any>(`/api/studio/content?${qs.toString()}`, accessToken);
  return res.ok && res.data ? { ...res, data: normalizeContentAnalyticsPayload(res.data) } : res;
}

export async function fetchStudioLatestBenchmark(
  accessToken: string
): Promise<ApiFetchResult<StudioLatestBenchmarkPayload | null>> {
  const res = await studioAuthFetch<any>('/api/studio/latest-benchmark', accessToken);
  return res.ok ? { ...res, data: normalizeLatestBenchmarkPayload(res.data) } : res;
}

export async function fetchStudioCompareTracks(
  accessToken: string,
  trackIds: string[],
  alignDayZero: boolean,
  range: StudioDateRange,
  dateOpts?: StudioDateOptions
): Promise<ApiFetchResult<StudioCompareTracksPayload>> {
  const qs = new URLSearchParams({
    ids: trackIds.slice(0, 3).join(','),
    align: alignDayZero ? 'day0' : 'calendar',
    range,
  });
  if (dateOpts?.start) qs.set('start', dateOpts.start);
  if (dateOpts?.end) qs.set('end', dateOpts.end);
  const res = await studioAuthFetch<any>(`/api/studio/compare?${qs.toString()}`, accessToken);
  return res.ok && res.data ? { ...res, data: normalizeCompareTracksPayload(res.data) } : res;
}

/**
 * Keyset-paginated Content Manager loader (`created_at, id` cursor — zero OFFSET).
 */
export async function fetchCreatorContentPage(params: {
  creatorId: string;
  limit?: number;
  cursor?: ContentKeysetCursor | null;
  search?: string;
  visibility?: 'all' | 'public' | 'unlisted' | 'private';
  mediaType?: 'all' | 'audio' | 'video' | 'clip';
  status?: 'all' | 'published' | 'processing' | 'under_review' | 'rejected';
  sort?: 'newest' | 'views' | 'watch_time' | 'likes' | 'ctr';
}): Promise<ApiFetchResult<ContentManagerPageResult>> {
  const limit = Math.min(50, Math.max(10, params.limit ?? 25));
  try {
    // Select only columns guaranteed to exist on public.tracks (Aeon + Supabase)
    let query = creatorSupabase
      .from('tracks')
      .select(
        'id,title,cover_url,duration_sec,created_at,status,media_type,clip_source,moderation_status,category_slug,language,views_count,watch_time_seconds,likes_count,saves_count,shares_count,impressions_count,ctr_pct'
      )
      .eq('uploaded_by', params.creatorId);

    if (params.search && params.search.trim()) {
      query = query.ilike('title', `%${params.search.trim()}%`);
    }
    if (params.mediaType && params.mediaType !== 'all') {
      if (params.mediaType === 'clip') {
        query = query.eq('clip_source', 'native_clip');
      } else {
        query = query.eq('media_type', params.mediaType);
      }
    }
    if (params.status && params.status !== 'all') {
      if (params.status === 'processing') {
        query = query.eq('moderation_status', 'scanning');
      } else if (params.status === 'under_review') {
        query = query.eq('moderation_status', 'under_review');
      } else if (params.status === 'rejected') {
        query = query.eq('status', 'rejected');
      } else {
        query = query.eq('status', 'live');
      }
    }

    // Keyset pagination strictly via (created_at, id) — never OFFSET
    if (params.cursor) {
      query = query.or(
        `created_at.lt.${params.cursor.created_at},and(created_at.eq.${params.cursor.created_at},id.lt.${params.cursor.id})`
      );
    }

    if (params.sort === 'views') {
      query = query.order('views_count', { ascending: false }).order('id', { ascending: false });
    } else if (params.sort === 'watch_time') {
      query = query.order('watch_time_seconds', { ascending: false }).order('id', { ascending: false });
    } else if (params.sort === 'likes') {
      query = query.order('likes_count', { ascending: false }).order('id', { ascending: false });
    } else if (params.sort === 'ctr') {
      query = query.order('ctr_pct', { ascending: false }).order('id', { ascending: false });
    } else {
      query = query.order('created_at', { ascending: false }).order('id', { ascending: false });
    }

    const { data, error } = await query.limit(limit + 1);
    if (error) {
      return { ok: false, status: 500, error: error.message };
    }

    const rows = Array.isArray(data) ? data : [];
    const hasMore = rows.length > limit;
    const pageRows = hasMore ? rows.slice(0, limit) : rows;

    const items: StudioTrackSummary[] = pageRows.map((r: any) => {
      const impressions = Number(r.impressions_count) || 0;
      const ctrPct = Number(r.ctr_pct) || 0;
      const clicks = impressions > 0 ? Math.round((impressions * ctrPct) / 100) : 0;
      const views = Number(r.views_count) || 0;
      const watchSec = Number(r.watch_time_seconds) || 0;
      const dur = Number(r.duration_sec) || 0;
      const avgRetention =
        views > 0 && dur > 0 ? Math.min(100, Number((((watchSec / views) / dur) * 100).toFixed(1))) : 0;
      const effectiveModStatus =
        r.status === 'rejected' ? 'rejected' : r.moderation_status || 'published';

      return {
        id: r.id,
        title: r.title || 'Untitled',
        description: '',
        cover_url: r.cover_url ?? null,
        duration_sec: dur,
        created_at: r.created_at,
        visibility: 'public',
        media_type: (r.media_type || 'audio') as 'audio' | 'video',
        content_format: r.clip_source === 'native_clip' ? 'clip' : (r.media_type === 'video' ? 'video' : 'audio'),
        moderation_status: effectiveModStatus,
        category_slug: r.category_slug || 'naat',
        content_language: r.language || 'ur',
        views,
        watch_seconds: watchSec,
        avg_retention_pct: avgRetention,
        likes: Number(r.likes_count) || 0,
        saves: Number(r.saves_count) || 0,
        shares: Number(r.shares_count) || 0,
        impressions,
        clicks,
        ctr_pct: Number(ctrPct.toFixed(2)),
      };
    });

    const last = pageRows[pageRows.length - 1];
    return {
      ok: true,
      status: 200,
      data: {
        items,
        hasMore,
        nextCursor: hasMore && last ? { created_at: last.created_at, id: last.id } : null,
      },
    };
  } catch (err: any) {
    return { ok: false, status: 500, error: err?.message || 'Failed to load content' };
  }
}

export async function updateTracksVisibility(
  trackIds: string[],
  _visibility: 'public' | 'unlisted' | 'private',
  _creatorId: string
): Promise<{ ok: boolean; error?: string }> {
  if (trackIds.length === 0) return { ok: true };
  return { ok: false, error: 'Visibility controls are not supported on the current tracks schema.' };
}

export async function updateTrackMetadata(
  trackId: string,
  creatorId: string,
  patch: {
    title?: string;
    description?: string;
    category_slug?: string;
    content_language?: string;
    visibility?: 'public' | 'unlisted' | 'private';
    cover_url?: string | null;
  }
): Promise<{ ok: boolean; error?: string }> {
  const dbPatch: Record<string, any> = {};
  if (patch.title !== undefined) dbPatch.title = patch.title;
  if (patch.category_slug !== undefined) dbPatch.category_slug = patch.category_slug;
  if (patch.content_language !== undefined) dbPatch.language = patch.content_language;
  if (patch.cover_url !== undefined) dbPatch.cover_url = patch.cover_url;
  if (Object.keys(dbPatch).length === 0) return { ok: true };

  const { error } = await creatorSupabase
    .from('tracks')
    .update(dbPatch)
    .eq('id', trackId)
    .eq('uploaded_by', creatorId);
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function deleteCreatorTracks(
  trackIds: string[],
  accessToken: string,
  creatorId: string
): Promise<{ ok: boolean; error?: string }> {
  if (trackIds.length === 0) return { ok: true };
  for (const id of trackIds) {
    try {
      const res = await fetch(`${getApiOrigin().replace(/\/+$/, '')}/api/uploads/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (res.ok) continue;
    } catch {
      // fallback below
    }
    const { error } = await creatorSupabase
      .from('tracks')
      .delete()
      .eq('id', id)
      .eq('uploaded_by', creatorId);
    if (error) return { ok: false, error: error.message };
  }
  return { ok: true };
}
