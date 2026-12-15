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
  exact_reference_match: { bg: LAWAIH_TOKENS.stateSuccessSurface, border: LAWAIH_TOKENS.stateSuccess, text: LAWAIH_TOKENS.stateSuccess },
  strong_textual_match: { bg: LAWAIH_TOKENS.bgSurface, border: LAWAIH_TOKENS.borderStrong, text: LAWAIH_TOKENS.textPrimary },
  possible_paraphrase: { bg: LAWAIH_TOKENS.stateWarningSurface, border: LAWAIH_TOKENS.stateWarning, text: LAWAIH_TOKENS.stateWarning },
  related_narration: { bg: LAWAIH_TOKENS.stateWarningSurface, border: LAWAIH_TOKENS.stateWarning, text: LAWAIH_TOKENS.stateWarning },
  multiple_possible_matches: { bg: LAWAIH_TOKENS.bgSurface, border: LAWAIH_TOKENS.borderHover, text: LAWAIH_TOKENS.textSecondary },
  no_reliable_match_found: { bg: LAWAIH_TOKENS.bgSurface, border: LAWAIH_TOKENS.borderSubtle, text: LAWAIH_TOKENS.textSecondary },
  requires_scholarly_review: { bg: LAWAIH_TOKENS.stateWarningSurface, border: LAWAIH_TOKENS.stateWarning, text: LAWAIH_TOKENS.stateWarning },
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
        gap: 16,
        paddingBottom: 96,
      }}
    >
      {/* Header */}
      <View style={{ gap: 8 }}>
        <Text style={{ color: LAWAIH_TOKENS.textHeading, fontSize: 24, fontWeight: '700' }}>
          Verify a Hadith or Quran reference
        </Text>
        <Text style={{ color: LAWAIH_TOKENS.textSecondary, fontSize: 14, lineHeight: 20 }}>
          Paste any WhatsApp forward, Arabic quote, English/Urdu phrase, or reference (e.g. Bukhari 6116 or 2:255) to trace verified Ahl-us-Sunnah sources.
        </Text>
      </View>

      {/* Input Box */}
      <View
        style={{
          backgroundColor: LAWAIH_TOKENS.bgElevated,
          borderRadius: 12,
          borderWidth: 1,
          borderColor: LAWAIH_TOKENS.borderSubtle,
          padding: 16,
          gap: 12,
        }}
      >
        <TextInput
          value={quote}
          onChangeText={setQuote}
          multiline
          numberOfLines={4}
          accessibilityLabel="Hadith or Quran reference to verify"
          placeholder="Paste a forwarded Hadith message, Arabic text, or reference like 'Bukhari 6116' or '2:255'…"
          placeholderTextColor={LAWAIH_TOKENS.textSubdued}
          style={{
            minHeight: 96,
            color: LAWAIH_TOKENS.textPrimary,
            fontSize: 14,
            lineHeight: 22,
            textAlignVertical: 'top',
            padding: 8,
            backgroundColor: LAWAIH_TOKENS.bgSurface,
            borderRadius: 8,
            borderWidth: 1,
            borderColor: LAWAIH_TOKENS.borderSubtle,
          }}
        />

        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
          <Pressable
            accessibilityRole="button"
            onPress={() => runVerify(quote)}
            disabled={loading}
            style={{
              minHeight: 44,
              paddingHorizontal: 20,
              borderRadius: 8,
              backgroundColor: LAWAIH_TOKENS.accentPrimary,
              justifyContent: 'center',
              alignItems: 'center',
              opacity: loading ? 0.5 : 1,
            }}
          >
            <Text style={{ color: LAWAIH_TOKENS.accentOnPrimary, fontSize: 14, fontWeight: '600' }}>
              {loading ? 'Checking corpus…' : 'Check source'}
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
              style={{ minHeight: 44, paddingHorizontal: 16, justifyContent: 'center' }}
            >
              <Text style={{ color: LAWAIH_TOKENS.textSecondary, fontSize: 13 }}>Clear</Text>
            </Pressable>
          )}
        </View>
      </View>

      {/* Example Quick Checks */}
      <View style={{ gap: 8 }}>
        <Text style={{ color: LAWAIH_TOKENS.textSecondary, fontSize: 12, fontWeight: '600' }}>
          Example checks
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
                paddingVertical: 8,
                borderRadius: 9999,
                borderWidth: 1,
                borderColor: LAWAIH_TOKENS.borderSubtle,
                backgroundColor: LAWAIH_TOKENS.bgElevated,
              }}
            >
              <Text style={{ color: LAWAIH_TOKENS.textPrimary, fontSize: 12 }}>{ex.label}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      {errorMsg ? (
        <View style={{ padding: 12, borderRadius: 8, backgroundColor: LAWAIH_TOKENS.stateDangerSurface, borderWidth: 1, borderColor: LAWAIH_TOKENS.stateDanger }}>
          <Text style={{ color: LAWAIH_TOKENS.stateDanger, fontSize: 14 }}>{errorMsg}</Text>
        </View>
      ) : null}

      {/* Verdict Output */}
      {result && (
        <View
          style={{
            backgroundColor: LAWAIH_TOKENS.bgElevated,
            borderRadius: 12,
            borderWidth: 1,
            borderColor: LAWAIH_TOKENS.borderSubtle,
            padding: 16,
            gap: 16,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
            <View
              style={{
                paddingHorizontal: 12,
                paddingVertical: 4,
                borderRadius: 9999,
                backgroundColor: badgeStyle.bg,
                borderWidth: 1,
                borderColor: badgeStyle.border,
              }}
            >
              <Text style={{ color: badgeStyle.text, fontSize: 12, fontWeight: '600' }}>
                {result.confidence_label}
              </Text>
            </View>
            {result.whatsapp_reply && (
              <Pressable
                accessibilityRole="button"
                onPress={handleCopyReply}
                style={{
                  minHeight: 40,
                  paddingHorizontal: 16,
                  borderRadius: 8,
                  backgroundColor: LAWAIH_TOKENS.accentPrimary,
                  justifyContent: 'center',
                }}
              >
                <Text style={{ color: LAWAIH_TOKENS.accentOnPrimary, fontSize: 12, fontWeight: '600' }}>
                  {copiedReply ? 'Copied reply ✓' : 'Copy WhatsApp reply'}
                </Text>
              </Pressable>
            )}
          </View>

          <Text style={{ color: LAWAIH_TOKENS.textPrimary, fontSize: 16, lineHeight: 24 }}>{result.summary}</Text>

          {result.matches.map((m: VerifyMatchItem) => (
            <View
              key={`${m.entity_type}:${m.canonical_id}`}
              style={{
                backgroundColor: LAWAIH_TOKENS.bgSurface,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: LAWAIH_TOKENS.borderSubtle,
                padding: 16,
                gap: 12,
              }}
            >
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <Text style={{ color: LAWAIH_TOKENS.textHeading, fontSize: 14, fontWeight: '600' }}>
                  {m.reference_label}
                </Text>
                {m.classical_grade && (
                  <Text style={{ color: LAWAIH_TOKENS.stateSuccess, fontSize: 12, fontWeight: '600' }}>
                    {m.classical_grade}{m.classical_grader ? ` · ${m.classical_grader}` : ''}
                  </Text>
                )}
              </View>

              {m.text_arabic ? (
                Platform.OS === 'web' ? (
                  <div
                    dir="rtl"
                    style={{
                      color: LAWAIH_TOKENS.textPrimary,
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
                      color: LAWAIH_TOKENS.textPrimary,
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
                <Text style={{ color: LAWAIH_TOKENS.textSecondary, fontSize: 14, lineHeight: 21 }}>{m.text_english}</Text>
              ) : null}

              {m.text_urdu ? (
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
                    {m.text_urdu}
                  </div>
                ) : (
                  <Text
                    style={{
                      color: LAWAIH_TOKENS.textSecondary,
                      fontSize: 16,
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

              <View style={{ flexDirection: 'row', gap: 16, flexWrap: 'wrap', paddingTop: 4 }}>
                {Platform.OS === 'web' ? (
                  <a
                    href={m.canonical_url}
                    onClick={(e) => {
                      e.preventDefault();
                      onNavigate(m.canonical_url);
                    }}
                    style={{ color: LAWAIH_TOKENS.textPrimary, fontSize: 13, fontWeight: 600, textDecoration: 'none' }}
                  >
                    Open source page
                  </a>
                ) : (
                  <Pressable onPress={() => onNavigate(m.canonical_url)}>
                    <Text style={{ color: LAWAIH_TOKENS.textPrimary, fontSize: 13, fontWeight: '600' }}>
                      Open source page
                    </Text>
                  </Pressable>
                )}
              </View>
            </View>
          ))}

          <Text style={{ color: LAWAIH_TOKENS.textSubdued, fontSize: 12, lineHeight: 18 }}>
            {result.limitations_note}
          </Text>
        </View>
      )}
    </ScrollView>
  );
};

export default VerifyScreen;
