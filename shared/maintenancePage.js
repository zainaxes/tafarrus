/**
 * Shared Edge Maintenance Mode Page & Route Gate
 *
 * Served across both the Cloudflare Worker (`worker/index.js`) and
 * Cloudflare Pages Middleware (`functions/_middleware.js`) while updates
 * are being built.
 *
 * Toggle off when updates are ready by setting `DEFAULT_MAINTENANCE_MODE = false`
 * here and `MAINTENANCE_MODE = "0"` in `wrangler.toml`.
 */

export const DEFAULT_MAINTENANCE_MODE = false;

export function isMaintenanceMode(env) {
  const raw = env && typeof env === 'object' ? env.MAINTENANCE_MODE : undefined;
  if (raw !== undefined && raw !== null && String(raw).trim() !== '') {
    const val = String(raw).trim().toLowerCase();
    if (val === '0' || val === 'false' || val === 'off' || val === 'no') {
      return false;
    }
    if (val === '1' || val === 'true' || val === 'on' || val === 'yes') {
      return true;
    }
  }
  return DEFAULT_MAINTENANCE_MODE;
}

const BYPASS_EXACT_PATHS = new Set([
  '/releases/latest.json',
  '/robots.txt',
  '/favicon.ico',
  '/favicon.png',
  '/logo-mark.png',
  '/apple-touch-icon.png',
  '/og-image.png',
  '/manifest.json',
  '/creator-manifest.json',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/pwa-maskable-512x512.png',
]);

const BYPASS_PREFIXES = [
  '/api/',
  '/.well-known/',
  '/r2/',
  '/clips-bg/',
  '/portraits/',
  '/fonts/horizon/',
];

export function isMaintenanceServiceWorkerPath(pathname) {
  return pathname === '/sw.js' || pathname === '/creator-sw.js';
}

export function shouldBypassMaintenance(pathname, request) {
  if (!pathname) return false;
  if (pathname === '/api') return true;
  if (BYPASS_EXACT_PATHS.has(pathname)) return true;
  for (const prefix of BYPASS_PREFIXES) {
    if (pathname.startsWith(prefix)) return true;
  }
  const method = String(request?.method || 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') {
    return true;
  }
  return false;
}

export function buildMaintenanceCleanupSwResponse(method = 'GET') {
  const body = `/* Temporary maintenance SW: clears stale offline shells and unregisters */
self.addEventListener('install', function () {
  self.skipWaiting();
});
self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys()
      .then(function (keys) {
        return Promise.all(keys.map(function (k) { return caches.delete(k); }));
      })
      .then(function () { return self.registration.unregister(); })
      .catch(function () {})
  );
});
`;
  return new Response(String(method).toUpperCase() === 'HEAD' ? null : body, {
    status: 200,
    headers: {
      'Content-Type': 'application/javascript; charset=utf-8',
      'Cache-Control': 'no-cache, no-store, must-revalidate',
      'X-Content-Type-Options': 'nosniff',
      'X-Taffarus-Maintenance': '1',
    },
  });
}

const G1_PATH =
  'M 35.67 -32.12 L 38.23 -29.02 L 55.14 -36.63 L 59.30 -29.43 L 44.25 -18.60 L 45.65 -14.83 L 46.95 -9.98 L 47.62 -6.02 L 66.07 -4.16 L 66.07 4.16 L 47.62 6.02 L 46.95 9.98 L 45.65 14.83 L 44.25 18.60 L 59.30 29.43 L 55.14 36.63 L 38.23 29.02 L 35.67 32.12 L 32.12 35.67 L 29.02 38.23 L 36.63 55.14 L 29.43 59.30 L 18.60 44.25 L 14.83 45.65 L 9.98 46.95 L 6.02 47.62 L 4.16 66.07 L -4.16 66.07 L -6.02 47.62 L -9.98 46.95 L -14.83 45.65 L -18.60 44.25 L -29.43 59.30 L -36.63 55.14 L -29.02 38.23 L -32.12 35.67 L -35.67 32.12 L -38.23 29.02 L -55.14 36.63 L -59.30 29.43 L -44.25 18.60 L -45.65 14.83 L -46.95 9.98 L -47.62 6.02 L -66.07 4.16 L -66.07 -4.16 L -47.62 -6.02 L -46.95 -9.98 L -45.65 -14.83 L -44.25 -18.60 L -59.30 -29.43 L -55.14 -36.63 L -38.23 -29.02 L -35.67 -32.12 L -32.12 -35.67 L -29.02 -38.23 L -36.63 -55.14 L -29.43 -59.30 L -18.60 -44.25 L -14.83 -45.65 L -9.98 -46.95 L -6.02 -47.62 L -4.16 -66.07 L 4.16 -66.07 L 6.02 -47.62 L 9.98 -46.95 L 14.83 -45.65 L 18.60 -44.25 L 29.43 -59.30 L 36.63 -55.14 L 29.02 -38.23 L 32.12 -35.67 Z';

