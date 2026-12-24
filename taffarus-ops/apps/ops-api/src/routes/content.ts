import type { AdminIdentity, OpsEnv } from "../env";
import {
  patchMainCatalogVisibility,
  purgeMediaUrls,
  syncBannedHashesToKv,
  syncContentOverridesToKv,
  syncLiveRadioToKv,
  type ContentRow,
} from "../lib/contentBridge";
import { dbExec, dbOne, dbQuery } from "../lib/db";
import {
  dispatchModerationAction,
  sendPositiveNotice,
} from "../lib/dispatchAction";
import { writeAuditLog } from "../middleware/zeroTrust";

const CONTENT_COLS = `id, entity_type, title, creator_id, creator_email, storage_provider,
  primary_url, mirror_url, active_url, r2_object_key, file_sha256, visibility,
  metadata_locked::int AS metadata_locked, offline_allowed::int AS offline_allowed,
  car_mode_allowed::int AS car_mode_allowed, hide_from_discovery::int AS hide_from_discovery,
  soft_delete_purge_at, created_at, updated_at`;

const RADIO_COLS = `id, slug, name, stream_url, backup_stream_url, playlist_id,
  now_playing_label, is_live::int AS is_live, sort_order, updated_by, updated_at`;

/* ============================================================================
 * 1. CONTENT CATALOG & MEDIA OVERRIDES
 * ========================================================================== */

export async function getListContentPayload(request: Request, env: OpsEnv) {
  const url = new URL(request.url);
  const entityType = url.searchParams.get("type") ?? "all";
  const visibility = url.searchParams.get("visibility") ?? "all";

  const where: string[] = [];
  const params: unknown[] = [];

  if (entityType !== "all") {
    params.push(entityType);
    where.push(`entity_type = $${params.length}`);
  }
  if (visibility !== "all") {
    params.push(visibility);
    where.push(`visibility = $${params.length}`);
  }

  const whereSql = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";

  const [items, statsRes, radioCount, hashCount] = await Promise.all([
    dbQuery<ContentRow>(
      env,
      `SELECT ${CONTENT_COLS} FROM ops.content_catalog_index ${whereSql} ORDER BY updated_at DESC LIMIT 200`,
      params
    ),
    dbOne<{
      total: number;
      public_count: number;
      hidden_count: number;
      offline_disabled: number;
    }>(
      env,
      `SELECT
        COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE visibility = 'public')::int AS public_count,
        COUNT(*) FILTER (WHERE visibility = 'hidden')::int AS hidden_count,
        COUNT(*) FILTER (WHERE offline_allowed = FALSE)::int AS offline_disabled
       FROM ops.content_catalog_index`
    ),
    dbOne<{ c: number }>(
      env,
      `SELECT COUNT(*)::int AS c FROM ops.live_radio_channels WHERE is_live = TRUE`
    ),
    dbOne<{ c: number }>(
      env,
      `SELECT COUNT(*)::int AS c FROM ops.banned_hashes`
    ),
  ]);

  return {
    items,
    stats: {
      total: statsRes?.total ?? 0,
      publicCount: statsRes?.public_count ?? 0,
      hiddenCount: statsRes?.hidden_count ?? 0,
      offlineDisabled: statsRes?.offline_disabled ?? 0,
      liveRadioActive: radioCount?.c ?? 0,
      bannedHashes: hashCount?.c ?? 0,
    },
  };
}

