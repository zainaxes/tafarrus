import type { AdminIdentity, OpsEnv } from "../env";
import { purgeMediaUrls } from "../lib/contentBridge";
import { dbExec, dbOne, dbQuery, dbTx, toJsonbParam } from "../lib/db";
import {
  checkIaRateLimit,
  deleteIaFile,
  fetchIaItemMetadata,
  fetchIaTaskStatus,
  getIaDownloadUrl,
  getR2PublicUrl,
  isPrivateR2Key,
  isValidIaIdentifier,
  patchIaItemMetadata,
  putIaObject,
  sanitizeR2Key,
  searchIaIdentifiers,
} from "../lib/storageAdapter";
import { writeAuditLog } from "../middleware/zeroTrust";

type ApiResult = { status: number; body: unknown };

async function collectReferencedR2Keys(
  env: OpsEnv
): Promise<Map<string, { type: string; id: string }>> {
  const map = new Map<string, { type: string; id: string }>();
  const [contentRows, syncRows, repShotRows, repVoiceRows] = await Promise.all([
    dbQuery<{ id: string; entity_type: string; r2_object_key: string }>(
      env,
      `SELECT id, entity_type, r2_object_key FROM ops.content_catalog_index
       WHERE r2_object_key IS NOT NULL AND visibility != 'hard_deleted'`
    ),
    dbQuery<{ id: string; r2_key: string }>(
      env,
      `SELECT id, r2_key FROM ops.word_sync_manifests`
    ),
    dbQuery<{ id: string; screenshot_r2_key: string }>(
      env,
      `SELECT id, screenshot_r2_key FROM ops.reports WHERE screenshot_r2_key IS NOT NULL`
    ),
    dbQuery<{ id: string; voice_r2_key: string }>(
      env,
      `SELECT id, voice_r2_key FROM ops.reports WHERE voice_r2_key IS NOT NULL`
    ),
  ]);

  for (const r of contentRows) map.set(r.r2_object_key, { type: r.entity_type, id: r.id });
  for (const s of syncRows) map.set(s.r2_key, { type: "word_sync", id: s.id });
  for (const r of repShotRows) map.set(r.screenshot_r2_key, { type: "report_attachment", id: r.id });
  for (const r of repVoiceRows) map.set(r.voice_r2_key, { type: "report_attachment", id: r.id });
  return map;
}

export async function getListR2Payload(request: Request, env: OpsEnv) {
  const url = new URL(request.url);
  const rawPrefix = (url.searchParams.get("prefix") ?? "").replace(/^\/+/, "");
  const prefix = rawPrefix.includes("..") ? "" : rawPrefix;
  const cursor = url.searchParams.get("cursor") || undefined;

  const [listed, refs, jobs] = await Promise.all([
    env.MAIN_R2.list({
      prefix: prefix || undefined,
      cursor,
      limit: 100,
      include: ["httpMetadata"],
    }),
    collectReferencedR2Keys(env),
    dbQuery(
      env,
      `SELECT * FROM ops.storage_mirror_jobs ORDER BY created_at DESC LIMIT 20`
    ),
  ]);

  const prefixBytes: Record<string, number> = {};
  let totalBytes = 0;
  let privateCount = 0;
  let orphanCount = 0;

  const objects = listed.objects.map((o) => {
    const topPrefix = o.key.includes("/") ? `${o.key.split("/")[0]}/` : "root/";
    prefixBytes[topPrefix] = (prefixBytes[topPrefix] ?? 0) + o.size;
    totalBytes += o.size;

    const isPrivate = isPrivateR2Key(o.key);
    if (isPrivate) privateCount++;

    const link = refs.get(o.key) ?? null;
    const isOrphan = !link && !isPrivate;
    if (isOrphan) orphanCount++;

    return {
      id: o.key,
      key: o.key,
      size: o.size,
      contentType: o.httpMetadata?.contentType || "application/octet-stream",
      uploaded: o.uploaded.getTime(),
      etag: o.etag,
      publicUrl: isPrivate ? null : getR2PublicUrl(env, o.key),
      isPrivate,
      isOrphan,
      linkedEntityType: link?.type ?? null,
      linkedEntityId: link?.id ?? null,
    };
  });

  const breakdown = Object.entries(prefixBytes)
    .map(([label, bytes]) => ({ label, bytes }))
    .sort((a, b) => b.bytes - a.bytes);

  return {
    bucket: env.R2_BUCKET_NAME,
    publicBaseUrl: env.R2_PUBLIC_BASE_URL,
    prefix,
    objects,
    truncated: listed.truncated,
    cursor: listed.truncated ? listed.cursor : null,
    breakdown,
    stats: {
      loadedObjects: objects.length,
      totalBytes,
      privateCount,
      orphanCount,
      activeMirrorJobs: jobs.filter((j) =>
        ["queued", "running"].includes((j as { status: string }).status)
      ).length,
    },
    jobs,
  };
}

