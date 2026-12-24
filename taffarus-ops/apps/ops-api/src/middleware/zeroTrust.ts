import type { AdminIdentity, AdminRole, OpsEnv } from "../env";
import { dbExec, dbOne, toJsonbParam } from "../lib/db";

interface CachedJwks {
  keys: Map<string, CryptoKey>;
  expiresAt: number;
}

let jwksCache: CachedJwks | null = null;

function base64UrlToUint8Array(input: string): Uint8Array<ArrayBuffer> {
  const padded =
    input.replace(/-/g, "+").replace(/_/g, "/") +
    "=".repeat((4 - (input.length % 4)) % 4);
  const binary = atob(padded);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function getAccessKey(
  teamDomain: string,
  kid: string
): Promise<CryptoKey | null> {
  const normalizedDomain = teamDomain.replace(/\/+$/, "");
  const now = Date.now();
  if (jwksCache && jwksCache.expiresAt > now && jwksCache.keys.has(kid)) {
    return jwksCache.keys.get(kid) ?? null;
  }

  const res = await fetch(`${normalizedDomain}/cdn-cgi/access/certs`, {
    cf: { cacheTtl: 3600, cacheEverything: true },
  });
  if (!res.ok) return null;

  const data = (await res.json()) as {
    keys?: Array<JsonWebKey & { kid?: string }>;
  };
  if (!Array.isArray(data.keys)) return null;

  const map = new Map<string, CryptoKey>();
  for (const jwk of data.keys) {
    if (!jwk.kid) continue;
    const key = await crypto.subtle.importKey(
      "jwk",
      jwk,
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["verify"]
    );
    map.set(jwk.kid, key);
  }

  jwksCache = { keys: map, expiresAt: now + 3_600_000 };
  return map.get(kid) ?? null;
}

export async function verifyAdminRequest(
  request: Request,
  env: OpsEnv,
  allowedRoles?: AdminRole[]
): Promise<AdminIdentity | Response> {
  const jwt = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!jwt) {
    return Response.json(
      { error: "Missing Cloudflare Access token" },
      { status: 401 }
    );
  }

  const parts = jwt.split(".");
  if (parts.length !== 3) {
    return Response.json({ error: "Malformed Access token" }, { status: 401 });
  }

  try {
    const decoder = new TextDecoder();
    const header = JSON.parse(
      decoder.decode(base64UrlToUint8Array(parts[0]))
    ) as { kid?: string; alg?: string };
    const payload = JSON.parse(
      decoder.decode(base64UrlToUint8Array(parts[1]))
    ) as {
      aud?: string | string[];
      iss?: string;
      email?: string;
      exp?: number;
    };

    if (header.alg && header.alg !== "RS256") {
      return Response.json(
        { error: "Unsupported token algorithm" },
        { status: 401 }
      );
    }

    if (!header.kid || !payload.email || !payload.exp) {
      return Response.json({ error: "Invalid token claims" }, { status: 401 });
    }
    if (payload.exp * 1000 < Date.now()) {
      return Response.json({ error: "Token expired" }, { status: 401 });
    }

    const audiences = Array.isArray(payload.aud)
      ? payload.aud
      : payload.aud
        ? [payload.aud]
        : [];
    const allowedAuds = String(env.CF_ACCESS_AUD || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (!audiences.some((a) => allowedAuds.includes(a))) {
      return Response.json(
        { error: "Token audience mismatch" },
        { status: 403 }
      );
    }

    const normalizedDomain = env.CF_ACCESS_TEAM_DOMAIN.replace(/\/+$/, "");
    if (payload.iss && payload.iss.replace(/\/+$/, "") !== normalizedDomain) {
      return Response.json(
        { error: "Token issuer mismatch" },
        { status: 403 }
      );
    }

    const publicKey = await getAccessKey(normalizedDomain, header.kid);
    if (!publicKey) {
      return Response.json(
        { error: "Unable to verify signing key" },
        { status: 401 }
      );
    }

    const valid = await crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5",
      publicKey,
      base64UrlToUint8Array(parts[2]),
      new TextEncoder().encode(`${parts[0]}.${parts[1]}`)
    );
    if (!valid) {
      return Response.json({ error: "Invalid signature" }, { status: 401 });
    }

    const staff = await dbOne<{
      id: string;
      email: string;
      display_name: string;
      role: AdminRole;
      is_active: boolean;
    }>(
      env,
      `SELECT id, email, display_name, role, is_active FROM ops.admin_staff WHERE email = $1`,
      [payload.email.toLowerCase()]
    );

    if (!staff || !staff.is_active) {
      return Response.json(
        { error: "Staff account inactive or unauthorized" },
        { status: 403 }
      );
    }

    if (
      allowedRoles &&
      staff.role !== "super_admin" &&
      !allowedRoles.includes(staff.role)
    ) {
      return Response.json(
        { error: "Insufficient role permissions" },
        { status: 403 }
      );
    }

    return {
      id: staff.id,
      email: staff.email,
      displayName: staff.display_name,
      role: staff.role,
      ip: request.headers.get("CF-Connecting-IP") ?? "unknown",
    };
  } catch (err) {
    console.error(
      JSON.stringify({
        event: "zero_trust_verify_failed",
        error: err instanceof Error ? err.message : String(err),
      })
    );
    return Response.json(
      { error: "Access verification failed" },
      { status: 401 }
    );
  }
}

export async function writeAuditLog(
  env: OpsEnv,
  actor: AdminIdentity,
  entry: {
    action: string;
    targetType: string;
    targetId: string;
    reasonCode: string;
    reasonNote?: string | null;
    before?: unknown;
    after?: unknown;
  }
): Promise<void> {
  await dbExec(
    env,
    `INSERT INTO ops.audit_logs (
      id, actor_id, actor_email, actor_role, action, target_type, target_id,
      reason_code, reason_note, before_json, after_json, ip_address, created_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11::jsonb, $12, $13)`,
    [
      `aud_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`,
      actor.id,
      actor.email,
      actor.role,
      entry.action,
      entry.targetType,
      entry.targetId,
      entry.reasonCode,
      entry.reasonNote ?? null,
      toJsonbParam(entry.before),
      toJsonbParam(entry.after),
      actor.ip,
      Date.now(),
    ]
  );
}
