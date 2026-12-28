/**
 * Cross-Platform Surah Offline Store (`surahOfflineStore.ts`)
 *
 * Pure TypeScript at module top-level (zero top-level react-native, Capacitor,
 * or Tauri imports so `bun test` and SSR run cleanly).
 *
 * Persists explicit user-chosen per-Surah offline packages across:
 *  - Web / PWA: IndexedDB via localforage (`taffarus_surah_offline_v1`)
 *  - Mobile (Capacitor Android/iOS): `Directory.Data/taffarus_surahs/...`
 *  - Desktop (Tauri): `BaseDirectory.AppData/taffarus_surahs/...`
 *
 * Each Surah record can contain:
 *  - Arabic Uthmani text (`arabicRows`)
 *  - Zero, one, or more downloaded translation editions (`translations`)
 *  - Zero, one, or more downloaded Qari recitations (`recitations` + per-ayah MP3s)
 */

import localforage from 'localforage';
import type { CompactAyahRow, SurahMeta } from '../../realCorpusService';

export const OFFLINE_SURAHS_META_KEY = 'taffarus_offline_surahs_meta_v1';
const OFFLINE_SURAH_SUBDIR = 'taffarus_surahs';

const contentStore = localforage.createInstance({
  name: 'taffarus_surah_offline_v1',
  storeName: 'surah_content',
});

const audioStore = localforage.createInstance({
  name: 'taffarus_surah_offline_v1',
  storeName: 'surah_audio',
});

export interface OfflineSurahTranslationMeta {
  editionId: string;
  label: string;
  language: string;
  dir: 'ltr' | 'rtl';
  bytes: number;
  ayahCount: number;
  downloadedAt: number;
}

export interface OfflineSurahRecitationMeta {
  reciterId: string;
  label: string;
  downloadedAyahs: number;
  totalAyahs: number;
  complete: boolean;
  bytes: number;
  downloadedAt: number;
}

export interface OfflineSurahRecord {
  surah: number;
  meta: SurahMeta;
  hasArabic: boolean;
  arabicBytes: number;
  translations: Record<string, OfflineSurahTranslationMeta>;
  recitations: Record<string, OfflineSurahRecitationMeta>;
  totalBytes: number;
  downloadedAt: number;
  updatedAt: number;
}

export interface StoredSurahArabicContent {
  surah: number;
  meta: SurahMeta;
  rows: Array<{ a: number; j: number; s: number; ar: string }>;
  bytes: number;
  savedAt: number;
}

export interface StoredSurahTranslationContent {
  surah: number;
  editionId: string;
  label: string;
  language: string;
  dir: 'ltr' | 'rtl';
  rows: Record<number, string>;
  bytes: number;
  savedAt: number;
}

export interface SurahDownloadTranslationOption {
  id: string;
  label: string;
  lang: string;
  dir: 'ltr' | 'rtl';
}

export interface SurahDownloadReciterOption {
  id: string;
  label: string;
  baseUrl: string;
  audioUrlTemplate?: string;
  quranComReciterId?: number;
}

export interface SurahDownloadProgress {
  surah: number;
  phase: 'preparing' | 'surah' | 'translation' | 'recitation' | 'done' | 'cancelled' | 'error';
  message: string;
  completedSteps: number;
  totalSteps: number;
  downloadedAyahs: number;
  totalAyahs: number;
  bytesDownloaded: number;
  percent: number;
  errorMessage?: string;
}

export interface SurahDownloadSelectionOptions {
  meta: SurahMeta;
  includeTranslation: boolean;
  translation?: SurahDownloadTranslationOption | null;
  includeRecitation: boolean;
  reciter?: SurahDownloadReciterOption | null;
  packBaseUrl?: string;
  signal?: AbortSignal;
  onProgress?: (progress: SurahDownloadProgress) => void;
  /** Optional dependency hooks for testing or custom loaders */
  loaders?: {
    loadSurahRows?: (surah: number) => Promise<CompactAyahRow[]>;
    loadTranslationRows?: (editionId: string, surah: number) => Promise<Record<number, string>>;
    resolveAyahAudioUrl?: (reciter: SurahDownloadReciterOption, surah: number, ayah: number) => string;
    fetchAudioBytes?: (url: string, signal?: AbortSignal) => Promise<Uint8Array>;
  };
}

