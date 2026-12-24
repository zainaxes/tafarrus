import {
  DEFAULT_GLOBAL_STATE,
  KV_GLOBAL_STATE_KEY,
  KV_SEO_RULES_KEY,
  PLATFORM_MODULES,
  type GlobalControlState,
} from "../../../../packages/ops-contract/src";
import type { AdminIdentity, OpsEnv } from "../env";
import {
  asBool,
  asJsonRecord,
  asStringArray,
  dbExec,
  dbOne,
  dbQuery,
} from "../lib/db";
import { syncGlobalStateToKv } from "../lib/kvSync";
import { writeAuditLog } from "../middleware/zeroTrust";

export const KV_ACTIVE_BROADCASTS_KEY = "control:active_broadcasts";
export const KV_RUNTIME_SETTINGS_KEY = "control:runtime_settings";
export { KV_SEO_RULES_KEY };

const BROADCAST_COLS = `id, title, body, link_url, platforms_json, locales_json,
  countries_json, is_blocking::int AS is_blocking, starts_at, ends_at,
  is_active::int AS is_active, created_by, created_at`;

const DEFAULT_RUNTIME = {
  calcMethod: "karachi",
  asrJuristic: "hanafi",
  locationAlertsPaused: false,
  supporterHeading: "Keep Taffarus ad-free",
  supporterBody:
    "Taffarus is independent and ad-free. Voluntary support helps cover servers and archiving.",
  supporterCtaUrl: "https://taffarus.com/support",
  sitemapLastRebuiltAt: null as number | null,
  sitemapUrlCount: 0,
};

function safeJsonParse<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

async function syncBroadcastsToKv(env: OpsEnv): Promise<void> {
  const now = Date.now();
  const rows = await dbQuery<{
    id: string;
    title: string;
    body: string;
    link_url: string | null;
    platforms_json: unknown;
    locales_json: unknown;
    countries_json: unknown;
    is_blocking: boolean;
    starts_at: number;
    ends_at: number | null;
  }>(
    env,
    `SELECT id, title, body, link_url, platforms_json, locales_json,
            countries_json, is_blocking, starts_at, ends_at
     FROM ops.system_broadcasts
     WHERE is_active = TRUE AND (ends_at IS NULL OR ends_at > $1)
     ORDER BY starts_at DESC
     LIMIT 25`,
    [now]
  );

  const payload = rows.map((r) => ({
    id: r.id,
    title: r.title,
    body: r.body,
    linkUrl: r.link_url,
    platforms: asStringArray(r.platforms_json),
    locales: asStringArray(r.locales_json),
    countries: asStringArray(r.countries_json),
    isBlocking: asBool(r.is_blocking),
    startsAt: r.starts_at,
    endsAt: r.ends_at,
  }));

  await env.OPS_KV.put(KV_ACTIVE_BROADCASTS_KEY, JSON.stringify(payload));
}

async function syncSeoRulesToKv(env: OpsEnv): Promise<void> {
  const rows = await dbQuery<{
    path_pattern: string;
    directive: "410_gone" | "noindex" | "canonical_override";
    canonical_target: string | null;
  }>(
    env,
    `SELECT path_pattern, directive, canonical_target FROM ops.seo_url_rules`
  );

  const map: Record<string, { directive: string; canonical?: string }> = {};
  for (const r of rows) {
    map[r.path_pattern] = {
      directive: r.directive,
      ...(r.canonical_target ? { canonical: r.canonical_target } : {}),
    };
  }
  await env.OPS_KV.put(KV_SEO_RULES_KEY, JSON.stringify(map));
}

