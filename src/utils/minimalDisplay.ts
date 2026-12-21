import type React from 'react';
import { displayBookTitle, displayRecordingTitle } from '../../shared/catalogPresentation.js';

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

const HONORIFIC_PREFIX_RE =
  /^(?:(?:hazrat|allama|maulana|molana|mufti|hafiz|qari|qaari|syed|sayyid|sayed|peer|pir|dr\.?|prof\.?|imam|haji|al-?haj|shaykh|sheikh|shaikh|ustad|ustadh|sana\s*khwan|abul?\s*bayan)\s+)+/i;

const HONORIFIC_SINGLE_RE =
  /^(?:hazrat|allama|maulana|molana|mufti|hafiz|qari|qaari|syed|sayyid|sayed|peer|pir|dr\.?|prof\.?|imam|haji|al-?haj|shaykh|sheikh|shaikh|ustad|ustadh)\s+/i;

const GENERIC_SEGMENTS_RE =
  /^(?:complete\s+bayan|full\s+bayan|new\s+bayan|special\s+bayan|short\s+bayan|latest\s+bayan|islamic\s+bayan|emotional\s+bayan|heart\s+touching\s+bayan|bayan|bayans|naat|naats|naat\s+sharif|kalam|emotional\s+kalam|hamd|manqabat|tilawat|quran|audio|video|official\s+audio|official\s+video|full\s+hd|4k\s+hd|hd|special|new|latest|part\s*\d+|ep(?:isode)?\s*\d+|vol(?:ume)?\s*\d+|\d{1,2}[\s/\-.]\d{1,2}[\s/\-.]\d{2,4}|\d{4})$/i;

const FILLER_PHRASE_RE =
  /\b(?:complete\s+bayan|full\s+bayan|new\s+bayan|latest\s+bayan|special\s+bayan|short\s+bayan|emotional\s+bayan|emotional\s+kalam|emotional\s+clip|heart\s+touching(?:\s+bayan|\s+naat|\s+kalam)?|very\s+emotional|emotional|must\s+listen|must\s+watch|islamic\s+bayan|whatsapp\s+status|islamic\s+status|status\s+video|official\s+(?:video|audio|hd|release)|full\s+hd|4k\s+hd|hd\s+audio|audio\s+only|new\s+naat\s+20\d\d|new\s+kalam\s+20\d\d|new\s+20\d\d|20[12]\d)\b/gi;

const BY_CREDIT_RE = /\s*\bby\s+(?:dr\.?|maulana|molana|allama|mufti|hafiz|qari|peer|pir|haji|syed|imam|shaykh|sheikh)?[\s.]*[a-z0-9._\-\s]{0,40}$/i;

const DATE_STAMP_RE = /\b\d{1,2}[\s/\-.]\d{1,2}[\s/\-.]\d{2,4}\b/g;

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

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

function stripReciterOverlap(text: string, reciterName?: string | null): string {
  let out = text;
  if (!reciterName) return out;
  const cleanReciter = cleanTrailingPunct(reciterName);
  if (cleanReciter.length < 3) return out;

  out = out.replace(new RegExp(`(?:\\bby\\s+)?${escapeRegExp(cleanReciter)}`, 'gi'), ' ');
  const coreReciter = cleanReciter.replace(HONORIFIC_PREFIX_RE, '').trim();
  if (coreReciter.length >= 5) {
    out = out.replace(new RegExp(`(?:\\bby\\s+)?${escapeRegExp(coreReciter)}`, 'gi'), ' ');
  }
  const tokens = coreReciter
    .replace(/\./g, '')
    .split(/\s+/)
    .filter((t) => t.length >= 3 && !/^muhammad$|^mohammad$|^ali$|^ahmad$|^ahmed$|^hussain$|^raza$/i.test(t));
  if (tokens.length >= 2) {
    const loose = tokens.map(escapeRegExp).join('[\\s.]+');
    out = out.replace(new RegExp(`(?:\\bby\\s+)?${loose}`, 'gi'), ' ');
  }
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
  const base = displayRecordingTitle(rawTitle || '')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/#\S+/g, ' ')
    .replace(/\[[^\]]{1,48}\]/g, ' ')
    .replace(/\((?:official|full|hd|4k|new|latest|audio|video|status|bayan|naat|20\d\d)[^)]{0,32}\)/gi, ' ')
    .replace(/(\.{2,}|…+)\s*$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!base) return 'Untitled';

  // Split common multi-part scraped titles
  const rawSegments = base
    .split(/\s*(?:[·•│¦]|\|\||\|+|\s+ll\s+|—|–|\s+-\s+)\s*/i)
    .map((s) => cleanTrailingPunct(s))
    .filter(Boolean);

  if (rawSegments.length > 1) {
    let best = '';
    let bestScore = -1000;

    for (let i = 0; i < rawSegments.length; i += 1) {
      const seg = rawSegments[i];
      if (!seg) continue;

      let candidate = stripReciterOverlap(seg, reciterName);
      candidate = candidate.replace(BY_CREDIT_RE, ' ');
      candidate = candidate.replace(DATE_STAMP_RE, ' ');
      candidate = cleanTrailingPunct(candidate);
      if (!candidate) continue;

      // Skip purely generic/filler/year segments
      if (GENERIC_SEGMENTS_RE.test(candidate)) continue;
      const core = cleanTrailingPunct(candidate.replace(FILLER_PHRASE_RE, ' '));
      if (core.length < 3) continue;

      // Strip leading/trailing filler phrases while keeping real topic readable
      const trimmedCandidate = cleanTrailingPunct(candidate.replace(FILLER_PHRASE_RE, ' '));
      const finalSeg = trimmedCandidate.length >= 6 ? trimmedCandidate : candidate;

      // Reject pure scholar-name segments even if formatted differently
      if (reciterName && finalSeg.length < 4) continue;

      let score = 100 - i * 3;
      const hadReciter = seg.length - stripReciterOverlap(seg, reciterName).length > 3;
      if (hadReciter) score -= 30;
      if (finalSeg.length >= 8 && finalSeg.length <= 42) score += 30;
      else if (finalSeg.length > 42) score -= Math.min(25, finalSeg.length - 42);
      if (/\b(?:20[12]\d|rabi\s*ul\s*awwal|ramzan|ramadan|muharram)\b/i.test(seg) && finalSeg.length < 18) {
        score -= 20;
      }

      if (score > bestScore) {
        bestScore = score;
        best = finalSeg;
      }
    }

    if (best) {
      return truncateWordBoundary(best, maxLen);
    }
  }

  let single = stripReciterOverlap(base, reciterName);
  single = single.replace(BY_CREDIT_RE, ' ');
  single = single.replace(DATE_STAMP_RE, ' ');
  const strippedSingle = cleanTrailingPunct(single.replace(FILLER_PHRASE_RE, ' '));
  const chosen = strippedSingle.length >= 5 ? strippedSingle : cleanTrailingPunct(single) || base;
  return truncateWordBoundary(chosen, maxLen);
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
