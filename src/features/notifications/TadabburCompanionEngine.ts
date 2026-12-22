/**
 * Taffarus Deep Tadabbur Companion & Non-Repeating Cultural Phrase Engine
 *
 * 100% deterministic, zero AI, zero mention of "Taffarus" or "app" in notification body.
 * Features:
 *  - Multi-tone phrase selector (`quiet` | `warm` | `virtue`) with ring-buffer zero-repeat (last 12 IDs)
 *  - Post-Jama'at Quran exact resume deep link (`/tadabbur/quran/{surah}?ayah={ayah}&source=notif`)
 *  - Friday Surah Al-Kahf split-progress tracker + immediate completion cancellation
 *  - Nightly Surah Al-Mulk before bedtime (suppressed if already read today)
 *  - Book & Tafseer continuity resume
 *  - Rhythm-aware gentle drift recovery + respectful auto-backoff (pauses at 3 ignored nudges)
 */

import enPack from '../../../public/config/notification-phrases/en.json';
import urPack from '../../../public/config/notification-phrases/ur.json';
import {
  addMinutes,
  computeHijriDateAt,
  computePostJamaatTrigger,
  computePrayerTimesForDate,
  getLocalWeekday,
  isInsidePrayerBlackout,
  resolveSacredOccasions,
} from './PrayerHijriEngine';
import type {
  NotificationPrefs,
  PhraseEntry,
  PhrasePackJson,
  PrayerKey,
  ScheduledTadabburReminder,
  TadabburReadingContext,
  TadabburTone,
  TadabburTriggerType,
} from './types';

const BUNDLED_PACKS: Record<string, PhrasePackJson> = {
  en: enPack as unknown as PhrasePackJson,
  ur: urPack as unknown as PhrasePackJson,
};

const PRAYER_LABELS_EN: Record<PrayerKey, string> = {
  fajr: 'Fajr',
  dhuhr: 'Dhuhr',
  asr: 'Asr',
  maghrib: 'Maghrib',
  isha: 'Isha',
};

const PRAYER_LABELS_UR: Record<PrayerKey, string> = {
  fajr: 'فجر',
  dhuhr: 'ظہر',
  asr: 'عصر',
  maghrib: 'مغرب',
  isha: 'عشاء',
};

const RECENT_RING_LIMIT = 12;

export function getBundledPhrasePack(lang = 'en'): PhrasePackJson {
  const code = String(lang || 'en').toLowerCase().slice(0, 2);
  return BUNDLED_PACKS[code] || BUNDLED_PACKS.en;
}

function interpolateTemplate(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (_m, key) =>
    vars[key] !== undefined && vars[key] !== null ? String(vars[key]) : ''
  );
}

/**
 * Deterministic non-repeating phrase selector using a 12-item ring buffer per trigger.
 */
export function selectNextPhrase(
  pack: PhrasePackJson,
  triggerType: TadabburTriggerType,
  tone: TadabburTone,
  recentPhraseIds: Record<string, string[]>,
  vars: Record<string, string | number>,
  seed = 0
): {
  phraseId: string;
  title: string;
  body: string;
  nextRecentIds: Record<string, string[]>;
} {
  const bucket =
    pack.phrases?.[triggerType]?.[tone] ||
    pack.phrases?.[triggerType]?.warm ||
    BUNDLED_PACKS.en.phrases[triggerType]?.[tone] ||
    BUNDLED_PACKS.en.phrases.post_jamaat_start.warm;

  const recent = recentPhraseIds[triggerType] || [];
  const recentSet = new Set(recent);
  const eligible = bucket.filter((entry: PhraseEntry) => !recentSet.has(entry.id));
  const pool = eligible.length > 0 ? eligible : bucket;
  const pick = pool[Math.abs(seed) % pool.length];

  const updatedRing = [pick.id, ...recent.filter((id) => id !== pick.id)].slice(
    0,
    Math.min(RECENT_RING_LIMIT, Math.max(1, bucket.length - 1))
  );

  return {
    phraseId: pick.id,
    title: interpolateTemplate(pick.title, vars),
    body: interpolateTemplate(pick.body, vars),
    nextRecentIds: {
      ...recentPhraseIds,
      [triggerType]: updatedRing,
    },
  };
}

function parseHhmmOnDate(baseDate: Date, hhmm: string): Date {
  const [hh, mm] = String(hhmm || '22:30').split(':').map(Number);
  const out = new Date(baseDate.getTime());
  out.setHours(Number.isFinite(hh) ? hh : 22, Number.isFinite(mm) ? mm : 30, 0, 0);
  return out;
}

/**
 * Counts active Tadabbur days within the last 14 days from `nowDate`.
 */
