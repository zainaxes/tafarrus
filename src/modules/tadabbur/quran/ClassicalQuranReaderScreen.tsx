import { LAWAIH_TOKENS } from '../../../theme/tokens';
/**
 * Taffarus Tadabbur — Classical Printed Mushaf Quran Reader (Phase 4)
 *
 * Authentic printed-book Quran experience built on the Phase 3 Universal Engine:
 *  - Strict 6-control single-row `ClassicalReaderTopBar` across 360px–1920px+
 *  - Authentic justified Uthmani Mushaf (`OrnamentalBookFrame`, `readingDirection="rtl"`)
 *  - Ornamental Surah Title Banner + centered Bismillah on Surah start (except Surah 9 & Fatiha)
 *  - Toggleable 1-line Interlinear Translation in active Phase 2 language (zero AI translation)
 *  - Toggleable Synced *Hashiya* Tafseer filtered strictly to Ayahs visible on `currentPage`
 *  - Oversized verse protection (e.g. Ayah al-Dayn 2:282) splits cleanly across pages
 *  - Always-available Word Tap & Ayah Marker Tap docked `MinimalAyahTopBar` (zero overlapping popovers)
 *  - Bulletproof Play/Pause/Resume + Auto-Page-Turn Recitation Engine + Docked Slim Mini-Bar
 *  - Silent Continue Reading sync to Phase 2 `saveUnifiedReadingPosition`
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, SkipBack, SkipForward, Loader } from 'lucide-react';
import partitions from './data/partitions.json';
import { alignedText, matchTafseer } from './readerAlignment';
import { useReaderEditions } from './useReaderEditions';
import { useWordPlayback } from './useWordPlayback';
import { useTadabburLanguage } from '../../../context/TadabburLanguageContext';
import { CollisionAwarePopover } from '../../../components/CollisionAwarePopover';
import { creatorSupabase } from '../../../services/creatorService';
import { ReaderDepthReveal, TafseerSidebarMotion } from '../../../motion';
import {
  ClassicalBookShell,
  ClassicalBottomPaginationBar,
  ClassicalPageTransition,
  ClassicalReaderTopBar,
  FullScreenExpandIcon,
  FullScreenReaderShell,
  OrnamentalBookFrame,
  useBookPageGestures,
  useDynamicReaderPagination,
  useReaderFontScale,
  useReaderTheme,
  type ClassicalReaderItem,
  type PageNavAction,
  type PaginatedReaderEntry,
  type ReaderToggleControl,
} from '../classical-engine';
import {
  MushafPageView,
  buildAuthenticMushafPages,
  INDOPAK_QURAN_FONT,
  toEasternIndic,
  type AuthenticMushafPage,
} from './MushafPageView';
import {
  BISMILLAH_UTHMANI,
  applyCachedWbwToPack,
  enrichRealSurah,
  loadRealSurahBase,
  loadSurahsMeta,
  loadWbwMeaningsForLanguage,
  mergeWbwLanguageIntoPack,
  type SurahMeta,
} from '../realCorpusService';
import {
  getDefaultTafsirForLanguage,
  getDefaultTranslationForLanguage,
} from '../../quran/globalLoader';
import type { AyahRecord, SurahPackContent, WordToken } from '../types';
import { useSavedAyahs } from '../vaults/useTadabburVaults';
import { saveUnifiedReadingPosition } from '../progress/unifiedReadingProgress';
import {
  QURAN_SHOW_TAFSEER_KEY,
  QURAN_SHOW_TRANSLATION_KEY,
  readBooleanPref,
  writeBooleanPref,
} from '../phase4FlagshipLogic';
import {
  enqueueTadabburMetadataSync,
  readLocalPrefTimestamp,
  readRemotePrefTimestamp,
  reconcileTimestampedPreference,
  writeLocalPrefTimestamp,
} from '../state/tadabburSyncLogic';
import { useQuranRecitation } from './useQuranRecitation';
import {
  QURAN_MUSHAF_FONT,
  TAFSIR_PREF_KEY,
  TRANSLATION_PREF_KEY,
  UI_CHROME_FONT,
  normalizeQuranMarks,
  readPersistedQuranEdition,
  sanitizeTafseerDisplayText,
  savePersistedQuranEdition,
} from './quranTypography';
import { MonochromeDropdown } from './MonochromeDropdown';
import { MinimalAyahTopBar } from './MinimalAyahTopBar';
import {
  clearReadingMark,
  isTextHighlighted,
  setReadingMark,
  toggleHighlight,
  unwrapHighlightFromDom,
  makeHighlightId,
} from '../progress/highlightsStore';
import {
  loadReadingProgressState,
  saveReadingProgressState,
  toggleExplicitStopAnchor,
} from '../progress/readingProgressStore';
import { useAutoDownloadOnRepeatVisit } from '../../../features/offline/autoDownloadTracker';
import { surahOfflineStore } from './storage/surahOfflineStore';
import './quranReaderPolish.css';

const quranMetaExecutor = (data: Record<string, unknown>) =>
  creatorSupabase.auth.updateUser({ data });

export interface ClassicalQuranReaderScreenProps {
  initialSurah?: number;
  initialAyah?: number;
  initialPage?: number;
  initialTranslation?: string;
  initialReciter?: string;
  autoPlayOnOpen?: boolean;
  fromIdentify?: boolean;
  fromReminder?: boolean;
  packBaseUrl?: string;
  onBackToIndex: () => void;
  onNavigateSurah: (surah: number, ayah?: number) => void;
  onPauseHostAudio?: () => Promise<void> | void;
}

interface QuranRenderUnit {
  id: string;
  anchorId: string;
  kind: 'surah_header' | 'ayah_part';
  ayahNumber: number;
  partIndex: number;
  isFinalPart: boolean;
  ayahRecord?: AyahRecord;
  words?: WordToken[];
  translationText?: string;
  surahMeta?: SurahMeta;
}

const ARABIC_QURAN_FONT = QURAN_MUSHAF_FONT;
const ARABIC_INDIC = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'] as const;

function toArabicIndic(num: number): string {
  return String(num).replace(/\d/g, (d) => ARABIC_INDIC[Number(d)] ?? d);
}

function getStorageSafe(): Storage | null {
  try {
    return typeof window !== 'undefined' && window.localStorage
      ? window.localStorage
      : null;
  } catch {
    return null;
  }
}

function stripHtmlTags(raw: string): string {
  return String(raw || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export const ClassicalQuranReaderScreen: React.FC<ClassicalQuranReaderScreenProps> = ({
  initialSurah = 1,
  initialAyah,
  initialPage,
  initialTranslation,
  initialReciter,
  autoPlayOnOpen = false,
  fromIdentify = false,
  fromReminder = false,
  packBaseUrl,
  onBackToIndex,
  onNavigateSurah,
  onPauseHostAudio,
}) => {
  const { language, dir, isRtl, dict, formatNumber } = useTadabburLanguage();
  const { theme: paperTheme, setTheme: setPaperTheme } = useReaderTheme();
  const fontScale = useReaderFontScale();
  const savedAyahs = useSavedAyahs();

  const [surahNum, setSurahNum] = useState<number>(() =>
    Math.max(1, Math.min(114, Math.floor(initialSurah || 1)))
  );
  const [surahsMeta, setSurahsMeta] = useState<SurahMeta[]>([]);
  const [loadedPack, setPack] = useState<SurahPackContent | null>(null);
  const pack = loadedPack?.surah === surahNum ? loadedPack : null;
  const [loadingPack, setLoadingPack] = useState<boolean>(true);

  const [showTranslation, setShowTranslation] = useState<boolean>(() =>
    readBooleanPref(getStorageSafe(), QURAN_SHOW_TRANSLATION_KEY, false)
  );
  const [showTafseer, setShowTafseer] = useState<boolean>(() =>
    readBooleanPref(getStorageSafe(), QURAN_SHOW_TAFSEER_KEY, false)
  );

  const [selectedTranslation, setSelectedTranslationState] = useState<string>(() =>
    readPersistedQuranEdition(TRANSLATION_PREF_KEY)
  );
  const [selectedTafsir, setSelectedTafsirState] = useState<string>(() =>
    readPersistedQuranEdition(TAFSIR_PREF_KEY)
  );
  const setSelectedTranslation = useCallback((id: string) => {
    setSelectedTranslationState(id);
    savePersistedQuranEdition(TRANSLATION_PREF_KEY, id);
  }, []);
  const setSelectedTafsir = useCallback((id: string) => {
    setSelectedTafsirState(id);
    savePersistedQuranEdition(TAFSIR_PREF_KEY, id);
  }, []);
  const [focusedAyah, setFocusedAyah] = useState<number | null>(null);
  const [selectedWordToken, setSelectedWordToken] = useState<WordToken | null>(null);
  const [wordMeaningOpen, setWordMeaningOpen] = useState<boolean>(false);
  const translationId = selectedTranslation || getDefaultTranslationForLanguage(language);
  const tafsirId = selectedTafsir || getDefaultTafsirForLanguage(language);
  const editions = useReaderEditions(surahNum, translationId, tafsirId);
  const r2Translations = editions.translations;
  const translationMeta = editions.manifest?.translations.find(t => t.id === translationId);
  const wordPlayback = useWordPlayback(surahNum);
  const playWord = wordPlayback.play;

  // Surah Selector Dropdown state
  const [surahDropdownOpen, setSurahDropdownOpen] = useState<boolean>(false);
  const [surahFilter, setSurahFilter] = useState<string>('');
  const surahDropdownRef = useRef<HTMLDivElement | null>(null);

  // Selected Ayah (anchored minimal floating bar), Full-Screen & Copy feedback state
  const [drawerAyah, setDrawerAyah] = useState<AyahRecord | null>(null);
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const [isFullScreen, setIsFullScreen] = useState<boolean>(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [turnDirection, setTurnDirection] = useState<PageNavAction>('next');

  // Keyboard `F` shortcut toggles distraction-free Full-Screen reading mode
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (document.activeElement?.tagName || '').toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setIsFullScreen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const frameRef = useRef<HTMLDivElement | null>(null);
  const hasAuthSessionRef = useRef<boolean>(false);
  const pendingAnchorAyahRef = useRef<number | null>(initialAyah ?? null);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Sync route changes
  useEffect(() => {
    const cleanSurah = Math.max(1, Math.min(114, Math.floor(initialSurah || 1)));
    setSurahNum(cleanSurah);
    pendingAnchorAyahRef.current = initialAyah ?? null;
  }, [initialSurah, initialAyah]);

  // Hydrate & reconcile toggle prefs with Supabase user_metadata + cross-tab storage
  useEffect(() => {
    let active = true;

    const reconcileSession = (
      user: { user_metadata?: Record<string, unknown> | null } | null | undefined
    ) => {
      hasAuthSessionRef.current = Boolean(user);
      if (!user) return;
      const meta = (user.user_metadata ?? null) as Record<string, unknown> | null;
      const st = getStorageSafe();

      const syncOne = (
        storageKey: string,
        metaKey: 'quran_show_translation' | 'quran_show_tafseer',
        setter: (v: boolean) => void
      ) => {
        const localRaw = st?.getItem(storageKey) ?? null;
        const hasLocal = localRaw === 'true' || localRaw === 'false' || localRaw === '1' || localRaw === '0';
        const localVal = hasLocal ? readBooleanPref(st, storageKey, false) : null;
        const remoteVal = meta?.[metaKey];
        const hasRemote = typeof remoteVal === 'boolean';

        const decision = reconcileTimestampedPreference<boolean>({
          hasLocal,
          localValue: localVal,
          localUpdatedAt: readLocalPrefTimestamp(metaKey),
          hasRemote,
          remoteValue: hasRemote ? (remoteVal as boolean) : null,
          remoteUpdatedAt: readRemotePrefTimestamp(meta, metaKey),
        });

        if (decision.action === 'apply_remote' && decision.resolvedValue !== null) {
          setter(decision.resolvedValue);
          writeBooleanPref(st, storageKey, decision.resolvedValue);
          writeLocalPrefTimestamp(metaKey, decision.resolvedUpdatedAt);
        } else if (decision.action === 'push_remote' && decision.resolvedValue !== null) {
          enqueueTadabburMetadataSync(
            metaKey,
            decision.resolvedValue,
            decision.resolvedUpdatedAt,
            quranMetaExecutor,
            true
          );
        }
      };

      syncOne(QURAN_SHOW_TRANSLATION_KEY, 'quran_show_translation', setShowTranslation);
      syncOne(QURAN_SHOW_TAFSEER_KEY, 'quran_show_tafseer', setShowTafseer);
    };

    creatorSupabase.auth
      .getSession()
      .then(({ data }) => {
        if (!active) return;
        reconcileSession(data?.session?.user);
      })
      .catch(() => {});

    const { data: authSub } = creatorSupabase.auth.onAuthStateChange((_ev, session) => {
      if (!active) return;
      reconcileSession(session?.user);
    });

    const onStorage = (ev: StorageEvent) => {
      const st = getStorageSafe();
      if (ev.key === null || ev.key === QURAN_SHOW_TRANSLATION_KEY) {
        setShowTranslation(readBooleanPref(st, QURAN_SHOW_TRANSLATION_KEY, false));
      }
      if (ev.key === null || ev.key === QURAN_SHOW_TAFSEER_KEY) {
        setShowTafseer(readBooleanPref(st, QURAN_SHOW_TAFSEER_KEY, false));
      }
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('storage', onStorage);
    }

    return () => {
      active = false;
      authSub?.subscription?.unsubscribe?.();
      if (typeof window !== 'undefined') {
        window.removeEventListener('storage', onStorage);
      }
    };
  }, []);

  const persistToggle = useCallback(
    (key: 'translation' | 'tafseer', nextVal: boolean) => {
      const storageKey =
        key === 'translation' ? QURAN_SHOW_TRANSLATION_KEY : QURAN_SHOW_TAFSEER_KEY;
      const metaKey =
        key === 'translation' ? 'quran_show_translation' : 'quran_show_tafseer';
      const now = Date.now();
      writeBooleanPref(getStorageSafe(), storageKey, nextVal);
      writeLocalPrefTimestamp(metaKey, now);
      enqueueTadabburMetadataSync(
        metaKey,
        nextVal,
        now,
        quranMetaExecutor,
        hasAuthSessionRef.current
      );
    },
    []
  );

  const toggleTranslation = useCallback(() => {
    setShowTranslation((prev) => {
      const next = !prev;
      persistToggle('translation', next);
      return next;
    });
  }, [persistToggle]);

  const toggleTafseer = useCallback(() => {
    setShowTafseer((prev) => {
      const next = !prev;
      persistToggle('tafseer', next);
      return next;
    });
  }, [persistToggle]);

  // Load 114 Surah metadata list for Surah Dropdown (with offline fallback)
  useEffect(() => {
    let active = true;
    loadSurahsMeta()
      .then((list) => {
        if (active) setSurahsMeta(list);
      })
      .catch(() => {
        if (!active) return;
        const saved = surahOfflineStore.getAllSurahs().map((r) => r.meta);
        if (saved.length > 0) setSurahsMeta(saved);
      });
    return () => {
      active = false;
    };
  }, []);

  // Apply explicit translation param when opened from an offline download card
  useEffect(() => {
    if (!initialTranslation) return;
    setSelectedTranslationState(initialTranslation);
    savePersistedQuranEdition(TRANSLATION_PREF_KEY, initialTranslation);
    setShowTranslation(true);
    writeBooleanPref(getStorageSafe(), QURAN_SHOW_TRANSLATION_KEY, true);
  }, [initialTranslation, initialSurah]);

  // Load instant local Surah base + async enrichment (WBW + classical Sunni Tafsirs)
  useEffect(() => {
    let active = true;
    setLoadingPack(true);
    setFocusedAyah(null);
    setPack(null);

    loadRealSurahBase(surahNum, undefined, packBaseUrl)
      .then((basePack) => {
        if (!active) return;
        setPack(applyCachedWbwToPack(basePack));
        setLoadingPack(false);

        // Background enrichment for WBW glosses & classical Tafsirs
        enrichRealSurah(surahNum, undefined, packBaseUrl)
          .then((enriched) => {
            if (!active) return;
            setPack(applyCachedWbwToPack(enriched));
          })
          .catch(() => {});
      })
      .catch(() => {
        if (active) setLoadingPack(false);
      });

    return () => {
      active = false;
    };
  }, [surahNum, packBaseUrl]);

  // Surah dropdown outside-tap / Escape handling is managed inside CollisionAwarePopover.

  const currentSurahMeta = useMemo(
    () => surahsMeta.find((s) => s.surah === surahNum) ?? null,
    [surahsMeta, surahNum]
  );

  const getAyahTranslation = useCallback((ayah: AyahRecord) => {
    if (ayah.surah !== surahNum) return '';
    const text = alignedText(r2Translations, translationId, ayah);
    const bundled = ayah.translations.find(t => t.edition_id === translationId);
    return stripHtmlTags(text || bundled?.text || '');
  }, [r2Translations, translationId, surahNum]);

  const getAyahTafseer = useCallback((ayah: AyahRecord) => {
    if (ayah.surah !== surahNum || ayah.quarantined) return null;
    if (ayah.key!==surahNum+':'+ayah.ayah || !editions.manifest?.tafsirs.some(t => t.id === tafsirId)) return null;
    const block = matchTafseer(editions.commentary, tafsirId, surahNum, ayah.ayah);
    return block ? { ...block, text: sanitizeTafseerDisplayText(block.text) } : null;
  }, [editions.commentary, editions.manifest, tafsirId, surahNum]);

  // Build ClassicalReaderItem list fed to `useDynamicReaderPagination` (supports automatic oversized splitting e.g. 2:282)
  const readerItems = useMemo<ClassicalReaderItem<QuranRenderUnit>[]>(() => {
    if (!pack) return [];
    const list: ClassicalReaderItem<QuranRenderUnit>[] = [];

    // Classical Surah Title Banner + Bismillah header at start of Surah
    list.push({
      anchorId: `ayah-${pack.surah}:1`,
      data: {
        id: `surah-header-${pack.surah}`,
        anchorId: `ayah-${pack.surah}:1`,
        kind: 'surah_header',
        ayahNumber: 1,
        partIndex: 0,
        isFinalPart: true,
        surahMeta: currentSurahMeta ?? undefined,
      },
    });

    for (const ayah of pack.ayahs) {
      const trText = showTranslation ? getAyahTranslation(ayah) : undefined;
      list.push({
        anchorId: `ayah-${ayah.key}`,
        // An edition without word alignment must stay attached to its complete Ayah.
        splittableText: showTranslation ? undefined : ayah.words.map(w => w.text_uthmani).join(' '),
        data: {
          id: `ayah-unit-${ayah.key}-p0`,
          anchorId: `ayah-${ayah.key}`,
          kind: 'ayah_part',
          ayahNumber: ayah.ayah,
          partIndex: 0,
          isFinalPart: true,
          ayahRecord: ayah,
          words: ayah.words,
          translationText: trText,
        },
      });
    }

    return list;
  }, [pack, currentSurahMeta, showTranslation, getAyahTranslation]);

  // Silent auto-download after 2+ visits (controlled by Settings > Auto-download, default ON)
  useAutoDownloadOnRepeatVisit(
    pack
      ? {
          id: `surah:${surahNum}:${translationMeta?.lang || language}`,
          kind: 'surah',
          title: `Surah ${pack.name_en || surahNum}`,
          url: `/api/quran/surah/${surahNum}?lang=${encodeURIComponent(translationMeta?.lang || language)}`,
        }
      : null
  );

  // Helper to select word & open minimal anchored popover directly above/below the tapped word
  const openWordPopover = useCallback(
    (ev: React.MouseEvent | React.KeyboardEvent, ayah: AyahRecord, word: WordToken) => {
      ev.stopPropagation();
      setFocusedAyah(ayah.ayah);
      setDrawerAyah(ayah);
      setSelectedWordToken(word);
      setAnchorEl(ev.currentTarget as HTMLElement);
      setWordMeaningOpen(true);
      void playWord(ayah, word);

      if (pack) {
        const hasLangGloss = Boolean(
          word.meanings_by_lang?.[language] ||
            (language === 'en' && word.meaning_en) ||
            (language === 'ur' && word.meaning_ur)
        );
        if (!hasLangGloss) {
          loadWbwMeaningsForLanguage({
            surah: pack.surah,
            lang: language,
            pack,
            ayahTranslationsByNum: r2Translations?.edition === translationId &&
              r2Translations.surah === ayah.surah ? r2Translations.rows : null,
            targetAyahNums: [ayah.ayah],
          })
            .then((wbwMap) => {
              if (!wbwMap || Object.keys(wbwMap).length === 0) return;
              setPack((prev) => {
                if (!prev || prev.surah !== pack.surah) return prev;
                const merged = mergeWbwLanguageIntoPack(prev, language, wbwMap);
                const updatedAyah = merged.ayahs.find((a) => a.key === ayah.key);
                const updatedWord = updatedAyah?.words.find((w) => w.position === word.position);
                if (updatedAyah && updatedWord) {
                  setDrawerAyah((curr) => (curr?.key === updatedAyah.key ? updatedAyah : curr));
                  setSelectedWordToken((curr) => (curr?.id === updatedWord.id ? updatedWord : curr));
                }
                return merged;
              });
            })
            .catch(() => {});
        }
      }
    },
    [pack, language, r2Translations, translationId, playWord]
  );

  const openAyahPopover = useCallback(
    (targetEl: HTMLElement | null | undefined, ayah: AyahRecord) => {
      setFocusedAyah(ayah.ayah);
      setDrawerAyah(ayah);
      setAnchorEl(targetEl || null);
      setSelectedWordToken(null);
    },
    []
  );

  const renderQuranEntry = useCallback(
    (
      entry: PaginatedReaderEntry<QuranRenderUnit>,
      isMeasure = false,
      activeRecitedAyah: number | null = null,
      activeWord = ''
    ) => {
      const unit = entry.item.data;
      if (unit.kind === 'surah_header') {
        const showBismillah = Boolean(pack?.requires_bismillah_header);
        return (
          <div
            data-testid={isMeasure ? undefined : `quran-surah-banner-${pack?.surah ?? surahNum}`}
            style={{
              width: '100%',
              marginBottom: showTranslation ? 10 : 8,
              boxSizing: 'border-box',
              textAlign: 'center',
            }}
          >
            {/* Classical Illuminated Surah Cartouche */}
            <div dir="rtl"
              style={{
                border: 'none',
                borderRadius: 0,
                padding: '6px 4px',
                backgroundColor: 'transparent',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                position: 'relative',
              }}
            >
              <span
                style={{
                  fontSize: 11,
                  color: 'var(--paper-ink-muted)',
                  fontWeight: 600,
                  whiteSpace: 'nowrap',
                }}
              >
                {formatNumber(pack?.ayah_count ?? 0)} {dict.ayahs}
              </span>
              <span
                dir="rtl"
                style={{
                  fontFamily: ARABIC_QURAN_FONT,
                  fontSize: 'clamp(19px, 3vw, 24px)',
                  fontWeight: 600,
                  color: 'var(--paper-ink)',
                  lineHeight: 1.35,
                }}
              >
                {pack?.name_ar || dict.surah}
                <small style={{ display: 'block', fontSize: 12, lineHeight: 1.9 }}>
                  {partitions.makkah[surahNum - 1] ? 'مكية' : 'مدنية'} · {formatNumber(partitions.order[surahNum - 1])}
                </small>
              </span>
              <span
                style={{
                  fontSize: 11,
                  color: 'var(--paper-ink-muted)',
                  fontWeight: 600,
                  whiteSpace: 'nowrap',
                }}
              >
                ع {formatNumber(partitions.rukuCounts[surahNum - 1])}
              </span>
            </div>
            {showTranslation && (
              <div style={{ paddingBlock: 5, fontSize: 12, lineHeight: 1.9 }}>
                {pack?.name_en} · {formatNumber(pack?.ayah_count ?? 0)} {dict.ayahs} · {pack?.revelation_place} · {formatNumber(partitions.rukuCounts[surahNum - 1])} Ruku
              </div>
            )}
            {showBismillah ? (
              <div
                dir="rtl"
                data-testid={isMeasure ? undefined : 'quran-bismillah-header'}
                style={{
                  fontFamily: ARABIC_QURAN_FONT,
                  fontSize: 'var(--reader-arabic-size, 25px)',
                  lineHeight: 1.75,
                  color: 'var(--paper-ink)',
                  marginTop: 8,
                  textAlign: 'center',
                }}
              >
                {BISMILLAH_UTHMANI}
              </div>
            ) : null}
          </div>
        );
      }

      const ayah = unit.ayahRecord;
      if (!ayah) return null;
      const isRecitingThisAyah = activeRecitedAyah === ayah.ayah;
      const allWords = unit.words ?? ayah.words;
      const isSplit = entry.segmentCount > 1;
      const startIdx = isSplit
        ? Math.floor((entry.segmentIndex * allWords.length) / entry.segmentCount)
        : 0;
      const endIdx =
        !isSplit || entry.segmentIndex === entry.segmentCount - 1
          ? allWords.length
          : Math.max(
              startIdx + 1,
              Math.floor(((entry.segmentIndex + 1) * allWords.length) / entry.segmentCount)
            );
      const words = isSplit ? allWords.slice(startIdx, endIdx) : allWords;
      const isFinalSegment = !isSplit || entry.segmentIndex === entry.segmentCount - 1;
      const segmentTranslationText = isSplit
        ? entry.segmentTranslation
        : unit.translationText;

      return (
        <div
          data-testid={isMeasure ? undefined : `quran-ayah-block-${ayah.key}-p${entry.segmentIndex}`}
          data-ayah-key={ayah.key}
          data-ayah-num={ayah.ayah}
          data-canonical-id={'quran:' + ayah.key}
          onClick={isMeasure ? undefined : () => setFocusedAyah(ayah.ayah)}
          data-reciting={isRecitingThisAyah ? 'true' : 'false'}
          onPointerDown={
            isMeasure
              ? undefined
              : (e) => {
                  const target = e.currentTarget as HTMLElement;
                  if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
                  longPressTimerRef.current = setTimeout(() => {
                    openAyahPopover(target, ayah);
                  }, 520);
                }
          }
          onPointerUp={
            isMeasure
              ? undefined
              : () => {
                  if (longPressTimerRef.current) {
                    clearTimeout(longPressTimerRef.current);
                    longPressTimerRef.current = null;
                  }
                }
          }
          onPointerCancel={
            isMeasure
              ? undefined
              : () => {
                  if (longPressTimerRef.current) {
                    clearTimeout(longPressTimerRef.current);
                    longPressTimerRef.current = null;
                  }
                }
          }
          style={{
            width: '100%',
            boxSizing: 'border-box',
            display: showTranslation ? 'block' : 'inline',
            padding: showTranslation ? '6px 0' : 0,
            marginBottom: showTranslation ? 6 : 2,
            borderRadius: 4,
            backgroundColor: isRecitingThisAyah ? 'var(--paper-highlight)' : 'transparent',
            borderBottom: 'none',
            transition: 'background-color 180ms ease',
          }}
        >
          {/* Arabic Mushaf Line(s) — Justified with interactive inline word tokens */}
          <div
            dir="rtl"
            lang="ar"
            style={{
              display: showTranslation ? 'block' : 'inline',
              background: showTranslation ? 'var(--paper-highlight)' : undefined,
              overflowWrap: 'anywhere',
              fontFamily: ARABIC_QURAN_FONT,
              fontSize: 'var(--reader-arabic-size, 25px)',
              lineHeight: 'var(--reader-arabic-line-height, 2.02)',
              color: 'var(--paper-ink)',
              textAlign: 'justify',
              textAlignLast: showTranslation ? 'right' : 'center',
              wordSpacing: '0.06em',
            }}
          >
            {!startIdx && (ayah.sajdah_hanafi || partitions.ruku.includes(surahNum * 1000 + ayah.ayah) ||
              partitions.quarter.includes(surahNum * 1000 + ayah.ayah)) && (
              <small style={{ fontSize: '0.56em', paddingInlineEnd: 5 }}>
                {partitions.ruku.includes(surahNum * 1000 + ayah.ayah) ? 'ع ' : ''}
                {partitions.quarter.includes(surahNum * 1000 + ayah.ayah) ? '۞ ' : ''}
                {ayah.sajdah_hanafi ? '۩ ' : ''}
              </small>
            )}
            {words.map((w, idx) => (
              <React.Fragment key={w.id || `${ayah.key}-${idx}`}>
                {w.waqf_before ? (
                  <span aria-hidden="true" style={{ color: 'var(--paper-accent)', marginInlineEnd: 2 }}>
                    {w.waqf_before}
                  </span>
                ) : null}
                <span
                  role={isMeasure ? undefined : 'button'}
                  className={isMeasure ? undefined : 'tm-mushaf-word'}
                  data-mushaf-word-id={isMeasure ? undefined : w.id}
                  tabIndex={isMeasure ? undefined : 0}
                  data-testid={
                    isMeasure ? undefined : `quran-word-${ayah.key}-${w.position}`
                  }
                  onClick={
                    isMeasure
                      ? undefined
                      : (ev) => {
                          if (longPressTimerRef.current) {
                            clearTimeout(longPressTimerRef.current);
                            longPressTimerRef.current = null;
                          }
                          openWordPopover(ev, ayah, w);
                        }
                  }
                  onKeyDown={
                    isMeasure
                      ? undefined
                      : (ev) => {
                          if (ev.key === 'Enter' || ev.key === ' ') {
                            ev.preventDefault();
                            openWordPopover(ev, ayah, w);
                          }
                        }
                  }
                  style={{
                    cursor: isMeasure ? 'default' : 'pointer',
                  }}
                >
                  {w.text_uthmani}
                </span>
                {w.waqf_after ? (
                  <span aria-hidden="true" style={{ color: 'var(--paper-accent)', marginInlineStart: 2 }}>
                    {w.waqf_after}
                  </span>
                ) : null}{' '}
              </React.Fragment>
            ))}

            {/* Classical Ornamental Ayah-End Medallion ﴿١٤﴾ */}
            {isFinalSegment ? (
              <button
                type="button"
                data-testid={isMeasure ? undefined : `quran-ayah-marker-${ayah.key}`}
                aria-label={`${dict.ayah} ${formatNumber(ayah.ayah)}`}
                onClick={
                  isMeasure
                    ? undefined
                    : (ev) => {
                        ev.stopPropagation();
                        setFocusedAyah(ayah.ayah);
                        openAyahPopover(ev.currentTarget, ayah);
                      }
                }
                style={{
                  display: 'inline',
                  border: 'none',
                  backgroundColor: 'transparent',
                  color: 'var(--paper-accent)',
                  fontFamily: ARABIC_QURAN_FONT,
                  fontSize: '0.84em',
                  fontWeight: 600,
                  cursor: 'pointer',
                  padding: '0 3px',
                  lineHeight: 1,
                }}
              >
                ۝{toArabicIndic(ayah.ayah)}
              </button>
            ) : (
              <span
                aria-hidden="true"
                style={{
                  color: 'var(--paper-ink-muted)',
                  fontSize: '0.68em',
                  marginInlineStart: 4,
                }}
              >
                …
              </span>
            )}
          </div>

          {/* Toggleable 1-line Interlinear Translation directly underneath */}
          {showTranslation && segmentTranslationText ? (
            <div
              dir={translationMeta?.dir ?? dir}
              lang={translationMeta?.lang ?? language}
              data-translation-for={'quran:' + ayah.key}
              data-edition-id={translationId}
              data-testid={isMeasure ? undefined : `quran-interlinear-${ayah.key}-p${entry.segmentIndex}`}
              style={{
                marginTop: 4,
                paddingTop: 4,
                borderTop: 'none',
                fontSize: 'var(--reader-translation-size, 15px)',
                lineHeight: (translationMeta?.lang ?? language) === 'ur' ? 2.65 : 1.85,
                fontFamily: (translationMeta?.lang ?? language) === 'ur' ? '"Noto Nastaliq Urdu", serif' : undefined,
                paddingBlock: '0.4em',
                overflowWrap: 'anywhere',
                color: 'var(--paper-ink-muted)',
                textAlign: 'start',
              }}
            >
              <span
                style={{
                  color: 'var(--paper-accent)',
                  fontWeight: 600,
                  marginInlineEnd: 6,
                  fontVariantNumeric: 'tabular-nums',
                  fontSize: '0.88em',
                }}
              >
                ۝{ayah.ayah.toLocaleString('ar-EG')}
              </span>
              {segmentTranslationText}
            </div>
          ) : null}
        </div>
      );
    },
    [pack, surahNum, showTranslation, dict, formatNumber, dir, openWordPopover, openAyahPopover, translationMeta, translationId, language]
  );

  // Dynamic exact-fit pagination (zero scrollbars, auto-splits 2:282 at max font!)
  const pagination = useDynamicReaderPagination<QuranRenderUnit>({
    items: readerItems,
    renderItem: (entry, isMeasurement) => renderQuranEntry(entry, isMeasurement, null),
    itemGapPx: showTranslation ? 6 : 2,
    dir: 'rtl',
    layoutKey: [surahNum, fontScale.step, showTranslation, showTafseer, language, translationId, r2Translations?.edition, r2Translations?.surah].join('-'),
    initialAnchorId: initialAyah ? `ayah-${surahNum}:${initialAyah}` : undefined,
  });

  // Jump cleanly to requested deep-link Ayah (e.g. /tadabbur/quran/2/255 or /2/282) once measured
  useEffect(() => {
    if (
      pendingAnchorAyahRef.current !== null &&
      !pagination.isMeasuring &&
      pack &&
      pack.surah === surahNum
    ) {
      const targetAyah = pendingAnchorAyahRef.current;
      pendingAnchorAyahRef.current = null;
      pagination.jumpToAnchor(`ayah-${surahNum}:${targetAyah}`);
    }
  }, [pagination.isMeasuring, pack, surahNum]); // eslint-disable-line react-hooks/exhaustive-deps

  // Deterministic real multi-ayah Mushaf pages (NEVER 1 ayah per page!)
  const authenticMushafPages = useMemo<AuthenticMushafPage[]>(
    () =>
      pack
        ? buildAuthenticMushafPages(pack.ayahs, surahNum, partitions.ruku, partitions.quarter)
        : [],
    [pack, surahNum]
  );
  const totalMushafPages = Math.max(1, authenticMushafPages.length);
  const [activeMushafPage, setActiveMushafPage] = useState<number>(1);
  const currentMushafPageObj = authenticMushafPages[activeMushafPage - 1] ?? null;
  const visibleAyahNumbers = useMemo(() =>
    currentMushafPageObj?.segments.map(segment => segment.ayah.ayah) ?? [],
    [currentMushafPageObj]);
  const firstVisibleAyahOnPage = visibleAyahNumbers[0] ?? 1;

  // Auto-turn page when recitation advances to an Ayah outside `currentPage`
  const handleRecitedAyahFocus = useCallback(
    (s: number, a: number) => {
      if (s !== surahNum) return;
      if (!visibleAyahNumbers.includes(a)) {
        setTurnDirection('next');
        pagination.jumpToAnchor(`ayah-${s}:${a}`);
      }
    },
    [surahNum, visibleAyahNumbers, pagination]
  );

  const handleSurahCompleted = useCallback(
    (nextSurah: number) => {
      setSurahNum(nextSurah);
      pendingAnchorAyahRef.current = 1;
      onNavigateSurah(nextSurah, 1);
    },
    [onNavigateSurah]
  );

  const recitation = useQuranRecitation({
    activeSurah: surahNum,
    totalAyahsInSurah: pack?.ayah_count ?? currentSurahMeta?.ayah_count ?? 7,
    firstVisibleAyahOnPage,
    packBaseUrl,
    onPauseHostAudio,
    onRecitedAyahFocus: handleRecitedAyahFocus,
    onSurahCompleted: handleSurahCompleted,
  });

  const autoPlayTriggeredRef = useRef<string>('');
  useEffect(() => {
    if (!initialReciter) return;
    recitation.setReciter(initialReciter);
    if (autoPlayOnOpen && pack && pack.surah === surahNum) {
      const key = `${surahNum}:${initialReciter}`;
      if (autoPlayTriggeredRef.current !== key) {
        autoPlayTriggeredRef.current = key;
        recitation.playFromAyah(surahNum, initialAyah ?? 1);
      }
    }
  }, [initialReciter, autoPlayOnOpen, pack, surahNum, initialAyah]);

  wordPlayback.reciter.current = recitation.state.reciterId;
  const reciting = recitation.state.surah === surahNum && recitation.state.status === 'playing';
  const activeNumber = reciting ? recitation.state.ayah : (focusedAyah && visibleAyahNumbers.includes(focusedAyah) ? focusedAyah : firstVisibleAyahOnPage);
  const manualScrollOverrideRef = useRef<boolean>(false);
  const prevActiveWordElRef = useRef<Element | null>(null);

  const applyActiveWordHighlight = useCallback((wordId: string | null) => {
    const prevEl = prevActiveWordElRef.current;
    if (prevEl) {
      prevEl.classList.remove('tm-word-active');
      prevActiveWordElRef.current = null;
    }
    if (!wordId || !frameRef.current) return;
    const escaped =
      typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
        ? CSS.escape(wordId)
        : wordId.replace(/"/g, '\\"');
    const nextEl = frameRef.current.querySelector(`[data-mushaf-word-id="${escaped}"]`);
    if (nextEl) {
      nextEl.classList.add('tm-word-active');
      prevActiveWordElRef.current = nextEl;
    }
  }, []);

  // Resume ayah auto-scroll when playback starts on a new session
  useEffect(() => {
    if (reciting) {
      manualScrollOverrideRef.current = false;
    }
  }, [reciting]);

  // Imperative O(1) active-word highlight subscription: 0 React re-renders per word tick
  useEffect(() => {
    if (!reciting) {
      applyActiveWordHighlight(wordPlayback.spokenId || null);
      return () => {
        applyActiveWordHighlight(null);
      };
    }
    applyActiveWordHighlight(wordPlayback.spokenId || recitation.getActiveWordId());
    const unsub = recitation.subscribeActiveWord((nextWordId) => {
      if (wordPlayback.spokenId) return;
      applyActiveWordHighlight(nextWordId);
    });
    return () => {
      unsub();
      applyActiveWordHighlight(null);
    };
  }, [
    applyActiveWordHighlight,
    recitation.getActiveWordId,
    recitation.subscribeActiveWord,
    reciting,
    surahNum,
    wordPlayback.spokenId,
  ]);

  useEffect(() => {
    if (!showTafseer || !activeNumber) return;
    frameRef.current?.querySelector('[data-tafseer-ayah="' + activeNumber + '"]')
      ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [showTafseer, activeNumber, editions.commentary]);

  // Scroll once per active ayah (never per word) and yield immediately if user manually scrolled
  useEffect(() => {
    if (!reciting || !activeNumber || manualScrollOverrideRef.current) return;
    const keySelector = `[data-ayah-key="${surahNum}:${activeNumber}"]`;
    const numSelector = `[data-ayah-num="${activeNumber}"]`;
    const target =
      frameRef.current?.querySelector(keySelector) ||
      frameRef.current?.querySelector(numSelector);
    target?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [activeNumber, reciting, surahNum]);

  // Redirect recitation on manual page turns.
  const handleManualNextPage = useCallback(() => {
    if (pagination.currentPage >= pagination.totalPages) return;
    const targetPage = pagination.currentPage + 1;
    const nextEntries = pagination.pages[targetPage - 1]?.entries ?? [];
    const firstNextAyah = nextEntries.find((e) => e.item.data.kind === 'ayah_part')?.item.data
      .ayahNumber;
    setTurnDirection('next');
    pagination.nextPage();
    if (firstNextAyah) {
      recitation.notifyManualPageTurn(firstNextAyah);
    }
  }, [pagination, recitation]);

  const handleManualPrevPage = useCallback(() => {
    if (pagination.currentPage <= 1) return;
    const targetPage = pagination.currentPage - 1;
    const prevEntries = pagination.pages[targetPage - 1]?.entries ?? [];
    const firstPrevAyah = prevEntries.find((e) => e.item.data.kind === 'ayah_part')?.item.data
      .ayahNumber;
    setTurnDirection('prev');
    pagination.prevPage();
    if (firstPrevAyah) {
      recitation.notifyManualPageTurn(firstPrevAyah);
    }
  }, [pagination, recitation]);

  const handleManualJumpPage = useCallback(
    (targetPage: number) => {
      const clamped = Math.max(1, Math.min(pagination.totalPages, targetPage));
      const targetEntries = pagination.pages[clamped - 1]?.entries ?? [];
      const firstTargetAyah = targetEntries.find((e) => e.item.data.kind === 'ayah_part')?.item.data
        .ayahNumber;
      setTurnDirection(clamped >= pagination.currentPage ? 'next' : 'prev');
      pagination.goToPage(clamped);
      if (firstTargetAyah) {
        recitation.notifyManualPageTurn(firstTargetAyah);
      }
    },
    [pagination, recitation]
  );

  const gestures = useBookPageGestures({
    readingDirection: 'rtl',
    onPrevPage: handleManualPrevPage,
    onNextPage: handleManualNextPage,
  });

  // Sync Continue Reading progress silently on page/surah change
  useEffect(() => {
    if (!pack || pagination.isMeasuring) return;
    const anchorAyah = visibleAyahNumbers[0] ?? 1;
    saveUnifiedReadingPosition({
      module: 'quran',
      title: `${dict.surah} ${pack.name_en}`,
      subtitle: `${dict.ayah} ${formatNumber(anchorAyah)} · ${dict.page} ${formatNumber(pagination.currentPage)}`,
      route: `/tadabbur/quran/${pack.surah}/${anchorAyah}`,
      pageNumber: pagination.currentPage,
      itemId: `${pack.surah}:${anchorAyah}`,
    });
  }, [pack, pagination.isMeasuring, pagination.currentPage, visibleAyahNumbers, dict, formatNumber]);

  const handleSelectSurah = useCallback(
    (nextSurah: number) => {
      setSurahDropdownOpen(false);
      setSurahFilter('');
      if (nextSurah === surahNum) return;
      recitation.closeAndStop();
      setSurahNum(nextSurah);
      pendingAnchorAyahRef.current = 1;
      onNavigateSurah(nextSurah, 1);
    },
    [surahNum, recitation, onNavigateSurah]
  );

  const handleCopyText = useCallback((id: string, text: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).catch(() => {});
    }
    setCopiedId(id);
    setTimeout(() => {
      setCopiedId((prev) => (prev === id ? null : prev));
    }, 1600);
  }, []);

  // Filtered 114-Surah dropdown list
  const filteredSurahs = useMemo(() => {
    const q = surahFilter.trim().toLowerCase();
    if (!q) return surahsMeta;
    return surahsMeta.filter(
      (s) =>
        String(s.surah) === q ||
        s.name_en.toLowerCase().includes(q) ||
        s.meaning_en.toLowerCase().includes(q) ||
        s.name_ar.includes(q)
    );
  }, [surahsMeta, surahFilter]);

  // Active Juz for Top Border Cartouche
  const activeJuz = useMemo(() => {
    const firstUnit = pagination.pageItems.find(
      (u) => u.item.data.kind === 'ayah_part' && u.item.data.ayahRecord
    );
    return firstUnit?.item.data.ayahRecord?.juz ?? currentSurahMeta?.juz_start ?? 1;
  }, [pagination.pageItems, currentSurahMeta]);

  // Synced Hashiya Tafseer strictly for Ayahs visible on `currentPage`
  const hashiyaEntries = useMemo(() => {
    if (!pack || !showTafseer) return [];
    return visibleAyahNumbers.map((num) => {
      const ayah = pack.ayahs.find((a) => a.ayah === num);
      const tafseer = ayah ? getAyahTafseer(ayah) : null;
      return { num, ayah, tafseer };
    });
  }, [pack, showTafseer, visibleAyahNumbers, getAyahTafseer]);

  const isRecitingActive =
    recitation.state.status === 'playing' ||
    recitation.state.status === 'loading' ||
    recitation.state.status === 'paused';

  // Strict 3 center toggles: Translation | Tafseer | Recite
  const topBarToggles: ReaderToggleControl[] = useMemo(
    () => [
      {
        id: 'translation',
        label: dict.translation,
        active: showTranslation,
        onToggle: toggleTranslation,
        testId: 'quran-toggle-translation',
      },
      {
        id: 'tafseer',
        label: dict.tafseer,
        active: showTafseer,
        onToggle: toggleTafseer,
        testId: 'quran-toggle-tafseer',
      },
      {
        id: 'recite',
        label:
          recitation.state.status === 'playing'
            ? dict.pause
            : recitation.state.status === 'paused'
              ? dict.resume
              : dict.recite,
        active: isRecitingActive,
        onToggle: recitation.toggleReciteFromTopBar,
        testId: 'quran-toggle-recite',
        icon: isRecitingActive ? (
          <span
            aria-hidden="true"
            style={{
              width: 6,
              height: 6,
              borderRadius: 2,
              backgroundColor: 'var(--paper-accent)',
              flexShrink: 0,
            }}
          />
        ) : undefined,
      },
    ],
    [
      dict,
      showTranslation,
      showTafseer,
      toggleTranslation,
      toggleTafseer,
      recitation.state.status,
      isRecitingActive,
      recitation.toggleReciteFromTopBar,
    ]
  );

  // Searchable 114-Surah Dropdown Selector
  const surahSelectorSlot = (
    <div ref={surahDropdownRef} style={{ position: 'relative', maxWidth: '100%' }}>
      <button
        type="button"
        data-testid="quran-surah-dropdown-trigger"
        aria-haspopup="listbox"
        aria-expanded={surahDropdownOpen}
        onClick={() => setSurahDropdownOpen((v) => !v)}
        style={{
          height: 32,
          maxWidth: '100%',
          paddingInline: 8,
          borderRadius: 4,
          border: surahDropdownOpen
            ? '1px solid var(--paper-accent)'
            : '1px solid var(--paper-border-secondary)',
          backgroundColor: 'var(--paper-surface)',
          color: 'var(--paper-ink)',
          fontSize: 13,
          fontWeight: 600,
          fontFamily: 'inherit',
          cursor: 'pointer',
          display: 'inline-flex',
          alignItems: 'center',
          gap: 4,
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
        }}
      >
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {pack?.name_en || currentSurahMeta?.name_en || `${dict.surah} ${formatNumber(surahNum)}`}
        </span>
        <span aria-hidden="true" style={{ fontSize: 11, opacity: 0.75, flexShrink: 0 }}>
          ▾
        </span>
      </button>

      <CollisionAwarePopover
        open={surahDropdownOpen}
        onClose={() => setSurahDropdownOpen(false)}
        anchorRef={surahDropdownRef}
        align="start"
        menuWidth={268}
        menuHeight={360}
        role="listbox"
        testId="quran-surah-dropdown-menu"
        sheetTitle={dict.surah}
      >
        <div
          style={{
            width: '100%',
            maxHeight: '100%',
            borderRadius: 4,
            backgroundColor: 'var(--paper-surface-elevated)',
            border: 'none',
            boxShadow: 'none',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            boxSizing: 'border-box',
          }}
        >
          <div
            style={{
              padding: 8,
              borderBottom: 'none',
              flexShrink: 0,
            }}
          >
            <input
              type="text"
              value={surahFilter}
              data-testid="quran-surah-dropdown-search"
              placeholder={dict.search}
              aria-label={dict.search}
              autoFocus
              onChange={(e) => setSurahFilter(e.target.value)}
              style={{
                width: '100%',
                height: 32,
                paddingInline: 8,
                borderRadius: 4,
                border: 'none',
                backgroundColor: 'var(--paper-surface)',
                color: 'var(--paper-ink)',
                fontSize: 13,
                fontFamily: 'inherit',
                boxSizing: 'border-box',
              }}
            />
          </div>
          <div style={{ flex: 1, overflowY: 'auto', padding: 4 }}>
            {filteredSurahs.map((s) => {
              const active = s.surah === surahNum;
              return (
                <button
                  key={s.surah}
                  type="button"
                  role="option"
                  aria-selected={active}
                  data-testid={`quran-surah-option-${s.surah}`}
                  onClick={() => handleSelectSurah(s.surah)}
                  style={{
                    width: '100%',
                    padding: '7px 8px',
                    borderRadius: 4,
                    border: 'none',
                    backgroundColor: active ? 'var(--paper-highlight)' : 'transparent',
                    color: active ? 'var(--paper-accent)' : 'var(--paper-ink)',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    fontFamily: 'inherit',
                    fontSize: 13,
                    fontWeight: active ? 700 : 500,
                    textAlign: 'start',
                  }}
                >
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {formatNumber(s.surah)}. {s.name_en}
                  </span>
                  <span
                    dir="rtl"
                    style={{
                      fontFamily: ARABIC_QURAN_FONT,
                      fontSize: 16,
                      flexShrink: 0,
                    }}
                  >
                    {s.name_ar}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </CollisionAwarePopover>
    </div>
  );

  // Ultra-slim Docked Recitation Mini-Bar (42px–46px, directly above bottom pagination bar)
  const dockedRecitationBar = recitation.state.barVisible ? (
    <div
      data-testid="quran-recitation-minibar"
      data-recitation-status={recitation.state.status}
      style={{
        height: 44,
        width: '100%',
        paddingInline: 'clamp(8px, 2vw, 18px)',
        backgroundColor: 'var(--paper-surface)',
        borderTop: 'none',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 8,
        boxSizing: 'border-box',
        overflow: 'hidden',
      }}
    >
      {/* Transport: Prev Ayah / Play-Pause / Next Ayah + Active Ayah Badge */}
      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
        <button
          type="button"
          data-testid="recite-prev-ayah"
          aria-label={`${dict.previous} ${dict.ayah}`}
          onClick={recitation.prevAyah}
          style={{
            width: 30,
            height: 30,
            borderRadius: 4,
            border: 'none',
            backgroundColor: 'transparent',
            color: 'var(--paper-ink)',
            cursor: 'pointer',
            fontSize: 14,
          }}
        >
          {isRtl ? <SkipForward size={16} /> : <SkipBack size={16} />}
        </button>

        <button
          type="button"
          data-testid="recite-play-pause"
          aria-label={recitation.state.status === 'playing' ? dict.pause : dict.play}
          onClick={recitation.togglePlayPause}
          style={{
            height: 30,
            minWidth: 34,
            paddingInline: 8,
            borderRadius: 4,
            border: 'none',
            backgroundColor: 'var(--paper-highlight)',
            color: 'var(--paper-accent)',
            cursor: 'pointer',
            fontSize: 13,
            fontWeight: 600,
            fontFamily: 'inherit',
          }}
        >
          {recitation.state.status === 'playing'
            ? <Pause size={16} fill="currentColor" />
            : recitation.state.status === 'loading'
              ? <Loader size={16} />
              : <Play size={16} fill="currentColor" />}
        </button>

        <button
          type="button"
          data-testid="recite-next-ayah"
          aria-label={`${dict.next} ${dict.ayah}`}
          onClick={recitation.nextAyah}
          style={{
            width: 30,
            height: 30,
            borderRadius: 4,
            border: 'none',
            backgroundColor: 'transparent',
            color: 'var(--paper-ink)',
            cursor: 'pointer',
            fontSize: 14,
          }}
        >
          {isRtl ? <SkipBack size={16} /> : <SkipForward size={16} />}
        </button>

        <span
          data-testid="recite-active-ayah-label"
          style={{
            fontSize: 12,
            fontWeight: 600,
            color: 'var(--paper-ink)',
            whiteSpace: 'nowrap',
            marginInlineStart: 4,
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {formatNumber(recitation.state.surah ?? surahNum)}:
          {formatNumber(recitation.state.ayah ?? firstVisibleAyahOnPage)}
        </span>
      </div>

      {/* Reciter selector + Speed + Repeat + Close */}
      <div
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 8,
          minWidth: 0,
          flexShrink: 1,
        }}
      >
        <MonochromeDropdown
          ariaLabel={dict.reciter}
          testId="recite-reciter-select"
          value={recitation.state.reciterId}
          options={recitation.reciters.map((r) => ({ value: r.id, label: r.label }))}
          onChange={(val) => recitation.setReciter(val)}
          maxWidth={190}
          align="end"
        />

        <button
          type="button"
          data-testid="recite-speed-toggle"
          aria-label={dict.speed}
          onClick={recitation.cyclePlaybackRate}
          style={{
            height: 28,
            paddingInline: 6,
            borderRadius: 4,
            border: 'none',
            backgroundColor: 'transparent',
            color: 'var(--paper-ink)',
            fontSize: 11,
            fontWeight: 600,
            cursor: 'pointer',
            flexShrink: 0,
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {recitation.state.playbackRate}x
        </button>

        <button
          type="button"
          data-testid="recite-repeat-toggle"
          aria-label={dict.repeat}
          aria-pressed={recitation.state.repeatAyah}
          onClick={recitation.toggleRepeat}
          style={{
            height: 28,
            minWidth: 28,
            paddingInline: 5,
            borderRadius: 4,
            border: recitation.state.repeatAyah
              ? '1px solid var(--paper-accent)'
              : '1px solid var(--paper-border-secondary)',
            backgroundColor: recitation.state.repeatAyah
              ? 'var(--paper-highlight)'
              : 'transparent',
            color: recitation.state.repeatAyah
              ? 'var(--paper-accent)'
              : 'var(--paper-ink-muted)',
            fontSize: 12,
            cursor: 'pointer',
            flexShrink: 0,
          }}
        >
          ↻
        </button>

        <button
          type="button"
          data-testid="recite-close"
          aria-label={dict.close}
          onClick={recitation.closeAndStop}
          style={{
            width: 28,
            height: 28,
            borderRadius: 4,
            border: 'none',
            backgroundColor: 'transparent',
            color: 'var(--paper-ink-muted)',
            fontSize: 16,
            lineHeight: 1,
            cursor: 'pointer',
            flexShrink: 0,
          }}
        >
          ×
        </button>
      </div>
    </div>
  ) : null;

  const mushafScrollLaneRef = useRef<HTMLDivElement | null>(null);
  const fsPageRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const normalPageRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const initialScrollDoneRef = useRef<string>('');
  const programmaticScrollUntilRef = useRef<number>(0);

  // Reset active page when Surah changes
  useEffect(() => {
    setActiveMushafPage(1);
    initialScrollDoneRef.current = '';
    programmaticScrollUntilRef.current = 0;
    if (mushafScrollLaneRef.current) {
      mushafScrollLaneRef.current.scrollTop = 0;
    }
  }, [surahNum]);

  // Normalize bare `/tadabbur/quran/:surah` to `/tadabbur/quran/:surah/1` and resolve initial page vs ayah
  useEffect(() => {
    if (!pack || !authenticMushafPages.length) return;
    const key = `${surahNum}:${initialPage ?? ''}:${initialAyah ?? ''}`;
    if (initialScrollDoneRef.current === key) return;

    const searchParams =
      typeof window !== 'undefined' ? new URLSearchParams(window.location.search || '') : null;
    const explicitQueryAyah = Number.parseInt(searchParams?.get('ayah') || '', 10);
    const hasExplicitAyahQuery = Number.isInteger(explicitQueryAyah) && explicitQueryAyah >= 1;

    let target: AuthenticMushafPage | undefined;
    if (initialPage && initialPage >= 1) {
      const clampedPage = Math.max(1, Math.min(totalMushafPages, initialPage));
      target = authenticMushafPages[clampedPage - 1];
    } else if (hasExplicitAyahQuery) {
      target = authenticMushafPages.find(
        (p) => explicitQueryAyah >= p.firstAyah && explicitQueryAyah <= p.lastAyah
      );
    } else if (initialAyah && initialAyah >= 1) {
      if (!fromIdentify && !fromReminder && initialAyah <= totalMushafPages) {
        // Path segment 3 within page range (e.g. /tadabbur/quran/2/1 or /tadabbur/quran/2/2) resolves to Page
        target = authenticMushafPages[initialAyah - 1];
      } else {
        target = authenticMushafPages.find(
          (p) => initialAyah >= p.firstAyah && initialAyah <= p.lastAyah
        );
      }
    } else {
      target = authenticMushafPages[0];
    }

    initialScrollDoneRef.current = key;
    if (!target) return;

    setActiveMushafPage(target.pageNumber);
    if (
      typeof window !== 'undefined' &&
      window.location?.pathname &&
      (window.location.pathname === `/tadabbur/quran/${surahNum}` ||
        window.location.pathname === `/tadabbur/quran/${surahNum}/`)
    ) {
      window.history.replaceState(
        null,
        '',
        `/tadabbur/quran/${surahNum}/${target.pageNumber}${window.location.search || ''}`
      );
    }
    if (target.pageNumber > 1) {
      programmaticScrollUntilRef.current = Date.now() + 650;
      setTimeout(() => {
        const refMap = isFullScreen ? fsPageRefs.current : normalPageRefs.current;
        refMap.get(target.pageNumber)?.scrollIntoView({ behavior: 'auto', block: 'start' });
      }, 60);
    }
  }, [pack, authenticMushafPages, totalMushafPages, initialPage, initialAyah, fromIdentify, fromReminder, surahNum, isFullScreen]);

  // Track currently visible Mushaf page automatically while scrolling vertically
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined' || !authenticMushafPages.length) return;
    const refMap = isFullScreen ? fsPageRefs.current : normalPageRefs.current;
    const nodes = Array.from(refMap.values());
    if (!nodes.length) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (!initialScrollDoneRef.current || Date.now() < programmaticScrollUntilRef.current) {
          return;
        }
        let bestPage = -1;
        let bestRatio = 0;
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio > bestRatio) {
            const p = Number((entry.target as HTMLElement).getAttribute('data-mushaf-page') || 0);
            if (p > 0) {
              bestRatio = entry.intersectionRatio;
              bestPage = p;
            }
          }
        }
        if (bestPage > 0) {
          setActiveMushafPage(bestPage);
          if (typeof window !== 'undefined' && window.location?.pathname?.startsWith('/tadabbur/quran/')) {
            const nextPath = `/tadabbur/quran/${surahNum}/${bestPage}`;
            if (window.location.pathname !== nextPath) {
              window.history.replaceState(null, '', nextPath);
            }
          }
        }
      },
      {
        root: isFullScreen ? null : mushafScrollLaneRef.current,
        threshold: [0.15, 0.35, 0.6],
      }
    );
    nodes.forEach((n) => io.observe(n));
    return () => io.disconnect();
  }, [surahNum, authenticMushafPages, isFullScreen, showTranslation, showTafseer]);

  const scrollToMushafPage = useCallback(
    (pageNum: number) => {
      if (pageNum > totalMushafPages) {
        if (surahNum < 114) {
          recitation.closeAndStop();
          setSurahNum(surahNum + 1);
          onNavigateSurah(surahNum + 1, 1);
        }
        return;
      }
      if (pageNum < 1) {
        if (surahNum > 1) {
          recitation.closeAndStop();
          setSurahNum(surahNum - 1);
          onNavigateSurah(surahNum - 1, 1);
        }
        return;
      }
      programmaticScrollUntilRef.current = Date.now() + 750;
      setActiveMushafPage(pageNum);
      if (typeof window !== 'undefined' && window.location?.pathname?.startsWith('/tadabbur/quran/')) {
        const nextPath = `/tadabbur/quran/${surahNum}/${pageNum}`;
        if (window.location.pathname !== nextPath) {
          window.history.replaceState(null, '', nextPath);
        }
      }
      const refMap = isFullScreen ? fsPageRefs.current : normalPageRefs.current;
      const targetEl = refMap.get(pageNum);
      if (targetEl) {
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    },
    [totalMushafPages, surahNum, isFullScreen, onNavigateSurah, recitation]
  );

  const handleMushafPrev = useCallback(() => scrollToMushafPage(activeMushafPage - 1), [activeMushafPage, scrollToMushafPage]);
  const handleMushafNext = useCallback(() => scrollToMushafPage(activeMushafPage + 1), [activeMushafPage, scrollToMushafPage]);

  const isPureMushafMode = !showTranslation && !showTafseer;

  const activePageFirstAyah = currentMushafPageObj?.firstAyah ?? 1;

  const activeManzilNumber = useMemo(
    () =>
      Math.max(
        1,
        Math.min(
          7,
          partitions.manzil.filter((mark) => mark <= surahNum * 1000 + activePageFirstAyah).length
        )
      ),
    [surahNum, activePageFirstAyah]
  );

  // Save Continue Reading position silently when scrolling or paging through Mushaf
  useEffect(() => {
    if (!pack || !currentMushafPageObj) return;
    saveUnifiedReadingPosition({
      module: 'quran',
      title: `${dict.surah} ${pack.name_en}`,
      subtitle: `${dict.ayah} ${formatNumber(currentMushafPageObj.firstAyah)} · ${dict.page} ${formatNumber(activeMushafPage)}`,
      route: `/tadabbur/quran/${pack.surah}/${activeMushafPage}?ayah=${currentMushafPageObj.firstAyah}`,
      pageNumber: activeMushafPage,
      itemId: `${pack.surah}:${currentMushafPageObj.firstAyah}`,
    });
  }, [pack, currentMushafPageObj, activeMushafPage, dict.surah, dict.ayah, dict.page, formatNumber]);

  const fullScreenButton = (
    <button
      type="button"
      data-testid="quran-fullscreen-toggle"
      aria-label="Full screen reading mode (F)"
      title="Full screen (F)"
      onClick={() => setIsFullScreen(true)}
      style={{
        width: 32,
        height: 32,
        borderRadius: 4,
        border: 'none',
        backgroundColor: 'transparent',
        color: 'var(--paper-ink)',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        cursor: 'pointer',
      }}
    >
      <FullScreenExpandIcon size={15} />
    </button>
  );

  const renderScrollableMushafStack = (inFullScreen: boolean) => {
    const refMap = inFullScreen ? fsPageRefs.current : normalPageRefs.current;
    if (loadingPack || !pack) {
      return (
        <div
          style={{
            width: '100%',
            minHeight: 320,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'var(--paper-ink-muted)',
            fontSize: 14,
          }}
        >
          {dict.loading}
        </div>
      );
    }

    return (
      <div
        data-testid={inFullScreen ? 'mushaf-fs-scroll-stack' : 'mushaf-scroll-stack'}
        style={{
          width: '100%',
          maxWidth: 680,
          margin: '0 auto',
          display: 'flex',
          flexDirection: 'column',
          gap: 24,
          paddingBlock: inFullScreen ? '12px 110px' : '12px 96px',
          boxSizing: 'border-box',
        }}
      >
        {authenticMushafPages.map((pg) => {
          const pgManzil = Math.max(
            1,
            Math.min(7, partitions.manzil.filter((mark) => mark <= surahNum * 1000 + pg.firstAyah).length)
          );
          return (
            <div
              key={`${surahNum}-p${pg.pageNumber}`}
              data-mushaf-page={pg.pageNumber}
              ref={(el) => {
                if (el) refMap.set(pg.pageNumber, el);
                else refMap.delete(pg.pageNumber);
              }}
              style={{
                width: '100%',
                scrollMarginTop: inFullScreen ? 68 : 12,
              }}
            >
              <MushafPageView
                surahNum={surahNum}
                surahNameAr={pack.name_ar || currentSurahMeta?.name_ar || dict.surah}
                ayahCount={pack.ayah_count ?? currentSurahMeta?.ayah_count ?? 0}
                rukuCount={partitions.rukuCounts[surahNum - 1] ?? 1}
                isMakki={Boolean(partitions.makkah[surahNum - 1])}
                juzNumber={pg.juzNumber}
                pageNumber={pg.pageNumber}
                manzilNumber={pgManzil}
                showSurahBanner={pg.showSurahBanner}
                showBismillah={Boolean(pack.requires_bismillah_header)}
                segments={pg.segments}
                fontSizePx={fontScale.metrics.arabicPx}
                selectedAyahNum={drawerAyah?.ayah ?? focusedAyah}
                recitingAyahNum={reciting ? recitation.state.ayah : null}
                naturalHeight={true}
                onSelectAyah={(ayah, el) => {
                  setFocusedAyah(ayah.ayah);
                  setDrawerAyah(ayah);
                  setSelectedWordToken(null);
                  setAnchorEl(el || null);
                }}
                onSelectWord={(ev, ayah, word) => openWordPopover(ev, ayah, word)}
              />
            </div>
          );
        })}

        {/* Bottom Surah Navigation Card (seamless end-of-Surah continuation) */}
        <div
          dir="rtl"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            paddingTop: 14,
            borderTop: 'none',
          }}
        >
          {surahNum > 1 ? (
            <button
              type="button"
              onClick={() => handleSelectSurah(surahNum - 1)}
              style={{
                height: 36,
                paddingInline: 14,
                borderRadius: 4,
                border: 'none',
                backgroundColor: 'var(--paper-surface)',
                color: 'var(--paper-ink)',
                fontSize: 13,
                fontWeight: 600,
                fontFamily: UI_CHROME_FONT,
                cursor: 'pointer',
              }}
            >
              → {surahsMeta.find((s) => s.surah === surahNum - 1)?.name_ar || `سورة ${surahNum - 1}`}
            </button>
          ) : (
            <span />
          )}
          {surahNum < 114 ? (
            <button
              type="button"
              data-testid="quran-next-surah-btn"
              onClick={() => handleSelectSurah(surahNum + 1)}
              style={{
                height: 36,
                paddingInline: 14,
                borderRadius: 4,
                border: 'none',
                backgroundColor: 'var(--paper-highlight)',
                color: 'var(--paper-accent)',
                fontSize: 13,
                fontWeight: 600,
                fontFamily: UI_CHROME_FONT,
                cursor: 'pointer',
              }}
            >
              {surahsMeta.find((s) => s.surah === surahNum + 1)?.name_ar || `سورة ${surahNum + 1}`} ←
            </button>
          ) : null}
        </div>
      </div>
    );
  };

  const renderScrollableStudyStack = () => {
    if (loadingPack || !pack) {
      return (
        <div style={{ minHeight: 280, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--paper-ink-muted)' }}>
          {dict.loading}
        </div>
      );
    }
    return (
      <div
        data-testid="quran-study-scroll-stack"
        style={{
          width: '100%',
          maxWidth: 780,
          margin: '0 auto',
          display: 'flex',
          flexDirection: 'column',
          gap: 20,
          paddingBlock: '12px 96px',
          paddingInline: 8,
          boxSizing: 'border-box',
        }}
      >
        {authenticMushafPages.map((pg) => (
          <div
            key={`study-${surahNum}-p${pg.pageNumber}`}
            data-mushaf-page={pg.pageNumber}
            ref={(el) => {
              if (el) normalPageRefs.current.set(pg.pageNumber, el);
              else normalPageRefs.current.delete(pg.pageNumber);
            }}
            style={{
              backgroundColor: 'transparent',
              border: 'none',
              borderRadius: 0,
              padding: 'clamp(8px, 2vw, 14px) 0',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
              scrollMarginTop: 12,
            }}
          >
            <div dir="rtl" style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--paper-ink-muted)', paddingBottom: 4, fontFamily: UI_CHROME_FONT }}>
              <span>{pack.name_ar} · {toEasternIndic(surahNum)}</span>
              <span>{dict.page} {formatNumber(pg.pageNumber)}</span>
            </div>
            {pg.segments.map((seg) => {
              const ayah = seg.ayah;
              const tr = showTranslation ? getAyahTranslation(ayah) : '';
              const tf = showTafseer ? getAyahTafseer(ayah)?.text || '' : '';
              const isActive = focusedAyah === ayah.ayah || (reciting && recitation.state.ayah === ayah.ayah);
              return (
                <div
                  key={seg.key}
                  data-ayah-key={ayah.key}
                  data-ayah-num={ayah.ayah}
                  data-canonical-id={'quran:' + ayah.key}
                  data-reciting={reciting && recitation.state.ayah === ayah.ayah}
                  onClick={(ev) => {
                    setFocusedAyah(ayah.ayah);
                    setDrawerAyah(ayah);
                    setSelectedWordToken(null);
                    setAnchorEl(ev.currentTarget);
                  }}
                  style={{
                    padding: '8px 10px',
                    borderRadius: 4,
                    cursor: 'pointer',
                    backgroundColor: isActive ? 'var(--paper-highlight)' : 'transparent',
                    border: 'none',
                  }}
                >
                  <div
                    dir="rtl"
                    lang="ar"
                    style={{
                      fontFamily: INDOPAK_QURAN_FONT,
                      fontSize: fontScale.metrics.arabicPx,
                      lineHeight: 2.1,
                      color: 'var(--paper-ink)',
                      textAlign: 'right',
                    }}
                  >
                    {ayah.words?.length ? ayah.words.map((word, i) => (
                      <React.Fragment key={word.id}>
                        {i > 0 && ' '}
                        <span
                          role="button"
                          tabIndex={0}
                          className="tm-mushaf-word"
                          data-mushaf-word-id={word.id}
                          data-testid={'quran-word-' + ayah.key + '-' + word.position}
                          onClick={event => openWordPopover(event, ayah, word)}
                          onKeyDown={event => {
                            if (event.key === 'Enter' || event.key === ' ') {
                              event.preventDefault();
                              openWordPopover(event, ayah, word);
                            }
                          }}
                        >
                          {normalizeQuranMarks(word.waqf_before)}{normalizeQuranMarks(word.text_uthmani)}{normalizeQuranMarks(word.waqf_after)}
                        </span>
                      </React.Fragment>
                    )) : normalizeQuranMarks(seg.text)}{'\u00A0'}
                    <span style={{ color: 'var(--paper-accent)', fontSize: '0.78em', whiteSpace: 'nowrap' }}>
                      ({toEasternIndic(ayah.ayah)})
                    </span>
                  </div>
                  {showTranslation && tr ? (
                    <div
                      data-translation-for={'quran:' + ayah.key}
                      dir={translationMeta?.dir ?? dir}
                      lang={translationMeta?.lang ?? language}
                      style={{
                        marginTop: 6,
                        fontSize: (translationMeta?.lang ?? language) === 'ur' ? 16 : 14,
                        lineHeight: (translationMeta?.lang ?? language) === 'ur' ? 2.45 : 1.75,
                        fontFamily: (translationMeta?.lang ?? language) === 'ur' ? "'Noto Nastaliq Urdu', serif" : 'inherit',
                        color: 'var(--paper-ink-muted)',
                        textAlign: 'start',
                      }}
                    >
                      {tr}
                    </div>
                  ) : null}
                  {showTafseer && tf ? (
                    <div
                      data-tafseer-ayah={ayah.ayah}
                      dir="auto"
                      style={{
                        marginTop: 8,
                        paddingTop: 6,
                        borderTop: 'none',
                        fontSize: 13,
                        lineHeight: 2.0,
                        color: 'var(--paper-ink)',
                        whiteSpace: 'pre-line',
                      }}
                    >
                      {sanitizeTafseerDisplayText(tf)}
                    </div>
                  ) : showTafseer && activeNumber === ayah.ayah ? (
                    <div role="status" data-testid="tafseer-status"
                      style={{ marginTop: 8, fontSize: 13, color: 'var(--paper-ink-muted)' }}>
                      {editions.loadingCommentary ? dict.loading : dict.tafseerUnavailable}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        ))}
      </div>
    );
  };

  return (
    <>
    <ClassicalBookShell
      paperTheme={paperTheme}
      fontMetrics={fontScale.metrics}
      testId="classical-quran-reader-shell"
      topBar={
        <div style={{ width: '100%', minWidth: 0 }}>
        <ClassicalReaderTopBar
          onBack={onBackToIndex}
          backLabel={dict.back}
          sectionSelectorSlot={surahSelectorSlot}
          toggles={topBarToggles}
          endExtraSlot={fullScreenButton}
          onDecreaseFont={fontScale.decrease}
          onIncreaseFont={fontScale.increase}
          canDecreaseFont={fontScale.canDecrease}
          canIncreaseFont={fontScale.canIncrease}
          paperTheme={paperTheme}
          onSelectPaperTheme={setPaperTheme}
        />
        {(showTranslation || showTafseer) && (
          <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 8, padding: '6px 8px', flexWrap: 'wrap', fontFamily: UI_CHROME_FONT }}>
            {showTranslation && (
              <MonochromeDropdown
                ariaLabel="Translation edition"
                testId="quran-translation-dropdown"
                value={translationId}
                options={(editions.manifest?.translations || []).map((t) => ({
                  value: t.id,
                  lang: t.lang,
                  label: /\([^)]+\)$/.test(t.title) ? t.title : `${t.lang} · ${t.title}`,
                }))}
                onChange={setSelectedTranslation}
                maxWidth={260}
              />
            )}
            {showTafseer && (
              <MonochromeDropdown
                ariaLabel="Tafseer edition"
                testId="quran-tafseer-dropdown"
                value={tafsirId}
                options={(editions.manifest?.tafsirs || []).map((t) => ({
                  value: t.id,
                  lang: t.lang,
                  label: /\([^)]+\)$/.test(t.title) ? t.title : `${t.lang} · ${t.title}`,
                }))}
                onChange={setSelectedTafsir}
                maxWidth={260}
              />
            )}
          </div>
        )}
        {wordPlayback.notice && <div role="status" style={{ fontSize: 12, textAlign: 'center', padding: 2 }}>{wordPlayback.notice}</div>}
        </div>
      }
      dockedBar={dockedRecitationBar}
      bottomBar={
        <ClassicalBottomPaginationBar
          currentPage={activeMushafPage}
          totalPages={totalMushafPages}
          readingDirection="rtl"
          onPrevPage={handleMushafPrev}
          onNextPage={handleMushafNext}
          onGoToPage={scrollToMushafPage}
        />
      }
    >
      {/* Smooth Vertically Scrollable Multi-Ayah Mushaf / Study Lane + Side-by-Side Tafseer Column */}
      <div className="tquran-body-split">
        <ReaderDepthReveal style={{ flex: 1, minWidth: 0, height: '100%' }}>
          <div
            ref={(el) => {
              mushafScrollLaneRef.current = el;
              frameRef.current = el;
            }}
            onWheel={() => {
              manualScrollOverrideRef.current = true;
            }}
            onTouchMove={() => {
              manualScrollOverrideRef.current = true;
            }}
            className="tquran-scroll-lane"
            data-testid={isPureMushafMode ? 'classical-quran-mushaf-lane' : 'classical-quran-study-lane'}
            style={{
              width: '100%',
              height: '100%',
              flex: 1,
              minWidth: 0,
              minHeight: 0,
              overflowY: 'auto',
              overflowX: 'hidden',
              WebkitOverflowScrolling: 'touch',
              paddingInline: 'clamp(4px, 1.5vw, 12px)',
              boxSizing: 'border-box',
            }}
          >
            {isPureMushafMode ? renderScrollableMushafStack(false) : renderScrollableStudyStack()}
          </div>
        </ReaderDepthReveal>

        <TafseerSidebarMotion
          visible={Boolean(showTafseer && pack)}
          onClose={() => toggleTafseer()}
          isRtl={dir === 'rtl'}
        >
          {pack ? (
            <aside
              className="tquran-tafseer-sidebar tquran-scroll-lane"
              data-testid="quran-synced-tafseer-sidebar"
              aria-label="Synced Tafseer"
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingBottom: 10 }}>
                <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--paper-ink)' }}>
                  Tafseer · {pack.name_en} {surahNum}:{activeNumber}
                </span>
                <button
                  type="button"
                  aria-label="Close Tafseer panel"
                  onClick={() => toggleTafseer()}
                  style={{ border: 'none', background: 'transparent', color: 'var(--paper-ink-muted)', fontSize: 18, cursor: 'pointer', lineHeight: 1 }}
                >
                  ×
                </button>
              </div>
              {(() => {
                const targetAyah = pack.ayahs.find((a) => a.ayah === activeNumber);
                const block = targetAyah ? getAyahTafseer(targetAyah) : null;
                if (editions.loadingCommentary) {
                  return <div style={{ fontSize: 13, color: 'var(--paper-ink-muted)' }}>{dict.loading}</div>;
                }
                if (!block?.text) {
                  return <div style={{ fontSize: 13, color: 'var(--paper-ink-muted)' }}>{dict.tafseerUnavailable}</div>;
                }
                return (
                  <div dir="auto" style={{ fontSize: 13.5, lineHeight: 1.95, whiteSpace: 'pre-line', color: 'var(--paper-ink)' }}>
                    {sanitizeTafseerDisplayText(block.text)}
                  </div>
                );
              })()}
            </aside>
          ) : null}
        </TafseerSidebarMotion>
      </div>

      {/* Note: Overlapping floating ClassicalContextPopover removed in favor of MinimalAyahTopBar */}
    </ClassicalBookShell>

    {/* Full-Screen Distraction-Free Scrollable Mushaf Reader Shell */}
    <FullScreenReaderShell
      active={isFullScreen}
      onExit={() => setIsFullScreen(false)}
      title={pack?.name_ar || currentSurahMeta?.name_en || dict.surah}
      subtitle={`${dict.page} ${formatNumber(activeMushafPage)} / ${formatNumber(totalMushafPages)}`}
      readingDirection="rtl"
      currentPage={activeMushafPage}
      totalPages={totalMushafPages}
      onPrevPage={handleMushafPrev}
      onNextPage={handleMushafNext}
      onGoToPage={scrollToMushafPage}
      paperTheme={paperTheme}
      onSelectPaperTheme={setPaperTheme}
      onDecreaseFont={fontScale.decrease}
      onIncreaseFont={fontScale.increase}
      canDecreaseFont={fontScale.canDecrease}
      canIncreaseFont={fontScale.canIncrease}
      overlayOpen={false}
      audioToggle={{
        playing: recitation.state.status === 'playing',
        onToggle: recitation.toggleReciteFromTopBar,
      }}
    >
      {renderScrollableMushafStack(true)}
    </FullScreenReaderShell>

    {/* Anchored Minimal Ayah/Word Action Popover (portaled into fullscreenElement || body) */}
    <MinimalAyahTopBar
      ayah={drawerAyah}
      surahName={pack?.name_en || currentSurahMeta?.name_en || `Surah ${surahNum}`}
      selectedWord={selectedWordToken}
      anchorEl={anchorEl}
      paperTheme={paperTheme}
      meaningOpen={wordMeaningOpen}
      tafseerOpen={showTafseer}
      isBookmarked={Boolean(drawerAyah && savedAyahs.isSaved(drawerAyah.key))}
      isMarkedStop={Boolean(
        drawerAyah &&
          (() => {
            const st = loadReadingProgressState();
            return (
              st.explicitStop?.surahId === drawerAyah.surah &&
              st.explicitStop?.ayahNumber === drawerAyah.ayah
            );
          })()
      )}
      isHighlighted={Boolean(
        drawerAyah &&
          isTextHighlighted(
            selectedWordToken ? selectedWordToken.text_uthmani : drawerAyah.text_uthmani,
            `/tadabbur/quran/${drawerAyah.surah}`
          )
      )}
      copied={Boolean(drawerAyah && copiedId === drawerAyah.key)}
      language={language}
      wordGloss={
        selectedWordToken
          ? selectedWordToken.meanings_by_lang?.[language] ||
            (language === 'ur' ? selectedWordToken.meaning_ur : selectedWordToken.meaning_en) ||
            selectedWordToken.meaning_en ||
            selectedWordToken.meaning_ur ||
            undefined
          : drawerAyah
          ? getAyahTranslation(drawerAyah)
          : undefined
      }
      onRecite={() => {
        if (drawerAyah) recitation.playFromAyah(drawerAyah.surah, drawerAyah.ayah);
      }}
      onToggleMeaning={() => setWordMeaningOpen((v) => !v)}
      onToggleTafseer={() => {
        if (isFullScreen && !showTafseer) {
          setIsFullScreen(false);
        }
        toggleTafseer();
      }}
      onBookmark={() => {
        if (!drawerAyah) return;
        savedAyahs.toggleSave({
          id: drawerAyah.key,
          surahId: drawerAyah.surah,
          surahName: pack?.name_en || `Surah ${drawerAyah.surah}`,
          ayahNumber: drawerAyah.ayah,
          pageNumber: activeMushafPage,
          arabicSnippet: drawerAyah.text_uthmani,
          translationSnippet: getAyahTranslation(drawerAyah),
        });
      }}
      onMarkStop={() => {
        if (!drawerAyah) return;
        const route = `/tadabbur/quran/${drawerAyah.surah}`;
        const surahLabel = pack?.name_en || `Surah ${drawerAyah.surah}`;
        const { marked, next } = toggleExplicitStopAnchor(loadReadingProgressState(), {
          surahId: drawerAyah.surah,
          surahName: surahLabel,
          ayahId: drawerAyah.ayah,
          ayahNumber: drawerAyah.ayah,
          pageNumber: activeMushafPage,
        });
        saveReadingProgressState(next);
        if (marked) {
          setReadingMark(
            `${surahLabel} ${drawerAyah.surah}:${drawerAyah.ayah}`,
            'Stopped here',
            route
          );
          saveUnifiedReadingPosition({
            module: 'quran',
            title: surahLabel,
            subtitle: `Ayah ${drawerAyah.ayah}`,
            route: `${route}/${drawerAyah.ayah}`,
            pageNumber: activeMushafPage,
            itemId: drawerAyah.key,
          });
        } else {
          clearReadingMark(route);
        }
        setDrawerAyah({ ...drawerAyah });
      }}
      onToggleHighlight={() => {
        if (!drawerAyah) return;
        const route = `/tadabbur/quran/${drawerAyah.surah}`;
        const text = selectedWordToken ? selectedWordToken.text_uthmani : drawerAyah.text_uthmani;
        const hlId = makeHighlightId(route, text);
        const res = toggleHighlight(text, route);
        if (!res.highlighted) {
          unwrapHighlightFromDom(hlId);
        }
        setDrawerAyah({ ...drawerAyah });
      }}
      onShare={() => {
        if (!drawerAyah) return;
        const shareUrl = `${window.location.origin}/tadabbur/quran/${drawerAyah.surah}?ayah=${drawerAyah.ayah}`;
        if (navigator.clipboard?.writeText) {
          void navigator.clipboard.writeText(shareUrl).catch(() => {});
        }
        handleCopyText(drawerAyah.key, shareUrl);
      }}
      onCopy={() => {
        if (!drawerAyah) return;
        handleCopyText(
          drawerAyah.key,
          `${drawerAyah.text_uthmani}\n\n${getAyahTranslation(drawerAyah)}\n— ${pack?.name_en || dict.surah} (${drawerAyah.key})`
        );
      }}
      onClose={() => {
        setDrawerAyah(null);
        setSelectedWordToken(null);
        setAnchorEl(null);
        setWordMeaningOpen(false);
      }}
    />
    </>
  );
};

export default ClassicalQuranReaderScreen;
