import type { OpsEnv } from "../env";

const PRIVATE_PREFIXES = ["reports/", "private/", "drafts/", "backups/"];
const IA_ID_PATTERN = /^[a-zA-Z0-9._-]{3,100}$/;

export function sanitizeR2Key(raw: string): string | null {
  const clean = raw.trim().replace(/^\/+/, "");
  if (!clean || clean.includes("..") || clean.includes("\\") || clean.includes("\0")) {
    return null;
  }
  return clean;
}

export function isValidIaIdentifier(identifier: string): boolean {
  return IA_ID_PATTERN.test(identifier.trim()) && !identifier.includes("..");
}

export function isPrivateR2Key(key: string): boolean {
  const clean = key.replace(/^\/+/, "").toLowerCase();
  return PRIVATE_PREFIXES.some((prefix) => clean.startsWith(prefix));
}

export function getR2PublicUrl(env: OpsEnv, key: string): string {
  const base = (env.R2_PUBLIC_BASE_URL || "https://taffarusmain.taffarus.com").replace(/\/+$/, "");
  const encoded = key
    .replace(/^\/+/, "")
    .split("/")
    .map((part) => encodeURIComponent(part))
    .join("/");
  return `${base}/${encoded}`;
}

export function getIaDownloadUrl(identifier: string, filename: string): string {
  return `https://archive.org/download/${encodeURIComponent(identifier)}/${encodeURIComponent(filename)}`;
}

export function getIaAuthHeader(env: OpsEnv): string {
  if (!env.IA_ACCESS_KEY || !env.IA_SECRET_KEY) {
    throw new Error("IA_ACCESS_KEY and IA_SECRET_KEY secrets are not configured.");
  }
  return `LOW ${env.IA_ACCESS_KEY}:${env.IA_SECRET_KEY}`;
}

export interface IaLimitCheck {
  ok: boolean;
  overLimit: boolean;
  detail: string;
}

/**
 * Calls IA's overload endpoint before uploads or deletes to avoid 503 SlowDown errors.
 */
export async function checkIaRateLimit(
  env: OpsEnv,
  identifier?: string
): Promise<IaLimitCheck> {
  const params = new URLSearchParams({ check_limit: "1" });
  if (env.IA_ACCESS_KEY) params.set("accesskey", env.IA_ACCESS_KEY);
  if (identifier) params.set("bucket", identifier);

  try {
    const res = await fetch(`https://s3.us.archive.org/?${params.toString()}`, {
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) {
      return { ok: false, overLimit: true, detail: `HTTP ${res.status}` };
    }
    const json = (await res.json().catch(() => ({}))) as {
      over_limit?: number;
      detail?: string;
    };
    const over = json.over_limit === 1;
    return {
      ok: !over,
      overLimit: over,
      detail: over ? json.detail || "Internet Archive rate limit reached" : "Accepting requests",
    };
  } catch {
    return { ok: false, overLimit: true, detail: "Check timed out" };
  }
}

export interface IaUploadOptions {
  identifier: string;
  filename: string;
  body: ReadableStream | ArrayBuffer | Uint8Array;
  contentType: string;
  contentLength?: number;
  autoMakeBucket?: boolean;
  skipDerive?: boolean;
  metadata?: {
    title?: string;
    mediatype?: string;
    collection?: string;
    creator?: string;
    language?: string;
    description?: string;
  };
}

export async function putIaObject(
  env: OpsEnv,
  opts: IaUploadOptions
): Promise<{ ok: boolean; status: number; error?: string }> {
  if (!isValidIaIdentifier(opts.identifier)) {
    return {
      ok: false,
      status: 400,
      error: "Invalid IA identifier (use 3-100 chars: letters, digits, ., _, -).",
    };
  }

  if (isPrivateR2Key(opts.filename)) {
    return {
      ok: false,
      status: 400,
      error: "Blocked: private keys (reports/, private/, drafts/, backups/) must stay in R2 only.",
    };
  }

  const limit = await checkIaRateLimit(env, opts.identifier);
  if (limit.overLimit) {
    return {
      ok: false,
      status: 503,
      error: `IA overloaded (${limit.detail}). Retry shortly.`,
    };
  }

  const headers: Record<string, string> = {
    Authorization: getIaAuthHeader(env),
    "Content-Type": opts.contentType || "application/octet-stream",
    "x-archive-auto-make-bucket": opts.autoMakeBucket === false ? "0" : "1",
    "x-archive-queue-derive": opts.skipDerive === false ? "1" : "0",
  };
  if (typeof opts.contentLength === "number" && opts.contentLength >= 0) {
    headers["Content-Length"] = String(opts.contentLength);
  }

  const meta = opts.metadata ?? {};
  if (meta.title) headers["x-archive-meta-title"] = meta.title;
  if (meta.mediatype) headers["x-archive-meta-mediatype"] = meta.mediatype;
  if (meta.collection) headers["x-archive-meta-collection"] = meta.collection;
  if (meta.creator) headers["x-archive-meta-creator"] = meta.creator;
  if (meta.language) headers["x-archive-meta-language"] = meta.language;
  if (meta.description) headers["x-archive-meta-description"] = meta.description;

  const res = await fetch(
    `https://s3.us.archive.org/${encodeURIComponent(opts.identifier)}/${encodeURIComponent(opts.filename)}`,
    {
      method: "PUT",
      headers,
      body: opts.body,
    }
  );

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    return {
      ok: false,
      status: res.status,
      error: errText.slice(0, 300) || `IAS3 PUT failed (${res.status})`,
    };
  }
  return { ok: true, status: res.status };
}

