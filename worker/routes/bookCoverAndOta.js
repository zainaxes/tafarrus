import { CORS_HEADERS, SECURITY_HEADERS, jsonResponse } from '../middleware/edgeSecurity.js';

function normalizeBookStem(s) {
  return String(s || '')
    .replace(/\.pdf$/i, '')
    .replace(/_text$/i, '')
    .replace(/_jp2\.zip$/i, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function baseNameOnly(p) {
  const s = String(p || '');
  const idx = s.lastIndexOf('/');
  return idx >= 0 ? s.slice(idx + 1) : s;
}

async function handleBookCoverApi(request, ctx) {
  const reqUrl = new URL(request.url);
  const pdfUrl = (reqUrl.searchParams.get('pdf') || '').trim();
  if (!pdfUrl || pdfUrl.length > 2048 || !/^https?:\/\//i.test(pdfUrl)) {
    return jsonResponse({ error: 'Invalid pdf parameter' }, 400, 0);
  }

  const cache = typeof caches !== 'undefined' ? caches.default : null;
  const cacheKey = new Request(reqUrl.toString(), { method: 'GET' });
  if (cache) {
    const hit = await cache.match(cacheKey);
    if (hit) return hit;
  }

  let coverUrl = null;
  const hfMatch = pdfUrl.match(
    /^https?:\/\/huggingface\.co\/datasets\/ieasybooks-org\/waqfeya-library\/resolve\/main\/(.+)\/[^/]+$/i
  );
  if (hfMatch) {
    const treeRes = await fetch(
      `https://huggingface.co/api/datasets/ieasybooks-org/waqfeya-library/tree/main/${hfMatch[1]}`,
      { headers: { 'User-Agent': 'TaffarusBookCover/1.0 (+https://taffarus.com)' } }
    );
    if (treeRes.ok) {
      const items = await treeRes.json();
      const img = Array.isArray(items)
        ? items.find((x) => x && typeof x.path === 'string' && /\.(jpg|jpeg|png|webp)$/i.test(x.path))
        : null;
      if (img) {
        const encodedPath = img.path.split('/').map(encodeURIComponent).join('/');
        coverUrl = `https://huggingface.co/datasets/ieasybooks-org/waqfeya-library/resolve/main/${encodedPath}`;
      }
    }
  } else {
    const archMatch = pdfUrl.match(
      /^https?:\/\/(?:www\.)?archive\.org\/(?:download|details)\/([^/?#]+)(?:\/(.+))?$/i
    );
    if (archMatch) {
      const item = archMatch[1];
      let decodedFile = archMatch[2] || '';
      try {
        decodedFile = decodeURIComponent(decodedFile);
      } catch {}
      const metaRes = await fetch(`https://archive.org/metadata/${encodeURIComponent(item)}`);
      if (metaRes.ok) {
        const meta = await metaRes.json();
        const server = meta.d1 || meta.server || meta.d2;
        const dir = meta.dir;
        const files = Array.isArray(meta.files) ? meta.files : [];
        const pdfCount = files.filter((f) => f && /\.pdf$/i.test(f.name)).length;
        if (pdfCount <= 1) {
          coverUrl = `https://archive.org/services/img/${encodeURIComponent(item)}`;
        } else if (server && dir && decodedFile) {
          const targetKey = normalizeBookStem(decodedFile);
          const targetBase = normalizeBookStem(baseNameOnly(decodedFile));
          for (const f of files) {
            if (!f || !f.name || !/_jp2\.zip$/i.test(f.name)) continue;
            const stem = f.name.replace(/_jp2\.zip$/i, '');
            if (normalizeBookStem(stem) === targetKey || normalizeBookStem(baseNameOnly(stem)) === targetBase) {
              const leaf = baseNameOnly(stem);
              const prefix = stem.includes('/') ? stem.slice(0, stem.lastIndexOf('/') + 1) : '';
              const innerFile = `${prefix}${leaf}_jp2/${leaf}_0000.jp2`;
              coverUrl = `https://${server}/BookReader/BookReaderImages.php?zip=${encodeURIComponent(
                `${dir}/${f.name}`
              )}&file=${encodeURIComponent(innerFile)}&id=${encodeURIComponent(item)}&scale=4&rotate=0`;
              break;
            }
          }
        }
      }
    }
  }

  if (!coverUrl) {
    return jsonResponse({ error: 'No hosted cover found' }, 404, 3600);
  }

  const imgRes = await fetch(coverUrl, {
    redirect: 'follow',
    headers: {
      'User-Agent': 'TaffarusBookCover/1.0 (+https://taffarus.com)',
      Accept: 'image/avif,image/webp,image/jpeg,image/png,*/*;q=0.8',
    },
  });
  if (!imgRes.ok) return jsonResponse({ error: 'Book cover unavailable' }, 404, 600);
  const ct = (imgRes.headers.get('content-type') || 'image/jpeg').toLowerCase();
  if (!ct.startsWith('image/') || ct.includes('svg')) {
    return jsonResponse({ error: 'Invalid cover format' }, 415, 600);
  }
  const bytes = await imgRes.arrayBuffer();
  const response = new Response(bytes, {
    status: 200,
    headers: {
      'Content-Type': ct.split(';')[0].trim(),
      'Content-Length': String(bytes.byteLength),
      'Cache-Control': 'public, max-age=2592000, immutable',
      ...SECURITY_HEADERS,
      ...CORS_HEADERS,
    },
  });
  if (cache && ctx && ctx.waitUntil) {
    ctx.waitUntil(cache.put(cacheKey, response.clone()));
  }
  return response;
}

async function handleOtaManifestApi(request, env) {
  const reqUrl = new URL(request.url);
  const platform = (request.headers.get('expo-platform') || reqUrl.searchParams.get('platform') || 'android').toLowerCase();
  const safePlatform = platform === 'ios' ? 'ios' : 'android';
  const runtimeVersion = request.headers.get('expo-runtime-version') || reqUrl.searchParams.get('runtime-version') || '1.0.0';
  const currentUpdateId = request.headers.get('expo-current-update-id') || '';

  const noUpdateHeaders = {
    'expo-protocol-version': '1',
    'expo-sfv-version': '0',
    'cache-control': 'no-store',
    ...CORS_HEADERS,
  };

  let manifest = null;
  if (env?.ASSETS && typeof env.ASSETS.fetch === 'function') {
    try {
      const assetRes = await env.ASSETS.fetch(new Request(`${reqUrl.origin}/ota/${safePlatform}-manifest.json`));
      const ct = (assetRes?.headers?.get('content-type') || '').toLowerCase();
      // Single-page-application fallback serves index.html (text/html) with HTTP 200 when a JSON file is absent
      if (assetRes && assetRes.ok && ct.includes('application/json')) {
        manifest = await assetRes.json().catch(() => null);
      }
    } catch {
      manifest = null;
    }
  }

  if (!manifest || !manifest.id || manifest.runtimeVersion !== runtimeVersion) {
    return new Response(null, { status: 204, headers: noUpdateHeaders });
  }
  const absolutize = (u) => (typeof u === 'string' && u.startsWith('/') ? `${reqUrl.origin}${u}` : u);
  const resolved = {
    ...manifest,
    launchAsset: manifest.launchAsset ? { ...manifest.launchAsset, url: absolutize(manifest.launchAsset.url) } : manifest.launchAsset,
    assets: Array.isArray(manifest.assets) ? manifest.assets.map((a) => ({ ...a, url: absolutize(a.url) })) : [],
  };
  const accept = (request.headers.get('accept') || '').toLowerCase();
  const boundary = 'lawaih-ota-boundary';
  if (currentUpdateId && currentUpdateId === resolved.id) {
    if (accept.includes('multipart/mixed')) {
      const body = `--${boundary}\r\nContent-Disposition: form-data; name="directive"\r\nContent-Type: application/json; charset=utf-8\r\n\r\n{"type":"noUpdateAvailable"}\r\n--${boundary}--\r\n`;
      return new Response(body, {
        status: 200,
        headers: { 'Content-Type': `multipart/mixed; boundary=${boundary}`, 'expo-protocol-version': '1', 'expo-sfv-version': '0', 'cache-control': 'no-store', ...CORS_HEADERS },
      });
    }
    return new Response(null, { status: 204, headers: { 'expo-protocol-version': '1', 'expo-sfv-version': '0', 'cache-control': 'no-store', ...CORS_HEADERS } });
  }
  const manifestJson = JSON.stringify(resolved);
  if (accept.includes('multipart/mixed')) {
    const body = `--${boundary}\r\nContent-Disposition: form-data; name="manifest"\r\nContent-Type: application/json; charset=utf-8\r\n\r\n${manifestJson}\r\n--${boundary}--\r\n`;
    return new Response(body, {
      status: 200,
      headers: { 'Content-Type': `multipart/mixed; boundary=${boundary}`, 'expo-protocol-version': '1', 'expo-sfv-version': '0', 'cache-control': 'no-store', ...CORS_HEADERS },
    });
  }
  return new Response(manifestJson, {
    status: 200,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'expo-protocol-version': '1', 'expo-sfv-version': '0', 'cache-control': 'no-store', ...CORS_HEADERS },
  });
}

export { handleBookCoverApi, handleOtaManifestApi };
