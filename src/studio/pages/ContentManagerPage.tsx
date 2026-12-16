import React, { useCallback, useEffect, useState } from 'react';
import {
  deleteCreatorTracks,
  fetchCreatorContentPage,
  updateTrackMetadata,
  updateTracksVisibility,
  type ContentKeysetCursor,
  type StudioTrackSummary,
} from '../studioApi';
import {
  formatStudioDuration,
  formatStudioHours,
  formatStudioInt,
  getTitleTypographyStyle,
  STUDIO_MOTION,
  type StudioPalette,
} from '../studioTheme';

export interface ContentManagerPageProps {
  palette: StudioPalette;
  creatorId: string;
  accessToken: string;
  onOpenTrackAnalytics: (trackId: string) => void;
  onOpenPublicTrack: (trackId: string) => void;
}

const LANGUAGES = [
  { code: 'ur', label: 'Urdu' },
  { code: 'ar', label: 'Arabic' },
  { code: 'en', label: 'English' },
  { code: 'tr', label: 'Turkish' },
  { code: 'id', label: 'Indonesian' },
  { code: 'fr', label: 'French' },
  { code: 'bn', label: 'Bengali' },
  { code: 'hi', label: 'Hindi' },
];

const CATEGORIES = [
  { slug: 'quran', label: 'Quran Tilawat' },
  { slug: 'naat', label: 'Naat Sharif' },
  { slug: 'bayans', label: 'Bayans & Lectures' },
  { slug: 'dua', label: 'Dua & Azkar' },
  { slug: 'nasheeds', label: 'Nasheeds' },
];

