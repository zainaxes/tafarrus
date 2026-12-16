/**
 * Taffarus Creator Studio — Pure RPC Payload Normalizers & Types
 *
 * Kept strictly pure (zero react-native / Supabase client imports) so both
 * runtime Studio UI and Node unit tests share one canonical implementation.
 */

import type { StudioDateRange } from '../../shared/telemetry';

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
  moderation_status?: string;
  category_slug?: string;
  content_language?: string;
  description?: string | null;
  views: number;
  watch_seconds: number;
  avg_retention_pct: number;
  likes: number;
  saves: number;
  shares: number;
  impressions: number;
  clicks: number;
  ctr_pct: number;
}

export interface StudioOverviewPayload {
  creator_id: string;
  range: StudioDateRange;
  kpis: {
    views: number;
    prev_views: number;
    watch_seconds: number;
    prev_watch_seconds: number;
    followers_net: number;
    prev_followers_net: number;
    followers_total: number;
    impressions: number;
    prev_impressions: number;
    clicks: number;
    ctr_pct: number;
  };
  daily_series: StudioDailyPoint[];
  prev_daily_series: StudioDailyPoint[];
  realtime: {
    concurrent_now: number;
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
    followers_gained: number;
    impressions: number;
    clicks: number;
    ctr_pct: number;
    views_from_impressions: number;
    watch_seconds_from_impressions: number;
    likes: number;
    like_rate_pct: number;
    saves: number;
    shares: number;
    comments: number;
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
  retention_buckets: Array<{
    bucket_index: number;
    unique_reached_count: number;
    total_hits_count: number;
  }>;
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
  };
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

  const rt = raw?.realtime || {};
  const topTracks: StudioTrackSummary[] = Array.isArray(raw?.top_tracks)
    ? raw.top_tracks.map((t: any) => ({
        id: String(t?.id ?? t?.track_id ?? ''),
        title: String(t?.title ?? 'Untitled'),
        cover_url: t?.cover_url ?? null,
        duration_sec: Number(t?.duration_sec ?? 0),
        created_at: String(t?.created_at ?? t?.published_at ?? ''),
        visibility: (t?.visibility || 'public') as 'public' | 'unlisted' | 'private',
        media_type: (t?.media_type || 'audio') as 'audio' | 'video',
        moderation_status: t?.moderation_status || 'published',
        views: Number(t?.views ?? 0),
        watch_seconds: Number(t?.watch_seconds ?? t?.watch_time_seconds ?? 0),
        avg_retention_pct: Number(t?.avg_retention_pct ?? 0),
        likes: Number(t?.likes ?? t?.likes_count ?? 0),
        saves: Number(t?.saves ?? t?.saves_count ?? 0),
        shares: Number(t?.shares ?? t?.shares_count ?? 0),
        impressions: Number(t?.impressions ?? 0),
        clicks: Number(t?.clicks ?? 0),
        ctr_pct: Number(t?.ctr_pct ?? 0),
      }))
    : [];

  return {
    creator_id: String(raw?.creator_id ?? ''),
    range: (raw?.range || '28d') as StudioDateRange,
    kpis: {
      views: viewsPair.current,
      prev_views: viewsPair.previous,
      watch_seconds: watchPair.current,
      prev_watch_seconds: watchPair.previous,
      followers_net: followersPair.current,
      prev_followers_net: followersPair.previous,
      followers_total: Number(k.followers_total ?? 0),
      impressions: impressionsPair.current,
      prev_impressions: impressionsPair.previous,
      clicks: clicksTotal,
      ctr_pct: ctrPair.current,
    },
    daily_series: dailySeries,
    prev_daily_series: Array.isArray(raw?.prev_daily_series)
      ? raw.prev_daily_series.map(normalizeDailyPoint)
      : [],
    realtime: {
      concurrent_now: Number(rt.concurrent_now ?? rt.concurrent_listeners ?? 0),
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

  const rawRetention = raw?.retention_buckets ?? eng.retention_curve ?? [];
  const retentionBuckets = Array.isArray(rawRetention)
    ? rawRetention.map((b: any) => ({
        bucket_index: Number(b?.bucket_index ?? b?.bucket_pct ?? 0),
        unique_reached_count: Number(b?.unique_reached_count ?? b?.active_sessions ?? 0),
        total_hits_count: Number(
          b?.total_hits_count ?? (Number(b?.active_sessions ?? 0) + Number(b?.replay_hits ?? 0))
        ),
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
          cities: matchedCities.map((ct: any) => ({
            city: String(ct?.city ?? 'Unknown'),
            views: Number(ct?.views ?? 0),
            watch_seconds: Number(ct?.watch_seconds ?? ct?.watch_time_seconds ?? 0),
          })),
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
      followers_gained: Number(k.followers_gained ?? 0),
      impressions,
      clicks,
      ctr_pct: ctrPct,
      views_from_impressions: Number(k.views_from_impressions ?? clicks),
      watch_seconds_from_impressions: Number(k.watch_seconds_from_impressions ?? watchSeconds),
      likes,
      like_rate_pct: Number(k.like_rate_pct ?? (views > 0 ? (likes / views) * 100 : 0)),
      saves,
      shares,
      comments,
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
        sessions: Number(h?.sessions ?? h?.active_listeners ?? 0),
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
      cities: Array.isArray(c?.cities)
        ? c.cities.map((ct: any) => ({
            city: String(ct?.city ?? 'Unknown'),
            views: Number(ct?.views ?? 0),
            watch_seconds: Number(ct?.watch_seconds ?? ct?.watch_time_seconds ?? 0),
          }))
        : [],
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
      notification_bell_rate_pct: Number(s.notification_bell_rate_pct ?? 0),
      followers_total: Number(s.followers_total ?? 0),
      followers_bell_enabled: Number(s.followers_bell_enabled ?? 0),
    },
    daily_loyalty: dailyLoyalty,
    active_hours_utc: activeHoursUtc,
    countries,
    surfaces,
    devices,
    content_languages: contentLanguages,
    app_languages: appLanguages,
  };
}
