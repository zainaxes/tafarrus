/**
 * Idempotent virtual-clip backfill script for YugabyteDB Aeon (`public.clips`).
 * Slices every verified non-live track in `public.public_verified_tracks` into
 * deterministic ~45s virtual parts using `shared/virtualClipsEngine.js` (zero FFmpeg).
 *
 * Usage:
 *   $env:AEON_CLIENT_MODULE = '<path>/aeon_conn.mjs'
 *   node scripts/backfill-clips-aeon.mjs
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { sliceTrackIntoVirtualClips } from '../shared/virtualClipsEngine.js';

function clipKeyToUuid(clipKey) {
  const md5 = crypto.createHash('md5').update(String(clipKey)).digest('hex');
  return `${md5.slice(0, 8)}-${md5.slice(8, 12)}-5${md5.slice(13, 16)}-a${md5.slice(17, 20)}-${md5.slice(20, 32)}`;
}

function computeQualityScore(row) {
  const retention = Math.max(0, Math.min(100, Number(row.avg_retention_pct) || 0));
  const views = Math.max(1, Number(row.views_count) || 0);
  const saves = Math.max(0, Number(row.saves_count) || 0);
  const shares = Math.max(0, Number(row.shares_count) || 0);
  const saveRate = Math.min(1, saves / views);
  const shareRate = Math.min(1, shares / views);
  if (views <= 1 && retention === 0 && saves === 0 && shares === 0) {
    // Deterministic baseline when a track has no telemetry yet
    return row.is_featured ? 48.0 : 38.0;
  }
  const completionRate = retention > 0 ? retention / 100 : 0.4;
  return Number((completionRate * 40 + saveRate * 30 + shareRate * 30).toFixed(4));
}

async function run() {
  const connModulePath = process.env.AEON_CLIENT_MODULE;
  if (!connModulePath || !fs.existsSync(connModulePath)) {
    throw new Error('Set AEON_CLIENT_MODULE to the Aeon connection helper module path.');
  }
  const mod = await import(pathToFileURL(connModulePath).href);
  const client = mod.createAeonClient({ statementTimeoutMs: 180000 });
  await client.connect();

  try {
    const existingRes = await client.query('SELECT count(*)::int AS cnt FROM public.clips');
    console.log('Existing public.clips rows before backfill:', existingRes.rows[0].cnt);

    const tracksRes = await client.query(`
      SELECT
        p.id,
        p.title,
        p.reciter_id,
        p.category_slug,
        p.audio_320k_url,
        p.audio_64k_url,
        p.video_url,
        p.media_type,
        p.duration_sec,
        p.is_featured,
        p.created_at,
        tr.language,
        tr.like_count,
        tr.comments_count,
        tr.views_count,
        tr.saves_count,
        tr.shares_count,
        tr.avg_retention_pct
      FROM public.public_verified_tracks p
      LEFT JOIN public.tracks tr ON tr.id = p.id
      WHERE p.is_live_stream = false
      ORDER BY p.created_at DESC
    `);

    const tracks = tracksRes.rows;
    console.log(`Found ${tracks.length} verified non-live tracks to slice into virtual clips.`);

    const BATCH_SIZE = 400;
    let totalGenerated = 0;
    let totalInserted = 0;
    const buffer = [];

    const flush = async () => {
      if (!buffer.length) return;
      const chunk = buffer.splice(0, buffer.length);
      const values = [];
      const placeholders = chunk.map((r, i) => {
        const b = i * 19;
        values.push(
          r.id,
          r.source_id,
          r.source_url,
          r.content_type,
          r.media_mode,
          r.title,
          r.part_number,
          r.total_parts,
          r.start_sec,
          r.end_sec,
          r.backdrop_type,
          r.backdrop_id,
          r.random_key,
          r.clip_uuid,
          r.creator_id,
          r.category_slug,
          r.language,
          r.duration_ms,
          r.global_quality_score
        );
        return `($${b + 1},$${b + 2},$${b + 3},$${b + 4},$${b + 5},$${b + 6},$${b + 7},$${b + 8},$${b + 9},$${b + 10},$${b + 11},$${b + 12},$${b + 13},$${b + 14},$${b + 15},$${b + 16},$${b + 17},$${b + 18},$${b + 19})`;
      });
      const res = await client.query(
        `INSERT INTO public.clips (
          id, source_id, source_url, content_type, media_mode, title,
          part_number, total_parts, start_sec, end_sec, backdrop_type, backdrop_id,
          random_key, clip_uuid, creator_id, category_slug, language, duration_ms, global_quality_score
        ) VALUES ${placeholders.join(',')}
        ON CONFLICT (source_id, part_number) DO UPDATE SET
          clip_uuid = EXCLUDED.clip_uuid,
          creator_id = EXCLUDED.creator_id,
          category_slug = EXCLUDED.category_slug,
          language = EXCLUDED.language,
          duration_ms = EXCLUDED.duration_ms,
          global_quality_score = EXCLUDED.global_quality_score,
          is_active = true`,
        values
      );
      totalInserted += res.rowCount || 0;
    };

    for (const track of tracks) {
      const parts = sliceTrackIntoVirtualClips(track, { randomSalt: 'taffarus-clips-v1' });
      const qScore = computeQualityScore(track);
      for (const p of parts) {
        buffer.push({
          ...p,
          clip_uuid: clipKeyToUuid(p.id),
          creator_id: track.reciter_id || null,
          category_slug: track.category_slug || p.content_type,
          language: track.language || null,
          duration_ms: Math.max(1000, Math.round((p.end_sec - p.start_sec) * 1000)),
          global_quality_score: qScore,
        });
        totalGenerated += 1;
        if (buffer.length >= BATCH_SIZE) {
          await flush();
          if (totalGenerated % 10000 === 0) {
            console.log(`Progress: ${totalGenerated} parts processed, ${totalInserted} rows upserted...`);
          }
        }
      }
    }
    await flush();

    const afterRes = await client.query(`
      SELECT count(*)::int AS total_clips,
             count(DISTINCT source_id)::int AS tracks,
             count(DISTINCT creator_id)::int AS creators,
             count(DISTINCT category_slug)::int AS cats
      FROM public.clips
      WHERE is_active = true
    `);
    console.log('Backfill complete:', { totalGenerated, totalInserted, dbStats: afterRes.rows[0] });
  } finally {
    await client.end();
  }
}

run().catch((err) => {
  console.error('Backfill failed:', err);
  process.exit(1);
});
