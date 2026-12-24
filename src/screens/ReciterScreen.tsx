import React, { useEffect, useMemo, useState } from 'react';
import {
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  ENCORE,
  formatCollectionDuration,
  getDominantAccent,
  isRtlText,
  slugifyLabel,
} from '../constants/encoreTheme';
import { useLawaih } from '../context/LawaihContext';
import { useBlockedCreators } from '../features/moderation/BlockedCreatorsStore';
import {
  fetchAuthorBooks,
  fetchExactReciterTrackCount,
  fetchReciterBySlug,
  searchBooksPaginated,
  searchTracksPaginated,
} from '../services/catalogService';
import {
  PublicBannedProfileNotice,
  getPublicBannedProfileNotice,
  submitModerationReport,
} from '../services/creatorService';
import { Book, Reciter, Track } from '../types/catalog';
import { buildQariMushafTracks } from '../services/quranReciterCatalog';
import { SmartArtwork } from '../components/SmartArtwork';
import { BLUE_TICK_TEXT, BlueTick, GreenTick, SOCIAL_MONO } from '../components/OfficialProfileBadge';
import { EncoreCard } from '../components/encore/EncoreCard';
import { formatMinimalProfileName, ONE_LINE_STYLE } from '../utils/minimalDisplay';
import { EncoreTrackRow } from '../components/encore/EncoreTrackRow';
import {
  getCanonicalScholarAvatar,
  getScholarRoleLabel,
  getScholarVerifiedLabel,
  normalizeAuthorName,
  normalizeBookTitle,
  resolveScholarRole,
} from '../utils/catalogHygiene';
import { LAWAIH_TOKENS } from '../theme/tokens';
import { InlineErrorRetry } from '../components/InlineErrorRetry';
import { classifyFetchError, FetchFailure } from '../types/fetchResult';
import { CreatorBellButton } from '../features/creator/CreatorBellButton';
import { offlineShield, formatBytesCompact } from '../features/offline/OfflineShield';
import '../features/creator/creatorArchive.css';

interface ReciterScreenProps {
  reciterSlug: string;
  onNavigate: (path: string) => void;
  onOpenMenu: (track: Track, coords?: { x: number; y: number }) => void;
}

type ScholarTab = 'popular' | 'audio' | 'clips' | 'releases' | 'books' | 'about';

