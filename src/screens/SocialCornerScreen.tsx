import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, ScrollView, Text, View } from 'react-native';
import { DecorativeIonicons as Ionicons } from '../components/DecorativeIonicons';
import { getApiOrigin } from '../platform/detect';
import {
  OFFICIAL_DEFAULT_AVATAR,
  OFFICIAL_PROFILE_HANDLE,
  OFFICIAL_PROFILE_NAME,
  OfficialProfileHeader,
  SOCIAL_MONO,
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

const DEFAULT_GROUPS = [
  'Daily & Knowledge',
  'Festivals & Months',
  'Sacred Nights & Days',
  'Gatherings & Mehfils',
];

function resolveMediaUrl(rawUrl: string): string {
  if (!rawUrl) return '';
  if (/^https?:\/\//i.test(rawUrl)) return rawUrl;
  const origin = getApiOrigin();
  return `${origin}${rawUrl.startsWith('/') ? rawUrl : `/${rawUrl}`}`;
}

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
  const [total, setTotal] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [shareMenuOpen, setShareMenuOpen] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<'download' | 'share' | null>(null);

  const feedbackTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showNotice = useCallback((msg: string) => {
    setFeedback(msg);
    if (feedbackTimer.current) clearTimeout(feedbackTimer.current);
    feedbackTimer.current = setTimeout(() => setFeedback(null), 2600);
  }, []);

  useEffect(() => {
    return () => {
      if (feedbackTimer.current) clearTimeout(feedbackTimer.current);
    };
  }, []);

  // Debounce search input for instant, low-churn filtering
  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedQuery(searchQuery.trim());
    }, 180);
    return () => clearTimeout(t);
  }, [searchQuery]);

  // Fetch taxonomy & Official Tafarrus profile once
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
      .catch(() => {
        // Keep defaults gracefully
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Fetch posters whenever group, category, or search changes
  const fetchPosts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const origin = getApiOrigin();
      const params = new URLSearchParams();
      if (selectedGroup && selectedGroup !== 'All') params.set('group', selectedGroup);
      if (selectedCategory && selectedCategory !== 'all') params.set('category', selectedCategory);
      if (debouncedQuery) params.set('q', debouncedQuery);
      params.set('limit', '60');
      const res = await fetch(`${origin}/api/social/posts?${params.toString()}`);
      if (!res.ok) throw new Error(`Failed to load posters (${res.status})`);
      const data = await res.json();
      setPosts(Array.isArray(data.posts) ? data.posts : []);
      setTotal(typeof data.total === 'number' ? data.total : 0);
    } catch {
      setError('Unable to load Social Corner posters right now.');
    } finally {
      setLoading(false);
    }
  }, [selectedGroup, selectedCategory, debouncedQuery]);

  useEffect(() => {
    fetchPosts();
  }, [fetchPosts]);

  // Categories belonging to the selected group (revealed when a group tab is active)
  const visibleChildCategories = useMemo(() => {
    if (selectedGroup === 'All') return [];
    return categories.filter((c) => c.group_name === selectedGroup);
  }, [categories, selectedGroup]);

  const activePost = activeIndex !== null && activeIndex >= 0 && activeIndex < posts.length
    ? posts[activeIndex]
    : null;

  // Keyboard navigation inside lightbox (Esc / ArrowLeft / ArrowRight)
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined' || activeIndex === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShareMenuOpen(false);
        setActiveIndex(null);
      } else if (e.key === 'ArrowRight') {
        setShareMenuOpen(false);
        setActiveIndex((prev) => (prev === null ? null : (prev + 1) % Math.max(1, posts.length)));
      } else if (e.key === 'ArrowLeft') {
        setShareMenuOpen(false);
        setActiveIndex((prev) =>
          prev === null ? null : (prev - 1 + Math.max(1, posts.length)) % Math.max(1, posts.length)
        );
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeIndex, posts.length]);

  const recordCounter = useCallback(async (postId: string, action: 'download' | 'share') => {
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
                  downloads_count: data.post.downloads_count,
                  shares_count: data.post.shares_count,
                }
              : p
          )
        );
      }
    } catch {
      // Counter failure should never block user download or share
    }
  }, []);

  const triggerDownload = useCallback(
    async (post: SocialPost) => {
      if (Platform.OS !== 'web' || typeof window === 'undefined') return;
      setBusyAction('download');
      const origin = getApiOrigin();
      const fileUrl = `${origin}/api/social/posts/${encodeURIComponent(post.id)}/file`;
      try {
        const a = document.createElement('a');
        a.href = fileUrl;
        a.download = `${post.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'tafarrus-poster'}.jpg`;
        a.rel = 'noopener';
        document.body.appendChild(a);
        a.click();
        a.remove();
        await recordCounter(post.id, 'download');
        showNotice('Download started');
      } finally {
        setBusyAction(null);
      }
    },
    [recordCounter, showNotice]
  );

  const sharePosterUrl = useCallback((post: SocialPost) => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      return `${window.location.origin}/social-corner?poster=${encodeURIComponent(post.id)}`;
    }
    return `https://taffarus.com/social-corner?poster=${encodeURIComponent(post.id)}`;
  }, []);

  const handleNativeShare = useCallback(
    async (post: SocialPost) => {
      if (Platform.OS !== 'web' || typeof navigator === 'undefined') return;
      const shareUrl = sharePosterUrl(post);
      const text = `${post.title} — ${post.category_name} · Official Tafarrus`;

      if (typeof navigator.share === 'function') {
        setBusyAction('share');
        try {
          let sharedWithFile = false;
          if (typeof navigator.canShare === 'function') {
            try {
              const imgRes = await fetch(resolveMediaUrl(post.image_url));
              if (imgRes.ok) {
                const blob = await imgRes.blob();
                const ext = (blob.type.split('/')[1] || 'jpg').replace('jpeg', 'jpg');
                const file = new File(
                  [blob],
                  `${post.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'tafarrus-poster'}.${ext}`,
                  { type: blob.type || 'image/jpeg' }
                );
                if (navigator.canShare({ files: [file] })) {
                  await navigator.share({ title: post.title, text, files: [file] });
                  sharedWithFile = true;
                }
              }
            } catch {
              // Fallback to link share or menu
            }
          }
          if (!sharedWithFile) {
            await navigator.share({ title: post.title, text, url: shareUrl });
          }
          await recordCounter(post.id, 'share');
          showNotice('Shared');
          setShareMenuOpen(false);
          return;
        } catch (err: unknown) {
          const name = err instanceof Error ? err.name : '';
          if (name === 'AbortError') return;
          // Fall through to explicit fallback menu
        } finally {
          setBusyAction(null);
        }
      }
      setShareMenuOpen((prev) => !prev);
    },
    [recordCounter, sharePosterUrl, showNotice]
  );

  const handleCopyLink = useCallback(
    async (post: SocialPost) => {
      if (Platform.OS !== 'web' || typeof navigator === 'undefined') return;
      try {
        await navigator.clipboard.writeText(sharePosterUrl(post));
        await recordCounter(post.id, 'share');
        showNotice('Link copied');
        setShareMenuOpen(false);
      } catch {
        showNotice('Could not copy link');
      }
    },
    [recordCounter, sharePosterUrl, showNotice]
  );

  const handleWhatsAppShare = useCallback(
    async (post: SocialPost) => {
      if (Platform.OS !== 'web' || typeof window === 'undefined') return;
      const msg = `${post.title} — ${post.category_name}\n${sharePosterUrl(post)}`;
      window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
      await recordCounter(post.id, 'share');
      setShareMenuOpen(false);
    },
    [recordCounter, sharePosterUrl]
  );

  // Open deep-linked poster (?poster=id) if present
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined' || !posts.length) return;
    const pid = new URLSearchParams(window.location.search).get('poster');
    if (pid) {
      const idx = posts.findIndex((p) => p.id === pid);
      if (idx >= 0) setActiveIndex(idx);
    }
  }, [posts]);

  if (Platform.OS !== 'web') {
    return (
      <ScrollView style={{ flex: 1, backgroundColor: SOCIAL_MONO.bg }} contentContainerStyle={{ padding: 20 }}>
        <OfficialProfileHeader
          name={officialProfile.display_name}
          handle={officialProfile.handle}
          avatarUrl={officialProfile.avatar_url}
          isOfficial={officialProfile.is_official}
          subtitle="Social Corner"
        />
        <Text style={{ color: SOCIAL_MONO.textMuted, marginTop: 12, fontSize: 14 }}>
          Curated Islamic posters for daily sharing are available on the web gallery.
        </Text>
      </ScrollView>
    );
  }

  return (
    <div
      style={{
        minHeight: '100%',
        backgroundColor: SOCIAL_MONO.bg,
        color: SOCIAL_MONO.text,
        padding: '28px clamp(16px, 3vw, 40px) 120px',
        boxSizing: 'border-box',
      }}
    >
      <style>{`
        .sc-scroll-row {
          display: flex;
          gap: 8px;
          overflow-x: auto;
          scrollbar-width: none;
          -ms-overflow-style: none;
          padding-bottom: 2px;
        }
        .sc-scroll-row::-webkit-scrollbar { display: none; }
        .sc-grid {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
          gap: 16px;
        }
        @media (max-width: 600px) {
          .sc-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 12px;
          }
        }
        .sc-card:hover {
          border-color: #404040 !important;
        }
        .sc-card:focus-visible {
          outline: 2px solid #F5F5F5;
          outline-offset: 2px;
        }
      `}</style>

      {/* Header */}
      <header
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 16,
          paddingBottom: 20,
          borderBottom: `1px solid ${SOCIAL_MONO.border}`,
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 }}>
          <OfficialProfileHeader
            name={officialProfile.display_name || OFFICIAL_PROFILE_NAME}
            handle={officialProfile.handle || OFFICIAL_PROFILE_HANDLE}
            avatarUrl={officialProfile.avatar_url || OFFICIAL_DEFAULT_AVATAR}
            isOfficial={Boolean(officialProfile.is_official)}
            avatarSize={40}
            subtitle="Curated read & share gallery"
          />
          <div>
            <h1
              style={{
                margin: 0,
                fontSize: 'clamp(22px, 3vw, 30px)',
                fontWeight: 600,
                letterSpacing: '-0.02em',
                color: SOCIAL_MONO.text,
              }}
            >
              Social Corner
            </h1>
            <p
              style={{
                margin: '4px 0 0',
                fontSize: 13,
                color: SOCIAL_MONO.textMuted,
              }}
            >
              Download and share official Islamic posters for Status, Stories, and community feeds.
            </p>
          </div>
        </div>

        {/* Instant Search Input */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            width: '100%',
            maxWidth: 340,
            height: 40,
            padding: '0 12px',
            backgroundColor: SOCIAL_MONO.surface,
            border: `1px solid ${SOCIAL_MONO.border}`,
            borderRadius: 8,
            boxSizing: 'border-box',
          }}
        >
          <Ionicons name="search" size={16} color={SOCIAL_MONO.textSubtle} aria-hidden={true} />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search title, Ramzan, Choti Eid, Jumma..."
            aria-label="Search Social Corner posters"
            style={{
              flex: 1,
              minWidth: 0,
              height: '100%',
              border: 'none',
              outline: 'none',
              background: 'transparent',
              color: SOCIAL_MONO.text,
              fontSize: 13,
            }}
          />
          {searchQuery ? (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              style={{
                background: 'transparent',
                border: 'none',
                color: SOCIAL_MONO.textSubtle,
                cursor: 'pointer',
                padding: 2,
                display: 'flex',
              }}
            >
              <Ionicons name="close" size={15} color={SOCIAL_MONO.textSubtle} />
            </button>
          ) : null}
        </div>
      </header>

      {/* Top-level Group Filter Tabs */}
      <nav aria-label="Poster category groups" style={{ marginTop: 18 }}>
        <div className="sc-scroll-row" role="tablist">
          {['All', ...groups].map((group) => {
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
                  height: 36,
                  padding: '0 14px',
                  borderRadius: 6,
                  border: `1px solid ${active ? SOCIAL_MONO.text : SOCIAL_MONO.border}`,
                  backgroundColor: active ? SOCIAL_MONO.text : SOCIAL_MONO.surface,
                  color: active ? SOCIAL_MONO.bg : SOCIAL_MONO.textMuted,
                  fontSize: 13,
                  fontWeight: active ? 600 : 500,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                }}
              >
                {group}
              </button>
            );
          })}
        </div>

        {/* Child Category Pills (shown when a specific group is selected) */}
        {visibleChildCategories.length > 0 ? (
          <div className="sc-scroll-row" style={{ marginTop: 10 }} aria-label={`${selectedGroup} categories`}>
            <button
              type="button"
              onClick={() => setSelectedCategory('all')}
              style={{
                flexShrink: 0,
                height: 30,
                padding: '0 11px',
                borderRadius: 999,
                border: `1px solid ${selectedCategory === 'all' ? SOCIAL_MONO.text : SOCIAL_MONO.border}`,
                backgroundColor: selectedCategory === 'all' ? SOCIAL_MONO.surfaceElevated : 'transparent',
                color: selectedCategory === 'all' ? SOCIAL_MONO.text : SOCIAL_MONO.textMuted,
                fontSize: 12,
                fontWeight: selectedCategory === 'all' ? 600 : 400,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              All {selectedGroup}
            </button>
            {visibleChildCategories.map((cat) => {
              const active = selectedCategory === cat.id || selectedCategory === cat.slug;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategory(cat.id)}
                  title={cat.aliases ? `Also searched as: ${cat.aliases}` : cat.name}
                  style={{
                    flexShrink: 0,
                    height: 30,
                    padding: '0 11px',
                    borderRadius: 999,
                    border: `1px solid ${active ? SOCIAL_MONO.text : SOCIAL_MONO.border}`,
                    backgroundColor: active ? SOCIAL_MONO.surfaceElevated : 'transparent',
                    color: active ? SOCIAL_MONO.text : SOCIAL_MONO.textMuted,
                    fontSize: 12,
                    fontWeight: active ? 600 : 400,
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

      {/* Result Count Bar */}
      <div
        style={{
          marginTop: 18,
          marginBottom: 14,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          fontSize: 12,
          color: SOCIAL_MONO.textSubtle,
        }}
      >
        <span>
          {loading ? 'Loading posters...' : `${total} poster${total === 1 ? '' : 's'}`}
          {selectedGroup !== 'All' ? ` in ${selectedGroup}` : ''}
        </span>
        {selectedGroup !== 'All' || selectedCategory !== 'all' || searchQuery ? (
          <button
            type="button"
            onClick={() => {
              setSelectedGroup('All');
              setSelectedCategory('all');
              setSearchQuery('');
            }}
            style={{
              background: 'transparent',
              border: 'none',
              color: SOCIAL_MONO.textMuted,
              fontSize: 12,
              cursor: 'pointer',
              textDecoration: 'underline',
              padding: 0,
            }}
          >
            Reset filters
          </button>
        ) : null}
      </div>

      {/* Main Gallery Grid */}
      {error ? (
        <div
          style={{
            padding: '48px 24px',
            border: `1px solid ${SOCIAL_MONO.border}`,
            backgroundColor: SOCIAL_MONO.surface,
            borderRadius: 10,
            textAlign: 'center',
          }}
        >
          <p style={{ margin: '0 0 12px', color: SOCIAL_MONO.textMuted, fontSize: 14 }}>{error}</p>
          <button
            type="button"
            onClick={fetchPosts}
            style={{
              height: 36,
              padding: '0 16px',
              borderRadius: 6,
              border: `1px solid ${SOCIAL_MONO.borderStrong}`,
              backgroundColor: SOCIAL_MONO.surfaceElevated,
              color: SOCIAL_MONO.text,
              fontSize: 13,
              cursor: 'pointer',
            }}
          >
            Retry
          </button>
        </div>
      ) : loading ? (
        <div className="sc-grid">
          {Array.from({ length: 8 }).map((_, i) => (
            <div
              key={i}
              style={{
                borderRadius: 8,
                border: `1px solid ${SOCIAL_MONO.border}`,
                backgroundColor: SOCIAL_MONO.surface,
                overflow: 'hidden',
              }}
            >
              <div style={{ aspectRatio: '4 / 5', backgroundColor: '#111111' }} />
              <div style={{ padding: 12 }}>
                <div style={{ height: 12, width: '68%', backgroundColor: '#1F1F1F', borderRadius: 4 }} />
                <div style={{ height: 10, width: '40%', backgroundColor: '#1A1A1A', borderRadius: 4, marginTop: 8 }} />
              </div>
            </div>
          ))}
        </div>
      ) : posts.length === 0 ? (
        <div
          style={{
            padding: '64px 24px',
            border: `1px solid ${SOCIAL_MONO.border}`,
            backgroundColor: SOCIAL_MONO.surface,
            borderRadius: 10,
            textAlign: 'center',
          }}
        >
          <Ionicons name="images-outline" size={32} color={SOCIAL_MONO.textSubtle} aria-hidden={true} />
          <p style={{ margin: '12px 0 4px', color: SOCIAL_MONO.text, fontSize: 15, fontWeight: 600 }}>
            {debouncedQuery || selectedCategory !== 'all' || selectedGroup !== 'All'
              ? 'No matching posters'
              : 'New posters are published here regularly'}
          </p>
          <p style={{ margin: 0, color: SOCIAL_MONO.textMuted, fontSize: 13 }}>
            {debouncedQuery || selectedCategory !== 'all' || selectedGroup !== 'All'
              ? 'Try another keyword such as Jumma, Ramzan, Choti Eid, or Ahadeeth.'
              : 'Check back soon for official Tafarrus posters ready to download and share.'}
          </p>
        </div>
      ) : (
        <div className="sc-grid">
          {posts.map((post, idx) => (
            <article
              key={post.id}
              className="sc-card"
              role="button"
              tabIndex={0}
              onClick={() => {
                setShareMenuOpen(false);
                setActiveIndex(idx);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setShareMenuOpen(false);
                  setActiveIndex(idx);
                }
              }}
              style={{
                display: 'flex',
                flexDirection: 'column',
                backgroundColor: SOCIAL_MONO.surface,
                border: `1px solid ${SOCIAL_MONO.border}`,
                borderRadius: 8,
                overflow: 'hidden',
                cursor: 'pointer',
                transition: 'border-color 120ms ease',
              }}
            >
              {/* Uncropped media frame safe for 9:16 and 1:1 posters */}
              <div
                style={{
                  width: '100%',
                  aspectRatio: '4 / 5',
                  backgroundColor: '#050505',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  overflow: 'hidden',
                  borderBottom: `1px solid ${SOCIAL_MONO.border}`,
                }}
              >
                <img
                  src={resolveMediaUrl(post.image_url)}
                  alt={post.title}
                  loading="lazy"
                  style={{
                    width: '100%',
                    height: '100%',
                    objectFit: 'contain',
                    display: 'block',
                  }}
                />
              </div>

              <div style={{ padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ fontSize: 13, fontWeight: 600, color: SOCIAL_MONO.text, lineHeight: 1.35 }}>
                  {post.title}
                </div>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    fontSize: 11,
                    color: SOCIAL_MONO.textMuted,
                  }}
                >
                  <span
                    style={{
                      border: `1px solid ${SOCIAL_MONO.border}`,
                      borderRadius: 4,
                      padding: '2px 6px',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      maxWidth: '68%',
                    }}
                  >
                    {post.category_name}
                  </span>
                  <span style={{ whiteSpace: 'nowrap', color: SOCIAL_MONO.textSubtle }}>
                    {post.downloads_count} dl
                  </span>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Full-Screen Lightbox */}
      {activePost ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={activePost.title}
          onClick={() => {
            setShareMenuOpen(false);
            setActiveIndex(null);
          }}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9999,
            backgroundColor: 'rgba(10, 10, 10, 0.96)',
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
              width: '100%',
              maxWidth: 960,
              maxHeight: '92vh',
              backgroundColor: SOCIAL_MONO.surface,
              border: `1px solid ${SOCIAL_MONO.border}`,
              borderRadius: 10,
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'row',
              flexWrap: 'wrap',
            }}
          >
            {/* Left / Main Poster Stage */}
            <div
              style={{
                flex: '1 1 420px',
                minWidth: 0,
                backgroundColor: '#050505',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                position: 'relative',
                minHeight: 320,
                maxHeight: '82vh',
              }}
            >
              <img
                src={resolveMediaUrl(activePost.image_url)}
                alt={activePost.title}
                style={{
                  maxWidth: '100%',
                  maxHeight: '82vh',
                  width: 'auto',
                  height: 'auto',
                  objectFit: 'contain',
                  display: 'block',
                }}
              />
              {posts.length > 1 ? (
                <>
                  <button
                    type="button"
                    aria-label="Previous poster"
                    onClick={() => {
                      setShareMenuOpen(false);
                      setActiveIndex((prev) =>
                        prev === null ? null : (prev - 1 + posts.length) % posts.length
                      );
                    }}
                    style={{
                      position: 'absolute',
                      left: 12,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      width: 36,
                      height: 36,
                      borderRadius: 999,
                      border: `1px solid ${SOCIAL_MONO.border}`,
                      backgroundColor: '#0A0A0A',
                      color: SOCIAL_MONO.text,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Ionicons name="chevron-back" size={18} color={SOCIAL_MONO.text} />
                  </button>
                  <button
                    type="button"
                    aria-label="Next poster"
                    onClick={() => {
                      setShareMenuOpen(false);
                      setActiveIndex((prev) => (prev === null ? null : (prev + 1) % posts.length));
                    }}
                    style={{
                      position: 'absolute',
                      right: 12,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      width: 36,
                      height: 36,
                      borderRadius: 999,
                      border: `1px solid ${SOCIAL_MONO.border}`,
                      backgroundColor: '#0A0A0A',
                      color: SOCIAL_MONO.text,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Ionicons name="chevron-forward" size={18} color={SOCIAL_MONO.text} />
                  </button>
                </>
              ) : null}
            </div>

            {/* Right Metadata & Action Rail */}
            <div
              style={{
                flex: '0 0 300px',
                maxWidth: '100%',
                borderInlineStart: `1px solid ${SOCIAL_MONO.border}`,
                padding: 20,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: 20,
                boxSizing: 'border-box',
              }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                  <OfficialProfileHeader
                    name={activePost.author_name || OFFICIAL_PROFILE_NAME}
                    handle={officialProfile.handle || OFFICIAL_PROFILE_HANDLE}
                    avatarUrl={activePost.author_avatar_url || OFFICIAL_DEFAULT_AVATAR}
                    isOfficial={activePost.author_is_official !== false}
                    avatarSize={34}
                    ringOffsetColor={SOCIAL_MONO.surface}
                  />
                  <button
                    type="button"
                    aria-label="Close lightbox"
                    onClick={() => {
                      setShareMenuOpen(false);
                      setActiveIndex(null);
                    }}
                    style={{
                      width: 32,
                      height: 32,
                      borderRadius: 6,
                      border: `1px solid ${SOCIAL_MONO.border}`,
                      backgroundColor: SOCIAL_MONO.bg,
                      color: SOCIAL_MONO.textMuted,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    <Ionicons name="close" size={18} color={SOCIAL_MONO.text} />
                  </button>
                </div>

                <div style={{ borderTop: `1px solid ${SOCIAL_MONO.border}`, paddingTop: 14 }}>
                  <h2 style={{ margin: 0, fontSize: 18, fontWeight: 600, color: SOCIAL_MONO.text, lineHeight: 1.35 }}>
                    {activePost.title}
                  </h2>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
                    <span
                      style={{
                        fontSize: 11,
                        padding: '3px 8px',
                        borderRadius: 4,
                        border: `1px solid ${SOCIAL_MONO.border}`,
                        backgroundColor: SOCIAL_MONO.bg,
                        color: SOCIAL_MONO.textMuted,
                      }}
                    >
                      {activePost.group_name}
                    </span>
                    <span
                      style={{
                        fontSize: 11,
                        padding: '3px 8px',
                        borderRadius: 4,
                        border: `1px solid ${SOCIAL_MONO.borderStrong}`,
                        backgroundColor: SOCIAL_MONO.surfaceElevated,
                        color: SOCIAL_MONO.text,
                      }}
                    >
                      {activePost.category_name}
                    </span>
                  </div>
                </div>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1fr 1fr',
                    gap: 8,
                    paddingTop: 4,
                  }}
                >
                  <div
                    style={{
                      padding: 10,
                      borderRadius: 6,
                      border: `1px solid ${SOCIAL_MONO.border}`,
                      backgroundColor: SOCIAL_MONO.bg,
                    }}
                  >
                    <div style={{ fontSize: 11, color: SOCIAL_MONO.textSubtle }}>Downloads</div>
                    <div style={{ fontSize: 16, fontWeight: 600, color: SOCIAL_MONO.text, marginTop: 2 }}>
                      {activePost.downloads_count}
                    </div>
                  </div>
                  <div
                    style={{
                      padding: 10,
                      borderRadius: 6,
                      border: `1px solid ${SOCIAL_MONO.border}`,
                      backgroundColor: SOCIAL_MONO.bg,
                    }}
                  >
                    <div style={{ fontSize: 11, color: SOCIAL_MONO.textSubtle }}>Shares</div>
                    <div style={{ fontSize: 16, fontWeight: 600, color: SOCIAL_MONO.text, marginTop: 2 }}>
                      {activePost.shares_count}
                    </div>
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, position: 'relative' }}>
                <button
                  type="button"
                  disabled={busyAction === 'download'}
                  onClick={() => triggerDownload(activePost)}
                  style={{
                    width: '100%',
                    height: 40,
                    borderRadius: 6,
                    border: `1px solid ${SOCIAL_MONO.text}`,
                    backgroundColor: SOCIAL_MONO.text,
                    color: SOCIAL_MONO.bg,
                    fontSize: 13,
                    fontWeight: 600,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                  }}
                >
                  <Ionicons name="download-outline" size={16} color={SOCIAL_MONO.bg} />
                  <span>Download Poster</span>
                </button>

                <button
                  type="button"
                  disabled={busyAction === 'share'}
                  onClick={() => handleNativeShare(activePost)}
                  style={{
                    width: '100%',
                    height: 40,
                    borderRadius: 6,
                    border: `1px solid ${SOCIAL_MONO.borderStrong}`,
                    backgroundColor: SOCIAL_MONO.bg,
                    color: SOCIAL_MONO.text,
                    fontSize: 13,
                    fontWeight: 600,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                  }}
                >
                  <Ionicons name="share-social-outline" size={16} color={SOCIAL_MONO.text} />
                  <span>Share</span>
                </button>

                {/* Fallback Share Options */}
                {shareMenuOpen ? (
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      border: `1px solid ${SOCIAL_MONO.border}`,
                      borderRadius: 6,
                      backgroundColor: SOCIAL_MONO.bg,
                      overflow: 'hidden',
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => handleWhatsAppShare(activePost)}
                      style={shareMenuBtnStyle}
                    >
                      Share on WhatsApp
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCopyLink(activePost)}
                      style={{ ...shareMenuBtnStyle, borderTop: `1px solid ${SOCIAL_MONO.border}` }}
                    >
                      Copy Link
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        triggerDownload(activePost);
                        setShareMenuOpen(false);
                      }}
                      style={{ ...shareMenuBtnStyle, borderTop: `1px solid ${SOCIAL_MONO.border}` }}
                    >
                      Save for TikTok / Status
                    </button>
                  </div>
                ) : null}

                {feedback ? (
                  <div
                    role="status"
                    style={{
                      fontSize: 12,
                      color: SOCIAL_MONO.verifiedGreen,
                      textAlign: 'center',
                    }}
                  >
                    {feedback}
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
};

const shareMenuBtnStyle: React.CSSProperties = {
  width: '100%',
  height: 36,
  padding: '0 12px',
  border: 'none',
  backgroundColor: 'transparent',
  color: SOCIAL_MONO.text,
  fontSize: 12,
  fontWeight: 500,
  textAlign: 'start',
  cursor: 'pointer',
};
