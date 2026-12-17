import { Platform } from 'react-native';
import { Book, CustomPlaylist, LiveStream, Reciter, Release, Track } from '../types/catalog';
import { creatorSupabase } from './creatorService';
import { getActorId } from './exploreAndPlaylistService';
import { cleanTrackTitle } from './artworkResolver';
import { getApiOrigin } from '../platform/detect';
import {
  classifyFetchError,
  classifyHttpStatus,
  fetchOk,
  FetchResult,
  safeParseJsonArray,
  safeReadStorageItem,
} from '../types/fetchResult';

const API_BASE = getApiOrigin();

export type CollectionBucket =
  | 'liked_track'
  | 'saved_album'
  | 'saved_book'
  | 'saved_mix'
  | 'save_for_later';

export type CollectionEntityType = 'track' | 'release' | 'book' | 'mix' | 'radio' | 'clip';

export interface ListenerProfile {
  actor_id: string;
  user_id?: string | null;
  handle: string;
  display_name: string;
  bio: string;
  avatar_url?: string | null;
  is_public: boolean;
  is_owner?: boolean;
  follower_count?: number;
  is_following?: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface LocalSavedEntry {
  bucket: CollectionBucket;
  entity_type: CollectionEntityType;
  entity_id: string;
  metadata?: Record<string, any>;
  saved_at: string;
}

export interface SavedForLaterItem {
  entity_type: CollectionEntityType;
  entity_id: string;
  metadata: Record<string, any>;
  saved_at: string;
  entity?: Track | Release | Book | null;
}

const LS_COLLECTION_KEY = 'lawaih_collection_items_v1';
const LS_FOLLOWS_KEY = 'lawaih_profile_follows_v1';

export function makeCollectionKey(
  bucket: CollectionBucket,
  entityType: CollectionEntityType,
  entityId: string
): string {
  return `${bucket}:${entityType}:${entityId}`;
}

export function loadLocalCollectionEntries(): LocalSavedEntry[] {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return [];
  const raw = safeReadStorageItem(() => window.localStorage.getItem(LS_COLLECTION_KEY));
  return safeParseJsonArray<LocalSavedEntry>(raw);
}

function saveLocalCollectionEntries(entries: LocalSavedEntry[]) {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LS_COLLECTION_KEY, JSON.stringify(entries.slice(0, 500)));
  } catch {
    // ignore quota
  }
}

export function loadLocalCollectionKeys(): Set<string> {
  return new Set(
    loadLocalCollectionEntries().map((e) =>
      makeCollectionKey(e.bucket, e.entity_type, e.entity_id)
    )
  );
}

async function profileToken(): Promise<string | undefined> {
  const { data } = await creatorSupabase.auth.getSession();
  return data.session?.access_token;
}

function loadLocalFollows(): { users: string[]; creators: string[] } {
  if (Platform.OS !== 'web' || typeof window === 'undefined') {
    return { users: [], creators: [] };
  }
  try {
    const raw = window.localStorage.getItem(LS_FOLLOWS_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return {
      users: Array.isArray(parsed?.users) ? parsed.users : [],
      creators: Array.isArray(parsed?.creators) ? parsed.creators : [],
    };
  } catch {
    return { users: [], creators: [] };
  }
}

function saveLocalFollows(data: { users: string[]; creators: string[] }) {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LS_FOLLOWS_KEY, JSON.stringify(data));
  } catch {
    // ignore
  }
}

export async function toggleCollectionItem(
  bucket: CollectionBucket,
  entityType: CollectionEntityType,
  entityId: string,
  metadata?: Record<string, any>
): Promise<{ saved: boolean }> {
  const entries = loadLocalCollectionEntries();
  const idx = entries.findIndex(
    (e) => e.bucket === bucket && e.entity_type === entityType && e.entity_id === entityId
  );
  const optimisticSaved = idx < 0;
  if (idx >= 0) {
    entries.splice(idx, 1);
  } else {
    entries.unshift({
      bucket,
      entity_type: entityType,
      entity_id: entityId,
      metadata: metadata || {},
      saved_at: new Date().toISOString(),
    });
  }
  saveLocalCollectionEntries(entries);

  try {
    const actorId = getActorId();
    const res = await fetch(`${API_BASE}/api/collection/toggle`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Lawaih-Actor': actorId },
      body: JSON.stringify({
        actor_id: actorId,
        bucket,
        entity_type: entityType,
        entity_id: entityId,
        metadata: metadata || {},
      }),
    });
    if (res.ok) {
      const data = await res.json();
      return { saved: Boolean(data?.saved) };
    }
  } catch {
    // offline optimistic local cache preserved
  }

  return { saved: optimisticSaved };
}

