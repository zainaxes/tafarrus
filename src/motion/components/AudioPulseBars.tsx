import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  AppState,
  Easing,
  StyleSheet,
  View,
  type AppStateStatus,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useTaffarusReducedMotion } from '../reducedMotion';
import { TAFFARUS_MOTION } from '../tokens';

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

  const bar0 = useRef(new Animated.Value(0.25)).current;
  const bar1 = useRef(new Animated.Value(0.25)).current;
  const bar2 = useRef(new Animated.Value(0.25)).current;
  const bufferOpacity = useRef(new Animated.Value(1)).current;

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
    const activeLoops: Animated.CompositeAnimation[] = [];

    const stopAll = () => {
      activeLoops.forEach((anim) => anim.stop());
      bars.forEach((b) => b.stopAnimation());
      bufferOpacity.stopAnimation();
    };

    if (reducedMotion || !isAppActive) {
      stopAll();
      bars.forEach((b) => {
        b.setValue(state === 'playing' ? 0.6 : 0.25);
      });
      bufferOpacity.setValue(1);
      return stopAll;
    }

    const useNativeDriver = true;

    if (state === 'playing') {
      stopAll();
      Animated.timing(bufferOpacity, {
        toValue: 1,
        duration: TAFFARUS_MOTION.duration.micro,
        useNativeDriver,
      }).start();
      bars.forEach((b, idx) => {
        const { min, max } = BAR_PHASES[idx];
        const start = idx % 2 === 0 ? min : max;
        const end = idx % 2 === 0 ? max : min;
        b.setValue(start);
        const loop = Animated.loop(
          Animated.sequence([
            Animated.timing(b, {
              toValue: end,
              duration: BAR_DURATIONS[idx],
              easing: Easing.inOut(Easing.sin),
              useNativeDriver,
            }),
            Animated.timing(b, {
              toValue: start,
              duration: BAR_DURATIONS[idx],
              easing: Easing.inOut(Easing.sin),
              useNativeDriver,
            }),
          ])
        );
        activeLoops.push(loop);
        loop.start();
      });
    } else if (state === 'buffering') {
      stopAll();
      bars.forEach((b) => {
        Animated.timing(b, {
          toValue: 0.35,
          duration: TAFFARUS_MOTION.duration.surfaceOut,
          useNativeDriver,
        }).start();
      });
      bufferOpacity.setValue(0.4);
      const pulse = Animated.loop(
        Animated.sequence([
          Animated.timing(bufferOpacity, {
            toValue: 0.85,
            duration: 900,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver,
          }),
          Animated.timing(bufferOpacity, {
            toValue: 0.4,
            duration: 900,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver,
          }),
        ])
      );
      activeLoops.push(pulse);
      pulse.start();
    } else {
      stopAll();
      Animated.timing(bufferOpacity, {
        toValue: 1,
        duration: TAFFARUS_MOTION.duration.surfaceOut,
        useNativeDriver,
      }).start();
      bars.forEach((b) => {
        Animated.timing(b, {
          toValue: 0.25,
          duration: TAFFARUS_MOTION.duration.surfaceOut,
          useNativeDriver,
        }).start();
      });
    }

    return stopAll;
  }, [bar0, bar1, bar2, bufferOpacity, isAppActive, reducedMotion, state]);

  // Anchor scaleY strictly to bottom edge via center-safe translateY interpolation
  const makeBarStyle = (barVal: Animated.Value) => ({
    opacity: bufferOpacity,
    transform: [
      {
        translateY: barVal.interpolate({
          inputRange: [0, 1],
          outputRange: [size / 2, 0],
        }),
      },
      { scaleY: barVal },
    ],
  });
  const bar0Style = makeBarStyle(bar0);
  const bar1Style = makeBarStyle(bar1);
  const bar2Style = makeBarStyle(bar2);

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
