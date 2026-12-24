import React, { useEffect, useRef } from 'react';
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useTaffarusReducedMotion } from '../reducedMotion';
import { TAFFARUS_MOTION } from '../tokens';

export interface IndicatorLayout {
  x: number;
  width: number;
}

export interface SlidingIndicatorProps {
  activeIndex: number;
  layouts: ReadonlyArray<IndicatorLayout>;
  variant: 'pill' | 'underline';
  color?: string;
  style?: StyleProp<ViewStyle>;
}

const BASE_WIDTH = 100;

const DEFAULT_COLORS = {
  underline: '#348888',
  pill: '#242528',
} as const;

export const SlidingIndicator: React.FC<SlidingIndicatorProps> = ({
  activeIndex,
  layouts,
  variant,
  color,
  style,
}) => {
  const reducedMotion = useTaffarusReducedMotion();
  const hasInitializedRef = useRef(false);

  const tx = useSharedValue(0);
  const sx = useSharedValue(0);
  const opacity = useSharedValue(0);

  const activeLayout = layouts[activeIndex];
  const resolvedColor = color ?? DEFAULT_COLORS[variant];

  useEffect(() => {
    if (!activeLayout || activeLayout.width <= 0) {
      opacity.value = withTiming(0, {
        duration: TAFFARUS_MOTION.duration.micro,
        easing: TAFFARUS_MOTION.easing.tactile,
      });
      return;
    }

    // Center-origin GPU math: maps fixed BASE_WIDTH exactly onto [x, x + width]
    // without ever mutating layout width or left.
    const targetX = activeLayout.x + activeLayout.width / 2 - BASE_WIDTH / 2;
    const targetScaleX = activeLayout.width / BASE_WIDTH;

    if (!hasInitializedRef.current) {
      hasInitializedRef.current = true;
      tx.value = targetX;
      sx.value = targetScaleX;
      opacity.value = 1;
      return;
    }

    if (reducedMotion) {
      tx.value = targetX;
      sx.value = targetScaleX;
      opacity.value = 0.65;
      opacity.value = withTiming(1, {
        duration: TAFFARUS_MOTION.duration.reducedCrossfade,
        easing: TAFFARUS_MOTION.easing.tactile,
      });
      return;
    }

    opacity.value = 1;
    tx.value = withSpring(targetX, TAFFARUS_MOTION.spring.crisp);
    sx.value = withSpring(targetScaleX, TAFFARUS_MOTION.spring.crisp);
  }, [activeLayout, opacity, reducedMotion, sx, tx]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateX: tx.value }, { scaleX: sx.value }],
  }));

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.base,
        variant === 'underline' ? styles.underline : styles.pill,
        { backgroundColor: resolvedColor },
        style,
        animatedStyle,
      ]}
    />
  );
};

const styles = StyleSheet.create({
  base: {
    position: 'absolute',
    left: 0,
    width: BASE_WIDTH,
  },
  underline: {
    bottom: 0,
    height: 2,
    borderRadius: 1,
  },
  pill: {
    top: 0,
    bottom: 0,
    borderRadius: 4,
  },
});
