/**
 * Taffarus Tadabbur — Classical Ibadah Guide & Du'a Reader Screen (Phase 5)
 *
 * Authentic printed-book Ibadah reader inside `ClassicalBookShell` + `OrnamentalBookFrame`:
 *  - Strict single-row `ClassicalReaderTopBar`:
 *      1. Back (to Ibadah Index)
 *      2. Section Dropdown (switch between all 17 Worship Guides & 9 Du'a Collections)
 *      3. `Translation` Toggle (persisted `localStorage` + Supabase `ibadah_show_translation`)
 *      4. `- A +` Font Size Pill + 3-dot Paper Theme Switcher
 *  - Crisp `dir="rtl"` Mushaf/Naskh Arabic Du'as with zero border clipping
 *  - Tapping ANY Du'a block opens `ClassicalContextPopover` with localized translation,
 *    transliteration, citation, and Copy action — active EVEN WHEN `Translation` is OFF
 *  - Silent Continue Reading sync (`saveUnifiedReadingPosition({ module: 'ibadah', ... })`)
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ENCORE } from '../../../constants/encoreTheme';
import { useTadabburLanguage } from '../../../context/TadabburLanguageContext';
import {
  ClassicalBookShell,
  ClassicalBottomPaginationBar,
  ClassicalContextPopover,
  ClassicalPageTransition,
  ClassicalReaderTopBar,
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
import { useLocalizedTadabburData } from '../localized/useLocalizedTadabburData';
import {
  isBooleanPref,
  useTadabburModulePreference,
} from '../localized/useTadabburModulePreference';
import { buildIbadahUnifiedSections } from '../phase5KnowledgeLogic';
import { buildCompleteGuideRecords } from './ClassicalIbadahIndexScreen';
import { useIbadahStore } from './state/useIbadahStore';
import type { DuaCategoryId, DuaItem, GuideStep } from './types/ibadah.types';
import { saveUnifiedReadingPosition } from '../progress/unifiedReadingProgress';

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

const ARABIC_MUSHAF_FONT = "'Amiri', 'Scheherazade New', 'Noto Naskh Arabic', serif";
export const IBADAH_SHOW_TRANSLATION_KEY = 'ibadah_show_translation';

export const ClassicalIbadahReaderScreen: React.FC<ClassicalIbadahReaderScreenProps> = ({
  sectionType: initialSectionType,
  sectionId: initialSectionId,
  focusItemId,
  onBackToIndex,
  onSelectSection,
}) => {
  const { language, dir, isRtl, dict, formatNumber } = useTadabburLanguage();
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
  const [turnDirection, setTurnDirection] = useState<PageNavAction>('next');
  const [popover, setPopover] = useState<DuaPopoverState | null>(null);
  const [copiedFlag, setCopiedFlag] = useState<boolean>(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setSectionType(initialSectionType);
    setSectionId(initialSectionId);
  }, [initialSectionType, initialSectionId]);

  useEffect(() => {
    if (!menuOpen) return;
    const onDocClick = (ev: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(ev.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [menuOpen]);

  const guides = useMemo(
    () => buildCompleteGuideRecords(ibadah.pack.guides),
    [ibadah.pack.guides]
  );
  const duas = ibadah.pack.duas;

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

    const catDuas = duas.filter((d) => d.categoryId === sectionId);
    const list = catDuas.length > 0 ? catDuas : duas.slice(0, 8);
    return list.map((dua, idx) => {
      const resolved = localized.resolveIbadahDua(dua);
      return {
        anchorId: `ibadah-dua:${dua.id}`,
        splittableText: dua.arabic || dua.transliteration,
        splittableTranslation: resolved.translation,
        data: { kind: 'dua_item', dua, index: idx + 1 },
      };
    });
  }, [sectionType, sectionId, guides, duas, language, localized]);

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
        const rulingLabel = localized.resolveIbadahStepRuling(step.rulingType);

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
              }}
            >
              <h2
                style={{
                  margin: 0,
                  fontSize: Math.max(16, Math.round(fontScale.metrics.translationPx * 1.06)),
                  fontWeight: 600,
                  color: 'var(--paper-ink)',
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
                }}
              >
                {rulingLabel}
              </span>
            </header>

            <p
              style={{
                margin: '0 0 8px 0',
                fontSize: fontScale.metrics.translationPx,
                lineHeight: fontScale.metrics.translationLineHeight,
                color: 'var(--paper-ink)',
                textAlign: 'justify',
              }}
            >
              {instructionText}
            </p>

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
                  padding: '12px 12px',
                  borderRadius: 6,
                  border: '1px solid var(--paper-border-secondary)',
                  backgroundColor: 'var(--paper-surface)',
                  cursor: 'pointer',
                  textAlign: 'right',
                  fontFamily: ARABIC_MUSHAF_FONT,
                  fontSize: fontScale.metrics.arabicPx,
                  lineHeight: fontScale.metrics.lineHeight,
                  color: 'var(--paper-ink)',
                }}
                dir="rtl"
              >
                {step.arabic}
              </button>
            ) : null}

            {showTranslation && stepTranslation ? (
              <p
                style={{
                  margin: '8px 0 0 0',
                  fontSize: Math.max(13, fontScale.metrics.translationPx - 0.5),
                  lineHeight: 1.6,
                  color: 'var(--paper-ink-muted)',
                }}
              >
                {stepTranslation}
              </p>
            ) : null}
          </article>
        );
      }

      // Du'a item
      const { dua, index } = unit;
      const resolved = localized.resolveIbadahDua(dua);
      const displayArabic =
        entry.segmentCount > 1 && entry.segmentText !== undefined
          ? entry.segmentText
          : dua.arabic || '';
      const displayTranslation =
        entry.segmentCount > 1 && entry.segmentTranslation !== undefined
          ? entry.segmentTranslation
          : resolved.translation;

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
                alignItems: 'baseline',
                justifyContent: 'space-between',
                gap: 8,
                marginBottom: 8,
              }}
            >
              <h2
                style={{
                  margin: 0,
                  fontSize: Math.max(14, Math.round(fontScale.metrics.translationPx * 1.04)),
                  fontWeight: 600,
                  color: 'var(--paper-ink)',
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
              {dua.repetitions > 1 ? (
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 600,
                    fontVariantNumeric: 'tabular-nums',
                    color: 'var(--paper-accent)',
                    border: '1px solid var(--paper-border-secondary)',
                    padding: '2px 8px',
                    borderRadius: 4,
                    flexShrink: 0,
                  }}
                >
                  ×{formatNumber(dua.repetitions)}
                </span>
              ) : null}
            </header>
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
                  translation: resolved.translation,
                  citation: `${dua.citation.sourceBook}${dua.citation.referenceDetail ? ` · ${dua.citation.referenceDetail}` : ''}`,
                })
              }
              dir="rtl"
              style={{
                width: '100%',
                display: 'block',
                padding: '12px 12px',
                borderRadius: 6,
                border: '1px solid var(--paper-border-secondary)',
                backgroundColor: 'var(--paper-surface)',
                cursor: 'pointer',
                textAlign: 'right',
                fontFamily: ARABIC_MUSHAF_FONT,
                fontSize: fontScale.metrics.arabicPx,
                lineHeight: fontScale.metrics.lineHeight,
                color: 'var(--paper-ink)',
              }}
            >
              {displayArabic}
            </button>
          ) : null}

          {showTranslation ? (
            <div data-testid={`ibadah-dua-translation-${dua.id}`} style={{ marginTop: 8 }}>
              {dua.transliteration && entry.segmentIndex === 0 ? (
                <div
                  style={{
                    fontSize: Math.max(12, fontScale.metrics.translationPx - 1.5),
                    color: 'var(--paper-ink-muted)',
                    fontStyle: 'italic',
                    marginBottom: 4,
                  }}
                >
                  {dua.transliteration}
                </div>
              ) : null}
              <p
                style={{
                  margin: 0,
                  fontSize: fontScale.metrics.translationPx,
                  lineHeight: fontScale.metrics.translationLineHeight,
                  color: 'var(--paper-ink)',
                  textAlign: 'justify',
                }}
              >
                {displayTranslation}
              </p>
            </div>
          ) : null}

          {entry.segmentIndex === entry.segmentCount - 1 ? (
            <div
              style={{
                marginTop: 8,
                fontSize: 11,
                color: 'var(--paper-ink-muted)',
              }}
            >
              {dict.reference}: {dua.citation.sourceBook}
              {dua.citation.referenceDetail ? ` · ${dua.citation.referenceDetail}` : ''}
            </div>
          ) : null}
        </article>
      );
    },
    [language, localized, fontScale.metrics, formatNumber, openDuaPopover, showTranslation, dict.reference]
  );

  const pagination = useDynamicReaderPagination<IbadahReaderUnit>({
    items: readerItems,
    renderItem: renderReaderUnit,
    layoutKey: `ibadah::${sectionType}::${sectionId}::${language}::${fontScale.step}::${showTranslation}`,
    initialAnchorId: focusItemId ? `ibadah-dua:${focusItemId}` : undefined,
  });

  // Silent Continue Reading sync
  useEffect(() => {
    const route = `/tadabbur/ibadah/${sectionType === 'guide' ? 'guide' : 'dua'}/${encodeURIComponent(sectionId)}`;
    saveUnifiedReadingPosition({
      module: 'ibadah',
      title: activeTitle,
      subtitle: `${dict.page} ${formatNumber(pagination.currentPage)}`,
      route,
      pageNumber: pagination.currentPage,
      itemId: sectionId,
    });
  }, [sectionType, sectionId, activeTitle, pagination.currentPage, dict.page, formatNumber]);

  const toggles = useMemo<ReaderToggleControl[]>(
    () => [
      {
        id: 'translation',
        label: dict.translation,
        active: showTranslation,
        onToggle: () => setShowTranslation((prev) => !prev),
        testId: 'ibadah-reader-translation-toggle',
      },
    ],
    [dict.translation, showTranslation, setShowTranslation]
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
          fontFamily: 'inherit',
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
                  fontFamily: 'inherit',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                }}
              >
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {sec.title}
                </span>
                <span style={{ fontSize: 11, opacity: 0.65, flexShrink: 0 }}>
                  {sec.badgeText}
                </span>
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );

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
          onDecreaseFont={fontScale.decrease}
          onIncreaseFont={fontScale.increase}
          canDecreaseFont={fontScale.canDecrease}
          canIncreaseFont={fontScale.canIncrease}
          paperTheme={paperTheme}
          onSelectPaperTheme={setPaperTheme}
        />
      }
      bottomBar={
        <ClassicalBottomPaginationBar
          currentPage={pagination.currentPage}
          totalPages={pagination.totalPages}
          readingDirection={dir}
          onPrevPage={handlePrevPage}
          onNextPage={handleNextPage}
          onGoToPage={handleJumpPage}
          testId="ibadah-reader-pagination"
        />
      }
    >
      <OrnamentalBookFrame
        contentContainerRef={pagination.containerRef}
        canvasTouchHandlers={gestures.touchHandlers}
        readingDirection={dir}
        testId="ibadah-reader-frame"
        headerStart={activeTitle}
        headerEnd={sectionType === 'guide' ? dict.guides : dict.duas}
      >
        {pagination.measureHost}
        <ClassicalPageTransition
          pageKey={`ibadah-pg-${sectionType}-${sectionId}-${pagination.currentPage}`}
          readingDirection={dir}
          turnDirection={turnDirection}
        >
          <div data-testid="ibadah-reader-page-content">
            {(pagination.currentPageData?.entries ?? []).map((entry) => (
              <React.Fragment key={entry.instanceKey}>
                {renderReaderUnit(entry)}
              </React.Fragment>
            ))}
          </div>
        </ClassicalPageTransition>
      </OrnamentalBookFrame>

      <ClassicalContextPopover
        open={Boolean(popover)}
        anchorRect={popover?.anchorRect ?? null}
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
                <div style={{ fontSize: 13, fontStyle: 'italic', color: 'var(--paper-ink)' }}>
                  {popover.transliteration}
                </div>
              </div>
            ) : null}
            <div>
              <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--paper-ink-muted)' }}>
                {dict.translation}
              </div>
              <div style={{ fontSize: 13, lineHeight: 1.55, color: 'var(--paper-ink)' }}>
                {popover.translation}
              </div>
            </div>
            {popover.citation ? (
              <div style={{ fontSize: 11, color: 'var(--paper-ink-muted)' }}>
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
                  fontFamily: 'inherit',
                }}
              >
                {copiedFlag ? '✓' : dict.copy}
              </button>
            </div>
          </div>
        ) : null}
      </ClassicalContextPopover>
    </ClassicalBookShell>
  );
};
