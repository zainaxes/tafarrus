/**
 * Organized Offline Home View (`OfflineHomeView.tsx`)
 *
 * Shown automatically on the Home page when the device is offline.
 * Surfaces ONLY explicitly downloaded content (Surahs, Audio, Books),
 * organized cleanly in flat sections for fast 1-tap navigation on Web,
 * Mobile (Capacitor), and Desktop (Tauri) without digging through folders.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, Headphones, Pause, Play, RefreshCw, Trash2, WifiOff } from 'lucide-react';
import { SmartArtwork } from '../../components/SmartArtwork';
import { formatDuration } from '../../utils/formatDuration';
import type { OfflineBookRecord, OfflineTrackRecord, Track } from '../../types/catalog';
import {
  formatOfflineBytes,
  surahOfflineStore,
  type OfflineSurahRecord,
} from '../../modules/tadabbur/quran/storage/surahOfflineStore';
import './offlineHome.css';

export interface OfflineHomeViewProps {
  downloads: OfflineTrackRecord[];
  offlineBooks: OfflineBookRecord[];
  currentTrackId?: string | null;
  isPlaying?: boolean;
  retrying?: boolean;
  onRetryConnection: () => void;
  onNavigate: (path: string) => void;
  onPlayTrack: (track: Track, queue: Track[]) => void;
  onDeleteTrack: (trackId: string) => Promise<void> | void;
  onDeleteBook: (bookId: string) => Promise<void> | void;
}

type OfflineFilter = 'all' | 'surahs' | 'audio' | 'books';

export const OfflineHomeView: React.FC<OfflineHomeViewProps> = ({
  downloads,
  offlineBooks,
  currentTrackId,
  isPlaying = false,
  retrying = false,
  onRetryConnection,
  onNavigate,
  onPlayTrack,
  onDeleteTrack,
  onDeleteBook,
}) => {
  const [offlineSurahs, setOfflineSurahs] = useState<OfflineSurahRecord[]>(() =>
    surahOfflineStore.getAllSurahs()
  );
  const [activeTab, setActiveTab] = useState<OfflineFilter>('all');

  useEffect(() => {
    return surahOfflineStore.subscribe((list) => setOfflineSurahs(list));
  }, []);

  const totalCount = offlineSurahs.length + downloads.length + offlineBooks.length;
  const totalBytes = useMemo(() => {
    const surahBytes = offlineSurahs.reduce((sum, s) => sum + (s.totalBytes || 0), 0);
    const audioBytes = downloads.reduce((sum, d) => sum + (d.fileSizeBytes || 0), 0);
    const bookBytes = offlineBooks.reduce((sum, b) => sum + (b.fileSizeBytes || 0), 0);
    return surahBytes + audioBytes + bookBytes;
  }, [offlineSurahs, downloads, offlineBooks]);

  const audioQueue = useMemo(() => downloads.map((d) => d.track), [downloads]);

  const availableTabs = useMemo(() => {
    const tabs: Array<{ key: OfflineFilter; label: string }> = [
      { key: 'all', label: `All (${totalCount})` },
    ];
    if (offlineSurahs.length > 0) {
      tabs.push({ key: 'surahs', label: `Surahs (${offlineSurahs.length})` });
    }
    if (downloads.length > 0) {
      tabs.push({ key: 'audio', label: `Audio (${downloads.length})` });
    }
    if (offlineBooks.length > 0) {
      tabs.push({ key: 'books', label: `Books (${offlineBooks.length})` });
    }
    return tabs;
  }, [totalCount, offlineSurahs.length, downloads.length, offlineBooks.length]);

  useEffect(() => {
    if (activeTab === 'surahs' && offlineSurahs.length === 0) setActiveTab('all');
    else if (activeTab === 'audio' && downloads.length === 0) setActiveTab('all');
    else if (activeTab === 'books' && offlineBooks.length === 0) setActiveTab('all');
  }, [activeTab, offlineSurahs.length, downloads.length, offlineBooks.length]);

  const showSurahs = offlineSurahs.length > 0 && (activeTab === 'all' || activeTab === 'surahs');
  const showAudio = downloads.length > 0 && (activeTab === 'all' || activeTab === 'audio');
  const showBooks = offlineBooks.length > 0 && (activeTab === 'all' || activeTab === 'books');

  const openSurahOffline = (
    surah: number,
    opts?: { translation?: string; reciter?: string; autoplay?: boolean }
  ) => {
    const sp = new URLSearchParams();
    if (opts?.translation) sp.set('translation', opts.translation);
    if (opts?.reciter) sp.set('reciter', opts.reciter);
    if (opts?.autoplay) sp.set('autoplay', '1');
    const qs = sp.toString();
    onNavigate(qs ? `/tadabbur/quran/${surah}?${qs}` : `/tadabbur/quran/${surah}`);
  };

  return (
    <section
      className="offline-home"
      aria-label="Offline library"
      data-testid="home-offline-library"
    >
      {/* Header */}
      <div className="offline-home-header">
        <div>
          <h1 className="offline-home-title">Offline library</h1>
          <p className="offline-home-meta">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <WifiOff size={14} aria-hidden="true" />
              No connection
            </span>
            {totalCount > 0 ? (
              <span>
                · {totalCount} {totalCount === 1 ? 'item' : 'items'} · {formatOfflineBytes(totalBytes)}
              </span>
            ) : null}
          </p>
        </div>

        <button
          type="button"
          className="offline-home-retry"
          data-testid="home-offline-retry"
          onClick={onRetryConnection}
          disabled={retrying}
        >
          <RefreshCw size={14} aria-hidden="true" />
          <span>{retrying ? 'Checking...' : 'Retry connection'}</span>
        </button>
      </div>

      {totalCount === 0 ? (
        <div className="offline-home-empty" data-testid="home-offline-empty">
          <h3 className="offline-home-empty-title">Nothing downloaded for offline use yet</h3>
          <p className="offline-home-empty-desc">
            When you are back online, tap the download icon on any Surah, audio recording, or book
            to save it here. Everything you download will stay organized on your Home screen.
          </p>
          <button
            type="button"
            className="offline-home-btn-primary"
            onClick={onRetryConnection}
            disabled={retrying}
          >
            <RefreshCw size={14} aria-hidden="true" />
            <span>{retrying ? 'Checking...' : 'Retry connection'}</span>
          </button>
        </div>
      ) : (
        <>
          {availableTabs.length > 2 ? (
            <div className="offline-home-tabs" role="tablist" aria-label="Filter offline downloads">
              {availableTabs.map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === tab.key}
                  data-active={activeTab === tab.key ? 'true' : 'false'}
                  data-testid={`offline-home-tab-${tab.key}`}
                  className="offline-home-tab"
                  onClick={() => setActiveTab(tab.key)}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          ) : null}

          {/* Section 1: Downloaded Surahs */}
          {showSurahs ? (
            <div className="offline-home-section" data-testid="offline-home-section-surahs">
              <div className="offline-home-section-head">
                <h3 className="offline-home-section-title">Surahs</h3>
                <span className="offline-home-section-count">
                  {offlineSurahs.length} {offlineSurahs.length === 1 ? 'Surah' : 'Surahs'}
                </span>
              </div>

              <div className="offline-home-grid">
                {offlineSurahs.map((rec) => {
                  const translations = Object.values(rec.translations);
                  const recitations = Object.values(rec.recitations);
                  const firstTr = translations[0];
                  const firstRec = recitations[0];
                  return (
                    <article
                      key={`off-surah-${rec.surah}`}
                      className="offline-home-card"
                      data-testid={`offline-home-surah-${rec.surah}`}
                    >
                      <div className="offline-home-card-top">
                        <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                          <span className="offline-home-num">{rec.surah}</span>
                          <div style={{ minWidth: 0 }}>
                            <div className="offline-home-surah-title">{rec.meta.name_en}</div>
                            <div className="offline-home-surah-sub">
                              {rec.meta.ayah_count} Ayahs · {formatOfflineBytes(rec.totalBytes)}
                            </div>
                          </div>
                        </div>
                        <span dir="rtl" className="offline-home-surah-ar">
                          {rec.meta.name_ar}
                        </span>
                      </div>

                      <div className="offline-home-contents">
                        <span className="offline-home-tag">Arabic text</span>
                        {translations.map((tr) => (
                          <button
                            key={tr.editionId}
                            type="button"
                            className="offline-home-tag"
                            onClick={() => openSurahOffline(rec.surah, { translation: tr.editionId })}
                          >
                            {tr.label}
                          </button>
                        ))}
                        {recitations.map((r) => (
                          <button
                            key={r.reciterId}
                            type="button"
                            className="offline-home-tag"
                            onClick={() =>
                              openSurahOffline(rec.surah, {
                                reciter: r.reciterId,
                                autoplay: true,
                              })
                            }
                          >
                            {r.label} ({r.downloadedAyahs}/{r.totalAyahs})
                          </button>
                        ))}
                      </div>

                      <div className="offline-home-actions">
                        <div className="offline-home-action-group">
                          <button
                            type="button"
                            className="offline-home-btn-primary"
                            onClick={() =>
                              openSurahOffline(rec.surah, {
                                translation: firstTr?.editionId,
                              })
                            }
                          >
                            <BookOpen size={14} aria-hidden="true" />
                            <span>Read</span>
                          </button>
                          {firstRec ? (
                            <button
                              type="button"
                              className="offline-home-btn-secondary"
                              onClick={() =>
                                openSurahOffline(rec.surah, {
                                  translation: firstTr?.editionId,
                                  reciter: firstRec.reciterId,
                                  autoplay: true,
                                })
                              }
                            >
                              <Headphones size={14} aria-hidden="true" />
                              <span>Listen</span>
                            </button>
                          ) : null}
                        </div>

                        <button
                          type="button"
                          className="offline-home-btn-remove"
                          aria-label={`Remove Surah ${rec.meta.name_en} from offline library`}
                          title="Remove download"
                          onClick={() => void surahOfflineStore.removeSurah(rec.surah)}
                        >
                          <Trash2 size={15} aria-hidden="true" />
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          ) : null}

          {/* Section 2: Downloaded Audio */}
          {showAudio ? (
            <div className="offline-home-section" data-testid="offline-home-section-audio">
              <div className="offline-home-section-head">
                <h3 className="offline-home-section-title">Audio recordings</h3>
                <span className="offline-home-section-count">
                  {downloads.length} {downloads.length === 1 ? 'track' : 'tracks'}
                </span>
              </div>

              <div className="offline-home-grid">
                {downloads.map((dl) => {
                  const playingThis = currentTrackId === dl.trackId && isPlaying;
                  const metaParts: string[] = [];
                  if (dl.track.reciter?.name) metaParts.push(dl.track.reciter.name);
                  if (dl.track.duration_sec > 0) metaParts.push(formatDuration(dl.track.duration_sec));
                  if (dl.fileSizeBytes > 0) metaParts.push(formatOfflineBytes(dl.fileSizeBytes));
                  return (
                    <div
                      key={`off-audio-${dl.trackId}`}
                      className="offline-home-audio-row"
                      data-testid={`offline-home-audio-${dl.trackId}`}
                    >
                      <button
                        type="button"
                        className="offline-home-audio-play"
                        onClick={() => onPlayTrack(dl.track, audioQueue)}
                      >
                        <SmartArtwork
                          uri={dl.track.cover_url}
                          scholarAvatarUri={dl.track.reciter?.avatar_url}
                          seedId={dl.track.id}
                          variant="track"
                          title={dl.track.title}
                          subtitle={dl.track.reciter?.name}
                          categoryHint={dl.track.category?.slug || dl.track.category_slug}
                          size={44}
                          borderRadius={4}
                        />
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div
                            className="offline-home-surah-title"
                            style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                          >
                            {dl.track.title}
                          </div>
                          <div
                            className="offline-home-surah-sub"
                            style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                          >
                            {metaParts.join(' · ') || 'Saved audio'}
                          </div>
                        </div>
                        {playingThis ? (
                          <Pause size={18} aria-hidden="true" style={{ flexShrink: 0 }} />
                        ) : (
                          <Play size={18} aria-hidden="true" style={{ flexShrink: 0 }} />
                        )}
                      </button>

                      <button
                        type="button"
                        className="offline-home-btn-remove"
                        aria-label={`Remove ${dl.track.title} from offline library`}
                        title="Remove download"
                        onClick={() => void onDeleteTrack(dl.trackId)}
                      >
                        <Trash2 size={15} aria-hidden="true" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}

          {/* Section 3: Downloaded Books */}
          {showBooks ? (
            <div className="offline-home-section" data-testid="offline-home-section-books">
              <div className="offline-home-section-head">
                <h3 className="offline-home-section-title">Books</h3>
                <span className="offline-home-section-count">
                  {offlineBooks.length} {offlineBooks.length === 1 ? 'book' : 'books'}
                </span>
              </div>

              <div className="offline-home-grid">
                {offlineBooks.map((rec) => {
                  const metaParts: string[] = [];
                  if (rec.book.author?.name) metaParts.push(rec.book.author.name);
                  if (rec.book.language) metaParts.push(rec.book.language.toUpperCase());
                  if (rec.fileSizeBytes > 0) metaParts.push(formatOfflineBytes(rec.fileSizeBytes));
                  return (
                    <article
                      key={`off-book-${rec.bookId}`}
                      className="offline-home-card"
                      data-testid={`offline-home-book-${rec.bookId}`}
                    >
                      <div>
                        <div className="offline-home-surah-title">{rec.book.title}</div>
                        <div className="offline-home-surah-sub">
                          {metaParts.join(' · ') || 'Saved PDF book'}
                        </div>
                      </div>

                      <div className="offline-home-actions">
                        <button
                          type="button"
                          className="offline-home-btn-primary"
                          onClick={() => onNavigate(`/book/${encodeURIComponent(rec.bookId)}`)}
                        >
                          <BookOpen size={14} aria-hidden="true" />
                          <span>Read book</span>
                        </button>

                        <button
                          type="button"
                          className="offline-home-btn-remove"
                          aria-label={`Remove ${rec.book.title} from offline library`}
                          title="Remove download"
                          onClick={() => void onDeleteBook(rec.bookId)}
                        >
                          <Trash2 size={15} aria-hidden="true" />
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          ) : null}
        </>
      )}
    </section>
  );
};

export default OfflineHomeView;
