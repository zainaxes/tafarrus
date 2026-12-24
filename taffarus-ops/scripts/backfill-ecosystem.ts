/**
 * Idempotent Ecosystem Backfill Script (YugabyteDB-only, zero D1).
 *
 * Imports existing catalog rows from Supabase (`public.tracks`, `public.clips`,
 * `public.books`) into `ops.content_catalog_index` and creator stubs into
 * `ops.creator_profiles_ops` inside YugabyteDB Aeon.
 *
 * Required env:
 *   YUGABYTE_DATABASE_URL=postgres://...
 *   SUPABASE_URL=https://...
 *   SUPABASE_SERVICE_ROLE_KEY=...
 *
 * Run: bun run scripts/backfill-ecosystem.ts
 */
import { Client } from "pg";

async function fetchSupabaseTable<T>(
  baseUrl: string,
  serviceKey: string,
  table: string,
  select: string,
  offset: number,
  limit = 500
): Promise<T[]> {
  const url = `${baseUrl}/rest/v1/${table}?select=${encodeURIComponent(select)}&order=created_at.asc&offset=${offset}&limit=${limit}`;
  const res = await fetch(url, {
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
    },
  });
  if (!res.ok) {
    console.warn(`Skipping ${table} (HTTP ${res.status})`);
    return [];
  }
  const rows = (await res.json()) as unknown;
  return Array.isArray(rows) ? (rows as T[]) : [];
}

