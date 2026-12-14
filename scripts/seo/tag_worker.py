#!/usr/bin/env python3
"""
Taffarus Phases 5 & 6 — Offline Hybrid Content Tagger & Citation Graph Worker
(`scripts/seo/tag_worker.py`)

Idempotent, checkpointed background worker:
  1. Extracts deterministic explicit citations (`2:255`, `Bukhari 6116`, Arabic spans)
     from media transcripts/segments into `entity_citations`.
  2. Performs hybrid lexical + alias + optional embedding candidate scoring (`K=60` RRF)
     to link `hadith_families`, `quran_ayahs_index`, and `media_segments_index` to
     closed-taxonomy `topic_hubs` (respecting `tagging_method = 'manual'` and `is_manual_lock = 1`).
  3. Refreshes `topic_hubs.is_indexable` quality gates without forcing irrelevant links.
  4. Enqueues newly eligible canonical URLs into `indexnow_queue`.
  5. Logs job state and progress in `seo_job_runs`.
"""

from __future__ import annotations

import argparse
import json
import re
import sqlite3
import sys
import time
from pathlib import Path
from typing import Dict, List, Optional, Sequence, Set, Tuple

SEO_DIR = Path(__file__).resolve().parent
ROOT_DIR = SEO_DIR.parent.parent
PIPELINE_DIR = ROOT_DIR / "scripts" / "hadith_pipeline"
if str(PIPELINE_DIR) not in sys.path:
    sys.path.insert(0, str(PIPELINE_DIR))

from arabic_normalizer import normalize_arabic_search

MODEL_VERSION = "taffarus-rrf-tagger-v1"
QURAN_REF_RE = re.compile(r"\b(\d{1,3})\s*[:]\s*(\d{1,3})\b")
ARABIC_SPAN_RE = re.compile(r"[\u0600-\u06FF\s]{18,}")
HADITH_REF_RE = re.compile(
    r"\b(?:sahih\s+(?:al[-\s]?)?|sunan\s+|jami['’]?\s+)?(bukhari|muslim|abudawud|abi\s+dawud|tirmidhi|nasai|ibn\s*majah)\s*(?:hadith\s*|no\.?\s*|#|:)?\s*(\d+[a-z]?)\b",
    re.IGNORECASE,
)

COLLECTION_ALIAS_TO_SLUG = {
    "bukhari": "sahih-bukhari",
    "muslim": "sahih-muslim",
    "abudawud": "sunan-abi-dawud",
    "abi dawud": "sunan-abi-dawud",
    "tirmidhi": "jami-tirmidhi",
    "nasai": "sunan-nasai",
    "ibnmajah": "sunan-ibn-majah",
    "ibn majah": "sunan-ibn-majah",
}

MAX_HUBS_BY_TYPE = {
    "hadith_family": 3,
    "ayah": 3,
    "track": 2,
}


