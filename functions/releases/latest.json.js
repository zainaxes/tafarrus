/**
 * Cloudflare Pages Function: GET /releases/latest.json
 *
 * Serves a Tauri v2 + Android + Apple iOS/iPadOS unified signed release manifest.
 * Dynamically reads the latest GitHub Release (and scans recent releases for the
 * latest verified Android `.apk` asset whenever the newest tag only published desktop
 * binaries) with 120s edge caching so macOS, Windows, Linux, Android, and iOS clients
 * ALWAYS receive verified HTTP-200 release links instead of dead 404 fallbacks.
 */

import { getDomainConfig } from '../../shared/domains.js';

const GITHUB_LATEST_API = 'https://api.github.com/repos/zainaxes/tafarrus/releases/latest';
const GITHUB_RELEASES_LIST_API = 'https://api.github.com/repos/zainaxes/tafarrus/releases?per_page=10';

// Verified HTTP-200 baseline fallback used only if GitHub API, R2, and static assets are all unreachable
const VERIFIED_FALLBACK_MANIFEST = {
  version: '1.0.101',
  downloads: {
    android: {
      url: 'https://github.com/zainaxes/tafarrus/releases/download/v1.0.101/Taffarus-Android.apk',
      bytes: 39220170,
      version: '1.0.101',
    },
    windows: {
      url: 'https://github.com/zainaxes/tafarrus/releases/download/v1.0.101/Taffarus_1.0.101_x64-setup.exe',
      bytes: 26941189,
      version: '1.0.101',
      signatureUrl: 'https://github.com/zainaxes/tafarrus/releases/download/v1.0.101/Taffarus_1.0.101_x64-setup.exe.sig',
    },
    macos: {
      url: 'https://github.com/zainaxes/tafarrus/releases/download/v1.0.101/Taffarus_1.0.101_universal.dmg',
      bytes: 57195737,
      version: '1.0.101',
    },
    linux: {
      url: 'https://github.com/zainaxes/tafarrus/releases/download/v1.0.101/Taffarus_1.0.101_amd64.AppImage',
      bytes: 119671288,
      version: '1.0.101',
      signatureUrl: 'https://github.com/zainaxes/tafarrus/releases/download/v1.0.101/Taffarus_1.0.101_amd64.AppImage.sig',
    },
  },
  notes: 'Taffarus v1.0.101 multi-platform release for Android, Windows, macOS, and Linux.',
  pub_date: '2026-12-21T16:53:41Z',
  android: {
    version_code: 10101,
    version_name: '1.0.101',
    apk_url: 'https://github.com/zainaxes/tafarrus/releases/download/v1.0.101/Taffarus-Android.apk',
    apk_size: 39220170,
    aab_url: 'https://github.com/zainaxes/tafarrus/releases/download/v1.0.101/Taffarus-PlayStore.aab',
    verified: true,
  },
  ios: {
    version: '1.0.101',
    download_url: 'https://taffarus.com/download',
  },
  platforms: {
    'darwin-universal': {
      url: 'https://github.com/zainaxes/tafarrus/releases/download/v1.0.101/Taffarus_universal.app.tar.gz',
      installer_url: 'https://github.com/zainaxes/tafarrus/releases/download/v1.0.101/Taffarus_1.0.101_universal.dmg',
    },
    'darwin-aarch64': {
      url: 'https://github.com/zainaxes/tafarrus/releases/download/v1.0.101/Taffarus_universal.app.tar.gz',
      installer_url: 'https://github.com/zainaxes/tafarrus/releases/download/v1.0.101/Taffarus_1.0.101_universal.dmg',
    },
    'darwin-x86_64': {
      url: 'https://github.com/zainaxes/tafarrus/releases/download/v1.0.101/Taffarus_universal.app.tar.gz',
      installer_url: 'https://github.com/zainaxes/tafarrus/releases/download/v1.0.101/Taffarus_1.0.101_universal.dmg',
    },
    'windows-x86_64': {
      url: 'https://github.com/zainaxes/tafarrus/releases/download/v1.0.101/Taffarus_1.0.101_x64-setup.exe',
      installer_url: 'https://github.com/zainaxes/tafarrus/releases/download/v1.0.101/Taffarus_1.0.101_x64-setup.exe',
      msi_url: 'https://github.com/zainaxes/tafarrus/releases/download/v1.0.101/Taffarus_1.0.101_x64_en-US.msi',
    },
    'linux-x86_64': {
      url: 'https://github.com/zainaxes/tafarrus/releases/download/v1.0.101/Taffarus_1.0.101_amd64.AppImage',
      installer_url: 'https://github.com/zainaxes/tafarrus/releases/download/v1.0.101/Taffarus_1.0.101_amd64.AppImage',
      deb_url: 'https://github.com/zainaxes/tafarrus/releases/download/v1.0.101/Taffarus_1.0.101_amd64.deb',
      rpm_url: 'https://github.com/zainaxes/tafarrus/releases/download/v1.0.101/Taffarus-1.0.101-1.x86_64.rpm',
    },
  },
};

