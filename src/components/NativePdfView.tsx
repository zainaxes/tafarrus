import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { SolarIcon } from './icons/SolarIcons';
import { isRtlText } from '../constants/encoreTheme';
import { getResolvedPalette, LAWAIH_TOKENS } from '../theme/tokens';

interface NativePdfViewProps {
  uri: string;
  page: number;
  theme: 'dark' | 'sepia' | 'light';
  zoom?: number;
  fitModeOverride?: 'width' | 'page';
  hideInternalToolbar?: boolean;
  title: string;
  onLoadComplete: (numPages: number) => void;
  onPageChanged: (page: number, numPages: number) => void;
}

interface OutlineNode {
  title: string;
  pageNumber: number | null;
}

function normalizeSearchableText(input: string): string {
  return String(input || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f\u064B-\u065F\u0670\u06D6-\u06ED]/g, '')
    .replace(/[إأآٱ]/g, 'ا')
    .replace(/[يىئ]/g, 'ی')
    .replace(/[ك]/g, 'ک')
    .replace(/[ةهہ]/g, 'ہ')
    .toLowerCase();
}

/**
 * Verify rendered PDF canvas is not completely uniform/blank.
 * Returns true when non-uniform ink/paper pixels are detected.
 */
function hasNonBlankCanvasPixels(ctx: CanvasRenderingContext2D, width: number, height: number): boolean {
  if (width <= 0 || height <= 0) return false;
  try {
    const sampleW = Math.min(width, 320);
    const sampleH = Math.min(height, 320);
    const offsetX = Math.max(0, Math.floor((width - sampleW) / 2));
    const offsetY = Math.max(0, Math.floor((height - sampleH) / 2));
    const d = ctx.getImageData(offsetX, offsetY, sampleW, sampleH).data;
    if (d.length < 4) return false;
    const r0 = d[0];
    const g0 = d[1];
    const b0 = d[2];
    let diffCount = 0;
    for (let i = 0; i < d.length; i += 16) {
      if (Math.abs(d[i] - r0) > 8 || Math.abs(d[i + 1] - g0) > 8 || Math.abs(d[i + 2] - b0) > 8) {
        diffCount += 1;
        if (diffCount >= 12) return true;
      }
    }
    return false;
  } catch {
    return true;
  }
}

interface ArchiveBookReaderMeta {
  server: string;
  dir: string;
  identifier: string;
  zipPath: string;
  filePrefix: string;
  pageCount: number;
}

function buildArchiveBookReaderPageUrl(meta: ArchiveBookReaderMeta, oneBasedPage: number): string {
  const leafIndex = Math.max(0, oneBasedPage - 1);
  const padded = String(leafIndex).padStart(4, '0');
  const raw = `https://${meta.server}/BookReader/BookReaderImages.php?zip=${encodeURIComponent(meta.zipPath)}&file=${encodeURIComponent(`${meta.filePrefix}${padded}.jp2`)}&id=${encodeURIComponent(meta.identifier)}&scale=2&rotate=0`;
  return `/api/img?url=${encodeURIComponent(raw)}`;
}

