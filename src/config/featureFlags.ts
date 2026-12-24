/**
 * Centralized Build-Time Feature Flags for Taffarus
 *
 * Unfinished / pre-launch surfaces stay strictly disabled (`false`) in
 * production unless explicitly opted in via build-time environment variables.
 */

// IMPORTANT: Expo/Metro ONLY statically inlines unguarded literal
// `process.env.EXPO_PUBLIC_*` dot accesses.
const EXPO_ENABLE_PLUS = process.env.EXPO_PUBLIC_ENABLE_TAFFARUS_PLUS;
const EXPO_ENABLE_COURSES = process.env.EXPO_PUBLIC_ENABLE_COURSES;

const readViteFlagFallback = (key: 'VITE_ENABLE_TAFFARUS_PLUS' | 'VITE_ENABLE_COURSES'): unknown => {
  try {
    if (typeof process !== 'undefined' && process.env) {
      return key === 'VITE_ENABLE_TAFFARUS_PLUS'
        ? process.env.VITE_ENABLE_TAFFARUS_PLUS
        : process.env.VITE_ENABLE_COURSES;
    }
  } catch {
    // ignore process unavailability in browsers
  }
  return undefined;
};

const isEnabled = (value: unknown): boolean =>
  String(value ?? '').trim().toLowerCase() === 'true';

export interface FeatureFlags {
  readonly enableTaffarusPlus: boolean;
  readonly enableCourses: boolean;
}

export const FEATURE_FLAGS: FeatureFlags = {
  enableTaffarusPlus: isEnabled(EXPO_ENABLE_PLUS ?? readViteFlagFallback('VITE_ENABLE_TAFFARUS_PLUS')),
  enableCourses: isEnabled(EXPO_ENABLE_COURSES ?? readViteFlagFallback('VITE_ENABLE_COURSES')),
};