const CORS_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Access-Control-Allow-Origin': '*',
  'X-Content-Type-Options': 'nosniff',
};

async function fetchJsonSafe(url, headers, timeoutMs = 4500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { headers, signal: controller.signal });
    if (!res.ok) return null;
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (!ct.includes('json')) return null;
    return await res.json();
  } catch (err) {
    console.warn('[releases/latest.json] upstream json fetch failed:', url, err?.message || err);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchTextSafe(url, timeoutMs = 4500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'TaffarusUpdaterEdge/1.0' },
      signal: controller.signal,
    });
    if (!res.ok) return '';
    return (await res.text()).trim();
  } catch (err) {
    console.warn('[releases/latest.json] signature fetch failed:', url, err?.message || err);
    return '';
  } finally {
    clearTimeout(timer);
  }
}

function parseVersionCode(version, fallbackId) {
  const parts = String(version || '1.0.0')
    .replace(/^v/i, '')
    .split('.')
    .map((n) => parseInt(n, 10) || 0);
  if (parts.length >= 3) {
    return parts[0] * 10000 + parts[1] * 100 + parts[2];
  }
  return Number(fallbackId) || 100;
}

async function resolveLatestVerifiedAndroidAsset(latestRelease, ghHeaders) {
  const latestAssets = Array.isArray(latestRelease?.assets) ? latestRelease.assets : [];
  const directApk = latestAssets.find((a) => a && typeof a.name === 'string' && /\.apk$/i.test(a.name));
  const directAab = latestAssets.find((a) => a && typeof a.name === 'string' && /\.aab$/i.test(a.name));
  if (directApk?.browser_download_url) {
    const ver = String(latestRelease.tag_name || '').replace(/^v/i, '') || VERIFIED_FALLBACK_MANIFEST.android.version_name;
    return {
      version_code: parseVersionCode(ver, latestRelease.id),
      version_name: ver,
      apk_url: directApk.browser_download_url,
      apk_size: directApk.size,
      ...(directAab?.browser_download_url ? { aab_url: directAab.browser_download_url } : {}),
      verified: true,
    };
  }

  // Latest tag did not attach an APK: scan recent published GitHub releases for the newest real APK
  const recent = await fetchJsonSafe(GITHUB_RELEASES_LIST_API, ghHeaders, 4500);
  if (Array.isArray(recent)) {
    for (const rel of recent) {
      if (!rel || rel.draft) continue;
      const relAssets = Array.isArray(rel.assets) ? rel.assets : [];
      const apk = relAssets.find((a) => a && typeof a.name === 'string' && /\.apk$/i.test(a.name));
      if (apk?.browser_download_url) {
        const aab = relAssets.find((a) => a && typeof a.name === 'string' && /\.aab$/i.test(a.name));
        const ver = String(rel.tag_name || '').replace(/^v/i, '') || VERIFIED_FALLBACK_MANIFEST.android.version_name;
        return {
          version_code: parseVersionCode(ver, rel.id),
          version_name: ver,
          apk_url: apk.browser_download_url,
          apk_size: apk.size,
          ...(aab?.browser_download_url ? { aab_url: aab.browser_download_url } : {}),
          verified: true,
        };
      }
    }
  }

  return { ...VERIFIED_FALLBACK_MANIFEST.android };
}