export const NativePdfView: React.FC<NativePdfViewProps> = ({
  uri,
  page,
  theme,
  zoom = 1,
  fitModeOverride,
  hideInternalToolbar = false,
  title,
  onLoadComplete,
  onPageChanged,
}) => {
  const isBlobOrLocal = uri.startsWith('blob:') || uri.startsWith('/');
  const isExternalHttp = uri.startsWith('http://') || uri.startsWith('https://');
  const isArchiveOrgDownload =
    isExternalHttp && /^https?:\/\/(?:[^/]+\.)?archive\.org\/download\//i.test(uri);
  const proxiedPdfUrl = isExternalHttp
    ? `/api/media?url=${encodeURIComponent(uri)}`
    : uri;

  const [pdfDoc, setPdfDoc] = useState<any>(null);
  const [archiveReader, setArchiveReader] = useState<ArchiveBookReaderMeta | null>(null);
  const [archiveModeActive, setArchiveModeActive] = useState<boolean>(false);
  const [numPages, setNumPages] = useState<number>(0);
  const [loadingDoc, setLoadingDoc] = useState<boolean>(true);
  const [loadingStatus, setLoadingStatus] = useState<string>('Loading book…');
  const [loadProgressPct, setLoadProgressPct] = useState<number | null>(null);
  const [showSlowFallbackBar, setShowSlowFallbackBar] = useState<boolean>(false);
  const [reloadAttempt, setReloadAttempt] = useState<number>(0);
  const [renderingPage, setRenderingPage] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pageRenderError, setPageRenderError] = useState<string | null>(null);
  const [pageRetryTick, setPageRetryTick] = useState<number>(0);
  const [internalFitMode, setFitMode] = useState<'width' | 'page'>('width');
  const fitMode = fitModeOverride ?? internalFitMode;
  const [spreadMode, setSpreadMode] = useState<'single' | 'spread'>('single');
  const [rtlOrder, setRtlOrder] = useState<boolean>(() => isRtlText(title));

  // Drawer panels: Outline (TOC), Thumbnails, In-Book Search
  const [drawerMode, setDrawerMode] = useState<'none' | 'outline' | 'thumbs' | 'search'>('none');
  const [outline, setOutline] = useState<OutlineNode[]>([]);
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [searching, setSearching] = useState<boolean>(false);
  const [searchResults, setSearchResults] = useState<Array<{ page: number; snippet: string }>>([]);
  const [scannedBookDetected, setScannedBookDetected] = useState<boolean>(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const [stageSize, setStageSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const primaryCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const secondaryCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const renderTaskRef = useRef<any>(null);
  const renderTask2Ref = useRef<any>(null);
  const archivePrefetchRef = useRef<Promise<ArchiveBookReaderMeta | null> | null>(null);

  // Recompute PDF canvas scale cleanly whenever Contents/Pages drawer opens/closes or viewport resizes
  useEffect(() => {
    const el = stageRef.current;
    if (Platform.OS !== 'web' || !el) return;
    const sync = () => {
      const w = Math.floor(el.clientWidth);
      const h = Math.floor(el.clientHeight);
      if (w > 0 && h > 0) {
        setStageSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
      }
    };
    sync();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(sync);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', sync);
    return () => window.removeEventListener('resize', sync);
  }, [drawerMode, spreadMode]);

  useEffect(() => {
    setRtlOrder(isRtlText(title));
  }, [title]);

  // 1. Load PDF document via PDF.js streaming with activity-aware stall watchdog,
  //    Archive.org BookReader fallback for ultra-large (>120 MB) volumes, and safe direct-stream fallback <=120 MB.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    let cancelled = false;
    let loadedDoc: any = null;
    let activeTask: any = null;
    const abortCtrl = new AbortController();

    setLoadingDoc(true);
    setLoadingStatus('Loading book…');
    setLoadProgressPct(null);
    setShowSlowFallbackBar(false);
    setLoadError(null);
    setPageRenderError(null);
    setPdfDoc(null);
    setArchiveReader(null);
    setArchiveModeActive(false);
    setNumPages(0);
    setOutline([]);
    setSearchResults([]);
    setScannedBookDetected(false);

    const slowHintTimer = setTimeout(() => {
      if (!cancelled) setShowSlowFallbackBar(true);
    }, 5500);

    // Pre-resolve Archive.org BookReader page-image manifest in parallel so ultra-large volumes (>120 MB)
    // can seamlessly switch to instant per-page image streaming without waiting on giant XRef trees.
    const metaPromise: Promise<ArchiveBookReaderMeta | null> = isArchiveOrgDownload
      ? fetch(`/api/archive-book?url=${encodeURIComponent(uri)}`, { credentials: 'omit' })
          .then((r) => (r.ok ? r.json() : null))
          .then((data) => {
            const br = data?.bookReader;
            if (br && br.server && br.dir && br.zipPath && br.filePrefix) {
              const meta: ArchiveBookReaderMeta = {
                server: String(br.server),
                dir: String(br.dir),
                identifier: String(br.identifier),
                zipPath: String(br.zipPath),
                filePrefix: String(br.filePrefix),
                pageCount: Math.max(0, Number(br.pageCount || 0)),
              };
              if (!cancelled) setArchiveReader(meta);
              return meta;
            }
            return null;
          })
          .catch(() => null)
      : Promise.resolve(null);
    archivePrefetchRef.current = metaPromise;

    const loadWithTimeout = <T,>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> =>
      new Promise<T>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(label)), timeoutMs);
        promise.then(
          (val) => {
            clearTimeout(timer);
            resolve(val);
          },
          (err) => {
            clearTimeout(timer);
            reject(err);
          }
        );
      });

    const loadWithActivityWatchdog = <T,>(
      task: any,
      inactivityMs: number,
      maxTotalMs: number,
      label: string
    ): Promise<T> =>
      new Promise<T>((resolve, reject) => {
        let settled = false;
        let idleTimer: ReturnType<typeof setTimeout> | null = null;
        const finishErr = (err: Error) => {
          if (settled) return;
          settled = true;
          if (idleTimer) clearTimeout(idleTimer);
          clearTimeout(hardTimer);
          reject(err);
        };
        let lastProgressAt = Date.now();
        let knownTotalBytes = 0;
        const resetIdle = () => {
          if (settled) return;
          lastProgressAt = Date.now();
          if (idleTimer) clearTimeout(idleTimer);
          idleTimer = setTimeout(() => finishErr(new Error(label)), inactivityMs);
        };
        const hardTimer = setTimeout(
          () => finishErr(new Error('PDF stream exceeded max wait budget')),
          maxTotalMs
        );
        resetIdle();

        task.onProgress = (progress: { loaded?: number; total?: number }) => {
          if (cancelled || settled) return;
          resetIdle();
          const loadedBytes = Number(progress?.loaded || 0);
          const totalBytes = Number(progress?.total || 0);
          if (totalBytes > 0) knownTotalBytes = totalBytes;
          if (totalBytes > 0 && loadedBytes >= 0) {
            const pct = Math.max(1, Math.min(99, Math.round((loadedBytes / totalBytes) * 100)));
            setLoadProgressPct(pct);
            setLoadingStatus(`Loading book… ${pct}%`);
          } else if (loadedBytes > 0) {
            const mb = (loadedBytes / (1024 * 1024)).toFixed(1);
            setLoadingStatus(`Loading book… ${mb} MB`);
          }
        };

        Promise.resolve(task.promise).then(
          (val) => {
            if (settled) return;
            settled = true;
            if (idleTimer) clearTimeout(idleTimer);
            clearTimeout(hardTimer);
            resolve(val as T);
          },
          (err) => {
            finishErr(err instanceof Error ? err : new Error(String(err || label)));
          }
        );
      });

    const activateArchivePageMode = (meta: ArchiveBookReaderMeta): boolean => {
      if (cancelled) return false;
      const estimatedPages = meta.pageCount > 0 ? meta.pageCount : 120;
      setArchiveReader(meta);
      setArchiveModeActive(true);
      setScannedBookDetected(true);
      setNumPages(estimatedPages);
      onLoadComplete(estimatedPages);
      setLoadingDoc(false);
      setShowSlowFallbackBar(false);
      setLoadError(null);
      return true;
    };

    (async () => {
      try {
        const pdfjsLib: any = await import('pdfjs-dist');
        if (pdfjsLib.GlobalWorkerOptions) {
          pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdfjs/6.5.438/pdf.worker.min.mjs';
        }

        // Default to instant range-streamed Fast page mode on Archive.org volumes so page 1 renders immediately
        // without stalling at 1-2% on giant non-linearized XRef tables.
        let autoSwitchedToArchive = false;
        let autoSwitchTimer: ReturnType<typeof setTimeout> | null = null;
        if (isArchiveOrgDownload) {
          const fastMeta = await Promise.race([
            metaPromise,
            new Promise<null>((resolve) => setTimeout(() => resolve(null), 3500)),
          ]);
          if (fastMeta && !cancelled && activateArchivePageMode(fastMeta)) {
            return;
          }
        }
        try {
          const rangeTask = pdfjsLib.getDocument({
            url: proxiedPdfUrl,
            cMapUrl: '/pdfjs/6.5.438/cmaps/',
            cMapPacked: true,
            standardFontDataUrl: '/pdfjs/6.5.438/standard_fonts/',
            wasmUrl: '/pdfjs/6.5.438/wasm/',
            disableAutoFetch: true,
            disableStream: false,
            disableRange: false,
            rangeChunkSize: isExternalHttp ? 1048576 : 262144,
            withCredentials: false,
          });
          activeTask = rangeTask;

          if (isArchiveOrgDownload) {
            const checkAutoSwitch = async () => {
              if (cancelled || loadedDoc) return;
              const meta = await metaPromise;
              if (meta && !cancelled && !loadedDoc) {
                autoSwitchedToArchive = true;
                activateArchivePageMode(meta);
                Promise.resolve(rangeTask?.promise)
                  .then((doc) => doc?.destroy?.())
                  .catch(() => {});
              }
            };
            autoSwitchTimer = setTimeout(() => {
              void checkAutoSwitch();
            }, 4000);
          }

          loadedDoc = await loadWithActivityWatchdog(
            rangeTask,
            35000,
            180000,
            'PDF stream timed out (>35s)'
          );
          if (autoSwitchTimer) clearTimeout(autoSwitchTimer);
        } catch (rangeErr) {
          if (autoSwitchTimer) clearTimeout(autoSwitchTimer);
          if (cancelled || autoSwitchedToArchive) return;
          try {
            Promise.resolve(activeTask?.promise).catch(() => {});
            Promise.resolve(activeTask?.destroy?.()).catch(() => {});
          } catch {
            // ignore cleanup
          }

          // Check if an ultra-large Archive.org book can open instantaneously via BookReader page images
          const meta = await metaPromise;
          if (meta && !cancelled && activateArchivePageMode(meta)) {
            return;
          }

          // Attempt 2: Automatic fallback to direct full-stream fetch via /api/media?url=... (guarded at <=120 MB)
          setLoadingStatus('Switching to direct PDF stream…');
          setShowSlowFallbackBar(true);

          const fetchTimer = setTimeout(() => abortCtrl.abort(), 35000);
          let pdfBytes: Uint8Array;
          try {
            const resp = await fetch(proxiedPdfUrl, {
              signal: abortCtrl.signal,
              credentials: 'omit',
            });
            if (!resp.ok) {
              throw new Error(`Direct PDF stream returned HTTP ${resp.status}`);
            }
            const contentLength = Number(resp.headers.get('content-length') || 0);
            if (contentLength > 120 * 1024 * 1024) {
              abortCtrl.abort();
              throw new Error(
                `This volume (${Math.round(contentLength / (1024 * 1024))} MB) is too large for in-browser full buffering. Use "Open PDF directly" or "Download".`
              );
            }
            const buf = await resp.arrayBuffer();
            if (!buf || buf.byteLength < 64) {
              throw new Error('Received empty PDF response');
            }
            pdfBytes = new Uint8Array(buf);
          } finally {
            clearTimeout(fetchTimer);
          }

          if (cancelled) return;
          const directTask = pdfjsLib.getDocument({
            data: pdfBytes,
            cMapUrl: '/pdfjs/6.5.438/cmaps/',
            cMapPacked: true,
            standardFontDataUrl: '/pdfjs/6.5.438/standard_fonts/',
            wasmUrl: '/pdfjs/6.5.438/wasm/',
            disableAutoFetch: false,
            disableStream: true,
          });
          activeTask = directTask;
          loadedDoc = await loadWithTimeout(
            directTask.promise,
            15000,
            rangeErr instanceof Error ? rangeErr.message : 'Could not parse PDF stream'
          );
        }

        if (cancelled || autoSwitchedToArchive) {
          loadedDoc?.destroy?.();
          return;
        }

        setPdfDoc(loadedDoc);
        setNumPages(loadedDoc.numPages);
        onLoadComplete(loadedDoc.numPages);
        setLoadingDoc(false);
        setShowSlowFallbackBar(false);

        // Extract Outline / Table of Contents asynchronously
        try {
          const rawOutline = await loadedDoc.getOutline();
          if (!cancelled && Array.isArray(rawOutline) && rawOutline.length > 0) {
            const parsed: OutlineNode[] = [];
            const walk = async (items: any[], depth = 0) => {
              for (const item of items) {
                if (parsed.length >= 120) break;
                let destPage: number | null = null;
                try {
                  let dest = item.dest;
                  if (typeof dest === 'string') {
                    dest = await loadedDoc.getDestination(dest);
                  }
                  if (Array.isArray(dest) && dest[0]) {
                    const idx = await loadedDoc.getPageIndex(dest[0]);
                    destPage = idx + 1;
                  }
                } catch {
                  destPage = null;
                }
                parsed.push({
                  title: `${'  '.repeat(Math.min(depth, 2))}${String(item.title || '').trim()}`,
                  pageNumber: destPage,
                });
                if (Array.isArray(item.items) && item.items.length > 0) {
                  await walk(item.items, depth + 1);
                }
              }
            };
            await walk(rawOutline);
            if (!cancelled) setOutline(parsed);
          }
        } catch {
          // Outline optional
        }
      } catch (err: any) {
        if (!cancelled) {
          const msg =
            err?.name === 'AbortError'
              ? 'This volume took too long to stream over the current connection. You can retry or open the direct PDF below.'
              : err?.message ||
                'Unable to stream this PDF right now. You can retry or open the direct PDF below.';
          setLoadError(msg);
          setLoadingDoc(false);
        }
      }
    })();

    return () => {
      cancelled = true;
      clearTimeout(slowHintTimer);
      try {
        abortCtrl.abort();
        renderTaskRef.current?.cancel?.();
        renderTask2Ref.current?.cancel?.();
        Promise.resolve(activeTask?.promise).catch(() => {});
        Promise.resolve(activeTask?.destroy?.()).catch(() => {});
        Promise.resolve(loadedDoc?.destroy?.()).catch(() => {});
      } catch {
        // Ignore cleanup errors
      }
    };
  }, [proxiedPdfUrl, reloadAttempt]);

  // 2. Render active page (and companion page in two-page spread mode) onto high-DPI canvas
  const renderPageToCanvas = useCallback(
    async (
      doc: any,
      pageNum: number,
      canvas: HTMLCanvasElement | null,
      taskSlot: React.MutableRefObject<any>,
      isSpread: boolean
    ) => {
      if (!doc || !canvas || pageNum < 1 || pageNum > doc.numPages) return;
      try {
        taskSlot.current?.cancel?.();
      } catch {
        // Ignore previous cancellation
      }
      const pdfPage = await doc.getPage(pageNum);
      const baseViewport = pdfPage.getViewport({ scale: 1 });
      const stageWidth = Math.max(300, (stageRef.current?.clientWidth || 820) - (isSpread ? 48 : 32));
      const stageHeight = Math.max(420, (stageRef.current?.clientHeight || 720) - 32);

      const targetW = isSpread ? Math.floor((stageWidth - 16) / 2) : Math.min(stageWidth, 880);
      const fitScale =
        fitMode === 'page'
          ? Math.min(targetW / baseViewport.width, stageHeight / baseViewport.height)
          : targetW / baseViewport.width;
      const cssScale = Math.max(0.45, fitScale * zoom);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      const viewport = pdfPage.getViewport({ scale: cssScale });
      const pixelW = Math.max(1, Math.floor(viewport.width * dpr));
      const pixelH = Math.max(1, Math.floor(viewport.height * dpr));
      canvas.width = pixelW;
      canvas.height = pixelH;
      canvas.style.width = `${Math.floor(viewport.width)}px`;
      canvas.style.height = `${Math.floor(viewport.height)}px`;

      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) {
        throw new Error('Canvas 2D context unavailable');
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, viewport.width, viewport.height);

      const task = pdfPage.render({
        canvas,
        canvasContext: ctx,
        viewport,
        transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
      });
      taskSlot.current = task;

      await Promise.race([
        task.promise,
        new Promise<never>((_, reject) =>
          setTimeout(() => {
            try {
              task.cancel?.();
            } catch {
              // ignore cancel errors on timeout
            }
            reject(new Error('Unable to render page'));
          }, 10000)
        ),
      ]);

      // Verify canvas actually painted ink or visible page content rather than staying empty
      if (!hasNonBlankCanvasPixels(ctx, pixelW, pixelH) && pageNum === 1) {
        throw new Error('Unable to render page');
      }
    },
    [fitMode, zoom]
  );

  const renderArchivePageToCanvas = useCallback(
    async (
      meta: ArchiveBookReaderMeta,
      pageNum: number,
      canvas: HTMLCanvasElement | null,
      isSpread: boolean
    ) => {
      if (!meta || !canvas || pageNum < 1) return;
      const imgUrl = buildArchiveBookReaderPageUrl(meta, pageNum);
      const img = new Image();
      img.crossOrigin = 'anonymous';
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Unable to render page')), 10000);
        img.onload = () => {
          clearTimeout(timer);
          resolve();
        };
        img.onerror = () => {
          clearTimeout(timer);
          reject(new Error('Unable to render page'));
        };
        img.src = imgUrl;
      });

      const stageWidth = Math.max(300, (stageRef.current?.clientWidth || 820) - (isSpread ? 48 : 32));
      const stageHeight = Math.max(420, (stageRef.current?.clientHeight || 720) - 32);
      const targetW = isSpread ? Math.floor((stageWidth - 16) / 2) : Math.min(stageWidth, 880);
      const natW = Math.max(1, img.naturalWidth || 800);
      const natH = Math.max(1, img.naturalHeight || 1100);
      const fitScale =
        fitMode === 'page'
          ? Math.min(targetW / natW, stageHeight / natH)
          : targetW / natW;
      const cssScale = Math.max(0.45, fitScale * zoom);
      const cssW = Math.floor(natW * cssScale);
      const cssH = Math.floor(natH * cssScale);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      canvas.width = Math.max(1, Math.floor(cssW * dpr));
      canvas.height = Math.max(1, Math.floor(cssH * dpr));
      canvas.style.width = `${cssW}px`;
      canvas.style.height = `${cssH}px`;

      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) {
        throw new Error('Canvas 2D context unavailable');
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, cssW, cssH);
      ctx.drawImage(img, 0, 0, cssW, cssH);
    },
    [fitMode, zoom]
  );

  useEffect(() => {
    if (Platform.OS !== 'web' || numPages <= 0) return;
    if (!pdfDoc && !(archiveModeActive && archiveReader)) return;
    let cancelled = false;
    const clampedPage = Math.max(1, Math.min(numPages, page));
    const showSpread = spreadMode === 'spread' && clampedPage + 1 <= numPages;

    setRenderingPage(true);
    setPageRenderError(null);
    (async () => {
      try {
        if (pdfDoc) {
          await renderPageToCanvas(pdfDoc, clampedPage, primaryCanvasRef.current, renderTaskRef, showSpread);
          if (!cancelled && showSpread && secondaryCanvasRef.current) {
            await renderPageToCanvas(
              pdfDoc,
              clampedPage + 1,
              secondaryCanvasRef.current,
              renderTask2Ref,
              true
            );
          }
        } else if (archiveModeActive && archiveReader) {
          await renderArchivePageToCanvas(archiveReader, clampedPage, primaryCanvasRef.current, showSpread);
          if (!cancelled && showSpread && secondaryCanvasRef.current) {
            await renderArchivePageToCanvas(archiveReader, clampedPage + 1, secondaryCanvasRef.current, true);
          }
        }
      } catch (e: any) {
        if (!cancelled && e?.name !== 'RenderingCancelledException') {
          setPageRenderError(e?.message || 'Unable to render page');
        }
      } finally {
        if (!cancelled) setRenderingPage(false);
      }
    })();

    return () => {
      cancelled = true;
      try {
        renderTaskRef.current?.cancel?.();
        renderTask2Ref.current?.cancel?.();
      } catch {
        // Ignore cancellation errors on unmount/page change
      }
    };
  }, [pdfDoc, archiveModeActive, archiveReader, numPages, page, spreadMode, stageSize.w, stageSize.h, pageRetryTick, renderPageToCanvas, renderArchivePageToCanvas]);

  // 3. In-book text search (with Arabic/Urdu normalization & scanned manuscript detection)
  const runInBookSearch = useCallback(async () => {
    if (!pdfDoc || !searchTerm.trim()) {
      setSearchResults([]);
      return;
    }
    setSearching(true);
    setSearchResults([]);
    setScannedBookDetected(false);

    const needle = normalizeSearchableText(searchTerm.trim());
    const hits: Array<{ page: number; snippet: string }> = [];
    const scanLimit = Math.min(pdfDoc.numPages, 120);
    let pagesWithText = 0;

    for (let p = 1; p <= scanLimit; p += 1) {
      try {
        const pg = await pdfDoc.getPage(p);
        const content = await pg.getTextContent();
        const rawText = (content.items || [])
          .map((it: any) => (typeof it.str === 'string' ? it.str : ''))
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim();
        if (rawText.length >= 12) {
          pagesWithText += 1;
          const norm = normalizeSearchableText(rawText);
          const idx = norm.indexOf(needle);
          if (idx >= 0) {
            const start = Math.max(0, idx - 32);
            const snippet = rawText.slice(start, start + 110);
            hits.push({ page: p, snippet });
            if (hits.length >= 40) break;
          }
        }
      } catch {
        // Continue scanning
      }
    }

    if (pagesWithText === 0) {
      setScannedBookDetected(true);
    }
    setSearchResults(hits);
    setSearching(false);
  }, [pdfDoc, searchTerm]);

  if (Platform.OS !== 'web') {
    return <View style={styles.wrap} />;
  }

  const readerPal = getResolvedPalette(theme === 'dark' ? 'dark' : 'light');
  const fg = readerPal.textPrimary;
  const muted = readerPal.textSecondary;
  const panelBg = theme === 'sepia' ? '#E2E2E2' : readerPal.bgSurface;
  const borderCol = readerPal.borderSubtle;
  const activeBg = readerPal.accentPrimary;
  const activeFg = readerPal.accentOnPrimary;
  const showSpread = spreadMode === 'spread' && page + 1 <= numPages;

  return (
    <div
      style={{
        position: 'relative',
        flex: 1,
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        minHeight: 0,
      }}
    >
      {/* Single Borderless Dark-Glass Floating Toolbar */}
      {!hideInternalToolbar ? (
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
          padding: '6px 8px 10px',
        }}
      >
        <div
          style={{
            display: 'inline-flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: 4,
            padding: '4px 10px',
            borderRadius: 9999,
            backgroundColor: theme === 'dark' ? '#1A1A1A' : panelBg,
            boxShadow: '0 8px 24px rgba(0, 0, 0, 0.35)',
          }}
        >
          <button
            type="button"
            className="taffarus-pdf-tool-btn"
            onClick={() => setDrawerMode((m) => (m === 'outline' ? 'none' : 'outline'))}
            aria-expanded={drawerMode === 'outline'}
            aria-label="Table of contents"
            title={`Contents${outline.length > 0 ? ` (${outline.length})` : ''}`}
            style={{
              height: 30,
              padding: '0 10px',
              borderRadius: 9999,
              border: 'none',
              backgroundColor: drawerMode === 'outline' ? activeBg : 'transparent',
              color: drawerMode === 'outline' ? activeFg : fg,
              fontSize: 12,
              fontWeight: 600,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
            }}
          >
            <SolarIcon
              name="list"
              weight={drawerMode === 'outline' ? 'BoldDuotone' : 'LineDuotone'}
              size={15}
              color={drawerMode === 'outline' ? activeFg : fg}
            />
            <span>Contents{outline.length > 0 ? ` (${outline.length})` : ''}</span>
          </button>

          <button
            type="button"
            className="taffarus-pdf-tool-btn"
            onClick={() => setDrawerMode((m) => (m === 'thumbs' ? 'none' : 'thumbs'))}
            aria-expanded={drawerMode === 'thumbs'}
            aria-label="Pages"
            title="Pages"
            style={{
              height: 30,
              padding: '0 10px',
              borderRadius: 9999,
              border: 'none',
              backgroundColor: drawerMode === 'thumbs' ? activeBg : 'transparent',
              color: drawerMode === 'thumbs' ? activeFg : fg,
              fontSize: 12,
              fontWeight: 600,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
            }}
          >
            <SolarIcon
              name="pages"
              weight={drawerMode === 'thumbs' ? 'BoldDuotone' : 'LineDuotone'}
              size={15}
              color={drawerMode === 'thumbs' ? activeFg : fg}
            />
            <span>Pages</span>
          </button>

          <button
            type="button"
            className="taffarus-pdf-tool-btn"
            onClick={() => setDrawerMode((m) => (m === 'search' ? 'none' : 'search'))}
            aria-expanded={drawerMode === 'search'}
            aria-label="Find in book"
            title="Find in book"
            style={{
              height: 30,
              padding: '0 10px',
              borderRadius: 9999,
              border: 'none',
              backgroundColor: drawerMode === 'search' ? activeBg : 'transparent',
              color: drawerMode === 'search' ? activeFg : fg,
              fontSize: 12,
              fontWeight: 600,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
            }}
          >
            <SolarIcon
              name="search"
              weight={drawerMode === 'search' ? 'BoldDuotone' : 'LineDuotone'}
              size={15}
              color={drawerMode === 'search' ? activeFg : fg}
            />
            <span>Find</span>
          </button>

          <span aria-hidden="true" style={{ width: 1, height: 16, backgroundColor: 'rgba(255,255,255,0.12)', marginInline: 2 }} />

          <button
            type="button"
            className="taffarus-pdf-tool-btn"
            onClick={() => setFitMode((m) => (m === 'width' ? 'page' : 'width'))}
            aria-label={fitMode === 'width' ? 'Fit page height' : 'Fit width'}
            title={fitMode === 'width' ? 'Fit width (click for full page)' : 'Fit page (click for full width)'}
            style={{
              height: 30,
              padding: '0 10px',
              borderRadius: 9999,
              border: 'none',
              backgroundColor: 'transparent',
              color: fg,
              fontSize: 12,
              fontWeight: 600,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
            }}
          >
            <SolarIcon name="full-screen" weight="LineDuotone" size={14} color={fg} />
            <span>{fitMode === 'width' ? 'Fit width' : 'Fit page'}</span>
          </button>

          <button
            type="button"
            className="taffarus-pdf-tool-btn"
            onClick={() => setSpreadMode((s) => (s === 'single' ? 'spread' : 'single'))}
            aria-label={spreadMode === 'spread' ? 'Switch to single page' : 'Switch to two-page spread'}
            title={spreadMode === 'spread' ? '2-page spread' : 'Single page'}
            style={{
              height: 30,
              padding: '0 10px',
              borderRadius: 9999,
              border: 'none',
              backgroundColor: spreadMode === 'spread' ? activeBg : 'transparent',
              color: spreadMode === 'spread' ? activeFg : fg,
              fontSize: 12,
              fontWeight: 600,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
            }}
          >
            <SolarIcon
              name="book"
              weight={spreadMode === 'spread' ? 'BoldDuotone' : 'LineDuotone'}
              size={14}
              color={spreadMode === 'spread' ? activeFg : fg}
            />
            <span>{spreadMode === 'spread' ? 'Spread' : 'Single'}</span>
          </button>

          {spreadMode === 'spread' ? (
            <button
              type="button"
              className="taffarus-pdf-tool-btn"
              onClick={() => setRtlOrder((v) => !v)}
              title="Toggle Arabic/Urdu right-to-left spread order"
              style={{
                height: 30,
                padding: '0 10px',
                borderRadius: 9999,
                border: 'none',
                backgroundColor: 'transparent',
                color: fg,
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              {rtlOrder ? 'RTL' : 'LTR'}
            </button>
          ) : null}

          {!isBlobOrLocal ? (
            <a
              href={proxiedPdfUrl}
              download={`${title.replace(/[^a-z0-9-_ ]/gi, '').trim() || 'taffarus-book'}.pdf`}
              title="Download PDF"
              aria-label="Download PDF"
              className="taffarus-pdf-tool-btn"
              style={{
                height: 30,
                padding: '0 10px',
                borderRadius: 9999,
                color: fg,
                fontSize: 12,
                fontWeight: 600,
                textDecoration: 'none',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
              }}
            >
              <SolarIcon name="download" weight="LineDuotone" size={14} color={fg} />
              <span>PDF</span>
            </a>
          ) : null}
        </div>
      </div>
      ) : null}

      {/* Main Split Area: Optional Drawer + PDF.js Canvas Stage */}
      <div
        style={{
          flex: 1,
          minHeight: 0,
          display: 'flex',
          gap: 12,
          overflow: 'hidden',
        }}
      >
        {drawerMode !== 'none' ? (
          <aside
            aria-label="Book navigation panel"
            className="taffarus-pdf-stage"
            style={{
              width: drawerMode === 'search' ? 324 : 268,
              maxWidth: '82vw',
              backgroundColor: theme === 'dark' ? '#181818' : panelBg,
              border: 'none',
              borderRadius: 12,
              padding: 12,
              overflowY: 'auto',
              flexShrink: 0,
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ color: fg, fontSize: 13, fontWeight: 600 }}>
                {drawerMode === 'outline'
                  ? 'Table of contents'
                  : drawerMode === 'thumbs'
                  ? numPages > 0
                    ? `Pages (${numPages})`
                    : 'Pages'
                  : 'Search in book'}
              </span>
              <button
                type="button"
                aria-label="Close panel"
                onClick={() => setDrawerMode('none')}
                style={{
                  background: 'transparent',
                  border: 'none',
                  cursor: 'pointer',
                  padding: 4,
                  display: 'flex',
                }}
              >
                <SolarIcon name="close" weight="LineDuotone" size={16} color={muted} />
              </button>
            </div>

            {drawerMode === 'outline' ? (
              outline.length === 0 ? (
                <div style={{ color: muted, fontSize: 13 }}>
                  No outline
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {outline.map((item, idx) => (
                    <button
                      key={idx}
                      type="button"
                      disabled={!item.pageNumber}
                      onClick={() => {
                        if (item.pageNumber) {
                          onPageChanged(item.pageNumber, numPages);
                        }
                      }}
                      dir="auto"
                      style={{
                        textAlign: 'left',
                        background: 'transparent',
                        border: 'none',
                        padding: '8px 8px',
                        borderRadius: 4,
                        color: fg,
                        fontSize: 13,
                        opacity: item.pageNumber ? 1 : 0.45,
                        cursor: item.pageNumber ? 'pointer' : 'not-allowed',
                        display: 'flex',
                        justifyContent: 'space-between',
                        gap: 8,
                      }}
                    >
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {item.title}
                      </span>
                      {item.pageNumber ? (
                        <span style={{ color: muted, fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>
                          {item.pageNumber}
                        </span>
                      ) : null}
                    </button>
                  ))}
                </div>
              )
            ) : null}

            {drawerMode === 'thumbs' ? (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                  gap: 8,
                }}
              >
                {Array.from({ length: Math.min(numPages, 300) }, (_, idx) => idx + 1).map((p) => {
                  const active = p === page || (showSpread && p === page + 1);
                  return (
                    <button
                      key={p}
                      type="button"
                      onClick={() => onPageChanged(p, numPages)}
                      style={{
                        height: 36,
                        borderRadius: 8,
                        border: 'none',
                        backgroundColor: active ? activeBg : 'rgba(255,255,255,0.06)',
                        color: active ? activeFg : fg,
                        fontSize: 12,
                        fontWeight: 600,
                        fontVariantNumeric: 'tabular-nums',
                        cursor: 'pointer',
                      }}
                    >
                      {p}
                    </button>
                  );
                })}
              </div>
            ) : null}

            {drawerMode === 'search' ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    runInBookSearch();
                  }}
                  style={{ display: 'flex', gap: 8 }}
                >
                  <input
                    type="text"
                    aria-label="Search in book"
                    autoComplete="off"
                    disabled={scannedBookDetected}
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder={scannedBookDetected ? 'Scanned pages' : 'Search text…'}
                    dir="auto"
                    style={{
                      flex: 1,
                      minWidth: 0,
                      height: 34,
                      borderRadius: 9999,
                      border: 'none',
                      backgroundColor: readerPal.bgElevated,
                      color: fg,
                      opacity: scannedBookDetected ? 0.55 : 1,
                      fontSize: 13,
                      padding: '0 12px',
                    }}
                  />
                  <button
                    type="submit"
                    disabled={searching || !pdfDoc || scannedBookDetected}
                    style={{
                      height: 34,
                      padding: '0 12px',
                      borderRadius: 6,
                      border: 'none',
                      backgroundColor: activeBg,
                      color: activeFg,
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: searching || !pdfDoc || scannedBookDetected ? 'not-allowed' : 'pointer',
                      opacity: searching || !pdfDoc || scannedBookDetected ? 0.45 : 1,
                      flexShrink: 0,
                    }}
                  >
                    {searching ? '…' : 'Go'}
                  </button>
                </form>

                {scannedBookDetected ? (
                  <div
                    data-testid="pdf-scanned-pages-label"
                    style={{
                      color: muted,
                      fontSize: 12,
                    }}
                  >
                    Scanned pages
                  </div>
                ) : searchResults.length > 0 ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {searchResults.map((hit, i) => (
                      <button
                        key={`${hit.page}-${i}`}
                        type="button"
                        onClick={() => onPageChanged(hit.page, numPages)}
                        style={{
                          textAlign: 'left',
                          padding: 10,
                          borderRadius: 8,
                          border: 'none',
                          backgroundColor: 'rgba(255,255,255,0.05)',
                          color: fg,
                          cursor: 'pointer',
                        }}
                      >
                        <div style={{ fontSize: 12, fontWeight: 600, color: fg, fontVariantNumeric: 'tabular-nums' }}>
                          Page {hit.page}
                        </div>
                        <div dir="auto" style={{ fontSize: 12, color: muted, marginTop: 4 }}>
                          {hit.snippet}
                        </div>
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}
          </aside>
        ) : null}

        {/* Centered High-DPI PDF.js Canvas Viewport */}
        <div
          ref={stageRef}
          className="taffarus-pdf-stage"
          style={{
            flex: 1,
            minWidth: 0,
            minHeight: 0,
            overflow: 'auto',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            padding: '8px 4px 24px',
            position: 'relative',
          }}
        >
          {loadingDoc ? (
            <div
              style={{
                width: '100%',
                maxWidth: 720,
                padding: 32,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 16,
              }}
            >
              <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={loadProgressPct ?? undefined}
                  aria-label="Loading book progress"
                  style={{
                    width: '100%',
                    height: 6,
                    borderRadius: 9999,
                    backgroundColor: borderCol,
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      width: `${loadProgressPct ?? 12}%`,
                      height: '100%',
                      borderRadius: 9999,
                      backgroundColor: activeBg,
                      transition: 'width 180ms cubic-bezier(0.2, 0, 0, 1)',
                    }}
                  />
                </div>
              </div>
              <div
                className="encore-skeleton"
                style={{ width: '100%', height: 420, borderRadius: 6 }}
              />
              <div style={{ color: muted, fontSize: 13, fontWeight: 600, textAlign: 'center', fontVariantNumeric: 'tabular-nums' }}>
                {loadingStatus}
              </div>
              {showSlowFallbackBar ? (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'center', marginTop: 4 }}>
                  <button
                    type="button"
                    onClick={() => setReloadAttempt((n) => n + 1)}
                    style={{
                      height: 34,
                      padding: '0 16px',
                      borderRadius: 9999,
                      border: `1px solid ${borderCol}`,
                      backgroundColor: panelBg,
                      color: fg,
                      fontSize: 13,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Retry
                  </button>
                  {archiveReader ? (
                    <button
                      type="button"
                      onClick={() => {
                        const estimatedPages = archiveReader.pageCount > 0 ? archiveReader.pageCount : 120;
                        setArchiveModeActive(true);
                        setScannedBookDetected(true);
                        setNumPages(estimatedPages);
                        onLoadComplete(estimatedPages);
                        setLoadingDoc(false);
                        setShowSlowFallbackBar(false);
                        setLoadError(null);
                      }}
                      style={{
                        height: 34,
                        padding: '0 16px',
                        borderRadius: 9999,
                        border: `1px solid ${activeBg}`,
                        backgroundColor: 'transparent',
                        color: fg,
                        fontSize: 13,
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      Fast page mode
                    </button>
                  ) : null}
                  <a
                    href={proxiedPdfUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      height: 34,
                      padding: '0 16px',
                      borderRadius: 9999,
                      backgroundColor: activeBg,
                      color: activeFg,
                      fontSize: 13,
                      fontWeight: 600,
                      textDecoration: 'none',
                      display: 'inline-flex',
                      alignItems: 'center',
                    }}
                  >
                    Open direct PDF
                  </a>
                </div>
              ) : null}
            </div>
          ) : loadError || pageRenderError ? (
            <div
              style={{
                maxWidth: 520,
                marginTop: 40,
                padding: 24,
                borderRadius: 12,
                backgroundColor: theme === 'dark' ? '#1A1A1A' : panelBg,
                border: 'none',
                display: 'flex',
                flexDirection: 'column',
                gap: 16,
              }}
            >
              <div style={{ color: fg, fontSize: 16, fontWeight: 600 }}>
                {pageRenderError ? 'Unable to render page' : 'Could not load PDF in reader'}
              </div>
              <div style={{ color: muted, fontSize: 14, lineHeight: 1.6 }}>
                {pageRenderError || loadError}
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                <button
                  type="button"
                  onClick={() => {
                    if (pageRenderError) {
                      setPageRenderError(null);
                      setPageRetryTick((n) => n + 1);
                    } else {
                      setReloadAttempt((n) => n + 1);
                    }
                  }}
                  style={{
                    height: 36,
                    padding: '0 16px',
                    borderRadius: 9999,
                    border: 'none',
                    backgroundColor: activeBg,
                    color: activeFg,
                    fontSize: 13,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Retry
                </button>
                <a
                  href={proxiedPdfUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    height: 36,
                    padding: '0 16px',
                    borderRadius: 9999,
                    border: `1px solid ${borderCol}`,
                    backgroundColor: 'transparent',
                    color: fg,
                    fontSize: 13,
                    fontWeight: 600,
                    textDecoration: 'none',
                    display: 'inline-flex',
                    alignItems: 'center',
                  }}
                >
                  Open PDF directly
                </a>
                <a
                  href={proxiedPdfUrl}
                  download={`${title.replace(/[^a-z0-9-_ ]/gi, '').trim() || 'taffarus-book'}.pdf`}
                  style={{
                    height: 36,
                    padding: '0 16px',
                    borderRadius: 9999,
                    color: fg,
                    fontSize: 13,
                    fontWeight: 600,
                    textDecoration: 'none',
                    display: 'inline-flex',
                    alignItems: 'center',
                  }}
                >
                  Download
                </a>
              </div>
            </div>
          ) : (
            <div
              style={{
                display: 'flex',
                flexDirection: showSpread && rtlOrder ? 'row-reverse' : 'row',
                alignItems: 'flex-start',
                justifyContent: 'center',
                gap: 16,
                opacity: renderingPage ? 0.72 : 1,
                transition: 'opacity 120ms cubic-bezier(0.2, 0, 0, 1)',
              }}
            >
              <canvas
                ref={primaryCanvasRef}
                data-cover-safe={page === 1 ? 'true' : 'false'}
                aria-label={`${title}, page ${page} of ${numPages}`}
                style={{
                  display: 'block',
                  maxWidth: zoom <= 1.05 ? '100%' : undefined,
                  borderRadius: 4,
                  boxShadow: LAWAIH_TOKENS.shadowMd,
                  backgroundColor: '#FFFFFF',
                  filter:
                    theme === 'dark'
                      ? page === 1
                        ? 'brightness(0.86) contrast(1.06)'
                        : 'invert(0.92) hue-rotate(180deg)'
                      : theme === 'sepia'
                      ? 'sepia(0.32) brightness(0.96)'
                      : 'none',
                }}
              />
              {showSpread ? (
                <canvas
                  ref={secondaryCanvasRef}
                  aria-label={`${title}, page ${page + 1} of ${numPages}`}
                  style={{
                    display: 'block',
                    maxWidth: zoom <= 1.05 ? '50%' : undefined,
                    borderRadius: 4,
                    boxShadow: LAWAIH_TOKENS.shadowMd,
                    backgroundColor: '#FFFFFF',
                    filter:
                      theme === 'dark'
                        ? 'invert(0.92) hue-rotate(180deg)'
                        : theme === 'sepia'
                        ? 'sepia(0.32) brightness(0.96)'
                        : 'none',
                  }}
                />
              ) : null}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
    width: '100%',
    height: '100%',
  },
});
