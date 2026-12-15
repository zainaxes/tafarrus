import React, { useState, useMemo } from 'react';
import { View, Text, Pressable, TextInput, ScrollView } from 'react-native';
import { LAWAIH_TOKENS } from '../../theme/tokens';

export interface AdminRevisionDiffLine {
  line: number;
  before: string | null;
  after: string | null;
}

export interface AdminReviewItem {
  revision_id: string;
  surah_number: number;
  locator: string;
  layer: string;
  edition_label: string;
  translator?: string | null;
  trust_root: 'fixture' | 'release';
  status: 'draft' | 'in_review' | 'approved' | 'rejected' | 'published' | 'withdrawn';
  version_token: number;
  submitted_by: string;
  reviewed_by?: string | null;
  verifier_status: 'PASS' | 'FAIL' | 'PENDING';
  verifier_summary: string;
  reference_text: string;
  candidate_text: string;
  diff_lines: AdminRevisionDiffLine[];
  rejection_reason?: string | null;
}

export interface Surah1ChecklistRow {
  anchor: string;
  counted_bismillah: boolean;
  layers: Record<string, string>;
}

export interface SeoEdgeReviewItem {
  hadith_a_id: string;
  hadith_b_id: string;
  jaccard_score: number;
  match_type: string;
  review_status: string;
  a_en?: string | null;
  b_en?: string | null;
}

export interface SeoTopicReviewItem {
  slug: string;
  title_en: string;
  category_group: string;
  editorial_status: 'draft' | 'reviewed' | 'approved';
  is_indexable: boolean | number;
  is_manual_lock?: boolean | number;
}

export interface AdminVerifyConsoleProps {
  actorId: string;
  actorRoles: string[];
  items: AdminReviewItem[];
  checklistRows: Surah1ChecklistRow[];
  seoEdges?: SeoEdgeReviewItem[];
  seoTopics?: SeoTopicReviewItem[];
  onReviewHadithEdge?: (payload: {
    hadith_a_id: string;
    hadith_b_id: string;
    decision: 'approved' | 'rejected_split';
  }) => Promise<{ ok: boolean; message?: string }>;
  onUpdateTopicHub?: (payload: {
    slug: string;
    editorial_status: 'draft' | 'reviewed' | 'approved';
    is_indexable: boolean;
  }) => Promise<{ ok: boolean; message?: string }>;
  onTransition: (payload: {
    revision_id: string;
    action: 'approve' | 'reject' | 'publish' | 'withdraw';
    expected_version_token: number;
    reason_code?: string;
    notes?: string;
  }) => Promise<{ ok: boolean; code?: string; message?: string }>;
  onClose?: () => void;
}

const REASON_CODES = [
  'TEXT_MISMATCH',
  'DIACRITIC_ERROR',
  'ATTRIBUTION_MISSING',
  'RIGHTS_UNVERIFIED',
  'TIMING_UNCERTAIN',
  'SCHOLARLY_CORRECTION',
] as const;

