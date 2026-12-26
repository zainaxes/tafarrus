import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Text, View } from 'react-native';
import { DecorativeIonicons as Ionicons } from '../components/DecorativeIonicons';
import { BLUE_TICK_TEXT, BlueTick, GreenTick, OfficialAvatar, SOCIAL_MONO } from '../components/OfficialProfileBadge';
import { NotFoundScreen } from './NotFoundScreen';
import { getApiOrigin } from '../platform/detect';
import { creatorSupabase } from '../services/creatorService';
import { supabase } from '../services/supabaseClient';
import { OpsControlPlaneConsole } from './ops/OpsControlPlaneConsole';
import { OpsActor, createOpsPreviewState, isLocalOpsPreviewRequested } from './ops/opsControlPlaneLogic';

const GROUP_OPTIONS = [
  'Daily & Knowledge',
  'Festivals & Months',
  'Sacred Nights & Days',
  'Gatherings & Mehfils',
];

type AdminTab = 'social' | 'categories' | 'users' | 'content' | 'system';

interface CategoryRow {
  id: string;
  group_name: string;
  name: string;
  slug: string;
  aliases: string;
  sort_order: number;
  post_count: number;
}

interface PostRow {
  id: string;
  title: string;
  category_id: string;
  image_url: string;
  r2_key?: string;
  downloads_count: number;
  shares_count: number;
  is_featured: boolean;
  is_unlisted: boolean;
  created_at: string;
  group_name: string;
  category_name: string;
  category_slug: string;
}

interface UserRow {
  id: string;
  profile_source?: 'account' | 'reciter' | 'author';
  display_name: string;
  email: string | null;
  handle: string | null;
  avatar_url: string | null;
  role: string;
  account_status: string;
  can_upload: boolean;
  is_official: boolean;
  is_verified: boolean;
  is_green_tick?: boolean;
  is_verified_sunni?: boolean;
  is_banned: boolean;
}

interface ContentRow {
  id: string;
  content_type: string;
  title: string;
  subtitle: string;
  thumb_url: string | null;
  is_featured: boolean;
  is_unlisted: boolean;
  is_quarantined: boolean;
  status: string;
  created_at: string;
}

interface SystemConfig {
  id: string;
  announcement_banner: string | null;
  seasonal_theme: string | null;
  maintenance_mode: boolean;
  signups_enabled: boolean;
  feature_flags: Record<string, unknown>;
  updated_at?: string;
}

interface OverviewMetrics {
  total_users: number;
  total_creators: number;
  total_posters: number;
  total_downloads: number;
  total_shares: number;
  total_categories: number;
  total_tracks: number;
  total_books: number;
  total_clips: number;
}

interface BulkUploadItem {
  localId: string;
  file: File;
  previewUrl: string;
  title: string;
  categoryId: string;
  status: 'queued' | 'uploading' | 'done' | 'error';
  error?: string;
}

interface SuperAdminScreenProps {
  onNavigate: (path: string) => void;
}

