export interface TrackCapabilityInput {
  isLive?: boolean;
  is_live?: boolean;
  is_live_stream?: boolean;
  category?: string | { slug?: string | null } | null;
  category_slug?: string | null;
  content_type?: string | null;
  duration?: number | null;
  duration_sec?: number | null;
  streamUrl?: string | null;
  audio_320k_url?: string | null;
  audio_64k_url?: string | null;
}

export function isLiveStream(track: TrackCapabilityInput | null | undefined): boolean {
  if (!track) return false;
  if (track.isLive || track.is_live || track.is_live_stream) return true;
  const catSlug =
    typeof track.category === 'string'
      ? track.category
      : track.category?.slug || track.category_slug || '';
  if (
    catSlug === 'radios' ||
    catSlug === 'radio' ||
    catSlug === 'live' ||
    track.content_type === 'radio' ||
    track.content_type === 'live'
  ) {
    return true;
  }
  const url = track.streamUrl || track.audio_320k_url || track.audio_64k_url || '';
  const dur = track.duration ?? track.duration_sec ?? 0;
  if (typeof url === 'string' && /\.m3u8(\?|$)/i.test(url) && (!dur || dur <= 0)) {
    return true;
  }
  return false;
}

export function canDownloadTrack(track: TrackCapabilityInput | null | undefined): boolean {
  return Boolean(track) && !isLiveStream(track);
}

export function getTrackTextTabLabel(
  track: (TrackCapabilityInput & { surah_number?: number | null }) | null | undefined
): 'Mushaf' | 'Lyrics' | 'Transcript' | 'Notes' {
  if (!track || isLiveStream(track)) return 'Notes';
  const catSlug = (
    typeof track.category === 'string'
      ? track.category
      : track.category?.slug || track.category_slug || ''
  ).toLowerCase();
  if (catSlug === 'quran' || catSlug === 'tilawat' || catSlug === 'recitation') {
    return 'Mushaf';
  }
  if (
    /naat|nasheed|hamd|manqabat|qawwali|poetry/.test(catSlug) ||
    track.content_type === 'naat' ||
    track.content_type === 'nasheed'
  ) {
    return 'Lyrics';
  }
  if (
    track.surah_number != null &&
    !/tafsir|bayan|dars|lecture|seerah|hadith|fiqh/.test(catSlug)
  ) {
    return 'Mushaf';
  }
  return 'Transcript';
}
