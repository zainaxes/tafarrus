import {
  KV_BLOCKED_IDS_KEY,
  KV_RESERVED_TERMS_KEY,
  USER_PERMISSIONS,
  type UserPermission,
} from "../../../../packages/ops-contract/src";
import type { AdminIdentity, OpsEnv } from "../env";
import { asBool, asJsonRecord, dbExec, dbOne, dbQuery } from "../lib/db";
import {
  dispatchModerationAction,
  sendPositiveNotice,
} from "../lib/dispatchAction";
import { syncUserLockToKv } from "../lib/kvSync";
import {
  getSupabaseUser,
  hardDeleteR2Avatar,
  listSupabaseUsers,
  patchPublicProfileRow,
  resetUserAvatarEverywhere,
  setSupabaseBan,
  updateSupabaseUserMetadata,
} from "../lib/profileBridge";
import { writeAuditLog } from "../middleware/zeroTrust";

interface UserLockRow {
  user_id: string;
  is_banned: boolean;
  banned_until: number | null;
  is_shadow_muted: boolean;
  locked_permissions_json: unknown;
  force_logout_before: number;
  updated_at: number;
}

function parseLocksMap(raw: unknown): Record<string, number> {
  const obj = asJsonRecord(raw);
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (typeof v === "number") out[k] = v;
  }
  return out;
}

async function ensureUserLockRow(
  env: OpsEnv,
  userId: string
): Promise<UserLockRow> {
  const existing = await dbOne<UserLockRow>(
    env,
    `SELECT * FROM ops.user_locks WHERE user_id = $1`,
    [userId]
  );
  if (existing) return existing;

  const now = Date.now();
  await dbExec(
    env,
    `INSERT INTO ops.user_locks (
      user_id, is_banned, banned_until, is_shadow_muted,
      locked_permissions_json, force_logout_before, updated_at
    ) VALUES ($1, FALSE, NULL, FALSE, '{}'::jsonb, 0, $2)
    ON CONFLICT (user_id) DO NOTHING`,
    [userId, now]
  );

  return {
    user_id: userId,
    is_banned: false,
    banned_until: null,
    is_shadow_muted: false,
    locked_permissions_json: {},
    force_logout_before: 0,
    updated_at: now,
  };
}

async function syncReservedTermsToKv(env: OpsEnv): Promise<void> {
  const rows = await dbQuery<{ term: string; kind: string }>(
    env,
    `SELECT term, kind FROM ops.reserved_terms`
  );
  const grouped = {
    reserved_handle: [] as string[],
    blocked_slur: [] as string[],
    blocked_domain: [] as string[],
  };
  for (const r of rows) {
    if (r.kind in grouped) {
      grouped[r.kind as keyof typeof grouped].push(r.term);
    }
  }
  await env.OPS_KV.put(KV_RESERVED_TERMS_KEY, JSON.stringify(grouped));
}

async function syncBlockedIdsToKv(env: OpsEnv): Promise<void> {
  const now = Date.now();
  const rows = await dbQuery<{
    kind: string;
    value: string;
    expires_at: number | null;
  }>(
    env,
    `SELECT kind, value, expires_at FROM ops.blocked_identities
     WHERE expires_at IS NULL OR expires_at > $1`,
    [now]
  );
  await env.OPS_KV.put(KV_BLOCKED_IDS_KEY, JSON.stringify(rows));
}

