# Phase 4 — Multilingual Closed Topic Taxonomy

**Seed File:** [topic_hubs_seed.json](../../scripts/seo/topic_hubs_seed.json)
**Seeder Script:** [seed_topic_hubs.py](../../scripts/seo/seed_topic_hubs.py)

---

## Taxonomy Architecture

- **112+ Distinct Reviewed Topic Hubs** spanning 8 groups:
  - `aqeedah_foundations` (Azmat-e-Mustafa ﷺ, Ahl-ul-Bayt & Sahabah, Awliya/Tawassul/Tabarruk, Al-Sawad al-A'zam, Seerah Lessons)
  - `faith` (Iman & Niyyah, Tawheed, Taqwa, Tawakkul, Ikhlas, Tawbah, Istighfar, Yaqeen, Mahabbah, Qadr, Al-Asma al-Husna, Prophetic Stories)
  - `worship` (Taharah & Salah, Wudu, Fajr, Tahajjud, Jummah, Durood Sharif, Istikhara, Sawm, Ramadan & Zakat, Hajj & Umrah, Duas & Azkar, Ayatul Kursi, Khushu, Masjid, Adhan, Sunnah Rawatib, Duha, Witr, Tarawih, I'tikaf, Sadaqah al-Fitr, Qurbani, Janazah, Tasbih Fatimah, Ayyam al-Beed)
  - `character` (Sabr, Controlling Anger, Shukr, Honesty, Mercy, Humility, Backbiting, Envy, Forgiving Others, Akhlaq, Charity, Seeking Knowledge, Haya, Amanah, Justice, Lowering Gaze, Avoiding Suspicion, Hospitality, Respecting Elders, Halal & Tayyib Food, Cleanliness & Fitrah)
  - `family_society` (Rights of Parents, Marriage/Nikah, Husband & Wife, Raising Children, Silat al-Rahim, Neighbours, Brotherhood, Aqiqah, Orphans & Widows, Reconciling Disputes, Marital Conflict & Dignity, Honor of Women)
  - `life_hardship` (Halal Rizq, Anxiety & Grief, Hardship/2:286, Illness & Shifa, Debt Relief & Qana'ah, Hope in Allah's Mercy, Travel Duas, Morning/Evening Protection, Sleep & Dreams, Barakah in Time, Overcoming Fear, Helping Others, Trials of Wealth/Poverty)
  - `afterlife` (Death, Grave/Barzakh, Day of Judgment, Paradise, Hellfire Protection, Shafa'ah, Hawd al-Kawthar, Angels)
  - `seasonal` (Laylatul Qadr, Eid al-Fitr & Eid al-Adha, Dhul Hijjah & Arafah, Muharram & Ashura, Rabi al-Awwal, Sha'ban & Shab-e-Barat, Isra wal-Mi'raj)
- **Anti-Cannibalization Guard**: `check_hub_cannibalization()` blocks any overlapping hub pairs (`>= 0.85` token Jaccard) prior to DB seeding.
- **Multilingual Aliases**: Every hub includes English, Roman Urdu, Urdu script, and Arabic search terms indexed into `topic_hubs_fts`.