export const ContentManagerPage: React.FC<ContentManagerPageProps> = ({
  palette,
  creatorId,
  accessToken,
  onOpenTrackAnalytics,
  onOpenPublicTrack,
}) => {
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [visibilityFilter, setVisibilityFilter] = useState<'all' | 'public' | 'unlisted' | 'private'>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | 'audio' | 'video' | 'clip'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'published' | 'processing' | 'under_review'>('all');
  const [sortBy, setSortBy] = useState<'newest' | 'views' | 'watch_time' | 'likes' | 'ctr'>('newest');

  const [items, setItems] = useState<StudioTrackSummary[]>([]);
  const [nextCursor, setNextCursor] = useState<ContentKeysetCursor | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const [deleteTargets, setDeleteTargets] = useState<StudioTrackSummary[]>([]);
  const [deleting, setDeleting] = useState(false);

  const [editingTrack, setEditingTrack] = useState<StudioTrackSummary | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editCategory, setEditCategory] = useState('naat');
  const [editLang, setEditLang] = useState('ur');
  const [editVisibility, setEditVisibility] = useState<'public' | 'unlisted' | 'private'>('public');
  const [savingEdit, setSavingEdit] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Debounced search (250ms)
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchInput), 250);
    return () => clearTimeout(t);
  }, [searchInput]);

  const loadFirstPage = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await fetchCreatorContentPage({
      creatorId,
      search: debouncedSearch,
      visibility: visibilityFilter,
      mediaType: typeFilter,
      status: statusFilter,
      sort: sortBy,
      cursor: null,
      limit: 25,
    });
    if (!res.ok || !res.data) {
      setError(res.error || 'Could not load content');
    } else {
      setItems(res.data.items);
      setNextCursor(res.data.nextCursor);
      setHasMore(res.data.hasMore);
      setSelectedIds(new Set());
    }
    setLoading(false);
  }, [creatorId, debouncedSearch, visibilityFilter, typeFilter, statusFilter, sortBy]);

  useEffect(() => {
    void loadFirstPage();
  }, [loadFirstPage]);

  const loadNextPage = async () => {
    if (!hasMore || !nextCursor || loadingMore) return;
    setLoadingMore(true);
    const res = await fetchCreatorContentPage({
      creatorId,
      search: debouncedSearch,
      visibility: visibilityFilter,
      mediaType: typeFilter,
      status: statusFilter,
      sort: sortBy,
      cursor: nextCursor,
      limit: 25,
    });
    if (res.ok && res.data) {
      setItems((prev) => [...prev, ...res.data!.items]);
      setNextCursor(res.data.nextCursor);
      setHasMore(res.data.hasMore);
    }
    setLoadingMore(false);
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === items.length && items.length > 0) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(items.map((i) => i.id)));
    }
  };

  const handleInlineVisibility = async (
    trackId: string,
    visibility: 'public' | 'unlisted' | 'private'
  ) => {
    const prevItems = items;
    setItems((cur) => cur.map((it) => (it.id === trackId ? { ...it, visibility } : it)));
    const res = await updateTracksVisibility([trackId], visibility, creatorId);
    if (!res.ok) {
      setItems(prevItems);
      setError(res.error || 'Could not update visibility');
    } else {
      setNotice(`Visibility set to ${visibility}`);
      setTimeout(() => setNotice(null), 2400);
    }
  };

  const handleBulkVisibility = async (visibility: 'public' | 'unlisted' | 'private') => {
    const ids = Array.from(selectedIds);
    if (!ids.length) return;
    setBulkBusy(true);
    const prevItems = items;
    setItems((cur) => cur.map((it) => (selectedIds.has(it.id) ? { ...it, visibility } : it)));
    const res = await updateTracksVisibility(ids, visibility, creatorId);
    if (!res.ok) {
      setItems(prevItems);
      setError(res.error || 'Bulk visibility update failed');
    } else {
      setSelectedIds(new Set());
      setNotice(`${ids.length} track(s) set to ${visibility}`);
      setTimeout(() => setNotice(null), 2400);
    }
    setBulkBusy(false);
  };

  const confirmDelete = async () => {
    if (!deleteTargets.length) return;
    setDeleting(true);
    const ids = deleteTargets.map((t) => t.id);
    const res = await deleteCreatorTracks(ids, accessToken, creatorId);
    if (!res.ok) {
      setError(res.error || 'Delete failed');
    } else {
      const idSet = new Set(ids);
      setItems((cur) => cur.filter((it) => !idSet.has(it.id)));
      setSelectedIds((prev) => {
        const next = new Set(prev);
        ids.forEach((id) => next.delete(id));
        return next;
      });
      setDeleteTargets([]);
      setNotice(`Deleted ${ids.length} track(s)`);
      setTimeout(() => setNotice(null), 2400);
    }
    setDeleting(false);
  };

  const openEditor = (track: StudioTrackSummary) => {
    setEditingTrack(track);
    setEditTitle(track.title);
    setEditDescription(track.description || '');
    setEditCategory(track.category_slug || 'naat');
    setEditLang(track.content_language || 'ur');
    setEditVisibility(track.visibility || 'public');
  };

  const saveEditor = async () => {
    if (!editingTrack || !editTitle.trim()) return;
    setSavingEdit(true);
    const patch = {
      title: editTitle.trim(),
      description: editDescription.trim(),
      category_slug: editCategory,
      content_language: editLang,
      visibility: editVisibility,
    };
    const res = await updateTrackMetadata(editingTrack.id, creatorId, patch);
    if (!res.ok) {
      setError(res.error || 'Could not save changes');
    } else {
      setItems((cur) => cur.map((it) => (it.id === editingTrack.id ? { ...it, ...patch } : it)));
      setEditingTrack(null);
      setNotice('Metadata saved');
      setTimeout(() => setNotice(null), 2400);
    }
    setSavingEdit(false);
  };

  const statusLabel = (s?: string) => {
    if (s === 'scanning') return 'Processing';
    if (s === 'under_review') return 'Review';
    if (s === 'rejected') return 'Rejected';
    return 'Live';
  };

  const selectStyle: React.CSSProperties = {
    height: 34,
    padding: '0 10px',
    borderRadius: 6,
    border: `1px solid ${palette.border}`,
    backgroundColor: palette.surface2,
    color: palette.textPrimary,
    fontSize: 12,
    fontWeight: 500,
    cursor: 'pointer',
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {/* Toolbar */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          backgroundColor: palette.surface1,
          border: `1px solid ${palette.border}`,
          borderRadius: 8,
          padding: 12,
        }}
      >
        <input
          type="search"
          aria-label="Search creator tracks"
          placeholder="Filter by title..."
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          style={{
            height: 34,
            minWidth: 220,
            flex: '1 1 220px',
            maxWidth: 340,
            padding: '0 12px',
            borderRadius: 6,
            border: `1px solid ${palette.border}`,
            backgroundColor: palette.surface2,
            color: palette.textPrimary,
            fontSize: 13,
          }}
        />
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <select
            aria-label="Filter visibility"
            value={visibilityFilter}
            onChange={(e) => setVisibilityFilter(e.target.value as any)}
            style={selectStyle}
          >
            <option value="all">Visibility: All</option>
            <option value="public">Public</option>
            <option value="unlisted">Unlisted</option>
            <option value="private">Private</option>
          </select>
          <select
            aria-label="Filter media type"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as any)}
            style={selectStyle}
          >
            <option value="all">Type: All</option>
            <option value="audio">Audio</option>
            <option value="video">Video</option>
            <option value="clip">Clip</option>
          </select>
          <select
            aria-label="Filter status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as any)}
            style={selectStyle}
          >
            <option value="all">Status: All</option>
            <option value="published">Published</option>
            <option value="processing">Processing</option>
            <option value="under_review">Under Review</option>
          </select>
          <select
            aria-label="Sort tracks"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as any)}
            style={selectStyle}
          >
            <option value="newest">Sort: Newest</option>
            <option value="views">Views</option>
            <option value="watch_time">Watch time</option>
            <option value="likes">Likes</option>
            <option value="ctr">CTR</option>
          </select>
        </div>
      </div>

      {notice ? (
        <div
          role="status"
          style={{
            padding: '8px 12px',
            borderRadius: 6,
            backgroundColor: palette.surface2,
            border: `1px solid ${palette.borderStrong}`,
            color: palette.textPrimary,
            fontSize: 12,
          }}
        >
          {notice}
        </div>
      ) : null}

      {error ? (
        <div
          role="alert"
          style={{
            padding: '10px 14px',
            borderRadius: 6,
            backgroundColor: palette.surface1,
            border: `1px solid ${palette.borderStrong}`,
            color: palette.negative,
            fontSize: 13,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadFirstPage()}
            style={{ ...selectStyle, height: 30 }}
          >
            Retry
          </button>
        </div>
      ) : null}

      {/* Bulk Action Bar */}
      {selectedIds.size > 0 ? (
        <div
          role="region"
          aria-label="Bulk actions"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            padding: '10px 14px',
            borderRadius: 8,
            backgroundColor: palette.surface2,
            border: `1px solid ${palette.borderStrong}`,
          }}
        >
          <span style={{ fontSize: 13, fontWeight: 600, color: palette.textPrimary, fontVariantNumeric: 'tabular-nums' }}>
            {selectedIds.size} selected
          </span>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              disabled={bulkBusy}
              onClick={() => void handleBulkVisibility('public')}
              style={selectStyle}
            >
              Set Public
            </button>
            <button
              type="button"
              disabled={bulkBusy}
              onClick={() => void handleBulkVisibility('unlisted')}
              style={selectStyle}
            >
              Set Unlisted
            </button>
            <button
              type="button"
              disabled={bulkBusy}
              onClick={() => void handleBulkVisibility('private')}
              style={selectStyle}
            >
              Set Private
            </button>
            <button
              type="button"
              disabled={bulkBusy}
              onClick={() => setDeleteTargets(items.filter((i) => selectedIds.has(i.id)))}
              style={{ ...selectStyle, color: palette.negative, borderColor: palette.negative }}
            >
              Delete Selected
            </button>
          </div>
        </div>
      ) : null}

      {/* High-Density Content Table */}
      <div
        style={{
          backgroundColor: palette.surface1,
          border: `1px solid ${palette.border}`,
          borderRadius: 8,
          overflowX: 'auto',
        }}
      >
        <table
          style={{
            width: '100%',
            borderCollapse: 'collapse',
            fontSize: 13,
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          <thead>
            <tr style={{ borderBottom: `1px solid ${palette.border}`, color: palette.textSecondary, fontSize: 12 }}>
              <th style={{ width: 38, padding: '10px 12px', textAlign: 'center' }}>
                <input
                  type="checkbox"
                  aria-label="Select all tracks"
                  checked={items.length > 0 && selectedIds.size === items.length}
                  onChange={toggleSelectAll}
                />
              </th>
              <th style={{ textAlign: 'left', padding: '10px 12px', fontWeight: 500 }}>Track</th>
              <th style={{ textAlign: 'left', padding: '10px 10px', fontWeight: 500 }}>Visibility</th>
              <th style={{ textAlign: 'left', padding: '10px 10px', fontWeight: 500 }}>Status</th>
              <th style={{ textAlign: 'left', padding: '10px 10px', fontWeight: 500 }}>Published</th>
              <th style={{ textAlign: 'right', padding: '10px 10px', fontWeight: 500 }}>Views</th>
              <th style={{ textAlign: 'right', padding: '10px 10px', fontWeight: 500 }}>Watch time</th>
              <th style={{ textAlign: 'right', padding: '10px 10px', fontWeight: 500 }}>Likes / Saves</th>
              <th style={{ textAlign: 'right', padding: '10px 14px', fontWeight: 500 }}>CTR</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              [0, 1, 2, 3, 4].map((idx) => (
                <tr key={idx} style={{ borderBottom: `1px solid ${palette.border}` }}>
                  <td colSpan={9} style={{ padding: '12px 14px' }}>
                    <div style={{ height: 22, backgroundColor: palette.surface2, borderRadius: 4 }} />
                  </td>
                </tr>
              ))
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={9} style={{ padding: 28, textAlign: 'center', color: palette.textMuted }}>
                  No tracks match current filters
                </td>
              </tr>
            ) : (
              items.map((item) => (
                <tr
                  key={item.id}
                  style={{
                    borderBottom: `1px solid ${palette.border}`,
                    backgroundColor: selectedIds.has(item.id) ? palette.surface2 : 'transparent',
                    transition: `background-color ${STUDIO_MOTION}`,
                  }}
                >
                  <td style={{ padding: '10px 12px', textAlign: 'center' }}>
                    <input
                      type="checkbox"
                      aria-label={`Select ${item.title}`}
                      checked={selectedIds.has(item.id)}
                      onChange={() => toggleSelect(item.id)}
                    />
                  </td>
                  <td style={{ padding: '10px 12px', minWidth: 260 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      {item.cover_url ? (
                        <img
                          src={item.cover_url}
                          alt=""
                          referrerPolicy="no-referrer"
                          style={{ width: 40, height: 40, borderRadius: 4, objectFit: 'cover', flexShrink: 0 }}
                        />
                      ) : (
                        <div
                          style={{
                            width: 40,
                            height: 40,
                            borderRadius: 4,
                            backgroundColor: palette.surface2,
                            border: `1px solid ${palette.border}`,
                            flexShrink: 0,
                          }}
                        />
                      )}
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div
                          dir="auto"
                          style={{
                            color: palette.textPrimary,
                            fontWeight: 500,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                            ...getTitleTypographyStyle(item.title),
                          }}
                        >
                          {item.title}
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 3, fontSize: 11 }}>
                          <span style={{ color: palette.textMuted }}>{formatStudioDuration(item.duration_sec)}</span>
                          <button
                            type="button"
                            onClick={() => onOpenTrackAnalytics(item.id)}
                            style={{ background: 'none', border: 'none', padding: 0, color: palette.accent, cursor: 'pointer', fontSize: 11, fontWeight: 600 }}
                          >
                            Analytics
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditor(item)}
                            style={{ background: 'none', border: 'none', padding: 0, color: palette.textSecondary, cursor: 'pointer', fontSize: 11 }}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenPublicTrack(item.id)}
                            style={{ background: 'none', border: 'none', padding: 0, color: palette.textSecondary, cursor: 'pointer', fontSize: 11 }}
                          >
                            Open
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTargets([item])}
                            style={{ background: 'none', border: 'none', padding: 0, color: palette.negative, cursor: 'pointer', fontSize: 11 }}
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    </div>
                  </td>
                  <td style={{ padding: '10px 10px' }}>
                    <select
                      aria-label={`Visibility for ${item.title}`}
                      value={item.visibility || 'public'}
                      onChange={(e) => void handleInlineVisibility(item.id, e.target.value as any)}
                      style={{ ...selectStyle, height: 28, fontSize: 12 }}
                    >
                      <option value="public">Public</option>
                      <option value="unlisted">Unlisted</option>
                      <option value="private">Private</option>
                    </select>
                  </td>
                  <td style={{ padding: '10px 10px', color: palette.textSecondary, fontSize: 12 }}>
                    {statusLabel(item.moderation_status)}
                  </td>
                  <td style={{ padding: '10px 10px', color: palette.textSecondary, fontSize: 12, whiteSpace: 'nowrap' }}>
                    {item.created_at ? item.created_at.slice(0, 10) : '—'}
                  </td>
                  <td style={{ padding: '10px 10px', textAlign: 'right', color: palette.textPrimary }}>
                    {formatStudioInt(item.views)}
                  </td>
                  <td style={{ padding: '10px 10px', textAlign: 'right', color: palette.textSecondary }}>
                    {formatStudioHours(item.watch_seconds)} hrs
                  </td>
                  <td style={{ padding: '10px 10px', textAlign: 'right', color: palette.textSecondary }}>
                    {formatStudioInt(item.likes)} / {formatStudioInt(item.saves)}
                  </td>
                  <td style={{ padding: '10px 14px', textAlign: 'right', color: palette.textSecondary }}>
                    {item.ctr_pct.toFixed(1)}%
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>

        {hasMore ? (
          <div style={{ padding: 12, borderTop: `1px solid ${palette.border}`, textAlign: 'center' }}>
            <button
              type="button"
              disabled={loadingMore}
              onClick={() => void loadNextPage()}
              style={{ ...selectStyle, padding: '0 16px' }}
            >
              {loadingMore ? 'Loading...' : 'Load more'}
            </button>
          </div>
        ) : null}
      </div>

      {/* Inline Metadata Slide-Over Drawer */}
      {editingTrack ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Edit track metadata"
          onClick={() => setEditingTrack(null)}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(0,0,0,0.6)',
            zIndex: 1200,
            display: 'flex',
            justifyContent: 'flex-end',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: 'min(420px, 100vw)',
              height: '100%',
              backgroundColor: palette.surface1,
              borderLeft: `1px solid ${palette.borderStrong}`,
              padding: 20,
              display: 'flex',
              flexDirection: 'column',
              gap: 14,
              overflowY: 'auto',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, fontSize: 15, fontWeight: 600, color: palette.textPrimary }}>
                Edit track
              </h3>
              <button
                type="button"
                aria-label="Close editor"
                onClick={() => setEditingTrack(null)}
                style={{ ...selectStyle, width: 32, padding: 0 }}
              >
                ×
              </button>
            </div>

            <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, color: palette.textSecondary }}>
              <span>Title</span>
              <input
                dir="auto"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                style={{ ...selectStyle, height: 38, cursor: 'text', ...getTitleTypographyStyle(editTitle) }}
              />
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, color: palette.textSecondary }}>
              <span>Description</span>
              <textarea
                dir="auto"
                rows={4}
                value={editDescription}
                onChange={(e) => setEditDescription(e.target.value)}
                style={{
                  padding: 10,
                  borderRadius: 6,
                  border: `1px solid ${palette.border}`,
                  backgroundColor: palette.surface2,
                  color: palette.textPrimary,
                  fontSize: 13,
                  resize: 'vertical',
                }}
              />
            </label>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, color: palette.textSecondary }}>
                <span>Category</span>
                <select value={editCategory} onChange={(e) => setEditCategory(e.target.value)} style={selectStyle}>
                  {CATEGORIES.map((c) => (
                    <option key={c.slug} value={c.slug}>{c.label}</option>
                  ))}
                </select>
              </label>

              <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, color: palette.textSecondary }}>
                <span>Content language</span>
                <select value={editLang} onChange={(e) => setEditLang(e.target.value)} style={selectStyle}>
                  {LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code}>{l.label}</option>
                  ))}
                </select>
              </label>
            </div>

            <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, color: palette.textSecondary }}>
              <span>Visibility</span>
              <select
                value={editVisibility}
                onChange={(e) => setEditVisibility(e.target.value as any)}
                style={selectStyle}
              >
                <option value="public">Public</option>
                <option value="unlisted">Unlisted</option>
                <option value="private">Private</option>
              </select>
            </label>

            <div style={{ marginTop: 'auto', display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button type="button" onClick={() => setEditingTrack(null)} style={selectStyle}>
                Cancel
              </button>
              <button
                type="button"
                disabled={savingEdit || !editTitle.trim()}
                onClick={() => void saveEditor()}
                style={{
                  ...selectStyle,
                  backgroundColor: palette.accent,
                  color: palette.accentOn,
                  borderColor: palette.accent,
                  padding: '0 16px',
                  fontWeight: 600,
                }}
              >
                {savingEdit ? 'Saving...' : 'Save'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Explicit Destructive Delete Confirmation Modal */}
      {deleteTargets.length > 0 ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Confirm permanent deletion"
          onClick={() => !deleting && setDeleteTargets([])}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(0,0,0,0.65)',
            zIndex: 1300,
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
              maxWidth: 440,
              backgroundColor: palette.surface1,
              border: `1px solid ${palette.borderStrong}`,
              borderRadius: 8,
              padding: 20,
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
          >
            <h3 style={{ margin: 0, fontSize: 15, fontWeight: 600, color: palette.textPrimary }}>
              Permanently delete {deleteTargets.length === 1 ? 'track' : `${deleteTargets.length} tracks`}?
            </h3>
            <div style={{ fontSize: 13, color: palette.textSecondary, lineHeight: 1.5 }}>
              This permanently removes the media file(s) from Cloudflare R2 storage and deletes all database records. This cannot be undone.
            </div>
            <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12, color: palette.textPrimary, maxHeight: 140, overflowY: 'auto' }}>
              {deleteTargets.map((t) => (
                <li key={t.id} dir="auto" style={getTitleTypographyStyle(t.title)}>
                  {t.title}
                </li>
              ))}
            </ul>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 6 }}>
              <button type="button" disabled={deleting} onClick={() => setDeleteTargets([])} style={selectStyle}>
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void confirmDelete()}
                style={{
                  ...selectStyle,
                  backgroundColor: palette.negative,
                  color: '#FFFFFF',
                  borderColor: palette.negative,
                  padding: '0 14px',
                  fontWeight: 600,
                }}
              >
                {deleting ? 'Deleting...' : 'Delete permanently'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
};
