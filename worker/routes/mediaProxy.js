import {
  CORS_HEADERS,
  SECURITY_HEADERS,
  MAX_IMAGE_BYTES,
  getCachedMediaRedirect,
  setCachedMediaRedirect,
  resolvedMediaRedirectCache,
  ALLOWED_IMAGE_HOST_SUFFIXES,
  ALLOWED_MEDIA_HOST_SUFFIXES,
  jsonResponse,
  parseAllowlistedUrl,
  fetchWithSafeRedirects,
  resolveBoundR2Target,
} from '../middleware/edgeSecurity.js';

async function handleImageProxy(request, env) {
  const reqUrl = new URL(request.url);
  const initialUrl = parseAllowlistedUrl(
    reqUrl.searchParams.get('url'),
    ALLOWED_IMAGE_HOST_SUFFIXES
  );
  if (!initialUrl) {
    return jsonResponse({ error: 'Invalid or disallowed image URL' }, 400, 0);
  }

  const r2Direct = resolveBoundR2Target(initialUrl, env);
  if (r2Direct) {
    const obj = await r2Direct.bucket.get(r2Direct.key);
    if (obj && obj.size && obj.size <= MAX_IMAGE_BYTES) {
      const headers = new Headers({
        'Cache-Control': 'public, max-age=2592000, stale-while-revalidate=86400',
        ...SECURITY_HEADERS,
        ...CORS_HEADERS,
      });
      if (typeof obj.writeHttpMetadata === 'function') obj.writeHttpMetadata(headers);
      if (!headers.get('Content-Type') || headers.get('Content-Type') === 'application/octet-stream') {
        const ext = r2Direct.key.split('.').pop()?.toLowerCase() || '';
        headers.set(
          'Content-Type',
          ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : ext === 'avif' ? 'image/avif' : 'image/jpeg'
        );
      }
      headers.set('Content-Length', String(obj.size));
      return new Response(request.method === 'HEAD' ? null : obj.body, { status: 200, headers });
    }
  }

  const { upstream, errorStatus, errorMessage } = await fetchWithSafeRedirects(
    initialUrl,
    ALLOWED_IMAGE_HOST_SUFFIXES,
    {
      method: 'GET',
      headers: {
        'User-Agent': 'TaffarusMediaProxy/1.0 (+https://taffarus.com)',
        Accept: 'image/avif,image/webp,image/apng,image/jpeg,image/png,*/*;q=0.8',
      },
    },
    8000
  );

  if (errorStatus) return jsonResponse({ error: errorMessage }, errorStatus, 0);
  if (!upstream || !upstream.ok) {
    return jsonResponse(
      { error: `Upstream returned HTTP ${upstream ? upstream.status : 502}` },
      upstream && upstream.status === 404 ? 404 : 502,
      0
    );
  }

  const contentType = (upstream.headers.get('content-type') || '').toLowerCase();
  if (!contentType.startsWith('image/') || contentType.includes('svg')) {
    return jsonResponse({ error: 'Upstream response is not a safe raster image' }, 415, 0);
  }

  const declaredLen = Number(upstream.headers.get('content-length') || 0);
  if (declaredLen > MAX_IMAGE_BYTES) {
    return jsonResponse({ error: 'Image exceeds maximum size limit' }, 413, 0);
  }

  const bytes = await upstream.arrayBuffer();
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_IMAGE_BYTES) {
    return jsonResponse({ error: 'Invalid image payload size' }, 413, 0);
  }

  return new Response(bytes, {
    status: 200,
    headers: {
      'Content-Type': contentType.split(';')[0].trim(),
      'Content-Length': String(bytes.byteLength),
      'Cache-Control': 'public, max-age=2592000, stale-while-revalidate=86400',
      ...SECURITY_HEADERS,
      ...CORS_HEADERS,
    },
  });
}

