# 09 — Cross-Reference Graph and Internal Linking Architecture

## Bidirectional Graph (`entity_citations` + `topic_hub_links`)

Precomputed offline by `scripts/seo/tag_worker.py` and rendered directly in Edge SSR (`seoKnowledgeSsr.js` + `seoSsr.js`) and client readers (`HadithCard.tsx`, `HadithBookReaderScreen.tsx`, `TopicHubScreen.tsx`):

1. **Quran Ayah Pages (`/quran/:surah/:ayah`)**:
   - Links to parent Surah (`/quran/:surah`), previous/next Ayah (`/quran/:surah/:prev`, `/quran/:surah/:next`), related Hadith families (`entity_citations`), approved Topic Hubs (`topic_hub_links`), and timestamped Bayan segments (`/track/:id?t=...`).
2. **Hadith Detail Pages (`/hadith/:book/:number`)**:
   - Links to parent collection (`/hadith/:book`), chapter, sibling narration chains within the same `hadith_families` record ("Also Narrated In"), cross-referenced Quran Ayahs, related Bayan timestamps, approved Topic Hubs, and previous/next Hadiths.
3. **Topic Hubs (`/topics/:slug`)**:
   - Curated hub of 113 topics linking bidirectionally to featured Ayahs, primary Hadith families, approved Bayans/Naats, and sibling/child topics.
4. **Media Track Pages (`/track/:id`)**:
   - Exposes verified transcript chapter timestamps (`media_segments_index`) and extracted Quran/Hadith citations directly as crawlable `<a href="...">` anchors in initial HTML.
5. **Homepage & Navigation (`/` + `AppShell.tsx`)**:
   - Homepage SSR (`seoSsr.js`) embeds `getHomepageKnowledgeLinksHtml(env)` linking directly to `/quran`, `/hadith`, `/topics`, `/verify`, and featured Tier-1 hubs so important content sits within 2–3 crawl steps without footer spam.
