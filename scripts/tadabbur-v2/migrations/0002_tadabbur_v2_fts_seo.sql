CREATE TABLE IF NOT EXISTS corpus_releases (
  version TEXT PRIMARY KEY NOT NULL, manifest_sha256 TEXT NOT NULL,
  published_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, active INTEGER NOT NULL DEFAULT 0 CHECK(active IN (0,1))
);
CREATE UNIQUE INDEX IF NOT EXISTS active_corpus ON corpus_releases(active) WHERE active=1;
CREATE TABLE IF NOT EXISTS indexnow_queue (
  path TEXT PRIMARY KEY NOT NULL, version TEXT NOT NULL REFERENCES corpus_releases(version),
  queued_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, sent_at TEXT, attempts INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS search_documents (
  id INTEGER PRIMARY KEY, canonical_id TEXT NOT NULL, edition_id TEXT NOT NULL, normalized TEXT NOT NULL,
  UNIQUE(canonical_id,edition_id),
  FOREIGN KEY(canonical_id,edition_id) REFERENCES localized_texts(canonical_id,edition_id)
);
CREATE VIRTUAL TABLE IF NOT EXISTS search_fts USING fts5(
  normalized,content='search_documents',content_rowid='id',tokenize='unicode61 remove_diacritics 2'
);
CREATE TRIGGER IF NOT EXISTS documents_create AFTER INSERT ON localized_texts
BEGIN INSERT INTO search_documents(canonical_id,edition_id,normalized)
  VALUES(NEW.canonical_id,NEW.edition_id,NEW.normalized); END;
CREATE TRIGGER IF NOT EXISTS documents_edit AFTER UPDATE OF normalized ON localized_texts
BEGIN UPDATE search_documents SET normalized=NEW.normalized
  WHERE canonical_id=NEW.canonical_id AND edition_id=NEW.edition_id; END;
CREATE TRIGGER IF NOT EXISTS search_insert AFTER INSERT ON search_documents
BEGIN INSERT INTO search_fts(rowid,normalized) VALUES(NEW.id,NEW.normalized); END;
CREATE TRIGGER IF NOT EXISTS search_edit AFTER UPDATE ON search_documents
BEGIN
  INSERT INTO search_fts(search_fts,rowid,normalized) VALUES('delete',OLD.id,OLD.normalized);
  INSERT INTO search_fts(rowid,normalized) VALUES(NEW.id,NEW.normalized);
END;
CREATE TRIGGER IF NOT EXISTS search_remove AFTER DELETE ON search_documents
BEGIN INSERT INTO search_fts(search_fts,rowid,normalized) VALUES('delete',OLD.id,OLD.normalized); END;

CREATE VIRTUAL TABLE IF NOT EXISTS books_pages_fts USING fts5(
  text,content='books_pages',content_rowid='id',tokenize='unicode61 remove_diacritics 2'
);
CREATE TRIGGER IF NOT EXISTS pages_insert AFTER INSERT ON books_pages
BEGIN INSERT INTO books_pages_fts(rowid,text) VALUES(NEW.id,NEW.text); END;
CREATE TRIGGER IF NOT EXISTS pages_edit AFTER UPDATE ON books_pages
BEGIN
  INSERT INTO books_pages_fts(books_pages_fts,rowid,text) VALUES('delete',OLD.id,OLD.text);
  INSERT INTO books_pages_fts(rowid,text) VALUES(NEW.id,NEW.text);
END;
CREATE TRIGGER IF NOT EXISTS pages_remove AFTER DELETE ON books_pages
BEGIN INSERT INTO books_pages_fts(books_pages_fts,rowid,text) VALUES('delete',OLD.id,OLD.text); END;

CREATE VIEW IF NOT EXISTS verified_texts AS
SELECT e.canonical_id,e.title,e.domain,e.canonical_path,e.work_slug,
  d.id AS edition_id,d.kind,d.lang_code,d.direction,d.script,d.title AS edition_title,d.is_default,
  t.text,t.citation,t.content_sha256,s.id AS source_id,s.original_url,s.archive_id,s.publisher,
  p.source_verified,p.identity_verified,p.integrity_verified,p.rights_verified,
  p.scholarly_reviewed,p.reviewer_name,p.reviewed_at
FROM entities e JOIN localized_texts t USING(canonical_id)
JOIN editions d ON d.id=t.edition_id AND d.domain=e.domain AND d.work_slug=e.work_slug
JOIN sources s ON s.id=d.source_registry_id
JOIN verification_passports p ON p.canonical_id=t.canonical_id AND p.edition_id=t.edition_id
WHERE d.status='published' AND e.status='published' AND p.content_sha256=t.content_sha256
AND p.source_verified AND p.identity_verified AND p.integrity_verified AND p.rights_verified AND p.scholarly_reviewed;
CREATE VIEW IF NOT EXISTS canonical_texts AS
SELECT v.* FROM verified_texts v
LEFT JOIN hadith_entries h ON h.canonical_id=v.canonical_id
LEFT JOIN hadith_families f ON f.id=h.family_id
WHERE (v.domain<>'hadith' OR h.canonical_id IS NOT NULL)
  AND (f.primary_id IS NULL OR v.canonical_id=f.primary_id);
