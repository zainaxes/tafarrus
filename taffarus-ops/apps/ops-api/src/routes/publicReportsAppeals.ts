import {
  kvUserLockKey,
  type EdgeUserLock,
} from "../../../../packages/ops-contract/src";
import type { OpsEnv } from "../env";
import { verifyAppealToken } from "../lib/appealToken";
import { asBool, dbExec, dbOne, dbQuery, dbTx, toJsonbParam } from "../lib/db";

function shortCode(prefix: string, len = 6): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = new Uint8Array(len);
  crypto.getRandomValues(bytes);
  let out = "";
  for (const b of bytes) out += chars[b % chars.length];
  return `${prefix}-${out}`;
}

function corsHeaders(env: OpsEnv): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": env.PUBLIC_APP_ORIGIN || "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "X-Content-Type-Options": "nosniff",
  };
}

function jsonPublic(env: OpsEnv, data: unknown, status = 200): Response {
  return Response.json(data, { status, headers: corsHeaders(env) });
}

type QueueName = "content_qa" | "media_health" | "moderation" | "engineering";

function routeQueue(surface: string, category: string): QueueName {
  const s = surface.toLowerCase();
  const c = category.toLowerCase();
  if (
    c.includes("crash") ||
    c.includes("bug") ||
    c.includes("freeze") ||
    c.includes("layout") ||
    s === "app_bug"
  ) {
    return "engineering";
  }
  if (
    c.includes("audio") ||
    c.includes("stream") ||
    c.includes("broken") ||
    c.includes("sync") ||
    c.includes("reciter")
  ) {
    return "media_health";
  }
  if (
    s.startsWith("tadabbur") ||
    c.includes("typo") ||
    c.includes("arabic") ||
    c.includes("translation") ||
    c.includes("hadith")
  ) {
    return "content_qa";
  }
  return "moderation";
}

function severityWeight(targetType: string, category: string): number {
  const c = category.toLowerCase();
  if (targetType === "quran_ayah" || targetType === "quran_word") return 3.0;
  if (
    c.includes("adult") ||
    c.includes("blasphemy") ||
    c.includes("copyright")
  ) {
    return 2.5;
  }
  if (c.includes("crash") || c.includes("broken")) return 1.8;
  return 1.0;
}

function normalizeLocationKey(
  targetType: string,
  context: Record<string, unknown>
): string {
  if (typeof context.location_key === "string" && context.location_key.trim()) {
    return context.location_key.trim().slice(0, 64);
  }
  if (
    (targetType === "audio" || targetType === "clip") &&
    typeof context.timestamp_ms === "number"
  ) {
    const bucketSec = Math.floor(Math.max(0, context.timestamp_ms) / 30_000) * 30;
    return `bucket:${bucketSec}s`;
  }
  if (typeof context.page === "number" || typeof context.page === "string") {
    return `page:${String(context.page).slice(0, 32)}`;
  }
  return "root";
}