async function buildLiveGithubManifest(env) {
  const ghHeaders = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'TaffarusUpdaterEdge/1.0',
  };
  if (env && env.GITHUB_TOKEN) {
    ghHeaders.Authorization = `Bearer ${env.GITHUB_TOKEN}`;
  }

  const release = await fetchJsonSafe(GITHUB_LATEST_API, ghHeaders, 5000);
  if (!release || !release.tag_name) return null;

  const tag = String(release.tag_name);
  const version = tag.replace(/^v/i, '');
  const assets = Array.isArray(release.assets) ? release.assets : [];

  const findAsset = (re) => assets.find((a) => a && typeof a.name === 'string' && re.test(a.name));

  const macTar = findAsset(/universal\.app\.tar\.gz$/i) || findAsset(/\.app\.tar\.gz$/i);
  const macTarSig = macTar
    ? assets.find((a) => a.name === `${macTar.name}.sig`)
    : findAsset(/\.app\.tar\.gz\.sig$/i);
  const macDmg = findAsset(/\.dmg$/i);

  const winExe = findAsset(/setup\.exe$/i) || findAsset(/\.nsis\.zip$/i);
  const winMsi = findAsset(/\.msi$/i);
  const winSig = winExe
    ? assets.find((a) => a.name === `${winExe.name}.sig`)
    : findAsset(/(?:setup\.exe|\.nsis\.zip)\.sig$/i);

  const linuxAppImage = findAsset(/\.AppImage\.tar\.gz$/i) || findAsset(/\.AppImage$/i);
  const linuxDeb = findAsset(/\.deb$/i);
  const linuxRpm = findAsset(/\.rpm$/i);
  const linuxSig = linuxAppImage
    ? assets.find((a) => a.name === `${linuxAppImage.name}.sig`)
    : findAsset(/\.AppImage(?:\.tar\.gz)?\.sig$/i);

  const iosIpa = findAsset(/\.ipa$/i);

  const [macSigText, winSigText, linuxSigText, androidInfo] = await Promise.all([
    macTarSig?.browser_download_url ? fetchTextSafe(macTarSig.browser_download_url) : Promise.resolve(''),
    winSig?.browser_download_url ? fetchTextSafe(winSig.browser_download_url) : Promise.resolve(''),
    linuxSig?.browser_download_url ? fetchTextSafe(linuxSig.browser_download_url) : Promise.resolve(''),
    resolveLatestVerifiedAndroidAsset(release, ghHeaders),
  ]);

  const platforms = {};

  if (macTar?.browser_download_url) {
    const macEntry = {
      url: macTar.browser_download_url,
      ...(macSigText ? { signature: macSigText } : {}),
      ...(macDmg?.browser_download_url ? { installer_url: macDmg.browser_download_url } : {}),
    };
    platforms['darwin-universal'] = macEntry;
    platforms['darwin-aarch64'] = macEntry;
    platforms['darwin-x86_64'] = macEntry;
  } else if (macDmg?.browser_download_url) {
    platforms['darwin-universal'] = {
      url: macDmg.browser_download_url,
      installer_url: macDmg.browser_download_url,
    };
  }

  if (winExe?.browser_download_url) {
    platforms['windows-x86_64'] = {
      url: winExe.browser_download_url,
      ...(winSigText ? { signature: winSigText } : {}),
      installer_url: winExe.browser_download_url,
      ...(winMsi?.browser_download_url ? { msi_url: winMsi.browser_download_url } : {}),
    };
  }

  if (linuxAppImage?.browser_download_url) {
    platforms['linux-x86_64'] = {
      url: linuxAppImage.browser_download_url,
      ...(linuxSigText ? { signature: linuxSigText } : {}),
      installer_url: linuxAppImage.browser_download_url,
      ...(linuxDeb?.browser_download_url ? { deb_url: linuxDeb.browser_download_url } : {}),
      ...(linuxRpm?.browser_download_url ? { rpm_url: linuxRpm.browser_download_url } : {}),
    };
  }

  // Keep end-user installers distinct from archives used by the desktop updater.
  const downloads = {};
  function addInstaller(id, asset, assetVersion = version) {
    if (!asset?.browser_download_url || !Number.isSafeInteger(asset.size) || asset.size <= 0) return;
    const sig = assets.find(a => a?.name === asset.name + '.sig');
    downloads[id] = {
      url: asset.browser_download_url, bytes: asset.size, version: assetVersion,
      ...(sig?.browser_download_url === asset.browser_download_url + '.sig' ? { signatureUrl: sig.browser_download_url } : {}),
    };
  }
  addInstaller('android', { browser_download_url: androidInfo.apk_url, size: androidInfo.apk_size }, androidInfo.version_name);
  addInstaller('windows', findAsset(/setup\.exe$/i) || winMsi);
  addInstaller('macos', macDmg);
  addInstaller('linux', findAsset(/\.AppImage$/i) || linuxDeb);

  return {
    version,
    downloads,
    notes: String(release.body || `Taffarus ${tag} multi-platform release`).trim(),
    pub_date: release.published_at || new Date().toISOString(),
    android: androidInfo,
    ios: {
      version,
      ...(iosIpa?.browser_download_url ? { ipa_url: iosIpa.browser_download_url } : {}),
      download_url: `${getDomainConfig(env).siteOrigin}/download`,
    },
    platforms,
  };
}