export interface CollectionMixesPayload {
  mixes: Array<{ id: string; title: string; subtitle: string; cover_url?: string | null; metadata?: any }>;
  radios: LiveStream[];
  featuredRadios: Array<LiveStream & { saved?: boolean }>;
}

export async function fetchCollectionMixes(): Promise<FetchResult<CollectionMixesPayload>> {
  try {
    const actorId = getActorId();
    const res = await fetch(
      `${API_BASE}/api/collection/mixes?actor_id=${encodeURIComponent(actorId)}`,
      { headers: { 'X-Lawaih-Actor': actorId } }
    );
    if (!res.ok) {
      return classifyHttpStatus(res.status, 'Could not load your mixes and radio stations.');
    }
    const data = await res.json();
    return fetchOk({
      mixes: Array.isArray(data?.mixes) ? data.mixes : [],
      radios: Array.isArray(data?.radios) ? data.radios : [],
      featuredRadios: Array.isArray(data?.featured_radios) ? data.featured_radios : [],
    });
  } catch (err) {
    return classifyFetchError(err);
  }
}

export async function fetchCollectionPlaylists(
  sort: 'recents' | 'az' = 'recents'
): Promise<FetchResult<Array<CustomPlaylist & { track_count?: number; cover_url?: string | null }>>> {
  try {
    const actorId = getActorId();
    const res = await fetch(
      `${API_BASE}/api/collection/playlists?actor_id=${encodeURIComponent(actorId)}&sort=${sort}`,
      { headers: { 'X-Lawaih-Actor': actorId } }
    );
    if (!res.ok) {
      return classifyHttpStatus(res.status, 'Could not load your playlists.');
    }
    const data = await res.json();
    const playlists = Array.isArray(data?.playlists)
      ? data.playlists.map((p: any) => ({
          id: p.id,
          name: p.title || p.name || 'Playlist',
          description: p.description || '',
          visibility: p.visibility || 'private',
          trackIds: [],
          track_count: Number(p.track_count) || 0,
          cover_url: p.cover_url || null,
          createdAt: p.created_at ? Date.parse(p.created_at) : Date.now(),
        }))
      : [];
    return fetchOk(playlists);
  } catch (err) {
    return classifyFetchError(err);
  }
}

export async function fetchCollectionAlbums(): Promise<FetchResult<Release[]>> {
  try {
    const actorId = getActorId();
    const res = await fetch(
      `${API_BASE}/api/collection/albums?actor_id=${encodeURIComponent(actorId)}`,
      { headers: { 'X-Lawaih-Actor': actorId } }
    );
    if (!res.ok) {
      return classifyHttpStatus(res.status, 'Could not load your saved albums.');
    }
    const data = await res.json();
    return fetchOk(Array.isArray(data?.albums) ? data.albums : []);
  } catch (err) {
    return classifyFetchError(err);
  }
}

export async function fetchCollectionTracks(): Promise<FetchResult<Track[]>> {
  try {
    const actorId = getActorId();
    const res = await fetch(
      `${API_BASE}/api/collection/tracks?actor_id=${encodeURIComponent(actorId)}`,
      { headers: { 'X-Lawaih-Actor': actorId } }
    );
    if (!res.ok) {
      return classifyHttpStatus(res.status, 'Could not load your saved tracks.');
    }
    const data = await res.json();
    const tracks = Array.isArray(data?.tracks)
      ? data.tracks.map((t: Track) => ({
          ...t,
          title: cleanTrackTitle(t.title, 'Untitled Recitation'),
          album_or_collection: t.album_or_collection
            ? cleanTrackTitle(t.album_or_collection, '')
            : t.album_or_collection,
        }))
      : [];
    return fetchOk(tracks);
  } catch (err) {
    return classifyFetchError(err);
  }
}

export async function fetchCollectionBooks(): Promise<FetchResult<Book[]>> {
  try {
    const actorId = getActorId();
    const res = await fetch(
      `${API_BASE}/api/collection/books?actor_id=${encodeURIComponent(actorId)}`,
      { headers: { 'X-Lawaih-Actor': actorId } }
    );
    if (!res.ok) {
      return classifyHttpStatus(res.status, 'Could not load your saved books.');
    }
    const data = await res.json();
    return fetchOk(Array.isArray(data?.books) ? data.books : []);
  } catch (err) {
    return classifyFetchError(err);
  }
}

export interface CollectionProfilesPayload {
  profiles: ListenerProfile[];
  discoverProfiles: ListenerProfile[];
  creators: Reciter[];
  followedIds: string[];
}

