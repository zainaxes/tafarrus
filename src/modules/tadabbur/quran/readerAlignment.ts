import type { AyahAudioTimingTrack, AyahRecord, WordToken } from '../types';

export interface TafseerBlock {
  editionId: string;
  surah: number;
  first: number;
  last: number;
  text: string;
  verified: boolean;
  approvedAyah?: number;
}

export function matchTafseer(blocks: TafseerBlock[], edition: string, surah: number, ayah: number) {
  const matches = blocks.filter(block =>
    block.verified && block.editionId === edition && block.surah === surah &&
    (block.approvedAyah===undefined || block.approvedAyah===ayah) &&
    Number.isInteger(block.first) && Number.isInteger(block.last) &&
    block.first > 0 && block.first <= ayah && ayah <= block.last && block.text.trim()
  );
  return matches.length === 1 ? matches[0] : null;
}

export function exactWordWindow(track: AyahAudioTimingTrack, ayah: AyahRecord, word: WordToken) {
  if (track.verse_key !== ayah.key || !track.audio_url ||
      ayah.words[word.position - 1]?.id !== word.id) return null;
  const segments = track.segments.filter(s => s.word_position === word.position);
  if (segments.length !== 1) return null;
  const [segment] = segments;
  const next = track.segments.find(s => s.word_position === word.position + 1);
  const startMs = segment.start_ms;
  const endMs = Math.min(segment.end_ms, next?.start_ms ?? segment.end_ms);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || startMs < 0 || endMs - startMs < 25)
    return null;
  return { wordPosition: word.position, wordIndex: word.position - 1, startMs, endMs };
}

export interface EditionPage {
  surah: number;
  edition: string;
  rows: Record<number, string>;
}

export function alignedText(page: EditionPage | null, edition: string, record: AyahRecord) {
  if (!page || page.surah !== record.surah || page.edition !== edition ||
      record.key !== [record.surah, record.ayah].join(':')) return '';
  return page.rows[record.ayah]?.trim() || '';
}
