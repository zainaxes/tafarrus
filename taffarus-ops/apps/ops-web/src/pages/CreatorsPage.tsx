import {
  ArrowClockwiseIcon,
  ArrowSquareOutIcon,
  CheckIcon,
  EyeIcon,
  IdentificationBadgeIcon,
  ProhibitIcon,
  ShieldWarningIcon,
  SlidersIcon,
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

type TabKey = "creators" | "verifications" | "strikes";
type DirFilter = "all" | "verified" | "paused" | "strikes";
type BadgeTier = "none" | "creator" | "scholar" | "institution" | "official";

interface CreatorItem {
  id: string;
  creator_id: string;
  email: string | null;
  channel_name: string;
  handle: string;
  badge_tier: BadgeTier;
  r2_quota_mb: number;
  r2_used_mb: number;
  max_file_mb: number;
  daily_upload_cap: number;
  uploads_paused: number;
  clips_paused: number;
  active_strikes: number;
  total_uploads: number;
  updated_at: number;
}

interface VerificationApp {
  id: string;
  creator_id: string;
  email: string | null;
  channel_name: string;
  requested_tier: Exclude<BadgeTier, "none">;
  credentials_note: string;
  evidence_urls_json: string;
  status: "pending" | "approved" | "rejected";
  reviewed_by: string | null;
  decision_note: string | null;
  created_at: number;
}

interface StrikeRow {
  id: string;
  creator_id: string;
  channel_name: string | null;
  email: string | null;
  action_id: string;
  severity: "warning" | "strike_1" | "strike_2" | "final_strike";
  reason_code: string;
  public_reason: string;
  expires_at: number | null;
  status: "active" | "expired" | "reversed";
  issued_by: string;
  created_at: number;
}

interface CreatorsResponse {
  creators: CreatorItem[];
  applications: VerificationApp[];
  strikes: StrikeRow[];
  stats: {
    totalCreators: number;
    verifiedBadges: number;
    pendingVerifications: number;
    pausedCreators: number;
    activeStrikes: number;
  };
}

function formatGb(mb: number): string {
  return mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${mb} MB`;
}

export function CreatorsPage() {
  const [tab, setTab] = useState<TabKey>("creators");
  const [dirFilter, setDirFilter] = useState<DirFilter>("all");
  const [data, setData] = useState<CreatorsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [selected, setSelected] = useState<CreatorItem | null>(null);
  const [grantTier, setGrantTier] =
    useState<Exclude<BadgeTier, "none">>("scholar");
  const [applyTierQuotas, setApplyTierQuotas] = useState(true);
  const [quotaR2, setQuotaR2] = useState(5120);
  const [quotaMaxFile, setQuotaMaxFile] = useState(250);
  const [quotaDaily, setQuotaDaily] = useState(10);
  const [strikeSeverity, setStrikeSeverity] =
    useState<StrikeRow["severity"]>("strike_1");
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const [drawerMode, setDrawerMode] = useState<
    | null
    | { type: "revoke_badge" }
    | { type: "set_upload_pause"; paused: boolean }
    | { type: "set_clips_pause"; paused: boolean }
    | { type: "issue_strike" }
  >(null);
  const [submitting, setSubmitting] = useState(false);

  const [selectedApp, setSelectedApp] = useState<VerificationApp | null>(null);
  const [appTier, setAppTier] = useState<Exclude<BadgeTier, "none">>("scholar");
  const [appNote, setAppNote] = useState("");

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const res = await opsRequest<CreatorsResponse>("/v1/ops/creators");
      setData(res);
      setSelected((prev) =>
        prev
          ? res.creators.find((c) => c.creator_id === prev.creator_id) ?? null
          : null
      );
    } catch (e) {
      setFeedback(e instanceof Error ? e.message : "Failed to load creators.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const openCreator = (c: CreatorItem) => {
    setSelected(c);
    setGrantTier(c.badge_tier === "none" ? "scholar" : c.badge_tier);
    setQuotaR2(c.r2_quota_mb);
    setQuotaMaxFile(c.max_file_mb);
    setQuotaDaily(c.daily_upload_cap);
    setPreviewUrl(null);
  };

  const filteredCreators = useMemo(() => {
    const list = data?.creators ?? [];
    if (dirFilter === "verified") {
      return list.filter((c) => c.badge_tier !== "none");
    }
    if (dirFilter === "paused") {
      return list.filter((c) => c.uploads_paused === 1 || c.clips_paused === 1);
    }
    if (dirFilter === "strikes") {
      return list.filter((c) => c.active_strikes > 0);
    }
    return list;
  }, [data, dirFilter]);

  const creatorStrikes = useMemo(
    () =>
      selected
        ? (data?.strikes ?? []).filter(
            (s) => s.creator_id === selected.creator_id
          )
        : [],
    [data, selected]
  );

  const handleGrantBadge = async () => {
    if (!selected) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      await opsRequest(
        `/v1/ops/creators/${encodeURIComponent(selected.creator_id)}/action`,
        {
          method: "POST",
          body: JSON.stringify({
            action: "set_badge",
            badgeTier: grantTier,
            applyTierQuotas,
          }),
        }
      );
      setFeedback(
        `Granted "${grantTier}" badge to ${selected.channel_name} and synced edge badges.`
      );
      await loadAll();
    } catch (e) {
      setFeedback(e instanceof Error ? e.message : "Failed to grant badge.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveQuotas = async () => {
    if (!selected) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      await opsRequest(
        `/v1/ops/creators/${encodeURIComponent(selected.creator_id)}/action`,
        {
          method: "POST",
          body: JSON.stringify({
            action: "update_quotas",
            r2QuotaMb: quotaR2,
            maxFileMb: quotaMaxFile,
            dailyUploadCap: quotaDaily,
          }),
        }
      );
      setFeedback(`Updated R2 and upload quotas for ${selected.channel_name}.`);
      await loadAll();
    } catch (e) {
      setFeedback(e instanceof Error ? e.message : "Failed to update quotas.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleViewAsCreator = async () => {
    if (!selected) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await opsRequest<{
        ok: boolean;
        studioUrl: string;
        expiresAt: number;
      }>(
        `/v1/ops/creators/${encodeURIComponent(selected.creator_id)}/action`,
        {
          method: "POST",
          body: JSON.stringify({ action: "impersonate_readonly" }),
        }
      );
      setPreviewUrl(res.studioUrl);
      setFeedback(
        `Generated audited 15-minute read-only session for ${selected.channel_name} (expires ${new Date(res.expiresAt).toLocaleTimeString()}).`
      );
    } catch (e) {
      setFeedback(
        e instanceof Error ? e.message : "Failed to generate preview link."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const confirmDrawer = async (submission: ReasonSubmission) => {
    if (!selected || !drawerMode) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const payload: Record<string, unknown> = {
        action: drawerMode.type,
        reasonCode: submission.reasonCode,
        publicReason: submission.publicReason,
        internalNote: submission.internalNote,
        durationHours: submission.durationHours,
      };
      if (
        drawerMode.type === "set_upload_pause" ||
        drawerMode.type === "set_clips_pause"
      ) {
        payload.paused = drawerMode.paused;
      }
      if (drawerMode.type === "issue_strike") {
        payload.severity = strikeSeverity;
        payload.decayDays = 90;
      }

      const res = await opsRequest<{
        ok: boolean;
        actionId?: string;
        strikeId?: string;
      }>(
        `/v1/ops/creators/${encodeURIComponent(selected.creator_id)}/action`,
        { method: "POST", body: JSON.stringify(payload) }
      );
      setDrawerMode(null);
      setFeedback(
        res.strikeId
          ? `Issued ${strikeSeverity} (${res.strikeId}). In-app notice, email, and appeal link dispatched.`
          : res.actionId
            ? `Action applied (${res.actionId}). Creator notified in-app and via email.`
            : "Creator status updated."
      );
      await loadAll();
    } finally {
      setSubmitting(false);
    }
  };

  const decideApplication = async (decision: "approved" | "rejected") => {
    if (!selectedApp) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      await opsRequest(
        `/v1/ops/creators/verifications/${encodeURIComponent(selectedApp.id)}/decide`,
        {
          method: "POST",
          body: JSON.stringify({
            decision,
            grantedTier: appTier,
            decisionNote: appNote.trim() || undefined,
          }),
        }
      );
      setSelectedApp(null);
      setAppNote("");
      setFeedback(
        decision === "approved"
          ? `Verification approved (${appTier}). Badge synced to edge KV and creator notified.`
          : "Verification application rejected and creator notified."
      );
      await loadAll();
    } catch (e) {
      setFeedback(
        e instanceof Error ? e.message : "Failed to review application."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const creatorColumns: Column<CreatorItem>[] = [
    {
      key: "channel",
      header: "Creator Channel",
      sortValue: (c) => c.channel_name,
      render: (c) => (
        <div>
          <div>{c.channel_name}</div>
          <div className="bar-row-sub">
            {c.handle ? `@${c.handle} · ` : ""}
            {c.email || c.creator_id}
          </div>
        </div>
      ),
    },
    {
      key: "badge",
      header: "Badge Tier",
      render: (c) => (
        <Badge variant={c.badge_tier === "none" ? "plain" : "solid"}>
          {c.badge_tier === "none" ? "Unverified" : c.badge_tier}
        </Badge>
      ),
    },
    {
      key: "quota",
      header: "R2 Quota",
      align: "right",
      sortValue: (c) => c.r2_quota_mb,
      render: (c) => `${formatGb(c.r2_used_mb)} / ${formatGb(c.r2_quota_mb)}`,
    },
    {
      key: "strikes",
      header: "Strikes",
      align: "right",
      sortValue: (c) => c.active_strikes,
      render: (c) =>
        c.active_strikes > 0 ? (
          <Badge variant="solid">{c.active_strikes} active</Badge>
        ) : (
          <Badge variant="plain">0</Badge>
        ),
    },
    {
      key: "state",
      header: "Publishing",
      align: "right",
      render: (c) => {
        if (c.uploads_paused === 1 && c.clips_paused === 1) {
          return <Badge variant="solid">All Paused</Badge>;
        }
        if (c.uploads_paused === 1) {
          return <Badge variant="muted">Uploads Paused</Badge>;
        }
        if (c.clips_paused === 1) {
          return <Badge variant="muted">Clips Paused</Badge>;
        }
        return <Badge variant="plain">Open</Badge>;
      },
    },
  ];

  const appColumns: Column<VerificationApp>[] = [
    {
      key: "channel",
      header: "Applicant",
      render: (a) => (
        <div>
          <div>{a.channel_name}</div>
          <div className="bar-row-sub">
            {a.id} · {a.email || a.creator_id}
          </div>
        </div>
      ),
    },
    {
      key: "tier",
      header: "Requested Tier",
      render: (a) => <Badge variant="muted">{a.requested_tier}</Badge>,
    },
    {
      key: "status",
      header: "Status",
      render: (a) => (
        <Badge variant={a.status === "pending" ? "solid" : "muted"}>
          {a.status}
        </Badge>
      ),
    },
    {
      key: "date",
      header: "Submitted",
      align: "right",
      sortValue: (a) => a.created_at,
      render: (a) => new Date(a.created_at).toLocaleDateString(),
    },
  ];

  const strikeColumns: Column<StrikeRow>[] = [
    {
      key: "channel",
      header: "Channel",
      render: (s) => (
        <div>
          <div>{s.channel_name || s.creator_id}</div>
          <div className="bar-row-sub">
            {s.id} · Action {s.action_id}
          </div>
        </div>
      ),
    },
    {
      key: "severity",
      header: "Severity",
      render: (s) => <Badge variant="muted">{s.severity}</Badge>,
    },
    { key: "reason", header: "Reason", render: (s) => s.public_reason },
    {
      key: "status",
      header: "Status",
      render: (s) => (
        <Badge variant={s.status === "active" ? "solid" : "muted"}>
          {s.status}
        </Badge>
      ),
    },
    {
      key: "expires",
      header: "Decays",
      align: "right",
      render: (s) =>
        s.expires_at ? new Date(s.expires_at).toLocaleDateString() : "Permanent",
    },
  ];

  const parseUrls = (raw: string): string[] => {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  };

  return (
    <>
      <PageHeader
        title="Creator Studio Governance"
        subtitle="Verification badges, R2 & upload quotas, strike ledger, instant upload pauses, and audited read-only studio previews."
        actions={
          <>
            <div className="filter-pills">
              {(["creators", "verifications", "strikes"] as TabKey[]).map(
                (t) => (
                  <button
                    key={t}
                    type="button"
                    className="filter-pill"
                    data-active={tab === t}
                    onClick={() => setTab(t)}
                  >
                    {t === "creators"
                      ? "Creators Directory"
                      : t === "verifications"
                        ? `Verification Queue (${data?.stats.pendingVerifications ?? 0})`
                        : "Strike Ledger"}
                  </button>
                )
              )}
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
            {
              label: "Total Creators",
              value: data.stats.totalCreators.toLocaleString(),
            },
            {
              label: "Verified Badges",
              value: data.stats.verifiedBadges.toLocaleString(),
            },
            {
              label: "Pending Verifications",
              value: data.stats.pendingVerifications.toLocaleString(),
            },
            {
              label: "Upload / Clips Paused",
              value: data.stats.pausedCreators.toLocaleString(),
            },
            {
              label: "Active Strikes",
              value: data.stats.activeStrikes.toLocaleString(),
            },
          ]}
        />
      )}

      {tab === "creators" && (
        <FlatTable
          rows={filteredCreators}
          columns={creatorColumns}
          searchPlaceholder="Search channel name, @handle, email, or creator ID..."
          searchFilter={(c, q) =>
            c.channel_name.toLowerCase().includes(q) ||
            c.handle.toLowerCase().includes(q) ||
            (c.email ?? "").toLowerCase().includes(q) ||
            c.creator_id.toLowerCase().includes(q)
          }
          filters={[
            { key: "all", label: "All" },
            { key: "verified", label: "Verified" },
            { key: "paused", label: "Paused" },
            { key: "strikes", label: "Has Strikes" },
          ]}
          activeFilter={dirFilter}
          onFilterChange={(k) => setDirFilter(k as DirFilter)}
          onRowClick={openCreator}
          emptyText="No creator channels registered yet."
        />
      )}

      {tab === "verifications" && (
        <FlatTable
          rows={data?.applications ?? []}
          columns={appColumns}
          searchPlaceholder="Search applicant, ID, or credentials..."
          searchFilter={(a, q) =>
            a.channel_name.toLowerCase().includes(q) ||
            a.id.toLowerCase().includes(q) ||
            a.credentials_note.toLowerCase().includes(q)
          }
          onRowClick={(a) => {
            setSelectedApp(a);
            setAppTier(a.requested_tier);
            setAppNote(a.decision_note ?? "");
          }}
          emptyText="No verification applications submitted."
        />
      )}

      {tab === "strikes" && (
        <FlatTable
          rows={data?.strikes ?? []}
          columns={strikeColumns}
          searchPlaceholder="Search strike ID, channel, or reason..."
          searchFilter={(s, q) =>
            s.id.toLowerCase().includes(q) ||
            (s.channel_name ?? "").toLowerCase().includes(q) ||
            s.public_reason.toLowerCase().includes(q)
          }
          emptyText="No strikes recorded."
        />
      )}

      <SlideOver
        open={Boolean(selected)}
        title={selected?.channel_name ?? ""}
        subtitle={
          selected
            ? `${selected.email || selected.creator_id} · Badge: ${selected.badge_tier}`
            : ""
        }
        onClose={() => setSelected(null)}
      >
        {selected && (
          <>
            <section className="ops-section">
              <h3 className="ops-section-title">Audited Support Inspection</h3>
              <div className="action-row">
                <Button onClick={handleViewAsCreator} disabled={submitting}>
                  <EyeIcon />
                  <span>Generate 15m Read-Only "View As Creator"</span>
                </Button>
                {previewUrl && (
                  <a
                    href={previewUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="btn btn-primary"
                  >
                    <span>Open Studio</span>
                    <ArrowSquareOutIcon />
                  </a>
                )}
              </div>
            </section>

            <section className="ops-section">
              <h3 className="ops-section-title">Verification Badge Tier</h3>
              <div className="inline-form">
                <div className="field">
                  <label className="field-label" htmlFor="cr-tier">
                    Badge Tier
                  </label>
                  <select
                    id="cr-tier"
                    className="select"
                    value={grantTier}
                    onChange={(e) =>
                      setGrantTier(
                        e.target.value as Exclude<BadgeTier, "none">
                      )
                    }
                  >
                    <option value="creator">Verified Creator</option>
                    <option value="scholar">Verified Scholar</option>
                    <option value="institution">Verified Institution</option>
                    <option value="official">Official Taffarus</option>
                  </select>
                </div>
                <Button
                  variant="primary"
                  onClick={handleGrantBadge}
                  disabled={submitting}
                >
                  <IdentificationBadgeIcon />
                  <span>Grant / Upgrade</span>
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
                  checked={applyTierQuotas}
                  onChange={(e) => setApplyTierQuotas(e.target.checked)}
                />
                <span>
                  Also apply recommended R2 storage & upload caps for this tier
                </span>
              </label>
              {selected.badge_tier !== "none" && (
                <div>
                  <Button
                    onClick={() => setDrawerMode({ type: "revoke_badge" })}
                  >
                    <ProhibitIcon />
                    <span>Revoke Badge</span>
                  </Button>
                </div>
              )}
            </section>

            <section className="ops-section">
              <h3 className="ops-section-title">R2 Storage & Upload Quotas</h3>
              <div className="inline-form">
                <div className="field">
                  <label className="field-label" htmlFor="q-r2">
                    R2 Quota (MB)
                  </label>
                  <input
                    id="q-r2"
                    type="number"
                    className="input tabular"
                    value={quotaR2}
                    onChange={(e) => setQuotaR2(Number(e.target.value))}
                  />
                </div>
                <div className="field">
                  <label className="field-label" htmlFor="q-file">
                    Max File (MB)
                  </label>
                  <input
                    id="q-file"
                    type="number"
                    className="input tabular"
                    value={quotaMaxFile}
                    onChange={(e) => setQuotaMaxFile(Number(e.target.value))}
                  />
                </div>
                <div className="field">
                  <label className="field-label" htmlFor="q-day">
                    Daily Uploads
                  </label>
                  <input
                    id="q-day"
                    type="number"
                    className="input tabular"
                    value={quotaDaily}
                    onChange={(e) => setQuotaDaily(Number(e.target.value))}
                  />
                </div>
              </div>
              <div className="action-row">
                <Button onClick={handleSaveQuotas} disabled={submitting}>
                  <SlidersIcon />
                  <span>Save Quotas</span>
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => {
                    setQuotaR2(5120);
                    setQuotaMaxFile(250);
                    setQuotaDaily(10);
                  }}
                >
                  5 GB Preset
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => {
                    setQuotaR2(30720);
                    setQuotaMaxFile(1024);
                    setQuotaDaily(50);
                  }}
                >
                  30 GB Scholar
                </Button>
              </div>
            </section>

            <section className="ops-section">
              <h3 className="ops-section-title">Publishing Controls</h3>
              <div className="kv-list">
                <div className="perm-row">
                  <div>
                    <div>Allow New Uploads</div>
                    <div className="bar-row-sub">
                      Existing library remains online if paused
                    </div>
                  </div>
                  <Switch
                    checked={selected.uploads_paused === 0}
                    label="Allow new uploads"
                    onChange={(allow) =>
                      setDrawerMode({
                        type: "set_upload_pause",
                        paused: !allow,
                      })
                    }
                  />
                </div>
                <div className="perm-row">
                  <div>
                    <div>Allow Clips Publishing</div>
                    <div className="bar-row-sub">
                      Controls vertical Clips feed submissions
                    </div>
                  </div>
                  <Switch
                    checked={selected.clips_paused === 0}
                    label="Allow Clips publishing"
                    onChange={(allow) =>
                      setDrawerMode({
                        type: "set_clips_pause",
                        paused: !allow,
                      })
                    }
                  />
                </div>
              </div>
            </section>

            <section className="ops-section">
              <h3 className="ops-section-title">
                Strikes ({selected.active_strikes} Active)
              </h3>
              <div className="inline-form">
                <div className="field">
                  <label className="field-label" htmlFor="str-sev">
                    Strike Severity
                  </label>
                  <select
                    id="str-sev"
                    className="select"
                    value={strikeSeverity}
                    onChange={(e) =>
                      setStrikeSeverity(e.target.value as StrikeRow["severity"])
                    }
                  >
                    <option value="warning">Formal Warning</option>
                    <option value="strike_1">Strike 1 (90d decay)</option>
                    <option value="strike_2">Strike 2 (90d decay)</option>
                    <option value="final_strike">Final Strike</option>
                  </select>
                </div>
                <Button
                  variant="primary"
                  onClick={() => setDrawerMode({ type: "issue_strike" })}
                >
                  <ShieldWarningIcon />
                  <span>Issue Strike</span>
                </Button>
              </div>

              {creatorStrikes.length > 0 && (
                <div className="kv-list" style={{ marginTop: 6 }}>
                  {creatorStrikes.map((s) => (
                    <div key={s.id} className="kv-row">
                      <div>
                        <div>
                          <Badge
                            variant={s.status === "active" ? "solid" : "muted"}
                          >
                            {s.severity}
                          </Badge>{" "}
                          <span className="bar-row-sub">{s.id}</span>
                        </div>
                        <div className="bar-row-sub">{s.public_reason}</div>
                      </div>
                      <span className="bar-row-sub tabular">{s.status}</span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </SlideOver>

      <SlideOver
        open={Boolean(selectedApp)}
        title={selectedApp ? `Application ${selectedApp.id}` : ""}
        subtitle={
          selectedApp
            ? `${selectedApp.channel_name} · Requested: ${selectedApp.requested_tier}`
            : ""
        }
        onClose={() => setSelectedApp(null)}
      >
        {selectedApp && (
          <>
            <section className="ops-section">
              <h3 className="ops-section-title">Submitted Credentials</h3>
              <div className="status-note">{selectedApp.credentials_note}</div>
              {parseUrls(selectedApp.evidence_urls_json).length > 0 && (
                <div className="kv-list">
                  {parseUrls(selectedApp.evidence_urls_json).map((u) => (
                    <a
                      key={u}
                      href={u}
                      target="_blank"
                      rel="noreferrer"
                      className="bar-row-sub"
                      style={{
                        textDecoration: "underline",
                        wordBreak: "break-all",
                      }}
                    >
                      {u}
                    </a>
                  ))}
                </div>
              )}
            </section>

            {selectedApp.status === "pending" ? (
              <section className="ops-section">
                <div className="field">
                  <label className="field-label" htmlFor="app-tier">
                    Tier to Grant
                  </label>
                  <select
                    id="app-tier"
                    className="select"
                    value={appTier}
                    onChange={(e) =>
                      setAppTier(e.target.value as Exclude<BadgeTier, "none">)
                    }
                  >
                    <option value="creator">Verified Creator</option>
                    <option value="scholar">Verified Scholar</option>
                    <option value="institution">Verified Institution</option>
                    <option value="official">Official Taffarus</option>
                  </select>
                </div>
                <div className="field">
                  <label className="field-label" htmlFor="app-note">
                    Decision Note (Sent In-App & Email)
                  </label>
                  <textarea
                    id="app-note"
                    className="textarea"
                    value={appNote}
                    onChange={(e) => setAppNote(e.target.value)}
                    placeholder="Optional message to creator..."
                  />
                </div>
                <div className="action-row">
                  <Button
                    variant="primary"
                    disabled={submitting}
                    onClick={() => decideApplication("approved")}
                  >
                    <CheckIcon />
                    <span>Approve & Grant Tier</span>
                  </Button>
                  <Button
                    disabled={submitting}
                    onClick={() => decideApplication("rejected")}
                  >
                    <ProhibitIcon />
                    <span>Reject</span>
                  </Button>
                </div>
              </section>
            ) : (
              <section className="ops-section">
                <div className="kv-row">
                  <span className="bar-row-sub">Outcome</span>
                  <Badge variant="muted">{selectedApp.status}</Badge>
                </div>
                {selectedApp.decision_note && (
                  <div className="status-note">{selectedApp.decision_note}</div>
                )}
              </section>
            )}
          </>
        )}
      </SlideOver>

      <ReasonDrawer
        open={Boolean(drawerMode)}
        actionTitle={
          drawerMode?.type === "revoke_badge"
            ? "Revoke Verification Badge"
            : drawerMode?.type === "issue_strike"
              ? `Issue ${strikeSeverity}`
              : drawerMode?.type === "set_upload_pause"
                ? drawerMode.paused
                  ? "Pause Creator Uploads"
                  : "Resume Creator Uploads"
                : drawerMode?.type === "set_clips_pause"
                  ? drawerMode.paused
                    ? "Pause Clips Publishing"
                    : "Resume Clips Publishing"
                  : ""
        }
        targetSummary={selected?.channel_name ?? ""}
        allowDuration={
          (drawerMode?.type === "set_upload_pause" ||
            drawerMode?.type === "set_clips_pause") &&
          drawerMode.paused
        }
        submitting={submitting}
        onClose={() => setDrawerMode(null)}
        onConfirm={confirmDrawer}
      />
    </>
  );
}