export async function upsertContentItem(
  request: Request,
  env: OpsEnv,
  actor: AdminIdentity
): Promise<{ status: number; body: unknown }> {
  const b = (await request.json().catch(() => null)) as {
    id?: string;
    entityType?: ContentRow["entity_type"];
    title?: string;
    creatorId?: string;
    creatorEmail?: string | null;
    storageProvider?: "r2" | "ia";
    primaryUrl?: string;
    mirrorUrl?: string | null;
    r2ObjectKey?: string | null;
    fileSha256?: string | null;
  } | null;

  if (!b?.id || !b.entityType || !b.title || !b.creatorId || !b.primaryUrl) {
    return {
      status: 400,
      body: {
        error: "id, entityType, title, creatorId, and primaryUrl are required",
      },
    };
  }

  const now = Date.now();
  await dbExec(
    env,
    `INSERT INTO ops.content_catalog_index (
      id, entity_type, title, creator_id, creator_email, storage_provider,
      primary_url, mirror_url, active_url, r2_object_key, file_sha256,
      visibility, created_at, updated_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $7, $9, $10, 'public', $11, $11)
    ON CONFLICT (id) DO UPDATE SET
      title = EXCLUDED.title,
      primary_url = EXCLUDED.primary_url,
      mirror_url = COALESCE(EXCLUDED.mirror_url, ops.content_catalog_index.mirror_url),
      r2_object_key = COALESCE(EXCLUDED.r2_object_key, ops.content_catalog_index.r2_object_key),
      file_sha256 = COALESCE(EXCLUDED.file_sha256, ops.content_catalog_index.file_sha256),
      updated_at = EXCLUDED.updated_at`,
    [
      b.id.trim(),
      b.entityType,
      b.title.trim(),
      b.creatorId.trim(),
      b.creatorEmail?.trim() ?? null,
      b.storageProvider ?? "r2",
      b.primaryUrl.trim(),
      b.mirrorUrl?.trim() ?? null,
      b.r2ObjectKey?.trim() ?? null,
      b.fileSha256?.trim().toLowerCase() ?? null,
      now,
    ]
  );

  await writeAuditLog(env, actor, {
    action: "content_indexed",
    targetType: b.entityType,
    targetId: b.id,
    reasonCode: "catalog_sync",
    after: { title: b.title, storageProvider: b.storageProvider ?? "r2" },
  });

  return { status: 201, body: { ok: true, id: b.id } };
}

interface ContentActionBody {
  action:
    | "hide"
    | "restore"
    | "hard_delete"
    | "toggle_offline"
    | "toggle_car_mode"
    | "toggle_metadata_lock"
    | "toggle_discovery"
    | "switch_mirror";
  value?: boolean;
  mirrorUrl?: string;
  banFileHash?: boolean;
  reasonCode?: string;
  publicReason?: string;
  internalNote?: string;
}

