/**
 * Living Prayer-Cycle Home Strip (`LivingHomeHero.tsx`)
 *
 * Replaces static top slot with one calm monochrome contextual strip:
 *  - Post-Fajr:  Continue Quran + Morning Azkar
 *  - Jummah:     Surah Al-Kahf progress bar (collapses to checkmark when done) + Jummah Poster + Durood
 *  - Late Night: Softer border contrast, Surah Al-Mulk (~4 min) + Sleeping Duas + 1-tap Sleep Timer
 *  - Daytime:    Single-row Continue Listening & Reading resume strip (Audio, Quran, Book)
 */

import React, { useEffect, useMemo, useState } from 'react';
import { SolarIcon } from '../../components/icons/SolarIcons';
import { Coordinates, PrayerTimes } from 'adhan';
import { buildAdhanParams, createDefaultNotificationPrefs } from '../notifications/PrayerHijriEngine';
import { NOTIF_CONTEXT_LS_KEY, NOTIF_PREFS_LS_KEY } from '../notifications/NotificationEngine';
import type { NotificationPrefs, TadabburReadingContext } from '../notifications/types';
import { useVaultSnapshot } from '../vault/useVault';
import { useLawaih } from '../../context/LawaihContext';
import {
  SURAH_KAHF_TOTAL_AYAHS,
  computeKahfProgressPct,
  resolvePrayerCycleWindow,
  type PrayerCycleWindow,
} from './prayerCycleWindow';
import './livingHomeHero.css';

interface LivingHomeHeroProps {
  onNavigate: (path: string) => void;
  nowOverride?: Date;
  onDismiss?: () => void;
}

function readStoredPrefs(): NotificationPrefs {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(NOTIF_PREFS_LS_KEY);
      if (raw) {
        return { ...createDefaultNotificationPrefs(), ...JSON.parse(raw) };
      }
    }
  } catch {
    // use defaults
  }
  return createDefaultNotificationPrefs();
}

function readStoredReadingCtx(): Partial<TadabburReadingContext> {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(NOTIF_CONTEXT_LS_KEY);
      if (raw) return JSON.parse(raw) as Partial<TadabburReadingContext>;
    }
  } catch {
    // ignore
  }
  return {};
}

