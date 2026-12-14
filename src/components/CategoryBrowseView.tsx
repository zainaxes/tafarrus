import React, { useEffect, useMemo, useState } from 'react';
import { Platform, useWindowDimensions, View } from 'react-native';
import { Book, Track } from '../types/catalog';
import { useLawaih } from '../context/LawaihContext';
import { CompactTrackGrid } from './CompactTrackGrid';
import {
  CATEGORY_FEED_CACHE_TTL_MS as CACHE_TTL_MS,
  CategoryCreatorItem,
  CategoryFeedResponse,
  categoryFeedCache,
  clearCategoryFeedCache,
  isPureQuranRecitation,
  matchesNormalizedCategory,
  normalizeCategorySlug,
} from '../types/categories';
import { CreatorCarousel } from './CreatorCarousel';
import { HorizontalShelf } from './encore/HorizontalShelf';
import { EncoreCard } from './encore/EncoreCard';
import { getApiOrigin } from '../platform/detect';
import { normalizeAuthorName, normalizeBookTitle } from '../utils/catalogHygiene';

export { clearCategoryFeedCache, isPureQuranRecitation };

interface CategoryBrowseViewProps {
  category: string;
  onNavigate: (path: string) => void;
  onPlayTrack: (track: Track, queue: Track[]) => void;
  onOpenMenu: (track: Track, coords?: { x: number; y: number }) => void;
  refreshNonce?: string;
}

/**
 * Deduplicates tracks across Trending, New Releases, and Most Listened rails
 * so identical tracks don't repeat across all 3 rails when enough unique items exist.
 */
function buildDistinctRails(
  rawTrending: Track[],
  rawNew: Track[],
  rawMost: Track[],
  fallbackPool: Track[]
): { trending: Track[]; new_releases: Track[]; most_listened: Track[] } {
  const pool = [...rawTrending, ...rawNew, ...rawMost, ...fallbackPool];
  const uniqueById = new Map<string, Track>();
  for (const t of pool) {
    if (t && t.id && !uniqueById.has(t.id)) uniqueById.set(t.id, t);
  }
  const allUnique = Array.from(uniqueById.values());

  const takeUnique = (preferred: Track[], used: Set<string>, limit: number): Track[] => {
    const out: Track[] = [];
    for (const t of preferred) {
      if (!t?.id || used.has(t.id)) continue;
      used.add(t.id);
      out.push(t);
      if (out.length >= limit) break;
    }
    return out;
  };

  const usedGlobal = new Set<string>();
  const trending = takeUnique(rawTrending.length > 0 ? rawTrending : allUnique, usedGlobal, 18);

  const newSorted =
    rawNew.length > 0
      ? rawNew
      : [...allUnique].sort(
          (a, b) => Date.parse(b.created_at || '0') - Date.parse(a.created_at || '0')
        );
  let newReleases = takeUnique(newSorted, usedGlobal, 18);
  // If catalog pool is small (< 6 distinct items left), fill gracefully from remaining sorted items
  if (newReleases.length < 4 && newSorted.length > newReleases.length) {
    const localUsed = new Set(newReleases.map((t) => t.id));
    for (const t of newSorted) {
      if (localUsed.has(t.id)) continue;
      localUsed.add(t.id);
      newReleases.push(t);
      if (newReleases.length >= Math.min(12, newSorted.length)) break;
    }
  }

  const mostSorted =
    rawMost.length > 0
      ? rawMost
      : [...allUnique].sort((a, b) => (b.play_count || 0) - (a.play_count || 0));
  let mostListened = takeUnique(mostSorted, usedGlobal, 18);
  if (mostListened.length < 4 && mostSorted.length > mostListened.length) {
    const localUsed = new Set(mostListened.map((t) => t.id));
    for (const t of mostSorted) {
      if (localUsed.has(t.id)) continue;
      localUsed.add(t.id);
      mostListened.push(t);
      if (mostListened.length >= Math.min(12, mostSorted.length)) break;
    }
  }

  return { trending, new_releases: newReleases, most_listened: mostListened };
}

