#!/usr/bin/env python3
"""
Taffarus Phase 3 — Classical Arabic Hadith Isnad/Matn Splitter & Stub Detector
(`scripts/hadith_pipeline/hadith_splitter.py`)

Zero external dependencies (Python 3.10+ stdlib + `arabic_normalizer`).
All regex matching executes on diacritic-stripped, character-unified text while
slicing the untouched original UTF-8 NFC Arabic via `normalize_with_map()`.
"""

from __future__ import annotations

import re
import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Literal, Optional, Tuple

PIPELINE_DIR = Path(__file__).resolve().parent
if str(PIPELINE_DIR) not in sys.path:
    sys.path.insert(0, str(PIPELINE_DIR))

from arabic_normalizer import (
    HONORIFIC_NORM,
    PROPHET_NOUN_NORM,
    normalize_arabic_dedup,
    normalize_arabic_search,
    normalize_with_map,
)


def word_count(text: str) -> int:
    return len(text.split())


def clean_boundary_edges(isnad_raw: str, matn_raw: str) -> Tuple[str, str]:
    isnad = isnad_raw.strip().rstrip("،؛:-–— ")
    matn = matn_raw.strip().lstrip("،؛:-–— ")
    return isnad, matn


# A. Author commentary footers (Tirmidhi, Abu Dawud, Nasa'i, Muslim, Bukhari, Ibn Majah)
TAIL_COMMENTARY_RE = re.compile(
    r"(?:^|\s)("
    r"قال\s+ابو\s+عيسي"
    r"|قال\s+ابو\s+داود"
    r"|قال\s+ابو\s+عبد\s+الرحمن"
    r"|قال\s+مسلم"
    r"|قال\s+الترمذي"
    r"|قال\s+النسائي"
    r"|قال\s+البخاري"
    r"|قال\s+ابو\s+عبد\s+الله\s+(?:البخاري|ابن\s+ماجه)"
    r")(?:\s|$)"
)

# B. Forward Isnad transmission tokens & Tahwil al-Isnad (ح)
CHAIN_TOKEN_RE = re.compile(
    r"(?:^|\s)("
    r"ح"
    r"|و?حدثن[اي](?:ه|ها)?"
    r"|و?اخبرن[اي](?:ه|ها)?"
    r"|و?انبان[اي]"
    r"|و?ثنا|و?انا|نا"
    r"|قرات\s+علي|قري\s+علي"
    r"|سمعت"
    r"|عن"
    r"|قال\s+(?:حدثن[اي]|اخبرن[اي]|انبان[اي]|سمعت)"
    r")(?:\s|$)"
)

# C. Prophetic attribution boundary cues (Tier 1)
PROPHET_BOUNDARY_RE = re.compile(
    rf"(?:^|\s)("
    rf"(?:قال|يقول|ان|انه|عن|سمعت|كان|رايت|سالت|اتي|اتيت|جاء|جاءت|نهي|امر|"
    rf"قضي|فرض|بعث|صلي|خطب|خرج|دخل|توفي|تزوج|شهدت|صحبت|سئل|لما\s+قدم)\s+{PROPHET_NOUN_NORM}{HONORIFIC_NORM}"
    rf"|(?:ان\s+رجلا|ان\s+امراه|جاء\s+رجل|جاءت\s+امراه|اتي\s+رجل|اتي\s+اعرابي|جاء\s+اعرابي|سال\s+رجل)"
    rf"(?:\s+\S+){{0,5}}\s+(?:ل?ل?نبي|الي\s+النبي|رسول\s+الله){HONORIFIC_NORM}"
    rf")(?:\s|$)"
)

# D. Companion narrative opening (Tier 2: Bukhari/Muslim stories & Mawquf)
COMPANION_OPENING_RE = re.compile(
    r"(?:^|\s)("
    r"رضي\s+الله\s+عن(?:ه|ها|هما|هم)(?:\s+تعالي)?"
    r"(?:\s+(?:انه|انها|علي\s+المنبر|في\s+حديثه))?\s+(?:قال|قالت|يقول|تقول|ان|انه|انها|كان|كانت)"
    r"|(?:انه|انها)\s+(?:قال|قالت)"
    r"|(?:قال|قالت)\s+(?:في\s+حديثه|لما|بينما|كنا|كنت|كان|رايت|خرجنا|غزونا|قدم)"
    r")(?:\s|$)"
)

# E. Stub narration patterns (Muslim, Bukhari, Sunan abbreviated chains)
STUB_PHRASE_RE = re.compile(
    r"(?:^|\s)("
    r"بهذا\s+الاسناد(?:\s+(?:مثله|بمثله|نحوه|بمعناه|نحو\s+حديث|بمثل\s+حديث))?"
    r"|بمثل\s+حديث\s+\S+"
    r"|نحو\s+حديث\s+\S+"
    r"|بمثله(?:\s+سواء)?"
    r"|مثله(?:\s+سواء)?"
    r"|نحوه(?:\s+سواء)?"
    r"|بمعناه"
    r")(?:\s|$)"
)

