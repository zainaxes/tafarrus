import React, { useCallback } from 'react';
import {
  Platform,
  Pressable,
  type GestureResponderEvent,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useTaffarusReducedMotion } from '../reducedMotion';
import { TAFFARUS_MOTION } from '../tokens';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export interface TactilePressableProps extends Omit<PressableProps, 'style'> {
  scaleTo?: 'subtle' | 'strong';
  haptic?: 'none' | 'light' | 'selection';
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}

function triggerHaptic(kind: 'none' | 'light' | 'selection'): void {
  if (kind === 'none' || Platform.OS === 'web') return;
  try {
    if (kind === 'light') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    } else if (kind === 'selection') {
      Haptics.selectionAsync().catch(() => {});
    }
  } catch {
    // No-op on devices without vibrator or unavailable haptics engine
  }
}

export const TactilePressable: React.FC<TactilePressableProps> = ({
  scaleTo = 'subtle',
  haptic = 'none',
  disabled = false,
  onPressIn,
  onPressOut,
  style,
  children,
  ...rest
}) => {
  const reducedMotion = useTaffarusReducedMotion();
  const scale = useSharedValue(1);
  const opacity = useSharedValue(1);

  const targetScale =
    scaleTo === 'strong'
      ? TAFFARUS_MOTION.scale.pressStrong
      : TAFFARUS_MOTION.scale.pressSubtle;

  const handlePressIn = useCallback(
    (event: GestureResponderEvent) => {
      if (!disabled) {
        if (reducedMotion) {
          opacity.value = withTiming(0.84, {
            duration: TAFFARUS_MOTION.duration.pressIn,
            easing: TAFFARUS_MOTION.easing.tactile,
          });
        } else {
          scale.value = withTiming(targetScale, {
            duration: TAFFARUS_MOTION.duration.pressIn,
            easing: TAFFARUS_MOTION.easing.tactile,
          });
        }
        triggerHaptic(haptic);
      }
      onPressIn?.(event);
    },
    [disabled, haptic, onPressIn, opacity, reducedMotion, scale, targetScale]
  );

  const handlePressOut = useCallback(
    (event: GestureResponderEvent) => {
      if (reducedMotion) {
        opacity.value = withTiming(1, {
          duration: TAFFARUS_MOTION.duration.reducedCrossfade,
          easing: TAFFARUS_MOTION.easing.tactile,
        });
      } else {
        scale.value = withSpring(1, TAFFARUS_MOTION.spring.crisp);
      }
      onPressOut?.(event);
    },
    [onPressOut, opacity, reducedMotion, scale]
  );

  const animatedStyle = useAnimatedStyle(() => {
    if (reducedMotion) {
      return {
        opacity: opacity.value,
      };
    }
    return {
      transform: [{ scale: scale.value }],
    };
  }, [reducedMotion]);

  return (
    <AnimatedPressable
      {...rest}
      disabled={disabled}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      style={[style, animatedStyle]}
    >
      {children}
    </AnimatedPressable>
  );
};
