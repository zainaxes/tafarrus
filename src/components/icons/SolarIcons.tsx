/**
 * Shared @solar-icons/react wrappers using exact tree-shaken subpath exports.
 * - Use `weight="BoldDuotone"` for section cards, brand emblems, and active states.
 * - Use `weight="LineDuotone"` for navigation, idle states, and utility actions.
 */
import React from 'react';
import { Home2Icon as HomeBold } from '@solar-icons/react/bold-duotone/home-2';
import { Home2Icon as HomeSolid } from '@solar-icons/react/bold/home-2';
import { Home2Icon as HomeLine } from '@solar-icons/react/line-duotone/home-2';
import { CompassIcon as CompassBold } from '@solar-icons/react/bold-duotone/compass';
import { CompassBigIcon as CompassSolid } from '@solar-icons/react/bold/compass-big';
import { CompassIcon as CompassLine } from '@solar-icons/react/line-duotone/compass';
import { PlayCircleIcon as PlayCircleBold } from '@solar-icons/react/bold-duotone/play-circle';
import { PlayCircleIcon as PlayCircleSolid } from '@solar-icons/react/bold/play-circle';
import { PlayCircleIcon as PlayCircleLine } from '@solar-icons/react/line-duotone/play-circle';
import { PlayIcon as PlayBold } from '@solar-icons/react/bold-duotone/play';
import { PlayIcon as PlayLine } from '@solar-icons/react/line-duotone/play';
import { PauseIcon as PauseBold } from '@solar-icons/react/bold-duotone/pause';
import { PauseIcon as PauseLine } from '@solar-icons/react/line-duotone/pause';
import { Book2Icon as BookBold } from '@solar-icons/react/bold-duotone/book-2';
import { Book2Icon as BookSolid } from '@solar-icons/react/bold/book-2';
import { Book2Icon as BookLine } from '@solar-icons/react/line-duotone/book-2';
import { BookBookmarkIcon as BookBookmarkBold } from '@solar-icons/react/bold-duotone/book-bookmark';
import { BookBookmarkIcon as BookBookmarkLine } from '@solar-icons/react/line-duotone/book-bookmark';
import { GalleryMinimalisticIcon as GalleryBold } from '@solar-icons/react/bold-duotone/gallery-minimalistic';
import { GalleryMinimalisticIcon as GallerySolid } from '@solar-icons/react/bold/gallery-minimalistic';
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
import { FolderIcon as FolderBold } from '@solar-icons/react/bold-duotone/folder';
import { FolderIcon as FolderLine } from '@solar-icons/react/line-duotone/folder';
import { AddFolderIcon as AddFolderBold } from '@solar-icons/react/bold-duotone/add-folder';
import { AddFolderIcon as AddFolderLine } from '@solar-icons/react/line-duotone/add-folder';
import { CloudIcon as CloudBold } from '@solar-icons/react/bold-duotone/cloud';
import { CloudIcon as CloudLine } from '@solar-icons/react/line-duotone/cloud';
import { ChartSquareIcon as ChartSquareBold } from '@solar-icons/react/bold-duotone/chart-square';
import { ChartSquareIcon as ChartSquareLine } from '@solar-icons/react/line-duotone/chart-square';
import { GraphUpIcon as GraphUpBold } from '@solar-icons/react/bold-duotone/graph-up';
import { GraphUpIcon as GraphUpLine } from '@solar-icons/react/line-duotone/graph-up';
import { UsersGroupRoundedIcon as UsersGroupBold } from '@solar-icons/react/bold-duotone/users-group-rounded';
import { UsersGroupRoundedIcon as UsersGroupLine } from '@solar-icons/react/line-duotone/users-group-rounded';
import { CloudUploadIcon as CloudUploadBold } from '@solar-icons/react/bold-duotone/cloud-upload';
import { CloudUploadIcon as CloudUploadLine } from '@solar-icons/react/line-duotone/cloud-upload';
import { Pen2Icon as PenBold } from '@solar-icons/react/bold-duotone/pen-2';
import { Pen2Icon as PenLine } from '@solar-icons/react/line-duotone/pen-2';
import { TrashBinMinimalisticIcon as TrashBold } from '@solar-icons/react/bold-duotone/trash-bin-minimalistic';
import { TrashBinMinimalisticIcon as TrashLine } from '@solar-icons/react/line-duotone/trash-bin-minimalistic';
import { CopyIcon as CopyBold } from '@solar-icons/react/bold-duotone/copy';
import { CopyIcon as CopyLine } from '@solar-icons/react/line-duotone/copy';
import { LinkRoundIcon as LinkBold } from '@solar-icons/react/bold-duotone/link-round';
import { LinkRoundIcon as LinkLine } from '@solar-icons/react/line-duotone/link-round';
import { SquareTopDownIcon as ExternalLinkBold } from '@solar-icons/react/bold-duotone/square-top-down';
import { SquareTopDownIcon as ExternalLinkLine } from '@solar-icons/react/line-duotone/square-top-down';
import { InfoCircleIcon as InfoBold } from '@solar-icons/react/bold-duotone/info-circle';
import { InfoCircleIcon as InfoLine } from '@solar-icons/react/line-duotone/info-circle';
import { DangerCircleIcon as DangerBold } from '@solar-icons/react/bold-duotone/danger-circle';
import { DangerCircleIcon as DangerLine } from '@solar-icons/react/line-duotone/danger-circle';
import { CommandIcon as CommandBold } from '@solar-icons/react/bold-duotone/command';
import { CommandIcon as CommandLine } from '@solar-icons/react/line-duotone/command';
import { ExportIcon as ExportBold } from '@solar-icons/react/bold-duotone/export';
import { ExportIcon as ExportLine } from '@solar-icons/react/line-duotone/export';
import { DoubleAltArrowLeftIcon as DoubleLeftLine } from '@solar-icons/react/line-duotone/double-alt-arrow-left';
import { DoubleAltArrowRightIcon as DoubleRightLine } from '@solar-icons/react/line-duotone/double-alt-arrow-right';
import { EyeIcon as EyeBold } from '@solar-icons/react/bold-duotone/eye';
import { EyeIcon as EyeLine } from '@solar-icons/react/line-duotone/eye';
import { PinIcon as PinBold } from '@solar-icons/react/bold-duotone/pin';
import { PinIcon as PinLine } from '@solar-icons/react/line-duotone/pin';
import { ReplyIcon as ReplyBold } from '@solar-icons/react/bold-duotone/reply';
import { ReplyIcon as ReplyLine } from '@solar-icons/react/line-duotone/reply';
import { ForbiddenCircleIcon as ForbiddenBold } from '@solar-icons/react/bold-duotone/forbidden-circle';
import { ForbiddenCircleIcon as ForbiddenLine } from '@solar-icons/react/line-duotone/forbidden-circle';
import { VideocameraIcon as VideocamBold } from '@solar-icons/react/bold-duotone/videocamera';
import { VideocameraIcon as VideocamLine } from '@solar-icons/react/line-duotone/videocamera';
import { ClapperboardPlayIcon as FilmBold } from '@solar-icons/react/bold-duotone/clapperboard-play';
import { ClapperboardPlayIcon as FilmLine } from '@solar-icons/react/line-duotone/clapperboard-play';
import { ArrowUpIcon as ArrowUpDirLine } from '@solar-icons/react/line-duotone/arrow-up';
import { ArrowDownIcon as ArrowDownDirLine } from '@solar-icons/react/line-duotone/arrow-down';
import { Logout2Icon as LogoutBold } from '@solar-icons/react/bold-duotone/logout-2';
import { Logout2Icon as LogoutLine } from '@solar-icons/react/line-duotone/logout-2';
import { QuestionCircleIcon as QuestionBold } from '@solar-icons/react/bold-duotone/question-circle';
import { QuestionCircleIcon as QuestionLine } from '@solar-icons/react/line-duotone/question-circle';
import { FilterIcon as FilterBold } from '@solar-icons/react/bold-duotone/filter';
import { FilterIcon as FilterLine } from '@solar-icons/react/line-duotone/filter';
import { SortVerticalIcon as SortBold } from '@solar-icons/react/bold-duotone/sort-vertical';
import { SortVerticalIcon as SortLine } from '@solar-icons/react/line-duotone/sort-vertical';
import { LockKeyholeIcon as LockBold } from '@solar-icons/react/bold-duotone/lock-keyhole';
import { LockKeyholeIcon as LockLine } from '@solar-icons/react/line-duotone/lock-keyhole';
import { MusicLibrary2Icon as MusicLibraryBold } from '@solar-icons/react/bold-duotone/music-library-2';
import { MusicLibrary2Icon as MusicLibraryLine } from '@solar-icons/react/line-duotone/music-library-2';
import { CheckIcon as CheckLine } from '@solar-icons/react/line-duotone/check';
import { CheckReadIcon as CheckReadLine } from '@solar-icons/react/line-duotone/check-read';
import { SparklesIcon as SparklesBold } from '@solar-icons/react/bold-duotone/sparkles';
import { SparklesIcon as SparklesLine } from '@solar-icons/react/line-duotone/sparkles';
import { WiFiOffIcon as WifiOffLine } from '@solar-icons/react/line-duotone/wi-fi-off';
import { CameraIcon as CameraBold } from '@solar-icons/react/bold-duotone/camera';
import { CameraIcon as CameraLine } from '@solar-icons/react/line-duotone/camera';
import { CameraOffIcon as CameraOffLine } from '@solar-icons/react/line-duotone/camera-off';
import { FlashlightIcon as FlashlightBold } from '@solar-icons/react/bold-duotone/flashlight';
import { FlashlightIcon as FlashlightLine } from '@solar-icons/react/line-duotone/flashlight';
import { FlashlightOffIcon as FlashlightOffLine } from '@solar-icons/react/line-duotone/flashlight-off';
import { DangerTriangleIcon as DangerTriBold } from '@solar-icons/react/bold-duotone/danger-triangle';
import { DangerTriangleIcon as DangerTriLine } from '@solar-icons/react/line-duotone/danger-triangle';
import { ShieldWarningIcon as ShieldWarnBold } from '@solar-icons/react/bold-duotone/shield-warning';
import { ShieldWarningIcon as ShieldWarnLine } from '@solar-icons/react/line-duotone/shield-warning';
import { Buildings2Icon as BuildingsBold } from '@solar-icons/react/bold-duotone/buildings-2';
import { Buildings2Icon as BuildingsLine } from '@solar-icons/react/line-duotone/buildings-2';
import { CloudCrossIcon as CloudCrossLine } from '@solar-icons/react/line-duotone/cloud-cross';
import { FileTextIcon as FileTextBold } from '@solar-icons/react/bold-duotone/file-text';
import { FileTextIcon as FileTextLine } from '@solar-icons/react/line-duotone/file-text';
import { FileBracesIcon as FileJsonLine } from '@solar-icons/react/line-duotone/file-braces';
import { HashtagIcon as HashtagLine } from '@solar-icons/react/line-duotone/hashtag';
import { MinusIcon as MinusLine } from '@solar-icons/react/line-duotone/minus';
import { MinusCircleIcon as MinusCircleBold } from '@solar-icons/react/bold-duotone/minus-circle';
import { MinusCircleIcon as MinusCircleLine } from '@solar-icons/react/line-duotone/minus-circle';
import { MenuDotsIcon as MenuDotsLine } from '@solar-icons/react/line-duotone/menu-dots';
import { ContrastIcon as ContrastLine } from '@solar-icons/react/line-duotone/contrast';
import { ArrowRightIcon as ArrowRightDirLine } from '@solar-icons/react/line-duotone/arrow-right';
import { TranslationIcon as TranslationLine } from '@solar-icons/react/line-duotone/translation';
import { CarIcon as CarBold } from '@solar-icons/react/bold-duotone/car';
import { CarIcon as CarLine } from '@solar-icons/react/line-duotone/car';
import { CpuIcon as CpuBold } from '@solar-icons/react/bold-duotone/cpu';
import { CpuIcon as CpuLine } from '@solar-icons/react/line-duotone/cpu';
import { FlagIcon as FlagBold } from '@solar-icons/react/bold-duotone/flag';
import { FlagIcon as FlagLine } from '@solar-icons/react/line-duotone/flag';
import { CodeIcon as CodeLine } from '@solar-icons/react/line-duotone/code';
import { SmartphoneIcon as SmartphoneLine } from '@solar-icons/react/line-duotone/smartphone';
import { LaptopIcon as LaptopLine } from '@solar-icons/react/line-duotone/laptop';
import { LetterIcon as MailBold } from '@solar-icons/react/bold-duotone/letter';
import { LetterIcon as MailLine } from '@solar-icons/react/line-duotone/letter';
import { TransferHorizontalIcon as SwapHLine } from '@solar-icons/react/line-duotone/transfer-horizontal';
import { TransferVerticalIcon as SwapVLine } from '@solar-icons/react/line-duotone/transfer-vertical';
import { TargetIcon as TargetLine } from '@solar-icons/react/line-duotone/target';
import { UndoLeftRoundIcon as UndoLine } from '@solar-icons/react/line-duotone/undo-left-round';
import { SliderHorizontalIcon as SliderHLine } from '@solar-icons/react/line-duotone/slider-horizontal';
import { SendSquareIcon as SendBold } from '@solar-icons/react/bold-duotone/send-square';
import { SendSquareIcon as SendLine } from '@solar-icons/react/line-duotone/send-square';
import { UploadMinimalisticIcon as UploadLine } from '@solar-icons/react/line-duotone/upload-minimalistic';
import { KeyboardIcon as KeyboardLine } from '@solar-icons/react/line-duotone/keyboard';
import { CloseIcon as CloseLine } from '@solar-icons/react/line-duotone/close';
import { BookMinimalisticIcon as BookOpenBold } from '@solar-icons/react/bold-duotone/book-minimalistic';
import { BookMinimalisticIcon as BookOpenLine } from '@solar-icons/react/line-duotone/book-minimalistic';
import { RecordCircleIcon as RecordCircleLine } from '@solar-icons/react/line-duotone/record-circle';
import { CloseCircleIcon as CloseCircleBold } from '@solar-icons/react/bold-duotone/close-circle';

