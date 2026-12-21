import React from 'react';
import { Platform, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { formatCompactCount, useConcurrentListeners } from '../../store/realtimeSocialStore';
import { useTrackPresence } from '../../services/realtimeHub';

export interface ConcurrentBadgeProps {
  trackId: string;
  /** Join presence channel while actively viewing/playing this track (default: true) */
  joinPresence?: boolean;
  /** Keep badge hidden when 0 concurrent listeners (default: true) */
  hideWhenZero?: boolean;
  label?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * Restrained monochrome concurrent listener badge backed by Supabase Presence.
 * Uses a single high-contrast monochrome status dot and `tabular-nums` count — zero neon glow.
 */
export const ConcurrentBadge = React.memo(function ConcurrentBadge({
  trackId,
  joinPresence = true,
  hideWhenZero = true,
  label = 'listening',
  style,
  testID,
}: ConcurrentBadgeProps) {
  useTrackPresence(trackId, joinPresence);
  const concurrent = useConcurrentListeners(trackId);

  if (hideWhenZero && concurrent <= 0) {
    return null;
  }

  const exact = concurrent.toLocaleString('en-US');
  const compact = formatCompactCount(concurrent);
  const fullLabel = `${exact} ${label}`;

  const webProps =
    Platform.OS === 'web'
      ? ({
          title: fullLabel,
          'aria-label': fullLabel,
          'aria-live': 'polite',
        } as Record<string, unknown>)
      : {};

  return (
    <View
      testID={testID}
      accessibilityLabel={fullLabel}
      accessibilityLiveRegion="polite"
      style={[styles.container, style]}
      {...webProps}
    >
      <View style={styles.dot} />
      <Text style={styles.count} numberOfLines={1}>
        {compact}
      </Text>
      {label ? (
        <Text style={styles.label} numberOfLines={1}>
          {label}
        </Text>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    minHeight: 28,
    borderRadius: 6,
    backgroundColor: '#141414',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#000000',
  },
  count: {
    color: '#E5E5E5',
    fontSize: 12,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    ...(Platform.OS === 'web' ? ({ fontVariantNumeric: 'tabular-nums' } as any) : {}),
  },
  label: {
    color: '#C7C7C7',
    fontSize: 12,
    fontWeight: '400',
  },
});
