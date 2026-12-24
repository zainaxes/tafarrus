import { ArrowClockwiseIcon, ArrowRightIcon } from "@phosphor-icons/react";
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { FlatTable, type Column } from "../components/FlatTable";
import { MonoBarList } from "../components/MonoVisuals";
import { Badge, Button, MetricStrip, PageHeader } from "../components/Primitives";
import { opsRequest } from "../lib/opsClient";

interface OverviewResponse {
  kpis: {
    registrationsToday: number;
    activeNow15m: number;
    active24h: number;
    playbackHours24h: number;
    openReports: number;
    openAppeals: number;
    actionsToday: number;
  };
  topLocations: { country: string; users: number; events: number }[];
  controls: {
    version: number;
    pausedModules: string[];
    bannerEnabled: boolean;
    bannerMessage: string;
    strictTurnstile: boolean;
    scraperShieldMode: string;
  };
  health: {
    id: string;
    name: string;
    status: "online" | "degraded" | "standby";
    latencyMs: number | null;
    detail: string;
  }[];
  recentAudit: {
    id: string;
    actor_email: string;
    action: string;
    target_type: string;
    target_id: string;
    reason_code: string;
    created_at: number;
  }[];
}

const countryNames = new Intl.DisplayNames(["en"], { type: "region" });
function formatCountry(code: string): string {
  if (!code || code === "XX") return "Unknown";
  try {
    return `${countryNames.of(code) ?? code} (${code})`;
  } catch {
    return code;
  }
}

export function HomePage() {
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await opsRequest<OverviewResponse>("/v1/ops/overview");
      setData(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load overview");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const auditColumns: Column<OverviewResponse["recentAudit"][number]>[] = [
    {
      key: "action",
      header: "Action",
      render: (r) => <Badge variant="muted">{r.action}</Badge>,
    },
    {
      key: "target",
      header: "Target",
      render: (r) => `${r.target_type}:${r.target_id}`,
    },
    { key: "reason", header: "Reason", render: (r) => r.reason_code },
    { key: "actor", header: "Actor", render: (r) => r.actor_email },
    {
      key: "time",
      header: "Time",
      align: "right",
      render: (r) => new Date(r.created_at).toLocaleTimeString(),
    },
  ];

  return (
    <>
      <PageHeader
        title="Home Overview"
        subtitle="Live ecosystem pulse across Web, Android, Tauri Desktop, and Creator Studio."
        actions={
          <>
            <Link to="/analytics" className="btn btn-secondary">
              <span>Full Analytics</span>
              <ArrowRightIcon />
            </Link>
            <Button onClick={load} disabled={loading}>
              <ArrowClockwiseIcon />
              <span>{loading ? "Refreshing" : "Refresh"}</span>
            </Button>
          </>
        }
      />

      {error && <div className="table-empty">{error}</div>}

      {data && (
        <>
          <MetricStrip
            items={[
              {
                label: "Daily Registered Users",
                value: data.kpis.registrationsToday.toLocaleString(),
                meta: "Last 24 hours",
              },
              {
                label: "Live Active Now",
                value: data.kpis.activeNow15m.toLocaleString(),
                meta: `${data.kpis.active24h.toLocaleString()} active in 24h`,
              },
              {
                label: "Listening & Reading",
                value: `${data.kpis.playbackHours24h.toLocaleString()}h`,
                meta: "Total hours (24h)",
              },
              {
                label: "Open Reports",
                value: data.kpis.openReports.toLocaleString(),
                meta: `${data.kpis.actionsToday} actions today`,
              },
              {
                label: "Open Appeals",
                value: data.kpis.openAppeals.toLocaleString(),
                meta: "Awaiting review",
              },
            ]}
          />

          <div className="ops-grid-2">
            <section className="ops-section">
              <div className="ops-section-head">
                <h2 className="ops-section-title">Top Locations (24h)</h2>
                <Link to="/analytics" className="bar-row-sub">
                  All countries
                </Link>
              </div>
              <MonoBarList
                items={data.topLocations.map((loc) => ({
                  label: formatCountry(loc.country),
                  value: loc.users,
                  rightText: `${loc.users.toLocaleString()} users`,
                  subText: `${loc.events.toLocaleString()} events`,
                }))}
                emptyText="No location events recorded in the last 24 hours."
              />
            </section>

            <section className="ops-section">
              <div className="ops-section-head">
                <h2 className="ops-section-title">
                  Infrastructure & Edge State
                </h2>
                <span className="bar-row-sub tabular">
                  Config v{data.controls.version}
                </span>
              </div>

              <div className="kv-list">
                {data.health.map((svc) => (
                  <div key={svc.id} className="kv-row">
                    <div>
                      <div>{svc.name}</div>
                      <div className="bar-row-sub">{svc.detail}</div>
                    </div>
                    <div
                      style={{ display: "flex", alignItems: "center", gap: 10 }}
                    >
                      {svc.latencyMs !== null && (
                        <span className="bar-row-sub tabular">
                          {svc.latencyMs} ms
                        </span>
                      )}
                      <Badge variant={svc.status === "online" ? "solid" : "muted"}>
                        {svc.status}
                      </Badge>
                    </div>
                  </div>
                ))}
              </div>

              <div className="kv-list" style={{ marginTop: 12 }}>
                <div className="kv-row">
                  <span className="bar-row-sub">Paused Modules</span>
                  <span>
                    {data.controls.pausedModules.length === 0
                      ? "All active"
                      : data.controls.pausedModules.join(", ")}
                  </span>
                </div>
                <div className="kv-row">
                  <span className="bar-row-sub">Global Banner</span>
                  <span>
                    {data.controls.bannerEnabled
                      ? data.controls.bannerMessage || "Active"
                      : "Off"}
                  </span>
                </div>
                <div className="kv-row">
                  <span className="bar-row-sub">Scraper Shield / Turnstile</span>
                  <span>
                    {data.controls.scraperShieldMode} ·{" "}
                    {data.controls.strictTurnstile ? "Strict" : "Normal"}
                  </span>
                </div>
              </div>
            </section>
          </div>

          <section className="ops-section">
            <div className="ops-section-head">
              <h2 className="ops-section-title">Recent Audit Activity</h2>
            </div>
            <FlatTable
              rows={data.recentAudit}
              columns={auditColumns}
              emptyText="No admin actions logged yet."
            />
          </section>
        </>
      )}
    </>
  );
}
