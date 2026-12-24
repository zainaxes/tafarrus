import type { AdminIdentity, OpsEnv } from "../env";
import { asBool, dbExec, dbOne, dbQuery, dbTx } from "../lib/db";
import { writeAuditLog } from "../middleware/zeroTrust";

export const KV_TADABBUR_HOTFIXES_KEY = "control:tadabbur_hotfixes";
const TADABBUR_R2_BASE = "https://tadabburstorage.taffarus.com";

const ENTRY_COLS = `id, module, ref_key, locale, title, arabic_text, body_text,
  source_citation, public_path, is_published::int AS is_published,
  is_verified::int AS is_verified, revision, updated_by, created_at, updated_at`;

const REV_COLS = `id, revision, arabic_text, body_text, source_citation,
  is_published::int AS is_published, is_verified::int AS is_verified,
  change_summary, changed_by, created_at`;

export interface TadabburEntryRow {
  id: string;
  module: "quran_ayah" | "hadith" | "book_page" | "name_entry" | "transcript";
  ref_key: string;
  locale: string;
  title: string;
  arabic_text: string;
  body_text: string;
  source_citation: string;
  public_path: string | null;
  is_published: number;
  is_verified: number;
  revision: number;
  updated_by: string;
  created_at: number;
  updated_at: number;
}

export interface WordTimingSegment {
  ayah: number;
  wordIndex: number;
  text?: string;
  startMs: number;
  endMs: number;
}

function isSafeR2Key(key: string): boolean {
  if (!key || key.startsWith("/") || key.includes("..") || key.includes("\\")) {
    return false;
  }
  return true;
}

async function syncTadabburHotfixesToKv(env: OpsEnv): Promise<number> {
  const [entries, syncs] = await Promise.all([
    dbQuery<{
      id: string;
      module: string;
      ref_key: string;
      locale: string;
      arabic_text: string;
      body_text: string;
      source_citation: string;
      is_published: boolean;
      is_verified: boolean;
      revision: number;
      updated_at: number;
    }>(
      env,
      `SELECT id, module, ref_key, locale, arabic_text, body_text, source_citation,
              is_published, is_verified, revision, updated_at
       FROM ops.tadabbur_entries
       ORDER BY updated_at DESC
       LIMIT 500`
    ),
    dbQuery<{
      id: string;
      reciter_id: string;
      surah_number: number;
      public_url: string;
      revision: number;
      updated_at: number;
    }>(
      env,
      `SELECT id, reciter_id, surah_number, public_url, revision, updated_at
       FROM ops.word_sync_manifests`
    ),
  ]);

  const manifestVersion = Date.now();
  const payload = {
    manifestVersion,
    entries: entries.map((e) => {
      const pub = asBool(e.is_published);
      return {
        id: e.id,
        module: e.module,
        refKey: e.ref_key,
        locale: e.locale,
        arabicText: pub ? e.arabic_text : null,
        bodyText: pub ? e.body_text : null,
        sourceCitation: e.source_citation,
        published: pub,
        verified: asBool(e.is_verified),
        revision: e.revision,
        updatedAt: e.updated_at,
      };
    }),
    wordSync: syncs.map((s) => ({
      id: s.id,
      reciterId: s.reciter_id,
      surahNumber: s.surah_number,
      url: `${s.public_url}?v=${s.revision}`,
      revision: s.revision,
    })),
  };

  await env.OPS_KV.put(KV_TADABBUR_HOTFIXES_KEY, JSON.stringify(payload));
  return manifestVersion;
}