const G2_PATH =
  'M -9.75 27.53 L -13.12 26.09 L -24.76 39.48 L -31.72 34.14 L -21.80 19.42 L -24.06 16.54 L -26.36 12.57 L -27.72 9.17 L -45.42 10.40 L -46.57 1.71 L -29.15 -1.68 L -28.71 -5.32 L -27.53 -9.75 L -26.09 -13.12 L -39.48 -24.76 L -34.14 -31.72 L -19.42 -21.80 L -16.54 -24.06 L -12.57 -26.36 L -9.17 -27.72 L -10.40 -45.42 L -1.71 -46.57 L 1.68 -29.15 L 5.32 -28.71 L 9.75 -27.53 L 13.12 -26.09 L 24.76 -39.48 L 31.72 -34.14 L 21.80 -19.42 L 24.06 -16.54 L 26.36 -12.57 L 27.72 -9.17 L 45.42 -10.40 L 46.57 -1.71 L 29.15 1.68 L 28.71 5.32 L 27.53 9.75 L 26.09 13.12 L 39.48 24.76 L 34.14 31.72 L 19.42 21.80 L 16.54 24.06 L 12.57 26.36 L 9.17 27.72 L 10.40 45.42 L 1.71 46.57 L -1.68 29.15 L -5.32 28.71 Z';

const G3_PATH =
  'M -12.44 15.92 L -14.92 13.62 L -29.74 20.98 L -34.03 12.93 L -19.63 4.75 L -20.15 1.41 L -20.00 -2.81 L -19.25 -6.11 L -33.04 -15.27 L -28.21 -23.01 L -13.93 -14.63 L -11.30 -16.75 L -7.57 -18.73 L -4.34 -19.73 L -3.30 -36.25 L 5.82 -35.93 L 5.70 -19.38 L 8.86 -18.16 L 12.44 -15.92 L 14.92 -13.62 L 29.74 -20.98 L 34.03 -12.93 L 19.63 -4.75 L 20.15 -1.41 L 20.00 2.81 L 19.25 6.11 L 33.04 15.27 L 28.21 23.01 L 13.93 14.63 L 11.30 16.75 L 7.57 18.73 L 4.34 19.73 L 3.30 36.25 L -5.82 35.93 L -5.70 19.38 L -8.86 18.16 Z';

let cachedHtml = null;

