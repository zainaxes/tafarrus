import React, { useEffect, useState } from 'react';
import {
  Linking,
  Modal,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import pkg from '../../package.json';
import { initOpsEdgeBridge, type OpsEdgeState } from '../lib/opsBridge';
import { isDesktop } from '../platform/detect';

const CURRENT_VERSION = pkg.version || '1.0.0';

function parseSemver(v: string): [number, number, number] {
  const parts = String(v || '0.0.0')
    .replace(/^v/i, '')
    .split('.')
    .map((n) => Number.parseInt(n, 10) || 0);
  return [parts[0] || 0, parts[1] || 0, parts[2] || 0];
}

function isOlderVersion(current: string, minRequired: string): boolean {
  const a = parseSemver(current);
  const b = parseSemver(minRequired);
  for (let i = 0; i < 3; i++) {
    if (a[i] < b[i]) return true;
    if (a[i] > b[i]) return false;
  }
  return false;
}

export const OpsForceUpdateModal: React.FC = () => {
  const [gate, setGate] = useState<{
    min: string;
    latest: string;
    platformLabel: string;
  } | null>(null);

  useEffect(() => {
    let active = true;
    const targetKey: keyof OpsEdgeState['versions'] | null =
      Platform.OS === 'android'
        ? 'android'
        : isDesktop()
          ? 'desktop'
          : null;

    if (!targetKey) return;

    initOpsEdgeBridge()
      .then((snap) => {
        if (!active || !snap.state?.versions) return;
        const cfg = snap.state.versions[targetKey];
        if (!cfg?.force || !cfg.min) return;
        if (isOlderVersion(CURRENT_VERSION, cfg.min)) {
          setGate({
            min: cfg.min,
            latest: cfg.latest || cfg.min,
            platformLabel: targetKey === 'android' ? 'Android' : 'Desktop',
          });
        }
      })
      .catch(() => undefined);

    return () => {
      active = false;
    };
  }, []);

  if (!gate) return null;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={() => {}}>
      <View style={styles.scrim}>
        <View style={styles.sheet}>
          <Text style={styles.title}>Update required</Text>
          <Text style={styles.body}>
            This {gate.platformLabel} version (v{CURRENT_VERSION}) is no longer supported. Please update to v{gate.latest} or newer to continue using Taffarus.
          </Text>
          <Text style={styles.meta}>
            Minimum required: v{gate.min}
          </Text>
          <TouchableOpacity
            style={styles.primaryBtn}
            onPress={() => {
              Linking.openURL('https://taffarus.com/download').catch(() => undefined);
            }}
          >
            <Text style={styles.primaryBtnText}>Download latest version</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  scrim: {
    flex: 1,
    backgroundColor: 'rgba(12, 12, 12, 0.88)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  sheet: {
    width: '100%',
    maxWidth: 440,
    backgroundColor: '#181818',
    borderRadius: 4,
    padding: 24,
    gap: 14,
  },
  title: {
    color: '#e8e8e6',
    fontSize: 20,
    fontWeight: '600',
  },
  body: {
    color: '#a8a8a5',
    fontSize: 14,
    lineHeight: 21,
  },
  meta: {
    color: '#70706d',
    fontSize: 12.5,
    fontVariant: ['tabular-nums'],
  },
  primaryBtn: {
    backgroundColor: '#e8e8e6',
    borderRadius: 4,
    paddingVertical: 11,
    paddingHorizontal: 18,
    alignSelf: 'flex-start',
    marginTop: 4,
  },
  primaryBtnText: {
    color: '#121212',
    fontSize: 13.5,
    fontWeight: '600',
  },
});