function titleFromFilename(name: string): string {
  return String(name || 'Poster')
    .replace(/\.[^.]+$/, '')
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function resolveMediaUrl(rawUrl: string | null | undefined): string {
  if (!rawUrl) return '';
  if (/^https?:\/\//i.test(rawUrl)) return rawUrl;
  return `${getApiOrigin()}${rawUrl.startsWith('/') ? rawUrl : `/${rawUrl}`}`;
}

async function getAdminSession(): Promise<{ token: string; email: string; actor: OpsActor } | null> {
  const candidates = [creatorSupabase, supabase];
  for (const client of candidates) {
    try {
      const { data } = await client.auth.getSession();
      const session = data?.session;
      const email = String(session?.user?.email || '').trim().toLowerCase();
      if (session?.access_token && email) {
        // Prefer unified Control Plane PEP verification
        try {
          const opsRes = await fetch(`${getApiOrigin()}/api/ops/verify`, {
            headers: { Authorization: 'Bearer ' + session.access_token },
          });
          if (opsRes.ok) {
            const opsData = await opsRes.json();
            if (opsData?.ok && opsData?.data?.actor) {
              return { token: session.access_token, email, actor: opsData.data.actor };
            }
          }
        } catch {
          // Fall back to legacy verify during rollout
        }
        const res = await fetch(`${getApiOrigin()}/api/admin/verify`, {
          headers: { Authorization: 'Bearer ' + session.access_token },
        });
        if (!res.ok) continue;
        const verified = await res.json();
        if (!verified?.ok || verified.role !== 'super_admin' || String(verified.email).toLowerCase() !== email) continue;
        return {
          token: session.access_token,
          email,
          actor: {
            id: session.user.id,
            email,
            display_name: session.user.user_metadata?.display_name || email,
            role: 'super_admin',
            roles: ['super_admin'],
            capabilities: ['*'],
          },
        };
      }
    } catch {
      // Try next auth client
    }
  }
  return null;
}

export const SuperAdminScreen: React.FC<SuperAdminScreenProps> = ({ onNavigate }) => {
  const [authState, setAuthState] = useState<'checking' | 'denied' | 'allowed'>('checking');
  const [adminToken, setAdminToken] = useState<string>('');
  const [adminEmail, setAdminEmail] = useState<string>('');
  const [opsActor, setOpsActor] = useState<OpsActor | null>(null);
  const [previewMode, setPreviewMode] = useState<boolean>(false);
  const [viewMode, setViewMode] = useState<'ops' | 'legacy_social'>('ops');

  const [tab, setTab] = useState<AdminTab>('social');
  const [toast, setToast] = useState<{ text: string; kind: 'ok' | 'err' } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const notify = useCallback((text: string, kind: 'ok' | 'err' = 'ok') => {
    setToast({ text, kind });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 3200);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    };
  }, []);

  // Let the Worker verify each session against its private allowlist.
  useEffect(() => {
    if (Platform.OS !== 'web') {
      setAuthState('denied');
      return;
    }
    let cancelled = false;
    (async () => {
      if (isLocalOpsPreviewRequested()) {
        if (cancelled) return;
        const preview = createOpsPreviewState();
        setOpsActor(preview.actor);
        setAdminEmail(preview.actor.email);
        setPreviewMode(true);
        if (typeof document !== 'undefined') document.title = 'Taffarus Operations Control Plane';
        setAuthState('allowed');
        return;
      }
      const sess = await getAdminSession();
      if (cancelled) return;
      if (!sess) {
        setAuthState('denied');
        return;
      }
      setAdminToken(sess.token);
      setAdminEmail(sess.email);
      setOpsActor(sess.actor);
      if (typeof document !== 'undefined') document.title = 'Taffarus Operations Control Plane';
      setAuthState('allowed');
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const adminFetch = useCallback(
    async (path: string, init: RequestInit = {}) => {
      const headers = new Headers(init.headers || {});
      if (adminToken) headers.set('Authorization', `Bearer ${adminToken}`);
      if (init.body && !(init.body instanceof FormData) && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
      }
      const res = await fetch(`${getApiOrigin()}${path}`, { ...init, headers });
      const data = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
      if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
      return data;
    },
    [adminToken]
  );

  // ---- Data States ----
  const [metrics, setMetrics] = useState<OverviewMetrics | null>(null);
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [posts, setPosts] = useState<PostRow[]>([]);
  const [postsFilter, setPostsFilter] = useState('');
  const [users, setUsers] = useState<UserRow[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [userSourceFilter, setUserSourceFilter] = useState<'all' | 'account' | 'reciter' | 'author'>('all');
  const [userRoleFilter, setUserRoleFilter] = useState('all');
  const [userStatusFilter, setUserStatusFilter] = useState('all');
  const [contentItems, setContentItems] = useState<ContentRow[]>([]);
  const [contentHasMore, setContentHasMore] = useState(false);
  const [contentLoadingMore, setContentLoadingMore] = useState(false);
  const [contentTypeFilter, setContentTypeFilter] = useState('all');
  const [contentSearch, setContentSearch] = useState('');
  const [system, setSystem] = useState<SystemConfig>({
    id: 'default',
    announcement_banner: '',
    seasonal_theme: '',
    maintenance_mode: false,
    signups_enabled: true,
    feature_flags: {},
  });
  const [flagsDraft, setFlagsDraft] = useState('{}');

  // ---- Global Search ----
  const globalSearchRef = useRef<HTMLInputElement | null>(null);
  const [globalQuery, setGlobalQuery] = useState('');
  const [globalResults, setGlobalResults] = useState<{
    users: UserRow[];
    posters: PostRow[];
    tracks: Array<{ id: string; title: string; media_type: string; creator_name: string }>;
    books: Array<{ id: string; title: string; author_name: string }>;
  } | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);

  // Keyboard shortcut `/` focuses global search, `Esc` closes dropdown
  useEffect(() => {
    if (Platform.OS !== 'web' || authState !== 'allowed') return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isField = target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
      if (e.key === '/' && !isField) {
        e.preventDefault();
        globalSearchRef.current?.focus();
      } else if (e.key === 'Escape') {
        setSearchOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [authState]);

  useEffect(() => {
    if (authState !== 'allowed') return;
    const q = globalQuery.trim();
    if (!q) {
      setGlobalResults(null);
      return;
    }
    const t = setTimeout(() => {
      adminFetch(`/api/admin/search?q=${encodeURIComponent(q)}`)
        .then((d) => {
          setGlobalResults(d.results);
          setSearchOpen(true);
        })
        .catch(() => {});
    }, 200);
    return () => clearTimeout(t);
  }, [authState, globalQuery, adminFetch]);

  // Grouped categories map for `<optgroup>`
  const groupedCategories = useMemo(() => {
    const map = new Map<string, CategoryRow[]>();
    for (const g of GROUP_OPTIONS) map.set(g, []);
    for (const c of categories) {
      const list = map.get(c.group_name) || [];
      list.push(c);
      map.set(c.group_name, list);
    }
    return map;
  }, [categories]);

  const loadOverview = useCallback(async () => {
    try {
      const d = await adminFetch('/api/admin/overview');
      setMetrics(d.metrics);
      if (d.system) {
        setSystem(d.system);
        setFlagsDraft(JSON.stringify(d.system.feature_flags || {}, null, 2));
      }
    } catch (e: unknown) {
      notify(e instanceof Error ? e.message : 'Failed to load metrics', 'err');
    }
  }, [adminFetch, notify]);

  const loadCategories = useCallback(async () => {
    try {
      const d = await adminFetch('/api/admin/social/categories');
      setCategories(Array.isArray(d.categories) ? d.categories : []);
    } catch (e: unknown) {
      notify(e instanceof Error ? e.message : 'Failed to load categories', 'err');
    }
  }, [adminFetch, notify]);

  const loadPosts = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (postsFilter.trim()) params.set('q', postsFilter.trim());
      params.set('limit', '150');
      const d = await adminFetch(`/api/admin/social/posts?${params.toString()}`);
      setPosts(Array.isArray(d.posts) ? d.posts : []);
    } catch (e: unknown) {
      notify(e instanceof Error ? e.message : 'Failed to load posters', 'err');
    }
  }, [adminFetch, postsFilter, notify]);

  const loadUsers = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (userSourceFilter !== 'all') params.set('source', userSourceFilter);
      if (userSearch.trim()) params.set('q', userSearch.trim());
      if (userRoleFilter !== 'all') params.set('role', userRoleFilter);
      if (userStatusFilter !== 'all') params.set('status', userStatusFilter);
      params.set('limit', '150');
      const d = await adminFetch(`/api/admin/users?${params.toString()}`);
      setUsers(Array.isArray(d.users) ? d.users : []);
    } catch (e: unknown) {
      notify(e instanceof Error ? e.message : 'Failed to load profiles', 'err');
    }
  }, [adminFetch, userSourceFilter, userSearch, userRoleFilter, userStatusFilter, notify]);

  const loadContent = useCallback(async (offset = 0, append = false) => {
    if (append) setContentLoadingMore(true);
    try {
      const params = new URLSearchParams();
      params.set('type', contentTypeFilter);
      if (contentSearch.trim()) params.set('q', contentSearch.trim());
      params.set('limit', '60');
      if (offset > 0) params.set('offset', String(offset));
      const d = await adminFetch(`/api/admin/content?${params.toString()}`);
      const next = Array.isArray(d.items) ? d.items : [];
      setContentItems((prev) => (append ? [...prev, ...next] : next));
      setContentHasMore(Boolean(d.has_more));
    } catch (e: unknown) {
      notify(e instanceof Error ? e.message : 'Failed to load content', 'err');
    } finally {
      if (append) setContentLoadingMore(false);
    }
  }, [adminFetch, contentTypeFilter, contentSearch, notify]);

  useEffect(() => {
    if (authState !== 'allowed') return;
    loadOverview();
    loadCategories();
    loadPosts();
  }, [authState, loadOverview, loadCategories, loadPosts]);

  useEffect(() => {
    if (authState === 'allowed' && tab === 'users') loadUsers();
  }, [authState, tab, loadUsers]);

  useEffect(() => {
    if (authState === 'allowed' && tab === 'content') loadContent();
  }, [authState, tab, loadContent]);

  // ---- Single & Bulk Upload States ----
  const [uploadMode, setUploadMode] = useState<'single' | 'bulk'>('single');
  const [singleFile, setSingleFile] = useState<File | null>(null);
  const [singlePreview, setSinglePreview] = useState<string>('');
  const [singleTitle, setSingleTitle] = useState<string>('');
  const [singleCatId, setSingleCatId] = useState<string>('');
  const [singleFeatured, setSingleFeatured] = useState<boolean>(false);
  const [singleUploading, setSingleUploading] = useState<boolean>(false);
  const singleInputRef = useRef<HTMLInputElement | null>(null);

  const [batchCatId, setBatchCatId] = useState<string>('');
  const [bulkItems, setBulkItems] = useState<BulkUploadItem[]>([]);
  const [bulkUploading, setBulkUploading] = useState<boolean>(false);
  const bulkInputRef = useRef<HTMLInputElement | null>(null);

  // Set default category once categories arrive
  useEffect(() => {
    if (!singleCatId && categories.length) setSingleCatId(categories[0].id);
    if (!batchCatId && categories.length) setBatchCatId(categories[0].id);
  }, [categories, singleCatId, batchCatId]);

  // Inline post editing
  const [editingPostId, setEditingPostId] = useState<string | null>(null);
  const [editPostTitle, setEditPostTitle] = useState('');
  const [editPostCatId, setEditPostCatId] = useState('');
  const [confirmDeletePostId, setConfirmDeletePostId] = useState<string | null>(null);

  // Category creation & editing
  const [newCatGroup, setNewCatGroup] = useState(GROUP_OPTIONS[0]);
  const [newCatName, setNewCatName] = useState('');
  const [newCatAliases, setNewCatAliases] = useState('');
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [editCatName, setEditCatName] = useState('');
  const [editCatGroup, setEditCatGroup] = useState(GROUP_OPTIONS[0]);
  const [editCatAliases, setEditCatAliases] = useState('');

  const pickSingleFile = (f: File | null) => {
    if (!f) return;
    if (singlePreview) URL.revokeObjectURL(singlePreview);
    setSingleFile(f);
    setSinglePreview(URL.createObjectURL(f));
    if (!singleTitle.trim()) setSingleTitle(titleFromFilename(f.name));
  };

  const addBulkFiles = (files: FileList | File[]) => {
    const arr = Array.from(files).filter((f) => f.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|jfif)$/i.test(f.name));
    if (!arr.length) return;
    const created: BulkUploadItem[] = arr.map((f) => ({
      localId: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      file: f,
      previewUrl: URL.createObjectURL(f),
      title: titleFromFilename(f.name),
      categoryId: batchCatId || categories[0]?.id || '',
      status: 'queued',
    }));
    setBulkItems((prev) => [...prev, ...created]);
  };

  const handleSingleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!singleFile || !singleTitle.trim() || !singleCatId) {
      notify('Select an image, enter a title, and pick a category.', 'err');
      return;
    }
    setSingleUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', singleFile);
      fd.append('title', singleTitle.trim());
      fd.append('category_id', singleCatId);
      fd.append('is_featured', String(singleFeatured));
      await adminFetch('/api/admin/social/upload', { method: 'POST', body: fd });
      notify('Poster uploaded to R2 & published');
      if (singlePreview) URL.revokeObjectURL(singlePreview);
      setSingleFile(null);
      setSinglePreview('');
      setSingleTitle('');
      setSingleFeatured(false);
      await Promise.all([loadPosts(), loadOverview(), loadCategories()]);
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Upload failed', 'err');
    } finally {
      setSingleUploading(false);
    }
  };

  const handleBulkUpload = async () => {
    const pending = bulkItems.filter((it) => it.status === 'queued' || it.status === 'error');
    if (!pending.length) return;
    const missingCat = pending.find((it) => !it.categoryId);
    if (missingCat) {
      notify('Every poster needs a category before uploading.', 'err');
      return;
    }
    setBulkUploading(true);
    const queue = [...pending];
    const concurrency = Math.min(4, queue.length);
    const workers = Array.from({ length: concurrency }).map(async () => {
      while (queue.length) {
        const item = queue.shift();
        if (!item) break;
        setBulkItems((prev) =>
          prev.map((x) => (x.localId === item.localId ? { ...x, status: 'uploading', error: undefined } : x))
        );
        try {
          const fd = new FormData();
          fd.append('file', item.file);
          fd.append('title', item.title.trim() || titleFromFilename(item.file.name));
          fd.append('category_id', item.categoryId);
          await adminFetch('/api/admin/social/upload', { method: 'POST', body: fd });
          setBulkItems((prev) =>
            prev.map((x) => (x.localId === item.localId ? { ...x, status: 'done' } : x))
          );
        } catch (err: unknown) {
          setBulkItems((prev) =>
            prev.map((x) =>
              x.localId === item.localId
                ? { ...x, status: 'error', error: err instanceof Error ? err.message : 'Failed' }
                : x
            )
          );
        }
      }
    });
    await Promise.all(workers);
    setBulkUploading(false);
    await Promise.all([loadPosts(), loadOverview(), loadCategories()]);
    notify('Bulk upload batch finished');
  };

  const savePostEdit = async (postId: string) => {
    try {
      await adminFetch(`/api/admin/social/posts/${encodeURIComponent(postId)}`, {
        method: 'PATCH',
        body: JSON.stringify({ title: editPostTitle.trim(), category_id: editPostCatId }),
      });
      setEditingPostId(null);
      notify('Poster updated');
      loadPosts();
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Update failed', 'err');
    }
  };

  const togglePostFlag = async (post: PostRow, field: 'is_featured' | 'is_unlisted') => {
    try {
      await adminFetch(`/api/admin/social/posts/${encodeURIComponent(post.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ [field]: !post[field] }),
      });
      loadPosts();
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Update failed', 'err');
    }
  };

  const deletePost = async (postId: string) => {
    try {
      await adminFetch(`/api/admin/social/posts/${encodeURIComponent(postId)}`, { method: 'DELETE' });
      setConfirmDeletePostId(null);
      notify('Poster deleted from DB and R2');
      await Promise.all([loadPosts(), loadOverview(), loadCategories()]);
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Delete failed', 'err');
    }
  };

  const createCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    try {
      await adminFetch('/api/admin/social/categories', {
        method: 'POST',
        body: JSON.stringify({
          group_name: newCatGroup,
          name: newCatName.trim(),
          aliases: newCatAliases.trim(),
          sort_order: categories.length * 10 + 10,
        }),
      });
      setNewCatName('');
      setNewCatAliases('');
      notify('Category created');
      await Promise.all([loadCategories(), loadOverview()]);
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Create failed', 'err');
    }
  };

  const saveCategoryEdit = async (catId: string) => {
    try {
      await adminFetch(`/api/admin/social/categories/${encodeURIComponent(catId)}`, {
        method: 'PATCH',
        body: JSON.stringify({
          group_name: editCatGroup,
          name: editCatName.trim(),
          aliases: editCatAliases.trim(),
        }),
      });
      setEditingCatId(null);
      notify('Category updated');
      loadCategories();
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Update failed', 'err');
    }
  };

  const reorderCategory = async (idx: number, dir: -1 | 1) => {
    const targetIdx = idx + dir;
    if (targetIdx < 0 || targetIdx >= categories.length) return;
    const copy = [...categories];
    const [moved] = copy.splice(idx, 1);
    copy.splice(targetIdx, 0, moved);
    const items = copy.map((c, i) => ({ id: c.id, sort_order: (i + 1) * 10 }));
    setCategories(copy.map((c, i) => ({ ...c, sort_order: (i + 1) * 10 })));
    try {
      await adminFetch('/api/admin/social/categories/reorder', {
        method: 'POST',
        body: JSON.stringify({ items }),
      });
    } catch {
      notify('Reorder failed', 'err');
      loadCategories();
    }
  };

  const deleteCategory = async (catId: string) => {
    try {
      await adminFetch(`/api/admin/social/categories/${encodeURIComponent(catId)}`, { method: 'DELETE' });
      notify('Category deleted');
      await Promise.all([loadCategories(), loadOverview()]);
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Delete failed', 'err');
    }
  };

  const patchUser = async (target: UserRow, patch: Partial<UserRow>) => {
    const endpoint =
      target.profile_source === 'reciter'
        ? `/api/admin/reciters/${encodeURIComponent(target.id)}`
        : target.profile_source === 'author'
        ? `/api/admin/authors/${encodeURIComponent(target.id)}`
        : `/api/admin/users/${encodeURIComponent(target.id)}`;
    try {
      await adminFetch(endpoint, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      setUsers((prev) =>
        prev.map((u) =>
          u.id === target.id && (u.profile_source || 'account') === (target.profile_source || 'account')
            ? { ...u, ...patch }
            : u
        )
      );
      notify('Profile updated');
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Update failed', 'err');
    }
  };

  const moderateContent = async (
    item: ContentRow,
    action: 'feature' | 'unfeature' | 'unlist' | 'publish' | 'quarantine'
  ) => {
    try {
      await adminFetch(`/api/admin/content/${item.content_type}/${encodeURIComponent(item.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ action }),
      });
      notify(`Updated: ${action}`);
      loadContent();
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Action failed', 'err');
    }
  };

  const deleteContent = async (item: ContentRow) => {
    try {
      await adminFetch(`/api/admin/content/${item.content_type}/${encodeURIComponent(item.id)}`, {
        method: 'DELETE',
      });
      notify('Item deleted');
      loadContent();
      loadOverview();
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Delete failed', 'err');
    }
  };

  const saveSystemControls = async () => {
    let parsedFlags: Record<string, unknown> = {};
    try {
      parsedFlags = JSON.parse(flagsDraft || '{}');
      if (!parsedFlags || typeof parsedFlags !== 'object' || Array.isArray(parsedFlags)) {
        throw new Error('Feature flags must be a JSON object');
      }
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Invalid JSON in feature flags', 'err');
      return;
    }
    try {
      const d = await adminFetch('/api/admin/system', {
        method: 'PATCH',
        body: JSON.stringify({
          maintenance_mode: system.maintenance_mode,
          signups_enabled: system.signups_enabled,
          announcement_banner: system.announcement_banner || '',
          feature_flags: parsedFlags,
        }),
      });
      if (d.system) {
        setSystem(d.system);
        setFlagsDraft(JSON.stringify(d.system.feature_flags || {}, null, 2));
      }
      notify('System controls saved');
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Save failed', 'err');
    }
  };

  const renderCategorySelect = (
    value: string,
    onChange: (val: string) => void,
    ariaLabel: string,
    style?: React.CSSProperties
  ) => (
    <select
      aria-label={ariaLabel}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      style={{ ...inputStyle, ...style }}
    >
      <option value="">Select category...</option>
      {GROUP_OPTIONS.map((grp) => {
        const list = groupedCategories.get(grp) || [];
        if (!list.length) return null;
        return (
          <optgroup key={grp} label={grp}>
            {list.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </optgroup>
        );
      })}
    </select>
  );

  // Guard renders: silent blank while checking, exact 404 when denied
  if (authState === 'checking') {
    return Platform.OS === 'web' ? (
      <div style={{ minHeight: '100%', backgroundColor: SOCIAL_MONO.bg }} />
    ) : (
      <View style={{ flex: 1, backgroundColor: SOCIAL_MONO.bg }} />
    );
  }

  if (authState === 'denied') {
    return <NotFoundScreen attemptedPath="/admin" onNavigate={onNavigate} />;
  }

  if (Platform.OS !== 'web') {
    return (
      <View style={{ flex: 1, backgroundColor: SOCIAL_MONO.bg, padding: 24 }}>
        <Text style={{ color: SOCIAL_MONO.text }}>Admin panel is web-only.</Text>
      </View>
    );
  }

  if (viewMode === 'ops' && opsActor) {
    return (
      <OpsControlPlaneConsole
        apiOrigin={getApiOrigin()}
        token={adminToken}
        actor={opsActor}
        previewMode={previewMode}
        onNavigate={onNavigate}
        onOpenLegacySocial={previewMode ? undefined : () => setViewMode('legacy_social')}
      />
    );
  }

  const bulkDone = bulkItems.filter((i) => i.status === 'done').length;
  const bulkPct = bulkItems.length ? Math.round((bulkDone / bulkItems.length) * 100) : 0;

  return (
    <div
      style={{
        minHeight: '100%',
        backgroundColor: SOCIAL_MONO.bg,
        color: SOCIAL_MONO.text,
        padding: '20px clamp(16px, 2.5vw, 32px) 120px',
        boxSizing: 'border-box',
        fontSize: 13,
      }}
    >
      {/* Top Header + Global Search */}
      <header
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          paddingBottom: 16,
          borderBottom: 'none',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ fontSize: 16, fontWeight: 700, letterSpacing: '-0.02em' }}>
            Tafarrus Super Admin
          </span>
          <span
            style={{
              fontSize: 11,
              color: SOCIAL_MONO.textMuted,
              border: 'none',
              padding: '2px 7px',
              borderRadius: 4,
            }}
          >
            {adminEmail}
          </span>
        </div>

        {/* Global Instant Search */}
        <div style={{ position: 'relative', flex: '1 1 280px', maxWidth: 460 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              height: 36,
              padding: '0 10px',
              backgroundColor: SOCIAL_MONO.surface,
              border: 'none',
              borderRadius: 4,
            }}
          >
            <Ionicons name="search" size={14} color={SOCIAL_MONO.textSubtle} />
            <input
              ref={globalSearchRef}
              type="search"
              value={globalQuery}
              onFocus={() => globalResults && setSearchOpen(true)}
              onChange={(e) => setGlobalQuery(e.target.value)}
              placeholder="Global search users, posters, audio, books... (/)"
              aria-label="Global admin search"
              style={{
                flex: 1,
                minWidth: 0,
                background: 'transparent',
                border: 'none',
                outline: 'none',
                color: SOCIAL_MONO.text,
                fontSize: 12,
              }}
            />
          </div>

          {searchOpen && globalResults ? (
            <div
              style={{
                position: 'absolute',
                top: 40,
                left: 0,
                right: 0,
                zIndex: 60,
                backgroundColor: SOCIAL_MONO.surface,
                border: 'none',
                borderRadius: 4,
                maxHeight: 380,
                overflowY: 'auto',
                padding: 8,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '2px 6px 6px', fontSize: 11, color: SOCIAL_MONO.textSubtle }}>
                <span>Search results</span>
                <button
                  type="button"
                  onClick={() => setSearchOpen(false)}
                  style={{ background: 'none', border: 'none', color: SOCIAL_MONO.textMuted, cursor: 'pointer', fontSize: 11 }}
                >
                  Close
                </button>
              </div>
              {(['users', 'posters', 'tracks', 'books'] as const).map((bucket) => {
                const list = globalResults[bucket];
                if (!list?.length) return null;
                return (
                  <div key={bucket} style={{ marginTop: 6 }}>
                    <div style={{ fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.06em', color: SOCIAL_MONO.textSubtle, padding: '4px 6px' }}>
                      {bucket} ({list.length})
                    </div>
                    {list.map((item: { id: string; title?: string; display_name?: string; email?: string | null; category_name?: string; creator_name?: string; author_name?: string }) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setSearchOpen(false);
                          if (bucket === 'users') { setTab('users'); setUserSearch(globalQuery); }
                          else if (bucket === 'posters') { setTab('social'); setPostsFilter(globalQuery); }
                          else { setTab('content'); setContentTypeFilter(bucket === 'books' ? 'book' : 'all'); setContentSearch(globalQuery); }
                        }}
                        style={{
                          width: '100%',
                          textAlign: 'start',
                          padding: '6px 8px',
                          background: 'transparent',
                          border: 'none',
                          borderRadius: 4,
                          color: SOCIAL_MONO.text,
                          cursor: 'pointer',
                          fontSize: 12,
                          display: 'flex',
                          justifyContent: 'space-between',
                          gap: 8,
                        }}
                      >
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {item.title || item.display_name}
                        </span>
                        <span style={{ color: SOCIAL_MONO.textSubtle, flexShrink: 0, fontSize: 11 }}>
                          {item.email || item.category_name || item.creator_name || item.author_name || ''}
                        </span>
                      </button>
                    ))}
                  </div>
                );
              })}
              {!globalResults.users.length &&
              !globalResults.posters.length &&
              !globalResults.tracks.length &&
              !globalResults.books.length ? (
                <div style={{ padding: 12, textAlign: 'center', color: SOCIAL_MONO.textSubtle, fontSize: 12 }}>
                  No matches found.
                </div>
              ) : null}
            </div>
          ) : null}
        </div>

        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            onClick={() => onNavigate('/admin/mlops')}
            style={secondaryBtnStyle}
          >
            MLOps
          </button>
          <button
            type="button"
            onClick={() => {
              loadOverview();
              loadCategories();
              loadPosts();
              if (tab === 'users') loadUsers();
              if (tab === 'content') loadContent();
              notify('Data refreshed');
            }}
            style={secondaryBtnStyle}
          >
            Refresh
          </button>
        </div>
      </header>

      {/* Toast Notification */}
      {toast ? (
        <div
          role="status"
          style={{
            marginTop: 12,
            padding: '8px 12px',
            borderRadius: 4,
            border: 'none',
            backgroundColor: SOCIAL_MONO.surface,
            color: toast.kind === 'err' ? '#FCA5A5' : '#86EFAC',
            fontSize: 12,
          }}
        >
          {toast.text}
        </div>
      ) : null}

      {/* Metrics Strip */}
      <section
        aria-label="Platform metrics"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
          gap: 10,
          marginTop: 16,
        }}
      >
        {[
          { label: 'Total Users', value: metrics?.total_users ?? '—' },
          { label: 'Creators', value: metrics?.total_creators ?? '—' },
          { label: 'Total Posters', value: metrics?.total_posters ?? '—' },
          { label: 'Total Downloads', value: metrics?.total_downloads ?? '—' },
          { label: 'Total Shares', value: metrics?.total_shares ?? '—' },
          { label: 'Tracks / Audio', value: metrics?.total_tracks ?? '—' },
          { label: 'Books', value: metrics?.total_books ?? '—' },
          { label: 'Clips', value: metrics?.total_clips ?? '—' },
        ].map((m) => (
          <div
            key={m.label}
            style={{
              backgroundColor: SOCIAL_MONO.surface,
              border: 'none',
              borderRadius: 4,
              padding: '10px 12px',
            }}
          >
            <div style={{ fontSize: 11, color: SOCIAL_MONO.textSubtle }}>{m.label}</div>
            <div style={{ fontSize: 18, fontWeight: 600, color: SOCIAL_MONO.text, marginTop: 2 }}>
              {typeof m.value === 'number' ? m.value.toLocaleString() : m.value}
            </div>
          </div>
        ))}
      </section>

      {/* Primary Admin Tabs */}
      <nav
        aria-label="Admin sections"
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 6,
          marginTop: 18,
          borderBottom: 'none',
          paddingBottom: 10,
        }}
      >
        {(
          [
            ['social', 'Social Corner'],
            ['categories', `Categories (${categories.length})`],
            ['users', 'Profiles & Ticks'],
            ['content', 'Content Moderation'],
            ['system', 'System Controls'],
          ] as Array<[AdminTab, string]>
        ).map(([id, label]) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              style={{
                height: 34,
                padding: '0 14px',
                borderRadius: 4,
                border: 'none',
                backgroundColor: active ? SOCIAL_MONO.text : SOCIAL_MONO.surface,
                color: active ? SOCIAL_MONO.bg : SOCIAL_MONO.textMuted,
                fontSize: 12,
                fontWeight: active ? 600 : 500,
                cursor: 'pointer',
              }}
            >
              {label}
            </button>
          );
        })}
      </nav>

      {/* ============ TAB 1: SOCIAL CORNER MANAGER ============ */}
      {tab === 'social' ? (
        <div style={{ marginTop: 18, display: 'flex', flexDirection: 'column', gap: 20 }}>
          {/* Upload Panel */}
          <section
            style={{
              backgroundColor: SOCIAL_MONO.surface,
              border: 'none',
              borderRadius: 4,
              padding: 16,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
              <h2 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>Upload Official Posters (R2)</h2>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  onClick={() => setUploadMode('single')}
                  style={uploadMode === 'single' ? primaryBtnStyle : secondaryBtnStyle}
                >
                  Single Upload
                </button>
                <button
                  type="button"
                  onClick={() => setUploadMode('bulk')}
                  style={uploadMode === 'bulk' ? primaryBtnStyle : secondaryBtnStyle}
                >
                  Bulk Upload
                </button>
              </div>
            </div>

            {uploadMode === 'single' ? (
              <form
                onSubmit={handleSingleUpload}
                style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 16 }}
              >
                <div
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    pickSingleFile(e.dataTransfer.files?.[0] || null);
                  }}
                  onClick={() => singleInputRef.current?.click()}
                  style={{
                    minHeight: 190,
                    border: 'none',
                    borderRadius: 4,
                    backgroundColor: SOCIAL_MONO.bg,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: 12,
                    cursor: 'pointer',
                    textAlign: 'center',
                  }}
                >
                  <input
                    ref={singleInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    style={{ display: 'none' }}
                    onChange={(e) => pickSingleFile(e.target.files?.[0] || null)}
                  />
                  {singlePreview ? (
                    <img
                      src={singlePreview}
                      alt="Preview"
                      style={{ maxHeight: 180, maxWidth: '100%', objectFit: 'contain' }}
                    />
                  ) : (
                    <>
                      <Ionicons name="cloud-upload-outline" size={24} color={SOCIAL_MONO.textSubtle} />
                      <span style={{ marginTop: 8, color: SOCIAL_MONO.textMuted, fontSize: 12 }}>
                        Drag & drop poster image or click to browse
                      </span>
                      <span style={{ marginTop: 4, color: SOCIAL_MONO.textSubtle, fontSize: 11 }}>
                        PNG, JPG, WebP, GIF · up to 15 MB
                      </span>
                    </>
                  )}
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <label style={labelStyle}>
                    <span>Poster Title</span>
                    <input
                      type="text"
                      required
                      value={singleTitle}
                      onChange={(e) => setSingleTitle(e.target.value)}
                      placeholder="e.g., Jumma Mubarak Reminder"
                      style={inputStyle}
                    />
                  </label>
                  <label style={labelStyle}>
                    <span>Category (Grouped)</span>
                    {renderCategorySelect(singleCatId, setSingleCatId, 'Poster category')}
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 12, color: SOCIAL_MONO.textMuted }}>
                    <input
                      type="checkbox"
                      checked={singleFeatured}
                      onChange={(e) => setSingleFeatured(e.target.checked)}
                    />
                    <span>Feature at top of Social Corner</span>
                  </label>
                  <button
                    type="submit"
                    disabled={singleUploading || !singleFile || !singleTitle.trim() || !singleCatId}
                    style={{ ...primaryBtnStyle, height: 38 }}
                  >
                    {singleUploading ? 'Uploading to R2...' : 'Publish Official Poster'}
                  </button>
                </div>
              </form>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
                  <label style={{ ...labelStyle, flex: '1 1 240px' }}>
                    <span>Batch Default Category</span>
                    {renderCategorySelect(
                      batchCatId,
                      (newId) => {
                        setBatchCatId(newId);
                        setBulkItems((prev) =>
                          prev.map((it) => (it.status === 'queued' ? { ...it, categoryId: newId } : it))
                        );
                      },
                      'Batch category'
                    )}
                  </label>
                  <button
                    type="button"
                    onClick={() => bulkInputRef.current?.click()}
                    style={{ ...secondaryBtnStyle, height: 36 }}
                  >
                    Add Images
                  </button>
                  <button
                    type="button"
                    disabled={bulkUploading || !bulkItems.some((i) => i.status === 'queued' || i.status === 'error')}
                    onClick={handleBulkUpload}
                    style={{ ...primaryBtnStyle, height: 36 }}
                  >
                    {bulkUploading ? `Uploading (${bulkPct}%)...` : `Upload ${bulkItems.filter((i) => i.status !== 'done').length} Poster(s)`}
                  </button>
                  {bulkItems.length > 0 && !bulkUploading ? (
                    <button
                      type="button"
                      onClick={() => {
                        bulkItems.forEach((b) => URL.revokeObjectURL(b.previewUrl));
                        setBulkItems([]);
                      }}
                      style={{ ...secondaryBtnStyle, height: 36 }}
                    >
                      Clear Queue
                    </button>
                  ) : null}
                </div>

                <div
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    addBulkFiles(e.dataTransfer.files);
                  }}
                  onClick={() => bulkInputRef.current?.click()}
                  style={{
                    border: 'none',
                    borderRadius: 4,
                    backgroundColor: SOCIAL_MONO.bg,
                    padding: '20px 16px',
                    textAlign: 'center',
                    cursor: 'pointer',
                  }}
                >
                  <input
                    ref={bulkInputRef}
                    type="file"
                    multiple
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    style={{ display: 'none' }}
                    onChange={(e) => e.target.files && addBulkFiles(e.target.files)}
                  />
                  <span style={{ color: SOCIAL_MONO.textMuted, fontSize: 12 }}>
                    Drop multiple poster files here. Titles auto-fill from filenames and can be edited inline.
                  </span>
                </div>

                {bulkItems.length > 0 ? (
                  <>
                    <div style={{ width: '100%', height: 6, backgroundColor: SOCIAL_MONO.bg, borderRadius: 3, overflow: 'hidden', border: 'none' }}>
                      <div style={{ width: `${bulkPct}%`, height: '100%', backgroundColor: SOCIAL_MONO.verifiedGreen, transition: 'width 180ms ease' }} />
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {bulkItems.map((it) => (
                        <div
                          key={it.localId}
                          style={{
                            display: 'grid',
                            gridTemplateColumns: '48px 1fr 220px 100px 32px',
                            gap: 10,
                            alignItems: 'center',
                            padding: 8,
                            border: 'none',
                            borderRadius: 4,
                            backgroundColor: SOCIAL_MONO.bg,
                          }}
                        >
                          <img src={it.previewUrl} alt="" style={{ width: 48, height: 48, objectFit: 'contain', backgroundColor: '#050505' }} />
                          <input
                            type="text"
                            value={it.title}
                            disabled={it.status === 'done' || it.status === 'uploading'}
                            onChange={(e) =>
                              setBulkItems((prev) =>
                                prev.map((x) => (x.localId === it.localId ? { ...x, title: e.target.value } : x))
                              )
                            }
                            style={inputStyle}
                          />
                          {renderCategorySelect(
                            it.categoryId,
                            (val) =>
                              setBulkItems((prev) =>
                                prev.map((x) => (x.localId === it.localId ? { ...x, categoryId: val } : x))
                              ),
                            `Category for ${it.title}`,
                            { fontSize: 12 }
                          )}
                          <span
                            style={{
                              fontSize: 11,
                              color:
                                it.status === 'done'
                                  ? SOCIAL_MONO.verifiedGreen
                                  : it.status === 'error'
                                  ? SOCIAL_MONO.danger
                                  : SOCIAL_MONO.textMuted,
                            }}
                          >
                            {it.status === 'error' ? it.error || 'Error' : it.status}
                          </span>
                          <button
                            type="button"
                            disabled={it.status === 'uploading'}
                            onClick={() => {
                              URL.revokeObjectURL(it.previewUrl);
                              setBulkItems((prev) => prev.filter((x) => x.localId !== it.localId));
                            }}
                            aria-label="Remove file"
                            style={{ background: 'none', border: 'none', color: SOCIAL_MONO.textSubtle, cursor: 'pointer' }}
                          >
                            <Ionicons name="close" size={16} color={SOCIAL_MONO.textSubtle} />
                          </button>
                        </div>
                      ))}
                    </div>
                  </>
                ) : null}
              </div>
            )}
          </section>

          {/* Post Manager */}
          <section
            style={{
              backgroundColor: SOCIAL_MONO.surface,
              border: 'none',
              borderRadius: 4,
              padding: 16,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
              <h2 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>Published Posters ({posts.length})</h2>
              <input
                type="search"
                value={postsFilter}
                onChange={(e) => setPostsFilter(e.target.value)}
                placeholder="Filter posters by title or category..."
                style={{ ...inputStyle, width: 260 }}
              />
            </div>

            <div style={{ overflowX: 'auto' }}>
              <table style={tableStyle}>
                <thead>
                  <tr>
                    <th style={thStyle}>Poster</th>
                    <th style={thStyle}>Title</th>
                    <th style={thStyle}>Category</th>
                    <th style={thStyle}>Metrics</th>
                    <th style={thStyle}>Status</th>
                    <th style={thStyle}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {posts.map((p) => {
                    const isEditing = editingPostId === p.id;
                    return (
                      <tr key={p.id} style={{ borderTop: 'none' }}>
                        <td style={tdStyle}>
                          <img
                            src={resolveMediaUrl(p.image_url)}
                            alt={p.title}
                            style={{ width: 42, height: 52, objectFit: 'contain', backgroundColor: '#050505', border: 'none' }}
                          />
                        </td>
                        <td style={tdStyle}>
                          {isEditing ? (
                            <input
                              type="text"
                              value={editPostTitle}
                              onChange={(e) => setEditPostTitle(e.target.value)}
                              style={{ ...inputStyle, minWidth: 180 }}
                            />
                          ) : (
                            <span style={{ fontWeight: 500 }}>{p.title}</span>
                          )}
                        </td>
                        <td style={tdStyle}>
                          {isEditing ? (
                            renderCategorySelect(editPostCatId, setEditPostCatId, 'Edit category', { minWidth: 170 })
                          ) : (
                            <div>
                              <div>{p.category_name}</div>
                              <div style={{ fontSize: 11, color: SOCIAL_MONO.textSubtle }}>{p.group_name}</div>
                            </div>
                          )}
                        </td>
                        <td style={{ ...tdStyle, color: SOCIAL_MONO.textMuted, whiteSpace: 'nowrap' }}>
                          {p.downloads_count} dl · {p.shares_count} sh
                        </td>
                        <td style={tdStyle}>
                          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                            {p.is_featured ? <span style={chipStyle('#22C55E')}>Featured</span> : null}
                            <span style={chipStyle(p.is_unlisted ? '#F59E0B' : '#A3A3A3')}>
                              {p.is_unlisted ? 'Unlisted' : 'Live'}
                            </span>
                          </div>
                        </td>
                        <td style={{ ...tdStyle, whiteSpace: 'nowrap' }}>
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            {isEditing ? (
                              <>
                                <button type="button" onClick={() => savePostEdit(p.id)} style={miniPrimaryBtn}>Save</button>
                                <button type="button" onClick={() => setEditingPostId(null)} style={miniBtn}>Cancel</button>
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingPostId(p.id);
                                    setEditPostTitle(p.title);
                                    setEditPostCatId(p.category_id);
                                  }}
                                  style={miniBtn}
                                >
                                  Edit
                                </button>
                                <button type="button" onClick={() => togglePostFlag(p, 'is_featured')} style={miniBtn}>
                                  {p.is_featured ? 'Unfeature' : 'Feature'}
                                </button>
                                <button type="button" onClick={() => togglePostFlag(p, 'is_unlisted')} style={miniBtn}>
                                  {p.is_unlisted ? 'Publish' : 'Unlist'}
                                </button>
                                {confirmDeletePostId === p.id ? (
                                  <>
                                    <button type="button" onClick={() => deletePost(p.id)} style={miniDangerBtn}>Confirm Delete</button>
                                    <button type="button" onClick={() => setConfirmDeletePostId(null)} style={miniBtn}>Cancel</button>
                                  </>
                                ) : (
                                  <button type="button" onClick={() => setConfirmDeletePostId(p.id)} style={miniDangerBtn}>
                                    Delete
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {!posts.length ? (
                    <tr>
                      <td colSpan={6} style={{ ...tdStyle, textAlign: 'center', color: SOCIAL_MONO.textSubtle, padding: 28 }}>
                        No posters uploaded yet.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      ) : null}

      {/* ============ TAB 2: CATEGORY MANAGER ============ */}
      {tab === 'categories' ? (
        <div style={{ marginTop: 18, display: 'flex', flexDirection: 'column', gap: 18 }}>
          <form
            onSubmit={createCategory}
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
              gap: 10,
              alignItems: 'end',
              padding: 16,
              backgroundColor: SOCIAL_MONO.surface,
              border: 'none',
              borderRadius: 4,
            }}
          >
            <label style={labelStyle}>
              <span>Group</span>
              <select value={newCatGroup} onChange={(e) => setNewCatGroup(e.target.value)} style={inputStyle}>
                {GROUP_OPTIONS.map((g) => (
                  <option key={g} value={g}>{g}</option>
                ))}
              </select>
            </label>
            <label style={labelStyle}>
              <span>Category Name</span>
              <input type="text" required value={newCatName} onChange={(e) => setNewCatName(e.target.value)} placeholder="e.g., Laylat-ul-Raghaib" style={inputStyle} />
            </label>
            <label style={labelStyle}>
              <span>Aliases (comma-separated)</span>
              <input type="text" value={newCatAliases} onChange={(e) => setNewCatAliases(e.target.value)} placeholder="e.g., Ramzan, Eidain" style={inputStyle} />
            </label>
            <button type="submit" style={{ ...primaryBtnStyle, height: 36 }}>Add Category</button>
          </form>

          <section style={{ backgroundColor: SOCIAL_MONO.surface, border: 'none', borderRadius: 4, overflowX: 'auto' }}>
            <table style={tableStyle}>
              <thead>
                <tr>
                  <th style={thStyle}>Order</th>
                  <th style={thStyle}>Group</th>
                  <th style={thStyle}>Name</th>
                  <th style={thStyle}>Aliases</th>
                  <th style={thStyle}>Posts</th>
                  <th style={thStyle}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {categories.map((c, idx) => {
                  const editing = editingCatId === c.id;
                  return (
                    <tr key={c.id} style={{ borderTop: 'none' }}>
                      <td style={{ ...tdStyle, whiteSpace: 'nowrap' }}>
                        <div style={{ display: 'flex', gap: 4 }}>
                          <button type="button" disabled={idx === 0} onClick={() => reorderCategory(idx, -1)} style={miniBtn}>↑</button>
                          <button type="button" disabled={idx === categories.length - 1} onClick={() => reorderCategory(idx, 1)} style={miniBtn}>↓</button>
                        </div>
                      </td>
                      <td style={tdStyle}>
                        {editing ? (
                          <select value={editCatGroup} onChange={(e) => setEditCatGroup(e.target.value)} style={inputStyle}>
                            {GROUP_OPTIONS.map((g) => <option key={g} value={g}>{g}</option>)}
                          </select>
                        ) : (
                          c.group_name
                        )}
                      </td>
                      <td style={tdStyle}>
                        {editing ? (
                          <input type="text" value={editCatName} onChange={(e) => setEditCatName(e.target.value)} style={inputStyle} />
                        ) : (
                          <span style={{ fontWeight: 500 }}>{c.name}</span>
                        )}
                      </td>
                      <td style={{ ...tdStyle, color: SOCIAL_MONO.textMuted }}>
                        {editing ? (
                          <input type="text" value={editCatAliases} onChange={(e) => setEditCatAliases(e.target.value)} style={inputStyle} />
                        ) : (
                          c.aliases || '—'
                        )}
                      </td>
                      <td style={tdStyle}>{c.post_count}</td>
                      <td style={{ ...tdStyle, whiteSpace: 'nowrap' }}>
                        <div style={{ display: 'flex', gap: 6 }}>
                          {editing ? (
                            <>
                              <button type="button" onClick={() => saveCategoryEdit(c.id)} style={miniPrimaryBtn}>Save</button>
                              <button type="button" onClick={() => setEditingCatId(null)} style={miniBtn}>Cancel</button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingCatId(c.id);
                                  setEditCatName(c.name);
                                  setEditCatGroup(c.group_name);
                                  setEditCatAliases(c.aliases || '');
                                }}
                                style={miniBtn}
                              >
                                Rename
                              </button>
                              <button type="button" onClick={() => deleteCategory(c.id)} style={miniDangerBtn}>Delete</button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        </div>
      ) : null}

      {/* ============ TAB 3: ALL PROFILES & TWO-TICK GOVERNANCE ============ */}
      {tab === 'users' ? (
        <div style={{ marginTop: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
            <select
              value={userSourceFilter}
              onChange={(e) => setUserSourceFilter(e.target.value as 'all' | 'account' | 'reciter' | 'author')}
              style={inputStyle}
            >
              <option value="all">All profiles (Accounts + System)</option>
              <option value="account">User / Creator accounts</option>
              <option value="reciter">System Scholar / Reciter profiles</option>
              <option value="author">Book Author profiles</option>
            </select>
            <input
              type="search"
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              placeholder="Search name, email, or handle..."
              style={{ ...inputStyle, flex: '1 1 240px', maxWidth: 340 }}
            />
            <select value={userRoleFilter} onChange={(e) => setUserRoleFilter(e.target.value)} style={inputStyle}>
              <option value="all">All roles</option>
              <option value="user">user</option>
              <option value="creator">creator</option>
              <option value="scholar">scholar</option>
              <option value="author">author</option>
              <option value="super_admin">super_admin</option>
            </select>
            <select value={userStatusFilter} onChange={(e) => setUserStatusFilter(e.target.value)} style={inputStyle}>
              <option value="all">All statuses</option>
              <option value="active">active</option>
              <option value="shadow_limited">shadow_limited</option>
              <option value="suspended">suspended</option>
            </select>
          </div>

          <section style={{ backgroundColor: SOCIAL_MONO.surface, border: 'none', borderRadius: 4, overflowX: 'auto' }}>
            <table style={tableStyle}>
              <thead>
                <tr>
                  <th style={thStyle}>Profile (Live Preview)</th>
                  <th style={thStyle}>Source</th>
                  <th style={thStyle}>Role / Status</th>
                  <th style={thStyle}>Blue Tick ({BLUE_TICK_TEXT})</th>
                  <th style={thStyle}>Green Tick (Achievement)</th>
                  <th style={thStyle}>Uploads</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => {
                  const src = u.profile_source || 'account';
                  const isAccount = src === 'account';
                  const hasGreen = Boolean(u.is_green_tick);
                  const hasBlue = Boolean(u.is_verified);
                  return (
                    <tr key={`${src}-${u.id}`} style={{ borderTop: 'none' }}>
                      <td style={tdStyle}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <OfficialAvatar
                            src={u.avatar_url}
                            alt={u.display_name}
                            size={32}
                            isGreenTick={hasGreen}
                            ringOffsetColor={SOCIAL_MONO.surface}
                          />
                          <div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontWeight: 600 }}>
                              <span style={{ color: hasGreen ? SOCIAL_MONO.verifiedGreen : SOCIAL_MONO.text }}>
                                {u.display_name}
                              </span>
                              {hasBlue ? <BlueTick size={13} /> : null}
                              {hasGreen ? <GreenTick size={13} /> : null}
                            </div>
                            {hasBlue ? (
                              <div style={{ fontSize: 10, color: SOCIAL_MONO.officialBlue, fontWeight: 600 }}>
                                {BLUE_TICK_TEXT}
                              </div>
                            ) : null}
                            <div style={{ fontSize: 11, color: SOCIAL_MONO.textSubtle }}>
                              {u.email || (u.handle ? `@${u.handle}` : u.id.slice(0, 8))}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td style={tdStyle}>
                        <span style={chipStyle(src === 'reciter' ? '#60A5FA' : src === 'author' ? '#F59E0B' : '#A3A3A3')}>
                          {src === 'reciter' ? 'System Scholar' : src === 'author' ? 'Author' : 'Account'}
                        </span>
                      </td>
                      <td style={tdStyle}>
                        {isAccount ? (
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            <select
                              value={u.role}
                              onChange={(e) => patchUser(u, { role: e.target.value })}
                              style={{ ...inputStyle, height: 30, fontSize: 12 }}
                            >
                              <option value="user">user</option>
                              <option value="listener">listener</option>
                              <option value="creator">creator</option>
                              <option value="admin">admin</option>
                              <option value="super_admin">super_admin</option>
                            </select>
                            <select
                              value={u.account_status}
                              onChange={(e) => patchUser(u, { account_status: e.target.value })}
                              style={{ ...inputStyle, height: 30, fontSize: 12 }}
                            >
                              <option value="active">active</option>
                              <option value="shadow_limited">shadow_limited</option>
                              <option value="suspended">suspended</option>
                            </select>
                          </div>
                        ) : (
                          <span style={{ fontSize: 12, color: SOCIAL_MONO.textMuted }}>{u.role}</span>
                        )}
                      </td>
                      <td style={tdStyle}>
                        <button
                          type="button"
                          onClick={() => patchUser(u, { is_verified: !hasBlue })}
                          style={{
                            ...miniBtn,
                            backgroundColor: hasBlue ? SOCIAL_MONO.officialBlue : 'transparent',
                            color: hasBlue ? '#FFFFFF' : SOCIAL_MONO.textMuted,
                            border: 'none',
                          }}
                        >
                          {hasBlue ? 'Blue Tick On' : 'Grant Blue'}
                        </button>
                      </td>
                      <td style={tdStyle}>
                        <button
                          type="button"
                          onClick={() => patchUser(u, { is_green_tick: !hasGreen })}
                          style={{
                            ...miniBtn,
                            backgroundColor: hasGreen ? SOCIAL_MONO.verifiedGreen : 'transparent',
                            color: hasGreen ? '#0A0A0A' : SOCIAL_MONO.textMuted,
                            border: 'none',
                          }}
                        >
                          {hasGreen ? 'Green Tick On' : 'Grant Green'}
                        </button>
                      </td>
                      <td style={tdStyle}>
                        {isAccount ? (
                          <button type="button" onClick={() => patchUser(u, { can_upload: !u.can_upload })} style={u.can_upload ? miniBtn : miniDangerBtn}>
                            {u.can_upload ? 'Allowed' : 'Disabled'}
                          </button>
                        ) : (
                          <span style={{ fontSize: 11, color: SOCIAL_MONO.textSubtle }}>—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        </div>
      ) : null}

      {/* ============ TAB 4: GLOBAL CONTENT MODERATION ============ */}
      {tab === 'content' ? (
        <div style={{ marginTop: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            {['all', 'audio', 'video', 'clip', 'book', 'social'].map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setContentTypeFilter(t)}
                style={contentTypeFilter === t ? primaryBtnStyle : secondaryBtnStyle}
              >
                {t.charAt(0).toUpperCase() + t.slice(1)}
              </button>
            ))}
            <input
              type="search"
              value={contentSearch}
              onChange={(e) => setContentSearch(e.target.value)}
              placeholder="Filter content..."
              style={{ ...inputStyle, flex: '1 1 200px', maxWidth: 300, marginInlineStart: 'auto' }}
            />
          </div>

          <section style={{ backgroundColor: SOCIAL_MONO.surface, border: 'none', borderRadius: 4, overflowX: 'auto' }}>
            <table style={tableStyle}>
              <thead>
                <tr>
                  <th style={thStyle}>Type</th>
                  <th style={thStyle}>Title</th>
                  <th style={thStyle}>Source</th>
                  <th style={thStyle}>Status</th>
                  <th style={thStyle}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {contentItems.map((item) => (
                  <tr key={`${item.content_type}-${item.id}`} style={{ borderTop: 'none' }}>
                    <td style={tdStyle}>
                      <span style={chipStyle('#A3A3A3')}>{item.content_type}</span>
                    </td>
                    <td style={{ ...tdStyle, maxWidth: 300 }}>{item.title}</td>
                    <td style={{ ...tdStyle, color: SOCIAL_MONO.textMuted }}>{item.subtitle}</td>
                    <td style={tdStyle}>
                      <div style={{ display: 'flex', gap: 4 }}>
                        {item.is_featured ? <span style={chipStyle('#22C55E')}>Featured</span> : null}
                        {item.is_quarantined ? <span style={chipStyle('#EF4444')}>Quarantined</span> : null}
                        <span style={chipStyle(item.is_unlisted ? '#F59E0B' : '#A3A3A3')}>{item.status}</span>
                      </div>
                    </td>
                    <td style={{ ...tdStyle, whiteSpace: 'nowrap' }}>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button type="button" onClick={() => moderateContent(item, item.is_featured ? 'unfeature' : 'feature')} style={miniBtn}>
                          {item.is_featured ? 'Unfeature' : 'Feature'}
                        </button>
                        <button type="button" onClick={() => moderateContent(item, item.is_unlisted ? 'publish' : 'unlist')} style={miniBtn}>
                          {item.is_unlisted ? 'Publish' : 'Unlist'}
                        </button>
                        <button type="button" onClick={() => moderateContent(item, 'quarantine')} style={miniBtn}>
                          Quarantine
                        </button>
                        <button type="button" onClick={() => deleteContent(item)} style={miniDangerBtn}>
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {contentHasMore ? (
              <div style={{ display: 'flex', justifyContent: 'center', padding: 14 }}>
                <button
                  type="button"
                  disabled={contentLoadingMore}
                  onClick={() => loadContent(contentItems.length, true)}
                  style={{
                    padding: '8px 18px',
                    borderRadius: 4,
                    border: '1px solid #333333',
                    background: 'transparent',
                    color: SOCIAL_MONO.text,
                    fontSize: 12,
                    fontWeight: 500,
                    cursor: contentLoadingMore ? 'wait' : 'pointer',
                  }}
                >
                  {contentLoadingMore ? 'Loading…' : 'Load more'}
                </button>
              </div>
            ) : null}
          </section>
        </div>
      ) : null}

      {/* ============ TAB 5: SYSTEM CONTROLS ============ */}
      {tab === 'system' ? (
        <section
          style={{
            marginTop: 18,
            backgroundColor: SOCIAL_MONO.surface,
            border: 'none',
            borderRadius: 4,
            padding: 20,
            maxWidth: 680,
            display: 'flex',
            flexDirection: 'column',
            gap: 16,
          }}
        >
          <h2 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>Global System Controls</h2>

          <label style={toggleRowStyle}>
            <div>
              <div style={{ fontWeight: 500 }}>Maintenance Mode (Database Flag)</div>
              <div style={{ fontSize: 11, color: SOCIAL_MONO.textSubtle, marginTop: 2 }}>
                Persisted in Aeon `remote_app_config`. Note: Worker env `MAINTENANCE_MODE` acts as a separate hard edge override.
              </div>
            </div>
            <input
              type="checkbox"
              checked={Boolean(system.maintenance_mode)}
              onChange={(e) => setSystem((s) => ({ ...s, maintenance_mode: e.target.checked }))}
            />
          </label>

          <label style={toggleRowStyle}>
            <div>
              <div style={{ fontWeight: 500 }}>New Signups Enabled</div>
              <div style={{ fontSize: 11, color: SOCIAL_MONO.textSubtle, marginTop: 2 }}>
                Allow new listener and creator account registrations.
              </div>
            </div>
            <input
              type="checkbox"
              checked={Boolean(system.signups_enabled)}
              onChange={(e) => setSystem((s) => ({ ...s, signups_enabled: e.target.checked }))}
            />
          </label>

          <label style={labelStyle}>
            <span>Global Announcement Banner</span>
            <input
              type="text"
              value={system.announcement_banner || ''}
              onChange={(e) => setSystem((s) => ({ ...s, announcement_banner: e.target.value }))}
              placeholder="Optional short notice across the platform..."
              style={inputStyle}
            />
          </label>

          <label style={labelStyle}>
            <span>Feature Flags (JSON)</span>
            <textarea
              rows={7}
              value={flagsDraft}
              onChange={(e) => setFlagsDraft(e.target.value)}
              style={{
                ...inputStyle,
                height: 'auto',
                padding: 10,
                fontFamily: 'monospace',
                fontSize: 12,
              }}
            />
          </label>

          <div>
            <button type="button" onClick={saveSystemControls} style={{ ...primaryBtnStyle, height: 38 }}>
              Save System Controls
            </button>
          </div>
        </section>
      ) : null}
    </div>
  );
};

const inputStyle: React.CSSProperties = {
  height: 36,
  padding: '0 10px',
  backgroundColor: SOCIAL_MONO.bg,
  border: 'none',
  borderRadius: 4,
  color: SOCIAL_MONO.text,
  fontSize: 13,
  boxSizing: 'border-box',
  outline: 'none',
};

const labelStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 6,
  fontSize: 12,
  color: SOCIAL_MONO.textMuted,
};

const primaryBtnStyle: React.CSSProperties = {
  height: 32,
  padding: '0 14px',
  borderRadius: 4,
  border: 'none',
  backgroundColor: SOCIAL_MONO.text,
  color: SOCIAL_MONO.bg,
  fontSize: 12,
  fontWeight: 600,
  cursor: 'pointer',
};

const secondaryBtnStyle: React.CSSProperties = {
  height: 32,
  padding: '0 12px',
  borderRadius: 4,
  border: 'none',
  backgroundColor: SOCIAL_MONO.bg,
  color: SOCIAL_MONO.text,
  fontSize: 12,
  fontWeight: 500,
  cursor: 'pointer',
};

const miniBtn: React.CSSProperties = {
  height: 26,
  padding: '0 8px',
  borderRadius: 4,
  border: 'none',
  backgroundColor: SOCIAL_MONO.bg,
  color: SOCIAL_MONO.textMuted,
  fontSize: 11,
  cursor: 'pointer',
};

const miniPrimaryBtn: React.CSSProperties = {
  ...miniBtn,
  borderColor: SOCIAL_MONO.text,
  backgroundColor: SOCIAL_MONO.text,
  color: SOCIAL_MONO.bg,
  fontWeight: 600,
};

const miniDangerBtn: React.CSSProperties = {
  ...miniBtn,
  borderColor: '#522222',
  color: '#FCA5A5',
};

const tableStyle: React.CSSProperties = {
  width: '100%',
  borderCollapse: 'collapse',
  textAlign: 'start',
  fontSize: 12,
};

const thStyle: React.CSSProperties = {
  padding: '10px 12px',
  fontSize: 11,
  fontWeight: 600,
  color: SOCIAL_MONO.textSubtle,
  textTransform: 'uppercase',
  letterSpacing: '0.04em',
  whiteSpace: 'nowrap',
};

const tdStyle: React.CSSProperties = {
  padding: '10px 12px',
  verticalAlign: 'middle',
};

const toggleRowStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 16,
  padding: '12px 14px',
  borderRadius: 4,
  border: 'none',
  backgroundColor: SOCIAL_MONO.bg,
  cursor: 'pointer',
};

function chipStyle(color: string): React.CSSProperties {
  return {
    fontSize: 10,
    padding: '2px 6px',
    borderRadius: 4,
    border: 'none',
    color,
    textTransform: 'uppercase',
    letterSpacing: '0.03em',
    whiteSpace: 'nowrap',
  };
}