export function renderMaintenanceHtml() {
  if (cachedHtml) return cachedHtml;

  cachedHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <title>Something better is cooking… — Team ZainAxes</title>
  <meta name="description" content="We’re pushing a fresh update live to level up how you use the platform. Expect smoother workflows, cleaner design, and a few surprises. Stay tuned!" />
  <meta name="robots" content="noindex, nofollow" />
  <meta name="theme-color" content="#F5F5F7" />
  <link rel="icon" type="image/png" href="/logo-mark.png" />
  <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />
  <link rel="preload" as="font" type="font/woff2" href="/fonts/horizon/unbounded-latin.woff2" crossorigin />
  <style>
    /* Horizon wide extra-bold display face: uses locally installed Horizon if present,
       paired with self-hosted Unbounded ExtraBold/Black (SIL OFL) for identical ultra-wide
       extra-bold display geometry on every browser and device. */
    @font-face {
      font-family: 'Horizon Display';
      font-style: normal;
      font-weight: 700 900;
      font-display: swap;
      src: local('Horizon ExtraBold'),
           local('Horizon Bold'),
           local('Horizon'),
           url('/fonts/horizon/unbounded-latin.woff2') format('woff2'),
           url('https://fonts.gstatic.com/s/unbounded/v12/Yq6W-LOTXCb04q32xlpwu8Zf.woff2') format('woff2');
    }

    :root {
      --bg: #F5F5F7;
      --ink: #1D1D1F;
      --ink-body: #3A3A3D;
      --ink-muted: #525257;
      --accent: #E07A00;
      --accent-warm: #F59E0B;
      --font-horizon: 'Horizon Display', 'Horizon', 'Unbounded', 'Arial Black', system-ui, sans-serif;
    }

    *, *::before, *::after {
      box-sizing: border-box;
    }

    html {
      background: var(--bg);
      color: var(--ink);
      color-scheme: light;
      -webkit-font-smoothing: antialiased;
      -moz-osx-font-smoothing: grayscale;
    }

    body {
      margin: 0;
      min-height: 100dvh;
      background: var(--bg);
      color: var(--ink);
      font-family: var(--font-horizon);
      font-weight: 800;
      line-height: 1.45;
      overflow-x: clip;
      display: grid;
      place-items: center;
      position: relative;
      isolation: isolate;
    }

    /* Subtle Apple-white architectural studio canvas */
    .backdrop {
      position: fixed;
      inset: 0;
      z-index: -1;
      pointer-events: none;
      overflow: hidden;
    }

    .backdrop::before {
      content: '';
      position: absolute;
      inset: 0;
      background-image:
        linear-gradient(to right, rgba(29, 29, 31, 0.045) 1px, transparent 1px),
        linear-gradient(to bottom, rgba(29, 29, 31, 0.045) 1px, transparent 1px);
      background-size: 64px 64px;
      mask-image: radial-gradient(ellipse 76% 68% at 50% 42%, #000 18%, transparent 82%);
      -webkit-mask-image: radial-gradient(ellipse 76% 68% at 50% 42%, #000 18%, transparent 82%);
    }

    .backdrop::after {
      content: '';
      position: absolute;
      inset: -12%;
      background:
        radial-gradient(circle 38rem at 50% 28%, rgba(255, 255, 255, 0.92), transparent 64%),
        radial-gradient(circle 30rem at 50% 34%, rgba(245, 158, 11, 0.09), transparent 66%);
      will-change: transform, opacity;
    }

    .stage {
      width: min(100% - clamp(2rem, 6vw, 6rem), 64rem);
      padding-block: clamp(2rem, 5dvh, 4rem);
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      gap: clamp(1.5rem, 3.2dvh, 2.35rem);
      position: relative;
    }

    .visual {
      width: min(82vw, 22.5rem);
      position: relative;
      display: grid;
      place-items: center;
    }

    .visual svg {
      width: 100%;
      height: auto;
      aspect-ratio: 480 / 420;
      display: block;
      overflow: visible;
      filter: drop-shadow(0 20px 36px rgba(29, 29, 31, 0.1));
    }

    .copy {
      width: 100%;
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      gap: clamp(1.25rem, 2.6dvh, 1.9rem);
      min-width: 0;
    }

    .headline {
      margin: 0;
      font-family: var(--font-horizon);
      font-weight: 900;
      font-size: clamp(2.15rem, 1.1rem + 3.4vw, 4.75rem);
      line-height: 1.05;
      letter-spacing: -0.022em;
      text-transform: uppercase;
      color: var(--ink);
      text-wrap: balance;
      overflow-wrap: break-word;
      font-size-adjust: from-font;
    }

    .headline-line {
      display: block;
    }

    .dots {
      display: inline-flex;
      align-items: baseline;
      margin-inline-start: 0.04em;
      gap: 0.02em;
      color: var(--accent);
    }

    .dots span {
      display: inline-block;
      will-change: transform, opacity;
    }

    .rule {
      width: clamp(4.25rem, 10vw, 7rem);
      height: 0.3125rem;
      border-radius: 999px;
      background: linear-gradient(90deg, var(--ink) 0%, #48484D 100%);
    }

    .message {
      margin: 0;
      max-width: 46ch;
      font-family: var(--font-horizon);
      font-weight: 800;
      font-size: clamp(0.98rem, 0.84rem + 0.56vw, 1.35rem);
      line-height: 1.6;
      letter-spacing: -0.01em;
      color: var(--ink-body);
      text-wrap: pretty;
      overflow-wrap: break-word;
      font-size-adjust: from-font;
    }

    .signature {
      margin: 0;
      padding-top: 0.25rem;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 0.85rem;
      font-family: var(--font-horizon);
      font-weight: 900;
      font-size: clamp(1rem, 0.82rem + 0.72vw, 1.48rem);
      line-height: 1.25;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: var(--ink);
      overflow-wrap: break-word;
      font-size-adjust: from-font;
    }

    .signature::before,
    .signature::after {
      content: '';
      flex: 0 0 auto;
      width: clamp(1.35rem, 2.6vw, 2.25rem);
      height: 0.2rem;
      border-radius: 999px;
      background: var(--ink-muted);
      opacity: 0.55;
    }

    @supports not (font-size-adjust: from-font) {
      .headline {
        line-height: 1.09;
      }
      .message {
        line-height: 1.64;
      }
    }

    .sr-only {
      position: absolute;
      width: 1px;
      height: 1px;
      padding: 0;
      margin: -1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
      border: 0;
    }

    /* Subtle studio corner brackets (pure geometry, zero text) */
    .frame-mark {
      position: fixed;
      width: 1.4rem;
      height: 1.4rem;
      pointer-events: none;
      opacity: 0.22;
    }
    .frame-mark--tl {
      top: clamp(1rem, 2.5vw, 2rem);
      left: clamp(1rem, 2.5vw, 2rem);
      border-top: 2px solid var(--ink);
      border-left: 2px solid var(--ink);
    }
    .frame-mark--tr {
      top: clamp(1rem, 2.5vw, 2rem);
      right: clamp(1rem, 2.5vw, 2rem);
      border-top: 2px solid var(--ink);
      border-right: 2px solid var(--ink);
    }
    .frame-mark--bl {
      bottom: clamp(1rem, 2.5vw, 2rem);
      left: clamp(1rem, 2.5vw, 2rem);
      border-bottom: 2px solid var(--ink);
      border-left: 2px solid var(--ink);
    }
    .frame-mark--br {
      bottom: clamp(1rem, 2.5vw, 2rem);
      right: clamp(1rem, 2.5vw, 2rem);
      border-bottom: 2px solid var(--ink);
      border-right: 2px solid var(--ink);
    }

    /* Compositor-only motion gated on prefers-reduced-motion */
    @media (prefers-reduced-motion: no-preference) {
      .backdrop::after {
        animation: glowBreath 7s ease-in-out infinite alternate;
      }

      .dots span:nth-child(1) {
        animation: dotPulse 1.5s ease-in-out infinite 0s;
      }
      .dots span:nth-child(2) {
        animation: dotPulse 1.5s ease-in-out infinite 0.22s;
      }
      .dots span:nth-child(3) {
        animation: dotPulse 1.5s ease-in-out infinite 0.44s;
      }

      .orbit-outer {
        animation: spinCw 48s linear infinite;
      }
      .orbit-inner {
        animation: spinCcw 32s linear infinite;
      }
      .console-float {
        animation: floatSlow 5.2s ease-in-out infinite;
      }
      .ground-shadow {
        animation: shadowBreath 5.2s ease-in-out infinite;
      }
      .gear-1 {
        animation: spinCw 12s linear infinite;
      }
      .gear-2 {
        animation: spinCcw 8s linear infinite;
      }
      .gear-3 {
        animation: spinCw 6s linear infinite;
      }
      .wrench-torque {
        animation: wrenchCrank 3.6s cubic-bezier(0.35, 0, 0.2, 1) infinite;
      }
      .spark-1 {
        animation: sparkPop1 3.6s ease-out infinite;
      }
      .spark-2 {
        animation: sparkPop2 3.6s ease-out infinite;
      }
      .spark-3 {
        animation: sparkPop3 3.6s ease-out infinite;
      }
      .tool-float {
        animation: toolHover 4.6s ease-in-out infinite;
      }
      .shimmer-sweep {
        animation: sweepBeam 3.2s cubic-bezier(0.4, 0, 0.2, 1) infinite;
      }
      .progress-runner {
        animation: barGlide 2.8s cubic-bezier(0.45, 0, 0.25, 1) infinite;
      }
      .eq-1 { animation: eqBounce 1.15s ease-in-out infinite alternate 0.00s; }
      .eq-2 { animation: eqBounce 0.95s ease-in-out infinite alternate 0.18s; }
      .eq-3 { animation: eqBounce 1.30s ease-in-out infinite alternate 0.34s; }
      .eq-4 { animation: eqBounce 0.88s ease-in-out infinite alternate 0.12s; }
      .eq-5 { animation: eqBounce 1.22s ease-in-out infinite alternate 0.42s; }
      .ember-1 { animation: emberRise 3.8s ease-in-out infinite 0.0s; }
      .ember-2 { animation: emberRise 4.4s ease-in-out infinite 1.2s; }
      .ember-3 { animation: emberRise 3.5s ease-in-out infinite 2.1s; }
      .ember-4 { animation: emberRise 4.9s ease-in-out infinite 0.6s; }
      .card-pulse-1 { animation: modulePulse 3.4s ease-in-out infinite 0.0s; }
      .card-pulse-2 { animation: modulePulse 3.4s ease-in-out infinite 0.45s; }
      .card-pulse-3 { animation: modulePulse 3.4s ease-in-out infinite 0.9s; }
    }

    @keyframes glowBreath {
      0% { opacity: 0.78; transform: scale(0.97); }
      100% { opacity: 1; transform: scale(1.03); }
    }

    @keyframes dotPulse {
      0%, 60%, 100% { transform: translateY(0); opacity: 0.36; }
      28% { transform: translateY(-0.18em); opacity: 1; }
    }

    @keyframes spinCw {
      from { transform: rotate(0deg); }
      to { transform: rotate(360deg); }
    }

    @keyframes spinCcw {
      from { transform: rotate(0deg); }
      to { transform: rotate(-360deg); }
    }

    @keyframes floatSlow {
      0%, 100% { transform: translateY(0px); }
      50% { transform: translateY(-7px); }
    }

    @keyframes shadowBreath {
      0%, 100% { transform: scaleX(1); opacity: 0.14; }
      50% { transform: scaleX(0.92); opacity: 0.08; }
    }

    @keyframes wrenchCrank {
      0% { transform: rotate(-28deg); }
      16% { transform: rotate(-28deg); }
      44% { transform: rotate(22deg); }
      56% { transform: rotate(18deg); }
      68% { transform: rotate(24deg); }
      84% { transform: rotate(-28deg); }
      100% { transform: rotate(-28deg); }
    }

    @keyframes sparkPop1 {
      0%, 40% { opacity: 0; transform: translate(0px, 0px) scale(0.3); }
      48% { opacity: 1; transform: translate(-18px, -22px) scale(1.1); }
      66% { opacity: 0; transform: translate(-30px, -34px) scale(0.4); }
      100% { opacity: 0; transform: translate(-30px, -34px) scale(0.4); }
    }

    @keyframes sparkPop2 {
      0%, 42% { opacity: 0; transform: translate(0px, 0px) scale(0.3); }
      50% { opacity: 1; transform: translate(22px, -18px) scale(1.05); }
      68% { opacity: 0; transform: translate(34px, -28px) scale(0.35); }
      100% { opacity: 0; transform: translate(34px, -28px) scale(0.35); }
    }

    @keyframes sparkPop3 {
      0%, 44% { opacity: 0; transform: translate(0px, 0px) scale(0.3); }
      52% { opacity: 1; transform: translate(-4px, -28px) scale(1); }
      70% { opacity: 0; transform: translate(-6px, -42px) scale(0.3); }
      100% { opacity: 0; transform: translate(-6px, -42px) scale(0.3); }
    }

    @keyframes toolHover {
      0%, 100% { transform: translateY(0px) rotate(-6deg); }
      50% { transform: translateY(-10px) rotate(2deg); }
    }

    @keyframes sweepBeam {
      0% { transform: translateX(-160px); opacity: 0; }
      18% { opacity: 0.7; }
      80% { opacity: 0.7; }
      100% { transform: translateX(340px); opacity: 0; }
    }

    @keyframes barGlide {
      0% { transform: translateX(-120px) scaleX(0.55); }
      50% { transform: translateX(135px) scaleX(1.15); }
      100% { transform: translateX(340px) scaleX(0.55); }
    }

    @keyframes eqBounce {
      0% { transform: scaleY(0.32); }
      100% { transform: scaleY(1); }
    }

    @keyframes emberRise {
      0% { transform: translateY(14px) scale(0.55); opacity: 0; }
      25% { opacity: 0.9; }
      78% { opacity: 0.8; }
      100% { transform: translateY(-34px) scale(0.2); opacity: 0; }
    }

    @keyframes modulePulse {
      0%, 100% { opacity: 0.68; }
      50% { opacity: 1; }
    }

    @media (max-width: 34rem) {
      .visual {
        width: min(76vw, 18.5rem);
      }
      .frame-mark {
        display: none;
      }
    }
  </style>
</head>
<body>
  <div class="backdrop" aria-hidden="true"></div>
  <div class="frame-mark frame-mark--tl" aria-hidden="true"></div>
  <div class="frame-mark frame-mark--tr" aria-hidden="true"></div>
  <div class="frame-mark frame-mark--bl" aria-hidden="true"></div>
  <div class="frame-mark frame-mark--br" aria-hidden="true"></div>

  <main class="stage">
    <div class="visual" aria-hidden="true">
      <svg viewBox="0 0 480 420" fill="none" xmlns="http://www.w3.org/2000/svg" focusable="false" aria-hidden="true">
        <defs>
          <radialGradient id="studioAura" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stop-color="#F59E0B" stop-opacity="0.16" />
            <stop offset="56%" stop-color="#1D1D1F" stop-opacity="0.04" />
            <stop offset="100%" stop-color="#F5F5F7" stop-opacity="0" />
          </radialGradient>

          <linearGradient id="consoleBg" x1="76" y1="54" x2="404" y2="290" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#FFFFFF" />
            <stop offset="100%" stop-color="#F2F2F5" />
          </linearGradient>

          <linearGradient id="consoleStroke" x1="76" y1="54" x2="404" y2="290" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#1D1D1F" stop-opacity="0.18" />
            <stop offset="100%" stop-color="#1D1D1F" stop-opacity="0.1" />
          </linearGradient>

          <linearGradient id="gearCharcoal" x1="-66" y1="-66" x2="66" y2="66" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#3A3A3F" />
            <stop offset="52%" stop-color="#1D1D1F" />
            <stop offset="100%" stop-color="#121214" />
          </linearGradient>

          <linearGradient id="gearGold" x1="-46" y1="-46" x2="46" y2="46" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#FFC145" />
            <stop offset="50%" stop-color="#F59E0B" />
            <stop offset="100%" stop-color="#D97706" />
          </linearGradient>

          <linearGradient id="gearSlate" x1="-36" y1="-36" x2="36" y2="36" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#8E8E93" />
            <stop offset="52%" stop-color="#636366" />
            <stop offset="100%" stop-color="#48484A" />
          </linearGradient>

          <linearGradient id="wrenchMetal" x1="-18" y1="-16" x2="128" y2="36" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#FFFFFF" />
            <stop offset="55%" stop-color="#E5E5EA" />
            <stop offset="100%" stop-color="#C7C7CC" />
          </linearGradient>

          <linearGradient id="shimmerGrad" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0" />
            <stop offset="50%" stop-color="#FFFFFF" stop-opacity="0.85" />
            <stop offset="100%" stop-color="#FFFFFF" stop-opacity="0" />
          </linearGradient>

          <linearGradient id="progressGrad" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="#1D1D1F" />
            <stop offset="65%" stop-color="#E07A00" />
            <stop offset="100%" stop-color="#F59E0B" />
          </linearGradient>

          <clipPath id="consoleScreenClip">
            <rect x="92" y="100" width="296" height="162" rx="12" />
          </clipPath>

          <clipPath id="progressBarClip">
            <rect x="114" y="242" width="252" height="8" rx="4" />
          </clipPath>
        </defs>

        <!-- Soft ambient studio aura -->
        <circle cx="240" cy="212" r="196" fill="url(#studioAura)" />

        <!-- Orbital precision technical rings -->
        <g transform="translate(240, 212)">
          <g class="orbit-outer">
            <circle cx="0" cy="0" r="188" stroke="#1D1D1F" stroke-opacity="0.13" stroke-width="1.5" stroke-dasharray="10 14" />
            <circle cx="0" cy="-188" r="5" fill="#E07A00" />
            <circle cx="163" cy="94" r="3.5" fill="#1D1D1F" fill-opacity="0.55" />
            <circle cx="-163" cy="94" r="4" fill="#1D1D1F" />
          </g>
          <g class="orbit-inner">
            <circle cx="0" cy="0" r="154" stroke="#E07A00" stroke-opacity="0.22" stroke-width="1.25" stroke-dasharray="4 16" />
            <rect x="150" y="-4" width="8" height="8" rx="2" transform="rotate(45 154 0)" fill="#1D1D1F" />
          </g>
        </g>

        <!-- Ground contact shadow -->
        <g transform="translate(240, 386)">
          <ellipse class="ground-shadow" cx="0" cy="0" rx="146" ry="16" fill="#1D1D1F" fill-opacity="0.14" />
        </g>

        <!-- Floating elevated Apple-white studio console -->
        <g class="console-float">
          <rect x="76" y="54" width="328" height="224" rx="22" fill="url(#consoleBg)" stroke="url(#consoleStroke)" stroke-width="2" />
          <!-- Top header bar -->
          <path d="M 76 76 C 76 63.85 85.85 54 98 54 H 382 C 394.15 54 404 63.85 404 76 V 92 H 76 V 76 Z" fill="#EBEBF0" />
          <line x1="77" y1="92" x2="403" y2="92" stroke="#1D1D1F" stroke-opacity="0.08" stroke-width="1.5" />
          <circle cx="102" cy="73" r="5.5" fill="#1D1D1F" />
          <circle cx="120" cy="73" r="5.5" fill="#E07A00" />
          <circle cx="138" cy="73" r="5.5" fill="#AEAEB2" />
          <rect x="172" y="68" width="136" height="10" rx="5" fill="#1D1D1F" fill-opacity="0.08" />
          <rect x="352" y="68" width="32" height="10" rx="5" fill="#E07A00" fill-opacity="0.3" />

          <!-- Console interior -->
          <g clip-path="url(#consoleScreenClip)">
            <rect x="92" y="100" width="296" height="162" rx="12" fill="#F5F5F7" />

            <!-- Left module: live audio / platform equalizer pulse -->
            <rect x="108" y="116" width="112" height="112" rx="12" fill="#FFFFFF" stroke="#1D1D1F" stroke-opacity="0.08" stroke-width="1.25" />
            <g transform="translate(128, 206)">
              <rect class="eq-1" x="0" y="-66" width="10" height="66" rx="5" fill="#1D1D1F" style="transform-origin: 5px 0px;" />
              <rect class="eq-2" x="16" y="-52" width="10" height="52" rx="5" fill="#8E8E93" style="transform-origin: 21px 0px;" />
              <rect class="eq-3" x="32" y="-72" width="10" height="72" rx="5" fill="#E07A00" style="transform-origin: 37px 0px;" />
              <rect class="eq-4" x="48" y="-48" width="10" height="48" rx="5" fill="#1D1D1F" style="transform-origin: 53px 0px;" />
              <rect class="eq-5" x="64" y="-62" width="10" height="62" rx="5" fill="#636366" style="transform-origin: 69px 0px;" />
            </g>

            <!-- Right modules: fresh UI blocks assembling -->
            <g class="card-pulse-1">
              <rect x="234" y="116" width="138" height="32" rx="9" fill="#FFFFFF" stroke="#1D1D1F" stroke-opacity="0.14" stroke-width="1.2" />
              <circle cx="250" cy="132" r="5" fill="#E07A00" />
              <rect x="264" y="128" width="76" height="8" rx="4" fill="#1D1D1F" fill-opacity="0.76" />
            </g>

            <g class="card-pulse-2">
              <rect x="234" y="156" width="138" height="32" rx="9" fill="#FFFFFF" stroke="#1D1D1F" stroke-opacity="0.1" stroke-width="1.2" />
              <circle cx="250" cy="172" r="5" fill="#1D1D1F" />
              <rect x="264" y="168" width="92" height="8" rx="4" fill="#1D1D1F" fill-opacity="0.4" />
            </g>

            <g class="card-pulse-3">
              <rect x="234" y="196" width="138" height="32" rx="9" fill="#FFFFFF" stroke="#1D1D1F" stroke-opacity="0.1" stroke-width="1.2" />
              <circle cx="250" cy="212" r="5" fill="#8E8E93" />
              <rect x="264" y="208" width="60" height="8" rx="4" fill="#1D1D1F" fill-opacity="0.26" />
            </g>

            <!-- Specular build shimmer beam across console -->
            <g class="shimmer-sweep">
              <polygon points="100,96 176,96 132,268 56,268" fill="url(#shimmerGrad)" />
            </g>
          </g>

          <!-- Live upgrading progress rail -->
          <rect x="114" y="242" width="252" height="8" rx="4" fill="#E5E5EA" />
          <g clip-path="url(#progressBarClip)">
            <rect class="progress-runner" x="114" y="242" width="118" height="8" rx="4" fill="url(#progressGrad)" />
          </g>
        </g>

        <!-- Foreground floating precision screwdriver accent -->
        <g transform="translate(88, 304)">
          <g class="tool-float">
            <rect x="-14" y="-36" width="28" height="44" rx="9" fill="#1D1D1F" stroke="#1D1D1F" stroke-width="1.5" />
            <line x1="-6" y1="-24" x2="-6" y2="-4" stroke="#F59E0B" stroke-width="2.5" stroke-linecap="round" />
            <line x1="6" y1="-24" x2="6" y2="-4" stroke="#F59E0B" stroke-width="2.5" stroke-linecap="round" />
            <rect x="-4" y="8" width="8" height="36" rx="3" fill="#8E8E93" />
            <polygon points="-6,44 6,44 3,56 -3,56" fill="#1D1D1F" />
          </g>
        </g>

        <!-- Precision Mathematically-Meshed 3-Gear Assembly -->
        <!-- Gear 3 (6-tooth Matte Slate Pinion — CW 6s) -->
        <g transform="translate(323.3, 286.3)">
          <g class="gear-3">
            <path d="${G3_PATH}" fill="url(#gearSlate)" stroke="#1D1D1F" stroke-width="1.5" stroke-linejoin="round" />
            <circle cx="0" cy="0" r="16" fill="#F5F5F7" stroke="#1D1D1F" stroke-width="2" />
            <circle cx="0" cy="0" r="6.5" fill="#1D1D1F" />
          </g>
        </g>

        <!-- Gear 2 (8-tooth Warm Amber Counter-Gear — CCW 8s) -->
        <g transform="translate(277.0, 234.9)">
          <g class="gear-2">
            <path d="${G2_PATH}" fill="url(#gearGold)" stroke="#1D1D1F" stroke-width="1.6" stroke-linejoin="round" />
            <circle cx="0" cy="0" r="24" fill="#1D1D1F" stroke="#F5F5F7" stroke-opacity="0.7" stroke-width="2" />
            <circle cx="0" cy="-14" r="3.4" fill="#F5F5F7" />
            <circle cx="14" cy="0" r="3.4" fill="#F5F5F7" />
            <circle cx="0" cy="14" r="3.4" fill="#F5F5F7" />
            <circle cx="-14" cy="0" r="3.4" fill="#F5F5F7" />
            <circle cx="0" cy="0" r="9.5" fill="#F5F5F7" stroke="#1D1D1F" stroke-width="2.2" />
          </g>
        </g>

        <!-- Gear 1 (12-tooth Master Dull-Black Gear — CW 12s) -->
        <g transform="translate(192.0, 284.0)">
          <g class="gear-1">
            <path d="${G1_PATH}" fill="url(#gearCharcoal)" stroke="#121214" stroke-width="1.8" stroke-linejoin="round" />
            <circle cx="0" cy="0" r="41" fill="#2C2C30" stroke="#F5F5F7" stroke-opacity="0.22" stroke-width="2" />
            <!-- 6 machined weight-relief ports -->
            <circle cx="27" cy="0" r="6.5" fill="#F5F5F7" stroke="#1D1D1F" stroke-width="1.5" />
            <circle cx="13.5" cy="23.4" r="6.5" fill="#F5F5F7" stroke="#1D1D1F" stroke-width="1.5" />
            <circle cx="-13.5" cy="23.4" r="6.5" fill="#F5F5F7" stroke="#1D1D1F" stroke-width="1.5" />
            <circle cx="-27" cy="0" r="6.5" fill="#F5F5F7" stroke="#1D1D1F" stroke-width="1.5" />
            <circle cx="-13.5" cy="-23.4" r="6.5" fill="#F5F5F7" stroke="#1D1D1F" stroke-width="1.5" />
            <circle cx="13.5" cy="-23.4" r="6.5" fill="#F5F5F7" stroke="#1D1D1F" stroke-width="1.5" />
            <circle cx="0" cy="0" r="18" fill="#1D1D1F" stroke="#F59E0B" stroke-width="2.5" />
          </g>

          <!-- Articulated Mechanic's Wrench gripping Gear 1 hex axle -->
          <g class="wrench-torque">
            <path
              d="M -20 -11 C -25 -5 -25 5 -20 11 C -14 19 -2 22 8 18 L 22 12 L 106 12 C 115 12 122 6 122 0 C 122 -6 115 -12 106 -12 L 22 -12 L 8 -18 C -2 -22 -14 -19 -20 -11 Z M -14 -6 L -1 -6 L 4 0 L -1 6 L -14 6 Z"
              fill="url(#wrenchMetal)"
              fill-rule="evenodd"
              stroke="#1D1D1F"
              stroke-width="2.2"
              stroke-linejoin="round"
            />
            <rect x="30" y="-4" width="66" height="8" rx="4" fill="#1D1D1F" fill-opacity="0.24" />
            <circle cx="107" cy="0" r="4.2" fill="#F5F5F7" stroke="#1D1D1F" stroke-width="2" />
          </g>

          <!-- Center hex bolt cap -->
          <polygon points="0,-10 8.66,-5 8.66,5 0,10 -8.66,5 -8.66,-5" fill="#F59E0B" stroke="#1D1D1F" stroke-width="2" />
          <circle cx="0" cy="0" r="3.4" fill="#1D1D1F" />

          <!-- Synchronized torque sparks firing at peak crank -->
          <g class="spark-1">
            <path d="M 0 -7 L 2 -2 L 7 0 L 2 2 L 0 7 L -2 2 L -7 0 L -2 -2 Z" fill="#E07A00" />
          </g>
          <g class="spark-2">
            <path d="M 0 -6 L 1.8 -1.8 L 6 0 L 1.8 1.8 L 0 6 L -1.8 1.8 L -6 0 L -1.8 -1.8 Z" fill="#1D1D1F" />
          </g>
          <g class="spark-3">
            <circle cx="0" cy="0" r="3.5" fill="#F59E0B" />
          </g>
        </g>

        <!-- Rising geometric forge sparks -->
        <g transform="translate(132, 86)">
          <path class="ember-1" d="M 0 -6 L 2 -2 L 6 0 L 2 2 L 0 6 L -2 2 L -6 0 L -2 -2 Z" fill="#E07A00" />
        </g>
        <g transform="translate(384, 134)">
          <path class="ember-2" d="M 0 -7 L 2.2 -2.2 L 7 0 L 2.2 2.2 L 0 7 L -2.2 2.2 L -7 0 L -2.2 -2.2 Z" fill="#1D1D1F" />
        </g>
        <g transform="translate(362, 326)">
          <rect class="ember-3" x="-4" y="-4" width="8" height="8" rx="1.5" transform="rotate(45)" fill="#E07A00" />
        </g>
        <g transform="translate(106, 178)">
          <circle class="ember-4" cx="0" cy="0" r="4" fill="#1D1D1F" />
        </g>
      </svg>
    </div>

    <section class="copy" aria-labelledby="maintenance-title">
      <h1 id="maintenance-title" class="headline">
        <span class="headline-line">Something better</span>
        <span class="headline-line">is cooking<span class="dots" aria-hidden="true"><span>.</span><span>.</span><span>.</span></span><span class="sr-only">…</span></span>
      </h1>
      <div class="rule" aria-hidden="true"></div>
      <p class="message">We’re pushing a fresh update live to level up how you use the platform. Expect smoother workflows, cleaner design, and a few surprises. Stay tuned!</p>
      <p class="signature">team zainaxes</p>
    </section>
  </main>
</body>
</html>`;

  return cachedHtml;
}

export function buildMaintenanceResponse(request, securityHeaders = {}) {
  const method = String(request?.method || 'GET').toUpperCase();
  const csp = [
    "default-src 'self'",
    "script-src https://static.cloudflareinsights.com",
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self' data: https://fonts.gstatic.com",
    "img-src 'self' data:",
    "connect-src https://cloudflareinsights.com",
    "frame-ancestors 'self'",
    "object-src 'none'",
    "base-uri 'self'",
  ].join('; ');

  const headers = new Headers({
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
    Pragma: 'no-cache',
    'Retry-After': '86400',
    'X-Robots-Tag': 'noindex, nofollow',
    'X-Taffarus-Maintenance': '1',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'SAMEORIGIN',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Strict-Transport-Security': 'max-age=31536000; includeSubDomains; preload',
    'Content-Security-Policy': csp,
    ...securityHeaders,
  });
  headers.set('Content-Security-Policy', csp);

  return new Response(method === 'HEAD' ? null : renderMaintenanceHtml(), {
    status: 503,
    headers,
  });
}

/**
 * Edge entry gate called at the top of both Worker and Pages middleware.
 * Returns a Response when maintenance mode handles the request, or `null` to pass through.
 */
export function maybeHandleMaintenanceRequest(request, env, pathname) {
  if (!isMaintenanceMode(env)) {
    return null;
  }
  if (isMaintenanceServiceWorkerPath(pathname)) {
    return buildMaintenanceCleanupSwResponse(request?.method);
  }
  if (shouldBypassMaintenance(pathname, request)) {
    return null;
  }
  return buildMaintenanceResponse(request);
}
