import {
  ArrowClockwiseIcon,
  ArrowDownIcon,
  ArrowUpIcon,
  CheckIcon,
  PlusIcon,
  PushPinIcon,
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
import { SlideOver } from "../components/SlideOver";
import { opsRequest } from "../lib/opsClient";

type TabKey = "shelves" | "clips" | "search";

interface ShelfRow {
  id: string;
  slug: string;
  title: string;
  subtitle: string | null;
  shelf_type:
    | "pinned_items"
    | "collection"
    | "seasonal"
    | "category_auto"
    | "verified_creators";
  item_ids_json: string;
  locales_json: string;
  countries_json: string;
  sort_order: number;
  starts_at: number | null;
  ends_at: number | null;
  is_active: number;
  updated_at: number;
}

interface ClipsWeights {
  completionWeight: number;
  recencyWeight: number;
  verifiedBoost: number;
  languageMatchWeight: number;
  diversityDecay: number;
  maxConsecutiveSameCreator: number;
}

interface ClipOverrideRow {
  id: string;
  clip_id: string;
  title_note: string;
  mode: "pin" | "boost" | "suppress";
  boost_multiplier: number;
  pin_position: number | null;
  expires_at: number | null;
  updated_by: string;
}

interface SearchOverrideRow {
  id: string;
  query_normalized: string;
  locale: string;
  action: "pin_top" | "suppress";
  target_type: string;
  target_id: string;
  position: number;
}

interface SynonymRow {
  id: string;
  canonical_term: string;
  variants_json: string;
  locale: string;
}

interface DiscoveryResponse {
  shelves: ShelfRow[];
  clipsWeights: ClipsWeights;
  clipsOverrides: ClipOverrideRow[];
  searchOverrides: SearchOverrideRow[];
  synonyms: SynonymRow[];
  stats: {
    totalShelves: number;
    liveShelvesNow: number;
    clipsSteered: number;
    searchRules: number;
    synonymGroups: number;
  };
}

function parseList(raw: string): string[] {
  try {
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function toDatetimeLocal(ms: number | null): string {
  if (!ms) return "";
  return new Date(ms).toISOString().slice(0, 16);
}

function fromUtcDatetimeLocal(val: string): number | null {
  if (!val) return null;
  const parsed = Date.parse(val.endsWith("Z") ? val : `${val}:00Z`);
  return Number.isFinite(parsed) ? parsed : null;
}

export function DiscoveryPage() {
  const [tab, setTab] = useState<TabKey>("shelves");
  const [data, setData] = useState<DiscoveryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [shelfOpen, setShelfOpen] = useState(false);
  const [editShelfId, setEditShelfId] = useState<string | undefined>(undefined);
  const [shTitle, setShTitle] = useState("");
  const [shSubtitle, setShSubtitle] = useState("");
  const [shType, setShType] = useState<ShelfRow["shelf_type"]>("pinned_items");
  const [shItemsCsv, setShItemsCsv] = useState("");
  const [shLocalesCsv, setShLocalesCsv] = useState("");
  const [shCountriesCsv, setShCountriesCsv] = useState("");
  const [shStarts, setShStarts] = useState("");
  const [shEnds, setShEnds] = useState("");
  const [shActive, setShActive] = useState(true);

  const [weights, setWeights] = useState<ClipsWeights>({
    completionWeight: 0.4,
    recencyWeight: 0.25,
    verifiedBoost: 0.2,
    languageMatchWeight: 0.15,
    diversityDecay: 0.3,
    maxConsecutiveSameCreator: 2,
  });
  const [ovClipId, setOvClipId] = useState("");
  const [ovNote, setOvNote] = useState("");
  const [ovMode, setOvMode] = useState<"pin" | "boost" | "suppress">("pin");
  const [ovValue, setOvValue] = useState("1");
  const [ovDuration, setOvDuration] = useState("168");

  const [srQuery, setSrQuery] = useState("");
  const [srAction, setSrAction] = useState<"pin_top" | "suppress">("pin_top");
  const [srTargetType, setSrTargetType] = useState("audio");
  const [srTargetId, setSrTargetId] = useState("");
  const [srPos, setSrPos] = useState("1");

  const [synCanonical, setSynCanonical] = useState("");
  const [synVariantsCsv, setSynVariantsCsv] = useState("");
  const [synLocale, setSynLocale] = useState("all");

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const res = await opsRequest<DiscoveryResponse>("/v1/ops/discovery");
      setData(res);
      setWeights(res.clipsWeights);
    } catch (e) {
      setFeedback(
        e instanceof Error ? e.message : "Failed to load discovery rules."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const openNewShelf = () => {
    setEditShelfId(undefined);
    setShTitle("");
    setShSubtitle("");
    setShType("pinned_items");
    setShItemsCsv("");
    setShLocalesCsv("");
    setShCountriesCsv("");
    setShStarts("");
    setShEnds("");
    setShActive(true);
    setShelfOpen(true);
  };

  const openEditShelf = (s: ShelfRow) => {
    setEditShelfId(s.id);
    setShTitle(s.title);
    setShSubtitle(s.subtitle ?? "");
    setShType(s.shelf_type);
    setShItemsCsv(parseList(s.item_ids_json).join(", "));
    setShLocalesCsv(parseList(s.locales_json).join(", "));
    setShCountriesCsv(parseList(s.countries_json).join(", "));
    setShStarts(toDatetimeLocal(s.starts_at));
    setShEnds(toDatetimeLocal(s.ends_at));
    setShActive(s.is_active === 1);
    setShelfOpen(true);
  };

  const saveShelf = async () => {
    if (!shTitle.trim()) return;
    setSaving(true);
    setFeedback(null);
    try {
      const splitCsv = (s: string) =>
        s
          .split(",")
          .map((x) => x.trim())
          .filter(Boolean);

      await opsRequest("/v1/ops/discovery/shelves", {
        method: "POST",
        body: JSON.stringify({
          id: editShelfId,
          title: shTitle.trim(),
          subtitle: shSubtitle.trim() || null,
          shelfType: shType,
          itemIds: splitCsv(shItemsCsv),
          locales: splitCsv(shLocalesCsv),
          countries: splitCsv(shCountriesCsv),
          sortOrder: editShelfId
            ? data?.shelves.find((x) => x.id === editShelfId)?.sort_order ?? 0
            : data?.shelves.length ?? 0,
          startsAt: fromUtcDatetimeLocal(shStarts),
          endsAt: fromUtcDatetimeLocal(shEnds),
          isActive: shActive,
        }),
      });
      setShelfOpen(false);
      setFeedback(
        `Saved shelf "${shTitle.trim()}" and synced edge discovery manifest.`
      );
      await loadAll();
    } catch (e) {
      setFeedback(e instanceof Error ? e.message : "Failed to save shelf.");
    } finally {
      setSaving(false);
    }
  };

  const moveShelf = async (idx: number, dir: -1 | 1) => {
    if (!data) return;
    const targetIdx = idx + dir;
    if (targetIdx < 0 || targetIdx >= data.shelves.length) return;
    const ordered = [...data.shelves];
    const [moved] = ordered.splice(idx, 1);
    ordered.splice(targetIdx, 0, moved);
    try {
      await opsRequest("/v1/ops/discovery/shelves/reorder", {
        method: "POST",
        body: JSON.stringify({ orderedIds: ordered.map((s) => s.id) }),
      });
      setFeedback("Homepage shelf order updated live.");
      await loadAll();
    } catch (e) {
      setFeedback(e instanceof Error ? e.message : "Failed to reorder shelves.");
    }
  };

  const toggleShelfActive = async (s: ShelfRow, next: boolean) => {
    try {
      await opsRequest("/v1/ops/discovery/shelves", {
        method: "POST",
        body: JSON.stringify({
          id: s.id,
          slug: s.slug,
          title: s.title,
          subtitle: s.subtitle,
          shelfType: s.shelf_type,
          itemIds: parseList(s.item_ids_json),
          locales: parseList(s.locales_json),
          countries: parseList(s.countries_json),
          sortOrder: s.sort_order,
          startsAt: s.starts_at,
          endsAt: s.ends_at,
          isActive: next,
        }),
      });
      setFeedback(`Shelf "${s.title}" is now ${next ? "active" : "paused"}.`);
      await loadAll();
    } catch (e) {
      setFeedback(e instanceof Error ? e.message : "Failed to toggle shelf.");
    }
  };

  const deleteShelf = async (id: string) => {
    try {
      await opsRequest(`/v1/ops/discovery/shelves/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      setFeedback("Shelf removed.");
      await loadAll();
    } catch (e) {
      setFeedback(e instanceof Error ? e.message : "Failed to delete shelf.");
    }
  };

  const saveWeights = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      await opsRequest("/v1/ops/discovery/clips/weights", {
        method: "POST",
        body: JSON.stringify(weights),
      });
      setFeedback("Clips feed ranking weights updated and synced to edge KV.");
      await loadAll();
    } catch (e) {
      setFeedback(
        e instanceof Error ? e.message : "Failed to save Clips weights."
      );
    } finally {
      setSaving(false);
    }
  };

  const addClipOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    const cid = ovClipId.trim();
    if (!cid) return;
    try {
      await opsRequest("/v1/ops/discovery/clips/overrides", {
        method: "POST",
        body: JSON.stringify({
          clipId: cid,
          titleNote: ovNote.trim(),
          mode: ovMode,
          pinPosition: ovMode === "pin" ? Number(ovValue) || 1 : null,
          boostMultiplier: ovMode === "boost" ? Number(ovValue) || 1.5 : 1.5,
          durationHours: ovDuration === "permanent" ? null : Number(ovDuration),
        }),
      });
      setOvClipId("");
      setOvNote("");
      setFeedback(`Applied "${ovMode}" steering rule on Clip ${cid}.`);
      await loadAll();
    } catch (err) {
      setFeedback(
        err instanceof Error ? err.message : "Failed to apply Clip override."
      );
    }
  };

  const removeClipOverride = async (clipId: string) => {
    try {
      await opsRequest(
        `/v1/ops/discovery/clips/overrides/${encodeURIComponent(clipId)}`,
        { method: "DELETE" }
      );
      setFeedback(`Removed feed override for ${clipId}.`);
      await loadAll();
    } catch (err) {
      setFeedback(
        err instanceof Error ? err.message : "Failed to remove override."
      );
    }
  };

  const addSearchRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!srQuery.trim() || !srTargetId.trim()) return;
    try {
      await opsRequest("/v1/ops/discovery/search/overrides", {
        method: "POST",
        body: JSON.stringify({
          query: srQuery.trim(),
          action: srAction,
          targetType: srTargetType,
          targetId: srTargetId.trim(),
          position: Number(srPos) || 1,
        }),
      });
      setSrQuery("");
      setSrTargetId("");
      setFeedback("Search override synced to edge manifest.");
      await loadAll();
    } catch (err) {
      setFeedback(
        err instanceof Error ? err.message : "Failed to add search rule."
      );
    }
  };

  const deleteSearchRule = async (id: string) => {
    try {
      await opsRequest(
        `/v1/ops/discovery/search/overrides/${encodeURIComponent(id)}`,
        { method: "DELETE" }
      );
      setFeedback("Search override deleted.");
      await loadAll();
    } catch (err) {
      setFeedback(
        err instanceof Error ? err.message : "Failed to delete rule."
      );
    }
  };

  const addSynonym = async (e: React.FormEvent) => {
    e.preventDefault();
    const variants = synVariantsCsv
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (!synCanonical.trim() || variants.length === 0) return;
    try {
      await opsRequest("/v1/ops/discovery/search/synonyms", {
        method: "POST",
        body: JSON.stringify({
          canonicalTerm: synCanonical.trim(),
          variants,
          locale: synLocale,
        }),
      });
      setSynCanonical("");
      setSynVariantsCsv("");
      setFeedback("Multilingual synonym group saved and synced.");
      await loadAll();
    } catch (err) {
      setFeedback(
        err instanceof Error ? err.message : "Failed to save synonyms."
      );
    }
  };

  const deleteSynonym = async (id: string) => {
    try {
      await opsRequest(
        `/v1/ops/discovery/search/synonyms/${encodeURIComponent(id)}`,
        { method: "DELETE" }
      );
      setFeedback("Synonym group removed.");
      await loadAll();
    } catch (err) {
      setFeedback(
        err instanceof Error ? err.message : "Failed to remove synonym."
      );
    }
  };

  const shelfColumns: Column<ShelfRow>[] = [
    {
      key: "order",
      header: "Order",
      render: (s) => {
        const idx = (data?.shelves ?? []).findIndex((x) => x.id === s.id);
        return (
          <div style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
            <Button
              variant="ghost"
              disabled={idx <= 0}
              onClick={(e) => {
                e.stopPropagation();
                moveShelf(idx, -1);
              }}
              aria-label="Move up"
            >
              <ArrowUpIcon size={14} />
            </Button>
            <Button
              variant="ghost"
              disabled={!data || idx >= data.shelves.length - 1}
              onClick={(e) => {
                e.stopPropagation();
                moveShelf(idx, 1);
              }}
              aria-label="Move down"
            >
              <ArrowDownIcon size={14} />
            </Button>
          </div>
        );
      },
    },
    {
      key: "title",
      header: "Shelf",
      render: (s) => (
        <div>
          <div>{s.title}</div>
          <div className="bar-row-sub">
            {s.slug} · {parseList(s.item_ids_json).length} item(s)
            {s.starts_at
              ? ` · Scheduled ${new Date(s.starts_at).toLocaleDateString()}`
              : ""}
          </div>
        </div>
      ),
    },
    {
      key: "type",
      header: "Type",
      render: (s) => <Badge variant="muted">{s.shelf_type}</Badge>,
    },
    {
      key: "active",
      header: "Live",
      render: (s) => (
        <div onClick={(e) => e.stopPropagation()}>
          <Switch
            checked={s.is_active === 1}
            label={`Toggle ${s.title}`}
            onChange={(next) => toggleShelfActive(s, next)}
          />
        </div>
      ),
    },
    {
      key: "del",
      header: "",
      align: "right",
      render: (s) => (
        <Button
          variant="ghost"
          onClick={(e) => {
            e.stopPropagation();
            deleteShelf(s.id);
          }}
          aria-label="Delete shelf"
        >
          <TrashIcon />
        </Button>
      ),
    },
  ];

  const clipOverrideColumns: Column<ClipOverrideRow>[] = [
    {
      key: "clip",
      header: "Clip",
      render: (c) => (
        <div>
          <div>{c.clip_id}</div>
          {c.title_note && <div className="bar-row-sub">{c.title_note}</div>}
        </div>
      ),
    },
    {
      key: "mode",
      header: "Steering",
      render: (c) => (
        <Badge variant={c.mode === "suppress" ? "solid" : "muted"}>
          {c.mode === "pin"
            ? `Pin #${c.pin_position ?? 1}`
            : c.mode === "boost"
              ? `Boost ${c.boost_multiplier}x`
              : "Suppressed"}
        </Badge>
      ),
    },
    {
      key: "exp",
      header: "Expires",
      render: (c) =>
        c.expires_at ? new Date(c.expires_at).toLocaleDateString() : "Permanent",
    },
    {
      key: "del",
      header: "",
      align: "right",
      render: (c) => (
        <Button
          variant="ghost"
          onClick={() => removeClipOverride(c.clip_id)}
          aria-label="Remove"
        >
          <TrashIcon />
        </Button>
      ),
    },
  ];

  const searchOverrideColumns: Column<SearchOverrideRow>[] = [
    { key: "q", header: "Query", render: (r) => r.query_normalized },
    {
      key: "action",
      header: "Rule",
      render: (r) => (
        <Badge variant={r.action === "pin_top" ? "solid" : "muted"}>
          {r.action === "pin_top" ? `Pin #${r.position}` : "Suppress"}
        </Badge>
      ),
    },
    {
      key: "target",
      header: "Target",
      render: (r) => `${r.target_type}:${r.target_id}`,
    },
    {
      key: "del",
      header: "",
      align: "right",
      render: (r) => (
        <Button
          variant="ghost"
          onClick={() => deleteSearchRule(r.id)}
          aria-label="Delete rule"
        >
          <TrashIcon />
        </Button>
      ),
    },
  ];

  const synonymColumns: Column<SynonymRow>[] = [
    { key: "canon", header: "Canonical Term", render: (s) => s.canonical_term },
    {
      key: "vars",
      header: "Transliteration Variants",
      render: (s) => parseList(s.variants_json).join(", "),
    },
    {
      key: "loc",
      header: "Locale",
      render: (s) => <Badge variant="muted">{s.locale}</Badge>,
    },
    {
      key: "del",
      header: "",
      align: "right",
      render: (s) => (
        <Button
          variant="ghost"
          onClick={() => deleteSynonym(s.id)}
          aria-label="Delete synonym"
        >
          <TrashIcon />
        </Button>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Discovery, Shelves & Clips Feed"
        subtitle="Live homepage merchandising, seasonal schedules, Clips ranking weights, and multilingual search control."
        actions={
          <>
            <div className="filter-pills">
              {(["shelves", "clips", "search"] as TabKey[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  className="filter-pill"
                  data-active={tab === t}
                  onClick={() => setTab(t)}
                >
                  {t === "shelves"
                    ? "Home Shelves"
                    : t === "clips"
                      ? "Clips Feed"
                      : "Search & Synonyms"}
                </button>
              ))}
            </div>
            {tab === "shelves" && (
              <Button variant="primary" onClick={openNewShelf}>
                <PlusIcon />
                <span>New Shelf</span>
              </Button>
            )}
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
              label: "Live Home Shelves",
              value: `${data.stats.liveShelvesNow} / ${data.stats.totalShelves}`,
            },
            {
              label: "Steered Clips",
              value: data.stats.clipsSteered.toLocaleString(),
            },
            {
              label: "Search Pins / Suppressions",
              value: data.stats.searchRules.toLocaleString(),
            },
            {
              label: "Synonym Groups",
              value: data.stats.synonymGroups.toLocaleString(),
            },
          ]}
        />
      )}

      {tab === "shelves" && (
        <FlatTable
          rows={data?.shelves ?? []}
          columns={shelfColumns}
          onRowClick={openEditShelf}
          emptyText="No homepage shelves configured yet."
        />
      )}

      {tab === "clips" && (
        <div className="ops-grid-2">
          <section className="ops-section">
            <div className="ops-section-head">
              <h2 className="ops-section-title">Clips Algorithm Weights</h2>
              <Button variant="primary" onClick={saveWeights} disabled={saving}>
                <CheckIcon />
                <span>{saving ? "Saving..." : "Publish Weights"}</span>
              </Button>
            </div>

            {(
              [
                ["completionWeight", "Playback Completion Rate"],
                ["recencyWeight", "Freshness / Recency"],
                ["verifiedBoost", "Verified Scholar & Creator Boost"],
                ["languageMatchWeight", "User Locale / Language Match"],
                ["diversityDecay", "Creator Diversity Decay"],
              ] as [keyof ClipsWeights, string][]
            ).map(([key, label]) => (
              <div key={key} className="field">
                <div className="bar-row-meta">
                  <span className="field-label">{label}</span>
                  <span className="tabular">
                    {Math.round(Number(weights[key]) * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  className="mono-range"
                  value={weights[key]}
                  onChange={(e) =>
                    setWeights((prev) => ({
                      ...prev,
                      [key]: Number(e.target.value),
                    }))
                  }
                />
              </div>
            ))}

            <div className="field">
              <label className="field-label" htmlFor="max-consec">
                Max Consecutive Clips from Same Creator
              </label>
              <input
                id="max-consec"
                type="number"
                min={1}
                max={10}
                className="input tabular"
                value={weights.maxConsecutiveSameCreator}
                onChange={(e) =>
                  setWeights((prev) => ({
                    ...prev,
                    maxConsecutiveSameCreator: Number(e.target.value),
                  }))
                }
              />
            </div>
          </section>

          <section className="ops-section">
            <h2 className="ops-section-title">
              Pin, Boost or Suppress Specific Clips
            </h2>
            <form className="inline-form" onSubmit={addClipOverride}>
              <div className="field">
                <label className="field-label" htmlFor="ov-cid">
                  Clip ID
                </label>
                <input
                  id="ov-cid"
                  className="input"
                  value={ovClipId}
                  onChange={(e) => setOvClipId(e.target.value)}
                  placeholder="clip_9021"
                />
              </div>
              <div className="field">
                <label className="field-label" htmlFor="ov-mode">
                  Mode
                </label>
                <select
                  id="ov-mode"
                  className="select"
                  value={ovMode}
                  onChange={(e) =>
                    setOvMode(e.target.value as "pin" | "boost" | "suppress")
                  }
                >
                  <option value="pin">Pin to Top Slot</option>
                  <option value="boost">Boost Multiplier</option>
                  <option value="suppress">Suppress from Feed</option>
                </select>
              </div>
              {ovMode !== "suppress" && (
                <div className="field">
                  <label className="field-label" htmlFor="ov-val">
                    {ovMode === "pin" ? "Slot #" : "Multiplier (1.1–5x)"}
                  </label>
                  <input
                    id="ov-val"
                    type="number"
                    step={ovMode === "boost" ? 0.1 : 1}
                    className="input tabular"
                    value={ovValue}
                    onChange={(e) => setOvValue(e.target.value)}
                  />
                </div>
              )}
              <div className="field">
                <label className="field-label" htmlFor="ov-dur">
                  Duration
                </label>
                <select
                  id="ov-dur"
                  className="select"
                  value={ovDuration}
                  onChange={(e) => setOvDuration(e.target.value)}
                >
                  <option value="24">24 hours</option>
                  <option value="168">7 days</option>
                  <option value="720">30 days</option>
                  <option value="permanent">Permanent</option>
                </select>
              </div>
              <div className="field">
                <label className="field-label" htmlFor="ov-note">
                  Label Note
                </label>
                <input
                  id="ov-note"
                  className="input"
                  value={ovNote}
                  onChange={(e) => setOvNote(e.target.value)}
                  placeholder="Optional reference title"
                />
              </div>
              <Button variant="primary" type="submit">
                <PushPinIcon />
                <span>Apply</span>
              </Button>
            </form>

            <FlatTable
              rows={data?.clipsOverrides ?? []}
              columns={clipOverrideColumns}
              emptyText="No manual Clips steering rules active."
            />
          </section>
        </div>
      )}

      {tab === "search" && (
        <div className="ops-grid-2">
          <section className="ops-section">
            <h2 className="ops-section-title">
              Pin Top Match or Suppress Result
            </h2>
            <form className="inline-form" onSubmit={addSearchRule}>
              <div className="field">
                <label className="field-label" htmlFor="sr-q">
                  Search Query (or *)
                </label>
                <input
                  id="sr-q"
                  className="input"
                  value={srQuery}
                  onChange={(e) => setSrQuery(e.target.value)}
                  placeholder="surah mulk"
                />
              </div>
              <div className="field">
                <label className="field-label" htmlFor="sr-act">
                  Rule
                </label>
                <select
                  id="sr-act"
                  className="select"
                  value={srAction}
                  onChange={(e) =>
                    setSrAction(e.target.value as "pin_top" | "suppress")
                  }
                >
                  <option value="pin_top">Pin to Top</option>
                  <option value="suppress">Suppress</option>
                </select>
              </div>
              <div className="field">
                <label className="field-label" htmlFor="sr-type">
                  Entity Type
                </label>
                <select
                  id="sr-type"
                  className="select"
                  value={srTargetType}
                  onChange={(e) => setSrTargetType(e.target.value)}
                >
                  <option value="quran_ayah">Quran / Surah</option>
                  <option value="audio">Audio</option>
                  <option value="book">Book</option>
                  <option value="hadith">Hadith</option>
                  <option value="clip">Clip</option>
                  <option value="creator">Creator</option>
                </select>
              </div>
              <div className="field">
                <label className="field-label" htmlFor="sr-id">
                  Target ID
                </label>
                <input
                  id="sr-id"
                  className="input"
                  value={srTargetId}
                  onChange={(e) => setSrTargetId(e.target.value)}
                  placeholder="surah:67"
                />
              </div>
              {srAction === "pin_top" && (
                <div className="field">
                  <label className="field-label" htmlFor="sr-pos">
                    Position
                  </label>
                  <input
                    id="sr-pos"
                    type="number"
                    min={1}
                    className="input tabular"
                    value={srPos}
                    onChange={(e) => setSrPos(e.target.value)}
                  />
                </div>
              )}
              <Button variant="primary" type="submit">
                <PlusIcon />
                <span>Add Rule</span>
              </Button>
            </form>

            <FlatTable
              rows={data?.searchOverrides ?? []}
              columns={searchOverrideColumns}
              emptyText="No search pin or suppression rules."
            />
          </section>

          <section className="ops-section">
            <h2 className="ops-section-title">
              Multilingual Transliteration Synonyms
            </h2>
            <form className="inline-form" onSubmit={addSynonym}>
              <div className="field">
                <label className="field-label" htmlFor="syn-c">
                  Canonical Term
                </label>
                <input
                  id="syn-c"
                  className="input"
                  value={synCanonical}
                  onChange={(e) => setSynCanonical(e.target.value)}
                  placeholder="surah mulk"
                />
              </div>
              <div className="field">
                <label className="field-label" htmlFor="syn-v">
                  Variants (Comma Separated)
                </label>
                <input
                  id="syn-v"
                  className="input"
                  value={synVariantsCsv}
                  onChange={(e) => setSynVariantsCsv(e.target.value)}
                  placeholder="al mulk, tabarak, سورہ ملک, الملك"
                />
              </div>
              <div className="field">
                <label className="field-label" htmlFor="syn-l">
                  Locale
                </label>
                <input
                  id="syn-l"
                  className="input"
                  value={synLocale}
                  onChange={(e) => setSynLocale(e.target.value)}
                  placeholder="all, ur, ar, en"
                />
              </div>
              <Button variant="primary" type="submit">
                <PlusIcon />
                <span>Save Synonyms</span>
              </Button>
            </form>

            <FlatTable
              rows={data?.synonyms ?? []}
              columns={synonymColumns}
              emptyText="No synonym groups configured yet."
            />
          </section>
        </div>
      )}

      <SlideOver
        open={shelfOpen}
        title={editShelfId ? "Edit Home Shelf" : "Create Home Shelf"}
        subtitle="Publishes live to Web, Android, and Tauri Desktop without an app update."
        onClose={() => setShelfOpen(false)}
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setShelfOpen(false)}
              disabled={saving}
            >
              Cancel
            </Button>
            <Button variant="primary" onClick={saveShelf} disabled={saving}>
              <CheckIcon />
              <span>{saving ? "Saving..." : "Save & Publish"}</span>
            </Button>
          </>
        }
      >
        <div className="field">
          <label className="field-label" htmlFor="sh-title">
            Shelf Title
          </label>
          <input
            id="sh-title"
            className="input"
            value={shTitle}
            onChange={(e) => setShTitle(e.target.value)}
            placeholder="Ramadan Night Recitations"
          />
        </div>
        <div className="field">
          <label className="field-label" htmlFor="sh-sub">
            Subtitle (Optional)
          </label>
          <input
            id="sh-sub"
            className="input"
            value={shSubtitle}
            onChange={(e) => setShSubtitle(e.target.value)}
            placeholder="Curated verified recitations and Tadabbur"
          />
        </div>
        <div className="field">
          <label className="field-label" htmlFor="sh-type">
            Shelf Type
          </label>
          <select
            id="sh-type"
            className="select"
            value={shType}
            onChange={(e) =>
              setShType(e.target.value as ShelfRow["shelf_type"])
            }
          >
            <option value="pinned_items">Pinned Items</option>
            <option value="seasonal">Seasonal Collection (Scheduled)</option>
            <option value="collection">Curated Collection</option>
            <option value="verified_creators">Verified Scholars & Creators</option>
            <option value="category_auto">Auto Category Shelf</option>
          </select>
        </div>
        <div className="field">
          <label className="field-label" htmlFor="sh-items">
            Ordered Item IDs (Comma Separated)
          </label>
          <textarea
            id="sh-items"
            className="textarea"
            value={shItemsCsv}
            onChange={(e) => setShItemsCsv(e.target.value)}
            placeholder="bayan_98412, book_042, surah:67"
          />
        </div>
        <div className="inline-form">
          <div className="field">
            <label className="field-label" htmlFor="sh-loc">
              Locales (Empty = All)
            </label>
            <input
              id="sh-loc"
              className="input"
              value={shLocalesCsv}
              onChange={(e) => setShLocalesCsv(e.target.value)}
              placeholder="en, ur, ar"
            />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="sh-cnt">
              Countries (Empty = All)
            </label>
            <input
              id="sh-cnt"
              className="input"
              value={shCountriesCsv}
              onChange={(e) => setShCountriesCsv(e.target.value)}
              placeholder="PK, GB, US, AE"
            />
          </div>
        </div>
        <div className="inline-form">
          <div className="field">
            <label className="field-label" htmlFor="sh-start">
              Schedule Start (UTC)
            </label>
            <input
              id="sh-start"
              type="datetime-local"
              className="input"
              value={shStarts}
              onChange={(e) => setShStarts(e.target.value)}
            />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="sh-end">
              Schedule End (UTC)
            </label>
            <input
              id="sh-end"
              type="datetime-local"
              className="input"
              value={shEnds}
              onChange={(e) => setShEnds(e.target.value)}
            />
          </div>
        </div>
        <div className="perm-row">
          <span>Active</span>
          <Switch
            checked={shActive}
            onChange={setShActive}
            label="Shelf active"
          />
        </div>
      </SlideOver>
    </>
  );
}
