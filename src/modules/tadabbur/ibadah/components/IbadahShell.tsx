/**
 * Taffarus Tadabbur — Ibadah Shell (`IbadahShell`)
 *
 * Complete Feature #1 Entry Container (Phases 1–4):
 *  - Wrapped in `IbadahErrorBoundary` with 1-tap `Reset Offline Cache & Reload`
 *  - Top segmented tab bar (`Duas & Azkar` | `Ibadah Guides`)
 *  - Sub-route state inside `Duas & Azkar`: `home` | `category/:id` | `sequence/:packKey` | `saved`
 *  - Sub-route state inside `Ibadah Guides`: `hub` | `detail` + `VariantSelectorSheet`
 *  - Inherits Taffarus's CSS custom properties (`--bg-surface`, `--bg-elevated`,
 *    `--text-primary`, `--text-secondary`, `--brand-accent`, `--brand-accent-muted`,
 *    `--border-subtle`) with clean obsidian-dark / paper-light fallbacks
 */

import React, { useCallback, useMemo, useState } from 'react';
import { ArrowLeft, BookOpen } from 'lucide-react';
import type {
  DuaCategoryId,
  DuaItem,
  GuideRecord,
  GuideVariantKey,
  IbadahPackV1,
} from '../types/ibadah.types';
import {
  getPrimaryTimeSlotDescriptor,
  type SalahTimesInput,
  type SequencePackKey,
} from '../utils/timeSlotResolver';
import type { IbadahStorageAdapter } from '../storage/ibadahDb';
import type { MushafStoreAdapter } from '../services/mushafPointerResolver';
import { useIbadahStore } from '../state/useIbadahStore';
import { IbadahErrorBoundary } from './IbadahErrorBoundary';
import { IBADAH_STYLES } from './ibadahStyles';
import { TimeContextStrip } from './duas/TimeContextStrip';
import { IbadahSearchBar } from './duas/IbadahSearchBar';
import { DUA_CATEGORY_META, DuaCategoryGrid } from './duas/DuaCategoryGrid';
import { DuaCard } from './duas/DuaCard';
import { DuaListView } from './duas/DuaListView';
import { GuidesHubView, buildMergedGuideCatalog } from './guides/GuidesHubView';
import { VariantSelectorSheet } from './guides/VariantSelectorSheet';
import { GuideDetailView, resolveGuideVariantKey } from './guides/GuideDetailView';

export type IbadahTabId = 'duas' | 'guides';

export type IbadahSubRoute =
  | { view: 'home' }
  | { view: 'category'; categoryId: DuaCategoryId }
  | { view: 'sequence'; packKey: SequencePackKey }
  | { view: 'saved' };

export type IbadahGuideSubRoute =
  | { view: 'hub' }
  | { view: 'detail'; guideId: string; variantKey: GuideVariantKey };

export interface IbadahShellProps {
  theme?: 'dark' | 'light';
  initialTab?: IbadahTabId;
  initialSubRoute?: IbadahSubRoute;
  initialGuideSubRoute?: IbadahGuideSubRoute;
  initialPack?: IbadahPackV1;
  onBackToHub?: () => void;
  onToggleTheme?: () => void;
  storage?: IbadahStorageAdapter;
  mushafAdapter?: MushafStoreAdapter;
  fetchImpl?: typeof fetch;
  manifestUrl?: string;
  salahTimes?: SalahTimesInput | null;
  now?: Date;
  enableBackgroundSync?: boolean;
  onSavedDuasSync?: (savedIds: string[], toggledId: string, isNowSaved: boolean) => void;
}

const SEQUENCE_LABELS: Record<SequencePackKey, { en: string; ur: string }> = {
  subah_azkar: { en: 'Subah Azkar', ur: 'صبح کے اذکار' },
  shaam_azkar: { en: 'Shaam Azkar', ur: 'شام کے اذکار' },
  sone_ki_duain: { en: 'Sone Ki Duain', ur: 'سونے کی دعائیں' },
  manzil: { en: 'Manzil & Ruqyah', ur: 'منزل و رقیہ' },
  wazifah_karimah: { en: 'Al-Wazifah al-Karimah', ur: 'الوظیفۃ الکریمہ' },
  six_kalimas: { en: '6 Kalimas & Iman', ur: '۶ کلمے اور ایمان' },
};

/**
 * Retained backward-compatible export from Phase 2.
 */
