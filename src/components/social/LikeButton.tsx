import React, { useCallback } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  formatCompactCount,
  useTrackLiked,
  useTrackMetrics,
} from '../../store/realtimeSocialStore';
import { useTrackRealtimeCounters } from '../../services/realtimeHub';
import { toggleLike } from '../../services/engagementClient';

export interface LikeButtonProps {
  trackId: string;
  showCount?: boolean;
  subscribeRealtime?: boolean;
  size?: 'sm' | 'md';
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * Monochrome Like button with optimistic `<16ms` state, `tabular-nums` live count,
 * 40px minimum touch target, and `aria-pressed` semantics.
 */
export const LikeButton = React.memo(function LikeButton({
  trackId,
  showCount = true,
  subscribeRealtime = true,
  size = 'md',
  style,
  testID,
}: LikeButtonProps) {
  useTrackRealtimeCounters(subscribeRealtime ? trackId : null);
  const liked = useTrackLiked(trackId);
  const metrics = useTrackMetrics(trackId);

  const handlePress = useCallback(() => {
    void toggleLike(trackId);
  }, [trackId]);

  const exactCount = metrics.likes.toLocaleString('en-US');
  const label = liked ? `Unlike (${exactCount} likes)` : `Like (${exactCount} likes)`;

  const webProps =
    Platform.OS === 'web'
      ? ({
          title: `${exactCount} likes`,
          'aria-label': label,
          'aria-pressed': liked,
        } as Record<string, unknown>)
      : {};

  return (
    <Pressable
      testID={testID}
      onPress={handlePress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: liked }}
      style={({ pressed }) => [
        styles.button,
        size === 'sm' ? styles.buttonSm : styles.buttonMd,
        liked ? styles.buttonActive : styles.buttonIdle,
        pressed && styles.buttonPressed,
        style,
      ]}
      {...webProps}
    >
      <Ionicons
        name={liked ? 'heart' : 'heart-outline'}
        size={size === 'sm' ? 16 : 18}
        color={liked ? '#FFFFFF' : '#E5E5E5'}
      />
      {showCount ? (
        <Text
          numberOfLines={1}
          style={[styles.count, liked && styles.countActive]}
        >
          {formatCompactCount(metrics.likes)}
        </Text>
      ) : null}
    </Pressable>
  );
});

const styles = StyleSheet.create({
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 40,
    minWidth: 40,
    borderRadius: 4,
    borderWidth: 0,
  },
  buttonSm: {
    paddingHorizontal: 10,
  },
  buttonMd: {
    paddingHorizontal: 12,
  },
  buttonIdle: {
    backgroundColor: '#141414',
    borderColor: 'rgba(255,255,255,0.38)',
  },
  buttonActive: {
    backgroundColor: '#262626',
    borderColor: '#FFFFFF',
    borderWidth: 0,
  },
  buttonPressed: {
    backgroundColor: '#333333',
  },
  count: {
    color: '#C7C7C7',
    fontSize: 13,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
    ...(Platform.OS === 'web' ? ({ fontVariantNumeric: 'tabular-nums' } as any) : {}),
  },
  countActive: {
    color: '#E5E5E5',
  },
});
