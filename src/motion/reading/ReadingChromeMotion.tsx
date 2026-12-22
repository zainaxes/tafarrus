import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useTaffarusReducedMotion } from '../reducedMotion';
import { TAFFARUS_MOTION, timingIn, timingOut } from '../tokens';

export interface ReadingChromeState {
  chromeVisible: SharedValue<number>;
  isVisible: boolean;
  show: () => void;
  hide: () => void;
  toggle: () => void;
}

const HIDE_DURATION_MS = 180;
const REVEAL_DURATION_MS = 220;

export function useReadingChrome(initialVisible = true): ReadingChromeState {
  const reducedMotion = useTaffarusReducedMotion();
  const [isVisible, setIsVisible] = useState(initialVisible);
  const chromeVisible = useSharedValue<number>(initialVisible ? 1 : 0);

  const show = useCallback(() => {
    setIsVisible(true);
    chromeVisible.value = withTiming(
      1,
      timingIn(
        reducedMotion
          ? TAFFARUS_MOTION.duration.reducedCrossfade
          : REVEAL_DURATION_MS
      )
    );
  }, [chromeVisible, reducedMotion]);

  const hide = useCallback(() => {
    setIsVisible(false);
    chromeVisible.value = withTiming(
      0,
      timingOut(
        reducedMotion
          ? TAFFARUS_MOTION.duration.reducedCrossfade
          : HIDE_DURATION_MS
      )
    );
  }, [chromeVisible, reducedMotion]);

  const toggle = useCallback(() => {
    if (isVisible) {
      hide();
    } else {
      show();
    }
  }, [hide, isVisible, show]);

  return useMemo(
    () => ({ chromeVisible, isVisible, show, hide, toggle }),
    [chromeVisible, hide, isVisible, show, toggle]
  );
}

export interface ReadingChromeBarProps {
  chromeVisible: SharedValue<number>;
  isVisible: boolean;
  edge: 'top' | 'bottom';
  offsetPx?: number;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}

export const ReadingChromeBar: React.FC<ReadingChromeBarProps> = ({
  chromeVisible,
  isVisible,
  edge,
  offsetPx = 64,
  children,
  style,
}) => {
  const reducedMotion = useTaffarusReducedMotion();
  const hiddenY = edge === 'top' ? -offsetPx : offsetPx;

  useEffect(() => {
    // Keep pointer-events sync consistent even if caller drives shared value externally
  }, [isVisible]);

  const animatedStyle = useAnimatedStyle(() => {
    const opacity = interpolate(
      chromeVisible.value,
      [0, 1],
      [0, 1],
      Extrapolation.CLAMP
    );
    if (reducedMotion) {
      return { opacity };
    }
    return {
      opacity,
      transform: [
        {
          translateY: interpolate(
            chromeVisible.value,
            [0, 1],
            [hiddenY, 0],
            Extrapolation.CLAMP
          ),
        },
      ],
    };
  }, [hiddenY, reducedMotion]);

  return (
    <Animated.View
      pointerEvents={isVisible ? 'auto' : 'none'}
      style={[style, animatedStyle]}
    >
      {children}
    </Animated.View>
  );
};
