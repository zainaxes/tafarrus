/**
 * Taffarus Creator Studio — Pure RPC Payload Normalizers & Types (v2)
 *
 * Kept strictly pure (zero react-native / Supabase client imports) so both
 * runtime Studio UI and Node unit tests share one canonical implementation.
 */

import type {
  ContentFormat,
  RetentionSegment,
  StudioDateRange,
} from '../../shared/telemetry';
import {
  applyPrivacyThreshold,
  computeLikeDislikeRatio,
  computeStreamsPerListener,
} from './utils/analyticsEngine';

export interface StudioDailyPoint {
  date: string;
  views: number;
  watch_seconds: number;
  impressions: number;
  clicks: number;
  likes: number;
  saves: number;
  shares: number;
  followers_gained: number;
  unique_viewers: number;
  returning_viewers: number;
  completed_views?: number;
}

export interface StudioRealtimeBucket {
  bucket: string;
  views: number;
  watch_seconds?: number;
}

export interface StudioTrackSummary {
  id: string;
  title: string;
  cover_url: string | null;
  duration_sec: number;
  created_at: string;
  visibility?: 'public' | 'unlisted' | 'private';
  media_type?: 'audio' | 'video';
  content_format?: ContentFormat;
  moderation_status?: string;
  category_slug?: string;
  content_language?: string;
  description?: string | null;
  views: number;
  watch_seconds: number;
  avg_retention_pct: number;
  completion_rate_pct?: number;
  likes: number;
  dislikes?: number;
  like_vs_dislike_pct?: number;
  saves: number;
  shares: number;
  playlist_adds?: number;
  offline_downloads?: number;
  followers_gained?: number;
  followers_lost?: number;
  impressions: number;
  clicks: number;
  ctr_pct: number;
}

export interface StudioFormatSummaryItem {
  format: ContentFormat;
  items_count: number;
  views: number;
  watch_seconds: number;
  impressions: number;
  clicks: number;
  ctr_pct: number;
}

export interface StudioLatestBenchmarkPayload {
  track_id: string;
  title: string;
  cover_url: string | null;
  published_at: string;
  elapsed_days: number;
  rank_of_10: number;
  cohort_size: number;
  views: number;
  ctr_pct: number;
  avg_duration_sec: number;
  typical_views_min: number;
  typical_views_max: number;
  typical_ctr_min: number;
  typical_ctr_max: number;
  typical_duration_min: number;
  typical_duration_max: number;
}

export interface StudioOverviewPayload {
  creator_id: string;
  range: StudioDateRange;
  kpis: {
    views: number;
    prev_views: number;
    unique_listeners?: number;
    prev_unique_listeners?: number;
    streams_per_listener?: number;
    watch_seconds: number;
    prev_watch_seconds: number;
    avg_view_duration_sec?: number;
    completion_rate_pct?: number;
    early_skip_rate_pct?: number;
    followers_net: number;
    prev_followers_net: number;
    followers_gained?: number;
    followers_lost?: number;
    followers_total: number;
    impressions: number;
    prev_impressions: number;
    clicks: number;
    ctr_pct: number;
    likes?: number;
    dislikes?: number;
    like_vs_dislike_pct?: number;
    saves?: number;
    shares?: number;
    comments?: number;
    playlist_adds?: number;
    offline_downloads?: number;
  };
  daily_series: StudioDailyPoint[];
  prev_daily_series: StudioDailyPoint[];
  realtime: {
    concurrent_now: number;
    followers_total?: number;
    top_source?: string;
    top_countries?: Array<{ country_code: string; listeners: number }>;
    last_60m: StudioRealtimeBucket[];
    last_48h: StudioRealtimeBucket[];
    top_live_tracks: Array<{
      track_id: string;
      title: string;
      cover_url: string | null;
      views_60m: number;
      views_48h: number;
    }>;
  };
  top_tracks: StudioTrackSummary[];
  format_summary?: StudioFormatSummaryItem[];
  latest_benchmark?: StudioLatestBenchmarkPayload | null;
}

export interface StudioRetentionBucket {
  bucket_index: number;
  unique_reached_count: number;
  total_hits_count: number;
}

export interface StudioSearchTermRow {
  query: string;
  views: number;
  impressions: number;
  watch_seconds: number;
}

export interface StudioExternalSourceRow {
  source_name: string;
  views: number;
  watch_seconds: number;
}

export interface StudioSuggestedTrackRow {
  source_track_id: string;
  source_title: string;
  views: number;
  watch_seconds: number;
}

export interface StudioPlaylistSourceRow {
  playlist_id: string;
  playlist_name: string;
  views: number;
  watch_seconds: number;
}

export interface StudioThumbnailExperimentRow {
  track_id?: string;
  track_title?: string;
  variant_id: string;
  label: string;
  thumbnail_url: string | null;
  impressions: number;
  clicks: number;
  ctr_pct: number;
  watch_seconds: number;
  is_winner: boolean;
}