export async function executeContentAction(
  request: Request,
  env: OpsEnv,
  actor: AdminIdentity,
  rawItemId: string
): Promise<{ status: number; body: unknown }> {
  const itemId = decodeURIComponent(rawItemId);
  const body = (await request.json().catch(() => null)) as ContentActionBody | null;
  if (!body?.action) {
    return { status: 400, body: { error: "Missing action" } };
  }

  const item = await dbOne<ContentRow>(
    env,
    `SELECT ${CONTENT_COLS} FROM ops.content_catalog_index WHERE id = $1`,
    [itemId]
  );

  if (!item) {
    return { status: 404, body: { error: "Content item not found" } };
  }

  const now = Date.now();
  const reasonCode = body.reasonCode ?? "content_control";
  const publicReason = body.publicReason?.trim() || reasonCode;

  switch (body.action) {
    case "hide": {
      const purgeAt = now + 30 * 86_400_000;
      await dbExec(
        env,
        `UPDATE ops.content_catalog_index
         SET visibility = 'hidden', soft_delete_purge_at = $1, updated_at = $2
         WHERE id = $3`,
        [purgeAt, now, item.id]
      );

      await Promise.all([
        syncContentOverridesToKv(env),
        patchMainCatalogVisibility(env, item.entity_type, item.id, {
          visibility: "hidden",
        }),
        purgeMediaUrls(env, [item.active_url, item.primary_url, item.mirror_url]),
      ]);

      const res = await dispatchModerationAction(env, actor, {
        userId: item.creator_id,
        userEmail: item.creator_email,
        actionType: "content_hidden",
        targetType: item.entity_type,
        targetId: item.id,
        reasonCode,
        publicReason,
        internalNote: body.internalNote,
        snapshotBefore: {
          visibility: item.visibility,
          title: item.title,
          activeUrl: item.active_url,
        },
        afterState: { visibility: "hidden", softDeletePurgeAt: purgeAt },
        isReversible: true,
        customMessage: `Your ${item.entity_type} "${item.title}" was removed from Taffarus. Reason: ${publicReason}. If you believe this was a mistake, you may submit a one-time appeal within 30 days.`,
      });

      return { status: 200, body: { ok: true, ...res } };
    }

    case "restore": {
      await dbExec(
        env,
        `UPDATE ops.content_catalog_index
         SET visibility = 'public', soft_delete_purge_at = NULL, updated_at = $1
         WHERE id = $2`,
        [now, item.id]
      );

      await dbExec(
        env,
        `UPDATE ops.moderation_actions SET status = 'reversed', reversed_at = $1, reversed_by = $2
         WHERE target_id = $3 AND action_type = 'content_hidden' AND status = 'active'`,
        [now, actor.id, item.id]
      );

      await Promise.all([
        syncContentOverridesToKv(env),
        patchMainCatalogVisibility(env, item.entity_type, item.id, {
          visibility: "public",
        }),
      ]);

      await writeAuditLog(env, actor, {
        action: "content_restored",
        targetType: item.entity_type,
        targetId: item.id,
        reasonCode,
        reasonNote: body.internalNote ?? publicReason,
      });

      await sendPositiveNotice(
        env,
        item.creator_id,
        item.creator_email,
        `Content restored: ${item.title}`,
        `Your ${item.entity_type} "${item.title}" has been restored and is live on Taffarus again.`
      );

      return { status: 200, body: { ok: true } };
    }

    case "hard_delete": {
      if (actor.role !== "super_admin" && actor.role !== "moderator") {
        return {
          status: 403,
          body: { error: "Insufficient role for hard delete" },
        };
      }

      if (item.r2_object_key) {
        await env.MAIN_R2.delete(item.r2_object_key).catch(() => undefined);
      }

      if (body.banFileHash && item.file_sha256) {
        await dbExec(
          env,
          `INSERT INTO ops.banned_hashes (sha256, media_type, reason, added_by, created_at)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (sha256) DO NOTHING`,
          [item.file_sha256, item.entity_type, publicReason, actor.email, now]
        );
        await syncBannedHashesToKv(env);
      }

      await dbExec(
        env,
        `UPDATE ops.content_catalog_index
         SET visibility = 'hard_deleted', soft_delete_purge_at = NULL, updated_at = $1
         WHERE id = $2`,
        [now, item.id]
      );

      await Promise.all([
        syncContentOverridesToKv(env),
        patchMainCatalogVisibility(env, item.entity_type, item.id, {
          visibility: "hard_deleted",
        }),
        purgeMediaUrls(env, [item.active_url, item.primary_url, item.mirror_url]),
      ]);

      const res = await dispatchModerationAction(env, actor, {
        userId: item.creator_id,
        userEmail: item.creator_email,
        actionType: "content_hard_deleted",
        targetType: item.entity_type,
        targetId: item.id,
        reasonCode,
        publicReason,
        internalNote: body.internalNote,
        snapshotBefore: { title: item.title, sha256: item.file_sha256 },
        afterState: {
          visibility: "hard_deleted",
          hashBanned: Boolean(body.banFileHash),
        },
        isReversible: false,
        customMessage: `Your ${item.entity_type} "${item.title}" was permanently deleted from Taffarus. Reason: ${publicReason}.`,
      });

      return { status: 200, body: { ok: true, ...res } };
    }

    case "toggle_offline": {
      const next = Boolean(body.value);
      await dbExec(
        env,
        `UPDATE ops.content_catalog_index SET offline_allowed = $1, updated_at = $2 WHERE id = $3`,
        [next, now, item.id]
      );
      await syncContentOverridesToKv(env);
      await writeAuditLog(env, actor, {
        action: "toggle_offline_download",
        targetType: item.entity_type,
        targetId: item.id,
        reasonCode: "content_control",
        after: { offlineAllowed: next },
      });
      return { status: 200, body: { ok: true, offlineAllowed: next } };
    }

    case "toggle_car_mode": {
      const next = Boolean(body.value);
      await dbExec(
        env,
        `UPDATE ops.content_catalog_index SET car_mode_allowed = $1, updated_at = $2 WHERE id = $3`,
        [next, now, item.id]
      );
      await syncContentOverridesToKv(env);
      await writeAuditLog(env, actor, {
        action: "toggle_car_mode",
        targetType: item.entity_type,
        targetId: item.id,
        reasonCode: "content_control",
        after: { carModeAllowed: next },
      });
      return { status: 200, body: { ok: true, carModeAllowed: next } };
    }

    case "toggle_metadata_lock": {
      const next = Boolean(body.value);
      await dbExec(
        env,
        `UPDATE ops.content_catalog_index SET metadata_locked = $1, updated_at = $2 WHERE id = $3`,
        [next, now, item.id]
      );
      await syncContentOverridesToKv(env);
      await writeAuditLog(env, actor, {
        action: "toggle_metadata_lock",
        targetType: item.entity_type,
        targetId: item.id,
        reasonCode: "content_control",
        after: { metadataLocked: next },
      });
      return { status: 200, body: { ok: true, metadataLocked: next } };
    }

    case "toggle_discovery": {
      const hide = Boolean(body.value);
      await dbExec(
        env,
        `UPDATE ops.content_catalog_index SET hide_from_discovery = $1, updated_at = $2 WHERE id = $3`,
        [hide, now, item.id]
      );
      await syncContentOverridesToKv(env);
      await writeAuditLog(env, actor, {
        action: "toggle_discovery_visibility",
        targetType: item.entity_type,
        targetId: item.id,
        reasonCode: "content_control",
        after: { hideFromDiscovery: hide },
      });
      return {
        status: 200,
        body: { ok: true, hideFromDiscovery: hide },
      };
    }

    case "switch_mirror": {
      const nextMirror = body.mirrorUrl?.trim() || item.mirror_url;
      if (!nextMirror) {
        return {
          status: 400,
          body: { error: "Provide a mirror URL first" },
        };
      }
      const nextActive =
        item.active_url === item.primary_url ? nextMirror : item.primary_url;
      const nextProvider = nextActive.includes("archive.org") ? "ia" : "r2";

      await dbExec(
        env,
        `UPDATE ops.content_catalog_index
         SET mirror_url = $1, active_url = $2, storage_provider = $3, updated_at = $4
         WHERE id = $5`,
        [nextMirror, nextActive, nextProvider, now, item.id]
      );

      await Promise.all([
        syncContentOverridesToKv(env),
        purgeMediaUrls(env, [item.active_url]),
      ]);

      await writeAuditLog(env, actor, {
        action: "switch_storage_mirror",
        targetType: item.entity_type,
        targetId: item.id,
        reasonCode: "storage_mirror_switch",
        before: { activeUrl: item.active_url, provider: item.storage_provider },
        after: { activeUrl: nextActive, provider: nextProvider },
      });

      return {
        status: 200,
        body: { ok: true, activeUrl: nextActive, storageProvider: nextProvider },
      };
    }

    default:
      return { status: 400, body: { error: "Unsupported content action" } };
  }
}

