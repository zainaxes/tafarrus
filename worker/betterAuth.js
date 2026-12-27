/**
 * Taffarus Better Auth Integration (Cloudflare Workers + YugabyteDB Aeon + Brevo OTP Relay)
 *
 * Uses:
 *  - Uncached Hyperdrive binding `AEON_AUTH_DB` (`taffarus-ops-pg`) for live session/ban consistency
 *  - `bcryptjs` so all 489 migrated Supabase Auth `$2a$` password hashes work without resets
 *  - `emailOTP` plugin (6-digit numeric, 10-min expiry) relaying through `env.OPS_API` Service Binding
 *    to reuse the `BREVO_API_KEY` already deployed on `taffarus-ops-api`
 *  - `bearer()` plugin for native Capacitor / Tauri apps and API clients
 *  - Google OAuth auto-enabled as soon as `GOOGLE_CLIENT_ID` & `GOOGLE_CLIENT_SECRET` secrets are set
 *  - IP + email distributed rate limiting and Turnstile verification on OTP endpoints
 */
import { betterAuth } from 'better-auth';
import { bearer, emailOTP } from 'better-auth/plugins';
import bcrypt from 'bcryptjs';
import { Pool } from 'pg';
import { checkDistributedRateLimit, getClientIp } from './rateLimit.js';
import { buildAuthHeaders, handleV1Preflight } from './authMiddleware.js';

const OTP_PROTECTED_PATHS = new Set([
  '/api/auth/email-otp/send-verification-otp',
  '/api/auth/forget-password/email-otp',
  '/api/auth/request-password-reset',
]);

