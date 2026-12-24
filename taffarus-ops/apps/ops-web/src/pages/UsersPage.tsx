import {
  ArrowClockwiseIcon,
  EraserIcon,
  EyeSlashIcon,
  FireIcon,
  ImageBrokenIcon,
  PencilSimpleIcon,
  PlusIcon,
  ProhibitIcon,
  SignOutIcon,
  TrashIcon,
} from "@phosphor-icons/react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { FlatTable, type Column } from "../components/FlatTable";
import {
  Badge,
  Button,
  MetricStrip,
  PageHeader,
  Switch,
} from "../components/Primitives";
import { ReasonDrawer, type ReasonSubmission } from "../components/ReasonDrawer";
import { SlideOver } from "../components/SlideOver";
import { opsRequest } from "../lib/opsClient";

const PERMISSION_LABELS: { key: string; label: string }[] = [
  { key: "can_upload", label: "Upload Audio, Video & Books" },
  { key: "can_post_clips", label: "Post Clips" },
  { key: "can_edit_profile", label: "Edit Profile (Avatar, Name, Bio)" },
  { key: "can_submit_reports", label: "Submit Reports" },
  { key: "can_share_lists", label: "Share Public Lists" },
];

type TabKey = "accounts" | "terms" | "blocks";
type StatusFilter = "all" | "banned" | "locked" | "shadow";

interface UserListItem {
  id: string;
  email: string | null;
  displayName: string;
  handle: string;
  bio: string;
  avatarUrl: string | null;
  createdAt: string | null;
  lastSignInAt: string | null;
  isBanned: boolean;
  bannedUntil: number | null;
  isShadowMuted: boolean;
  lockedPermissions: Record<string, number>;
  activeLockCount: number;
}

interface UsersListResponse {
  users: UserListItem[];
  stats: {
    loaded: number;
    banned: number;
    withFeatureLocks: number;
    shadowMuted: number;
    reservedTerms: number;
    blockedIdentities: number;
  };
}

interface UserDetailResponse {
  profile: UserListItem;
  locks: {
    isBanned: boolean;
    bannedUntil: number | null;
    isShadowMuted: boolean;
    forceLogoutBefore: number;
    lockedPermissions: Record<string, number>;
  };
  reportsSubmitted: number;
  actions: {
    id: string;
    action_type: string;
    locked_permission: string | null;
    reason_code: string;
    public_reason: string;
    expires_at: number | null;
    status: string;
    created_at: number;
  }[];
  notices: {
    id: string;
    title: string;
    email_status: string;
    email_provider: string | null;
    created_at: number;
  }[];
}

interface TermRow {
  id: string;
  term: string;
  kind: "reserved_handle" | "blocked_slur" | "blocked_domain";
  added_by: string;
  created_at: number;
}

interface BlockRow {
  id: string;
  kind: "ip" | "device_hash" | "asn";
  value: string;
  reason: string;
  expires_at: number | null;
  added_by: string;
  created_at: number;
}

interface PendingDrawerAction {
  action: string;
  title: string;
  targetSummary: string;
  allowDuration: boolean;
  permission?: string;
  extra?: Record<string, unknown>;
}

