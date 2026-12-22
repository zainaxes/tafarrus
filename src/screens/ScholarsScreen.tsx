import React, { useEffect, useMemo, useState } from 'react';
import {
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ENCORE } from '../constants/encoreTheme';
import { BLUE_TICK_TEXT, BlueTick, GreenTick, SOCIAL_MONO } from '../components/OfficialProfileBadge';
import { useLawaih } from '../context/LawaihContext';
import { SmartArtwork } from '../components/SmartArtwork';
import {
  getCanonicalScholarAvatar,
  getScholarRoleLabel,
  isDirectoryScholar,
  resolveScholarRole,
  ScholarRole,
} from '../utils/catalogHygiene';
import { LAWAIH_TOKENS } from '../theme/tokens';
import { formatMinimalProfileName, ONE_LINE_STYLE } from '../utils/minimalDisplay';

interface ScholarsScreenProps {
  onNavigate: (path: string) => void;
}

type ScholarFilter = 'all' | 'scholars' | 'qaris' | 'naat_khwans';

const PAGE_SIZE = 48;

function normalizeSearchStr(val: string): string {
  return String(val || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\b(mishari|meshary)\b/g, 'mishary')
    .replace(/\b(alafasi|afasi|afasy)\b/g, 'alafasy')
    .replace(/\b(sudaes|assudais|alsudaes)\b/g, 'sudais')
    .replace(/\b(husary)\b/g, 'hussary')
    .replace(/\b(minshavi)\b/g, 'minshawi')
    .replace(/[^a-z0-9\u0600-\u06FF\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export const ScholarsScreen: React.FC<ScholarsScreenProps> = ({ onNavigate }) => {
  const { width } = useWindowDimensions();
  const isDesktop = width >= 768;
  const {
    catalog,
    isCatalogLoading,
    catalogError,
    isOnline,
    refreshCatalog,
    followedScholarIds,
  } = useLawaih();

  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<ScholarFilter>('all');
  const [visibleCount, setVisibleCount] = useState<number>(PAGE_SIZE);

  // Reset pagination whenever filter or search query changes
  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [query, filter]);

  const { trackCountByReciter, trackCategoriesByReciter, synthesizedFromTracks } = useMemo(() => {
    const counts = new Map<string, number>();
    const cats = new Map<string, string[]>();
    const existingIds = new Set((catalog?.reciters || []).map((r) => r.id));
    const extras = new Map<string, NonNullable<typeof catalog>['reciters'][number]>();

    for (const t of catalog?.tracks || []) {
      if (!t.reciter_id) continue;
      counts.set(t.reciter_id, (counts.get(t.reciter_id) || 0) + 1);
      const slug = (t.category_slug || t.category?.slug || '').toLowerCase();
      if (slug) {
        const list = cats.get(t.reciter_id);
        if (list) list.push(slug);
        else cats.set(t.reciter_id, [slug]);
      }
      if (
        !existingIds.has(t.reciter_id) &&
        !extras.has(t.reciter_id) &&
        t.reciter &&
        isDirectoryScholar(t.reciter)
      ) {
        extras.set(t.reciter_id, t.reciter);
      }
    }

    return {
      trackCountByReciter: counts,
      trackCategoriesByReciter: cats,
      synthesizedFromTracks: Array.from(extras.values()),
    };
  }, [catalog?.tracks, catalog?.reciters]);

  const directoryReciters = useMemo(() => {
    const base = [...(catalog?.reciters || []), ...synthesizedFromTracks];
    return base.filter((r) => isDirectoryScholar(r));
  }, [catalog?.reciters, synthesizedFromTracks]);

  const roleByReciterId = useMemo(() => {
    const map = new Map<string, ScholarRole>();
    for (const r of directoryReciters) {
      map.set(r.id, resolveScholarRole(r, trackCategoriesByReciter.get(r.id)));
    }
    return map;
  }, [directoryReciters, trackCategoriesByReciter]);

  const roleCounts = useMemo(() => {
    let scholarsCount = 0;
    let qarisCount = 0;
    let naatCount = 0;
    for (const r of directoryReciters) {
      const role = roleByReciterId.get(r.id) || 'scholar';
      if (role === 'qari') qarisCount += 1;
      else if (role === 'naat_khwan') naatCount += 1;
      else scholarsCount += 1;
    }
    return {
      all: directoryReciters.length,
      scholars: scholarsCount,
      qaris: qarisCount,
      naat_khwans: naatCount,
    };
  }, [directoryReciters, roleByReciterId]);

  const scholars = useMemo(() => {
    const q = normalizeSearchStr(query);
    const followedSet = new Set(followedScholarIds);

    const filtered = directoryReciters.filter((r) => {
      const role = roleByReciterId.get(r.id) || 'scholar';
      if (q) {
        const hay = normalizeSearchStr(
          `${r.name} ${r.slug.replace(/-/g, ' ')} ${r.bio || ''} ${getScholarRoleLabel(role)}`
        );
        if (!hay.includes(q)) return false;
      }
      if (filter === 'qaris') return role === 'qari';
      if (filter === 'naat_khwans') return role === 'naat_khwan';
      if (filter === 'scholars') {
        return role === 'scholar' || role === 'author' || role === 'institution';
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      const aFol = followedSet.has(a.id) ? 1 : 0;
      const bFol = followedSet.has(b.id) ? 1 : 0;
      if (aFol !== bFol) return bFol - aFol;
      const aPhoto = getCanonicalScholarAvatar(a) ? 1 : 0;
      const bPhoto = getCanonicalScholarAvatar(b) ? 1 : 0;
      if (aPhoto !== bPhoto) return bPhoto - aPhoto;
      const aCount = trackCountByReciter.get(a.id) || 0;
      const bCount = trackCountByReciter.get(b.id) || 0;
      if (aCount !== bCount) return bCount - aCount;
      return a.name.localeCompare(b.name);
    });
  }, [directoryReciters, query, filter, followedScholarIds, trackCountByReciter, roleByReciterId]);

  const paginatedScholars = useMemo(
    () => scholars.slice(0, visibleCount),
    [scholars, visibleCount]
  );
  const remainingCount = Math.max(0, scholars.length - paginatedScholars.length);

  const handleClearFilters = () => {
    setQuery('');
    setFilter('all');
  };
  const hasActiveFilters = filter !== 'all' || query.trim().length > 0;
  const hasDirectoryFailure = Boolean(catalogError) || (!isOnline && directoryReciters.length === 0);

  if (Platform.OS === 'web') {
    const avatarSize = isDesktop ? 132 : 104;
    return (
      <div
        style={{
          minHeight: '100%',
          backgroundColor: ENCORE.bgBase,
          padding: isDesktop ? '24px 28px 64px' : '16px 16px 144px',
          display: 'flex',
          flexDirection: 'column',
          gap: 20,
        }}
      >
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 16,
          }}
        >
          <div>
            <h1
              style={{
                margin: 0,
                color: ENCORE.textPrimary,
                fontSize: isDesktop ? 32 : 24,
                fontWeight: 600,
                letterSpacing: -0.6,
              }}
            >
              Scholars &amp; Qaris
            </h1>
            <p
              data-testid="scholars-directory-summary"
              style={{
                margin: '4px 0 0',
                color: ENCORE.textSecondary,
                fontSize: 14,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {isCatalogLoading && directoryReciters.length === 0
                ? 'Loading directory…'
                : hasDirectoryFailure && directoryReciters.length === 0
                ? 'Directory count unavailable while offline.'
                : hasDirectoryFailure
                ? `Showing ${scholars.length} cached scholars & Qaris (refresh unavailable)`
                : `${scholars.length} Ahl-us-Sunnah scholars, Quran Qaris & Naat Khwans`}
            </p>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              backgroundColor: ENCORE.bgElevated,
              borderRadius: 9999,
              padding: '0 16px',
              height: 40,
              flex: isDesktop ? '1 1 280px' : '1 1 100%',
              minWidth: isDesktop ? 280 : '100%',
              maxWidth: isDesktop ? 420 : '100%',
              boxSizing: 'border-box',
              border: `1px solid ${ENCORE.borderSubtle}`,
            }}
          >
            <Ionicons name="search" size={16} color={ENCORE.textSecondary} style={{ flexShrink: 0 }} aria-hidden={true} />
            <input
              data-testid="scholars-search-input"
              type="search"
              name="scholars-search"
              autoComplete="off"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search scholars, Qaris, Naat Khwans…"
              aria-label="Search scholars, Qaris, Naat Khwans"
              style={{
                flex: 1,
                minWidth: 0,
                background: 'transparent',
                border: 'none',
                color: ENCORE.textPrimary,
                fontSize: 14,
              }}
            />
            {query.length > 0 ? (
              <button
                type="button"
                aria-label="Clear filter"
                onClick={() => setQuery('')}
                style={{
                  background: 'transparent',
                  border: 'none',
                  padding: 0,
                  cursor: 'pointer',
                  display: 'flex',
                }}
              >
                <Ionicons name="close" size={16} color={ENCORE.textSecondary} aria-hidden={true} />
              </button>
            ) : null}
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          {(
            [
              { id: 'all', label: hasDirectoryFailure && directoryReciters.length === 0 ? 'All' : `All (${roleCounts.all})` },
              { id: 'scholars', label: hasDirectoryFailure && directoryReciters.length === 0 ? 'Scholars & Khutaba' : `Scholars & Khutaba (${roleCounts.scholars})` },
              { id: 'qaris', label: hasDirectoryFailure && directoryReciters.length === 0 ? 'Quran Qaris' : `Quran Qaris (${roleCounts.qaris})` },
              { id: 'naat_khwans', label: hasDirectoryFailure && directoryReciters.length === 0 ? 'Naat Khwans' : `Naat Khwans (${roleCounts.naat_khwans})` },
            ] as const
          ).map((pill) => {
            const active = filter === pill.id;
            return (
              <button
                key={pill.id}
                type="button"
                onClick={() => setFilter(pill.id)}
                style={{
                  height: 32,
                  padding: '0 16px',
                  borderRadius: 9999,
                  border: 'none',
                  cursor: 'pointer',
                  fontSize: 13,
                  fontWeight: 600,
                  backgroundColor: active ? ENCORE.accentPrimary : ENCORE.bgChip,
                  color: active ? ENCORE.accentOnPrimary : ENCORE.textPrimary,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {pill.label}
              </button>
            );
          })}
          {hasActiveFilters ? (
            <button
              type="button"
              data-testid="scholars-clear-filters"
              onClick={handleClearFilters}
              style={{
                height: 32,
                padding: '0 14px',
                borderRadius: 9999,
                border: `1px solid ${ENCORE.borderSubtle}`,
                backgroundColor: 'transparent',
                color: ENCORE.textPrimary,
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Clear
            </button>
          ) : null}
        </div>

        {hasDirectoryFailure ? (
          <div
            role="status"
            data-testid="scholars-error-banner"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              padding: '10px 14px',
              borderRadius: 10,
              backgroundColor: LAWAIH_TOKENS.bgSurface,
              border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
            }}
          >
            <span style={{ color: LAWAIH_TOKENS.textSecondary, fontSize: 13 }}>
              {directoryReciters.length > 0
                ? 'Could not refresh directory. Showing last loaded scholars and Qaris.'
                : 'Could not reach the directory right now.'}
            </span>
            <button
              type="button"
              data-testid="scholars-retry-button"
              onClick={() => void refreshCatalog()}
              style={{
                minHeight: 36,
                padding: '0 14px',
                borderRadius: 9999,
                border: `1px solid ${LAWAIH_TOKENS.borderHover}`,
                backgroundColor: 'transparent',
                color: LAWAIH_TOKENS.textPrimary,
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              Retry
            </button>
          </div>
        ) : null}

        {scholars.length === 0 ? (
          <div
            style={{
              padding: '56px 24px',
              borderRadius: 12,
              backgroundColor: ENCORE.bgCardSolid,
              border: `1px solid ${ENCORE.borderSubtle}`,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              textAlign: 'center',
              gap: 12,
            }}
          >
            <Ionicons name="search-outline" size={32} color={ENCORE.textSecondary} aria-hidden={true} />
            <div style={{ color: ENCORE.textPrimary, fontSize: 16, fontWeight: 600 }}>
              {query.trim()
                ? `No creators match "${query.trim()}"`
                : hasDirectoryFailure
                ? 'Directory unavailable'
                : 'No creators found in this category'}
            </div>
            <div style={{ color: ENCORE.textSecondary, fontSize: 14, maxWidth: 420 }}>
              {hasActiveFilters
                ? 'Try another spelling or reset your active filters.'
                : 'Check your connection and retry loading the directory.'}
            </div>
            {hasActiveFilters ? (
              <button
                type="button"
                onClick={handleClearFilters}
                style={{
                  marginTop: 4,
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
                Clear
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void refreshCatalog()}
                style={{
                  marginTop: 4,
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
                Retry
              </button>
            )}
          </div>
        ) : (
          <>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: isDesktop
                  ? 'repeat(auto-fill, minmax(172px, 1fr))'
                  : 'repeat(2, minmax(0, 1fr))',
                gap: isDesktop ? 16 : 12,
              }}
            >
              {paginatedScholars.map((rec) => {
                const count = trackCountByReciter.get(rec.id) || 0;
                const roleLabel = getScholarRoleLabel(roleByReciterId.get(rec.id) || 'scholar');
                return (
                  <button
                    key={rec.id}
                    type="button"
                    onClick={() => onNavigate(`/scholar/${encodeURIComponent(rec.slug)}`)}
                    className="encore-card-hover"
                    style={{
                      backgroundColor: ENCORE.bgCardSolid,
                      border: 'none',
                      borderRadius: 8,
                      padding: 16,
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      textAlign: 'center',
                      gap: 12,
                    }}
                  >
                    <div
                      style={
                        rec.is_green_tick === true
                          ? {
                              borderRadius: '50%',
                              padding: 2,
                              boxShadow: `0 0 0 2px ${SOCIAL_MONO.verifiedGreen}`,
                              display: 'inline-flex',
                            }
                          : undefined
                      }
                    >
                      <SmartArtwork
                        uri={getCanonicalScholarAvatar(rec)}
                        seedId={rec.id}
                        categoryHint={rec.slug}
                        title={rec.name}
                        variant="scholar"
                        size={avatarSize}
                        borderRadius={avatarSize / 2}
                        isPortrait
                      />
                    </div>
                    <div style={{ width: '100%' }}>
                      <div
                        title={rec.name}
                        style={{
                          color: rec.is_green_tick === true ? SOCIAL_MONO.verifiedGreen : ENCORE.textPrimary,
                          fontSize: 14,
                          fontWeight: 600,
                          lineHeight: 1.35,
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 4,
                          maxWidth: '100%',
                        }}
                      >
                        <span style={ONE_LINE_STYLE}>{formatMinimalProfileName(rec.name, 24)}</span>
                        {rec.verified_badge ? <BlueTick size={13} /> : null}
                        {rec.is_green_tick ? <GreenTick size={13} /> : null}
                      </div>
                      <div
                        style={{
                          color: ENCORE.textSecondary,
                          fontSize: 13,
                          fontVariantNumeric: 'tabular-nums',
                          marginTop: 2,
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {count > 0
                          ? `${roleLabel} · ${count} ${count === 1 ? 'track' : 'tracks'}`
                          : roleLabel}
                      </div>
                      {rec.verified_badge ? (
                        <div
                          style={{
                            color: SOCIAL_MONO.officialBlue,
                            fontSize: 11,
                            fontWeight: 600,
                            marginTop: 3,
                          }}
                        >
                          {BLUE_TICK_TEXT}
                        </div>
                      ) : null}
                    </div>
                  </button>
                );
              })}
            </div>

            {remainingCount > 0 ? (
              <div style={{ display: 'flex', justifyContent: 'center', marginTop: 12 }}>
                <button
                  type="button"
                  onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
                  style={{
                    height: 40,
                    padding: '0 24px',
                    borderRadius: 9999,
                    border: `1px solid ${ENCORE.borderSubtle}`,
                    backgroundColor: ENCORE.bgElevated,
                    color: ENCORE.textPrimary,
                    fontSize: 14,
                    fontWeight: 600,
                    cursor: 'pointer',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  Load more ({remainingCount} remaining)
                </button>
              </div>
            ) : null}
          </>
        )}
      </div>
    );
  }

  return (
    <ScrollView
      style={styles.nativeRoot}
      contentContainerStyle={styles.nativeContent}
    >
      <Text style={styles.nativeTitle}>Scholars &amp; Qaris</Text>
      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder="Filter scholars, Qaris, or Naat Khwans…"
        placeholderTextColor={ENCORE.textSecondary}
        style={styles.nativeInput}
      />
      {scholars.length === 0 ? (
        <View style={{ paddingVertical: 32, alignItems: 'center', gap: 12 }}>
          <Text style={{ color: ENCORE.textPrimary, fontSize: 16, fontWeight: '600' }}>
            {query.trim() ? `No creators match "${query.trim()}"` : 'No creators found'}
          </Text>
          <TouchableOpacity
            onPress={handleClearFilters}
            style={{
              backgroundColor: ENCORE.accentPrimary,
              paddingHorizontal: 16,
              paddingVertical: 8,
              borderRadius: 9999,
            }}
          >
            <Text style={{ color: ENCORE.accentOnPrimary, fontWeight: '600', fontSize: 13 }}>Clear filter</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <>
          <View style={styles.nativeGrid}>
            {paginatedScholars.map((rec) => {
              const count = trackCountByReciter.get(rec.id) || 0;
              const roleLabel = getScholarRoleLabel(roleByReciterId.get(rec.id) || 'scholar');
              return (
                <TouchableOpacity
                  key={rec.id}
                  style={styles.nativeCard}
                  onPress={() => onNavigate(`/scholar/${encodeURIComponent(rec.slug)}`)}
                  activeOpacity={0.85}
                >
                  <SmartArtwork
                    uri={getCanonicalScholarAvatar(rec)}
                    title={rec.name}
                    variant="scholar"
                    size={96}
                    borderRadius={48}
                    isPortrait
                  />
                  <Text style={styles.nativeName} numberOfLines={1}>
                    {rec.name}
                  </Text>
                  <Text style={styles.nativeSub} numberOfLines={1}>
                    {count > 0 ? `${roleLabel} · ${count} ${count === 1 ? 'track' : 'tracks'}` : roleLabel}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
          {remainingCount > 0 ? (
            <TouchableOpacity
              onPress={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
              style={{
                alignSelf: 'center',
                marginTop: 16,
                paddingHorizontal: 20,
                paddingVertical: 12,
                borderRadius: 9999,
                backgroundColor: ENCORE.bgElevated,
              }}
            >
              <Text style={{ color: LAWAIH_TOKENS.textPrimary, fontWeight: '600', fontSize: 13 }}>
                Load more ({remainingCount} remaining)
              </Text>
            </TouchableOpacity>
          ) : null}
        </>
      )}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  nativeRoot: {
    flex: 1,
    backgroundColor: ENCORE.bgBase,
  },
  nativeContent: {
    padding: 16,
    paddingBottom: 140,
  },
  nativeTitle: {
    color: ENCORE.textPrimary,
    fontSize: 24,
    fontWeight: '700',
    marginBottom: 12,
  },
  nativeInput: {
    backgroundColor: ENCORE.bgElevated,
    color: ENCORE.textPrimary,
    borderRadius: 9999,
    paddingHorizontal: 16,
    height: 40,
    marginBottom: 16,
  },
  nativeGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  nativeCard: {
    width: '47%',
    backgroundColor: ENCORE.bgCardSolid,
    borderRadius: 8,
    padding: 12,
    alignItems: 'center',
  },
  nativeName: {
    color: ENCORE.textPrimary,
    fontSize: 14,
    fontWeight: '600',
    marginTop: 8,
  },
  nativeSub: {
    color: ENCORE.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },
});
