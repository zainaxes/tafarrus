import type { OpsEnv } from "../env";
import { dbTx } from "./db";

const DATASET = "taffarus_telemetry";

export async function queryAnalyticsSql<T extends Record<string, unknown>>(
  env: OpsEnv,
  sql: string
): Promise<T[]> {
  if (!env.CF_ACCOUNT_ID || !env.CF_ANALYTICS_API_TOKEN) {
    return [];
  }

  try {
    const res = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${env.CF_ACCOUNT_ID}/analytics_engine/sql`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${env.CF_ANALYTICS_API_TOKEN}`,
          "Content-Type": "text/plain",
        },
        body: `${sql.trim()} FORMAT JSON`,
      }
    );

    if (!res.ok) {
      console.warn(
        JSON.stringify({
          event: "analytics_sql_failed",
          status: res.status,
        })
      );
      return [];
    }

    const json = (await res.json()) as { data?: T[] };
    return Array.isArray(json.data) ? json.data : [];
  } catch (err) {
    console.warn(
      JSON.stringify({
        event: "analytics_sql_error",
        error: err instanceof Error ? err.message : String(err),
      })
    );
    return [];
  }
}

/**
 * Called by the daily 00:15 UTC cron to archive yesterday's metrics permanently
 * in YugabyteDB (`ops.analytics_daily_rollups`).
 */
export async function rollupYesterdayAnalytics(env: OpsEnv): Promise<void> {
  if (!env.CF_ACCOUNT_ID || !env.CF_ANALYTICS_API_TOKEN) {
    return;
  }

  const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
  const start = `${yesterday} 00:00:00`;
  const end = `${yesterday} 23:59:59`;

  const [globalRows, countryRows, platformRows, contentRows, entityRows] =
    await Promise.all([
      queryAnalyticsSql<{
        events: number;
        uniques: number;
        duration: number;
        regs: number;
      }>(
        env,
        `SELECT
          SUM(_sample_interval * double1) AS events,
          COUNT(DISTINCT blob7) AS uniques,
          SUM(_sample_interval * double2) AS duration,
          SUM(IF(blob1 = 'user_register', _sample_interval * double1, 0)) AS regs
         FROM ${DATASET}
         WHERE timestamp >= toDateTime('${start}') AND timestamp <= toDateTime('${end}')`
      ),
      queryAnalyticsSql<{
        k: string;
        events: number;
        uniques: number;
        duration: number;
      }>(
        env,
        `SELECT blob5 AS k,
          SUM(_sample_interval * double1) AS events,
          COUNT(DISTINCT blob7) AS uniques,
          SUM(_sample_interval * double2) AS duration
         FROM ${DATASET}
         WHERE timestamp >= toDateTime('${start}') AND timestamp <= toDateTime('${end}')
         GROUP BY k ORDER BY events DESC LIMIT 100`
      ),
      queryAnalyticsSql<{
        k: string;
        events: number;
        uniques: number;
        duration: number;
      }>(
        env,
        `SELECT blob4 AS k,
          SUM(_sample_interval * double1) AS events,
          COUNT(DISTINCT blob7) AS uniques,
          SUM(_sample_interval * double2) AS duration
         FROM ${DATASET}
         WHERE timestamp >= toDateTime('${start}') AND timestamp <= toDateTime('${end}')
         GROUP BY k`
      ),
      queryAnalyticsSql<{
        k: string;
        events: number;
        uniques: number;
        duration: number;
      }>(
        env,
        `SELECT blob2 AS k,
          SUM(_sample_interval * double1) AS events,
          COUNT(DISTINCT blob7) AS uniques,
          SUM(_sample_interval * double2) AS duration
         FROM ${DATASET}
         WHERE timestamp >= toDateTime('${start}') AND timestamp <= toDateTime('${end}')
           AND blob1 IN ('play_start', 'play_complete', 'read_open', 'clip_view')
         GROUP BY k`
      ),
      queryAnalyticsSql<{
        k: string;
        events: number;
        uniques: number;
        duration: number;
      }>(
        env,
        `SELECT blob3 AS k,
          SUM(_sample_interval * double1) AS events,
          COUNT(DISTINCT blob7) AS uniques,
          SUM(_sample_interval * double2) AS duration
         FROM ${DATASET}
         WHERE timestamp >= toDateTime('${start}') AND timestamp <= toDateTime('${end}')
           AND blob3 != ''
           AND blob1 IN ('play_start', 'read_open', 'clip_view')
         GROUP BY k ORDER BY events DESC LIMIT 50`
      ),
    ]);

  const rows: Array<[string, string, number, number, number, number]> = [];
  const push = (
    dimType: string,
    dimKey: string,
    events: number,
    uniques: number,
    duration: number,
    regs = 0
  ) => {
    rows.push([
      dimType,
      dimKey || "unknown",
      Math.round(Number(events || 0)),
      Math.round(Number(uniques || 0)),
      Math.round(Number(duration || 0)),
      Math.round(Number(regs || 0)),
    ]);
  };

  const g = globalRows[0];
  if (g) push("global", "all", g.events, g.uniques, g.duration, g.regs);
  for (const r of countryRows) push("country", r.k, r.events, r.uniques, r.duration);
  for (const r of platformRows) push("platform", r.k, r.events, r.uniques, r.duration);
  for (const r of contentRows) push("content_type", r.k, r.events, r.uniques, r.duration);
  for (const r of entityRows) push("top_entity", r.k, r.events, r.uniques, r.duration);

  if (rows.length > 0) {
    await dbTx(env, async (tx) => {
      for (const [dimType, dimKey, events, uniques, duration, regs] of rows) {
        await tx.exec(
          `INSERT INTO ops.analytics_daily_rollups (
            day, dimension_type, dimension_key, events_count, unique_users, duration_seconds, registrations
          ) VALUES ($1, $2, $3, $4, $5, $6, $7)
          ON CONFLICT (day, dimension_type, dimension_key) DO UPDATE SET
            events_count = EXCLUDED.events_count,
            unique_users = EXCLUDED.unique_users,
            duration_seconds = EXCLUDED.duration_seconds,
            registrations = EXCLUDED.registrations`,
          [yesterday, dimType, dimKey, events, uniques, duration, regs]
        );
      }
    });
  }

  console.log(
    JSON.stringify({
      event: "analytics_rollup_complete",
      day: yesterday,
      rowsUpserted: rows.length,
    })
  );
}
