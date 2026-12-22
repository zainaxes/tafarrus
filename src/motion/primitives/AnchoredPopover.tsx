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

export type PopoverAnchor =
  | 'top-start'
  | 'top-end'
  | 'bottom-start'
  | 'bottom-end';

export interface AnchoredPopoverProps {
  visible: boolean;
  anchor: PopoverAnchor;
  isRtl?: boolean;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}

type LifecycleState = 'UNMOUNTED' | 'ENTERING' | 'MOUNTED' | 'EXITING';

function resolveTransformOrigin(anchor: PopoverAnchor, isRtl: boolean): string {
  const [vertical, horizontal] = anchor.split('-') as ['top' | 'bottom', 'start' | 'end'];
  const physicalX =
    horizontal === 'start' ? (isRtl ? 'right' : 'left') : isRtl ? 'left' : 'right';
  return `${vertical} ${physicalX}`;
}

export const AnchoredPopover: React.FC<AnchoredPopoverProps> = ({
  visible,
  anchor,
  isRtl,
  children,
  style,
}) => {
  const reducedMotion = useTaffarusReducedMotion();
  const effectiveRtl = resolveTaffarusIsRtl(isRtl);
  const transformOrigin = resolveTransformOrigin(anchor, effectiveRtl);

  const [mounted, setMounted] = useState(visible);
  const lifecycleRef = useRef<LifecycleState>(visible ? 'MOUNTED' : 'UNMOUNTED');
  const latestVisibleRef = useRef(visible);
  const jsTransitionIdRef = useRef(0);

  const opacity = useSharedValue(visible ? 1 : 0);
  const scale = useSharedValue(visible ? 1 : TAFFARUS_MOTION.scale.popoverStart);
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
        scale.value = reducedMotion ? 1 : TAFFARUS_MOTION.scale.popoverStart;
        setMounted(true);
      }

      const nextId = jsTransitionIdRef.current + 1;
      jsTransitionIdRef.current = nextId;
      transitionId.value = nextId;
      lifecycleRef.current = 'ENTERING';

      const duration = reducedMotion
        ? TAFFARUS_MOTION.duration.reducedCrossfade
        : TAFFARUS_MOTION.duration.popoverIn;
      const enterConfig = timingIn(duration);

      opacity.value = withTiming(1, enterConfig, (finished) => {
        if (finished && transitionId.value === nextId) {
          runOnJS(handleEnterComplete)(nextId);
        }
      });

      scale.value = reducedMotion ? 1 : withTiming(1, enterConfig);
    } else if (lifecycleRef.current !== 'UNMOUNTED') {
      const nextId = jsTransitionIdRef.current + 1;
      jsTransitionIdRef.current = nextId;
      transitionId.value = nextId;
      lifecycleRef.current = 'EXITING';

      const duration = reducedMotion
        ? TAFFARUS_MOTION.duration.reducedCrossfade
        : TAFFARUS_MOTION.duration.popoverOut;
      const exitConfig = timingOut(duration);

      opacity.value = withTiming(0, exitConfig, (finished) => {
        if (finished && transitionId.value === nextId) {
          runOnJS(handleExitComplete)(nextId);
        }
      });

      scale.value = reducedMotion
        ? 1
        : withTiming(TAFFARUS_MOTION.scale.pressStrong, exitConfig);
    }
  }, [
    handleEnterComplete,
    handleExitComplete,
    opacity,
    reducedMotion,
    scale,
    transitionId,
    visible,
  ]);

  const animatedStyle = useAnimatedStyle(() => {
    if (reducedMotion) {
      return {
        opacity: opacity.value,
      };
    }
    return {
      opacity: opacity.value,
      transform: [{ scale: scale.value }],
      transformOrigin,
    };
  }, [reducedMotion, transformOrigin]);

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