export async function handlePublicTadabburHotfixes(
  request: Request,
  env: OpsEnv,
  ctx: ExecutionContext
): Promise<Response> {
  const cache = caches.default;
  const cacheKey = new Request(request.url, { method: "GET" });
  const cached = await cache.match(cacheKey);
  if (cached) return cached;

  const raw =
    (await env.OPS_KV.get(KV_TADABBUR_HOTFIXES_KEY)) ??
    JSON.stringify({ manifestVersion: 0, entries: [], wordSync: [] });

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

export async function getListTadabburPayload(request: Request, env: OpsEnv) {
  const url = new URL(request.url);
  const mod = url.searchParams.get("module") ?? "all";
  const whereSql = mod === "all" ? "" : `WHERE module = $1`;
  const params = mod === "all" ? [] : [mod];

  const [entries, statsRes, revCount, syncCount] = await Promise.all([
    dbQuery<TadabburEntryRow>(
      env,
      `SELECT ${ENTRY_COLS} FROM ops.tadabbur_entries ${whereSql} ORDER BY updated_at DESC LIMIT 200`,
      params
    ),
    dbOne<{ total: number; verified_live: number; transcripts: number }>(
      env,
      `SELECT
        COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE is_published = TRUE AND is_verified = TRUE)::int AS verified_live,
        COUNT(*) FILTER (WHERE module = 'transcript')::int AS transcripts
       FROM ops.tadabbur_entries`
    ),
    dbOne<{ c: number }>(
      env,
      `SELECT COUNT(*)::int AS c FROM ops.tadabbur_revisions`
    ),
    dbOne<{ c: number }>(
      env,
      `SELECT COUNT(*)::int AS c FROM ops.word_sync_manifests`
    ),
  ]);

  return {
    entries,
    stats: {
      totalEntries: statsRes?.total ?? 0,
      verifiedLive: statsRes?.verified_live ?? 0,
      transcripts: statsRes?.transcripts ?? 0,
      totalRevisions: revCount?.c ?? 0,
      wordSyncMaps: syncCount?.c ?? 0,
    },
  };
}

export async function getTadabburEntryPayload(
  env: OpsEnv,
  rawEntryId: string
): Promise<{ status: number; body: unknown }> {
  const id = decodeURIComponent(rawEntryId);
  const [entry, revisions] = await Promise.all([
    dbOne<TadabburEntryRow>(
      env,
      `SELECT ${ENTRY_COLS} FROM ops.tadabbur_entries WHERE id = $1`,
      [id]
    ),
    dbQuery(
      env,
      `SELECT ${REV_COLS} FROM ops.tadabbur_revisions
       WHERE entry_id = $1
       ORDER BY revision DESC
       LIMIT 30`,
      [id]
    ),
  ]);

  if (!entry) {
    return { status: 404, body: { error: "Reference entry not found" } };
  }

  return { status: 200, body: { entry, revisions } };
}

export async function saveTadabburEntry(
  request: Request,
  env: OpsEnv,
  actor: AdminIdentity
): Promise<{ status: number; body: unknown }> {
  const b = (await request.json().catch(() => null)) as {
    id?: string;
    module?: TadabburEntryRow["module"];
    refKey?: string;
    locale?: string;
    title?: string;
    arabicText?: string;
    bodyText?: string;
    sourceCitation?: string;
    publicPath?: string | null;
    isPublished?: boolean;
    isVerified?: boolean;
    changeSummary?: string;
  } | null;

  if (
    !b?.module ||
    !b.refKey?.trim() ||
    !b.title?.trim() ||
    !b.sourceCitation?.trim()
  ) {
    return {
      status: 400,
      body: { error: "module, refKey, title, and sourceCitation are required" },
    };
  }

  const locale = (b.locale ?? "en").trim().toLowerCase();
  const refKey = b.refKey.trim();
  const id = (b.id?.trim() || `${b.module}:${refKey}:${locale}`).toLowerCase();
  const changeSummary = b.changeSummary?.trim() || "Verified reference update";
  const now = Date.now();

  const existing = await dbOne<TadabburEntryRow>(
    env,
    `SELECT ${ENTRY_COLS} FROM ops.tadabbur_entries WHERE id = $1`,
    [id]
  );

  const nextRevision = existing ? existing.revision + 1 : 1;
  const isPublished = b.isPublished !== false;
  const isVerified = b.isVerified !== false;
  const arabicText = b.arabicText ?? "";
  const bodyText = b.bodyText ?? "";
  const sourceCitation = b.sourceCitation.trim();
  const publicPath = b.publicPath?.trim() || existing?.public_path || null;
  const revId = `rev_${crypto.randomUUID().replace(/-/g, "").slice(0, 14)}`;

  await dbTx(env, async (tx) => {
    await tx.exec(
      `INSERT INTO ops.tadabbur_entries (
        id, module, ref_key, locale, title, arabic_text, body_text,
        source_citation, public_path, is_published, is_verified,
        revision, updated_by, created_at, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $14)
      ON CONFLICT (id) DO UPDATE SET
        title = EXCLUDED.title,
        arabic_text = EXCLUDED.arabic_text,
        body_text = EXCLUDED.body_text,
        source_citation = EXCLUDED.source_citation,
        public_path = EXCLUDED.public_path,
        is_published = EXCLUDED.is_published,
        is_verified = EXCLUDED.is_verified,
        revision = EXCLUDED.revision,
        updated_by = EXCLUDED.updated_by,
        updated_at = EXCLUDED.updated_at`,
      [
        id,
        b.module,
        refKey,
        locale,
        b.title!.trim(),
        arabicText,
        bodyText,
        sourceCitation,
        publicPath,
        isPublished,
        isVerified,
        nextRevision,
        actor.email,
        now,
      ]
    );
    await tx.exec(
      `INSERT INTO ops.tadabbur_revisions (
        id, entry_id, revision, arabic_text, body_text, source_citation,
        is_published, is_verified, change_summary, changed_by, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [
        revId,
        id,
        nextRevision,
        arabicText,
        bodyText,
        sourceCitation,
        isPublished,
        isVerified,
        changeSummary,
        actor.email,
        now,
      ]
    );
  });

  await syncTadabburHotfixesToKv(env);

  if (publicPath && publicPath.startsWith("/")) {
    await env.OPS_QUEUE.send({
      type: "purge_cdn_urls",
      urls: [`${env.PUBLIC_APP_ORIGIN}${publicPath}`],
    });
  }

  await writeAuditLog(env, actor, {
    action: existing ? "tadabbur_hotfix_published" : "tadabbur_entry_created",
    targetType: b.module,
    targetId: id,
    reasonCode: "content_accuracy_fix",
    reasonNote: changeSummary,
    before: existing
      ? {
          revision: existing.revision,
          arabicText: existing.arabic_text,
          bodyText: existing.body_text,
        }
      : null,
    after: { revision: nextRevision, isPublished },
  });

  return { status: 200, body: { ok: true, id, revision: nextRevision } };
}

export async function rollbackTadabbur(
  request: Request,
  env: OpsEnv,
  actor: AdminIdentity,
  rawEntryId: string
): Promise<{ status: number; body: unknown }> {
  const id = decodeURIComponent(rawEntryId);
  const b = (await request.json().catch(() => null)) as {
    targetRevision?: number;
    reasonNote?: string;
  } | null;

  if (!b?.targetRevision || !Number.isInteger(b.targetRevision)) {
    return {
      status: 400,
      body: { error: "targetRevision integer is required" },
    };
  }

  const [current, target] = await Promise.all([
    dbOne<TadabburEntryRow>(
      env,
      `SELECT ${ENTRY_COLS} FROM ops.tadabbur_entries WHERE id = $1`,
      [id]
    ),
    dbOne<{
      revision: number;
      arabic_text: string;
      body_text: string;
      source_citation: string;
      is_published: boolean;
      is_verified: boolean;
    }>(
      env,
      `SELECT revision, arabic_text, body_text, source_citation, is_published, is_verified
       FROM ops.tadabbur_revisions WHERE entry_id = $1 AND revision = $2`,
      [id, b.targetRevision]
    ),
  ]);

  if (!current || !target) {
    return {
      status: 404,
      body: { error: "Entry or target revision not found" },
    };
  }

  const nextRevision = current.revision + 1;
  const now = Date.now();
  const summary = `Rollback to rev ${target.revision}${b.reasonNote ? `: ${b.reasonNote.trim()}` : ""}`;

  await dbTx(env, async (tx) => {
    await tx.exec(
      `UPDATE ops.tadabbur_entries
       SET arabic_text = $1, body_text = $2, source_citation = $3,
           is_published = $4, is_verified = $5, revision = $6,
           updated_by = $7, updated_at = $8
       WHERE id = $9`,
      [
        target.arabic_text,
        target.body_text,
        target.source_citation,
        asBool(target.is_published),
        asBool(target.is_verified),
        nextRevision,
        actor.email,
        now,
        id,
      ]
    );
    await tx.exec(
      `INSERT INTO ops.tadabbur_revisions (
        id, entry_id, revision, arabic_text, body_text, source_citation,
        is_published, is_verified, change_summary, changed_by, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [
        `rev_${crypto.randomUUID().replace(/-/g, "").slice(0, 14)}`,
        id,
        nextRevision,
        target.arabic_text,
        target.body_text,
        target.source_citation,
        asBool(target.is_published),
        asBool(target.is_verified),
        summary,
        actor.email,
        now,
      ]
    );
  });

  await syncTadabburHotfixesToKv(env);

  if (current.public_path && current.public_path.startsWith("/")) {
    await env.OPS_QUEUE.send({
      type: "purge_cdn_urls",
      urls: [`${env.PUBLIC_APP_ORIGIN}${current.public_path}`],
    });
  }

  await writeAuditLog(env, actor, {
    action: "tadabbur_rollback",
    targetType: current.module,
    targetId: id,
    reasonCode: "content_accuracy_fix",
    reasonNote: summary,
    before: { revision: current.revision },
    after: { revision: nextRevision, rolledBackTo: target.revision },
  });

  return { status: 200, body: { ok: true, id, revision: nextRevision } };
}

export async function getListWordSyncPayload(env: OpsEnv) {
  const manifests = await dbQuery(
    env,
    `SELECT * FROM ops.word_sync_manifests ORDER BY reciter_name ASC, surah_number ASC`
  );
  return { manifests };
}

export async function getWordSyncDataPayload(
  env: OpsEnv,
  rawSyncId: string
): Promise<{ status: number; body: unknown }> {
  const id = decodeURIComponent(rawSyncId);
  const manifest = await dbOne<{
    id: string;
    reciter_id: string;
    reciter_name: string;
    surah_number: number;
    r2_key: string;
    public_url: string;
    word_count: number;
    revision: number;
    updated_by: string;
    updated_at: number;
  }>(env, `SELECT * FROM ops.word_sync_manifests WHERE id = $1`, [id]);

  if (!manifest) {
    return { status: 404, body: { error: "Word sync manifest not found" } };
  }

  const obj = await env.BOOKS_R2.get(manifest.r2_key);
  let segments: WordTimingSegment[] = [];
  if (obj) {
    const parsed = (await obj.json().catch(() => ({}))) as {
      segments?: WordTimingSegment[];
    };
    if (Array.isArray(parsed.segments)) segments = parsed.segments;
  }

  return { status: 200, body: { manifest, segments } };
}

export async function saveWordSync(
  request: Request,
  env: OpsEnv,
  actor: AdminIdentity
): Promise<{ status: number; body: unknown }> {
  const b = (await request.json().catch(() => null)) as {
    reciterId?: string;
    reciterName?: string;
    surahNumber?: number;
    r2Key?: string;
    publicUrl?: string;
    segments?: WordTimingSegment[];
    changeSummary?: string;
  } | null;

  const surah = Number(b?.surahNumber);
  if (
    !b?.reciterId?.trim() ||
    !b.reciterName?.trim() ||
    !Number.isInteger(surah) ||
    surah < 1 ||
    surah > 114
  ) {
    return {
      status: 400,
      body: {
        error: "Valid reciterId, reciterName, and surahNumber (1-114) required",
      },
    };
  }

  const segments = Array.isArray(b.segments) ? b.segments : [];
  for (let i = 0; i < segments.length; i++) {
    const s = segments[i];
    if (
      typeof s.startMs !== "number" ||
      typeof s.endMs !== "number" ||
      s.startMs < 0 ||
      s.endMs < s.startMs
    ) {
      return {
        status: 400,
        body: {
          error: `Invalid timing at row ${i + 1}: endMs must be >= startMs >= 0`,
        },
      };
    }
  }

  const reciterId = b.reciterId.trim().toLowerCase();
  const paddedSurah = String(surah).padStart(3, "0");
  const id = `sync:${reciterId}:${paddedSurah}`;
  const r2Key = b.r2Key?.trim() || `sync/quran/${reciterId}/${paddedSurah}.json`;
  if (!isSafeR2Key(r2Key)) {
    return { status: 400, body: { error: "Invalid R2 key" } };
  }
  const publicUrl = b.publicUrl?.trim() || `${TADABBUR_R2_BASE}/${r2Key}`;
  const now = Date.now();

  const existing = await dbOne<{ revision: number }>(
    env,
    `SELECT revision FROM ops.word_sync_manifests WHERE id = $1`,
    [id]
  );
  const nextRevision = (existing?.revision ?? 0) + 1;

  await env.BOOKS_R2.put(
    r2Key,
    JSON.stringify({
      reciterId,
      surahNumber: surah,
      revision: nextRevision,
      updatedAt: now,
      segments,
    }),
    {
      httpMetadata: {
        contentType: "application/json",
        cacheControl: "public, max-age=3600",
      },
    }
  );

  await dbExec(
    env,
    `INSERT INTO ops.word_sync_manifests (
      id, reciter_id, reciter_name, surah_number, r2_key, public_url,
      word_count, revision, updated_by, updated_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
    ON CONFLICT (id) DO UPDATE SET
      reciter_name = EXCLUDED.reciter_name,
      r2_key = EXCLUDED.r2_key,
      public_url = EXCLUDED.public_url,
      word_count = EXCLUDED.word_count,
      revision = EXCLUDED.revision,
      updated_by = EXCLUDED.updated_by,
      updated_at = EXCLUDED.updated_at`,
    [
      id,
      reciterId,
      b.reciterName.trim(),
      surah,
      r2Key,
      publicUrl,
      segments.length,
      nextRevision,
      actor.email,
      now,
    ]
  );

  await Promise.all([
    syncTadabburHotfixesToKv(env),
    env.OPS_QUEUE.send({ type: "purge_cdn_urls", urls: [publicUrl] }),
  ]);

  await writeAuditLog(env, actor, {
    action: "word_sync_updated",
    targetType: "quran_word",
    targetId: id,
    reasonCode: "content_accuracy_fix",
    reasonNote:
      b.changeSummary?.trim() || `Updated ${segments.length} word timings`,
    after: { r2Key, revision: nextRevision, wordCount: segments.length },
  });

  return {
    status: 200,
    body: { ok: true, id, revision: nextRevision, r2Key },
  };
}
