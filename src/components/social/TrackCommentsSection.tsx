import React, { useCallback, useEffect, useState } from 'react';
import { creatorSupabase } from '../../services/creatorService';
import { parseCommentSegments } from '../../utils/commentParser';
import { getTitleTypographyStyle, type StudioPalette } from '../../studio/studioTheme';

const THEME_AWARE_COMMENTS_PALETTE: StudioPalette = {
  mode: 'dark',
  canvas: 'var(--taffarus-bg-canvas, #121212)',
  sidebar: 'var(--taffarus-bg-sidebar, #0A0B0C)',
  surface1: 'var(--taffarus-bg-editorial, #181818)',
  surface2: 'var(--taffarus-bg-elevated, #242424)',
  hover: 'var(--taffarus-bg-surface-hover, #2A2A2A)',
  border: 'var(--taffarus-border-subtle, rgba(128,128,128,0.16))',
  borderStrong: 'var(--taffarus-border-strong, rgba(128,128,128,0.28))',
  textPrimary: 'var(--taffarus-text-primary, #FFFFFF)',
  textSecondary: 'var(--taffarus-text-secondary, #B3B3B3)',
  textMuted: 'var(--taffarus-text-subdued, #7A7A7A)',
  accent: 'var(--taffarus-accent-primary, #FFFFFF)',
  accentOn: 'var(--taffarus-accent-on-primary, #000000)',
  positive: 'var(--taffarus-text-primary, #FFFFFF)',
  negative: 'var(--taffarus-text-secondary, #B3B3B3)',
  chartGrid: 'rgba(128, 128, 128, 0.12)',
  chartCompare: '#8A8A8A',
  fontSans: "var(--font-sans, 'Inter', -apple-system, BlinkMacSystemFont, sans-serif)",
  fontArabic: "'Amiri Quran', 'Noto Naskh Arabic', serif",
  fontUrdu: "'Noto Nastaliq Urdu', 'Jameel Noori Nastaleeq', serif",
};

export interface TrackCommentRow {
  id: string;
  track_id: string;
  user_id: string;
  parent_id: string | null;
  body: string;
  author_name?: string | null;
  status: string;
  is_pinned: boolean;
  is_creator_hearted: boolean;
  created_at: string;
}

export interface TrackCommentsSectionProps {
  trackId: string;
  trackOwnerId?: string | null;
  currentUserId?: string | null;
  palette?: StudioPalette;
  onSeekToSecond?: (sec: number) => void;
}

/**
 * Phase 7 — Live Threaded Comments Section
 *  - Subscribed to `track_comments` via Supabase Realtime (INSERT/UPDATE/DELETE).
 *  - 1-level nested replies (`parent_id`), clickable `MM:SS` timestamps (zero HTML injection),
 *    keyset pagination, RTL `dir="auto"` + Nastaleeq `line-height >= 2.2`.
 *  - Creator controls (verified server-side): Atomic Pin/Unpin, Heart, Hide/Remove, Block User.
 */
