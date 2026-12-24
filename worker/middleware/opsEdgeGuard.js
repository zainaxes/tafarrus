/**
 * Lightweight edge integration bridge between the main Taffarus Worker
 * (`taffarus.com` / `creator.taffarus.com`) and `taffarus-ops-api`.
 *
 * Gracefully no-ops when `OPS_INTERNAL_SECRET` or `OPS_KV` are not bound so
 * public reading/streaming never slows down or fails.
 */

const OPS_API_BASE = 'https://ops-api.taffarus.com';

export async function getSeoRuleResponse(env, pathname) {
  if (!env?.OPS_KV) return null;
  try {
    const map = await env.OPS_KV.get('control:seo_rules', 'json');
    const rule = map?.[pathname];
    if (!rule) return null;
    if (rule.directive === '410_gone') {
      return new Response('Gone', {
        status: 410,
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'X-Robots-Tag': 'noindex, nofollow',
        },
      });
    }
    return rule;
  } catch {
    return null;
  }
}

export function syncContentToOps(env, ctx, payload) {
  if (!env?.OPS_INTERNAL_SECRET) return;
  const endpoint = (env.OPS_API_URL || OPS_API_BASE).replace(/\/+$/, '');
  const task = fetch(`${endpoint}/v1/internal/sync`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${env.OPS_INTERNAL_SECRET}`,
    },
    body: JSON.stringify({ kind: 'content', ...payload }),
  }).catch(() => undefined);

  if (ctx && typeof ctx.waitUntil === 'function') {
    ctx.waitUntil(task);
  }
}

export function syncCreatorToOps(env, ctx, payload) {
  if (!env?.OPS_INTERNAL_SECRET) return;
  const endpoint = (env.OPS_API_URL || OPS_API_BASE).replace(/\/+$/, '');
  const task = fetch(`${endpoint}/v1/internal/sync`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${env.OPS_INTERNAL_SECRET}`,
    },
    body: JSON.stringify({ kind: 'creator', ...payload }),
  }).catch(() => undefined);

  if (ctx && typeof ctx.waitUntil === 'function') {
    ctx.waitUntil(task);
  }
}