export async function handlePublicBroadcasts(
  request: Request,
  env: OpsEnv,
  ctx: ExecutionContext
): Promise<Response> {
  const cache = caches.default;
  const cacheKey = new Request(request.url, { method: "GET" });
  const cached = await cache.match(cacheKey);
  if (cached) return cached;

  const [broadcastsRaw, runtimeRaw] = await Promise.all([
    env.OPS_KV.get(KV_ACTIVE_BROADCASTS_KEY),
    env.OPS_KV.get(KV_RUNTIME_SETTINGS_KEY),
  ]);

  const body = JSON.stringify({
    broadcasts: safeJsonParse(broadcastsRaw, []),
    runtime: safeJsonParse(runtimeRaw, DEFAULT_RUNTIME),
  });

  const response = new Response(body, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "public, max-age=60, stale-while-revalidate=120",
      "Access-Control-Allow-Origin": "*",
      "X-Content-Type-Options": "nosniff",
    },
  });
  ctx.waitUntil(cache.put(cacheKey, response.clone()));
  return response;
}

export async function getSystemPayload(env: OpsEnv) {
  const [
    rawState,
    versions,
    broadcasts,
    runtimeRow,
    seoRules,
    indexNowLogs,
  ] = await Promise.all([
    env.OPS_KV.get<GlobalControlState>(KV_GLOBAL_STATE_KEY, "json"),
    dbQuery(
      env,
      `SELECT version, changed_by, change_summary, created_at
       FROM ops.remote_config_versions ORDER BY version DESC LIMIT 20`
    ),
    dbQuery(
      env,
      `SELECT ${BROADCAST_COLS} FROM ops.system_broadcasts ORDER BY created_at DESC LIMIT 50`
    ),
    dbOne<{
      calc_method: string;
      asr_juristic: string;
      location_alerts_paused: boolean;
      supporter_heading: string;
      supporter_body: string;
      supporter_cta_url: string;
      sitemap_last_rebuilt_at: number | null;
      sitemap_url_count: number;
    }>(
      env,
      `SELECT * FROM ops.ecosystem_runtime_settings WHERE id = 'default'`
    ),
    dbQuery(
      env,
      `SELECT * FROM ops.seo_url_rules ORDER BY created_at DESC LIMIT 200`
    ),
    dbQuery(
      env,
      `SELECT * FROM ops.seo_indexnow_logs ORDER BY created_at DESC LIMIT 30`
    ),
  ]);

  const state = rawState ?? DEFAULT_GLOBAL_STATE;
  const pausedCount = Object.values(state.modules).filter((v) => !v).length;

  return {
    state,
    versions,
    broadcasts,
    runtime: runtimeRow
      ? {
          calcMethod: runtimeRow.calc_method,
          asrJuristic: runtimeRow.asr_juristic,
          locationAlertsPaused: asBool(runtimeRow.location_alerts_paused),
          supporterHeading: runtimeRow.supporter_heading,
          supporterBody: runtimeRow.supporter_body,
          supporterCtaUrl: runtimeRow.supporter_cta_url,
          sitemapLastRebuiltAt: runtimeRow.sitemap_last_rebuilt_at,
          sitemapUrlCount: runtimeRow.sitemap_url_count,
        }
      : DEFAULT_RUNTIME,
    seoRules,
    indexNowLogs,
    stats: {
      configVersion: state.version,
      activeModules: PLATFORM_MODULES.length - pausedCount,
      pausedModules: pausedCount,
      activeBroadcasts: broadcasts.filter(
        (b) => (b as { is_active: number }).is_active === 1
      ).length,
      seoRulesCount: seoRules.length,
    },
  };
}

