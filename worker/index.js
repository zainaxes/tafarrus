import { databaseFetch, primary, aeonRest } from './aeonRest.js';
import { aeonCorpus } from './aeonCorpus.js';
import { marketingRedirect } from '../shared/marketingRoutes.js';
import { maybeHandleMaintenanceRequest } from '../shared/maintenancePage.js';
import {
  handleAutoplayQueueApi,
  handleEmbedBackfillApi,
  handleEmbedItemApi,
  handleEventsBatchApi,
  handleHomeFeedApi,
  handleHybridSearchApi,
  handleImportTasteApi,
  handleSeedTasteApi,
  handleTrendingNowApi,
  runEmbeddingBackfillBatch,
} from './recEngine.js';
import {
  handleClipByIdApi,
  handleClipsSignalsApi,
  handleImportCommitApi,
  handleImportMatchApi,
  handleImportParseApi,
  handleLamhatEventsApi,
  handleLamhatFeedApi,
} from './lamhatAndImport.js';
import {
  handleClipLikeToggleApi,
  handleClipsCursorFeedApi,
  handleClipViewsBatchApi,
} from './clipsV2Routes.js';
import {
  handleBlendApi,
  handleCreatorStudioApi,
  handleHalqahApi,
  handleRecapApi,
} from './socialRoutes.js';
import { handleV1Preflight, v1Json } from './authMiddleware.js';
import { handleBetterAuthRequest } from './betterAuth.js';
import { handleStreamV1 } from './streamProxy.js';
import {
  handleAdminModerateTrack,
  handleCreateReport,
  handleCreatorSyncDerive,
  handleCreatorUpload,
} from './creatorUpload.js';
import { handleAccountDeletionRequest, handleLibraryV1Route } from './libraryRoutes.js';
import { handleVaultRoute } from './vaultRoutes.js';
import { handleNotificationRoute } from './notificationRoutes.js';
import { handleDaroodRoute, runDailyDaroodRollup } from './daroodRoutes.js';
import { handleForgivingSearchApi } from './searchRoutes.js';
import { handleAdminMlopsRoute, runNightlyMlTuner } from './mlTunerCron.js';
import {
  handleAdminExperimentsRoute,
  handleExperimentAssignments,
  runHourlyExperimentKillswitch,
} from './experiments.js';
import { handleMintStreamToken, verifyHotlinkAndStreamAccess } from './streamGuard.js';
import { handleBillingV1Route } from './billingRoutes.js';
import { withEdgeSwrCache } from './edgeCache.js';
import { handlePhaseUpgradeRoutes } from './phaseUpgradeRoutes.js';
import { handleRecommenderRoutes } from './src/recommender/routes.ts';
import { handleLyricsV2Api } from './lyricsEngine.js';
import { runTrendAndMaintenanceCron } from './src/recommender/trendCron.ts';
import { handlePlaylistsRoutes } from './src/playlists.ts';
import { handleCollectionRoutes } from './src/collection.ts';
import { handleExploreAndMixRoutes, recomputeCharts } from './src/explore.ts';
import { handleCategoryFeedApi } from './routes/categoryFeed.js';
import {
  handleSocialCornerPublicRoute,
  handleSuperAdminRoute,
} from './routes/socialCorner.js';
import {
  handleCreatorAdminRoute,
  isCreatorAdminPath,
} from './routes/creatorAdmin.js';
import {
  drainOpsJobs,
  handleOpsControlPlaneRoute,
  loadAuthoritativeRuntimeConfig,
} from './routes/opsControlPlane.js';
import { requireAuth as verifyConnectAuth } from './authMiddleware.js';
import { handleLlmsTxtRoute } from './routes/llmsTxt.js';
import { handlePodcastRssRoute } from './routes/podcastRss.js';
import { flushIndexNowQueue, handleIndexNowKeyFile } from './routes/indexnowWorker.js';
import {
  handleWorkerSitemapIndex,
  handleWorkerSitemapIndexHead,
  handleWorkerSitemapPart,
  handleWorkerSitemapPartHead,
} from './routes/sitemaps.js';
import {
  buildRouteSeo,
  buildCreatorRouteSeo,
  injectSeoHtml,
  isCleanScholarSlug,
} from './middleware/seoSsr.js';
import { catalogue } from './routes/catalogue.js';
import { cleanupAbandonedUploads, handleStudioUploadsRoutes } from './routes/studioUploads.js';
import {
  handleTelemetryStudioRoutes,
  runTelemetryMaintenanceCron,
} from './routes/telemetryStudio.js';
import { handleContentReportApi, handleUserBlocksApi } from './routes/moderation.js';
import { handleTelegramWebhook } from './routes/telegramAdmin.js';
import { handleVoiceSearchApi } from './routes/voiceSearch.js';
import { buildScopedCorsHeaders, handleCorsPreflight, withCors } from './cors.js';
import { checkRateLimit } from './rateLimit.js';
import { handleTadabburWorkerRequest, buildTadabburCorsHeaders } from '../src/worker/tadabbur/index.ts';
import { handleIdentifyAudioApi } from './src/identify/route.ts';
import { onRequest as handleReleasesLatest } from '../functions/releases/latest.json.js';
import { onRequestGet as handleCheckUpdate, onRequestHead as handleCheckUpdateHead } from '../functions/api/check-update.js';
import { onRequest as handleSbProxy } from '../functions/api/sb/[[path]].js';
import { onRequest as handleAdminProxy } from '../functions/api/admin/[[path]].js';
import { buildTypoRedirectResponse } from '../shared/domains.js';
import { getSeoRuleResponse } from './middleware/opsEdgeGuard.js';
export { HalqahRoomDO } from './halqahRoomDO.js';
export { UserConnectDO } from './userConnectDO.js';
import {
  SITE_ORIGIN,
  CORS_HEADERS,
  SECURITY_HEADERS,
  buildHtmlSecurityHeaders,
  applyHtmlSecurityHeaders,
  ALLOWED_MEDIA_HOST_SUFFIXES,
  UUID_REGEX,
  jsonResponse,
  readR2Json,
  parseAllowlistedUrl,
  fetchWithSafeRedirects,
  getSupabaseRestConfig,
  querySupabaseRest,
} from './middleware/edgeSecurity.js';
import {
  handleImageProxy,
  handleMediaProxy,
  handleArchiveBookMetadata,
} from './routes/mediaProxy.js';
import {
  edgeDetectSurah,
  edgePickQuranReciterId,
  handlePatchDurationApi,
  handleOnboardingScholarsApi,
  handleOnboardingLanguagesApi,
  handlePersonalizedFeedApi,
} from './routes/onboardingLegacy.js';
import {
  handleSitemaps,
  resolveRouteSeo,
  CREATOR_STUDIO_PREFIXES,
  isKnownWorkerSpaPath,
  isNoIndexWorkerPath,
  injectSeoIntoHtml,
} from './routes/legacySeo.js';
import {
  handleBookCoverApi,
  handleOtaManifestApi,
} from './routes/bookCoverAndOta.js';
import { handleDonateRoute } from './routes/donate.js';
import { handleSupportTierRoute } from './routes/supportTier.js';

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const { pathname } = url;
    const isApiRoute = pathname === '/api' || pathname.startsWith('/api/');
    if (pathname.startsWith('/api/catalog/v1/')) {
      const headers=buildTadabburCorsHeaders(request,env);
      if(request.method==='OPTIONS') return new Response(null,{status:204,headers});
      if(!primary(env)) return Response.json({code:'CATALOG_DISABLED'},{status:503,headers});
      const rate=checkRateLimit(request,{bucket:'catalog',maxRequests:180,windowMs:60000});
      if(!rate.allowed) return rate.response;
      const path=pathname.slice('/api/catalog/v1/'.length)+url.search;
      const res=await aeonRest(env,path,{method:request.method,headers:{accept:request.headers.get('accept')||''},
        body:request.method==='POST'?await request.text():undefined},'public');
      for(const [name,value] of Object.entries(headers)) res.headers.set(name,value);
      return res;
    }

    // Phase 3: Standalone Tadabbur Edge Knowledge Engine (/api/tadabbur/*)
    // Mounted before generic CORS so strict TADABBUR_ALLOWED_ORIGINS rules stay intact.
    if (pathname === '/api/tadabbur' || pathname.startsWith('/api/tadabbur/')) {
      if (primary(env)) env = {...env,TADABBUR_DB:aeonCorpus(env)};
      if (
        request.method === 'POST' &&
        (pathname === '/api/tadabbur/masail/search' ||
          pathname === '/api/tadabbur/hadith/search' ||
          pathname === '/api/tadabbur/hadith/translations/search' ||
          pathname === '/api/tadabbur/verify' ||
          pathname === '/api/tadabbur/search/unified')
      ) {
        const rl = checkRateLimit(request, { bucket: 'tadabbur_search', maxRequests: 60, windowMs: 60_000 });
        if (rl && !rl.allowed) {
          const headers = new Headers(rl.response.headers);
          Object.entries(buildTadabburCorsHeaders(request, env)).forEach(([k, v]) => headers.set(k, v));
          return new Response(rl.response.body, { status: rl.response.status, headers });
        }
      }
      const tadabburRes = await handleTadabburWorkerRequest(request, env);
      if (tadabburRes) {
        return tadabburRes;
      }
    }

    if (pathname === '/api/identify/audio') {
      return handleIdentifyAudioApi(request, env);
    }

    if (request.method === 'OPTIONS') {
      if (
        pathname.startsWith('/api/v1/') ||
        pathname === '/api/search/voice' ||
        pathname === '/api/reports' ||
        pathname === '/api/telemetry/batch' ||
        pathname.startsWith('/api/engage/') ||
        pathname.startsWith('/api/studio/') ||
        pathname.startsWith('/api/admin/') ||
        pathname.startsWith('/api/ops/')
      ) {
        return handleV1Preflight(request, env);
      }
      if (
        pathname.startsWith('/r2/') ||
        pathname.startsWith('/clips-bg/') ||
        pathname.startsWith('/portraits/')
      ) {
        return new Response(null, {
          status: 204,
          headers: buildScopedCorsHeaders(request, env, {
            'Cross-Origin-Resource-Policy': 'cross-origin',
            'Access-Control-Max-Age': '86400',
          }),
        });
      }
      return handleCorsPreflight(request, env);
    }

    let rateLimitHeaders = null;
    if (isApiRoute) {
      let rl = null;
      if (pathname === '/api/search') {
        rl = checkRateLimit(request, { bucket: 'search', maxRequests: 60, windowMs: 60_000 });
      } else if (pathname === '/api/events/batch') {
        rl = checkRateLimit(request, { bucket: 'events_batch', maxRequests: 120, windowMs: 60_000 });
      } else if (pathname.startsWith('/api/lyrics/')) {
        rl = checkRateLimit(request, { bucket: 'lyrics', maxRequests: 60, windowMs: 60_000 });
      } else if (pathname === '/api/v1/account-deletion-request') {
        rl = checkRateLimit(request, { bucket: 'account_deletion_req', maxRequests: 5, windowMs: 600_000 });
      } else if (pathname === '/api/v1/blocks' || pathname.startsWith('/api/v1/blocks/')) {
        rl = checkRateLimit(request, { bucket: 'user_blocks', maxRequests: 60, windowMs: 60_000 });
      } else if (pathname.startsWith('/api/stream/') || pathname.startsWith('/api/v1/stream/')) {
        if (!request.headers.get('range')) {
          rl = checkRateLimit(request, { bucket: 'stream', maxRequests: 300, windowMs: 60_000 });
        }
      }
      if (rl && !rl.allowed) {
        return withCors(request, rl.response, env);
      }
      if (rl?.headers) {
        rateLimitHeaders = rl.headers;
      }
    }

    try {
      let res = await routeWorkerRequest(request, env, ctx, url, pathname);
      if (isApiRoute && res && res.status !== 101 && !res.webSocket) {
        const resCt = (res.headers.get('content-type') || '').toLowerCase();
        if (resCt.includes('text/html')) {
          res = new Response(JSON.stringify({ ok: false, error: 'Not found' }), {
            status: 404,
            headers: {
              'Content-Type': 'application/json; charset=utf-8',
              'Cache-Control': 'no-store',
              ...SECURITY_HEADERS,
            },
          });
        }
        res = withCors(request, res, env);
        if (rateLimitHeaders) {
          const h = new Headers(res.headers);
          Object.entries(rateLimitHeaders).forEach(([k, v]) => h.set(k, v));
          res = new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
        }
      }
      return res;
    } catch {
      if (isApiRoute) {
        return withCors(
          request,
          new Response(JSON.stringify({ ok: false, error: 'Internal server error' }), {
            status: 500,
            headers: {
              'Content-Type': 'application/json; charset=utf-8',
              'Cache-Control': 'no-store',
              ...SECURITY_HEADERS,
            },
          }),
          env
        );
      }
      return new Response('Internal server error', { status: 500 });
    }
  },

  async scheduled(event, env, ctx) {
    const cron = String(event?.cron || '');
    // Hourly A/B experiment regression auto-killswitch + durable ops_jobs drainer
    if (cron === '0 * * * *' || !cron) {
      ctx.waitUntil(runHourlyExperimentKillswitch(env));
      ctx.waitUntil(drainOpsJobs(env, 25));
    }
    // 6-hour Trend Radar + Hijri Context + Charts Recompute + Embedding Backfill + Orphan Upload Cleanup + Nightly Maintenance
    if (cron === '0 */6 * * *' || cron === '0 3 * * *' || !cron) {
      ctx.waitUntil(runTrendAndMaintenanceCron(env, cron));
      ctx.waitUntil(runTelemetryMaintenanceCron(env));
      ctx.waitUntil(recomputeCharts(env));
      ctx.waitUntil(runEmbeddingBackfillBatch(env, 120));
      ctx.waitUntil(flushIndexNowQueue(env));
      ctx.waitUntil(cleanupAbandonedUploads(env));
    }
    // Nightly (03:00 UTC) off-policy clipped SNIPS + 95% CRM LCB ranking weight tuner
    if (cron === '0 3 * * *') {
      ctx.waitUntil(runNightlyMlTuner(env));
    }
    // Daily 00:00 PKT (19:00 UTC) 1 Billion Darood Shareef Top 11 snapshot rollup
    if (cron === '0 19 * * *') {
      ctx.waitUntil(runDailyDaroodRollup(env));
    }
  },
};

