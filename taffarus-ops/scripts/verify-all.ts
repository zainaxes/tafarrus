/**
 * End-to-end static + live verification script for Taffarus Ops (YugabyteDB-only).
 *
 * Run: bun run scripts/verify-all.ts
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

const OPS_ROOT = resolve(import.meta.dir, "..");
const API_BASE =
  process.env.OPS_API_URL ?? "https://taffarus-ops-api.info-zainaxes.workers.dev";
const WEB_BASE =
  process.env.OPS_WEB_URL ?? "https://taffarus-ops-web.info-zainaxes.workers.dev";

let failures = 0;

function pass(msg: string) {
  console.log(`PASS  ${msg}`);
}
function fail(msg: string) {
  failures++;
  console.error(`FAIL  ${msg}`);
}

function walkFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    if (["node_modules", "dist", ".wrangler", "scripts"].includes(entry)) continue;
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) out.push(...walkFiles(full));
    else if (/\.(ts|tsx|jsonc|json|sql)$/.test(entry) && entry !== "worker-configuration.d.ts") {
      out.push(full);
    }
  }
  return out;
}

async function checkHttp(label: string, url: string, expected: number, method = "GET") {
  try {
    const res = await fetch(url, { method });
    if (res.status === expected) {
      pass(`${label} -> ${res.status}`);
    } else {
      fail(`${label} -> expected ${expected}, got ${res.status}`);
    }
    return res;
  } catch (err) {
    fail(`${label} -> network error: ${err instanceof Error ? err.message : String(err)}`);
    return null;
  }
}

async function main() {
  // 1. Zero D1 / PhaseSlot / REPLACE_AFTER_CREATE checks
  const files = walkFiles(OPS_ROOT);
  const d1Hits: string[] = [];
  const slotHits: string[] = [];
  const placeholderHits: string[] = [];

  for (const file of files) {
    const text = readFileSync(file, "utf8");
    const rel = file.replace(OPS_ROOT, "").replace(/\\/g, "/");
    if (/\bOPS_DB\b|"d1_databases"|D1Database|D1PreparedStatement/.test(text)) {
      d1Hits.push(rel);
    }
    if (/\bPhaseSlot\b/.test(text)) slotHits.push(rel);
    if (/REPLACE_AFTER_/.test(text)) placeholderHits.push(rel);
  }

  if (d1Hits.length === 0) pass("Zero D1 references across taffarus-ops");
  else fail(`D1 references remain in: ${d1Hits.join(", ")}`);

  if (slotHits.length === 0) pass("Zero PhaseSlot placeholders across taffarus-ops");
  else fail(`PhaseSlot found in: ${slotHits.join(", ")}`);

  if (placeholderHits.length === 0) pass("Zero REPLACE_AFTER_* placeholders");
  else fail(`Placeholders found in: ${placeholderHits.join(", ")}`);

  // 2. Public edge endpoints (200 + Cache-Control)
  for (const p of [
    "/v1/edge/state",
    "/v1/edge/radio",
    "/v1/edge/tadabbur/hotfixes",
    "/v1/edge/badges",
    "/v1/edge/discovery",
    "/v1/edge/broadcasts",
  ]) {
    const res = await checkHttp(`EDGE ${p}`, `${API_BASE}${p}`, 200);
    if (res && !res.headers.get("Cache-Control")?.includes("max-age")) {
      fail(`EDGE ${p} missing Cache-Control max-age`);
    }
  }

  // 3. Protected admin & internal endpoints reject unauthenticated calls with 401
  for (const p of [
    "/v1/ops/health",
    "/v1/ops/overview",
    "/v1/ops/analytics",
    "/v1/ops/users",
    "/v1/ops/reports",
    "/v1/ops/appeals",
    "/v1/ops/content",
    "/v1/ops/tadabbur",
    "/v1/ops/creators",
    "/v1/ops/discovery",
    "/v1/ops/system",
    "/v1/ops/storage/r2",
    "/v1/ops/storage/ia",
    "/v1/ops/storage/jobs",
  ]) {
    await checkHttp(`OPS  ${p} (no JWT)`, `${API_BASE}${p}`, 401);
  }
  await checkHttp("INT  /v1/internal/sync (no secret)", `${API_BASE}/v1/internal/sync`, 401, "POST");
  await checkHttp("PUB  /v1/public/notices (no JWT)", `${API_BASE}/v1/public/notices`, 401);

  // 4. Web SPA routes (200)
  for (const p of [
    "/",
    "/analytics",
    "/users",
    "/reports",
    "/appeals",
    "/content",
    "/tadabbur",
    "/creators",
    "/discovery",
    "/system",
    "/storage/r2",
    "/storage/ia",
  ]) {
    await checkHttp(`WEB  ${p}`, `${WEB_BASE}${p}`, 200);
  }

  console.log(`\nSummary: ${failures === 0 ? "ALL PASSED" : `${failures} FAILED`}`);
  if (failures > 0) process.exit(1);
}

main();