export interface StudioTrackAnalyticsPayload {
  track: {
    id: string;
    title: string;
    cover_url: string | null;
    duration_sec: number;
    created_at: string;
    visibility: 'public' | 'unlisted' | 'private';
    audio_url?: string | null;
    media_type?: 'audio' | 'video';
    content_format?: ContentFormat;
    views_count: number;
    likes_count: number;
    saves_count: number;
    shares_count: number;
    comments_count: number;
  };
  range: string;
  kpis: {
    views: number;
    prev_views: number;
    watch_seconds: number;
    prev_watch_seconds: number;
    avg_view_duration_sec: number;
    avg_percent_viewed: number;
    completion_rate_pct?: number;
    early_skip_rate_pct?: number;
    followers_gained: number;
    followers_lost?: number;
    impressions: number;
    clicks: number;
    ctr_pct: number;
    views_from_impressions: number;
    watch_seconds_from_impressions: number;
    likes: number;
    dislikes?: number;
    like_rate_pct: number;
    like_vs_dislike_pct?: number;
    saves: number;
    shares: number;
    comments: number;
    playlist_adds?: number;
    offline_downloads?: number;
  };
  daily_series: StudioDailyPoint[];
  prev_daily_series: StudioDailyPoint[];
  realtime: {
    concurrent_now: number;
    last_60m: StudioRealtimeBucket[];
    last_48h: StudioRealtimeBucket[];
  };
  traffic_sources: Array<{
    source: string;
    views: number;
    share_pct: number;
    impressions: number;
    clicks: number;
    ctr_pct: number;
    avg_duration_sec: number;
  }>;
  retention_buckets: StudioRetentionBucket[];
  segmented_retention?: Partial<Record<RetentionSegment, StudioRetentionBucket[]>>;
  relative_retention_median?: Array<{ bucket_index: number; median_pct: number }>;
  search_terms?: StudioSearchTermRow[];
  external_sources?: StudioExternalSourceRow[];
  playlist_sources?: StudioPlaylistSourceRow[];
  thumbnail_experiments?: StudioThumbnailExperimentRow[];
  shares_by_channel: Array<{
    channel: string;
    count: number;
    share_pct: number;
  }>;
  countries: Array<{
    country_code: string;
    country_name: string;
    views: number;
    share_pct: number;
    watch_seconds: number;
    cities: Array<{
      city: string;
      views: number;
      watch_seconds: number;
    }>;
  }>;
  new_vs_returning: {
    new_viewers: number;
    returning_viewers: number;
  };
  devices: Array<{ device_type: string; views: number; share_pct: number }>;
  surfaces: Array<{ app_surface: string; views: number; share_pct: number; avg_duration_sec: number }>;
  content_languages: Array<{ language: string; views: number; share_pct: number }>;
}

export interface StudioAudiencePayload {
  creator_id: string;
  range: StudioDateRange;
  summary: {
    unique_viewers: number;
    returning_viewers: number;
    new_viewers: number;
    returning_ratio_pct: number;
    notification_bell_rate_pct: number;
    followers_total: number;
    followers_bell_enabled: number;
    follower_watch_pct?: number;
    non_follower_watch_pct?: number;
  };
  loyalty_segments?: {
    super_listeners: number;
    regular_listeners: number;
    casual_listeners: number;
  };
  notification_health?: {
    bell_opt_in_pct: number;
    sent: number;
    clicked: number;
    watched: number;
    ctr_pct: number;
  };
  follower_growth_sources?: Array<{
    source: string;
    gained: number;
    lost: number;
    net: number;
  }>;
  daily_loyalty: Array<{
    date: string;
    new_viewers: number;
    returning_viewers: number;
  }>;
  active_hours_utc: Array<{
    day_of_week_utc: number;
    hour_utc: number;
    sessions: number;
  }>;
  countries: Array<{
    country_code: string;
    country_name: string;
    views: number;
    share_pct: number;
    watch_seconds: number;
    avg_duration_sec: number;
    cities: Array<{
      city: string;
      views: number;
      watch_seconds: number;
    }>;
  }>;
  surfaces: Array<{
    app_surface: string;
    views: number;
    share_pct: number;
    avg_duration_sec: number;
  }>;
  devices: Array<{
    device_type: string;
    views: number;
    share_pct: number;
  }>;
  playback_modes?: Array<{
    playback_mode: string;
    views: number;
    watch_seconds: number;
    share_pct: number;
  }>;
  content_languages: Array<{
    language: string;
    views: number;
    share_pct: number;
  }>;
  app_languages: Array<{
    language: string;
    views: number;
    share_pct: number;
  }>;
}

export interface StudioContentAnalyticsPayload {
  range: string;
  format: 'all' | ContentFormat;
  funnel: {
    impressions: number;
    clicks: number;
    ctr_pct: number;
    views_from_impressions: number;
    watch_seconds_from_impressions: number;
  };
  traffic_sources: Array<{
    source: string;
    views: number;
    share_pct: number;
    impressions: number;
    ctr_pct: number;
    avg_duration_sec: number;
  }>;
  search_terms: StudioSearchTermRow[];
  external_sources: StudioExternalSourceRow[];
  suggested_tracks: StudioSuggestedTrackRow[];
  playlist_sources: StudioPlaylistSourceRow[];
  clips: {
    shown_in_feed: number;
    viewed: number;
    stayed: number;
    swiped_away: number;
    stayed_pct: number;
    swiped_pct: number;
    loops: number;
    loop_rate_pct: number;
    full_track_clicks: number;
    full_track_conversion_pct: number;
    exports_9_16: number;
  };
  thumbnail_experiments: StudioThumbnailExperimentRow[];
}

export interface StudioCompareTracksPayload {
  align_day_zero: boolean;
  range: string;
  tracks: Array<{
    id: string;
    title: string;
    cover_url: string | null;
    created_at: string;
    content_format: ContentFormat;
    series: Array<{
      label: string;
      day_offset: number;
      date: string;
      views: number;
      watch_seconds: number;
      impressions: number;
      clicks: number;
      likes: number;
      saves: number;
    }>;
  }>;
}

function normalizeDailyPoint(raw: any): StudioDailyPoint {
  return {
    date: String(raw?.date ?? raw?.day ?? ''),
    views: Number(raw?.views ?? 0),
    watch_seconds: Number(raw?.watch_seconds ?? raw?.watch_time_seconds ?? 0),
    impressions: Number(raw?.impressions ?? 0),
    clicks: Number(raw?.clicks ?? 0),
    likes: Number(raw?.likes ?? raw?.likes_delta ?? 0),
    saves: Number(raw?.saves ?? raw?.saves_delta ?? 0),
    shares: Number(raw?.shares ?? raw?.shares_delta ?? 0),
    followers_gained: Number(raw?.followers_gained ?? 0),
    unique_viewers: Number(raw?.unique_viewers ?? 0),
    returning_viewers: Number(raw?.returning_viewers ?? 0),
    completed_views: Number(raw?.completed_views ?? 0),
  };
}

