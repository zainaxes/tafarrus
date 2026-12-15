import React, { useEffect, useMemo, useState } from 'react';
import {
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ENCORE } from '../../constants/encoreTheme';
import { useLawaih } from '../../context/LawaihContext';
import { EncoreTrackRow } from '../../components/encore/EncoreTrackRow';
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
  const { catalog } = useLawaih();
  const [offsetDays, setOffsetDays] = useState<HijriOffsetDays>(0);
  const [monthOffset, setMonthOffset] = useState(0);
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
            <Ionicons name="arrow-back" size={22} color={ENCORE.textPrimary} />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle}>{todayHijri.formatted}</Text>
            <Text style={styles.headerSub}>
              {todayGregorianLabel} · Local date adjustment ({offsetDays > 0 ? `+${offsetDays}` : offsetDays}d)
            </Text>
          </View>
          <View style={styles.stepper}>
            {([-2, -1, 0, 1, 2] as const).map((off) => (
              <TouchableOpacity
                key={off}
                style={[styles.stepBtn, offsetDays === off && styles.stepBtnActive]}
                onPress={() => changeOffset(off)}
                accessibilityLabel={`Hijri offset ${off > 0 ? `+${off}` : off} days`}
                accessibilityRole="button"
              >
                <Text
                  style={[
                    styles.stepText,
                    offsetDays === off && { color: ENCORE.accentOnPrimary },
                  ]}
                >
                  {off > 0 ? `+${off}` : off}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {/* Month Navigation Bar (< Month Year AH > + Today button) */}
        <View style={styles.monthNavBar}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <TouchableOpacity
              style={styles.monthNavBtn}
              onPress={() => setMonthOffset((m) => m - 1)}
              accessibilityLabel="Previous Hijri month"
              accessibilityRole="button"
            >
              <Ionicons name="chevron-back" size={18} color={ENCORE.textPrimary} />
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
              <Ionicons name="chevron-forward" size={18} color={ENCORE.textPrimary} />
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

        {/* 7-Column Hijri Month Grid */}
        <View style={styles.calendarCard}>
          <View style={styles.weekRow}>
            {WEEKDAYS.map((w) => (
              <Text
                key={w}
                style={[styles.weekLabel, w === 'Fri' && { color: ENCORE.textPrimary }]}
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
                    cell.isToday && styles.dayToday,
                    isSelected && styles.daySelected,
                  ]}
                  onPress={() => setSelectedCell(cell)}
                  accessibilityLabel={`Hijri day ${cell.hijriDay}${cell.isToday ? ', Today' : ''}${cell.isFriday ? ', Friday' : ''}${cell.occasion ? `, ${cell.occasion.title}` : ''}`}
                  accessibilityRole="button"
                >
                  <Text
                    style={[
                      styles.dayNum,
                      cell.isFriday && { color: ENCORE.textPrimary, fontWeight: '600' },
                      isSelected && { color: ENCORE.accentOnPrimary, fontWeight: '600' },
                    ]}
                  >
                    {cell.hijriDay}
                  </Text>
                  {cell.isToday || hasOccasion ? (
                    <Text
                      style={{
                        fontSize: 9,
                        lineHeight: 10,
                        fontWeight: '600',
                        color: isSelected ? ENCORE.accentOnPrimary : ENCORE.textSubdued,
                      }}
                    >
                      {cell.isToday ? 'Today' : '• Marked'}
                    </Text>
                  ) : null}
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
              {occasionTracks.map((t, idx) => (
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
              ))}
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
    backgroundColor: ENCORE.bgBase,
  },
  content: {
    paddingBottom: 130,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 12,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 9999,
    backgroundColor: LAWAIH_TOKENS.bgEditorial,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    color: ENCORE.textPrimary,
    fontSize: 20,
    fontWeight: '600',
  },
  headerSub: {
    color: ENCORE.textSecondary,
    fontSize: 12,
  },
  stepper: {
    flexDirection: 'row',
    backgroundColor: LAWAIH_TOKENS.bgEditorial,
    borderRadius: 12,
    padding: 4,
    gap: 2,
  },
  stepBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  stepBtnActive: {
    backgroundColor: ENCORE.accentPrimary,
  },
  stepText: {
    color: ENCORE.textSecondary,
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
  },
  monthNavBtn: {
    width: 32,
    height: 32,
    borderRadius: 9999,
    backgroundColor: LAWAIH_TOKENS.bgEditorial,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthNavTitle: {
    color: ENCORE.textPrimary,
    fontSize: 16,
    fontWeight: '600',
  },
  todayBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 9999,
    backgroundColor: ENCORE.bgSurface,
    borderWidth: 1,
    borderColor: ENCORE.borderStrong,
  },
  todayBtnText: {
    color: ENCORE.textPrimary,
    fontSize: 12,
    fontWeight: '600',
  },
  calendarCard: {
    backgroundColor: ENCORE.bgSurface,
    borderWidth: 1,
    borderColor: ENCORE.borderSubtle,
    marginHorizontal: 16,
    borderRadius: 12,
    padding: 16,
    marginBottom: 20,
  },
  weekRow: {
    flexDirection: 'row',
    marginBottom: 12,
  },
  weekLabel: {
    width: '14.28%',
    textAlign: 'center',
    color: ENCORE.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  daysGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  dayCell: {
    width: '14.28%',
    aspectRatio: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
  },
  dayToday: {
    borderWidth: 1,
    borderColor: ENCORE.accentPrimary,
  },
  daySelected: {
    backgroundColor: ENCORE.accentPrimary,
  },
  dayNum: {
    color: ENCORE.textPrimary,
    fontSize: 14,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  goldDot: {
    width: 5,
    height: 5,
    borderRadius: 9999,
    backgroundColor: ENCORE.accentPrimary,
    marginTop: 4,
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
