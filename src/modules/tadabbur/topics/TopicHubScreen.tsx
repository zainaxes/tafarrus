/**
 * Taffarus Phases 4 & 6 — Curated Topic Hubs Directory (`/topics`) and Hub Detail (`/topics/:slug`)
 *
 * Uses crawlable `<a href>` anchors on web and preserves the `#212121` / `#2A2A2A` / `#767676` palette.
 */

import React, { useEffect, useState } from 'react';
import { Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { getApiOrigin } from '../../../platform/detect';
import { LAWAIH_TOKENS } from '../../../theme/tokens';

export interface TopicHubScreenProps {
  slug?: string;
  onNavigate: (path: string) => void;
}

interface HubListItem {
  id: number;
  slug: string;
  category_group: string;
  title_en: string;
  title_ur?: string | null;
  aeo_answer_en?: string | null;
}

interface HubDetailPayload {
  ok: boolean;
  hub: {
    slug: string;
    category_group: string;
    title_en: string;
    title_ur?: string | null;
    title_ar?: string | null;
    aeo_answer_en?: string | null;
  };
  ayahs: Array<{
    ayah_key: string;
    surah_number: number;
    ayah_number: number;
    surah_name?: string | null;
    text_uthmani: string;
    text_en: string;
    contextual_note_en?: string | null;
  }>;
  hadiths: Array<{
    hadith_id: string;
    book_slug: string;
    hadith_number: string;
    narrative_title_en?: string | null;
    matn_ar?: string | null;
    text_arabic?: string | null;
    text_english?: string | null;
    classical_grade?: string | null;
    classical_grader?: string | null;
    contextual_note_en?: string | null;
  }>;
  media: Array<{
    track_id: string;
    track_segment_start_sec?: number | null;
    track_title?: string | null;
    speaker_name?: string | null;
    chapter_title?: string | null;
    snippet?: string | null;
  }>;
}

function WebOrNativeLink({
  href,
  label,
  onNavigate,
  style,
}: {
  href: string;
  label: string;
  onNavigate: (path: string) => void;
  style?: React.CSSProperties;
}) {
  if (Platform.OS === 'web') {
    return (
      <a
        href={href}
        onClick={(e) => {
          e.preventDefault();
          onNavigate(href);
        }}
        style={{ color: LAWAIH_TOKENS.textPrimary, textDecoration: 'none', fontWeight: 600, ...style }}
      >
        {label}
      </a>
    );
  }
  return (
    <Pressable onPress={() => onNavigate(href)}>
      <Text style={{ color: LAWAIH_TOKENS.textPrimary, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );
}

export const TopicHubScreen: React.FC<TopicHubScreenProps> = ({ slug, onNavigate }) => {
  const [topics, setTopics] = useState<HubListItem[]>([]);
  const [detail, setDetail] = useState<HubDetailPayload | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [retryNonce, setRetryNonce] = useState<number>(0);

  useEffect(() => {
    let active = true;
    const origin = getApiOrigin();
    setLoading(true);
    setErrorMsg('');

    if (!slug) {
      fetch(`${origin}/api/tadabbur/topics`)
        .then((r) => {
          if (!r.ok) throw new Error('topics fetch failed');
          return r.json();
        })
        .then((data) => {
          if (active && Array.isArray(data?.topics)) {
            setTopics(data.topics);
          }
        })
        .catch(() => {
          if (active) setErrorMsg('Could not load topic hubs right now.');
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    } else {
      fetch(`${origin}/api/tadabbur/topics/${encodeURIComponent(slug)}`)
        .then((r) => {
          if (!r.ok) throw new Error('topic detail fetch failed');
          return r.json();
        })
        .then((data) => {
          if (active) {
            if (data?.ok && data?.hub) {
              setDetail(data as HubDetailPayload);
            } else {
              setErrorMsg('Topic hub not found.');
            }
          }
        })
        .catch(() => {
          if (active) setErrorMsg('Could not load topic details right now.');
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }

    return () => {
      active = false;
    };
  }, [slug, retryNonce]);

  if (!slug) {
    return (
      <ScrollView
        style={{ flex: 1, backgroundColor: LAWAIH_TOKENS.bgEditorial }}
        contentContainerStyle={{ padding: 20, maxWidth: 920, width: '100%', alignSelf: 'center', gap: 16, paddingBottom: 96 }}
      >
        <Text style={{ color: LAWAIH_TOKENS.textHeading, fontSize: 24, fontWeight: '700' }}>
          Islamic topics
        </Text>
        <Text style={{ color: LAWAIH_TOKENS.textSecondary, fontSize: 14 }}>
          Reviewed Ahl-us-Sunnah guides linking Quran Ayahs, graded Hadith families, and scholar Bayans.
        </Text>

        {loading && <Text style={{ color: LAWAIH_TOKENS.textSecondary }}>Loading topics…</Text>}
        {errorMsg ? (
          <View style={{ padding: 14, borderRadius: 10, backgroundColor: LAWAIH_TOKENS.stateDangerSurface, borderWidth: 1, borderColor: LAWAIH_TOKENS.stateDanger, gap: 10 }}>
            <Text style={{ color: LAWAIH_TOKENS.stateDanger, fontSize: 14 }}>{errorMsg}</Text>
            <Pressable
              accessibilityRole="button"
              testID="topics-retry-button"
              onPress={() => setRetryNonce((n) => n + 1)}
              style={{
                alignSelf: 'flex-start',
                minHeight: 38,
                paddingHorizontal: 16,
                borderRadius: 9999,
                backgroundColor: LAWAIH_TOKENS.accentPrimary,
                justifyContent: 'center',
              }}
            >
              <Text style={{ color: LAWAIH_TOKENS.accentOnPrimary, fontSize: 13, fontWeight: '600' }}>Retry</Text>
            </Pressable>
          </View>
        ) : null}

        {!loading && !errorMsg && topics.length === 0 ? (
          <View
            testID="topics-empty-state"
            style={{
              backgroundColor: LAWAIH_TOKENS.bgElevated,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: LAWAIH_TOKENS.borderSubtle,
              padding: 20,
              gap: 10,
            }}
          >
            <Text style={{ color: LAWAIH_TOKENS.textHeading, fontSize: 16, fontWeight: '600' }}>
              No reviewed topic hubs are published yet
            </Text>
            <Text style={{ color: LAWAIH_TOKENS.textSecondary, fontSize: 14, lineHeight: 20 }}>
              Try refreshing, or explore the Quran index and Hadith verification tools in the meantime.
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 4 }}>
              <Pressable
                accessibilityRole="button"
                testID="topics-empty-retry-button"
                onPress={() => setRetryNonce((n) => n + 1)}
                style={{
                  minHeight: 38,
                  paddingHorizontal: 16,
                  borderRadius: 9999,
                  backgroundColor: LAWAIH_TOKENS.accentPrimary,
                  justifyContent: 'center',
                }}
              >
                <Text style={{ color: LAWAIH_TOKENS.accentOnPrimary, fontSize: 13, fontWeight: '600' }}>Retry</Text>
              </Pressable>
              <WebOrNativeLink
                href="/tadabbur/quran"
                label="Open Quran index"
                onNavigate={onNavigate}
                style={{ fontSize: 13, alignSelf: 'center', padding: '0 6px' }}
              />
              <WebOrNativeLink
                href="/verify"
                label="Verify a Hadith"
                onNavigate={onNavigate}
                style={{ fontSize: 13, alignSelf: 'center', padding: '0 6px' }}
              />
            </View>
          </View>
        ) : null}

        <View style={{ gap: 12 }}>
          {topics.map((t) => (
            <View
              key={t.slug}
              style={{
                backgroundColor: LAWAIH_TOKENS.bgElevated,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: LAWAIH_TOKENS.borderSubtle,
                padding: 16,
                gap: 8,
              }}
            >
              <Text style={{ color: LAWAIH_TOKENS.textSubdued, fontSize: 11, textTransform: 'uppercase' }}>
                {t.category_group.replace(/_/g, ' ')}
              </Text>
              <WebOrNativeLink
                href={`/topics/${encodeURIComponent(t.slug)}`}
                label={t.title_en}
                onNavigate={onNavigate}
                style={{ fontSize: 16, color: LAWAIH_TOKENS.textHeading }}
              />
              {t.aeo_answer_en ? (
                <Text style={{ color: LAWAIH_TOKENS.textSecondary, fontSize: 14, lineHeight: 19 }}>{t.aeo_answer_en}</Text>
              ) : null}
            </View>
          ))}
        </View>
      </ScrollView>
    );
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: LAWAIH_TOKENS.bgEditorial }}
      contentContainerStyle={{ padding: 20, maxWidth: 920, width: '100%', alignSelf: 'center', gap: 16, paddingBottom: 96 }}
    >
      <WebOrNativeLink href="/topics" label="All Topic Hubs" onNavigate={onNavigate} style={{ fontSize: 13 }} />

      {loading && <Text style={{ color: LAWAIH_TOKENS.textSecondary }}>Loading topic…</Text>}
      {errorMsg ? (
        <View style={{ padding: 14, borderRadius: 10, backgroundColor: LAWAIH_TOKENS.stateDangerSurface, borderWidth: 1, borderColor: LAWAIH_TOKENS.stateDanger, gap: 10 }}>
          <Text style={{ color: LAWAIH_TOKENS.stateDanger, fontSize: 14 }}>{errorMsg}</Text>
          <Pressable
            accessibilityRole="button"
            testID="topic-detail-retry-button"
            onPress={() => setRetryNonce((n) => n + 1)}
            style={{
              alignSelf: 'flex-start',
              minHeight: 38,
              paddingHorizontal: 16,
              borderRadius: 9999,
              backgroundColor: LAWAIH_TOKENS.accentPrimary,
              justifyContent: 'center',
            }}
          >
            <Text style={{ color: LAWAIH_TOKENS.accentOnPrimary, fontSize: 13, fontWeight: '600' }}>Retry</Text>
          </Pressable>
        </View>
      ) : null}

      {detail?.hub && (
        <>
          <View style={{ gap: 8 }}>
            <Text style={{ color: LAWAIH_TOKENS.textSecondary, fontSize: 12, fontWeight: '600', textTransform: 'uppercase' }}>
              {detail.hub.category_group.replace(/_/g, ' ')}
            </Text>
            <Text style={{ color: LAWAIH_TOKENS.textHeading, fontSize: 24, fontWeight: '700' }}>
              {detail.hub.title_en}
            </Text>
            {detail.hub.title_ur ? (
              Platform.OS === 'web' ? (
                <div
                  dir="rtl"
                  style={{
                    color: LAWAIH_TOKENS.textSecondary,
                    fontSize: 16,
                    lineHeight: '32px',
                    textAlign: 'right',
                    unicodeBidi: 'isolate',
                    fontFamily: LAWAIH_TOKENS.fontUrdu,
                  }}
                >
                  {detail.hub.title_ur}
                </div>
              ) : (
                <Text style={{ color: LAWAIH_TOKENS.textSecondary, fontSize: 16, textAlign: 'right', writingDirection: 'rtl', fontFamily: LAWAIH_TOKENS.fontUrdu }}>
                  {detail.hub.title_ur}
                </Text>
              )
            ) : null}
          </View>

          {detail.hub.aeo_answer_en ? (
            <View style={{ backgroundColor: LAWAIH_TOKENS.bgElevated, borderRadius: 12, borderWidth: 1, borderColor: LAWAIH_TOKENS.borderHover, padding: 16, gap: 8 }}>
              <Text style={{ color: LAWAIH_TOKENS.textSecondary, fontSize: 12, fontWeight: '600' }}>Quick answer</Text>
              <Text style={{ color: LAWAIH_TOKENS.textPrimary, fontSize: 16, lineHeight: 24 }}>{detail.hub.aeo_answer_en}</Text>
            </View>
          ) : null}

          {detail.ayahs.length > 0 && (
            <View style={{ gap: 12 }}>
              <Text style={{ color: LAWAIH_TOKENS.textHeading, fontSize: 18, fontWeight: '600' }}>Quran verses</Text>
              {detail.ayahs.map((a) => (
                <View key={a.ayah_key} style={{ backgroundColor: LAWAIH_TOKENS.bgElevated, borderRadius: 12, padding: 16, gap: 8, borderWidth: 1, borderColor: LAWAIH_TOKENS.borderSubtle }}>
                  <WebOrNativeLink
                    href={`/quran/${a.surah_number}/${a.ayah_number}`}
                    label={`Surah ${a.surah_name || a.surah_number} (${a.ayah_key})`}
                    onNavigate={onNavigate}
                    style={{ fontSize: 14 }}
                  />
                  {Platform.OS === 'web' ? (
                    <div
                      dir="rtl"
                      style={{ color: LAWAIH_TOKENS.textPrimary, fontSize: 20, lineHeight: '36px', textAlign: 'right', unicodeBidi: 'isolate', fontFamily: LAWAIH_TOKENS.fontArabic }}
                    >
                      {a.text_uthmani}
                    </div>
                  ) : (
                    <Text style={{ color: LAWAIH_TOKENS.textPrimary, fontSize: 20, lineHeight: 36, textAlign: 'right', writingDirection: 'rtl', fontFamily: LAWAIH_TOKENS.fontArabic }}>
                      {a.text_uthmani}
                    </Text>
                  )}
                  <Text style={{ color: LAWAIH_TOKENS.textSecondary, fontSize: 14, lineHeight: 21 }}>{a.text_en}</Text>
                </View>
              ))}
            </View>
          )}

          {detail.hadiths.length > 0 && (
            <View style={{ gap: 12 }}>
              <Text style={{ color: LAWAIH_TOKENS.textHeading, fontSize: 18, fontWeight: '600' }}>Graded hadith references</Text>
              {detail.hadiths.map((h) => (
                <View key={h.hadith_id} style={{ backgroundColor: LAWAIH_TOKENS.bgElevated, borderRadius: 12, padding: 16, gap: 8, borderWidth: 1, borderColor: LAWAIH_TOKENS.borderSubtle }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                    <WebOrNativeLink
                      href={`/hadith/${encodeURIComponent(h.book_slug)}/${encodeURIComponent(h.hadith_number)}`}
                      label={`${h.book_slug} ${h.hadith_number}`}
                      onNavigate={onNavigate}
                      style={{ fontSize: 14 }}
                    />
                    {h.classical_grade ? (
                      <Text style={{ color: LAWAIH_TOKENS.stateSuccess, fontSize: 12, fontWeight: '600' }}>
                        {h.classical_grade}{h.classical_grader ? ` · ${h.classical_grader}` : ''}
                      </Text>
                    ) : null}
                  </View>
                  {(h.matn_ar || h.text_arabic) ? (
                    Platform.OS === 'web' ? (
                      <div
                        dir="rtl"
                        style={{ color: LAWAIH_TOKENS.textPrimary, fontSize: 18, lineHeight: '34px', textAlign: 'right', unicodeBidi: 'isolate', fontFamily: LAWAIH_TOKENS.fontArabic }}
                      >
                        {h.matn_ar || h.text_arabic}
                      </div>
                    ) : (
                      <Text style={{ color: LAWAIH_TOKENS.textPrimary, fontSize: 18, lineHeight: 34, textAlign: 'right', writingDirection: 'rtl', fontFamily: LAWAIH_TOKENS.fontArabic }}>
                        {h.matn_ar || h.text_arabic}
                      </Text>
                    )
                  ) : null}
                  {h.text_english ? (
                    <Text style={{ color: LAWAIH_TOKENS.textSecondary, fontSize: 14, lineHeight: 21 }}>{h.text_english}</Text>
                  ) : null}
                </View>
              ))}
            </View>
          )}

          {detail.media.length > 0 && (
            <View style={{ gap: 12 }}>
              <Text style={{ color: LAWAIH_TOKENS.textHeading, fontSize: 18, fontWeight: '600' }}>Related bayans and clips</Text>
              {detail.media.map((m, idx) => (
                <View key={`${m.track_id}-${idx}`} style={{ backgroundColor: LAWAIH_TOKENS.bgElevated, borderRadius: 12, padding: 16, gap: 4, borderWidth: 1, borderColor: LAWAIH_TOKENS.borderSubtle }}>
                  <WebOrNativeLink
                    href={`/track/${encodeURIComponent(m.track_id)}${m.track_segment_start_sec ? `?t=${m.track_segment_start_sec}` : ''}`}
                    label={m.chapter_title || m.track_title || 'Open Bayan'}
                    onNavigate={onNavigate}
                    style={{ fontSize: 14 }}
                  />
                  {m.speaker_name ? <Text style={{ color: LAWAIH_TOKENS.textSubdued, fontSize: 12 }}>{m.speaker_name}</Text> : null}
                  {m.snippet ? <Text style={{ color: LAWAIH_TOKENS.textSecondary, fontSize: 13 }}>{m.snippet}</Text> : null}
                </View>
              ))}
            </View>
          )}
        </>
      )}
    </ScrollView>
  );
};

export default TopicHubScreen;