export function UsersPage() {
  const [tab, setTab] = useState<TabKey>("accounts");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [data, setData] = useState<UsersListResponse | null>(null);
  const [terms, setTerms] = useState<TermRow[]>([]);
  const [blocks, setBlocks] = useState<BlockRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [detail, setDetail] = useState<UserDetailResponse | null>(null);
  const [renameName, setRenameName] = useState("");
  const [renameHandle, setRenameHandle] = useState("");
  const [hardDeleteAvatar, setHardDeleteAvatar] = useState(false);

  const [pendingAction, setPendingAction] =
    useState<PendingDrawerAction | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [newTerm, setNewTerm] = useState("");
  const [newTermKind, setNewTermKind] =
    useState<TermRow["kind"]>("reserved_handle");
  const [newBlockKind, setNewBlockKind] = useState<BlockRow["kind"]>("ip");
  const [newBlockValue, setNewBlockValue] = useState("");
  const [newBlockReason, setNewBlockReason] = useState("");
  const [newBlockDuration, setNewBlockDuration] = useState("permanent");

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [usersRes, termsRes, blocksRes] = await Promise.all([
        opsRequest<UsersListResponse>("/v1/ops/users"),
        opsRequest<{ terms: TermRow[] }>("/v1/ops/users/terms"),
        opsRequest<{ blocks: BlockRow[] }>("/v1/ops/users/blocks"),
      ]);
      setData(usersRes);
      setTerms(termsRes.terms);
      setBlocks(blocksRes.blocks);
    } catch (e) {
      setFeedback(e instanceof Error ? e.message : "Failed to load users data.");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadDetail = useCallback(async (userId: string) => {
    setSelectedUserId(userId);
    setDetail(null);
    setHardDeleteAvatar(false);
    try {
      const res = await opsRequest<UserDetailResponse>(
        `/v1/ops/users/${encodeURIComponent(userId)}`
      );
      setDetail(res);
      setRenameName(res.profile.displayName);
      setRenameHandle(res.profile.handle);
    } catch (e) {
      setFeedback(
        e instanceof Error ? e.message : "Failed to load user details."
      );
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const filteredUsers = useMemo(() => {
    const list = data?.users ?? [];
    if (statusFilter === "banned") return list.filter((u) => u.isBanned);
    if (statusFilter === "locked") {
      return list.filter((u) => u.activeLockCount > 0);
    }
    if (statusFilter === "shadow") return list.filter((u) => u.isShadowMuted);
    return list;
  }, [data, statusFilter]);

  const confirmAction = async (submission: ReasonSubmission) => {
    if (!pendingAction || !selectedUserId) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await opsRequest<{ ok: boolean; actionId?: string }>(
        `/v1/ops/users/${encodeURIComponent(selectedUserId)}/action`,
        {
          method: "POST",
          body: JSON.stringify({
            action: pendingAction.action,
            permission: pendingAction.permission,
            reasonCode: submission.reasonCode,
            publicReason: submission.publicReason,
            internalNote: submission.internalNote,
            durationHours: submission.durationHours,
            ...(pendingAction.extra ?? {}),
          }),
        }
      );
      setPendingAction(null);
      setFeedback(
        res.actionId
          ? `Applied ${pendingAction.title} (${res.actionId}). In-app notice and email queued.`
          : `Applied ${pendingAction.title}.`
      );
      await Promise.all([loadDetail(selectedUserId), loadAll()]);
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddTerm = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newTerm.trim();
    if (!cleaned) return;
    try {
      await opsRequest("/v1/ops/users/terms", {
        method: "POST",
        body: JSON.stringify({ term: cleaned, kind: newTermKind }),
      });
      setNewTerm("");
      setFeedback(`Added "${cleaned}" to ${newTermKind} and synced to edge KV.`);
      await loadAll();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Failed to add term.");
    }
  };

  const handleDeleteTerm = async (term: string) => {
    try {
      await opsRequest(`/v1/ops/users/terms/${encodeURIComponent(term)}`, {
        method: "DELETE",
      });
      setFeedback(`Removed "${term}" from blocklist.`);
      await loadAll();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Failed to remove term.");
    }
  };

  const handleAddBlock = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = newBlockValue.trim();
    if (!val) return;
    try {
      await opsRequest("/v1/ops/users/blocks", {
        method: "POST",
        body: JSON.stringify({
          kind: newBlockKind,
          value: val,
          reason: newBlockReason.trim() || "Blocked by admin",
          durationHours:
            newBlockDuration === "permanent" ? null : Number(newBlockDuration),
        }),
      });
      setNewBlockValue("");
      setNewBlockReason("");
      setFeedback(`Blocked ${newBlockKind}: ${val} and synced to edge KV.`);
      await loadAll();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Failed to add block.");
    }
  };

  const handleDeleteBlock = async (id: string) => {
    try {
      await opsRequest(`/v1/ops/users/blocks/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      setFeedback("Identity block removed.");
      await loadAll();
    } catch (err) {
      setFeedback(
        err instanceof Error ? err.message : "Failed to remove block."
      );
    }
  };

  const userColumns: Column<UserListItem>[] = [
    {
      key: "user",
      header: "Account",
      sortValue: (u) => u.displayName || u.email || u.id,
      render: (u) => (
        <div>
          <div>{u.displayName || "Unnamed User"}</div>
          <div className="bar-row-sub">
            {u.handle ? `@${u.handle} · ` : ""}
            {u.email || u.id}
          </div>
        </div>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (u) => {
        if (u.isBanned) {
          return (
            <Badge variant="solid">
              {u.bannedUntil ? "Suspended" : "Banned"}
            </Badge>
          );
        }
        if (u.isShadowMuted) return <Badge variant="muted">Shadow-Muted</Badge>;
        if (u.activeLockCount > 0) {
          return <Badge variant="muted">{u.activeLockCount} locked</Badge>;
        }
        return <Badge variant="plain">Active</Badge>;
      },
    },
    {
      key: "created",
      header: "Joined",
      sortValue: (u) => u.createdAt ?? "",
      render: (u) =>
        u.createdAt ? new Date(u.createdAt).toLocaleDateString() : "—",
    },
    {
      key: "signin",
      header: "Last Seen",
      align: "right",
      sortValue: (u) => u.lastSignInAt ?? "",
      render: (u) =>
        u.lastSignInAt ? new Date(u.lastSignInAt).toLocaleDateString() : "—",
    },
  ];

  const termColumns: Column<TermRow>[] = [
    {
      key: "term",
      header: "Term / Handle / Domain",
      sortValue: (r) => r.term,
      render: (r) => r.term,
    },
    {
      key: "kind",
      header: "Type",
      render: (r) => <Badge variant="muted">{r.kind}</Badge>,
    },
    { key: "added_by", header: "Added By", render: (r) => r.added_by },
    {
      key: "remove",
      header: "",
      align: "right",
      render: (r) => (
        <Button
          variant="ghost"
          onClick={() => handleDeleteTerm(r.term)}
          aria-label="Delete term"
        >
          <TrashIcon />
        </Button>
      ),
    },
  ];

  const blockColumns: Column<BlockRow>[] = [
    { key: "value", header: "Value", render: (r) => r.value },
    {
      key: "kind",
      header: "Type",
      render: (r) => <Badge variant="muted">{r.kind}</Badge>,
    },
    { key: "reason", header: "Reason", render: (r) => r.reason },
    {
      key: "expires",
      header: "Expires",
      render: (r) =>
        r.expires_at ? new Date(r.expires_at).toLocaleDateString() : "Permanent",
    },
    {
      key: "remove",
      header: "",
      align: "right",
      render: (r) => (
        <Button
          variant="ghost"
          onClick={() => handleDeleteBlock(r.id)}
          aria-label="Unblock"
        >
          <TrashIcon />
        </Button>
      ),
    },
  ];

  const isPermLocked = (permKey: string) => {
    const exp = detail?.locks.lockedPermissions[permKey];
    if (exp === undefined) return false;
    return exp === 0 || exp > Date.now();
  };

  return (
    <>
      <PageHeader
        title="Users & Profile Control"
        subtitle="Instant profile overrides, granular permission locks, bans, reserved names, and edge blocks."
        actions={
          <>
            <div className="filter-pills">
              {(["accounts", "terms", "blocks"] as TabKey[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  className="filter-pill"
                  data-active={tab === t}
                  onClick={() => setTab(t)}
                >
                  {t === "accounts"
                    ? "Accounts"
                    : t === "terms"
                      ? "Reserved & Blocked Terms"
                      : "IP / Device / ASN Bans"}
                </button>
              ))}
            </div>
            <Button onClick={loadAll} disabled={loading}>
              <ArrowClockwiseIcon />
              <span>Refresh</span>
            </Button>
          </>
        }
      />

      {feedback && (
        <div className="status-note" role="status">
          {feedback}
        </div>
      )}

      {data && (
        <MetricStrip
          items={[
            { label: "Loaded Accounts", value: data.stats.loaded.toLocaleString() },
            {
              label: "Suspended / Banned",
              value: data.stats.banned.toLocaleString(),
            },
            {
              label: "Feature-Locked Users",
              value: data.stats.withFeatureLocks.toLocaleString(),
            },
            {
              label: "Reserved & Blocked Terms",
              value: data.stats.reservedTerms.toLocaleString(),
            },
            {
              label: "Active IP/Device Bans",
              value: data.stats.blockedIdentities.toLocaleString(),
            },
          ]}
        />
      )}

      {tab === "accounts" && (
        <FlatTable
          rows={filteredUsers}
          columns={userColumns}
          searchPlaceholder="Search by name, @handle, email, or user ID..."
          searchFilter={(u, q) =>
            u.id.toLowerCase().includes(q) ||
            (u.email ?? "").toLowerCase().includes(q) ||
            u.displayName.toLowerCase().includes(q) ||
            u.handle.toLowerCase().includes(q)
          }
          filters={[
            { key: "all", label: "All" },
            { key: "banned", label: "Banned" },
            { key: "locked", label: "Locked" },
            { key: "shadow", label: "Shadow-Muted" },
          ]}
          activeFilter={statusFilter}
          onFilterChange={(k) => setStatusFilter(k as StatusFilter)}
          onRowClick={(u) => loadDetail(u.id)}
          emptyText="No matching accounts."
        />
      )}

      {tab === "terms" && (
        <section className="ops-section">
          <form className="inline-form" onSubmit={handleAddTerm}>
            <div className="field">
              <label className="field-label" htmlFor="new-term">
                Term, Handle, or Domain
              </label>
              <input
                id="new-term"
                className="input"
                value={newTerm}
                onChange={(e) => setNewTerm(e.target.value)}
                placeholder="e.g. taffarus_official or spam.xyz"
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="new-term-kind">
                Rule Type
              </label>
              <select
                id="new-term-kind"
                className="select"
                value={newTermKind}
                onChange={(e) =>
                  setNewTermKind(e.target.value as TermRow["kind"])
                }
              >
                <option value="reserved_handle">
                  Reserved Handle / Scholar Name
                </option>
                <option value="blocked_slur">
                  Blocked Slur / Blasphemy Term
                </option>
                <option value="blocked_domain">Blocked Bio / Spam Domain</option>
              </select>
            </div>
            <Button variant="primary" type="submit">
              <PlusIcon />
              <span>Add Rule</span>
            </Button>
          </form>

          <FlatTable
            rows={terms}
            columns={termColumns}
            searchPlaceholder="Filter terms..."
            searchFilter={(r, q) => r.term.includes(q) || r.kind.includes(q)}
            emptyText="No reserved names or blocked terms configured yet."
          />
        </section>
      )}

      {tab === "blocks" && (
        <section className="ops-section">
          <form className="inline-form" onSubmit={handleAddBlock}>
            <div className="field">
              <label className="field-label" htmlFor="block-kind">
                Identifier Type
              </label>
              <select
                id="block-kind"
                className="select"
                value={newBlockKind}
                onChange={(e) =>
                  setNewBlockKind(e.target.value as BlockRow["kind"])
                }
              >
                <option value="ip">IP Address</option>
                <option value="device_hash">Device Hash</option>
                <option value="asn">ASN Network</option>
              </select>
            </div>
            <div className="field">
              <label className="field-label" htmlFor="block-val">
                Value
              </label>
              <input
                id="block-val"
                className="input"
                value={newBlockValue}
                onChange={(e) => setNewBlockValue(e.target.value)}
                placeholder="e.g. 203.0.113.42 or AS12345"
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="block-reason">
                Reason
              </label>
              <input
                id="block-reason"
                className="input"
                value={newBlockReason}
                onChange={(e) => setNewBlockReason(e.target.value)}
                placeholder="Coordinated spam raid"
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="block-dur">
                Duration
              </label>
              <select
                id="block-dur"
                className="select"
                value={newBlockDuration}
                onChange={(e) => setNewBlockDuration(e.target.value)}
              >
                <option value="24">24 hours</option>
                <option value="168">7 days</option>
                <option value="720">30 days</option>
                <option value="permanent">Permanent</option>
              </select>
            </div>
            <Button variant="primary" type="submit">
              <ProhibitIcon />
              <span>Block</span>
            </Button>
          </form>

          <FlatTable
            rows={blocks}
            columns={blockColumns}
            searchPlaceholder="Filter blocks..."
            searchFilter={(r, q) =>
              r.value.toLowerCase().includes(q) ||
              r.reason.toLowerCase().includes(q)
            }
            emptyText="No active IP, device, or ASN blocks."
          />
        </section>
      )}

      <SlideOver
        open={Boolean(selectedUserId)}
        title={detail?.profile.displayName || "User Inspector"}
        subtitle={detail?.profile.email || selectedUserId || ""}
        onClose={() => setSelectedUserId(null)}
      >
        {!detail ? (
          <div className="table-empty">Loading account state...</div>
        ) : (
          <>
            <div style={{ display: "flex", gap: 14, alignItems: "center" }}>
              {detail.profile.avatarUrl ? (
                <img
                  src={detail.profile.avatarUrl}
                  alt=""
                  className="avatar-mono"
                />
              ) : (
                <div className="avatar-mono">
                  {(detail.profile.displayName || "U").slice(0, 1).toUpperCase()}
                </div>
              )}
              <div>
                <div style={{ fontWeight: 600 }}>
                  {detail.profile.displayName || "Unnamed User"}
                </div>
                <div className="bar-row-sub">
                  @{detail.profile.handle || "no-handle"} · Reports submitted:{" "}
                  {detail.reportsSubmitted}
                </div>
                {detail.profile.bio && (
                  <div className="bar-row-sub" style={{ marginTop: 4 }}>
                    {detail.profile.bio}
                  </div>
                )}
              </div>
            </div>

            <section className="ops-section">
              <h3 className="ops-section-title">Profile Overrides</h3>
              <div className="action-row">
                <Button
                  onClick={() =>
                    setPendingAction({
                      action: "avatar_reset",
                      title: "Reset Profile Picture",
                      targetSummary: detail.profile.email || detail.profile.id,
                      allowDuration: false,
                      extra: { hardDeleteAvatar },
                    })
                  }
                >
                  <ImageBrokenIcon />
                  <span>Reset Avatar</span>
                </Button>
                <Button
                  onClick={() =>
                    setPendingAction({
                      action: "bio_cleared",
                      title: "Clear Bio",
                      targetSummary: detail.profile.email || detail.profile.id,
                      allowDuration: false,
                    })
                  }
                >
                  <EraserIcon />
                  <span>Clear Bio</span>
                </Button>
              </div>
              <label
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  fontSize: 12.5,
                  color: "var(--fg-secondary)",
                }}
              >
                <input
                  type="checkbox"
                  checked={hardDeleteAvatar}
                  onChange={(e) => setHardDeleteAvatar(e.target.checked)}
                />
                <span>
                  Permanently delete avatar from R2 immediately (skip 30-day
                  appeal backup)
                </span>
              </label>

              <div className="inline-form" style={{ marginTop: 4 }}>
                <div className="field">
                  <label className="field-label" htmlFor="rename-name">
                    New Display Name
                  </label>
                  <input
                    id="rename-name"
                    className="input"
                    value={renameName}
                    onChange={(e) => setRenameName(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label className="field-label" htmlFor="rename-handle">
                    New Handle
                  </label>
                  <input
                    id="rename-handle"
                    className="input"
                    value={renameHandle}
                    onChange={(e) => setRenameHandle(e.target.value)}
                  />
                </div>
              </div>
              <Button
                onClick={() =>
                  setPendingAction({
                    action: "force_rename",
                    title: "Force Rename Profile",
                    targetSummary: `${detail.profile.displayName || detail.profile.id} -> ${renameName}`,
                    allowDuration: false,
                    extra: {
                      newDisplayName: renameName,
                      newHandle: renameHandle,
                    },
                  })
                }
              >
                <PencilSimpleIcon />
                <span>Apply Force Rename</span>
              </Button>
            </section>

            <section className="ops-section">
              <h3 className="ops-section-title">Feature-Level Locks</h3>
              <div className="kv-list">
                {PERMISSION_LABELS.map((p) => {
                  const locked = isPermLocked(p.key);
                  return (
                    <div key={p.key} className="perm-row">
                      <div>
                        <div>{p.label}</div>
                        <div className="bar-row-sub">
                          {locked
                            ? detail.locks.lockedPermissions[p.key] === 0
                              ? "Locked permanently"
                              : `Locked until ${new Date(detail.locks.lockedPermissions[p.key]).toLocaleDateString()}`
                            : "Allowed"}
                        </div>
                      </div>
                      <Switch
                        checked={!locked}
                        label={p.label}
                        onChange={(allow) =>
                          setPendingAction({
                            action: allow
                              ? "unlock_permission"
                              : "lock_permission",
                            title: allow
                              ? `Restore ${p.key}`
                              : `Lock ${p.key}`,
                            targetSummary:
                              detail.profile.email || detail.profile.id,
                            allowDuration: !allow,
                            permission: p.key,
                          })
                        }
                      />
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="ops-section">
              <h3 className="ops-section-title">Account Enforcement</h3>
              <div className="action-row">
                {!detail.locks.isBanned ? (
                  <Button
                    onClick={() =>
                      setPendingAction({
                        action: "account_suspended",
                        title: "Suspend Account",
                        targetSummary:
                          detail.profile.email || detail.profile.id,
                        allowDuration: true,
                      })
                    }
                  >
                    <ProhibitIcon />
                    <span>Suspend / Ban</span>
                  </Button>
                ) : (
                  <Button
                    variant="primary"
                    onClick={() =>
                      setPendingAction({
                        action: "unban",
                        title: "Lift Ban / Restore Account",
                        targetSummary:
                          detail.profile.email || detail.profile.id,
                        allowDuration: false,
                      })
                    }
                  >
                    <span>Restore Account</span>
                  </Button>
                )}

                <Button
                  onClick={() =>
                    setPendingAction({
                      action: detail.locks.isShadowMuted
                        ? "shadow_unmute"
                        : "shadow_mute",
                      title: detail.locks.isShadowMuted
                        ? "Remove Shadow-Mute"
                        : "Shadow-Mute (Silent)",
                      targetSummary: detail.profile.email || detail.profile.id,
                      allowDuration: false,
                    })
                  }
                >
                  <EyeSlashIcon />
                  <span>
                    {detail.locks.isShadowMuted ? "Unmute" : "Shadow-Mute"}
                  </span>
                </Button>

                <Button
                  onClick={() =>
                    setPendingAction({
                      action: "revoke_sessions",
                      title: "Force Logout All Devices",
                      targetSummary: detail.profile.email || detail.profile.id,
                      allowDuration: false,
                    })
                  }
                >
                  <SignOutIcon />
                  <span>Revoke Sessions</span>
                </Button>

                <Button
                  variant="primary"
                  onClick={() =>
                    setPendingAction({
                      action: "account_nuked",
                      title: "Full Nuke Account (Irreversible)",
                      targetSummary: detail.profile.email || detail.profile.id,
                      allowDuration: false,
                    })
                  }
                >
                  <FireIcon />
                  <span>Full Nuke</span>
                </Button>
              </div>
            </section>

            <section className="ops-section">
              <h3 className="ops-section-title">Action & Notice History</h3>
              {detail.actions.length === 0 ? (
                <div className="bar-row-sub">
                  No moderation actions taken on this account.
                </div>
              ) : (
                <div className="kv-list">
                  {detail.actions.map((a) => (
                    <div key={a.id} className="kv-row">
                      <div>
                        <div>
                          <Badge
                            variant={a.status === "active" ? "solid" : "muted"}
                          >
                            {a.action_type}
                          </Badge>{" "}
                          <span className="bar-row-sub">{a.id}</span>
                        </div>
                        <div className="bar-row-sub">{a.public_reason}</div>
                      </div>
                      <span className="bar-row-sub tabular">{a.status}</span>
                    </div>
                  ))}
                </div>
              )}

              {detail.notices.length > 0 && (
                <>
                  <h3 className="ops-section-title" style={{ marginTop: 10 }}>
                    Email Delivery Status
                  </h3>
                  <div className="kv-list">
                    {detail.notices.map((n) => (
                      <div key={n.id} className="kv-row">
                        <span>{n.title}</span>
                        <Badge
                          variant={n.email_status === "sent" ? "solid" : "muted"}
                        >
                          {n.email_status}
                          {n.email_provider ? ` (${n.email_provider})` : ""}
                        </Badge>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </section>
          </>
        )}
      </SlideOver>

      <ReasonDrawer
        open={Boolean(pendingAction)}
        actionTitle={pendingAction?.title ?? ""}
        targetSummary={pendingAction?.targetSummary ?? ""}
        allowDuration={pendingAction?.allowDuration}
        submitting={submitting}
        onClose={() => setPendingAction(null)}
        onConfirm={confirmAction}
      />
    </>
  );
}