function normalizeRealtimeBuckets(rows: any[] | undefined): StudioRealtimeBucket[] {
  if (!Array.isArray(rows)) return [];
  return rows.map((r) => ({
    bucket: String(r?.bucket ?? r?.minute_bucket ?? r?.hour_bucket ?? ''),
    views: Number(r?.views ?? 0),
    watch_seconds: Number(r?.watch_seconds ?? r?.watch_time_seconds ?? 0),
  }));
}

function normalizeRetentionList(rows: any): StudioRetentionBucket[] {
  if (!Array.isArray(rows)) return [];
  return rows.map((b: any) => ({
    bucket_index: Number(b?.bucket_index ?? b?.bucket_pct ?? 0),
    unique_reached_count: Number(b?.unique_reached_count ?? b?.active_sessions ?? 0),
    total_hits_count: Number(
      b?.total_hits_count ?? (Number(b?.active_sessions ?? 0) + Number(b?.replay_hits ?? 0))
    ),
  }));
}

function normalizePrivacyCities(
  rawCities: any[]
): Array<{ city: string; views: number; watch_seconds: number }> {
  const mapped = rawCities.map((ct: any) => ({
    city: String(ct?.city ?? 'Unknown'),
    views: Number(ct?.views ?? 0),
    watch_seconds: Number(ct?.watch_seconds ?? ct?.watch_time_seconds ?? 0),
  }));
  return applyPrivacyThreshold(
    mapped,
    (c) => c.city,
    (_base, label, totals) => ({
      city: label,
      views: totals.views,
      watch_seconds: totals.watch_seconds,
    }),
    5,
    'Other'
  );
}

function normalizePrivacySearchTerms(rawTerms: any[]): StudioSearchTermRow[] {
  const mapped: StudioSearchTermRow[] = rawTerms.map((s: any) => ({
    query: String(s?.query ?? ''),
    views: Number(s?.views ?? 0),
    impressions: Number(s?.impressions ?? 0),
    watch_seconds: Number(s?.watch_seconds ?? 0),
  }));
  return applyPrivacyThreshold(
    mapped,
    (s) => s.query,
    (_base, label, totals) => ({
      query: label,
      views: totals.views,
      impressions: totals.impressions,
      watch_seconds: totals.watch_seconds,
    }),
    5,
    'Other'
  );
}

function readKpiPair(field: any, flatCurrent?: any, flatPrev?: any): { current: number; previous: number } {
  if (field && typeof field === 'object' && ('current' in field || 'previous' in field)) {
    return {
      current: Number(field.current ?? 0),
      previous: Number(field.previous ?? 0),
    };
  }
  return {
    current: Number(flatCurrent ?? field ?? 0),
    previous: Number(flatPrev ?? 0),
  };
}

export function normalizeLatestBenchmarkPayload(raw: any): StudioLatestBenchmarkPayload | null {
  if (!raw || typeof raw !== 'object' || !raw.track_id) return null;
  return {
    track_id: String(raw.track_id),
    title: String(raw.title ?? 'Untitled'),
    cover_url: raw.cover_url ?? null,
    published_at: String(raw.published_at ?? ''),
    elapsed_days: Math.max(1, Number(raw.elapsed_days ?? 1)),
    rank_of_10: Math.max(1, Number(raw.rank_of_10 ?? 1)),
    cohort_size: Math.max(1, Number(raw.cohort_size ?? 1)),
    views: Number(raw.views ?? 0),
    ctr_pct: Number(raw.ctr_pct ?? 0),
    avg_duration_sec: Number(raw.avg_duration_sec ?? 0),
    typical_views_min: Number(raw.typical_views_min ?? 0),
    typical_views_max: Number(raw.typical_views_max ?? 0),
    typical_ctr_min: Number(raw.typical_ctr_min ?? 0),
    typical_ctr_max: Number(raw.typical_ctr_max ?? 0),
    typical_duration_min: Number(raw.typical_duration_min ?? 0),
    typical_duration_max: Number(raw.typical_duration_max ?? 0),
  };
}

