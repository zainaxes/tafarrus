import { supabase } from './supabaseClient';

/**
 * Legacy `track_reactions` table is retired on Aeon/Supabase.
 * Likes persist via `engagementClient.toggleLike` -> `/api/engage/like`,
 * and clip dislike/not-interested signals batch via `feedEngine` -> `/api/clips/signals`.
 * Keeping these signatures avoids breaking callers and prevents HTTP 404 requests.
 */
export async function toggleTrackReaction(
  _trackId: string,
  _userId: string,
  _reaction: 1 | -1 | 0
): Promise<void> {
  return;
}

export async function fetchPublicLikeCount(_trackId: string): Promise<number> {
  return 0;
}

export function reportPlayEvent(payload: {
  track_id: string;
  creator_id: string;
  user_id?: string | null;
  session_id: string;
  listen_seconds: number;
  completed?: boolean;
  is_lamhat?: boolean;
}): void {
  const minSec = payload.is_lamhat ? 3 : 20;
  if (payload.listen_seconds < minSec && !payload.completed) return;

  const body = JSON.stringify({
    track_id: payload.track_id,
    creator_id: payload.creator_id,
    user_id: payload.user_id || null,
    session_id: payload.session_id,
    listen_seconds: Math.round(payload.listen_seconds),
    completed: Boolean(payload.completed),
  });

  if (typeof navigator !== 'undefined' && navigator.sendBeacon) {
    const blob = new Blob([body], { type: 'application/json' });
    navigator.sendBeacon('/api/analytics/play', blob);
    return;
  }

  fetch('/api/analytics/play', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
    keepalive: true,
  }).catch((err) => {
    console.warn('[analytics] Play beacon fallback failed:', err);
  });
}

export interface CreatorInsightsData {
  kpis: {
    total_plays: number;
    unique_listeners: number;
    total_listen_hours: number;
  };
  reactions: {
    total_likes: number;
    private_dislikes: number;
  };
  daily: Array<{ day: string; plays: number }>;
  geo: Array<{ country: string; city: string; plays: number }>;
}

export async function fetchCreatorInsights(
  creatorId: string,
  range: '7d' | '28d' | '90d' | 'all' = '28d'
): Promise<CreatorInsightsData | null> {
  const { data, error } = await supabase.rpc('get_creator_insights', {
    p_creator_id: creatorId,
    p_range: range,
  });
  if (error || !data) return null;
  return data as CreatorInsightsData;
}
