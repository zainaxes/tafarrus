import type { AdminIdentity, OpsEnv } from "../env";
import { asStringArray, dbExec, dbOne, dbQuery, dbTx } from "../lib/db";
import { writeAuditLog } from "../middleware/zeroTrust";

export const KV_DISCOVERY_MANIFEST_KEY = "control:discovery_manifest";

const SHELF_COLS = `id, slug, title, subtitle, shelf_type, item_ids_json,
  locales_json, countries_json, sort_order, starts_at, ends_at,
  is_active::int AS is_active, updated_by, updated_at`;

export interface ClipsRankingRow {
  id: string;
  completion_weight: number;
  recency_weight: number;
  verified_boost: number;
  language_match_weight: number;
  diversity_decay: number;
  max_consecutive_same_creator: number;
  updated_by: string;
  updated_at: number;
}

const DEFAULT_RANKING = {
  completionWeight: 0.4,
  recencyWeight: 0.25,
  verifiedBoost: 0.2,
  languageMatchWeight: 0.15,
  diversityDecay: 0.3,
  maxConsecutiveSameCreator: 2,
};

async function syncDiscoveryManifestToKv(env: OpsEnv): Promise<void> {
  const now = Date.now();
  const [shelves, rankingRow, clips, searches, syns] = await Promise.all([
    dbQuery<{
      id: string;
      slug: string;
      title: string;
      subtitle: string | null;
      shelf_type: string;
      item_ids_json: unknown;
      locales_json: unknown;
      countries_json: unknown;
      sort_order: number;
      starts_at: number | null;
      ends_at: number | null;
    }>(
      env,
      `SELECT id, slug, title, subtitle, shelf_type, item_ids_json,
              locales_json, countries_json, sort_order, starts_at, ends_at
       FROM ops.discovery_shelves
       WHERE is_active = TRUE
       ORDER BY sort_order ASC, updated_at DESC`
    ),
    dbOne<ClipsRankingRow>(
      env,
      `SELECT * FROM ops.clips_ranking_config WHERE id = 'default'`
    ),
    dbQuery<{
      clip_id: string;
      mode: "pin" | "boost" | "suppress";
      boost_multiplier: number;
      pin_position: number | null;
      expires_at: number | null;
    }>(
      env,
      `SELECT clip_id, mode, boost_multiplier, pin_position, expires_at
       FROM ops.clips_feed_overrides
       WHERE expires_at IS NULL OR expires_at > $1`,
      [now]
    ),
    dbQuery<{
      query_normalized: string;
      locale: string;
      action: "pin_top" | "suppress";
      target_type: string;
      target_id: string;
      position: number;
    }>(
      env,
      `SELECT query_normalized, locale, action, target_type, target_id, position
       FROM ops.search_overrides
       ORDER BY position ASC`
    ),
    dbQuery<{ canonical_term: string; variants_json: unknown; locale: string }>(
      env,
      `SELECT canonical_term, variants_json, locale FROM ops.search_synonyms`
    ),
  ]);

  const manifest = {
    version: now,
    shelves: shelves.map((s) => ({
      id: s.id,
      slug: s.slug,
      title: s.title,
      subtitle: s.subtitle,
      type: s.shelf_type,
      itemIds: asStringArray(s.item_ids_json),
      locales: asStringArray(s.locales_json),
      countries: asStringArray(s.countries_json),
      sortOrder: s.sort_order,
      startsAt: s.starts_at,
      endsAt: s.ends_at,
    })),
    clips: {
      weights: rankingRow
        ? {
            completionWeight: rankingRow.completion_weight,
            recencyWeight: rankingRow.recency_weight,
            verifiedBoost: rankingRow.verified_boost,
            languageMatchWeight: rankingRow.language_match_weight,
            diversityDecay: rankingRow.diversity_decay,
            maxConsecutiveSameCreator: rankingRow.max_consecutive_same_creator,
          }
        : DEFAULT_RANKING,
      pinned: clips
        .filter((c) => c.mode === "pin")
        .sort((a, b) => (a.pin_position ?? 99) - (b.pin_position ?? 99))
        .map((c) => ({
          clipId: c.clip_id,
          position: c.pin_position ?? 1,
          expiresAt: c.expires_at,
        })),
      boosted: clips
        .filter((c) => c.mode === "boost")
        .map((c) => ({
          clipId: c.clip_id,
          multiplier: c.boost_multiplier,
          expiresAt: c.expires_at,
        })),
      suppressed: clips.filter((c) => c.mode === "suppress").map((c) => c.clip_id),
    },
    search: {
      pinned: searches
        .filter((r) => r.action === "pin_top")
        .map((r) => ({
          query: r.query_normalized,
          locale: r.locale,
          targetType: r.target_type,
          targetId: r.target_id,
          position: r.position,
        })),
      suppressed: searches
        .filter((r) => r.action === "suppress")
        .map((r) => ({
          query: r.query_normalized,
          targetType: r.target_type,
          targetId: r.target_id,
        })),
      synonyms: syns.map((s) => ({
        canonical: s.canonical_term,
        variants: asStringArray(s.variants_json),
        locale: s.locale,
      })),
    },
  };

  await env.OPS_KV.put(KV_DISCOVERY_MANIFEST_KEY, JSON.stringify(manifest));
}

