/**
 * Pure Prayer-Cycle Window Classifier for LivingHomeHero.
 * Zero AI, zero react-native imports — deterministic local clock + astronomical times.
 *
 * Windows:
 *  - Window A `post_fajr`:  Fajr through Sunrise + 90 min
 *  - Window B `jummah`:     Thursday local Maghrib through Friday Asr
 *  - Window C `late_night`: Isha + 60 min through Fajr
 *  - Window D `daytime`:    all other hours
 */

import type { PrayerKey } from '../notifications/types';

export type PrayerCycleWindow = 'post_fajr' | 'jummah' | 'late_night' | 'daytime';

export interface PrayerCycleTimes extends Partial<Record<PrayerKey, Date>> {
  sunrise?: Date;
}

export function resolvePrayerCycleWindow(
  now: Date,
  times: PrayerCycleTimes,
  timezone?: string
): PrayerCycleWindow {
  const nowMs = now.getTime();
  const fajrMs = times.fajr?.getTime();
  const sunriseMs = times.sunrise?.getTime();
  const asrMs = times.asr?.getTime();
  const maghribMs = times.maghrib?.getTime();
  const ishaMs = times.isha?.getTime();

  // Resolve local day of week cleanly across timezones
  let weekday = '';
  try {
    weekday = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone || undefined,
      weekday: 'short',
    }).format(now);
  } catch {
    weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][now.getDay()];
  }

  // Window B — Jummah: Thursday after local Maghrib through Friday Asr
  const isThuPostMaghrib = weekday === 'Thu' && typeof maghribMs === 'number' && nowMs >= maghribMs;
  const isFriBeforeAsr =
    weekday === 'Fri' && (typeof asrMs !== 'number' || nowMs <= asrMs);
  if (isThuPostMaghrib || isFriBeforeAsr) {
    return 'jummah';
  }

  // Window A — Post-Fajr: Fajr through Sunrise + 90 min (fallback Fajr + 180 min)
  if (typeof fajrMs === 'number' && nowMs >= fajrMs) {
    const postFajrEndMs =
      typeof sunriseMs === 'number' ? sunriseMs + 90 * 60_000 : fajrMs + 180 * 60_000;
    if (nowMs <= postFajrEndMs) {
      return 'post_fajr';
    }
  }

  // Window C — Late Night: Isha + 60 min through Fajr
  if (
    (typeof ishaMs === 'number' && nowMs >= ishaMs + 60 * 60_000) ||
    (typeof fajrMs === 'number' && nowMs < fajrMs)
  ) {
    return 'late_night';
  }

  return 'daytime';
}

export const SURAH_KAHF_TOTAL_AYAHS = 110;

export function computeKahfProgressPct(lastAyah: number, completed?: boolean): number {
  if (completed) return 100;
  const safe = Math.max(0, Math.min(SURAH_KAHF_TOTAL_AYAHS, Math.floor(lastAyah || 0)));
  if (safe <= 1) return 0;
  return Math.round((safe / SURAH_KAHF_TOTAL_AYAHS) * 100);
}
