import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AuthoritativeRuntimeConfig,
  DEFAULT_RUNTIME_CONFIG,
} from '../../services/opsRuntimeGuard';
import {
  OpsActor,
  OpsAuditRow,
  OpsContentRow,
  OpsJobRow,
  OpsModerationItem,
  OpsSection,
  OpsUserEventRow,
  OpsUserRow,
  computeClientFieldDiff,
  createOpsPreviewState,
  formatCompactNumber,
  formatDiffValue,
  validateDestructiveActionForm,
} from './opsControlPlaneLogic';

export interface OpsControlPlaneConsoleProps {
  apiOrigin: string;
  token: string;
  actor: OpsActor;
  previewMode?: boolean;
  onNavigate: (path: string) => void;
  onOpenLegacySocial?: () => void;
}

const NAV_ITEMS: Array<{ id: OpsSection; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'users', label: 'Users & RBAC' },
  { id: 'moderation', label: 'Moderation Queue' },
  { id: 'content', label: 'Catalog & Recovery' },
  { id: 'config', label: 'Kill Switches' },
  { id: 'audit', label: 'Audit Trail' },
  { id: 'jobs', label: 'Jobs & Health' },
];

interface PendingActionModal {
  title: string;
  description: string;
  confirmLabel: string;
  requireStepUp: boolean;
  onConfirm: (reason: string) => Promise<void>;
}

const SURFACE = {
  bg: '#0A0B0C',
  panel: '#141416',
  elevated: '#1C1D20',
  border: 'rgba(255,255,255,0.08)',
  borderStrong: 'rgba(255,255,255,0.14)',
  text: '#E5E5E7',
  muted: '#8E9696',
  teal: '#348888',
  green: '#16A34A',
  amber: '#D97706',
  red: '#DC2626',
};

