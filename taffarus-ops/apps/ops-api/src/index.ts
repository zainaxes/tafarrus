import {
  DEFAULT_GLOBAL_STATE,
  KV_GLOBAL_STATE_KEY,
  recordTelemetry,
  type TelemetryEvent,
} from "../../../packages/ops-contract/src";
import type { OpsEnv, OpsQueueMessage } from "./env";
import { verifyAdminRequest } from "./middleware/zeroTrust";
import { syncUserLockToKv } from "./lib/kvSync";
import { rollupYesterdayAnalytics } from "./lib/analyticsSql";
import { asJsonRecord, dbExec, dbOne, dbQuery } from "./lib/db";
import {
  purgeMediaUrls,
  syncContentOverridesToKv,
} from "./lib/contentBridge";
import { recomputeActiveStrikes } from "./lib/creatorBridge";
import { getAnalyticsPayload } from "./routes/analytics";
import { getOverviewPayload } from "./routes/overview";
import { KV_LIVE_RADIO_KEY } from "./lib/contentBridge";
import {
  deleteClipOverride,
  deleteSearchOverride,
  deleteShelf,
  deleteSynonym,
  getDiscoveryPayload,
  handlePublicDiscoveryManifest,
  reorderShelves,
  saveClipOverride,
  saveClipsWeights,
  saveSearchOverride,
  saveShelf,
  saveSynonym,
} from "./routes/discovery";
import {
  decideVerification,
  executeCreatorAction,
  getListCreatorsPayload,
  handlePublicBadgesMap,
  handlePublicVerificationApply,
  upsertCreator,
} from "./routes/creators";
import {
  deleteBroadcast,
  deleteSeoRule,
  getSystemPayload,
  handlePublicBroadcasts,
  rollbackGlobalState,
  saveBroadcast,
  saveGlobalState,
  saveRuntimeSettings,
  saveSeoRule,
  submitIndexNow,
  triggerSitemapRebuild,
} from "./routes/system";
import {
  getListTadabburPayload,
  getListWordSyncPayload,
  getTadabburEntryPayload,
  getWordSyncDataPayload,
  handlePublicTadabburHotfixes,
  rollbackTadabbur,
  saveTadabburEntry,
  saveWordSync,
} from "./routes/tadabbur";
import {
  addHash,
  deleteHash,
  deleteRadio,
  executeContentAction,
  getListContentPayload,
  getListHashesPayload,
  getListRadioPayload,
  upsertContentItem,
  upsertRadio,
} from "./routes/content";
import {
  handlePublicGetAppeal,
  handlePublicListNotices,
  handlePublicMarkNoticeRead,
  handlePublicReportAttachment,
  handlePublicReportReply,
  handlePublicSubmitAppeal,
  handlePublicSubmitReport,
  handlePublicTrackReport,
} from "./routes/publicReportsAppeals";
import {
  decideAppeal,
  executeReportCaseAction,
  getListAppealsPayload,
  getListReportsPayload,
  getReportCasePayload,
} from "./routes/reportsAppeals";
import {
  addBlock,
  addTerm,
  deleteBlock,
  deleteTerm,
  executeUserAction,
  getListBlocksPayload,
  getListTermsPayload,
  getListUsersPayload,
  getUserDetailPayload,
} from "./routes/users";
import {
  auditR2Orphans,
  deleteIaFileRoute,
  deleteR2Object,
  getIaItemDetail,
  getListIaPayload,
  getListMirrorJobsPayload,
  getListR2Payload,
  handlePreviewR2Object,
  iaDirectUpload,
  patchIaMetadata,
  purgeR2Cdn,
  r2MultipartAbort,
  r2MultipartComplete,
  r2MultipartInit,
  r2MultipartPart,
  startMirrorJob,
  syncIaLibrary,
} from "./routes/storage";
import { sendTransactionalEmail } from "./lib/email";
import { handleOpsQueue } from "./workers/queueConsumer";
export { AccountNukeWorkflow } from "./workers/nukeWorkflow";
export { StorageMirrorWorkflow } from "./workers/mirrorWorkflow";

function buildOpsCorsHeaders(request: Request, env: OpsEnv): HeadersInit {
  const origin = request.headers.get("Origin") ?? "";
  const allowed =
    origin === env.OPS_ORIGIN ||
    (env.OPS_ENV !== "production" &&
      /^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/.test(origin));

  return {
    "Access-Control-Allow-Origin": allowed ? origin : env.OPS_ORIGIN,
    "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers":
      "Content-Type, Cf-Access-Jwt-Assertion, Authorization",
    "Access-Control-Allow-Credentials": "true",
    Vary: "Origin",
  };
}

async function verifyInternalSecret(
  request: Request,
  env: OpsEnv
): Promise<boolean> {
  if (!env.OPS_INTERNAL_SECRET) return false;
  const header = request.headers.get("Authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) return false;

  const enc = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest("SHA-256", enc.encode(token)),
    crypto.subtle.digest("SHA-256", enc.encode(env.OPS_INTERNAL_SECRET)),
  ]);
  const ua = new Uint8Array(a);
  const ub = new Uint8Array(b);
  if (ua.length !== ub.length) return false;
  let diff = 0;
  for (let i = 0; i < ua.length; i++) diff |= ua[i] ^ ub[i];
  return diff === 0;
}

function opsJson(
  request: Request,
  env: OpsEnv,
  data: unknown,
  status = 200
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...buildOpsCorsHeaders(request, env),
    },
  });
}