/* ============================================================================
 * 2. LIVE RADIO CONTROL
 * ========================================================================== */

export async function getListRadioPayload(env: OpsEnv) {
  const channels = await dbQuery(
    env,
    `SELECT ${RADIO_COLS} FROM ops.live_radio_channels ORDER BY sort_order ASC, name ASC`
  );
  return { channels };
}

export async function upsertRadio(
  request: Request,
  env: OpsEnv,
  actor: AdminIdentity
): Promise<{ status: number; body: unknown }> {
  const b = (await request.json().catch(() => null)) as {
    id?: string;
    slug?: string;
    name?: string;
    streamUrl?: string;
    backupStreamUrl?: string | null;
    playlistId?: string | null;
    nowPlayingLabel?: string | null;
    isLive?: boolean;
    sortOrder?: number;
  } | null;

  if (!b?.name || !b.streamUrl) {
    return {
      status: 400,
      body: { error: "name and streamUrl are required" },
    };
  }

  const now = Date.now();
  const slug =
    (b.slug || b.name)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || `radio-${now}`;
  const id = b.id?.trim() || `rad_${slug}`;

  await dbExec(
    env,
    `INSERT INTO ops.live_radio_channels (
      id, slug, name, stream_url, backup_stream_url, playlist_id,
      now_playing_label, is_live, sort_order, updated_by, updated_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
    ON CONFLICT (id) DO UPDATE SET
      name = EXCLUDED.name,
      stream_url = EXCLUDED.stream_url,
      backup_stream_url = EXCLUDED.backup_stream_url,
      playlist_id = EXCLUDED.playlist_id,
      now_playing_label = EXCLUDED.now_playing_label,
      is_live = EXCLUDED.is_live,
      sort_order = EXCLUDED.sort_order,
      updated_by = EXCLUDED.updated_by,
      updated_at = EXCLUDED.updated_at`,
    [
      id,
      slug,
      b.name.trim(),
      b.streamUrl.trim(),
      b.backupStreamUrl?.trim() || null,
      b.playlistId?.trim() || null,
      b.nowPlayingLabel?.trim() || null,
      b.isLive !== false,
      Number(b.sortOrder ?? 0),
      actor.email,
      now,
    ]
  );

  await syncLiveRadioToKv(env);
  await writeAuditLog(env, actor, {
    action: "radio_channel_saved",
    targetType: "live_radio",
    targetId: id,
    reasonCode: "radio_control",
    after: { name: b.name, streamUrl: b.streamUrl, isLive: b.isLive !== false },
  });

  return { status: 200, body: { ok: true, id } };
}

