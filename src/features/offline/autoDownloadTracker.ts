/**
 * Silent Repeat-Visit Auto-Download Helper
 *
 * Tracks how many times a user opens a given Surah / Book.
 * On the 2nd+ visit, if `autoDownloadOnRepeatVisit` is enabled in Settings
 * (default: ON), silently caches the asset offline via `offlineShield`
 * without filling the reader UI with storage badges or buttons.
 */

import { useEffect } from 'react';
import { getUiPreferences } from '../preferences/uiPreferences';
import { offlineShield, type PrecacheTarget } from './OfflineShield';

const VISIT_COUNTS_KEY = 'taffarus_repeat_visit_counts_v1';
const AUTO_DOWNLOAD_THRESHOLD = 2;

function readVisitCounts(): Record<string, number> {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return {};
    const raw = window.localStorage.getItem(VISIT_COUNTS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, number>) : {};
  } catch {
    return {};
  }
}

function writeVisitCounts(map: Record<string, number>): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(VISIT_COUNTS_KEY, JSON.stringify(map));
  } catch {
    // ignore quota errors
  }
}

export function recordVisitAndMaybeAutoDownload(target: PrecacheTarget | null | undefined): void {
  if (!target || !target.id || !target.url) return;
  const counts = readVisitCounts();
  const nextCount = (Number(counts[target.id]) || 0) + 1;
  counts[target.id] = nextCount;
  writeVisitCounts(counts);

  if (nextCount < AUTO_DOWNLOAD_THRESHOLD) return;
  if (!getUiPreferences().autoDownloadOnRepeatVisit) return;
  if (offlineShield.getItem(target.id)) return;

  void offlineShield.saveAssetForOffline(target).catch(() => {});
}

export function useAutoDownloadOnRepeatVisit(target: PrecacheTarget | null | undefined): void {
  const id = target?.id || '';
  const url = target?.url || '';
  const title = target?.title || '';
  const kind = target?.kind || 'surah';

  useEffect(() => {
    if (!id || !url) return;
    recordVisitAndMaybeAutoDownload({ id, url, title, kind });
  }, [id, url, title, kind]);
}
