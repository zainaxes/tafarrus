/**
 * Taffarus Production Real-Time Platform & Creator Studio — Phase 1 Shared Contracts
 *
 * Canonical TypeScript types, validation constants, and Supabase Realtime channel naming
 * shared across Cloudflare Worker edge routes, Supabase RPC boundaries, and Phases 2–7 clients.
 */

export const TELEMETRY_MAX_BATCH_SIZE = 50;
export const TELEMETRY_HEARTBEAT_MAX_DELTA_SEC = 30;
export const TELEMETRY_MAX_BUCKETS_PER_EVENT = 20;
export const ACTIVE_LISTENER_WINDOW_SECONDS = 90;
export const VIEW_DEDUPE_WINDOW_MINUTES = 30;

export const TRAFFIC_SOURCES = [
  'home_browse',
  'explore',
  'search',
  'clips_feed',
  'creator_profile',
  'playlist',
  'up_next',
  'external',
  'direct',
  'notification',
] as const;

export type TrafficSource = (typeof TRAFFIC_SOURCES)[number];

export const SHARE_CHANNELS = [
  'copy_link',
  'whatsapp',
  'telegram',
  'x',
  'instagram',
  'native_share',
  'embed',
  'other',
] as const;

export type ShareChannel = (typeof SHARE_CHANNELS)[number];

export const DEVICE_TYPES = [
  'mobile',
  'tablet',
  'desktop',
  'tv',
  'car',
  'unknown',
] as const;

export type DeviceType = (typeof DEVICE_TYPES)[number];

export const APP_SURFACES = [
  'web',
  'android',
  'desktop_tauri',
  'embed',
] as const;

export type AppSurface = (typeof APP_SURFACES)[number];

export const STUDIO_DATE_RANGES = [
  '7d',
  '28d',
  '90d',
  '365d',
  'lifetime',
] as const;

export const STUDIO_EXTENDED_DATE_RANGES = [
  ...STUDIO_DATE_RANGES,
  'since_published',
  'custom',
] as const;

export type StudioDateRange = (typeof STUDIO_EXTENDED_DATE_RANGES)[number];

export const PLAYBACK_MODES = [
  'audio',
  'video',
  'background',
  'car',
  'offline',
] as const;

export type PlaybackMode = (typeof PLAYBACK_MODES)[number];

export const CONTENT_FORMATS = [
  'all',
  'audio',
  'video',
  'clip',
  'book',
  'radio',
] as const;

export type ContentFormat = (typeof CONTENT_FORMATS)[number];

export const RETENTION_SEGMENTS = [
  'all',
  'follower',
  'non_follower',
  'new',
  'returning',
] as const;

export type RetentionSegment = (typeof RETENTION_SEGMENTS)[number];

export const NOTIFICATION_TYPES = [
  'like',
  'comment',
  'reply',
  'follow',
  'milestone',
  'system',
  'content_removed',
] as const;

export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export const TELEMETRY_EVENT_TYPES = [
  'impression',
  'click',
  'playback_start',
  'playback_heartbeat',
  'retention_buckets',
  'share',
  'playlist_add',
  'offline_download',
  'clip_impression',
  'clip_view',
  'clip_swipe',
  'clip_loop',
  'clip_full_click',
  'clip_export',
  'notification_event',
] as const;

export type TelemetryEventType = (typeof TELEMETRY_EVENT_TYPES)[number];

// ============================================================================
// 1. CLIENT -> WORKER TELEMETRY BATCH INGESTION CONTRACTS
// ============================================================================

export interface BaseTelemetryEventInput {
  type: TelemetryEventType;
  track_id: string;
  session_id?: string;
  traffic_source?: TrafficSource;
  surface?: AppSurface;
  app_language?: string;
  content_language?: string;
  referrer_domain?: string;
}

export interface ImpressionEventInput extends BaseTelemetryEventInput {
  type: 'impression';
}

export interface ClickEventInput extends BaseTelemetryEventInput {
  type: 'click';
}

export interface PlaybackStartEventInput extends BaseTelemetryEventInput {
  type: 'playback_start';
  session_id: string;
  position_seconds?: number;
}

export interface PlaybackHeartbeatEventInput extends BaseTelemetryEventInput {
  type: 'playback_heartbeat';
  session_id: string;
  delta_seconds: number;
  position_seconds: number;
  is_completed?: boolean;
}

export interface RetentionBucketsEventInput extends BaseTelemetryEventInput {
  type: 'retention_buckets';
  session_id: string;
  /** Integer percentage buckets in [0..99] reached during playback */
  buckets: number[];
  /** Optional integer percentage buckets in [0..99] explicitly replayed/seeked back into */
  replay_buckets?: number[];
}

