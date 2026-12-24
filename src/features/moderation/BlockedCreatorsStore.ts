/**
 * Reactive Listener-Side Creator / User Blocking Store
 *
 * Play Store UGC Compliance:
 *  - Works immediately for guest/logged-out listeners via `localStorage`
 *    (`taffarus_blocked_creators_v1`).
 *  - Bidirectionally syncs with `GET/POST/DELETE /api/v1/blocks` when signed in.
 *  - Immediately filters blocked creators from feeds, clips, and playback queues.
 */

import { useEffect, useState } from 'react';
import { getApiOrigin } from '../../platform/detect';
import { registerSessionResetHandler } from '../../utils/sessionPurge';

export const BLOCKED_CREATORS_STORAGE_KEY = 'taffarus_blocked_creators_v1';

export interface BlockedCreatorEntry {
  id: string;
  displayName: string;
  aliases: string[];
  reason?: string | null;
  createdAt: string;
}

type Listener = () => void;
type OnBlockedHook = (entry: BlockedCreatorEntry) => void;

function normalizeKey(raw: unknown): string {
  return String(raw || '').trim().toLowerCase();
}

export function resolveCreatorIdentity(item: any): { id: string; displayName: string; aliases: string[] } | null {
  if (!item || typeof item !== 'object') return null;
  const rawId =
    item.reciter_id ||
    item.reciterId ||
    item.uploader_user_id ||
    item.uploaderUserId ||
    item.creator_id ||
    item.creatorId ||
    item.reciter_slug ||
    item.reciterSlug ||
    item.author_id ||
    item.authorId ||
    item.id ||
    '';
  const id = String(rawId || '').trim();
  if (!id) return null;

  const displayName = String(
    item.reciter_name ||
      item.reciterName ||
      item.reciter ||
      item.creator_name ||
      item.creatorName ||
      item.author_name ||
      item.author ||
      item.display_name ||
      item.name ||
      'Creator'
  ).trim();

  const aliasSet = new Set<string>([id]);
  for (const candidate of [
    item.reciter_id,
    item.reciterId,
    item.reciter_slug,
    item.reciterSlug,
    item.uploader_user_id,
    item.uploaderUserId,
    item.creator_id,
    item.creatorId,
    item.slug,
  ]) {
    const clean = String(candidate || '').trim();
    if (clean) aliasSet.add(clean);
  }
  return {
    id,
    displayName: displayName || 'Creator',
    aliases: Array.from(aliasSet),
  };
}

class BlockedCreatorsStoreImpl {
  private entries: BlockedCreatorEntry[] = [];
  private blockedKeySet = new Set<string>();
  private listeners = new Set<Listener>();
  private onBlockedHooks = new Set<OnBlockedHook>();
  private accessToken: string | null = null;
  private version = 0;

  constructor() {
    this.loadFromStorage();
    registerSessionResetHandler(() => {
      this.accessToken = null;
      this.entries = [];
      this.rebuildIndex();
      this.emit();
    });
  }

  private loadFromStorage() {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return;
      const raw = window.localStorage.getItem(BLOCKED_CREATORS_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return;
      this.entries = parsed
        .filter((e) => e && typeof e.id === 'string' && e.id.trim())
        .map((e) => ({
          id: String(e.id).trim(),
          displayName: String(e.displayName || e.id).trim(),
          aliases: Array.isArray(e.aliases)
            ? Array.from(new Set(e.aliases.map((a: unknown) => String(a || '').trim()).filter(Boolean)))
            : [String(e.id).trim()],
          reason: e.reason ? String(e.reason) : null,
          createdAt: String(e.createdAt || new Date().toISOString()),
        }));
      this.rebuildIndex();
    } catch {
      this.entries = [];
      this.rebuildIndex();
    }
  }

