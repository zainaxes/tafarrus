/**
 * Taffarus Tadabbur — Authentic Printed Indo-Pak Mushaf Page Canvas
 *
 * Implements the classic portrait printed Mushaf layout:
 *  - Centered vertical portrait container (`max-width: 680px`, never stretched 16:9)
 *  - Slim outside-border page header:
 *      - Right: Para / Juz name & number (`تَبٰرَكَ الَّذِیْ ۲۹`)
 *      - Center: Page number (`۵۶۲`)
 *      - Left: Surah name & number (`الملک ۶۷`)
 *  - Crisp double rectangular border (`2px` outer + `1px` inner with corner squares)
 *  - Full-width ornamental Surah Title Banner (right: `آیَاتُهَا`, center: `سُوْرَةُ ... مَكِّيَّةٌ`,
 *    left: `رُكُوْعَاتُهَا`) followed by centered `بِسْمِ اللهِ الرَّحْمٰنِ الرَّحِيْمِ` on its own ruled line
 *  - Continuous justified RTL paragraph (`text-align: justify; text-align-last: justify;`) with
 *    zero isolated ayah boxes and crisp `1px` horizontal ruled line dividers locked to `line-height`
 *  - Inline ornate ayah-end medallions (`۝` with Arabic-Indic digits)
 *  - Soft highlight & click-to-open Translation / Tafseer drawer for any ayah
 *  - Slim outside-border centered Manzil footer (`منزل ۷`)
 */

import React from 'react';
import type { AyahRecord, WordToken } from '../types';
import { BISMILLAH_UTHMANI } from '../realCorpusService';
import { QURAN_MUSHAF_FONT, UI_CHROME_FONT, normalizeQuranMarks } from './quranTypography';
import './quranReaderPolish.css';

export const INDOPAK_QURAN_FONT = QURAN_MUSHAF_FONT;

export const JUZ_NAMES_AR: readonly string[] = [
  'الم',
  'سَيَقُوْلُ',
  'تِلْكَ الرُّسُلُ',
  'لَنْ تَنَالُوا',
  'وَالْمُحْصَنٰتُ',
  'لَا يُحِبُّ اللهُ',
  'وَاِذَا سَمِعُوا',
  'وَلَوْ اَنَّنَا',
  'قَالَ الْمَلَاُ',
  'وَاعْلَمُوْا',
  'يَعْتَذِرُوْنَ',
  'وَمَا مِنْ دَاۤبَّةٍ',
  'وَمَاۤ اُبَرِّئُ',
  'رُبَمَا',
  'سُبْحٰنَ الَّذِیْ',
  'قَالَ اَلَمْ',
  'اِقْتَرَبَ لِلنَّاسِ',
  'قَدْ اَفْلَحَ',
  'وَقَالَ الَّذِيْنَ',
  'اَمَّنْ خَلَقَ',
  'اُتْلُ مَاۤ اُوْحِیَ',
  'وَمَنْ يَّقْنُتْ',
  'وَمَا لِیَ',
  'فَمَنْ اَظْلَمُ',
  'اِلَيْهِ يُرَدُّ',
  'حٰمۤ',
  'قَالَ فَمَا خَطْبُكُمْ',
  'قَدْ سَمِعَ اللهُ',
  'تَبٰرَكَ الَّذِیْ',
  'عَمَّ',
];

const EASTERN_INDIC = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'] as const;

export function toEasternIndic(num: number): string {
  return String(Math.max(0, Math.floor(num))).replace(/\d/g, (d) => EASTERN_INDIC[Number(d)] ?? d);
}

export interface MushafPageSegment {
  key: string;
  ayah: AyahRecord;
  text: string;
  isFinalPart: boolean;
  showRukuMark?: boolean;
  showQuarterMark?: boolean;
  showSajdahMark?: boolean;
}

export interface AuthenticMushafPage {
  pageNumber: number;
  juzNumber: number;
  showSurahBanner: boolean;
  segments: MushafPageSegment[];
  firstAyah: number;
  lastAyah: number;
}

