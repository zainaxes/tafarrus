import type { AdminIdentity, OpsEnv } from "../env";
import {
  patchMainCatalogVisibility,
  syncContentOverridesToKv,
} from "../lib/contentBridge";
import {
  recomputeActiveStrikes,
  syncCreatorQuotaToKv,
  syncVerifiedBadgesToKv,
  type BadgeTier,
} from "../lib/creatorBridge";
import { asJsonRecord, dbExec, dbOne, dbQuery, dbTx } from "../lib/db";
import { syncUserLockToKv } from "../lib/kvSync";
import {
  patchPublicProfileRow,
  setSupabaseBan,
  updateSupabaseUserMetadata,
} from "../lib/profileBridge";
import { writeAuditLog } from "../middleware/zeroTrust";

/* ============================================================================
 * REPORTS QUEUE & FAN-OUT RESOLUTION
 * ========================================================================== */

export async function getListReportsPayload(request: Request, env: OpsEnv) {
  const url = new URL(request.url);
  const queue = url.searchParams.get("queue") ?? "all";
  const status = url.searchParams.get("status") ?? "active";

  const whereParts: string[] = [];
  const params: unknown[] = [];

  if (queue !== "all") {
    params.push(queue);
    whereParts.push(`queue = $${params.length}`);
  }
  if (status === "active") {
    whereParts.push(`status IN ('open', 'in_review', 'needs_info')`);
  } else if (status !== "all") {
    params.push(status);
    whereParts.push(`status = $${params.length}`);
  }

  const whereSql =
    whereParts.length > 0 ? `WHERE ${whereParts.join(" AND ")}` : "";

  const [cases, counts] = await Promise.all([
    dbQuery(
      env,
      `SELECT id, queue, target_type, target_id, category, location_key, status,
              priority_score, report_count, assigned_to, resolution_code,
              created_at, updated_at, resolved_at
       FROM ops.report_cases
       ${whereSql}
       ORDER BY priority_score DESC, updated_at DESC
       LIMIT 150`,
      params
    ),
    dbOne<{
      active_cases: number;
      content_qa: number;
      media_health: number;
      moderation: number;
      engineering: number;
    }>(
      env,
      `SELECT
        COUNT(*) FILTER (WHERE status IN ('open','in_review','needs_info'))::int AS active_cases,
        COUNT(*) FILTER (WHERE queue = 'content_qa' AND status IN ('open','in_review','needs_info'))::int AS content_qa,
        COUNT(*) FILTER (WHERE queue = 'media_health' AND status IN ('open','in_review','needs_info'))::int AS media_health,
        COUNT(*) FILTER (WHERE queue = 'moderation' AND status IN ('open','in_review','needs_info'))::int AS moderation,
        COUNT(*) FILTER (WHERE queue = 'engineering' AND status IN ('open','in_review','needs_info'))::int AS engineering
       FROM ops.report_cases`
    ),
  ]);

  return {
    cases,
    stats: {
      activeCases: counts?.active_cases ?? 0,
      contentQa: counts?.content_qa ?? 0,
      mediaHealth: counts?.media_health ?? 0,
      moderation: counts?.moderation ?? 0,
      engineering: counts?.engineering ?? 0,
    },
  };
}

export async function getReportCasePayload(
  env: OpsEnv,
  rawCaseId: string
): Promise<{ status: number; body: unknown }> {
  const caseId = decodeURIComponent(rawCaseId);
  const [caseRow, reports] = await Promise.all([
    dbOne<Record<string, unknown>>(
      env,
      `SELECT * FROM ops.report_cases WHERE id = $1`,
      [caseId]
    ),
    dbQuery(
      env,
      `SELECT r.id, r.tracking_code, r.reporter_id, r.guest_email, r.surface,
              r.user_note, r.context_json, r.screenshot_r2_key, r.voice_r2_key,
              r.user_reply_text, r.reply_unlocked::int AS reply_unlocked, r.created_at,
              COALESCE(t.trust_weight, 1.0) AS trust_weight
       FROM ops.reports r
       LEFT JOIN ops.reporter_trust t ON t.reporter_id = r.reporter_id
       WHERE r.case_id = $1
       ORDER BY r.created_at ASC`,
      [caseId]
    ),
  ]);

  if (!caseRow) {
    return { status: 404, body: { error: "Report case not found" } };
  }

  return {
    status: 200,
    body: {
      reportCase: caseRow,
      reports,
    },
  };
}

