/**
 * Taffarus Tadabbur — Realistic Physical 6-Book Covers
 *
 * Uses bespoke physical artwork in `/images/tadabbur-covers/*.webp` for Quran Shareef,
 * Ahadith, Fiqh & Masail, Ibadah, and Islamic Names, framed inside a tactile 3D
 * hardcover volume (3D spine crease, paper-edge strip, grounded shadow, hover lift).
 * Keeps restrained archival SVG binding only for `books` (no raster artwork supplied).
 */

import React from 'react';
import { ENCORE } from '../../../constants/encoreTheme';
import type { TadabburLanguageCode, TadabburTextDirection } from '../language/tadabburLanguageRegistry';

export type TadabburBookId =
  | 'quran'
  | 'ahadith'
  | 'fiqh'
  | 'ibadah'
  | 'names'
  | 'books';

export const TADABBUR_HUB_COVER_URLS: Partial<Record<TadabburBookId, string>> = {
  quran: '/images/tadabbur-covers/quran-shareef.webp',
  ahadith: '/images/tadabbur-covers/ahadith.webp',
  fiqh: '/images/tadabbur-covers/fiqh-masail.webp',
  ibadah: '/images/tadabbur-covers/ibadah.webp',
  names: '/images/tadabbur-covers/names.webp',
};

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

const FALLBACK_BOOKS_SPEC = {
  baseBg: 'linear-gradient(155deg, #203F47 0%, #183036 54%, #102227 100%)',
  spineBg: 'linear-gradient(90deg, #0C1A1E 0%, #24464F 55%, #12262B 100%)',
  foilColor: '#E1D2AE',
  foilMuted: 'rgba(225, 210, 174, 0.74)',
  borderTint: 'rgba(225, 210, 174, 0.36)',
};

function BooksFallbackOrnamentSvg({ foil, borderTint }: { foil: string; borderTint: string }) {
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
  const coverImage = TADABBUR_HUB_COVER_URLS[bookId];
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
          borderRadius: isRtl ? '4px 8px 8px 4px' : '8px 4px 4px 8px',
        }}
      >
        {/* Layered warm off-white paper-edge strip on opening edge */}
        <span
          aria-hidden="true"
          className="tadabbur-book-pages"
          style={{
            left: isRtl ? 0 : 'auto',
            right: isRtl ? 'auto' : 0,
            borderRadius: isRtl ? '4px 0 0 4px' : '0 4px 4px 0',
            boxShadow: isRtl
              ? 'inset 1px 0 0 rgba(0,0,0,0.16)'
              : 'inset -1px 0 0 rgba(0,0,0,0.16)',
          }}
        />

        {/* Hardcover Face: Real Bespoke Artwork or Fallback Archival Cloth */}
        <span
          className="tadabbur-book-face"
          style={{
            background: coverImage ? ENCORE.bgCharcoal : FALLBACK_BOOKS_SPEC.baseBg,
            left: isRtl ? 4 : 0,
            right: isRtl ? 0 : 4,
            borderRadius: isRtl ? '4px 8px 8px 4px' : '8px 4px 4px 8px',
          }}
        >
          {coverImage ? (
            <img
              src={coverImage}
              alt={title}
              loading="eager"
              decoding="async"
              style={{
                position: 'absolute',
                top: 0,
                right: 0,
                bottom: 0,
                left: 0,
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                display: 'block',
                pointerEvents: 'none',
              }}
            />
          ) : (
            <>
              <span aria-hidden="true" className="tadabbur-book-grain" />
              <span
                aria-hidden="true"
                className="tadabbur-book-spine"
                style={{
                  background: FALLBACK_BOOKS_SPEC.spineBg,
                  left: isRtl ? 'auto' : 0,
                  right: isRtl ? 0 : 'auto',
                  borderRadius: isRtl ? '0 8px 8px 0' : '8px 0 0 8px',
                  boxShadow: isRtl
                    ? 'inset 2px 0 3px rgba(0,0,0,0.45)'
                    : 'inset -2px 0 3px rgba(0,0,0,0.45)',
                }}
              >
                <span className="tadabbur-spine-rib" style={{ top: '22%', backgroundColor: FALLBACK_BOOKS_SPEC.borderTint }} />
                <span className="tadabbur-spine-rib" style={{ top: '42%', backgroundColor: FALLBACK_BOOKS_SPEC.borderTint }} />
                <span className="tadabbur-spine-rib" style={{ top: '62%', backgroundColor: FALLBACK_BOOKS_SPEC.borderTint }} />
                <span className="tadabbur-spine-rib" style={{ top: '80%', backgroundColor: FALLBACK_BOOKS_SPEC.borderTint }} />
              </span>
              <span
                aria-hidden="true"
                className="tadabbur-book-hinge"
                style={{
                  left: isRtl ? 'auto' : 13,
                  right: isRtl ? 13 : 'auto',
                }}
              />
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
                <BooksFallbackOrnamentSvg
                  foil={FALLBACK_BOOKS_SPEC.foilColor}
                  borderTint={FALLBACK_BOOKS_SPEC.borderTint}
                />
              </span>
              <span
                className="tadabbur-book-plate"
                style={{
                  paddingRight: isRtl ? 20 : 12,
                  paddingLeft: isRtl ? 12 : 20,
                }}
              >
                <span
                  className="tadabbur-book-title"
                  lang={langCode}
                  dir={dir}
                  style={{
                    color: FALLBACK_BOOKS_SPEC.foilColor,
                    fontFamily,
                    fontSize: isUrdu
                      ? 'clamp(16px, 2vw, 20px)'
                      : isArabic
                      ? 'clamp(18px, 2vw, 20px)'
                      : 'clamp(16px, 1.7vw, 18px)',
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
                        backgroundColor: FALLBACK_BOOKS_SPEC.borderTint,
                        margin: '4px 0',
                      }}
                    />
                    <span
                      className="tadabbur-book-arabic"
                      dir="rtl"
                      lang="ar"
                      style={{ color: FALLBACK_BOOKS_SPEC.foilMuted }}
                    >
                      {arabicSubtitle}
                    </span>
                  </>
                ) : null}
              </span>
            </>
          )}

          {/* Subtle binding hinge shading over left/right spine edge so the hardcover feels tactile */}
          {coverImage ? (
            <span
              aria-hidden="true"
              style={{
                position: 'absolute',
                top: 0,
                bottom: 0,
                left: isRtl ? 'auto' : 0,
                right: isRtl ? 0 : 'auto',
                width: 12,
                pointerEvents: 'none',
                background: isRtl
                  ? 'linear-gradient(270deg, rgba(0,0,0,0.42) 0%, rgba(255,255,255,0.10) 45%, transparent 100%)'
                  : 'linear-gradient(90deg, rgba(0,0,0,0.42) 0%, rgba(255,255,255,0.10) 45%, transparent 100%)',
              }}
            />
          ) : null}
        </span>
      </span>

      {/* Localized Shelf Label beneath hardcover so cover calligraphy stays 100% unobstructed */}
      <span
        className="tadabbur-book-caption"
        lang={langCode}
        dir={dir}
        style={{ fontFamily }}
      >
        {title}
      </span>
    </button>
  );
};

export default TadabburBookCover;
