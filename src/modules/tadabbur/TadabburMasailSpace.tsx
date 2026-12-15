import React, { useMemo, useState } from 'react';
import { Platform, ScrollView, Text, View } from 'react-native';
import { type TadabburColorScheme } from './tadabburState';
import { getResolvedPalette, LAWAIH_TOKENS } from '../../theme/tokens';
import {
  VERIFIED_MASAIL_CORPUS,
  searchMasailEntries,
  type VerifiedMasalaItem,
} from './verifiedSunniCorpus';
import { MASAIL_URDU_FONT } from './masail/masailScriptUtils';

export interface TadabburMasailSpaceProps {
  theme: TadabburColorScheme;
  initialSlug?: string;
}

const TOPICS = ['All', 'Taharah', 'Salah', 'Sawm', 'Zakat', 'Muamalat'] as const;
const URDU_FONT = MASAIL_URDU_FONT;
const SANS_FONT = LAWAIH_TOKENS.fontSans;
const TAB_TRANSITION = 'color 180ms cubic-bezier(0.2, 0, 0, 1), border-color 180ms cubic-bezier(0.2, 0, 0, 1)';

export const TadabburMasailSpace: React.FC<TadabburMasailSpaceProps> = ({
  theme,
  initialSlug,
}) => {
  const palette = getResolvedPalette(theme);
  const [topic, setTopic] = useState<string>('All');
  const [query, setQuery] = useState<string>('');
  const [lang, setLang] = useState<'en' | 'ur'>('en');

  const items = useMemo(() => {
    const base = initialSlug
      ? VERIFIED_MASAIL_CORPUS.filter((m) => m.slug === initialSlug)
      : VERIFIED_MASAIL_CORPUS;
    return searchMasailEntries(base.length > 0 ? base : VERIFIED_MASAIL_CORPUS, query, topic);
  }, [initialSlug, query, topic]);

  if (Platform.OS !== 'web') {
    return (
      <ScrollView style={{ flex: 1, backgroundColor: palette.bgCanvas, padding: 20 }}>
        {items.map((m) => (
          <View key={m.id} style={{ paddingVertical: 16 }}>
            <Text style={{ color: palette.textPrimary, fontSize: 16, fontWeight: '600' }}>{m.questionEn}</Text>
            <Text style={{ color: palette.textSecondary, fontSize: 14, marginTop: 8 }}>{m.rulingEn}</Text>
          </View>
        ))}
      </ScrollView>
    );
  }

  return (
    <div
      data-testid="tadabbur-masail-space"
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
        {/* Topic Filter + Search + UR/EN */}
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
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
            {TOPICS.map((t) => {
              const active = topic === t;
              return (
                <button
                  key={t}
                  type="button"
                  aria-pressed={active}
                  data-testid={`masail-topic-${t.toLowerCase()}`}
                  onClick={() => setTopic(t)}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    borderBottom: active ? `2px solid ${palette.accentPrimary}` : '2px solid transparent',
                    padding: '8px 0',
                    marginBottom: -17,
                    color: active ? palette.textPrimary : palette.textSubdued,
                    fontSize: 13,
                    fontWeight: active ? 600 : 500,
                    cursor: 'pointer',
                    transition: TAB_TRANSITION,
                  }}
                >
                  {t}
                </button>
              );
            })}
          </div>

          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <input
              type="search"
              data-testid="masail-search-input"
              aria-label="Search Fiqh entries"
              autoComplete="off"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search Wudu, Salah, Zakat, Urdu…"
              style={{
                width: 'min(230px, 55vw)',
                height: 34,
                padding: '0 12px',
                borderRadius: 6,
                border: `1px solid ${palette.borderSubtle}`,
                backgroundColor: palette.bgSurface,
                color: palette.textPrimary,
                fontSize: 13,
              }}
            />

            <div
              style={{
                display: 'inline-flex',
                borderRadius: 6,
                border: `1px solid ${palette.borderSubtle}`,
                backgroundColor: palette.bgSurface,
                padding: 2,
              }}
            >
              {(['en', 'ur'] as const).map((code) => (
                <button
                  key={code}
                  type="button"
                  aria-pressed={lang === code}
                  onClick={() => setLang(code)}
                  style={{
                    height: 28,
                    padding: '0 8px',
                    border: 'none',
                    borderRadius: 4,
                    background: lang === code ? palette.bgElevated : 'transparent',
                    color: lang === code ? palette.textPrimary : palette.textSubdued,
                    fontSize: 11,
                    fontWeight: 600,
                    textTransform: 'uppercase',
                    cursor: 'pointer',
                    transition: TAB_TRANSITION,
                  }}
                >
                  {code}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Unboxed Editorial Masail Entries with Exact Book / Volume / Part / Page Citations */}
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          {items.length === 0 ? (
            <div style={{ padding: '40px 0', color: palette.textSubdued, fontSize: 14 }}>
              No matching Fiqh entry found. Try another topic or clear your search.
            </div>
          ) : (
            items.map((item: VerifiedMasalaItem) => (
              <article
                key={item.id}
                style={{
                  padding: '24px 0',
                  borderBottom: `1px solid ${palette.borderSubtle}`,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 12,
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    fontSize: 12,
                    color: palette.textSubdued,
                  }}
                >
                  <span className="tabular-nums" style={{ fontVariantNumeric: 'tabular-nums' }}>
                    {item.topic} · {item.bookTitle} · {item.volume}, {item.part}, {item.page}
                  </span>
                </div>

                <h3
                  dir={lang === 'ur' ? 'rtl' : 'ltr'}
                  lang={lang === 'ur' ? 'ur' : 'en'}
                  style={{
                    margin: 0,
                    fontFamily: lang === 'ur' ? URDU_FONT : SANS_FONT,
                    fontSize: lang === 'ur' ? 20 : 18,
                    fontWeight: lang === 'ur' ? 400 : 600,
                    letterSpacing: lang === 'ur' ? 0 : undefined,
                    wordSpacing: lang === 'ur' ? '0.06em' : undefined,
                    fontFeatureSettings: lang === 'ur' ? '"kern" 1, "liga" 1, "calt" 1' : undefined,
                    lineHeight: lang === 'ur' ? 2.45 : 1.45,
                    paddingBlock: lang === 'ur' ? 4 : 0,
                    color: palette.textPrimary,
                    textAlign: lang === 'ur' ? 'right' : 'left',
                  }}
                >
                  {lang === 'ur' ? item.questionUr : item.questionEn}
                </h3>

                <p
                  dir={lang === 'ur' ? 'rtl' : 'ltr'}
                  lang={lang === 'ur' ? 'ur' : 'en'}
                  style={{
                    margin: 0,
                    fontFamily: lang === 'ur' ? URDU_FONT : SANS_FONT,
                    fontSize: lang === 'ur' ? 18 : 14,
                    fontWeight: 400,
                    letterSpacing: lang === 'ur' ? 0 : undefined,
                    wordSpacing: lang === 'ur' ? '0.06em' : undefined,
                    fontFeatureSettings: lang === 'ur' ? '"kern" 1, "liga" 1, "calt" 1' : undefined,
                    lineHeight: lang === 'ur' ? 2.5 : 1.78,
                    paddingBlock: lang === 'ur' ? 4 : 0,
                    color: palette.textSecondary,
                    textAlign: lang === 'ur' ? 'right' : 'left',
                  }}
                >
                  {lang === 'ur' ? item.rulingUr : item.rulingEn}
                </p>

                <div
                  style={{
                    fontSize: 13,
                    lineHeight: 1.6,
                    color: palette.textSubdued,
                  }}
                >
                  Conditions: {item.conditionsEn}
                </div>
              </article>
            ))
          )}
        </div>

        <div style={{ fontSize: 12, color: palette.textSubdued, textAlign: 'center', paddingTop: 8 }}>
          Verified Sunni sources only · Consult a qualified Mufti for personal rulings.
        </div>
      </div>
    </div>
  );
};

export default TadabburMasailSpace;