export async function getListUsersPayload(request: Request, env: OpsEnv) {
  const url = new URL(request.url);
  const page = Math.max(1, Number(url.searchParams.get("page") ?? 1));
  const query = (url.searchParams.get("q") ?? "").trim().toLowerCase();

  const [users, locksResult, termCount, blockCount] = await Promise.all([
    listSupabaseUsers(env, page, 100),
    dbQuery<UserLockRow>(env, `SELECT * FROM ops.user_locks`),
    dbOne<{ c: number }>(env, `SELECT COUNT(*)::int AS c FROM ops.reserved_terms`),
    dbOne<{ c: number }>(
      env,
      `SELECT COUNT(*)::int AS c FROM ops.blocked_identities WHERE expires_at IS NULL OR expires_at > $1`,
      [Date.now()]
    ),
  ]);

  const lockMap = new Map<string, UserLockRow>();
  for (const row of locksResult) lockMap.set(row.user_id, row);

  const merged = users
    .map((u) => {
      const lock = lockMap.get(u.id);
      const perms = parseLocksMap(lock?.locked_permissions_json);
      return {
        ...u,
        isBanned: asBool(lock?.is_banned),
        bannedUntil: lock?.banned_until ?? null,
        isShadowMuted: asBool(lock?.is_shadow_muted),
        lockedPermissions: perms,
        activeLockCount: Object.keys(perms).length,
      };
    })
    .filter((u) => {
      if (!query) return true;
      return (
        u.id.toLowerCase().includes(query) ||
        (u.email ?? "").toLowerCase().includes(query) ||
        u.displayName.toLowerCase().includes(query) ||
        u.handle.toLowerCase().includes(query)
      );
    });

  return {
    users: merged,
    stats: {
      loaded: merged.length,
      banned: merged.filter((u) => u.isBanned).length,
      withFeatureLocks: merged.filter((u) => u.activeLockCount > 0).length,
      shadowMuted: merged.filter((u) => u.isShadowMuted).length,
      reservedTerms: termCount?.c ?? 0,
      blockedIdentities: blockCount?.c ?? 0,
    },
  };
}

export async function getUserDetailPayload(
  env: OpsEnv,
  rawUserId: string
): Promise<{ status: number; body: unknown }> {
  const userId = decodeURIComponent(rawUserId);
  const [profile, lockRow, actions, notices, reportsCount] = await Promise.all([
    getSupabaseUser(env, userId),
    dbOne<UserLockRow>(
      env,
      `SELECT * FROM ops.user_locks WHERE user_id = $1`,
      [userId]
    ),
    dbQuery(
      env,
      `SELECT id, action_type, target_type, locked_permission, reason_code,
              public_reason, internal_note, expires_at, status, actor_id, created_at
       FROM ops.moderation_actions WHERE user_id = $1 ORDER BY created_at DESC LIMIT 30`,
      [userId]
    ),
    dbQuery(
      env,
      `SELECT id, kind, ref_id, title, email_status, email_provider, email_error, created_at
       FROM ops.user_notices WHERE user_id = $1 ORDER BY created_at DESC LIMIT 20`,
      [userId]
    ),
    dbOne<{ c: number }>(
      env,
      `SELECT COUNT(*)::int AS c FROM ops.reports WHERE reporter_id = $1`,
      [userId]
    ),
  ]);

  if (!profile) {
    return {
      status: 404,
      body: { error: "User not found in Supabase Auth" },
    };
  }

  return {
    status: 200,
    body: {
      profile,
      locks: {
        isBanned: asBool(lockRow?.is_banned),
        bannedUntil: lockRow?.banned_until ?? null,
        isShadowMuted: asBool(lockRow?.is_shadow_muted),
        forceLogoutBefore: lockRow?.force_logout_before ?? 0,
        lockedPermissions: parseLocksMap(lockRow?.locked_permissions_json),
      },
      reportsSubmitted: reportsCount?.c ?? 0,
      actions,
      notices,
    },
  };
}

interface UserActionBody {
  action:
    | "avatar_reset"
    | "bio_cleared"
    | "force_rename"
    | "lock_permission"
    | "unlock_permission"
    | "account_suspended"
    | "account_banned"
    | "unban"
    | "shadow_mute"
    | "shadow_unmute"
    | "revoke_sessions"
    | "account_nuked";
  permission?: UserPermission;
  newDisplayName?: string;
  newHandle?: string;
  hardDeleteAvatar?: boolean;
  reasonCode: string;
  publicReason: string;
  internalNote?: string;
  durationHours: number | null;
}

