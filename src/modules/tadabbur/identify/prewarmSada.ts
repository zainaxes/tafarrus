/**
 * Sada Automatic Background Pre-Downloader
 *
 * Silently downloads and caches the offline Tilawa audio recognition model +
 * verified Mushaf lookup bundle in browser Cache API (`tilawa-models`) shortly
 * after the user opens/installs the app so Sada is instantly ready on first tap.
 *
 * Safety rules:
 *  - Strictly non-blocking (scheduled via requestIdleCallback / delayed timer).
 *  - Idempotent singleton (never triggers duplicate downloads).
 *  - Respects `navigator.onLine === false` and `navigator.connection.saveData`.
 *  - Skips immediately if the offline model is already present in Cache API.
 */

import {
  TILAWA_CACHE_NAME,
  TILAWA_MODEL_SET,
  TILAWA_MODEL_TIER,
  resolveIdentifyWorkerUrl,
  resolveOrtWasmPaths,
  resolveTilawaAssetBaseUrl,
} from './config';
import { prewarmVerifiedMushafStore } from './mushafLookup';
import type { IdentifyWorkerInMessage, IdentifyWorkerOutMessage } from './types';

let prewarmScheduled = false;
let prewarmInFlight: Promise<boolean> | null = null;

export interface PrewarmEnvironmentSnapshot {
  online?: boolean;
  saveData?: boolean;
  effectiveType?: string;
  hasCaches?: boolean;
  hasWorker?: boolean;
}

/**
 * Pure policy check determining whether automatic background download should run.
 */
export function shouldAutoPrewarmSada(env: PrewarmEnvironmentSnapshot): boolean {
  if (env.online === false) return false;
  if (env.saveData === true) return false;
  if (env.effectiveType === 'slow-2g') return false;
  if (env.hasCaches === false || env.hasWorker === false) return false;
  return true;
}

/**
 * Checks whether the Tilawa offline model is already cached in Cache API.
 */
export async function isSadaModelCached(): Promise<boolean> {
  try {
    if (typeof caches === 'undefined') return false;
    const cache = await caches.open(TILAWA_CACHE_NAME);
    const keys = await cache.keys();
    return keys.some(
      (req) =>
        req.url.includes(`tilawa-${TILAWA_MODEL_SET}-`) &&
        (req.url.endsWith('/model.onnx') || req.url.endsWith('.onnx'))
    );
  } catch {
    return false;
  }
}

/**
 * Runs a quiet, one-shot background prewarm using the dedicated Tilawa Web Worker
 * so the model + reference are permanently cached in `tilawa-models` Cache API.
 */
export async function prewarmSadaOfflineModel(): Promise<boolean> {
  if (prewarmInFlight) return prewarmInFlight;

  prewarmInFlight = (async () => {
    if (typeof window === 'undefined' || typeof Worker === 'undefined') {
      return false;
    }

    const conn = (navigator as unknown as {
      connection?: { saveData?: boolean; effectiveType?: string };
    })?.connection;

    if (
      !shouldAutoPrewarmSada({
        online: navigator.onLine,
        saveData: conn?.saveData,
        effectiveType: conn?.effectiveType,
        hasCaches: typeof caches !== 'undefined',
        hasWorker: typeof Worker !== 'undefined',
      })
    ) {
      return false;
    }

    // Always prewarm the verified Mushaf lookup index too
    prewarmVerifiedMushafStore();

    if (await isSadaModelCached()) {
      return true;
    }

    return new Promise<boolean>((resolve) => {
      let worker: Worker | null = null;
      let settled = false;

      const finish = (ok: boolean) => {
        if (settled) return;
        settled = true;
        if (timeoutId) clearTimeout(timeoutId);
        if (worker) {
          try {
            worker.postMessage({ type: 'DISPOSE' } satisfies IdentifyWorkerInMessage);
            worker.terminate();
          } catch {
            // ignore cleanup errors
          }
          worker = null;
        }
        resolve(ok);
      };

      const timeoutId = setTimeout(() => finish(false), 90_000);

      try {
        worker = new Worker(resolveIdentifyWorkerUrl(), { type: 'module' });
        worker.onmessage = (event: MessageEvent<IdentifyWorkerOutMessage>) => {
          const msg = event.data;
          if (!msg) return;
          if (msg.type === 'PREWARM_DONE') {
            finish(msg.ok);
          } else if (msg.type === 'ERROR') {
            finish(false);
          }
        };
        worker.onerror = () => finish(false);

        worker.postMessage({
          type: 'PREWARM',
          config: {
            assetBaseUrl: resolveTilawaAssetBaseUrl(),
            wasmPaths: resolveOrtWasmPaths(),
            tier: TILAWA_MODEL_TIER,
            models: TILAWA_MODEL_SET,
            cacheName: TILAWA_CACHE_NAME,
          },
        } satisfies IdentifyWorkerInMessage);
      } catch {
        finish(false);
      }
    });
  })().finally(() => {
    prewarmInFlight = null;
  });

  return prewarmInFlight;
}

/**
 * Schedules automatic background Sada download once per app session after initial render settles.
 */
export function scheduleSadaAutoDownload(delayMs = 2800): () => void {
  if (prewarmScheduled || typeof window === 'undefined') {
    return () => {};
  }
  prewarmScheduled = true;

  let idleId: number | null = null;
  const timerId = window.setTimeout(() => {
    const ric = (window as unknown as {
      requestIdleCallback?: (cb: () => void, opts?: { timeout?: number }) => number;
    }).requestIdleCallback;

    if (typeof ric === 'function') {
      idleId = ric(() => {
        void prewarmSadaOfflineModel();
      }, { timeout: 6000 });
    } else {
      void prewarmSadaOfflineModel();
    }
  }, Math.max(500, delayMs));

  return () => {
    window.clearTimeout(timerId);
    const cic = (window as unknown as { cancelIdleCallback?: (id: number) => void }).cancelIdleCallback;
    if (idleId !== null && typeof cic === 'function') {
      cic(idleId);
    }
  };
}