export const TrackCommentsSection: React.FC<TrackCommentsSectionProps> = ({
  trackId,
  trackOwnerId,
  currentUserId,
  palette = THEME_AWARE_COMMENTS_PALETTE,
  onSeekToSecond,
}) => {
  const [comments, setComments] = useState<TrackCommentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [hasMore, setHasMore] = useState(false);
  const [draft, setDraft] = useState('');
  const [replyParentId, setReplyParentId] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isCreatorOwner = Boolean(currentUserId && trackOwnerId && currentUserId === trackOwnerId);

  const loadComments = useCallback(
    async (cursor?: { created_at: string; id: string } | null) => {
      if (!trackId) return;
      if (!cursor) setLoading(true);
      try {
        let q = creatorSupabase
          .from('track_comments')
          .select('id,track_id,user_id,parent_id,body,status,is_pinned,is_creator_hearted,created_at')
          .eq('track_id', trackId)
          .eq('status', 'published')
          .order('is_pinned', { ascending: false })
          .order('created_at', { ascending: false })
          .order('id', { ascending: false })
          .limit(26);

        if (cursor) {
          q = q.or(
            `created_at.lt.${cursor.created_at},and(created_at.eq.${cursor.created_at},id.lt.${cursor.id})`
          );
        }

        const { data } = await q;
        const rows = Array.isArray(data) ? (data as TrackCommentRow[]) : [];
        setHasMore(rows.length > 25);
        const page = rows.length > 25 ? rows.slice(0, 25) : rows;
        setComments((prev) => (cursor ? [...prev, ...page] : page));
      } finally {
        setLoading(false);
      }
    },
    [trackId]
  );

  useEffect(() => {
    void loadComments(null);
    if (!trackId) return;

    const ch = creatorSupabase
      .channel(`track:comments:${trackId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'track_comments', filter: `track_id=eq.${trackId}` },
        (payload: any) => {
          if (payload.eventType === 'INSERT' && payload.new?.status === 'published') {
            const added = payload.new as TrackCommentRow;
            setComments((prev) => [added, ...prev.filter((c) => c.id !== added.id)]);
          } else if (payload.eventType === 'UPDATE' && payload.new) {
            const updated = payload.new as TrackCommentRow;
            setComments((prev) => {
              if (updated.status !== 'published') {
                return prev.filter((c) => c.id !== updated.id);
              }
              const exists = prev.some((c) => c.id === updated.id);
              const next = exists
                ? prev.map((c) => (c.id === updated.id ? { ...c, ...updated } : c))
                : [updated, ...prev];
              return [...next].sort((a, b) => Number(b.is_pinned) - Number(a.is_pinned));
            });
          } else if (payload.eventType === 'DELETE' && payload.old?.id) {
            setComments((prev) => prev.filter((c) => c.id !== payload.old.id));
          }
        }
      )
      .subscribe();

    return () => {
      void creatorSupabase.removeChannel(ch);
    };
  }, [trackId, loadComments]);

  const submitComment = async (parentId: string | null) => {
    const text = (parentId ? replyDraft : draft).trim();
    if (!text || !currentUserId) return;
    setSubmitting(true);
    setError(null);
    const { error: err } = await creatorSupabase.from('track_comments').insert({
      track_id: trackId,
      user_id: currentUserId,
      parent_id: parentId,
      body: text,
      status: 'published',
    });
    if (err) {
      setError(err.message || 'Could not post comment');
    } else if (parentId) {
      setReplyDraft('');
      setReplyParentId(null);
    } else {
      setDraft('');
    }
    setSubmitting(false);
  };

  const renderSafeBody = (body: string) => {
    const segments = parseCommentSegments(body);
    return (
      <div
        dir="auto"
        style={{
          fontSize: 13,
          color: palette.textPrimary,
          whiteSpace: 'pre-wrap',
          wordBreak: 'break-word',
          ...getTitleTypographyStyle(body),
        }}
      >
        {segments.map((seg, idx) =>
          seg.kind === 'timestamp' ? (
            <button
              key={idx}
              type="button"
              onClick={() => onSeekToSecond?.(seg.seconds)}
              style={{
                background: 'none',
                border: 'none',
                padding: 0,
                color: palette.accent,
                fontWeight: 600,
                cursor: 'pointer',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {seg.label}
            </button>
          ) : (
            <React.Fragment key={idx}>{seg.value}</React.Fragment>
          )
        )}
      </div>
    );
  };

  const topLevel = comments.filter((c) => !c.parent_id);
  const repliesByParent = new Map<string, TrackCommentRow[]>();
  for (const c of comments) {
    if (c.parent_id) {
      const list = repliesByParent.get(c.parent_id) ?? [];
      list.push(c);
      repliesByParent.set(c.parent_id, list);
    }
  }

  return (
    <section
      aria-label="Track comments"
      style={{
        backgroundColor: 'transparent',
        border: 'none',
        borderRadius: 0,
        padding: '8px 0',
        display: 'flex',
        flexDirection: 'column',
        gap: 16,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h3 style={{ margin: 0, fontSize: 14, fontWeight: 600, color: palette.textPrimary }}>
          Comments
        </h3>
        <span style={{ fontSize: 12, color: palette.textSecondary, fontVariantNumeric: 'tabular-nums' }}>
          {comments.length}
        </span>
      </div>

      {currentUserId ? (
        <div style={{ display: 'flex', gap: 8 }}>
          <input
            type="text"
            dir="auto"
            aria-label="Add a comment"
            placeholder="Add a comment (e.g. 03:45)..."
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void submitComment(null);
              }
            }}
            style={{
              flex: 1,
              height: 40,
              padding: '0 14px',
              borderRadius: 8,
              border: 'none',
              outline: 'none',
              backgroundColor: palette.surface2,
              color: palette.textPrimary,
              fontSize: 13,
            }}
          />
          <button
            type="button"
            disabled={submitting || !draft.trim()}
            onClick={() => void submitComment(null)}
            style={{
              height: 36,
              padding: '0 14px',
              borderRadius: 6,
              border: 'none',
              backgroundColor: palette.accent,
              color: palette.accentOn,
              fontSize: 12,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Post
          </button>
        </div>
      ) : null}

      {error ? (
        <div role="alert" style={{ fontSize: 12, color: palette.negative }}>
          {error}
        </div>
      ) : null}

      {loading ? (
        <div style={{ fontSize: 12, color: palette.textMuted }}>Loading comments...</div>
      ) : topLevel.length === 0 ? (
        <div style={{ fontSize: 12, color: palette.textMuted }}>No comments yet</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {topLevel.map((comment) => {
            const replies = repliesByParent.get(comment.id) ?? [];
            return (
              <div
                key={comment.id}
                style={{
                  borderBottom: 'none',
                  paddingBottom: 8,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11, color: palette.textSecondary }}>
                  <span style={{ color: palette.textPrimary, fontWeight: 600 }}>
                    {comment.author_name || comment.user_id.slice(0, 8)}
                  </span>
                  <span>·</span>
                  <span style={{ fontVariantNumeric: 'tabular-nums' }}>{comment.created_at.slice(0, 10)}</span>
                  {comment.is_pinned ? (
                    <>
                      <span>·</span>
                      <span style={{ color: palette.accent, fontWeight: 600 }}>Pinned</span>
                    </>
                  ) : null}
                  {comment.is_creator_hearted ? (
                    <>
                      <span>·</span>
                      <span style={{ color: palette.accent }}>Hearted</span>
                    </>
                  ) : null}
                </div>

                {renderSafeBody(comment.body)}

                <div style={{ display: 'flex', gap: 12, fontSize: 11 }}>
                  {currentUserId ? (
                    <button
                      type="button"
                      onClick={() => setReplyParentId(replyParentId === comment.id ? null : comment.id)}
                      style={{ background: 'none', border: 'none', padding: 0, color: palette.textSecondary, cursor: 'pointer' }}
                    >
                      Reply
                    </button>
                  ) : null}
                  {isCreatorOwner ? (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          void creatorSupabase.rpc('pin_track_comment', {
                            p_comment_id: comment.id,
                            p_creator_id: currentUserId,
                          })
                        }
                        style={{ background: 'none', border: 'none', padding: 0, color: palette.textSecondary, cursor: 'pointer' }}
                      >
                        {comment.is_pinned ? 'Unpin' : 'Pin'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void creatorSupabase.rpc('toggle_comment_heart', {
                            p_comment_id: comment.id,
                            p_creator_id: currentUserId,
                          })
                        }
                        style={{ background: 'none', border: 'none', padding: 0, color: palette.textSecondary, cursor: 'pointer' }}
                      >
                        {comment.is_creator_hearted ? 'Unheart' : 'Heart'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void creatorSupabase.rpc('moderate_track_comment', {
                            p_comment_id: comment.id,
                            p_status: 'hidden',
                            p_creator_id: currentUserId,
                          })
                        }
                        style={{ background: 'none', border: 'none', padding: 0, color: palette.negative, cursor: 'pointer' }}
                      >
                        Hide
                      </button>
                      {comment.user_id !== currentUserId ? (
                        <button
                          type="button"
                          onClick={() =>
                            void creatorSupabase.rpc('block_user_from_channel', {
                              p_blocked_user_id: comment.user_id,
                              p_creator_id: currentUserId,
                            })
                          }
                          style={{ background: 'none', border: 'none', padding: 0, color: palette.negative, cursor: 'pointer' }}
                        >
                          Block
                        </button>
                      ) : null}
                    </>
                  ) : null}
                </div>

                {replyParentId === comment.id ? (
                  <div style={{ display: 'flex', gap: 8, marginTop: 4, paddingLeft: 16 }}>
                    <input
                      type="text"
                      dir="auto"
                      aria-label="Write a reply"
                      placeholder="Write a reply..."
                      value={replyDraft}
                      onChange={(e) => setReplyDraft(e.target.value)}
                      style={{
                        flex: 1,
                        height: 34,
                        padding: '0 12px',
                        borderRadius: 8,
                        border: 'none',
                        outline: 'none',
                        backgroundColor: palette.surface2,
                        color: palette.textPrimary,
                        fontSize: 12,
                      }}
                    />
                    <button
                      type="button"
                      disabled={submitting || !replyDraft.trim()}
                      onClick={() => void submitComment(comment.id)}
                      style={{
                        height: 32,
                        padding: '0 12px',
                        borderRadius: 6,
                        border: 'none',
                        backgroundColor: palette.accent,
                        color: palette.accentOn,
                        fontSize: 12,
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      Reply
                    </button>
                  </div>
                ) : null}

                {replies.length > 0 ? (
                  <div
                    style={{
                      marginLeft: 18,
                      paddingLeft: 12,
                      borderLeft: 'none',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 10,
                      marginTop: 4,
                    }}
                  >
                    {replies.map((r) => (
                      <div key={r.id}>
                        <div style={{ fontSize: 11, color: palette.textSecondary, marginBottom: 2 }}>
                          <strong style={{ color: palette.textPrimary }}>{r.author_name || r.user_id.slice(0, 8)}</strong> · {r.created_at.slice(0, 10)}
                        </div>
                        {renderSafeBody(r.body)}
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}

      {hasMore && comments.length > 0 ? (
        <button
          type="button"
          onClick={() => {
            const last = comments[comments.length - 1];
            void loadComments({ created_at: last.created_at, id: last.id });
          }}
          style={{
            alignSelf: 'flex-start',
            height: 32,
            padding: '0 14px',
            borderRadius: 9999,
            border: 'none',
            backgroundColor: palette.surface2,
            color: palette.textPrimary,
            fontSize: 12,
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          Load more
        </button>
      ) : null}
    </section>
  );
};
