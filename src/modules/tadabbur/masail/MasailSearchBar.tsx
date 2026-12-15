import React, { useEffect, useRef } from 'react';
import { getResolvedPalette, RADIUS } from '../../../theme/tokens';
import type { TadabburColorScheme } from '../tadabburState';

export interface MasailSearchBarProps {
  theme: TadabburColorScheme;
  query: string;
  activeFilterCount: number;
  onChangeQuery: (next: string) => void;
  onSubmitQuery: () => void;
  onClearQuery: () => void;
  onOpenFilter: () => void;
}

export const MasailSearchBar: React.FC<MasailSearchBarProps> = ({
  theme,
  query,
  activeFilterCount,
  onChangeQuery,
  onSubmitQuery,
  onClearQuery,
  onOpenFilter,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const palette = getResolvedPalette(theme === 'light' ? 'light' : 'dark');

  // Global Ctrl+K / Cmd+K / "/" keyboard shortcut (ignoring editable elements)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onKeyDown = (ev: KeyboardEvent) => {
      const target = ev.target as HTMLElement | null;
      const isEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'k') {
        ev.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
        return;
      }
      if (!isEditable && ev.key === '/' && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
        ev.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const surface = palette.bgElevated;
  const border = palette.borderSubtle;
  const text = palette.textPrimary;
  const muted = palette.textSubdued;
  const accent = palette.accentPrimary;

  return (
    <form
      role="search"
      aria-label="Search verified Hanafi Fiqh"
      onSubmit={(ev) => {
        ev.preventDefault();
        onSubmitQuery();
      }}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        width: '100%',
      }}
    >
      <div
        style={{
          flex: 1,
          minWidth: 0,
          height: 44,
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          padding: '0 12px',
          borderRadius: RADIUS.md,
          backgroundColor: surface,
          border: `1px solid ${border}`,
          boxSizing: 'border-box',
        }}
      >
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke={muted}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          style={{ flexShrink: 0 }}
        >
          <circle cx="11" cy="11" r="8" />
          <path d="m21 21-4.3-4.3" />
        </svg>

        <input
          ref={inputRef}
          name="masail-search"
          type="search"
          data-testid="masail-search-input"
          value={query}
          onChange={(ev) => onChangeQuery(ev.target.value)}
          placeholder="Search Fiqh rulings in English, Urdu, or Roman Urdu…"
          aria-label="Search Fiqh rulings in English, Urdu, or Roman Urdu"
          autoComplete="off"
          spellCheck={false}
          dir="auto"
          style={{
            flex: 1,
            minWidth: 0,
            height: '100%',
            border: 'none',
            background: 'transparent',
            color: text,
            fontSize: 14,
            fontFamily: 'inherit',
          }}
        />

        {query ? (
          <button
            type="button"
            data-testid="masail-search-clear"
            aria-label="Clear search query"
            onClick={() => {
              onClearQuery();
              inputRef.current?.focus();
            }}
            style={{
              width: 28,
              height: 28,
              borderRadius: RADIUS.sm,
              border: 'none',
              backgroundColor: 'transparent',
              color: muted,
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
        ) : (
          <kbd
            aria-hidden="true"
            style={{
              fontSize: 11,
              color: muted,
              padding: '2px 8px',
              borderRadius: RADIUS.xs,
              border: `1px solid ${border}`,
              fontFamily: 'inherit',
              flexShrink: 0,
              whiteSpace: 'nowrap',
            }}
          >
            /
          </kbd>
        )}
      </div>

      <button
        type="button"
        data-testid="masail-filter-open-btn"
        aria-label={
          activeFilterCount > 0
            ? `Filter categories (${activeFilterCount} active)`
            : 'Filter categories'
        }
        onClick={onOpenFilter}
        style={{
          height: 44,
          padding: '0 16px',
          borderRadius: RADIUS.md,
          border: `1px solid ${activeFilterCount > 0 ? accent : border}`,
          backgroundColor: activeFilterCount > 0 ? palette.bgSurface : surface,
          color: text,
          fontSize: 14,
          fontWeight: 500,
          cursor: 'pointer',
          display: 'inline-flex',
          alignItems: 'center',
          gap: 8,
          whiteSpace: 'nowrap',
          flexShrink: 0,
          fontVariantNumeric: 'tabular-nums',
        }}
      >
        <svg
          width="15"
          height="15"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M3 6h18" />
          <path d="M7 12h10" />
          <path d="M10 18h4" />
        </svg>
        <span>
          {activeFilterCount > 0 ? `Filter · ${activeFilterCount}` : 'Filter'}
        </span>
      </button>
    </form>
  );
};
