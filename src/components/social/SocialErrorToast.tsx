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
        <Text style={styles.glyph} accessibilityElementsHidden>
          !
        </Text>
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
    minHeight: 42,
    paddingLeft: 12,
    paddingRight: 8,
    borderRadius: 8,
    backgroundColor: '#121212',
    borderWidth: 1.5,
    borderLeftWidth: 4,
    borderColor: '#FFFFFF',
  },
  glyph: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
    textAlign: 'center',
    lineHeight: 17,
  },
  message: {
    flexShrink: 1,
    color: '#F5F5F5',
    fontSize: 13,
    fontWeight: '600',
  },
  retryBtn: {
    minHeight: 32,
    paddingHorizontal: 10,
    borderRadius: 6,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  retryText: {
    color: '#000000',
    fontSize: 12,
    fontWeight: '700',
  },
  dismissBtn: {
    minWidth: 32,
    minHeight: 32,
    justifyContent: 'center',
    alignItems: 'center',
  },
  dismissText: {
    color: '#E5E5E5',
    fontSize: 18,
    lineHeight: 20,
    fontWeight: '700',
  },
});
