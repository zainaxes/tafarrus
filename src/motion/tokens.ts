import { Easing } from 'react-native';
import type {
  WithSpringConfig,
  WithTimingConfig,
} from 'react-native-reanimated';

export const TAFFARUS_MOTION = {
  duration: {
    pressIn: 80,        // Immediate tactile press acknowledgment
    micro: 140,         // Word highlight, chip tint, icon swap
    popoverIn: 160,     // Trigger-anchored menus/tooltips
    popoverOut: 110,    // Asymmetric faster exit
    surfaceIn: 220,     // Sidebars, sheets, chrome reveal
    surfaceOut: 160,    // Asymmetric faster exit
    reducedCrossfade: 120,
  },
  bezier: {
    outExpo: [0.22, 1, 0.36, 1] as const,
    tactile: [0.2, 0, 0, 1] as const,
  },
  easing: {
    outExpo: Easing.bezier(0.22, 1, 0.36, 1),
    tactile: Easing.bezier(0.2, 0, 0, 1),
  },
  css: {
    outExpo: 'cubic-bezier(0.22, 1, 0.36, 1)',
    tactile: 'cubic-bezier(0.2, 0, 0, 1)',
  },
  spring: {
    crisp: { stiffness: 420, damping: 36, mass: 1 } satisfies WithSpringConfig,
    physical: { stiffness: 320, damping: 30, mass: 1 } satisfies WithSpringConfig,
  },
  scale: {
    pressSubtle: 0.975,
    pressStrong: 0.96,
    popoverStart: 0.94,
    surfaceStart: 0.97,
  },
} as const;

export const timingIn = (
  duration: number = TAFFARUS_MOTION.duration.surfaceIn
): WithTimingConfig => ({
  duration,
  easing: TAFFARUS_MOTION.easing.outExpo,
});

export const timingOut = (
  duration: number = TAFFARUS_MOTION.duration.surfaceOut
): WithTimingConfig => ({
  duration,
  easing: TAFFARUS_MOTION.easing.tactile,
});
