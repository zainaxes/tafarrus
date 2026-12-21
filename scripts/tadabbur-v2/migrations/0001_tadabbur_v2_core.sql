PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS sources (
  id TEXT PRIMARY KEY NOT NULL,
  registry_key TEXT UNIQUE NOT NULL,
  publisher TEXT,
  edition TEXT,
  original_url TEXT,
  archive_id TEXT,
  raw_r2_key TEXT,
  license TEXT,
  sha256 TEXT CHECK(length(sha256)=64 AND sha256 NOT GLOB '*[^a-f0-9]*'),
  CHECK(coalesce(nullif(original_url,''),nullif(archive_id,''),nullif(raw_r2_key,'')) IS NOT NULL)
);
CREATE TABLE IF NOT EXISTS entities (
  canonical_id TEXT PRIMARY KEY NOT NULL,
  domain TEXT NOT NULL,
  work_slug TEXT NOT NULL,
  source_registry_id TEXT NOT NULL REFERENCES sources(id),
  original_text TEXT,
  title TEXT NOT NULL CHECK(length(trim(title))>0),
  canonical_path TEXT NOT NULL UNIQUE CHECK(canonical_path GLOB '/[a-z]*' AND instr(canonical_path,'?')=0),
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','published','withdrawn')),
  CHECK(substr(canonical_id,1,instr(canonical_id,':')-1)=domain)
);
CREATE INDEX IF NOT EXISTS entities_work ON entities(domain,work_slug,status);
CREATE TRIGGER IF NOT EXISTS immutable_identity BEFORE UPDATE OF canonical_id,domain,work_slug ON entities
WHEN OLD.canonical_id<>NEW.canonical_id OR OLD.domain<>NEW.domain OR OLD.work_slug<>NEW.work_slug
BEGIN SELECT RAISE(ABORT,'Immutable canonical identity'); END;

CREATE TABLE IF NOT EXISTS editions (
  id TEXT PRIMARY KEY NOT NULL,
  domain TEXT NOT NULL, work_slug TEXT NOT NULL,
  source_registry_id TEXT NOT NULL REFERENCES sources(id),
  kind TEXT NOT NULL CHECK(length(trim(kind))>0),
  lang_code TEXT NOT NULL, script TEXT NOT NULL,
  direction TEXT NOT NULL CHECK(direction IN ('rtl','ltr')),
  title TEXT NOT NULL, translator_or_author TEXT, publisher TEXT, tradition TEXT,
  license_status TEXT NOT NULL DEFAULT 'unknown', pack_r2_key TEXT,
  content_sha256 TEXT NOT NULL CHECK(length(content_sha256)=64 AND content_sha256 NOT GLOB '*[^a-f0-9]*'),
  version TEXT NOT NULL, is_default INTEGER NOT NULL DEFAULT 0 CHECK(is_default IN (0,1)),
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','published','withdrawn')),
  CHECK(id LIKE 'edition:%' AND length(trim(lang_code))>=2)
);
CREATE UNIQUE INDEX IF NOT EXISTS default_edition ON editions(domain,work_slug,kind,lang_code,script)
WHERE is_default=1 AND status='published';
CREATE TABLE IF NOT EXISTS localized_texts (
  canonical_id TEXT NOT NULL REFERENCES entities(canonical_id),
  edition_id TEXT NOT NULL REFERENCES editions(id),
  text TEXT NOT NULL CHECK(length(trim(text))>0),
  normalized TEXT NOT NULL,
  citation TEXT NOT NULL CHECK(length(trim(citation))>0),
  content_sha256 TEXT NOT NULL CHECK(length(content_sha256)=64 AND content_sha256 NOT GLOB '*[^a-f0-9]*'),
  PRIMARY KEY(canonical_id,edition_id)
);
CREATE INDEX IF NOT EXISTS texts_by_edition ON localized_texts(edition_id,canonical_id);
CREATE TRIGGER IF NOT EXISTS texts_identity BEFORE INSERT ON localized_texts
WHEN NOT EXISTS (SELECT 1 FROM entities e JOIN editions d USING(domain,work_slug)
                 WHERE e.canonical_id=NEW.canonical_id AND d.id=NEW.edition_id)
