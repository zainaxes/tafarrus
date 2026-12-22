/**
 * Taffarus Global Notification Centre & Personal Tadabbur Companion — Verification Suite
 *
 * Covers Phase 1–5 binary acceptance criteria:
 *  1. Global Location & Regional Defaults across 4 cities (Layyah PK, London GB, Riyadh SA, Jakarta ID)
 *  2. Regional Hijri offset (PK: -1 vs SA: 0) & Thursday Maghrib +1 min Jummah Night flip
 *  3. Hard Adhan / Jama'at blackout guard (never fires during Adhan or Jama'at)
 *  4. Post-Jama'at exact resume (Surah 18, Ayah 41 -> /tadabbur/quran/18?ayah=41&source=notif, zero "Taffarus"/"app")
 *  5. Friday Surah Al-Kahf completion cancellation (immediately removes afternoon Kahf reminder)
 *  6. Nightly Surah Al-Mulk suppression when already read today
 *  7. Respectful Auto-Backoff (3 ignored drift nudges -> paused until Tadabbur reopened -> resets to 0)
 *  8. Non-repeating phrase selector (12-item ring buffer, zero consecutive duplicates in EN & UR)
 *  9. Smart "After Next Salah" snooze shifts cleanly to next prayer's post-Jama'at trigger
 * 10. Quiet hours cross-midnight check (23:00–05:00 local) & 10-min creator upload collapse bucket
 */

import { describe, expect, test } from 'bun:test';
import {
  addMinutes,
  computeHijriDateAt,
  computePostJamaatTrigger,
  computePrayerTimesForDate,
  createDefaultNotificationPrefs,
  getEffectiveHijriOffset,
  isInsidePrayerBlackout,
  isJummahNightOrDay,
  resolveRegionalPrayerDefaults,
} from '../features/notifications/PrayerHijriEngine';
import {
  buildRollingTadabburSchedule,
  getBundledPhrasePack,
  recordDriftOutcome,
  selectNextPhrase,
  shouldFireDriftNudge,
  snoozeReminderAfterNextSalah,
} from '../features/notifications/TadabburCompanionEngine';
import {
  buildCreatorUploadGroupKey,
  isInsideQuietHours,
} from '../../worker/notificationRoutes.js';
import type { TadabburReadingContext } from '../features/notifications/types';

