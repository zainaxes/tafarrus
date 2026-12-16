import React from 'react';
import type { StudioAudiencePayload } from '../studioApi';
import {
  formatStudioDuration,
  formatStudioHours,
  formatStudioInt,
  type StudioPalette,
} from '../studioTheme';
import { ReturningAudienceChart } from '../components/ReturningAudienceChart';
import { ActiveHoursHeatmap } from '../components/ActiveHoursHeatmap';
import { GeoBreakdownTable } from '../components/GeoBreakdownTable';
import { MicroTooltip } from '../components/MicroTooltip';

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

const MODE_NAMES: Record<string, string> = {
  audio: 'Audio',
  video: 'Video',
  background: 'Background / Lock-Screen',
  car: 'Car Mode',
  offline: 'Offline',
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
    follower_watch_pct: 0,
    non_follower_watch_pct: 0,
  };

  const loyalty = data?.loyalty_segments ?? {
    super_listeners: 0,
    regular_listeners: 0,
    casual_listeners: 0,
  };
  const loyaltyTotal = Math.max(
    1,
    loyalty.super_listeners + loyalty.regular_listeners + loyalty.casual_listeners
  );
  const superPct = Number(((loyalty.super_listeners / loyaltyTotal) * 100).toFixed(1));
  const regularPct = Number(((loyalty.regular_listeners / loyaltyTotal) * 100).toFixed(1));
  const casualPct = Number(((loyalty.casual_listeners / loyaltyTotal) * 100).toFixed(1));

  const notif = data?.notification_health ?? {
    bell_opt_in_pct: summary.notification_bell_rate_pct,
    sent: 0,
    clicked: 0,
    watched: 0,
    ctr_pct: 0,
  };

  const followerWatchPct = summary.follower_watch_pct ?? 0;
  const nonFollowerWatchPct = summary.non_follower_watch_pct ?? 0;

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

      {/* Spotify-Grade 28d Loyalty Segments + Followers Watch Time Split */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 16 }}>
        <section
          aria-label="Audience loyalty segments"
          style={{ backgroundColor: palette.surface1, border: `1px solid ${palette.border}`, borderRadius: 8, padding: 16 }}
        >
          <div style={{ fontSize: 14, fontWeight: 600, color: palette.textPrimary, marginBottom: 10, display: 'inline-flex', alignItems: 'center' }}>
            Audience loyalty segments
            <MicroTooltip text="Super: 5+ plays or 3+ days. Regular: 2–4. Casual: 1." palette={palette} />
          </div>
          <div style={{ height: 10, borderRadius: 4, overflow: 'hidden', display: 'flex', backgroundColor: palette.surface2, marginBottom: 12 }}>
            <div style={{ width: `${superPct}%`, backgroundColor: palette.accent }} />
            <div style={{ width: `${regularPct}%`, backgroundColor: palette.textSecondary }} />
            <div style={{ flex: 1, backgroundColor: palette.textMuted, opacity: 0.45 }} />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, fontVariantNumeric: 'tabular-nums' }}>
            {[
              { label: 'Super', count: loyalty.super_listeners, pct: superPct },
              { label: 'Regular', count: loyalty.regular_listeners, pct: regularPct },
              { label: 'Casual', count: loyalty.casual_listeners, pct: casualPct },
            ].map((seg) => (
              <div key={seg.label} style={{ backgroundColor: palette.surface2, border: `1px solid ${palette.border}`, borderRadius: 6, padding: '8px 10px' }}>
                <div style={{ fontSize: 11, color: palette.textSecondary }}>{seg.label}</div>
                <div style={{ fontSize: 16, fontWeight: 700, color: palette.textPrimary, marginTop: 2 }}>
                  {loading ? '—' : formatStudioInt(seg.count)}
                </div>
                <div style={{ fontSize: 11, color: palette.textMuted }}>{seg.pct}%</div>
              </div>
            ))}
          </div>
        </section>

        <section
          aria-label="Followers watch time split"
          style={{ backgroundColor: palette.surface1, border: `1px solid ${palette.border}`, borderRadius: 8, padding: 16 }}
        >
          <div style={{ fontSize: 14, fontWeight: 600, color: palette.textPrimary, marginBottom: 10 }}>
            Watch time from followers
          </div>
          <div style={{ height: 10, borderRadius: 4, overflow: 'hidden', display: 'flex', backgroundColor: palette.surface2, marginBottom: 12 }}>
            <div style={{ width: `${Math.min(100, followerWatchPct)}%`, backgroundColor: palette.accent }} />
            <div style={{ flex: 1, backgroundColor: palette.textMuted, opacity: 0.4 }} />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, fontVariantNumeric: 'tabular-nums' }}>
            <div style={{ backgroundColor: palette.surface2, border: `1px solid ${palette.border}`, borderRadius: 6, padding: '10px 12px' }}>
              <div style={{ fontSize: 11, color: palette.textSecondary }}>Followers</div>
              <div style={{ fontSize: 18, fontWeight: 700, color: palette.textPrimary, marginTop: 2 }}>
                {loading ? '—' : `${followerWatchPct.toFixed(1)}%`}
              </div>
            </div>
            <div style={{ backgroundColor: palette.surface2, border: `1px solid ${palette.border}`, borderRadius: 6, padding: '10px 12px' }}>
              <div style={{ fontSize: 11, color: palette.textSecondary }}>Not following</div>
              <div style={{ fontSize: 18, fontWeight: 700, color: palette.textPrimary, marginTop: 2 }}>
                {loading ? '—' : `${nonFollowerWatchPct.toFixed(1)}%`}
              </div>
            </div>
          </div>
        </section>
      </div>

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

      {/* Notification Bell Health + Follower Growth Attribution */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 16 }}>
        <section style={{ backgroundColor: palette.surface1, border: `1px solid ${palette.border}`, borderRadius: 8, padding: 16 }}>
          <h3 style={{ margin: '0 0 12px', fontSize: 14, fontWeight: 600, color: palette.textPrimary }}>
            Notification bell health
          </h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))', gap: 8, fontVariantNumeric: 'tabular-nums' }}>
            <div style={{ backgroundColor: palette.surface2, border: `1px solid ${palette.border}`, borderRadius: 6, padding: '8px 10px' }}>
              <div style={{ fontSize: 11, color: palette.textSecondary }}>Bell opt-in</div>
              <div style={{ fontSize: 18, fontWeight: 700, color: palette.textPrimary, marginTop: 2 }}>
                {loading ? '—' : `${notif.bell_opt_in_pct.toFixed(1)}%`}
              </div>
              <div style={{ fontSize: 10, color: palette.textMuted }}>
                {formatStudioInt(summary.followers_bell_enabled)} / {formatStudioInt(summary.followers_total)}
              </div>
            </div>
            <div style={{ backgroundColor: palette.surface2, border: `1px solid ${palette.border}`, borderRadius: 6, padding: '8px 10px' }}>
              <div style={{ fontSize: 11, color: palette.textSecondary }}>Sent</div>
              <div style={{ fontSize: 18, fontWeight: 700, color: palette.textPrimary, marginTop: 2 }}>
                {formatStudioInt(notif.sent)}
              </div>
            </div>
            <div style={{ backgroundColor: palette.surface2, border: `1px solid ${palette.border}`, borderRadius: 6, padding: '8px 10px' }}>
              <div style={{ fontSize: 11, color: palette.textSecondary }}>Clicked · CTR</div>
              <div style={{ fontSize: 18, fontWeight: 700, color: palette.textPrimary, marginTop: 2 }}>
                {formatStudioInt(notif.clicked)}
              </div>
              <div style={{ fontSize: 10, color: palette.textMuted }}>{notif.ctr_pct.toFixed(1)}% CTR</div>
            </div>
            <div style={{ backgroundColor: palette.surface2, border: `1px solid ${palette.border}`, borderRadius: 6, padding: '8px 10px' }}>
              <div style={{ fontSize: 11, color: palette.textSecondary }}>Watched</div>
              <div style={{ fontSize: 18, fontWeight: 700, color: palette.textPrimary, marginTop: 2 }}>
                {formatStudioInt(notif.watched)}
              </div>
            </div>
          </div>
        </section>

        <section style={{ backgroundColor: palette.surface1, border: `1px solid ${palette.border}`, borderRadius: 8, padding: 16 }}>
          <h3 style={{ margin: '0 0 12px', fontSize: 14, fontWeight: 600, color: palette.textPrimary }}>
            Follower growth attribution
          </h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>
            {(data?.follower_growth_sources ?? []).length === 0 ? (
              <span style={{ color: palette.textMuted }}>No follower attribution events in this range</span>
            ) : (
              data!.follower_growth_sources!.map((fg) => (
                <div key={fg.source} style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <span style={{ color: palette.textPrimary, textTransform: 'capitalize' }}>
                    {fg.source.replace(/_/g, ' ')}
                  </span>
                  <span style={{ color: palette.textSecondary }}>
                    <span style={{ color: palette.positive }}>+{formatStudioInt(fg.gained)}</span>
                    {' / '}
                    <span style={{ color: palette.negative }}>-{formatStudioInt(fg.lost)}</span>
                  </span>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* Playback Modes, App Surfaces, Devices */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: 16 }}>
        <section style={{ backgroundColor: palette.surface1, border: `1px solid ${palette.border}`, borderRadius: 8, padding: 16 }}>
          <h3 style={{ margin: '0 0 12px', fontSize: 14, fontWeight: 600, color: palette.textPrimary }}>
            Playback modes
          </h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>
            {(data?.playback_modes ?? []).length === 0 ? (
              <span style={{ color: palette.textMuted }}>No playback mode telemetry yet</span>
            ) : (
              data!.playback_modes!.map((m) => (
                <div key={m.playback_mode} style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <span style={{ color: palette.textPrimary }}>{MODE_NAMES[m.playback_mode] || m.playback_mode}</span>
                  <span style={{ color: palette.textSecondary }}>
                    {formatStudioInt(m.views)} ({m.share_pct.toFixed(1)}%) · {formatStudioHours(m.watch_seconds)} hrs
                  </span>
                </div>
              ))
            )}
          </div>
        </section>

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