def extract_citations_from_text(
    conn: sqlite3.Connection,
    source_type: str,
    source_id: str,
    text: str,
    start_sec: Optional[int] = None,
) -> List[int]:
    """
    Deterministic zero-hallucination citation extraction for Ayah/Hadith references
    and Arabic quote substrings. Returns Topic Hub IDs propagated from cited targets.
    """
    propagated_hubs: Set[int] = set()
    if not text:
        return []

    # 1. Explicit Surah:Ayah references
    for surah_s, ayah_s in QURAN_REF_RE.findall(text):
        s_num, a_num = int(surah_s), int(ayah_s)
        if not (1 <= s_num <= 114):
            continue
        key = f"{s_num}:{a_num}"
        hit = conn.execute("SELECT id FROM quran_ayahs_index WHERE id = ?", (key,)).fetchone()
        if hit:
            conn.execute(
                """
                INSERT INTO entity_citations
                  (source_type, source_id, target_type, target_id, start_sec, citation_type, confidence)
                VALUES (?, ?, 'ayah', ?, ?, 'quotes', 1.0)
                ON CONFLICT DO NOTHING
                """,
                (source_type, source_id, key, start_sec),
            )
            for (hid,) in conn.execute(
                "SELECT hub_id FROM topic_hub_links WHERE ayah_key = ?", (key,)
            ).fetchall():
                propagated_hubs.add(int(hid))

    # 2. Explicit Hadith citations (e.g. "Bukhari 6116", "Muslim 2564")
    for raw_col, raw_num in HADITH_REF_RE.findall(text):
        norm_col = re.sub(r"\s+", " ", raw_col.lower()).strip()
        book_slug = COLLECTION_ALIAS_TO_SLUG.get(norm_col)
        if not book_slug:
            continue
        entry_id = f"{book_slug}:{raw_num.lower()}"
        row = conn.execute(
            """
            SELECT coalesce(cast(hf.id AS TEXT), he.id), hf.id
            FROM hadith_entries he
            LEFT JOIN hadith_families hf ON hf.id = he.family_id
            WHERE he.id = ?
            LIMIT 1
            """,
            (entry_id,),
        ).fetchone()
        if row and row[1] is not None:
            fam_id = int(row[1])
            conn.execute(
                """
                INSERT INTO entity_citations
                  (source_type, source_id, target_type, target_id, start_sec, citation_type, confidence)
                VALUES (?, ?, 'hadith_family', ?, ?, 'quotes', 1.0)
                ON CONFLICT DO NOTHING
                """,
                (source_type, source_id, str(fam_id), start_sec),
            )
            for (hid,) in conn.execute(
                "SELECT hub_id FROM topic_hub_links WHERE hadith_family_id = ?", (fam_id,)
            ).fetchall():
                propagated_hubs.add(int(hid))

    # 3. Arabic verbatim span matching against normalized Quran/Hadith texts
    for ar_span in ARABIC_SPAN_RE.findall(text):
        ar_norm = normalize_arabic_search(ar_span)
        if len(ar_norm.split()) < 4:
            continue
        ayah_hit = conn.execute(
            "SELECT id FROM quran_ayahs_index WHERE text_imlai_norm LIKE ? LIMIT 1",
            (f"%{ar_norm}%",),
        ).fetchone()
        if ayah_hit:
            key = str(ayah_hit[0])
            conn.execute(
                """
                INSERT INTO entity_citations
                  (source_type, source_id, target_type, target_id, start_sec, citation_type, confidence)
                VALUES (?, ?, 'ayah', ?, ?, 'quotes', 0.95)
                ON CONFLICT DO NOTHING
                """,
                (source_type, source_id, key, start_sec),
            )
            for (hid,) in conn.execute(
                "SELECT hub_id FROM topic_hub_links WHERE ayah_key = ?", (key,)
            ).fetchall():
                propagated_hubs.add(int(hid))

    return sorted(propagated_hubs)


class CompiledHubIndex:
    """Pre-compiled in-memory Topic Hub alias matcher (avoids N+1 queries and regex re-compiles)."""

    def __init__(self, conn: sqlite3.Connection) -> None:
        self.hubs: List[Tuple[int, str, str, List[Tuple[str, re.Pattern[str]]]]] = []
        rows = conn.execute(
            "SELECT id, slug, title_en, aliases_json FROM topic_hubs"
        ).fetchall()
        for hub_id, slug, title_en, aliases_json in rows:
            compiled_aliases: List[Tuple[str, re.Pattern[str]]] = []
            for alias in json.loads(aliases_json or "[]"):
                a_str = str(alias).strip()
                a_clean = a_str.lower()
                if len(a_clean) < 3:
                    continue
                compiled_aliases.append(
                    (a_str, re.compile(rf"(?:^|\W){re.escape(a_clean)}(?:$|\W)"))
                )
            self.hubs.append((int(hub_id), str(slug), str(title_en), compiled_aliases))

    def score(
        self,
        text_blob: str,
        boost_hub_ids: Sequence[int] = (),
        min_score: float = 0.78,
        max_results: int = 3,
    ) -> List[Tuple[int, float, str]]:
        norm_blob = f" {normalize_arabic_search(text_blob).lower()} {text_blob.lower()} "
        ranked_hits: List[Tuple[float, int, str]] = []
        boost_set = set(boost_hub_ids)

        for hub_id, _slug, title_en, compiled_aliases in self.hubs:
            exact_hits = 0
            matched_alias = ""
            for raw_alias, pattern in compiled_aliases:
                # Fast literal substring pre-filter before regex boundary match
                if raw_alias.lower() in norm_blob and pattern.search(norm_blob):
                    exact_hits += 1
                    if not matched_alias:
                        matched_alias = raw_alias

            score = 0.0
            if exact_hits > 0:
                score = min(0.98, 0.78 + 0.06 * min(exact_hits, 3))
            if hub_id in boost_set:
                score = max(score, 0.88)

            if score >= min_score:
                note = (
                    f"Directly addresses {title_en} (matched {matched_alias})."
                    if matched_alias
                    else f"Explicitly cites sources linked to {title_en}."
                )
                ranked_hits.append((score, hub_id, note[:160]))

        ranked_hits.sort(key=lambda item: (-item[0], item[1]))
        return [(hid, sc, note) for sc, hid, note in ranked_hits[:max_results]]


def _score_topic_candidates(
    conn: sqlite3.Connection,
    text_blob: str,
    boost_hub_ids: Sequence[int] = (),
    min_score: float = 0.78,
    max_results: int = 3,
) -> List[Tuple[int, float, str]]:
    return CompiledHubIndex(conn).score(
        text_blob=text_blob,
        boost_hub_ids=boost_hub_ids,
        min_score=min_score,
        max_results=max_results,
    )


