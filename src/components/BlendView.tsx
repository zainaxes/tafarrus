/**
 * Taffarus Phase 3 — "Taffarus Blend" (Viral 1-to-1 Shared Taste Mix)
 *
 * - Generate a shareable `/blend/<token>` invite link with one tap
 * - Computes fused vector `v_blend = normalize(0.5 * v_A + 0.5 * v_B)` + Spiritual Harmony %
 * - Interleaves a fair 50/50 30-track playlist (15 from User A, 15 from User B)
 * - Fast-tracks non-Lawaih friends through a 15-second taste picker or Spotify/YouTube MigrationImporter
 *   so they immediately generate a real Blend without any login wall
 * - One-tap PNG Story Card export via `shareCardGenerator.ts`
 */

import React, { useEffect, useMemo, useState } from 'react';
import { Platform } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ENCORE } from '../constants/encoreTheme';
import { useLawaih } from '../context/LawaihContext';
import { Track } from '../types/catalog';
import { SmartArtwork } from './SmartArtwork';
import { MigrationImporter } from './MigrationImporter';
import {
  acceptBlendInvite,
  BlendPlaylistData,
  createBlendInvite,
  fetchBlendByToken,
} from '../services/phase3Service';
import {
  downloadOrShareCardPng,
  generateRecapStoryCard,
} from '../services/shareCardGenerator';
import { LAWAIH_TOKENS } from '../theme/tokens';

interface BlendViewProps {
  inviteToken?: string;
  onNavigate: (path: string) => void;
}

