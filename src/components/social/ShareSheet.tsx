import React, { useCallback, useMemo, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as Linking from 'expo-linking';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { ShareChannel, TrafficSource } from '../../../shared/telemetry';
import { recordShare } from '../../services/engagementClient';
import { getVisitorShortRef } from '../../services/realtimeHub';
import { formatCompactCount, useTrackMetrics } from '../../store/realtimeSocialStore';

export interface ShareUrlParams {
  trackId: string;
  visitorShort?: string;
  timestampSeconds?: number;
  includeTimestamp?: boolean;
  origin?: string;
}

/**
 * Pure canonical share link builder with attribution params (`?src=share&ref=...`)
 * and optional timestamp (`&t=...`).
 */
export function buildShareUrl({
  trackId,
  visitorShort,
  timestampSeconds = 0,
  includeTimestamp = false,
  origin = 'https://taffarus.com',
}: ShareUrlParams): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const ref = (visitorShort || getVisitorShortRef()).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 12) || 'guest';
  const params = new URLSearchParams({
    src: 'share',
    ref,
  });
  const sec = Math.max(0, Math.floor(Number.isFinite(timestampSeconds) ? timestampSeconds : 0));
  if (includeTimestamp && sec > 0) {
    params.set('t', String(sec));
  }
  return `${cleanOrigin}/track/${encodeURIComponent(trackId)}?${params.toString()}`;
}

export function formatTimestampMmSs(seconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through
  }
  try {
    if (typeof document !== 'undefined') {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    }
  } catch {
    // ignore
  }
  return false;
}

export interface ShareSheetProps {
  visible: boolean;
  trackId: string;
  trackTitle: string;
  creatorName?: string;
  currentSeconds?: number;
  trafficSource?: TrafficSource;
  onClose: () => void;
}

/**
 * Monochrome Share Engine sheet supporting Native Web Share API, direct copy link,
 * optional timestamp link (`?t=`), WhatsApp, Telegram, and X.
 * Fires `POST /api/engage/share` immediately on user selection.
 */
