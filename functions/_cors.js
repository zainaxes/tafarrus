/**
 * Strict CORS utility for Taffarus Cloudflare Pages Functions.
 * Delegates to the single shared `shared/securityHeaders.js` helper so admin,
 * proxy, and authenticated routes share identical origin allowlists and `Vary` isolation.
 */

import {
  applyStrictCorsToResponse,
  buildStrictCorsHeaders,
  enforceStrictCors,
  isStrictAllowedOrigin,
  resolveStrictCorsOrigin,
} from '../shared/securityHeaders.js';

export function resolveAllowedOrigin(request, env = {}) {
  const origin = request?.headers?.get?.('Origin') || '';
  if (!origin) return '';
  const normalized = origin.trim().replace(/\/+$/, '');
  return isStrictAllowedOrigin(normalized, env) ? normalized : null;
}

export function buildCorsHeaders(request, extraHeaders = {}, env = {}) {
  return buildStrictCorsHeaders(request, env, {
    isAuthenticated: false,
    extraHeaders,
  });
}

export function handleCorsPreflight(request, env = {}) {
  return enforceStrictCors(request, env, {
    isAuthenticated: true,
    rejectDisallowedOnAllMethods: true,
  });
}

export function withCors(request, response, env = {}, options = {}) {
  const resolved = resolveStrictCorsOrigin(request, env);
  const nextHeaders = buildStrictCorsHeaders(request, env, {
    isAuthenticated: Boolean(options.isAuthenticated),
    extraHeaders: response.headers,
  });
  if (resolved === null) {
    nextHeaders.delete('Access-Control-Allow-Origin');
    nextHeaders.delete('Access-Control-Allow-Credentials');
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers: nextHeaders,
  });
}

export { applyStrictCorsToResponse, enforceStrictCors, isStrictAllowedOrigin };
