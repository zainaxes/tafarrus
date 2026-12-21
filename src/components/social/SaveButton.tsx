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
  useTrackMetrics,
  useTrackSaved,
} from '../../store/realtimeSocialStore';
import { useTrackRealtimeCounters } from '../../services/realtimeHub';
import { toggleSave } from '../../services/engagementClient';

export interface SaveButtonProps {
  trackId: string;
  collectionName?: string;
  showCount?: boolean;
  subscribeRealtime?: boolean;
  size?: 'sm' | 'md';
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * Monochrome Save / Bookmark button with optimistic state, `tabular-nums` count,
 * 40px minimum touch target, and `aria-pressed` semantics.
 */
export const SaveButton = React.memo(function SaveButton({
  trackId,
  collectionName = 'Saved',
  showCount = true,
  subscribeRealtime = true,
  size = 'md',
  style,
  testID,
}: SaveButtonProps) {
  useTrackRealtimeCounters(subscribeRealtime ? trackId : null);
  const { saved } = useTrackSaved(trackId);
  const metrics = useTrackMetrics(trackId);

  const handlePress = useCallback(() => {
    void toggleSave(trackId, collectionName);
  }, [trackId, collectionName]);

  const exactCount = metrics.saves.toLocaleString('en-US');
  const label = saved ? `Remove saved (${exactCount} saves)` : `Save (${exactCount} saves)`;

  const webProps =
    Platform.OS === 'web'
      ? ({
          title: `${exactCount} saves`,
          'aria-label': label,
          'aria-pressed': saved,
        } as Record<string, unknown>)
      : {};

  return (
    <Pressable
      testID={testID}
      onPress={handlePress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: saved }}
      style={({ pressed }) => [
        styles.button,
        size === 'sm' ? styles.buttonSm : styles.buttonMd,
        saved ? styles.buttonActive : styles.buttonIdle,
        pressed && styles.buttonPressed,
        style,
      ]}
      {...webProps}
    >
      <Ionicons
        name={saved ? 'bookmark' : 'bookmark-outline'}
        size={size === 'sm' ? 16 : 18}
        color={saved ? '#FFFFFF' : '#E5E5E5'}
      />
      {showCount ? (
        <Text
          numberOfLines={1}
          style={[styles.count, saved && styles.countActive]}
        >
          {formatCompactCount(metrics.saves)}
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
    borderRadius: 8,
    borderWidth: 1,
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
    borderWidth: 2,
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
