# 07 — Metadata Engine and Structured Data (AEO & JSON-LD)

## Centralized Edge SSR Metadata Injection

`functions/middleware/seoSsr.js` (`injectSeoHtml`) guarantees a single canonical `<link rel="canonical">`, accurate `<meta name="robots">`, Open Graph (`og:title`, `og:description`, `og:url`, `og:type`, `og:image`), Twitter cards, and serialized JSON-LD arrays across all Edge SSR routes (`buildRouteSeo` + `seoKnowledgeSsr.js`).

### Dynamic Title Templates Implemented

- **Hadith**: `{Narrative Title} – {Book Title} {Hadith Number} | Taffarus` (falls back cleanly when no narrative title exists).
- **Quran Ayah**: `Surah {Name} ({Surah}:{Ayah}) – Arabic, Kanz-ul-Iman Urdu & Tafsir | Taffarus`
- **Topic Hub**: `{Title EN} – Quran Verses, Sahih Hadith & Bayans | Taffarus`
- **Verifier**: `Hadith & Quran Quote Verifier – Check WhatsApp Forwards | Taffarus`

### Client Metadata Synchronization

`src/utils/clientSeo.ts` synchronizes document titles, canonical URLs, and meta descriptions during SPA navigation without clobbering Edge SSR metadata or exposing private routes (`/settings`, `/admin-verify`, `/library`, `/verify?...`) to indexing.

## JSON-LD Entity Schemas

| Content Surface | JSON-LD Types Emitted | Notes |
|---|---|---|
| Site-wide (`/#organization`, `/#website`) | `Organization`, `WebSite`, `BreadcrumbList` | Preserved in `buildConnectedEntityGraph` |
| Quran Surah & Ayah | `WebPage`, `CreativeWork`, `BreadcrumbList` | Includes classical translation & Tafsir attribution |
| Hadith Detail | `WebPage`, `Article` / `CreativeWork`, `BreadcrumbList` | Exposes documented `classical_grade` + `classical_grader`; never fabricates grades |
| Topic Hub (AEO) | `FAQPage` / `CollectionPage`, `BreadcrumbList` | Uses reviewed `aeo_answer_en` + attributed sources |
| Bayans & Media Tracks | `AudioObject` / `VideoObject`, `Clip` (`hasPart`) | Exposes clickable timestamped `Clip` markers with `?t=<startSec>` fragment URLs |
| Verification Landing Page | `WebApplication`, `BreadcrumbList` | Marks `/verify` as free interactive reference verification utility |