export function countRecentActiveSessions(activityDatesIso: string[], nowDate: Date): number {
  const cutoffMs = nowDate.getTime() - 14 * 86_400_000;
  const unique = new Set<string>();
  for (const d of activityDatesIso) {
    const ms = Date.parse(d);
    if (Number.isFinite(ms) && ms >= cutoffMs && ms <= nowDate.getTime() + 86_400_000) {
      unique.add(d.slice(0, 10));
    }
  }
  return unique.size;
}

export function shouldFireDriftNudge(
  context: TadabburReadingContext,
  nowDate: Date
): { eligible: boolean; hoursSinceLastActivity: number; pausedByBackoff: boolean } {
  if (context.ignoredDriftCount >= 3) {
    return { eligible: false, hoursSinceLastActivity: 0, pausedByBackoff: true };
  }
  const activeCount = countRecentActiveSessions(context.activityDatesIso, nowDate);
  if (activeCount < 3) {
    return { eligible: false, hoursSinceLastActivity: 0, pausedByBackoff: false };
  }
  const lastMs = context.quranLastRead?.updatedAtMs || context.activeBook?.pausedAtMs || 0;
  if (!lastMs) {
    return { eligible: false, hoursSinceLastActivity: 0, pausedByBackoff: false };
  }
  const hours = (nowDate.getTime() - lastMs) / 3_600_000;
  return { eligible: hours >= 24, hoursSinceLastActivity: hours, pausedByBackoff: false };
}

/**
 * Builds the rolling 7-day offline-ready schedule of Tadabbur Companion reminders.
 * Strictly obeys:
 *  - Adhan/Jama'at blackout guard
 *  - Friday Surah Al-Kahf completion cancellation
 *  - Nightly Surah Al-Mulk suppression when already read today
 *  - Auto-backoff when ignoredDriftCount >= 3
 *  - Zero consecutive repeated phrases
 */
