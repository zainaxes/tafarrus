/**
 * Mirrors the 3 QUL-verified Murattal Qari MP3 sets from Quran.com QDC CDN
 * directly into Cloudflare R2 (`tadabbur-storage/quran/audio/{qariSlug}/{001..114}.mp3`).
 *
 * Designed to run on a high-bandwidth cloud runner (GitHub Actions) with
 * zero local disk usage, idempotent HeadObject skips, and Content-Length verification.
 */

import { S3Client, HeadObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';

const BUCKET = process.env.TARGET_R2_BUCKET || 'tadabbur-storage';
const ENDPOINT = process.env.R2_ENDPOINT;
const ACCESS_KEY_ID = process.env.R2_ACCESS_KEY_ID;
const SECRET_ACCESS_KEY = process.env.R2_SECRET_ACCESS_KEY;
const ONLY_QARI = (process.env.ONLY_QARI || 'all').trim();
const CONCURRENCY = Math.max(1, Math.min(16, Number(process.env.CONCURRENCY || 8)));

if (!ENDPOINT || !ACCESS_KEY_ID || !SECRET_ACCESS_KEY) {
  throw new Error('Missing R2_ENDPOINT, R2_ACCESS_KEY_ID, or R2_SECRET_ACCESS_KEY');
}

const QARI_SOURCES = [
  { slug: 'mishary-alafasy', folder: 'mishari_al_afasy/murattal' },
  { slug: 'al-husary-murattal', folder: 'khalil_al_husary/murattal' },
  { slug: 'abdul-basit-murattal', folder: 'abdul_baset/murattal' },
];

const selected =
  ONLY_QARI === 'all'
    ? QARI_SOURCES
    : QARI_SOURCES.filter((q) => q.slug === ONLY_QARI);

if (selected.length === 0) {
  throw new Error(`Unknown ONLY_QARI='${ONLY_QARI}'`);
}

const s3 = new S3Client({
  region: 'auto',
  endpoint: ENDPOINT,
  credentials: { accessKeyId: ACCESS_KEY_ID, secretAccessKey: SECRET_ACCESS_KEY },
});

const tasks = [];
for (const q of selected) {
  for (let s = 1; s <= 114; s++) {
    const pad = String(s).padStart(3, '0');
    tasks.push({
      slug: q.slug,
      surah: s,
      key: `quran/audio/${q.slug}/${pad}.mp3`,
      url: `https://download.quranicaudio.com/qdc/${q.folder}/${s}.mp3`,
    });
  }
}

console.log(
  `[Qari R2 Mirror] Mirroring ${tasks.length} MP3s to bucket '${BUCKET}' (concurrency=${CONCURRENCY})`
);

let idx = 0;
let uploaded = 0;
let skipped = 0;
let totalBytes = 0;
const failed = [];
const startMs = Date.now();

async function headSize(key) {
  try {
    const res = await s3.send(new HeadObjectCommand({ Bucket: BUCKET, Key: key }));
    return res.ContentLength ?? null;
  } catch {
    return null;
  }
}

async function processOne(item) {
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const existing = await headSize(item.key);
      if (existing && existing > 10000) {
        skipped++;
        return;
      }

      const ac = new AbortController();
      const timer = setTimeout(() => ac.abort(), 180_000);
      let res;
      let buf;
      try {
        res = await fetch(item.url, { signal: ac.signal });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const ct = res.headers.get('content-type') || '';
        if (!ct.includes('audio') && !ct.includes('octet-stream')) {
          throw new Error(`Unexpected content-type: ${ct}`);
        }
        const expectedLen = Number(res.headers.get('content-length') || 0);
        buf = new Uint8Array(await res.arrayBuffer());
        if (buf.byteLength < 10000) {
          throw new Error(`Too small: ${buf.byteLength} B`);
        }
        if (expectedLen > 0 && buf.byteLength !== expectedLen) {
          throw new Error(`Length mismatch: got ${buf.byteLength}, expected ${expectedLen}`);
        }
      } finally {
        clearTimeout(timer);
      }

      await s3.send(
        new PutObjectCommand({
          Bucket: BUCKET,
          Key: item.key,
          Body: buf,
          ContentType: 'audio/mpeg',
          CacheControl: 'public, max-age=31536000, immutable',
        })
      );

      uploaded++;
      totalBytes += buf.byteLength;
      const done = uploaded + skipped;
      if (done % 25 === 0 || done === tasks.length) {
        const secs = ((Date.now() - startMs) / 1000).toFixed(1);
        const gb = (totalBytes / 1024 / 1024 / 1024).toFixed(2);
        console.log(
          `  [${secs}s] ${done}/${tasks.length} (uploaded=${uploaded}, skipped=${skipped}, ${gb} GB)`
        );
      }
      return;
    } catch (err) {
      if (attempt === 4) {
        const msg = err?.message || String(err);
        failed.push({ key: item.key, error: msg });
        console.error(`  FAIL ${item.key}: ${msg}`);
        return;
      }
      await new Promise((r) => setTimeout(r, 1000 * attempt));
    }
  }
}

async function worker() {
  while (idx < tasks.length) {
    const i = idx++;
    await processOne(tasks[i]);
  }
}

await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));

const secs = ((Date.now() - startMs) / 1000).toFixed(1);
const gb = (totalBytes / 1024 / 1024 / 1024).toFixed(3);
console.log(
  `[Qari R2 Mirror] DONE in ${secs}s | uploaded=${uploaded} | skipped=${skipped} | failed=${failed.length} | transferred=${gb} GB`
);

if (failed.length > 0) {
  console.error('Failed objects:', failed);
  process.exit(1);
}
