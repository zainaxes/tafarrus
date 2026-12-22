/**
 * Pure IANA Timezone & Regional Calculation Default Resolver for Taffarus Salah Tools.
 * Zero React Native imports, zero network calls — works identically in Web, Android, Tauri, and Bun tests.
 */

import type { CalculationPresetId, MadhabId } from './salahEngine';

const CITY_TIMEZONE_OVERRIDES: Record<string, string> = {
  // Multi-zone USA
  'us-new-york': 'America/New_York',
  'us-dearborn': 'America/New_York',
  'us-chicago': 'America/Chicago',
  'us-houston': 'America/Chicago',
  'us-dallas': 'America/Chicago',
  'us-los-angeles': 'America/Los_Angeles',
  // Multi-zone Canada
  'ca-toronto': 'America/Toronto',
  'ca-mississauga': 'America/Toronto',
  'ca-vancouver': 'America/Vancouver',
  // Multi-zone Australia
  'au-sydney': 'Australia/Sydney',
  'au-melbourne': 'Australia/Melbourne',
};

const COUNTRY_DEFAULT_TIMEZONE: Record<string, string> = {
  PK: 'Asia/Karachi',
  IN: 'Asia/Kolkata',
  BD: 'Asia/Dhaka',
  SA: 'Asia/Riyadh',
  AE: 'Asia/Dubai',
  QA: 'Asia/Qatar',
  KW: 'Asia/Kuwait',
  OM: 'Asia/Muscat',
  BH: 'Asia/Bahrain',
  JO: 'Asia/Amman',
  TR: 'Europe/Istanbul',
  EG: 'Africa/Cairo',
  GB: 'Europe/London',
  UK: 'Europe/London',
  IE: 'Europe/Dublin',
  FR: 'Europe/Paris',
  DE: 'Europe/Berlin',
  ZA: 'Africa/Johannesburg',
  MY: 'Asia/Kuala_Lumpur',
  ID: 'Asia/Jakarta',
  SG: 'Asia/Singapore',
  US: 'America/New_York',
  CA: 'America/Toronto',
  AU: 'Australia/Sydney',
};

const TIMEZONE_ALIASES: Record<string, string> = {
  'Asia/Calcutta': 'Asia/Kolkata',
  'Asia/Katmandu': 'Asia/Kathmandu',
  'Asia/Dacca': 'Asia/Dhaka',
  'Europe/Belfast': 'Europe/London',
  'Etc/UTC': 'UTC',
  'Etc/GMT': 'UTC',
};

const MIN_MS = 60_000;

export function normalizeTimezoneId(tz: string | undefined | null): string {
  const clean = (tz || '').trim();
  if (!clean) return 'UTC';
  return TIMEZONE_ALIASES[clean] || clean;
}

export function getBrowserTimezone(): string {
  try {
    return normalizeTimezoneId(Intl.DateTimeFormat().resolvedOptions().timeZone);
  } catch {
    return 'UTC';
  }
}

