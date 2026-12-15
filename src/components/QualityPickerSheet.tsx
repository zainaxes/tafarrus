import React, { useEffect } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ENCORE, TABULAR_NUMS_STYLE } from '../constants/encoreTheme';
import { useLawaih } from '../context/LawaihContext';
import { getAvailableQualities, formatBytes } from '../services/offlineStorage';
import { DownloadQuality } from '../types/catalog';
import { SmartArtwork } from './SmartArtwork';
import { LAWAIH_TOKENS } from '../theme/tokens';
import { canDownloadTrack } from '../utils/trackCapabilities';

export const QualityPickerSheet: React.FC = () => {
  const {
    downloadSheetTrack,
    closeDownloadSheet,
    startDownload,
    deleteDownload,
    downloads,
    showToast,
  } = useLawaih();

  useEffect(() => {
    if (!downloadSheetTrack || Platform.OS !== 'web') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeDownloadSheet();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [downloadSheetTrack, closeDownloadSheet]);

  if (!downloadSheetTrack || !canDownloadTrack(downloadSheetTrack)) return null;

  const options = getAvailableQualities(downloadSheetTrack);
  const existing = downloads.find((d) => d.trackId === downloadSheetTrack.id);

  const handleSelect = async (quality: DownloadQuality) => {
    const target = downloadSheetTrack;
    closeDownloadSheet();
    showToast(`Saving "${target.title}" offline…`);
    try {
      await startDownload(target, quality);
      showToast('Saved for offline listening');
    } catch {
      showToast('Download failed. Stream may be unavailable right now.');
    }
  };

  const handleRemove = async () => {
    const id = downloadSheetTrack.id;
    closeDownloadSheet();
    await deleteDownload(id);
    showToast('Removed offline download');
  };

  return (
    <Modal
      visible={Boolean(downloadSheetTrack)}
      transparent
      animationType="slide"
      onRequestClose={closeDownloadSheet}
    >
      <Pressable style={styles.backdrop} onPress={closeDownloadSheet}>
        <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
          <View style={styles.handle} />

          <View style={styles.headerRow}>
            <SmartArtwork
              uri={downloadSheetTrack.cover_url}
              title={downloadSheetTrack.title}
              size={48}
              borderRadius={6}
              style={{ marginRight: 12 }}
            />
            <View style={styles.headerMeta}>
              <Text style={styles.title} numberOfLines={1}>
                {downloadSheetTrack.title}
              </Text>
              <Text style={styles.subtitle} numberOfLines={1}>
                {downloadSheetTrack.reciter?.name || 'Taffarus'} · Save for offline
              </Text>
            </View>
            <TouchableOpacity
              onPress={closeDownloadSheet}
              style={styles.closeBtn}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Close download options"
            >
              <Ionicons name="close" size={22} color={ENCORE.textSecondary} />
            </TouchableOpacity>
          </View>

          <Text style={styles.sectionLabel}>Download quality</Text>

          {options.map((opt) => {
            const isCurrent = existing?.quality === opt.quality;
            return (
              <TouchableOpacity
                key={opt.quality}
                style={[styles.optionRow, isCurrent && styles.optionRowActive]}
                onPress={() => handleSelect(opt.quality)}
                activeOpacity={0.75}
              >
                <View style={styles.optionIcon}>
                  <Ionicons
                    name={opt.isVideo ? 'videocam-outline' : 'musical-notes-outline'}
                    size={20}
                    color={isCurrent ? ENCORE.accentPrimary : ENCORE.textPrimary}
                  />
                </View>
                <View style={styles.optionText}>
                  <Text style={styles.optionTitle}>{opt.label}</Text>
                  <Text style={styles.optionSub}>{opt.subtitle}</Text>
                </View>
                {isCurrent ? (
                  <View style={styles.badge}>
                    <Ionicons
                      name="checkmark-circle"
                      size={18}
                      color={ENCORE.stateSuccess}
                    />
                    <Text style={styles.badgeText}>
                      {formatBytes(existing.fileSizeBytes)}
                    </Text>
                  </View>
                ) : (
                  <Ionicons
                    name="arrow-down-circle-outline"
                    size={22}
                    color={ENCORE.textSecondary}
                  />
                )}
              </TouchableOpacity>
            );
          })}

          {Platform.OS === 'web' && (downloadSheetTrack.audio_320k_url || downloadSheetTrack.audio_64k_url) ? (
            <TouchableOpacity
              style={styles.optionRow}
              onPress={() => {
                const mediaUrl =
                  downloadSheetTrack.audio_320k_url || downloadSheetTrack.audio_64k_url;
                if (!mediaUrl || typeof document === 'undefined') return;
                const safeName =
                  `${downloadSheetTrack.title}`
                    .replace(/[^a-zA-Z0-9\u0600-\u06FF\s_-]+/g, '')
                    .trim()
                    .slice(0, 80) || 'lawaih-audio';
                const downloadHref = `/api/media?url=${encodeURIComponent(
                  mediaUrl
                )}&download=1&filename=${encodeURIComponent(`${safeName}.mp3`)}`;
                const a = document.createElement('a');
                a.href = downloadHref;
                a.download = `${safeName}.mp3`;
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
                closeDownloadSheet();
                showToast(`Downloading "${downloadSheetTrack.title}.mp3"…`);
              }}
              activeOpacity={0.75}
            >
              <View style={styles.optionIcon}>
                <Ionicons name="download-outline" size={20} color={ENCORE.accentPrimary} />
              </View>
              <View style={styles.optionText}>
                <Text style={styles.optionTitle}>Save MP3 to device</Text>
                <Text style={styles.optionSub}>Download MP3 for external players</Text>
              </View>
              <Ionicons name="open-outline" size={20} color={ENCORE.textSecondary} />
            </TouchableOpacity>
          ) : null}

          {existing ? (
            <TouchableOpacity
              style={styles.removeBtn}
              onPress={handleRemove}
              activeOpacity={0.75}
            >
              <Ionicons name="trash-outline" size={18} color={ENCORE.stateDanger} />
              <Text style={styles.removeText}>Remove offline download</Text>
            </TouchableOpacity>
          ) : null}
        </Pressable>
      </Pressable>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: ENCORE.bgOverlay,
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: ENCORE.bgFlyout,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 32,
    maxWidth: 540,
    width: '100%',
    alignSelf: 'center',
    borderWidth: 1,
    borderColor: ENCORE.borderSubtle,
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 9999,
    backgroundColor: ENCORE.borderStrong,
    alignSelf: 'center',
    marginBottom: 16,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
  },
  cover: {
    width: 48,
    height: 48,
    borderRadius: 6,
    marginRight: 12,
    backgroundColor: LAWAIH_TOKENS.bgCharcoal,
  },
  headerMeta: {
    flex: 1,
  },
  title: {
    color: ENCORE.textPrimary,
    fontSize: 16,
    fontWeight: '600',
  },
  subtitle: {
    color: ENCORE.textSecondary,
    fontSize: 13,
    marginTop: 2,
  },
  closeBtn: {
    padding: 8,
  },
  sectionLabel: {
    color: ENCORE.textSubdued,
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 1,
    marginBottom: 12,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: ENCORE.bgElevated,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 8,
    marginBottom: 8,
  },
  optionRowActive: {
    borderWidth: 1,
    borderColor: ENCORE.accentPrimary,
  },
  optionIcon: {
    width: 34,
    height: 34,
    borderRadius: 9999,
    backgroundColor: ENCORE.bgSurface,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  optionText: {
    flex: 1,
  },
  optionTitle: {
    color: ENCORE.textPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  optionSub: {
    color: ENCORE.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  badgeText: {
    color: ENCORE.stateSuccess,
    fontSize: 12,
    fontWeight: '600',
    ...TABULAR_NUMS_STYLE,
  },
  removeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    marginTop: 4,
  },
  removeText: {
    color: ENCORE.stateDanger,
    fontSize: 14,
    fontWeight: '600',
  },
});