export interface ShareEventInput extends BaseTelemetryEventInput {
  type: 'share';
  channel: ShareChannel;
}

export type TelemetryEventInput =
  | ImpressionEventInput
  | ClickEventInput
  | PlaybackStartEventInput
  | PlaybackHeartbeatEventInput
  | RetentionBucketsEventInput
  | ShareEventInput;

export interface TelemetryBatchRequest {
  events: TelemetryEventInput[];
}

export interface TelemetryBatchResponse {
  ok: true;
  accepted: number;
  dropped: number;
  bot_filtered?: boolean;
}

/**
 * Server-enriched event payload forwarded from Cloudflare Worker to
 * PostgreSQL `rpc_ingest_telemetry_batch(p_events JSONB)`.
 * Geo fields and visitor_hash are derived strictly from `request.cf` and edge IP hashing.
 */
export interface EnrichedTelemetryEvent {
  type: TelemetryEventType;
  track_id: string;
  session_id: string | null;
  user_id: string | null;
  visitor_hash: string;
  traffic_source: TrafficSource;
  surface: AppSurface;
  device_type: DeviceType;
  os_family: string;
  country_code: string;
  region: string;
  city: string;
  timezone: string;
  app_language: string;
  content_language: string | null;
  referrer_domain: string | null;
  delta_seconds: number | null;
  position_seconds: number | null;
  is_completed: boolean;
  buckets: number[] | null;
  replay_buckets: number[] | null;
  share_channel: ShareChannel | null;
}

// ============================================================================
// 2. SOCIAL ENGAGEMENT API & RPC CONTRACTS
// ============================================================================

export interface ToggleLikeRequest {
  track_id: string;
}

export interface ToggleLikeResponse {
  ok: true;
  track_id: string;
  liked: boolean;
  likes_count: number;
}

/** Private dislike toggle response — NEVER exposes dislikes_count publicly */
export interface ToggleDislikeResponse {
  ok: true;
  track_id: string;
  disliked: boolean;
}

export interface ToggleSaveRequest {
  track_id: string;
  collection_name?: string;
}

export interface ToggleSaveResponse {
  ok: true;
  track_id: string;
  saved: boolean;
  saves_count: number;
  collection_name: string;
}

export interface ToggleFollowRequest {
  creator_id: string;
}

export interface ToggleFollowResponse {
  ok: true;
  creator_id: string;
  following: boolean;
  followers_count: number;
}

export interface RecordShareRequest {
  track_id: string;
  channel: ShareChannel;
  surface?: AppSurface;
  traffic_source?: TrafficSource;
}

export interface RecordShareResponse {
  ok: true;
  track_id: string;
  channel: ShareChannel;
  shares_count: number;
}

// ============================================================================
// 3. CREATOR STUDIO ANALYTICS RESPONSE CONTRACTS (PURE STRUCTURED DATA)
// ============================================================================

export interface StudioKpiDelta {
  current: number;
  previous: number;
  delta_pct: number | null;
}

export interface MinutelyMetricPoint {
  minute_bucket: string;
  views: number;
  watch_time_seconds: number;
  impressions: number;
  clicks: number;
  likes_delta: number;
  saves_delta: number;
  shares_delta: number;
}

export interface HourlyMetricPoint {
  hour_bucket: string;
  views: number;
  watch_time_seconds: number;
  impressions: number;
  clicks: number;
}

export interface DailyMetricPoint {
  day: string;
  views: number;
  unique_viewers: number;
  impressions: number;
  clicks: number;
  ctr_pct: number;
  watch_time_seconds: number;
  avg_view_duration_seconds: number;
  likes_delta: number;
  saves_delta: number;
  shares_delta: number;
  comments_delta: number;
}

export interface StudioTopTrackRow {
  track_id: string;
  title: string;
  cover_url: string | null;
  duration_sec: number;
  published_at: string | null;
  views: number;
  impressions: number;
  ctr_pct: number;
  watch_time_seconds: number;
  avg_view_duration_seconds: number;
  avg_retention_pct: number;
  likes_count: number;
  saves_count: number;
  shares_count: number;
  comments_count: number;
}