export async function fetchCollectionProfiles(
  tab: 'users' | 'creators'
): Promise<FetchResult<CollectionProfilesPayload>> {
  try {
    const actorId = getActorId();
    const res = await fetch(
      `${API_BASE}/api/collection/profiles?actor_id=${encodeURIComponent(actorId)}&tab=${tab}`,
      { headers: { 'X-Lawaih-Actor': actorId } }
    );
    if (!res.ok) {
      return classifyHttpStatus(res.status, 'Could not load community profiles.');
    }
    const data = await res.json();
    return fetchOk({
      profiles: Array.isArray(data?.profiles) ? data.profiles : [],
      discoverProfiles: Array.isArray(data?.discover_profiles) ? data.discover_profiles : [],
      creators: Array.isArray(data?.creators) ? data.creators : [],
      followedIds: Array.isArray(data?.followed_ids) ? data.followed_ids : [],
    });
  } catch (err) {
    return classifyFetchError(err);
  }
}

export async function fetchCollectionSaved(): Promise<FetchResult<SavedForLaterItem[]>> {
  try {
    const actorId = getActorId();
    const res = await fetch(
      `${API_BASE}/api/collection/saved?actor_id=${encodeURIComponent(actorId)}`,
      { headers: { 'X-Lawaih-Actor': actorId } }
    );
    if (!res.ok) {
      return classifyHttpStatus(res.status, 'Could not load your saved items.');
    }
    const data = await res.json();
    return fetchOk(Array.isArray(data?.items) ? data.items : []);
  } catch (err) {
    return classifyFetchError(err);
  }
}

export async function fetchMyProfile(): Promise<ListenerProfile | null> {
  const token = await profileToken();
  if (!token) return null;
  const res = await fetch(`${API_BASE}/api/profiles/me`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error('Could not load your profile.');
  return (await res.json()).profile ?? null;
}

export async function upsertMyProfile(payload: {
  handle: string;
  display_name: string;
  bio?: string;
  avatar_url?: string | null;
  is_public?: boolean;
}): Promise<{ ok: boolean; profile?: ListenerProfile; error?: string }> {
  try {
    const token = await profileToken();
    if (!token) return { ok: false, error: 'Sign in to manage your profile.' };
    const res = await fetch(`${API_BASE}/api/profiles/me`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (res.ok && data?.profile) return { ok: true, profile: data.profile };
    return { ok: false, error: data?.error || 'Could not save profile' };
  } catch {
    return { ok: false, error: 'Could not confirm your changes. Check your connection and try again.' };
  }
}

export async function fetchPublicProfileByHandle(handle: string): Promise<{
  unavailable?: boolean;
  profile: ListenerProfile | null;
  playlists: Array<{
    id: string;
    title: string;
    description?: string;
    cover_url?: string | null;
    created_at?: string;
  }>;
}> {
  try {
    const token = await profileToken();
    const actorId = getActorId();
    const clean = handle.replace(/^@+/, '').toLowerCase();
    const res = await fetch(
      `${API_BASE}/api/profiles/${encodeURIComponent(clean)}?actor_id=${encodeURIComponent(actorId)}`,
      { headers: { 'X-Lawaih-Actor': actorId, ...(token ? { Authorization: `Bearer ${token}` } : {}) } }
    );
    if (res.ok) {
      const data = await res.json();
      return {
        profile: data?.profile || null,
        playlists: Array.isArray(data?.playlists) ? data.playlists : [],
      };
    }
    if (res.status === 404 || res.status === 403) return { profile: null, playlists: [] };
  } catch {
    // Network failures do not establish visibility. Offer a retry.
  }
  return { profile: null, playlists: [], unavailable: true };
}

export async function toggleProfileFollow(
  targetType: 'user_profile' | 'creator',
  targetId: string
): Promise<{ following: boolean }> {
  const actorId = getActorId();
  const local = loadLocalFollows();
  const list = targetType === 'creator' ? local.creators : local.users;
  const idx = list.indexOf(targetId);
  const optimistic = idx < 0;
  if (idx >= 0) list.splice(idx, 1);
  else list.unshift(targetId);
  saveLocalFollows(local);

  try {
    const res = await fetch(`${API_BASE}/api/profiles/follow`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Lawaih-Actor': actorId },
      body: JSON.stringify({
        follower_actor_id: actorId,
        target_type: targetType,
        target_id: targetId,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      return { following: Boolean(data?.following) };
    }
  } catch {
    // offline optimistic kept
  }
  return { following: optimistic };
}
