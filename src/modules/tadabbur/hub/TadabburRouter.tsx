/**
 * Taffarus Tadabbur — Subpath-Agnostic Hub Router
 *
 * Supports running both:
 *  - Embedded inside Taffarus Explore at `/tadabbur/*` (default `basePath = '/tadabbur'`)
 *  - Spun off standalone at root `/*` (`basePath = '/'`)
 *
 * Routes:
 *  - `/`                         -> TadabburHubScreen (3-row minimal dashboard)
 *  - `/quran`                    -> Existing TadabburQuranReader (restores via resolveStartupTarget)
 *  - `/quran/:surah/:ayah?`      -> Existing TadabburQuranReader at exact Surah/Ayah
 *  - `/:surah/:ayah?`            -> Legacy / 20-hour reminder deep-link straight to Mushaf
 *  - `/hadith` & `/hadith/*`     -> HadithPlaceholderShell (Phase C mount point)
 *  - `/masail` & `/masail/*`     -> MasailPlaceholderShell (Phase B mount point)
 *  - `/saved/:vaultType`         -> SavedVaultScreen ('quran' | 'hadith' | 'masail')
 *
 * Zero Mushaf Layout Regression:
 *  - Never wraps `<TadabburQuranReader />` in an extra `overflow-y: auto` container.
 */

