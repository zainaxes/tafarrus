import {
  ArrowClockwiseIcon,
  ArrowsLeftRightIcon,
  BroadcastIcon,
  CheckIcon,
  EyeSlashIcon,
  FingerprintIcon,
  PlusIcon,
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
import { ReasonDrawer, type ReasonSubmission } from "../components/ReasonDrawer";
import { SlideOver } from "../components/SlideOver";
import { opsRequest } from "../lib/opsClient";

type TabKey = "catalog" | "radio" | "hashes";
type TypeFilter = "all" | "audio" | "clip" | "video" | "book";

interface ContentItem {
  id: string;
  entity_type: "audio" | "video" | "clip" | "book";
  title: string;
  creator_id: string;
  creator_email: string | null;
  storage_provider: "r2" | "ia";
  primary_url: string;
  mirror_url: string | null;
  active_url: string;
  r2_object_key: string | null;
  file_sha256: string | null;
  visibility: "public" | "unlisted" | "hidden" | "hard_deleted";
  metadata_locked: number;
  offline_allowed: number;
  car_mode_allowed: number;
  hide_from_discovery: number;
  updated_at: number;
}

interface ContentListResponse {
  items: ContentItem[];
  stats: {
    total: number;
    publicCount: number;
    hiddenCount: number;
    offlineDisabled: number;
    liveRadioActive: number;
    bannedHashes: number;
  };
}

interface RadioChannel {
  id: string;
  slug: string;
  name: string;
  stream_url: string;
  backup_stream_url: string | null;
  playlist_id: string | null;
  now_playing_label: string | null;
  is_live: number;
  sort_order: number;
  updated_at: number;
}

interface HashRow {
  id: string;
  sha256: string;
  media_type: string;
  reason: string;
  added_by: string;
  created_at: number;
}

export function ContentPage() {
  const [tab, setTab] = useState<TabKey>("catalog");
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("all");
  const [data, setData] = useState<ContentListResponse | null>(null);
  const [channels, setChannels] = useState<RadioChannel[]>([]);
  const [hashes, setHashes] = useState<HashRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [selected, setSelected] = useState<ContentItem | null>(null);
  const [mirrorDraft, setMirrorDraft] = useState("");
  const [banHashOnDelete, setBanHashOnDelete] = useState(true);
  const [drawerAction, setDrawerAction] = useState<
    "hide" | "restore" | "hard_delete" | null
  >(null);
  const [submitting, setSubmitting] = useState(false);

  const [radId, setRadId] = useState<string | undefined>(undefined);
  const [radName, setRadName] = useState("");
  const [radStream, setRadStream] = useState("");
  const [radBackup, setRadBackup] = useState("");
  const [radPlaylist, setRadPlaylist] = useState("");
  const [radLabel, setRadLabel] = useState("");

  const [newHash, setNewHash] = useState("");
  const [newHashType, setNewHashType] = useState("audio");
  const [newHashReason, setNewHashReason] = useState("");

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [cRes, rRes, hRes] = await Promise.all([
        opsRequest<ContentListResponse>(`/v1/ops/content?type=${typeFilter}`),
        opsRequest<{ channels: RadioChannel[] }>("/v1/ops/content/radio"),
        opsRequest<{ hashes: HashRow[] }>("/v1/ops/content/hashes"),
      ]);
      setData(cRes);
      setChannels(rRes.channels);
      setHashes(hRes.hashes);
      setSelected((prev) =>
        prev ? cRes.items.find((i) => i.id === prev.id) ?? null : null
      );
    } catch (e) {
      setFeedback(
        e instanceof Error ? e.message : "Failed to load content catalog."
      );
    } finally {
      setLoading(false);
    }
  }, [typeFilter]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const runQuickToggle = async (
    item: ContentItem,
    action:
      | "toggle_offline"
      | "toggle_car_mode"
      | "toggle_metadata_lock"
      | "toggle_discovery",
    value: boolean
  ) => {
    setFeedback(null);
    try {
      await opsRequest(`/v1/ops/content/${encodeURIComponent(item.id)}/action`, {
        method: "POST",
        body: JSON.stringify({ action, value }),
      });
      setFeedback(`Updated ${action} on "${item.title}" and synced to edge KV.`);
      await loadAll();
    } catch (e) {
      setFeedback(e instanceof Error ? e.message : "Toggle failed.");
    }
  };

  const handleFlipMirror = async () => {
    if (!selected) return;
    setFeedback(null);
    try {
      const res = await opsRequest<{ ok: boolean; storageProvider: string }>(
        `/v1/ops/content/${encodeURIComponent(selected.id)}/action`,
        {
          method: "POST",
          body: JSON.stringify({
            action: "switch_mirror",
            mirrorUrl: mirrorDraft.trim() || undefined,
          }),
        }
      );
      setFeedback(
        `Switched "${selected.title}" active playback to ${res.storageProvider.toUpperCase()} and purged old cache.`
      );
      await loadAll();
    } catch (e) {
      setFeedback(e instanceof Error ? e.message : "Mirror switch failed.");
    }
  };

  const confirmDrawerAction = async (submission: ReasonSubmission) => {
    if (!selected || !drawerAction) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await opsRequest<{ ok: boolean; actionId?: string }>(
        `/v1/ops/content/${encodeURIComponent(selected.id)}/action`,
        {
          method: "POST",
          body: JSON.stringify({
            action: drawerAction,
            banFileHash: drawerAction === "hard_delete" ? banHashOnDelete : false,
            reasonCode: submission.reasonCode,
            publicReason: submission.publicReason,
            internalNote: submission.internalNote,
          }),
        }
      );
      setDrawerAction(null);
      setFeedback(
        res.actionId
          ? `Action ${drawerAction} applied (${res.actionId}). CDN purged and creator notified in-app & via email.`
          : `Content "${selected.title}" restored.`
      );
      await loadAll();
    } finally {
      setSubmitting(false);
    }
  };

  const saveRadio = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!radName.trim() || !radStream.trim()) return;
    try {
      await opsRequest("/v1/ops/content/radio", {
        method: "POST",
        body: JSON.stringify({
          id: radId,
          name: radName.trim(),
          streamUrl: radStream.trim(),
          backupStreamUrl: radBackup.trim() || null,
          playlistId: radPlaylist.trim() || null,
          nowPlayingLabel: radLabel.trim() || null,
          isLive: true,
        }),
      });
      setRadId(undefined);
      setRadName("");
      setRadStream("");
      setRadBackup("");
      setRadPlaylist("");
      setRadLabel("");
      setFeedback("Live Radio channel saved and synced to edge KV.");
      await loadAll();
    } catch (err) {
      setFeedback(
        err instanceof Error ? err.message : "Failed to save radio channel."
      );
    }
  };

  const toggleRadioLive = async (ch: RadioChannel, next: boolean) => {
    try {
      await opsRequest("/v1/ops/content/radio", {
        method: "POST",
        body: JSON.stringify({
          id: ch.id,
          slug: ch.slug,
          name: ch.name,
          streamUrl: ch.stream_url,
          backupStreamUrl: ch.backup_stream_url,
          playlistId: ch.playlist_id,
          nowPlayingLabel: ch.now_playing_label,
          isLive: next,
          sortOrder: ch.sort_order,
        }),
      });
      setFeedback(`${ch.name} is now ${next ? "LIVE" : "OFFLINE"}.`);
      await loadAll();
    } catch (err) {
      setFeedback(
        err instanceof Error ? err.message : "Failed to update station."
      );
    }
  };

  const deleteRadio = async (id: string) => {
    try {
      await opsRequest(`/v1/ops/content/radio/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      setFeedback("Live Radio channel removed.");
      await loadAll();
    } catch (err) {
      setFeedback(
        err instanceof Error ? err.message : "Failed to delete station."
      );
    }
  };

  const addHash = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newHash.trim()) return;
    try {
      await opsRequest("/v1/ops/content/hashes", {
        method: "POST",
        body: JSON.stringify({
          sha256: newHash.trim(),
          mediaType: newHashType,
          reason: newHashReason.trim() || "Banned abusive media",
        }),
      });
      setNewHash("");
      setNewHashReason("");
      setFeedback("SHA-256 hash added to vault and synced to edge KV.");
      await loadAll();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Failed to add hash.");
    }
  };

  const deleteHash = async (sha: string) => {
    try {
      await opsRequest(`/v1/ops/content/hashes/${encodeURIComponent(sha)}`, {
        method: "DELETE",
      });
      setFeedback("Hash removed from vault.");
      await loadAll();
    } catch (err) {
      setFeedback(
        err instanceof Error ? err.message : "Failed to remove hash."
      );
    }
  };

  const contentColumns: Column<ContentItem>[] = [
    {
      key: "title",
      header: "Item",
      sortValue: (i) => i.title,
      render: (i) => (
        <div>
          <div>{i.title}</div>
          <div className="bar-row-sub">
            {i.id} · {i.creator_email || i.creator_id}
          </div>
        </div>
      ),
    },
    {
      key: "type",
      header: "Type",
      render: (i) => <Badge variant="muted">{i.entity_type}</Badge>,
    },
    {
      key: "storage",
      header: "Active Origin",
      render: (i) => (
        <Badge variant="muted">{i.storage_provider.toUpperCase()}</Badge>
      ),
    },
    {
      key: "visibility",
      header: "Visibility",
      render: (i) => (
        <Badge variant={i.visibility === "public" ? "plain" : "solid"}>
          {i.visibility}
        </Badge>
      ),
    },
    {
      key: "flags",
      header: "Controls",
      align: "right",
      render: (i) => (
        <span className="bar-row-sub">
          {i.offline_allowed === 0 ? "No Offline · " : ""}
          {i.car_mode_allowed === 0 ? "No Car · " : ""}
          {i.metadata_locked === 1 ? "Locked · " : ""}
          {i.hide_from_discovery === 1 ? "Unlisted Feed" : "Standard"}
        </span>
      ),
    },
  ];

  const radioColumns: Column<RadioChannel>[] = [
    {
      key: "name",
      header: "Station",
      render: (c) => (
        <div>
          <div>{c.name}</div>
          <div className="bar-row-sub">{c.stream_url}</div>
        </div>
      ),
    },
    {
      key: "now",
      header: "Playlist / Label",
      render: (c) => c.now_playing_label || c.playlist_id || "—",
    },
    {
      key: "live",
      header: "Status",
      render: (c) => (
        <Switch
          checked={c.is_live === 1}
          label={`Toggle ${c.name}`}
          onChange={(next) => toggleRadioLive(c, next)}
        />
      ),
    },
    {
      key: "actions",
      header: "",
      align: "right",
      render: (c) => (
        <div className="action-row" style={{ justifyContent: "flex-end" }}>
          <Button
            variant="ghost"
            onClick={() => {
              setRadId(c.id);
              setRadName(c.name);
              setRadStream(c.stream_url);
              setRadBackup(c.backup_stream_url ?? "");
              setRadPlaylist(c.playlist_id ?? "");
              setRadLabel(c.now_playing_label ?? "");
            }}
          >
            Edit
          </Button>
          <Button
            variant="ghost"
            onClick={() => deleteRadio(c.id)}
            aria-label="Delete station"
          >
            <TrashIcon />
          </Button>
        </div>
      ),
    },
  ];

  const hashColumns: Column<HashRow>[] = [
    {
      key: "sha",
      header: "SHA-256 Fingerprint",
      render: (h) => (
        <span className="tabular">
          {h.sha256.slice(0, 24)}…{h.sha256.slice(-8)}
        </span>
      ),
    },
    {
      key: "type",
      header: "Type",
      render: (h) => <Badge variant="muted">{h.media_type}</Badge>,
    },
    { key: "reason", header: "Reason", render: (h) => h.reason },
    { key: "by", header: "Added By", render: (h) => h.added_by },
    {
      key: "del",
      header: "",
      align: "right",
      render: (h) => (
        <Button
          variant="ghost"
          onClick={() => deleteHash(h.sha256)}
          aria-label="Remove hash"
        >
          <TrashIcon />
        </Button>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Content Catalog & Live Radio"
        subtitle="Instant takedowns, CDN cache purge, IA/R2 mirror switching, offline controls, Live Radio, and banned hashes."
        actions={
          <>
            <div className="filter-pills">
              {(["catalog", "radio", "hashes"] as TabKey[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  className="filter-pill"
                  data-active={tab === t}
                  onClick={() => setTab(t)}
                >
                  {t === "catalog"
                    ? "Media Catalog"
                    : t === "radio"
                      ? "Live Radio"
                      : "Banned Hash Vault"}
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
            { label: "Indexed Items", value: data.stats.total.toLocaleString() },
            {
              label: "Public Live",
              value: data.stats.publicCount.toLocaleString(),
            },
            {
              label: "Hidden / Soft-Deleted",
              value: data.stats.hiddenCount.toLocaleString(),
            },
            {
              label: "Live Radio On Air",
              value: data.stats.liveRadioActive.toLocaleString(),
            },
            {
              label: "Banned File Hashes",
              value: data.stats.bannedHashes.toLocaleString(),
            },
          ]}
        />
      )}

      {tab === "catalog" && (
        <FlatTable
          rows={data?.items ?? []}
          columns={contentColumns}
          searchPlaceholder="Search title, ID, creator, or SHA-256..."
          searchFilter={(i, q) =>
            i.title.toLowerCase().includes(q) ||
            i.id.toLowerCase().includes(q) ||
            i.creator_id.toLowerCase().includes(q) ||
            (i.creator_email ?? "").toLowerCase().includes(q) ||
            (i.file_sha256 ?? "").includes(q)
          }
          filters={[
            { key: "all", label: "All" },
            { key: "audio", label: "Audio" },
            { key: "clip", label: "Clips" },
            { key: "video", label: "Video" },
            { key: "book", label: "Books" },
          ]}
          activeFilter={typeFilter}
          onFilterChange={(k) => setTypeFilter(k as TypeFilter)}
          onRowClick={(i) => {
            setSelected(i);
            setMirrorDraft(i.mirror_url ?? "");
          }}
          emptyText="No media items indexed yet."
        />
      )}

      {tab === "radio" && (
        <section className="ops-section">
          <form className="inline-form" onSubmit={saveRadio}>
            <div className="field">
              <label className="field-label" htmlFor="rad-name">
                Station Name
              </label>
              <input
                id="rad-name"
                className="input"
                value={radName}
                onChange={(e) => setRadName(e.target.value)}
                placeholder="Taffarus Quran 24/7"
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="rad-stream">
                Primary Stream URL
              </label>
              <input
                id="rad-stream"
                className="input"
                value={radStream}
                onChange={(e) => setRadStream(e.target.value)}
                placeholder="https://stream.taffarus.com/quran.m3u8"
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="rad-backup">
                Backup Stream URL
              </label>
              <input
                id="rad-backup"
                className="input"
                value={radBackup}
                onChange={(e) => setRadBackup(e.target.value)}
                placeholder="Optional fallback stream"
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="rad-label">
                Now Playing / Playlist
              </label>
              <input
                id="rad-label"
                className="input"
                value={radLabel}
                onChange={(e) => setRadLabel(e.target.value)}
                placeholder="Surah Recitations"
              />
            </div>
            <Button variant="primary" type="submit">
              <BroadcastIcon />
              <span>{radId ? "Update Station" : "Save Station"}</span>
            </Button>
          </form>

          <FlatTable
            rows={channels}
            columns={radioColumns}
            emptyText="No Live Radio stations configured yet."
          />
        </section>
      )}

      {tab === "hashes" && (
        <section className="ops-section">
          <form className="inline-form" onSubmit={addHash}>
            <div className="field">
              <label className="field-label" htmlFor="hash-val">
                SHA-256 Hash
              </label>
              <input
                id="hash-val"
                className="input"
                value={newHash}
                onChange={(e) => setNewHash(e.target.value)}
                placeholder="64-character hex SHA-256"
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="hash-type">
                Media Type
              </label>
              <select
                id="hash-type"
                className="select"
                value={newHashType}
                onChange={(e) => setNewHashType(e.target.value)}
              >
                <option value="audio">Audio</option>
                <option value="video">Video</option>
                <option value="image">Image</option>
                <option value="pdf">Book / PDF</option>
              </select>
            </div>
            <div className="field">
              <label className="field-label" htmlFor="hash-reason">
                Reason
              </label>
              <input
                id="hash-reason"
                className="input"
                value={newHashReason}
                onChange={(e) => setNewHashReason(e.target.value)}
                placeholder="Confirmed offensive / copyright file"
              />
            </div>
            <Button variant="primary" type="submit">
              <PlusIcon />
              <span>Ban Hash</span>
            </Button>
          </form>

          <FlatTable
            rows={hashes}
            columns={hashColumns}
            searchPlaceholder="Filter SHA-256 or reason..."
            searchFilter={(h, q) =>
              h.sha256.includes(q) || h.reason.toLowerCase().includes(q)
            }
            emptyText="No banned file hashes in vault."
          />
        </section>
      )}

      <SlideOver
        open={Boolean(selected)}
        title={selected?.title ?? ""}
        subtitle={
          selected
            ? `${selected.entity_type} · ${selected.id} · ${selected.visibility}`
            : ""
        }
        onClose={() => setSelected(null)}
      >
        {selected && (
          <>
            <section className="ops-section">
              <h3 className="ops-section-title">Storage Origin & Mirror</h3>
              <div className="kv-list">
                <div className="kv-row">
                  <span className="bar-row-sub">Active Origin</span>
                  <Badge variant="solid">
                    {selected.storage_provider.toUpperCase()}
                  </Badge>
                </div>
                <div
                  className="bar-row-sub"
                  style={{ wordBreak: "break-all" }}
                >
                  Active URL: {selected.active_url}
                </div>
              </div>
              <div className="field">
                <label className="field-label" htmlFor="mirror-url">
                  Backup Mirror URL (R2 or Internet Archive)
                </label>
                <input
                  id="mirror-url"
                  className="input"
                  value={mirrorDraft}
                  onChange={(e) => setMirrorDraft(e.target.value)}
                  placeholder="https://cdn.taffarus.com/... or https://archive.org/download/..."
                />
              </div>
              <Button onClick={handleFlipMirror}>
                <ArrowsLeftRightIcon />
                <span>Flip Active Origin (IA ↔ R2)</span>
              </Button>
            </section>

            <section className="ops-section">
              <h3 className="ops-section-title">Instant Item Switches</h3>
              <div className="kv-list">
                <div className="perm-row">
                  <div>
                    <div>Offline Downloads</div>
                    <div className="bar-row-sub">
                      Allow listeners/readers to save locally
                    </div>
                  </div>
                  <Switch
                    checked={selected.offline_allowed === 1}
                    label="Offline downloads"
                    onChange={(v) =>
                      runQuickToggle(selected, "toggle_offline", v)
                    }
                  />
                </div>
                <div className="perm-row">
                  <div>
                    <div>Car Mode Caching</div>
                    <div className="bar-row-sub">
                      Include in Car Mode playback queues
                    </div>
                  </div>
                  <Switch
                    checked={selected.car_mode_allowed === 1}
                    label="Car mode caching"
                    onChange={(v) =>
                      runQuickToggle(selected, "toggle_car_mode", v)
                    }
                  />
                </div>
                <div className="perm-row">
                  <div>
                    <div>Lock Title & Metadata</div>
                    <div className="bar-row-sub">
                      Prevent creator from renaming or re-tagging
                    </div>
                  </div>
                  <Switch
                    checked={selected.metadata_locked === 1}
                    label="Lock metadata"
                    onChange={(v) =>
                      runQuickToggle(selected, "toggle_metadata_lock", v)
                    }
                  />
                </div>
                <div className="perm-row">
                  <div>
                    <div>Hide from Clips & Search Discovery</div>
                    <div className="bar-row-sub">
                      Soft-demote without deleting the item
                    </div>
                  </div>
                  <Switch
                    checked={selected.hide_from_discovery === 1}
                    label="Hide from discovery"
                    onChange={(v) =>
                      runQuickToggle(selected, "toggle_discovery", v)
                    }
                  />
                </div>
              </div>
            </section>

            <section className="ops-section">
              <h3 className="ops-section-title">Takedown & Removal</h3>
              {selected.file_sha256 && (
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
                    checked={banHashOnDelete}
                    onChange={(e) => setBanHashOnDelete(e.target.checked)}
                  />
                  <span>
                    Also ban SHA-256 hash on Hard Delete (blocks re-uploads
                    forever)
                  </span>
                </label>
              )}

              <div className="action-row">
                {selected.visibility !== "hidden" &&
                  selected.visibility !== "hard_deleted" && (
                    <Button onClick={() => setDrawerAction("hide")}>
                      <EyeSlashIcon />
                      <span>Hide / Unpublish (30d Appeal)</span>
                    </Button>
                  )}
                {selected.visibility === "hidden" && (
                  <Button
                    variant="primary"
                    onClick={() => setDrawerAction("restore")}
                  >
                    <CheckIcon />
                    <span>Restore Public</span>
                  </Button>
                )}
                {selected.visibility !== "hard_deleted" && (
                  <Button
                    variant="primary"
                    onClick={() => setDrawerAction("hard_delete")}
                  >
                    <FingerprintIcon />
                    <span>Hard Delete + Purge CDN</span>
                  </Button>
                )}
              </div>
            </section>
          </>
        )}
      </SlideOver>

      <ReasonDrawer
        open={Boolean(drawerAction)}
        actionTitle={
          drawerAction === "hide"
            ? "Hide & Unpublish Content"
            : drawerAction === "restore"
              ? "Restore Content to Public"
              : "Hard Delete Content & Purge CDN"
        }
        targetSummary={selected ? `${selected.title} (${selected.id})` : ""}
        submitting={submitting}
        onClose={() => setDrawerAction(null)}
        onConfirm={confirmDrawerAction}
      />
    </>
  );
}
