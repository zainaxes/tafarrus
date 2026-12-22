import React, { useEffect, useMemo, useState } from 'react';
import {
  Platform,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SolarIcon } from '../../components/icons/SolarIcons';
import { ENCORE, formatTrackDuration } from '../../constants/encoreTheme';
import { useLawaih } from '../../context/LawaihContext';
import { EncoreTrackRow } from '../../components/encore/EncoreTrackRow';
import { isCleanHijriOccasionTrack } from '../../modules/salah/hijriTrackHygiene';
import { toDisplayImageUri } from '../../services/artworkResolver';
import { formatMinimalProfileName, formatMinimalTitle } from '../../utils/minimalDisplay';

export { isCleanHijriOccasionTrack };

const HijriMonochromeCover: React.FC<{ uri?: string | null; alt: string }> = ({ uri, alt }) => {
  const resolved = toDisplayImageUri(uri || null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [resolved]);

  if (!resolved || failed) {
    return (
      <div
        aria-hidden="true"
        data-testid="hijri-fallback-art"
        style={{
          width: 40,
          height: 40,
          borderRadius: 6,
          backgroundColor: ENCORE.bgSurface,
          border: `1px solid ${ENCORE.borderSubtle}`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
        }}
      >
        <svg width="24" height="24" viewBox="0 0 32 32" fill="none">
          <circle cx="16" cy="16" r="13" stroke={ENCORE.textSubdued} strokeWidth="1" opacity="0.6" />
          <path
            d="M9.5 19.5c2.2-1 4.3-1 6.5.5 2.2-1.5 4.3-1.5 6.5-.5v-7c-2.2-1-4.3-1-6.5.5-2.2-1.5-4.3-1.5-6.5-.5v7Z"
            stroke={ENCORE.textSecondary}
            strokeWidth="1.25"
            strokeLinejoin="round"
          />
          <path d="M16 13v7" stroke={ENCORE.textSecondary} strokeWidth="1.1" />
        </svg>
      </div>
    );
  }

  return (
    <div
      style={{
        width: 40,
        height: 40,
        borderRadius: 6,
        overflow: 'hidden',
        backgroundColor: ENCORE.bgSurface,
        border: `1px solid ${ENCORE.borderSubtle}`,
        flexShrink: 0,
      }}
    >
      <img
        src={resolved}
        alt={alt}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
      />
    </div>
  );
};
import {
  getHijriDate,
  getHijriMonthGrid,
  HijriCalendarCell,
} from '../../services/hijriEvents';
import { getSalahSettings, saveSalahSettings } from '../../services/localUserData';

import { HijriOffsetDays, Track } from '../../types/catalog';
import { LAWAIH_TOKENS } from '../../theme/tokens';

