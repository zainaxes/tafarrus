import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  handleTadabburWorkerRequest,
  type D1DatabaseLike,
  type D1PreparedStatementLike,
  type TadabburWorkerEnv,
} from '../src/worker/tadabbur/index';
import { compileQuranCorePacks } from './quran/compileQuranCorePacks';
import { compileQariAudioSegments } from './quran/compileQariAudioSegments';

const ROOT_DIR = path.resolve(__dirname, '..');
const MIGRATIONS = [
  'migrations/0001_tadabbur_d1.sql',
  'migrations/0002_tadabbur_seeds.sql',
  'migrations/tadabbur_names_v1.sql',
  'migrations/d1_hadith_i18n_migration.sql',
].map((rel) => ({
  rel,
  sql: fs.readFileSync(path.join(ROOT_DIR, rel), 'utf8'),
}));

function createSqliteD1Adapter(sqlite: DatabaseSync): D1DatabaseLike {
  return {
    prepare(query: string): D1PreparedStatementLike {
      let bound: unknown[] = [];
      const stmtApi: D1PreparedStatementLike = {
        bind(...values: unknown[]) {
          bound = values;
          return stmtApi;
        },
        async first<T = Record<string, unknown>>(column?: string): Promise<T | null> {
          const stmt = sqlite.prepare(query);
          const row = stmt.get(...(bound as never[])) as Record<string, unknown> | undefined;
          if (!row) return null;
          if (column) return (row[column] as T) ?? null;
          return row as T;
        },
        async all<T = Record<string, unknown>>() {
          const stmt = sqlite.prepare(query);
          const rows = stmt.all(...(bound as never[])) as T[];
          return { results: rows, success: true };
        },
        async run() {
          const stmt = sqlite.prepare(query);
          const info = stmt.run(...(bound as never[]));
          return {
            results: [],
            success: true,
            meta: {
              changes: Number(info.changes ?? 0),
              last_row_id: Number(info.lastInsertRowid ?? 0),
            },
          };
        },
      };
      return stmtApi;
    },
  };
}

function createMigratedDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON;');
  for (const mig of MIGRATIONS) {
    db.exec(mig.sql);
  }
  return db;
}

test('All 4 base D1 migrations are idempotent and preserve live hadith_books counts on re-run', () => {
  const db = createMigratedDb();

  // Verify sahih-muslim seed no longer carries the copy-pasted 7563 count
  const muslimBefore = db
    .prepare(`SELECT total_hadiths, is_published FROM hadith_books WHERE slug = 'sahih-muslim'`)
    .get() as { total_hadiths: number; is_published: number };
  assert.equal(muslimBefore.total_hadiths, 0);
  assert.equal(muslimBefore.is_published, 0);

  // Simulate published ingestion count on sahih-muslim, then re-apply all 4 migrations
  db.prepare(`UPDATE hadith_books SET total_hadiths = 7453, is_published = 1 WHERE slug = 'sahih-muslim'`).run();
  for (const mig of MIGRATIONS) {
    db.exec(mig.sql);
  }

  const muslimAfter = db
    .prepare(`SELECT total_hadiths, is_published FROM hadith_books WHERE slug = 'sahih-muslim'`)
    .get() as { total_hadiths: number; is_published: number };
  assert.equal(muslimAfter.total_hadiths, 7453);
  assert.equal(muslimAfter.is_published, 1);

  db.close();
});

test('Worker routes /api/tadabbur/names/* to handleTadabburNamesRequest with strict CORS (not 404)', async () => {
  const db = createMigratedDb();
  db.prepare(
    `INSERT INTO names_entries (
      id, gender, arabic, arabic_norm, urdu, english, phonetic,
      meaning_en, meaning_ur, first_letter_en, first_letter_ur,
      tier, role_tag, origin, is_quranic, darul_ifta_verified
    ) VALUES (
      'name-1', 'boy', 'مُحَمَّد', 'محمد', 'محمد', 'Muhammad', 'Mu-ham-mad',
      'Praised one', 'تعریف کیا گیا', 'M', 'م',
      'anbiya', 'none', 'arabic', 1, 1
    )`
  ).run();

  const env: TadabburWorkerEnv = {
    TADABBUR_DB: createSqliteD1Adapter(db),
    TADABBUR_ALLOWED_ORIGINS: 'https://tafarrus.com,https://www.tafarrus.com',
  };

  // Search endpoint
  const searchReq = new Request('https://tafarrus.com/api/tadabbur/names/search?q=Muhammad&gender=boy', {
    method: 'GET',
    headers: { Origin: 'https://tafarrus.com' },
  });
  const searchRes = await handleTadabburWorkerRequest(searchReq, env);
  assert.ok(searchRes);
  assert.equal(searchRes.status, 200);
  assert.equal(searchRes.headers.get('Access-Control-Allow-Origin'), 'https://tafarrus.com');
  assert.equal(searchRes.headers.get('Vary'), 'Origin');
  const searchBody = (await searchRes.json()) as { items: Array<{ id: string; english: string }> };
  assert.equal(searchBody.items.length, 1);
  assert.equal(searchBody.items[0].english, 'Muhammad');

  // By-letter endpoint
  const letterReq = new Request('https://tafarrus.com/api/tadabbur/names/by-letter?letter=M&script=en', {
    method: 'GET',
    headers: { Origin: 'https://tafarrus.com' },
  });
  const letterRes = await handleTadabburWorkerRequest(letterReq, env);
  assert.ok(letterRes);
  assert.equal(letterRes.status, 200);

  // By-tier endpoint with untrusted origin -> no wildcard CORS
  const tierReq = new Request('https://tafarrus.com/api/tadabbur/names/by-tier?tier=anbiya', {
    method: 'GET',
    headers: { Origin: 'https://evil.example.com' },
  });
  const tierRes = await handleTadabburWorkerRequest(tierReq, env);
  assert.ok(tierRes);
  assert.equal(tierRes.status, 200);
  assert.equal(tierRes.headers.get('Access-Control-Allow-Origin'), null);

  db.close();
});

