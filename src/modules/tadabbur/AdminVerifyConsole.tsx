import React, { useState, useMemo } from 'react';
import { View, Text, Pressable, TextInput, ScrollView } from 'react-native';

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
      style={{ flex: 1, backgroundColor: '#0A0B0C' }}
      contentContainerStyle={{ padding: 20, maxWidth: 1080, width: '100%', alignSelf: 'center', gap: 20 }}
    >
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: '#26282B', paddingBottom: 14 }}>
        <View>
          <Text style={{ color: '#E5E5E7', fontSize: 20, fontWeight: '600' }}>
            Tadabbur Verification Console (Private)
          </Text>
          <Text style={{ color: '#AAB4B4', fontSize: 13, marginTop: 4 }}>
            Reviewer: {actorId} · Roles: {actorRoles.join(', ') || 'none'} · Server-side RBAC enforced on every transition
          </Text>
        </View>
        {onClose ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close verification console"
            onPress={onClose}
            style={{ minHeight: 44, minWidth: 44, paddingHorizontal: 14, justifyContent: 'center', borderWidth: 1, borderColor: '#2E3236', borderRadius: 6 }}
          >
            <Text style={{ color: '#E5E5E7', fontSize: 14 }}>Close</Text>
          </Pressable>
        ) : null}
      </View>

      {feedback ? (
        <View
          accessibilityRole="alert"
          style={{ padding: 12, borderRadius: 6, backgroundColor: '#163C3B', borderWidth: 1, borderColor: '#72D1CC' }}
        >
          <Text style={{ color: '#E5E5E7', fontSize: 14 }}>{feedback}</Text>
        </View>
      ) : null}

      {/* Revision queue selector */}
      <View style={{ gap: 8 }}>
        <Text style={{ color: '#AAB4B4', fontSize: 13, fontWeight: '600' }}>Pending & Active Revisions</Text>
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
                  backgroundColor: active ? '#163C3B' : '#141416',
                  borderWidth: 1,
                  borderColor: active ? '#72D1CC' : '#26282B',
                }}
              >
                <Text style={{ color: '#E5E5E7', fontSize: 13, fontWeight: '600' }}>
                  {item.locator} · {item.layer}
                </Text>
                <Text style={{ color: '#AAB4B4', fontSize: 12 }}>
                  {item.status} · v{item.version_token} · {item.trust_root}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Side-by-side reference vs candidate + visible diff */}
      {selected ? (
        <View style={{ backgroundColor: '#141416', borderWidth: 1, borderColor: '#26282B', borderRadius: 8, padding: 16, gap: 16 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
            <View>
              <Text style={{ color: '#E5E5E7', fontSize: 16, fontWeight: '600' }}>
                {selected.edition_label} ({selected.layer}) — Locator {selected.locator}
              </Text>
              <Text style={{ color: '#AAB4B4', fontSize: 13, marginTop: 2 }}>
                Revision {selected.revision_id} · Submitted by {selected.submitted_by}
                {selected.translator ? ` · Translator: ${selected.translator}` : ''}
              </Text>
            </View>
            <Text style={{ color: selected.verifier_status === 'PASS' ? '#72D1CC' : '#E59A72', fontSize: 13, fontWeight: '600' }}>
              Verifier: {selected.verifier_status} ({selected.verifier_summary})
            </Text>
          </View>

          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
            <View style={{ flex: 1, minWidth: 260, backgroundColor: '#0A0B0C', borderWidth: 1, borderColor: '#26282B', borderRadius: 6, padding: 12 }}>
              <Text style={{ color: '#AAB4B4', fontSize: 12, marginBottom: 6 }}>Approved Reference</Text>
              <Text style={{ color: '#E5E5E7', fontSize: 15, lineHeight: 24 }}>{selected.reference_text}</Text>
            </View>
            <View style={{ flex: 1, minWidth: 260, backgroundColor: '#0A0B0C', borderWidth: 1, borderColor: '#26282B', borderRadius: 6, padding: 12 }}>
              <Text style={{ color: '#AAB4B4', fontSize: 12, marginBottom: 6 }}>Candidate Revision</Text>
              <Text style={{ color: '#E5E5E7', fontSize: 15, lineHeight: 24 }}>{selected.candidate_text}</Text>
            </View>
          </View>

          {selected.diff_lines.length > 0 ? (
            <View style={{ backgroundColor: '#0F1113', borderWidth: 1, borderColor: '#26282B', borderRadius: 6, padding: 12, gap: 6 }}>
              <Text style={{ color: '#AAB4B4', fontSize: 12, fontWeight: '600' }}>
                Visible Differences ({selected.diff_lines.length} line(s))
              </Text>
              {selected.diff_lines.map((d) => (
                <View key={d.line} style={{ gap: 2 }}>
                  <Text style={{ color: '#E59A72', fontSize: 13 }}>- L{d.line}: {d.before ?? '(none)'}</Text>
                  <Text style={{ color: '#72D1CC', fontSize: 13 }}>+ L{d.line}: {d.after ?? '(none)'}</Text>
                </View>
              ))}
            </View>
          ) : null}

          <View style={{ gap: 10 }}>
            <Text style={{ color: '#AAB4B4', fontSize: 12 }}>Reason Code (required for Reject / Withdraw)</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {REASON_CODES.map((code) => (
                <Pressable
                  key={code}
                  accessibilityRole="button"
                  accessibilityState={{ selected: reasonCode === code }}
                  onPress={() => setReasonCode(code)}
                  style={{
                    minHeight: 44,
                    justifyContent: 'center',
                    paddingHorizontal: 10,
                    borderRadius: 6,
                    backgroundColor: reasonCode === code ? '#163C3B' : '#0A0B0C',
                    borderWidth: 1,
                    borderColor: reasonCode === code ? '#72D1CC' : '#26282B',
                  }}
                >
                  <Text style={{ color: '#E5E5E7', fontSize: 12 }}>{code}</Text>
                </Pressable>
              ))}
            </View>

            <TextInput
              accessibilityLabel="Reviewer audit note"
              value={notes}
              onChangeText={setNotes}
              placeholder="Reviewer audit note (never include personal user data)"
              placeholderTextColor="#7A8284"
              style={{
                minHeight: 44,
                paddingHorizontal: 12,
                borderRadius: 6,
                backgroundColor: '#0A0B0C',
                borderWidth: 1,
                borderColor: '#2E3236',
                color: '#E5E5E7',
                fontSize: 14,
              }}
            />

            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
              <Pressable
                accessibilityRole="button"
                disabled={busy || !canReview || isSelfSubmitted}
                onPress={() => triggerAction('approve')}
                style={{
                  minHeight: 44,
                  paddingHorizontal: 16,
                  justifyContent: 'center',
                  borderRadius: 6,
                  backgroundColor: !canReview || isSelfSubmitted ? '#1E2022' : '#163C3B',
                  borderWidth: 1,
                  borderColor: !canReview || isSelfSubmitted ? '#2E3236' : '#72D1CC',
                }}
              >
                <Text style={{ color: '#E5E5E7', fontSize: 14, fontWeight: '600' }}>
                  {isSelfSubmitted ? 'Self-Approval Blocked' : 'Approve Layer'}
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
                  backgroundColor: '#2A1B18',
                  borderWidth: 1,
                  borderColor: '#8B4A3C',
                }}
              >
                <Text style={{ color: '#E5E5E7', fontSize: 14 }}>Reject</Text>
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
                  backgroundColor: canPublish ? '#163C3B' : '#1E2022',
                  borderWidth: 1,
                  borderColor: canPublish ? '#72D1CC' : '#2E3236',
                }}
              >
                <Text style={{ color: '#E5E5E7', fontSize: 14 }}>Publish Revision</Text>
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
                  backgroundColor: '#2A1B18',
                  borderWidth: 1,
                  borderColor: '#8B4A3C',
                }}
              >
                <Text style={{ color: '#E5E5E7', fontSize: 14 }}>Urgent Withdraw</Text>
              </Pressable>
            </View>
          </View>
        </View>
      ) : null}

      {/* Seven-row Surah 1 checklist */}
      <View style={{ backgroundColor: '#141416', borderWidth: 1, borderColor: '#26282B', borderRadius: 8, padding: 16, gap: 10 }}>
        <Text style={{ color: '#E5E5E7', fontSize: 16, fontWeight: '600' }}>
          Surah 1 Pilot Seven-Row Checklist (1:1 – 1:7)
        </Text>
        <Text style={{ color: '#AAB4B4', fontSize: 12 }}>
          Each layer holds an independent status; verified editions remain pending until signed scholarly review is complete.
        </Text>
        {checklistRows.map((row) => (
          <View
            key={row.anchor}
            style={{ borderTopWidth: 1, borderTopColor: '#26282B', paddingTop: 8, gap: 4 }}
          >
            <Text style={{ color: '#72D1CC', fontSize: 13, fontWeight: '600' }}>
              {row.anchor} {row.counted_bismillah ? '(Counted Bismillah — appears once)' : ''}
            </Text>
            <Text style={{ color: '#AAB4B4', fontSize: 12 }}>
              {Object.entries(row.layers)
                .map(([k, v]) => `${k}: ${v}`)
                .join(' · ')}
            </Text>
          </View>
        ))}
      </View>

      {/* SEO & Hadith Family Review Queue */}
      {(seoEdges.length > 0 || seoTopics.length > 0) && (
        <View style={{ backgroundColor: '#141416', borderWidth: 1, borderColor: '#26282B', borderRadius: 8, padding: 16, gap: 12 }}>
          <Text style={{ color: '#E5E5E7', fontSize: 16, fontWeight: '600' }}>
            SEO Knowledge Graph &amp; Hadith Family Review Queue
          </Text>
          {seoEdges.map((edge) => (
            <View key={`${edge.hadith_a_id}-${edge.hadith_b_id}`} style={{ borderTopWidth: 1, borderTopColor: '#26282B', paddingTop: 10, gap: 6 }}>
              <Text style={{ color: '#72D1CC', fontSize: 13, fontWeight: '600' }}>
                {edge.hadith_a_id} ↔ {edge.hadith_b_id} (Jaccard: {edge.jaccard_score})
              </Text>
              {edge.a_en ? <Text style={{ color: '#AAB4B4', fontSize: 12 }}>A: {edge.a_en.slice(0, 140)}</Text> : null}
              {edge.b_en ? <Text style={{ color: '#AAB4B4', fontSize: 12 }}>B: {edge.b_en.slice(0, 140)}</Text> : null}
              {onReviewHadithEdge && canReview && (
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => void onReviewHadithEdge({ hadith_a_id: edge.hadith_a_id, hadith_b_id: edge.hadith_b_id, decision: 'approved' })}
                    style={{ minHeight: 36, paddingHorizontal: 12, justifyContent: 'center', borderRadius: 6, backgroundColor: '#163C3B' }}
                  >
                    <Text style={{ color: '#72D1CC', fontSize: 12.5, fontWeight: '600' }}>Approve Merge</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => void onReviewHadithEdge({ hadith_a_id: edge.hadith_a_id, hadith_b_id: edge.hadith_b_id, decision: 'rejected_split' })}
                    style={{ minHeight: 36, paddingHorizontal: 12, justifyContent: 'center', borderRadius: 6, backgroundColor: '#2A1B18' }}
                  >
                    <Text style={{ color: '#FCA5A5', fontSize: 12.5, fontWeight: '600' }}>Split Family</Text>
                  </Pressable>
                </View>
              )}
            </View>
          ))}
          {seoTopics.map((topic) => (
            <View key={topic.slug} style={{ borderTopWidth: 1, borderTopColor: '#26282B', paddingTop: 10, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <View>
                <Text style={{ color: '#E5E5E7', fontSize: 13.5, fontWeight: '600' }}>{topic.title_en}</Text>
                <Text style={{ color: '#AAB4B4', fontSize: 12 }}>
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
                  style={{ minHeight: 36, paddingHorizontal: 12, justifyContent: 'center', borderRadius: 6, backgroundColor: '#163C3B' }}
                >
                  <Text style={{ color: '#72D1CC', fontSize: 12.5, fontWeight: '600' }}>
                    {topic.is_indexable ? 'Hold (Noindex)' : 'Approve & Index'}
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
