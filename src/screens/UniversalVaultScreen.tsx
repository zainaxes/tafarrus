/**
 * Taffarus Universal Vault — Unified Saved Library Screen (`/saved` & `/library`)
 *
 * Calm, reverent, local-first monochrome library uniting Audio/Tracks, Clips,
 * Tadabbur (Quran, Hadith, Fiqh, Duas, Baby Names), Books, Posters, and Mixed Collections.
 *
 * Backup UX contract:
 *  - Subtle 1-line device/sync caption underneath title (for guests >= 5 items:
 *    `Stored on this device · Sign in or Back up` using muted #348888 inline text links).
 *  - Quiet monochrome `Backup` button in the header (1 click away, never distracting).
 *  - ZERO loud banners, ZERO nagging popups, ZERO double search bars, ZERO emoji icons.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import {
  Archive,
  BookOpen,
  Bookmark,
  Cloud,
  Film,
  FolderOpen,
  FolderPlus,
  Heart,
  Image as ImageIcon,
  MoreVertical,
  Music,
  Play,
  Plus,
  Search,
  Trash2,
  X,
  ArrowLeft,
} from 'lucide-react';
import { useLawaih } from '../context/LawaihContext';
import { useVaultLibrary } from '../features/vault/useVault';
import { formatBytesCompact, offlineShield } from '../features/offline/OfflineShield';
import { VaultBackupModal } from '../features/vault/VaultBackupModal';
import { AddToCollectionModal } from '../features/vault/AddToCollectionModal';
import {
  BOOK_ENTITY_TYPES,
  TADABBUR_ENTITY_TYPES,
  makeVaultItemKey,
} from '../features/vault/vaultSanitize';
import type {
  VaultAudioSubFilter,
  VaultCollection,
  VaultEntityType,
  VaultItem,
  VaultTab,
  VaultTadabburSubFilter,
} from '../features/vault/types';
import type { Track } from '../types/catalog';
import '../features/vault/universalVault.css';

interface UniversalVaultScreenProps {
  initialTab?: VaultTab;
  initialAudioSub?: VaultAudioSubFilter;
  isSignedIn?: boolean;
  onRequireSignIn?: () => void;
  onNavigate: (path: string) => void;
  onOpenMenu?: (track: Track, coords?: { x: number; y: number }) => void;
}

const TABS: Array<{ key: VaultTab; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'collections', label: 'Collections' },
  { key: 'tadabbur', label: 'Tadabbur' },
  { key: 'audio', label: 'Audio' },
  { key: 'clips', label: 'Clips' },
  { key: 'books', label: 'Books' },
  { key: 'posters', label: 'Posters' },
];

const TADABBUR_SUBS: Array<{ key: VaultTadabburSubFilter; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'ayah', label: 'Quran' },
  { key: 'hadith', label: 'Hadith' },
  { key: 'fiqh', label: 'Fiqh' },
  { key: 'dua', label: 'Duas' },
  { key: 'baby_name', label: 'Names' },
];

const AUDIO_SUBS: Array<{ key: VaultAudioSubFilter; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'liked', label: 'Liked' },
  { key: 'saved', label: 'Saved' },
  { key: 'offline', label: 'Offline' },
];

function isUrduText(str?: string): boolean {
  if (!str) return false;
  return /[\u0679\u0688\u0691\u06BA\u06BE\u06C1\u06CC\u06D2\u06AF\u067E\u0686\u0698]/.test(str);
}

function entityTypeLabel(t: VaultEntityType): string {
  switch (t) {
    case 'ayah': return 'Quran';
    case 'hadith': return 'Hadith';
    case 'fiqh': return 'Fiqh';
    case 'dua': return 'Dua';
    case 'baby_name': return 'Name';
    case 'book':
    case 'book_page': return 'Book';
    case 'clip': return 'Clip';
    case 'poster': return 'Poster';
    case 'track':
    default: return 'Audio';
  }
}

function formatBytesMB(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 MB';
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1) return `${gb.toFixed(2)} GB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function renderEntityGlyph(entityType: VaultEntityType, size = 18) {
  switch (entityType) {
    case 'track': return <Music size={size} />;
    case 'clip': return <Film size={size} />;
    case 'poster': return <ImageIcon size={size} />;
    case 'book':
    case 'book_page':
    case 'ayah':
    case 'hadith':
    case 'fiqh':
    case 'dua':
      return <BookOpen size={size} />;
    default:
      return <Bookmark size={size} />;
  }
}

export const UniversalVaultScreen: React.FC<UniversalVaultScreenProps> = ({
  initialTab = 'all',
  initialAudioSub = 'all',
  isSignedIn = false,
  onRequireSignIn,
  onNavigate,
}) => {
  const {
    catalog,
    downloads,
    offlineBooks,
    deleteDownload,
    deleteBookDownload,
    playTrack,
    showToast,
  } = useLawaih();

  const [tab, setTab] = useState<VaultTab>(initialTab);
  const [tadabburSub, setTadabburSub] = useState<VaultTadabburSubFilter>('all');
  const [audioSub, setAudioSub] = useState<VaultAudioSubFilter>(initialAudioSub);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [backupOpen, setBackupOpen] = useState(false);
  const [newColOpen, setNewColOpen] = useState(false);
  const [newColName, setNewColName] = useState('');
  const [newColDesc, setNewColDesc] = useState('');
  const [activeCollectionId, setActiveCollectionId] = useState<string | null>(null);
  const [openMenuKey, setOpenMenuKey] = useState<string | null>(null);
  const [addTarget, setAddTarget] = useState<VaultItem | null>(null);
  const [visibleLimit, setVisibleLimit] = useState(60);
  const [shieldSnap, setShieldSnap] = useState(() => offlineShield.getSnapshot());

  useEffect(() => {
    return offlineShield.subscribe((snap) => setShieldSnap(snap));
  }, []);

  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    setAudioSub(initialAudioSub);
  }, [initialAudioSub]);

  useEffect(() => {
    setVisibleLimit(60);
  }, [tab, tadabburSub, audioSub, query, activeCollectionId]);

  useEffect(() => {
    if (searchOpen) {
      requestAnimationFrame(() => searchInputRef.current?.focus());
    }
  }, [searchOpen]);

  const {
    items,
    filteredItems,
    collections,
    collectionMembers,
    summary,
    meta,
    removeVaultItem,
    createCollection,
    deleteCollection,
    removeItemFromCollection,
    getCollectionMembers,
  } = useVaultLibrary({
    tab,
    tadabburSub,
    audioSub,
    query,
    collectionId: activeCollectionId,
  });

  const tracksById = useMemo(() => {
    const map = new Map<string, Track>();
    for (const t of catalog?.tracks || []) map.set(t.id, t);
    for (const d of downloads) if (d?.track) map.set(d.trackId, d.track);
    return map;
  }, [catalog?.tracks, downloads]);

  const activeCollection: VaultCollection | null = useMemo(
    () => (activeCollectionId ? collections.find((c) => c.id === activeCollectionId) || null : null),
    [collections, activeCollectionId]
  );

  // Deduplicate tracks in Audio tab when both liked & saved exist under `All`
  const audioItems = useMemo(() => {
    const source = activeCollectionId ? collectionMembers || [] : filteredItems;
    const onlyTracks = source.filter((i) => i.entity_type === 'track');
    if (tab !== 'audio' || audioSub === 'all') {
      const seen = new Set<string>();
      return onlyTracks.filter((i) => {
        if (seen.has(i.entity_id)) return false;
        seen.add(i.entity_id);
        return true;
      });
    }
    return onlyTracks;
  }, [activeCollectionId, collectionMembers, filteredItems, tab, audioSub]);

  const clipItems = useMemo(
    () => (activeCollectionId ? collectionMembers || [] : filteredItems).filter((i) => i.entity_type === 'clip'),
    [activeCollectionId, collectionMembers, filteredItems]
  );

  const tadabburItems = useMemo(
    () =>
      (activeCollectionId ? collectionMembers || [] : filteredItems).filter((i) =>
        TADABBUR_ENTITY_TYPES.has(i.entity_type)
      ),
    [activeCollectionId, collectionMembers, filteredItems]
  );

  const bookItems = useMemo(
    () =>
      (activeCollectionId ? collectionMembers || [] : filteredItems).filter((i) =>
        BOOK_ENTITY_TYPES.has(i.entity_type)
      ),
    [activeCollectionId, collectionMembers, filteredItems]
  );

  const posterItems = useMemo(
    () => (activeCollectionId ? collectionMembers || [] : filteredItems).filter((i) => i.entity_type === 'poster'),
    [activeCollectionId, collectionMembers, filteredItems]
  );

  const filteredOfflineDownloads = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return downloads;
    return downloads.filter((d) =>
      `${d.track.title} ${d.track.reciter?.name || ''}`.toLowerCase().includes(q)
    );
  }, [downloads, query]);

  const filteredOfflineBooks = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return offlineBooks;
    return offlineBooks.filter((b) =>
      `${b.book.title} ${b.book.author?.name || ''}`.toLowerCase().includes(q)
    );
  }, [offlineBooks, query]);

  const filteredShieldItems = useMemo(() => {
    const list = Object.values(shieldSnap.items);
    const q = query.trim().toLowerCase();
    if (!q) return list;
    return list.filter((it) => `${it.title} ${it.kind}`.toLowerCase().includes(q));
  }, [shieldSnap.items, query]);

  const handleOpenItem = (item: VaultItem) => {
    if (item.entity_type === 'track') {
      const found = tracksById.get(item.entity_id);
      if (found) {
        void playTrack(found, undefined, (item.snapshot.resume_sec || 0) * 1000);
        return;
      }
    }
    onNavigate(item.snapshot.deep_link || '/saved');
  };

  const handleCreateCollectionSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newColName.trim();
    if (!cleanName) return;
    const created = createCollection(cleanName, newColDesc.trim() || undefined);
    setNewColName('');
    setNewColDesc('');
    setNewColOpen(false);
    showToast(`Created "${created.name}"`);
    setTab('collections');
    setActiveCollectionId(created.id);
  };

  const tabCount = (key: VaultTab): number => {
    switch (key) {
      case 'all': return summary.total_items;
      case 'collections': return summary.collections;
      case 'tadabbur': return summary.tadabbur;
      case 'audio': return summary.tracks;
      case 'clips': return summary.clips;
      case 'books': return summary.books;
      case 'posters': return summary.posters;
    }
  };

  // Native mobile (non-web) clean monochrome fallback
  if (Platform.OS !== 'web') {
    return (
      <ScrollView style={{ flex: 1, backgroundColor: '#0A0B0C' }} contentContainerStyle={{ padding: 16, gap: 12 }}>
        <Text style={{ color: '#E5E5E7', fontSize: 24, fontWeight: '600' }}>Saved Library</Text>
        <Text style={{ color: '#8E9696', fontSize: 12 }}>
          {isSignedIn ? 'Synced to your account' : 'Stored on this device'}
        </Text>
        {items.length === 0 ? (
          <View style={{ padding: 24, borderRadius: 10, borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)', backgroundColor: '#141416' }}>
            <Text style={{ color: '#8E9696', textAlign: 'center' }}>Nothing saved here yet</Text>
          </View>
        ) : (
          items.slice(0, visibleLimit).map((item) => (
            <TouchableOpacity
              key={makeVaultItemKey(item.entity_type, item.entity_id, item.relation)}
              onPress={() => handleOpenItem(item)}
              style={{
                padding: 12,
                borderRadius: 10,
                backgroundColor: '#141416',
                borderWidth: 1,
                borderColor: 'rgba(255,255,255,0.08)',
              }}
            >
              <Text style={{ color: '#E5E5E7', fontSize: 14, fontWeight: '600' }}>{item.snapshot.title}</Text>
              {item.snapshot.subtitle ? (
                <Text style={{ color: '#8E9696', fontSize: 12, marginTop: 2 }}>{item.snapshot.subtitle}</Text>
              ) : null}
            </TouchableOpacity>
          ))
        )}
      </ScrollView>
    );
  }

  const renderTrackRows = (rows: VaultItem[], isInsideCol = false) => {
    const sliced = rows.slice(0, visibleLimit);
    return (
      <div className="tvault-track-list">
        {sliced.map((item) => {
          const track = tracksById.get(item.entity_id);
          const itemKey = makeVaultItemKey(item.entity_type, item.entity_id, item.relation);
          const menuOpen = openMenuKey === itemKey;
          const thumb = item.snapshot.thumbnail_url || track?.cover_url || track?.reciter?.avatar_url;
          const title = item.snapshot.title || track?.title || item.entity_id;
          const subtitle = item.snapshot.subtitle || track?.reciter?.name || 'Audio';
          return (
            <div
              key={itemKey}
              className="tvault-track-row"
              onClick={() => handleOpenItem(item)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  handleOpenItem(item);
                }
              }}
            >
              <div
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 6,
                  backgroundColor: 'var(--tv-elevated)',
                  border: '1px solid var(--tv-border)',
                  overflow: 'hidden',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                  color: 'var(--tv-ink-muted)',
                }}
              >
                {thumb ? (
                  <img src={thumb} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} loading="lazy" />
                ) : (
                  <Music size={18} />
                )}
              </div>

              <div style={{ flex: 1, minWidth: 0 }}>
                <div
                  dir="auto"
                  style={{
                    fontSize: 13.5,
                    fontWeight: 500,
                    color: 'var(--tv-ink)',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {title}
                </div>
                <div
                  dir="auto"
                  style={{
                    fontSize: 12,
                    color: 'var(--tv-ink-muted)',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                    marginTop: 2,
                  }}
                >
                  {subtitle}
                  {item.relation === 'like' ? ' · Liked' : ''}
                </div>
              </div>

              <button
                type="button"
                className="tvault-icon-btn"
                aria-label={`Play ${title}`}
                onClick={(e) => {
                  e.stopPropagation();
                  handleOpenItem(item);
                }}
                style={{ width: 32, height: 32 }}
              >
                <Play size={14} fill="currentColor" />
              </button>

              <div style={{ position: 'relative' }}>
                <button
                  type="button"
                  className="tvault-icon-btn"
                  aria-label="Item actions"
                  onClick={(e) => {
                    e.stopPropagation();
                    setOpenMenuKey(menuOpen ? null : itemKey);
                  }}
                  style={{ width: 32, height: 32 }}
                >
                  <MoreVertical size={14} />
                </button>
                {menuOpen ? (
                  <>
                    <div
                      onClick={(e) => {
                        e.stopPropagation();
                        setOpenMenuKey(null);
                      }}
                      style={{ position: 'fixed', inset: 0, zIndex: 55 }}
                    />
                    <div className="tvault-menu" role="menu" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        className="tvault-menu-btn"
                        role="menuitem"
                        onClick={() => {
                          setOpenMenuKey(null);
                          setAddTarget(item);
                        }}
                      >
                        <FolderPlus size={14} />
                        <span>Add to collection</span>
                      </button>
                      {isInsideCol && activeCollectionId ? (
                        <button
                          type="button"
                          className="tvault-menu-btn"
                          role="menuitem"
                          onClick={() => {
                            setOpenMenuKey(null);
                            removeItemFromCollection(activeCollectionId, item.entity_type, item.entity_id);
                            showToast('Removed from collection');
                          }}
                        >
                          <Trash2 size={14} />
                          <span>Remove from folder</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="tvault-menu-btn"
                          role="menuitem"
                          onClick={() => {
                            setOpenMenuKey(null);
                            removeVaultItem(item.entity_type, item.entity_id, item.relation);
                            showToast('Removed from saved library');
                          }}
                        >
                          <Trash2 size={14} />
                          <span>Remove</span>
                        </button>
                      )}
                    </div>
                  </>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  const renderClipsGrid = (rows: VaultItem[]) => (
    <div className="tvault-clips-grid">
      {rows.slice(0, visibleLimit).map((item) => {
        const key = makeVaultItemKey(item.entity_type, item.entity_id, item.relation);
        return (
          <button
            key={key}
            type="button"
            className="tvault-clip-card"
            onClick={() => handleOpenItem(item)}
          >
            {item.snapshot.thumbnail_url ? (
              <img src={item.snapshot.thumbnail_url} alt="" loading="lazy" />
            ) : (
              <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--tv-ink-muted)' }}>
                <Film size={24} />
              </div>
            )}
            <div className="tvault-clip-scrim">
              {item.snapshot.part_number ? (
                <span style={{ fontSize: 10.5, color: 'rgba(229,229,231,0.78)', fontVariantNumeric: 'tabular-nums' }}>
                  Part {item.snapshot.part_number}
                </span>
              ) : null}
              <div
                dir="auto"
                style={{
                  fontSize: 12,
                  fontWeight: 500,
                  color: '#E5E5E7',
                  display: '-webkit-box',
                  WebkitLineClamp: 2,
                  WebkitBoxOrient: 'vertical',
                  overflow: 'hidden',
                  lineHeight: 1.35,
                }}
              >
                {item.snapshot.title}
              </div>
            </div>
          </button>
        );
      })}
    </div>
  );

  const renderTadabburGrid = (rows: VaultItem[], isInsideCol = false) => (
    <div className="tvault-tadabbur-grid">
      {rows.slice(0, visibleLimit).map((item) => {
        const key = makeVaultItemKey(item.entity_type, item.entity_id, item.relation);
        const excerpt = item.snapshot.excerpt || '';
        const ur = isUrduText(excerpt) || item.entity_type === 'fiqh';
        return (
          <article
            key={key}
            className="tvault-editorial-card"
            onClick={() => handleOpenItem(item)}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                handleOpenItem(item);
              }
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <span className="tvault-ref-badge">
                {entityTypeLabel(item.entity_type)}
                {item.snapshot.page_number ? ` · p. ${item.snapshot.page_number}` : ''}
              </span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                <button
                  type="button"
                  className="tvault-icon-btn"
                  style={{ width: 26, height: 26, border: 'none', background: 'transparent' }}
                  aria-label="Add to collection"
                  onClick={(e) => {
                    e.stopPropagation();
                    setAddTarget(item);
                  }}
                >
                  <FolderPlus size={13} />
                </button>
                <button
                  type="button"
                  className="tvault-icon-btn"
                  style={{ width: 26, height: 26, border: 'none', background: 'transparent' }}
                  aria-label="Remove item"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (isInsideCol && activeCollectionId) {
                      removeItemFromCollection(activeCollectionId, item.entity_type, item.entity_id);
                    } else {
                      removeVaultItem(item.entity_type, item.entity_id, item.relation);
                    }
                    showToast('Removed');
                  }}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </div>

            {excerpt ? (
              <p dir="auto" className={`tvault-excerpt-rtl${ur ? ' tvault-excerpt-ur' : ''}`}>
                {excerpt}
              </p>
            ) : null}

            <div style={{ display: 'flex', flexDirection: 'column', gap: 2, marginTop: 'auto' }}>
              <div dir="auto" style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--tv-ink)' }}>
                {item.snapshot.title}
              </div>
              {item.snapshot.subtitle ? (
                <div
                  dir="auto"
                  style={{
                    fontSize: 12,
                    color: 'var(--tv-ink-muted)',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {item.snapshot.subtitle}
                </div>
              ) : null}
            </div>
          </article>
        );
      })}
    </div>
  );

  const renderBooksGrid = (rows: VaultItem[]) => (
    <div className="tvault-books-grid">
      {rows.slice(0, visibleLimit).map((item) => {
        const key = makeVaultItemKey(item.entity_type, item.entity_id, item.relation);
        return (
          <div
            key={key}
            className="tvault-book-card"
            role="button"
            tabIndex={0}
            onClick={() => handleOpenItem(item)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                handleOpenItem(item);
              }
            }}
          >
            <div
              style={{
                position: 'relative',
                aspectRatio: '3 / 4',
                borderRadius: 6,
                backgroundColor: 'var(--tv-elevated)',
                border: '1px solid var(--tv-border)',
                overflow: 'hidden',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--tv-ink-muted)',
              }}
            >
              {item.snapshot.thumbnail_url ? (
                <img src={item.snapshot.thumbnail_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} loading="lazy" />
              ) : (
                <BookOpen size={28} />
              )}
              {item.snapshot.page_number ? (
                <span
                  className="tvault-ref-badge"
                  style={{ position: 'absolute', bottom: 6, right: 6, backgroundColor: 'rgba(10,11,12,0.88)', color: '#E5E5E7', borderColor: 'rgba(255,255,255,0.14)' }}
                >
                  Page {item.snapshot.page_number}
                </span>
              ) : null}
            </div>
            <div style={{ minWidth: 0 }}>
              <div
                dir="auto"
                style={{
                  fontSize: 13,
                  fontWeight: 600,
                  color: 'var(--tv-ink)',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {item.snapshot.title}
              </div>
              {item.snapshot.subtitle ? (
                <div style={{ fontSize: 11.5, color: 'var(--tv-ink-muted)', marginTop: 2 }}>
                  {item.snapshot.subtitle}
                </div>
              ) : null}
            </div>
          </div>
        );
      })}
    </div>
  );

  const renderPostersGrid = (rows: VaultItem[]) => (
    <div className="tvault-posters-grid">
      {rows.slice(0, visibleLimit).map((item) => {
        const key = makeVaultItemKey(item.entity_type, item.entity_id, item.relation);
        return (
          <div
            key={key}
            className="tvault-poster-card"
            role="button"
            tabIndex={0}
            onClick={() => handleOpenItem(item)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                handleOpenItem(item);
              }
            }}
          >
            {item.snapshot.thumbnail_url ? (
              <img src={item.snapshot.thumbnail_url} alt={item.snapshot.title} loading="lazy" />
            ) : (
              <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 6, color: 'var(--tv-ink-muted)', padding: 12, textAlign: 'center' }}>
                <ImageIcon size={24} />
                <span style={{ fontSize: 12 }}>{item.snapshot.title}</span>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );

  const renderCollectionsGrid = () => (
    <div className="tvault-collections-grid">
      {collections.map((col) => {
        const members = getCollectionMembers(col.id);
        const typeSet = new Set(members.map((m) => entityTypeLabel(m.entity_type)));
        const mixLabel =
          typeSet.size > 1
            ? 'Mixed'
            : typeSet.size === 1
            ? Array.from(typeSet)[0]
            : 'Empty';
        return (
          <div
            key={col.id}
            className="tvault-collection-card"
            role="button"
            tabIndex={0}
            onClick={() => setActiveCollectionId(col.id)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setActiveCollectionId(col.id);
              }
            }}
          >
            <div className="tvault-collage">
              {members.length === 0 ? (
                <div
                  style={{
                    gridColumn: '1 / -1',
                    gridRow: '1 / -1',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: 'var(--tv-ink-muted)',
                    opacity: 0.65,
                  }}
                >
                  <FolderOpen size={28} strokeWidth={1.5} />
                </div>
              ) : (
                [0, 1, 2, 3].map((slot) => {
                  const m = members[slot];
                  return (
                    <div key={slot} className="tvault-collage-cell">
                      {m ? (
                        m.snapshot.thumbnail_url ? (
                          <img src={m.snapshot.thumbnail_url} alt="" loading="lazy" />
                        ) : (
                          renderEntityGlyph(m.entity_type, 16)
                        )
                      ) : null}
                    </div>
                  );
                })
              )}
            </div>
            <div style={{ minWidth: 0 }}>
              <div
                dir="auto"
                style={{
                  fontSize: 13.5,
                  fontWeight: 600,
                  color: 'var(--tv-ink)',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {col.name}
              </div>
              <div style={{ fontSize: 12, color: 'var(--tv-ink-muted)', marginTop: 2, fontVariantNumeric: 'tabular-nums' }}>
                {members.length} {members.length === 1 ? 'item' : 'items'} · {mixLabel}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );

  const renderEmpty = (label = 'Nothing saved here yet') => (
    <div className="tvault-empty">
      <Bookmark size={20} />
      <span>{label}</span>
    </div>
  );

  const renderStatusCaption = () => {
    if (isSignedIn) {
      return (
        <span className="tvault-status-line" data-testid="vault-status-caption">
          <Cloud size={13} />
          <span>
            {meta.sync_status === 'syncing'
              ? 'Syncing…'
              : meta.sync_status === 'offline'
              ? 'Offline · Changes queued'
              : 'Synced to your account'}
          </span>
        </span>
      );
    }
    if (summary.total_items >= 5) {
      return (
        <span className="tvault-status-line" data-testid="vault-status-caption">
          <span>Stored on this device ·</span>
          {onRequireSignIn ? (
            <button type="button" className="tvault-inline-link" onClick={onRequireSignIn}>
              Sign in
            </button>
          ) : null}
          {onRequireSignIn ? <span>or</span> : null}
          <button type="button" className="tvault-inline-link" onClick={() => setBackupOpen(true)}>
            Back up
          </button>
        </span>
      );
    }
    return (
      <span className="tvault-status-line" data-testid="vault-status-caption">
        <span>Stored on this device</span>
      </span>
    );
  };

  const hasMoreToShow = filteredItems.length > visibleLimit;

  return (
    <div className="tvault-root tvault-scroll-area" data-testid="universal-vault-screen">
      <div className="tvault-inner">
        {/* Header */}
        <header className="tvault-header">
          <div className="tvault-title-col">
            <h1 className="tvault-title">Saved Library</h1>
            {renderStatusCaption()}
          </div>

          <div className="tvault-actions">
            {searchOpen ? (
              <div className="tvault-search-wrap">
                <Search size={14} color="var(--tv-ink-muted)" />
                <input
                  ref={searchInputRef}
                  type="search"
                  className="tvault-search-input"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search saved items…"
                  data-testid="vault-search-input"
                />
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => {
                    setQuery('');
                    setSearchOpen(false);
                  }}
                  style={{ background: 'none', border: 'none', color: 'var(--tv-ink-muted)', cursor: 'pointer', display: 'flex', padding: 2 }}
                >
                  <X size={13} />
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="tvault-icon-btn"
                aria-label="Search saved library"
                data-testid="vault-search-toggle"
                onClick={() => setSearchOpen(true)}
              >
                <Search size={15} />
              </button>
            )}

            <button
              type="button"
              className="tvault-btn"
              data-testid="vault-backup-btn"
              onClick={() => setBackupOpen(true)}
            >
              <Archive size={14} />
              <span>Backup</span>
            </button>

            <button
              type="button"
              className="tvault-btn"
              data-testid="vault-new-collection-btn"
              onClick={() => setNewColOpen(true)}
            >
              <Plus size={14} />
              <span>Collection</span>
            </button>
          </div>
        </header>

        {/* Active Collection Drill-in Header */}
        {activeCollection ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, borderBottom: '1px solid var(--tv-border)', paddingBottom: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                <button
                  type="button"
                  className="tvault-icon-btn"
                  aria-label="Back to collections"
                  onClick={() => setActiveCollectionId(null)}
                >
                  <ArrowLeft size={15} />
                </button>
                <div style={{ minWidth: 0 }}>
                  <h2 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>{activeCollection.name}</h2>
                  <div style={{ fontSize: 12, color: 'var(--tv-ink-muted)', fontVariantNumeric: 'tabular-nums' }}>
                    {(collectionMembers || []).length} {(collectionMembers || []).length === 1 ? 'item' : 'items'}
                    {activeCollection.description ? ` · ${activeCollection.description}` : ''}
                  </div>
                </div>
              </div>
              <button
                type="button"
                className="tvault-btn"
                onClick={() => {
                  deleteCollection(activeCollection.id);
                  setActiveCollectionId(null);
                  showToast('Collection deleted');
                }}
              >
                <Trash2 size={13} />
                <span>Delete</span>
              </button>
            </div>

            {!collectionMembers || collectionMembers.length === 0 ? (
              renderEmpty('No items in this collection yet')
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                {audioItems.length > 0 ? <section className="tvault-section"><h3 className="tvault-section-title">Audio</h3>{renderTrackRows(audioItems, true)}</section> : null}
                {tadabburItems.length > 0 ? <section className="tvault-section"><h3 className="tvault-section-title">Tadabbur</h3>{renderTadabburGrid(tadabburItems, true)}</section> : null}
                {clipItems.length > 0 ? <section className="tvault-section"><h3 className="tvault-section-title">Clips</h3>{renderClipsGrid(clipItems)}</section> : null}
                {bookItems.length > 0 ? <section className="tvault-section"><h3 className="tvault-section-title">Books</h3>{renderBooksGrid(bookItems)}</section> : null}
                {posterItems.length > 0 ? <section className="tvault-section"><h3 className="tvault-section-title">Posters</h3>{renderPostersGrid(posterItems)}</section> : null}
              </div>
            )}
          </div>
        ) : (
          <>
            {/* Underline Tabs */}
            <nav className="tvault-tabs" aria-label="Library sections">
              {TABS.map((t) => {
                const count = tabCount(t.key);
                return (
                  <button
                    key={t.key}
                    type="button"
                    className="tvault-tab"
                    data-active={tab === t.key ? 'true' : 'false'}
                    data-testid={`vault-tab-${t.key}`}
                    onClick={() => setTab(t.key)}
                  >
                    <span>{t.label}</span>
                    {count > 0 ? <span className="tvault-count">{count}</span> : null}
                  </button>
                );
              })}
            </nav>

            {/* Sub-filter Pills */}
            {tab === 'tadabbur' ? (
              <div className="tvault-pills">
                {TADABBUR_SUBS.map((sub) => (
                  <button
                    key={sub.key}
                    type="button"
                    className="tvault-pill"
                    data-active={tadabburSub === sub.key ? 'true' : 'false'}
                    onClick={() => setTadabburSub(sub.key)}
                  >
                    {sub.label}
                  </button>
                ))}
              </div>
            ) : null}

            {tab === 'audio' ? (
              <div className="tvault-pills">
                {AUDIO_SUBS.map((sub) => (
                  <button
                    key={sub.key}
                    type="button"
                    className="tvault-pill"
                    data-active={audioSub === sub.key ? 'true' : 'false'}
                    onClick={() => setAudioSub(sub.key)}
                  >
                    {sub.label}
                    {sub.key === 'offline' ? ` (${downloads.length + offlineBooks.length + Object.keys(shieldSnap.items).length})` : ''}
                  </button>
                ))}
              </div>
            ) : null}

            {/* Active Tab Content */}
            {tab === 'collections' ? (
              collections.length === 0 ? renderEmpty('No collections yet') : renderCollectionsGrid()
            ) : tab === 'audio' && audioSub === 'offline' ? (
              filteredOfflineDownloads.length === 0 && filteredOfflineBooks.length === 0 && filteredShieldItems.length === 0 ? (
                renderEmpty('No offline downloads yet')
              ) : (
                <div className="tvault-track-list">
                  {filteredOfflineDownloads.map((dl) => (
                    <div
                      key={dl.trackId}
                      className="tvault-track-row"
                      onClick={() => void playTrack(dl.track, filteredOfflineDownloads.map((d) => d.track))}
                    >
                      <div style={{ width: 44, height: 44, borderRadius: 6, backgroundColor: 'var(--tv-elevated)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, color: 'var(--tv-ink-muted)' }}>
                        <Music size={18} />
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 13.5, fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{dl.track.title}</div>
                        <div style={{ fontSize: 12, color: 'var(--tv-ink-muted)', fontVariantNumeric: 'tabular-nums' }}>
                          {dl.track.reciter?.name || 'Audio'} · {formatBytesMB(dl.fileSizeBytes)}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="tvault-icon-btn"
                        aria-label="Remove offline track"
                        onClick={(e) => {
                          e.stopPropagation();
                          void deleteDownload(dl.trackId);
                          showToast('Removed offline track');
                        }}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                  {filteredOfflineBooks.map((b) => (
                    <div
                      key={b.bookId}
                      className="tvault-track-row"
                      onClick={() => onNavigate(`/book/${encodeURIComponent(b.bookId)}`)}
                    >
                      <div style={{ width: 44, height: 44, borderRadius: 6, backgroundColor: 'var(--tv-elevated)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, color: 'var(--tv-ink-muted)' }}>
                        <BookOpen size={18} />
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 13.5, fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{b.book.title}</div>
                        <div style={{ fontSize: 12, color: 'var(--tv-ink-muted)', fontVariantNumeric: 'tabular-nums' }}>
                          Book · {formatBytesMB(b.fileSizeBytes)}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="tvault-icon-btn"
                        aria-label="Remove offline book"
                        onClick={(e) => {
                          e.stopPropagation();
                          void deleteBookDownload(b.bookId);
                          showToast('Removed offline book');
                        }}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                  {filteredShieldItems.map((it) => (
                    <div
                      key={it.id}
                      className="tvault-track-row"
                      onClick={() => {
                        if (it.kind === 'surah') {
                          const sNum = it.id.split(':')[1] || '18';
                          onNavigate(`/tadabbur/quran/${encodeURIComponent(sNum)}`);
                        } else if (it.kind === 'azkar') {
                          onNavigate('/tadabbur/ibadah');
                        } else if (it.kind === 'book') {
                          const bId = it.id.split(':')[1] || '';
                          onNavigate(bId ? `/book/${encodeURIComponent(bId)}` : '/books');
                        }
                      }}
                    >
                      <div style={{ width: 44, height: 44, borderRadius: 6, backgroundColor: 'var(--tv-elevated)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, color: '#348888' }}>
                        <BookOpen size={18} />
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 13.5, fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{it.title}</div>
                        <div style={{ fontSize: 12, color: 'var(--tv-ink-muted)', fontVariantNumeric: 'tabular-nums' }}>
                          Saved offline · {formatBytesCompact(it.bytes)}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="tvault-icon-btn"
                        aria-label="Remove cached item"
                        onClick={(e) => {
                          e.stopPropagation();
                          void offlineShield.removeAsset(it.id);
                          showToast('Removed offline copy');
                        }}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              )
            ) : tab === 'audio' ? (
              audioItems.length === 0 ? renderEmpty() : renderTrackRows(audioItems)
            ) : tab === 'clips' ? (
              clipItems.length === 0 ? renderEmpty() : renderClipsGrid(clipItems)
            ) : tab === 'tadabbur' ? (
              tadabburItems.length === 0 ? renderEmpty() : renderTadabburGrid(tadabburItems)
            ) : tab === 'books' ? (
              bookItems.length === 0 ? renderEmpty() : renderBooksGrid(bookItems)
            ) : tab === 'posters' ? (
              posterItems.length === 0 ? renderEmpty() : renderPostersGrid(posterItems)
            ) : filteredItems.length === 0 && collections.length === 0 ? (
              renderEmpty(query.trim() ? 'No matching saved items' : 'Nothing saved here yet')
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
                {collections.length > 0 && !query.trim() ? (
                  <section className="tvault-section">
                    <div className="tvault-section-header">
                      <h2 className="tvault-section-title">
                        <FolderOpen size={15} color="var(--tv-ink-muted)" />
                        <span>Collections</span>
                        <span className="tvault-count">{collections.length}</span>
                      </h2>
                    </div>
                    {renderCollectionsGrid()}
                  </section>
                ) : null}

                {tadabburItems.length > 0 ? (
                  <section className="tvault-section">
                    <div className="tvault-section-header">
                      <h2 className="tvault-section-title">
                        <BookOpen size={15} color="var(--tv-ink-muted)" />
                        <span>Tadabbur</span>
                        <span className="tvault-count">{tadabburItems.length}</span>
                      </h2>
                    </div>
                    {renderTadabburGrid(tadabburItems)}
                  </section>
                ) : null}

                {audioItems.length > 0 ? (
                  <section className="tvault-section">
                    <div className="tvault-section-header">
                      <h2 className="tvault-section-title">
                        <Heart size={15} color="var(--tv-ink-muted)" />
                        <span>Audio</span>
                        <span className="tvault-count">{audioItems.length}</span>
                      </h2>
                    </div>
                    {renderTrackRows(audioItems)}
                  </section>
                ) : null}

                {clipItems.length > 0 ? (
                  <section className="tvault-section">
                    <div className="tvault-section-header">
                      <h2 className="tvault-section-title">
                        <Film size={15} color="var(--tv-ink-muted)" />
                        <span>Clips</span>
                        <span className="tvault-count">{clipItems.length}</span>
                      </h2>
                    </div>
                    {renderClipsGrid(clipItems)}
                  </section>
                ) : null}

                {bookItems.length > 0 ? (
                  <section className="tvault-section">
                    <div className="tvault-section-header">
                      <h2 className="tvault-section-title">
                        <BookOpen size={15} color="var(--tv-ink-muted)" />
                        <span>Books</span>
                        <span className="tvault-count">{bookItems.length}</span>
                      </h2>
                    </div>
                    {renderBooksGrid(bookItems)}
                  </section>
                ) : null}

                {posterItems.length > 0 ? (
                  <section className="tvault-section">
                    <div className="tvault-section-header">
                      <h2 className="tvault-section-title">
                        <ImageIcon size={15} color="var(--tv-ink-muted)" />
                        <span>Posters</span>
                        <span className="tvault-count">{posterItems.length}</span>
                      </h2>
                    </div>
                    {renderPostersGrid(posterItems)}
                  </section>
                ) : null}
              </div>
            )}

            {hasMoreToShow && tab !== 'collections' ? (
              <div style={{ display: 'flex', justifyContent: 'center', paddingTop: 8 }}>
                <button
                  type="button"
                  className="tvault-btn"
                  onClick={() => setVisibleLimit((v) => v + 60)}
                >
                  Load more ({filteredItems.length - visibleLimit})
                </button>
              </div>
            ) : null}
          </>
        )}
      </div>

      {/* New Collection Modal */}
      {newColOpen ? (
        <div
          className="tvault-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="New collection"
          onClick={() => setNewColOpen(false)}
        >
          <form
            className="tvault-modal-card"
            style={{ maxWidth: 380 }}
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleCreateCollectionSubmit}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>New collection</h2>
              <button type="button" className="tvault-icon-btn" aria-label="Close" onClick={() => setNewColOpen(false)}>
                <X size={15} />
              </button>
            </div>
            <input
              type="text"
              className="tvault-search-input"
              maxLength={60}
              value={newColName}
              onChange={(e) => setNewColName(e.target.value)}
              placeholder="e.g. Jummah, Ramadan, Parents"
              autoFocus
              style={{
                height: 36,
                padding: '0 12px',
                borderRadius: 8,
                border: '1px solid var(--tv-border)',
                backgroundColor: 'var(--tv-bg)',
              }}
            />
            <input
              type="text"
              className="tvault-search-input"
              maxLength={120}
              value={newColDesc}
              onChange={(e) => setNewColDesc(e.target.value)}
              placeholder="Optional note…"
              style={{
                height: 36,
                padding: '0 12px',
                borderRadius: 8,
                border: '1px solid var(--tv-border)',
                backgroundColor: 'var(--tv-bg)',
              }}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="tvault-btn" onClick={() => setNewColOpen(false)}>
                Cancel
              </button>
              <button type="submit" className="tvault-btn tvault-btn-primary" disabled={!newColName.trim()}>
                Create
              </button>
            </div>
          </form>
        </div>
      ) : null}

      <VaultBackupModal
        visible={backupOpen}
        onClose={() => setBackupOpen(false)}
        onToast={(msg) => showToast(msg)}
      />

      {addTarget ? (
        <AddToCollectionModal
          visible={Boolean(addTarget)}
          entityType={addTarget.entity_type}
          entityId={addTarget.entity_id}
          title={addTarget.snapshot.title}
          onClose={() => setAddTarget(null)}
          onToast={(msg) => showToast(msg)}
        />
      ) : null}
    </div>
  );
};