BEGIN SELECT RAISE(ABORT,'Edition belongs to another work'); END;
CREATE TRIGGER IF NOT EXISTS immutable_text_identity BEFORE UPDATE OF canonical_id,edition_id ON localized_texts
WHEN NEW.canonical_id<>OLD.canonical_id OR NEW.edition_id<>OLD.edition_id
BEGIN SELECT RAISE(ABORT,'Immutable text identity'); END;

CREATE TABLE IF NOT EXISTS verification_passports (
  canonical_id TEXT NOT NULL, edition_id TEXT NOT NULL,
  source_verified INTEGER NOT NULL DEFAULT 0 CHECK(source_verified IN (0,1)),
  identity_verified INTEGER NOT NULL DEFAULT 0 CHECK(identity_verified IN (0,1)),
  integrity_verified INTEGER NOT NULL DEFAULT 0 CHECK(integrity_verified IN (0,1)),
  rights_verified INTEGER NOT NULL DEFAULT 0 CHECK(rights_verified IN (0,1)),
  scholarly_reviewed INTEGER NOT NULL DEFAULT 0 CHECK(scholarly_reviewed IN (0,1)),
  content_sha256 TEXT NOT NULL, reviewer_name TEXT, reviewed_at TEXT, notes TEXT,
  PRIMARY KEY(canonical_id,edition_id),
  FOREIGN KEY(canonical_id,edition_id) REFERENCES localized_texts(canonical_id,edition_id),
  CHECK(scholarly_reviewed=0 OR (length(trim(coalesce(reviewer_name,'')))>0 AND reviewed_at IS NOT NULL))
);
CREATE TABLE IF NOT EXISTS corrections_log (
  id INTEGER PRIMARY KEY, canonical_id TEXT NOT NULL, edition_id TEXT NOT NULL,
  previous_sha256 TEXT NOT NULL, replacement_sha256 TEXT NOT NULL, reason TEXT NOT NULL,
  reviewer TEXT NOT NULL, corrected_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(canonical_id,edition_id) REFERENCES localized_texts(canonical_id,edition_id)
);
CREATE TRIGGER IF NOT EXISTS corrections_no_update BEFORE UPDATE ON corrections_log
BEGIN SELECT RAISE(ABORT,'Corrections are append-only'); END;
CREATE TRIGGER IF NOT EXISTS corrections_no_delete BEFORE DELETE ON corrections_log
BEGIN SELECT RAISE(ABORT,'Corrections are append-only'); END;
CREATE TRIGGER IF NOT EXISTS text_requires_correction BEFORE UPDATE ON localized_texts
WHEN (OLD.text<>NEW.text OR OLD.content_sha256<>NEW.content_sha256) AND
  (OLD.content_sha256=NEW.content_sha256 OR NOT EXISTS(
    SELECT 1 FROM corrections_log WHERE canonical_id=OLD.canonical_id AND edition_id=OLD.edition_id
    AND previous_sha256=OLD.content_sha256 AND replacement_sha256=NEW.content_sha256))
BEGIN SELECT RAISE(ABORT,'Record a correction first'); END;

