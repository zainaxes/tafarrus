/**
 * Idempotent YugabyteDB + Cloudflare Ops provisioning script (ZERO D1).
 *
 * Requires:
 *   CLOUDFLARE_ACCOUNT_ID=fb99e2fbf13d55a269716879d3f10730
 *   CLOUDFLARE_API_TOKEN=...
 * Optional (required to apply schema directly & seed admin_staff):
 *   YUGABYTE_DATABASE_URL=postgres://...
 *
 * Run: bun run scripts/provision-ops.ts
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Client } from "pg";

const OWNER_EMAIL = "info.zainaxes@gmail.com";
const OWNER_NAME = "Zain ul Abidin";

async function main() {
  const ybUrl = process.env.YUGABYTE_DATABASE_URL;
  if (!ybUrl) {
    console.log(
      "YUGABYTE_DATABASE_URL is not set. Apply migrations/0001_ops_schema.sql directly in YugabyteDB Aeon or pass YUGABYTE_DATABASE_URL to run it here."
    );
    return;
  }

  const schemaPath = resolve(
    import.meta.dir,
    "../apps/ops-api/migrations/0001_ops_schema.sql"
  );
  const sql = readFileSync(schemaPath, "utf8");

  const client = new Client({
    connectionString: ybUrl,
    ssl: { rejectUnauthorized: false },
  });
  await client.connect();
  try {
    console.log("Applying migrations/0001_ops_schema.sql to YugabyteDB Aeon...");
    await client.query(sql);

    const now = Date.now();
    await client.query(
      `INSERT INTO ops.admin_staff (id, email, display_name, role, is_active, created_at, updated_at)
       VALUES ('staff_owner', $1, $2, 'super_admin', TRUE, $3, $3)
       ON CONFLICT (email) DO UPDATE SET role = 'super_admin', is_active = TRUE, updated_at = $3`,
      [OWNER_EMAIL, OWNER_NAME, now]
    );
    console.log(`Seeded super_admin (${OWNER_EMAIL}) into ops.admin_staff.`);
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error("Provision failed:", err);
  process.exit(1);
});
