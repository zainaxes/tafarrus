import type { AdminIdentity, OpsEnv } from "../env";
import { signAppealToken } from "./appealToken";
import { dbExec, toJsonbParam } from "./db";
import { writeAuditLog } from "../middleware/zeroTrust";

export type ModerationActionType =
  | "avatar_reset"
  | "bio_cleared"
  | "force_rename"
  | "profile_locked"
  | "feature_locked"
  | "content_hidden"
  | "content_hard_deleted"
  | "strike_issued"
  | "badge_revoked"
  | "account_suspended"
  | "account_banned"
  | "account_nuked"
  | "shadow_muted";

const ACTION_TITLES: Record<ModerationActionType, string> = {
  avatar_reset: "Profile picture reset",
  bio_cleared: "Profile bio cleared",
  force_rename: "Display name or handle updated",
  profile_locked: "Profile editing paused",
  feature_locked: "Account feature restricted",
  content_hidden: "Content removed",
  content_hard_deleted: "Content permanently deleted",
  strike_issued: "Account warning issued",
  badge_revoked: "Verification badge revoked",
  account_suspended: "Account temporarily suspended",
  account_banned: "Account permanently banned",
  account_nuked: "Account permanently removed",
  shadow_muted: "Account restricted",
};

function generateShortId(prefix: string): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  let code = "";
  for (const b of bytes) code += chars[b % chars.length];
  return `${prefix}-${code}`;
}

export interface DispatchActionInput {
  userId: string;
  userEmail: string | null;
  actionType: ModerationActionType;
  targetType: string;
  targetId: string;
  lockedPermission?: string | null;
  reasonCode: string;
  publicReason: string;
  internalNote?: string | null;
  snapshotBefore?: unknown;
  afterState?: unknown;
  expiresAt?: number | null;
  isReversible?: boolean;
  sendNotice?: boolean;
  customMessage?: string;
}

export async function dispatchModerationAction(
  env: OpsEnv,
  actor: AdminIdentity,
  input: DispatchActionInput
): Promise<{
  actionId: string;
  noticeId: string | null;
  appealUrl: string | null;
}> {
  const now = Date.now();
  const actionId = generateShortId("ACT");
  const isReversible = input.isReversible ?? input.actionType !== "account_nuked";
  const shouldNotify = input.sendNotice ?? input.actionType !== "shadow_muted";
  const softDeletePurgeAt =
    isReversible && input.actionType === "avatar_reset"
      ? now + 30 * 86_400_000
      : null;

  await dbExec(
    env,
    `INSERT INTO ops.moderation_actions (
      id, user_id, user_email, action_type, target_type, target_id,
      locked_permission, reason_code, public_reason, internal_note,
      snapshot_json, is_reversible, soft_delete_purge_at, expires_at,
      status, actor_id, created_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12, $13, $14, 'active', $15, $16)`,
    [
      actionId,
      input.userId,
      input.userEmail,
      input.actionType,
      input.targetType,
      input.targetId,
      input.lockedPermission ?? null,
      input.reasonCode,
      input.publicReason,
      input.internalNote ?? null,
      toJsonbParam(input.snapshotBefore),
      isReversible,
      softDeletePurgeAt,
      input.expiresAt ?? null,
      actor.id,
      now,
    ]
  );

  let noticeId: string | null = null;
  let appealUrl: string | null = null;

  if (shouldNotify) {
    noticeId = `ntc_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
    if (isReversible) {
      const sig = await signAppealToken(
        actionId,
        input.userId,
        env.APPEAL_SIGNING_SECRET
      );
      appealUrl = `${env.PUBLIC_APP_ORIGIN}/appeal/${actionId}?t=${sig}`;
    }

    const title = ACTION_TITLES[input.actionType];
    const expiryText = input.expiresAt
      ? ` This restriction ends on ${new Date(input.expiresAt).toUTCString()}.`
      : "";
    const body =
      input.customMessage ??
      `${title} on your Taffarus account. Reason: ${input.publicReason}.${expiryText} Reference: ${actionId}.`;

    const isBlocking =
      input.actionType === "account_suspended" ||
      input.actionType === "account_banned" ||
      input.actionType === "account_nuked" ||
      input.actionType === "avatar_reset" ||
      input.actionType === "force_rename";

    await dbExec(
      env,
      `INSERT INTO ops.user_notices (
        id, user_id, kind, ref_id, title, body, appeal_url, deep_link,
        is_blocking, is_read, email_status, created_at
      ) VALUES ($1, $2, 'moderation_action', $3, $4, $5, $6, '/settings/notices', $7, FALSE, $8, $9)`,
      [
        noticeId,
        input.userId,
        actionId,
        title,
        body,
        appealUrl,
        isBlocking,
        input.userEmail ? "pending" : "skipped",
        now,
      ]
    );

    if (input.userEmail) {
      await env.OPS_QUEUE.send({
        type: "dispatch_moderation_notice",
        actionId,
        noticeId,
        userEmail: input.userEmail,
        subject: `Taffarus: ${title} (${actionId})`,
        title,
        body,
        appealUrl,
      });
    }
  }

  await writeAuditLog(env, actor, {
    action: input.actionType,
    targetType: input.targetType,
    targetId: input.targetId,
    reasonCode: input.reasonCode,
    reasonNote: input.internalNote ?? input.publicReason,
    before: input.snapshotBefore,
    after: input.afterState ?? { actionId, expiresAt: input.expiresAt ?? null },
  });

  return { actionId, noticeId, appealUrl };
}

export async function sendPositiveNotice(
  env: OpsEnv,
  userId: string,
  userEmail: string | null,
  title: string,
  body: string
): Promise<void> {
  const noticeId = `ntc_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
  await dbExec(
    env,
    `INSERT INTO ops.user_notices (
      id, user_id, kind, ref_id, title, body, appeal_url, deep_link,
      is_blocking, is_read, email_status, created_at
    ) VALUES ($1, $2, 'system_broadcast', NULL, $3, $4, NULL, '/settings/notices', FALSE, FALSE, $5, $6)`,
    [noticeId, userId, title, body, userEmail ? "pending" : "skipped", Date.now()]
  );

  if (userEmail) {
    await env.OPS_QUEUE.send({
      type: "dispatch_report_update",
      noticeId,
      userEmail,
      subject: `Taffarus: ${title}`,
      body,
      deepLink: `${env.PUBLIC_APP_ORIGIN}/settings/notices`,
    });
  }
}
