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

export const TasbihScreen: React.FC<TasbihScreenProps> = ({ onBack: _onBack }) => {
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
      {/* Header (no redundant inner back arrow; drawer controls close) */}
      <View style={styles.header}>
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
            {confirmReset ? 'Confirm' : 'Reset'}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Single Horizontal Scrollable Dhikr Chip Bar */}
      <View style={{ flexShrink: 0 }}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.zikrRow}
        >
          {PRESET_AZKAR.map((z) => {
            const active = state.zikr === z.label;
            return (
              <TouchableOpacity
                key={z.label}
                style={[styles.pill, active && styles.pillActive]}
                onPress={() => persist({ ...state, zikr: z.label, count: 0 })}
              >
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
        </ScrollView>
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

      {/* Luminous Arabic Calligraphy + Tactile Emerald Progress Ring */}
      <View style={styles.center}>
        {activePreset ? (
          <Text style={styles.zikrArabicHero} numberOfLines={2}>
            {activePreset.arabic}
          </Text>
        ) : null}
        <Text style={styles.zikrLabelHero} numberOfLines={2}>
          {state.zikr}
        </Text>

        <TouchableOpacity
          style={styles.ringTouch}
          onPress={handleTap}
          activeOpacity={0.88}
          accessibilityLabel={`Increment tasbih count, current count ${state.count}`}
          accessibilityRole="button"
        >
          <Svg width={RING_SIZE} height={RING_SIZE}>
            <Circle
              cx={RING_SIZE / 2}
              cy={RING_SIZE / 2}
              r={RADIUS}
              stroke="rgba(255, 255, 255, 0.08)"
              strokeWidth={STROKE_WIDTH}
              fill="#1A1A1A"
            />
            <Circle
              cx={RING_SIZE / 2}
              cy={RING_SIZE / 2}
              r={RADIUS}
              stroke="#34D399"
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
            <Text style={styles.tapHint}>Tap to count</Text>
          </View>
        </TouchableOpacity>
      </View>

      {/* Bottom Target Segmented Bar (always LTR: 33 · 99 · 100 · 313 · 1000 · ∞) */}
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
    backgroundColor: '#111111',
    ...(Platform.OS === 'web' ? ({ direction: 'ltr' } as any) : {}),
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 10,
    gap: 8,
    ...(Platform.OS === 'web' ? ({ direction: 'ltr' } as any) : {}),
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
    fontVariant: ['tabular-nums'],
  },
  resetBtn: {
    backgroundColor: '#1F1F1F',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 9999,
  },
  resetBtnConfirm: {
    backgroundColor: ENCORE.stateDangerSurface,
  },
  resetText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
  },
  zikrRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 8,
    gap: 8,
    ...(Platform.OS === 'web' ? ({ direction: 'ltr' } as any) : {}),
  },
  pill: {
    backgroundColor: '#1F1F1F',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 9999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillActive: {
    backgroundColor: '#FFFFFF',
  },
  pillText: {
    color: '#E5E5E5',
    fontSize: 13,
    fontWeight: '600',
  },
  pillTextActive: {
    color: '#000000',
    fontWeight: '700',
  },
  customRow: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 16,
    marginTop: 6,
  },
  customInput: {
    flex: 1,
    backgroundColor: '#1A1A1A',
    color: '#FFFFFF',
    borderRadius: 10,
    paddingHorizontal: 12,
    height: 40,
    fontSize: 14,
  },
  saveCustomBtn: {
    backgroundColor: '#34D399',
    paddingHorizontal: 16,
    borderRadius: 10,
    justifyContent: 'center',
  },
  saveCustomText: {
    color: '#062016',
    fontWeight: '700',
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
    gap: 6,
  },
  zikrArabicHero: {
    color: '#FFFFFF',
    fontSize: 30,
    lineHeight: 46,
    fontFamily: Platform.OS === 'web' ? '"Amiri", "Noto Naskh Arabic", serif' : undefined,
    writingDirection: 'rtl',
    textAlign: 'center',
    marginBottom: 2,
  },
  zikrLabelHero: {
    color: '#A7A7A7',
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
    marginBottom: 18,
  },
  ringTouch: {
    width: RING_SIZE,
    height: RING_SIZE,
    borderRadius: RING_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    ...(Platform.OS === 'web'
      ? ({ boxShadow: '0 0 42px rgba(52, 211, 153, 0.14)' } as any)
      : {}),
  },
  ringInner: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  countNum: {
    color: '#FFFFFF',
    fontSize: 54,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    minWidth: 112,
    textAlign: 'center',
    lineHeight: 58,
  },
  targetDenom: {
    color: '#34D399',
    fontSize: 16,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    marginTop: 4,
  },
  tapHint: {
    color: '#737373',
    fontSize: 11,
    fontWeight: '500',
    marginTop: 8,
    letterSpacing: 0.3,
  },
  bottomBar: {
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: 16,
    paddingBottom: 24,
    paddingTop: 8,
    maxWidth: 480,
    width: '100%',
    alignSelf: 'center',
    backgroundColor: '#111111',
    ...(Platform.OS === 'web' ? ({ direction: 'ltr' } as any) : {}),
  },
  targetChip: {
    flex: 1,
    backgroundColor: '#1A1A1A',
    paddingVertical: 11,
    borderRadius: 10,
    alignItems: 'center',
  },
  targetChipActive: {
    backgroundColor: 'rgba(52, 211, 153, 0.18)',
  },
  targetChipText: {
    color: '#A7A7A7',
    fontSize: 13,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  targetChipTextActive: {
    color: '#34D399',
    fontWeight: '700',
  },
});
