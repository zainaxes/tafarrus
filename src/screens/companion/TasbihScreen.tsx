import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Platform,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import { ENCORE, TABULAR_NUMS_STYLE } from '../../constants/encoreTheme';
import { CustomTasbihItem, TasbihState } from '../../types/catalog';
import { getTasbihState, saveTasbihState } from '../../services/localUserData';
import { SolarIcon } from '../../components/icons/SolarIcons';

interface TasbihScreenProps {
  onBack: () => void;
}

const PRESET_AZKAR: Array<{ label: string; arabic: string; transliteration?: string; meaning?: string }> = [
  {
    label: 'Durood-e-Khizri',
    arabic: 'صَلَّى اللَّهُ عَلَى حَبِيبِهِ مُحَمَّدٍ وَآلِهِ وَأَصْحَابِهِ وَسَلَّمْ',
    transliteration: "Sallallahu 'ala Habibihi Muhammadin wa Aalihi wa As-habihi wa Sallam",
    meaning: 'May Allah send blessings and peace upon His beloved Muhammad, his family, and his companions.',
  },
  { label: 'SubhanAllah', arabic: 'سُبْحَانَ اللَّهِ' },
  { label: 'Alhamdulillah', arabic: 'الْحَمْدُ لِلَّهِ' },
  { label: 'Allahu Akbar', arabic: 'اللَّهُ أَكْبَرُ' },
  { label: 'Astaghfirullah', arabic: 'أَسْتَغْفِرُ اللَّهَ' },
  { label: 'Ya Hayyu Ya Qayyum', arabic: 'يَا حَيُّ يَا قَيُّومُ' },
];

const TARGETS = [33, 99, 100, 313, 1000, 0];

const RING_SIZE = 264;
const STROKE_WIDTH = 6;
const RADIUS = (RING_SIZE - STROKE_WIDTH) / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

