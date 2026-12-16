import React, { useEffect } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { realtimeSocialStore, useSocialErrorToast } from '../../store/realtimeSocialStore';

/**
 * Compact 1-line monochrome error toast with `Retry` action for failed social mutations.
 * Mounted once at app shell root — zero marketing microcopy, zero silent failures.
 */
export const SocialErrorToast = React.memo(function SocialErrorToast() {
  const toast = useSocialErrorToast();

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => {
      realtimeSocialStore.dismissErrorToast(toast.id);
    }, 6000);
    return () => clearTimeout(timer);
  }, [toast]);

  if (!toast) return null;

  return (
    <View
      pointerEvents="box-none"
      style={styles.wrapper}
      accessibilityLiveRegion="polite"
    >
      <View style={styles.toast}>
        <Text style={styles.message} numberOfLines={1}>
          {toast.message}
        </Text>
        {toast.onRetry ? (
          <Pressable
            onPress={() => {
              const fn = toast.onRetry;
              realtimeSocialStore.dismissErrorToast(toast.id);
              fn?.();
            }}
            accessibilityRole="button"
            accessibilityLabel="Retry failed action"
            style={styles.retryBtn}
          >
            <Text style={styles.retryText}>{toast.retryLabel || 'Retry'}</Text>
          </Pressable>
        ) : null}
        <Pressable
          onPress={() => realtimeSocialStore.dismissErrorToast(toast.id)}
          accessibilityRole="button"
          accessibilityLabel="Dismiss error"
          style={styles.dismissBtn}
        >
          <Text style={styles.dismissText}>×</Text>
        </Pressable>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  wrapper: {
    position: Platform.OS === 'web' ? ('fixed' as any) : 'absolute',
    left: 16,
    right: 16,
    bottom: 88,
    alignItems: 'center',
    zIndex: 9999,
  },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    maxWidth: 420,
    minHeight: 40,
    paddingLeft: 14,
    paddingRight: 8,
    borderRadius: 8,
    backgroundColor: '#141416',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  message: {
    flexShrink: 1,
    color: '#E5E5E7',
    fontSize: 13,
    fontWeight: '500',
  },
  retryBtn: {
    minHeight: 32,
    paddingHorizontal: 10,
    borderRadius: 6,
    backgroundColor: '#242528',
    justifyContent: 'center',
    alignItems: 'center',
  },
  retryText: {
    color: '#348888',
    fontSize: 12,
    fontWeight: '600',
  },
  dismissBtn: {
    minWidth: 32,
    minHeight: 32,
    justifyContent: 'center',
    alignItems: 'center',
  },
  dismissText: {
    color: '#8E9696',
    fontSize: 16,
    lineHeight: 18,
  },
});
