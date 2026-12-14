import { Platform } from 'react-native';

const STYLE_ELEMENT_ID = 'lawaih-encore-global-styles';

export function injectEncoreStyles(): void {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return;
  if (document.getElementById(STYLE_ELEMENT_ID)) return;

  const style = document.createElement('style');
  style.id = STYLE_ELEMENT_ID;
  style.textContent = `
    * {
      box-sizing: border-box;
    }

    ::-webkit-scrollbar {
      width: 8px;
      height: 8px;
    }
    ::-webkit-scrollbar-track {
      background: transparent;
    }
    ::-webkit-scrollbar-thumb {
      background: rgba(229, 229, 231, 0.16);
      border-radius: 9999px;
    }
    .encore-card {
      position: relative;
      transition: transform 160ms ease, opacity 160ms ease, background-color 160ms ease;
    }
    @media (hover: hover) and (pointer: fine) {
      ::-webkit-scrollbar-thumb:hover {
        background: rgba(229, 229, 231, 0.28);
      }
      .encore-card:hover .encore-play-fab {
        opacity: 1 !important;
        transform: translateY(0) !important;
      }
      .encore-row:hover {
        background-color: rgba(255, 255, 255, 0.06);
      }
      .encore-row:hover .encore-row-play {
        opacity: 1 !important;
      }
      .lawaih-borderless-card:hover {
        opacity: 0.96;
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
        #1C1D20 0%,
        #242528 50%,
        #1C1D20 100%
      );
      background-size: 200% 100%;
      animation: taffarusShimmer 1.4s ease-in-out infinite;
    }
    @media (prefers-reduced-motion: reduce) {
      .taffarus-shimmer,
      .encore-skeleton {
        animation: none;
        background: #1C1D20;
      }
    }
  `;
  document.head.appendChild(style);
}
