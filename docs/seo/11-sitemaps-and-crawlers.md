# 11 — Sitemaps, Robots & Search Engine Crawler Management

## Partitioned Sitemap Index (`/sitemap.xml`)

Implemented across `functions/sitemap.xml.js` and `functions/sitemaps/[part].js`:

- `/sitemaps/static.xml` (core landing pages + `/verify`)
- `/sitemaps/quran-surahs.xml` (eligible 114 Surahs)
- `/sitemaps/quran-ayahs.xml` (eligible Ayahs from `quran_ayahs_index`)
- `/sitemaps/hadith-{book_slug}-{chunk}.xml` (10,000 URLs per shard; **only** `verification_status='published'`, `canonical_role IN ('primary', 'standalone')`, `seo_tier = 1`, excluding duplicate chains and stubs)
- `/sitemaps/topics.xml` (**only** `editorial_status='approved' AND is_indexable = 1`)
- `/sitemaps/tracks-{chunk}.xml`, `/sitemaps/books-{chunk}.xml`, `/sitemaps/scholars.xml`

## `robots.txt` (`functions/robots.txt.js` & `worker/index.js`)

- Explicitly allows `/quran`, `/hadith`, `/topics`, `/verify`, `/sitemaps/`, and static assets.
- Disallows query-parameter crawl traps (`/verify?*`, `/search?*`, `/*?sort=*`, `/*?filter=*`) and private/admin routes (`/api/`, `/admin*`, `/settings*`).
- Declares `Sitemap: https://taffarus.com/sitemap.xml` (or creator sitemap on `creator.taffarus.com`).

## IndexNow Outbox (`worker/routes/indexnowWorker.js`)

- Key verification route: `GET /<INDEXNOW_KEY>.txt` served directly from Worker.
- Outbox queue: `indexnow_queue` populated offline by `tag_worker.py` / admin approval actions and drained on Worker cron only when **both** `env.ENABLE_INDEXNOW === '1'` AND `env.INDEXNOW_KEY` is configured (disabled by default during local dev and staging).
- Google's restricted Indexing API is deliberately not used.
