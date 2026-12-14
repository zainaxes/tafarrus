# 06 — Routing and Canonical Architecture

## Public Discovery Route Map

| Route Pattern | Edge SSR Handler | Client Router Key | Canonical & Indexing Policy |
|---|---|---|---|
| `/` | `seoSsr.js` | `home` | Self-referencing canonical (`https://taffarus.com/`), `index, follow` |
| `/quran` | `seoSsr.js` / `seoKnowledgeSsr.js` | `quran` | Self-referencing canonical `/quran`, lists all 114 Surahs |
| `/quran/:surah` | `seoKnowledgeSsr.js` | `tadabbur` | Self-referencing canonical `/quran/{surah}` when `seo_tier = 1` |
| `/quran/:surah/:ayah` | `seoKnowledgeSsr.js` | `tadabbur` | Self-referencing canonical `/quran/{surah}/{ayah}`, cross-links previous/next Ayah, related Hadiths, Topics, Bayans |
| `/hadith` | `seoKnowledgeSsr.js` | `tadabbur` | Self-referencing canonical `/hadith`, lists verified Sunni collections & hubs |
| `/hadith/:book` | `seoKnowledgeSsr.js` | `tadabbur` | Normalizes short aliases (`bukhari` -> `sahih-bukhari`), canonical `/hadith/{canonicalBook}` |
| `/hadith/:book/:number` | `seoKnowledgeSsr.js` | `tadabbur` | Role-aware canonical (see below) |
| `/topics` | `seoKnowledgeSsr.js` | `topics` | Index of approved topic hubs |
| `/topics/:slug` | `seoKnowledgeSsr.js` | `topic_hub` | Self-referencing canonical when `editorial_status='approved' AND is_indexable=1`; otherwise HTTP 200 `noindex, follow` |
| `/track/:id` | `seoSsr.js` | `track` | Self-canonical; includes transcript `Clip` timestamps and Quran/Hadith citations |
| `/book/:id` | `seoSsr.js` | `book` | Self-canonical; `Book` schema |
| `/scholar/:slug` | `seoSsr.js` | `scholar` | Self-canonical for clean verified slugs; dirty scraper slugs marked `noindex` |
| `/verify` | `seoKnowledgeSsr.js` | `verify` | Clean `/verify` URL is `index, follow`; `/verify?q=...` variants emit `noindex, follow` |

## Hadith Family Canonical Rules (Phase 7 & 16)

1. **`canonical_role = 'primary'` or `'standalone'` with `seo_tier = 1`**:
   - HTTP 200, `index, follow`, self-referencing `<link rel="canonical" href="https://taffarus.com/hadith/{book_slug}/{hadith_number}">`.
2. **`canonical_role = 'duplicate_chain'`**:
   - Remains 100% accessible at HTTP 200 at its own exact URL (preserving original book & number reference).
   - Emits `<link rel="canonical">` pointing to its family lead (`hf.primary_hadith_id`) rather than forcing `noindex`, consolidating signals safely.
3. **`canonical_role = 'stub_parent'` (e.g. `بمثله` / `نحوه` stubs) or `seo_tier = 3`**:
   - Remains HTTP 200 for human lookups, emits `noindex, follow` so search engines do not index empty chain stubs.
4. **Never consolidated across distinct rulings**:
   - Similar wording with distinct prophetic legal scope remains separate via Lead-Guarded clustering.