export async function executeUserAction(
  request: Request,
  env: OpsEnv,
  actor: AdminIdentity,
  rawUserId: string
): Promise<{ status: number; body: unknown }> {
  const userId = decodeURIComponent(rawUserId);
  const body = (await request.json().catch(() => null)) as UserActionBody | null;
  if (!body || !body.action || !body.reasonCode) {
    return {
      status: 400,
      body: { error: "Missing action or reasonCode" },
    };
  }

  if (body.action === "account_nuked" && actor.role !== "super_admin") {
    return {
      status: 403,
      body: { error: "Super Admin role required for Full Nuke" },
    };
  }

  const profile = await getSupabaseUser(env, userId);
  if (!profile) {
    return { status: 404, body: { error: "User not found" } };
  }

  const now = Date.now();
  const expiresAt = body.durationHours
    ? now + body.durationHours * 3_600_000
    : null;
  const publicReason = body.publicReason?.trim() || body.reasonCode;
  const lockRow = await ensureUserLockRow(env, userId);

  switch (body.action) {
    case "avatar_reset": {
      await resetUserAvatarEverywhere(env, userId);
      if (body.hardDeleteAvatar) {
        await hardDeleteR2Avatar(env, profile.avatarUrl);
      }
      const res = await dispatchModerationAction(env, actor, {
        userId,
        userEmail: profile.email,
        actionType: "avatar_reset",
        targetType: "profile",
        targetId: userId,
        reasonCode: body.reasonCode,
        publicReason,
        internalNote: body.internalNote,
        snapshotBefore: { avatarUrl: profile.avatarUrl },
        afterState: {
          avatarUrl: null,
          hardDeleted: Boolean(body.hardDeleteAvatar),
        },
      });
      return { status: 200, body: { ok: true, ...res } };
    }

    case "bio_cleared": {
      await updateSupabaseUserMetadata(env, userId, { bio: "" });
      const res = await dispatchModerationAction(env, actor, {
        userId,
        userEmail: profile.email,
        actionType: "bio_cleared",
        targetType: "profile",
        targetId: userId,
        reasonCode: body.reasonCode,
        publicReason,
        internalNote: body.internalNote,
        snapshotBefore: { bio: profile.bio },
        afterState: { bio: "" },
      });
      return { status: 200, body: { ok: true, ...res } };
    }

    case "force_rename": {
      const nextName =
        (body.newDisplayName ?? "").trim() || `User ${userId.slice(0, 6)}`;
      const nextHandle = (body.newHandle ?? "").trim() || profile.handle;
      const metaPatch: Record<string, unknown> = { display_name: nextName };
      if (body.newHandle?.trim()) {
        metaPatch.handle = nextHandle;
      }
      await Promise.all([
        updateSupabaseUserMetadata(env, userId, metaPatch),
        patchPublicProfileRow(env, userId, { display_name: nextName }),
      ]);
      const res = await dispatchModerationAction(env, actor, {
        userId,
        userEmail: profile.email,
        actionType: "force_rename",
        targetType: "profile",
        targetId: userId,
        reasonCode: body.reasonCode,
        publicReason,
        internalNote: body.internalNote,
        snapshotBefore: {
          displayName: profile.displayName,
          handle: profile.handle,
        },
        afterState: { displayName: nextName, handle: nextHandle },
        customMessage: `Your profile name was changed to "${nextName}". Reason: ${publicReason}.`,
      });
      return { status: 200, body: { ok: true, ...res } };
    }

    case "lock_permission": {
      if (!body.permission || !USER_PERMISSIONS.includes(body.permission)) {
        return { status: 400, body: { error: "Invalid permission key" } };
      }
      const perms = parseLocksMap(lockRow.locked_permissions_json);
      perms[body.permission] = expiresAt ?? 0;
      await dbExec(
        env,
        `UPDATE ops.user_locks SET locked_permissions_json = $1::jsonb, updated_at = $2 WHERE user_id = $3`,
        [JSON.stringify(perms), now, userId]
      );
      await syncUserLockToKv(env, userId);

      const actionType =
        body.permission === "can_edit_profile"
          ? "profile_locked"
          : "feature_locked";
      const res = await dispatchModerationAction(env, actor, {
        userId,
        userEmail: profile.email,
        actionType,
        targetType: "account",
        targetId: userId,
        lockedPermission: body.permission,
        reasonCode: body.reasonCode,
        publicReason,
        internalNote: body.internalNote,
        snapshotBefore: {
          lockedPermissions: parseLocksMap(lockRow.locked_permissions_json),
        },
        afterState: { lockedPermissions: perms },
        expiresAt,
        customMessage: `Your "${body.permission}" access has been paused${
          expiresAt
            ? ` until ${new Date(expiresAt).toUTCString()}`
            : " until further notice"
        }. Reason: ${publicReason}.`,
      });
      return { status: 200, body: { ok: true, ...res } };
    }

    case "unlock_permission": {
      if (!body.permission || !USER_PERMISSIONS.includes(body.permission)) {
        return { status: 400, body: { error: "Invalid permission key" } };
      }
      const perms = parseLocksMap(lockRow.locked_permissions_json);
      delete perms[body.permission];
      await dbExec(
        env,
        `UPDATE ops.user_locks SET locked_permissions_json = $1::jsonb, updated_at = $2 WHERE user_id = $3`,
        [JSON.stringify(perms), now, userId]
      );
      await dbExec(
        env,
        `UPDATE ops.moderation_actions SET status = 'reversed', reversed_at = $1, reversed_by = $2
         WHERE user_id = $3 AND locked_permission = $4 AND status = 'active'`,
        [now, actor.id, userId, body.permission]
      );
      await syncUserLockToKv(env, userId);
      await writeAuditLog(env, actor, {
        action: "unlock_permission",
        targetType: "account",
        targetId: userId,
        reasonCode: body.reasonCode,
        reasonNote: body.internalNote ?? publicReason,
        after: { unlocked: body.permission },
      });
      await sendPositiveNotice(
        env,
        userId,
        profile.email,
        "Feature access restored",
        `Your "${body.permission}" access has been restored on Taffarus. Note: ${publicReason}.`
      );
      return { status: 200, body: { ok: true } };
    }

    case "account_suspended":
    case "account_banned": {
      const isPerm = body.action === "account_banned" || expiresAt === null;
      await dbExec(
        env,
        `UPDATE ops.user_locks SET is_banned = TRUE, banned_until = $1, force_logout_before = $2, updated_at = $2
         WHERE user_id = $3`,
        [isPerm ? null : expiresAt, now, userId]
      );
      await Promise.all([
        syncUserLockToKv(env, userId),
        setSupabaseBan(
          env,
          userId,
          isPerm ? "permanent" : (body.durationHours ?? 24)
        ),
      ]);
      const res = await dispatchModerationAction(env, actor, {
        userId,
        userEmail: profile.email,
        actionType: isPerm ? "account_banned" : "account_suspended",
        targetType: "account",
        targetId: userId,
        reasonCode: body.reasonCode,
        publicReason,
        internalNote: body.internalNote,
        snapshotBefore: {
          isBanned: asBool(lockRow.is_banned),
          bannedUntil: lockRow.banned_until,
        },
        expiresAt: isPerm ? null : expiresAt,
      });
      return { status: 200, body: { ok: true, ...res } };
    }

    case "unban": {
      await dbExec(
        env,
        `UPDATE ops.user_locks SET is_banned = FALSE, banned_until = NULL, updated_at = $1 WHERE user_id = $2`,
        [now, userId]
      );
      await dbExec(
        env,
        `UPDATE ops.moderation_actions SET status = 'reversed', reversed_at = $1, reversed_by = $2
         WHERE user_id = $3 AND action_type IN ('account_suspended', 'account_banned') AND status = 'active'`,
        [now, actor.id, userId]
      );
      await Promise.all([
        syncUserLockToKv(env, userId),
        setSupabaseBan(env, userId, "lift"),
      ]);
      await writeAuditLog(env, actor, {
        action: "unban",
        targetType: "account",
        targetId: userId,
        reasonCode: body.reasonCode,
        reasonNote: body.internalNote ?? publicReason,
      });
      await sendPositiveNotice(
        env,
        userId,
        profile.email,
        "Account restored",
        `Your Taffarus account restriction has been lifted. Note: ${publicReason}.`
      );
      return { status: 200, body: { ok: true } };
    }

    case "shadow_mute": {
      await dbExec(
        env,
        `UPDATE ops.user_locks SET is_shadow_muted = TRUE, updated_at = $1 WHERE user_id = $2`,
        [now, userId]
      );
      await syncUserLockToKv(env, userId);
      const res = await dispatchModerationAction(env, actor, {
        userId,
        userEmail: profile.email,
        actionType: "shadow_muted",
        targetType: "account",
        targetId: userId,
        reasonCode: body.reasonCode,
        publicReason,
        internalNote: body.internalNote,
        sendNotice: false,
      });
      return { status: 200, body: { ok: true, ...res } };
    }

    case "shadow_unmute": {
      await dbExec(
        env,
        `UPDATE ops.user_locks SET is_shadow_muted = FALSE, updated_at = $1 WHERE user_id = $2`,
        [now, userId]
      );
      await syncUserLockToKv(env, userId);
      await writeAuditLog(env, actor, {
        action: "shadow_unmute",
        targetType: "account",
        targetId: userId,
        reasonCode: body.reasonCode,
        reasonNote: body.internalNote ?? publicReason,
      });
      return { status: 200, body: { ok: true } };
    }

    case "revoke_sessions": {
      await dbExec(
        env,
        `UPDATE ops.user_locks SET force_logout_before = $1, updated_at = $1 WHERE user_id = $2`,
        [now, userId]
      );
      await syncUserLockToKv(env, userId);
      await writeAuditLog(env, actor, {
        action: "revoke_sessions",
        targetType: "account",
        targetId: userId,
        reasonCode: body.reasonCode,
        reasonNote: body.internalNote ?? publicReason,
      });
      return { status: 200, body: { ok: true } };
    }

    case "account_nuked": {
      await Promise.all([
        resetUserAvatarEverywhere(env, userId),
        hardDeleteR2Avatar(env, profile.avatarUrl),
        updateSupabaseUserMetadata(env, userId, {
          display_name: "Removed Account",
          bio: "",
        }),
        patchPublicProfileRow(env, userId, {
          display_name: "Removed Account",
        }),
      ]);

      const res = await dispatchModerationAction(env, actor, {
        userId,
        userEmail: profile.email,
        actionType: "account_nuked",
        targetType: "account",
        targetId: userId,
        reasonCode: body.reasonCode,
        publicReason,
        internalNote: body.internalNote,
        snapshotBefore: profile,
        isReversible: false,
        customMessage: `Your Taffarus account and associated profile were permanently removed. Reason: ${publicReason}.`,
      });

      await env.NUKE_WORKFLOW.create({
        params: {
          userId,
          actionId: res.actionId,
          actorId: actor.id,
          reason: publicReason,
        },
      });

      return { status: 200, body: { ok: true, ...res } };
    }

    default:
      return { status: 400, body: { error: "Unsupported user action" } };
  }
}

