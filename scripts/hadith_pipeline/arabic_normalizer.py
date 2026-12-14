#!/usr/bin/env python3
"""
Taffarus Phase 2 — Shared Arabic & Transliteration Normalization
(`scripts/hadith_pipeline/arabic_normalizer.py`)

Maintains three distinct representations without ever mutating original texts:
  1. Display text (untouched UTF-8 NFC Arabic/Uthmani)
  2. Search-normalized text (`normalize_arabic_search`): strips diacritics, tatweel,
     Quranic annotation marks, unifies alef/ya/ta-marbuta/kaf/hamza variants,
     converts Arabic-Indic & Eastern-Arabic numerals, and normalizes whitespace.
  3. Deduplication text (`normalize_arabic_dedup`): strips opening prophetic
     attribution boilerplate so identical Matns cluster accurately.

Synchronized with `normalizeArabicSearch` in `src/utils/islamicTextNormalize.ts`
and `src/worker/tadabbur/searchUtils.ts`.
"""

from __future__ import annotations

import re
import unicodedata
from typing import Dict, List, Set, Tuple

# Base character unification map (matches PostgreSQL/TypeScript normalizers)
CHAR_NORM_MAP: Dict[str, str] = {
    "أ": "ا",
    "إ": "ا",
    "آ": "ا",
    "ٱ": "ا",
    "ى": "ي",
    "ی": "ي",
    "ئ": "ي",
    "ؤ": "و",
    "ة": "ه",
    "ہ": "ه",
    "ھ": "ه",
    "ۀ": "ه",
    "ک": "ك",
    # Arabic-Indic digits
    "٠": "0",
    "١": "1",
    "٢": "2",
    "٣": "3",
    "٤": "4",
    "٥": "5",
    "٦": "6",
    "٧": "7",
    "٨": "8",
    "٩": "9",
    # Extended Arabic-Indic / Urdu-Persian digits
    "۰": "0",
    "۱": "1",
    "۲": "2",
    "۳": "3",
    "۴": "4",
    "۵": "5",
    "۶": "6",
    "۷": "7",
    "۸": "8",
    "۹": "9",
}

STRIP_CODEPOINTS: Set[int] = (
    set(range(0x0610, 0x061B))   # Honorifics / small signs
    | set(range(0x064B, 0x0660)) # Harakat, tanween, shadda, sukun, madda, hamza above/below
    | {0x0670, 0x0640}           # Dagger alef (superscript alef), tatweel
    | set(range(0x06D6, 0x06EE)) # Quranic annotation / waqf marks
    | set(range(0x200C, 0x2010)) # Zero-width joiner/non-joiner & bidi marks
)

PUNCT_TO_SPACE: Set[str] = set("«»\"'’`ʻʼ()[]{}،؛:,.!؟?-–—_/\\|*<>~")

PROPHET_NOUN_NORM = r"(?:رسول\s+الله|نبي\s+الله|النبي|اب[او]\s+القاسم)"
HONORIFIC_NORM = r"(?:\s+صلي\s+الله\s+عليه\s+وسلم|\s+عليه\s+السلام)?"

MATN_BOILERPLATE_RE = re.compile(
    rf"^\s*(?:(?:عن|ان|انه|انها|قال|قالت|يقول|تقول|سمعت)\s+)*"
    rf"(?:{PROPHET_NOUN_NORM}{HONORIFIC_NORM}\s*)"
    rf"(?:(?:انه|انها)?\s*(?:قال|قالت|يقول)\s+)*"
)


def normalize_with_map(raw: str) -> Tuple[str, List[int]]:
    """
    Normalizes Arabic text while returning a 1-to-1 character index map back
    to the exact base-character offset in `raw`. Every slice `raw[map[i]:]`
    preserves full original diacritics without detaching combining marks.
    """
    if not raw:
        return "", []

    norm_chars: List[str] = []
    norm_to_raw: List[int] = []

    for idx, ch in enumerate(raw):
        cp = ord(ch)
        if cp in STRIP_CODEPOINTS:
            continue
        if ch == "\uFDFA":  # ﷺ ligature
            expansion = " صلي الله عليه وسلم "
            norm_chars.append(expansion)
            norm_to_raw.extend([idx] * len(expansion))
            continue
        if ch in PUNCT_TO_SPACE or ch.isspace():
            norm_chars.append(" ")
            norm_to_raw.append(idx)
            continue
        norm_chars.append(CHAR_NORM_MAP.get(ch, ch))
        norm_to_raw.append(idx)

    return "".join(norm_chars), norm_to_raw


def normalize_arabic_search(raw: str | None) -> str:
    """
    Produces clean, diacritic-stripped, character-unified Arabic/multilingual search text.
    Never modifies the caller's original display string.
    """
    if not raw:
        return ""
    nfc = unicodedata.normalize("NFC", str(raw))
    norm_raw, _ = normalize_with_map(nfc)
    # Collapse repeated spaces and trim
    collapsed = re.sub(r"\s+", " ", norm_raw).strip()
    return collapsed


def normalize_arabic_dedup(matn_raw: str | None) -> str:
    """
    Produces deduplication-normalized Matn text by stripping leading prophetic
    attribution boilerplate while preserving core prophetic wording.
    Falls back to `normalize_arabic_search` for ultra-short narrations.
    """
    norm = normalize_arabic_search(matn_raw)
    if not norm:
        return ""
    stripped = MATN_BOILERPLATE_RE.sub("", norm).strip()
    cleaned = re.sub(r"\s+", " ", stripped).strip()
    return cleaned if len(cleaned.split()) >= 2 else norm
