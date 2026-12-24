import {
  DEFAULT_GLOBAL_STATE,
  type EdgeUserLock,
  type GlobalControlState,
  type PlatformModule,
  type UserPermission,
} from "./registry";

export const KV_GLOBAL_STATE_KEY = "control:global_state";
export const KV_RESERVED_TERMS_KEY = "control:reserved_terms";
export const KV_BLOCKED_IDS_KEY = "control:blocked_ids";
export const KV_CONTENT_OVERRIDES_KEY = "control:content_overrides";
export const KV_BANNED_HASHES_KEY = "control:banned_hashes";
export const KV_SEO_RULES_KEY = "control:seo_rules";
export const kvUserLockKey = (userId: string): string => `lock:u:${userId}`;
export const kvCreatorQuotaKey = (creatorId: string): string =>
  `creator:q:${creatorId}`;

/**
 * Minimal structural interface matching Cloudflare KVNamespace.get(..., "json")
 * so client packages can import this contract without depending on Workers types.
 */
export interface KvJsonReader {
  get<T = unknown>(key: string, type: "json"): Promise<T | null>;
}

// In-isolate memory cache (0ms read, zero KV quota consumed while warm)
let cachedState: { value: GlobalControlState; expiresAt: number } | null = null;

export function resetGlobalControlStateCache(): void {
  cachedState = null;
}

export async function getGlobalControlState(
  kv: KvJsonReader
): Promise<GlobalControlState> {
  const now = Date.now();
  if (cachedState && cachedState.expiresAt > now) {
    return cachedState.value;
  }

  const raw = await kv.get<GlobalControlState>(KV_GLOBAL_STATE_KEY, "json");
  const value = raw ?? DEFAULT_GLOBAL_STATE;
  cachedState = { value, expiresAt: now + 15_000 }; // 15-second warm isolate cache
  return value;
}

export interface GuardResult {
  allowed: boolean;
  status?: number;
  code?: string;
  message?: string;
  shadowMuted?: boolean;
}

/**
 * Call ONLY on write/mutation endpoints (upload, clip post, profile edit, report, signup).
 * Never call on normal public read/stream routes so playback stays 0ms overhead.
 */
export async function enforcePlatformControl(params: {
  kv: KvJsonReader;
  module: PlatformModule;
  userId?: string;
  requiredPermission?: UserPermission;
  tokenIssuedAtMs?: number;
}): Promise<GuardResult> {
  const state = await getGlobalControlState(params.kv);

  // 1. Module Kill-Switch Check
  if (!state.modules[params.module]) {
    return {
      allowed: false,
      status: 503,
      code: "MODULE_PAUSED",
      message: "This feature is temporarily paused for maintenance.",
    };
  }

  // 2. Per-User Instant Lock Check (1 fast KV read, only for authenticated writes)
  if (params.userId) {
    const lock = await params.kv.get<EdgeUserLock>(
      kvUserLockKey(params.userId),
      "json"
    );
    if (!lock) return { allowed: true };

    const now = Date.now();

    if (lock.banned && (lock.bannedUntil === null || lock.bannedUntil > now)) {
      return {
        allowed: false,
        status: 403,
        code: "ACCOUNT_SUSPENDED",
        message:
          "Your account is currently restricted. Check your email for details and appeal options.",
      };
    }

    if (params.tokenIssuedAtMs && lock.logoutBefore > params.tokenIssuedAtMs) {
      return {
        allowed: false,
        status: 401,
        code: "SESSION_REVOKED",
        message: "Your session has expired. Please sign in again.",
      };
    }

    if (params.requiredPermission) {
      const permExp = lock.locks?.[params.requiredPermission];
      if (permExp !== undefined && (permExp === 0 || permExp > now)) {
        return {
          allowed: false,
          status: 403,
          code: "PERMISSION_LOCKED",
          message:
            "This action is currently restricted on your account. Check Account Notices for details.",
        };
      }
    }

    return { allowed: true, shadowMuted: lock.shadowMuted };
  }

  return { allowed: true };
}

