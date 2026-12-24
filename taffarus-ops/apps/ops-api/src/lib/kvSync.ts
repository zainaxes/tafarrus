import {
  KV_GLOBAL_STATE_KEY,
  kvUserLockKey,
  type EdgeUserLock,
  type GlobalControlState,
  type UserPermission,
} from "../../../../packages/ops-contract/src";
import type { OpsEnv } from "../env";
import { asBool, asJsonRecord, dbOne } from "./db";

export async function syncGlobalStateToKv(
  env: OpsEnv,
  state: GlobalControlState
): Promise<void> {
  await env.OPS_KV.put(KV_GLOBAL_STATE_KEY, JSON.stringify(state));
}

export async function syncUserLockToKv(
  env: OpsEnv,
  userId: string
): Promise<void> {
  const row = await dbOne<{
    is_banned: boolean;
    banned_until: number | null;
    is_shadow_muted: boolean;
    locked_permissions_json: unknown;
    force_logout_before: number;
  }>(
    env,
    `SELECT is_banned, banned_until, is_shadow_muted, locked_permissions_json, force_logout_before
     FROM ops.user_locks WHERE user_id = $1`,
    [userId]
  );

  if (!row) {
    await env.OPS_KV.delete(kvUserLockKey(userId));
    return;
  }

  const now = Date.now();
  const parsedLocks = asJsonRecord(row.locked_permissions_json) as Partial<
    Record<UserPermission, number>
  >;

  const activeLocks: Partial<Record<UserPermission, number>> = {};
  for (const [key, exp] of Object.entries(parsedLocks) as Array<
    [UserPermission, number | undefined]
  >) {
    if (typeof exp === "number" && (exp === 0 || exp > now)) {
      activeLocks[key] = exp;
    }
  }

  const isBanned = asBool(row.is_banned);
  const isShadowMuted = asBool(row.is_shadow_muted);
  const isBannedActive =
    isBanned && (row.banned_until === null || row.banned_until > now);

  const hasAnyLock =
    isBannedActive ||
    isShadowMuted ||
    row.force_logout_before > 0 ||
    Object.keys(activeLocks).length > 0;

  if (!hasAnyLock) {
    await env.OPS_KV.delete(kvUserLockKey(userId));
    return;
  }

  const payload: EdgeUserLock = {
    banned: isBannedActive,
    bannedUntil: isBannedActive ? row.banned_until : null,
    shadowMuted: isShadowMuted,
    logoutBefore: row.force_logout_before,
    locks: activeLocks,
  };

  await env.OPS_KV.put(kvUserLockKey(userId), JSON.stringify(payload));
}
