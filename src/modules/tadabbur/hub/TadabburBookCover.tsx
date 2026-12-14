/**
 * Taffarus Tadabbur — Realistic Physical 6-Book Covers
 *
 * Pure CSS + crisp inline SVG classical Islamic bookbinding ornaments.
 * Zero heavy raster bloat, zero neon glows, zero generic SaaS glassmorphism.
 *
 * Physical bookbinding details:
 *   - Portrait aspect-ratio 3:4
 *   - Subtle matte leather / archival cloth micro-texture
 *   - 3D spine crease & debossed hinge groove on the binding edge
 *     (left edge for LTR languages, right edge for RTL languages)
 *   - Layered warm off-white paper-edge strip (4px) on the opening edge
 *   - Grounded contact shadow beneath each volume
 *   - Restrained translateY(-4px) hover lift (200ms)
 */

import React from 'react';
import type { TadabburLanguageCode, TadabburTextDirection } from '../language/tadabburLanguageRegistry';

export type TadabburBookId =
  | 'quran'
  | 'ahadith'
  | 'fiqh'
  | 'ibadah'
  | 'names'
  | 'books';

export interface TadabburBookCoverProps {
  bookId: TadabburBookId;
  title: string;
  arabicSubtitle: string;
  dir: TadabburTextDirection;
  langCode: TadabburLanguageCode;
  fontFamily: string;
  testId: string;
  onClick: () => void;
}

interface BookMaterialSpec {
  baseBg: string;
  spineBg: string;
  foilColor: string;
  foilMuted: string;
  borderTint: string;
}

const BOOK_MATERIALS: Record<TadabburBookId, BookMaterialSpec> = {
  quran: {
    baseBg: 'linear-gradient(155deg, #134B4B 0%, #0F3D3E 54%, #0A2C2D 100%)',
    spineBg: 'linear-gradient(90deg, #082324 0%, #165454 55%, #0A2E2F 100%)',
    foilColor: '#E5CFA0',
    foilMuted: 'rgba(229, 207, 160, 0.74)',
    borderTint: 'rgba(229, 207, 160, 0.42)',
  },
  ahadith: {
    baseBg: 'linear-gradient(155deg, #4A252E 0%, #3B1D24 54%, #2B1319 100%)',
    spineBg: 'linear-gradient(90deg, #210E13 0%, #522933 55%, #2C141A 100%)',
    foilColor: '#E3CCA0',
    foilMuted: 'rgba(227, 204, 160, 0.74)',
    borderTint: 'rgba(227, 204, 160, 0.36)',
  },
  fiqh: {
    baseBg: 'linear-gradient(155deg, #23384C 0%, #1B2B3A 54%, #121E2A 100%)',
    spineBg: 'linear-gradient(90deg, #0E1720 0%, #273E54 55%, #14212E 100%)',
    foilColor: '#E4D3AE',
    foilMuted: 'rgba(228, 211, 174, 0.74)',
    borderTint: 'rgba(228, 211, 174, 0.36)',
  },
  ibadah: {
    baseBg: 'linear-gradient(155deg, #2E4437 0%, #24352B 54%, #19261E 100%)',
    spineBg: 'linear-gradient(90deg, #141E18 0%, #334B3D 55%, #1B2921 100%)',
    foilColor: '#E4D6B4',
    foilMuted: 'rgba(228, 214, 180, 0.74)',
    borderTint: 'rgba(228, 214, 180, 0.36)',
  },
  names: {
    baseBg: 'linear-gradient(155deg, #3A3028 0%, #2E2620 54%, #201A16 100%)',
    spineBg: 'linear-gradient(90deg, #191410 0%, #42362D 55%, #241D18 100%)',
    foilColor: '#E5CFA4',
    foilMuted: 'rgba(229, 207, 164, 0.74)',
    borderTint: 'rgba(229, 207, 164, 0.36)',
  },
  books: {
    baseBg: 'linear-gradient(155deg, #203F47 0%, #183036 54%, #102227 100%)',
    spineBg: 'linear-gradient(90deg, #0C1A1E 0%, #24464F 55%, #12262B 100%)',
    foilColor: '#E1D2AE',
    foilMuted: 'rgba(225, 210, 174, 0.74)',
    borderTint: 'rgba(225, 210, 174, 0.36)',
  },
};

