import React, { useCallback, useEffect, useState } from 'react';
import { creatorSupabase } from '../../services/creatorService';
import { parseCommentSegments } from '../../utils/commentParser';
import { getTitleTypographyStyle, STUDIO_MOTION, type StudioPalette } from '../studioTheme';
import { SolarIcon } from '../../components/icons/SolarIcons';

type CommunityTab = 'published' | 'unanswered' | 'held_for_review' | 'blocked';

interface InboxComment {
  id: string;
  track_id: string;
  track_title: string;
  track_cover_url: string | null;
  user_id: string;
  parent_id: string | null;
  body: string;
  status: string;
  is_pinned: boolean;
  is_creator_hearted: boolean;
  has_creator_reply: boolean;
  created_at: string;
}

interface BlockedUserRow {
  blocked_user_id: string;
  reason: string | null;
  created_at: string;
}

export interface CommunityPageProps {
  palette: StudioPalette;
  creatorId: string;
  onOpenTrackAnalytics: (trackId: string) => void;
}

export const CommunityPage: React.FC<CommunityPageProps> = ({
  palette,
  creatorId,
  onOpenTrackAnalytics,
}) => {
  const [tab, setTab] = useState<CommunityTab>('published');
  const [comments, setComments] = useState<InboxComment[]>([]);
  const [blockedUsers, setBlockedUsers] = useState<BlockedUserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [replyOpenId, setReplyOpenId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadInbox = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (tab === 'blocked') {
        const { data, error: err } = await creatorSupabase
          .from('creator_blocked_users')
          .select('blocked_user_id,reason,created_at')
          .eq('creator_id', creatorId)
          .order('created_at', { ascending: false })
          .limit(100);
        if (err) throw err;
        setBlockedUsers(Array.isArray(data) ? (data as BlockedUserRow[]) : []);
        setLoading(false);
        return;
      }

      // Fetch creator's track map first
      const { data: tracksData, error: trackErr } = await creatorSupabase
        .from('tracks')
        .select('id,title,cover_url')
        .eq('uploaded_by', creatorId)
        .limit(200);
      if (trackErr) throw trackErr;

      const trackMap = new Map<string, { title: string; cover_url: string | null }>();
      const trackIds: string[] = [];
      for (const t of tracksData || []) {
        trackMap.set(t.id, { title: t.title || 'Untitled', cover_url: t.cover_url || null });
        trackIds.push(t.id);
      }

      if (trackIds.length === 0) {
        setComments([]);
        setLoading(false);
        return;
      }

      const targetStatus = tab === 'held_for_review' ? 'held_for_review' : 'published';
      const { data: rawComments, error: cErr } = await creatorSupabase
        .from('track_comments')
        .select('id,track_id,user_id,parent_id,body,status,is_pinned,is_creator_hearted,created_at')
        .in('track_id', trackIds)
        .eq('status', targetStatus)
        .order('created_at', { ascending: false })
        .limit(100);
      if (cErr) throw cErr;

      const all = Array.isArray(rawComments) ? rawComments : [];
      const creatorRepliedParentIds = new Set<string>(
        all
          .filter((c: any) => c.parent_id && c.user_id === creatorId)
          .map((c: any) => String(c.parent_id))
      );

      let normalized: InboxComment[] = all
        .filter((c: any) => !c.parent_id)
        .map((c: any) => {
          const tInfo = trackMap.get(c.track_id);
          return {
            id: c.id,
            track_id: c.track_id,
            track_title: tInfo?.title || 'Track',
            track_cover_url: tInfo?.cover_url || null,
            user_id: c.user_id,
            parent_id: c.parent_id,
            body: c.body || '',
            status: c.status || 'published',
            is_pinned: Boolean(c.is_pinned),
            is_creator_hearted: Boolean(c.is_creator_hearted),
            has_creator_reply: creatorRepliedParentIds.has(c.id),
            created_at: c.created_at,
          };
        });

      if (tab === 'unanswered') {
        normalized = normalized.filter((c) => !c.has_creator_reply && c.user_id !== creatorId);
      }

      setComments(normalized);
    } catch (err: any) {
      setError(err?.message || 'Could not load community inbox');
    } finally {
      setLoading(false);
    }
  }, [creatorId, tab]);

  useEffect(() => {
    void loadInbox();
  }, [loadInbox]);

  const handleReply = async (comment: InboxComment) => {
    if (!replyText.trim()) return;
    setBusyId(comment.id);
    const { error: err } = await creatorSupabase.from('track_comments').insert({
      track_id: comment.track_id,
      user_id: creatorId,
      parent_id: comment.id,
      body: replyText.trim(),
      status: 'published',
    });
    if (!err) {
      setReplyText('');
      setReplyOpenId(null);
      if (tab === 'unanswered') {
        setComments((prev) => prev.filter((c) => c.id !== comment.id));
      } else {
        setComments((prev) =>
          prev.map((c) => (c.id === comment.id ? { ...c, has_creator_reply: true } : c))
        );
      }
    } else {
      setError(err.message);
    }
    setBusyId(null);
  };

  const handleHeart = async (comment: InboxComment) => {
    setBusyId(comment.id);
    const { error: err } = await creatorSupabase.rpc('toggle_comment_heart', {
      p_comment_id: comment.id,
      p_creator_id: creatorId,
    });
    if (!err) {
      setComments((prev) =>
        prev.map((c) =>
          c.id === comment.id ? { ...c, is_creator_hearted: !c.is_creator_hearted } : c
        )
      );
    }
    setBusyId(null);
  };

  const handlePin = async (comment: InboxComment) => {
    setBusyId(comment.id);
    const { error: err } = await creatorSupabase.rpc('pin_track_comment', {
      p_comment_id: comment.id,
      p_creator_id: creatorId,
    });
    if (!err) {
      const nextPinned = !comment.is_pinned;
      setComments((prev) =>
        prev.map((c) =>
          c.track_id === comment.track_id
            ? { ...c, is_pinned: c.id === comment.id ? nextPinned : false }
            : c
        )
      );
    }
    setBusyId(null);
  };

  const handleModerate = async (comment: InboxComment, status: 'published' | 'hidden') => {
    setBusyId(comment.id);
    const { error: err } = await creatorSupabase.rpc('moderate_track_comment', {
      p_comment_id: comment.id,
      p_status: status,
      p_creator_id: creatorId,
    });
    if (!err) {
      setComments((prev) => prev.filter((c) => c.id !== comment.id));
    }
    setBusyId(null);
  };

  const handleBlock = async (comment: InboxComment) => {
    setBusyId(comment.id);
    const { error: err } = await creatorSupabase.rpc('block_user_from_channel', {
      p_blocked_user_id: comment.user_id,
      p_creator_id: creatorId,
    });
    if (!err) {
      setComments((prev) => prev.filter((c) => c.user_id !== comment.user_id));
    }
    setBusyId(null);
  };

  const handleUnblock = async (blockedUserId: string) => {
    const { error: err } = await creatorSupabase
      .from('creator_blocked_users')
      .delete()
      .eq('creator_id', creatorId)
      .eq('blocked_user_id', blockedUserId);
    if (!err) {
      setBlockedUsers((prev) => prev.filter((u) => u.blocked_user_id !== blockedUserId));
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Moderation Tabs */}
      <div
        role="tablist"
        aria-label="Community inbox tabs"
        style={{ display: 'flex', gap: 4, borderBottom: `1px solid ${palette.border}`, flexWrap: 'wrap' }}
      >
        {(
          [
            { key: 'published', label: 'Published' },
            { key: 'unanswered', label: 'Unanswered' },
            { key: 'held_for_review', label: 'Held for Review' },
            { key: 'blocked', label: 'Blocked Users' },
          ] as const
        ).map((t) => {
          const active = tab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(t.key)}
              style={{
                height: 38,
                padding: '0 14px',
                border: 'none',
                borderBottom: active ? `2px solid ${palette.accent}` : '2px solid transparent',
                backgroundColor: 'transparent',
                color: active ? palette.textPrimary : palette.textSecondary,
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
                transition: `color ${STUDIO_MOTION}`,
              }}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {error ? (
        <div role="alert" style={{ padding: '10px 0 12px', borderBottom: `1px solid ${palette.borderStrong}`, color: palette.negative, fontSize: 13 }}>
          {error}
        </div>
      ) : null}

      {tab === 'blocked' ? (
        <div>
          {loading ? (
            <div style={{ padding: '20px 0', color: palette.textMuted, fontSize: 13 }}>Loading blocked users...</div>
          ) : blockedUsers.length === 0 ? (
            <div style={{ padding: '28px 0', textAlign: 'center', color: palette.textMuted, fontSize: 13 }}>
              No blocked users
            </div>
          ) : (
            blockedUsers.map((u) => (
              <div
                key={u.blocked_user_id}
                style={{
                  padding: '14px 0',
                  borderBottom: `1px solid ${palette.border}`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                }}
              >
                <div style={{ fontSize: 13, color: palette.textPrimary, fontVariantNumeric: 'tabular-nums' }}>
                  <div>User {u.blocked_user_id.slice(0, 12)}</div>
                  <div style={{ fontSize: 11.5, color: palette.textMuted }}>
                    Blocked {u.created_at.slice(0, 10)}{u.reason ? ` · ${u.reason}` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleUnblock(u.blocked_user_id)}
                  style={{
                    height: 32,
                    padding: '0 14px',
                    borderRadius: 9999,
                    border: `1px solid ${palette.borderStrong}`,
                    backgroundColor: 'transparent',
                    color: palette.textPrimary,
                    fontSize: 12,
                    fontWeight: 500,
                    cursor: 'pointer',
                  }}
                >
                  Unblock
                </button>
              </div>
            ))
          )}
        </div>
      ) : (
        <div>
          {loading ? (
            <div style={{ padding: '20px 0', color: palette.textMuted, fontSize: 13 }}>Loading comments...</div>
          ) : comments.length === 0 ? (
            <div style={{ padding: '32px 0', textAlign: 'center', color: palette.textMuted, fontSize: 13 }}>
              No comments in this queue
            </div>
          ) : (
            comments.map((c) => {
              const segments = parseCommentSegments(c.body);
              return (
                <div
                  key={c.id}
                  style={{
                    padding: '16px 0',
                    borderBottom: `1px solid ${palette.border}`,
                    display: 'grid',
                    gridTemplateColumns: '1fr auto',
                    gap: 16,
                    alignItems: 'start',
                  }}
                >
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: palette.textSecondary }}>
                      <strong style={{ color: palette.textPrimary }}>@{c.user_id.slice(0, 8)}</strong>
                      <span>·</span>
                      <span style={{ fontVariantNumeric: 'tabular-nums' }}>{c.created_at.slice(0, 10)}</span>
                      {c.is_pinned ? (
                        <span style={{ color: palette.textPrimary, fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                          <SolarIcon name="pin" weight="BoldDuotone" size={12} color="currentColor" /> Pinned
                        </span>
                      ) : null}
                      {c.is_creator_hearted ? (
                        <span style={{ color: palette.textPrimary, display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                          <SolarIcon name="heart" weight="BoldDuotone" size={12} color="currentColor" /> Hearted
                        </span>
                      ) : null}
                    </div>

                    <div dir="auto" style={{ fontSize: 13.5, color: palette.textPrimary, ...getTitleTypographyStyle(c.body) }}>
                      {segments.map((s, idx) =>
                        s.kind === 'timestamp' ? (
                          <span key={idx} style={{ color: palette.textPrimary, fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
                            {s.label}
                          </span>
                        ) : (
                          <React.Fragment key={idx}>{s.value}</React.Fragment>
                        )
                      )}
                    </div>

                    {/* Quick Actions with Solar Icons */}
                    <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginTop: 4, fontSize: 12 }}>
                      <button
                        type="button"
                        disabled={busyId === c.id}
                        onClick={() => setReplyOpenId(replyOpenId === c.id ? null : c.id)}
                        style={{ background: 'none', border: 'none', padding: 0, color: palette.textPrimary, fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                      >
                        <SolarIcon name="reply" weight="LineDuotone" size={14} color="currentColor" />
                        <span>Reply</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyId === c.id}
                        onClick={() => void handleHeart(c)}
                        style={{ background: 'none', border: 'none', padding: 0, color: palette.textSecondary, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                      >
                        <SolarIcon name="heart" weight={c.is_creator_hearted ? 'BoldDuotone' : 'LineDuotone'} size={14} color="currentColor" />
                        <span>{c.is_creator_hearted ? 'Unheart' : 'Heart'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyId === c.id}
                        onClick={() => void handlePin(c)}
                        style={{ background: 'none', border: 'none', padding: 0, color: palette.textSecondary, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                      >
                        <SolarIcon name="pin" weight={c.is_pinned ? 'BoldDuotone' : 'LineDuotone'} size={14} color="currentColor" />
                        <span>{c.is_pinned ? 'Unpin' : 'Pin'}</span>
                      </button>
                      {tab === 'held_for_review' ? (
                        <button
                          type="button"
                          disabled={busyId === c.id}
                          onClick={() => void handleModerate(c, 'published')}
                          style={{ background: 'none', border: 'none', padding: 0, color: palette.positive, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                        >
                          <SolarIcon name="check-circle" weight="LineDuotone" size={14} color="currentColor" />
                          <span>Approve</span>
                        </button>
                      ) : null}
                      <button
                        type="button"
                        disabled={busyId === c.id}
                        onClick={() => void handleModerate(c, 'hidden')}
                        style={{ background: 'none', border: 'none', padding: 0, color: palette.negative, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                      >
                        <SolarIcon name="eye" weight="LineDuotone" size={14} color="currentColor" />
                        <span>Hide</span>
                      </button>
                      {c.user_id !== creatorId ? (
                        <button
                          type="button"
                          disabled={busyId === c.id}
                          onClick={() => void handleBlock(c)}
                          style={{ background: 'none', border: 'none', padding: 0, color: palette.negative, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                        >
                          <SolarIcon name="forbidden" weight="LineDuotone" size={14} color="currentColor" />
                          <span>Block</span>
                        </button>
                      ) : null}
                    </div>

                    {replyOpenId === c.id ? (
                      <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                        <input
                          type="text"
                          dir="auto"
                          aria-label="Reply to comment"
                          placeholder="Write reply..."
                          value={replyText}
                          onChange={(e) => setReplyText(e.target.value)}
                          style={{
                            flex: 1,
                            height: 36,
                            padding: '0 12px',
                            borderRadius: 8,
                            border: `1px solid ${palette.borderStrong}`,
                            backgroundColor: palette.surface1,
                            color: palette.textPrimary,
                            fontSize: 13,
                          }}
                        />
                        <button
                          type="button"
                          disabled={busyId === c.id || !replyText.trim()}
                          onClick={() => void handleReply(c)}
                          style={{
                            height: 36,
                            padding: '0 18px',
                            borderRadius: 9999,
                            border: 'none',
                            backgroundColor: palette.accent,
                            color: palette.accentOn,
                            fontSize: 12.5,
                            fontWeight: 600,
                            cursor: 'pointer',
                          }}
                        >
                          Send
                        </button>
                      </div>
                    ) : null}
                  </div>

                  {/* Linked Track Reference (borderless hover wash) */}
                  <button
                    type="button"
                    className="studio-btn-subtle"
                    onClick={() => onOpenTrackAnalytics(c.track_id)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      maxWidth: 196,
                      background: 'transparent',
                      border: 'none',
                      borderRadius: 6,
                      padding: 6,
                      cursor: 'pointer',
                      textAlign: 'left',
                    }}
                  >
                    {c.track_cover_url ? (
                      <img
                        src={c.track_cover_url}
                        alt=""
                        referrerPolicy="no-referrer"
                        style={{ width: 32, height: 32, borderRadius: 4, objectFit: 'cover', flexShrink: 0 }}
                      />
                    ) : null}
                    <span
                      dir="auto"
                      style={{
                        fontSize: 12,
                        color: palette.textSecondary,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                        ...getTitleTypographyStyle(c.track_title),
                      }}
                    >
                      {c.track_title}
                    </span>
                  </button>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
};
