import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { Client } from 'pg';
import { createHash } from 'node:crypto';

export async function run(task) {
  let db;
  try {
    const env = process.env;
    if (env.AEON_CLIENT_MODULE) {
      // Existing local operator helper. Never copy its contents into the repository.
      const local = await import(pathToFileURL(env.AEON_CLIENT_MODULE).href);
      db = local.createAeonClient({ statementTimeoutMs: 180000 });
    } else {
      const url = new URL(env.AEON_DATABASE_URL);
      if (!['postgresql:', 'postgres:'].includes(url.protocol) || !url.hostname || !url.password) throw Error();
      db = new Client({
        host: url.hostname, port: Number(url.port || 5433), user: decodeURIComponent(url.username),
        password: decodeURIComponent(url.password), database: decodeURIComponent(url.pathname.slice(1)),
        ssl: { ca: readFileSync(env.AEON_CA_PATH, 'utf8'), rejectUnauthorized: true, servername: url.hostname },
        connectionTimeoutMillis: 20000, statement_timeout: 180000,
      });
    }
    if (!db.ssl || db.ssl.rejectUnauthorized !== true) throw Error();
    const fingerprint = createHash('sha256').update(db.host + ':' + db.port + '/' + db.database).digest('hex');
    if (fingerprint !== 'cf4845ce85137576dc98730969b419c6cb9a280a9acfa9562f9ef4be3ca7c736') throw Error('Target identity');
    await db.connect();
    const { rows: [result] } = await db.query(`SELECT to_regprocedure('public.taffarus_norm_text(text)') IS NOT NULL AS normalized,
      to_regclass('public.tracks') IS NOT NULL AND to_regclass('public.hadith_translations') IS NOT NULL
      AND to_regclass('public.books') IS NOT NULL AS catalog`);
    if (!result.normalized || !result.catalog) throw Error('Target identity');
    await task(db);
  } catch (error) {
    // Server errors may include row values or connection URLs. Fail closed.
    console.error('Stopped', /^[A-Z0-9_]{3,24}$/.test(error.code) ? error.code :
      /^(HTTP \d{3}|Target identity)$/.test(error.message) ? error.message : error.name);
    process.exitCode = 1;
  } finally {
    await db?.end().catch(() => {});
  }
}
