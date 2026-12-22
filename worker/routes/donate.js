import { buildHtmlSecurityHeaders } from '../middleware/edgeSecurity.js';

export const PATREON_URL = 'https://www.patreon.com/c/taffarus';
// Replace the QR asset at public/images/bank-alfalah-qr.jpg (keep exact original file).
export const BANK_ALFALAH_QR_PATH = '/images/bank-alfalah-qr.jpg';

const REGION_MARKER_RE = /<!--\s*DONATE_REGION_START\s*-->[\s\S]*?<!--\s*DONATE_REGION_END\s*-->/;

export const DONATE_NO_CACHE_HEADERS = Object.freeze({
  'Cache-Control': 'private, no-store, no-cache, must-revalidate, max-age=0',
  'CDN-Cache-Control': 'no-store',
  'Cloudflare-CDN-Cache-Control': 'no-store',
  'Pragma': 'no-cache',
  'Vary': 'CF-IPCountry',
});

/**
 * Normalizes a 2-letter ISO country code from trusted Cloudflare edge signals.
 * Treats missing, malformed, 'XX' (unknown), and 'T1' (Tor) as unknown.
 */
function normalizeTrustedCountryCode(raw) {
  const code = String(raw || '').trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) return '';
  if (code === 'XX' || code === 'T1') return '';
  return code;
}

/**
 * Detects visitor region strictly from trusted server/CDN metadata.
 * Never inspects Accept-Language, browser locale, query country hints, or client IPs.
 *
 * @param {Request} request
 * @returns {'pk' | 'intl' | 'unknown'}
 */
export function detectDonationRegion(request) {
  const hasCfCountry =
    request?.cf &&
    typeof request.cf === 'object' &&
    Object.prototype.hasOwnProperty.call(request.cf, 'country') &&
    request.cf.country != null &&
    String(request.cf.country).trim() !== '';

  const countryCode = hasCfCountry
    ? normalizeTrustedCountryCode(request.cf.country)
    : normalizeTrustedCountryCode(request?.headers?.get?.('cf-ipcountry'));

  if (!countryCode) return 'unknown';
  return countryCode === 'PK' ? 'pk' : 'intl';
}

/**
 * Resolves the active donation view, honoring an explicit manual override (?region=pk|intl).
 *
 * @param {Request} request
 * @param {URL} url
 * @returns {{ region: 'pk' | 'intl' | 'unknown', isManual: boolean }}
 */
export function resolveDonationSelection(request, url) {
  const rawOverride = String(url?.searchParams?.get?.('region') || '').trim().toLowerCase();
  if (rawOverride === 'pk' || rawOverride === 'intl') {
    return { region: rawOverride, isManual: true };
  }
  return { region: detectDonationRegion(request), isManual: false };
}

/**
 * Renders strictly one region's donation option markup so the browser never receives
 * or reveals the other region's payment method.
 *
 * @param {'pk' | 'intl' | 'unknown'} region
 * @param {boolean} isManual
 * @returns {string}
 */
