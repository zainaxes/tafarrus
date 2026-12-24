import React, { useState } from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { submitOpsReport } from '../lib/opsBridge';

export interface OpsReportDrawerProps {
  visible: boolean;
  onClose: () => void;
  surface: string;
  targetType: string;
  targetId: string;
  reporterId?: string | null;
  context?: Record<string, unknown>;
}

const CATEGORIES = [
  'audio_issue',
  'text_typo',
  'translation_error',
  'policy_violation',
  'copyright',
  'app_bug',
  'other',
];

export function OpsReportDrawer({
  visible,
  onClose,
  surface,
  targetType,
  targetId,
  reporterId = null,
  context = {},
}: OpsReportDrawerProps) {
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [note, setNote] = useState('');
  const [guestEmail, setGuestEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<{ code?: string; error?: string } | null>(null);

  const handleSubmit = async () => {
    setSubmitting(true);
    setResult(null);
    try {
      const res = (await submitOpsReport({
        surface,
        targetType,
        targetId,
        category,
        userNote: note.trim() || undefined,
        reporterId,
        guestEmail: reporterId ? null : guestEmail.trim() || null,
        context,
      })) as { ok?: boolean; trackingCode?: string; error?: string };

      if (res.ok && res.trackingCode) {
        setResult({ code: res.trackingCode });
        setNote('');
      } else {
        setResult({ error: res.error || 'Could not submit report.' });
      }
    } catch {
      setResult({ error: 'Network error. Please try again.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleClose = () => {
    setResult(null);
    onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={handleClose}>
      <Pressable style={styles.scrim} onPress={handleClose}>
        <Pressable style={styles.sheet} onPress={() => {}}>
          <Text style={styles.title}>Report Issue</Text>
          <Text style={styles.subtitle}>
            {targetType}: {targetId}
          </Text>

          {result?.code ? (
            <View style={styles.confirmBox}>
              <Text style={styles.confirmTitle}>Report received</Text>
              <Text style={styles.confirmBody}>
                Tracking code: {result.code}
              </Text>
              <Pressable style={styles.primaryBtn} onPress={handleClose}>
                <Text style={styles.primaryBtnText}>Done</Text>
              </Pressable>
            </View>
          ) : (
            <>
              <View style={styles.pills}>
                {CATEGORIES.map((c) => {
                  const active = category === c;
                  return (
                    <Pressable
                      key={c}
                      onPress={() => setCategory(c)}
                      style={[styles.pill, active && styles.pillActive]}
                    >
                      <Text style={[styles.pillText, active && styles.pillTextActive]}>
                        {c.replace(/_/g, ' ')}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <TextInput
                style={[styles.input, styles.textarea]}
                placeholder="Describe what needs attention..."
                placeholderTextColor="#70706d"
                multiline
                value={note}
                onChangeText={setNote}
              />

              {!reporterId && (
                <TextInput
                  style={styles.input}
                  placeholder="Email for update notice (optional)"
                  placeholderTextColor="#70706d"
                  keyboardType="email-address"
                  autoCapitalize="none"
                  value={guestEmail}
                  onChangeText={setGuestEmail}
                />
              )}

              {result?.error && <Text style={styles.errorText}>{result.error}</Text>}

              <View style={styles.row}>
                <Pressable style={styles.ghostBtn} onPress={handleClose} disabled={submitting}>
                  <Text style={styles.ghostBtnText}>Cancel</Text>
                </Pressable>
                <Pressable
                  style={[styles.primaryBtn, submitting && styles.disabled]}
                  onPress={handleSubmit}
                  disabled={submitting}
                >
                  <Text style={styles.primaryBtnText}>
                    {submitting ? 'Sending...' : 'Submit Report'}
                  </Text>
                </Pressable>
              </View>
            </>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: {
    flex: 1,
    backgroundColor: 'rgba(12, 12, 12, 0.72)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  sheet: {
    width: '100%',
    maxWidth: 460,
    backgroundColor: '#181818',
    borderRadius: 4,
    padding: 22,
    gap: 14,
  },
  title: {
    color: '#e8e8e6',
    fontSize: 18,
    fontWeight: '600',
  },
  subtitle: {
    color: '#a8a8a5',
    fontSize: 12.5,
  },
  pills: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  pill: {
    backgroundColor: '#202020',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 4,
  },
  pillActive: {
    backgroundColor: '#e8e8e6',
  },
  pillText: {
    color: '#a8a8a5',
    fontSize: 12,
  },
  pillTextActive: {
    color: '#121212',
    fontWeight: '500',
  },
  input: {
    backgroundColor: '#202020',
    color: '#e8e8e6',
    borderRadius: 4,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13.5,
  },
  textarea: {
    minHeight: 88,
    textAlignVertical: 'top',
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 4,
  },
  primaryBtn: {
    backgroundColor: '#e8e8e6',
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 4,
  },
  primaryBtnText: {
    color: '#121212',
    fontSize: 13,
    fontWeight: '600',
  },
  ghostBtn: {
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  ghostBtnText: {
    color: '#a8a8a5',
    fontSize: 13,
  },
  confirmBox: {
    gap: 12,
    paddingVertical: 8,
  },
  confirmTitle: {
    color: '#e8e8e6',
    fontSize: 15,
    fontWeight: '600',
  },
  confirmBody: {
    color: '#a8a8a5',
    fontSize: 13.5,
  },
  errorText: {
    color: '#e8e8e6',
    fontSize: 12.5,
  },
  disabled: {
    opacity: 0.5,
  },
});