const TASHKEEL_STRIP_RE = /[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;

/**
 * Deterministic printed Indo-Pak Mushaf page grouper.
 * Groups ayahs into real full 13–15 line pages (~680 base Arabic chars on Page 1
 * alongside Surah banner + Bismillah, ~900 base chars on subsequent pages).
 * Guarantees every short Surah (Al-Fatiha, Al-Ikhlas, etc.) sits complete on
 * ONE page and medium Surahs (e.g. Al-Mulk) fill 2–3 authentic justified pages—
 * never 1 ayah per page!
 */
export function buildAuthenticMushafPages(
  ayahs: readonly AyahRecord[],
  surahNum: number,
  rukuCodes: readonly number[] = [],
  quarterCodes: readonly number[] = []
): AuthenticMushafPage[] {
  if (!ayahs || ayahs.length === 0) return [];
  const rukuSet = new Set(rukuCodes);
  const quarterSet = new Set(quarterCodes);

  const FIRST_PAGE_BUDGET = 680;
  const NORMAL_PAGE_BUDGET = 900;

  const pages: AuthenticMushafPage[] = [];
  let current: MushafPageSegment[] = [];
  let currentWeight = 0;

  const pushPage = () => {
    if (!current.length) return;
    pages.push({
      pageNumber: pages.length + 1,
      juzNumber: current[0].ayah.juz || 1,
      showSurahBanner: pages.length === 0,
      segments: current,
      firstAyah: current[0].ayah.ayah,
      lastAyah: current[current.length - 1].ayah.ayah,
    });
    current = [];
    currentWeight = 0;
  };

  for (const ayah of ayahs) {
    const code = surahNum * 1000 + ayah.ayah;
    const text =
      ayah.words && ayah.words.length > 0
        ? ayah.words
            .map((w) => [w.waqf_before, w.text_uthmani, w.waqf_after].filter(Boolean).join(''))
            .join(' ')
        : String(ayah.text_uthmani || '').trim();
    const weight = Math.max(12, text.replace(TASHKEEL_STRIP_RE, '').length + 4);
    const budget = pages.length === 0 ? FIRST_PAGE_BUDGET : NORMAL_PAGE_BUDGET;

    // Pack generously so every page holds multiple ayahs; only break when full
    if (current.length > 0 && currentWeight + weight > budget) {
      pushPage();
    }

    current.push({
      key: `${surahNum}:${ayah.ayah}`,
      ayah,
      text,
      isFinalPart: true,
      showRukuMark: rukuSet.has(code),
      showQuarterMark: quarterSet.has(code),
      showSajdahMark: Boolean(ayah.sajdah_hanafi),
    });
    currentWeight += weight;
  }
  pushPage();
  return pages;
}

export interface MushafPageViewProps {
  surahNum: number;
  surahNameAr: string;
  ayahCount: number;
  rukuCount: number;
  isMakki: boolean;
  juzNumber: number;
  pageNumber: number;
  manzilNumber: number;
  showSurahBanner: boolean;
  showBismillah: boolean;
  segments: MushafPageSegment[];
  fontSizePx: number;
  selectedAyahNum: number | null;
  activeWordId?: string;
  recitingAyahNum: number | null;
  onSelectAyah: (ayah: AyahRecord, anchorEl?: HTMLElement | null) => void;
  onSelectWord?: (ev: React.MouseEvent | React.KeyboardEvent, ayah: AyahRecord, word: WordToken) => void;
  contentRef?: React.Ref<HTMLDivElement>;
  touchHandlers?: React.HTMLAttributes<HTMLDivElement>;
  loading?: boolean;
  loadingLabel?: string;
  /** When true, renders natural full page height for continuous vertical scrolling */
  naturalHeight?: boolean;
}

export const MushafPageView: React.FC<MushafPageViewProps> = ({
  surahNum,
  surahNameAr,
  ayahCount,
  rukuCount,
  isMakki,
  juzNumber,
  pageNumber,
  manzilNumber,
  showSurahBanner,
  showBismillah,
  segments,
  fontSizePx,
  selectedAyahNum,
  recitingAyahNum,
  activeWordId,
  onSelectAyah,
  onSelectWord,
  contentRef,
  touchHandlers,
  loading = false,
  loadingLabel = 'Loading…',
  naturalHeight = false,
}) => {
  const safeJuz = Math.max(1, Math.min(30, juzNumber || 1));
  const juzName = JUZ_NAMES_AR[safeJuz - 1] || '';
  const cleanSurahName = String(surahNameAr || '')
    .replace(/^(?:\s*س\p{M}*و\p{M}*ر\p{M}*ة\p{M}*\s+)+/u, '')
    .trim();
  const revType = isMakki ? 'مَكِّيَّةٌ' : 'مَدَنِيَّةٌ';

  // Integer pixel line height locks Arabic baselines cleanly to horizontal 1px ruled lines
  const safeFont = Math.max(18, Math.min(34, Math.round(fontSizePx || 24)));
  const lineHeightPx = Math.round(safeFont * 2.18);

  return (
    <div
      data-testid="mushaf-page-container"
      style={{
        width: '100%',
        maxWidth: 680,
        margin: '0 auto',
        display: 'flex',
        flexDirection: 'column',
        flex: naturalHeight ? '0 0 auto' : 1,
        minHeight: naturalHeight ? undefined : 0,
        boxSizing: 'border-box',
      }}
    >
      {/* Slim Outside-Border Header (RTL: Right=Juz, Center=Page, Left=Surah) */}
      <div
        dir="rtl"
        data-testid="mushaf-outside-header"
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 1fr) auto minmax(0, 1fr)',
          alignItems: 'center',
          gap: 8,
          paddingInline: 6,
          paddingBottom: 6,
          flexShrink: 0,
          color: 'var(--paper-ink)',
          fontFamily: UI_CHROME_FONT,
        }}
      >
        <div
          style={{
            fontSize: 15,
            fontWeight: 600,
            textAlign: 'right',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {juzName} {toEasternIndic(safeJuz)}
        </div>
        <div
          style={{
            fontSize: 14,
            fontWeight: 700,
            paddingInline: 10,
            paddingBlock: 1,
            borderRadius: 999,
            border: '1px solid var(--paper-border-secondary)',
            color: 'var(--paper-ink)',
            whiteSpace: 'nowrap',
            lineHeight: 1.5,
          }}
        >
          {toEasternIndic(pageNumber)}
        </div>
        <div
          style={{
            fontSize: 15,
            fontWeight: 600,
            textAlign: 'left',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {cleanSurahName} {toEasternIndic(surahNum)}
        </div>
      </div>

      {/* Double Ornamental Rectangular Frame — flattened into clean open editorial sheet */}
      <div
        ref={contentRef}
        {...touchHandlers}
        data-testid="mushaf-double-frame"
        style={{
          position: 'relative',
          flex: naturalHeight ? '0 0 auto' : 1,
          minHeight: naturalHeight ? undefined : 0,
          width: '100%',
          boxSizing: 'border-box',
          border: 'none',
          padding: 0,
          backgroundColor: 'var(--paper-bg)',
          display: 'flex',
          flexDirection: 'column',
          overflow: naturalHeight ? 'visible' : 'hidden',
        }}
      >
        {/* Inner Safe Reading Field */}
        <div
          className="tquran-scroll-lane"
          style={{
            flex: naturalHeight ? '0 0 auto' : 1,
            minHeight: naturalHeight ? undefined : 0,
            width: '100%',
            boxSizing: 'border-box',
            border: 'none',
            padding: 'clamp(10px, 2vw, 18px) clamp(12px, 2.8vw, 24px) clamp(20px, 3vw, 28px)',
            overflowY: naturalHeight ? 'visible' : 'auto',
            overflowX: 'hidden',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          {loading ? (
            <div
              style={{
                flex: 1,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--paper-ink-muted)',
                fontSize: 14,
              }}
            >
              {loadingLabel}
            </div>
          ) : (
            <>
              {/* Ornamental Surah Title Banner */}
              {showSurahBanner ? (
                <div
                  dir="rtl"
                  data-testid="mushaf-surah-banner"
                  style={{
                    width: '100%',
                    flexShrink: 0,
                    marginBottom: showBismillah ? 4 : 8,
                    boxSizing: 'border-box',
                  }}
                >
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'minmax(0, 1fr) auto minmax(0, 1fr)',
                      alignItems: 'center',
                      gap: 8,
                      padding: '10px 4px',
                      backgroundColor: 'transparent',
                      border: 'none',
                      fontFamily: INDOPAK_QURAN_FONT,
                      color: 'var(--paper-ink)',
                    }}
                  >
                    <span
                      style={{
                        fontSize: 13,
                        fontWeight: 600,
                        textAlign: 'right',
                        color: 'var(--paper-ink-muted)',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      آیَاتُهَا {toEasternIndic(ayahCount)}
                    </span>
                    <span
                      style={{
                        fontSize: 'clamp(19px, 3vw, 24px)',
                        fontWeight: 700,
                        lineHeight: 1.5,
                        textAlign: 'center',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      سُوْرَةُ {cleanSurahName}{' '}
                      <span style={{ fontSize: '0.68em', fontWeight: 500, color: 'var(--paper-ink-muted)' }}>
                        {revType}
                      </span>
                    </span>
                    <span
                      style={{
                        fontSize: 13,
                        fontWeight: 600,
                        textAlign: 'left',
                        color: 'var(--paper-ink-muted)',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      رُكُوْعَاتُهَا {toEasternIndic(rukuCount)}
                    </span>
                  </div>

                  {/* Bismillah Centered on Its Own Ruled Line */}
                  {showBismillah ? (
                    <div
                      dir="rtl"
                      data-testid="mushaf-bismillah-line"
                      style={{
                        fontFamily: INDOPAK_QURAN_FONT,
                        fontSize: safeFont,
                        lineHeight: `${lineHeightPx}px`,
                        height: `${lineHeightPx}px`,
                        textAlign: 'center',
                        color: 'var(--paper-ink)',
                        borderBottom: '1px solid var(--paper-rule)',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        marginBottom: 0,
                      }}
                    >
                      {BISMILLAH_UTHMANI}
                    </div>
                  ) : null}
                </div>
              ) : null}

              {/* Continuous Justified RTL Mushaf Text with Ruled Horizontal Lines */}
              <p
                dir="rtl"
                lang="ar"
                data-testid="mushaf-continuous-text"
                style={
                  {
                    '--mushaf-line-h': `${lineHeightPx}px`,
                    margin: 0,
                    padding: 0,
                    width: '100%',
                    fontFamily: INDOPAK_QURAN_FONT,
                    fontSize: `${safeFont}px`,
                    lineHeight: `${lineHeightPx}px`,
                    color: 'var(--paper-ink)',
                    textAlign: 'justify',
                    textAlignLast: 'center',
                    textJustify: 'inter-word',
                    wordSpacing: '0.04em',
                    backgroundImage:
                      'linear-gradient(to bottom, transparent calc(var(--mushaf-line-h) - 1px), var(--paper-rule) calc(var(--mushaf-line-h) - 1px), var(--paper-rule) var(--mushaf-line-h))',
                    backgroundSize: '100% var(--mushaf-line-h)',
                    backgroundRepeat: 'repeat-y',
                    fontSynthesis: 'none',
                  } as React.CSSProperties
                }
              >
                {segments.map((seg) => {
                  const isSelected = selectedAyahNum === seg.ayah.ayah;
                  const isReciting = recitingAyahNum === seg.ayah.ayah;
                  const highlighted = isSelected || isReciting;
                  const interactiveWords = seg.ayah.words?.length ? seg.ayah.words : null;
                  const useWordTap = Boolean(onSelectWord && interactiveWords);
                  const words = isReciting && activeWordId && interactiveWords ? interactiveWords : null;
                  const lastWordStart = seg.text.lastIndexOf(' ') + 1;
                  const renderWord = (word: NonNullable<typeof interactiveWords>[number]) => (
                    <span
                      role={useWordTap ? 'button' : undefined}
                      tabIndex={useWordTap ? 0 : undefined}
                      className={useWordTap ? 'tm-mushaf-word' : undefined}
                      data-mushaf-word-id={word.id}
                      data-active-word={word.id === activeWordId || undefined}
                      onClick={
                        onSelectWord
                          ? (ev) => {
                              ev.stopPropagation();
                              onSelectWord(ev, seg.ayah, word);
                            }
                          : undefined
                      }
                      onKeyDown={
                        onSelectWord
                          ? (ev) => {
                              if (ev.key === 'Enter' || ev.key === ' ') {
                                ev.preventDefault();
                                ev.stopPropagation();
                                onSelectWord(ev, seg.ayah, word);
                              }
                            }
                          : undefined
                      }
                      style={
                        word.id === activeWordId
                          ? {
                              background: 'var(--paper-ink)',
                              color: 'var(--paper-bg)',
                              borderRadius: 3,
                              cursor: useWordTap ? 'pointer' : undefined,
                            }
                          : useWordTap
                          ? { cursor: 'pointer' }
                          : undefined
                      }
                    >
                      {normalizeQuranMarks(word.waqf_before)}{normalizeQuranMarks(word.text_uthmani)}{normalizeQuranMarks(word.waqf_after)}
                    </span>
                  );
                  const displayWords = useWordTap ? interactiveWords : words;
                  return (
                    <span
                      key={seg.key}
                      data-mushaf-ayah="1"
                      data-ayah-key={seg.ayah.key}
                      role="button"
                      tabIndex={0}
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectAyah(seg.ayah, e.currentTarget);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onSelectAyah(seg.ayah, e.currentTarget);
                        }
                      }}
                      style={{
                        display: 'inline',
                        cursor: 'pointer',
                        borderRadius: 4,
                        paddingBlock: 2,
                        backgroundColor: highlighted ? 'var(--paper-highlight)' : 'transparent',
                        transition: 'background-color 140ms ease',
                      }}
                    >
                      {seg.showRukuMark ? (
                        <span aria-hidden="true" style={marginMarkStyle}>ع </span>
                      ) : null}
                      {seg.showQuarterMark ? (
                        <span aria-hidden="true" style={marginMarkStyle}>۞ </span>
                      ) : null}
                      {seg.showSajdahMark ? (
                        <span aria-hidden="true" style={marginMarkStyle}>۩ </span>
                      ) : null}
                      {displayWords ? displayWords.slice(0, -1).map(word => (
                        <React.Fragment key={word.id}>{renderWord(word)}{' '}</React.Fragment>
                      )) : normalizeQuranMarks(seg.text.slice(0, lastWordStart))}
                      <span style={{ whiteSpace: 'nowrap' }} data-mushaf-ending="">
                        {displayWords ? renderWord(displayWords[displayWords.length - 1]) : normalizeQuranMarks(seg.text.slice(lastWordStart))}
                        {seg.isFinalPart && (
                          <>
                            {'\u00A0'}
                            <span
                              aria-label={`Ayah ${seg.ayah.ayah}`}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                position: 'relative',
                                minWidth: '1.3em',
                                height: '1.3em',
                                paddingInline: '0.18em',
                                marginInline: '0.08em',
                                borderRadius: '50%',
                                border: '1.5px solid var(--paper-accent)',
                                color: 'var(--paper-accent)',
                                fontSize: '0.58em',
                                fontWeight: 700,
                                lineHeight: 1,
                                verticalAlign: 'middle',
                                boxShadow: 'inset 0 0 0 1px var(--paper-bg)',
                              }}
                            >
                              {toEasternIndic(seg.ayah.ayah)}
                            </span>
                          </>
                        )}
                      </span>
                      {' '}
                    </span>
                  );
                })}
              </p>
            </>
          )}
        </div>
      </div>

      {/* Slim Outside-Border Footer (Centered Manzil Only) */}
      <div
        dir="rtl"
        data-testid="mushaf-outside-footer"
        style={{
          paddingTop: 5,
          textAlign: 'center',
          fontSize: 13,
          fontWeight: 600,
          color: 'var(--paper-ink-muted)',
          fontFamily: UI_CHROME_FONT,
          flexShrink: 0,
        }}
      >
        منزل {toEasternIndic(Math.max(1, Math.min(7, manzilNumber || 1)))}
      </div>
    </div>
  );
};

const marginMarkStyle: React.CSSProperties = {
  color: 'var(--paper-accent)',
  fontSize: '0.62em',
  fontWeight: 700,
};

function cornerSquareStyle(v: 'top' | 'bottom', h: 'left' | 'right'): React.CSSProperties {
  return {
    position: 'absolute',
    [v]: -2,
    [h]: -2,
    width: 9,
    height: 9,
    border: '2px solid var(--paper-border-primary)',
    backgroundColor: 'var(--paper-bg)',
    pointerEvents: 'none',
    zIndex: 2,
  };
}

export default MushafPageView;
