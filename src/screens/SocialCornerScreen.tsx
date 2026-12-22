import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, ScrollView, Text, View } from 'react-native';
import { getApiOrigin } from '../platform/detect';
import { vaultStore } from '../features/vault/VaultStore';
import { LAWAIH_TOKENS } from '../theme/tokens';
import { toDisplayImageUri } from '../services/artworkResolver';
import { SolarIcon } from '../components/icons/SolarIcons';
import { formatMinimalTitle, ONE_LINE_STYLE } from '../utils/minimalDisplay';
import {
  OFFICIAL_DEFAULT_AVATAR,
  OFFICIAL_PROFILE_HANDLE,
  OFFICIAL_PROFILE_NAME,
} from '../components/OfficialProfileBadge';

interface SocialCategory {
  id: string;
  group_name: string;
  name: string;
  slug: string;
  aliases: string;
  sort_order: number;
  post_count: number;
}

interface SocialPost {
  id: string;
  title: string;
  category_id: string;
  image_url: string;
  author_id: string;
  downloads_count: number;
  shares_count: number;
  likes_count?: number;
  is_featured: boolean;
  created_at: string;
  group_name: string;
  category_name: string;
  category_slug: string;
  category_aliases?: string;
  author_name: string;
  author_avatar_url: string;
  author_is_official: boolean;
}

interface OfficialProfileData {
  id: string;
  display_name: string;
  handle: string;
  avatar_url: string;
  is_official: boolean;
}

interface SocialCornerScreenProps {
  onNavigate?: (path: string) => void;
}

type SharePlatformId =
  | 'whatsapp_status'
  | 'whatsapp_chat'
  | 'instagram'
  | 'tiktok'
  | 'facebook'
  | 'x'
  | 'copy';

const DEFAULT_GROUPS = [
  'Daily & Knowledge',
  'Festivals & Months',
  'Sacred Nights & Days',
  'Gatherings & Mehfils',
];

const SAVED_STORAGE_KEY = 'taffarus_social_saved_v1';
const LIKED_STORAGE_KEY = 'taffarus_social_liked_v1';

function readIdSet(key: string): Set<string> {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return new Set();
  try {
    const raw = window.localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed.filter((v) => typeof v === 'string') : []);
  } catch {
    return new Set();
  }
}

function writeIdSet(key: string, set: Set<string>): void {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(Array.from(set)));
  } catch {
    // ignore storage errors
  }
}

