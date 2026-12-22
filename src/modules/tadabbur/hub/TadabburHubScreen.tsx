/**
 * Taffarus Tadabbur — Phase 2 Hub Screen
 *
 * Timeless, tactile 6-Book Library Shelf with:
 *   - One-Time 13-Language Onboarding Gate (shown once on first visit)
 *   - Clean Single-Row Header with subtle Language Switcher Pill (`اردو ▾` / `EN ▾`)
 *   - Conditional Continue Reading Silk Ribbon (`#767676` bookmark ribbon; omitted when empty)
 *   - Symmetrical 6-Book Shelf (3×2 desktop/tablet >=768px, 2×3 mobile <768px)
 *   - Dedicated 2-Slot Tactile Utility Bar beneath shelf:
 *       1. Salah Tools (live next-prayer name & countdown updating every minute)
 *       2. Halal Scanner (clean barcode scanner tile)
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ENCORE } from '../../../constants/encoreTheme';
import { getApiOrigin } from '../../../platform/detect';
import { useTadabburLanguage } from '../../../context/TadabburLanguageContext';
import {
  computePrayerProgress,
  type FardPrayerId,
} from '../../salah/salahEngine';
import { toCalculationConfig, useSalahStore } from '../../salah/salahStore';
import {
  formatSharedPrayerCountdown,
  usePrayerMinuteClock,
} from '../../salah/prayerClockStore';
import { IdentifyTriggerButton } from '../identify/IdentifyQuranModal';
import {
  GlobeOutlineSvg,
  TadabburLanguageModal,
} from '../components/TadabburLanguageSelector';
import { useUnifiedReadingProgress } from '../progress/useUnifiedReadingProgress';
import type { TadabburColorScheme } from '../tadabburState';
import { TadabburBookCover, type TadabburBookId } from './TadabburBookCover';
import { SolarIcon } from '../../../components/icons/SolarIcons';
import { getSurahNameMetadata } from '../quran/data/surahNamesTable';

export interface TadabburHubScreenProps {
  theme: TadabburColorScheme;
  onNavigateRelative: (relativePath: string) => void;
  onNavigateApp?: (path: string) => void;
  onOpenCompanionTools?: (initialTab?: 'salah' | 'tasbih' | 'hijri') => void;
  onOpenIdentify?: () => void;
}

function getHubTokens(_theme: TadabburColorScheme) {
  return {
    canvas: ENCORE.bgCanvas,
    surface: ENCORE.bgElevated,
    surfaceElevated: ENCORE.bgSurface,
    surfaceHover: ENCORE.bgSurfaceHover,
    border: ENCORE.borderSubtle,
    borderTeal: ENCORE.borderHover,
    borderHover: ENCORE.borderStrong,
    heading: ENCORE.textHeading,
    textPrimary: ENCORE.textPrimary,
    textSecondary: ENCORE.textSecondary,
    textMuted: ENCORE.textSubdued,
    teal: ENCORE.accentPrimary,
    tealSoft: ENCORE.bgSurface,
    tealText: ENCORE.textPrimary,
    gold: ENCORE.textSecondary,
  };
}

function RibbonBookmarkSvg({ color }: { color: string }) {
  return (
    <svg
      width="16"
      height="18"
      viewBox="0 0 18 20"
      fill={color}
      aria-hidden="true"
      style={{ flexShrink: 0 }}
    >
      <path d="M3 1.5A1.5 1.5 0 0 1 4.5 0h9A1.5 1.5 0 0 1 15 1.5v17.7a.6.6 0 0 1-.95.48L9 15.8l-5.05 3.88a.6.6 0 0 1-.95-.48V1.5Z" />
    </svg>
  );
}

function DirectionalChevronSvg({
  color,
  isRtl,
}: {
  color: string;
  isRtl: boolean;
}) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={{
        flexShrink: 0,
        transform: isRtl ? 'scaleX(-1)' : undefined,
      }}
    >
      <path d="m9 18 6-6-6-6" />
    </svg>
  );
}

function formatCountdownCompact(
  nextPrayerTime: Date,
  nowMs: number,
  language: string,
  formatNumber: (n: number | string) => string
): string {
  return formatSharedPrayerCountdown(nextPrayerTime, nowMs, language, formatNumber).text;
}

export const TadabburHubScreen: React.FC<TadabburHubScreenProps> = ({
  theme,
  onNavigateRelative,
  onNavigateApp,
  onOpenCompanionTools,
  onOpenIdentify,
}) => {
  const {
    language,
    languageMeta,
    dir,
    isRtl,
    dict,
    languages,
    hasSelectedLanguage,
    selectLanguage,
    formatNumber,
  } = useTadabburLanguage();
  const { activePosition } = useUnifiedReadingProgress();
  const { state: salahState } = useSalahStore();

  const [langModalOpen, setLangModalOpen] = useState<boolean>(false);
  const clockTick = usePrayerMinuteClock();

  // Unified live search across Quran citations, Hadith, and Masail (never named "Verify").
  const [hubQuery, setHubQuery] = useState('');
  const [hubSearching, setHubSearching] = useState(false);
  const [hubSearchError, setHubSearchError] = useState('');
  const [hubHasSearched, setHubHasSearched] = useState(false);
  const [hubResults, setHubResults] = useState<
    Array<{
      key: string;
      kind: 'Quran' | 'Hadith' | 'Masail';
      title: string;
      snippet: string;
      route: string;
    }>
  >([]);

  const runHubSearch = useCallback(async (raw: string) => {
    const q = raw.trim();
    if (q.length < 3) {
      setHubResults([]);
      setHubSearchError(q.length > 0 ? 'Enter at least 3 characters to search.' : '');
      setHubHasSearched(false);
      return;
    }
    setHubSearching(true);
    setHubSearchError('');
    setHubHasSearched(true);
    const items: Array<{
      key: string;
      kind: 'Quran' | 'Hadith' | 'Masail';
      title: string;
      snippet: string;
      route: string;
    }> = [];

    // Direct Quran reference fast path (e.g., "2:255" or "Quran 2:255")
    const qRef = q.match(/(?:quran\s*)?(\d{1,3})\s*[:./]\s*(\d{1,3})/i);
    if (qRef) {
      const s = Number(qRef[1]);
      const a = Number(qRef[2]);
      if (s >= 1 && s <= 114 && a >= 1 && a <= 286) {
        const meta = getSurahNameMetadata(s);
        items.push({
          key: `quran:${s}:${a}`,
          kind: 'Quran',
          title: `Surah ${meta?.nameSimple || s} (${s}:${a})`,
          snippet: 'Open ayah with Arabic, translation, and tafsir',
          route: `/quran/${s}?ayah=${a}`,
        });
      }
    }

    try {
      const origin = getApiOrigin();
      const [hRes, mRes] = await Promise.all([
        fetch(`${origin}/api/tadabbur/hadith/search`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ query: q, limit: 5 }),
        })
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null),
        fetch(`${origin}/api/tadabbur/masail/search`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ query: q, limit: 4 }),
        })
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null),
      ]);

      const hRows = Array.isArray(hRes?.results) ? hRes.results : [];
      for (const h of hRows.slice(0, 5)) {
        const bookTitle = h.book_title_en || h.book_slug || 'Hadith';
        const snippet = String(h.text_english || h.text_urdu || h.text_arabic || '').trim();
        items.push({
          key: `hadith:${h.id || `${h.book_slug}:${h.hadith_number}`}`,
          kind: 'Hadith',
          title: `${bookTitle} ${h.hadith_number || ''}`.trim(),
          snippet: snippet.length > 150 ? `${snippet.slice(0, 150)}…` : snippet,
          route: `/hadith/${encodeURIComponent(h.book_slug || 'sahih-bukhari')}/${encodeURIComponent(h.hadith_number || '1')}`,
        });
      }

      const mRows = Array.isArray(mRes?.results) ? mRes.results : [];
      for (const m of mRows.slice(0, 4)) {
        const snippet = String(m.ruling_en || m.summary_en || m.question_en || m.ruling_ur || '').trim();
        items.push({
          key: `masail:${m.id || m.slug || snippet.slice(0, 24)}`,
          kind: 'Masail',
          title: String(m.title_en || m.topic_title_en || m.title_ur || 'Masail').trim(),
          snippet: snippet.length > 150 ? `${snippet.slice(0, 150)}…` : snippet,
          route: '/masail',
        });
      }

      setHubResults(items);
    } catch {
      setHubSearchError('Unable to reach search right now. Please try again.');
      setHubResults(items);
    } finally {
      setHubSearching(false);
    }
  }, []);

  const salahSummary = useMemo(() => {
    const loc = salahState.location;
    const hasCoords =
      loc &&
      Number.isFinite(loc.latitude) &&
      Number.isFinite(loc.longitude) &&
      !(loc.latitude === 0 && loc.longitude === 0);

    if (!hasCoords) {
      return {
        hasLiveTime: false,
        text: dict.setLocationForPrayerTimes,
      };
    }

    try {
      const now = new Date(clockTick);
      const progress = computePrayerProgress(
        toCalculationConfig(salahState),
        now
      );
      const prayerNames: Record<FardPrayerId, string> = {
        fajr: dict.fajr,
        dhuhr: dict.dhuhr,
        asr: dict.asr,
        maghrib: dict.maghrib,
        isha: dict.isha,
      };
      const localizedPrayer =
        prayerNames[progress.nextPrayerId] || progress.nextPrayerLabel;
      const compactCountdown = formatCountdownCompact(
        progress.nextPrayerTime,
        clockTick,
        language,
        formatNumber
      );
      return {
        hasLiveTime: true,
        text: isRtl ? `${localizedPrayer}  |  ${compactCountdown}` : `${localizedPrayer} · ${compactCountdown}`,
      };
    } catch {
      return {
        hasLiveTime: false,
        text: dict.setLocationForPrayerTimes,
      };
    }
  }, [salahState, clockTick, dict, language, isRtl, formatNumber]);

  const handleOpenSalahTools = () => {
    if (onOpenCompanionTools) {
      onOpenCompanionTools('salah');
      return;
    }
    if (onNavigateApp) {
      onNavigateApp('/tools/salah');
    }
  };

  const handleOpenBooks = () => {
    onNavigateRelative('/books');
  };

  const handleResumeReading = () => {
    if (!activePosition) return;
    const route = activePosition.route;
    if (route.startsWith('/tadabbur')) {
      const rel = route.replace(/^\/tadabbur/, '') || '/';
      onNavigateRelative(rel);
      return;
    }
    if (onNavigateApp) {
      onNavigateApp(route);
      return;
    }
    onNavigateRelative(route);
  };

  const t = getHubTokens(theme);

  const books: ReadonlyArray<{
    id: TadabburBookId;
    title: string;
    arabicSubtitle: string;
    testId: string;
    onPress: () => void;
  }> = [
    {
      id: 'quran',
      title: dict.quran,
      arabicSubtitle: 'القرآن الكريم',
      testId: 'hub-book-quran',
      onPress: () => onNavigateRelative('/quran'),
    },
    {
      id: 'ahadith',
      title: dict.ahadith,
      arabicSubtitle: 'الحديث الشريف',
      testId: 'hub-book-ahadith',
      onPress: () => onNavigateRelative('/ahadith'),
    },
    {
      id: 'fiqh',
      title: dict.fiqh,
      arabicSubtitle: language === 'ar' ? 'الفقه الإسلامي' : 'الفقه',
      testId: 'hub-book-fiqh',
      onPress: () => onNavigateRelative('/fiqh'),
    },
    {
      id: 'ibadah',
      title: dict.ibadah,
      arabicSubtitle: language === 'ar' ? 'العبادات والأذكار' : 'العبادة',
      testId: 'hub-book-ibadah',
      onPress: () => onNavigateRelative('/ibadah'),
    },
    {
      id: 'names',
      title: dict.names,
      arabicSubtitle: language === 'ar' ? 'الأسماء الإسلامية' : 'الأسماء',
      testId: 'hub-book-names',
      onPress: () => onNavigateRelative('/names'),
    },
    {
      id: 'books',
      title: dict.books,
      arabicSubtitle: language === 'ar' ? 'المكتبة الإسلامية' : 'الكتب',
      testId: 'hub-book-books',
      onPress: handleOpenBooks,
    },
  ];

  const activeModuleLabel = activePosition
    ? {
        quran: dict.quran,
        ahadith: dict.ahadith,
        fiqh: dict.fiqh,
        ibadah: dict.ibadah,
        names: dict.names,
        books: dict.books,
      }[activePosition.module]
    : '';

  const formattedContinueSubtitle = useMemo(() => {
    if (!activePosition) return '';
    if (isRtl && activePosition.module === 'quran') {
      const m = /^(\d+):/.exec(String(activePosition.itemId || ''));
      const sNum = m ? Number(m[1]) : 0;
      const found = sNum ? getSurahNameMetadata(sNum) : null;
      const cleanAr = found ? found.nameArabic.replace(/^س\p{M}*و\p{M}*ر\p{M}*ة\p{M}*\s+/u, '').trim() : '';
      const surahLabel = cleanAr
        ? `${language === 'ur' ? 'سورۃ ' : 'سورة '}${cleanAr}`
        : activePosition.title;
      const pgNum = activePosition.pageNumber || 1;
      const pageLabel = language === 'ur' ? `صفحہ ${formatNumber(pgNum)}` : `صفحة ${formatNumber(pgNum)}`;
      return `${surahLabel}  |  ${pageLabel}`;
    }
    if (activePosition.module === 'ibadah') {
      const rawKey = String(activePosition.itemId || '').split(':').pop() || '';
      const localizedMap: Record<string, { en: string; ur: string; ar: string }> = {
        wudu: { en: 'Method of Wudu', ur: 'وضو کا طریقہ', ar: 'صفة الوضوء' },
        ghusl: { en: 'Method of Ghusl', ur: 'غسل کا طریقہ', ar: 'صفة الغسل' },
        tayammum: { en: 'Method of Tayammum', ur: 'تیمم کا طریقہ', ar: 'صفة التيمم' },
        namaz: { en: 'Method of Salah', ur: 'نماز کا طریقہ', ar: 'صفة الصلاة' },
        janazah: { en: 'Janazah Prayer', ur: 'نمازِ جنازہ', ar: 'صلاة الجنازة' },
        manzil_ruqyah: { en: 'Manzil & Ruqyah', ur: 'منزل و رقیہ', ar: 'المنزل والرقية' },
        morning_evening: { en: 'Morning & Evening Azkar', ur: 'صبح و شام کے اذکار', ar: 'أذكار الصباح والمساء' },
        daily_routine: { en: 'Daily Duas', ur: 'روزمرہ دعائیں', ar: 'أدعية اليوم والليلة' },
      };
      const hit = localizedMap[rawKey];
      const dynamicTitle = hit
        ? language === 'ar' ? hit.ar : language === 'ur' ? hit.ur : hit.en
        : activePosition.title;
      const pgNum = activePosition.pageNumber || 1;
      const pageLabel =
        language === 'ur'
          ? `صفحہ ${formatNumber(pgNum)}`
          : language === 'ar'
            ? `صفحة ${formatNumber(pgNum)}`
            : `Page ${formatNumber(pgNum)}`;
      return `${dynamicTitle} · ${pageLabel}`;
    }
    if (isRtl && activePosition.module === 'names') {
      const pgNum = activePosition.pageNumber || 1;
      const pageLabel = language === 'ur' ? `صفحہ ${formatNumber(pgNum)}` : `صفحة ${formatNumber(pgNum)}`;
      const titleLabel = /ahkam|naming/i.test(activePosition.title)
        ? language === 'ur' ? 'نام رکھنے کے احکام اور عقیقہ' : 'أحكام التسمية والعقيقة'
        : activePosition.title;
      return `${titleLabel} · ${pageLabel}`;
    }
    if (isRtl && activePosition.subtitle) {
      const localizedSub = activePosition.subtitle
        .replace(/\bPage\b/gi, language === 'ur' ? 'صفحہ' : 'صفحة')
        .replace(/\bHadith\b/gi, language === 'ur' ? 'حدیث' : 'حديث');
      return formatNumber(`${activePosition.title} · ${localizedSub}`);
    }
    return formatNumber(
      activePosition.subtitle
        ? `${activePosition.title} · ${activePosition.subtitle}`
        : activePosition.title
    );
  }, [activePosition, isRtl, language, formatNumber]);

  return (
    <div
      data-testid="tadabbur-hub-screen"
      data-theme={theme}
      data-lang={language}
      data-dir={dir}
      className="tadabbur-hub-root"
      style={
        {
          '--hub-canvas': t.canvas,
          '--hub-surface': t.surface,
          '--hub-surface-elevated': t.surfaceElevated,
          '--hub-surface-hover': t.surfaceHover,
          '--hub-border': t.border,
          '--hub-border-teal': t.borderTeal,
          '--hub-border-hover': t.borderHover,
          '--hub-heading': t.heading,
          '--hub-text-primary': t.textPrimary,
          '--hub-text-secondary': t.textSecondary,
          '--hub-text-muted': t.textMuted,
          '--hub-teal': t.teal,
          '--hub-teal-soft': t.tealSoft,
          '--hub-teal-text': t.tealText,
          '--hub-gold': t.gold,
          fontFamily: isRtl ? languageMeta.fontFamily : ENCORE.fontSans,
        } as React.CSSProperties
      }
    >
      <style>{`
        .tadabbur-hub-root {
          flex: 1;
          min-height: 0;
          width: 100%;
          overflow-y: auto;
          overflow-x: hidden;
          background-color: var(--hub-canvas);
          color: var(--hub-text-primary);
          box-sizing: border-box;
          padding: 20px clamp(16px, 3.6vw, 32px) calc(32px + env(safe-area-inset-bottom, 0px));
          transition: background-color 180ms cubic-bezier(0.2, 0, 0, 1), color 180ms cubic-bezier(0.2, 0, 0, 1);
        }
        .tadabbur-hub-inner {
          width: 100%;
          max-width: 1120px;
          margin: 0 auto;
          display: flex;
          flex-direction: column;
          gap: 24px;
          box-sizing: border-box;
        }
        .tadabbur-hub-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          min-height: 44px;
          padding-block: 4px 8px;
          border-bottom: none;
        }
        .tadabbur-hub-header-start {
          display: flex;
          align-items: center;
          gap: 12px;
          min-width: 0;
          flex: 1;
        }
        .tadabbur-hub-header-end {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          flex-shrink: 0;
        }
        .tadabbur-hub-ctrl-btn {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          height: 36px;
          padding: 0 16px;
          border-radius: 9999px;
          border: none;
          background-color: var(--hub-surface);
          color: var(--hub-text-primary);
          font-size: 13px;
          font-weight: 500;
          cursor: pointer;
          white-space: nowrap;
          flex-shrink: 0;
          transition: background-color 140ms cubic-bezier(0.2, 0, 0, 1), color 140ms cubic-bezier(0.2, 0, 0, 1);
        }
        @media (hover: hover) and (pointer: fine) {
          .tadabbur-hub-ctrl-btn:hover {
            background-color: var(--hub-surface-hover);
            color: var(--hub-heading);
          }
          .tadabbur-hub-lang-pill:hover {
            background-color: var(--hub-surface-hover);
            color: var(--hub-heading);
          }
        }
        .tadabbur-hub-lang-pill {
          border: none;
          color: var(--hub-text-primary);
          background-color: var(--hub-surface);
        }
        .tadabbur-hub-title {
          margin: 0;
          font-family: Georgia, 'Noto Sans Arabic', 'Noto Sans Thaana', serif;
          font-size: clamp(28px, 3vw, 38px);
          font-weight: 700;
          letter-spacing: normal;
          color: var(--hub-heading);
          line-height: 1.4;
          padding-block: 2px;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .tadabbur-mobile-hide-label {
          display: inline;
        }

        /* Continue Reading Elevated Card (borderless + bottom 3px accent bar) */
        .tadabbur-continue-ribbon {
          position: relative;
          overflow: hidden;
          width: 100%;
          max-width: 672px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          padding: 16px 18px;
          border-radius: 12px;
          background-color: var(--hub-surface-elevated);
          border: none;
          color: var(--hub-text-primary);
          cursor: pointer;
          text-align: start;
          box-sizing: border-box;
          transition: background-color 180ms cubic-bezier(0.2, 0, 0, 1), transform 180ms cubic-bezier(0.2, 0, 0, 1);
        }
        .tadabbur-continue-ribbon::after {
          content: '';
          position: absolute;
          left: 0;
          right: 0;
          bottom: 0;
          height: 3px;
          background: linear-gradient(90deg, var(--hub-teal) 0%, var(--hub-teal) 38%, rgba(255,255,255,0.12) 38%);
        }
        @media (hover: hover) and (pointer: fine) {
          .tadabbur-continue-ribbon:hover {
            background-color: var(--hub-surface-hover);
            transform: translateY(-1px);
          }
        }
        .tadabbur-continue-ribbon-start {
          display: flex;
          align-items: center;
          gap: 12px;
          min-width: 0;
          flex: 1;
        }
        .tadabbur-continue-ribbon-copy {
          display: flex;
          flex-direction: column;
          gap: 2px;
          min-width: 0;
        }
        .tadabbur-continue-ribbon-eyebrow {
          font-size: 11px;
          font-weight: 600;
          letter-spacing: 0.04em;
          text-transform: uppercase;
          color: var(--hub-teal-text);
          line-height: 1.3;
        }
        .tadabbur-continue-ribbon-detail {
          font-size: 14px;
          font-weight: 600;
          color: var(--hub-heading);
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
          line-height: 1.35;
        }

        /* Flush Start-Aligned Book Shelf: 6 cols desktop, 3 cols tablet, 2 cols mobile */
        .tadabbur-bookshelf-grid {
          width: 100%;
          max-width: 100%;
          margin: 0;
          display: grid;
          grid-template-columns: repeat(6, minmax(0, 1fr));
          gap: 20px;
          align-items: start;
        }
        .tadabbur-book-btn {
          position: relative;
          display: block;
          width: 100%;
          padding: 0;
          margin: 0;
          border: 1px solid #242528;
          border-radius: 8px;
          background: transparent;
          cursor: pointer;
          text-align: center;
          transition: transform 140ms cubic-bezier(0.2, 0, 0, 1), border-color 140ms cubic-bezier(0.2, 0, 0, 1);
          -webkit-tap-highlight-color: transparent;
        }
        @media (hover: hover) and (pointer: fine) {
          .tadabbur-book-btn:hover {
            transform: translateY(-2px);
            border-color: rgba(52, 136, 136, 0.35);
          }
          .tadabbur-book-btn:hover .tadabbur-book-volume {
            box-shadow:
              0 18px 30px -8px rgba(0, 0, 0, 0.58),
              0 6px 12px -2px rgba(0, 0, 0, 0.36);
          }
        }
        .tadabbur-book-btn:focus-visible,
        .tadabbur-hub-ctrl-btn:focus-visible,
        .tadabbur-continue-ribbon:focus-visible,
        .tadabbur-utility-tile:focus-visible {
          outline: 2px solid var(--hub-teal);
          outline-offset: 3px;
        }
        .tadabbur-book-volume {
          position: relative;
          display: block;
          width: 100%;
          aspect-ratio: 2 / 3;
          box-shadow:
            0 14px 26px -8px rgba(0, 0, 0, 0.52),
            0 4px 10px -2px rgba(0, 0, 0, 0.34);
          transition: box-shadow 140ms cubic-bezier(0.2, 0, 0, 1);
          overflow: hidden;
        }
        .tadabbur-book-pages {
          position: absolute;
          top: 3px;
          bottom: 3px;
          width: 5px;
          background:
            repeating-linear-gradient(
              180deg,
              #E3E3E3 0px,
              #E3E3E3 1px,
              #CCCCCC 1px,
              #CCCCCC 2px
            );
        }
        .tadabbur-book-face {
          position: absolute;
          top: 0;
          bottom: 0;
          display: flex;
          flex-direction: column;
          justify-content: flex-end;
          overflow: hidden;
          box-shadow:
            inset 0 1px 0 rgba(255, 255, 255, 0.14),
            inset 0 -1px 0 rgba(0, 0, 0, 0.38);
        }
        .tadabbur-book-grain {
          position: absolute;
          inset: 0;
          pointer-events: none;
          background-image:
            radial-gradient(circle at 22% 18%, rgba(255, 255, 255, 0.06) 0%, transparent 56%),
            radial-gradient(circle at 80% 88%, rgba(0, 0, 0, 0.24) 0%, transparent 60%),
            repeating-linear-gradient(
              45deg,
              rgba(255, 255, 255, 0.014) 0px,
              rgba(255, 255, 255, 0.014) 1px,
              transparent 1px,
              transparent 3px
            );
        }
        .tadabbur-book-spine {
          position: absolute;
          top: 0;
          bottom: 0;
          width: 13px;
          pointer-events: none;
        }
        .tadabbur-spine-rib {
          position: absolute;
          left: 1px;
          right: 1px;
          height: 1.5px;
          opacity: 0.72;
        }
        .tadabbur-book-hinge {
          position: absolute;
          top: 0;
          bottom: 0;
          width: 2px;
          background: linear-gradient(
            90deg,
            rgba(0, 0, 0, 0.42),
            rgba(255, 255, 255, 0.10)
          );
          pointer-events: none;
        }
        .tadabbur-book-plate {
          position: relative;
          z-index: 2;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 3px;
          padding-bottom: 22%;
          padding-top: 8px;
          box-sizing: border-box;
          width: 100%;
        }
        .tadabbur-book-title {
          font-weight: 600;
          letter-spacing: 0.01em;
          text-shadow: 0 1px 2px rgba(0, 0, 0, 0.45);
          max-width: 100%;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .tadabbur-book-arabic {
          font-family: 'Amiri', 'Noto Naskh Arabic', 'Scheherazade New', serif;
          font-size: clamp(13px, 1.55vw, 16px);
          font-weight: 600;
          line-height: 1.4;
          text-shadow: 0 1px 2px rgba(0, 0, 0, 0.4);
          max-width: 100%;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .tadabbur-book-caption {
          display: block;
          margin-top: 8px;
          font-size: clamp(13px, 1.45vw, 14px);
          font-weight: 600;
          color: var(--hub-heading);
          line-height: 1.3;
          text-align: center;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }

        /* Unified Open 3-Tool Row (Sada + Salah Tools + Halal Scanner) — Zero boxes, zero AI colors */
        .tadabbur-utility-bar-v2 {
          width: 100%;
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 0 28px;
          border-top: 1px solid var(--hub-border);
          box-sizing: border-box;
        }
        .tadabbur-utility-tile {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 14px;
          padding: 18px 0;
          background: transparent;
          border: none;
          border-bottom: 1px solid var(--hub-border);
          border-radius: 0;
          color: var(--hub-text-primary);
          cursor: pointer;
          text-align: start;
          min-width: 0;
          transition: opacity 160ms cubic-bezier(0.2, 0, 0, 1);
        }
        @media (hover: hover) and (pointer: fine) {
          .tadabbur-utility-tile:hover {
            opacity: 0.72;
          }
        }
        .tadabbur-utility-icon {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
          color: var(--hub-heading);
        }
        .tadabbur-utility-copy {
          display: flex;
          flex-direction: column;
          gap: 2px;
          min-width: 0;
          flex: 1;
        }
        .tadabbur-utility-title {
          font-size: 14.5px;
          font-weight: 600;
          color: var(--hub-heading);
          line-height: 1.25;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .tadabbur-utility-sub {
          font-size: 12.5px;
          font-weight: 400;
          color: var(--hub-text-secondary);
          line-height: 1.35;
          white-space: normal;
          display: -webkit-box;
          -webkit-line-clamp: 2;
          -webkit-box-orient: vertical;
          overflow: hidden;
          font-variant-numeric: tabular-nums;
        }
        .tadabbur-utility-live {
          color: var(--hub-text-primary);
          font-weight: 500;
        }

        @media (max-width: 900px) {
          .tadabbur-utility-bar-v2 {
            grid-template-columns: 1fr;
            gap: 0;
          }
        }

        @media (max-width: 1024px) and (min-width: 768px) {
          .tadabbur-bookshelf-grid {
            grid-template-columns: repeat(3, minmax(0, 1fr));
            gap: 20px;
          }
        }

        @media (max-width: 767px) {
          .tadabbur-hub-root {
            padding: 16px 12px calc(24px + env(safe-area-inset-bottom, 0px));
          }
          .tadabbur-hub-inner {
            gap: 16px;
          }
          .tadabbur-bookshelf-grid {
            max-width: 430px;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 16px;
          }
          .tadabbur-hub-ctrl-btn {
            height: 32px;
            padding: 0 8px;
            font-size: 12px;
          }
          .tadabbur-mobile-hide-label {
            display: none;
          }
          .tadabbur-hub-title {
            font-size: 23px;
          }
        }

        @media (max-width: 639px) {
          .tadabbur-utility-bar-v2 {
            grid-template-columns: 1fr;
          }
          .tadabbur-utility-tile {
            padding: 12px 16px;
          }
        }
      `}</style>

      <div className="tadabbur-hub-inner">
        {/* Clean Single-Row Header */}
        <header className="tadabbur-hub-header">
          <div className="tadabbur-hub-header-start">
            <h1 className="tadabbur-hub-title">{dict.tadabbur}</h1>
          </div>

          <div className="tadabbur-hub-header-end">
            {hasSelectedLanguage ? (
              <button
                type="button"
                data-testid="tadabbur-lang-switcher"
                aria-label={`${dict.changeLanguage}: ${languageMeta.englishName}`}
                onClick={() => setLangModalOpen(true)}
                className="tadabbur-hub-ctrl-btn tadabbur-hub-lang-pill"
              >
                <GlobeOutlineSvg color={t.tealText} size={14} />
                <span
                  dir={languageMeta.dir}
                  lang={languageMeta.code}
                  style={{ fontFamily: languageMeta.fontFamily }}
                >
                  {languageMeta.shortLabel}
                </span>
                <span aria-hidden="true" style={{ fontSize: 11, opacity: 0.8 }}>
                  ▾
                </span>
              </button>
            ) : null}

          </div>
        </header>

        {!hasSelectedLanguage ? (
          <div data-testid="tadabbur-first-visit-lang-banner" style={{
            display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px 18px',
            color: t.textSecondary, fontSize: 14,
          }}>
            <span>Read in</span>
            {languages.filter(item => ['en', 'ur', 'ar'].includes(item.code)).map(item => (
              <button key={item.code} type="button" lang={item.code} dir={item.dir}
                onClick={() => selectLanguage(item.code)}
                style={{
                  background: 'none', border: 0, color: t.heading, cursor: 'pointer',
                  fontFamily: item.fontFamily, fontSize: item.dir === 'rtl' ? 17 : 14,
                  padding: '4px 0', minHeight: 36, fontWeight: 600,
                }}>
                {item.nativeName}
              </button>
            ))}
            <button type="button" data-testid="tadabbur-lang-switcher" onClick={() => setLangModalOpen(true)}
              style={{ background: 'none', border: 0, padding: 0, color: t.textSecondary, cursor: 'pointer', textDecoration: 'underline', textUnderlineOffset: 4 }}>
              All languages
            </button>
          </div>
        ) : null}

        {/* Continue Reading Silk Ribbon — Rendered ONLY when last-read progress exists */}
        {activePosition ? (
          <button
            type="button"
            data-testid="tadabbur-continue-ribbon"
            aria-label={`${dict.continueReading}: ${formattedContinueSubtitle}`}
            onClick={handleResumeReading}
            className="tadabbur-continue-ribbon"
          >
            <span className="tadabbur-continue-ribbon-start">
              <RibbonBookmarkSvg color={t.teal} />
              <span className="tadabbur-continue-ribbon-copy">
                <span className="tadabbur-continue-ribbon-eyebrow">
                  {dict.continueReading} · {activeModuleLabel}
                </span>
                <span className="tadabbur-continue-ribbon-detail">
                  {formattedContinueSubtitle}
                </span>
              </span>
            </span>
            <SolarIcon name={isRtl ? 'chevron-left' : 'chevron-right'} size={16} color={t.tealText} aria-hidden />
          </button>
        ) : null}

        {/* Knowledge Search Bar (connected to live Quran, Hadith, and Masail database) */}
        <section aria-label="Search Quran, Hadith, and Masail">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runHubSearch(hubQuery);
            }}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              height: 46,
              padding: '0 14px',
              borderRadius: 999,
              backgroundColor: t.surface,
            }}
          >
            <SolarIcon name="search" size={18} color={t.textMuted} aria-hidden />
            <input
              type="search"
              value={hubQuery}
              onChange={(e) => {
                const v = e.target.value;
                setHubQuery(v);
                if (!v.trim()) {
                  setHubResults([]);
                  setHubHasSearched(false);
                  setHubSearchError('');
                }
              }}
              placeholder="Search Quran, Hadith, or Masail (e.g., 2:255, Bukhari 1, patience)…"
              aria-label="Search Quran, Hadith, or Masail"
              style={{
                flex: 1,
                minWidth: 0,
                height: '100%',
                border: 'none',
                outline: 'none',
                background: 'transparent',
                color: t.textPrimary,
                fontSize: 14,
              }}
            />
            {hubQuery ? (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  setHubQuery('');
                  setHubResults([]);
                  setHubHasSearched(false);
                  setHubSearchError('');
                }}
                style={{
                  border: 'none',
                  background: 'transparent',
                  color: t.textMuted,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  padding: 4,
                }}
              >
                <SolarIcon name="close" size={16} color="currentColor" aria-hidden />
              </button>
            ) : null}
            <button
              type="submit"
              disabled={hubSearching}
              style={{
                height: 32,
                padding: '0 14px',
                borderRadius: 999,
                border: 'none',
                backgroundColor: t.textPrimary,
                color: t.canvas,
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
                flexShrink: 0,
              }}
            >
              {hubSearching ? 'Searching…' : 'Search'}
            </button>
          </form>

          {hubSearchError ? (
            <p style={{ margin: '10px 4px 0', color: t.textSecondary, fontSize: 13 }}>
              {hubSearchError}
            </p>
          ) : null}

          {hubHasSearched && !hubSearching && !hubSearchError && hubResults.length === 0 ? (
            <p style={{ margin: '12px 4px 0', color: t.textMuted, fontSize: 13.5 }}>
              No matching references found for &ldquo;{hubQuery.trim()}&rdquo;.
            </p>
          ) : null}

          {hubResults.length > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 12 }}>
              {hubResults.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => onNavigateRelative(item.route)}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'flex-start',
                    gap: 3,
                    padding: '12px 14px',
                    borderRadius: 10,
                    border: 'none',
                    backgroundColor: t.surface,
                    color: t.textPrimary,
                    textAlign: 'start',
                    cursor: 'pointer',
                  }}
                >
                  <span style={{ fontSize: 11, fontWeight: 600, color: t.textMuted }}>
                    {item.kind}
                  </span>
                  <span style={{ fontSize: 14, fontWeight: 600, color: t.textPrimary }}>
                    {item.title}
                  </span>
                  {item.snippet ? (
                    <span dir="auto" style={{ fontSize: 12.5, color: t.textSecondary, lineHeight: 1.45 }}>
                      {item.snippet}
                    </span>
                  ) : null}
                </button>
              ))}
            </div>
          ) : null}
        </section>

        {/* Realistic 6-Book Library Shelf (6×1 Desktop, 3×2 Tablet, 2×3 Mobile) */}
        <section
          aria-label={dict.tadabbur}
          data-testid="tadabbur-bookshelf"
          className="tadabbur-bookshelf-grid"
        >
          {books.map((book) => (
            <TadabburBookCover
              key={book.id}
              bookId={book.id}
              title={book.title}
              arabicSubtitle={book.arabicSubtitle}
              dir={dir}
              langCode={language}
              fontFamily={languageMeta.fontFamily}
              testId={book.testId}
              onClick={book.onPress}
            />
          ))}
        </section>

        {/* Unified 3-Tool Row (Sada + Salah Tools + Halal Scanner) — Open editorial, monochrome, zero boxes */}
        <section
          aria-label={`Sada, ${dict.salahTools} & ${dict.halalScanner}`}
          data-testid="tadabbur-utility-bar"
          className="tadabbur-utility-bar-v2"
        >
          {onOpenIdentify ? (
            <button
              type="button"
              data-testid="hub-identify-trigger"
              onClick={onOpenIdentify}
              className="tadabbur-utility-tile"
            >
              <span className="tadabbur-utility-icon">
                <SolarIcon name="soundwave" weight="LineDuotone" size={22} color="currentColor" aria-hidden />
              </span>
              <span className="tadabbur-utility-copy">
                <span className="tadabbur-utility-title">Sada</span>
                <span className="tadabbur-utility-sub">
                  Find playing Quran, Naat, or Bayan
                </span>
              </span>
              <SolarIcon name={isRtl ? 'chevron-left' : 'chevron-right'} weight="LineDuotone" size={16} color={t.textMuted} aria-hidden />
            </button>
          ) : null}

          <button
            type="button"
            data-testid="tadabbur-utility-salah"
            onClick={handleOpenSalahTools}
            className="tadabbur-utility-tile"
          >
            <span className="tadabbur-utility-icon">
              <SolarIcon name="clock" weight="LineDuotone" size={22} color="currentColor" aria-hidden />
            </span>
            <span className="tadabbur-utility-copy">
              <span className="tadabbur-utility-title">{dict.salahTools}</span>
              <span
                data-testid="tadabbur-salah-live-status"
                className={
                  salahSummary.hasLiveTime
                    ? 'tadabbur-utility-sub tadabbur-utility-live'
                    : 'tadabbur-utility-sub'
                }
              >
                {salahSummary.text}
              </span>
            </span>
            <SolarIcon name={isRtl ? 'chevron-left' : 'chevron-right'} weight="LineDuotone" size={16} color={t.textMuted} aria-hidden />
          </button>

          <button
            type="button"
            data-testid="tadabbur-utility-halal-scanner"
            onClick={() => onNavigateRelative('/halal-scanner')}
            className="tadabbur-utility-tile"
          >
            <span className="tadabbur-utility-icon">
              <SolarIcon name="barcode" weight="LineDuotone" size={22} color="currentColor" aria-hidden />
            </span>
            <span className="tadabbur-utility-copy">
              <span className="tadabbur-utility-title">{dict.halalScanner}</span>
              <span className="tadabbur-utility-sub">
                {dict.halalScannerSubtitle}
              </span>
            </span>
            <SolarIcon name={isRtl ? 'chevron-left' : 'chevron-right'} weight="LineDuotone" size={16} color={t.textMuted} aria-hidden />
          </button>
        </section>
      </div>

      {/* 13-Language Switcher Modal */}
      <TadabburLanguageModal
        open={langModalOpen}
        theme={theme}
        onClose={() => setLangModalOpen(false)}
      />
    </div>
  );
};

export default TadabburHubScreen;
