import React, { useEffect, useMemo, useState } from 'react';
import { Platform, ScrollView, Text, View } from 'react-native';
import { loadHadithBook, type LoadedHadithBook } from './realCorpusService';
import { type TadabburColorScheme } from './tadabburState';
import { getResolvedPalette, LAWAIH_TOKENS } from '../../theme/tokens';
import {
  CURATED_SAHIHAYN_HADITHS,
  searchHadithEntries,
  type VerifiedHadithItem,
} from './verifiedSunniCorpus';

export interface TadabburHadithSpaceProps {
  theme: TadabburColorScheme;
}

const ARABIC_FONT = LAWAIH_TOKENS.fontArabic;
const SANS_FONT = LAWAIH_TOKENS.fontSans;
const PAGE_BATCH = 30;
const TAB_TRANSITION = 'color 180ms cubic-bezier(0.2, 0, 0, 1), border-color 180ms cubic-bezier(0.2, 0, 0, 1)';

export const TadabburHadithSpace: React.FC<TadabburHadithSpaceProps> = ({
  theme,
}) => {
  const palette = getResolvedPalette(theme);
  const [collection, setCollection] = useState<'bukhari' | 'muslim'>('bukhari');
  const [query, setQuery] = useState('');
  const [loadedBook, setLoadedBook] = useState<LoadedHadithBook | null>(null);
  const [loadingFull, setLoadingFull] = useState(false);
  const [visibleCount, setVisibleCount] = useState(PAGE_BATCH);

  useEffect(() => {
    let active = true;
    setLoadingFull(true);
    setVisibleCount(PAGE_BATCH);
    loadHadithBook(collection)
      .then((book) => {
        if (active) {
          setLoadedBook(book);
          setLoadingFull(false);
        }
      })
      .catch(() => {
        if (active) {
          setLoadedBook(null);
          setLoadingFull(false);
        }
      });
    return () => {
      active = false;
    };
  }, [collection]);

  const chapterMap = useMemo(() => {
    const map = new Map<number, string>();
    for (const ch of loadedBook?.chapters || []) {
      map.set(ch.id, ch.english || ch.arabic);
    }
    return map;
  }, [loadedBook]);

  const entries: VerifiedHadithItem[] = useMemo(() => {
    if (loadedBook && loadedBook.hadiths.length > 0) {
      const label = collection === 'bukhari' ? 'Sahih al-Bukhari' : 'Sahih Muslim';
      const grade: VerifiedHadithItem['grade'] =
        collection === 'bukhari' ? 'Sahih (Sahih al-Bukhari)' : 'Sahih (Sahih Muslim)';
      return loadedBook.hadiths.map((h) => ({
        id: `${collection}-${h.id}`,
        collection,
        collectionLabel: label,
        hadithNumber: h.idInBook,
        bookName: chapterMap.get(h.chapterId) || `Book ${h.chapterId}`,
        grade,
        narrator: h.englishNarrator || '',
        arabic: h.arabic,
        english: h.englishText || '',
      }));
    }
    return CURATED_SAHIHAYN_HADITHS.filter((h) => h.collection === collection);
  }, [loadedBook, collection, chapterMap]);

  const filtered = useMemo(() => searchHadithEntries(entries, query), [entries, query]);
  const visible = useMemo(() => filtered.slice(0, visibleCount), [filtered, visibleCount]);

  if (Platform.OS !== 'web') {
    return (
      <ScrollView style={{ flex: 1, backgroundColor: palette.bgCanvas, padding: 20 }}>
        {visible.slice(0, 10).map((item) => (
          <View key={item.id} style={{ paddingVertical: 16 }}>
            <Text style={{ color: palette.textPrimary, fontSize: 18, textAlign: 'right' }}>{item.arabic}</Text>
            <Text style={{ color: palette.textSecondary, fontSize: 14, marginTop: 8 }}>{item.english}</Text>
          </View>
        ))}
      </ScrollView>
    );
  }

  return (
    <div
      data-testid="tadabbur-hadith-space"
      style={{
        flex: 1,
        height: '100%',
        overflowY: 'auto',
        backgroundColor: palette.bgCanvas,
        color: palette.textPrimary,
        fontFamily: SANS_FONT,
      }}
    >
      <div
        style={{
          maxWidth: 760,
          margin: '0 auto',
          padding: '28px 24px 80px',
          display: 'flex',
          flexDirection: 'column',
          gap: 24,
        }}
      >
        {/* Collection Switch + Search */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 16,
            borderBottom: `1px solid ${palette.borderSubtle}`,
            paddingBottom: 16,
          }}
        >
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 20 }}>
            {(
              [
                { slug: 'bukhari', label: 'Sahih al-Bukhari' },
                { slug: 'muslim', label: 'Sahih Muslim' },
              ] as const
            ).map((item) => {
              const active = collection === item.slug;
              return (
                <button
                  key={item.slug}
                  type="button"
                  aria-pressed={active}
                  data-testid={`hadith-collection-${item.slug}`}
                  onClick={() => setCollection(item.slug)}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    borderBottom: active ? `2px solid ${palette.accentPrimary}` : '2px solid transparent',
                    padding: '8px 0',
                    marginBottom: -17,
                    color: active ? palette.textPrimary : palette.textSubdued,
                    fontSize: 14,
                    fontWeight: active ? 600 : 500,
                    cursor: 'pointer',
                    transition: TAB_TRANSITION,
                  }}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          <input
            type="search"
            data-testid="hadith-search-input"
            aria-label="Search Hadith"
            autoComplete="off"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setVisibleCount(PAGE_BATCH);
            }}
            placeholder="Search Hadith #, Arabic, or keyword…"
            style={{
              width: 'min(280px, 100%)',
              height: 34,
              padding: '0 12px',
              borderRadius: 6,
              border: `1px solid ${palette.borderSubtle}`,
              backgroundColor: palette.bgSurface,
              color: palette.textPrimary,
              fontSize: 13,
            }}
          />
        </div>

        {/* Quiet Count Line */}
        <div
          className="tabular-nums"
          style={{
            fontSize: 12,
            color: palette.textSubdued,
            display: 'flex',
            justifyContent: 'space-between',
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          <span>
            {filtered.length.toLocaleString()} narrations
          </span>
          {loadingFull ? <span>Syncing full collection…</span> : null}
        </div>

        {/* Unboxed Editorial Hadith Stream */}
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          {visible.length === 0 ? (
            <div style={{ padding: '40px 0', color: palette.textSubdued, fontSize: 14 }}>
              No matching Hadith found. Try another keyword or clear your search.
            </div>
          ) : (
            visible.map((h) => (
              <article
                key={h.id}
                style={{
                  padding: '24px 0',
                  borderBottom: `1px solid ${palette.borderSubtle}`,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 16,
                }}
              >
                {/* Metadata Line (Zero pills, quiet inline text) */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: 8,
                    fontSize: 12,
                    color: palette.textSubdued,
                  }}
                >
                  <span className="tabular-nums" style={{ fontVariantNumeric: 'tabular-nums' }}>
                    <span style={{ color: palette.textPrimary, fontWeight: 600 }}>
                      {h.collectionLabel} #{h.hadithNumber}
                    </span>
                    {' · '}
                    {h.bookName}
                    {' · '}
                    <span style={{ color: palette.textSecondary, fontWeight: 500 }}>{h.grade}</span>
                  </span>
                </div>

                {/* Arabic Matn */}
                <div
                  dir="rtl"
                  style={{
                    fontFamily: ARABIC_FONT,
                    fontSize: 24,
                    lineHeight: 2.15,
                    letterSpacing: 0,
                    textAlign: 'right',
                    color: palette.textPrimary,
                  }}
                >
                  {h.arabic}
                </div>

                {/* Narrator + English Translation */}
                {h.narrator || h.english ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {h.narrator ? (
                      <div style={{ fontSize: 13, color: palette.textSubdued, fontWeight: 500 }}>
                        {h.narrator}
                      </div>
                    ) : null}
                    {h.english ? (
                      <div style={{ fontSize: 14, lineHeight: 1.75, color: palette.textSecondary }}>
                        {h.english}
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </article>
            ))
          )}
        </div>

        {visibleCount < filtered.length ? (
          <button
            type="button"
            onClick={() => setVisibleCount((c) => c + PAGE_BATCH)}
            style={{
              alignSelf: 'center',
              height: 36,
              padding: '0 16px',
              borderRadius: 6,
              border: `1px solid ${palette.borderStrong}`,
              backgroundColor: 'transparent',
              color: palette.textPrimary,
              fontSize: 13,
              fontWeight: 500,
              cursor: 'pointer',
              fontVariantNumeric: 'tabular-nums',
              transition: TAB_TRANSITION,
            }}
          >
            Load more ({filtered.length - visibleCount} remaining)
          </button>
        ) : null}
      </div>
    </div>
  );
};

export default TadabburHadithSpace;
