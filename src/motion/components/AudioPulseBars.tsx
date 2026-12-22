import React, { useEffect, useState } from 'react';
import {
  AppState,
  StyleSheet,
  View,
  type AppStateStatus,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { useTaffarusReducedMotion } from '../reducedMotion';
import { TAFFARUS_MOTION, timingOut } from '../tokens';

export type AudioPlaybackVisualState = 'playing' | 'paused' | 'idle' | 'buffering';

export interface AudioPulseBarsProps {
  state: AudioPlaybackVisualState;
  color?: string;
  size?: number;
  style?: StyleProp<ViewStyle>;
}

const DEFAULT_COLOR = '#348888';
const INACTIVE_DOT_COLOR = '#8E9696';
const BAR_DURATIONS = [650, 780, 900] as const;
const BAR_PHASES = [
  { min: 0.35, max: 0.92 },
  { min: 0.42, max: 1.0 },
  { min: 0.35, max: 0.8 },
] as const;

export const AudioPulseBars: React.FC<AudioPulseBarsProps> = ({
  state,
  color = DEFAULT_COLOR,
  size = 14,
  style,
}) => {
  const reducedMotion = useTaffarusReducedMotion();
  const [isAppActive, setIsAppActive] = useState(
    () => AppState.currentState !== 'background' && AppState.currentState !== 'inactive'
  );

  const bar0 = useSharedValue(0.25);
  const bar1 = useSharedValue(0.25);
  const bar2 = useSharedValue(0.25);
  const bufferOpacity = useSharedValue(1);

  useEffect(() => {
    const handleAppState = (nextState: AppStateStatus) => {
      setIsAppActive(nextState === 'active');
    };
    const sub = AppState.addEventListener('change', handleAppState);
    return () => {
      sub.remove();
    };
  }, []);

  useEffect(() => {
    const bars = [bar0, bar1, bar2];

    const cancelAll = () => {
      bars.forEach((b) => cancelAnimation(b));
      cancelAnimation(bufferOpacity);
    };

    if (reducedMotion || !isAppActive) {
      cancelAll();
      bars.forEach((b) => {
        b.value = state === 'playing' ? 0.6 : 0.25;
      });
      bufferOpacity.value = 1;
      return cancelAll;
    }

    if (state === 'playing') {
      cancelAll();
      bufferOpacity.value = withTiming(1, timingOut(TAFFARUS_MOTION.duration.micro));
      bars.forEach((b, idx) => {
        const { min, max } = BAR_PHASES[idx];
        const start = idx % 2 === 0 ? min : max;
        const end = idx % 2 === 0 ? max : min;
        b.value = start;
        b.value = withRepeat(
          withTiming(end, {
            duration: BAR_DURATIONS[idx],
            easing: Easing.inOut(Easing.sin),
          }),
          -1,
          true
        );
      });
    } else if (state === 'buffering') {
      cancelAll();
      bars.forEach((b) => {
        b.value = withTiming(0.35, timingOut(TAFFARUS_MOTION.duration.surfaceOut));
      });
      bufferOpacity.value = 0.4;
      bufferOpacity.value = withRepeat(
        withTiming(0.85, {
          duration: 900,
          easing: Easing.inOut(Easing.sin),
        }),
        -1,
        true
      );
    } else {
      cancelAll();
      bufferOpacity.value = withTiming(1, timingOut(TAFFARUS_MOTION.duration.surfaceOut));
      bars.forEach((b) => {
        b.value = withTiming(0.25, timingOut(TAFFARUS_MOTION.duration.surfaceOut));
      });
    }

    return cancelAll;
  }, [bar0, bar1, bar2, bufferOpacity, isAppActive, reducedMotion, state]);

  // Anchor scaleY strictly to bottom edge via center-safe translateY math
  // so Android, Web, and Tauri align identically.
  const bar0Style = useAnimatedStyle(() => ({
    opacity: bufferOpacity.value,
    transform: [
      { translateY: (size * (1 - bar0.value)) / 2 },
      { scaleY: bar0.value },
    ],
  }));
  const bar1Style = useAnimatedStyle(() => ({
    opacity: bufferOpacity.value,
    transform: [
      { translateY: (size * (1 - bar1.value)) / 2 },
      { scaleY: bar1.value },
    ],
  }));
  const bar2Style = useAnimatedStyle(() => ({
    opacity: bufferOpacity.value,
    transform: [
      { translateY: (size * (1 - bar2.value)) / 2 },
      { scaleY: bar2.value },
    ],
  }));

  if (reducedMotion) {
    return (
      <View
        accessibilityRole="image"
        accessibilityLabel={
          state === 'playing'
            ? 'Playing'
            : state === 'buffering'
            ? 'Buffering'
            : 'Paused'
        }
        style={[styles.dotWrap, { width: size, height: size }, style]}
      >
        <View
          style={[
            styles.dot,
            {
              backgroundColor:
                state === 'playing' || state === 'buffering'
                  ? color
                  : INACTIVE_DOT_COLOR,
            },
          ]}
        />
      </View>
    );
  }

  return (
    <View
      accessibilityRole="image"
      accessibilityLabel={
        state === 'playing'
          ? 'Playing'
          : state === 'buffering'
          ? 'Buffering'
          : 'Paused'
      }
      style={[styles.wrap, { width: size, height: size }, style]}
    >
      <Animated.View
        style={[styles.bar, { height: size, backgroundColor: color }, bar0Style]}
      />
      <Animated.View
        style={[styles.bar, { height: size, backgroundColor: color }, bar1Style]}
      />
      <Animated.View
        style={[styles.bar, { height: size, backgroundColor: color }, bar2Style]}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'center',
    gap: 2,
  },
  bar: {
    width: 2,
    borderRadius: 1,
  },
  dotWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
});
