import React, { useMemo, useState } from 'react';
import {
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ENCORE, Z_INDEX } from '../constants/encoreTheme';
import { useLawaih } from '../context/LawaihContext';
import { SmartArtwork } from './SmartArtwork';
import {
  ImportCommitResponse,
  MatchedImportItem,
  commitImportPlaylist,
  matchImportItems,
  parseImportInput,
} from '../services/phase2Service';
import { Track } from '../types/catalog';
import { LAWAIH_TOKENS } from '../theme/tokens';

interface MigrationImporterProps {
  visible: boolean;
  onClose: () => void;
  onComplete?: (summary: {
    playlistId: string;
    playlistTitle: string;
    matchedTracks: Track[];
  }) => void;
}

type InputTab = 'url' | 'picker' | 'text';
type Stage = 'input' | 'matching' | 'review' | 'done';

const CURATED_QUICK_PICKS = [
  'Qari Abdul Basit — Surah Ar-Rahman',
  'Sheikh Mishary Alafasy — Surah Al-Kahf',
  'Sheikh Sudais — Surah Yasin',
  'Qari Siddiq Al-Minshawi — Surah Al-Mulk',
  'Owais Raza Qadri — Naat Sharif',
  'Allama Saqib Raza Mustafai — Bayan',
  'Mufti Akmal — Fiqh & Tafsir',
  'Morning & Evening Azkar',
];

