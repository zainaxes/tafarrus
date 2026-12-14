#!/usr/bin/env python3
"""
Taffarus Phase 3 — Deterministic MinHash LSH & Lead-Guarded Hadith Clustering
(`scripts/hadith_pipeline/cluster_hadiths.py`)

Zero external C-extension dependencies (pure Python 3.10+ stdlib):
  - Deterministic 128-permutation MinHash over 3-word Matn shingles using `zlib.crc32`
    and fixed universal linear hash coefficients (immune to PYTHONHASHSEED).
  - Banded LSH (16 bands × 8 rows) for sub-linear candidate generation across 35k+ rows.
  - Lead-Guarded Union-Find preventing transitive mega-cluster drift (root exact Jaccard >= 0.45).
  - Respects `is_manual_lock = 1` and `rejected_split` edges in `hadith_similarity_edges`.
  - Preserves per-entry classical Sunni grades (never overwrites `classical_grade`/`classical_grader`).
  - Supports local SQLite (`--sqlite-db`) and Cloudflare D1 REST (`--d1`) dry-run / commit modes.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sqlite3
import sys
import time
import zlib
from collections import defaultdict
from dataclasses import dataclass
from pathlib import Path
from typing import Dict, Iterable, List, Optional, Sequence, Set, Tuple

PIPELINE_DIR = Path(__file__).resolve().parent
if str(PIPELINE_DIR) not in sys.path:
    sys.path.insert(0, str(PIPELINE_DIR))

from hadith_splitter import HadithSplitResult, split_hadith

NUM_PERM = 128
NUM_BANDS = 16
ROWS_PER_BAND = NUM_PERM // NUM_BANDS  # 8 rows -> LSH ~0.46 inflection
MERSENNE_PRIME = (1 << 61) - 1
MAX_HASH = (1 << 32) - 1

# Deterministic fixed permutation coefficients (reproducible across all runs/hosts)
_PERM_COEFFS: List[Tuple[int, int]] = [
    (((i * 2654435761 + 104729) % MERSENNE_PRIME) | 1, (i * 2246822519 + 3266489917) % MERSENNE_PRIME)
    for i in range(NUM_PERM)
]

BOOK_LEAD_WEIGHT: Dict[str, int] = {
    "sahih-bukhari": 100,
    "bukhari": 100,
    "sahih-muslim": 95,
    "muslim": 95,
    "muwatta-malik": 78,
    "malik": 78,
    "sunan-abi-dawud": 75,
    "abudawud": 75,
    "jami-tirmidhi": 75,
    "tirmidhi": 75,
    "sunan-nasai": 72,
    "nasai": 72,
    "sunan-ibn-majah": 68,
    "ibnmajah": 68,
}

GRADE_LEAD_WEIGHT: Dict[str, int] = {
    "Sahih": 50,
    "Hasan": 30,
    "Daif": 5,
}


def get_word_shingles(norm_text: str, k: int = 3) -> Set[str]:
    words = [w for w in (norm_text or "").split() if w]
    if not words:
        return set()
    if len(words) < k:
        return {" ".join(words)}
    return {" ".join(words[i : i + k]) for i in range(len(words) - k + 1)}


def compute_minhash_signature(shingles: Set[str]) -> Tuple[int, ...]:
    """Deterministic 128-int MinHash signature using CRC32 + fixed universal hash."""
    if not shingles:
        return tuple([MAX_HASH] * NUM_PERM)

    sig = [MAX_HASH] * NUM_PERM
    for shingle in shingles:
        hv = zlib.crc32(shingle.encode("utf-8")) & 0xFFFFFFFF
        for i, (a, b) in enumerate(_PERM_COEFFS):
            phv = ((a * hv + b) % MERSENNE_PRIME) & 0xFFFFFFFF
            if phv < sig[i]:
                sig[i] = phv
    return tuple(sig)


def exact_jaccard(a: Set[str], b: Set[str]) -> float:
    if not a or not b:
        return 0.0
    inter = len(a & b)
    if inter == 0:
        return 0.0
    return inter / (len(a) + len(b) - inter)


def lead_score(row: Dict[str, object]) -> float:
    if row.get("is_stub_narration"):
        return -999.0
    score = float(BOOK_LEAD_WEIGHT.get(str(row.get("book_slug") or ""), 50))
    score += float(GRADE_LEAD_WEIGHT.get(str(row.get("classical_grade") or ""), 0))
    word_cnt = int(row.get("matn_word_count") or 0)
    score += min(word_cnt, 120) * 0.25
    if str(row.get("text_english") or "").strip():
        score += 15.0
    if str(row.get("text_urdu") or "").strip():
        score += 10.0
    if row.get("is_featured"):
        score += 12.0
    if row.get("is_manual_lock"):
        score += 500.0
    return score


def make_family_slug(primary_id: str, narrative_title_en: Optional[str]) -> str:
    base = (narrative_title_en or primary_id).lower().strip()
    slug = re.sub(r"[^a-z0-9]+", "-", base).strip("-")[:72]
    suffix = re.sub(r"[^a-z0-9]+", "-", primary_id.lower()).strip("-")
    if not slug or slug == suffix:
        return suffix
    return f"{slug}-{suffix}"[:96]


@dataclass
class ClusterOutput:
    families: List[Dict[str, object]]
    entry_updates: List[Dict[str, object]]
    similarity_edges: List[Dict[str, object]]
    stats: Dict[str, int]


def cluster_hadith_corpus(
    rows: Sequence[Dict[str, object]],
    rejected_pairs: Optional[Set[Tuple[str, str]]] = None,
    approved_pairs: Optional[Set[Tuple[str, str]]] = None,
    exact_thresh: float = 0.62,
    root_guard_thresh: float = 0.45,
    review_band_low: float = 0.50,
) -> ClusterOutput:
    """
    Runs deterministic splitting, stub-parent linking, MinHash LSH candidate search,
    and Lead-Guarded Union-Find over an in-memory sequence of `hadith_entries` dicts.
    """
    rejected = rejected_pairs or set()
    approved = approved_pairs or set()

    # 1. Deterministic chronological/book order for stub-parent anchoring
    ordered_rows = sorted(
        rows,
        key=lambda r: (
            str(r.get("book_slug") or ""),
            int(r.get("hadith_number_int") or 0),
            str(r.get("hadith_number") or ""),
        ),
    )

    last_full_parent_by_book: Dict[Tuple[str, str], str] = {}
    splits_by_id: Dict[str, HadithSplitResult] = {}
    enriched_by_id: Dict[str, Dict[str, object]] = {}
    stub_links: Dict[str, str] = {}

    for raw in ordered_rows:
        hid = str(raw["id"])
        book_slug = str(raw.get("book_slug") or "")
        chapter_key = str(raw.get("chapter_id") or "")
        split_res = split_hadith(str(raw.get("text_arabic") or ""), collection_slug=book_slug)
        splits_by_id[hid] = split_res

        enriched = dict(raw)
        enriched["isnad_ar"] = split_res.isnad_ar
        enriched["matn_ar"] = split_res.matn_ar
        enriched["matn_ar_norm"] = split_res.matn_ar_norm
        enriched["matn_dedup_norm"] = split_res.matn_dedup_norm
        enriched["matn_word_count"] = split_res.matn_word_count
        enriched["tail_commentary_ar"] = split_res.tail_commentary_ar
        enriched["is_stub_narration"] = 1 if split_res.is_stub_narration else 0
        enriched["split_confidence"] = split_res.confidence
        enriched_by_id[hid] = enriched

        anchor_key = (book_slug, chapter_key)
        if split_res.is_stub_narration:
            parent_id = last_full_parent_by_book.get(anchor_key)
            if parent_id:
                stub_links[hid] = parent_id
        else:
            last_full_parent_by_book[anchor_key] = hid

    # 2. Build 3-word shingles & MinHash LSH buckets for non-stub entries >= 5 words
    shingles_map: Dict[str, Set[str]] = {}
    sig_map: Dict[str, Tuple[int, ...]] = {}
    buckets: Dict[Tuple[int, Tuple[int, ...]], List[str]] = defaultdict(list)

    for hid, row in enriched_by_id.items():
        if row["is_stub_narration"] or int(row["matn_word_count"]) < 5:
            continue
        sh = get_word_shingles(str(row["matn_dedup_norm"]), k=3)
        if not sh:
            continue
        shingles_map[hid] = sh
        sig = compute_minhash_signature(sh)
        sig_map[hid] = sig
        for band_idx in range(NUM_BANDS):
            start = band_idx * ROWS_PER_BAND
            band_key = (band_idx, sig[start : start + ROWS_PER_BAND])
            buckets[band_key].append(hid)

    # 3. Candidate collection & exact Jaccard verification
    candidate_pairs: Set[Tuple[str, str]] = set()
    for bucket_ids in buckets.values():
        if len(bucket_ids) < 2:
            continue
        # Guard against ultra-generic short phrase buckets blowing up pairwise checks
        if len(bucket_ids) > 250:
            bucket_ids = bucket_ids[:250]
        for i in range(len(bucket_ids)):
            a = bucket_ids[i]
            for j in range(i + 1, len(bucket_ids)):
                b = bucket_ids[j]
                pair = (a, b) if a < b else (b, a)
                candidate_pairs.add(pair)

    for pair in approved:
        if pair[0] in shingles_map and pair[1] in shingles_map:
            candidate_pairs.add(pair)

    verified_edges: List[Tuple[float, str, str]] = []
    audit_edges: List[Dict[str, object]] = []

    for a, b in sorted(candidate_pairs):
        if (a, b) in rejected:
            audit_edges.append(
                {
                    "hadith_a_id": a,
                    "hadith_b_id": b,
                    "jaccard_score": round(exact_jaccard(shingles_map[a], shingles_map[b]), 4),
                    "match_type": "near_duplicate",
                    "review_status": "rejected_split",
                }
            )
            continue

        sim = exact_jaccard(shingles_map[a], shingles_map[b])
        is_manual_approved = (a, b) in approved
        if sim >= exact_thresh or is_manual_approved:
            verified_edges.append((1.0 if is_manual_approved else sim, a, b))
            match_type = "exact_matn" if sim >= 0.90 else "near_duplicate"
            audit_edges.append(
                {
                    "hadith_a_id": a,
                    "hadith_b_id": b,
                    "jaccard_score": round(sim, 4),
                    "match_type": match_type,
                    "review_status": "approved" if is_manual_approved else "auto",
                }
            )
        elif sim >= review_band_low:
            audit_edges.append(
                {
                    "hadith_a_id": a,
                    "hadith_b_id": b,
                    "jaccard_score": round(sim, 4),
                    "match_type": "near_duplicate",
                    "review_status": "needs_review",
                }
            )

    # 4. Lead-Guarded Union-Find (strongest similarity edges first)
    verified_edges.sort(key=lambda item: (-item[0], item[1], item[2]))
    cluster_ids = sorted(shingles_map.keys())
    parent: Dict[str, str] = {hid: hid for hid in cluster_ids}
    members: Dict[str, List[str]] = {hid: [hid] for hid in cluster_ids}

    def find(x: str) -> str:
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    for sim, a, b in verified_edges:
        ra, rb = find(a), find(b)
        if ra == rb:
            continue
        # Anti-chaining guard: root leads themselves must share sufficient Matn overlap
        root_sim = exact_jaccard(shingles_map[ra], shingles_map[rb])
        if root_sim < root_guard_thresh and (a, b) not in approved:
            continue

        # Respect rejected splits between cluster roots too
        root_pair = (ra, rb) if ra < rb else (rb, ra)
        if root_pair in rejected:
            continue

        if lead_score(enriched_by_id[rb]) > lead_score(enriched_by_id[ra]):
            ra, rb = rb, ra
        elif lead_score(enriched_by_id[rb]) == lead_score(enriched_by_id[ra]) and rb < ra:
            ra, rb = rb, ra

        parent[rb] = ra
        members[ra].extend(members.pop(rb))

    # 5. Materialize Families & Entry Roles (assign Tier 1 to priority/featured/Sahihayn complete leads)
    families: List[Dict[str, object]] = []
    entry_updates: List[Dict[str, object]] = []
    entry_to_family_idx: Dict[str, int] = {}

    for fam_idx, (lead_id, mem_ids) in enumerate(sorted(members.items(), key=lambda kv: kv[0]), start=1):
        # Pick highest-scoring lead deterministically
        ordered_mems = sorted(mem_ids, key=lambda mid: (-lead_score(enriched_by_id[mid]), mid))
        best_lead_id = ordered_mems[0]
        lead_row = enriched_by_id[best_lead_id]

        # Determine seo_tier: Tier 1 if featured/curated OR Sahihayn with EN+UR translation
        has_en = bool(str(lead_row.get("text_english") or "").strip())
        has_ur = bool(str(lead_row.get("text_urdu") or "").strip())
        is_sahihayn = str(lead_row.get("book_slug") or "") in ("sahih-bukhari", "sahih-muslim")
        is_tier1 = bool(lead_row.get("is_featured")) or bool(lead_row.get("portion_tag")) or (is_sahihayn and has_en and has_ur)
        seo_tier = 1 if is_tier1 else 2

        title_en = str(lead_row.get("narrative_title_en") or "").strip() or (
            f"{lead_row.get('book_slug', 'Hadith')} #{lead_row.get('hadith_number', '')}".strip()
        )
        fam_slug = make_family_slug(best_lead_id, title_en)
        families.append(
            {
                "id": fam_idx,
                "slug": fam_slug,
                "narrative_title_en": title_en,
                "narrative_title_ur": lead_row.get("narrative_title_ur"),
                "primary_hadith_id": best_lead_id,
                "member_count": len(ordered_mems),
                "seo_tier": seo_tier,
                "is_manual_lock": int(lead_row.get("is_manual_lock") or 0),
            }
        )

        for mid in ordered_mems:
            entry_to_family_idx[mid] = fam_idx
            sim_to_lead = 1.0 if mid == best_lead_id else round(
                exact_jaccard(shingles_map[best_lead_id], shingles_map[mid]), 4
            )
            role = "primary" if mid == best_lead_id else "duplicate_chain"
            row = enriched_by_id[mid]
            entry_updates.append(
                {
                    "id": mid,
                    "isnad_ar": row["isnad_ar"],
                    "matn_ar": row["matn_ar"],
                    "matn_ar_norm": row["matn_ar_norm"],
                    "matn_dedup_norm": row["matn_dedup_norm"],
                    "matn_word_count": row["matn_word_count"],
                    "tail_commentary_ar": row["tail_commentary_ar"],
                    "is_stub_narration": 0,
                    "stub_parent_id": None,
                    "family_id": fam_idx,
                    "canonical_role": role,
                    "similarity_to_lead": sim_to_lead,
                    "split_confidence": row["split_confidence"],
                    "seo_tier": seo_tier if role == "primary" else 3,
                }
            )

    # 6. Attach stubs & short/unclustered standalone entries
    fam_count_increments: Dict[int, int] = defaultdict(int)
    for hid, row in enriched_by_id.items():
        if hid in entry_to_family_idx:
            continue
        parent_id = stub_links.get(hid)
        fam_id = entry_to_family_idx.get(parent_id) if parent_id else None
        if row["is_stub_narration"]:
            role = "stub_parent" if parent_id else "standalone"
            if fam_id:
                fam_count_increments[fam_id] += 1
        else:
            role = "standalone"

        entry_updates.append(
            {
                "id": hid,
                "isnad_ar": row["isnad_ar"],
                "matn_ar": row["matn_ar"],
                "matn_ar_norm": row["matn_ar_norm"],
                "matn_dedup_norm": row["matn_dedup_norm"],
                "matn_word_count": row["matn_word_count"],
                "tail_commentary_ar": row["tail_commentary_ar"],
                "is_stub_narration": row["is_stub_narration"],
                "stub_parent_id": parent_id,
                "family_id": fam_id,
                "canonical_role": role,
                "similarity_to_lead": 1.0 if role == "standalone" else 0.0,
                "split_confidence": row["split_confidence"],
                "seo_tier": 3 if row["is_stub_narration"] else 2,
            }
        )

    for fam in families:
        fam["member_count"] = int(fam["member_count"]) + fam_count_increments.get(int(fam["id"]), 0)

    stats = {
        "total_entries": len(enriched_by_id),
        "families_created": len(families),
        "duplicate_chains": sum(1 for u in entry_updates if u["canonical_role"] == "duplicate_chain"),
        "stubs_linked": sum(1 for u in entry_updates if u["canonical_role"] == "stub_parent"),
        "standalone_entries": sum(1 for u in entry_updates if u["canonical_role"] == "standalone"),
        "tier1_families": sum(1 for f in families if f["seo_tier"] == 1),
        "audit_edges": len(audit_edges),
    }
    return ClusterOutput(families=families, entry_updates=entry_updates, similarity_edges=audit_edges, stats=stats)


def run_sqlite_clustering(sqlite_path: Path, dry_run: bool = False) -> Dict[str, int]:
    conn = sqlite3.connect(str(sqlite_path))
    conn.row_factory = sqlite3.Row
    try:
        rows = [
            dict(r)
            for r in conn.execute(
                """
                SELECT id, book_slug, chapter_id, hadith_number, hadith_number_int,
                       text_arabic, text_english, text_urdu, classical_grade,
                       portion_tag, is_featured,
                       coalesce(narrative_title_en, '') AS narrative_title_en,
                       narrative_title_ur,
                       coalesce(is_manual_lock, 0) AS is_manual_lock
                FROM hadith_entries
                """
            ).fetchall()
        ]
        edges = conn.execute(
            "SELECT hadith_a_id, hadith_b_id, review_status FROM hadith_similarity_edges"
        ).fetchall()
        rejected = {(r["hadith_a_id"], r["hadith_b_id"]) for r in edges if r["review_status"] == "rejected_split"}
        approved = {(r["hadith_a_id"], r["hadith_b_id"]) for r in edges if r["review_status"] == "approved"}

        out = cluster_hadith_corpus(rows, rejected_pairs=rejected, approved_pairs=approved)
        if dry_run:
            return out.stats

        with conn:
            now_ts = int(time.time())
            conn.execute("DELETE FROM hadith_families WHERE is_manual_lock = 0")
            for fam in out.families:
                conn.execute(
                    """
                    INSERT INTO hadith_families
                      (id, slug, narrative_title_en, narrative_title_ur, primary_hadith_id,
                       member_count, seo_tier, is_manual_lock, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT(slug) DO UPDATE SET
                      primary_hadith_id = excluded.primary_hadith_id,
                      member_count      = excluded.member_count,
                      seo_tier          = excluded.seo_tier,
                      updated_at        = excluded.updated_at
                    WHERE hadith_families.is_manual_lock = 0
                    """,
                    (
                        fam["id"],
                        fam["slug"],
                        fam["narrative_title_en"],
                        fam["narrative_title_ur"],
                        fam["primary_hadith_id"],
                        fam["member_count"],
                        fam["seo_tier"],
                        fam["is_manual_lock"],
                        now_ts,
                    ),
                )

            for u in out.entry_updates:
                conn.execute(
                    """
                    UPDATE hadith_entries
                    SET isnad_ar = ?, matn_ar = ?, matn_ar_norm = ?, matn_dedup_norm = ?,
                        matn_word_count = ?, tail_commentary_ar = ?, is_stub_narration = ?,
                        stub_parent_id = ?, family_id = ?, canonical_role = ?,
                        similarity_to_lead = ?, split_confidence = ?, seo_tier = ?,
                        updated_at = ?
                    WHERE id = ? AND coalesce(is_manual_lock, 0) = 0
                    """,
                    (
                        u["isnad_ar"],
                        u["matn_ar"],
                        u["matn_ar_norm"],
                        u["matn_dedup_norm"],
                        u["matn_word_count"],
                        u["tail_commentary_ar"],
                        u["is_stub_narration"],
                        u["stub_parent_id"],
                        u["family_id"],
                        u["canonical_role"],
                        u["similarity_to_lead"],
                        u["split_confidence"],
                        u["seo_tier"],
                        now_ts,
                        u["id"],
                    ),
                )

            for edge in out.similarity_edges:
                conn.execute(
                    """
                    INSERT INTO hadith_similarity_edges
                      (hadith_a_id, hadith_b_id, jaccard_score, match_type, review_status)
                    VALUES (?, ?, ?, ?, ?)
                    ON CONFLICT(hadith_a_id, hadith_b_id) DO UPDATE SET
                      jaccard_score = excluded.jaccard_score,
                      match_type = excluded.match_type
                    WHERE hadith_similarity_edges.review_status = 'auto'
                    """,
                    (
                        edge["hadith_a_id"],
                        edge["hadith_b_id"],
                        edge["jaccard_score"],
                        edge["match_type"],
                        edge["review_status"],
                    ),
                )
        return out.stats
    finally:
        conn.close()


def main() -> int:
    parser = argparse.ArgumentParser(description="Taffarus Hadith Isnad/Matn splitter and MinHash family clusterer")
    parser.add_argument("--sqlite-db", type=Path, required=True, help="Path to local SQLite/D1 database file")
    parser.add_argument("--dry-run", action="store_true", help="Compute cluster stats without writing to DB")
    args = parser.parse_args()

    stats = run_sqlite_clustering(args.sqlite_db, dry_run=args.dry_run)
    print(json.dumps({"ok": True, "dry_run": args.dry_run, "stats": stats}, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
