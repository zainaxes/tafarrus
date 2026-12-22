/**
 * Taffarus Tadabbur — Realistic Physical 6-Book Covers
 *
 * Unified white-and-gold illuminated covers for all 6 shelf volumes, with archival cloth fallback if an image fails to load.
 */

import React from 'react';
import { TactilePressable } from '../../../motion';
import type { TadabburLanguageCode, TadabburTextDirection } from '../language/tadabburLanguageRegistry';

export type TadabburBookId =
  | 'quran'
  | 'ahadith'
  | 'fiqh'
  | 'ibadah'
  | 'names'
  | 'books';

export const TADABBUR_HUB_COVER_URLS: Partial<Record<TadabburBookId, string>> = {
  quran: '/images/tadabbur-covers/quran-shareef.webp?v=2',
  ahadith: '/images/tadabbur-covers/ahadith.webp?v=2',
  fiqh: '/images/tadabbur-covers/fiqh-masail.webp?v=2',
  ibadah: '/images/tadabbur-covers/ibadah.webp?v=2',
  names: '/images/tadabbur-covers/names.webp?v=2',
  books: '/images/tadabbur-covers/books.webp?v=2',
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
  baseBg: 'linear-gradient(155deg, #364e6a 0%, #203756 54%, #15243b 100%)',
  spineBg: 'linear-gradient(90deg, rgba(0,0,0,.6), rgba(255,255,255,.06) 55%, rgba(0,0,0,.35))',
  foilColor: '#ffe3a1',
  foilMuted: 'rgba(250, 219, 158, 0.82)',
  borderTint: 'rgba(250, 219, 158, 0.45)',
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
      <g transform="translate(90 75)" stroke={foil}>
        {[0, 22.5, 45, 67.5].map(angle => (
          <rect key={angle} x="-24" y="-24" width="48" height="48" rx="2" transform={'rotate(' + angle + ')'} strokeWidth=".8" />
        ))}
        <circle r="19" strokeWidth=".6" />
        {[0, 45, 90, 135].map(angle => (
          <ellipse key={angle} rx="5" ry="16" transform={'rotate(' + angle + ')'} strokeWidth=".8" />
        ))}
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
  const [imageFailed, setImageFailed] = React.useState(false);
  const [imageLoaded, setImageLoaded] = React.useState(false);
  const imgRef = React.useRef<HTMLImageElement | null>(null);
  const coverImage = !imageFailed && TADABBUR_HUB_COVER_URLS[bookId];
  React.useEffect(() => {
    if (imgRef.current && imgRef.current.complete && imgRef.current.naturalWidth > 0) {
      setImageLoaded(true);
    }
  }, [coverImage]);
  const isArabic = langCode === 'ar';
  const isUrdu = langCode === 'ur';
  const showSubtitle = arabicSubtitle.trim() !== title.trim();

  return (
    <TactilePressable
      scaleTo="subtle"
      haptic="light"
      testID={testId}
      accessibilityRole="button"
      accessibilityLabel={showSubtitle ? `${title} — ${arabicSubtitle}` : title}
      onPress={onClick}
      style={{ width: '100%' }}
    >
      <span
        data-book-id={bookId}
        data-spine-edge={spineEdge}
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

        {/* Hardcover Face: Matte #141416 skeleton + smooth 180ms cover fade-in (zero white flash) */}
        <span
          className="tadabbur-book-face"
          style={{
            background: coverImage ? '#141416' : bookId === 'ahadith'
              ? 'linear-gradient(135deg, #733841, #4a1926 70%, #381420)'
              : FALLBACK_BOOKS_SPEC.baseBg,
            left: isRtl ? 4 : 0,
            right: isRtl ? 0 : 4,
            borderRadius: isRtl ? '4px 8px 8px 4px' : '8px 4px 4px 8px',
          }}
        >
          {coverImage ? (
            <img
              ref={imgRef}
              src={coverImage}
              onLoad={() => setImageLoaded(true)}
              onError={() => setImageFailed(true)}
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
                opacity: imageLoaded ? 1 : 0,
                transition: 'opacity 180ms ease',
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
                width: 10,
                pointerEvents: 'none',
                background: isRtl
                  ? 'linear-gradient(270deg, rgba(0,0,0,0.22) 0%, rgba(255,255,255,0.08) 45%, transparent 100%)'
                  : 'linear-gradient(90deg, rgba(0,0,0,0.22) 0%, rgba(255,255,255,0.08) 45%, transparent 100%)',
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
      </span>
    </TactilePressable>
  );
};

export default TadabburBookCover;
