import React from 'react';
import { StyleProp, StyleSheet, ViewStyle } from 'react-native';
import { ICON_PATHS, SvgShape } from './iconPaths.generated';
import { SolarIcon, type SolarIconName, type SolarWeight } from './SolarIcons';

const SOLAR_ICON_MAP: Record<string, { name: SolarIconName; weight?: SolarWeight }> = {
  home: { name: 'home', weight: 'BoldDuotone' },
  'home-outline': { name: 'home', weight: 'LineDuotone' },
  compass: { name: 'compass', weight: 'BoldDuotone' },
  'compass-outline': { name: 'compass', weight: 'LineDuotone' },
  search: { name: 'search', weight: 'BoldDuotone' },
  'search-outline': { name: 'search', weight: 'LineDuotone' },
  book: { name: 'book', weight: 'BoldDuotone' },
  'book-outline': { name: 'book', weight: 'LineDuotone' },
  library: { name: 'library', weight: 'BoldDuotone' },
  'library-outline': { name: 'library', weight: 'LineDuotone' },
  heart: { name: 'heart', weight: 'BoldDuotone' },
  'heart-outline': { name: 'heart', weight: 'LineDuotone' },
  'thumbs-up': { name: 'like', weight: 'BoldDuotone' },
  'thumbs-up-outline': { name: 'like', weight: 'LineDuotone' },
  'thumbs-down': { name: 'dislike', weight: 'BoldDuotone' },
  'thumbs-down-outline': { name: 'dislike', weight: 'LineDuotone' },
  bookmark: { name: 'bookmark', weight: 'BoldDuotone' },
  'bookmark-outline': { name: 'bookmark', weight: 'LineDuotone' },
  play: { name: 'play', weight: 'BoldDuotone' },
  'play-outline': { name: 'play', weight: 'LineDuotone' },
  'play-circle': { name: 'play-circle', weight: 'BoldDuotone' },
  'play-circle-outline': { name: 'play-circle', weight: 'LineDuotone' },
  pause: { name: 'pause', weight: 'BoldDuotone' },
  'pause-outline': { name: 'pause', weight: 'LineDuotone' },
  'play-skip-back': { name: 'skip-prev', weight: 'BoldDuotone' },
  'play-skip-forward': { name: 'skip-next', weight: 'BoldDuotone' },
  'step-backward': { name: 'skip-prev', weight: 'BoldDuotone' },
  'step-forward': { name: 'skip-next', weight: 'BoldDuotone' },
  'volume-high': { name: 'volume-loud', weight: 'LineDuotone' },
  'volume-high-outline': { name: 'volume-loud', weight: 'LineDuotone' },
  'volume-medium': { name: 'volume-small', weight: 'LineDuotone' },
  'volume-low': { name: 'volume-small', weight: 'LineDuotone' },
  'volume-mute': { name: 'volume-mute', weight: 'LineDuotone' },
  'volume-off': { name: 'volume-mute', weight: 'LineDuotone' },
  close: { name: 'close', weight: 'LineDuotone' },
  'close-outline': { name: 'close', weight: 'LineDuotone' },
  'close-circle': { name: 'close', weight: 'BoldDuotone' },
  'close-circle-outline': { name: 'close', weight: 'LineDuotone' },
  'arrow-back': { name: 'arrow-left', weight: 'LineDuotone' },
  'arrow-back-outline': { name: 'arrow-left', weight: 'LineDuotone' },
  'chevron-back': { name: 'chevron-left', weight: 'LineDuotone' },
  'chevron-left': { name: 'chevron-left', weight: 'LineDuotone' },
  'chevron-forward': { name: 'chevron-right', weight: 'LineDuotone' },
  'chevron-right': { name: 'chevron-right', weight: 'LineDuotone' },
  'chevron-down': { name: 'chevron-down', weight: 'LineDuotone' },
  'chevron-up': { name: 'chevron-up', weight: 'LineDuotone' },
  add: { name: 'add', weight: 'LineDuotone' },
  'add-outline': { name: 'add', weight: 'LineDuotone' },
  'add-circle': { name: 'add-circle', weight: 'BoldDuotone' },
  'add-circle-outline': { name: 'add-circle', weight: 'LineDuotone' },
  settings: { name: 'settings', weight: 'BoldDuotone' },
  'settings-outline': { name: 'settings', weight: 'LineDuotone' },
  gear: { name: 'settings', weight: 'LineDuotone' },
  cog: { name: 'settings', weight: 'LineDuotone' },
  notifications: { name: 'bell', weight: 'BoldDuotone' },
  'notifications-outline': { name: 'bell', weight: 'LineDuotone' },
  'notifications-off-outline': { name: 'bell-off', weight: 'LineDuotone' },
  'options-outline': { name: 'tuning', weight: 'LineDuotone' },
  options: { name: 'tuning', weight: 'BoldDuotone' },
  'sync-outline': { name: 'refresh', weight: 'LineDuotone' },
  'refresh-outline': { name: 'refresh', weight: 'LineDuotone' },
  'refresh-circle-outline': { name: 'restart', weight: 'LineDuotone' },
  'download-outline': { name: 'download', weight: 'LineDuotone' },
  'cloud-download-outline': { name: 'download', weight: 'LineDuotone' },
  'cloud-upload-outline': { name: 'cloud-upload', weight: 'LineDuotone' },
  'share-outline': { name: 'share', weight: 'LineDuotone' },
  'share-social-outline': { name: 'share', weight: 'LineDuotone' },
  'trash-outline': { name: 'trash', weight: 'LineDuotone' },
  trash: { name: 'trash', weight: 'BoldDuotone' },
  'folder-outline': { name: 'folder', weight: 'LineDuotone' },
  folder: { name: 'folder', weight: 'BoldDuotone' },
  'person-outline': { name: 'user', weight: 'LineDuotone' },
  'person-circle-outline': { name: 'user', weight: 'LineDuotone' },
  person: { name: 'user', weight: 'BoldDuotone' },
  'mic-outline': { name: 'mic', weight: 'LineDuotone' },
  mic: { name: 'mic', weight: 'BoldDuotone' },
  'musical-notes': { name: 'music', weight: 'BoldDuotone' },
  'musical-notes-outline': { name: 'music', weight: 'LineDuotone' },
  'musical-note': { name: 'music', weight: 'BoldDuotone' },
  'musical-note-outline': { name: 'music', weight: 'LineDuotone' },
  'headset-outline': { name: 'headphones', weight: 'LineDuotone' },
  'shield-checkmark-outline': { name: 'shield-check', weight: 'LineDuotone' },
  'shield-checkmark': { name: 'shield-check', weight: 'BoldDuotone' },
  'checkmark-circle': { name: 'check-circle', weight: 'BoldDuotone' },
  'checkmark-circle-outline': { name: 'check-circle', weight: 'LineDuotone' },
  'information-circle-outline': { name: 'info-circle', weight: 'LineDuotone' },
  'document-text-outline': { name: 'document', weight: 'LineDuotone' },
  'ellipsis-vertical': { name: 'more-vertical', weight: 'LineDuotone' },
  'time-outline': { name: 'clock', weight: 'LineDuotone' },
  'calendar-outline': { name: 'calendar', weight: 'LineDuotone' },
  'globe-outline': { name: 'globe', weight: 'LineDuotone' },
  'sunny-outline': { name: 'sun', weight: 'LineDuotone' },
  'moon-outline': { name: 'moon', weight: 'LineDuotone' },
  'repeat-outline': { name: 'repeat', weight: 'LineDuotone' },
  repeat: { name: 'repeat', weight: 'BoldDuotone' },
  'shuffle-outline': { name: 'shuffle', weight: 'LineDuotone' },
  shuffle: { name: 'shuffle', weight: 'BoldDuotone' },
  'radio-outline': { name: 'radio', weight: 'LineDuotone' },
  'list-outline': { name: 'list', weight: 'LineDuotone' },
  list: { name: 'list', weight: 'LineDuotone' },
  'star-outline': { name: 'star', weight: 'LineDuotone' },
  star: { name: 'star', weight: 'BoldDuotone' },
  'copy-outline': { name: 'copy', weight: 'LineDuotone' },
  'link-outline': { name: 'link', weight: 'LineDuotone' },
  'open-outline': { name: 'external-link', weight: 'LineDuotone' },
  'lock-closed-outline': { name: 'lock', weight: 'LineDuotone' },
  'log-out-outline': { name: 'logout', weight: 'LineDuotone' },
  'help-circle-outline': { name: 'question-circle', weight: 'LineDuotone' },
  'filter-outline': { name: 'filter', weight: 'LineDuotone' },
  'eye-outline': { name: 'eye', weight: 'LineDuotone' },
  'images-outline': { name: 'gallery', weight: 'LineDuotone' },
  'image-outline': { name: 'gallery', weight: 'LineDuotone' },
  'film-outline': { name: 'film', weight: 'LineDuotone' },
  'videocam-outline': { name: 'videocam', weight: 'LineDuotone' },
  'archive-outline': { name: 'archive', weight: 'LineDuotone' },
  'chatbubble-outline': { name: 'chat-dots', weight: 'LineDuotone' },
  'layers-outline': { name: 'layers', weight: 'LineDuotone' },
  'location-outline': { name: 'map-point', weight: 'LineDuotone' },
  'arrow-up-circle-outline': { name: 'refresh', weight: 'LineDuotone' },
  'arrow-down-circle-outline': { name: 'download', weight: 'LineDuotone' },
  'arrow-down-circle': { name: 'download', weight: 'BoldDuotone' },
  'expand-outline': { name: 'full-screen', weight: 'LineDuotone' },
  'albums-outline': { name: 'album', weight: 'LineDuotone' },
  albums: { name: 'album', weight: 'BoldDuotone' },
  'analytics-outline': { name: 'graph-up', weight: 'LineDuotone' },
  analytics: { name: 'graph-up', weight: 'BoldDuotone' },
  'bookmarks-outline': { name: 'bookmark', weight: 'LineDuotone' },
  bookmarks: { name: 'bookmark', weight: 'BoldDuotone' },
  'car-outline': { name: 'car', weight: 'LineDuotone' },
  car: { name: 'car', weight: 'BoldDuotone' },
  'car-sport-outline': { name: 'car', weight: 'LineDuotone' },
  checkmark: { name: 'check', weight: 'LineDuotone' },
  'cloud-offline-outline': { name: 'cloud-cross', weight: 'LineDuotone' },
  'code-slash-outline': { name: 'code', weight: 'LineDuotone' },
  'contrast-outline': { name: 'contrast', weight: 'LineDuotone' },
  'document-outline': { name: 'document', weight: 'LineDuotone' },
  'ellipsis-horizontal': { name: 'more-horizontal', weight: 'LineDuotone' },
  email: { name: 'mail', weight: 'LineDuotone' },
  'mail-outline': { name: 'mail', weight: 'LineDuotone' },
  'flag-outline': { name: 'flag', weight: 'LineDuotone' },
  flag: { name: 'flag', weight: 'BoldDuotone' },
  'hardware-chip-outline': { name: 'cpu', weight: 'LineDuotone' },
  headset: { name: 'headphones', weight: 'BoldDuotone' },
  'language-outline': { name: 'translation', weight: 'LineDuotone' },
  'laptop-outline': { name: 'laptop', weight: 'LineDuotone' },
  message: { name: 'chat-dots', weight: 'LineDuotone' },
  'paper-plane-outline': { name: 'send', weight: 'LineDuotone' },
  'people-outline': { name: 'users-group', weight: 'LineDuotone' },
  'phone-portrait-outline': { name: 'smartphone', weight: 'LineDuotone' },
  'play-skip-back-outline': { name: 'skip-prev', weight: 'LineDuotone' },
  'play-skip-forward-outline': { name: 'skip-next', weight: 'LineDuotone' },
  'radio-button-on-outline': { name: 'record-circle', weight: 'LineDuotone' },
  'reader-outline': { name: 'book-open', weight: 'LineDuotone' },
  refresh: { name: 'refresh', weight: 'LineDuotone' },
  'remove-circle-outline': { name: 'minus-circle', weight: 'LineDuotone' },
  'remove-outline': { name: 'minus', weight: 'LineDuotone' },
  'share-social': { name: 'share', weight: 'BoldDuotone' },
  'sparkles-outline': { name: 'sparkles', weight: 'LineDuotone' },
  sparkles: { name: 'sparkles', weight: 'BoldDuotone' },
  'swap-horizontal': { name: 'swap-horizontal', weight: 'LineDuotone' },
  'swap-vertical-outline': { name: 'swap-vertical', weight: 'LineDuotone' },
  'volume-low-outline': { name: 'volume-small', weight: 'LineDuotone' },
  'volume-medium-outline': { name: 'volume-loud', weight: 'LineDuotone' },
  'volume-mute-outline': { name: 'volume-mute', weight: 'LineDuotone' },
  'volume-off-outline': { name: 'volume-mute', weight: 'LineDuotone' },
  'cloud-outline': { name: 'cloud', weight: 'LineDuotone' },
  'folder-open-outline': { name: 'folder', weight: 'LineDuotone' },
  'pause-circle': { name: 'play-circle', weight: 'BoldDuotone' },
  'pause-circle-outline': { name: 'play-circle', weight: 'LineDuotone' },
  'chevron-back-outline': { name: 'chevron-left', weight: 'LineDuotone' },
  'chevron-forward-outline': { name: 'chevron-right', weight: 'LineDuotone' },
  'chevron-down-outline': { name: 'chevron-down', weight: 'LineDuotone' },
  'chevron-up-outline': { name: 'chevron-up', weight: 'LineDuotone' },
  'alert-circle-outline': { name: 'danger-circle', weight: 'LineDuotone' },
  'warning-outline': { name: 'danger-triangle', weight: 'LineDuotone' },
  'flash-outline': { name: 'sparkles', weight: 'LineDuotone' },
  'scan-outline': { name: 'scanner', weight: 'LineDuotone' },
  'qr-code-outline': { name: 'barcode', weight: 'LineDuotone' },
  'menu-outline': { name: 'list', weight: 'LineDuotone' },
  'pencil-outline': { name: 'pen', weight: 'LineDuotone' },
  'create-outline': { name: 'pen', weight: 'LineDuotone' },
  'eye-off-outline': { name: 'eye', weight: 'LineDuotone' },
  'log-in-outline': { name: 'user', weight: 'LineDuotone' },
  'person-add-outline': { name: 'user', weight: 'LineDuotone' },
  'checkmark-done-outline': { name: 'check-read', weight: 'LineDuotone' },
  'checkmark-outline': { name: 'check', weight: 'LineDuotone' },
  'send-outline': { name: 'send', weight: 'LineDuotone' },
  'wifi-outline': { name: 'radio', weight: 'LineDuotone' },
  'cloud-done-outline': { name: 'check-circle', weight: 'LineDuotone' },
  'arrow-forward': { name: 'arrow-right', weight: 'LineDuotone' },
  'arrow-forward-outline': { name: 'arrow-right', weight: 'LineDuotone' },
};

