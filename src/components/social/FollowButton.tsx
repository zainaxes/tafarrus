import React, { useCallback, useEffect } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import {
  formatCompactCount,
  realtimeSocialStore,
  useCreatorFollow,
} from '../../store/realtimeSocialStore';
import { toggleFollow } from '../../services/engagementClient';

export interface FollowButtonProps {
  creatorId: string;
  /** Optional initial follower count from profile payload (version-guarded) */
  initialFollowersCount?: number;
  showCount?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * Monochrome Follow / Following button with optimistic `<16ms` state,
 * `tabular-nums` follower count, `aria-pressed`, and 40px minimum touch target.
 */
export const FollowButton = React.memo(function FollowButton({
  creatorId,
  initialFollowersCount,
  showCount = true,
  style,
  testID,
}: FollowButtonProps) {
  useEffect(() => {
    if (creatorId && typeof initialFollowersCount === 'number' && initialFollowersCount >= 0) {
      realtimeSocialStore.mergeCreatorFollowers(creatorId, initialFollowersCount, 1);
    }
  }, [creatorId, initialFollowersCount]);

  const { following, followersCount } = useCreatorFollow(creatorId);

  const handlePress = useCallback(() => {
    void toggleFollow(creatorId);
  }, [creatorId]);

  const exactCount = followersCount.toLocaleString('en-US');
  const label = following
    ? `Following (${exactCount} followers)`
    : `Follow (${exactCount} followers)`;

  const webProps =
    Platform.OS === 'web'
      ? ({
          title: `${exactCount} followers`,
          'aria-label': label,
          'aria-pressed': following,
        } as Record<string, unknown>)
      : {};

  return (
    <Pressable
      testID={testID}
      onPress={handlePress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: following }}
      style={({ pressed }) => [
        styles.button,
        following ? styles.buttonFollowing : styles.buttonFollow,
        pressed && styles.buttonPressed,
        style,
      ]}
      {...webProps}
    >
      <Text
        numberOfLines={1}
        style={[styles.label, following ? styles.labelFollowing : styles.labelFollow]}
      >
        {following ? 'Following' : 'Follow'}
      </Text>
      {showCount ? (
        <Text
          numberOfLines={1}
          style={[styles.count, following ? styles.countFollowing : styles.countFollow]}
        >
          {formatCompactCount(followersCount)}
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
    gap: 8,
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 8,
    borderWidth: 1,
  },
  buttonFollow: {
    backgroundColor: '#E5E5E5',
    borderColor: '#E5E5E5',
  },
  buttonFollowing: {
    backgroundColor: '#141414',
    borderColor: '#FFFFFF',
    borderWidth: 1.5,
  },
  buttonPressed: {
    opacity: 0.85,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
  },
  labelFollow: {
    color: '#0B0B0B',
  },
  labelFollowing: {
    color: '#E5E5E5',
  },
  count: {
    fontSize: 12,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
    ...(Platform.OS === 'web' ? ({ fontVariantNumeric: 'tabular-nums' } as any) : {}),
  },
  countFollow: {
    color: '#252525',
  },
  countFollowing: {
    color: '#C7C7C7',
  },
});
