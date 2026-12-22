import { describe, expect, test } from 'bun:test';
import { ALL_OFFLINE_CITIES } from '../modules/salah/data/pakistanCities';
import { isCleanHijriOccasionTrack } from '../modules/salah/hijriTrackHygiene';
import { formatSharedPrayerCountdown } from '../modules/salah/prayerClockStore';
import {
  computeDailySalahSchedule,
  computePrayerProgress,
  DEFAULT_MINUTE_OFFSETS,
} from '../modules/salah/salahEngine';
import {
  applyLocationChange,
  createInitialSalahState,
} from '../modules/salah/salahStore';
import {
  formatHHMMInTimezone,
  formatTimeInTimezone,
  getCalendarDateInTimezone,
  getShortTimezoneAbbr,
  isValidIanaTimezone,
  parseHHMMInTimezone,
  resolveCityTimezone,
  resolveRegionalPrayerDefaults,
} from '../modules/salah/salahTimezone';
import {
  getScannerText,
  isRtlScannerLang,
  resolveScannerTextMeta,
  scannerLabel,
  splitTextWithLtrTokens,
} from '../modules/tadabbur/halal-scanner/utils/scannerI18n';

describe('Audit #8: Salah Tools Timezone & Regional Defaults', () => {
  test('every bundled city resolves to a valid canonical IANA timezone', () => {
    for (const city of ALL_OFFLINE_CITIES) {
      const tz = resolveCityTimezone(city);
      expect(isValidIanaTimezone(tz)).toBe(true);
    }

    expect(resolveCityTimezone({ id: 'pk-layyah', countryCode: 'PK' })).toBe('Asia/Karachi');
    expect(resolveCityTimezone({ id: 'gb-london', countryCode: 'GB' })).toBe('Europe/London');
    expect(resolveCityTimezone({ id: 'sa-riyadh', countryCode: 'SA' })).toBe('Asia/Riyadh');
    expect(resolveCityTimezone({ id: 'id-jakarta', countryCode: 'ID' })).toBe('Asia/Jakarta');
    expect(resolveCityTimezone({ id: 'us-new-york', countryCode: 'US' })).toBe('America/New_York');
    expect(resolveCityTimezone({ id: 'us-chicago', countryCode: 'US' })).toBe('America/Chicago');
    expect(resolveCityTimezone({ id: 'us-los-angeles', countryCode: 'US' })).toBe('America/Los_Angeles');
    expect(resolveCityTimezone({ id: 'ca-vancouver', countryCode: 'CA' })).toBe('America/Vancouver');
    expect(resolveCityTimezone({ id: 'au-melbourne', countryCode: 'AU' })).toBe('Australia/Melbourne');
    expect(resolveCityTimezone({ id: 'tr-istanbul', countryCode: 'TR' })).toBe('Europe/Istanbul');
  });

  test('London formats strictly in GMT/BST (never +5h PKT) with Qibla 119°', () => {
    const winterDate = new Date('2026-12-22T12:00:00Z');
    const summerDate = new Date('2026-07-15T12:00:00Z');

    const winterSched = computeDailySalahSchedule(
      {
        latitude: 51.5072,
        longitude: -0.1276,
        preset: 'MOONSIGHTING',
        madhab: 'hanafi',
        minuteOffsets: DEFAULT_MINUTE_OFFSETS,
        timeZone: 'Europe/London',
      },
      winterDate
    );

    const fajrLondon = formatTimeInTimezone(winterSched.fard.fajr, 'Europe/London');
    const fajrKarachi = formatTimeInTimezone(winterSched.fard.fajr, 'Asia/Karachi');
    expect(fajrLondon).toMatch(/^6:\d{2} AM$/);
    expect(fajrKarachi).toMatch(/^11:\d{2} AM$/);
    expect(getShortTimezoneAbbr(winterDate, 'Europe/London')).toBe('GMT');
    expect(getShortTimezoneAbbr(summerDate, 'Europe/London')).toBe('BST');
    expect(Math.round(winterSched.qiblaBearing)).toBe(119);

    const maghribLondon = formatTimeInTimezone(winterSched.fard.maghrib, 'Europe/London');
    expect(maghribLondon).toMatch(/^3:\d{2} PM$/);

    // Calendar date boundary around PKT midnight / London evening
    const eveningUtc = new Date('2026-12-22T20:00:00Z');
    expect(getCalendarDateInTimezone(eveningUtc, 'Europe/London').dateKey).toBe('2026-12-22');
    expect(getCalendarDateInTimezone(eveningUtc, 'Asia/Karachi').dateKey).toBe('2026-12-23');

    const parsedJamaat = parseHHMMInTimezone('13:30', winterDate, 'Europe/London');
    expect(parsedJamaat).not.toBeNull();
    expect(formatHHMMInTimezone(parsedJamaat!, 'Europe/London')).toBe('13:30');

    const progress = computePrayerProgress(
      {
        latitude: 51.5072,
        longitude: -0.1276,
        preset: 'MOONSIGHTING',
        madhab: 'hanafi',
        minuteOffsets: DEFAULT_MINUTE_OFFSETS,
        timeZone: 'Europe/London',
      },
      eveningUtc
    );
    expect(progress.nextPrayerId).toBe('fajr');
    expect(getCalendarDateInTimezone(progress.nextPrayerTime, 'Europe/London').dateKey).toBe('2026-12-23');
  });

  test('auto-applies regional calculation method on cross-country switch unless manually locked', () => {
    expect(resolveRegionalPrayerDefaults('PK')).toEqual({ preset: 'SUNNI_PK_HANAFI', madhab: 'hanafi' });
    expect(resolveRegionalPrayerDefaults('GB').preset).toBe('MOONSIGHTING');
    expect(resolveRegionalPrayerDefaults('SA').preset).toBe('UMM_AL_QURA');
    expect(resolveRegionalPrayerDefaults('US').preset).toBe('ISNA');
    expect(resolveRegionalPrayerDefaults('TR').preset).toBe('DIYANET');
    expect(resolveRegionalPrayerDefaults('ID').preset).toBe('SINGAPORE');

    const initial = createInitialSalahState({
      cityId: 'pk-layyah',
      name: 'Layyah',
      region: 'Punjab',
      country: 'Pakistan',
      countryCode: 'PK',
      pillLabel: 'Layyah, PK',
      latitude: 30.9693,
      longitude: 70.9428,
      timezone: 'Asia/Karachi',
      source: 'default',
      updatedAt: 0,
    });

    const london = applyLocationChange(initial, {
      cityId: 'gb-london',
      name: 'London',
      region: 'England',
      country: 'UK',
      countryCode: 'GB',
      pillLabel: 'London, GB',
      latitude: 51.5072,
      longitude: -0.1276,
      timezone: 'Europe/London',
      source: 'manual',
      updatedAt: 1,
    });
    expect(london.preset).toBe('MOONSIGHTING');
    expect(london.location.timezone).toBe('Europe/London');

    // Manual override locks preset across country switches
    const locked = applyLocationChange(
      { ...london, preset: 'MWL', presetManualOverride: true },
      {
        cityId: 'us-new-york',
        name: 'New York',
        region: 'NY',
        country: 'USA',
        countryCode: 'US',
        pillLabel: 'New York, US',
        latitude: 40.7128,
        longitude: -74.006,
        timezone: 'America/New_York',
        source: 'manual',
        updatedAt: 2,
      }
    );
    expect(locked.preset).toBe('MWL');
  });

  test('shared countdown formatter matches cleanly in EN, UR, and AR', () => {
    const baseMs = Date.UTC(2026, 11, 22, 10, 0, 0);
    const next = new Date(baseMs + (2 * 60 + 13) * 60_000);
    expect(formatSharedPrayerCountdown(next, baseMs, 'en').text).toBe('2h 13m');
    expect(formatSharedPrayerCountdown(next, baseMs, 'ur').text).toBe('2 گھنٹے 13 منٹ');
    expect(formatSharedPrayerCountdown(next, baseMs, 'ar').text).toBe('2 س 13 د');
  });
});