export function sanitizeSegment(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .slice(0, 80) || 'default';
}

export function makeArabicContentKey(surah: number): string {
  return `arabic:${surah}`;
}

export function makeTranslationContentKey(surah: number, editionId: string): string {
  return `trans:${surah}:${sanitizeSegment(editionId)}`;
}

export function makeAudioBlobKey(surah: number, reciterId: string, ayah: number): string {
  const sss = String(surah).padStart(3, '0');
  const aaa = String(ayah).padStart(3, '0');
  return `audio:${sss}:${sanitizeSegment(reciterId)}:${aaa}`;
}

export function makeNativeAudioRelPath(surah: number, reciterId: string, ayah: number): string {
  const sss = String(surah).padStart(3, '0');
  const aaa = String(ayah).padStart(3, '0');
  return `${OFFLINE_SURAH_SUBDIR}/s${sss}/${sanitizeSegment(reciterId)}/${aaa}.mp3`;
}

export function computeRecordTotalBytes(record: Pick<OfflineSurahRecord, 'arabicBytes' | 'translations' | 'recitations'>): number {
  let total = Number(record.arabicBytes) || 0;
  for (const t of Object.values(record.translations || {})) {
    total += Number(t?.bytes) || 0;
  }
  for (const r of Object.values(record.recitations || {})) {
    total += Number(r?.bytes) || 0;
  }
  return Math.max(0, total);
}

export function estimateSurahBytes(args: {
  ayahCount: number;
  includeTranslation: boolean;
  includeRecitation: boolean;
}): number {
  const ayahs = Math.max(1, Number(args.ayahCount) || 1);
  // Honest rough estimates based on typical Uthmani text (~280 B/ayah), translation (~240 B/ayah),
  // and 128 kbps ayah MP3 (~110 KB/ayah average).
  let total = ayahs * 280;
  if (args.includeTranslation) total += ayahs * 240;
  if (args.includeRecitation) total += ayahs * 110 * 1024;
  return total;
}

export function formatOfflineBytes(bytes: number): string {
  const safe = Math.max(0, Number.isFinite(bytes) ? bytes : 0);
  if (safe < 1024) return `${Math.round(safe)} B`;
  if (safe < 1024 * 1024) return `${Math.max(1, Math.round(safe / 1024))} KB`;
  return `${(safe / (1024 * 1024)).toFixed(1)} MB`;
}

export function isRecordDownloaded(record: OfflineSurahRecord | null | undefined): boolean {
  return Boolean(record && record.hasArabic);
}