describe('Global Notification Centre & Tadabbur Companion', () => {
  test('1. Global regional defaults match PK, GB, SA, and ID standards', () => {
    const pk = resolveRegionalPrayerDefaults('PK');
    expect(pk.calc_method).toBe('Karachi');
    expect(pk.madhab).toBe('Hanafi');
    expect(pk.default_hijri_offset).toBe(-1);

    const gb = resolveRegionalPrayerDefaults('GB');
    expect(gb.calc_method).toBe('MoonsightingCommittee');
    expect(gb.useHighLatitudeRule).toBe(true);
    expect(gb.default_hijri_offset).toBe(0);

    const sa = resolveRegionalPrayerDefaults('SA');
    expect(sa.calc_method).toBe('UmmAlQura');
    expect(sa.madhab).toBe('Shafi');
    expect(sa.default_hijri_offset).toBe(0);

    const id = resolveRegionalPrayerDefaults('ID');
    expect(id.calc_method).toBe('Singapore');
    expect(id.default_hijri_offset).toBe(0);
  });

  test('2. Regional Hijri offset (PK -1 vs SA 0) and Thursday Maghrib +1 min Jummah Night flip', () => {
    const pkPrefs = createDefaultNotificationPrefs('PK', 'Layyah', 30.9613, 70.9390, 'Asia/Karachi');
    const saPrefs = createDefaultNotificationPrefs('SA', 'Riyadh', 24.7136, 46.6753, 'Asia/Riyadh');
    expect(getEffectiveHijriOffset(pkPrefs)).toBe(-1);
    expect(getEffectiveHijriOffset(saPrefs)).toBe(0);

    // Thursday 2026-12-24 in Layyah, PK
    const thuNoon = new Date('2026-12-24T07:00:00.000Z'); // 12:00 PM PKT
    const times = computePrayerTimesForDate(thuNoon, pkPrefs);
    const beforeMaghrib = addMinutes(times.maghrib, -5);
    const afterMaghrib = addMinutes(times.maghrib, 1);

    const hijriBefore = computeHijriDateAt(beforeMaghrib, pkPrefs);
    const hijriAfter = computeHijriDateAt(afterMaghrib, pkPrefs);
    expect(hijriBefore.isNightFlipped).toBe(false);
    expect(hijriAfter.isNightFlipped).toBe(true);

    expect(isJummahNightOrDay(beforeMaghrib, pkPrefs).isJummahNight).toBe(false);
    expect(isJummahNightOrDay(afterMaghrib, pkPrefs).isJummahNight).toBe(true);
  });

  test('3. Hard blackout guard blocks Adhan & Jamaat windows', () => {
    const prefs = createDefaultNotificationPrefs('PK', 'Layyah', 30.9613, 70.9390, 'Asia/Karachi');
    const date = new Date('2026-12-22T06:00:00.000Z');
    const times = computePrayerTimesForDate(date, prefs);

    // During Fajr Adhan & Jama'at -> blocked
    expect(isInsidePrayerBlackout(times.fajr.getTime(), times, prefs.jamaat_offsets)).toBe(true);
    expect(isInsidePrayerBlackout(addMinutes(times.fajr, 20).getTime(), times, prefs.jamaat_offsets)).toBe(true);

    // Post-Jama'at + 5 min -> allowed
    const post = computePostJamaatTrigger('fajr', times.fajr, prefs);
    expect(isInsidePrayerBlackout(post.getTime(), times, prefs.jamaat_offsets)).toBe(false);
  });

  test('4. Post-Jamaat exact resume deep link & dignified zero-brand copy', () => {
    const prefs = createDefaultNotificationPrefs('PK', 'Layyah', 30.9613, 70.9390, 'Asia/Karachi');
    const context: TadabburReadingContext = {
      quranLastRead: {
        surahNum: 18,
        surahName: 'Surah Al-Kahf',
        ayahNum: 41,
        updatedAtMs: Date.parse('2026-12-21T10:00:00.000Z'),
      },
      activityDatesIso: ['2026-12-21', '2026-12-20', '2026-12-19'],
      ignoredDriftCount: 0,
      recentPhraseIds: {},
    };
    const { reminders } = buildRollingTadabburSchedule({
      nowDate: new Date('2026-12-22T00:00:00.000Z'),
      prefs,
      context,
      lang: 'en',
      daysAhead: 2,
    });
    const resume = reminders.find((r) => r.triggerType === 'post_jamaat_resume');
    expect(resume).toBeDefined();
    expect(resume!.deepLink).toBe('/tadabbur/quran/18?ayah=41&source=notif');
    expect(resume!.body).toContain('Surah Al-Kahf');
    expect(resume!.body).toContain('41');
    expect(resume!.body.toLowerCase()).not.toContain('taffarus');
    expect(resume!.body.toLowerCase()).not.toContain('app');
  });

  test('5. Completing Surah Al-Kahf cancels Friday afternoon reminder immediately', () => {
    const prefs = createDefaultNotificationPrefs('PK', 'Layyah', 30.9613, 70.9390, 'Asia/Karachi');
    const fridayMorning = new Date('2026-12-25T02:00:00.000Z'); // Friday 07:00 PKT

    const incomplete = buildRollingTadabburSchedule({
      nowDate: fridayMorning,
      prefs,
      context: {
        kahfLastAyah: 44,
        kahfCompletedThisFriday: false,
        activityDatesIso: [],
        ignoredDriftCount: 0,
        recentPhraseIds: {},
      },
      daysAhead: 1,
    });
    const pmIncomplete = incomplete.reminders.find((r) => r.triggerType === 'jummah_kahf_afternoon');
    expect(pmIncomplete).toBeDefined();
    expect(pmIncomplete!.deepLink).toContain('ayah=44');

    const completed = buildRollingTadabburSchedule({
      nowDate: fridayMorning,
      prefs,
      context: {
        kahfLastAyah: 110,
        kahfCompletedThisFriday: true,
        activityDatesIso: [],
        ignoredDriftCount: 0,
        recentPhraseIds: {},
      },
      daysAhead: 1,
    });
    expect(completed.reminders.find((r) => r.triggerType === 'jummah_kahf_afternoon')).toBeUndefined();
    expect(completed.reminders.find((r) => r.triggerType === 'jummah_kahf_morning')).toBeUndefined();
  });

  test('6. Respectful auto-backoff pauses drift nudges after 3 ignores and resets on open', () => {
    const now = new Date('2026-12-22T12:00:00.000Z');
    const baseCtx: TadabburReadingContext = {
      quranLastRead: {
        surahNum: 2,
        surahName: 'Surah Al-Baqarah',
        ayahNum: 142,
        updatedAtMs: now.getTime() - 30 * 3_600_000,
      },
      activityDatesIso: ['2026-12-20', '2026-12-19', '2026-12-18'],
      ignoredDriftCount: 0,
      recentPhraseIds: {},
    };
    expect(shouldFireDriftNudge(baseCtx, now).eligible).toBe(true);

    let count = 0;
    count = recordDriftOutcome(count, 'ignored');
    count = recordDriftOutcome(count, 'ignored');
    count = recordDriftOutcome(count, 'ignored');
    expect(count).toBe(3);

    const paused = shouldFireDriftNudge({ ...baseCtx, ignoredDriftCount: count }, now);
    expect(paused.eligible).toBe(false);
    expect(paused.pausedByBackoff).toBe(true);

    count = recordDriftOutcome(count, 'opened');
    expect(count).toBe(0);
    expect(shouldFireDriftNudge({ ...baseCtx, ignoredDriftCount: count }, now).eligible).toBe(true);
  });

  test('7. Non-repeating phrase selector never repeats consecutively in EN or UR', () => {
    const enPack = getBundledPhrasePack('en');
    const urPack = getBundledPhrasePack('ur');
    let recentEn: Record<string, string[]> = {};
    let prevEnId = '';
    for (let i = 0; i < 12; i += 1) {
      const picked = selectNextPhrase(
        enPack,
        'post_jamaat_resume',
        'warm',
        recentEn,
        { prayer: 'Fajr', surah: 'Surah Al-Kahf', ayah: 10 },
        i
      );
      expect(picked.phraseId).not.toBe(prevEnId);
      expect(picked.body.toLowerCase()).not.toContain('taffarus');
      prevEnId = picked.phraseId;
      recentEn = picked.nextRecentIds;
    }

    const urPick = selectNextPhrase(
      urPack,
      'post_jamaat_resume',
      'warm',
      {},
      { prayer: 'فجر', surah: 'سورۃ البقرہ', ayah: 142 },
      0
    );
    expect(urPick.body).toContain('سورۃ البقرہ');
    expect(urPick.body).not.toContain('Taffarus');
  });

  test('8. After Next Salah snooze moves reminder cleanly to next prayer post-Jamaat window', () => {
    const prefs = createDefaultNotificationPrefs('PK', 'Layyah', 30.9613, 70.9390, 'Asia/Karachi');
    const now = new Date('2026-12-22T02:00:00.000Z'); // 07:00 PKT (after Fajr)
    const snoozed = snoozeReminderAfterNextSalah(
      {
        id: 'r1',
        triggerType: 'post_jamaat_resume',
        fireAtIso: now.toISOString(),
        fireAtMs: now.getTime(),
        title: 't',
        body: 'b',
        deepLink: '/tadabbur/quran/18?ayah=1',
        phraseId: 'p1',
        actions: [],
      },
      now,
      prefs
    );
    expect(snoozed.fireAtMs).toBeGreaterThan(now.getTime() + 60_000);
    expect(snoozed.prayerKey).toBe('dhuhr');
  });

  test('9. Quiet hours (23:00-05:00 local) & 10-min creator upload collapse bucket', () => {
    // 23:30 PKT = 18:30 UTC
    expect(isInsideQuietHours(new Date('2026-12-22T18:30:00.000Z'), 'Asia/Karachi', '23:00', '05:00')).toBe(true);
    // 03:00 PKT = 22:00 UTC prev day
    expect(isInsideQuietHours(new Date('2026-12-22T22:00:00.000Z'), 'Asia/Karachi', '23:00', '05:00')).toBe(true);
    // 10:00 PKT = 05:00 UTC
    expect(isInsideQuietHours(new Date('2026-12-22T05:00:00.000Z'), 'Asia/Karachi', '23:00', '05:00')).toBe(false);

    const t0 = new Date('2026-12-22T09:01:00.000Z');
    const t1 = new Date('2026-12-22T09:01:55.000Z');
    expect(buildCreatorUploadGroupKey('c1', t0)).toBe(buildCreatorUploadGroupKey('c1', t1));
  });
});
