---
description: Read-only forensic UI/UX audit rubric for Taffarus.com. Activate ONLY when asked to perform a read-only audit of Taffarus UI/UX/DOM.
---

# STRICT READ-ONLY AUDIT FOR TAFFARUS.COM
1. ZERO EDITS to source code. Log all findings ONLY to `TAFFARUS_UI_AUDIT.md`.
2. Audit against Quran.com, Spotify, and Apple Books standards:
   - RTL/LTR Mixing: Flag broken bidi alignment, clipped Nastaliq/Arabic diacritics, or mismatched line-heights when Urdu, Arabic, and English appear in one card.
   - Audio Player Persistence: Check sticky player overlap with mobile navs/footers at 375px, missing waveform/scrubbing states, and tap targets < 44px.
   - Visual Clichés: Flag generic AI Islamic tropes (overdone neon emerald/gold gradients, low-contrast geometric SVG overlays, nested bordered cards).
   - Metadata Noise: Flag raw YouTube/archive strings, duplicate volumes, and non-scholar entities in speaker lists.