export const ReciterScreen: React.FC<ReciterScreenProps> = ({
  reciterSlug,
  onNavigate,
  onOpenMenu,
}) => {
  const { width } = useWindowDimensions();
  const isDesktop = width >= 768;

  const {
    catalog,
    isCatalogLoading,
    playback,
    playTrack,
    togglePlayPause,
    followedScholarIds,
    toggleFollowScholar,
    showToast,
  } = useLawaih();

  const PAGE_SIZE = 60;
  const [tab, setTab] = useState<ScholarTab>('popular');
  const [confirmBlockReciter, setConfirmBlockReciter] = useState(false);
  const { isCreatorBlocked, blockCreator, unblockCreator } = useBlockedCreators();
  const [showAllTracks, setShowAllTracks] = useState(false);
  const [filterQuery, setFilterQuery] = useState('');
  const [remoteTracks, setRemoteTracks] = useState<Track[]>([]);
  const [exactTrackCount, setExactTrackCount] = useState<number | null>(null);
  const [scholarRemoteBooks, setScholarRemoteBooks] = useState<Book[]>([]);
  const [loading, setLoading] = useState(false);
  const [hasMoreTracks, setHasMoreTracks] = useState(false);
  const [loadingMoreTracks, setLoadingMoreTracks] = useState(false);
  const [tracksOffset, setTracksOffset] = useState(0);
  useEffect(() => {
    if (!reciterSlug.trim() || Platform.OS !== 'web') return;
    let active = true;
    fetch(`/api/clips/feed?creator_id=${encodeURIComponent(reciterSlug)}&limit=12`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: any) => {
        if (!active || !data) return;
        const rows = Array.isArray(data.clips) ? data.clips : Array.isArray(data.items) ? data.items : [];
        setCreatorClips(rows.slice(0, 18));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [reciterSlug]);
  const [reciterLoadError, setReciterLoadError] = useState<FetchFailure | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);
  const [remoteReciter, setRemoteReciter] = useState<Reciter | null>(null);
  const [hydratingReciter, setHydratingReciter] = useState(false);
  const [bannedNotice, setBannedNotice] = useState<PublicBannedProfileNotice | null>(null);
  const [banReportOpen, setBanReportOpen] = useState(false);
  const [banReportReason, setBanReportReason] = useState('Profile violation report');
  const [banReportDetails, setBanReportDetails] = useState('');
  const [banReportContact, setBanReportContact] = useState('');
  const [banReportSubmitting, setBanReportSubmitting] = useState(false);
  const [banReportSubmitted, setBanReportSubmitted] = useState(false);
  const [banReportError, setBanReportError] = useState<string | null>(null);
  const [creatorClips, setCreatorClips] = useState<Array<{ id: string; title: string; part_number?: number }>>([]);
  const [savingSeriesSlug, setSavingSeriesSlug] = useState<string | null>(null);

  useEffect(() => {
    setTab('popular');
    setShowAllTracks(false);
    setFilterQuery('');
    setBannedNotice(null);
    setBanReportOpen(false);
    setBanReportSubmitted(false);
    setBanReportError(null);
  }, [reciterSlug]);

  const cachedReciter: Reciter | null = useMemo(() => {
    const list = catalog?.reciters || [];
    const target = reciterSlug.toLowerCase();
    return (
      list.find(
        (r) =>
          r.slug.toLowerCase() === target ||
          r.id === reciterSlug ||
          slugifyLabel(r.name) === target
      ) || null
    );
  }, [catalog, reciterSlug]);

  useEffect(() => {
    let active = true;
    if (cachedReciter || !reciterSlug.trim()) {
      setRemoteReciter(null);
      setHydratingReciter(false);
      return;
    }
    setHydratingReciter(true);
    Promise.all([
      fetchReciterBySlug(reciterSlug, catalog),
      getPublicBannedProfileNotice(reciterSlug).catch(() => null),
    ])
      .then(([found, banned]) => {
        if (!active) return;
        setRemoteReciter(found);
        setBannedNotice(!found ? banned : null);
      })
      .catch(() => {
        if (active) {
          setRemoteReciter(null);
          setBannedNotice(null);
        }
      })
      .finally(() => {
        if (active) setHydratingReciter(false);
      });
    return () => {
      active = false;
    };
  }, [cachedReciter, reciterSlug, catalog]);

  const reciter: Reciter | null = useMemo(() => {
    if (cachedReciter) return cachedReciter;
    if (!remoteReciter) return null;
    const target = reciterSlug.toLowerCase();
    if (
      remoteReciter.slug.toLowerCase() === target ||
      remoteReciter.id === reciterSlug ||
      slugifyLabel(remoteReciter.name) === target
    ) {
      return remoteReciter;
    }
    return null;
  }, [cachedReciter, remoteReciter, reciterSlug]);

  useEffect(() => {
    let active = true;
    if (!reciter) {
      setLoading(false);
      setRemoteTracks([]);
      setExactTrackCount(null);
      setScholarRemoteBooks([]);
      setHasMoreTracks(false);
      setTracksOffset(0);
      return;
    }
    setLoading(true);
    setReciterLoadError(null);
    if (reciter.isAuthorProfile) {
      setRemoteTracks([]);
      setScholarRemoteBooks([]);
      fetchAuthorBooks(reciter)
        .then(books => { if (active) setScholarRemoteBooks(books); })
        .catch(error => { if (active) setReciterLoadError(classifyFetchError(error)); })
        .finally(() => { if (active) setLoading(false); });
      return () => { active = false; };
    }
    let timeoutId: ReturnType<typeof setTimeout> | null = setTimeout(() => {
      if (active) setLoading(false);
    }, 6500);

    Promise.allSettled([
      searchTracksPaginated({
        reciterId: reciter.id,
        limit: PAGE_SIZE,
        offset: 0,
        snapshot: catalog,
      }),
      fetchExactReciterTrackCount(reciter.id),
      searchBooksPaginated({
        query: reciter.name,
        limit: 16,
        offset: 0,
        snapshot: catalog,
      }),
    ])
      .then(([tracksSettled, countSettled, booksSettled]) => {
        if (!active) return;
        if (tracksSettled.status === 'fulfilled') {
          setRemoteTracks(tracksSettled.value.tracks || []);
          setHasMoreTracks(Boolean(tracksSettled.value.hasMore));
          setTracksOffset((tracksSettled.value.tracks || []).length);
        } else {
          setReciterLoadError(classifyFetchError(tracksSettled.reason));
          setHasMoreTracks(false);
          setTracksOffset(0);
        }
        if (countSettled.status === 'fulfilled') {
          setExactTrackCount(typeof countSettled.value === 'number' ? countSettled.value : null);
        }
        if (booksSettled.status === 'fulfilled') {
          setScholarRemoteBooks(booksSettled.value.books || []);
        }
      })
      .finally(() => {
        if (timeoutId) {
          clearTimeout(timeoutId);
          timeoutId = null;
        }
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      if (timeoutId) clearTimeout(timeoutId);
    };
  }, [reciter?.id, reciter?.name, reciter?.isAuthorProfile, catalog, retryNonce]);

  const handleLoadMoreTracks = async () => {
    if (!reciter || loadingMoreTracks || !hasMoreTracks) return;
    setLoadingMoreTracks(true);
    setShowAllTracks(true);
    try {
      const res = await searchTracksPaginated({
        reciterId: reciter.id,
        limit: PAGE_SIZE,
        offset: tracksOffset,
        snapshot: catalog,
      });
      setRemoteTracks((prev) => {
        const seen = new Set(prev.map((t) => t.id));
        const extra = res.tracks.filter((t) => !seen.has(t.id));
        return [...prev, ...extra];
      });
      setHasMoreTracks(res.hasMore);
      setTracksOffset((prev) => prev + res.tracks.length);
    } finally {
      setLoadingMoreTracks(false);
    }
  };

  const tracks = useMemo(() => {
    if (!reciter) return [];
    const map = new Map<string, Track>();
    (catalog?.tracks || [])
      .filter((t) => t.reciter_id === reciter.id)
      .forEach((t) => map.set(t.id, t));
    remoteTracks.forEach((t) => map.set(t.id, t));
    const merged = Array.from(map.values());
    if (merged.length > 0) return merged;
    return buildQariMushafTracks(reciter);
  }, [catalog, reciter, remoteTracks]);

  const collections = useMemo(() => {
    const map = new Map<string, { title: string; slug: string; cover?: string | null; tracks: Track[] }>();
    for (const t of tracks) {
      const col = (t.album_or_collection || t.category?.name || 'Releases').trim();
      const s = slugifyLabel(col) || t.id;
      if (!map.has(s)) {
        map.set(s, {
          title: col,
          slug: s,
          cover: t.cover_url || reciter?.avatar_url,
          tracks: [t],
        });
      } else {
        map.get(s)!.tracks.push(t);
      }
    }
    return Array.from(map.values());
  }, [tracks, reciter]);

  // Match books authored by or directly linked to this scholar/author
  const scholarBooks = useMemo(() => {
    if (!reciter) return [];
    if (reciter.isAuthorProfile) {
      const books = [...scholarRemoteBooks, ...(catalog?.books || [])];
      return Array.from(new Map(books.filter(b => b.author_id === reciter.id).map(b => [b.id, b])).values());
    }
    const stripHonorifics = (val: string) =>
      val
        .toLowerCase()
        .replace(
          /\b(hazrat|hadrat|allama|allamah|alama|maulana|molana|mawlana|mufti|imam|shaykh|sheikh|shaikh|pir|peer|syed|sayyid|dr\.?|prof\.?)\b/g,
          ' '
        )
        .replace(/[^a-z0-9\u0600-\u06FF\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

    const targetCore = stripHonorifics(reciter.name);
    if (targetCore.length < 4) return [];

    const byId = new Map<string, Book>();
    const candidates = [...(catalog?.books || []), ...scholarRemoteBooks];
    for (const b of candidates) {
      if (byId.has(b.id)) continue;
      const authorCore = stripHonorifics(b.author?.name || '');
      if (!authorCore) continue;
      if (
        authorCore === targetCore ||
        (authorCore.length >= 6 && targetCore.includes(authorCore)) ||
        (targetCore.length >= 6 && authorCore.includes(targetCore))
      ) {
        byId.set(b.id, b);
      }
    }
    return Array.from(byId.values());
  }, [reciter, catalog?.books, scholarRemoteBooks]);

  if (!reciter) {
    if (hydratingReciter || isCatalogLoading) {
      if (Platform.OS === 'web') {
        return (
          <div style={{ minHeight: '100%', backgroundColor: ENCORE.bgBase, padding: isDesktop ? 24 : 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 20, marginBottom: 28 }}>
              <div className="encore-skeleton" style={{ width: isDesktop ? 160 : 96, height: isDesktop ? 160 : 96, borderRadius: '50%' }} />
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div className="encore-skeleton" style={{ width: 160, height: 14, borderRadius: 4 }} />
                <div className="encore-skeleton" style={{ width: '55%', height: 36, borderRadius: 6 }} />
              </div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="encore-skeleton" style={{ height: 56, borderRadius: 4 }} />
              ))}
            </div>
          </div>
        );
      }
      return (
        <View style={[styles.nativeContainer, { padding: 24 }]}>
          <Text style={{ color: ENCORE.textSecondary }}>Loading scholar profile...</Text>
        </View>
      );
    }

    if (Platform.OS === 'web') {
      if (bannedNotice) {
        const handleBannedReport = async (e: React.FormEvent) => {
          e.preventDefault();
          if (banReportSubmitting) return;
          setBanReportSubmitting(true);
          setBanReportError(null);
          const res = await submitModerationReport({
            reason: banReportReason,
            details: banReportDetails,
            reporterEmail: banReportContact,
            profileSlug: bannedNotice.slug,
            profileName: bannedNotice.display_name,
          });
          setBanReportSubmitting(false);
          if (!res.ok) {
            setBanReportError(res.error || 'Unable to submit report right now.');
            return;
          }
          setBanReportSubmitted(true);
          setBanReportDetails('');
        };

        return (
          <div
            style={{
              minHeight: '100%',
              backgroundColor: ENCORE.bgBase,
              padding: isDesktop ? 40 : 20,
              display: 'flex',
              justifyContent: 'center',
              alignItems: 'flex-start',
            }}
          >
            <div
              style={{
                width: '100%',
                maxWidth: 520,
                backgroundColor: 'transparent',
                borderRadius: 0,
                border: 'none',
                padding: '20px 0',
              }}
            >
              <span
                style={{
                  display: 'inline-block',
                  backgroundColor: LAWAIH_TOKENS.stateDangerSurface,
                  color: LAWAIH_TOKENS.stateDanger,
                  fontSize: 11,
                  fontWeight: 600,
                  letterSpacing: '0.08em',
                  textTransform: 'uppercase',
                  padding: '4px 10px',
                  borderRadius: 9999,
                  marginBottom: 12,
                }}
              >
                Profile banned
              </span>
              <h1 style={{ color: LAWAIH_TOKENS.textPrimary, fontSize: 24, fontWeight: 700, margin: '0 0 6px' }}>
                {bannedNotice.display_name}
              </h1>
              <div style={{ color: ENCORE.textSecondary, fontSize: 14, marginBottom: 16 }}>
                @{bannedNotice.slug} · {bannedNotice.creator_type}
              </div>
              <p style={{ color: ENCORE.textSecondary, fontSize: 14, lineHeight: 1.55, margin: '0 0 14px' }}>
                This profile has been banned due to policy violations.
              </p>
              {bannedNotice.ban_reason ? (
                <div
                  style={{
                    backgroundColor: LAWAIH_TOKENS.stateDangerSurface,
                    borderRadius: 8,
                    padding: '10px 14px',
                    fontSize: 13,
                    color: LAWAIH_TOKENS.stateDanger,
                    marginBottom: 20,
                  }}
                >
                  Violation: {bannedNotice.ban_reason}
                </div>
              ) : null}

              {banReportSubmitted ? (
                <div
                  style={{
                    backgroundColor: LAWAIH_TOKENS.bgSurface,
                    color: ENCORE.accentGreen,
                    borderRadius: 12,
                    padding: '14px 16px',
                    fontSize: 14,
                    fontWeight: 600,
                    marginBottom: 16,
                  }}
                >
                  Report submitted. A community member will contact you soon.
                </div>
              ) : banReportOpen ? (
                <form
                  onSubmit={handleBannedReport}
                  style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 16 }}
                >
                  <input aria-label="Reason"
                    type="text"
                    value={banReportReason}
                    onChange={(e) => setBanReportReason(e.target.value)}
                    placeholder="Reason"
                    style={{
                      height: 38,
                      padding: '0 12px',
                      borderRadius: 8,
                      border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
                      backgroundColor: LAWAIH_TOKENS.bgBase,
                      color: LAWAIH_TOKENS.textPrimary,
                      fontSize: 13,
                    }}
                  />
                  <textarea
                    value={banReportDetails}
                    onChange={(e) => setBanReportDetails(e.target.value)}
                    placeholder="Provide details for our team..."
                    rows={3}
                    style={{
                      padding: '10px 12px',
                      borderRadius: 8,
                      border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
                      backgroundColor: LAWAIH_TOKENS.bgBase,
                      color: LAWAIH_TOKENS.textPrimary,
                      fontSize: 13,
                      resize: 'vertical',
                    }}
                  />
                  <input aria-label="Contact details (optional)"
                    type="text"
                    value={banReportContact}
                    onChange={(e) => setBanReportContact(e.target.value)}
                    placeholder="Your contact details (optional)"
                    style={{
                      height: 38,
                      padding: '0 12px',
                      borderRadius: 8,
                      border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
                      backgroundColor: LAWAIH_TOKENS.bgBase,
                      color: LAWAIH_TOKENS.textPrimary,
                      fontSize: 13,
                    }}
                  />
                  {banReportError ? (
                    <div style={{ color: LAWAIH_TOKENS.stateDanger, fontSize: 13 }}>{banReportError}</div>
                  ) : null}
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      type="submit"
                      disabled={banReportSubmitting}
                      style={{
                        height: 38,
                        padding: '0 18px',
                        borderRadius: 9999,
                        border: 'none',
                        backgroundColor: LAWAIH_TOKENS.accentPrimary,
                        color: LAWAIH_TOKENS.bgVoid,
                        fontSize: 13,
                        fontWeight: 600,
                        cursor: banReportSubmitting ? 'wait' : 'pointer',
                      }}
                    >
                      {banReportSubmitting ? 'Submitting...' : 'Submit report'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setBanReportOpen(false)}
                      style={{
                        height: 38,
                        padding: '0 16px',
                        borderRadius: 9999,
                        border: 'none',
                        backgroundColor: LAWAIH_TOKENS.bgSurface,
                        color: LAWAIH_TOKENS.textPrimary,
                        fontSize: 13,
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              ) : (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
                  <button
                    type="button"
                    onClick={() => setBanReportOpen(true)}
                    style={{
                      height: 38,
                      padding: '0 18px',
                      borderRadius: 9999,
                      border: 'none',
                      backgroundColor: LAWAIH_TOKENS.accentPrimary,
                      color: LAWAIH_TOKENS.bgVoid,
                      fontSize: 13,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Report profile
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('/')}
                    style={{
                      height: 38,
                      padding: '0 18px',
                      borderRadius: 9999,
                      border: 'none',
                      backgroundColor: LAWAIH_TOKENS.bgSurface,
                      color: LAWAIH_TOKENS.textPrimary,
                      fontSize: 13,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Back to home
                  </button>
                </div>
              )}
            </div>
          </div>
        );
      }

      return (
        <div
          style={{
            minHeight: '100%',
            backgroundColor: ENCORE.bgBase,
            padding: 32,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'flex-start',
            gap: 16,
          }}
        >
          <div style={{ color: ENCORE.textPrimary, fontSize: 20, fontWeight: 600 }}>
            Scholar profile not found
          </div>
          <div style={{ color: ENCORE.textSecondary, fontSize: 14 }}>
            This scholar profile is not in the verified Taffarus catalog.
          </div>
          <button
            type="button"
            onClick={() => onNavigate('/')}
            style={{
              height: 36,
              padding: '0 18px',
              borderRadius: 9999,
              border: 'none',
              backgroundColor: ENCORE.textPrimary,
              color: ENCORE.bgBlack,
              fontSize: 13,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Back to home
          </button>
        </div>
      );
    }
    return (
      <View style={[styles.nativeContainer, { padding: 24 }]}>
        <Text style={{ color: ENCORE.textSecondary }}>Scholar profile not found.</Text>
      </View>
    );
  }

  if (Platform.OS === 'web' && reciter.isAuthorProfile) {
    const bio = reciter.bio?.trim();
    return (
      <main style={{ padding: isDesktop ? '32px 28px 120px' : '20px 16px 148px', color: ENCORE.textPrimary }}>
        <a href="/books" style={{ color: ENCORE.textSecondary }}>Islamic books</a>
        <h1 dir="auto" style={{ margin: '16px 0 8px', overflowWrap: 'anywhere' }}>{reciter.name}</h1>
        {bio && !/^official (lawaih|taffarus) archive profile for /i.test(bio) && (
          <p dir="auto" style={{ maxWidth: '65ch', lineHeight: 1.65 }}>{bio}</p>
        )}
        {reciterLoadError && (
          <InlineErrorRetry code={reciterLoadError.code} title="Could not load books"
            message={reciterLoadError.message} onRetry={() => setRetryNonce(n => n + 1)} />
        )}
        {scholarBooks.length ? (
          <>
            <h2>Books by {reciter.name}</h2>
            <div style={{ display: 'grid', gap: 16,
              gridTemplateColumns: 'repeat(auto-fill, minmax(min(146px, 100%), 1fr))' }}>
              {scholarBooks.map(book => (
                <a key={book.id} href={`/book/${encodeURIComponent(book.id)}`}
                  style={{ color: 'inherit', textDecoration: 'none', minWidth: 0 }}>
                  {book.cover_url && <img loading="lazy" src={book.cover_url} alt=""
                    style={{ width: '100%', aspectRatio: '3/4', objectFit: 'cover', borderRadius: 6 }} />}
                  <div dir="auto" style={{ fontWeight: 600, overflowWrap: 'anywhere' }}>{normalizeBookTitle(book.title)}</div>
                  <div style={{ color: ENCORE.textSecondary }}>{book.language}</div>
                </a>
              ))}
            </div>
          </>
        ) : !reciterLoadError && (
          <p role="status">{loading ? 'Loading books…' : 'No books by this author are currently available.'}</p>
        )}
      </main>
    );
  }

  const accent = getDominantAccent(reciter.name);
  const isFollowing = followedScholarIds.includes(reciter.id);
  const isPlayingReciter =
    playback.isPlaying && playback.currentTrack?.reciter_id === reciter.id;

  const handlePlayAll = () => {
    if (tracks.length === 0) return;
    if (isPlayingReciter) {
      togglePlayPause();
    } else {
      playTrack(tracks[0], tracks);
    }
  };

  const handleShuffleAll = () => {
    if (tracks.length === 0) return;
    const shuffled = [...tracks];
    for (let i = shuffled.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    playTrack(shuffled[0], shuffled);
    showToast(`Shuffling ${reciter.name}`);
  };

  const handleShareScholar = async () => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const url = `${window.location.origin}/scholar/${encodeURIComponent(reciter.slug)}`;
    try {
      if (navigator.share) {
        await navigator.share({
          title: `${reciter.name} · Taffarus`,
          text: `Listen to ${reciter.name} on Taffarus`,
          url,
        });
        return;
      }
    } catch {
      // Fall through to clipboard
    }
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(url).catch(() => {});
      showToast('Scholar profile link copied');
    }
  };

  const trimmedFilter = filterQuery.trim().toLowerCase();
  const filteredTracks = trimmedFilter
    ? tracks.filter(
        (t) =>
          t.title.toLowerCase().includes(trimmedFilter) ||
          (t.album_or_collection || '').toLowerCase().includes(trimmedFilter) ||
          (t.category?.name || '').toLowerCase().includes(trimmedFilter)
      )
    : tracks;

  const visibleTracks =
    trimmedFilter || showAllTracks ? filteredTracks : filteredTracks.slice(0, 10);

  const reciterRole = resolveScholarRole(
    reciter,
    tracks.map((t) => t.category_slug || t.category?.slug || '')
  );
  const verifiedRoleBadgeLabel = getScholarVerifiedLabel(reciterRole);
  const roleDisplayName = getScholarRoleLabel(reciterRole).toLowerCase();

  if (Platform.OS === 'web') {
    return (
      <div style={{ minHeight: '100%', backgroundColor: ENCORE.bgBase }}>
        {/* Hero Header (320px dominant-color gradient or creator banner) */}
        <div
          style={{
            minHeight: isDesktop ? 320 : 240,
            padding: isDesktop ? '48px 24px 28px' : '24px 16px 20px',
            background: reciter.banner_url
              ? `linear-gradient(180deg, rgba(18, 18, 18, 0.45) 0%, ${LAWAIH_TOKENS.bgBase} 100%), url("${reciter.banner_url}") center/cover no-repeat`
              : `linear-gradient(180deg, rgba(${accent.rgb}, 0.55) 0%, ${LAWAIH_TOKENS.bgBase} 100%)`,
            display: 'flex',
            flexDirection: isDesktop ? 'row' : 'column',
            alignItems: isDesktop ? 'flex-end' : 'flex-start',
            gap: isDesktop ? 24 : 16,
          }}
        >
          <div
            style={{
              width: isDesktop ? 192 : 120,
              height: isDesktop ? 192 : 120,
              borderRadius: '50%',
              boxShadow:
                reciter.is_green_tick === true
                  ? `0 0 0 3px ${SOCIAL_MONO.verifiedGreen}`
                  : LAWAIH_TOKENS.shadowMd,
              border: reciter.is_green_tick === true ? `2px solid ${ENCORE.bgBase}` : 'none',
              boxSizing: 'border-box',
              flexShrink: 0,
              overflow: 'hidden',
            }}
          >
            <SmartArtwork
              uri={getCanonicalScholarAvatar(reciter)}
              seedId={reciter.id}
              categoryHint={reciter.slug}
              variant="scholar"
              title={reciter.name}
              size={isDesktop ? 192 : 120}
              borderRadius={isDesktop ? 96 : 60}
              isPortrait
            />
          </div>

          <div style={{ minWidth: 0, flex: 1 }}>
            {reciter.verified_badge === true ? (
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  marginBottom: 8,
                }}
              >
                <BlueTick size={18} label={BLUE_TICK_TEXT} />
                <span
                  style={{
                    color: SOCIAL_MONO.officialBlue,
                    fontSize: 13,
                    fontWeight: 600,
                  }}
                >
                  {BLUE_TICK_TEXT}
                </span>
              </div>
            ) : null}

            <h1
              dir="auto"
              title={reciter.name}
              lang={isRtlText(reciter.name) ? 'ar' : 'en'}
              style={{
                margin: 0,
                color: reciter.is_green_tick === true ? SOCIAL_MONO.verifiedGreen : ENCORE.textPrimary,
                fontSize: isDesktop ? 'clamp(1.5rem, 2.5vw, 2.5rem)' : 24,
                fontWeight: 600,
                letterSpacing: -0.8,
                lineHeight: isRtlText(reciter.name) ? 1.38 : 1.15,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                maxWidth: '100%',
              }}
            >
              <span style={ONE_LINE_STYLE}>{formatMinimalProfileName(reciter.name, 28)}</span>
              {reciter.is_green_tick === true ? <GreenTick size={20} /> : null}
            </h1>

            <div
              style={{
                marginTop: 4,
                color: LAWAIH_TOKENS.textSecondary,
                fontSize: 13.5,
                fontWeight: 500,
              }}
            >
              @{reciter.slug || reciterSlug}
            </div>
            <div
              style={{
                marginTop: 10,
                color: LAWAIH_TOKENS.textSecondary,
                fontSize: 14,
                fontWeight: 500,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {(() => {
                const showSubtitleVerified =
                  reciter.verified_badge !== true && reciter.is_verified_sunni === true;
                const sunniSuffix = showSubtitleVerified ? ' · Verified Ahl-us-Sunnah' : '';
                const effectiveTotal = Math.max(tracks.length, exactTrackCount ?? 0);
                const parts: string[] = [];
                if (effectiveTotal > 0) parts.push(`${effectiveTotal.toLocaleString()} ${effectiveTotal === 1 ? 'Recitation' : 'Recitations'}`);
                if (collections.length > 0) parts.push(`${collections.length} Series`);
                if (scholarBooks.length > 0) parts.push(`${scholarBooks.length} ${scholarBooks.length === 1 ? 'Book' : 'Books'}`);
                return parts.length > 0 ? `${parts.join(' · ')}${sunniSuffix}` : (showSubtitleVerified ? 'Verified Ahl-us-Sunnah' : 'Archive');
              })()}
            </div>
          </div>
        </div>

        {/* Action Bar */}
        <div
          style={{
            padding: isDesktop ? '16px 24px' : '12px 16px',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: 12,
          }}
        >
          <button
            type="button"
            disabled={tracks.length === 0}
            aria-disabled={tracks.length === 0}
            aria-label={
              tracks.length === 0
                ? `No recordings published yet for ${reciter.name}`
                : isPlayingReciter
                ? `Pause ${reciter.name}`
                : `Play ${reciter.name}`
            }
            onClick={handlePlayAll}
            className={tracks.length > 0 ? 'encore-play-white' : undefined}
            style={{
              width: 56,
              height: 56,
              borderRadius: '50%',
              backgroundColor: ENCORE.accentGreen,
              border: 'none',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: tracks.length === 0 ? 'not-allowed' : 'pointer',
              opacity: tracks.length === 0 ? 0.4 : 1,
            }}
          >
            <Ionicons
              name={isPlayingReciter ? 'pause' : 'play'}
              size={24}
              color={LAWAIH_TOKENS.bgVoid}
              style={isPlayingReciter ? undefined : { marginLeft: 4 }}
            />
          </button>

          <button
            type="button"
            disabled={tracks.length === 0}
            aria-disabled={tracks.length === 0}
            aria-label={`Shuffle recordings by ${reciter.name}`}
            onClick={handleShuffleAll}
            style={{
              height: 36,
              padding: '0 18px',
              borderRadius: 9999,
              border: 'none',
              backgroundColor: LAWAIH_TOKENS.bgElevated,
              color: ENCORE.textPrimary,
              fontSize: 13,
              fontWeight: 600,
              cursor: tracks.length === 0 ? 'not-allowed' : 'pointer',
              opacity: tracks.length === 0 ? 0.4 : 1,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <Ionicons aria-hidden={true} name="shuffle" size={16} color={ENCORE.textPrimary} />
            <span>Shuffle</span>
          </button>

          <button
            type="button"
            data-testid="creator-follow-btn"
            onClick={() => toggleFollowScholar(reciter.id)}
            style={{
              height: 36,
              padding: '0 18px',
              borderRadius: 9999,
              border: 'none',
              backgroundColor: isFollowing ? LAWAIH_TOKENS.bgElevated : LAWAIH_TOKENS.accentPrimary,
              color: isFollowing ? ENCORE.textPrimary : LAWAIH_TOKENS.accentOnPrimary,
              fontSize: 13,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            {isFollowing ? 'Following' : 'Follow'}
          </button>

          {isFollowing ? (
            <CreatorBellButton
              creatorId={reciter.id}
              creatorName={reciter.name}
              onChange={(m) =>
                showToast(
                  m === 'all'
                    ? 'All uploads from this creator'
                    : m === 'off'
                    ? 'Muted notifications for this creator'
                    : 'Important updates only'
                )
              }
            />
          ) : null}

          <button
            type="button"
            title="Share scholar profile"
            aria-label="Share scholar profile"
            onClick={handleShareScholar}
            className="encore-icon-hover"
            style={{
              background: 'transparent',
              border: 'none',
              padding: 8,
              cursor: 'pointer',
              color: ENCORE.textSecondary,
              display: 'flex',
            }}
          >
            <Ionicons name="share-outline" size={22} color="currentColor" />
          </button>

          {(() => {
            const aliases = [reciter.id, reciter.slug].filter(Boolean);
            const blocked = isCreatorBlocked(reciter.id, aliases);
            if (blocked) {
              return (
                <button
                  type="button"
                  data-testid="creator-unblock-btn"
                  onClick={() => {
                    void unblockCreator(reciter.id);
                    showToast(`Unblocked ${reciter.name}`);
                  }}
                  style={{
                    height: 36,
                    padding: '0 14px',
                    borderRadius: 9999,
                    border: `1px solid ${LAWAIH_TOKENS.borderStrong}`,
                    backgroundColor: 'transparent',
                    color: LAWAIH_TOKENS.accentPrimary,
                    fontSize: 13,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Unblock
                </button>
              );
            }
            if (confirmBlockReciter) {
              return (
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <button
                    type="button"
                    data-testid="creator-confirm-block-btn"
                    onClick={() => {
                      void blockCreator({ id: reciter.id, displayName: reciter.name, aliases });
                      setConfirmBlockReciter(false);
                      showToast(`Blocked ${reciter.name}`);
                    }}
                    style={{
                      height: 32,
                      padding: '0 12px',
                      borderRadius: 9999,
                      border: 'none',
                      backgroundColor: LAWAIH_TOKENS.stateDanger,
                      color: '#FFFFFF',
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    Confirm block
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmBlockReciter(false)}
                    style={{
                      height: 32,
                      padding: '0 10px',
                      borderRadius: 9999,
                      border: 'none',
                      backgroundColor: 'transparent',
                      color: ENCORE.textSecondary,
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Cancel
                  </button>
                </div>
              );
            }
            return (
              <button
                type="button"
                data-testid="creator-block-btn"
                title={`Block ${reciter.name}`}
                aria-label={`Block ${reciter.name}`}
                onClick={() => setConfirmBlockReciter(true)}
                className="encore-icon-hover"
                style={{
                  background: 'transparent',
                  border: 'none',
                  padding: 8,
                  cursor: 'pointer',
                  color: ENCORE.textSecondary,
                  display: 'flex',
                }}
              >
                <Ionicons name="ban-outline" size={20} color="currentColor" />
              </button>
            );
          })()}
        </div>

        {/* Dignified Monochrome Underline Tabs */}
        <div
          style={{
            padding: isDesktop ? '4px 24px 16px' : '4px 16px 12px',
          }}
        >
          <div className="tcreator-tabs" role="tablist" aria-label="Creator archive sections">
            {(
              [
                { key: 'popular', label: 'Overview' },
                {
                  key: 'audio',
                  label:
                    exactTrackCount !== null && exactTrackCount > tracks.length
                      ? `Audio (${tracks.length} of ${exactTrackCount.toLocaleString()})`
                      : `Audio (${tracks.length})`,
                },
                { key: 'clips', label: `Clips (${creatorClips.length})` },
                { key: 'releases', label: `Series (${collections.length})` },
                ...(scholarBooks.length > 0
                  ? [{ key: 'books' as ScholarTab, label: `Books (${scholarBooks.length})` }]
                  : []),
                { key: 'about', label: 'About' },
              ] as Array<{ key: ScholarTab; label: string }>
            ).map((t) => {
              const active = tab === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-active={active ? 'true' : 'false'}
                  data-testid={`creator-tab-${t.key}`}
                  className="tcreator-tab"
                  onClick={() => setTab(t.key)}
                >
                  {t.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Tab Body */}
        <div
          style={{
            padding: isDesktop ? '0 24px 48px' : '0 16px 144px',
            display: 'flex',
            flexDirection: 'column',
            gap: 28,
          }}
        >
          {reciterLoadError ? (
            <InlineErrorRetry
              code={reciterLoadError.code}
              title={`Could not load tracks for ${reciter.name}`}
              message={reciterLoadError.message}
              onRetry={() => setRetryNonce((n) => n + 1)}
              testID="reciter-error-retry"
            />
          ) : null}
          {tab === 'popular' || tab === 'audio' ? (
            <>
              <div>
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    marginBottom: 12,
                  }}
                >
                  <h2
                    style={{
                      margin: 0,
                      color: ENCORE.textPrimary,
                      fontSize: 24,
                      fontWeight: 700,
                    }}
                  >
                    Popular
                  </h2>
                  {tracks.length > 10 ? (
                    <div
                      style={{
                        height: 34,
                        borderRadius: 9999,
                        backgroundColor: ENCORE.bgElevated,
                        padding: '0 12px',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        width: isDesktop ? 240 : '100%',
                      }}
                    >
                      <Ionicons name="search" size={15} color={ENCORE.textSecondary} />
                      <input
                        type="text"
                        value={filterQuery}
                        onChange={(e) => setFilterQuery(e.target.value)}
                        placeholder={`Filter ${Math.max(tracks.length, exactTrackCount ?? 0).toLocaleString()} recordings...`}
                        aria-label={`Filter recordings by ${reciter.name}`}
                        style={{
                          flex: 1,
                          minWidth: 0,
                          background: 'transparent',
                          border: 'none',
                          color: ENCORE.textPrimary,
                          fontSize: isDesktop ? 13 : 16,
                        }}
                      />
                      {filterQuery.length > 0 ? (
                        <button
                          type="button"
                          aria-label="Clear filter"
                          onClick={() => setFilterQuery('')}
                          style={{
                            background: 'transparent',
                            border: 'none',
                            padding: 0,
                            display: 'flex',
                            cursor: 'pointer',
                          }}
                        >
                          <Ionicons name="close" size={15} color={ENCORE.textSecondary} />
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                </div>
                {loading && tracks.length === 0 ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {Array.from({ length: 5 }).map((_, i) => (
                      <div
                        key={i}
                        className="encore-skeleton"
                        style={{ height: 56, borderRadius: 4 }}
                      />
                    ))}
                  </div>
                ) : visibleTracks.length === 0 ? (
                  trimmedFilter ? (
                    <div
                      style={{
                        padding: '20px 0',
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 12,
                      }}
                    >
                      <span style={{ color: ENCORE.textSecondary, fontSize: 14 }}>
                        No recordings match &ldquo;{filterQuery.trim()}&rdquo;.
                      </span>
                      <button
                        type="button"
                        onClick={() => setFilterQuery('')}
                        style={{
                          height: 32,
                          padding: '0 14px',
                          borderRadius: 9999,
                          border: 'none',
                          backgroundColor: ENCORE.accentGreen,
                          color: LAWAIH_TOKENS.accentOnPrimary,
                          fontSize: 13,
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        Clear filter
                      </button>
                    </div>
                  ) : (
                    <div
                      style={{
                        padding: '20px 0',
                        color: ENCORE.textSecondary,
                        fontSize: 14,
                      }}
                    >
                      No recordings published yet.
                    </div>
                  )
                ) : (
                  <>
                    {visibleTracks.map((track, idx) => (
                      <EncoreTrackRow
                        key={track.id}
                        track={track}
                        index={idx}
                        queue={filteredTracks}
                        showCategory={isDesktop}
                        compact={!isDesktop}
                        onTrackLinkPress={(tr) =>
                          onNavigate(`/track/${encodeURIComponent(tr.id)}`)
                        }
                        onOpenMenu={onOpenMenu}
                      />
                    ))}
                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 16, marginTop: 12 }}>
                      {!trimmedFilter && filteredTracks.length > 10 ? (
                        <button
                          type="button"
                          onClick={() => setShowAllTracks((s) => !s)}
                          className="encore-link-hover"
                          style={{
                            background: 'transparent',
                            border: 'none',
                            color: ENCORE.textSecondary,
                            fontSize: 13,
                            fontWeight: 600,
                            cursor: 'pointer',
                            padding: '6px 0',
                          }}
                        >
                          {showAllTracks ? 'Show less' : `See more (${filteredTracks.length})`}
                        </button>
                      ) : null}
                      {hasMoreTracks ? (
                        <button
                          type="button"
                          disabled={loadingMoreTracks}
                          onClick={handleLoadMoreTracks}
                          style={{
                            height: 34,
                            padding: '0 16px',
                            borderRadius: 9999,
                            border: 'none',
                            backgroundColor: ENCORE.bgElevated,
                            color: ENCORE.textPrimary,
                            fontSize: 13,
                            fontWeight: 600,
                            cursor: loadingMoreTracks ? 'wait' : 'pointer',
                            opacity: loadingMoreTracks ? 0.65 : 1,
                          }}
                        >
                          {loadingMoreTracks ? 'Loading more...' : 'Load more recordings'}
                        </button>
                      ) : null}
                    </div>
                  </>
                )}
              </div>

              {/* Linked Books Shelf when scholar/author has kutub in catalog */}
              {scholarBooks.length > 0 ? (
                <div>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      marginBottom: 12,
                    }}
                  >
                    <h2
                      style={{
                        margin: 0,
                        color: ENCORE.textPrimary,
                        fontSize: 20,
                        fontWeight: 600,
                      }}
                    >
                      Books by {reciter.name}
                    </h2>
                    {scholarBooks.length > 6 ? (
                      <button
                        type="button"
                        onClick={() => setTab('books')}
                        style={{
                          background: 'transparent',
                          border: 'none',
                          color: ENCORE.textSecondary,
                          fontSize: 13,
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        Show all ({scholarBooks.length})
                      </button>
                    ) : null}
                  </div>
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: isDesktop
                        ? 'repeat(auto-fill, minmax(170px, 1fr))'
                        : 'repeat(2, minmax(0, 1fr))',
                      gap: 12,
                    }}
                  >
                    {scholarBooks.slice(0, 6).map((book) => (
                      <EncoreCard
                        key={book.id}
                        seedId={book.id}
                        variant="book"
                        shape="portrait"
                        title={normalizeBookTitle(book.title)}
                        subtitle={`${normalizeAuthorName(book.author?.name, reciter.name)} · ${book.language}`}
                        subject={book.category}
                        imageUri={book.cover_url}
                        compact={!isDesktop}
                        onPress={() => onNavigate(`/book/${encodeURIComponent(book.id)}`)}
                      />
                    ))}
                  </div>
                </div>
              ) : null}

              {/* About Card */}
              <div
                style={{
                  backgroundColor: ENCORE.bgCardSolid,
                  borderRadius: 8,
                  padding: 24,
                  maxWidth: 720,
                }}
              >
                <h3
                  style={{
                    margin: '0 0 10px',
                    color: ENCORE.textPrimary,
                    fontSize: 18,
                    fontWeight: 600,
                  }}
                >
                  About
                </h3>
                <p
                  style={{
                    margin: 0,
                    color: ENCORE.textSecondary,
                    fontSize: 14,
                    lineHeight: 1.65,
                  }}
                >
                  {reciter.bio ||
                    `${reciter.name} is a verified Ahl-us-Sunnah wal-Jama'ah ${roleDisplayName}.`}
                </p>
              </div>
            </>
          ) : tab === 'clips' ? (
            creatorClips.length === 0 ? (
              <div style={{ color: ENCORE.textSecondary, fontSize: 14, padding: '16px 0' }}>
                No clips available for this creator yet.
              </div>
            ) : (
              <div className="tcreator-clips-grid">
                {creatorClips.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className="tcreator-clip-card"
                    onClick={() => onNavigate(`/clips/${encodeURIComponent(c.id)}`)}
                  >
                    <div className="tcreator-clip-card-meta" dir="auto">
                      {c.title}
                      {c.part_number ? ` · Part ${c.part_number}` : ''}
                    </div>
                  </button>
                ))}
              </div>
            )
          ) : tab === 'releases' ? (
            collections.length === 0 ? (
              <div
                style={{
                  padding: '20px 0',
                  color: ENCORE.textSecondary,
                  fontSize: 14,
                }}
              >
                No series published yet.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {collections.map((col) => {
                  const totalSec = col.tracks.reduce((sum, tr) => sum + (Number(tr.duration_sec) || 0), 0);
                  const estBytes = totalSec > 0 ? totalSec * 8000 : col.tracks.length * 4_500_000;
                  const saving = savingSeriesSlug === col.slug;
                  return (
                    <div key={col.slug} className="tcreator-series-card">
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div dir="auto" style={{ fontSize: 15, fontWeight: 600, color: ENCORE.textPrimary }}>
                          {col.title}
                        </div>
                        <div style={{ fontSize: 12.5, color: ENCORE.textSecondary, fontVariantNumeric: 'tabular-nums', marginTop: 2 }}>
                          {formatCollectionDuration(col.tracks.length, totalSec)} · ~{formatBytesCompact(estBytes)}
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <button
                          type="button"
                          className="tcreator-action-pill"
                          onClick={() => {
                            if (col.tracks[0]) void playTrack(col.tracks[0], col.tracks);
                          }}
                        >
                          <Ionicons name="play" size={14} color="currentColor" aria-hidden={true} />
                          <span>Play All</span>
                        </button>
                        <button
                          type="button"
                          disabled={saving}
                          data-testid={`save-series-offline-${col.slug}`}
                          className="tcreator-action-pill"
                          onClick={async () => {
                            setSavingSeriesSlug(col.slug);
                            let savedCount = 0;
                            try {
                              for (const tr of col.tracks.slice(0, 10)) {
                                const url = tr.audio_64k_url || tr.audio_320k_url;
                                if (!url) continue;
                                const res = await offlineShield.saveAssetForOffline({
                                  id: `track:${tr.id}`,
                                  kind: 'track',
                                  title: tr.title,
                                  url,
                                });
                                if (res.ok) savedCount += 1;
                              }
                              showToast(
                                savedCount > 0
                                  ? `Saved ${savedCount} episodes from ${col.title} offline`
                                  : `Saved series info for ${col.title}`
                              );
                            } finally {
                              setSavingSeriesSlug(null);
                            }
                          }}
                        >
                          <Ionicons name="cloud-download-outline" size={14} color="#348888" aria-hidden={true} />
                          <span>{saving ? 'Saving…' : `Save Series (~${formatBytesCompact(estBytes)})`}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          ) : tab === 'books' ? (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: isDesktop
                  ? 'repeat(auto-fill, minmax(174px, 1fr))'
                  : 'repeat(2, minmax(0, 1fr))',
                gap: 12,
              }}
            >
              {scholarBooks.map((book) => (
                <EncoreCard
                  key={book.id}
                  seedId={book.id}
                  variant="book"
                  shape="portrait"
                  title={normalizeBookTitle(book.title)}
                  subtitle={`${normalizeAuthorName(book.author?.name, reciter.name)} · ${book.language}`}
                  subject={book.category}
                  imageUri={book.cover_url}
                  compact={!isDesktop}
                  onPress={() => onNavigate(`/book/${encodeURIComponent(book.id)}`)}
                />
              ))}
            </div>
          ) : (
            <div
              style={{
                backgroundColor: ENCORE.bgCardSolid,
                borderRadius: 8,
                padding: 24,
                maxWidth: 720,
              }}
            >
              <h2 style={{ margin: '0 0 12px', color: ENCORE.textPrimary, fontSize: 20 }}>
                About {reciter.name}
              </h2>
              <p
                style={{
                  margin: 0,
                  color: ENCORE.textSecondary,
                  fontSize: 16,
                  lineHeight: 1.7,
                }}
              >
                {reciter.bio ||
                  `${reciter.name} is a verified Ahl-us-Sunnah wal-Jama'ah ${roleDisplayName}.`}
              </p>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <ScrollView style={styles.nativeContainer} contentContainerStyle={{ paddingBottom: 140 }}>
      <View style={[styles.nativeHero, { backgroundColor: accent.hex }]}>
        <SmartArtwork
          uri={getCanonicalScholarAvatar(reciter)}
          title={reciter.name}
          variant="scholar"
          size={112}
          borderRadius={56}
          isPortrait
        />
        <Text style={styles.nativeName}>{reciter.name}</Text>
        <View style={styles.nativeActions}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={isPlayingReciter ? 'Pause' : 'Play'}
            style={styles.nativePlay}
            onPress={handlePlayAll}
          >
            <Ionicons name={isPlayingReciter ? 'pause' : 'play'} size={22} color={LAWAIH_TOKENS.accentOnPrimary} />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.nativeFollow}
            onPress={() => toggleFollowScholar(reciter.id)}
          >
            <Text style={styles.nativeFollowText}>
              {isFollowing ? 'Following' : 'Follow'}
            </Text>
          </TouchableOpacity>
          {(() => {
            const aliases = [reciter.id, reciter.slug].filter(Boolean);
            const blocked = isCreatorBlocked(reciter.id, aliases);
            if (blocked) {
              return (
                <TouchableOpacity
                  style={styles.nativeFollow}
                  onPress={() => {
                    void unblockCreator(reciter.id);
                    showToast(`Unblocked ${reciter.name}`);
                  }}
                >
                  <Text style={[styles.nativeFollowText, { color: LAWAIH_TOKENS.accentPrimary }]}>
                    Unblock
                  </Text>
                </TouchableOpacity>
              );
            }
            if (confirmBlockReciter) {
              return (
                <TouchableOpacity
                  style={[styles.nativeFollow, { backgroundColor: LAWAIH_TOKENS.stateDanger, borderColor: LAWAIH_TOKENS.stateDanger }]}
                  onPress={() => {
                    void blockCreator({ id: reciter.id, displayName: reciter.name, aliases });
                    setConfirmBlockReciter(false);
                    showToast(`Blocked ${reciter.name}`);
                  }}
                >
                  <Text style={[styles.nativeFollowText, { color: '#FFFFFF' }]}>
                    Confirm block
                  </Text>
                </TouchableOpacity>
              );
            }
            return (
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={`Block ${reciter.name}`}
                style={styles.nativeFollow}
                onPress={() => setConfirmBlockReciter(true)}
              >
                <Ionicons name="ban-outline" size={18} color={ENCORE.textSecondary} />
              </TouchableOpacity>
            );
          })()}
        </View>
      </View>
      <View style={{ padding: 12 }}>
        {visibleTracks.map((t, idx) => (
          <EncoreTrackRow
            key={t.id}
            track={t}
            index={idx}
            queue={tracks}
            onOpenMenu={onOpenMenu}
          />
        ))}
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  nativeContainer: {
    flex: 1,
    backgroundColor: ENCORE.bgBase,
  },
  nativeHero: {
    padding: 20,
    gap: 12,
  },
  nativeName: {
    color: LAWAIH_TOKENS.textPrimary,
    fontSize: 24,
    fontWeight: '600',
  },
  nativeActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 4,
  },
  nativePlay: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: ENCORE.accentGreen,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nativeFollow: {
    borderWidth: 0,
    backgroundColor: ENCORE.bgElevated,
    borderRadius: 9999,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  nativeFollowText: {
    color: LAWAIH_TOKENS.textPrimary,
    fontSize: 13,
    fontWeight: '600',
  },
});
