#!/usr/bin/env bun
/**
 * Tafarrus Automated CI Release Gates (`bun run verify:gates`)
 *
 * Enforces all Phase 1–6 security, Nastaleeq typography, reliability, hygiene,
 * and performance/bundle-budget contracts. Exits non-zero if ANY gate regresses.
 */

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = process.cwd();

interface GateResult {
  gate: string;
  passed: boolean;
  failures: string[];
  warnings: string[];
  metrics?: Record<string, string | number>;
}

function walkFiles(
  dirRel: string,
  extensions: string[],
  skipDirs: Set<string> = new Set(['node_modules', 'dist', '.git', '__tests__', 'tests'])
): string[] {
  const absDir = path.join(ROOT, dirRel);
  if (!fs.existsSync(absDir)) return [];
  const out: string[] = [];

  function recurse(current: string) {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        if (skipDirs.has(entry.name)) continue;
        recurse(full);
      } else if (extensions.some((ext) => entry.name.endsWith(ext))) {
        if (entry.name.includes('.spec.') || entry.name.includes('.test.')) continue;
        out.push(path.relative(ROOT, full));
      }
    }
  }

  recurse(absDir);
  return out;
}

function readRel(relPath: string): string {
  const abs = path.join(ROOT, relPath);
  if (!fs.existsSync(abs)) return '';
  return fs.readFileSync(abs, 'utf8');
}

function stripLineComments(src: string): string {
  return src.replace(/^\s*\/\/.*$/gm, '');
}

