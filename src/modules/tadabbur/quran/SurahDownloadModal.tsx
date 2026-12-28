/**
 * Surah Download Modal (`SurahDownloadModal.tsx`)
 *
 * Native `<dialog>` modal with `closedby="any"` + light-dismiss fallback.
 * Lets the user pick:
 *  1. Surah only (Arabic text)
 *  2. Translation (with language/edition dropdown)
 *  3. Recitation (with Qari dropdown)
 * Downloads and persists the selected package offline across Web, Mobile, and Desktop.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Download, Trash2, X } from 'lucide-react';
import { globalQuranLoader } from '../../quran/globalLoader';
import { GLOBAL_QURAN_LANGUAGE_BY_CODE } from '../../quran/verifiedRegistryShared';
import { getResolvedReciters, loadTadabburPackManifest, type SurahMeta } from '../realCorpusService';
import {
  estimateSurahBytes,
  formatOfflineBytes,
  surahOfflineStore,
  type OfflineSurahRecord,
  type SurahDownloadProgress,
  type SurahDownloadReciterOption,
  type SurahDownloadTranslationOption,
} from './storage/surahOfflineStore';
import type { ReaderPaperTheme } from '../classical-engine';
import { UI_CHROME_FONT } from './quranTypography';
import './quranReaderPolish.css';

export interface SurahDownloadModalProps {
  open: boolean;
  meta: SurahMeta | null;
  paperTheme?: ReaderPaperTheme;
  defaultLanguage?: string;
  packBaseUrl?: string;
  onClose: () => void;
  onOpenSurah?: (surah: number, opts?: { translation?: string; reciter?: string }) => void;
}

const BUILTIN_TRANSLATIONS: SurahDownloadTranslationOption[] = [
  { id: 'ur.kanzuliman', label: 'Urdu (Kanzul Iman)', lang: 'ur', dir: 'rtl' },
  { id: 'en.ahmedraza', label: 'English (Kanzul Iman)', lang: 'en', dir: 'ltr' },
];

export const SurahDownloadModal: React.FC<SurahDownloadModalProps> = ({
  open,
  meta,
  paperTheme = 'dark',
  defaultLanguage = 'ur',
  packBaseUrl,
  onClose,
  onOpenSurah,
}) => {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const [translationOptions, setTranslationOptions] =
    useState<SurahDownloadTranslationOption[]>(BUILTIN_TRANSLATIONS);
  const [reciterOptions, setReciterOptions] = useState<SurahDownloadReciterOption[]>(() =>
    getResolvedReciters().map((r) => ({
      id: r.id,
      label: `${r.label} (${r.style})`,
      baseUrl: r.baseUrl,
      audioUrlTemplate: r.audioUrlTemplate,
      quranComReciterId: r.quranComReciterId,
    }))
  );

  // Three user choices:
  // - Surah only (Arabic text only; unchecks translation & recitation)
  // - Translation (checkbox + language dropdown)
  // - Recitation (checkbox + Qari dropdown)
  const [surahOnly, setSurahOnly] = useState<boolean>(true);
  const [includeTranslation, setIncludeTranslation] = useState<boolean>(false);
  const [selectedTranslationId, setSelectedTranslationId] = useState<string>(
    defaultLanguage === 'en' ? 'en.ahmedraza' : 'ur.kanzuliman'
  );
  const [includeRecitation, setIncludeRecitation] = useState<boolean>(false);
  const [selectedReciterId, setSelectedReciterId] = useState<string>(() => {
    const first = getResolvedReciters()[0];
    return first ? first.id : 'Alafasy_128kbps';
  });

  const [existingRecord, setExistingRecord] = useState<OfflineSurahRecord | null>(null);
  const [progress, setProgress] = useState<SurahDownloadProgress | null>(null);
  const [downloading, setDownloading] = useState<boolean>(false);

  // Load dynamic translation languages and Qaris from manifests when modal opens
  useEffect(() => {
    if (!open) return;
    let active = true;

    globalQuranLoader
      .getManifest()
      .then((manifest) => {
        if (!active || !manifest?.translations?.length) return;
        const seen = new Set<string>();
        const opts: SurahDownloadTranslationOption[] = [];
        for (const ed of manifest.translations) {
          if (!ed?.id || seen.has(ed.id)) continue;
          seen.add(ed.id);
          const langName = GLOBAL_QURAN_LANGUAGE_BY_CODE[ed.lang]?.name || ed.lang.toUpperCase();
          opts.push({
            id: ed.id,
            label: `${langName} (${ed.title})`,
            lang: ed.lang,
            dir: ed.dir === 'rtl' ? 'rtl' : 'ltr',
          });
        }
        // Guarantee Kanzul Iman UR & EN are always selectable even offline
        for (const b of BUILTIN_TRANSLATIONS) {
          if (!seen.has(b.id)) opts.unshift(b);
        }
        if (opts.length > 0) {
          setTranslationOptions(opts);
          setSelectedTranslationId((prev) =>
            opts.some((o) => o.id === prev) ? prev : opts[0].id
          );
        }
      })
      .catch(() => {
        if (active) setTranslationOptions(BUILTIN_TRANSLATIONS);
      });

    loadTadabburPackManifest(packBaseUrl)
      .then((manifest) => {
        if (!active) return;
        const list = getResolvedReciters(manifest).map((r) => ({
          id: r.id,
          label: `${r.label} (${r.style})`,
          baseUrl: r.baseUrl,
          audioUrlTemplate: r.audioUrlTemplate,
          quranComReciterId: r.quranComReciterId,
        }));
        if (list.length > 0) {
          setReciterOptions(list);
          setSelectedReciterId((prev) =>
            list.some((r) => r.id === prev) ? prev : list[0].id
          );
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [open, packBaseUrl]);

  // Keep existing downloaded record synced for this Surah
  useEffect(() => {
    if (!meta) {
      setExistingRecord(null);
      return;
    }
    setExistingRecord(surahOfflineStore.getSurahRecord(meta.surah));
    return surahOfflineStore.subscribe((all) => {
      setExistingRecord(all.find((r) => r.surah === meta.surah) ?? null);
    });
  }, [meta]);

  // Reset transient state when switching target Surah
  useEffect(() => {
    if (open && meta) {
      setProgress(null);
      setDownloading(false);
    }
  }, [open, meta?.surah]);

  // Sync native `<dialog>` open/close lifecycle cleanly
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && meta) {
      if (!dialog.open) {
        try {
          dialog.showModal();
        } catch {
          dialog.setAttribute('open', '');
        }
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open, meta]);

  // Listen to native `close` event (covers Esc, back gesture, and closedby light-dismiss)
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const onNativeClose = () => {
      dialog.returnValue = '';
      abortRef.current?.abort();
      abortRef.current = null;
      setDownloading(false);
      onClose();
    };

    dialog.addEventListener('close', onNativeClose);
    return () => dialog.removeEventListener('close', onNativeClose);
  }, [onClose]);

  // Light-dismiss fallback for browsers without `<dialog closedby="any">` support (Safari)
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (typeof HTMLDialogElement !== 'undefined' && 'closedBy' in HTMLDialogElement.prototype) {
      return;
    }
    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    let pressedOutside = false;
    const onDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) dialog.close();
      pressedOutside = false;
    };
    dialog.addEventListener('pointerdown', onDown);
    dialog.addEventListener('pointerup', onUp);
    return () => {
      dialog.removeEventListener('pointerdown', onDown);
      dialog.removeEventListener('pointerup', onUp);
    };
  }, []);

  const selectedTranslation = useMemo(
    () => translationOptions.find((t) => t.id === selectedTranslationId) ?? translationOptions[0],
    [translationOptions, selectedTranslationId]
  );

  const selectedReciter = useMemo(
    () => reciterOptions.find((r) => r.id === selectedReciterId) ?? reciterOptions[0],
    [reciterOptions, selectedReciterId]
  );

  const estimatedBytes = useMemo(
    () =>
      meta
        ? estimateSurahBytes({
            ayahCount: meta.ayah_count,
            includeTranslation,
            includeRecitation,
          })
        : 0,
    [meta, includeTranslation, includeRecitation]
  );

  const handleToggleSurahOnly = useCallback(() => {
    setSurahOnly(true);
    setIncludeTranslation(false);
    setIncludeRecitation(false);
  }, []);

  const handleToggleTranslation = useCallback((next: boolean) => {
    setIncludeTranslation(next);
    if (next) {
      setSurahOnly(false);
    } else {
      setIncludeRecitation((curRec) => {
        if (!curRec) setSurahOnly(true);
        return curRec;
      });
    }
  }, []);

  const handleToggleRecitation = useCallback((next: boolean) => {
    setIncludeRecitation(next);
    if (next) {
      setSurahOnly(false);
    } else {
      setIncludeTranslation((curTr) => {
        if (!curTr) setSurahOnly(true);
        return curTr;
      });
    }
  }, []);

  const handleStartDownload = async () => {
    if (!meta || downloading) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setDownloading(true);
    setProgress(null);

    try {
      const result = await surahOfflineStore.downloadSurahSelection({
        meta,
        includeTranslation: !surahOnly && includeTranslation,
        translation: !surahOnly && includeTranslation ? selectedTranslation : null,
        includeRecitation: !surahOnly && includeRecitation,
        reciter: !surahOnly && includeRecitation ? selectedReciter : null,
        packBaseUrl,
        signal: controller.signal,
        onProgress: (p) => setProgress(p),
      });
      if (result.ok) {
        setDownloading(false);
      } else {
        setDownloading(false);
      }
    } catch (err) {
      setDownloading(false);
      setProgress({
        surah: meta.surah,
        phase: 'error',
        message: err instanceof Error ? err.message : 'Download failed',
        completedSteps: 0,
        totalSteps: 1,
        downloadedAyahs: 0,
        totalAyahs: meta.ayah_count,
        bytesDownloaded: 0,
        percent: 0,
        errorMessage: err instanceof Error ? err.message : 'Download failed',
      });
    } finally {
      abortRef.current = null;
    }
  };

  const handleCancelDownload = () => {
    abortRef.current?.abort();
  };

  const handleRemoveAll = async () => {
    if (!meta || downloading) return;
    await surahOfflineStore.removeSurah(meta.surah);
    setProgress(null);
  };

  const handleRemoveTranslation = async (editionId: string) => {
    if (!meta || downloading) return;
    await surahOfflineStore.removeTranslation(meta.surah, editionId);
  };

  const handleRemoveRecitation = async (reciterId: string) => {
    if (!meta || downloading) return;
    await surahOfflineStore.removeRecitation(meta.surah, reciterId);
  };

  const savedTranslations = existingRecord ? Object.values(existingRecord.translations) : [];
  const savedRecitations = existingRecord ? Object.values(existingRecord.recitations) : [];

  return (
    <dialog
      ref={dialogRef}
      data-testid="surah-download-dialog"
      data-paper-theme={paperTheme}
      aria-labelledby="surah-download-title"
      className="tsurah-dl-dialog"
      {...({ closedby: 'any' } as Record<string, string>)}
      style={{ fontFamily: UI_CHROME_FONT }}
    >
      {meta ? (
        <div className="tsurah-dl-body">
          {/* Header */}
          <div className="tsurah-dl-header">
            <div style={{ minWidth: 0 }}>
              <h1 id="surah-download-title" className="tsurah-dl-title">
                Download Surah {meta.name_en}
              </h1>
              <p className="tsurah-dl-subtitle">
                Surah {meta.surah} · {meta.ayah_count} Ayahs · Save for offline use
              </p>
            </div>
            <button
              type="button"
              data-testid="surah-download-close"
              className="tsurah-dl-close"
              aria-label="Close download options"
              onClick={() => dialogRef.current?.close()}
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>

          {/* 3 Download Options */}
          <div className="tsurah-dl-options" role="group" aria-label="Download contents">
            {/* Option 1: Surah only */}
            <label className="tsurah-dl-option" data-active={surahOnly ? 'true' : 'false'}>
              <input
                type="checkbox"
                data-testid="surah-dl-opt-only"
                checked={surahOnly}
                disabled={downloading}
                onChange={handleToggleSurahOnly}
                className="tsurah-dl-checkbox"
              />
              <div className="tsurah-dl-option-copy">
                <span className="tsurah-dl-option-title">Surah only</span>
                <span className="tsurah-dl-option-desc">Arabic Uthmani text of all {meta.ayah_count} verses</span>
              </div>
            </label>

            {/* Option 2: Translation + Language dropdown */}
            <div className="tsurah-dl-option-block" data-active={includeTranslation ? 'true' : 'false'}>
              <label className="tsurah-dl-option-row">
                <input
                  type="checkbox"
                  data-testid="surah-dl-opt-translation"
                  checked={includeTranslation}
                  disabled={downloading}
                  onChange={(e) => handleToggleTranslation(e.target.checked)}
                  className="tsurah-dl-checkbox"
                />
                <div className="tsurah-dl-option-copy">
                  <span className="tsurah-dl-option-title">Translation</span>
                  <span className="tsurah-dl-option-desc">Choose a language to read offline</span>
                </div>
              </label>

              <div className="tsurah-dl-select-wrap">
                <label htmlFor="surah-dl-lang-select" className="tsurah-dl-field-label">
                  Translation language
                </label>
                <div className="tsurah-dl-select-box">
                  <select
                    id="surah-dl-lang-select"
                    data-testid="surah-dl-translation-select"
                    value={selectedTranslationId}
                    disabled={downloading}
                    onChange={(e) => {
                      setSelectedTranslationId(e.target.value);
                      if (!includeTranslation) handleToggleTranslation(true);
                    }}
                    className="tsurah-dl-select"
                  >
                    {translationOptions.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <ChevronDown size={15} aria-hidden="true" className="tsurah-dl-select-icon" />
                </div>
              </div>
            </div>

            {/* Option 3: Recitation + Qari dropdown */}
            <div className="tsurah-dl-option-block" data-active={includeRecitation ? 'true' : 'false'}>
              <label className="tsurah-dl-option-row">
                <input
                  type="checkbox"
                  data-testid="surah-dl-opt-recitation"
                  checked={includeRecitation}
                  disabled={downloading}
                  onChange={(e) => handleToggleRecitation(e.target.checked)}
                  className="tsurah-dl-checkbox"
                />
                <div className="tsurah-dl-option-copy">
                  <span className="tsurah-dl-option-title">Recitation</span>
                  <span className="tsurah-dl-option-desc">Choose a Qari for offline audio playback</span>
                </div>
              </label>

              <div className="tsurah-dl-select-wrap">
                <label htmlFor="surah-dl-qari-select" className="tsurah-dl-field-label">
                  Qari
                </label>
                <div className="tsurah-dl-select-box">
                  <select
                    id="surah-dl-qari-select"
                    data-testid="surah-dl-qari-select"
                    value={selectedReciterId}
                    disabled={downloading}
                    onChange={(e) => {
                      setSelectedReciterId(e.target.value);
                      if (!includeRecitation) handleToggleRecitation(true);
                    }}
                    className="tsurah-dl-select"
                  >
                    {reciterOptions.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                  <ChevronDown size={15} aria-hidden="true" className="tsurah-dl-select-icon" />
                </div>
              </div>
            </div>
          </div>

          {/* Progress or Completion / Error Status */}
          {progress ? (
            <div
              className="tsurah-dl-status"
              data-phase={progress.phase}
              role="status"
              aria-live="polite"
              data-testid="surah-download-status"
            >
              <div className="tsurah-dl-status-row">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  {progress.phase === 'done' ? <Check size={14} aria-hidden="true" /> : null}
                  {progress.message}
                </span>
                <span style={{ fontVariantNumeric: 'tabular-nums', fontWeight: 600 }}>
                  {progress.percent}%
                </span>
              </div>
              {downloading || progress.phase === 'done' || progress.phase === 'cancelled' ? (
                <div className="tsurah-dl-progress-track">
                  <div
                    className="tsurah-dl-progress-fill"
                    style={{ width: `${progress.percent}%` }}
                  />
                </div>
              ) : null}
            </div>
          ) : null}

          {/* Primary Actions */}
          <div className="tsurah-dl-footer">
            <span className="tsurah-dl-estimate" style={{ fontVariantNumeric: 'tabular-nums' }}>
              Est. ~{formatOfflineBytes(estimatedBytes)}
            </span>

            <div className="tsurah-dl-actions">
              {downloading ? (
                <button
                  type="button"
                  data-testid="surah-download-cancel"
                  onClick={handleCancelDownload}
                  className="tsurah-dl-btn-secondary"
                >
                  Cancel
                </button>
              ) : (
                <>
                  {progress?.phase === 'done' && onOpenSurah ? (
                    <button
                      type="button"
                      data-testid="surah-download-open"
                      onClick={() => {
                        const tr = !surahOnly && includeTranslation ? selectedTranslation?.id : undefined;
                        const rec = !surahOnly && includeRecitation ? selectedReciter?.id : undefined;
                        dialogRef.current?.close();
                        onOpenSurah(meta.surah, { translation: tr, reciter: rec });
                      }}
                      className="tsurah-dl-btn-secondary"
                    >
                      Open Surah
                    </button>
                  ) : null}
                  <button
                    type="button"
                    data-testid="surah-download-submit"
                    onClick={() => void handleStartDownload()}
                    className="tsurah-dl-btn-primary"
                    autoFocus
                  >
                    <Download size={15} aria-hidden="true" />
                    <span>{progress?.phase === 'error' ? 'Retry download' : 'Download'}</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Already Saved For Offline */}
          {existingRecord ? (
            <div className="tsurah-dl-saved" data-testid="surah-download-saved-list">
              <div className="tsurah-dl-saved-header">
                <span style={{ fontVariantNumeric: 'tabular-nums' }}>
                  Saved offline · {formatOfflineBytes(existingRecord.totalBytes)}
                </span>
                <button
                  type="button"
                  disabled={downloading}
                  onClick={() => void handleRemoveAll()}
                  className="tsurah-dl-remove-all"
                >
                  <Trash2 size={13} aria-hidden="true" />
                  <span>Remove all</span>
                </button>
              </div>

              <div className="tsurah-dl-saved-chips">
                <span className="tsurah-dl-saved-item">
                  Arabic text ({formatOfflineBytes(existingRecord.arabicBytes)})
                </span>
                {savedTranslations.map((t) => (
                  <span key={t.editionId} className="tsurah-dl-saved-item">
                    {t.label} ({formatOfflineBytes(t.bytes)})
                    <button
                      type="button"
                      aria-label={`Remove ${t.label}`}
                      disabled={downloading}
                      onClick={() => void handleRemoveTranslation(t.editionId)}
                      className="tsurah-dl-chip-x"
                    >
                      <X size={12} aria-hidden="true" />
                    </button>
                  </span>
                ))}
                {savedRecitations.map((r) => (
                  <span key={r.reciterId} className="tsurah-dl-saved-item">
                    {r.label} ({r.downloadedAyahs}/{r.totalAyahs} · {formatOfflineBytes(r.bytes)})
                    <button
                      type="button"
                      aria-label={`Remove ${r.label}`}
                      disabled={downloading}
                      onClick={() => void handleRemoveRecitation(r.reciterId)}
                      className="tsurah-dl-chip-x"
                    >
                      <X size={12} aria-hidden="true" />
                    </button>
                  </span>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </dialog>
  );
};

export default SurahDownloadModal;