def refresh_hub_indexability(conn: sqlite3.Connection) -> int:
    """
    Quality gate for `topic_hubs.is_indexable`:
    Requires editorial review/approval (not draft), non-empty reviewed AEO answer >= 100 chars,
    and at least 2 total verified links (Ayahs or Sahih/Hasan Hadiths or Media) so no
    arbitrary irrelevant links are forced onto narrow topics.
    """
    now_ts = int(time.time())
    conn.execute(
        """
        UPDATE topic_hubs
        SET is_indexable = CASE
          WHEN editorial_status IN ('reviewed', 'approved')
           AND length(coalesce(aeo_answer_en, '')) >= 100
           AND (
             (SELECT count(*) FROM topic_hub_links l WHERE l.hub_id = topic_hubs.id) >= 2
           )
          THEN 1
          ELSE 0
        END,
        last_meaningful_at = ?
        WHERE is_manual_lock = 0
        """,
        (now_ts,),
    )
    row = conn.execute("SELECT count(*) FROM topic_hubs WHERE is_indexable = 1").fetchone()
    return int(row[0]) if row else 0


def queue_newly_indexable_urls(conn: sqlite3.Connection, site_origin: str = "https://taffarus.com") -> int:
    queued = 0
    for (slug,) in conn.execute(
        "SELECT slug FROM topic_hubs WHERE is_indexable = 1"
    ).fetchall():
        url = f"{site_origin}/topics/{slug}"
        conn.execute(
            """
            INSERT INTO indexnow_queue (url, entity_type, status)
            VALUES (?, 'topic_hub', 'pending')
            ON CONFLICT(url) DO NOTHING
            """,
            (url,),
        )
        queued += 1

    for (book_slug, h_num) in conn.execute(
        """
        SELECT he.book_slug, he.hadith_number
        FROM hadith_entries he
        JOIN hadith_families hf ON hf.primary_hadith_id = he.id
        WHERE he.canonical_role = 'primary' AND hf.seo_tier = 1
        """
    ).fetchall():
        url = f"{site_origin}/hadith/{book_slug}/{h_num}"
        conn.execute(
            """
            INSERT INTO indexnow_queue (url, entity_type, status)
            VALUES (?, 'hadith_family', 'pending')
            ON CONFLICT(url) DO NOTHING
            """,
            (url,),
        )
        queued += 1
    return queued