async function resolveSupabaseUserId(
  request: Request,
  env: OpsEnv
): Promise<string | null> {
  const auth = request.headers.get("Authorization") ?? "";
  if (!auth.startsWith("Bearer ") || !env.SUPABASE_URL) return null;
  const token = auth.slice(7).trim();
  if (!token) return null;
  try {
    const base = env.SUPABASE_URL.replace(/\/+$/, "");
    const res = await fetch(`${base}/auth/v1/user`, {
      headers: {
        Authorization: `Bearer ${token}`,
        apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return null;
    const user = (await res.json()) as { id?: string };
    return typeof user.id === "string" ? user.id : null;
  } catch {
    return null;
  }
}

/* ---------- 1. PRIVATE REPORT ATTACHMENT UPLOAD (R2 reports/{yyyy}/{mm}/) ---------- */
export async function handlePublicReportAttachment(
  request: Request,
  env: OpsEnv
): Promise<Response> {
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) {
    return jsonPublic(env, { error: "file field is required" }, 400);
  }
  if (file.size > 5 * 1024 * 1024) {
    return jsonPublic(env, { error: "Attachment exceeds 5 MB limit" }, 413);
  }
  const type = (file.type || "").toLowerCase();
  const ext = type.includes("webp")
    ? "webp"
    : type.includes("png")
      ? "png"
      : type.includes("jpeg") || type.includes("jpg")
        ? "jpg"
        : type.includes("webm")
          ? "webm"
          : type.includes("ogg")
            ? "ogg"
            : type.includes("mpeg") || type.includes("mp3")
              ? "mp3"
              : type.includes("mp4") || type.includes("m4a")
                ? "m4a"
                : null;
  if (!ext) {
    return jsonPublic(env, { error: "Unsupported attachment type" }, 400);
  }

  const nowDate = new Date();
  const yyyy = nowDate.getUTCFullYear();
  const mm = String(nowDate.getUTCMonth() + 1).padStart(2, "0");
  const r2Key = `reports/${yyyy}/${mm}/${crypto.randomUUID()}.${ext}`;

  await env.MAIN_R2.put(r2Key, file.stream(), {
    httpMetadata: { contentType: type || "application/octet-stream" },
  });

  return jsonPublic(env, { ok: true, r2Key, size: file.size }, 201);
}

/* ---------- 2. SUBMIT OMNIPRESENT REPORT ---------- */
export async function handlePublicSubmitReport(
  request: Request,
  env: OpsEnv
): Promise<Response> {
  const body = (await request.json().catch(() => null)) as {
    surface?: string;
    targetType?: string;
    targetId?: string;
    category?: string;
    userNote?: string;
    reporterId?: string | null;
    guestEmail?: string | null;
    context?: Record<string, unknown>;
    contentSnapshot?: unknown;
    screenshotR2Key?: string | null;
    voiceR2Key?: string | null;
  } | null;

  if (!body?.surface || !body.targetType || !body.targetId || !body.category) {
    return jsonPublic(
      env,
      { error: "surface, targetType, targetId, and category are required" },
      400
    );
  }

  const reporterId =
    typeof body.reporterId === "string" && body.reporterId.trim()
      ? body.reporterId.trim().slice(0, 128)
      : null;

  let isShadowMuted = false;
  if (reporterId) {
    const lock = await env.OPS_KV.get<EdgeUserLock>(
      kvUserLockKey(reporterId),
      "json"
    );
    const now = Date.now();
    if (lock) {
      const permExp = lock.locks?.can_submit_reports;
      if (permExp !== undefined && (permExp === 0 || permExp > now)) {
        return jsonPublic(
          env,
          { error: "Report submissions are currently restricted on your account." },
          403
        );
      }
      isShadowMuted = Boolean(lock.shadowMuted);
    }
  }

  const now = Date.now();
  const context =
    body.context && typeof body.context === "object" ? body.context : {};
  const locationKey = normalizeLocationKey(body.targetType, context);
  const trackingCode = shortCode("TRF", 6);

  if (isShadowMuted) {
    return jsonPublic(env, {
      ok: true,
      trackingCode,
      status: "received",
      trackUrl: `${env.PUBLIC_APP_ORIGIN}/track/${trackingCode}`,
    });
  }

  let trustWeight = 1.0;
  if (reporterId) {
    const trustRow = await dbOne<{ trust_weight: number }>(
      env,
      `SELECT trust_weight FROM ops.reporter_trust WHERE reporter_id = $1`,
      [reporterId]
    );
    if (trustRow) trustWeight = Number(trustRow.trust_weight);
  } else {
    trustWeight = 0.6;
  }

  const weightIncrement = Number(
    (trustWeight * severityWeight(body.targetType, body.category)).toFixed(2)
  );
  const queue = routeQueue(body.surface, body.category);

  const findActiveCase = () =>
    dbOne<{ id: string; report_count: number; priority_score: number }>(
      env,
      `SELECT id, report_count, priority_score FROM ops.report_cases
       WHERE target_type = $1 AND target_id = $2 AND category = $3 AND location_key = $4
         AND status IN ('open', 'in_review', 'needs_info')`,
      [body.targetType!, body.targetId!, body.category!, locationKey]
    );

  let existingCase = await findActiveCase();
  let caseId: string;
  let grouped = false;

  if (existingCase) {
    caseId = existingCase.id;
    grouped = true;
    await dbExec(
      env,
      `UPDATE ops.report_cases
       SET report_count = report_count + 1,
           priority_score = priority_score + $1,
           updated_at = $2
       WHERE id = $3`,
      [weightIncrement, now, caseId]
    );
  } else {
    caseId = shortCode("CAS", 7);
    try {
      await dbExec(
        env,
        `INSERT INTO ops.report_cases (
          id, queue, target_type, target_id, category, location_key, status,
          priority_score, report_count, content_snapshot_json, created_at, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, 'open', $7, 1, $8::jsonb, $9, $9)`,
        [
          caseId,
          queue,
          body.targetType,
          body.targetId,
          body.category,
          locationKey,
          weightIncrement,
          body.contentSnapshot !== undefined
            ? JSON.stringify(body.contentSnapshot).slice(0, 8000)
            : null,
          now,
        ]
      );
    } catch {
      existingCase = await findActiveCase();
      if (!existingCase) throw new Error("Failed to create report case");
      caseId = existingCase.id;
      grouped = true;
      await dbExec(
        env,
        `UPDATE ops.report_cases
         SET report_count = report_count + 1,
             priority_score = priority_score + $1,
             updated_at = $2
         WHERE id = $3`,
        [weightIncrement, now, caseId]
      );
    }
  }

  const reportId = `rep_${crypto.randomUUID().replace(/-/g, "").slice(0, 14)}`;
  const screenshotKey =
    typeof body.screenshotR2Key === "string" &&
    body.screenshotR2Key.startsWith("reports/") &&
    !body.screenshotR2Key.includes("..")
      ? body.screenshotR2Key.slice(0, 256)
      : null;
  const voiceKey =
    typeof body.voiceR2Key === "string" &&
    body.voiceR2Key.startsWith("reports/") &&
    !body.voiceR2Key.includes("..")
      ? body.voiceR2Key.slice(0, 256)
      : null;

  await dbExec(
    env,
    `INSERT INTO ops.reports (
      id, case_id, tracking_code, reporter_id, guest_email, surface, user_note,
      context_json, screenshot_r2_key, voice_r2_key, reply_unlocked, created_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10, FALSE, $11)`,
    [
      reportId,
      caseId,
      trackingCode,
      reporterId,
      body.guestEmail?.trim().toLowerCase().slice(0, 254) ?? null,
      body.surface.slice(0, 64),
      body.userNote?.trim().slice(0, 800) ?? null,
      toJsonbParam(context) ?? "{}",
      screenshotKey,
      voiceKey,
      now,
    ]
  );

  return jsonPublic(
    env,
    {
      ok: true,
      reportId,
      caseId,
      trackingCode,
      grouped,
      status: grouped ? "grouped" : "received",
      trackUrl: `${env.PUBLIC_APP_ORIGIN}/track/${trackingCode}`,
    },
    201
  );
}

/* ---------- 3. PUBLIC COURIER-STYLE REPORT TRACKER ---------- */
export async function handlePublicTrackReport(
  env: OpsEnv,
  rawCode: string
): Promise<Response> {
  const code = decodeURIComponent(rawCode).trim().toUpperCase();
  const row = await dbOne<Record<string, unknown>>(
    env,
    `SELECT r.tracking_code, r.surface, r.user_note, r.reply_unlocked, r.user_reply_text,
            r.created_at AS submitted_at,
            c.id AS case_id, c.target_type, c.target_id, c.category, c.status,
            c.report_count, c.resolution_code, c.resolution_note, c.updated_at, c.resolved_at
     FROM ops.reports r
     JOIN ops.report_cases c ON c.id = r.case_id
     WHERE r.tracking_code = $1`,
    [code]
  );

  if (!row) {
    return jsonPublic(env, { error: "Tracking code not found" }, 404);
  }

  return jsonPublic(env, {
    trackingCode: row.tracking_code,
    surface: row.surface,
    targetType: row.target_type,
    targetId: row.target_id,
    category: row.category,
    status: row.status,
    groupedReporters: row.report_count,
    replyUnlocked: asBool(row.reply_unlocked) && !row.user_reply_text,
    userReplySubmitted: Boolean(row.user_reply_text),
    resolutionNote: row.resolution_note ?? null,
    submittedAt: row.submitted_at,
    updatedAt: row.updated_at,
    resolvedAt: row.resolved_at ?? null,
  });
}

/* ---------- 4. ADMIN-UNLOCKED ONE-SHOT USER REPLY (NEEDS_INFO) ---------- */
export async function handlePublicReportReply(
  request: Request,
  env: OpsEnv,
  rawCode: string
): Promise<Response> {
  const code = decodeURIComponent(rawCode).trim().toUpperCase();
  const body = (await request.json().catch(() => null)) as {
    reply?: string;
  } | null;
  const reply = (body?.reply ?? "").trim().slice(0, 600);
  if (reply.length < 3) {
    return jsonPublic(env, { error: "Please enter a brief reply." }, 400);
  }

  const report = await dbOne<{
    id: string;
    case_id: string;
    reply_unlocked: boolean;
    user_reply_text: string | null;
  }>(
    env,
    `SELECT id, case_id, reply_unlocked, user_reply_text FROM ops.reports WHERE tracking_code = $1`,
    [code]
  );

  if (!report) return jsonPublic(env, { error: "Tracking code not found" }, 404);
  if (!asBool(report.reply_unlocked) || report.user_reply_text) {
    return jsonPublic(
      env,
      { error: "Reply window is not open for this report." },
      403
    );
  }

  const now = Date.now();
  await dbTx(env, async (tx) => {
    await tx.exec(
      `UPDATE ops.reports SET user_reply_text = $1, reply_unlocked = FALSE WHERE id = $2`,
      [reply, report.id]
    );
    await tx.exec(
      `UPDATE ops.report_cases SET status = 'in_review', updated_at = $1 WHERE id = $2`,
      [now, report.case_id]
    );
  });

  return jsonPublic(env, { ok: true, status: "in_review" });
}

/* ---------- 5. SIGNED APPEAL VERIFY & ONE-SHOT SUBMIT (WORKS IF BANNED) ---------- */
export async function handlePublicGetAppeal(
  request: Request,
  env: OpsEnv,
  rawActionId: string
): Promise<Response> {
  const actionId = decodeURIComponent(rawActionId);
  const token = new URL(request.url).searchParams.get("t") ?? "";
  if (!token) return jsonPublic(env, { error: "Missing appeal token" }, 401);

  const action = await dbOne<{
    id: string;
    user_id: string;
    action_type: string;
    target_type: string;
    target_id: string;
    locked_permission: string | null;
    reason_code: string;
    public_reason: string;
    is_reversible: boolean;
    expires_at: number | null;
    status: string;
    created_at: number;
  }>(
    env,
    `SELECT id, user_id, action_type, target_type, target_id, locked_permission,
            reason_code, public_reason, is_reversible, expires_at, status, created_at
     FROM ops.moderation_actions WHERE id = $1`,
    [actionId]
  );

  if (!action) {
    return jsonPublic(env, { error: "Action reference not found" }, 404);
  }

  const valid = await verifyAppealToken(
    action.id,
    action.user_id,
    token,
    env.APPEAL_SIGNING_SECRET
  );
  if (!valid) {
    return jsonPublic(env, { error: "Invalid or tampered appeal link" }, 403);
  }

  const existingAppeal = await dbOne(
    env,
    `SELECT id, status, user_explanation, decision_note, created_at, decided_at
     FROM ops.appeals WHERE action_id = $1`,
    [action.id]
  );

  const isRev = asBool(action.is_reversible);
  return jsonPublic(env, {
    action: {
      id: action.id,
      actionType: action.action_type,
      targetType: action.target_type,
      lockedPermission: action.locked_permission,
      publicReason: action.public_reason,
      expiresAt: action.expires_at,
      status: action.status,
      isReversible: isRev,
      createdAt: action.created_at,
    },
    canSubmit: isRev && action.status === "active" && !existingAppeal,
    appeal: existingAppeal ?? null,
  });
}

export async function handlePublicSubmitAppeal(
  request: Request,
  env: OpsEnv,
  rawActionId: string
): Promise<Response> {
  const actionId = decodeURIComponent(rawActionId);
  const body = (await request.json().catch(() => null)) as {
    token?: string;
    explanation?: string;
  } | null;

  const token = (
    body?.token ?? new URL(request.url).searchParams.get("t") ?? ""
  ).trim();
  const explanation = (body?.explanation ?? "").trim();
  if (!token) return jsonPublic(env, { error: "Missing appeal token" }, 401);
  if (explanation.length < 10 || explanation.length > 500) {
    return jsonPublic(
      env,
      { error: "Appeal explanation must be between 10 and 500 characters." },
      400
    );
  }

  const action = await dbOne<{
    id: string;
    user_id: string;
    user_email: string | null;
    is_reversible: boolean;
    status: string;
  }>(
    env,
    `SELECT id, user_id, user_email, is_reversible, status FROM ops.moderation_actions WHERE id = $1`,
    [actionId]
  );

  if (!action) return jsonPublic(env, { error: "Action not found" }, 404);

  const valid = await verifyAppealToken(
    action.id,
    action.user_id,
    token,
    env.APPEAL_SIGNING_SECRET
  );
  if (!valid) return jsonPublic(env, { error: "Invalid appeal link" }, 403);
  if (!asBool(action.is_reversible) || action.status !== "active") {
    return jsonPublic(
      env,
      { error: "This action is not eligible for appeal." },
      400
    );
  }

  const existing = await dbOne(
    env,
    `SELECT id FROM ops.appeals WHERE action_id = $1`,
    [action.id]
  );
  if (existing) {
    return jsonPublic(
      env,
      { error: "An appeal has already been submitted for this action." },
      409
    );
  }

  const appealId = shortCode("APL", 6);
  const now = Date.now();
  await dbExec(
    env,
    `INSERT INTO ops.appeals (id, action_id, user_id, user_email, user_explanation, status, created_at)
     VALUES ($1, $2, $3, $4, $5, 'open', $6)`,
    [appealId, action.id, action.user_id, action.user_email, explanation, now]
  );

  return jsonPublic(env, { ok: true, appealId, status: "open" }, 201);
}

/* ---------- 6. IN-APP USER NOTICES (SUPABASE JWT VERIFIED) ---------- */
export async function handlePublicListNotices(
  request: Request,
  env: OpsEnv
): Promise<Response> {
  const userId = await resolveSupabaseUserId(request, env);
  if (!userId) return jsonPublic(env, { error: "Unauthorized" }, 401);

  const rows = await dbQuery(
    env,
    `SELECT id, kind, ref_id, title, body, appeal_url, deep_link,
            is_blocking::int AS is_blocking, is_read::int AS is_read, created_at
     FROM ops.user_notices
     WHERE user_id = $1
     ORDER BY created_at DESC
     LIMIT 50`,
    [userId]
  );
  return jsonPublic(env, { notices: rows });
}

export async function handlePublicMarkNoticeRead(
  request: Request,
  env: OpsEnv,
  rawNoticeId: string
): Promise<Response> {
  const userId = await resolveSupabaseUserId(request, env);
  if (!userId) return jsonPublic(env, { error: "Unauthorized" }, 401);

  const noticeId = decodeURIComponent(rawNoticeId);
  await dbExec(
    env,
    `UPDATE ops.user_notices SET is_read = TRUE WHERE id = $1 AND user_id = $2`,
    [noticeId, userId]
  );
  return jsonPublic(env, { ok: true });
}
