import { ArrowClockwiseIcon } from "@phosphor-icons/react";
import { useCallback, useEffect, useState } from "react";
import { FlatTable, type Column } from "../components/FlatTable";
import { MonoBarList, MonoTrendBars } from "../components/MonoVisuals";
import { Badge, Button, MetricStrip, PageHeader } from "../components/Primitives";
import { opsRequest } from "../lib/opsClient";

type RangeKey = "24h" | "7d" | "30d" | "90d" | "all";

interface AnalyticsResponse {
  range: RangeKey;
  summary: {
    totalEvents: number;
    uniqueUsers: number;
    playbackHours: number;
    registrations: number;
    completionRate: number;
  };
  dailyTrend: {
    day: string;
    events: number;
    users: number;
    registrations: number;
  }[];
  byCountry: {
    id: string;
    country: string;
    users: number;
    events: number;
    hours: number;
    topContent: string;
  }[];
  byContentType: {
    label: string;
    events: number;
    users: number;
    hours: number;
  }[];
  byPlatform: { label: string; users: number; events: number }[];
  topEntities: {
    id: string;
    entityId: string;
    contentType: string;
    events: number;
    users: number;
    hours: number;
  }[];
  topSearches: { id: string; term: string; searches: number; users: number }[];
}

const RANGES: RangeKey[] = ["24h", "7d", "30d", "90d", "all"];
const countryNames = new Intl.DisplayNames(["en"], { type: "region" });

function formatCountry(code: string): string {
  if (!code || code === "XX") return "Unknown";
  try {
    return `${countryNames.of(code) ?? code} (${code})`;
  } catch {
    return code;
  }
}

