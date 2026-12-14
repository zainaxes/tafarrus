#!/usr/bin/env bun
/**
 * Tafarrus DB-to-R2 Backup Restore Consistency Verifier (Read-Only CLI)
 *
 * Samples or scans R2-backed media/cover URLs stored in Supabase PostgreSQL
 * (`tracks`, `books`, `reciters`), issues batched HTTP HEAD requests against
 * R2, and outputs `{ totalChecked, healthyCount, orphanPointers }`.
 *
 * Exits 0 when `orphanPointers.length === 0`, non-zero otherwise.
 *
 * Required environment variables (NEVER hardcoded):
 *   SUPABASE_URL
 *   SUPABASE_SERVICE_ROLE_KEY
 *   R2_PUBLIC_BASE_URL
 *
 * Optional CLI flags:
 *   --sample <number>       Max pointers to check (default: 200; 0 = full scan)
 *   --concurrency <number>  Parallel HEAD requests (default: 12)
 *   --timeout-ms <number>   Per-HEAD timeout in ms (default: 8000)
 *   --json                  Print raw JSON summary only
 */

interface PointerRecord {
  table: 'tracks' | 'books' | 'reciters';
  rowId: string;
  column: string;
  url: string;
}

interface OrphanPointer extends PointerRecord {
  status: number | 'NETWORK_ERROR';
  detail: string;
}

interface ConsistencyReport {
  totalChecked: number;
  healthyCount: number;
  orphanPointers: OrphanPointer[];
}

