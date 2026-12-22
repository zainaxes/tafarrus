/**
 * Taffarus Global Prayer, Regional Hijri Offset & Post-Jama'at Engine
 *
 * Pure astronomical calculation using `adhan` — ZERO external API calls, 100% offline-capable.
 * Pakistan-first defaults with worldwide regional precision (PK/IN/BD/AF, SA/Gulf, GB/EU, US/CA, TR, ID/MY/SG, EG).
 */

import {
  CalculationMethod,
  CalculationParameters,
  Coordinates,
  HighLatitudeRule,
  Madhab,
  PrayerTimes,
} from 'adhan';
import type {
  HijriDateParts,
  JamaatOffsets,
  NotificationPrefs,
  PrayerCalcMethodKey,
  PrayerKey,
  PrayerMadhabKey,
  SacredOccasion,
} from './types';

export interface RegionalPrayerDefaults {
  calc_method: PrayerCalcMethodKey;
  madhab: PrayerMadhabKey;
  jamaat_offsets: JamaatOffsets;
  useHighLatitudeRule: boolean;
  default_hijri_offset: number;
}

export const DEFAULT_HIJRI_OFFSET_BY_COUNTRY: Record<string, number> = {
  PK: -1,
  IN: -1,
  BD: -1,
  AF: -1,
  NP: -1,
  LK: -1,
  ZA: -1,
  SA: 0,
  AE: 0,
  QA: 0,
  KW: 0,
  BH: 0,
  OM: 0,
  TR: 0,
  EG: 0,
  GB: 0,
  IE: 0,
  DE: 0,
  FR: 0,
  NL: 0,
  SE: 0,
  NO: 0,
  US: 0,
  CA: 0,
  ID: 0,
  MY: 0,
  SG: 0,
};

export interface NotificationCityPreset {
  city: string;
  country_code: string;
  country_name: string;
  latitude: number;
  longitude: number;
  timezone: string;
}

export const NOTIFICATION_CITY_PRESETS: readonly NotificationCityPreset[] = [
  { city: 'Layyah', country_code: 'PK', country_name: 'Pakistan', latitude: 30.9613, longitude: 70.9390, timezone: 'Asia/Karachi' },
  { city: 'Lahore', country_code: 'PK', country_name: 'Pakistan', latitude: 31.5204, longitude: 74.3587, timezone: 'Asia/Karachi' },
  { city: 'Karachi', country_code: 'PK', country_name: 'Pakistan', latitude: 24.8607, longitude: 67.0011, timezone: 'Asia/Karachi' },
  { city: 'Islamabad', country_code: 'PK', country_name: 'Pakistan', latitude: 33.6844, longitude: 73.0479, timezone: 'Asia/Karachi' },
  { city: 'Multan', country_code: 'PK', country_name: 'Pakistan', latitude: 30.1575, longitude: 71.5249, timezone: 'Asia/Karachi' },
  { city: 'Riyadh', country_code: 'SA', country_name: 'Saudi Arabia', latitude: 24.7136, longitude: 46.6753, timezone: 'Asia/Riyadh' },
  { city: 'Makkah', country_code: 'SA', country_name: 'Saudi Arabia', latitude: 21.4225, longitude: 39.8262, timezone: 'Asia/Riyadh' },
  { city: 'Dubai', country_code: 'AE', country_name: 'UAE', latitude: 25.2048, longitude: 55.2708, timezone: 'Asia/Dubai' },
  { city: 'London', country_code: 'GB', country_name: 'United Kingdom', latitude: 51.5072, longitude: -0.1276, timezone: 'Europe/London' },
  { city: 'Birmingham', country_code: 'GB', country_name: 'United Kingdom', latitude: 52.4862, longitude: -1.8904, timezone: 'Europe/London' },
  { city: 'New York', country_code: 'US', country_name: 'United States', latitude: 40.7128, longitude: -74.0060, timezone: 'America/New_York' },
  { city: 'Toronto', country_code: 'CA', country_name: 'Canada', latitude: 43.6532, longitude: -79.3832, timezone: 'America/Toronto' },
  { city: 'Istanbul', country_code: 'TR', country_name: 'Turkey', latitude: 41.0082, longitude: 28.9784, timezone: 'Europe/Istanbul' },
  { city: 'Jakarta', country_code: 'ID', country_name: 'Indonesia', latitude: -6.2088, longitude: 106.8456, timezone: 'Asia/Jakarta' },
  { city: 'Kuala Lumpur', country_code: 'MY', country_name: 'Malaysia', latitude: 3.1390, longitude: 101.6869, timezone: 'Asia/Kuala_Lumpur' },
  { city: 'Cairo', country_code: 'EG', country_name: 'Egypt', latitude: 30.0444, longitude: 31.2357, timezone: 'Africa/Cairo' },
  { city: 'Dhaka', country_code: 'BD', country_name: 'Bangladesh', latitude: 23.8103, longitude: 90.4125, timezone: 'Asia/Dhaka' },
  { city: 'Delhi', country_code: 'IN', country_name: 'India', latitude: 28.6139, longitude: 77.2090, timezone: 'Asia/Kolkata' },
];