export async function saveGlobalState(
  request: Request,
  env: OpsEnv,
  actor: AdminIdentity
): Promise<{ status: number; body: unknown }> {
  const b = (await request.json().catch(() => null)) as {
    state?: Partial<GlobalControlState>;
    changeSummary?: string;
    preset?: "under_attack" | "normal_all_open";
  } | null;

  const current =
    (await env.OPS_KV.get<GlobalControlState>(KV_GLOBAL_STATE_KEY, "json")) ??
    DEFAULT_GLOBAL_STATE;
  const now = Date.now();
  let next: GlobalControlState;
  let summary = b?.changeSummary?.trim() || "Updated remote configuration";

  if (b?.preset === "under_attack") {
    next = {
      ...current,
      version: current.version + 1,
      updatedAt: now,
      modules: {
        ...current.modules,
        signups: false,
        creator_uploads: false,
        profile_edits: false,
        clips: false,
        tadabbur: true,
        audio_library: true,
        books: true,
        live_radio: true,
      },
      security: {
        strictTurnstile: true,
        scraperShieldMode: "strict",
      },
    };
    summary =
      "Activated Under-Attack Defense Preset (reading & audio kept online)";
  } else if (b?.preset === "normal_all_open") {
    const allOpen = { ...current.modules };
    for (const mod of PLATFORM_MODULES) allOpen[mod] = true;
    next = {
      ...current,
      version: current.version + 1,
      updatedAt: now,
      modules: allOpen,
      security: {
        strictTurnstile: false,
        scraperShieldMode: "normal",
      },
    };
    summary = "Restored Normal Mode (all modules active)";
  } else if (b?.state) {
    next = {
      version: current.version + 1,
      updatedAt: now,
      modules: {
        ...DEFAULT_GLOBAL_STATE.modules,
        ...current.modules,
        ...(b.state.modules ?? {}),
      },
      versions: {
        android: {
          ...current.versions.android,
          ...(b.state.versions?.android ?? {}),
        },
        desktop: {
          ...current.versions.desktop,
          ...(b.state.versions?.desktop ?? {}),
        },
      },
      banner: { ...current.banner, ...(b.state.banner ?? {}) },
      supporterPrompt: {
        ...current.supporterPrompt,
        ...(b.state.supporterPrompt ?? {}),
      },
      security: { ...current.security, ...(b.state.security ?? {}) },
      storageOverrides: current.storageOverrides ?? {},
    };
  } else {
    return { status: 400, body: { error: "Provide state or preset" } };
  }

  await dbExec(
    env,
    `INSERT INTO ops.remote_config_versions (config_json, changed_by, change_summary, created_at)
     VALUES ($1::jsonb, $2, $3, $4)`,
    [JSON.stringify(next), actor.email, summary, now]
  );

  await syncGlobalStateToKv(env, next);
  await writeAuditLog(env, actor, {
    action: b?.preset ? `system_preset_${b.preset}` : "remote_config_updated",
    targetType: "remote_config",
    targetId: `v${next.version}`,
    reasonCode: "system_control",
    reasonNote: summary,
    before: { version: current.version, security: current.security },
    after: { version: next.version, security: next.security },
  });

  return { status: 200, body: { ok: true, state: next } };
}

export async function rollbackGlobalState(
  request: Request,
  env: OpsEnv,
  actor: AdminIdentity
): Promise<{ status: number; body: unknown }> {
  const b = (await request.json().catch(() => null)) as {
    version?: number;
  } | null;
  if (!b?.version || !Number.isInteger(b.version)) {
    return { status: 400, body: { error: "version integer is required" } };
  }

  const target = await dbOne<{ version: number; config_json: unknown }>(
    env,
    `SELECT version, config_json FROM ops.remote_config_versions WHERE version = $1`,
    [b.version]
  );

  if (!target) {
    return { status: 404, body: { error: "Config version not found" } };
  }

  const restored = asJsonRecord(target.config_json) as unknown as GlobalControlState;
  if (!restored || !restored.modules) {
    return { status: 500, body: { error: "Stored config snapshot is invalid" } };
  }

  const current =
    (await env.OPS_KV.get<GlobalControlState>(KV_GLOBAL_STATE_KEY, "json")) ??
    DEFAULT_GLOBAL_STATE;
  const now = Date.now();
  const next: GlobalControlState = {
    ...restored,
    version: current.version + 1,
    updatedAt: now,
    storageOverrides: current.storageOverrides ?? {},
  };

  const summary = `Rolled back remote config to snapshot #${target.version}`;
  await dbExec(
    env,
    `INSERT INTO ops.remote_config_versions (config_json, changed_by, change_summary, created_at)
     VALUES ($1::jsonb, $2, $3, $4)`,
    [JSON.stringify(next), actor.email, summary, now]
  );

  await syncGlobalStateToKv(env, next);
  await writeAuditLog(env, actor, {
    action: "remote_config_rollback",
    targetType: "remote_config",
    targetId: `v${next.version}`,
    reasonCode: "system_control",
    reasonNote: summary,
  });

  return { status: 200, body: { ok: true, state: next } };
}