export const ShareSheet = React.memo(function ShareSheet({
  visible,
  trackId,
  trackTitle,
  creatorName,
  currentSeconds = 0,
  trafficSource = 'direct',
  onClose,
}: ShareSheetProps) {
  const [includeTimestamp, setIncludeTimestamp] = useState(false);
  const [copied, setCopied] = useState(false);
  const metrics = useTrackMetrics(trackId);

  const safeSeconds = Math.max(0, Math.floor(currentSeconds));
  const shareUrl = useMemo(
    () =>
      buildShareUrl({
        trackId,
        timestampSeconds: safeSeconds,
        includeTimestamp,
      }),
    [trackId, safeSeconds, includeTimestamp]
  );

  const shareText = creatorName ? `${trackTitle} — ${creatorName}` : trackTitle;
  const supportsNativeShare =
    Platform.OS === 'web' && typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const dispatchShareMetric = useCallback(
    (channel: ShareChannel) => {
      void recordShare(trackId, channel, trafficSource);
    },
    [trackId, trafficSource]
  );

  const handleCopyLink = useCallback(async () => {
    dispatchShareMetric('copy_link');
    const ok = await copyTextToClipboard(shareUrl);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  }, [dispatchShareMetric, shareUrl]);

  const handleNativeShare = useCallback(async () => {
    if (!supportsNativeShare) return;
    dispatchShareMetric('native_share');
    try {
      await navigator.share({
        title: trackTitle,
        text: shareText,
        url: shareUrl,
      });
      onClose();
    } catch {
      // User dismissed OS share sheet
    }
  }, [supportsNativeShare, dispatchShareMetric, trackTitle, shareText, shareUrl, onClose]);

  const handleChannelUrl = useCallback(
    (channel: 'whatsapp' | 'telegram' | 'x') => {
      dispatchShareMetric(channel);
      let target = '';
      if (channel === 'whatsapp') {
        target = `https://wa.me/?text=${encodeURIComponent(`${shareText} ${shareUrl}`)}`;
      } else if (channel === 'telegram') {
        target = `https://t.me/share/url?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(shareText)}`;
      } else {
        target = `https://x.com/intent/tweet?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(shareText)}`;
      }
      void Linking.openURL(target).catch(() => {});
      onClose();
    },
    [dispatchShareMetric, shareText, shareUrl, onClose]
  );

  if (!visible) return null;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
          <View style={styles.header}>
            <View style={styles.headerMeta}>
              <Text style={styles.heading}>Share</Text>
              <Text style={styles.shareCount} numberOfLines={1}>
                {formatCompactCount(metrics.shares)}
              </Text>
            </View>
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close share sheet"
              style={styles.closeBtn}
            >
              <Ionicons name="close" size={18} color="#D4D4D4" />
            </Pressable>
          </View>

          <Text style={styles.trackTitle} numberOfLines={2}>
            {trackTitle}
          </Text>

          {safeSeconds > 0 ? (
            <Pressable
              onPress={() => setIncludeTimestamp((prev) => !prev)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: includeTimestamp }}
              style={styles.timestampRow}
            >
              <View style={[styles.checkbox, includeTimestamp && styles.checkboxChecked]}>
                {includeTimestamp ? <Ionicons name="checkmark" size={12} color="#0A0A0A" /> : null}
              </View>
              <Text style={styles.timestampLabel}>
                Start at {formatTimestampMmSs(safeSeconds)}
              </Text>
            </Pressable>
          ) : null}

          <View style={styles.urlBox}>
            <Text style={styles.urlText} numberOfLines={1}>
              {shareUrl}
            </Text>
            <Pressable
              onPress={() => void handleCopyLink()}
              accessibilityRole="button"
              accessibilityLabel="Copy link"
              style={[styles.copyBtn, copied && styles.copyBtnDone]}
            >
              <Text style={[styles.copyBtnText, copied && styles.copyBtnTextDone]}>
                {copied ? '✓ Copied' : 'Copy'}
              </Text>
            </Pressable>
          </View>

          <View style={styles.channelRow}>
            {supportsNativeShare ? (
              <Pressable
                onPress={() => void handleNativeShare()}
                accessibilityRole="button"
                accessibilityLabel="Native share"
                style={styles.channelBtn}
              >
                <Ionicons name="share-outline" size={18} color="#E5E5E5" />
                <Text style={styles.channelText}>Device</Text>
              </Pressable>
            ) : null}

            <Pressable
              onPress={() => handleChannelUrl('whatsapp')}
              accessibilityRole="button"
              accessibilityLabel="Share on WhatsApp"
              style={styles.channelBtn}
            >
              <Ionicons name="logo-whatsapp" size={18} color="#E5E5E5" />
              <Text style={styles.channelText}>WhatsApp</Text>
            </Pressable>

            <Pressable
              onPress={() => handleChannelUrl('telegram')}
              accessibilityRole="button"
              accessibilityLabel="Share on Telegram"
              style={styles.channelBtn}
            >
              <Ionicons name="paper-plane-outline" size={18} color="#E5E5E5" />
              <Text style={styles.channelText}>Telegram</Text>
            </Pressable>

            <Pressable
              onPress={() => handleChannelUrl('x')}
              accessibilityRole="button"
              accessibilityLabel="Share on X"
              style={styles.channelBtn}
            >
              <Ionicons name="logo-twitter" size={18} color="#E5E5E5" />
              <Text style={styles.channelText}>X</Text>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
});

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.68)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  sheet: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: '#141414',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    padding: 18,
    gap: 14,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  heading: {
    color: '#E5E5E5',
    fontSize: 15,
    fontWeight: '600',
  },
  shareCount: {
    color: '#C7C7C7',
    fontSize: 12,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
    ...(Platform.OS === 'web' ? ({ fontVariantNumeric: 'tabular-nums' } as any) : {}),
  },
  closeBtn: {
    minWidth: 40,
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
  },
  trackTitle: {
    color: '#C7C7C7',
    fontSize: 13,
    lineHeight: 20,
  },
  timestampRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 40,
  },
  checkbox: {
    width: 18,
    height: 18,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.46)',
    backgroundColor: '#0A0A0A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxChecked: {
    backgroundColor: '#FFFFFF',
    borderColor: '#FFFFFF',
  },
  timestampLabel: {
    color: '#F5F5F5',
    fontSize: 13,
    fontVariant: ['tabular-nums'],
    ...(Platform.OS === 'web' ? ({ fontVariantNumeric: 'tabular-nums' } as any) : {}),
  },
  urlBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#0A0A0A',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.38)',
    borderRadius: 8,
    paddingLeft: 12,
    paddingRight: 4,
    minHeight: 44,
  },
  urlText: {
    flex: 1,
    color: '#C7C7C7',
    fontSize: 12,
  },
  copyBtn: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: 6,
    backgroundColor: '#F5F5F5',
    borderWidth: 1.5,
    borderColor: '#F5F5F5',
    justifyContent: 'center',
    alignItems: 'center',
  },
  copyBtnDone: {
    backgroundColor: '#121212',
    borderColor: '#FFFFFF',
  },
  copyBtnText: {
    color: '#0A0A0A',
    fontSize: 12,
    fontWeight: '700',
  },
  copyBtnTextDone: {
    color: '#FFFFFF',
  },
  channelRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  channelBtn: {
    flex: 1,
    minWidth: 84,
    minHeight: 44,
    borderRadius: 8,
    backgroundColor: '#1D1D1D',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 10,
  },
  channelText: {
    color: '#E5E5E5',
    fontSize: 12,
    fontWeight: '500',
  },
});