export function resolveRegionalPrayerDefaults(countryCode: string): RegionalPrayerDefaults {
  const cc = String(countryCode || 'PK').toUpperCase();
  const defaultOffset = DEFAULT_HIJRI_OFFSET_BY_COUNTRY[cc] ?? 0;

  if (['PK', 'IN', 'BD', 'AF'].includes(cc)) {
    return {
      calc_method: 'Karachi',
      madhab: 'Hanafi',
      jamaat_offsets: { fajr: 25, dhuhr: 15, asr: 15, maghrib: 5, isha: 15 },
      useHighLatitudeRule: false,
      default_hijri_offset: defaultOffset,
    };
  }
  if (['SA', 'AE', 'QA', 'KW', 'BH', 'OM'].includes(cc)) {
    return {
      calc_method: 'UmmAlQura',
      madhab: 'Shafi',
      jamaat_offsets: { fajr: 20, dhuhr: 15, asr: 15, maghrib: 5, isha: 15 },
      useHighLatitudeRule: false,
      default_hijri_offset: defaultOffset,
    };
  }
  if (['GB', 'IE', 'DE', 'FR', 'NL', 'SE', 'NO'].includes(cc)) {
    return {
      calc_method: 'MoonsightingCommittee',
      madhab: 'Hanafi',
      jamaat_offsets: { fajr: 15, dhuhr: 10, asr: 10, maghrib: 5, isha: 10 },
      useHighLatitudeRule: true,
      default_hijri_offset: defaultOffset,
    };
  }
  if (['US', 'CA'].includes(cc)) {
    return {
      calc_method: 'NorthAmerica',
      madhab: 'Hanafi',
      jamaat_offsets: { fajr: 15, dhuhr: 10, asr: 10, maghrib: 5, isha: 10 },
      useHighLatitudeRule: true,
      default_hijri_offset: defaultOffset,
    };
  }
  if (cc === 'TR') {
    return {
      calc_method: 'Turkey',
      madhab: 'Hanafi',
      jamaat_offsets: { fajr: 15, dhuhr: 10, asr: 10, maghrib: 5, isha: 10 },
      useHighLatitudeRule: true,
      default_hijri_offset: defaultOffset,
    };
  }
  if (['ID', 'MY', 'SG'].includes(cc)) {
    return {
      calc_method: 'Singapore',
      madhab: 'Shafi',
      jamaat_offsets: { fajr: 15, dhuhr: 10, asr: 10, maghrib: 5, isha: 10 },
      useHighLatitudeRule: false,
      default_hijri_offset: defaultOffset,
    };
  }
  if (['EG', 'MA', 'DZ', 'TN'].includes(cc)) {
    return {
      calc_method: 'Egyptian',
      madhab: 'Shafi',
      jamaat_offsets: { fajr: 15, dhuhr: 10, asr: 10, maghrib: 5, isha: 10 },
      useHighLatitudeRule: false,
      default_hijri_offset: defaultOffset,
    };
  }
  return {
    calc_method: 'MuslimWorldLeague',
    madhab: 'Hanafi',
    jamaat_offsets: { fajr: 20, dhuhr: 15, asr: 15, maghrib: 5, isha: 15 },
    useHighLatitudeRule: false,
    default_hijri_offset: defaultOffset,
  };
}

