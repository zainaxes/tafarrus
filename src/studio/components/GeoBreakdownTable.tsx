import React, { useMemo, useState } from 'react';
import {
  formatStudioDuration,
  formatStudioHours,
  formatStudioInt,
  type StudioPalette,
} from '../studioTheme';
import { SolarIcon } from '../../components/icons/SolarIcons';

export interface GeoCountryRow {
  country_code: string;
  country_name: string;
  views: number;
  share_pct: number;
  watch_seconds: number;
  avg_duration_sec: number;
  cities: Array<{
    city: string;
    views: number;
    watch_seconds: number;
  }>;
}

export interface GeoBreakdownTableProps {
  palette: StudioPalette;
  countries: GeoCountryRow[];
  loading?: boolean;
}

export const GeoBreakdownTable: React.FC<GeoBreakdownTableProps> = React.memo(
  function GeoBreakdownTable({ palette, countries, loading = false }) {
    const [query, setQuery] = useState('');
    const [expanded, setExpanded] = useState<Set<string>>(() => new Set());

    const filtered = useMemo(() => {
      const q = query.trim().toLowerCase();
      if (!q) return countries;
      return countries
        .map((c) => {
          const countryMatches =
            c.country_name.toLowerCase().includes(q) || c.country_code.toLowerCase().includes(q);
          const matchingCities = c.cities.filter((ct) => ct.city.toLowerCase().includes(q));
          if (countryMatches) return c;
          if (matchingCities.length > 0) return { ...c, cities: matchingCities };
          return null;
        })
        .filter((c): c is GeoCountryRow => c !== null);
    }, [countries, query]);

    const toggleExpand = (code: string) => {
      setExpanded((prev) => {
        const next = new Set(prev);
        if (next.has(code)) next.delete(code);
        else next.add(code);
        return next;
      });
    };

    return (
      <section aria-label="Regions and cities breakdown">
        <div
          style={{
            paddingBottom: 12,
            borderBottom: `1px solid ${palette.border}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <h3 style={{ margin: 0, fontSize: 15, fontWeight: 600, color: palette.textPrimary }}>
            Regions &amp; cities
          </h3>
          <input
            type="search"
            aria-label="Filter countries or cities"
            placeholder="Search country or city..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            style={{
              height: 32,
              width: 210,
              padding: '0 10px',
              borderRadius: 8,
              border: `1px solid ${palette.border}`,
              backgroundColor: palette.surface1,
              color: palette.textPrimary,
              fontSize: 12,
            }}
          />
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table
            style={{
              width: '100%',
              borderCollapse: 'collapse',
              fontSize: 13,
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            <thead>
              <tr style={{ borderBottom: `1px solid ${palette.border}`, color: palette.textMuted, fontSize: 12 }}>
                <th style={{ textAlign: 'left', padding: '10px 12px 10px 0', fontWeight: 500 }}>Country / City</th>
                <th style={{ textAlign: 'right', padding: '10px 12px', fontWeight: 500 }}>Views</th>
                <th style={{ textAlign: 'right', padding: '10px 12px', fontWeight: 500 }}>Share</th>
                <th style={{ textAlign: 'right', padding: '10px 12px', fontWeight: 500 }}>Watch time</th>
                <th style={{ textAlign: 'right', padding: '10px 0 10px 12px', fontWeight: 500 }}>Avg. duration</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                [0, 1, 2, 3].map((i) => (
                  <tr key={i} style={{ borderBottom: `1px solid ${palette.border}` }}>
                    <td colSpan={5} style={{ padding: '12px 0' }}>
                      <div className="taffarus-shimmer" style={{ height: 18, borderRadius: 4 }} />
                    </td>
                  </tr>
                ))
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ padding: '24px 0', textAlign: 'center', color: palette.textMuted }}>
                    No geographic records match
                  </td>
                </tr>
              ) : (
                filtered.map((country) => {
                  const isOpen = expanded.has(country.country_code) || Boolean(query.trim());
                  const hasCities = country.cities.length > 0;
                  return (
                    <React.Fragment key={country.country_code}>
                      <tr
                        className="studio-table-row"
                        onClick={() => hasCities && toggleExpand(country.country_code)}
                        style={{
                          borderBottom: `1px solid ${palette.border}`,
                          cursor: hasCities ? 'pointer' : 'default',
                        }}
                      >
                        <td style={{ padding: '10px 12px 10px 0', color: palette.textPrimary }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <span style={{ width: 14, color: palette.textMuted, display: 'inline-flex', alignItems: 'center' }}>
                              {hasCities ? <SolarIcon name={isOpen ? 'chevron-down' : 'chevron-right'} weight="LineDuotone" size={13} color="currentColor" /> : null}
                            </span>
                            <span style={{ fontSize: 11, color: palette.textSecondary, fontWeight: 600 }}>
                              {country.country_code}
                            </span>
                            <span style={{ fontWeight: 500 }}>{country.country_name}</span>
                          </div>
                          <div
                            style={{
                              marginLeft: 22,
                              marginTop: 5,
                              height: 3,
                              maxWidth: 180,
                              backgroundColor: palette.surface2,
                              borderRadius: 2,
                            }}
                          >
                            <div
                              style={{
                                height: '100%',
                                width: `${Math.min(100, country.share_pct)}%`,
                                backgroundColor: palette.accent,
                                borderRadius: 2,
                              }}
                            />
                          </div>
                        </td>
                        <td style={{ textAlign: 'right', padding: '10px 12px', color: palette.textPrimary }}>
                          {formatStudioInt(country.views)}
                        </td>
                        <td style={{ textAlign: 'right', padding: '10px 12px', color: palette.textSecondary }}>
                          {country.share_pct.toFixed(1)}%
                        </td>
                        <td style={{ textAlign: 'right', padding: '10px 12px', color: palette.textSecondary }}>
                          {formatStudioHours(country.watch_seconds)} hrs
                        </td>
                        <td style={{ textAlign: 'right', padding: '10px 0 10px 12px', color: palette.textSecondary }}>
                          {formatStudioDuration(country.avg_duration_sec)}
                        </td>
                      </tr>

                      {isOpen &&
                        country.cities.map((city) => {
                          const cityShare =
                            country.views > 0 ? (city.views / country.views) * 100 : 0;
                          const cityAvg =
                            city.views > 0 ? Math.round(city.watch_seconds / city.views) : 0;
                          return (
                            <tr
                              key={`${country.country_code}-${city.city}`}
                              style={{
                                borderBottom: `1px solid ${palette.border}`,
                                fontSize: 12,
                              }}
                            >
                              <td style={{ padding: '7px 12px 7px 38px', color: palette.textSecondary }}>
                                {city.city}
                              </td>
                              <td style={{ textAlign: 'right', padding: '7px 12px', color: palette.textPrimary }}>
                                {formatStudioInt(city.views)}
                              </td>
                              <td style={{ textAlign: 'right', padding: '7px 12px', color: palette.textMuted }}>
                                {cityShare.toFixed(1)}%
                              </td>
                              <td style={{ textAlign: 'right', padding: '7px 12px', color: palette.textSecondary }}>
                                {formatStudioHours(city.watch_seconds)} hrs
                              </td>
                              <td style={{ textAlign: 'right', padding: '7px 0 7px 12px', color: palette.textMuted }}>
                                {formatStudioDuration(cityAvg)}
                              </td>
                            </tr>
                          );
                        })}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    );
  }
);