export async function handlePublicDiscoveryManifest(
  request: Request,
  env: OpsEnv,
  ctx: ExecutionContext
): Promise<Response> {
  const cache = caches.default;
  const cacheKey = new Request(request.url, { method: "GET" });
  const cached = await cache.match(cacheKey);
  if (cached) return cached;

  const raw =
    (await env.OPS_KV.get(KV_DISCOVERY_MANIFEST_KEY)) ??
    JSON.stringify({
      version: 0,
      shelves: [],
      clips: {
        weights: DEFAULT_RANKING,
        pinned: [],
        boosted: [],
        suppressed: [],
      },
      search: { pinned: [], suppressed: [], synonyms: [] },
    });

  const response = new Response(raw, {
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

export async function getDiscoveryPayload(env: OpsEnv) {
  const [shelves, rankingRow, overrides, searchOverrides, synonyms] =
    await Promise.all([
      dbQuery(
        env,
        `SELECT ${SHELF_COLS} FROM ops.discovery_shelves ORDER BY sort_order ASC, updated_at DESC`
      ),
      dbOne<ClipsRankingRow>(
        env,
        `SELECT * FROM ops.clips_ranking_config WHERE id = 'default'`
      ),
      dbQuery<{
        clip_id: string;
        title_note: string;
        mode: "pin" | "boost" | "suppress";
        boost_multiplier: number;
        pin_position: number | null;
        expires_at: number | null;
        updated_by: string;
        updated_at: number;
      }>(
        env,
        `SELECT * FROM ops.clips_feed_overrides ORDER BY updated_at DESC`
      ),
      dbQuery(
        env,
        `SELECT * FROM ops.search_overrides ORDER BY query_normalized ASC, position ASC`
      ),
      dbQuery(
        env,
        `SELECT * FROM ops.search_synonyms ORDER BY canonical_term ASC`
      ),
    ]);

  const now = Date.now();
  const activeShelves = shelves.filter((s) => {
    const row = s as {
      is_active: number;
      starts_at: number | null;
      ends_at: number | null;
    };
    return (
      row.is_active === 1 &&
      (!row.starts_at || row.starts_at <= now) &&
      (!row.ends_at || row.ends_at >= now)
    );
  }).length;

  return {
    shelves,
    clipsWeights: rankingRow
      ? {
          completionWeight: rankingRow.completion_weight,
          recencyWeight: rankingRow.recency_weight,
          verifiedBoost: rankingRow.verified_boost,
          languageMatchWeight: rankingRow.language_match_weight,
          diversityDecay: rankingRow.diversity_decay,
          maxConsecutiveSameCreator: rankingRow.max_consecutive_same_creator,
          updatedBy: rankingRow.updated_by,
          updatedAt: rankingRow.updated_at,
        }
      : { ...DEFAULT_RANKING, updatedBy: "default", updatedAt: 0 },
    clipsOverrides: overrides.map((r) => ({ id: r.clip_id, ...r })),
    searchOverrides,
    synonyms,
    stats: {
      totalShelves: shelves.length,
      liveShelvesNow: activeShelves,
      clipsSteered: overrides.length,
      searchRules: searchOverrides.length,
      synonymGroups: synonyms.length,
    },
  };
}

export async function saveShelf(
  request: Request,
  env: OpsEnv,
  actor: AdminIdentity
): Promise<{ status: number; body: unknown }> {
  const b = (await request.json().catch(() => null)) as {
    id?: string;
    slug?: string;
    title?: string;
    subtitle?: string | null;
    shelfType?:
      | "pinned_items"
      | "collection"
      | "seasonal"
      | "category_auto"
      | "verified_creators";
    itemIds?: string[];
    locales?: string[];
    countries?: string[];
    sortOrder?: number;
    startsAt?: number | null;
    endsAt?: number | null;
    isActive?: boolean;
  } | null;

  if (!b?.title?.trim() || !b.shelfType) {
    return { status: 400, body: { error: "title and shelfType are required" } };
  }

  const now = Date.now();
  const slug =
    (b.slug || b.title)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || `shelf-${now}`;
  const id = b.id?.trim() || `shf_${slug}`;

  const cleanList = (arr?: string[]) =>
    JSON.stringify(
      Array.isArray(arr) ? arr.map((x) => x.trim()).filter(Boolean) : []
    );

  await dbExec(
    env,
    `INSERT INTO ops.discovery_shelves (
      id, slug, title, subtitle, shelf_type, item_ids_json,
      locales_json, countries_json, sort_order, starts_at, ends_at,
      is_active, updated_by, updated_at
    ) VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8::jsonb, $9, $10, $11, $12, $13, $14)
    ON CONFLICT (id) DO UPDATE SET
      title = EXCLUDED.title,
      subtitle = EXCLUDED.subtitle,
      shelf_type = EXCLUDED.shelf_type,
      item_ids_json = EXCLUDED.item_ids_json,
      locales_json = EXCLUDED.locales_json,
      countries_json = EXCLUDED.countries_json,
      sort_order = EXCLUDED.sort_order,
      starts_at = EXCLUDED.starts_at,
      ends_at = EXCLUDED.ends_at,
      is_active = EXCLUDED.is_active,
      updated_by = EXCLUDED.updated_by,
      updated_at = EXCLUDED.updated_at`,
    [
      id,
      slug,
      b.title.trim(),
      b.subtitle?.trim() || null,
      b.shelfType,
      cleanList(b.itemIds),
      cleanList(b.locales),
      cleanList(b.countries),
      Number(b.sortOrder ?? 0),
      b.startsAt ?? null,
      b.endsAt ?? null,
      b.isActive !== false,
      actor.email,
      now,
    ]
  );

  await syncDiscoveryManifestToKv(env);
  await writeAuditLog(env, actor, {
    action: "discovery_shelf_saved",
    targetType: "discovery_shelf",
    targetId: id,
    reasonCode: "merchandising",
    after: {
      title: b.title,
      sortOrder: b.sortOrder ?? 0,
      isActive: b.isActive !== false,
    },
  });

  return { status: 200, body: { ok: true, id } };
}

export async function reorderShelves(
  request: Request,
  env: OpsEnv,
  actor: AdminIdentity
): Promise<{ status: number; body: unknown }> {
  const b = (await request.json().catch(() => null)) as {
    orderedIds?: string[];
  } | null;
  if (!Array.isArray(b?.orderedIds) || b.orderedIds.length === 0) {
    return { status: 400, body: { error: "orderedIds array is required" } };
  }

  const now = Date.now();
  await dbTx(env, async (tx) => {
    for (let idx = 0; idx < b.orderedIds!.length; idx++) {
      await tx.exec(
        `UPDATE ops.discovery_shelves SET sort_order = $1, updated_by = $2, updated_at = $3 WHERE id = $4`,
        [idx, actor.email, now, b.orderedIds![idx]]
      );
    }
  });

  await syncDiscoveryManifestToKv(env);
  await writeAuditLog(env, actor, {
    action: "discovery_shelves_reordered",
    targetType: "discovery_shelf",
    targetId: "all",
    reasonCode: "merchandising",
    after: { orderedIds: b.orderedIds },
  });

  return { status: 200, body: { ok: true } };
}

export async function deleteShelf(
  env: OpsEnv,
  actor: AdminIdentity,
  rawId: string
): Promise<{ status: number; body: unknown }> {
  const id = decodeURIComponent(rawId);
  await dbExec(env, `DELETE FROM ops.discovery_shelves WHERE id = $1`, [id]);
  await syncDiscoveryManifestToKv(env);
  await writeAuditLog(env, actor, {
    action: "discovery_shelf_deleted",
    targetType: "discovery_shelf",
    targetId: id,
    reasonCode: "merchandising",
  });
  return { status: 200, body: { ok: true } };
}

export async function saveClipsWeights(
  request: Request,
  env: OpsEnv,
  actor: AdminIdentity
): Promise<{ status: number; body: unknown }> {
  const b = (await request.json().catch(() => null)) as {
    completionWeight?: number;
    recencyWeight?: number;
    verifiedBoost?: number;
    languageMatchWeight?: number;
    diversityDecay?: number;
    maxConsecutiveSameCreator?: number;
  } | null;

  const clamp = (v: unknown, fallback: number, min = 0, max = 1) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, Number(n.toFixed(2))));
  };

  const next = {
    completionWeight: clamp(
      b?.completionWeight,
      DEFAULT_RANKING.completionWeight
    ),
    recencyWeight: clamp(b?.recencyWeight, DEFAULT_RANKING.recencyWeight),
    verifiedBoost: clamp(b?.verifiedBoost, DEFAULT_RANKING.verifiedBoost),
    languageMatchWeight: clamp(
      b?.languageMatchWeight,
      DEFAULT_RANKING.languageMatchWeight
    ),
    diversityDecay: clamp(b?.diversityDecay, DEFAULT_RANKING.diversityDecay),
    maxConsecutiveSameCreator: Math.max(
      1,
      Math.min(10, Math.round(Number(b?.maxConsecutiveSameCreator ?? 2)))
    ),
  };

  const prev = await dbOne(
    env,
    `SELECT * FROM ops.clips_ranking_config WHERE id = 'default'`
  );

  await dbExec(
    env,
    `INSERT INTO ops.clips_ranking_config (
      id, completion_weight, recency_weight, verified_boost,
      language_match_weight, diversity_decay, max_consecutive_same_creator,
      updated_by, updated_at
    ) VALUES ('default', $1, $2, $3, $4, $5, $6, $7, $8)
    ON CONFLICT (id) DO UPDATE SET
      completion_weight = EXCLUDED.completion_weight,
      recency_weight = EXCLUDED.recency_weight,
      verified_boost = EXCLUDED.verified_boost,
      language_match_weight = EXCLUDED.language_match_weight,
      diversity_decay = EXCLUDED.diversity_decay,
      max_consecutive_same_creator = EXCLUDED.max_consecutive_same_creator,
      updated_by = EXCLUDED.updated_by,
      updated_at = EXCLUDED.updated_at`,
    [
      next.completionWeight,
      next.recencyWeight,
      next.verifiedBoost,
      next.languageMatchWeight,
      next.diversityDecay,
      next.maxConsecutiveSameCreator,
      actor.email,
      Date.now(),
    ]
  );

  await syncDiscoveryManifestToKv(env);
  await writeAuditLog(env, actor, {
    action: "clips_ranking_updated",
    targetType: "clips_feed",
    targetId: "default",
    reasonCode: "discovery_tuning",
    before: prev,
    after: next,
  });

  return { status: 200, body: { ok: true, weights: next } };
}