export const TasbihScreen: React.FC<TasbihScreenProps> = ({ onBack }) => {
  const [state, setState] = useState<TasbihState>({
    zikr: 'Durood-e-Khizri',
    count: 0,
    target: 100,
    dailyTotal: 0,
    dailyDate: new Date().toISOString().slice(0, 10),
    countsByZikr: {},
    customAzkar: [],
  });
  const [customInput, setCustomInput] = useState('');
  const [customArabic, setCustomArabic] = useState('');
  const [showCustom, setShowCustom] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [quietMode, setQuietMode] = useState(false);
  const lastTapMsRef = useRef<number>(0);

  useEffect(() => {
    getTasbihState().then(setState).catch(() => {});
  }, []);

  const persist = useCallback((next: TasbihState) => {
    setState(next);
    saveTasbihState(next).catch(() => {});
  }, []);

  const allAzkar = useMemo<Array<{ label: string; arabic?: string; transliteration?: string; meaning?: string; isCustom?: boolean }>>(() => {
    const customs = (state.customAzkar || []).map((c) => ({
      label: c.label,
      arabic: c.arabic,
      isCustom: true,
    }));
    return [...PRESET_AZKAR, ...customs];
  }, [state.customAzkar]);

  const handleSelectZikr = useCallback(
    (label: string) => {
      setConfirmReset(false);
      setState((prev) => {
        const nextMap: Record<string, number> = {
          ...(prev.countsByZikr || {}),
          [prev.zikr]: prev.count,
        };
        const restoredCount = typeof nextMap[label] === 'number' ? nextMap[label] : 0;
        const next: TasbihState = {
          ...prev,
          zikr: label,
          count: restoredCount,
          countsByZikr: nextMap,
        };
        saveTasbihState(next).catch(() => {});
        return next;
      });
    },
    []
  );

  const handleAddCustom = useCallback(() => {
    const label = customInput.trim();
    if (!label) return;
    const arabic = customArabic.trim() || undefined;
    setConfirmReset(false);
    setState((prev) => {
      const existingCustom = prev.customAzkar || [];
      const alreadyPreset = PRESET_AZKAR.some((p) => p.label.toLowerCase() === label.toLowerCase());
      const alreadyCustom = existingCustom.some((c) => c.label.toLowerCase() === label.toLowerCase());
      const nextCustom: CustomTasbihItem[] =
        alreadyPreset || alreadyCustom
          ? existingCustom
          : [...existingCustom, { label, arabic }];
      const nextMap: Record<string, number> = {
        ...(prev.countsByZikr || {}),
        [prev.zikr]: prev.count,
      };
      const restoredCount = typeof nextMap[label] === 'number' ? nextMap[label] : 0;
      const next: TasbihState = {
        ...prev,
        zikr: label,
        count: restoredCount,
        countsByZikr: nextMap,
        customAzkar: nextCustom,
      };
      saveTasbihState(next).catch(() => {});
      return next;
    });
    setCustomInput('');
    setCustomArabic('');
    setShowCustom(false);
  }, [customInput, customArabic]);

  const handleRemoveCustom = useCallback((labelToRemove: string) => {
    setState((prev) => {
      const nextCustom = (prev.customAzkar || []).filter((c) => c.label !== labelToRemove);
      const nextMap: Record<string, number> = { ...(prev.countsByZikr || {}) };
      delete nextMap[labelToRemove];
      const nextZikr = prev.zikr === labelToRemove ? 'Durood-e-Khizri' : prev.zikr;
      const nextCount = nextZikr === prev.zikr ? prev.count : (nextMap[nextZikr] ?? 0);
      const next: TasbihState = {
        ...prev,
        zikr: nextZikr,
        count: nextCount,
        countsByZikr: nextMap,
        customAzkar: nextCustom,
      };
      saveTasbihState(next).catch(() => {});
      return next;
    });
  }, []);

  const handleTap = useCallback(() => {
    const nowMs = Date.now();
    if (nowMs - lastTapMsRef.current < 100) return;
    lastTapMsRef.current = nowMs;
    setConfirmReset(false);
    setState((prev) => {
      const nextCount = prev.count + 1;
      const hitTarget = prev.target > 0 && nextCount === prev.target;

      if (!quietMode && Platform.OS !== 'web') {
        if (hitTarget) {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        } else {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        }
      }

      const nextMap: Record<string, number> = {
        ...(prev.countsByZikr || {}),
        [prev.zikr]: nextCount,
      };
      const next: TasbihState = {
        ...prev,
        count: nextCount,
        dailyTotal: prev.dailyTotal + 1,
        dailyDate: new Date().toISOString().slice(0, 10),
        countsByZikr: nextMap,
      };
      saveTasbihState(next).catch(() => {});
      return next;
    });
  }, [quietMode]);

  const handleTapRef = useRef(handleTap);
  handleTapRef.current = handleTap;

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space' && e.key !== ' ') return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toUpperCase() || '';
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        Boolean(target?.isContentEditable)
      ) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      handleTapRef.current();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, []);

  const activeItem = allAzkar.find((p) => p.label === state.zikr);

  const handleReset = () => {
    if (!confirmReset) {
      setConfirmReset(true);
      return;
    }
    setConfirmReset(false);
    const nextMap: Record<string, number> = {
      ...(state.countsByZikr || {}),
      [state.zikr]: 0,
    };
    persist({ ...state, count: 0, countsByZikr: nextMap });
  };

  const progress =
    state.target > 0 ? Math.min(1, state.count / state.target) : 1;
  const strokeDashoffset = CIRCUMFERENCE * (1 - progress);

  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.shell}>
        {/* Open Full-Screen Top Header */}
        <View style={styles.header}>
          <TouchableOpacity
            onPress={onBack}
            style={styles.iconBtn}
            accessibilityRole="button"
            accessibilityLabel="Back"
          >
            <SolarIcon name="arrow-left" weight="LineDuotone" size={20} color={ENCORE.textPrimary} />
          </TouchableOpacity>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.headerTitle}>Tasbih</Text>
            <Text style={styles.headerSub}>Today: {state.dailyTotal}</Text>
          </View>
          <TouchableOpacity
            style={styles.textAction}
            onPress={() => setQuietMode((q) => !q)}
            accessibilityRole="button"
            accessibilityLabel={quietMode ? 'Disable quiet mode' : 'Enable quiet mode'}
          >
            <Text style={styles.textActionLabel}>{quietMode ? 'Quiet' : 'Haptics'}</Text>
          </TouchableOpacity>
          {confirmReset ? (
            <TouchableOpacity
              style={styles.textAction}
              onPress={() => setConfirmReset(false)}
              accessibilityRole="button"
            >
              <Text style={styles.textActionLabel}>Cancel</Text>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity
            style={styles.textAction}
            onPress={handleReset}
            accessibilityRole="button"
          >
            <Text style={[styles.textActionLabel, confirmReset && styles.textActionStrong]}>
              {confirmReset ? 'Confirm Reset' : 'Reset'}
            </Text>
          </TouchableOpacity>
        </View>

        {/* Open Hairline-Underlined Dhikr Selector Strip */}
        <View style={styles.zikrStripWrap}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.zikrRow}
          >
            {allAzkar.map((z) => {
              const active = state.zikr === z.label;
              const savedCount =
                z.label === state.zikr
                  ? state.count
                  : (state.countsByZikr?.[z.label] ?? 0);
              return (
                <View key={z.label} style={[styles.zikrTabWrap, active && styles.zikrTabActive]}>
                  <TouchableOpacity
                    style={styles.zikrTab}
                    onPress={() => handleSelectZikr(z.label)}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: active }}
                  >
                    <Text style={[styles.zikrTabText, active && styles.zikrTabTextActive]}>
                      {z.label}
                      {savedCount > 0 ? ` · ${savedCount}` : ''}
                    </Text>
                  </TouchableOpacity>
                  {z.isCustom ? (
                    <TouchableOpacity
                      onPress={() => handleRemoveCustom(z.label)}
                      style={styles.removeCustomBtn}
                      accessibilityLabel={`Remove ${z.label}`}
                    >
                      <Text style={styles.removeCustomText}>×</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              );
            })}
            <TouchableOpacity
              style={[styles.zikrTabWrap, showCustom && styles.zikrTabActive]}
              onPress={() => setShowCustom((v) => !v)}
              accessibilityRole="button"
            >
              <View style={styles.zikrTab}>
                <Text style={[styles.zikrTabText, showCustom && styles.zikrTabTextActive]}>
                  + Custom
                </Text>
              </View>
            </TouchableOpacity>
          </ScrollView>
        </View>

        {showCustom ? (
          <View style={styles.customRow}>
            <TextInput
              style={styles.customInput}
              placeholder="Wazifa name (e.g. Ya Latif)"
              placeholderTextColor={ENCORE.textSubdued}
              accessibilityLabel="Custom wazifa name"
              value={customInput}
              onChangeText={setCustomInput}
              onSubmitEditing={handleAddCustom}
            />
            <TextInput
              style={styles.customInput}
              placeholder="Arabic text (optional)"
              placeholderTextColor={ENCORE.textSubdued}
              accessibilityLabel="Custom Arabic text"
              value={customArabic}
              onChangeText={setCustomArabic}
              onSubmitEditing={handleAddCustom}
            />
            <TouchableOpacity
              style={styles.saveCustomBtn}
              onPress={handleAddCustom}
              accessibilityRole="button"
            >
              <Text style={styles.saveCustomText}>Save</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {/* Serene Center Counter — Open directly on canvas */}
        <View style={styles.center}>
          {activeItem?.arabic ? (
            <Text style={styles.zikrArabicHero} numberOfLines={3}>
              {activeItem.arabic}
            </Text>
          ) : null}
          <Text style={styles.zikrLabelHero} numberOfLines={2}>
            {state.zikr}
          </Text>
          {activeItem?.transliteration ? (
            <Text style={styles.zikrTranslit} numberOfLines={2}>
              {activeItem.transliteration}
            </Text>
          ) : null}
          {activeItem?.meaning ? (
            <Text style={styles.zikrMeaning} numberOfLines={2}>
              {activeItem.meaning}
            </Text>
          ) : null}

          <TouchableOpacity
            style={styles.ringTouch}
            onPress={handleTap}
            activeOpacity={0.82}
            accessibilityLabel={`Increment tasbih count, current count ${state.count}`}
            accessibilityRole="button"
          >
            <Svg width={RING_SIZE} height={RING_SIZE}>
              <Circle
                cx={RING_SIZE / 2}
                cy={RING_SIZE / 2}
                r={RADIUS}
                stroke={ENCORE.borderSubtle}
                strokeWidth={STROKE_WIDTH}
                fill="none"
              />
              <Circle
                cx={RING_SIZE / 2}
                cy={RING_SIZE / 2}
                r={RADIUS}
                stroke={ENCORE.accentPrimary}
                strokeWidth={STROKE_WIDTH}
                fill="none"
                strokeDasharray={`${CIRCUMFERENCE} ${CIRCUMFERENCE}`}
                strokeDashoffset={strokeDashoffset}
                strokeLinecap="round"
                transform={`rotate(-90 ${RING_SIZE / 2} ${RING_SIZE / 2})`}
              />
            </Svg>

            <View style={styles.ringInner}>
              <Text style={styles.countNum}>{state.count}</Text>
              <Text style={styles.targetDenom}>
                {state.target > 0 ? `/ ${state.target}` : '∞'}
              </Text>
              <Text style={styles.tapHint}>Tap or press Space</Text>
            </View>
          </TouchableOpacity>
        </View>

        {/* Bottom Target Bar — Flat hairline underline selector */}
        <View style={styles.bottomBar}>
          <Text style={styles.targetLabel}>Target</Text>
          <View style={styles.targetRow}>
            {TARGETS.map((t) => {
              const active = state.target === t;
              return (
                <TouchableOpacity
                  key={t}
                  style={[styles.targetChip, active && styles.targetChipActive]}
                  onPress={() => persist({ ...state, target: t })}
                >
                  <Text style={[styles.targetChipText, active && styles.targetChipTextActive]}>
                    {t === 0 ? '∞' : t}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    width: '100%',
    backgroundColor: ENCORE.bgCanvas,
  },
  shell: {
    flex: 1,
    width: '100%',
    maxWidth: 880,
    alignSelf: 'center',
    paddingBottom: 110,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 14,
    gap: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: ENCORE.borderSubtle,
  },
  iconBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    color: ENCORE.textHeading,
    fontSize: 18,
    fontWeight: '600',
  },
  headerSub: {
    color: ENCORE.textSecondary,
    fontSize: 12,
    marginTop: 1,
    ...TABULAR_NUMS_STYLE,
  },
  textAction: {
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  textActionLabel: {
    color: ENCORE.textSecondary,
    fontSize: 13,
    fontWeight: '600',
  },
  textActionStrong: {
    color: ENCORE.textPrimary,
    textDecorationLine: 'underline',
  },
  zikrStripWrap: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: ENCORE.borderSubtle,
  },
  zikrRow: {
    paddingHorizontal: 20,
    gap: 20,
    alignItems: 'center',
  },
  zikrTabWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  zikrTabActive: {
    borderBottomColor: ENCORE.accentPrimary,
  },
  zikrTab: {
    paddingVertical: 13,
  },
  zikrTabText: {
    color: ENCORE.textSecondary,
    fontSize: 13.5,
    fontWeight: '500',
    ...TABULAR_NUMS_STYLE,
  },
  zikrTabTextActive: {
    color: ENCORE.textHeading,
    fontWeight: '600',
  },
  removeCustomBtn: {
    paddingHorizontal: 5,
    paddingVertical: 10,
  },
  removeCustomText: {
    color: ENCORE.textSubdued,
    fontSize: 15,
    lineHeight: 16,
  },
  customRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: ENCORE.borderSubtle,
  },
  customInput: {
    flex: 1,
    minWidth: 160,
    height: 38,
    color: ENCORE.textPrimary,
    borderBottomWidth: 1,
    borderBottomColor: ENCORE.borderStrong,
    paddingHorizontal: 4,
    fontSize: 14,
  },
  saveCustomBtn: {
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 9999,
    backgroundColor: ENCORE.accentPrimary,
  },
  saveCustomText: {
    color: ENCORE.accentOnPrimary,
    fontSize: 13,
    fontWeight: '600',
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingVertical: 28,
    gap: 10,
  },
  zikrArabicHero: {
    fontFamily: ENCORE.fontArabic,
    fontSize: 30,
    lineHeight: 52,
    color: ENCORE.textHeading,
    textAlign: 'center',
    maxWidth: 620,
  },
  zikrLabelHero: {
    color: ENCORE.textPrimary,
    fontSize: 16,
    fontWeight: '600',
    textAlign: 'center',
  },
  zikrTranslit: {
    color: ENCORE.textSecondary,
    fontSize: 13,
    fontStyle: 'italic',
    textAlign: 'center',
    maxWidth: 520,
  },
  zikrMeaning: {
    color: ENCORE.textSubdued,
    fontSize: 12.5,
    textAlign: 'center',
    maxWidth: 520,
    marginBottom: 8,
  },
  ringTouch: {
    width: RING_SIZE,
    height: RING_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
  },
  ringInner: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  countNum: {
    color: ENCORE.textHeading,
    fontSize: 64,
    fontWeight: '700',
    letterSpacing: -2,
    ...TABULAR_NUMS_STYLE,
  },
  targetDenom: {
    color: ENCORE.textSecondary,
    fontSize: 16,
    fontWeight: '500',
    ...TABULAR_NUMS_STYLE,
  },
  tapHint: {
    color: ENCORE.textSubdued,
    fontSize: 12,
    marginTop: 6,
  },
  bottomBar: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: ENCORE.borderSubtle,
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 18,
    alignItems: 'center',
    gap: 10,
  },
  targetLabel: {
    color: ENCORE.textSubdued,
    fontSize: 11,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  targetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 20,
    flexWrap: 'wrap',
  },
  targetChip: {
    paddingVertical: 6,
    paddingHorizontal: 4,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  targetChipActive: {
    borderBottomColor: ENCORE.accentPrimary,
  },
  targetChipText: {
    color: ENCORE.textSecondary,
    fontSize: 15,
    fontWeight: '500',
    ...TABULAR_NUMS_STYLE,
  },
  targetChipTextActive: {
    color: ENCORE.textHeading,
    fontWeight: '700',
  },
});

export default TasbihScreen;
