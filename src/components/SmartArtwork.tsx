import React, { useEffect, useRef, useState } from 'react';
import {
  Image,
  ImageStyle,
  Platform,
  StyleProp,
  StyleSheet,
  View,
  ViewStyle,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { isRtlText } from '../constants/encoreTheme';
import { toDisplayImageUri } from '../services/artworkResolver';
import { getCategoryThumbnail } from '../data/categoryThumbnails';
import {
  isWatermarkedCoverUrl,
  normalizeAuthorName,
  normalizeBookTitle,
  resolveScholarAvatar,
  splitBilingualTitle,
} from '../utils/catalogHygiene';
import { LAWAIH_TOKENS } from '../theme/tokens';
import { SolarIcon } from './icons/SolarIcons';

export type ArtworkVariant = 'auto' | 'category' | 'track' | 'book' | 'scholar';

interface SmartArtworkProps {
  uri?: string | null;
  title?: string;
  subtitle?: string;
  subject?: string;
  categoryHint?: string | null;
  seedId?: string | null;
  scholarAvatarUri?: string | null;
  variant?: ArtworkVariant;
  size?: number;
  height?: number;
  fill?: boolean;
  borderRadius?: number;
  isPortrait?: boolean;
  suppressFallbackText?: boolean;
  style?: StyleProp<ViewStyle>;
  imageStyle?: StyleProp<ImageStyle>;
}

// 16 strictly monochrome editorial track palettes (unique luminance & contrast pick per track.id)
const EDITORIAL_TRACK_PALETTES: Array<{ bg: [string, string]; accent: string }> = [
  { bg: ['#262626', '#0D0D0D'], accent: LAWAIH_TOKENS.accentPrimary },
  { bg: ['#303030', '#121212'], accent: '#FFFFFF' },
  { bg: ['#383838', '#141414'], accent: '#E5E5E5' },
  { bg: ['#1F1F1F', '#0A0A0A'], accent: '#D4D4D4' },
  { bg: ['#404040', '#1A1A1A'], accent: '#F5F5F5' },
  { bg: ['#2B2B2B', '#0F0F0F'], accent: '#FFFFFF' },
  { bg: ['#333333', '#141414'], accent: '#E0E0E0' },
  { bg: ['#212121', '#080808'], accent: '#EBEBEB' },
  { bg: ['#3D3D3D', '#171717'], accent: '#FFFFFF' },
  { bg: ['#292929', '#0E0E0E'], accent: '#D9D9D9' },
  { bg: ['#363636', '#141414'], accent: '#F0F0F0' },
  { bg: ['#1C1C1C', '#050505'], accent: '#E5E5E5' },
  { bg: ['#424242', '#1C1C1C'], accent: '#FFFFFF' },
  { bg: ['#2E2E2E', '#111111'], accent: '#DEDEDE' },
  { bg: ['#3B3B3B', '#161616'], accent: '#F5F5F5' },
  { bg: ['#242424', '#0C0C0C'], accent: '#FFFFFF' },
];

// Cloth and foil bindings for books whose scans have no usable front cover.
const BOOKBINDING_PALETTES = [
  { spine: '#102826', cover: ['#25625c', '#113634'], foil: '#f4d990' },
  { spine: '#391823', cover: ['#824252', '#481c29'], foil: '#f7dda0' },
  { spine: '#15253b', cover: ['#375677', '#1d2c49'], foil: '#efe0ba' },
  { spine: '#402915', cover: ['#8e5d35', '#563316'], foil: '#ffedb4' },
  { spine: '#262c19', cover: ['#555d32', '#31381c'], foil: '#f1dfad' },
];

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h >>> 0);
}

function getFallbackIconName(
  isCircle: boolean,
  hint: string
): React.ComponentProps<typeof Ionicons>['name'] {
  if (isCircle) return 'person-outline';
  if (/quran|surah|tilawat|book|kutub|fiqh|tafsir/i.test(hint)) return 'book-outline';
  if (/radio|live|haram|makkah|madinah/i.test(hint)) return 'radio-outline';
  if (/naat|nasheed|hamd|salam|manqabat|vocals/i.test(hint)) return 'mic-outline';
  if (/dua|azkar|sabah|masaa|ramzan|tasbih/i.test(hint)) return 'moon-outline';
  return 'mic-outline';
}

