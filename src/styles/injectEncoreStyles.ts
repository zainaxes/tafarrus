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

    /* Unified Creator Studio theme variables & refined layout utilities */
    .taffarus-studio-root[data-studio-theme="dark"] {
      color-scheme: dark;
      --taffarus-bg-void: #0C0C0F;
      --taffarus-bg-sidebar: #0F0F13;
      --taffarus-bg-base: #0C0C0F;
      --taffarus-bg-canvas: #0C0C0F;
      --taffarus-bg-flyout: #1A1A1F;
      --taffarus-bg-surface: #151518;
      --taffarus-bg-surface-hover: #1D1D22;
      --taffarus-bg-editorial: #151518;
      --taffarus-bg-elevated: #1D1D22;
      --taffarus-bg-charcoal: #26262D;
      --taffarus-bg-overlay: rgba(0, 0, 0, 0.72);
      --taffarus-bg-inverse: #FFFFFF;
      --taffarus-text-inverse: #0C0C0F;
      --taffarus-accent-primary: #FFFFFF;
      --taffarus-accent-primary-hover: #E4E4E7;
      --taffarus-accent-primary-active: #D4D4D8;
      --taffarus-accent-on-primary: #0C0C0F;
      --taffarus-accent-ring: rgba(255, 255, 255, 0.24);
      --taffarus-accent-warm: #A1A1AA;
      --taffarus-accent-live: #FFFFFF;
      --taffarus-accent-verified: #FFFFFF;
      --taffarus-state-danger: #F5F5F7;
      --taffarus-state-danger-surface: #26262D;
      --taffarus-state-success: #F5F5F7;
      --taffarus-state-success-surface: #1D1D22;
      --taffarus-state-warning: #E4E4E7;
      --taffarus-state-warning-surface: #26262D;
      --taffarus-text-primary: #F5F5F7;
      --taffarus-text-heading: #FFFFFF;
      --taffarus-text-emphasis: #FFFFFF;
      --taffarus-text-secondary: #A1A1AA;
      --taffarus-text-subdued: #71717A;
      --taffarus-border-subtle: rgba(255, 255, 255, 0.08);
      --taffarus-border-hover: rgba(255, 255, 255, 0.16);
      --taffarus-border-strong: rgba(255, 255, 255, 0.18);
      --taffarus-border-focus: rgba(255, 255, 255, 0.42);
      --taffarus-scrollbar: rgba(255, 255, 255, 0.14);
      --taffarus-scrollbar-hover: rgba(255, 255, 255, 0.28);
      --taffarus-row-hover: rgba(255, 255, 255, 0.04);
    }

    .taffarus-studio-root[data-studio-theme="light"] {
      color-scheme: light;
      --taffarus-bg-void: #F6F7F9;
      --taffarus-bg-sidebar: #FFFFFF;
      --taffarus-bg-base: #F6F7F9;
      --taffarus-bg-canvas: #F6F7F9;
      --taffarus-bg-flyout: #FFFFFF;
      --taffarus-bg-surface: #FFFFFF;
      --taffarus-bg-surface-hover: #F0F1F4;
      --taffarus-bg-editorial: #FFFFFF;
      --taffarus-bg-elevated: #F0F1F4;
      --taffarus-bg-charcoal: #E6E8ED;
      --taffarus-bg-overlay: rgba(0, 0, 0, 0.42);
      --taffarus-bg-inverse: #111114;
      --taffarus-text-inverse: #FFFFFF;
      --taffarus-accent-primary: #111114;
      --taffarus-accent-primary-hover: #27272A;
      --taffarus-accent-primary-active: #09090B;
      --taffarus-accent-on-primary: #FFFFFF;
      --taffarus-accent-ring: rgba(17, 17, 20, 0.22);
      --taffarus-accent-warm: #52525B;
      --taffarus-accent-live: #111114;
      --taffarus-accent-verified: #111114;
      --taffarus-state-danger: #111114;
      --taffarus-state-danger-surface: #F0F1F4;
      --taffarus-state-success: #111114;
      --taffarus-state-success-surface: #F0F1F4;
      --taffarus-state-warning: #27272A;
      --taffarus-state-warning-surface: #F0F1F4;
      --taffarus-text-primary: #111114;
      --taffarus-text-heading: #09090B;
      --taffarus-text-emphasis: #09090B;
      --taffarus-text-secondary: #52525B;
      --taffarus-text-subdued: #71717A;
      --taffarus-border-subtle: rgba(0, 0, 0, 0.08);
      --taffarus-border-hover: rgba(0, 0, 0, 0.14);
      --taffarus-border-strong: rgba(0, 0, 0, 0.15);
      --taffarus-border-focus: rgba(0, 0, 0, 0.38);
      --taffarus-scrollbar: rgba(0, 0, 0, 0.14);
      --taffarus-scrollbar-hover: rgba(0, 0, 0, 0.28);
      --taffarus-row-hover: rgba(0, 0, 0, 0.03);
    }

    .taffarus-studio-root select,
    .taffarus-studio-root input,
    .taffarus-studio-root textarea {
      color: var(--taffarus-text-primary);
    }

    .taffarus-studio-root .studio-nav-item:hover {
      background-color: var(--taffarus-row-hover);
      color: var(--taffarus-text-primary);
    }

    .taffarus-studio-root .studio-table-row:hover {
      background-color: var(--taffarus-row-hover);
    }

    .taffarus-studio-root .studio-btn-subtle:hover {
      background-color: var(--taffarus-bg-surface-hover);
      border-color: var(--taffarus-border-hover);
    }

    .studio-overview-grid {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 316px;
      gap: 20px;
      align-items: start;
    }

    .studio-kpi-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
    }

    .studio-secondary-grid {
      display: grid;
      grid-template-columns: repeat(5, minmax(0, 1fr));
    }

    @media (max-width: 1120px) {
      .studio-overview-grid {
        grid-template-columns: minmax(0, 1fr);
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
      color: var(--taffarus-text-primary);
      background: transparent;
      border: 0;
      border-radius: 50%;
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
      .taffarus-theme-toggle { transition: background-color 120ms ease; }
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
    .encore-card {
      position: relative;
      transition: background-color 180ms cubic-bezier(0.2, 0, 0, 1);
    }
    .encore-card-fab:not(.is-playing),
    .taffarus-hover-fab:not(.is-playing) {
      opacity: 0;
      transform: translateY(8px);
      transition: opacity 200ms ease, transform 200ms ease;
    }
    .encore-card-fab.is-playing,
    .taffarus-hover-fab.is-playing {
      opacity: 1;
      transform: translateY(0);
    }
    .taffarus-player-icon-btn {
      color: var(--taffarus-text-secondary);
      background: transparent;
      border: none;
      transition: color 150ms ease, background-color 150ms ease, transform 150ms ease;
    }
    .taffarus-player-icon-btn:hover:not(:disabled) {
      color: var(--taffarus-text-primary);
    }
    .taffarus-chip {
      transition: background-color 150ms ease, color 150ms ease;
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
    .taffarus-pdf-stage:hover {
      scrollbar-color: rgba(255, 255, 255, 0.16) transparent;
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
    .taffarus-pdf-stage:hover::-webkit-scrollbar-thumb {
      background: rgba(255, 255, 255, 0.16);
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
      transition: background-color 120ms ease, color 120ms ease;
    }
    .taffarus-pdf-tool-btn:hover:not(:disabled) {
      background-color: var(--paper-highlight, rgba(255, 255, 255, 0.12)) !important;
      color: var(--paper-ink, #FFFFFF) !important;
    }
    .taffarus-salah-row {
      transition: background-color 150ms ease;
    }
    .taffarus-salah-row:hover {
      background-color: rgba(255, 255, 255, 0.04) !important;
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
      animation: lawaihMarquee var(--marquee-duration, 10s) ease-in-out infinite;
    }
    .lawaih-marquee-wrap.is-overflowing:hover .lawaih-marquee-track,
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
    @keyframes lawaihEqBounce {
      0%, 100% { transform: scaleY(0.35); }
      50% { transform: scaleY(1); }
    }
    @keyframes lawaihPulse {
      0%, 100% { opacity: 1; }
      50% { opacity: 0.45; }
    }
    @keyframes lawaihSpin {
      from { transform: rotate(0deg); }
      to { transform: rotate(360deg); }
    }
    @keyframes taffarusShimmer {
      0% { background-position: 200% 0; }
      100% { background-position: -200% 0; }
    }
    .taffarus-shimmer,
    .encore-skeleton {
      background: linear-gradient(
        90deg,
        var(--taffarus-shimmer-a) 0%,
        var(--taffarus-shimmer-b) 50%,
        var(--taffarus-shimmer-a) 100%
      );
      background-size: 200% 100%;
      animation: taffarusShimmer 1.4s ease-in-out infinite;
    }
    @media (prefers-reduced-motion: reduce) {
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
