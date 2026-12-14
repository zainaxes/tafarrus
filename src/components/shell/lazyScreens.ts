/**
 * Lazy-loaded route & modal registry extracted from AppShell.tsx.
 * Preserves Phase 3 code-splitting chunks so cold-load JS stays well under 1.5 MB.
 */

import { lazyWithRetry } from '../../utils/lazyWithRetry';

export const MOBILE_TOP_CHIPS = [
  { key: 'all', label: 'All', path: '/' },
  { key: 'quran', label: 'Quran', path: '/quran' },
  { key: 'bayans', label: 'Bayans', path: '/bayans' },
  { key: 'naats', label: 'Naat & Nasheed', path: '/naats' },
  { key: 'books', label: 'Books', path: '/books' },
];

export const RightNowPlayingPanel = lazyWithRetry(() =>
  import('../encore/RightNowPlayingPanel').then((m) => ({ default: m.RightNowPlayingPanel }))
);
export const ContextMenuModal = lazyWithRetry(() =>
  import('../encore/ContextMenuModal').then((m) => ({ default: m.ContextMenuModal }))
);
export const LyricsView = lazyWithRetry(() =>
  import('../encore/LyricsView').then((m) => ({ default: m.LyricsView }))
);
export const QualityPickerSheet = lazyWithRetry(() =>
  import('../QualityPickerSheet').then((m) => ({ default: m.QualityPickerSheet }))
);
export const ReportModal = lazyWithRetry(() =>
  import('../ReportModal').then((m) => ({ default: m.ReportModal }))
);
export const SaveToPlaylistModal = lazyWithRetry(() =>
  import('../SaveToPlaylistModal').then((m) => ({ default: m.SaveToPlaylistModal }))
);
export const SettingsModal = lazyWithRetry(() =>
  import('../SettingsModal').then((m) => ({ default: m.SettingsModal }))
);
export const SyncedMushafSheet = lazyWithRetry(() =>
  import('../SyncedMushafSheet').then((m) => ({ default: m.SyncedMushafSheet }))
);
export const OnboardingFlow = lazyWithRetry(() =>
  import('../onboarding/OnboardingFlow').then((m) => ({ default: m.OnboardingFlow }))
);
export const LamhatPlayer = lazyWithRetry(() =>
  import('../LamhatPlayer').then((m) => ({ default: m.LamhatPlayer }))
);
export const HalqahRoom = lazyWithRetry(() =>
  import('../HalqahRoom').then((m) => ({ default: m.HalqahRoom }))
);
export const BlendView = lazyWithRetry(() =>
  import('../BlendView').then((m) => ({ default: m.BlendView }))
);
export const RecapStories = lazyWithRetry(() =>
  import('../RecapStories').then((m) => ({ default: m.RecapStories }))
);
export const CreatorStudio = lazyWithRetry(() =>
  import('../CreatorStudio').then((m) => ({ default: m.CreatorStudio }))
);
export const LawaihPlusModal = lazyWithRetry(() =>
  import('../LawaihPlusModal').then((m) => ({ default: m.LawaihPlusModal }))
);
export const MigrationImporter = lazyWithRetry(() =>
  import('../MigrationImporter').then((m) => ({ default: m.MigrationImporter }))
);
export const AdminMLOpsDashboard = lazyWithRetry(() =>
  import('../AdminMLOpsDashboard').then((m) => ({ default: m.AdminMLOpsDashboard }))
);
export const DevicePickerPopover = lazyWithRetry(() =>
  import('../DevicePickerPopover').then((m) => ({ default: m.DevicePickerPopover }))
);
export const DriveModeOverlay = lazyWithRetry(() =>
  import('../DriveModeOverlay').then((m) => ({ default: m.DriveModeOverlay }))
);

