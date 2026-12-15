import React, { useCallback, useEffect, useRef, useState } from 'react';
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
import Ionicons from '@expo/vector-icons/Ionicons';
import { ENCORE } from '../../constants/encoreTheme';
import { TasbihState } from '../../types/catalog';
import { getTasbihState, saveTasbihState } from '../../services/localUserData';
import { LAWAIH_TOKENS } from '../../theme/tokens';

interface TasbihScreenProps {
  onBack: () => void;
}

const PRESET_AZKAR: Array<{ label: string; arabic: string }> = [
  { label: 'Durood-e-Ibrahim', arabic: 'اللَّهُمَّ صَلِّ عَلَى مُحَمَّدٍ' },
  { label: 'SubhanAllah', arabic: 'سُبْحَانَ اللَّهِ' },
  { label: 'Alhamdulillah', arabic: 'الْحَمْدُ لِلَّهِ' },
  { label: 'Allahu Akbar', arabic: 'اللَّهُ أَكْبَرُ' },
  { label: 'Astaghfirullah', arabic: 'أَسْتَغْفِرُ اللَّهَ' },
  { label: 'Ya Hayyu Ya Qayyum', arabic: 'يَا حَيُّ يَا قَيُّومُ' },
];

const TARGETS = [33, 99, 100, 313, 1000, 0];

const RING_SIZE = 260;
const STROKE_WIDTH = 12;
const RADIUS = (RING_SIZE - STROKE_WIDTH) / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