function BookOrnamentSvg({
  bookId,
  foil,
  borderTint,
}: {
  bookId: TadabburBookId;
  foil: string;
  borderTint: string;
}) {
  if (bookId === 'quran') {
    // Double geometric border + central 8-point classical Shamsa medallion
    return (
      <svg
        viewBox="0 0 180 240"
        fill="none"
        preserveAspectRatio="none"
        aria-hidden="true"
        style={{
          position: 'absolute',
          top: 0,
          right: 0,
          bottom: 0,
          left: 0,
          width: '100%',
          height: '100%',
          pointerEvents: 'none',
        }}
      >
        <rect x="11" y="11" width="158" height="218" rx="3" stroke={borderTint} strokeWidth="1" />
        <rect x="16" y="16" width="148" height="208" rx="2" stroke={borderTint} strokeWidth="0.7" strokeDasharray="2 2" />
        <path d="M16 30 L30 16 M150 16 L164 30 M16 210 L30 224 M150 224 L164 210" stroke={foil} strokeWidth="0.9" opacity="0.65" />
        <g transform="translate(90 78)" opacity="0.9">
          <rect x="-22" y="-22" width="44" height="44" rx="1" stroke={foil} strokeWidth="1.05" />
          <rect x="-22" y="-22" width="44" height="44" rx="1" transform="rotate(45)" stroke={foil} strokeWidth="1.05" />
          <circle cx="0" cy="0" r="14" stroke={foil} strokeWidth="0.85" />
          <circle cx="0" cy="0" r="5" stroke={foil} strokeWidth="0.9" />
          <path d="M0 -33 L0 -26 M0 26 L0 33" stroke={foil} strokeWidth="0.9" opacity="0.7" />
        </g>
      </svg>
    );
  }

  if (bookId === 'ahadith') {
    // Classical maroon leather with corner flourishes & upper/lower folio rules (clear of title plate)
    return (
      <svg
        viewBox="0 0 180 240"
        fill="none"
        preserveAspectRatio="none"
        aria-hidden="true"
        style={{
          position: 'absolute',
          top: 0,
          right: 0,
          bottom: 0,
          left: 0,
          width: '100%',
          height: '100%',
          pointerEvents: 'none',
        }}
      >
        <rect x="12" y="12" width="156" height="216" rx="2.5" stroke={borderTint} strokeWidth="1" />
        <path d="M18 32 V18 H32 M148 18 H162 V32 M18 208 V222 H32 M148 222 H162 V208" stroke={foil} strokeWidth="1.15" opacity="0.78" />
        <line x1="28" y1="38" x2="152" y2="38" stroke={foil} strokeWidth="0.85" opacity="0.55" />
        <line x1="42" y1="42" x2="138" y2="42" stroke={foil} strokeWidth="0.55" opacity="0.4" />
        <g transform="translate(90 80)" opacity="0.88">
          <polygon points="0,-20 20,0 0,20 -20,0" stroke={foil} strokeWidth="1.05" />
          <polygon points="0,-12 12,0 0,12 -12,0" stroke={foil} strokeWidth="0.75" opacity="0.72" />
          <circle cx="0" cy="0" r="3" fill={foil} opacity="0.82" />
        </g>
        <line x1="36" y1="216" x2="144" y2="216" stroke={foil} strokeWidth="0.75" opacity="0.48" />
      </svg>
    );
  }

  if (bookId === 'fiqh') {
    // Framed archival title plate & geometric corner rules
    return (
      <svg
        viewBox="0 0 180 240"
        fill="none"
        preserveAspectRatio="none"
        aria-hidden="true"
        style={{
          position: 'absolute',
          top: 0,
          right: 0,
          bottom: 0,
          left: 0,
          width: '100%',
          height: '100%',
          pointerEvents: 'none',
        }}
      >
        <rect x="12" y="12" width="156" height="216" rx="2" stroke={borderTint} strokeWidth="1" />
        <rect x="18" y="18" width="144" height="204" rx="1.5" stroke={borderTint} strokeWidth="0.6" />
        <rect x="18" y="18" width="10" height="10" stroke={foil} strokeWidth="0.85" opacity="0.68" />
        <rect x="152" y="18" width="10" height="10" stroke={foil} strokeWidth="0.85" opacity="0.68" />
        <rect x="18" y="212" width="10" height="10" stroke={foil} strokeWidth="0.85" opacity="0.68" />
        <rect x="152" y="212" width="10" height="10" stroke={foil} strokeWidth="0.85" opacity="0.68" />
        <g transform="translate(90 78)" opacity="0.86">
          <path d="M-38 -14 H38 L44 0 L38 14 H-38 L-44 0 Z" stroke={foil} strokeWidth="1" />
          <line x1="-22" y1="0" x2="22" y2="0" stroke={foil} strokeWidth="0.7" opacity="0.68" />
          <circle cx="0" cy="0" r="3.5" stroke={foil} strokeWidth="0.9" />
        </g>
      </svg>
    );
  }

  if (bookId === 'ibadah') {
    // Arched Mihrab hairline frame
    return (
      <svg
        viewBox="0 0 180 240"
        fill="none"
        preserveAspectRatio="none"
        aria-hidden="true"
        style={{
          position: 'absolute',
          top: 0,
          right: 0,
          bottom: 0,
          left: 0,
          width: '100%',
          height: '100%',
          pointerEvents: 'none',
        }}
      >
        <rect x="12" y="12" width="156" height="216" rx="2.5" stroke={borderTint} strokeWidth="0.95" />
        <path
          d="M26 218 V92 C26 56 54 34 90 24 C126 34 154 56 154 92 V218 Z"
          stroke={foil}
          strokeWidth="1"
          opacity="0.74"
        />
        <path
          d="M33 212 V94 C33 63 58 43 90 34 C122 43 147 63 147 94 V212"
          stroke={borderTint}
          strokeWidth="0.65"
        />
        <line x1="90" y1="34" x2="90" y2="62" stroke={foil} strokeWidth="0.8" opacity="0.72" />
        <polygon points="90,62 97,74 90,86 83,74" stroke={foil} strokeWidth="0.95" opacity="0.85" />
      </svg>
    );
  }

  if (bookId === 'names') {
    // Circular calligraphic geometric emblem & ornamental corners
    return (
      <svg
        viewBox="0 0 180 240"
        fill="none"
        preserveAspectRatio="none"
        aria-hidden="true"
        style={{
          position: 'absolute',
          top: 0,
          right: 0,
          bottom: 0,
          left: 0,
          width: '100%',
          height: '100%',
          pointerEvents: 'none',
        }}
      >
        <rect x="12" y="12" width="156" height="216" rx="2.5" stroke={borderTint} strokeWidth="1" />
        <circle cx="24" cy="24" r="3" stroke={foil} strokeWidth="0.85" opacity="0.65" />
        <circle cx="156" cy="24" r="3" stroke={foil} strokeWidth="0.85" opacity="0.65" />
        <circle cx="24" cy="216" r="3" stroke={foil} strokeWidth="0.85" opacity="0.65" />
        <circle cx="156" cy="216" r="3" stroke={foil} strokeWidth="0.85" opacity="0.65" />
        <g transform="translate(90 78)" opacity="0.88">
          <circle cx="0" cy="0" r="24" stroke={foil} strokeWidth="1" />
          <circle cx="0" cy="0" r="18" stroke={foil} strokeWidth="0.7" strokeDasharray="3 2.5" />
          <circle cx="0" cy="0" r="9" stroke={foil} strokeWidth="0.85" />
          <circle cx="0" cy="0" r="2.5" fill={foil} />
        </g>
      </svg>
    );
  }

  // Books — Archival Library Cartouche & ledger rules
  return (
    <svg
      viewBox="0 0 180 240"
      fill="none"
      preserveAspectRatio="none"
      aria-hidden="true"
      style={{
        position: 'absolute',
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        width: '100%',
        height: '100%',
        pointerEvents: 'none',
      }}
    >
      <rect x="12" y="12" width="156" height="216" rx="2.5" stroke={borderTint} strokeWidth="1" />
      <line x1="22" y1="30" x2="158" y2="30" stroke={borderTint} strokeWidth="0.85" />
      <line x1="22" y1="214" x2="158" y2="214" stroke={borderTint} strokeWidth="0.85" />
      <g transform="translate(90 78)" opacity="0.86">
        <rect x="-32" y="-18" width="64" height="36" rx="4" stroke={foil} strokeWidth="1" />
        <rect x="-27" y="-13" width="54" height="26" rx="2" stroke={borderTint} strokeWidth="0.7" />
        <path d="M-12 -3 H12 M-8 4 H8" stroke={foil} strokeWidth="0.9" opacity="0.82" />
      </g>
    </svg>
  );
}