export type SolarWeight = 'Bold' | 'BoldDuotone' | 'LineDuotone';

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
  | 'pages'
  | 'chart-square'
  | 'graph-up'
  | 'users-group'
  | 'cloud-upload'
  | 'pen'
  | 'trash'
  | 'copy'
  | 'link'
  | 'external-link'
  | 'info-circle'
  | 'danger-circle'
  | 'command'
  | 'export'
  | 'double-left'
  | 'double-right'
  | 'eye'
  | 'pin'
  | 'reply'
  | 'forbidden'
  | 'videocam'
  | 'film'
  | 'arrow-up'
  | 'arrow-down'
  | 'logout'
  | 'question-circle'
  | 'filter'
  | 'sort'
  | 'lock'
  | 'music-library'
  | 'folder'
  | 'folder-add'
  | 'cloud'
  | 'check'
  | 'check-read'
  | 'sparkles'
  | 'wifi-off'
  | 'camera'
  | 'camera-off'
  | 'flashlight'
  | 'flashlight-off'
  | 'danger-triangle'
  | 'shield-warning'
  | 'buildings'
  | 'cloud-cross'
  | 'file-text'
  | 'file-json'
  | 'hashtag'
  | 'minus'
  | 'minus-circle'
  | 'more-horizontal'
  | 'contrast'
  | 'arrow-right'
  | 'translation'
  | 'car'
  | 'cpu'
  | 'flag'
  | 'code'
  | 'smartphone'
  | 'laptop'
  | 'mail'
  | 'swap-horizontal'
  | 'swap-vertical'
  | 'target'
  | 'undo'
  | 'slider-horizontal'
  | 'send'
  | 'upload'
  | 'keyboard'
  | 'x'
  | 'book-open'
  | 'record-circle'
  | 'close-circle';