export function normalizeOverviewPayload(raw: any): StudioOverviewPayload {
  const k = raw?.kpis || {};
  const viewsPair = readKpiPair(k.views, k.views, k.prev_views);
  const watchPair = readKpiPair(k.watch_time_seconds ?? k.watch_seconds, k.watch_seconds, k.prev_watch_seconds);
  const followersPair = readKpiPair(k.followers_delta ?? k.followers_net, k.followers_net, k.prev_followers_net);
  const impressionsPair = readKpiPair(k.impressions, k.impressions, k.prev_impressions);
  const ctrPair = readKpiPair(k.ctr_pct, k.ctr_pct, 0);

  const dailySeries = Array.isArray(raw?.daily_series) ? raw.daily_series.map(normalizeDailyPoint) : [];
  const clicksTotal =
    typeof k.clicks === 'number'
      ? k.clicks
      : dailySeries.reduce((acc: number, pt: StudioDailyPoint) => acc + pt.clicks, 0);

  const uniqueListeners = Number(k.unique_listeners ?? 0);
  const likes = Number(k.likes ?? 0);
  const dislikes = Number(k.dislikes ?? 0);

  const rt = raw?.realtime || {};
  const topTracks: StudioTrackSummary[] = Array.isArray(raw?.top_tracks)
    ? raw.top_tracks.map((t: any) => {
        const tLikes = Number(t?.likes ?? t?.likes_count ?? 0);
        const tDislikes = Number(t?.dislikes ?? 0);
        const tImp = Number(t?.impressions ?? 0);
        const tClk = Number(t?.clicks ?? 0);
        return {
          id: String(t?.id ?? t?.track_id ?? ''),
          title: String(t?.title ?? 'Untitled'),
          cover_url: t?.cover_url ?? null,
          duration_sec: Number(t?.duration_sec ?? 0),
          created_at: String(t?.created_at ?? t?.published_at ?? ''),
          visibility: (t?.visibility || 'public') as 'public' | 'unlisted' | 'private',
          media_type: (t?.media_type || 'audio') as 'audio' | 'video',
          content_format: (t?.content_format || t?.media_type || 'audio') as ContentFormat,
          moderation_status: t?.moderation_status || 'published',
          views: Number(t?.views ?? 0),
          watch_seconds: Number(t?.watch_seconds ?? t?.watch_time_seconds ?? 0),
          avg_retention_pct: Number(t?.avg_retention_pct ?? 0),
          completion_rate_pct: Number(t?.completion_rate_pct ?? 0),
          likes: tLikes,
          dislikes: tDislikes,
          like_vs_dislike_pct: Number(
            t?.like_vs_dislike_pct ?? computeLikeDislikeRatio(tLikes, tDislikes)
          ),
          saves: Number(t?.saves ?? t?.saves_count ?? 0),
          shares: Number(t?.shares ?? t?.shares_count ?? 0),
          playlist_adds: Number(t?.playlist_adds ?? 0),
          offline_downloads: Number(t?.offline_downloads ?? 0),
          followers_gained: Number(t?.followers_gained ?? 0),
          followers_lost: Number(t?.followers_lost ?? 0),
          impressions: tImp,
          clicks: tClk,
          ctr_pct: Number(t?.ctr_pct ?? (tImp > 0 ? Number(((tClk / tImp) * 100).toFixed(2)) : 0)),
        };
      })
    : [];

  const formatSummary: StudioFormatSummaryItem[] = Array.isArray(raw?.format_summary)
    ? raw.format_summary.map((f: any) => {
        const fImp = Number(f?.impressions ?? 0);
        const fClk = Number(f?.clicks ?? 0);
        return {
          format: (f?.format || 'audio') as ContentFormat,
          items_count: Number(f?.items_count ?? 0),
          views: Number(f?.views ?? 0),
          watch_seconds: Number(f?.watch_seconds ?? 0),
          impressions: fImp,
          clicks: fClk,
          ctr_pct: fImp > 0 ? Number(((fClk / fImp) * 100).toFixed(2)) : 0,
        };
      })
    : [];

  const followersTotal = Number(k.followers_total ?? rt.followers_total ?? 0);

  return {
    creator_id: String(raw?.creator_id ?? ''),
    range: (raw?.range || '28d') as StudioDateRange,
    kpis: {
      views: viewsPair.current,
      prev_views: viewsPair.previous,
      unique_listeners: uniqueListeners,
      prev_unique_listeners: Number(k.prev_unique_listeners ?? 0),
      streams_per_listener: Number(
        k.streams_per_listener ?? computeStreamsPerListener(viewsPair.current, uniqueListeners)
      ),
      watch_seconds: watchPair.current,
      prev_watch_seconds: watchPair.previous,
      avg_view_duration_sec: Number(
        k.avg_view_duration_sec ?? (viewsPair.current > 0 ? Math.round(watchPair.current / viewsPair.current) : 0)
      ),
      completion_rate_pct: Number(k.completion_rate_pct ?? 0),
      early_skip_rate_pct: Number(k.early_skip_rate_pct ?? 0),
      followers_net: followersPair.current,
      prev_followers_net: followersPair.previous,
      followers_gained: Number(k.followers_gained ?? Math.max(0, followersPair.current)),
      followers_lost: Number(k.followers_lost ?? 0),
      followers_total: followersTotal,
      impressions: impressionsPair.current,
      prev_impressions: impressionsPair.previous,
      clicks: clicksTotal,
      ctr_pct: ctrPair.current,
      likes,
      dislikes,
      like_vs_dislike_pct: Number(k.like_vs_dislike_pct ?? computeLikeDislikeRatio(likes, dislikes)),
      saves: Number(k.saves ?? 0),
      shares: Number(k.shares ?? 0),
      comments: Number(k.comments ?? 0),
      playlist_adds: Number(k.playlist_adds ?? 0),
      offline_downloads: Number(k.offline_downloads ?? 0),
    },
    daily_series: dailySeries,
    prev_daily_series: Array.isArray(raw?.prev_daily_series)
      ? raw.prev_daily_series.map(normalizeDailyPoint)
      : [],
    realtime: {
      concurrent_now: Number(rt.concurrent_now ?? rt.concurrent_listeners ?? 0),
      followers_total: Number(rt.followers_total ?? followersTotal),
      top_source: rt.top_source ? String(rt.top_source) : undefined,
      top_countries: Array.isArray(rt.top_countries)
        ? rt.top_countries.map((c: any) => ({
            country_code: String(c?.country_code ?? 'XX'),
            listeners: Number(c?.listeners ?? 0),
          }))
        : [],
      last_60m: normalizeRealtimeBuckets(rt.last_60m ?? rt.last_60m_minutely),
      last_48h: normalizeRealtimeBuckets(rt.last_48h ?? rt.last_48h_hourly),
      top_live_tracks: Array.isArray(rt.top_live_tracks)
        ? rt.top_live_tracks
        : topTracks.slice(0, 5).map((t) => ({
            track_id: t.id,
            title: t.title,
            cover_url: t.cover_url,
            views_60m: 0,
            views_48h: t.views,
          })),
    },
    top_tracks: topTracks,
    format_summary: formatSummary,
    latest_benchmark: normalizeLatestBenchmarkPayload(raw?.latest_benchmark),
  };
}

