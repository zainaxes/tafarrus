/**
 * Web compatibility shim redirecting `lucide-react` imports to Taffarus's
 * unified `@solar-icons/react` (`SolarIcon`) library so every screen on web
 * shares one consistent icon family matching the left navigation rail.
 */
import React from 'react';
import { SolarIcon, type SolarIconName, type SolarWeight } from './SolarIcons';

export interface LucideProps extends React.SVGProps<SVGSVGElement> {
  size?: number | string;
  color?: string;
  strokeWidth?: number | string;
  absoluteStrokeWidth?: boolean;
}

export type LucideIcon = React.FC<LucideProps>;

function makeLucideSolar(name: SolarIconName, weight: SolarWeight = 'LineDuotone'): LucideIcon {
  const Comp: LucideIcon = ({
    size = 20,
    color = 'currentColor',
    className,
    style,
    'aria-hidden': ariaHidden,
  }) => {
    const numericSize = typeof size === 'string' ? Number.parseFloat(size) || 20 : size;
    const isHidden = ariaHidden === false || ariaHidden === 'false' ? false : true;
    return (
      <SolarIcon
        name={name}
        weight={weight}
        size={numericSize}
        color={color}
        className={className}
        style={style as React.CSSProperties | undefined}
        aria-hidden={isHidden}
      />
    );
  };
  Comp.displayName = `Solar(${name})`;
  return Comp;
}

export const AlertCircle = makeLucideSolar('danger-circle');
export const AlertTriangle = makeLucideSolar('danger-triangle');
export const ArrowLeft = makeLucideSolar('arrow-left');
export const ArrowRight = makeLucideSolar('arrow-right');
export const Bell = makeLucideSolar('bell');
export const BellOff = makeLucideSolar('bell-off');
export const Bookmark = makeLucideSolar('bookmark');
export const BookOpen = makeLucideSolar('book-open');
export const Building2 = makeLucideSolar('buildings');
export const Camera = makeLucideSolar('camera');
export const CameraOff = makeLucideSolar('camera-off');
export const Check = makeLucideSolar('check');
export const CheckCheck = makeLucideSolar('check-read');
export const CheckCircle2 = makeLucideSolar('check-circle');
export const ChevronDown = makeLucideSolar('chevron-down');
export const ChevronLeft = makeLucideSolar('chevron-left');
export const ChevronRight = makeLucideSolar('chevron-right');
export const ChevronUp = makeLucideSolar('chevron-up');
export const Clock = makeLucideSolar('clock');
export const Copy = makeLucideSolar('copy');
export const Crosshair = makeLucideSolar('target');
export const Download = makeLucideSolar('download');
export const ExternalLink = makeLucideSolar('external-link');
export const FileJson = makeLucideSolar('file-json');
export const FileText = makeLucideSolar('file-text');
export const Flag = makeLucideSolar('flag');
export const Flashlight = makeLucideSolar('flashlight');
export const FlashlightOff = makeLucideSolar('flashlight-off');
export const FolderPlus = makeLucideSolar('folder-add');
export const Hash = makeLucideSolar('hashtag');
export const Headphones = makeLucideSolar('headphones');
export const HelpCircle = makeLucideSolar('question-circle');
export const Highlighter = makeLucideSolar('pen');
export const Keyboard = makeLucideSolar('keyboard');
export const ListFilter = makeLucideSolar('filter');
export const Loader = makeLucideSolar('refresh');
export const Loader2 = makeLucideSolar('refresh');
export const MapPin = makeLucideSolar('map-point');
export const Minus = makeLucideSolar('minus');
export const PanelRight = makeLucideSolar('sidebar');
export const Pause = makeLucideSolar('pause', 'BoldDuotone');
export const Play = makeLucideSolar('play', 'BoldDuotone');
export const Plus = makeLucideSolar('add');
export const RefreshCw = makeLucideSolar('refresh');
export const RotateCcw = makeLucideSolar('undo');
export const ScanBarcode = makeLucideSolar('barcode');
export const Search = makeLucideSolar('search');
export const Share2 = makeLucideSolar('share');
export const ShieldAlert = makeLucideSolar('shield-warning');
export const SkipBack = makeLucideSolar('skip-prev');
export const SkipForward = makeLucideSolar('skip-next');
export const SlidersHorizontal = makeLucideSolar('settings');
export const Sparkles = makeLucideSolar('sparkles');
export const Trash2 = makeLucideSolar('trash');
export const Upload = makeLucideSolar('upload');
export const WifiOff = makeLucideSolar('wifi-off');
export const X = makeLucideSolar('x');
export const XCircle = makeLucideSolar('close-circle');