export async function handlePreviewR2Object(
  request: Request,
  env: OpsEnv,
  actor: AdminIdentity,
  corsHeaders: HeadersInit
): Promise<Response> {
  const key = sanitizeR2Key(new URL(request.url).searchParams.get("key") ?? "");
  if (!key) {
    return new Response(JSON.stringify({ error: "Valid key is required" }), {
      status: 400,
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  }

  if (
    key.toLowerCase().startsWith("reports/") &&
    !["super_admin", "moderator", "engineer"].includes(actor.role)
  ) {
    return new Response(
      JSON.stringify({ error: "Insufficient role to view report attachment" }),
      {
        status: 403,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      }
    );
  }

  const obj = await env.MAIN_R2.get(key);
  if (!obj) {
    return new Response(JSON.stringify({ error: "Object not found" }), {
      status: 404,
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  }

  const headers = new Headers(corsHeaders);
  headers.set(
    "Content-Type",
    obj.httpMetadata?.contentType || "application/octet-stream"
  );
  headers.set("Cache-Control", "private, max-age=60");
  headers.set("ETag", obj.httpEtag);
  headers.set("X-Content-Type-Options", "nosniff");
  return new Response(obj.body, { headers });
}

export async function r2MultipartInit(
  request: Request,
  env: OpsEnv
): Promise<ApiResult> {
  const b = (await request.json().catch(() => null)) as {
    key?: string;
    contentType?: string;
  } | null;
  const key = sanitizeR2Key(b?.key ?? "");
  if (!key) return { status: 400, body: { error: "Valid key is required" } };

  const upload = await env.MAIN_R2.createMultipartUpload(key, {
    httpMetadata: {
      contentType: b?.contentType || "application/octet-stream",
    },
  });
  return {
    status: 200,
    body: { ok: true, key: upload.key, uploadId: upload.uploadId },
  };
}

export async function r2MultipartPart(
  request: Request,
  env: OpsEnv
): Promise<ApiResult> {
  const url = new URL(request.url);
  const key = sanitizeR2Key(url.searchParams.get("key") ?? "");
  const uploadId = url.searchParams.get("uploadId") ?? "";
  const partNumber = Number(url.searchParams.get("partNumber") ?? 0);

  if (
    !key ||
    !uploadId ||
    !Number.isInteger(partNumber) ||
    partNumber < 1 ||
    !request.body
  ) {
    return {
      status: 400,
      body: { error: "key, uploadId, partNumber, and binary body required" },
    };
  }

  const upload = env.MAIN_R2.resumeMultipartUpload(key, uploadId);
  const part = await upload.uploadPart(partNumber, request.body);
  return {
    status: 200,
    body: { ok: true, partNumber: part.partNumber, etag: part.etag },
  };
}

export async function r2MultipartComplete(
  request: Request,
  env: OpsEnv,
  actor: AdminIdentity
): Promise<ApiResult> {
  const b = (await request.json().catch(() => null)) as {
    key?: string;
    uploadId?: string;
    contentType?: string;
    parts?: { partNumber: number; etag: string }[];
  } | null;

  const key = sanitizeR2Key(b?.key ?? "");
  if (!key || !b?.uploadId || !Array.isArray(b.parts) || b.parts.length === 0) {
    return {
      status: 400,
      body: { error: "key, uploadId, and parts[] are required" },
    };
  }

  const upload = env.MAIN_R2.resumeMultipartUpload(key, b.uploadId);
  const finalized = await upload.complete(b.parts);
  const now = Date.now();
  const isPrivate = isPrivateR2Key(key);

  await dbExec(
    env,
    `INSERT INTO ops.storage_registry (
      id, provider, bucket_or_identifier, object_key, content_type,
      size_bytes, mirror_status, is_public, last_synced_at, created_at
    ) VALUES ($1, 'r2', $2, $3, $4, $5, 'primary', $6, $7, $7)
    ON CONFLICT (provider, bucket_or_identifier, object_key) DO UPDATE SET
      size_bytes = EXCLUDED.size_bytes,
      content_type = EXCLUDED.content_type,
      last_synced_at = EXCLUDED.last_synced_at`,
    [
      `reg_r2_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`,
      env.R2_BUCKET_NAME,
      key,
      b.contentType || "application/octet-stream",
      finalized.size,
      !isPrivate,
      now,
    ]
  );

  await writeAuditLog(env, actor, {
    action: "r2_object_uploaded",
    targetType: "r2_object",
    targetId: key,
    reasonCode: "storage_management",
    after: { size: finalized.size, isPrivate },
  });

  return {
    status: 200,
    body: {
      ok: true,
      key,
      size: finalized.size,
      publicUrl: isPrivate ? null : getR2PublicUrl(env, key),
    },
  };
}

export async function r2MultipartAbort(
  request: Request,
  env: OpsEnv
): Promise<ApiResult> {
  const b = (await request.json().catch(() => null)) as {
    key?: string;
    uploadId?: string;
  } | null;
  const key = sanitizeR2Key(b?.key ?? "");
  if (!key || !b?.uploadId) {
    return { status: 400, body: { error: "key and uploadId required" } };
  }
  await env.MAIN_R2.resumeMultipartUpload(key, b.uploadId).abort();
  return { status: 200, body: { ok: true } };
}

export async function deleteR2Object(
  request: Request,
  env: OpsEnv,
  actor: AdminIdentity
): Promise<ApiResult> {
  const key = sanitizeR2Key(new URL(request.url).searchParams.get("key") ?? "");
  if (!key) return { status: 400, body: { error: "Valid key is required" } };

  await env.MAIN_R2.delete(key);
  await dbExec(
    env,
    `DELETE FROM ops.storage_registry WHERE provider = 'r2' AND object_key = $1`,
    [key]
  );

  if (!isPrivateR2Key(key)) {
    await purgeMediaUrls(env, [getR2PublicUrl(env, key)]);
  }

  await writeAuditLog(env, actor, {
    action: "r2_object_deleted",
    targetType: "r2_object",
    targetId: key,
    reasonCode: "storage_management",
  });

  return { status: 200, body: { ok: true, deletedKey: key } };
}

export async function purgeR2Cdn(
  request: Request,
  env: OpsEnv,
  actor: AdminIdentity
): Promise<ApiResult> {
  const b = (await request.json().catch(() => null)) as {
    keys?: string[];
    urls?: string[];
  } | null;
  const fromKeys = (b?.keys ?? [])
    .map((k) => sanitizeR2Key(k))
    .filter((k): k is string => Boolean(k))
    .map((k) => getR2PublicUrl(env, k));
  const combined = [...fromKeys, ...(b?.urls ?? [])];
  if (combined.length === 0) {
    return { status: 400, body: { error: "Provide keys or urls to purge" } };
  }

  await purgeMediaUrls(env, combined);
  await writeAuditLog(env, actor, {
    action: "r2_cdn_purged",
    targetType: "r2_cdn",
    targetId: `${combined.length}_urls`,
    reasonCode: "storage_management",
    after: { urls: combined.slice(0, 10) },
  });

  return { status: 200, body: { ok: true, purgedCount: combined.length } };
}

export async function auditR2Orphans(
  env: OpsEnv,
  actor: AdminIdentity
): Promise<ApiResult> {
  const refs = await collectReferencedR2Keys(env);
  const orphans: { key: string; size: number }[] = [];
  let cursor: string | undefined;
  let scanned = 0;

  while (scanned < 1000) {
    const page = await env.MAIN_R2.list({ cursor, limit: 250 });
    for (const o of page.objects) {
      scanned++;
      if (!refs.has(o.key) && !isPrivateR2Key(o.key)) {
        orphans.push({ key: o.key, size: o.size });
      }
    }
    if (!page.truncated) break;
    cursor = page.cursor;
  }

  const reclaimableBytes = orphans.reduce((sum, x) => sum + x.size, 0);
  await writeAuditLog(env, actor, {
    action: "r2_orphan_audit",
    targetType: "r2_bucket",
    targetId: env.R2_BUCKET_NAME,
    reasonCode: "storage_management",
    after: { scanned, orphanCount: orphans.length, reclaimableBytes },
  });

  return {
    status: 200,
    body: {
      ok: true,
      scanned,
      orphanCount: orphans.length,
      reclaimableBytes,
      orphans: orphans.slice(0, 100),
    },
  };
}

/* ============================================================================
 * 2. INTERNET ARCHIVE ROUTES (/v1/ops/storage/ia/*)
 * ========================================================================== */

export async function getListIaPayload(env: OpsEnv) {
  const [items, files, jobs, limitStatus] = await Promise.all([
    dbQuery(
      env,
      `SELECT * FROM ops.ia_items_index ORDER BY last_synced_at DESC LIMIT 200`
    ),
    dbQuery<{
      bucket_or_identifier: string;
      cnt: number;
      total_bytes: number;
      mirrored_cnt: number;
    }>(
      env,
      `SELECT bucket_or_identifier,
              COUNT(*)::int AS cnt,
              COALESCE(SUM(size_bytes), 0)::bigint AS total_bytes,
              COUNT(*) FILTER (WHERE mirror_status = 'mirrored')::int AS mirrored_cnt
       FROM ops.storage_registry WHERE provider = 'ia' GROUP BY bucket_or_identifier`
    ),
    dbQuery(
      env,
      `SELECT * FROM ops.storage_mirror_jobs ORDER BY created_at DESC LIMIT 20`
    ),
    checkIaRateLimit(env),
  ]);

  const totalFiles = files.reduce((s, r) => s + Number(r.cnt ?? 0), 0);
  const totalBytes = files.reduce((s, r) => s + Number(r.total_bytes ?? 0), 0);
  const mirroredFiles = files.reduce((s, r) => s + Number(r.mirrored_cnt ?? 0), 0);
  const queuedItems = items.filter((i) =>
    ["queued", "deriving"].includes((i as { task_status: string }).task_status)
  ).length;

  return {
    items: items.map((i) => ({
      id: (i as { identifier: string }).identifier,
      ...i,
    })),
    rateLimit: limitStatus,
    stats: {
      indexedItems: items.length,
      indexedFiles: totalFiles,
      totalBytes,
      queuedItems,
      mirroredFiles,
    },
    jobs,
  };
}

async function syncSingleIaIdentifier(
  env: OpsEnv,
  identifier: string
): Promise<boolean> {
  const cleanId = identifier.trim();
  if (!isValidIaIdentifier(cleanId)) return false;

  const meta = await fetchIaItemMetadata(cleanId);
  if (!meta) return false;

  const taskStatus = await fetchIaTaskStatus(env, cleanId);
  const m = meta.metadata ?? {};
  const files = (meta.files ?? []).filter((f) => Boolean(f.name));
  const totalSize = files.reduce((s, f) => s + Number(f.size ?? 0), 0);
  const now = Date.now();

  await dbTx(env, async (tx) => {
    await tx.exec(
      `INSERT INTO ops.ia_items_index (
        identifier, title, mediatype, collection, creator, language, description,
        files_count, total_size_bytes, task_status, public_url, metadata_json,
        last_synced_at, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb, $13, $13)
      ON CONFLICT (identifier) DO UPDATE SET
        title = EXCLUDED.title,
        mediatype = EXCLUDED.mediatype,
        collection = EXCLUDED.collection,
        creator = EXCLUDED.creator,
        language = EXCLUDED.language,
        description = EXCLUDED.description,
        files_count = EXCLUDED.files_count,
        total_size_bytes = EXCLUDED.total_size_bytes,
        task_status = EXCLUDED.task_status,
        metadata_json = EXCLUDED.metadata_json,
        last_synced_at = EXCLUDED.last_synced_at`,
      [
        cleanId,
        String(m.title ?? cleanId),
        String(m.mediatype ?? "audio"),
        Array.isArray(m.collection)
          ? String(m.collection[0] ?? "")
          : String(m.collection ?? ""),
        Array.isArray(m.creator) ? m.creator.join(", ") : String(m.creator ?? ""),
        Array.isArray(m.language)
          ? m.language.join(", ")
          : String(m.language ?? ""),
        String(m.description ?? "").slice(0, 1200),
        files.length,
        totalSize,
        taskStatus,
        `https://archive.org/details/${encodeURIComponent(cleanId)}`,
        toJsonbParam(m),
        now,
      ]
    );

    for (const f of files.slice(0, 120)) {
      await tx.exec(
        `INSERT INTO ops.storage_registry (
          id, provider, bucket_or_identifier, object_key, content_type,
          size_bytes, sha256, mirror_status, is_public, last_synced_at, created_at
        ) VALUES ($1, 'ia', $2, $3, $4, $5, $6, 'primary', TRUE, $7, $7)
        ON CONFLICT (provider, bucket_or_identifier, object_key) DO UPDATE SET
          size_bytes = EXCLUDED.size_bytes,
          content_type = EXCLUDED.content_type,
          last_synced_at = EXCLUDED.last_synced_at`,
        [
          `reg_ia_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`,
          cleanId,
          f.name,
          f.format || "application/octet-stream",
          Number(f.size ?? 0),
          f.sha1 || null,
          now,
        ]
      );
    }
  });
  return true;
}

export async function syncIaLibrary(
  request: Request,
  env: OpsEnv,
  actor: AdminIdentity
): Promise<ApiResult> {
  const b = (await request.json().catch(() => ({}))) as {
    identifier?: string;
    query?: string;
    uploaderEmail?: string;
  };

  let identifiers: string[] = [];
  if (b.identifier?.trim()) {
    identifiers = [b.identifier.trim()];
  } else {
    const q =
      b.query?.trim() ||
      (b.uploaderEmail?.trim() || env.IA_UPLOADER_EMAIL
        ? `uploader:("${(b.uploaderEmail?.trim() || env.IA_UPLOADER_EMAIL) as string}")`
        : "");
    if (!q) {
      return {
        status: 400,
        body: {
          error: "Provide an IA identifier, search query, or uploaderEmail.",
        },
      };
    }
    identifiers = await searchIaIdentifiers(q, 50, 1);
  }

  let synced = 0;
  for (const id of identifiers.slice(0, 15)) {
    const ok = await syncSingleIaIdentifier(env, id);
    if (ok) synced++;
  }

  await writeAuditLog(env, actor, {
    action: "ia_library_synced",
    targetType: "ia_library",
    targetId: b.identifier?.trim() || "batch",
    reasonCode: "storage_management",
    after: { found: identifiers.length, synced },
  });

  return {
    status: 200,
    body: {
      ok: true,
      found: identifiers.length,
      synced,
      remainingNote:
        identifiers.length > 15
          ? "Synced first 15 items to stay inside Worker limits; narrow query or import remaining identifiers."
          : null,
    },
  };
}

export async function getIaItemDetail(
  env: OpsEnv,
  identifier: string
): Promise<ApiResult> {
  const cleanId = decodeURIComponent(identifier);
  await syncSingleIaIdentifier(env, cleanId).catch(() => undefined);

  const [item, files] = await Promise.all([
    dbOne(env, `SELECT * FROM ops.ia_items_index WHERE identifier = $1`, [
      cleanId,
    ]),
    dbQuery<{
      id: string;
      object_key: string;
      content_type: string;
      size_bytes: number;
      mirror_status: string;
      mirror_ref_id: string | null;
      last_synced_at: number;
    }>(
      env,
      `SELECT id, object_key, content_type, size_bytes, mirror_status, mirror_ref_id, last_synced_at
       FROM ops.storage_registry
       WHERE provider = 'ia' AND bucket_or_identifier = $1
       ORDER BY object_key ASC`,
      [cleanId]
    ),
  ]);

  if (!item) return { status: 404, body: { error: "IA item not found" } };

  return {
    status: 200,
    body: {
      item,
      files: files.map((f) => ({
        ...f,
        downloadUrl: getIaDownloadUrl(cleanId, f.object_key),
      })),
    },
  };
}

export async function patchIaMetadata(
  request: Request,
  env: OpsEnv,
  actor: AdminIdentity,
  identifier: string
): Promise<ApiResult> {
  const cleanId = decodeURIComponent(identifier);
  const b = (await request.json().catch(() => null)) as {
    title?: string;
    creator?: string;
    language?: string;
    collection?: string;
    description?: string;
  } | null;

  if (!b) return { status: 400, body: { error: "Missing metadata body" } };

  const patch: Record<string, string> = {};
  if (typeof b.title === "string") patch.title = b.title;
  if (typeof b.creator === "string") patch.creator = b.creator;
  if (typeof b.language === "string") patch.language = b.language;
  if (typeof b.collection === "string") patch.collection = b.collection;
  if (typeof b.description === "string") patch.description = b.description;

  const res = await patchIaItemMetadata(env, cleanId, patch);
  if (!res.ok) {
    return {
      status: res.status,
      body: { error: res.error || "Failed to patch IA metadata" },
    };
  }

  await syncSingleIaIdentifier(env, cleanId).catch(() => undefined);
  await writeAuditLog(env, actor, {
    action: "ia_metadata_patched",
    targetType: "ia_item",
    targetId: cleanId,
    reasonCode: "storage_management",
    after: patch,
  });

  return { status: 200, body: { ok: true, identifier: cleanId } };
}

export async function iaDirectUpload(
  request: Request,
  env: OpsEnv,
  actor: AdminIdentity
): Promise<ApiResult> {
  const form = await request.formData();
  const file = form.get("file");
  const identifier = String(form.get("identifier") ?? "").trim().toLowerCase();
  const filenameRaw = String(form.get("filename") ?? "").trim();
  const title = String(form.get("title") ?? "").trim() || identifier;
  const mediatype = String(form.get("mediatype") ?? "audio").trim();
  const collection =
    String(form.get("collection") ?? "").trim() ||
    env.IA_DEFAULT_COLLECTION ||
    "opensource_audio";
  const skipDerive = String(form.get("skipDerive") ?? "true") === "true";

  if (!(file instanceof File) || !identifier) {
    return { status: 400, body: { error: "file and identifier are required" } };
  }

  const filename = filenameRaw || file.name;
  const res = await putIaObject(env, {
    identifier,
    filename,
    body: file.stream(),
    contentType: file.type || "application/octet-stream",
    contentLength: file.size,
    autoMakeBucket: true,
    skipDerive,
    metadata: { title, mediatype, collection },
  });

  if (!res.ok) {
    return { status: res.status, body: { error: res.error || "IA upload failed" } };
  }

  const now = Date.now();
  await dbTx(env, async (tx) => {
    await tx.exec(
      `INSERT INTO ops.ia_items_index (
        identifier, title, mediatype, collection, files_count, total_size_bytes,
        task_status, public_url, last_synced_at, created_at
      ) VALUES ($1, $2, $3, $4, 1, $5, 'queued', $6, $7, $7)
      ON CONFLICT (identifier) DO UPDATE SET
        task_status = 'queued',
        last_synced_at = EXCLUDED.last_synced_at`,
      [
        identifier,
        title,
        mediatype,
        collection,
        file.size,
        `https://archive.org/details/${encodeURIComponent(identifier)}`,
        now,
      ]
    );
    await tx.exec(
      `INSERT INTO ops.storage_registry (
        id, provider, bucket_or_identifier, object_key, content_type,
        size_bytes, mirror_status, is_public, last_synced_at, created_at
      ) VALUES ($1, 'ia', $2, $3, $4, $5, 'queued', TRUE, $6, $6)
      ON CONFLICT (provider, bucket_or_identifier, object_key) DO UPDATE SET
        size_bytes = EXCLUDED.size_bytes,
        mirror_status = 'queued',
        last_synced_at = EXCLUDED.last_synced_at`,
      [
        `reg_ia_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`,
        identifier,
        filename,
        file.type || "application/octet-stream",
        file.size,
        now,
      ]
    );
  });

  await writeAuditLog(env, actor, {
    action: "ia_file_uploaded",
    targetType: "ia_item",
    targetId: `${identifier}/${filename}`,
    reasonCode: "storage_management",
    after: { size: file.size, skipDerive, collection },
  });

  return {
    status: 200,
    body: {
      ok: true,
      identifier,
      filename,
      status: "queued",
      downloadUrl: getIaDownloadUrl(identifier, filename),
    },
  };
}

export async function deleteIaFileRoute(
  request: Request,
  env: OpsEnv,
  actor: AdminIdentity,
  identifier: string
): Promise<ApiResult> {
  const cleanId = decodeURIComponent(identifier);
  const filename = new URL(request.url).searchParams.get("name") ?? "";
  if (!filename) {
    return { status: 400, body: { error: "Query param ?name= is required" } };
  }

  const res = await deleteIaFile(env, cleanId, filename);
  if (!res.ok) {
    return { status: res.status, body: { error: res.error || "IA delete failed" } };
  }

  await dbExec(
    env,
    `DELETE FROM ops.storage_registry WHERE provider = 'ia' AND bucket_or_identifier = $1 AND object_key = $2`,
    [cleanId, filename]
  );

  await writeAuditLog(env, actor, {
    action: "ia_file_deleted_cascade",
    targetType: "ia_file",
    targetId: `${cleanId}/${filename}`,
    reasonCode: "storage_management",
  });

  return {
    status: 200,
    body: { ok: true, identifier: cleanId, deletedFile: filename },
  };
}

/* ============================================================================
 * 3. CROSS-STORAGE MIRROR DISPATCH (/v1/ops/storage/mirror & /jobs)
 * ========================================================================== */

export async function startMirrorJob(
  request: Request,
  env: OpsEnv,
  actor: AdminIdentity
): Promise<ApiResult> {
  const b = (await request.json().catch(() => null)) as {
    direction?: "ia_to_r2" | "r2_to_ia";
    sourceBucketOrId?: string;
    sourceKey?: string;
    targetBucketOrId?: string;
    targetKey?: string;
    contentItemId?: string | null;
    flipActiveUrl?: boolean;
    deleteSourceAfter?: boolean;
    title?: string;
    mediatype?: string;
    collection?: string;
  } | null;

  if (
    !b?.direction ||
    !["ia_to_r2", "r2_to_ia"].includes(b.direction) ||
    !b.sourceKey?.trim() ||
    !b.targetKey?.trim()
  ) {
    return {
      status: 400,
      body: { error: "direction, sourceKey, and targetKey are required" },
    };
  }

  if (b.direction === "r2_to_ia") {
    const cleanSource = sanitizeR2Key(b.sourceKey);
    if (!cleanSource) {
      return { status: 400, body: { error: "Invalid source R2 key." } };
    }
    if (isPrivateR2Key(cleanSource)) {
      return {
        status: 400,
        body: {
          error:
            "Blocked: private R2 objects (reports/, private/, drafts/, backups/) cannot mirror to Internet Archive.",
        },
      };
    }
  } else {
    const cleanTarget = sanitizeR2Key(b.targetKey);
    if (!cleanTarget) {
      return { status: 400, body: { error: "Invalid target R2 key." } };
    }
  }

  const sourceBucketOrId =
    b.sourceBucketOrId?.trim() ||
    (b.direction === "r2_to_ia" ? env.R2_BUCKET_NAME : "");
  const targetBucketOrId =
    b.targetBucketOrId?.trim() ||
    (b.direction === "ia_to_r2" ? env.R2_BUCKET_NAME : "");

  if (!sourceBucketOrId || !targetBucketOrId) {
    return {
      status: 400,
      body: { error: "Both source and target bucket/identifier are required" },
    };
  }

  if (b.direction === "r2_to_ia" && !isValidIaIdentifier(targetBucketOrId)) {
    return {
      status: 400,
      body: {
        error:
          "Invalid target IA identifier (3-100 chars: letters, digits, ., _, -).",
      },
    };
  }

  const jobId = `mir_${crypto.randomUUID().replace(/-/g, "").slice(0, 10).toUpperCase()}`;
  const now = Date.now();
  const sourceKey =
    b.direction === "r2_to_ia"
      ? (sanitizeR2Key(b.sourceKey) as string)
      : b.sourceKey.trim();
  const targetKey =
    b.direction === "ia_to_r2"
      ? (sanitizeR2Key(b.targetKey) as string)
      : b.targetKey.trim();

  await dbExec(
    env,
    `INSERT INTO ops.storage_mirror_jobs (
      id, direction, source_bucket_or_id, source_key, target_bucket_or_id, target_key,
      content_item_id, flip_active_url, delete_source_after, status, requested_by,
      created_at, updated_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'queued', $10, $11, $11)`,
    [
      jobId,
      b.direction,
      sourceBucketOrId,
      sourceKey,
      targetBucketOrId,
      targetKey,
      b.contentItemId?.trim() || null,
      Boolean(b.flipActiveUrl),
      Boolean(b.deleteSourceAfter),
      actor.email,
      now,
    ]
  );

  const instance = await env.MIRROR_WORKFLOW.create({
    params: {
      jobId,
      direction: b.direction,
      sourceBucketOrId,
      sourceKey,
      targetBucketOrId,
      targetKey,
      contentItemId: b.contentItemId?.trim() || null,
      flipActiveUrl: Boolean(b.flipActiveUrl),
      deleteSourceAfter: Boolean(b.deleteSourceAfter),
      title: b.title?.trim(),
      mediatype: b.mediatype?.trim(),
      collection: b.collection?.trim(),
    },
  });

  await dbExec(
    env,
    `UPDATE ops.storage_mirror_jobs SET workflow_instance_id = $1 WHERE id = $2`,
    [instance.id, jobId]
  );

  await writeAuditLog(env, actor, {
    action: `storage_mirror_${b.direction}`,
    targetType: "storage_mirror_job",
    targetId: jobId,
    reasonCode: "storage_management",
    after: {
      source: `${sourceBucketOrId}/${sourceKey}`,
      target: `${targetBucketOrId}/${targetKey}`,
      flipActiveUrl: Boolean(b.flipActiveUrl),
    },
  });

  return {
    status: 202,
    body: { ok: true, jobId, workflowId: instance.id, status: "queued" },
  };
}

export async function getListMirrorJobsPayload(env: OpsEnv) {
  const jobs = await dbQuery(
    env,
    `SELECT * FROM ops.storage_mirror_jobs ORDER BY created_at DESC LIMIT 50`
  );
  return { jobs };
}