type SvgIconComponent = React.ComponentType<React.SVGProps<SVGSVGElement> & { size?: number | string; color?: string }>;

const SOLID_ICONS: Partial<Record<SolarIconName, SvgIconComponent>> = {
  home: HomeSolid,
  compass: CompassSolid,
  'play-circle': PlayCircleSolid,
  book: BookSolid,
  gallery: GallerySolid,
};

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
  'chart-square': { BoldDuotone: ChartSquareBold, LineDuotone: ChartSquareLine },
  'graph-up': { BoldDuotone: GraphUpBold, LineDuotone: GraphUpLine },
  'users-group': { BoldDuotone: UsersGroupBold, LineDuotone: UsersGroupLine },
  'cloud-upload': { BoldDuotone: CloudUploadBold, LineDuotone: CloudUploadLine },
  pen: { BoldDuotone: PenBold, LineDuotone: PenLine },
  trash: { BoldDuotone: TrashBold, LineDuotone: TrashLine },
  copy: { BoldDuotone: CopyBold, LineDuotone: CopyLine },
  link: { BoldDuotone: LinkBold, LineDuotone: LinkLine },
  'external-link': { BoldDuotone: ExternalLinkBold, LineDuotone: ExternalLinkLine },
  'info-circle': { BoldDuotone: InfoBold, LineDuotone: InfoLine },
  'danger-circle': { BoldDuotone: DangerBold, LineDuotone: DangerLine },
  command: { BoldDuotone: CommandBold, LineDuotone: CommandLine },
  export: { BoldDuotone: ExportBold, LineDuotone: ExportLine },
  'double-left': { BoldDuotone: DoubleLeftLine, LineDuotone: DoubleLeftLine },
  'double-right': { BoldDuotone: DoubleRightLine, LineDuotone: DoubleRightLine },
  eye: { BoldDuotone: EyeBold, LineDuotone: EyeLine },
  pin: { BoldDuotone: PinBold, LineDuotone: PinLine },
  reply: { BoldDuotone: ReplyBold, LineDuotone: ReplyLine },
  forbidden: { BoldDuotone: ForbiddenBold, LineDuotone: ForbiddenLine },
  videocam: { BoldDuotone: VideocamBold, LineDuotone: VideocamLine },
  film: { BoldDuotone: FilmBold, LineDuotone: FilmLine },
  'arrow-up': { BoldDuotone: ArrowUpDirLine, LineDuotone: ArrowUpDirLine },
  'arrow-down': { BoldDuotone: ArrowDownDirLine, LineDuotone: ArrowDownDirLine },
  logout: { BoldDuotone: LogoutBold, LineDuotone: LogoutLine },
  'question-circle': { BoldDuotone: QuestionBold, LineDuotone: QuestionLine },
  filter: { BoldDuotone: FilterBold, LineDuotone: FilterLine },
  sort: { BoldDuotone: SortBold, LineDuotone: SortLine },
  lock: { BoldDuotone: LockBold, LineDuotone: LockLine },
  'music-library': { BoldDuotone: MusicLibraryBold, LineDuotone: MusicLibraryLine },
  folder: { BoldDuotone: FolderBold, LineDuotone: FolderLine },
  'folder-add': { BoldDuotone: AddFolderBold, LineDuotone: AddFolderLine },
  cloud: { BoldDuotone: CloudBold, LineDuotone: CloudLine },
  check: { BoldDuotone: CheckLine, LineDuotone: CheckLine },
  'check-read': { BoldDuotone: CheckReadLine, LineDuotone: CheckReadLine },
  sparkles: { BoldDuotone: SparklesBold, LineDuotone: SparklesLine },
  'wifi-off': { BoldDuotone: WifiOffLine, LineDuotone: WifiOffLine },
  camera: { BoldDuotone: CameraBold, LineDuotone: CameraLine },
  'camera-off': { BoldDuotone: CameraOffLine, LineDuotone: CameraOffLine },
  flashlight: { BoldDuotone: FlashlightBold, LineDuotone: FlashlightLine },
  'flashlight-off': { BoldDuotone: FlashlightOffLine, LineDuotone: FlashlightOffLine },
  'danger-triangle': { BoldDuotone: DangerTriBold, LineDuotone: DangerTriLine },
  'shield-warning': { BoldDuotone: ShieldWarnBold, LineDuotone: ShieldWarnLine },
  buildings: { BoldDuotone: BuildingsBold, LineDuotone: BuildingsLine },
  'cloud-cross': { BoldDuotone: CloudCrossLine, LineDuotone: CloudCrossLine },
  'file-text': { BoldDuotone: FileTextBold, LineDuotone: FileTextLine },
  'file-json': { BoldDuotone: FileJsonLine, LineDuotone: FileJsonLine },
  hashtag: { BoldDuotone: HashtagLine, LineDuotone: HashtagLine },
  minus: { BoldDuotone: MinusLine, LineDuotone: MinusLine },
  'minus-circle': { BoldDuotone: MinusCircleBold, LineDuotone: MinusCircleLine },
  'more-horizontal': { BoldDuotone: MenuDotsLine, LineDuotone: MenuDotsLine },
  contrast: { BoldDuotone: ContrastLine, LineDuotone: ContrastLine },
  'arrow-right': { BoldDuotone: ArrowRightDirLine, LineDuotone: ArrowRightDirLine },
  translation: { BoldDuotone: TranslationLine, LineDuotone: TranslationLine },
  car: { BoldDuotone: CarBold, LineDuotone: CarLine },
  cpu: { BoldDuotone: CpuBold, LineDuotone: CpuLine },
  flag: { BoldDuotone: FlagBold, LineDuotone: FlagLine },
  code: { BoldDuotone: CodeLine, LineDuotone: CodeLine },
  smartphone: { BoldDuotone: SmartphoneLine, LineDuotone: SmartphoneLine },
  laptop: { BoldDuotone: LaptopLine, LineDuotone: LaptopLine },
  mail: { BoldDuotone: MailBold, LineDuotone: MailLine },
  'swap-horizontal': { BoldDuotone: SwapHLine, LineDuotone: SwapHLine },
  'swap-vertical': { BoldDuotone: SwapVLine, LineDuotone: SwapVLine },
  target: { BoldDuotone: TargetLine, LineDuotone: TargetLine },
  undo: { BoldDuotone: UndoLine, LineDuotone: UndoLine },
  'slider-horizontal': { BoldDuotone: SliderHLine, LineDuotone: SliderHLine },
  send: { BoldDuotone: SendBold, LineDuotone: SendLine },
  upload: { BoldDuotone: UploadLine, LineDuotone: UploadLine },
  keyboard: { BoldDuotone: KeyboardLine, LineDuotone: KeyboardLine },
  x: { BoldDuotone: CloseLine, LineDuotone: CloseLine },
  'book-open': { BoldDuotone: BookOpenBold, LineDuotone: BookOpenLine },
  'record-circle': { BoldDuotone: RecordCircleLine, LineDuotone: RecordCircleLine },
  'close-circle': { BoldDuotone: CloseCircleBold, LineDuotone: CloseCircleLine },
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
  const IconComp =
    weight === 'Bold'
      ? SOLID_ICONS[name] || ICONS[name].BoldDuotone
      : ICONS[name][weight];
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
