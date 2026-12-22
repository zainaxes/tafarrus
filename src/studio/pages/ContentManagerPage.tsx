import React, { useCallback, useEffect, useState } from 'react';
import {
  deleteCreatorTracks,
  fetchCreatorContentPage,
  updateTrackMetadata,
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
import { SolarIcon } from '../../components/icons/SolarIcons';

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
  const [typeFilter, setTypeFilter] = useState<'all' | 'audio' | 'video' | 'clip'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'published' | 'processing' | 'under_review' | 'rejected'>('all');
  const [sortBy, setSortBy] = useState<'newest' | 'views' | 'watch_time' | 'likes' | 'ctr'>('newest');

  const [items, setItems] = useState<StudioTrackSummary[]>([]);
  const [nextCursor, setNextCursor] = useState<ContentKeysetCursor | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [deleteTargets, setDeleteTargets] = useState<StudioTrackSummary[]>([]);
  const [deleting, setDeleting] = useState(false);

  const [editingTrack, setEditingTrack] = useState<StudioTrackSummary | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editCategory, setEditCategory] = useState('naat');
  const [editLang, setEditLang] = useState('ur');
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
  }, [creatorId, debouncedSearch, typeFilter, statusFilter, sortBy]);

  useEffect(() => {
    void loadFirstPage();
  }, [loadFirstPage]);

  const loadNextPage = async () => {
    if (!hasMore || !nextCursor || loadingMore) return;
    setLoadingMore(true);
    const res = await fetchCreatorContentPage({
      creatorId,
      search: debouncedSearch,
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
    setEditCategory(track.category_slug || 'naat');
    setEditLang(track.content_language || 'ur');
  };

  const saveEditor = async () => {
    if (!editingTrack || !editTitle.trim()) return;
    setSavingEdit(true);
    const patch = {
      title: editTitle.trim(),
      category_slug: editCategory,
      content_language: editLang,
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

  const formatLabel = (fmt?: string) => {
    if (fmt === 'video') return 'Video';
    if (fmt === 'clip') return 'Clip';
    return 'Audio';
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
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Toolbar */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
        }}
      >
        <div style={{ position: 'relative', minWidth: 220, flex: '1 1 220px', maxWidth: 340 }}>
          <span
            style={{
              position: 'absolute',
              left: 11,
              top: '50%',
              transform: 'translateY(-50%)',
              color: palette.textMuted,
              display: 'inline-flex',
              pointerEvents: 'none',
            }}
          >
            <SolarIcon name="search" weight="LineDuotone" size={15} color="currentColor" />
          </span>
          <input
            type="search"
            aria-label="Search creator tracks"
            placeholder="Search tracks..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            style={{
              height: 36,
              width: '100%',
              padding: '0 12px 0 34px',
              borderRadius: 8,
              border: `1px solid ${palette.border}`,
              backgroundColor: palette.surface1,
              color: palette.textPrimary,
              fontSize: 13,
              boxSizing: 'border-box',
            }}
          />
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <select
            aria-label="Filter media type"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as any)}
            style={{ ...selectStyle, height: 36, borderRadius: 8, backgroundColor: palette.surface1 }}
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
            style={{ ...selectStyle, height: 36, borderRadius: 8, backgroundColor: palette.surface1 }}
          >
            <option value="all">Status: All</option>
            <option value="published">Live</option>
            <option value="processing">Processing</option>
            <option value="under_review">Review</option>
            <option value="rejected">Rejected</option>
          </select>
          <select
            aria-label="Sort tracks"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as any)}
            style={{ ...selectStyle, height: 36, borderRadius: 8, backgroundColor: palette.surface1 }}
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
            padding: '8px 0 12px',
            borderBottom: `1px solid ${palette.borderStrong}`,
            color: palette.textPrimary,
            fontSize: 13,
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
          }}
        >
          <SolarIcon name="check-circle" weight="BoldDuotone" size={16} color="currentColor" />
          <span>{notice}</span>
        </div>
      ) : null}

      {error ? (
        <div
          role="alert"
          style={{
            padding: '10px 0 12px',
            borderBottom: `1px solid ${palette.borderStrong}`,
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
            style={{ ...selectStyle, height: 30, borderRadius: 9999, backgroundColor: 'transparent' }}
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
          }}
        >
          <span style={{ fontSize: 13, fontWeight: 600, color: palette.textPrimary, fontVariantNumeric: 'tabular-nums' }}>
            {selectedIds.size} selected
          </span>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => setSelectedIds(new Set())}
              style={{ ...selectStyle, border: 'none', backgroundColor: 'transparent', color: palette.textSecondary }}
            >
              Clear
            </button>
            <button
              type="button"
              onClick={() => setDeleteTargets(items.filter((i) => selectedIds.has(i.id)))}
              style={{ ...selectStyle, backgroundColor: palette.accent, color: palette.accentOn, borderColor: palette.accent, borderRadius: 9999, padding: '0 14px', fontWeight: 600 }}
            >
              Delete selected
            </button>
          </div>
        </div>
      ) : null}

      {/* High-Density Open Content Table (horizontal hairlines only, zero outer card) */}
      <div style={{ overflowX: 'auto' }}>
        <table
          style={{
            width: '100%',
            borderCollapse: 'collapse',
            fontSize: 13,
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          <thead>
            <tr style={{ borderBottom: `1px solid ${palette.border}`, color: palette.textMuted, fontSize: 12 }}>
              <th style={{ width: 38, padding: '12px 8px 12px 0', textAlign: 'left' }}>
                <input
                  type="checkbox"
                  aria-label="Select all tracks"
                  checked={items.length > 0 && selectedIds.size === items.length}
                  onChange={toggleSelectAll}
                />
              </th>
              <th style={{ textAlign: 'left', padding: '12px 12px', fontWeight: 500 }}>Track</th>
              <th style={{ textAlign: 'left', padding: '12px 12px', fontWeight: 500, width: 84 }}>Format</th>
              <th style={{ textAlign: 'left', padding: '12px 12px', fontWeight: 500, width: 96 }}>Status</th>
              <th style={{ textAlign: 'left', padding: '12px 12px', fontWeight: 500, width: 104 }}>Published</th>
              <th style={{ textAlign: 'right', padding: '12px 12px', fontWeight: 500, width: 84 }}>Views</th>
              <th style={{ textAlign: 'right', padding: '12px 12px', fontWeight: 500, width: 98 }}>Watch time</th>
              <th style={{ textAlign: 'right', padding: '12px 12px', fontWeight: 500, width: 112 }}>Likes / Saves</th>
              <th style={{ textAlign: 'right', padding: '12px 0 12px 12px', fontWeight: 500, width: 70 }}>CTR</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              [0, 1, 2, 3, 4].map((idx) => (
                <tr key={idx} style={{ borderBottom: `1px solid ${palette.border}` }}>
                  <td colSpan={9} style={{ padding: '12px 0' }}>
                    <div className="taffarus-shimmer" style={{ height: 22, borderRadius: 4 }} />
                  </td>
                </tr>
              ))
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={9} style={{ padding: '44px 0', textAlign: 'center', color: palette.textMuted }}>
                  No tracks match the current filters. Adjust your search or upload a new release.
                </td>
              </tr>
            ) : (
              items.map((item) => (
                <tr
                  key={item.id}
                  className="studio-table-row"
                  style={{
                    borderBottom: `1px solid ${palette.border}`,
                    backgroundColor: selectedIds.has(item.id) ? palette.surface2 : 'transparent',
                    transition: `background-color ${STUDIO_MOTION}`,
                  }}
                >
                  <td style={{ padding: '12px 8px 12px 0', textAlign: 'left' }}>
                    <input
                      type="checkbox"
                      aria-label={`Select ${item.title}`}
                      checked={selectedIds.has(item.id)}
                      onChange={() => toggleSelect(item.id)}
                    />
                  </td>
                  <td style={{ padding: '12px 12px', minWidth: 260 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      {item.cover_url ? (
                        <img
                          src={item.cover_url}
                          alt=""
                          referrerPolicy="no-referrer"
                          style={{ width: 42, height: 42, borderRadius: 6, objectFit: 'cover', flexShrink: 0 }}
                        />
                      ) : (
                        <div
                          style={{
                            width: 42,
                            height: 42,
                            borderRadius: 6,
                            backgroundColor: palette.surface2,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            color: palette.textMuted,
                            flexShrink: 0,
                          }}
                        >
                          <SolarIcon name={item.content_format === 'video' ? 'videocam' : item.content_format === 'clip' ? 'film' : 'music'} weight="LineDuotone" size={18} color="currentColor" />
                        </div>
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
                        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 4, fontSize: 11.5 }}>
                          <span style={{ color: palette.textMuted }}>{formatStudioDuration(item.duration_sec)}</span>
                          <button
                            type="button"
                            onClick={() => onOpenTrackAnalytics(item.id)}
                            style={{ background: 'none', border: 'none', padding: 0, color: palette.textPrimary, cursor: 'pointer', fontSize: 11.5, fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 4 }}
                          >
                            <SolarIcon name="chart-square" weight="LineDuotone" size={13} color="currentColor" />
                            <span>Analytics</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditor(item)}
                            style={{ background: 'none', border: 'none', padding: 0, color: palette.textSecondary, cursor: 'pointer', fontSize: 11.5, display: 'inline-flex', alignItems: 'center', gap: 4 }}
                          >
                            <SolarIcon name="pen" weight="LineDuotone" size={13} color="currentColor" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenPublicTrack(item.id)}
                            style={{ background: 'none', border: 'none', padding: 0, color: palette.textSecondary, cursor: 'pointer', fontSize: 11.5, display: 'inline-flex', alignItems: 'center', gap: 4 }}
                          >
                            <SolarIcon name="external-link" weight="LineDuotone" size={13} color="currentColor" />
                            <span>Open</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTargets([item])}
                            style={{ background: 'none', border: 'none', padding: 0, color: palette.negative, cursor: 'pointer', fontSize: 11.5, display: 'inline-flex', alignItems: 'center', gap: 4 }}
                          >
                            <SolarIcon name="trash" weight="LineDuotone" size={13} color="currentColor" />
                            <span>Delete</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  </td>
                  <td style={{ padding: '12px 12px', color: palette.textSecondary, fontSize: 12.5 }}>
                    {formatLabel(item.content_format || item.media_type)}
                  </td>
                  <td style={{ padding: '12px 12px', fontSize: 12.5 }}>
                    <span
                      style={{
                        color: item.moderation_status === 'rejected' ? palette.textMuted : palette.textPrimary,
                        fontWeight: 500,
                      }}
                    >
                      {statusLabel(item.moderation_status)}
                    </span>
                  </td>
                  <td style={{ padding: '12px 12px', color: palette.textSecondary, fontSize: 12.5, whiteSpace: 'nowrap' }}>
                    {item.created_at ? item.created_at.slice(0, 10) : '—'}
                  </td>
                  <td style={{ padding: '12px 12px', textAlign: 'right', color: palette.textPrimary, fontWeight: 500 }}>
                    {formatStudioInt(item.views)}
                  </td>
                  <td style={{ padding: '12px 12px', textAlign: 'right', color: palette.textSecondary }}>
                    {formatStudioHours(item.watch_seconds)} hrs
                  </td>
                  <td style={{ padding: '12px 12px', textAlign: 'right', color: palette.textSecondary }}>
                    {formatStudioInt(item.likes)} / {formatStudioInt(item.saves)}
                  </td>
                  <td style={{ padding: '12px 0 12px 12px', textAlign: 'right', color: palette.textSecondary }}>
                    {item.ctr_pct.toFixed(1)}%
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>

        {hasMore ? (
          <div style={{ padding: '18px 0 4px', textAlign: 'center' }}>
            <button
              type="button"
              disabled={loadingMore}
              onClick={() => void loadNextPage()}
              style={{ ...selectStyle, padding: '0 20px', borderRadius: 9999, backgroundColor: 'transparent' }}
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
                style={{ background: 'transparent', border: 'none', color: palette.textSecondary, width: 32, height: 32, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
              >
                <SolarIcon name="close" weight="LineDuotone" size={20} color="currentColor" />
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
                <span>Language</span>
                <select value={editLang} onChange={(e) => setEditLang(e.target.value)} style={selectStyle}>
                  {LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code}>{l.label}</option>
                  ))}
                </select>
              </label>
            </div>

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
