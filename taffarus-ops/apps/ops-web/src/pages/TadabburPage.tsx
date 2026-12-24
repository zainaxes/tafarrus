import {
  ArrowClockwiseIcon,
  ArrowCounterClockwiseIcon,
  CheckIcon,
  ClockCounterClockwiseIcon,
  PlusIcon,
  TrashIcon,
  WaveformIcon,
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
import { SlideOver } from "../components/SlideOver";
import { opsRequest } from "../lib/opsClient";

type TabKey = "reference" | "sync";
type ModuleFilter =
  | "all"
  | "quran_ayah"
  | "hadith"
  | "book_page"
  | "name_entry"
  | "transcript";

interface TadabburEntry {
  id: string;
  module: Exclude<ModuleFilter, "all">;
  ref_key: string;
  locale: string;
  title: string;
  arabic_text: string;
  body_text: string;
  source_citation: string;
  public_path: string | null;
  is_published: number;
  is_verified: number;
  revision: number;
  updated_by: string;
  updated_at: number;
}

interface TadabburRevision {
  id: string;
  revision: number;
  arabic_text: string;
  body_text: string;
  source_citation: string;
  is_published: number;
  is_verified: number;
  change_summary: string;
  changed_by: string;
  created_at: number;
}

interface TadabburListResponse {
  entries: TadabburEntry[];
  stats: {
    totalEntries: number;
    verifiedLive: number;
    transcripts: number;
    totalRevisions: number;
    wordSyncMaps: number;
  };
}

interface SyncManifest {
  id: string;
  reciter_id: string;
  reciter_name: string;
  surah_number: number;
  r2_key: string;
  public_url: string;
  word_count: number;
  revision: number;
  updated_by: string;
  updated_at: number;
}

interface WordSegment {
  ayah: number;
  wordIndex: number;
  text?: string;
  startMs: number;
  endMs: number;
}

function SideBySideDiff({
  label,
  before,
  after,
  rtl = false,
}: {
  label: string;
  before: string;
  after: string;
  rtl?: boolean;
}) {
  const changed = before !== after;
  return (
    <div className="ops-section" style={{ gap: 8 }}>
      <div className="ops-section-head">
        <span className="field-label">{label}</span>
        <Badge variant={changed ? "solid" : "plain"}>
          {changed ? "Modified" : "Unchanged"}
        </Badge>
      </div>
      <div className="diff-grid">
        <div className={`diff-pane ${rtl ? "rtl-input" : ""}`}>
          <span
            className="bar-row-sub"
            style={{ direction: "ltr", textAlign: "left" }}
          >
            Live Version
          </span>
          <span className={changed ? "diff-line-old" : ""}>
            {before || "—"}
          </span>
        </div>
        <div className={`diff-pane ${rtl ? "rtl-input" : ""}`}>
          <span
            className="bar-row-sub"
            style={{ direction: "ltr", textAlign: "left" }}
          >
            Proposed Change
          </span>
          <span className={changed ? "diff-line-new" : ""}>
            {after || "—"}
          </span>
        </div>
      </div>
    </div>
  );
}

export function TadabburPage() {
  const [tab, setTab] = useState<TabKey>("reference");
  const [modFilter, setModFilter] = useState<ModuleFilter>("all");
  const [data, setData] = useState<TadabburListResponse | null>(null);
  const [manifests, setManifests] = useState<SyncManifest[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<TadabburEntry | null>(null);
  const [revisions, setRevisions] = useState<TadabburRevision[]>([]);
  const [formModule, setFormModule] =
    useState<Exclude<ModuleFilter, "all">>("quran_ayah");
  const [formRefKey, setFormRefKey] = useState("");
  const [formLocale, setFormLocale] = useState("en");
  const [formTitle, setFormTitle] = useState("");
  const [formArabic, setFormArabic] = useState("");
  const [formBody, setFormBody] = useState("");
  const [formSource, setFormSource] = useState("");
  const [formPath, setFormPath] = useState("");
  const [formSummary, setFormSummary] = useState("");
  const [formPublished, setFormPublished] = useState(true);
  const [formVerified, setFormVerified] = useState(true);
  const [saving, setSaving] = useState(false);

  const [syncOpen, setSyncOpen] = useState(false);
  const [syncReciterId, setSyncReciterId] = useState("");
  const [syncReciterName, setSyncReciterName] = useState("");
  const [syncSurah, setSyncSurah] = useState(1);
  const [syncR2Key, setSyncR2Key] = useState("");
  const [syncPublicUrl, setSyncPublicUrl] = useState("");
  const [syncSegments, setSyncSegments] = useState<WordSegment[]>([]);
  const [syncSummary, setSyncSummary] = useState("");
  const [shiftFromWord, setShiftFromWord] = useState(1);
  const [shiftToWord, setShiftToWord] = useState(9999);
  const [shiftDeltaMs, setShiftDeltaMs] = useState(0);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [refRes, syncRes] = await Promise.all([
        opsRequest<TadabburListResponse>(`/v1/ops/tadabbur?module=${modFilter}`),
        opsRequest<{ manifests: SyncManifest[] }>("/v1/ops/tadabbur/sync"),
      ]);
      setData(refRes);
      setManifests(syncRes.manifests);
    } catch (e) {
      setFeedback(
        e instanceof Error ? e.message : "Failed to load Tadabbur data."
      );
    } finally {
      setLoading(false);
    }
  }, [modFilter]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const openNewEntry = () => {
    setEditingEntry(null);
    setRevisions([]);
    setFormModule(modFilter === "all" ? "quran_ayah" : modFilter);
    setFormRefKey("");
    setFormLocale("en");
    setFormTitle("");
    setFormArabic("");
    setFormBody("");
    setFormSource("");
    setFormPath("");
    setFormSummary("");
    setFormPublished(true);
    setFormVerified(true);
    setEditorOpen(true);
  };

  const openExistingEntry = async (entry: TadabburEntry) => {
    setEditingEntry(entry);
    setFormModule(entry.module);
    setFormRefKey(entry.ref_key);
    setFormLocale(entry.locale);
    setFormTitle(entry.title);
    setFormArabic(entry.arabic_text);
    setFormBody(entry.body_text);
    setFormSource(entry.source_citation);
    setFormPath(entry.public_path ?? "");
    setFormSummary("");
    setFormPublished(entry.is_published === 1);
    setFormVerified(entry.is_verified === 1);
    setRevisions([]);
    setEditorOpen(true);

    try {
      const detail = await opsRequest<{
        entry: TadabburEntry;
        revisions: TadabburRevision[];
      }>(`/v1/ops/tadabbur/${encodeURIComponent(entry.id)}`);
      setRevisions(detail.revisions);
    } catch {
      setRevisions([]);
    }
  };

  const saveEntry = async () => {
    if (!formRefKey.trim() || !formTitle.trim() || !formSource.trim()) {
      setFeedback("Ref key, title, and verified source citation are required.");
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      const res = await opsRequest<{ ok: boolean; id: string; revision: number }>(
        "/v1/ops/tadabbur",
        {
          method: "POST",
          body: JSON.stringify({
            id: editingEntry?.id,
            module: formModule,
            refKey: formRefKey,
            locale: formLocale,
            title: formTitle,
            arabicText: formArabic,
            bodyText: formBody,
            sourceCitation: formSource,
            publicPath: formPath || null,
            isPublished: formPublished,
            isVerified: formVerified,
            changeSummary: formSummary || "Verified hotfix update",
          }),
        }
      );
      setFeedback(
        `Published ${res.id} (rev ${res.revision}). Edge hotfix manifest updated and CDN cache purged.`
      );
      setEditorOpen(false);
      await loadAll();
    } catch (e) {
      setFeedback(
        e instanceof Error ? e.message : "Failed to publish reference hotfix."
      );
    } finally {
      setSaving(false);
    }
  };

  const rollbackToRevision = async (targetRevision: number) => {
    if (!editingEntry) return;
    setSaving(true);
    setFeedback(null);
    try {
      const res = await opsRequest<{ ok: boolean; revision: number }>(
        `/v1/ops/tadabbur/${encodeURIComponent(editingEntry.id)}/rollback`,
        {
          method: "POST",
          body: JSON.stringify({
            targetRevision,
            reasonNote: formSummary || undefined,
          }),
        }
      );
      setFeedback(
        `Rolled back ${editingEntry.id} to rev ${targetRevision} (published as rev ${res.revision}).`
      );
      setEditorOpen(false);
      await loadAll();
    } catch (e) {
      setFeedback(e instanceof Error ? e.message : "Rollback failed.");
    } finally {
      setSaving(false);
    }
  };

  const openNewSyncMap = () => {
    setSyncReciterId("");
    setSyncReciterName("");
    setSyncSurah(1);
    setSyncR2Key("");
    setSyncPublicUrl("");
    setSyncSegments([{ ayah: 1, wordIndex: 1, text: "", startMs: 0, endMs: 600 }]);
    setSyncSummary("");
    setShiftDeltaMs(0);
    setSyncOpen(true);
  };

  const openExistingSyncMap = async (m: SyncManifest) => {
    setSyncReciterId(m.reciter_id);
    setSyncReciterName(m.reciter_name);
    setSyncSurah(m.surah_number);
    setSyncR2Key(m.r2_key);
    setSyncPublicUrl(m.public_url);
    setSyncSummary("");
    setShiftDeltaMs(0);
    setSyncSegments([]);
    setSyncOpen(true);

    try {
      const res = await opsRequest<{
        manifest: SyncManifest;
        segments: WordSegment[];
      }>(`/v1/ops/tadabbur/sync/${encodeURIComponent(m.id)}`);
      setSyncSegments(res.segments);
    } catch (e) {
      setFeedback(
        e instanceof Error ? e.message : "Failed to read R2 sync JSON."
      );
    }
  };

  const applyBulkShift = () => {
    if (!shiftDeltaMs) return;
    setSyncSegments((prev) =>
      prev.map((seg) => {
        if (seg.wordIndex >= shiftFromWord && seg.wordIndex <= shiftToWord) {
          const nextStart = Math.max(0, seg.startMs + shiftDeltaMs);
          const nextEnd = Math.max(nextStart, seg.endMs + shiftDeltaMs);
          return { ...seg, startMs: nextStart, endMs: nextEnd };
        }
        return seg;
      })
    );
    setShiftDeltaMs(0);
  };

  const updateSegment = (idx: number, patch: Partial<WordSegment>) => {
    setSyncSegments((prev) =>
      prev.map((s, i) => (i === idx ? { ...s, ...patch } : s))
    );
  };

  const saveSyncMap = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      const res = await opsRequest<{
        ok: boolean;
        id: string;
        revision: number;
        r2Key: string;
      }>("/v1/ops/tadabbur/sync", {
        method: "POST",
        body: JSON.stringify({
          reciterId: syncReciterId,
          reciterName: syncReciterName,
          surahNumber: syncSurah,
          r2Key: syncR2Key || undefined,
          publicUrl: syncPublicUrl || undefined,
          segments: syncSegments,
          changeSummary: syncSummary || "Adjusted word-level audio sync",
        }),
      });
      setFeedback(
        `Saved ${res.r2Key} (rev ${res.revision}) to Cloudflare R2, bumped hotfix manifest, and purged CDN.`
      );
      setSyncOpen(false);
      await loadAll();
    } catch (e) {
      setFeedback(
        e instanceof Error ? e.message : "Failed to save sync map."
      );
    } finally {
      setSaving(false);
    }
  };

  const hasTextChanges = useMemo(() => {
    if (!editingEntry) return true;
    return (
      editingEntry.title !== formTitle ||
      editingEntry.arabic_text !== formArabic ||
      editingEntry.body_text !== formBody ||
      editingEntry.source_citation !== formSource ||
      (editingEntry.public_path ?? "") !== formPath ||
      (editingEntry.is_published === 1) !== formPublished ||
      (editingEntry.is_verified === 1) !== formVerified
    );
  }, [
    editingEntry,
    formTitle,
    formArabic,
    formBody,
    formSource,
    formPath,
    formPublished,
    formVerified,
  ]);

  const refColumns: Column<TadabburEntry>[] = [
    {
      key: "title",
      header: "Reference Entry",
      sortValue: (e) => e.title,
      render: (e) => (
        <div>
          <div>{e.title}</div>
          <div className="bar-row-sub">
            {e.ref_key} · {e.locale.toUpperCase()} · {e.source_citation}
          </div>
        </div>
      ),
    },
    {
      key: "module",
      header: "Module",
      render: (e) => <Badge variant="muted">{e.module}</Badge>,
    },
    {
      key: "state",
      header: "State",
      render: (e) => (
        <Badge variant={e.is_published === 1 ? "solid" : "muted"}>
          {e.is_published === 1
            ? e.is_verified === 1
              ? "Verified Live"
              : "Live"
            : "Unpublished"}
        </Badge>
      ),
    },
    {
      key: "rev",
      header: "Revision",
      align: "right",
      sortValue: (e) => e.revision,
      render: (e) => `v${e.revision}`,
    },
    {
      key: "updated",
      header: "Updated",
      align: "right",
      sortValue: (e) => e.updated_at,
      render: (e) => new Date(e.updated_at).toLocaleDateString(),
    },
  ];

  const syncColumns: Column<SyncManifest>[] = [
    {
      key: "reciter",
      header: "Reciter & Surah",
      sortValue: (m) => `${m.reciter_name}-${m.surah_number}`,
      render: (m) => (
        <div>
          <div>
            {m.reciter_name} · Surah {m.surah_number}
          </div>
          <div className="bar-row-sub">{m.r2_key}</div>
        </div>
      ),
    },
    {
      key: "words",
      header: "Words",
      align: "right",
      sortValue: (m) => m.word_count,
      render: (m) => m.word_count.toLocaleString(),
    },
    {
      key: "rev",
      header: "Revision",
      align: "right",
      sortValue: (m) => m.revision,
      render: (m) => `v${m.revision}`,
    },
    {
      key: "updated",
      header: "Updated",
      align: "right",
      sortValue: (m) => m.updated_at,
      render: (m) => new Date(m.updated_at).toLocaleDateString(),
    },
  ];

  return (
    <>
      <PageHeader
        title="Tadabbur & Reference Control"
        subtitle="Owner-locked Quran, Hadith, Books, Names, Lecture Transcripts, and R2 Word-Level Audio Sync."
        actions={
          <>
            <div className="filter-pills">
              <button
                type="button"
                className="filter-pill"
                data-active={tab === "reference"}
                onClick={() => setTab("reference")}
              >
                Reference & Transcripts
              </button>
              <button
                type="button"
                className="filter-pill"
                data-active={tab === "sync"}
                onClick={() => setTab("sync")}
              >
                Word-Audio Sync Studio
              </button>
            </div>
            {tab === "reference" ? (
              <Button variant="primary" onClick={openNewEntry}>
                <PlusIcon />
                <span>New Hotfix</span>
              </Button>
            ) : (
              <Button variant="primary" onClick={openNewSyncMap}>
                <WaveformIcon />
                <span>New Sync Map</span>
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
              label: "Managed Entries",
              value: data.stats.totalEntries.toLocaleString(),
            },
            {
              label: "Verified Live",
              value: data.stats.verifiedLive.toLocaleString(),
            },
            {
              label: "Lecture Transcripts",
              value: data.stats.transcripts.toLocaleString(),
            },
            {
              label: "Saved Revisions",
              value: data.stats.totalRevisions.toLocaleString(),
            },
            {
              label: "R2 Word-Sync Maps",
              value: data.stats.wordSyncMaps.toLocaleString(),
            },
          ]}
        />
      )}

      {tab === "reference" && (
        <FlatTable
          rows={data?.entries ?? []}
          columns={refColumns}
          searchPlaceholder="Search Surah:Ayah, Hadith ID, book page, name, or source..."
          searchFilter={(e, q) =>
            e.title.toLowerCase().includes(q) ||
            e.ref_key.toLowerCase().includes(q) ||
            e.source_citation.toLowerCase().includes(q) ||
            e.body_text.toLowerCase().includes(q)
          }
          filters={[
            { key: "all", label: "All" },
            { key: "quran_ayah", label: "Quran" },
            { key: "hadith", label: "Hadith" },
            { key: "book_page", label: "Books" },
            { key: "name_entry", label: "Names" },
            { key: "transcript", label: "Transcripts" },
          ]}
          activeFilter={modFilter}
          onFilterChange={(k) => setModFilter(k as ModuleFilter)}
          onRowClick={openExistingEntry}
          emptyText="No Tadabbur hotfix entries created yet."
        />
      )}

      {tab === "sync" && (
        <FlatTable
          rows={manifests}
          columns={syncColumns}
          searchPlaceholder="Search reciter name, ID, Surah number, or R2 key..."
          searchFilter={(m, q) =>
            m.reciter_name.toLowerCase().includes(q) ||
            m.reciter_id.toLowerCase().includes(q) ||
            String(m.surah_number).includes(q) ||
            m.r2_key.toLowerCase().includes(q)
          }
          onRowClick={openExistingSyncMap}
          emptyText="No R2 word-level audio sync manifests registered yet."
        />
      )}

      <SlideOver
        open={editorOpen}
        title={
          editingEntry ? `Edit ${editingEntry.title}` : "Publish Reference Hotfix"
        }
        subtitle={
          editingEntry
            ? `${editingEntry.id} · Live v${editingEntry.revision} · Owner/Content QA Locked`
            : "Creates an audited delta revision pushed cleanly to Web, Android, and Desktop."
        }
        onClose={() => setEditorOpen(false)}
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setEditorOpen(false)}
              disabled={saving}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              onClick={saveEntry}
              disabled={saving || !hasTextChanges}
            >
              <CheckIcon />
              <span>{saving ? "Publishing..." : "Publish & Bump Revision"}</span>
            </Button>
          </>
        }
      >
        <div className="inline-form">
          <div className="field">
            <label className="field-label" htmlFor="td-mod">
              Module
            </label>
            <select
              id="td-mod"
              className="select"
              disabled={Boolean(editingEntry)}
              value={formModule}
              onChange={(e) =>
                setFormModule(e.target.value as Exclude<ModuleFilter, "all">)
              }
            >
              <option value="quran_ayah">Quran Ayah / Translation</option>
              <option value="hadith">Hadith Reference</option>
              <option value="book_page">Indexed Book Page</option>
              <option value="name_entry">Curated Names Directory</option>
              <option value="transcript">Lecture Transcript</option>
            </select>
          </div>
          <div className="field">
            <label className="field-label" htmlFor="td-ref">
              Reference Key
            </label>
            <input
              id="td-ref"
              className="input"
              disabled={Boolean(editingEntry)}
              value={formRefKey}
              onChange={(e) => setFormRefKey(e.target.value)}
              placeholder="e.g. 67:14 or bukhari:1048"
            />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="td-loc">
              Locale
            </label>
            <input
              id="td-loc"
              className="input"
              disabled={Boolean(editingEntry)}
              value={formLocale}
              onChange={(e) => setFormLocale(e.target.value)}
              placeholder="en, ur, ar"
            />
          </div>
        </div>

        <div className="field">
          <label className="field-label" htmlFor="td-title">
            Title / Label
          </label>
          <input
            id="td-title"
            className="input"
            value={formTitle}
            onChange={(e) => setFormTitle(e.target.value)}
            placeholder="Surah Al-Mulk 67:14 (Kanz-ul-Iman)"
          />
        </div>

        <div className="field">
          <label className="field-label" htmlFor="td-ar">
            Arabic Text (RTL)
          </label>
          <textarea
            id="td-ar"
            className="textarea rtl-input"
            value={formArabic}
            onChange={(e) => setFormArabic(e.target.value)}
            placeholder="Arabic script..."
          />
        </div>

        <div className="field">
          <label className="field-label" htmlFor="td-body">
            Translation / Page Text / Transcript
          </label>
          <textarea
            id="td-body"
            className="textarea"
            value={formBody}
            onChange={(e) => setFormBody(e.target.value)}
            placeholder="Authenticated translation, book text, meaning, or transcript..."
          />
        </div>

        <div className="inline-form">
          <div className="field">
            <label className="field-label" htmlFor="td-src">
              Mandatory Source / Edition Citation
            </label>
            <input
              id="td-src"
              className="input"
              value={formSource}
              onChange={(e) => setFormSource(e.target.value)}
              placeholder="e.g. Kanz-ul-Iman Verified Print p. 562"
            />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="td-path">
              Public Web Path (Optional CDN Purge)
            </label>
            <input
              id="td-path"
              className="input"
              value={formPath}
              onChange={(e) => setFormPath(e.target.value)}
              placeholder="/tadabbur/quran/67"
            />
          </div>
        </div>

        <div className="field">
          <label className="field-label" htmlFor="td-sum">
            Change Summary (Audit Note)
          </label>
          <input
            id="td-sum"
            className="input"
            value={formSummary}
            onChange={(e) => setFormSummary(e.target.value)}
            placeholder="Fixed diacritic typo reported in TRF-8K2P"
          />
        </div>

        <div className="kv-list">
          <div className="perm-row">
            <span>Published Live</span>
            <Switch
              checked={formPublished}
              onChange={setFormPublished}
              label="Published"
            />
          </div>
          <div className="perm-row">
            <span>Scholar Verified Badge</span>
            <Switch
              checked={formVerified}
              onChange={setFormVerified}
              label="Verified"
            />
          </div>
        </div>

        {editingEntry && (
          <section className="ops-section">
            <h3 className="ops-section-title">Side-by-Side Diff Preview</h3>
            <SideBySideDiff
              label="Arabic Script"
              before={editingEntry.arabic_text}
              after={formArabic}
              rtl
            />
            <SideBySideDiff
              label="Translation / Body"
              before={editingEntry.body_text}
              after={formBody}
            />
          </section>
        )}

        {revisions.length > 0 && (
          <section className="ops-section">
            <h3 className="ops-section-title" style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <ClockCounterClockwiseIcon />
              <span>Revision History ({revisions.length})</span>
            </h3>
            <div className="kv-list">
              {revisions.map((rev) => (
                <div key={rev.id} className="kv-row">
                  <div>
                    <div>
                      <Badge
                        variant={
                          rev.revision === editingEntry?.revision
                            ? "solid"
                            : "muted"
                        }
                      >
                        v{rev.revision}
                      </Badge>{" "}
                      <span>{rev.change_summary}</span>
                    </div>
                    <div className="bar-row-sub">
                      {rev.changed_by} ·{" "}
                      {new Date(rev.created_at).toLocaleString()}
                    </div>
                  </div>
                  {rev.revision !== editingEntry?.revision && (
                    <Button
                      variant="ghost"
                      disabled={saving}
                      onClick={() => rollbackToRevision(rev.revision)}
                    >
                      <ArrowCounterClockwiseIcon />
                      <span>Rollback</span>
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}
      </SlideOver>

      <SlideOver
        open={syncOpen}
        title={
          syncReciterName
            ? `${syncReciterName} · Surah ${syncSurah}`
            : "Word-Audio Sync Studio"
        }
        subtitle="Edits millisecond word-highlight timing JSON directly in Cloudflare R2."
        onClose={() => setSyncOpen(false)}
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setSyncOpen(false)}
              disabled={saving}
            >
              Cancel
            </Button>
            <Button variant="primary" onClick={saveSyncMap} disabled={saving}>
              <CheckIcon />
              <span>
                {saving ? "Saving to R2..." : "Save to R2 & Purge CDN"}
              </span>
            </Button>
          </>
        }
      >
        <div className="inline-form">
          <div className="field">
            <label className="field-label" htmlFor="sy-rid">
              Reciter ID
            </label>
            <input
              id="sy-rid"
              className="input"
              value={syncReciterId}
              onChange={(e) => setSyncReciterId(e.target.value)}
              placeholder="rec_09"
            />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="sy-rname">
              Reciter Name
            </label>
            <input
              id="sy-rname"
              className="input"
              value={syncReciterName}
              onChange={(e) => setSyncReciterName(e.target.value)}
              placeholder="Qari Name"
            />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="sy-surah">
              Surah (1–114)
            </label>
            <input
              id="sy-surah"
              type="number"
              min={1}
              max={114}
              className="input tabular"
              value={syncSurah}
              onChange={(e) => setSyncSurah(Number(e.target.value))}
            />
          </div>
        </div>

        <section className="ops-section">
          <h3 className="ops-section-title">1-Click Bulk Drift Shifter (ms)</h3>
          <div className="inline-form">
            <div className="field">
              <label className="field-label" htmlFor="sh-from">
                From Word #
              </label>
              <input
                id="sh-from"
                type="number"
                className="input tabular"
                value={shiftFromWord}
                onChange={(e) => setShiftFromWord(Number(e.target.value))}
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="sh-to">
                To Word #
              </label>
              <input
                id="sh-to"
                type="number"
                className="input tabular"
                value={shiftToWord}
                onChange={(e) => setShiftToWord(Number(e.target.value))}
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="sh-delta">
                Shift (+/- ms)
              </label>
              <input
                id="sh-delta"
                type="number"
                className="input tabular"
                value={shiftDeltaMs}
                onChange={(e) => setShiftDeltaMs(Number(e.target.value))}
                placeholder="-250 or +180"
              />
            </div>
            <Button onClick={applyBulkShift}>Apply Shift</Button>
          </div>
        </section>

        <section className="ops-section">
          <div className="ops-section-head">
            <h3 className="ops-section-title">
              Word Timings ({syncSegments.length})
            </h3>
            <Button
              variant="ghost"
              onClick={() =>
                setSyncSegments((prev) => {
                  const last = prev[prev.length - 1];
                  return [
                    ...prev,
                    {
                      ayah: last?.ayah ?? 1,
                      wordIndex: (last?.wordIndex ?? 0) + 1,
                      text: "",
                      startMs: last?.endMs ?? 0,
                      endMs: (last?.endMs ?? 0) + 500,
                    },
                  ];
                })
              }
            >
              <PlusIcon />
              <span>Add Word</span>
            </Button>
          </div>

          <div className="sync-row bar-row-sub">
            <span>Ayah</span>
            <span>Word</span>
            <span>Text</span>
            <span>Start (ms)</span>
            <span>End (ms)</span>
            <span />
          </div>

          <div className="kv-list">
            {syncSegments.map((seg, idx) => (
              <div
                key={`${seg.ayah}-${seg.wordIndex}-${idx}`}
                className="sync-row"
              >
                <input
                  type="number"
                  className="input tabular"
                  value={seg.ayah}
                  onChange={(e) =>
                    updateSegment(idx, { ayah: Number(e.target.value) })
                  }
                />
                <input
                  type="number"
                  className="input tabular"
                  value={seg.wordIndex}
                  onChange={(e) =>
                    updateSegment(idx, { wordIndex: Number(e.target.value) })
                  }
                />
                <input
                  className="input rtl-input"
                  style={{ fontSize: 13.5 }}
                  value={seg.text ?? ""}
                  onChange={(e) => updateSegment(idx, { text: e.target.value })}
                />
                <input
                  type="number"
                  className="input tabular"
                  value={seg.startMs}
                  onChange={(e) =>
                    updateSegment(idx, { startMs: Number(e.target.value) })
                  }
                />
                <input
                  type="number"
                  className="input tabular"
                  value={seg.endMs}
                  onChange={(e) =>
                    updateSegment(idx, { endMs: Number(e.target.value) })
                  }
                />
                <Button
                  variant="ghost"
                  onClick={() =>
                    setSyncSegments((prev) => prev.filter((_, i) => i !== idx))
                  }
                  aria-label="Remove word row"
                >
                  <TrashIcon />
                </Button>
              </div>
            ))}
          </div>
        </section>

        <div className="field">
          <label className="field-label" htmlFor="sy-sum">
            Audit Summary
          </label>
          <input
            id="sy-sum"
            className="input"
            value={syncSummary}
            onChange={(e) => setSyncSummary(e.target.value)}
            placeholder="Shifted words 14-30 by -200ms per report TRF-8K2P"
          />
        </div>
      </SlideOver>
    </>
  );
}