export async function saveBroadcast(
  request: Request,
  env: OpsEnv,
  actor: AdminIdentity
): Promise<{ status: number; body: unknown }> {
  const b = (await request.json().catch(() => null)) as {
    id?: string;
    title?: string;
    body?: string;
    linkUrl?: string | null;
    platforms?: string[];
    locales?: string[];
    countries?: string[];
    isBlocking?: boolean;
    endsAt?: number | null;
    isActive?: boolean;
  } | null;

  if (!b?.title?.trim() || !b.body?.trim()) {
    return { status: 400, body: { error: "title and body are required" } };
  }

  const now = Date.now();
  const id =
    b.id?.trim() || `brd_${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`;
  const clean = (arr?: string[], fallback: string[] = []) =>
    JSON.stringify(
      Array.isArray(arr) && arr.length > 0
        ? arr.map((x) => x.trim()).filter(Boolean)
        : fallback
    );

  await dbExec(
    env,
    `INSERT INTO ops.system_broadcasts (
      id, title, body, link_url, platforms_json, locales_json, countries_json,
      is_blocking, starts_at, ends_at, is_active, created_by, created_at
    ) VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7::jsonb, $8, $9, $10, $11, $12, $9)
    ON CONFLICT (id) DO UPDATE SET
      title = EXCLUDED.title,
      body = EXCLUDED.body,
      link_url = EXCLUDED.link_url,
      platforms_json = EXCLUDED.platforms_json,
      locales_json = EXCLUDED.locales_json,
      countries_json = EXCLUDED.countries_json,
      is_blocking = EXCLUDED.is_blocking,
      ends_at = EXCLUDED.ends_at,
      is_active = EXCLUDED.is_active`,
    [
      id,
      b.title.trim(),
      b.body.trim(),
      b.linkUrl?.trim() || null,
      clean(b.platforms, ["web", "android", "desktop"]),
      clean(b.locales, []),
      clean(b.countries, []),
      Boolean(b.isBlocking),
      now,
      b.endsAt ?? null,
      b.isActive !== false,
      actor.email,
    ]
  );

  await syncBroadcastsToKv(env);
  await writeAuditLog(env, actor, {
    action: "system_broadcast_saved",
    targetType: "broadcast",
    targetId: id,
    reasonCode: "comms",
    after: { title: b.title, isActive: b.isActive !== false },
  });

  return { status: 200, body: { ok: true, id } };
}

export async function deleteBroadcast(
  env: OpsEnv,
  actor: AdminIdentity,
  rawId: string
): Promise<{ status: number; body: unknown }> {
  const id = decodeURIComponent(rawId);
  await dbExec(env, `DELETE FROM ops.system_broadcasts WHERE id = $1`, [id]);
  await syncBroadcastsToKv(env);
  await writeAuditLog(env, actor, {
    action: "system_broadcast_deleted",
    targetType: "broadcast",
    targetId: id,
    reasonCode: "comms",
  });
  return { status: 200, body: { ok: true } };
}