export async function deleteRadio(
  env: OpsEnv,
  actor: AdminIdentity,
  rawId: string
): Promise<{ status: number; body: unknown }> {
  const id = decodeURIComponent(rawId);
  await dbExec(env, `DELETE FROM ops.live_radio_channels WHERE id = $1`, [id]);
  await syncLiveRadioToKv(env);
  await writeAuditLog(env, actor, {
    action: "radio_channel_deleted",
    targetType: "live_radio",
    targetId: id,
    reasonCode: "radio_control",
  });
  return { status: 200, body: { ok: true } };
}

/* ============================================================================
 * 3. BANNED FILE HASH VAULT
 * ========================================================================== */

export async function getListHashesPayload(env: OpsEnv) {
  const rows = await dbQuery<{
    sha256: string;
    media_type: string;
    reason: string;
    added_by: string;
    created_at: number;
  }>(
    env,
    `SELECT sha256, media_type, reason, added_by, created_at
     FROM ops.banned_hashes ORDER BY created_at DESC`
  );
  return {
    hashes: rows.map((r) => ({ id: r.sha256, ...r })),
  };
}

export async function addHash(
  request: Request,
  env: OpsEnv,
  actor: AdminIdentity
): Promise<{ status: number; body: unknown }> {
  const b = (await request.json().catch(() => null)) as {
    sha256?: string;
    mediaType?: string;
    reason?: string;
  } | null;

  const sha256 = (b?.sha256 ?? "").trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(sha256)) {
    return {
      status: 400,
      body: { error: "Valid 64-character hex SHA-256 hash required" },
    };
  }

  await dbExec(
    env,
    `INSERT INTO ops.banned_hashes (sha256, media_type, reason, added_by, created_at)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (sha256) DO UPDATE SET reason = EXCLUDED.reason`,
    [
      sha256,
      b?.mediaType || "audio",
      b?.reason?.trim() || "Banned abusive media hash",
      actor.email,
      Date.now(),
    ]
  );

  await syncBannedHashesToKv(env);
  await writeAuditLog(env, actor, {
    action: "hash_banned",
    targetType: "banned_hash",
    targetId: sha256,
    reasonCode: "anti_abuse",
    reasonNote: b?.reason,
  });
  return { status: 201, body: { ok: true, sha256 } };
}

export async function deleteHash(
  env: OpsEnv,
  actor: AdminIdentity,
  rawSha256: string
): Promise<{ status: number; body: unknown }> {
  const clean = decodeURIComponent(rawSha256).trim().toLowerCase();
  await dbExec(env, `DELETE FROM ops.banned_hashes WHERE sha256 = $1`, [clean]);
  await syncBannedHashesToKv(env);
  await writeAuditLog(env, actor, {
    action: "hash_unbanned",
    targetType: "banned_hash",
    targetId: clean,
    reasonCode: "anti_abuse",
  });
  return { status: 200, body: { ok: true } };
}
