/**
 * Shared @solar-icons/react wrappers using exact tree-shaken subpath exports.
 * - Use `weight="BoldDuotone"` for section cards, brand emblems, and active states.
 * - Use `weight="LineDuotone"` for navigation, idle states, and utility actions.
 */
import React from 'react';
import { Home2Icon as HomeBold } from '@solar-icons/react/bold-duotone/home-2';
import { Home2Icon as HomeLine } from '@solar-icons/react/line-duotone/home-2';
import { CompassIcon as CompassBold } from '@solar-icons/react/bold-duotone/compass';
import { CompassIcon as CompassLine } from '@solar-icons/react/line-duotone/compass';
import { PlayCircleIcon as PlayCircleBold } from '@solar-icons/react/bold-duotone/play-circle';
import { PlayCircleIcon as PlayCircleLine } from '@solar-icons/react/line-duotone/play-circle';
import { PlayIcon as PlayBold } from '@solar-icons/react/bold-duotone/play';
import { PlayIcon as PlayLine } from '@solar-icons/react/line-duotone/play';
import { PauseIcon as PauseBold } from '@solar-icons/react/bold-duotone/pause';
import { PauseIcon as PauseLine } from '@solar-icons/react/line-duotone/pause';
import { Book2Icon as BookBold } from '@solar-icons/react/bold-duotone/book-2';
import { Book2Icon as BookLine } from '@solar-icons/react/line-duotone/book-2';
import { BookBookmarkIcon as BookBookmarkBold } from '@solar-icons/react/bold-duotone/book-bookmark';
import { BookBookmarkIcon as BookBookmarkLine } from '@solar-icons/react/line-duotone/book-bookmark';
import { GalleryMinimalisticIcon as GalleryBold } from '@solar-icons/react/bold-duotone/gallery-minimalistic';
import { GalleryMinimalisticIcon as GalleryLine } from '@solar-icons/react/line-duotone/gallery-minimalistic';
import { LibraryIcon as LibraryBold } from '@solar-icons/react/bold-duotone/library';
import { LibraryIcon as LibraryLine } from '@solar-icons/react/line-duotone/library';
import { ArchiveMinimalisticIcon as ArchiveBold } from '@solar-icons/react/bold-duotone/archive-minimalistic';
import { ArchiveMinimalisticIcon as ArchiveLine } from '@solar-icons/react/line-duotone/archive-minimalistic';
import { HeartIcon as HeartBold } from '@solar-icons/react/bold-duotone/heart';
import { HeartIcon as HeartLine } from '@solar-icons/react/line-duotone/heart';
import { LikeIcon as LikeBold } from '@solar-icons/react/bold-duotone/like';
import { LikeIcon as LikeLine } from '@solar-icons/react/line-duotone/like';
import { DislikeIcon as DislikeBold } from '@solar-icons/react/bold-duotone/dislike';
import { DislikeIcon as DislikeLine } from '@solar-icons/react/line-duotone/dislike';
import { AddCircleIcon as AddCircleBold } from '@solar-icons/react/bold-duotone/add-circle';
import { AddCircleIcon as AddCircleLine } from '@solar-icons/react/line-duotone/add-circle';
import { AddIcon as AddBold } from '@solar-icons/react/bold-duotone/add';
import { AddIcon as AddLine } from '@solar-icons/react/line-duotone/add';
import { MagnifierIcon as MagnifierBold } from '@solar-icons/react/bold-duotone/magnifier';
import { MagnifierIcon as MagnifierLine } from '@solar-icons/react/line-duotone/magnifier';
import { MicrophoneIcon as MicBold } from '@solar-icons/react/bold-duotone/microphone';
import { MicrophoneIcon as MicLine } from '@solar-icons/react/line-duotone/microphone';
import { AltArrowLeftIcon as ArrowLeftLine } from '@solar-icons/react/line-duotone/alt-arrow-left';
import { AltArrowRightIcon as ArrowRightLine } from '@solar-icons/react/line-duotone/alt-arrow-right';
import { AltArrowDownIcon as ArrowDownLine } from '@solar-icons/react/line-duotone/alt-arrow-down';
import { SkipPreviousIcon as SkipPrevBold } from '@solar-icons/react/bold-duotone/skip-previous';
import { SkipPreviousIcon as SkipPrevLine } from '@solar-icons/react/line-duotone/skip-previous';
import { SkipNextIcon as SkipNextBold } from '@solar-icons/react/bold-duotone/skip-next';
import { SkipNextIcon as SkipNextLine } from '@solar-icons/react/line-duotone/skip-next';
import { Rewind10SecondsBackIcon as Rewind10Line } from '@solar-icons/react/line-duotone/rewind-10-seconds-back';
import { Rewind30SecondsForwardIcon as Forward30Line } from '@solar-icons/react/line-duotone/rewind-30-seconds-forward';
import { VolumeLoudIcon as VolumeLoudLine } from '@solar-icons/react/line-duotone/volume-loud';
import { VolumeSmallIcon as VolumeSmallLine } from '@solar-icons/react/line-duotone/volume-small';
import { VolumeCrossIcon as VolumeCrossLine } from '@solar-icons/react/line-duotone/volume-cross';
import { CloseCircleIcon as CloseCircleLine } from '@solar-icons/react/line-duotone/close-circle';
import { Sun2Icon as SunLine } from '@solar-icons/react/line-duotone/sun-2';
import { MoonIcon as MoonLine } from '@solar-icons/react/line-duotone/moon';
import { DownloadMinimalisticIcon as DownloadLine } from '@solar-icons/react/line-duotone/download-minimalistic';
import { ShareIcon as ShareBold } from '@solar-icons/react/bold-duotone/share';
import { ShareIcon as ShareLine } from '@solar-icons/react/line-duotone/share';
import { UserCircleIcon as UserCircleBold } from '@solar-icons/react/bold-duotone/user-circle';
import { UserCircleIcon as UserCircleLine } from '@solar-icons/react/line-duotone/user-circle';
import { MusicNote2Icon as MusicNoteBold } from '@solar-icons/react/bold-duotone/music-note-2';
import { MusicNote2Icon as MusicNoteLine } from '@solar-icons/react/line-duotone/music-note-2';
import { HeadphonesRoundSoundIcon as HeadphonesBold } from '@solar-icons/react/bold-duotone/headphones-round-sound';
import { HeadphonesRoundSoundIcon as HeadphonesLine } from '@solar-icons/react/line-duotone/headphones-round-sound';
import { BookmarkIcon as BookmarkBold } from '@solar-icons/react/bold-duotone/bookmark';
import { BookmarkIcon as BookmarkLine } from '@solar-icons/react/line-duotone/bookmark';
import { Playlist2Icon as PlaylistBold } from '@solar-icons/react/bold-duotone/playlist-2';
import { Playlist2Icon as PlaylistLine } from '@solar-icons/react/line-duotone/playlist-2';
import { ListIcon as ListBold } from '@solar-icons/react/bold-duotone/list';
import { ListIcon as ListLine } from '@solar-icons/react/line-duotone/list';
import { MenuDotsVerticalIcon as MenuDotsVertLine } from '@solar-icons/react/line-duotone/menu-dots-vertical';
import { ShieldCheckIcon as ShieldCheckBold } from '@solar-icons/react/bold-duotone/shield-check';
import { ShieldCheckIcon as ShieldCheckLine } from '@solar-icons/react/line-duotone/shield-check';
import { VerifiedCheckIcon as VerifiedBold } from '@solar-icons/react/bold-duotone/verified-check';
import { VerifiedCheckIcon as VerifiedLine } from '@solar-icons/react/line-duotone/verified-check';
import { SquareAcademicCapIcon as AcademicBold } from '@solar-icons/react/bold-duotone/square-academic-cap';
import { SquareAcademicCapIcon as AcademicLine } from '@solar-icons/react/line-duotone/square-academic-cap';
import { ClockCircleIcon as ClockBold } from '@solar-icons/react/bold-duotone/clock-circle';
import { ClockCircleIcon as ClockLine } from '@solar-icons/react/line-duotone/clock-circle';
import { BarcodeScanIcon as BarcodeBold } from '@solar-icons/react/bold-duotone/barcode-scan';
import { BarcodeScanIcon as BarcodeLine } from '@solar-icons/react/line-duotone/barcode-scan';
import { GlobalIcon as GlobalLine } from '@solar-icons/react/line-duotone/global';
import { RepeatIcon as RepeatBold } from '@solar-icons/react/bold-duotone/repeat';
import { RepeatIcon as RepeatLine } from '@solar-icons/react/line-duotone/repeat';
import { ShuffleIcon as ShuffleBold } from '@solar-icons/react/bold-duotone/shuffle';
import { ShuffleIcon as ShuffleLine } from '@solar-icons/react/line-duotone/shuffle';
import { SoundwaveIcon as SoundwaveBold } from '@solar-icons/react/bold-duotone/soundwave';
import { SoundwaveIcon as SoundwaveLine } from '@solar-icons/react/line-duotone/soundwave';
import { AlbumIcon as AlbumBold } from '@solar-icons/react/bold-duotone/album';
import { AlbumIcon as AlbumLine } from '@solar-icons/react/line-duotone/album';
import { RadioIcon as RadioBold } from '@solar-icons/react/bold-duotone/radio';
import { RadioIcon as RadioLine } from '@solar-icons/react/line-duotone/radio';
import { DocumentTextIcon as DocTextBold } from '@solar-icons/react/bold-duotone/document-text';
import { DocumentTextIcon as DocTextLine } from '@solar-icons/react/line-duotone/document-text';
import { Widget2Icon as WidgetBold } from '@solar-icons/react/bold-duotone/widget-2';
import { Widget2Icon as WidgetLine } from '@solar-icons/react/line-duotone/widget-2';
import { LayersMinimalisticIcon as LayersBold } from '@solar-icons/react/bold-duotone/layers-minimalistic';
import { LayersMinimalisticIcon as LayersLine } from '@solar-icons/react/line-duotone/layers-minimalistic';
import { ChatDotsIcon as ChatDotsBold } from '@solar-icons/react/bold-duotone/chat-dots';
import { ChatDotsIcon as ChatDotsLine } from '@solar-icons/react/line-duotone/chat-dots';
import { CheckCircleIcon as CheckCircleBold } from '@solar-icons/react/bold-duotone/check-circle';
import { StarIcon as StarBold } from '@solar-icons/react/bold-duotone/star';
import { StarIcon as StarLine } from '@solar-icons/react/line-duotone/star';
import { RefreshIcon as RefreshLine } from '@solar-icons/react/line-duotone/refresh';
import { ScannerIcon as ScannerBold } from '@solar-icons/react/bold-duotone/scanner';
import { ScannerIcon as ScannerLine } from '@solar-icons/react/line-duotone/scanner';
import { SidebarMinimalisticIcon as SidebarLine } from '@solar-icons/react/line-duotone/sidebar-minimalistic';
import { SidebarMinimalisticIcon as SidebarBold } from '@solar-icons/react/bold-duotone/sidebar-minimalistic';
import { BellIcon as BellBold } from '@solar-icons/react/bold-duotone/bell';
import { BellIcon as BellLine } from '@solar-icons/react/line-duotone/bell';
import { BellOffIcon as BellOffBold } from '@solar-icons/react/bold-duotone/bell-off';
import { BellOffIcon as BellOffLine } from '@solar-icons/react/line-duotone/bell-off';
import { MapPointIcon as MapPointBold } from '@solar-icons/react/bold-duotone/map-point';
import { MapPointIcon as MapPointLine } from '@solar-icons/react/line-duotone/map-point';
import { SettingsIcon as SettingsBold } from '@solar-icons/react/bold-duotone/settings';
import { SettingsIcon as SettingsLine } from '@solar-icons/react/line-duotone/settings';
import { AltArrowUpIcon as ArrowUpLine } from '@solar-icons/react/line-duotone/alt-arrow-up';
import { ArrowLeftIcon as BackArrowLine } from '@solar-icons/react/line-duotone/arrow-left';
import { CalendarMarkIcon as CalendarBold } from '@solar-icons/react/bold-duotone/calendar-mark';
import { CalendarMarkIcon as CalendarLine } from '@solar-icons/react/line-duotone/calendar-mark';
import { FullScreenIcon as FullScreenLine } from '@solar-icons/react/line-duotone/full-screen';
import { Tuning2Icon as TuningBold } from '@solar-icons/react/bold-duotone/tuning-2';
import { Tuning2Icon as TuningLine } from '@solar-icons/react/line-duotone/tuning-2';
import { RestartIcon as RestartLine } from '@solar-icons/react/line-duotone/restart';
import { Document2Icon as PagesBold } from '@solar-icons/react/bold-duotone/document-2';
import { Document2Icon as PagesLine } from '@solar-icons/react/line-duotone/document-2';

