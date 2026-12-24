import type { OpsEnv } from "../env";
import { queryAnalyticsSql } from "../lib/analyticsSql";
import { dbQuery } from "../lib/db";

const RANGE_MAP: Record<string, { sqlInterval: string; days: number }> = {
  "24h": { sqlInterval: "INTERVAL '24' HOUR", days: 1 },
  "7d": { sqlInterval: "INTERVAL '7' DAY", days: 7 },
  "30d": { sqlInterval: "INTERVAL '30' DAY", days: 30 },
  "90d": { sqlInterval: "INTERVAL '90' DAY", days: 90 },
};

async function getAllTimeRollupPayload(env: OpsEnv) {
  const [globalRows, countryRows, contentRows, platformRows, entityRows] =
    await Promise.all([
      dbQuery<{
        day: string;
        events_count: number;
        unique_users: number;
        duration_seconds: number;
        registrations: number;
      }>(
        env,
        `SELECT day, events_count, unique_users, duration_seconds, registrations
         FROM ops.analytics_daily_rollups
         WHERE dimension_type = 'global'
         ORDER BY day ASC`
      ),
      dbQuery<{
        dimension_key: string;
        events: number;
        users: number;
        duration: number;
      }>(
        env,
        `SELECT dimension_key,
                SUM(events_count)::bigint AS events,
                SUM(unique_users)::bigint AS users,
                SUM(duration_seconds)::bigint AS duration
         FROM ops.analytics_daily_rollups
         WHERE dimension_type = 'country'
         GROUP BY dimension_key ORDER BY users DESC LIMIT 50`
      ),
      dbQuery<{
        dimension_key: string;
        events: number;
        users: number;
        duration: number;
      }>(
        env,
        `SELECT dimension_key,
                SUM(events_count)::bigint AS events,
                SUM(unique_users)::bigint AS users,
                SUM(duration_seconds)::bigint AS duration
         FROM ops.analytics_daily_rollups
         WHERE dimension_type = 'content_type'
         GROUP BY dimension_key ORDER BY events DESC`
      ),
      dbQuery<{
        dimension_key: string;
        events: number;
        users: number;
      }>(
        env,
        `SELECT dimension_key,
                SUM(events_count)::bigint AS events,
                SUM(unique_users)::bigint AS users
         FROM ops.analytics_daily_rollups
         WHERE dimension_type = 'platform'
         GROUP BY dimension_key ORDER BY users DESC`
      ),
      dbQuery<{
        dimension_key: string;
        events: number;
        users: number;
        duration: number;
      }>(
        env,
        `SELECT dimension_key,
                SUM(events_count)::bigint AS events,
                SUM(unique_users)::bigint AS users,
                SUM(duration_seconds)::bigint AS duration
         FROM ops.analytics_daily_rollups
         WHERE dimension_type = 'top_entity'
         GROUP BY dimension_key ORDER BY events DESC LIMIT 25`
      ),
    ]);

  const totalEvents = globalRows.reduce((s, r) => s + Number(r.events_count || 0), 0);
  const uniqueUsers = globalRows.reduce((s, r) => s + Number(r.unique_users || 0), 0);
  const totalSeconds = globalRows.reduce((s, r) => s + Number(r.duration_seconds || 0), 0);
  const registrations = globalRows.reduce((s, r) => s + Number(r.registrations || 0), 0);

  return {
    range: "all",
    summary: {
      totalEvents,
      uniqueUsers,
      playbackHours: Number((totalSeconds / 3600).toFixed(1)),
      registrations,
      completionRate: 0,
    },
    dailyTrend: globalRows.map((r) => ({
      day: r.day,
      events: Number(r.events_count || 0),
      users: Number(r.unique_users || 0),
      registrations: Number(r.registrations || 0),
    })),
    byCountry: countryRows.map((r) => ({
      id: r.dimension_key || "XX",
      country: r.dimension_key || "XX",
      users: Number(r.users || 0),
      events: Number(r.events || 0),
      hours: Number((Number(r.duration || 0) / 3600).toFixed(1)),
      topContent: "—",
    })),
    byContentType: contentRows.map((r) => ({
      label: r.dimension_key || "other",
      events: Number(r.events || 0),
      users: Number(r.users || 0),
      hours: Number((Number(r.duration || 0) / 3600).toFixed(1)),
    })),
    byPlatform: platformRows.map((r) => ({
      label: r.dimension_key || "web",
      users: Number(r.users || 0),
      events: Number(r.events || 0),
    })),
    topEntities: entityRows.map((r) => ({
      id: r.dimension_key,
      entityId: r.dimension_key,
      contentType: "—",
      events: Number(r.events || 0),
      users: Number(r.users || 0),
      hours: Number((Number(r.duration || 0) / 3600).toFixed(1)),
    })),
    topSearches: [],
  };
}