export const BlendView: React.FC<BlendViewProps> = ({ inviteToken, onNavigate }) => {
  const { catalog, playTrack, createPlaylist, completeOnboarding, showToast } = useLawaih();

  const [myName, setMyName] = useState<string>(() => {
    if (Platform.OS === 'web' && typeof localStorage !== 'undefined') {
      return localStorage.getItem('lawaih_blend_name') || 'Friend';
    }
    return 'Friend';
  });
  const [creating, setCreating] = useState(false);
  const [createdShareUrl, setCreatedShareUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(Boolean(inviteToken));
  const [failure, setFailure] = useState<'expired' | 'unavailable' | 'offline' | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [inviteInfo, setInviteInfo] = useState<{ invite_token: string; creator_name: string } | null>(null);
  const [blend, setBlend] = useState<BlendPlaylistData | null>(null);
  const [accepting, setAccepting] = useState(false);
  const [exportingCard, setExportingCard] = useState(false);
  const [showImporter, setShowImporter] = useState(false);
  const [fastPickedScholars, setFastPickedScholars] = useState<string[]>([]);

  const isFreshVisitor = useMemo(() => {
    if (Platform.OS !== 'web' || typeof localStorage === 'undefined') return false;
    return !localStorage.getItem('lawaih_onboarding_complete_v1');
  }, []);

  useEffect(() => {
    if (!inviteToken) {
      setBlend(null);
      setInviteInfo(null);
      return;
    }
    let active = true;
    setLoading(true);
    setFailure(null);
    setInviteInfo(null);
    setBlend(null);
    fetchBlendByToken(inviteToken)
      .then((res) => {
        if (!active) return;
        if (res.status === 'expired' || res.status === 'unavailable') {
          setFailure(res.status);
        } else if (res.ok && res.blend) {
          setBlend(res.blend);
          setInviteInfo(null);
        } else if (res.ok && res.status === 'pending' && res.invite) {
          setInviteInfo(res.invite);
          setBlend(null);
        } else {
          setFailure('offline');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [inviteToken, attempt]);

  const handleCreateInvite = async () => {
    setCreating(true);
    if (Platform.OS === 'web' && typeof localStorage !== 'undefined') {
      localStorage.setItem('lawaih_blend_name', myName.trim() || 'Listener');
    }
    const res = await createBlendInvite(myName.trim() || 'Listener');
    setCreating(false);
    if (res.ok && res.share_url) {
      setCreatedShareUrl(res.share_url);
      navigator.clipboard?.writeText(res.share_url).catch(() => {});
      showToast('Blend invite link copied. Share it on WhatsApp.');
    } else {
      showToast(res.error || 'Could not create Blend invite');
    }
  };

  const handleAcceptBlend = async () => {
    if (!inviteToken) return;
    setAccepting(true);
    if (Platform.OS === 'web' && typeof localStorage !== 'undefined') {
      localStorage.setItem('lawaih_blend_name', myName.trim() || 'Friend');
    }
    // If a new friend picked 1–3 scholars in the 15-second picker, seed their vector first
    if (fastPickedScholars.length > 0) {
      await completeOnboarding({
        scholarIds: fastPickedScholars,
        languages: ['Arabic', 'Urdu', 'English'],
        intents: ['quran', 'bayan', 'naat'],
      });
    }
    const res = await acceptBlendInvite(inviteToken, myName.trim() || 'Friend');
    setAccepting(false);
    if (res.ok && res.blend) {
      setBlend(res.blend);
      setInviteInfo(null);
      showToast(`Taffarus Blend created (${res.blend.harmony_pct}% harmony).`);
    } else if (res.status === 'expired') {
      setInviteInfo(null);
      setFailure('expired');
    } else {
      showToast(res.error || 'Could not generate Blend');
    }
  };

  const playableTracks = useMemo<Track[]>(() => {
    if (!blend) return [];
    const byId = new Map((catalog?.tracks || []).map((t) => [t.id, t]));
    return blend.tracks
      .map((entry) => {
        const match = byId.get(entry.track_id);
        if (match) return match;
        if (!entry.audio_url) return null;
        return {
          id: entry.track_id,
          title: entry.title,
          audio_320k_url: entry.audio_url,
          audio_64k_url: entry.audio_url,
          cover_url: entry.cover_url || undefined,
          duration_sec: entry.duration_sec || 300,
          surah_number: entry.surah_number ?? undefined,
          quran_com_reciter_id: entry.quran_com_reciter_id ?? undefined,
          reciter: {
            id: entry.reciter_id || 'blend',
            name: entry.reciter_name || 'Verified Scholar',
            slug: 'scholar',
          },
          category: {
            id: 'blend-cat',
            name: entry.category_slug || 'quran',
            slug: entry.category_slug || 'quran',
          },
        } as Track;
      })
      .filter((t): t is Track => Boolean(t));
  }, [blend, catalog?.tracks]);

  const handleExportBlendCard = async () => {
    if (!blend) return;
    setExportingCard(true);
    try {
      const { dataUrl, blob } = await generateRecapStoryCard({
        periodLabel: 'TAFFARUS SPIRITUAL BLEND',
        headline: `${blend.user_a_name} + ${blend.user_b_name}`,
        metricValue: `${blend.harmony_pct}%`,
        metricLabel: 'Spiritual Harmony Match',
        secondaryLine: blend.shared_top_reciter_name
          ? `United by ${blend.shared_top_reciter_name} & 30 shared tracks`
          : '30 hand-blended Ahl-us-Sunnah recitations, bayans & naats',
        badgeTitle: blend.shared_top_reciter_name || 'Ahl-us-Sunnah Harmony',
        badgeSubtitle: 'Create your own free Blend at taffarus.com/blend',
        artworkUrl: blend.tracks[0]?.cover_url || null,
        accentHex: LAWAIH_TOKENS.accentPrimary,
      });
      await downloadOrShareCardPng(
        dataUrl,
        blob,
        `lawaih-blend-${blend.harmony_pct}.png`,
        `${blend.user_a_name} & ${blend.user_b_name} have ${blend.harmony_pct}% Spiritual Harmony on Taffarus!`,
        `https://taffarus.com/blend/${encodeURIComponent(blend.invite_token)}`
      );
      showToast('Blend Harmony card ready to share');
    } finally {
      setExportingCard(false);
    }
  };

  if (Platform.OS !== 'web') return null;

  return (
    <div style={{ minHeight: '100%', padding: '28px 24px 120px', maxWidth: 940, margin: '0 auto' }}>
      {/* CREATE INVITE VIEW (/blend) */}
      {!inviteToken ? (
        <div
          style={{
            backgroundColor: LAWAIH_TOKENS.bgEditorial,
            borderRadius: 16,
            padding: 32,
            border: `1px solid ${ENCORE.borderSubtle}`,
            boxShadow: ENCORE.shadowSm,
          }}
        >
          <div style={{ fontSize: 12, fontWeight: 600, color: ENCORE.textSecondary, textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 6 }}>
            Make a shared playlist
          </div>
          <h1 style={{ color: LAWAIH_TOKENS.textPrimary, fontSize: 32, fontWeight: 700, margin: '0 0 12px' }}>
            Blend your listening with a friend
          </h1>
          <p style={{ color: ENCORE.textSecondary, fontSize: 14, lineHeight: 1.65, maxWidth: 640, margin: '0 0 8px' }}>
            Send an invite link to a friend or spouse. Taffarus combines your favorite Qaris, scholars, and Naat Khawans into a 50/50 playlist with your harmony score.
          </p>
          <p data-testid="blend-guest-notice" style={{ color: ENCORE.textSubdued, fontSize: 13, lineHeight: 1.5, maxWidth: 640, margin: '0 0 20px' }}>
            Guest visibility: your first name and shared mix are visible only to people with this invite link. Want to listen live together instead? Use <button type="button" onClick={() => onNavigate('/halqah')} style={{ background: 'transparent', border: 'none', padding: 0, color: ENCORE.accentPrimary, fontWeight: 600, fontSize: 13, cursor: 'pointer', textDecoration: 'underline' }}>Halqah</button>.
          </p>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>
            <input
              type="text"
              aria-label="Your first name"
              autoComplete="given-name"
              value={myName}
              onChange={(e) => setMyName(e.target.value)}
              placeholder="Your first name"
              style={{
                height: 44,
                padding: '0 16px',
                borderRadius: 8,
                border: `1px solid ${ENCORE.borderSubtle}`,
                backgroundColor: LAWAIH_TOKENS.bgBase,
                color: LAWAIH_TOKENS.textPrimary,
                fontSize: 14,
                minWidth: 210,
              }}
            />
            <button
              type="button"
              disabled={creating}
              onClick={handleCreateInvite}
              style={{
                height: 44,
                padding: '0 24px',
                borderRadius: 9999,
                border: 'none',
                backgroundColor: ENCORE.accentPrimary,
                color: ENCORE.accentOnPrimary,
                fontSize: 14,
                fontWeight: 600,
                opacity: creating ? 0.5 : 1,
                cursor: creating ? 'not-allowed' : 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
              }}
            >
              {creating ? 'Creating link…' : 'Create Blend invite link'}
            </button>
          </div>

          {createdShareUrl ? (
            <div
              style={{
                marginTop: 24,
                padding: 16,
                borderRadius: 12,
                backgroundColor: LAWAIH_TOKENS.bgBase,
                border: `1px solid ${ENCORE.borderStrong}`,
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
              }}
            >
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ color: ENCORE.accentPrimary, fontSize: 12, fontWeight: 600, marginBottom: 4 }}>
                  Invite link
                </div>
                <div style={{ color: LAWAIH_TOKENS.textPrimary, fontSize: 14, wordBreak: 'break-all' }}>{createdShareUrl}</div>
              </div>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(createdShareUrl).catch(() => {});
                  showToast('Blend link copied');
                }}
                style={{
                  height: 36,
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
                Copy link
              </button>
            </div>
          ) : null}
        </div>
      ) : loading ? (
        <div style={{ color: ENCORE.textSecondary, fontSize: 14, padding: 24 }}>
          Loading Taffarus Blend…
        </div>
      ) : inviteInfo && !blend ? (
        /* INVITE ACCEPTANCE & ZERO-FRICTION 15s ONBOARDING / IMPORTER FUNNEL */
        <div
          style={{
            backgroundColor: LAWAIH_TOKENS.bgEditorial,
            borderRadius: 16,
            padding: 28,
            border: `1px solid ${ENCORE.borderSubtle}`,
            boxShadow: ENCORE.shadowSm,
          }}
        >
          <h1 style={{ color: LAWAIH_TOKENS.textPrimary, fontSize: 32, fontWeight: 700, margin: '0 0 12px' }}>
            {inviteInfo.creator_name} invited you to a Taffarus Blend
          </h1>
          <p style={{ color: ENCORE.textSecondary, fontSize: 14, lineHeight: 1.6, margin: '0 0 24px' }}>
            Combine your favorite Sunni Qaris, scholars, and Naats into a 30-track playlist.
          </p>

          {/* Fast-Track 15-Second Scholar Picker for brand-new friends */}
          {isFreshVisitor && (catalog?.reciters || []).length > 0 ? (
            <div style={{ marginBottom: 24 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                <span style={{ color: LAWAIH_TOKENS.textPrimary, fontSize: 14, fontWeight: 600 }}>
                  Pick favorite Qaris or scholars
                </span>
                <button
                  type="button"
                  onClick={() => setShowImporter(true)}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: ENCORE.accentPrimary,
                    fontSize: 13,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Import from Spotify or YouTube
                </button>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {(catalog?.reciters || []).slice(0, 12).map((rec) => {
                  const selected = fastPickedScholars.includes(rec.id);
                  return (
                    <button
                      key={rec.id}
                      type="button"
                      onClick={() =>
                        setFastPickedScholars((prev) =>
                          prev.includes(rec.id)
                            ? prev.filter((id) => id !== rec.id)
                            : prev.length < 5
                              ? [...prev, rec.id]
                              : prev
                        )
                      }
                      style={{
                        height: 36,
                        padding: '0 16px',
                        borderRadius: 9999,
                        border: `1px solid ${selected ? ENCORE.accentPrimary : ENCORE.borderSubtle}`,
                        backgroundColor: selected ? ENCORE.accentPrimary : LAWAIH_TOKENS.bgBase,
                        color: selected ? ENCORE.accentOnPrimary : LAWAIH_TOKENS.textPrimary,
                        fontSize: 13,
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      {rec.name}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>
            <input
              type="text"
              aria-label="Your name"
              autoComplete="given-name"
              value={myName}
              onChange={(e) => setMyName(e.target.value)}
              placeholder="Your name"
              style={{
                height: 44,
                padding: '0 16px',
                borderRadius: 8,
                border: `1px solid ${ENCORE.borderSubtle}`,
                backgroundColor: LAWAIH_TOKENS.bgBase,
                color: LAWAIH_TOKENS.textPrimary,
                fontSize: 14,
                minWidth: 200,
              }}
            />
            <button
              type="button"
              disabled={accepting}
              onClick={handleAcceptBlend}
              style={{
                height: 44,
                padding: '0 24px',
                borderRadius: 9999,
                border: 'none',
                backgroundColor: ENCORE.accentPrimary,
                color: ENCORE.accentOnPrimary,
                fontSize: 14,
                fontWeight: 600,
                opacity: accepting ? 0.5 : 1,
                cursor: accepting ? 'not-allowed' : 'pointer',
              }}
            >
              {accepting ? 'Creating Blend…' : `Blend with ${inviteInfo.creator_name}`}
            </button>
          </div>
        </div>
      ) : blend ? (
        /* COMPLETED BLEND PLAYLIST & SPIRITUAL HARMONY CARD */
        <div>
          <div
            style={{
              backgroundColor: LAWAIH_TOKENS.bgEditorial,
              borderRadius: 16,
              padding: 28,
              border: `1px solid ${ENCORE.borderSubtle}`,
              boxShadow: ENCORE.shadowSm,
              marginBottom: 24,
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 20,
            }}
          >
            <div>
              <h1 style={{ color: LAWAIH_TOKENS.textPrimary, fontSize: 32, fontWeight: 700, margin: '0 0 8px' }}>
                {blend.user_a_name} + {blend.user_b_name}
              </h1>
              {blend.shared_top_reciter_name ? (
                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                    backgroundColor: LAWAIH_TOKENS.bgSurfaceHover,
                    padding: '4px 12px',
                    borderRadius: 9999,
                    color: LAWAIH_TOKENS.textPrimary,
                    fontSize: 13,
                    fontWeight: 600,
                    marginBottom: 16,
                  }}
                >
                  Shared top scholar: {blend.shared_top_reciter_name}
                </div>
              ) : null}

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                <button
                  type="button"
                  disabled={playableTracks.length === 0}
                  onClick={() => {
                    if (playableTracks.length > 0) {
                      playTrack(playableTracks[0], playableTracks);
                    }
                  }}
                  style={{
                    height: 42,
                    padding: '0 24px',
                    borderRadius: 9999,
                    border: 'none',
                    backgroundColor: ENCORE.accentPrimary,
                    color: ENCORE.accentOnPrimary,
                    fontSize: 14,
                    fontWeight: 600,
                    opacity: playableTracks.length === 0 ? 0.5 : 1,
                    cursor: playableTracks.length === 0 ? 'not-allowed' : 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                  }}
                >
                  <Ionicons name="play" size={18} color={ENCORE.accentOnPrimary} aria-hidden={true} />
                  Play Blend ({playableTracks.length})
                </button>
                <button
                  type="button"
                  disabled={exportingCard}
                  onClick={handleExportBlendCard}
                  style={{
                    height: 42,
                    padding: '0 16px',
                    borderRadius: 9999,
                    border: `1px solid ${ENCORE.borderSubtle}`,
                    backgroundColor: LAWAIH_TOKENS.bgBase,
                    color: LAWAIH_TOKENS.textPrimary,
                    fontSize: 14,
                    fontWeight: 600,
                    opacity: exportingCard ? 0.5 : 1,
                    cursor: exportingCard ? 'not-allowed' : 'pointer',
                  }}
                >
                  {exportingCard ? 'Creating card…' : 'Share harmony card'}
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const pl = await createPlaylist(
                      `${blend.user_a_name} + ${blend.user_b_name} Blend`,
                      undefined,
                      playableTracks.map((t) => t.id)
                    );
                    showToast('Blend saved to Your Library');
                    onNavigate(`/playlist/${encodeURIComponent(pl.id)}`);
                  }}
                  style={{
                    height: 42,
                    padding: '0 16px',
                    borderRadius: 9999,
                    border: `1px solid ${ENCORE.borderSubtle}`,
                    backgroundColor: 'transparent',
                    color: LAWAIH_TOKENS.textPrimary,
                    fontSize: 14,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Save to library
                </button>
              </div>
            </div>

            {/* Spiritual Harmony Score Ring */}
            <div
              style={{
                width: 152,
                height: 152,
                borderRadius: '50%',
                border: `4px solid ${ENCORE.accentPrimary}`,
                backgroundColor: LAWAIH_TOKENS.bgBase,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <div style={{ color: ENCORE.accentPrimary, fontSize: 40, fontWeight: 700, lineHeight: 1, fontVariantNumeric: 'tabular-nums' }}>
                {blend.harmony_pct}%
              </div>
              <div style={{ color: LAWAIH_TOKENS.textPrimary, fontSize: 12, fontWeight: 600, marginTop: 8, textAlign: 'center' }}>
                Harmony match
              </div>
            </div>
          </div>

          {/* 30-Track 50/50 Playlist */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {blend.tracks.map((entry, idx) => {
              const tObj = playableTracks.find((t) => t.id === entry.track_id);
              const badgeName = entry.contributor === 'A' ? blend.user_a_name : blend.user_b_name;
              return (
                <button
                  key={`${entry.track_id}-${idx}`}
                  type="button"
                  onClick={() => {
                    if (tObj) playTrack(tObj, playableTracks);
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 12,
                    padding: '12px 16px',
                    borderRadius: 8,
                    border: 'none',
                    backgroundColor: ENCORE.bgCardSolid,
                    color: LAWAIH_TOKENS.textPrimary,
                    cursor: 'pointer',
                    textAlign: 'left',
                  }}
                >
                  <span style={{ color: ENCORE.textSecondary, fontSize: 13, width: 22, fontVariantNumeric: 'tabular-nums' }}>{idx + 1}</span>
                  <SmartArtwork
                    uri={entry.cover_url || undefined}
                    title={entry.title}
                    categoryHint={entry.category_slug || 'quran'}
                    size={44}
                    borderRadius={6}
                  />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 14, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {entry.title}
                    </div>
                    <div style={{ fontSize: 12, color: ENCORE.textSecondary }}>
                      {entry.reciter_name}
                    </div>
                  </div>
                  <span
                    style={{
                      padding: '4px 12px',
                      borderRadius: 9999,
                      fontSize: 12,
                      fontWeight: 600,
                      backgroundColor:
                        entry.contributor === 'A'
                          ? ENCORE.bgSurface
                          : ENCORE.bgBase,
                      border: `1px solid ${entry.contributor === 'A' ? ENCORE.borderStrong : ENCORE.borderSubtle}`,
                      color: entry.contributor === 'A' ? ENCORE.textPrimary : ENCORE.textSecondary,
                    }}
                  >
                    Picked for {badgeName}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <section aria-live="polite" style={{ maxWidth: 480, margin: '8vh auto', color: ENCORE.textPrimary }}>
          <h1 style={{ fontSize: 28, lineHeight: 1.2, margin: 0 }}>
            {failure === 'expired' ? 'Invite expired' : 'Blend unavailable'}
          </h1>
          <p style={{ color: ENCORE.textSecondary, lineHeight: 1.6 }}>
            {failure === 'offline' ? 'We couldn’t load this Blend. Check your connection and try again.'
              : 'Ask the sender for a new link or create your own Blend.'}
          </p>
          <button
            type="button"
            onClick={() => failure === 'offline' ? setAttempt(n => n + 1) : onNavigate('/blend')}
            style={{ minHeight: 44, border: 0, borderRadius: 24, padding: '0 20px', fontSize: 15,
              background: ENCORE.accentPrimary, color: ENCORE.accentOnPrimary, fontWeight: 600 }}
          >
            {failure === 'offline' ? 'Try again' : 'Create a Blend'}
          </button>
        </section>
      )}

      {/* Optional Embedded Spotify / YouTube Importer for non-Lawaih friends */}
      {showImporter ? (
        <MigrationImporter
          visible={showImporter}
          onClose={() => setShowImporter(false)}
          onComplete={() => {
            setShowImporter(false);
            showToast('Taste imported. Select Blend to create your mix.');
          }}
        />
      ) : null}
    </div>
  );
};