/* ---------- RESERVED HANDLES, SLURS & BLOCKED DOMAINS ---------- */
export async function getListTermsPayload(env: OpsEnv) {
  const rows = await dbQuery<{
    term: string;
    kind: string;
    added_by: string;
    created_at: number;
  }>(
    env,
    `SELECT term, kind, added_by, created_at FROM ops.reserved_terms ORDER BY created_at DESC`
  );
  return {
    terms: rows.map((r) => ({ id: r.term, ...r })),
  };
}

export async function addTerm(
  request: Request,
  env: OpsEnv,
  actor: AdminIdentity
): Promise<{ status: number; body: unknown }> {
  const body = (await request.json().catch(() => null)) as {
    term?: string;
    kind?: "reserved_handle" | "blocked_slur" | "blocked_domain";
  } | null;

  const term = (body?.term ?? "").trim().toLowerCase();
  const kind = body?.kind;
  if (
    !term ||
    !kind ||
    !["reserved_handle", "blocked_slur", "blocked_domain"].includes(kind)
  ) {
    return {
      status: 400,
      body: { error: "Valid term and kind are required" },
    };
  }

  await dbExec(
    env,
    `INSERT INTO ops.reserved_terms (term, kind, added_by, created_at)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (term) DO UPDATE SET kind = EXCLUDED.kind`,
    [term, kind, actor.email, Date.now()]
  );

  await syncReservedTermsToKv(env);
  await writeAuditLog(env, actor, {
    action: "term_added",
    targetType: "reserved_term",
    targetId: term,
    reasonCode: "anti_abuse",
    after: { term, kind },
  });
  return { status: 200, body: { ok: true, term, kind } };
}

