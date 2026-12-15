/**
 * Optimizes public/marketing/** static pages for production:
 * - Relocates marketing theme assets to Taffarus-owned `/marketing/assets/studio/`
 * - Renames legacy template logos (`logo-247*.svg` -> `taffarus-*.svg`)
 * - Bundles 20+ fragmented CSS files into 1 clean `studio-bundle.css` (removing 16 redundant style preloads)
 * - Strips `godaddy-launch`, `incredibles-cookie-consent`, and `creatorspc` template artifacts
 * - Rewrites relative `href="index.html"` links to canonical `href="/"`
 */
import fs from 'fs';
import path from 'path';

const ROOT = process.cwd();
const SRC_THEME = path.join(ROOT, 'public', 'wp-content', 'themes', 'creatorspc');
const DEST_THEME = path.join(ROOT, 'public', 'marketing', 'assets', 'studio');

const MARKETING_PAGES = [
  'public/marketing/index.html',
  'public/marketing/about-us/index.html',
  'public/marketing/events/index.html',
  'public/marketing/legal-notice/index.html',
];

function copyDirRecursive(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    let destName = entry.name;
    if (destName === 'logo-247.svg') destName = 'taffarus-mark.svg';
    if (destName === 'logo-247artists.svg') destName = 'taffarus-studio-mark.svg';
    const destPath = path.join(dest, destName);
    if (entry.isDirectory()) {
      copyDirRecursive(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

function rewriteCssUrls(css, cssWebDir) {
  return css.replace(/url\(\s*(['"]?)([^)'"]+)\1\s*\)/gi, (full, quote, rawUrl) => {
    const trimmed = rawUrl.trim();
    if (
      !trimmed ||
      trimmed.startsWith('data:') ||
      trimmed.startsWith('http://') ||
      trimmed.startsWith('https://') ||
      trimmed.startsWith('#')
    ) {
      return full;
    }
    let resolved;
    if (trimmed.startsWith('/')) {
      resolved = trimmed
        .replace(/\/wp-content\/themes\/creatorspc/gi, '/marketing/assets/studio')
        .replace(/logo-247artists\.svg/gi, 'taffarus-studio-mark.svg')
        .replace(/logo-247\.svg/gi, 'taffarus-mark.svg');
    } else {
      resolved = path.posix
        .normalize(path.posix.join(cssWebDir, trimmed))
        .replace(/logo-247artists\.svg/gi, 'taffarus-studio-mark.svg')
        .replace(/logo-247\.svg/gi, 'taffarus-mark.svg');
    }
    return `url("${resolved}")`;
  });
}

if (!fs.existsSync(SRC_THEME)) {
  console.error('Source theme directory missing:', SRC_THEME);
  process.exit(1);
}

// 1. Copy theme assets into /marketing/assets/studio/
fs.rmSync(DEST_THEME, { recursive: true, force: true });
copyDirRecursive(SRC_THEME, DEST_THEME);

// 2. Collect all critical stylesheets across the 4 marketing pages (preserving order, deduplicated)
const cssOrder = [];
const cssSeen = new Set();
const IGNORED_CSS_PATTERNS = [
  /godaddy-launch/i,
  /incredibles-cookie-consent/i,
  /\/wp-includes\/css\/compiled\//i,
  /no-script\.css/i,
];

for (const relPage of MARKETING_PAGES) {
  const html = fs.readFileSync(path.join(ROOT, relPage), 'utf8');
  const linkRe = /<link\b[^>]*rel=["']stylesheet["'][^>]*>/gi;
  let m;
  while ((m = linkRe.exec(html)) !== null) {
    const tag = m[0];
    const hrefMatch = tag.match(/href=["']([^"']+)["']/i);
    if (!hrefMatch) continue;
    const cleanHref = hrefMatch[1].split('?')[0];
    if (IGNORED_CSS_PATTERNS.some((re) => re.test(cleanHref))) continue;
    if (!cssSeen.has(cleanHref)) {
      cssSeen.add(cleanHref);
      cssOrder.push(cleanHref);
    }
  }
}

// Also ensure marketing.css is clean if referenced
const bundleParts = ['/* Taffarus Creator Studio — Consolidated Marketing Stylesheet */'];
for (const href of cssOrder) {
  const relFile = href.replace(/^\/+/, '');
  const diskPath = path.join(ROOT, 'public', relFile);
  if (!fs.existsSync(diskPath)) {
    console.warn('[marketing] skipping missing stylesheet:', diskPath);
    continue;
  }
  const rawCss = fs.readFileSync(diskPath, 'utf8');
  const mappedWebPath = href.replace(/\/wp-content\/themes\/creatorspc/gi, '/marketing/assets/studio');
  const cssWebDir = path.posix.dirname(mappedWebPath);
  bundleParts.push(`/* Source: ${mappedWebPath} */\n${rewriteCssUrls(rawCss, cssWebDir)}`);
}

const bundleOutPath = path.join(DEST_THEME, 'studio-bundle.css');
fs.writeFileSync(bundleOutPath, bundleParts.join('\n\n'), 'utf8');
console.log(
  `[marketing] Bundled ${cssOrder.length} stylesheets into ${path.relative(ROOT, bundleOutPath)} (${(
    fs.statSync(bundleOutPath).size / 1024
  ).toFixed(1)} KB)`
);

// 3. Rewrite all 4 marketing HTML files cleanly
for (const relPage of MARKETING_PAGES) {
  const fullPath = path.join(ROOT, relPage);
  let html = fs.readFileSync(fullPath, 'utf8');

  // Remove redundant style preloads
  html = html.replace(/<link\b[^>]*rel=["']preload["'][^>]*as=["']style["'][^>]*>\s*/gi, '');

  // Replace all non-noscript stylesheet links with a single consolidated studio-bundle.css
  let insertedBundle = false;
  html = html.replace(/<link\b[^>]*rel=["']stylesheet["'][^>]*>\s*/gi, (tag) => {
    if (/no-script\.css/i.test(tag)) {
      return '<link rel="stylesheet" id="noscript-style-css" href="/marketing/assets/studio/compiled/css/no-script.css" media="all" />\n';
    }
    if (!insertedBundle) {
      insertedBundle = true;
      return '<link rel="stylesheet" id="taffarus-studio-bundle-css" href="/marketing/assets/studio/studio-bundle.css" media="all" />\n';
    }
    return '';
  });

  // Remove legacy cookie consent plugin script
  html = html.replace(/<script\b[^>]*incredibles-cookie-consent[^>]*><\/script>\s*/gi, '');

  // Update favicons & add Creator Studio manifest link
  html = html.replace(
    /<link\b[^>]*href=["']\/wp-content\/themes\/creatorspc\/static\/favicon\/[^"']+["'][^>]*>\s*/gi,
    ''
  );
  if (!html.includes('rel="manifest"')) {
    html = html.replace(
      /<\/head>/i,
      '  <link rel="manifest" href="/manifest.json" />\n  <link rel="icon" type="image/png" sizes="512x512" href="/logo-mark.png" />\n  <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />\n</head>'
    );
  }

  // Rewrite relative index.html links to canonical "/"
  html = html.replace(/href=(["'])(?:\.\.?\/)*index\.html(#[^"']*)?\1/gi, (_m, q, hash) => {
    return `href=${q}/${hash || ''}${q}`;
  });

  // Rename legacy logo filenames
  html = html.replace(/logo-247artists\.svg/gi, 'taffarus-studio-mark.svg');
  html = html.replace(/logo-247\.svg/gi, 'taffarus-mark.svg');

  // Rewrite theme paths & body class
  html = html.replace(/wp-theme-creatorspc/gi, 'wp-theme-taffarus-studio');
  html = html.replace(/\\\/wp-content\\\/themes\\\/creatorspc/gi, '\\/marketing\\/assets\\/studio');
  html = html.replace(/\/wp-content\/themes\/creatorspc/gi, '/marketing/assets/studio');

  // Remove any lingering godaddy or cookie-consent references
  html = html.replace(/godaddy-styles-css/gi, 'taffarus-styles');
  html = html.replace(/incredibles-cookie-consent/gi, 'taffarus-consent');

  fs.writeFileSync(fullPath, html, 'utf8');
  console.log(`[marketing] Cleaned ${relPage}`);
}
