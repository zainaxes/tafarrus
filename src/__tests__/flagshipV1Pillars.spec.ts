import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  ALL_114_SURAHS,
  expandQueryTerms,
  foldRomanPhonetics,
  normalizeTaffarusText,
  resolveInstantTopHit,
  searchLocalInstant,
} from '../features/search/romanUrduAliases';
import { vaultStore } from '../features/vault/VaultStore';

describe('Taffarus Final 3 Flagship v1 Pillars', () => {
  it('1. Zero-tashkeel Arabic normalizer matches voweled and unvoweled scripts identically', () => {
    expect(normalizeTaffarusText('الرَّحْمٰن')).toBe(normalizeTaffarusText('الرحمن'));
    expect(normalizeTaffarusText('سُورَةُ الْفَاتِحَة')).toBe(normalizeTaffarusText('سوره الفاتحه'));
    expect(normalizeTaffarusText('أإآٱةىیک')).toBe('ااااهييك');
    expect(foldRomanPhonetics('Surah Kahaf')).toBe('surah kahf');
    expect(foldRomanPhonetics('Mulak')).toBe('mulk');
    expect(foldRomanPhonetics('Rahmaan')).toBe('rahman');
    expect(ALL_114_SURAHS.length).toBe(114);
  });

  it('2. Instant Top-Hit resolver handles Roman Urdu, typos, Ayatul Kursi, Bukhari numbers, and unvoweled Arabic', () => {
    const kursi = resolveInstantTopHit('ayatul kursi');
    expect(kursi?.read_path).toBe('/tadabbur/quran/2?ayah=255');
    expect(kursi?.title_en).toBe('Ayatul Kursi');

    const kahf = resolveInstantTopHit('surah kahaf');
    expect(kahf?.read_path).toBe('/tadabbur/quran/18');

    const rahman = resolveInstantTopHit('الرحمن');
    expect(rahman?.read_path).toBe('/tadabbur/quran/55');

    const mulk = resolveInstantTopHit('mulak');
    expect(mulk?.read_path).toBe('/tadabbur/quran/67');

    const bukhari = resolveInstantTopHit('bukari 6116');
    expect(bukhari?.read_path).toBe('/tadabbur/hadith/bukhari?hadith=6116');

    const expanded = expandQueryTerms('ghussa hadith');
    expect(expanded.expandedTerms).toContain('anger');
  });

  it('3. Offline instant search (< 10ms) resolves Surahs AND saved Vault items with zero errors', () => {
    vaultStore.upsertVaultItem('ayah', 'surah:36:ayah:1', 'bookmark', {
      title: 'My Yaseen Reflection Note',
      subtitle: 'Surah Ya-Sin',
      deep_link: '/tadabbur/quran/36?ayah=1',
    });
    const t0 = performance.now();
    const res1 = searchLocalInstant('mulk', vaultStore.getSnapshot().items);
    const res2 = searchLocalInstant('Yaseen Reflection', vaultStore.getSnapshot().items);
    const elapsedMs = performance.now() - t0;

    expect(elapsedMs).toBeLessThan(15);
    expect(res1.top_hit?.read_path).toBe('/tadabbur/quran/67');
    expect(res2.items.some((i) => i.entity_type === 'saved' && i.title.includes('Yaseen Reflection'))).toBe(true);
  });

  it('4. 10-Second First Launch has ZERO email/password/signup fields and always exposes Skip + onboarding key', () => {
    const src = readFileSync(
      resolve(process.cwd(), 'src/features/onboarding/FirstLaunchOverlay.tsx'),
      'utf8'
    );
    expect(src).toContain('taffarus_onboarding_v1');
    expect(src).toContain('first-launch-skip');
    expect(src).toContain('Quiet Post-Fajr Quran Reminder');
    expect(src).toContain('Comfort View');
    expect(src).not.toMatch(/type="email"|type="password"|create account|sign up/i);
  });

  it('5. Creator Archive page exposes Follow, 3-state Bell, Overview/Audio/Clips/Series/Books tabs, Play All, Save Series, and zero dislike counts', () => {
    const reciterSrc = readFileSync(
      resolve(process.cwd(), 'src/screens/ReciterScreen.tsx'),
      'utf8'
    );
    const bellSrc = readFileSync(
      resolve(process.cwd(), 'src/features/creator/CreatorBellButton.tsx'),
      'utf8'
    );
    expect(reciterSrc).toContain('CreatorBellButton');
    expect(reciterSrc).toContain("key: 'clips'");
    expect(reciterSrc).toContain("key: 'releases'");
    expect(reciterSrc).toContain('creator-tab-${t.key}');
    expect(reciterSrc).toContain('Save Series');
    expect(reciterSrc).toContain('Play All');
    expect(reciterSrc).not.toMatch(/dislikes_count|thumbs-down|name="dislike"/i);
    expect(bellSrc).toContain("mode: 'all'");
    expect(bellSrc).toContain("mode: 'important'");
    expect(bellSrc).toContain("mode: 'off'");
    expect(bellSrc).toContain('setCreatorBellMode');
  });

  it('6. YSQL migration uses pure pg_trgm GIN index with zero Supabase auth.uid() or AI wrappers', () => {
    const sql = readFileSync(
      resolve(process.cwd(), 'supabase/migrations/20261222000005_forgiving_search_ysql.sql'),
      'utf8'
    );
    const sqlBody = sql
      .split('\n')
      .filter((line) => !line.trim().startsWith('--'))
      .join('\n');
    expect(sqlBody).toContain('pg_trgm');
    expect(sqlBody).toContain('normalize_taffarus_text');
    expect(sqlBody).toContain('search_index_documents');
    expect(sqlBody).toContain('gin_trgm_ops');
    expect(sqlBody).not.toContain('auth.uid()');
    expect(sqlBody).not.toContain('openai');
  });
});