export async function getAnalyticsPayload(request: Request, env: OpsEnv) {
  const url = new URL(request.url);
  const rawRange = url.searchParams.get("range") ?? "7d";
  if (rawRange === "all") {
    return getAllTimeRollupPayload(env);
  }

  const rangeKey = Object.prototype.hasOwnProperty.call(RANGE_MAP, rawRange)
    ? rawRange
    : "7d";
  const range = RANGE_MAP[rangeKey];
  const whereWindow = `WHERE timestamp >= NOW() - ${range.sqlInterval}`;

  const [
    summaryRows,
    dailyRows,
    countryRows,
    contentRows,
    platformRows,
    topEntityRows,
    searchRows,
  ] = await Promise.all([
    queryAnalyticsSql<{
      totalEvents: number;
      uniqueUsers: number;
      durationSeconds: number;
      registrations: number;
      playStarts: number;
      playCompletes: number;
    }>(
      env,
      `SELECT
        SUM(_sample_interval * double1) AS totalEvents,
        COUNT(DISTINCT blob7) AS uniqueUsers,
        SUM(_sample_interval * double2) AS durationSeconds,
        SUM(IF(blob1 = 'user_register', _sample_interval * double1, 0)) AS registrations,
        SUM(IF(blob1 = 'play_start', _sample_interval * double1, 0)) AS playStarts,
        SUM(IF(blob1 = 'play_complete', _sample_interval * double1, 0)) AS playCompletes
       FROM taffarus_telemetry ${whereWindow}`
    ),
    queryAnalyticsSql<{
      bucket: string;
      events: number;
      users: number;
      registrations: number;
    }>(
      env,
      `SELECT
        toStartOfInterval(timestamp, INTERVAL '1' DAY) AS bucket,
        SUM(_sample_interval * double1) AS events,
        COUNT(DISTINCT blob7) AS users,
        SUM(IF(blob1 = 'user_register', _sample_interval * double1, 0)) AS registrations
       FROM taffarus_telemetry ${whereWindow}
       GROUP BY bucket ORDER BY bucket ASC`
    ),
    queryAnalyticsSql<{
      country: string;
      users: number;
      events: number;
      durationSeconds: number;
      topContent: string;
    }>(
      env,
      `SELECT
        blob5 AS country,
        COUNT(DISTINCT blob7) AS users,
        SUM(_sample_interval * double1) AS events,
        SUM(_sample_interval * double2) AS durationSeconds,
        any(blob2) AS topContent
       FROM taffarus_telemetry ${whereWindow}
       GROUP BY country ORDER BY users DESC LIMIT 50`
    ),
    queryAnalyticsSql<{
      contentType: string;
      events: number;
      users: number;
      durationSeconds: number;
    }>(
      env,
      `SELECT
        blob2 AS contentType,
        SUM(_sample_interval * double1) AS events,
        COUNT(DISTINCT blob7) AS users,
        SUM(_sample_interval * double2) AS durationSeconds
       FROM taffarus_telemetry ${whereWindow}
         AND blob1 IN ('play_start', 'play_complete', 'read_open', 'clip_view')
       GROUP BY contentType ORDER BY events DESC`
    ),
    queryAnalyticsSql<{
      platform: string;
      users: number;
      events: number;
    }>(
      env,
      `SELECT
        blob4 AS platform,
        COUNT(DISTINCT blob7) AS users,
        SUM(_sample_interval * double1) AS events
       FROM taffarus_telemetry ${whereWindow}
       GROUP BY platform ORDER BY users DESC`
    ),
    queryAnalyticsSql<{
      entityId: string;
      contentType: string;
      events: number;
      users: number;
      durationSeconds: number;
    }>(
      env,
      `SELECT
        blob3 AS entityId,
        any(blob2) AS contentType,
        SUM(_sample_interval * double1) AS events,
        COUNT(DISTINCT blob7) AS users,
        SUM(_sample_interval * double2) AS durationSeconds
       FROM taffarus_telemetry ${whereWindow}
         AND blob3 != ''
         AND blob1 IN ('play_start', 'read_open', 'clip_view')
       GROUP BY entityId ORDER BY events DESC LIMIT 25`
    ),
    queryAnalyticsSql<{ queryTerm: string; searches: number; users: number }>(
      env,
      `SELECT
        blob3 AS queryTerm,
        SUM(_sample_interval * double1) AS searches,
        COUNT(DISTINCT blob7) AS users
       FROM taffarus_telemetry ${whereWindow}
         AND blob1 = 'search' AND blob3 != ''
       GROUP BY queryTerm ORDER BY searches DESC LIMIT 20`
    ),
  ]);

  const s = summaryRows[0];
  const playStarts = Number(s?.playStarts ?? 0);
  const playCompletes = Number(s?.playCompletes ?? 0);
  const completionRate =
    playStarts > 0
      ? Math.min(100, Math.round((playCompletes / playStarts) * 100))
      : 0;

  return {
    range: rangeKey,
    summary: {
      totalEvents: Math.round(Number(s?.totalEvents ?? 0)),
      uniqueUsers: Math.round(Number(s?.uniqueUsers ?? 0)),
      playbackHours: Number((Number(s?.durationSeconds ?? 0) / 3600).toFixed(1)),
      registrations: Math.round(Number(s?.registrations ?? 0)),
      completionRate,
    },
    dailyTrend: dailyRows.map((r) => ({
      day: String(r.bucket).slice(0, 10),
      events: Math.round(Number(r.events ?? 0)),
      users: Math.round(Number(r.users ?? 0)),
      registrations: Math.round(Number(r.registrations ?? 0)),
    })),
    byCountry: countryRows.map((r) => ({
      id: r.country || "XX",
      country: r.country || "XX",
      users: Math.round(Number(r.users ?? 0)),
      events: Math.round(Number(r.events ?? 0)),
      hours: Number((Number(r.durationSeconds ?? 0) / 3600).toFixed(1)),
      topContent: r.topContent || "—",
    })),
    byContentType: contentRows.map((r) => ({
      label: r.contentType || "other",
      events: Math.round(Number(r.events ?? 0)),
      users: Math.round(Number(r.users ?? 0)),
      hours: Number((Number(r.durationSeconds ?? 0) / 3600).toFixed(1)),
    })),
    byPlatform: platformRows.map((r) => ({
      label: r.platform || "web",
      users: Math.round(Number(r.users ?? 0)),
      events: Math.round(Number(r.events ?? 0)),
    })),
    topEntities: topEntityRows.map((r) => ({
      id: r.entityId,
      entityId: r.entityId,
      contentType: r.contentType || "—",
      events: Math.round(Number(r.events ?? 0)),
      users: Math.round(Number(r.users ?? 0)),
      hours: Number((Number(r.durationSeconds ?? 0) / 3600).toFixed(1)),
    })),
    topSearches: searchRows.map((r) => ({
      id: r.queryTerm,
      term: r.queryTerm,
      searches: Math.round(Number(r.searches ?? 0)),
      users: Math.round(Number(r.users ?? 0)),
    })),
  };
}
