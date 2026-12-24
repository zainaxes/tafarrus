import {
  DEFAULT_GLOBAL_STATE,
  KV_CONTENT_OVERRIDES_KEY,
  KV_GLOBAL_STATE_KEY,
  KV_BANNED_HASHES_KEY,
  type GlobalControlState,
} from "../../../../packages/ops-contract/src";
import type { OpsEnv } from "../env";
import { asBool, dbQuery } from "./db";

export { KV_CONTENT_OVERRIDES_KEY, KV_BANNED_HASHES_KEY };
export const KV_LIVE_RADIO_KEY = "control:live_radio";

export interface ContentRow {
  id: string;
  entity_type: "audio" | "video" | "clip" | "book";
  title: string;
  creator_id: string;
  creator_email: string | null;
  storage_provider: "r2" | "ia";
  primary_url: string;
  mirror_url: string | null;
  active_url: string;
  r2_object_key: string | null;
  file_sha256: string | null;
  visibility: "public" | "unlisted" | "hidden" | "hard_deleted";
  metadata_locked: number;
  offline_allowed: number;
  car_mode_allowed: number;
  hide_from_discovery: number;
  soft_delete_purge_at: number | null;
  created_at: number;
  updated_at: number;
}

export async function syncContentOverridesToKv(env: OpsEnv): Promise<void> {
  const rows = await dbQuery<{
    id: string;
    visibility: string;
    active_url: string;
    primary_url: string;
    metadata_locked: boolean;
    offline_allowed: boolean;
    car_mode_allowed: boolean;
    hide_from_discovery: boolean;
  }>(
    env,
    `SELECT id, visibility, active_url, primary_url, metadata_locked,
            offline_allowed, car_mode_allowed, hide_from_discovery
     FROM ops.content_catalog_index
     WHERE visibility != 'public'
        OR active_url != primary_url
        OR metadata_locked = TRUE
        OR offline_allowed = FALSE
        OR car_mode_allowed = FALSE
        OR hide_from_discovery = TRUE`
  );

  const overrides: Record<
    string,
    {
      visibility: string;
      url?: string;
      metaLocked?: boolean;
      offline?: boolean;
      carMode?: boolean;
      noDiscovery?: boolean;
    }
  > = {};

  const mirrorMap: Record<string, string> = {};

  for (const r of rows) {
    overrides[r.id] = {
      visibility: r.visibility,
      ...(r.active_url !== r.primary_url ? { url: r.active_url } : {}),
      ...(asBool(r.metadata_locked) ? { metaLocked: true } : {}),
      ...(!asBool(r.offline_allowed) ? { offline: false } : {}),
      ...(!asBool(r.car_mode_allowed) ? { carMode: false } : {}),
      ...(asBool(r.hide_from_discovery) ? { noDiscovery: true } : {}),
    };
    if (r.active_url !== r.primary_url && r.visibility === "public") {
      mirrorMap[r.id] = r.active_url;
    }
  }

  await env.OPS_KV.put(KV_CONTENT_OVERRIDES_KEY, JSON.stringify(overrides));

  const current =
    (await env.OPS_KV.get<GlobalControlState>(KV_GLOBAL_STATE_KEY, "json")) ??
    DEFAULT_GLOBAL_STATE;
  current.storageOverrides = mirrorMap;
  current.updatedAt = Date.now();
  await env.OPS_KV.put(KV_GLOBAL_STATE_KEY, JSON.stringify(current));
}

export async function syncLiveRadioToKv(env: OpsEnv): Promise<void> {
  const rows = await dbQuery(
    env,
    `SELECT id, slug, name, stream_url, backup_stream_url, playlist_id,
            now_playing_label, is_live::int AS is_live, sort_order, updated_at
     FROM ops.live_radio_channels
     ORDER BY sort_order ASC, name ASC`
  );

  await env.OPS_KV.put(KV_LIVE_RADIO_KEY, JSON.stringify(rows));
}

export async function syncBannedHashesToKv(env: OpsEnv): Promise<void> {
  const rows = await dbQuery<{ sha256: string }>(
    env,
    `SELECT sha256 FROM ops.banned_hashes`
  );

  await env.OPS_KV.put(
    KV_BANNED_HASHES_KEY,
    JSON.stringify(rows.map((r) => r.sha256))
  );
}

export async function patchMainCatalogVisibility(
  env: OpsEnv,
  entityType: ContentRow["entity_type"],
  id: string,
  patch: Record<string, unknown>
): Promise<void> {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return;
  const tableMap: Record<ContentRow["entity_type"], string> = {
    audio: "tracks",
    video: "tracks",
    clip: "clips",
    book: "books",
  };
  const base = env.SUPABASE_URL.replace(/\/+$/, "");
  await fetch(
    `${base}/rest/v1/${tableMap[entityType]}?id=eq.${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      headers: {
        apikey: env.SUPABASE_SERVICE_ROLE_KEY,
        Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
        "Content-Type": "application/json",
        Prefer: "return=minimal",
      },
      body: JSON.stringify(patch),
    }
  ).catch(() => undefined);
}

export async function purgeMediaUrls(
  env: OpsEnv,
  urls: (string | null | undefined)[]
): Promise<void> {
  const clean = Array.from(
    new Set(
      urls.filter((u): u is string => Boolean(u && u.startsWith("http")))
    )
  );
  if (clean.length === 0) return;
  await env.OPS_QUEUE.send({ type: "purge_cdn_urls", urls: clean });
}