function resolveMediaUrl(rawUrl: string): string {
  if (!rawUrl) return '';
  if (/^https?:\/\//i.test(rawUrl)) return rawUrl;
  const origin = getApiOrigin();
  return `${origin}${rawUrl.startsWith('/') ? rawUrl : `/${rawUrl}`}`;
}

function safeDownloadFilename(title: string): string {
  const slug = String(title || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return `${slug || 'taffarus-poster'}.jpg`;
}

/** Crisp monochrome brand glyphs for the direct share sheet */
const ShareGlyph: React.FC<{ id: SharePlatformId; size?: number }> = ({ id, size = 18 }) => {
  const common = { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', style: { flexShrink: 0, display: 'block' as const } };
  if (id === 'whatsapp_status') {
    return (
      <svg {...common} stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 3a9 9 0 0 1 8.485 6" />
        <path d="M21 12a9 9 0 0 1-6 8.485" />
        <path d="M12 21a9 9 0 0 1-8.485-6" />
        <path d="M3 12a9 9 0 0 1 6-8.485" />
        <circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none" />
      </svg>
    );
  }
  if (id === 'whatsapp_chat') {
    return (
      <svg {...common} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M20.5 11.7a8.5 8.5 0 0 1-12.5 7.5L3 20.5l1.4-4.7A8.5 8.5 0 1 1 20.5 11.7Z" />
        <path d="M9.4 8.9c.3-.3.8-.3 1.1.1l.9 1.3c.2.3.1.8-.2 1l-.5.4c.5 1 1.4 1.9 2.4 2.4l.4-.5c.3-.3.7-.4 1-.2l1.3.9c.4.3.5.8.2 1.1l-.5.6c-.4.4-1 .6-1.6.4-2.8-.9-5.1-3.2-6-6-.2-.6 0-1.2.4-1.6Z" />
      </svg>
    );
  }
  if (id === 'instagram') {
    return (
      <svg {...common} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="3" width="18" height="18" rx="5" />
        <circle cx="12" cy="12" r="4" />
        <circle cx="17.4" cy="6.6" r="1" fill="currentColor" stroke="none" />
      </svg>
    );
  }
  if (id === 'tiktok') {
    return (
      <svg {...common} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M14 4v11.5a3.5 3.5 0 1 1-3.5-3.5" />
        <path d="M14 4c.4 2.8 2.4 4.8 5 5" />
      </svg>
    );
  }
  if (id === 'facebook') {
    return (
      <svg {...common} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M15 3h-2.5A4.5 4.5 0 0 0 8 7.5V10H5.5v3.5H8V21h3.5v-7.5h3l.5-3.5h-3.5V7.5c0-.6.4-1 1-1H15V3Z" />
      </svg>
    );
  }
  if (id === 'x') {
    return (
      <svg {...common} stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 4l16 16" />
        <path d="M20 4L4 20" />
      </svg>
    );
  }
  return (
    <svg {...common} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M10 13a5 5 0 0 0 7.07 0l2.83-2.83a5 5 0 1 0-7.07-7.07L11.4 4.5" />
      <path d="M14 11a5 5 0 0 0-7.07 0L4.1 13.83a5 5 0 1 0 7.07 7.07L12.6 19.5" />
    </svg>
  );
};

const SHARE_PLATFORMS: Array<{ id: SharePlatformId; label: string }> = [
  { id: 'whatsapp_status', label: 'WhatsApp Status' },
  { id: 'whatsapp_chat', label: 'WhatsApp' },
  { id: 'instagram', label: 'Instagram' },
  { id: 'tiktok', label: 'TikTok' },
  { id: 'facebook', label: 'Facebook Post' },
  { id: 'x', label: 'X' },
];

export const SocialCornerScreen: React.FC<SocialCornerScreenProps> = () => {
  const [groups, setGroups] = useState<string[]>(DEFAULT_GROUPS);
  const [categories, setCategories] = useState<SocialCategory[]>([]);
  const [officialProfile, setOfficialProfile] = useState<OfficialProfileData>({
    id: '0d2cbde6-a314-4440-8a3e-3636d17f6609',
    display_name: OFFICIAL_PROFILE_NAME,
    handle: OFFICIAL_PROFILE_HANDLE,
    avatar_url: OFFICIAL_DEFAULT_AVATAR,
    is_official: true,
  });

  const [selectedGroup, setSelectedGroup] = useState<string>('All');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [debouncedQuery, setDebouncedQuery] = useState<string>('');

  const [posts, setPosts] = useState<SocialPost[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [savedIds, setSavedIds] = useState<Set<string>>(() => readIdSet(SAVED_STORAGE_KEY));
  const [likedIds, setLikedIds] = useState<Set<string>>(() => readIdSet(LIKED_STORAGE_KEY));

  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [sharePost, setSharePost] = useState<SocialPost | null>(null);
  const [busyPostId, setBusyPostId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2400);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    };
  }, []);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(searchQuery.trim()), 180);
    return () => clearTimeout(t);
  }, [searchQuery]);

  // Load taxonomy
  useEffect(() => {
    let cancelled = false;
    const origin = getApiOrigin();
    fetch(`${origin}/api/social/categories`)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then((data) => {
        if (cancelled) return;
        if (Array.isArray(data.groups) && data.groups.length) setGroups(data.groups);
        if (Array.isArray(data.categories)) setCategories(data.categories);
        if (data.officialProfile) setOfficialProfile(data.officialProfile);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  // Load posts
  const fetchPosts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const origin = getApiOrigin();
      const params = new URLSearchParams();
      if (selectedGroup && selectedGroup !== 'All' && selectedGroup !== 'Saved') {
        params.set('group', selectedGroup);
      }
      if (selectedCategory && selectedCategory !== 'all' && selectedGroup !== 'Saved') {
        params.set('category', selectedCategory);
      }
      if (debouncedQuery) params.set('q', debouncedQuery);
      params.set('limit', '60');
      const res = await fetch(`${origin}/api/social/posts?${params.toString()}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setPosts(Array.isArray(data.posts) ? data.posts : []);
    } catch {
      setError('Could not load posters.');
    } finally {
      setLoading(false);
    }
  }, [selectedGroup, selectedCategory, debouncedQuery]);

  useEffect(() => {
    void fetchPosts();
  }, [fetchPosts]);

  // Honor ?post=<id> deep-link from Universal Vault to open poster lightbox directly
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined' || posts.length === 0) return;
    const targetId = new URLSearchParams(window.location.search).get('post');
    if (!targetId) return;
    const idx = posts.findIndex((p) => p.id === targetId);
    if (idx >= 0) setActiveIndex(idx);
  }, [posts]);

  // Only show populated child categories cleanly
  const visibleChildCategories = useMemo(() => {
    if (selectedGroup === 'All' || selectedGroup === 'Saved') return [];
    const matching = categories.filter((c) => c.group_name === selectedGroup);
    const nonEmpty = matching.filter((c) => c.post_count > 0);
    return nonEmpty.length > 0 ? nonEmpty : matching;
  }, [categories, selectedGroup]);

  // Only show groups that have posts (or All + Saved if any saved)
  const visibleGroups = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of categories) {
      counts.set(c.group_name, (counts.get(c.group_name) || 0) + (c.post_count || 0));
    }
    const list = groups.filter((g) => (counts.get(g) ?? 1) > 0);
    return savedIds.size > 0 ? ['All', ...list, 'Saved'] : ['All', ...list];
  }, [groups, categories, savedIds.size]);

  const displayedPosts = useMemo(() => {
    if (selectedGroup === 'Saved') {
      return posts.filter((p) => savedIds.has(p.id));
    }
    return posts;
  }, [posts, selectedGroup, savedIds]);

  // Batch posters to max 2 rows at a time so slow connections never buffer everything at once.
  const computeTwoRowBatch = useCallback(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return 6;
    const w = window.innerWidth;
    if (w <= 640) return 4; // 2 columns x 2 rows
    if (w <= 960) return 6; // 3 columns x 2 rows
    return 8; // 4 columns x 2 rows
  }, []);

  const [batchSize, setBatchSize] = useState<number>(() => computeTwoRowBatch());
  const [visibleCount, setVisibleCount] = useState<number>(() => computeTwoRowBatch());

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onResize = () => setBatchSize(computeTwoRowBatch());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [computeTwoRowBatch]);

  useEffect(() => {
    setVisibleCount(batchSize);
  }, [selectedGroup, selectedCategory, debouncedQuery, batchSize]);

  const visiblePosts = useMemo(
    () => displayedPosts.slice(0, visibleCount),
    [displayedPosts, visibleCount]
  );
  const remainingCount = Math.max(0, displayedPosts.length - visiblePosts.length);

  const activePost =
    activeIndex !== null && activeIndex >= 0 && activeIndex < displayedPosts.length
      ? displayedPosts[activeIndex]
      : null;

  // Keyboard navigation
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    if (activeIndex === null && !sharePost) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (sharePost) setSharePost(null);
        else setActiveIndex(null);
      } else if (activeIndex !== null && !sharePost) {
        if (e.key === 'ArrowRight') {
          setActiveIndex((prev) => (prev === null ? null : (prev + 1) % Math.max(1, displayedPosts.length)));
        } else if (e.key === 'ArrowLeft') {
          setActiveIndex((prev) =>
            prev === null ? null : (prev - 1 + Math.max(1, displayedPosts.length)) % Math.max(1, displayedPosts.length)
          );
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeIndex, sharePost, displayedPosts.length]);

  const recordMetric = useCallback(async (postId: string, action: 'download' | 'share' | 'like' | 'unlike') => {
    try {
      const origin = getApiOrigin();
      const res = await fetch(`${origin}/api/social/posts/${encodeURIComponent(postId)}/${action}`, {
        method: 'POST',
      });
      if (!res.ok) return;
      const data = await res.json();
      if (data?.post) {
        setPosts((prev) =>
          prev.map((p) =>
            p.id === postId
              ? {
                  ...p,
                  downloads_count: data.post.downloads_count ?? p.downloads_count,
                  shares_count: data.post.shares_count ?? p.shares_count,
                  likes_count: data.post.likes_count ?? p.likes_count,
                }
              : p
          )
        );
      }
    } catch {
      // never block UI
    }
  }, []);

  const toggleSave = useCallback(
    (postId: string) => {
      const postMeta = posts.find((p) => p.id === postId);
      setSavedIds((prev) => {
        const next = new Set(prev);
        if (next.has(postId)) {
          next.delete(postId);
          vaultStore.removeVaultItem('poster', postId, 'save');
          showToast('Removed from saved');
        } else {
          next.add(postId);
          vaultStore.upsertVaultItem('poster', postId, 'save', {
            title: postMeta?.title || 'Saved Poster',
            subtitle: postMeta?.category_name || postMeta?.group_name || 'Social Corner',
            thumbnail_url: postMeta?.image_url ? resolveMediaUrl(postMeta.image_url) : undefined,
            deep_link: `/social-corner?post=${encodeURIComponent(postId)}`,
          });
          showToast('Saved');
        }
        writeIdSet(SAVED_STORAGE_KEY, next);
        return next;
      });
    },
    [posts, showToast]
  );

  const toggleLike = useCallback(
    (postId: string) => {
      const alreadyLiked = likedIds.has(postId);
      const postMeta = posts.find((p) => p.id === postId);
      setLikedIds((prev) => {
        const next = new Set(prev);
        if (alreadyLiked) {
          next.delete(postId);
          vaultStore.removeVaultItem('poster', postId, 'like');
        } else {
          next.add(postId);
          vaultStore.upsertVaultItem('poster', postId, 'like', {
            title: postMeta?.title || 'Liked Poster',
            subtitle: postMeta?.category_name || postMeta?.group_name || 'Social Corner',
            thumbnail_url: postMeta?.image_url ? resolveMediaUrl(postMeta.image_url) : undefined,
            deep_link: `/social-corner?post=${encodeURIComponent(postId)}`,
          });
        }
        writeIdSet(LIKED_STORAGE_KEY, next);
        return next;
      });
      void recordMetric(postId, alreadyLiked ? 'unlike' : 'like');
    },
    [likedIds, posts, recordMetric]
  );

  const fetchPosterBlob = useCallback(async (post: SocialPost): Promise<Blob | null> => {
    const origin = getApiOrigin();
    const candidates = [
      `${origin}/api/social/posts/${encodeURIComponent(post.id)}/file`,
      resolveMediaUrl(post.image_url),
    ];
    for (const url of candidates) {
      try {
        const res = await fetch(url);
        if (res.ok) return await res.blob();
      } catch {
        // try next
      }
    }
    return null;
  }, []);

  const triggerDownload = useCallback(
    async (post: SocialPost, silent = false): Promise<boolean> => {
      if (Platform.OS !== 'web' || typeof window === 'undefined') return false;
      setBusyPostId(post.id);
      const filename = safeDownloadFilename(post.title);
      try {
        const blob = await fetchPosterBlob(post);
        if (blob) {
          const objectUrl = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = objectUrl;
          a.download = filename;
          document.body.appendChild(a);
          a.click();
          a.remove();
          window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
        } else {
          const a = document.createElement('a');
          a.href = `${getApiOrigin()}/api/social/posts/${encodeURIComponent(post.id)}/file`;
          a.download = filename;
          a.rel = 'noopener';
          document.body.appendChild(a);
          a.click();
          a.remove();
        }
        void recordMetric(post.id, 'download');
        if (!silent) showToast('Downloaded');
        return true;
      } catch {
        if (!silent) showToast('Download failed');
        return false;
      } finally {
        setBusyPostId(null);
      }
    },
    [fetchPosterBlob, recordMetric, showToast]
  );

  const sharePosterUrl = useCallback((post: SocialPost) => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      return `${window.location.origin}/social-corner?poster=${encodeURIComponent(post.id)}`;
    }
    return `https://taffarus.com/social-corner?poster=${encodeURIComponent(post.id)}`;
  }, []);

  const tryNativeFileShare = useCallback(
    async (post: SocialPost, text: string): Promise<'shared' | 'aborted' | 'unavailable'> => {
      if (typeof navigator === 'undefined' || typeof navigator.share !== 'function' || typeof navigator.canShare !== 'function') {
        return 'unavailable';
      }
      try {
        const blob = await fetchPosterBlob(post);
        if (!blob) return 'unavailable';
        const file = new File([blob], safeDownloadFilename(post.title), {
          type: blob.type || 'image/jpeg',
        });
        if (!navigator.canShare({ files: [file] })) return 'unavailable';
        await navigator.share({ title: post.title, text, files: [file] });
        return 'shared';
      } catch (err: unknown) {
        if (err instanceof Error && err.name === 'AbortError') return 'aborted';
        return 'unavailable';
      }
    },
    [fetchPosterBlob]
  );

  const handlePlatformShare = useCallback(
    async (post: SocialPost, platform: SharePlatformId) => {
      if (Platform.OS !== 'web' || typeof window === 'undefined') return;
      const url = sharePosterUrl(post);
      const caption = `${post.title} — ${post.category_name}`;

      if (platform === 'copy') {
        try {
          await navigator.clipboard.writeText(url);
          void recordMetric(post.id, 'share');
          showToast('Link copied');
        } catch {
          showToast('Could not copy link');
        }
        setSharePost(null);
        return;
      }

      if (platform === 'whatsapp_chat') {
        const nativeRes = await tryNativeFileShare(post, `${caption}\n${url}`);
        if (nativeRes === 'aborted') return;
        if (nativeRes !== 'shared') {
          window.open(
            `https://wa.me/?text=${encodeURIComponent(`${caption}\n${url}`)}`,
            '_blank',
            'noopener,noreferrer'
          );
        }
        void recordMetric(post.id, 'share');
        setSharePost(null);
        return;
      }

      if (platform === 'facebook') {
        window.open(
          `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}&quote=${encodeURIComponent(caption)}`,
          '_blank',
          'noopener,noreferrer'
        );
        void recordMetric(post.id, 'share');
        setSharePost(null);
        return;
      }

      if (platform === 'x') {
        window.open(
          `https://x.com/intent/tweet?text=${encodeURIComponent(caption)}&url=${encodeURIComponent(url)}`,
          '_blank',
          'noopener,noreferrer'
        );
        void recordMetric(post.id, 'share');
        setSharePost(null);
        return;
      }

      // Image-first targets: WhatsApp Status, Instagram, TikTok
      const nativeRes = await tryNativeFileShare(post, caption);
      if (nativeRes === 'aborted') return;
      if (nativeRes === 'shared') {
        void recordMetric(post.id, 'share');
        setSharePost(null);
        return;
      }

      // Desktop / non-file-share fallback: download image directly + open platform
      await triggerDownload(post, true);
      void recordMetric(post.id, 'share');
      if (platform === 'whatsapp_status') {
        window.open('https://web.whatsapp.com/', '_blank', 'noopener,noreferrer');
        showToast('Saved for WhatsApp Status');
      } else if (platform === 'instagram') {
        window.open('https://www.instagram.com/', '_blank', 'noopener,noreferrer');
        showToast('Saved for Instagram');
      } else if (platform === 'tiktok') {
        window.open('https://www.tiktok.com/upload', '_blank', 'noopener,noreferrer');
        showToast('Saved for TikTok');
      }
      setSharePost(null);
    },
    [recordMetric, sharePosterUrl, showToast, triggerDownload, tryNativeFileShare]
  );

  // Open deep-linked poster (?poster=id)
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined' || !displayedPosts.length) return;
    const pid = new URLSearchParams(window.location.search).get('poster');
    if (pid) {
      const idx = displayedPosts.findIndex((p) => p.id === pid);
      if (idx >= 0) setActiveIndex(idx);
    }
  }, [displayedPosts]);

  if (Platform.OS !== 'web') {
    return (
      <ScrollView style={{ flex: 1, backgroundColor: LAWAIH_TOKENS.bgCanvas }} contentContainerStyle={{ padding: 20 }}>
        <Text style={{ color: LAWAIH_TOKENS.textHeading, fontSize: 22, fontWeight: '600' }}>Social Corner</Text>
        <Text style={{ color: LAWAIH_TOKENS.textSecondary, marginTop: 8, fontSize: 14 }}>
          {officialProfile.display_name} · Shareable posters
        </Text>
      </ScrollView>
    );
  }

  const renderActionBar = (post: SocialPost, size = 19) => {
    const isSaved = savedIds.has(post.id);
    const isLiked = likedIds.has(post.id);
    const isBusy = busyPostId === post.id;

    return (
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingTop: 10,
        }}
      >
        {/* Left trio: save, share, like — icon-only */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <button
            type="button"
            className="sc-icon-btn"
            aria-label={isSaved ? 'Remove bookmark' : 'Save'}
            aria-pressed={isSaved}
            title={isSaved ? 'Saved' : 'Save'}
            onClick={() => toggleSave(post.id)}
            style={{ color: isSaved ? LAWAIH_TOKENS.textPrimary : LAWAIH_TOKENS.textSecondary }}
          >
            <SolarIcon name="bookmark" weight={isSaved ? 'BoldDuotone' : 'LineDuotone'} size={size} color="currentColor" />
          </button>

          <button
            type="button"
            className="sc-icon-btn"
            aria-label="Share"
            title="Share"
            onClick={() => setSharePost(post)}
            style={{ color: LAWAIH_TOKENS.textSecondary }}
          >
            <SolarIcon name="share" weight="LineDuotone" size={size} color="currentColor" />
          </button>

          <button
            type="button"
            className="sc-icon-btn"
            aria-label={isLiked ? 'Unlike' : 'Like'}
            aria-pressed={isLiked}
            title={isLiked ? 'Liked' : 'Like'}
            onClick={() => toggleLike(post.id)}
            style={{ color: isLiked ? LAWAIH_TOKENS.textPrimary : LAWAIH_TOKENS.textSecondary }}
          >
            <SolarIcon name="heart" weight={isLiked ? 'BoldDuotone' : 'LineDuotone'} size={size} color="currentColor" />
          </button>
        </div>

        {/* Right single action: download — icon-only with clear spacing */}
        <button
          type="button"
          className="sc-icon-btn"
          aria-label="Download"
          title="Download"
          disabled={isBusy}
          onClick={() => void triggerDownload(post)}
          style={{
            color: LAWAIH_TOKENS.textSecondary,
            opacity: isBusy ? 0.45 : 1,
          }}
        >
          <SolarIcon name="download" weight="LineDuotone" size={size} color="currentColor" />
        </button>
      </div>
    );
  };

  return (
    <div
      style={{
        minHeight: '100%',
        backgroundColor: LAWAIH_TOKENS.bgCanvas,
        color: LAWAIH_TOKENS.textPrimary,
        padding: '28px clamp(16px, 3vw, 40px) 120px',
        boxSizing: 'border-box',
      }}
    >
      <style>{`
        .sc-scroll-row {
          display: flex;
          gap: 6px;
          overflow-x: auto;
          scrollbar-width: none;
          -ms-overflow-style: none;
          padding-bottom: 2px;
        }
        .sc-scroll-row::-webkit-scrollbar { display: none; }
        .sc-grid {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
          gap: 28px 20px;
        }
        @media (max-width: 640px) {
          .sc-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 24px 12px;
          }
        }
        .sc-poster-img-wrap {
          transition: transform 220ms cubic-bezier(0.2, 0, 0, 1);
        }
        .sc-poster-card:hover .sc-poster-img-wrap {
          transform: scale(1.015);
        }
        .sc-icon-btn {
          width: 40px;
          height: 40px;
          padding: 0;
          border: none;
          background: transparent;
          border-radius: 999px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          transition: color 140ms ease, background-color 140ms ease, transform 120ms ease;
        }
        .sc-icon-btn:hover {
          color: var(--taffarus-text-primary);
          background-color: var(--taffarus-row-hover);
        }
        .sc-icon-btn:active {
          transform: scale(0.92);
        }
        .sc-share-row:hover {
          background-color: var(--taffarus-row-hover);
        }
      `}</style>

      {/* Minimal Header */}
      <header
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 16,
          marginBottom: 22,
        }}
      >
        <h1
          style={{
            margin: 0,
            fontSize: 'clamp(24px, 3vw, 30px)',
            fontWeight: 650,
            letterSpacing: '-0.025em',
            color: LAWAIH_TOKENS.textHeading,
          }}
        >
          Social Corner
        </h1>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            width: '100%',
            maxWidth: 280,
            height: 38,
            padding: '0 14px',
            backgroundColor: LAWAIH_TOKENS.bgSurface,
            borderRadius: 999,
            boxSizing: 'border-box',
          }}
        >
          <SolarIcon name="search" weight="LineDuotone" size={16} color={LAWAIH_TOKENS.textSubdued} />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search posters"
            aria-label="Search Social Corner posters"
            style={{
              flex: 1,
              minWidth: 0,
              height: '100%',
              border: 'none',
              outline: 'none',
              background: 'transparent',
              color: LAWAIH_TOKENS.textPrimary,
              fontSize: 13,
            }}
          />
          {searchQuery ? (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="sc-icon-btn"
              style={{ width: 22, height: 22, color: LAWAIH_TOKENS.textSubdued }}
            >
              <SolarIcon name="close" size={14} color="currentColor" />
            </button>
          ) : null}
        </div>
      </header>

      {/* Borderless Group Tabs */}
      <nav aria-label="Poster category groups" style={{ marginBottom: 24 }}>
        <div className="sc-scroll-row" role="tablist">
          {visibleGroups.map((group) => {
            const active = selectedGroup === group;
            return (
              <button
                key={group}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setSelectedGroup(group);
                  setSelectedCategory('all');
                }}
                style={{
                  flexShrink: 0,
                  height: 34,
                  padding: '0 14px',
                  borderRadius: 999,
                  border: 'none',
                  backgroundColor: active ? LAWAIH_TOKENS.accentPrimary : LAWAIH_TOKENS.bgSurface,
                  color: active ? LAWAIH_TOKENS.accentOnPrimary : LAWAIH_TOKENS.textSecondary,
                  fontSize: 13,
                  fontWeight: active ? 600 : 500,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                  transition: 'background-color 140ms ease, color 140ms ease',
                }}
              >
                {group}
              </button>
            );
          })}
        </div>

        {/* Subcategory Chips */}
        {visibleChildCategories.length > 0 ? (
          <div className="sc-scroll-row" style={{ marginTop: 10 }} aria-label={`${selectedGroup} categories`}>
            <button
              type="button"
              onClick={() => setSelectedCategory('all')}
              style={{
                flexShrink: 0,
                height: 28,
                padding: '0 12px',
                borderRadius: 999,
                border: 'none',
                backgroundColor: selectedCategory === 'all' ? LAWAIH_TOKENS.bgCharcoal : 'transparent',
                color: selectedCategory === 'all' ? LAWAIH_TOKENS.textPrimary : LAWAIH_TOKENS.textSubdued,
                fontSize: 12.5,
                fontWeight: selectedCategory === 'all' ? 600 : 500,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              All
            </button>
            {visibleChildCategories.map((cat) => {
              const active = selectedCategory === cat.id || selectedCategory === cat.slug;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategory(cat.id)}
                  style={{
                    flexShrink: 0,
                    height: 28,
                    padding: '0 12px',
                    borderRadius: 999,
                    border: 'none',
                    backgroundColor: active ? LAWAIH_TOKENS.bgCharcoal : 'transparent',
                    color: active ? LAWAIH_TOKENS.textPrimary : LAWAIH_TOKENS.textSubdued,
                    fontSize: 12.5,
                    fontWeight: active ? 600 : 500,
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {cat.name}
                </button>
              );
            })}
          </div>
        ) : null}
      </nav>

      {/* Gallery */}
      {error ? (
        <div style={{ padding: '56px 16px', textAlign: 'center' }}>
          <p style={{ margin: '0 0 12px', color: LAWAIH_TOKENS.textSecondary, fontSize: 14 }}>{error}</p>
          <button
            type="button"
            onClick={() => void fetchPosts()}
            style={{
              height: 36,
              padding: '0 18px',
              borderRadius: 999,
              border: 'none',
              backgroundColor: LAWAIH_TOKENS.accentPrimary,
              color: LAWAIH_TOKENS.accentOnPrimary,
              fontSize: 13,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Retry
          </button>
        </div>
      ) : loading ? (
        <div className="sc-grid">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ aspectRatio: '3 / 4', borderRadius: 10, backgroundColor: LAWAIH_TOKENS.bgSurface }} />
              <div style={{ height: 12, width: '62%', borderRadius: 6, backgroundColor: LAWAIH_TOKENS.bgSurface }} />
            </div>
          ))}
        </div>
      ) : displayedPosts.length === 0 ? (
        <div style={{ padding: '64px 16px', textAlign: 'center', color: LAWAIH_TOKENS.textSubdued, fontSize: 14 }}>
          {selectedGroup === 'Saved' ? 'No saved posters yet' : 'No matching posters'}
        </div>
      ) : (
        <>
          <div className="sc-grid">
            {visiblePosts.map((post, idx) => (
            <article
              key={post.id}
              className="sc-poster-card"
              style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}
            >
              <button
                type="button"
                aria-label={`View ${post.title}`}
                onClick={() => setActiveIndex(idx)}
                style={{
                  display: 'block',
                  width: '100%',
                  aspectRatio: '3 / 4',
                  padding: 0,
                  border: 'none',
                  borderRadius: 10,
                  overflow: 'hidden',
                  backgroundColor: LAWAIH_TOKENS.bgSurface,
                  cursor: 'pointer',
                }}
              >
                <div className="sc-poster-img-wrap" style={{ width: '100%', height: '100%' }}>
                  <img
                    src={toDisplayImageUri(resolveMediaUrl(post.image_url), { width: 420, quality: 75 }) || resolveMediaUrl(post.image_url)}
                    alt={post.title}
                    loading="lazy"
                    decoding="async"
                    style={{
                      width: '100%',
                      height: '100%',
                      objectFit: 'cover',
                      display: 'block',
                    }}
                  />
                </div>
              </button>

              <div
                title={post.title}
                style={{
                  ...ONE_LINE_STYLE,
                  marginTop: 10,
                  fontSize: 13.5,
                  fontWeight: 500,
                  color: LAWAIH_TOKENS.textPrimary,
                  lineHeight: 1.3,
                }}
              >
                {formatMinimalTitle(post.title, null, 34)}
              </div>

              {renderActionBar(post, 19)}
            </article>
            ))}
          </div>
          {remainingCount > 0 ? (
            <div style={{ display: 'flex', justifyContent: 'center', marginTop: 28 }}>
              <button
                type="button"
                onClick={() => setVisibleCount((prev) => prev + batchSize)}
                style={{
                  minHeight: 42,
                  padding: '0 24px',
                  borderRadius: 999,
                  border: 'none',
                  backgroundColor: LAWAIH_TOKENS.bgSurface,
                  color: LAWAIH_TOKENS.textPrimary,
                  fontSize: 13.5,
                  fontWeight: 600,
                  cursor: 'pointer',
                  transition: 'background-color 140ms ease',
                }}
              >
                Show more ({Math.min(remainingCount, batchSize)})
              </button>
            </div>
          ) : null}
        </>
      )}

      {/* Lightbox */}
      {activePost ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={activePost.title}
          onClick={() => setActiveIndex(null)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9998,
            backgroundColor: 'rgba(0, 0, 0, 0.88)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
            boxSizing: 'border-box',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              position: 'relative',
              width: '100%',
              maxWidth: 460,
              display: 'flex',
              flexDirection: 'column',
              backgroundColor: LAWAIH_TOKENS.bgElevated,
              borderRadius: 16,
              padding: 14,
              boxSizing: 'border-box',
              maxHeight: '94vh',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10, gap: 10 }}>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div
                  title={activePost.title}
                  style={{
                    ...ONE_LINE_STYLE,
                    fontSize: 14.5,
                    fontWeight: 600,
                    color: LAWAIH_TOKENS.textPrimary,
                  }}
                >
                  {formatMinimalTitle(activePost.title, null, 38)}
                </div>
                <div
                  style={{
                    ...ONE_LINE_STYLE,
                    fontSize: 12,
                    color: LAWAIH_TOKENS.textSubdued,
                    marginTop: 1,
                  }}
                >
                  {activePost.category_name}
                </div>
              </div>
              <button
                type="button"
                className="sc-icon-btn"
                aria-label="Close"
                onClick={() => setActiveIndex(null)}
                style={{ color: LAWAIH_TOKENS.textSecondary, flexShrink: 0 }}
              >
                <SolarIcon name="close" size={20} color="currentColor" />
              </button>
            </div>

            <div
              style={{
                position: 'relative',
                width: '100%',
                borderRadius: 10,
                overflow: 'hidden',
                backgroundColor: '#000000',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                maxHeight: '72vh',
              }}
            >
              <img
                src={toDisplayImageUri(resolveMediaUrl(activePost.image_url), { width: 960, quality: 82 }) || resolveMediaUrl(activePost.image_url)}
                alt={activePost.title}
                style={{
                  width: '100%',
                  maxHeight: '72vh',
                  objectFit: 'contain',
                  display: 'block',
                }}
              />
              {displayedPosts.length > 1 ? (
                <>
                  <button
                    type="button"
                    aria-label="Previous"
                    onClick={() =>
                      setActiveIndex((prev) =>
                        prev === null ? null : (prev - 1 + displayedPosts.length) % displayedPosts.length
                      )
                    }
                    style={{
                      position: 'absolute',
                      left: 8,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      width: 34,
                      height: 34,
                      borderRadius: 999,
                      border: 'none',
                      backgroundColor: 'rgba(0,0,0,0.52)',
                      color: '#FFFFFF',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <SolarIcon name="chevron-left" size={18} color="#FFFFFF" />
                  </button>
                  <button
                    type="button"
                    aria-label="Next"
                    onClick={() =>
                      setActiveIndex((prev) => (prev === null ? null : (prev + 1) % displayedPosts.length))
                    }
                    style={{
                      position: 'absolute',
                      right: 8,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      width: 34,
                      height: 34,
                      borderRadius: 999,
                      border: 'none',
                      backgroundColor: 'rgba(0,0,0,0.52)',
                      color: '#FFFFFF',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <SolarIcon name="chevron-right" size={18} color="#FFFFFF" />
                  </button>
                </>
              ) : null}
            </div>

            {renderActionBar(activePost, 21)}
          </div>
        </div>
      ) : null}

      {/* Direct Share Sheet — Exact requested order: WhatsApp Status, WhatsApp, Instagram, TikTok, Facebook Post, X */}
      {sharePost ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Share poster"
          onClick={() => setSharePost(null)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 10000,
            backgroundColor: 'rgba(0, 0, 0, 0.56)',
            backdropFilter: 'blur(6px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: 320,
              backgroundColor: LAWAIH_TOKENS.bgElevated,
              borderRadius: 16,
              padding: 10,
              boxShadow: LAWAIH_TOKENS.shadowLg,
              display: 'flex',
              flexDirection: 'column',
              gap: 2,
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '6px 10px 8px',
              }}
            >
              <span style={{ fontSize: 13.5, fontWeight: 600, color: LAWAIH_TOKENS.textPrimary }}>Share</span>
              <button
                type="button"
                className="sc-icon-btn"
                aria-label="Close share sheet"
                onClick={() => setSharePost(null)}
                style={{ width: 26, height: 26, color: LAWAIH_TOKENS.textSubdued }}
              >
                <SolarIcon name="close" size={16} color="currentColor" />
              </button>
            </div>

            {SHARE_PLATFORMS.map((p) => (
              <button
                key={p.id}
                type="button"
                className="sc-share-row"
                onClick={() => void handlePlatformShare(sharePost, p.id)}
                style={{
                  width: '100%',
                  height: 42,
                  padding: '0 12px',
                  border: 'none',
                  borderRadius: 10,
                  backgroundColor: 'transparent',
                  color: LAWAIH_TOKENS.textPrimary,
                  fontSize: 13.5,
                  fontWeight: 500,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  cursor: 'pointer',
                  textAlign: 'left',
                  transition: 'background-color 120ms ease',
                }}
              >
                <ShareGlyph id={p.id} size={18} />
                <span>{p.label}</span>
              </button>
            ))}

            <button
              type="button"
              className="sc-share-row"
              onClick={() => void handlePlatformShare(sharePost, 'copy')}
              style={{
                width: '100%',
                height: 40,
                padding: '0 12px',
                marginTop: 4,
                border: 'none',
                borderRadius: 10,
                backgroundColor: 'transparent',
                color: LAWAIH_TOKENS.textSecondary,
                fontSize: 13,
                fontWeight: 500,
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                cursor: 'pointer',
                textAlign: 'left',
                transition: 'background-color 120ms ease',
              }}
            >
              <ShareGlyph id="copy" size={17} />
              <span>Copy link</span>
            </button>
          </div>
        </div>
      ) : null}

      {/* Minimal Toast */}
      {toast ? (
        <div
          role="status"
          aria-live="polite"
          style={{
            position: 'fixed',
            left: '50%',
            bottom: 92,
            transform: 'translateX(-50%)',
            zIndex: 10001,
            padding: '8px 16px',
            borderRadius: 999,
            backgroundColor: LAWAIH_TOKENS.accentPrimary,
            color: LAWAIH_TOKENS.accentOnPrimary,
            fontSize: 12.5,
            fontWeight: 500,
            boxShadow: LAWAIH_TOKENS.shadowMd,
            pointerEvents: 'none',
            whiteSpace: 'nowrap',
          }}
        >
          {toast}
        </div>
      ) : null}
    </div>
  );
};