function parseArgInt(args: string[], flag: string, fallback: number): number {
  const idx = args.indexOf(flag);
  if (idx < 0 || idx + 1 >= args.length) return fallback;
  const parsed = Number.parseInt(args[idx + 1], 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

function normalizeOrigin(rawUrl: string): string {
  return rawUrl.trim().replace(/\/+$/, '');
}

function isR2Pointer(urlStr: string, r2BaseUrl: string): boolean {
  const clean = urlStr.trim();
  if (!clean) return false;
  if (clean.startsWith(r2BaseUrl)) return true;
  try {
    const parsed = new URL(clean);
    const r2Host = new URL(r2BaseUrl).hostname.toLowerCase();
    const host = parsed.hostname.toLowerCase();
    return (
      host === r2Host ||
      host.endsWith('.r2.dev') ||
      host === 'cdn.tafarrus.com' ||
      host === 'media.tafarrus.com'
    );
  } catch {
    return false;
  }
}

async function fetchSupabaseBatch<T>(
  supabaseUrl: string,
  serviceRoleKey: string,
  table: string,
  selectCols: string,
  limit: number,
  cursorId?: string
): Promise<T[]> {
  const params = new URLSearchParams();
  params.set('select', selectCols);
  params.set('order', 'id.asc');
  params.set('limit', String(limit));
  if (cursorId) {
    params.set('id', `gt.${cursorId}`);
  }

  const endpoint = `${supabaseUrl}/rest/v1/${table}?${params.toString()}`;
  const res = await fetch(endpoint, {
    method: 'GET',
    headers: {
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`,
      Accept: 'application/json',
    },
  });

  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    throw new Error(
      `Supabase read failed on ${table} (HTTP ${res.status}): ${errBody.slice(0, 200)}`
    );
  }

  const rows = (await res.json()) as unknown;
  return Array.isArray(rows) ? (rows as T[]) : [];
}

async function collectR2Pointers(
  supabaseUrl: string,
  serviceRoleKey: string,
  r2BaseUrl: string,
  sampleLimit: number
): Promise<PointerRecord[]> {
  const pointers: PointerRecord[] = [];
  const seenUrls = new Set<string>();

  const tableSpecs: Array<{
    table: 'tracks' | 'books' | 'reciters';
    columns: string[];
  }> = [
    {
      table: 'tracks',
      columns: ['audio_64k_url', 'audio_320k_url', 'cover_url', 'video_480p_url', 'video_720p_url'],
    },
    {
      table: 'books',
      columns: ['cover_url', 'pdf_url'],
    },
    {
      table: 'reciters',
      columns: ['avatar_url'],
    },
  ];

  const pageSize = 500;

  for (const spec of tableSpecs) {
    let cursorId: string | undefined;
    while (true) {
      if (sampleLimit > 0 && pointers.length >= sampleLimit) {
        return pointers.slice(0, sampleLimit);
      }

      const rows = await fetchSupabaseBatch<Record<string, unknown>>(
        supabaseUrl,
        serviceRoleKey,
        spec.table,
        ['id', ...spec.columns].join(','),
        pageSize,
        cursorId
      );

      if (rows.length === 0) break;

      for (const row of rows) {
        const rowId = String(row.id || '');
        cursorId = rowId;
        for (const col of spec.columns) {
          const val = typeof row[col] === 'string' ? row[col].trim() : '';
          if (!val || !isR2Pointer(val, r2BaseUrl)) continue;
          if (seenUrls.has(val)) continue;
          seenUrls.add(val);
          pointers.push({
            table: spec.table,
            rowId,
            column: col,
            url: val,
          });
          if (sampleLimit > 0 && pointers.length >= sampleLimit) {
            return pointers.slice(0, sampleLimit);
          }
        }
      }

      if (rows.length < pageSize) break;
    }
  }

  return pointers;
}

async function headCheckWithRetry(
  pointer: PointerRecord,
  timeoutMs: number
): Promise<OrphanPointer | null> {
  const maxAttempts = 2;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(pointer.url, {
        method: 'HEAD',
        redirect: 'follow',
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (res.ok || res.status === 206 || res.status === 304) {
        return null;
      }

      // Retry transient 429 / 5xx once
      if ((res.status === 429 || res.status >= 500) && attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 350 * attempt));
        continue;
      }

      return {
        ...pointer,
        status: res.status,
        detail: `HTTP ${res.status} ${res.statusText || ''}`.trim(),
      };
    } catch (err: unknown) {
      clearTimeout(timer);
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 350 * attempt));
        continue;
      }
      const msg = err instanceof Error ? err.message : String(err);
      return {
        ...pointer,
        status: 'NETWORK_ERROR',
        detail: msg.slice(0, 180),
      };
    }
  }

  return null;
}

async function runBatchedHeadChecks(
  pointers: PointerRecord[],
  concurrency: number,
  timeoutMs: number
): Promise<ConsistencyReport> {
  const orphanPointers: OrphanPointer[] = [];
  let cursor = 0;

  async function worker() {
    while (cursor < pointers.length) {
      const idx = cursor++;
      const pointer = pointers[idx];
      const orphan = await headCheckWithRetry(pointer, timeoutMs);
      if (orphan) {
        orphanPointers.push(orphan);
      }
    }
  }

  const workerCount = Math.max(1, Math.min(concurrency, pointers.length || 1));
  await Promise.all(Array.from({ length: workerCount }, () => worker()));

  return {
    totalChecked: pointers.length,
    healthyCount: pointers.length - orphanPointers.length,
    orphanPointers,
  };
}

async function main() {
  const args = process.argv.slice(2);
  const jsonOnly = args.includes('--json');
  const sampleLimit = parseArgInt(args, '--sample', 200);
  const concurrency = Math.max(1, Math.min(32, parseArgInt(args, '--concurrency', 12)));
  const timeoutMs = Math.max(1000, parseArgInt(args, '--timeout-ms', 8000));

  const supabaseUrl = normalizeOrigin(process.env.SUPABASE_URL || '');
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const r2BaseUrl = normalizeOrigin(process.env.R2_PUBLIC_BASE_URL || '');

  const missing: string[] = [];
  if (!supabaseUrl) missing.push('SUPABASE_URL');
  if (!serviceRoleKey) missing.push('SUPABASE_SERVICE_ROLE_KEY');
  if (!r2BaseUrl) missing.push('R2_PUBLIC_BASE_URL');

  if (missing.length > 0) {
    console.error(
      `Missing required environment variable(s): ${missing.join(', ')}.\n` +
        'Provide them via environment variables (never hardcoded), e.g.:\n' +
        '  SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... R2_PUBLIC_BASE_URL=... bun run scripts/verify-db-r2-consistency.ts --sample 200'
    );
    process.exit(2);
  }

  const pointers = await collectR2Pointers(supabaseUrl, serviceRoleKey, r2BaseUrl, sampleLimit);
  const report = await runBatchedHeadChecks(pointers, concurrency, timeoutMs);

  if (jsonOnly) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log('\nTafarrus DB-to-R2 Consistency Report');
    console.log(JSON.stringify(report, null, 2));
  }

  if (report.orphanPointers.length > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('[verify-db-r2-consistency] Fatal error:', err instanceof Error ? err.message : err);
  process.exit(1);
});