export function normalizeTrackAnalyticsPayload(raw: any): StudioTrackAnalyticsPayload {
  const t = raw?.track || {};
  const ov = raw?.overview || {};
  const rc = raw?.reach || {};
  const eng = raw?.engagement || {};
  const aud = raw?.audience || {};
  const k = raw?.kpis || {};
  const rt = raw?.realtime || {};

  const dailyRaw = raw?.daily_series ?? ov.daily_series ?? [];
  const dailySeries = Array.isArray(dailyRaw) ? dailyRaw.map(normalizeDailyPoint) : [];

  const views = Number(k.views ?? ov.views ?? 0);
  const watchSeconds = Number(k.watch_seconds ?? ov.watch_time_seconds ?? 0);
  const impressions = Number(k.impressions ?? rc.impressions ?? 0);
  const clicks = Number(k.clicks ?? rc.clicks ?? 0);
  const ctrPct = Number(k.ctr_pct ?? rc.ctr_pct ?? (impressions > 0 ? (clicks / impressions) * 100 : 0));
  const likes = Number(k.likes ?? eng.likes_count ?? t.likes_count ?? t.lifetime_likes ?? 0);
  const dislikes = Number(k.dislikes ?? eng.dislikes_count ?? 0);
  const saves = Number(k.saves ?? eng.saves_count ?? t.saves_count ?? t.lifetime_saves ?? 0);
  const shares = Number(k.shares ?? eng.shares_count ?? t.shares_count ?? t.lifetime_shares ?? 0);
  const comments = Number(k.comments ?? eng.comments_count ?? t.comments_count ?? t.lifetime_comments ?? 0);

  const rawTraffic = raw?.traffic_sources ?? rc.traffic_sources ?? [];
  const trafficSources = Array.isArray(rawTraffic)
    ? rawTraffic.map((src: any) => {
        const srcViews = Number(src?.views ?? 0);
        const srcWatch = Number(src?.watch_time_seconds ?? src?.watch_seconds ?? 0);
        return {
          source: String(src?.source ?? 'direct'),
          views: srcViews,
          share_pct: Number(src?.share_pct ?? src?.share_of_views_pct ?? 0),
          impressions: Number(src?.impressions ?? 0),
          clicks: Number(src?.clicks ?? 0),
          ctr_pct: Number(src?.ctr_pct ?? 0),
          avg_duration_sec: Number(src?.avg_duration_sec ?? (srcViews > 0 ? srcWatch / srcViews : 0)),
        };
      })
    : [];

  const retentionBuckets = normalizeRetentionList(raw?.retention_buckets ?? eng.retention_curve);

  const segmentedRetention: Partial<Record<RetentionSegment, StudioRetentionBucket[]>> = {};
  if (raw?.segmented_retention && typeof raw.segmented_retention === 'object') {
    for (const seg of ['all', 'follower', 'non_follower', 'new', 'returning'] as RetentionSegment[]) {
      if (Array.isArray(raw.segmented_retention[seg])) {
        segmentedRetention[seg] = normalizeRetentionList(raw.segmented_retention[seg]);
      }
    }
  }

  const relativeMedian = Array.isArray(raw?.relative_retention_median)
    ? raw.relative_retention_median.map((m: any) => ({
        bucket_index: Number(m?.bucket_index ?? 0),
        median_pct: Number(m?.median_pct ?? 0),
      }))
    : [];

  const rawShares = raw?.shares_by_channel ?? eng.share_channels ?? [];
  const totalShareCount = Array.isArray(rawShares)
    ? rawShares.reduce((acc: number, s: any) => acc + Number(s?.count ?? 0), 0)
    : 0;
  const sharesByChannel = Array.isArray(rawShares)
    ? rawShares.map((s: any) => ({
        channel: String(s?.channel ?? 'copy_link'),
        count: Number(s?.count ?? 0),
        share_pct: Number(
          s?.share_pct ?? (totalShareCount > 0 ? (Number(s?.count ?? 0) / totalShareCount) * 100 : 0)
        ),
      }))
    : [];

  const rawCountries = raw?.countries ?? aud.countries ?? [];
  const rawCities = Array.isArray(aud.cities) ? aud.cities : [];
  const countries = Array.isArray(rawCountries)
    ? rawCountries.map((c: any) => {
        const code = String(c?.country_code ?? 'XX');
        const matchedCities = Array.isArray(c?.cities)
          ? c.cities
          : rawCities.filter((ct: any) => String(ct?.country_code ?? '') === code);
        return {
          country_code: code,
          country_name: String(c?.country_name ?? code),
          views: Number(c?.views ?? 0),
          share_pct: Number(c?.share_pct ?? c?.share_of_views_pct ?? 0),
          watch_seconds: Number(c?.watch_seconds ?? c?.watch_time_seconds ?? 0),
          cities: normalizePrivacyCities(matchedCities),
        };
      })
    : [];

  const rawDevices = raw?.devices ?? aud.devices ?? [];
  const devices = Array.isArray(rawDevices)
    ? rawDevices.map((d: any) => ({
        device_type: String(d?.device_type ?? d?.key ?? 'unknown'),
        views: Number(d?.views ?? 0),
        share_pct: Number(d?.share_pct ?? d?.share_of_views_pct ?? 0),
      }))
    : [];

  const rawSurfaces = raw?.surfaces ?? aud.surfaces ?? [];
  const surfaces = Array.isArray(rawSurfaces)
    ? rawSurfaces.map((s: any) => {
        const sViews = Number(s?.views ?? 0);
        const sWatch = Number(s?.watch_time_seconds ?? s?.watch_seconds ?? 0);
        return {
          app_surface: String(s?.app_surface ?? s?.key ?? 'web'),
          views: sViews,
          share_pct: Number(s?.share_pct ?? s?.share_of_views_pct ?? 0),
          avg_duration_sec: Number(s?.avg_duration_sec ?? (sViews > 0 ? sWatch / sViews : 0)),
        };
      })
    : [];

  const rawLangs = raw?.content_languages ?? aud.languages ?? [];
  const contentLanguages = Array.isArray(rawLangs)
    ? rawLangs.map((l: any) => ({
        language: String(l?.language ?? l?.key ?? 'unknown'),
        views: Number(l?.views ?? 0),
        share_pct: Number(l?.share_pct ?? l?.share_of_views_pct ?? 0),
      }))
    : [];

  const searchTerms = normalizePrivacySearchTerms(Array.isArray(raw?.search_terms) ? raw.search_terms : []);
  const externalSources: StudioExternalSourceRow[] = Array.isArray(raw?.external_sources)
    ? raw.external_sources.map((e: any) => ({
        source_name: String(e?.source_name ?? 'Direct'),
        views: Number(e?.views ?? 0),
        watch_seconds: Number(e?.watch_seconds ?? 0),
      }))
    : [];
  const playlistSources: StudioPlaylistSourceRow[] = Array.isArray(raw?.playlist_sources)
    ? raw.playlist_sources.map((p: any) => ({
        playlist_id: String(p?.playlist_id ?? ''),
        playlist_name: String(p?.playlist_name ?? 'Playlist'),
        views: Number(p?.views ?? 0),
        watch_seconds: Number(p?.watch_seconds ?? 0),
      }))
    : [];
  const thumbnailExperiments: StudioThumbnailExperimentRow[] = Array.isArray(raw?.thumbnail_experiments)
    ? raw.thumbnail_experiments.map((th: any) => ({
        track_id: th?.track_id ? String(th.track_id) : undefined,
        track_title: th?.track_title ? String(th.track_title) : undefined,
        variant_id: String(th?.variant_id ?? 'A'),
        label: String(th?.label ?? 'Variant'),
        thumbnail_url: th?.thumbnail_url ?? null,
        impressions: Number(th?.impressions ?? 0),
        clicks: Number(th?.clicks ?? 0),
        ctr_pct: Number(th?.ctr_pct ?? 0),
        watch_seconds: Number(th?.watch_seconds ?? 0),
        is_winner: Boolean(th?.is_winner),
      }))
    : [];

  return {
    track: {
      id: String(t.id ?? ''),
      title: String(t.title ?? 'Untitled'),
      cover_url: t.cover_url ?? null,
      duration_sec: Number(t.duration_sec ?? 0),
      created_at: String(t.created_at ?? ''),
      visibility: (t.visibility || 'public') as 'public' | 'unlisted' | 'private',
      audio_url: t.audio_url ?? null,
      media_type: (t.media_type || 'audio') as 'audio' | 'video',
      content_format: (t.content_format || t.media_type || 'audio') as ContentFormat,
      views_count: Number(t.views_count ?? t.lifetime_views ?? views),
      likes_count: Number(t.likes_count ?? t.lifetime_likes ?? likes),
      saves_count: Number(t.saves_count ?? t.lifetime_saves ?? saves),
      shares_count: Number(t.shares_count ?? t.lifetime_shares ?? shares),
      comments_count: Number(t.comments_count ?? t.lifetime_comments ?? comments),
    },
    range: String(raw?.range ?? '28d'),
    kpis: {
      views,
      prev_views: Number(k.prev_views ?? 0),
      watch_seconds: watchSeconds,
      prev_watch_seconds: Number(k.prev_watch_seconds ?? 0),
      avg_view_duration_sec: Number(
        k.avg_view_duration_sec ?? ov.avg_view_duration_seconds ?? (views > 0 ? watchSeconds / views : 0)
      ),
      avg_percent_viewed: Number(k.avg_percent_viewed ?? ov.avg_retention_pct ?? t.avg_retention_pct ?? 0),
      completion_rate_pct: Number(k.completion_rate_pct ?? 0),
      early_skip_rate_pct: Number(k.early_skip_rate_pct ?? 0),
      followers_gained: Number(k.followers_gained ?? 0),
      followers_lost: Number(k.followers_lost ?? 0),
      impressions,
      clicks,
      ctr_pct: ctrPct,
      views_from_impressions: Number(k.views_from_impressions ?? clicks),
      watch_seconds_from_impressions: Number(k.watch_seconds_from_impressions ?? watchSeconds),
      likes,
      dislikes,
      like_rate_pct: Number(k.like_rate_pct ?? (views > 0 ? (likes / views) * 100 : 0)),
      like_vs_dislike_pct: Number(k.like_vs_dislike_pct ?? computeLikeDislikeRatio(likes, dislikes)),
      saves,
      shares,
      comments,
      playlist_adds: Number(k.playlist_adds ?? 0),
      offline_downloads: Number(k.offline_downloads ?? 0),
    },
    daily_series: dailySeries,
    prev_daily_series: Array.isArray(raw?.prev_daily_series)
      ? raw.prev_daily_series.map(normalizeDailyPoint)
      : [],
    realtime: {
      concurrent_now: Number(rt.concurrent_now ?? rt.concurrent_listeners ?? 0),
      last_60m: normalizeRealtimeBuckets(rt.last_60m ?? rt.last_60m_minutely),
      last_48h: normalizeRealtimeBuckets(rt.last_48h ?? rt.last_48h_hourly),
    },
    traffic_sources: trafficSources,
    retention_buckets: retentionBuckets,
    segmented_retention: segmentedRetention,
    relative_retention_median: relativeMedian,
    search_terms: searchTerms,
    external_sources: externalSources,
    playlist_sources: playlistSources,
    thumbnail_experiments: thumbnailExperiments,
    shares_by_channel: sharesByChannel,
    countries,
    new_vs_returning: {
      new_viewers: Number(raw?.new_vs_returning?.new_viewers ?? aud.new_viewers ?? 0),
      returning_viewers: Number(raw?.new_vs_returning?.returning_viewers ?? aud.returning_viewers ?? 0),
    },
    devices,
    surfaces,
    content_languages: contentLanguages,
  };
}

