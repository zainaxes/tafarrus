import { registerPlugin } from '@capacitor/core';
import { isCapacitorNative } from './detect';

export interface TaffarusWidgetsPluginApi {
  syncContinueReading(options: {
    payloadJson: string;
    consistencyJson?: string;
  }): Promise<void>;
  syncSavedFeed(options: {
    payloadJson: string;
    savedExcerptsJson?: string;
  }): Promise<void>;
  syncOfflineLibrary(options: { payloadJson: string }): Promise<void>;
  syncSchedule(options: { payloadJson: string }): Promise<void>;
  syncCommunity(options: { payloadJson: string }): Promise<void>;
  syncExcerpts(options: { payloadJson: string }): Promise<void>;
  syncCreators(options: { payloadJson: string }): Promise<void>;
  syncPlayback(options: {
    title: string;
    speaker: string;
    coverUrl?: string;
    isPlaying: boolean;
    trackId?: string;
    sourceLabel?: string;
    positionMs?: number;
    durationMs?: number;
  }): Promise<void>;
}

const TaffarusWidgets = registerPlugin<TaffarusWidgetsPluginApi>('TaffarusWidgets');

export async function syncWidgetPlayback(options: {
  title: string;
  speaker: string;
  coverUrl?: string;
  isPlaying: boolean;
  trackId?: string;
  sourceLabel?: string;
  positionMs?: number;
  durationMs?: number;
}): Promise<void> {
  if (!isCapacitorNative()) return;
  try {
    await TaffarusWidgets.syncPlayback(options);
  } catch {
    // Ignore when native widget plugin is unavailable on older binaries
  }
}

export async function syncWidgetSnapshot(
  kind:
    | 'continue_reading'
    | 'saved_feed'
    | 'offline_library'
    | 'schedule'
    | 'community'
    | 'excerpts'
    | 'creators',
  payload: unknown,
  secondary?: unknown
): Promise<void> {
  if (!isCapacitorNative()) return;
  const payloadJson = JSON.stringify(payload);
  try {
    switch (kind) {
      case 'continue_reading':
        await TaffarusWidgets.syncContinueReading({
          payloadJson,
          consistencyJson: secondary ? JSON.stringify(secondary) : undefined,
        });
        break;
      case 'saved_feed':
        await TaffarusWidgets.syncSavedFeed({
          payloadJson,
          savedExcerptsJson: secondary ? JSON.stringify(secondary) : undefined,
        });
        break;
      case 'offline_library':
        await TaffarusWidgets.syncOfflineLibrary({ payloadJson });
        break;
      case 'schedule':
        await TaffarusWidgets.syncSchedule({ payloadJson });
        break;
      case 'community':
        await TaffarusWidgets.syncCommunity({ payloadJson });
        break;
      case 'excerpts':
        await TaffarusWidgets.syncExcerpts({ payloadJson });
        break;
      case 'creators':
        await TaffarusWidgets.syncCreators({ payloadJson });
        break;
    }
  } catch {
    // Ignore when native widget plugin is unavailable on older binaries
  }
}
