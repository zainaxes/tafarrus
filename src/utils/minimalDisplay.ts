import type React from 'react';
import { cleanRecordingDisplay, displayBookTitle } from '../../shared/catalogPresentation.js';

/**
 * Strict single-line ellipsis style for web components.
 * Ensures titles and profile names never wrap onto 2+ lines.
 */
export const ONE_LINE_STYLE: React.CSSProperties = {
  display: 'block',
  whiteSpace: 'nowrap',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  maxWidth: '100%',
};

const HONORIFIC_SINGLE_RE =
  /^(?:hazrat|allama|maulana|molana|mufti|hafiz|qari|qaari|syed|sayyid|sayed|peer|pir|dr\.?|prof\.?|imam|haji|al-?haj|shaykh|sheikh|shaikh|ustad|ustadh)\s+/i;

function cleanTrailingPunct(text: string): string {
  return text
    .replace(/(\.{2,}|…+)\s*$/g, '')
    .replace(/^[\s\-–—·•|:,._/\\]+|[\s\-–—·•|:,._/\\]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function truncateWordBoundary(text: string, maxLen: number): string {
  const clean = cleanTrailingPunct(text);
  if (clean.length <= maxLen) return clean;
  const cut = clean.slice(0, maxLen).trimEnd();
  const lastSpace = cut.lastIndexOf(' ');
  const out = lastSpace >= Math.floor(maxLen * 0.52) ? cut.slice(0, lastSpace) : cut;
  return cleanTrailingPunct(out);
}

/**
 * Formats a concise, single-line title for tracks, cards, rows, and player bars.
 * Strips noisy archive delimiters (`·`, `|`, `—`, ` - `), redundant scholar names,
 * trailing `...` baked into source titles, dates, and spammy buzzwords while preserving
 * authentic topic text and RTL Arabic/Urdu titles.
 */
export function formatMinimalTitle(
  rawTitle?: string | null,
  reciterName?: string | null,
  maxLen = 44
): string {
  const { title } = cleanRecordingDisplay(rawTitle, reciterName);
  return truncateWordBoundary(title, maxLen) || 'Untitled';
}

/**
 * Formats a concise, single-line book title.
 */
export function formatMinimalBookTitle(rawTitle?: string | null, maxLen = 40): string {
  const cleaned = displayBookTitle(rawTitle || '')
    .replace(/(\.{2,}|…+)\s*$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return 'Book';
  return truncateWordBoundary(cleaned, maxLen);
}

/**
 * Formats a concise, single-line profile/scholar/reciter name.
 * Strips noisy stacked prefixes/suffixes (e.g. " — BAYANS", "Official") and trims
 * stacked honorifics only when the full name exceeds `maxLen`.
 */
export function formatMinimalProfileName(rawName?: string | null, maxLen = 26): string {
  let clean = String(rawName || '')
    .replace(/\s*(?:—|–|\||·)\s*(?:BAYANS?|NAATS?|QURAN|OFFICIAL|CHANNEL|AUDIO|VIDEO|MEDIA|LIBRARY|BOOKS?).*$/i, '')
    .replace(/\b(?:official(?:\s+channel|\s+page)?|verified)\b/gi, '')
    .replace(/(\.{2,}|…+)\s*$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!clean) return '';

  // Remove duplicate leading title stacking like "Peer Muhammad ... " if overly long
  while (clean.length > maxLen && HONORIFIC_SINGLE_RE.test(clean)) {
    const next = clean.replace(HONORIFIC_SINGLE_RE, '').trim();
    if (next.length < 4) break;
    clean = next;
  }

  // If still long, drop middle "Muhammad " filler when 3+ words remain
  if (clean.length > maxLen) {
    const withoutMidMuh = clean.replace(/^(?!Muhammad\b)(.+?)\s+(?:Muhammad|Mohammad)\s+(.+)$/i, '$1 $2').trim();
    if (withoutMidMuh.length >= 6) {
      clean = withoutMidMuh;
    }
  }

  return clean;
}