export async function saveRuntimeSettings(
  request: Request,
  env: OpsEnv,
  actor: AdminIdentity
): Promise<{ status: number; body: unknown }> {
  const b = (await request.json().catch(() => null)) as {
    calcMethod?: string;
    asrJuristic?: string;
    locationAlertsPaused?: boolean;
    supporterHeading?: string;
    supporterBody?: string;
    supporterCtaUrl?: string;
  } | null;

  const now = Date.now();
  const next = {
    calcMethod: b?.calcMethod?.trim() || DEFAULT_RUNTIME.calcMethod,
    asrJuristic: b?.asrJuristic?.trim() || DEFAULT_RUNTIME.asrJuristic,
    locationAlertsPaused: Boolean(b?.locationAlertsPaused),
    supporterHeading:
      b?.supporterHeading?.trim() || DEFAULT_RUNTIME.supporterHeading,
    supporterBody: b?.supporterBody?.trim() || DEFAULT_RUNTIME.supporterBody,
    supporterCtaUrl:
      b?.supporterCtaUrl?.trim() || DEFAULT_RUNTIME.supporterCtaUrl,
  };

  await dbExec(
    env,
    `INSERT INTO ops.ecosystem_runtime_settings (
      id, calc_method, asr_juristic, location_alerts_paused,
      supporter_heading, supporter_body, supporter_cta_url, updated_by, updated_at
    ) VALUES ('default', $1, $2, $3, $4, $5, $6, $7, $8)
    ON CONFLICT (id) DO UPDATE SET
      calc_method = EXCLUDED.calc_method,
      asr_juristic = EXCLUDED.asr_juristic,
      location_alerts_paused = EXCLUDED.location_alerts_paused,
      supporter_heading = EXCLUDED.supporter_heading,
      supporter_body = EXCLUDED.supporter_body,
      supporter_cta_url = EXCLUDED.supporter_cta_url,
      updated_by = EXCLUDED.updated_by,
      updated_at = EXCLUDED.updated_at`,
    [
      next.calcMethod,
      next.asrJuristic,
      next.locationAlertsPaused,
      next.supporterHeading,
      next.supporterBody,
      next.supporterCtaUrl,
      actor.email,
      now,
    ]
  );

  await env.OPS_KV.put(
    KV_RUNTIME_SETTINGS_KEY,
    JSON.stringify({ ...next, updatedAt: now })
  );
  await writeAuditLog(env, actor, {
    action: "runtime_settings_updated",
    targetType: "runtime_settings",
    targetId: "default",
    reasonCode: "system_control",
    after: next,
  });

  return { status: 200, body: { ok: true, runtime: next } };
}

export async function submitIndexNow(
  request: Request,
  env: OpsEnv,
  actor: AdminIdentity
): Promise<{ status: number; body: unknown }> {
  const b = (await request.json().catch(() => null)) as {
    urls?: string[];
  } | null;
  const urls = Array.isArray(b?.urls)
    ? Array.from(
        new Set(b.urls.map((u) => u.trim()).filter((u) => u.startsWith("https://")))
      ).slice(0, 1000)
    : [];

  if (urls.length === 0) {
    return { status: 400, body: { error: "Provide at least one https:// URL" } };
  }
  if (!env.INDEXNOW_KEY) {
    return {
      status: 400,
      body: { error: "INDEXNOW_KEY secret is not configured in ops-api" },
    };
  }

  const host = new URL(env.PUBLIC_APP_ORIGIN).host;
  const endpoint = "https://api.indexnow.org/indexnow";

  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify({
      host,
      key: env.INDEXNOW_KEY,
      keyLocation: `${env.PUBLIC_APP_ORIGIN}/${env.INDEXNOW_KEY}.txt`,
      urlList: urls,
    }),
  });

  const logId = `inx_${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`;
  await dbExec(
    env,
    `INSERT INTO ops.seo_indexnow_logs (
      id, host, urls_count, sample_urls_json, http_status, endpoint, triggered_by, created_at
    ) VALUES ($1, $2, $3, $4::jsonb, $5, $6, $7, $8)`,
    [
      logId,
      host,
      urls.length,
      JSON.stringify(urls.slice(0, 5)),
      res.status,
      endpoint,
      actor.email,
      Date.now(),
    ]
  );

  await writeAuditLog(env, actor, {
    action: "seo_indexnow_submitted",
    targetType: "seo",
    targetId: logId,
    reasonCode: "seo_ops",
    after: { urlsCount: urls.length, httpStatus: res.status },
  });

  return {
    status: 200,
    body: { ok: res.ok, httpStatus: res.status, urlsCount: urls.length },
  };
}