export async function checkBlockedIdentity(
  kv: KvJsonReader,
  ip?: string | null,
  deviceHash?: string | null,
  asn?: string | null
): Promise<GuardResult> {
  if (!ip && !deviceHash && !asn) return { allowed: true };
  const list =
    (await kv.get<
      Array<{ kind: string; value: string; expires_at?: number | null }>
    >(KV_BLOCKED_IDS_KEY, "json")) ?? [];
  const now = Date.now();
  for (const row of list) {
    if (row.expires_at && row.expires_at <= now) continue;
    if (row.kind === "ip" && ip && row.value === ip) {
      return { allowed: false, status: 403, code: "IP_BLOCKED", message: "Access restricted from this network." };
    }
    if (row.kind === "device_hash" && deviceHash && row.value === deviceHash) {
      return { allowed: false, status: 403, code: "DEVICE_BLOCKED", message: "Access restricted on this device." };
    }
    if (row.kind === "asn" && asn && row.value === asn) {
      return { allowed: false, status: 403, code: "ASN_BLOCKED", message: "Access restricted from this network." };
    }
  }
  return { allowed: true };
}

export async function checkReservedOrBlockedTerm(
  kv: KvJsonReader,
  displayName?: string | null,
  handle?: string | null,
  bio?: string | null
): Promise<GuardResult> {
  const terms = await kv.get<{
    reserved_handle?: string[];
    blocked_slur?: string[];
    blocked_domain?: string[];
  }>(KV_RESERVED_TERMS_KEY, "json");
  if (!terms) return { allowed: true };

  const normHandle = (handle ?? "").trim().toLowerCase();
  if (normHandle && (terms.reserved_handle ?? []).includes(normHandle)) {
    return { allowed: false, status: 400, code: "HANDLE_RESERVED", message: "That handle is reserved." };
  }

  const combined = `${displayName ?? ""} ${handle ?? ""} ${bio ?? ""}`.toLowerCase();
  for (const slur of terms.blocked_slur ?? []) {
    if (slur && combined.includes(slur)) {
      return { allowed: false, status: 400, code: "TERM_BLOCKED", message: "Profile text contains a disallowed term." };
    }
  }
  for (const domain of terms.blocked_domain ?? []) {
    if (domain && combined.includes(domain)) {
      return { allowed: false, status: 400, code: "DOMAIN_BLOCKED", message: "Profile text contains a disallowed link." };
    }
  }
  return { allowed: true };
}

export async function checkBannedFileHash(
  kv: KvJsonReader,
  sha256?: string | null
): Promise<GuardResult> {
  if (!sha256) return { allowed: true };
  const hashes = (await kv.get<string[]>(KV_BANNED_HASHES_KEY, "json")) ?? [];
  if (hashes.includes(sha256.trim().toLowerCase())) {
    return { allowed: false, status: 403, code: "FILE_BANNED", message: "This file cannot be uploaded." };
  }
  return { allowed: true };
}

export async function checkCreatorUploadQuota(
  kv: KvJsonReader,
  creatorId: string,
  fileSizeMb: number,
  currentDailyUploads: number
): Promise<GuardResult> {
  const quota = await kv.get<{
    r2QuotaMb?: number;
    maxFileMb?: number;
    dailyUploadCap?: number;
    uploadsPaused?: boolean;
  }>(kvCreatorQuotaKey(creatorId), "json");
  if (!quota) return { allowed: true };
  if (quota.uploadsPaused) {
    return { allowed: false, status: 403, code: "UPLOADS_PAUSED", message: "Uploads are temporarily paused on this channel." };
  }
  if (typeof quota.maxFileMb === "number" && fileSizeMb > quota.maxFileMb) {
    return { allowed: false, status: 413, code: "FILE_TOO_LARGE", message: `File exceeds your ${quota.maxFileMb} MB limit.` };
  }
  if (typeof quota.dailyUploadCap === "number" && currentDailyUploads >= quota.dailyUploadCap) {
    return { allowed: false, status: 429, code: "DAILY_CAP_REACHED", message: "Daily upload cap reached." };
  }
  return { allowed: true };
}

export async function getContentOverride(
  kv: KvJsonReader,
  entityId: string
): Promise<{
  visibility: string;
  url?: string;
  metaLocked?: boolean;
  offline?: boolean;
  carMode?: boolean;
  noDiscovery?: boolean;
} | null> {
  const map = await kv.get<
    Record<
      string,
      {
        visibility: string;
        url?: string;
        metaLocked?: boolean;
        offline?: boolean;
        carMode?: boolean;
        noDiscovery?: boolean;
      }
    >
  >(KV_CONTENT_OVERRIDES_KEY, "json");
  return map?.[entityId] ?? null;
}

export async function getSeoEdgeRule(
  kv: KvJsonReader,
  pathname: string
): Promise<{ directive: string; canonical?: string } | null> {
  const map = await kv.get<
    Record<string, { directive: string; canonical?: string }>
  >(KV_SEO_RULES_KEY, "json");
  return map?.[pathname] ?? null;
}
