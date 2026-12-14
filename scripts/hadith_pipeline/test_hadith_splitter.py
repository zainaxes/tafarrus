#!/usr/bin/env python3
"""
Tests for Phase 2 (`arabic_normalizer.py`) and Phase 3 (`hadith_splitter.py` & `cluster_hadiths.py`).
"""

import sqlite3
import sys
import tempfile
import unittest
from pathlib import Path

PIPELINE_DIR = Path(__file__).resolve().parent
ROOT_DIR = PIPELINE_DIR.parent.parent
if str(PIPELINE_DIR) not in sys.path:
    sys.path.insert(0, str(PIPELINE_DIR))

from arabic_normalizer import normalize_arabic_dedup, normalize_arabic_search
from cluster_hadiths import cluster_hadith_corpus, run_sqlite_clustering
from hadith_splitter import split_hadith


class TestArabicNormalizerAndSplitter(unittest.TestCase):
    def test_diacritic_and_variant_normalization_preserves_display(self):
        raw = "تَشْكِيلٌ وَأَخْبَرَنَا إِبْرَاهِيمُ ٱلْأَعْلَىٰ ١٢٣"
        norm = normalize_arabic_search(raw)
        self.assertEqual(norm, "تشكيل واخبرنا ابراهيم الاعلي 123")
        # Ensure original string was never mutated
        self.assertIn("َ", raw)

    def test_bukhari_anger_prophetic_boundary(self):
        raw = (
            "حَدَّثَنَا يَحْيَى بْنُ يُوسُفَ أَخْبَرَنَا أَبُو بَكْرٍ عَنْ أَبِي هُرَيْرَةَ "
            "رَضِيَ اللَّهُ عَنْهُ أَنَّ رَجُلًا قَالَ لِلنَّبِيِّ صَلَّى اللَّهُ عَلَيْهِ وَسَلَّمَ "
            "أَوْصِنِي قَالَ لَا تَغْضَبْ فَرَدَّدَ مِرَارًا قَالَ لَا تَغْضَبْ"
        )
        res = split_hadith(raw, "sahih-bukhari")
        self.assertFalse(res.is_stub_narration)
        self.assertEqual(res.confidence, "high")
        self.assertIn("يَحْيَى بْنُ يُوسُفَ", res.isnad_ar)
        self.assertIn("لَا تَغْضَبْ", res.matn_ar)
        self.assertNotIn("يَحْيَى", res.matn_ar)

    def test_bukhari_companion_narrative_opening(self):
        raw = (
            "حَدَّثَنَا يَحْيَى بْنُ بُكَيْرٍ قَالَ حَدَّثَنَا اللَّيْثُ عَنْ عُقَيْلٍ "
            "عَنْ عَائِشَةَ أُمِّ الْمُؤْمِنِينَ أَنَّهَا قَالَتْ أَوَّلُ مَا بُدِئَ بِهِ "
            "رَسُولُ اللَّهِ صَلَّى اللَّهُ عَلَيْهِ وَسَلَّمَ مِنَ الْوَحْيِ الرُّؤْيَا الصَّالِحَةُ"
        )
        res = split_hadith(raw, "sahih-bukhari")
        self.assertEqual(res.split_method, "companion_narrative_opening")
        self.assertTrue(res.matn_ar.startswith("أَوَّلُ مَا بُدِئَ"))

    def test_muslim_tahwil_pure_stub_and_ziyadah(self):
        pure_stub = (
            "وَحَدَّثَنَا أَبُو بَكْرِ بْنُ أَبِي شَيْبَةَ حَدَّثَنَا ابْنُ عُيَيْنَةَ ح "
            "وَحَدَّثَنِي مُحَمَّدُ بْنُ رَافِعٍ عَنْ جَابِرٍ بِهَذَا الْإِسْنَادِ مِثْلَهُ"
        )
        r1 = split_hadith(pure_stub, "sahih-muslim")
        self.assertTrue(r1.is_stub_narration)
        self.assertEqual(r1.stub_type, "pure_stub")
        self.assertEqual(r1.matn_ar, "")

        ziyadah_stub = (
            "حَدَّثَنِي حَرْمَلَةُ عَنْ أَبِي هُرَيْرَةَ عَنِ النَّبِيِّ صَلَّى اللَّهُ عَلَيْهِ وَسَلَّمَ "
            "بِمِثْلِهِ غَيْرَ أَنَّهُ قَالَ فَلْيَتَوَضَّأْ"
        )
        r2 = split_hadith(ziyadah_stub, "sahih-muslim")
        self.assertTrue(r2.is_stub_narration)
        self.assertEqual(r2.stub_type, "stub_with_ziyadah")
        self.assertIn("فَلْيَتَوَضَّأْ", r2.matn_ar)

    def test_tirmidhi_footer_extraction_and_false_positive_stub_guard(self):
        tirmidhi = (
            "حَدَّثَنَا قُتَيْبَةُ عَنْ أَبِي هُرَيْرَةَ قَالَ قَالَ رَسُولُ اللَّهِ صَلَّى اللَّهُ عَلَيْهِ وَسَلَّمَ "
            "الْمُؤْمِنُ الْقَوِيُّ خَيْرٌ وَأَحَبُّ إِلَى اللَّهِ مِنَ الْمُؤْمِنِ الضَّعِيفِ "
            "قَالَ أَبُو عِيسَى هَذَا حَدِيثٌ حَسَنٌ صَحِيحٌ"
        )
        r_t = split_hadith(tirmidhi, "jami-tirmidhi")
        self.assertIn("قَالَ أَبُو عِيسَى", r_t.tail_commentary_ar)
        self.assertNotIn("أَبُو عِيسَى", r_t.matn_ar)

        full_with_bimithlihi = (
            "حَدَّثَنَا مُحَمَّدٌ عَنْ أَبِي هُرَيْرَةَ قَالَ قَالَ رَسُولُ اللَّهِ ﷺ "
            "مَنْ سَنَّ فِي الْإِسْلَامِ سُنَّةً حَسَنَةً فَعُمِلَ بِهَا بَعْدَهُ كُتِبَ لَهُ مِثْلُ أَجْرِ مَنْ عَمِلَ بِهَا "
            "وَلَا يَنْقُصُ مِنْ أُجُورِهِمْ شَيْءٌ بِمِثْلِهِ"
        )
        r_f = split_hadith(full_with_bimithlihi, "sahih-muslim")
        self.assertFalse(r_f.is_stub_narration)

    def test_clustering_groups_same_matn_and_separates_distinct_rulings(self):
        rows = [
            {
                "id": "sahih-bukhari:1",
                "book_slug": "sahih-bukhari",
                "chapter_id": "sahih-bukhari-ch-1",
                "hadith_number": "1",
                "hadith_number_int": 1,
                "text_arabic": "حَدَّثَنَا الْحُمَيْدِيُّ عَنْ عُمَرَ قَالَ سَمِعْتُ رَسُولَ اللَّهِ ﷺ يَقُولُ إِنَّمَا الأَعْمَالُ بِالنِّيَّاتِ وَإِنَّمَا لِكُلِّ امْرِئٍ مَا نَوَى فَمَنْ كَانَتْ هِجْرَتُهُ إِلَى دُنْيَا يُصِيبُهَا أَوْ إِلَى امْرَأَةٍ يَنْكِحُهَا فَهِجْرَتُهُ إِلَى مَا هَاجَرَ إِلَيْهِ",
                "text_english": "Actions are judged by intentions...",
                "text_urdu": "اعمال کا دارومدار نیتوں پر ہے",
                "classical_grade": "Sahih",
                "portion_tag": "everyday_sunnah",
                "is_featured": 1,
                "narrative_title_en": "Actions Are Judged By Intentions",
            },
            {
                "id": "sahih-muslim:1907",
                "book_slug": "sahih-muslim",
                "chapter_id": "sahih-muslim-ch-33",
                "hadith_number": "1907",
                "hadith_number_int": 1907,
                "text_arabic": "حَدَّثَنَا يَحْيَى بْنُ يَحْيَى عَنْ عُمَرَ قَالَ قَالَ رَسُولُ اللَّهِ ﷺ إِنَّمَا الأَعْمَالُ بِالنِّيَّاتِ وَإِنَّمَا لِكُلِّ امْرِئٍ مَا نَوَى فَمَنْ كَانَتْ هِجْرَتُهُ إِلَى دُنْيَا يُصِيبُهَا أَوْ امْرَأَةٍ يَنْكِحُهَا فَهِجْرَتُهُ إِلَى مَا هَاجَرَ إِلَيْهِ",
                "text_english": "Actions are by intentions...",
                "text_urdu": "اعمال کا دارومدار نیت پر ہے",
                "classical_grade": "Sahih",
                "portion_tag": None,
                "is_featured": 0,
            },
            {
                "id": "sahih-muslim:1907b",
                "book_slug": "sahih-muslim",
                "chapter_id": "sahih-muslim-ch-33",
                "hadith_number": "1907b",
                "hadith_number_int": 1907,
                "text_arabic": "وَحَدَّثَنَا مُحَمَّدُ بْنُ الْمُثَنَّى بِهَذَا الْإِسْنَادِ مِثْلَهُ",
                "text_english": None,
                "text_urdu": None,
                "classical_grade": "Sahih",
                "portion_tag": None,
                "is_featured": 0,
            },
            {
                # Distinct ruling (controlling anger) — must NOT merge into intentions cluster!
                "id": "sahih-bukhari:6116",
                "book_slug": "sahih-bukhari",
                "chapter_id": "sahih-bukhari-ch-78",
                "hadith_number": "6116",
                "hadith_number_int": 6116,
                "text_arabic": "حَدَّثَنَا يَحْيَى بْنُ يُوسُفَ عَنْ أَبِي هُرَيْرَةَ أَنَّ رَجُلًا قَالَ لِلنَّبِيِّ ﷺ أَوْصِنِي قَالَ لَا تَغْضَبْ فَرَدَّدَ مِرَارًا قَالَ لَا تَغْضَبْ",
                "text_english": "Do not become angry.",
                "text_urdu": "غصہ مت کرو",
                "classical_grade": "Sahih",
                "portion_tag": "everyday_sunnah",
                "is_featured": 1,
                "narrative_title_en": "Hadith on Controlling Anger",
            },
        ]

        out = cluster_hadith_corpus(rows)
        by_id = {u["id"]: u for u in out.entry_updates}

        # Intentions Bukhari & Muslim share a family; Bukhari wins primary lead
        self.assertEqual(by_id["sahih-bukhari:1"]["canonical_role"], "primary")
        self.assertEqual(by_id["sahih-muslim:1907"]["canonical_role"], "duplicate_chain")
        self.assertEqual(by_id["sahih-bukhari:1"]["family_id"], by_id["sahih-muslim:1907"]["family_id"])
        # Stub links to its parent Muslim 1907 and inherits family_id
        self.assertEqual(by_id["sahih-muslim:1907b"]["canonical_role"], "stub_parent")
        self.assertEqual(by_id["sahih-muslim:1907b"]["stub_parent_id"], "sahih-muslim:1907")
        self.assertEqual(by_id["sahih-muslim:1907b"]["family_id"], by_id["sahih-bukhari:1"]["family_id"])
        # Distinct anger hadith stays separate!
        self.assertNotEqual(by_id["sahih-bukhari:6116"]["family_id"], by_id["sahih-bukhari:1"]["family_id"])

        # Verify rejected_split blocks merge
        out_split = cluster_hadith_corpus(
            rows,
            rejected_pairs={("sahih-bukhari:1", "sahih-muslim:1907")},
        )
        split_by_id = {u["id"]: u for u in out_split.entry_updates}
        self.assertNotEqual(
            split_by_id["sahih-bukhari:1"]["family_id"],
            split_by_id["sahih-muslim:1907"]["family_id"],
        )

    def test_sqlite_clustering_end_to_end(self):
        with tempfile.TemporaryDirectory() as tmp:
            db_path = Path(tmp) / "test_hadith.sqlite"
            conn = sqlite3.connect(str(db_path))
            conn.executescript((ROOT_DIR / "migrations/0001_tadabbur_d1.sql").read_text("utf-8"))
            conn.executescript((ROOT_DIR / "migrations/0002_tadabbur_seeds.sql").read_text("utf-8"))
            conn.executescript((ROOT_DIR / "migrations/0003_seo_hadith_families_and_hubs.sql").read_text("utf-8"))
            conn.execute(
                """
                INSERT INTO hadith_entries (
                  id, book_slug, chapter_id, hadith_number, hadith_number_int,
                  text_arabic, text_english, classical_grade, classical_grader,
                  is_featured, verification_status
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    "sahih-bukhari:6116",
                    "sahih-bukhari",
                    None,
                    "6116",
                    6116,
                    "حَدَّثَنَا يَحْيَى عَنْ أَبِي هُرَيْرَةَ أَنَّ رَجُلًا قَالَ لِلنَّبِيِّ ﷺ أَوْصِنِي قَالَ لَا تَغْضَبْ",
                    "Do not become angry.",
                    "Sahih",
                    "Sahihayn Consensus",
                    1,
                    "published",
                ),
            )
            conn.commit()
            conn.close()

            stats = run_sqlite_clustering(db_path, dry_run=False)
            self.assertGreaterEqual(stats["families_created"], 1)


if __name__ == "__main__":
    unittest.main()
