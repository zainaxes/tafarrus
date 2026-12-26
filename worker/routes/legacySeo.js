import { injectSeoHtml, isCleanScholarSlug } from '../middleware/seoSsr.js';
import { onRequestGet as handleRobotsTxtGet } from '../../functions/robots.txt.js';
import {
  SITE_ORIGIN,
  SECURITY_HEADERS,
  ALLOWED_IMAGE_HOST_SUFFIXES,
  UUID_REGEX,
  escapeXml,
  parseAllowlistedUrl,
  querySupabaseRest,
} from '../middleware/edgeSecurity.js';

const CATEGORY_SEO_META = {
  quran: {
    title: 'Quran Tilawat — Free Ad-Free Recitations | Taffarus',
    description: 'Listen to complete Surah recitations and Murattal Quran Tilawat by renowned Sunni Qaris, 100% free and ad-free on Taffarus.',
  },
  bayans: {
    title: 'Ahl-us-Sunnah Bayans & Lectures | Taffarus',
    description: 'Authentic Ahl-us-Sunnah wal-Jamaah Islamic lectures, tafsir, and spiritual discourses with zero ads.',
  },
  naats: {
    title: 'Naat Sharif & Vocals-Only Nasheeds | Taffarus',
    description: 'Pure vocal Naat Sharif, Hamd, and Manqabat without musical instruments on Taffarus.',
  },
  nasheeds: {
    title: 'Vocals-Only Nasheeds & Qasidah | Taffarus',
    description: 'Classical Arabic, Urdu, and English instrument-free vocal nasheeds on Taffarus.',
  },
  radios: {
    title: '24/7 Haramain & Islamic Live Radios | Taffarus',
    description: 'Continuous 24/7 Makkah Haram, Madinah Tilawat, and Ahl-us-Sunnah Quran live audio streams.',
  },
  azkar: {
    title: 'Morning & Evening Dua & Azkar | Taffarus',
    description: 'Listen to authentic prophetic supplications, Durood Sharif, and daily Azkar.',
  },
  books: {
    title: 'Books — Classical Islamic PDF Library | Taffarus',
    description: 'Read and download verified classical Islamic books in Urdu, Arabic, and English — 100% free and ad-free.',
  },
};

