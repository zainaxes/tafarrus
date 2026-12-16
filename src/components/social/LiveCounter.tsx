import React from 'react';
import { Platform, StyleSheet, Text, type StyleProp, type TextStyle } from 'react-native';
import {
  formatCompactCount,
  useTrackMetrics,
  type TrackMetricsState,
} from '../../store/realtimeSocialStore';
import { useTrackRealtimeCounters } from '../../services/realtimeHub';

export type LiveCounterMetric = Exclude<keyof TrackMetricsState, 'versionTimestamp'>;

export interface LiveCounterProps {
  trackId?: string;
  metric?: LiveCounterMetric;
  /** Optional explicit numeric value (bypasses track store when provided) */
  value?: number;
  /** Optional suffix such as "views" or "likes" */
  suffix?: string;
  /** Subscribe to Supabase Realtime channel for this trackId (default: false to let parent multiplex) */
  subscribeRealtime?: boolean;
  /** Announce live changes to assistive technologies only where appropriate */
  politeLive?: boolean;
  style?: StyleProp<TextStyle>;
  testID?: string;
}

/**
 * High-precision monochrome numeric counter.
 * Enforces `tabular-nums`, compact formatting (`1.2K`, `4.8M`), and exact integer `title`/`aria-label`.
 */
export const LiveCounter = React.memo(function LiveCounter({
  trackId = '',
  metric = 'views',
  value,
  suffix,
  subscribeRealtime = false,
  politeLive = false,
  style,
  testID,
}: LiveCounterProps) {
  useTrackRealtimeCounters(subscribeRealtime ? trackId : null);
  const metrics = useTrackMetrics(value === undefined ? trackId : '');
  const exact = Math.max(0, Math.floor(value !== undefined ? value : metrics[metric]));
  const formatted = formatCompactCount(exact);
  const exactFormatted = exact.toLocaleString('en-US');
  const fullLabel = suffix ? `${exactFormatted} ${suffix}` : exactFormatted;

  const webProps =
    Platform.OS === 'web'
      ? ({
          title: fullLabel,
          'aria-label': fullLabel,
          ...(politeLive ? { 'aria-live': 'polite' } : {}),
        } as Record<string, unknown>)
      : {};

  return (
    <Text
      testID={testID}
      accessibilityLabel={fullLabel}
      accessibilityLiveRegion={politeLive ? 'polite' : 'none'}
      numberOfLines={1}
      style={[styles.text, style]}
      {...webProps}
    >
      {suffix ? `${formatted} ${suffix}` : formatted}
    </Text>
  );
});

const styles = StyleSheet.create({
  text: {
    color: '#8E9696',
    fontSize: 12,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
    ...(Platform.OS === 'web' ? ({ fontVariantNumeric: 'tabular-nums' } as any) : {}),
  },
});