async function adjustReporterTrust(
  env: OpsEnv,
  reporterId: string,
  outcome: "valid" | "false_flag"
): Promise<void> {
  const now = Date.now();
  const row = await dbOne<{
    trust_weight: number;
    valid_reports: number;
    false_reports: number;
  }>(
    env,
    `SELECT trust_weight, valid_reports, false_reports FROM ops.reporter_trust WHERE reporter_id = $1`,
    [reporterId]
  );

  const curWeight = Number(row?.trust_weight ?? 1.0);
  const nextWeight =
    outcome === "valid"
      ? Math.min(5.0, Number((curWeight + 0.25).toFixed(2)))
      : Math.max(0.1, Number((curWeight - 0.35).toFixed(2)));

  await dbExec(
    env,
    `INSERT INTO ops.reporter_trust (reporter_id, trust_weight, valid_reports, false_reports, updated_at)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (reporter_id) DO UPDATE SET
       trust_weight = EXCLUDED.trust_weight,
       valid_reports = ops.reporter_trust.valid_reports + EXCLUDED.valid_reports,
       false_reports = ops.reporter_trust.false_reports + EXCLUDED.false_reports,
       updated_at = EXCLUDED.updated_at`,
    [
      reporterId,
      nextWeight,
      outcome === "valid" ? 1 : 0,
      outcome === "false_flag" ? 1 : 0,
      now,
    ]
  );
}

