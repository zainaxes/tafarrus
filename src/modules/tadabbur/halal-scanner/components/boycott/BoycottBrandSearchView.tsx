/**
 * Taffarus Tadabbur — Minimal Offline Boycott Directory (861 verified brands, 651 parent companies)
 *
 * Strictly zero visual clutter:
 *  - Circular logo + Brand Name + two actions: `Details` | `Alternative`
 *  - `Details`: ONLY circular logo, brand name, and short boycott reason (zero category/proof/parent clutter)
 *  - `Alternative`: `Pakistani` and `International` headings with logo + name only;
 *    or `No alternative found in system` when empty (never fake).
 *  - Works 100% offline immediately from bundled normalized JSON.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Search, X } from 'lucide-react';
import {
  findNormalizedBrandById,
  getNormalizedBoycottDataset,
  getParentReason,
  type NormalizedBoycottBrand,
} from '../../data/boycottNormalizedStore';
import type {
  BoycottCompanyRecord,
  ScannerLang,
} from '../../types/scanner.types';
import { CircularBrandLogo } from './CircularBrandLogo';
import {
  isRtlScannerLang,
  scannerLabel,
} from '../../utils/scannerI18n';

export const BRANDS_VIRTUALIZE_THRESHOLD = 40;
export const BRANDS_MAX_MOUNTED_CARDS = 24;
const ROW_ESTIMATED_PX = 68;
const VIEWPORT_HEIGHT_PX = 680;
const OVERSCAN = 4;

export type BoycottSubView = 'list' | 'details' | 'alternatives';

export interface BoycottBrandSearchViewProps {
  companies: readonly BoycottCompanyRecord[];
  lang: ScannerLang;
  initialBrandId?: string | null;
  initialSubView?: BoycottSubView;
  onConsumeInitialFocus?: () => void;
}

export function computeBrandsWindow(
  totalCount: number,
  scrollTop: number,
  viewportHeight: number = VIEWPORT_HEIGHT_PX
): {
  isVirtualized: boolean;
  startIndex: number;
  endIndex: number;
  topSpacerPx: number;
  bottomSpacerPx: number;
} {
  if (totalCount <= BRANDS_VIRTUALIZE_THRESHOLD) {
    return {
      isVirtualized: false,
      startIndex: 0,
      endIndex: totalCount,
      topSpacerPx: 0,
      bottomSpacerPx: 0,
    };
  }
  const visibleCount = Math.ceil(viewportHeight / ROW_ESTIMATED_PX);
  const rawStart = Math.max(0, Math.floor(scrollTop / ROW_ESTIMATED_PX) - OVERSCAN);
  const maxSpan = Math.min(BRANDS_MAX_MOUNTED_CARDS, visibleCount + OVERSCAN * 2);
  const clampedStart = Math.min(rawStart, Math.max(0, totalCount - maxSpan));
  const endIndex = Math.min(totalCount, clampedStart + maxSpan);
  return {
    isVirtualized: true,
    startIndex: clampedStart,
    endIndex,
    topSpacerPx: clampedStart * ROW_ESTIMATED_PX,
    bottomSpacerPx: Math.max(0, (totalCount - endIndex) * ROW_ESTIMATED_PX),
  };
}

function normSearch(val: string): string {
  return String(val || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export const BoycottBrandSearchView: React.FC<BoycottBrandSearchViewProps> = ({
  lang,
  initialBrandId,
  initialSubView = 'list',
  onConsumeInitialFocus,
}) => {
  const dataset = useMemo(() => getNormalizedBoycottDataset(), []);
  const [query, setQuery] = useState('');
  const [selectedBrand, setSelectedBrand] = useState<NormalizedBoycottBrand | null>(() =>
    initialBrandId ? findNormalizedBrandById(initialBrandId) : null
  );
  const [subView, setSubView] = useState<BoycottSubView>(() =>
    initialBrandId && initialSubView !== 'list' ? initialSubView : 'list'
  );
  const [scrollTop, setScrollTop] = useState(0);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const rafRef = useRef<number | null>(null);

  const isRtl = isRtlScannerLang(lang);
  const textDir = isRtl ? 'rtl' : 'ltr';

  useEffect(() => {
    if (initialBrandId) {
      const target = findNormalizedBrandById(initialBrandId);
      if (target) {
        setSelectedBrand(target);
        setSubView(initialSubView === 'details' ? 'details' : 'alternatives');
      }
      onConsumeInitialFocus?.();
    }
  }, [initialBrandId, initialSubView, onConsumeInitialFocus]);

  const filteredBrands = useMemo(() => {
    const q = normSearch(query);
    if (!q) return dataset.brands;
    return dataset.brands.filter((b) => {
      const nameNorm = normSearch(b.name);
      if (nameNorm.includes(q)) return true;
      const parentName = normSearch(dataset.parents[b.parent_id]?.name || '');
      return parentName.includes(q);
    });
  }, [dataset, query]);

  useEffect(() => {
    setScrollTop(0);
    if (viewportRef.current) viewportRef.current.scrollTop = 0;
  }, [query]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  const handleScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    const nextTop = e.currentTarget.scrollTop;
    if (typeof requestAnimationFrame !== 'function') {
      setScrollTop(nextTop);
      return;
    }
    if (rafRef.current !== null) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      setScrollTop(nextTop);
    });
  }, []);

  const windowSlice = useMemo(
    () => computeBrandsWindow(filteredBrands.length, scrollTop),
    [filteredBrands.length, scrollTop]
  );

  const renderedBrands = useMemo(
    () => filteredBrands.slice(windowSlice.startIndex, windowSlice.endIndex),
    [filteredBrands, windowSlice.startIndex, windowSlice.endIndex]
  );

  // DETAIL VIEW: Only circular logo + name + short reason (nothing else)
  if (subView === 'details' && selectedBrand) {
    const shortReason = getParentReason(selectedBrand.parent_id);
    return (
      <section
        aria-label={`${selectedBrand.name} details`}
        data-testid="boycott-details-view"
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 24,
          paddingTop: 8,
        }}
      >
        <button
          type="button"
          onClick={() => setSubView('list')}
          style={{
            alignSelf: 'flex-start',
            border: 'none',
            background: 'transparent',
            color: 'var(--hs-muted)',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            fontSize: 13.5,
            fontWeight: 600,
            padding: '4px 0',
            cursor: 'pointer',
          }}
        >
          <ArrowLeft size={16} aria-hidden="true" />
          <span>{scannerLabel(lang, 'Boycott', 'بائیکاٹ', 'المقاطعة')}</span>
        </button>

        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <CircularBrandLogo
            name={selectedBrand.name}
            logoUrl={selectedBrand.logo_url}
            size={56}
          />
          <h2
            style={{
              margin: 0,
              fontSize: 22,
              fontWeight: 700,
              color: 'var(--hs-text)',
            }}
          >
            {selectedBrand.name}
          </h2>
        </div>

        <p
          style={{
            margin: 0,
            fontSize: 15.5,
            lineHeight: 1.6,
            color: 'var(--hs-text)',
            maxWidth: 640,
          }}
        >
          {shortReason}
        </p>
      </section>
    );
  }

  // ALTERNATIVE VIEW: Pakistani + International headings (logo + name only, no details)
  if (subView === 'alternatives' && selectedBrand) {
    const pkList = selectedBrand.alternatives_pk || [];
    const intlList = selectedBrand.alternatives_intl || [];
    const hasAny = pkList.length > 0 || intlList.length > 0;

    return (
      <section
        aria-label={`${selectedBrand.name} alternatives`}
        data-testid="boycott-alternatives-view"
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 24,
          paddingTop: 8,
        }}
      >
        <button
          type="button"
          onClick={() => setSubView('list')}
          style={{
            alignSelf: 'flex-start',
            border: 'none',
            background: 'transparent',
            color: 'var(--hs-muted)',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            fontSize: 13.5,
            fontWeight: 600,
            padding: '4px 0',
            cursor: 'pointer',
          }}
        >
          <ArrowLeft size={16} aria-hidden="true" />
          <span>{scannerLabel(lang, 'Boycott', 'بائیکاٹ', 'المقاطعة')}</span>
        </button>

        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <CircularBrandLogo
            name={selectedBrand.name}
            logoUrl={selectedBrand.logo_url}
            size={52}
          />
          <h2
            style={{
              margin: 0,
              fontSize: 22,
              fontWeight: 700,
              color: 'var(--hs-text)',
            }}
          >
            {selectedBrand.name}
          </h2>
        </div>

        {!hasAny ? (
          <div
            data-testid="no-alternative-found"
            style={{
              padding: '24px 0',
              fontSize: 15,
              fontWeight: 500,
              color: 'var(--hs-muted)',
            }}
          >
            No alternative found in system
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>
            {pkList.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <h3
                  style={{
                    margin: 0,
                    fontSize: 13,
                    fontWeight: 700,
                    letterSpacing: '0.06em',
                    textTransform: 'uppercase',
                    color: 'var(--hs-muted)',
                  }}
                >
                  Pakistani
                </h3>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))',
                    gap: 14,
                  }}
                >
                  {pkList.map((alt) => (
                    <div
                      key={alt}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 12,
                        padding: '6px 0',
                      }}
                    >
                      <CircularBrandLogo name={alt} size={38} />
                      <span
                        style={{
                          fontSize: 14.5,
                          fontWeight: 600,
                          color: 'var(--hs-text)',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {alt}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            {intlList.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <h3
                  style={{
                    margin: 0,
                    fontSize: 13,
                    fontWeight: 700,
                    letterSpacing: '0.06em',
                    textTransform: 'uppercase',
                    color: 'var(--hs-muted)',
                  }}
                >
                  International
                </h3>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))',
                    gap: 14,
                  }}
                >
                  {intlList.map((alt) => (
                    <div
                      key={alt}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 12,
                        padding: '6px 0',
                      }}
                    >
                      <CircularBrandLogo name={alt} size={38} />
                      <span
                        style={{
                          fontSize: 14.5,
                          fontWeight: 600,
                          color: 'var(--hs-text)',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {alt}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        )}
      </section>
    );
  }

  // LIST VIEW: Minimal circular logo + name + Details / Alternative (zero boxes, zero dividers)
  const renderRow = (b: NormalizedBoycottBrand) => (
    <div
      key={b.id}
      role="listitem"
      data-testid={`brand-card-${b.id}`}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 14,
        padding: '10px 0',
        minHeight: 60,
      }}
    >
      <CircularBrandLogo name={b.name} logoUrl={b.logo_url} size={42} />

      <span
        dir="ltr"
        style={{
          flex: 1,
          minWidth: 0,
          fontSize: 15,
          fontWeight: 600,
          color: 'var(--hs-text)',
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
        }}
      >
        {b.name}
      </span>

      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
        <button
          type="button"
          onClick={() => {
            setSelectedBrand(b);
            setSubView('details');
          }}
          style={{
            height: 32,
            padding: '0 12px',
            borderRadius: 9999,
            border: 'none',
            backgroundColor: 'var(--hs-surface)',
            color: 'var(--hs-text)',
            fontSize: 12.5,
            fontWeight: 600,
            cursor: 'pointer',
            whiteSpace: 'nowrap',
          }}
        >
          Details
        </button>
        <button
          type="button"
          onClick={() => {
            setSelectedBrand(b);
            setSubView('alternatives');
          }}
          style={{
            height: 32,
            padding: '0 12px',
            borderRadius: 9999,
            border: 'none',
            backgroundColor: 'var(--hs-accent)',
            color: 'var(--hs-on-accent)',
            fontSize: 12.5,
            fontWeight: 600,
            cursor: 'pointer',
            whiteSpace: 'nowrap',
          }}
        >
          Alternative
        </button>
      </div>
    </div>
  );

  return (
    <section
      className="hs-directory"
      aria-label="Boycott"
      data-testid="boycott-brand-search-view"
      style={{ display: 'flex', flexDirection: 'column', gap: 16 }}
    >
      {/* Minimal Borderless Search */}
      <div className="hs-search-wrap">
        <Search size={16} className="hs-search-icon" aria-hidden="true" />
        <input
          type="search"
          className="hs-search-input"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={scannerLabel(
            lang,
            'Search boycott brands…',
            'بائیکاٹ برانڈ تلاش کریں…',
            'ابحث في المقاطعة…'
          )}
          aria-label="Search boycott brands"
          autoComplete="off"
          spellCheck={false}
          data-testid="brands-search-input"
          dir="ltr"
          style={{
            borderBottom: 'none',
            borderRadius: 9999,
            backgroundColor: 'var(--hs-surface)',
          }}
        />
        {query.length > 0 && (
          <button
            type="button"
            className="hs-search-clear"
            onClick={() => setQuery('')}
            aria-label="Clear search"
          >
            <X size={15} aria-hidden="true" />
          </button>
        )}
      </div>

      {filteredBrands.length === 0 ? (
        <div
          data-testid="brands-not-listed-state"
          style={{
            padding: '28px 0',
            textAlign: 'center',
            color: 'var(--hs-muted)',
            fontSize: 14,
          }}
        >
          <span dir={textDir} lang={lang}>
            {scannerLabel(lang, 'Not listed in database', 'ڈیٹابیس میں شامل نہیں', 'غير مدرج في القاعدة')}
          </span>
        </div>
      ) : windowSlice.isVirtualized ? (
        <div
          ref={viewportRef}
          className="hs-virtual-viewport"
          onScroll={handleScroll}
          data-testid="brands-virtual-viewport"
          data-virtualized="true"
          data-mounted-count={renderedBrands.length}
        >
          {windowSlice.topSpacerPx > 0 && (
            <div style={{ height: `${windowSlice.topSpacerPx}px` }} aria-hidden="true" />
          )}
          <div role="list" aria-label="Boycott Brands" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {renderedBrands.map(renderRow)}
          </div>
          {windowSlice.bottomSpacerPx > 0 && (
            <div style={{ height: `${windowSlice.bottomSpacerPx}px` }} aria-hidden="true" />
          )}
        </div>
      ) : (
        <div
          role="list"
          aria-label="Boycott Brands"
          data-virtualized="false"
          data-mounted-count={renderedBrands.length}
          style={{ display: 'flex', flexDirection: 'column', gap: 4 }}
        >
          {renderedBrands.map(renderRow)}
        </div>
      )}
    </section>
  );
};
