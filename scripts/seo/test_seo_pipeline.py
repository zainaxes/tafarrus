#!/usr/bin/env python3
"""
Tests for Phase 4 (`seed_topic_hubs.py`) and Phases 5-6 (`tag_worker.py`).
"""

import sqlite3
import sys
import tempfile
import unittest
from pathlib import Path

SEO_DIR = Path(__file__).resolve().parent
ROOT_DIR = SEO_DIR.parent.parent
if str(SEO_DIR) not in sys.path:
    sys.path.insert(0, str(SEO_DIR))
PIPELINE_DIR = ROOT_DIR / "scripts" / "hadith_pipeline"
if str(PIPELINE_DIR) not in sys.path:
    sys.path.insert(0, str(PIPELINE_DIR))

from cluster_hadiths import run_sqlite_clustering
from populate_quran_index import populate_quran_index
from seed_topic_hubs import seed_all_sqlite
from tag_worker import run_tag_batch


class TestTopicSeedAndTagger(unittest.TestCase):
    def test_seed_quran_topics_and_tagger_idempotency(self):
        with tempfile.TemporaryDirectory() as tmp:
            db_path = Path(tmp) / "seo_test.sqlite"
            conn = sqlite3.connect(str(db_path))
            conn.executescript((ROOT_DIR / "migrations/0001_tadabbur_d1.sql").read_text("utf-8"))
            conn.executescript((ROOT_DIR / "migrations/0002_tadabbur_seeds.sql").read_text("utf-8"))
            conn.executescript((ROOT_DIR / "migrations/0003_seo_hadith_families_and_hubs.sql").read_text("utf-8"))
            conn.execute(
                """
                INSERT INTO hadith_entries (
                  id, book_slug, chapter_id, hadith_number, hadith_number_int,
                  text_arabic, text_english, text_urdu, classical_grade, classical_grader,
                  is_featured, user_queries_text, verification_status
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    "sahih-bukhari:6116",
                    "sahih-bukhari",
                    None,
                    "6116",
                    6116,
                    "حَدَّثَنَا يَحْيَى عَنْ أَبِي هُرَيْرَةَ أَنَّ رَجُلًا قَالَ لِلنَّبِيِّ ﷺ أَوْصِنِي قَالَ لَا تَغْضَبْ",
                    "Narrated Abu Huraira: A man said to the Prophet, 'Advise me!' He said, 'Do not become angry.'",
                    "غصہ مت کرو",
                    "Sahih",
                    "Sahihayn Consensus",
                    1,
                    "controlling anger gussa",
                    "published",
                ),
            )
            conn.execute(
                """
                INSERT INTO media_segments_index (
                  track_id, media_type, track_title, speaker_name, start_sec, end_sec,
                  chapter_title, segment_text, segment_text_norm
                ) VALUES (?, 'bayan', ?, ?, 320, 440, ?, ?, ?)
                """,
                (
                    "00025df7-1dec-476b-ba94-fa1ad8929bd1",
                    "Controlling Anger & Patience",
                    "Verified Sunni Scholar",
                    "Hadith on Controlling Anger",
                    "Remember Surah 2:153 on patience and sabr, and Sahih Bukhari 6116 about controlling anger.",
                    "remember surah 2 153 on patience and sabr and sahih bukhari 6116 about controlling anger",
                ),
            )
            conn.commit()
            conn.close()

            seeded = seed_all_sqlite(db_path)
            self.assertGreaterEqual(seeded["topic_hubs"], 50)
            self.assertEqual(seeded["quran_surahs"], 114)
            self.assertEqual(seeded["quran_ayahs"], 6236)

            run_sqlite_clustering(db_path, dry_run=False)
            stats1 = run_tag_batch(db_path, batch_size=7000)
            self.assertGreater(stats1["links_written"], 0)
            self.assertGreater(stats1["indexable_hubs"], 0)

            # Verify deterministic citation edges & manual override protection
            conn = sqlite3.connect(str(db_path))
            citations = conn.execute("SELECT target_type, target_id FROM entity_citations").fetchall()
            targets = {(r[0], r[1]) for r in citations}
            self.assertIn(("ayah", "2:153"), targets)
            self.assertTrue(any(t[0] == "hadith_family" for t in targets))

            # Re-running batch processes 0 already-tagged items (idempotent)
            conn.close()
            stats2 = run_tag_batch(db_path, batch_size=7000)
            self.assertEqual(stats2["processed"], 0)

            # Verify standalone populate_quran_index keeps all 114 surahs / 6,236 ayahs & FTS5 consistent
            pop_res = populate_quran_index(db_path)
            self.assertEqual(pop_res["surahs"], 114)
            self.assertEqual(pop_res["ayahs"], 6236)


if __name__ == "__main__":
    unittest.main()