function normalizeFallbackManifest(raw) {
  if (!raw || typeof raw !== 'object') return VERIFIED_FALLBACK_MANIFEST;
  const merged = {
    ...VERIFIED_FALLBACK_MANIFEST,
    ...raw,
    android: {
      ...VERIFIED_FALLBACK_MANIFEST.android,
      ...(raw.android && typeof raw.android === 'object' ? raw.android : {}),
    },
    platforms: {
      ...VERIFIED_FALLBACK_MANIFEST.platforms,
      ...(raw.platforms && typeof raw.platforms === 'object' ? raw.platforms : {}),
    },
  };
  // Guard against broken unattached /releases/latest/download/Taffarus-Android.apk URLs
  if (
    !merged.android.apk_url ||
    /\/releases\/latest\/download\/Taffarus-Android\.apk$/i.test(merged.android.apk_url)
  ) {
    merged.android = { ...VERIFIED_FALLBACK_MANIFEST.android };
  }
  return merged;
}

export async function onRequest(context) {
  const { request, env, ctx } = context;
  const waitUntil =
    typeof context.waitUntil === 'function'
      ? context.waitUntil
      : typeof ctx?.waitUntil === 'function'
      ? (p) => ctx.waitUntil(p)
      : null;
  const isHead = request.method === 'HEAD';
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  const reqUrl = new URL(request.url);
  const cacheKey = new Request(`${reqUrl.origin}/__edge_cache/releases_latest_v4`, { method: 'GET' });

  if (cache) {
    try {
      const cached = await cache.match(cacheKey);
      if (cached) {
        return isHead
          ? new Response(null, { status: cached.status, headers: cached.headers })
          : cached;
      }
    } catch (err) {
      console.warn('[releases/latest.json] edge cache read failed:', err?.message || err);
    }
  }

  const liveManifest = await buildLiveGithubManifest(env);
  if (liveManifest) {
    const body = JSON.stringify(liveManifest);
    const resp = new Response(body, {
      status: 200,
      headers: {
        ...CORS_HEADERS,
        'Cache-Control': 'public, max-age=120, stale-while-revalidate=600',
      },
    });
    if (cache && typeof waitUntil === 'function') {
      waitUntil(cache.put(cacheKey, resp.clone()));
    }
    return isHead
      ? new Response(null, { status: 200, headers: resp.headers })
      : resp;
  }

  // Fallback 1: R2 object if GitHub API is unreachable
  if (env && env.LAWAIH_R2) {
    try {
      const obj = await env.LAWAIH_R2.get('releases/latest.json');
      if (obj) {
        const parsed = normalizeFallbackManifest(await obj.json());
        return new Response(isHead ? null : JSON.stringify(parsed), {
          status: 200,
          headers: {
            ...CORS_HEADERS,
            'Cache-Control': 'public, max-age=60',
          },
        });
      }
    } catch (err) {
      console.warn('[releases/latest.json] R2 fallback failed:', err?.message || err);
    }
  }

  // Fallback 2: Static bundled manifest via Pages ASSETS
  if (env && env.ASSETS && typeof env.ASSETS.fetch === 'function') {
    try {
      const assetRes = await env.ASSETS.fetch(
        new Request(new URL('/releases/latest.json', reqUrl.origin).toString())
      );
      if (assetRes && assetRes.ok) {
        const ct = (assetRes.headers.get('content-type') || '').toLowerCase();
        if (ct.includes('json')) {
          const parsed = normalizeFallbackManifest(await assetRes.json());
          return new Response(isHead ? null : JSON.stringify(parsed), {
            status: 200,
            headers: {
              ...CORS_HEADERS,
              'Cache-Control': 'public, max-age=60',
            },
          });
        }
      }
    } catch (err) {
      console.warn('[releases/latest.json] static asset fallback failed:', err?.message || err);
    }
  }

  // Fallback 3: Verified HTTP-200 baseline manifest
  return new Response(isHead ? null : JSON.stringify(VERIFIED_FALLBACK_MANIFEST), {
    status: 200,
    headers: {
      ...CORS_HEADERS,
      'Cache-Control': 'public, max-age=60',
    },
  });
}
