/**
 * Canonical Z-Index Stacking Registry for Taffarus.
 * Every shell, player, popover, drawer, modal, and toast layer MUST reference Z_LAYERS
 * (or its legacy Z_INDEX aliases mapped 1:1 to Z_LAYERS). Never hardcode magic numbers.
 */
export const Z_LAYERS = {
  base: 0,
  cardOverlay: 10,
  stickySubheader: 20,
  sidebar: 30,
  topHeader: 40,
  playerBar: 50,
  popover: 60,
  drawer: 70,
  modalBackdrop: 80,
  modalContent: 90,
  toast: 100,
} as const;

export type ZLayerKey = keyof typeof Z_LAYERS;

/**
 * Backward-compatible aliases mapped strictly 1:1 to Z_LAYERS so existing components
 * automatically inherit the canonical stacking hierarchy.
 */
export const Z_INDEX = {
  BASE: Z_LAYERS.base,
  CARD_OVERLAY: Z_LAYERS.cardOverlay,
  STICKY_SUBHEADER: Z_LAYERS.stickySubheader,
  SIDEBAR: Z_LAYERS.sidebar,
  STICKY_HEADER: Z_LAYERS.topHeader,
  PLAYER_BAR: Z_LAYERS.playerBar,
  POPOVER_MENU: Z_LAYERS.popover,
  DRAWER_BACKDROP: Z_LAYERS.drawer,
  DRAWER_PANEL: Z_LAYERS.drawer,
  MODAL_BACKDROP: Z_LAYERS.modalBackdrop,
  MODAL_CONTENT: Z_LAYERS.modalContent,
  FULLSCREEN_OVERLAY: Z_LAYERS.modalContent,
  TOAST: Z_LAYERS.toast,
} as const;

/**
 * Local stacking offsets strictly inside isolated overflow:hidden / position:relative containers.
 */
export const Z_LOCAL = {
  CONTENT: 1,
  CONTENT_RAISED: 2,
  CHROME: 10,
  CONTROLS: 15,
  CHROME_TOP: 20,
} as const;
