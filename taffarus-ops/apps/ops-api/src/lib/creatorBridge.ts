import { kvCreatorQuotaKey } from "../../../../packages/ops-contract/src";
import type { OpsEnv } from "../env";
import { asBool, dbExec, dbOne, dbQuery } from "./db";

export const KV_VERIFIED_BADGES_KEY = "control:verified_badges";
export { kvCreatorQuotaKey };

export type BadgeTier =
  | "none"
  | "creator"
  | "scholar"
  | "institution"
  | "official";

export interface CreatorOpsRow {
  creator_id: string;
  email: string | null;
  channel_name: string;
  handle: string;
  badge_tier: BadgeTier;
  badge_verified_at: number | null;
  badge_verified_by: string | null;
  r2_quota_mb: number;
  r2_used_mb: number;
  max_file_mb: number;
  daily_upload_cap: number;
  uploads_paused: number;
  clips_paused: number;
  active_strikes: number;
  total_uploads: number;
  created_at: number;
  updated_at: number;
}

export const TIER_DEFAULT_QUOTAS: Record<
  BadgeTier,
  { r2QuotaMb: number; maxFileMb: number; dailyUploadCap: number }
> = {
  none: { r2QuotaMb: 5120, maxFileMb: 250, dailyUploadCap: 10 },
  creator: { r2QuotaMb: 15360, maxFileMb: 500, dailyUploadCap: 25 },
  scholar: { r2QuotaMb: 30720, maxFileMb: 1024, dailyUploadCap: 50 },
  institution: { r2QuotaMb: 102400, maxFileMb: 2048, dailyUploadCap: 100 },
  official: { r2QuotaMb: 256000, maxFileMb: 4096, dailyUploadCap: 250 },
};

export async function syncVerifiedBadgesToKv(env: OpsEnv): Promise<void> {
  const rows = await dbQuery<{ creator_id: string; badge_tier: BadgeTier }>(
    env,
    `SELECT creator_id, badge_tier FROM ops.creator_profiles_ops WHERE badge_tier != 'none'`
  );

  const map: Record<string, BadgeTier> = {};
  for (const r of rows) {
    map[r.creator_id] = r.badge_tier;
  }
  await env.OPS_KV.put(KV_VERIFIED_BADGES_KEY, JSON.stringify(map));
}

export async function syncCreatorQuotaToKv(
  env: OpsEnv,
  creatorId: string
): Promise<void> {
  const row = await dbOne<{
    badge_tier: BadgeTier;
    r2_quota_mb: number;
    max_file_mb: number;
    daily_upload_cap: number;
    uploads_paused: boolean;
    clips_paused: boolean;
    active_strikes: number;
    updated_at: number;
  }>(
    env,
    `SELECT badge_tier, r2_quota_mb, max_file_mb, daily_upload_cap,
            uploads_paused, clips_paused, active_strikes, updated_at
     FROM ops.creator_profiles_ops WHERE creator_id = $1`,
    [creatorId]
  );

  if (!row) {
    await env.OPS_KV.delete(kvCreatorQuotaKey(creatorId));
    return;
  }

  await env.OPS_KV.put(
    kvCreatorQuotaKey(creatorId),
    JSON.stringify({
      tier: row.badge_tier,
      r2QuotaMb: row.r2_quota_mb,
      maxFileMb: row.max_file_mb,
      dailyUploadCap: row.daily_upload_cap,
      uploadsPaused: asBool(row.uploads_paused),
      clipsPaused: asBool(row.clips_paused),
      activeStrikes: row.active_strikes,
      updatedAt: row.updated_at,
    })
  );
}

export async function signReadOnlyCreatorToken(
  creatorId: string,
  actorEmail: string,
  secret: string,
  ttlMs = 15 * 60_000
): Promise<{ token: string; expiresAt: number }> {
  const expiresAt = Date.now() + ttlMs;
  const payloadObj = {
    cid: creatorId,
    actor: actorEmail,
    mode: "read_only" as const,
    exp: expiresAt,
  };
  const payloadB64 = btoa(JSON.stringify(payloadObj))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");

  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sigBuf = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(`impersonate:ro:${payloadB64}`)
  );
  const sigHex = Array.from(new Uint8Array(sigBuf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

  return { token: `${payloadB64}.${sigHex}`, expiresAt };
}

export async function recomputeActiveStrikes(
  env: OpsEnv,
  creatorId: string
): Promise<number> {
  const now = Date.now();
  await dbExec(
    env,
    `UPDATE ops.creator_strikes SET status = 'expired'
     WHERE creator_id = $1 AND status = 'active' AND expires_at IS NOT NULL AND expires_at <= $2`,
    [creatorId, now]
  );

  const count = await dbOne<{ c: number }>(
    env,
    `SELECT COUNT(*)::int AS c FROM ops.creator_strikes WHERE creator_id = $1 AND status = 'active'`,
    [creatorId]
  );

  const total = count?.c ?? 0;
  await dbExec(
    env,
    `UPDATE ops.creator_profiles_ops SET active_strikes = $1, updated_at = $2 WHERE creator_id = $3`,
    [total, now, creatorId]
  );

  await syncCreatorQuotaToKv(env, creatorId);
  return total;
}