export const ExploreScreen = lazyWithRetry(() =>
  import('../../screens/ExploreScreen').then((m) => ({ default: m.ExploreScreen }))
);
export const ReleaseScreen = lazyWithRetry(() =>
  import('../../screens/ReleaseScreen').then((m) => ({ default: m.ReleaseScreen }))
);
export const CategoryScreen = lazyWithRetry(() =>
  import('../../screens/CategoryScreen').then((m) => ({ default: m.CategoryScreen }))
);
export const SearchScreen = lazyWithRetry(() =>
  import('../../screens/SearchScreen').then((m) => ({ default: m.SearchScreen }))
);
export const BooksScreen = lazyWithRetry(() =>
  import('../../screens/BooksScreen').then((m) => ({ default: m.BooksScreen }))
);
export const BookReaderScreen = lazyWithRetry(() =>
  import('../../screens/BookReaderScreen').then((m) => ({ default: m.BookReaderScreen }))
);
export const LibraryScreen = lazyWithRetry(() =>
  import('../../screens/LibraryScreen').then((m) => ({ default: m.LibraryScreen }))
);
export const ReciterScreen = lazyWithRetry(() =>
  import('../../screens/ReciterScreen').then((m) => ({ default: m.ReciterScreen }))
);
export const ScholarsScreen = lazyWithRetry(() =>
  import('../../screens/ScholarsScreen').then((m) => ({ default: m.ScholarsScreen }))
);
export const CollectionScreen = lazyWithRetry(() =>
  import('../../screens/CollectionScreen').then((m) => ({ default: m.CollectionScreen }))
);
export const NowPlayingModal = lazyWithRetry(() =>
  import('../../screens/NowPlayingModal').then((m) => ({ default: m.NowPlayingModal }))
);
export const SalahScreen = lazyWithRetry(() =>
  import('../../screens/companion/SalahScreen').then((m) => ({ default: m.SalahScreen }))
);
export const TasbihScreen = lazyWithRetry(() =>
  import('../../screens/companion/TasbihScreen').then((m) => ({ default: m.TasbihScreen }))
);
export const HijriScreen = lazyWithRetry(() =>
  import('../../screens/companion/HijriScreen').then((m) => ({ default: m.HijriScreen }))
);
export const LegalPageScreen = lazyWithRetry(() =>
  import('../../screens/LegalPageScreen').then((m) => ({ default: m.LegalPageScreen }))
);
export const AboutPage = lazyWithRetry(() =>
  import('../../pages/AboutPage').then((m) => ({ default: m.AboutPage }))
);
export const DownloadPage = lazyWithRetry(() =>
  import('../../pages/DownloadPage').then((m) => ({ default: m.DownloadPage }))
);
export const EmbedTrackPage = lazyWithRetry(() =>
  import('../../pages/EmbedTrackPage').then((m) => ({ default: m.EmbedTrackPage }))
);
export const UserCollectionScreen = lazyWithRetry(() =>
  import('../../screens/UserCollectionScreen').then((m) => ({ default: m.UserCollectionScreen }))
);
export const ProfilePage = lazyWithRetry(() =>
  import('../../pages/ProfilePage').then((m) => ({ default: m.ProfilePage }))
);
export const UploadPage = lazyWithRetry(() =>
  import('../../pages/UploadPage').then((m) => ({ default: m.UploadPage }))
);
export const MobileAuthReturnPage = lazyWithRetry(() =>
  import('../../pages/MobileAuthReturnPage').then((m) => ({ default: m.MobileAuthReturnPage }))
);
export const CoursesComingSoonPage = lazyWithRetry(() =>
  import('../../pages/CoursesComingSoonPage').then((m) => ({ default: m.CoursesComingSoonPage }))
);
export const CreatorGuidelinesScreen = lazyWithRetry(() =>
  import('../../screens/CreatorGuidelinesScreen').then((m) => ({ default: m.CreatorGuidelinesScreen }))
);
export const UserProfileScreen = lazyWithRetry(() =>
  import('../../screens/UserProfileScreen').then((m) => ({ default: m.UserProfileScreen }))
);
export const NotFoundScreen = lazyWithRetry(() =>
  import('../../screens/NotFoundScreen').then((m) => ({ default: m.NotFoundScreen }))
);
export const DownloadScreen = lazyWithRetry(() =>
  import('../../screens/DownloadScreen').then((m) => ({ default: m.DownloadScreen }))
);
export const CreatorPortalApp = lazyWithRetry(() =>
  import('../../screens/creators/CreatorPortalApp').then((m) => ({ default: m.CreatorPortalApp }))
);
export const CreatorLandingScreen = lazyWithRetry(() =>
  import('../../screens/creators/CreatorLandingScreen').then((m) => ({ default: m.CreatorLandingScreen }))
);
export const LawaihTadabburRoute = lazyWithRetry(() =>
  import('../../adapters/LawaihTadabburRoute').then((m) => ({ default: m.LawaihTadabburRoute }))
);