export interface StudioOverviewResponse {
  ok: true;
  creator_id: string;
  range: StudioDateRange;
  generated_at: string;
  period: {
    start_day: string;
    end_day: string;
    previous_start_day: string | null;
    previous_end_day: string | null;
  };
  realtime: {
    concurrent_listeners: number;
    views_last_60m: number;
    views_last_48h: number;
    last_60m_minutely: MinutelyMetricPoint[];
    last_48h_hourly: HourlyMetricPoint[];
  };
  kpis: {
    views: StudioKpiDelta;
    watch_time_seconds: StudioKpiDelta;
    impressions: StudioKpiDelta;
    ctr_pct: StudioKpiDelta;
    unique_viewers: StudioKpiDelta;
    followers_total: number;
    followers_delta: StudioKpiDelta;
    likes_delta: StudioKpiDelta;
    saves_delta: StudioKpiDelta;
    shares_delta: StudioKpiDelta;
  };
  daily_series: DailyMetricPoint[];
  top_tracks: StudioTopTrackRow[];
}

export interface RetentionBucketPoint {
  bucket_pct: number;
  active_sessions: number;
  retention_pct: number;
  replay_hits: number;
}

export interface TrafficSourceRow {
  source: TrafficSource;
  impressions: number;
  clicks: number;
  ctr_pct: number;
  views: number;
  watch_time_seconds: number;
  share_of_views_pct: number;
}

export interface GeoCountryRow {
  country_code: string;
  views: number;
  unique_viewers: number;
  watch_time_seconds: number;
  share_of_views_pct: number;
  cities?: GeoCityRow[];
}

export interface GeoCityRow {
  country_code: string;
  region: string;
  city: string;
  views: number;
  unique_viewers: number;
  watch_time_seconds: number;
}

export interface SegmentBreakdownRow {
  key: string;
  views: number;
  watch_time_seconds: number;
  share_of_views_pct: number;
}

export interface TrackAnalyticsResponse {
  ok: true;
  track: {
    id: string;
    creator_id: string;
    title: string;
    cover_url: string | null;
    duration_sec: number;
    created_at: string;
    lifetime_views: number;
    lifetime_impressions: number;
    lifetime_watch_time_seconds: number;
    lifetime_likes: number;
    lifetime_saves: number;
    lifetime_shares: number;
    lifetime_comments: number;
    avg_retention_pct: number;
    ctr_pct: number;
  };
  range: StudioDateRange;
  generated_at: string;
  realtime: {
    concurrent_listeners: number;
    views_last_60m: number;
    views_last_48h: number;
    last_60m_minutely: MinutelyMetricPoint[];
    last_48h_hourly: HourlyMetricPoint[];
  };
  overview: {
    views: number;
    unique_viewers: number;
    watch_time_seconds: number;
    avg_view_duration_seconds: number;
    avg_retention_pct: number;
    daily_series: DailyMetricPoint[];
  };
  reach: {
    impressions: number;
    clicks: number;
    ctr_pct: number;
    traffic_sources: TrafficSourceRow[];
  };
  engagement: {
    likes_count: number;
    saves_count: number;
    shares_count: number;
    comments_count: number;
    share_channels: Array<{ channel: ShareChannel; count: number }>;
    retention_curve: RetentionBucketPoint[];
  };
  audience: {
    new_viewers: number;
    returning_viewers: number;
    countries: GeoCountryRow[];
    cities: GeoCityRow[];
    devices: SegmentBreakdownRow[];
    surfaces: SegmentBreakdownRow[];
    languages: SegmentBreakdownRow[];
  };
}

export interface ActiveHourCell {
  /** 0 = Sunday .. 6 = Saturday (UTC) */
  day_of_week: number;
  /** 0..23 (UTC) */
  hour_utc: number;
  active_listeners: number;
  watch_time_seconds: number;
}

export interface NewVsReturningDayPoint {
  day: string;
  new_viewers: number;
  returning_viewers: number;
  total_viewers: number;
}

export interface CreatorAudienceResponse {
  ok: true;
  creator_id: string;
  range: StudioDateRange;
  generated_at: string;
  totals: {
    views: number;
    unique_viewers: number;
    new_viewers: number;
    returning_viewers: number;
    watch_time_seconds: number;
  };
  countries: GeoCountryRow[];
  new_vs_returning_daily: NewVsReturningDayPoint[];
  active_hours_heatmap: ActiveHourCell[];
  devices: SegmentBreakdownRow[];
  surfaces: SegmentBreakdownRow[];
  app_languages: SegmentBreakdownRow[];
  content_languages: SegmentBreakdownRow[];
}

// ============================================================================
// 4. SUPABASE REALTIME CHANNEL CONVENTIONS & PAYLOAD CONTRACTS
// ============================================================================