export async function saveClipOverride(
  request: Request,
  env: OpsEnv,
  actor: AdminIdentity
): Promise<{ status: number; body: unknown }> {
  const b = (await request.json().catch(() => null)) as {
    clipId?: string;
    titleNote?: string;
    mode?: "pin" | "boost" | "suppress";
    boostMultiplier?: number;
    pinPosition?: number | null;
    durationHours?: number | null;
  } | null;

  if (
    !b?.clipId?.trim() ||
    !b.mode ||
    !["pin", "boost", "suppress"].includes(b.mode)
  ) {
    return {
      status: 400,
      body: { error: "clipId and valid mode (pin|boost|suppress) required" },
    };
  }

  const now = Date.now();
  const expiresAt = b.durationHours ? now + b.durationHours * 3_600_000 : null;
  const clipId = b.clipId.trim();

  await dbExec(
    env,
    `INSERT INTO ops.clips_feed_overrides (
      clip_id, title_note, mode, boost_multiplier, pin_position, expires_at, updated_by, updated_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
    ON CONFLICT (clip_id) DO UPDATE SET
      title_note = EXCLUDED.title_note,
      mode = EXCLUDED.mode,
      boost_multiplier = EXCLUDED.boost_multiplier,
      pin_position = EXCLUDED.pin_position,
      expires_at = EXCLUDED.expires_at,
      updated_by = EXCLUDED.updated_by,
      updated_at = EXCLUDED.updated_at`,
    [
      clipId,
      b.titleNote?.trim() || "",
      b.mode,
      Math.max(1.1, Math.min(5.0, Number(b.boostMultiplier ?? 1.5))),
      b.mode === "pin" ? Math.max(1, Number(b.pinPosition ?? 1)) : null,
      expiresAt,
      actor.email,
      now,
    ]
  );

  await syncDiscoveryManifestToKv(env);
  await writeAuditLog(env, actor, {
    action: `clip_feed_${b.mode}`,
    targetType: "clip",
    targetId: clipId,
    reasonCode: "discovery_tuning",
    after: { mode: b.mode, expiresAt },
  });

  return { status: 200, body: { ok: true, clipId } };
}

