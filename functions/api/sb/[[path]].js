import { enforceStrictCors, handleCorsPreflight, withCors } from '../../_cors.js';

const SUPABASE_ORIGIN = 'https://nnfziizfwyicqfddckyk.supabase.co';

const ALLOWED_SUPABASE_PREFIXES = [
  'auth/v1/',
  'rest/v1/',
  'storage/v1/',
  'functions/v1/',
  'realtime/v1/',
];

const HOP_BY_HOP_REQUEST_HEADERS = new Set([
  'host',
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'content-length',
  'cf-connecting-ip',
  'cf-ipcountry',
  'cf-ray',
  'cf-visitor',
  'cf-ew-via',
  'x-forwarded-for',
  'x-forwarded-host',
  'x-forwarded-proto',
  'x-real-ip',
]);

const HOP_BY_HOP_RESPONSE_HEADERS = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
]);

function validateSupabasePath(rawPath) {
  const normalized = String(rawPath || '').replace(/^\/+/, '');
  if (
    !normalized ||
    normalized.includes('..') ||
    normalized.includes('\\') ||
    normalized.includes('\0') ||
    normalized.startsWith('http://') ||
    normalized.startsWith('https://')
  ) {
    return null;
  }
  const allowed = ALLOWED_SUPABASE_PREFIXES.some((prefix) => normalized.startsWith(prefix));
  return allowed ? normalized : null;
}

/**
 * Same-origin reverse proxy to Supabase for web clients whose local ISP or
 * DNS resolver drops direct TLS connections to *.supabase.co.
 */
export async function onRequest(context) {
  const { request, env, params } = context;

  if (request.method === 'OPTIONS') {
    return handleCorsPreflight(request, env);
  }

  const corsRejection = enforceStrictCors(request, env, {
    isAuthenticated: true,
    rejectDisallowedOnAllMethods: true,
  });
  if (corsRejection) return corsRejection;

  const incomingUrl = new URL(request.url);
  const rawSegments = Array.isArray(params?.path)
    ? params.path.join('/')
    : typeof params?.path === 'string'
      ? params.path
      : incomingUrl.pathname.replace(/^\/api\/sb\/?/, '');

  const safePath = validateSupabasePath(rawSegments);
  if (!safePath) {
    return withCors(
      request,
      new Response(JSON.stringify({ ok: false, error: 'Invalid upstream API path' }), {
        status: 400,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
        },
      })
    );
  }

  const upstreamUrl = new URL(`${SUPABASE_ORIGIN}/${safePath}`);
  upstreamUrl.search = incomingUrl.search;

  const upstreamHeaders = new Headers();
  for (const [key, value] of request.headers.entries()) {
    if (!HOP_BY_HOP_REQUEST_HEADERS.has(key.toLowerCase())) {
      upstreamHeaders.set(key, value);
    }
  }

  const hasBody = !['GET', 'HEAD'].includes(request.method.toUpperCase());
  const upstreamResponse = await fetch(upstreamUrl.toString(), {
    method: request.method,
    headers: upstreamHeaders,
    body: hasBody ? request.body : undefined,
    redirect: 'manual',
    ...(hasBody ? { duplex: 'half' } : {}),
  });

  const responseHeaders = new Headers();
  for (const [key, value] of upstreamResponse.headers.entries()) {
    if (!HOP_BY_HOP_RESPONSE_HEADERS.has(key.toLowerCase())) {
      responseHeaders.set(key, value);
    }
  }
  responseHeaders.set('Cache-Control', 'no-store');
  responseHeaders.set('X-Content-Type-Options', 'nosniff');

  return withCors(
    request,
    new Response(upstreamResponse.body, {
      status: upstreamResponse.status,
      statusText: upstreamResponse.statusText,
      headers: responseHeaders,
    })
  );
}