export type SolarWeight = 'BoldDuotone' | 'LineDuotone';

export type SolarIconName =
  | 'home'
  | 'compass'
  | 'play-circle'
  | 'play'
  | 'pause'
  | 'book'
  | 'book-bookmark'
  | 'gallery'
  | 'library'
  | 'archive'
  | 'heart'
  | 'like'
  | 'dislike'
  | 'add-circle'
  | 'add'
  | 'search'
  | 'mic'
  | 'chevron-left'
  | 'chevron-right'
  | 'chevron-down'
  | 'skip-prev'
  | 'skip-next'
  | 'rewind-10'
  | 'forward-30'
  | 'volume-loud'
  | 'volume-small'
  | 'volume-mute'
  | 'close'
  | 'sun'
  | 'moon'
  | 'download'
  | 'share'
  | 'user'
  | 'music'
  | 'headphones'
  | 'bookmark'
  | 'playlist'
  | 'list'
  | 'more-vertical'
  | 'shield-check'
  | 'verified'
  | 'academic'
  | 'clock'
  | 'barcode'
  | 'globe'
  | 'repeat'
  | 'shuffle'
  | 'soundwave'
  | 'album'
  | 'radio'
  | 'document'
  | 'widget'
  | 'layers'
  | 'chat-dots'
  | 'check-circle'
  | 'star'
  | 'refresh'
  | 'scanner'
  | 'sidebar'
  | 'bell'
  | 'bell-off'
  | 'map-point'
  | 'settings'
  | 'chevron-up'
  | 'arrow-left'
  | 'calendar'
  | 'full-screen'
  | 'tuning'
  | 'restart'
  | 'pages';

