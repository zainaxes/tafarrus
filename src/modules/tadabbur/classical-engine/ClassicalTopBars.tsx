/**
 * Taffarus Tadabbur — Classical Single-Row Localized Top Bars
 *
 * Exports:
 *  - `PaperThemeSwitcher`: Subtle 3-dot icon opening a 3-swatch paper theme popover (`ivory`, `dark`, `sepia`)
 *  - `ReaderFontSizeControl`: Compact `- A +` pill with disabled min/max states
 *  - `ClassicalIndexSearchBar`: Universal centered search with clear button, debounce & hidden-until-tap filter slot
 *  - `ClassicalIndexTopBar`: Single-row top bar for module indexes
 *  - `ClassicalReaderTopBar`: Strict single-row top bar across 360px–2560px+ for reading views
 */

import React, { useEffect, useRef, useState } from 'react';
import { ENCORE } from '../../../constants/encoreTheme';
import { useTadabburLanguage } from '../../../context/TadabburLanguageContext';
import { READER_PAPER_THEMES, READER_THEME_TOKENS } from './engineLogic';
import type { ReaderPaperTheme, ReaderToggleControl } from './types';

function useWindowWidth(): number {
  const [width, setWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1280
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = () => setWidth(window.innerWidth);
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);

  return width;
}

function BackArrowSvg({ isRtl }: { isRtl: boolean }) {
  return (
    <svg
      width="17"
      height="17"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={{
        flexShrink: 0,
        transform: isRtl ? 'scaleX(-1)' : undefined,
      }}
    >
      <path d="M19 12H5" />
      <path d="M11 6l-6 6 6 6" />
    </svg>
  );
}

function ThreeDotsSvg() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      style={{ flexShrink: 0 }}
    >
      <circle cx="12" cy="5.5" r="1.75" />
      <circle cx="12" cy="12" r="1.75" />
      <circle cx="12" cy="18.5" r="1.75" />
    </svg>
  );
}

function SearchIconSvg() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={{ flexShrink: 0 }}
    >
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  );
}

// ============================================================================
// 1. PAPER THEME SWITCHER (Subtle 3-dot button -> 3-swatch matte popover)
// ============================================================================

export interface PaperThemeSwitcherProps {
  theme: ReaderPaperTheme;
  onSelectTheme: (next: ReaderPaperTheme) => void;
  compact?: boolean;
}

