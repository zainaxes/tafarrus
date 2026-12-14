# Phase 3 — Hadith Splitting & Guarded Family Clustering

**Modules:**
- [arabic_normalizer.py](../../scripts/hadith_pipeline/arabic_normalizer.py)
- [hadith_splitter.py](../../scripts/hadith_pipeline/hadith_splitter.py)
- [cluster_hadiths.py](../../scripts/hadith_pipeline/cluster_hadiths.py)
- [test_hadith_splitter.py](../../scripts/hadith_pipeline/test_hadith_splitter.py)

---

## 4-Stage Pipeline

1. **Isnad / Matn / Commentary / Stub Splitting (`hadith_splitter.py`)**
   - Uses index-mapped normalization (`normalize_with_map`) so regexes match normalized text while slicing untouched UTF-8 NFC diacritized Arabic.
   - Extracts classical author footers (`قال أبو عيسى`, `قال أبو داود`, etc.).
   - Walks forward across transmission cues (`حدثنا`, `أخبرنا`, `ح`, `عن`, `سمعت`) with *Tahwil al-Isnad* awareness.
   - Detects `بمثله` / `نحوه` / `بهذا الإسناد` stubs while guarding against false positives when a full Matn precedes `بمثله`.
2. **Candidate Generation (`cluster_hadiths.py`)**
   - Links abbreviated stubs to their immediately preceding full narration (`stub_parent`) within `(book_slug, chapter_id)`.
   - Generates 3-word shingles over `matn_dedup_norm` and builds deterministic 128-perm MinHash + 16-band LSH candidates (`zlib.crc32`, immune to `PYTHONHASHSEED`).
   - Verifies exact Jaccard similarity (`>= 0.62` for auto clustering; `0.50..0.62` enters `hadith_similarity_edges` with `review_status = 'needs_review'`).
3. **Lead-Guarded Union-Find**
   - Processes verified edges in descending similarity order and refuses transitive merges if root leads fall below `0.45` exact Jaccard or match a `rejected_split` edge.
4. **Canonical Lead Selection & Grade Integrity**
   - Ranks members deterministically (`Sahihayn` > `Sunan`, classical grade, Matn completeness, EN+UR availability, `is_manual_lock`).
   - Preserves every individual narration's documented `classical_grade` and `classical_grader` (`sunni_grading_lock.py`).
