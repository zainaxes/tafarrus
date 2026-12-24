import {
  ArrowClockwiseIcon,
  ArrowCounterClockwiseIcon,
  CheckIcon,
  GlobeIcon,
  MegaphoneIcon,
  PaperPlaneTiltIcon,
  PlusIcon,
  ShieldWarningIcon,
  TrashIcon,
} from "@phosphor-icons/react";
import { useCallback, useEffect, useState } from "react";
import { FlatTable, type Column } from "../components/FlatTable";
import {
  Badge,
  Button,
  MetricStrip,
  PageHeader,
  Switch,
} from "../components/Primitives";
import { opsRequest } from "../lib/opsClient";

type TabKey = "switches" | "comms" | "seo";

const MODULE_LABELS: Record<string, { label: string; note: string }> = {
  tadabbur: { label: "Tadabbur Suite", note: "Quran, Hadith, Books, Names" },
  audio_library: { label: "Audio Library", note: "Bayan & Naat streaming" },
  clips: { label: "Clips Vertical Feed", note: "Short-form audio/video feed" },
  books: { label: "Digital Books", note: "Multilingual book reader" },
  live_radio: { label: "Live Radio", note: "24/7 continuous streams" },
  creator_uploads: {
    label: "Creator Uploads",
    note: "creator.taffarus.com publishing",
  },
  signups: { label: "New Account Signups", note: "Public registration gate" },
  profile_edits: {
    label: "Profile Edits",
    note: "Avatar, name, handle & bio changes",
  },
  offline_downloads: {
    label: "Offline Downloads",
    note: "Local caching on mobile/desktop",
  },
  car_mode: { label: "Car Mode", note: "Simplified driving audio interface" },
  search: { label: "Global Search", note: "Cross-catalog search index" },
  reports: { label: "In-App Reporting", note: "Omnipresent report drawer" },
  supporter_prompts: {
    label: "Voluntary Supporter Prompts",
    note: "Privacy-safe supporter notices",
  },
  location_notifications: {
    label: "Location Notifications",
    note: "Regional timing alerts",
  },
};

interface GlobalControlState {
  version: number;
  updatedAt: number;
  modules: Record<string, boolean>;
  versions: {
    android: { min: string; latest: string; force: boolean };
    desktop: { min: string; latest: string; force: boolean };
  };
  banner: {
    enabled: boolean;
    message: string;
    linkUrl: string | null;
    platforms: ("web" | "android" | "desktop" | "creator")[];
    countries: string[];
  };
  supporterPrompt: {
    enabled: boolean;
    cooldownHours: number;
    minSessions: number;
    regions: string[];
  };
  security: {
    strictTurnstile: boolean;
    scraperShieldMode: "normal" | "strict";
  };
}

interface ConfigVersionRow {
  version: number;
  changed_by: string;
  change_summary: string;
  created_at: number;
}

interface BroadcastRow {
  id: string;
  title: string;
  body: string;
  link_url: string | null;
  platforms_json: string;
  locales_json: string;
  countries_json: string;
  is_blocking: number;
  is_active: number;
  starts_at: number;
  ends_at: number | null;
}

interface RuntimeSettings {
  calcMethod: string;
  asrJuristic: string;
  locationAlertsPaused: boolean;
  supporterHeading: string;
  supporterBody: string;
  supporterCtaUrl: string;
  sitemapLastRebuiltAt: number | null;
  sitemapUrlCount: number;
}

interface SeoRuleRow {
  id: string;
  path_pattern: string;
  directive: "410_gone" | "noindex" | "canonical_override";
  canonical_target: string | null;
  reason: string;
  added_by: string;
}

interface IndexNowLogRow {
  id: string;
  host: string;
  urls_count: number;
  http_status: number;
  triggered_by: string;
  created_at: number;
}

interface SystemResponse {
  state: GlobalControlState;
  versions: ConfigVersionRow[];
  broadcasts: BroadcastRow[];
  runtime: RuntimeSettings;
  seoRules: SeoRuleRow[];
  indexNowLogs: IndexNowLogRow[];
  stats: {
    configVersion: number;
    activeModules: number;
    pausedModules: number;
    activeBroadcasts: number;
    seoRulesCount: number;
  };
}

