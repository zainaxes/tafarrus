/**
 * Taffarus Tadabbur — Zero-Noise Dual-Mode Scan Result Sheet
 *
 * Strictly separates:
 * - Shariah Fiqh Verdict (`Halal / Haram`: HALAL, MASHBOOH, HARAM, INSUFFICIENT_DATA)
 * - Corporate Boycott Status (`Boycott Check`: BOYCOTT_LISTED, ISRAELI_BARCODE_729, NOT_LISTED)
 */

import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Flag,
  HelpCircle,
  RotateCcw,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import type {
  BoycottVerdict,
  DualScanEvaluation,
  HalalVerdict,
  ScannerLang,
  ScannerMode,
} from '../../types/scanner.types';
import { AlternativesStrip } from './AlternativesStrip';
import { CircularBrandLogo } from '../boycott/CircularBrandLogo';
import {
  isRtlScannerLang,
  renderBidiText,
  resolveScannerTextMeta,
  scannerLabel,
} from '../../utils/scannerI18n';

export interface DualResultSheetProps {
  evaluation: DualScanEvaluation;
  activeMode: ScannerMode;
  onModeChange: (mode: ScannerMode) => void;
  onScanNext: () => void;
  onOpenBrandAlternatives?: (brandId: string) => void;
  lang?: ScannerLang;
}

const HALAL_LABEL: Record<HalalVerdict, { en: string; ur: string; ar: string; tone: string }> = {
  HALAL: { en: 'HALAL', ur: 'حلال', ar: 'حلال', tone: 'halal' },
  MASHBOOH: { en: 'MASHBOOH (VERIFY)', ur: 'مشکوک (تصدیق کریں)', ar: 'مشتبه (تحقق)', tone: 'mashbooh' },
  HARAM: { en: 'HARAM (AVOID)', ur: 'حرام (اجتناب کریں)', ar: 'حرام (تجنب)', tone: 'haram' },
  INSUFFICIENT_DATA: {
    en: 'INGREDIENTS NEEDED',
    ur: 'اجزاء درکار ہیں',
    ar: 'المكونات مطلوبة',
    tone: 'neutral',
  },
};

const BOYCOTT_LABEL: Record<BoycottVerdict, { en: string; ur: string; ar: string; tone: string }> = {
  BOYCOTT_LISTED: { en: 'BOYCOTT LISTED', ur: 'بائیکاٹ فہرست میں شامل', ar: 'مدرج في المقاطعة', tone: 'boycott' },
  ISRAELI_BARCODE_729: {
    en: 'ISRAELI BARCODE (729)',
    ur: 'اسرائیلی بارکوڈ (729)',
    ar: 'باركود إسرائيلي (729)',
    tone: 'boycott',
  },
  NOT_LISTED: { en: 'NOT LISTED', ur: 'فہرست میں شامل نہیں', ar: 'غير مدرج', tone: 'neutral' },
};

