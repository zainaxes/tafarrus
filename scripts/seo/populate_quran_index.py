#!/usr/bin/env python3
"""
Taffarus Phase 1 & 2 — Full 114-Surah & 6,236-Ayah D1 Index Populator
(`scripts/seo/populate_quran_index.py`)

Reads the verified local static packs:
  - public/tadabbur-data/surahs-meta.json (114 Surahs)
  - public/tadabbur-data/quran-kanzuliman-all.json (6,236 Ayahs: Uthmani AR + Kanzul Iman UR & EN)

Populates `quran_surahs_index`, `quran_ayahs_index`, and rebuilds `quran_fts` idempotently
without mutating original Uthmani or Kanzul Iman text.
"""

from __future__ import annotations

import argparse
import json
import sqlite3
import sys
from pathlib import Path
from typing import Dict

SEO_DIR = Path(__file__).resolve().parent
ROOT_DIR = SEO_DIR.parent.parent
PIPELINE_DIR = ROOT_DIR / "scripts" / "hadith_pipeline"
if str(PIPELINE_DIR) not in sys.path:
    sys.path.insert(0, str(PIPELINE_DIR))

from arabic_normalizer import normalize_arabic_search

DEFAULT_META_PATH = ROOT_DIR / "public" / "tadabbur-data" / "surahs-meta.json"
DEFAULT_QURAN_PATH = ROOT_DIR / "public" / "tadabbur-data" / "quran-kanzuliman-all.json"


def _surah_slug(num: int, name_en: str) -> str:
    clean = "".join(ch.lower() if ch.isalnum() else "-" for ch in name_en)
    while "--" in clean:
        clean = clean.replace("--", "-")
    return f"{num}-{clean.strip('-')}"


def populate_quran_index(
    sqlite_db: Path,
    meta_path: Path = DEFAULT_META_PATH,
    quran_path: Path = DEFAULT_QURAN_PATH,
    seo_tier: int = 1,
) -> Dict[str, int]:
    meta_data = json.loads(meta_path.read_text(encoding="utf-8"))
    quran_data = json.loads(quran_path.read_text(encoding="utf-8"))

    conn = sqlite3.connect(str(sqlite_db))
    conn.execute("PRAGMA foreign_keys = ON;")
    surah_count = 0
    ayah_count = 0

    try:
        with conn:
            for s in meta_data.get("surahs", []):
                num = int(s["surah"])
                name_en = str(s["name_en"]).strip()
                slug = _surah_slug(num, name_en)
                rev_raw = str(s.get("revelation_type", "")).lower()
                rev_place = "madinah" if rev_raw == "medinan" else "makkah"
                conn.execute(
                    """
                    INSERT INTO quran_surahs_index
                      (surah_number, slug, name_ar, name_en, meaning_en, revelation_place, ayah_count, seo_tier)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT(surah_number) DO UPDATE SET
                      slug = excluded.slug,
                      name_ar = excluded.name_ar,
                      name_en = excluded.name_en,
                      meaning_en = excluded.meaning_en,
                      revelation_place = excluded.revelation_place,
                      ayah_count = excluded.ayah_count,
                      updated_at = unixepoch()
                    """,
                    (
                        num,
                        slug,
                        str(s["name_ar"]),
                        name_en,
                        str(s.get("meaning_en") or ""),
                        rev_place,
                        int(s["ayah_count"]),
                        seo_tier,
                    ),
                )
                surah_count += 1

            for surah_block in quran_data.get("surahs", []):
                s_num = int(surah_block["surah"])
                for ay in surah_block.get("ayahs", []):
                    a_num = int(ay["a"])
                    ayah_id = f"{s_num}:{a_num}"
                    ar_uthmani = str(ay["ar"])
                    ar_norm = normalize_arabic_search(ar_uthmani)
                    text_en = str(ay.get("en") or "").strip()
                    text_ur = str(ay.get("ur") or "").strip() or None
                    juz_num = int(ay.get("j") or 1)
                    conn.execute(
                        """
                        INSERT INTO quran_ayahs_index
                          (id, surah_number, ayah_number, juz_number, text_uthmani, text_imlai_norm,
                           text_en, text_ur, seo_tier)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                        ON CONFLICT(id) DO UPDATE SET
                          text_uthmani = excluded.text_uthmani,
                          text_imlai_norm = excluded.text_imlai_norm,
                          text_en = excluded.text_en,
                          text_ur = excluded.text_ur,
                          juz_number = excluded.juz_number,
                          updated_at = unixepoch()
                        """,
                        (
                            ayah_id,
                            s_num,
                            a_num,
                            juz_num,
                            ar_uthmani,
                            ar_norm,
                            text_en,
                            text_ur,
                            seo_tier,
                        ),
                    )
                    ayah_count += 1
    finally:
        conn.close()

    return {"surahs": surah_count, "ayahs": ayah_count}


def main() -> int:
    parser = argparse.ArgumentParser(description="Populate 114 Surahs & 6,236 Ayahs into Taffarus SQLite/D1")
    parser.add_argument("--sqlite-db", type=Path, required=True)
    parser.add_argument("--seo-tier", type=int, default=1, choices=[1, 2, 3])
    args = parser.parse_args()

    res = populate_quran_index(args.sqlite_db, seo_tier=args.seo_tier)
    print(json.dumps({"ok": True, **res}, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