export function SystemPage() {
  const [tab, setTab] = useState<TabKey>("switches");
  const [data, setData] = useState<SystemResponse | null>(null);
  const [draft, setDraft] = useState<GlobalControlState | null>(null);
  const [runtime, setRuntime] = useState<RuntimeSettings | null>(null);
  const [changeSummary, setChangeSummary] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [brdTitle, setBrdTitle] = useState("");
  const [brdBody, setBrdBody] = useState("");
  const [brdLink, setBrdLink] = useState("");
  const [brdCountries, setBrdCountries] = useState("");
  const [brdLocales, setBrdLocales] = useState("");
  const [brdBlocking, setBrdBlocking] = useState(false);

  const [indexUrlsText, setIndexUrlsText] = useState("");
  const [seoPath, setSeoPath] = useState("");
  const [seoDirective, setSeoDirective] =
    useState<SeoRuleRow["directive"]>("410_gone");
  const [seoCanonical, setSeoCanonical] = useState("");
  const [seoReason, setSeoReason] = useState("");

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const res = await opsRequest<SystemResponse>("/v1/ops/system");
      setData(res);
      setDraft(res.state);
      setRuntime(res.runtime);
    } catch (e) {
      setFeedback(
        e instanceof Error ? e.message : "Failed to load system controls."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const publishState = async (preset?: "under_attack" | "normal_all_open") => {
    if (!draft && !preset) return;
    setSaving(true);
    setFeedback(null);
    try {
      const res = await opsRequest<{ ok: boolean; state: GlobalControlState }>(
        "/v1/ops/system/state",
        {
          method: "POST",
          body: JSON.stringify(
            preset
              ? { preset }
              : {
                  state: draft,
                  changeSummary:
                    changeSummary.trim() || "Updated live edge switches",
                }
          ),
        }
      );
      setChangeSummary("");
      setFeedback(
        `Published remote config v${res.state.version} to Cloudflare KV.`
      );
      await loadAll();
    } catch (e) {
      setFeedback(
        e instanceof Error ? e.message : "Failed to publish remote config."
      );
    } finally {
      setSaving(false);
    }
  };

  const rollbackConfig = async (version: number) => {
    setSaving(true);
    setFeedback(null);
    try {
      const res = await opsRequest<{ ok: boolean; state: GlobalControlState }>(
        "/v1/ops/system/state/rollback",
        {
          method: "POST",
          body: JSON.stringify({ version }),
        }
      );
      setFeedback(
        `Rolled back to snapshot #${version} (live as v${res.state.version}).`
      );
      await loadAll();
    } catch (e) {
      setFeedback(e instanceof Error ? e.message : "Rollback failed.");
    } finally {
      setSaving(false);
    }
  };

  const publishBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!brdTitle.trim() || !brdBody.trim()) return;
    setSaving(true);
    setFeedback(null);
    try {
      const splitCsv = (s: string) =>
        s
          .split(",")
          .map((x) => x.trim())
          .filter(Boolean);
      await opsRequest("/v1/ops/system/broadcasts", {
        method: "POST",
        body: JSON.stringify({
          title: brdTitle.trim(),
          body: brdBody.trim(),
          linkUrl: brdLink.trim() || null,
          countries: splitCsv(brdCountries),
          locales: splitCsv(brdLocales),
          isBlocking: brdBlocking,
          isActive: true,
        }),
      });
      setBrdTitle("");
      setBrdBody("");
      setBrdLink("");
      setBrdCountries("");
      setBrdLocales("");
      setBrdBlocking(false);
      setFeedback("Broadcast published to edge KV.");
      await loadAll();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Broadcast failed.");
    } finally {
      setSaving(false);
    }
  };

  const deleteBroadcast = async (id: string) => {
    try {
      await opsRequest(
        `/v1/ops/system/broadcasts/${encodeURIComponent(id)}`,
        { method: "DELETE" }
      );
      setFeedback("Broadcast removed.");
      await loadAll();
    } catch (err) {
      setFeedback(
        err instanceof Error ? err.message : "Failed to remove broadcast."
      );
    }
  };

  const saveRuntime = async () => {
    if (!runtime || !draft) return;
    setSaving(true);
    setFeedback(null);
    try {
      await Promise.all([
        opsRequest("/v1/ops/system/runtime", {
          method: "POST",
          body: JSON.stringify(runtime),
        }),
        opsRequest("/v1/ops/system/state", {
          method: "POST",
          body: JSON.stringify({
            state: draft,
            changeSummary: "Updated supporter prompt & runtime alert settings",
          }),
        }),
      ]);
      setFeedback(
        "Supporter prompt rules and location alert defaults synced to edge KV."
      );
      await loadAll();
    } catch (e) {
      setFeedback(
        e instanceof Error ? e.message : "Failed to save runtime settings."
      );
    } finally {
      setSaving(false);
    }
  };

  const submitIndexNow = async (e: React.FormEvent) => {
    e.preventDefault();
    const urls = indexUrlsText
      .split(/\r?\n/)
      .map((u) => u.trim())
      .filter(Boolean);
    if (urls.length === 0) return;
    setSaving(true);
    setFeedback(null);
    try {
      const res = await opsRequest<{
        ok: boolean;
        httpStatus: number;
        urlsCount: number;
      }>("/v1/ops/system/seo/indexnow", {
        method: "POST",
        body: JSON.stringify({ urls }),
      });
      setIndexUrlsText("");
      setFeedback(
        `IndexNow pinged with ${res.urlsCount} URL(s) (HTTP ${res.httpStatus}).`
      );
      await loadAll();
    } catch (err) {
      setFeedback(
        err instanceof Error ? err.message : "IndexNow submission failed."
      );
    } finally {
      setSaving(false);
    }
  };

  const rebuildSitemap = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      await opsRequest("/v1/ops/system/seo/sitemap", { method: "POST" });
      setFeedback(
        "Partitioned XML sitemap rebuild triggered and /sitemap.xml CDN cache purged."
      );
      await loadAll();
    } catch (e) {
      setFeedback(
        e instanceof Error ? e.message : "Sitemap rebuild failed."
      );
    } finally {
      setSaving(false);
    }
  };

  const addSeoRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!seoPath.trim()) return;
    try {
      await opsRequest("/v1/ops/system/seo/rules", {
        method: "POST",
        body: JSON.stringify({
          pathPattern: seoPath.trim(),
          directive: seoDirective,
          canonicalTarget:
            seoDirective === "canonical_override" ? seoCanonical.trim() : null,
          reason: seoReason.trim(),
        }),
      });
      setSeoPath("");
      setSeoCanonical("");
      setSeoReason("");
      setFeedback(
        `Saved edge SEO rule (${seoDirective}) and purged URL cache.`
      );
      await loadAll();
    } catch (err) {
      setFeedback(
        err instanceof Error ? err.message : "Failed to save SEO rule."
      );
    }
  };

  const deleteSeoRule = async (id: string) => {
    try {
      await opsRequest(
        `/v1/ops/system/seo/rules/${encodeURIComponent(id)}`,
        { method: "DELETE" }
      );
      setFeedback("SEO rule removed.");
      await loadAll();
    } catch (err) {
      setFeedback(
        err instanceof Error ? err.message : "Failed to delete SEO rule."
      );
    }
  };

  const broadcastColumns: Column<BroadcastRow>[] = [
    {
      key: "title",
      header: "Broadcast",
      render: (b) => (
        <div>
          <div>{b.title}</div>
          <div className="bar-row-sub">{b.body}</div>
        </div>
      ),
    },
    {
      key: "mode",
      header: "Display",
      render: (b) => (
        <Badge variant={b.is_blocking === 1 ? "solid" : "muted"}>
          {b.is_blocking === 1 ? "Modal" : "Inbox"}
        </Badge>
      ),
    },
    {
      key: "date",
      header: "Created",
      align: "right",
      render: (b) => new Date(b.starts_at).toLocaleDateString(),
    },
    {
      key: "del",
      header: "",
      align: "right",
      render: (b) => (
        <Button
          variant="ghost"
          onClick={() => deleteBroadcast(b.id)}
          aria-label="Delete broadcast"
        >
          <TrashIcon />
        </Button>
      ),
    },
  ];

  const seoRuleColumns: Column<SeoRuleRow>[] = [
    { key: "path", header: "Path", render: (r) => r.path_pattern },
    {
      key: "dir",
      header: "Directive",
      render: (r) => (
        <Badge variant={r.directive === "410_gone" ? "solid" : "muted"}>
          {r.directive}
        </Badge>
      ),
    },
    {
      key: "reason",
      header: "Target / Reason",
      render: (r) => r.canonical_target || r.reason || "—",
    },
    {
      key: "del",
      header: "",
      align: "right",
      render: (r) => (
        <Button
          variant="ghost"
          onClick={() => deleteSeoRule(r.id)}
          aria-label="Delete SEO rule"
        >
          <TrashIcon />
        </Button>
      ),
    },
  ];

  const indexLogColumns: Column<IndexNowLogRow>[] = [
    { key: "host", header: "Host", render: (l) => l.host },
    {
      key: "cnt",
      header: "URLs",
      align: "right",
      render: (l) => l.urls_count.toLocaleString(),
    },
    {
      key: "status",
      header: "HTTP",
      align: "right",
      render: (l) => (
        <Badge variant={l.http_status < 300 ? "solid" : "muted"}>
          {l.http_status}
        </Badge>
      ),
    },
    {
      key: "time",
      header: "Sent",
      align: "right",
      render: (l) => new Date(l.created_at).toLocaleString(),
    },
  ];

  const versionColumns: Column<ConfigVersionRow & { id: string }>[] = [
    { key: "v", header: "Snapshot", render: (v) => `#${v.version}` },
    { key: "sum", header: "Summary", render: (v) => v.change_summary },
    { key: "by", header: "Changed By", render: (v) => v.changed_by },
    {
      key: "at",
      header: "Date",
      align: "right",
      render: (v) => new Date(v.created_at).toLocaleString(),
    },
    {
      key: "rb",
      header: "",
      align: "right",
      render: (v) => (
        <Button
          variant="ghost"
          disabled={saving}
          onClick={() => rollbackConfig(v.version)}
        >
          <ArrowCounterClockwiseIcon />
          <span>Rollback</span>
        </Button>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="System, Remote Config & SEO"
        subtitle="Live module switches, Android/Tauri version gates, broadcasts, supporter prompts, IndexNow, and attack shields."
        actions={
          <>
            <div className="filter-pills">
              {(["switches", "comms", "seo"] as TabKey[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  className="filter-pill"
                  data-active={tab === t}
                  onClick={() => setTab(t)}
                >
                  {t === "switches"
                    ? "Modules & Kill-Switches"
                    : t === "comms"
                      ? "Broadcasts & Supporter"
                      : "SEO & Defense"}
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
            {
              label: "Live Config Version",
              value: `v${data.stats.configVersion}`,
            },
            {
              label: "Active Modules",
              value: data.stats.activeModules.toLocaleString(),
            },
            {
              label: "Paused Modules",
              value: data.stats.pausedModules.toLocaleString(),
            },
            {
              label: "Active Broadcasts",
              value: data.stats.activeBroadcasts.toLocaleString(),
            },
            {
              label: "Edge SEO Rules",
              value: data.stats.seoRulesCount.toLocaleString(),
            },
          ]}
        />
      )}

      {tab === "switches" && draft && (
        <>
          <section className="ops-section">
            <div className="ops-section-head">
              <h2 className="ops-section-title">Emergency Presets</h2>
              <div className="action-row">
                <Button
                  variant="primary"
                  disabled={saving}
                  onClick={() => publishState("under_attack")}
                >
                  <ShieldWarningIcon />
                  <span>Activate Under-Attack Mode</span>
                </Button>
                <Button
                  disabled={saving}
                  onClick={() => publishState("normal_all_open")}
                >
                  <CheckIcon />
                  <span>Restore All Modules Normal</span>
                </Button>
              </div>
            </div>
            <div className="bar-row-sub">
              Under-Attack Mode instantly pauses Signups, Creator Uploads,
              Profile Edits, and Clips while turning on Strict Turnstile &
              Scraper Shield—keeping Quran/Tadabbur, Books, Audio Library, and
              Live Radio 100% online.
            </div>
          </section>

          <div className="ops-grid-2">
            <section className="ops-section">
              <h2 className="ops-section-title">
                Module Switches (Existing & Future)
              </h2>
              <div className="kv-list">
                {Object.entries(draft.modules).map(([key, enabled]) => {
                  const meta = MODULE_LABELS[key] ?? {
                    label: key,
                    note: "Registered platform module",
                  };
                  return (
                    <div key={key} className="perm-row">
                      <div>
                        <div>{meta.label}</div>
                        <div className="bar-row-sub">{meta.note}</div>
                      </div>
                      <Switch
                        checked={enabled}
                        label={meta.label}
                        onChange={(next) =>
                          setDraft((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  modules: { ...prev.modules, [key]: next },
                                }
                              : prev
                          )
                        }
                      />
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="ops-section">
              <h2 className="ops-section-title">
                Client Version Gates (Android & Tauri)
              </h2>
              <div className="inline-form">
                <div className="field">
                  <label className="field-label" htmlFor="and-min">
                    Android Min Version
                  </label>
                  <input
                    id="and-min"
                    className="input tabular"
                    value={draft.versions.android.min}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        versions: {
                          ...draft.versions,
                          android: {
                            ...draft.versions.android,
                            min: e.target.value,
                          },
                        },
                      })
                    }
                  />
                </div>
                <div className="field">
                  <label className="field-label" htmlFor="and-lat">
                    Android Latest
                  </label>
                  <input
                    id="and-lat"
                    className="input tabular"
                    value={draft.versions.android.latest}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        versions: {
                          ...draft.versions,
                          android: {
                            ...draft.versions.android,
                            latest: e.target.value,
                          },
                        },
                      })
                    }
                  />
                </div>
              </div>
              <div className="perm-row">
                <span>Force-Update Android Below Min Version</span>
                <Switch
                  checked={draft.versions.android.force}
                  label="Force update Android"
                  onChange={(force) =>
                    setDraft({
                      ...draft,
                      versions: {
                        ...draft.versions,
                        android: { ...draft.versions.android, force },
                      },
                    })
                  }
                />
              </div>

              <div className="inline-form" style={{ marginTop: 8 }}>
                <div className="field">
                  <label className="field-label" htmlFor="dsk-min">
                    Tauri Desktop Min Version
                  </label>
                  <input
                    id="dsk-min"
                    className="input tabular"
                    value={draft.versions.desktop.min}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        versions: {
                          ...draft.versions,
                          desktop: {
                            ...draft.versions.desktop,
                            min: e.target.value,
                          },
                        },
                      })
                    }
                  />
                </div>
                <div className="field">
                  <label className="field-label" htmlFor="dsk-lat">
                    Tauri Desktop Latest
                  </label>
                  <input
                    id="dsk-lat"
                    className="input tabular"
                    value={draft.versions.desktop.latest}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        versions: {
                          ...draft.versions,
                          desktop: {
                            ...draft.versions.desktop,
                            latest: e.target.value,
                          },
                        },
                      })
                    }
                  />
                </div>
              </div>
              <div className="perm-row">
                <span>Force-Update Desktop Below Min Version</span>
                <Switch
                  checked={draft.versions.desktop.force}
                  label="Force update Desktop"
                  onChange={(force) =>
                    setDraft({
                      ...draft,
                      versions: {
                        ...draft.versions,
                        desktop: { ...draft.versions.desktop, force },
                      },
                    })
                  }
                />
              </div>

              <h2 className="ops-section-title" style={{ marginTop: 18 }}>
                Global Announcement Banner
              </h2>
              <div className="perm-row">
                <span>Show Global Banner</span>
                <Switch
                  checked={draft.banner.enabled}
                  label="Global banner"
                  onChange={(enabled) =>
                    setDraft({ ...draft, banner: { ...draft.banner, enabled } })
                  }
                />
              </div>
              <div className="field">
                <label className="field-label" htmlFor="ban-msg">
                  Banner Message
                </label>
                <input
                  id="ban-msg"
                  className="input"
                  value={draft.banner.message}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      banner: { ...draft.banner, message: e.target.value },
                    })
                  }
                  placeholder="Internet Archive mirror under maintenance — R2 streams unaffected."
                />
              </div>
              <div className="inline-form">
                <div className="field">
                  <label className="field-label" htmlFor="ban-url">
                    Optional Link URL
                  </label>
                  <input
                    id="ban-url"
                    className="input"
                    value={draft.banner.linkUrl ?? ""}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        banner: {
                          ...draft.banner,
                          linkUrl: e.target.value || null,
                        },
                      })
                    }
                    placeholder="https://taffarus.com/status"
                  />
                </div>
                <div className="field">
                  <label className="field-label" htmlFor="ban-cnt">
                    Countries (Empty = All)
                  </label>
                  <input
                    id="ban-cnt"
                    className="input"
                    value={draft.banner.countries.join(", ")}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        banner: {
                          ...draft.banner,
                          countries: e.target.value
                            .split(",")
                            .map((s) => s.trim().toUpperCase())
                            .filter(Boolean),
                        },
                      })
                    }
                    placeholder="PK, GB, US"
                  />
                </div>
              </div>

              <div className="field" style={{ marginTop: 12 }}>
                <label className="field-label" htmlFor="cfg-sum">
                  Audit Change Summary
                </label>
                <input
                  id="cfg-sum"
                  className="input"
                  value={changeSummary}
                  onChange={(e) => setChangeSummary(e.target.value)}
                  placeholder="Describe why you changed live config..."
                />
              </div>
              <div className="action-row">
                <Button
                  variant="primary"
                  disabled={saving}
                  onClick={() => publishState()}
                >
                  <CheckIcon />
                  <span>{saving ? "Publishing..." : "Publish Live Config"}</span>
                </Button>
              </div>
            </section>
          </div>

          <section className="ops-section">
            <h2 className="ops-section-title">
              Config History & 1-Click Rollback
            </h2>
            <FlatTable
              rows={(data?.versions ?? []).map((v) => ({
                id: String(v.version),
                ...v,
              }))}
              columns={versionColumns}
              emptyText="No remote config snapshots saved yet."
            />
          </section>
        </>
      )}

      {tab === "comms" && draft && runtime && (
        <div className="ops-grid-2">
          <section className="ops-section">
            <h2 className="ops-section-title">Publish Targeted Broadcast</h2>
            <form className="ops-section" onSubmit={publishBroadcast}>
              <div className="field">
                <label className="field-label" htmlFor="brd-title">
                  Notice Heading
                </label>
                <input
                  id="brd-title"
                  className="input"
                  value={brdTitle}
                  onChange={(e) => setBrdTitle(e.target.value)}
                  placeholder="New Tadabbur Audio-Sync Edition Live"
                />
              </div>
              <div className="field">
                <label className="field-label" htmlFor="brd-body">
                  Message Body
                </label>
                <textarea
                  id="brd-body"
                  className="textarea"
                  value={brdBody}
                  onChange={(e) => setBrdBody(e.target.value)}
                  placeholder="Concise message delivered via edge KV without DB load..."
                />
              </div>
              <div className="inline-form">
                <div className="field">
                  <label className="field-label" htmlFor="brd-link">
                    Deep Link (Optional)
                  </label>
                  <input
                    id="brd-link"
                    className="input"
                    value={brdLink}
                    onChange={(e) => setBrdLink(e.target.value)}
                    placeholder="https://taffarus.com/tadabbur"
                  />
                </div>
                <div className="field">
                  <label className="field-label" htmlFor="brd-cnt">
                    Countries (Empty = All)
                  </label>
                  <input
                    id="brd-cnt"
                    className="input"
                    value={brdCountries}
                    onChange={(e) => setBrdCountries(e.target.value)}
                    placeholder="PK, IN, GB"
                  />
                </div>
                <div className="field">
                  <label className="field-label" htmlFor="brd-loc">
                    Locales (Empty = All)
                  </label>
                  <input
                    id="brd-loc"
                    className="input"
                    value={brdLocales}
                    onChange={(e) => setBrdLocales(e.target.value)}
                    placeholder="en, ur, ar"
                  />
                </div>
              </div>
              <div className="perm-row">
                <span>Show as Blocking Modal (Otherwise Inbox Notice)</span>
                <Switch
                  checked={brdBlocking}
                  onChange={setBrdBlocking}
                  label="Modal broadcast"
                />
              </div>
              <div>
                <Button variant="primary" type="submit" disabled={saving}>
                  <MegaphoneIcon />
                  <span>Publish Broadcast</span>
                </Button>
              </div>
            </form>

            <FlatTable
              rows={data?.broadcasts ?? []}
              columns={broadcastColumns}
              emptyText="No active broadcasts."
            />
          </section>

          <section className="ops-section">
            <h2 className="ops-section-title">
              Voluntary Supporter Prompt & Location Alerts
            </h2>
            <div className="perm-row">
              <div>
                <div>Voluntary Supporter Prompt Active</div>
                <div className="bar-row-sub">
                  Privacy-preserving engagement heuristic
                </div>
              </div>
              <Switch
                checked={draft.supporterPrompt.enabled}
                label="Supporter prompt"
                onChange={(enabled) =>
                  setDraft({
                    ...draft,
                    supporterPrompt: { ...draft.supporterPrompt, enabled },
                  })
                }
              />
            </div>

            <div className="inline-form">
              <div className="field">
                <label className="field-label" htmlFor="sp-cd">
                  Cooldown (Hours)
                </label>
                <input
                  id="sp-cd"
                  type="number"
                  className="input tabular"
                  value={draft.supporterPrompt.cooldownHours}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      supporterPrompt: {
                        ...draft.supporterPrompt,
                        cooldownHours: Number(e.target.value),
                      },
                    })
                  }
                />
              </div>
              <div className="field">
                <label className="field-label" htmlFor="sp-ses">
                  Min Sessions
                </label>
                <input
                  id="sp-ses"
                  type="number"
                  className="input tabular"
                  value={draft.supporterPrompt.minSessions}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      supporterPrompt: {
                        ...draft.supporterPrompt,
                        minSessions: Number(e.target.value),
                      },
                    })
                  }
                />
              </div>
              <div className="field">
                <label className="field-label" htmlFor="sp-reg">
                  Regions (Empty = All)
                </label>
                <input
                  id="sp-reg"
                  className="input"
                  value={draft.supporterPrompt.regions.join(", ")}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      supporterPrompt: {
                        ...draft.supporterPrompt,
                        regions: e.target.value
                          .split(",")
                          .map((s) => s.trim().toUpperCase())
                          .filter(Boolean),
                      },
                    })
                  }
                  placeholder="GB, US, CA, AE"
                />
              </div>
            </div>

            <div className="field">
              <label className="field-label" htmlFor="sp-h">
                Prompt Heading
              </label>
              <input
                id="sp-h"
                className="input"
                value={runtime.supporterHeading}
                onChange={(e) =>
                  setRuntime({ ...runtime, supporterHeading: e.target.value })
                }
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="sp-b">
                Prompt Body
              </label>
              <textarea
                id="sp-b"
                className="textarea"
                value={runtime.supporterBody}
                onChange={(e) =>
                  setRuntime({ ...runtime, supporterBody: e.target.value })
                }
              />
            </div>

            <h3 className="ops-section-title" style={{ marginTop: 12 }}>
              Location-Aware Notification Defaults
            </h3>
            <div className="inline-form">
              <div className="field">
                <label className="field-label" htmlFor="rt-calc">
                  Calculation Method
                </label>
                <select
                  id="rt-calc"
                  className="select"
                  value={runtime.calcMethod}
                  onChange={(e) =>
                    setRuntime({ ...runtime, calcMethod: e.target.value })
                  }
                >
                  <option value="karachi">
                    University of Islamic Sciences, Karachi
                  </option>
                  <option value="mwl">Muslim World League</option>
                  <option value="umm_al_qura">Umm al-Qura</option>
                  <option value="isna">ISNA</option>
                  <option value="egypt">Egyptian General Authority</option>
                </select>
              </div>
              <div className="field">
                <label className="field-label" htmlFor="rt-asr">
                  Asr Juristic Rule
                </label>
                <select
                  id="rt-asr"
                  className="select"
                  value={runtime.asrJuristic}
                  onChange={(e) =>
                    setRuntime({ ...runtime, asrJuristic: e.target.value })
                  }
                >
                  <option value="hanafi">Hanafi</option>
                  <option value="standard">
                    Standard (Shafi / Maliki / Hanbali)
                  </option>
                </select>
              </div>
            </div>
            <div className="perm-row">
              <span>Pause Automated Location Alerts Globally</span>
              <Switch
                checked={runtime.locationAlertsPaused}
                label="Pause location alerts"
                onChange={(locationAlertsPaused) =>
                  setRuntime({ ...runtime, locationAlertsPaused })
                }
              />
            </div>

            <div>
              <Button variant="primary" disabled={saving} onClick={saveRuntime}>
                <CheckIcon />
                <span>Save Supporter & Alert Settings</span>
              </Button>
            </div>
          </section>
        </div>
      )}

      {tab === "seo" && draft && runtime && (
        <div className="ops-grid-2">
          <section className="ops-section">
            <h2 className="ops-section-title">
              Anti-AI Scraper Shield & Turnstile
            </h2>
            <div className="perm-row">
              <div>
                <div>Strict Anti-AI Scraper Mode</div>
                <div className="bar-row-sub">
                  Enables behavioral traps & redirect loops on public
                  reading/reference pages
                </div>
              </div>
              <Switch
                checked={draft.security.scraperShieldMode === "strict"}
                label="Strict anti-AI scraper mode"
                onChange={(strict) =>
                  setDraft({
                    ...draft,
                    security: {
                      ...draft.security,
                      scraperShieldMode: strict ? "strict" : "normal",
                    },
                  })
                }
              />
            </div>
            <div className="perm-row">
              <div>
                <div>Strict Cloudflare Turnstile Challenges</div>
                <div className="bar-row-sub">
                  Enforce on signups, uploads, and guest reports
                </div>
              </div>
              <Switch
                checked={draft.security.strictTurnstile}
                label="Strict Turnstile"
                onChange={(strictTurnstile) =>
                  setDraft({
                    ...draft,
                    security: { ...draft.security, strictTurnstile },
                  })
                }
              />
            </div>
            <div className="action-row">
              <Button
                variant="primary"
                disabled={saving}
                onClick={() => publishState()}
              >
                <CheckIcon />
                <span>Apply Defense Mode</span>
              </Button>
              <Button disabled={saving} onClick={rebuildSitemap}>
                <GlobeIcon />
                <span>Rebuild Partitioned XML Sitemap</span>
              </Button>
            </div>
            {runtime.sitemapLastRebuiltAt && (
              <div className="bar-row-sub">
                Last sitemap rebuild:{" "}
                {new Date(runtime.sitemapLastRebuiltAt).toLocaleString()} ·{" "}
                {runtime.sitemapUrlCount.toLocaleString()} URLs
              </div>
            )}

            <h2 className="ops-section-title" style={{ marginTop: 18 }}>
              IndexNow Instant Batch Ping
            </h2>
            <form className="ops-section" onSubmit={submitIndexNow}>
              <div className="field">
                <label className="field-label" htmlFor="inx-urls">
                  URLs to Notify (One per line, max 1,000)
                </label>
                <textarea
                  id="inx-urls"
                  className="textarea"
                  value={indexUrlsText}
                  onChange={(e) => setIndexUrlsText(e.target.value)}
                  placeholder={
                    "https://taffarus.com/tadabbur/quran/67\nhttps://taffarus.com/books/new-edition"
                  }
                />
              </div>
              <div>
                <Button variant="primary" type="submit" disabled={saving}>
                  <PaperPlaneTiltIcon />
                  <span>Ping IndexNow</span>
                </Button>
              </div>
            </form>

            <FlatTable
              rows={data?.indexNowLogs ?? []}
              columns={indexLogColumns}
              emptyText="No IndexNow pings sent yet."
            />
          </section>

          <section className="ops-section">
            <h2 className="ops-section-title">
              Edge 410 Gone / Noindex / Canonical Rules
            </h2>
            <form className="ops-section" onSubmit={addSeoRule}>
              <div className="inline-form">
                <div className="field">
                  <label className="field-label" htmlFor="seo-path">
                    URL Path
                  </label>
                  <input
                    id="seo-path"
                    className="input"
                    value={seoPath}
                    onChange={(e) => setSeoPath(e.target.value)}
                    placeholder="/clips/removed-id"
                  />
                </div>
                <div className="field">
                  <label className="field-label" htmlFor="seo-dir">
                    Edge Directive
                  </label>
                  <select
                    id="seo-dir"
                    className="select"
                    value={seoDirective}
                    onChange={(e) =>
                      setSeoDirective(e.target.value as SeoRuleRow["directive"])
                    }
                  >
                    <option value="410_gone">
                      410 Gone (Deindex immediately)
                    </option>
                    <option value="noindex">X-Robots-Tag: noindex</option>
                    <option value="canonical_override">
                      Canonical Override
                    </option>
                  </select>
                </div>
              </div>
              {seoDirective === "canonical_override" && (
                <div className="field">
                  <label className="field-label" htmlFor="seo-can">
                    Canonical Target URL
                  </label>
                  <input
                    id="seo-can"
                    className="input"
                    value={seoCanonical}
                    onChange={(e) => setSeoCanonical(e.target.value)}
                    placeholder="https://taffarus.com/tadabbur/quran/67"
                  />
                </div>
              )}
              <div className="field">
                <label className="field-label" htmlFor="seo-rsn">
                  Reason (Optional)
                </label>
                <input
                  id="seo-rsn"
                  className="input"
                  value={seoReason}
                  onChange={(e) => setSeoReason(e.target.value)}
                  placeholder="Removed duplicate / takedown"
                />
              </div>
              <div>
                <Button variant="primary" type="submit">
                  <PlusIcon />
                  <span>Add Edge SEO Rule</span>
                </Button>
              </div>
            </form>

            <FlatTable
              rows={data?.seoRules ?? []}
              columns={seoRuleColumns}
              searchPlaceholder="Filter path or directive..."
              searchFilter={(r, q) =>
                r.path_pattern.toLowerCase().includes(q) ||
                r.directive.includes(q)
              }
              emptyText="No edge SEO overrides active."
            />
          </section>
        </div>
      )}
    </>
  );
}
