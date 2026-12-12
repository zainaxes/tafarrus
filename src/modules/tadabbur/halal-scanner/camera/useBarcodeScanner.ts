/**
 * Taffarus Tadabbur — Live Camera Barcode Scanner Hook
 *
 * Platform-safe camera lifecycle:
 * - Zero hardware leaks (always stops every MediaStreamTrack on unmount/tab switch/pause).
 * - Native BarcodeDetector fast-path with lazy `await import('@zxing/browser')` fallback.
 * - Deterministic 1500ms per-barcode debounce guard.
 * - Safe rear-torch capability check & toggle.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

export const BARCODE_COOLDOWN_MS = 1500;

export type CameraPermissionStatus = 'idle' | 'requesting' | 'active' | 'denied' | 'unavailable';

export interface BarcodeCooldownTracker {
  lastCode: string | null;
  lastTimestampMs: number;
}

export function shouldAcceptBarcodeScan(
  tracker: BarcodeCooldownTracker,
  incomingCode: string,
  nowMs: number = Date.now(),
  cooldownMs: number = BARCODE_COOLDOWN_MS
): boolean {
  const clean = (incomingCode || '').trim();
  if (!clean) return false;
  if (tracker.lastCode === clean && nowMs - tracker.lastTimestampMs < cooldownMs) {
    return false;
  }
  tracker.lastCode = clean;
  tracker.lastTimestampMs = nowMs;
  return true;
}

export function stopAllMediaTracks(stream: MediaStream | null | undefined): void {
  if (!stream) return;
  try {
    const tracks = stream.getTracks();
    for (const track of tracks) {
      try {
        track.stop();
      } catch {
        // Ignore already-stopped track errors
      }
    }
  } catch {
    // Ignore stream disposal errors
  }
}

export interface UseBarcodeScannerOptions {
  enabled: boolean;
  onBarcodeDetected: (barcode: string) => void;
}

export interface UseBarcodeScannerReturn {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  status: CameraPermissionStatus;
  errorMessage: string | null;
  torchSupported: boolean;
  torchOn: boolean;
  toggleTorch: () => Promise<void>;
  retryCamera: () => void;
  captureSnapshotBlob: () => Promise<Blob | null>;
}

interface NativeBarcodeDetectorLike {
  detect(source: HTMLVideoElement | ImageBitmap | HTMLImageElement | HTMLCanvasElement): Promise<Array<{ rawValue?: string }>>;
}

interface NativeBarcodeDetectorCtorLike {
  new (opts?: { formats?: string[] }): NativeBarcodeDetectorLike;
  getSupportedFormats?: () => Promise<string[]>;
}

const TARGET_BARCODE_FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'itf', 'qr_code'];

async function createNativeBarcodeDetector(): Promise<NativeBarcodeDetectorLike | null> {
  const Ctor = (
    globalThis as unknown as { BarcodeDetector?: NativeBarcodeDetectorCtorLike }
  ).BarcodeDetector;
  if (!Ctor) return null;

  try {
    let formats = TARGET_BARCODE_FORMATS;
    if (typeof Ctor.getSupportedFormats === 'function') {
      const supported = await Ctor.getSupportedFormats();
      const filtered = TARGET_BARCODE_FORMATS.filter((f) => supported.includes(f));
      if (filtered.length === 0) return null;
      formats = filtered;
    }
    return new Ctor({ formats });
  } catch {
    return null;
  }
}

async function createZxingHints(): Promise<Map<number, unknown> | undefined> {
  try {
    const zxingLib = await import('@zxing/library');
    const hints = new Map<number, unknown>();
    hints.set(zxingLib.DecodeHintType.TRY_HARDER, true);
    hints.set(zxingLib.DecodeHintType.POSSIBLE_FORMATS, [
      zxingLib.BarcodeFormat.EAN_13,
      zxingLib.BarcodeFormat.EAN_8,
      zxingLib.BarcodeFormat.UPC_A,
      zxingLib.BarcodeFormat.UPC_E,
      zxingLib.BarcodeFormat.CODE_128,
      zxingLib.BarcodeFormat.CODE_39,
      zxingLib.BarcodeFormat.ITF,
      zxingLib.BarcodeFormat.QR_CODE,
    ]);
    return hints;
  } catch {
    return undefined;
  }
}

/**
 * Decodes a 1D/2D barcode from a still image File/Blob (native BarcodeDetector -> ZXing fallback).
 */
