import { registerPlugin } from '@capacitor/core';
import { MediaSession as CapMediaSession } from '@capgo/capacitor-media-session';
import { invoke } from '@tauri-apps/api/core';
import { listen, UnlistenFn } from '@tauri-apps/api/event';
import { Track } from '../types/catalog';
import { getApiOrigin, isCapacitorNative, isTauriDesktop } from './detect';
import { syncWidgetPlayback } from './widgetBridge';

export interface LawaihMediaBridgePluginApi {
  updateState(options: {
    title: string;
    creator: string;
    coverUrl?: string;
    trackId?: string;
    audioUrl?: string;
    sourceLabel?: string;
    positionMs?: number;
    durationMs?: number;
    isPlaying: boolean;
  }): Promise<void>;
  getPendingDeepLink(): Promise<{ path?: string }>;
  addListener(
    eventName: 'mediaCommand',
    listenerFunc: (data: { command?: string }) => void
  ): Promise<{ remove: () => Promise<void> }>;
  addListener(
    eventName: 'deepLink',
    listenerFunc: (data: { path?: string }) => void
  ): Promise<{ remove: () => Promise<void> }>;
}

export const LawaihMediaBridge = registerPlugin<LawaihMediaBridgePluginApi>('LawaihMediaBridge');

export interface PlatformMediaHandlers {
  onPlay: () => void;
  onPause: () => void;
  onNext: () => void;
  onPrevious: () => void;
  onSeekTo: (positionMs: number) => void;
  onDuck?: () => void;
  onUnduck?: () => void;
}

function resolveHttpsArtwork(track: Track | null): string {
  const raw = track?.cover_url || track?.reciter?.avatar_url || '';
  if (!raw) return 'https://taffarus.com/logo-mark.png';
  if (raw.startsWith('https://')) return raw;
  if (raw.startsWith('/')) return `${getApiOrigin() || 'https://taffarus.com'}${raw}`;
  if (raw.startsWith('http://')) {
    return `${getApiOrigin() || 'https://taffarus.com'}/api/img?url=${encodeURIComponent(raw)}`;
  }
  return 'https://taffarus.com/logo-mark.png';
}

class PlatformMediaAdapter {
  private unlistenTauri: UnlistenFn | null = null;
  private bridgeListenerHandle: { remove: () => Promise<void> } | null = null;
  private boundMobile = false;

  private lastTitle = 'Taffarus Audio';
  private lastCreator = 'Taffarus';
  private lastCoverUrl = '';
  private lastTrackId = '';
  private lastAudioUrl = '';
  private lastSourceLabel = '';
  private lastPositionMs = 0;
  private lastDurationMs = 0;
  private lastIsPlaying = false;
  private isAudioDucked = false;
  private preDuckVolumes = new WeakMap<HTMLMediaElement, number>();

  private applyTransientDuck(duck: boolean): void {
    if (typeof document === 'undefined') return;
    const mediaEls = document.querySelectorAll<HTMLMediaElement>('audio, video');
    if (duck) {
      if (this.isAudioDucked) return;
      this.isAudioDucked = true;
      mediaEls.forEach((el) => {
        if (!this.preDuckVolumes.has(el)) {
          this.preDuckVolumes.set(el, el.volume);
        }
        const baseVol = this.preDuckVolumes.get(el) ?? el.volume;
        el.volume = Math.max(0, Math.min(1, baseVol * 0.2));
      });
    } else {
      if (!this.isAudioDucked) return;
      this.isAudioDucked = false;
      mediaEls.forEach((el) => {
        const prev = this.preDuckVolumes.get(el);
        if (typeof prev === 'number' && Number.isFinite(prev)) {
          el.volume = Math.max(0, Math.min(1, prev));
          this.preDuckVolumes.delete(el);
        }
      });
    }
  }

  public async bindHandlers(handlers: PlatformMediaHandlers): Promise<() => void> {
    if (isCapacitorNative() && !this.boundMobile) {
      this.boundMobile = true;
      const safeCap = async (
        action: 'play' | 'pause' | 'nexttrack' | 'previoustrack' | 'seekto',
        cb: (details?: { seekTime?: number }) => void
      ) => {
        try {
          await CapMediaSession.setActionHandler({ action }, (details: any) => cb(details));
        } catch {
          // Ignore unsupported action
        }
      };

      await safeCap('play', () => handlers.onPlay());
      await safeCap('pause', () => handlers.onPause());
      await safeCap('nexttrack', () => handlers.onNext());
      await safeCap('previoustrack', () => handlers.onPrevious());
      await safeCap('seekto', (d) => {
        if (typeof d?.seekTime === 'number' && Number.isFinite(d.seekTime)) {
          handlers.onSeekTo(Math.max(0, d.seekTime * 1000));
        }
      });

      // Listen for direct native widget & notification media commands via LawaihMediaBridge
      try {
        this.bridgeListenerHandle = await LawaihMediaBridge.addListener('mediaCommand', (data) => {
          const cmd = String(data?.command || '').toLowerCase();
          if (cmd === 'play') {
            handlers.onPlay();
          } else if (cmd === 'pause') {
            handlers.onPause();
          } else if (cmd === 'toggle' || cmd === 'play_pause') {
            if (this.lastIsPlaying) {
              handlers.onPause();
            } else {
              handlers.onPlay();
            }
          } else if (cmd === 'next') {
            handlers.onNext();
          } else if (cmd === 'previous' || cmd === 'prev') {
            handlers.onPrevious();
          } else if (cmd === 'duck') {
            if (handlers.onDuck) {
              handlers.onDuck();
            } else {
              this.applyTransientDuck(true);
            }
          } else if (cmd === 'unduck') {
            if (handlers.onUnduck) {
              handlers.onUnduck();
            } else {
              this.applyTransientDuck(false);
            }
          }
        });
      } catch {
        // Ignore if native bridge plugin is unavailable
      }

      return () => {
        this.boundMobile = false;
        void this.bridgeListenerHandle?.remove().catch(() => {});
        this.bridgeListenerHandle = null;
      };
    }

    if (isTauriDesktop()) {
      try {
        this.unlistenTauri = await listen<{ command: string; positionSec?: number }>(
          'lawaih://media-command',
          (event) => {
            const payload = event.payload;
            if (!payload) return;
            switch (payload.command) {
              case 'play':
                handlers.onPlay();
                break;
              case 'pause':
                handlers.onPause();
                break;
              case 'next':
                handlers.onNext();
                break;
              case 'previous':
                handlers.onPrevious();
                break;
              case 'seek':
                if (typeof payload.positionSec === 'number') {
                  handlers.onSeekTo(Math.max(0, payload.positionSec * 1000));
                }
                break;
            }
          }
        );
      } catch {
        // Running outside Tauri event loop
      }

      return () => {
        this.unlistenTauri?.();
        this.unlistenTauri = null;
      };
    }

    return () => {};
  }

