import React, { useEffect } from 'react';
import { type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useTaffarusReducedMotion } from '../reducedMotion';
import { TAFFARUS_MOTION, timingIn } from '../tokens';

export interface ReaderDepthRevealProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}

/**
 * Restrained volume-open reveal for entering a Book, Surah, or Chapter Reader:
 * scale(0.97 -> 1) + opacity(0 -> 1) in 220ms outExpo (never slides Mushaf off-screen).
 */
export const ReaderDepthReveal: React.FC<ReaderDepthRevealProps> = ({
  children,
  style,
}) => {
  const reducedMotion = useTaffarusReducedMotion();
  const opacity = useSharedValue<number>(0);
  const scale = useSharedValue<number>(
    reducedMotion ? 1 : TAFFARUS_MOTION.scale.surfaceStart
  );

  useEffect(() => {
    const duration = reducedMotion
      ? TAFFARUS_MOTION.duration.reducedCrossfade
      : TAFFARUS_MOTION.duration.surfaceIn;
    const config = timingIn(duration);
    opacity.value = withTiming(1, config);
    scale.value = reducedMotion ? 1 : withTiming(1, config);
  }, [opacity, reducedMotion, scale]);

  const animatedStyle = useAnimatedStyle(() => {
    if (reducedMotion) {
      return { opacity: opacity.value };
    }
    return {
      opacity: opacity.value,
      transform: [{ scale: scale.value }],
    };
  }, [reducedMotion]);

  return (
    <Animated.View style={[{ flex: 1 }, style, animatedStyle]}>
      {children}
    </Animated.View>
  );
};
