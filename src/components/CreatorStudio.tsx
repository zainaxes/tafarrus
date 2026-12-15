import React, { useEffect, useMemo, useState } from 'react';
import { Platform } from 'react-native';
import { ENCORE } from '../constants/encoreTheme';
import { useLawaih } from '../context/LawaihContext';
import { SmartArtwork } from './SmartArtwork';
import { creatorSupabase } from '../services/creatorService';
import {
  fetchStudioDiagnostics,
  publishOfficialLamhatClip,
  StudioDiagnosticsResponse,
  StudioTrackDiagnostic,
} from '../services/phase3Service';
import { LAWAIH_TOKENS } from '../theme/tokens';

interface CreatorStudioProps {
  onNavigate: (path: string) => void;
}

const REACH_LEVELS = [
  { tier: 1, title: 'Catalog' },
  { tier: 2, title: 'Radio' },
  { tier: 3, title: 'Discovery' },
  { tier: 4, title: 'Featured' },
];

function pct(v?: number): string {
  return `${Math.round((Number(v) || 0) * 100)}%`;
}

function formatSec(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export const CreatorStudio: React.FC<CreatorStudioProps> = ({ onNavigate }) => {
  const { catalog, showToast } = useLawaih();

  const scholars = useMemo(() => (catalog?.reciters || []).slice(0, 60), [catalog?.reciters]);
  const [selectedScholarId, setSelectedScholarId] = useState<string>('');
  const [diagnostics, setDiagnostics] = useState<StudioDiagnosticsResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [selectedTrackId, setSelectedTrackId] = useState<string>('');

  const [clipStartSec, setClipStartSec] = useState<number>(20);
  const [clipDurationSec, setClipDurationSec] = useState<number>(30);
  const [captionPreview, setCaptionPreview] = useState<string>('');
  const [publishing, setPublishing] = useState<boolean>(false);
  const [creatorAccessToken, setCreatorAccessToken] = useState<string | null>(null);
  const [authChecked, setAuthChecked] = useState<boolean>(false);
  const [diagnosticsError, setDiagnosticsError] = useState<string | null>(null);
  const [diagnosticsStatus, setDiagnosticsStatus] = useState<number | null>(null);
  const [diagnosticsRetryNonce, setDiagnosticsRetryNonce] = useState<number>(0);
  const [studioTab, setStudioTab] = useState<'analytics' | 'payouts'>('analytics');
  const [payoutData, setPayoutData] = useState<{
    scholar_id?: string | null;
    ledger: Array<{
      period_month: string;
      verified_organic_sec: number;
      unique_plus_listeners: number;
      subscription_share_cents: number;
      patronage_cents: number;
      total_payout_cents: number;
      payout_status: string;
    }>;
    lifetime_payout_cents: number;
    lifetime_patronage_cents: number;
  } | null>(null);
  const [payoutLoading, setPayoutLoading] = useState<boolean>(false);
  const [payoutError, setPayoutError] = useState<string | null>(null);
  const [payoutRestricted, setPayoutRestricted] = useState<boolean>(false);
  const [payoutRetryNonce, setPayoutRetryNonce] = useState<number>(0);

  useEffect(() => {
    let active = true;
    creatorSupabase.auth
      .getSession()
      .then(({ data }) => {
        if (!active) return;
        setCreatorAccessToken(data.session?.access_token || null);
        setAuthChecked(true);
      })
      .catch((err) => {
        console.warn('[CreatorStudio] Failed to restore creator session:', err);
        if (active) setAuthChecked(true);
      });
    const { data: sub } = creatorSupabase.auth.onAuthStateChange((_ev, nextSession) => {
      if (!active) return;
      setCreatorAccessToken(nextSession?.access_token || null);
      setAuthChecked(true);
    });
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!selectedScholarId && scholars.length > 0) {
      setSelectedScholarId(scholars[0].id);
    }
  }, [scholars, selectedScholarId]);

  useEffect(() => {
    if (!creatorAccessToken || !selectedScholarId) {
      setDiagnostics(null);
      setDiagnosticsError(null);
      setDiagnosticsStatus(null);
      setSelectedTrackId('');
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    setDiagnosticsError(null);
    setDiagnosticsStatus(null);
    setSelectedTrackId('');
    fetchStudioDiagnostics(selectedScholarId, creatorAccessToken)
      .then((res) => {
        if (!active) return;
        if (!res.ok) {
          setDiagnostics(null);
          setDiagnosticsStatus(res.status || null);
          setDiagnosticsError(res.error || 'Could not load studio diagnostics.');
          return;
        }
        setDiagnostics(res);
        setDiagnosticsStatus(200);
        setDiagnosticsError(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [creatorAccessToken, selectedScholarId, diagnosticsRetryNonce]);

  useEffect(() => {
    if (studioTab !== 'payouts' || !creatorAccessToken) return;
    let active = true;
    setPayoutLoading(true);
    setPayoutError(null);
    setPayoutRestricted(false);
    const qs = selectedScholarId ? `?scholarId=${encodeURIComponent(selectedScholarId)}` : '';
    fetch(`/api/v1/creator/payouts${qs}`, {
      headers: { Authorization: `Bearer ${creatorAccessToken}` },
    })
      .then(async (res) => {
        if (!active) return;
        const json = await res.json().catch(() => null);
        if (res.status === 401 || res.status === 403) {
          setPayoutData(null);
          setPayoutRestricted(true);
          setPayoutError(
            json?.error || 'Payout statements require an authorized Creator or Admin account.'
          );
          return;
        }
        if (!res.ok || !json?.ok) {
          setPayoutData(null);
          setPayoutError(json?.error || `Could not load payouts (HTTP ${res.status}).`);
          return;
        }
        setPayoutData(json.data || null);
      })
      .catch(() => {
        if (active) setPayoutError('Network error loading monthly payouts.');
      })
      .finally(() => {
        if (active) setPayoutLoading(false);
      });
    return () => {
      active = false;
    };
  }, [studioTab, creatorAccessToken, selectedScholarId, payoutRetryNonce]);

  const selectedTrack: StudioTrackDiagnostic | null = useMemo(() => {
    if (!selectedTrackId) return null;
    const list = diagnostics?.tracks || [];
    return list.find((t) => t.track_id === selectedTrackId) || null;
  }, [diagnostics?.tracks, selectedTrackId]);

  const handleSelectTrack = (t: StudioTrackDiagnostic) => {
    setSelectedTrackId(t.track_id);
    setClipStartSec(t.top_hook_sec || 20);
  };

  const handlePublishClip = async () => {
    if (!selectedTrack) return;
    if (!creatorAccessToken) {
      showToast('Sign in to publish clips');
      onNavigate('/creators');
      return;
    }
    setPublishing(true);
    const res = await publishOfficialLamhatClip({
      trackId: selectedTrack.track_id,
      clipStartSec,
      clipEndSec: clipStartSec + clipDurationSec,
      captionPreview,
      accessToken: creatorAccessToken,
    });
    setPublishing(false);
    if (res.ok) {
      showToast('Clip published');
      setCaptionPreview('');
    } else {
      showToast(res.error || 'Could not publish clip');
    }
  };

  if (Platform.OS !== 'web') return null;

  if (!authChecked) {
    return (
      <div style={{ minHeight: '100%', padding: '24px 24px 120px', maxWidth: 1040, margin: '0 auto', color: ENCORE.textSecondary }}>
        Checking Creator Studio session…
      </div>
    );
  }

  if (!creatorAccessToken) {
    return (
      <div style={{ minHeight: '100%', padding: '24px 24px 120px', maxWidth: 680, margin: '0 auto' }}>
        <div
          data-testid="studio-auth-gate"
          style={{
            backgroundColor: LAWAIH_TOKENS.bgEditorial,
            border: `1px solid ${ENCORE.borderSubtle}`,
            borderRadius: 16,
            padding: 28,
            display: 'flex',
            flexDirection: 'column',
            gap: 14,
          }}
        >
          <h1 style={{ color: LAWAIH_TOKENS.textPrimary, fontSize: 24, fontWeight: 700, margin: 0 }}>
            Creator Studio
          </h1>
          <p style={{ color: ENCORE.textSecondary, fontSize: 14, lineHeight: 1.55, margin: 0 }}>
            Private listener diagnostics, clip publishing tools, and monthly payout ledgers are restricted to signed-in creator accounts.
          </p>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button
              type="button"
              data-testid="studio-signin-button"
              onClick={() => onNavigate('/creators')}
              style={{
                height: 40,
                padding: '0 20px',
                borderRadius: 9999,
                border: 'none',
                backgroundColor: ENCORE.accentPrimary,
                color: ENCORE.accentOnPrimary,
                fontSize: 14,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Sign in to Creator Studio
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/')}
              style={{
                height: 40,
                padding: '0 18px',
                borderRadius: 9999,
                border: `1px solid ${ENCORE.borderSubtle}`,
                backgroundColor: 'transparent',
                color: ENCORE.textPrimary,
                fontSize: 14,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Back to Home
            </button>
          </div>
        </div>
      </div>
    );
  }

  const currentTier = diagnostics?.algorithmic_tier || 1;
  const realBuckets = (selectedTrack?.rewind_buckets || []).filter(
    (b) => Number.isFinite(Number(b?.bucket_sec))
  );
  const maxRewind = Math.max(1, ...realBuckets.map((b) => Math.max(0, Number(b.rewind_count || 0))));

  return (
    <div style={{ minHeight: '100%', padding: '24px 24px 120px', maxWidth: 1040, margin: '0 auto' }}>
      {/* Header */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          marginBottom: 20,
        }}
      >
        <h1 style={{ color: LAWAIH_TOKENS.textPrimary, fontSize: 24, fontWeight: 700, margin: 0, letterSpacing: '-0.02em' }}>
          Creator Studio
        </h1>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <select
            aria-label="Select Profile"
            value={selectedScholarId}
            onChange={(e) => setSelectedScholarId(e.target.value)}
            style={{
              height: 36,
              padding: '0 12px',
              borderRadius: 9999,
              border: 'none',
              backgroundColor: LAWAIH_TOKENS.bgCharcoal,
              color: LAWAIH_TOKENS.textPrimary,
              fontSize: 13,
              fontWeight: 600,
              maxWidth: 240,
            }}
          >
            {scholars.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => onNavigate('/creators')}
            style={{
              height: 36,
              padding: '0 16px',
              borderRadius: 9999,
              border: creatorAccessToken ? `1px solid ${ENCORE.borderSubtle}` : 'none',
              backgroundColor: creatorAccessToken ? ENCORE.bgSurface : ENCORE.accentPrimary,
              color: creatorAccessToken ? ENCORE.textPrimary : ENCORE.accentOnPrimary,
              fontSize: 13,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            {creatorAccessToken ? 'Creator Portal' : 'Sign in'}
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 24 }}>
        {(
          [
            { key: 'analytics', label: 'Overview' },
            { key: 'payouts', label: 'Payouts' },
          ] as const
        ).map((tab) => {
          const active = studioTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setStudioTab(tab.key)}
              style={{
                height: 34,
                padding: '0 16px',
                borderRadius: 9999,
                border: 'none',
                backgroundColor: active ? ENCORE.accentPrimary : LAWAIH_TOKENS.bgCharcoal,
                color: active ? ENCORE.accentOnPrimary : LAWAIH_TOKENS.textPrimary,
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {studioTab === 'payouts' ? (
        <div
          style={{
            backgroundColor: LAWAIH_TOKENS.bgEditorial,
            borderRadius: 12,
            padding: 20,
            marginBottom: 24,
            display: 'flex',
            flexDirection: 'column',
            gap: 16,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
            <h2 style={{ color: LAWAIH_TOKENS.textPrimary, fontSize: 18, fontWeight: 600, margin: 0 }}>
              Earnings &amp; patronage
            </h2>
          </div>

          {!creatorAccessToken ? (
            <div style={{ padding: 16, borderRadius: 8, backgroundColor: LAWAIH_TOKENS.bgBase, color: ENCORE.textSecondary, fontSize: 14 }}>
              Sign in via the Creator Portal to view your monthly statement.
            </div>
          ) : payoutLoading ? (
            <div style={{ color: ENCORE.textSecondary, fontSize: 13 }}>Loading payout statement…</div>
          ) : payoutError ? (
            <div
              data-testid={payoutRestricted ? 'studio-payout-restricted' : 'studio-payout-error'}
              role="alert"
              style={{
                padding: 16,
                borderRadius: 8,
                backgroundColor: LAWAIH_TOKENS.bgBase,
                border: `1px solid ${payoutRestricted ? ENCORE.borderStrong : ENCORE.stateDanger}`,
                color: payoutRestricted ? ENCORE.textSecondary : ENCORE.stateDanger,
                fontSize: 13,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                flexWrap: 'wrap',
              }}
            >
              <span>{payoutError}</span>
              {!payoutRestricted ? (
                <button
                  type="button"
                  onClick={() => setPayoutRetryNonce((n) => n + 1)}
                  style={{
                    height: 32,
                    padding: '0 14px',
                    borderRadius: 9999,
                    border: `1px solid ${ENCORE.borderSubtle}`,
                    backgroundColor: ENCORE.bgSurface,
                    color: ENCORE.textPrimary,
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Retry
                </button>
              ) : null}
            </div>
          ) : (
            <>
              {!payoutData?.scholar_id ? (
                <div
                  data-testid="studio-payout-eligibility-notice"
                  style={{
                    padding: '10px 14px',
                    borderRadius: 8,
                    backgroundColor: LAWAIH_TOKENS.bgBase,
                    color: ENCORE.textSecondary,
                    fontSize: 13,
                  }}
                >
                  Monthly payouts become eligible after your creator profile is linked to a verified scholar catalog entry.
                </div>
              ) : null}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 12 }}>
                <div style={{ backgroundColor: LAWAIH_TOKENS.bgBase, borderRadius: 8, padding: 16 }}>
                  <div style={{ color: ENCORE.textSecondary, fontSize: 12 }}>Total payout</div>
                  <div style={{ color: ENCORE.accentPrimary, fontSize: 20, fontWeight: 600, marginTop: 4, fontVariantNumeric: 'tabular-nums' }}>
                    ${((payoutData?.lifetime_payout_cents || 0) / 100).toFixed(2)}
                  </div>
                </div>
                <div style={{ backgroundColor: LAWAIH_TOKENS.bgBase, borderRadius: 8, padding: 16 }}>
                  <div style={{ color: ENCORE.textSecondary, fontSize: 12 }}>Patronage</div>
                  <div style={{ color: LAWAIH_TOKENS.textPrimary, fontSize: 20, fontWeight: 600, marginTop: 4, fontVariantNumeric: 'tabular-nums' }}>
                    ${((payoutData?.lifetime_patronage_cents || 0) / 100).toFixed(2)}
                  </div>
                </div>
                <div style={{ backgroundColor: LAWAIH_TOKENS.bgBase, borderRadius: 8, padding: 16 }}>
                  <div style={{ color: ENCORE.textSecondary, fontSize: 12 }}>Periods</div>
                  <div style={{ color: LAWAIH_TOKENS.textPrimary, fontSize: 20, fontWeight: 600, marginTop: 4, fontVariantNumeric: 'tabular-nums' }}>
                    {payoutData?.ledger?.length || 0}
                  </div>
                </div>
              </div>

              {!payoutData?.ledger?.length ? (
                <div style={{ padding: 16, borderRadius: 8, backgroundColor: LAWAIH_TOKENS.bgBase, color: ENCORE.textSecondary, fontSize: 13 }}>
                  No monthly payouts settled yet.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {payoutData.ledger.map((row) => (
                    <div
                      key={row.period_month}
                      style={{
                        padding: '12px 16px',
                        borderRadius: 8,
                        backgroundColor: LAWAIH_TOKENS.bgBase,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 12,
                        flexWrap: 'wrap',
                      }}
                    >
                      <div>
                        <div style={{ color: LAWAIH_TOKENS.textPrimary, fontSize: 14, fontWeight: 600 }}>{row.period_month}</div>
                        <div style={{ color: ENCORE.textSecondary, fontSize: 12, marginTop: 2, fontVariantNumeric: 'tabular-nums' }}>
                          {Math.round(row.verified_organic_sec / 60)} min listened
                        </div>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <div style={{ color: ENCORE.accentPrimary, fontSize: 16, fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
                          ${(row.total_payout_cents / 100).toFixed(2)}
                        </div>
                        <div style={{ color: ENCORE.textSecondary, fontSize: 12 }}>
                          {row.payout_status}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      ) : null}

      {studioTab === 'analytics' ? (
        diagnosticsError ? (
          <div
            data-testid={diagnosticsStatus === 403 ? 'studio-restricted-banner' : 'studio-diagnostics-error'}
            role="alert"
            style={{
              backgroundColor: LAWAIH_TOKENS.bgEditorial,
              border: `1px solid ${diagnosticsStatus === 403 ? ENCORE.borderStrong : ENCORE.stateDanger}`,
              borderRadius: 12,
              padding: 20,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              flexWrap: 'wrap',
              marginBottom: 16,
            }}
          >
            <div style={{ color: diagnosticsStatus === 403 ? ENCORE.textPrimary : ENCORE.stateDanger, fontSize: 14 }}>
              {diagnosticsStatus === 403
                ? 'Access restricted: metrics for this profile are limited to its verified owner or administrator.'
                : diagnosticsError}
            </div>
            {diagnosticsStatus !== 403 ? (
              <button
                type="button"
                data-testid="studio-diagnostics-retry"
                onClick={() => setDiagnosticsRetryNonce((n) => n + 1)}
                style={{
                  height: 36,
                  padding: '0 16px',
                  borderRadius: 9999,
                  border: `1px solid ${ENCORE.borderSubtle}`,
                  backgroundColor: ENCORE.bgSurface,
                  color: ENCORE.textPrimary,
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Retry
              </button>
            ) : null}
          </div>
        ) : (
        <>
          {/* Reach + 4 Metric Cards */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, marginBottom: 16 }}>
            <div style={{ backgroundColor: LAWAIH_TOKENS.bgEditorial, borderRadius: 12, padding: 16 }}>
              <div style={{ color: ENCORE.textSecondary, fontSize: 12, fontWeight: 600 }}>Plays</div>
              <div style={{ color: LAWAIH_TOKENS.textPrimary, fontSize: 24, fontWeight: 700, marginTop: 8, fontVariantNumeric: 'tabular-nums' }}>
                {loading ? '—' : (diagnostics?.summary?.total_plays ?? 0).toLocaleString()}
              </div>
              <div style={{ color: ENCORE.accentPrimary, fontSize: 12, fontWeight: 600, marginTop: 4 }}>
                {loading ? 'Pending metrics…' : `${REACH_LEVELS.find((l) => l.tier === currentTier)?.title || 'Catalog'} reach`}
              </div>
            </div>

            {[
              { label: 'Save rate', value: pct(diagnostics?.summary?.avg_save_rate), color: LAWAIH_TOKENS.accentPrimary },
              { label: 'Completion', value: pct(diagnostics?.summary?.avg_completion_rate), color: LAWAIH_TOKENS.textPrimary },
              { label: 'Early skips', value: pct(diagnostics?.summary?.avg_early_skip_rate), color: LAWAIH_TOKENS.textPrimary },
              { label: 'Clip joins', value: pct(diagnostics?.summary?.avg_lamhat_conversion_rate), color: LAWAIH_TOKENS.textPrimary },
            ].map((card) => (
              <div key={card.label} style={{ backgroundColor: LAWAIH_TOKENS.bgEditorial, borderRadius: 12, padding: 16 }}>
                <div style={{ color: ENCORE.textSecondary, fontSize: 12, fontWeight: 600 }}>{card.label}</div>
                <div style={{ color: card.color, fontSize: 24, fontWeight: 700, marginTop: 8, fontVariantNumeric: 'tabular-nums' }}>
                  {loading ? '—' : card.value}
                </div>
              </div>
            ))}
          </div>

          {/* Tracks & Clip Publisher */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 16 }}>
            <div style={{ backgroundColor: LAWAIH_TOKENS.bgEditorial, borderRadius: 12, padding: 20 }}>
              <div style={{ color: LAWAIH_TOKENS.textPrimary, fontSize: 16, fontWeight: 600, marginBottom: 12 }}>
                Releases ({diagnostics?.tracks?.length || 0})
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 400, overflowY: 'auto' }}>
                {(diagnostics?.tracks || []).map((tr) => {
                  const active = tr.track_id === selectedTrack?.track_id;
                  return (
                    <button
                      key={tr.track_id}
                      type="button"
                      data-testid={`studio-release-${tr.track_id}`}
                      onClick={() => handleSelectTrack(tr)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        padding: '8px 12px',
                        borderRadius: 8,
                        border: 'none',
                        backgroundColor: active ? LAWAIH_TOKENS.bgCharcoal : 'transparent',
                        color: LAWAIH_TOKENS.textPrimary,
                        cursor: 'pointer',
                        textAlign: 'left',
                      }}
                    >
                      <SmartArtwork
                        uri={tr.cover_url || undefined}
                        title={tr.title}
                        categoryHint={tr.category_slug}
                        size={40}
                        borderRadius={6}
                      />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 14, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {tr.title}
                        </div>
                        <div style={{ fontSize: 12, color: ENCORE.textSecondary, fontVariantNumeric: 'tabular-nums' }}>
                          {tr.total_plays} plays · {pct(tr.completion_rate)} completed
                        </div>
                      </div>
                    </button>
                  );
                })}
                {!loading && (diagnostics?.tracks || []).length === 0 ? (
                  <div
                    data-testid="studio-empty-releases"
                    style={{ color: ENCORE.textSecondary, fontSize: 13, display: 'flex', flexDirection: 'column', gap: 10, paddingTop: 4 }}
                  >
                    <span>No published releases found for analytics yet.</span>
                    <button
                      type="button"
                      onClick={() => onNavigate('/upload')}
                      style={{
                        alignSelf: 'flex-start',
                        height: 34,
                        padding: '0 14px',
                        borderRadius: 9999,
                        border: `1px solid ${ENCORE.borderSubtle}`,
                        backgroundColor: ENCORE.bgSurface,
                        color: ENCORE.textPrimary,
                        fontSize: 12,
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      Submit recording
                    </button>
                  </div>
                ) : null}
              </div>
            </div>

            {selectedTrack ? (
            <div
              data-testid="studio-clip-publisher"
              style={{
                backgroundColor: LAWAIH_TOKENS.bgEditorial,
                borderRadius: 12,
                padding: 20,
                display: 'flex',
                flexDirection: 'column',
                gap: 16,
              }}
            >
              <div>
                <div style={{ color: LAWAIH_TOKENS.textPrimary, fontSize: 16, fontWeight: 600, marginBottom: 2 }}>
                  Most replayed &amp; clip publisher
                </div>
                <div style={{ color: ENCORE.textSecondary, fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>
                  {selectedTrack.title} · Peak {formatSec(selectedTrack.top_hook_sec)}
                </div>
              </div>

              {realBuckets.length > 0 ? (
                <div
                  data-testid="studio-rewind-chart"
                  style={{
                    height: 108,
                    backgroundColor: LAWAIH_TOKENS.bgBase,
                    borderRadius: 8,
                    padding: '12px 12px 8px',
                    display: 'flex',
                    alignItems: 'flex-end',
                    gap: 4,
                    overflow: 'hidden',
                  }}
                >
                  {realBuckets.map((bucket) => {
                    const count = Math.max(0, Number(bucket.rewind_count || 0));
                    const heightPct = count > 0
                      ? Math.min(100, Math.max(8, Math.round((count / maxRewind) * 100)))
                      : 4;
                    const isPeak = bucket.bucket_sec === selectedTrack.top_hook_sec && count > 0;
                    return (
                      <button
                        key={bucket.bucket_sec}
                        type="button"
                        aria-label={`Set clip start to ${formatSec(bucket.bucket_sec)} (${count} replays)`}
                        title={`${formatSec(bucket.bucket_sec)} · ${count} replays`}
                        onClick={() => setClipStartSec(bucket.bucket_sec)}
                        style={{
                          flex: 1,
                          height: `${heightPct}%`,
                          maxHeight: '100%',
                          borderRadius: '4px 4px 0 0',
                          border: 'none',
                          backgroundColor: isPeak ? ENCORE.accentPrimary : ENCORE.borderStrong,
                          cursor: 'pointer',
                          padding: 0,
                        }}
                      />
                    );
                  })}
                </div>
              ) : (
                <div
                  data-testid="studio-no-replay-buckets"
                  style={{
                    minHeight: 72,
                    backgroundColor: LAWAIH_TOKENS.bgBase,
                    borderRadius: 8,
                    padding: 14,
                    display: 'flex',
                    alignItems: 'center',
                    color: ENCORE.textSecondary,
                    fontSize: 13,
                  }}
                >
                  No listener replay segments recorded for this release yet. Choose a manual start time below.
                </div>
              )}

              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ display: 'flex', gap: 12 }}>
                  <label style={{ flex: 1, color: ENCORE.textSecondary, fontSize: 12 }}>
                    Start ({formatSec(clipStartSec)})
                    <input
                      type="number"
                      min={0}
                      max={Math.max(30, (selectedTrack?.duration_sec || 300) - 15)}
                      value={clipStartSec}
                      onChange={(e) => setClipStartSec(Math.max(0, Number(e.target.value) || 0))}
                      style={{
                        display: 'block',
                        width: '100%',
                        height: 36,
                        marginTop: 4,
                        padding: '0 12px',
                        borderRadius: 6,
                        border: 'none',
                        backgroundColor: LAWAIH_TOKENS.bgBase,
                        color: LAWAIH_TOKENS.textPrimary,
                        boxSizing: 'border-box',
                      }}
                    />
                  </label>

                  <label style={{ flex: 1, color: ENCORE.textSecondary, fontSize: 12 }}>
                    Length (15–45s)
                    <input
                      type="number"
                      min={15}
                      max={45}
                      value={clipDurationSec}
                      onChange={(e) =>
                        setClipDurationSec(Math.max(15, Math.min(45, Number(e.target.value) || 30)))
                      }
                      style={{
                        display: 'block',
                        width: '100%',
                        height: 36,
                        marginTop: 4,
                        padding: '0 12px',
                        borderRadius: 6,
                        border: 'none',
                        backgroundColor: LAWAIH_TOKENS.bgBase,
                        color: LAWAIH_TOKENS.textPrimary,
                        boxSizing: 'border-box',
                      }}
                    />
                  </label>
                </div>

                <input
                  type="text"
                  aria-label="Optional caption"
                  value={captionPreview}
                  onChange={(e) => setCaptionPreview(e.target.value)}
                  placeholder="Optional caption"
                  maxLength={180}
                  style={{
                    width: '100%',
                    height: 36,
                    padding: '0 12px',
                    borderRadius: 6,
                    border: 'none',
                    backgroundColor: LAWAIH_TOKENS.bgBase,
                    color: LAWAIH_TOKENS.textPrimary,
                    fontSize: 13,
                    boxSizing: 'border-box',
                  }}
                />

                <button
                  type="button"
                  disabled={!selectedTrack || publishing}
                  onClick={handlePublishClip}
                  style={{
                    width: '100%',
                    height: 40,
                    borderRadius: 9999,
                    border: 'none',
                    backgroundColor: ENCORE.accentPrimary,
                    color: ENCORE.accentOnPrimary,
                    fontSize: 14,
                    fontWeight: 600,
                    opacity: !selectedTrack || publishing ? 0.5 : 1,
                    cursor: !selectedTrack || publishing ? 'not-allowed' : 'pointer',
                  }}
                >
                  {publishing
                    ? 'Publishing…'
                    : `Publish ${clipDurationSec}s clip (${formatSec(clipStartSec)}–${formatSec(clipStartSec + clipDurationSec)})`}
                </button>
              </div>
            </div>
            ) : (
            <div
              data-testid="studio-clip-select-prompt"
              style={{
                backgroundColor: LAWAIH_TOKENS.bgEditorial,
                borderRadius: 12,
                padding: 20,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: ENCORE.textSecondary,
                fontSize: 13,
                textAlign: 'center',
              }}
            >
              {(diagnostics?.tracks || []).length > 0
                ? 'Select a release from the left list to inspect replay peaks and publish an official clip.'
                : 'Clip publishing tools unlock once at least one release is available.'}
            </div>
            )}
          </div>
        </>
        )
      ) : null}
    </div>
  );
};
