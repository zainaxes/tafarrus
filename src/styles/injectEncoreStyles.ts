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

    /* Non-color interactive affordance: selected states & forced-colors */
    [aria-current="page"],
    [aria-pressed="true"],
    [aria-selected="true"] {
      text-decoration: underline;
      text-underline-offset: 4px;
      text-decoration-thickness: 2px;
    }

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
        outline: 2px solid Highlight;
        outline-offset: -2px;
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
      transition: opacity 150ms cubic-bezier(0.2, 0, 0, 1);
    }
    @media (hover: hover) and (pointer: fine) {
      ::-webkit-scrollbar-thumb:hover {
        background: var(--taffarus-scrollbar-hover);
      }
      .encore-card:hover .encore-play-fab {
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
      .lawaih-play-all-btn:hover {
        background-color: var(--taffarus-bg-surface-hover) !important;
      }
      .encore-show-all:hover {
        color: var(--taffarus-text-primary) !important;
        text-decoration: underline;
      }
      .lawaih-borderless-card:hover {
        opacity: 0.92;
      }
    }
    .lawaih-embed-root {
      min-height: 100vh;
      min-height: 100dvh;
    }
    button, input, textarea, select { font-family: inherit; }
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
