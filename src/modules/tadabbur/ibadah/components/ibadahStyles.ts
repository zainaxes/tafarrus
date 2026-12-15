export const IBADAH_STYLES = `
  .ibadah-root {
    flex: 1;
    min-height: 0;
    width: 100%;
    overflow-y: auto;
    overflow-x: hidden;
    background-color: var(--bg-surface, #F4F4F2);
    color: var(--text-primary, #111111);
    font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
    box-sizing: border-box;
    padding: 16px clamp(14px, 3vw, 28px) calc(28px + env(safe-area-inset-bottom, 0px));
    transition: background-color 160ms ease, color 160ms ease;
  }

  .ibadah-container {
    width: 100%;
    max-width: 960px;
    margin: 0 auto;
    display: flex;
    flex-direction: column;
    gap: 18px;
    box-sizing: border-box;
  }

  .ibadah-sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
  }

  /* Top Bar & Segmented Tabs */
  .ibadah-topbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding-bottom: 12px;
    border-bottom: 1px solid var(--border-subtle, rgba(0, 0, 0, 0.08));
  }

  .ibadah-topbar-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    min-width: 0;
  }

  .ibadah-topbar-left {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }

  .ibadah-topbar-right {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }

  .ibadah-theme-mobile-only {
    display: none;
  }

  .ibadah-theme-desktop-only {
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }

  .ibadah-heading {
    margin: 0;
    font-size: 20px;
    font-weight: 700;
    letter-spacing: -0.02em;
    color: var(--text-primary, #111111);
    white-space: nowrap;
  }

  .ibadah-icon-btn,
  .ibadah-back-btn {
    min-height: 44px;
    min-width: 44px;
    padding: 0 12px 0 8px;
    border-radius: 9px;
    border: 1px solid var(--border-subtle, rgba(0, 0, 0, 0.08));
    background: transparent;
    color: var(--text-secondary, #4A4A4D);
    font-size: 13px;
    font-weight: 500;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    white-space: nowrap;
    flex-shrink: 0;
    transition: background-color 140ms ease, color 140ms ease, border-color 140ms ease;
  }

  .ibadah-icon-btn:hover,
  .ibadah-back-btn:hover {
    background-color: var(--bg-elevated, #FFFFFF);
    color: var(--text-primary, #111111);
  }

  .ibadah-theme-btn {
    min-height: 44px;
    padding: 0 12px;
    border-radius: 9px;
    border: 1px solid var(--border-subtle, rgba(0, 0, 0, 0.08));
    background-color: var(--bg-elevated, #FFFFFF);
    color: var(--text-secondary, #4A4A4D);
    font-size: 12px;
    font-weight: 500;
    cursor: pointer;
    white-space: nowrap;
    flex-shrink: 0;
    transition: background-color 140ms ease, color 140ms ease;
  }

  .ibadah-theme-btn:hover {
    background-color: var(--bg-elevated-hover, #E4E4DF);
    color: var(--text-primary, #111111);
  }

  .ibadah-segmented {
    display: inline-flex;
    align-items: center;
    padding: 3px;
    border-radius: 10px;
    background-color: var(--bg-elevated, #FFFFFF);
    border: 1px solid var(--border-subtle, rgba(0, 0, 0, 0.08));
    gap: 3px;
  }

  .ibadah-seg-btn {
    min-height: 38px;
    padding: 0 14px;
    border-radius: 7px;
    border: none;
    background: transparent;
    color: var(--text-secondary, #4A4A4D);
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
    white-space: nowrap;
    transition: background-color 140ms ease, color 140ms ease;
  }

  .ibadah-seg-btn-active {
    background-color: var(--brand-accent-muted, rgba(0, 0, 0, 0.08));
    color: var(--text-primary, #111111);
  }

  .ibadah-icon-btn:focus-visible,
  .ibadah-back-btn:focus-visible,
  .ibadah-theme-btn:focus-visible,
  .ibadah-seg-btn:focus-visible,
  .ibadah-chip:focus-visible,
  .ibadah-cat-card:focus-visible,
  .ibadah-tool-btn:focus-visible,
  .ibadah-pref-btn:focus-visible,
  .ibadah-tasbih-tap:focus-visible,
  .ibadah-tasbih-reset:focus-visible,
  .ibadah-reset-pack-btn:focus-visible,
  .ibadah-search-clear:focus-visible,
  .ibadah-guide-card:focus-visible,
  .ibadah-variant-card:focus-visible,
  .ibadah-variant-switch-btn:focus-visible,
  .ibadah-sheet-close:focus-visible,
  .ibadah-watch-full-btn:focus-visible,
  .ibadah-dock-btn:focus-visible,
  .ibadah-dock-lang-btn:focus-visible,
  .ibadah-step-clip-btn:focus-visible {
    outline: 2px solid var(--brand-accent, #111111);
    outline-offset: 2px;
  }

  .ibadah-panel {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .ibadah-home-stack {
    display: flex;
    flex-direction: column;
    gap: 16px;
    min-width: 0;
  }

  /* TimeContextStrip */
  .ibadah-time-strip {
    display: flex;
    align-items: center;
    gap: 8px;
    overflow-x: auto;
    overflow-y: hidden;
    flex-wrap: nowrap;
    padding-bottom: 2px;
    scrollbar-width: none;
    -webkit-overflow-scrolling: touch;
  }
  .ibadah-time-strip::-webkit-scrollbar {
    display: none;
  }

  .ibadah-chip {
    min-height: 44px;
    padding: 0 14px;
    border-radius: 10px;
    border: 1px solid var(--border-subtle, rgba(0, 0, 0, 0.08));
    background-color: var(--bg-elevated, #FFFFFF);
    color: var(--text-primary, #111111);
    font-size: 13px;
    font-weight: 500;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    gap: 8px;
    white-space: nowrap;
    flex-shrink: 0;
    transition: background-color 140ms ease, border-color 140ms ease;
  }

  .ibadah-chip:hover {
    background-color: var(--bg-elevated-hover, #E4E4DF);
  }

  .ibadah-chip-primary {
    border-color: var(--brand-accent, #111111);
    background-color: var(--brand-accent-muted, rgba(0, 0, 0, 0.08));
  }

  .ibadah-chip-metric {
    font-size: 12px;
    font-weight: 600;
    color: var(--brand-accent, #111111);
    font-variant-numeric: tabular-nums;
  }

  /* IbadahSearchBar */
  .ibadah-search-wrap {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .ibadah-search-box {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 46px;
    padding: 0 6px 0 14px;
    border-radius: 11px;
    border: 1px solid var(--border-subtle, rgba(0, 0, 0, 0.08));
    background-color: var(--bg-elevated, #FFFFFF);
    transition: border-color 140ms ease;
  }

  .ibadah-search-box:focus-within {
    border-color: var(--brand-accent, #111111);
  }

  .ibadah-search-icon {
    color: var(--text-secondary, #4A4A4D);
    flex-shrink: 0;
  }

  .ibadah-search-input {
    flex: 1;
    min-width: 0;
    height: 44px;
    border: none;
    background: transparent;
    color: var(--text-primary, #111111);
    font-size: 14px;
    font-family: inherit;
    outline: none;
  }

  .ibadah-search-input::placeholder {
    color: var(--text-secondary, #4A4A4D);
  }

  .ibadah-search-clear {
    min-width: 44px;
    min-height: 44px;
    border: none;
    border-radius: 8px;
    background: transparent;
    color: var(--text-secondary, #4A4A4D);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    flex-shrink: 0;
  }

  .ibadah-search-clear:hover {
    color: var(--text-primary, #111111);
  }

  .ibadah-search-status {
    font-size: 12px;
    color: var(--text-secondary, #4A4A4D);
    font-variant-numeric: tabular-nums;
    padding-inline-start: 2px;
  }

  /* DuaCategoryGrid */
  .ibadah-cat-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 12px;
  }

  .ibadah-cat-card {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 14px;
    min-height: 112px;
    padding: 16px;
    border-radius: 12px;
    border: 1px solid var(--border-subtle, rgba(0, 0, 0, 0.08));
    background-color: var(--bg-elevated, #FFFFFF);
    color: var(--text-primary, #111111);
    text-align: start;
    cursor: pointer;
    min-width: 0;
    transition: background-color 140ms ease, border-color 140ms ease, transform 140ms cubic-bezier(0.16, 1, 0.3, 1);
  }

  @media (hover: hover) and (pointer: fine) {
    .ibadah-cat-card:hover {
      background-color: var(--bg-elevated-hover, #E4E4DF);
      border-color: var(--brand-accent, #111111);
    }
  }

  .ibadah-cat-card:active {
    transform: scale(0.99);
  }

  .ibadah-cat-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    width: 100%;
  }

  .ibadah-cat-icon {
    color: var(--brand-accent, #111111);
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }

  .ibadah-cat-count {
    font-size: 12px;
    font-weight: 600;
    color: var(--text-secondary, #4A4A4D);
    font-variant-numeric: tabular-nums;
  }

  .ibadah-cat-copy {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
    width: 100%;
  }

  .ibadah-cat-title-en {
    font-size: 14px;
    font-weight: 600;
    color: var(--text-primary, #111111);
    line-height: 1.3;
  }

  .ibadah-cat-title-ur {
    font-family: var(--font-urdu, 'Jameel Noori Nastaleeq', 'Noto Nastaliq Urdu', serif);
    font-size: 15px;
    line-height: 2.35;
    letter-spacing: 0;
    font-synthesis: none;
    overflow: visible;
    color: var(--text-secondary, #4A4A4D);
    unicode-bidi: isolate;
    text-align: right;
  }

  /* DuaListView & Sticky Header */
  .ibadah-list-view {
    display: flex;
    flex-direction: column;
    gap: 16px;
    min-width: 0;
  }

  .ibadah-list-header {
    position: sticky;
    top: -16px;
    z-index: 15;
    margin-top: -10px;
    background-color: var(--bg-surface, #F4F4F2);
    border-bottom: 1px solid var(--border-subtle, rgba(0, 0, 0, 0.08));
    padding: 16px 0 8px;
  }

  .ibadah-list-header-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    min-height: 44px;
  }

  .ibadah-list-heading-group {
    display: flex;
    align-items: baseline;
    gap: 10px;
    min-width: 0;
    flex: 1;
    overflow: hidden;
  }

  .ibadah-list-title {
    margin: 0;
    font-size: 16px;
    font-weight: 700;
    color: var(--text-primary, #111111);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .ibadah-list-title-ur {
    font-family: var(--font-urdu, 'Jameel Noori Nastaleeq', 'Noto Nastaliq Urdu', serif);
    font-size: 16px;
    line-height: 2.3;
    letter-spacing: 0;
    font-synthesis: none;
    overflow: visible;
    color: var(--text-secondary, #4A4A4D);
    unicode-bidi: isolate;
    white-space: nowrap;
  }

  .ibadah-list-header-right {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    flex-shrink: 0;
  }

  .ibadah-list-fraction {
    font-size: 13px;
    font-weight: 600;
    color: var(--brand-accent, #111111);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .ibadah-reset-pack-btn {
    min-height: 44px;
    padding: 0 12px;
    border-radius: 9px;
    border: 1px solid var(--border-subtle, rgba(0, 0, 0, 0.08));
    background-color: var(--bg-elevated, #FFFFFF);
    color: var(--text-secondary, #4A4A4D);
    font-size: 12px;
    font-weight: 500;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    white-space: nowrap;
  }

  .ibadah-reset-pack-btn:hover {
    color: var(--text-primary, #111111);
    border-color: var(--brand-accent, #111111);
  }

  .ibadah-list-progress-track {
    width: 100%;
    height: 2px;
    margin-top: 6px;
    background-color: var(--border-subtle, rgba(0, 0, 0, 0.08));
    overflow: hidden;
  }

  .ibadah-list-progress-fill {
    width: 100%;
    height: 100%;
    background-color: var(--brand-accent, #111111);
    transform-origin: left center;
    transition: transform 200ms cubic-bezier(0.16, 1, 0.3, 1);
  }

  /* Dua Cards */
  .ibadah-card-stack {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  .ibadah-card-anchor {
    scroll-margin-top: 84px;
  }

  .ibadah-dua-card {
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding: 20px;
    border-radius: 12px;
    border: 1px solid var(--border-subtle, rgba(0, 0, 0, 0.08));
    background-color: var(--bg-elevated, #FFFFFF);
    box-sizing: border-box;
  }

  .ibadah-dua-header {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .ibadah-dua-meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    font-size: 12px;
    color: var(--text-secondary, #4A4A4D);
  }

  .ibadah-dua-title-row {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
  }

  .ibadah-dua-title-en {
    margin: 0;
    font-size: 16px;
    font-weight: 600;
    color: var(--text-primary, #111111);
    line-height: 1.35;
  }

  .ibadah-dua-title-ur {
    font-family: var(--font-urdu, 'Jameel Noori Nastaleeq', 'Noto Nastaliq Urdu', serif);
    font-size: 17px;
    line-height: 2.35;
    letter-spacing: 0;
    font-synthesis: none;
    overflow: visible;
    color: var(--text-secondary, #4A4A4D);
    unicode-bidi: isolate;
  }

  .ibadah-dua-arabic-box {
    padding: 12px 0 8px;
    border-top: 1px solid var(--border-subtle, rgba(0, 0, 0, 0.08));
    border-bottom: 1px solid var(--border-subtle, rgba(0, 0, 0, 0.08));
  }

  .ibadah-dua-arabic {
    margin: 0;
    font-family: var(--font-arabic-mushaf, 'KFGQPC Uthmanic Script HAFS', 'Amiri Quran', 'Scheherazade New', serif);
    line-height: 2.2;
    letter-spacing: 0;
    font-synthesis: none;
    text-align: right;
    color: var(--text-primary, #111111);
    unicode-bidi: isolate;
    white-space: pre-line;
  }

  .ibadah-arabic-fallback {
    font-size: 13px;
    color: var(--text-secondary, #4A4A4D);
    padding: 8px 0;
  }

  .ibadah-dua-toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .ibadah-dua-toolbar-group {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
  }

  .ibadah-tool-btn,
  .ibadah-pref-btn {
    min-height: 44px;
    min-width: 44px;
    padding: 0 11px;
    border-radius: 8px;
    border: 1px solid var(--border-subtle, rgba(0, 0, 0, 0.08));
    background: transparent;
    color: var(--text-secondary, #4A4A4D);
    font-size: 12px;
    font-weight: 500;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    white-space: nowrap;
    transition: background-color 140ms ease, color 140ms ease, border-color 140ms ease;
  }

  .ibadah-pref-btn {
    min-height: 36px;
    min-width: 36px;
    padding: 0 10px;
    font-size: 12px;
  }

  .ibadah-tool-btn:hover:not(:disabled),
  .ibadah-pref-btn:hover:not(:disabled) {
    background-color: var(--bg-elevated-hover, #E4E4DF);
    color: var(--text-primary, #111111);
  }

  .ibadah-tool-btn:disabled,
  .ibadah-pref-btn:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }

  .ibadah-tool-btn-active,
  .ibadah-pref-btn-active {
    border-color: var(--brand-accent, #111111);
    background-color: var(--brand-accent-muted, rgba(0, 0, 0, 0.08));
    color: var(--text-primary, #111111);
  }

  .ibadah-dua-phonetics {
    margin: 0;
    font-size: 13px;
    line-height: 1.6;
    color: var(--text-secondary, #4A4A4D);
    font-style: italic;
    unicode-bidi: isolate;
  }

  .ibadah-dua-urdu {
    margin: 0;
    font-family: var(--font-urdu, 'Jameel Noori Nastaleeq', 'Noto Nastaliq Urdu', serif);
    font-size: 18px;
    line-height: 2.45;
    letter-spacing: 0;
    font-synthesis: none;
    overflow: visible;
    text-align: right;
    color: var(--text-primary, #111111);
    unicode-bidi: isolate;
    white-space: pre-line;
  }

  .ibadah-dua-english {
    margin: 0;
    font-size: 14px;
    line-height: 1.65;
    color: var(--text-secondary, #4A4A4D);
    unicode-bidi: isolate;
    white-space: pre-line;
  }

  .ibadah-dua-virtue {
    margin: 0;
    font-size: 12px;
    line-height: 1.5;
    color: var(--text-secondary, #4A4A4D);
    padding-top: 6px;
    border-top: 1px solid var(--border-subtle, rgba(0, 0, 0, 0.08));
  }

  /* TasbihCounterBar */
  .ibadah-tasbih-wrap {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding-top: 6px;
    user-select: none;
    -webkit-user-select: none;
    touch-action: manipulation;
  }

  .ibadah-tasbih-track {
    width: 100%;
    height: 3px;
    border-radius: 99px;
    background-color: var(--border-subtle, rgba(0, 0, 0, 0.08));
    overflow: hidden;
  }

  .ibadah-tasbih-fill {
    width: 100%;
    height: 100%;
    background-color: var(--brand-accent, #111111);
    transform-origin: left center;
    transition: transform 160ms cubic-bezier(0.16, 1, 0.3, 1);
  }

  .ibadah-tasbih-row {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .ibadah-tasbih-tap {
    flex: 1;
    min-height: 48px;
    padding: 0 16px;
    border-radius: 10px;
    border: 1px solid var(--brand-accent, #111111);
    background-color: var(--brand-accent-muted, rgba(0, 0, 0, 0.08));
    color: var(--text-primary, #111111);
    font-size: 14px;
    font-weight: 600;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: space-between;
    user-select: none;
    -webkit-user-select: none;
    touch-action: manipulation;
    transition: transform 120ms ease, background-color 140ms ease;
  }

  .ibadah-tasbih-tap:active:not(:disabled) {
    transform: scale(0.99);
  }

  .ibadah-tasbih-tap-done {
    opacity: 0.72;
    cursor: default;
  }

  .ibadah-tasbih-label {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }

  .ibadah-tasbih-count {
    font-variant-numeric: tabular-nums;
    font-weight: 700;
  }

  .ibadah-tasbih-reset {
    min-width: 48px;
    min-height: 48px;
    border-radius: 10px;
    border: 1px solid var(--border-subtle, rgba(0, 0, 0, 0.08));
    background: transparent;
    color: var(--text-secondary, #4A4A4D);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    flex-shrink: 0;
    touch-action: manipulation;
  }

  .ibadah-tasbih-reset:hover:not(:disabled) {
    color: var(--text-primary, #111111);
    border-color: var(--brand-accent, #111111);
  }

  .ibadah-tasbih-reset:disabled {
    opacity: 0.35;
    cursor: not-allowed;
  }

  /* Empty State & Legacy Placeholder */
  .ibadah-empty-state,
  .ibadah-guides-placeholder {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 8px;
    padding: 48px 20px;
    border-radius: 12px;
    border: 1px solid var(--border-subtle, rgba(0, 0, 0, 0.08));
    background-color: var(--bg-elevated, #FFFFFF);
    color: var(--text-secondary, #4A4A4D);
    font-size: 14px;
    text-align: center;
  }

  .ibadah-placeholder-icon {
    color: var(--brand-accent, #111111);
  }

  .ibadah-placeholder-title {
    margin: 0;
    font-size: 16px;
    font-weight: 600;
    color: var(--text-primary, #111111);
  }

  .ibadah-placeholder-meta {
    margin: 0;
    font-size: 13px;
    color: var(--text-secondary, #4A4A4D);
  }

  /* ============================================================================
   * Phase 3 — Ibadah Guides Hub, Variant Selector Sheet, Sticky Video Dock & Stepper
   * ============================================================================ */

  .ibadah-guides-hub {
    display: flex;
    flex-direction: column;
    gap: 24px;
    min-width: 0;
  }

  .ibadah-guide-section {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .ibadah-guide-section-header {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 10px;
    padding-bottom: 6px;
    border-bottom: 1px solid var(--border-subtle, rgba(0, 0, 0, 0.08));
  }

  .ibadah-guide-section-title {
    margin: 0;
    font-size: 13px;
    font-weight: 700;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--text-secondary, #4A4A4D);
  }

  .ibadah-guide-section-ur {
    font-family: var(--font-urdu, 'Jameel Noori Nastaleeq', 'Noto Nastaliq Urdu', serif);
    font-size: 15px;
    line-height: 2.35;
    letter-spacing: 0;
    font-synthesis: none;
    overflow: visible;
    color: var(--text-secondary, #4A4A4D);
    unicode-bidi: isolate;
  }

  .ibadah-guide-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 12px;
  }

  .ibadah-guide-card {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 12px;
    min-height: 124px;
    padding: 15px;
    border-radius: 12px;
    border: 1px solid var(--border-subtle, rgba(0, 0, 0, 0.08));
    background-color: var(--bg-elevated, #FFFFFF);
    color: var(--text-primary, #111111);
    text-align: start;
    cursor: pointer;
    min-width: 0;
    transition: background-color 140ms ease, border-color 140ms ease, transform 140ms cubic-bezier(0.16, 1, 0.3, 1);
  }

  @media (hover: hover) and (pointer: fine) {
    .ibadah-guide-card:hover {
      background-color: var(--bg-elevated-hover, #E4E4DF);
      border-color: var(--brand-accent, #111111);
    }
  }

  .ibadah-guide-card:active {
    transform: scale(0.99);
  }

  .ibadah-guide-card-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    width: 100%;
  }

  .ibadah-guide-card-icon {
    color: var(--brand-accent, #111111);
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }

  .ibadah-guide-card-top-right {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }

  .ibadah-guide-variant-tag {
    font-size: 11px;
    font-weight: 600;
    color: var(--brand-accent, #111111);
    letter-spacing: 0.01em;
    white-space: nowrap;
  }

  .ibadah-guide-chevron {
    color: var(--text-secondary, #4A4A4D);
    flex-shrink: 0;
  }

  .ibadah-guide-card-body {
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
    width: 100%;
  }

  .ibadah-guide-card-title-en {
    font-size: 14px;
    font-weight: 600;
    color: var(--text-primary, #111111);
    line-height: 1.3;
  }

  .ibadah-guide-card-title-ur {
    font-family: var(--font-urdu, 'Jameel Noori Nastaleeq', 'Noto Nastaliq Urdu', serif);
    font-size: 15px;
    line-height: 2.35;
    letter-spacing: 0;
    font-synthesis: none;
    overflow: visible;
    color: var(--text-secondary, #4A4A4D);
    unicode-bidi: isolate;
    text-align: right;
  }

  .ibadah-guide-card-meta {
    font-size: 12px;
    color: var(--text-secondary, #4A4A4D);
    font-variant-numeric: tabular-nums;
  }

  /* VariantSelectorSheet Modal */
  .ibadah-sheet-backdrop {
    position: fixed;
    inset: 0;
    z-index: 60;
    background-color: rgba(0, 0, 0, 0.62);
    display: flex;
    align-items: flex-end;
    justify-content: center;
    padding: 16px;
    box-sizing: border-box;
  }

  .ibadah-sheet-panel {
    width: 100%;
    max-width: 520px;
    border-radius: 16px;
    border: 1px solid var(--border-subtle, rgba(0, 0, 0, 0.08));
    background-color: var(--bg-elevated, #FFFFFF);
    color: var(--text-primary, #111111);
    padding: 14px 18px 20px;
    display: flex;
    flex-direction: column;
    gap: 16px;
    box-sizing: border-box;
  }

  .ibadah-sheet-handle {
    width: 36px;
    height: 4px;
    border-radius: 99px;
    background-color: var(--border-subtle, rgba(0, 0, 0, 0.16));
    margin: 0 auto;
  }

  .ibadah-sheet-header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
  }

  .ibadah-sheet-title-wrap {
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
  }

  .ibadah-sheet-eyebrow {
    font-size: 11px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--brand-accent, #111111);
  }

  .ibadah-sheet-title {
    margin: 0;
    font-size: 17px;
    font-weight: 700;
    color: var(--text-primary, #111111);
  }

  .ibadah-sheet-title-ur {
    font-family: var(--font-urdu, 'Jameel Noori Nastaleeq', 'Noto Nastaliq Urdu', serif);
    font-size: 16px;
    line-height: 2.35;
    letter-spacing: 0;
    font-synthesis: none;
    overflow: visible;
    color: var(--text-secondary, #4A4A4D);
    unicode-bidi: isolate;
  }

  .ibadah-sheet-close {
    min-width: 44px;
    min-height: 44px;
    border-radius: 10px;
    border: 1px solid var(--border-subtle, rgba(0, 0, 0, 0.08));
    background: transparent;
    color: var(--text-secondary, #4A4A4D);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    flex-shrink: 0;
  }

  .ibadah-sheet-close:hover {
    color: var(--text-primary, #111111);
    background-color: var(--bg-elevated-hover, #E4E4DF);
  }

  .ibadah-variant-grid {
    display: grid;
    gap: 10px;
  }

  .ibadah-variant-grid-2 {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .ibadah-variant-grid-4 {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .ibadah-variant-card {
    min-height: 64px;
    padding: 12px 14px;
    border-radius: 12px;
    border: 1px solid var(--border-subtle, rgba(0, 0, 0, 0.08));
    background-color: var(--bg-surface, #F4F4F2);
    color: var(--text-primary, #111111);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    cursor: pointer;
    text-align: start;
    transition: border-color 140ms ease, background-color 140ms ease;
  }

  .ibadah-variant-card:hover {
    border-color: var(--brand-accent, #111111);
    background-color: var(--bg-elevated-hover, #E4E4DF);
  }

  .ibadah-variant-card-left {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }

  .ibadah-variant-icon {
    color: var(--brand-accent, #111111);
    display: inline-flex;
    flex-shrink: 0;
  }

  .ibadah-variant-labels {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .ibadah-variant-en {
    font-size: 14px;
    font-weight: 600;
    color: var(--text-primary, #111111);
  }

  .ibadah-variant-ur {
    font-family: var(--font-urdu, 'Jameel Noori Nastaleeq', 'Noto Nastaliq Urdu', serif);
    font-size: 15px;
    line-height: 2.3;
    letter-spacing: 0;
    font-synthesis: none;
    overflow: visible;
    color: var(--text-secondary, #4A4A4D);
    unicode-bidi: isolate;
  }

  /* GuideDetailView */
  .ibadah-guide-detail {
    display: flex;
    flex-direction: column;
    gap: 14px;
    min-width: 0;
  }

  .ibadah-guide-topbar {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding-bottom: 10px;
    border-bottom: 1px solid var(--border-subtle, rgba(0, 0, 0, 0.08));
  }

  .ibadah-guide-topbar-main {
    display: flex;
    align-items: center;
    gap: 12px;
    min-width: 0;
  }

  .ibadah-guide-title-group {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 10px;
    flex: 1;
    min-width: 0;
    flex-wrap: wrap;
  }

  .ibadah-guide-detail-title {
    margin: 0;
    font-size: 18px;
    font-weight: 700;
    color: var(--text-primary, #111111);
    line-height: 1.3;
  }

  .ibadah-guide-detail-title-ur {
    font-family: var(--font-urdu, 'Jameel Noori Nastaleeq', 'Noto Nastaliq Urdu', serif);
    font-size: 18px;
    line-height: 2.35;
    letter-spacing: 0;
    font-synthesis: none;
    overflow: visible;
    color: var(--text-secondary, #4A4A4D);
    unicode-bidi: isolate;
  }

  .ibadah-guide-topbar-controls {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    flex-wrap: wrap;
  }

  .ibadah-variant-switcher {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 4px;
    padding: 3px;
    border-radius: 9px;
    background-color: var(--bg-elevated, #FFFFFF);
    border: 1px solid var(--border-subtle, rgba(0, 0, 0, 0.08));
  }

  .ibadah-variant-switch-btn {
    min-height: 36px;
    padding: 0 11px;
    border-radius: 6px;
    border: none;
    background: transparent;
    color: var(--text-secondary, #4A4A4D);
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    white-space: nowrap;
  }

  .ibadah-variant-switch-btn-active {
    background-color: var(--brand-accent-muted, rgba(0, 0, 0, 0.08));
    color: var(--text-primary, #111111);
  }

  .ibadah-guide-prefs {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
  }

  .ibadah-summary-strip {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    flex-wrap: wrap;
    padding: 10px 14px;
    border-radius: 10px;
    border: 1px solid var(--border-subtle, rgba(0, 0, 0, 0.08));
    background-color: var(--bg-elevated, #FFFFFF);
  }

  .ibadah-summary-counts {
    display: inline-flex;
    align-items: center;
    gap: 14px;
    flex-wrap: wrap;
  }

  .ibadah-summary-item {
    font-size: 12px;
    color: var(--text-secondary, #4A4A4D);
    font-variant-numeric: tabular-nums;
  }

  .ibadah-summary-fard {
    color: var(--text-primary, #111111);
  }

  .ibadah-summary-num {
    color: var(--brand-accent, #111111);
    font-weight: 700;
  }

  .ibadah-summary-right {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
  }

  .ibadah-summary-scholar {
    font-size: 12px;
    color: var(--text-secondary, #4A4A4D);
  }

  .ibadah-watch-full-btn {
    min-height: 36px;
    padding: 0 12px;
    border-radius: 8px;
    border: 1px solid var(--brand-accent, #111111);
    background-color: var(--brand-accent-muted, rgba(0, 0, 0, 0.08));
    color: var(--text-primary, #111111);
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    white-space: nowrap;
  }

  .ibadah-watch-full-btn:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }

  /* Quick Decision Matrix */
  .ibadah-matrix-card {
    border-radius: 12px;
    border: 1px solid var(--border-subtle, rgba(0, 0, 0, 0.08));
    background-color: var(--bg-elevated, #FFFFFF);
    overflow: hidden;
  }

  .ibadah-matrix-header {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
    padding: 10px 14px;
    border-bottom: 1px solid var(--border-subtle, rgba(0, 0, 0, 0.08));
    background-color: var(--brand-accent-muted, rgba(0, 0, 0, 0.06));
  }

  .ibadah-matrix-col-label {
    font-size: 12px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--brand-accent, #111111);
  }

  .ibadah-matrix-rows {
    display: flex;
    flex-direction: column;
  }

  .ibadah-matrix-row {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
    padding: 12px 14px;
    border-bottom: 1px solid var(--border-subtle, rgba(0, 0, 0, 0.08));
  }

  .ibadah-matrix-row:last-child {
    border-bottom: none;
  }

  .ibadah-matrix-cell {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }

  .ibadah-matrix-en {
    font-size: 13px;
    line-height: 1.5;
    color: var(--text-primary, #111111);
  }

  .ibadah-matrix-ur {
    font-family: var(--font-urdu, 'Jameel Noori Nastaleeq', 'Noto Nastaliq Urdu', serif);
    font-size: 15px;
    line-height: 2.35;
    letter-spacing: 0;
    font-synthesis: none;
    overflow: visible;
    color: var(--text-secondary, #4A4A4D);
    text-align: right;
    unicode-bidi: isolate;
  }

  /* StickyVideoDock */
  .ibadah-video-dock {
    position: sticky;
    top: -16px;
    z-index: 20;
    background-color: var(--bg-surface, #F4F4F2);
    padding: 8px 0 4px;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .ibadah-video-frame-shell {
    border-radius: 12px;
    border: 1px solid var(--border-subtle, rgba(0, 0, 0, 0.08));
    background-color: var(--bg-elevated, #FFFFFF);
    overflow: hidden;
  }

  .ibadah-video-aspect {
    position: relative;
    width: 100%;
    aspect-ratio: 16 / 9;
    max-height: 360px;
    background-color: #050607;
  }

  .ibadah-r2-video {
    width: 100%;
    height: 100%;
    border: 0;
    display: block;
    object-fit: contain;
    background-color: #050607;
  }

  .ibadah-video-overlay {
    position: absolute;
    inset: 0;
    background-color: rgba(10, 11, 12, 0.84);
    color: #E5E5E7;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 10px;
    padding: 16px;
    text-align: center;
    font-size: 13px;
  }

  .ibadah-video-error-text {
    max-width: 340px;
    line-height: 1.45;
  }

  .ibadah-video-error-actions {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    justify-content: center;
  }

  .ibadah-dock-progress-track {
    width: 100%;
    height: 3px;
    background-color: var(--border-subtle, rgba(0, 0, 0, 0.08));
    overflow: hidden;
  }

  .ibadah-dock-progress-fill {
    width: 100%;
    height: 100%;
    background-color: var(--brand-accent, #111111);
    transform-origin: left center;
    transition: transform 120ms linear;
  }

  .ibadah-dock-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 8px 12px;
    border-radius: 10px;
    border: 1px solid var(--border-subtle, rgba(0, 0, 0, 0.08));
    background-color: var(--bg-elevated, #FFFFFF);
    flex-wrap: wrap;
  }

  .ibadah-dock-status {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  .ibadah-dock-step-label {
    font-size: 12px;
    font-weight: 600;
    color: var(--text-primary, #111111);
    white-space: nowrap;
    flex-shrink: 0;
    font-variant-numeric: tabular-nums;
  }

  .ibadah-dock-replay-inline {
    min-height: 30px;
    padding: 0 9px;
    border-radius: 7px;
    border: 1px solid var(--brand-accent, #111111);
    background-color: var(--brand-accent-muted, rgba(0, 0, 0, 0.08));
    color: var(--text-primary, #111111);
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    white-space: nowrap;
  }

  .ibadah-dock-controls {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
    flex-wrap: wrap;
  }

  .ibadah-dock-btn {
    min-height: 34px;
    padding: 0 10px;
    border-radius: 7px;
    border: 1px solid var(--border-subtle, rgba(0, 0, 0, 0.08));
    background: transparent;
    color: var(--text-primary, #111111);
    font-size: 12px;
    font-weight: 500;
    cursor: pointer;
    text-decoration: none;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    white-space: nowrap;
  }

  .ibadah-dock-btn:hover:not(:disabled) {
    border-color: var(--brand-accent, #111111);
    background-color: var(--bg-elevated-hover, #E4E4DF);
  }

  .ibadah-dock-btn-accent {
    border-color: var(--brand-accent, #111111);
    background-color: var(--brand-accent-muted, rgba(0, 0, 0, 0.08));
  }

  .ibadah-dock-lang-group {
    display: inline-flex;
    align-items: center;
    padding: 2px;
    border-radius: 7px;
    border: 1px solid var(--border-subtle, rgba(0, 0, 0, 0.08));
    background-color: var(--bg-surface, #F4F4F2);
  }

  .ibadah-dock-lang-btn {
    min-height: 30px;
    padding: 0 8px;
    border-radius: 5px;
    border: none;
    background: transparent;
    color: var(--text-secondary, #4A4A4D);
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    white-space: nowrap;
  }

  .ibadah-dock-lang-btn-active {
    background-color: var(--brand-accent-muted, rgba(0, 0, 0, 0.08));
    color: var(--text-primary, #111111);
  }

  .ibadah-dock-close {
    min-width: 34px;
    min-height: 34px;
    border-radius: 7px;
    border: 1px solid var(--border-subtle, rgba(0, 0, 0, 0.08));
    background: transparent;
    color: var(--text-secondary, #4A4A4D);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
  }

  .ibadah-dock-close:hover {
    color: var(--text-primary, #111111);
    background-color: var(--bg-elevated-hover, #E4E4DF);
  }

  @keyframes ibadah-spin-kf {
    from { transform: rotate(0deg); }
    to { transform: rotate(360deg); }
  }

  .ibadah-spin {
    animation: ibadah-spin-kf 0.9s linear infinite;
  }

  /* GuideStepCard */
  .ibadah-steps-list {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .ibadah-step-card {
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding: 18px 20px;
    border-radius: 12px;
    border: 1px solid var(--border-subtle, rgba(0, 0, 0, 0.08));
    background-color: var(--bg-elevated, #FFFFFF);
    transition: border-color 140ms ease, background-color 140ms ease;
  }

  .ibadah-step-card-active {
    border-color: var(--brand-accent, #111111);
  }

  .ibadah-step-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }

  .ibadah-step-badges {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    min-width: 0;
  }

  .ibadah-step-no {
    min-width: 28px;
    height: 28px;
    padding: 0 7px;
    border-radius: 7px;
    background-color: var(--brand-accent-muted, rgba(0, 0, 0, 0.08));
    color: var(--brand-accent, #111111);
    font-size: 12px;
    font-weight: 700;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    font-variant-numeric: tabular-nums;
  }

  .ibadah-ruling-tag {
    font-size: 11px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    padding: 4px 8px;
    border-radius: 6px;
    border: 1px solid var(--border-subtle, rgba(0, 0, 0, 0.10));
    color: var(--text-secondary, #4A4A4D);
    white-space: nowrap;
  }

  .ibadah-ruling-fard {
    border-color: var(--brand-accent, #111111);
    color: var(--brand-accent, #111111);
  }

  .ibadah-ruling-wajib {
    color: var(--text-primary, #111111);
  }

  .ibadah-clip-btn {
    position: relative;
    overflow: hidden;
    min-height: 36px;
    padding: 0 12px;
    border-radius: 8px;
    border: 1px solid var(--border-subtle, rgba(0, 0, 0, 0.12));
    background-color: var(--bg-surface, #F4F4F2);
    color: var(--text-primary, #111111);
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    white-space: nowrap;
    flex-shrink: 0;
    font-variant-numeric: tabular-nums;
    transition: border-color 140ms ease, background-color 140ms ease;
  }

  .ibadah-clip-btn:hover:not(:disabled) {
    border-color: var(--brand-accent, #111111);
    background-color: var(--brand-accent-muted, rgba(0, 0, 0, 0.08));
  }

  .ibadah-clip-btn-active {
    border-color: var(--brand-accent, #111111);
    background-color: var(--brand-accent-muted, rgba(0, 0, 0, 0.08));
  }

  .ibadah-clip-btn:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }

  .ibadah-clip-btn-content {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }

  .ibadah-clip-btn-label {
    font-variant-numeric: tabular-nums;
  }

  .ibadah-clip-progress-track {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    height: 2px;
    background-color: var(--border-subtle, rgba(0, 0, 0, 0.08));
  }

  .ibadah-clip-progress-fill {
    display: block;
    width: 100%;
    height: 100%;
    background-color: var(--brand-accent, #111111);
    transform-origin: left center;
    transition: transform 120ms linear;
  }

  .ibadah-step-body {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .ibadah-step-text-block {
    display: flex;
    flex-direction: column;
    gap: 5px;
  }

  .ibadah-step-heading-en {
    margin: 0;
    font-size: 16px;
    font-weight: 600;
    color: var(--text-primary, #111111);
    line-height: 1.35;
  }

  .ibadah-step-instruction-en {
    margin: 0;
    font-size: 14px;
    line-height: 1.6;
    color: var(--text-secondary, #4A4A4D);
  }

  .ibadah-step-ur-block {
    text-align: right;
    unicode-bidi: isolate;
  }

  .ibadah-step-heading-ur {
    margin: 0;
    font-family: var(--font-urdu, 'Jameel Noori Nastaleeq', 'Noto Nastaliq Urdu', serif);
    font-size: 18px;
    font-weight: 600;
    line-height: 2.35;
    letter-spacing: 0;
    font-synthesis: none;
    overflow: visible;
    color: var(--text-primary, #111111);
  }

  .ibadah-step-instruction-ur {
    margin: 0;
    font-family: var(--font-urdu, 'Jameel Noori Nastaleeq', 'Noto Nastaliq Urdu', serif);
    font-size: 17px;
    line-height: 2.45;
    letter-spacing: 0;
    font-synthesis: none;
    overflow: visible;
    color: var(--text-secondary, #4A4A4D);
  }

  .ibadah-step-recitation {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding-top: 12px;
    border-top: 1px solid var(--border-subtle, rgba(0, 0, 0, 0.08));
  }

  .ibadah-step-arabic {
    margin: 0;
    font-family: var(--font-arabic-mushaf, 'KFGQPC Uthmanic Script HAFS', 'Amiri Quran', 'Scheherazade New', serif);
    line-height: 2.2;
    letter-spacing: 0;
    font-synthesis: none;
    text-align: right;
    color: var(--text-primary, #111111);
    unicode-bidi: isolate;
    white-space: pre-line;
  }

  .ibadah-step-phonetics {
    margin: 0;
    font-size: 13px;
    line-height: 1.6;
    font-style: italic;
    color: var(--text-secondary, #4A4A4D);
  }

  .ibadah-step-translations {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .ibadah-step-trans-ur {
    margin: 0;
    font-family: var(--font-urdu, 'Jameel Noori Nastaleeq', 'Noto Nastaliq Urdu', serif);
    font-size: 17px;
    line-height: 2.4;
    letter-spacing: 0;
    font-synthesis: none;
    overflow: visible;
    text-align: right;
    color: var(--text-primary, #111111);
    unicode-bidi: isolate;
  }

  .ibadah-step-trans-en {
    margin: 0;
    font-size: 13px;
    line-height: 1.6;
    color: var(--text-secondary, #4A4A4D);
  }

  .ibadah-guide-pending-card {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    padding: 36px 20px;
    border-radius: 12px;
    border: 1px solid var(--border-subtle, rgba(0, 0, 0, 0.08));
    background-color: var(--bg-elevated, #FFFFFF);
    text-align: center;
  }

  .ibadah-guide-pending-title {
    margin: 0;
    font-size: 15px;
    font-weight: 600;
    color: var(--text-primary, #111111);
  }

  .ibadah-guide-pending-meta {
    margin: 0;
    font-size: 13px;
    color: var(--text-secondary, #4A4A4D);
    max-width: 440px;
    line-height: 1.5;
  }

  @media (max-width: 767px) {
    .ibadah-topbar {
      flex-direction: column;
      align-items: stretch;
      gap: 10px;
    }

    .ibadah-topbar-row {
      width: 100%;
    }

    .ibadah-theme-mobile-only {
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }

    .ibadah-theme-desktop-only {
      display: none;
    }

    .ibadah-topbar-right {
      width: 100%;
    }

    .ibadah-segmented {
      width: 100%;
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .ibadah-seg-btn {
      width: 100%;
      text-align: center;
    }

    .ibadah-cat-grid,
    .ibadah-guide-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 10px;
    }

    .ibadah-cat-card,
    .ibadah-guide-card {
      padding: 14px 12px;
      min-height: 108px;
    }

    .ibadah-dua-card,
    .ibadah-step-card {
      padding: 16px;
    }

    .ibadah-list-title-ur {
      display: none;
    }

    .ibadah-reset-pack-btn span {
      display: none;
    }

    .ibadah-dock-bar {
      padding: 6px 8px;
      gap: 6px;
    }

    .ibadah-dock-step-label {
      font-size: 12px;
      flex-shrink: 0;
    }

    .ibadah-dock-scholar {
      display: none;
    }

    .ibadah-dock-btn {
      padding: 0 8px;
      font-size: 12px;
    }

    .ibadah-dock-lang-btn {
      padding: 0 7px;
      font-size: 11px;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .ibadah-root,
    .ibadah-icon-btn,
    .ibadah-back-btn,
    .ibadah-theme-btn,
    .ibadah-seg-btn,
    .ibadah-chip,
    .ibadah-search-box,
    .ibadah-cat-card,
    .ibadah-list-progress-fill,
    .ibadah-tool-btn,
    .ibadah-pref-btn,
    .ibadah-tasbih-fill,
    .ibadah-tasbih-tap,
    .ibadah-dock-progress-fill {
      transition: none !important;
      animation: none !important;
    }
  }
`;