export async function decodeBarcodeFromImageFile(file: File | Blob): Promise<string | null> {
  const detector = await createNativeBarcodeDetector();
  if (detector && typeof createImageBitmap === 'function') {
    let bitmap: ImageBitmap | null = null;
    try {
      bitmap = await createImageBitmap(file);
      const hits = await detector.detect(bitmap);
      const raw = hits.find((h) => Boolean(h?.rawValue))?.rawValue;
      if (raw) return raw.replace(/\s+/g, '').trim();
    } catch {
      // Fall through to ZXing
    } finally {
      bitmap?.close?.();
    }
  }

  if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return null;
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const zxing = await import('@zxing/browser');
    const hints = await createZxingHints();
    const reader = new zxing.BrowserMultiFormatReader(hints as never);
    const result = await reader.decodeFromImageUrl(objectUrl);
    const text = result?.getText?.()?.replace(/\s+/g, '').trim();
    return text || null;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function useBarcodeScanner({
  enabled,
  onBarcodeDetected,
}: UseBarcodeScannerOptions): UseBarcodeScannerReturn {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const zxingControlsRef = useRef<{ stop?: () => void } | null>(null);
  const cooldownRef = useRef<BarcodeCooldownTracker>({
    lastCode: null,
    lastTimestampMs: 0,
  });
  const onDetectRef = useRef(onBarcodeDetected);
  onDetectRef.current = onBarcodeDetected;

  const [status, setStatus] = useState<CameraPermissionStatus>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [retryTick, setRetryTick] = useState(0);

  const cleanupCamera = useCallback(() => {
    if (rafRef.current !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (zxingControlsRef.current?.stop) {
      try {
        zxingControlsRef.current.stop();
      } catch {
        // Ignore stop errors
      }
      zxingControlsRef.current = null;
    }
    stopAllMediaTracks(streamRef.current);
    streamRef.current = null;
    if (videoRef.current) {
      try {
        videoRef.current.srcObject = null;
      } catch {
        // Ignore cleanup errors
      }
    }
    setTorchOn(false);
    setTorchSupported(false);
  }, []);

  useEffect(() => {
    if (!enabled) {
      cleanupCamera();
      setStatus('idle');
      return;
    }

    let cancelled = false;

    async function start() {
      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function'
      ) {
        if (!cancelled) {
          setStatus('unavailable');
          setErrorMessage('Camera unavailable on this device. Use manual barcode or scan a photo below.');
        }
        return;
      }

      setStatus('requesting');
      setErrorMessage(null);

      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
      } catch (err) {
        if (!cancelled) {
          const errName = err instanceof Error ? err.name : '';
          if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
            setStatus('denied');
            setErrorMessage('Camera permission denied. Enter a barcode, scan a photo, or paste ingredients below.');
          } else {
            setStatus('unavailable');
            setErrorMessage('Could not access camera. Use manual barcode, photo scan, or OCR below.');
          }
        }
        return;
      }

      if (cancelled) {
        stopAllMediaTracks(stream);
        return;
      }

      streamRef.current = stream;

      // Check torch capability safely
      try {
        const [videoTrack] = stream.getVideoTracks();
        if (videoTrack && typeof videoTrack.getCapabilities === 'function') {
          const caps = videoTrack.getCapabilities() as MediaTrackCapabilities & {
            torch?: boolean;
          };
          setTorchSupported(Boolean(caps?.torch));
        }
      } catch {
        // Ignore unsupported torch probing
      }

      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        video.setAttribute('playsinline', 'true');
        await video.play().catch(() => {});
      }

      if (!cancelled) {
        setStatus('active');
      }

      const emitCode = (raw: string) => {
        const clean = raw.replace(/\s+/g, '').trim();
        if (shouldAcceptBarcodeScan(cooldownRef.current, clean)) {
          onDetectRef.current(clean);
        }
      };

      if (!video || cancelled) return;

      // Fast-path: Native browser BarcodeDetector API (isolated so failures never kill camera status)
      const detector = await createNativeBarcodeDetector();
      if (cancelled) return;

      if (detector) {
        let consecutiveFailures = 0;
        const loop = async () => {
          if (cancelled || !videoRef.current) return;
          try {
            if (videoRef.current.readyState >= 2 && videoRef.current.videoWidth > 0) {
              const hits = await detector.detect(videoRef.current);
              consecutiveFailures = 0;
              if (hits.length > 0 && hits[0]?.rawValue) {
                emitCode(hits[0].rawValue);
              }
            }
          } catch {
            consecutiveFailures += 1;
            if (consecutiveFailures >= 5) {
              // Native detector failing on this device -> hand off cleanly to ZXing
              void startZxingFallback();
              return;
            }
          }
          if (!cancelled && typeof requestAnimationFrame === 'function') {
            rafRef.current = requestAnimationFrame(() => {
              void loop();
            });
          }
        };

        void loop();
        return;
      }

      async function startZxingFallback() {
        if (cancelled || !videoRef.current) return;
        try {
          const zxing = await import('@zxing/browser');
          const hints = await createZxingHints();
          if (cancelled || !videoRef.current) return;
          const reader = new zxing.BrowserMultiFormatReader(hints as never, {
            delayBetweenScanAttempts: 180,
            delayBetweenScanSuccess: BARCODE_COOLDOWN_MS,
          });
          const controls = await reader.decodeFromStream(
            stream,
            videoRef.current,
            (result) => {
              if (!cancelled && result) {
                emitCode(result.getText());
              }
            }
          );
          if (cancelled) {
            controls?.stop?.();
          } else {
            zxingControlsRef.current = controls;
          }
        } catch {
          // Camera remains active for visual framing + manual/photo/OCR capture
        }
      }

      void startZxingFallback();
    }

    void start();

    return () => {
      cancelled = true;
      cleanupCamera();
    };
  }, [enabled, retryTick, cleanupCamera]);

  const toggleTorch = useCallback(async () => {
    const stream = streamRef.current;
    if (!stream) return;
    const [track] = stream.getVideoTracks();
    if (!track || typeof track.applyConstraints !== 'function') return;
    const nextState = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: nextState } as MediaTrackConstraintSet],
      });
      setTorchOn(nextState);
    } catch {
      setTorchSupported(false);
    }
  }, [torchOn]);

  const retryCamera = useCallback(() => {
    setRetryTick((t) => t + 1);
  }, []);

  const captureSnapshotBlob = useCallback(async (): Promise<Blob | null> => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) return null;
    if (typeof document === 'undefined') return null;

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    return new Promise<Blob | null>((resolve) => {
      canvas.toBlob((blob) => resolve(blob), 'image/jpeg', 0.88);
    });
  }, []);

  return {
    videoRef,
    status,
    errorMessage,
    torchSupported,
    torchOn,
    toggleTorch,
    retryCamera,
    captureSnapshotBlob,
  };
}
