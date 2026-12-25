import { getApiOrigin, isCapacitorNative } from './detect';
import { syncWidgetSnapshot } from './widgetBridge';
import { vaultStore } from '../features/vault/VaultStore';
import type { VaultEntityType, VaultItem } from '../features/vault/types';
import {
  getActiveContinueReadingPosition,
  subscribeUnifiedReadingProgress,
  type TadabburReadingPosition,
} from '../modules/tadabbur/progress/unifiedReadingProgress';
import { getDownloadedTracks } from '../services/offlineStorage';

const READING_DATES_STORAGE_KEY = 'taffarus_widget_reading_dates_v1';
const URDU_SCRIPT_RE = /[\u0600-\u06FF]/;

const HADITH_COVER_BY_SLUG: Record<string, string> = {
  'sahih-bukhari': '/images/tadabbur-covers/sahih-bukhari.webp?v=2',
  'sahih-muslim': '/images/tadabbur-covers/sahih-muslim.webp?v=2',
  'sunan-abi-dawud': '/images/tadabbur-covers/sunan-abi-dawud.webp?v=2',
  'jami-tirmidhi': '/images/tadabbur-covers/jami-tirmidhi.webp?v=2',
  'sunan-nasai': '/images/tadabbur-covers/sunan-nasai.webp?v=2',
  'sunan-ibn-majah': '/images/tadabbur-covers/sunan-ibn-majah.webp?v=2',
};

function toAbsoluteCoverUrl(raw?: string | null): string {
  const clean = (raw || '').trim();
  if (!clean) return '';
  if (clean.startsWith('https://')) return clean;
  const origin = getApiOrigin() || 'https://taffarus.com';
  if (clean.startsWith('/')) return `${origin}${clean}`;
  if (clean.startsWith('http://')) {
    return `${origin}/api/img?url=${encodeURIComponent(clean)}`;
  }
  return '';
}

function resolveContinueReadingCoverUrl(pos: TadabburReadingPosition): string {
  // 1. Prefer explicit coverUrl persisted by the active reader
  if (pos.coverUrl) {
    const abs = toAbsoluteCoverUrl(pos.coverUrl);
    if (abs) return abs;
  }

  // 2. Check Vault snapshot thumbnail_url matching the active itemId (especially books)
  if (pos.itemId) {
    const vaultSnap = vaultStore.getSnapshot();
    const match = vaultSnap.items.find(
      (v) =>
        !v.deleted_at &&
        v.snapshot?.thumbnail_url &&
        (v.entity_id === pos.itemId || v.entity_id === `${pos.itemId}:last`)
    );
    if (match?.snapshot?.thumbnail_url) {
      const abs = toAbsoluteCoverUrl(match.snapshot.thumbnail_url);
      if (abs) return abs;
    }
  }

  // 3. Module-specific real editorial cover assets
  if (pos.module === 'quran') {
    return toAbsoluteCoverUrl('/images/tadabbur-covers/quran-shareef.webp?v=2');
  }
  if (pos.module === 'ahadith') {
    const haystack = `${pos.itemId || ''} ${pos.route || ''} ${pos.title || ''}`.toLowerCase();
    for (const [slug, coverPath] of Object.entries(HADITH_COVER_BY_SLUG)) {
      if (haystack.includes(slug)) {
        return toAbsoluteCoverUrl(coverPath);
      }
    }
    return toAbsoluteCoverUrl('/images/tadabbur-covers/ahadith.webp?v=2');
  }
  if (pos.module === 'fiqh') {
    return toAbsoluteCoverUrl('/images/tadabbur-covers/fiqh-masail.webp?v=2');
  }
  if (pos.module === 'ibadah') {
    return toAbsoluteCoverUrl('/images/tadabbur-covers/ibadah.webp?v=2');
  }
  if (pos.module === 'names') {
    return toAbsoluteCoverUrl('/images/tadabbur-covers/names.webp?v=2');
  }
  return toAbsoluteCoverUrl('/images/tadabbur-covers/books.webp?v=2');
}

function todayLocalIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function recordReadingActiveDate(dateIso: string): string[] {
  try {
    const raw = window.localStorage.getItem(READING_DATES_STORAGE_KEY);
    const parsed: string[] = raw ? JSON.parse(raw) : [];
    const set = new Set(Array.isArray(parsed) ? parsed : []);
    set.add(dateIso);
    const trimmed = Array.from(set).sort().slice(-120);
    window.localStorage.setItem(READING_DATES_STORAGE_KEY, JSON.stringify(trimmed));
    return trimmed;
  } catch {
    return [dateIso];
  }
}

function mapVaultTypeToWidgetType(entityType: VaultEntityType): string {
  switch (entityType) {
    case 'track':
      return 'audio';
    case 'clip':
      return 'clip';
    case 'book':
    case 'book_page':
      return 'book';
    default:
      return 'excerpt';
  }
}

function pushSavedFeed(): void {
  const snapshot = vaultStore.getSnapshot();
  const activeItems = snapshot.items
    .filter((item) => !item.deleted_at)
    .sort((a, b) => Date.parse(b.updated_at || '') - Date.parse(a.updated_at || ''));

  const feedItems = activeItems.slice(0, 30).map((item: VaultItem) => ({
    id: item.entity_id,
    type: mapVaultTypeToWidgetType(item.entity_type),
    title: item.snapshot?.title || 'Saved item',
    meta: item.snapshot?.subtitle || '',
    coverUrl: toAbsoluteCoverUrl(item.snapshot?.thumbnail_url),
    savedAtEpochMs: Date.parse(item.updated_at || '') || Date.now(),
  }));

  const excerptCandidates = activeItems
    .filter(
      (item) =>
        (item.entity_type === 'ayah' ||
          item.entity_type === 'hadith' ||
          item.entity_type === 'fiqh' ||
          item.entity_type === 'dua') &&
        Boolean(item.snapshot?.excerpt || item.snapshot?.title)
    )
    .slice(0, 20)
    .map((item) => {
      const text = (item.snapshot?.excerpt || item.snapshot?.title || '').trim();
      return {
        id: item.entity_id,
        text,
        sourceTitle: item.snapshot?.subtitle || item.snapshot?.title || 'Saved',
        author: '',
        script: URDU_SCRIPT_RE.test(text) ? 'UR' : 'EN',
        deepLinkType: 'saved_item',
        targetId: item.entity_id,
      };
    });

  void syncWidgetSnapshot(
    'saved_feed',
    {
      schemaVersion: 1,
      items: feedItems,
      totalCount: activeItems.length,
    },
    {
      schemaVersion: 1,
      items: excerptCandidates,
      activeIndex: 0,
      activeDateIso: todayLocalIso(),
    }
  );
}

function pushContinueReading(): void {
  const pos = getActiveContinueReadingPosition();
  if (!pos) return;
  const dateIso = todayLocalIso();
  const activeDates = recordReadingActiveDate(dateIso);
  const subtitle = pos.subtitle || '';
  const targetId = pos.itemId || pos.module;
  const coverUrl = resolveContinueReadingCoverUrl(pos);

  void syncWidgetSnapshot(
    'continue_reading',
    {
      schemaVersion: 1,
      bookId: targetId,
      bookTitle: pos.title || 'Continue Reading',
      moduleId: pos.module,
      moduleLabel: pos.module.toUpperCase(),
      pageCurrent: pos.pageNumber || 0,
      pageTotal: 0,
      progressPercent: pos.pageNumber ? Math.min(100, Math.max(1, pos.pageNumber)) : 0,
      scrollOffset: pos.pageNumber || 0,
      excerptText: subtitle,
      coverUrl,
      isUrduNastaliq: URDU_SCRIPT_RE.test(subtitle),
      updatedAtEpochMs: pos.updatedAt || Date.now(),
    },
    {
      schemaVersion: 1,
      readingMinutesToday: Math.max(1, activeDates.includes(dateIso) ? 1 : 0),
      readingGoalMinutes: 30,
      dhikrGoalTaps: 100,
      activeDateIso: dateIso,
      readingActiveDatesIso: activeDates,
    }
  );
}

