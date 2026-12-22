/**
 * Taffarus Tadabbur — Classical Ibadah Guide & Du'a Reader Screen (Audit #6)
 *
 *  - Hydrates Manzil (33 Quranic verses), Ayat-ul-Kursi (`2:255`), and Ayat-e-Kareema (`21:87`)
 *    live from the verified 114-Surah `quran-kanzuliman-all.json` bundle (offline cached)
 *  - ZERO placeholder strings (`"resolved live from Mushaf..."`), ZERO tofu glyphs
 *  - Font-scaling reflow + safe internal scroll lane (Step 4 never clips at max `+` zoom)
 *  - Urdu Nastaleeq priority (`MASAIL_URDU_FONT` first, `fontStyle: 'normal'`, `lineHeight: 2.4`)
 *  - Strict `dir="ltr"` + `unicodeBidi: 'isolate'` on English/Latin text inside RTL layouts
 *  - Interactive 1-tap Tasbeeh/Repeat counters (`0/3 -> 3/3 ✓`, reset icon, daily Fajr reset)
 *  - Bookmark (`VaultStore`), Share, Focus/Full-Screen (`Escape` + `F`), Language Dropdown
 *  - `Escape` closes Dua popover -> Section dropdown -> Full-Screen
 *  - Working `الترجمة` Translation toggle on worship guides + bidirectional `?page=N` URL sync
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, RotateCcw, Share2 } from 'lucide-react';
import { ENCORE } from '../../../constants/encoreTheme';
import { useTadabburLanguage } from '../../../context/TadabburLanguageContext';
import { vaultStore } from '../../../features/vault/VaultStore';
import { useVaultItem } from '../../../features/vault/useVault';
import {
  ClassicalBookShell,
  ClassicalBottomPaginationBar,
  ClassicalContextPopover,
  ClassicalPageTransition,
  ClassicalReaderTopBar,
  FullScreenExpandIcon,
  FullScreenReaderShell,
  OrnamentalBookFrame,
  useBookPageGestures,
  useDynamicReaderPagination,
  useReaderFontScale,
  useReaderTheme,
  type ClassicalReaderItem,
  type PageNavAction,
  type PaginatedReaderEntry,
  type PopoverAnchorRect,
  type ReaderToggleControl,
} from '../classical-engine';
import { MonochromeDropdown } from '../quran/MonochromeDropdown';
import { useLocalizedTadabburData } from '../localized/useLocalizedTadabburData';
import {
  isBooleanPref,
  useTadabburModulePreference,
} from '../localized/useTadabburModulePreference';
import { buildIbadahUnifiedSections } from '../phase5KnowledgeLogic';
import { MASAIL_URDU_FONT } from '../masail/masailScriptUtils';
import { saveUnifiedReadingPosition } from '../progress/unifiedReadingProgress';
import { buildCompleteGuideRecords } from './ClassicalIbadahIndexScreen';
import {
  getLocalFajrDayKey,
  incrementIbadahRepeatCount,
  isLatinScriptText,
  loadAllIbadahRepeatCounts,
  resetIbadahRepeatCount,
} from './ibadahCounters';
import {
  formatQuranPointerLabel,
  getCachedHydratedPassages,
  isPlaceholderQuranText,
  resolveDuaQuranPassages,
} from './ibadahMushafHydration';
import { useIbadahStore } from './state/useIbadahStore';
import type {
  DuaCategoryId,
  DuaItem,
  GuideStep,
  HydratedQuranPassage,
} from './types/ibadah.types';

export interface ClassicalIbadahReaderScreenProps {
  sectionType: 'guide' | 'dua_category';
  sectionId: string;
  focusItemId?: string;
  onBackToIndex: () => void;
  onSelectSection: (sectionType: 'guide' | 'dua_category', sectionId: string) => void;
}

type IbadahReaderUnit =
  | { kind: 'guide_step'; step: GuideStep }
  | { kind: 'dua_item'; dua: DuaItem; index: number };

interface DuaPopoverState {
  anchorRect: PopoverAnchorRect;
  title: string;
  arabic: string;
  transliteration?: string;
  translation: string;
  citation?: string;
}

const QURAN_MUSHAF_FONT =
  "'KFGQPC Uthmanic Script HAFS', 'Amiri Quran', 'Scheherazade New', 'Noto Naskh Arabic', serif";
const UI_CHROME_FONT =
  "'Inter', 'Noto Nastaliq Urdu', 'Noto Naskh Arabic', system-ui, sans-serif";

const IBADAH_LANG_OPTIONS = [
  { value: 'en', label: 'English', lang: 'en' },
  { value: 'ur', label: 'اردو', lang: 'ur' },
  { value: 'ar', label: 'العربية', lang: 'ar' },
] as const;

export const IBADAH_SHOW_TRANSLATION_KEY = 'ibadah_show_translation';

function readInitialUrlPage(): number {
  if (typeof window === 'undefined') return 1;
  try {
    const raw = Number.parseInt(new URLSearchParams(window.location.search).get('page') || '', 10);
    return Number.isFinite(raw) && raw >= 1 ? raw : 1;
  } catch {
    return 1;
  }
}

function syncUrlPageParam(page: number): void {
  if (typeof window === 'undefined' || !window.history?.replaceState) return;
  try {
    const url = new URL(window.location.href);
    if (page > 1) url.searchParams.set('page', String(page));
    else url.searchParams.delete('page');
    const next = `${url.pathname}${url.search}${url.hash}`;
    const curr = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (next !== curr) {
      window.history.replaceState(null, '', next);
    }
  } catch {
    // ignore restricted history environments
  }
}

export const ClassicalIbadahReaderScreen: React.FC<ClassicalIbadahReaderScreenProps> = ({
  sectionType: initialSectionType,
  sectionId: initialSectionId,
  focusItemId,
  onBackToIndex,
  onSelectSection,
}) => {
  const { language, dir, isRtl, dict, formatNumber, selectLanguage } = useTadabburLanguage();
  const { theme: paperTheme, setTheme: setPaperTheme } = useReaderTheme();
  const fontScale = useReaderFontScale();
  const localized = useLocalizedTadabburData('ibadah', language);
  const ibadah = useIbadahStore();

  const [showTranslation, setShowTranslation] = useTadabburModulePreference<boolean>(
    IBADAH_SHOW_TRANSLATION_KEY,
    true,
    isBooleanPref
  );
  const [sectionType, setSectionType] = useState<'guide' | 'dua_category'>(initialSectionType);
  const [sectionId, setSectionId] = useState<string>(initialSectionId);
  const [menuOpen, setMenuOpen] = useState<boolean>(false);
  const [isFullScreen, setIsFullScreen] = useState<boolean>(false);
  const [turnDirection, setTurnDirection] = useState<PageNavAction>('next');
  const [popover, setPopover] = useState<DuaPopoverState | null>(null);
  const [copiedFlag, setCopiedFlag] = useState<boolean>(false);
  const [repeatCounts, setRepeatCounts] = useState<Record<string, number>>(() =>
    loadAllIbadahRepeatCounts()
  );
  const [hydratedByDuaId, setHydratedByDuaId] = useState<Record<string, HydratedQuranPassage[]>>({});
  const [hydrationErrors, setHydrationErrors] = useState<Record<string, boolean>>({});
  const menuRef = useRef<HTMLDivElement | null>(null);
  const initialPageRef = useRef<number>(readInitialUrlPage());
  const appliedInitialPageRef = useRef<boolean>(false);
  const prevSectionKeyRef = useRef<string>(`${initialSectionType}:${initialSectionId}`);

  const vaultEntityId = `${sectionType}:${sectionId}`;
  const { saved: isSectionBookmarked } = useVaultItem('dua', vaultEntityId, 'bookmark');

  useEffect(() => {
    const nextKey = `${initialSectionType}:${initialSectionId}`;
    if (prevSectionKeyRef.current !== nextKey) {
      prevSectionKeyRef.current = nextKey;
      appliedInitialPageRef.current = false;
      initialPageRef.current = 1;
    }
    setSectionType(initialSectionType);
    setSectionId(initialSectionId);
  }, [initialSectionType, initialSectionId]);

  useEffect(() => {
    setRepeatCounts(loadAllIbadahRepeatCounts(getLocalFajrDayKey()));
  }, [sectionId]);

  // Unified Escape / F keyboard handling: Popover -> Dropdown -> Full-Screen
  useEffect(() => {
    const onDocClick = (ev: MouseEvent) => {
      if (menuOpen && menuRef.current && !menuRef.current.contains(ev.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      const target = ev.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      if (ev.key === 'Escape') {
        if (popover) {
          ev.stopPropagation();
          setPopover(null);
          return;
        }
        if (menuOpen) {
          ev.stopPropagation();
          setMenuOpen(false);
          return;
        }
        if (isFullScreen) {
          ev.stopPropagation();
          setIsFullScreen(false);
          return;
        }
      }
      if (!inInput && (ev.key === 'f' || ev.key === 'F') && !ev.metaKey && !ev.ctrlKey && !ev.altKey) {
        setIsFullScreen((prev) => !prev);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [popover, menuOpen, isFullScreen]);

  const guides = useMemo(
    () => buildCompleteGuideRecords(ibadah.pack.guides),
    [ibadah.pack.guides]
  );
  const duas = ibadah.pack.duas;

  const activeCategoryDuas = useMemo(() => {
    if (sectionType !== 'dua_category') return [];
    const catDuas = duas.filter((d) => d.categoryId === sectionId);
    return catDuas.length > 0 ? catDuas : duas.slice(0, 8);
  }, [sectionType, sectionId, duas]);

  // Hydrate all Quran-pointer Duas (Manzil 33 verses, Ayat-ul-Kursi 2:255, Ayat-e-Kareema 21:87)
  useEffect(() => {
    if (sectionType !== 'dua_category') return;
    let active = true;
    const pointerDuas = activeCategoryDuas.filter(
      (d) => d.quranPointers && d.quranPointers.length > 0
    );
    if (pointerDuas.length === 0) return;

    // Seed synchronously from offline cache first (zero spinner on revisits)
    const cachedSeed: Record<string, HydratedQuranPassage[]> = {};
    for (const dua of pointerDuas) {
      const hit = getCachedHydratedPassages(dua.id);
      if (hit && hit.length > 0) cachedSeed[dua.id] = hit;
    }
    if (Object.keys(cachedSeed).length > 0) {
      setHydratedByDuaId((prev) => ({ ...prev, ...cachedSeed }));
    }

    for (const dua of pointerDuas) {
      if (cachedSeed[dua.id] && cachedSeed[dua.id].length === dua.quranPointers!.length) {
        continue;
      }
      resolveDuaQuranPassages(dua)
        .then((passages) => {
          if (!active) return;
          setHydratedByDuaId((prev) => ({ ...prev, [dua.id]: passages }));
          setHydrationErrors((prev) => ({ ...prev, [dua.id]: false }));
        })
        .catch(() => {
          if (!active) return;
          setHydrationErrors((prev) => ({ ...prev, [dua.id]: true }));
        });
    }

    return () => {
      active = false;
    };
  }, [sectionType, activeCategoryDuas]);

  const allSections = useMemo(
    () =>
      buildIbadahUnifiedSections(
        guides,
        duas,
        language,
        { guidesLabel: dict.guides, duasLabel: dict.duas },
        localized.pack
      ),
    [guides, duas, language, dict.guides, dict.duas, localized.pack]
  );

  const activeTitle = useMemo(() => {
    if (sectionType === 'guide') {
      const found = guides.find((g) => g.id === sectionId) ?? guides[0];
      return found ? localized.resolveIbadahGuide(found) : dict.ibadah;
    }
    return localized.resolveIbadahDuaCategory(sectionId as DuaCategoryId);
  }, [sectionType, sectionId, guides, localized, dict.ibadah]);

  const readerItems = useMemo<ClassicalReaderItem<IbadahReaderUnit>[]>(() => {
    if (sectionType === 'guide') {
      const guide = guides.find((g) => g.id === sectionId) ?? guides[0];
      if (!guide) return [];
      const firstVariantKey = Object.keys(guide.variants || {})[0];
      const steps = firstVariantKey ? guide.variants[firstVariantKey]?.steps ?? [] : [];
      return steps.map((step) => ({
        anchorId: `ibadah-step:${guide.id}:${step.stepNo}`,
        splittableText: step.arabic || step.instruction.en,
        splittableTranslation:
          language === 'ur' ? step.instruction.ur : step.instruction.en,
        data: { kind: 'guide_step', step },
      }));
    }

    return activeCategoryDuas.map((dua, idx) => {
      const resolved = localized.resolveIbadahDua(dua);
      const hydrated = hydratedByDuaId[dua.id];
      const hasPointers = Boolean(dua.quranPointers && dua.quranPointers.length > 0);
      const arabicText =
        hasPointers && hydrated
          ? hydrated.map((p) => p.combinedArabic).join(' ')
          : dua.arabic || '';
      const transText =
        hasPointers && hydrated
          ? hydrated.map((p) => (language === 'ur' ? p.combinedUr : p.combinedEn)).join(' ')
          : isPlaceholderQuranText(resolved.translation)
            ? ''
            : resolved.translation;
      return {
        anchorId: `ibadah-dua:${dua.id}`,
        splittableText: arabicText || dua.id,
        splittableTranslation: transText,
        data: { kind: 'dua_item', dua, index: idx + 1 },
      };
    });
  }, [sectionType, sectionId, guides, activeCategoryDuas, hydratedByDuaId, language, localized]);

  const openDuaPopover = useCallback(
    (
      ev: React.MouseEvent<HTMLElement>,
      payload: Omit<DuaPopoverState, 'anchorRect'>
    ) => {
      const rect = ev.currentTarget.getBoundingClientRect();
      setCopiedFlag(false);
      setPopover({
        anchorRect: {
          left: rect.left,
          top: rect.top,
          right: rect.right,
          bottom: rect.bottom,
          width: rect.width,
          height: rect.height,
        },
        ...payload,
      });
    },
    []
  );

  const handleRepeatIncrement = useCallback((duaId: string, target: number) => {
    const next = incrementIbadahRepeatCount(duaId, target);
    setRepeatCounts({ ...next });
  }, []);

  const handleRepeatReset = useCallback((duaId: string) => {
    const next = resetIbadahRepeatCount(duaId);
    setRepeatCounts({ ...next });
  }, []);

  const renderReaderUnit = useCallback(
    (entry: PaginatedReaderEntry<IbadahReaderUnit>) => {
      const unit = entry.item.data;

      if (unit.kind === 'guide_step') {
        const { step } = unit;
        const headingText = language === 'ur' ? step.heading.ur : step.heading.en;
        const instructionText =
          language === 'ur' ? step.instruction.ur : step.instruction.en;
        const stepTranslation = step.translation
          ? language === 'ur'
            ? step.translation.ur
            : step.translation.en
          : '';
        const altTranslation =
          stepTranslation && stepTranslation !== instructionText
            ? stepTranslation
            : language === 'ar'
              ? step.instruction.en
              : '';
        const rulingLabel = localized.resolveIbadahStepRuling(step.rulingType);
        const headingIsLatin = isLatinScriptText(headingText);
        const instrIsLatin = isLatinScriptText(instructionText);

        return (
          <article
            data-testid={`ibadah-step-block-${step.stepNo}`}
            style={{
              paddingBottom: 16,
              marginBottom: 16,
              borderBottom: '1px solid var(--paper-border-secondary)',
            }}
          >
            <header
              style={{
                display: 'flex',
                alignItems: 'baseline',
                justifyContent: 'space-between',
                gap: 8,
                marginBottom: 8,
                flexWrap: 'wrap',
              }}
            >
              <h2
                dir={isRtl && headingIsLatin ? 'ltr' : undefined}
                style={{
                  margin: 0,
                  fontSize: Math.max(16, Math.round(fontScale.metrics.translationPx * 1.06)),
                  fontWeight: language === 'ur' ? 400 : 600,
                  color: 'var(--paper-ink)',
                  fontFamily: language === 'ur' ? MASAIL_URDU_FONT : UI_CHROME_FONT,
                  fontStyle: 'normal',
                  letterSpacing: language === 'ur' ? 0 : undefined,
                  lineHeight: language === 'ur' ? 2.35 : 1.4,
                  unicodeBidi: isRtl && headingIsLatin ? 'isolate' : undefined,
                }}
              >
                <span
                  style={{
                    color: 'var(--paper-accent)',
                    marginInlineEnd: 8,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {formatNumber(step.stepNo)}.
                </span>
                {headingText}
              </h2>
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 600,
                  color: 'var(--paper-accent)',
                  border: '1px solid var(--paper-border-secondary)',
                  backgroundColor: 'var(--paper-surface)',
                  padding: '2px 8px',
                  borderRadius: 4,
                  flexShrink: 0,
                  fontFamily: UI_CHROME_FONT,
                }}
              >
                {rulingLabel}
              </span>
            </header>

            {showTranslation ? (
              <p
                data-testid={`ibadah-step-translation-${step.stepNo}`}
                dir={isRtl && instrIsLatin ? 'ltr' : undefined}
                lang={language === 'ur' ? 'ur' : 'en'}
                style={{
                  margin: '0 0 8px 0',
                  fontSize: fontScale.metrics.translationPx,
                  lineHeight: language === 'ur' ? 2.45 : fontScale.metrics.translationLineHeight,
                  fontFamily: language === 'ur' ? MASAIL_URDU_FONT : UI_CHROME_FONT,
                  fontWeight: 400,
                  fontStyle: 'normal',
                  letterSpacing: language === 'ur' ? 0 : undefined,
                  color: 'var(--paper-ink)',
                  unicodeBidi: isRtl && instrIsLatin ? 'isolate' : undefined,
                }}
              >
                {instructionText}
              </p>
            ) : null}

            {step.arabic ? (
              <button
                type="button"
                data-testid={`ibadah-dua-trigger-step-${step.stepNo}`}
                onClick={(ev) =>
                  openDuaPopover(ev, {
                    title: headingText,
                    arabic: step.arabic || '',
                    transliteration: step.transliteration,
                    translation: stepTranslation || instructionText,
                  })
                }
                style={{
                  width: '100%',
                  display: 'block',
                  padding: '12px 14px',
                  borderRadius: 6,
                  border: '1px solid var(--paper-border-secondary)',
                  backgroundColor: 'var(--paper-surface)',
                  cursor: 'pointer',
                  textAlign: 'right',
                  fontFamily: QURAN_MUSHAF_FONT,
                  fontSize: fontScale.metrics.arabicPx,
                  lineHeight: fontScale.metrics.lineHeight,
                  color: 'var(--paper-ink)',
                }}
                dir="rtl"
                lang="ar"
              >
                {step.arabic}
              </button>
            ) : null}

            {showTranslation && altTranslation && altTranslation !== instructionText ? (
              <p
                dir={isRtl && isLatinScriptText(altTranslation) ? 'ltr' : undefined}
                style={{
                  margin: '8px 0 0 0',
                  fontSize: Math.max(13, fontScale.metrics.translationPx - 0.5),
                  lineHeight: language === 'ur' ? 2.4 : 1.6,
                  fontFamily: language === 'ur' ? MASAIL_URDU_FONT : UI_CHROME_FONT,
                  fontStyle: 'normal',
                  color: 'var(--paper-ink-muted)',
                  unicodeBidi: isRtl && isLatinScriptText(altTranslation) ? 'isolate' : undefined,
                }}
              >
                {altTranslation}
              </p>
            ) : null}
          </article>
        );
      }

      // Du'a item (supports both direct prophetic duas AND live-resolved Quran pointers)
      const { dua, index } = unit;
      const resolved = localized.resolveIbadahDua(dua);
      const hasPointers = Boolean(dua.quranPointers && dua.quranPointers.length > 0);
      const hydratedPassages = hydratedByDuaId[dua.id];
      const hasHydrationError = hydrationErrors[dua.id];
      const repeatTarget = dua.repetitions > 1 ? dua.repetitions : 0;
      const currentRepeat = repeatCounts[dua.id] ?? 0;
      const repeatDone = repeatTarget > 0 && currentRepeat >= repeatTarget;

      const displayArabic = hasPointers
        ? ''
        : entry.segmentCount > 1 && entry.segmentText !== undefined
          ? entry.segmentText
          : dua.arabic || '';
      const rawTranslation =
        entry.segmentCount > 1 && entry.segmentTranslation !== undefined
          ? entry.segmentTranslation
          : resolved.translation;
      const displayTranslation = isPlaceholderQuranText(rawTranslation) ? '' : rawTranslation;
      const titleIsLatin = isLatinScriptText(resolved.title);
      const transIsLatin = isLatinScriptText(displayTranslation);

      return (
        <article
          data-testid={`ibadah-dua-block-${dua.id}`}
          style={{
            paddingBottom: 16,
            marginBottom: 16,
            borderBottom: '1px solid var(--paper-border-secondary)',
          }}
        >
          {entry.segmentIndex === 0 ? (
            <header
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                marginBottom: 10,
                flexWrap: 'wrap',
              }}
            >
              <h2
                dir={isRtl && titleIsLatin ? 'ltr' : undefined}
                style={{
                  margin: 0,
                  fontSize: Math.max(15, Math.round(fontScale.metrics.translationPx * 1.04)),
                  fontWeight: language === 'ur' ? 400 : 600,
                  color: 'var(--paper-ink)',
                  fontFamily: language === 'ur' ? MASAIL_URDU_FONT : UI_CHROME_FONT,
                  fontStyle: 'normal',
                  letterSpacing: language === 'ur' ? 0 : undefined,
                  lineHeight: language === 'ur' ? 2.3 : 1.4,
                  unicodeBidi: isRtl && titleIsLatin ? 'isolate' : undefined,
                }}
              >
                <span
                  style={{
                    color: 'var(--paper-accent)',
                    marginInlineEnd: 8,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {formatNumber(index)}.
                </span>
                {resolved.title}
              </h2>

              {repeatTarget > 0 ? (
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                  <button
                    type="button"
                    data-testid={`ibadah-repeat-counter-${dua.id}`}
                    aria-label={`${currentRepeat} / ${repeatTarget}`}
                    onClick={() => handleRepeatIncrement(dua.id, repeatTarget)}
                    style={{
                      height: 30,
                      paddingInline: 10,
                      borderRadius: 6,
                      border: repeatDone
                        ? '1px solid var(--paper-accent)'
                        : '1px solid var(--paper-border-secondary)',
                      backgroundColor: repeatDone ? 'var(--paper-highlight)' : 'var(--paper-surface)',
                      color: repeatDone ? 'var(--paper-accent)' : 'var(--paper-ink)',
                      fontSize: 12,
                      fontWeight: 600,
                      fontVariantNumeric: 'tabular-nums',
                      cursor: 'pointer',
                      fontFamily: UI_CHROME_FONT,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {repeatDone ? <Check size={13} strokeWidth={2.4} /> : null}
                    <span>
                      {formatNumber(currentRepeat)} / {formatNumber(repeatTarget)}
                    </span>
                  </button>
                  {currentRepeat > 0 ? (
                    <button
                      type="button"
                      data-testid={`ibadah-repeat-reset-${dua.id}`}
                      aria-label="Reset counter"
                      onClick={() => handleRepeatReset(dua.id)}
                      style={{
                        width: 28,
                        height: 30,
                        padding: 0,
                        borderRadius: 6,
                        border: '1px solid var(--paper-border-secondary)',
                        backgroundColor: 'transparent',
                        color: 'var(--paper-ink-muted)',
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <RotateCcw size={13} />
                    </button>
                  ) : null}
                </div>
              ) : null}
            </header>
          ) : null}

          {hasPointers ? (
            hydratedPassages && hydratedPassages.length > 0 ? (
              <div
                data-testid={`ibadah-hydrated-passages-${dua.id}`}
                style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
              >
                {hydratedPassages.map((passage, pIdx) => {
                  const refLabel = formatQuranPointerLabel(passage.pointer, language);
                  const passageTrans =
                    language === 'ur' ? passage.combinedUr : passage.combinedEn;
                  return (
                    <div
                      key={`${dua.id}-p-${pIdx}`}
                      style={{
                        padding: '12px 14px',
                        borderRadius: 8,
                        border: '1px solid var(--paper-border-secondary)',
                        backgroundColor: 'var(--paper-surface)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 8,
                      }}
                    >
                      <div
                        style={{
                          fontSize: 12,
                          fontWeight: 600,
                          color: 'var(--paper-accent)',
                          fontVariantNumeric: 'tabular-nums',
                          fontFamily: language === 'ur' ? MASAIL_URDU_FONT : UI_CHROME_FONT,
                        }}
                      >
                        {refLabel}
                      </div>
                      <button
                        type="button"
                        data-testid={`ibadah-dua-trigger-${dua.id}-${pIdx}`}
                        onClick={(ev) =>
                          openDuaPopover(ev, {
                            title: refLabel,
                            arabic: passage.combinedArabic,
                            translation: passageTrans,
                            citation: refLabel,
                          })
                        }
                        dir="rtl"
                        lang="ar"
                        style={{
                          width: '100%',
                          padding: 0,
                          border: 'none',
                          backgroundColor: 'transparent',
                          cursor: 'pointer',
                          textAlign: 'right',
                          fontFamily: QURAN_MUSHAF_FONT,
                          fontSize: fontScale.metrics.arabicPx,
                          lineHeight: fontScale.metrics.lineHeight,
                          color: 'var(--paper-ink)',
                        }}
                      >
                        {passage.combinedArabic}
                      </button>
                      {showTranslation && passageTrans ? (
                        <p
                          dir={language === 'ur' ? 'rtl' : 'ltr'}
                          lang={language === 'ur' ? 'ur' : 'en'}
                          style={{
                            margin: 0,
                            fontSize: Math.max(13, fontScale.metrics.translationPx - 0.5),
                            lineHeight: language === 'ur' ? 2.45 : 1.65,
                            fontFamily: language === 'ur' ? MASAIL_URDU_FONT : UI_CHROME_FONT,
                            fontWeight: 400,
                            fontStyle: 'normal',
                            letterSpacing: language === 'ur' ? 0 : undefined,
                            color: 'var(--paper-ink-muted)',
                            unicodeBidi: 'isolate',
                          }}
                        >
                          {passageTrans}
                        </p>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div
                data-testid={`ibadah-hydrating-${dua.id}`}
                style={{
                  padding: '16px 14px',
                  borderRadius: 8,
                  border: '1px solid var(--paper-border-secondary)',
                  backgroundColor: 'var(--paper-surface)',
                  fontSize: 13,
                  color: 'var(--paper-ink-muted)',
                }}
              >
                {hasHydrationError ? 'Offline — retry online' : 'Loading verses…'}
              </div>
            )
          ) : null}

          {displayArabic ? (
            <button
              type="button"
              data-testid={`ibadah-dua-trigger-${dua.id}`}
              aria-label={resolved.title}
              onClick={(ev) =>
                openDuaPopover(ev, {
                  title: resolved.title,
                  arabic: dua.arabic || '',
                  transliteration: dua.transliteration,
                  translation: displayTranslation,
                  citation: `${dua.citation.sourceBook}${dua.citation.referenceDetail ? ` · ${dua.citation.referenceDetail}` : ''}`,
                })
              }
              dir="rtl"
              lang="ar"
              style={{
                width: '100%',
                display: 'block',
                padding: '12px 12px',
                borderRadius: 6,
                border: '1px solid var(--paper-border-secondary)',
                backgroundColor: 'var(--paper-surface)',
                cursor: 'pointer',
                textAlign: 'right',
                fontFamily: QURAN_MUSHAF_FONT,
                fontSize: fontScale.metrics.arabicPx,
                lineHeight: fontScale.metrics.lineHeight,
                color: 'var(--paper-ink)',
              }}
            >
              {displayArabic}
            </button>
          ) : null}

          {!hasPointers && showTranslation && displayTranslation ? (
            <div data-testid={`ibadah-dua-translation-${dua.id}`} style={{ marginTop: 8 }}>
              <p
                dir={isRtl && transIsLatin ? 'ltr' : undefined}
                lang={language === 'ur' ? 'ur' : transIsLatin ? 'en' : language}
                style={{
                  margin: 0,
                  fontSize: fontScale.metrics.translationPx,
                  lineHeight: language === 'ur' ? 2.45 : fontScale.metrics.translationLineHeight,
                  fontFamily: language === 'ur' ? MASAIL_URDU_FONT : UI_CHROME_FONT,
                  fontWeight: 400,
                  fontStyle: 'normal',
                  letterSpacing: language === 'ur' ? 0 : undefined,
                  color: 'var(--paper-ink)',
                  unicodeBidi: isRtl && transIsLatin ? 'isolate' : undefined,
                }}
              >
                {displayTranslation}
              </p>
            </div>
          ) : null}

          {entry.segmentIndex === entry.segmentCount - 1 && dua.citation.sourceBook ? (
            <div
              dir={isRtl && isLatinScriptText(dua.citation.sourceBook) ? 'ltr' : undefined}
              style={{
                marginTop: 6,
                fontSize: 11,
                color: 'var(--paper-ink-muted)',
                fontFamily: UI_CHROME_FONT,
                unicodeBidi: isRtl && isLatinScriptText(dua.citation.sourceBook) ? 'isolate' : undefined,
              }}
            >
              {dua.citation.sourceBook}
            </div>
          ) : null}
        </article>
      );
    },
    [
      language,
      isRtl,
      localized,
      fontScale.metrics,
      formatNumber,
      openDuaPopover,
      showTranslation,
      hydratedByDuaId,
      hydrationErrors,
      repeatCounts,
      handleRepeatIncrement,
      handleRepeatReset,
    ]
  );

  const isScrollablePointersView =
    sectionType === 'dua_category' && sectionId === 'manzil_ruqyah';

  const pagination = useDynamicReaderPagination<IbadahReaderUnit>({
    items: readerItems,
    renderItem: renderReaderUnit,
    layoutKey: `ibadah::${sectionType}::${sectionId}::${language}::${fontScale.step}::${fontScale.metrics.translationPx}::${showTranslation}::${Object.keys(hydratedByDuaId).length}`,
    initialAnchorId: focusItemId ? `ibadah-dua:${focusItemId}` : undefined,
  });

  // Restore ?page=N on initial load once pagination finishes measuring
  useEffect(() => {
    if (appliedInitialPageRef.current || isScrollablePointersView) return;
    if (pagination.totalPages >= initialPageRef.current && initialPageRef.current > 1) {
      appliedInitialPageRef.current = true;
      pagination.goToPage(initialPageRef.current);
    } else if (pagination.totalPages >= 1 && !pagination.isMeasuring) {
      appliedInitialPageRef.current = true;
    }
  }, [pagination, isScrollablePointersView]);

  // Bidirectional ?page=N URL sync
  useEffect(() => {
    if (isScrollablePointersView) return;
    syncUrlPageParam(pagination.currentPage);
  }, [pagination.currentPage, isScrollablePointersView]);

  // Silent Continue Reading sync (stores canonical `sectionType:sectionId` itemId)
  useEffect(() => {
    const route = `/tadabbur/ibadah/${sectionType === 'guide' ? 'guide' : 'dua'}/${encodeURIComponent(sectionId)}`;
    saveUnifiedReadingPosition({
      module: 'ibadah',
      title: activeTitle,
      subtitle: `${dict.page} ${formatNumber(pagination.currentPage)}`,
      route,
      pageNumber: pagination.currentPage,
      itemId: `${sectionType}:${sectionId}`,
    });
  }, [sectionType, sectionId, activeTitle, pagination.currentPage, dict.page, formatNumber]);

  const handleToggleBookmark = useCallback(() => {
    vaultStore.toggleVaultItem('dua', vaultEntityId, 'bookmark', {
      title: activeTitle,
      subtitle: sectionType === 'guide' ? dict.guides : dict.duas,
      deep_link: `/tadabbur/ibadah/${sectionType === 'guide' ? 'guide' : 'dua'}/${encodeURIComponent(sectionId)}`,
    });
  }, [vaultEntityId, activeTitle, sectionType, sectionId, dict.guides, dict.duas]);

  const handleShare = useCallback(async () => {
    const url =
      typeof window !== 'undefined'
        ? `${window.location.origin}/tadabbur/ibadah/${sectionType === 'guide' ? 'guide' : 'dua'}/${encodeURIComponent(sectionId)}`
        : `/tadabbur/ibadah/${sectionType === 'guide' ? 'guide' : 'dua'}/${encodeURIComponent(sectionId)}`;
    try {
      if (typeof navigator !== 'undefined' && navigator.share) {
        await navigator.share({ title: activeTitle, url });
        return;
      }
    } catch {
      // user cancelled or unavailable
    }
    navigator.clipboard?.writeText(url).catch(() => {});
  }, [sectionType, sectionId, activeTitle]);

  const toggles = useMemo<ReaderToggleControl[]>(
    () => [
      {
        id: 'translation',
        label: dict.translation,
        active: showTranslation,
        onToggle: () => setShowTranslation((prev) => !prev),
        testId: 'ibadah-reader-translation-toggle',
      },
      {
        id: 'bookmark',
        label: dict.bookmark,
        active: isSectionBookmarked,
        onToggle: handleToggleBookmark,
        testId: 'ibadah-reader-bookmark-btn',
      },
      {
        id: 'share',
        label: 'Share',
        icon: <Share2 size={14} strokeWidth={1.8} />,
        active: false,
        onToggle: () => {
          void handleShare();
        },
        testId: 'ibadah-reader-share-btn',
      },
      {
        id: 'fullscreen',
        label: 'Focus',
        icon: <FullScreenExpandIcon />,
        active: isFullScreen,
        onToggle: () => setIsFullScreen((v) => !v),
        testId: 'ibadah-reader-fullscreen-btn',
      },
    ],
    [
      dict.translation,
      dict.bookmark,
      showTranslation,
      setShowTranslation,
      isSectionBookmarked,
      handleToggleBookmark,
      handleShare,
      isFullScreen,
    ]
  );

  const handleNextPage = useCallback(() => {
    setPopover(null);
    setTurnDirection('next');
    pagination.nextPage();
  }, [pagination]);

  const handlePrevPage = useCallback(() => {
    setPopover(null);
    setTurnDirection('prev');
    pagination.prevPage();
  }, [pagination]);

  const handleJumpPage = useCallback(
    (p: number) => {
      setPopover(null);
      setTurnDirection(p >= pagination.currentPage ? 'next' : 'prev');
      pagination.goToPage(p);
    },
    [pagination]
  );

  const gestures = useBookPageGestures({
    readingDirection: dir,
    onPrevPage: handlePrevPage,
    onNextPage: handleNextPage,
  });

  const sectionSelector = (
    <div ref={menuRef} style={{ position: 'relative', maxWidth: '100%' }}>
      <button
        type="button"
        data-testid="ibadah-section-dropdown-trigger"
        aria-haspopup="listbox"
        aria-expanded={menuOpen}
        onClick={() => setMenuOpen((v) => !v)}
        style={{
          height: 36,
          maxWidth: '100%',
          paddingInline: 12,
          borderRadius: 6,
          border: menuOpen
            ? '1px solid var(--paper-accent)'
            : '1px solid var(--paper-border-secondary)',
          backgroundColor: 'var(--paper-surface)',
          color: 'var(--paper-ink)',
          fontSize: 13,
          fontWeight: 600,
          fontFamily: UI_CHROME_FONT,
          cursor: 'pointer',
          display: 'inline-flex',
          alignItems: 'center',
          gap: 8,
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
        }}
      >
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{activeTitle}</span>
        <span aria-hidden="true" style={{ fontSize: 11, opacity: 0.75, flexShrink: 0 }}>
          ▾
        </span>
      </button>

      {menuOpen ? (
        <div
          role="listbox"
          data-testid="ibadah-section-dropdown-menu"
          aria-label={dict.ibadah}
          style={{
            position: 'absolute',
            top: 'calc(100% + 8px)',
            ...(isRtl ? { right: 0 } : { left: 0 }),
            width: 290,
            maxWidth: 'min(290px, 85vw)',
            maxHeight: 360,
            overflowY: 'auto',
            padding: 8,
            borderRadius: 8,
            backgroundColor: 'var(--paper-surface-elevated)',
            border: '1px solid var(--paper-border-primary)',
            boxShadow: ENCORE.shadowLg,
            zIndex: 90,
            display: 'flex',
            flexDirection: 'column',
            gap: 2,
          }}
        >
          {allSections.map((sec) => {
            const selected =
              sec.sectionType === sectionType && sec.sectionId === sectionId;
            return (
              <button
                key={sec.id}
                type="button"
                role="option"
                aria-selected={selected}
                onClick={() => {
                  setMenuOpen(false);
                  setSectionType(sec.sectionType);
                  setSectionId(sec.sectionId);
                  onSelectSection(sec.sectionType, sec.sectionId);
                }}
                style={{
                  width: '100%',
                  padding: '8px 12px',
                  borderRadius: 6,
                  border: selected
                    ? '1px solid var(--paper-accent)'
                    : '1px solid transparent',
                  backgroundColor: selected ? 'var(--paper-highlight)' : 'transparent',
                  color: selected ? 'var(--paper-accent)' : 'var(--paper-ink)',
                  fontSize: 13,
                  fontWeight: selected ? 600 : 500,
                  cursor: 'pointer',
                  textAlign: 'start',
                  fontFamily: language === 'ur' ? MASAIL_URDU_FONT : UI_CHROME_FONT,
                  fontStyle: 'normal',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                }}
              >
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {sec.title}
                </span>
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );

  const langOptionValue = language === 'ur' || language === 'ar' ? language : 'en';

  const frameContent = isScrollablePointersView ? (
    <div
      data-testid="ibadah-reader-page-content"
      className="tquran-scroll-lane"
      dir={dir}
      style={{
        height: '100%',
        overflowY: 'auto',
        overflowX: 'hidden',
        paddingInlineEnd: 4,
      }}
    >
      {readerItems.map((item, idx) => (
        <React.Fragment key={item.anchorId}>
          {renderReaderUnit({
            item,
            segmentIndex: 0,
            segmentCount: 1,
            instanceKey: `${item.anchorId}-${idx}`,
          })}
        </React.Fragment>
      ))}
    </div>
  ) : (
    <>
      {pagination.measureHost}
      <ClassicalPageTransition
        pageKey={`ibadah-pg-${sectionType}-${sectionId}-${pagination.currentPage}`}
        readingDirection={dir}
        turnDirection={turnDirection}
      >
        <div
          data-testid="ibadah-reader-page-content"
          className="tquran-scroll-lane"
          style={{
            height: '100%',
            overflowY: 'auto',
            overflowX: 'hidden',
            paddingInlineEnd: 2,
          }}
        >
          {(pagination.currentPageData?.entries ?? []).map((entry) => (
            <React.Fragment key={entry.instanceKey}>
              {renderReaderUnit(entry)}
            </React.Fragment>
          ))}
        </div>
      </ClassicalPageTransition>
    </>
  );

  const popoverNode = (
    <ClassicalContextPopover
      open={Boolean(popover)}
      anchorRect={popover?.anchorRect ?? null}
      safeTopOffset={72}
      pageKey={`ibadah-pg-${sectionType}-${sectionId}-${pagination.currentPage}`}
      onClose={() => setPopover(null)}
      title={popover?.title}
      testId="ibadah-dua-popover"
    >
      {popover ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {popover.transliteration ? (
            <div>
              <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--paper-ink-muted)' }}>
                {dict.transliteration}
              </div>
              <div
                dir="ltr"
                style={{
                  fontSize: 13,
                  fontStyle: 'italic',
                  color: 'var(--paper-ink)',
                  unicodeBidi: 'isolate',
                }}
              >
                {popover.transliteration}
              </div>
            </div>
          ) : null}
          {popover.translation ? (
            <div>
              <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--paper-ink-muted)' }}>
                {dict.translation}
              </div>
              <div
                dir={isLatinScriptText(popover.translation) ? 'ltr' : dir}
                style={{
                  fontSize: 13,
                  lineHeight: language === 'ur' ? 2.35 : 1.55,
                  fontFamily: language === 'ur' ? MASAIL_URDU_FONT : UI_CHROME_FONT,
                  fontStyle: 'normal',
                  color: 'var(--paper-ink)',
                  unicodeBidi: 'isolate',
                }}
              >
                {popover.translation}
              </div>
            </div>
          ) : null}
          {popover.citation ? (
            <div
              dir={isLatinScriptText(popover.citation) ? 'ltr' : undefined}
              style={{ fontSize: 11, color: 'var(--paper-ink-muted)', unicodeBidi: 'isolate' }}
            >
              {dict.reference}: {popover.citation}
            </div>
          ) : null}
          <div style={{ display: 'flex', justifyContent: 'flex-end', paddingTop: 4 }}>
            <button
              type="button"
              data-testid="ibadah-dua-popover-copy"
              onClick={() => {
                const text = [popover.arabic, popover.transliteration, popover.translation]
                  .filter(Boolean)
                  .join('\n');
                navigator.clipboard?.writeText(text).catch(() => {});
                setCopiedFlag(true);
              }}
              style={{
                height: 28,
                paddingInline: 12,
                borderRadius: 6,
                border: '1px solid var(--paper-accent)',
                backgroundColor: 'var(--paper-highlight)',
                color: 'var(--paper-accent)',
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
                fontFamily: UI_CHROME_FONT,
              }}
            >
              {copiedFlag ? dict.copied : dict.copy}
            </button>
          </div>
        </div>
      ) : null}
    </ClassicalContextPopover>
  );

  if (isFullScreen) {
    return (
      <FullScreenReaderShell
        active={isFullScreen}
        onExit={() => setIsFullScreen(false)}
        title={activeTitle}
        readingDirection={dir}
        currentPage={isScrollablePointersView ? 1 : pagination.currentPage}
        totalPages={isScrollablePointersView ? 1 : pagination.totalPages}
        onPrevPage={handlePrevPage}
        onNextPage={handleNextPage}
        onGoToPage={handleJumpPage}
        paperTheme={paperTheme}
        onSelectPaperTheme={setPaperTheme}
        onDecreaseFont={fontScale.decrease}
        onIncreaseFont={fontScale.increase}
        canDecreaseFont={fontScale.canDecrease}
        canIncreaseFont={fontScale.canIncrease}
      >
        <div style={{ flex: 1, minHeight: 0, width: '100%', padding: '16px clamp(16px, 4vw, 48px)', boxSizing: 'border-box' }}>
          {frameContent}
        </div>
        {popoverNode}
      </FullScreenReaderShell>
    );
  }

  return (
    <ClassicalBookShell
      paperTheme={paperTheme}
      fontMetrics={fontScale.metrics}
      testId="classical-ibadah-reader"
      topBar={
        <ClassicalReaderTopBar
          onBack={onBackToIndex}
          backLabel={dict.back}
          sectionSelectorSlot={sectionSelector}
          toggles={toggles}
          endExtraSlot={
            <MonochromeDropdown
              ariaLabel="Ibadah language"
              testId="ibadah-reader-language-dropdown"
              value={langOptionValue}
              options={IBADAH_LANG_OPTIONS}
              maxWidth={108}
              align="end"
              onChange={(val) => {
                if (val === 'en' || val === 'ur' || val === 'ar') {
                  selectLanguage(val);
                }
              }}
            />
          }
          onDecreaseFont={fontScale.decrease}
          onIncreaseFont={fontScale.increase}
          canDecreaseFont={fontScale.canDecrease}
          canIncreaseFont={fontScale.canIncrease}
          paperTheme={paperTheme}
          onSelectPaperTheme={setPaperTheme}
        />
      }
      bottomBar={
        isScrollablePointersView ? null : (
          <ClassicalBottomPaginationBar
            currentPage={pagination.currentPage}
            totalPages={pagination.totalPages}
            readingDirection={dir}
            onPrevPage={handlePrevPage}
            onNextPage={handleNextPage}
            onGoToPage={handleJumpPage}
            testId="ibadah-reader-pagination"
          />
        )
      }
    >
      <OrnamentalBookFrame
        contentContainerRef={pagination.containerRef}
        canvasTouchHandlers={isScrollablePointersView ? undefined : gestures.touchHandlers}
        readingDirection={dir}
        testId="ibadah-reader-frame"
        headerStart={activeTitle}
        headerEnd=""
      >
        {frameContent}
      </OrnamentalBookFrame>
      {popoverNode}
    </ClassicalBookShell>
  );
};
