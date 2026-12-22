import React from 'react';
import { Linking, Platform, ScrollView, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ENCORE } from '../constants/encoreTheme';
import { LAWAIH_TOKENS } from '../theme/tokens';
import { GUIDELINES_AUDIO_SUMMARY } from '../constants/uploadSpec';

interface CreatorGuidelinesScreenProps {
  onNavigate: (path: string) => void;
}

const CREATOR_STUDIO_URL = 'https://creator.taffarus.com/dashboard';

interface GuidelineSection {
  title: string;
  items: string[];
}

const GUIDELINE_SECTIONS: GuidelineSection[] = [
  {
    title: 'Accepted audio formats & mastering',
    items: [
      GUIDELINES_AUDIO_SUMMARY,
      'Recommended loudness target: -14 LUFS integrated with true peak at or below -1 dBTP for consistent listening.',
      'Minimum bitrate for lossy uploads: 128 kbps stereo or 96 kbps clear spoken-word mono; avoid clipped or heavily distorted masters.',
      'Vocal-only policy for Naats, Hamd, and Nasheeds: instrumental accompaniment and background music beds are not permitted.',
    ],
  },
  {
    title: 'Accepted books & PDF manuscripts',
    items: [
      'PDF format with clear, legible pages and complete chapter ordering (clean digital PDFs or high-contrast OCR/scanned editions).',
      'Provide exact book title, classical/contemporary author name, language (Arabic, Urdu, or English), and subject classification (Tafsir, Hadith, Fiqh, Aqeedah, Seerah, Tasawwuf).',
      'Ensure large multi-volume editions include clear volume labels in the title so editions stay grouped.',
    ],
  },
  {
    title: 'Ahl-us-Sunnah verification & moderation',
    items: [
      'All submissions must align with verified Ahl-us-Sunnah wal-Jama’ah scholarship, authentic Quran Tilawat, and respectful devotional traditions.',
      'Scholar and reciter profiles are verified for authentic attribution. Do not impersonate a scholar, institution, or Qari.',
      'No hate speech, sectarian abuse, takfir, extremism, or misleading political campaigning.',
      'Moderation review typically completes before public catalog indexing; flagged uploads remain private until resolved.',
    ],
  },
  {
    title: 'Metadata, titles & cover artwork',
    items: [
      'Use clean titles without clickbait, excessive punctuation, channel URLs, or numeric prefixes when avoidable.',
      'Arabic and Urdu titles should use standard script spelling alongside accurate transliteration for cross-script search.',
      'Cover artwork should be sharp (recommended 800×800 or 2:3 book cover aspect ratio), watermark-free, and respectful of sacred imagery.',
    ],
  },
  {
    title: 'Copyright, licensing & content removal',
    items: [
      'Only upload recordings, lectures, or manuscripts you created, own rights to, or are explicitly authorized to distribute freely on Taffarus.',
      'Taffarus is 100% free and ad-free; uploaded works carry no ads or monetization.',
      'Send copyright notices and content removal requests to contact@taffarus.com (see DMCA & licensing details at /dmca).',
    ],
  },
];

