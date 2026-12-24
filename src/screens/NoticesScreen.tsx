import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { fetchOpsNotices, markOpsNoticeRead } from '../lib/opsBridge';
import { creatorSupabase } from '../services/creatorService';

interface NoticesScreenProps {
  onNavigate: (path: string) => void;
}

interface OpsNotice {
  id: string;
  kind: string;
  ref_id: string | null;
  title: string;
  body: string;
  appeal_url: string | null;
  deep_link: string | null;
  is_blocking: number;
  is_read: number;
  created_at: number;
}

export const NoticesScreen: React.FC<NoticesScreenProps> = ({ onNavigate }) => {
  const [token, setToken] = useState<string | null>(null);
  const [notices, setNotices] = useState<OpsNotice[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data } = await creatorSupabase.auth.getSession();
      const accessToken = data.session?.access_token ?? null;
      setToken(accessToken);
      if (!accessToken) {
        setNotices([]);
        return;
      }
      const res = (await fetchOpsNotices(accessToken)) as {
        notices?: OpsNotice[];
        error?: string;
      };
      if (Array.isArray(res.notices)) {
        setNotices(res.notices);
      } else {
        setError(res.error || 'Could not load account notices.');
      }
    } catch {
      setError('Unable to reach account notices right now.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleMarkRead = async (id: string) => {
    if (!token) return;
    setNotices((prev) =>
      prev.map((n) => (n.id === id ? { ...n, is_read: 1 } : n))
    );
    await markOpsNoticeRead(token, id).catch(() => undefined);
  };

  const openAppealUrl = (url: string) => {
    try {
      const parsed = new URL(url);
      if (
        Platform.OS === 'web' &&
        (parsed.hostname === 'taffarus.com' ||
          parsed.hostname === window.location.hostname)
      ) {
        onNavigate(`${parsed.pathname}${parsed.search}`);
        return;
      }
    } catch {
      if (url.startsWith('/')) {
        onNavigate(url);
        return;
      }
    }
    Linking.openURL(url).catch(() => undefined);
  };

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <View style={styles.container}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => onNavigate('/settings')}
          accessibilityRole="button"
        >
          <Text style={styles.backText}>Back to Settings</Text>
        </TouchableOpacity>

        <Text style={styles.heading}>Account Notices</Text>
        <Text style={styles.subtitle}>
          Moderation records, status notices, and appeal links for your Taffarus account.
        </Text>

        {loading ? (
          <View style={styles.centerRow}>
            <ActivityIndicator color="#e8e8e6" />
            <Text style={styles.body}>Loading notices…</Text>
          </View>
        ) : !token ? (
          <View style={styles.panel}>
            <Text style={styles.panelTitle}>Sign in required</Text>
            <Text style={styles.body}>
              Sign in with your Taffarus account to review moderation and system notices.
            </Text>
            <TouchableOpacity
              style={styles.primaryBtn}
              onPress={() => onNavigate('/creators/login')}
            >
              <Text style={styles.primaryBtnText}>Sign in</Text>
            </TouchableOpacity>
          </View>
        ) : error ? (
          <View style={styles.panel}>
            <Text style={styles.panelTitle}>Could not load notices</Text>
            <Text style={styles.body}>{error}</Text>
            <TouchableOpacity style={styles.secondaryBtn} onPress={load}>
              <Text style={styles.secondaryBtnText}>Retry</Text>
            </TouchableOpacity>
          </View>
        ) : notices.length === 0 ? (
          <View style={styles.panel}>
            <Text style={styles.panelTitle}>No notices</Text>
            <Text style={styles.body}>
              Your account has no moderation warnings or system notices.
            </Text>
          </View>
        ) : (
          <View style={styles.list}>
            {notices.map((n) => {
              const unread = n.is_read === 0;
              return (
                <View key={n.id} style={styles.panel}>
                  <View style={styles.topRow}>
                    <Text style={styles.panelTitle}>{n.title}</Text>
                    {unread ? (
                      <View style={styles.badge}>
                        <Text style={styles.badgeText}>Unread</Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={styles.meta}>
                    {new Date(n.created_at).toLocaleString()}
                    {n.ref_id ? ` · ${n.ref_id}` : ''}
                  </Text>
                  <Text style={styles.body}>{n.body}</Text>
                  <View style={styles.actions}>
                    {n.appeal_url ? (
                      <TouchableOpacity
                        style={styles.primaryBtn}
                        onPress={() => openAppealUrl(n.appeal_url!)}
                      >
                        <Text style={styles.primaryBtnText}>Appeal decision</Text>
                      </TouchableOpacity>
                    ) : null}
                    {unread ? (
                      <TouchableOpacity
                        style={styles.secondaryBtn}
                        onPress={() => handleMarkRead(n.id)}
                      >
                        <Text style={styles.secondaryBtnText}>Mark as read</Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>
                </View>
              );
            })}
          </View>
        )}
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#121212',
  },
  content: {
    paddingHorizontal: 24,
    paddingVertical: 40,
    alignItems: 'center',
  },
  container: {
    width: '100%',
    maxWidth: 680,
    gap: 20,
  },
  backBtn: {
    alignSelf: 'flex-start',
    paddingVertical: 6,
  },
  backText: {
    color: '#a8a8a5',
    fontSize: 13,
  },
  heading: {
    color: '#e8e8e6',
    fontSize: 28,
    fontWeight: '600',
    letterSpacing: -0.4,
  },
  subtitle: {
    color: '#a8a8a5',
    fontSize: 14,
    lineHeight: 20,
  },
  centerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 24,
  },
  list: {
    gap: 14,
  },
  panel: {
    backgroundColor: '#181818',
    borderRadius: 4,
    padding: 20,
    gap: 10,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  panelTitle: {
    color: '#e8e8e6',
    fontSize: 15.5,
    fontWeight: '600',
    flex: 1,
  },
  badge: {
    backgroundColor: '#e8e8e6',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 4,
  },
  badgeText: {
    color: '#121212',
    fontSize: 11,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  meta: {
    color: '#70706d',
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
  body: {
    color: '#a8a8a5',
    fontSize: 14,
    lineHeight: 21,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 6,
  },
  primaryBtn: {
    backgroundColor: '#e8e8e6',
    borderRadius: 4,
    paddingVertical: 9,
    paddingHorizontal: 14,
  },
  primaryBtnText: {
    color: '#121212',
    fontSize: 13,
    fontWeight: '600',
  },
  secondaryBtn: {
    backgroundColor: '#202020',
    borderRadius: 4,
    paddingVertical: 9,
    paddingHorizontal: 14,
  },
  secondaryBtnText: {
    color: '#e8e8e6',
    fontSize: 13,
  },
});