export const TadabburBookCover: React.FC<TadabburBookCoverProps> = ({
  bookId,
  title,
  arabicSubtitle,
  dir,
  langCode,
  fontFamily,
  testId,
  onClick,
}) => {
  const isRtl = dir === 'rtl';
  const spineEdge: 'left' | 'right' = isRtl ? 'right' : 'left';
  const mat = BOOK_MATERIALS[bookId];
  const isArabic = langCode === 'ar';
  const isUrdu = langCode === 'ur';
  const showSubtitle = arabicSubtitle.trim() !== title.trim();

  return (
    <button
      type="button"
      data-testid={testId}
      data-book-id={bookId}
      data-spine-edge={spineEdge}
      aria-label={showSubtitle ? `${title} — ${arabicSubtitle}` : title}
      onClick={onClick}
      className="tadabbur-book-btn"
    >
      <span
        className="tadabbur-book-volume"
        style={{
          borderRadius: isRtl ? '3px 9px 9px 3px' : '9px 3px 3px 9px',
        }}
      >
        {/* Layered warm off-white paper-edge strip on opening edge */}
        <span
          aria-hidden="true"
          className="tadabbur-book-pages"
          style={{
            left: isRtl ? 0 : 'auto',
            right: isRtl ? 'auto' : 0,
            borderRadius: isRtl ? '2px 0 0 2px' : '0 2px 2px 0',
            boxShadow: isRtl
              ? 'inset 1px 0 0 rgba(0,0,0,0.16)'
              : 'inset -1px 0 0 rgba(0,0,0,0.16)',
          }}
        />

        {/* Hardcover Leather / Cloth Face */}
        <span
          className="tadabbur-book-face"
          style={{
            background: mat.baseBg,
            left: isRtl ? 4 : 0,
            right: isRtl ? 0 : 4,
            borderRadius: isRtl ? '2px 8px 8px 2px' : '8px 2px 2px 8px',
          }}
        >
          {/* Subtle matte leather micro-texture overlay */}
          <span aria-hidden="true" className="tadabbur-book-grain" />

          {/* 3D Spine Edge & Raised Ribs */}
          <span
            aria-hidden="true"
            className="tadabbur-book-spine"
            style={{
              background: mat.spineBg,
              left: isRtl ? 'auto' : 0,
              right: isRtl ? 0 : 'auto',
              borderRadius: isRtl ? '0 8px 8px 0' : '8px 0 0 8px',
              boxShadow: isRtl
                ? 'inset 2px 0 3px rgba(0,0,0,0.45)'
                : 'inset -2px 0 3px rgba(0,0,0,0.45)',
            }}
          >
            {bookId === 'ahadith' || bookId === 'books' ? (
              <>
                <span className="tadabbur-spine-rib" style={{ top: '22%', backgroundColor: mat.borderTint }} />
                <span className="tadabbur-spine-rib" style={{ top: '42%', backgroundColor: mat.borderTint }} />
                <span className="tadabbur-spine-rib" style={{ top: '62%', backgroundColor: mat.borderTint }} />
                <span className="tadabbur-spine-rib" style={{ top: '80%', backgroundColor: mat.borderTint }} />
              </>
            ) : null}
          </span>

          {/* Debossed hinge groove */}
          <span
            aria-hidden="true"
            className="tadabbur-book-hinge"
            style={{
              left: isRtl ? 'auto' : 13,
              right: isRtl ? 13 : 'auto',
            }}
          />

          {/* Bespoke SVG Cover Ornamentation — explicit non-shorthand bounds to prevent LTR<->RTL rerender bugs */}
          <span
            aria-hidden="true"
            style={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              left: isRtl ? 0 : 12,
              right: isRtl ? 12 : 0,
              pointerEvents: 'none',
            }}
          >
            <BookOrnamentSvg
              bookId={bookId}
              foil={mat.foilColor}
              borderTint={mat.borderTint}
            />
          </span>

          {/* Cover Typography Plate (lower-center classical composition) */}
          <span
            className="tadabbur-book-plate"
            style={{
              paddingRight: isRtl ? 22 : 12,
              paddingLeft: isRtl ? 12 : 22,
            }}
          >
            <span
              className="tadabbur-book-title"
              lang={langCode}
              dir={dir}
              style={{
                color: mat.foilColor,
                fontFamily,
                fontSize: isUrdu
                  ? 'clamp(16px, 2vw, 20px)'
                  : isArabic
                  ? 'clamp(17px, 2vw, 21px)'
                  : 'clamp(15px, 1.7vw, 18px)',
                lineHeight: isUrdu ? 1.55 : 1.24,
              }}
            >
              {title}
            </span>

            {showSubtitle ? (
              <>
                <span
                  aria-hidden="true"
                  style={{
                    width: 30,
                    height: 1,
                    backgroundColor: mat.borderTint,
                    margin: '3px 0',
                  }}
                />
                <span
                  className="tadabbur-book-arabic"
                  dir="rtl"
                  lang="ar"
                  style={{ color: mat.foilMuted }}
                >
                  {arabicSubtitle}
                </span>
              </>
            ) : null}
          </span>
        </span>
      </span>
    </button>
  );
};

export default TadabburBookCover;