ZIYADAH_MARKER_RE = re.compile(
    r"(?:^|\s)("
    r"غير\s+ان(?:ه|ها|هم)?|الا\s+ان(?:ه|ها|هم)?|وزاد|زاد\s+فيه|ولم\s+يذكر|وفي\s+حديثه|الا\s+قوله"
    r")(?:\s|$)"
)


@dataclass(slots=True)
class HadithSplitResult:
    isnad_ar: str
    matn_ar: str
    matn_ar_norm: str
    matn_dedup_norm: str
    matn_word_count: int
    tail_commentary_ar: str
    is_stub_narration: bool
    stub_type: Literal["none", "pure_stub", "stub_with_ziyadah"]
    confidence: Literal["high", "medium", "low"]
    split_method: str


def _walk_isnad_end(body_norm: str) -> int:
    """
    Walks forward across transmission cues (حدثنا، أخبرنا، ح، عن، سمعت).
    Stops once a prophetic cue is reached (after the last Tahwil `ح`) or a
    narrative gap exceeding 16 words indicates Matn has started.
    """
    tokens = list(CHAIN_TOKEN_RE.finditer(body_norm))
    if not tokens:
        return 0

    last_tahwil_pos = -1
    cutoff = int(len(body_norm) * 0.80)
    for m in tokens:
        if m.group(1) == "ح" and m.start() <= cutoff:
            last_tahwil_pos = m.end()

    isnad_cursor = 0
    prev_end = 0
    max_gap_words = 16

    for m in tokens:
        tok = m.group(1)
        pos = m.start()

        if pos < last_tahwil_pos:
            isnad_cursor = m.end()
            prev_end = m.end()
            continue

        gap_text = body_norm[prev_end:pos]
        if prev_end > 0 and word_count(gap_text) > max_gap_words:
            break

        lookahead = body_norm[pos : pos + 45]
        if tok in ("عن", "سمعت") and re.match(rf"\s*{tok}\s+{PROPHET_NOUN_NORM}", lookahead):
            break

        if prev_end >= last_tahwil_pos and PROPHET_BOUNDARY_RE.search(gap_text):
            break

        isnad_cursor = m.end()
        prev_end = m.end()

    return isnad_cursor