export function normalizeAudiencePayload(raw: any): StudioAudiencePayload {
  const s = raw?.summary || {};
  const tot = raw?.totals || {};
  const uniqueViewers = Number(s.unique_viewers ?? tot.unique_viewers ?? 0);
  const newViewers = Number(s.new_viewers ?? tot.new_viewers ?? 0);
  const returningViewers = Number(s.returning_viewers ?? tot.returning_viewers ?? 0);
  const totalSplit = newViewers + returningViewers;

  const rawDaily = raw?.daily_loyalty ?? raw?.new_vs_returning_daily ?? [];
  const dailyLoyalty = Array.isArray(rawDaily)
    ? rawDaily.map((d: any) => ({
        date: String(d?.date ?? d?.day ?? ''),
        new_viewers: Number(d?.new_viewers ?? 0),
        returning_viewers: Number(d?.returning_viewers ?? 0),
      }))
    : [];

  const rawHeatmap = raw?.active_hours_utc ?? raw?.active_hours_heatmap ?? [];
  const activeHoursUtc = Array.isArray(rawHeatmap)
    ? rawHeatmap.map((h: any) => ({
        day_of_week_utc: Number(h?.day_of_week_utc ?? h?.day_of_week ?? 0),
        hour_utc: Number(h?.hour_utc ?? 0),
        sessions: Number(h?.sessions ?? h?.sessions_count ?? h?.active_listeners ?? 0),
      }))
    : [];

  const rawCountries = Array.isArray(raw?.countries) ? raw.countries : [];
  const countries = rawCountries.map((c: any) => {
    const cViews = Number(c?.views ?? 0);
    const cWatch = Number(c?.watch_seconds ?? c?.watch_time_seconds ?? 0);
    return {
      country_code: String(c?.country_code ?? 'XX'),
      country_name: String(c?.country_name ?? c?.country_code ?? 'Unknown'),
      views: cViews,
      share_pct: Number(c?.share_pct ?? c?.share_of_views_pct ?? 0),
      watch_seconds: cWatch,
      avg_duration_sec: Number(c?.avg_duration_sec ?? (cViews > 0 ? cWatch / cViews : 0)),
      cities: Array.isArray(c?.cities) ? normalizePrivacyCities(c.cities) : [],
    };
  });

  const surfaces = (Array.isArray(raw?.surfaces) ? raw.surfaces : []).map((sf: any) => {
    const sfViews = Number(sf?.views ?? 0);
    const sfWatch = Number(sf?.watch_seconds ?? sf?.watch_time_seconds ?? 0);
    return {
      app_surface: String(sf?.app_surface ?? sf?.key ?? 'web'),
      views: sfViews,
      share_pct: Number(sf?.share_pct ?? sf?.share_of_views_pct ?? 0),
      avg_duration_sec: Number(sf?.avg_duration_sec ?? (sfViews > 0 ? sfWatch / sfViews : 0)),
    };
  });

  const devices = (Array.isArray(raw?.devices) ? raw.devices : []).map((dv: any) => ({
    device_type: String(dv?.device_type ?? dv?.key ?? 'unknown'),
    views: Number(dv?.views ?? 0),
    share_pct: Number(dv?.share_pct ?? dv?.share_of_views_pct ?? 0),
  }));

  const playbackModes = (Array.isArray(raw?.playback_modes) ? raw.playback_modes : []).map((pm: any) => ({
    playback_mode: String(pm?.playback_mode ?? 'audio'),
    views: Number(pm?.views ?? 0),
    watch_seconds: Number(pm?.watch_seconds ?? 0),
    share_pct: Number(pm?.share_pct ?? 0),
  }));

  const contentLanguages = (Array.isArray(raw?.content_languages) ? raw.content_languages : []).map((l: any) => ({
    language: String(l?.language ?? l?.key ?? 'unknown'),
    views: Number(l?.views ?? 0),
    share_pct: Number(l?.share_pct ?? l?.share_of_views_pct ?? 0),
  }));

  const appLanguages = (Array.isArray(raw?.app_languages) ? raw.app_languages : []).map((l: any) => ({
    language: String(l?.language ?? l?.key ?? 'en'),
    views: Number(l?.views ?? 0),
    share_pct: Number(l?.share_pct ?? l?.share_of_views_pct ?? 0),
  }));

  const ls = raw?.loyalty_segments || {};
  const nh = raw?.notification_health || {};
  const bellRate = Number(s.notification_bell_rate_pct ?? nh.bell_opt_in_pct ?? 0);

  const followerGrowthSources = (
    Array.isArray(raw?.follower_growth_sources) ? raw.follower_growth_sources : []
  ).map((fg: any) => ({
    source: String(fg?.source ?? 'track_page'),
    gained: Number(fg?.gained ?? 0),
    lost: Number(fg?.lost ?? 0),
    net: Number(fg?.net ?? Number(fg?.gained ?? 0) - Number(fg?.lost ?? 0)),
  }));

  return {
    creator_id: String(raw?.creator_id ?? ''),
    range: (raw?.range || '28d') as StudioDateRange,
    summary: {
      unique_viewers: uniqueViewers,
      returning_viewers: returningViewers,
      new_viewers: newViewers,
      returning_ratio_pct: Number(
        s.returning_ratio_pct ?? (totalSplit > 0 ? (returningViewers / totalSplit) * 100 : 0)
      ),
      notification_bell_rate_pct: bellRate,
      followers_total: Number(s.followers_total ?? 0),
      followers_bell_enabled: Number(s.followers_bell_enabled ?? 0),
      follower_watch_pct: Number(s.follower_watch_pct ?? 0),
      non_follower_watch_pct: Number(s.non_follower_watch_pct ?? 0),
    },
    loyalty_segments: {
      super_listeners: Number(ls.super_listeners ?? 0),
      regular_listeners: Number(ls.regular_listeners ?? 0),
      casual_listeners: Number(ls.casual_listeners ?? 0),
    },
    notification_health: {
      bell_opt_in_pct: Number(nh.bell_opt_in_pct ?? bellRate),
      sent: Number(nh.sent ?? 0),
      clicked: Number(nh.clicked ?? 0),
      watched: Number(nh.watched ?? 0),
      ctr_pct: Number(nh.ctr_pct ?? 0),
    },
    follower_growth_sources: followerGrowthSources,
    daily_loyalty: dailyLoyalty,
    active_hours_utc: activeHoursUtc,
    countries,
    surfaces,
    devices,
    playback_modes: playbackModes,
    content_languages: contentLanguages,
    app_languages: appLanguages,
  };
}

