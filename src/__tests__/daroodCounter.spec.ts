import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import {
  DAROOD_CRON_EXPR,
  computeDaroodLeaderboardRows,
  getPktDateString,
  normalizeCountryCode,
  validateDaroodDelta,
} from '../../worker/daroodRoutes.js';
import {
  formatCompactDarood,
  getCountryName,
  getPktDateKey,
} from '../features/darood/countryMeta';

describe('1 Billion Darood Shareef Counter', () => {
  test('delta validation strictly allows integers 1..33 only', () => {
    expect(validateDaroodDelta(1)).toBe(true);
    expect(validateDaroodDelta(33)).toBe(true);
    expect(validateDaroodDelta(0)).toBe(false);
    expect(validateDaroodDelta(34)).toBe(false);
    expect(validateDaroodDelta(-5)).toBe(false);
    expect(validateDaroodDelta(1.5)).toBe(false);
    expect(validateDaroodDelta('10')).toBe(false);
    expect(validateDaroodDelta(null)).toBe(false);
  });

  test('country code normalizer defaults invalid/missing to XX', () => {
    expect(normalizeCountryCode('pk')).toBe('PK');
    expect(normalizeCountryCode('GB')).toBe('GB');
    expect(normalizeCountryCode('IND')).toBe('XX');
    expect(normalizeCountryCode('')).toBe('XX');
    expect(normalizeCountryCode(undefined)).toBe('XX');
  });

  test('country name resolver never emits raw 2-letter ISO codes', () => {
    expect(getCountryName('PK')).toBe('Pakistan');
    expect(getCountryName('IN')).toBe('India');
    expect(getCountryName('GB')).toBe('United Kingdom');
    expect(getCountryName('XX')).toBe('Other Regions');
    expect(getCountryName('ZZ')).not.toBe('ZZ');
  });

  test('PKT date string rolls over accurately at 19:00 UTC (00:00 PKT)', () => {
    expect(getPktDateString(new Date('2026-12-23T18:59:59Z'))).toBe('2026-12-23');
    expect(getPktDateString(new Date('2026-12-23T19:00:00Z'))).toBe('2026-12-24');
    expect(getPktDateKey(new Date('2026-12-23T19:00:00Z'))).toBe('2026-12-24');
  });

  test('daily rollup computes up/down/same movements and excludes XX, max 11 rows', () => {
    const prev = [
      { rank: 1, country_code: 'PK' },
      { rank: 2, country_code: 'IN' },
      { rank: 3, country_code: 'ID' },
    ];
    const agg = [
      { country_code: 'XX', total_count: 999999 },
      { country_code: 'ID', total_count: 500 }, // was 3 -> up
      { country_code: 'PK', total_count: 400 }, // was 1 -> down
      { country_code: 'TR', total_count: 350 }, // new -> up
      { country_code: 'IN', total_count: 300 }, // was 2 -> down
      { country_code: 'SA', total_count: 200 },
      { country_code: 'EG', total_count: 190 },
      { country_code: 'GB', total_count: 180 },
      { country_code: 'US', total_count: 170 },
      { country_code: 'MY', total_count: 160 },
      { country_code: 'BD', total_count: 150 },
      { country_code: 'AE', total_count: 140 },
      { country_code: 'QA', total_count: 130 },
    ];
    const out = computeDaroodLeaderboardRows(agg, prev, '2026-12-24');
    expect(out.length).toBe(11);
    expect(out.find((r: any) => r.country_code === 'XX')).toBeUndefined();
    expect(out[0]).toMatchObject({ rank: 1, country_code: 'ID', movement: 'up' });
    expect(out[1]).toMatchObject({ rank: 2, country_code: 'PK', movement: 'down' });
    expect(out[2]).toMatchObject({ rank: 3, country_code: 'TR', movement: 'up' });
    expect(out[3]).toMatchObject({ rank: 4, country_code: 'IN', movement: 'down' });
  });

  test('cold-start rollup without prior snapshot marks all same', () => {
    const out = computeDaroodLeaderboardRows(
      [
        { country_code: 'PK', total_count: 100 },
        { country_code: 'GB', total_count: 50 },
      ],
      [],
      '2026-12-23'
    );
    expect(out[0].movement).toBe('same');
    expect(out[1].movement).toBe('same');
  });

  test('compact formatter scales cleanly', () => {
    expect(formatCompactDarood(0)).toBe('0');
    expect(formatCompactDarood(450)).toBe('450');
    expect(formatCompactDarood(12400)).toBe('12.4K');
    expect(formatCompactDarood(12450320)).toBe('12.5M');
    expect(formatCompactDarood(1000000000)).toBe('1B');
  });

  test('wrangler.toml registers 0 19 * * * (00:00 PKT) cron trigger', () => {
    expect(DAROOD_CRON_EXPR).toBe('0 19 * * *');
    const wrangler = readFileSync(resolve(process.cwd(), 'wrangler.toml'), 'utf8');
    expect(wrangler).toContain('"0 19 * * *"');
  });
});