export const SmartArtwork: React.FC<SmartArtworkProps> = ({
  uri,
  title,
  subtitle,
  subject,
  categoryHint,
  seedId,
  scholarAvatarUri,
  variant = 'auto',
  size = 56,
  height,
  fill = false,
  borderRadius = 6,
  isPortrait = false,
  suppressFallbackText = false,
  style,
  imageStyle,
}) => {
  const boxHeight = height ?? size;
  const webWidth = fill ? '100%' : size;
  const webHeight = fill ? '100%' : boxHeight;
  const isCircle = variant === 'scholar' || isPortrait || borderRadius >= size / 2;
  const isBookCard =
    variant === 'book' ||
    (!isCircle && boxHeight > size * 1.2);
  const isTrackCard = variant === 'track';
  const isCategoryTile = variant === 'category';

  const canonicalScholarRaw = isCircle
    ? resolveScholarAvatar({ id: seedId, slug: categoryHint, avatar_url: uri })
    : uri;
  const rawBlockedBook = isBookCard && isWatermarkedCoverUrl(uri, title);
  const primaryUri = rawBlockedBook ? null : toDisplayImageUri(canonicalScholarRaw);
  const scholarPhotoUri = toDisplayImageUri(
    scholarAvatarUri
      ? resolveScholarAvatar({ id: seedId, slug: categoryHint, avatar_url: scholarAvatarUri })
      : null
  );

  // Use matched stock category photography ONLY for explicit category tiles (Quick-Picks,
  // Browse All, Category headers) — NEVER reuse stock photos across individual books or tracks.
  const matchedStockUri =
    !primaryUri && isCategoryTile && !isBookCard && !isTrackCard && !isCircle && Platform.OS === 'web'
      ? getCategoryThumbnail(categoryHint || title, `${title || ''} ${subtitle || ''}`)
      : null;

  // Clean Spotify-style zero-text artwork: use episode cover_url when available,
  // otherwise use the scholar's real portrait photo full-bleed (Home shelves already
  // enforce max 1 track per scholar so every card in a row has a distinct photo).
  const effectiveUri = primaryUri || (isTrackCard ? scholarPhotoUri : null) || matchedStockUri;
  const usingScholarPhoto = !primaryUri && isTrackCard && Boolean(scholarPhotoUri);

  const [retryDirect, setRetryDirect] = useState(false);
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    setRetryDirect(false);
    setFailed(false);
    setLoaded(false);
  }, [effectiveUri]);

  const directHttpsFallback = (() => {
    if (!effectiveUri || !effectiveUri.startsWith('/api/img?url=')) return null;
    try {
      const raw = decodeURIComponent(effectiveUri.slice('/api/img?url='.length));
      return /^https:\/\//i.test(raw) ? raw : null;
    } catch {
      return null;
    }
  })();

  const activeSrc = retryDirect && directHttpsFallback ? directHttpsFallback : effectiveUri;
  const showFallback = !activeSrc || failed;

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth > 0) {
      setLoaded(true);
      return;
    }
    if (!activeSrc || !isBookCard) return;
    // Prevent slow/stalled third-party book cover scans from keeping an image pending forever
    const timer = setTimeout(() => {
      if (!imgRef.current || !imgRef.current.complete || imgRef.current.naturalWidth === 0) {
        setFailed(true);
      }
    }, 7500);
    return () => clearTimeout(timer);
  }, [activeSrc, isBookCard]);

  const handleImageError = () => {
    if (!retryDirect && directHttpsFallback) {
      setRetryDirect(true);
      setLoaded(false);
    } else {
      setFailed(true);
    }
  };

  // Enforce top-center framing for scholar circles, portraits, Wikipedia/Wikimedia, and YouTube avatars
  // so faces and imamahs/turbans are never clipped at the top edge.
  const useTopCrop =
    isCircle ||
    usingScholarPhoto ||
    Boolean(
      (uri || scholarAvatarUri) &&
        /wikimedia\.org|wikipedia\.org|googleusercontent\.com|ggpht\.com/i.test(
          `${uri || ''} ${scholarAvatarUri || ''}`
        )
    );

  const seed =
    isBookCard && seedId
      ? String(seedId)
      : `${seedId || ''}|${title || ''}|${subtitle || ''}|${categoryHint || ''}`;
  const hash = hashSeed(seed);

  const renderEditorialBookCover = (asUnderlay = false) => {
    const pal = BOOKBINDING_PALETTES[hash % BOOKBINDING_PALETTES.length];
    const rtl = isRtlText(title || '');
    const isTiny = size < 72;
    const cleanSubject = (
      subject ||
      (categoryHint && categoryHint !== 'books' ? categoryHint : '') ||
      'SUNNI KUTUB'
    )
      .toUpperCase()
      .slice(0, 18);
    const authorLine = normalizeAuthorName((subtitle || '').split('·')[0].trim(), 'Classical Scholar');
    const cleanBookTitle = normalizeBookTitle(title, 'Sunni Manuscript');
    const bilingualParts = splitBilingualTitle(cleanBookTitle);

    return (
      <div
        aria-hidden={asUnderlay ? 'true' : undefined}
        style={{
          position: asUnderlay ? 'absolute' : 'relative',
          inset: asUnderlay ? 0 : undefined,
          width: asUnderlay ? '100%' : webWidth,
          height: asUnderlay ? '100%' : webHeight,
          borderRadius,
          overflow: 'hidden',
          flexShrink: 0,
          background: `linear-gradient(145deg, ${pal.cover[0]} 0%, ${pal.cover[1]} 100%)`,
          border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: isTiny ? '6px 6px 6px 10px' : '14px 12px 12px 18px',
          boxSizing: 'border-box',
        }}
      >
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            top: 0,
            bottom: 0,
            left: 0,
            width: isTiny ? 5 : 10,
            backgroundColor: pal.spine,
            borderRight: '1px solid rgba(255,255,255,0.12)',
          }}
        />
        {!isTiny ? (
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              top: 7,
              right: 7,
              bottom: 7,
              left: 14,
              border: `1px solid ${pal.foil}40`,
              borderRadius: Math.max(2, borderRadius - 2),
              pointerEvents: 'none',
            }}
          />
        ) : null}

        {isTiny ? (
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <svg width="20" height="20" viewBox="0 0 40 40" fill="none" aria-hidden="true">
              <rect x="9" y="9" width="22" height="22" rx="2" stroke={pal.foil} strokeWidth="1.6" />
              <rect
                x="9"
                y="9"
                width="22"
                height="22"
                rx="2"
                transform="rotate(45 20 20)"
                stroke={pal.foil}
                strokeWidth="1.6"
              />
              <circle cx="20" cy="20" r="3" fill={pal.foil} />
            </svg>
          </div>
        ) : (
          <>
            <div
              style={{
                color: pal.foil,
                fontSize: 11,
                fontWeight: 600,
                letterSpacing: 1,
                textTransform: 'uppercase',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {cleanSubject}
            </div>

            {bilingualParts ? (
              <div style={{ marginTop: 8, marginBottom: 8, display: 'flex', flexDirection: 'column', gap: 4 }}>
                <bdi
                  dir="ltr"
                  style={{
                    color: '#FFFFFF',
                    fontSize: 13,
                    fontWeight: 600,
                    lineHeight: 1.25,
                    textAlign: 'left',
                    unicodeBidi: 'isolate',
                    fontFamily: LAWAIH_TOKENS.fontSans,
                    display: '-webkit-box',
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: 'vertical',
                    overflow: 'hidden',
                  }}
                >
                  {bilingualParts.latin}
                </bdi>
                <bdi
                  dir="rtl"
                  style={{
                    color: pal.foil,
                    fontSize: 14,
                    fontWeight: 600,
                    lineHeight: 1.6,
                    textAlign: 'right',
                    unicodeBidi: 'isolate',
                    fontFamily: "'Noto Naskh Arabic', 'Noto Nastaliq Urdu', sans-serif",
                    fontSynthesis: 'none',
                    display: '-webkit-box',
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: 'vertical',
                    overflow: 'hidden',
                  }}
                >
                  {bilingualParts.rtl}
                </bdi>
              </div>
            ) : (
              <div
                dir="auto"
                style={{
                  color: '#FFFFFF',
                  fontSize: rtl ? 16 : 14,
                  fontWeight: 600,
                  lineHeight: rtl ? 1.55 : 1.28,
                  textAlign: rtl ? 'right' : 'left',
                  unicodeBidi: 'plaintext',
                  fontFamily: rtl
                    ? "'Noto Naskh Arabic', 'Noto Nastaliq Urdu', sans-serif"
                    : LAWAIH_TOKENS.fontSans,
                  display: '-webkit-box',
                  WebkitLineClamp: 4,
                  WebkitBoxOrient: 'vertical',
                  overflow: 'hidden',
                  marginTop: 8,
                  marginBottom: 8,
                }}
              >
                {cleanBookTitle}
              </div>
            )}

            <div
              dir="auto"
              style={{
                borderTop: `1px solid ${pal.foil}44`,
                paddingTop: 8,
                color: 'rgba(255,255,255,0.78)',
                fontSize: 11,
                fontWeight: 600,
                unicodeBidi: 'plaintext',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {authorLine}
            </div>
          </>
        )}
      </div>
    );
  };

  const portraitFallback = isCircle && Platform.OS === 'web' ? (
    <div aria-hidden="true" style={{ width: webWidth, height: webHeight, borderRadius,
      overflow: 'hidden', flexShrink: 0, color: LAWAIH_TOKENS.textSubdued,
      backgroundColor: LAWAIH_TOKENS.bgSurface }}>
      <svg viewBox="0 0 80 80" width="100%" height="100%" fill="none" stroke="currentColor">
        <g transform="translate(40 40)" opacity=".27">
          {[0, 22.5, 45, 67.5].map(angle => (
            <rect key={angle} x="-28" y="-28" width="56" height="56" rx="4"
              transform={'rotate(' + angle + ')'} strokeWidth=".7" />
          ))}
        </g>
        <g strokeWidth="2.4" strokeLinecap="round">
          {[9, 18, 30, 15, 24, 13, 7].map((n, i) => {
            const half = (n + ((hash >>> (i * 4)) & 7)) / 2;
            return <path key={i} d={'M' + (22 + i * 6) + ' ' + (40 - half) + 'v' + (2 * half)} />;
          })}
        </g>
      </svg>
    </div>
  ) : null;

  if (!showFallback && activeSrc) {
    if (Platform.OS === 'web') {
      const fadeUntilLoaded = isCircle || isBookCard;
      return (
        <div
          style={{
            width: webWidth,
            height: webHeight,
            borderRadius,
            overflow: 'hidden',
            backgroundColor: isCircle ? LAWAIH_TOKENS.bgElevated : LAWAIH_TOKENS.bgEditorial,
            flexShrink: 0,
            position: 'relative',
          }}
        >
          {isCircle ? (
            <div style={{ position: 'absolute', inset: 0 }}>{portraitFallback}</div>
          ) : isBookCard ? (
            renderEditorialBookCover(true)
          ) : null}
          <img
            ref={imgRef}
            key={activeSrc}
            src={activeSrc}
            alt={title || subtitle || 'Taffarus artwork'}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onLoad={() => setLoaded(true)}
            onError={handleImageError}
            style={{
              position: 'relative',
              zIndex: 1,
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              objectPosition: useTopCrop ? 'top center' : 'center',
              display: 'block',
              borderRadius,
              opacity: fadeUntilLoaded ? (loaded ? 1 : 0) : 1,
              transition: fadeUntilLoaded ? 'opacity 180ms cubic-bezier(0.2, 0, 0, 1)' : undefined,
            }}
          />
        </div>
      );
    }

    return (
      <View
        style={[
          styles.wrap,
          { width: size, height: boxHeight, borderRadius },
          style,
        ]}
      >
        <Image
          key={activeSrc}
          source={{ uri: activeSrc }}
          style={[{ width: '100%', height: '100%', borderRadius }, imageStyle]}
          resizeMode="cover"
          onError={() => setFailed(true)}
        />
      </View>
    );
  }

  // ============================================================================
  // UNIQUE PER-BOOK TYPOGRAPHIC HARDCOVER BINDING (seeded by book.id)
  // ============================================================================
  if (Platform.OS === 'web' && isBookCard) {
    return renderEditorialBookCover(false);
  }

  // ============================================================================
  // UNIQUE PER-TRACK EDITORIAL COVER (seeded by track.id + optional scholar badge)
  // ============================================================================
  const pal = EDITORIAL_TRACK_PALETTES[hash % EDITORIAL_TRACK_PALETTES.length];
  const iconName = getFallbackIconName(isCircle, seed);
  const iconSize = Math.max(20, Math.min(44, Math.round(size * 0.36)));

  if (Platform.OS === 'web' && isCircle) return portraitFallback;

  // Minimal high-craft typographic fallback cover (zero geometric clipart SVGs, zero inner double border)
  if (Platform.OS === 'web') {
    const isTiny = size < 64;
    const rawLabel = (title || subtitle || 'Taffarus').trim();
    const monogram = rawLabel
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0])
      .join('')
      .toUpperCase() || 'L';
    const eyebrow = (subtitle || categoryHint || '').trim();
    const tonalSurfaces = [
      LAWAIH_TOKENS.bgSurface,
      LAWAIH_TOKENS.bgElevated,
      LAWAIH_TOKENS.bgCharcoal,
      LAWAIH_TOKENS.bgEditorial,
    ];
    const surfaceBg = tonalSurfaces[Math.abs(hash) % tonalSurfaces.length];

    const fallbackSolarName =
      isBookCard || /book|quran|tafsir|fiqh|hadith/i.test(categoryHint || '')
        ? 'book-bookmark'
        : 'headphones';
    const richGradients = [
      'radial-gradient(circle at 25% 20%, #244038 0%, #162220 58%, #0E1514 100%)',
      'radial-gradient(circle at 25% 20%, #2B2440 0%, #1A1626 58%, #100E18 100%)',
      'radial-gradient(circle at 25% 20%, #3A2C1D 0%, #231A12 58%, #14100B 100%)',
      'radial-gradient(circle at 25% 20%, #1E3242 0%, #131E29 58%, #0D141C 100%)',
    ];
    const richGradientBg = richGradients[Math.abs(hash) % richGradients.length];

    if (suppressFallbackText) {
      return (
        <div
          aria-hidden="true"
          style={{
            width: webWidth,
            height: webHeight,
            borderRadius,
            overflow: 'hidden',
            position: 'relative',
            flexShrink: 0,
            background: richGradientBg,
            border: 'none',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxSizing: 'border-box',
          }}
        >
          <SolarIcon
            name={fallbackSolarName}
            weight="BoldDuotone"
            size={Math.max(24, Math.min(48, Math.round(size * 0.28)))}
            color="rgba(255,255,255,0.86)"
          />
        </div>
      );
    }

    return (
      <div
        style={{
          width: webWidth,
          height: webHeight,
          borderRadius,
          overflow: 'hidden',
          position: 'relative',
          flexShrink: 0,
          background: isTiny ? richGradientBg : surfaceBg,
          border: 'none',
          display: 'flex',
          flexDirection: 'column',
          alignItems: isTiny ? 'center' : 'flex-start',
          justifyContent: isTiny ? 'center' : 'flex-end',
          padding: isTiny ? 0 : Math.max(12, Math.round(size * 0.085)),
          boxSizing: 'border-box',
        }}
      >
        {isTiny ? (
          <SolarIcon
            name={fallbackSolarName}
            weight="BoldDuotone"
            size={Math.max(18, Math.min(28, Math.round(size * 0.44)))}
            color="rgba(255,255,255,0.88)"
          />
        ) : (
          <div style={{ width: '100%', maxWidth: '100%', minWidth: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column', gap: 4 }}>
            {eyebrow ? (
              <div
                dir="auto"
                style={{
                  color: LAWAIH_TOKENS.textSecondary,
                  fontSize: 11,
                  fontWeight: 600,
                  letterSpacing: '0.08em',
                  textTransform: 'uppercase',
                  display: '-webkit-box',
                  WebkitLineClamp: 2,
                  WebkitBoxOrient: 'vertical',
                  overflow: 'hidden',
                  wordBreak: 'break-word',
                  unicodeBidi: 'plaintext',
                }}
              >
                {eyebrow}
              </div>
            ) : null}
            <div
              dir="auto"
              style={{
                color: LAWAIH_TOKENS.textHeading,
                fontSize: Math.max(13, Math.min(16, Math.round(size * 0.085))),
                fontWeight: 600,
                lineHeight: 1.25,
                letterSpacing: '-0.015em',
                unicodeBidi: 'plaintext',
                display: '-webkit-box',
                WebkitLineClamp: 2,
                WebkitBoxOrient: 'vertical',
                overflow: 'hidden',
                wordBreak: 'break-word',
              }}
            >
              {rawLabel}
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <LinearGradient
      colors={[LAWAIH_TOKENS.bgEditorial, LAWAIH_TOKENS.bgVoid]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={[
        styles.fallback,
        {
          width: size,
          height: boxHeight,
          borderRadius,
        },
        style,
      ]}
    >
      <Ionicons name={iconName} size={iconSize} color={LAWAIH_TOKENS.textSecondary} />
    </LinearGradient>
  );
};

const styles = StyleSheet.create({
  wrap: {
    overflow: 'hidden',
    backgroundColor: LAWAIH_TOKENS.bgEditorial,
  },
  fallback: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: LAWAIH_TOKENS.borderSubtle,
  },
});
