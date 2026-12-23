/**
 * Taffarus Global Notification Bell & Monochrome Popover Centre
 *
 * - Subtle 7px `#348888` ceramic teal unread dot (NEVER red!)
 * - Cleanly separated tabs: `My Ibadah` | `Creators & Activity`
 * - Zero cold-start OS permission prompts (contextual `Enable notifications` CTA only)
 * - 1-tap exact deep-link jump + "After Next Salah" snooze action
 */

import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import { Bell, CheckCheck, Clock, X } from 'lucide-react';
import { SolarIcon } from '../../components/icons/SolarIcons';
import { notificationEngine } from './NotificationEngine';
import { formatLocalTime } from './PrayerHijriEngine';
import './notifications.css';

interface GlobalNotificationBellProps {
  onNavigate?: (path: string) => void;
  onOpenSettings?: () => void;
}

export const GlobalNotificationBell: React.FC<GlobalNotificationBellProps> = ({
  onNavigate,
  onOpenSettings,
}) => {
  const [open, setOpen] = useState(false);
  const [worldTab, setWorldTab] = useState<'ibadah' | 'activity'>('ibadah');
  const rootRef = useRef<HTMLDivElement | null>(null);

  const snap = useSyncExternalStore(
    notificationEngine.subscribe,
    notificationEngine.getSnapshot,
    notificationEngine.getSnapshot
  );

  useEffect(() => {
    void notificationEngine.hydrate();
  }, []);

  useEffect(() => {
    if (!open || Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onDown);
    };
  }, [open]);

  const hasUnread = snap.unreadCount > 0;
  const upcomingTadabbur = useMemo(() => {
    const seenLinks = new Set<string>();
    const deduped: typeof snap.scheduled = [];
    for (const rem of snap.scheduled) {
      const linkKey = rem.deepLink.split('&source=')[0];
      if (seenLinks.has(linkKey)) continue;
      seenLinks.add(linkKey);
      deduped.push(rem);
      if (deduped.length >= 5) break;
    }
    return deduped;
  }, [snap.scheduled]);

  const formatReminderWhen = (fireAtMs: number) => {
    const d = new Date(fireAtMs);
    const time = formatLocalTime(d, snap.prefs.timezone);
    try {
      const tz = snap.prefs.timezone || undefined;
      const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' });
      if (dayFmt.format(d) === dayFmt.format(new Date())) return time;
      const wk = new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short' }).format(d);
      return `${wk} · ${time}`;
    } catch {
      return time;
    }
  };

  const groupedServerItems = useMemo(() => {
    const now = Date.now();
    const today: typeof snap.serverItems = [];
    const week: typeof snap.serverItems = [];
    const earlier: typeof snap.serverItems = [];
    for (const item of snap.serverItems) {
      const ageHrs = (now - (Date.parse(item.created_at) || now)) / 3_600_000;
      if (ageHrs < 24) today.push(item);
      else if (ageHrs < 24 * 7) week.push(item);
      else earlier.push(item);
    }
    return { today, week, earlier };
  }, [snap.serverItems]);

  if (Platform.OS !== 'web') return null;

  const isUrdu = (text: string) => /[\u0679\u0688\u0691\u06BA\u06BE\u06C1\u06CC\u06D2\u06AF\u067E\u0686\u0698]/.test(text);

  return (
    <div ref={rootRef} style={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }}>
      <button
        type="button"
        aria-label="Notifications"
        title="Notifications"
        data-testid="global-notification-bell"
        onClick={() => setOpen((v) => !v)}
        className="encore-icon-hover"
        style={{
          position: 'relative',
          width: 34,
          height: 34,
          borderRadius: 999,
          border: 'none',
          background: 'transparent',
          color: 'var(--taffarus-text-secondary, #8E9696)',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: 'pointer',
        }}
      >
        <Bell size={18} strokeWidth={1.75} />
        {hasUnread ? (
          <span
            aria-label="Unread notifications"
            data-testid="notification-unread-dot"
            style={{
              position: 'absolute',
              top: 6,
              right: 6,
              width: 7,
              height: 7,
              borderRadius: 999,
              backgroundColor: 'var(--taffarus-accent-primary, #121212)',
            }}
          />
        ) : null}
      </button>

      {open ? (
        <div
          className="tnotif-popover"
          role="dialog"
          aria-label="Notifications"
          data-testid="notification-centre-popover"
        >
          <div className="tnotif-header">
            <span style={{ fontSize: 15, fontWeight: 600 }}>Notifications</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              {worldTab === 'activity' && snap.unreadCount > 0 ? (
                <button
                  type="button"
                  className="tnotif-link-btn"
                  onClick={() => void notificationEngine.markReadOptimistic('all')}
                >
                  <CheckCheck size={14} style={{ verticalAlign: 'middle', marginRight: 3 }} />
                  Mark read
                </button>
              ) : null}
              <button
                type="button"
                aria-label="Notification settings"
                onClick={() => {
                  setOpen(false);
                  onOpenSettings?.();
                }}
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--tn-ink-muted)',
                  cursor: 'pointer',
                  padding: 4,
                  display: 'flex',
                }}
              >
                <SolarIcon name="settings" weight="LineDuotone" size={16} color="currentColor" aria-hidden />
              </button>
              <button
                type="button"
                aria-label="Close notifications"
                onClick={() => setOpen(false)}
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--tn-ink-muted)',
                  cursor: 'pointer',
                  padding: 4,
                  display: 'flex',
                }}
              >
                <X size={16} />
              </button>
            </div>
          </div>

          <div className="tnotif-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={worldTab === 'ibadah'}
              className="tnotif-tab"
              data-active={worldTab === 'ibadah' ? 'true' : 'false'}
              data-testid="notif-tab-ibadah"
              onClick={() => setWorldTab('ibadah')}
            >
              My Ibadah
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={worldTab === 'activity'}
              className="tnotif-tab"
              data-active={worldTab === 'activity' ? 'true' : 'false'}
              data-testid="notif-tab-activity"
              onClick={() => setWorldTab('activity')}
            >
              Creators &amp; Activity
            </button>
          </div>

          <div className="tnotif-scroll">
            {worldTab === 'ibadah' ? (
              <>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 18px 6px', gap: 10 }}>
                  <span style={{ fontSize: 11.5, color: 'var(--tn-ink-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {snap.prefs.city} · {snap.prefs.calc_method}
                  </span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexShrink: 0 }}>
                    {snap.permission !== 'granted' && snap.permission !== 'unsupported' ? (
                      <button
                        type="button"
                        className="tnotif-link-btn"
                        data-testid="enable-notifications-cta"
                        onClick={() => void notificationEngine.requestOsPermissionExplicitly()}
                      >
                        Enable alerts
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="tnotif-link-btn"
                      style={{ textDecoration: 'none', color: 'var(--tn-ink-muted)', fontWeight: 500 }}
                      onClick={() => {
                        setOpen(false);
                        onOpenSettings?.();
                      }}
                    >
                      Adjust
                    </button>
                  </div>
                </div>

                {upcomingTadabbur.length === 0 ? (
                  <div style={{ padding: '28px 12px', textAlign: 'center', fontSize: 12.5, color: 'var(--tn-ink-muted)' }}>
                    No upcoming reminders
                  </div>
                ) : (
                  upcomingTadabbur.map((rem) => (
                    <div
                      key={rem.id}
                      className="tnotif-item"
                      role="button"
                      tabIndex={0}
                      style={{ padding: '11px 18px', gap: 3 }}
                      onClick={() => { setOpen(false); onNavigate?.(rem.deepLink); }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setOpen(false);
                          onNavigate?.(rem.deepLink);
                        }
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                        <span
                          dir="auto"
                          className={isUrdu(rem.title) ? 'tnotif-item-ur' : undefined}
                          style={{ fontSize: 13.5, fontWeight: 600 }}
                        >
                          {rem.title}
                        </span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                          <span style={{ fontSize: 11, color: 'var(--tn-ink-muted)', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                            {formatReminderWhen(rem.fireAtMs)}
                          </span>
                          <button
                            type="button"
                            aria-label="Snooze after next salah"
                            title="Snooze after next salah"
                            onClick={(e) => {
                              e.stopPropagation();
                              notificationEngine.snoozeAfterNextSalah(rem.id);
                            }}
                            style={{
                              background: 'none',
                              border: 'none',
                              padding: 3,
                              color: 'var(--tn-ink-muted)',
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              borderRadius: 6,
                            }}
                          >
                            <Clock size={13} />
                          </button>
                        </div>
                      </div>
                      <div
                        dir="auto"
                        className={isUrdu(rem.body) ? 'tnotif-item-ur' : undefined}
                        style={{ fontSize: 12, color: 'var(--tn-ink-muted)', lineHeight: isUrdu(rem.body) ? 2.15 : 1.4 }}
                      >
                        {rem.body}
                      </div>
                    </div>
                  ))
                )}
              </>
            ) : (
              <>
                {snap.serverItems.length === 0 ? (
                  <div style={{ padding: '28px 12px', textAlign: 'center', fontSize: 12.5, color: 'var(--tn-ink-muted)' }}>
                    Nothing new from creators yet
                  </div>
                ) : (
                  (
                    [
                      ['Today', groupedServerItems.today],
                      ['This Week', groupedServerItems.week],
                      ['Earlier', groupedServerItems.earlier],
                    ] as const
                  ).map(([label, list]) =>
                    list.length === 0 ? null : (
                      <div key={label} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--tn-ink-muted)', padding: '6px 6px 0' }}>
                          {label}
                        </div>
                        {list.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            className="tnotif-item"
                            onClick={() => {
                              void notificationEngine.markReadOptimistic([item.id]);
                              setOpen(false);
                              if (item.deep_link?.startsWith('/')) onNavigate?.(item.deep_link);
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                              <span style={{ fontSize: 13, fontWeight: item.is_read ? 500 : 600 }}>
                                {item.title}
                              </span>
                              {!item.is_read ? <span className="tnotif-dot" /> : null}
                            </div>
                            <span style={{ fontSize: 12, color: 'var(--tn-ink-muted)', lineHeight: 1.5 }}>
                              {item.body}
                            </span>
                          </button>
                        ))}
                      </div>
                    )
                  )
                )}
              </>
            )}
          </div>
        </div>
      ) : null}

      {/* Contextual Pre-Prompt Banner/Modal (ONLY shown after explicit user action) */}
      {snap.permissionPromptOpen ? (
        <div
          className="tnotif-popover"
          style={{ top: 64, maxHeight: 200, padding: 16, gap: 10 }}
          role="dialog"
          aria-label="Enable notifications"
        >
          <div style={{ fontSize: 14, fontWeight: 600 }}>Enable quiet reminders?</div>
          <div style={{ fontSize: 12.5, color: 'var(--tn-ink-muted)', lineHeight: 1.5 }}>
            {snap.pendingPermissionReason || 'Only gentle, prayer-aware reminders and grouped creator alerts.'}
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button
              type="button"
              className="tnotif-btn"
              onClick={() => notificationEngine.dismissContextualPermissionPrompt()}
            >
              Not now
            </button>
            <button
              type="button"
              className="tnotif-btn"
              style={{ textDecoration: 'underline', textUnderlineOffset: '0.2em' }}
              onClick={() => void notificationEngine.requestOsPermissionExplicitly()}
            >
              Allow
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
};