async function handleMediaProxy(request, envOrOptions = {}, maybeOptions = {}) {
  const hasEnv = envOrOptions && ('LAWAIH_R2' in envOrOptions || 'MAIN_R2' in envOrOptions || 'BOOKS_R2' in envOrOptions || 'SUPABASE_URL' in envOrOptions);
  const env = hasEnv ? envOrOptions : null;
  const options = hasEnv ? maybeOptions : envOrOptions;
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return jsonResponse({ error: 'Method not allowed' }, 405, 0);
  }

  const reqUrl = new URL(request.url);
  const initialUrl = parseAllowlistedUrl(
    reqUrl.searchParams.get('url'),
    ALLOWED_MEDIA_HOST_SUFFIXES
  );
  if (!initialUrl) {
    return jsonResponse({ error: 'Invalid or disallowed media URL' }, 400, 0);
  }

  const hostLower = initialUrl.hostname.toLowerCase();
  const isLiveRadio =
    Boolean(options.isLiveRadio) ||
    reqUrl.searchParams.get('live') === '1' ||
    hostLower.endsWith('qurango.net') ||
    hostLower.endsWith('radiojar.com') ||
    hostLower.endsWith('zeno.fm') ||
    hostLower.endsWith('quranradio.org');

  if (!isLiveRadio && env) {
    const r2Direct = resolveBoundR2Target(initialUrl, env);
    if (r2Direct) {
      const rangeHeader = request.headers.get('range');
      let r2Range;
      let isSuffixRange = false;
      let rangeInvalid = false;

      if (rangeHeader) {
        const trimmedRange = rangeHeader.trim();
        const suffixMatch = trimmedRange.match(/^bytes=-(\d+)$/i);
        if (suffixMatch) {
          isSuffixRange = true;
          const suffixLen = Number.parseInt(suffixMatch[1], 10);
          if (!Number.isFinite(suffixLen) || suffixLen <= 0) {
            rangeInvalid = true;
          } else {
            const headObj = await r2Direct.bucket.head(r2Direct.key);
            if (!headObj) {
              return jsonResponse({ error: 'Media object not found' }, 404, 0);
            }
            if (headObj.size === 0) {
              return new Response(null, {
                status: 416,
                headers: {
                  'Accept-Ranges': 'bytes',
                  'Content-Range': 'bytes */0',
                  ...SECURITY_HEADERS,
                  ...CORS_HEADERS,
                },
              });
            }
            const length = Math.min(suffixLen, headObj.size);
            r2Range = { offset: headObj.size - length, length };
          }
        } else {
          const m = trimmedRange.match(/^bytes=(\d+)-(\d*)$/i);
          if (m) {
            const start = Number.parseInt(m[1], 10);
            const end = m[2] ? Number.parseInt(m[2], 10) : undefined;
            if (Number.isFinite(start) && start >= 0 && (end === undefined || (Number.isFinite(end) && end >= start))) {
              r2Range = end !== undefined ? { offset: start, length: end - start + 1 } : { offset: start };
            } else {
              rangeInvalid = true;
            }
          } else {
            rangeInvalid = true;
          }
        }
      }

      if (rangeInvalid) {
        const headObj = await r2Direct.bucket.head(r2Direct.key);
        const totalSize = headObj ? headObj.size : '*';
        return new Response(null, {
          status: 416,
          headers: {
            'Accept-Ranges': 'bytes',
            'Content-Range': `bytes */${totalSize}`,
            ...SECURITY_HEADERS,
            ...CORS_HEADERS,
          },
        });
      }

      const obj =
        request.method === 'HEAD'
          ? await r2Direct.bucket.head(r2Direct.key)
          : await r2Direct.bucket.get(r2Direct.key, r2Range ? { range: r2Range } : undefined);
      if (obj) {
        const totalSize = obj.size || 0;
        if (r2Range && totalSize > 0 && r2Range.offset >= totalSize) {
          return new Response(null, {
            status: 416,
            headers: {
              'Accept-Ranges': 'bytes',
              'Content-Range': `bytes */${totalSize}`,
              ...SECURITY_HEADERS,
              ...CORS_HEADERS,
            },
          });
        }

        const respHeaders = new Headers({
          'Cache-Control': 'public, max-age=86400',
          'Cross-Origin-Resource-Policy': 'cross-origin',
          'Accept-Ranges': 'bytes',
          ...SECURITY_HEADERS,
          ...CORS_HEADERS,
        });
        if (typeof obj.writeHttpMetadata === 'function') obj.writeHttpMetadata(respHeaders);
        if (obj.httpEtag) respHeaders.set('ETag', obj.httpEtag);
        if (!respHeaders.get('Content-Type') || respHeaders.get('Content-Type') === 'application/octet-stream') {
          const ext = r2Direct.key.split('.').pop()?.toLowerCase() || '';
          respHeaders.set(
            'Content-Type',
            ext === 'pdf'
              ? 'application/pdf'
              : ext === 'm4a'
              ? 'audio/mp4'
              : ext === 'opus'
              ? 'audio/opus'
              : ext === 'mp4'
              ? 'video/mp4'
              : ext === 'webm'
              ? 'video/webm'
              : 'audio/mpeg'
          );
        }
        if ((r2Range || isSuffixRange) && totalSize > 0) {
          const start = r2Range.offset || 0;
          const end = r2Range.length ? Math.min(totalSize - 1, start + r2Range.length - 1) : totalSize - 1;
          respHeaders.set('Content-Range', `bytes ${start}-${end}/${totalSize}`);
          respHeaders.set('Content-Length', String(Math.max(0, end - start + 1)));
          return new Response(request.method === 'HEAD' ? null : obj.body, { status: 206, headers: respHeaders });
        }
        respHeaders.set('Content-Length', String(totalSize));
        return new Response(request.method === 'HEAD' ? null : obj.body, { status: 200, headers: respHeaders });
      }
    }
  }

  const upstreamHeaders = {
    'User-Agent': 'TaffarusAudioStream/1.0 (+https://taffarus.com)',
  };
  let requestedRange = null;
  if (isLiveRadio) {
    upstreamHeaders['Icy-MetaData'] = '0';
    upstreamHeaders.Accept = 'audio/mpeg, audio/aac, audio/*;q=0.9, */*;q=0.5';
  } else {
    const rangeHeader = request.headers.get('range');
    if (rangeHeader && /^bytes=\d*-\d*$/i.test(rangeHeader.trim())) {
      requestedRange = rangeHeader.trim();
      upstreamHeaders.Range = requestedRange;
    }
  }

  const sourceKey = initialUrl.toString();
  const cachedTarget = !isLiveRadio ? getCachedMediaRedirect(sourceKey) : null;
  const targetUrl = cachedTarget || initialUrl;

  let { upstream, finalUrl, errorStatus, errorMessage } = await fetchWithSafeRedirects(
    targetUrl,
    ALLOWED_MEDIA_HOST_SUFFIXES,
    {
      method: request.method,
      headers: upstreamHeaders,
    },
    15000,
    1,
    { disableCfCache: !isLiveRadio }
  );

  // If a cached Archive.org / CDN mirror node expired or rejected the request, retry from the origin URL once.
  if (cachedTarget && (errorStatus || !upstream || (!upstream.ok && upstream.status !== 206))) {
    resolvedMediaRedirectCache.delete(sourceKey);
    const retryRes = await fetchWithSafeRedirects(
      initialUrl,
      ALLOWED_MEDIA_HOST_SUFFIXES,
      {
        method: request.method,
        headers: upstreamHeaders,
      },
      15000,
      1,
      { disableCfCache: !isLiveRadio }
    );
    upstream = retryRes.upstream;
    finalUrl = retryRes.finalUrl;
    errorStatus = retryRes.errorStatus;
    errorMessage = retryRes.errorMessage;
  }

  if (errorStatus) return jsonResponse({ error: errorMessage }, errorStatus, 0);
  if (!upstream || (!upstream.ok && upstream.status !== 206)) {
    return jsonResponse(
      { error: `Upstream media returned HTTP ${upstream ? upstream.status : 502}` },
      upstream && upstream.status === 404 ? 404 : 502,
      0
    );
  }
  if (!isLiveRadio && finalUrl) {
    setCachedMediaRedirect(sourceKey, finalUrl);
  }

  const rawCt = (upstream.headers.get('content-type') || '').toLowerCase();
  const ct = rawCt || (isLiveRadio ? 'audio/mpeg' : 'application/octet-stream');
  const isSafeMedia =
    ct.startsWith('audio/') ||
    ct.startsWith('video/') ||
    ct.startsWith('application/pdf') ||
    ct.startsWith('application/octet-stream') ||
    ct.startsWith('binary/octet-stream') ||
    ct.includes('mpegurl') ||
    ct.includes('ogg') ||
    ct.includes('aac');

  if (!isSafeMedia) {
    return jsonResponse({ error: 'Unsupported media content type' }, 415, 0);
  }

  const normalizedCt =
    isLiveRadio && (ct.startsWith('application/octet-stream') || ct.startsWith('binary/octet-stream'))
      ? 'audio/mpeg'
      : ct.split(';')[0].trim();

  const respHeaders = new Headers({
    'Content-Type': normalizedCt,
    'Cache-Control': isLiveRadio ? 'no-store, no-cache, must-revalidate' : 'public, max-age=86400',
    'Cross-Origin-Resource-Policy': 'cross-origin',
    ...SECURITY_HEADERS,
    ...CORS_HEADERS,
  });

  if (!isLiveRadio) {
    const passthrough = ['content-length', 'content-range', 'accept-ranges', 'etag', 'last-modified'];
    for (const h of passthrough) {
      const v = upstream.headers.get(h);
      if (v) respHeaders.set(h, v);
    }
    if (!respHeaders.has('accept-ranges')) {
      respHeaders.set('accept-ranges', 'bytes');
    }
    if (reqUrl.searchParams.get('download') === '1') {
      const safeFile =
        String(reqUrl.searchParams.get('filename') || 'taffarus-audio.mp3')
          .replace(/[\r\n"\\/]+/g, '')
          .trim()
          .slice(0, 120) || 'taffarus-audio.mp3';
      respHeaders.set('Content-Disposition', `attachment; filename="${safeFile}"`);
    }

    // Safety net: if an upstream ignores Range: bytes=0-N (<= 4 MB) and returns 200 for a huge file,
    // slice the bounded prefix so PDF.js header probes never trigger a 500 MB hang.
    const upstreamLen = Number(upstream.headers.get('content-length') || 0);
    if (
      request.method === 'GET' &&
      upstream.status === 200 &&
      requestedRange &&
      upstreamLen > 8 * 1024 * 1024 &&
      upstream.body
    ) {
      const rm = requestedRange.match(/^bytes=(\d+)-(\d+)$/i);
      if (rm) {
        const rStart = Number.parseInt(rm[1], 10);
        const rEnd = Math.min(upstreamLen - 1, Number.parseInt(rm[2], 10));
        const sliceLen = rEnd - rStart + 1;
        if (rStart === 0 && sliceLen > 0 && sliceLen <= 4 * 1024 * 1024) {
          const reader = upstream.body.getReader();
          let remaining = sliceLen;
          const slicedStream = new ReadableStream({
            async pull(controller) {
              if (remaining <= 0) {
                try {
                  await reader.cancel();
                } catch {}
                controller.close();
                return;
              }
              const { value, done } = await reader.read();
              if (done || !value) {
                controller.close();
                return;
              }
              if (value.byteLength >= remaining) {
                controller.enqueue(value.subarray(0, remaining));
                remaining = 0;
                try {
                  await reader.cancel();
                } catch {}
                controller.close();
              } else {
                controller.enqueue(value);
                remaining -= value.byteLength;
              }
            },
            cancel() {
              try {
                return reader.cancel();
              } catch {
                return Promise.resolve();
              }
            },
          });
          respHeaders.set('Content-Range', `bytes 0-${rEnd}/${upstreamLen}`);
          respHeaders.set('Content-Length', String(sliceLen));
          return new Response(slicedStream, { status: 206, headers: respHeaders });
        }
      }
    }
  }

  return new Response(request.method === 'HEAD' ? null : upstream.body, {
    status: upstream.status,
    headers: respHeaders,
  });
}

async function handleArchiveBookMetadata(request) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return jsonResponse({ error: 'Method not allowed' }, 405, 0);
  }
  const reqUrl = new URL(request.url);
  const parsed = parseAllowlistedUrl(reqUrl.searchParams.get('url'), ['archive.org']);
  if (!parsed) {
    return jsonResponse({ error: 'Invalid or non-archive.org URL' }, 400, 0);
  }

  const m = parsed.pathname.match(/^\/download\/([^/]+)\/(.+)$/i);
  if (!m) {
    return jsonResponse({ error: 'Not an archive.org download path' }, 400, 0);
  }
  const identifier = decodeURIComponent(m[1]).replace(/[^a-zA-Z0-9._-]/g, '');
  const rawFilename = decodeURIComponent(m[2]).split('/').pop() || '';
  const stem = rawFilename.replace(/\.pdf$/i, '');
  if (!identifier || !stem) {
    return jsonResponse({ error: 'Missing archive identifier or filename' }, 400, 0);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  let meta;
  try {
    const resp = await fetch(`https://archive.org/metadata/${encodeURIComponent(identifier)}`, {
      headers: { 'User-Agent': 'TaffarusBookReader/1.0 (+https://taffarus.com)' },
      signal: controller.signal,
    });
    if (!resp.ok) {
      return jsonResponse({ error: `Archive metadata returned HTTP ${resp.status}` }, 502, 0);
    }
    meta = await resp.json();
  } catch {
    return jsonResponse({ error: 'Archive metadata lookup timed out' }, 504, 0);
  } finally {
    clearTimeout(timer);
  }

  const files = Array.isArray(meta?.files) ? meta.files : [];
  const server = String(meta?.d1 || meta?.d2 || meta?.server || '').trim();
  const dir = String(meta?.dir || '').trim();
  const stemLower = stem.toLowerCase();

  // Check if a lighter exact-stem PDF derivative (e.g. text/compressed PDF under 140 MB) exists
  const origFile = files.find((f) => String(f?.name || '').toLowerCase() === rawFilename.toLowerCase());
  const origBytes = Number(origFile?.size || 0);
  const smallerCandidate = files.find((f) => {
    const fn = String(f?.name || '');
    const fnLower = fn.toLowerCase();
    const sz = Number(f?.size || 0);
    return (
      fnLower === `${stemLower}.pdf` &&
      fn !== rawFilename &&
      sz > 64 * 1024 &&
      sz <= 140 * 1024 * 1024 &&
      (!origBytes || sz < origBytes * 0.75)
    );
  });

  // Check if Archive.org BookReader JP2 page images exist for instant page-by-page viewing
  const jp2Name = `${stem}_jp2.zip`;
  const jp2File =
    files.find((f) => String(f?.name || '').toLowerCase() === jp2Name.toLowerCase()) ||
    files.find((f) => String(f?.name || '').toLowerCase().endsWith('_jp2.zip'));
  let pageCount = Number(jp2File?.filecount || meta?.metadata?.imagecount || 0) || 0;

  let scandataPages = 0;
  const scandataFile =
    files.find((f) => String(f?.name || '').toLowerCase() === `${stemLower}_scandata.xml`) ||
    files.find((f) => String(f?.name || '').toLowerCase().endsWith('_scandata.xml'));
  if (!pageCount && scandataFile && server && dir) {
    try {
      const scCtrl = new AbortController();
      const scTimer = setTimeout(() => scCtrl.abort(), 5000);
      const scUrl = `https://${server}${dir}/${encodeURIComponent(String(scandataFile.name))}`;
      const scResp = await fetch(scUrl, {
        headers: { Range: 'bytes=-4096', 'User-Agent': 'TaffarusBookReader/1.0 (+https://taffarus.com)' },
        signal: scCtrl.signal,
      });
      clearTimeout(scTimer);
      if (scResp.ok || scResp.status === 206) {
        const tailXml = await scResp.text();
        const leafMatches = [...tailXml.matchAll(/<page\s+leafNum="(\d+)"/gi)];
        if (leafMatches.length > 0) {
          scandataPages = Number.parseInt(leafMatches[leafMatches.length - 1][1], 10) || 0;
        }
        if (!scandataPages) {
          const lc = tailXml.match(/<leafCount>(\d+)<\/leafCount>/i);
          if (lc) scandataPages = Number.parseInt(lc[1], 10) || 0;
        }
      }
    } catch {
      // Optional scandata count
    }
  }

  const resolvedPages = pageCount || scandataPages || 0;
  const jp2ZipName = jp2File ? String(jp2File.name) : '';
  const jp2Stem = jp2ZipName.replace(/_jp2\.zip$/i, '');
  const canBookReader = Boolean(server && dir && jp2ZipName && jp2Stem);

  return jsonResponse(
    {
      ok: true,
      identifier,
      originalBytes: origBytes || null,
      smallerPdfUrl: smallerCandidate
        ? `https://archive.org/download/${encodeURIComponent(identifier)}/${encodeURIComponent(String(smallerCandidate.name))}`
        : null,
      smallerPdfBytes: smallerCandidate ? Number(smallerCandidate.size || 0) : null,
      bookReader: canBookReader
        ? {
            server,
            dir,
            identifier,
            zipPath: `${dir}/${jp2ZipName}`,
            filePrefix: `${jp2Stem}_jp2/${jp2Stem}_`,
            pageCount: resolvedPages,
          }
        : null,
    },
    200,
    3600
  );
}

export { handleImageProxy, handleMediaProxy, handleArchiveBookMetadata };