export function buildRollingTadabburSchedule(params: {
  nowDate: Date;
  prefs: NotificationPrefs;
  context: TadabburReadingContext;
  lang?: string;
  daysAhead?: number;
  phrasePackOverride?: PhrasePackJson;
}): {
  reminders: ScheduledTadabburReminder[];
  nextRecentPhraseIds: Record<string, string[]>;
} {
  const { nowDate, prefs, context, lang = 'en', daysAhead = 7, phrasePackOverride } = params;
  if (!prefs.tadabbur_enabled) {
    return { reminders: [], nextRecentPhraseIds: context.recentPhraseIds };
  }

  const pack = phrasePackOverride || getBundledPhrasePack(lang);
  const prayerLabels = lang.toLowerCase().startsWith('ur') ? PRAYER_LABELS_UR : PRAYER_LABELS_EN;
  let recentIds = { ...context.recentPhraseIds };
  const reminders: ScheduledTadabburReminder[] = [];

  const quranPos = context.quranLastRead;
  const actions: ScheduledTadabburReminder['actions'] = [
    { id: 'open_now', label: 'Open Now' },
    { id: 'after_next_salah', label: 'After Next Salah' },
  ];

  const driftStatus = shouldFireDriftNudge(context, nowDate);
  const driftPaused = driftStatus.pausedByBackoff;

  for (let dayOffset = 0; dayOffset < daysAhead; dayOffset += 1) {
    const dayDate = new Date(nowDate.getTime() + dayOffset * 86_400_000);
    const dayKey = dayDate.toISOString().slice(0, 10);
    const prayerTimes = computePrayerTimesForDate(dayDate, prefs);
    const weekday = getLocalWeekday(dayDate, prefs.timezone);

    // 1. Post-Jama'at Daily Quran (skipped if user has paused drift nudges via backoff? No — only drift nudges pause; daily prayer reminders respect explicit prayer toggles)
    const keys: PrayerKey[] = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
    for (const pKey of keys) {
      if (!prefs.tadabbur_prayers_enabled[pKey]) continue;
      const fireAt = computePostJamaatTrigger(pKey, prayerTimes[pKey], prefs);
      if (fireAt.getTime() <= nowDate.getTime()) continue;
      if (isInsidePrayerBlackout(fireAt.getTime(), prayerTimes, prefs.jamaat_offsets)) continue;

      const triggerType: TadabburTriggerType = quranPos ? 'post_jamaat_resume' : 'post_jamaat_start';
      const vars: Record<string, string | number> = quranPos
        ? { prayer: prayerLabels[pKey], surah: quranPos.surahName, ayah: quranPos.ayahNum }
        : { prayer: prayerLabels[pKey] };
      const picked = selectNextPhrase(pack, triggerType, prefs.tadabbur_tone, recentIds, vars, dayOffset + keys.indexOf(pKey));
      recentIds = picked.nextRecentIds;

      const deepLink = quranPos
        ? `/tadabbur/quran/${quranPos.surahNum}?ayah=${quranPos.ayahNum}&source=notif`
        : '/tadabbur/quran/1?source=notif';

      reminders.push({
        id: `tadabbur:${dayKey}:${pKey}`,
        triggerType,
        fireAtIso: fireAt.toISOString(),
        fireAtMs: fireAt.getTime(),
        title: picked.title,
        body: picked.body,
        deepLink,
        prayerKey: pKey,
        phraseId: picked.phraseId,
        actions,
      });
    }

    // 2. Friday Surah Al-Kahf Smart Split-Progress Tracker
    if (prefs.jummah_kahf_enabled && weekday === 5) {
      const alreadyDone = Boolean(context.kahfCompletedThisFriday);
      if (!alreadyDone) {
        const morningAt = computePostJamaatTrigger('fajr', prayerTimes.fajr, prefs);
        if (morningAt.getTime() > nowDate.getTime() && !isInsidePrayerBlackout(morningAt.getTime(), prayerTimes, prefs.jamaat_offsets)) {
          const p = selectNextPhrase(pack, 'jummah_kahf_morning', prefs.tadabbur_tone, recentIds, {}, dayOffset);
          recentIds = p.nextRecentIds;
          reminders.push({
            id: `tadabbur:${dayKey}:kahf_am`,
            triggerType: 'jummah_kahf_morning',
            fireAtIso: morningAt.toISOString(),
            fireAtMs: morningAt.getTime(),
            title: p.title,
            body: p.body,
            deepLink: '/tadabbur/quran/18?ayah=1&source=notif',
            prayerKey: 'fajr',
            phraseId: p.phraseId,
            actions,
          });
        }

        const afternoonAt = addMinutes(prayerTimes.asr, -45);
        const kahfAyah = context.kahfLastAyah && context.kahfLastAyah > 1 && context.kahfLastAyah < 110
          ? context.kahfLastAyah
          : 1;
        if (afternoonAt.getTime() > nowDate.getTime() && !isInsidePrayerBlackout(afternoonAt.getTime(), prayerTimes, prefs.jamaat_offsets)) {
          const p = selectNextPhrase(
            pack,
            kahfAyah > 1 ? 'jummah_kahf_afternoon' : 'jummah_kahf_morning',
            prefs.tadabbur_tone,
            recentIds,
            { ayah: kahfAyah },
            dayOffset + 1
          );
          recentIds = p.nextRecentIds;
          reminders.push({
            id: `tadabbur:${dayKey}:kahf_pm`,
            triggerType: 'jummah_kahf_afternoon',
            fireAtIso: afternoonAt.toISOString(),
            fireAtMs: afternoonAt.getTime(),
            title: p.title,
            body: p.body,
            deepLink: `/tadabbur/quran/18?ayah=${kahfAyah}&source=notif`,
            phraseId: p.phraseId,
            actions,
          });
        }
      }
    }

    // 3. Nightly Surah Al-Mulk before bedtime
    if (prefs.nightly_mulk_enabled) {
      const mulkDone = dayOffset === 0 && Boolean(context.mulkReadToday);
      if (!mulkDone) {
        const bedAt = parseHhmmOnDate(dayDate, prefs.bedtime_local);
        if (bedAt.getTime() > nowDate.getTime() && !isInsidePrayerBlackout(bedAt.getTime(), prayerTimes, prefs.jamaat_offsets)) {
          const p = selectNextPhrase(pack, 'nightly_mulk', prefs.tadabbur_tone, recentIds, {}, dayOffset);
          recentIds = p.nextRecentIds;
          reminders.push({
            id: `tadabbur:${dayKey}:mulk`,
            triggerType: 'nightly_mulk',
            fireAtIso: bedAt.toISOString(),
            fireAtMs: bedAt.getTime(),
            title: p.title,
            body: p.body,
            deepLink: '/tadabbur/quran/67?ayah=1&source=notif',
            phraseId: p.phraseId,
            actions,
          });
        }
      }
    }

    // 4. Sacred Nights & Occasions (using Maghrib Islamic Day-Flip + Regional Hijri Offset)
    if (prefs.sacred_nights_enabled) {
      const afterMaghribProbe = addMinutes(prayerTimes.maghrib, 15);
      const hijriAtMaghrib = computeHijriDateAt(afterMaghribProbe, prefs);
      const occasions = resolveSacredOccasions(hijriAtMaghrib);
      for (const occ of occasions) {
        const fireAt =
          occ.triggerKind === 'maghrib_night'
            ? afterMaghribProbe
            : computePostJamaatTrigger('fajr', prayerTimes.fajr, prefs);
        if (fireAt.getTime() <= nowDate.getTime()) continue;
        if (isInsidePrayerBlackout(fireAt.getTime(), prayerTimes, prefs.jamaat_offsets)) continue;

        const occTitle = lang.toLowerCase().startsWith('ur') ? occ.titleUr : occ.titleEn;
        const p = selectNextPhrase(pack, 'sacred_occasion', prefs.tadabbur_tone, recentIds, { occasion: occTitle }, dayOffset);
        recentIds = p.nextRecentIds;
        reminders.push({
          id: `tadabbur:${dayKey}:sacred:${occ.id}`,
          triggerType: 'sacred_occasion',
          fireAtIso: fireAt.toISOString(),
          fireAtMs: fireAt.getTime(),
          title: p.title,
          body: p.body,
          deepLink: occ.deepLink,
          phraseId: p.phraseId,
          actions,
        });
      }
    }
  }

  // 5. Book & Tafseer Continuity (single next nudge when paused >= 24h after >= 3 min session)
  if (
    context.activeBook &&
    context.activeBook.sessionDurationMin >= 3 &&
    context.activeBook.page > 1 &&
    context.activeBook.page < context.activeBook.totalPages &&
    nowDate.getTime() - context.activeBook.pausedAtMs >= 24 * 3_600_000 &&
    !driftPaused
  ) {
    const p = selectNextPhrase(pack, 'book_resume', prefs.tadabbur_tone, recentIds, {
      book: context.activeBook.title,
      page: context.activeBook.page,
    });
    recentIds = p.nextRecentIds;
    const fireAt = addMinutes(nowDate, 10);
    reminders.push({
      id: `tadabbur:book:${context.activeBook.bookId}:${context.activeBook.page}`,
      triggerType: 'book_resume',
      fireAtIso: fireAt.toISOString(),
      fireAtMs: fireAt.getTime(),
      title: p.title,
      body: p.body,
      deepLink: `/books/${encodeURIComponent(context.activeBook.bookId)}?page=${context.activeBook.page}`,
      phraseId: p.phraseId,
      actions,
    });
  }

  // 6. Gentle Drift Recovery (suppressed automatically if ignoredDriftCount >= 3)
  if (prefs.drift_nudge_enabled && driftStatus.eligible && !driftPaused && quranPos) {
    const p = selectNextPhrase(pack, 'drift_gentle', prefs.tadabbur_tone, recentIds, {
      surah: quranPos.surahName,
      ayah: quranPos.ayahNum,
    });
    recentIds = p.nextRecentIds;
    const fireAt = addMinutes(nowDate, 15);
    reminders.push({
      id: `tadabbur:drift:${nowDate.toISOString().slice(0, 10)}`,
      triggerType: 'drift_gentle',
      fireAtIso: fireAt.toISOString(),
      fireAtMs: fireAt.getTime(),
      title: p.title,
      body: p.body,
      deepLink: `/tadabbur/quran/${quranPos.surahNum}?ayah=${quranPos.ayahNum}&source=notif`,
      phraseId: p.phraseId,
      actions,
    });
  }

  reminders.sort((a, b) => a.fireAtMs - b.fireAtMs);
  return { reminders, nextRecentPhraseIds: recentIds };
}

