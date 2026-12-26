/**
 * Pure, deterministic Quran word-by-word timestamp alignment helper.
 *
 * Handles real-world Quran.com v4 / QDC segment anomalies across all 114 Surahs:
 *  1. Waqf / ibtida breath-pause repetitions (e.g., 67:28 repeating words 10..12,
 *     18:2 repeating words 7..8): preserves exact chronological `cues` instead of
 *     merging duplicate positions into overlapping multi-second `[min, max]` spans.
 *  2. Inverted adjacent segment boundaries (e.g., 4:18, 6:38, 14:10, 14:26..36):
 *     repairs `end <= start` from neighboring segments instead of dropping words.
 *  3. Isolated stray tail artifacts (e.g., 67:15 `[1, 206255, 208340]` after word 14):
 *     drops single jump-back segments > 4 words behind the ayah's final word.
 *  4. Shifted segment blocks (e.g., 60:13 shifted -50.5s relative to ayah bounds):
 *     snaps the block cleanly onto `[ayahFrom, ayahTo]` when durations match.
 *  5. Stray early word-1 start (e.g., 6:93 starting -21.9s inside 6:92):
 *     clamps word 1 to `max(prevAyahEndMs, ayahFrom)`.
 *  6. Corrupted tiny ayah metadata (e.g., 14:17 duration 131ms while words span 26s):
 *     trusts the verified segment span when metadata span < 600ms.
 *  7. Missing word positions (247 across 55 Surahs in R7):
 *     interpolates strictly within the local gap `[prevKnownEndMs, nextKnownStartMs]`.
 *
 * Output keeps `words` strictly 1:1 with the displayed words (one entry per word in
 * reading order, each carrying its first contiguous non-overlapping occurrence), while
 * `cues` carries the full chronological playback sequence `[wordIdx, startMs, endMs]`.
 */

export interface RawQuranWordInput {
  position: number;
  text: string;
}

export interface AlignedQuranWord {
  w: string;
  s: number;
  e: number;
}

export type AlignedWordCue = readonly [wordIdx: number, startMs: number, endMs: number];

export interface AlignedQuranAyahResult {
  startMs: number;
  endMs: number;
  text: string;
  words: AlignedQuranWord[];
  cues: AlignedWordCue[];
  exactWordCount: number;
}

interface ParsedSeg {
  wordIdx: number;
  pos: number;
  s: number;
  e: number;
  rawOrder: number;
  invalidEnd: boolean;
}

function toStrictFinite(val: unknown): number {
  if (typeof val === 'string' && val.trim() === '') return Number.NaN;
  return Number(val);
}