import React, { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { ENCORE } from '../../../constants/encoreTheme';
import {
  TadabburDirScope,
  useTadabburLanguage,
} from '../../../context/TadabburLanguageContext';
import { useLawaih } from '../../../context/LawaihContext';
import { TADABBUR_PALETTE, type TadabburColorScheme } from '../tadabburState';
import { TadabburHubScreen } from './TadabburHubScreen';
import { SavedVaultScreen } from './SavedVaultScreen';
import { findFallbackMasailById } from '../masail/masailFallbackCatalog';
import type { NamesCategorySlug } from '../localized/tadabburLocalizedContent';
import type { NamesHiddenFilterState } from '../phase5KnowledgeLogic';
import type { Book } from '../../../types/catalog';
import { IdentifyQuranModal } from '../identify/IdentifyQuranModal';
import {
  joinTadabburPath,
  parseTadabburHubRoute,
  type TadabburHubRoute,
} from './routeParser';

// Code-split each classical module so initial Tadabbur Hub load stays lightweight
const ClassicalQuranIndexScreen = lazy(() =>
  import('../quran/ClassicalQuranIndexScreen').then((m) => ({
    default: m.ClassicalQuranIndexScreen,
  }))
);
const ClassicalQuranReaderScreen = lazy(() =>
  import('../quran/ClassicalQuranReaderScreen').then((m) => ({
    default: m.ClassicalQuranReaderScreen,
  }))
);
const ClassicalHadithIndexScreen = lazy(() =>
  import('../hadith/ClassicalHadithIndexScreen').then((m) => ({
    default: m.ClassicalHadithIndexScreen,
  }))
);
const ClassicalHadithReaderScreen = lazy(() =>
  import('../hadith/ClassicalHadithReaderScreen').then((m) => ({
    default: m.ClassicalHadithReaderScreen,
  }))
);
const ClassicalFiqhIndexScreen = lazy(() =>
  import('../fiqh/ClassicalFiqhIndexScreen').then((m) => ({
    default: m.ClassicalFiqhIndexScreen,
  }))
);
const ClassicalFiqhReaderScreen = lazy(() =>
  import('../fiqh/ClassicalFiqhReaderScreen').then((m) => ({
    default: m.ClassicalFiqhReaderScreen,
  }))
);
const MasailPdfDeepViewer = lazy(() =>
  import('../masail/MasailPdfDeepViewer').then((m) => ({
    default: m.MasailPdfDeepViewer,
  }))
);
const ClassicalIbadahIndexScreen = lazy(() =>
  import('../ibadah/ClassicalIbadahIndexScreen').then((m) => ({
    default: m.ClassicalIbadahIndexScreen,
  }))
);
const ClassicalIbadahReaderScreen = lazy(() =>
  import('../ibadah/ClassicalIbadahReaderScreen').then((m) => ({
    default: m.ClassicalIbadahReaderScreen,
  }))
);
const ClassicalNamesIndexScreen = lazy(() =>
  import('../names/ClassicalNamesIndexScreen').then((m) => ({
    default: m.ClassicalNamesIndexScreen,
  }))
);
const ClassicalNamesReaderScreen = lazy(() =>
  import('../names/ClassicalNamesReaderScreen').then((m) => ({
    default: m.ClassicalNamesReaderScreen,
  }))
);
const ClassicalBooksIndexScreen = lazy(() =>
  import('../books/ClassicalBooksIndexScreen').then((m) => ({
    default: m.ClassicalBooksIndexScreen,
  }))
);
const ClassicalBookReaderScreen = lazy(() =>
  import('../books/ClassicalBookReaderScreen').then((m) => ({
    default: m.ClassicalBookReaderScreen,
  }))
);
const HalalScannerShell = lazy(() =>
  import('../halal-scanner/components/HalalScannerShell').then((m) => ({
    default: m.HalalScannerShell,
  }))
);

export { joinTadabburPath, parseTadabburHubRoute, type TadabburHubRoute };

export interface TadabburRouterProps {
  basePath?: string;
  apiBaseUrl?: string;
  packBaseUrl?: string;
  subPath?: string;
  theme: TadabburColorScheme;
  onToggleTheme: () => void;
  onNavigateApp?: (path: string) => void;
  onOpenCompanionTools?: (initialTab?: 'salah' | 'tasbih' | 'hijri') => void;
  onExitToHost: () => void;
  onPauseHostAudio?: () => Promise<void> | void;
  onPlayExternalTrack?: (trackId: string, startSec: number) => Promise<void> | void;
  requestWakeLock?: () => Promise<() => void>;
}

export const TadabburRouter: React.FC<TadabburRouterProps> = ({
  basePath = '/tadabbur',
  apiBaseUrl,
  packBaseUrl,
  subPath = '/',
  theme,
  onToggleTheme,
  onNavigateApp,
  onOpenCompanionTools,
  onExitToHost,
  onPauseHostAudio,
  onPlayExternalTrack,
  requestWakeLock,
}) => {
  const palette = TADABBUR_PALETTE[theme];
  const { dict, isRtl } = useTadabburLanguage();
  const { catalog } = useLawaih();
  const isEmbedded = basePath !== '/' && Boolean(basePath);
  const [identifyOpen, setIdentifyOpen] = useState<boolean>(false);
  const [identifyJumpNonce, setIdentifyJumpNonce] = useState<number>(0);
  const [namesInitialFilters, setNamesInitialFilters] = useState<
    Partial<NamesHiddenFilterState> | undefined
  >(undefined);
  const [selectedBookCache, setSelectedBookCache] = useState<Book | null>(null);

  const locationSearch = typeof window !== 'undefined' ? window.location.search : '';
  const route = useMemo(() => {
    return parseTadabburHubRoute(subPath, locationSearch);
  }, [subPath, locationSearch]);

  // Transparently normalize any legacy /masail URL to /fiqh without breaking history
  useEffect(() => {
    if (typeof window === 'undefined' || !window.history?.replaceState) return;
    const p = window.location.pathname;
    if (p === '/masail' || p.startsWith('/masail/')) {
      window.history.replaceState(
        null,
        '',
        `/fiqh${p.slice('/masail'.length)}${window.location.search}`
      );
    } else if (p === '/tadabbur/masail' || p.startsWith('/tadabbur/masail/')) {
      window.history.replaceState(
        null,
        '',
        `/tadabbur/fiqh${p.slice('/tadabbur/masail'.length)}${window.location.search}`
      );
    }
  }, [subPath]);

  const navigateRelative = useCallback(
    (relativePath: string) => {
      const target = joinTadabburPath(basePath, relativePath);
      if (onNavigateApp) {
        onNavigateApp(target);
      } else if (typeof window !== 'undefined') {
        window.history.pushState(null, '', target);
        window.dispatchEvent(new PopStateEvent('popstate'));
      }
    },
    [basePath, onNavigateApp]
  );

  const handleOpenIdentify = useCallback(() => {
    setIdentifyOpen(true);
  }, []);

  const handleCloseIdentify = useCallback(() => {
    setIdentifyOpen(false);
  }, []);

  const handleIdentifyMatchNavigate = useCallback(
    (target: { surah: number; ayah: number; word?: number }) => {
      setIdentifyJumpNonce((n) => n + 1);
      navigateRelative(`/${target.surah}/${target.ayah}?from=identify`);
    },
    [navigateRelative]
  );

  const handleBackToHub = useCallback(() => {
    navigateRelative('/');
  }, [navigateRelative]);

  const handleBackToExplore = useCallback(() => {
    if (onNavigateApp && isEmbedded) {
      onNavigateApp('/');
    } else {
      onExitToHost();
    }
  }, [onNavigateApp, isEmbedded, onExitToHost]);

  // Resolve book for `/tadabbur/books/:bookSlug`
  const activeTadabburBook = useMemo<Book | null>(() => {
    if (route.kind !== 'books' || !route.bookSlug) return null;
    if (selectedBookCache && selectedBookCache.id === route.bookSlug) {
      return selectedBookCache;
    }
    const found = (catalog?.books ?? []).find((b) => b.id === route.bookSlug);
    return found ?? null;
  }, [route, selectedBookCache, catalog?.books]);

  // Resolve Fiqh category when a direct maslaId or categorySlug deep-link arrives
  const resolvedFiqhTarget = useMemo(() => {
    if (route.kind !== 'masail') return null;
    if (!route.maslaId) return null;
    const lookupId = route.focusMaslaId || route.maslaId;
    const byId = findFallbackMasailById(lookupId);
    if (byId) {
      return { categorySlug: byId.category_slug, focusMaslaId: byId.id };
    }
    return {
      categorySlug: route.maslaId,
      focusMaslaId: route.focusMaslaId,
    };
  }, [route]);

  return (
    <TadabburDirScope
      testId="tadabbur-shell"
      style={{
        height: isEmbedded ? '100%' : '100dvh',
        flex: 1,
        minHeight: 0,
        width: '100%',
        backgroundColor: palette.bg,
        color: palette.text,
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        fontFamily: ENCORE.fontSans,
        transition: 'background-color 180ms cubic-bezier(0.2, 0, 0, 1), color 180ms cubic-bezier(0.2, 0, 0, 1)',
      }}
    >
      <div
        data-theme={theme}
        data-route-kind={route.kind}
        style={{
          flex: 1,
          minHeight: 0,
          width: '100%',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
      <Suspense
        fallback={
          <div
            style={{
              flex: 1,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: palette.bg,
              color: palette.textSecondary,
              fontSize: 13,
            }}
          >
            {dict.loading}
          </div>
        }
      >
      {route.kind === 'hub' || route.kind === 'engine_test' ? (
        <TadabburHubScreen
          theme={theme}
          isEmbedded={isEmbedded}
          onBackToExplore={handleBackToExplore}
          onNavigateRelative={navigateRelative}
          onNavigateApp={onNavigateApp}
          onOpenCompanionTools={onOpenCompanionTools}
          onToggleTheme={onToggleTheme}
          onOpenIdentify={handleOpenIdentify}
        />
      ) : route.kind === 'saved' ? (
        <SavedVaultScreen
          vaultType={route.vaultType}
          theme={theme}
          onBackToHub={handleBackToHub}
          onNavigateRelative={navigateRelative}
        />
      ) : route.kind === 'hadith_book' ? (
        <ClassicalHadithIndexScreen
          initialBookSlug={route.bookSlug}
          onBackToHub={handleBackToHub}
          onSelectBookRoute={(slug) => navigateRelative(`/hadith/book/${encodeURIComponent(slug)}`)}
          onOpenChapter={(slug, chapterId) =>
            navigateRelative(
              `/hadith/book/${encodeURIComponent(slug)}/chapter/${encodeURIComponent(chapterId)}`
            )
          }
          onOpenHadith={(slug, hadithNumber) =>
            navigateRelative(
              `/hadith/${encodeURIComponent(slug)}/${encodeURIComponent(hadithNumber)}`
            )
          }
        />
      ) : route.kind === 'hadith_chapter' ? (
        <ClassicalHadithReaderScreen
          bookSlug={route.bookSlug}
          chapterId={route.chapterId}
          onBackToBookIndex={(slug) => navigateRelative(`/hadith/book/${encodeURIComponent(slug)}`)}
          onNavigateChapter={(slug, chapterId) =>
            navigateRelative(
              `/hadith/book/${encodeURIComponent(slug)}/chapter/${encodeURIComponent(chapterId)}`
            )
          }
        />
      ) : route.kind === 'hadith' && route.bookSlug && route.hadithNumber ? (
        <ClassicalHadithReaderScreen
          bookSlug={route.bookSlug}
          anchorHadithNumber={route.hadithNumber}
          onBackToBookIndex={(slug) => navigateRelative(`/hadith/book/${encodeURIComponent(slug)}`)}
          onNavigateChapter={(slug, chapterId) =>
            navigateRelative(
              `/hadith/book/${encodeURIComponent(slug)}/chapter/${encodeURIComponent(chapterId)}`
            )
          }
        />
      ) : route.kind === 'hadith' ? (
        <ClassicalHadithIndexScreen
          onBackToHub={handleBackToHub}
          onSelectBookRoute={(slug) => navigateRelative(`/hadith/book/${encodeURIComponent(slug)}`)}
          onOpenChapter={(slug, chapterId) =>
            navigateRelative(
              `/hadith/book/${encodeURIComponent(slug)}/chapter/${encodeURIComponent(chapterId)}`
            )
          }
          onOpenHadith={(slug, hadithNumber) =>
            navigateRelative(
              `/hadith/${encodeURIComponent(slug)}/${encodeURIComponent(hadithNumber)}`
            )
          }
        />
      ) : route.kind === 'masail' && resolvedFiqhTarget ? (
        <ClassicalFiqhReaderScreen
          categorySlug={resolvedFiqhTarget.categorySlug}
          focusMaslaId={resolvedFiqhTarget.focusMaslaId}
          onBackToIndex={() => navigateRelative('/fiqh')}
          onSelectCategory={(slug) => navigateRelative(`/fiqh/${encodeURIComponent(slug)}`)}
          onOpenPdfViewer={(relUrl) => navigateRelative(relUrl)}
        />
      ) : route.kind === 'masail' ? (
        <ClassicalFiqhIndexScreen
          onBackToHub={handleBackToHub}
          onOpenTopic={(categorySlug, focusMaslaId) =>
            navigateRelative(
              focusMaslaId
                ? `/fiqh/${encodeURIComponent(categorySlug)}?masla=${encodeURIComponent(focusMaslaId)}`
                : `/fiqh/${encodeURIComponent(categorySlug)}`
            )
          }
        />
      ) : route.kind === 'masail_pdf' ? (
        <MasailPdfDeepViewer
          theme={theme}
          pdfId={route.pdfId}
          targetPage={route.page}
          endPage={route.endPage}
          bboxRaw={route.bboxRaw}
          overflowBboxRaw={route.overflowBboxRaw}
          maslaId={route.maslaId}
          printedPage={route.printedPage}
          bookTitle={route.bookTitle}
          r2Key={route.r2Key}
          returnTo={route.returnTo}
          onNavigateRelative={navigateRelative}
        />
      ) : route.kind === 'ibadah' && route.sectionType && route.sectionId ? (
        <ClassicalIbadahReaderScreen
          sectionType={route.sectionType}
          sectionId={route.sectionId}
          focusItemId={route.focusItemId}
          onBackToIndex={() => navigateRelative('/ibadah')}
          onSelectSection={(secType, secId) =>
            navigateRelative(
              `/ibadah/${secType === 'guide' ? 'guide' : 'dua'}/${encodeURIComponent(secId)}`
            )
          }
        />
      ) : route.kind === 'ibadah' ? (
        <ClassicalIbadahIndexScreen
          onBackToHub={handleBackToHub}
          onOpenSection={(secType, secId, focusId) =>
            navigateRelative(
              `/ibadah/${secType === 'guide' ? 'guide' : 'dua'}/${encodeURIComponent(secId)}${
                focusId ? `?item=${encodeURIComponent(focusId)}` : ''
              }`
            )
          }
        />
      ) : route.kind === 'names' && route.categorySlug ? (
        <ClassicalNamesReaderScreen
          categorySlug={route.categorySlug as NamesCategorySlug}
          initialFilters={namesInitialFilters}
          onBackToIndex={() => {
            setNamesInitialFilters(undefined);
            navigateRelative('/names');
          }}
          onSelectCategory={(slug) => {
            setNamesInitialFilters(undefined);
            navigateRelative(`/names/${encodeURIComponent(slug)}`);
          }}
        />
      ) : route.kind === 'names' ? (
        <ClassicalNamesIndexScreen
          onBackToHub={handleBackToHub}
          onOpenCategory={(slug, filters) => {
            setNamesInitialFilters(filters);
            navigateRelative(`/names/${encodeURIComponent(slug)}`);
          }}
        />
      ) : route.kind === 'books' && activeTadabburBook ? (
        <ClassicalBookReaderScreen
          book={activeTadabburBook}
          fromTadabburHub
          onBack={() => navigateRelative('/books')}
        />
      ) : route.kind === 'books' ? (
        <ClassicalBooksIndexScreen
          initialSubject={route.subject}
          fromTadabburHub
          onBack={handleBackToHub}
          onOpenBook={(book) => {
            setSelectedBookCache(book);
            navigateRelative(`/books/${encodeURIComponent(book.id)}`);
          }}
        />
      ) : route.kind === 'halal_scanner' ? (
        <div
          style={
            {
              flex: 1,
              minHeight: 0,
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
              '--bg-surface': palette.bg,
              '--bg-elevated': palette.surface,
              '--text-primary': palette.text,
              '--text-secondary': palette.textSecondary,
              '--brand-accent': ENCORE.accentPrimary,
              '--border-subtle': palette.border,
            } as React.CSSProperties
          }
        >
          <header
            style={{
              height: 48,
              flexShrink: 0,
              padding: '0 clamp(16px, 3vw, 24px)',
              borderBottom: `1px solid ${palette.border}`,
              backgroundColor: palette.bg,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              boxSizing: 'border-box',
            }}
          >
            <button
              type="button"
              data-testid="tadabbur-back-hub"
              aria-label="Back to Tadabbur Hub"
              onClick={handleBackToHub}
              style={{
                background: 'transparent',
                border: 'none',
                padding: '8px 4px',
                color: palette.textSecondary,
                fontSize: 13,
                fontWeight: 500,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                whiteSpace: 'nowrap',
              }}
            >
              <span aria-hidden="true">{isRtl ? '→' : '←'}</span>
              <span>{dict.tadabbur}</span>
            </button>

            <button
              type="button"
              data-testid="tadabbur-theme-toggle"
              aria-label={theme === 'dark' ? dict.light : dict.dark}
              onClick={onToggleTheme}
              style={{
                height: 32,
                padding: '0 12px',
                borderRadius: 6,
                border: `1px solid ${palette.border}`,
                backgroundColor: palette.surface,
                color: palette.textSecondary,
                fontSize: 12,
                fontWeight: 500,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                whiteSpace: 'nowrap',
              }}
            >
              <span>{theme === 'dark' ? dict.light : dict.dark}</span>
            </button>
          </header>

          <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', width: '100%' }}>
            <HalalScannerShell />
          </div>
        </div>
      ) : route.kind === 'quran' &&
        (route.surah !== undefined ||
          route.ayah !== undefined ||
          route.page !== undefined ||
          route.fromReminder ||
          route.fromIdentify) ? (
        /* Flagship Classical Printed Mushaf Reader (zero double header!) */
        <ClassicalQuranReaderScreen
          key={
            route.fromIdentify
              ? `identify-${route.surah ?? 1}-${route.ayah ?? 1}-${identifyJumpNonce}`
              : 'classical-quran-reader'
          }
          initialSurah={route.surah ?? 1}
          initialAyah={route.ayah}
          packBaseUrl={packBaseUrl}
          onBackToIndex={() => navigateRelative('/quran')}
          onNavigateSurah={(surah, ayah) =>
            navigateRelative(ayah ? `/quran/${surah}/${ayah}` : `/quran/${surah}`)
          }
          onPauseHostAudio={onPauseHostAudio}
        />
      ) : (
        /* Flagship Classical Paginated Quran Index (114 Surahs + Deep Search) */
        <ClassicalQuranIndexScreen
          onBackToHub={handleBackToHub}
          onOpenSurah={(surah, ayah) =>
            navigateRelative(ayah ? `/quran/${surah}/${ayah}` : `/quran/${surah}`)
          }
        />
      )}

      </Suspense>

      <IdentifyQuranModal
        open={identifyOpen}
        onClose={handleCloseIdentify}
        apiBaseUrl={apiBaseUrl}
        onPauseExternalAudio={onPauseHostAudio}
        requestWakeLock={requestWakeLock}
        onNavigateToAyah={handleIdentifyMatchNavigate}
        onPlayExternalTrack={onPlayExternalTrack}
      />
      </div>
    </TadabburDirScope>
  );
};

export default TadabburRouter;
