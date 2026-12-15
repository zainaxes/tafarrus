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
    `      --taffarus-scrollbar: ${mode === 'light' ? 'rgba(0, 0, 0, 0.18)' : 'rgba(255, 255, 255, 0.18)'};`,
    `      --taffarus-scrollbar-hover: ${mode === 'light' ? 'rgba(0, 0, 0, 0.32)' : 'rgba(255, 255, 255, 0.30)'};`,
    `      --taffarus-row-hover: ${mode === 'light' ? 'rgba(0, 0, 0, 0.04)' : 'rgba(255, 255, 255, 0.06)'};`,
    `      --taffarus-shimmer-a: ${mode === 'light' ? '#ECECE8' : '#18181A'};`,
    `      --taffarus-shimmer-b: ${mode === 'light' ? '#E2E2DC' : '#222225'};`,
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
    }

    select {
      background-color: var(--taffarus-bg-elevated);
      color: var(--taffarus-text-primary);
    }

    :focus-visible {
      outline: 2px solid var(--taffarus-border-focus);
      outline-offset: 2px;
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
    .lawaih-shelf-scroll {
      scrollbar-width: none;
      -ms-overflow-style: none;
    }
    .lawaih-shelf-scroll::-webkit-scrollbar {
      display: none;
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
    }
  `;
  document.head.appendChild(style);
}