function isSafeHttpsUrl(url?: string): boolean {
  return Boolean(url && /^https:\/\//i.test(url.trim()));
}

export const DualResultSheet: React.FC<DualResultSheetProps> = ({
  evaluation,
  activeMode,
  onModeChange,
  onScanNext,
  onOpenBrandAlternatives,
  lang = 'en',
}) => {
  const [expandedCode, setExpandedCode] = useState<string | null>(null);
  const [alertDismissed, setAlertDismissed] = useState(false);
  const { halal, boycott } = evaluation;

  const halalMeta = HALAL_LABEL[halal.verdict];
  const boycottMeta = BOYCOTT_LABEL[boycott.status];
  const isRtl = isRtlScannerLang(lang);
  const textDir = isRtl ? 'rtl' : 'ltr';

  const isBoycottHit =
    boycott.status === 'BOYCOTT_LISTED' || boycott.status === 'ISRAELI_BARCODE_729';

  // Full-screen blood-red alert when scanned/checked product matches boycott list
  if (isBoycottHit && !alertDismissed) {
    const brandDisplayName = boycott.matchedBrand || evaluation.brand || evaluation.productName;
    const reasonMeta = resolveScannerTextMeta(boycott.reason, lang);
    const orderedAlts = [
      ...boycott.localAlternativesPk,
      ...boycott.globalAlternatives,
    ];
    const previewAlts = orderedAlts.slice(0, 4);
    const hasMoreAlts = orderedAlts.length > 4 && Boolean(boycott.brandId && onOpenBrandAlternatives);

    return (
      <div
        role="alertdialog"
        aria-modal="true"
        aria-label={`Boycott alert: ${brandDisplayName}`}
        data-testid="boycott-blood-red-alert"
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 9000,
          backgroundColor: '#7F0A0A',
          color: '#FFFFFF',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '32px 24px',
          overflowY: 'auto',
          boxSizing: 'border-box',
          gap: 28,
        }}
      >
        <div
          style={{
            width: '100%',
            maxWidth: 520,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            textAlign: 'center',
            gap: 20,
          }}
        >
          <CircularBrandLogo
            name={brandDisplayName}
            logoUrl={boycott.logoUrl}
            size={84}
            inverted
          />

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <h2
              style={{
                margin: 0,
                fontSize: 30,
                fontWeight: 800,
                letterSpacing: '-0.02em',
                color: '#FFFFFF',
              }}
            >
              {brandDisplayName}
            </h2>
            <p
              dir={reasonMeta.dir}
              lang={reasonMeta.lang}
              style={{
                margin: 0,
                fontSize: 15.5,
                lineHeight: 1.55,
                color: 'rgba(255,255,255,0.92)',
              }}
            >
              {renderBidiText(reasonMeta.value, reasonMeta.lang)}
            </p>
          </div>

          <div style={{ width: '100%', marginTop: 8 }}>
            {previewAlts.length === 0 ? (
              <div
                style={{
                  fontSize: 15,
                  fontWeight: 500,
                  color: 'rgba(255,255,255,0.82)',
                }}
              >
                No alternative found in system
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14, alignItems: 'center' }}>
                <div
                  style={{
                    fontSize: 12,
                    fontWeight: 700,
                    letterSpacing: '0.08em',
                    textTransform: 'uppercase',
                    color: 'rgba(255,255,255,0.72)',
                  }}
                >
                  Alternatives
                </div>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                    gap: 14,
                    width: '100%',
                    maxWidth: 420,
                  }}
                >
                  {previewAlts.map((alt) => (
                    <div
                      key={`${alt.region}-${alt.name}`}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 10,
                        textAlign: 'left',
                      }}
                    >
                      <CircularBrandLogo name={alt.name} size={34} inverted />
                      <span
                        style={{
                          fontSize: 14,
                          fontWeight: 600,
                          color: '#FFFFFF',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {alt.name}
                      </span>
                    </div>
                  ))}
                </div>

                {hasMoreAlts ? (
                  <button
                    type="button"
                    data-testid="boycott-alert-view-more"
                    onClick={() => {
                      if (boycott.brandId && onOpenBrandAlternatives) {
                        onOpenBrandAlternatives(boycott.brandId);
                      }
                    }}
                    style={{
                      marginTop: 6,
                      height: 38,
                      padding: '0 22px',
                      borderRadius: 9999,
                      border: 'none',
                      backgroundColor: '#FFFFFF',
                      color: '#7F0A0A',
                      fontSize: 13.5,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    View more
                  </button>
                ) : null}
              </div>
            )}
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 12,
              flexWrap: 'wrap',
              marginTop: 12,
            }}
          >
            <button
              type="button"
              onClick={() => setAlertDismissed(true)}
              style={{
                height: 40,
                padding: '0 18px',
                borderRadius: 9999,
                border: 'none',
                backgroundColor: 'rgba(255,255,255,0.18)',
                color: '#FFFFFF',
                fontSize: 13.5,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Halal check
            </button>
            <button
              type="button"
              onClick={onScanNext}
              style={{
                height: 40,
                padding: '0 20px',
                borderRadius: 9999,
                border: 'none',
                backgroundColor: 'rgba(0,0,0,0.32)',
                color: '#FFFFFF',
                fontSize: 13.5,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Scan next
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <section className="hs-result-sheet" aria-label="Scan Result" data-testid="dual-result-sheet">
      <div className="hs-result-header">
        <div className="hs-result-product-meta">
          <h2 className="hs-result-title">{evaluation.productName}</h2>
          <div className="hs-result-sub" dir="ltr">
            {evaluation.brand ? <span>{evaluation.brand}</span> : null}
            {evaluation.barcode ? <span className="hs-mono">#{evaluation.barcode}</span> : null}
          </div>
        </div>
        <button
          type="button"
          className="hs-btn-ghost hs-tap-target"
          onClick={onScanNext}
          aria-label="Scan another product"
        >
          <RotateCcw size={16} aria-hidden="true" />
          <span>{scannerLabel(lang, 'Scan next', 'نیا اسکین', 'مسح جديد')}</span>
        </button>
      </div>

      {/* Dual-Mode Segmented Switch — Strict Shariah vs Corporate Boycott Separation */}
      <div className="hs-segmented" role="tablist" aria-label="Result Mode">
        <button
          type="button"
          role="tab"
          aria-selected={activeMode === 'halal'}
          className={`hs-seg-btn ${activeMode === 'halal' ? 'is-active' : ''}`}
          onClick={() => onModeChange('halal')}
          data-testid="mode-tab-halal"
        >
          <span className={`hs-dot hs-dot-${halalMeta.tone}`} aria-hidden="true" />
          <span>{scannerLabel(lang, 'Halal / Haram', 'حلال / حرام (فقہ حنفی)', 'حلال / حرام')}</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeMode === 'boycott'}
          className={`hs-seg-btn ${activeMode === 'boycott' ? 'is-active' : ''}`}
          onClick={() => onModeChange('boycott')}
          data-testid="mode-tab-boycott"
        >
          <span className={`hs-dot hs-dot-${boycottMeta.tone}`} aria-hidden="true" />
          <span>{scannerLabel(lang, 'Boycott check', 'بائیکاٹ چیک', 'فحص المقاطعة')}</span>
        </button>
      </div>

      {activeMode === 'halal' ? (
        <div className="hs-panel" data-testid="halal-verdict-panel">
          <div className={`hs-verdict-banner hs-tone-${halalMeta.tone}`}>
            <div className="hs-verdict-icon" aria-hidden="true">
              {halal.verdict === 'HALAL' && <CheckCircle2 size={20} />}
              {halal.verdict === 'MASHBOOH' && <AlertTriangle size={20} />}
              {halal.verdict === 'HARAM' && <XCircle size={20} />}
              {halal.verdict === 'INSUFFICIENT_DATA' && <HelpCircle size={20} />}
            </div>
            <div
              className="hs-verdict-title"
              dir={textDir}
              lang={lang}
            >
              {halalMeta[lang]}
            </div>
          </div>

          {(() => {
            const sumMeta = resolveScannerTextMeta(halal.summary, lang);
            return (
              <p className="hs-summary-text" dir={sumMeta.dir} lang={sumMeta.lang}>
                {renderBidiText(sumMeta.value, sumMeta.lang)}
              </p>
            );
          })()}

          {halal.flaggedIngredients.length > 0 && (
            <div className="hs-flagged-section">
              <div className="hs-section-label">
                {scannerLabel(lang, 'Detected additives & ingredients', 'نشان زد اجزاء', 'الإضافات والمكونات')}
              </div>
              <div className="hs-flagged-list">
                {halal.flaggedIngredients.map((item) => {
                  const isOpen = expandedCode === item.code;
                  const tone = item.verdict.toLowerCase();
                  const iNameMeta = resolveScannerTextMeta(item.name, lang);
                  const iRulingMeta = resolveScannerTextMeta(item.hanafiRuling, lang);
                  const iQualMeta = item.qualifierNote ? resolveScannerTextMeta(item.qualifierNote, lang) : null;
                  const iActMeta = item.actionNote ? resolveScannerTextMeta(item.actionNote, lang) : null;
                  return (
                    <div
                      key={item.code}
                      className={`hs-flagged-card hs-border-${tone}`}
                    >
                      <button
                        type="button"
                        className="hs-flagged-trigger"
                        aria-expanded={isOpen}
                        onClick={() => setExpandedCode(isOpen ? null : item.code)}
                      >
                        <span className="hs-code-pill" dir="ltr">
                          {item.code}
                        </span>
                        <span
                          className="hs-flagged-name"
                          dir={iNameMeta.dir}
                          lang={iNameMeta.lang}
                        >
                          {renderBidiText(iNameMeta.value, iNameMeta.lang)}
                        </span>
                        <span className={`hs-tier-badge hs-tier-${tone}`}>
                          {item.verdict}
                        </span>
                        {isOpen ? (
                          <ChevronUp size={16} aria-hidden="true" />
                        ) : (
                          <ChevronDown size={16} aria-hidden="true" />
                        )}
                      </button>

                      {isOpen && (
                        <div className="hs-flagged-detail">
                          <p
                            className="hs-ruling-text"
                            dir={iRulingMeta.dir}
                            lang={iRulingMeta.lang}
                          >
                            {renderBidiText(iRulingMeta.value, iRulingMeta.lang)}
                          </p>
                          {iQualMeta && (
                            <p
                              className="hs-action-note"
                              dir={iQualMeta.dir}
                              lang={iQualMeta.lang}
                            >
                              {renderBidiText(iQualMeta.value, iQualMeta.lang)}
                            </p>
                          )}
                          {iActMeta && item.verdict === 'MASHBOOH' && (
                            <p
                              className="hs-action-note"
                              dir={iActMeta.dir}
                              lang={iActMeta.lang}
                            >
                              {renderBidiText(iActMeta.value, iActMeta.lang)}
                            </p>
                          )}
                          <div className="hs-citation-row">
                            <span className="hs-citation-text" dir="ltr">{item.citationLabel}</span>
                            {isSafeHttpsUrl(item.citationUrl) && (
                              <a
                                href={item.citationUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="hs-link-inline"
                                dir={textDir}
                                lang={lang}
                              >
                                <span>{scannerLabel(lang, 'Source', 'ماخذ', 'المصدر')}</span>
                                <ExternalLink size={12} aria-hidden="true" />
                              </a>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="hs-panel" data-testid="boycott-verdict-panel">
          <div className={`hs-verdict-banner hs-tone-${boycottMeta.tone}`}>
            <div className="hs-verdict-icon" aria-hidden="true">
              {boycott.status === 'NOT_LISTED' ? (
                <Flag size={20} />
              ) : (
                <ShieldAlert size={20} />
              )}
            </div>
            <div
              className="hs-verdict-title"
              dir={textDir}
              lang={lang}
            >
              {boycottMeta[lang]}
            </div>
          </div>

          {boycott.parentCompany && (
            <div className="hs-parent-row" dir="ltr">
              <span className="hs-parent-label">Parent company</span>
              <span className="hs-parent-value">{boycott.parentCompany}</span>
              {boycott.tieType && (
                <span className="hs-tie-badge">{boycott.tieType}</span>
              )}
            </div>
          )}

          {(() => {
            const reasonMeta = resolveScannerTextMeta(boycott.reason, lang);
            return (
              <p
                className="hs-summary-text"
                dir={reasonMeta.dir}
                lang={reasonMeta.lang}
              >
                {renderBidiText(reasonMeta.value, reasonMeta.lang)}
              </p>
            );
          })()}

          {boycott.proofSources.length > 0 && (
            <div className="hs-proof-list">
              {boycott.proofSources
                .filter((src) => isSafeHttpsUrl(src.url))
                .map((src) => (
                  <a
                    key={src.url + src.label}
                    href={src.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hs-link-inline"
                    dir="ltr"
                  >
                    <span>{src.label}</span>
                    <ExternalLink size={12} aria-hidden="true" />
                  </a>
                ))}
            </div>
          )}

          <AlternativesStrip
            localAlternativesPk={boycott.localAlternativesPk}
            globalAlternatives={boycott.globalAlternatives}
            lang={lang}
          />
        </div>
      )}

      <div
        data-testid="halal-provenance-footer"
        style={{
          marginTop: 12,
          paddingTop: 12,
          borderTop: '1px solid rgba(128,128,128,0.2)',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          fontSize: 12,
          opacity: 0.85,
        }}
      >
        <span dir={textDir} lang={lang}>
          {renderBidiText(
            scannerLabel(
              lang,
              'Sources: Open Food Facts, E-code Hanafi Fiqh guide & brand registry · Reviewed Dec 2026',
              'ماخذ: Open Food Facts اور حنفی فقہ ڈیٹا · مقامی پیکج اپڈیٹ: دسمبر 2026',
              'المصادر: Open Food Facts ودليل الفقه الحنفي · تحديث ديسمبر 2026'
            ),
            lang
          )}
        </span>
        <a
          href="/contact?topic=halal-scanner"
          style={{ color: 'inherit', fontWeight: 600, textDecoration: 'underline' }}
        >
          {scannerLabel(lang, 'Report a correction', 'تصحیح بھیجیں', 'إبلاغ عن تصحيح')}
        </a>
      </div>
    </section>
  );
};
