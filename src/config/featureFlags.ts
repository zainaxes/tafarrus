/**
 * Centralized Build-Time Feature Flags for Taffarus
 *
 * Unfinished / pre-launch surfaces stay strictly disabled (`false`) in
 * production unless explicitly opted in via build-time environment variables.
 */

const readEnvValue = (key: string): unknown => {
  try {
    const metaEnv =
      typeof import.meta !== 'undefined' ? (import.meta as unknown as { env?: Record<string, unknown> }).env : undefined;
    if (metaEnv && key in metaEnv && metaEnv[key] !== undefined && metaEnv[key] !== '') {
      return metaEnv[key];
    }
  } catch {
    // ignore import.meta unavailability under CJS/Metro
  }
  try {
    if (typeof process !== 'undefined' && process.env && process.env[key] !== undefined && process.env[key] !== '') {
      return process.env[key];
    }
  } catch {
    // ignore process unavailability
  }
  return undefined;
};

const readFlag = (viteKey: string, expoKey: string): boolean => {
  const raw = readEnvValue(viteKey) ?? readEnvValue(expoKey);
  return String(raw ?? '').trim().toLowerCase() === 'true';
};

export interface FeatureFlags {
  readonly enableTaffarusPlus: boolean;
  readonly enableCourses: boolean;
}

export const FEATURE_FLAGS: FeatureFlags = {
  enableTaffarusPlus: readFlag('VITE_ENABLE_TAFFARUS_PLUS', 'EXPO_PUBLIC_ENABLE_TAFFARUS_PLUS'),
  enableCourses: readFlag('VITE_ENABLE_COURSES', 'EXPO_PUBLIC_ENABLE_COURSES'),
};