export const LivingHomeHero: React.FC<LivingHomeHeroProps> = ({ onNavigate, nowOverride, onDismiss }) => {
  const vault = useVaultSnapshot();
  const { playback, setSleepTimer, showToast } = useLawaih();
  const [tickNow, setTickNow] = useState<Date>(() => nowOverride || new Date());

  useEffect(() => {
    if (nowOverride) {
      setTickNow(nowOverride);
      return;
    }
    const id = setInterval(() => setTickNow(new Date()), 60_000);
    return () => clearInterval(id);
  }, [nowOverride]);

  const prefs = useMemo(() => readStoredPrefs(), [tickNow]);
  const readingCtx = useMemo(() => readStoredReadingCtx(), [tickNow, vault.version]);

  const windowKind: PrayerCycleWindow = useMemo(() => {
    try {
      const coords = new Coordinates(prefs.latitude, prefs.longitude);
      const params = buildAdhanParams(prefs.calc_method, prefs.madhab, prefs.latitude, prefs.longitude);
      const pt = new PrayerTimes(coords, tickNow, params);
      return resolvePrayerCycleWindow(
        tickNow,
        {
          fajr: pt.fajr,
          sunrise: pt.sunrise,
          dhuhr: pt.dhuhr,
          asr: pt.asr,
          maghrib: pt.maghrib,
          isha: pt.isha,
        },
        prefs.timezone
      );
    } catch {
      return 'daytime';
    }
  }, [prefs, tickNow]);

  // Extract latest resume points from VaultStore + reading context
  const lastQuran = useMemo(() => {
    const fromVault = vault.items.find((i) => i.entity_type === 'ayah' && i.relation === 'last_read');
    if (readingCtx.quranLastRead?.surahNum) {
      return {
        surahNum: readingCtx.quranLastRead.surahNum,
        surahName: readingCtx.quranLastRead.surahName,
        ayahNum: readingCtx.quranLastRead.ayahNum || 1,
      };
    }
    if (fromVault) {
      const match = /^surah:(\d+):ayah:(\d+)$/.exec(fromVault.entity_id);
      if (match) {
        return {
          surahNum: Number(match[1]),
          surahName: fromVault.snapshot.subtitle || fromVault.snapshot.title,
          ayahNum: Number(match[2]),
        };
      }
    }
    return null;
  }, [readingCtx.quranLastRead, vault.items]);

  const lastBook = useMemo(() => {
    return (
      vault.items.find(
        (i) => (i.entity_type === 'book_page' || i.entity_type === 'book') && i.relation === 'last_read'
      ) || null
    );
  }, [vault.items]);

  const lastAudio = useMemo(() => {
    if (playback.currentTrack) {
      return {
        title: playback.currentTrack.title,
        subtitle: playback.currentTrack.reciter?.name || 'Resume audio',
        deepLink: `/track/${encodeURIComponent(playback.currentTrack.id)}`,
      };
    }
    const fromVault = vault.items.find((i) => i.entity_type === 'track' && i.relation === 'last_read');
    if (fromVault) {
      return {
        title: fromVault.snapshot.title,
        subtitle: fromVault.snapshot.subtitle || 'Resume listening',
        deepLink: fromVault.snapshot.deep_link || '/',
      };
    }
    return null;
  }, [playback.currentTrack, vault.items]);

  const kahfLastAyah = readingCtx.kahfLastAyah || (lastQuran?.surahNum === 18 ? lastQuran.ayahNum : 1);
  const kahfDone = Boolean(readingCtx.kahfCompletedThisFriday || kahfLastAyah >= SURAH_KAHF_TOTAL_AYAHS);
  const kahfPct = computeKahfProgressPct(kahfLastAyah, kahfDone);

  const handleQuickSleepTimer = () => {
    if (!playback.currentTrack) {
      onNavigate('/library');
      showToast('Choose a recitation to start Sleep timer');
      return;
    }
    setSleepTimer(30);
    showToast('Sleep timer set for 30 min (8s fade + -30s rewind)');
  };

  const dismissButton = onDismiss ? (
    <button
      type="button"
      className="living-home-dismiss"
      data-testid="living-home-hero-dismiss"
      aria-label="Dismiss recommendations"
      title="Dismiss"
      onClick={(e) => {
        e.stopPropagation();
        onDismiss();
      }}
    >
      <SolarIcon name="x" size={16} color="currentColor" aria-hidden />
    </button>
  ) : null;

  if (windowKind === 'post_fajr') {
    const quranLink = lastQuran
      ? `/tadabbur/quran/${lastQuran.surahNum}?ayah=${lastQuran.ayahNum}`
      : '/tadabbur/quran/1';
    return (
      <section className="living-home-hero" data-window="post_fajr" data-testid="living-home-hero" aria-label="Morning Tadabbur">
        {dismissButton}
        <button type="button" className="living-home-card" onClick={() => onNavigate(quranLink)}>
          <div className="living-home-card-kicker">
            <SolarIcon name="sun" size={13} color="currentColor" aria-hidden />
            <span>After Fajr</span>
          </div>
          <div className="living-home-card-title" dir="auto">
            {lastQuran ? `Continue ${lastQuran.surahName}` : 'Begin Reading Quran'}
          </div>
          <div className="living-home-card-sub">
            {lastQuran ? `Ayah ${lastQuran.ayahNum}` : 'Start from Surah Al-Fatihah'}
          </div>
        </button>
        <button type="button" className="living-home-card" onClick={() => onNavigate('/tadabbur/ibadah?tab=morning')}>
          <div className="living-home-card-kicker">
            <SolarIcon name="sun" size={13} color="currentColor" aria-hidden />
            <span>Daily Remembrance</span>
          </div>
          <div className="living-home-card-title">Morning Azkar</div>
          <div className="living-home-card-sub">Open calm morning adhkar</div>
        </button>
      </section>
    );
  }

  if (windowKind === 'jummah') {
    const kahfLink = kahfDone ? '/tadabbur/quran/18?ayah=1' : `/tadabbur/quran/18?ayah=${Math.max(1, kahfLastAyah)}`;
    return (
      <section className="living-home-hero" data-window="jummah" data-testid="living-home-hero" aria-label="Jummah Companion">
        {dismissButton}
        <button type="button" className="living-home-card" onClick={() => onNavigate(kahfLink)}>
          <div className="living-home-card-kicker">
            {kahfDone ? (
              <SolarIcon name="check-circle" size={13} color="currentColor" aria-hidden />
            ) : (
              <SolarIcon name="book" size={13} color="currentColor" aria-hidden />
            )}
            <span>Jummah · Surah Al-Kahf</span>
          </div>
          <div className="living-home-card-title">
            {kahfDone ? 'Surah Al-Kahf completed' : 'Continue Surah Al-Kahf'}
          </div>
          <div className="living-home-card-sub">
            {kahfDone ? 'Read again anytime' : `Ayah ${Math.max(1, kahfLastAyah)} / ${SURAH_KAHF_TOTAL_AYAHS}`}
          </div>
          {!kahfDone ? (
            <div className="living-home-progress-track" aria-hidden="true">
              <div className="living-home-progress-fill" style={{ width: `${kahfPct}%` }} />
            </div>
          ) : null}
        </button>
        <div className="living-home-compact-stack">
          <button type="button" className="living-home-mini-pill" onClick={() => onNavigate('/social-corner')}>
            <span>Jummah Poster</span>
            <SolarIcon name="chevron-right" size={14} color="currentColor" aria-hidden />
          </button>
          <button type="button" className="living-home-mini-pill" onClick={() => onNavigate('/tadabbur/ibadah?tab=durood')}>
            <span>Durood &amp; Salawat</span>
            <SolarIcon name="chevron-right" size={14} color="currentColor" aria-hidden />
          </button>
        </div>
      </section>
    );
  }

  if (windowKind === 'late_night') {
    return (
      <section className="living-home-hero" data-window="late_night" data-testid="living-home-hero" aria-label="Night Reflection">
        {dismissButton}
        <button type="button" className="living-home-card" onClick={() => onNavigate('/tadabbur/quran/67?ayah=1')}>
          <div className="living-home-card-kicker">
            <SolarIcon name="moon" size={13} color="currentColor" aria-hidden />
            <span>Before Sleep</span>
          </div>
          <div className="living-home-card-title">Surah Al-Mulk</div>
          <div className="living-home-card-sub">~4 min calm nightly recitation</div>
        </button>
        <div className="living-home-compact-stack">
          <button type="button" className="living-home-mini-pill" onClick={() => onNavigate('/tadabbur/ibadah?tab=sleeping')}>
            <span>Sleeping Duas</span>
            <SolarIcon name="chevron-right" size={14} color="currentColor" aria-hidden />
          </button>
          <button type="button" className="living-home-mini-pill" onClick={handleQuickSleepTimer}>
            <span>Sleep Timer · 30m</span>
            <SolarIcon name="moon" size={13} color="currentColor" aria-hidden />
          </button>
        </div>
      </section>
    );
  }

  // Window D — Standard Daytime resume strip
  return (
    <section className="living-home-hero" data-window="daytime" data-testid="living-home-hero" aria-label="Continue Listening and Reading">
      {dismissButton}
      <button
        type="button"
        className="living-home-card"
        onClick={() => onNavigate(lastAudio?.deepLink || '/quran')}
      >
        <div className="living-home-card-kicker">
          <SolarIcon name="headphones" size={13} color="currentColor" aria-hidden />
          <span>Recitations</span>
        </div>
        <div className="living-home-card-title" dir="auto">
          {lastAudio ? lastAudio.title : 'Quran & Bayans'}
        </div>
        <div className="living-home-card-sub" dir="auto">
          {lastAudio ? lastAudio.subtitle : 'Listen by Qari or topic'}
        </div>
      </button>

      <button
        type="button"
        className="living-home-card"
        onClick={() =>
          onNavigate(
            lastQuran
              ? `/tadabbur/quran/${lastQuran.surahNum}?ayah=${lastQuran.ayahNum}`
              : '/tadabbur/quran'
          )
        }
      >
        <div className="living-home-card-kicker">
          <SolarIcon name="book" size={13} color="currentColor" aria-hidden />
          <span>Mushaf</span>
        </div>
        <div className="living-home-card-title" dir="auto">
          {lastQuran ? lastQuran.surahName : '114 Surahs'}
        </div>
        <div className="living-home-card-sub">
          {lastQuran ? `Resume at Ayah ${lastQuran.ayahNum}` : 'Kanz-ul-Iman & Tafsir'}
        </div>
      </button>

      <button
        type="button"
        className="living-home-card"
        onClick={() => onNavigate(lastBook?.snapshot.deep_link || '/books')}
      >
        <div className="living-home-card-kicker">
          <SolarIcon name="book-bookmark" size={13} color="currentColor" aria-hidden />
          <span>Library</span>
        </div>
        <div className="living-home-card-title" dir="auto">
          {lastBook ? lastBook.snapshot.title : 'Classical Books'}
        </div>
        <div className="living-home-card-sub">
          {lastBook?.snapshot.page_number
            ? `Page ${lastBook.snapshot.page_number}`
            : 'Tafsir, Hadith & Hanafi Fiqh'}
        </div>
      </button>
    </section>
  );
};