export async function deleteIaFile(
  env: OpsEnv,
  identifier: string,
  filename: string
): Promise<{ ok: boolean; status: number; error?: string }> {
  if (!isValidIaIdentifier(identifier)) {
    return { ok: false, status: 400, error: "Invalid IA identifier." };
  }

  const limit = await checkIaRateLimit(env, identifier);
  if (limit.overLimit) {
    return { ok: false, status: 503, error: `IA overloaded (${limit.detail}).` };
  }

  const res = await fetch(
    `https://s3.us.archive.org/${encodeURIComponent(identifier)}/${encodeURIComponent(filename)}`,
    {
      method: "DELETE",
      headers: {
        Authorization: getIaAuthHeader(env),
        "x-archive-cascade-delete": "1",
      },
    }
  );

  if (!res.ok) {
    const txt = await res.text().catch(() => "");
    return { ok: false, status: res.status, error: txt.slice(0, 240) || `HTTP ${res.status}` };
  }
  return { ok: true, status: res.status };
}

export interface IaMetadataResponse {
  metadata?: Record<string, unknown>;
  files?: {
    name: string;
    size?: string | number;
    format?: string;
    sha1?: string;
    source?: string;
    mtime?: string;
  }[];
  tasks?: { status?: string; color?: string }[];
}

export async function fetchIaItemMetadata(
  identifier: string
): Promise<IaMetadataResponse | null> {
  const res = await fetch(`https://archive.org/metadata/${encodeURIComponent(identifier)}`, {
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) return null;
  const json = (await res.json().catch(() => null)) as IaMetadataResponse | null;
  if (!json || (!json.metadata && !json.files)) return null;
  return json;
}

export async function fetchIaTaskStatus(
  env: OpsEnv,
  identifier: string
): Promise<"live" | "queued" | "deriving" | "error" | "unknown"> {
  if (!env.IA_ACCESS_KEY || !env.IA_SECRET_KEY) return "unknown";
  try {
    const res = await fetch(
      `https://archive.org/services/tasks.php?identifier=${encodeURIComponent(identifier)}&summary=1`,
      {
        headers: { Authorization: getIaAuthHeader(env) },
        signal: AbortSignal.timeout(5000),
      }
    );
    if (!res.ok) return "unknown";
    const json = (await res.json().catch(() => null)) as {
      value?: { summary?: { queued?: number; running?: number; error?: number } };
    } | null;
    const summary = json?.value?.summary;
    if (!summary) return "live";
    if ((summary.error ?? 0) > 0) return "error";
    if ((summary.running ?? 0) > 0) return "deriving";
    if ((summary.queued ?? 0) > 0) return "queued";
    return "live";
  } catch {
    return "unknown";
  }
}

export async function patchIaItemMetadata(
  env: OpsEnv,
  identifier: string,
  patchFields: Record<string, string>
): Promise<{ ok: boolean; status: number; error?: string }> {
  if (!isValidIaIdentifier(identifier)) {
    return { ok: false, status: 400, error: "Invalid IA identifier." };
  }

  const ops = Object.entries(patchFields).map(([field, value]) => ({
    op: value.trim() === "" ? "remove" : "replace",
    path: `/${field}`,
    ...(value.trim() === "" ? {} : { value: value.trim() }),
  }));

  if (ops.length === 0) return { ok: true, status: 200 };

  const form = new URLSearchParams();
  form.set("-target", "metadata");
  form.set("-patch", JSON.stringify(ops));

  const res = await fetch(`https://archive.org/metadata/${encodeURIComponent(identifier)}`, {
    method: "POST",
    headers: {
      Authorization: getIaAuthHeader(env),
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: form.toString(),
  });

  if (!res.ok) {
    const txt = await res.text().catch(() => "");
    return { ok: false, status: res.status, error: txt.slice(0, 240) || `HTTP ${res.status}` };
  }

  const json = (await res.json().catch(() => ({}))) as { success?: boolean; error?: string };
  if (json.success === false) {
    return { ok: false, status: 400, error: json.error || "IA rejected metadata patch" };
  }
  return { ok: true, status: res.status };
}

export async function searchIaIdentifiers(
  query: string,
  rows = 100,
  page = 1
): Promise<string[]> {
  const params = new URLSearchParams({
    q: query,
    rows: String(rows),
    page: String(page),
    output: "json",
  });
  params.append("fl[]", "identifier");

  const res = await fetch(`https://archive.org/advancedsearch.php?${params.toString()}`, {
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) return [];
  const json = (await res.json().catch(() => null)) as {
    response?: { docs?: { identifier?: string }[] };
  } | null;
  return (json?.response?.docs ?? [])
    .map((d) => d.identifier)
    .filter((id): id is string => Boolean(id));
}