interface HijriScreenProps {
  onBack: () => void;
  onNavigate?: (path: string) => void;
  onOpenMenu?: (track: Track, coords?: { x: number; y: number }) => void;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const HijriScreen: React.FC<HijriScreenProps> = ({
  onBack,
  onNavigate,
  onOpenMenu,
}) => {
  const { catalog, playTrack } = useLawaih();
  const [offsetDays, setOffsetDays] = useState<HijriOffsetDays>(0);
  const [monthOffset, setMonthOffset] = useState(0);
  const [showOffsetPicker, setShowOffsetPicker] = useState(false);
  const [selectedCell, setSelectedCell] = useState<HijriCalendarCell | null>(null);

  useEffect(() => {
    getSalahSettings().then((s) => setOffsetDays((s.hijriOffsetDays ?? 0) as HijriOffsetDays));
  }, []);

  const grid = useMemo(
    () => getHijriMonthGrid(offsetDays, monthOffset),
    [offsetDays, monthOffset]
  );

  const todayHijri = useMemo(() => getHijriDate(offsetDays, new Date()), [offsetDays]);
  const todayGregorianLabel = useMemo(
    () =>
      new Date().toLocaleDateString('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      }),
    []
  );

  useEffect(() => {
    const active =
      grid.cells.find((c) => c.isToday) ||
      grid.cells.find((c) => Boolean(c.occasion)) ||
      grid.cells[0] ||
      null;
    setSelectedCell(active);
  }, [grid]);

  const changeOffset = (next: HijriOffsetDays) => {
    setOffsetDays(next);
    getSalahSettings().then((s) =>
      saveSalahSettings({ ...s, hijriOffsetDays: next })
    );
  };

  const activeOccasion = selectedCell?.occasion || null;

  const occasionTracks = useMemo(() => {
    if (!catalog || !activeOccasion) return [];
    return catalog.tracks
      .filter((t) => {
        if (!isCleanHijriOccasionTrack(t)) return false;
        const hay = `${t.title} ${t.album_or_collection} ${(t.genre_tags || []).join(' ')}`.toLowerCase();
        return (
          activeOccasion.matchKeywords.some((k) => hay.includes(k)) ||
          activeOccasion.categorySlugs.includes(t.category?.slug || '')
        );
      })
      .slice(0, 20);
  }, [catalog, activeOccasion]);

  const leadingBlanks = grid.cells.length > 0 ? grid.cells[0].weekday : 0;

  return (
    <SafeAreaView style={styles.root}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <TouchableOpacity
            onPress={onBack}
            style={styles.backBtn}
            accessibilityLabel="Go back"
            accessibilityRole="button"
          >
            <SolarIcon name="arrow-left" weight="LineDuotone" size={18} color="#FFFFFF" />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle}>{todayHijri.formatted}</Text>
            <Text style={styles.headerSub}>{todayGregorianLabel}</Text>
          </View>
          <TouchableOpacity
            style={[styles.adjustTrigger, showOffsetPicker && styles.adjustTriggerActive]}
            onPress={() => setShowOffsetPicker((v) => !v)}
            accessibilityLabel={`Adjust Hijri moon sighting offset, currently ${offsetDays > 0 ? `+${offsetDays}` : offsetDays} days`}
            accessibilityRole="button"
          >
            <SolarIcon
              name="tuning"
              weight="LineDuotone"
              size={14}
              color={showOffsetPicker ? '#34D399' : '#E5E5E5'}
            />
            <Text style={[styles.adjustText, showOffsetPicker && { color: '#34D399' }]}>
              Adjust {offsetDays > 0 ? `+${offsetDays}` : offsetDays === 0 ? '±0' : offsetDays}d
            </Text>
          </TouchableOpacity>
        </View>

        {showOffsetPicker ? (
          <View style={styles.offsetPopover}>
            <Text style={styles.offsetLabel}>Moon-sighting adjustment</Text>
            <View style={styles.stepper}>
              {([-2, -1, 0, 1, 2] as const).map((off) => (
                <TouchableOpacity
                  key={off}
                  style={[styles.stepBtn, offsetDays === off && styles.stepBtnActive]}
                  onPress={() => {
                    changeOffset(off);
                    setShowOffsetPicker(false);
                  }}
                  accessibilityLabel={`Hijri offset ${off > 0 ? `+${off}` : off} days`}
                  accessibilityRole="button"
                >
                  <Text
                    style={[
                      styles.stepText,
                      offsetDays === off && { color: '#062016', fontWeight: '700' },
                    ]}
                  >
                    {off > 0 ? `+${off}` : off}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        ) : null}

        {/* Month Navigation Bar (< Month Year AH > + Today button) */}
        <View style={styles.monthNavBar}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <TouchableOpacity
              style={styles.monthNavBtn}
              onPress={() => setMonthOffset((m) => m - 1)}
              accessibilityLabel="Previous Hijri month"
              accessibilityRole="button"
            >
              <SolarIcon name="chevron-left" weight="LineDuotone" size={18} color="#FFFFFF" />
            </TouchableOpacity>
            <Text style={styles.monthNavTitle}>
              {grid.monthName} {grid.year} AH
            </Text>
            <TouchableOpacity
              style={styles.monthNavBtn}
              onPress={() => setMonthOffset((m) => m + 1)}
              accessibilityLabel="Next Hijri month"
              accessibilityRole="button"
            >
              <SolarIcon name="chevron-right" weight="LineDuotone" size={18} color="#FFFFFF" />
            </TouchableOpacity>
          </View>
          {monthOffset !== 0 ? (
            <TouchableOpacity
              style={styles.todayBtn}
              onPress={() => setMonthOffset(0)}
              accessibilityLabel="Return to current Hijri month"
              accessibilityRole="button"
            >
              <Text style={styles.todayBtnText}>Today</Text>
            </TouchableOpacity>
          ) : null}
        </View>

        {/* 7-Column LTR Hijri Month Grid */}
        <View style={styles.calendarCard}>
          <View style={styles.weekRow}>
            {WEEKDAYS.map((w) => (
              <Text
                key={w}
                style={[styles.weekLabel, w === 'Fri' && { color: '#34D399' }]}
              >
                {w}
              </Text>
            ))}
          </View>

          <View style={styles.daysGrid}>
            {Array.from({ length: leadingBlanks }).map((_, i) => (
              <View key={`blank-${i}`} style={styles.dayCell} />
            ))}
            {grid.cells.map((cell) => {
              const isSelected = selectedCell?.hijriDay === cell.hijriDay;
              const hasOccasion = Boolean(cell.occasion);
              return (
                <TouchableOpacity
                  key={cell.hijriDay}
                  style={[
                    styles.dayCell,
                    cell.isToday && !isSelected && styles.dayToday,
                    isSelected && styles.daySelected,
                  ]}
                  onPress={() => setSelectedCell(cell)}
                  accessibilityLabel={`Hijri day ${cell.hijriDay}${cell.isToday ? ', Today' : ''}${cell.isFriday ? ', Friday' : ''}${cell.occasion ? `, ${cell.occasion.title}` : ''}`}
                  accessibilityRole="button"
                >
                  <Text
                    style={[
                      styles.dayNum,
                      cell.isFriday && !isSelected && { color: '#E5E5E5', fontWeight: '700' },
                      cell.isToday && !isSelected && { color: '#34D399', fontWeight: '700' },
                      isSelected && { color: '#062016', fontWeight: '700' },
                    ]}
                  >
                    {cell.hijriDay}
                  </Text>
                  {cell.isToday || hasOccasion ? (
                    <View
                      style={[
                        styles.goldDot,
                        cell.isToday && { backgroundColor: '#34D399' },
                        isSelected && { backgroundColor: '#062016' },
                      ]}
                    />
                  ) : (
                    <View style={styles.dotSpacer} />
                  )}
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* Occasion Audio & Kalam Shelf */}
        <View style={styles.occasionSection}>
          {activeOccasion ? (
            <>
              <Text style={styles.occTitle}>{activeOccasion.title}</Text>
              <Text style={styles.occSub}>{activeOccasion.subtitle}</Text>
              {occasionTracks.map((t, idx) =>
                Platform.OS === 'web' ? (
                  <button
                    key={t.id}
                    type="button"
                    data-testid="hijri-occasion-track"
                    onClick={() => playTrack(t, occasionTracks)}
                    style={{
                      width: '100%',
                      minHeight: 54,
                      padding: '6px 8px',
                      borderRadius: 8,
                      border: 'none',
                      backgroundColor: 'transparent',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 12,
                      textAlign: 'left',
                      cursor: 'pointer',
                    }}
                  >
                    <span
                      style={{
                        width: 20,
                        textAlign: 'center',
                        color: ENCORE.textSecondary,
                        fontSize: 13,
                        fontVariantNumeric: 'tabular-nums',
                        flexShrink: 0,
                      }}
                    >
                      {idx + 1}
                    </span>
                    <HijriMonochromeCover uri={t.cover_url} alt={t.title} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div
                        dir="auto"
                        style={{
                          color: ENCORE.textPrimary,
                          fontSize: 14,
                          fontWeight: 500,
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {formatMinimalTitle(t.title, t.reciter?.name, 46)}
                      </div>
                      <div
                        dir="auto"
                        style={{
                          color: ENCORE.textSecondary,
                          fontSize: 12,
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {formatMinimalProfileName(
                          t.reciter?.name || t.album_or_collection || 'Taffarus',
                          28
                        )}
                      </div>
                    </div>
                    <span
                      style={{
                        color: ENCORE.textSecondary,
                        fontSize: 12,
                        fontVariantNumeric: 'tabular-nums',
                        flexShrink: 0,
                      }}
                    >
                      {t.is_live_stream ? 'LIVE' : formatTrackDuration(t.duration_sec)}
                    </span>
                  </button>
                ) : (
                  <EncoreTrackRow
                    key={t.id}
                    track={t}
                    index={idx}
                    queue={occasionTracks}
                    onScholarPress={
                      onNavigate
                        ? (s) => onNavigate(`/scholar/${encodeURIComponent(s)}`)
                        : undefined
                    }
                    onTrackLinkPress={
                      onNavigate
                        ? (tr) => onNavigate(`/track/${encodeURIComponent(tr.id)}`)
                        : undefined
                    }
                    onOpenMenu={onOpenMenu}
                  />
                )
              )}
            </>
          ) : (
            <Text style={styles.noOcc}>
              Select a Friday or a marked date above to view recommended
              recitations and Kalam.
            </Text>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#111111',
    ...(Platform.OS === 'web' ? ({ direction: 'ltr' } as any) : {}),
  },
  content: {
    paddingBottom: 130,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 10,
    ...(Platform.OS === 'web' ? ({ direction: 'ltr' } as any) : {}),
  },
  backBtn: {
    width: 34,
    height: 34,
    borderRadius: 9999,
    backgroundColor: '#1A1A1A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '700',
  },
  headerSub: {
    color: '#A7A7A7',
    fontSize: 12,
    marginTop: 2,
  },
  adjustTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#1F1F1F',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 9999,
  },
  adjustTriggerActive: {
    backgroundColor: 'rgba(52, 211, 153, 0.14)',
  },
  adjustText: {
    color: '#E5E5E5',
    fontSize: 11,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  offsetPopover: {
    marginHorizontal: 16,
    marginBottom: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: '#1A1A1A',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    ...(Platform.OS === 'web' ? ({ direction: 'ltr' } as any) : {}),
  },
  offsetLabel: {
    color: '#A7A7A7',
    fontSize: 12,
    fontWeight: '500',
  },
  stepper: {
    flexDirection: 'row',
    backgroundColor: '#111111',
    borderRadius: 9999,
    padding: 3,
    gap: 2,
    ...(Platform.OS === 'web' ? ({ direction: 'ltr' } as any) : {}),
  },
  stepBtn: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 9999,
  },
  stepBtnActive: {
    backgroundColor: '#34D399',
  },
  stepText: {
    color: '#A7A7A7',
    fontSize: 12,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  monthNavBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: 16,
    marginBottom: 12,
    ...(Platform.OS === 'web' ? ({ direction: 'ltr' } as any) : {}),
  },
  monthNavBtn: {
    width: 32,
    height: 32,
    borderRadius: 9999,
    backgroundColor: '#1F1F1F',
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthNavTitle: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  todayBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 9999,
    backgroundColor: '#1F1F1F',
  },
  todayBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
  },
  calendarCard: {
    backgroundColor: '#1A1A1A',
    marginHorizontal: 16,
    borderRadius: 16,
    padding: 14,
    marginBottom: 18,
    ...(Platform.OS === 'web' ? ({ direction: 'ltr' } as any) : {}),
  },
  weekRow: {
    flexDirection: 'row',
    marginBottom: 10,
    ...(Platform.OS === 'web' ? ({ direction: 'ltr' } as any) : {}),
  },
  weekLabel: {
    width: '14.28%',
    textAlign: 'center',
    color: '#8E8E8E',
    fontSize: 11,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  daysGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    ...(Platform.OS === 'web' ? ({ direction: 'ltr' } as any) : {}),
  },
  dayCell: {
    width: '14.28%',
    aspectRatio: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    gap: 3,
  },
  dayToday: {
    backgroundColor: 'rgba(52, 211, 153, 0.14)',
  },
  daySelected: {
    backgroundColor: '#34D399',
  },
  dayNum: {
    color: '#D4D4D4',
    fontSize: 14,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  goldDot: {
    width: 4,
    height: 4,
    borderRadius: 9999,
    backgroundColor: '#E6C37A',
  },
  dotSpacer: {
    width: 4,
    height: 4,
  },
  occasionSection: {
    paddingHorizontal: 16,
  },
  occTitle: {
    color: ENCORE.textPrimary,
    fontSize: 18,
    fontWeight: '600',
    marginBottom: 4,
  },
  occSub: {
    color: ENCORE.textSecondary,
    fontSize: 13,
    marginBottom: 12,
  },
  noOcc: {
    color: ENCORE.textSecondary,
    fontSize: 14,
    paddingVertical: 16,
  },
});