type SvgIconComponent = React.ComponentType<React.SVGProps<SVGSVGElement> & { size?: number | string; color?: string }>;

const ICONS: Record<SolarIconName, { BoldDuotone: SvgIconComponent; LineDuotone: SvgIconComponent }> = {
  home: { BoldDuotone: HomeBold, LineDuotone: HomeLine },
  compass: { BoldDuotone: CompassBold, LineDuotone: CompassLine },
  'play-circle': { BoldDuotone: PlayCircleBold, LineDuotone: PlayCircleLine },
  play: { BoldDuotone: PlayBold, LineDuotone: PlayLine },
  pause: { BoldDuotone: PauseBold, LineDuotone: PauseLine },
  book: { BoldDuotone: BookBold, LineDuotone: BookLine },
  'book-bookmark': { BoldDuotone: BookBookmarkBold, LineDuotone: BookBookmarkLine },
  gallery: { BoldDuotone: GalleryBold, LineDuotone: GalleryLine },
  library: { BoldDuotone: LibraryBold, LineDuotone: LibraryLine },
  archive: { BoldDuotone: ArchiveBold, LineDuotone: ArchiveLine },
  heart: { BoldDuotone: HeartBold, LineDuotone: HeartLine },
  like: { BoldDuotone: LikeBold, LineDuotone: LikeLine },
  dislike: { BoldDuotone: DislikeBold, LineDuotone: DislikeLine },
  'add-circle': { BoldDuotone: AddCircleBold, LineDuotone: AddCircleLine },
  add: { BoldDuotone: AddBold, LineDuotone: AddLine },
  search: { BoldDuotone: MagnifierBold, LineDuotone: MagnifierLine },
  mic: { BoldDuotone: MicBold, LineDuotone: MicLine },
  'chevron-left': { BoldDuotone: ArrowLeftLine, LineDuotone: ArrowLeftLine },
  'chevron-right': { BoldDuotone: ArrowRightLine, LineDuotone: ArrowRightLine },
  'chevron-down': { BoldDuotone: ArrowDownLine, LineDuotone: ArrowDownLine },
  'skip-prev': { BoldDuotone: SkipPrevBold, LineDuotone: SkipPrevLine },
  'skip-next': { BoldDuotone: SkipNextBold, LineDuotone: SkipNextLine },
  'rewind-10': { BoldDuotone: Rewind10Line, LineDuotone: Rewind10Line },
  'forward-30': { BoldDuotone: Forward30Line, LineDuotone: Forward30Line },
  'volume-loud': { BoldDuotone: VolumeLoudLine, LineDuotone: VolumeLoudLine },
  'volume-small': { BoldDuotone: VolumeSmallLine, LineDuotone: VolumeSmallLine },
  'volume-mute': { BoldDuotone: VolumeCrossLine, LineDuotone: VolumeCrossLine },
  close: { BoldDuotone: CloseCircleLine, LineDuotone: CloseCircleLine },
  sun: { BoldDuotone: SunLine, LineDuotone: SunLine },
  moon: { BoldDuotone: MoonLine, LineDuotone: MoonLine },
  download: { BoldDuotone: DownloadLine, LineDuotone: DownloadLine },
  share: { BoldDuotone: ShareBold, LineDuotone: ShareLine },
  user: { BoldDuotone: UserCircleBold, LineDuotone: UserCircleLine },
  music: { BoldDuotone: MusicNoteBold, LineDuotone: MusicNoteLine },
  headphones: { BoldDuotone: HeadphonesBold, LineDuotone: HeadphonesLine },
  bookmark: { BoldDuotone: BookmarkBold, LineDuotone: BookmarkLine },
  playlist: { BoldDuotone: PlaylistBold, LineDuotone: PlaylistLine },
  list: { BoldDuotone: ListBold, LineDuotone: ListLine },
  'more-vertical': { BoldDuotone: MenuDotsVertLine, LineDuotone: MenuDotsVertLine },
  'shield-check': { BoldDuotone: ShieldCheckBold, LineDuotone: ShieldCheckLine },
  verified: { BoldDuotone: VerifiedBold, LineDuotone: VerifiedLine },
  academic: { BoldDuotone: AcademicBold, LineDuotone: AcademicLine },
  clock: { BoldDuotone: ClockBold, LineDuotone: ClockLine },
  barcode: { BoldDuotone: BarcodeBold, LineDuotone: BarcodeLine },
  globe: { BoldDuotone: GlobalLine, LineDuotone: GlobalLine },
  repeat: { BoldDuotone: RepeatBold, LineDuotone: RepeatLine },
  shuffle: { BoldDuotone: ShuffleBold, LineDuotone: ShuffleLine },
  soundwave: { BoldDuotone: SoundwaveBold, LineDuotone: SoundwaveLine },
  album: { BoldDuotone: AlbumBold, LineDuotone: AlbumLine },
  radio: { BoldDuotone: RadioBold, LineDuotone: RadioLine },
  document: { BoldDuotone: DocTextBold, LineDuotone: DocTextLine },
  widget: { BoldDuotone: WidgetBold, LineDuotone: WidgetLine },
  layers: { BoldDuotone: LayersBold, LineDuotone: LayersLine },
  'chat-dots': { BoldDuotone: ChatDotsBold, LineDuotone: ChatDotsLine },
  'check-circle': { BoldDuotone: CheckCircleBold, LineDuotone: CheckCircleBold },
  star: { BoldDuotone: StarBold, LineDuotone: StarLine },
  refresh: { BoldDuotone: RefreshLine, LineDuotone: RefreshLine },
  scanner: { BoldDuotone: ScannerBold, LineDuotone: ScannerLine },
  sidebar: { BoldDuotone: SidebarBold, LineDuotone: SidebarLine },
  bell: { BoldDuotone: BellBold, LineDuotone: BellLine },
  'bell-off': { BoldDuotone: BellOffBold, LineDuotone: BellOffLine },
  'map-point': { BoldDuotone: MapPointBold, LineDuotone: MapPointLine },
  settings: { BoldDuotone: SettingsBold, LineDuotone: SettingsLine },
  'chevron-up': { BoldDuotone: ArrowUpLine, LineDuotone: ArrowUpLine },
  'arrow-left': { BoldDuotone: BackArrowLine, LineDuotone: BackArrowLine },
  calendar: { BoldDuotone: CalendarBold, LineDuotone: CalendarLine },
  'full-screen': { BoldDuotone: FullScreenLine, LineDuotone: FullScreenLine },
  tuning: { BoldDuotone: TuningBold, LineDuotone: TuningLine },
  restart: { BoldDuotone: RestartLine, LineDuotone: RestartLine },
  pages: { BoldDuotone: PagesBold, LineDuotone: PagesLine },
};

export interface SolarIconProps {
  name: SolarIconName;
  weight?: SolarWeight;
  size?: number;
  color?: string;
  className?: string;
  style?: React.CSSProperties;
  'aria-hidden'?: boolean;
}

export const SolarIcon: React.FC<SolarIconProps> = ({
  name,
  weight = 'LineDuotone',
  size = 20,
  color = 'currentColor',
  className,
  style,
  'aria-hidden': ariaHidden = true,
}) => {
  const IconComp = ICONS[name][weight];
  return (
    <IconComp
      width={size}
      height={size}
      color={color}
      className={className}
      aria-hidden={ariaHidden}
      style={{ flexShrink: 0, display: 'inline-block', verticalAlign: 'middle', ...style }}
    />
  );
};
