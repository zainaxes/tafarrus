import { useSyncExternalStore } from 'react';
import { getApiOrigin } from '../../../platform/detect';
import {
  ClipFeedEngine,
  ClipFeedRequest,
  ClipFeedSnapshot,
  ClipItem,
  ClipSignalEvent,
} from './ClipFeedEngine';

function buildAuthHeaders(accessToken: string | null, userId: string | null): Record<string, string> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  if (userId) headers['X-Lawaih-User'] = userId;
  return headers;
}

export function normalizeRawClipItem(raw: Record<string, unknown>): ClipItem {
  const startSec = Math.max(0, Number(raw.start_sec ?? raw.clip_start_sec ?? 0));
  const endSec = Math.max(startSec + 1, Number(raw.end_sec ?? raw.clip_end_sec ?? startSec + 45));
  const durationMs = Math.max(
    1000,
    Number(raw.duration_ms) || Math.round((endSec - startSec) * 1000)
  );
  const trackId = String(raw.track_id ?? raw.source_id ?? '');
  const clipId = String(raw.clip_id ?? raw.id ?? `${trackId}::p1`);
  const creatorId = String(raw.creator_id ?? raw.reciter_id ?? trackId);
  const creatorName = String(raw.creator_name ?? raw.reciter_name ?? 'Taffarus Scholar');
  const creatorAvatar = (raw.creator_avatar ?? raw.reciter_avatar_url ?? null) as string | null;
  const mediaMode: 'audio' | 'video' =
    raw.media_mode === 'video' || raw.media_type === 'video' ? 'video' : 'audio';
  const mediaUrl = String(raw.media_url ?? raw.source_url ?? raw.r2_audio_url ?? raw.audio_url ?? raw.video_url ?? '');
  const category = String(raw.category ?? raw.content_type ?? raw.category_slug ?? 'audio');
  const partNumber = Math.max(1, Number(raw.part_number) || 1);
  const totalParts = Math.max(partNumber, Number(raw.total_parts) || partNumber);

  return {
    clip_id: clipId,
    clip_key: raw.clip_key ? String(raw.clip_key) : undefined,
    track_id: trackId,
    creator_id: creatorId,
    creator_name: creatorName,
    creator_avatar: creatorAvatar,
    creator_slug: (raw.creator_slug ?? raw.reciter_slug ?? null) as string | null,
    is_following: Boolean(raw.is_following),
    title: String(raw.title ?? 'Untitled'),
    category,
    part_number: partNumber,
    total_parts: totalParts,
    start_sec: startSec,
    end_sec: endSec,
    duration_ms: durationMs,
    media_url: mediaUrl,
    media_mode: mediaMode,
    backdrop_url: (raw.backdrop_url ?? raw.artwork_url ?? raw.video_poster_url ?? null) as string | null,
    backdrop_type: raw.backdrop_type === 'video' ? 'video' : 'image',
    backdrop_id: raw.backdrop_id ? String(raw.backdrop_id) : undefined,
    lyrics_url: (raw.lyrics_url ?? null) as string | null,
    has_next_part: Boolean(raw.has_next_part ?? partNumber < totalParts),
    next_part_clip_id: (raw.next_part_clip_id ?? null) as string | null,
    likes_count: Math.max(0, Number(raw.likes_count ?? raw.like_count ?? 0)),
    comments_count: Math.max(0, Number(raw.comments_count ?? 0)),
    is_liked: Boolean(raw.is_liked),
    is_saved: Boolean(raw.is_saved),
    rank_bucket: (raw.rank_bucket as ClipItem['rank_bucket']) || 'exploit',
    is_recycled: Boolean(raw.is_recycled),
    rank_score: typeof raw.rank_score === 'number' ? raw.rank_score : 0,
    track_duration_sec: Number(raw.track_duration_sec ?? raw.duration_sec ?? Math.ceil(endSec)),
    surah_number: raw.surah_number != null ? Number(raw.surah_number) : null,
    // Backward compatibility aliases
    clip_start_sec: startSec,
    clip_end_sec: endSec,
    audio_url: mediaMode === 'audio' ? mediaUrl : String(raw.audio_url ?? mediaUrl),
    r2_audio_url: mediaMode === 'audio' ? mediaUrl : String(raw.r2_audio_url ?? mediaUrl),
    video_url: mediaMode === 'video' ? mediaUrl : ((raw.video_url ?? null) as string | null),
    video_poster_url: (raw.video_poster_url ?? raw.backdrop_url ?? null) as string | null,
    artwork_url: (raw.artwork_url ?? raw.backdrop_url ?? null) as string | null,
    reciter_id: creatorId,
    reciter_name: creatorName,
    reciter_slug: (raw.reciter_slug ?? raw.creator_slug ?? null) as string | null,
    reciter_avatar_url: creatorAvatar,
    category_slug: String(raw.category_slug ?? category),
    duration_sec: Number(raw.track_duration_sec ?? raw.duration_sec ?? Math.ceil(endSec)),
    clip_source: raw.clip_source === 'native_clip' ? 'native_clip' : 'virtual_extract',
    source_track_id: trackId,
    deep_link: String(raw.deep_link ?? `https://taffarus.com/clips/${encodeURIComponent(trackId)}`),
    lyrics_slice: (raw.lyrics_slice ?? null) as ClipItem['lyrics_slice'],
  };
}

