#!/usr/bin/env python3
"""
Taffarus Phase 4 — Idempotent Closed-Taxonomy & Quran Index Seeder
(`scripts/seo/seed_topic_hubs.py`)

Seeds:
  1. `topic_hubs` from `scripts/seo/topic_hubs_seed.json` (respecting `is_manual_lock = 1`)
     with anti-cannibalization token/alias overlap guard.
  2. `quran_surahs_index` (114 Surahs) & `quran_ayahs_index` (6,236 Ayahs) + `quran_fts`
     directly from `public/tadabbur-data/surahs-meta.json` and `quran-kanzuliman-all.json`.
"""

from __future__ import annotations

import argparse
import json
import re
import sqlite3
import sys
import time
from pathlib import Path
from typing import Dict, List, Set, Tuple

SEO_DIR = Path(__file__).resolve().parent
ROOT_DIR = SEO_DIR.parent.parent
PIPELINE_DIR = ROOT_DIR / "scripts" / "hadith_pipeline"
if str(PIPELINE_DIR) not in sys.path:
    sys.path.insert(0, str(PIPELINE_DIR))

from arabic_normalizer import normalize_arabic_search

HANAFI_SAJDAH_KEYS: Set[str] = {
    "7:206", "13:15", "16:50", "17:109", "19:58", "22:18", "25:60",
    "27:26", "32:15", "38:24", "41:38", "53:62", "84:21", "96:19",
}


