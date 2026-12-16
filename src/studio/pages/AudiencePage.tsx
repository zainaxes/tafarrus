import React from 'react';
import type { StudioAudiencePayload } from '../studioApi';
import {
  formatStudioDuration,
  formatStudioInt,
  type StudioPalette,
} from '../studioTheme';
import { ReturningAudienceChart } from '../components/ReturningAudienceChart';
import { ActiveHoursHeatmap } from '../components/ActiveHoursHeatmap';
import { GeoBreakdownTable } from '../components/GeoBreakdownTable';

export interface AudiencePageProps {
  palette: StudioPalette;
  data: StudioAudiencePayload | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
}

const SURFACE_NAMES: Record<string, string> = {
  web: 'Web',
  android: 'Android App',
  desktop_tauri: 'Desktop (Tauri)',
  embed: 'Embed',
};

const DEVICE_NAMES: Record<string, string> = {
  mobile: 'Mobile',
  desktop: 'Desktop',
  tablet: 'Tablet',
  tv_car: 'TV / Car',
};

export const AudiencePage: React.FC<AudiencePageProps> = ({
  palette,
  data,
  loading,
  error,
  onRetry,
}) => {
  const summary = data?.summary ?? {
    unique_viewers: 0,
    returning_viewers: 0,
    new_viewers: 0,
    returning_ratio_pct: 0,
    notification_bell_rate_pct: 0,
    followers_total: 0,
    followers_bell_enabled: 0,
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {error ? (
        <div
          role="alert"
          style={{
            backgroundColor: palette.surface1,
            border: `1px solid ${palette.borderStrong}`,
            borderRadius: 8,
            padding: '12px 16px',
            color: palette.negative,
            fontSize: 13,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={onRetry}
            style={{
              height: 30,
              padding: '0 12px',
              borderRadius: 6,
              border: `1px solid ${palette.borderStrong}`,
              backgroundColor: palette.surface2,
              color: palette.textPrimary,
              fontSize: 12,
              cursor: 'pointer',
            }}
          >
            Retry
          </button>
        </div>
      ) : null}

      {/* Returning vs New Listeners */}
      <ReturningAudienceChart
        palette={palette}
        summary={summary}
        daily={data?.daily_loyalty ?? []}
        loading={loading}
      />

      {/* Regions & Cities + 7x24 Active Hours Heatmap */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16, alignItems: 'start' }}>
        <GeoBreakdownTable
          palette={palette}
          countries={data?.countries ?? []}
          loading={loading}
        />
        <ActiveHoursHeatmap
          palette={palette}
          utcCells={data?.active_hours_utc ?? []}
          loading={loading}
        />
      </div>

      {/* Surfaces, Devices, Notification Bell Rate */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 16 }}>
        <section style={{ backgroundColor: palette.surface1, border: `1px solid ${palette.border}`, borderRadius: 8, padding: 16 }}>
          <h3 style={{ margin: '0 0 12px', fontSize: 14, fontWeight: 600, color: palette.textPrimary }}>
            App surfaces
          </h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>
            {(data?.surfaces ?? []).length === 0 ? (
              <span style={{ color: palette.textMuted }}>No surface telemetry yet</span>
            ) : (
              data!.surfaces.map((s) => (
                <div key={s.app_surface} style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <span style={{ color: palette.textPrimary }}>{SURFACE_NAMES[s.app_surface] || s.app_surface}</span>
                  <span style={{ color: palette.textSecondary }}>
                    {formatStudioInt(s.views)} ({s.share_pct.toFixed(1)}%) · {formatStudioDuration(s.avg_duration_sec)}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>

        <section style={{ backgroundColor: palette.surface1, border: `1px solid ${palette.border}`, borderRadius: 8, padding: 16 }}>
          <h3 style={{ margin: '0 0 12px', fontSize: 14, fontWeight: 600, color: palette.textPrimary }}>
            Device types
          </h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>
            {(data?.devices ?? []).length === 0 ? (
              <span style={{ color: palette.textMuted }}>No device telemetry yet</span>
            ) : (
              data!.devices.map((d) => (
                <div key={d.device_type} style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <span style={{ color: palette.textPrimary }}>{DEVICE_NAMES[d.device_type] || d.device_type}</span>
                  <span style={{ color: palette.textSecondary }}>
                    {formatStudioInt(d.views)} ({d.share_pct.toFixed(1)}%)
                  </span>
                </div>
              ))
            )}
          </div>
        </section>

        <section style={{ backgroundColor: palette.surface1, border: `1px solid ${palette.border}`, borderRadius: 8, padding: 16 }}>
          <h3 style={{ margin: '0 0 12px', fontSize: 14, fontWeight: 600, color: palette.textPrimary }}>
            Follower bell opt-in
          </h3>
          <div style={{ fontSize: 26, fontWeight: 700, color: palette.textPrimary, fontVariantNumeric: 'tabular-nums' }}>
            {loading ? '—' : `${summary.notification_bell_rate_pct.toFixed(1)}%`}
          </div>
          <div style={{ fontSize: 12, color: palette.textSecondary, marginTop: 4, fontVariantNumeric: 'tabular-nums' }}>
            {formatStudioInt(summary.followers_bell_enabled)} of {formatStudioInt(summary.followers_total)} followers
          </div>
        </section>
      </div>

      {/* Dual Language Split: Content Language vs App UI Language */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 16 }}>
        <section style={{ backgroundColor: palette.surface1, border: `1px solid ${palette.border}`, borderRadius: 8, padding: 16 }}>
          <h3 style={{ margin: '0 0 12px', fontSize: 14, fontWeight: 600, color: palette.textPrimary }}>
            Content language
          </h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>
            {(data?.content_languages ?? []).length === 0 ? (
              <span style={{ color: palette.textMuted }}>No content language data</span>
            ) : (
              data!.content_languages.map((l) => (
                <div key={l.language} style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: palette.textPrimary }}>{l.language.toUpperCase()}</span>
                  <span style={{ color: palette.textSecondary }}>
                    {formatStudioInt(l.views)} ({l.share_pct.toFixed(1)}%)
                  </span>
                </div>
              ))
            )}
          </div>
        </section>

        <section style={{ backgroundColor: palette.surface1, border: `1px solid ${palette.border}`, borderRadius: 8, padding: 16 }}>
          <h3 style={{ margin: '0 0 12px', fontSize: 14, fontWeight: 600, color: palette.textPrimary }}>
            App UI language
          </h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>
            {(data?.app_languages ?? []).length === 0 ? (
              <span style={{ color: palette.textMuted }}>No app language data</span>
            ) : (
              data!.app_languages.map((l) => (
                <div key={l.language} style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: palette.textPrimary }}>{l.language.toUpperCase()}</span>
                  <span style={{ color: palette.textSecondary }}>
                    {formatStudioInt(l.views)} ({l.share_pct.toFixed(1)}%)
                  </span>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
