#!/usr/bin/env tsx
/**
 * Taffarus Tadabbur Phase 5 — Offline Batch 13-Language Content Pack Generator
 *
 * Generates versioned, static JSON content packs for all 13 supported languages
 * across `fiqh`, `ibadah`, and `names`, plus `manifest.json`, cleanly OUTSIDE
 * the runtime UI so zero live LLM calls ever happen when a user reads a page.
 *
 * Usage:
 *   npx tsx scripts/tadabbur/generateLocalizedContentPacks.ts [--out public/tadabbur-packs]
 */

import fs from 'node:fs';
import path from 'node:path';
import { TADABBUR_LANGUAGES } from '../../src/modules/tadabbur/language/tadabburLanguageRegistry';
import {
  TADABBUR_LOCALIZED_CONTENT_VERSION,
  buildBundledLocalizedPack,
  buildLocalizedContentManifest,
  type LocalizedTadabburModule,
} from '../../src/modules/tadabbur/localized/tadabburLocalizedContent';

const MODULES: readonly LocalizedTadabburModule[] = ['fiqh', 'ibadah', 'names'];

function parseOutDir(argv: string[]): string {
  const idx = argv.indexOf('--out');
  if (idx !== -1 && argv[idx + 1]) {
    return path.resolve(process.cwd(), argv[idx + 1]);
  }
  return path.resolve(process.cwd(), 'public/tadabbur-packs');
}

function main(): void {
  const outDir = parseOutDir(process.argv.slice(2));
  fs.mkdirSync(outDir, { recursive: true });

  let writtenFiles = 0;

  for (const mod of MODULES) {
    const modDir = path.join(outDir, mod);
    fs.mkdirSync(modDir, { recursive: true });
    for (const { code: lang } of TADABBUR_LANGUAGES) {
      const pack = buildBundledLocalizedPack(mod, lang);
      const filename = `${lang}.${TADABBUR_LOCALIZED_CONTENT_VERSION}.json`;
      fs.writeFileSync(
        path.join(modDir, filename),
        `${JSON.stringify(pack, null, 2)}\n`,
        'utf-8'
      );
      writtenFiles += 1;
    }
  }

  const manifest = buildLocalizedContentManifest('/tadabbur-packs');
  fs.writeFileSync(
    path.join(outDir, 'manifest.json'),
    `${JSON.stringify(manifest, null, 2)}\n`,
    'utf-8'
  );

  console.log(
    `Generated ${writtenFiles} localized Tadabbur packs (version ${TADABBUR_LOCALIZED_CONTENT_VERSION}) + manifest.json in ${outDir}`
  );
}

main();
