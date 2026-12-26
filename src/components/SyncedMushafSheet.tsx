import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ENCORE, TABULAR_NUMS_STYLE } from '../constants/encoreTheme';
import { AyahSegment, Track } from '../types/catalog';
import {
  detectSurahNumberFromTitle,
  fetchVerifiedQuranVerses,
} from '../services/quranSyncService';
import { fetchSyncedLyrics } from '../services/lyricsService';
import { usePlaybackProgress } from '../store/playbackProgressStore';

interface SyncedMushafSheetProps {
  track: Track;
  positionMillis?: number;
  durationMillis?: number;
  onSeekTo: (ms: number) => void;
  onShareAyah: (quoteText: string, attribution: string) => void;
}

export const SyncedMushafSheet: React.FC<SyncedMushafSheetProps> = ({
  track,
  positionMillis: propPositionMillis,
  durationMillis: propDurationMillis,
  onSeekTo,
  onShareAyah,
}) => {
  const progress = usePlaybackProgress();
  const positionMillis = propPositionMillis ?? progress.positionMillis;
  const durationMillis = propDurationMillis ?? progress.durationMillis;
  const [ayahs, setAyahs] = useState<AyahSegment[]>([]);
  const [isFollowAlong, setIsFollowAlong] = useState(false);
  const [loading, setLoading] = useState(false);
  const [langMode, setLangMode] = useState<'ur' | 'en'>('ur');
  const scrollRef = useRef<any>(null);

  const surahNum = track.surah_number ?? detectSurahNumberFromTitle(track.title);

  useEffect(() => {
    if (!surahNum) {
      setAyahs([]);
      setIsFollowAlong(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    const durSec =
      durationMillis > 0 ? Math.round(durationMillis / 1000) : track.duration_sec || 0;
    fetchSyncedLyrics(track, durSec, langMode)
      .then(async (payload) => {
        if (cancelled) return;
        if (payload && Array.isArray(payload.lines) && payload.lines.length > 0) {
          const followOnly = Boolean(payload.isQuranFollowAlong || payload.isStaticKalam);
          setIsFollowAlong(followOnly);
          setAyahs(
            payload.lines.map((l, idx) => ({
              numberInSurah: Number(l.ayahNumber ?? l.ayah_number ?? idx + 1),
              arabic: l.text,
              urduKanz: l.translations?.ur || l.translation || '',
              englishKanz: l.translations?.en || l.translationEn || '',
              startMillis: l.startMs ?? Math.round((l.start || 0) * 1000),
              endMillis: l.endMs ?? Math.round((l.end || 0) * 1000),
            }))
          );
          return;
        }
        // Fallback: verified static text in honest follow-along mode (zero fake timings)
        const raw = await fetchVerifiedQuranVerses(surahNum);
        if (cancelled) return;
        setIsFollowAlong(true);
        setAyahs(
          raw.map((v, idx) => ({
            numberInSurah: v.numberInSurah,
            arabic: v.arabic,
            urduKanz: v.urduKanz,
            englishKanz: v.englishKanz,
            startMillis: idx * 1000,
            endMillis: (idx + 1) * 1000,
          }))
        );
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [track.id, track.quran_com_reciter_id, surahNum, langMode]);

  if (!surahNum) return null;

  const activeIdx = isFollowAlong
    ? -1
    : ayahs.findIndex((a) => positionMillis >= a.startMillis && positionMillis < a.endMillis);

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <View>
          <Text style={styles.heading}>Synced Mushaf · Kanz-ul-Iman</Text>
          <Text style={styles.sub}>Imam Ahmad Raza Khan</Text>
        </View>
        <TouchableOpacity
          style={styles.langPill}
          onPress={() => setLangMode((m) => (m === 'ur' ? 'en' : 'ur'))}
          accessibilityRole="button"
          accessibilityLabel={langMode === 'ur' ? 'Switch translation to English' : 'Switch translation to Urdu'}
        >
          <Text style={styles.langText}>
            {langMode === 'ur' ? 'اردو' : 'EN'}
          </Text>
        </TouchableOpacity>
      </View>

      {loading ? (
        <ActivityIndicator color={ENCORE.accentPrimary} style={{ marginVertical: 20 }} />
      ) : (
        <ScrollView
          ref={scrollRef}
          style={styles.scroll}
          nestedScrollEnabled
          showsVerticalScrollIndicator={false}
        >
          {ayahs.map((ayah, idx) => {
            const active = idx === activeIdx;
            const trans = langMode === 'ur' ? ayah.urduKanz : ayah.englishKanz;
            return (
              <TouchableOpacity
                key={ayah.numberInSurah}
                style={[styles.ayahRow, active && styles.ayahRowActive]}
                onPress={() => {
                  if (!isFollowAlong) onSeekTo(ayah.startMillis);
                }}
                activeOpacity={isFollowAlong ? 1 : 0.8}
              >
                <View style={styles.ayahTop}>
                  <Text style={styles.ayahNum}>Ayah {ayah.numberInSurah}</Text>
                  <TouchableOpacity
                    onPress={() =>
                      onShareAyah(
                        `${ayah.arabic}\n\n${trans}`,
                        `${track.title} (${surahNum}:${ayah.numberInSurah}) — Kanz-ul-Iman`
                      )
                    }
                    style={{ padding: 4 }}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={`Share Ayah ${ayah.numberInSurah}`}
                  >
                    <Ionicons
                      name="share-social-outline"
                      size={16}
                      color={ENCORE.textSecondary}
                    />
                  </TouchableOpacity>
                </View>
                <Text style={[styles.arabicText, active && styles.activeText]}>
                  {ayah.arabic}
                </Text>
                <Text
                  style={[
                    styles.transText,
                    active && styles.activeTransText,
                  ]}
                >
                  {trans}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: ENCORE.bgSurface,
    borderWidth: 0,
    borderColor: ENCORE.borderSubtle,
    borderRadius: 4,
    padding: 16,
    marginTop: 24,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  heading: {
    color: ENCORE.textPrimary,
    fontSize: 16,
    fontWeight: '600',
  },
  sub: {
    color: ENCORE.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },
  langPill: {
    backgroundColor: ENCORE.accentPrimary,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 2,
  },
  langText: {
    color: ENCORE.accentOnPrimary,
    fontSize: 12,
    fontWeight: '600',
  },
  scroll: {
    maxHeight: 280,
  },
  ayahRow: {
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 4,
    marginBottom: 8,
  },
  ayahRowActive: {
    backgroundColor: ENCORE.bgSurfaceHover,
    borderLeftWidth: 0,
    borderLeftColor: ENCORE.accentPrimary,
  },
  ayahTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  ayahNum: {
    color: ENCORE.textSecondary,
    fontSize: 11,
    fontWeight: '600',
    ...TABULAR_NUMS_STYLE,
  },
  arabicText: {
    color: ENCORE.textSecondary,
    fontSize: 19,
    lineHeight: 32,
    textAlign: 'right',
    fontWeight: '600',
  },
  activeText: {
    color: ENCORE.textPrimary,
  },
  transText: {
    color: ENCORE.textSecondary,
    fontSize: 14,
    lineHeight: 20,
    marginTop: 8,
  },
  activeTransText: {
    color: ENCORE.textPrimary,
    fontWeight: '600',
  },
});
