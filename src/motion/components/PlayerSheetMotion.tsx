import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BackHandler,
  Platform,
  StyleSheet,
  useWindowDimensions,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useTaffarusReducedMotion } from '../reducedMotion';
import { TAFFARUS_MOTION, timingIn, timingOut } from '../tokens';

export interface PlayerSheetMotionProps {
  visible: boolean;
  onClose: () => void;
  miniContent?: React.ReactNode;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}

const EXPAND_THRESHOLD = 0.35;
const COLLAPSE_THRESHOLD = 0.65;
const VELOCITY_THRESHOLD = 550;
const RUBBER_BAND_FACTOR = 0.18;
const DESKTOP_BREAKPOINT = 1024;

function applyRubberBand(value: number): number {
  'worklet';
  if (value < 0) return value * RUBBER_BAND_FACTOR;
  if (value > 1) return 1 + (value - 1) * RUBBER_BAND_FACTOR;
  return value;
}

export const PlayerSheetMotion: React.FC<PlayerSheetMotionProps> = ({
  visible,
  onClose,
  miniContent,
  children,
  style,
}) => {
  const { width, height } = useWindowDimensions();
  const isDesktopWide = width >= DESKTOP_BREAKPOINT;
  const reducedMotion = useTaffarusReducedMotion();

  const collapsedOffset = Math.max(height, 1);

  const [mounted, setMounted] = useState(visible);
  const latestVisibleRef = useRef(visible);
  const jsTransitionIdRef = useRef(0);
  const isClosingFromGestureRef = useRef(false);

  // Single UI-thread source of truth: 0 = collapsed (docked mini), 1 = expanded (full)
  const progress = useSharedValue(visible ? 1 : 0);
  const startProgress = useSharedValue(visible ? 1 : 0);
  const transitionId = useSharedValue(0);

  latestVisibleRef.current = visible;

  const finishClose = useCallback(
    (id: number, notifyParent: boolean, fromGesture = false) => {
      if (!fromGesture && jsTransitionIdRef.current !== id) return;
      if (fromGesture) {
        jsTransitionIdRef.current = id;
      }
      if (notifyParent && latestVisibleRef.current) {
        isClosingFromGestureRef.current = true;
        onClose();
      }
      if (!latestVisibleRef.current || notifyParent) {
        setMounted(false);
      }
    },
    [onClose]
  );

  const requestClose = useCallback(() => {
    if (!visible) return;
    const nextId = jsTransitionIdRef.current + 1;
    jsTransitionIdRef.current = nextId;
    transitionId.value = nextId;

    if (reducedMotion) {
      progress.value = withTiming(
        0,
        timingOut(TAFFARUS_MOTION.duration.reducedCrossfade),
        (finished) => {
          if (finished && transitionId.value === nextId) {
            runOnJS(finishClose)(nextId, true);
          }
        }
      );
      return;
    }

    if (isDesktopWide) {
      progress.value = withTiming(
        0,
        timingOut(TAFFARUS_MOTION.duration.surfaceOut),
        (finished) => {
          if (finished && transitionId.value === nextId) {
            runOnJS(finishClose)(nextId, true);
          }
        }
      );
      return;
    }

    progress.value = withSpring(0, TAFFARUS_MOTION.spring.physical, (finished) => {
      if (finished && transitionId.value === nextId) {
        runOnJS(finishClose)(nextId, true);
      }
    });
  }, [finishClose, isDesktopWide, progress, reducedMotion, transitionId, visible]);

  // Android hardware back button: collapse Full Player instead of exiting app
  useEffect(() => {
    if (!visible || Platform.OS === 'web') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      requestClose();
      return true;
    });
    return () => sub.remove();
  }, [requestClose, visible]);

  // Web / Tauri Escape key closes expanded sheet immediately
  useEffect(() => {
    if (!visible || Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        requestClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [requestClose, visible]);

  useEffect(() => {
    if (visible) {
      isClosingFromGestureRef.current = false;
      if (!mounted) {
        progress.value = 0;
        setMounted(true);
      }
      const nextId = jsTransitionIdRef.current + 1;
      jsTransitionIdRef.current = nextId;
      transitionId.value = nextId;

      if (reducedMotion) {
        progress.value = withTiming(
          1,
          timingIn(TAFFARUS_MOTION.duration.reducedCrossfade)
        );
      } else if (isDesktopWide) {
        progress.value = withTiming(
          1,
          timingIn(TAFFARUS_MOTION.duration.surfaceIn)
        );
      } else {
        progress.value = withSpring(1, TAFFARUS_MOTION.spring.physical);
      }
    } else if (mounted && !isClosingFromGestureRef.current) {
      const nextId = jsTransitionIdRef.current + 1;
      jsTransitionIdRef.current = nextId;
      transitionId.value = nextId;

      const exitConfig = reducedMotion
        ? timingOut(TAFFARUS_MOTION.duration.reducedCrossfade)
        : timingOut(TAFFARUS_MOTION.duration.surfaceOut);

      progress.value = withTiming(0, exitConfig, (finished) => {
        if (finished && transitionId.value === nextId) {
          runOnJS(finishClose)(nextId, false);
        }
      });
    }
  }, [finishClose, isDesktopWide, mounted, progress, reducedMotion, transitionId, visible]);

  const panGesture = Gesture.Pan()
    .enabled(!isDesktopWide && !reducedMotion && mounted)
    .activeOffsetY([-6, 6])
    .failOffsetX([-18, 18])
    .onBegin(() => {
      // Mid-flight catch: cancel any active spring/timing, invalidate stale callbacks, keep exact progress
      cancelAnimation(progress);
      transitionId.value = transitionId.value + 1;
      startProgress.value = progress.value;
    })
    .onUpdate((event) => {
      const raw = startProgress.value - event.translationY / collapsedOffset;
      progress.value = applyRubberBand(raw);
    })
    .onEnd((event) => {
      const current = progress.value;
      const shouldExpand =
        current > EXPAND_THRESHOLD || event.velocityY < -VELOCITY_THRESHOLD;
      const shouldCollapse =
        current < COLLAPSE_THRESHOLD &&
        (event.velocityY > VELOCITY_THRESHOLD || current <= EXPAND_THRESHOLD);

      const target = shouldCollapse ? 0 : shouldExpand ? 1 : current >= 0.5 ? 1 : 0;
      const normalizedVelocity = -event.velocityY / collapsedOffset;

      const nextId = transitionId.value + 1;
      transitionId.value = nextId;

      progress.value = withSpring(
        target,
        {
          ...TAFFARUS_MOTION.spring.physical,
          velocity: normalizedVelocity,
        },
        (finished) => {
          if (finished && target === 0 && transitionId.value === nextId) {
            runOnJS(finishClose)(nextId, true, true);
          }
        }
      );
    });

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: interpolate(
      progress.value,
      [0, 0.8],
      [0, 0.85],
      Extrapolation.CLAMP
    ),
  }));

  const sheetStyle = useAnimatedStyle(() => {
    if (reducedMotion) {
      return {
        opacity: interpolate(progress.value, [0, 1], [0, 1], Extrapolation.CLAMP),
      };
    }
    return {
      transform: [
        {
          translateY: interpolate(
            progress.value,
            [0, 1],
            [collapsedOffset, 0],
            Extrapolation.CLAMP
          ),
        },
      ],
    };
  }, [collapsedOffset, reducedMotion]);

  const miniStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0, 0.25], [1, 0], Extrapolation.CLAMP),
  }));

  const miniAnimatedProps = useAnimatedProps(() => ({
    pointerEvents: (progress.value > 0.15 ? 'none' : 'auto') as 'none' | 'auto',
  }));

  const fullContentStyle = useAnimatedStyle(() => {
    if (reducedMotion) {
      return {
        opacity: interpolate(progress.value, [0, 1], [0, 1], Extrapolation.CLAMP),
      };
    }
    return {
      opacity: interpolate(progress.value, [0.45, 1], [0, 1], Extrapolation.CLAMP),
      transform: [
        {
          translateY: interpolate(
            progress.value,
            [0.45, 1],
            [12, 0],
            Extrapolation.CLAMP
          ),
        },
      ],
    };
  }, [reducedMotion]);

  if (!mounted) {
    return null;
  }

  return (
    <View
      style={[
        styles.overlay,
        Platform.OS === 'web' && ({ position: 'fixed' } as unknown as ViewStyle),
        style,
      ]}
      pointerEvents="box-none"
    >
      <Animated.View
        pointerEvents={visible ? 'auto' : 'none'}
        style={[styles.backdrop, backdropStyle]}
      />
      <GestureDetector gesture={panGesture}>
        <Animated.View style={[styles.sheet, isDesktopWide && styles.desktopSheet, sheetStyle]}>
          {miniContent ? (
            <Animated.View
              animatedProps={miniAnimatedProps}
              style={[styles.miniSlot, miniStyle]}
            >
              {miniContent}
            </Animated.View>
          ) : null}
          <Animated.View style={[styles.fullSlot, fullContentStyle]}>
            {children}
          </Animated.View>
        </Animated.View>
      </GestureDetector>
    </View>
  );
};

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 1200,
    justifyContent: 'flex-end',
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: '#0A0B0C',
  },
  sheet: {
    flex: 1,
    width: '100%',
    backgroundColor: '#0A0B0C',
    overflow: 'hidden',
  },
  desktopSheet: {
    maxWidth: 960,
    width: '100%',
    alignSelf: 'center',
    borderTopLeftRadius: 12,
    borderTopRightRadius: 12,
  },
  miniSlot: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 2,
  },
  fullSlot: {
    flex: 1,
  },
});
