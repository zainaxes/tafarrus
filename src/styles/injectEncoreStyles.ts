import { Platform } from 'react-native';
import {
  applyWebThemeMode,
  getStoredThemeMode,
  LAWAIH_TOKENS,
  THEME_PALETTES,
  ThemePaletteKey,
  tokenKeyToCssVar,
} from '../theme/tokens';

const STYLE_ELEMENT_ID = 'lawaih-encore-global-styles';

function renderPaletteVars(mode: 'light' | 'dark'): string {
  const palette = THEME_PALETTES[mode];
  const entries = (Object.keys(palette) as ThemePaletteKey[]).map(
    (key) => `      ${tokenKeyToCssVar(key)}: ${palette[key]};`
  );
  const aliases = [
    `      --taffarus-ink-primary: ${palette.textPrimary};`,
    `      --taffarus-ink-secondary: ${palette.textSecondary};`,
    `      --taffarus-ink-muted: ${palette.textSubdued};`,
    `      --taffarus-hairline: ${palette.borderSubtle};`,
    `      --taffarus-hairline-strong: ${palette.borderHover};`,
    `      --taffarus-focus-ring: ${palette.borderFocus};`,
    `      --taffarus-scrollbar: ${mode === 'light' ? 'rgba(0, 0, 0, 0.46)' : 'rgba(255, 255, 255, 0.38)'};`,
    `      --taffarus-scrollbar-hover: ${mode === 'light' ? 'rgba(0, 0, 0, 0.65)' : 'rgba(255, 255, 255, 0.58)'};`,
    `      --taffarus-row-hover: ${mode === 'light' ? 'rgba(0, 0, 0, 0.06)' : 'rgba(255, 255, 255, 0.08)'};`,
    `      --taffarus-shimmer-a: ${mode === 'light' ? '#EBEBEB' : '#181818'};`,
    `      --taffarus-shimmer-b: ${mode === 'light' ? '#DBDBDB' : '#262626'};`,
    `      --bg-primary: ${palette.bgVoid};`,
    `      --bg-void: ${palette.bgVoid};`,
    `      --bg-sidebar: ${palette.bgSidebar};`,
    `      --bg-base: ${palette.bgBase};`,
    `      --bg-canvas: ${palette.bgCanvas};`,
    `      --bg-flyout: ${palette.bgFlyout};`,
    `      --bg-surface: ${palette.bgSurface};`,
    `      --bg-surface-hover: ${palette.bgSurfaceHover};`,
    `      --bg-editorial: ${palette.bgEditorial};`,
    `      --bg-elevated: ${palette.bgElevated};`,
    `      --bg-charcoal: ${palette.bgCharcoal};`,
    `      --accent-primary: ${palette.accentPrimary};`,
    `      --accent-primary-hover: ${palette.accentPrimaryHover};`,
    `      --accent-warm: ${palette.accentWarm};`,
    `      --accent-live: ${palette.accentLive};`,
    `      --accent-verified: ${palette.accentVerified};`,
    `      --text-primary: ${palette.textPrimary};`,
    `      --text-heading: ${palette.textHeading};`,
    `      --text-secondary: ${palette.textSecondary};`,
    `      --text-subdued: ${palette.textSubdued};`,
    `      --border-subtle: ${palette.borderSubtle};`,
    `      --border-hover: ${palette.borderHover};`,
    `      --border-strong: ${palette.borderStrong};`,
    `      --border-focus: ${palette.borderFocus};`,
    `      --state-danger: ${palette.stateDanger};`,
    `      --state-danger-surface: ${palette.stateDangerSurface};`,
    `      --state-success: ${palette.stateSuccess};`,
    `      --state-success-surface: ${palette.stateSuccessSurface};`,
    `      --state-warning: ${palette.stateWarning};`,
    `      --state-warning-surface: ${palette.stateWarningSurface};`,
  ];
  return [...entries, ...aliases].join('\n');
}

