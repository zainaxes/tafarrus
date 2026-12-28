/**
 * Taffarus Tadabbur — Classical Paginated Quran Surah Index & Deep Search (Phase 4)
 *
 * Renders all 114 authentic Surahs inside `ClassicalBookShell` + `OrnamentalBookFrame`
 * with zero vertical scrollbars, adaptive 2-column desktop / 1-column mobile pagination,
 * instant direct verse jump (e.g. `2:255`, `18:10`, `٢:٢٥٥`), Surah filtering, and
 * full-Quran Ayah keyword search across all 6,236 verified Ayahs.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Download } from 'lucide-react';
import { useTadabburLanguage } from '../../../context/TadabburLanguageContext';
import {
  ClassicalBookShell,
  ClassicalBottomPaginationBar,
  ClassicalIndexTopBar,
  ClassicalPageTransition,
  OrnamentalBookFrame,
  useBookPageGestures,
  useDynamicIndexPagination,
  useReaderTheme,
  type ClassicalIndexEntry,
  type PageNavAction,
} from '../classical-engine';
import {
  loadFullQuranBundle,
  loadSurahsMeta,
  type FullQuranBundle,
  type SurahMeta,
} from '../realCorpusService';
import {
  searchQuranIndexAndAyahs,
  type QuranAyahSearchHit,
} from '../phase4FlagshipLogic';
import { useUnifiedReadingProgress } from '../progress/useUnifiedReadingProgress';
import { useVaultLibrary } from '../../../features/vault/useVault';
import { JUZ_NAMES_AR, toEasternIndic } from './MushafPageView';
import { UI_CHROME_FONT } from './quranTypography';
import { SurahDownloadModal } from './SurahDownloadModal';
import {
  surahOfflineStore,
  type OfflineSurahRecord,
} from './storage/surahOfflineStore';
import './quranReaderPolish.css';

export interface ClassicalQuranIndexScreenProps {
  onBackToHub: () => void;
  onOpenSurah: (
    surah: number,
    ayah?: number,
    opts?: { translation?: string; reciter?: string }
  ) => void;
  packBaseUrl?: string;
}

type QuranIndexItem =
  | { kind: 'direct_jump'; surah: number; ayah: number; meta: SurahMeta }
  | { kind: 'surah'; meta: SurahMeta }
  | { kind: 'ayah_hit'; hit: QuranAyahSearchHit };

const ARABIC_DISPLAY_FONT = "'Amiri', 'Scheherazade New', 'Noto Naskh Arabic', serif";

export const ClassicalQuranIndexScreen: React.FC<ClassicalQuranIndexScreenProps> = ({
  onBackToHub,
  onOpenSurah,
  packBaseUrl,
}) => {
  const { language, dir, dict, formatNumber } = useTadabburLanguage();
  const { theme: paperTheme, setTheme: setPaperTheme } = useReaderTheme();

  const [surahs, setSurahs] = useState<SurahMeta[]>([]);
  const [bundle, setBundle] = useState<FullQuranBundle | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [turnDirection, setTurnDirection] = useState<PageNavAction>('next');
  const [indexTab, setIndexTab] = useState<'surahs' | 'paras' | 'bookmarks'>('surahs');
  const [downloadTarget, setDownloadTarget] = useState<SurahMeta | null>(null);
  const [offlineMap, setOfflineMap] = useState<Record<number, OfflineSurahRecord>>(() => {
    const next: Record<number, OfflineSurahRecord> = {};
    for (const r of surahOfflineStore.getAllSurahs()) next[r.surah] = r;
    return next;
  });
  const { activePosition } = useUnifiedReadingProgress();
  const vault = useVaultLibrary({ tab: 'tadabbur', tadabburSub: 'ayah' });
  const quranBookmarks = vault.filteredItems;

  useEffect(() => {
    return surahOfflineStore.subscribe((list) => {
      const next: Record<number, OfflineSurahRecord> = {};
      for (const r of list) next[r.surah] = r;
      setOfflineMap(next);
    });
  }, []);

  // Load all 114 Surahs immediately from local verified metadata (with offline fallback)
  useEffect(() => {
    let active = true;
    loadSurahsMeta()
      .then((list) => {
        if (!active) return;
        setSurahs(list);
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        const saved = surahOfflineStore.getAllSurahs().map((r) => r.meta);
        if (saved.length > 0) setSurahs(saved);
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Load full 6,236-Ayah Quran bundle lazily when user searches
  useEffect(() => {
    if (!searchQuery.trim() || bundle) return;
    let active = true;
    loadFullQuranBundle()
      .then((loaded) => {
        if (active) setBundle(loaded);
      })
      .catch(() => {
        // Surah filter still works seamlessly offline
      });
    return () => {
      active = false;
    };
  }, [searchQuery, bundle]);

  const searchResult = useMemo(
    () =>
      searchQuranIndexAndAyahs({
        query: searchQuery,
        surahs,
        bundle,
        preferredLang: language,
        maxAyahMatches: 84,
      }),
    [searchQuery, surahs, bundle, language]
  );

  const indexItems = useMemo<QuranIndexItem[]>(() => {
    const list: QuranIndexItem[] = [];
    if (searchResult.directJump) {
      list.push({
        kind: 'direct_jump',
        surah: searchResult.directJump.surah,
        ayah: searchResult.directJump.ayah,
        meta: searchResult.directJump.meta,
      });
    }
    for (const meta of searchResult.surahMatches) {
      list.push({ kind: 'surah', meta });
    }
    for (const hit of searchResult.ayahMatches) {
      list.push({ kind: 'ayah_hit', hit });
    }
    return list;
  }, [searchResult]);

  const wrappedIndexEntries = useMemo<ClassicalIndexEntry<QuranIndexItem>[]>(
    () =>
      indexItems.map((item) => {
        if (item.kind === 'direct_jump') {
          return {
            id: `jump-${item.surah}-${item.ayah}`,
            anchorId: `jump-${item.surah}-${item.ayah}`,
            primaryTitle: `${item.meta.name_en} ${item.surah}:${item.ayah}`,
            data: item,
          };
        }
        if (item.kind === 'surah') {
          return {
            id: `surah-${item.meta.surah}`,
            anchorId: `surah-${item.meta.surah}`,
            number: item.meta.surah,
            primaryTitle: item.meta.name_en,
            secondaryTitle: item.meta.name_ar,
            data: item,
          };
        }
        return {
          id: `ayah-hit-${item.hit.surah}-${item.hit.ayah}`,
          anchorId: `ayah-hit-${item.hit.surah}-${item.hit.ayah}`,
          primaryTitle: `${item.hit.surah}:${item.hit.ayah}`,
          data: item,
        };
      }),
    [indexItems]
  );

  const hasAyahHits = searchResult.ayahMatches.length > 0;

  const pagination = useDynamicIndexPagination<QuranIndexItem>({
    items: wrappedIndexEntries,
    searchQuery: '',
    filterKey: searchQuery.trim(),
    rowHeightPx: hasAyahHits ? 84 : 64,
    enableTwoColumnsOnDesktop: !hasAyahHits,
  });

  const handleNextPage = useCallback(() => {
    setTurnDirection('next');
    pagination.nextPage();
  }, [pagination]);

  const handlePrevPage = useCallback(() => {
    setTurnDirection('prev');
    pagination.prevPage();
  }, [pagination]);

  const handleJumpPage = useCallback(
    (p: number) => {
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

  const handleSearchChange = useCallback((q: string) => {
    setSearchQuery(q);
  }, []);

  const formatRevelation = (raw: string): string => {
    const low = String(raw || '').toLowerCase();
    if (low.includes('medin') || low.includes('madin') || low.includes('madan')) {
      return dict.madani;
    }
    return dict.makki;
  };

  return (
    <ClassicalBookShell
      paperTheme={paperTheme}
      testId="classical-quran-index-shell"
      topBar={
        <ClassicalIndexTopBar
          onBack={onBackToHub}
          backLabel={dict.back}
          searchQuery={searchQuery}
          onSearchChange={handleSearchChange}
          searchPlaceholder={dict.searchQuranPlaceholder}
          paperTheme={paperTheme}
          onSelectPaperTheme={setPaperTheme}
        />
      }
      bottomBar={null}
    >
      <div
        data-testid="classical-quran-index-frame"
        className="tquran-scroll-lane"
        dir={dir}
        style={{
          flex: 1,
          minHeight: 0,
          width: '100%',
          overflowY: 'auto',
          overflowX: 'hidden',
          padding: '16px clamp(16px, 3vw, 28px) 32px',
          boxSizing: 'border-box',
          fontFamily: UI_CHROME_FONT,
        }}
      >
        <div
          style={{
            maxWidth: 1200,
            margin: '0 auto',
            display: 'flex',
            flexDirection: 'column',
            gap: 16,
          }}
        >
          {/* Silk-Ribbon Resume Bar */}
          {activePosition && activePosition.module === 'quran' ? (
            <button
              type="button"
              data-testid="quran-index-resume-bar"
              onClick={() => {
                const m = /^(\d+):(\d+)$/.exec(String(activePosition.itemId || ''));
                if (m) onOpenSurah(Number(m[1]), Number(m[2]));
                else onOpenSurah(1);
              }}
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                padding: '12px 16px',
                borderRadius: 4,
                backgroundColor: 'var(--paper-surface)',
                border: 'none',
                color: 'var(--paper-ink)',
                cursor: 'pointer',
                textAlign: 'start',
                fontFamily: UI_CHROME_FONT,
              }}
            >
              <div>
                <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--paper-ink-muted)', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                  {dict.continueReading}
                </div>
                <div style={{ fontSize: 14, fontWeight: 600, marginTop: 2 }}>
                  {activePosition.title}{activePosition.subtitle ? ` · ${activePosition.subtitle}` : ''}
                </div>
              </div>
              <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--paper-ink)' }}>→</span>
            </button>
          ) : null}

          <div
            style={{
              display: 'flex',
              alignItems: 'baseline',
              justifyContent: 'space-between',
              gap: 12,
              paddingBottom: 4,
            }}
          >
            <h1
              style={{
                margin: 0,
                fontSize: 28,
                fontWeight: 700,
                letterSpacing: '-0.02em',
                color: 'var(--taffarus-text-heading, var(--paper-ink))',
              }}
            >
              {dict.quran}
            </h1>
            <span
              data-testid="quran-index-dynamic-count"
              style={{
                fontSize: 13,
                fontWeight: 600,
                color: 'var(--taffarus-text-secondary, var(--paper-ink-muted))',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {indexTab === 'paras'
                ? `${formatNumber(30)} Paras`
                : indexTab === 'bookmarks'
                ? `${formatNumber(quranBookmarks.length)} ${quranBookmarks.length === 1 ? 'Bookmark' : 'Bookmarks'}`
                : `${formatNumber(searchResult.surahMatches.length)} ${searchResult.surahMatches.length === 1 ? 'Surah' : 'Surahs'}`}
            </span>
          </div>

          {/* Clean Underline Tabs: Surahs (114) | Paras (30) | Bookmarks */}
          <div className="tqindex-tabs" role="tablist" aria-label="Quran index views">
            <button
              type="button"
              role="tab"
              aria-selected={indexTab === 'surahs'}
              data-active={indexTab === 'surahs' ? 'true' : 'false'}
              data-testid="quran-index-tab-surahs"
              className="tqindex-tab"
              onClick={() => setIndexTab('surahs')}
            >
              Surahs ({formatNumber(surahs.length || 114)})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={indexTab === 'paras'}
              data-active={indexTab === 'paras' ? 'true' : 'false'}
              data-testid="quran-index-tab-paras"
              className="tqindex-tab"
              onClick={() => setIndexTab('paras')}
            >
              Paras ({formatNumber(30)})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={indexTab === 'bookmarks'}
              data-active={indexTab === 'bookmarks' ? 'true' : 'false'}
              data-testid="quran-index-tab-bookmarks"
              className="tqindex-tab"
              onClick={() => setIndexTab('bookmarks')}
            >
              Bookmarks ({formatNumber(quranBookmarks.length)})
            </button>
          </div>

          {indexTab === 'paras' ? (
            <div
              data-testid="quran-index-paras-grid"
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(min(260px, 100%), 1fr))',
                gap: 12,
                width: '100%',
              }}
            >
              {JUZ_NAMES_AR.map((jName, idx) => {
                const juzNum = idx + 1;
                const startSurah = surahs.find((s) => s.juz_start === juzNum)?.surah || Math.max(1, Math.min(114, Math.round((juzNum - 1) * 3.8 + 1)));
                return (
                  <button
                    key={juzNum}
                    type="button"
                    data-testid={`quran-para-card-${juzNum}`}
                    className="taffarus-surah-card"
                    onClick={() => onOpenSurah(startSurah, 1)}
                    style={{
                      padding: '14px 16px',
                      borderRadius: 4,
                      border: 'none',
                      backgroundColor: 'var(--taffarus-bg-editorial, var(--paper-surface))',
                      color: 'var(--taffarus-text-primary, var(--paper-ink))',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                      fontFamily: UI_CHROME_FONT,
                      textAlign: 'start',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <span style={{ width: 34, height: 34, borderRadius: 4, backgroundColor: 'var(--taffarus-bg-charcoal, #252525)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
                        {formatNumber(juzNum)}
                      </span>
                      <div>
                        <div style={{ fontSize: 14, fontWeight: 600 }}>Para {formatNumber(juzNum)}</div>
                        <div style={{ fontSize: 12, color: 'var(--paper-ink-muted)' }}>Juz {toEasternIndic(juzNum)}</div>
                      </div>
                    </div>
                    <span dir="rtl" lang="ar" style={{ fontFamily: "'Scheherazade New', 'Amiri Quran', serif", fontSize: 20 }}>
                      {jName}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : indexTab === 'bookmarks' ? (
            quranBookmarks.length === 0 ? (
              <div style={{ padding: '48px 0', textAlign: 'center', color: 'var(--paper-ink-muted)', fontSize: 14 }}>
                No Quran bookmarks yet
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(280px, 100%), 1fr))', gap: 12 }}>
                {quranBookmarks.map((bm) => {
                  const m = /^surah:(\d+):ayah:(\d+)$/.exec(bm.entity_id);
                  const s = m ? Number(m[1]) : 1;
                  const a = m ? Number(m[2]) : 1;
                  return (
                    <button
                      key={bm.entity_id}
                      type="button"
                      onClick={() => onOpenSurah(s, a)}
                      style={{
                        padding: '14px 16px',
                        borderRadius: 4,
                        border: 'none',
                        backgroundColor: 'var(--paper-surface)',
                        color: 'var(--paper-ink)',
                        cursor: 'pointer',
                        textAlign: 'start',
                        fontFamily: UI_CHROME_FONT,
                      }}
                    >
                      <div style={{ fontSize: 14, fontWeight: 600 }}>{bm.snapshot.title}</div>
                      {bm.snapshot.excerpt ? (
                        <div dir="rtl" lang="ar" style={{ marginTop: 6, fontSize: 18, lineHeight: 1.9, fontFamily: "'Scheherazade New', 'Amiri Quran', serif" }}>
                          {bm.snapshot.excerpt}
                        </div>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            )
          ) : loading ? (
            <div
              style={{
                padding: '64px 0',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--paper-ink-muted)',
                fontSize: 14,
              }}
            >
              {dict.loading}
            </div>
          ) : indexItems.length === 0 ? (
            <div
              data-testid="quran-index-empty"
              style={{
                padding: '64px 0',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--paper-ink-muted)',
                fontSize: 14,
                textAlign: 'center',
              }}
            >
              {dict.noResults}
            </div>
          ) : (
            <div
              data-testid="quran-index-grid"
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(min(295px, 100%), 1fr))',
                gap: 12,
                width: '100%',
                alignContent: 'start',
                boxSizing: 'border-box',
              }}
            >
              {indexItems.map((item) => {
                if (item.kind === 'direct_jump') {
                  return (
                    <button
                      key={`jump-${item.surah}-${item.ayah}`}
                      type="button"
                      data-testid="quran-index-direct-jump"
                      className="taffarus-surah-card"
                      onClick={() => onOpenSurah(item.surah, item.ayah)}
                      style={{
                        gridColumn: '1 / -1',
                        padding: '14px 16px',
                        borderRadius: 4,
                        border: 'none',
                        backgroundColor: 'var(--taffarus-bg-elevated, var(--paper-highlight))',
                        color: 'var(--taffarus-text-primary, var(--paper-ink))',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 12,
                        fontFamily: 'inherit',
                        textAlign: 'start',
                        boxSizing: 'border-box',
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 14, fontWeight: 700 }}>
                          {dict.surah} {item.meta.name_en} · {dict.ayah} {formatNumber(item.ayah)}
                        </div>
                        <div
                          style={{
                            fontSize: 12,
                            color: 'var(--taffarus-text-secondary, var(--paper-ink-muted))',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {formatNumber(item.surah)}:{formatNumber(item.ayah)} · {item.meta.meaning_en}
                        </div>
                      </div>
                      <span
                        dir="rtl"
                        style={{
                          fontFamily: ARABIC_DISPLAY_FONT,
                          fontSize: 22,
                          color: 'var(--taffarus-text-primary, var(--paper-ink))',
                          flexShrink: 0,
                        }}
                      >
                        {item.meta.name_ar}
                      </span>
                    </button>
                  );
                }

                if (item.kind === 'ayah_hit') {
                  const { hit } = item;
                  return (
                    <button
                      key={`hit-${hit.surah}-${hit.ayah}`}
                      type="button"
                      data-testid={`quran-search-hit-${hit.surah}-${hit.ayah}`}
                      className="taffarus-surah-card"
                      onClick={() => onOpenSurah(hit.surah, hit.ayah)}
                      style={{
                        gridColumn: '1 / -1',
                        padding: '14px 16px',
                        borderRadius: 4,
                        border: 'none',
                        backgroundColor: 'var(--taffarus-bg-editorial, var(--paper-surface))',
                        color: 'var(--taffarus-text-primary, var(--paper-ink))',
                        cursor: 'pointer',
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'center',
                        gap: 6,
                        fontFamily: 'inherit',
                        textAlign: 'start',
                        boxSizing: 'border-box',
                        overflow: 'hidden',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                          width: '100%',
                        }}
                      >
                        <span style={{ fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap' }}>
                          {hit.surahNameEn} · {formatNumber(hit.surah)}:{formatNumber(hit.ayah)}
                        </span>
                        <span
                          dir="rtl"
                          style={{
                            fontFamily: ARABIC_DISPLAY_FONT,
                            fontSize: 18,
                            color: 'var(--taffarus-text-primary, var(--paper-ink))',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                            maxWidth: '58%',
                          }}
                        >
                          {hit.arabicText}
                        </span>
                      </div>
                      <div
                        style={{
                          fontSize: 13,
                          color: 'var(--taffarus-text-secondary, var(--paper-ink-muted))',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                          width: '100%',
                        }}
                      >
                        {hit.translationText}
                      </div>
                    </button>
                  );
                }

                const { meta } = item;
                const savedRec = offlineMap[meta.surah];
                const isSaved = Boolean(savedRec?.hasArabic);
                const savedTrCount = savedRec ? Object.keys(savedRec.translations).length : 0;
                const savedRecCount = savedRec ? Object.keys(savedRec.recitations).length : 0;
                const savedHintParts: string[] = [];
                if (isSaved) {
                  if (savedTrCount > 0) savedHintParts.push(`${savedTrCount} tr`);
                  if (savedRecCount > 0) savedHintParts.push(`${savedRecCount} Qari`);
                }
                return (
                  <div
                    key={`surah-${meta.surah}`}
                    className="taffarus-surah-card taffarus-surah-card-wrap"
                  >
                    <button
                      type="button"
                      data-testid={`quran-surah-row-${meta.surah}`}
                      className="taffarus-surah-card-main"
                      onClick={() => onOpenSurah(meta.surah)}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 12,
                          minWidth: 0,
                          flex: 1,
                        }}
                      >
                        <span
                          style={{
                            width: 34,
                            height: 34,
                            borderRadius: 4,
                            border: 'none',
                            backgroundColor: 'var(--taffarus-bg-charcoal, #252525)',
                            color: 'var(--taffarus-text-primary, var(--paper-ink))',
                            fontSize: 12,
                            fontWeight: 600,
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                            fontVariantNumeric: 'tabular-nums',
                          }}
                        >
                          {formatNumber(meta.surah)}
                        </span>

                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div
                            style={{
                              fontSize: 14.5,
                              fontWeight: 600,
                              color: 'var(--taffarus-text-heading, var(--paper-ink))',
                              lineHeight: 1.3,
                              whiteSpace: 'normal',
                            }}
                          >
                            {meta.name_en}
                          </div>
                          <div
                            style={{
                              fontSize: 12,
                              color: 'var(--taffarus-text-secondary, var(--paper-ink-muted))',
                              lineHeight: 1.35,
                              whiteSpace: 'normal',
                              fontVariantNumeric: 'tabular-nums',
                            }}
                          >
                            {formatRevelation(meta.revelation_type)} · {formatNumber(meta.ayah_count)}{' '}
                            {dict.ayahs}
                            {isSaved
                              ? ` · Offline${savedHintParts.length ? ` (${savedHintParts.join(', ')})` : ''}`
                              : ''}
                          </div>
                        </div>
                      </div>

                      <span
                        dir="rtl"
                        style={{
                          fontFamily: ARABIC_DISPLAY_FONT,
                          fontSize: 20,
                          lineHeight: 1.2,
                          color: 'var(--taffarus-text-heading, var(--paper-ink))',
                          flexShrink: 0,
                          paddingInlineStart: 4,
                        }}
                      >
                        {meta.name_ar}
                      </span>
                    </button>

                    <button
                      type="button"
                      data-testid={`quran-surah-download-${meta.surah}`}
                      data-downloaded={isSaved ? 'true' : 'false'}
                      aria-label={
                        isSaved
                          ? `Manage offline download for Surah ${meta.name_en}`
                          : `Download Surah ${meta.name_en} for offline use`
                      }
                      title={isSaved ? 'Saved offline (tap to manage)' : 'Download for offline use'}
                      className="taffarus-surah-card-dl"
                      onClick={(e) => {
                        e.stopPropagation();
                        setDownloadTarget(meta);
                      }}
                    >
                      {isSaved ? (
                        <CheckCircle2 size={18} aria-hidden="true" />
                      ) : (
                        <Download size={18} aria-hidden="true" />
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <SurahDownloadModal
        open={downloadTarget !== null}
        meta={downloadTarget}
        paperTheme={paperTheme}
        defaultLanguage={language}
        packBaseUrl={packBaseUrl}
        onClose={() => setDownloadTarget(null)}
        onOpenSurah={(surah, opts) => onOpenSurah(surah, undefined, opts)}
      />
    </ClassicalBookShell>
  );
};

export default ClassicalQuranIndexScreen;