CREATE TABLE IF NOT EXISTS quran_surahs (
  surah INTEGER PRIMARY KEY CHECK(surah BETWEEN 1 AND 114),
  name_ar TEXT NOT NULL, ayah_count INTEGER NOT NULL CHECK(ayah_count>0),
  revelation_place TEXT, revelation_order INTEGER, ruku_count INTEGER
);
CREATE TABLE IF NOT EXISTS quran_ayahs (
  canonical_id TEXT PRIMARY KEY NOT NULL REFERENCES entities(canonical_id),
  surah INTEGER NOT NULL REFERENCES quran_surahs(surah), ayah INTEGER NOT NULL CHECK(ayah>0),
  juz INTEGER CHECK(juz BETWEEN 1 AND 30), manzil INTEGER, hizb INTEGER, ruku INTEGER,
  sajdah_hanafi INTEGER, UNIQUE(surah,ayah), CHECK(canonical_id='quran:'||surah||':'||ayah)
);
CREATE TABLE IF NOT EXISTS quran_words (
  canonical_id TEXT PRIMARY KEY NOT NULL REFERENCES entities(canonical_id),
  ayah_id TEXT NOT NULL REFERENCES quran_ayahs(canonical_id), position INTEGER NOT NULL CHECK(position>0),
  waqf_before TEXT, waqf_after TEXT, CHECK(canonical_id=ayah_id||':w'||position)
);
CREATE VIEW IF NOT EXISTS quran_editions AS SELECT * FROM editions WHERE domain='quran';
CREATE VIEW IF NOT EXISTS quran_ayah_texts AS SELECT t.* FROM localized_texts t JOIN quran_ayahs USING(canonical_id);
CREATE TABLE IF NOT EXISTS quran_tafsir_entries (
  edition_id TEXT NOT NULL REFERENCES editions(id), surah INTEGER NOT NULL,
  first_ayah INTEGER NOT NULL, last_ayah INTEGER NOT NULL CHECK(last_ayah>=first_ayah),
  canonical_id TEXT NOT NULL, PRIMARY KEY(edition_id,surah,first_ayah),
  FOREIGN KEY(surah,first_ayah) REFERENCES quran_ayahs(surah,ayah),
  FOREIGN KEY(surah,last_ayah) REFERENCES quran_ayahs(surah,ayah),
  FOREIGN KEY(canonical_id,edition_id) REFERENCES localized_texts(canonical_id,edition_id),
  CHECK(canonical_id='quran:'||surah||':'||first_ayah)
);
CREATE TRIGGER IF NOT EXISTS tafsir_no_overlap BEFORE INSERT ON quran_tafsir_entries
WHEN EXISTS (SELECT 1 FROM quran_tafsir_entries t WHERE t.edition_id=NEW.edition_id AND t.surah=NEW.surah
  AND NEW.first_ayah<=t.last_ayah AND NEW.last_ayah>=t.first_ayah
  AND (t.first_ayah<>NEW.first_ayah OR t.last_ayah<>NEW.last_ayah))
BEGIN SELECT RAISE(ABORT,'Ambiguous Tafseer range'); END;
CREATE TABLE IF NOT EXISTS quran_audio_timings (
  canonical_id TEXT NOT NULL REFERENCES quran_words(canonical_id), edition_id TEXT NOT NULL REFERENCES editions(id),
  audio_key TEXT NOT NULL, start_ms INTEGER NOT NULL CHECK(start_ms>=0), end_ms INTEGER NOT NULL CHECK(end_ms>start_ms),
  PRIMARY KEY(canonical_id,edition_id)
);

CREATE TABLE IF NOT EXISTS hadith_collections (slug TEXT PRIMARY KEY NOT NULL, title TEXT NOT NULL, author TEXT);
CREATE TABLE IF NOT EXISTS hadith_chapters (
  id TEXT PRIMARY KEY NOT NULL, collection_slug TEXT NOT NULL REFERENCES hadith_collections(slug),
  number INTEGER NOT NULL, title TEXT NOT NULL, UNIQUE(collection_slug,number), UNIQUE(collection_slug,id)
);
CREATE TABLE IF NOT EXISTS hadith_families (
  id TEXT PRIMARY KEY NOT NULL CHECK(id GLOB 'hadith_family:?*'),
  primary_id TEXT UNIQUE NOT NULL REFERENCES entities(canonical_id)
);
CREATE TABLE IF NOT EXISTS hadith_entries (
  canonical_id TEXT PRIMARY KEY NOT NULL REFERENCES entities(canonical_id),
  collection_slug TEXT NOT NULL REFERENCES hadith_collections(slug), chapter_id TEXT,
  canonical_num TEXT NOT NULL, family_id TEXT REFERENCES hadith_families(id),
  isnad_ar TEXT, matn_ar TEXT NOT NULL CHECK(length(trim(matn_ar))>0), matn_norm TEXT NOT NULL,
  classical_grade TEXT, grader TEXT, FOREIGN KEY(collection_slug,chapter_id) REFERENCES hadith_chapters(collection_slug,id),
  CHECK(canonical_id='hadith:'||collection_slug||':'||canonical_num)
);
CREATE INDEX IF NOT EXISTS hadith_family_entries ON hadith_entries(family_id);
CREATE VIEW IF NOT EXISTS hadith_edition_texts AS SELECT t.* FROM localized_texts t JOIN hadith_entries USING(canonical_id);

