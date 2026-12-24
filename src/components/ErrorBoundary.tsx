import React from 'react';
import { Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ENCORE } from '../constants/encoreTheme';
import { LawaihMarkSvg } from './encore/GlobalTopBar';
import { isChunkFetchError, triggerGuardedChunkReload } from '../utils/lazyWithRetry';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'An unexpected interface error occurred.',
    };
  }

  componentDidCatch(error: Error) {
    if (typeof console !== 'undefined') {
      console.error('[Taffarus ErrorBoundary]', error);
    }
    if (Platform.OS === 'web' && isChunkFetchError(error)) {
      triggerGuardedChunkReload();
    }
  }

  handleReload = () => {
    this.setState({ hasError: false, errorMessage: '' });
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  handleResetCache = async () => {
    try {
      await AsyncStorage.multiRemove([
        'lawaih_remote_catalog_v6',
        'lawaih_remote_catalog_v5',
        'lawaih_remote_catalog_v4',
      ]);
      if (Platform.OS === 'web' && typeof caches !== 'undefined') {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
    } catch {
      // ignore
    }
    this.handleReload();
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <View style={styles.root}>
        <View style={styles.content}>
          <Text style={styles.title}>Something went wrong.</Text>
          <View style={styles.actions}>
            <TouchableOpacity
              accessibilityRole="button"
              style={styles.primaryBtn}
              onPress={this.handleReload}
            >
              <Text style={styles.primaryBtnText}>Reload</Text>
            </TouchableOpacity>
            <TouchableOpacity
              accessibilityRole="button"
              style={styles.secondaryBtn}
              onPress={this.handleResetCache}
            >
              <Text style={styles.secondaryBtnText}>Reset</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    );
  }
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: ENCORE.bgBase,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingVertical: 32,
  },
  content: {
    width: '100%',
    maxWidth: 320,
    alignItems: 'center',
  },
  title: {
    color: ENCORE.textPrimary,
    fontSize: 16,
    fontWeight: '500',
    letterSpacing: -0.2,
    textAlign: 'center',
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 20,
    marginTop: 22,
  },
  primaryBtn: {
    backgroundColor: ENCORE.textPrimary,
    borderRadius: 4,
    paddingHorizontal: 20,
    paddingVertical: 10,
  },
  primaryBtnText: {
    color: ENCORE.bgBase,
    fontSize: 13,
    fontWeight: '500',
  },
  secondaryBtn: {
    backgroundColor: 'transparent',
    paddingHorizontal: 8,
    paddingVertical: 10,
  },
  secondaryBtnText: {
    color: ENCORE.textSecondary,
    fontSize: 13,
    fontWeight: '500',
  },
});