export const CreatorGuidelinesScreen: React.FC<CreatorGuidelinesScreenProps> = ({
  onNavigate,
}) => {
  const { width } = useWindowDimensions();
  const isDesktop = width >= 768;

  if (Platform.OS !== 'web') {
    return (
      <ScrollView
        style={{ flex: 1, backgroundColor: LAWAIH_TOKENS.bgCanvas }}
        contentContainerStyle={{ padding: 20, paddingBottom: 140, gap: 16 }}
      >
        <Text style={{ color: LAWAIH_TOKENS.textHeading, fontSize: 24, fontWeight: '700' }}>
          Creator & submission guidelines
        </Text>
        <Text style={{ color: LAWAIH_TOKENS.textSubdued, fontSize: 14, lineHeight: 20 }}>
          Standards for submitting Quran recitations, Naat Sharif, scholarly Bayans, and classical PDF books to Taffarus.
        </Text>
        {GUIDELINE_SECTIONS.map((sec) => (
          <View
            key={sec.title}
            style={{
              backgroundColor: LAWAIH_TOKENS.bgSurface,
              borderRadius: 12,
              padding: 16,
              borderWidth: 1,
              borderColor: LAWAIH_TOKENS.borderSubtle,
              gap: 8,
            }}
          >
            <Text style={{ color: LAWAIH_TOKENS.textHeading, fontSize: 16, fontWeight: '600' }}>
              {sec.title}
            </Text>
            {sec.items.map((item) => (
              <Text key={item} style={{ color: ENCORE.textPrimary, fontSize: 14, lineHeight: 20 }}>
                • {item}
              </Text>
            ))}
          </View>
        ))}
        <View style={{ flexDirection: 'row', gap: 12, flexWrap: 'wrap' }}>
          <TouchableOpacity
            onPress={() => Linking.openURL(CREATOR_STUDIO_URL).catch(() => {})}
            style={{
              paddingHorizontal: 20,
              paddingVertical: 12,
              borderRadius: 9999,
              backgroundColor: LAWAIH_TOKENS.accentPrimary,
            }}
          >
            <Text style={{ color: LAWAIH_TOKENS.accentOnPrimary, fontSize: 14, fontWeight: '600' }}>
              Open Creator Studio
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => onNavigate('/upload')}
            style={{
              paddingHorizontal: 20,
              paddingVertical: 12,
              borderRadius: 9999,
              borderWidth: 1,
              borderColor: LAWAIH_TOKENS.borderSubtle,
            }}
          >
            <Text style={{ color: LAWAIH_TOKENS.textPrimary, fontSize: 14, fontWeight: '600' }}>
              Back to upload
            </Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    );
  }

  return (
    <div
      style={{
        minHeight: '100%',
        backgroundColor: LAWAIH_TOKENS.bgCanvas,
        padding: isDesktop ? '48px 32px 72px' : '28px 16px 128px',
        boxSizing: 'border-box',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 820,
          margin: '0 auto',
          display: 'flex',
          flexDirection: 'column',
          gap: 24,
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <button
            type="button"
            onClick={() => onNavigate('/upload')}
            style={{
              alignSelf: 'flex-start',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              background: 'transparent',
              border: 'none',
              color: ENCORE.textSecondary,
              fontSize: 13,
              fontWeight: 600,
              cursor: 'pointer',
              padding: 0,
            }}
          >
            <Ionicons name="arrow-back" size={16} color="currentColor" aria-hidden={true} />
            <span>Back to upload</span>
          </button>

          <h1
            style={{
              margin: 0,
              color: LAWAIH_TOKENS.textHeading,
              fontSize: isDesktop ? 32 : 24,
              fontWeight: 600,
              letterSpacing: -0.7,
            }}
          >
            Creator & submission guidelines
          </h1>
          <p
            style={{
              margin: 0,
              color: LAWAIH_TOKENS.textSubdued,
              fontSize: 16,
              lineHeight: 1.6,
              maxWidth: 680,
            }}
          >
            Standards for publishing authentic Quran Tilawat, Sunni Bayans, Naat Sharif, and
            classical PDF books on Taffarus.
          </p>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {GUIDELINE_SECTIONS.map((sec) => (
            <section
              key={sec.title}
              style={{
                backgroundColor: LAWAIH_TOKENS.bgSurface,
                border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
                borderRadius: 12,
                padding: isDesktop ? '24px 24px' : '16px 16px',
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
              }}
            >
              <h2
                style={{
                  margin: 0,
                  color: LAWAIH_TOKENS.textHeading,
                  fontSize: 18,
                  fontWeight: 600,
                }}
              >
                {sec.title}
              </h2>
              <ul
                style={{
                  margin: 0,
                  paddingLeft: 20,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                  color: ENCORE.textPrimary,
                  fontSize: 14,
                  lineHeight: 1.6,
                }}
              >
                {sec.items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </section>
          ))}
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            flexWrap: 'wrap',
            paddingTop: 4,
          }}
        >
          <a
            href={CREATOR_STUDIO_URL}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              height: 42,
              padding: '0 24px',
              borderRadius: 9999,
              backgroundColor: LAWAIH_TOKENS.accentPrimary,
              color: LAWAIH_TOKENS.accentOnPrimary,
              fontSize: 14,
              fontWeight: 600,
              textDecoration: 'none',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <span>Open Creator Studio</span>
            <Ionicons name="open-outline" size={15} color="currentColor" aria-hidden={true} />
          </a>

          <button
            type="button"
            onClick={() => onNavigate('/dmca')}
            style={{
              height: 42,
              padding: '0 20px',
              borderRadius: 9999,
              border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
              backgroundColor: 'transparent',
              color: LAWAIH_TOKENS.textPrimary,
              fontSize: 14,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Copyright & DMCA policy
          </button>

          <button
            type="button"
            onClick={() => onNavigate('/upload')}
            style={{
              height: 42,
              padding: '0 20px',
              borderRadius: 9999,
              border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
              backgroundColor: 'transparent',
              color: LAWAIH_TOKENS.textPrimary,
              fontSize: 14,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Back to upload
          </button>
        </div>
      </div>
    </div>
  );
};
