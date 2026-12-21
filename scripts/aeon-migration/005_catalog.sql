-- Bind the normalized catalog to existing Aeon data without making additional copies
-- of audio, PDF bytes or owner information. All changes are private and additive.
SET LOCAL search_path = tadabbur, pg_catalog;
INSERT INTO editions(edition_id,domain,kind,lang,title,metadata)
SELECT edition_id,'hadith',CASE WHEN lang='ar' THEN 'original' ELSE 'translation' END,
  lang,title_native,jsonb_build_object('translator',translator,'publisher',publisher,'collection',book_slug)
FROM public.hadith_editions ON CONFLICT DO NOTHING;
INSERT INTO editions(edition_id,domain,kind,lang) VALUES
  ('name.core','name','catalog','mul'), ('book.catalog','book','catalog','mul')
ON CONFLICT DO NOTHING;
CREATE TEMP TABLE incoming ON COMMIT DROP AS
SELECT 'hadith:'||h.canonical_id AS canonical_id,'hadith'::text AS domain,h.edition_id,
  e.r2_pack_key AS source_id,jsonb_build_object('canonical_id',h.canonical_id) AS locator,
  NULL::text AS body, '{}'::jsonb AS metadata, encode(sha256(convert_to(h.text_display,'UTF8')),'hex') AS content_sha256
FROM public.hadith_translations h JOIN public.hadith_editions e USING(edition_id,book_slug,lang)
  JOIN sources s ON s.source_id=e.r2_pack_key AND s.sha256=e.sha256
WHERE h.canonical_id=h.book_slug||':'||h.hadith_number AND length(btrim(h.text_display))>0
UNION ALL SELECT 'name:'||id,'name','name.core','db/names_entries',jsonb_build_object('id',id),
  label,'{}',encode(sha256(convert_to(label,'UTF8')),'hex')
FROM (SELECT id,concat_ws(chr(10),arabic,urdu,english,meaning_en,meaning_ur) AS label FROM public.names_entries) n
UNION ALL SELECT 'book:'||id::text,'book','book.catalog','db/books',jsonb_build_object('id',id),
  title,'{}',encode(sha256(convert_to(title,'UTF8')),'hex') FROM public.books;
INSERT INTO entities(canonical_id,domain) SELECT DISTINCT canonical_id,domain FROM incoming ON CONFLICT DO NOTHING;
INSERT INTO documents(canonical_id,domain,edition_id,source_id,locator,body,metadata,content_sha256)
SELECT canonical_id,domain,edition_id,source_id,locator,body,metadata,content_sha256 FROM incoming ON CONFLICT DO NOTHING;
DO $$
BEGIN
 IF (SELECT count(*) FROM incoming) <> (SELECT count(*) FROM public.hadith_translations)
       + (SELECT count(*) FROM public.books) + (SELECT count(*) FROM public.names_entries)
    OR EXISTS (SELECT * FROM incoming EXCEPT SELECT canonical_id,domain,edition_id,source_id,locator,body,metadata,content_sha256 FROM documents WHERE domain IN ('hadith','book','name'))
 THEN RAISE EXCEPTION 'Source mismatch'; END IF;
END $$;