async function checkSupabaseConnectivity(env) {
  const { url, key } = getSupabaseRestConfig(env);
  const effectiveKey = String(env?.SUPABASE_SERVICE_ROLE_KEY || key || '').trim();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);
  try {
    const res = await databaseFetch(env, `${url}/rest/v1/reciters?select=id&limit=1`, {
      method: 'GET',
      headers: {
        apikey: effectiveKey,
        Authorization: `Bearer ${effectiveKey}`,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function routeWorkerRequest(request, env, ctx, url, pathname) {
  const hostname = url.hostname.toLowerCase();

    // Block public access to internal scratch exports
    if (pathname === '/assets/aistudio' || pathname.startsWith('/assets/aistudio/')) {
      return new Response('Not Found', {
        status: 404,
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'no-store',
          'X-Robots-Tag': 'noindex, nofollow',
          ...SECURITY_HEADERS,
        },
      });
    }

    // Serve self-hosted maintenance fonts directly across all hosts without domain redirects
    if (pathname.startsWith('/fonts/horizon/') && (request.method === 'GET' || request.method === 'HEAD')) {
      const fontRes = await env.ASSETS.fetch(request);
      if (fontRes.ok || fontRes.status === 304) {
        const headers = new Headers(fontRes.headers);
        headers.set('Access-Control-Allow-Origin', '*');
        headers.set('Cache-Control', 'public, max-age=31536000, immutable');
        return new Response(request.method === 'HEAD' || fontRes.status === 304 ? null : fontRes.body, {
          status: fontRes.status,
          headers,
        });
      }
    }

    // Active maintenance gate across main web player, marketing site, and all web redirects
    const maintenanceResp = maybeHandleMaintenanceRequest(request, env, pathname);
    if (maintenanceResp) {
      return maintenanceResp;
    }

    // Redirect typo domains (tafarrus.com -> taffarus.com) when enabled
    if (!pathname.startsWith('/api/') && (request.method === 'GET' || request.method === 'HEAD')) {
      const typoRedirect = buildTypoRedirectResponse(request, env);
      if (typoRedirect) return typoRedirect;

      if (request.method === 'GET' && env?.OPS_KV) {
        const seoRule = await getSeoRuleResponse(env, url.pathname);
        if (seoRule instanceof Response) return seoRule;
      }
    }

    // Redirect www.taffarus.com -> taffarus.com and legacy creators.taffarus.com -> creator.taffarus.com
    if (hostname === 'www.taffarus.com' && !pathname.startsWith('/api/')) {
      return Response.redirect(`${SITE_ORIGIN}${pathname}${url.search}`, 301);
    }
    if (hostname === 'creators.taffarus.com' && !pathname.startsWith('/api/')) {
      return Response.redirect(`https://creator.taffarus.com${pathname}${url.search}`, 301);
    }

    // Isolate Creator Studio PWA manifest & Service Worker from the listener app
    if (hostname === 'creator.taffarus.com' && (request.method === 'GET' || request.method === 'HEAD')) {
      if (pathname === '/manifest.json') {
        const res = await env.ASSETS.fetch(new Request(new URL('/creator-manifest.json', url.origin).toString(), request));
        const headers = new Headers(res.headers);
        headers.set('Content-Type', 'application/manifest+json; charset=utf-8');
        headers.set('Cache-Control', 'public, max-age=300');
        headers.set('Vary', 'Host');
        return new Response(request.method === 'HEAD' || res.status === 304 ? null : res.body, {
          status: res.ok ? 200 : res.status,
          headers,
        });
      }
      if (pathname === '/sw.js') {
        const res = await env.ASSETS.fetch(new Request(new URL('/creator-sw.js', url.origin).toString(), request));
        const headers = new Headers(res.headers);
        headers.set('Content-Type', 'application/javascript; charset=utf-8');
        headers.set('Cache-Control', 'no-cache, no-store, must-revalidate');
        headers.set('Vary', 'Host');
        return new Response(request.method === 'HEAD' || res.status === 304 ? null : res.body, {
          status: res.ok ? 200 : res.status,
          headers,
        });
      }
    }

    // Unified release manifest & same-origin Supabase / Admin Edge proxies (shared with Pages Functions)
    if (pathname === '/releases/latest.json') {
      return handleReleasesLatest({
        request,
        env,
        ctx,
        waitUntil: typeof ctx?.waitUntil === 'function' ? (p) => ctx.waitUntil(p) : undefined,
      });
    }
    if (pathname === '/api/sb' || pathname.startsWith('/api/sb/')) {
      return handleSbProxy({ request, env, ctx });
    }
    if (pathname.startsWith('/api/social/')) {
      const socialRes = await handleSocialCornerPublicRoute(request, env, pathname, url);
      if (socialRes) return socialRes;
    }
    if (pathname === '/api/ops' || pathname.startsWith('/api/ops/')) {
      const opsRes = await handleOpsControlPlaneRoute(request, env, pathname, url);
      if (opsRes) return opsRes;
    }
    if (pathname === '/api/admin' || pathname.startsWith('/api/admin/')) {
      if (isCreatorAdminPath(pathname)) {
        const creatorAdminRes = await handleCreatorAdminRoute(request, env, pathname, url);
        if (creatorAdminRes) return creatorAdminRes;
      }
      const superAdminRes = await handleSuperAdminRoute(request, env, pathname, url);
      if (superAdminRes) return superAdminRes;
      return handleAdminProxy({ request, env, ctx });
    }

    if (pathname === '/.well-known/apple-app-site-association' || pathname === '/.well-known/assetlinks.json') {
      const wkRes = await env.ASSETS.fetch(request);
      const wkCt = (wkRes.headers.get('content-type') || '').toLowerCase();
      if ((!wkRes.ok && wkRes.status !== 304) || wkCt.includes('text/html')) {
        return jsonResponse({ ok: false, error: 'Not found' }, 404, 0);
      }
      const headers = new Headers(wkRes.headers);
      headers.set('Content-Type', 'application/json; charset=utf-8');
      headers.set('Cache-Control', 'public, max-age=3600');
      Object.entries(SECURITY_HEADERS).forEach(([k, v]) => headers.set(k, v));
      return new Response(request.method === 'HEAD' || wkRes.status === 304 ? null : wkRes.body, { status: wkRes.status === 304 ? 304 : 200, headers });
    }

    if (pathname === '/llms.txt' && !hostname.startsWith('creator.')) {
      return handleLlmsTxtRoute();
    }

    // The historical profile URL still appears in Google's discovery report.
    if (hostname === 'taffarus.com' && /^\/scholar\/saqib-raza-mustafai\/?$/.test(pathname) &&
        (request.method === 'GET' || request.method === 'HEAD')) {
      return Response.redirect('https://taffarus.com/scholar/saqib-raza-mustafai-2' + url.search, 301);
    }

    if (hostname === 'taffarus.com' && pathname.startsWith('/catalogue/') &&
        (request.method === 'GET' || request.method === 'HEAD')) {
      return catalogue(request, env.ASSETS);
    }

    const indexNowRes = handleIndexNowKeyFile(request, env);
    if (indexNowRes) {
      return indexNowRes;
    }

    if (pathname === '/rss/podcast.xml' && !hostname.startsWith('creator.')) {
      return handlePodcastRssRoute({ request, env, waitUntil: ctx.waitUntil.bind(ctx) });
    }

    if ((pathname === '/sitemap.xml' || pathname === '/sitemap-index.xml') && !hostname.startsWith('creator.')) {
      const sitemapCtx = { request, env, waitUntil: ctx.waitUntil.bind(ctx) };
      return request.method === 'HEAD'
        ? handleWorkerSitemapIndexHead(sitemapCtx)
        : handleWorkerSitemapIndex(sitemapCtx);
    }

    if (pathname.startsWith('/sitemaps/') && !hostname.startsWith('creator.')) {
      const part = pathname.slice('/sitemaps/'.length);
      const partCtx = {
        request,
        env,
        params: { part },
        waitUntil: ctx.waitUntil.bind(ctx),
      };
      return request.method === 'HEAD'
        ? handleWorkerSitemapPartHead(partCtx)
        : handleWorkerSitemapPart(partCtx);
    }

    // Main-host canonical alias redirects & static legal pages (/privacy, /terms)
    if (!hostname.startsWith('creator.') && !hostname.startsWith('creators.')) {
      const normMainPath = pathname.replace(/\/+$/, '') || '/';
      if (
        (normMainPath === '/donate.html' ||
          normMainPath === '/donation' ||
          normMainPath === '/donations') &&
        (request.method === 'GET' || request.method === 'HEAD')
      ) {
        return new Response(null, {
          status: 301,
          headers: {
            Location: `${SITE_ORIGIN}/donate${url.search}`,
            'Cache-Control': 'private, no-store, no-cache, must-revalidate, max-age=0',
          },
        });
      }
      if (normMainPath === '/donate' && (request.method === 'GET' || request.method === 'HEAD')) {
        return handleDonateRoute(request, env, url);
      }
      const mainRedirects = {
        '/privacy.html': '/privacy',
        '/terms.html': '/terms',
        '/about.html': '/about',
        '/dmca.html': '/dmca',
        '/contact.html': '/contact',
        '/creator-guidelines.html': '/creator-guidelines',
        '/help.html': '/help',
        '/faq': '/help',
        '/methodology.html': '/methodology',
        '/editorial-standards': '/methodology',
        '/report.html': '/report',
        '/corrections': '/report',
        '/open-source.html': '/open-source',
        '/credits': '/open-source',
        '/support.html': '/support',
        '/account-deletion.html': '/account-deletion',
        '/delete-account': '/account-deletion',
        '/privacy-policy': '/privacy',
        '/terms-and-conditions': '/terms',
        '/copyright': '/dmca',
        '/license': '/dmca',
        '/creators': 'https://creator.taffarus.com/',
        '/radio': '/radios',
        '/category/radio': '/radios',
      };
      if (mainRedirects[normMainPath]) {
        const dest = mainRedirects[normMainPath];
        return Response.redirect(dest.startsWith('http') ? dest : `${SITE_ORIGIN}${dest}`, 301);
      }
      if (normMainPath.startsWith('/category/')) {
        const catSlug = normMainPath.slice('/category/'.length).toLowerCase();
        if (['quran', 'naats', 'bayans', 'books', 'azkar', 'nasheeds', 'radios'].includes(catSlug)) {
          return Response.redirect(`${SITE_ORIGIN}/${catSlug}`, 301);
        }
      }
      const standaloneDocs = new Set([
        '/privacy',
        '/terms',
        '/account-deletion',
        '/about',
        '/dmca',
        '/contact',
        '/creator-guidelines',
        '/help',
        '/methodology',
        '/report',
        '/open-source',
        '/support',
      ]);
      if ((request.method === 'GET' || request.method === 'HEAD') && standaloneDocs.has(normMainPath)) {
        const assetMethod = request.method === 'HEAD' ? 'GET' : request.method;
        const assetReqHeaders = new Headers(request.headers);
        assetReqHeaders.delete('if-none-match');
        assetReqHeaders.delete('if-modified-since');
        let legalRes = await env.ASSETS.fetch(
          new Request(new URL(normMainPath, url.origin).toString(), {
            method: assetMethod,
            headers: assetReqHeaders,
          })
        );
        if (legalRes.status >= 300 && legalRes.status < 400) {
          const loc = legalRes.headers.get('location');
          if (loc) {
            legalRes = await env.ASSETS.fetch(
              new Request(new URL(loc, url.origin).toString(), {
                method: assetMethod,
                headers: assetReqHeaders,
              })
            );
          }
        }
        if (legalRes.ok) {
          const headers = new Headers(legalRes.headers);
          Object.entries(buildHtmlSecurityHeaders(false)).forEach(([k, v]) => headers.set(k, v));
          headers.set('Content-Type', 'text/html; charset=utf-8');
          headers.set('Cache-Control', 'public, max-age=0, must-revalidate');
          return new Response(request.method === 'HEAD' ? null : legalRes.body, {
            status: 200,
            headers,
          });
        }
      }
    }

    if (pathname === '/api/support-tier' && (request.method === 'GET' || request.method === 'HEAD')) {
      return handleSupportTierRoute(request);
    }

    if (pathname === '/api/health') {
      const dbConnected = await checkSupabaseConnectivity(env);
      const r2Connected = Boolean(env.LAWAIH_R2);
      return new Response(
        JSON.stringify(
          {
            ok: dbConnected,
            app: 'Taffarus',
            apiVersion: 'v1',
            r2Connected,
            dbConnected,
          },
          null,
          2
        ),
        {
          status: dbConnected ? 200 : 503,
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-store',
            ...SECURITY_HEADERS,
          },
        }
      );
    }

    if (pathname === '/api/cookie-consent') {
      return jsonResponse({ success: true }, 200, 0);
    }

    if (pathname === '/api/noop') {
      return jsonResponse({ ok: true }, 200, 0);
    }

    // Serve static marketing wp-content & wp-includes assets cleanly
    const normMarketingPath = pathname.replace(/\/+$/, '') || '/';
    if (pathname.startsWith('/wp-content/') || pathname.startsWith('/wp-includes/')) {
      const assetUrl = new URL(`/marketing${pathname}${url.search}`, url.origin);
      const assetRes = await env.ASSETS.fetch(new Request(assetUrl.toString(), request));
      const assetCt = (assetRes.headers.get('content-type') || '').toLowerCase();
      if ((assetRes.ok || assetRes.status === 304) && !assetCt.includes('text/html')) {
        return assetRes;
      }
      return new Response(
        '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"/><title>404 — Not Found | Taffarus</title><meta name="robots" content="noindex, follow"/></head><body style="background:#162424;color:#E5E5E7;font-family:sans-serif;padding:48px"><h1>404 — Page not found</h1><p><a href="https://creator.taffarus.com/" style="color:#6FB3B3">Back to Taffarus</a></p></body></html>',
        { status: 404, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, follow', ...SECURITY_HEADERS } }
      );
    }
    if (
      pathname.startsWith('/marketing/wp-content/') ||
      pathname.startsWith('/marketing/wp-includes/')
    ) {
      const assetRes = await env.ASSETS.fetch(request);
      const assetCt = (assetRes.headers.get('content-type') || '').toLowerCase();
      if ((assetRes.ok || assetRes.status === 304) && !assetCt.includes('text/html')) {
        return assetRes;
      }
      return new Response(
        '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"/><title>404 — Not Found | Taffarus</title><meta name="robots" content="noindex, follow"/></head><body style="background:#162424;color:#E5E5E7;font-family:sans-serif;padding:48px"><h1>404 — Page not found</h1><p><a href="https://creator.taffarus.com/" style="color:#6FB3B3">Back to Taffarus</a></p></body></html>',
        { status: 404, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, follow', ...SECURITY_HEADERS } }
      );
    }

    const redirect = marketingRedirect(request, url);
    if (redirect) return redirect;

    // Serve the clean static marketing site & redirects on creator.taffarus.com
    if (
      hostname === 'creator.taffarus.com' &&
      (request.method === 'GET' || request.method === 'HEAD') &&
      !url.searchParams.has('code') &&
      !url.searchParams.has('error')
    ) {
      const creatorRedirects = {
        '/privacy': 'https://taffarus.com/privacy',
        '/privacy-policy': 'https://taffarus.com/privacy',
        '/terms': 'https://taffarus.com/terms',
        '/terms-and-conditions': 'https://taffarus.com/terms',
        '/dmca': 'https://taffarus.com/dmca',
        '/copyright': 'https://taffarus.com/dmca',
        '/license': 'https://taffarus.com/dmca',
        '/legal-notice': 'https://taffarus.com/terms',
        '/legal-notice/index.html': 'https://taffarus.com/terms',
        '/index.html': 'https://creator.taffarus.com/',
        '/marketing': 'https://creator.taffarus.com/',
      };
      if (creatorRedirects[normMarketingPath]) {
        return Response.redirect(creatorRedirects[normMarketingPath], 301);
      }
      if (pathname === '/') {
        const res = await env.ASSETS.fetch(new Request(new URL('/marketing/', url.origin).toString(), request));
        return applyHtmlSecurityHeaders(res, false);
      }
    }

    if (pathname === '/marketing' || pathname === '/marketing/' || pathname.startsWith('/marketing/')) {
      if (pathname === '/marketing' || pathname === '/marketing/' || pathname === '/marketing/index.html') {
        return Response.redirect('https://creator.taffarus.com/', 301);
      }
      if (pathname.startsWith('/marketing/legal-notice')) {
        return Response.redirect('https://taffarus.com/terms', 301);
      }
      const validMarketing = {
        '/marketing/web-player/': '/marketing/web-player/',
      };
      if (validMarketing[pathname]) {
        const res = await env.ASSETS.fetch(new Request(new URL(validMarketing[pathname], url.origin).toString(), request));
        return applyHtmlSecurityHeaders(res, false);
      }
      if (pathname.startsWith('/marketing/assets/')) {
        const assetRes = await env.ASSETS.fetch(request);
        const assetCt = (assetRes.headers.get('content-type') || '').toLowerCase();
        if ((assetRes.ok || assetRes.status === 304) && !assetCt.includes('text/html')) {
          return assetRes;
        }
      }
      return new Response(
        '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"/><title>404 — Not Found | Taffarus</title><meta name="robots" content="noindex, follow"/></head><body style="background:#162424;color:#E5E5E7;font-family:sans-serif;padding:48px"><h1>404 — Page not found</h1><p><a href="https://creator.taffarus.com/" style="color:#6FB3B3">Back to Taffarus</a></p></body></html>',
        { status: 404, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, follow', ...SECURITY_HEADERS } }
      );
    }

    const phaseUpgradeResp = await handlePhaseUpgradeRoutes(request, env, url, CORS_HEADERS);
    if (phaseUpgradeResp) {
      return phaseUpgradeResp;
    }

    const recommenderResp = await handleRecommenderRoutes(request, env, ctx, url, CORS_HEADERS);
    if (recommenderResp) {
      return recommenderResp;
    }

    const playlistsResp = await handlePlaylistsRoutes(request, env, url, CORS_HEADERS);
    if (playlistsResp) {
      return playlistsResp;
    }

    const collectionResp = await handleCollectionRoutes(request, env, url, CORS_HEADERS);
    if (collectionResp) {
      return collectionResp;
    }

    const exploreResp = await handleExploreAndMixRoutes(request, env, ctx, url, CORS_HEADERS);
    if (exploreResp) {
      return exploreResp;
    }

    const categoryFeedResp = await handleCategoryFeedApi(request, env, ctx, url, CORS_HEADERS);
    if (categoryFeedResp) {
      return categoryFeedResp;
    }

    // -------------------------------------------------------------------------
    // Phase 0 + Phase 6: Locked /api/v1/* Backend Foundation, MLOps & Billing
    // -------------------------------------------------------------------------
    if (pathname.startsWith('/api/v1/')) {
      if (pathname === '/api/v1/config') {
        const cfg = await loadAuthoritativeRuntimeConfig(env);
        return jsonResponse({ ok: true, courses_enabled: Boolean(cfg?.feature_flags?.courses_enabled), ...cfg }, 200, 30);
      }

      // Phase 6: Short-lived HMAC-SHA256 stream token minting
      if (pathname.startsWith('/api/v1/stream/token/')) {
        const trackId = decodeURIComponent(
          pathname.slice('/api/v1/stream/token/'.length).split('/')[0] || ''
        ).trim();
        return handleMintStreamToken(request, env, trackId);
      }

      // Module 3: Storage-agnostic 3-tier audio streaming proxy
      if (pathname.startsWith('/api/v1/stream/')) {
        const trackId = decodeURIComponent(
          pathname.slice('/api/v1/stream/'.length).split('/')[0] || ''
        ).trim();
        return handleStreamV1(request, env, ctx, trackId);
      }

      // Module 2: Internet Archive IAS3 Creator Upload & Derive Sync
      if (pathname === '/api/v1/creator/upload') {
        return handleCreatorUpload(request, env, ctx);
      }
      const syncDeriveMatch = pathname.match(
        /^\/api\/v1\/creator\/uploads\/([^/]+)\/sync-derive$/
      );
      if (syncDeriveMatch) {
        const trackId = decodeURIComponent(syncDeriveMatch[1] || '').trim();
        return handleCreatorSyncDerive(request, env, ctx, trackId);
      }

      // Phase 6: Ethical Monetization, Webhooks & User-Centric Scholar Payouts
      if (
        pathname.startsWith('/api/v1/billing/') ||
        pathname === '/api/v1/creator/payouts' ||
        pathname === '/api/v1/admin/payouts/run'
      ) {
        return handleBillingV1Route(request, env, pathname, url);
      }

      // Phase 6: Self-Tuning MLOps & Live A/B Experiments
      if (pathname.startsWith('/api/v1/admin/mlops/')) {
        return handleAdminMlopsRoute(request, env, pathname);
      }
      if (pathname === '/api/v1/admin/experiments' || pathname.startsWith('/api/v1/admin/experiments/')) {
        return handleAdminExperimentsRoute(request, env, pathname);
      }
      if (pathname === '/api/v1/experiments/assignments') {
        return handleExperimentAssignments(request, env, url);
      }

      // Module 2: Content Reports & Admin Moderation
      if (pathname === '/api/v1/reports') {
        return handleCreateReport(request, env);
      }
      const modMatch = pathname.match(/^\/api\/v1\/admin\/moderate\/([^/]+)$/);
      if (modMatch) {
        const trackId = decodeURIComponent(modMatch[1] || '').trim();
        return handleAdminModerateTrack(request, env, trackId);
      }

      // Batch 2: Listener-Side Creator / User Blocking
      if (pathname === '/api/v1/blocks' || pathname.startsWith('/api/v1/blocks/')) {
        return handleUserBlocksApi(request, env, pathname);
      }

      // Batch 2: Verified Web Account Deletion Request Intake (Public fallback)
      if (pathname === '/api/v1/account-deletion-request') {
        return handleAccountDeletionRequest(request, env);
      }

      // Module 4: Authenticated User Library, Preferences, Playback State & Account Deletion
      if (pathname === '/api/v1/account' || pathname.startsWith('/api/v1/me/')) {
        return handleLibraryV1Route(request, env, pathname, url);
      }

      return v1Json(request, { ok: false, error: 'Unknown /api/v1 endpoint' }, 404);
    }

    if (pathname === '/api/connect/ws' || pathname === '/api/connect/state') {
      const auth = await verifyConnectAuth(request, env);
      if (!auth.ok) return auth.response;
      const userId = auth.user.id;
      if (!env.USER_CONNECT_DO) {
        return jsonResponse({ error: 'USER_CONNECT_DO binding unavailable' }, 503, 0);
      }
      const id = env.USER_CONNECT_DO.idFromName(userId);
      const stub = env.USER_CONNECT_DO.get(id);
      if (pathname === '/api/connect/ws') {
        return stub.fetch(request);
      }
      const doRes = await stub.fetch(new Request(`https://connect.internal/state?userId=${encodeURIComponent(userId)}`));
      const liveState = doRes.ok ? await doRes.json() : null;
      if (liveState && liveState.track_id) {
        return jsonResponse({ ok: true, source: 'durable_object', state: liveState }, 200, 0);
      }
      // Cold-start fallback from user_playback_state
      const sbRows = await querySupabaseRest(
        env,
        `user_playback_state?user_id=eq.${encodeURIComponent(userId)}&limit=1`
      );
      const persisted = Array.isArray(sbRows) ? sbRows[0] : null;
      return jsonResponse(
        { ok: true, source: persisted ? 'supabase' : 'empty', state: persisted || liveState },
        200,
        0
      );
    }

    if (pathname.startsWith('/api/stream/')) {
      const trackId = decodeURIComponent(pathname.slice('/api/stream/'.length).split('/')[0] || '').trim();
      if (!UUID_REGEX.test(trackId)) {
        return jsonResponse({ error: 'Valid UUID trackId is required' }, 400, 0);
      }
      const rawTier = (url.searchParams.get('tier') || 'medium').toLowerCase();
      const tier = rawTier === 'low' || rawTier === 'high' ? rawTier : 'medium';

      // 1. Try tier-specific R2 object (`audio/<tier>/<trackId>.opus|m4a|mp3`) with full HTTP 206 Range support
      if (env.LAWAIH_R2) {
        const candidateKeys = [
          `audio/${tier}/${trackId}.opus`,
          `audio/${tier}/${trackId}.m4a`,
          `audio/${tier}/${trackId}.mp3`,
          `audio/master/${trackId}.mp3`,
          `audio/${trackId}.mp3`,
        ];
        const rangeHeader = request.headers.get('range');
        for (const r2Key of candidateKeys) {
          let r2Range;
          if (rangeHeader) {
            const m = rangeHeader.match(/^bytes=(\d+)-(\d*)$/);
            if (m) {
              const offset = Number.parseInt(m[1], 10);
              const end = m[2] ? Number.parseInt(m[2], 10) : undefined;
              if (Number.isFinite(offset) && (end === undefined || end >= offset)) {
                r2Range = end !== undefined ? { offset, length: end - offset + 1 } : { offset };
              }
            }
          }
          const obj = await env.LAWAIH_R2.get(r2Key, r2Range ? { range: r2Range } : undefined);
          if (obj) {
            const headers = new Headers({
              ...CORS_HEADERS,
              ...SECURITY_HEADERS,
              'Accept-Ranges': 'bytes',
              'Cache-Control': 'public, max-age=86400',
              'X-Lawaih-Stream-Tier': r2Key.includes(`/${tier}/`) ? tier : 'master',
            });
            obj.writeHttpMetadata(headers);
            if (!headers.get('Content-Type')) {
              headers.set(
                'Content-Type',
                r2Key.endsWith('.opus') ? 'audio/ogg; codecs=opus' : r2Key.endsWith('.m4a') ? 'audio/mp4' : 'audio/mpeg'
              );
            }
            if (r2Range && obj.size) {
              const start = r2Range.offset || 0;
              const end = r2Range.length ? Math.min(obj.size - 1, start + r2Range.length - 1) : obj.size - 1;
              headers.set('Content-Range', `bytes ${start}-${end}/${obj.size}`);
              headers.set('Content-Length', String(end - start + 1));
              return new Response(obj.body, { status: 206, headers });
            }
            if (obj.size) headers.set('Content-Length', String(obj.size));
            return new Response(obj.body, { status: 200, headers });
          }
        }
      }

      // 2. Graceful fallback to canonical Supabase catalog audio URL via safe media proxy
      const rows = await querySupabaseRest(
        env,
        `public_verified_tracks?id=eq.${encodeURIComponent(trackId)}&select=audio_64k_url,audio_320k_url&limit=1`
      );
      const tr = Array.isArray(rows) ? rows[0] : null;
      const fallbackUrl =
        tier === 'low'
          ? tr?.audio_64k_url || tr?.audio_320k_url
          : tr?.audio_320k_url || tr?.audio_64k_url;
      if (!fallbackUrl) {
        return jsonResponse({ error: 'Track audio not found' }, 404, 30);
      }
      const proxyUrl = new URL(`/api/media?url=${encodeURIComponent(fallbackUrl)}`, url.origin);
      const proxyHeaders = new Headers();
      const range = request.headers.get('range');
      if (range) proxyHeaders.set('range', range);
      return handleMediaProxy(new Request(proxyUrl.toString(), { method: request.method, headers: proxyHeaders }), env);
    }

    if (pathname.startsWith('/api/r2-tadabbur/') && env.BOOKS_R2) {
      let key;
      try {
        key = decodeURIComponent(pathname.slice('/api/r2-tadabbur/'.length));
      } catch {
        return jsonResponse({ error: 'Invalid R2 key encoding' }, 400, 0);
      }
      if (!key || key.includes('..') || key.includes('\\') || key.includes('\0') || key.startsWith('/')) {
        return jsonResponse({ error: 'Invalid R2 key' }, 400, 0);
      }
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        return jsonResponse({ error: 'Method not allowed' }, 405, 0);
      }
      const rangeHeader = request.headers.get('range');
      const obj =
        request.method === 'HEAD'
          ? await env.BOOKS_R2.head(key)
          : await env.BOOKS_R2.get(key, rangeHeader ? { range: request.headers } : undefined);
      if (!obj) {
        return jsonResponse({ error: 'Object not found' }, 404, 15);
      }
      const headers = new Headers({
        ...CORS_HEADERS,
        ...SECURITY_HEADERS,
        'Access-Control-Allow-Origin': '*',
        'Cross-Origin-Resource-Policy': 'cross-origin',
        'Accept-Ranges': 'bytes',
        'Cache-Control': key.endsWith('manifest.json') ? 'public, max-age=300' : 'public, max-age=86400',
      });
      if (typeof obj.writeHttpMetadata === 'function') obj.writeHttpMetadata(headers);
      if (!headers.get('Content-Type') || headers.get('Content-Type') === 'application/octet-stream') {
        if (key.endsWith('.json') || key.endsWith('.json.gz')) headers.set('Content-Type', 'application/json; charset=utf-8');
        else if (key.endsWith('.woff2')) headers.set('Content-Type', 'font/woff2');
        else if (key.endsWith('.pdf')) headers.set('Content-Type', 'application/pdf');
      }
      if (obj.httpEtag) headers.set('etag', obj.httpEtag);
      let status = 200;
      if (rangeHeader && obj.range && typeof obj.size === 'number') {
        const start = typeof obj.range.offset === 'number' ? obj.range.offset : 0;
        const length = typeof obj.range.length === 'number' ? obj.range.length : Math.max(0, obj.size - start);
        const end = Math.max(start, start + length - 1);
        headers.set('Content-Range', `bytes ${start}-${end}/${obj.size}`);
        headers.set('Content-Length', String(length));
        status = 206;
      } else if (typeof obj.size === 'number') {
        headers.set('Content-Length', String(obj.size));
      }
      return new Response(request.method === 'HEAD' ? null : obj.body, { status, headers });
    }

    if (pathname === '/api/img') {
      return handleImageProxy(request, env);
    }

    if (pathname === '/api/media') {
      return handleMediaProxy(request, env);
    }

    if (pathname === '/api/archive-book') {
      return handleArchiveBookMetadata(request);
    }

    if (pathname === '/api/radio-proxy') {
      return handleMediaProxy(request, env, { isLiveRadio: true });
    }

    if (pathname.startsWith('/api/lyrics/')) {
      const trackId = decodeURIComponent(pathname.replace(/^\/api\/lyrics\//, '').split('/')[0] || '');
      return handleLyricsV2Api(request, env, ctx, trackId, {
        UUID_REGEX,
        ALLOWED_MEDIA_HOST_SUFFIXES,
        parseAllowlistedUrl,
        fetchWithSafeRedirects,
        getSupabaseRestConfig,
        querySupabaseRest,
        edgeDetectSurah,
        edgePickQuranReciterId,
        securityHeaders: SECURITY_HEADERS,
        corsHeaders: CORS_HEADERS,
      });
    }

    if (/^\/api\/tracks\/[^/?#]+\/duration$/.test(pathname)) {
      const trackId = decodeURIComponent(pathname.split('/')[3] || '');
      return handlePatchDurationApi(request, env, trackId);
    }

    if (pathname === '/api/onboarding/scholars') {
      return handleOnboardingScholarsApi(request, env);
    }

    if (pathname === '/api/onboarding/languages') {
      return handleOnboardingLanguagesApi(env);
    }

    if (pathname === '/api/feed/personalized') {
      return handlePersonalizedFeedApi(request, env);
    }

    if (pathname === '/api/events/batch') {
      return handleEventsBatchApi(request, env, ctx);
    }

    if (pathname === '/api/embed/item') {
      return handleEmbedItemApi(request, env);
    }

    if (pathname === '/api/embed/backfill') {
      return handleEmbedBackfillApi(request, env);
    }

    if (pathname === '/api/feed/home') {
      return handleHomeFeedApi(request, env, ctx);
    }

    if (pathname === '/api/feed/trending-now') {
      return handleTrendingNowApi(request, env);
    }

    if (pathname === '/api/queue/autoplay') {
      return handleAutoplayQueueApi(request, env, ctx);
    }

    if (pathname === '/api/onboarding/seed-taste') {
      return handleSeedTasteApi(request, env);
    }

    if (pathname === '/api/onboarding/import-taste') {
      return handleImportTasteApi(request, env);
    }

    if (pathname === '/api/search') {
      return handleForgivingSearchApi(request, env, url);
    }

    if (pathname === '/api/search/voice') {
      return handleVoiceSearchApi(request, env);
    }

    if (pathname === '/api/reports') {
      return handleContentReportApi(request, env, ctx);
    }

    if (pathname === '/api/webhooks/telegram') {
      return handleTelegramWebhook(request, env);
    }

    if (pathname.startsWith('/api/auth/')) {
      return handleBetterAuthRequest(request, env, pathname);
    }

    if (pathname.startsWith('/api/profile/') || pathname.startsWith('/api/uploads/')) {
      const studioRes = await handleStudioUploadsRoutes(request, env, url, pathname, ctx);
      if (studioRes) return studioRes;
    }

    if (pathname === '/api/vault/push' || pathname === '/api/vault/pull') {
      return handleVaultRoute(request, env, pathname, url);
    }

    if (
      pathname === '/api/darood' ||
      pathname === '/api/darood/summary' ||
      pathname === '/api/community/stats'
    ) {
      return handleDaroodRoute(request, env, ctx, pathname, url);
    }

    if (
      pathname === '/api/location/bootstrap' ||
      pathname === '/api/notifications' ||
      pathname.startsWith('/api/notifications/')
    ) {
      return handleNotificationRoute(request, env, pathname, url);
    }

    if (
      pathname === '/api/clips/feed' ||
      pathname === '/api/lamhat/feed' ||
      pathname === '/api/feed/lamhat'
    ) {
      return handleLamhatFeedApi(request, env, ctx);
    }

    if (pathname === '/api/clips/signals') {
      return handleClipsSignalsApi(request, env, ctx);
    }

    if (pathname === '/api/clips/like') {
      return handleClipLikeToggleApi(request, env);
    }

    if (pathname === '/api/clips/views') {
      return handleClipViewsBatchApi(request, env);
    }

    if (pathname === '/api/clips/cursor-feed') {
      return handleClipsCursorFeedApi(request, env);
    }

    if (pathname.startsWith('/api/clips/') && pathname.length > '/api/clips/'.length) {
      const clipIdParam = pathname.slice('/api/clips/'.length).split('/')[0];
      if (
        clipIdParam &&
        clipIdParam !== 'feed' &&
        clipIdParam !== 'signals' &&
        clipIdParam !== 'like' &&
        clipIdParam !== 'views' &&
        clipIdParam !== 'cursor-feed'
      ) {
        return handleClipByIdApi(request, env, clipIdParam);
      }
    }

    if (pathname === '/api/lamhat/events') {
      return handleLamhatEventsApi(request, env, ctx);
    }

    if (pathname === '/api/import/parse') {
      return handleImportParseApi(request);
    }

    if (pathname === '/api/import/match') {
      return handleImportMatchApi(request, env);
    }

    if (pathname === '/api/import/commit') {
      return handleImportCommitApi(request, env, ctx);
    }

    if (pathname.startsWith('/api/halqah/')) {
      return handleHalqahApi(request, env, pathname);
    }

    if (pathname.startsWith('/api/blend/')) {
      return handleBlendApi(request, env, pathname);
    }

    if (pathname.startsWith('/api/recap/')) {
      return handleRecapApi(request, env, pathname);
    }

    if (
      pathname === '/api/telemetry/batch' ||
      pathname.startsWith('/api/engage/') ||
      pathname.startsWith('/api/studio/')
    ) {
      const telemetryStudioRes = await handleTelemetryStudioRoutes(request, env, ctx, url, pathname);
      if (telemetryStudioRes) return telemetryStudioRes;
    }

    if (pathname.startsWith('/api/studio/')) {
      return handleCreatorStudioApi(request, env, pathname);
    }

    if (pathname === '/api/book-cover') {
      return handleBookCoverApi(request, ctx);
    }

    if (pathname === '/api/ota/manifest') {
      return handleOtaManifestApi(request, env);
    }

    if (pathname.startsWith('/api/art/')) {
      return jsonResponse({ error: 'Legacy generated artwork endpoint removed' }, 410, 86400);
    }

    if (pathname === '/api/remote-config') {
      const cfg = await loadAuthoritativeRuntimeConfig(env);
      return jsonResponse(cfg, 200, 30);
    }

    if (pathname === '/api/r2-manifest') {
      const manifest = await readR2Json(env, 'r2-manifest.json', []);
      return jsonResponse(manifest, 200, 60);
    }

    if (pathname === '/api/check-update') {
      if (request.method === 'HEAD') {
        return handleCheckUpdateHead();
      }
      return handleCheckUpdate({
        request,
        env,
        ctx,
        getReleaseManifest: async () => {
          const res = await handleReleasesLatest({
            request: new Request(`${url.origin}/releases/latest.json`, { method: 'GET' }),
            env,
            ctx,
            waitUntil: typeof ctx?.waitUntil === 'function' ? (p) => ctx.waitUntil(p) : undefined,
          });
          if (!res || !res.ok) return null;
          return res.json();
        },
      });
    }

    if (
      pathname === '/robots.txt' ||
      pathname === '/llms.txt' ||
      pathname === '/sitemap.xml' ||
      pathname.startsWith('/sitemaps/')
    ) {
      const seoResp = await handleSitemaps(pathname, env, hostname);
      if (seoResp) return seoResp;
    }

    const r2DirectKey =
      pathname.startsWith('/r2/')
        ? pathname.slice('/r2/'.length)
        : pathname.startsWith('/clips-bg/') || pathname.startsWith('/portraits/')
        ? pathname.slice(1)
        : null;

    const buildFallbackClipsManifestResponse = () =>
      new Response(
        JSON.stringify(
          {
            version: 1,
            fallback: true,
            madinah: [
              { id: 'fb-madinah-1', url: '', posterUrl: 'https://taffarus.com/categories/naat-madinah.webp', durationSec: 18, width: 720, height: 1280 },
              { id: 'fb-madinah-2', url: '', posterUrl: 'https://taffarus.com/categories/madinah-courtyard.webp', durationSec: 18, width: 720, height: 1280 },
            ],
            makkah: [
              { id: 'fb-makkah-1', url: '', posterUrl: 'https://taffarus.com/categories/haramain-hajj.webp', durationSec: 18, width: 720, height: 1280 },
            ],
            mosque: [
              { id: 'fb-mosque-1', url: '', posterUrl: 'https://taffarus.com/categories/islamic-arch.webp', durationSec: 18, width: 720, height: 1280 },
              { id: 'fb-mosque-2', url: '', posterUrl: 'https://taffarus.com/categories/aulia-architecture.webp', durationSec: 18, width: 720, height: 1280 },
              { id: 'fb-mosque-3', url: '', posterUrl: 'https://taffarus.com/categories/azan-minaret.webp', durationSec: 18, width: 720, height: 1280 },
            ],
            nature: [
              { id: 'fb-nature-1', url: '', posterUrl: 'https://taffarus.com/categories/dua-ramzan.webp', durationSec: 18, width: 720, height: 1280 },
            ],
            rain: [
              { id: 'fb-rain-1', url: '', posterUrl: 'https://taffarus.com/categories/namaz-prayer.webp', durationSec: 18, width: 720, height: 1280 },
            ],
            night: [
              { id: 'fb-night-1', url: '', posterUrl: 'https://taffarus.com/categories/meraj-aqsa.webp', durationSec: 18, width: 720, height: 1280 },
            ],
            minimal: [],
          },
          null,
          2
        ),
        {
          status: 200,
          headers: buildScopedCorsHeaders(request, env, {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'public, max-age=60',
            'Cross-Origin-Resource-Policy': 'cross-origin',
            ...SECURITY_HEADERS,
          }),
        }
      );

    if (r2DirectKey === 'clips-bg/manifest.json' && !env.MAIN_R2 && !env.LAWAIH_R2) {
      return buildFallbackClipsManifestResponse();
    }

    if (r2DirectKey !== null && (env.MAIN_R2 || env.LAWAIH_R2)) {
      let key;
      try {
        key = decodeURIComponent(r2DirectKey);
      } catch {
        return jsonResponse({ error: 'Invalid R2 key encoding' }, 400, 0);
      }
      if (!key || key.includes('..') || key.includes('\\') || key.includes('\0') || key.startsWith('/')) {
        return jsonResponse({ error: 'Invalid R2 key' }, 400, 0);
      }
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        return jsonResponse({ error: 'Method not allowed' }, 405, 0);
      }

      const isImmutableClipAsset = key.startsWith('clips-bg/') || key.startsWith('portraits/');
      const isPublicStaticAsset =
        key === 'clips-bg/manifest.json' ||
        key.startsWith('portraits/') ||
        key.startsWith('covers/') ||
        /\.(webp|jpg|jpeg|png|avif)$/i.test(key);
      const access = await verifyHotlinkAndStreamAccess(request, env, {
        trackId: null,
        requireToken: false,
        allowPublicAsset: isPublicStaticAsset,
      });
      if (!access.ok) {
        return new Response(JSON.stringify({ ok: false, error: access.error || 'Forbidden' }), {
          status: access.status || 403,
          headers: buildScopedCorsHeaders(request, env, {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-store',
            ...SECURITY_HEADERS,
          }),
        });
      }
      const ext = key.split('.').pop()?.toLowerCase() || '';
      const MIME_EXT_MAP = {
        mp4: 'video/mp4',
        webm: 'video/webm',
        webp: 'image/webp',
        jpg: 'image/jpeg',
        jpeg: 'image/jpeg',
        png: 'image/png',
        avif: 'image/avif',
        json: 'application/json; charset=utf-8',
        mp3: 'audio/mpeg',
        m4a: 'audio/mp4',
        opus: 'audio/opus',
        pdf: 'application/pdf',
      };

      const rangeHeader = request.headers.get('range');
      let r2Range;
      if (rangeHeader) {
        const m = rangeHeader.match(/^bytes=(\d*)-(\d*)$/i);
        if (m) {
          const start = m[1] ? Number.parseInt(m[1], 10) : 0;
          const end = m[2] ? Number.parseInt(m[2], 10) : undefined;
          if (Number.isFinite(start) && (end === undefined || end >= start)) {
            r2Range = end !== undefined ? { offset: start, length: end - start + 1 } : { offset: start };
          }
        }
      }

      const readDirectR2Obj = async (bucket) => {
        if (!bucket) return null;
        return request.method === 'HEAD'
          ? bucket.head(key)
          : bucket.get(key, r2Range ? { range: r2Range } : undefined);
      };
      const obj =
        (await readDirectR2Obj(env.MAIN_R2)) ||
        (await readDirectR2Obj(env.LAWAIH_R2));
      if (!obj) {
        if (key === 'clips-bg/manifest.json') {
          return buildFallbackClipsManifestResponse();
        }
        return jsonResponse({ error: 'Object not found' }, 404, 15);
      }

      const headers = buildScopedCorsHeaders(request, env, {
        ...SECURITY_HEADERS,
        'Cross-Origin-Resource-Policy': 'cross-origin',
        'Accept-Ranges': 'bytes',
      });
      if (typeof obj.writeHttpMetadata === 'function') {
        obj.writeHttpMetadata(headers);
      }
      if (!headers.get('Content-Type') || headers.get('Content-Type') === 'application/octet-stream') {
        if (MIME_EXT_MAP[ext]) headers.set('Content-Type', MIME_EXT_MAP[ext]);
      }
      headers.set('etag', obj.httpEtag);
      headers.set(
        'Cache-Control',
        isImmutableClipAsset ? 'public, max-age=31536000, immutable' : 'public, max-age=3600'
      );

      if (r2Range && obj.size) {
        const start = r2Range.offset || 0;
        const end = r2Range.length ? Math.min(obj.size - 1, start + r2Range.length - 1) : obj.size - 1;
        headers.set('Content-Range', `bytes ${start}-${end}/${obj.size}`);
        headers.set('Content-Length', String(end - start + 1));
        return new Response(request.method === 'HEAD' ? null : obj.body, { status: 206, headers });
      }
      if (obj.size) headers.set('Content-Length', String(obj.size));
      return new Response(request.method === 'HEAD' ? null : obj.body, { status: 200, headers });
    }

    // Strict JSON-only guard: never fall through to SPA HTML on unmatched /api/* routes
    if (pathname === '/api' || pathname.startsWith('/api/')) {
      return new Response(JSON.stringify({ ok: false, error: 'Not found' }), {
        status: 404,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
          ...SECURITY_HEADERS,
        },
      });
    }

    // Serve static assets; for HTML SPA navigations, inject full Edge SSR HTML, JSON-LD, single canonical & real HTTP 404s
    let assetResponse = await env.ASSETS.fetch(request);
    const rawCt = (assetResponse.headers.get('content-type') || '').toLowerCase();
    if (
      (request.method === 'GET' || request.method === 'HEAD') &&
      (assetResponse.status === 304 || assetResponse.status === 204) &&
      (rawCt.includes('text/html') || rawCt === '')
    ) {
      const cleanHeaders = new Headers(request.headers);
      cleanHeaders.delete('if-none-match');
      cleanHeaders.delete('if-modified-since');
      assetResponse = await env.ASSETS.fetch(
        new Request(request.url, { method: request.method, headers: cleanHeaders })
      );
    }
    const ct = (assetResponse.headers.get('content-type') || '').toLowerCase();
    if (
      (request.method === 'GET' || request.method === 'HEAD') &&
      ct.includes('text/html') &&
      !pathname.startsWith('/marketing')
    ) {
      try {
        const cleanPath = pathname.replace(/\/+$/, '') || '/';
        const isCreatorHost = hostname.startsWith('creator.') || hostname.startsWith('creators.');
        let seo = null;

        if (isCreatorHost) {
          seo = buildCreatorRouteSeo(url);
          if (!seo) {
            if (CREATOR_STUDIO_PREFIXES.some((p) => cleanPath === p || cleanPath.startsWith(`${p}/`))) {
              seo = {
                status: 200,
                title: 'Creator Studio · Taffarus for Creators',
                description: 'Manage your Taffarus scholar profile, audio recordings, and Islamic Books uploads.',
                canonical: null,
                noindex: true,
                ogType: 'website',
                ogImage: 'https://creator.taffarus.com/assets/og-taffarus.png',
                jsonLd: null,
              };
            } else {
              seo = {
                status: 404,
                title: 'Page Not Found · Taffarus for Creators',
                description: 'The requested page could not be found on Taffarus for Creators.',
                canonical: null,
                noindex: true,
                ogType: 'website',
                ogImage: `${SITE_ORIGIN}/og-image.png`,
                jsonLd: null,
              };
            }
          }
        } else {
          const seoEnv = primary(env) ? { ...env, TADABBUR_DB: aeonCorpus(env) } : env;
          seo = await buildRouteSeo(url, seoEnv, ctx);
          if (!seo) {
            if (isKnownWorkerSpaPath(cleanPath)) {
              const fallbackSeo = await resolveRouteSeo(cleanPath, env, url.searchParams);
              const forcedNoindex = Boolean(fallbackSeo.noindex || isNoIndexWorkerPath(cleanPath));
              const canonicalPath =
                cleanPath === '/listen' || cleanPath === '/player'
                  ? '/'
                  : cleanPath === '/lamhat'
                  ? '/clips'
                  : cleanPath.startsWith('/t/')
                  ? `/track/${cleanPath.slice('/t/'.length)}`
                  : cleanPath;
              seo = {
                ...fallbackSeo,
                noindex: forcedNoindex,
                canonical: forcedNoindex ? null : (fallbackSeo.canonical || `${SITE_ORIGIN}${canonicalPath === '/' ? '/' : canonicalPath}`),
                ogImage: fallbackSeo.image || `${SITE_ORIGIN}/og-image.png`,
              };
            } else {
              seo = {
                status: 404,
                title: 'Page Not Found · Taffarus',
                description: 'This page could not be found on Taffarus.',
                canonical: null,
                noindex: true,
                ogType: 'website',
                ogImage: `${SITE_ORIGIN}/og-image.png`,
                jsonLd: null,
              };
            }
          }
        }

        const headers = new Headers(assetResponse.headers);
        headers.delete('etag');
        headers.delete('content-length');
        const allowFrameEmbed = !isCreatorHost && cleanPath.startsWith('/embed/');
        Object.entries(buildHtmlSecurityHeaders(allowFrameEmbed)).forEach(([k, v]) => headers.set(k, v));
        if (allowFrameEmbed) {
          headers.delete('X-Frame-Options');
        }
        const isWorkerPreviewHost = hostname.endsWith('.workers.dev');
        headers.set('Cache-Control', seo.status === 404 ? 'no-store' : 'public, max-age=0, must-revalidate');
        if (seo.noindex || seo.status === 404 || isWorkerPreviewHost) {
          headers.set('X-Robots-Tag', isWorkerPreviewHost ? 'noindex, nofollow' : 'noindex, follow');
          if (isWorkerPreviewHost) {
            seo = { ...seo, noindex: true, canonical: null };
          }
        } else {
          headers.delete('X-Robots-Tag');
        }

        if (request.method === 'HEAD') {
          return new Response(null, { status: seo.status || 200, headers });
        }

        const html = await assetResponse.text();
        if (!html || html.trim().length === 0) {
          return assetResponse;
        }
        const enrichedHtml = injectSeoIntoHtml(html, seo);
        return new Response(enrichedHtml, {
          status: seo.status || 200,
          headers,
        });
      } catch {
        return assetResponse;
      }
    }

    return assetResponse;
}
