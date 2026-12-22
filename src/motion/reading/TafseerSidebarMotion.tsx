import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BackHandler,
  Platform,
  Pressable,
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
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { resolveTaffarusIsRtl, useTaffarusReducedMotion } from '../reducedMotion';
import { TAFFARUS_MOTION, timingIn, timingOut } from '../tokens';

export interface TafseerSidebarMotionProps {
  visible: boolean;
  onClose: () => void;
  isRtl?: boolean;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}

const DESKTOP_BREAKPOINT = 1024;
const CLOSE_THRESHOLD = 0.65;
const VELOCITY_THRESHOLD = 520;

export const TafseerSidebarMotion: React.FC<TafseerSidebarMotionProps> = ({
  visible,
  onClose,
  isRtl,
  children,
  style,
}) => {
  const { width: viewportWidth } = useWindowDimensions();
  const isWideDesktop = viewportWidth >= DESKTOP_BREAKPOINT;
  const effectiveRtl = resolveTaffarusIsRtl(isRtl);
  const reducedMotion = useTaffarusReducedMotion();

  const drawerWidth = isWideDesktop
    ? Math.max(360, Math.min(420, Math.round(viewportWidth * 0.32)))
    : Math.min(viewportWidth, 420);

  // Trailing edge sign: +1 slides off to the right (LTR), -1 slides off to the left (RTL)
  const offscreenSign = effectiveRtl ? -1 : 1;

  const [mounted, setMounted] = useState(visible);
  const latestVisibleRef = useRef(visible);
  const jsTransitionIdRef = useRef(0);
  const closedFromGestureRef = useRef(false);

  const progress = useSharedValue<number>(visible ? 1 : 0);
  const startProgress = useSharedValue<number>(visible ? 1 : 0);
  const transitionId = useSharedValue<number>(0);

  latestVisibleRef.current = visible;

  const finishClose = useCallback(
    (id: number, notifyParent: boolean, fromGesture = false) => {
      if (!fromGesture && jsTransitionIdRef.current !== id) return;
      if (fromGesture) {
        jsTransitionIdRef.current = id;
      }
      if (notifyParent && latestVisibleRef.current) {
        closedFromGestureRef.current = true;
        onClose();
      }
      if (!latestVisibleRef.current || notifyParent) {
        setMounted(false);
      }
    },
    [onClose]
  );

  // Android hardware back button: collapse Tafseer Sidebar instead of exiting route
  useEffect(() => {
    if (!visible || Platform.OS === 'web') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [onClose, visible]);

  // Desktop Escape closes sidebar cleanly
  useEffect(() => {
    if (!visible || Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, visible]);

  useEffect(() => {
    if (visible) {
      closedFromGestureRef.current = false;
      if (!mounted) {
        progress.value = 0;
        setMounted(true);
      }
      const nextId = jsTransitionIdRef.current + 1;
      jsTransitionIdRef.current = nextId;
      transitionId.value = nextId;

      const duration = reducedMotion
        ? TAFFARUS_MOTION.duration.reducedCrossfade
        : TAFFARUS_MOTION.duration.surfaceIn;
      progress.value = withTiming(1, timingIn(duration));
    } else if (mounted && !closedFromGestureRef.current) {
      const nextId = jsTransitionIdRef.current + 1;
      jsTransitionIdRef.current = nextId;
      transitionId.value = nextId;

      const duration = reducedMotion
        ? TAFFARUS_MOTION.duration.reducedCrossfade
        : TAFFARUS_MOTION.duration.surfaceOut;
      progress.value = withTiming(0, timingOut(duration), (finished) => {
        if (finished && transitionId.value === nextId) {
          runOnJS(finishClose)(nextId, false);
        }
      });
    }
  }, [finishClose, mounted, progress, reducedMotion, transitionId, visible]);

  const panGesture = Gesture.Pan()
    .enabled(!reducedMotion && mounted)
    .activeOffsetX([-8, 8])
    .failOffsetY([-12, 12])
    .onBegin(() => {
      cancelAnimation(progress);
      transitionId.value = transitionId.value + 1;
      startProgress.value = progress.value;
    })
    .onUpdate((event) => {
      const delta = (event.translationX * offscreenSign) / Math.max(1, drawerWidth);
      const next = Math.max(0, Math.min(1, startProgress.value - delta));
      progress.value = next;
    })
    .onEnd((event) => {
      const trailingVelocity = event.velocityX * offscreenSign;
      const shouldClose =
        progress.value < CLOSE_THRESHOLD &&
        (trailingVelocity > VELOCITY_THRESHOLD || progress.value < 0.5);
      const target = shouldClose ? 0 : 1;
      const normalizedVelocity = -trailingVelocity / Math.max(1, drawerWidth);

      const nextId = transitionId.value + 1;
      transitionId.value = nextId;
      progress.value = withSpring(
        target,
        { ...TAFFARUS_MOTION.spring.physical, velocity: normalizedVelocity },
        (finished) => {
          if (finished && target === 0 && transitionId.value === nextId) {
            runOnJS(finishClose)(nextId, true, true);
          }
        }
      );
    });

  const scrimStyle = useAnimatedStyle(() => ({
    opacity: isWideDesktop
      ? 0
      : interpolate(progress.value, [0, 1], [0, 0.45], Extrapolation.CLAMP),
  }), [isWideDesktop]);

  const drawerStyle = useAnimatedStyle(() => {
    if (isWideDesktop) {
      return {
        width: interpolate(progress.value, [0, 1], [0, drawerWidth], Extrapolation.CLAMP),
        opacity: interpolate(progress.value, [0, 0.25, 1], [0, 1, 1], Extrapolation.CLAMP),
      };
    }
    if (reducedMotion) {
      return {
        opacity: interpolate(progress.value, [0, 1], [0, 1], Extrapolation.CLAMP),
      };
    }
    return {
      transform: [
        {
          translateX: interpolate(
            progress.value,
            [0, 1],
            [offscreenSign * drawerWidth, 0],
            Extrapolation.CLAMP
          ),
        },
      ],
    };
  }, [drawerWidth, isWideDesktop, offscreenSign, reducedMotion]);

  if (!mounted) {
    return null;
  }

  // On wide desktop (>= 1024px), dock side-by-side inside the flex split layout
  // so the Mushaf / Quran text is NEVER covered or overlapped by the Tafseer column.
  if (isWideDesktop) {
    return (
      <Animated.View
        style={[
          styles.dockedColumn,
          {
            borderLeftWidth: effectiveRtl ? 0 : StyleSheet.hairlineWidth,
            borderRightWidth: effectiveRtl ? StyleSheet.hairlineWidth : 0,
          },
          Platform.OS === 'web'
            ? ({
                backgroundColor: 'var(--paper-surface-elevated, var(--taffarus-bg-elevated, #FFFFFF))',
                borderColor: 'var(--paper-highlight, var(--taffarus-border-subtle, rgba(0,0,0,0.12)))',
              } as any)
            : null,
          style,
          drawerStyle,
        ]}
      >
        <View style={{ width: drawerWidth, height: '100%' }}>
          {children}
        </View>
      </Animated.View>
    );
  }

  // On mobile/tablet (< 1024px), slide over with an opaque surface and scrim.
  return (
    <View style={styles.overlayRoot} pointerEvents="box-none">
      <Animated.View
        pointerEvents={visible ? 'auto' : 'none'}
        style={[styles.scrim, scrimStyle]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close Tafseer sidebar"
          style={styles.scrimTap}
          onPress={onClose}
        />
      </Animated.View>

      <GestureDetector gesture={panGesture}>
        <Animated.View
          style={[
            styles.drawer,
            {
              width: drawerWidth,
              right: effectiveRtl ? undefined : 0,
              left: effectiveRtl ? 0 : undefined,
              borderLeftWidth: effectiveRtl ? 0 : StyleSheet.hairlineWidth,
              borderRightWidth: effectiveRtl ? StyleSheet.hairlineWidth : 0,
            },
            Platform.OS === 'web'
              ? ({
                  backgroundColor: 'var(--paper-surface-elevated, var(--taffarus-bg-elevated, #FFFFFF))',
                  borderColor: 'var(--paper-highlight, var(--taffarus-border-subtle, rgba(0,0,0,0.12)))',
                } as any)
              : null,
            style,
            drawerStyle,
          ]}
        >
          {children}
        </Animated.View>
      </GestureDetector>
    </View>
  );
};

const styles = StyleSheet.create({
  dockedColumn: {
    flexShrink: 0,
    height: '100%',
    overflow: 'hidden',
    backgroundColor: '#141416',
    borderColor: '#242528',
  },
  overlayRoot: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 950,
  },
  scrim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: '#0A0B0C',
  },
  scrimTap: {
    flex: 1,
  },
  drawer: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    backgroundColor: '#141416',
    borderColor: '#242528',
    overflow: 'hidden',
  },
});