  public async syncMetadata(track: Track | null): Promise<void> {
    if (!track) return;
    const artwork = resolveHttpsArtwork(track);
    const artist = track.reciter?.name || track.album_or_collection || 'Taffarus';
    const album = track.album_or_collection || track.category?.name || 'Taffarus';

    this.lastTitle = track.title || 'Taffarus Audio';
    this.lastCreator = artist;
    this.lastCoverUrl = artwork;
    this.lastTrackId = track.id || '';
    this.lastAudioUrl = track.audio_320k_url || track.audio_64k_url || '';
    this.lastSourceLabel = album;
    this.lastDurationMs = Math.max(0, Math.round((track.duration_sec || 0) * 1000));

    if (isCapacitorNative()) {
      try {
        await CapMediaSession.setMetadata({
          title: this.lastTitle,
          artist,
          album,
          artwork: [{ src: artwork, sizes: '512x512', type: 'image/png' }],
        });
      } catch {
        // Fallback silently
      }
      try {
        await LawaihMediaBridge.updateState({
          title: this.lastTitle,
          creator: this.lastCreator,
          coverUrl: this.lastCoverUrl,
          trackId: this.lastTrackId || undefined,
          audioUrl: this.lastAudioUrl || undefined,
          sourceLabel: this.lastSourceLabel || undefined,
          positionMs: this.lastPositionMs,
          durationMs: this.lastDurationMs,
          isPlaying: this.lastIsPlaying,
        });
      } catch {
        // Fallback silently
      }
      void syncWidgetPlayback({
        title: this.lastTitle,
        speaker: this.lastCreator,
        coverUrl: this.lastCoverUrl,
        isPlaying: this.lastIsPlaying,
        trackId: this.lastTrackId || undefined,
        sourceLabel: this.lastSourceLabel || undefined,
        positionMs: this.lastPositionMs,
        durationMs: this.lastDurationMs,
      });
      return;
    }

    if (isTauriDesktop()) {
      try {
        await invoke('update_media_metadata', {
          title: this.lastTitle,
          artist,
          album,
          coverUrl: artwork,
          durationSec: Math.max(0, Math.round(track.duration_sec || 0)),
        });
      } catch {
        // Fallback silently
      }
    }
  }

  public async syncPlaybackState(
    isPlaying: boolean,
    positionMs: number,
    durationMs: number,
    playbackRate: number
  ): Promise<void> {
    const stateChanged = isPlaying !== this.lastIsPlaying;
    const seekJumped = Math.abs(positionMs - this.lastPositionMs) >= 10_000;
    this.lastIsPlaying = isPlaying;
    this.lastPositionMs = Math.max(0, Math.round(positionMs));
    if (durationMs > 0) this.lastDurationMs = Math.round(durationMs);

    if (isCapacitorNative()) {
      try {
        await CapMediaSession.setPlaybackState({
          playbackState: isPlaying ? 'playing' : 'paused',
        });
        if (durationMs > 0) {
          await CapMediaSession.setPositionState({
            duration: durationMs / 1000,
            playbackRate: playbackRate || 1,
            position: Math.min(durationMs / 1000, Math.max(0, positionMs / 1000)),
          });
        }
      } catch {
        // Ignore
      }
      if (stateChanged || seekJumped) {
        try {
          await LawaihMediaBridge.updateState({
            title: this.lastTitle,
            creator: this.lastCreator,
            coverUrl: this.lastCoverUrl,
            trackId: this.lastTrackId || undefined,
            audioUrl: this.lastAudioUrl || undefined,
            sourceLabel: this.lastSourceLabel || undefined,
            positionMs: this.lastPositionMs,
            durationMs: this.lastDurationMs,
            isPlaying,
          });
        } catch {
          // Ignore
        }
        void syncWidgetPlayback({
          title: this.lastTitle,
          speaker: this.lastCreator,
          coverUrl: this.lastCoverUrl,
          isPlaying,
          trackId: this.lastTrackId || undefined,
          sourceLabel: this.lastSourceLabel || undefined,
          positionMs: this.lastPositionMs,
          durationMs: this.lastDurationMs,
        });
      }
      return;
    }

    if (isTauriDesktop()) {
      try {
        await invoke('update_playback_state', {
          isPlaying,
          positionSec: Math.max(0, positionMs / 1000),
          durationSec: Math.max(0, durationMs / 1000),
        });
      } catch {
        // Ignore
      }
    }
  }
}

export const platformMediaAdapter = new PlatformMediaAdapter();