def _slugify(val: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", (val or "").lower()).strip("-")


def _token_set(item: Dict[str, object]) -> Set[str]:
    text = " ".join(
        [
            str(item.get("title_en") or ""),
            " ".join(str(a) for a in (item.get("aliases") or [])),
        ]
    ).lower()
    return {t for t in re.findall(r"[a-z0-9]+", text) if len(t) >= 3}


def check_hub_cannibalization(hubs: List[Dict[str, object]], threshold: float = 0.85) -> List[Tuple[str, str, float]]:
    """Detects near-duplicate Topic Hub definitions before seeding."""
    warnings: List[Tuple[str, str, float]] = []
    tokens_by_slug = {str(h["slug"]): _token_set(h) for h in hubs}
    slugs = list(tokens_by_slug.keys())
    for i in range(len(slugs)):
        for j in range(i + 1, len(slugs)):
            sa, sb = tokens_by_slug[slugs[i]], tokens_by_slug[slugs[j]]
            if not sa or not sb:
                continue
            jaccard = len(sa & sb) / len(sa | sb)
            if jaccard >= threshold:
                warnings.append((slugs[i], slugs[j], round(jaccard, 3)))
    return warnings


def seed_topic_hubs_sqlite(conn: sqlite3.Connection, seed_path: Path) -> int:
    hubs = json.loads(seed_path.read_text(encoding="utf-8"))
    overlaps = check_hub_cannibalization(hubs)
    if overlaps:
        raise ValueError(f"Topic Hub cannibalization detected: {overlaps}")

    now_ts = int(time.time())
    seeded = 0
    for h in hubs:
        aliases = [str(a).strip() for a in (h.get("aliases") or []) if str(a).strip()]
        aliases_search = " ".join(
            filter(None, [normalize_arabic_search(a) or a.lower() for a in aliases])
        )
        conn.execute(
            """
            INSERT INTO topic_hubs (
              slug, category_group, intent_type, title_en, title_ur, title_ar,
              aliases_json, aliases_search, aeo_answer_en, editorial_status,
              is_indexable, last_meaningful_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'reviewed', 0, ?)
            ON CONFLICT(slug) DO UPDATE SET
              category_group     = excluded.category_group,
              intent_type        = excluded.intent_type,
              title_en           = excluded.title_en,
              title_ur           = excluded.title_ur,
              title_ar           = excluded.title_ar,
              aliases_json       = excluded.aliases_json,
              aliases_search     = excluded.aliases_search,
              aeo_answer_en      = excluded.aeo_answer_en,
              last_meaningful_at = excluded.last_meaningful_at
            WHERE topic_hubs.is_manual_lock = 0
            """,
            (
                h["slug"],
                h["category_group"],
                h["intent_type"],
                h["title_en"],
                h.get("title_ur"),
                h.get("title_ar"),
                json.dumps(aliases, ensure_ascii=False),
                aliases_search,
                h.get("aeo_answer_en"),
                now_ts,
            ),
        )
        seeded += 1
    return seeded


def seed_quran_index_sqlite(conn: sqlite3.Connection, data_dir: Path) -> Tuple[int, int]:
    meta_path = data_dir / "surahs-meta.json"
    quran_path = data_dir / "quran-kanzuliman-all.json"
    meta_doc = json.loads(meta_path.read_text(encoding="utf-8"))
    quran_doc = json.loads(quran_path.read_text(encoding="utf-8"))

    now_ts = int(time.time())
    surah_count = 0
    ayah_count = 0

    for s in meta_doc.get("surahs", []):
        num = int(s["surah"])
        slug = f"{num}-{_slugify(s['name_en'])}"
        rev_raw = str(s.get("revelation_type") or "Meccan").lower()
        rev_place = "madinah" if "mad" in rev_raw or "med" in rev_raw else "makkah"
        conn.execute(
            """
            INSERT INTO quran_surahs_index (
              surah_number, slug, name_ar, name_en, meaning_en,
              revelation_place, ayah_count, seo_tier, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)
            ON CONFLICT(surah_number) DO UPDATE SET
              slug = excluded.slug,
              name_ar = excluded.name_ar,
              name_en = excluded.name_en,
              meaning_en = excluded.meaning_en,
              revelation_place = excluded.revelation_place,
              ayah_count = excluded.ayah_count,
              updated_at = excluded.updated_at
            """,
            (
                num,
                slug,
                s["name_ar"],
                s["name_en"],
                s["meaning_en"],
                rev_place,
                int(s["ayah_count"]),
                now_ts,
            ),
        )
        surah_count += 1

    for surah_block in quran_doc.get("surahs", []):
        s_num = int(surah_block["surah"])
        for a in surah_block.get("ayahs", []):
            a_num = int(a["a"])
            key = f"{s_num}:{a_num}"
            ar_uthmani = str(a.get("ar") or "")
            ar_norm = normalize_arabic_search(ar_uthmani)
            sajdah = 1 if key in HANAFI_SAJDAH_KEYS else 0
            conn.execute(
                """
                INSERT INTO quran_ayahs_index (
                  id, surah_number, ayah_number, juz_number, sajdah_hanafi,
                  text_uthmani, text_imlai_norm, text_en, text_ur,
                  tafsir_source, seo_tier, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Kanz-ul-Iman', 1, ?)
                ON CONFLICT(id) DO UPDATE SET
                  juz_number = excluded.juz_number,
                  sajdah_hanafi = excluded.sajdah_hanafi,
                  text_uthmani = excluded.text_uthmani,
                  text_imlai_norm = excluded.text_imlai_norm,
                  text_en = excluded.text_en,
                  text_ur = excluded.text_ur,
                  updated_at = excluded.updated_at
                """,
                (
                    key,
                    s_num,
                    a_num,
                    int(a.get("j") or 1),
                    sajdah,
                    ar_uthmani,
                    ar_norm,
                    str(a.get("en") or ""),
                    str(a.get("ur") or ""),
                    now_ts,
                ),
            )
            ayah_count += 1

    return surah_count, ayah_count


def seed_all_sqlite(sqlite_path: Path) -> Dict[str, int]:
    conn = sqlite3.connect(str(sqlite_path))
    try:
        with conn:
            hubs_seeded = seed_topic_hubs_sqlite(conn, SEO_DIR / "topic_hubs_seed.json")
            surahs_seeded, ayahs_seeded = seed_quran_index_sqlite(
                conn, ROOT_DIR / "public" / "tadabbur-data"
            )
        return {
            "topic_hubs": hubs_seeded,
            "quran_surahs": surahs_seeded,
            "quran_ayahs": ayahs_seeded,
        }
    finally:
        conn.close()


def main() -> int:
    parser = argparse.ArgumentParser(description="Seed Topic Hubs & Quran Surah/Ayah indexes")
    parser.add_argument("--sqlite-db", type=Path, required=True, help="Path to local SQLite/D1 file")
    args = parser.parse_args()
    stats = seed_all_sqlite(args.sqlite_db)
    print(json.dumps({"ok": True, "seeded": stats}, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