function measureUtf8Bytes(value: unknown): number {
  try {
    const json = JSON.stringify(value);
    if (typeof TextEncoder !== 'undefined') {
      return new TextEncoder().encode(json).byteLength;
    }
    return json.length * 2;
  } catch {
    return 0;
  }
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

async function detectCapacitor(): Promise<boolean> {
  try {
    const { isCapacitorNative } = await import('../../../../platform/detect');
    return isCapacitorNative();
  } catch {
    return false;
  }
}

async function detectTauri(): Promise<boolean> {
  try {
    const { isTauriDesktop } = await import('../../../../platform/detect');
    return isTauriDesktop();
  } catch {
    return false;
  }
}

async function fetchAudioBytesDefault(remoteUrl: string, signal?: AbortSignal): Promise<Uint8Array> {
  const isCap = await detectCapacitor();
  const isTau = !isCap && (await detectTauri());
  const isHttpsPage = typeof window !== 'undefined' && window.location?.protocol === 'https:';
  const proxyOrigin = isCap || isTau ? 'https://taffarus.com' : '';
  const proxyUrl = `${proxyOrigin}/api/media?url=${encodeURIComponent(remoteUrl)}`;

  let resp: Response;
  if (isHttpsPage && remoteUrl.startsWith('http://')) {
    resp = await fetch(proxyUrl, { signal });
  } else {
    try {
      const direct = await fetch(remoteUrl, { signal });
      resp = direct.ok ? direct : await fetch(proxyUrl, { signal });
    } catch (err) {
      if (signal?.aborted) throw err;
      resp = await fetch(proxyUrl, { signal });
    }
  }
  if (!resp.ok) {
    throw new Error(`Audio download failed (HTTP ${resp.status})`);
  }
  return new Uint8Array(await resp.arrayBuffer());
}

const memoryAudioFallback = new Map<string, Uint8Array>();

function hasBrowserIndexedDb(): boolean {
  return (
    typeof globalThis !== 'undefined' &&
    typeof (globalThis as { indexedDB?: IDBFactory }).indexedDB !== 'undefined' &&
    (globalThis as { indexedDB?: IDBFactory }).indexedDB !== null
  );
}

async function saveAudioBytesCrossPlatform(
  surah: number,
  reciterId: string,
  ayah: number,
  bytes: Uint8Array
): Promise<void> {
  const isCap = await detectCapacitor();
  if (isCap) {
    const { Directory, Filesystem } = await import('@capacitor/filesystem');
    const relPath = makeNativeAudioRelPath(surah, reciterId, ayah);
    await Filesystem.writeFile({
      path: relPath,
      directory: Directory.Data,
      data: uint8ToBase64(bytes),
      recursive: true,
    });
    return;
  }

  const isTau = await detectTauri();
  if (isTau) {
    const { BaseDirectory, exists, mkdir, writeFile } = await import('@tauri-apps/plugin-fs');
    const relPath = makeNativeAudioRelPath(surah, reciterId, ayah);
    const dirPath = relPath.slice(0, relPath.lastIndexOf('/'));
    const dirOk = await exists(dirPath, { baseDir: BaseDirectory.AppData }).catch(() => false);
    if (!dirOk) {
      await mkdir(dirPath, { baseDir: BaseDirectory.AppData, recursive: true });
    }
    await writeFile(relPath, bytes, { baseDir: BaseDirectory.AppData });
    return;
  }

  const blobKey = makeAudioBlobKey(surah, reciterId, ayah);
  if (!hasBrowserIndexedDb()) {
    memoryAudioFallback.set(blobKey, bytes);
    return;
  }

  // Web / PWA: persist Blob in dedicated IndexedDB store via localforage
  const blob = new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], {
    type: 'audio/mpeg',
  });
  await audioStore.setItem(blobKey, blob);
}

async function hasAudioBytesWeb(surah: number, reciterId: string, ayah: number): Promise<boolean> {
  const blobKey = makeAudioBlobKey(surah, reciterId, ayah);
  if (!hasBrowserIndexedDb()) {
    return memoryAudioFallback.has(blobKey);
  }
  try {
    const item = await audioStore.getItem(blobKey);
    return item != null;
  } catch {
    return false;
  }
}

async function removeAudioForReciterCrossPlatform(
  surah: number,
  reciterId: string,
  totalAyahs: number
): Promise<void> {
  const sss = String(surah).padStart(3, '0');
  const recDir = `${OFFLINE_SURAH_SUBDIR}/s${sss}/${sanitizeSegment(reciterId)}`;

  const isCap = await detectCapacitor();
  if (isCap) {
    try {
      const { Directory, Filesystem } = await import('@capacitor/filesystem');
      await Filesystem.rmdir({
        path: recDir,
        directory: Directory.Data,
        recursive: true,
      });
    } catch {
      // ignore missing directory
    }
    return;
  }

  const isTau = await detectTauri();
  if (isTau) {
    try {
      const { BaseDirectory, remove } = await import('@tauri-apps/plugin-fs');
      await remove(recDir, { baseDir: BaseDirectory.AppData, recursive: true });
    } catch {
      // ignore missing directory
    }
    return;
  }

  const removals: Promise<unknown>[] = [];
  for (let a = 1; a <= Math.max(1, totalAyahs); a += 1) {
    const key = makeAudioBlobKey(surah, reciterId, a);
    memoryAudioFallback.delete(key);
    if (hasBrowserIndexedDb()) {
      removals.push(audioStore.removeItem(key).catch(() => {}));
    }
  }
  await Promise.all(removals);
}

