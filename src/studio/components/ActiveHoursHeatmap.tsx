import React, { useMemo, useState } from 'react';
import { formatStudioInt, type StudioPalette } from '../studioTheme';
import {
  DAY_LABELS,
  getBrowserTimezoneInfo,
  getHeatmapIntensityStep,
  shiftUtcHeatmapToLocal,
  type UtcHourCell,
} from '../utils/timezoneHeatmap';

export interface ActiveHoursHeatmapProps {
  palette: StudioPalette;
  utcCells: UtcHourCell[];
  loading?: boolean;
}

const STEP_OPACITIES = [0, 0.22, 0.45, 0.72, 1] as const;

export const ActiveHoursHeatmap: React.FC<ActiveHoursHeatmapProps> = React.memo(
  function ActiveHoursHeatmap({ palette, utcCells, loading = false }) {
    const [hovered, setHovered] = useState<{ day: number; hour: number; sessions: number } | null>(null);

    const matrix = useMemo(() => {
      const tz = getBrowserTimezoneInfo();
      return shiftUtcHeatmapToLocal(utcCells, tz.offsetMinutes, tz.label);
    }, [utcCells]);

    const formatHourWindow = (hour: number) => {
      const h1 = String(hour).padStart(2, '0');
      const h2 = String((hour + 1) % 24).padStart(2, '0');
      return `${h1}:00–${h2}:00`;
    };

    return (
      <section
        aria-label="When your audience is active"
        style={{
          backgroundColor: palette.surface1,
          border: `1px solid ${palette.border}`,
          borderRadius: 8,
          padding: 16,
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
          <h3 style={{ margin: 0, fontSize: 14, fontWeight: 600, color: palette.textPrimary }}>
            Active hours
          </h3>
          <span style={{ fontSize: 12, color: palette.textSecondary, fontVariantNumeric: 'tabular-nums' }}>
            {hovered
              ? `${DAY_LABELS[hovered.day]} ${formatHourWindow(hovered.hour)} · ${formatStudioInt(hovered.sessions)} sessions`
              : matrix.timezoneLabel}
          </span>
        </div>

        {loading ? (
          <div style={{ height: 240, backgroundColor: palette.surface2, borderRadius: 6 }} />
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '44px repeat(7, minmax(28px, 1fr))',
                gap: 3,
                minWidth: 280,
                fontVariantNumeric: 'tabular-nums',
              }}
              onMouseLeave={() => setHovered(null)}
            >
              {/* Header row */}
              <div />
              {DAY_LABELS.map((day) => (
                <div
                  key={day}
                  style={{
                    textAlign: 'center',
                    fontSize: 11,
                    fontWeight: 500,
                    color: palette.textSecondary,
                    paddingBottom: 4,
                  }}
                >
                  {day}
                </div>
              ))}

              {/* 24 hourly rows */}
              {matrix.grid.map((row, hour) => (
                <React.Fragment key={hour}>
                  <div
                    style={{
                      fontSize: 10,
                      color: hour % 3 === 0 ? palette.textMuted : 'transparent',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'flex-end',
                      paddingRight: 6,
                    }}
                  >
                    {String(hour).padStart(2, '0')}:00
                  </div>
                  {row.map((sessions, day) => {
                    const step = getHeatmapIntensityStep(sessions, matrix.maxSessions);
                    const isHover = hovered?.day === day && hovered?.hour === hour;
                    return (
                      <div
                        key={`${hour}-${day}`}
                        title={`${DAY_LABELS[day]} ${formatHourWindow(hour)}: ${formatStudioInt(sessions)} sessions`}
                        onMouseEnter={() => setHovered({ day, hour, sessions })}
                        style={{
                          height: 11,
                          borderRadius: 2,
                          backgroundColor: step === 0 ? palette.surface2 : palette.accent,
                          opacity: step === 0 ? 0.7 : STEP_OPACITIES[step],
                          outline: isHover ? `1px solid ${palette.textPrimary}` : 'none',
                          cursor: 'default',
                        }}
                      />
                    );
                  })}
                </React.Fragment>
              ))}
            </div>
          </div>
        )}
      </section>
    );
  }
);
