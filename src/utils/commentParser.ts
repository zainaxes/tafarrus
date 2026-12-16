/**
 * Taffarus Phase 7 — Safe Plain-Text Comment & Timestamp Parser
 *
 * Strictly zero HTML injection (`dangerouslySetInnerHTML` is banned).
 * Splits plain text into literal text spans and clickable timestamp links
 * (`MM:SS` or `H:MM:SS`) that seek the audio/video player.
 */

export type CommentSegment =
  | { kind: 'text'; value: string }
  | { kind: 'timestamp'; label: string; seconds: number };

const TIMESTAMP_RE = /\b(?:(\d{1,2}):)?([0-5]?\d):([0-5]\d)\b/g;

export function parseTimestampToSeconds(label: string): number | null {
  const parts = label.split(':').map((p) => Number.parseInt(p, 10));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return null;
  if (parts.length === 2) {
    const [m, s] = parts;
    if (s >= 60) return null;
    return m * 60 + s;
  }
  if (parts.length === 3) {
    const [h, m, s] = parts;
    if (m >= 60 || s >= 60) return null;
    return h * 3600 + m * 60 + s;
  }
  return null;
}

export function parseCommentSegments(rawText: string): CommentSegment[] {
  const text = String(rawText ?? '');
  if (!text) return [];

  const segments: CommentSegment[] = [];
  let lastIndex = 0;
  TIMESTAMP_RE.lastIndex = 0;

  let match: RegExpExecArray | null;
  while ((match = TIMESTAMP_RE.exec(text)) !== null) {
    const start = match.index;
    const label = match[0];
    const seconds = parseTimestampToSeconds(label);

    if (seconds === null) continue;
    if (start > lastIndex) {
      segments.push({ kind: 'text', value: text.slice(lastIndex, start) });
    }
    segments.push({ kind: 'timestamp', label, seconds });
    lastIndex = start + label.length;
  }

  if (lastIndex < text.length) {
    segments.push({ kind: 'text', value: text.slice(lastIndex) });
  }

  return segments;
}