export async function deleteTerm(
  env: OpsEnv,
  actor: AdminIdentity,
  term: string
): Promise<{ status: number; body: unknown }> {
  const normalized = decodeURIComponent(term).trim().toLowerCase();
  await dbExec(env, `DELETE FROM ops.reserved_terms WHERE term = $1`, [
    normalized,
  ]);
  await syncReservedTermsToKv(env);
  await writeAuditLog(env, actor, {
    action: "term_removed",
    targetType: "reserved_term",
    targetId: normalized,
    reasonCode: "anti_abuse",
  });
  return { status: 200, body: { ok: true } };
}

/* ---------- IP / DEVICE / ASN BLOCKS ---------- */
export async function getListBlocksPayload(env: OpsEnv) {
  const rows = await dbQuery(
    env,
    `SELECT id, kind, value, reason, expires_at, added_by, created_at
     FROM ops.blocked_identities ORDER BY created_at DESC`
  );
  return { blocks: rows };
}

export async function addBlock(
  request: Request,
  env: OpsEnv,
  actor: AdminIdentity
): Promise<{ status: number; body: unknown }> {
  const body = (await request.json().catch(() => null)) as {
    kind?: "ip" | "device_hash" | "asn";
    value?: string;
    reason?: string;
    durationHours?: number | null;
  } | null;

  const value = (body?.value ?? "").trim();
  const kind = body?.kind;
  if (!value || !kind || !["ip", "device_hash", "asn"].includes(kind)) {
    return {
      status: 400,
      body: { error: "Valid kind and value are required" },
    };
  }

  const now = Date.now();
  const expiresAt = body?.durationHours
    ? now + body.durationHours * 3_600_000
    : null;
  const id = `blk_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
  const reason = (body?.reason ?? "").trim() || "Blocked by admin";

  await dbExec(
    env,
    `INSERT INTO ops.blocked_identities (id, kind, value, reason, expires_at, added_by, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (value) DO UPDATE SET reason = EXCLUDED.reason, expires_at = EXCLUDED.expires_at`,
    [id, kind, value, reason, expiresAt, actor.email, now]
  );

  await syncBlockedIdsToKv(env);
  await writeAuditLog(env, actor, {
    action: "identity_blocked",
    targetType: kind,
    targetId: value,
    reasonCode: "anti_abuse",
    reasonNote: reason,
    after: { expiresAt },
  });
  return { status: 200, body: { ok: true, id } };
}

export async function deleteBlock(
  env: OpsEnv,
  actor: AdminIdentity,
  rawId: string
): Promise<{ status: number; body: unknown }> {
  const id = decodeURIComponent(rawId);
  await dbExec(env, `DELETE FROM ops.blocked_identities WHERE id = $1`, [id]);
  await syncBlockedIdsToKv(env);
  await writeAuditLog(env, actor, {
    action: "identity_unblocked",
    targetType: "blocked_identity",
    targetId: id,
    reasonCode: "anti_abuse",
  });
  return { status: 200, body: { ok: true } };
}