export const REALTIME_CHANNELS = {
  /** Public live counters for a track (Postgres Changes on `public.tracks` row) */
  trackCounters: (trackId: string): string => `track:counters:${trackId}`,
  /** Ephemeral Supabase Presence channel tracking live concurrent listeners on a track */
  trackPresence: (trackId: string): string => `track:presence:${trackId}`,
  /** Authenticated creator-only studio live feed (`track_metrics_minutely` + `tracks` deltas) */
  studioRealtime: (creatorId: string): string => `studio:realtime:${creatorId}`,
  /** Authenticated private notifications stream (`public.user_notifications`) */
  userNotifications: (userId: string): string => `user:notifications:${userId}`,
} as const;

export interface TrackCountersRealtimePayload {
  id: string;
  views_count: number;
  unique_viewers_count: number;
  impressions_count: number;
  watch_time_seconds: number;
  likes_count: number;
  saves_count: number;
  shares_count: number;
  comments_count: number;
  avg_retention_pct: number;
  ctr_pct: number;
  last_activity_at: string | null;
}

export interface TrackPresenceState {
  session_id: string;
  surface: AppSurface;
  joined_at: string;
}

export interface StudioRealtimeMinutelyPayload {
  track_id: string;
  creator_id: string;
  minute_bucket: string;
  views: number;
  watch_time_seconds: number;
  impressions: number;
  clicks: number;
  likes_delta: number;
  saves_delta: number;
  shares_delta: number;
}

export interface UserNotificationRecord {
  id: string;
  recipient_id: string;
  actor_id: string | null;
  type: NotificationType;
  entity_type: string | null;
  entity_id: string | null;
  title: string | null;
  message: string | null;
  payload: Record<string, unknown>;
  read_at: string | null;
  is_read: boolean;
  created_at: string;
}

// ============================================================================
// 5. PURE DOMAIN HELPERS
// ============================================================================

/**
 * Authoritative view qualification threshold (mirrors PostgreSQL `rpc_ingest_telemetry_batch`):
 *   LEAST(10, GREATEST(3, floor(track_duration_seconds * 0.25)))
 */
export function computeViewQualificationThreshold(durationSeconds: number): number {
  const safeDuration = Number.isFinite(durationSeconds) && durationSeconds > 0 ? durationSeconds : 0;
  return Math.min(10, Math.max(3, Math.floor(safeDuration * 0.25)));
}

export interface RetentionBucketDelta {
  bucket: number;
  unique_reached: 0 | 1;
  hits: number;
}

export type TelemetryBatchEvent =
  | {
      event_type: 'impression' | 'click';
      track_id: string;
      traffic_source?: TrafficSource;
      app_surface?: AppSurface;
      app_language?: string;
      content_language?: string;
      search_query?: string;
      thumbnail_variant_id?: string;
    }
  | {
      event_type: 'playback_start';
      track_id: string;
      session_id: string;
      traffic_source?: TrafficSource;
      referrer_domain?: string;
      track_duration_seconds?: number;
      app_surface?: AppSurface;
      playback_mode?: PlaybackMode;
      app_language?: string;
      content_language?: string;
      search_query?: string;
      source_track_id?: string;
      source_playlist_id?: string;
      source_playlist_name?: string;
      thumbnail_variant_id?: string;
    }
  | {
      event_type: 'playback_heartbeat';
      track_id: string;
      session_id: string;
      watch_delta_seconds: number;
      position_seconds: number;
      track_duration_seconds?: number;
      traffic_source?: TrafficSource;
      app_surface?: AppSurface;
      playback_mode?: PlaybackMode;
      completed?: boolean;
      early_skip?: boolean;
      app_language?: string;
      content_language?: string;
    }
  | {
      event_type: 'retention_buckets';
      track_id: string;
      session_id: string;
      buckets: RetentionBucketDelta[];
    }
  | {
      event_type: 'share';
      track_id: string;
      channel: ShareChannel;
      traffic_source?: TrafficSource;
      app_surface?: AppSurface;
    }
  | {
      event_type: 'playlist_add' | 'offline_download';
      track_id: string;
      source_playlist_id?: string;
      source_playlist_name?: string;
      app_surface?: AppSurface;
    }
  | {
      event_type:
        | 'clip_impression'
        | 'clip_view'
        | 'clip_swipe'
        | 'clip_loop'
        | 'clip_full_click'
        | 'clip_export';
      track_id: string;
      session_id?: string;
      traffic_source?: TrafficSource;
      app_surface?: AppSurface;
    }
  | {
      event_type: 'notification_event';
      creator_id?: string;
      track_id?: string;
      action: 'sent' | 'clicked' | 'watched';
    };

