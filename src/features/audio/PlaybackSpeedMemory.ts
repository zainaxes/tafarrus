/**
 * Per-Category Playback Speed Memory — Zero-AI, Deterministic Audio Preference.
 *
 * Isolates playback speed across two buckets:
 *  - `sacred_recitation` (Quran, Naat, Hamd, Dua, Azkar, Radio) -> default 1.0x
 *  - `spoken_lecture`    (Bayan, Lecture, Audiobook, Tafseer Audio, Seerah) -> remembers 1.0x..2.0x
 *
 * Changing speed to 1.5x during a Bayan NEVER leaks into a Quran recitation or Naat,
 * including on automatic Up-Next track advancement.
 */

export type SpeedBucket = 'sacred_recitation' | 'spoken_lecture';

export interface SpeedMemoryMap {
  sacred_recitation: number;
  spoken_lecture: number;
}

export interface TrackSpeedDescriptor {
  id?: string;
  title?: string | null;
  category?: { slug?: string | null; name?: string | null } | null;
  category_slug?: string | null;
  is_live_stream?: boolean | null;
  duration_sec?: number | null;
  album_or_collection?: string | null;
}

export const SPEED_MEMORY_STORAGE_KEY = 'taffarus_speed_by_category_v1';

const DEFAULT_SPEEDS: SpeedMemoryMap = {
  sacred_recitation: 1.0,
  spoken_lecture: 1.0,
};

const SACRED_SLUG_RE = /^(quran|tilawat|recitation|naat|naats|hamd|dua|duas|azkar|dhikr|salawat|durood|radio|live|nasheed|manqabat|qawwali|munajat)$/i;
const LECTURE_SLUG_RE = /^(bayan|bayans|lecture|lectures|audiobook|audiobooks|tafseer|tafsir|tafseer_audio|seerah|sirah|fiqh|hadith|speech|discourse|podcast|dars|course)$/i;
const SACRED_TITLE_RE = /\b(surah|sura|tilawat|qari|recitation|naat|hamd|nasheed|dua|duas|azkar|adhkar|dhikr|zikr|salawat|durood|manqabat|qawwali|azan|adhan|quran|qur'an|juz|para)\b/i;
const LECTURE_TITLE_RE = /\b(bayan|lecture|dars|tafsir|tafseer|seerah|sirah|audiobook|khutbah|sermon|speech|episode|part\s+\d+.*lecture)\b/i;

function clampSpeed(rate: number): number {
  if (!Number.isFinite(rate)) return 1.0;
  const rounded = Math.round(rate * 100) / 100;
  return Math.max(0.5, Math.min(2.0, rounded));
}

export function classifySpeedBucket(track: TrackSpeedDescriptor | null | undefined): SpeedBucket {
  if (!track || track.is_live_stream) return 'sacred_recitation';

  const slug = String(track.category?.slug || track.category_slug || '').trim().toLowerCase();
  const catName = String(track.category?.name || '').trim().toLowerCase();
  const title = String(track.title || '').trim();
  const album = String(track.album_or_collection || '').trim();

  if (SACRED_SLUG_RE.test(slug) || SACRED_SLUG_RE.test(catName)) {
    return 'sacred_recitation';
  }
  if (LECTURE_SLUG_RE.test(slug) || LECTURE_SLUG_RE.test(catName)) {
    return 'spoken_lecture';
  }
  if (SACRED_TITLE_RE.test(title) || SACRED_TITLE_RE.test(album)) {
    return 'sacred_recitation';
  }
  if (LECTURE_TITLE_RE.test(title) || LECTURE_TITLE_RE.test(album)) {
    return 'spoken_lecture';
  }
  return 'sacred_recitation';
}

type SpeedListener = (speeds: SpeedMemoryMap) => void;

export class PlaybackSpeedMemory {
  private speeds: SpeedMemoryMap = { ...DEFAULT_SPEEDS };
  private listeners = new Set<SpeedListener>();
  private hydrated = false;

  constructor() {
    this.hydrate();
  }

  public hydrate(): SpeedMemoryMap {
    if (typeof window === 'undefined' || !window.localStorage) {
      this.hydrated = true;
      return { ...this.speeds };
    }
    try {
      const raw = window.localStorage.getItem(SPEED_MEMORY_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<SpeedMemoryMap>;
        this.speeds = {
          sacred_recitation: clampSpeed(Number(parsed?.sacred_recitation ?? 1.0)),
          spoken_lecture: clampSpeed(Number(parsed?.spoken_lecture ?? 1.0)),
        };
      }
    } catch {
      this.speeds = { ...DEFAULT_SPEEDS };
    }
    this.hydrated = true;
    return { ...this.speeds };
  }

  private persist() {
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        window.localStorage.setItem(SPEED_MEMORY_STORAGE_KEY, JSON.stringify(this.speeds));
      } catch {
        // ignore quota errors
      }
    }
    const snap = { ...this.speeds };
    this.listeners.forEach((fn) => fn(snap));
  }

  public getAll(): SpeedMemoryMap {
    if (!this.hydrated) this.hydrate();
    return { ...this.speeds };
  }

  public getSpeedForBucket(bucket: SpeedBucket): number {
    if (!this.hydrated) this.hydrate();
    return clampSpeed(this.speeds[bucket]);
  }

  public getSpeedForTrack(track: TrackSpeedDescriptor | null | undefined): number {
    if (!track || track.is_live_stream) return 1.0;
    const bucket = classifySpeedBucket(track);
    return this.getSpeedForBucket(bucket);
  }

  public setSpeedForTrack(track: TrackSpeedDescriptor | null | undefined, rate: number): number {
    if (!track || track.is_live_stream) return 1.0;
    const bucket = classifySpeedBucket(track);
    const clamped = clampSpeed(rate);
    this.speeds = {
      ...this.speeds,
      [bucket]: clamped,
    };
    this.persist();
    return clamped;
  }

  public applyRemoteSpeeds(remote: Partial<SpeedMemoryMap> | null | undefined): SpeedMemoryMap {
    if (!remote || typeof remote !== 'object') return this.getAll();
    const next: SpeedMemoryMap = {
      sacred_recitation:
        typeof remote.sacred_recitation === 'number'
          ? clampSpeed(remote.sacred_recitation)
          : this.speeds.sacred_recitation,
      spoken_lecture:
        typeof remote.spoken_lecture === 'number'
          ? clampSpeed(remote.spoken_lecture)
          : this.speeds.spoken_lecture,
    };
    this.speeds = next;
    this.persist();
    return { ...next };
  }

  public reset() {
    this.speeds = { ...DEFAULT_SPEEDS };
    this.persist();
  }

  public subscribe(listener: SpeedListener): () => void {
    this.listeners.add(listener);
    listener(this.getAll());
    return () => {
      this.listeners.delete(listener);
    };
  }
}

export const playbackSpeedMemory = new PlaybackSpeedMemory();