// ============================================================================
// Gate A: Security Gate
// ============================================================================
function runSecurityGate(): GateResult {
  const failures: string[] = [];
  const warnings: string[] = [];

  // A1: Zero files under functions/api/guide/
  const guideFiles = walkFiles('functions/api/guide', ['.js', '.ts', '.mjs', '.cjs']);
  if (guideFiles.length > 0) {
    failures.push(`Guide AI endpoints still present: ${guideFiles.join(', ')}`);
  }

  const runtimeFiles = [
    ...walkFiles('src', ['.ts', '.tsx', '.js', '.jsx']),
    ...walkFiles('worker', ['.ts', '.js']),
    ...walkFiles('functions', ['.ts', '.js']),
  ];

  // A2: Zero references to guideStreamClient or CONTENT_HOLD
  for (const rel of runtimeFiles) {
    const content = readRel(rel);
    if (/\bguideStreamClient\b|\bCONTENT_HOLD\b/.test(content)) {
      failures.push(`Forbidden Guide AI symbol (guideStreamClient/CONTENT_HOLD) in ${rel}`);
    }
  }

  // A3: No wildcard Access-Control-Allow-Origin: * in functions/api/admin/ or functions/api/sb/
  const protectedApiFiles = [
    ...walkFiles('functions/api/admin', ['.js', '.ts']),
    ...walkFiles('functions/api/sb', ['.js', '.ts']),
  ];
  for (const rel of protectedApiFiles) {
    const content = stripLineComments(readRel(rel));
    if (/['"]Access-Control-Allow-Origin['"]\s*:\s*['"]\*['"]/i.test(content)) {
      failures.push(`Wildcard CORS (Access-Control-Allow-Origin: *) in ${rel}`);
    }
  }

  // A4: No "csp": null in src-tauri/tauri.conf.json
  const tauriConf = readRel('src-tauri/tauri.conf.json');
  if (tauriConf && /"csp"\s*:\s*null\b/.test(tauriConf)) {
    failures.push('Tauri CSP is disabled ("csp": null) in src-tauri/tauri.conf.json');
  }

  // A5: No android:allowBackup="true" in AndroidManifest.xml
  const manifest = readRel('android/app/src/main/AndroidManifest.xml');
  if (manifest && /android:allowBackup\s*=\s*"true"/i.test(manifest)) {
    failures.push('android:allowBackup="true" found in android/app/src/main/AndroidManifest.xml');
  }

  // A6: No service_role anywhere in src/
  const srcFiles = walkFiles('src', ['.ts', '.tsx', '.js', '.jsx']);
  for (const rel of srcFiles) {
    const content = readRel(rel);
    if (/\bservice_role\b/i.test(content)) {
      failures.push(`Supabase service_role reference leaked in client bundle: ${rel}`);
    }
  }

  // A7: Every SECURITY DEFINER SQL function in Phase 1–6 migrations must specify SET search_path
  const migrationFiles = walkFiles('supabase/migrations', ['.sql']).filter((rel) =>
    /2026121[2-9]|phase[1-6]/i.test(path.basename(rel))
  );
  for (const rel of migrationFiles) {
    const sql = readRel(rel).replace(/--[^\n]*/g, '');
    const fnBlocks = sql.split(/CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+/i).slice(1);
    for (const block of fnBlocks) {
      const fnName = (block.match(/^([a-zA-Z0-9_."]+)/) || ['', 'unknown'])[1];
      const header = block.split(/\bAS\s+\$\$/i)[0] || '';
      if (/SECURITY\s+DEFINER/i.test(header) && !/SET\s+search_path\s*=/i.test(header)) {
        failures.push(`SECURITY DEFINER function ${fnName} in ${rel} missing SET search_path`);
      }
    }
  }

  return { gate: 'Security Gate', passed: failures.length === 0, failures, warnings };
}

// ============================================================================
// Gate B: Nastaleeq & BiDi Gate
// ============================================================================
function runNastaleeqBidiGate(): GateResult {
  const failures: string[] = [];
  const warnings: string[] = [];

  // B1: public/fonts/lawaih-fonts.css must include font-synthesis: none
  const fontsCss = readRel('public/fonts/lawaih-fonts.css');
  if (!fontsCss) {
    failures.push('Missing public/fonts/lawaih-fonts.css');
  } else if (!/font-synthesis\s*:\s*none/i.test(fontsCss)) {
    failures.push('Missing font-synthesis: none in public/fonts/lawaih-fonts.css');
  }

  // B2: Check CSS files & Nastaleeq style blocks for lineHeight < 2.2 or non-zero letterSpacing
  const cssAndStyleFiles = [
    'public/fonts/lawaih-fonts.css',
    ...walkFiles('src', ['.css']),
    'src/modules/tadabbur/ibadah/components/ibadahStyles.ts',
    'src/components/lamhat/LamhatSafeZoneOverlay.tsx',
  ].filter((rel) => fs.existsSync(path.join(ROOT, rel)));

  for (const rel of cssAndStyleFiles) {
    const content = readRel(rel);
    const ruleRegex = /([^{}]+)\{([^{}]+)\}/g;
    let match: RegExpExecArray | null;
    while ((match = ruleRegex.exec(content)) !== null) {
      const selector = match[1];
      const body = match[2];
      const isNastaleeqBlock =
        /nastaliq|nastaleeq|script-urdu|urdu-text|ibadah-.*-ur/i.test(selector) ||
        /Noto\s+Nastaliq\s+Urdu|Jameel\s+Noori\s+Nastaleeq|Mehr\s+Nastaliq/i.test(body);
      if (!isNastaleeqBlock) continue;

      const lhMatch = body.match(/line-height\s*:\s*([0-9.]+)(?![a-z%])/i);
      if (lhMatch) {
        const lh = parseFloat(lhMatch[1]);
        if (Number.isFinite(lh) && lh < 2.2) {
          failures.push(`Nastaleeq line-height ${lh} < 2.2 in ${rel} (${selector.trim().slice(0, 60)})`);
        }
      }

      const lsMatch = body.match(/letter-spacing\s*:\s*([^;!\n]+)/i);
      if (lsMatch) {
        const val = lsMatch[1].trim().toLowerCase();
        if (val !== '0' && val !== '0px' && val !== '0em' && val !== 'normal' && val !== 'inherit') {
          failures.push(`Non-zero Nastaleeq letter-spacing "${val}" in ${rel}`);
        }
      }
    }
  }

  // B3: Zero invisible BiDi override control characters (U+202A–U+202E, U+2066–U+2069)
  const runtimeFiles = [
    ...walkFiles('src', ['.ts', '.tsx', '.js', '.jsx', '.css']),
    ...walkFiles('worker', ['.ts', '.js']),
    ...walkFiles('functions', ['.ts', '.js']),
  ];
  const bidiRe = /[\u202A-\u202E\u2066-\u2069]/;
  for (const rel of runtimeFiles) {
    if (bidiRe.test(readRel(rel))) {
      failures.push(`Invisible BiDi override control character found in ${rel}`);
    }
  }

  return { gate: 'Nastaleeq & BiDi Gate', passed: failures.length === 0, failures, warnings };
}

// ============================================================================
// Gate C: Reliability & Hygiene Gate
// ============================================================================
function runReliabilityHygieneGate(): GateResult {
  const failures: string[] = [];
  const warnings: string[] = [];

  const srcFiles = walkFiles('src', ['.ts', '.tsx', '.js', '.jsx']);
  const workerAndFnFiles = [
    ...walkFiles('worker', ['.ts', '.js']),
    ...walkFiles('functions', ['.ts', '.js']),
  ];
  const allCodeFiles = [...srcFiles, ...workerAndFnFiles];

  // C1: Zero silent empty-array catch fallbacks in src/
  const silentEmptyCatchRe = /catch\s*(?:\([^)]*\))?\s*\{\s*return\s*\[\s*\]\s*;\s*\}/;
  for (const rel of srcFiles) {
    const content = readRel(rel);
    if (silentEmptyCatchRe.test(content)) {
      failures.push(`Silent catch { return []; } fallback found in ${rel}`);
    }
  }

  // C2: Zero dangerouslySetInnerHTML, console.log(, window.confirm(, window.alert(
  const forbiddenRuntimePatterns: Array<[string, RegExp]> = [
    ['dangerouslySetInnerHTML', /\bdangerouslySetInnerHTML\b/],
    ['console.log(', /\bconsole\.log\s*\(/],
    ['window.confirm(', /\bwindow\.confirm\s*\(/],
    ['window.alert(', /\bwindow\.alert\s*\(/],
  ];
  for (const rel of allCodeFiles) {
    const content = stripLineComments(readRel(rel));
    for (const [label, re] of forbiddenRuntimePatterns) {
      if (re.test(content)) {
        failures.push(`Forbidden runtime pattern "${label}" in ${rel}`);
      }
    }
  }

  // C3: Zero expo-spotify, spotifyBold, or unsplash.com og:image
  const pkgJson = readRel('package.json');
  if (pkgJson.includes('expo-spotify')) {
    failures.push('Legacy brand string "expo-spotify" found in package.json');
  }

  for (const rel of srcFiles) {
    const content = readRel(rel);
    if (/\bspotifyBold\b/.test(content)) {
      failures.push(`Legacy font token "spotifyBold" found in ${rel}`);
    }
  }

  const ogFiles = [
    'public/index.html',
    'src/services/catalogService.ts',
    'worker/index.js',
    'functions/_middleware.js',
    'functions/middleware/seoSsr.js',
    'functions/api/img.js',
  ].filter((rel) => fs.existsSync(path.join(ROOT, rel)));

  for (const rel of ogFiles) {
    const content = readRel(rel);
    if (/unsplash\.com/i.test(content)) {
      failures.push(`Forbidden unsplash.com image reference in ${rel}`);
    }
  }

  return { gate: 'Reliability & Hygiene Gate', passed: failures.length === 0, failures, warnings };
}

// ============================================================================
// Gate D: Performance & Bundle Budget Gate
// ============================================================================
function runBundleBudgetGate(): GateResult {
  const failures: string[] = [];
  const warnings: string[] = [];
  const metrics: Record<string, string | number> = {};

  const indexHtmlPath = path.join(ROOT, 'dist', 'index.html');
  if (!fs.existsSync(indexHtmlPath)) {
    failures.push('Missing dist/index.html — run production web build before verify:gates');
    return { gate: 'Performance & Bundle Budget Gate', passed: false, failures, warnings, metrics };
  }

  const indexHtml = fs.readFileSync(indexHtmlPath, 'utf8');

  // Parse initial entry JS scripts referenced in dist/index.html (exclude sw-register.js)
  const scriptSrcs: string[] = [];
  const scriptRe = /<script[^>]+src=["']([^"']+)["'][^>]*>/gi;
  let m: RegExpExecArray | null;
  while ((m = scriptRe.exec(indexHtml)) !== null) {
    const src = m[1];
    if (src.startsWith('http://') || src.startsWith('https://')) continue;
    scriptSrcs.push(src.replace(/^\/+/, ''));
  }

  // Also collect initial stylesheets referenced in dist/index.html
  const cssHrefs: string[] = [];
  const cssRe = /<link[^>]+rel=["']stylesheet["'][^>]+href=["']([^"']+)["'][^>]*>/gi;
  while ((m = cssRe.exec(indexHtml)) !== null) {
    const href = m[1];
    if (href.startsWith('http://') || href.startsWith('https://')) continue;
    cssHrefs.push(href.replace(/^\/+/, ''));
  }

  // Fallback discovery if dist/index.html uses non-standard script tags
  if (scriptSrcs.length === 0) {
    const webJsDir = path.join(ROOT, 'dist', '_expo', 'static', 'js', 'web');
    if (fs.existsSync(webJsDir)) {
      const entry = fs
        .readdirSync(webJsDir)
        .find((f) => /^AppEntry-.*\.js$/.test(f) || /^index-.*\.js$/.test(f));
      if (entry) scriptSrcs.push(path.join('_expo', 'static', 'js', 'web', entry));
    }
  }

  let primaryJsRawBytes = 0;
  let primaryJsGzBytes = 0;
  let primaryJsName = 'none';
  let totalColdLoadRawBytes = Buffer.byteLength(indexHtml, 'utf8');
  let totalColdLoadGzBytes = zlib.gzipSync(Buffer.from(indexHtml), { level: 9 }).length;

  for (const relScript of scriptSrcs) {
    const abs = path.join(ROOT, 'dist', relScript);
    if (!fs.existsSync(abs)) continue;
    const buf = fs.readFileSync(abs);
    const gz = zlib.gzipSync(buf, { level: 9 });
    totalColdLoadRawBytes += buf.length;
    totalColdLoadGzBytes += gz.length;

    if (buf.length > primaryJsRawBytes) {
      primaryJsRawBytes = buf.length;
      primaryJsGzBytes = gz.length;
      primaryJsName = relScript;
    }
  }

  for (const relCss of cssHrefs) {
    const abs = path.join(ROOT, 'dist', relCss);
    if (!fs.existsSync(abs)) continue;
    const buf = fs.readFileSync(abs);
    const gz = zlib.gzipSync(buf, { level: 9 });
    totalColdLoadRawBytes += buf.length;
    totalColdLoadGzBytes += gz.length;
  }

  if (primaryJsRawBytes === 0) {
    failures.push('Could not locate initial JS entry chunk in dist/');
  }

  const primaryGzKB = Number((primaryJsGzBytes / 1024).toFixed(2));
  const primaryRawKB = Number((primaryJsRawBytes / 1024).toFixed(2));
  const totalColdRawMB = Number((totalColdLoadRawBytes / (1024 * 1024)).toFixed(3));
  const totalColdGzKB = Number((totalColdLoadGzBytes / 1024).toFixed(2));

  metrics.entryChunk = primaryJsName;
  metrics.initialJsRawKB = primaryRawKB;
  metrics.initialJsGzipKB = primaryGzKB;
  metrics.totalColdLoadRawMB = totalColdRawMB;
  metrics.totalColdLoadGzipKB = totalColdGzKB;

  // Budget checks (re-baselined after @solar-icons/react + 13-language Tadabbur + Supabase + Reanimated):
  // - Initial JS chunk <= 900 KB gzipped (warn if > 800 KB gz)
  // - Total initial cold-load static payload < 5.0 MiB raw (5,242,880 bytes)
  const MAX_INITIAL_JS_GZ_BYTES = 900 * 1024;
  const WARN_INITIAL_JS_GZ_BYTES = 800 * 1024;
  const MAX_COLD_LOAD_BYTES = Math.floor(5.0 * 1024 * 1024); // 5,242,880 bytes

  if (primaryJsGzBytes > MAX_INITIAL_JS_GZ_BYTES) {
    failures.push(
      `Initial JS entry chunk (${primaryJsName}) is ${primaryGzKB} KB gzipped, exceeding 900 KB hard cap`
    );
  } else if (primaryJsGzBytes > WARN_INITIAL_JS_GZ_BYTES) {
    warnings.push(
      `Initial JS entry chunk (${primaryJsName}) is ${primaryGzKB} KB gzipped (> 800 KB advisory target, <= 900 KB cap)`
    );
  }

  if (totalColdLoadRawBytes >= MAX_COLD_LOAD_BYTES) {
    failures.push(
      `Total initial cold-load static payload is ${totalColdRawMB} MiB (${totalColdLoadRawBytes} bytes), exceeding < 5.0 MiB cap`
    );
  }

  return {
    gate: 'Performance & Bundle Budget Gate',
    passed: failures.length === 0,
    failures,
    warnings,
    metrics,
  };
}

// ============================================================================
// Execute All 4 Gates
// ============================================================================
function main() {
  const results: GateResult[] = [
    runSecurityGate(),
    runNastaleeqBidiGate(),
    runReliabilityHygieneGate(),
    runBundleBudgetGate(),
  ];

  console.log('\n============================================================');
  console.log('  TAFARRUS AUTOMATED CI RELEASE GATES');
  console.log('============================================================\n');

  let failedCount = 0;

  for (const res of results) {
    const status = res.passed ? 'PASS' : 'FAIL';
    console.log(`[${status}] ${res.gate}`);
    if (res.metrics) {
      for (const [k, v] of Object.entries(res.metrics)) {
        console.log(`       metric: ${k} = ${v}`);
      }
    }
    for (const w of res.warnings) {
      console.warn(`       WARN: ${w}`);
    }
    for (const f of res.failures) {
      console.error(`       FAIL: ${f}`);
    }
    if (!res.passed) failedCount += 1;
  }

  console.log('\n------------------------------------------------------------');
  console.log(
    `Result: ${results.length - failedCount}/${results.length} release gates PASSED`
  );
  console.log('------------------------------------------------------------\n');

  if (failedCount > 0) {
    process.exit(1);
  }
}

main();
