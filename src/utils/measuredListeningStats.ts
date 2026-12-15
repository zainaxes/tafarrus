import { Platform } from 'react-native';
import { Track } from '../types/catalog';

const MEASURED_STORAGE_KEY = 'taffarus_measured_listen_v1';

export interface MeasuredTrackStat {
  trackId: string;
  title: string;
  reciterName: string | null;
  reciterAvatar: string | null;
  coverUrl: string | null;
  categorySlug: string;
  seconds: number;
  lastPlayedAt: number;
}

export interface MeasuredListeningStore {
  totalSeconds: number;
  quranSeconds: number;
  lectureSeconds: number;
  naatSeconds: number;
  tracks: Record<string, MeasuredTrackStat>;
}

const EMPTY_STORE: MeasuredListeningStore = {
  totalSeconds: 0,
  quranSeconds: 0,
  lectureSeconds: 0,
  naatSeconds: 0,
  tracks: {},
};

let memoryStore: MeasuredListeningStore | null = null;
let lastPersistMs = 0;

function loadStore(): MeasuredListeningStore {
  if (memoryStore) return memoryStore;
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(MEASURED_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<MeasuredListeningStore>;
        memoryStore = {
          totalSeconds: Math.max(0, Number(parsed.totalSeconds) || 0),
          quranSeconds: Math.max(0, Number(parsed.quranSeconds) || 0),
          lectureSeconds: Math.max(0, Number(parsed.lectureSeconds) || 0),
          naatSeconds: Math.max(0, Number(parsed.naatSeconds) || 0),
          tracks: parsed.tracks && typeof parsed.tracks === 'object' ? parsed.tracks : {},
        };
        return memoryStore;
      }
    } catch {
      // ignore corrupt storage
    }
  }
  memoryStore = { ...EMPTY_STORE, tracks: {} };
  return memoryStore;
}

function saveStore(store: MeasuredListeningStore, force = false): void {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;
  const now = Date.now();
  if (!force && now - lastPersistMs < 3000) return;
  lastPersistMs = now;
  try {
    window.localStorage.setItem(MEASURED_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // ignore quota errors
  }
}

export function recordMeasuredPlayback(track: Track | null | undefined, deltaMs: number): void {
  if (!track?.id || !Number.isFinite(deltaMs) || deltaMs <= 0 || deltaMs > 5000) return;
  const deltaSec = deltaMs / 1000;
  const store = loadStore();
  store.totalSeconds += deltaSec;

  const slug = (track.category_slug || track.category?.slug || '').toLowerCase();
  if (slug.includes('quran') || slug.includes('tilawat')) {
    store.quranSeconds += deltaSec;
  } else if (/naat|nasheed|hamd|manqabat|qawwali/.test(slug)) {
    store.naatSeconds += deltaSec;
  } else {
    store.lectureSeconds += deltaSec;
  }

  const prev = store.tracks[track.id];
  store.tracks[track.id] = {
    trackId: track.id,
    title: track.title || prev?.title || 'Untitled',
    reciterName: track.reciter?.name || prev?.reciterName || null,
    reciterAvatar: track.reciter?.avatar_url || prev?.reciterAvatar || null,
    coverUrl: track.cover_url || prev?.coverUrl || null,
    categorySlug: slug || prev?.categorySlug || '',
    seconds: (prev?.seconds || 0) + deltaSec,
    lastPlayedAt: Date.now(),
  };

  saveStore(store);
}

export function readMeasuredListeningStats(): MeasuredListeningStore {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    memoryStore = null;
  }
  const s = loadStore();
  return {
    totalSeconds: s.totalSeconds,
    quranSeconds: s.quranSeconds,
    lectureSeconds: s.lectureSeconds,
    naatSeconds: s.naatSeconds,
    tracks: { ...s.tracks },
  };
}