export function normalizeContentAnalyticsPayload(raw: any): StudioContentAnalyticsPayload {
  const f = raw?.funnel || {};
  const cl = raw?.clips || {};
  const imp = Number(f.impressions ?? 0);
  const clk = Number(f.clicks ?? 0);
  const stayed = Number(cl.stayed ?? 0);
  const swiped = Number(cl.swiped_away ?? 0);
  const decTotal = stayed + swiped;
  const viewed = Number(cl.viewed ?? 0);

  return {
    range: String(raw?.range ?? '28d'),
    format: (raw?.format || 'all') as 'all' | ContentFormat,
    funnel: {
      impressions: imp,
      clicks: clk,
      ctr_pct: Number(f.ctr_pct ?? (imp > 0 ? Number(((clk / imp) * 100).toFixed(2)) : 0)),
      views_from_impressions: Number(f.views_from_impressions ?? 0),
      watch_seconds_from_impressions: Number(f.watch_seconds_from_impressions ?? 0),
    },
    traffic_sources: (Array.isArray(raw?.traffic_sources) ? raw.traffic_sources : []).map((src: any) => ({
      source: String(src?.source ?? 'direct'),
      views: Number(src?.views ?? 0),
      share_pct: Number(src?.share_pct ?? 0),
      impressions: Number(src?.impressions ?? 0),
      ctr_pct: Number(src?.ctr_pct ?? 0),
      avg_duration_sec: Number(src?.avg_duration_sec ?? 0),
    })),
    search_terms: normalizePrivacySearchTerms(Array.isArray(raw?.search_terms) ? raw.search_terms : []),
    external_sources: (Array.isArray(raw?.external_sources) ? raw.external_sources : []).map((e: any) => ({
      source_name: String(e?.source_name ?? 'Direct'),
      views: Number(e?.views ?? 0),
      watch_seconds: Number(e?.watch_seconds ?? 0),
    })),
    suggested_tracks: (Array.isArray(raw?.suggested_tracks) ? raw.suggested_tracks : []).map((s: any) => ({
      source_track_id: String(s?.source_track_id ?? ''),
      source_title: String(s?.source_title ?? 'Track'),
      views: Number(s?.views ?? 0),
      watch_seconds: Number(s?.watch_seconds ?? 0),
    })),
    playlist_sources: (Array.isArray(raw?.playlist_sources) ? raw.playlist_sources : []).map((p: any) => ({
      playlist_id: String(p?.playlist_id ?? ''),
      playlist_name: String(p?.playlist_name ?? 'Playlist'),
      views: Number(p?.views ?? 0),
      watch_seconds: Number(p?.watch_seconds ?? 0),
    })),
    clips: {
      shown_in_feed: Number(cl.shown_in_feed ?? 0),
      viewed,
      stayed,
      swiped_away: swiped,
      stayed_pct: Number(cl.stayed_pct ?? (decTotal > 0 ? Number(((stayed / decTotal) * 100).toFixed(1)) : 0)),
      swiped_pct: Number(cl.swiped_pct ?? (decTotal > 0 ? Number(((swiped / decTotal) * 100).toFixed(1)) : 0)),
      loops: Number(cl.loops ?? 0),
      loop_rate_pct: Number(cl.loop_rate_pct ?? (viewed > 0 ? Number(((Number(cl.loops ?? 0) / viewed) * 100).toFixed(1)) : 0)),
      full_track_clicks: Number(cl.full_track_clicks ?? 0),
      full_track_conversion_pct: Number(
        cl.full_track_conversion_pct ??
          (viewed > 0 ? Number(((Number(cl.full_track_clicks ?? 0) / viewed) * 100).toFixed(2)) : 0)
      ),
      exports_9_16: Number(cl.exports_9_16 ?? 0),
    },
    thumbnail_experiments: (
      Array.isArray(raw?.thumbnail_experiments) ? raw.thumbnail_experiments : []
    ).map((th: any) => ({
      track_id: th?.track_id ? String(th.track_id) : undefined,
      track_title: th?.track_title ? String(th.track_title) : undefined,
      variant_id: String(th?.variant_id ?? 'A'),
      label: String(th?.label ?? 'Variant'),
      thumbnail_url: th?.thumbnail_url ?? null,
      impressions: Number(th?.impressions ?? 0),
      clicks: Number(th?.clicks ?? 0),
      ctr_pct: Number(th?.ctr_pct ?? 0),
      watch_seconds: Number(th?.watch_seconds ?? 0),
      is_winner: Boolean(th?.is_winner),
    })),
  };
}

export function normalizeCompareTracksPayload(raw: any): StudioCompareTracksPayload {
  return {
    align_day_zero: Boolean(raw?.align_day_zero),
    range: String(raw?.range ?? '28d'),
    tracks: (Array.isArray(raw?.tracks) ? raw.tracks : []).map((t: any) => ({
      id: String(t?.id ?? ''),
      title: String(t?.title ?? 'Untitled'),
      cover_url: t?.cover_url ?? null,
      created_at: String(t?.created_at ?? ''),
      content_format: (t?.content_format || 'audio') as ContentFormat,
      series: (Array.isArray(t?.series) ? t.series : []).map((pt: any) => ({
        label: String(pt?.label ?? pt?.date ?? ''),
        day_offset: Number(pt?.day_offset ?? 0),
        date: String(pt?.date ?? ''),
        views: Number(pt?.views ?? 0),
        watch_seconds: Number(pt?.watch_seconds ?? 0),
        impressions: Number(pt?.impressions ?? 0),
        clicks: Number(pt?.clicks ?? 0),
        likes: Number(pt?.likes ?? 0),
        saves: Number(pt?.saves ?? 0),
      })),
    })),
  };
}
