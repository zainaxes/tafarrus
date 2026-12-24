import type { OpsEnv } from "../env";

export interface PlatformUserRecord {
  id: string;
  email: string | null;
  displayName: string;
  handle: string;
  bio: string;
  avatarUrl: string | null;
  createdAt: string | null;
  lastSignInAt: string | null;
  supabaseBannedUntil: string | null;
}

interface SupabaseAuthUser {
  id: string;
  email?: string;
  created_at?: string;
  last_sign_in_at?: string;
  banned_until?: string | null;
  user_metadata?: Record<string, unknown>;
}

const DEFAULT_AVATAR_URL = null;
const R2_AVATAR_BASES = [
  "https://cdn.taffarus.com/",
  "https://taffarusmain.taffarus.com/",
];

function authBase(env: OpsEnv): string {
  return env.SUPABASE_URL.replace(/\/+$/, "");
}

function authHeaders(env: OpsEnv): Record<string, string> {
  return {
    apikey: env.SUPABASE_SERVICE_ROLE_KEY,
    Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
    "Content-Type": "application/json",
  };
}

function mapSupabaseUser(u: SupabaseAuthUser): PlatformUserRecord {
  const meta = u.user_metadata ?? {};
  return {
    id: u.id,
    email: u.email ?? null,
    displayName: String(meta.display_name ?? meta.full_name ?? meta.name ?? ""),
    handle: String(meta.handle ?? meta.username ?? ""),
    bio: String(meta.bio ?? ""),
    avatarUrl: typeof meta.avatar_url === "string" ? meta.avatar_url : null,
    createdAt: u.created_at ?? null,
    lastSignInAt: u.last_sign_in_at ?? null,
    supabaseBannedUntil: u.banned_until ?? null,
  };
}

export async function listSupabaseUsers(
  env: OpsEnv,
  page = 1,
  perPage = 100
): Promise<PlatformUserRecord[]> {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return [];

  const res = await fetch(
    `${authBase(env)}/auth/v1/admin/users?page=${page}&per_page=${perPage}`,
    { headers: authHeaders(env) }
  );
  if (!res.ok) return [];

  const data = (await res.json()) as { users?: SupabaseAuthUser[] };
  return (data.users ?? []).map(mapSupabaseUser);
}

export async function getSupabaseUser(
  env: OpsEnv,
  userId: string
): Promise<PlatformUserRecord | null> {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return null;

  const res = await fetch(
    `${authBase(env)}/auth/v1/admin/users/${encodeURIComponent(userId)}`,
    { headers: authHeaders(env) }
  );
  if (!res.ok) return null;

  const u = (await res.json()) as SupabaseAuthUser;
  return mapSupabaseUser(u);
}

export async function updateSupabaseUserMetadata(
  env: OpsEnv,
  userId: string,
  patch: Record<string, unknown>
): Promise<boolean> {
  const res = await fetch(
    `${authBase(env)}/auth/v1/admin/users/${encodeURIComponent(userId)}`,
    {
      method: "PUT",
      headers: authHeaders(env),
      body: JSON.stringify({ user_metadata: patch }),
    }
  );
  return res.ok;
}

/**
 * Syncs `display_name` to Taffarus's real `public.user_profiles` table in Supabase.
 * (`avatar_url`, `bio`, and `handle` live on Supabase Auth `user_metadata`.)
 */
export async function patchPublicProfileRow(
  env: OpsEnv,
  userId: string,
  patch: {
    display_name?: string;
  }
): Promise<void> {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return;
  if (patch.display_name === undefined) return;

  await fetch(
    `${authBase(env)}/rest/v1/user_profiles?id=eq.${encodeURIComponent(userId)}`,
    {
      method: "PATCH",
      headers: {
        ...authHeaders(env),
        Prefer: "return=minimal",
      },
      body: JSON.stringify({
        display_name: patch.display_name,
        updated_at: new Date().toISOString(),
      }),
    }
  ).catch(() => undefined);
}

export async function setSupabaseBan(
  env: OpsEnv,
  userId: string,
  durationHours: number | "permanent" | "lift"
): Promise<boolean> {
  const ban_duration =
    durationHours === "lift"
      ? "none"
      : durationHours === "permanent"
        ? "876000h"
        : `${Math.max(1, Math.round(durationHours))}h`;

  const res = await fetch(
    `${authBase(env)}/auth/v1/admin/users/${encodeURIComponent(userId)}`,
    {
      method: "PUT",
      headers: authHeaders(env),
      body: JSON.stringify({ ban_duration }),
    }
  );
  return res.ok;
}

export async function resetUserAvatarEverywhere(
  env: OpsEnv,
  userId: string
): Promise<void> {
  await updateSupabaseUserMetadata(env, userId, {
    avatar_url: DEFAULT_AVATAR_URL,
  });
}

/**
 * Hard R2 wipe + CDN purge (used on Full Nuke or confirmed abusive avatar).
 * For reversible resets, leave the R2 object untouched until the 30-day appeal window ends.
 */
export async function hardDeleteR2Avatar(
  env: OpsEnv,
  avatarUrl: string | null
): Promise<void> {
  if (!avatarUrl) return;
  const matchedBase = R2_AVATAR_BASES.find((base) => avatarUrl.startsWith(base));
  if (!matchedBase) return;
  const key = avatarUrl.slice(matchedBase.length).split("?")[0];
  if (!key) return;
  await env.MAIN_R2.delete(key).catch(() => undefined);
  await env.OPS_QUEUE.send({ type: "purge_cdn_urls", urls: [avatarUrl] });
}
