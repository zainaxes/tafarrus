import {
  ArrowClockwiseIcon,
  ArrowsLeftRightIcon,
  ArrowSquareOutIcon,
  FloppyDiskIcon,
  PlusIcon,
  TrashIcon,
  UploadSimpleIcon,
} from "@phosphor-icons/react";
import { useCallback, useEffect, useState } from "react";
import { FlatTable, type Column } from "../components/FlatTable";
import { Badge, Button, MetricStrip, PageHeader, Switch } from "../components/Primitives";
import { SlideOver } from "../components/SlideOver";
import { API_BASE, opsRequest } from "../lib/opsClient";

interface IaItemRow {
  id: string;
  identifier: string;
  title: string;
  mediatype: string;
  collection: string;
  creator: string;
  language: string;
  description: string;
  files_count: number;
  total_size_bytes: number;
  task_status: "live" | "queued" | "deriving" | "error" | "unknown";
  public_url: string;
  last_synced_at: number;
}

interface IaFileRow {
  id: string;
  object_key: string;
  content_type: string;
  size_bytes: number;
  mirror_status: string;
  downloadUrl: string;
}

interface IaListResponse {
  items: IaItemRow[];
  rateLimit: { ok: boolean; overLimit: boolean; detail: string };
  stats: {
    indexedItems: number;
    indexedFiles: number;
    totalBytes: number;
    queuedItems: number;
    mirroredFiles: number;
  };
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${bytes} B`;
}

export function StorageIaPage() {
  const [data, setData] = useState<IaListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [syncOpen, setSyncOpen] = useState(false);
  const [syncIdentifier, setSyncIdentifier] = useState("");
  const [syncEmail, setSyncEmail] = useState("");
  const [syncQuery, setSyncQuery] = useState("");
  const [syncing, setSyncing] = useState(false);

  const [uploadOpen, setUploadOpen] = useState(false);
  const [upFile, setUpFile] = useState<File | null>(null);
  const [upId, setUpId] = useState("");
  const [upFilename, setUpFilename] = useState("");
  const [upTitle, setUpTitle] = useState("");
  const [upMediaType, setUpMediaType] = useState("audio");
  const [upCollection, setUpCollection] = useState("opensource_audio");
  const [upSkipDerive, setUpSkipDerive] = useState(true);
  const [uploading, setUploading] = useState(false);

  const [selected, setSelected] = useState<IaItemRow | null>(null);
  const [itemFiles, setItemFiles] = useState<IaFileRow[]>([]);
  const [metaTitle, setMetaTitle] = useState("");
  const [metaCreator, setMetaCreator] = useState("");
  const [metaLang, setMetaLang] = useState("");
  const [metaCollection, setMetaCollection] = useState("");
  const [metaDesc, setMetaDesc] = useState("");
  const [promoteContentId, setPromoteContentId] = useState("");
  const [promoteFlipUrl, setPromoteFlipUrl] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await opsRequest<IaListResponse>("/v1/ops/storage/ia");
      setData(res);
    } catch (e) {
      setFeedback(
        e instanceof Error ? e.message : "Failed to load Internet Archive index."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const openItem = async (item: IaItemRow) => {
    setSelected(item);
    setItemFiles([]);
    setMetaTitle(item.title);
    setMetaCreator(item.creator);
    setMetaLang(item.language);
    setMetaCollection(item.collection);
    setMetaDesc(item.description);
    setPromoteContentId("");

    try {
      const res = await opsRequest<{ item: IaItemRow; files: IaFileRow[] }>(
        `/v1/ops/storage/ia/items/${encodeURIComponent(item.identifier)}`
      );
      setSelected({ ...res.item, id: res.item.identifier });
      setItemFiles(res.files);
    } catch (e) {
      setFeedback(
        e instanceof Error ? e.message : "Failed to fetch live IA metadata."
      );
    }
  };

  const handleSync = async () => {
    setSyncing(true);
    setFeedback(null);
    try {
      const res = await opsRequest<{
        found: number;
        synced: number;
        remainingNote: string | null;
      }>("/v1/ops/storage/ia/sync", {
        method: "POST",
        body: JSON.stringify({
          identifier: syncIdentifier.trim() || undefined,
          uploaderEmail: syncEmail.trim() || undefined,
          query: syncQuery.trim() || undefined,
        }),
      });
      setSyncOpen(false);
      setSyncIdentifier("");
      setSyncQuery("");
      setFeedback(
        `Synced ${res.synced} of ${res.found} IA item(s). ${res.remainingNote ?? ""}`
      );
      await load();
    } catch (e) {
      setFeedback(e instanceof Error ? e.message : "IA library sync failed.");
    } finally {
      setSyncing(false);
    }
  };

  const handleUploadIa = async () => {
    if (!upFile || !upId.trim()) return;
    setUploading(true);
    setFeedback(null);
    try {
      const form = new FormData();
      form.append("file", upFile);
      form.append("identifier", upId.trim().toLowerCase());
      if (upFilename.trim()) form.append("filename", upFilename.trim());
      form.append("title", upTitle.trim() || upId.trim());
      form.append("mediatype", upMediaType);
      form.append("collection", upCollection.trim() || "opensource_audio");
      form.append("skipDerive", String(upSkipDerive));

      const res = await fetch(`${API_BASE}/v1/ops/storage/ia/upload`, {
        method: "POST",
        credentials: "include",
        body: form,
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        identifier?: string;
      };
      if (!res.ok) {
        throw new Error(json.error || `IA upload failed (HTTP ${res.status})`);
      }

      setUploadOpen(false);
      setUpFile(null);
      setUpId("");
      setUpFilename("");
      setUpTitle("");
      setFeedback(
        `Uploaded public file to IA item "${json.identifier}". Status is queued (IA typically takes minutes to hours to catalog).`
      );
      await load();
    } catch (e) {
      setFeedback(e instanceof Error ? e.message : "IA upload failed.");
    } finally {
      setUploading(false);
    }
  };

  const handleSaveMetadata = async () => {
    if (!selected) return;
    try {
      await opsRequest(
        `/v1/ops/storage/ia/items/${encodeURIComponent(selected.identifier)}/metadata`,
        {
          method: "POST",
          body: JSON.stringify({
            title: metaTitle,
            creator: metaCreator,
            language: metaLang,
            collection: metaCollection,
            description: metaDesc,
          }),
        }
      );
      setFeedback(`Patched Internet Archive metadata for ${selected.identifier}.`);
      await openItem(selected);
    } catch (e) {
      setFeedback(
        e instanceof Error ? e.message : "Failed to patch IA metadata."
      );
    }
  };

  const handlePromoteToR2 = async (file: IaFileRow) => {
    if (!selected) return;
    try {
      const targetKey = `${selected.mediatype === "texts" ? "books" : "audio"}/${selected.identifier}/${file.object_key}`;
      const res = await opsRequest<{ jobId: string }>("/v1/ops/storage/mirror", {
        method: "POST",
        body: JSON.stringify({
          direction: "ia_to_r2",
          sourceBucketOrId: selected.identifier,
          sourceKey: file.object_key,
          targetKey,
          contentItemId: promoteContentId.trim() || null,
          flipActiveUrl: promoteFlipUrl,
        }),
      });
      setFeedback(
        `Started IA to R2 promote workflow (${res.jobId}) targeting ${targetKey}.`
      );
    } catch (e) {
      setFeedback(
        e instanceof Error ? e.message : "Failed to start promote workflow."
      );
    }
  };

  const handleDeleteFile = async (file: IaFileRow) => {
    if (!selected) return;
    try {
      await opsRequest(
        `/v1/ops/storage/ia/items/${encodeURIComponent(selected.identifier)}/file?name=${encodeURIComponent(file.object_key)}`,
        { method: "DELETE" }
      );
      setFeedback(
        `Deleted "${file.object_key}" from ${selected.identifier} with cascade derivative removal.`
      );
      await openItem(selected);
    } catch (e) {
      setFeedback(e instanceof Error ? e.message : "Failed to delete IA file.");
    }
  };

  const columns: Column<IaItemRow>[] = [
    {
      key: "title",
      header: "IA Item",
      sortValue: (i) => i.title,
      render: (i) => (
        <div>
          <div>{i.title}</div>
          <div className="bar-row-sub">
            {i.identifier} · {i.collection || i.mediatype}
          </div>
        </div>
      ),
    },
    {
      key: "status",
      header: "IA Task Queue",
      render: (i) => (
        <Badge variant={i.task_status === "live" ? "solid" : "muted"}>
          {i.task_status}
        </Badge>
      ),
    },
    {
      key: "files",
      header: "Files",
      align: "right",
      sortValue: (i) => i.files_count,
      render: (i) => i.files_count.toLocaleString(),
    },
    {
      key: "size",
      header: "Total Size",
      align: "right",
      sortValue: (i) => i.total_size_bytes,
      render: (i) => formatBytes(i.total_size_bytes),
    },
    {
      key: "synced",
      header: "Synced",
      align: "right",
      sortValue: (i) => i.last_synced_at,
      render: (i) => new Date(i.last_synced_at).toLocaleDateString(),
    },
  ];

  return (
    <>
      <PageHeader
        title="Internet Archive Storage"
        subtitle="Public-only IAS3 archive manager with library sync, async task tracking, metadata patching, and R2 promotion."
        actions={
          <>
            {data && (
              <Badge variant={data.rateLimit.overLimit ? "solid" : "muted"}>
                IAS3: {data.rateLimit.overLimit ? "SlowDown" : "Accepting"}
              </Badge>
            )}
            <Button onClick={() => setSyncOpen(true)}>
              <PlusIcon />
              <span>Sync IA Library</span>
            </Button>
            <Button variant="primary" onClick={() => setUploadOpen(true)}>
              <UploadSimpleIcon />
              <span>Upload Public File</span>
            </Button>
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
              label: "Indexed IA Items",
              value: data.stats.indexedItems.toLocaleString(),
            },
            {
              label: "Indexed Files",
              value: data.stats.indexedFiles.toLocaleString(),
            },
            {
              label: "Archive Volume",
              value: formatBytes(data.stats.totalBytes),
            },
            {
              label: "Queued / Deriving",
              value: data.stats.queuedItems.toLocaleString(),
            },
            {
              label: "Mirrored to R2",
              value: data.stats.mirroredFiles.toLocaleString(),
            },
          ]}
        />
      )}

      <FlatTable
        rows={data?.items ?? []}
        columns={columns}
        searchPlaceholder="Search IA identifier, title, creator, or collection..."
        searchFilter={(i, q) =>
          i.identifier.toLowerCase().includes(q) ||
          i.title.toLowerCase().includes(q) ||
          i.creator.toLowerCase().includes(q) ||
          i.collection.toLowerCase().includes(q)
        }
        onRowClick={openItem}
        emptyText="No Internet Archive items indexed yet. Click Sync IA Library to import existing items."
      />

      <SlideOver
        open={Boolean(selected)}
        title={selected?.title ?? "IA Item"}
        subtitle={
          selected
            ? `${selected.identifier} · Task status: ${selected.task_status}`
            : ""
        }
        onClose={() => setSelected(null)}
      >
        {selected && (
          <>
            <div className="action-row">
              <a
                href={selected.public_url}
                target="_blank"
                rel="noreferrer"
                className="btn btn-secondary"
              >
                <span>Open on archive.org</span>
                <ArrowSquareOutIcon />
              </a>
            </div>

            <section className="ops-section">
              <h3 className="ops-section-title">Metadata JSON Patch</h3>
              <div className="field">
                <label className="field-label" htmlFor="ia-mt">
                  Title
                </label>
                <input
                  id="ia-mt"
                  className="input"
                  value={metaTitle}
                  onChange={(e) => setMetaTitle(e.target.value)}
                />
              </div>
              <div className="inline-form">
                <div className="field">
                  <label className="field-label" htmlFor="ia-mc">
                    Creator / Scholar
                  </label>
                  <input
                    id="ia-mc"
                    className="input"
                    value={metaCreator}
                    onChange={(e) => setMetaCreator(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label className="field-label" htmlFor="ia-ml">
                    Language
                  </label>
                  <input
                    id="ia-ml"
                    className="input"
                    value={metaLang}
                    onChange={(e) => setMetaLang(e.target.value)}
                  />
                </div>
              </div>
              <div className="field">
                <label className="field-label" htmlFor="ia-mcol">
                  Collection
                </label>
                <input
                  id="ia-mcol"
                  className="input"
                  value={metaCollection}
                  onChange={(e) => setMetaCollection(e.target.value)}
                />
              </div>
              <div className="field">
                <label className="field-label" htmlFor="ia-md">
                  Description
                </label>
                <textarea
                  id="ia-md"
                  className="textarea"
                  value={metaDesc}
                  onChange={(e) => setMetaDesc(e.target.value)}
                />
              </div>
              <Button onClick={handleSaveMetadata}>
                <FloppyDiskIcon />
                <span>Save Metadata Patch</span>
              </Button>
            </section>

            <section className="ops-section">
              <h3 className="ops-section-title">Promote to R2 Options</h3>
              <div className="field">
                <label className="field-label" htmlFor="pr-cid">
                  Linked Content Catalog ID (Optional)
                </label>
                <input
                  id="pr-cid"
                  className="input"
                  value={promoteContentId}
                  onChange={(e) => setPromoteContentId(e.target.value)}
                  placeholder="bayan_98412"
                />
              </div>
              <div className="perm-row">
                <span>Flip Active Playback URL to R2 When Complete</span>
                <Switch
                  checked={promoteFlipUrl}
                  onChange={setPromoteFlipUrl}
                  label="Flip active URL to R2"
                />
              </div>
            </section>

            <section className="ops-section">
              <h3 className="ops-section-title">
                Files ({itemFiles.length}) — Cascade Deletes Files Only
              </h3>
              <div className="bar-row-sub">
                IAS3 does not allow deleting an entire item bucket; remove
                individual files below and hide the item in Content Catalog if
                needed.
              </div>
              <div className="kv-list">
                {itemFiles.map((f) => (
                  <div
                    key={f.id}
                    className="kv-row"
                    style={{ alignItems: "flex-start" }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ wordBreak: "break-all" }}>
                        {f.object_key}
                      </div>
                      <div className="bar-row-sub tabular">
                        {formatBytes(f.size_bytes)} · {f.content_type} ·{" "}
                        {f.mirror_status}
                      </div>
                    </div>
                    <div className="action-row" style={{ flexShrink: 0 }}>
                      <Button
                        variant="secondary"
                        onClick={() => handlePromoteToR2(f)}
                      >
                        <ArrowsLeftRightIcon size={15} />
                        <span>Promote to R2</span>
                      </Button>
                      <Button
                        variant="ghost"
                        onClick={() => handleDeleteFile(f)}
                        aria-label="Delete IA file"
                      >
                        <TrashIcon size={15} />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </>
        )}
      </SlideOver>

      <SlideOver
        open={syncOpen}
        title="Sync Existing Internet Archive Library"
        subtitle="Imports up to 15 items per run into D1 storage_registry for instant browsing."
        onClose={() => setSyncOpen(false)}
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setSyncOpen(false)}
              disabled={syncing}
            >
              Cancel
            </Button>
            <Button variant="primary" onClick={handleSync} disabled={syncing}>
              <span>{syncing ? "Syncing..." : "Run Sync"}</span>
            </Button>
          </>
        }
      >
        <div className="field">
          <label className="field-label" htmlFor="sy-id">
            Single IA Identifier (Exact)
          </label>
          <input
            id="sy-id"
            className="input"
            value={syncIdentifier}
            onChange={(e) => setSyncIdentifier(e.target.value)}
            placeholder="my-existing-bayan-item"
          />
        </div>
        <div className="field">
          <label className="field-label" htmlFor="sy-em">
            OR Uploader Account Email
          </label>
          <input
            id="sy-em"
            className="input"
            value={syncEmail}
            onChange={(e) => setSyncEmail(e.target.value)}
            placeholder="you@taffarus.com"
          />
        </div>
        <div className="field">
          <label className="field-label" htmlFor="sy-q">
            OR Advanced Search Query
          </label>
          <input
            id="sy-q"
            className="input"
            value={syncQuery}
            onChange={(e) => setSyncQuery(e.target.value)}
            placeholder='creator:"Taffarus"'
          />
        </div>
      </SlideOver>

      <SlideOver
        open={uploadOpen}
        title="Upload Public File to Internet Archive"
        subtitle="All IA uploads are public by default. Private assets are rejected automatically."
        onClose={() => setUploadOpen(false)}
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setUploadOpen(false)}
              disabled={uploading}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              onClick={handleUploadIa}
              disabled={uploading || !upFile || !upId.trim()}
            >
              <UploadSimpleIcon />
              <span>{uploading ? "Uploading..." : "Upload to IAS3"}</span>
            </Button>
          </>
        }
      >
        <div className="field">
          <label className="field-label" htmlFor="ia-file">
            Choose Public File
          </label>
          <input
            id="ia-file"
            type="file"
            className="input"
            onChange={(e) => {
              const f = e.target.files?.[0] ?? null;
              setUpFile(f);
              if (f && !upFilename) {
                setUpFilename(f.name.replace(/\s+/g, "-"));
              }
            }}
          />
        </div>
        <div className="inline-form">
          <div className="field">
            <label className="field-label" htmlFor="ia-id">
              IA Item Identifier
            </label>
            <input
              id="ia-id"
              className="input"
              value={upId}
              onChange={(e) => setUpId(e.target.value)}
              placeholder="taffarus-surah-mulk-01"
            />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="ia-fn">
              Filename
            </label>
            <input
              id="ia-fn"
              className="input"
              value={upFilename}
              onChange={(e) => setUpFilename(e.target.value)}
              placeholder="surah-mulk.mp3"
            />
          </div>
        </div>
        <div className="field">
          <label className="field-label" htmlFor="ia-tt">
            Title
          </label>
          <input
            id="ia-tt"
            className="input"
            value={upTitle}
            onChange={(e) => setUpTitle(e.target.value)}
            placeholder="Surah Al-Mulk Recitation"
          />
        </div>
        <div className="inline-form">
          <div className="field">
            <label className="field-label" htmlFor="ia-mt-sel">
              Mediatype
            </label>
            <select
              id="ia-mt-sel"
              className="select"
              value={upMediaType}
              onChange={(e) => setUpMediaType(e.target.value)}
            >
              <option value="audio">audio</option>
              <option value="movies">movies</option>
              <option value="texts">texts</option>
              <option value="image">image</option>
            </select>
          </div>
          <div className="field">
            <label className="field-label" htmlFor="ia-col-in">
              Collection
            </label>
            <input
              id="ia-col-in"
              className="input"
              value={upCollection}
              onChange={(e) => setUpCollection(e.target.value)}
              placeholder="opensource_audio"
            />
          </div>
        </div>
        <div className="perm-row">
          <div>
            <div>Skip IA Derive Queue (x-archive-queue-derive: 0)</div>
            <div className="bar-row-sub">
              Keep enabled for already-encoded MP3, MP4, or PDF files
            </div>
          </div>
          <Switch
            checked={upSkipDerive}
            onChange={setUpSkipDerive}
            label="Skip derive queue"
          />
        </div>
      </SlideOver>
    </>
  );
}