export const PaperThemeSwitcher: React.FC<PaperThemeSwitcherProps> = ({
  theme,
  onSelectTheme,
  compact = false,
}) => {
  const { dict, isRtl } = useTadabburLanguage();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (ev: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(ev.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const themeLabels: Record<ReaderPaperTheme, string> = {
    ivory: dict.paperIvory,
    dark: dict.paperDark,
    sepia: dict.paperSepia,
  };

  return (
    <div
      ref={rootRef}
      style={{
        position: 'relative',
        display: 'inline-flex',
        alignItems: 'center',
        flexShrink: 0,
      }}
    >
      <button
        type="button"
        data-testid="paper-theme-switcher-trigger"
        aria-label={dict.paperTheme}
        aria-haspopup="menu"
        aria-expanded={open}
        title={dict.paperTheme}
        onClick={() => setOpen((v) => !v)}
        style={{
          minWidth: compact ? 32 : 36,
          width: compact ? 32 : undefined,
          height: 36,
          padding: 0,
          borderRadius: 6,
          border: open
            ? '1px solid var(--paper-accent)'
            : '1px solid transparent',
          backgroundColor: open ? 'var(--paper-highlight)' : 'transparent',
          color: 'var(--paper-ink)',
          cursor: 'pointer',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          transition: 'background-color 120ms cubic-bezier(0.2, 0, 0, 1), border-color 120ms cubic-bezier(0.2, 0, 0, 1)',
        }}
      >
        <ThreeDotsSvg />
      </button>

      {open ? (
        <div
          role="menu"
          data-testid="paper-theme-popover"
          aria-label={dict.paperTheme}
          style={{
            position: 'absolute',
            top: 'calc(100% + 6px)',
            ...(isRtl ? { left: 0 } : { right: 0 }),
            minWidth: 184,
            padding: '12px 12px 8px',
            borderRadius: 8,
            backgroundColor: 'var(--paper-surface-elevated)',
            border: '1px solid var(--paper-border-primary)',
            boxShadow: ENCORE.shadowMd,
            zIndex: 80,
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
          }}
        >
          <div
            style={{
              fontSize: 11,
              fontWeight: 600,
              letterSpacing: isRtl ? 0 : '0.04em',
              color: 'var(--paper-ink-muted)',
              padding: '0 4px 4px',
              borderBottom: '1px solid var(--paper-highlight)',
            }}
          >
            {dict.paperTheme}
          </div>

          {READER_PAPER_THEMES.map((id) => {
            const swatch = READER_THEME_TOKENS[id];
            const active = id === theme;
            return (
              <button
                key={id}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                data-testid={`paper-theme-option-${id}`}
                onClick={() => {
                  onSelectTheme(id);
                  setOpen(false);
                }}
                style={{
                  width: '100%',
                  minHeight: 36,
                  padding: 8,
                  borderRadius: 6,
                  border: active
                    ? '1px solid var(--paper-accent)'
                    : '1px solid transparent',
                  backgroundColor: active ? 'var(--paper-highlight)' : 'transparent',
                  color: 'var(--paper-ink)',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  fontSize: 13,
                  fontWeight: active ? 600 : 500,
                  fontFamily: 'inherit',
                  textAlign: 'start',
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  <span
                    aria-hidden="true"
                    style={{
                      width: 18,
                      height: 18,
                      borderRadius: '50%',
                      backgroundColor: swatch.bg,
                      border: `2px solid ${swatch.borderPrimary}`,
                      display: 'inline-block',
                      flexShrink: 0,
                    }}
                  />
                  <span>{themeLabels[id]}</span>
                </span>
                {active ? (
                  <span
                    aria-hidden="true"
                    style={{
                      color: 'var(--paper-accent)',
                      fontSize: 13,
                      fontWeight: 600,
                    }}
                  >
                    ✓
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
};

// ============================================================================
// 2. COMPACT FONT SIZE PILL (`- A +`)
// ============================================================================

export interface ReaderFontSizeControlProps {
  onDecrease: () => void;
  onIncrease: () => void;
  canDecrease: boolean;
  canIncrease: boolean;
  compact?: boolean;
}

export const ReaderFontSizeControl: React.FC<ReaderFontSizeControlProps> = ({
  onDecrease,
  onIncrease,
  canDecrease,
  canIncrease,
  compact = false,
}) => {
  const { dict } = useTadabburLanguage();
  const btnWidth = compact ? 22 : 28;

  return (
    <div
      role="group"
      aria-label={dict.fontSize}
      data-testid="reader-font-size-control"
      dir="ltr"
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        height: 36,
        borderRadius: 6,
        border: '1px solid var(--paper-border-secondary)',
        backgroundColor: 'var(--paper-surface)',
        flexShrink: 0,
        overflow: 'hidden',
      }}
    >
      <button
        type="button"
        data-testid="reader-font-decrease"
        aria-label={`${dict.fontSize} -`}
        disabled={!canDecrease}
        onClick={onDecrease}
        style={{
          width: btnWidth,
          height: '100%',
          padding: 0,
          border: 'none',
          backgroundColor: 'transparent',
          color: 'var(--paper-ink)',
          fontSize: 16,
          fontWeight: 600,
          lineHeight: 1,
          cursor: canDecrease ? 'pointer' : 'not-allowed',
          opacity: canDecrease ? 1 : 0.45,
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        −
      </button>

      <span
        aria-hidden="true"
        style={{
          width: compact ? 16 : 22,
          height: '100%',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: compact ? 11 : 13,
          fontWeight: 600,
          color: 'var(--paper-ink-muted)',
          borderInline: '1px solid var(--paper-highlight)',
          userSelect: 'none',
        }}
      >
        A
      </span>

      <button
        type="button"
        data-testid="reader-font-increase"
        aria-label={`${dict.fontSize} +`}
        disabled={!canIncrease}
        onClick={onIncrease}
        style={{
          width: btnWidth,
          height: '100%',
          padding: 0,
          border: 'none',
          backgroundColor: 'transparent',
          color: 'var(--paper-ink)',
          fontSize: 16,
          fontWeight: 600,
          lineHeight: 1,
          cursor: canIncrease ? 'pointer' : 'not-allowed',
          opacity: canIncrease ? 1 : 0.45,
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        +
      </button>
    </div>
  );
};

// ============================================================================
// 3. CLASSICAL INDEX SEARCH BAR (With Hidden-Until-Tap Filter Slot)
// ============================================================================

export interface ClassicalIndexSearchBarProps {
  value: string;
  onSearchChange: (debouncedQuery: string) => void;
  placeholder?: string;
  debounceMs?: number;
  /** Optional filter controls hidden by default and revealed smoothly on search focus/tap */
  filterSlot?: React.ReactNode;
  /** Optional active filter indicator without cluttering the resting top bar */
  hasActiveFilter?: boolean;
  /** Optional numeric active filter badge inside the search bar */
  activeFilterCount?: number;
  /** Optional 1-tap filter reset handler rendered in the filter panel header */
  onResetFilters?: () => void;
  /** Optional localized reset label */
  resetLabel?: string;
}

function FilterSlidersSvg() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={{ flexShrink: 0 }}
    >
      <line x1="4" y1="6" x2="20" y2="6" />
      <line x1="4" y1="12" x2="20" y2="12" />
      <line x1="4" y1="18" x2="20" y2="18" />
      <circle cx="9" cy="6" r="2" fill="var(--paper-surface)" />
      <circle cx="15" cy="12" r="2" fill="var(--paper-surface)" />
      <circle cx="11" cy="18" r="2" fill="var(--paper-surface)" />
    </svg>
  );
}

export const ClassicalIndexSearchBar: React.FC<ClassicalIndexSearchBarProps> = ({
  value,
  onSearchChange,
  placeholder,
  debounceMs = 150,
  filterSlot,
  hasActiveFilter = false,
  activeFilterCount = 0,
  onResetFilters,
  resetLabel,
}) => {
  const { dict, formatNumber, isRtl } = useTadabburLanguage();
  const [localValue, setLocalValue] = useState<string>(value);
  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);
  const [isFocused, setIsFocused] = useState<boolean>(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setLocalValue(value);
  }, [value]);

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!drawerOpen) return;
    const onPointerDown = (ev: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(ev.target as Node)) {
        setDrawerOpen(false);
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setDrawerOpen(false);
        inputRef.current?.blur();
      }
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [drawerOpen]);

  const handleChange = (next: string) => {
    setLocalValue(next);
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    debounceTimerRef.current = setTimeout(() => {
      onSearchChange(next);
    }, debounceMs);
  };

  const handleClear = () => {
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    setLocalValue('');
    onSearchChange('');
    inputRef.current?.focus();
  };

  const effectiveActiveCount = activeFilterCount > 0 ? activeFilterCount : hasActiveFilter ? 1 : 0;

  return (
    <div
      ref={rootRef}
      data-testid="classical-index-search-root"
      style={{
        position: 'relative',
        flex: 1,
        minWidth: 0,
        maxWidth: 460,
        display: 'flex',
        alignItems: 'center',
      }}
    >
      <div
        onClick={() => {
          inputRef.current?.focus();
          if (filterSlot) setDrawerOpen(true);
        }}
        style={{
          width: '100%',
          height: 36,
          paddingInline: 12,
          borderRadius: 6,
          border:
            drawerOpen || isFocused
              ? '1px solid var(--paper-accent)'
              : '1px solid var(--paper-border-secondary)',
          boxShadow: isFocused ? `0 0 0 2px ${ENCORE.borderFocus}` : undefined,
          backgroundColor: 'var(--paper-surface)',
          color: 'var(--paper-ink)',
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          boxSizing: 'border-box',
          transition: 'border-color 120ms cubic-bezier(0.2, 0, 0, 1), box-shadow 120ms cubic-bezier(0.2, 0, 0, 1)',
        }}
      >
        <span style={{ color: 'var(--paper-ink-muted)', display: 'inline-flex' }}>
          <SearchIconSvg />
        </span>

        <input
          ref={inputRef}
          type="text"
          name="classical-search"
          autoComplete="off"
          value={localValue}
          data-testid="classical-index-search-input"
          aria-label={placeholder || dict.search}
          placeholder={placeholder || dict.search}
          onFocus={() => {
            setIsFocused(true);
            if (filterSlot) setDrawerOpen(true);
          }}
          onBlur={() => setIsFocused(false)}
          onChange={(e) => handleChange(e.target.value)}
          style={{
            flex: 1,
            minWidth: 0,
            height: '100%',
            border: 'none',
            outline: 'none',
            backgroundColor: 'transparent',
            color: 'var(--paper-ink)',
            fontSize: 14,
            fontFamily: 'inherit',
          }}
        />

        {localValue ? (
          <button
            type="button"
            data-testid="classical-index-search-clear"
            aria-label={dict.clear}
            onClick={(e) => {
              e.stopPropagation();
              handleClear();
            }}
            style={{
              width: 24,
              height: 24,
              padding: 0,
              borderRadius: 4,
              border: 'none',
              backgroundColor: 'transparent',
              color: 'var(--paper-ink-muted)',
              fontSize: 16,
              lineHeight: 1,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            ×
          </button>
        ) : null}

        {filterSlot ? (
          <button
            type="button"
            data-testid="classical-index-filter-trigger"
            aria-label={dict.filters}
            aria-expanded={drawerOpen}
            onClick={(e) => {
              e.stopPropagation();
              setDrawerOpen((prev) => !prev);
            }}
            style={{
              height: 26,
              paddingInline: 8,
              borderRadius: 6,
              border:
                drawerOpen || effectiveActiveCount > 0
                  ? '1px solid var(--paper-accent)'
                  : '1px solid transparent',
              backgroundColor:
                drawerOpen || effectiveActiveCount > 0
                  ? 'var(--paper-highlight)'
                  : 'transparent',
              color:
                drawerOpen || effectiveActiveCount > 0
                  ? 'var(--paper-accent)'
                  : 'var(--paper-ink-muted)',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 4,
              fontSize: 11,
              fontWeight: 600,
              fontVariantNumeric: 'tabular-nums',
              fontFamily: 'inherit',
              flexShrink: 0,
            }}
          >
            <FilterSlidersSvg />
            {effectiveActiveCount > 0 ? (
              <span data-testid="classical-index-filter-count">
                {formatNumber(effectiveActiveCount)}
              </span>
            ) : null}
          </button>
        ) : null}
      </div>

      {/* Hidden-until-tap Filter Slot Popover */}
      {filterSlot && drawerOpen ? (
        <div
          data-testid="classical-index-filter-drawer"
          style={{
            position: 'absolute',
            top: 'calc(100% + 6px)',
            insetInlineStart: 0,
            insetInlineEnd: 0,
            padding: 12,
            borderRadius: 8,
            backgroundColor: 'var(--paper-surface-elevated)',
            border: '1px solid var(--paper-border-primary)',
            boxShadow: ENCORE.shadowMd,
            maxHeight: 'min(52dvh, 320px)',
            overflowY: 'auto',
            overscrollBehavior: 'contain',
            zIndex: 75,
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: 8,
              paddingBottom: 8,
              borderBottom: '1px solid var(--paper-highlight)',
              gap: 8,
            }}
          >
            <span
              style={{
                fontSize: 11,
                fontWeight: 600,
                letterSpacing: isRtl ? 0 : '0.04em',
                color: 'var(--paper-ink-muted)',
              }}
            >
              {dict.filters}
            </span>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              {effectiveActiveCount > 0 && onResetFilters ? (
                <button
                  type="button"
                  data-testid="classical-index-filter-reset"
                  onClick={onResetFilters}
                  style={{
                    border: 'none',
                    backgroundColor: 'transparent',
                    color: 'var(--paper-accent)',
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: 'pointer',
                    padding: '2px 4px',
                    fontFamily: 'inherit',
                  }}
                >
                  {resetLabel || dict.clear}
                </button>
              ) : null}
              <button
                type="button"
                data-testid="classical-index-filter-close"
                aria-label={dict.close}
                onClick={() => setDrawerOpen(false)}
                style={{
                  border: 'none',
                  backgroundColor: 'transparent',
                  color: 'var(--paper-ink-muted)',
                  fontSize: 12,
                  cursor: 'pointer',
                  padding: '2px 4px',
                  fontFamily: 'inherit',
                }}
              >
                {dict.close}
              </button>
            </div>
          </div>
          {filterSlot}
        </div>
      ) : null}
    </div>
  );
};

// ============================================================================
// 4. CLASSICAL INDEX TOP BAR
// ============================================================================

export interface ClassicalIndexTopBarProps {
  onBack: () => void;
  backLabel?: string;
  /** Optional active selector dropdown (e.g., Book/Collection picker) */
  selectorSlot?: React.ReactNode;
  searchQuery: string;
  onSearchChange: (debouncedQuery: string) => void;
  searchPlaceholder?: string;
  filterSlot?: React.ReactNode;
  hasActiveFilter?: boolean;
  activeFilterCount?: number;
  onResetFilters?: () => void;
  resetLabel?: string;
  paperTheme: ReaderPaperTheme;
  onSelectPaperTheme: (next: ReaderPaperTheme) => void;
}

export const ClassicalIndexTopBar: React.FC<ClassicalIndexTopBarProps> = ({
  onBack,
  backLabel,
  selectorSlot,
  searchQuery,
  onSearchChange,
  searchPlaceholder,
  filterSlot,
  hasActiveFilter,
  activeFilterCount,
  onResetFilters,
  resetLabel,
  paperTheme,
  onSelectPaperTheme,
}) => {
  const { dict, isRtl } = useTadabburLanguage();
  const viewportWidth = useWindowWidth();
  const isCompact = viewportWidth < 460;

  return (
    <header
      data-testid="classical-index-topbar"
      style={{
        minHeight: 52,
        width: '100%',
        paddingTop: 'calc(8px + env(safe-area-inset-top, 0px))',
        paddingBottom: 8,
        paddingInline: isCompact ? 8 : 16,
        borderBottom: '1px solid var(--paper-highlight)',
        backgroundColor: 'var(--paper-bg)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: isCompact ? 8 : 12,
        boxSizing: 'border-box',
      }}
    >
      {/* Start: Localized Back button */}
      <button
        type="button"
        data-testid="classical-topbar-back"
        aria-label={backLabel || dict.back}
        title={backLabel || dict.back}
        onClick={onBack}
        style={{
          minWidth: 36,
          height: 36,
          paddingInline: 8,
          borderRadius: 6,
          border: 'none',
          backgroundColor: 'transparent',
          color: 'var(--paper-ink)',
          fontSize: 13,
          fontWeight: 500,
          fontFamily: 'inherit',
          cursor: 'pointer',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 4,
          whiteSpace: 'nowrap',
          flexShrink: 0,
        }}
      >
        <BackArrowSvg isRtl={isRtl} />
        {!isCompact ? <span>{backLabel || dict.back}</span> : null}
      </button>

      {/* Center: Optional selector slot + Universal Centered Search Bar */}
      <div
        style={{
          flex: 1,
          minWidth: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: isCompact ? 8 : 12,
        }}
      >
        {selectorSlot ? (
          <div
            style={{
              flexShrink: 0,
              maxWidth: isCompact ? 124 : 210,
              overflow: 'visible',
              position: 'relative',
              zIndex: 60,
            }}
          >
            {selectorSlot}
          </div>
        ) : null}

        <ClassicalIndexSearchBar
          value={searchQuery}
          onSearchChange={onSearchChange}
          placeholder={searchPlaceholder}
          filterSlot={filterSlot}
          hasActiveFilter={hasActiveFilter}
          activeFilterCount={activeFilterCount}
          onResetFilters={onResetFilters}
          resetLabel={resetLabel}
        />
      </div>

      {/* End: Subtle 3-dot Paper Theme Switcher */}
      <PaperThemeSwitcher
        theme={paperTheme}
        onSelectTheme={onSelectPaperTheme}
        compact={isCompact}
      />
    </header>
  );
};

// ============================================================================
// 5. CLASSICAL READER TOP BAR (Strict Single Row across 360px–2560px+)
// ============================================================================

export interface ClassicalReaderTopBarProps {
  onBack: () => void;
  backLabel?: string;
  /** Section / Surah / Chapter dropdown slot (truncates cleanly on < 640px) */
  sectionSelectorSlot?: React.ReactNode;
  /** Clean inline toggles (Translation, Tafseer, Recite, etc.) */
  toggles?: readonly ReaderToggleControl[];
  /** Optional compact control tucked neatly beside - A + (e.g. Names density selector) */
  endExtraSlot?: React.ReactNode;
  onDecreaseFont: () => void;
  onIncreaseFont: () => void;
  canDecreaseFont: boolean;
  canIncreaseFont: boolean;
  paperTheme: ReaderPaperTheme;
  onSelectPaperTheme: (next: ReaderPaperTheme) => void;
}

export const ClassicalReaderTopBar: React.FC<ClassicalReaderTopBarProps> = ({
  onBack,
  backLabel,
  sectionSelectorSlot,
  toggles = [],
  endExtraSlot,
  onDecreaseFont,
  onIncreaseFont,
  canDecreaseFont,
  canIncreaseFont,
  paperTheme,
  onSelectPaperTheme,
}) => {
  const { dict, isRtl } = useTadabburLanguage();
  const viewportWidth = useWindowWidth();
  const isVeryNarrow = viewportWidth < 430;
  // The desktop shell reserves 220px for the sidebar on tablets.
  const isMobile = viewportWidth < 1040;

  return (
    <header
      data-testid="classical-reader-topbar"
      style={{
        minHeight: isMobile ? 48 : 52,
        width: '100%',
        paddingTop: 'calc(4px + env(safe-area-inset-top, 0px))',
        paddingBottom: 4,
        paddingInline: isVeryNarrow ? 4 : isMobile ? 8 : 16,
        borderBottom: '1px solid var(--paper-highlight)',
        backgroundColor: 'var(--paper-bg)',
        display: 'flex',
        flexDirection: 'row',
        flexWrap: isMobile ? 'wrap' : 'nowrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: isVeryNarrow ? 4 : isMobile ? 8 : 12,
        boxSizing: 'border-box',
        overflow: 'visible',
      }}
    >
      {/* Start: Back button + Section / Surah / Chapter Selector */}
      <div
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: isVeryNarrow ? 2 : 8,
          minWidth: 0,
          flexShrink: 1,
          overflow: 'visible',
        }}
      >
        <button
          type="button"
          data-testid="classical-topbar-back"
          aria-label={backLabel || dict.back}
          title={backLabel || dict.back}
          onClick={onBack}
          style={{
            minWidth: isVeryNarrow ? 32 : 36,
            width: isVeryNarrow ? 32 : undefined,
            height: 36,
            paddingInline: isVeryNarrow ? 2 : 8,
            borderRadius: 6,
            border: 'none',
            backgroundColor: 'transparent',
            color: 'var(--paper-ink)',
            fontSize: 13,
            fontWeight: 500,
            fontFamily: 'inherit',
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 4,
            whiteSpace: 'nowrap',
            flexShrink: 0,
          }}
        >
          <BackArrowSvg isRtl={isRtl} />
          {!isMobile ? <span>{backLabel || dict.back}</span> : null}
        </button>

        {sectionSelectorSlot ? (
          <div
            data-testid="classical-reader-section-selector"
            style={{
              maxWidth: isMobile ? 'min(220px, calc(100vw - 202px))' : 220,
              minWidth: 0,
              overflow: 'visible',
              position: 'relative',
              zIndex: 60,
              display: 'inline-flex',
              alignItems: 'center',
            }}
          >
            {sectionSelectorSlot}
          </div>
        ) : null}
      </div>

      {/* Center: Clean inline toggle buttons with subtle bottom underline / fill tint */}
      {toggles.length > 0 ? (
        <nav
          aria-label="Reading modes"
          data-testid="classical-reader-toggles"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: isVeryNarrow ? 2 : isMobile ? 4 : 8,
            order: isMobile ? 1 : undefined,
            flex: isMobile ? '1 0 100%' : '0 1 auto',
            minWidth: 0,
            overflow: 'hidden',
          }}
        >
          {toggles.map((toggle) => (
            <button
              key={toggle.id}
              type="button"
              data-testid={toggle.testId || `reader-toggle-${toggle.id}`}
              aria-pressed={toggle.active}
              aria-label={toggle.ariaLabel || toggle.label}
              onClick={toggle.onToggle}
              style={{
                height: 36,
                minWidth: 0,
                paddingInline: isVeryNarrow ? 4 : isMobile ? 8 : 12,
                border: 'none',
                borderBottom: toggle.active
                  ? '2px solid var(--paper-accent)'
                  : '2px solid transparent',
                borderRadius: '4px 4px 0 0',
                backgroundColor: toggle.active
                  ? 'var(--paper-highlight)'
                  : 'transparent',
                color: toggle.active
                  ? 'var(--paper-ink)'
                  : 'var(--paper-ink-muted)',
                fontSize: 13,
                fontWeight: toggle.active ? 600 : 500,
                fontFamily: 'inherit',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: isVeryNarrow ? 2 : 4,
                whiteSpace: 'nowrap',
                flex: isMobile ? '1 1 auto' : '0 1 auto',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                transition: 'background-color 120ms cubic-bezier(0.2, 0, 0, 1), color 120ms cubic-bezier(0.2, 0, 0, 1), border-color 120ms cubic-bezier(0.2, 0, 0, 1)',
              }}
            >
              {toggle.icon ? toggle.icon : null}
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{toggle.label}</span>
            </button>
          ))}
        </nav>
      ) : null}

      {/* End: Optional extra compact slot + Compact - A + Font Size Pill + 3-dot Paper Theme Switcher */}
      <div
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: isVeryNarrow ? 2 : 8,
          flexShrink: 0,
          overflow: 'visible',
        }}
      >
        {endExtraSlot ? (
          <div style={{ position: 'relative', zIndex: 60, flexShrink: 0 }}>
            {endExtraSlot}
          </div>
        ) : null}

        <ReaderFontSizeControl
          onDecrease={onDecreaseFont}
          onIncrease={onIncreaseFont}
          canDecrease={canDecreaseFont}
          canIncrease={canIncreaseFont}
          compact={isVeryNarrow}
        />

        <PaperThemeSwitcher
          theme={paperTheme}
          onSelectTheme={onSelectPaperTheme}
          compact={isVeryNarrow}
        />
      </div>
    </header>
  );
};
