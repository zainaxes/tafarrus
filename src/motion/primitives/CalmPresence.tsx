import React, { useCallback, useEffect, useRef, useState } from 'react';
import { type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { resolveTaffarusIsRtl, useTaffarusReducedMotion } from '../reducedMotion';
import { TAFFARUS_MOTION, timingIn, timingOut } from '../tokens';

export type CalmPresenceAxis = 'none' | 'y' | 'x-start' | 'x-end';

export interface CalmPresenceProps {
  visible: boolean;
  axis?: CalmPresenceAxis;
  distance?: number;
  isRtl?: boolean;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}

type LifecycleState = 'UNMOUNTED' | 'ENTERING' | 'MOUNTED' | 'EXITING';

function resolveHiddenOffset(
  axis: CalmPresenceAxis,
  distance: number,
  isRtl: boolean
): { x: number; y: number } {
  if (distance === 0 || axis === 'none') {
    return { x: 0, y: 0 };
  }
  if (axis === 'y') {
    return { x: 0, y: distance };
  }
  if (axis === 'x-start') {
    return { x: isRtl ? distance : -distance, y: 0 };
  }
  return { x: isRtl ? -distance : distance, y: 0 };
}

export const CalmPresence: React.FC<CalmPresenceProps> = ({
  visible,
  axis = 'none',
  distance = 8,
  isRtl,
  children,
  style,
}) => {
  const reducedMotion = useTaffarusReducedMotion();
  const effectiveRtl = resolveTaffarusIsRtl(isRtl);
  const hiddenOffset = resolveHiddenOffset(
    axis,
    reducedMotion ? 0 : distance,
    effectiveRtl
  );

  const [mounted, setMounted] = useState(visible);
  const lifecycleRef = useRef<LifecycleState>(visible ? 'MOUNTED' : 'UNMOUNTED');
  const latestVisibleRef = useRef(visible);
  const jsTransitionIdRef = useRef(0);

  const opacity = useSharedValue(visible ? 1 : 0);
  const translateX = useSharedValue(visible ? 0 : hiddenOffset.x);
  const translateY = useSharedValue(visible ? 0 : hiddenOffset.y);
  const transitionId = useSharedValue(0);

  latestVisibleRef.current = visible;

  const handleEnterComplete = useCallback((id: number) => {
    if (jsTransitionIdRef.current === id && latestVisibleRef.current) {
      lifecycleRef.current = 'MOUNTED';
    }
  }, []);

  const handleExitComplete = useCallback((id: number) => {
    if (jsTransitionIdRef.current === id && !latestVisibleRef.current) {
      lifecycleRef.current = 'UNMOUNTED';
      setMounted(false);
    }
  }, []);

  useEffect(() => {
    if (visible) {
      const wasUnmounted = lifecycleRef.current === 'UNMOUNTED';
      if (wasUnmounted) {
        opacity.value = 0;
        translateX.value = hiddenOffset.x;
        translateY.value = hiddenOffset.y;
        setMounted(true);
      }

      const nextId = jsTransitionIdRef.current + 1;
      jsTransitionIdRef.current = nextId;
      transitionId.value = nextId;
      lifecycleRef.current = 'ENTERING';

      const duration = reducedMotion
        ? TAFFARUS_MOTION.duration.reducedCrossfade
        : TAFFARUS_MOTION.duration.surfaceIn;
      const enterConfig = timingIn(duration);

      opacity.value = withTiming(1, enterConfig, (finished) => {
        if (finished && transitionId.value === nextId) {
          runOnJS(handleEnterComplete)(nextId);
        }
      });

      if (reducedMotion) {
        translateX.value = 0;
        translateY.value = 0;
      } else {
        translateX.value = withTiming(0, enterConfig);
        translateY.value = withTiming(0, enterConfig);
      }
    } else if (lifecycleRef.current !== 'UNMOUNTED') {
      const nextId = jsTransitionIdRef.current + 1;
      jsTransitionIdRef.current = nextId;
      transitionId.value = nextId;
      lifecycleRef.current = 'EXITING';

      const duration = reducedMotion
        ? TAFFARUS_MOTION.duration.reducedCrossfade
        : TAFFARUS_MOTION.duration.surfaceOut;
      const exitConfig = timingOut(duration);

      opacity.value = withTiming(0, exitConfig, (finished) => {
        if (finished && transitionId.value === nextId) {
          runOnJS(handleExitComplete)(nextId);
        }
      });

      if (reducedMotion) {
        translateX.value = 0;
        translateY.value = 0;
      } else {
        translateX.value = withTiming(hiddenOffset.x, exitConfig);
        translateY.value = withTiming(hiddenOffset.y, exitConfig);
      }
    }
  }, [
    handleEnterComplete,
    handleExitComplete,
    hiddenOffset.x,
    hiddenOffset.y,
    opacity,
    reducedMotion,
    transitionId,
    translateX,
    translateY,
    visible,
  ]);

  const animatedStyle = useAnimatedStyle(() => {
    if (reducedMotion || axis === 'none') {
      return {
        opacity: opacity.value,
      };
    }
    return {
      opacity: opacity.value,
      transform: [
        { translateX: translateX.value },
        { translateY: translateY.value },
      ],
    };
  }, [axis, reducedMotion]);

  if (!mounted) {
    return null;
  }

  return (
    <Animated.View
      pointerEvents={visible ? 'auto' : 'none'}
      style={[style, animatedStyle]}
    >
      {children}
    </Animated.View>
  );
};
