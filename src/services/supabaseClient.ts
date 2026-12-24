import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';
import { catalogTransport } from './catalogTransport';

function readPublicEnv(viteKey: string, expoKey: string): string {
  try {
    const metaEnv =
      typeof import.meta !== 'undefined' ? (import.meta as unknown as { env?: Record<string, unknown> }).env : undefined;
    const fromMeta = metaEnv?.[viteKey] ?? metaEnv?.[expoKey];
    if (typeof fromMeta === 'string' && fromMeta.trim()) return fromMeta.trim();
  } catch {
    // ignore import.meta unavailability under CJS/Metro
  }
  try {
    if (typeof process !== 'undefined' && process.env) {
      const fromProc = process.env[viteKey] || process.env[expoKey];
      if (typeof fromProc === 'string' && fromProc.trim()) return fromProc.trim();
    }
  } catch {
    // ignore process unavailability
  }
  return '';
}

const SUPABASE_URL = readPublicEnv('VITE_SUPABASE_URL', 'EXPO_PUBLIC_SUPABASE_URL');
const SUPABASE_ANON_KEY = readPublicEnv('VITE_SUPABASE_ANON_KEY', 'EXPO_PUBLIC_SUPABASE_ANON_KEY');

if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  throw new Error(
    'Missing VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY environment variables. Copy .env.example to .env and populate your project credentials.'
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
