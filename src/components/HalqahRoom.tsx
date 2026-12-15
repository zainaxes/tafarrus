/**
 * Taffarus Phase 3 — "Halqah" Real-Time Synced Listening Rooms
 *
 * Powered by Cloudflare Durable Objects (`HalqahRoomDO`) over WebSockets:
 *  - Sub-150ms NTP-style clock-drift playback sync across host & guests
 *  - Zero-friction guest join via `/halqah/<code>` (plays immediately; soft prompt at 60s)
 *  - Friday Surah Al-Kahf, Night Surah Al-Mulk, Seerah Circle & Naat Mehfil room templates
 *  - Host-only vs. Collaborative queue toggle
 *  - Silent spiritual reactions (Dua, Heart, SubhanAllah, Alhamdulillah, Ameen) — zero chat spam
 *  - Built-in Synced Mushaf drawer so every listener follows the exact Ayah together
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ENCORE, Z_INDEX } from '../constants/encoreTheme';
import { useLawaih } from '../context/LawaihContext';
import { Track } from '../types/catalog';
import { SmartArtwork } from './SmartArtwork';
import { SyncedMushafSheet } from './SyncedMushafSheet';
import { audioPhysics } from '../services/audioPhysics';
import {
  buildHalqahWsUrl,
  createHalqahRoom,
  getPhase3UserId,
  HalqahRoomState,
  HalqahTemplateType,
  HalqahTrackSummary,
  reportHalqahCoListen,
  trackToHalqahSummary,
} from '../services/phase3Service';
import { LAWAIH_TOKENS } from '../theme/tokens';

interface HalqahRoomProps {
  roomCode?: string;
  onNavigate: (path: string) => void;
}

type ReactionKey = 'dua' | 'heart' | 'subhanallah' | 'alhamdulillah' | 'ameen';

interface FloatingReaction {
  id: string;
  key: ReactionKey;
  from: string;
  offsetPct: number;
}

const REACTION_OPTIONS: Array<{ key: ReactionKey; label: string }> = [
  { key: 'dua', label: 'Dua' },
  { key: 'heart', label: 'Heart' },
  { key: 'subhanallah', label: 'SubhanAllah' },
  { key: 'alhamdulillah', label: 'Alhamdulillah' },
  { key: 'ameen', label: 'Ameen' },
];

const REACTION_KEY_SET = new Set<string>(REACTION_OPTIONS.map((r) => r.key));

const HalqahReactionSvg: React.FC<{ kind: ReactionKey; size?: number; color?: string }> = ({
  kind,
  size = 18,
  color = LAWAIH_TOKENS.textPrimary,
}) => {
  switch (kind) {
    case 'dua':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 4v6" />
          <path d="M7.5 14.5c0-2.5 1.8-4.5 4.5-4.5s4.5 2 4.5 4.5V19a2 2 0 0 1-2 2h-5a2 2 0 0 1-2-2v-4.5z" />
          <path d="M4.5 13.5 7.5 15" />
          <path d="M19.5 13.5 16.5 15" />
        </svg>
      );
    case 'heart':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 20.5 4.9 13.8a4.6 4.6 0 0 1 6.5-6.5L12 8l.6-.7a4.6 4.6 0 0 1 6.5 6.5L12 20.5z" />
        </svg>
      );
    case 'subhanallah':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2L12 3z" />
        </svg>
      );
    case 'alhamdulillah':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="7" r="2.2" />
          <circle cx="17" cy="11.5" r="2.2" />
          <circle cx="15" cy="17.5" r="2.2" />
          <circle cx="9" cy="17.5" r="2.2" />
          <circle cx="7" cy="11.5" r="2.2" />
        </svg>
      );
    case 'ameen':
    default:
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M21 12.8A8.5 8.5 0 1 1 11.2 3a6.5 6.5 0 0 0 9.8 9.8z" />
        </svg>
      );
  }
};

const ROOM_TEMPLATES: Array<{
  id: HalqahTemplateType;
  title: string;
  subtitle: string;
  accent: string;
}> = [
  {
    id: 'friday_kahf',
    title: 'Friday Surah Al-Kahf',
    subtitle: 'Pre-loaded Jumu’ah recitation room with Synced Mushaf',
    accent: ENCORE.textPrimary,
  },
  {
    id: 'tahajjud_mulk',
    title: 'Night Surah Al-Mulk',
    subtitle: 'Evening recitation for family before sleep',
    accent: ENCORE.textPrimary,
  },
  {
    id: 'seerah_circle',
    title: 'Seerah & Bayan circle',
    subtitle: 'Listen to authentic Ahl-us-Sunnah discourses together',
    accent: ENCORE.textPrimary,
  },
  {
    id: 'naat_mehfil',
    title: 'Mehfil-e-Naat & Durood',
    subtitle: 'Vocals-only Naat Sharif and Salam gathering',
    accent: ENCORE.textPrimary,
  },
];

function computeAuthoritativePositionMs(
  state: Pick<HalqahRoomState, 'playback_state' | 'position_ms' | 'server_timestamp_ms'>,
  estimatedServerNowMs: number
): number {
  const base = Math.max(0, Number(state.position_ms) || 0);
  if (state.playback_state !== 'playing') return base;
  const elapsed = Math.max(0, estimatedServerNowMs - (Number(state.server_timestamp_ms) || estimatedServerNowMs));
  return Math.round(base + elapsed);
}

function formatMs(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const HalqahRoom: React.FC<HalqahRoomProps> = ({ roomCode, onNavigate }) => {
  const { catalog, playback, showToast, openOnboarding } = useLawaih();
  const userId = useMemo(() => getPhase3UserId(), []);

  const [displayName, setDisplayName] = useState<string>(() => {
    if (Platform.OS === 'web' && typeof localStorage !== 'undefined') {
      return localStorage.getItem('lawaih_halqah_name') || 'Listener';
    }
    return 'Listener';
  });
  const [creatingTemplate, setCreatingTemplate] = useState<HalqahTemplateType | null>(null);
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [queueModeChoice, setQueueModeChoice] = useState<'host_only' | 'collaborative'>('host_only');

  // Live room state (server-authoritative from HalqahRoomDO)
  const [roomState, setRoomState] = useState<HalqahRoomState | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<'idle' | 'connecting' | 'connected' | 'reconnecting'>('idle');
  const [audioUnlocked, setAudioUnlocked] = useState<boolean>(false);
  const [localPositionMs, setLocalPositionMs] = useState<number>(0);
  const [localDurationMs, setLocalDurationMs] = useState<number>(0);
  const [reactions, setReactions] = useState<FloatingReaction[]>([]);
  const [showMushaf, setShowMushaf] = useState<boolean>(false);
  const [queuePickerOpen, setQueuePickerOpen] = useState<boolean>(false);
  const [queueSearch, setQueueSearch] = useState<string>('');
  const [guestSoftPromptVisible, setGuestSoftPromptVisible] = useState<boolean>(false);

  const wsRef = useRef<WebSocket | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const clockOffsetRef = useRef<number>(0);
  const roomStateRef = useRef<HalqahRoomState | null>(null);
  const playedIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    roomStateRef.current = roomState;
  }, [roomState]);

  const isHost = Boolean(roomState && roomState.host_id === userId);
  const canEnqueue = Boolean(isHost || roomState?.queue_mode === 'collaborative');

  const resolvedTrack = useMemo<Track | null>(() => {
    const meta = roomState?.track_meta;
    if (!meta) return null;
    const fromCat = (catalog?.tracks || []).find((t) => t.id === meta.id);
    if (fromCat) return fromCat;
    return {
      id: meta.id,
      title: meta.title,
      audio_320k_url: meta.audio_url || '',
      audio_64k_url: meta.audio_url || '',
      cover_url: meta.cover_url || undefined,
      duration_sec: meta.duration_sec || 300,
      surah_number: meta.surah_number ?? undefined,
      quran_com_reciter_id: meta.quran_com_reciter_id ?? undefined,
      reciter: {
        id: 'halqah',
        name: meta.reciter_name || 'Verified Qari',
        slug: 'scholar',
      },
      category: {
        id: 'halqah-cat',
        name: meta.category_slug || 'Quran',
        slug: meta.category_slug || 'quran',
      },
    } as Track;
  }, [roomState?.track_meta, catalog?.tracks]);

  // Report co-listening edges into `item_cooccurrence` when 2+ tracks play in the same Halqah
  useEffect(() => {
    const tid = roomState?.track_id;
    if (!roomCode || !tid) return;
    playedIdsRef.current.add(tid);
    if (playedIdsRef.current.size >= 2) {
      void reportHalqahCoListen(roomCode, Array.from(playedIdsRef.current));
    }
  }, [roomCode, roomState?.track_id]);

  // 60-second soft prompt for guest listeners (never blocks audio playback)
  useEffect(() => {
    if (!roomCode || isHost) return;
    if (Platform.OS !== 'web' || typeof localStorage === 'undefined') return;
    const alreadyOnboarded = Boolean(localStorage.getItem('lawaih_onboarding_complete_v1'));
    if (alreadyOnboarded) return;
    const timer = window.setTimeout(() => {
      setGuestSoftPromptVisible(true);
    }, 60000);
    return () => window.clearTimeout(timer);
  }, [roomCode, isHost]);

  // Sync HTMLAudioElement with server-authoritative clock (<150ms drift correction)
  const syncAudioElementToState = useCallback(
    (state: HalqahRoomState, forceSeek = false) => {
      const el = audioRef.current;
      if (!el || !state.track_meta?.audio_url) return;

      const rawUrl = state.track_meta.audio_url;
      const playableUrl =
        rawUrl.startsWith('http://') || rawUrl.startsWith('https://')
          ? `/api/media?url=${encodeURIComponent(rawUrl)}`
          : rawUrl;

      if (el.dataset.trackId !== state.track_meta.id) {
        el.dataset.trackId = state.track_meta.id;
        el.src = playableUrl;
        el.load();
        if (resolvedTrack) {
          audioPhysics.applyLoudnessNormalization(el, resolvedTrack, 1, false);
        }
      }

      const estimatedServerNow = Date.now() + clockOffsetRef.current;
      const targetMs = computeAuthoritativePositionMs(state, estimatedServerNow);
      const currentMs = Math.round((el.currentTime || 0) * 1000);
      const drift = Math.abs(targetMs - currentMs);

      if (forceSeek || drift > 150) {
        try {
          el.currentTime = Math.max(0, targetMs / 1000);
        } catch {
          // Wait until metadata loaded
        }
      }

      if (state.playback_state === 'playing') {
        const p = el.play();
        if (p && typeof p.then === 'function') {
          p.then(() => setAudioUnlocked(true)).catch(() => setAudioUnlocked(false));
        }
      } else {
        el.pause();
      }
    },
    [resolvedTrack]
  );

  // Connect to Cloudflare Durable Object WebSocket when roomCode is active
  useEffect(() => {
    if (!roomCode || Platform.OS !== 'web' || typeof WebSocket === 'undefined') return;

    let cancelled = false;
    let reconnectTimer: number | null = null;
    let pingInterval: number | null = null;

    const connect = () => {
      if (cancelled) return;
      setConnectionStatus((prev) => (prev === 'idle' ? 'connecting' : 'reconnecting'));
      const wsUrl = buildHalqahWsUrl(roomCode, userId, displayName);
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        if (cancelled) return;
        setConnectionStatus('connected');
        // Initial NTP clock sync handshake
        ws.send(JSON.stringify({ type: 'clock_ping', client_sent_ms: Date.now() }));
        pingInterval = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'clock_ping', client_sent_ms: Date.now() }));
          }
        }, 12000);
      };

      ws.onmessage = (evt) => {
        if (cancelled) return;
        try {
          const msg = JSON.parse(String(evt.data || '{}'));
          if (msg.type === 'clock_pong' && typeof msg.client_sent_ms === 'number' && typeof msg.server_now_ms === 'number') {
            const clientRecvMs = Date.now();
            const rtt = Math.max(0, clientRecvMs - msg.client_sent_ms);
            const offset = Math.round(msg.server_now_ms + rtt / 2 - clientRecvMs);
            clockOffsetRef.current = offset;
            if (roomStateRef.current) {
              syncAudioElementToState(roomStateRef.current, false);
            }
          } else if (msg.type === 'room:state') {
            const nextState: HalqahRoomState = {
              room_code: msg.room_code || roomCode,
              title: msg.title || 'Taffarus Halqah',
              template_type: msg.template_type || 'custom',
              host_id: msg.host_id || '',
              host_name: msg.host_name || 'Host',
              queue_mode: msg.queue_mode === 'collaborative' ? 'collaborative' : 'host_only',
              track_id: msg.track_id || null,
              track_meta: msg.track_meta || null,
              playback_state: msg.playback_state === 'playing' ? 'playing' : 'paused',
              position_ms: Number(msg.position_ms) || 0,
              server_timestamp_ms: Number(msg.server_timestamp_ms) || Date.now(),
              queue: Array.isArray(msg.queue) ? msg.queue : [],
              listener_count: Number(msg.listener_count) || 1,
            };
            setRoomState(nextState);
            syncAudioElementToState(nextState, false);
          } else if (msg.type === 'room:presence' && typeof msg.listener_count === 'number') {
            setRoomState((prev) =>
              prev ? { ...prev, listener_count: msg.listener_count } : prev
            );
          } else if (msg.type === 'room:reaction' && msg.reaction) {
            const rawKey = String(msg.reaction);
            const reactionKey: ReactionKey = REACTION_KEY_SET.has(rawKey)
              ? (rawKey as ReactionKey)
              : 'dua';
            const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
            const offsetPct = 15 + Math.floor(Math.random() * 70);
            setReactions((prev) => [
              ...prev.slice(-12),
              { id, key: reactionKey, from: msg.sender_name || '', offsetPct },
            ]);
            window.setTimeout(() => {
              setReactions((prev) => prev.filter((r) => r.id !== id));
            }, 2600);
          } else if (msg.type === 'room:error' && msg.message) {
            showToast(msg.message);
          }
        } catch {
          // Ignore malformed frame
        }
      };

      ws.onclose = () => {
        if (pingInterval) window.clearInterval(pingInterval);
        if (!cancelled) {
          setConnectionStatus('reconnecting');
          reconnectTimer = window.setTimeout(connect, 2500);
        }
      };
    };

    connect();

    return () => {
      cancelled = true;
      if (pingInterval) window.clearInterval(pingInterval);
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      if (audioRef.current) {
        audioRef.current.pause();
      }
    };
  }, [roomCode, userId, displayName, showToast, syncAudioElementToState]);

  // Smooth local progress ticker & continuous <150ms drift watchdog
  useEffect(() => {
    if (!roomCode || Platform.OS !== 'web') return;
    const id = window.setInterval(() => {
      const el = audioRef.current;
      const state = roomStateRef.current;
      if (el) {
        setLocalPositionMs(Math.round((el.currentTime || 0) * 1000));
        if (Number.isFinite(el.duration) && el.duration > 0) {
          setLocalDurationMs(Math.round(el.duration * 1000));
        }
      }
      if (el && state && state.playback_state === 'playing' && !el.paused) {
        const expected = computeAuthoritativePositionMs(state, Date.now() + clockOffsetRef.current);
        const drift = Math.abs(expected - Math.round((el.currentTime || 0) * 1000));
        if (drift > 220) {
          try {
            el.currentTime = expected / 1000;
          } catch {}
        }
      }
    }, 500);
    return () => window.clearInterval(id);
  }, [roomCode]);

  const sendWs = useCallback((payload: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }, []);

  const handleCreateRoom = async (templateType: HalqahTemplateType, customTrack?: Track | null) => {
    setCreatingTemplate(templateType);
    if (Platform.OS === 'web' && typeof localStorage !== 'undefined') {
      localStorage.setItem('lawaih_halqah_name', displayName.trim() || 'Host');
    }
    const res = await createHalqahRoom({
      hostName: displayName.trim() || 'Host',
      templateType,
      queueMode: queueModeChoice,
      track: customTrack ?? (templateType === 'custom' ? playback.currentTrack : null),
    });
    setCreatingTemplate(null);
    if (res.ok && res.room_code) {
      showToast('Halqah room created. Share the link to listen together.');
      onNavigate(`/halqah/${encodeURIComponent(res.room_code)}`);
    } else {
      showToast(res.error || 'Could not create Halqah room');
    }
  };

  const handleCopyInvite = async () => {
    if (!roomCode || typeof navigator === 'undefined') return;
    const url = `https://taffarus.com/halqah/${encodeURIComponent(roomCode)}`;
    await navigator.clipboard?.writeText(url).catch(() => {});
    showToast('Halqah invite link copied');
  };

  const handleTogglePlayPause = () => {
    if (!isHost || !roomState) return;
    const el = audioRef.current;
    const posMs = el ? Math.round((el.currentTime || 0) * 1000) : roomState.position_ms;
    sendWs({
      type: 'host:playback',
      playback_state: roomState.playback_state === 'playing' ? 'paused' : 'playing',
      position_ms: posMs,
    });
  };

  const handleSeek = (nextMs: number) => {
    if (!isHost || !roomState) return;
    sendWs({
      type: 'host:playback',
      playback_state: roomState.playback_state,
      position_ms: Math.max(0, Math.round(nextMs)),
    });
  };

  const handleEnqueueTrack = (t: Track) => {
    const summary: HalqahTrackSummary = trackToHalqahSummary(t);
    if (isHost && !roomState?.track_meta) {
      sendWs({ type: 'host:set_track', track: summary, position_ms: 0, auto_play: true });
    } else {
      sendWs({ type: 'queue:add', track: summary });
    }
    showToast(`Added "${t.title}" to Halqah queue`);
    setQueuePickerOpen(false);
  };

  const filteredCatalogTracks = useMemo(() => {
    const all = (catalog?.tracks || []).filter((t) => !t.is_live_stream);
    const q = queueSearch.trim().toLowerCase();
    if (!q) return all.slice(0, 24);
    return all
      .filter(
        (t) =>
          t.title.toLowerCase().includes(q) ||
          (t.reciter?.name || '').toLowerCase().includes(q) ||
          (t.category?.slug || '').toLowerCase().includes(q)
      )
      .slice(0, 24);
  }, [catalog?.tracks, queueSearch]);

  if (Platform.OS !== 'web') return null;

  // -------------------------------------------------------------------------
  // LOBBY VIEW (/halqah without a room code)
  // -------------------------------------------------------------------------
  if (!roomCode) {
    return (
      <div style={{ minHeight: '100%', padding: '24px 24px 120px', maxWidth: 980, margin: '0 auto' }}>
        <div
          style={{
            backgroundColor: ENCORE.bgSurface,
            borderRadius: 16,
            padding: 24,
            border: `1px solid ${ENCORE.borderSubtle}`,
            marginBottom: 24,
          }}
        >
          <div style={{ fontSize: 12, fontWeight: 600, color: ENCORE.textSecondary, textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 6 }}>
            Listen together now
          </div>
          <h1 style={{ color: LAWAIH_TOKENS.textPrimary, fontSize: 32, fontWeight: 700, margin: '0 0 12px' }}>
            Taffarus Halqah
          </h1>
          <p style={{ color: ENCORE.textSecondary, fontSize: 16, lineHeight: 1.6, maxWidth: 680, margin: '0 0 8px' }}>
            Listen to Surah Al-Kahf on Fridays, Quran Tilawat, Bayans, or Naat Sharif in sync with family and friends. No login required.
          </p>
          <p data-testid="halqah-guest-notice" style={{ color: ENCORE.textSubdued, fontSize: 13, lineHeight: 1.5, maxWidth: 680, margin: '0 0 20px' }}>
            Guest visibility: your display name and reactions are visible to listeners in the room. Want a shared playlist instead? Use <button type="button" onClick={() => onNavigate('/blend')} style={{ background: 'transparent', border: 'none', padding: 0, color: ENCORE.accentPrimary, fontWeight: 600, fontSize: 13, cursor: 'pointer', textDecoration: 'underline' }}>Blend</button>.
          </p>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>
            <input
              type="text"
              aria-label="Your display name"
              autoComplete="nickname"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Your display name"
              style={{
                height: 42,
                padding: '0 12px',
                borderRadius: 8,
                border: `1px solid ${ENCORE.borderSubtle}`,
                backgroundColor: LAWAIH_TOKENS.bgEditorial,
                color: LAWAIH_TOKENS.textPrimary,
                fontSize: 14,
                minWidth: 190,
              }}
            />

            <button
              type="button"
              onClick={() =>
                setQueueModeChoice((m) => (m === 'host_only' ? 'collaborative' : 'host_only'))
              }
              style={{
                height: 42,
                padding: '0 16px',
                borderRadius: 8,
                border: `1px solid ${ENCORE.borderSubtle}`,
                backgroundColor: LAWAIH_TOKENS.bgEditorial,
                color: LAWAIH_TOKENS.textPrimary,
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Queue: {queueModeChoice === 'host_only' ? 'Host only' : 'Collaborative'}
            </button>

            <button
              type="button"
              disabled={creatingTemplate !== null}
              onClick={() => handleCreateRoom('custom', playback.currentTrack)}
              style={{
                height: 42,
                padding: '0 20px',
                borderRadius: 9999,
                border: 'none',
                backgroundColor: ENCORE.accentPrimary,
                color: ENCORE.accentOnPrimary,
                fontSize: 14,
                fontWeight: 600,
                cursor: creatingTemplate !== null ? 'not-allowed' : 'pointer',
                opacity: creatingTemplate !== null ? 0.5 : 1,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
              }}
            >
              {creatingTemplate === 'custom'
                ? 'Creating room…'
                : playback.currentTrack
                  ? 'Start with now playing'
                  : 'Start live Halqah'}
            </button>
          </div>
        </div>

        {/* Join an existing Halqah by code */}
        <div
          style={{
            backgroundColor: ENCORE.bgCardSolid,
            borderRadius: 12,
            padding: 16,
            border: `1px solid ${ENCORE.borderSubtle}`,
            marginBottom: 24,
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: 12,
          }}
        >
          <label
            htmlFor="halqah-join-code"
            style={{ color: LAWAIH_TOKENS.textPrimary, fontSize: 14, fontWeight: 600 }}
          >
            Have a Halqah code?
          </label>
          <input
            id="halqah-join-code"
            type="text"
            autoComplete="off"
            spellCheck={false}
            value={joinCodeInput}
            onChange={(e) => setJoinCodeInput(e.target.value)}
            placeholder="Paste code or link (e.g. a7k2p9x)"
            style={{
              flex: 1,
              minWidth: 200,
              height: 38,
              padding: '0 12px',
              borderRadius: 8,
              border: `1px solid ${ENCORE.borderSubtle}`,
              backgroundColor: LAWAIH_TOKENS.bgBase,
              color: LAWAIH_TOKENS.textPrimary,
              fontSize: 14,
            }}
          />
          <button
            type="button"
            onClick={() => {
              const cleaned = joinCodeInput
                .trim()
                .replace(/^.*\/halqah\//i, '')
                .replace(/[^a-zA-Z0-9_-]/g, '');
              if (!cleaned) {
                showToast('Enter a valid Halqah room code');
                return;
              }
              onNavigate(`/halqah/${encodeURIComponent(cleaned)}`);
            }}
            style={{
              height: 38,
              padding: '0 16px',
              borderRadius: 9999,
              border: 'none',
              backgroundColor: ENCORE.accentPrimary,
              color: ENCORE.accentOnPrimary,
              fontSize: 13,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Join room
          </button>
        </div>

        {/* Curated Room Templates (Friday Surah Al-Kahf, Night Al-Mulk, etc.) */}
        <h2 style={{ color: LAWAIH_TOKENS.textPrimary, fontSize: 20, fontWeight: 600, margin: '0 0 16px' }}>
          Room templates
        </h2>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
            gap: 16,
          }}
        >
          {ROOM_TEMPLATES.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              disabled={creatingTemplate !== null}
              onClick={() => handleCreateRoom(tpl.id)}
              style={{
                textAlign: 'start',
                padding: 16,
                borderRadius: 12,
                backgroundColor: ENCORE.bgCardSolid,
                border: `1px solid ${ENCORE.borderSubtle}`,
                cursor: creatingTemplate !== null ? 'not-allowed' : 'pointer',
                opacity: creatingTemplate !== null ? 0.5 : 1,
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div style={{ color: LAWAIH_TOKENS.textPrimary, fontSize: 16, fontWeight: 600 }}>{tpl.title}</div>
              <div style={{ color: ENCORE.textSecondary, fontSize: 13, lineHeight: 1.5 }}>{tpl.subtitle}</div>
              <div style={{ marginTop: 'auto', color: tpl.accent, fontSize: 13, fontWeight: 600 }}>
                {creatingTemplate === tpl.id ? 'Starting room…' : 'Start room'}
              </div>
            </button>
          ))}
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // ACTIVE LIVE ROOM VIEW (/halqah/:code)
  // -------------------------------------------------------------------------
  const effectiveDurationMs =
    localDurationMs || ((roomState?.track_meta?.duration_sec || 300) * 1000);
  const progressPct =
    effectiveDurationMs > 0 ? Math.min(100, (localPositionMs / effectiveDurationMs) * 100) : 0;

  return (
    <div style={{ minHeight: '100%', padding: '20px 24px 120px', maxWidth: 960, margin: '0 auto', position: 'relative' }}>
      {/* Dedicated synced audio element for Halqah */}
      <audio
        ref={audioRef}
        crossOrigin="anonymous"
        preload="auto"
        onEnded={() => {
          if (isHost) sendWs({ type: 'host:next' });
        }}
      />

      {/* Floating Silent Reactions */}
      <div
        style={{
          pointerEvents: 'none',
          position: 'fixed',
          inset: 0,
          overflow: 'hidden',
          zIndex: Z_INDEX.POPOVER_MENU,
        }}
      >
        {reactions.map((r) => (
          <div
            key={r.id}
            style={{
              position: 'absolute',
              bottom: 130,
              insetInlineStart: `${r.offsetPct}%`,
              width: 42,
              height: 42,
              borderRadius: '50%',
              backgroundColor: ENCORE.bgElevated,
              border: `1px solid ${ENCORE.borderSubtle}`,
              boxShadow: ENCORE.shadowMd,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              animation: 'fadeIn 250ms ease',
            }}
          >
            <HalqahReactionSvg kind={r.key} size={20} color={ENCORE.textPrimary} />
          </div>
        ))}
      </div>

      {/* Top Room Header */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          marginBottom: 20,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <button
            type="button"
            aria-label="Back to Halqah lobby"
            onClick={() => onNavigate('/halqah')}
            style={{
              width: 36,
              height: 36,
              borderRadius: '50%',
              border: 'none',
              backgroundColor: ENCORE.bgElevated,
              color: LAWAIH_TOKENS.textPrimary,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Ionicons name="arrow-back" size={18} color="currentColor" />
          </button>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span
                aria-hidden="true"
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: '50%',
                  backgroundColor: connectionStatus === 'connected' ? ENCORE.stateSuccess : ENCORE.stateWarning,
                }}
              />
              <span
                style={{
                  color: connectionStatus === 'connected' ? ENCORE.stateSuccess : ENCORE.stateWarning,
                  fontSize: 12,
                  fontWeight: 600,
                  textTransform: 'uppercase',
                }}
              >
                {connectionStatus === 'connected' ? 'Live Halqah' : 'Syncing room…'}
              </span>
              <span style={{ color: ENCORE.textSecondary, fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>
                · {roomState?.listener_count || 1} listening
              </span>
            </div>
            <h1 style={{ color: LAWAIH_TOKENS.textPrimary, fontSize: 24, fontWeight: 700, margin: '2px 0 0' }}>
              {roomState?.title || `Halqah #${roomCode}`}
            </h1>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button
            type="button"
            onClick={handleCopyInvite}
            style={{
              height: 38,
              padding: '0 16px',
              borderRadius: 9999,
              border: 'none',
              backgroundColor: ENCORE.accentPrimary,
              color: ENCORE.accentOnPrimary,
              fontSize: 13,
              fontWeight: 600,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
            }}
          >
            Invite link
          </button>
          <button
            type="button"
            onClick={() => setShowMushaf((v) => !v)}
            style={{
              height: 38,
              padding: '0 16px',
              borderRadius: 9999,
              border: `1px solid ${ENCORE.borderSubtle}`,
              backgroundColor: showMushaf ? ENCORE.accentPrimary : ENCORE.bgElevated,
              color: showMushaf ? ENCORE.accentOnPrimary : ENCORE.textPrimary,
              fontSize: 13,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            {showMushaf ? 'Hide Mushaf' : 'Synced Mushaf'}
          </button>
        </div>
      </div>

      {/* Guest Audio Unlock Prompt (for browsers blocking autoplay until first tap) */}
      {!audioUnlocked && roomState?.playback_state === 'playing' && roomState?.track_meta ? (
        <div
          style={{
            backgroundColor: ENCORE.bgSurface,
            border: `1px solid ${ENCORE.borderHover}`,
            borderRadius: 12,
            padding: '12px 16px',
            marginBottom: 16,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <span style={{ color: LAWAIH_TOKENS.textPrimary, fontSize: 14, fontWeight: 600 }}>
            Tap to tune in live with {roomState.host_name}&apos;s Halqah audio
          </span>
          <button
            type="button"
            onClick={() => {
              if (roomState) syncAudioElementToState(roomState, true);
            }}
            style={{
              height: 34,
              padding: '0 16px',
              borderRadius: 9999,
              border: 'none',
              backgroundColor: ENCORE.accentPrimary,
              color: ENCORE.accentOnPrimary,
              fontSize: 13,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Join live audio
          </button>
        </div>
      ) : null}

      {/* 60-Second Soft Onboarding Prompt for New Guests */}
      {guestSoftPromptVisible ? (
        <div
          style={{
            backgroundColor: ENCORE.bgSurface,
            border: `1px solid ${ENCORE.borderHover}`,
            borderRadius: 12,
            padding: '12px 16px',
            marginBottom: 16,
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <span style={{ color: LAWAIH_TOKENS.textPrimary, fontSize: 14 }}>
            Personalize your ad-free Taffarus feed.
          </span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              onClick={() => {
                setGuestSoftPromptVisible(false);
                openOnboarding();
              }}
              style={{
                height: 32,
                padding: '0 16px',
                borderRadius: 9999,
                border: 'none',
                backgroundColor: ENCORE.accentPrimary,
                color: ENCORE.accentOnPrimary,
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Personalize feed
            </button>
            <button
              type="button"
              onClick={() => setGuestSoftPromptVisible(false)}
              style={{
                height: 32,
                padding: '0 12px',
                borderRadius: 9999,
                border: 'none',
                background: 'transparent',
                color: ENCORE.textSecondary,
                fontSize: 13,
                cursor: 'pointer',
              }}
            >
              Later
            </button>
          </div>
        </div>
      ) : null}

      {/* Main Stage Player Card */}
      <div
        style={{
          backgroundColor: ENCORE.bgSurface,
          borderRadius: 16,
          padding: 24,
          border: `1px solid ${ENCORE.borderSubtle}`,
          marginBottom: 20,
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 20, alignItems: 'center' }}>
          <SmartArtwork
            uri={roomState?.track_meta?.cover_url || undefined}
            title={roomState?.track_meta?.title || 'Taffarus Halqah'}
            categoryHint={roomState?.track_meta?.category_slug || 'quran'}
            size={128}
            borderRadius={12}
          />
          <div style={{ flex: 1, minWidth: 220 }}>
            <div style={{ color: ENCORE.textSecondary, fontSize: 12, fontWeight: 600, marginBottom: 4 }}>
              {isHost ? 'You are host' : `Hosted by ${roomState?.host_name || 'host'}`}
            </div>
            <div style={{ color: LAWAIH_TOKENS.textPrimary, fontSize: 24, fontWeight: 700, marginBottom: 4 }}>
              {roomState?.track_meta?.title || 'Select a Surah, Bayan, or Naat to begin'}
            </div>
            <div style={{ color: ENCORE.textSecondary, fontSize: 14, marginBottom: 16 }}>
              {roomState?.track_meta?.reciter_name || 'Verified Ahl-us-Sunnah catalog'}
            </div>

            {/* Progress Bar */}
            <div style={{ marginBottom: 16 }}>
              <div
                onClick={(e) => {
                  if (!isHost || !effectiveDurationMs) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                  handleSeek(ratio * effectiveDurationMs);
                }}
                style={{
                  height: 6,
                  borderRadius: 9999,
                  backgroundColor: ENCORE.bgCharcoal,
                  cursor: isHost ? 'pointer' : 'default',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    width: `${progressPct}%`,
                    height: '100%',
                    backgroundColor: ENCORE.accentPrimary,
                    transition: 'width 260ms cubic-bezier(0.2, 0, 0, 1)',
                  }}
                />
              </div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  marginTop: 8,
                  color: ENCORE.textSecondary,
                  fontSize: 12,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                <span>{formatMs(localPositionMs)}</span>
                <span>{formatMs(effectiveDurationMs)}</span>
              </div>
            </div>

            {/* Playback & Reaction Controls */}
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
              {isHost ? (
                <>
                  <button
                    type="button"
                    onClick={handleTogglePlayPause}
                    style={{
                      height: 42,
                      padding: '0 20px',
                      borderRadius: 9999,
                      border: 'none',
                      backgroundColor: ENCORE.accentPrimary,
                      color: ENCORE.accentOnPrimary,
                      fontSize: 14,
                      fontWeight: 600,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 8,
                    }}
                  >
                    <Ionicons
                      name={roomState?.playback_state === 'playing' ? 'pause' : 'play'}
                      size={18}
                      color={ENCORE.accentOnPrimary}
                    />
                    {roomState?.playback_state === 'playing' ? 'Pause' : 'Play'}
                  </button>
                  <button
                    type="button"
                    onClick={() => sendWs({ type: 'host:next' })}
                    style={{
                      height: 42,
                      padding: '0 16px',
                      borderRadius: 9999,
                      border: `1px solid ${ENCORE.borderSubtle}`,
                      backgroundColor: ENCORE.bgElevated,
                      color: LAWAIH_TOKENS.textPrimary,
                      fontSize: 13,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Next track
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      sendWs({
                        type: 'host:queue_mode',
                        queue_mode: roomState?.queue_mode === 'host_only' ? 'collaborative' : 'host_only',
                      })
                    }
                    style={{
                      height: 42,
                      padding: '0 16px',
                      borderRadius: 9999,
                      border: `1px solid ${ENCORE.borderSubtle}`,
                      backgroundColor: 'transparent',
                      color: ENCORE.textSecondary,
                      fontSize: 13,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    {roomState?.queue_mode === 'collaborative' ? 'Collaborative queue' : 'Host-only queue'}
                  </button>
                </>
              ) : null}

              {/* Silent Spiritual Reactions (Zero chat spam) */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginInlineStart: 'auto' }}>
                {REACTION_OPTIONS.map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    aria-label={`Send ${opt.label} reaction`}
                    title={opt.label}
                    onClick={() => sendWs({ type: 'reaction', reaction: opt.key })}
                    style={{
                      width: 38,
                      height: 38,
                      borderRadius: '50%',
                      border: `1px solid ${ENCORE.borderSubtle}`,
                      backgroundColor: ENCORE.bgElevated,
                      color: ENCORE.textPrimary,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <HalqahReactionSvg kind={opt.key} size={17} color="currentColor" />
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Synced Mushaf Drawer inside Halqah */}
      {showMushaf && resolvedTrack ? (
        <div
          style={{
            backgroundColor: ENCORE.bgCardSolid,
            borderRadius: 12,
            padding: 16,
            border: `1px solid ${ENCORE.borderSubtle}`,
            marginBottom: 20,
          }}
        >
          <SyncedMushafSheet
            track={resolvedTrack}
            positionMillis={localPositionMs}
            durationMillis={effectiveDurationMs}
            onSeekTo={(ms) => {
              if (isHost) handleSeek(ms);
            }}
            onShareAyah={(quote) => {
              navigator.clipboard?.writeText(quote).catch(() => {});
              showToast('Ayah copied');
            }}
          />
        </div>
      ) : null}

      {/* Shared Queue */}
      <div
        style={{
          backgroundColor: ENCORE.bgCardSolid,
          borderRadius: 12,
          padding: 16,
          border: `1px solid ${ENCORE.borderSubtle}`,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
          <div>
            <div
              style={{
                color: LAWAIH_TOKENS.textPrimary,
                fontSize: 16,
                fontWeight: 600,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              Up next ({roomState?.queue?.length || 0})
            </div>
            <div style={{ color: ENCORE.textSecondary, fontSize: 13 }}>
              {roomState?.queue_mode === 'collaborative'
                ? 'Anyone in the room can add verified tracks to the queue'
                : 'Only the host controls the queue'}
            </div>
          </div>
          {canEnqueue ? (
            <button
              type="button"
              onClick={() => setQueuePickerOpen((v) => !v)}
              style={{
                height: 36,
                padding: '0 16px',
                borderRadius: 9999,
                border: 'none',
                backgroundColor: ENCORE.bgElevated,
                color: LAWAIH_TOKENS.textPrimary,
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              {queuePickerOpen ? 'Close' : '+ Add track'}
            </button>
          ) : null}
        </div>

        {queuePickerOpen ? (
          <div style={{ marginBottom: 16, padding: 12, borderRadius: 8, backgroundColor: LAWAIH_TOKENS.bgBase }}>
            <input
              type="text"
              aria-label="Search Surahs, Bayans, or Naats"
              autoComplete="off"
              value={queueSearch}
              onChange={(e) => setQueueSearch(e.target.value)}
              placeholder="Search Surahs, Bayans, or Naats…"
              style={{
                width: '100%',
                height: 38,
                padding: '0 12px',
                borderRadius: 8,
                border: `1px solid ${ENCORE.borderSubtle}`,
                backgroundColor: LAWAIH_TOKENS.bgEditorial,
                color: LAWAIH_TOKENS.textPrimary,
                fontSize: 14,
                marginBottom: 12,
                boxSizing: 'border-box',
              }}
            />
            <div style={{ maxHeight: 240, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
              {filteredCatalogTracks.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => handleEnqueueTrack(t)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    padding: '8px 12px',
                    borderRadius: 8,
                    border: 'none',
                    backgroundColor: LAWAIH_TOKENS.bgEditorial,
                    color: LAWAIH_TOKENS.textPrimary,
                    cursor: 'pointer',
                    textAlign: 'start',
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 14, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {t.title}
                    </div>
                    <div style={{ fontSize: 12, color: ENCORE.textSecondary }}>
                      {t.reciter?.name || 'Verified scholar'}
                    </div>
                  </div>
                  <Ionicons name="add-circle-outline" size={20} color={ENCORE.accentPrimary} />
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {(roomState?.queue || []).length === 0 ? (
          <div style={{ color: ENCORE.textSecondary, fontSize: 14, padding: '12px 0' }}>
            Queue is empty. {canEnqueue ? 'Tap "+ Add track" to add a Surah, Bayan, or Naat.' : ''}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {(roomState?.queue || []).map((item, idx) => (
              <div
                key={`${item.id}-${idx}`}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  padding: '8px 12px',
                  borderRadius: 8,
                  backgroundColor: LAWAIH_TOKENS.bgEditorial,
                }}
              >
                <span style={{ color: ENCORE.textSecondary, fontSize: 13, fontVariantNumeric: 'tabular-nums', width: 20 }}>
                  {idx + 1}
                </span>
                <SmartArtwork
                  uri={item.cover_url || undefined}
                  title={item.title}
                  categoryHint={item.category_slug || 'quran'}
                  size={40}
                  borderRadius={6}
                />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ color: LAWAIH_TOKENS.textPrimary, fontSize: 14, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {item.title}
                  </div>
                  <div style={{ color: ENCORE.textSecondary, fontSize: 13 }}>
                    {item.reciter_name || 'Verified scholar'}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