export function renderDonationRegionHtml(region, isManual = false) {
  const resetLink = isManual
    ? ' <a href="/donate">Use automatic detection</a>'
    : '';

  if (region === 'pk') {
    return `<section class="donate-card" aria-labelledby="donate-method-heading" data-donation-region="pk">
        <p class="donate-kicker">Pakistan</p>
        <h2 id="donate-method-heading">Bank Alfalah QR</h2>
        <div class="qr-layout">
          <div>
            <button
              type="button"
              class="qr-preview-btn"
              id="open-qr-image"
              command="show-modal"
              commandfor="qr-dialog"
              aria-label="Enlarge Bank Alfalah QR code"
            >
              <img
                src="${BANK_ALFALAH_QR_PATH}"
                width="800"
                height="1080"
                alt="Bank Alfalah Limited QR code for ZAIN UL ABIDIN - 5026"
                class="qr-image"
                decoding="async"
              />
            </button>
            <p class="qr-caption">Bank Alfalah Limited<br />ZAIN UL ABIDIN - 5026</p>
          </div>
          <div>
            <p>Scan this QR code with your banking app to send a voluntary contribution.</p>
            <ol class="qr-steps">
              <li>Open your Bank Alfalah app or any Pakistani banking app that supports QR payments.</li>
              <li>Scan the code above, or save it with Download QR and pick it from your gallery.</li>
              <li>Confirm the recipient shown in your app before completing your transfer.</li>
            </ol>
            <div class="donate-actions">
              <button
                type="button"
                class="donate-btn donate-btn--primary"
                id="open-qr-dialog"
                command="show-modal"
                commandfor="qr-dialog"
              >
                Enlarge QR
              </button>
              <a
                class="donate-btn donate-btn--secondary"
                href="${BANK_ALFALAH_QR_PATH}"
                download="taffarus-bank-alfalah-qr.jpg"
              >
                Download QR
              </a>
            </div>
          </div>
        </div>
        <div class="region-switch">
          <span>Outside Pakistan?</span>
          <a href="/donate?region=intl">Change region</a>${resetLink}
        </div>
      </section>

      <dialog id="qr-dialog" class="qr-dialog" closedby="any" aria-labelledby="qr-dialog-title">
        <div class="qr-dialog-header">
          <h1 id="qr-dialog-title" class="qr-dialog-title">Bank Alfalah QR Code</h1>
        </div>
        <div class="qr-dialog-frame">
          <img
            src="${BANK_ALFALAH_QR_PATH}"
            width="800"
            height="1080"
            alt="Bank Alfalah Limited QR code for ZAIN UL ABIDIN - 5026"
            class="qr-image"
          />
        </div>
        <form method="dialog" class="qr-dialog-actions">
          <a
            class="donate-btn donate-btn--secondary"
            href="${BANK_ALFALAH_QR_PATH}"
            download="taffarus-bank-alfalah-qr.jpg"
          >
            Download QR
          </a>
          <button type="submit" class="donate-btn donate-btn--primary" autofocus>Close</button>
        </form>
      </dialog>`;
  }

  if (region === 'intl') {
    return `<section class="donate-card" aria-labelledby="donate-method-heading" data-donation-region="intl">
        <p class="donate-kicker">Outside Pakistan</p>
        <h2 id="donate-method-heading">Support on Patreon</h2>
        <p>
          For supporters outside Pakistan, voluntary contributions are handled securely on
          Patreon. You will be taken directly to the official Taffarus Patreon page.
        </p>
        <div class="donate-actions">
          <a
            class="donate-btn donate-btn--primary"
            href="${PATREON_URL}"
            target="_blank"
            rel="noopener noreferrer"
          >
            Support Taffarus on Patreon
            <span class="sr-only"> (opens in a new tab)</span>
          </a>
        </div>
        <div class="region-switch">
          <span>In Pakistan?</span>
          <a href="/donate?region=pk">Change region</a>${resetLink}
        </div>
      </section>`;
  }

  return `<section class="donate-card" aria-labelledby="region-choice-heading" data-donation-region="unknown">
        <h2 id="region-choice-heading">Choose your location</h2>
        <p>
          We could not automatically confirm your country. Choose where you are donating from
          to view the available option.
        </p>
        <div class="donate-actions">
          <a class="donate-btn donate-btn--primary" href="/donate?region=pk">Pakistan</a>
          <a class="donate-btn donate-btn--secondary" href="/donate?region=intl">Outside Pakistan</a>
        </div>
      </section>`;
}

/**
 * Injects the selected region block into the donate.html template.
 */
export function injectDonationRegionHtml(templateHtml, region, isManual = false) {
  const fragment = renderDonationRegionHtml(region, isManual);
  if (!REGION_MARKER_RE.test(templateHtml)) {
    throw new Error('donate.html is missing DONATE_REGION_START/END markers');
  }
  return templateHtml.replace(
    REGION_MARKER_RE,
    () => `<!-- DONATE_REGION_START -->\n      ${fragment}\n      <!-- DONATE_REGION_END -->`
  );
}

/**
 * Handles GET/HEAD requests to /donate with server-side country detection and no-store headers.
 */
export async function handleDonateRoute(request, env, url) {
  const { region, isManual } = resolveDonationSelection(request, url);
  const assetReqHeaders = new Headers(request.headers);
  assetReqHeaders.delete('if-none-match');
  assetReqHeaders.delete('if-modified-since');

  let assetRes = await env.ASSETS.fetch(
    new Request(new URL('/donate', url.origin).toString(), {
      method: 'GET',
      headers: assetReqHeaders,
    })
  );
  if (assetRes.status >= 300 && assetRes.status < 400) {
    const loc = assetRes.headers.get('location');
    if (loc) {
      assetRes = await env.ASSETS.fetch(
        new Request(new URL(loc, url.origin).toString(), {
          method: 'GET',
          headers: assetReqHeaders,
        })
      );
    }
  }
  if (!assetRes.ok) {
    return new Response('Donation page unavailable', {
      status: assetRes.status || 503,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        ...DONATE_NO_CACHE_HEADERS,
        ...buildHtmlSecurityHeaders(false),
      },
    });
  }

  const templateHtml = await assetRes.text();
  const body = injectDonationRegionHtml(templateHtml, region, isManual);
  const headers = new Headers(assetRes.headers);
  headers.delete('etag');
  headers.delete('content-length');
  Object.entries(buildHtmlSecurityHeaders(false)).forEach(([k, v]) => headers.set(k, v));
  Object.entries(DONATE_NO_CACHE_HEADERS).forEach(([k, v]) => headers.set(k, v));
  headers.set('Content-Type', 'text/html; charset=utf-8');
  if (isManual) {
    headers.set('X-Robots-Tag', 'noindex, follow');
  } else {
    headers.delete('X-Robots-Tag');
  }

  return new Response(request.method === 'HEAD' ? null : body, {
    status: 200,
    headers,
  });
}
