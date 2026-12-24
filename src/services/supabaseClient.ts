import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';
import { catalogTransport } from './catalogTransport';

// IMPORTANT: Expo/Metro ONLY statically inlines unguarded literal
// `process.env.EXPO_PUBLIC_*` dot accesses. Never wrap them in
// `typeof process !== 'undefined'` or dynamic bracket helpers (`process.env[key]`).
const EXPO_SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL;
const EXPO_SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

function readFallbackEnv(key: 'VITE_SUPABASE_URL' | 'VITE_SUPABASE_ANON_KEY'): string {
  try {
    if (typeof process !== 'undefined' && process.env) {
      const val =
        key === 'VITE_SUPABASE_URL'
          ? process.env.VITE_SUPABASE_URL
          : process.env.VITE_SUPABASE_ANON_KEY;
      if (typeof val === 'string' && val.trim()) return val.trim();
    }
  } catch {
    // ignore process unavailability in browsers
  }
  return '';
}

const SUPABASE_URL = (EXPO_SUPABASE_URL || readFallbackEnv('VITE_SUPABASE_URL') || '').trim();
const SUPABASE_ANON_KEY = (
  EXPO_SUPABASE_ANON_KEY ||
  readFallbackEnv('VITE_SUPABASE_ANON_KEY') ||
  ''
).trim();

if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  throw new Error(
    'Missing EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_ANON_KEY environment variables. Copy .env.example to .env and populate your project credentials.'
  );
}

export const supabase: SupabaseClient = createClient(
  SUPABASE_URL,
  SUPABASE_ANON_KEY,
  {
    global: { fetch: catalogTransport },
    auth: {
      persistSession: Platform.OS === 'web',
      autoRefreshToken: Platform.OS === 'web',
      detectSessionInUrl: false,
      storageKey: 'lawaih-public-auth-v1',
    },
  }
);