export async function deleteClipOverride(
  env: OpsEnv,
  actor: AdminIdentity,
  rawClipId: string
): Promise<{ status: number; body: unknown }> {
  const clean = decodeURIComponent(rawClipId);
  await dbExec(
    env,
    `DELETE FROM ops.clips_feed_overrides WHERE clip_id = $1`,
    [clean]
  );
  await syncDiscoveryManifestToKv(env);
  await writeAuditLog(env, actor, {
    action: "clip_feed_override_removed",
    targetType: "clip",
    targetId: clean,
    reasonCode: "discovery_tuning",
  });
  return { status: 200, body: { ok: true } };
}

export async function saveSearchOverride(
  request: Request,
  env: OpsEnv,
  actor: AdminIdentity
): Promise<{ status: number; body: unknown }> {
  const b = (await request.json().catch(() => null)) as {
    query?: string;
    locale?: string;
    action?: "pin_top" | "suppress";
    targetType?: string;
    targetId?: string;
    position?: number;
  } | null;

  if (
    !b?.query?.trim() ||
    !b.action ||
    !["pin_top", "suppress"].includes(b.action) ||
    !b.targetType?.trim() ||
    !b.targetId?.trim()
  ) {
    return {
      status: 400,
      body: { error: "query, action, targetType, and targetId are required" },
    };
  }

  const id = `sro_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
  const normalized = b.query.trim().toLowerCase();

  await dbExec(
    env,
    `INSERT INTO ops.search_overrides (
      id, query_normalized, locale, action, target_type, target_id, position, updated_by, updated_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [
      id,
      normalized,
      (b.locale ?? "all").trim().toLowerCase(),
      b.action,
      b.targetType.trim(),
      b.targetId.trim(),
      Math.max(1, Number(b.position ?? 1)),
      actor.email,
      Date.now(),
    ]
  );

  await syncDiscoveryManifestToKv(env);
  await writeAuditLog(env, actor, {
    action: `search_${b.action}`,
    targetType: b.targetType,
    targetId: b.targetId,
    reasonCode: "search_tuning",
    after: { query: normalized, position: b.position ?? 1 },
  });

  return { status: 201, body: { ok: true, id } };
}