function buildSitemapXml(urls) {
  const items = urls
    .map(
      (u) =>
        `  <url><loc>${escapeXml(u.loc)}</loc>${
          u.lastmod ? `<lastmod>${escapeXml(u.lastmod)}</lastmod>` : ''
        }<changefreq>${u.changefreq || 'weekly'}</changefreq><priority>${u.priority || '0.7'}</priority></url>`
    )
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${items}\n</urlset>`;
}

async function handleSitemaps(pathname, env, hostname = '') {
  const isCreatorHost = hostname.startsWith('creator.') || hostname.startsWith('creators.');

  if (pathname === '/llms.txt') {
    const llmsBody = [
      '# Taffarus (تفرس)',
      '',
      '> 100% Free, Zero-Ads Ahl-us-Sunnah wal-Jama\'ah Islamic Audio, Quran Tilawat, Bayans, Vocals-Only Naats & Islamic Books platform.',
      '',
      '## Overview',
      `- Website: ${SITE_ORIGIN}`,
      '- Package ID: com.zainaxes.tafarrus',
      '- Access: 100% free forever, zero ads, minimal aggregate analytics, offline-capable PWA & Android app.',
      '- Doctrinal Scope: Strictly mainstream Sunni (Ahl-us-Sunnah wal-Jama\'ah — Hanafi, Maliki, Shafi\'i, Hanbali, Ash\'ari, Maturidi, classical Tasawwuf). Vocals-only Naats & Nasheeds without instruments.',
      '',
      '## Canonical Sections',
      `- Quran Tilawat: ${SITE_ORIGIN}/quran`,
      `- Bayans & Lectures: ${SITE_ORIGIN}/bayans`,
      `- Vocals-Only Naats: ${SITE_ORIGIN}/naats`,
      `- Nasheeds & Qasidah: ${SITE_ORIGIN}/nasheeds`,
      `- 24/7 Haramain & Islamic Radios: ${SITE_ORIGIN}/radios`,
      `- Dua & Azkar: ${SITE_ORIGIN}/azkar`,
      `- Islamic Books (10,000+ Classical PDF Books): ${SITE_ORIGIN}/books`,
      '',
      '## Sitemaps',
      `- Index: ${SITE_ORIGIN}/sitemap.xml`,
      `- Static: ${SITE_ORIGIN}/sitemaps/static.xml`,
      `- Scholars: ${SITE_ORIGIN}/sitemaps/scholars.xml`,
      `- Tracks: ${SITE_ORIGIN}/sitemaps/tracks-1.xml`,
      `- Books: ${SITE_ORIGIN}/sitemaps/books-1.xml`,
      `- Books Shard 2: ${SITE_ORIGIN}/sitemaps/books-2.xml`,
    ].join('\n');
    return new Response(llmsBody, {
      status: 200,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'public, max-age=3600',
        ...SECURITY_HEADERS,
      },
    });
  }

  if (pathname === '/robots.txt') {
    return handleRobotsTxtGet({
      request: new Request(`https://${hostname || 'taffarus.com'}/robots.txt`),
      env,
    });
  }

  if (pathname === '/sitemap.xml') {
    const today = new Date().toISOString().slice(0, 10);
    if (isCreatorHost) {
      const creatorOrigin = 'https://creator.taffarus.com';
      const creatorPages = [
        { path: '/', changefreq: 'weekly', priority: '1.0' },
        { path: '/marketing/web-player/', changefreq: 'weekly', priority: '0.9' },
        { path: '/get-started', changefreq: 'monthly', priority: '0.8' },
        { path: '/access', changefreq: 'monthly', priority: '0.8' },
        { path: '/publishing', changefreq: 'monthly', priority: '0.75' },
        { path: '/guide', changefreq: 'monthly', priority: '0.75' },
        { path: '/support', changefreq: 'monthly', priority: '0.65' },
      ];
      const xml = buildSitemapXml(
        creatorPages.map((p) => ({
          loc: `${creatorOrigin}${p.path}`,
          lastmod: today,
          changefreq: p.changefreq,
          priority: p.priority,
        }))
      );
      return new Response(xml, {
        status: 200,
        headers: {
          'Content-Type': 'application/xml; charset=utf-8',
          'Cache-Control': 'public, max-age=3600',
          ...SECURITY_HEADERS,
        },
      });
    }
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <sitemap><loc>${SITE_ORIGIN}/sitemaps/static.xml</loc><lastmod>${today}</lastmod></sitemap>
  <sitemap><loc>${SITE_ORIGIN}/sitemaps/scholars.xml</loc><lastmod>${today}</lastmod></sitemap>
  <sitemap><loc>${SITE_ORIGIN}/sitemaps/tracks-1.xml</loc><lastmod>${today}</lastmod></sitemap>
  <sitemap><loc>${SITE_ORIGIN}/sitemaps/books-1.xml</loc><lastmod>${today}</lastmod></sitemap>
</sitemapindex>`;
    return new Response(xml, {
      status: 200,
      headers: {
        'Content-Type': 'application/xml; charset=utf-8',
        'Cache-Control': 'public, max-age=3600',
        ...SECURITY_HEADERS,
      },
    });
  }

  if (pathname === '/sitemaps/static.xml') {
    const staticPaths = [
      '/',
      '/quran',
      '/bayans',
      '/naats',
      '/nasheeds',
      '/radios',
      '/azkar',
      '/books',
      '/scholars',
      '/explore',
      '/explore/charts',
      '/clips',
      '/download',
      '/about',
      '/help',
      '/methodology',
      '/report',
      '/support',
      '/donate',
      '/open-source',
      '/creator-guidelines',
      '/account-deletion',
      '/privacy',
      '/terms',
      '/dmca',
      '/contact',
    ];
    const xml = buildSitemapXml(
      staticPaths.map((p) => ({
        loc: `${SITE_ORIGIN}${p}`,
        changefreq: p === '/' ? 'daily' : 'weekly',
        priority: p === '/' ? '1.0' : '0.85',
      }))
    );
    return new Response(xml, {
      status: 200,
      headers: {
        'Content-Type': 'application/xml; charset=utf-8',
        'Cache-Control': 'public, max-age=3600',
        ...SECURITY_HEADERS,
      },
    });
  }

  if (pathname === '/sitemaps/scholars.xml') {
    const rows = (await querySupabaseRest(env, 'public_verified_reciters?select=slug&limit=1000')) || [];
    const xml = buildSitemapXml(
      rows
        .filter((r) => isCleanScholarSlug(r.slug))
        .map((r) => ({
          loc: `${SITE_ORIGIN}/scholar/${encodeURIComponent(r.slug)}`,
          changefreq: 'weekly',
          priority: '0.8',
        }))
    );
    return new Response(xml, {
      status: 200,
      headers: {
        'Content-Type': 'application/xml; charset=utf-8',
        'Cache-Control': 'public, max-age=3600',
        ...SECURITY_HEADERS,
      },
    });
  }

  if (pathname === '/sitemaps/books.xml') {
    const rows = (await querySupabaseRest(env, 'public_verified_books?select=id&limit=5000')) || [];
    const xml = buildSitemapXml(
      rows
        .filter((b) => b.id)
        .map((b) => ({
          loc: `${SITE_ORIGIN}/book/${encodeURIComponent(b.id)}`,
          changefreq: 'monthly',
          priority: '0.75',
        }))
    );
    return new Response(xml, {
      status: 200,
      headers: {
        'Content-Type': 'application/xml; charset=utf-8',
        'Cache-Control': 'public, max-age=3600',
        ...SECURITY_HEADERS,
      },
    });
  }

  if (pathname === '/sitemaps/tracks.xml') {
    const rows = (await querySupabaseRest(env, 'public_verified_tracks?select=id&order=is_featured.desc&limit=5000')) || [];
    const xml = buildSitemapXml(
      rows
        .filter((t) => t.id)
        .map((t) => ({
          loc: `${SITE_ORIGIN}/track/${encodeURIComponent(t.id)}`,
          changefreq: 'monthly',
          priority: '0.7',
        }))
    );
    return new Response(xml, {
      status: 200,
      headers: {
        'Content-Type': 'application/xml; charset=utf-8',
        'Cache-Control': 'public, max-age=3600',
        ...SECURITY_HEADERS,
      },
    });
  }

  return null;
}

async function resolveRouteSeo(pathname, env, searchParams = null) {
  const cleanPath = pathname.replace(/\/+$/, '') || '/';
  const canonical = `${SITE_ORIGIN}${cleanPath === '/' ? '/' : cleanPath}`;
  const defaultImage = `${SITE_ORIGIN}/og-image.png`;
  const defaultMeta = {
    status: 200,
    title: 'Taffarus — Free Ahl-us-Sunnah Audio, Quran & Books',
    description:
      '100% Free, Zero-Ads Ahl-us-Sunnah wal-Jamaah Islamic Audio, Quran Tilawat, Bayans, Naats, and Islamic Books platform.',
    canonical,
    image: defaultImage,
    noindex: false,
    jsonLd: {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'WebSite',
          name: 'Taffarus',
          url: SITE_ORIGIN,
          potentialAction: {
            '@type': 'SearchAction',
            target: `${SITE_ORIGIN}/search?q={search_term_string}`,
            'query-input': 'required name=search_term_string',
          },
        },
        {
          '@type': 'Organization',
          name: 'Taffarus',
          url: SITE_ORIGIN,
          logo: `${SITE_ORIGIN}/pwa-512x512.png`,
        },
        ...(cleanPath === '/'
          ? [
              {
                '@type': 'FAQPage',
                mainEntity: [
                  {
                    '@type': 'Question',
                    name: 'Is Taffarus completely free and ad-free?',
                    acceptedAnswer: {
                      '@type': 'Answer',
                      text: 'Yes. Taffarus is 100% free with zero advertisements and supports offline downloads for Quran Tilawat, Bayans, Naats, and classical Sunni PDF books.',
                    },
                  },
                  {
                    '@type': 'Question',
                    name: 'What Islamic content is verified on Taffarus?',
                    acceptedAnswer: {
                      '@type': 'Answer',
                      text: 'Taffarus exclusively curates authentic mainstream Ahl-us-Sunnah wal-Jamaah Quran recitations, lectures, vocals-only Naats without musical instruments, 24/7 Haramain live streams, and over 10,000 classical Sunni books.',
                    },
                  },
                ],
              },
            ]
          : []),
      ],
    },
  };

  const LEGAL_SEO_META = {
    '/about': {
      title: 'About Taffarus — ZainAxes',
      description: 'Taffarus by ZainAxes (Zain Ul Abidin) — free, ad-free Ahl-us-Sunnah Islamic audio and classical books.',
    },
    '/privacy': {
      title: 'Privacy Policy — Taffarus',
      description: 'Privacy Policy for Taffarus: no account required, local device storage, zero ads.',
    },
    '/privacy-policy': {
      title: 'Privacy Policy — Taffarus',
      description: 'Privacy Policy for Taffarus: no account required, local device storage, zero ads.',
    },
    '/terms': {
      title: 'Terms & Conditions — Taffarus',
      description: 'Terms & Conditions for Taffarus. All licenses belong to respective owners; no third-party media is hosted.',
    },
    '/terms-and-conditions': {
      title: 'Terms & Conditions — Taffarus',
      description: 'Terms & Conditions for Taffarus. All licenses belong to respective owners; no third-party media is hosted.',
    },
    '/dmca': {
      title: 'Copyright, DMCA & Content Removal — Taffarus',
      description: 'Rights-holder copyright notices, counter-notifications, and content removal requests for Taffarus via contact@taffarus.com.',
    },
    '/copyright': {
      title: 'Copyright, DMCA & Content Removal — Taffarus',
      description: 'Rights-holder copyright notices, counter-notifications, and content removal requests for Taffarus via contact@taffarus.com.',
    },
    '/contact': {
      title: 'Contact — Taffarus (ZainAxes)',
      description: 'Contact ZainAxes at contact@zainaxes.com or report content to report@zainaxes.com.',
    },
  };

  if (LEGAL_SEO_META[cleanPath]) {
    return {
      ...defaultMeta,
      status: 200,
      title: LEGAL_SEO_META[cleanPath].title,
      description: LEGAL_SEO_META[cleanPath].description,
    };
  }

  if (cleanPath === '/settings' || cleanPath === '/settings/notices') {
    return {
      ...defaultMeta,
      status: 200,
      title: cleanPath === '/settings/notices' ? 'Account Notices · Taffarus' : 'Settings · Taffarus',
      description:
        cleanPath === '/settings/notices'
          ? 'Review moderation records, status notices, and appeal links for your Taffarus account.'
          : 'Manage Taffarus playback preferences, audio quality, account sync, and offline storage.',
      noindex: true,
    };
  }

  if (cleanPath.startsWith('/appeal/')) {
    return {
      ...defaultMeta,
      status: 200,
      title: 'Moderation Appeal · Taffarus',
      description: 'Review and submit an appeal for a Taffarus moderation action.',
      noindex: true,
    };
  }

  if (cleanPath === '/' || cleanPath === '/library' || cleanPath === '/offline' || cleanPath === '/search') {
    return {
      ...defaultMeta,
      noindex: cleanPath === '/search' || cleanPath === '/library' || cleanPath === '/offline',
    };
  }

  const firstSeg = cleanPath.slice(1).split('/')[0];
  if (CATEGORY_SEO_META[firstSeg] && cleanPath === `/${firstSeg}`) {
    return {
      ...defaultMeta,
      title: CATEGORY_SEO_META[firstSeg].title,
      description: CATEGORY_SEO_META[firstSeg].description,
    };
  }

  const toSocialImage = (rawUrl) => {
    if (!rawUrl || typeof rawUrl !== 'string') return defaultImage;
    if (!parseAllowlistedUrl(rawUrl, ALLOWED_IMAGE_HOST_SUFFIXES)) return defaultImage;
    return `${SITE_ORIGIN}/api/img?url=${encodeURIComponent(rawUrl)}`;
  };

  if (cleanPath.startsWith('/scholar/')) {
    const slug = decodeURIComponent(cleanPath.slice('/scholar/'.length));
    const rows = await querySupabaseRest(
      env,
      `public_verified_reciters?select=name,slug,bio,avatar_url&slug=eq.${encodeURIComponent(slug)}&limit=1`
    );
    if (Array.isArray(rows) && rows.length === 0) {
      return {
        ...defaultMeta,
        status: 404,
        title: 'Scholar Not Found — Taffarus',
        noindex: true,
      };
    }
    const rec = rows && rows[0];
    if (rec) {
      const img = toSocialImage(rec.avatar_url);
      return {
        ...defaultMeta,
        title: `${rec.name} — Verified Ahl-us-Sunnah Scholar | Taffarus`,
        description: rec.bio || `Listen to verified Quran recitations, bayans, and lectures by ${rec.name} free on Taffarus.`,
        image: img,
        jsonLd: {
          '@context': 'https://schema.org',
          '@type': 'Person',
          name: rec.name,
          url: canonical,
          image: img,
          description: rec.bio || undefined,
        },
      };
    }
  }

  if (cleanPath.startsWith('/book/')) {
    const id = decodeURIComponent(cleanPath.slice('/book/'.length));
    if (UUID_REGEX.test(id)) {
      const rows = await querySupabaseRest(
        env,
        `public_verified_books?select=id,title,author_name,language,category,description,page_count,cover_url&id=eq.${encodeURIComponent(id)}&limit=1`
      );
      if (Array.isArray(rows) && rows.length === 0) {
        return {
          ...defaultMeta,
          status: 404,
          title: 'Book Not Found — Taffarus',
          noindex: true,
        };
      }
      const book = rows && rows[0];
      if (book) {
        const img = toSocialImage(book.cover_url);
        return {
          ...defaultMeta,
          title: `${book.title} by ${book.author_name || 'Classical Scholar'} · Taffarus Books`,
          description:
            book.description ||
            `Read and download ${book.title} (${book.language || 'Urdu'}) free in the Taffarus Books PDF reader.`,
          image: img,
          jsonLd: {
            '@context': 'https://schema.org',
            '@type': 'Book',
            name: book.title,
            image: img,
            inLanguage: book.language || 'Urdu',
            numberOfPages: book.page_count || undefined,
            author: book.author_name
              ? { '@type': 'Person', name: book.author_name }
              : undefined,
            url: canonical,
          },
        };
      }
    }
  }

  if (cleanPath === '/clips' || cleanPath === '/lamhat' || cleanPath.startsWith('/clips/') || cleanPath.startsWith('/lamhat/')) {
    const seg = cleanPath.replace(/^\/(?:clips|lamhat)\/?/, '');
    const queryClipId = searchParams ? searchParams.get('clip') || '' : '';
    const clipId = decodeURIComponent(seg || queryClipId || '').trim();
    if (UUID_REGEX.test(clipId)) {
      let rows = await querySupabaseRest(
        env,
        `public_verified_tracks?select=id,title,reciter_name,category_name,category_slug,duration_sec,cover_url,reciter_avatar_url,video_poster_url,clip_source,media_type&id=eq.${encodeURIComponent(clipId)}&limit=1`
      );
      if (!Array.isArray(rows)) {
        rows = await querySupabaseRest(
          env,
          `public_verified_tracks?select=id,title,reciter_name,category_name,category_slug,duration_sec,cover_url,reciter_avatar_url&id=eq.${encodeURIComponent(clipId)}&limit=1`
        );
      }
      const tr = Array.isArray(rows) ? rows[0] : null;
      if (tr) {
        const img = toSocialImage(tr.video_poster_url || tr.cover_url || tr.reciter_avatar_url);
        const creatorName = tr.reciter_name || 'Taffarus';
        const isNativeVideo = tr.clip_source === 'native_clip' || tr.media_type === 'video';
        const desc = `Watch & listen to ${tr.title} by ${creatorName} (${tr.category_name || 'Taffarus Clips'}) — 100% free and ad-free on Taffarus.`;
        return {
          ...defaultMeta,
          title: `${tr.title} — ${creatorName} | Taffarus Clips`.replace(/\s+/g, ' ').trim(),
          description: desc.replace(/\s+/g, ' ').trim(),
          canonical: `${SITE_ORIGIN}/clips/${encodeURIComponent(tr.id)}`,
          image: img,
          ogType: isNativeVideo ? 'video.other' : 'music.song',
          jsonLd: {
            '@context': 'https://schema.org',
            '@type': isNativeVideo ? 'VideoObject' : 'AudioObject',
            name: tr.title,
            description: desc,
            thumbnailUrl: img,
            url: `${SITE_ORIGIN}/clips/${encodeURIComponent(tr.id)}`,
            byArtist: tr.reciter_name ? { '@type': 'Person', name: tr.reciter_name } : undefined,
          },
        };
      }
    }
    return {
      ...defaultMeta,
      title: 'Taffarus Clips — Short Islamic Reflections',
      description: 'Watch and share vertical 9:16 Quran Tilawat, Naat Sharif, and Bayan reflection clips on Taffarus — 100% free and ad-free.',
      canonical: `${SITE_ORIGIN}/clips`,
    };
  }

  if (cleanPath === '/social-corner' || cleanPath === '/social') {
    return {
      ...defaultMeta,
      title: 'Social Corner — Official Islamic Posters | Taffarus',
      description: 'Download and share official Tafarrus posters for Jumma, Ramadan, Eid, Ahadeeth, Ayahs, Fiqh Masail, and Islamic gatherings — 100% free and ad-free.',
      canonical: `${SITE_ORIGIN}/social-corner`,
    };
  }

  if (cleanPath.startsWith('/track/') || cleanPath.startsWith('/t/')) {
    const prefix = cleanPath.startsWith('/t/') ? '/t/' : '/track/';
    const id = decodeURIComponent(cleanPath.slice(prefix.length));
    const rawT = searchParams ? Number.parseInt(searchParams.get('t') || '0', 10) : 0;
    const startSec = Number.isFinite(rawT) && rawT > 0 ? rawT : 0;
    const isClip = searchParams ? searchParams.get('clip') === '1' : false;
    if (UUID_REGEX.test(id)) {
      const rows = await querySupabaseRest(
        env,
        `public_verified_tracks?select=id,title,reciter_name,category_name,duration_sec,cover_url,reciter_avatar_url&id=eq.${encodeURIComponent(id)}&limit=1`
      );
      if (Array.isArray(rows) && rows.length === 0) {
        return {
          ...defaultMeta,
          status: 404,
          title: 'Track Not Found — Taffarus',
          noindex: true,
        };
      }
      const tr = rows && rows[0];
      if (tr) {
        const img = toSocialImage(tr.cover_url || tr.reciter_avatar_url);
        const mins = Math.floor(startSec / 60);
        const secs = String(startSec % 60).padStart(2, '0');
        const tsLabel = startSec > 0 ? ` (${mins}:${secs})` : '';
        return {
          ...defaultMeta,
          title: `${tr.title}${tsLabel} — ${tr.reciter_name || 'Taffarus'} | Free Audio`,
          description: isClip
            ? `Tap to hear this ${startSec > 0 ? `${mins}:${secs} ` : ''}reflection highlight from ${tr.title} by ${tr.reciter_name || 'Taffarus'} — 100% free and ad-free on Taffarus.`
            : `Listen free to ${tr.title} by ${tr.reciter_name || 'Taffarus'} (${tr.category_name || 'Islamic Audio'}) with zero ads.`,
          image: img,
          jsonLd: {
            '@context': 'https://schema.org',
            '@type': 'AudioObject',
            name: tr.title,
            thumbnailUrl: img,
            url: canonical,
            byArtist: tr.reciter_name
              ? { '@type': 'Person', name: tr.reciter_name }
              : undefined,
          },
        };
      }
    }
  }

  if (cleanPath === '/halqah' || cleanPath.startsWith('/halqah/')) {
    return {
      ...defaultMeta,
      title: 'Taffarus Halqah — Live Synced Listening Room',
      description: 'Join a live synchronized Quran, Bayan, or Naat listening circle with friends and family — 100% free and ad-free on Taffarus.',
      noindex: true,
    };
  }

  if (cleanPath === '/blend' || cleanPath.startsWith('/blend/')) {
    return {
      ...defaultMeta,
      title: 'Taffarus Blend — Shared Spiritual Taste Mix',
      description: 'Fuse your favorite Sunni Qaris, scholars, and Naat Khawans into a shared 50/50 Taffarus Blend playlist.',
      noindex: true,
    };
  }

  if (cleanPath === '/recap' || cleanPath.startsWith('/recap/')) {
    return {
      ...defaultMeta,
      title: 'Taffarus Reflection Recap — Your Listening Journey',
      description: 'Explore your Monthly, Ramadan, and Annual Quran, Bayan, and Naat listening recap on Taffarus.',
      noindex: true,
    };
  }

  if (cleanPath === '/studio') {
    return {
      ...defaultMeta,
      title: 'Taffarus Scholar & Creator Studio — Algorithmic Health & Clips',
      description: 'Transparent algorithmic distribution tiers, rewind heatmaps, and one-tap Lamhat clip publishing for verified Ahl-us-Sunnah scholars.',
      noindex: true,
    };
  }

  if (cleanPath === '/import') {
    return {
      ...defaultMeta,
      title: 'Import from Spotify & YouTube · Taffarus',
      description: 'Migrate your playlists or favorite Sunni Qaris and scholars into Taffarus in 15 seconds — no login required.',
      noindex: true,
    };
  }

  if (cleanPath === '/explore') {
    return {
      ...defaultMeta,
      title: 'Explore — New Releases, Charts & Spiritual Moods | Taffarus',
      description: 'Discover new verified Sunni releases, Global & country listening charts, and curated moods & occasions on Taffarus — 100% free and ad-free.',
    };
  }

  if (cleanPath === '/explore/new-releases') {
    return {
      ...defaultMeta,
      title: 'New Releases — Albums, Series, Mushafs & Books | Taffarus',
      description: 'Browse the latest verified Quran Mushafs, Bayan lecture series, Naat releases, and Islamic Books added to Taffarus.',
    };
  }

  if (cleanPath === '/explore/charts') {
    return {
      ...defaultMeta,
      title: 'Charts — Daily, Weekly & Monthly Top Tracks & Creators | Taffarus',
      description: 'Explore Global and country-specific Top 100 Quran, Naat, and Bayan charts alongside top verified Qaris and Scholars.',
    };
  }

  if (cleanPath === '/explore/moods' || cleanPath.startsWith('/explore/moods/')) {
    const slug = cleanPath.startsWith('/explore/moods/')
      ? decodeURIComponent(cleanPath.slice('/explore/moods/'.length))
      : '';
    const label = slug ? slug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) : 'Moods & Genres';
    return {
      ...defaultMeta,
      title: `${label} — Explore | Taffarus`,
      description: `Listen to verified Ahl-us-Sunnah Quran tilawat, Naat Sharif, and Bayans curated for ${label} on Taffarus.`,
    };
  }

  if (cleanPath.startsWith('/release/')) {
    const slug = decodeURIComponent(cleanPath.slice('/release/'.length));
    const label = slug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    return {
      ...defaultMeta,
      title: `${label} — Official Release | Taffarus`,
      description: `Stream ${label} free and ad-free on Taffarus.`,
    };
  }

  if (cleanPath.startsWith('/creator/')) {
    const slug = decodeURIComponent(cleanPath.slice('/creator/'.length));
    const label = slug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    return {
      ...defaultMeta,
      title: `${label} — Verified Creator | Taffarus`,
      description: `Explore verified recordings, albums, and collections by ${label} on Taffarus.`,
    };
  }

  return defaultMeta;
}

const WORKER_KNOWN_NON_SSR_EXACT = new Set([
  '/listen',
  '/player',
  '/clips',
  '/lamhat',
  '/social-corner',
  '/social',
  '/about-us',
  '/events',
  '/legal-notice',
  '/library',
  '/liked',
  '/offline',
  '/search',
  '/settings',
  '/settings/notices',
  '/import',
  '/halqah',
  '/blend',
  '/recap',
  '/studio',
  '/upload',
  '/profile',
  '/collection',
  '/courses',
  '/tadabbur',
  '/masail',
  '/salah',
  '/tools',
  '/tools/salah',
  '/tools/qibla',
  '/tools/tasbih',
  '/tools/hijri',
  '/auth/mobile-return',
  '/login',
  '/signup',
  '/creators',
]);

const WORKER_KNOWN_NON_SSR_PREFIXES = [
  '/clips/',
  '/lamhat/',
  '/t/',
  '/release/',
  '/creator/',
  '/creators/',
  '/collection/',
  '/playlist/',
  '/embed/track/',
  '/u/',
  '/halqah/',
  '/blend/',
  '/recap/',
  '/tadabbur/',
  '/masail/',
  '/books/',
  '/appeal/',
];

const WORKER_NOINDEX_EXACT = new Set([
  '/library',
  '/liked',
  '/offline',
  '/search',
  '/settings',
  '/settings/notices',
  '/import',
  '/halqah',
  '/blend',
  '/recap',
  '/studio',
  '/upload',
  '/profile',
  '/collection',
  '/auth/mobile-return',
  '/login',
  '/signup',
  '/creators',
]);

const WORKER_NOINDEX_PREFIXES = [
  '/t/',
  '/appeal/',
  '/halqah/',
  '/blend/',
  '/recap/',
  '/collection/',
  '/u/',
  '/embed/',
  '/creators/',
];

const CREATOR_STUDIO_PREFIXES = [
  '/login',
  '/onboarding',
  '/dashboard',
  '/studio',
  '/portal',
  '/auth/callback',
  '/upload',
  '/content',
  '/profile',
  '/admin',
];

function isKnownWorkerSpaPath(cleanPath) {
  if (WORKER_KNOWN_NON_SSR_EXACT.has(cleanPath)) return true;
  return WORKER_KNOWN_NON_SSR_PREFIXES.some((p) => cleanPath.startsWith(p));
}

function isNoIndexWorkerPath(cleanPath) {
  if (WORKER_NOINDEX_EXACT.has(cleanPath)) return true;
  return WORKER_NOINDEX_PREFIXES.some((p) => cleanPath.startsWith(p));
}

function injectSeoIntoHtml(html, seo) {
  return injectSeoHtml(html, seo);
}

export {
  handleSitemaps,
  resolveRouteSeo,
  CREATOR_STUDIO_PREFIXES,
  isKnownWorkerSpaPath,
  isNoIndexWorkerPath,
  injectSeoIntoHtml,
};