export async function executeReportCaseAction(
  request: Request,
  env: OpsEnv,
  actor: AdminIdentity,
  rawCaseId: string
): Promise<{ status: number; body: unknown }> {
  const caseId = decodeURIComponent(rawCaseId);
  const body = (await request.json().catch(() => null)) as {
    action?: "mark_in_review" | "request_info" | "resolve" | "dismiss";
    resolutionCode?: string;
    publicMessage?: string;
    internalNote?: string;
    deepLink?: string | null;
    markFalseFlag?: boolean;
  } | null;

  if (!body?.action) {
    return { status: 400, body: { error: "Missing action" } };
  }

  const caseRow = await dbOne<{
    id: string;
    status: string;
    target_type: string;
    target_id: string;
    category: string;
  }>(env, `SELECT * FROM ops.report_cases WHERE id = $1`, [caseId]);

  if (!caseRow) {
    return { status: 404, body: { error: "Report case not found" } };
  }

  const now = Date.now();
  const linkedReports = await dbQuery<{
    id: string;
    tracking_code: string;
    reporter_id: string | null;
    guest_email: string | null;
  }>(
    env,
    `SELECT id, tracking_code, reporter_id, guest_email FROM ops.reports WHERE case_id = $1`,
    [caseId]
  );

  if (body.action === "mark_in_review") {
    await dbExec(
      env,
      `UPDATE ops.report_cases SET status = 'in_review', assigned_to = $1, updated_at = $2 WHERE id = $3`,
      [actor.email, now, caseId]
    );
    await writeAuditLog(env, actor, {
      action: "report_in_review",
      targetType: "report_case",
      targetId: caseId,
      reasonCode: "triage",
    });
    return { status: 200, body: { ok: true, status: "in_review" } };
  }

  if (body.action === "request_info") {
    const question =
      body.publicMessage?.trim() ||
      "We are reviewing your report and need one quick extra detail. Please reply using your tracking link.";

    await dbTx(env, async (tx) => {
      await tx.exec(
        `UPDATE ops.report_cases SET status = 'needs_info', assigned_to = $1, resolution_note = $2, updated_at = $3 WHERE id = $4`,
        [actor.email, question, now, caseId]
      );
      await tx.exec(
        `UPDATE ops.reports SET reply_unlocked = TRUE WHERE case_id = $1 AND user_reply_text IS NULL`,
        [caseId]
      );
    });

    for (const r of linkedReports) {
      const trackUrl = `${env.PUBLIC_APP_ORIGIN}/track/${r.tracking_code}`;
      let noticeId = "guest_only";
      if (r.reporter_id) {
        noticeId = `ntc_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
        await dbExec(
          env,
          `INSERT INTO ops.user_notices (
            id, user_id, kind, ref_id, title, body, deep_link, is_blocking, is_read, email_status, created_at
          ) VALUES ($1, $2, 'report_update', $3, $4, $5, $6, FALSE, FALSE, $7, $8)`,
          [
            noticeId,
            r.reporter_id,
            r.tracking_code,
            `More info requested (${r.tracking_code})`,
            question,
            trackUrl,
            r.guest_email ? "pending" : "skipped",
            now,
          ]
        );
      }
      if (r.guest_email) {
        await env.OPS_QUEUE.send({
          type: "dispatch_report_update",
          noticeId,
          userEmail: r.guest_email,
          subject: `Taffarus: Quick follow-up on report ${r.tracking_code}`,
          body: question,
          deepLink: trackUrl,
        });
      }
    }

    await writeAuditLog(env, actor, {
      action: "report_needs_info",
      targetType: "report_case",
      targetId: caseId,
      reasonCode: "needs_info",
      reasonNote: question,
    });
    return {
      status: 200,
      body: { ok: true, status: "needs_info", notified: linkedReports.length },
    };
  }

  const nextStatus = body.action === "resolve" ? "resolved" : "dismissed";
  const resolutionCode =
    body.resolutionCode ??
    (nextStatus === "resolved" ? "issue_fixed" : "verified_accurate");
  const defaultMsg =
    nextStatus === "resolved"
      ? `JazakAllah Khair for helping improve Taffarus. The issue you reported on ${caseRow.target_type} (${caseRow.target_id}) has been resolved.`
      : `We reviewed your report on ${caseRow.target_type} (${caseRow.target_id}) and verified that no policy or source correction was required.`;
  const publicMessage = body.publicMessage?.trim() || defaultMsg;

  await dbExec(
    env,
    `UPDATE ops.report_cases
     SET status = $1, assigned_to = $2, resolution_code = $3, resolution_note = $4,
         updated_at = $5, resolved_at = $5
     WHERE id = $6`,
    [nextStatus, actor.email, resolutionCode, publicMessage, now, caseId]
  );

  const seenReporters = new Set<string>();
  for (const r of linkedReports) {
    const deepLink =
      body.deepLink || `${env.PUBLIC_APP_ORIGIN}/track/${r.tracking_code}`;
    let noticeId = "guest_only";

    if (r.reporter_id && !seenReporters.has(r.reporter_id)) {
      seenReporters.add(r.reporter_id);
      if (nextStatus === "resolved") {
        await adjustReporterTrust(env, r.reporter_id, "valid");
      } else if (body.markFalseFlag) {
        await adjustReporterTrust(env, r.reporter_id, "false_flag");
      }

      noticeId = `ntc_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
      await dbExec(
        env,
        `INSERT INTO ops.user_notices (
          id, user_id, kind, ref_id, title, body, deep_link, is_blocking, is_read, email_status, created_at
        ) VALUES ($1, $2, 'report_update', $3, $4, $5, $6, FALSE, FALSE, $7, $8)`,
        [
          noticeId,
          r.reporter_id,
          r.tracking_code,
          nextStatus === "resolved"
            ? `Report resolved (${r.tracking_code})`
            : `Report reviewed (${r.tracking_code})`,
          publicMessage,
          deepLink,
          r.guest_email ? "pending" : "skipped",
          now,
        ]
      );
    }

    if (r.guest_email) {
      await env.OPS_QUEUE.send({
        type: "dispatch_report_update",
        noticeId,
        userEmail: r.guest_email,
        subject:
          nextStatus === "resolved"
            ? `Taffarus: Your report ${r.tracking_code} has been resolved`
            : `Taffarus: Update on your report ${r.tracking_code}`,
        body: publicMessage,
        deepLink,
      });
    }
  }

  await writeAuditLog(env, actor, {
    action: nextStatus === "resolved" ? "report_resolved" : "report_dismissed",
    targetType: "report_case",
    targetId: caseId,
    reasonCode: resolutionCode,
    reasonNote: body.internalNote ?? publicMessage,
    after: {
      status: nextStatus,
      reportersNotified: linkedReports.length,
      markFalseFlag: Boolean(body.markFalseFlag),
    },
  });

  return {
    status: 200,
    body: {
      ok: true,
      status: nextStatus,
      reportersNotified: linkedReports.length,
    },
  };
}

/* ============================================================================
 * APPEALS QUEUE & 1-CLICK APPROVE-AND-RESTORE
 * ========================================================================== */

export async function getListAppealsPayload(request: Request, env: OpsEnv) {
  const status = new URL(request.url).searchParams.get("status") ?? "open";
  const whereSql = status === "all" ? "" : `WHERE a.status = $1`;
  const params = status === "all" ? [] : [status];

  const [appeals, counts] = await Promise.all([
    dbQuery(
      env,
      `SELECT a.id, a.action_id, a.user_id, a.user_email, a.user_explanation,
              a.status, a.reviewed_by, a.decision_note, a.created_at, a.decided_at,
              m.action_type, m.target_type, m.target_id, m.locked_permission,
              m.reason_code, m.public_reason, m.snapshot_json, m.expires_at
       FROM ops.appeals a
       JOIN ops.moderation_actions m ON m.id = a.action_id
       ${whereSql}
       ORDER BY a.created_at ASC
       LIMIT 150`,
      params
    ),
    dbOne<{
      open_count: number;
      approved_count: number;
      rejected_count: number;
    }>(
      env,
      `SELECT
        COUNT(*) FILTER (WHERE status = 'open')::int AS open_count,
        COUNT(*) FILTER (WHERE status = 'approved')::int AS approved_count,
        COUNT(*) FILTER (WHERE status = 'rejected')::int AS rejected_count
       FROM ops.appeals`
    ),
  ]);

  return {
    appeals,
    stats: {
      open: counts?.open_count ?? 0,
      approved: counts?.approved_count ?? 0,
      rejected: counts?.rejected_count ?? 0,
    },
  };
}

async function reverseModerationAction(
  env: OpsEnv,
  action: {
    action_id: string;
    user_id: string;
    action_type: string;
    target_type: string;
    target_id: string;
    locked_permission: string | null;
    snapshot_json: unknown;
  }
): Promise<void> {
  const now = Date.now();
  const snap = asJsonRecord(action.snapshot_json);

  if (action.action_type === "strike_issued") {
    await dbExec(
      env,
      `UPDATE ops.creator_strikes SET status = 'reversed' WHERE action_id = $1`,
      [action.action_id]
    );
    await recomputeActiveStrikes(env, action.user_id);
    return;
  }

  if (action.action_type === "badge_revoked" && typeof snap.badgeTier === "string") {
    await dbExec(
      env,
      `UPDATE ops.creator_profiles_ops
       SET badge_tier = $1, badge_verified_at = $2, updated_at = $2
       WHERE creator_id = $3`,
      [snap.badgeTier as BadgeTier, now, action.user_id]
    );
    await Promise.all([
      syncVerifiedBadgesToKv(env),
      syncCreatorQuotaToKv(env, action.user_id),
    ]);
    return;
  }

  if (action.action_type === "content_hidden" && action.target_id) {
    await dbExec(
      env,
      `UPDATE ops.content_catalog_index
       SET visibility = 'public', soft_delete_purge_at = NULL, updated_at = $1
       WHERE id = $2`,
      [now, action.target_id]
    );
    await Promise.all([
      syncContentOverridesToKv(env),
      patchMainCatalogVisibility(
        env,
        action.target_type as "audio" | "video" | "clip" | "book",
        action.target_id,
        { visibility: "public" }
      ),
    ]);
    return;
  }

  if (
    action.action_type === "account_suspended" ||
    action.action_type === "account_banned"
  ) {
    await dbExec(
      env,
      `UPDATE ops.user_locks SET is_banned = FALSE, banned_until = NULL, updated_at = $1 WHERE user_id = $2`,
      [now, action.user_id]
    );
    await Promise.all([
      syncUserLockToKv(env, action.user_id),
      setSupabaseBan(env, action.user_id, "lift"),
    ]);
    return;
  }

  if (
    (action.action_type === "feature_locked" ||
      action.action_type === "profile_locked") &&
    action.locked_permission
  ) {
    const lockRow = await dbOne<{ locked_permissions_json: unknown }>(
      env,
      `SELECT locked_permissions_json FROM ops.user_locks WHERE user_id = $1`,
      [action.user_id]
    );

    if (lockRow) {
      const perms = asJsonRecord(lockRow.locked_permissions_json);
      delete perms[action.locked_permission];
      await dbExec(
        env,
        `UPDATE ops.user_locks SET locked_permissions_json = $1::jsonb, updated_at = $2 WHERE user_id = $3`,
        [JSON.stringify(perms), now, action.user_id]
      );
      await syncUserLockToKv(env, action.user_id);
    }
    return;
  }

  if (
    action.action_type === "avatar_reset" &&
    typeof snap.avatarUrl === "string"
  ) {
    await updateSupabaseUserMetadata(env, action.user_id, {
      avatar_url: snap.avatarUrl,
    });
    return;
  }

  if (action.action_type === "bio_cleared" && typeof snap.bio === "string") {
    await updateSupabaseUserMetadata(env, action.user_id, { bio: snap.bio });
    return;
  }

  if (action.action_type === "force_rename") {
    const metaPatch: Record<string, unknown> = {};
    const dbPatch: { display_name?: string } = {};
    if (typeof snap.displayName === "string") {
      metaPatch.display_name = snap.displayName;
      dbPatch.display_name = snap.displayName;
    }
    if (typeof snap.handle === "string") {
      metaPatch.handle = snap.handle;
    }
    if (Object.keys(metaPatch).length > 0) {
      await Promise.all([
        updateSupabaseUserMetadata(env, action.user_id, metaPatch),
        patchPublicProfileRow(env, action.user_id, dbPatch),
      ]);
    }
  }
}

export async function decideAppeal(
  request: Request,
  env: OpsEnv,
  actor: AdminIdentity,
  rawAppealId: string
): Promise<{ status: number; body: unknown }> {
  const appealId = decodeURIComponent(rawAppealId);
  const body = (await request.json().catch(() => null)) as {
    decision?: "approved" | "rejected";
    decisionNote?: string;
  } | null;

  if (!body?.decision || !["approved", "rejected"].includes(body.decision)) {
    return {
      status: 400,
      body: { error: "decision must be approved or rejected" },
    };
  }

  const row = await dbOne<{
    id: string;
    action_id: string;
    user_id: string;
    user_email: string | null;
    status: string;
    action_type: string;
    target_type: string;
    target_id: string;
    locked_permission: string | null;
    snapshot_json: unknown;
  }>(
    env,
    `SELECT a.id, a.action_id, a.user_id, a.user_email, a.status,
            m.action_type, m.target_type, m.target_id, m.locked_permission, m.snapshot_json
     FROM ops.appeals a
     JOIN ops.moderation_actions m ON m.id = a.action_id
     WHERE a.id = $1`,
    [appealId]
  );

  if (!row) return { status: 404, body: { error: "Appeal not found" } };
  if (row.status !== "open") {
    return { status: 409, body: { error: "Appeal already decided" } };
  }

  const now = Date.now();
  const approved = body.decision === "approved";
  const decisionNote =
    body.decisionNote?.trim() ||
    (approved
      ? "After review, your appeal has been approved and your previous access or profile state has been restored."
      : "We carefully reviewed your appeal. The original moderation decision stands and is final.");

  if (approved) {
    await reverseModerationAction(env, row);
    await dbExec(
      env,
      `UPDATE ops.moderation_actions SET status = 'reversed', reversed_at = $1, reversed_by = $2 WHERE id = $3`,
      [now, actor.id, row.action_id]
    );
  }

  await dbExec(
    env,
    `UPDATE ops.appeals SET status = $1, reviewed_by = $2, decision_note = $3, decided_at = $4 WHERE id = $5`,
    [body.decision, actor.email, decisionNote, now, appealId]
  );

  const noticeId = `ntc_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
  const title = approved
    ? `Appeal approved (${row.action_id})`
    : `Appeal decision (${row.action_id})`;

  await dbExec(
    env,
    `INSERT INTO ops.user_notices (
      id, user_id, kind, ref_id, title, body, deep_link, is_blocking, is_read, email_status, created_at
    ) VALUES ($1, $2, 'appeal_decision', $3, $4, $5, '/settings/notices', TRUE, FALSE, $6, $7)`,
    [
      noticeId,
      row.user_id,
      appealId,
      title,
      decisionNote,
      row.user_email ? "pending" : "skipped",
      now,
    ]
  );

  if (row.user_email) {
    await env.OPS_QUEUE.send({
      type: "dispatch_moderation_notice",
      actionId: row.action_id,
      noticeId,
      userEmail: row.user_email,
      subject: `Taffarus: ${title}`,
      title,
      body: decisionNote,
      appealUrl: null,
    });
  }

  await writeAuditLog(env, actor, {
    action: approved ? "appeal_approved_and_restored" : "appeal_rejected",
    targetType: "appeal",
    targetId: appealId,
    reasonCode: approved ? "appeal_upheld" : "appeal_denied",
    reasonNote: decisionNote,
    after: { actionId: row.action_id, decision: body.decision },
  });

  return { status: 200, body: { ok: true, decision: body.decision } };
}