export function AnalyticsPage() {
  const [range, setRange] = useState<RangeKey>("7d");
  const [data, setData] = useState<AnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (selectedRange: RangeKey) => {
    setLoading(true);
    setError(null);
    try {
      const res = await opsRequest<AnalyticsResponse>(
        `/v1/ops/analytics?range=${selectedRange}`
      );
      setData(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load analytics");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load(range);
  }, [range, load]);

  const countryColumns: Column<AnalyticsResponse["byCountry"][number]>[] = [
    {
      key: "country",
      header: "Country",
      sortValue: (r) => formatCountry(r.country),
      render: (r) => formatCountry(r.country),
    },
    {
      key: "users",
      header: "Users",
      align: "right",
      sortValue: (r) => r.users,
      render: (r) => r.users.toLocaleString(),
    },
    {
      key: "events",
      header: "Events",
      align: "right",
      sortValue: (r) => r.events,
      render: (r) => r.events.toLocaleString(),
    },
    {
      key: "hours",
      header: "Hours",
      align: "right",
      sortValue: (r) => r.hours,
      render: (r) => `${r.hours.toLocaleString()}h`,
    },
    {
      key: "topContent",
      header: "Top Content",
      align: "right",
      render: (r) => <Badge variant="muted">{r.topContent}</Badge>,
    },
  ];

  const entityColumns: Column<AnalyticsResponse["topEntities"][number]>[] = [
    { key: "entityId", header: "Content ID", render: (r) => r.entityId },
    {
      key: "contentType",
      header: "Type",
      render: (r) => <Badge variant="muted">{r.contentType}</Badge>,
    },
    {
      key: "users",
      header: "Users",
      align: "right",
      sortValue: (r) => r.users,
      render: (r) => r.users.toLocaleString(),
    },
    {
      key: "events",
      header: "Plays / Reads",
      align: "right",
      sortValue: (r) => r.events,
      render: (r) => r.events.toLocaleString(),
    },
    {
      key: "hours",
      header: "Hours",
      align: "right",
      sortValue: (r) => r.hours,
      render: (r) => `${r.hours.toLocaleString()}h`,
    },
  ];

  const searchColumns: Column<AnalyticsResponse["topSearches"][number]>[] = [
    { key: "term", header: "Search Query", render: (r) => r.term },
    {
      key: "searches",
      header: "Searches",
      align: "right",
      sortValue: (r) => r.searches,
      render: (r) => r.searches.toLocaleString(),
    },
    {
      key: "users",
      header: "Unique Users",
      align: "right",
      sortValue: (r) => r.users,
      render: (r) => r.users.toLocaleString(),
    },
  ];

  return (
    <>
      <PageHeader
        title="Deep Analytics"
        subtitle="Audience geography, content preferences, platform share, and search demand."
        actions={
          <>
            <div className="filter-pills">
              {RANGES.map((r) => (
                <button
                  key={r}
                  type="button"
                  className="filter-pill"
                  data-active={range === r}
                  onClick={() => setRange(r)}
                >
                  {r.toUpperCase()}
                </button>
              ))}
            </div>
            <Button onClick={() => load(range)} disabled={loading}>
              <ArrowClockwiseIcon />
              <span>Refresh</span>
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
                label: "Unique Audience",
                value: data.summary.uniqueUsers.toLocaleString(),
                meta: `Window: ${data.range.toUpperCase()}`,
              },
              {
                label: "New Registrations",
                value: data.summary.registrations.toLocaleString(),
                meta: "Joined accounts",
              },
              {
                label: "Total Engagement",
                value: `${data.summary.playbackHours.toLocaleString()}h`,
                meta: `${data.summary.totalEvents.toLocaleString()} events`,
              },
              {
                label: "Completion Rate",
                value: `${data.summary.completionRate}%`,
                meta: "Finished vs started plays",
              },
            ]}
          />

          <section className="ops-section">
            <div className="ops-section-head">
              <h2 className="ops-section-title">Daily Active Audience</h2>
              <span className="bar-row-sub">
                Hover any bar for exact day count
              </span>
            </div>
            <MonoTrendBars
              points={data.dailyTrend.map((d) => ({
                label: d.day,
                value: d.users,
                tooltip: `${d.day}: ${d.users.toLocaleString()} users · ${d.registrations} new · ${d.events.toLocaleString()} events`,
              }))}
            />
          </section>

          <div className="ops-grid-2">
            <section className="ops-section">
              <div className="ops-section-head">
                <h2 className="ops-section-title">
                  What Content People Love Most
                </h2>
              </div>
              <MonoBarList
                items={data.byContentType.map((c) => ({
                  label: c.label,
                  value: c.events,
                  rightText: `${c.events.toLocaleString()} plays/reads`,
                  subText: `${c.users.toLocaleString()} users · ${c.hours}h`,
                }))}
                emptyText="No content engagement events in this window."
              />
            </section>

            <section className="ops-section">
              <div className="ops-section-head">
                <h2 className="ops-section-title">Platform Distribution</h2>
              </div>
              <MonoBarList
                items={data.byPlatform.map((p) => ({
                  label: p.label,
                  value: p.users,
                  rightText: `${p.users.toLocaleString()} users`,
                  subText: `${p.events.toLocaleString()} events`,
                }))}
                emptyText="No platform telemetry in this window."
              />
            </section>
          </div>

          <section className="ops-section">
            <div className="ops-section-head">
              <h2 className="ops-section-title">Audience by Country</h2>
            </div>
            <FlatTable
              rows={data.byCountry}
              columns={countryColumns}
              searchPlaceholder="Search country..."
              searchFilter={(r, q) =>
                formatCountry(r.country).toLowerCase().includes(q) ||
                r.topContent.toLowerCase().includes(q)
              }
              emptyText="No country traffic recorded yet."
            />
          </section>

          <div className="ops-grid-2">
            <section className="ops-section">
              <div className="ops-section-head">
                <h2 className="ops-section-title">Top Content Items</h2>
              </div>
              <FlatTable
                rows={data.topEntities}
                columns={entityColumns}
                emptyText="No top items recorded yet."
              />
            </section>

            <section className="ops-section">
              <div className="ops-section-head">
                <h2 className="ops-section-title">Top Search Queries</h2>
              </div>
              <FlatTable
                rows={data.topSearches}
                columns={searchColumns}
                emptyText="No search queries recorded yet."
              />
            </section>
          </div>
        </>
      )}
    </>
  );
}