export const AdminVerifyConsole: React.FC<AdminVerifyConsoleProps> = ({
  actorId,
  actorRoles,
  items,
  checklistRows,
  seoEdges = [],
  seoTopics = [],
  onReviewHadithEdge,
  onUpdateTopicHub,
  onTransition,
  onClose,
}) => {
  const [selectedId, setSelectedId] = useState<string>(items[0]?.revision_id ?? '');
  const [reasonCode, setReasonCode] = useState<string>('TEXT_MISMATCH');
  const [notes, setNotes] = useState<string>('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [busy, setBusy] = useState<boolean>(false);

  const selected = useMemo(
    () => items.find((i) => i.revision_id === selectedId) ?? items[0] ?? null,
    [items, selectedId]
  );

  const canReview = actorRoles.includes('reviewer') || actorRoles.includes('mufti');
  const canPublish = actorRoles.includes('publisher');
  const isSelfSubmitted = selected ? selected.submitted_by === actorId : false;

  const triggerAction = async (action: 'approve' | 'reject' | 'publish' | 'withdraw') => {
    if (!selected || busy) return;
    if ((action === 'reject' || action === 'withdraw') && !reasonCode.trim()) {
      setFeedback('A reason code is required for rejection or withdrawal.');
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const res = await onTransition({
        revision_id: selected.revision_id,
        action,
        expected_version_token: selected.version_token,
        reason_code: action === 'reject' || action === 'withdraw' ? reasonCode : undefined,
        notes: notes.trim(),
      });
      if (res.ok) {
        setFeedback(`Action "${action}" recorded for ${selected.revision_id}.`);
        setNotes('');
      } else {
        setFeedback(`Blocked (${res.code || 'ERROR'}): ${res.message || 'Reload latest revision before retrying.'}`);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView
      accessibilityRole="none"
      style={{ flex: 1, backgroundColor: LAWAIH_TOKENS.bgCanvas }}
      contentContainerStyle={{ padding: 20, maxWidth: 1080, width: '100%', alignSelf: 'center', gap: 20 }}
    >
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: LAWAIH_TOKENS.borderSubtle, paddingBottom: 16 }}>
        <View>
          <Text style={{ color: LAWAIH_TOKENS.textHeading, fontSize: 20, fontWeight: '600' }}>
            Tadabbur verification console
          </Text>
          <Text style={{ color: LAWAIH_TOKENS.textSecondary, fontSize: 13, marginTop: 4 }}>
            Reviewer: {actorId} · Roles: {actorRoles.join(', ') || 'none'}
          </Text>
        </View>
        {onClose ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close verification console"
            onPress={onClose}
            style={{ minHeight: 44, minWidth: 44, paddingHorizontal: 16, justifyContent: 'center', borderWidth: 1, borderColor: LAWAIH_TOKENS.borderStrong, borderRadius: 6 }}
          >
            <Text style={{ color: LAWAIH_TOKENS.textPrimary, fontSize: 14 }}>Close</Text>
          </Pressable>
        ) : null}
      </View>

      {feedback ? (
        <View
          accessibilityRole="alert"
          style={{ padding: 12, borderRadius: 6, backgroundColor: LAWAIH_TOKENS.bgCharcoal, borderWidth: 1, borderColor: LAWAIH_TOKENS.borderStrong }}
        >
          <Text style={{ color: LAWAIH_TOKENS.textPrimary, fontSize: 14 }}>{feedback}</Text>
        </View>
      ) : null}

      {/* Revision queue selector */}
      <View style={{ gap: 8 }}>
        <Text style={{ color: LAWAIH_TOKENS.textSecondary, fontSize: 13, fontWeight: '600' }}>Pending and active revisions</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {items.map((item) => {
            const active = selected?.revision_id === item.revision_id;
            return (
              <Pressable
                key={item.revision_id}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => setSelectedId(item.revision_id)}
                style={{
                  minHeight: 44,
                  paddingHorizontal: 12,
                  paddingVertical: 8,
                  borderRadius: 6,
                  backgroundColor: active ? LAWAIH_TOKENS.bgCharcoal : LAWAIH_TOKENS.bgElevated,
                  borderWidth: 1,
                  borderColor: active ? LAWAIH_TOKENS.accentPrimary : LAWAIH_TOKENS.borderSubtle,
                }}
              >
                <Text style={{ color: LAWAIH_TOKENS.textPrimary, fontSize: 13, fontWeight: '600' }}>
                  {item.locator} · {item.layer}
                </Text>
                <Text style={{ color: LAWAIH_TOKENS.textSecondary, fontSize: 12 }}>
                  {item.status} · v{item.version_token} · {item.trust_root}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Side-by-side reference vs candidate + visible diff */}
      {selected ? (
        <View style={{ backgroundColor: LAWAIH_TOKENS.bgElevated, borderWidth: 1, borderColor: LAWAIH_TOKENS.borderSubtle, borderRadius: 8, padding: 16, gap: 16 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
            <View>
              <Text style={{ color: LAWAIH_TOKENS.textPrimary, fontSize: 16, fontWeight: '600' }}>
                {selected.edition_label} ({selected.layer}) · Locator {selected.locator}
              </Text>
              <Text style={{ color: LAWAIH_TOKENS.textSecondary, fontSize: 13, marginTop: 2 }}>
                Revision {selected.revision_id} · Submitted by {selected.submitted_by}
                {selected.translator ? ` · Translator: ${selected.translator}` : ''}
              </Text>
            </View>
            <Text style={{ color: selected.verifier_status === 'PASS' ? LAWAIH_TOKENS.stateSuccess : LAWAIH_TOKENS.stateDanger, fontSize: 13, fontWeight: '600' }}>
              Verifier: {selected.verifier_status} ({selected.verifier_summary})
            </Text>
          </View>

          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
            <View style={{ flex: 1, minWidth: 260, backgroundColor: LAWAIH_TOKENS.bgCanvas, borderWidth: 1, borderColor: LAWAIH_TOKENS.borderSubtle, borderRadius: 6, padding: 12 }}>
              <Text style={{ color: LAWAIH_TOKENS.textSecondary, fontSize: 12, marginBottom: 8 }}>Approved reference</Text>
              <Text style={{ color: LAWAIH_TOKENS.textPrimary, fontSize: 16, lineHeight: 24 }}>{selected.reference_text}</Text>
            </View>
            <View style={{ flex: 1, minWidth: 260, backgroundColor: LAWAIH_TOKENS.bgCanvas, borderWidth: 1, borderColor: LAWAIH_TOKENS.borderSubtle, borderRadius: 6, padding: 12 }}>
              <Text style={{ color: LAWAIH_TOKENS.textSecondary, fontSize: 12, marginBottom: 8 }}>Candidate revision</Text>
              <Text style={{ color: LAWAIH_TOKENS.textPrimary, fontSize: 16, lineHeight: 24 }}>{selected.candidate_text}</Text>
            </View>
          </View>

          {selected.diff_lines.length > 0 ? (
            <View style={{ backgroundColor: LAWAIH_TOKENS.bgSurface, borderWidth: 1, borderColor: LAWAIH_TOKENS.borderSubtle, borderRadius: 6, padding: 12, gap: 8 }}>
              <Text style={{ color: LAWAIH_TOKENS.textSecondary, fontSize: 12, fontWeight: '600' }}>
                Differences ({selected.diff_lines.length} {selected.diff_lines.length === 1 ? 'line' : 'lines'})
              </Text>
              {selected.diff_lines.map((d) => (
                <View key={d.line} style={{ gap: 2 }}>
                  <Text style={{ color: LAWAIH_TOKENS.stateDanger, fontSize: 13 }}>- L{d.line}: {d.before ?? '(none)'}</Text>
                  <Text style={{ color: LAWAIH_TOKENS.stateSuccess, fontSize: 13 }}>+ L{d.line}: {d.after ?? '(none)'}</Text>
                </View>
              ))}
            </View>
          ) : null}

          <View style={{ gap: 12 }}>
            <Text style={{ color: LAWAIH_TOKENS.textSecondary, fontSize: 12 }}>Reason code (required to reject or withdraw)</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {REASON_CODES.map((code) => (
                <Pressable
                  key={code}
                  accessibilityRole="button"
                  accessibilityState={{ selected: reasonCode === code }}
                  onPress={() => setReasonCode(code)}
                  style={{
                    minHeight: 44,
                    justifyContent: 'center',
                    paddingHorizontal: 12,
                    borderRadius: 6,
                    backgroundColor: reasonCode === code ? LAWAIH_TOKENS.bgCharcoal : LAWAIH_TOKENS.bgCanvas,
                    borderWidth: 1,
                    borderColor: reasonCode === code ? LAWAIH_TOKENS.accentPrimary : LAWAIH_TOKENS.borderSubtle,
                  }}
                >
                  <Text style={{ color: LAWAIH_TOKENS.textPrimary, fontSize: 12 }}>{code}</Text>
                </Pressable>
              ))}
            </View>

            <TextInput
              accessibilityLabel="Reviewer audit note"
              value={notes}
              onChangeText={setNotes}
              placeholder="Reviewer audit note (never include personal user data)"
              placeholderTextColor={LAWAIH_TOKENS.textSubdued}
              style={{
                minHeight: 44,
                paddingHorizontal: 12,
                borderRadius: 6,
                backgroundColor: LAWAIH_TOKENS.bgCanvas,
                borderWidth: 1,
                borderColor: LAWAIH_TOKENS.borderStrong,
                color: LAWAIH_TOKENS.textPrimary,
                fontSize: 14,
              }}
            />

            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              <Pressable
                accessibilityRole="button"
                disabled={busy || !canReview || isSelfSubmitted}
                onPress={() => triggerAction('approve')}
                style={{
                  minHeight: 44,
                  paddingHorizontal: 16,
                  justifyContent: 'center',
                  borderRadius: 6,
                  backgroundColor: !canReview || isSelfSubmitted ? LAWAIH_TOKENS.bgSurface : LAWAIH_TOKENS.accentPrimary,
                  borderWidth: 1,
                  borderColor: !canReview || isSelfSubmitted ? LAWAIH_TOKENS.borderStrong : LAWAIH_TOKENS.accentPrimary,
                  opacity: busy || !canReview || isSelfSubmitted ? 0.45 : 1,
                }}
              >
                <Text style={{ color: !canReview || isSelfSubmitted ? LAWAIH_TOKENS.textPrimary : LAWAIH_TOKENS.accentOnPrimary, fontSize: 14, fontWeight: '600' }}>
                  {isSelfSubmitted ? 'Self-approval blocked' : 'Approve layer'}
                </Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                disabled={busy || !canReview}
                onPress={() => triggerAction('reject')}
                style={{
                  minHeight: 44,
                  paddingHorizontal: 16,
                  justifyContent: 'center',
                  borderRadius: 6,
                  backgroundColor: LAWAIH_TOKENS.stateDangerSurface,
                  borderWidth: 1,
                  borderColor: LAWAIH_TOKENS.stateDanger,
                  opacity: busy || !canReview ? 0.45 : 1,
                }}
              >
                <Text style={{ color: LAWAIH_TOKENS.stateDanger, fontSize: 14, fontWeight: '600' }}>Reject</Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                disabled={busy || !canPublish}
                onPress={() => triggerAction('publish')}
                style={{
                  minHeight: 44,
                  paddingHorizontal: 16,
                  justifyContent: 'center',
                  borderRadius: 6,
                  backgroundColor: canPublish ? LAWAIH_TOKENS.accentPrimary : LAWAIH_TOKENS.bgSurface,
                  borderWidth: 1,
                  borderColor: canPublish ? LAWAIH_TOKENS.accentPrimary : LAWAIH_TOKENS.borderStrong,
                  opacity: busy || !canPublish ? 0.45 : 1,
                }}
              >
                <Text style={{ color: canPublish ? LAWAIH_TOKENS.accentOnPrimary : LAWAIH_TOKENS.textPrimary, fontSize: 14, fontWeight: '600' }}>Publish revision</Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                disabled={busy || !canPublish}
                onPress={() => triggerAction('withdraw')}
                style={{
                  minHeight: 44,
                  paddingHorizontal: 16,
                  justifyContent: 'center',
                  borderRadius: 6,
                  backgroundColor: LAWAIH_TOKENS.stateDangerSurface,
                  borderWidth: 1,
                  borderColor: LAWAIH_TOKENS.stateDanger,
                  opacity: busy || !canPublish ? 0.45 : 1,
                }}
              >
                <Text style={{ color: LAWAIH_TOKENS.stateDanger, fontSize: 14, fontWeight: '600' }}>Urgent withdraw</Text>
              </Pressable>
            </View>
          </View>
        </View>
      ) : null}

      {/* Seven-row Surah 1 checklist */}
      <View style={{ backgroundColor: LAWAIH_TOKENS.bgElevated, borderWidth: 1, borderColor: LAWAIH_TOKENS.borderSubtle, borderRadius: 8, padding: 16, gap: 12 }}>
        <Text style={{ color: LAWAIH_TOKENS.textPrimary, fontSize: 16, fontWeight: '600' }}>
          Surah 1 checklist (1:1–1:7)
        </Text>
        <Text style={{ color: LAWAIH_TOKENS.textSecondary, fontSize: 12 }}>
          Each layer holds an independent status; verified editions remain pending until signed scholarly review is complete.
        </Text>
        {checklistRows.map((row) => (
          <View
            key={row.anchor}
            style={{ borderTopWidth: 1, borderTopColor: LAWAIH_TOKENS.borderSubtle, paddingTop: 8, gap: 4 }}
          >
            <Text style={{ color: LAWAIH_TOKENS.textPrimary, fontSize: 13, fontWeight: '600' }}>
              {row.anchor} {row.counted_bismillah ? '(counted Bismillah, appears once)' : ''}
            </Text>
            <Text style={{ color: LAWAIH_TOKENS.textSecondary, fontSize: 12 }}>
              {Object.entries(row.layers)
                .map(([k, v]) => `${k}: ${v}`)
                .join(' · ')}
            </Text>
          </View>
        ))}
      </View>

      {/* SEO & Hadith Family Review Queue */}
      {(seoEdges.length > 0 || seoTopics.length > 0) && (
        <View style={{ backgroundColor: LAWAIH_TOKENS.bgElevated, borderWidth: 1, borderColor: LAWAIH_TOKENS.borderSubtle, borderRadius: 8, padding: 16, gap: 12 }}>
          <Text style={{ color: LAWAIH_TOKENS.textPrimary, fontSize: 16, fontWeight: '600' }}>
            SEO and Hadith review queue
          </Text>
          {seoEdges.map((edge) => (
            <View key={`${edge.hadith_a_id}-${edge.hadith_b_id}`} style={{ borderTopWidth: 1, borderTopColor: LAWAIH_TOKENS.borderSubtle, paddingTop: 12, gap: 8 }}>
              <Text style={{ color: LAWAIH_TOKENS.textPrimary, fontSize: 13, fontWeight: '600' }}>
                {edge.hadith_a_id} ↔ {edge.hadith_b_id} (Jaccard: {edge.jaccard_score})
              </Text>
              {edge.a_en ? <Text style={{ color: LAWAIH_TOKENS.textSecondary, fontSize: 12 }}>A: {edge.a_en.slice(0, 140)}</Text> : null}
              {edge.b_en ? <Text style={{ color: LAWAIH_TOKENS.textSecondary, fontSize: 12 }}>B: {edge.b_en.slice(0, 140)}</Text> : null}
              {onReviewHadithEdge && canReview && (
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => void onReviewHadithEdge({ hadith_a_id: edge.hadith_a_id, hadith_b_id: edge.hadith_b_id, decision: 'approved' })}
                    style={{ minHeight: 36, paddingHorizontal: 12, justifyContent: 'center', borderRadius: 6, backgroundColor: LAWAIH_TOKENS.accentPrimary }}
                  >
                    <Text style={{ color: LAWAIH_TOKENS.accentOnPrimary, fontSize: 13, fontWeight: '600' }}>Approve merge</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => void onReviewHadithEdge({ hadith_a_id: edge.hadith_a_id, hadith_b_id: edge.hadith_b_id, decision: 'rejected_split' })}
                    style={{ minHeight: 36, paddingHorizontal: 12, justifyContent: 'center', borderRadius: 6, backgroundColor: LAWAIH_TOKENS.stateDangerSurface, borderWidth: 1, borderColor: LAWAIH_TOKENS.stateDanger }}
                  >
                    <Text style={{ color: LAWAIH_TOKENS.stateDanger, fontSize: 13, fontWeight: '600' }}>Split family</Text>
                  </Pressable>
                </View>
              )}
            </View>
          ))}
          {seoTopics.map((topic) => (
            <View key={topic.slug} style={{ borderTopWidth: 1, borderTopColor: LAWAIH_TOKENS.borderSubtle, paddingTop: 12, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <View>
                <Text style={{ color: LAWAIH_TOKENS.textPrimary, fontSize: 14, fontWeight: '600' }}>{topic.title_en}</Text>
                <Text style={{ color: LAWAIH_TOKENS.textSecondary, fontSize: 12 }}>
                  /topics/{topic.slug} · {topic.editorial_status} · {topic.is_indexable ? 'Indexable' : 'Noindex'}
                </Text>
              </View>
              {onUpdateTopicHub && canPublish && (
                <Pressable
                  accessibilityRole="button"
                  onPress={() =>
                    void onUpdateTopicHub({
                      slug: topic.slug,
                      editorial_status: 'approved',
                      is_indexable: !Boolean(topic.is_indexable),
                    })
                  }
                  style={{ minHeight: 36, paddingHorizontal: 12, justifyContent: 'center', borderRadius: 6, backgroundColor: LAWAIH_TOKENS.accentPrimary }}
                >
                  <Text style={{ color: LAWAIH_TOKENS.accentOnPrimary, fontSize: 13, fontWeight: '600' }}>
                    {topic.is_indexable ? 'Hold (noindex)' : 'Approve & index'}
                  </Text>
                </Pressable>
              )}
            </View>
          ))}
        </View>
      )}
    </ScrollView>
  );
};

export default AdminVerifyConsole;
