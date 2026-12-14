/**
 * Taffarus Tadabbur — Phase 2 Hub Screen
 *
 * Timeless, tactile 6-Book Library Shelf with:
 *   - One-Time 13-Language Onboarding Gate (shown once on first visit)
 *   - Clean Single-Row Header with subtle Language Switcher Pill (`اردو ▾` / `EN ▾`)
 *   - Conditional Continue Reading Silk Ribbon (`#348888` bookmark ribbon; omitted when empty)
 *   - Symmetrical 6-Book Shelf (3×2 desktop/tablet >=768px, 2×3 mobile <768px)
 *   - Dedicated 2-Slot Tactile Utility Bar beneath shelf:
 *       1. Salah Tools (live next-prayer name & countdown updating every minute)
 *       2. Halal Scanner (clean barcode scanner tile)
 */

import React, { useEffect, useMemo, useState } from 'react';
import { useTadabburLanguage } from '../../../context/TadabburLanguageContext';
import {
  computePrayerProgress,
  type FardPrayerId,
} from '../../salah/salahEngine';
import { toCalculationConfig, useSalahStore } from '../../salah/salahStore';
import { IdentifyTriggerButton } from '../identify/IdentifyQuranModal';
import {
  GlobeOutlineSvg,
  TadabburLanguageGate,
  TadabburLanguageModal,
} from '../components/TadabburLanguageSelector';
import { useUnifiedReadingProgress } from '../progress/useUnifiedReadingProgress';
import type { TadabburColorScheme } from '../tadabburState';
import { TadabburBookCover, type TadabburBookId } from './TadabburBookCover';

export interface TadabburHubScreenProps {
  theme: TadabburColorScheme;
  isEmbedded: boolean;
  onBackToExplore: () => void;
  onNavigateRelative: (relativePath: string) => void;
  onNavigateApp?: (path: string) => void;
  onOpenCompanionTools?: (initialTab?: 'salah' | 'tasbih' | 'hijri') => void;
  onToggleTheme: () => void;
  onOpenIdentify?: () => void;
}

const SANS_FONT = "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif";