function getTrustedOrigins(env) {
  const configured = String(env?.TADABBUR_ALLOWED_ORIGINS || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  const defaults = [
    'https://taffarus.com',
    'https://www.taffarus.com',
    'https://creator.taffarus.com',
    'https://creators.taffarus.com',
    'capacitor://localhost',
    'ionic://localhost',
    'tauri://localhost',
    'http://tauri.localhost',
    'https://tauri.localhost',
    'https://localhost',
    'com.zainaxes.tafarrus://',
    'taffarus://',
  ];
  return Array.from(new Set([...defaults, ...configured]));
}

function escapeHtml(raw) {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildOtpEmail(otp, type) {
  const safeOtp = escapeHtml(otp);
  const isReset = type === 'forget-password';
  const subject = isReset
    ? `${safeOtp} is your Taffarus password reset code`
    : `${safeOtp} is your Taffarus verification code`;
  const heading = isReset ? 'Reset your password' : 'Verify your email';
  const lead = isReset
    ? 'Use this 6-digit code to reset your Taffarus account password:'
    : 'Use this 6-digit code to sign in and verify your Taffarus account:';
  const text = `${heading}\n\n${lead}\n\n${otp}\n\nThis code expires in 10 minutes. If you did not request this, you can safely ignore this email.`;
  const html = `<!doctype html><html><body style="margin:0;padding:24px;background:#f4f4f2;font-family:Inter,Arial,sans-serif;color:#151518"><div style="max-width:460px;margin:0 auto;background:#ffffff;border-radius:14px;padding:32px;border:1px solid #e5e5e7"><p style="margin:0 0 8px;font-size:12px;letter-spacing:0.08em;text-transform:uppercase;color:#666">Taffarus</p><h1 style="margin:0 0 12px;font-size:22px;font-weight:700">${escapeHtml(heading)}</h1><p style="margin:0 0 20px;font-size:15px;line-height:1.5;color:#333">${escapeHtml(lead)}</p><div style="background:#0c0c0f;color:#ffffff;font-family:monospace;font-size:32px;font-weight:700;letter-spacing:0.28em;text-align:center;padding:18px 16px;border-radius:10px;margin:0 0 20px">${safeOtp}</div><p style="margin:0;font-size:13px;line-height:1.5;color:#666">This code expires in 10 minutes. If you did not request it, you can safely ignore this email.</p></div></body></html>`;
  return { subject, text, html };
}

export async function sendOtpViaOpsRelay(env, { to, subject, text, html }) {
  const secret = String(env?.OTP_RELAY_SECRET || env?.OPS_INTERNAL_SECRET || '').trim();
  if (!secret) {
    throw new Error('OTP_RELAY_SECRET is not configured');
  }

  const payload = JSON.stringify({ to, subject, text, html });
  const init = {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${secret}`,
    },
    body: payload,
  };

  let res;
  if (env?.OPS_API && typeof env.OPS_API.fetch === 'function') {
    res = await env.OPS_API.fetch('https://ops-internal/v1/internal/email/send', init);
  } else {
    res = await fetch('https://ops-api.taffarus.com/v1/internal/email/send', init);
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`OTP email relay failed (${res.status}): ${errText.slice(0, 160)}`);
  }
  return res.json().catch(() => ({ ok: true }));
}

async function verifyTurnstile(env, token, ip) {
  const secret = String(env?.TURNSTILE_SECRET_KEY || '').trim();
  if (!secret || !token) return { ok: false, checked: Boolean(token) };
  try {
    const form = new URLSearchParams();
    form.set('secret', secret);
    form.set('response', token);
    if (ip && ip !== 'unknown') form.set('remoteip', ip);
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body: form,
    });
    if (!res.ok) return { ok: false, checked: true };
    const data = await res.json().catch(() => null);
    return { ok: Boolean(data?.success), checked: true };
  } catch {
    return { ok: false, checked: true };
  }
}

export function createBetterAuthInstance(env) {
  const connStr = env?.AEON_AUTH_DB?.connectionString || env?.AEON_DB?.connectionString;
  const secret = String(env?.BETTER_AUTH_SECRET || '').trim();
  if (!connStr || !secret) {
    return { auth: null, pool: null };
  }

  const pool = new Pool({ connectionString: connStr, max: 1 });
  const baseURL = String(env?.SITE_ORIGIN || 'https://taffarus.com').replace(/\/+$/, '');
  const isProd = String(env?.ENVIRONMENT || 'production') === 'production';

  const socialProviders = {};
  if (env?.GOOGLE_CLIENT_ID && env?.GOOGLE_CLIENT_SECRET) {
    socialProviders.google = {
      clientId: String(env.GOOGLE_CLIENT_ID).trim(),
      clientSecret: String(env.GOOGLE_CLIENT_SECRET).trim(),
    };
  }

  const auth = betterAuth({
    baseURL,
    basePath: '/api/auth',
    secret,
    database: pool,
    trustedOrigins: getTrustedOrigins(env),
    socialProviders,
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      maxPasswordLength: 128,
      requireEmailVerification: false,
      password: {
        hash: async (password) => bcrypt.hash(password, 10),
        verify: async ({ hash, password }) => {
          if (!hash || !password) return false;
          return bcrypt.compare(password, hash);
        },
      },
    },
    databaseHooks: {
      user: {
        create: {
          after: async (user) => {
            if (!user?.id) return;
            try {
              const displayName =
                String(user.name || '').trim() ||
                String(user.email || '').split('@')[0] ||
                'Listener';
              await pool.query(
                `INSERT INTO public.user_profiles (id, display_name, role)
                 VALUES ($1, $2, 'listener')
                 ON CONFLICT (id) DO NOTHING`,
                [user.id, displayName]
              );
            } catch {
              // Non-fatal; middleware also lazily creates missing profiles
            }
          },
        },
      },
    },
    advanced: {
      useSecureCookies: isProd,
      crossSubDomainCookies: isProd
        ? { enabled: true, domain: '.taffarus.com' }
        : { enabled: false },
      database: {
        generateId: () => crypto.randomUUID(),
      },
    },
    plugins: [
      bearer(),
      emailOTP({
        otpLength: 6,
        expiresIn: 600,
        allowedAttempts: 5,
        async sendVerificationOTP({ email, otp, type }) {
          const { subject, text, html } = buildOtpEmail(otp, type);
          await sendOtpViaOpsRelay(env, { to: email, subject, text, html });
        },
      }),
    ],
  });

  return { auth, pool };
}

/**
 * Verifies a Better Auth session (cookie or Bearer token) and returns
 * `{ id, email, name, image, session }` or `null`.
 */
export async function verifyBetterAuthSession(request, env) {
  if (!env?.BETTER_AUTH_SECRET || (!env?.AEON_AUTH_DB?.connectionString && !env?.AEON_DB?.connectionString)) {
    return null;
  }
  const hasCookie = (request?.headers?.get?.('Cookie') || '').includes('better-auth');
  const hasBearer = /^Bearer\s+/i.test(request?.headers?.get?.('Authorization') || '');
  if (!hasCookie && !hasBearer) return null;

  const { auth, pool } = createBetterAuthInstance(env);
  if (!auth) return null;
  try {
    const res = await auth.api.getSession({ headers: request.headers });
    if (!res?.user?.id) return null;
    return {
      user: {
        id: res.user.id,
        email: res.user.email,
        user_metadata: { display_name: res.user.name, avatar_url: res.user.image },
      },
      session: res.session || null,
    };
  } catch {
    return null;
  } finally {
    await pool?.end().catch(() => {});
  }
}

function attachCors(request, env, response) {
  const cors = buildAuthHeaders(request, {}, env);
  const headers = new Headers(response.headers);
  for (const [k, v] of Object.entries(cors)) {
    if (k.toLowerCase() === 'content-type' || k.toLowerCase() === 'cache-control') continue;
    headers.set(k, v);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export async function handleBetterAuthRequest(request, env, pathname) {
  if (request.method === 'OPTIONS') {
    return handleV1Preflight(request, env);
  }

  // Status probe so clients/ops can check readiness without touching secrets
  if (pathname === '/api/auth/health' && request.method === 'GET') {
    return new Response(
      JSON.stringify({
        ok: true,
        provider: 'better-auth',
        configured: Boolean(env?.BETTER_AUTH_SECRET && (env?.AEON_AUTH_DB?.connectionString || env?.AEON_DB?.connectionString)),
        googleOAuthEnabled: Boolean(env?.GOOGLE_CLIENT_ID && env?.GOOGLE_CLIENT_SECRET),
        emailOtpRelayConfigured: Boolean(env?.OTP_RELAY_SECRET || env?.OPS_INTERNAL_SECRET),
      }),
      { status: 200, headers: buildAuthHeaders(request, {}, env) }
    );
  }

  // Guard OTP-sending routes with IP rate limiting & optional Turnstile verification
  if (request.method === 'POST' && OTP_PROTECTED_PATHS.has(pathname)) {
    const ip = getClientIp(request);
    const rl = await checkDistributedRateLimit(env, ip, {
      bucket: 'auth_otp',
      maxRequests: 8,
      windowMs: 15 * 60 * 1000,
    });
    if (!rl.allowed) {
      return new Response(
        JSON.stringify({ ok: false, error: 'Too many code requests. Please wait 15 minutes.' }),
        { status: 429, headers: buildAuthHeaders(request, rl.headers, env) }
      );
    }

    const cloned = request.clone();
    const body = await cloned.json().catch(() => ({}));
    const tsToken =
      body?.turnstileToken ||
      body?.['cf-turnstile-response'] ||
      request.headers.get('X-Turnstile-Token') ||
      '';
    if (tsToken) {
      const ts = await verifyTurnstile(env, tsToken, ip);
      if (!ts.ok) {
        return new Response(
          JSON.stringify({ ok: false, error: 'Bot verification failed. Please retry.' }),
          { status: 403, headers: buildAuthHeaders(request, {}, env) }
        );
      }
    }
  }

  const { auth, pool } = createBetterAuthInstance(env);
  if (!auth) {
    return new Response(
      JSON.stringify({ ok: false, error: 'Auth service not configured' }),
      { status: 503, headers: buildAuthHeaders(request, {}, env) }
    );
  }

  try {
    const res = await auth.handler(request);
    return attachCors(request, env, res);
  } finally {
    await pool?.end().catch(() => {});
  }
}