export const MigrationImporter: React.FC<MigrationImporterProps> = ({
  visible,
  onClose,
  onComplete,
}) => {
  const {
    catalog,
    createPlaylist,
    addTrackToPlaylist,
    playTrack,
    refreshHomeRecFeed,
    showToast,
  } = useLawaih();

  const [tab, setTab] = useState<InputTab>('url');
  const [stage, setStage] = useState<Stage>('input');
  const [urlInput, setUrlInput] = useState('');
  const [textInput, setTextInput] = useState('');
  const [selectedCreators, setSelectedCreators] = useState<string[]>([]);
  const [playlistTitle, setPlaylistTitle] = useState('Imported spiritual mix');
  const [sourcePlatform, setSourcePlatform] = useState<string>('spotify');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [rawCount, setRawCount] = useState<number>(0);
  const [matches, setMatches] = useState<MatchedImportItem[]>([]);
  const [selectedIdxSet, setSelectedIdxSet] = useState<Set<number>>(new Set());
  const [commitResult, setCommitResult] = useState<ImportCommitResponse | null>(null);
  const [createdLocalPlaylistId, setCreatedLocalPlaylistId] = useState<string | null>(null);
  const [matchedCatalogTracks, setMatchedCatalogTracks] = useState<Track[]>([]);

  const quickScholarOptions = useMemo(() => {
    const fromCatalog = (catalog?.reciters || [])
      .slice(0, 12)
      .map((r) => r.name)
      .filter(Boolean);
    return Array.from(new Set([...fromCatalog, ...CURATED_QUICK_PICKS])).slice(0, 16);
  }, [catalog?.reciters]);

  const tracksById = useMemo(() => {
    const map = new Map<string, Track>();
    (catalog?.tracks || []).forEach((t) => map.set(t.id, t));
    return map;
  }, [catalog?.tracks]);

  const resetAll = () => {
    setStage('input');
    setErrorMsg(null);
    setMatches([]);
    setCommitResult(null);
    setCreatedLocalPlaylistId(null);
    setMatchedCatalogTracks([]);
  };

  const handleClose = () => {
    resetAll();
    onClose();
  };

  const toggleCreator = (name: string) => {
    setSelectedCreators((prev) =>
      prev.includes(name) ? prev.filter((x) => x !== name) : [...prev, name]
    );
  };

  const handleRunParseAndMatch = async () => {
    setErrorMsg(null);
    if (tab === 'url' && !urlInput.trim()) {
      setErrorMsg('Paste a public Spotify, YouTube, or YouTube Music playlist URL.');
      return;
    }
    if (tab === 'picker' && selectedCreators.length === 0) {
      setErrorMsg('Tap at least one Qari, scholar, or topic.');
      return;
    }
    if (tab === 'text' && !textInput.trim()) {
      setErrorMsg('Paste one or more track, Surah, or scholar names (one per line).');
      return;
    }

    setStage('matching');
    const parsed = await parseImportInput(
      tab === 'url'
        ? { url: urlInput.trim() }
        : tab === 'picker'
        ? { creators: selectedCreators }
        : { rawText: textInput.trim() }
    );

    if (!parsed.ok || !parsed.items || parsed.items.length === 0) {
      setStage('input');
      setErrorMsg(parsed.error || 'Could not extract items from that input.');
      if (parsed.requiresTextFallback) {
        setTab('text');
      }
      return;
    }

    setSourcePlatform(parsed.source_platform || 'text');
    setPlaylistTitle(parsed.playlistTitle || 'Imported on Taffarus');
    setRawCount(parsed.rawCount || parsed.items.length);

    const matched = await matchImportItems(parsed.items, catalog?.tracks || []);
    const list = matched.matches || [];
    setMatches(list);
    const initialSelected = new Set<number>();
    const seenTrackIds = new Set<string>();
    list.forEach((m) => {
      if (m.matched_track_id && !seenTrackIds.has(m.matched_track_id)) {
        seenTrackIds.add(m.matched_track_id);
        initialSelected.add(m.item_idx);
      }
    });
    setSelectedIdxSet(initialSelected);
    setStage('review');
  };

  const handleCommit = async () => {
    const chosenMatches = matches.filter(
      (m) => m.matched_track_id && selectedIdxSet.has(m.item_idx)
    );
    if (chosenMatches.length === 0) {
      setErrorMsg('Select at least one matched track to create your playlist.');
      return;
    }

    setStage('matching');
    const committed = await commitImportPlaylist({
      sourcePlatform,
      playlistTitle: playlistTitle.trim() || 'Imported on Taffarus',
      matches: chosenMatches,
      rawCount: rawCount || matches.length,
    });

    // Save immediately into local Taffarus library playlist so it appears in Sidebar & Library
    const localPl = await createPlaylist(committed.playlistTitle);
    const resolvedTracks: Track[] = [];
    const seenTrackIds = new Set<string>();

    for (const m of chosenMatches) {
      if (!m.matched_track_id || seenTrackIds.has(m.matched_track_id)) continue;
      seenTrackIds.add(m.matched_track_id);
      await addTrackToPlaylist(localPl.id, m.matched_track_id);
      const fromCatalog = tracksById.get(m.matched_track_id);
      if (fromCatalog) {
        resolvedTracks.push(fromCatalog);
      } else if (m.matched_audio_url) {
        resolvedTracks.push({
          id: m.matched_track_id,
          title: m.matched_title || m.raw_title,
          reciter_id: m.matched_reciter_id || 'reciter',
          category_id: m.matched_category_slug || 'quran',
          category_slug: m.matched_category_slug || 'quran',
          genre_tags: [m.matched_category_slug || 'quran'],
          album_or_collection: committed.playlistTitle,
          cover_url: m.matched_artwork_url || null,
          audio_64k_url: m.matched_audio_url,
          audio_320k_url: m.matched_audio_url,
          duration_sec: m.matched_duration_sec || 180,
          is_featured: false,
          is_verified_sunni: true,
          reciter: {
            id: m.matched_reciter_id || 'reciter',
            name: m.matched_reciter_name || 'Verified Sunni scholar',
            slug: 'scholar',
            verified_badge: true,
            monthly_listeners_display: 'Verified Sunni',
          },
        });
      }
    }

    setCreatedLocalPlaylistId(localPl.id);
    setMatchedCatalogTracks(resolvedTracks);
    setCommitResult(committed);
    refreshHomeRecFeed().catch(() => {});
    setStage('done');
  };

  const handlePlayNow = async () => {
    if (matchedCatalogTracks.length > 0) {
      await playTrack(matchedCatalogTracks[0], matchedCatalogTracks, 0);
      showToast(`Playing "${playlistTitle}"`);
    }
    if (onComplete && createdLocalPlaylistId) {
      onComplete({
        playlistId: createdLocalPlaylistId,
        playlistTitle,
        matchedTracks: matchedCatalogTracks,
      });
    }
    handleClose();
  };

  if (!visible) return null;

  const exactCount = matches.filter((m) => m.match_tier === 'exact').length;
  const ambiguousCount = matches.filter((m) => m.match_tier === 'fuzzy' || m.match_tier === 'semantic').length;
  const duplicateCount = (() => {
    const seen = new Set<string>();
    let dups = 0;
    for (const m of matches) {
      if (!m.matched_track_id) continue;
      if (seen.has(m.matched_track_id)) dups += 1;
      else seen.add(m.matched_track_id);
    }
    return dups;
  })();
  const missingCount = matches.filter((m) => !m.matched_track_id).length;

  if (Platform.OS === 'web') {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Import from Spotify or YouTube"
        onClick={handleClose}
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: Z_INDEX.MODAL_CONTENT,
          backgroundColor: ENCORE.bgOverlay,
          backdropFilter: 'blur(8px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 16,
        }}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          style={{
            width: '100%',
            maxWidth: 640,
            maxHeight: '90vh',
            borderRadius: 16,
            backgroundColor: LAWAIH_TOKENS.bgBase,
            border: `1px solid ${ENCORE.borderSubtle}`,
            boxShadow: ENCORE.shadowLg,
            overscrollBehavior: 'contain',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
          }}
        >
          {/* Header */}
          <div
            style={{
              padding: '20px 24px 16px',
              borderBottom: `1px solid ${ENCORE.borderSubtle}`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
            }}
          >
            <div>
              <h2 style={{ margin: 0, color: LAWAIH_TOKENS.textPrimary, fontSize: 20, fontWeight: 600 }}>
                Import from Spotify or YouTube
              </h2>
              <p style={{ margin: '4px 0 0', color: ENCORE.textSecondary, fontSize: 13 }}>
                No login needed.
              </p>
            </div>
            <button
              type="button"
              aria-label="Close importer"
              onClick={handleClose}
              style={{
                width: 34,
                height: 34,
                borderRadius: '50%',
                border: 'none',
                backgroundColor: LAWAIH_TOKENS.bgCharcoal,
                color: LAWAIH_TOKENS.textPrimary,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Ionicons name="close" size={18} color="currentColor" />
            </button>
          </div>

          {/* Body */}
          <div
            style={{
              padding: '16px 24px 24px',
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: 16,
            }}
          >
            {stage === 'input' ? (
              <>
                {/* 3 Input Mode Tabs */}
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {(
                    [
                      { id: 'url', label: 'Paste playlist URL', icon: 'link-outline' },
                      { id: 'picker', label: 'Quick Qari / scholar picker', icon: 'people-outline' },
                      { id: 'text', label: 'Paste tracklist', icon: 'document-text-outline' },
                    ] as Array<{ id: InputTab; label: string; icon: keyof typeof Ionicons.glyphMap }>
                  ).map((item) => {
                    const active = tab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setTab(item.id);
                          setErrorMsg(null);
                        }}
                        style={{
                          height: 36,
                          padding: '0 16px',
                          borderRadius: 9999,
                          border: active
                            ? `1px solid ${ENCORE.accentPrimary}`
                            : `1px solid ${ENCORE.borderSubtle}`,
                          backgroundColor: active ? ENCORE.accentPrimary : LAWAIH_TOKENS.bgEditorial,
                          color: active ? ENCORE.accentOnPrimary : ENCORE.textPrimary,
                          fontSize: 13,
                          fontWeight: 600,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 8,
                          cursor: 'pointer',
                        }}
                      >
                        <Ionicons
                          name={item.icon}
                          size={15}
                          color={active ? ENCORE.accentOnPrimary : ENCORE.textSecondary}
                        />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </div>

                {tab === 'url' ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <label
                      htmlFor="migration-url-input"
                      style={{ color: ENCORE.textSecondary, fontSize: 13, fontWeight: 600 }}
                    >
                      Public Spotify, YouTube, or YouTube Music playlist link
                    </label>
                    <input
                      id="migration-url-input"
                      type="url"
                      autoComplete="off"
                      spellCheck={false}
                      value={urlInput}
                      onChange={(e) => setUrlInput(e.target.value)}
                      placeholder="https://open.spotify.com/playlist/… or https://music.youtube.com/playlist?list=…"
                      style={{
                        width: '100%',
                        boxSizing: 'border-box',
                        height: 46,
                        padding: '0 12px',
                        borderRadius: 8,
                        border: `1px solid ${ENCORE.borderHover}`,
                        backgroundColor: LAWAIH_TOKENS.bgEditorial,
                        color: LAWAIH_TOKENS.textPrimary,
                        fontSize: 14,
                      }}
                    />
                    <span style={{ color: ENCORE.textSubdued, fontSize: 12 }}>
                      Private playlist? Use &quot;Paste tracklist&quot; or &quot;Quick Qari / scholar picker&quot;.
                    </span>
                  </div>
                ) : null}

                {tab === 'picker' ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <span style={{ color: ENCORE.textSecondary, fontSize: 13, fontWeight: 600 }}>
                      Select reciters, scholars, or topics:
                    </span>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                      {quickScholarOptions.map((name) => {
                        const selected = selectedCreators.includes(name);
                        return (
                          <button
                            key={name}
                            type="button"
                            onClick={() => toggleCreator(name)}
                            style={{
                              padding: '8px 12px',
                              borderRadius: 9999,
                              border: selected
                                ? `1px solid ${ENCORE.accentPrimary}`
                                : `1px solid ${ENCORE.borderSubtle}`,
                              backgroundColor: selected ? ENCORE.accentPrimary : LAWAIH_TOKENS.bgEditorial,
                              color: selected ? ENCORE.accentOnPrimary : ENCORE.textPrimary,
                              fontSize: 13,
                              fontWeight: 600,
                              cursor: 'pointer',
                            }}
                          >
                            {selected ? '✓ ' : '+ '}
                            {name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : null}

                {tab === 'text' ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <label
                      htmlFor="migration-text-input"
                      style={{ color: ENCORE.textSecondary, fontSize: 13, fontWeight: 600 }}
                    >
                      Paste track titles, Surahs, or scholar names (one per line)
                    </label>
                    <textarea
                      id="migration-text-input"
                      rows={6}
                      value={textInput}
                      onChange={(e) => setTextInput(e.target.value)}
                      placeholder={
                        'Surah Ar-Rahman - Qari Abdul Basit\nSurah Al-Mulk - Sheikh Sudais\nEmotional Quran Recitation for Anxiety\nOwais Raza Qadri - Ya Nabi Salam Alayka'
                      }
                      style={{
                        width: '100%',
                        boxSizing: 'border-box',
                        padding: 12,
                        borderRadius: 8,
                        border: `1px solid ${ENCORE.borderHover}`,
                        backgroundColor: LAWAIH_TOKENS.bgEditorial,
                        color: LAWAIH_TOKENS.textPrimary,
                        fontSize: 14,
                        lineHeight: 1.5,
                        resize: 'vertical',
                      }}
                    />
                  </div>
                ) : null}

                {errorMsg ? (
                  <div
                    role="alert"
                    style={{
                      padding: '8px 12px',
                      borderRadius: 8,
                      backgroundColor: ENCORE.stateDangerSurface,
                      border: `1px solid ${ENCORE.stateDanger}`,
                      color: ENCORE.stateDanger,
                      fontSize: 13,
                      fontWeight: 600,
                    }}
                  >
                    {errorMsg}
                  </div>
                ) : null}

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
                  <button
                    type="button"
                    onClick={handleClose}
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
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleRunParseAndMatch}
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
                    }}
                  >
                    Match to Taffarus catalog
                  </button>
                </div>
              </>
            ) : null}

            {stage === 'matching' ? (
              <div
                style={{
                  padding: '40px 16px',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 12,
                  textAlign: 'center',
                }}
              >
                <span style={{ color: LAWAIH_TOKENS.textPrimary, fontSize: 16, fontWeight: 600 }}>
                  Matching to verified Ahl-us-Sunnah catalog…
                </span>
              </div>
            ) : null}

            {stage === 'review' ? (
              <>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    flexWrap: 'wrap',
                  }}
                >
                  <div style={{ flex: 1, minWidth: 200 }}>
                    <label
                      htmlFor="migration-playlist-title"
                      style={{ display: 'block', color: ENCORE.textSubdued, fontSize: 11, fontWeight: 600, marginBottom: 4 }}
                    >
                      Playlist name
                    </label>
                    <input
                      id="migration-playlist-title"
                      type="text"
                      value={playlistTitle}
                      onChange={(e) => setPlaylistTitle(e.target.value)}
                      style={{
                        width: '100%',
                        boxSizing: 'border-box',
                        height: 38,
                        padding: '0 12px',
                        borderRadius: 8,
                        border: `1px solid ${ENCORE.borderHover}`,
                        backgroundColor: LAWAIH_TOKENS.bgEditorial,
                        color: LAWAIH_TOKENS.textPrimary,
                        fontSize: 14,
                        fontWeight: 600,
                      }}
                    />
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <span
                      style={{
                        padding: '4px 10px',
                        borderRadius: 8,
                        backgroundColor: ENCORE.bgSurface,
                        border: `1px solid ${ENCORE.borderSubtle}`,
                        color: ENCORE.textPrimary,
                        fontSize: 12,
                        fontWeight: 600,
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {exactCount} matched
                    </span>
                    {ambiguousCount > 0 ? (
                      <span
                        style={{
                          padding: '4px 10px',
                          borderRadius: 8,
                          backgroundColor: ENCORE.bgCharcoal,
                          border: `1px solid ${ENCORE.borderSubtle}`,
                          color: ENCORE.textSecondary,
                          fontSize: 12,
                          fontWeight: 600,
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        {ambiguousCount} ambiguous
                      </span>
                    ) : null}
                    {duplicateCount > 0 ? (
                      <span
                        style={{
                          padding: '4px 10px',
                          borderRadius: 8,
                          backgroundColor: ENCORE.bgCharcoal,
                          border: `1px solid ${ENCORE.borderSubtle}`,
                          color: ENCORE.textSecondary,
                          fontSize: 12,
                          fontWeight: 600,
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        {duplicateCount} duplicate
                      </span>
                    ) : null}
                    {missingCount > 0 ? (
                      <span
                        style={{
                          padding: '4px 10px',
                          borderRadius: 8,
                          backgroundColor: ENCORE.bgEditorial,
                          border: `1px solid ${ENCORE.borderSubtle}`,
                          color: ENCORE.textSubdued,
                          fontSize: 12,
                          fontWeight: 600,
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        {missingCount} missing
                      </span>
                    ) : null}
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 320, overflowY: 'auto' }}>
                  {(() => {
                    const seenTrackIds = new Set<string>();
                    return matches.map((m) => {
                      const checked = selectedIdxSet.has(m.item_idx);
                      const hasMatch = Boolean(m.matched_track_id);
                      const isDuplicate =
                        Boolean(m.matched_track_id) && seenTrackIds.has(m.matched_track_id!);
                      if (m.matched_track_id) seenTrackIds.add(m.matched_track_id);
                      const statusLabel = !hasMatch
                        ? 'Missing'
                        : isDuplicate
                        ? 'Duplicate'
                        : m.match_tier === 'fuzzy' || m.match_tier === 'semantic'
                        ? 'Ambiguous'
                        : m.match_label || 'Matched';
                      return (
                      <div
                        key={m.item_idx}
                        role="checkbox"
                        aria-checked={checked}
                        tabIndex={hasMatch ? 0 : -1}
                        onClick={() => {
                          if (!hasMatch) return;
                          setSelectedIdxSet((prev) => {
                            const next = new Set(prev);
                            if (next.has(m.item_idx)) next.delete(m.item_idx);
                            else next.add(m.item_idx);
                            return next;
                          });
                        }}
                        onKeyDown={(e) => {
                          if (!hasMatch) return;
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedIdxSet((prev) => {
                              const next = new Set(prev);
                              if (next.has(m.item_idx)) next.delete(m.item_idx);
                              else next.add(m.item_idx);
                              return next;
                            });
                          }
                        }}
                        style={{
                          padding: 12,
                          borderRadius: 8,
                          backgroundColor: hasMatch ? ENCORE.bgSurface : ENCORE.bgEditorial,
                          border: checked
                            ? `1px solid ${ENCORE.borderStrong}`
                            : `1px solid ${ENCORE.borderSubtle}`,
                          display: 'flex',
                          alignItems: 'center',
                          gap: 12,
                          cursor: hasMatch ? 'pointer' : 'default',
                          opacity: hasMatch ? (isDuplicate ? 0.78 : 1) : 0.55,
                        }}
                      >
                        <Ionicons
                          name={checked ? 'checkbox' : 'square-outline'}
                          size={20}
                          color={checked ? ENCORE.accentPrimary : ENCORE.textSubdued}
                        />
                        {hasMatch ? (
                          <SmartArtwork
                            uri={m.matched_artwork_url}
                            title={m.matched_title || m.raw_title}
                            categoryHint={m.matched_category_slug || 'quran'}
                            size={42}
                            borderRadius={6}
                          />
                        ) : null}
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div
                            style={{
                              color: LAWAIH_TOKENS.textPrimary,
                              fontSize: 14,
                              fontWeight: 600,
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                            }}
                          >
                            {m.matched_title || m.raw_title}
                          </div>
                          <div
                            style={{
                              color: ENCORE.textSecondary,
                              fontSize: 12,
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                            }}
                          >
                            {hasMatch
                              ? `${m.matched_reciter_name || 'Verified scholar'} • From: ${m.raw_title}`
                              : `Unmatched: ${m.raw_title}`}
                          </div>
                        </div>
                        <span
                          style={{
                            padding: '4px 8px',
                            borderRadius: 6,
                            fontSize: 11,
                            fontWeight: 600,
                            whiteSpace: 'nowrap',
                            backgroundColor: hasMatch ? ENCORE.bgCharcoal : ENCORE.bgEditorial,
                            color: hasMatch ? ENCORE.textPrimary : ENCORE.textSubdued,
                          }}
                        >
                          {statusLabel}
                        </span>
                      </div>
                      );
                    });
                  })()}
                </div>

                {errorMsg ? (
                  <div role="alert" style={{ color: ENCORE.stateDanger, fontSize: 13, fontWeight: 600 }}>
                    {errorMsg}
                  </div>
                ) : null}

                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <button
                    type="button"
                    onClick={() => setStage('input')}
                    style={{
                      height: 42,
                      padding: '0 16px',
                      borderRadius: 9999,
                      border: `1px solid ${ENCORE.borderSubtle}`,
                      backgroundColor: 'transparent',
                      color: LAWAIH_TOKENS.textPrimary,
                      fontSize: 13,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    onClick={handleCommit}
                    style={{
                      height: 42,
                      padding: '0 20px',
                      borderRadius: 9999,
                      border: 'none',
                      backgroundColor: ENCORE.accentPrimary,
                      color: ENCORE.accentOnPrimary,
                      fontSize: 14,
                      fontWeight: 600,
                      fontVariantNumeric: 'tabular-nums',
                      cursor: 'pointer',
                    }}
                  >
                    Create playlist ({selectedIdxSet.size})
                  </button>
                </div>
              </>
            ) : null}

            {stage === 'done' && commitResult ? (
              <div
                style={{
                  padding: '24px 16px 12px',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  textAlign: 'center',
                  gap: 12,
                }}
              >
                <h3 style={{ margin: 0, color: LAWAIH_TOKENS.textPrimary, fontSize: 20, fontWeight: 600 }}>
                  Playlist imported
                </h3>
                <p style={{ margin: 0, color: ENCORE.textSecondary, fontSize: 14, maxWidth: 440, lineHeight: 1.5 }}>
                  {commitResult.summaryText}
                </p>
                <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                  <button
                    type="button"
                    onClick={handlePlayNow}
                    style={{
                      height: 46,
                      padding: '0 24px',
                      borderRadius: 9999,
                      border: 'none',
                      backgroundColor: ENCORE.accentPrimary,
                      color: ENCORE.accentOnPrimary,
                      fontSize: 14,
                      fontWeight: 600,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 8,
                      cursor: 'pointer',
                      boxShadow: ENCORE.shadowMd,
                    }}
                  >
                    <Ionicons name="play" size={18} color={ENCORE.accentOnPrimary} />
                    <span>Play now</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleClose}
                    style={{
                      height: 46,
                      padding: '0 20px',
                      borderRadius: 9999,
                      border: `1px solid ${ENCORE.borderSubtle}`,
                      backgroundColor: 'transparent',
                      color: LAWAIH_TOKENS.textPrimary,
                      fontSize: 14,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Done
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    );
  }

  // Native Modal fallback
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={handleClose}>
      <View style={nativeStyles.backdrop}>
        <View style={nativeStyles.sheet}>
          <View style={nativeStyles.header}>
            <Text style={nativeStyles.heading}>Import from Spotify / YouTube</Text>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Close importer"
              onPress={handleClose}
            >
              <Ionicons name="close" size={22} color={LAWAIH_TOKENS.textPrimary} />
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={{ gap: 12 }}>
            <TextInput
              value={tab === 'url' ? urlInput : textInput}
              onChangeText={tab === 'url' ? setUrlInput : setTextInput}
              placeholder="Paste public Spotify/YouTube playlist URL or track names"
              placeholderTextColor={LAWAIH_TOKENS.textSubdued}
              style={nativeStyles.input}
            />
            {errorMsg ? <Text style={nativeStyles.error}>{errorMsg}</Text> : null}
            <TouchableOpacity
              accessibilityRole="button"
              style={nativeStyles.primaryBtn}
              onPress={handleRunParseAndMatch}
            >
              <Text style={nativeStyles.primaryBtnText}>Match to Taffarus</Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

const nativeStyles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: LAWAIH_TOKENS.bgOverlay,
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: LAWAIH_TOKENS.bgBase,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    padding: 20,
    maxHeight: '85%',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  heading: {
    color: LAWAIH_TOKENS.textPrimary,
    fontSize: 18,
    fontWeight: '600',
  },
  input: {
    backgroundColor: LAWAIH_TOKENS.bgElevated,
    color: LAWAIH_TOKENS.textPrimary,
    borderRadius: 8,
    padding: 12,
    fontSize: 14,
  },
  error: {
    color: ENCORE.stateDanger,
    fontSize: 13,
  },
  primaryBtn: {
    height: 46,
    borderRadius: 9999,
    backgroundColor: ENCORE.accentPrimary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: {
    color: ENCORE.accentOnPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
});