export const OpsControlPlaneConsole: React.FC<OpsControlPlaneConsoleProps> = ({
  apiOrigin,
  token,
  actor,
  previewMode = false,
  onNavigate,
  onOpenLegacySocial,
}) => {
  const initialPreview = useMemo(() => (previewMode ? createOpsPreviewState() : null), [previewMode]);

  const [section, setSection] = useState<OpsSection>('overview');
  const [loading, setLoading] = useState(false);
  const [banner, setBanner] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [isCompact, setIsCompact] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 860 : false
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = () => setIsCompact(window.innerWidth < 860);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Domain states
  const [counters, setCounters] = useState<Record<string, number>>(initialPreview?.counters ?? {});
  const [config, setConfig] = useState<AuthoritativeRuntimeConfig>(
    initialPreview?.config ?? DEFAULT_RUNTIME_CONFIG
  );
  const [configDraft, setConfigDraft] = useState<AuthoritativeRuntimeConfig>(
    initialPreview?.config ?? DEFAULT_RUNTIME_CONFIG
  );
  const [users, setUsers] = useState<OpsUserRow[]>(initialPreview?.users ?? []);
  const [usersCursor, setUsersCursor] = useState<string | null>(null);
  const [userSearch, setUserSearch] = useState('');
  const [userStatusFilter, setUserStatusFilter] = useState<'all' | 'active' | 'suspended'>('all');
  const [selectedTimelineUser, setSelectedTimelineUser] = useState<OpsUserRow | null>(null);
  const [timelineEvents, setTimelineEvents] = useState<OpsUserEventRow[]>([]);

  const [moderation, setModeration] = useState<OpsModerationItem[]>(
    initialPreview?.moderation ?? []
  );
  const [content, setContent] = useState<OpsContentRow[]>(initialPreview?.content ?? []);
  const [contentType, setContentType] = useState<'track' | 'book' | 'clip' | 'social_post'>('track');
  const [contentDeletedFilter, setContentDeletedFilter] = useState<'active' | 'deleted'>('active');

  const [auditLogs, setAuditLogs] = useState<OpsAuditRow[]>(initialPreview?.auditLogs ?? []);
  const [expandedAuditId, setExpandedAuditId] = useState<string | null>(null);
  const [auditActionFilter, setAuditActionFilter] = useState('');

  const [jobs, setJobs] = useState<OpsJobRow[]>(initialPreview?.jobs ?? []);
  const [jobStatusFilter, setJobStatusFilter] = useState<string>('all');

  // Destructive action confirmation dialog
  const [modal, setModal] = useState<PendingActionModal | null>(null);
  const [modalReason, setModalReason] = useState('');
  const [modalStepUp, setModalStepUp] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [modalBusy, setModalBusy] = useState(false);

  const notify = useCallback((text: string, kind: 'ok' | 'err' = 'ok') => {
    setBanner({ kind, text });
  }, []);

  const opsFetch = useCallback(
    async (path: string, init: RequestInit = {}) => {
      const headers = new Headers(init.headers || {});
      headers.set('Authorization', `Bearer ${token}`);
      if (init.body && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
      }
      const res = await fetch(`${apiOrigin}${path}`, { ...init, headers });
      const data = await res.json().catch(() => ({ ok: false, error: 'Invalid server response' }));
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || `Request failed (${res.status})`);
      }
      return data;
    },
    [apiOrigin, token]
  );

  const loadSectionData = useCallback(
    async (target: OpsSection) => {
      if (previewMode) return;
      setLoading(true);
      try {
        if (target === 'overview') {
          const res = await opsFetch('/api/ops/overview');
          setCounters(res.data?.counters || {});
          if (res.data?.system_config) {
            setConfig(res.data.system_config);
            setConfigDraft(res.data.system_config);
          }
          if (Array.isArray(res.data?.recent_audits)) {
            setAuditLogs(res.data.recent_audits);
          }
        } else if (target === 'users') {
          const qs = new URLSearchParams();
          if (userSearch.trim()) qs.set('q', userSearch.trim());
          if (userStatusFilter !== 'all') qs.set('status', userStatusFilter);
          const res = await opsFetch(`/api/ops/users?${qs.toString()}`);
          setUsers(res.data || []);
          setUsersCursor(res.next_cursor || null);
        } else if (target === 'moderation') {
          const res = await opsFetch('/api/ops/moderation?status=open');
          setModeration(res.data || []);
        } else if (target === 'content') {
          const res = await opsFetch(
            `/api/ops/content?type=${encodeURIComponent(contentType)}&deleted=${encodeURIComponent(contentDeletedFilter)}`
          );
          setContent(res.data || []);
        } else if (target === 'config') {
          const res = await opsFetch('/api/ops/config');
          if (res.data) {
            setConfig(res.data);
            setConfigDraft(res.data);
          }
        } else if (target === 'audit') {
          const qs = new URLSearchParams();
          if (auditActionFilter.trim()) qs.set('action', auditActionFilter.trim());
          const res = await opsFetch(`/api/ops/audit-logs?${qs.toString()}`);
          setAuditLogs(res.data || []);
        } else if (target === 'jobs') {
          const qs = jobStatusFilter !== 'all' ? `?status=${encodeURIComponent(jobStatusFilter)}` : '';
          const res = await opsFetch(`/api/ops/jobs${qs}`);
          setJobs(res.data || []);
        }
      } catch (err: any) {
        notify(err?.message || 'Failed to load control-plane data', 'err');
      } finally {
        setLoading(false);
      }
    },
    [
      auditActionFilter,
      contentDeletedFilter,
      contentType,
      jobStatusFilter,
      notify,
      opsFetch,
      previewMode,
      userSearch,
      userStatusFilter,
    ]
  );

  useEffect(() => {
    void loadSectionData(section);
  }, [section, loadSectionData]);

  const openActionModal = useCallback((cfg: PendingActionModal) => {
    setModal(cfg);
    setModalReason('');
    setModalStepUp(false);
    setModalError(null);
  }, []);

  const submitActionModal = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!modal || modalBusy) return;
      const check = validateDestructiveActionForm({
        reason: modalReason,
        requireStepUp: modal.requireStepUp,
        stepUpConfirmed: modalStepUp,
      });
      if (!check.ok) {
        setModalError(check.error);
        return;
      }
      setModalBusy(true);
      setModalError(null);
      try {
        await modal.onConfirm(check.cleanReason);
        setModal(null);
      } catch (err: any) {
        setModalError(err?.message || 'Action failed');
      } finally {
        setModalBusy(false);
      }
    },
    [modal, modalBusy, modalReason, modalStepUp]
  );

  const appendPreviewAudit = useCallback(
    (entry: Omit<OpsAuditRow, 'id' | 'actor_id' | 'actor_type' | 'actor_email' | 'actor_role' | 'created_at'>) => {
      const row: OpsAuditRow = {
        id: `audit-${Date.now()}`,
        actor_id: actor.id,
        actor_type: 'admin',
        actor_email: actor.email,
        actor_role: actor.role,
        created_at: new Date().toISOString(),
        ...entry,
      };
      setAuditLogs((prev) => [row, ...prev]);
    },
    [actor]
  );

  const handleUserAction = useCallback(
    (target: OpsUserRow, action: 'suspend' | 'restore' | 'force_logout' | 'set_role', nextRole?: string) => {
      const isDestructive = action !== 'restore';
      const labels: Record<string, string> = {
        suspend: `Suspend ${target.display_name}`,
        restore: `Restore ${target.display_name}`,
        force_logout: `Revoke sessions for ${target.display_name}`,
        set_role: `Change role for ${target.display_name} to ${nextRole}`,
      };
      openActionModal({
        title: labels[action],
        description:
          action === 'suspend'
            ? 'Suspends account across Aeon, disables uploads, revokes active sessions, and logs an immutable audit entry.'
            : action === 'force_logout'
              ? 'Immediately invalidates active JWTs and evicts real-time Durable Object sockets.'
              : 'Records a field-level diff in the append-only operations audit ledger.',
        confirmLabel: action === 'suspend' ? 'Confirm suspension' : 'Apply action',
        requireStepUp: isDestructive,
        onConfirm: async (reason) => {
          if (previewMode) {
            const before = {
              account_status: target.account_status,
              is_banned: target.is_banned,
              can_upload: target.can_upload,
              role: target.role,
            };
            const updated: OpsUserRow = {
              ...target,
              ...(action === 'suspend'
                ? { account_status: 'suspended', is_banned: true, can_upload: false, ban_reason: reason }
                : action === 'restore'
                  ? { account_status: 'active', is_banned: false, can_upload: true, ban_reason: null }
                  : action === 'force_logout'
                    ? { session_revoked_at: new Date().toISOString() }
                    : { role: nextRole || target.role }),
            };
            setUsers((prev) => prev.map((u) => (u.id === target.id ? updated : u)));
            if (action === 'suspend') {
              setCounters((c) => ({ ...c, users_banned: (c.users_banned || 0) + 1 }));
            } else if (action === 'restore') {
              setCounters((c) => ({ ...c, users_banned: Math.max(0, (c.users_banned || 0) - 1) }));
            }
            appendPreviewAudit({
              capability: action === 'set_role' ? 'users.role_grant' : 'users.ban',
              action: `users.${action}`,
              target_type: 'user',
              target_id: target.id,
              diff_fields: computeClientFieldDiff(before, {
                account_status: updated.account_status,
                is_banned: updated.is_banned,
                can_upload: updated.can_upload,
                role: updated.role,
              }),
              reason,
              step_up_verified: isDestructive,
            });
            notify(`Action "${action}" completed for ${target.display_name}.`);
            return;
          }

          const res = await opsFetch(`/api/ops/users/${encodeURIComponent(target.id)}/action`, {
            method: 'POST',
            headers: {
              'X-Ops-Step-Up': 'confirmed',
              'Idempotency-Key': `user:${target.id}:${action}:${Date.now()}`,
            },
            body: JSON.stringify({ action, role: nextRole, reason }),
          });
          setUsers((prev) =>
            prev.map((u) => (u.id === target.id ? { ...u, ...(res.data?.user || {}) } : u))
          );
          notify(`Action "${action}" recorded in audit log.`);
        },
      });
    },
    [appendPreviewAudit, notify, openActionModal, opsFetch, previewMode]
  );

  const handleOpenTimeline = useCallback(
    async (user: OpsUserRow) => {
      setSelectedTimelineUser(user);
      if (previewMode) {
        setTimelineEvents(initialPreview?.userEvents?.[user.id] || []);
        return;
      }
      try {
        const res = await opsFetch(`/api/ops/users/${encodeURIComponent(user.id)}/timeline`);
        setTimelineEvents(res.data?.events || []);
      } catch (err: any) {
        notify(err?.message || 'Failed to load timeline', 'err');
      }
    },
    [initialPreview, notify, opsFetch, previewMode]
  );

  const handleClaimNextModeration = useCallback(async () => {
    if (previewMode) {
      const next = moderation.find((m) => m.status === 'pending');
      if (!next) {
        notify('No unclaimed moderation items in queue.');
        return;
      }
      const lease = new Date(Date.now() + 15 * 60_000).toISOString();
      setModeration((prev) =>
        prev.map((m) =>
          m.id === next.id
            ? { ...m, status: 'claimed', claimed_by: actor.id, lease_expires_at: lease, version_token: m.version_token + 1 }
            : m
        )
      );
      notify(`Claimed "${next.target_title || next.target_id}" with 15m exclusive lease.`);
      return;
    }
    try {
      const res = await opsFetch('/api/ops/moderation/claim', { method: 'POST' });
      if (!res.data) {
        notify('No unclaimed moderation items available.');
      } else {
        notify(`Claimed moderation item (${res.data.target_type}).`);
        await loadSectionData('moderation');
      }
    } catch (err: any) {
      notify(err?.message || 'Claim failed', 'err');
    }
  }, [actor.id, loadSectionData, moderation, notify, opsFetch, previewMode]);

  const handleResolveModeration = useCallback(
    (item: OpsModerationItem, decision: 'approve' | 'takedown' | 'escalate') => {
      openActionModal({
        title: `${decision === 'approve' ? 'Approve' : decision === 'takedown' ? 'Soft-takedown' : 'Escalate'} moderation item`,
        description: `Target: ${item.target_title || item.target_id} (version v${item.version_token}). Optimistic lock verified on commit.`,
        confirmLabel: decision === 'takedown' ? 'Confirm takedown' : 'Record decision',
        requireStepUp: decision === 'takedown',
        onConfirm: async (reason) => {
          const nextStatus =
            decision === 'approve'
              ? 'resolved_approved'
              : decision === 'takedown'
                ? 'resolved_takedown'
                : 'escalated';
          if (previewMode) {
            setModeration((prev) => prev.filter((m) => m.id !== item.id));
            setCounters((c) => ({ ...c, moderation_pending: Math.max(0, (c.moderation_pending || 0) - 1) }));
            appendPreviewAudit({
              capability: decision === 'takedown' ? 'content.takedown' : 'moderation.resolve',
              action: `moderation.${decision}`,
              target_type: item.target_type,
              target_id: item.target_id,
              diff_fields: [{ field: 'status', before: item.status, after: nextStatus }],
              reason,
              step_up_verified: decision === 'takedown',
            });
            notify(`Moderation decision "${decision}" recorded.`);
            return;
          }
          await opsFetch(`/api/ops/moderation/${encodeURIComponent(item.id)}/resolve`, {
            method: 'POST',
            headers: { 'X-Ops-Step-Up': 'confirmed' },
            body: JSON.stringify({
              decision,
              expected_version_token: item.version_token,
              reason,
            }),
          });
          notify(`Moderation decision "${decision}" committed.`);
          await loadSectionData('moderation');
        },
      });
    },
    [appendPreviewAudit, loadSectionData, notify, openActionModal, opsFetch, previewMode]
  );

  const handleContentOp = useCallback(
    (item: OpsContentRow, op: 'takedown' | 'restore') => {
      openActionModal({
        title: op === 'takedown' ? `Soft-takedown "${item.title}"` : `Restore "${item.title}"`,
        description:
          op === 'takedown'
            ? 'Moves item to the Soft-Delete Recovery Bin (`deleted_at`) and enqueues an async cache/asset cleanup job.'
            : 'Restores item from Soft-Delete Recovery Bin back to active catalog.',
        confirmLabel: op === 'takedown' ? 'Confirm takedown' : 'Restore item',
        requireStepUp: op === 'takedown',
        onConfirm: async (reason) => {
          const nowIso = new Date().toISOString();
          if (previewMode) {
            setContent((prev) =>
              prev.map((row) =>
                row.id === item.id
                  ? {
                      ...row,
                      deleted_at: op === 'takedown' ? nowIso : null,
                      deleted_by: op === 'takedown' ? actor.email : null,
                      delete_reason: op === 'takedown' ? reason : null,
                    }
                  : row
              )
            );
            appendPreviewAudit({
              capability: op === 'takedown' ? 'content.takedown' : 'content.restore',
              action: `content.${op}`,
              target_type: item.content_type,
              target_id: item.id,
              diff_fields: [
                { field: 'deleted_at', before: item.deleted_at || null, after: op === 'takedown' ? nowIso : null },
              ],
              reason,
              step_up_verified: op === 'takedown',
            });
            notify(op === 'takedown' ? 'Item soft-deleted and cleanup job queued.' : 'Item restored to active catalog.');
            return;
          }
          await opsFetch(
            `/api/ops/content/${encodeURIComponent(item.content_type)}/${encodeURIComponent(item.id)}/${op}`,
            {
              method: 'POST',
              headers: { 'X-Ops-Step-Up': 'confirmed' },
              body: JSON.stringify({ reason }),
            }
          );
          notify(op === 'takedown' ? 'Item soft-deleted.' : 'Item restored.');
          await loadSectionData('content');
        },
      });
    },
    [actor.email, appendPreviewAudit, loadSectionData, notify, openActionModal, opsFetch, previewMode]
  );

  const handleSaveConfig = useCallback(() => {
    const diff = computeClientFieldDiff(
      config as unknown as Record<string, unknown>,
      configDraft as unknown as Record<string, unknown>
    );
    if (diff.length === 0) {
      notify('No runtime configuration changes to publish.');
      return;
    }
    openActionModal({
      title: 'Publish Runtime Kill-Switch & Fleet Policy',
      description: `Propagates ${diff.length} change(s) to Aeon, Edge KV, and Web/Android/Tauri clients within 30 seconds.`,
      confirmLabel: 'Publish config',
      requireStepUp: true,
      onConfirm: async (reason) => {
        if (previewMode) {
          const next = { ...configDraft, version: config.version + 1, updated_at: new Date().toISOString() };
          setConfig(next);
          setConfigDraft(next);
          appendPreviewAudit({
            capability: 'config.killswitch',
            action: 'config.update',
            target_type: 'system_config',
            target_id: 'global',
            diff_fields: diff,
            reason,
            step_up_verified: true,
          });
          notify(`Published runtime config v${next.version}.`);
          return;
        }
        const res = await opsFetch('/api/ops/config', {
          method: 'PATCH',
          headers: { 'X-Ops-Step-Up': 'confirmed' },
          body: JSON.stringify({ ...configDraft, reason }),
        });
        if (res.data?.config) {
          setConfig(res.data.config);
          setConfigDraft(res.data.config);
        }
        notify(`Published runtime config v${res.data?.config?.version ?? config.version + 1}.`);
      },
    });
  }, [appendPreviewAudit, config, configDraft, notify, openActionModal, opsFetch, previewMode]);

  const handleDrainJobs = useCallback(async () => {
    if (previewMode) {
      setJobs((prev) =>
        prev.map((j) =>
          j.status === 'pending' || j.status === 'failed'
            ? { ...j, status: 'completed', last_error: null, completed_at: new Date().toISOString() }
            : j
        )
      );
      setCounters((c) => ({ ...c, jobs_pending: 0, jobs_failed: 0 }));
      notify('Drained runnable jobs via FOR UPDATE SKIP LOCKED worker.');
      return;
    }
    try {
      const res = await opsFetch('/api/ops/jobs/drain', { method: 'POST' });
      notify(`Processed ${res.data?.completed ?? 0} job(s), ${res.data?.failed ?? 0} failed.`);
      await loadSectionData('jobs');
    } catch (err: any) {
      notify(err?.message || 'Failed to drain jobs', 'err');
    }
  }, [loadSectionData, notify, opsFetch, previewMode]);

  const handleRetryJob = useCallback(
    async (jobId: string) => {
      if (previewMode) {
        setJobs((prev) =>
          prev.map((j) => (j.id === jobId ? { ...j, status: 'pending', attempts: 0, last_error: null } : j))
        );
        notify('Job re-queued as pending.');
        return;
      }
      try {
        await opsFetch(`/api/ops/jobs/${encodeURIComponent(jobId)}/retry`, { method: 'POST' });
        notify('Job re-queued.');
        await loadSectionData('jobs');
      } catch (err: any) {
        notify(err?.message || 'Retry failed', 'err');
      }
    },
    [loadSectionData, notify, opsFetch, previewMode]
  );

  const visibleUsers = useMemo(() => {
    if (!previewMode) return users;
    const q = userSearch.trim().toLowerCase();
    return users.filter((u) => {
      if (userStatusFilter === 'active' && (u.is_banned || u.account_status !== 'active')) return false;
      if (userStatusFilter === 'suspended' && !u.is_banned && u.account_status === 'active') return false;
      if (!q) return true;
      return (
        u.display_name.toLowerCase().includes(q) ||
        u.id.toLowerCase().includes(q) ||
        String(u.creator_slug || '').toLowerCase().includes(q)
      );
    });
  }, [previewMode, userSearch, userStatusFilter, users]);

  const visibleContent = useMemo(() => {
    if (!previewMode) return content;
    return content.filter((c) => {
      if (c.content_type !== contentType) return false;
      return contentDeletedFilter === 'deleted' ? Boolean(c.deleted_at) : !c.deleted_at;
    });
  }, [content, contentDeletedFilter, contentType, previewMode]);

  const visibleAudits = useMemo(() => {
    const q = auditActionFilter.trim().toLowerCase();
    if (!q) return auditLogs;
    return auditLogs.filter(
      (a) => a.action.toLowerCase().includes(q) || a.target_type.toLowerCase().includes(q) || a.reason.toLowerCase().includes(q)
    );
  }, [auditActionFilter, auditLogs]);

  const visibleJobs = useMemo(() => {
    if (jobStatusFilter === 'all') return jobs;
    return jobs.filter((j) => j.status === jobStatusFilter);
  }, [jobStatusFilter, jobs]);

  const activeNavLabel = NAV_ITEMS.find((n) => n.id === section)?.label || 'Overview';

  return (
    <div
      style={{
        minHeight: '100vh',
        backgroundColor: SURFACE.bg,
        color: SURFACE.text,
        fontFamily: '"Plus Jakarta Sans", "DM Sans", system-ui, -apple-system, sans-serif',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      {/* Top Bar: Clean 3-Zone SaaS Breadcrumb Header */}
      <header
        style={{
          height: 56,
          padding: isCompact ? '0 14px' : '0 24px',
          borderBottom: `1px solid ${SURFACE.border}`,
          backgroundColor: SURFACE.panel,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: isCompact ? 12 : 24,
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            minWidth: 0,
            overflow: 'hidden',
          }}
        >
          <button
            type="button"
            onClick={() => onNavigate('/')}
            style={{
              background: 'none',
              border: 'none',
              color: SURFACE.text,
              fontWeight: 700,
              fontSize: 15,
              cursor: 'pointer',
              padding: 0,
              whiteSpace: 'nowrap',
              flexShrink: 0,
            }}
          >
            Taffarus
          </button>
          {!isCompact && (
            <>
              <span aria-hidden="true" style={{ color: SURFACE.muted }}>/</span>
              <span style={{ color: SURFACE.muted, fontSize: 13, whiteSpace: 'nowrap' }}>Operations</span>
            </>
          )}
          <span aria-hidden="true" style={{ color: SURFACE.muted, flexShrink: 0 }}>/</span>
          <span
            style={{
              color: SURFACE.text,
              fontSize: 13,
              fontWeight: 600,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {activeNavLabel}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: isCompact ? 8 : 14, flexShrink: 0 }}>
          {!isCompact && (
            <span style={{ fontSize: 12, color: SURFACE.muted, whiteSpace: 'nowrap' }}>
              {actor.email} · {actor.role}
            </span>
          )}
          {onOpenLegacySocial && !isCompact && (
            <button
              type="button"
              onClick={onOpenLegacySocial}
              style={{
                background: 'transparent',
                color: SURFACE.text,
                border: `1px solid ${SURFACE.borderStrong}`,
                borderRadius: 6,
                padding: '6px 12px',
                fontSize: 12,
                fontWeight: 500,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              Social Publisher
            </button>
          )}
          <button
            type="button"
            onClick={() => void loadSectionData(section)}
            style={{
              backgroundColor: SURFACE.teal,
              color: '#FFFFFF',
              border: 'none',
              borderRadius: 6,
              padding: '7px 14px',
              fontSize: 12,
              fontWeight: 600,
              cursor: 'pointer',
              whiteSpace: 'nowrap',
            }}
          >
            Refresh
          </button>
        </div>
      </header>

      {/* Main Workspace: Responsive Sidebar + Content Canvas */}
      <div
        style={{
          display: 'flex',
          flexDirection: isCompact ? 'column' : 'row',
          flex: 1,
          minHeight: 0,
        }}
      >
        <aside
          aria-label="Operations sections"
          style={
            isCompact
              ? {
                  width: '100%',
                  borderBottom: `1px solid ${SURFACE.border}`,
                  backgroundColor: SURFACE.panel,
                  padding: '10px 14px',
                  boxSizing: 'border-box',
                }
              : {
                  width: 240,
                  flex: '0 0 240px',
                  borderRight: `1px solid ${SURFACE.border}`,
                  backgroundColor: SURFACE.panel,
                  padding: 16,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 4,
                  boxSizing: 'border-box',
                }
          }
        >
          <nav
            style={
              isCompact
                ? {
                    display: 'flex',
                    flexDirection: 'row',
                    gap: 6,
                    overflowX: 'auto',
                    WebkitOverflowScrolling: 'touch',
                    scrollbarWidth: 'none',
                  }
                : { display: 'flex', flexDirection: 'column', gap: 4 }
            }
          >
            {NAV_ITEMS.map((item) => {
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => setSection(item.id)}
                  style={{
                    textAlign: 'left',
                    padding: isCompact ? '7px 11px' : '9px 12px',
                    borderRadius: 6,
                    border: isCompact && active ? `1px solid ${SURFACE.teal}` : 'none',
                    backgroundColor: active ? 'rgba(52,136,136,0.16)' : 'transparent',
                    color: active ? '#FFFFFF' : SURFACE.muted,
                    fontWeight: active ? 600 : 500,
                    fontSize: 13,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    whiteSpace: 'nowrap',
                    flexShrink: 0,
                  }}
                >
                  <span>{item.label}</span>
                  {item.id === 'moderation' && (counters.moderation_pending || moderation.length) > 0 && (
                    <span style={{ fontVariantNumeric: 'tabular-nums', fontSize: 12, color: SURFACE.amber }}>
                      {counters.moderation_pending ?? moderation.length}
                    </span>
                  )}
                  {item.id === 'jobs' && (counters.jobs_failed || 0) > 0 && (
                    <span style={{ fontVariantNumeric: 'tabular-nums', fontSize: 12, color: SURFACE.red }}>
                      {counters.jobs_failed}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {!isCompact && (
            <div
              style={{
                marginTop: 'auto',
                paddingTop: 16,
                borderTop: `1px solid ${SURFACE.border}`,
                fontSize: 12,
                color: SURFACE.muted,
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
              }}
            >
              <button
                type="button"
                onClick={() => onNavigate('/admin/mlops')}
                style={{
                  background: 'none',
                  border: 'none',
                  color: SURFACE.muted,
                  textAlign: 'left',
                  padding: '6px 4px',
                  cursor: 'pointer',
                  fontSize: 12,
                }}
              >
                ML & Experiments Console
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/')}
                style={{
                  background: 'none',
                  border: 'none',
                  color: SURFACE.muted,
                  textAlign: 'left',
                  padding: '6px 4px',
                  cursor: 'pointer',
                  fontSize: 12,
                }}
              >
                Return to Taffarus
              </button>
            </div>
          )}
        </aside>

        <main
          style={{
            flex: 1,
            minWidth: 0,
            padding: isCompact ? 16 : 24,
            overflowX: 'auto',
            boxSizing: 'border-box',
          }}
        >
          {banner && (
            <div
              role="status"
              style={{
                marginBottom: 16,
                padding: '10px 14px',
                borderRadius: 6,
                border: `1px solid ${banner.kind === 'err' ? SURFACE.red : SURFACE.teal}`,
                backgroundColor: SURFACE.panel,
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                fontSize: 13,
              }}
            >
              <span>{banner.text}</span>
              <button
                type="button"
                aria-label="Dismiss notice"
                onClick={() => setBanner(null)}
                style={{
                  background: 'none',
                  border: 'none',
                  color: SURFACE.muted,
                  cursor: 'pointer',
                  fontSize: 12,
                }}
              >
                Dismiss
              </button>
            </div>
          )}

          {loading && (
            <p style={{ fontSize: 13, color: SURFACE.muted, marginBottom: 16 }}>
              Loading control-plane state...
            </p>
          )}

          {/* 1. OVERVIEW */}
          {section === 'overview' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
              <div>
                <h1 style={{ fontSize: 20, fontWeight: 600, margin: '0 0 4px 0' }}>
                  Platform Control Plane Overview
                </h1>
                <p style={{ fontSize: 13, color: SURFACE.muted, margin: 0 }}>
                  Precomputed counters (zero live table scans) · Policy v{config.version} ·{' '}
                  {config.maintenance_mode ? 'Maintenance Active' : 'Platform Nominal'}
                </p>
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
                  gap: 12,
                }}
              >
                {[
                  { label: 'Total Users', value: counters.users_total },
                  { label: 'Verified Creators', value: counters.creators_verified },
                  { label: 'Suspended Accounts', value: counters.users_banned },
                  { label: 'Live Tracks', value: counters.tracks_live },
                  { label: 'Live Books', value: counters.books_live },
                  { label: 'Open Moderation', value: counters.moderation_pending },
                  { label: 'Pending Jobs', value: counters.jobs_pending },
                  { label: 'Failed Jobs', value: counters.jobs_failed },
                ].map((kpi) => (
                  <div
                    key={kpi.label}
                    style={{
                      backgroundColor: SURFACE.panel,
                      border: `1px solid ${SURFACE.border}`,
                      borderRadius: 8,
                      padding: 16,
                    }}
                  >
                    <div style={{ fontSize: 12, color: SURFACE.muted, marginBottom: 8 }}>{kpi.label}</div>
                    <div
                      style={{
                        fontSize: 24,
                        fontWeight: 600,
                        fontVariantNumeric: 'tabular-nums',
                        color: SURFACE.text,
                      }}
                    >
                      {formatCompactNumber(kpi.value)}
                    </div>
                  </div>
                ))}
              </div>

              <section
                style={{
                  backgroundColor: SURFACE.panel,
                  border: `1px solid ${SURFACE.border}`,
                  borderRadius: 8,
                  padding: 16,
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: 12,
                  }}
                >
                  <h2 style={{ fontSize: 15, fontWeight: 600, margin: 0 }}>Recent Audit Activity</h2>
                  <button
                    type="button"
                    onClick={() => setSection('audit')}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: SURFACE.teal,
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    View full ledger
                  </button>
                </div>
                {auditLogs.length === 0 ? (
                  <p style={{ fontSize: 13, color: SURFACE.muted, margin: 0 }}>
                    No audit records recorded yet.
                  </p>
                ) : (
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                    <thead>
                      <tr style={{ borderBottom: `1px solid ${SURFACE.border}`, textAlign: 'left', color: SURFACE.muted }}>
                        <th style={{ padding: '8px 10px', fontWeight: 500 }}>Action</th>
                        <th style={{ padding: '8px 10px', fontWeight: 500 }}>Actor</th>
                        <th style={{ padding: '8px 10px', fontWeight: 500 }}>Target</th>
                        <th style={{ padding: '8px 10px', fontWeight: 500 }}>Reason</th>
                        <th style={{ padding: '8px 10px', fontWeight: 500, textAlign: 'right' }}>Timestamp</th>
                      </tr>
                    </thead>
                    <tbody>
                      {auditLogs.slice(0, 6).map((row) => (
                        <tr key={row.id} style={{ borderBottom: `1px solid ${SURFACE.border}` }}>
                          <td style={{ padding: '10px', fontFamily: 'monospace', fontSize: 12 }}>{row.action}</td>
                          <td style={{ padding: '10px', color: SURFACE.muted }}>{row.actor_email || row.actor_id}</td>
                          <td style={{ padding: '10px', color: SURFACE.muted }}>
                            {row.target_type} / {row.target_id.slice(0, 8)}
                          </td>
                          <td style={{ padding: '10px' }}>{row.reason}</td>
                          <td
                            style={{
                              padding: '10px',
                              textAlign: 'right',
                              color: SURFACE.muted,
                              fontVariantNumeric: 'tabular-nums',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {row.created_at.slice(0, 19).replace('T', ' ')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </section>
            </div>
          )}

          {/* 2. USERS & RBAC */}
          {section === 'users' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 12 }}>
                <div>
                  <h1 style={{ fontSize: 20, fontWeight: 600, margin: '0 0 4px 0' }}>Users & RBAC Directory</h1>
                  <p style={{ fontSize: 13, color: SURFACE.muted, margin: 0 }}>
                    Keyset-paginated identity ledger · Suspensions revoke JWTs and live sockets immediately
                  </p>
                </div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <label htmlFor="ops-user-search" style={{ fontSize: 12, color: SURFACE.muted }}>
                    Search
                  </label>
                  <input
                    id="ops-user-search"
                    type="search"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="Prefix name, slug, or UUID"
                    style={{
                      backgroundColor: SURFACE.elevated,
                      color: SURFACE.text,
                      border: `1px solid ${SURFACE.borderStrong}`,
                      borderRadius: 6,
                      padding: '7px 10px',
                      fontSize: 13,
                      minWidth: 220,
                    }}
                  />
                  <select
                    aria-label="Filter user status"
                    value={userStatusFilter}
                    onChange={(e) => setUserStatusFilter(e.target.value as 'all' | 'active' | 'suspended')}
                    style={{
                      backgroundColor: SURFACE.elevated,
                      color: SURFACE.text,
                      border: `1px solid ${SURFACE.borderStrong}`,
                      borderRadius: 6,
                      padding: '7px 10px',
                      fontSize: 13,
                    }}
                  >
                    <option value="all">All statuses</option>
                    <option value="active">Active only</option>
                    <option value="suspended">Suspended / Banned</option>
                  </select>
                </div>
              </div>

              <div
                style={{
                  backgroundColor: SURFACE.panel,
                  border: `1px solid ${SURFACE.border}`,
                  borderRadius: 8,
                  overflowX: 'auto',
                }}
              >
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                  <thead>
                    <tr style={{ borderBottom: `1px solid ${SURFACE.border}`, textAlign: 'left', color: SURFACE.muted }}>
                      <th style={{ padding: '10px 12px', fontWeight: 500 }}>User</th>
                      <th style={{ padding: '10px 12px', fontWeight: 500 }}>Role</th>
                      <th style={{ padding: '10px 12px', fontWeight: 500 }}>Status</th>
                      <th style={{ padding: '10px 12px', fontWeight: 500, textAlign: 'right' }}>Strikes</th>
                      <th style={{ padding: '10px 12px', fontWeight: 500, textAlign: 'right' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleUsers.length === 0 ? (
                      <tr>
                        <td colSpan={5} style={{ padding: 24, textAlign: 'center', color: SURFACE.muted }}>
                          No users match the current filter.
                        </td>
                      </tr>
                    ) : (
                      visibleUsers.map((u) => {
                        const isSusp = u.is_banned || u.account_status !== 'active';
                        return (
                          <tr key={u.id} style={{ borderBottom: `1px solid ${SURFACE.border}` }}>
                            <td style={{ padding: '10px 12px' }}>
                              <div style={{ fontWeight: 500 }}>{u.display_name}</div>
                              <div style={{ fontSize: 12, color: SURFACE.muted, fontFamily: 'monospace' }}>
                                {u.creator_slug ? `@${u.creator_slug} · ` : ''}
                                {u.id.slice(0, 8)}
                              </div>
                            </td>
                            <td style={{ padding: '10px 12px' }}>
                              <select
                                aria-label={`Role for ${u.display_name}`}
                                value={u.role}
                                onChange={(e) => handleUserAction(u, 'set_role', e.target.value)}
                                style={{
                                  backgroundColor: SURFACE.elevated,
                                  color: SURFACE.text,
                                  border: `1px solid ${SURFACE.border}`,
                                  borderRadius: 4,
                                  padding: '4px 8px',
                                  fontSize: 12,
                                }}
                              >
                                <option value="listener">listener</option>
                                <option value="creator">creator</option>
                                <option value="support_agent">support_agent</option>
                                <option value="moderator">moderator</option>
                                <option value="ml_ops">ml_ops</option>
                                <option value="finance_ops">finance_ops</option>
                                <option value="admin">admin</option>
                                <option value="super_admin">super_admin</option>
                              </select>
                            </td>
                            <td style={{ padding: '10px 12px' }}>
                              <span
                                style={{
                                  color: isSusp ? SURFACE.red : SURFACE.green,
                                  fontWeight: 500,
                                  fontSize: 12,
                                }}
                              >
                                {isSusp ? 'Suspended' : 'Active'}
                              </span>
                              {u.ban_reason && (
                                <div style={{ fontSize: 11, color: SURFACE.muted, marginTop: 2 }}>
                                  {u.ban_reason}
                                </div>
                              )}
                            </td>
                            <td style={{ padding: '10px 12px', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                              {u.strike_count}
                            </td>
                            <td style={{ padding: '10px 12px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                              <div style={{ display: 'inline-flex', gap: 6 }}>
                                <button
                                  type="button"
                                  aria-label={`Timeline for ${u.display_name}`}
                                  onClick={() => void handleOpenTimeline(u)}
                                  style={{
                                    background: 'transparent',
                                    color: SURFACE.text,
                                    border: `1px solid ${SURFACE.borderStrong}`,
                                    borderRadius: 5,
                                    padding: '5px 9px',
                                    fontSize: 12,
                                    cursor: 'pointer',
                                  }}
                                >
                                  Timeline
                                </button>
                                <button
                                  type="button"
                                  aria-label={`Force logout ${u.display_name}`}
                                  onClick={() => handleUserAction(u, 'force_logout')}
                                  style={{
                                    background: 'transparent',
                                    color: SURFACE.amber,
                                    border: `1px solid ${SURFACE.borderStrong}`,
                                    borderRadius: 5,
                                    padding: '5px 9px',
                                    fontSize: 12,
                                    cursor: 'pointer',
                                  }}
                                >
                                  Revoke
                                </button>
                                {isSusp ? (
                                  <button
                                    type="button"
                                    aria-label={`Restore ${u.display_name}`}
                                    onClick={() => handleUserAction(u, 'restore')}
                                    style={{
                                      backgroundColor: SURFACE.teal,
                                      color: '#FFFFFF',
                                      border: 'none',
                                      borderRadius: 5,
                                      padding: '5px 10px',
                                      fontSize: 12,
                                      fontWeight: 600,
                                      cursor: 'pointer',
                                    }}
                                  >
                                    Restore
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    aria-label={`Suspend ${u.display_name}`}
                                    onClick={() => handleUserAction(u, 'suspend')}
                                    style={{
                                      backgroundColor: SURFACE.red,
                                      color: '#FFFFFF',
                                      border: 'none',
                                      borderRadius: 5,
                                      padding: '5px 10px',
                                      fontSize: 12,
                                      fontWeight: 600,
                                      cursor: 'pointer',
                                    }}
                                  >
                                    Suspend
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {usersCursor && (
                <div>
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await opsFetch(`/api/ops/users?cursor=${encodeURIComponent(usersCursor)}`);
                      setUsers((prev) => [...prev, ...(res.data || [])]);
                      setUsersCursor(res.next_cursor || null);
                    }}
                    style={{
                      background: SURFACE.panel,
                      color: SURFACE.text,
                      border: `1px solid ${SURFACE.borderStrong}`,
                      borderRadius: 6,
                      padding: '8px 14px',
                      fontSize: 12,
                      cursor: 'pointer',
                    }}
                  >
                    Load next keyset page
                  </button>
                </div>
              )}

              {selectedTimelineUser && (
                <section
                  aria-label="User action timeline"
                  style={{
                    backgroundColor: SURFACE.panel,
                    border: `1px solid ${SURFACE.borderStrong}`,
                    borderRadius: 8,
                    padding: 16,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                    <h2 style={{ fontSize: 14, fontWeight: 600, margin: 0 }}>
                      Event Timeline · {selectedTimelineUser.display_name}
                    </h2>
                    <button
                      type="button"
                      onClick={() => setSelectedTimelineUser(null)}
                      style={{ background: 'none', border: 'none', color: SURFACE.muted, cursor: 'pointer', fontSize: 12 }}
                    >
                      Close
                    </button>
                  </div>
                  {timelineEvents.length === 0 ? (
                    <p style={{ fontSize: 13, color: SURFACE.muted, margin: 0 }}>
                      No recent user events recorded for this account.
                    </p>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {timelineEvents.map((ev) => (
                        <div
                          key={ev.id}
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            padding: '8px 0',
                            borderBottom: `1px solid ${SURFACE.border}`,
                            fontSize: 12,
                          }}
                        >
                          <span>
                            <strong>{ev.event_type}</strong> · {ev.platform}
                            {ev.app_version ? ` v${ev.app_version}` : ''}
                            {ev.country ? ` · ${ev.country}` : ''}
                          </span>
                          <span style={{ color: SURFACE.muted, fontVariantNumeric: 'tabular-nums' }}>
                            {ev.created_at.slice(0, 19).replace('T', ' ')}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              )}
            </div>
          )}

          {/* 3. MODERATION QUEUE */}
          {section === 'moderation' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
                <div>
                  <h1 style={{ fontSize: 20, fontWeight: 600, margin: '0 0 4px 0' }}>Unified Moderation Queue</h1>
                  <p style={{ fontSize: 13, color: SURFACE.muted, margin: 0 }}>
                    Exclusive 15-minute lease claiming (FOR UPDATE SKIP LOCKED) with optimistic version locks
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleClaimNextModeration()}
                  style={{
                    backgroundColor: SURFACE.teal,
                    color: '#FFFFFF',
                    border: 'none',
                    borderRadius: 6,
                    padding: '8px 14px',
                    fontSize: 13,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Claim Next Item
                </button>
              </div>

              <div
                style={{
                  backgroundColor: SURFACE.panel,
                  border: `1px solid ${SURFACE.border}`,
                  borderRadius: 8,
                  overflowX: 'auto',
                }}
              >
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                  <thead>
                    <tr style={{ borderBottom: `1px solid ${SURFACE.border}`, textAlign: 'left', color: SURFACE.muted }}>
                      <th style={{ padding: '10px 12px', fontWeight: 500 }}>Item</th>
                      <th style={{ padding: '10px 12px', fontWeight: 500 }}>Source & Reason</th>
                      <th style={{ padding: '10px 12px', fontWeight: 500, textAlign: 'right' }}>Reports</th>
                      <th style={{ padding: '10px 12px', fontWeight: 500 }}>State</th>
                      <th style={{ padding: '10px 12px', fontWeight: 500, textAlign: 'right' }}>Decision</th>
                    </tr>
                  </thead>
                  <tbody>
                    {moderation.length === 0 ? (
                      <tr>
                        <td colSpan={5} style={{ padding: 24, textAlign: 'center', color: SURFACE.muted }}>
                          Moderation queue is clear.
                        </td>
                      </tr>
                    ) : (
                      moderation.map((m) => (
                        <tr key={m.id} style={{ borderBottom: `1px solid ${SURFACE.border}` }}>
                          <td style={{ padding: '10px 12px' }}>
                            <div style={{ fontWeight: 500 }}>{m.target_title || m.target_id}</div>
                            <div style={{ fontSize: 12, color: SURFACE.muted }}>
                              {m.target_type} · priority {m.priority} · v{m.version_token}
                            </div>
                          </td>
                          <td style={{ padding: '10px 12px' }}>
                            <div>{m.reason}</div>
                            <div style={{ fontSize: 12, color: SURFACE.muted }}>{m.source}</div>
                          </td>
                          <td style={{ padding: '10px 12px', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                            {m.report_count}
                          </td>
                          <td style={{ padding: '10px 12px', fontSize: 12 }}>
                            <span style={{ color: m.status === 'claimed' ? SURFACE.teal : SURFACE.amber }}>
                              {m.status === 'claimed' ? 'Claimed (15m lease)' : m.status}
                            </span>
                          </td>
                          <td style={{ padding: '10px 12px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                            <div style={{ display: 'inline-flex', gap: 6 }}>
                              <button
                                type="button"
                                aria-label={`Approve ${m.target_title || m.id}`}
                                onClick={() => handleResolveModeration(m, 'approve')}
                                style={{
                                  background: 'transparent',
                                  color: SURFACE.green,
                                  border: `1px solid ${SURFACE.borderStrong}`,
                                  borderRadius: 5,
                                  padding: '5px 10px',
                                  fontSize: 12,
                                  cursor: 'pointer',
                                }}
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                aria-label={`Takedown ${m.target_title || m.id}`}
                                onClick={() => handleResolveModeration(m, 'takedown')}
                                style={{
                                  backgroundColor: SURFACE.red,
                                  color: '#FFFFFF',
                                  border: 'none',
                                  borderRadius: 5,
                                  padding: '5px 10px',
                                  fontSize: 12,
                                  fontWeight: 600,
                                  cursor: 'pointer',
                                }}
                              >
                                Takedown
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 4. CATALOG & SOFT-DELETE RECOVERY BIN */}
          {section === 'content' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 12 }}>
                <div>
                  <h1 style={{ fontSize: 20, fontWeight: 600, margin: '0 0 4px 0' }}>Catalog & Soft-Delete Recovery</h1>
                  <p style={{ fontSize: 13, color: SURFACE.muted, margin: 0 }}>
                    Zero irreversible hard deletes · Takedowns set tombstones and enqueue async asset/cache cleanup
                  </p>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <select
                    aria-label="Content type"
                    value={contentType}
                    onChange={(e) => setContentType(e.target.value as 'track' | 'book' | 'clip' | 'social_post')}
                    style={{
                      backgroundColor: SURFACE.elevated,
                      color: SURFACE.text,
                      border: `1px solid ${SURFACE.borderStrong}`,
                      borderRadius: 6,
                      padding: '7px 10px',
                      fontSize: 13,
                    }}
                  >
                    <option value="track">Tracks</option>
                    <option value="book">Books</option>
                    <option value="clip">Lamhat Clips</option>
                    <option value="social_post">Social Posts</option>
                  </select>
                  <div style={{ display: 'inline-flex', backgroundColor: SURFACE.elevated, padding: 3, borderRadius: 6 }}>
                    {(['active', 'deleted'] as const).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setContentDeletedFilter(mode)}
                        style={{
                          padding: '5px 10px',
                          borderRadius: 4,
                          border: 'none',
                          backgroundColor: contentDeletedFilter === mode ? SURFACE.teal : 'transparent',
                          color: contentDeletedFilter === mode ? '#FFFFFF' : SURFACE.muted,
                          fontSize: 12,
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        {mode === 'active' ? 'Active Catalog' : 'Recovery Bin'}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div
                style={{
                  backgroundColor: SURFACE.panel,
                  border: `1px solid ${SURFACE.border}`,
                  borderRadius: 8,
                  overflowX: 'auto',
                }}
              >
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                  <thead>
                    <tr style={{ borderBottom: `1px solid ${SURFACE.border}`, textAlign: 'left', color: SURFACE.muted }}>
                      <th style={{ padding: '10px 12px', fontWeight: 500 }}>Title</th>
                      <th style={{ padding: '10px 12px', fontWeight: 500 }}>Status</th>
                      <th style={{ padding: '10px 12px', fontWeight: 500, textAlign: 'right' }}>Created</th>
                      <th style={{ padding: '10px 12px', fontWeight: 500, textAlign: 'right' }}>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleContent.length === 0 ? (
                      <tr>
                        <td colSpan={4} style={{ padding: 24, textAlign: 'center', color: SURFACE.muted }}>
                          No {contentDeletedFilter === 'deleted' ? 'soft-deleted' : 'active'} items in this view.
                        </td>
                      </tr>
                    ) : (
                      visibleContent.map((item) => (
                        <tr key={item.id} style={{ borderBottom: `1px solid ${SURFACE.border}` }}>
                          <td style={{ padding: '10px 12px' }}>
                            <div style={{ fontWeight: 500 }}>{item.title}</div>
                            <div style={{ fontSize: 12, color: SURFACE.muted, fontFamily: 'monospace' }}>
                              {item.content_type} · {item.id.slice(0, 8)}
                            </div>
                          </td>
                          <td style={{ padding: '10px 12px', fontSize: 12 }}>
                            {item.deleted_at ? (
                              <div>
                                <span style={{ color: SURFACE.red }}>Soft-deleted</span>
                                {item.delete_reason && (
                                  <div style={{ color: SURFACE.muted, fontSize: 11 }}>{item.delete_reason}</div>
                                )}
                              </div>
                            ) : (
                              <span style={{ color: SURFACE.green }}>Published</span>
                            )}
                          </td>
                          <td style={{ padding: '10px 12px', textAlign: 'right', color: SURFACE.muted, fontVariantNumeric: 'tabular-nums' }}>
                            {item.created_at.slice(0, 10)}
                          </td>
                          <td style={{ padding: '10px 12px', textAlign: 'right' }}>
                            {item.deleted_at ? (
                              <button
                                type="button"
                                aria-label={`Restore ${item.title}`}
                                onClick={() => handleContentOp(item, 'restore')}
                                style={{
                                  backgroundColor: SURFACE.teal,
                                  color: '#FFFFFF',
                                  border: 'none',
                                  borderRadius: 5,
                                  padding: '5px 11px',
                                  fontSize: 12,
                                  fontWeight: 600,
                                  cursor: 'pointer',
                                }}
                              >
                                Restore
                              </button>
                            ) : (
                              <button
                                type="button"
                                aria-label={`Soft-takedown ${item.title}`}
                                onClick={() => handleContentOp(item, 'takedown')}
                                style={{
                                  backgroundColor: SURFACE.red,
                                  color: '#FFFFFF',
                                  border: 'none',
                                  borderRadius: 5,
                                  padding: '5px 11px',
                                  fontSize: 12,
                                  fontWeight: 600,
                                  cursor: 'pointer',
                                }}
                              >
                                Soft-Takedown
                              </button>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 5. KILL SWITCHES & FLEET VERSION POLICY */}
          {section === 'config' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 820 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
                <div>
                  <h1 style={{ fontSize: 20, fontWeight: 600, margin: '0 0 4px 0' }}>Kill Switches & Fleet Policy</h1>
                  <p style={{ fontSize: 13, color: SURFACE.muted, margin: 0 }}>
                    Single authoritative config (v{config.version}) · Synced to Aeon, Edge KV, and Web/Android/Tauri clients
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleSaveConfig}
                  style={{
                    backgroundColor: SURFACE.teal,
                    color: '#FFFFFF',
                    border: 'none',
                    borderRadius: 6,
                    padding: '8px 16px',
                    fontSize: 13,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Publish Policy Changes
                </button>
              </div>

              <div
                style={{
                  backgroundColor: SURFACE.panel,
                  border: `1px solid ${SURFACE.border}`,
                  borderRadius: 8,
                  padding: 18,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 14,
                }}
              >
                {[
                  {
                    key: 'maintenance_mode' as const,
                    label: 'Maintenance Mode (Blocks all non-Ops traffic)',
                    danger: true,
                  },
                  { key: 'signups_enabled' as const, label: 'Allow New Account Signups', danger: false },
                  { key: 'uploads_enabled' as const, label: 'Allow Creator Media Uploads', danger: false },
                  { key: 'comments_enabled' as const, label: 'Allow Community Comments', danger: false },
                ].map((toggle) => (
                  <label
                    key={toggle.key}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      paddingBottom: 12,
                      borderBottom: `1px solid ${SURFACE.border}`,
                      cursor: 'pointer',
                    }}
                  >
                    <span style={{ fontSize: 13, color: toggle.danger && configDraft[toggle.key] ? SURFACE.red : SURFACE.text }}>
                      {toggle.label}
                    </span>
                    <input
                      type="checkbox"
                      checked={Boolean(configDraft[toggle.key])}
                      onChange={(e) =>
                        setConfigDraft((prev) => ({ ...prev, [toggle.key]: e.target.checked }))
                      }
                      style={{
                        width: 16,
                        height: 16,
                        accentColor: toggle.danger ? SURFACE.red : SURFACE.teal,
                        cursor: 'pointer',
                      }}
                    />
                  </label>
                ))}

                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <label htmlFor="ops-announcement" style={{ fontSize: 12, color: SURFACE.muted }}>
                    Global Announcement Banner
                  </label>
                  <input
                    id="ops-announcement"
                    type="text"
                    value={configDraft.announcement_banner}
                    onChange={(e) =>
                      setConfigDraft((prev) => ({ ...prev, announcement_banner: e.target.value }))
                    }
                    style={{
                      backgroundColor: SURFACE.elevated,
                      color: SURFACE.text,
                      border: `1px solid ${SURFACE.borderStrong}`,
                      borderRadius: 6,
                      padding: '8px 10px',
                      fontSize: 13,
                    }}
                  />
                </div>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                    gap: 12,
                    paddingTop: 4,
                  }}
                >
                  {[
                    { id: 'min-web', key: 'min_supported_version_web' as const, label: 'Min Web Version' },
                    { id: 'min-android', key: 'min_supported_version_android' as const, label: 'Min Android Version' },
                    { id: 'min-tauri', key: 'min_supported_version_tauri' as const, label: 'Min Tauri Version' },
                  ].map((field) => (
                    <div key={field.key} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      <label htmlFor={field.id} style={{ fontSize: 12, color: SURFACE.muted }}>
                        {field.label}
                      </label>
                      <input
                        id={field.id}
                        type="text"
                        value={configDraft[field.key]}
                        onChange={(e) =>
                          setConfigDraft((prev) => ({ ...prev, [field.key]: e.target.value }))
                        }
                        style={{
                          backgroundColor: SURFACE.elevated,
                          color: SURFACE.text,
                          border: `1px solid ${SURFACE.borderStrong}`,
                          borderRadius: 6,
                          padding: '8px 10px',
                          fontSize: 13,
                          fontFamily: 'monospace',
                        }}
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* 6. IMMUTABLE AUDIT TRAIL */}
          {section === 'audit' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 12 }}>
                <div>
                  <h1 style={{ fontSize: 20, fontWeight: 600, margin: '0 0 4px 0' }}>Immutable Audit Trail</h1>
                  <p style={{ fontSize: 13, color: SURFACE.muted, margin: 0 }}>
                    Append-only database ledger with field-level before/after diffs and mandatory reason strings
                  </p>
                </div>
                <input
                  aria-label="Filter audit logs"
                  type="search"
                  value={auditActionFilter}
                  onChange={(e) => setAuditActionFilter(e.target.value)}
                  placeholder="Filter by action, target, or reason"
                  style={{
                    backgroundColor: SURFACE.elevated,
                    color: SURFACE.text,
                    border: `1px solid ${SURFACE.borderStrong}`,
                    borderRadius: 6,
                    padding: '7px 10px',
                    fontSize: 13,
                    minWidth: 240,
                  }}
                />
              </div>

              <div
                style={{
                  backgroundColor: SURFACE.panel,
                  border: `1px solid ${SURFACE.border}`,
                  borderRadius: 8,
                  overflowX: 'auto',
                }}
              >
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                  <thead>
                    <tr style={{ borderBottom: `1px solid ${SURFACE.border}`, textAlign: 'left', color: SURFACE.muted }}>
                      <th style={{ padding: '10px 12px', fontWeight: 500 }}>Action</th>
                      <th style={{ padding: '10px 12px', fontWeight: 500 }}>Actor</th>
                      <th style={{ padding: '10px 12px', fontWeight: 500 }}>Reason</th>
                      <th style={{ padding: '10px 12px', fontWeight: 500 }}>Diff</th>
                      <th style={{ padding: '10px 12px', fontWeight: 500, textAlign: 'right' }}>Time</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleAudits.length === 0 ? (
                      <tr>
                        <td colSpan={5} style={{ padding: 24, textAlign: 'center', color: SURFACE.muted }}>
                          No audit entries found.
                        </td>
                      </tr>
                    ) : (
                      visibleAudits.map((row) => {
                        const expanded = expandedAuditId === row.id;
                        return (
                          <React.Fragment key={row.id}>
                            <tr style={{ borderBottom: `1px solid ${SURFACE.border}` }}>
                              <td style={{ padding: '10px 12px', fontFamily: 'monospace', fontSize: 12 }}>
                                {row.action}
                                <div style={{ color: SURFACE.muted, fontSize: 11 }}>
                                  {row.target_type} / {row.target_id.slice(0, 8)}
                                </div>
                              </td>
                              <td style={{ padding: '10px 12px', fontSize: 12 }}>
                                {row.actor_email || row.actor_id}
                                <div style={{ color: SURFACE.muted, fontSize: 11 }}>
                                  {row.actor_role} {row.step_up_verified ? '· step-up verified' : ''}
                                </div>
                              </td>
                              <td style={{ padding: '10px 12px' }}>{row.reason}</td>
                              <td style={{ padding: '10px 12px' }}>
                                <button
                                  type="button"
                                  aria-expanded={expanded}
                                  onClick={() => setExpandedAuditId(expanded ? null : row.id)}
                                  style={{
                                    background: 'transparent',
                                    color: SURFACE.teal,
                                    border: `1px solid ${SURFACE.borderStrong}`,
                                    borderRadius: 4,
                                    padding: '4px 8px',
                                    fontSize: 12,
                                    cursor: 'pointer',
                                  }}
                                >
                                  {expanded ? 'Hide diff' : `${row.diff_fields?.length || 0} field(s)`}
                                </button>
                              </td>
                              <td style={{ padding: '10px 12px', textAlign: 'right', color: SURFACE.muted, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                                {row.created_at.slice(0, 19).replace('T', ' ')}
                              </td>
                            </tr>
                            {expanded && (
                              <tr style={{ backgroundColor: SURFACE.elevated, borderBottom: `1px solid ${SURFACE.border}` }}>
                                <td colSpan={5} style={{ padding: '12px 16px' }}>
                                  {(row.diff_fields || []).length === 0 ? (
                                    <span style={{ fontSize: 12, color: SURFACE.muted }}>No field changes captured.</span>
                                  ) : (
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontFamily: 'monospace', fontSize: 12 }}>
                                      {row.diff_fields.map((d) => (
                                        <div key={d.field}>
                                          <span style={{ color: SURFACE.muted }}>{d.field}:</span>{' '}
                                          <span style={{ color: SURFACE.red }}>{formatDiffValue(d.before)}</span>{' '}
                                          <span style={{ color: SURFACE.muted }}>-&gt;</span>{' '}
                                          <span style={{ color: SURFACE.green }}>{formatDiffValue(d.after)}</span>
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 7. JOBS & SYSTEM HEALTH */}
          {section === 'jobs' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
                <div>
                  <h1 style={{ fontSize: 20, fontWeight: 600, margin: '0 0 4px 0' }}>Durable Jobs & Queue Health</h1>
                  <p style={{ fontSize: 13, color: SURFACE.muted, margin: 0 }}>
                    Async asset cleanup, session revocations, account purges, and counter rollups
                  </p>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <select
                    aria-label="Filter job status"
                    value={jobStatusFilter}
                    onChange={(e) => setJobStatusFilter(e.target.value)}
                    style={{
                      backgroundColor: SURFACE.elevated,
                      color: SURFACE.text,
                      border: `1px solid ${SURFACE.borderStrong}`,
                      borderRadius: 6,
                      padding: '7px 10px',
                      fontSize: 13,
                    }}
                  >
                    <option value="all">All statuses</option>
                    <option value="pending">Pending</option>
                    <option value="failed">Failed</option>
                    <option value="dead_letter">Dead Letter</option>
                    <option value="completed">Completed</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => void handleDrainJobs()}
                    style={{
                      backgroundColor: SURFACE.teal,
                      color: '#FFFFFF',
                      border: 'none',
                      borderRadius: 6,
                      padding: '8px 14px',
                      fontSize: 13,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Drain Queue Now
                  </button>
                </div>
              </div>

              <div
                style={{
                  backgroundColor: SURFACE.panel,
                  border: `1px solid ${SURFACE.border}`,
                  borderRadius: 8,
                  overflowX: 'auto',
                }}
              >
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                  <thead>
                    <tr style={{ borderBottom: `1px solid ${SURFACE.border}`, textAlign: 'left', color: SURFACE.muted }}>
                      <th style={{ padding: '10px 12px', fontWeight: 500 }}>Job Type</th>
                      <th style={{ padding: '10px 12px', fontWeight: 500 }}>Status</th>
                      <th style={{ padding: '10px 12px', fontWeight: 500, textAlign: 'right' }}>Attempts</th>
                      <th style={{ padding: '10px 12px', fontWeight: 500 }}>Last Error</th>
                      <th style={{ padding: '10px 12px', fontWeight: 500, textAlign: 'right' }}>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleJobs.length === 0 ? (
                      <tr>
                        <td colSpan={5} style={{ padding: 24, textAlign: 'center', color: SURFACE.muted }}>
                          No jobs in this filter.
                        </td>
                      </tr>
                    ) : (
                      visibleJobs.map((j) => (
                        <tr key={j.id} style={{ borderBottom: `1px solid ${SURFACE.border}` }}>
                          <td style={{ padding: '10px 12px', fontFamily: 'monospace', fontSize: 12 }}>
                            {j.job_type}
                            <div style={{ color: SURFACE.muted, fontSize: 11 }}>{j.id.slice(0, 8)}</div>
                          </td>
                          <td style={{ padding: '10px 12px', fontSize: 12 }}>
                            <span
                              style={{
                                color:
                                  j.status === 'completed'
                                    ? SURFACE.green
                                    : j.status === 'failed' || j.status === 'dead_letter'
                                      ? SURFACE.red
                                      : SURFACE.amber,
                              }}
                            >
                              {j.status}
                            </span>
                          </td>
                          <td style={{ padding: '10px 12px', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                            {j.attempts} / {j.max_attempts}
                          </td>
                          <td style={{ padding: '10px 12px', fontSize: 12, color: SURFACE.muted }}>
                            {j.last_error || '—'}
                          </td>
                          <td style={{ padding: '10px 12px', textAlign: 'right' }}>
                            {(j.status === 'failed' || j.status === 'dead_letter') && (
                              <button
                                type="button"
                                aria-label={`Retry job ${j.job_type}`}
                                onClick={() => void handleRetryJob(j.id)}
                                style={{
                                  background: 'transparent',
                                  color: SURFACE.text,
                                  border: `1px solid ${SURFACE.borderStrong}`,
                                  borderRadius: 5,
                                  padding: '5px 10px',
                                  fontSize: 12,
                                  cursor: 'pointer',
                                }}
                              >
                                Retry
                              </button>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Step-Up & Mandatory Reason Confirmation Dialog */}
      {modal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="ops-modal-title"
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(0,0,0,0.72)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
            zIndex: 9999,
          }}
        >
          <form
            onSubmit={submitActionModal}
            style={{
              width: '100%',
              maxWidth: 480,
              backgroundColor: SURFACE.panel,
              border: `1px solid ${SURFACE.borderStrong}`,
              borderRadius: 10,
              padding: 20,
              display: 'flex',
              flexDirection: 'column',
              gap: 14,
            }}
          >
            <h2 id="ops-modal-title" style={{ fontSize: 16, fontWeight: 600, margin: 0 }}>
              {modal.title}
            </h2>
            <p style={{ fontSize: 13, color: SURFACE.muted, margin: 0, lineHeight: 1.5 }}>
              {modal.description}
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <label htmlFor="ops-action-reason" style={{ fontSize: 12, color: SURFACE.text, fontWeight: 500 }}>
                Audit Reason (required, min 8 characters)
              </label>
              <textarea
                id="ops-action-reason"
                rows={3}
                value={modalReason}
                onChange={(e) => setModalReason(e.target.value)}
                placeholder="State the operational or policy justification..."
                style={{
                  backgroundColor: SURFACE.elevated,
                  color: SURFACE.text,
                  border: `1px solid ${SURFACE.borderStrong}`,
                  borderRadius: 6,
                  padding: '8px 10px',
                  fontSize: 13,
                  resize: 'vertical',
                }}
              />
            </div>

            {modal.requireStepUp && (
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={modalStepUp}
                  onChange={(e) => setModalStepUp(e.target.checked)}
                  style={{ width: 16, height: 16, accentColor: SURFACE.teal, cursor: 'pointer' }}
                />
                <span>Step-up verification: I confirm this privileged operation.</span>
              </label>
            )}

            {modalError && (
              <div role="alert" style={{ fontSize: 12, color: SURFACE.red }}>
                {modalError}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
              <button
                type="button"
                onClick={() => setModal(null)}
                disabled={modalBusy}
                style={{
                  background: 'transparent',
                  color: SURFACE.muted,
                  border: `1px solid ${SURFACE.borderStrong}`,
                  borderRadius: 6,
                  padding: '8px 14px',
                  fontSize: 13,
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={modalBusy}
                style={{
                  backgroundColor: modal.requireStepUp ? SURFACE.red : SURFACE.teal,
                  color: '#FFFFFF',
                  border: 'none',
                  borderRadius: 6,
                  padding: '8px 16px',
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {modalBusy ? 'Executing...' : modal.confirmLabel}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
