/**
 * Taffarus Phase 6 — Pure UTC -> Local Timezone 7x24 Active Hours Matrix Shifter
 *
 * Converts `(day_of_week_utc, hour_utc, sessions)` entries from `track_metrics_hourly`
 * into the creator's local browser timezone (supporting negative, zero, and positive
 * UTC offsets including fractional offsets like UTC+5:30 or UTC+5 PKT).
 */

export interface UtcHourCell {
  day_of_week_utc: number; // 0 = Sun .. 6 = Sat
  hour_utc: number; // 0..23
  sessions: number;
}

export interface LocalHeatmapMatrix {
  /** matrix[localHour 0..23][localDay 0..6] = session count */
  grid: number[][];
  maxSessions: number;
  offsetMinutes: number;
  timezoneLabel: string;
}

export const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export function formatUtcOffsetLabel(offsetMinutes: number, timeZoneName?: string): string {
  const sign = offsetMinutes >= 0 ? '+' : '-';
  const abs = Math.abs(Math.round(offsetMinutes));
  const hrs = Math.floor(abs / 60);
  const mins = abs % 60;
  const utcStr = mins > 0 ? `UTC${sign}${hrs}:${String(mins).padStart(2, '0')}` : `UTC${sign}${hrs}`;
  return timeZoneName ? `${timeZoneName} · ${utcStr}` : utcStr;
}

export function getBrowserTimezoneInfo(): { offsetMinutes: number; label: string } {
  // JS getTimezoneOffset() is minutes behind UTC (e.g. PKT UTC+5 returns -300), so negate it
  const offsetMinutes = -new Date().getTimezoneOffset();
  let tzName = '';
  try {
    tzName = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  } catch {
    tzName = '';
  }
  const shortTz = tzName.includes('/') ? tzName.split('/').pop()!.replace(/_/g, ' ') : tzName;
  return {
    offsetMinutes,
    label: formatUtcOffsetLabel(offsetMinutes, shortTz || undefined),
  };
}

/**
 * Pure deterministic conversion from UTC `(day 0..6, hour 0..23)` to local `(day 0..6, hour 0..23)`.
 */
export function shiftUtcHeatmapToLocal(
  utcCells: UtcHourCell[],
  offsetMinutes: number,
  timezoneLabel?: string
): LocalHeatmapMatrix {
  const grid: number[][] = Array.from({ length: 24 }, () => Array(7).fill(0));
  const hourShift = Math.round(offsetMinutes / 60);

  for (const cell of utcCells) {
    const rawDay = Math.floor(Number(cell.day_of_week_utc));
    const rawHour = Math.floor(Number(cell.hour_utc));
    const sessions = Math.max(0, Math.round(Number(cell.sessions) || 0));
    if (!Number.isFinite(rawDay) || !Number.isFinite(rawHour) || sessions <= 0) continue;

    const totalUtcHours = ((rawDay % 7) + 7) % 7 * 24 + (((rawHour % 24) + 24) % 24);
    const totalLocalHours = ((totalUtcHours + hourShift) % 168 + 168) % 168;
    const localDay = Math.floor(totalLocalHours / 24);
    const localHour = totalLocalHours % 24;
    grid[localHour][localDay] += sessions;
  }

  let maxSessions = 0;
  for (let h = 0; h < 24; h += 1) {
    for (let d = 0; d < 7; d += 1) {
      if (grid[h][d] > maxSessions) maxSessions = grid[h][d];
    }
  }

  return {
    grid,
    maxSessions,
    offsetMinutes,
    timezoneLabel: timezoneLabel ?? formatUtcOffsetLabel(offsetMinutes),
  };
}

/**
 * 5-step monochrome intensity bucket (0 = empty, 1..4 = stepped ceramic teal intensity).
 */
export function getHeatmapIntensityStep(sessions: number, maxSessions: number): 0 | 1 | 2 | 3 | 4 {
  if (sessions <= 0 || maxSessions <= 0) return 0;
  const ratio = sessions / maxSessions;
  if (ratio <= 0.25) return 1;
  if (ratio <= 0.5) return 2;
  if (ratio <= 0.75) return 3;
  return 4;
}
