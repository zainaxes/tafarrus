import {
  ArrowClockwiseIcon,
  ChatTextIcon,
  CheckIcon,
  EyeIcon,
  ProhibitIcon,
} from "@phosphor-icons/react";
import { useCallback, useEffect, useState } from "react";
import { FlatTable, type Column } from "../components/FlatTable";
import { Badge, Button, MetricStrip, PageHeader } from "../components/Primitives";
import { SlideOver } from "../components/SlideOver";
import { opsRequest } from "../lib/opsClient";

type QueueFilter =
  | "all"
  | "content_qa"
  | "media_health"
  | "moderation"
  | "engineering";
type StatusFilter = "active" | "resolved" | "dismissed" | "all";

interface ReportCaseItem {
  id: string;
  queue: string;
  target_type: string;
  target_id: string;
  category: string;
  location_key: string;
  status: string;
  priority_score: number;
  report_count: number;
  assigned_to: string | null;
  created_at: number;
  updated_at: number;
}

interface ReportsListResponse {
  cases: ReportCaseItem[];
  stats: {
    activeCases: number;
    contentQa: number;
    mediaHealth: number;
    moderation: number;
    engineering: number;
  };
}

interface ReportCaseDetailResponse {
  reportCase: ReportCaseItem & {
    content_snapshot_json: unknown;
    resolution_code: string | null;
    resolution_note: string | null;
  };
  reports: {
    id: string;
    tracking_code: string;
    reporter_id: string | null;
    guest_email: string | null;
    surface: string;
    user_note: string | null;
    context_json: unknown;
    screenshot_r2_key: string | null;
    voice_r2_key: string | null;
    user_reply_text: string | null;
    reply_unlocked: number;
    trust_weight: number | string;
    created_at: number | string;
  }[];
}

function prettyJson(raw: unknown): string {
  if (raw === null || raw === undefined || raw === "") return "None captured";
  if (typeof raw === "string") {
    try {
      return JSON.stringify(JSON.parse(raw), null, 2);
    } catch {
      return raw;
    }
  }
  try {
    return JSON.stringify(raw, null, 2);
  } catch {
    return String(raw);
  }
}

function fmtNum(raw: unknown, digits = 1): string {
  const n = Number(raw);
  return Number.isFinite(n) ? n.toFixed(digits) : "0.0";
}

function fmtDate(raw: unknown, withTime = false): string {
  const n = typeof raw === "string" && /^\d+$/.test(raw) ? Number(raw) : raw;
  const d = new Date(n as string | number);
  if (Number.isNaN(d.getTime())) return "—";
  return withTime ? d.toLocaleString() : d.toLocaleDateString();
}