function getHubTokens(theme: TadabburColorScheme) {
  if (theme === 'light') {
    return {
      canvas: '#FAF9F6',
      surface: '#FFFFFF',
      surfaceElevated: '#F4F1EA',
      surfaceHover: '#EFECE3',
      border: 'rgba(17, 24, 24, 0.10)',
      borderTeal: 'rgba(52, 136, 136, 0.30)',
      borderHover: 'rgba(52, 136, 136, 0.56)',
      heading: '#132020',
      textPrimary: '#1A2424',
      textSecondary: '#4E5D5D',
      textMuted: '#6D7A7A',
      teal: '#348888',
      tealSoft: 'rgba(52, 136, 136, 0.12)',
      tealText: '#236868',
      gold: '#9E7830',
    };
  }
  return {
    canvas: '#141416',
    surface: '#162424',
    surfaceElevated: '#1C2C2C',
    surfaceHover: '#1E3131',
    border: 'rgba(255, 255, 255, 0.08)',
    borderTeal: 'rgba(52, 136, 136, 0.32)',
    borderHover: 'rgba(52, 136, 136, 0.62)',
    heading: '#F2EFE9',
    textPrimary: '#E8E6E0',
    textSecondary: '#A8B8B8',
    textMuted: '#849696',
    teal: '#348888',
    tealSoft: 'rgba(52, 136, 136, 0.16)',
    tealText: '#8CCACA',
    gold: '#D6BC88',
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

function SalahCrescentArchSvg({ color }: { color: string }) {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={{ flexShrink: 0 }}
    >
      <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
      <path d="M17.5 4.5v2" />
      <path d="M16.5 5.5h2" />
    </svg>
  );
}

function HalalBarcodeSvg({ color }: { color: string }) {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={{ flexShrink: 0 }}
    >
      <path d="M3 7V5a2 2 0 0 1 2-2h2" />
      <path d="M17 3h2a2 2 0 0 1 2 2v2" />
      <path d="M21 17v2a2 2 0 0 1-2 2h-2" />
      <path d="M7 21H5a2 2 0 0 1-2-2v-2" />
      <path d="M8 7v10" />
      <path d="M12 7v10" />
      <path d="M16 7v10" />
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
  now: Date,
  formatNumber: (n: number | string) => string
): string {
  const diffMin = Math.max(
    1,
    Math.round((nextPrayerTime.getTime() - now.getTime()) / 60000)
  );
  const hours = Math.floor(diffMin / 60);
  const mins = diffMin % 60;
  if (hours > 0 && mins > 0) {
    return `${formatNumber(hours)}h ${formatNumber(mins)}m`;
  }
  if (hours > 0) {
    return `${formatNumber(hours)}h`;
  }
  return `${formatNumber(mins)}m`;
}

export const TadabburHubScreen: React.FC<TadabburHubScreenProps> = ({
  theme,
  isEmbedded,
  onBackToExplore,
  onNavigateRelative,
  onNavigateApp,
  onOpenCompanionTools,
  onToggleTheme,
  onOpenIdentify,
}) => {
  const {
    language,
    languageMeta,
    dir,
    isRtl,
    dict,
    hasSelectedLanguage,
    formatNumber,
  } = useTadabburLanguage();
  const { activePosition } = useUnifiedReadingProgress();
  const { state: salahState } = useSalahStore();

  const [langModalOpen, setLangModalOpen] = useState<boolean>(false);
  const [clockTick, setClockTick] = useState<number>(() => Date.now());

  // Update Salah Tools next-prayer countdown every minute
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const id = window.setInterval(() => {
      setClockTick(Date.now());
    }, 60_000);
    return () => window.clearInterval(id);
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
        now,
        formatNumber
      );
      return {
        hasLiveTime: true,
        text: `${localizedPrayer} · ${compactCountdown}`,
      };
    } catch {
      return {
        hasLiveTime: false,
        text: dict.setLocationForPrayerTimes,
      };
    }
  }, [salahState, clockTick, dict, formatNumber]);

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

  // First-Time One-Time Language Onboarding Gate
  if (!hasSelectedLanguage) {
    return (
      <div
        data-testid="tadabbur-hub-gate-shell"
        data-theme={theme}
        style={{
          flex: 1,
          minHeight: 0,
          width: '100%',
          backgroundColor: t.canvas,
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          fontFamily: SANS_FONT,
        }}
      >
        {isEmbedded ? (
          <div
            style={{
              padding: '14px clamp(16px, 4vw, 32px) 0',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'flex-start',
            }}
          >
            <button
              type="button"
              data-testid="tadabbur-hub-back-explore"
              aria-label={dict.home}
              onClick={onBackToExplore}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                height: 34,
                padding: '0 10px',
                borderRadius: 8,
                border: `1px solid ${t.border}`,
                background: 'transparent',
                color: t.textSecondary,
                fontSize: 13,
                fontWeight: 500,
                cursor: 'pointer',
              }}
            >
              <span aria-hidden="true">{isRtl ? '→' : '←'}</span>
              <span>{dict.home}</span>
            </button>
          </div>
        ) : null}
        <TadabburLanguageGate theme={theme} />
      </div>
    );
  }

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

  const formattedContinueSubtitle = activePosition
    ? formatNumber(
        activePosition.subtitle
          ? `${activePosition.title} · ${activePosition.subtitle}`
          : activePosition.title
      )
    : '';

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
          fontFamily: isRtl ? languageMeta.fontFamily : SANS_FONT,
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
          padding: 18px clamp(14px, 3.6vw, 32px) calc(28px + env(safe-area-inset-bottom, 0px));
          transition: background-color 180ms ease, color 180ms ease;
        }
        .tadabbur-hub-inner {
          width: 100%;
          max-width: 760px;
          margin: 0 auto;
          display: flex;
          flex-direction: column;
          gap: 18px;
          box-sizing: border-box;
        }
        .tadabbur-hub-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          min-height: 40px;
        }
        .tadabbur-hub-header-start {
          display: flex;
          align-items: center;
          gap: 10px;
          min-width: 0;
          flex: 1;
        }
        .tadabbur-hub-header-end {
          display: inline-flex;
          align-items: center;
          gap: 7px;
          flex-shrink: 0;
        }
        .tadabbur-hub-ctrl-btn {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          height: 34px;
          padding: 0 11px;
          border-radius: 8px;
          border: 1px solid var(--hub-border);
          background-color: var(--hub-surface);
          color: var(--hub-text-secondary);
          font-size: 12.5px;
          font-weight: 600;
          cursor: pointer;
          white-space: nowrap;
          flex-shrink: 0;
          transition: background-color 150ms ease, border-color 150ms ease, color 150ms ease;
        }
        .tadabbur-hub-ctrl-btn:hover {
          background-color: var(--hub-surface-hover);
          border-color: var(--hub-border-hover);
          color: var(--hub-heading);
        }
        .tadabbur-hub-lang-pill {
          border-color: var(--hub-border-teal);
          color: var(--hub-teal-text);
          background-color: var(--hub-teal-soft);
        }
        .tadabbur-hub-lang-pill:hover {
          border-color: var(--hub-teal);
          color: var(--hub-heading);
        }
        .tadabbur-hub-title {
          margin: 0;
          font-size: clamp(21px, 2.5vw, 26px);
          font-weight: 800;
          letter-spacing: -0.02em;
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

        /* Continue Reading Silk Ribbon */
        .tadabbur-continue-ribbon {
          width: 100%;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          padding: 12px 16px;
          border-radius: 10px;
          background-color: var(--hub-surface);
          border: 1px solid var(--hub-border-teal);
          border-inline-start: 4px solid var(--hub-teal);
          color: var(--hub-text-primary);
          cursor: pointer;
          text-align: start;
          box-sizing: border-box;
          transition: background-color 160ms ease, border-color 160ms ease, transform 180ms ease;
        }
        .tadabbur-continue-ribbon:hover {
          background-color: var(--hub-surface-hover);
          border-color: var(--hub-border-hover);
          border-inline-start-color: var(--hub-teal);
          transform: translateY(-1px);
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
          font-weight: 700;
          letter-spacing: 0.04em;
          text-transform: uppercase;
          color: var(--hub-teal-text);
          line-height: 1.3;
        }
        .tadabbur-continue-ribbon-detail {
          font-size: 13.5px;
          font-weight: 600;
          color: var(--hub-heading);
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
          line-height: 1.35;
        }

        /* Realistic 6-Book Shelf: Exact 3x2 desktop/tablet (>=768px), 2x3 mobile (<768px) */
        .tadabbur-bookshelf-grid {
          width: 100%;
          max-width: 610px;
          margin: 0 auto;
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 20px;
          align-items: start;
        }
        .tadabbur-book-btn {
          position: relative;
          display: block;
          width: 100%;
          padding: 0;
          margin: 0;
          border: none;
          background: transparent;
          cursor: pointer;
          text-align: center;
          transition: transform 200ms cubic-bezier(0.22, 1, 0.36, 1);
          -webkit-tap-highlight-color: transparent;
        }
        .tadabbur-book-btn:hover {
          transform: translateY(-4px);
        }
        .tadabbur-book-btn:active {
          transform: translateY(-1px);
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
          aspect-ratio: 3 / 4;
          box-shadow:
            0 14px 26px -8px rgba(0, 0, 0, 0.52),
            0 4px 10px -2px rgba(0, 0, 0, 0.34);
          transition: box-shadow 200ms ease;
          overflow: hidden;
        }
        .tadabbur-book-btn:hover .tadabbur-book-volume {
          box-shadow:
            0 20px 34px -8px rgba(0, 0, 0, 0.62),
            0 6px 14px -2px rgba(0, 0, 0, 0.38);
        }
        .tadabbur-book-pages {
          position: absolute;
          top: 3px;
          bottom: 3px;
          width: 5px;
          background:
            repeating-linear-gradient(
              180deg,
              #EAE2D2 0px,
              #EAE2D2 1px,
              #D5CBB8 1px,
              #D5CBB8 2px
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
          padding-bottom: clamp(18px, 2.8vw, 28px);
          padding-top: 8px;
          box-sizing: border-box;
          width: 100%;
        }
        .tadabbur-book-title {
          font-weight: 700;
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
          font-size: clamp(13px, 1.45vw, 14.5px);
          font-weight: 650;
          color: var(--hub-heading);
          line-height: 1.3;
          text-align: center;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }

        /* Dedicated 2-Slot Tactile Utility Bar (Salah Tools + Halal Scanner) */
        .tadabbur-utility-bar-v2 {
          width: 100%;
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          background-color: var(--hub-surface);
          border: 1px solid var(--hub-border-teal);
          border-radius: 12px;
          overflow: hidden;
          box-sizing: border-box;
        }
        .tadabbur-utility-tile {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          padding: 15px 18px;
          background: transparent;
          border: none;
          color: var(--hub-text-primary);
          cursor: pointer;
          text-align: start;
          min-width: 0;
          transition: background-color 150ms ease;
        }
        .tadabbur-utility-tile:hover {
          background-color: var(--hub-surface-hover);
        }
        .tadabbur-utility-tile + .tadabbur-utility-tile {
          border-inline-start: 1px solid var(--hub-border-teal);
        }
        .tadabbur-utility-tile-start {
          display: flex;
          align-items: center;
          gap: 12px;
          min-width: 0;
          flex: 1;
        }
        .tadabbur-utility-icon-box {
          width: 40px;
          height: 40px;
          border-radius: 9px;
          background-color: var(--hub-teal-soft);
          border: 1px solid var(--hub-border-teal);
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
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
          font-weight: 700;
          color: var(--hub-heading);
          line-height: 1.25;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .tadabbur-utility-sub {
          font-size: 12.5px;
          font-weight: 500;
          color: var(--hub-text-secondary);
          line-height: 1.35;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
          font-variant-numeric: tabular-nums;
        }
        .tadabbur-utility-live {
          color: var(--hub-teal-text);
          font-weight: 600;
        }

        @media (max-width: 1024px) and (min-width: 768px) {
          .tadabbur-bookshelf-grid {
            gap: 18px;
          }
        }

        @media (max-width: 767px) {
          .tadabbur-hub-root {
            padding: 14px 12px calc(24px + env(safe-area-inset-bottom, 0px));
          }
          .tadabbur-hub-inner {
            gap: 16px;
          }
          .tadabbur-bookshelf-grid {
            max-width: 100%;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 14px;
          }
          .tadabbur-book-plate {
            padding-bottom: 16px;
          }
          .tadabbur-hub-ctrl-btn {
            height: 32px;
            padding: 0 9px;
            font-size: 12px;
          }
          .tadabbur-mobile-hide-label {
            display: none;
          }
          .tadabbur-hub-title {
            font-size: 20px;
          }
        }

        @media (max-width: 639px) {
          .tadabbur-utility-bar-v2 {
            grid-template-columns: 1fr;
          }
          .tadabbur-utility-tile {
            padding: 13px 14px;
          }
          .tadabbur-utility-tile + .tadabbur-utility-tile {
            border-inline-start: none;
            border-top: 1px solid var(--hub-border-teal);
          }
        }
      `}</style>

      <div className="tadabbur-hub-inner">
        {/* Clean Single-Row Header */}
        <header className="tadabbur-hub-header">
          <div className="tadabbur-hub-header-start">
            {isEmbedded ? (
              <button
                type="button"
                data-testid="tadabbur-hub-back-explore"
                aria-label={dict.home}
                onClick={onBackToExplore}
                className="tadabbur-hub-ctrl-btn"
              >
                <span aria-hidden="true">{isRtl ? '→' : '←'}</span>
                <span className="tadabbur-mobile-hide-label">{dict.home}</span>
              </button>
            ) : null}
            <h1 className="tadabbur-hub-title">{dict.tadabbur}</h1>
          </div>

          <div className="tadabbur-hub-header-end">
            {onOpenIdentify ? (
              <IdentifyTriggerButton
                variant="hub"
                testId="hub-identify-trigger"
                onClick={onOpenIdentify}
              />
            ) : null}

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
              <span aria-hidden="true" style={{ fontSize: 10, opacity: 0.8 }}>
                ▾
              </span>
            </button>

            <button
              type="button"
              data-testid="tadabbur-theme-toggle"
              aria-label={theme === 'dark' ? dict.light : dict.dark}
              onClick={onToggleTheme}
              className="tadabbur-hub-ctrl-btn"
            >
              <span
                aria-hidden="true"
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: 99,
                  border: `1.5px solid ${t.textSecondary}`,
                  backgroundColor: theme === 'dark' ? 'transparent' : t.heading,
                }}
              />
              <span className="tadabbur-mobile-hide-label">
                {theme === 'dark' ? dict.light : dict.dark}
              </span>
            </button>
          </div>
        </header>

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
            <DirectionalChevronSvg color={t.tealText} isRtl={isRtl} />
          </button>
        ) : null}

        {/* Realistic 6-Book Library Shelf (3×2 Desktop/Tablet, 2×3 Mobile) */}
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

        {/* Dedicated 2-Slot Tactile Utility Bar (Salah Tools + Halal Scanner) */}
        <section
          aria-label={`${dict.salahTools} & ${dict.halalScanner}`}
          data-testid="tadabbur-utility-bar"
          className="tadabbur-utility-bar-v2"
        >
          <button
            type="button"
            data-testid="tadabbur-utility-salah"
            onClick={handleOpenSalahTools}
            className="tadabbur-utility-tile"
          >
            <span className="tadabbur-utility-tile-start">
              <span className="tadabbur-utility-icon-box">
                <SalahCrescentArchSvg color={t.tealText} />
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
            </span>
            <DirectionalChevronSvg color={t.textMuted} isRtl={isRtl} />
          </button>

          <button
            type="button"
            data-testid="tadabbur-utility-halal-scanner"
            onClick={() => onNavigateRelative('/halal-scanner')}
            className="tadabbur-utility-tile"
          >
            <span className="tadabbur-utility-tile-start">
              <span className="tadabbur-utility-icon-box">
                <HalalBarcodeSvg color={t.tealText} />
              </span>
              <span className="tadabbur-utility-copy">
                <span className="tadabbur-utility-title">{dict.halalScanner}</span>
                <span className="tadabbur-utility-sub">
                  {dict.halalScannerSubtitle}
                </span>
              </span>
            </span>
            <DirectionalChevronSvg color={t.textMuted} isRtl={isRtl} />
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