export const CategoryBrowseView: React.FC<CategoryBrowseViewProps> = ({
  category,
  onNavigate,
  onPlayTrack,
  onOpenMenu,
  refreshNonce,
}) => {
  const normCat = normalizeCategorySlug(category);
  const { catalog, playback } = useLawaih();

  const cached = categoryFeedCache.get(normCat);
  const isCacheValid = cached && Date.now() - cached.ts < CACHE_TTL_MS;

  const [feed, setFeed] = useState<CategoryFeedResponse | null>(() =>
    isCacheValid ? cached.data : null
  );
  const [loading, setLoading] = useState<boolean>(() => !isCacheValid);

  useEffect(() => {
    let cancelled = false;
    const hit = categoryFeedCache.get(normCat);
    if (hit && Date.now() - hit.ts < CACHE_TTL_MS) {
      setFeed(hit.data);
      setLoading(false);
      return;
    }

    setLoading(true);
    const apiBase = getApiOrigin();
    const qs = new URLSearchParams({ limit: '36' });
    if (refreshNonce) qs.set('seed', refreshNonce);

    fetch(`${apiBase}/api/categories/${encodeURIComponent(normCat)}/feed?${qs.toString()}`, {
      cache: 'no-store',
    })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then((json: CategoryFeedResponse) => {
        if (cancelled) return;
        categoryFeedCache.set(normCat, { data: json, ts: Date.now() });
        setFeed(json);
      })
      .catch(() => {
        if (!cancelled) setFeed(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [normCat, refreshNonce]);

  // Local snapshot fallback (always sanitized & deduplicated)
  const fallbackFeed = useMemo<CategoryFeedResponse>(() => {
    const allTracks = catalog?.tracks || [];
    const matched = allTracks.filter((t) => matchesNormalizedCategory(t, normCat));

    const creatorMap = new Map<string, CategoryCreatorItem>();
    for (const t of matched) {
      if (!t.reciter_id || !t.reciter) continue;
      const cur = creatorMap.get(t.reciter_id);
      if (cur) cur.category_track_count = (cur.category_track_count || 0) + 1;
      else {
        creatorMap.set(t.reciter_id, {
          id: t.reciter.id,
          name: t.reciter.name,
          slug: t.reciter.slug,
          avatar_url: t.reciter.avatar_url,
          verified_badge: t.reciter.verified_badge === true,
          category_track_count: 1,
        });
      }
    }

    const rails = buildDistinctRails(
      matched,
      [...matched].sort((a, b) => Date.parse(b.created_at || '0') - Date.parse(a.created_at || '0')),
      [...matched].sort((a, b) => (b.play_count || 0) - (a.play_count || 0)),
      matched
    );

    return {
      category: normCat,
      trending: rails.trending,
      new_releases: rails.new_releases,
      most_listened: rails.most_listened,
      creators: Array.from(creatorMap.values())
        .sort((a, b) => (b.category_track_count || 0) - (a.category_track_count || 0))
        .slice(0, 20),
    };
  }, [catalog, normCat]);

  // Sanitize API feed so Quran never leaks into Bayans, and Naat rails don't repeat identically
  const activeData = useMemo<CategoryFeedResponse>(() => {
    if (!feed) return fallbackFeed;

    const filterFn = (list: Track[] | undefined): Track[] => {
      if (!Array.isArray(list)) return [];
      if (normCat === 'bayans') {
        return list.filter((t) => !isPureQuranRecitation(t));
      }
      if (normCat === 'quran') {
        return list.filter((t) => isPureQuranRecitation(t));
      }
      return list.filter((t) => !isPureQuranRecitation(t));
    };

    const apiTrending = filterFn(feed.trending);
    const apiNew = filterFn(feed.new_releases);
    const apiMost = filterFn(feed.most_listened);

    const hasApiTracks = apiTrending.length > 0 || apiNew.length > 0 || apiMost.length > 0;
    if (!hasApiTracks) {
      return {
        ...fallbackFeed,
        creators:
          Array.isArray(feed.creators) && feed.creators.length > 0
            ? feed.creators
            : fallbackFeed.creators,
      };
    }

    const rails = buildDistinctRails(
      apiTrending,
      apiNew,
      apiMost,
      [...fallbackFeed.trending, ...fallbackFeed.new_releases, ...fallbackFeed.most_listened]
    );

    return {
      category: normCat,
      trending: rails.trending,
      new_releases: rails.new_releases,
      most_listened: rails.most_listened,
      creators:
        Array.isArray(feed.creators) && feed.creators.length > 0
          ? feed.creators
          : fallbackFeed.creators,
    };
  }, [feed, fallbackFeed, normCat]);

  if (Platform.OS !== 'web') {
    return <View />;
  }

  const isInitialLoading = loading && !feed && fallbackFeed.trending.length === 0;
  const trendingLabel = normCat === 'quran' ? 'Trending Surahs' : 'Trending Now';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 32, minWidth: 0 }}>
      {/* Tracks ALWAYS render before Qaris/Creators across Quran, Bayans, and Naat & Nasheeds */}
      <CompactTrackGrid
        title={trendingLabel}
        tracks={activeData.trending}
        loading={isInitialLoading}
        categoryHint={normCat}
        currentTrackId={playback.currentTrack?.id}
        isPlaying={playback.isPlaying}
        onPlayTrack={onPlayTrack}
        onOpenMenu={onOpenMenu}
      />

      <CompactTrackGrid
        title="New Releases"
        tracks={activeData.new_releases}
        loading={isInitialLoading}
        categoryHint={normCat}
        currentTrackId={playback.currentTrack?.id}
        isPlaying={playback.isPlaying}
        onPlayTrack={onPlayTrack}
        onOpenMenu={onOpenMenu}
      />

      <CompactTrackGrid
        title="Most Listened of All Time"
        tracks={activeData.most_listened}
        loading={isInitialLoading}
        showRank
        categoryHint={normCat}
        currentTrackId={playback.currentTrack?.id}
        isPlaying={playback.isPlaying}
        onPlayTrack={onPlayTrack}
        onOpenMenu={onOpenMenu}
      />

      <CreatorCarousel
        category={normCat}
        creators={activeData.creators}
        loading={isInitialLoading}
        onNavigate={onNavigate}
      />
    </div>
  );
};

interface BooksCategoryBrowseViewProps {
  books: Book[];
  onNavigate: (path: string) => void;
}

const BOOK_SUBJECT_SECTIONS: Array<{
  key: string;
  title: string;
  slug: string;
  match: RegExp;
}> = [
  {
    key: 'seerah',
    title: 'History & Seerah',
    slug: 'seerah',
    match: /seerah|sirah|history|tarikh|tareekh|companions|sahaba|biography|khulafa/i,
  },
  {
    key: 'fiqh',
    title: 'Fiqh & Shariah',
    slug: 'fiqh',
    match: /fiqh|shariah|sharia|fatawa|fatwa|hanafi|law|jurisprudence|bahar/i,
  },
  {
    key: 'aqidah',
    title: 'Aqidah & Kalam',
    slug: 'aqidah',
    match: /aqidah|aqeedah|aqaid|kalam|theology|creed|belief|sunnah/i,
  },
  {
    key: 'tafsir',
    title: 'Tafsir & Quranic Sciences',
    slug: 'tafsir',
    match: /tafsir|tafseer|quran|uloom|kanz|khazain/i,
  },
  {
    key: 'hadith',
    title: 'Hadith & Sunnah',
    slug: 'hadith',
    match: /hadith|hadees|bukhari|muslim|tirmidhi|mishkat|riyad|sunan/i,
  },
  {
    key: 'tasawwuf',
    title: 'Tasawwuf & Akhlaq',
    slug: 'tasawwuf',
    match: /tasawwuf|spirituality|akhlaq|sulook|ihya|ghazali|sufism|heart/i,
  },
];

export const BooksCategoryBrowseView: React.FC<BooksCategoryBrowseViewProps> = ({
  books,
  onNavigate,
}) => {
  const { width } = useWindowDimensions();
  const isDesktop = width >= 768;

  const sections = useMemo(() => {
    const cleanList = Array.isArray(books) ? books : [];
    const topBooks = [...cleanList]
      .sort((a, b) => {
        const aScore = (a.is_featured ? 3 : 0) + (a.cover_url ? 2 : 0) + (a.page_count ? 1 : 0);
        const bScore = (b.is_featured ? 3 : 0) + (b.cover_url ? 2 : 0) + (b.page_count ? 1 : 0);
        return bScore - aScore;
      })
      .slice(0, 14);

    const topIds = new Set(topBooks.map((b) => b.id));
    const newReleases = [...cleanList]
      .sort((a, b) => Date.parse(b.created_at || '0') - Date.parse(a.created_at || '0'))
      .filter((b) => !topIds.has(b.id))
      .slice(0, 14);

    const result: Array<{ key: string; title: string; showAllPath: string; items: Book[] }> = [];
    if (topBooks.length > 0) {
      result.push({ key: 'top-books', title: 'Top Books', showAllPath: '/books', items: topBooks });
    }
    if (newReleases.length > 0) {
      result.push({
        key: 'new-books',
        title: 'New Releases',
        showAllPath: '/books',
        items: newReleases,
      });
    }

    for (const sec of BOOK_SUBJECT_SECTIONS) {
      const matched = cleanList
        .filter((b) => sec.match.test(`${b.category || ''} ${b.title || ''} ${b.description || ''}`))
        .slice(0, 14);
      if (matched.length > 0) {
        result.push({
          key: sec.key,
          title: sec.title,
          showAllPath: `/books/${encodeURIComponent(sec.slug)}`,
          items: matched,
        });
      }
    }

    return result;
  }, [books]);

  if (Platform.OS !== 'web') {
    return <View />;
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 32, minWidth: 0 }}>
      {sections.map((sec) => (
        <HorizontalShelf
          key={sec.key}
          title={sec.title}
          onShowAll={() => onNavigate(sec.showAllPath)}
        >
          {sec.items.map((book) => {
            const cleanTitle = normalizeBookTitle(book.title);
            const cleanAuthor = normalizeAuthorName(book.author?.name, 'Scholar');
            return (
              <EncoreCard
                key={`${sec.key}-${book.id}`}
                seedId={book.id}
                variant="book"
                shape="portrait"
                title={cleanTitle}
                subtitle={`${cleanAuthor} · ${book.language}`}
                subject={book.category}
                imageUri={book.cover_url}
                categoryHint="books"
                compact={!isDesktop}
                onPress={() => onNavigate(`/book/${encodeURIComponent(book.id)}`)}
              />
            );
          })}
        </HorizontalShelf>
      ))}
    </div>
  );
};
