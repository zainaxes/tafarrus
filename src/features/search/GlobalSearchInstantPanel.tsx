/**
 * Forgiving Instant Global Search Panel (`GlobalSearchInstantPanel.tsx`)
 *
 * - Instant < 5ms offline pre-results (114 Surahs, Famous Ayahs/Duas, Hadith, Saved Vault)
 * - Seamlessly merges live YugabyteDB `pg_trgm` results from `GET /api/search` (180ms debounce + AbortController)
 * - Instant Top-Hit Direct-Action Card with Arabic title + Read (#348888) & Listen buttons
 * - On-device Recent Searches (max 8, individual × remove + Clear all)
 * - Monochrome underline tabs: All | Quran | Hadith | Audio | Clips | Books | Creators | Posters
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, Clock, Headphones, Search, X } from 'lucide-react';
import { useVaultSnapshot } from '../vault/useVault';
import {
  searchLocalInstant,
  type CanonicalTopHit,
  type LocalInstantSearchResult,
} from './romanUrduAliases';
import './globalSearch.css';

const RECENT_SEARCHES_LS_KEY = 'taffarus_recent_searches_v1';
const MAX_RECENT_SEARCHES = 8;

export type SearchScopeTab =
  | 'all'
  | 'quran'
  | 'hadith'
  | 'audio'
  | 'clips'
  | 'books'
  | 'creators'
  | 'posters';

const SCOPE_TABS: ReadonlyArray<{ key: SearchScopeTab; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'quran', label: 'Quran' },
  { key: 'hadith', label: 'Hadith' },
  { key: 'audio', label: 'Audio' },
  { key: 'clips', label: 'Clips' },
  { key: 'books', label: 'Books' },
  { key: 'creators', label: 'Creators' },
  { key: 'posters', label: 'Posters' },
];

export function readRecentSearches(): string[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(RECENT_SEARCHES_LS_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.filter((x) => typeof x === 'string' && x.trim()).slice(0, MAX_RECENT_SEARCHES) : [];
  } catch (err) {
    console.warn('[search] could not read recent searches', err);
    return [];
  }
}

export function pushRecentSearch(term: string): string[] {
  const clean = String(term || '').trim();
  if (clean.length < 2) return readRecentSearches();
  const next = [clean, ...readRecentSearches().filter((s) => s.toLowerCase() !== clean.toLowerCase())].slice(0, MAX_RECENT_SEARCHES);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(RECENT_SEARCHES_LS_KEY, JSON.stringify(next));
    }
  } catch {
    // ignore quota errors
  }
  return next;
}

interface RemoteSearchRow {
  entity_type: string;
  entity_id: string;
  title: string;
  subtitle?: string | null;
  deep_link: string;
  thumbnail_url?: string | null;
}

interface GlobalSearchInstantPanelProps {
  query: string;
  contentLanguage?: string;
  onSelectQuery: (q: string) => void;
  onNavigate: (path: string) => void;
  onListenTopHit?: (listenQuery: string) => void;
}

export const GlobalSearchInstantPanel: React.FC<GlobalSearchInstantPanelProps> = ({
  query,
  contentLanguage = 'en',
  onSelectQuery,
  onNavigate,
  onListenTopHit,
}) => {
  const vault = useVaultSnapshot();
  const [activeTab, setActiveTab] = useState<SearchScopeTab>('all');
  const [recent, setRecent] = useState<string[]>(() => readRecentSearches());
  const [remoteRows, setRemoteRows] = useState<Record<string, RemoteSearchRow[]>>({});
  const [remoteTopHit, setRemoteTopHit] = useState<CanonicalTopHit | null>(null);
  const [loadingRemote, setLoadingRemote] = useState(false);
  const [queryMs, setQueryMs] = useState<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Instant < 5ms local offline pre-results
  const local = useMemo(
    () => searchLocalInstant(query, vault.items),
    [query, vault.items]
  );

  // Persist trimmed recent search after user pauses briefly
  useEffect(() => {
    const clean = query.trim();
    if (clean.length < 3) return;
    const t = setTimeout(() => {
      setRecent(pushRecentSearch(clean));
    }, 1200);
    return () => clearTimeout(t);
  }, [query]);

  // Live YugabyteDB pg_trgm search (180ms debounce + AbortController)
  useEffect(() => {
    const clean = query.trim();
    if (!clean) {
      setRemoteRows({});
      setRemoteTopHit(null);
      setQueryMs(null);
      setLoadingRemote(false);
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setRemoteRows({});
      setLoadingRemote(false);
      return;
    }

    const timer = setTimeout(() => {
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      setLoadingRemote(true);

      const url = `/api/search?q=${encodeURIComponent(clean)}&type=${encodeURIComponent(activeTab)}&lang=${encodeURIComponent(contentLanguage)}&limit=25`;
      fetch(url, { signal: ctrl.signal })
        .then(async (resp) => {
          if (!resp.ok) return null;
          return resp.json();
        })
        .then((data: any) => {
          if (!data || ctrl.signal.aborted) return;
          setRemoteRows(data.results_by_type || {});
          setRemoteTopHit(data.top_hit || null);
          setQueryMs(typeof data.query_ms === 'number' ? data.query_ms : null);
        })
        .catch(() => {
          // Offline / aborted: keep instant local results visible with zero error flash
        })
        .finally(() => {
          if (!ctrl.signal.aborted) setLoadingRemote(false);
        });
    }, 180);

    return () => {
      clearTimeout(timer);
      abortRef.current?.abort();
    };
  }, [query, activeTab, contentLanguage]);

  const removeRecentItem = (target: string) => {
    const next = recent.filter((s) => s !== target);
    setRecent(next);
    try {
      window.localStorage.setItem(RECENT_SEARCHES_LS_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const clearRecent = () => {
    setRecent([]);
    try {
      window.localStorage.removeItem(RECENT_SEARCHES_LS_KEY);
    } catch {
      // ignore
    }
  };

  const topHit = local.top_hit || remoteTopHit;

  const mergedRows = useMemo(() => {
    const out: Array<{ key: string; title: string; subtitle: string; badge: string; deepLink: string }> = [];
    const seen = new Set<string>();

    const pushLocal = (it: LocalInstantSearchResult) => {
      if (activeTab !== 'all' && activeTab !== it.entity_type && !(activeTab === 'quran' && (it.entity_type === 'dua' || it.entity_type === 'saved'))) {
        return;
      }
      const key = `${it.entity_type}:${it.deep_link}`;
      if (seen.has(key)) return;
      seen.add(key);
      out.push({
        key,
        title: it.title,
        subtitle: it.subtitle,
        badge: it.entity_type === 'saved' ? 'Saved' : it.entity_type.toUpperCase(),
        deepLink: it.deep_link,
      });
    };

    local.items.forEach(pushLocal);

    const bucketOrder =
      activeTab === 'all'
        ? ['hadith', 'audio', 'creators', 'books', 'clips', 'duas', 'fiqh', 'posters']
        : [activeTab];

    for (const bucket of bucketOrder) {
      const list = remoteRows[bucket] || [];
      for (const row of list) {
        const key = `${row.entity_type}:${row.deep_link}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({
          key,
          title: row.title,
          subtitle: row.subtitle || row.entity_type,
          badge: row.entity_type.toUpperCase(),
          deepLink: row.deep_link,
        });
      }
    }

    return out.slice(0, 24);
  }, [activeTab, local.items, remoteRows]);

  if (!query.trim()) {
    if (recent.length === 0) return null;
    return (
      <section className="tsearch-panel" aria-label="Recent searches" data-testid="recent-searches-panel">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span style={{ fontSize: 12, fontWeight: 600, color: '#8E9696' }}>Recent searches</span>
          <button
            type="button"
            onClick={clearRecent}
            style={{
              border: 'none',
              background: 'transparent',
              color: '#348888',
              fontSize: 12,
              fontWeight: 500,
              cursor: 'pointer',
            }}
          >
            Clear all
          </button>
        </div>
        <div className="tsearch-recent-row">
          {recent.map((term) => (
            <div key={term} className="tsearch-recent-chip">
              <Clock size={12} color="#8E9696" aria-hidden="true" />
              <button
                type="button"
                onClick={() => onSelectQuery(term)}
                style={{
                  border: 'none',
                  background: 'transparent',
                  color: 'inherit',
                  fontSize: 12.5,
                  cursor: 'pointer',
                  padding: 0,
                }}
              >
                {term}
              </button>
              <button
                type="button"
                aria-label={`Remove ${term}`}
                onClick={() => removeRecentItem(term)}
                style={{
                  border: 'none',
                  background: 'transparent',
                  color: '#8E9696',
                  cursor: 'pointer',
                  display: 'flex',
                  padding: 0,
                }}
              >
                <X size={12} />
              </button>
            </div>
          ))}
        </div>
      </section>
    );
  }

  return (
    <section className="tsearch-panel" data-testid="global-search-instant-panel" aria-label="Instant search results">
      {/* Instant Top-Hit Direct-Action Card */}
      {topHit ? (
        <div className="tsearch-top-hit" data-testid="search-top-hit-card">
          <div className="tsearch-top-hit-text">
            <div className="tsearch-top-hit-ar" lang="ar" dir="rtl">
              {topHit.title_ar}
            </div>
            <div className="tsearch-top-hit-en" dir="auto">
              {topHit.title_en}
            </div>
            <div className="tsearch-top-hit-sub">{topHit.subtitle}</div>
          </div>
          <div className="tsearch-top-hit-actions">
            <button
              type="button"
              className="tsearch-btn-read"
              data-testid="top-hit-read-btn"
              onClick={() => onNavigate(topHit.read_path)}
            >
              <BookOpen size={14} aria-hidden="true" />
              <span>Read</span>
            </button>
            <button
              type="button"
              className="tsearch-btn-listen"
              data-testid="top-hit-listen-btn"
              onClick={() => {
                if (onListenTopHit && topHit.listen_query) {
                  onListenTopHit(topHit.listen_query);
                } else {
                  onNavigate(topHit.read_path);
                }
              }}
            >
              <Headphones size={14} aria-hidden="true" />
              <span>Listen</span>
            </button>
          </div>
        </div>
      ) : null}

      {/* Filter Tabs (hidden horizontal scrollbar, 2px #348888 underline) */}
      <div className="tsearch-tabs" role="tablist" aria-label="Search result filters">
        {SCOPE_TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={activeTab === t.key}
            data-active={activeTab === t.key ? 'true' : 'false'}
            className="tsearch-tab"
            onClick={() => setActiveTab(t.key)}
          >
            {t.label}
          </button>
        ))}
        {queryMs !== null ? (
          <span
            style={{
              marginInlineStart: 'auto',
              fontSize: 11,
              color: '#8E9696',
              fontVariantNumeric: 'tabular-nums',
              whiteSpace: 'nowrap',
            }}
          >
            {queryMs} ms
          </span>
        ) : null}
      </div>

      {/* Merged Instant Offline + pg_trgm Results */}
      {mergedRows.length > 0 ? (
        <div className="tsearch-results-list">
          {mergedRows.map((row) => (
            <button
              key={row.key}
              type="button"
              className="tsearch-result-row"
              onClick={() => onNavigate(row.deepLink)}
            >
              <div style={{ minWidth: 0, flex: 1 }}>
                <div
                  dir="auto"
                  style={{
                    fontSize: 14,
                    fontWeight: 500,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {row.title}
                </div>
                <div
                  dir="auto"
                  style={{
                    fontSize: 12,
                    color: '#8E9696',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {row.subtitle}
                </div>
              </div>
              <span className="tsearch-meta-badge">{row.badge}</span>
            </button>
          ))}
        </div>
      ) : loadingRemote ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#8E9696', fontSize: 13 }}>
          <Search size={14} aria-hidden="true" />
          <span>Searching archive…</span>
        </div>
      ) : null}
    </section>
  );
};
