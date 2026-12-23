# Borderless Surface Hierarchy Rule (Taffarus)

Follow these UI/UX rules on every new component and every approved visual refactor. Never modify business logic, hooks, API calls, routing, or playback/reading state during visual de-boxing.

## Core Principles

1. **No Nested Cards ("Card-in-Card" Ban):** If a component sits inside a sidebar, modal, sheet, or section container, remove its outer `border`, `box-shadow`, and redundant card background. Let child items sit directly on the parent surface.
2. **Replace Lines with Spacing:** Avoid `<hr>`, `<Divider />`, `border-t`, `border-b`, and `borderBottom`/`borderTop` rules between list items, tracks, rows, headers, footers, and menu groups. Use vertical spacing (`gap`, `padding`) to separate groups instead.
3. **Surface Hierarchy Over Borders:** Differentiate major layout zones using subtle flat monochrome background shifts rather than `1px solid` grid lines.
4. **Open Lists & Rows:** Tracklists, comment feeds, vault lists, and menus must be open rows with subtle flat hover fills and clean alignment—zero cell borders.
5. **Unboxed Controls:** Buttons, metadata badges, counters, and secondary actions must breathe without wireframe wrapper boxes.

## Exceptions (Preserve Contrast & Clarity)

- **Floating Overlays:** Keep a subtle outer elevation (`box-shadow` or a single ultra-subtle outer `1px` boundary) on floating popovers, dropdown menus, and modal/sheet outer shells so they separate cleanly from the background canvas. Remove *internal* divider slices, nested boxes, and wireframe button borders inside them.
- **Form Inputs & Focus Rings:** Text inputs may keep a single clean subtle surface fill (and visible focus ring on focus)—never double borders or nested outlined wrappers.
- **Classical Manuscript Exclusions:** Do not strip intentional manuscript styling from `src/styles/marketing.css`, `src/modules/tadabbur/classical-engine/OrnamentalBookFrame.tsx`, `src/modules/tadabbur/hadith/ClassicalHadithReaderScreen.tsx`, or `src/modules/tadabbur/quran/quranReaderPolish.css` unless explicitly requested.

## Strict Brand & Quality Guardrails

- Use Taffarus monochrome theme tokens only (`--taffarus-*`, `LAWAIH_TOKENS`, `ENCORE`).
- Preserve all responsive breakpoints, click targets, keyboard accessibility, and ARIA attributes.
- Run `npx tsc --noEmit` after every batch of edits.
