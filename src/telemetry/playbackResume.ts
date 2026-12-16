/**
 * Taffarus Phase 3 — Cross-Device Playback Resume Sync
 *
 * Guarantees:
 *  - Instant `<10ms` local resume cache in `localStorage` (`taffarus_playback_resume_v1`).
 *  - Debounced 15s (plus immediate on pause/unload) Supabase cloud sync for signed-in users.
 *  - Auto-clears resume position (`completed = true`, `position_seconds = 0`) once playback
 *    reaches `>= 95%` of track duration.
 */

export const PLAYBACK_RESUME_STORAGE_KEY = 'taffarus_playback_resume_v1';
export const RESUME_SYNC_DEBOUNCE_MS = 15_000;
export const RESUME_COMPLETE_RATIO = 0.95;

export interface PlaybackResumeEntry {
  track_id: string;
  position_seconds: number;
  duration_seconds: number;
  completed: boolean;
  updated_at: string;
}

export interface PlaybackResumeRemoteAdapter {
  upsertResume: (userId: string, entry: PlaybackResumeEntry) => Promise<void>;
  fetchResume: (userId: string, trackId: string) => Promise<PlaybackResumeEntry | null>;
}

export interface PlaybackResumeDeps {
  storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;
  getUserId?: () => Promise<string | null>;
  remote?: PlaybackResumeRemoteAdapter | null;
  debounceMs?: number;
}

async function defaultGetUserId(): Promise<string | null> {
  try {
    const { creatorSupabase } = await import('../services/creatorService');
    const { data } = await creatorSupabase.auth.getSession();
    return data?.session?.user?.id ?? null;
  } catch {
    return null;
  }
}

function createDefaultRemoteAdapter(): PlaybackResumeRemoteAdapter {
  return {
    async upsertResume(userId, entry) {
      try {
        const { creatorSupabase } = await import('../services/creatorService');
        await creatorSupabase.from('playback_sessions').upsert(
          {
            id: `resume_${userId}_${entry.track_id}`,
            track_id: entry.track_id,
            user_id: userId,
            visitor_hash: `user_${userId}`,
            max_position_seconds: Math.round(entry.position_seconds),
            track_duration_seconds: Math.round(entry.duration_seconds),
            completed: entry.completed,
            last_heartbeat_at: entry.updated_at,
          },
          { onConflict: 'id' }
        );
      } catch {
        // Silently tolerate schema/network hiccups; localStorage stays intact
      }
    },
    async fetchResume(userId, trackId) {
      try {
        const { creatorSupabase } = await import('../services/creatorService');
        const { data } = await creatorSupabase
          .from('playback_sessions')
          .select('track_id,max_position_seconds,track_duration_seconds,completed,last_heartbeat_at')
          .eq('user_id', userId)
          .eq('track_id', trackId)
          .order('last_heartbeat_at', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (!data) return null;
        return {
          track_id: data.track_id,
          position_seconds: Number(data.max_position_seconds) || 0,
          duration_seconds: Number(data.track_duration_seconds) || 0,
          completed: Boolean(data.completed),
          updated_at: String(data.last_heartbeat_at || new Date().toISOString()),
        };
      } catch {
        return null;
      }
    },
  };
}

export class PlaybackResumeManager {
  private readonly storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;
  private readonly getUserIdFn: () => Promise<string | null>;
  private readonly remote: PlaybackResumeRemoteAdapter | null;
  private readonly debounceMs: number;

  private memoryCache = new Map<string, PlaybackResumeEntry>();
  private lastRemoteSyncAt = new Map<string, number>();

  constructor(deps: PlaybackResumeDeps = {}) {
    this.storage =
      deps.storage !== undefined
        ? deps.storage
        : typeof window !== 'undefined' && window.localStorage
        ? window.localStorage
        : null;
    this.getUserIdFn = deps.getUserId ?? defaultGetUserId;
    this.remote = deps.remote !== undefined ? deps.remote : createDefaultRemoteAdapter();
    this.debounceMs = deps.debounceMs ?? RESUME_SYNC_DEBOUNCE_MS;
    this.hydrateLocal();
  }

  private hydrateLocal(): void {
    if (!this.storage) return;
    try {
      const raw = this.storage.getItem(PLAYBACK_RESUME_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        for (const [k, v] of Object.entries(parsed)) {
          if (v && typeof v === 'object' && typeof (v as any).track_id === 'string') {
            this.memoryCache.set(k, v as PlaybackResumeEntry);
          }
        }
      }
    } catch {
      // ignore malformed cache
    }
  }

  private persistLocal(): void {
    if (!this.storage) return;
    try {
      // Keep most recent 100 resume items
      const entries = Array.from(this.memoryCache.entries())
        .sort((a, b) => Date.parse(b[1].updated_at) - Date.parse(a[1].updated_at))
        .slice(0, 100);
      this.storage.setItem(PLAYBACK_RESUME_STORAGE_KEY, JSON.stringify(Object.fromEntries(entries)));
    } catch {
      // ignore quota errors
    }
  }

  getLocalResumeSeconds(trackId: string): number {
    const entry = this.memoryCache.get(trackId);
    if (!entry || entry.completed) return 0;
    return Math.max(0, Math.floor(entry.position_seconds));
  }

  async resolveResumeSeconds(trackId: string): Promise<number> {
    const localEntry = this.memoryCache.get(trackId) ?? null;
    const userId = await this.getUserIdFn().catch(() => null);

    if (userId && this.remote) {
      const remoteEntry = await this.remote.fetchResume(userId, trackId).catch(() => null);
      if (remoteEntry) {
        const remoteTs = Date.parse(remoteEntry.updated_at) || 0;
        const localTs = localEntry ? Date.parse(localEntry.updated_at) || 0 : 0;
        if (remoteTs >= localTs) {
          this.memoryCache.set(trackId, remoteEntry);
          this.persistLocal();
          return remoteEntry.completed ? 0 : Math.max(0, Math.floor(remoteEntry.position_seconds));
        }
      }
    }

    if (!localEntry || localEntry.completed) return 0;
    return Math.max(0, Math.floor(localEntry.position_seconds));
  }

  async saveProgress(
    trackId: string,
    positionSeconds: number,
    durationSeconds: number,
    opts: { immediate?: boolean } = {}
  ): Promise<PlaybackResumeEntry | null> {
    const cleanId = String(trackId || '').trim();
    if (!cleanId || !Number.isFinite(durationSeconds) || durationSeconds <= 0) return null;

    const clampedPos = Math.max(0, Math.min(durationSeconds, Math.floor(positionSeconds)));
    const completed = clampedPos >= durationSeconds * RESUME_COMPLETE_RATIO;
    const entry: PlaybackResumeEntry = {
      track_id: cleanId,
      position_seconds: completed ? 0 : clampedPos,
      duration_seconds: Math.round(durationSeconds),
      completed,
      updated_at: new Date().toISOString(),
    };

    this.memoryCache.set(cleanId, entry);
    this.persistLocal();

    if (!this.remote) return entry;
    const now = Date.now();
    const lastSync = this.lastRemoteSyncAt.get(cleanId) ?? 0;
    if (!opts.immediate && !completed && now - lastSync < this.debounceMs) {
      return entry;
    }

    const userId = await this.getUserIdFn().catch(() => null);
    if (!userId) return entry;

    this.lastRemoteSyncAt.set(cleanId, now);
    await this.remote.upsertResume(userId, entry).catch(() => {});
    return entry;
  }
}

export const playbackResume = new PlaybackResumeManager();
