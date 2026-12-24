import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { getOpsAppeal, submitOpsAppeal } from '../lib/opsBridge';

interface AppealScreenProps {
  actionId: string;
  onNavigate: (path: string) => void;
}

interface AppealPayload {
  action?: {
    id: string;
    actionType: string;
    targetType: string;
    lockedPermission: string | null;
    publicReason: string;
    expiresAt: number | null;
    status: string;
    isReversible: boolean;
    createdAt: number;
  };
  canSubmit?: boolean;
  appeal?: {
    id: string;
    status: string;
    user_explanation: string;
    decision_note: string | null;
    created_at: number;
    decided_at: number | null;
  } | null;
  error?: string;
}

function readTokenFromLocation(): string {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return '';
  return new URLSearchParams(window.location.search).get('t') || '';
}

function formatActionLabel(raw: string): string {
  return raw.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export const AppealScreen: React.FC<AppealScreenProps> = ({
  actionId,
  onNavigate,
}) => {
  const token = useMemo(() => readTokenFromLocation(), [actionId]);
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<AppealPayload | null>(null);
  const [explanation, setExplanation] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedId, setSubmittedId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (!token) {
      setData({ error: 'This appeal link is missing its verification token.' });
      setLoading(false);
      return;
    }

    setLoading(true);
    getOpsAppeal(actionId, token)
      .then((res) => {
        if (!active) return;
        setData(res as AppealPayload);
      })
      .catch(() => {
        if (!active) return;
        setData({ error: 'Unable to verify this appeal link right now.' });
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [actionId, token]);

  const handleSubmit = async () => {
    const trimmed = explanation.trim();
    if (trimmed.length < 10 || trimmed.length > 500) {
      setSubmitError('Please write between 10 and 500 characters.');
      return;
    }

    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = (await submitOpsAppeal(actionId, token, trimmed)) as {
        ok?: boolean;
        appealId?: string;
        error?: string;
      };
      if (res.ok && res.appealId) {
        setSubmittedId(res.appealId);
        setData((prev) =>
          prev
            ? {
                ...prev,
                canSubmit: false,
                appeal: {
                  id: res.appealId!,
                  status: 'open',
                  user_explanation: trimmed,
                  decision_note: null,
                  created_at: Date.now(),
                  decided_at: null,
                },
              }
            : prev
        );
      } else {
        setSubmitError(res.error || 'Could not submit your appeal.');
      }
    } catch {
      setSubmitError('Network error while submitting your appeal.');
    } finally {
      setSubmitting(false);
    }
  };

  const action = data?.action;
  const appeal = data?.appeal;

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.container}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => onNavigate('/')}
          accessibilityRole="button"
        >
          <Text style={styles.backText}>Back to Taffarus</Text>
        </TouchableOpacity>

        <Text style={styles.heading}>Moderation Appeal</Text>
        <Text style={styles.meta}>Reference: {actionId}</Text>

        {loading ? (
          <View style={styles.centerRow}>
            <ActivityIndicator color="#e8e8e6" />
            <Text style={styles.body}>Verifying appeal link…</Text>
          </View>
        ) : data?.error || !action ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Link unavailable</Text>
            <Text style={styles.body}>
              {data?.error || 'This action reference could not be found.'}
            </Text>
          </View>
        ) : (
          <>
            <View style={styles.section}>
              <Text style={styles.label}>Action</Text>
              <Text style={styles.value}>
                {formatActionLabel(action.actionType)}
                {action.lockedPermission ? ` (${action.lockedPermission})` : ''}
              </Text>

              <Text style={styles.label}>Reason</Text>
              <Text style={styles.value}>{action.publicReason}</Text>

              <Text style={styles.label}>Status</Text>
              <Text style={styles.value}>{formatActionLabel(action.status)}</Text>

              <Text style={styles.label}>Recorded</Text>
              <Text style={styles.value}>
                {new Date(action.createdAt).toLocaleString()}
              </Text>

              {action.expiresAt ? (
                <>
                  <Text style={styles.label}>Ends</Text>
                  <Text style={styles.value}>
                    {new Date(action.expiresAt).toLocaleString()}
                  </Text>
                </>
              ) : null}
            </View>

            {appeal ? (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>
                  {submittedId ? 'Appeal submitted' : 'Existing appeal'}
                </Text>
                <Text style={styles.meta}>
                  Appeal ID: {appeal.id} · Status: {formatActionLabel(appeal.status)}
                </Text>
                <Text style={styles.label}>Your statement</Text>
                <Text style={styles.body}>{appeal.user_explanation}</Text>
                {appeal.decision_note ? (
                  <>
                    <Text style={styles.label}>Reviewer note</Text>
                    <Text style={styles.body}>{appeal.decision_note}</Text>
                  </>
                ) : null}
              </View>
            ) : data.canSubmit ? (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Submit a review request</Text>
                <Text style={styles.body}>
                  Explain why this action should be reconsidered (10–500 characters). One submission is allowed per action.
                </Text>
                <TextInput
                  style={styles.textarea}
                  placeholder="Share context or corrections for the moderation team…"
                  placeholderTextColor="#70706d"
                  multiline
                  maxLength={500}
                  value={explanation}
                  onChangeText={setExplanation}
                />
                <Text style={styles.charCount}>{explanation.trim().length} / 500</Text>
                {submitError ? (
                  <Text style={styles.errorText}>{submitError}</Text>
                ) : null}
                <TouchableOpacity
                  style={[styles.primaryBtn, submitting && styles.disabled]}
                  onPress={handleSubmit}
                  disabled={submitting}
                >
                  <Text style={styles.primaryBtnText}>
                    {submitting ? 'Submitting…' : 'Submit appeal'}
                  </Text>
                </TouchableOpacity>
              </View>
            ) : (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Not eligible for appeal</Text>
                <Text style={styles.body}>
                  {!action.isReversible
                    ? 'This action is permanent and cannot be appealed.'
                    : 'This action is no longer active.'}
                </Text>
              </View>
            )}
          </>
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
    maxWidth: 600,
    gap: 24,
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
  meta: {
    color: '#a8a8a5',
    fontSize: 13,
    fontVariant: ['tabular-nums'],
  },
  centerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 24,
  },
  section: {
    backgroundColor: '#181818',
    borderRadius: 4,
    padding: 20,
    gap: 10,
  },
  sectionTitle: {
    color: '#e8e8e6',
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 4,
  },
  label: {
    color: '#70706d',
    fontSize: 11.5,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginTop: 6,
  },
  value: {
    color: '#e8e8e6',
    fontSize: 14.5,
    lineHeight: 20,
  },
  body: {
    color: '#a8a8a5',
    fontSize: 14,
    lineHeight: 21,
  },
  textarea: {
    backgroundColor: '#202020',
    color: '#e8e8e6',
    borderRadius: 4,
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 120,
    fontSize: 14,
    textAlignVertical: 'top',
    marginTop: 6,
  },
  charCount: {
    color: '#70706d',
    fontSize: 12,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  errorText: {
    color: '#e8e8e6',
    fontSize: 13,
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
  disabled: {
    opacity: 0.5,
  },
});