CREATE TABLE IF NOT EXISTS masail_books (slug TEXT PRIMARY KEY NOT NULL,title TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS masail_categories (slug TEXT PRIMARY KEY NOT NULL,title TEXT NOT NULL,parent TEXT REFERENCES masail_categories(slug));
CREATE TABLE IF NOT EXISTS masail_entries (
  canonical_id TEXT PRIMARY KEY NOT NULL REFERENCES entities(canonical_id),
  book_slug TEXT NOT NULL REFERENCES masail_books(slug), category TEXT REFERENCES masail_categories(slug),
  volume INTEGER NOT NULL,page INTEGER NOT NULL,seq INTEGER NOT NULL, ruling_tag TEXT, conditions TEXT,
  verbatim TEXT NOT NULL, pdf_r2_key TEXT NOT NULL, bbox TEXT CHECK(json_valid(bbox)),
  CHECK(canonical_id='masail:'||book_slug||':v'||volume||':p'||page||':m'||seq)
);
CREATE VIEW IF NOT EXISTS masail_edition_texts AS SELECT t.* FROM localized_texts t JOIN masail_entries USING(canonical_id);
CREATE TABLE IF NOT EXISTS books_works (
  canonical_id TEXT PRIMARY KEY NOT NULL REFERENCES entities(canonical_id), author TEXT, original_language TEXT
);
CREATE TABLE IF NOT EXISTS books_editions (
  edition_id TEXT PRIMARY KEY NOT NULL REFERENCES editions(id), work_id TEXT NOT NULL REFERENCES books_works(canonical_id),
  pdf_r2_key TEXT, cover_r2_key TEXT, pdf_url TEXT, bucket TEXT
);
CREATE TABLE IF NOT EXISTS books_chapters (
  id TEXT PRIMARY KEY NOT NULL, edition_id TEXT NOT NULL REFERENCES books_editions(edition_id), title TEXT NOT NULL, first_page INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS books_pages (
  id INTEGER PRIMARY KEY, edition_id TEXT NOT NULL REFERENCES books_editions(edition_id), page INTEGER NOT NULL,
  text TEXT NOT NULL, scan_ref TEXT NOT NULL, UNIQUE(edition_id,page)
);
CREATE TABLE IF NOT EXISTS ibadah_categories (slug TEXT PRIMARY KEY NOT NULL,title TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS ibadah_entries (
  canonical_id TEXT PRIMARY KEY NOT NULL REFERENCES entities(canonical_id),
  kind TEXT NOT NULL CHECK(kind IN ('guide','dua','dhikr')), category TEXT REFERENCES ibadah_categories(slug),
  transliteration TEXT, media_key TEXT, start_ms INTEGER, end_ms INTEGER,
  CHECK(canonical_id GLOB 'ibadah:'||kind||':?*')
);
CREATE TABLE IF NOT EXISTS names_entries (
  canonical_id TEXT PRIMARY KEY NOT NULL REFERENCES entities(canonical_id),origin TEXT,script TEXT,gender TEXT,tier TEXT
);
CREATE TABLE IF NOT EXISTS halal_ingredients (
  canonical_id TEXT PRIMARY KEY NOT NULL REFERENCES entities(canonical_id),code TEXT UNIQUE, classification TEXT
);
CREATE TABLE IF NOT EXISTS scanner_packs (
  version TEXT PRIMARY KEY NOT NULL,manifest_r2_key TEXT NOT NULL,sha256 TEXT NOT NULL,source_registry_id TEXT NOT NULL REFERENCES sources(id)
);