test('GET /api/tadabbur/masail/books aligns r2_manifest_url and volume PDF URLs with sync_masail_to_r2.py', async () => {
  const db = createMigratedDb();
  db.prepare(
    `INSERT INTO masail_books (
      slug, title_en, language, madhab, book_priority, total_volumes, volumes_manifest_json, is_verified
    ) VALUES (
      'bahar-e-shariat-en',
      'Bahar-e-Shariat (English)',
      'en',
      'hanafi',
      1,
      1,
      '[{"volume":1,"r2_key":"tadabbur/books/bahar-e-shariat-en/vol_01.pdf","total_pdf_pages":412}]',
      1
    )`
  ).run();

  const env: TadabburWorkerEnv = {
    TADABBUR_DB: createSqliteD1Adapter(db),
    R2_PUBLIC_BASE_URL: 'https://cdn.tafarrus.com/',
    TADABBUR_ALLOWED_ORIGINS: 'https://tafarrus.com',
  };

  const res = await handleTadabburWorkerRequest(
    new Request('https://tafarrus.com/api/tadabbur/masail/books', {
      method: 'GET',
      headers: { Origin: 'https://tafarrus.com' },
    }),
    env
  );
  assert.ok(res);
  assert.equal(res.status, 200);
  const body = (await res.json()) as {
    books: Array<{
      r2_manifest_url: string;
      volumes_manifest: Array<{ r2_url?: string; total_pages?: number }>;
    }>;
  };
  assert.equal(body.books.length, 1);
  assert.equal(body.books[0].r2_manifest_url, 'https://cdn.tafarrus.com/tadabbur/books/r2_books_manifest.json');
  assert.equal(
    body.books[0].volumes_manifest[0].r2_url,
    'https://cdn.tafarrus.com/tadabbur/books/bahar-e-shariat-en/vol_01.pdf'
  );
  assert.equal(body.books[0].volumes_manifest[0].total_pages, 412);

  db.close();
});

test('GET /api/tadabbur/hadith/book/:slug/chapter/:id sorts fractional and suffixed sub-hadiths numerically', async () => {
  const db = createMigratedDb();
  db.prepare(
    `INSERT INTO hadith_chapters (id, book_slug, chapter_number, title_en, hadith_count)
     VALUES ('sahih-muslim-ch-1', 'sahih-muslim', 1, 'Faith', 7)`
  ).run();

  const insertEntry = db.prepare(
    `INSERT INTO hadith_entries (
      id, book_slug, chapter_id, hadith_number, hadith_number_int,
      text_arabic, text_english, verification_status, updated_at
    ) VALUES (?, 'sahih-muslim', 'sahih-muslim-ch-1', ?, ?, 'نص عربي', 'English text', 'published', 1730000000)`
  );
  for (const [num, numInt] of [
    ['93.11', 93],
    ['93.02', 93],
    ['93.1', 93],
    ['93', 93],
    ['93.09', 93],
    ['93.01', 93],
    ['12b', 12],
    ['12', 12],
    ['12a', 12],
  ] as const) {
    insertEntry.run(`sahih-muslim:${num}`, num, numInt);
  }

  const env: TadabburWorkerEnv = {
    TADABBUR_DB: createSqliteD1Adapter(db),
    TADABBUR_ALLOWED_ORIGINS: 'https://tafarrus.com',
  };

  const res = await handleTadabburWorkerRequest(
    new Request('https://tafarrus.com/api/tadabbur/hadith/book/sahih-muslim/chapter/sahih-muslim-ch-1?limit=25', {
      method: 'GET',
      headers: { Origin: 'https://tafarrus.com' },
    }),
    env
  );
  assert.ok(res);
  assert.equal(res.status, 200);
  const body = (await res.json()) as { results: Array<{ hadith_number: string }> };
  assert.deepEqual(
    body.results.map((r) => r.hadith_number),
    ['12', '12a', '12b', '93', '93.01', '93.02', '93.09', '93.1', '93.11']
  );

  db.close();
});

test('Quran core and audio compilers fail loudly in strict-verified mode when raw QUL sources are absent', () => {
  assert.throws(
    () =>
      compileQuranCorePacks({
        requireVerifiedSources: true,
        qulIndopakWbwPath: '/tmp/nonexistent-qul-wbw.json',
        qulLayout15LinePath: '/tmp/nonexistent-qul-layout.json',
        silent: true,
      }),
    /Strict verified mode enabled, refusing to emit 'fixture_test' packs/
  );

  assert.throws(
    () =>
      compileQariAudioSegments({
        allowFixtureFallback: false,
        rawAudioDir: '/tmp/nonexistent-qul-audio-dir',
        surahNumbers: [1],
        silent: true,
      }),
    /Strict verified mode enabled, refusing to emit 'fixture_test' timings/
  );
});