const ICON_ALIASES: Record<string, string> = {
  'bluetooth-b': 'bluetooth',
  'chevron-left': 'chevron-back',
  'chevron-right': 'chevron-forward',
  'heart-o': 'heart-outline',
  microphone: 'mic',
  'more-horizontal': 'ellipsis-horizontal',
  'playlist-play': 'list',
  speaker: 'volume-high-outline',
  'step-backward': 'play-skip-back',
  'step-forward': 'play-skip-forward',
  gear: 'settings-outline',
  cog: 'settings-outline',
  devices: 'phone-portrait-outline',
  'library-music': 'library-outline',
  'account-music': 'person-outline',
  'play-outline': 'play',
  'pause-outline': 'pause',
  'musical-note': 'musical-notes',
  'musical-note-outline': 'musical-notes-outline',
};

function resolveIconShapes(name: string): SvgShape[] | null {
  const key = ICON_ALIASES[name] || name;
  return ICON_PATHS[key] || ICON_PATHS['ellipse-outline'] || null;
}

export interface VectorIconProps {
  name: string;
  size?: number;
  color?: string;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  accessible?: boolean;
}

function renderWebShape(shape: SvgShape, idx: number, color: string) {
  const common: Record<string, unknown> = {
    fill: shape.fill === 'none' ? 'none' : shape.fill || color,
    stroke: shape.stroke === 'currentColor' ? color : shape.stroke,
    strokeWidth: shape.strokeWidth ? Number(shape.strokeWidth) : undefined,
    strokeLinecap: shape.strokeLinecap as 'round' | 'butt' | 'square' | undefined,
    strokeLinejoin: shape.strokeLinejoin as 'round' | 'bevel' | 'miter' | undefined,
    strokeMiterlimit: shape.strokeMiterlimit ? Number(shape.strokeMiterlimit) : undefined,
    fillRule: shape.fillRule as 'evenodd' | 'nonzero' | undefined,
  };

  switch (shape.tag) {
    case 'path':
      return <path key={idx} {...(common as any)} d={shape.d} />;
    case 'circle':
      return <circle key={idx} {...(common as any)} cx={shape.cx} cy={shape.cy} r={shape.r} />;
    case 'rect':
      return (
        <rect
          key={idx}
          {...(common as any)}
          x={shape.x}
          y={shape.y}
          rx={shape.rx}
          ry={shape.ry}
          width={shape.width}
          height={shape.height}
        />
      );
    case 'line':
      return <line key={idx} {...(common as any)} x1={shape.x1} y1={shape.y1} x2={shape.x2} y2={shape.y2} />;
    case 'polyline':
      return <polyline key={idx} {...(common as any)} points={shape.points} />;
    case 'polygon':
      return <polygon key={idx} {...(common as any)} points={shape.points} />;
    case 'ellipse':
      return (
        <ellipse
          key={idx}
          {...(common as any)}
          cx={shape.cx}
          cy={shape.cy}
          rx={shape.rx}
          ry={shape.ry}
        />
      );
    default:
      return null;
  }
}

