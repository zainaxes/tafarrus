import React, { useCallback, useEffect, useRef, useState } from 'react';
import { REALTIME_CHANNELS } from '../../shared/telemetry';
import { creatorSupabase } from '../services/creatorService';
import { STUDIO_MOTION, type StudioPalette, STUDIO_DARK } from '../studio/studioTheme';

export interface NotificationItem {
  id: string;
  user_id: string;
  type: string;
  title: string;
  message: string;
  payload?: Record<string, any> | null;
  is_read: boolean;
  created_at: string;
}

export interface NotificationCenterProps {
  userId: string | null;
  palette?: StudioPalette;
  onNavigate?: (path: string) => void;
}

export function formatUnreadBadge(count: number): string {
  if (count <= 0) return '';
  return count > 99 ? '99+' : String(count);
}

/**
 * Phase 7 — Real-Time Cross-Device Notification Center
 *  - Subscribed to `user:notifications:{userId}` (`INSERT` & `UPDATE` on `user_notifications`).
 *  - Live unread count badge (`tabular-nums`, capped at `99+`).
 *  - Keyset pagination (`created_at, id`), `Mark all read`, individual mark-read + deep-link.
 */
export const NotificationCenter: React.FC<NotificationCenterProps> = ({
  userId,
  palette = STUDIO_DARK,
  onNavigate,
}) => {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const loadNotifications = useCallback(
    async (cursor?: { created_at: string; id: string } | null) => {
      if (!userId) return;
      setLoading(true);
      try {
        let q = creatorSupabase
          .from('user_notifications')
          .select('id,user_id,type,title,message,payload,is_read,created_at')
          .eq('user_id', userId)
          .order('created_at', { ascending: false })
          .order('id', { ascending: false })
          .limit(21);

        if (cursor) {
          q = q.or(
            `created_at.lt.${cursor.created_at},and(created_at.eq.${cursor.created_at},id.lt.${cursor.id})`
          );
        }

        const { data } = await q;
        const rows = Array.isArray(data) ? (data as NotificationItem[]) : [];
        const more = rows.length > 20;
        const page = more ? rows.slice(0, 20) : rows;
        setHasMore(more);

        if (cursor) {
          setItems((prev) => [...prev, ...page]);
        } else {
          setItems(page);
          const { count } = await creatorSupabase
            .from('user_notifications')
            .select('id', { count: 'exact', head: true })
            .eq('user_id', userId)
            .eq('is_read', false);
          setUnreadCount(Math.max(0, Number(count) || 0));
        }
      } catch {
        // leave current state
      } finally {
        setLoading(false);
      }
    },
    [userId]
  );

  // Initial load + Realtime subscription (`user:notifications:{userId}`)
  useEffect(() => {
    if (!userId) {
      setItems([]);
      setUnreadCount(0);
      return;
    }
    void loadNotifications(null);

    const ch = creatorSupabase
      .channel(REALTIME_CHANNELS.userNotifications(userId))
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'user_notifications',
          filter: `user_id=eq.${userId}`,
        },
        (payload: any) => {
          const next = payload?.new as NotificationItem | undefined;
          if (!next?.id) return;
          setItems((prev) => [next, ...prev.filter((i) => i.id !== next.id)].slice(0, 100));
          if (!next.is_read) {
            setUnreadCount((c) => c + 1);
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'user_notifications',
          filter: `user_id=eq.${userId}`,
        },
        (payload: any) => {
          const updated = payload?.new as NotificationItem | undefined;
          const prevRow = payload?.old as NotificationItem | undefined;
          if (!updated?.id) return;
          setItems((prev) => prev.map((i) => (i.id === updated.id ? { ...i, ...updated } : i)));
          if (prevRow && !prevRow.is_read && updated.is_read) {
            setUnreadCount((c) => Math.max(0, c - 1));
          } else if (prevRow && prevRow.is_read && !updated.is_read) {
            setUnreadCount((c) => c + 1);
          }
        }
      )
      .subscribe();

    return () => {
      void creatorSupabase.removeChannel(ch);
    };
  }, [userId, loadNotifications]);

  // Outside click close
  useEffect(() => {
    if (!open || typeof document === 'undefined') return;
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [open]);

  if (!userId) return null;

  const markAllRead = async () => {
    setUnreadCount(0);
    setItems((prev) => prev.map((i) => ({ ...i, is_read: true })));
    await creatorSupabase
      .from('user_notifications')
      .update({ is_read: true })
      .eq('user_id', userId)
      .eq('is_read', false);
  };

  const handleItemClick = async (item: NotificationItem) => {
    if (!item.is_read) {
      setUnreadCount((c) => Math.max(0, c - 1));
      setItems((prev) => prev.map((i) => (i.id === item.id ? { ...i, is_read: true } : i)));
      await creatorSupabase
        .from('user_notifications')
        .update({ is_read: true })
        .eq('id', item.id)
        .eq('user_id', userId);
    }

    setOpen(false);
    const trackId = item.payload?.track_id;
    if (trackId && onNavigate) {
      if (item.type === 'comment' || item.type === 'reply') {
        onNavigate(`/studio/community`);
      } else {
        onNavigate(`/track/${encodeURIComponent(String(trackId))}`);
      }
    }
  };

  const badge = formatUnreadBadge(unreadCount);

  return (
    <div ref={containerRef} style={{ position: 'relative' }}>
      <button
        type="button"
        className="studio-btn-subtle"
        aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ''}`}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        style={{
          position: 'relative',
          width: 32,
          height: 32,
          borderRadius: 7,
          border: `1px solid ${palette.border}`,
          backgroundColor: open ? palette.hover : palette.surface1,
          color: palette.textSecondary,
          cursor: 'pointer',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          transition: `background-color ${STUDIO_MOTION}`,
        }}
      >
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 0 1-3.46 0" />
        </svg>
        {badge ? (
          <span
            style={{
              position: 'absolute',
              top: -4,
              right: -4,
              minWidth: 17,
              height: 17,
              padding: '0 4px',
              borderRadius: 9,
              backgroundColor: palette.accent,
              color: palette.accentOn,
              fontSize: 10,
              fontWeight: 700,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {badge}
          </span>
        ) : null}
      </button>

      {open ? (
        <div
          role="dialog"
          aria-label="Notifications"
          style={{
            position: 'absolute',
            top: 42,
            right: 0,
            width: 'min(360px, calc(100vw - 24px))',
            maxHeight: 440,
            backgroundColor: palette.surface1,
            border: `1px solid ${palette.borderStrong}`,
            borderRadius: 8,
            zIndex: 1400,
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              padding: '10px 14px',
              borderBottom: `1px solid ${palette.border}`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <span style={{ fontSize: 13, fontWeight: 600, color: palette.textPrimary }}>
              Notifications
            </span>
            {unreadCount > 0 ? (
              <button
                type="button"
                onClick={() => void markAllRead()}
                style={{
                  background: 'none',
                  border: 'none',
                  color: palette.accent,
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Mark all read
              </button>
            ) : null}
          </div>

          <div style={{ overflowY: 'auto', flex: 1 }}>
            {items.length === 0 ? (
              <div style={{ padding: 24, textAlign: 'center', fontSize: 12, color: palette.textMuted }}>
                {loading ? 'Loading...' : 'No notifications'}
              </div>
            ) : (
              items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => void handleItemClick(item)}
                  style={{
                    width: '100%',
                    textAlign: 'left',
                    padding: '10px 14px',
                    border: 'none',
                    borderBottom: `1px solid ${palette.border}`,
                    backgroundColor: item.is_read ? 'transparent' : palette.surface2,
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 3,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <span style={{ fontSize: 12, fontWeight: 600, color: palette.textPrimary }}>
                      {item.title}
                    </span>
                    <span style={{ fontSize: 11, color: palette.textMuted, fontVariantNumeric: 'tabular-nums' }}>
                      {item.created_at?.slice(0, 10)}
                    </span>
                  </div>
                  <div dir="auto" style={{ fontSize: 12, color: palette.textSecondary, lineHeight: 1.45 }}>
                    {item.message}
                  </div>
                </button>
              ))
            )}
            {hasMore && items.length > 0 ? (
              <div style={{ padding: 10, textAlign: 'center' }}>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => {
                    const last = items[items.length - 1];
                    void loadNotifications({ created_at: last.created_at, id: last.id });
                  }}
                  style={{
                    height: 28,
                    padding: '0 12px',
                    borderRadius: 6,
                    border: `1px solid ${palette.border}`,
                    backgroundColor: palette.surface2,
                    color: palette.textPrimary,
                    fontSize: 12,
                    cursor: 'pointer',
                  }}
                >
                  Load older
                </button>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
};