export function createDefaultNotificationPrefs(
  countryCode = 'PK',
  city = 'Layyah',
  latitude = 30.9613,
  longitude = 70.9390,
  timezone = 'Asia/Karachi'
): NotificationPrefs {
  const reg = resolveRegionalPrayerDefaults(countryCode);
  return {
    country_code: countryCode.toUpperCase(),
    city,
    latitude,
    longitude,
    timezone,
    calc_method: reg.calc_method,
    madhab: reg.madhab,
    hijri_manual_offset: 0,
    country_hijri_offset: reg.default_hijri_offset,
    jamaat_offsets: { ...reg.jamaat_offsets },
    post_jamaat_delay_min: 5,
    tadabbur_enabled: true,
    tadabbur_tone: 'warm',
    tadabbur_prayers_enabled: { fajr: true, dhuhr: false, asr: false, maghrib: true, isha: false },
    jummah_kahf_enabled: true,
    nightly_mulk_enabled: true,
    bedtime_local: '22:30',
    drift_nudge_enabled: true,
    sacred_nights_enabled: true,
    creators_enabled: true,
    community_enabled: true,
    quiet_hours_start: '23:00',
    quiet_hours_end: '05:00',
    daily_push_cap: 3,
  };
}

export function buildAdhanParams(
  method: PrayerCalcMethodKey,
  madhab: PrayerMadhabKey,
  latitude: number,
  longitude: number
): CalculationParameters {
  let params: CalculationParameters;
  switch (method) {
    case 'Karachi':
      params = CalculationMethod.Karachi();
      break;
    case 'UmmAlQura':
      params = CalculationMethod.UmmAlQura();
      break;
    case 'MoonsightingCommittee':
      params = CalculationMethod.MoonsightingCommittee();
      break;
    case 'NorthAmerica':
      params = CalculationMethod.NorthAmerica();
      break;
    case 'Turkey':
      params = CalculationMethod.Turkey();
      break;
    case 'Singapore':
      params = CalculationMethod.Singapore();
      break;
    case 'Egyptian':
      params = CalculationMethod.Egyptian();
      break;
    case 'MuslimWorldLeague':
    default:
      params = CalculationMethod.MuslimWorldLeague();
      break;
  }
  params.madhab = madhab === 'Hanafi' ? Madhab.Hanafi : Madhab.Shafi;
  if (Math.abs(latitude) >= 48) {
    params.highLatitudeRule = HighLatitudeRule.recommended(new Coordinates(latitude, longitude));
  }
  return params;
}

export function computePrayerTimesForDate(
  date: Date,
  prefs: Pick<NotificationPrefs, 'latitude' | 'longitude' | 'calc_method' | 'madhab'>
): Record<PrayerKey, Date> {
  const coords = new Coordinates(prefs.latitude, prefs.longitude);
  const params = buildAdhanParams(prefs.calc_method, prefs.madhab, prefs.latitude, prefs.longitude);
  const pt = new PrayerTimes(coords, date, params);
  return {
    fajr: pt.fajr,
    dhuhr: pt.dhuhr,
    asr: pt.asr,
    maghrib: pt.maghrib,
    isha: pt.isha,
  };
}

export function addMinutes(date: Date, minutes: number): Date {
  return new Date(date.getTime() + minutes * 60_000);
}

export function computePostJamaatTrigger(
  prayerKey: PrayerKey,
  adhanTime: Date,
  prefs: Pick<NotificationPrefs, 'jamaat_offsets' | 'post_jamaat_delay_min'>
): Date {
  const jamaatOffset = Number(prefs.jamaat_offsets[prayerKey] ?? 15);
  const delay = Number(prefs.post_jamaat_delay_min ?? 5);
  return addMinutes(adhanTime, jamaatOffset + delay);
}

/**
 * Hard Blackout Guard:
 * NEVER fire any Tadabbur notification between (adhanTime - 2m) and (adhanTime + jamaatOffsetMin + 3m).
 */
export function isInsidePrayerBlackout(
  candidateMs: number,
  prayerTimes: Record<PrayerKey, Date>,
  jamaatOffsets: JamaatOffsets
): boolean {
  const keys: PrayerKey[] = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
  for (const k of keys) {
    const adhanMs = prayerTimes[k].getTime();
    const startMs = adhanMs - 2 * 60_000;
    const endMs = adhanMs + (Number(jamaatOffsets[k] ?? 15) + 3) * 60_000;
    if (candidateMs >= startMs && candidateMs <= endMs) return true;
  }
  return false;
}

