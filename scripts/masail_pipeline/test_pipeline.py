#!/usr/bin/env python3
"""Unit tests for Phase 4 Masail R2-to-D1/Vectorize Python ingestion pipeline."""

import gzip
import json
import sqlite3
import tempfile
import unittest
from pathlib import Path

from run_masail_ingest import (
    CHAPTER_MAP_PATH,
    D1_MAX_BIND_PARAMETERS,
    MASAIL_D1_BATCH_SIZE,
    ParsedMasla,
    build_masail_batch_upsert_sql,
    build_printed_to_pdf_page_map,
    classify_taxonomy_two_stage,
    extract_manifest_books,
    load_seeded_taxonomy,
    match_hocr_bbox_norm,
    parse_hocr_bytes,
    parse_volume_entries,
    resolve_hocr_meta_key,
    resolve_volume_total_pages,
    score_urdu_ocr_quality,
)


class MasailPipelineTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.parents, cls.subs = load_seeded_taxonomy()
        cls.chapter_map = json.loads(CHAPTER_MAP_PATH.read_text(encoding="utf-8"))

    def test_seeded_taxonomy_has_exact_30_by_5(self) -> None:
        self.assertEqual(len(self.parents), 30)
        self.assertEqual(len(self.subs), 150)
        essential_count = sum(1 for p in self.parents.values() if p["is_essential_topic"] == 1)
        self.assertEqual(essential_count, 8)
        for pslug in self.parents:
            children = [s for s in self.subs.values() if s["parent_slug"] == pslug]
            self.assertEqual(len(children), 5, f"Expected 5 subcategories for {pslug}")

    def test_chapter_map_fk_integrity(self) -> None:
        for book_slug, cfg in self.chapter_map["books"].items():
            for rng in cfg.get("ranges", []):
                cat = rng["category_slug"]
                sub = rng["subcategory_slug"]
                self.assertIn(cat, self.parents, f"Invalid parent in {book_slug}: {cat}")
                self.assertIn(sub, self.subs, f"Invalid sub in {book_slug}: {sub}")
                self.assertEqual(self.subs[sub]["parent_slug"], cat)

    def test_multi_page_splitting_hocr_bbox_and_immutable_ids(self) -> None:
        page_numbers = {
            "pages": [
                {"leafNum": 0, "pageNumber": "303"},
                {"leafNum": 1, "pageNumber": "304"},
            ]
        }
        p2pdf, pdf2p = build_printed_to_pdf_page_map(page_numbers)
        self.assertEqual(p2pdf[303], 1)
        self.assertEqual(pdf2p[2], 304)

        hocr_html = """
        <html><body>
          <div class="ocr_page" title="bbox 0 0 1000 1600">
            <span class="ocr_line" title="bbox 120 400 880 460; x_wconf 95">Mas'ala 1: If blood exits a wound and flows beyond the cut,</span>
            <span class="ocr_line" title="bbox 120 470 860 530; x_wconf 94">Wudu is broken immediately provided that it spreads past the edge.</span>
          </div>
          <div class="ocr_page" title="bbox 0 0 1000 1600">
            <span class="ocr_line" title="bbox 110 140 890 200; x_wconf 96">However, a stationary drop of blood that does not flow does not nullify Wudu.</span>
            <span class="ocr_line" title="bbox 110 340 870 400; x_wconf 95">Mas'ala 2: Deep sleep while reclining on the ground breaks Wudu.</span>
          </div>
        </body></html>
        """.encode("utf-8")

        hocr_pages = parse_hocr_bytes(gzip.compress(hocr_html), is_gzipped=True)
        self.assertEqual(len(hocr_pages), 2)

        djvu_pages = [
            "Mas'ala 1: If blood exits a wound and flows beyond the cut, Wudu is broken immediately provided that it spreads past the edge.",
            "However, a stationary drop of blood that does not flow does not nullify Wudu.\n\nMas'ala 2: Deep sleep while reclining on the ground breaks Wudu.",
        ]

        entries = parse_volume_entries(
            book_slug="bahar-e-shariat-en",
            book_meta={"language": "en", "book_type": "ordered_fiqh"},
            volume_num=1,
            pdf_r2_key="tadabbur/books/bahar-e-shariat-en/v1.pdf",
            page_numbers_json=page_numbers,
            djvu_pages=djvu_pages,
            hocr_pages=hocr_pages,
            chapter_map=self.chapter_map,
            parents=self.parents,
            subs=self.subs,
        )

        self.assertEqual(len(entries), 2)
        first = entries[0]
        self.assertEqual(first.id, "bahar-e-shariat-en-v1-p303-m1")
        self.assertEqual(first.category_slug, "wudu-and-ablution")
        self.assertEqual(first.subcategory_slug, "wudu-nullifiers-and-bleeding")
        self.assertEqual(first.verification_status, "published")
        # Verbatim text spans across the page break without truncating!
        self.assertIn("stationary drop of blood", first.verbatim_text)

        pdf_ref = json.loads(first.pdf_ref_json)
        self.assertEqual(pdf_ref["pdf_page_index"], 1)
        self.assertEqual(pdf_ref["pdf_end_page_index"], 2)
        self.assertEqual(pdf_ref["highlight_bbox_norm"], [0.12, 0.25, 0.88, 0.3312])
        self.assertEqual(pdf_ref["overflow_bbox_norm"], [0.11, 0.0875, 0.89, 0.125])

        second = entries[1]
        self.assertEqual(second.id, "bahar-e-shariat-en-v1-p304-m1")

    def test_urdu_ocr_gate_and_qa_splitting(self) -> None:
        clean_conf, clean_ok = score_urdu_ocr_quality("سوال: کیا بہتا ہوا خون وضو توڑ دیتا ہے؟ جواب: جی ہاں وضو ٹوٹ جاتا ہے۔", 0.91)
        self.assertTrue(clean_ok)
        self.assertGreaterEqual(clean_conf, 0.85)

        noisy_conf, noisy_ok = score_urdu_ocr_quality("سوال: کیا  □ ■ خون وضو توڑتا ہے؟", 0.55)
        self.assertFalse(noisy_ok)
        self.assertLess(noisy_conf, 0.78)

        # Stage 2 constrained classifier keeps low-confidence mixed Fatwa items in valid FK pairs
        cat, sub, conf, stage = classify_taxonomy_two_stage(
            book_slug="fatawa-amjadiyya-ur",
            volume=1,
            printed_page=42,
            verbatim_text="سوال: ambiguous miscellaneous inquiry without clear keywords",
            chapter_map=self.chapter_map,
            parents=self.parents,
            subs=self.subs,
        )
        self.assertIn(cat, self.parents)
        self.assertIn(sub, self.subs)
        self.assertEqual(self.subs[sub]["parent_slug"], cat)
        self.assertLess(conf, 0.75)
        self.assertTrue(stage.startswith("stage2"))

    def test_manifest_dict_and_list_normalization_and_hocr_key(self) -> None:
        # Exact dict-shaped manifest emitted by scripts/sync_masail_to_r2.py
        dict_manifest = {
            "updated_at": 1730000000,
            "books": {
                "bahar-e-shariat-en": {
                    "slug": "bahar-e-shariat-en",
                    "title": "Bahar-e-Shariat (English)",
                    "lang": "en",
                    "archive_identifier": "bahar-e-shariat-english",
                    "volumes": [
                        {
                            "volume": 1,
                            "r2_key": "tadabbur/books/bahar-e-shariat-en/vol_01.pdf",
                            "total_pdf_pages": 412,
                            "meta_keys": {
                                "page_numbers": "tadabbur/books_meta/bahar-e-shariat-en/vol_01_page_numbers",
                                "djvu_txt": "tadabbur/books_meta/bahar-e-shariat-en/vol_01_djvu_txt",
                                "hocr_html": "tadabbur/books_meta/bahar-e-shariat-en/vol_01_hocr_html.gz",
                            },
                        }
                    ],
                }
            },
        }
        books = extract_manifest_books(dict_manifest)
        self.assertEqual(len(books), 1)
        self.assertEqual(books[0]["slug"], "bahar-e-shariat-en")
        self.assertEqual(books[0]["title"], "Bahar-e-Shariat (English)")
        self.assertEqual(books[0]["lang"], "en")

        vol = books[0]["volumes"][0]
        self.assertEqual(resolve_volume_total_pages(vol), 412)
        self.assertEqual(
            resolve_hocr_meta_key(vol["meta_keys"]),
            "tadabbur/books_meta/bahar-e-shariat-en/vol_01_hocr_html.gz",
        )
        self.assertEqual(
            resolve_hocr_meta_key({"hocr_html_gz": "k1.gz"}),
            "k1.gz",
        )

        # List-shaped manifest also supported
        list_manifest = {"books": [books[0]]}
        self.assertEqual(len(extract_manifest_books(list_manifest)), 1)

    def test_batched_masail_upsert_sql_and_sqlite_execution(self) -> None:
        sample_entries = [
            ParsedMasla(
                id=f"bahar-e-shariat-en-v1-p10-m{i}",
                book_slug="bahar-e-shariat-en",
                language="en",
                category_slug="wudu-and-ablution",
                subcategory_slug="wudu-nullifiers-and-bleeding",
                title_en=f"Wudu ruling {i}",
                title_ur=None,
                ruling_tag="fard",
                short_answer_en=f"Short answer {i}",
                short_answer_ur=None,
                verbatim_text=f"Mas'ala {i}: Flowing blood nullifies wudu.",
                conditions_json="[]",
                user_questions_text="wudu blood",
                is_essential=1,
                pdf_ref_json='{"volume":1,"pdf_page_index":10}',
                ocr_confidence=0.95,
                verification_status="published",
                content_sha256="a" * 64,
            )
            for i in range(1, MASAIL_D1_BATCH_SIZE + 1)
        ]

        sql, params = build_masail_batch_upsert_sql(sample_entries)
        self.assertLessEqual(len(params), D1_MAX_BIND_PARAMETERS)
        self.assertEqual(sql.count("unixepoch()"), len(sample_entries) + 1)

        # Reject oversized batch that would breach D1's 100-parameter ceiling
        with self.assertRaises(ValueError):
            build_masail_batch_upsert_sql(sample_entries + [sample_entries[0]])

        # Execute generated multi-row SQL against real SQLite with migrations 0001 + 0002
        repo_root = Path(__file__).resolve().parents[2]
        conn = sqlite3.connect(":memory:")
        conn.execute("PRAGMA foreign_keys = ON;")
        conn.executescript((repo_root / "migrations" / "0001_tadabbur_d1.sql").read_text(encoding="utf-8"))
        conn.executescript((repo_root / "migrations" / "0002_tadabbur_seeds.sql").read_text(encoding="utf-8"))
        conn.execute(
            """INSERT INTO masail_books (
              slug, title_en, language, madhab, book_priority, total_volumes, volumes_manifest_json, is_verified
            ) VALUES ('bahar-e-shariat-en', 'Bahar-e-Shariat (English)', 'en', 'hanafi', 1, 1, '[]', 1)"""
        )
        conn.execute(sql, params)
        count = conn.execute("SELECT COUNT(*) FROM masail_entries").fetchone()[0]
        self.assertEqual(count, len(sample_entries))
        # Idempotent re-execution updates cleanly without duplicates
        conn.execute(sql, params)
        count_after = conn.execute("SELECT COUNT(*) FROM masail_entries").fetchone()[0]
        self.assertEqual(count_after, len(sample_entries))
        conn.close()


if __name__ == "__main__":
    unittest.main()