export const BaseVectorIcon: React.FC<VectorIconProps> = ({
  name,
  size = 20,
  color = '#FFFFFF',
  style,
  accessibilityLabel,
}) => {
  const rawName = String(name || '');
  const flatStyle = style ? (StyleSheet.flatten(style) as React.CSSProperties) : undefined;
  const solarSpec = SOLAR_ICON_MAP[rawName];
  if (solarSpec) {
    return (
      <SolarIcon
        name={solarSpec.name}
        weight={solarSpec.weight || 'LineDuotone'}
        size={size}
        color={color}
        style={flatStyle}
        aria-hidden={!accessibilityLabel}
      />
    );
  }
  const shapes = resolveIconShapes(rawName) || ICON_PATHS.play || [];

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 512 512"
      aria-label={accessibilityLabel}
      aria-hidden={accessibilityLabel ? undefined : true}
      focusable="false"
      style={{ display: 'inline-block', flexShrink: 0, ...flatStyle }}
    >
      {shapes.map((s, idx) => renderWebShape(s, idx, color))}
    </svg>
  );
};

const GLYPH_MAP: Record<string, boolean> = Object.keys(ICON_PATHS).reduce(
  (acc, k) => {
    acc[k] = true;
    return acc;
  },
  {} as Record<string, boolean>
);
for (const k of Object.keys(ICON_ALIASES)) {
  GLYPH_MAP[k] = true;
}

type IconComponent = React.FC<VectorIconProps> & {
  glyphMap: Record<string, boolean>;
  font: Record<string, never>;
};

function makeIconFamily(): IconComponent {
  const Comp = ((props: VectorIconProps) => <BaseVectorIcon {...props} />) as IconComponent;
  Comp.glyphMap = GLYPH_MAP;
  Comp.font = {};
  return Comp;
}

export const Ionicons = makeIconFamily();
export const Feather = makeIconFamily();
export const FontAwesome = makeIconFamily();
export const MaterialIcons = makeIconFamily();
export const MaterialCommunityIcons = makeIconFamily();
export const Entypo = makeIconFamily();
export type IoniconName = keyof typeof GLYPH_MAP | string;
export default Ionicons;