export async function deleteSearchOverride(
  env: OpsEnv,
  actor: AdminIdentity,
  rawId: string
): Promise<{ status: number; body: unknown }> {
  const id = decodeURIComponent(rawId);
  await dbExec(env, `DELETE FROM ops.search_overrides WHERE id = $1`, [id]);
  await syncDiscoveryManifestToKv(env);
  await writeAuditLog(env, actor, {
    action: "search_override_deleted",
    targetType: "search_override",
    targetId: id,
    reasonCode: "search_tuning",
  });
  return { status: 200, body: { ok: true } };
}

export async function saveSynonym(
  request: Request,
  env: OpsEnv,
  actor: AdminIdentity
): Promise<{ status: number; body: unknown }> {
  const b = (await request.json().catch(() => null)) as {
    canonicalTerm?: string;
    variants?: string[];
    locale?: string;
  } | null;

  const canonical = (b?.canonicalTerm ?? "").trim().toLowerCase();
  const variants = Array.isArray(b?.variants)
    ? Array.from(
        new Set(b.variants.map((v) => v.trim().toLowerCase()).filter(Boolean))
      )
    : [];

  if (!canonical || variants.length === 0) {
    return {
      status: 400,
      body: { error: "canonicalTerm and at least one variant are required" },
    };
  }

  const id = `syn_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
  await dbExec(
    env,
    `INSERT INTO ops.search_synonyms (id, canonical_term, variants_json, locale, updated_by, updated_at)
     VALUES ($1, $2, $3::jsonb, $4, $5, $6)
     ON CONFLICT (canonical_term) DO UPDATE SET
       variants_json = EXCLUDED.variants_json,
       locale = EXCLUDED.locale,
       updated_by = EXCLUDED.updated_by,
       updated_at = EXCLUDED.updated_at`,
    [
      id,
      canonical,
      JSON.stringify(variants),
      (b?.locale ?? "all").trim().toLowerCase(),
      actor.email,
      Date.now(),
    ]
  );

  await syncDiscoveryManifestToKv(env);
  await writeAuditLog(env, actor, {
    action: "search_synonym_saved",
    targetType: "search_synonym",
    targetId: canonical,
    reasonCode: "search_tuning",
    after: { variants },
  });

  return { status: 200, body: { ok: true, canonical } };
}

export async function deleteSynonym(
  env: OpsEnv,
  actor: AdminIdentity,
  rawId: string
): Promise<{ status: number; body: unknown }> {
  const id = decodeURIComponent(rawId);
  await dbExec(env, `DELETE FROM ops.search_synonyms WHERE id = $1`, [id]);
  await syncDiscoveryManifestToKv(env);
  await writeAuditLog(env, actor, {
    action: "search_synonym_deleted",
    targetType: "search_synonym",
    targetId: id,
    reasonCode: "search_tuning",
  });
  return { status: 200, body: { ok: true } };
}