describe('Audit #8: Hijri Occasion Track Hygiene', () => {
  test('filters raw filenames while preserving clean curated titles', () => {
    expect(isCleanHijriOccasionTrack({ title: 'Jerusalem 08 Track 8' })).toBe(false);
    expect(isCleanHijriOccasionTrack({ title: 'Jerusalem 07 Track 7' })).toBe(false);
    expect(isCleanHijriOccasionTrack({ title: 'CD 1 Track 03' })).toBe(false);
    expect(isCleanHijriOccasionTrack({ title: '05yc' })).toBe(false);
    expect(isCleanHijriOccasionTrack({ title: 'lecture_final.mp3' })).toBe(false);

    expect(isCleanHijriOccasionTrack({ title: 'Shab-e-Miraj Bayan' })).toBe(true);
    expect(isCleanHijriOccasionTrack({ title: 'Qaseeda Burda Sharif' })).toBe(true);
    expect(isCleanHijriOccasionTrack({ title: 'Surah Al-Isra Tilawat' })).toBe(true);
  });
});

describe('Audit #7: Halal Scanner Arabic Parity & BiDi Isolation', () => {
  test('isolates PS:3733-2022, E-codes, and acronyms inside RTL Urdu/Arabic text', () => {
    const parts = splitTextWithLtrTokens(
      'پاکستان حلال اسٹینڈرڈ PS:3733-2022 اور دارالافتاء اہلسنت'
    );
    const psPart = parts.find((p) => p.text === 'PS:3733-2022');
    expect(psPart).toEqual({ text: 'PS:3733-2022', isLtr: true });

    const eParts = splitTextWithLtrTokens('جیلاٹن (E441) اور SANHA کی تصدیق');
    expect(eParts.some((p) => p.text === 'E441' && p.isLtr)).toBe(true);
    expect(eParts.some((p) => p.text === 'SANHA' && p.isLtr)).toBe(true);
  });

  test('supports en, ur, and ar scanner labels cleanly with RTL detection', () => {
    expect(isRtlScannerLang('en')).toBe(false);
    expect(isRtlScannerLang('ur')).toBe(true);
    expect(isRtlScannerLang('ar')).toBe(true);

    expect(scannerLabel('en', 'Source', 'ماخذ', 'المصدر')).toBe('Source');
    expect(scannerLabel('ur', 'Source', 'ماخذ', 'المصدر')).toBe('ماخذ');
    expect(scannerLabel('ar', 'Source', 'ماخذ', 'المصدر')).toBe('المصدر');

    expect(getScannerText({ en: 'Halal', ur: 'حلال' }, 'ar')).toBe('Halal');
    expect(getScannerText({ en: 'Halal', ur: 'حلال', ar: 'حلال عربي' }, 'ar')).toBe('حلال عربي');

    // English fallback inside Arabic mode MUST render LTR so bullets & periods never flip
    expect(resolveScannerTextMeta({ en: 'Machine Slaughter.', ur: 'مشینی ذبح' }, 'ar')).toEqual({
      value: 'Machine Slaughter.',
      dir: 'ltr',
      lang: 'en',
    });
    expect(resolveScannerTextMeta({ en: 'Machine Slaughter.', ur: 'مشینی ذبح' }, 'ur')).toEqual({
      value: 'مشینی ذبح',
      dir: 'rtl',
      lang: 'ur',
    });
  });
});