  private persistToStorage() {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return;
      window.localStorage.setItem(BLOCKED_CREATORS_STORAGE_KEY, JSON.stringify(this.entries));
    } catch {
      // Ignore quota / privacy mode errors
    }
  }

  private rebuildIndex() {
    const next = new Set<string>();
    for (const entry of this.entries) {
      next.add(normalizeKey(entry.id));
      for (const alias of entry.aliases) {
        if (alias) next.add(normalizeKey(alias));
      }
    }
    this.blockedKeySet = next;
  }

  private emit() {
    this.version += 1;
    for (const fn of this.listeners) {
      try {
        fn();
      } catch {
        // Isolate subscriber errors
      }
    }
  }

  public subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public onBlocked(hook: OnBlockedHook): () => void {
    this.onBlockedHooks.add(hook);
    return () => {
      this.onBlockedHooks.delete(hook);
    };
  }

  public getVersion(): number {
    return this.version;
  }

  public getAll(): BlockedCreatorEntry[] {
    return this.entries.slice();
  }

  public setAccessToken(token: string | null) {
    this.accessToken = token && token.trim() ? token.trim() : null;
  }

  public isCreatorBlocked(idOrSlug: string | null | undefined, aliases?: Array<string | null | undefined>): boolean {
    if (this.blockedKeySet.size === 0) return false;
    if (idOrSlug && this.blockedKeySet.has(normalizeKey(idOrSlug))) return true;
    if (Array.isArray(aliases)) {
      for (const alias of aliases) {
        if (alias && this.blockedKeySet.has(normalizeKey(alias))) return true;
      }
    }
    return false;
  }

  public isTrackBlocked(track: any): boolean {
    if (!track || this.blockedKeySet.size === 0) return false;
    const keys = [
      track.reciter_id,
      track.reciterId,
      track.reciter_slug,
      track.reciterSlug,
      track.uploader_user_id,
      track.uploaderUserId,
      track.creator_id,
      track.creatorId,
    ];
    return keys.some((k) => k && this.blockedKeySet.has(normalizeKey(k)));
  }

  public isClipBlocked(clip: any): boolean {
    return this.isTrackBlocked(clip);
  }

  public filterTracks<T>(tracks: T[]): T[] {
    if (!Array.isArray(tracks) || this.blockedKeySet.size === 0) return tracks;
    return tracks.filter((t) => !this.isTrackBlocked(t));
  }

  public filterClips<T>(clips: T[]): T[] {
    if (!Array.isArray(clips) || this.blockedKeySet.size === 0) return clips;
    return clips.filter((c) => !this.isClipBlocked(c));
  }

  private async getToken(): Promise<string | null> {
    if (this.accessToken) return this.accessToken;
    try {
      const mod = await import('../../services/creatorService');
      const { data } = await mod.creatorSupabase.auth.getSession();
      const token = data?.session?.access_token || null;
      this.accessToken = token;
      return token;
    } catch {
      return null;
    }
  }

  private resolveApiBase(): string {
    try {
      return getApiOrigin() || '';
    } catch {
      return '';
    }
  }

  public async syncWithSession(accessToken?: string | null): Promise<void> {
    if (accessToken !== undefined) {
      this.setAccessToken(accessToken);
    }
    const token = await this.getToken();
    if (!token) return;

    const base = this.resolveApiBase();
    try {
      const res = await fetch(`${base}/api/v1/blocks`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const json = await res.json().catch(() => null);
      const remoteItems: any[] = Array.isArray(json?.data?.items) ? json.data.items : [];

      const merged = new Map<string, BlockedCreatorEntry>();
      for (const local of this.entries) {
        merged.set(normalizeKey(local.id), local);
      }

      const remoteKeySet = new Set<string>();
      for (const row of remoteItems) {
        const rid = String(row?.blocked_creator_id || '').trim();
        if (!rid) continue;
        const nKey = normalizeKey(rid);
        remoteKeySet.add(nKey);
        const existing = merged.get(nKey);
        merged.set(nKey, {
          id: rid,
          displayName: String(row?.blocked_display_name || existing?.displayName || rid).trim(),
          aliases: existing ? Array.from(new Set([rid, ...existing.aliases])) : [rid],
          reason: row?.reason || existing?.reason || null,
          createdAt: String(row?.created_at || existing?.createdAt || new Date().toISOString()),
        });
      }

      // Push any local-only guest blocks up to the server on sign-in
      const localOnly = this.entries.filter((e) => !remoteKeySet.has(normalizeKey(e.id)));
      this.entries = Array.from(merged.values()).sort(
        (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)
      );
      this.rebuildIndex();
      this.persistToStorage();
      this.emit();

      for (const item of localOnly.slice(0, 20)) {
        fetch(`${base}/api/v1/blocks`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            blocked_creator_id: item.id,
            display_name: item.displayName,
            reason: item.reason || undefined,
          }),
        }).catch(() => {});
      }
    } catch {
      // Keep local list intact offline
    }
  }

  public async blockCreator(input: {
    id: string;
    displayName?: string;
    aliases?: Array<string | null | undefined>;
    reason?: string | null;
  }): Promise<BlockedCreatorEntry | null> {
    const cleanId = String(input.id || '').trim();
    if (!cleanId) return null;
    const aliases = Array.from(
      new Set([cleanId, ...(input.aliases || []).map((a) => String(a || '').trim())].filter(Boolean))
    );
    const entry: BlockedCreatorEntry = {
      id: cleanId,
      displayName: String(input.displayName || cleanId).trim().slice(0, 160),
      aliases,
      reason: input.reason ? String(input.reason).trim().slice(0, 400) : null,
      createdAt: new Date().toISOString(),
    };

    const nKey = normalizeKey(cleanId);
    this.entries = [entry, ...this.entries.filter((e) => normalizeKey(e.id) !== nKey)];
    this.rebuildIndex();
    this.persistToStorage();
    this.emit();

    for (const hook of this.onBlockedHooks) {
      try {
        hook(entry);
      } catch {
        // Isolate hook errors
      }
    }

    const token = await this.getToken();
    if (token) {
      const base = this.resolveApiBase();
      fetch(`${base}/api/v1/blocks`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          blocked_creator_id: entry.id,
          display_name: entry.displayName,
          reason: entry.reason || undefined,
        }),
      }).catch(() => {});
    }

    return entry;
  }

  public async unblockCreator(idOrSlug: string): Promise<void> {
    const cleanId = String(idOrSlug || '').trim();
    if (!cleanId) return;
    const targetNorm = normalizeKey(cleanId);
    const removed = this.entries.filter(
      (e) =>
        normalizeKey(e.id) === targetNorm ||
        e.aliases.some((a) => normalizeKey(a) === targetNorm)
    );
    const idsToDelete = new Set<string>([cleanId, ...removed.map((r) => r.id)]);

    this.entries = this.entries.filter(
      (e) =>
        normalizeKey(e.id) !== targetNorm &&
        !e.aliases.some((a) => normalizeKey(a) === targetNorm)
    );
    this.rebuildIndex();
    this.persistToStorage();
    this.emit();

    const token = await this.getToken();
    if (token) {
      const base = this.resolveApiBase();
      for (const id of idsToDelete) {
        fetch(`${base}/api/v1/blocks/${encodeURIComponent(id)}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` },
        }).catch(() => {});
      }
    }
  }
}