export function ReportsPage() {
  const [queue, setQueue] = useState<QueueFilter>("all");
  const [status, setStatus] = useState<StatusFilter>("active");
  const [data, setData] = useState<ReportsListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ReportCaseDetailResponse | null>(null);
  const [publicMessage, setPublicMessage] = useState("");
  const [deepLink, setDeepLink] = useState("");
  const [markFalseFlag, setMarkFalseFlag] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await opsRequest<ReportsListResponse>(
        `/v1/ops/reports?queue=${queue}&status=${status}`
      );
      setData(res);
    } catch (e) {
      setFeedback(e instanceof Error ? e.message : "Failed to load reports.");
    } finally {
      setLoading(false);
    }
  }, [queue, status]);

  const openCase = useCallback(async (caseId: string) => {
    setSelectedCaseId(caseId);
    setDetail(null);
    setPublicMessage("");
    setDeepLink("");
    setMarkFalseFlag(false);
    try {
      const res = await opsRequest<ReportCaseDetailResponse>(
        `/v1/ops/reports/${encodeURIComponent(caseId)}`
      );
      setDetail(res);
    } catch (e) {
      setFeedback(
        e instanceof Error ? e.message : "Failed to load report details."
      );
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const runCaseAction = async (
    action: "mark_in_review" | "request_info" | "resolve" | "dismiss"
  ) => {
    if (!selectedCaseId) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await opsRequest<{ ok: boolean; reportersNotified?: number }>(
        `/v1/ops/reports/${encodeURIComponent(selectedCaseId)}/action`,
        {
          method: "POST",
          body: JSON.stringify({
            action,
            publicMessage: publicMessage.trim() || undefined,
            deepLink: deepLink.trim() || null,
            markFalseFlag,
          }),
        }
      );
      setFeedback(
        res.reportersNotified !== undefined
          ? `Case ${selectedCaseId} updated (${action}). Notified ${res.reportersNotified} reporter(s).`
          : `Case ${selectedCaseId} marked in review.`
      );
      await Promise.all([openCase(selectedCaseId), load()]);
    } catch (e) {
      setFeedback(
        e instanceof Error ? e.message : "Failed to update report case."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const columns: Column<ReportCaseItem>[] = [
    {
      key: "target",
      header: "Target & Location",
      render: (c) => (
        <div>
          <div>
            {c.target_type} · {c.target_id}
          </div>
          <div className="bar-row-sub">
            {c.category} · {c.location_key} · {c.id}
          </div>
        </div>
      ),
    },
    {
      key: "queue",
      header: "Queue",
      render: (c) => <Badge variant="muted">{c.queue}</Badge>,
    },
    {
      key: "status",
      header: "Status",
      render: (c) => (
        <Badge
          variant={
            c.status === "open" || c.status === "needs_info" ? "solid" : "muted"
          }
        >
          {c.status}
        </Badge>
      ),
    },
    {
      key: "count",
      header: "Reports",
      align: "right",
      sortValue: (c) => c.report_count,
      render: (c) => c.report_count.toLocaleString(),
    },
    {
      key: "priority",
      header: "Priority",
      align: "right",
      sortValue: (c) => Number(c.priority_score) || 0,
      render: (c) => fmtNum(c.priority_score, 1),
    },
    {
      key: "updated",
      header: "Updated",
      align: "right",
      sortValue: (c) => Number(c.updated_at) || 0,
      render: (c) => fmtDate(c.updated_at),
    },
  ];

  return (
    <>
      <PageHeader
        title="Reports Queue"
        subtitle="Deduplicated reports sorted by trust-weighted priority with automatic reporter fan-out."
        actions={
          <>
            <div className="filter-pills">
              {(["active", "resolved", "dismissed", "all"] as StatusFilter[]).map(
                (s) => (
                  <button
                    key={s}
                    type="button"
                    className="filter-pill"
                    data-active={status === s}
                    onClick={() => setStatus(s)}
                  >
                    {s}
                  </button>
                )
              )}
            </div>
            <Button onClick={load} disabled={loading}>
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
              label: "Active Cases",
              value: data.stats.activeCases.toLocaleString(),
            },
            {
              label: "Content QA (Tadabbur)",
              value: data.stats.contentQa.toLocaleString(),
            },
            {
              label: "Media & Audio Health",
              value: data.stats.mediaHealth.toLocaleString(),
            },
            {
              label: "Moderation & Abuse",
              value: data.stats.moderation.toLocaleString(),
            },
            {
              label: "Engineering Bugs",
              value: data.stats.engineering.toLocaleString(),
            },
          ]}
        />
      )}

      <FlatTable
        rows={data?.cases ?? []}
        columns={columns}
        searchPlaceholder="Search case ID, target ID, category, or location..."
        searchFilter={(c, q) =>
          c.id.toLowerCase().includes(q) ||
          c.target_id.toLowerCase().includes(q) ||
          c.category.toLowerCase().includes(q) ||
          c.location_key.toLowerCase().includes(q)
        }
        filters={[
          { key: "all", label: "All Queues" },
          { key: "content_qa", label: "Content QA" },
          { key: "media_health", label: "Media Health" },
          { key: "moderation", label: "Moderation" },
          { key: "engineering", label: "Engineering" },
        ]}
        activeFilter={queue}
        onFilterChange={(k) => setQueue(k as QueueFilter)}
        onRowClick={(c) => openCase(c.id)}
        emptyText="Queue is clear."
      />

      <SlideOver
        open={Boolean(selectedCaseId)}
        title={
          detail
            ? `${detail.reportCase.target_type}:${detail.reportCase.target_id}`
            : "Case Forensics"
        }
        subtitle={
          detail
            ? `${detail.reportCase.id} · ${detail.reportCase.category} · ${detail.reportCase.location_key}`
            : ""
        }
        onClose={() => setSelectedCaseId(null)}
      >
        {!detail ? (
          <div className="table-empty">Loading case evidence...</div>
        ) : (
          <>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <Badge variant="solid">{detail.reportCase.status}</Badge>
              <Badge variant="muted">{detail.reportCase.queue}</Badge>
              <Badge variant="muted">
                {detail.reportCase.report_count} report(s)
              </Badge>
              <Badge variant="muted">
                Priority {fmtNum(detail.reportCase.priority_score, 1)}
              </Badge>
            </div>

            {detail.reportCase.content_snapshot_json && (
              <section className="ops-section">
                <h3 className="ops-section-title">Frozen Content Snapshot</h3>
                <pre
                  style={{
                    margin: 0,
                    padding: 12,
                    background: "var(--surface-2)",
                    borderRadius: "var(--radius-sm)",
                    fontSize: 12,
                    overflowX: "auto",
                  }}
                >
                  {prettyJson(detail.reportCase.content_snapshot_json)}
                </pre>
              </section>
            )}

            <section className="ops-section">
              <h3 className="ops-section-title">
                Individual Submissions ({detail.reports.length})
              </h3>
              <div className="kv-list">
                {detail.reports.map((r) => (
                  <div
                    key={r.id}
                    style={{
                      padding: 12,
                      background: "var(--surface-2)",
                      borderRadius: "var(--radius-sm)",
                      display: "flex",
                      flexDirection: "column",
                      gap: 6,
                    }}
                  >
                    <div className="bar-row-meta">
                      <span>
                        {r.tracking_code} · {r.surface}
                      </span>
                      <span className="bar-row-sub tabular">
                        Trust {fmtNum(r.trust_weight, 2)} ·{" "}
                        {fmtDate(r.created_at, true)}
                      </span>
                    </div>
                    <div className="bar-row-sub">
                      {r.reporter_id
                        ? `User: ${r.reporter_id}`
                        : `Guest: ${r.guest_email || "anonymous"}`}
                    </div>
                    {r.user_note && <div>{r.user_note}</div>}
                    {r.user_reply_text && (
                      <div style={{ paddingTop: 4 }}>
                        <Badge variant="solid">User Reply</Badge>{" "}
                        {r.user_reply_text}
                      </div>
                    )}
                    <pre
                      style={{
                        margin: 0,
                        fontSize: 11.5,
                        color: "var(--fg-secondary)",
                        overflowX: "auto",
                      }}
                    >
                      {prettyJson(r.context_json)}
                    </pre>
                    {(r.screenshot_r2_key || r.voice_r2_key) && (
                      <div className="bar-row-sub">
                        {r.screenshot_r2_key && (
                          <div>Screenshot R2: {r.screenshot_r2_key}</div>
                        )}
                        {r.voice_r2_key && (
                          <div>Voice Note R2: {r.voice_r2_key}</div>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </section>

            <section className="ops-section">
              <h3 className="ops-section-title">
                Resolution & Fan-Out Notice
              </h3>
              <div className="field">
                <label className="field-label" htmlFor="report-msg">
                  Message Sent to All {detail.reports.length} Reporter(s)
                </label>
                <textarea
                  id="report-msg"
                  className="textarea"
                  value={publicMessage}
                  onChange={(e) => setPublicMessage(e.target.value)}
                  placeholder="Leave blank for the standard resolution or verification message..."
                />
              </div>

              <div className="field">
                <label className="field-label" htmlFor="report-link">
                  Optional Deep Link to Fixed Item
                </label>
                <input
                  id="report-link"
                  className="input"
                  value={deepLink}
                  onChange={(e) => setDeepLink(e.target.value)}
                  placeholder="https://taffarus.com/tadabbur/quran/67"
                />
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
                  checked={markFalseFlag}
                  onChange={(e) => setMarkFalseFlag(e.target.checked)}
                />
                <span>
                  When dismissing, lower reporter trust score (coordinated false
                  flag)
                </span>
              </label>

              <div className="action-row">
                <Button
                  variant="primary"
                  disabled={submitting}
                  onClick={() => runCaseAction("resolve")}
                >
                  <CheckIcon />
                  <span>Mark Fixed & Notify</span>
                </Button>
                <Button
                  disabled={submitting}
                  onClick={() => runCaseAction("request_info")}
                >
                  <ChatTextIcon />
                  <span>Ask Info (Unlock Reply)</span>
                </Button>
                <Button
                  disabled={submitting}
                  onClick={() => runCaseAction("mark_in_review")}
                >
                  <EyeIcon />
                  <span>In Review</span>
                </Button>
                <Button
                  disabled={submitting}
                  onClick={() => runCaseAction("dismiss")}
                >
                  <ProhibitIcon />
                  <span>Dismiss</span>
                </Button>
              </div>
            </section>
          </>
        )}
      </SlideOver>
    </>
  );
}