export function getEffectiveHijriOffset(
  prefs: Pick<NotificationPrefs, 'hijri_manual_offset' | 'country_hijri_offset'>
): number {
  return prefs.hijri_manual_offset !== 0 ? prefs.hijri_manual_offset : prefs.country_hijri_offset;
}

/**
 * Computes local Hijri date adjusted by regional Ruet-e-Hilal / manual offset,
 * flipping the Islamic day forward by +1 right after local Maghrib Adhan.
 */
export function computeHijriDateAt(
  nowDate: Date,
  prefs: Pick<NotificationPrefs, 'latitude' | 'longitude' | 'timezone' | 'calc_method' | 'madhab' | 'hijri_manual_offset' | 'country_hijri_offset'>
): HijriDateParts {
  const times = computePrayerTimesForDate(nowDate, prefs);
  const isNightFlipped = nowDate.getTime() >= times.maghrib.getTime();
  const offsetDays = getEffectiveHijriOffset(prefs) + (isNightFlipped ? 1 : 0);
  const shifted = new Date(nowDate.getTime() + offsetDays * 86_400_000);

  const fmt = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', {
    timeZone: prefs.timezone || 'UTC',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
  });
  const monthNameFmt = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', {
    timeZone: prefs.timezone || 'UTC',
    month: 'long',
  });
  const parts = fmt.formatToParts(shifted);
  const year = Number(parts.find((p) => p.type === 'year')?.value || '1448');
  const month = Number(parts.find((p) => p.type === 'month')?.value || '1');
  const day = Number(parts.find((p) => p.type === 'day')?.value || '1');
  const monthName = monthNameFmt.format(shifted);

  return { year, month, day, monthName, isNightFlipped };
}

export function getLocalWeekday(nowDate: Date, timezone: string): number {
  const short = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone || 'UTC',
    weekday: 'short',
  }).format(nowDate);
  const map: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return map[short] ?? nowDate.getDay();
}

export function isJummahNightOrDay(
  nowDate: Date,
  prefs: Pick<NotificationPrefs, 'latitude' | 'longitude' | 'timezone' | 'calc_method' | 'madhab'>
): { isJummahNight: boolean; isFridayDay: boolean } {
  const weekday = getLocalWeekday(nowDate, prefs.timezone);
  const times = computePrayerTimesForDate(nowDate, prefs);
  const afterMaghrib = nowDate.getTime() >= times.maghrib.getTime();
  return {
    isJummahNight: weekday === 4 && afterMaghrib,
    isFridayDay: weekday === 5 && !afterMaghrib,
  };
}

