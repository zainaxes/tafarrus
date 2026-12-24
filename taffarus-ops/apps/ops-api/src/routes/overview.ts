import {
  DEFAULT_GLOBAL_STATE,
  KV_GLOBAL_STATE_KEY,
  type GlobalControlState,
} from "../../../../packages/ops-contract/src";
import type { OpsEnv } from "../env";
import { queryAnalyticsSql } from "../lib/analyticsSql";
import { dbOne, dbQuery } from "../lib/db";

export interface ServiceHealth {
  id: string;
  name: string;
  status: "online" | "degraded" | "standby";
  latencyMs: number | null;
  detail: string;
}

let cachedHealth: { items: ServiceHealth[]; expiresAt: number } | null = null;

async function probeService(
  id: string,
  name: string,
  fn: () => Promise<{ ok: boolean; detail: string }>
): Promise<ServiceHealth> {
  const t0 = Date.now();
  try {
    const res = await fn();
    return {
      id,
      name,
      status: res.ok ? "online" : "degraded",
      latencyMs: Date.now() - t0,
      detail: res.detail,
    };
  } catch {
    return {
      id,
      name,
      status: "degraded",
      latencyMs: Date.now() - t0,
      detail: "Unreachable or timed out",
    };
  }
}

async function getEcosystemHealth(env: OpsEnv): Promise<ServiceHealth[]> {
  const now = Date.now();
  if (cachedHealth && cachedHealth.expiresAt > now) {
    return cachedHealth.items;
  }

  const items = await Promise.all([
    probeService("yugabyte", "YugabyteDB Aeon (Ops)", async () => {
      const r = await dbOne<{ ok: number }>(env, "SELECT 1 AS ok");
      return { ok: r?.ok === 1, detail: "Hyperdrive YSQL connected" };
    }),
    probeService("kv", "Cloudflare KV (Edge Locks)", async () => {
      const val = await env.OPS_KV.get(KV_GLOBAL_STATE_KEY);
      return {
        ok: val !== null,
        detail: val ? "Global state synced" : "Using defaults",
      };
    }),
    probeService("r2", "Cloudflare R2 (Media)", async () => {
      await env.MAIN_R2.list({ limit: 1 });
      return { ok: true, detail: "Primary bucket readable" };
    }),
    probeService("supabase", "Supabase Auth", async () => {
      if (!env.SUPABASE_URL) {
        return { ok: false, detail: "Missing SUPABASE_URL" };
      }
      const base = env.SUPABASE_URL.replace(/\/+$/, "");
      const headers: HeadersInit = env.SUPABASE_SERVICE_ROLE_KEY
        ? { apikey: env.SUPABASE_SERVICE_ROLE_KEY }
        : {};
      const r = await fetch(`${base}/auth/v1/health`, {
        headers,
        signal: AbortSignal.timeout(2500),
      });
      return { ok: r.ok, detail: `HTTP ${r.status}` };
    }),
    probeService("ia", "Internet Archive (IAS3)", async () => {
      const r = await fetch("https://s3.us.archive.org/?check_limit=1", {
        signal: AbortSignal.timeout(2500),
      });
      return {
        ok: r.ok,
        detail: r.ok ? "Accepting requests" : `Rate/Limit (${r.status})`,
      };
    }),
  ]);

  cachedHealth = { items, expiresAt: now + 60_000 };
  return items;
}

export async function getOverviewPayload(env: OpsEnv) {
  const todayStartMs = new Date().setUTCHours(0, 0, 0, 0);

  const [
    rawState,
    openReports,
    openAppeals,
    actionsToday,
    recentAudit,
    liveSummary,
    todaySummary,
    topLocationsNow,
    health,
  ] = await Promise.all([
    env.OPS_KV.get<GlobalControlState>(KV_GLOBAL_STATE_KEY, "json"),
    dbOne<{ c: number }>(
      env,
      `SELECT COUNT(*)::int AS c FROM ops.report_cases WHERE status IN ('open', 'in_review', 'needs_info')`
    ),
    dbOne<{ c: number }>(
      env,
      `SELECT COUNT(*)::int AS c FROM ops.appeals WHERE status = 'open'`
    ),
    dbOne<{ c: number }>(
      env,
      `SELECT COUNT(*)::int AS c FROM ops.moderation_actions WHERE created_at >= $1`,
      [todayStartMs]
    ),
    dbQuery(
      env,
      `SELECT id, actor_email, action, target_type, target_id, reason_code, created_at
       FROM ops.audit_logs ORDER BY created_at DESC LIMIT 8`
    ),
    queryAnalyticsSql<{ activeUsers: number; liveEvents: number }>(
      env,
      `SELECT COUNT(DISTINCT blob7) AS activeUsers,
              SUM(_sample_interval * double1) AS liveEvents
       FROM taffarus_telemetry
       WHERE timestamp >= NOW() - INTERVAL '15' MINUTE`
    ),
    queryAnalyticsSql<{
      registrationsToday: number;
      activeToday: number;
      playbackSecondsToday: number;
    }>(
      env,
      `SELECT
        SUM(IF(blob1 = 'user_register', _sample_interval * double1, 0)) AS registrationsToday,
        COUNT(DISTINCT blob7) AS activeToday,
        SUM(_sample_interval * double2) AS playbackSecondsToday
       FROM taffarus_telemetry
       WHERE timestamp >= NOW() - INTERVAL '24' HOUR`
    ),
    queryAnalyticsSql<{ country: string; users: number; events: number }>(
      env,
      `SELECT blob5 AS country,
              COUNT(DISTINCT blob7) AS users,
              SUM(_sample_interval * double1) AS events
       FROM taffarus_telemetry
       WHERE timestamp >= NOW() - INTERVAL '24' HOUR
       GROUP BY country ORDER BY users DESC LIMIT 8`
    ),
    getEcosystemHealth(env),
  ]);

  const state = rawState ?? DEFAULT_GLOBAL_STATE;
  const pausedModules = Object.entries(state.modules)
    .filter(([, enabled]) => !enabled)
    .map(([name]) => name);

  return {
    kpis: {
      registrationsToday: Math.round(
        Number(todaySummary[0]?.registrationsToday ?? 0)
      ),
      activeNow15m: Math.round(Number(liveSummary[0]?.activeUsers ?? 0)),
      active24h: Math.round(Number(todaySummary[0]?.activeToday ?? 0)),
      playbackHours24h: Number(
        (Number(todaySummary[0]?.playbackSecondsToday ?? 0) / 3600).toFixed(1)
      ),
      openReports: openReports?.c ?? 0,
      openAppeals: openAppeals?.c ?? 0,
      actionsToday: actionsToday?.c ?? 0,
    },
    topLocations: topLocationsNow.map((row) => ({
      country: row.country || "XX",
      users: Math.round(Number(row.users ?? 0)),
      events: Math.round(Number(row.events ?? 0)),
    })),
    controls: {
      version: state.version,
      pausedModules,
      bannerEnabled: state.banner.enabled,
      bannerMessage: state.banner.message,
      strictTurnstile: state.security.strictTurnstile,
      scraperShieldMode: state.security.scraperShieldMode,
    },
    health,
    recentAudit,
  };
}
