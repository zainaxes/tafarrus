# MOTION.md — Taffarus Motion Contract

Permanent motion law for **Taffarus** (`taffarus.com`, Android `com.zainaxes.tafarrus`, Desktop Tauri v2).
Every animation in this repository must comply with this contract.

## Philosophy

Taffarus is an authentic, dignified Islamic knowledge and media platform (Quran, Hadith, Fiqh, Books, Audio/Recitations, Clips 2.0).
Motion must feel **calm, physical, weighted, and interruptible** — like paper, ceramic, and precision hardware.

- Animate response to **user intent**, never mount spectacle.
- Prefer **GPU-composited properties only** (`transform`, `opacity`).
- Exits are **asymmetric and faster** than entrances.
- Every horizontal transition must respect **RTL** (`appLanguage` / `contentLanguage` decoupled) and never trigger Arabic/Urdu text reflow or Mushaf justification jitter.
- **Performance floor:** 60fps minimum (120fps target on high-refresh Android/Desktop). All native animations run on the UI thread via `react-native-reanimated` worklets.

## Locked Palette (Motion Accents)

- Canvas: Obsidian Black `#0A0B0C`
- Surfaces: Matte Black `#141416`, `#1C1D20`, `#242528`
- Primary Accent: Deep Ceramic Teal `#348888` / `#162424`
- Text: `#E5E5E7` primary, `#8E9696` metadata

No glow halos, rainbow gradients, or off-palette motion accents.

## 10 Forbidden Patterns (Hard Ban)

1. **FORBIDDEN:** Scroll-triggered `opacity: 0, translateY: 16..40px` fade-in-up reveals on cards, sections, or lists.
2. **FORBIDDEN:** `staggerChildren` / cascading mount animations across card grids or bookshelves.
3. **FORBIDDEN:** Idle decorative loops (pulsing/breathing glows, floating bobbing icons, shimmer borders, animated gradients).
4. **FORBIDDEN:** `ease-in` on any UI entrance or state change; default weak CSS `ease` on deliberate transitions.
5. **FORBIDDEN:** Entering from `scale(0)` (minimum entry scale is `0.94`).
6. **FORBIDDEN:** `transform-origin: center` on trigger-anchored popovers, dropdowns, or tooltips.
7. **FORBIDDEN:** Bouncy springs (`damping < 28` or damping ratio `< 0.85`) on knowledge/reading UI.
8. **FORBIDDEN:** Animating layout-triggering properties (`width`, `height`, `top`, `left`, `margin`, `padding`) instead of `transform` / `opacity`.
9. **FORBIDDEN:** Un-gated `:hover` motion on touch devices (all web hover motion MUST be wrapped in `@media (hover: hover) and (pointer: fine)`).
10. **FORBIDDEN:** UI transitions exceeding `260ms` without an explicit physics/gesture justification, or any animation on 100+/day high-frequency actions (keyboard shortcuts, rapid ayah stepping).

## Token Table (`src/motion/tokens.ts`)

### Durations (ms)

| Token | Value | Use |
| --- | --- | --- |
| `duration.pressIn` | `80` | Immediate tactile press acknowledgment |
| `duration.micro` | `140` | Word highlight, chip tint, icon swap |
| `duration.popoverIn` | `160` | Trigger-anchored menus/tooltips enter |
| `duration.popoverOut` | `110` | Trigger-anchored menus/tooltips exit |
| `duration.surfaceIn` | `220` | Sidebars, sheets, chrome reveal |
| `duration.surfaceOut` | `160` | Sidebars, sheets, chrome hide |
| `duration.reducedCrossfade` | `120` | Reduced-motion opacity-only transition |

### Curves

| Token | Bezier | CSS | Use |
| --- | --- | --- | --- |
| `outExpo` | `[0.22, 1, 0.36, 1]` | `cubic-bezier(0.22, 1, 0.36, 1)` | Crisp deceleration for entrances |
| `tactile` | `[0.2, 0, 0, 1]` | `cubic-bezier(0.2, 0, 0, 1)` | Exits, state changes, sliding indicators |

### Springs

| Token | Config | Use |
| --- | --- | --- |
| `spring.crisp` | `{ stiffness: 420, damping: 36, mass: 1 }` | Press release, tabs, toggles, bookmark |
| `spring.physical` | `{ stiffness: 320, damping: 30, mass: 1 }` | Gesture drag sheets, mini-player, Clips |

### Scale Floors

| Token | Value | Use |
| --- | --- | --- |
| `scale.pressSubtle` | `0.975` | Cards, rows, buttons |
| `scale.pressStrong` | `0.96` | Primary tactile actions / popover exit floor |
| `scale.popoverStart` | `0.94` | Minimum entry scale for anchored popovers |
| `scale.surfaceStart` | `0.97` | Depth reveal for volumes/sheets |

## Surface-by-Surface Motion Budget

| Surface | Allowed Motion | Disallowed |
| --- | --- | --- |
| **Operate** (nav, tabs, pickers, settings, popovers) | `pressIn` 80ms / `crisp` release; `SlidingIndicator` (`translateX` + `scaleX`); `AnchoredPopover` from trigger corner (`160ms` in / `110ms` out) | Center-origin popovers, mount staggers, idle loops |
| **Read** (Quran, Hadith, Fiqh, Books, Tafseer) | Static content on load; `CalmPresence` (`220ms` in / `160ms` out) for chrome & sidebars with zero Arabic reflow; `140ms` Ceramic Teal word highlight | Bouncy springs, scroll reveals, page-flip gimmicks, animated ayah stepping |
| **Media** (Mini-Player ↔ Full Player) | Phase 2: 1:1 UI-thread gesture drag with velocity handoff via `spring.physical` | Snap-restart transitions, JS-thread pan handlers |
| **Clips** (Clips 2.0) | Phase 2: `SlidingIndicator` on Following/For You; restrained tap-to-pause indicator (`scale 0.94→1`) | Flashy bursts, bouncing hearts, decorative loops |

## Reduced Motion Policy

Use `useTaffarusReducedMotion()` (`src/motion/reducedMotion.ts`) on Native and Web/Tauri, and `@media (prefers-reduced-motion: reduce)` in CSS.

- Drop spatial movement (`scale`, `translateX`, `translateY`).
- Preserve crisp `120ms` opacity/color state transitions so state remains clear.

## Mandatory PR Checklist

- [ ] Animates `transform` and `opacity` only (zero `width`, `height`, `top`, `left`, `margin`, `padding`).
- [ ] Uses tokens from `src/motion/tokens.ts` (no ad-hoc durations or default `ease` / `ease-in`).
- [ ] Interruptible mid-flight (retargets cleanly from current value, no reset jumps or ghost unmounts).
- [ ] RTL-safe (`start`/`end` resolved dynamically; no horizontal reflow of Arabic/Urdu text).
- [ ] Honors `useTaffarusReducedMotion()` / `prefers-reduced-motion: reduce`.
- [ ] Web hover styles wrapped in `@media (hover: hover) and (pointer: fine)`.
- [ ] No forbidden patterns from the 10-rule ban list above.
- [ ] Phase boundary respected (core primitives imported from `src/motion`).