export function resolveSacredOccasions(hijri: HijriDateParts): SacredOccasion[] {
  const out: SacredOccasion[] = [];
  const { month, day, isNightFlipped } = hijri;

  if (month === 7 && day === 1) {
    out.push({ id: 'rajab-1', titleEn: '1st Rajab', titleUr: 'یکم رجب', triggerKind: isNightFlipped ? 'maghrib_night' : 'fajr_day', deepLink: '/tadabbur/ibadah' });
  }
  if (month === 7 && day === 27 && isNightFlipped) {
    out.push({ id: 'rajab-27', titleEn: '27th Rajab Night', titleUr: 'شبِ معراج', triggerKind: 'maghrib_night', deepLink: '/tadabbur/ibadah' });
  }
  if (month === 8 && day === 15 && isNightFlipped) {
    out.push({ id: 'shaban-15', titleEn: 'Shab-e-Barat (15th Shaban)', titleUr: 'شبِ برات', triggerKind: 'maghrib_night', deepLink: '/tadabbur/ibadah' });
  }
  if (month === 9 && day === 1) {
    out.push({ id: 'ramadan-1', titleEn: 'Ramadan Mubarak', titleUr: 'رمضان مبارک', triggerKind: isNightFlipped ? 'maghrib_night' : 'fajr_day', deepLink: '/tadabbur/quran/1' });
  }
  if (month === 9 && isNightFlipped && [21, 23, 25, 27, 29].includes(day)) {
    out.push({ id: `ramadan-odd-${day}`, titleEn: `${day}th Night of Ramadan`, titleUr: `رمضان کی ${day}ویں طاق رات`, triggerKind: 'maghrib_night', deepLink: '/tadabbur/quran/97' });
  }
  if (month === 10 && day === 1) {
    out.push({ id: 'eid-fitr', titleEn: 'Eid-ul-Fitr Mubarak', titleUr: 'عید الفطر مبارک', triggerKind: isNightFlipped ? 'maghrib_night' : 'fajr_day', deepLink: '/tadabbur/ibadah' });
  }
  if (month === 12 && day >= 1 && day <= 9) {
    if (day === 9) {
      out.push({ id: 'arafah', titleEn: 'Day of Arafah (9 Dhul-Hijjah)', titleUr: 'یومِ عرفہ', triggerKind: isNightFlipped ? 'maghrib_night' : 'fajr_day', deepLink: '/tadabbur/ibadah' });
    } else if (day === 1) {
      out.push({ id: 'dhul-hijjah-1', titleEn: 'First 10 Days of Dhul-Hijjah', titleUr: 'ذوالحجہ کا پہلا عشرہ', triggerKind: isNightFlipped ? 'maghrib_night' : 'fajr_day', deepLink: '/tadabbur/ibadah' });
    }
  }
  if (month === 12 && day === 10) {
    out.push({ id: 'eid-adha', titleEn: 'Eid-ul-Adha Mubarak', titleUr: 'عید الاضحیٰ مبارک', triggerKind: isNightFlipped ? 'maghrib_night' : 'fajr_day', deepLink: '/tadabbur/ibadah' });
  }
  if (month === 1 && day === 1) {
    out.push({ id: 'muharram-1', titleEn: 'Islamic New Year (1st Muharram)', titleUr: 'نیا اسلامی سال (یکم محرم)', triggerKind: isNightFlipped ? 'maghrib_night' : 'fajr_day', deepLink: '/tadabbur/ibadah' });
  }
  if (month === 1 && (day === 9 || day === 10)) {
    out.push({ id: `ashura-${day}`, titleEn: day === 10 ? 'Day of Ashura (10 Muharram)' : '9th Muharram', titleUr: day === 10 ? 'یومِ عاشورہ' : '9 محرم الحرام', triggerKind: isNightFlipped ? 'maghrib_night' : 'fajr_day', deepLink: '/tadabbur/ibadah' });
  }
  if (month === 3 && day === 12) {
    out.push({ id: 'rabi-12', titleEn: '12th Rabi-ul-Awwal', titleUr: '12 ربیع الاول', triggerKind: isNightFlipped ? 'maghrib_night' : 'fajr_day', deepLink: '/tadabbur/ibadah' });
  }

  return out;
}

export function formatLocalTime(date: Date, timezone: string): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      timeZone: timezone || 'UTC',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).format(date);
  } catch {
    return date.toTimeString().slice(0, 5);
  }
}

export function resolveNextPostJamaatReminder(
  nowDate: Date,
  prefs: NotificationPrefs
): { prayerKey: PrayerKey; fireAt: Date; label: string } {
  const keys: PrayerKey[] = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
  const prayerNames: Record<PrayerKey, string> = {
    fajr: 'Fajr',
    dhuhr: 'Dhuhr',
    asr: 'Asr',
    maghrib: 'Maghrib',
    isha: 'Isha',
  };

  for (let dayOffset = 0; dayOffset <= 1; dayOffset += 1) {
    const d = new Date(nowDate.getTime() + dayOffset * 86_400_000);
    const times = computePrayerTimesForDate(d, prefs);
    for (const k of keys) {
      if (!prefs.tadabbur_prayers_enabled[k]) continue;
      const fireAt = computePostJamaatTrigger(k, times[k], prefs);
      if (fireAt.getTime() > nowDate.getTime() + 30_000) {
        return {
          prayerKey: k,
          fireAt,
          label: `${prayerNames[k]} at ${formatLocalTime(fireAt, prefs.timezone)}`,
        };
      }
    }
  }
  const tomorrow = new Date(nowDate.getTime() + 86_400_000);
  const tTimes = computePrayerTimesForDate(tomorrow, prefs);
  const fireAt = computePostJamaatTrigger('fajr', tTimes.fajr, prefs);
  return {
    prayerKey: 'fajr',
    fireAt,
    label: `Fajr at ${formatLocalTime(fireAt, prefs.timezone)}`,
  };
}
