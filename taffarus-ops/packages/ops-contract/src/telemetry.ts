import type { ClientPlatform } from "./registry";

/**
 * Minimal structural interface matching Cloudflare AnalyticsEngineDataset
 * so client packages can share event types without depending on Workers types.
 */
export interface AnalyticsDatasetWriter {
  writeDataPoint(event?: {
    indexes?: (ArrayBuffer | string | null)[];
    doubles?: number[];
    blobs?: (ArrayBuffer | string | null)[];
  }): void;
}

export interface TelemetryEvent {
  eventType:
    | "play_start"
    | "play_complete"
    | "read_open"
    | "clip_view"
    | "search"
    | "user_register"
    | "report_submit";
  contentType: string; // tadabbur, bayan, naat, clip, book, live_radio, app
  entityId: string;
  platform: ClientPlatform;
  country: string; // Taken free from request.cf.country
  locale: string;
  userIdHash: string; // Non-PII hashed user/session ID
  durationSeconds?: number;
}

/**
 * Synchronous, non-blocking write (~0.05ms CPU, 0ms network delay).
 */
export function recordTelemetry(
  dataset: AnalyticsDatasetWriter | undefined,
  event: TelemetryEvent
): void {
  if (!dataset) return;
  try {
    dataset.writeDataPoint({
      indexes: [event.eventType],
      blobs: [
        event.eventType,
        event.contentType,
        event.entityId,
        event.platform,
        event.country || "XX",
        event.locale || "en",
        event.userIdHash || "anon",
      ],
      doubles: [1, event.durationSeconds ?? 0],
    });
  } catch {
    // Telemetry must never break a user request
  }
}