export function injectEncoreStyles(): void {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return;
  if (document.getElementById(STYLE_ELEMENT_ID)) return;
  applyWebThemeMode(getStoredThemeMode(), false);

  const style = document.createElement('style');
  style.id = STYLE_ELEMENT_ID;
  style.textContent = `
    :root,
    :root[data-theme="light"] {
      color-scheme: light;
      --font-sans: ${LAWAIH_TOKENS.fontSans};
${renderPaletteVars('light')}
    }

    :root[data-theme="dark"] {
      color-scheme: dark;
${renderPaletteVars('dark')}
    }

    * {
      box-sizing: border-box;
    }

    html, body {
      background-color: var(--taffarus-bg-canvas);
      color: var(--taffarus-text-primary);
      font-family: var(--font-sans);
      font-feature-settings: 'cv11', 'ss01', 'ss03';
      -webkit-font-smoothing: antialiased;
      -moz-osx-font-smoothing: grayscale;
      text-rendering: optimizeLegibility;
    }

    ::selection {
      background-color: var(--taffarus-bg-inverse);
      color: var(--taffarus-text-inverse);
    }

    button,
    a,
    [role="button"] {
      cursor: pointer;
      touch-action: manipulation;
      -webkit-tap-highlight-color: transparent;
    }

    button:disabled,
    [aria-disabled="true"] {
      cursor: not-allowed;
      opacity: 0.52;
    }

    select {
      background-color: var(--taffarus-bg-elevated);
      color: var(--taffarus-text-primary);
    }

    /* Strict monochrome filter for user-uploaded imagery, avatars & media */
    :focus-visible {
      outline: 2px solid var(--taffarus-border-focus);
      outline-offset: 2px;
    }

    /* Non-color interactive affordance restricted to forced-colors mode so active tabs/nav never get browser underlines */
    @media (forced-colors: active) {
      :focus-visible {
        outline: 2px solid Highlight;
        outline-offset: 2px;
      }
      button,
      input,
      select,
      textarea,
      [role="button"] {
        border: 1px solid ButtonText;
      }
      [aria-current="page"],
      [aria-pressed="true"],
      [aria-selected="true"] {
        text-decoration: underline;
        text-underline-offset: 4px;
        text-decoration-thickness: 2px;
        outline: 2px solid Highlight;
        outline-offset: -2px;
      }
    }

    /* Unified Creator Studio theme variables mapped 1:1 to Taffarus web player palettes */
    .taffarus-studio-root {
      font-family: ${LAWAIH_TOKENS.fontSans};
      background-color: var(--taffarus-bg-canvas);
      color: var(--taffarus-text-primary);
    }

    .taffarus-studio-root[data-studio-theme="dark"] {
      color-scheme: dark;
${renderPaletteVars('dark')}
    }

    .taffarus-studio-root[data-studio-theme="light"] {
      color-scheme: light;
${renderPaletteVars('light')}
    }

    .taffarus-studio-root select,
    .taffarus-studio-root input,
    .taffarus-studio-root textarea {
      font-family: inherit;
      color: var(--taffarus-text-primary);
    }

    @media (hover: hover) and (pointer: fine) {
      .taffarus-studio-root .studio-nav-item:hover {
        background-color: var(--taffarus-row-hover);
        color: var(--taffarus-text-primary);
      }

      .taffarus-studio-root .studio-table-row:hover {
        background-color: var(--taffarus-row-hover);
      }

      .taffarus-studio-root .studio-btn-subtle:hover {
        background-color: var(--taffarus-bg-surface-hover);
        color: var(--taffarus-text-primary);
      }
    }

    .studio-overview-grid {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 304px;
      gap: 36px;
      align-items: start;
    }

    .studio-overview-rail {
      border-left: 1px solid var(--taffarus-border-subtle);
      padding-left: 28px;
    }

    .studio-kpi-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 16px;
    }

    .studio-secondary-grid {
      display: grid;
      grid-template-columns: repeat(5, minmax(0, 1fr));
      gap: 16px;
    }

    @media (max-width: 1120px) {
      .studio-overview-grid {
        grid-template-columns: minmax(0, 1fr);
        gap: 28px;
      }
      .studio-overview-rail {
        border-left: none;
        border-top: 1px solid var(--taffarus-border-subtle);
        padding-left: 0;
        padding-top: 24px;
      }
    }

    @media (max-width: 680px) {
      .studio-kpi-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
      .studio-secondary-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
    }

    /* Strictly monochrome status & button helper utilities */
    .taffarus-status-error {
      border: 1.5px solid var(--taffarus-state-danger);
      border-inline-start: 4px solid var(--taffarus-state-danger);
      background-color: var(--taffarus-state-danger-surface);
      color: var(--taffarus-state-danger);
    }
    .taffarus-status-warning {
      border: 1.5px dashed var(--taffarus-state-warning);
      border-inline-start: 4px solid var(--taffarus-state-warning);
      background-color: var(--taffarus-state-warning-surface);
      color: var(--taffarus-state-warning);
    }
    .taffarus-status-success {
      border: 1.5px solid var(--taffarus-state-success);
      border-inline-start: 4px solid var(--taffarus-state-success);
      background-color: var(--taffarus-state-success-surface);
      color: var(--taffarus-state-success);
    }
    .taffarus-status-info {
      border: 1px solid var(--taffarus-border-strong);
      border-inline-start: 4px double var(--taffarus-text-primary);
      background-color: var(--taffarus-bg-surface);
      color: var(--taffarus-text-primary);
    }

    .taffarus-theme-toggle {
      display: inline-grid;
      place-items: center;
      width: 44px;
      height: 44px;
      flex: none;
      padding: 0;
      color: var(--taffarus-text-primary, #121212);
      background: transparent;
      border: 0;
      border-radius: 50%;
      cursor: pointer;
    }
    :root[data-theme="light"] .taffarus-theme-toggle {
      color: #121212;
    }
    :root[data-theme="dark"] .taffarus-theme-toggle {
      color: #FFFFFF;
    }
    .taffarus-theme-toggle:focus-visible {
      outline: 2px solid currentColor;
      outline-offset: -3px;
    }
    @media (hover: hover) and (pointer: fine) {
      .taffarus-theme-toggle:hover { background: var(--taffarus-bg-surface-hover); }
    }
    .taffarus-theme-toggle:active { background: var(--taffarus-border-hover); }
    @media (prefers-reduced-motion: no-preference) {
      .taffarus-theme-toggle { transition: background-color 120ms cubic-bezier(0.2, 0, 0, 1); }
    }
    .taffarus-brand-slot {
      container-type: inline-size;
      flex: 1;
      min-width: 44px;
    }
    @container (max-width: 108px) {
      .taffarus-brand-text { display: none; }
    }

    .tabular-nums {
      font-variant-numeric: tabular-nums;
    }

    ::-webkit-scrollbar {
      width: 8px;
      height: 8px;
    }
    ::-webkit-scrollbar-track {
      background: transparent;
    }
    ::-webkit-scrollbar-thumb {
      background: var(--taffarus-scrollbar);
      border-radius: 9999px;
    }
    button,
    a,
    [role="button"],
    .encore-card,
    .encore-track-row,
    .taffarus-chip,
    .taffarus-nav-icon-btn,
    .taffarus-hover-card,
    .taffarus-resume-card,
    .taffarus-surah-card,
    .taffarus-module-card {
      touch-action: manipulation;
      -webkit-tap-highlight-color: transparent;
    }
    .encore-card {
      position: relative;
      transition: background-color 180ms cubic-bezier(0.2, 0, 0, 1);
    }
    .encore-card-fab:not(.is-playing),
    .taffarus-hover-fab:not(.is-playing) {
      opacity: 0;
      pointer-events: none;
      transform: translateY(8px);
      transition: opacity 160ms cubic-bezier(0.22, 1, 0.36, 1), transform 160ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    .encore-card-fab.is-playing,
    .taffarus-hover-fab.is-playing {
      opacity: 1;
      pointer-events: auto;
      transform: translateY(0);
    }
    .taffarus-player-icon-btn {
      color: var(--taffarus-text-secondary);
      background: transparent;
      border: none;
      transition: color 140ms cubic-bezier(0.2, 0, 0, 1), background-color 140ms cubic-bezier(0.2, 0, 0, 1), transform 140ms cubic-bezier(0.22, 1, 0.36, 1), opacity 140ms ease;
    }
    @media (hover: hover) and (pointer: fine) {
      .taffarus-player-icon-btn:hover:not(:disabled):not([aria-disabled="true"]) {
        color: var(--taffarus-text-primary);
        transform: scale(1.08);
      }
    }
    .taffarus-player-icon-btn:active:not(:disabled):not([aria-disabled="true"]) {
      transform: scale(0.92);
      transition-duration: 80ms;
    }
    .taffarus-player-play-btn {
      transition: transform 150ms cubic-bezier(0.22, 1, 0.36, 1), background-color 140ms cubic-bezier(0.2, 0, 0, 1), box-shadow 150ms cubic-bezier(0.22, 1, 0.36, 1), opacity 140ms ease;
      will-change: transform;
    }
    @media (hover: hover) and (pointer: fine) {
      .taffarus-player-play-btn:hover:not(:disabled):not([aria-disabled="true"]) {
        transform: scale(1.06);
      }
    }
    .taffarus-player-play-btn:active:not(:disabled):not([aria-disabled="true"]) {
      transform: scale(0.93);
      transition-duration: 80ms;
    }
    .taffarus-player-artwork-btn {
      transition: transform 160ms cubic-bezier(0.22, 1, 0.36, 1), opacity 140ms ease;
      will-change: transform;
    }
    @media (hover: hover) and (pointer: fine) {
      .taffarus-player-artwork-btn:hover {
        transform: scale(1.04);
      }
    }
    .taffarus-player-artwork-btn:active {
      transform: scale(0.96);
      transition-duration: 80ms;
    }
    .taffarus-chip {
      transition: background-color 140ms cubic-bezier(0.2, 0, 0, 1), color 140ms cubic-bezier(0.2, 0, 0, 1);
    }
    .taffarus-resume-card,
    .taffarus-surah-card,
    .taffarus-module-card {
      transition: background-color 180ms cubic-bezier(0.2, 0, 0, 1), transform 180ms cubic-bezier(0.2, 0, 0, 1);
    }
    @media (hover: hover) and (pointer: fine) {
      ::-webkit-scrollbar-thumb:hover {
        background: var(--taffarus-scrollbar-hover);
      }
      .encore-card:hover,
      .taffarus-hover-card:not([data-tone-surface]):hover {
        background-color: var(--taffarus-bg-elevated) !important;
      }
      .encore-card:hover .encore-card-fab,
      .encore-card:focus-within .encore-card-fab,
      .taffarus-hover-card:hover .taffarus-hover-fab,
      .taffarus-hover-card:focus-within .taffarus-hover-fab {
        opacity: 1;
        pointer-events: auto;
        transform: translateY(0);
      }
      .encore-card:hover .encore-play-fab,
      .encore-card:hover .encore-card-fab,
      .encore-card:focus-within .encore-card-fab,
      .taffarus-hover-card:hover .taffarus-hover-fab,
      .taffarus-hover-card:focus-within .taffarus-hover-fab {
        opacity: 1 !important;
        transform: translateY(0) !important;
      }
      .encore-row:hover,
      .encore-track-row:hover {
        background-color: var(--taffarus-row-hover);
      }
      .encore-row:hover .encore-row-play {
        opacity: 1 !important;
      }
      .lawaih-trending-row:hover {
        background-color: var(--taffarus-row-hover) !important;
      }
      .lawaih-trending-row:hover .lawaih-trending-scrim,
      .lawaih-trending-row:focus-within .lawaih-trending-scrim {
        opacity: 1 !important;
      }
      .lawaih-trending-row:hover .lawaih-trending-more,
      .lawaih-trending-row:focus-within .lawaih-trending-more {
        opacity: 1 !important;
        color: var(--taffarus-text-primary) !important;
      }
      .lawaih-play-all-btn:hover,
      .taffarus-chip:hover {
        background-color: var(--taffarus-bg-surface-hover) !important;
      }
      .taffarus-resume-card:hover,
      .taffarus-surah-card:hover,
      .taffarus-module-card:hover {
        background-color: var(--taffarus-bg-surface-hover) !important;
      }
      .encore-show-all:hover {
        color: var(--taffarus-text-primary) !important;
        text-decoration: underline;
      }
      .lawaih-borderless-card:hover {
        background-color: var(--taffarus-bg-elevated) !important;
      }
    }
    .taffarus-volume-slider {
      -webkit-appearance: none;
      appearance: none;
      width: 90px;
      height: 4px;
      border-radius: 9999px;
      background: rgba(255, 255, 255, 0.22);
      outline: none;
      cursor: pointer;
    }
    :root[data-theme="light"] .taffarus-volume-slider {
      background: rgba(0, 0, 0, 0.22);
    }
    .taffarus-volume-slider::-webkit-slider-thumb {
      -webkit-appearance: none;
      appearance: none;
      width: 12px;
      height: 12px;
      border-radius: 50%;
      background: var(--taffarus-text-primary);
      cursor: pointer;
      border: none;
    }
    .lawaih-embed-root {
      min-height: 100vh;
      min-height: 100dvh;
    }
    button, input, textarea, select { font-family: inherit; }
    .taffarus-pdf-stage {
      scrollbar-width: thin;
      scrollbar-color: transparent transparent;
    }
    @media (hover: hover) and (pointer: fine) {
      .taffarus-pdf-stage:hover {
        scrollbar-color: rgba(255, 255, 255, 0.16) transparent;
      }
    }
    .taffarus-pdf-stage::-webkit-scrollbar {
      width: 4px;
      height: 4px;
    }
    .taffarus-pdf-stage::-webkit-scrollbar-track {
      background: transparent;
    }
    .taffarus-pdf-stage::-webkit-scrollbar-thumb {
      background: transparent;
      border-radius: 9999px;
    }
    @media (hover: hover) and (pointer: fine) {
      .taffarus-pdf-stage:hover::-webkit-scrollbar-thumb {
        background: rgba(255, 255, 255, 0.16);
      }
    }
    @media (max-width: 767px) {
      .taffarus-pdf-stage {
        scrollbar-width: none;
        -ms-overflow-style: none;
      }
      .taffarus-pdf-stage::-webkit-scrollbar {
        display: none;
        width: 0;
        height: 0;
      }
    }
    .taffarus-pdf-tool-btn {
      border: none;
      transition: background-color 120ms cubic-bezier(0.2, 0, 0, 1), color 120ms cubic-bezier(0.2, 0, 0, 1);
    }
    .taffarus-salah-row {
      transition: background-color 140ms cubic-bezier(0.2, 0, 0, 1);
    }
    @media (hover: hover) and (pointer: fine) {
      .taffarus-pdf-tool-btn:hover:not(:disabled) {
        background-color: var(--paper-highlight, rgba(255, 255, 255, 0.12)) !important;
        color: var(--paper-ink, #FFFFFF) !important;
      }
      .taffarus-salah-row:hover {
        background-color: rgba(255, 255, 255, 0.04) !important;
      }
    }
    .encore-no-scrollbar,
    .lawaih-shelf-scroll {
      scrollbar-width: none;
      -ms-overflow-style: none;
    }
    .encore-no-scrollbar::-webkit-scrollbar,
    .lawaih-shelf-scroll::-webkit-scrollbar {
      display: none;
    }
    /* Single-line flowing marquee title for EncorePlayerBar (desktop & mobile) */
    .lawaih-marquee-wrap {
      display: block;
      width: 100%;
      max-width: 100%;
      overflow: hidden;
      white-space: nowrap;
      position: relative;
      line-height: 1.3;
    }
    .lawaih-marquee-track {
      display: inline-block;
      white-space: nowrap;
      will-change: transform;
      vertical-align: bottom;
    }
    .lawaih-marquee-wrap:not(.is-overflowing) .lawaih-marquee-track {
      max-width: 100%;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .lawaih-marquee-wrap.is-overflowing {
      -webkit-mask-image: linear-gradient(to right, transparent 0, #000 10px, #000 calc(100% - 14px), transparent 100%);
      mask-image: linear-gradient(to right, transparent 0, #000 10px, #000 calc(100% - 14px), transparent 100%);
    }
    .lawaih-marquee-wrap.is-overflowing .lawaih-marquee-track {
      animation: lawaihMarquee var(--marquee-duration, 10s) linear infinite;
    }
    @media (hover: hover) and (pointer: fine) {
      .lawaih-marquee-wrap.is-overflowing:hover .lawaih-marquee-track {
        animation-play-state: paused;
      }
    }
    .lawaih-marquee-wrap.is-overflowing:focus-within .lawaih-marquee-track {
      animation-play-state: paused;
    }
    @keyframes lawaihMarquee {
      0%, 16% {
        transform: translateX(0);
      }
      72%, 88% {
        transform: translateX(var(--marquee-shift, -120px));
      }
      100% {
        transform: translateX(0);
      }
    }
    @keyframes lawaihSpin {
      from { transform: rotate(0deg); }
      to { transform: rotate(360deg); }
    }
    /* Apple-fluid compositor-only screen & sheet transitions (iOS cubic-bezier(0.32, 0.72, 0, 1)) */
    @keyframes taffarusScreenEnter {
      from {
        opacity: 0;
        transform: translate3d(0, 10px, 0) scale(0.992);
      }
      to {
        opacity: 1;
        transform: translate3d(0, 0, 0) scale(1);
      }
    }
    @keyframes taffarusScreenPush {
      from {
        opacity: 0;
        transform: translate3d(18px, 0, 0);
      }
      to {
        opacity: 1;
        transform: translate3d(0, 0, 0);
      }
    }
    @keyframes taffarusPlayerSlideUp {
      from {
        opacity: 0;
        transform: translate3d(0, 18px, 0);
      }
      to {
        opacity: 1;
        transform: translate3d(0, 0, 0);
      }
    }
    @keyframes taffarusPlayerTrackEnter {
      from {
        opacity: 0;
        transform: translate3d(0, 10px, 0) scale(0.985);
      }
      to {
        opacity: 1;
        transform: translate3d(0, 0, 0) scale(1);
      }
    }
    @keyframes taffarusPlayerPopoverEnter {
      from {
        opacity: 0;
        transform: translate3d(0, 8px, 0) scale(0.96);
      }
      to {
        opacity: 1;
        transform: translate3d(0, 0, 0) scale(1);
      }
    }
    @keyframes taffarusPlayerPopoverCenteredEnter {
      from {
        opacity: 0;
        transform: translate3d(-50%, 8px, 0) scale(0.96);
      }
      to {
        opacity: 1;
        transform: translate3d(-50%, 0, 0) scale(1);
      }
    }
    .taffarus-player-bar-enter {
      animation: taffarusPlayerSlideUp 260ms cubic-bezier(0.22, 1, 0.36, 1) both;
      will-change: transform, opacity;
    }
    .taffarus-player-mini-enter {
      animation: taffarusPlayerSlideUp 240ms cubic-bezier(0.22, 1, 0.36, 1) both;
      will-change: transform, opacity;
    }
    .taffarus-player-track-enter {
      animation: taffarusPlayerTrackEnter 220ms cubic-bezier(0.22, 1, 0.36, 1) both;
      will-change: transform, opacity;
    }
    .taffarus-player-popover-enter {
      transform-origin: bottom center;
      animation: taffarusPlayerPopoverEnter 160ms cubic-bezier(0.22, 1, 0.36, 1) both;
      will-change: transform, opacity;
    }
    .taffarus-player-popover-centered-enter {
      transform-origin: bottom center;
      animation: taffarusPlayerPopoverCenteredEnter 160ms cubic-bezier(0.22, 1, 0.36, 1) both;
      will-change: transform, opacity;
    }
    .taffarus-screen-enter {
      animation: taffarusScreenEnter 260ms cubic-bezier(0.32, 0.72, 0, 1) both;
      will-change: transform, opacity;
    }
    @media (max-width: 767px) {
      .taffarus-screen-enter {
        animation: taffarusScreenPush 240ms cubic-bezier(0.32, 0.72, 0, 1) both;
      }
    }
    .taffarus-nav-icon-btn {
      transition: opacity 140ms ease, color 140ms ease;
    }
    .taffarus-nav-icon-btn > svg,
    .taffarus-nav-icon-btn > span {
      transition: transform 140ms cubic-bezier(0.32, 0.72, 0, 1);
    }
    .taffarus-nav-icon-btn:active > svg,
    .taffarus-nav-icon-btn:active > span {
      transform: scale(0.9);
    }
    .taffarus-mobile-bottom-nav {
      background: linear-gradient(
        to top,
        rgba(248, 248, 248, 0.99) 0%,
        rgba(248, 248, 248, 0.92) 58%,
        rgba(248, 248, 248, 0) 100%
      );
      color: #121212;
    }
    .taffarus-mobile-bottom-nav .taffarus-nav-icon-btn {
      color: #262626;
      filter: drop-shadow(0 1px 1px rgba(255, 255, 255, 0.75));
    }
    .taffarus-mobile-bottom-nav .taffarus-nav-icon-btn[aria-current="page"] {
      color: #000000;
      transform: scale(1.04);
    }
    :root[data-theme="dark"] .taffarus-mobile-bottom-nav,
    .taffarus-mobile-bottom-nav[data-on-media="true"] {
      background: linear-gradient(
        to top,
        rgba(0, 0, 0, 0.96) 0%,
        rgba(0, 0, 0, 0.78) 60%,
        rgba(0, 0, 0, 0) 100%
      );
      color: #FFFFFF;
    }
    :root[data-theme="dark"] .taffarus-mobile-bottom-nav .taffarus-nav-icon-btn,
    .taffarus-mobile-bottom-nav[data-on-media="true"] .taffarus-nav-icon-btn {
      color: rgba(255, 255, 255, 0.88);
      filter: drop-shadow(0 1px 4px rgba(0, 0, 0, 0.88));
    }
    :root[data-theme="dark"] .taffarus-mobile-bottom-nav .taffarus-nav-icon-btn[aria-current="page"],
    .taffarus-mobile-bottom-nav[data-on-media="true"] .taffarus-nav-icon-btn[aria-current="page"] {
      color: #FFFFFF;
      transform: scale(1.04);
    }
    .taffarus-shimmer,
    .encore-skeleton {
      background: var(--taffarus-shimmer-a);
    }
    @media (prefers-reduced-motion: reduce) {
      .taffarus-screen-enter,
      .taffarus-player-bar-enter,
      .taffarus-player-mini-enter,
      .taffarus-player-track-enter,
      .taffarus-player-popover-enter,
      .taffarus-player-popover-centered-enter,
      .taffarus-player-icon-btn,
      .taffarus-player-play-btn,
      .taffarus-player-artwork-btn,
      .taffarus-nav-icon-btn {
        animation: none !important;
        transition: none !important;
      }
      .taffarus-player-icon-btn:hover,
      .taffarus-player-icon-btn:active,
      .taffarus-player-play-btn:hover,
      .taffarus-player-play-btn:active,
      .taffarus-player-artwork-btn:hover,
      .taffarus-player-artwork-btn:active {
        transform: none !important;
      }
      .encore-card,
      .encore-row,
      .encore-track-row {
        transition: none !important;
      }
      .taffarus-shimmer,
      .encore-skeleton {
        animation: none;
        background: var(--taffarus-shimmer-a);
      }
      .lawaih-marquee-wrap.is-overflowing {
        -webkit-mask-image: none;
        mask-image: none;
      }
      .lawaih-marquee-wrap.is-overflowing .lawaih-marquee-track {
        animation: none !important;
        transform: none !important;
        max-width: 100%;
        overflow: hidden;
        text-overflow: ellipsis;
      }
    }
  `;
  document.head.appendChild(style);
}
