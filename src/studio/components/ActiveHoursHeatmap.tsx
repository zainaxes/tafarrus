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
                    const cellBackground =
                      step === 0
                        ? palette.surface2
                        : step === 1
                        ? `repeating-linear-gradient(45deg, ${palette.textSecondary} 0 1px, transparent 1px 4px)`
                        : step === 2
                        ? `repeating-linear-gradient(45deg, ${palette.textPrimary} 0 1.5px, transparent 1.5px 4px)`
                        : step === 3
                        ? `repeating-linear-gradient(-45deg, ${palette.textPrimary} 0 2px, ${palette.surface2} 2px 4px), repeating-linear-gradient(45deg, ${palette.textPrimary} 0 2px, transparent 2px 4px)`
                        : palette.accent;
                    return (
                      <div
                        key={`${hour}-${day}`}
                        title={`${DAY_LABELS[day]} ${formatHourWindow(hour)}: ${formatStudioInt(sessions)} sessions (level ${step}/4)`}
                        aria-label={`${DAY_LABELS[day]} ${formatHourWindow(hour)}: ${formatStudioInt(sessions)} sessions`}
                        onMouseEnter={() => setHovered({ day, hour, sessions })}
                        style={{
                          height: 11,
                          borderRadius: 2,
                          background: cellBackground,
                          border: step === 0 ? `1px solid ${palette.chartGrid}` : `1px solid ${palette.borderStrong}`,
                          outline: isHover ? `2px solid ${palette.textPrimary}` : 'none',
                          outlineOffset: 1,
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