export const TasbihScreen: React.FC<TasbihScreenProps> = ({ onBack }) => {
  const [state, setState] = useState<TasbihState>({
    zikr: 'Durood-e-Ibrahim',
    count: 0,
    target: 100,
    dailyTotal: 0,
    dailyDate: new Date().toISOString().slice(0, 10),
  });
  const [customInput, setCustomInput] = useState('');
  const [showCustom, setShowCustom] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [quietMode, setQuietMode] = useState(false);
  const lastTapMsRef = useRef<number>(0);

  useEffect(() => {
    getTasbihState().then(setState);
  }, []);

  const persist = useCallback((next: TasbihState) => {
    setState(next);
    saveTasbihState(next).catch(() => {});
  }, []);

  const handleTap = useCallback(() => {
    const nowMs = Date.now();
    if (nowMs - lastTapMsRef.current < 120) return;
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

      const next: TasbihState = {
        ...prev,
        count: nextCount,
        dailyTotal: prev.dailyTotal + 1,
        dailyDate: new Date().toISOString().slice(0, 10),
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

  const activePreset = PRESET_AZKAR.find((p) => p.label === state.zikr);

  const handleReset = () => {
    if (!confirmReset) {
      setConfirmReset(true);
      return;
    }
    setConfirmReset(false);
    persist({ ...state, count: 0 });
  };

  const progress =
    state.target > 0 ? Math.min(1, state.count / state.target) : 0.25;
  const strokeDashoffset = CIRCUMFERENCE * (1 - progress);

  return (
    <SafeAreaView style={styles.root}>
      {/* Header */}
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
          <Text style={styles.headerTitle}>Digital tasbih</Text>
          <Text style={styles.headerSub}>Today: {state.dailyTotal} total</Text>
        </View>
        <TouchableOpacity
          style={styles.resetBtn}
          onPress={() => setQuietMode((q) => !q)}
          accessibilityRole="button"
          accessibilityLabel={quietMode ? 'Disable quiet mode' : 'Enable quiet mode'}
        >
          <Text style={styles.resetText}>{quietMode ? 'Quiet' : 'Haptics'}</Text>
        </TouchableOpacity>
        {confirmReset ? (
          <TouchableOpacity
            style={styles.resetBtn}
            onPress={() => setConfirmReset(false)}
            accessibilityRole="button"
            accessibilityLabel="Cancel reset"
          >
            <Text style={styles.resetText}>Cancel</Text>
          </TouchableOpacity>
        ) : null}
        <TouchableOpacity
          style={[styles.resetBtn, confirmReset && styles.resetBtnConfirm]}
          onPress={handleReset}
          accessibilityRole="button"
        >
          <Text
            style={[
              styles.resetText,
              confirmReset && { color: ENCORE.stateDanger, fontWeight: '600' },
            ]}
          >
            {confirmReset ? 'Confirm reset' : 'Reset'}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Top Zikr Selector Pills — clean multi-row wrap inside drawer */}
      <View style={styles.zikrRow}>
        {PRESET_AZKAR.map((z) => {
          const active = state.zikr === z.label;
          return (
            <TouchableOpacity
              key={z.label}
              style={[styles.pill, active && styles.pillActive]}
              onPress={() => persist({ ...state, zikr: z.label, count: 0 })}
            >
              <Text style={[styles.pillArabic, active && { color: ENCORE.accentOnPrimary }]}>
                {z.arabic}
              </Text>
              <Text style={[styles.pillText, active && styles.pillTextActive]}>
                {z.label}
              </Text>
            </TouchableOpacity>
          );
        })}
        <TouchableOpacity
          style={styles.pill}
          onPress={() => setShowCustom((v) => !v)}
        >
          <Text style={styles.pillText}>+ Custom</Text>
        </TouchableOpacity>
      </View>

      {showCustom ? (
        <View style={styles.customRow}>
          <TextInput
            style={styles.customInput}
            placeholder="Custom wazifa…"
            placeholderTextColor={ENCORE.textSubdued}
            accessibilityLabel="Custom wazifa"
            value={customInput}
            onChangeText={setCustomInput}
          />
          <TouchableOpacity
            style={styles.saveCustomBtn}
            onPress={() => {
              if (customInput.trim()) {
                persist({ ...state, zikr: customInput.trim(), count: 0 });
                setCustomInput('');
                setShowCustom(false);
              }
            }}
          >
            <Text style={styles.saveCustomText}>Set</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {/* Centerpiece: 260px Tactile Circular Progress Ring */}
      <View style={styles.center}>
        <TouchableOpacity
          style={styles.ringTouch}
          onPress={handleTap}
          activeOpacity={0.85}
          accessibilityLabel={`Increment tasbih count, current count ${state.count}`}
          accessibilityRole="button"
        >
          <Svg width={RING_SIZE} height={RING_SIZE}>
            <Circle
              cx={RING_SIZE / 2}
              cy={RING_SIZE / 2}
              r={RADIUS}
              stroke={LAWAIH_TOKENS.bgCharcoal}
              strokeWidth={STROKE_WIDTH}
              fill={LAWAIH_TOKENS.bgEditorial}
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
            {activePreset ? (
              <Text style={styles.zikrArabic} numberOfLines={1}>
                {activePreset.arabic}
              </Text>
            ) : null}
            <Text style={styles.zikrActive} numberOfLines={2}>
              {state.zikr}
            </Text>
            <Text style={styles.countNum}>{state.count}</Text>
            <Text style={styles.targetDenom}>
              {state.target > 0 ? `/ ${state.target}` : '∞'}
            </Text>
          </View>
        </TouchableOpacity>
      </View>

      {/* Bottom Target Selector */}
      <View style={styles.bottomBar}>
        {TARGETS.map((t) => {
          const active = state.target === t;
          return (
            <TouchableOpacity
              key={t}
              style={[styles.targetChip, active && styles.targetChipActive]}
              onPress={() => persist({ ...state, target: t })}
            >
              <Text
                style={[
                  styles.targetChipText,
                  active && styles.targetChipTextActive,
                ]}
              >
                {t === 0 ? '∞' : t}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: ENCORE.bgBase,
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
    fontVariant: ['tabular-nums'],
  },
  resetBtn: {
    backgroundColor: LAWAIH_TOKENS.bgCharcoal,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 9999,
  },
  resetBtnConfirm: {
    backgroundColor: ENCORE.stateDangerSurface,
    borderWidth: 1,
    borderColor: ENCORE.stateDanger,
  },
  resetText: {
    color: ENCORE.textPrimary,
    fontSize: 12,
    fontWeight: '600',
  },
  zikrRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 16,
    gap: 8,
    paddingBottom: 12,
  },
  pill: {
    backgroundColor: LAWAIH_TOKENS.bgEditorial,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 16,
    alignItems: 'center',
  },
  pillArabic: {
    color: ENCORE.textSecondary,
    fontSize: 13,
    fontFamily: Platform.OS === 'web' ? '"Amiri", "Noto Naskh Arabic", serif' : undefined,
    writingDirection: 'rtl',
    marginBottom: 2,
  },
  pillActive: {
    backgroundColor: ENCORE.accentPrimary,
  },
  pillText: {
    color: ENCORE.textSecondary,
    fontSize: 13,
    fontWeight: '600',
  },
  pillTextActive: {
    color: ENCORE.accentOnPrimary,
    fontWeight: '600',
  },
  customRow: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 16,
    marginTop: 8,
  },
  customInput: {
    flex: 1,
    backgroundColor: ENCORE.bgCharcoal,
    color: ENCORE.textPrimary,
    borderRadius: 8,
    paddingHorizontal: 12,
    height: 40,
    fontSize: 14,
  },
  saveCustomBtn: {
    backgroundColor: ENCORE.accentPrimary,
    paddingHorizontal: 16,
    borderRadius: 8,
    justifyContent: 'center',
  },
  saveCustomText: {
    color: ENCORE.accentOnPrimary,
    fontWeight: '600',
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringTouch: {
    width: RING_SIZE,
    height: RING_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  ringInner: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  zikrArabic: {
    color: ENCORE.textPrimary,
    fontSize: 18,
    fontFamily: Platform.OS === 'web' ? '"Amiri", "Noto Naskh Arabic", serif' : undefined,
    writingDirection: 'rtl',
    textAlign: 'center',
    marginBottom: 2,
  },
  zikrActive: {
    color: ENCORE.textSecondary,
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
    marginBottom: 4,
  },
  countNum: {
    color: ENCORE.textPrimary,
    fontSize: 40,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    minWidth: 112,
    textAlign: 'center',
  },
  targetDenom: {
    color: ENCORE.textSecondary,
    fontSize: 16,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    marginTop: 2,
  },
  bottomBar: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 20,
    paddingBottom: 24,
    maxWidth: 480,
    width: '100%',
    alignSelf: 'center',
  },
  targetChip: {
    flex: 1,
    backgroundColor: LAWAIH_TOKENS.bgEditorial,
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
  },
  targetChipActive: {
    backgroundColor: LAWAIH_TOKENS.bgCharcoal,
    borderWidth: 1,
    borderColor: ENCORE.accentPrimary,
  },
  targetChipText: {
    color: ENCORE.textSecondary,
    fontSize: 14,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  targetChipTextActive: {
    color: ENCORE.textPrimary,
  },
});
