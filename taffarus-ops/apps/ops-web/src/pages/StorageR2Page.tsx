import {
  ArrowClockwiseIcon,
  ArrowsLeftRightIcon,
  CloudArrowUpIcon,
  LockIcon,
  MagnifyingGlassIcon,
  TrashIcon,
  UploadSimpleIcon,
} from "@phosphor-icons/react";
import { useCallback, useEffect, useState } from "react";
import { FlatTable, type Column } from "../components/FlatTable";
import { MonoBarList } from "../components/MonoVisuals";
import { Badge, Button, MetricStrip, PageHeader, Switch } from "../components/Primitives";
import { SlideOver } from "../components/SlideOver";
import { API_BASE, opsRequest } from "../lib/opsClient";

const CHUNK_SIZE = 10 * 1024 * 1024; // 10 MB parts stay inside Worker request limits

interface R2ObjectItem {
  id: string;
  key: string;
  size: number;
  contentType: string;
  uploaded: number;
  etag: string;
  publicUrl: string | null;
  isPrivate: boolean;
  isOrphan: boolean;
  linkedEntityType: string | null;
  linkedEntityId: string | null;
}

interface MirrorJob {
  id: string;
  direction: "ia_to_r2" | "r2_to_ia";
  source_bucket_or_id: string;
  source_key: string;
  target_bucket_or_id: string;
  target_key: string;
  status: "queued" | "running" | "completed" | "failed";
  bytes_transferred: number;
  error_message: string | null;
  created_at: number;
}

