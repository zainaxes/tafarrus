import {
  ArrowClockwiseIcon,
  CheckIcon,
  ProhibitIcon,
} from "@phosphor-icons/react";
import { useCallback, useEffect, useState } from "react";
import { FlatTable, type Column } from "../components/FlatTable";
import { Badge, Button, MetricStrip, PageHeader } from "../components/Primitives";
import { SlideOver } from "../components/SlideOver";
import { opsRequest } from "../lib/opsClient";

type AppealStatus = "open" | "approved" | "rejected" | "all";

interface AppealItem {
  id: string;
  action_id: string;
  user_id: string;
  user_email: string | null;
  user_explanation: string;
  status: "open" | "approved" | "rejected";
  reviewed_by: string | null;
  decision_note: string | null;
  created_at: number;
  decided_at: number | null;
  action_type: string;
  target_type: string;
  target_id: string;
  locked_permission: string | null;
  reason_code: string;
  public_reason: string;
  snapshot_json: string | null;
  expires_at: number | null;
}

interface AppealsListResponse {
  appeals: AppealItem[];
  stats: {
    open: number;
    approved: number;
    rejected: number;
  };
}

function prettySnapshot(raw: unknown): string {
  if (raw === null || raw === undefined || raw === "") return "No snapshot stored";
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

export function AppealsPage() {
  const [status, setStatus] = useState<AppealStatus>("open");
  const [data, setData] = useState<AppealsListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [selected, setSelected] = useState<AppealItem | null>(null);
  const [decisionNote, setDecisionNote] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await opsRequest<AppealsListResponse>(
        `/v1/ops/appeals?status=${status}`
      );
      setData(res);
    } catch (e) {
      setFeedback(e instanceof Error ? e.message : "Failed to load appeals.");
    } finally {
      setLoading(false);
    }
  }, [status]);

  useEffect(() => {
    load();
  }, [load]);

  const decide = async (decision: "approved" | "rejected") => {
    if (!selected) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      await opsRequest(
        `/v1/ops/appeals/${encodeURIComponent(selected.id)}/decide`,
        {
          method: "POST",
          body: JSON.stringify({
            decision,
            decisionNote: decisionNote.trim() || undefined,
          }),
        }
      );
      setFeedback(
        decision === "approved"
          ? `Appeal ${selected.id} approved. Original action reversed and user notified in-app and via email.`
          : `Appeal ${selected.id} rejected (final). User notified in-app and via email.`
      );
      setSelected(null);
      setDecisionNote("");
      await load();
    } catch (e) {
      setFeedback(
        e instanceof Error ? e.message : "Failed to record decision."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const columns: Column<AppealItem>[] = [
    {
      key: "id",
      header: "Appeal & Action",
      render: (a) => (
        <div>
          <div>
            {a.id} · <Badge variant="muted">{a.action_type}</Badge>
          </div>
          <div className="bar-row-sub">
            {a.action_id} · {a.user_email || a.user_id}
          </div>
        </div>
      ),
    },
    {
      key: "reason",
      header: "Original Reason",
      render: (a) => a.public_reason,
    },
    {
      key: "status",
      header: "Status",
      render: (a) => (
        <Badge variant={a.status === "open" ? "solid" : "muted"}>
          {a.status}
        </Badge>
      ),
    },
    {
      key: "created",
      header: "Submitted",
      align: "right",
      sortValue: (a) => a.created_at,
      render: (a) => new Date(a.created_at).toLocaleDateString(),
    },
  ];

  return (
    <>
      <PageHeader
        title="Appeals Review"
        subtitle="One-shot appeals submitted via signed in-app or email links with automatic reversal."
        actions={
          <Button onClick={load} disabled={loading}>
            <ArrowClockwiseIcon />
            <span>Refresh</span>
          </Button>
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
            { label: "Open Appeals", value: data.stats.open.toLocaleString() },
            {
              label: "Approved & Restored",
              value: data.stats.approved.toLocaleString(),
            },
            {
              label: "Rejected (Final)",
              value: data.stats.rejected.toLocaleString(),
            },
          ]}
        />
      )}

      <FlatTable
        rows={data?.appeals ?? []}
        columns={columns}
        searchPlaceholder="Search appeal ID, action ID, email, or explanation..."
        searchFilter={(a, q) =>
          a.id.toLowerCase().includes(q) ||
          a.action_id.toLowerCase().includes(q) ||
          (a.user_email ?? "").toLowerCase().includes(q) ||
          a.user_explanation.toLowerCase().includes(q)
        }
        filters={[
          { key: "open", label: "Open" },
          { key: "approved", label: "Approved" },
          { key: "rejected", label: "Rejected" },
          { key: "all", label: "All" },
        ]}
        activeFilter={status}
        onFilterChange={(k) => setStatus(k as AppealStatus)}
        onRowClick={(a) => {
          setSelected(a);
          setDecisionNote(a.decision_note ?? "");
        }}
        emptyText="No appeals in this view."
      />

      <SlideOver
        open={Boolean(selected)}
        title={selected ? `Appeal ${selected.id}` : ""}
        subtitle={
          selected
            ? `${selected.action_id} · ${selected.action_type} · ${selected.user_email || selected.user_id}`
            : ""
        }
        onClose={() => setSelected(null)}
      >
        {selected && (
          <>
            <section className="ops-section">
              <h3 className="ops-section-title">Original Enforcement</h3>
              <div className="kv-list">
                <div className="kv-row">
                  <span className="bar-row-sub">Action</span>
                  <Badge variant="solid">{selected.action_type}</Badge>
                </div>
                {selected.locked_permission && (
                  <div className="kv-row">
                    <span className="bar-row-sub">Locked Permission</span>
                    <span>{selected.locked_permission}</span>
                  </div>
                )}
                <div className="kv-row">
                  <span className="bar-row-sub">Reason Sent to User</span>
                  <span>{selected.public_reason}</span>
                </div>
              </div>
            </section>

            <section className="ops-section">
              <h3 className="ops-section-title">User Explanation</h3>
              <div className="status-note">{selected.user_explanation}</div>
            </section>

            <section className="ops-section">
              <h3 className="ops-section-title">Frozen Pre-Action Snapshot</h3>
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
                {prettySnapshot(selected.snapshot_json)}
              </pre>
            </section>

            {selected.status === "open" ? (
              <section className="ops-section">
                <div className="field">
                  <label className="field-label" htmlFor="appeal-decision-note">
                    Decision Message (Sent In-App & to Connected Email)
                  </label>
                  <textarea
                    id="appeal-decision-note"
                    className="textarea"
                    value={decisionNote}
                    onChange={(e) => setDecisionNote(e.target.value)}
                    placeholder="Leave blank for the standard approved/rejected response..."
                  />
                </div>
                <div className="action-row">
                  <Button
                    variant="primary"
                    disabled={submitting}
                    onClick={() => decide("approved")}
                  >
                    <CheckIcon />
                    <span>Approve & Restore</span>
                  </Button>
                  <Button
                    disabled={submitting}
                    onClick={() => decide("rejected")}
                  >
                    <ProhibitIcon />
                    <span>Reject (Final)</span>
                  </Button>
                </div>
              </section>
            ) : (
              <section className="ops-section">
                <h3 className="ops-section-title">Recorded Decision</h3>
                <div className="kv-list">
                  <div className="kv-row">
                    <span className="bar-row-sub">Outcome</span>
                    <Badge variant="muted">{selected.status}</Badge>
                  </div>
                  <div className="kv-row">
                    <span className="bar-row-sub">Reviewed By</span>
                    <span>{selected.reviewed_by || "—"}</span>
                  </div>
                </div>
                {selected.decision_note && (
                  <div className="status-note">{selected.decision_note}</div>
                )}
              </section>
            )}
          </>
        )}
      </SlideOver>
    </>
  );
}
