/**
 * Pure filter ensuring raw uncleaned filenames (e.g. "Jerusalem 08 Track 8", "05yc")
 * never appear in curated Hijri occasion recommendations.
 */

const RAW_FILENAME_TRACK_RE =
  /(?:\btrack\s*[-_#]?\d+\b|^jerusalem\s+\d+\b|\b(?:cd|disc|vol|tape)\s*\d+\s*track\b|^\d{1,3}[\s_-]+(?:track|audio|file)\b|\.(?:mp3|m4a|wav|ogg)$)/i;

export function isCleanHijriOccasionTrack(track: { title?: string | null }): boolean {
  const title = (track.title || '').trim();
  if (title.length < 4) return false;
  if (RAW_FILENAME_TRACK_RE.test(title)) return false;
  if (/^[a-z0-9]{2,5}$/i.test(title)) return false;
  return true;
}