export async function notifyOfflineLibraryChanged(): Promise<void> {
  if (!isCapacitorNative()) return;
  try {
    const records = await getDownloadedTracks();
    const sorted = [...records].sort((a, b) => (b.downloadedAt || 0) - (a.downloadedAt || 0));
    const items = sorted.slice(0, 30).map((rec) => {
      const secs = Math.max(0, Math.round(rec.track?.duration_sec || 0));
      const mins = Math.floor(secs / 60);
      const rem = secs % 60;
      const meta = secs > 0 ? `${mins}m ${String(rem).padStart(2, '0')}s` : rec.isVideo ? 'Video' : 'Audio';
      return {
        id: rec.trackId,
        type: rec.isVideo ? 'video' : 'audio',
        title: rec.track?.title || 'Downloaded Track',
        meta,
        localPath: rec.localUri || '',
        coverUrl: toAbsoluteCoverUrl(rec.track?.cover_url || rec.track?.reciter?.avatar_url),
        progressPercent: 0,
      };
    });
    await syncWidgetSnapshot('offline_library', {
      schemaVersion: 1,
      items,
      totalCount: records.length,
    });
  } catch {
    // Ignore offline query failures during startup
  }
}

async function syncCommunityStatsOnce(): Promise<void> {
  try {
    const origin = getApiOrigin() || 'https://taffarus.com';
    const res = await fetch(`${origin}/api/community/stats`, {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return;
    const data = await res.json();
    const count = Number(data?.activeCount ?? data?.count ?? 0);
    if (!Number.isFinite(count) || count < 0) return;
    await syncWidgetSnapshot('community', {
      schemaVersion: 1,
      count: Math.floor(count),
      label: typeof data?.label === 'string' && data.label.trim() ? data.label.trim() : 'Global count',
      updatedAtEpochMs: Date.now(),
    });
  } catch {
    // Ignore offline fetch failure
  }
}

async function syncCreatorCatalogOnce(): Promise<void> {
  try {
    const origin = getApiOrigin() || 'https://taffarus.com';
    const res = await fetch(`${origin}/api/onboarding/scholars`, {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return;
    const data = await res.json();
    const rows = Array.isArray(data?.scholars)
      ? data.scholars
      : Array.isArray(data)
        ? data
        : [];
    const creators = rows
      .filter((s: any) => s && (s.id || s.slug) && s.name)
      .slice(0, 40)
      .map((s: any) => ({
        creatorId: String(s.slug || s.id),
        creatorName: String(s.name),
        latestItemId: s.latest_track_id ? String(s.latest_track_id) : null,
        latestItemType: s.latest_item_type ? String(s.latest_item_type) : 'Audio',
        latestTitle: s.latest_title ? String(s.latest_title) : null,
        coverUrl: toAbsoluteCoverUrl(s.latest_cover_url || s.avatar_url),
        latestPublishedAtEpochMs: s.latest_published_at ? Date.parse(s.latest_published_at) || null : null,
      }));
    if (creators.length > 0) {
      await syncWidgetSnapshot('creators', { schemaVersion: 1, creators });
    }
  } catch {
    // Ignore offline fetch failure
  }
}

let activeTeardown: (() => void) | null = null;

export function startWidgetSyncCoordinator(): () => void {
  if (!isCapacitorNative()) return () => {};
  if (activeTeardown) return activeTeardown;

  let vaultTimer: ReturnType<typeof setTimeout> | null = null;
  let readingTimer: ReturnType<typeof setTimeout> | null = null;

  const scheduleVaultPush = () => {
    if (vaultTimer) clearTimeout(vaultTimer);
    vaultTimer = setTimeout(() => {
      vaultTimer = null;
      pushSavedFeed();
    }, 350);
  };

  const scheduleReadingPush = () => {
    if (readingTimer) clearTimeout(readingTimer);
    readingTimer = setTimeout(() => {
      readingTimer = null;
      pushContinueReading();
    }, 250);
  };

  const unsubVault = vaultStore.subscribe(scheduleVaultPush);
  const unsubReading = subscribeUnifiedReadingProgress(scheduleReadingPush);

  // Initial snapshot hydration on native launch
  scheduleVaultPush();
  scheduleReadingPush();
  void notifyOfflineLibraryChanged();
  void syncCommunityStatsOnce();
  void syncCreatorCatalogOnce();

  const teardown = () => {
    if (vaultTimer) clearTimeout(vaultTimer);
    if (readingTimer) clearTimeout(readingTimer);
    unsubVault();
    unsubReading();
    if (activeTeardown === teardown) activeTeardown = null;
  };
  activeTeardown = teardown;
  return teardown;
}