export function buildAlignedQuranAyahTiming(
  qWords: readonly RawQuranWordInput[],
  rawSegments: readonly unknown[] | null | undefined,
  ayahFromRaw: number | null | undefined,
  ayahToRaw: number | null | undefined,
  prevAyahEndMs = 0
): AlignedQuranAyahResult {
  const cleanWords = qWords
    .map((w) => ({
      pos: Number(w.position),
      text: String(w.text || '').trim(),
    }))
    .filter((w) => Number.isInteger(w.pos) && w.text.length > 0);

  const posToIdx = new Map<number, number>();
  cleanWords.forEach((w, idx) => posToIdx.set(w.pos, idx));

  const wordCount = cleanWords.length;
  const fullText = cleanWords.map((w) => w.text).join(' ');

  const hasAyahBounds =
    Number.isFinite(ayahFromRaw) &&
    Number.isFinite(ayahToRaw) &&
    Number(ayahFromRaw) >= 0 &&
    Number(ayahToRaw) > Number(ayahFromRaw);

  let ayahFrom = hasAyahBounds ? Math.round(Number(ayahFromRaw)) : Math.max(0, Math.round(prevAyahEndMs));
  let ayahTo = hasAyahBounds ? Math.round(Number(ayahToRaw)) : ayahFrom + Math.max(1500, wordCount * 600);

  // Step 1: Parse valid segment tuples while preserving raw order and flagging inverted end times
  const parsed: ParsedSeg[] = [];
  if (Array.isArray(rawSegments)) {
    // Detect rare 0-indexed QDC verses (e.g. Surah 60:12 where positions are 0..37 instead of 1..38)
    let hasZeroPos = false;
    let hasMaxPos = false;
    let allInZeroBasedRange = true;
    let tupleCount = 0;
    for (let i = 0; i < rawSegments.length; i += 1) {
      const seg = rawSegments[i];
      if (!Array.isArray(seg) || seg.length < 3) continue;
      const pos = toStrictFinite(seg.length >= 4 ? seg[1] : seg[0]);
      if (!Number.isInteger(pos)) continue;
      tupleCount += 1;
      if (pos === 0) hasZeroPos = true;
      if (pos === wordCount) hasMaxPos = true;
      if (pos < 0 || pos >= wordCount) allInZeroBasedRange = false;
    }
    const posOffset =
      tupleCount > 0 && hasZeroPos && !hasMaxPos && allInZeroBasedRange && !posToIdx.has(0)
        ? 1
        : 0;

    for (let i = 0; i < rawSegments.length; i += 1) {
      const seg = rawSegments[i];
      if (!Array.isArray(seg) || seg.length < 3) continue;
      const rawPos = toStrictFinite(seg.length >= 4 ? seg[1] : seg[0]);
      const pos = Number.isInteger(rawPos) ? rawPos + posOffset : rawPos;
      const wsRaw = toStrictFinite(seg.length >= 4 ? seg[2] : seg[1]);
      const weRaw = toStrictFinite(seg.length >= 4 ? seg[3] : seg[2]);
      const wordIdx = posToIdx.get(pos);
      if (wordIdx === undefined) continue;
      if (!Number.isFinite(wsRaw) || !Number.isFinite(weRaw) || wsRaw < 0 || weRaw < 0) continue;
      const ws = Math.round(wsRaw);
      const we = Math.round(weRaw);
      parsed.push({
        wordIdx,
        pos,
        s: ws,
        e: we,
        rawOrder: i,
        invalidEnd: we <= ws,
      });
    }
  }

  // Step 2: Repair inverted/zero-length end boundaries from adjacent segments instead of dropping words
  for (let i = 0; i < parsed.length; i += 1) {
    const cur = parsed[i];
    if (!cur.invalidEnd) continue;
    const prev = i > 0 ? parsed[i - 1] : null;
    const next = i + 1 < parsed.length ? parsed[i + 1] : null;

    if (prev && next && !prev.invalidEnd && next.s > prev.e + 20 && cur.s >= next.s) {
      // Pattern e.g. 4:18 [19, .., 638793], [20, 641053, 640855], [21, 640855, 642135]
      cur.s = prev.e;
      cur.e = next.s;
    } else if (cur.e > 0 && cur.s > cur.e && cur.s - cur.e < 2500) {
      // Slightly swapped start/end timestamps
      const tmp = cur.s;
      cur.s = cur.e;
      cur.e = tmp;
    } else if (next && next.s > cur.s) {
      cur.e = next.s;
    } else if (hasAyahBounds && ayahTo > cur.s) {
      cur.e = Math.min(ayahTo, cur.s + 300);
    } else {
      cur.e = cur.s + 120;
    }
    cur.invalidEnd = false;
  }

  // Step 3: Sort stably in chronological order
  parsed.sort((a, b) => (a.s !== b.s ? a.s - b.s : a.rawOrder - b.rawOrder));

  // Step 4: Drop isolated stray tail artifact (e.g. 67:15 `[1, 206255, 208340]` after final word 14)
  if (parsed.length >= 2 && wordCount >= 6) {
    const last = parsed[parsed.length - 1];
    const prev = parsed[parsed.length - 2];
    if (prev.wordIdx === wordCount - 1 && last.wordIdx < prev.wordIdx - 4) {
      parsed.pop();
    }
  }

  // Step 5: Handle block-shifted segments (e.g. 60:13), stray early word-1 (6:93), and corrupt metadata (14:17)
  if (parsed.length > 0) {
    const segFirstS = parsed[0].s;
    const segLastE = parsed[parsed.length - 1].e;
    const segSpan = Math.max(1, segLastE - segFirstS);
    const ayahSpan = ayahTo - ayahFrom;

    if (
      hasAyahBounds &&
      ayahSpan >= 1000 &&
      (segLastE < ayahFrom - 1500 || segFirstS > ayahTo + 1500) &&
      segSpan >= ayahSpan * 0.65 &&
      segSpan <= ayahSpan * 1.35
    ) {
      const delta = ayahFrom - segFirstS;
      for (const seg of parsed) {
        seg.s = Math.max(0, seg.s + delta);
        seg.e = Math.max(seg.s + 40, seg.e + delta);
      }
    } else if (
      prevAyahEndMs > 0 &&
      segFirstS < prevAyahEndMs - 1500 &&
      ayahFrom < prevAyahEndMs - 1500
    ) {
      // Pattern e.g. Surah 60:12 where both metadata and segments start ~5.5s inside 60:11
      const delta = Math.round(prevAyahEndMs) - segFirstS;
      for (const seg of parsed) {
        seg.s = Math.max(0, seg.s + delta);
        seg.e = Math.max(seg.s + 40, seg.e + delta);
      }
      ayahFrom = Math.round(prevAyahEndMs);
      ayahTo = Math.max(ayahFrom + 250, ayahTo + delta);
    } else if (
      hasAyahBounds &&
      parsed[0].s < ayahFrom - 2000 &&
      parsed.length >= 2 &&
      parsed[1].s >= ayahFrom - 500
    ) {
      const clampStart = Math.max(Math.max(0, Math.round(prevAyahEndMs)), ayahFrom);
      parsed[0].s = clampStart;
      if (parsed[0].e <= clampStart) {
        parsed[0].e = Math.max(clampStart + 60, parsed[1].s);
      }
    }

    const updatedFirstS = parsed[0].s;
    const updatedLastE = parsed[parsed.length - 1].e;
    const updatedSpan = Math.max(1, updatedLastE - updatedFirstS);
    if (!hasAyahBounds || (ayahSpan < 600 && updatedSpan > ayahSpan * 2)) {
      ayahFrom = updatedFirstS;
      ayahTo = updatedLastE;
    }
  }

  // Step 6: Build clean, non-overlapping chronological cue list
  interface MutableCue {
    wordIdx: number;
    s: number;
    e: number;
  }
  const cues: MutableCue[] = parsed.map((p) => ({
    wordIdx: p.wordIdx,
    s: Math.max(0, p.s),
    e: Math.max(p.s + 40, p.e),
  }));

  for (let i = 1; i < cues.length; i += 1) {
    const prev = cues[i - 1];
    const curr = cues[i];
    if (curr.s < prev.s) {
      curr.s = prev.s;
      if (curr.e <= curr.s) curr.e = curr.s + 40;
    }
    if (curr.s < prev.e) {
      if (curr.s >= prev.s + 40) {
        prev.e = curr.s;
      } else {
        prev.e = prev.s + 40;
        curr.s = prev.e;
        if (curr.e <= curr.s) curr.e = curr.s + 40;
      }
    }
  }

  // Step 7: Map first chronological occurrence onto each word slot (never merge duplicates!)
  const firstCueByWordIdx = new Map<number, { s: number; e: number }>();
  for (const c of cues) {
    if (!firstCueByWordIdx.has(c.wordIdx)) {
      firstCueByWordIdx.set(c.wordIdx, { s: c.s, e: c.e });
    }
  }

  const exactWordCount = firstCueByWordIdx.size;

  // Step 8: Build strictly 1:1 `words` array; interpolate missing words within local neighbors
  const words: AlignedQuranWord[] = new Array(wordCount);
  const interpolatedCues: MutableCue[] = [];
  const effectiveAyahStart =
    cues.length > 0 ? Math.min(ayahFrom, cues[0].s) : ayahFrom;
  const effectiveAyahEnd =
    cues.length > 0 ? Math.max(ayahTo, cues[cues.length - 1].e) : Math.max(ayahFrom + 250, ayahTo);

  let wi = 0;
  while (wi < wordCount) {
    const hit = firstCueByWordIdx.get(wi);
    if (hit) {
      words[wi] = { w: cleanWords[wi].text, s: hit.s, e: hit.e };
      wi += 1;
      continue;
    }

    // Found contiguous run of missing word indices [runStart .. runEnd]
    const runStart = wi;
    while (wi < wordCount && !firstCueByWordIdx.has(wi)) {
      wi += 1;
    }
    const runEnd = wi - 1;
    const runLen = runEnd - runStart + 1;

    const prevKnown = runStart > 0 ? firstCueByWordIdx.get(runStart - 1) : null;
    const nextKnown = wi < wordCount ? firstCueByWordIdx.get(wi) : null;

    const gapStart = prevKnown ? prevKnown.e : effectiveAyahStart;
    const rawGapEnd = nextKnown ? nextKnown.s : effectiveAyahEnd;
    const gapEnd = Math.max(gapStart + runLen * 60, rawGapEnd);
    const step = (gapEnd - gapStart) / runLen;

    for (let k = 0; k < runLen; k += 1) {
      const idx = runStart + k;
      const ws = Math.round(gapStart + k * step);
      const we = Math.max(ws + 40, Math.round(gapStart + (k + 1) * step));
      words[idx] = { w: cleanWords[idx].text, s: ws, e: we };
      interpolatedCues.push({ wordIdx: idx, s: ws, e: we });
    }
  }

  // Merge interpolated missing-word cues into chronological cues (if any real cues existed)
  const finalCues: MutableCue[] =
    exactWordCount > 0 ? [...cues, ...interpolatedCues] : interpolatedCues;

  if (interpolatedCues.length > 0 && exactWordCount > 0) {
    finalCues.sort((a, b) => (a.s !== b.s ? a.s - b.s : a.wordIdx - b.wordIdx));
    for (let i = 1; i < finalCues.length; i += 1) {
      const prev = finalCues[i - 1];
      const curr = finalCues[i];
      if (curr.s < prev.e) {
        if (curr.s >= prev.s + 40) {
          prev.e = curr.s;
        } else {
          prev.e = prev.s + 40;
          curr.s = prev.e;
          if (curr.e <= curr.s) curr.e = curr.s + 40;
        }
      }
    }
  }

  const startMs =
    finalCues.length > 0 ? Math.min(effectiveAyahStart, finalCues[0].s) : effectiveAyahStart;
  const endMs =
    finalCues.length > 0
      ? Math.max(effectiveAyahEnd, finalCues[finalCues.length - 1].e)
      : Math.max(startMs + 250, effectiveAyahEnd);

  return {
    startMs,
    endMs: Math.max(startMs + 250, endMs),
    text: fullText,
    words,
    cues: finalCues.map((c) => [c.wordIdx, c.s, c.e] as const),
    exactWordCount,
  };
}
