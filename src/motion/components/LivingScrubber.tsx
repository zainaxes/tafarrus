import React, { useCallback, useEffect, useState } from 'react';
import {
  Platform,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { resolveTaffarusIsRtl, useTaffarusReducedMotion } from '../reducedMotion';
import { TAFFARUS_MOTION } from '../tokens';

export interface LivingScrubberProps {
  ratio: number;
  disabled?: boolean;
  isLive?: boolean;
  isRtl?: boolean;
  color?: string;
  trackColor?: string;
  thumbColor?: string;
  showThumb?: boolean;
  accessibilityLabel?: string;
  onScrubStart?: () => void;
  onScrubChange?: (ratio: number) => void;
  onScrubCommit?: (ratio: number) => void;
  style?: StyleProp<ViewStyle>;
}

const DEFAULT_COLOR = '#348888';
const DEFAULT_TRACK_COLOR = '#242528';
const DEFAULT_THUMB_COLOR = '#E5E5E7';
const THUMB_SIZE = 12;

function triggerSelectionHaptic(): void {
  if (Platform.OS === 'web') return;
  try {
    Haptics.selectionAsync().catch(() => {});
  } catch {
    // No-op when device lacks haptics
  }
}

function clamp01(value: number): number {
  'worklet';
  return Math.max(0, Math.min(1, value));
}

export const LivingScrubber: React.FC<LivingScrubberProps> = ({
  ratio,
  disabled = false,
  isLive = false,
  isRtl,
  color = DEFAULT_COLOR,
  trackColor = DEFAULT_TRACK_COLOR,
  thumbColor = DEFAULT_THUMB_COLOR,
  showThumb = true,
  accessibilityLabel = 'Seek audio',
  onScrubStart,
  onScrubChange,
  onScrubCommit,
  style,
}) => {
  const reducedMotion = useTaffarusReducedMotion();
  const effectiveRtl = resolveTaffarusIsRtl(isRtl);
  const [measuredWidth, setMeasuredWidth] = useState(0);

  const trackWidth = useSharedValue(0);
  const progress = useSharedValue(clamp01(ratio));
  const isDragging = useSharedValue(false);
  const thumbScale = useSharedValue(1);
  const trackScaleY = useSharedValue(1);

  useEffect(() => {
    if (!isDragging.value) {
      progress.value = clamp01(ratio);
    }
  }, [isDragging, progress, ratio]);

  const handleLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const nextWidth = event.nativeEvent.layout.width;
      if (nextWidth > 0 && nextWidth !== measuredWidth) {
        setMeasuredWidth(nextWidth);
        trackWidth.value = nextWidth;
      }
    },
    [measuredWidth, trackWidth]
  );

  const handleStart = useCallback(() => {
    triggerSelectionHaptic();
    onScrubStart?.();
  }, [onScrubStart]);

  const handleChange = useCallback(
    (nextRatio: number) => {
      onScrubChange?.(nextRatio);
    },
    [onScrubChange]
  );

  const handleCommit = useCallback(
    (nextRatio: number) => {
      onScrubCommit?.(nextRatio);
    },
    [onScrubCommit]
  );

  const panGesture = Gesture.Pan()
    .enabled(!disabled && !isLive)
    .minDistance(0)
    .activeOffsetX([-4, 4])
    .failOffsetY([-12, 12])
    .onBegin((event) => {
      isDragging.value = true;
      const w = trackWidth.value;
      if (w > 0) {
        const raw = effectiveRtl ? 1 - event.x / w : event.x / w;
        const clamped = clamp01(raw);
        progress.value = clamped;
        runOnJS(handleStart)();
        runOnJS(handleChange)(clamped);
      }
      if (!reducedMotion) {
        thumbScale.value = withTiming(1.35, {
          duration: TAFFARUS_MOTION.duration.pressIn,
          easing: TAFFARUS_MOTION.easing.tactile,
        });
        trackScaleY.value = withTiming(1.5, {
          duration: TAFFARUS_MOTION.duration.pressIn,
          easing: TAFFARUS_MOTION.easing.tactile,
        });
      }
    })
    .onUpdate((event) => {
      const w = trackWidth.value;
      if (w <= 0) return;
      const raw = effectiveRtl ? 1 - event.x / w : event.x / w;
      const clamped = clamp01(raw);
      progress.value = clamped;
      runOnJS(handleChange)(clamped);
    })
    .onFinalize((event) => {
      const w = trackWidth.value;
      let finalRatio = progress.value;
      if (w > 0) {
        const raw = effectiveRtl ? 1 - event.x / w : event.x / w;
        finalRatio = clamp01(raw);
        progress.value = finalRatio;
      }
      isDragging.value = false;
      runOnJS(handleCommit)(finalRatio);
      if (!reducedMotion) {
        thumbScale.value = withSpring(1, TAFFARUS_MOTION.spring.crisp);
        trackScaleY.value = withSpring(1, TAFFARUS_MOTION.spring.crisp);
      }
    });

  // GPU-only track thickening
  const trackStyle = useAnimatedStyle(() => ({
    transform: [{ scaleY: trackScaleY.value }],
  }));

  // GPU-only scaleX fill anchored to start edge (LTR left / RTL right)
  const fillStyle = useAnimatedStyle(() => {
    const w = trackWidth.value;
    const p = clamp01(progress.value);
    const dir = effectiveRtl ? 1 : -1;
    return {
      transform: [
        { translateX: (dir * w * (1 - p)) / 2 },
        { scaleX: p },
      ],
    };
  }, [effectiveRtl]);

  const thumbStyle = useAnimatedStyle(() => {
    const w = trackWidth.value;
    const p = clamp01(progress.value);
    const pos = effectiveRtl ? w * (1 - p) : w * p;
    return {
      transform: [
        { translateX: pos - THUMB_SIZE / 2 },
        { scale: thumbScale.value },
      ],
    };
  }, [effectiveRtl]);

  if (isLive) {
    return (
      <View
        accessibilityRole="text"
        accessibilityLabel="Live broadcast"
        style={[styles.liveWrap, style]}
      >
        <View style={[styles.liveDot, { backgroundColor: color }]} />
        <Text style={[styles.liveLabel, { color }]}>LIVE</Text>
      </View>
    );
  }

  return (
    <GestureDetector gesture={panGesture}>
      <View
        accessibilityRole="adjustable"
        accessibilityLabel={accessibilityLabel}
        accessibilityState={{ disabled }}
        onLayout={handleLayout}
        style={[styles.hitArea, style]}
      >
        <Animated.View
          style={[styles.track, { backgroundColor: trackColor }, trackStyle]}
        >
          <Animated.View
            style={[styles.fill, { backgroundColor: color }, fillStyle]}
          />
        </Animated.View>
        {showThumb && measuredWidth > 0 ? (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.thumb,
              { backgroundColor: thumbColor },
              thumbStyle,
            ]}
          />
        ) : null}
      </View>
    </GestureDetector>
  );
};

const styles = StyleSheet.create({
  hitArea: {
    height: 28,
    justifyContent: 'center',
    position: 'relative',
  },
  track: {
    width: '100%',
    height: 4,
    borderRadius: 2,
    overflow: 'hidden',
  },
  fill: {
    width: '100%',
    height: '100%',
    borderRadius: 2,
  },
  thumb: {
    position: 'absolute',
    left: 0,
    top: (28 - THUMB_SIZE) / 2,
    width: THUMB_SIZE,
    height: THUMB_SIZE,
    borderRadius: THUMB_SIZE / 2,
  },
  liveWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 24,
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  liveLabel: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.6,
  },
});
