import type { AdminIdentity, OpsEnv } from "../env";
import {
  KV_VERIFIED_BADGES_KEY,
  TIER_DEFAULT_QUOTAS,
  recomputeActiveStrikes,
  signReadOnlyCreatorToken,
  syncCreatorQuotaToKv,
  syncVerifiedBadgesToKv,
  type BadgeTier,
  type CreatorOpsRow,
} from "../lib/creatorBridge";
import { asJsonRecord, dbExec, dbOne, dbQuery, dbTx } from "../lib/db";
import {
  dispatchModerationAction,
  sendPositiveNotice,
} from "../lib/dispatchAction";
import { syncUserLockToKv } from "../lib/kvSync";
import { writeAuditLog } from "../middleware/zeroTrust";

const CREATOR_COLS = `creator_id, email, channel_name, handle, badge_tier,
  badge_verified_at, badge_verified_by, r2_quota_mb, r2_used_mb, max_file_mb,
  daily_upload_cap, uploads_paused::int AS uploads_paused, clips_paused::int AS clips_paused,
  active_strikes, total_uploads, created_at, updated_at`;

const VERIFIED_TIERS: Array<Exclude<BadgeTier, "none">> = [
  "creator",
  "scholar",
  "institution",
  "official",
];

function shortCode(prefix: string): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  let out = "";
  for (const b of bytes) out += chars[b % chars.length];
  return `${prefix}-${out}`;
}

function sanitizeHttpUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export async function handlePublicBadgesMap(
  request: Request,
  env: OpsEnv,
  ctx: ExecutionContext
): Promise<Response> {
  const cache = caches.default;
  const cacheKey = new Request(request.url, { method: "GET" });
  const cached = await cache.match(cacheKey);
  if (cached) return cached;

  const raw = (await env.OPS_KV.get(KV_VERIFIED_BADGES_KEY)) ?? "{}";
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

export async function handlePublicVerificationApply(
  request: Request,
  env: OpsEnv
): Promise<Response> {
  const cors = {
    "Access-Control-Allow-Origin": env.CREATOR_ORIGIN || "*",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "X-Content-Type-Options": "nosniff",
  };
  const b = (await request.json().catch(() => null)) as {
    creatorId?: string;
    email?: string | null;
    channelName?: string;
    handle?: string;
    requestedTier?: Exclude<BadgeTier, "none">;
    credentialsNote?: string;
    evidenceUrls?: string[];
  } | null;

  if (
    !b?.creatorId?.trim() ||
    !b.channelName?.trim() ||
    !b.requestedTier ||
    !VERIFIED_TIERS.includes(b.requestedTier) ||
    !b.credentialsNote?.trim()
  ) {
    return Response.json(
      {
        error:
          "creatorId, channelName, valid requestedTier, and credentialsNote are required",
      },
      { status: 400, headers: cors }
    );
  }

  const creatorId = b.creatorId.trim().slice(0, 128);
  const existingPending = await dbOne<{ id: string }>(
    env,
    `SELECT id FROM ops.creator_verification_apps WHERE creator_id = $1 AND status = 'pending'`,
    [creatorId]
  );

  if (existingPending) {
    return Response.json(
      {
        error: "A verification application is already pending review.",
        id: existingPending.id,
      },
      { status: 409, headers: cors }
    );
  }

  const now = Date.now();
  const appId = shortCode("VER");
  const urls = Array.isArray(b.evidenceUrls)
    ? b.evidenceUrls
        .map(sanitizeHttpUrl)
        .filter((u): u is string => Boolean(u))
        .slice(0, 5)
    : [];

  await dbTx(env, async (tx) => {
    await tx.exec(
      `INSERT INTO ops.creator_profiles_ops (
        creator_id, email, channel_name, handle, created_at, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $5)
      ON CONFLICT (creator_id) DO NOTHING`,
      [
        creatorId,
        b.email?.trim().toLowerCase() ?? null,
        b.channelName!.trim().slice(0, 120),
        b.handle?.trim().slice(0, 64) ?? "",
        now,
      ]
    );
    await tx.exec(
      `INSERT INTO ops.creator_verification_apps (
        id, creator_id, email, channel_name, requested_tier, credentials_note,
        evidence_urls_json, status, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, 'pending', $8)`,
      [
        appId,
        creatorId,
        b.email?.trim().toLowerCase() ?? null,
        b.channelName!.trim().slice(0, 120),
        b.requestedTier,
        b.credentialsNote!.trim().slice(0, 1500),
        JSON.stringify(urls),
        now,
      ]
    );
  });

  return Response.json(
    { ok: true, id: appId, status: "pending" },
    { status: 201, headers: cors }
  );
}

export async function getListCreatorsPayload(env: OpsEnv) {
  const [creators, applications, strikes, statsRes] = await Promise.all([
    dbQuery<CreatorOpsRow>(
      env,
      `SELECT ${CREATOR_COLS} FROM ops.creator_profiles_ops ORDER BY updated_at DESC LIMIT 200`
    ),
    dbQuery(
      env,
      `SELECT * FROM ops.creator_verification_apps
       ORDER BY CASE WHEN status = 'pending' THEN 0 ELSE 1 END, created_at ASC
       LIMIT 100`
    ),
    dbQuery(
      env,
      `SELECT s.*, c.channel_name, c.email
       FROM ops.creator_strikes s
       LEFT JOIN ops.creator_profiles_ops c ON c.creator_id = s.creator_id
       ORDER BY CASE WHEN s.status = 'active' THEN 0 ELSE 1 END, s.created_at DESC
       LIMIT 150`
    ),
    dbOne<{
      total: number;
      verified: number;
      paused: number;
      active_strikes: number;
    }>(
      env,
      `SELECT
        COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE badge_tier != 'none')::int AS verified,
        COUNT(*) FILTER (WHERE uploads_paused = TRUE OR clips_paused = TRUE)::int AS paused,
        COALESCE(SUM(active_strikes), 0)::int AS active_strikes
       FROM ops.creator_profiles_ops`
    ),
  ]);

  const pendingApps = applications.filter(
    (a) => (a as { status?: string }).status === "pending"
  ).length;

  return {
    creators: creators.map((c) => ({ id: c.creator_id, ...c })),
    applications,
    strikes,
    stats: {
      totalCreators: statsRes?.total ?? 0,
      verifiedBadges: statsRes?.verified ?? 0,
      pendingVerifications: pendingApps,
      pausedCreators: statsRes?.paused ?? 0,
      activeStrikes: statsRes?.active_strikes ?? 0,
    },
  };
}

export async function upsertCreator(
  request: Request,
  env: OpsEnv,
  actor: AdminIdentity
): Promise<{ status: number; body: unknown }> {
  const b = (await request.json().catch(() => null)) as {
    creatorId?: string;
    email?: string | null;
    channelName?: string;
    handle?: string;
    badgeTier?: BadgeTier;
  } | null;

  if (!b?.creatorId?.trim() || !b.channelName?.trim()) {
    return {
      status: 400,
      body: { error: "creatorId and channelName are required" },
    };
  }

  const creatorId = b.creatorId.trim();
  const tier: BadgeTier = b.badgeTier ?? "none";
  const defaults = TIER_DEFAULT_QUOTAS[tier] ?? TIER_DEFAULT_QUOTAS.none;
  const now = Date.now();

  await dbExec(
    env,
    `INSERT INTO ops.creator_profiles_ops (
      creator_id, email, channel_name, handle, badge_tier,
      badge_verified_at, badge_verified_by,
      r2_quota_mb, max_file_mb, daily_upload_cap, created_at, updated_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $11)
    ON CONFLICT (creator_id) DO UPDATE SET
      email = COALESCE(EXCLUDED.email, ops.creator_profiles_ops.email),
      channel_name = EXCLUDED.channel_name,
      handle = EXCLUDED.handle,
      updated_at = EXCLUDED.updated_at`,
    [
      creatorId,
      b.email?.trim().toLowerCase() ?? null,
      b.channelName.trim(),
      b.handle?.trim() ?? "",
      tier,
      tier !== "none" ? now : null,
      tier !== "none" ? actor.email : null,
      defaults.r2QuotaMb,
      defaults.maxFileMb,
      defaults.dailyUploadCap,
      now,
    ]
  );

  await Promise.all([
    syncVerifiedBadgesToKv(env),
    syncCreatorQuotaToKv(env, creatorId),
  ]);

  await writeAuditLog(env, actor, {
    action: "creator_registered",
    targetType: "creator_channel",
    targetId: creatorId,
    reasonCode: "creator_ops",
    after: { channelName: b.channelName, tier },
  });

  return { status: 201, body: { ok: true, creatorId } };
}

async function syncEdgeUploadLocks(
  env: OpsEnv,
  creatorId: string,
  patch: { can_upload?: number | null; can_post_clips?: number | null }
): Promise<void> {
  const now = Date.now();
  await dbExec(
    env,
    `INSERT INTO ops.user_locks (
      user_id, is_banned, banned_until, is_shadow_muted,
      locked_permissions_json, force_logout_before, updated_at
    ) VALUES ($1, FALSE, NULL, FALSE, '{}'::jsonb, 0, $2)
    ON CONFLICT (user_id) DO NOTHING`,
    [creatorId, now]
  );

  const row = await dbOne<{ locked_permissions_json: unknown }>(
    env,
    `SELECT locked_permissions_json FROM ops.user_locks WHERE user_id = $1`,
    [creatorId]
  );

  const perms = asJsonRecord(row?.locked_permissions_json);
  for (const [k, v] of Object.entries(patch)) {
    if (v === null) delete perms[k];
    else if (typeof v === "number") perms[k] = v;
  }

  await dbExec(
    env,
    `UPDATE ops.user_locks SET locked_permissions_json = $1::jsonb, updated_at = $2 WHERE user_id = $3`,
    [JSON.stringify(perms), now, creatorId]
  );

  await syncUserLockToKv(env, creatorId);
}

export async function executeCreatorAction(
  request: Request,
  env: OpsEnv,
  actor: AdminIdentity,
  rawCreatorId: string
): Promise<{ status: number; body: unknown }> {
  const creatorId = decodeURIComponent(rawCreatorId);
  const body = (await request.json().catch(() => null)) as {
    action?:
      | "set_badge"
      | "revoke_badge"
      | "update_quotas"
      | "set_upload_pause"
      | "set_clips_pause"
      | "issue_strike"
      | "impersonate_readonly";
    badgeTier?: BadgeTier;
    applyTierQuotas?: boolean;
    r2QuotaMb?: number;
    maxFileMb?: number;
    dailyUploadCap?: number;
    paused?: boolean;
    severity?: "warning" | "strike_1" | "strike_2" | "final_strike";
    decayDays?: number | null;
    reasonCode?: string;
    publicReason?: string;
    internalNote?: string;
    durationHours?: number | null;
  } | null;

  if (!body?.action) {
    return { status: 400, body: { error: "Missing action" } };
  }

  const creator = await dbOne<CreatorOpsRow>(
    env,
    `SELECT ${CREATOR_COLS} FROM ops.creator_profiles_ops WHERE creator_id = $1`,
    [creatorId]
  );

  if (!creator) {
    return { status: 404, body: { error: "Creator not found" } };
  }

  const now = Date.now();
  const reasonCode = body.reasonCode ?? "creator_ops";
  const publicReason = body.publicReason?.trim() || reasonCode;

  switch (body.action) {
    case "set_badge": {
      const tier = body.badgeTier;
      if (!tier || !VERIFIED_TIERS.includes(tier as Exclude<BadgeTier, "none">)) {
        return {
          status: 400,
          body: { error: "Valid verified badgeTier required" },
        };
      }
      const q = body.applyTierQuotas
        ? TIER_DEFAULT_QUOTAS[tier]
        : {
            r2QuotaMb: creator.r2_quota_mb,
            maxFileMb: creator.max_file_mb,
            dailyUploadCap: creator.daily_upload_cap,
          };

      await dbExec(
        env,
        `UPDATE ops.creator_profiles_ops
         SET badge_tier = $1, badge_verified_at = $2, badge_verified_by = $3,
             r2_quota_mb = $4, max_file_mb = $5, daily_upload_cap = $6, updated_at = $2
         WHERE creator_id = $7`,
        [
          tier,
          now,
          actor.email,
          q.r2QuotaMb,
          q.maxFileMb,
          q.dailyUploadCap,
          creatorId,
        ]
      );

      await Promise.all([
        syncVerifiedBadgesToKv(env),
        syncCreatorQuotaToKv(env, creatorId),
      ]);

      await writeAuditLog(env, actor, {
        action: "creator_badge_granted",
        targetType: "creator_channel",
        targetId: creatorId,
        reasonCode: "verification",
        before: { badgeTier: creator.badge_tier },
        after: { badgeTier: tier, quotas: q },
      });

      await sendPositiveNotice(
        env,
        creatorId,
        creator.email,
        `Verification badge granted (${tier})`,
        `Your Taffarus Creator Studio channel "${creator.channel_name}" is now verified at the "${tier}" tier.`
      );

      return { status: 200, body: { ok: true, badgeTier: tier } };
    }

    case "revoke_badge": {
      const prevTier = creator.badge_tier;
      await dbExec(
        env,
        `UPDATE ops.creator_profiles_ops
         SET badge_tier = 'none', badge_verified_at = NULL, badge_verified_by = NULL, updated_at = $1
         WHERE creator_id = $2`,
        [now, creatorId]
      );

      await Promise.all([
        syncVerifiedBadgesToKv(env),
        syncCreatorQuotaToKv(env, creatorId),
      ]);

      const res = await dispatchModerationAction(env, actor, {
        userId: creatorId,
        userEmail: creator.email,
        actionType: "badge_revoked",
        targetType: "creator_channel",
        targetId: creatorId,
        reasonCode,
        publicReason,
        internalNote: body.internalNote,
        snapshotBefore: { badgeTier: prevTier },
        afterState: { badgeTier: "none" },
        isReversible: true,
        customMessage: `Your "${prevTier}" verification badge on "${creator.channel_name}" was revoked. Reason: ${publicReason}.`,
      });

      return { status: 200, body: { ok: true, ...res } };
    }

    case "update_quotas": {
      const r2QuotaMb = Math.max(
        100,
        Number(body.r2QuotaMb ?? creator.r2_quota_mb)
      );
      const maxFileMb = Math.max(
        10,
        Number(body.maxFileMb ?? creator.max_file_mb)
      );
      const dailyUploadCap = Math.max(
        1,
        Number(body.dailyUploadCap ?? creator.daily_upload_cap)
      );

      await dbExec(
        env,
        `UPDATE ops.creator_profiles_ops
         SET r2_quota_mb = $1, max_file_mb = $2, daily_upload_cap = $3, updated_at = $4
         WHERE creator_id = $5`,
        [r2QuotaMb, maxFileMb, dailyUploadCap, now, creatorId]
      );

      await syncCreatorQuotaToKv(env, creatorId);
      await writeAuditLog(env, actor, {
        action: "creator_quotas_updated",
        targetType: "creator_channel",
        targetId: creatorId,
        reasonCode: "quota_adjustment",
        before: {
          r2QuotaMb: creator.r2_quota_mb,
          maxFileMb: creator.max_file_mb,
          dailyUploadCap: creator.daily_upload_cap,
        },
        after: { r2QuotaMb, maxFileMb, dailyUploadCap },
      });

      return {
        status: 200,
        body: { ok: true, r2QuotaMb, maxFileMb, dailyUploadCap },
      };
    }

    case "set_upload_pause":
    case "set_clips_pause": {
      const isUpload = body.action === "set_upload_pause";
      const paused = Boolean(body.paused);
      const col = isUpload ? "uploads_paused" : "clips_paused";
      const perm = isUpload ? "can_upload" : "can_post_clips";
      const expiresAt =
        paused && body.durationHours
          ? now + body.durationHours * 3_600_000
          : null;

      await dbExec(
        env,
        `UPDATE ops.creator_profiles_ops SET ${col} = $1, updated_at = $2 WHERE creator_id = $3`,
        [paused, now, creatorId]
      );

      await Promise.all([
        syncCreatorQuotaToKv(env, creatorId),
        syncEdgeUploadLocks(env, creatorId, {
          [perm]: paused ? (expiresAt ?? 0) : null,
        }),
      ]);

      if (paused) {
        const res = await dispatchModerationAction(env, actor, {
          userId: creatorId,
          userEmail: creator.email,
          actionType: "feature_locked",
          targetType: "creator_channel",
          targetId: creatorId,
          lockedPermission: perm,
          reasonCode,
          publicReason,
          internalNote: body.internalNote,
          expiresAt,
          isReversible: true,
          customMessage: `${isUpload ? "New uploads" : "Clips publishing"} have been paused on "${creator.channel_name}" (your existing library remains live). Reason: ${publicReason}.`,
        });
        return { status: 200, body: { ok: true, ...res } };
      }

      await writeAuditLog(env, actor, {
        action: isUpload ? "creator_uploads_resumed" : "creator_clips_resumed",
        targetType: "creator_channel",
        targetId: creatorId,
        reasonCode: "creator_ops",
        reasonNote: publicReason,
      });
      await sendPositiveNotice(
        env,
        creatorId,
        creator.email,
        `${isUpload ? "Uploads" : "Clips publishing"} restored`,
        `${isUpload ? "Upload access" : "Clips publishing"} has been restored on "${creator.channel_name}".`
      );
      return { status: 200, body: { ok: true } };
    }

    case "issue_strike": {
      const severity = body.severity ?? "strike_1";
      const decayDays =
        body.decayDays === null ? null : Number(body.decayDays ?? 90);
      const expiresAt = decayDays ? now + decayDays * 86_400_000 : null;
      const strikeId = shortCode("STR");

      const res = await dispatchModerationAction(env, actor, {
        userId: creatorId,
        userEmail: creator.email,
        actionType: "strike_issued",
        targetType: "creator_channel",
        targetId: creatorId,
        reasonCode,
        publicReason,
        internalNote: body.internalNote,
        snapshotBefore: {
          strikeId,
          severity,
          activeStrikes: creator.active_strikes,
        },
        afterState: { strikeId, severity, expiresAt },
        expiresAt,
        isReversible: true,
        customMessage: `A "${severity.replace("_", " ")}" notice was issued to your channel "${creator.channel_name}". Reason: ${publicReason}.${
          expiresAt
            ? ` This strike expires on ${new Date(expiresAt).toUTCString()}.`
            : ""
        }`,
      });

      await dbExec(
        env,
        `INSERT INTO ops.creator_strikes (
          id, creator_id, action_id, severity, reason_code, public_reason,
          expires_at, status, issued_by, created_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'active', $8, $9)`,
        [
          strikeId,
          creatorId,
          res.actionId,
          severity,
          reasonCode,
          publicReason,
          expiresAt,
          actor.email,
          now,
        ]
      );

      const activeStrikes = await recomputeActiveStrikes(env, creatorId);
      return { status: 200, body: { ok: true, strikeId, activeStrikes, ...res } };
    }

    case "impersonate_readonly": {
      const { token, expiresAt } = await signReadOnlyCreatorToken(
        creatorId,
        actor.email,
        env.APPEAL_SIGNING_SECRET,
        15 * 60_000
      );
      const studioUrl = `${env.CREATOR_ORIGIN}/?ops_preview=${encodeURIComponent(token)}`;

      await writeAuditLog(env, actor, {
        action: "creator_impersonation_readonly",
        targetType: "creator_channel",
        targetId: creatorId,
        reasonCode: "support_debug",
        reasonNote:
          body.internalNote || "15-minute read-only View As Creator session",
        after: { mode: "read_only", expiresAt },
      });

      return { status: 200, body: { ok: true, studioUrl, expiresAt } };
    }

    default:
      return { status: 400, body: { error: "Unsupported creator action" } };
  }
}

export async function decideVerification(
  request: Request,
  env: OpsEnv,
  actor: AdminIdentity,
  rawAppId: string
): Promise<{ status: number; body: unknown }> {
  const appId = decodeURIComponent(rawAppId);
  const b = (await request.json().catch(() => null)) as {
    decision?: "approved" | "rejected";
    grantedTier?: Exclude<BadgeTier, "none">;
    decisionNote?: string;
  } | null;

  if (!b?.decision || !["approved", "rejected"].includes(b.decision)) {
    return {
      status: 400,
      body: { error: "decision must be approved or rejected" },
    };
  }

  const app = await dbOne<{
    id: string;
    creator_id: string;
    email: string | null;
    channel_name: string;
    requested_tier: Exclude<BadgeTier, "none">;
    status: string;
  }>(env, `SELECT * FROM ops.creator_verification_apps WHERE id = $1`, [appId]);

  if (!app) {
    return { status: 404, body: { error: "Application not found" } };
  }
  if (app.status !== "pending") {
    return { status: 409, body: { error: "Application already reviewed" } };
  }

  const now = Date.now();
  const approved = b.decision === "approved";
  const tier =
    b.grantedTier && VERIFIED_TIERS.includes(b.grantedTier)
      ? b.grantedTier
      : app.requested_tier;
  const note =
    b.decisionNote?.trim() ||
    (approved
      ? `Your verification application for "${app.channel_name}" has been approved (${tier} tier).`
      : `Your verification application for "${app.channel_name}" could not be approved at this time.`);

  await dbExec(
    env,
    `UPDATE ops.creator_verification_apps
     SET status = $1, reviewed_by = $2, decision_note = $3, decided_at = $4
     WHERE id = $5`,
    [b.decision, actor.email, note, now, appId]
  );

  if (approved) {
    const q = TIER_DEFAULT_QUOTAS[tier];
    await dbExec(
      env,
      `UPDATE ops.creator_profiles_ops
       SET badge_tier = $1, badge_verified_at = $2, badge_verified_by = $3,
           r2_quota_mb = GREATEST(r2_quota_mb, $4),
           max_file_mb = GREATEST(max_file_mb, $5),
           daily_upload_cap = GREATEST(daily_upload_cap, $6),
           updated_at = $2
       WHERE creator_id = $7`,
      [
        tier,
        now,
        actor.email,
        q.r2QuotaMb,
        q.maxFileMb,
        q.dailyUploadCap,
        app.creator_id,
      ]
    );

    await Promise.all([
      syncVerifiedBadgesToKv(env),
      syncCreatorQuotaToKv(env, app.creator_id),
    ]);
  }

  await sendPositiveNotice(
    env,
    app.creator_id,
    app.email,
    approved
      ? `Verification approved (${tier})`
      : "Verification application update",
    note
  );

  await writeAuditLog(env, actor, {
    action: approved ? "verification_approved" : "verification_rejected",
    targetType: "creator_verification",
    targetId: appId,
    reasonCode: "verification",
    reasonNote: note,
    after: {
      creatorId: app.creator_id,
      decision: b.decision,
      tier: approved ? tier : "none",
    },
  });

  return { status: 200, body: { ok: true, decision: b.decision } };
}