export const GuidesTabPlaceholder: React.FC = () => {
  return (
    <section
      aria-label="Ibadah Guides"
      data-testid="ibadah-guides-placeholder"
      className="ibadah-guides-placeholder"
    >
      <BookOpen size={24} strokeWidth={1.5} aria-hidden="true" className="ibadah-placeholder-icon" />
      <h2 className="ibadah-placeholder-title">Ibadah Guides</h2>
      <p className="ibadah-placeholder-meta">17 Hanafi Worship Guides</p>
    </section>
  );
};

const IbadahShellContent: React.FC<IbadahShellProps> = ({
  theme = 'dark',
  initialTab = 'duas',
  initialSubRoute = { view: 'home' },
  initialGuideSubRoute = { view: 'hub' },
  initialPack,
  onBackToHub,
  onToggleTheme,
  storage,
  mushafAdapter,
  fetchImpl,
  manifestUrl,
  salahTimes,
  now,
  enableBackgroundSync = false,
  onSavedDuasSync,
}) => {
  const [activeTab, setActiveTab] = useState<IbadahTabId>(initialTab);
  const [subRoute, setSubRoute] = useState<IbadahSubRoute>(initialSubRoute);
  const [guideRoute, setGuideRoute] = useState<IbadahGuideSubRoute>(initialGuideSubRoute);
  const [pendingVariantGuide, setPendingVariantGuide] = useState<GuideRecord | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');

  const store = useIbadahStore({
    initialPack,
    storage,
    mushafAdapter,
    fetchImpl,
    manifestUrl,
    salahTimes,
    now,
    enableBackgroundSync,
    onSavedDuasSync,
  });

  const primarySlot = useMemo(
    () => getPrimaryTimeSlotDescriptor(store.activeTimeSlot),
    [store.activeTimeSlot]
  );

  const primaryProgress = useMemo(
    () => store.getSequenceProgress(primarySlot.sequenceKey),
    [store, primarySlot.sequenceKey]
  );

  const mergedGuideCatalog = useMemo(
    () => buildMergedGuideCatalog(store.guides),
    [store.guides]
  );

  const activeGuide = useMemo<GuideRecord | null>(() => {
    if (guideRoute.view !== 'detail') return null;
    return mergedGuideCatalog.find((g) => g.id === guideRoute.guideId) ?? null;
  }, [guideRoute, mergedGuideCatalog]);

  const searchHits = useMemo(() => {
    const trimmed = searchQuery.trim();
    if (!trimmed) return [];
    return store.search(trimmed, { kind: 'dua', limit: 40 });
  }, [searchQuery, store]);

  const matchedDuas = useMemo<DuaItem[]>(() => {
    const out: DuaItem[] = [];
    for (const hit of searchHits) {
      if (hit.dua) out.push(hit.dua);
    }
    return out;
  }, [searchHits]);

  const handleOpenCategory = useCallback((categoryId: DuaCategoryId) => {
    setSubRoute({ view: 'category', categoryId });
  }, []);

  const handleOpenSequence = useCallback((packKey: SequencePackKey) => {
    setSubRoute({ view: 'sequence', packKey });
  }, []);

  const handleOpenSaved = useCallback(() => {
    setSubRoute({ view: 'saved' });
  }, []);

  const handleBackHome = useCallback(() => {
    setSubRoute({ view: 'home' });
  }, []);

  const handleClearSearch = useCallback(() => {
    setSearchQuery('');
  }, []);

  const handleSelectGuideCard = useCallback((guide: GuideRecord) => {
    if (guide.variantType === 'gender' || guide.variantType === 'janazah_deceased') {
      setPendingVariantGuide(guide);
      return;
    }
    const resolvedKey = resolveGuideVariantKey(guide, 'default');
    setGuideRoute({ view: 'detail', guideId: guide.id, variantKey: resolvedKey });
  }, []);

  const handleSelectSheetVariant = useCallback(
    (variantKey: GuideVariantKey) => {
      if (!pendingVariantGuide) return;
      const targetId = pendingVariantGuide.id;
      setPendingVariantGuide(null);
      setGuideRoute({ view: 'detail', guideId: targetId, variantKey });
    },
    [pendingVariantGuide]
  );

  const handleCloseVariantSheet = useCallback(() => {
    setPendingVariantGuide(null);
  }, []);

  const handleSwitchDetailVariant = useCallback((variantKey: GuideVariantKey) => {
    setGuideRoute((prev) =>
      prev.view === 'detail' ? { ...prev, variantKey } : prev
    );
  }, []);

  const handleBackToGuidesHub = useCallback(() => {
    setGuideRoute({ view: 'hub' });
  }, []);

  const themeVars = useMemo<React.CSSProperties>(() => {
    if (theme === 'light') {
      return {
        '--bg-surface': '#FAF9F6',
        '--bg-elevated': '#FFFFFF',
        '--bg-elevated-hover': '#F3F1EC',
        '--text-primary': '#1A1C1C',
        '--text-secondary': '#575B5E',
        '--brand-accent': '#155C59',
        '--brand-accent-muted': 'rgba(21, 92, 89, 0.10)',
        '--border-subtle': 'rgba(17, 18, 18, 0.10)',
      } as React.CSSProperties;
    }
    return {
      '--bg-surface': '#0A0B0C',
      '--bg-elevated': '#141416',
      '--bg-elevated-hover': '#1C1D20',
      '--text-primary': '#E5E5E7',
      '--text-secondary': '#9A9FA6',
      '--brand-accent': '#348888',
      '--brand-accent-muted': 'rgba(52, 136, 136, 0.16)',
      '--border-subtle': 'rgba(255, 255, 255, 0.08)',
    } as React.CSSProperties;
  }, [theme]);

  const activeListView = useMemo(() => {
    if (subRoute.view === 'category') {
      const meta = DUA_CATEGORY_META[subRoute.categoryId];
      return {
        mode: 'category' as const,
        title: meta.title.en,
        urduTitle: meta.title.ur,
        duas: store.getDuasByCategory(subRoute.categoryId),
      };
    }
    if (subRoute.view === 'sequence') {
      const label = SEQUENCE_LABELS[subRoute.packKey];
      return {
        mode: 'sequence' as const,
        title: label.en,
        urduTitle: label.ur,
        duas: store.getSequenceDuas(subRoute.packKey),
      };
    }
    if (subRoute.view === 'saved') {
      return {
        mode: 'saved' as const,
        title: 'Saved Duas',
        urduTitle: 'محفوظ دعائیں',
        duas: store.savedDuas,
      };
    }
    return null;
  }, [subRoute, store]);

  const isSearching = searchQuery.trim().length > 0;

  return (
    <div
      data-testid="ibadah-shell"
      data-theme={theme}
      data-active-tab={activeTab}
      className="ibadah-root"
      style={themeVars}
    >
      <style>{IBADAH_STYLES}</style>

      <div className="ibadah-container">
        {/* Top Bar + Segmented Tab Control */}
        <header className="ibadah-topbar">
          <div className="ibadah-topbar-row">
            <div className="ibadah-topbar-left">
              {onBackToHub ? (
                <button
                  type="button"
                  data-testid="ibadah-back-hub"
                  aria-label="Back to Tadabbur"
                  onClick={onBackToHub}
                  className="ibadah-icon-btn"
                >
                  <ArrowLeft size={16} strokeWidth={1.5} aria-hidden="true" />
                  <span>Tadabbur</span>
                </button>
              ) : null}
              <h1 className="ibadah-heading">Ibadah</h1>
            </div>

            {onToggleTheme ? (
              <button
                type="button"
                data-testid="ibadah-theme-toggle"
                aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                onClick={onToggleTheme}
                className="ibadah-theme-btn ibadah-theme-mobile-only"
              >
                {theme === 'dark' ? 'Light' : 'Dark'}
              </button>
            ) : null}
          </div>

          <div className="ibadah-topbar-right">
            <div
              role="tablist"
              aria-label="Ibadah Sections"
              className="ibadah-segmented"
            >
              <button
                type="button"
                role="tab"
                id="ibadah-tab-duas"
                aria-selected={activeTab === 'duas'}
                aria-controls="ibadah-panel-duas"
                data-testid="ibadah-tab-duas"
                onClick={() => setActiveTab('duas')}
                className={
                  activeTab === 'duas'
                    ? 'ibadah-seg-btn ibadah-seg-btn-active'
                    : 'ibadah-seg-btn'
                }
              >
                Duas &amp; Azkar
              </button>

              <button
                type="button"
                role="tab"
                id="ibadah-tab-guides"
                aria-selected={activeTab === 'guides'}
                aria-controls="ibadah-panel-guides"
                data-testid="ibadah-tab-guides"
                onClick={() => setActiveTab('guides')}
                className={
                  activeTab === 'guides'
                    ? 'ibadah-seg-btn ibadah-seg-btn-active'
                    : 'ibadah-seg-btn'
                }
              >
                Ibadah Guides
              </button>
            </div>

            {onToggleTheme ? (
              <button
                type="button"
                data-testid="ibadah-theme-toggle-desktop"
                aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                onClick={onToggleTheme}
                className="ibadah-theme-btn ibadah-theme-desktop-only"
              >
                {theme === 'dark' ? 'Light' : 'Dark'}
              </button>
            ) : null}
          </div>
        </header>

        {/* Tab Panels */}
        {activeTab === 'guides' ? (
          <main
            id="ibadah-panel-guides"
            role="tabpanel"
            aria-labelledby="ibadah-tab-guides"
            className="ibadah-panel"
          >
            {guideRoute.view === 'detail' && activeGuide ? (
              <GuideDetailView
                guide={activeGuide}
                selectedVariant={guideRoute.variantKey}
                prefs={store.prefs}
                onBack={handleBackToGuidesHub}
                onSelectVariant={handleSwitchDetailVariant}
                onIncreaseFont={store.increaseFontSize}
                onDecreaseFont={store.decreaseFontSize}
                onToggleUrdu={store.toggleShowUrdu}
                onToggleEnglish={store.toggleShowEnglish}
                onTogglePhonetics={store.toggleShowPhonetics}
              />
            ) : (
              <GuidesHubView
                guides={store.guides}
                onSelectGuide={handleSelectGuideCard}
              />
            )}

            {pendingVariantGuide ? (
              <VariantSelectorSheet
                guide={pendingVariantGuide}
                onSelectVariant={handleSelectSheetVariant}
                onClose={handleCloseVariantSheet}
              />
            ) : null}
          </main>
        ) : (
          <main
            id="ibadah-panel-duas"
            role="tabpanel"
            aria-labelledby="ibadah-tab-duas"
            className="ibadah-panel"
          >
            {activeListView ? (
              <DuaListView
                title={activeListView.title}
                urduTitle={activeListView.urduTitle}
                mode={activeListView.mode}
                duas={activeListView.duas}
                prefs={store.prefs}
                mushafResolver={store.mushafResolver}
                getRemainingCount={store.getRemainingCount}
                isDuaSaved={store.isDuaSaved}
                onBack={handleBackHome}
                onIncreaseFont={store.increaseFontSize}
                onDecreaseFont={store.decreaseFontSize}
                onToggleUrdu={store.toggleShowUrdu}
                onToggleEnglish={store.toggleShowEnglish}
                onTogglePhonetics={store.toggleShowPhonetics}
                onToggleSave={store.toggleSaveDua}
                onTapCount={store.decrementDuaCount}
                onResetCount={store.resetDuaCount}
                onResetPackProgress={store.resetPackProgress}
              />
            ) : (
              <div className="ibadah-home-stack">
                <TimeContextStrip
                  activeTimeSlot={store.activeTimeSlot}
                  primaryProgress={primaryProgress}
                  savedCount={store.savedDuaIds.length}
                  onOpenSequence={handleOpenSequence}
                  onOpenSaved={handleOpenSaved}
                />

                <IbadahSearchBar
                  query={searchQuery}
                  resultCount={matchedDuas.length}
                  onQueryChange={setSearchQuery}
                  onClear={handleClearSearch}
                />

                {isSearching ? (
                  <section
                    aria-label="Search Results"
                    data-testid="ibadah-search-results"
                    className="ibadah-card-stack"
                  >
                    {matchedDuas.length === 0 ? (
                      <div
                        data-testid="ibadah-search-empty"
                        className="ibadah-empty-state"
                      >
                        No matching duas.
                      </div>
                    ) : (
                      matchedDuas.map((dua) => (
                        <DuaCard
                          key={dua.id}
                          dua={dua}
                          prefs={store.prefs}
                          mushafResolver={store.mushafResolver}
                          remainingCount={store.getRemainingCount(dua)}
                          isSaved={store.isDuaSaved(dua.id)}
                          onIncreaseFont={store.increaseFontSize}
                          onDecreaseFont={store.decreaseFontSize}
                          onToggleUrdu={store.toggleShowUrdu}
                          onToggleEnglish={store.toggleShowEnglish}
                          onTogglePhonetics={store.toggleShowPhonetics}
                          onToggleSave={store.toggleSaveDua}
                          onTapCount={store.decrementDuaCount}
                          onResetCount={store.resetDuaCount}
                        />
                      ))
                    )}
                  </section>
                ) : (
                  <DuaCategoryGrid
                    counts={store.categoryCounts}
                    onSelectCategory={handleOpenCategory}
                  />
                )}
              </div>
            )}
          </main>
        )}
      </div>
    </div>
  );
};

export const IbadahShell: React.FC<IbadahShellProps> = (props) => {
  return (
    <IbadahErrorBoundary theme={props.theme ?? 'dark'} storage={props.storage}>
      <IbadahShellContent {...props} />
    </IbadahErrorBoundary>
  );
};


export default IbadahShell;