export function isValidIanaTimezone(tz: string | undefined | null): tz is string {
  if (!tz || typeof tz !== 'string') return false;
  try {
    Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function resolveCityTimezone(city: {
  id?: string;
  cityId?: string;
  countryCode?: string;
  timezone?: string;
}): string {
  if (city.timezone && isValidIanaTimezone(city.timezone)) {
    return normalizeTimezoneId(city.timezone);
  }
  const key = (city.id || city.cityId || '').toLowerCase();
  if (key && CITY_TIMEZONE_OVERRIDES[key]) {
    return CITY_TIMEZONE_OVERRIDES[key];
  }
  const cc = (city.countryCode || '').toUpperCase();
  if (cc === 'GPS') {
    return getBrowserTimezone();
  }
  if (cc && COUNTRY_DEFAULT_TIMEZONE[cc]) {
    return COUNTRY_DEFAULT_TIMEZONE[cc];
  }
  return getBrowserTimezone();
}

export function isDifferentFromBrowserTimezone(
  targetTz: string | undefined | null,
  browserTz: string = getBrowserTimezone()
): boolean {
  if (!targetTz) return false;
  return normalizeTimezoneId(targetTz) !== normalizeTimezoneId(browserTz);
}

/**
 * Format a Date strictly inside the target city's IANA timezone (e.g. "5:42 AM").
 * Never falls back to browser local timezone when a valid IANA zone is passed.
 */
export function formatTimeInTimezone(
  date: Date,
  timeZone?: string,
  locale: string = 'en-US'
): string {
  const safeTz = isValidIanaTimezone(timeZone) ? timeZone : undefined;
  try {
    const formatted = new Intl.DateTimeFormat(locale, {
      timeZone: safeTz,
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).format(date);
    return formatted.replace(/\u202F/g, ' ').replace(/\u00A0/g, ' ').trim();
  } catch {
    const h24 = date.getHours();
    const m = String(date.getMinutes()).padStart(2, '0');
    const suffix = h24 >= 12 ? 'PM' : 'AM';
    const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
    return `${h12}:${m} ${suffix}`;
  }
}

/**
 * Format a Date as 24-hour "HH:mm" strictly in the target city's IANA timezone.
 */
export function formatHHMMInTimezone(date: Date, timeZone?: string): string {
  const safeTz = isValidIanaTimezone(timeZone) ? timeZone : undefined;
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: safeTz,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(date);
    const rawH = parts.find((p) => p.type === 'hour')?.value ?? '00';
    const h = rawH === '24' ? '00' : rawH.padStart(2, '0');
    const m = (parts.find((p) => p.type === 'minute')?.value ?? '00').padStart(2, '0');
    return `${h}:${m}`;
  } catch {
    const h = String(date.getHours()).padStart(2, '0');
    const m = String(date.getMinutes()).padStart(2, '0');
    return `${h}:${m}`;
  }
}

/**
 * Return the short timezone abbreviation (e.g. "GMT", "BST", "PKT", "EST") for `date`.
 */
export function getShortTimezoneAbbr(date: Date, timeZone?: string): string {
  const safeTz = isValidIanaTimezone(timeZone) ? timeZone : getBrowserTimezone();
  try {
    const locale =
      safeTz === 'Europe/London' || safeTz === 'Europe/Dublin' ? 'en-GB' : 'en-US';
    const parts = new Intl.DateTimeFormat(locale, {
      timeZone: safeTz,
      timeZoneName: 'short',
    }).formatToParts(date);
    const tzName = parts.find((p) => p.type === 'timeZoneName')?.value?.trim();
    if (tzName) {
      if (tzName === 'GMT+0' || tzName === 'UTC+0' || tzName === 'GMT-0') return 'GMT';
      if (safeTz === 'Europe/London' && tzName === 'GMT+1') return 'BST';
      return tzName;
    }
  } catch {
    // fallback below
  }
  return safeTz.split('/').pop() || 'UTC';
}

/**
 * Extract the calendar year / 0-based month / day-of-month / YYYY-MM-DD key
 * inside the target city's IANA timezone.
 */
export function getCalendarDateInTimezone(
  date: Date,
  timeZone?: string
): { year: number; month: number; day: number; dateKey: string } {
  const safeTz = isValidIanaTimezone(timeZone) ? timeZone : undefined;
  if (!safeTz) {
    const year = date.getFullYear();
    const month = date.getMonth();
    const day = date.getDate();
    return {
      year,
      month,
      day,
      dateKey: `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
    };
  }
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: safeTz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const year = Number(parts.find((p) => p.type === 'year')?.value ?? date.getUTCFullYear());
  const month1 = Number(parts.find((p) => p.type === 'month')?.value ?? date.getUTCMonth() + 1);
  const day = Number(parts.find((p) => p.type === 'day')?.value ?? date.getUTCDate());
  return {
    year,
    month: month1 - 1,
    day,
    dateKey: `${year}-${String(month1).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
  };
}

/**
 * Return the exact UTC offset in minutes for `timeZone` at instant `date` (east positive, DST-aware).
 */
export function getTimezoneOffsetMinutesAt(date: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const val = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const rawHour = val('hour');
  const hour = rawHour === 24 ? 0 : rawHour;
  const asUtcMs = Date.UTC(
    val('year'),
    val('month') - 1,
    val('day'),
    hour,
    val('minute'),
    val('second')
  );
  const wholeSecUtcMs = Math.floor(date.getTime() / 1000) * 1000;
  return Math.round((asUtcMs - wholeSecUtcMs) / MIN_MS);
}

/**
 * Parse a wall-clock "HH:mm" string on `baseDate`'s calendar date in `timeZone` into a UTC Date.
 * Uses a two-pass offset adjustment to stay accurate across DST transitions.
 */
export function parseHHMMInTimezone(
  hhmm: string | undefined,
  baseDate: Date,
  timeZone: string
): Date | null {
  if (!hhmm || !isValidIanaTimezone(timeZone)) return null;
  const match = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const mins = Number(match[2]);
  if (hours < 0 || hours > 23 || mins < 0 || mins > 59) return null;

  const cal = getCalendarDateInTimezone(baseDate, timeZone);
  const wallAsUtcMs = Date.UTC(cal.year, cal.month, cal.day, hours, mins, 0, 0);
  const approxOffsetMin = getTimezoneOffsetMinutesAt(new Date(wallAsUtcMs), timeZone);
  const firstPassMs = wallAsUtcMs - approxOffsetMin * MIN_MS;
  const exactOffsetMin = getTimezoneOffsetMinutesAt(new Date(firstPassMs), timeZone);
  return new Date(wallAsUtcMs - exactOffsetMin * MIN_MS);
}

export interface RegionalPrayerDefaults {
  preset: CalculationPresetId;
  madhab?: MadhabId;
}

/**
 * Auto-select regional prayer calculation method when switching cities across countries.
 * Only applied if the user has not manually locked a custom method or madhab override.
 */
export function resolveRegionalPrayerDefaults(countryCode: string): RegionalPrayerDefaults {
  const cc = (countryCode || '').toUpperCase();
  if (cc === 'PK' || cc === 'IN' || cc === 'BD') {
    return { preset: 'SUNNI_PK_HANAFI', madhab: 'hanafi' };
  }
  if (
    cc === 'GB' ||
    cc === 'UK' ||
    cc === 'IE' ||
    cc === 'FR' ||
    cc === 'DE' ||
    cc === 'NL' ||
    cc === 'BE' ||
    cc === 'ES' ||
    cc === 'IT' ||
    cc === 'SE' ||
    cc === 'NO' ||
    cc === 'DK' ||
    cc === 'CH' ||
    cc === 'AT'
  ) {
    return { preset: 'MOONSIGHTING' };
  }
  if (
    cc === 'SA' ||
    cc === 'AE' ||
    cc === 'QA' ||
    cc === 'KW' ||
    cc === 'OM' ||
    cc === 'BH' ||
    cc === 'JO'
  ) {
    return { preset: 'UMM_AL_QURA' };
  }
  if (cc === 'US' || cc === 'CA') {
    return { preset: 'ISNA' };
  }
  if (cc === 'TR') {
    return { preset: 'DIYANET' };
  }
  if (cc === 'ID' || cc === 'MY' || cc === 'SG' || cc === 'BN') {
    return { preset: 'SINGAPORE' };
  }
  return { preset: 'MWL' };
}