export const blockedCreatorsStore = new BlockedCreatorsStoreImpl();

export function useBlockedCreators() {
  const [, setTick] = useState(() => blockedCreatorsStore.getVersion());
  useEffect(() => {
    return blockedCreatorsStore.subscribe(() => {
      setTick(blockedCreatorsStore.getVersion());
    });
  }, []);

  return {
    blockedCreators: blockedCreatorsStore.getAll(),
    isCreatorBlocked: (id?: string | null, aliases?: Array<string | null | undefined>) =>
      blockedCreatorsStore.isCreatorBlocked(id, aliases),
    isTrackBlocked: (track: any) => blockedCreatorsStore.isTrackBlocked(track),
    isClipBlocked: (clip: any) => blockedCreatorsStore.isClipBlocked(clip),
    filterTracks: <T,>(tracks: T[]) => blockedCreatorsStore.filterTracks(tracks),
    filterClips: <T,>(clips: T[]) => blockedCreatorsStore.filterClips(clips),
    blockCreator: (input: {
      id: string;
      displayName?: string;
      aliases?: Array<string | null | undefined>;
      reason?: string | null;
    }) => blockedCreatorsStore.blockCreator(input),
    unblockCreator: (idOrSlug: string) => blockedCreatorsStore.unblockCreator(idOrSlug),
  };
}