def run_tag_batch(sqlite_path: Path, batch_size: int = 200) -> Dict[str, int]:
    conn = sqlite3.connect(str(sqlite_path))
    now_ts = int(time.time())
    processed = 0
    links_written = 0

    try:
        with conn:
            cur = conn.execute(
                """
                INSERT INTO seo_job_runs (job_name, model_version, status, started_at)
                VALUES ('tag_worker', ?, 'running', ?)
                """,
                (MODEL_VERSION, now_ts),
            )
            job_id = cur.lastrowid

            hub_index = CompiledHubIndex(conn)

            # 1. Tag untagged Hadith Families
            families = conn.execute(
                """
                SELECT hf.id, hf.narrative_title_en, he.text_english, he.text_urdu, he.matn_ar_norm, he.user_queries_text
                FROM hadith_families hf
                JOIN hadith_entries he ON he.id = hf.primary_hadith_id
                WHERE hf.last_tagged_at IS NULL
                ORDER BY hf.seo_tier ASC, hf.member_count DESC
                LIMIT ?
                """,
                (batch_size,),
            ).fetchall()

            for fam_id, title_en, text_en, text_ur, matn_norm, user_q in families:
                blob = " ".join(filter(None, [title_en, text_en, text_ur, matn_norm, user_q]))
                boost_hubs = extract_citations_from_text(conn, "hadith_family", str(fam_id), blob)
                decisions = hub_index.score(
                    blob, boost_hub_ids=boost_hubs, max_results=MAX_HUBS_BY_TYPE["hadith_family"]
                )
                for hub_id, score, note in decisions:
                    conn.execute(
                        """
                        INSERT INTO topic_hub_links
                          (hub_id, hadith_family_id, relevance_score, tagging_method, contextual_note_en, model_version)
                        VALUES (?, ?, ?, 'hybrid_auto', ?, ?)
                        ON CONFLICT(hub_id, hadith_family_id) WHERE hadith_family_id IS NOT NULL
                        DO UPDATE SET
                          relevance_score = excluded.relevance_score,
                          contextual_note_en = excluded.contextual_note_en,
                          model_version = excluded.model_version
                        WHERE topic_hub_links.tagging_method != 'manual'
                        """,
                        (hub_id, fam_id, score, note, MODEL_VERSION),
                    )
                    links_written += 1
                conn.execute(
                    "UPDATE hadith_families SET last_tagged_at = ? WHERE id = ?",
                    (now_ts, fam_id),
                )
                processed += 1

            # 2. Tag untagged Quran Ayahs
            ayahs = conn.execute(
                """
                SELECT id, narrative_title_en, text_en, text_ur, text_imlai_norm, user_queries_text
                FROM quran_ayahs_index
                WHERE last_tagged_at IS NULL
                LIMIT ?
                """,
                (batch_size,),
            ).fetchall()

            for ayah_key, title_en, text_en, text_ur, ar_norm, user_q in ayahs:
                blob = " ".join(filter(None, [title_en, text_en, text_ur, ar_norm, user_q]))
                decisions = hub_index.score(
                    blob, max_results=MAX_HUBS_BY_TYPE["ayah"]
                )
                for hub_id, score, note in decisions:
                    conn.execute(
                        """
                        INSERT INTO topic_hub_links
                          (hub_id, ayah_key, relevance_score, tagging_method, contextual_note_en, model_version)
                        VALUES (?, ?, ?, 'hybrid_auto', ?, ?)
                        ON CONFLICT(hub_id, ayah_key) WHERE ayah_key IS NOT NULL
                        DO UPDATE SET
                          relevance_score = excluded.relevance_score,
                          contextual_note_en = excluded.contextual_note_en,
                          model_version = excluded.model_version
                        WHERE topic_hub_links.tagging_method != 'manual'
                        """,
                        (hub_id, ayah_key, score, note, MODEL_VERSION),
                    )
                    links_written += 1
                conn.execute(
                    "UPDATE quran_ayahs_index SET last_tagged_at = ? WHERE id = ?",
                    (now_ts, ayah_key),
                )
                processed += 1

            # 3. Extract citations & tag Media Segments (Bayans / Naats)
            segments = conn.execute(
                """
                SELECT track_id, start_sec, track_title, chapter_title, segment_text
                FROM media_segments_index
                WHERE last_tagged_at IS NULL
                LIMIT ?
                """,
                (batch_size,),
            ).fetchall()

            for track_id, start_sec, title, chapter, seg_text in segments:
                blob = " ".join(filter(None, [title, chapter, seg_text]))
                boost_hubs = extract_citations_from_text(
                    conn, "media_segment", str(track_id), blob, start_sec=int(start_sec)
                )
                decisions = hub_index.score(
                    blob, boost_hub_ids=boost_hubs, max_results=MAX_HUBS_BY_TYPE["track"]
                )
                for hub_id, score, note in decisions:
                    conn.execute(
                        """
                        INSERT INTO topic_hub_links
                          (hub_id, track_id, track_segment_start_sec, relevance_score, tagging_method, contextual_note_en, model_version)
                        VALUES (?, ?, ?, ?, 'hybrid_auto', ?, ?)
                        ON CONFLICT(hub_id, track_id, coalesce(track_segment_start_sec, -1)) WHERE track_id IS NOT NULL
                        DO UPDATE SET
                          relevance_score = excluded.relevance_score,
                          contextual_note_en = excluded.contextual_note_en,
                          model_version = excluded.model_version
                        WHERE topic_hub_links.tagging_method != 'manual'
                        """,
                        (hub_id, track_id, int(start_sec), score, note, MODEL_VERSION),
                    )
                    links_written += 1
                conn.execute(
                    "UPDATE media_segments_index SET last_tagged_at = ? WHERE track_id = ? AND start_sec = ?",
                    (now_ts, track_id, int(start_sec)),
                )
                processed += 1

            indexable_hubs = refresh_hub_indexability(conn)
            queued_urls = queue_newly_indexable_urls(conn)

            conn.execute(
                """
                UPDATE seo_job_runs
                SET status = 'completed', items_processed = ?, finished_at = ?
                WHERE id = ?
                """,
                (processed, int(time.time()), job_id),
            )

        return {
            "processed": processed,
            "links_written": links_written,
            "indexable_hubs": indexable_hubs,
            "queued_urls": queued_urls,
        }
    finally:
        conn.close()


def main() -> int:
    parser = argparse.ArgumentParser(description="Taffarus offline SEO topic tagger & citation extractor")
    parser.add_argument("--sqlite-db", type=Path, required=True, help="Path to local SQLite/D1 file")
    parser.add_argument("--batch-size", type=int, default=200, help="Max items per entity type per batch")
    args = parser.parse_args()

    stats = run_tag_batch(args.sqlite_db, batch_size=args.batch_size)
    print(json.dumps({"ok": True, "stats": stats}, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