export async function triggerSitemapRebuild(
  env: OpsEnv,
  actor: AdminIdentity
): Promise<{ status: number; body: unknown }> {
  const now = Date.now();
  let urlCount = 0;

  if (env.SITEMAP_REBUILD_HOOK) {
    const res = await fetch(env.SITEMAP_REBUILD_HOOK, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ triggeredBy: actor.email, timestamp: now }),
    });
    if (!res.ok) {
      return {
        status: 502,
        body: { error: `Sitemap rebuild hook returned HTTP ${res.status}` },
      };
    }
    const payload = (await res.json().catch(() => ({}))) as {
      urlCount?: number;
    };
    urlCount = Number(payload.urlCount ?? 0);
  }

  await dbExec(
    env,
    `INSERT INTO ops.ecosystem_runtime_settings (
      id, sitemap_last_rebuilt_at, sitemap_url_count, updated_by, updated_at
    ) VALUES ('default', $1, $2, $3, $1)
    ON CONFLICT (id) DO UPDATE SET
      sitemap_last_rebuilt_at = EXCLUDED.sitemap_last_rebuilt_at,
      sitemap_url_count = CASE WHEN EXCLUDED.sitemap_url_count > 0 THEN EXCLUDED.sitemap_url_count ELSE ops.ecosystem_runtime_settings.sitemap_url_count END,
      updated_by = EXCLUDED.updated_by,
      updated_at = EXCLUDED.updated_at`,
    [now, urlCount, actor.email]
  );

  await env.OPS_QUEUE.send({
    type: "purge_cdn_urls",
    urls: [`${env.PUBLIC_APP_ORIGIN}/sitemap.xml`],
  });

  await writeAuditLog(env, actor, {
    action: "seo_sitemap_rebuilt",
    targetType: "seo",
    targetId: "sitemap.xml",
    reasonCode: "seo_ops",
    after: { urlCount, hookConfigured: Boolean(env.SITEMAP_REBUILD_HOOK) },
  });

  return { status: 200, body: { ok: true, rebuiltAt: now, urlCount } };
}

export async function saveSeoRule(
  request: Request,
  env: OpsEnv,
  actor: AdminIdentity
): Promise<{ status: number; body: unknown }> {
  const b = (await request.json().catch(() => null)) as {
    pathPattern?: string;
    directive?: "410_gone" | "noindex" | "canonical_override";
    canonicalTarget?: string | null;
    reason?: string;
  } | null;

  const pathPattern = (b?.pathPattern ?? "").trim();
  if (
    !pathPattern.startsWith("/") ||
    !b?.directive ||
    !["410_gone", "noindex", "canonical_override"].includes(b.directive)
  ) {
    return {
      status: 400,
      body: {
        error: "pathPattern starting with '/' and valid directive required",
      },
    };
  }

  const id = `seo_${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`;
  await dbExec(
    env,
    `INSERT INTO ops.seo_url_rules (id, path_pattern, directive, canonical_target, reason, added_by, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (path_pattern) DO UPDATE SET
       directive = EXCLUDED.directive,
       canonical_target = EXCLUDED.canonical_target,
       reason = EXCLUDED.reason`,
    [
      id,
      pathPattern,
      b.directive,
      b.canonicalTarget?.trim() || null,
      b.reason?.trim() || "",
      actor.email,
      Date.now(),
    ]
  );

  await Promise.all([
    syncSeoRulesToKv(env),
    env.OPS_QUEUE.send({
      type: "purge_cdn_urls",
      urls: [`${env.PUBLIC_APP_ORIGIN}${pathPattern}`],
    }),
  ]);

  await writeAuditLog(env, actor, {
    action: "seo_rule_saved",
    targetType: "seo_rule",
    targetId: pathPattern,
    reasonCode: "seo_ops",
    after: {
      directive: b.directive,
      canonicalTarget: b.canonicalTarget ?? null,
    },
  });

  return { status: 200, body: { ok: true, id, pathPattern } };
}

export async function deleteSeoRule(
  env: OpsEnv,
  actor: AdminIdentity,
  rawId: string
): Promise<{ status: number; body: unknown }> {
  const id = decodeURIComponent(rawId);
  await dbExec(env, `DELETE FROM ops.seo_url_rules WHERE id = $1`, [id]);
  await syncSeoRulesToKv(env);
  await writeAuditLog(env, actor, {
    action: "seo_rule_deleted",
    targetType: "seo_rule",
    targetId: id,
    reasonCode: "seo_ops",
  });
  return { status: 200, body: { ok: true } };
}
