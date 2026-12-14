/**
 * Taffarus Phase 11 — WhatsApp Hadith & Quran Reference Verifier (`/verify`)
 *
 * Allows users to paste forwarded WhatsApp messages, Arabic snippets, English/Urdu
 * translations, Roman Urdu queries, or citations (`Bukhari 6116`, `2:255`).
 * - Submits strictly via POST `/api/tadabbur/verify` (no query params in public URLs).
 * - Displays documented classical Sunni grading separately from match confidence.
 * - Never labels unfound quotes as "fabricated" solely due to absence from the index.
 */

import React, { useCallback, useState } from 'react';
import { Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { getApiOrigin } from '../../../platform/detect';
import { LAWAIH_TOKENS } from '../../../theme/tokens';
import type { VerifyMatchItem, VerifyResponseDto } from '../../../worker/tadabbur/types';

export interface VerifyScreenProps {
  onNavigate: (path: string) => void;
}

const EXAMPLE_QUERIES: ReadonlyArray<{ label: string; query: string }> = [
  { label: 'Controlling Anger (Bukhari 6116)', query: 'Bukhari 6116' },
  { label: 'Ayatul Kursi (Quran 2:255)', query: '2:255' },
  {
    label: 'Gussa control karne ki hadees',
    query: 'Do not become angry anger advice to the Prophet',
  },
  {
    label: 'Actions judged by intentions',
    query: 'Actions are judged by intentions and every person will get what they intended',
  },
  {
    label: 'Arabic: إِنَّمَا الأَعْمَالُ بِالنِّيَّاتِ',
    query: 'إنما الأعمال بالنيات وإنما لكل امرئ ما نوى',
  },
  {
    label: 'Unverified forward check',
    query: 'Forward this message to 10 people tonight or face bad luck tomorrow',
  },
];

const VERDICT_BADGE_MAP: Record<string, { bg: string; border: string; text: string }> = {
  exact_reference_match: { bg: 'rgba(34,197,94,0.14)', border: 'rgba(34,197,94,0.35)', text: '#86EFAC' },
  strong_textual_match: { bg: 'rgba(52,136,136,0.2)', border: 'rgba(111,179,179,0.45)', text: '#6FB3B3' },
  possible_paraphrase: { bg: 'rgba(200,169,126,0.16)', border: 'rgba(200,169,126,0.4)', text: '#E9CFA8' },
  related_narration: { bg: 'rgba(200,169,126,0.14)', border: 'rgba(200,169,126,0.35)', text: '#E9CFA8' },
  multiple_possible_matches: { bg: 'rgba(52,136,136,0.18)', border: 'rgba(111,179,179,0.4)', text: '#6FB3B3' },
  no_reliable_match_found: { bg: 'rgba(142,150,150,0.14)', border: 'rgba(142,150,150,0.35)', text: '#B3BABA' },
  requires_scholarly_review: { bg: 'rgba(245,158,11,0.14)', border: 'rgba(245,158,11,0.35)', text: '#FCD34D' },
};

export const VerifyScreen: React.FC<VerifyScreenProps> = ({ onNavigate }) => {
  const [quote, setQuote] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [result, setResult] = useState<VerifyResponseDto | null>(null);
  const [copiedReply, setCopiedReply] = useState<boolean>(false);

  const runVerify = useCallback(async (inputText: string) => {
    const trimmed = inputText.trim();
    if (trimmed.length < 3) {
      setErrorMsg('Please paste at least a short phrase, Arabic quote, or reference (e.g., Bukhari 6116 or 2:255).');
      return;
    }
    setLoading(true);
    setErrorMsg('');
    try {
      const origin = getApiOrigin();
      const resp = await fetch(`${origin}/api/tadabbur/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ quote: trimmed }),
      });
      const data = await resp.json();
      if (!resp.ok || !data?.ok) {
        setErrorMsg(data?.error?.message || 'Verification failed. Please try again.');
        setResult(null);
      } else {
        setResult(data as VerifyResponseDto);
      }
    } catch {
      setErrorMsg('Network error while checking reference. Please try again.');
      setResult(null);
    } finally {
      setLoading(false);
    }
  }, []);

  const handleCopyReply = useCallback(async () => {
    if (!result?.whatsapp_reply) return;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(result.whatsapp_reply);
      }
      setCopiedReply(true);
      setTimeout(() => setCopiedReply(false), 1800);
    } catch {
      setCopiedReply(false);
    }
  }, [result]);

  const badgeStyle = result
    ? VERDICT_BADGE_MAP[result.verdict] || VERDICT_BADGE_MAP.no_reliable_match_found
    : VERDICT_BADGE_MAP.no_reliable_match_found;

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: LAWAIH_TOKENS.bgEditorial }}
      contentContainerStyle={{
        padding: 20,
        maxWidth: 820,
        width: '100%',
        alignSelf: 'center',
        gap: 18,
        paddingBottom: 96,
      }}
    >
      {/* Header */}
      <View style={{ gap: 6 }}>
        <Text style={{ color: LAWAIH_TOKENS.accentPrimaryHover, fontSize: 12, fontWeight: '700', letterSpacing: 0.8 }}>
          TAFFARUS REFERENCE CHECKER
        </Text>
        <Text style={{ color: LAWAIH_TOKENS.textHeading, fontSize: 24, fontWeight: '700' }}>
          Verify a Hadith or Quran Reference
        </Text>
        <Text style={{ color: LAWAIH_TOKENS.textSecondary, fontSize: 14, lineHeight: 20 }}>
          Paste any WhatsApp forward, Arabic quote, English/Urdu phrase, or reference (e.g. Bukhari 6116 or 2:255) to trace verified Ahl-us-Sunnah sources.
        </Text>
      </View>

      {/* Input Box */}
      <View
        style={{
          backgroundColor: '#1C2E2E',
          borderRadius: 14,
          borderWidth: 1,
          borderColor: 'rgba(111,179,179,0.22)',
          padding: 14,
          gap: 12,
        }}
      >
        <TextInput
          value={quote}
          onChangeText={setQuote}
          multiline
          numberOfLines={4}
          placeholder="Paste a forwarded Hadith message, Arabic text, or reference like 'Bukhari 6116' or '2:255'..."
          placeholderTextColor="#8E9696"
          style={{
            minHeight: 96,
            color: '#F0F5F5',
            fontSize: 15,
            lineHeight: 22,
            textAlignVertical: 'top',
            padding: 8,
            backgroundColor: '#162424',
            borderRadius: 10,
            borderWidth: 1,
            borderColor: 'rgba(255,255,255,0.08)',
          }}
        />

        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
          <Pressable
            accessibilityRole="button"
            onPress={() => runVerify(quote)}
            disabled={loading}
            style={{
              minHeight: 44,
              paddingHorizontal: 20,
              borderRadius: 10,
              backgroundColor: LAWAIH_TOKENS.accentPrimary,
              justifyContent: 'center',
              alignItems: 'center',
              opacity: loading ? 0.7 : 1,
            }}
          >
            <Text style={{ color: '#0B1212', fontSize: 14, fontWeight: '700' }}>
              {loading ? 'Checking Corpus…' : 'Check Source'}
            </Text>
          </Pressable>

          {quote.length > 0 && (
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setQuote('');
                setResult(null);
                setErrorMsg('');
              }}
              style={{ minHeight: 44, paddingHorizontal: 14, justifyContent: 'center' }}
            >
              <Text style={{ color: LAWAIH_TOKENS.textSecondary, fontSize: 13 }}>Clear</Text>
            </Pressable>
          )}
        </View>
      </View>

      {/* Example Quick Checks */}
      <View style={{ gap: 8 }}>
        <Text style={{ color: LAWAIH_TOKENS.textSecondary, fontSize: 12.5, fontWeight: '600' }}>
          Try Example Checks
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {EXAMPLE_QUERIES.map((ex) => (
            <Pressable
              key={ex.label}
              accessibilityRole="button"
              onPress={() => {
                setQuote(ex.query);
                void runVerify(ex.query);
              }}
              style={{
                minHeight: 36,
                paddingHorizontal: 12,
                paddingVertical: 7,
                borderRadius: 9999,
                borderWidth: 1,
                borderColor: 'rgba(111,179,179,0.28)',
                backgroundColor: '#1C2E2E',
              }}
            >
              <Text style={{ color: '#F0F5F5', fontSize: 12.5 }}>{ex.label}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      {errorMsg ? (
        <View style={{ padding: 12, borderRadius: 10, backgroundColor: 'rgba(233,20,41,0.14)', borderWidth: 1, borderColor: 'rgba(233,20,41,0.35)' }}>
          <Text style={{ color: '#FCA5A5', fontSize: 13.5 }}>{errorMsg}</Text>
        </View>
      ) : null}

      {/* Verdict Output */}
      {result && (
        <View
          style={{
            backgroundColor: '#1C2E2E',
            borderRadius: 14,
            borderWidth: 1,
            borderColor: 'rgba(111,179,179,0.28)',
            padding: 16,
            gap: 14,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
            <View
              style={{
                paddingHorizontal: 12,
                paddingVertical: 5,
                borderRadius: 9999,
                backgroundColor: badgeStyle.bg,
                borderWidth: 1,
                borderColor: badgeStyle.border,
              }}
            >
              <Text style={{ color: badgeStyle.text, fontSize: 12, fontWeight: '700' }}>
                {result.confidence_label}
              </Text>
            </View>
            {result.whatsapp_reply && (
              <Pressable
                accessibilityRole="button"
                onPress={handleCopyReply}
                style={{
                  minHeight: 40,
                  paddingHorizontal: 14,
                  borderRadius: 10,
                  backgroundColor: LAWAIH_TOKENS.accentPrimary,
                  justifyContent: 'center',
                }}
              >
                <Text style={{ color: '#0B1212', fontSize: 12.5, fontWeight: '700' }}>
                  {copiedReply ? 'Copied Reply ✓' : 'Copy WhatsApp Reply'}
                </Text>
              </Pressable>
            )}
          </View>

          <Text style={{ color: '#F0F5F5', fontSize: 15, lineHeight: 22 }}>{result.summary}</Text>

          {result.matches.map((m: VerifyMatchItem) => (
            <View
              key={`${m.entity_type}:${m.canonical_id}`}
              style={{
                backgroundColor: '#162424',
                borderRadius: 12,
                borderWidth: 1,
                borderColor: 'rgba(255,255,255,0.08)',
                padding: 14,
                gap: 10,
              }}
            >
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <Text style={{ color: LAWAIH_TOKENS.accentPrimaryHover, fontSize: 14, fontWeight: '700' }}>
                  {m.reference_label}
                </Text>
                {m.classical_grade && (
                  <Text style={{ color: '#86EFAC', fontSize: 12, fontWeight: '600' }}>
                    {m.classical_grade}{m.classical_grader ? ` · ${m.classical_grader}` : ''}
                  </Text>
                )}
              </View>

              {m.text_arabic ? (
                Platform.OS === 'web' ? (
                  <div
                    dir="rtl"
                    style={{
                      color: '#F0F5F5',
                      fontSize: 18,
                      lineHeight: '34px',
                      textAlign: 'right',
                      unicodeBidi: 'isolate',
                      fontFamily: LAWAIH_TOKENS.fontArabic,
                    }}
                  >
                    {m.text_arabic}
                  </div>
                ) : (
                  <Text
                    style={{
                      color: '#F0F5F5',
                      fontSize: 18,
                      lineHeight: 34,
                      textAlign: 'right',
                      writingDirection: 'rtl',
                      fontFamily: LAWAIH_TOKENS.fontArabic,
                    }}
                  >
                    {m.text_arabic}
                  </Text>
                )
              ) : null}

              {m.text_english ? (
                <Text style={{ color: '#D2E2E2', fontSize: 14, lineHeight: 21 }}>{m.text_english}</Text>
              ) : null}

              {m.text_urdu ? (
                Platform.OS === 'web' ? (
                  <div
                    dir="rtl"
                    style={{
                      color: '#B3BABA',
                      fontSize: 15,
                      lineHeight: '32px',
                      textAlign: 'right',
                      unicodeBidi: 'isolate',
                      fontFamily: LAWAIH_TOKENS.fontUrdu,
                    }}
                  >
                    {m.text_urdu}
                  </div>
                ) : (
                  <Text
                    style={{
                      color: '#B3BABA',
                      fontSize: 15,
                      lineHeight: 32,
                      textAlign: 'right',
                      writingDirection: 'rtl',
                      fontFamily: LAWAIH_TOKENS.fontUrdu,
                    }}
                  >
                    {m.text_urdu}
                  </Text>
                )
              ) : null}

              <View style={{ flexDirection: 'row', gap: 14, flexWrap: 'wrap', paddingTop: 4 }}>
                {Platform.OS === 'web' ? (
                  <a
                    href={m.canonical_url}
                    onClick={(e) => {
                      e.preventDefault();
                      onNavigate(m.canonical_url);
                    }}
                    style={{ color: '#6FB3B3', fontSize: 13, fontWeight: 600, textDecoration: 'none' }}
                  >
                    Open Full Source Page →
                  </a>
                ) : (
                  <Pressable onPress={() => onNavigate(m.canonical_url)}>
                    <Text style={{ color: '#6FB3B3', fontSize: 13, fontWeight: '600' }}>
                      Open Full Source Page →
                    </Text>
                  </Pressable>
                )}
              </View>
            </View>
          ))}

          <Text style={{ color: '#8E9696', fontSize: 12, lineHeight: 18 }}>
            {result.limitations_note}
          </Text>
        </View>
      )}
    </ScrollView>
  );
};

export default VerifyScreen;
