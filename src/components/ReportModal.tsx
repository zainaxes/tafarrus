import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ENCORE } from '../constants/encoreTheme';
import { useLawaih } from '../context/LawaihContext';
import { submitContentReport } from '../services/catalogService';
import { submitStructuredReport } from '../services/exploreAndPlaylistService';
import { LAWAIH_TOKENS } from '../theme/tokens';
import {
  resolveCreatorIdentity,
  useBlockedCreators,
} from '../features/moderation/BlockedCreatorsStore';

const REASONS = [
  'Contains musical instruments',
  'Non-Sunni / Aqidah governance concern',
  'Rights-holder copyright takedown',
  'Broken stream or incorrect metadata',
];

export const ReportModal: React.FC = () => {
  const { reportModalOpen, reportModalTrack, closeReportModal } = useLawaih();
  const [reason, setReason] = useState(REASONS[0]);
  const [details, setDetails] = useState('');
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [alsoBlockCreator, setAlsoBlockCreator] = useState(false);
  const [blockedFromModal, setBlockedFromModal] = useState(false);
  const { isCreatorBlocked, blockCreator } = useBlockedCreators();
  const creatorTarget = resolveCreatorIdentity(reportModalTrack);
  const creatorAlreadyBlocked = creatorTarget
    ? isCreatorBlocked(creatorTarget.id, creatorTarget.aliases)
    : false;

  useEffect(() => {
    if (!reportModalOpen || Platform.OS !== 'web') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSubmitted(false);
        setErrorMsg(null);
        closeReportModal();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [reportModalOpen, closeReportModal]);

  if (!reportModalOpen) return null;

  const handleSubmit = async () => {
    setSubmitting(true);
    setErrorMsg(null);
    try {
      await Promise.allSettled([
        submitStructuredReport({
          entityType: 'track',
          entityId: reportModalTrack?.id || null,
          reason,
          notes: [details.trim(), email.trim() ? `Contact: ${email.trim()}` : '']
            .filter(Boolean)
            .join(' | '),
        }),
        submitContentReport({
          trackId: reportModalTrack?.id || null,
          trackTitle: reportModalTrack?.title || 'General / Rights Request',
          itemUrl:
            reportModalTrack?.audio_320k_url ||
            reportModalTrack?.audio_64k_url ||
            reportModalTrack?.video_720p_url ||
            reportModalTrack?.video_480p_url ||
            null,
          reason,
          details: details.trim(),
          reporterEmail: email.trim(),
        }),
      ]);
      if (alsoBlockCreator && creatorTarget && !creatorAlreadyBlocked) {
        await blockCreator({ ...creatorTarget, reason });
        setBlockedFromModal(true);
      }
      setSubmitted(true);
      setDetails('');
    } catch (e: any) {
      setErrorMsg(e?.message || 'Could not submit report right now.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleClose = () => {
    setSubmitted(false);
    setErrorMsg(null);
    setAlsoBlockCreator(false);
    setBlockedFromModal(false);
    closeReportModal();
  };

  return (
    <Modal
      visible={reportModalOpen}
      transparent
      animationType="fade"
      onRequestClose={handleClose}
    >
      <Pressable style={styles.backdrop} onPress={handleClose}>
        <Pressable style={styles.card} onPress={(e) => e.stopPropagation()}>
          <View style={styles.headerRow}>
            <Text style={styles.title}>Report or rights removal</Text>
            <TouchableOpacity
              onPress={handleClose}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Close report dialog"
            >
              <Ionicons name="close" size={22} color={ENCORE.textSecondary} />
            </TouchableOpacity>
          </View>

          {reportModalTrack ? (
            <Text style={styles.trackLabel} numberOfLines={1}>
              Item: {reportModalTrack.title}
            </Text>
          ) : null}

          {submitted ? (
            <View style={styles.successBox}>
              <Ionicons
                name="checkmark-circle"
                size={40}
                color={ENCORE.stateSuccess}
              />
              <Text style={styles.successTitle}>Report submitted</Text>
              <Text style={styles.successText}>
                A community member will contact you soon.
              </Text>
              {creatorTarget && !creatorAlreadyBlocked && !blockedFromModal ? (
                <TouchableOpacity
                  style={[
                    styles.doneBtn,
                    { backgroundColor: LAWAIH_TOKENS.stateDangerSurface, borderWidth: 1, borderColor: ENCORE.stateDanger },
                  ]}
                  onPress={async () => {
                    await blockCreator({ ...creatorTarget, reason });
                    setBlockedFromModal(true);
                  }}
                >
                  <Text style={[styles.doneBtnText, { color: ENCORE.stateDanger }]}>
                    Block {creatorTarget.displayName}
                  </Text>
                </TouchableOpacity>
              ) : blockedFromModal && creatorTarget ? (
                <Text style={{ color: ENCORE.stateSuccess, fontSize: 13, fontWeight: '600' }}>
                  {creatorTarget.displayName} is now blocked from your feeds.
                </Text>
              ) : null}
              <TouchableOpacity style={styles.doneBtn} onPress={handleClose}>
                <Text style={styles.doneBtnText}>Close</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <>
              <Text style={styles.label}>Reason</Text>
              {REASONS.map((r) => (
                <TouchableOpacity
                  key={r}
                  style={[styles.reasonRow, reason === r && styles.reasonActive]}
                  onPress={() => setReason(r)}
                >
                  <Ionicons
                    name={reason === r ? 'radio-button-on' : 'radio-button-off'}
                    size={18}
                    color={
                      reason === r ? ENCORE.accentPrimary : ENCORE.textSubdued
                    }
                  />
                  <Text style={styles.reasonText}>{r}</Text>
                </TouchableOpacity>
              ))}

              <Text style={styles.label}>Details (optional)</Text>
              <TextInput
                style={styles.textarea}
                placeholder="Describe timestamp, speaker, or rights claim…"
                placeholderTextColor={ENCORE.textSubdued}
                accessibilityLabel="Details"
                multiline
                value={details}
                onChangeText={setDetails}
              />

              <Text style={styles.label}>Contact email (for rights holders)</Text>
              <TextInput
                style={styles.input}
                placeholder="you@example.com"
                placeholderTextColor={ENCORE.textSubdued}
                accessibilityLabel="Contact email"
                keyboardType="email-address"
                autoComplete="email"
                autoCapitalize="none"
                spellCheck={false}
                value={email}
                onChangeText={setEmail}
              />

              {creatorTarget && !creatorAlreadyBlocked ? (
                <TouchableOpacity
                  style={styles.reasonRow}
                  onPress={() => setAlsoBlockCreator((v) => !v)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: alsoBlockCreator }}
                >
                  <Ionicons
                    name={alsoBlockCreator ? 'checkbox' : 'square-outline'}
                    size={18}
                    color={alsoBlockCreator ? ENCORE.stateDanger : ENCORE.textSubdued}
                  />
                  <Text style={styles.reasonText}>
                    Also block {creatorTarget.displayName}
                  </Text>
                </TouchableOpacity>
              ) : null}

              {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}

              <TouchableOpacity
                style={[styles.submitBtn, submitting && { opacity: 0.5 }]}
                onPress={handleSubmit}
                disabled={submitting}
              >
                {submitting ? (
                  <ActivityIndicator color={ENCORE.accentOnPrimary} />
                ) : (
                  <Text style={styles.submitText}>Submit report</Text>
                )}
              </TouchableOpacity>
            </>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: ENCORE.bgOverlay,
    justifyContent: 'center',
    padding: 16,
  },
  card: {
    backgroundColor: ENCORE.bgFlyout,
    borderRadius: 12,
    padding: 20,
    maxWidth: 480,
    width: '100%',
    alignSelf: 'center',
    borderWidth: 1,
    borderColor: ENCORE.borderSubtle,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  title: {
    color: LAWAIH_TOKENS.textPrimary,
    fontSize: 18,
    fontWeight: '600',
  },
  trackLabel: {
    color: ENCORE.textSecondary,
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 12,
  },
  label: {
    color: LAWAIH_TOKENS.textSubdued,
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.8,
    marginTop: 12,
    marginBottom: 4,
  },
  reasonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
    backgroundColor: ENCORE.bgSurface,
    borderWidth: 1,
    borderColor: 'transparent',
    marginBottom: 8,
  },
  reasonActive: {
    borderColor: LAWAIH_TOKENS.accentPrimary,
  },
  reasonText: {
    color: LAWAIH_TOKENS.textPrimary,
    fontSize: 14,
  },
  textarea: {
    backgroundColor: ENCORE.bgSurface,
    color: LAWAIH_TOKENS.textPrimary,
    borderRadius: 8,
    padding: 12,
    minHeight: 72,
    textAlignVertical: 'top',
    fontSize: 14,
    borderWidth: 1,
    borderColor: ENCORE.borderSubtle,
  },
  input: {
    backgroundColor: ENCORE.bgSurface,
    color: LAWAIH_TOKENS.textPrimary,
    borderRadius: 8,
    paddingHorizontal: 12,
    height: 42,
    fontSize: 14,
    borderWidth: 1,
    borderColor: ENCORE.borderSubtle,
  },
  errorText: {
    color: ENCORE.stateDanger,
    fontSize: 12,
    marginTop: 8,
  },
  submitBtn: {
    backgroundColor: ENCORE.accentPrimary,
    borderRadius: 9999,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 16,
  },
  submitText: {
    color: ENCORE.accentOnPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  successBox: {
    alignItems: 'center',
    paddingVertical: 16,
    gap: 12,
  },
  successTitle: {
    color: ENCORE.textPrimary,
    fontSize: 18,
    fontWeight: '600',
  },
  successText: {
    color: ENCORE.textSecondary,
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
  doneBtn: {
    backgroundColor: ENCORE.accentPrimary,
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 9999,
    marginTop: 8,
  },
  doneBtnText: {
    color: ENCORE.accentOnPrimary,
    fontWeight: '600',
  },
  directEmailNote: {
    color: ENCORE.textSubdued,
    fontSize: 12,
    textAlign: 'center',
    marginTop: 12,
  },
});