export default {
  async fetch(
    request: Request,
    env: OpsEnv,
    ctx: ExecutionContext
  ): Promise<Response> {
    const url = new URL(request.url);

    // 1. PUBLIC EDGE BOOTSTRAP (Cached at Cloudflare CDN for 30s -> 0ms app boot impact)
    if (url.pathname === "/v1/edge/state") {
      if (request.method === "OPTIONS") {
        return new Response(null, {
          status: 204,
          headers: {
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Methods": "GET, OPTIONS",
            "Access-Control-Max-Age": "86400",
          },
        });
      }

      if (request.method === "GET") {
        const cache = caches.default;
        const cacheKey = new Request(url.toString(), { method: "GET" });
        const cached = await cache.match(cacheKey);
        if (cached) return cached;

        const raw =
          (await env.OPS_KV.get(KV_GLOBAL_STATE_KEY)) ??
          JSON.stringify(DEFAULT_GLOBAL_STATE);
        const response = new Response(raw, {
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": "public, max-age=30, stale-while-revalidate=60",
            "Access-Control-Allow-Origin": "*",
            "X-Content-Type-Options": "nosniff",
          },
        });
        ctx.waitUntil(cache.put(cacheKey, response.clone()));
        return response;
      }

      return Response.json({ error: "Method not allowed" }, { status: 405 });
    }

    // 1A. PUBLIC EDGE LIVE RADIO ENDPOINT (30s CDN cache -> 0ms listener overhead)
    if (url.pathname === "/v1/edge/radio") {
      if (request.method === "OPTIONS") {
        return new Response(null, {
          status: 204,
          headers: {
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Methods": "GET, OPTIONS",
            "Access-Control-Max-Age": "86400",
          },
        });
      }
      if (request.method === "GET") {
        const cache = caches.default;
        const cacheKey = new Request(url.toString(), { method: "GET" });
        const cached = await cache.match(cacheKey);
        if (cached) return cached;

        const raw = (await env.OPS_KV.get(KV_LIVE_RADIO_KEY)) ?? "[]";
        const response = new Response(raw, {
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": "public, max-age=30, stale-while-revalidate=60",
            "Access-Control-Allow-Origin": "*",
            "X-Content-Type-Options": "nosniff",
          },
        });
        ctx.waitUntil(cache.put(cacheKey, response.clone()));
        return response;
      }
      return Response.json({ error: "Method not allowed" }, { status: 405 });
    }

    // 1A2. PUBLIC EDGE TADABBUR DELTA HOTFIXES (60s CDN cache -> 0ms read overhead)
    if (url.pathname === "/v1/edge/tadabbur/hotfixes") {
      if (request.method === "OPTIONS") {
        return new Response(null, {
          status: 204,
          headers: {
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Methods": "GET, OPTIONS",
            "Access-Control-Max-Age": "86400",
          },
        });
      }
      if (request.method === "GET") {
        return handlePublicTadabburHotfixes(request, env, ctx);
      }
      return Response.json({ error: "Method not allowed" }, { status: 405 });
    }

    // 1A3. PUBLIC EDGE VERIFIED BADGES MAP (60s CDN cache -> 0ms feed overhead)
    if (url.pathname === "/v1/edge/badges") {
      if (request.method === "OPTIONS") {
        return new Response(null, {
          status: 204,
          headers: {
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Methods": "GET, OPTIONS",
            "Access-Control-Max-Age": "86400",
          },
        });
      }
      if (request.method === "GET") {
        return handlePublicBadgesMap(request, env, ctx);
      }
      return Response.json({ error: "Method not allowed" }, { status: 405 });
    }

    // 1A4. PUBLIC EDGE DISCOVERY MANIFEST (60s CDN cache -> 0ms homepage/feed impact)
    if (url.pathname === "/v1/edge/discovery") {
      if (request.method === "OPTIONS") {
        return new Response(null, {
          status: 204,
          headers: {
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Methods": "GET, OPTIONS",
            "Access-Control-Max-Age": "86400",
          },
        });
      }
      if (request.method === "GET") {
        return handlePublicDiscoveryManifest(request, env, ctx);
      }
      return Response.json({ error: "Method not allowed" }, { status: 405 });
    }

    // 1A5. PUBLIC EDGE BROADCASTS & RUNTIME (60s CDN cache -> 0ms app boot impact)
    if (url.pathname === "/v1/edge/broadcasts") {
      if (request.method === "OPTIONS") {
        return new Response(null, {
          status: 204,
          headers: {
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Methods": "GET, OPTIONS",
            "Access-Control-Max-Age": "86400",
          },
        });
      }
      if (request.method === "GET") {
        return handlePublicBroadcasts(request, env, ctx);
      }
      return Response.json({ error: "Method not allowed" }, { status: 405 });
    }

    // 1B. PUBLIC REPORT INTAKE, TRACKER & SIGNED APPEALS (/v1/public/*)
    if (url.pathname.startsWith("/v1/public/")) {
      if (request.method === "OPTIONS") {
        return new Response(null, {
          status: 204,
          headers: {
            "Access-Control-Allow-Origin": env.PUBLIC_APP_ORIGIN || "*",
            "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
            "Access-Control-Allow-Headers": "Content-Type, Authorization",
            "Access-Control-Max-Age": "86400",
          },
        });
      }

      if (url.pathname === "/v1/public/reports" && request.method === "POST") {
        return handlePublicSubmitReport(request, env);
      }

      if (
        url.pathname === "/v1/public/reports/attachments" &&
        request.method === "POST"
      ) {
        return handlePublicReportAttachment(request, env);
      }

      if (url.pathname === "/v1/public/notices" && request.method === "GET") {
        return handlePublicListNotices(request, env);
      }

      const noticeReadMatch = url.pathname.match(
        /^\/v1\/public\/notices\/([^/]+)\/read$/
      );
      if (noticeReadMatch && request.method === "POST") {
        return handlePublicMarkNoticeRead(request, env, noticeReadMatch[1]);
      }

      if (url.pathname === "/v1/public/telemetry" && request.method === "POST") {
        const payload = (await request.json().catch(() => null)) as {
          events?: TelemetryEvent[];
        } | null;
        const country =
          (request.cf as { country?: string } | undefined)?.country ?? "XX";
        const ALLOWED_TELEMETRY = new Set([
          "play_start",
          "play_complete",
          "read_open",
          "clip_view",
          "search",
          "user_register",
          "report_submit",
        ]);
        const events = Array.isArray(payload?.events)
          ? payload.events.slice(0, 50)
          : [];
        for (const ev of events) {
          if (!ev || !ALLOWED_TELEMETRY.has(ev.eventType)) continue;
          recordTelemetry(env.OPS_ANALYTICS, {
            eventType: ev.eventType,
            contentType: String(ev.contentType ?? "app").slice(0, 64),
            entityId: String(ev.entityId ?? "").slice(0, 128),
            platform: ev.platform ?? "web",
            country,
            locale: String(ev.locale ?? "en").slice(0, 16),
            userIdHash: String(ev.userIdHash ?? "anon").slice(0, 64),
            durationSeconds:
              typeof ev.durationSeconds === "number" &&
              Number.isFinite(ev.durationSeconds)
                ? Math.max(0, Math.min(86_400, ev.durationSeconds))
                : 0,
          });
        }
        return Response.json(
          { ok: true, accepted: events.length },
          {
            status: 202,
            headers: {
              "Access-Control-Allow-Origin": env.PUBLIC_APP_ORIGIN || "*",
              "X-Content-Type-Options": "nosniff",
            },
          }
        );
      }

      if (
        url.pathname === "/v1/public/creators/apply" &&
        request.method === "POST"
      ) {
        return handlePublicVerificationApply(request, env);
      }

      const replyMatch = url.pathname.match(
        /^\/v1\/public\/reports\/track\/([^/]+)\/reply$/
      );
      if (replyMatch && request.method === "POST") {
        return handlePublicReportReply(request, env, replyMatch[1]);
      }

      const trackMatch = url.pathname.match(
        /^\/v1\/public\/reports\/track\/([^/]+)$/
      );
      if (trackMatch && request.method === "GET") {
        return handlePublicTrackReport(env, trackMatch[1]);
      }

      const appealMatch = url.pathname.match(/^\/v1\/public\/appeals\/([^/]+)$/);
      if (appealMatch) {
        if (request.method === "GET") {
          return handlePublicGetAppeal(request, env, appealMatch[1]);
        }
        if (request.method === "POST") {
          return handlePublicSubmitAppeal(request, env, appealMatch[1]);
        }
      }

      return Response.json({ error: "Not found" }, { status: 404 });
    }

    // 1C. INTERNAL ECOSYSTEM LIVE SYNC (/v1/internal/sync — OPS_INTERNAL_SECRET)
    if (url.pathname === "/v1/internal/sync" && request.method === "POST") {
      const authorized = await verifyInternalSecret(request, env);
      if (!authorized) {
        return Response.json({ error: "Unauthorized" }, { status: 401 });
      }
      const b = (await request.json().catch(() => null)) as {
        kind?: "content" | "creator";
        id?: string;
        entityType?: "audio" | "video" | "clip" | "book";
        title?: string;
        creatorId?: string;
        creatorEmail?: string | null;
        channelName?: string;
        handle?: string;
        storageProvider?: "r2" | "ia";
        primaryUrl?: string;
        mirrorUrl?: string | null;
        r2ObjectKey?: string | null;
        fileSha256?: string | null;
      } | null;
      const now = Date.now();
      if (
        b?.kind === "content" &&
        b.id &&
        b.entityType &&
        b.title &&
        b.creatorId &&
        b.primaryUrl
      ) {
        await dbExec(
          env,
          `INSERT INTO ops.content_catalog_index (
            id, entity_type, title, creator_id, creator_email, storage_provider,
            primary_url, mirror_url, active_url, r2_object_key, file_sha256,
            visibility, created_at, updated_at
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $7, $9, $10, 'public', $11, $11)
          ON CONFLICT (id) DO UPDATE SET
            title = EXCLUDED.title,
            primary_url = EXCLUDED.primary_url,
            mirror_url = COALESCE(EXCLUDED.mirror_url, ops.content_catalog_index.mirror_url),
            r2_object_key = COALESCE(EXCLUDED.r2_object_key, ops.content_catalog_index.r2_object_key),
            updated_at = EXCLUDED.updated_at`,
          [
            b.id.trim(),
            b.entityType,
            b.title.trim(),
            b.creatorId.trim(),
            b.creatorEmail?.trim() ?? null,
            b.storageProvider ?? "r2",
            b.primaryUrl.trim(),
            b.mirrorUrl?.trim() ?? null,
            b.r2ObjectKey?.trim() ?? null,
            b.fileSha256?.trim().toLowerCase() ?? null,
            now,
          ]
        );
        return Response.json({ ok: true, kind: "content", id: b.id });
      }
      if (b?.kind === "creator" && b.creatorId && b.channelName) {
        await dbExec(
          env,
          `INSERT INTO ops.creator_profiles_ops (
            creator_id, email, channel_name, handle, created_at, updated_at
          ) VALUES ($1, $2, $3, $4, $5, $5)
          ON CONFLICT (creator_id) DO UPDATE SET
            email = COALESCE(EXCLUDED.email, ops.creator_profiles_ops.email),
            channel_name = EXCLUDED.channel_name,
            handle = EXCLUDED.handle,
            updated_at = EXCLUDED.updated_at`,
          [
            b.creatorId.trim(),
            b.creatorEmail?.trim().toLowerCase() ?? null,
            b.channelName.trim(),
            b.handle?.trim() ?? "",
            now,
          ]
        );
        return Response.json({ ok: true, kind: "creator", id: b.creatorId });
      }
      return Response.json({ error: "Invalid sync payload" }, { status: 400 });
    }

    // 1D. INTERNAL OTP / TRANSACTIONAL EMAIL RELAY (/v1/internal/email/send — OTP_RELAY_SECRET)
    if (
      url.pathname === "/v1/internal/email/send" &&
      request.method === "POST"
    ) {
      const secret = env.OTP_RELAY_SECRET || env.OPS_INTERNAL_SECRET || "";
      if (!secret) {
        return Response.json(
          { ok: false, error: "Relay secret not configured" },
          { status: 503 }
        );
      }
      const header = request.headers.get("Authorization") ?? "";
      const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
      const enc = new TextEncoder();
      const [ha, hb] = await Promise.all([
        crypto.subtle.digest("SHA-256", enc.encode(token)),
        crypto.subtle.digest("SHA-256", enc.encode(secret)),
      ]);
      const ua = new Uint8Array(ha);
      const ub = new Uint8Array(hb);
      let diff = token.length === 0 ? 1 : 0;
      for (let i = 0; i < ua.length; i++) diff |= ua[i] ^ ub[i];
      if (diff !== 0) {
        return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });
      }
      const body = (await request.json().catch(() => null)) as {
        to?: string;
        subject?: string;
        text?: string;
        html?: string;
      } | null;
      const to = String(body?.to || "").trim().toLowerCase();
      const subject = String(body?.subject || "").trim().slice(0, 200);
      const text = String(body?.text || "").trim();
      const html = String(body?.html || "").trim();
      if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to) || !subject || (!text && !html)) {
        return Response.json({ ok: false, error: "Invalid email payload" }, { status: 400 });
      }
      const result = await sendTransactionalEmail(env, {
        to,
        subject,
        text: text || subject,
        html: html || `<p>${text.replace(/</g, "&lt;")}</p>`,
      });
      return Response.json(result, { status: result.ok ? 200 : 502 });
    }

    // 2. ZERO-TRUST ADMIN ROUTES (/v1/ops/*)
    if (url.pathname.startsWith("/v1/ops/")) {
      if (request.method === "OPTIONS") {
        return new Response(null, {
          status: 204,
          headers: {
            ...buildOpsCorsHeaders(request, env),
            "Access-Control-Max-Age": "86400",
          },
        });
      }

      const auth = await verifyAdminRequest(request, env);
      if (auth instanceof Response) {
        // Attach CORS headers so browser admin UI can read 401/403 status cleanly
        const headers = new Headers(auth.headers);
        for (const [k, v] of Object.entries(buildOpsCorsHeaders(request, env))) {
          headers.set(k, v);
        }
        return new Response(auth.body, { status: auth.status, headers });
      }

      if (url.pathname === "/v1/ops/health" && request.method === "GET") {
        const dbCheck = await dbOne<{ ok: number }>(env, "SELECT 1 AS ok");
        return opsJson(request, env, {
          ok: dbCheck?.ok === 1,
          database: "yugabytedb_ysql",
          actor: {
            id: auth.id,
            email: auth.email,
            role: auth.role,
          },
          bindings: {
            yugabyte: Boolean(env.YUGABYTE_HD),
            kv: true,
            r2: {
              main: Boolean(env.MAIN_R2),
              books: Boolean(env.BOOKS_R2),
              lawaih: Boolean(env.LAWAIH_R2),
            },
            queue: Boolean(env.OPS_QUEUE),
            analytics: Boolean(env.OPS_ANALYTICS),
            workflow: Boolean(env.NUKE_WORKFLOW),
            mirrorWorkflow: Boolean(env.MIRROR_WORKFLOW),
          },
          timestamp: Date.now(),
        });
      }

      if (url.pathname === "/v1/ops/overview" && request.method === "GET") {
        return opsJson(request, env, await getOverviewPayload(env));
      }

      if (url.pathname === "/v1/ops/analytics" && request.method === "GET") {
        return opsJson(request, env, await getAnalyticsPayload(request, env));
      }

      // Phase 4: Users & Profile Control (static sub-routes before :id)
      const requireMod = () => {
        if (auth.role !== "super_admin" && auth.role !== "moderator") {
          return opsJson(
            request,
            env,
            { error: "Insufficient role permissions" },
            403
          );
        }
        return null;
      };

      if (url.pathname === "/v1/ops/users" && request.method === "GET") {
        return opsJson(request, env, await getListUsersPayload(request, env));
      }
      if (url.pathname === "/v1/ops/users/terms") {
        if (request.method === "GET") {
          return opsJson(request, env, await getListTermsPayload(env));
        }
        if (request.method === "POST") {
          const denied = requireMod();
          if (denied) return denied;
          const res = await addTerm(request, env, auth);
          return opsJson(request, env, res.body, res.status);
        }
      }
      if (
        url.pathname.startsWith("/v1/ops/users/terms/") &&
        request.method === "DELETE"
      ) {
        const denied = requireMod();
        if (denied) return denied;
        const res = await deleteTerm(
          env,
          auth,
          url.pathname.slice("/v1/ops/users/terms/".length)
        );
        return opsJson(request, env, res.body, res.status);
      }
      if (url.pathname === "/v1/ops/users/blocks") {
        if (request.method === "GET") {
          return opsJson(request, env, await getListBlocksPayload(env));
        }
        if (request.method === "POST") {
          const denied = requireMod();
          if (denied) return denied;
          const res = await addBlock(request, env, auth);
          return opsJson(request, env, res.body, res.status);
        }
      }
      if (
        url.pathname.startsWith("/v1/ops/users/blocks/") &&
        request.method === "DELETE"
      ) {
        const denied = requireMod();
        if (denied) return denied;
        const res = await deleteBlock(
          env,
          auth,
          url.pathname.slice("/v1/ops/users/blocks/".length)
        );
        return opsJson(request, env, res.body, res.status);
      }

      const userActionMatch = url.pathname.match(
        /^\/v1\/ops\/users\/([^/]+)\/action$/
      );
      if (userActionMatch && request.method === "POST") {
        const denied = requireMod();
        if (denied) return denied;
        const res = await executeUserAction(
          request,
          env,
          auth,
          userActionMatch[1]
        );
        return opsJson(request, env, res.body, res.status);
      }

      const userDetailMatch = url.pathname.match(/^\/v1\/ops\/users\/([^/]+)$/);
      if (userDetailMatch && request.method === "GET") {
        const res = await getUserDetailPayload(env, userDetailMatch[1]);
        return opsJson(request, env, res.body, res.status);
      }

      // Phase 5: Reports & Appeals
      const requireRoles = (roles: string[]) => {
        if (auth.role !== "super_admin" && !roles.includes(auth.role)) {
          return opsJson(
            request,
            env,
            { error: "Insufficient role permissions" },
            403
          );
        }
        return null;
      };

      if (url.pathname === "/v1/ops/reports" && request.method === "GET") {
        return opsJson(request, env, await getListReportsPayload(request, env));
      }
      const reportActionMatch = url.pathname.match(
        /^\/v1\/ops\/reports\/([^/]+)\/action$/
      );
      if (reportActionMatch && request.method === "POST") {
        const denied = requireRoles(["moderator", "content_qa", "engineer"]);
        if (denied) return denied;
        const res = await executeReportCaseAction(
          request,
          env,
          auth,
          reportActionMatch[1]
        );
        return opsJson(request, env, res.body, res.status);
      }
      const reportDetailMatch = url.pathname.match(
        /^\/v1\/ops\/reports\/([^/]+)$/
      );
      if (reportDetailMatch && request.method === "GET") {
        const res = await getReportCasePayload(env, reportDetailMatch[1]);
        return opsJson(request, env, res.body, res.status);
      }

      if (url.pathname === "/v1/ops/appeals" && request.method === "GET") {
        return opsJson(request, env, await getListAppealsPayload(request, env));
      }
      const appealDecideMatch = url.pathname.match(
        /^\/v1\/ops\/appeals\/([^/]+)\/decide$/
      );
      if (appealDecideMatch && request.method === "POST") {
        const denied = requireRoles(["moderator", "creator_ops"]);
        if (denied) return denied;
        const res = await decideAppeal(
          request,
          env,
          auth,
          appealDecideMatch[1]
        );
        return opsJson(request, env, res.body, res.status);
      }

      // Phase 6: Content Catalog, Live Radio & Banned Hash Vault
      if (url.pathname === "/v1/ops/content") {
        if (request.method === "GET") {
          return opsJson(request, env, await getListContentPayload(request, env));
        }
        if (request.method === "POST") {
          const denied = requireRoles(["moderator", "content_qa", "creator_ops"]);
          if (denied) return denied;
          const res = await upsertContentItem(request, env, auth);
          return opsJson(request, env, res.body, res.status);
        }
      }

      if (url.pathname === "/v1/ops/content/radio") {
        if (request.method === "GET") {
          return opsJson(request, env, await getListRadioPayload(env));
        }
        if (request.method === "POST") {
          const denied = requireRoles(["moderator", "engineer"]);
          if (denied) return denied;
          const res = await upsertRadio(request, env, auth);
          return opsJson(request, env, res.body, res.status);
        }
      }
      if (
        url.pathname.startsWith("/v1/ops/content/radio/") &&
        request.method === "DELETE"
      ) {
        const denied = requireRoles(["moderator", "engineer"]);
        if (denied) return denied;
        const res = await deleteRadio(
          env,
          auth,
          url.pathname.slice("/v1/ops/content/radio/".length)
        );
        return opsJson(request, env, res.body, res.status);
      }

      if (url.pathname === "/v1/ops/content/hashes") {
        if (request.method === "GET") {
          return opsJson(request, env, await getListHashesPayload(env));
        }
        if (request.method === "POST") {
          const denied = requireRoles(["moderator"]);
          if (denied) return denied;
          const res = await addHash(request, env, auth);
          return opsJson(request, env, res.body, res.status);
        }
      }
      if (
        url.pathname.startsWith("/v1/ops/content/hashes/") &&
        request.method === "DELETE"
      ) {
        const denied = requireRoles(["moderator"]);
        if (denied) return denied;
        const res = await deleteHash(
          env,
          auth,
          url.pathname.slice("/v1/ops/content/hashes/".length)
        );
        return opsJson(request, env, res.body, res.status);
      }

      const contentActionMatch = url.pathname.match(
        /^\/v1\/ops\/content\/([^/]+)\/action$/
      );
      if (contentActionMatch && request.method === "POST") {
        const denied = requireRoles(["moderator", "content_qa"]);
        if (denied) return denied;
        const res = await executeContentAction(
          request,
          env,
          auth,
          contentActionMatch[1]
        );
        return opsJson(request, env, res.body, res.status);
      }

      // Phase 7: Owner-Locked Tadabbur Reference CMS & Word-Audio Sync Studio
      if (url.pathname === "/v1/ops/tadabbur/sync") {
        if (request.method === "GET") {
          return opsJson(request, env, await getListWordSyncPayload(env));
        }
        if (request.method === "POST") {
          const denied = requireRoles(["content_qa"]);
          if (denied) return denied;
          const res = await saveWordSync(request, env, auth);
          return opsJson(request, env, res.body, res.status);
        }
      }
      const syncDetailMatch = url.pathname.match(
        /^\/v1\/ops\/tadabbur\/sync\/([^/]+)$/
      );
      if (syncDetailMatch && request.method === "GET") {
        const res = await getWordSyncDataPayload(env, syncDetailMatch[1]);
        return opsJson(request, env, res.body, res.status);
      }

      if (url.pathname === "/v1/ops/tadabbur") {
        if (request.method === "GET") {
          return opsJson(request, env, await getListTadabburPayload(request, env));
        }
        if (request.method === "POST") {
          const denied = requireRoles(["content_qa"]);
          if (denied) return denied;
          const res = await saveTadabburEntry(request, env, auth);
          return opsJson(request, env, res.body, res.status);
        }
      }

      const rollbackMatch = url.pathname.match(
        /^\/v1\/ops\/tadabbur\/([^/]+)\/rollback$/
      );
      if (rollbackMatch && request.method === "POST") {
        const denied = requireRoles(["content_qa"]);
        if (denied) return denied;
        const res = await rollbackTadabbur(
          request,
          env,
          auth,
          rollbackMatch[1]
        );
        return opsJson(request, env, res.body, res.status);
      }

      const tadabburDetailMatch = url.pathname.match(
        /^\/v1\/ops\/tadabbur\/([^/]+)$/
      );
      if (tadabburDetailMatch && request.method === "GET") {
        const res = await getTadabburEntryPayload(env, tadabburDetailMatch[1]);
        return opsJson(request, env, res.body, res.status);
      }

      // Phase 8: Creator Studio Governance
      if (url.pathname === "/v1/ops/creators") {
        if (request.method === "GET") {
          return opsJson(request, env, await getListCreatorsPayload(env));
        }
        if (request.method === "POST") {
          const denied = requireRoles(["creator_ops"]);
          if (denied) return denied;
          const res = await upsertCreator(request, env, auth);
          return opsJson(request, env, res.body, res.status);
        }
      }

      const verDecideMatch = url.pathname.match(
        /^\/v1\/ops\/creators\/verifications\/([^/]+)\/decide$/
      );
      if (verDecideMatch && request.method === "POST") {
        const denied = requireRoles(["creator_ops"]);
        if (denied) return denied;
        const res = await decideVerification(
          request,
          env,
          auth,
          verDecideMatch[1]
        );
        return opsJson(request, env, res.body, res.status);
      }

      const creatorActionMatch = url.pathname.match(
        /^\/v1\/ops\/creators\/([^/]+)\/action$/
      );
      if (creatorActionMatch && request.method === "POST") {
        const denied = requireRoles(["creator_ops", "moderator"]);
        if (denied) return denied;
        const res = await executeCreatorAction(
          request,
          env,
          auth,
          creatorActionMatch[1]
        );
        return opsJson(request, env, res.body, res.status);
      }

      // Phase 9: Discovery, Home Shelves, Clips Feed & Search
      if (url.pathname === "/v1/ops/discovery" && request.method === "GET") {
        return opsJson(request, env, await getDiscoveryPayload(env));
      }

      if (
        url.pathname === "/v1/ops/discovery/shelves/reorder" &&
        request.method === "POST"
      ) {
        const denied = requireRoles(["content_qa", "creator_ops"]);
        if (denied) return denied;
        const res = await reorderShelves(request, env, auth);
        return opsJson(request, env, res.body, res.status);
      }
      if (
        url.pathname === "/v1/ops/discovery/shelves" &&
        request.method === "POST"
      ) {
        const denied = requireRoles(["content_qa", "creator_ops"]);
        if (denied) return denied;
        const res = await saveShelf(request, env, auth);
        return opsJson(request, env, res.body, res.status);
      }
      if (
        url.pathname.startsWith("/v1/ops/discovery/shelves/") &&
        request.method === "DELETE"
      ) {
        const denied = requireRoles(["content_qa", "creator_ops"]);
        if (denied) return denied;
        const res = await deleteShelf(
          env,
          auth,
          url.pathname.slice("/v1/ops/discovery/shelves/".length)
        );
        return opsJson(request, env, res.body, res.status);
      }

      if (
        url.pathname === "/v1/ops/discovery/clips/weights" &&
        request.method === "POST"
      ) {
        const denied = requireRoles(["engineer", "moderator"]);
        if (denied) return denied;
        const res = await saveClipsWeights(request, env, auth);
        return opsJson(request, env, res.body, res.status);
      }
      if (
        url.pathname === "/v1/ops/discovery/clips/overrides" &&
        request.method === "POST"
      ) {
        const denied = requireRoles(["moderator", "creator_ops"]);
        if (denied) return denied;
        const res = await saveClipOverride(request, env, auth);
        return opsJson(request, env, res.body, res.status);
      }
      if (
        url.pathname.startsWith("/v1/ops/discovery/clips/overrides/") &&
        request.method === "DELETE"
      ) {
        const denied = requireRoles(["moderator", "creator_ops"]);
        if (denied) return denied;
        const res = await deleteClipOverride(
          env,
          auth,
          url.pathname.slice("/v1/ops/discovery/clips/overrides/".length)
        );
        return opsJson(request, env, res.body, res.status);
      }

      if (
        url.pathname === "/v1/ops/discovery/search/overrides" &&
        request.method === "POST"
      ) {
        const denied = requireRoles(["content_qa", "moderator"]);
        if (denied) return denied;
        const res = await saveSearchOverride(request, env, auth);
        return opsJson(request, env, res.body, res.status);
      }
      if (
        url.pathname.startsWith("/v1/ops/discovery/search/overrides/") &&
        request.method === "DELETE"
      ) {
        const denied = requireRoles(["content_qa", "moderator"]);
        if (denied) return denied;
        const res = await deleteSearchOverride(
          env,
          auth,
          url.pathname.slice("/v1/ops/discovery/search/overrides/".length)
        );
        return opsJson(request, env, res.body, res.status);
      }

      if (
        url.pathname === "/v1/ops/discovery/search/synonyms" &&
        request.method === "POST"
      ) {
        const denied = requireRoles(["content_qa"]);
        if (denied) return denied;
        const res = await saveSynonym(request, env, auth);
        return opsJson(request, env, res.body, res.status);
      }
      if (
        url.pathname.startsWith("/v1/ops/discovery/search/synonyms/") &&
        request.method === "DELETE"
      ) {
        const denied = requireRoles(["content_qa"]);
        if (denied) return denied;
        const res = await deleteSynonym(
          env,
          auth,
          url.pathname.slice("/v1/ops/discovery/search/synonyms/".length)
        );
        return opsJson(request, env, res.body, res.status);
      }

      // Phase 10: System, Remote Config, Comms, SEO & Kill-Switches
      if (url.pathname === "/v1/ops/system" && request.method === "GET") {
        return opsJson(request, env, await getSystemPayload(env));
      }

      if (
        url.pathname === "/v1/ops/system/state/rollback" &&
        request.method === "POST"
      ) {
        const denied = requireRoles(["engineer"]);
        if (denied) return denied;
        const res = await rollbackGlobalState(request, env, auth);
        return opsJson(request, env, res.body, res.status);
      }
      if (
        url.pathname === "/v1/ops/system/state" &&
        request.method === "POST"
      ) {
        const denied = requireRoles(["engineer"]);
        if (denied) return denied;
        const res = await saveGlobalState(request, env, auth);
        return opsJson(request, env, res.body, res.status);
      }

      if (
        url.pathname === "/v1/ops/system/broadcasts" &&
        request.method === "POST"
      ) {
        const denied = requireRoles(["engineer", "moderator"]);
        if (denied) return denied;
        const res = await saveBroadcast(request, env, auth);
        return opsJson(request, env, res.body, res.status);
      }
      if (
        url.pathname.startsWith("/v1/ops/system/broadcasts/") &&
        request.method === "DELETE"
      ) {
        const denied = requireRoles(["engineer", "moderator"]);
        if (denied) return denied;
        const res = await deleteBroadcast(
          env,
          auth,
          url.pathname.slice("/v1/ops/system/broadcasts/".length)
        );
        return opsJson(request, env, res.body, res.status);
      }

      if (
        url.pathname === "/v1/ops/system/runtime" &&
        request.method === "POST"
      ) {
        const denied = requireRoles(["engineer"]);
        if (denied) return denied;
        const res = await saveRuntimeSettings(request, env, auth);
        return opsJson(request, env, res.body, res.status);
      }

      if (
        url.pathname === "/v1/ops/system/seo/indexnow" &&
        request.method === "POST"
      ) {
        const denied = requireRoles(["engineer", "content_qa"]);
        if (denied) return denied;
        const res = await submitIndexNow(request, env, auth);
        return opsJson(request, env, res.body, res.status);
      }
      if (
        url.pathname === "/v1/ops/system/seo/sitemap" &&
        request.method === "POST"
      ) {
        const denied = requireRoles(["engineer"]);
        if (denied) return denied;
        const res = await triggerSitemapRebuild(env, auth);
        return opsJson(request, env, res.body, res.status);
      }
      if (
        url.pathname === "/v1/ops/system/seo/rules" &&
        request.method === "POST"
      ) {
        const denied = requireRoles(["engineer", "content_qa"]);
        if (denied) return denied;
        const res = await saveSeoRule(request, env, auth);
        return opsJson(request, env, res.body, res.status);
      }
      if (
        url.pathname.startsWith("/v1/ops/system/seo/rules/") &&
        request.method === "DELETE"
      ) {
        const denied = requireRoles(["engineer", "content_qa"]);
        if (denied) return denied;
        const res = await deleteSeoRule(
          env,
          auth,
          url.pathname.slice("/v1/ops/system/seo/rules/".length)
        );
        return opsJson(request, env, res.body, res.status);
      }

      // Phase 11: Storage Control (Separate Cloudflare R2 & Internet Archive)
      if (url.pathname === "/v1/ops/storage/r2" && request.method === "GET") {
        return opsJson(request, env, await getListR2Payload(request, env));
      }
      if (url.pathname === "/v1/ops/storage/r2/object") {
        if (request.method === "GET") {
          return handlePreviewR2Object(
            request,
            env,
            auth,
            buildOpsCorsHeaders(request, env)
          );
        }
        if (request.method === "DELETE") {
          const denied = requireRoles(["engineer"]);
          if (denied) return denied;
          const res = await deleteR2Object(request, env, auth);
          return opsJson(request, env, res.body, res.status);
        }
      }
      if (
        url.pathname === "/v1/ops/storage/r2/multipart/init" &&
        request.method === "POST"
      ) {
        const denied = requireRoles(["engineer"]);
        if (denied) return denied;
        const res = await r2MultipartInit(request, env);
        return opsJson(request, env, res.body, res.status);
      }
      if (
        url.pathname === "/v1/ops/storage/r2/multipart/part" &&
        request.method === "PUT"
      ) {
        const denied = requireRoles(["engineer"]);
        if (denied) return denied;
        const res = await r2MultipartPart(request, env);
        return opsJson(request, env, res.body, res.status);
      }
      if (
        url.pathname === "/v1/ops/storage/r2/multipart/complete" &&
        request.method === "POST"
      ) {
        const denied = requireRoles(["engineer"]);
        if (denied) return denied;
        const res = await r2MultipartComplete(request, env, auth);
        return opsJson(request, env, res.body, res.status);
      }
      if (
        url.pathname === "/v1/ops/storage/r2/multipart/abort" &&
        request.method === "POST"
      ) {
        const denied = requireRoles(["engineer"]);
        if (denied) return denied;
        const res = await r2MultipartAbort(request, env);
        return opsJson(request, env, res.body, res.status);
      }
      if (
        url.pathname === "/v1/ops/storage/r2/purge" &&
        request.method === "POST"
      ) {
        const denied = requireRoles(["engineer"]);
        if (denied) return denied;
        const res = await purgeR2Cdn(request, env, auth);
        return opsJson(request, env, res.body, res.status);
      }
      if (
        url.pathname === "/v1/ops/storage/r2/audit-orphans" &&
        request.method === "POST"
      ) {
        const denied = requireRoles(["engineer"]);
        if (denied) return denied;
        const res = await auditR2Orphans(env, auth);
        return opsJson(request, env, res.body, res.status);
      }

      if (url.pathname === "/v1/ops/storage/ia" && request.method === "GET") {
        return opsJson(request, env, await getListIaPayload(env));
      }
      if (
        url.pathname === "/v1/ops/storage/ia/sync" &&
        request.method === "POST"
      ) {
        const denied = requireRoles(["engineer"]);
        if (denied) return denied;
        const res = await syncIaLibrary(request, env, auth);
        return opsJson(request, env, res.body, res.status);
      }
      if (
        url.pathname === "/v1/ops/storage/ia/upload" &&
        request.method === "POST"
      ) {
        const denied = requireRoles(["engineer"]);
        if (denied) return denied;
        const res = await iaDirectUpload(request, env, auth);
        return opsJson(request, env, res.body, res.status);
      }
      const iaMetaMatch = url.pathname.match(
        /^\/v1\/ops\/storage\/ia\/items\/([^/]+)\/metadata$/
      );
      if (iaMetaMatch && request.method === "POST") {
        const denied = requireRoles(["engineer"]);
        if (denied) return denied;
        const res = await patchIaMetadata(request, env, auth, iaMetaMatch[1]);
        return opsJson(request, env, res.body, res.status);
      }
      const iaFileMatch = url.pathname.match(
        /^\/v1\/ops\/storage\/ia\/items\/([^/]+)\/file$/
      );
      if (iaFileMatch && request.method === "DELETE") {
        const denied = requireRoles(["engineer"]);
        if (denied) return denied;
        const res = await deleteIaFileRoute(request, env, auth, iaFileMatch[1]);
        return opsJson(request, env, res.body, res.status);
      }
      const iaDetailMatch = url.pathname.match(
        /^\/v1\/ops\/storage\/ia\/items\/([^/]+)$/
      );
      if (iaDetailMatch && request.method === "GET") {
        const res = await getIaItemDetail(env, iaDetailMatch[1]);
        return opsJson(request, env, res.body, res.status);
      }

      if (
        url.pathname === "/v1/ops/storage/mirror" &&
        request.method === "POST"
      ) {
        const denied = requireRoles(["engineer"]);
        if (denied) return denied;
        const res = await startMirrorJob(request, env, auth);
        return opsJson(request, env, res.body, res.status);
      }
      if (url.pathname === "/v1/ops/storage/jobs" && request.method === "GET") {
        return opsJson(request, env, await getListMirrorJobsPayload(env));
      }

      return opsJson(request, env, { error: "Not found" }, 404);
    }

    return Response.json({ error: "Not found" }, { status: 404 });
  },

  async queue(batch: MessageBatch<OpsQueueMessage>, env: OpsEnv): Promise<void> {
    await handleOpsQueue(batch, env);
  },

  // Daily 00:15 UTC cron:
  // 1) Expire timed locks/suspensions & refresh KV
  // 2) Auto-purge soft-deleted content past soft_delete_purge_at
  // 3) Expire decayed 90-day creator strikes & refresh quotas
  // 4) Roll up yesterday's Analytics Engine metrics into ops.analytics_daily_rollups
  async scheduled(_event: ScheduledEvent, env: OpsEnv): Promise<void> {
    const now = Date.now();
    const expired = await dbQuery<{ id: string; user_id: string }>(
      env,
      `SELECT id, user_id FROM ops.moderation_actions
       WHERE status = 'active' AND expires_at IS NOT NULL AND expires_at <= $1
       LIMIT 100`,
      [now]
    );

    const affectedUsers = new Set<string>();
    for (const row of expired) {
      await dbExec(
        env,
        `UPDATE ops.moderation_actions SET status = 'expired' WHERE id = $1`,
        [row.id]
      );
      affectedUsers.add(row.user_id);
    }

    const lapsedLocks = await dbQuery<{ user_id: string }>(
      env,
      `SELECT user_id FROM ops.user_locks
       WHERE is_banned = TRUE AND banned_until IS NOT NULL AND banned_until <= $1
       LIMIT 100`,
      [now]
    );
    for (const row of lapsedLocks) affectedUsers.add(row.user_id);

    for (const userId of affectedUsers) {
      const lockRow = await dbOne<{ locked_permissions_json: unknown }>(
        env,
        `SELECT locked_permissions_json FROM ops.user_locks WHERE user_id = $1`,
        [userId]
      );
      const parsed = asJsonRecord(lockRow?.locked_permissions_json);
      const active: Record<string, number> = {};
      for (const [k, exp] of Object.entries(parsed)) {
        if (typeof exp === "number" && (exp === 0 || exp > now)) {
          active[k] = exp;
        }
      }

      await dbExec(
        env,
        `UPDATE ops.user_locks
         SET is_banned = CASE WHEN banned_until IS NOT NULL AND banned_until <= $1 THEN FALSE ELSE is_banned END,
             banned_until = CASE WHEN banned_until IS NOT NULL AND banned_until <= $1 THEN NULL ELSE banned_until END,
             locked_permissions_json = $3::jsonb,
             updated_at = $1
         WHERE user_id = $2`,
        [now, userId, JSON.stringify(active)]
      );
      await syncUserLockToKv(env, userId);
    }

    // 2) Auto-purge soft-deleted content past 30-day appeal window
    const purgeRows = await dbQuery<{
      id: string;
      r2_object_key: string | null;
      active_url: string;
      primary_url: string;
      mirror_url: string | null;
    }>(
      env,
      `SELECT id, r2_object_key, active_url, primary_url, mirror_url
       FROM ops.content_catalog_index
       WHERE visibility = 'hidden'
         AND soft_delete_purge_at IS NOT NULL
         AND soft_delete_purge_at <= $1
       LIMIT 50`,
      [now]
    );
    for (const item of purgeRows) {
      if (item.r2_object_key) {
        await env.MAIN_R2.delete(item.r2_object_key).catch(() => undefined);
      }
      await dbExec(
        env,
        `UPDATE ops.content_catalog_index
         SET visibility = 'hard_deleted', soft_delete_purge_at = NULL, updated_at = $1
         WHERE id = $2`,
        [now, item.id]
      );
      await purgeMediaUrls(env, [
        item.active_url,
        item.primary_url,
        item.mirror_url,
      ]);
    }
    if (purgeRows.length > 0) {
      await syncContentOverridesToKv(env);
    }

    // 3) Expire decayed 90-day creator strikes
    const decayedCreators = await dbQuery<{ creator_id: string }>(
      env,
      `SELECT DISTINCT creator_id FROM ops.creator_strikes
       WHERE status = 'active' AND expires_at IS NOT NULL AND expires_at <= $1
       LIMIT 100`,
      [now]
    );
    for (const c of decayedCreators) {
      await recomputeActiveStrikes(env, c.creator_id);
    }

    console.log(
      JSON.stringify({
        event: "ops_cron_complete",
        expiredActions: expired.length,
        syncedUsers: affectedUsers.size,
        purgedContent: purgeRows.length,
        decayedStrikeCreators: decayedCreators.length,
      })
    );

    // 4) Daily analytics rollup to YugabyteDB
    try {
      await rollupYesterdayAnalytics(env);
    } catch (err) {
      console.error(
        JSON.stringify({
          event: "analytics_rollup_failed",
          error: err instanceof Error ? err.message : String(err),
        })
      );
    }
  },
};