interface R2ListResponse {
  bucket: string;
  publicBaseUrl: string;
  prefix: string;
  objects: R2ObjectItem[];
  truncated: boolean;
  cursor: string | null;
  breakdown: { label: string; bytes: number }[];
  stats: {
    loadedObjects: number;
    totalBytes: number;
    privateCount: number;
    orphanCount: number;
    activeMirrorJobs: number;
  };
  jobs: MirrorJob[];
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${bytes} B`;
}

const PREFIX_FILTERS = [
  { key: "", label: "All" },
  { key: "audio/", label: "audio/" },
  { key: "clips/", label: "clips/" },
  { key: "books/", label: "books/" },
  { key: "videos/", label: "videos/" },
  { key: "sync/", label: "sync/" },
  { key: "avatars/", label: "avatars/" },
  { key: "reports/", label: "reports/ (Private)" },
];

export function StorageR2Page() {
  const [prefix, setPrefix] = useState("");
  const [data, setData] = useState<R2ListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [selected, setSelected] = useState<R2ObjectItem | null>(null);
  const [previewBlobUrl, setPreviewBlobUrl] = useState<string | null>(null);
  const [mirrorIaId, setMirrorIaId] = useState("");
  const [mirrorIaFilename, setMirrorIaFilename] = useState("");
  const [mirrorContentId, setMirrorContentId] = useState("");
  const [mirrorFlipUrl, setMirrorFlipUrl] = useState(false);
  const [mirrorDeleteR2, setMirrorDeleteR2] = useState(false);

  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadKey, setUploadKey] = useState("");
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState("");

  const [orphanResult, setOrphanResult] = useState<{
    scanned: number;
    orphanCount: number;
    reclaimableBytes: number;
    orphans: { key: string; size: number }[];
  } | null>(null);

  const load = useCallback(
    async (selectedPrefix = prefix, nextCursor?: string) => {
      setLoading(true);
      try {
        const params = new URLSearchParams();
        if (selectedPrefix) params.set("prefix", selectedPrefix);
        if (nextCursor) params.set("cursor", nextCursor);
        const res = await opsRequest<R2ListResponse>(
          `/v1/ops/storage/r2?${params.toString()}`
        );
        setData(res);
      } catch (e) {
        setFeedback(e instanceof Error ? e.message : "Failed to load R2 bucket.");
      } finally {
        setLoading(false);
      }
    },
    [prefix]
  );

  useEffect(() => {
    load(prefix);
  }, [prefix, load]);

  useEffect(() => {
    return () => {
      if (previewBlobUrl) URL.revokeObjectURL(previewBlobUrl);
    };
  }, [previewBlobUrl]);

  const openInspector = async (obj: R2ObjectItem) => {
    if (previewBlobUrl) URL.revokeObjectURL(previewBlobUrl);
    setPreviewBlobUrl(null);
    setSelected(obj);
    setMirrorIaId("");
    setMirrorIaFilename(obj.key.split("/").pop() || obj.key);
    setMirrorContentId(obj.linkedEntityId ?? "");
    setMirrorFlipUrl(false);
    setMirrorDeleteR2(false);

    if (
      obj.contentType.startsWith("image/") ||
      obj.contentType.startsWith("audio/") ||
      obj.contentType.startsWith("video/")
    ) {
      try {
        const res = await fetch(
          `${API_BASE}/v1/ops/storage/r2/object?key=${encodeURIComponent(obj.key)}`,
          { credentials: "include" }
        );
        if (res.ok) {
          const blob = await res.blob();
          setPreviewBlobUrl(URL.createObjectURL(blob));
        }
      } catch {
        setPreviewBlobUrl(null);
      }
    }
  };

  const handleMultipartUpload = async () => {
    if (!uploadFile || !uploadKey.trim()) return;
    setUploading(true);
    setUploadProgress("Initializing multipart upload...");
    setFeedback(null);
    let uploadId: string | null = null;
    const targetKey = uploadKey.trim().replace(/^\/+/, "");

    try {
      const init = await opsRequest<{ uploadId: string }>(
        "/v1/ops/storage/r2/multipart/init",
        {
          method: "POST",
          body: JSON.stringify({
            key: targetKey,
            contentType: uploadFile.type || "application/octet-stream",
          }),
        }
      );
      uploadId = init.uploadId;

      const totalParts = Math.max(1, Math.ceil(uploadFile.size / CHUNK_SIZE));
      const parts: { partNumber: number; etag: string }[] = [];

      for (let partNumber = 1; partNumber <= totalParts; partNumber++) {
        const start = (partNumber - 1) * CHUNK_SIZE;
        const end = Math.min(uploadFile.size, start + CHUNK_SIZE);
        const chunk = uploadFile.slice(start, end);
        setUploadProgress(`Uploading part ${partNumber} of ${totalParts}...`);

        const partRes = await fetch(
          `${API_BASE}/v1/ops/storage/r2/multipart/part?key=${encodeURIComponent(targetKey)}&uploadId=${encodeURIComponent(uploadId)}&partNumber=${partNumber}`,
          {
            method: "PUT",
            credentials: "include",
            headers: { "Content-Type": "application/octet-stream" },
            body: chunk,
          }
        );
        if (!partRes.ok) {
          throw new Error(`Part ${partNumber} failed (HTTP ${partRes.status})`);
        }
        const partJson = (await partRes.json()) as {
          partNumber: number;
          etag: string;
        };
        parts.push({ partNumber: partJson.partNumber, etag: partJson.etag });
      }

      setUploadProgress("Finalizing object in R2...");
      await opsRequest("/v1/ops/storage/r2/multipart/complete", {
        method: "POST",
        body: JSON.stringify({
          key: targetKey,
          uploadId,
          contentType: uploadFile.type || "application/octet-stream",
          parts,
        }),
      });

      setUploadOpen(false);
      setUploadFile(null);
      setUploadKey("");
      setFeedback(
        `Uploaded "${targetKey}" (${formatBytes(uploadFile.size)}) to Cloudflare R2.`
      );
      await load(prefix);
    } catch (e) {
      if (uploadId) {
        await opsRequest("/v1/ops/storage/r2/multipart/abort", {
          method: "POST",
          body: JSON.stringify({ key: targetKey, uploadId }),
        }).catch(() => undefined);
      }
      setFeedback(e instanceof Error ? e.message : "R2 upload failed.");
    } finally {
      setUploading(false);
      setUploadProgress("");
    }
  };

  const handlePurgeCdn = async (key: string) => {
    try {
      await opsRequest("/v1/ops/storage/r2/purge", {
        method: "POST",
        body: JSON.stringify({ keys: [key] }),
      });
      setFeedback(`Queued Cloudflare CDN cache purge for ${key}.`);
    } catch (e) {
      setFeedback(e instanceof Error ? e.message : "CDN purge failed.");
    }
  };

  const handleDeleteObject = async (key: string) => {
    try {
      await opsRequest(
        `/v1/ops/storage/r2/object?key=${encodeURIComponent(key)}`,
        { method: "DELETE" }
      );
      setSelected(null);
      setFeedback(`Deleted "${key}" from R2 and queued CDN cache purge.`);
      await load(prefix);
    } catch (e) {
      setFeedback(e instanceof Error ? e.message : "Delete failed.");
    }
  };

  const handleAuditOrphans = async () => {
    setFeedback(null);
    try {
      const res = await opsRequest<{
        scanned: number;
        orphanCount: number;
        reclaimableBytes: number;
        orphans: { key: string; size: number }[];
      }>("/v1/ops/storage/r2/audit-orphans", { method: "POST" });
      setOrphanResult(res);
      setFeedback(
        `Scanned ${res.scanned} R2 object(s). Found ${res.orphanCount} orphan(s) (${formatBytes(res.reclaimableBytes)} reclaimable).`
      );
    } catch (e) {
      setFeedback(e instanceof Error ? e.message : "Orphan audit failed.");
    }
  };

  const handleMirrorToIa = async () => {
    if (!selected || !mirrorIaId.trim()) return;
    try {
      const res = await opsRequest<{ jobId: string }>("/v1/ops/storage/mirror", {
        method: "POST",
        body: JSON.stringify({
          direction: "r2_to_ia",
          sourceKey: selected.key,
          targetBucketOrId: mirrorIaId.trim().toLowerCase(),
          targetKey: mirrorIaFilename.trim() || selected.key.split("/").pop(),
          contentItemId: mirrorContentId.trim() || null,
          flipActiveUrl: mirrorFlipUrl,
          deleteSourceAfter: mirrorDeleteR2,
          title: mirrorIaId.trim(),
        }),
      });
      setFeedback(`Started R2 to IA offload workflow (${res.jobId}).`);
      await load(prefix);
    } catch (e) {
      setFeedback(e instanceof Error ? e.message : "Mirror workflow failed.");
    }
  };

  const columns: Column<R2ObjectItem>[] = [
    {
      key: "key",
      header: "Object Key",
      sortValue: (o) => o.key,
      render: (o) => (
        <div>
          <div style={{ wordBreak: "break-all" }}>{o.key}</div>
          <div className="bar-row-sub">
            {o.contentType}
            {o.linkedEntityId
              ? ` · Linked: ${o.linkedEntityType}:${o.linkedEntityId}`
              : ""}
          </div>
        </div>
      ),
    },
    {
      key: "state",
      header: "Access / Link",
      render: (o) => {
        if (o.isPrivate) return <Badge variant="solid">Private R2 Only</Badge>;
        if (o.isOrphan) return <Badge variant="muted">Orphan</Badge>;
        return <Badge variant="plain">Linked</Badge>;
      },
    },
    {
      key: "size",
      header: "Size",
      align: "right",
      sortValue: (o) => o.size,
      render: (o) => formatBytes(o.size),
    },
    {
      key: "uploaded",
      header: "Uploaded",
      align: "right",
      sortValue: (o) => o.uploaded,
      render: (o) => new Date(o.uploaded).toLocaleDateString(),
    },
  ];

  const jobColumns: Column<MirrorJob>[] = [
    {
      key: "id",
      header: "Job",
      render: (j) => (
        <div>
          <div>{j.id}</div>
          <div className="bar-row-sub">{j.source_key}</div>
        </div>
      ),
    },
    {
      key: "dir",
      header: "Direction",
      render: (j) => (
        <Badge variant="muted">
          {j.direction === "r2_to_ia" ? "R2 to IA" : "IA to R2"}
        </Badge>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (j) => (
        <Badge variant={j.status === "completed" ? "solid" : "muted"}>
          {j.status}
        </Badge>
      ),
    },
    {
      key: "bytes",
      header: "Size",
      align: "right",
      render: (j) => formatBytes(j.bytes_transferred),
    },
  ];

  return (
    <>
      <PageHeader
        title="Cloudflare R2 Storage"
        subtitle={
          data
            ? `Bucket: ${data.bucket} · Public CDN: ${data.publicBaseUrl} · Private prefixes remain strictly isolated from IA.`
            : "Direct R2 bucket browser, chunked multipart uploads, CDN purge, and orphan audit."
        }
        actions={
          <>
            <Button onClick={handleAuditOrphans}>
              <MagnifyingGlassIcon />
              <span>Audit Orphans</span>
            </Button>
            <Button variant="primary" onClick={() => setUploadOpen(true)}>
              <UploadSimpleIcon />
              <span>Upload to R2</span>
            </Button>
            <Button onClick={() => load(prefix)} disabled={loading}>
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
        <>
          <MetricStrip
            items={[
              {
                label: "Loaded Objects",
                value: data.stats.loadedObjects.toLocaleString(),
              },
              {
                label: "Page Footprint",
                value: formatBytes(data.stats.totalBytes),
              },
              {
                label: "Private Objects",
                value: data.stats.privateCount.toLocaleString(),
              },
              {
                label: "Unlinked / Orphans",
                value: data.stats.orphanCount.toLocaleString(),
              },
              {
                label: "Active Mirror Jobs",
                value: data.stats.activeMirrorJobs.toLocaleString(),
              },
            ]}
          />

          <div className="ops-grid-2">
            <section className="ops-section">
              <h2 className="ops-section-title">Storage by Prefix</h2>
              <MonoBarList
                items={data.breakdown.map((b) => ({
                  label: b.label,
                  value: b.bytes,
                  rightText: formatBytes(b.bytes),
                }))}
                emptyText="Bucket prefix is empty."
              />
            </section>

            <section className="ops-section">
              <h2 className="ops-section-title">Recent Mirror Workflows</h2>
              <FlatTable
                rows={data.jobs}
                columns={jobColumns}
                emptyText="No mirror jobs triggered yet."
              />
            </section>
          </div>
        </>
      )}

      {orphanResult && orphanResult.orphanCount > 0 && (
        <section className="ops-section">
          <h2 className="ops-section-title">
            Orphan Audit Results ({orphanResult.orphanCount} unlinked ·{" "}
            {formatBytes(orphanResult.reclaimableBytes)})
          </h2>
          <FlatTable
            rows={orphanResult.orphans.map((o) => ({ id: o.key, ...o }))}
            columns={[
              { key: "key", header: "Object Key", render: (o) => o.key },
              {
                key: "size",
                header: "Size",
                align: "right",
                render: (o) => formatBytes(o.size),
              },
              {
                key: "del",
                header: "",
                align: "right",
                render: (o) => (
                  <Button
                    variant="ghost"
                    onClick={() => handleDeleteObject(o.key)}
                  >
                    <TrashIcon />
                    <span>Delete</span>
                  </Button>
                ),
              },
            ]}
            emptyText="No orphan files."
          />
        </section>
      )}

      <FlatTable
        rows={data?.objects ?? []}
        columns={columns}
        searchPlaceholder="Filter object key or linked entity ID..."
        searchFilter={(o, q) =>
          o.key.toLowerCase().includes(q) ||
          (o.linkedEntityId ?? "").toLowerCase().includes(q)
        }
        filters={PREFIX_FILTERS}
        activeFilter={prefix}
        onFilterChange={(k) => setPrefix(k)}
        onRowClick={openInspector}
        emptyText="No objects found in this R2 prefix."
      />

      {data?.truncated && data.cursor && (
        <div>
          <Button onClick={() => load(prefix, data.cursor!)}>
            Load Next 100 Objects
          </Button>
        </div>
      )}

      <SlideOver
        open={Boolean(selected)}
        title={selected?.key.split("/").pop() ?? "R2 Object"}
        subtitle={
          selected ? `${selected.key} · ${formatBytes(selected.size)}` : ""
        }
        onClose={() => setSelected(null)}
      >
        {selected && (
          <>
            {previewBlobUrl && selected.contentType.startsWith("image/") && (
              <img
                src={previewBlobUrl}
                alt={selected.key}
                style={{
                  width: "100%",
                  borderRadius: "var(--radius-sm)",
                  maxHeight: 280,
                  objectFit: "contain",
                  background: "var(--surface-2)",
                }}
              />
            )}
            {previewBlobUrl && selected.contentType.startsWith("audio/") && (
              <audio controls src={previewBlobUrl} style={{ width: "100%" }} />
            )}
            {previewBlobUrl && selected.contentType.startsWith("video/") && (
              <video
                controls
                src={previewBlobUrl}
                style={{ width: "100%", maxHeight: 260 }}
              />
            )}

            <div className="kv-list">
              <div className="kv-row">
                <span className="bar-row-sub">Content Type</span>
                <span>{selected.contentType}</span>
              </div>
              <div className="kv-row">
                <span className="bar-row-sub">Exposure</span>
                <Badge variant={selected.isPrivate ? "solid" : "muted"}>
                  {selected.isPrivate ? "Private (R2 Only)" : "Public CDN"}
                </Badge>
              </div>
              {selected.publicUrl && (
                <div className="bar-row-sub" style={{ wordBreak: "break-all" }}>
                  {selected.publicUrl}
                </div>
              )}
            </div>

            <div className="action-row">
              {!selected.isPrivate && (
                <Button onClick={() => handlePurgeCdn(selected.key)}>
                  <CloudArrowUpIcon />
                  <span>Purge CDN Cache</span>
                </Button>
              )}
              <Button
                variant="primary"
                onClick={() => handleDeleteObject(selected.key)}
              >
                <TrashIcon />
                <span>Delete from R2</span>
              </Button>
            </div>

            <section className="ops-section">
              <h3 className="ops-section-title">
                Offload / Mirror to Internet Archive
              </h3>
              {selected.isPrivate ? (
                <div className="status-note">
                  <LockIcon /> Blocked by policy: private prefixes (reports/,
                  private/, drafts/, backups/) stay strictly inside Cloudflare
                  R2.
                </div>
              ) : (
                <>
                  <div className="inline-form">
                    <div className="field">
                      <label className="field-label" htmlFor="mir-ia-id">
                        IA Item Identifier
                      </label>
                      <input
                        id="mir-ia-id"
                        className="input"
                        value={mirrorIaId}
                        onChange={(e) => setMirrorIaId(e.target.value)}
                        placeholder="taffarus-bayan-001"
                      />
                    </div>
                    <div className="field">
                      <label className="field-label" htmlFor="mir-ia-fn">
                        IA Filename
                      </label>
                      <input
                        id="mir-ia-fn"
                        className="input"
                        value={mirrorIaFilename}
                        onChange={(e) => setMirrorIaFilename(e.target.value)}
                      />
                    </div>
                  </div>
                  <div className="field">
                    <label className="field-label" htmlFor="mir-cid">
                      Linked Content Catalog ID (Optional)
                    </label>
                    <input
                      id="mir-cid"
                      className="input"
                      value={mirrorContentId}
                      onChange={(e) => setMirrorContentId(e.target.value)}
                      placeholder="bayan_98412"
                    />
                  </div>
                  <div className="perm-row">
                    <span>Flip Active Playback URL to IA Immediately</span>
                    <Switch
                      checked={mirrorFlipUrl}
                      onChange={setMirrorFlipUrl}
                      label="Flip active URL"
                    />
                  </div>
                  <div className="perm-row">
                    <span>Delete R2 Copy After Verified Upload</span>
                    <Switch
                      checked={mirrorDeleteR2}
                      onChange={setMirrorDeleteR2}
                      label="Delete R2 after offload"
                    />
                  </div>
                  <Button variant="primary" onClick={handleMirrorToIa}>
                    <ArrowsLeftRightIcon />
                    <span>Start R2 to IA Offload</span>
                  </Button>
                </>
              )}
            </section>
          </>
        )}
      </SlideOver>

      <SlideOver
        open={uploadOpen}
        title="Upload to Cloudflare R2"
        subtitle="Uses 10 MB multipart chunks so large audio, video, and book files bypass single-request limits."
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
              onClick={handleMultipartUpload}
              disabled={uploading || !uploadFile || !uploadKey.trim()}
            >
              <UploadSimpleIcon />
              <span>{uploading ? "Uploading..." : "Start R2 Upload"}</span>
            </Button>
          </>
        }
      >
        <div className="field">
          <label className="field-label" htmlFor="r2-file">
            Choose File
          </label>
          <input
            id="r2-file"
            type="file"
            className="input"
            onChange={(e) => {
              const f = e.target.files?.[0] ?? null;
              setUploadFile(f);
              if (f && !uploadKey) {
                setUploadKey(`audio/${f.name.replace(/\s+/g, "-")}`);
              }
            }}
          />
        </div>
        <div className="field">
          <label className="field-label" htmlFor="r2-key">
            Destination R2 Object Key
          </label>
          <input
            id="r2-key"
            className="input"
            value={uploadKey}
            onChange={(e) => setUploadKey(e.target.value)}
            placeholder="audio/bayan-001.mp3 or books/tafsir.pdf"
          />
        </div>
        {uploadProgress && <div className="status-note">{uploadProgress}</div>}
      </SlideOver>
    </>
  );
}