def split_hadith(
    full_text_ar: str,
    collection_slug: str = "",
    ziyadah_stub_word_limit: int = 15,
) -> HadithSplitResult:
    """
    Splits a raw diacritized Arabic hadith into Isnad, Matn, search norm,
    deduplication Matn, author commentary tail, and stub metadata without
    modifying the original diacritics.
    """
    del collection_slug  # Reserved for future book-specific quirks
    raw = (full_text_ar or "").strip()
    if not raw:
        return HadithSplitResult("", "", "", "", 0, "", False, "none", "low", "empty")

    norm, norm_map = normalize_with_map(raw)

    # Stage 1: Extract trailing author commentary
    tail_raw = ""
    body_raw = raw
    body_norm = norm
    body_map = norm_map

    tail_search_start = max(20, int(len(norm) * 0.25))
    tail_match = TAIL_COMMENTARY_RE.search(norm, pos=tail_search_start)
    if tail_match:
        t_norm_idx = tail_match.start(1)
        t_raw_idx = norm_map[t_norm_idx]
        body_raw = raw[:t_raw_idx].rstrip()
        tail_raw = raw[t_raw_idx:].strip()
        body_norm = norm[:t_norm_idx]
        body_map = norm_map[:t_norm_idx]

    # Stage 2: Forward Isnad walk
    isnad_cursor = _walk_isnad_end(body_norm)

    # Stage 3: Stub Narration Detection (بمثله / نحوه / بهذا الإسناد)
    stub_search_start = max(0, isnad_cursor - 15)
    stub_match = STUB_PHRASE_RE.search(body_norm, pos=stub_search_start)

    if stub_match:
        prefix_after_isnad = body_norm[isnad_cursor : stub_match.start(1)]
        suffix_after_stub = body_norm[stub_match.end(1) :].strip()
        prefix_clean = normalize_arabic_dedup(prefix_after_isnad)

        if word_count(prefix_clean) <= 10:
            ziyadah = ZIYADAH_MARKER_RE.search(suffix_after_stub)
            if ziyadah:
                z_norm_idx = stub_match.end(1) + ziyadah.start(1)
                z_raw_idx = body_map[min(z_norm_idx, len(body_map) - 1)]
                isnad_out, delta_out = clean_boundary_edges(
                    body_raw[:z_raw_idx], body_raw[z_raw_idx:]
                )
                delta_words = word_count(suffix_after_stub[ziyadah.start(1) :])
                is_stub = delta_words <= ziyadah_stub_word_limit
                delta_search = normalize_arabic_search(delta_out)
                return HadithSplitResult(
                    isnad_ar=isnad_out,
                    matn_ar=delta_out,
                    matn_ar_norm=delta_search,
                    matn_dedup_norm="" if is_stub else normalize_arabic_dedup(delta_out),
                    matn_word_count=word_count(delta_search),
                    tail_commentary_ar=tail_raw,
                    is_stub_narration=is_stub,
                    stub_type="stub_with_ziyadah",
                    confidence="high",
                    split_method="stub_ziyadah",
                )

            if word_count(suffix_after_stub) <= 8:
                return HadithSplitResult(
                    isnad_ar=body_raw.strip(),
                    matn_ar="",
                    matn_ar_norm="",
                    matn_dedup_norm="",
                    matn_word_count=0,
                    tail_commentary_ar=tail_raw,
                    is_stub_narration=True,
                    stub_type="pure_stub",
                    confidence="high",
                    split_method="pure_stub",
                )

    # Stage 4: 3-Tier Isnad / Matn Boundary Resolution
    search_from = max(0, isnad_cursor - 6)
    prophet_match = PROPHET_BOUNDARY_RE.search(body_norm, pos=search_from)
    companion_match = COMPANION_OPENING_RE.search(body_norm, pos=search_from)

    split_norm_idx: Optional[int] = None
    confidence: Literal["high", "medium", "low"] = "low"
    method = "fallback_unsplit"

    # Case A: Companion narrative story begins before prophetic attribution
    if companion_match:
        comp_end = companion_match.end(1)
        words_to_prophet = (
            word_count(body_norm[comp_end : prophet_match.start(1)])
            if prophet_match and prophet_match.start(1) >= comp_end
            else 999
        )
        next_tokens = body_norm[comp_end : comp_end + 35]
        is_tx_followup = bool(
            re.match(r"\s*(?:حدثن[اي]|اخبرن[اي]|انبان[اي]|سمعت\s+(?!رسول|النبي))", next_tokens)
        )

        if not is_tx_followup and words_to_prophet > 5:
            comp_phrase = companion_match.group(1)
            if comp_phrase.endswith(("قال", "قالت", "يقول", "تقول")):
                split_norm_idx = comp_end
            else:
                m_keep = re.search(r"\b(ان|انه|انها|كان|كانت)\b", comp_phrase)
                split_norm_idx = (
                    companion_match.start(1) + m_keep.start() if m_keep else comp_end
                )
            confidence = "high"
            method = "companion_narrative_opening"

    # Case B: Direct Prophetic attribution boundary
    if split_norm_idx is None and prophet_match:
        split_norm_idx = prophet_match.start(1)
        confidence = "high"
        method = "prophetic_attribution"

    # Case C: Fallback for Mawquf / Companion quotes lacking explicit honorific
    if split_norm_idx is None and isnad_cursor > 0:
        fallback_verb = re.search(
            r"(?:^|\s)(?:قال|قالت|انه\s+قال|انها\s+قالت|كان|كانت)(?:\s|$)",
            body_norm[isnad_cursor : isnad_cursor + 120],
        )
        if fallback_verb:
            split_norm_idx = isnad_cursor + fallback_verb.end()
            confidence = "medium"
            method = "isnad_tail_verb_fallback"

    if split_norm_idx is not None and 0 < split_norm_idx < len(body_map):
        raw_split = body_map[split_norm_idx]
        isnad_out, matn_out = clean_boundary_edges(
            body_raw[:raw_split], body_raw[raw_split:]
        )
        if matn_out:
            m_search = normalize_arabic_search(matn_out)
            return HadithSplitResult(
                isnad_ar=isnad_out,
                matn_ar=matn_out,
                matn_ar_norm=m_search,
                matn_dedup_norm=normalize_arabic_dedup(matn_out),
                matn_word_count=word_count(m_search),
                tail_commentary_ar=tail_raw,
                is_stub_narration=False,
                stub_type="none",
                confidence=confidence,
                split_method=method,
            )

    body_clean = body_raw.strip()
    m_search = normalize_arabic_search(body_clean)
    return HadithSplitResult(
        isnad_ar="",
        matn_ar=body_clean,
        matn_ar_norm=m_search,
        matn_dedup_norm=normalize_arabic_dedup(body_clean),
        matn_word_count=word_count(m_search),
        tail_commentary_ar=tail_raw,
        is_stub_narration=False,
        stub_type="none",
        confidence="low",
        split_method="unsplit_matn_only",
    )
