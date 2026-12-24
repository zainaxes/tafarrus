import { Client, types, type QueryResultRow } from "pg";
import type { OpsEnv } from "../env";

// Parse PostgreSQL BIGINT (OID 20) and NUMERIC (OID 1700) into JS numbers.
// Safe for epoch-ms timestamps, counts, weights, and multi-PB byte sizes.
types.setTypeParser(20, (val: string) => Number(val));
types.setTypeParser(1700, (val: string) => Number(val));

export interface DbExecutor {
  query<T extends QueryResultRow = Record<string, unknown>>(
    text: string,
    params?: unknown[]
  ): Promise<T[]>;
  one<T extends QueryResultRow = Record<string, unknown>>(
    text: string,
    params?: unknown[]
  ): Promise<T | null>;
  exec(text: string, params?: unknown[]): Promise<number>;
}

function makeExecutor(client: Client): DbExecutor {
  return {
    async query<T extends QueryResultRow = Record<string, unknown>>(
      text: string,
      params: unknown[] = []
    ): Promise<T[]> {
      const res = await client.query<T>(text, params);
      return res.rows;
    },
    async one<T extends QueryResultRow = Record<string, unknown>>(
      text: string,
      params: unknown[] = []
    ): Promise<T | null> {
      const res = await client.query<T>(text, params);
      return res.rows[0] ?? null;
    },
    async exec(text: string, params: unknown[] = []): Promise<number> {
      const res = await client.query(text, params);
      return res.rowCount ?? 0;
    },
  };
}

/**
 * Opens a short-lived `pg` Client per operation against Cloudflare Hyperdrive
 * (`env.YUGABYTE_HD`), which manages the warm TLS pool to YugabyteDB Aeon.
 * Always closes cleanly on return or error.
 */
export async function withDb<T>(
  env: OpsEnv,
  fn: (db: DbExecutor, client: Client) => Promise<T>,
  statementTimeoutMs = 10_000
): Promise<T> {
  if (!env.YUGABYTE_HD?.connectionString) {
    throw new Error("YUGABYTE_HD Hyperdrive binding is not configured.");
  }
  const client = new Client({
    connectionString: env.YUGABYTE_HD.connectionString,
    statement_timeout: statementTimeoutMs,
  });
  await client.connect();
  try {
    return await fn(makeExecutor(client), client);
  } finally {
    await client.end().catch(() => undefined);
  }
}

export async function dbQuery<T extends QueryResultRow = Record<string, unknown>>(
  env: OpsEnv,
  text: string,
  params: unknown[] = []
): Promise<T[]> {
  return withDb(env, (db) => db.query<T>(text, params));
}

export async function dbOne<T extends QueryResultRow = Record<string, unknown>>(
  env: OpsEnv,
  text: string,
  params: unknown[] = []
): Promise<T | null> {
  return withDb(env, (db) => db.one<T>(text, params));
}

export async function dbExec(
  env: OpsEnv,
  text: string,
  params: unknown[] = []
): Promise<number> {
  return withDb(env, (db) => db.exec(text, params));
}

export async function dbTx<T>(
  env: OpsEnv,
  fn: (tx: DbExecutor) => Promise<T>
): Promise<T> {
  return withDb(env, async (db, client) => {
    await client.query("BEGIN");
    try {
      const result = await fn(db);
      await client.query("COMMIT");
      return result;
    } catch (err) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw err;
    }
  });
}

/**
 * Safely read a JSONB column that `pg` returns already parsed (or string if legacy).
 */
export function asJsonRecord(raw: unknown): Record<string, unknown> {
  if (!raw) return {};
  if (typeof raw === "object" && !Array.isArray(raw)) {
    return raw as Record<string, unknown>;
  }
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : {};
    } catch {
      return {};
    }
  }
  return {};
}

export function asStringArray(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map((v) => String(v).trim()).filter(Boolean);
  }
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed)
        ? parsed.map((v) => String(v).trim()).filter(Boolean)
        : [];
    } catch {
      return [];
    }
  }
  return [];
}

/**
 * Serialize a value for Postgres JSONB columns (always returns string or null).
 */
export function toJsonbParam(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  return typeof value === "string" ? value : JSON.stringify(value);
}

/**
 * Normalize a DB boolean or 0/1 integer flag into JS boolean.
 */
export function asBool(value: unknown): boolean {
  return value === true || value === 1 || value === "1" || value === "t";
}