type OfflineSurahListener = (records: OfflineSurahRecord[]) => void;

class SurahOfflineStoreService {
  private records: Record<number, OfflineSurahRecord> = {};
  private listeners = new Set<OfflineSurahListener>();
  private hydrated = false;
  private webObjectUrls = new Map<string, string>();
  private memoryArabic = new Map<string, StoredSurahArabicContent>();
  private memoryTranslations = new Map<string, StoredSurahTranslationContent>();

  private hydrate(): void {
    if (this.hydrated) return;
    this.hydrated = true;
    if (typeof window === 'undefined' || !window.localStorage) return;
    try {
      const raw = window.localStorage.getItem(OFFLINE_SURAHS_META_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Record<string, OfflineSurahRecord>;
      if (parsed && typeof parsed === 'object') {
        const next: Record<number, OfflineSurahRecord> = {};
        for (const [k, rec] of Object.entries(parsed)) {
          const n = Number(k);
          if (Number.isInteger(n) && n >= 1 && n <= 114 && rec && rec.meta) {
            next[n] = {
              ...rec,
              surah: n,
              translations: rec.translations && typeof rec.translations === 'object' ? rec.translations : {},
              recitations: rec.recitations && typeof rec.recitations === 'object' ? rec.recitations : {},
              totalBytes: computeRecordTotalBytes(rec),
            };
          }
        }
        this.records = next;
      }
    } catch {
      this.records = {};
    }
  }

  private persistMeta(): void {
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        window.localStorage.setItem(OFFLINE_SURAHS_META_KEY, JSON.stringify(this.records));
      } catch {
        // ignore quota error
      }
    }
    const list = this.getAllSurahs();
    this.listeners.forEach((fn) => fn(list));
  }

  public getAllSurahs(): OfflineSurahRecord[] {
    this.hydrate();
    return Object.values(this.records).sort((a, b) => a.surah - b.surah);
  }

  public getSurahRecord(surah: number): OfflineSurahRecord | null {
    this.hydrate();
    return this.records[surah] ?? null;
  }

  public isSurahDownloaded(surah: number): boolean {
    return isRecordDownloaded(this.getSurahRecord(surah));
  }

  public getTotalBytes(): number {
    return this.getAllSurahs().reduce((sum, rec) => sum + (Number(rec.totalBytes) || 0), 0);
  }

  public subscribe(listener: OfflineSurahListener): () => void {
    this.listeners.add(listener);
    listener(this.getAllSurahs());
    return () => {
      this.listeners.delete(listener);
    };
  }

  public async getStoredArabic(surah: number): Promise<StoredSurahArabicContent | null> {
    const key = makeArabicContentKey(surah);
    const mem = this.memoryArabic.get(key);
    if (mem) return mem;
    try {
      const stored = await contentStore.getItem<StoredSurahArabicContent>(key);
      if (stored && Array.isArray(stored.rows) && stored.rows.length > 0) {
        this.memoryArabic.set(key, stored);
        return stored;
      }
    } catch {
      // fall through
    }
    return null;
  }

  public async getStoredTranslation(
    surah: number,
    editionId: string
  ): Promise<StoredSurahTranslationContent | null> {
    const key = makeTranslationContentKey(surah, editionId);
    const mem = this.memoryTranslations.get(key);
    if (mem) return mem;
    try {
      const stored = await contentStore.getItem<StoredSurahTranslationContent>(key);
      if (stored && stored.rows && typeof stored.rows === 'object') {
        this.memoryTranslations.set(key, stored);
        return stored;
      }
    } catch {
      // fall through
    }
    return null;
  }

  public async getFirstStoredTranslation(surah: number): Promise<StoredSurahTranslationContent | null> {
    const rec = this.getSurahRecord(surah);
    if (!rec) return null;
    const editions = Object.keys(rec.translations);
    if (editions.length === 0) return null;
    return this.getStoredTranslation(surah, editions[0]);
  }

  public hasDownloadedAudio(reciterId: string, surah: number): boolean {
    const rec = this.getSurahRecord(surah);
    const recMeta = rec?.recitations?.[reciterId];
    return Boolean(recMeta && recMeta.downloadedAyahs > 0);
  }

  public async resolveAyahAudioUri(
    reciterId: string,
    surah: number,
    ayah: number
  ): Promise<string | null> {
    if (!this.hasDownloadedAudio(reciterId, surah)) return null;
    const cacheKey = makeAudioBlobKey(surah, reciterId, ayah);

    const isCap = await detectCapacitor();
    if (isCap) {
      try {
        const { Capacitor } = await import('@capacitor/core');
        const { Directory, Filesystem } = await import('@capacitor/filesystem');
        const relPath = makeNativeAudioRelPath(surah, reciterId, ayah);
        await Filesystem.stat({ path: relPath, directory: Directory.Data });
        const uriRes = await Filesystem.getUri({ path: relPath, directory: Directory.Data });
        return Capacitor.convertFileSrc(uriRes.uri);
      } catch {
        return null;
      }
    }

    const isTau = await detectTauri();
    if (isTau) {
      try {
        const { convertFileSrc } = await import('@tauri-apps/api/core');
        const { appDataDir, join } = await import('@tauri-apps/api/path');
        const { BaseDirectory, exists } = await import('@tauri-apps/plugin-fs');
        const relPath = makeNativeAudioRelPath(surah, reciterId, ayah);
        const ok = await exists(relPath, { baseDir: BaseDirectory.AppData });
        if (!ok) return null;
        const full = await join(await appDataDir(), relPath);
        return convertFileSrc(full);
      } catch {
        return null;
      }
    }

    const existingUrl = this.webObjectUrls.get(cacheKey);
    if (existingUrl) return existingUrl;
    try {
      const blob = await audioStore.getItem<Blob>(cacheKey);
      if (!blob) return null;
      const objUrl = URL.createObjectURL(blob);
      this.webObjectUrls.set(cacheKey, objUrl);
      return objUrl;
    } catch {
      return null;
    }
  }

  public async downloadSurahSelection(
    opts: SurahDownloadSelectionOptions
  ): Promise<{ ok: boolean; record: OfflineSurahRecord | null; cancelled?: boolean; error?: string }> {
    this.hydrate();
    const { meta, includeTranslation, translation, includeRecitation, reciter, signal, onProgress } = opts;
    const surah = meta.surah;
    const totalAyahs = Math.max(1, Number(meta.ayah_count) || 1);
    const totalSteps =
      1 + (includeTranslation && translation ? 1 : 0) + (includeRecitation && reciter ? totalAyahs : 0);

    let completedSteps = 0;
    let bytesDownloaded = 0;
    let downloadedAyahs = 0;

    const emit = (
      phase: SurahDownloadProgress['phase'],
      message: string,
      errorMessage?: string
    ) => {
      onProgress?.({
        surah,
        phase,
        message,
        completedSteps,
        totalSteps,
        downloadedAyahs,
        totalAyahs,
        bytesDownloaded,
        percent: Math.min(100, Math.round((completedSteps / Math.max(1, totalSteps)) * 100)),
        errorMessage,
      });
    };

    try {
      emit('preparing', `Preparing Surah ${meta.name_en}...`);

      // 1. Save Arabic text rows
      let bundledRows: CompactAyahRow[] | null = null;
      const existingArabic = await this.getStoredArabic(surah);
      let arabicContent = existingArabic;

      if (!arabicContent) {
        emit('surah', `Saving Surah ${meta.name_en} text...`);
        if (opts.loaders?.loadSurahRows) {
          bundledRows = await opts.loaders.loadSurahRows(surah);
        } else {
          const { loadFullQuranBundle } = await import('../../realCorpusService');
          const bundle = await loadFullQuranBundle();
          bundledRows = bundle.surahs.find((s) => s.surah === surah)?.ayahs ?? [];
        }
        if (!bundledRows || bundledRows.length === 0) {
          throw new Error(`Could not load verses for Surah ${meta.name_en}.`);
        }
        const strippedRows = bundledRows.map((r) => ({ a: r.a, j: r.j, s: r.s, ar: r.ar }));
        const arabicBytes = measureUtf8Bytes(strippedRows);
        arabicContent = {
          surah,
          meta,
          rows: strippedRows,
          bytes: arabicBytes,
          savedAt: Date.now(),
        };
        const aKey = makeArabicContentKey(surah);
        this.memoryArabic.set(aKey, arabicContent);
        await contentStore.setItem(aKey, arabicContent).catch(() => {});
        bytesDownloaded += arabicBytes;
      }

      completedSteps += 1;
      const now = Date.now();
      const prev = this.records[surah];
      const nextRecord: OfflineSurahRecord = {
        surah,
        meta,
        hasArabic: true,
        arabicBytes: arabicContent.bytes,
        translations: { ...(prev?.translations ?? {}) },
        recitations: { ...(prev?.recitations ?? {}) },
        totalBytes: 0,
        downloadedAt: prev?.downloadedAt ?? now,
        updatedAt: now,
      };
      nextRecord.totalBytes = computeRecordTotalBytes(nextRecord);
      this.records[surah] = nextRecord;
      this.persistMeta();

      if (signal?.aborted) {
        emit('cancelled', 'Download cancelled');
        return { ok: false, record: nextRecord, cancelled: true };
      }

      // 2. Save Translation (if selected)
      if (includeTranslation && translation) {
        emit('translation', `Saving ${translation.label}...`);
        let trRows: Record<number, string> = {};

        if (opts.loaders?.loadTranslationRows) {
          trRows = await opts.loaders.loadTranslationRows(translation.id, surah);
        } else {
          try {
            const { globalQuranLoader } = await import('../../../quran/globalLoader');
            trRows = await globalQuranLoader.loadTranslationSurah(translation.id, surah);
          } catch {
            trRows = {};
          }
          // Fallback to bundled Kanzul Iman UR/EN if offline or R2 unavailable
          if (
            Object.keys(trRows).length === 0 &&
            (translation.id === 'ur.kanzuliman' || translation.id === 'en.ahmedraza')
          ) {
            if (!bundledRows) {
              const { loadFullQuranBundle } = await import('../../realCorpusService');
              const bundle = await loadFullQuranBundle();
              bundledRows = bundle.surahs.find((s) => s.surah === surah)?.ayahs ?? [];
            }
            for (const row of bundledRows) {
              const text = translation.id === 'ur.kanzuliman' ? row.ur : row.en;
              if (text && text.trim()) trRows[row.a] = text.trim();
            }
          }
        }

        if (Object.keys(trRows).length === 0) {
          throw new Error(`Translation "${translation.label}" is unavailable right now.`);
        }

        const trBytes = measureUtf8Bytes(trRows);
        const trContent: StoredSurahTranslationContent = {
          surah,
          editionId: translation.id,
          label: translation.label,
          language: translation.lang,
          dir: translation.dir,
          rows: trRows,
          bytes: trBytes,
          savedAt: Date.now(),
        };
        const tKey = makeTranslationContentKey(surah, translation.id);
        this.memoryTranslations.set(tKey, trContent);
        await contentStore.setItem(tKey, trContent).catch(() => {});

        nextRecord.translations[translation.id] = {
          editionId: translation.id,
          label: translation.label,
          language: translation.lang,
          dir: translation.dir,
          bytes: trBytes,
          ayahCount: Object.keys(trRows).length,
          downloadedAt: Date.now(),
        };
        nextRecord.updatedAt = Date.now();
        nextRecord.totalBytes = computeRecordTotalBytes(nextRecord);
        this.records[surah] = { ...nextRecord };
        this.persistMeta();

        bytesDownloaded += trBytes;
        completedSteps += 1;
      }

      if (signal?.aborted) {
        emit('cancelled', 'Download cancelled');
        return { ok: false, record: nextRecord, cancelled: true };
      }

      // 3. Save Recitation Audio (if selected)
      if (includeRecitation && reciter) {
        const isNative = (await detectCapacitor()) || (await detectTauri());
        const existingRec = nextRecord.recitations[reciter.id];
        let recBytes = existingRec?.complete ? existingRec.bytes : 0;
        const resolveUrl =
          opts.loaders?.resolveAyahAudioUrl ??
          ((r: SurahDownloadReciterOption, s: number, a: number) => {
            const sss = String(s).padStart(3, '0');
            const aaa = String(a).padStart(3, '0');
            if (r.audioUrlTemplate) {
              return r.audioUrlTemplate
                .replace(/\{baseUrl\}/g, (opts.packBaseUrl || r.baseUrl || '').replace(/\/+$/, ''))
                .replace(/\{surah\}/g, String(s))
                .replace(/\{sss\}/g, sss)
                .replace(/\{ayah\}/g, String(a))
                .replace(/\{aaa\}/g, aaa)
                .replace(/\{reciterId\}/g, r.id);
            }
            return `${r.baseUrl.replace(/\/+$/, '')}/${sss}${aaa}.mp3`;
          });
        const fetchAudio = opts.loaders?.fetchAudioBytes ?? fetchAudioBytesDefault;

        emit('recitation', `Downloading ${reciter.label} (0/${totalAyahs})...`);

        const queue = Array.from({ length: totalAyahs }, (_, idx) => idx + 1);
        let cursor = 0;
        let firstError: Error | null = null;
        let completedRecAyahs = 0;
        let accumulatedBytes = 0;

        const worker = async () => {
          while (cursor < queue.length) {
            if (signal?.aborted || firstError) return;
            const ayah = queue[cursor++];
            try {
              // Skip re-downloading already cached web blobs when resuming
              if (!isNative && existingRec && !existingRec.complete) {
                const alreadySaved = await hasAudioBytesWeb(surah, reciter.id, ayah);
                if (alreadySaved) {
                  completedRecAyahs += 1;
                  downloadedAyahs = completedRecAyahs;
                  completedSteps += 1;
                  emit('recitation', `Downloading ${reciter.label} (${completedRecAyahs}/${totalAyahs})...`);
                  continue;
                }
              }
              const url = resolveUrl(reciter, surah, ayah);
              const bytes = await fetchAudio(url, signal);
              await saveAudioBytesCrossPlatform(surah, reciter.id, ayah, bytes);
              accumulatedBytes += bytes.byteLength;
              bytesDownloaded += bytes.byteLength;
              completedRecAyahs += 1;
              downloadedAyahs = completedRecAyahs;
              completedSteps += 1;
              emit('recitation', `Downloading ${reciter.label} (${completedRecAyahs}/${totalAyahs})...`);
            } catch (err) {
              if (signal?.aborted) return;
              firstError = err instanceof Error ? err : new Error(String(err));
              return;
            }
          }
        };

        await Promise.all(Array.from({ length: Math.min(3, queue.length) }, () => worker()));

        const totalRecBytes = existingRec?.complete && accumulatedBytes === 0 ? recBytes : (existingRec && !existingRec.complete ? (existingRec.bytes || 0) + accumulatedBytes : accumulatedBytes);

        if (completedRecAyahs > 0) {
          nextRecord.recitations[reciter.id] = {
            reciterId: reciter.id,
            label: reciter.label,
            downloadedAyahs: completedRecAyahs,
            totalAyahs,
            complete: completedRecAyahs >= totalAyahs,
            bytes: totalRecBytes,
            downloadedAt: Date.now(),
          };
          nextRecord.updatedAt = Date.now();
          nextRecord.totalBytes = computeRecordTotalBytes(nextRecord);
          this.records[surah] = { ...nextRecord };
          this.persistMeta();
        }

        if (signal?.aborted) {
          emit('cancelled', 'Download paused');
          return { ok: false, record: nextRecord, cancelled: true };
        }

        if (firstError) {
          throw firstError;
        }
      }

      emit('done', `Saved Surah ${meta.name_en} for offline access`);
      return { ok: true, record: this.records[surah] ?? nextRecord };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Download failed';
      emit('error', msg, msg);
      return { ok: false, record: this.records[surah] ?? null, error: msg };
    }
  }

  public async removeRecitation(surah: number, reciterId: string): Promise<void> {
    this.hydrate();
    const rec = this.records[surah];
    if (!rec || !rec.recitations[reciterId]) return;
    const totalAyahs = rec.recitations[reciterId].totalAyahs || rec.meta.ayah_count || 1;

    // Revoke any cached web object URLs for this surah+reciter
    const sss = String(surah).padStart(3, '0');
    const prefix = `audio:${sss}:${sanitizeSegment(reciterId)}:`;
    for (const [key, url] of Array.from(this.webObjectUrls.entries())) {
      if (key.startsWith(prefix)) {
        try {
          URL.revokeObjectURL(url);
        } catch {
          // ignore
        }
        this.webObjectUrls.delete(key);
      }
    }

    await removeAudioForReciterCrossPlatform(surah, reciterId, totalAyahs);
    const nextRec: OfflineSurahRecord = {
      ...rec,
      recitations: { ...rec.recitations },
      updatedAt: Date.now(),
    };
    delete nextRec.recitations[reciterId];
    nextRec.totalBytes = computeRecordTotalBytes(nextRec);
    this.records[surah] = nextRec;
    this.persistMeta();
  }

  public async removeTranslation(surah: number, editionId: string): Promise<void> {
    this.hydrate();
    const rec = this.records[surah];
    if (!rec || !rec.translations[editionId]) return;
    const key = makeTranslationContentKey(surah, editionId);
    this.memoryTranslations.delete(key);
    await contentStore.removeItem(key).catch(() => {});

    const nextRec: OfflineSurahRecord = {
      ...rec,
      translations: { ...rec.translations },
      updatedAt: Date.now(),
    };
    delete nextRec.translations[editionId];
    nextRec.totalBytes = computeRecordTotalBytes(nextRec);
    this.records[surah] = nextRec;
    this.persistMeta();
  }

  public async removeSurah(surah: number): Promise<void> {
    this.hydrate();
    const rec = this.records[surah];
    if (!rec) return;

    // Remove Arabic text
    const aKey = makeArabicContentKey(surah);
    this.memoryArabic.delete(aKey);
    await contentStore.removeItem(aKey).catch(() => {});

    // Remove all translations
    for (const edId of Object.keys(rec.translations)) {
      const tKey = makeTranslationContentKey(surah, edId);
      this.memoryTranslations.delete(tKey);
      await contentStore.removeItem(tKey).catch(() => {});
    }

    // Remove all recitations
    for (const [recId, rMeta] of Object.entries(rec.recitations)) {
      const sss = String(surah).padStart(3, '0');
      const prefix = `audio:${sss}:${sanitizeSegment(recId)}:`;
      for (const [key, url] of Array.from(this.webObjectUrls.entries())) {
        if (key.startsWith(prefix)) {
          try {
            URL.revokeObjectURL(url);
          } catch {
            // ignore
          }
          this.webObjectUrls.delete(key);
        }
      }
      await removeAudioForReciterCrossPlatform(surah, recId, rMeta.totalAyahs || rec.meta.ayah_count || 1);
    }

    delete this.records[surah];
    this.persistMeta();
  }

  /** Reset in-memory state (used by unit tests). */
  public __resetForTests(): void {
    this.records = {};
    this.memoryArabic.clear();
    this.memoryTranslations.clear();
    this.webObjectUrls.clear();
    memoryAudioFallback.clear();
    this.hydrated = true;
    const list = this.getAllSurahs();
    this.listeners.forEach((fn) => fn(list));
  }
}

export const surahOfflineStore = new SurahOfflineStoreService();