async function main() {
  const ybUrl = process.env.YUGABYTE_DATABASE_URL;
  const supaUrl = (process.env.SUPABASE_URL ?? "").replace(/\/+$/, "");
  const supaKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";

  if (!ybUrl || !supaUrl || !supaKey) {
    console.log(
      "Set YUGABYTE_DATABASE_URL, SUPABASE_URL, and SUPABASE_SERVICE_ROLE_KEY to run backfill-ecosystem.ts."
    );
    return;
  }

  const client = new Client({
    connectionString: ybUrl,
    ssl: { rejectUnauthorized: false },
  });
  await client.connect();

  let tracksImported = 0;
  let clipsImported = 0;
  let booksImported = 0;
  const now = Date.now();

  try {
    // 1. public.tracks (audio / video)
    for (let offset = 0; ; offset += 500) {
      const rows = await fetchSupabaseTable<{
        id: string;
        title?: string;
        reciter_id?: string;
        audio_320k_url?: string;
        audio_64k_url?: string;
        video_720p_url?: string;
        video_480p_url?: string;
      }>(
        supaUrl,
        supaKey,
        "tracks",
        "id,title,reciter_id,audio_320k_url,audio_64k_url,video_720p_url,video_480p_url",
        offset
      );
      if (rows.length === 0) break;

      for (const r of rows) {
        const primaryUrl =
          r.audio_320k_url ||
          r.audio_64k_url ||
          r.video_720p_url ||
          r.video_480p_url;
        if (!primaryUrl) continue;
        const entityType = r.audio_320k_url || r.audio_64k_url ? "audio" : "video";
        const provider = primaryUrl.includes("archive.org") ? "ia" : "r2";
        await client.query(
          `INSERT INTO ops.content_catalog_index (
            id, entity_type, title, creator_id, storage_provider,
            primary_url, active_url, visibility, created_at, updated_at
          ) VALUES ($1, $2, $3, $4, $5, $6, $6, 'public', $7, $7)
          ON CONFLICT (id) DO NOTHING`,
          [
            String(r.id),
            entityType,
            String(r.title ?? r.id).slice(0, 240),
            String(r.reciter_id ?? "system"),
            provider,
            primaryUrl,
            now,
          ]
        );
        tracksImported++;
      }
      if (rows.length < 500) break;
    }

    // 2. public.clips
    for (let offset = 0; ; offset += 500) {
      const rows = await fetchSupabaseTable<{
        id: string;
        title?: string;
        creator_id?: string;
        media_url?: string;
        video_url?: string;
      }>(supaUrl, supaKey, "clips", "id,title,creator_id,media_url,video_url", offset);
      if (rows.length === 0) break;

      for (const r of rows) {
        const primaryUrl = r.video_url || r.media_url;
        if (!primaryUrl) continue;
        const provider = primaryUrl.includes("archive.org") ? "ia" : "r2";
        await client.query(
          `INSERT INTO ops.content_catalog_index (
            id, entity_type, title, creator_id, storage_provider,
            primary_url, active_url, visibility, created_at, updated_at
          ) VALUES ($1, 'clip', $2, $3, $4, $5, $5, 'public', $6, $6)
          ON CONFLICT (id) DO NOTHING`,
          [
            String(r.id),
            String(r.title ?? r.id).slice(0, 240),
            String(r.creator_id ?? "system"),
            provider,
            primaryUrl,
            now,
          ]
        );
        clipsImported++;
      }
      if (rows.length < 500) break;
    }

    // 3. public.books (verified real columns: id, title, author_id, pdf_url, epub_or_text_url, r2_hot_key)
    for (let offset = 0; ; offset += 500) {
      const rows = await fetchSupabaseTable<{
        id: string;
        title?: string;
        author_id?: string;
        pdf_url?: string;
        epub_or_text_url?: string;
        r2_hot_key?: string;
      }>(
        supaUrl,
        supaKey,
        "books",
        "id,title,author_id,pdf_url,epub_or_text_url,r2_hot_key",
        offset
      );
      if (rows.length === 0) break;

      for (const r of rows) {
        const primaryUrl = r.pdf_url || r.epub_or_text_url;
        if (!primaryUrl) continue;
        const provider = primaryUrl.includes("archive.org") ? "ia" : "r2";
        await client.query(
          `INSERT INTO ops.content_catalog_index (
            id, entity_type, title, creator_id, storage_provider,
            primary_url, active_url, r2_object_key, visibility, created_at, updated_at
          ) VALUES ($1, 'book', $2, $3, $4, $5, $5, $6, 'public', $7, $7)
          ON CONFLICT (id) DO NOTHING`,
          [
            String(r.id),
            String(r.title ?? r.id).slice(0, 240),
            String(r.author_id ?? "system").slice(0, 128),
            provider,
            primaryUrl,
            typeof r.r2_hot_key === "string" ? r.r2_hot_key : null,
            now,
          ]
        );
        booksImported++;
      }
      if (rows.length < 500) break;
    }

    // 4. public.reciters -> ops.creator_profiles_ops
    let creatorsImported = 0;
    for (let offset = 0; ; offset += 500) {
      const rows = await fetchSupabaseTable<{
        id: string;
        name?: string;
        slug?: string;
        verified_badge?: boolean;
        is_official?: boolean;
      }>(
        supaUrl,
        supaKey,
        "reciters",
        "id,name,slug,verified_badge,is_official",
        offset
      );
      if (rows.length === 0) break;
      for (const r of rows) {
        const tier = r.is_official ? "official" : r.verified_badge ? "scholar" : "creator";
        await client.query(
          `INSERT INTO ops.creator_profiles_ops (
            creator_id, channel_name, handle, badge_tier, created_at, updated_at
          ) VALUES ($1, $2, $3, $4, $5, $5)
          ON CONFLICT (creator_id) DO NOTHING`,
          [
            String(r.id),
            String(r.name ?? r.slug ?? r.id).slice(0, 120),
            String(r.slug ?? "").slice(0, 64),
            tier,
            now,
          ]
        );
        creatorsImported++;
      }
      if (rows.length < 500) break;
    }

    console.log(
      JSON.stringify({
        ok: true,
        tracksImported,
        clipsImported,
        booksImported,
        creatorsImported,
      })
    );
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error("Backfill failed:", err);
  process.exit(1);
});