/**
 * Snooze helper: "After Next Salah" intelligently shifts a reminder to the next prayer's post-Jama'at time.
 */
export function snoozeReminderAfterNextSalah(
  reminder: ScheduledTadabburReminder,
  nowDate: Date,
  prefs: NotificationPrefs
): ScheduledTadabburReminder {
  const keys: PrayerKey[] = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
  for (let dOffset = 0; dOffset <= 1; dOffset += 1) {
    const d = new Date(nowDate.getTime() + dOffset * 86_400_000);
    const times = computePrayerTimesForDate(d, prefs);
    for (const k of keys) {
      const candidate = computePostJamaatTrigger(k, times[k], prefs);
      if (candidate.getTime() > nowDate.getTime() + 60_000) {
        return {
          ...reminder,
          prayerKey: k,
          fireAtIso: candidate.toISOString(),
          fireAtMs: candidate.getTime(),
        };
      }
    }
  }
  const fallback = addMinutes(nowDate, 180);
  return {
    ...reminder,
    fireAtIso: fallback.toISOString(),
    fireAtMs: fallback.getTime(),
  };
}

/**
 * Records a drift dismissal / open event cleanly for the Respectful Auto-Backoff state machine.
 */
export function recordDriftOutcome(
  currentIgnoredCount: number,
  outcome: 'opened' | 'ignored'
): number {
  if (outcome === 'opened') return 0;
  return Math.min(10, currentIgnoredCount + 1);
}