export function createDefaultClipFeedEngine(): ClipFeedEngine {
  const apiBase = getApiOrigin();

  return new ClipFeedEngine({
    fetchFeed: async (req: ClipFeedRequest): Promise<ClipItem[]> => {
      const qs = new URLSearchParams({
        tab: req.tab,
        limit: String(req.limit),
      });
      if (req.category) qs.set('category', req.category);
      if (req.contentLanguage) qs.set('content_language', req.contentLanguage);
      if (req.excludeClipIds.length > 0) qs.set('exclude_clip_ids', req.excludeClipIds.join(','));
      if (req.cooldownCreatorIds.length > 0) {
        qs.set('cooldown_creator_ids', req.cooldownCreatorIds.join(','));
      }
      if (req.followedCreatorIds && req.followedCreatorIds.length > 0) {
        qs.set('followed_creator_ids', req.followedCreatorIds.join(','));
      }
      if (req.userId) qs.set('user_id', req.userId);

      const res = await fetch(`${apiBase}/api/clips/feed?${qs.toString()}`, {
        method: 'GET',
        headers: buildAuthHeaders(req.accessToken, req.userId),
      });
      if (!res.ok) {
        throw new Error(`Clips feed HTTP ${res.status}`);
      }
      const data = await res.json();
      const rows = Array.isArray(data?.clips) ? data.clips : Array.isArray(data?.items) ? data.items : [];
      return rows.map((row: Record<string, unknown>) => normalizeRawClipItem(row));
    },

    fetchClipById: async (
      clipId: string,
      userId: string | null,
      accessToken: string | null
    ): Promise<ClipItem | null> => {
      const res = await fetch(`${apiBase}/api/clips/${encodeURIComponent(clipId)}`, {
        method: 'GET',
        headers: buildAuthHeaders(accessToken, userId),
      });
      if (!res.ok) return null;
      const data = await res.json();
      const raw = data?.clip ?? data;
      if (!raw || typeof raw !== 'object') return null;
      return normalizeRawClipItem(raw as Record<string, unknown>);
    },

    sendSignalsBatch: async (
      events: ClipSignalEvent[],
      userId: string | null,
      accessToken: string | null,
      useBeacon: boolean
    ): Promise<boolean> => {
      const url = `${apiBase}/api/clips/signals`;
      const payload = JSON.stringify({
        user_id: userId,
        events,
      });

      if (useBeacon && typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
        try {
          const beaconPayload = JSON.stringify({
            user_id: userId,
            ...(accessToken ? { access_token: accessToken } : {}),
            events,
          });
          const blob = new Blob([beaconPayload], { type: 'application/json' });
          const queued = navigator.sendBeacon(url, blob);
          if (queued) return true;
        } catch {
          // Fall through to keepalive fetch
        }
      }

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        ...buildAuthHeaders(accessToken, userId),
      };
      const res = await fetch(url, {
        method: 'POST',
        headers,
        body: payload,
        keepalive: useBeacon,
      });
      return res.ok;
    },
  });
}

export function useClipFeedEngine(engine: ClipFeedEngine): ClipFeedSnapshot {
  return useSyncExternalStore(engine.subscribe, engine.getSnapshot, engine.getSnapshot);
}
