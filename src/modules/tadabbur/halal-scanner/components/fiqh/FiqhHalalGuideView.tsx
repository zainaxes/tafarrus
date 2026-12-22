/**
 * Taffarus Tadabbur — Feature #3, Phase 3: 5-Card Hanafi Food & Product Reference Hub
 *
 * Powered directly by `FIQH_HALAL_GUIDE_REGISTRY`.
 * Zero YouTube iframes mounted on initial render; enforces AT MOST 1 mounted iframe
 * across all 5 cards and multi-clip switchers at any time.
 */

import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, ExternalLink } from 'lucide-react';
import { FIQH_HALAL_GUIDE_REGISTRY } from '../../data/fiqhHalalGuideRegistry';
import type { FiqhHalalGuideCard, ScannerLang } from '../../types/scanner.types';
import {
  isRtlScannerLang,
  renderBidiText,
  resolveScannerTextMeta,
  scannerLabel,
} from '../../utils/scannerI18n';
import { LazyOfficialVideoPlayer } from './LazyOfficialVideoPlayer';

export interface FiqhHalalGuideViewProps {
  guides?: readonly FiqhHalalGuideCard[];
  lang: ScannerLang;
  isOnline?: boolean;
}

function isSafeHttpsUrl(url?: string): boolean {
  return Boolean(url && /^https:\/\//i.test(url.trim()));
}

export const FiqhHalalGuideView: React.FC<FiqhHalalGuideViewProps> = ({
  guides = FIQH_HALAL_GUIDE_REGISTRY,
  lang,
  isOnline,
}) => {
  // Single active video key guarantees AT MOST 1 YouTube iframe across the entire view
  const [activeVideoKey, setActiveVideoKey] = useState<string | null>(null);
  // Selected clip index per multi-clip card (e.g. Alcohol: Perfumes | Medicines | Sanitizers)
  const [selectedClipByCard, setSelectedClipByCard] = useState<Record<string, string>>({});
  // Collapsible checklist toggle for long lists (e.g. 22 Forbidden Parts)
  const [expandedChecklistCards, setExpandedChecklistCards] = useState<Record<string, boolean>>({});

  const isRtl = isRtlScannerLang(lang);
  const textDir = isRtl ? 'rtl' : 'ltr';

  const orderedGuides = useMemo(
    () => [...guides].sort((a, b) => a.orderIndex - b.orderIndex),
    [guides]
  );

  return (
    <section
      className="hs-directory"
      aria-label="Hanafi Fiqh Halal Guide"
      data-testid="fiqh-halal-guide-view"
    >
      <div className="hs-guide-list">
        {orderedGuides.map((card) => {
          const isLongChecklist = card.bullets.length > 8;
          const isChecklistExpanded = Boolean(expandedChecklistCards[card.id]);
          const visibleBullets =
            isLongChecklist && !isChecklistExpanded
              ? card.bullets.slice(0, 6)
              : card.bullets;

          const hasClips = Array.isArray(card.videoClips) && card.videoClips.length > 0;
          const activeClip = hasClips
            ? card.videoClips!.find((c) => c.id === selectedClipByCard[card.id]) ||
              card.videoClips![0]
            : null;

          const videoKey = activeClip
            ? `${card.id}:${activeClip.id}`
            : card.r2Key
              ? `${card.id}:main`
              : null;

          const titleMeta = resolveScannerTextMeta(card.title, lang);
          const subtitleMeta = resolveScannerTextMeta(card.subtitle, lang);
          const summaryMeta = resolveScannerTextMeta(card.summary, lang);
          const bulletsDir = card.bullets.length > 0 ? resolveScannerTextMeta(card.bullets[0], lang).dir : textDir;

          return (
            <article
              key={card.id}
              className="hs-guide-card"
              data-testid={`fiqh-guide-card-${card.id}`}
            >
              <div className="hs-guide-titles">
                <h3
                  className="hs-guide-title"
                  dir={titleMeta.dir}
                  lang={titleMeta.lang}
                >
                  {renderBidiText(titleMeta.value, titleMeta.lang)}
                </h3>
                <p
                  className="hs-guide-subtitle"
                  dir={subtitleMeta.dir}
                  lang={subtitleMeta.lang}
                >
                  {renderBidiText(subtitleMeta.value, subtitleMeta.lang)}
                </p>
              </div>

              <p
                className="hs-guide-summary"
                dir={summaryMeta.dir}
                lang={summaryMeta.lang}
              >
                {renderBidiText(summaryMeta.value, summaryMeta.lang)}
              </p>

              <ul
                className={`hs-guide-bullets ${isLongChecklist ? 'is-grid-checklist' : ''}`}
                dir={bulletsDir}
                lang={bulletsDir === 'ltr' ? 'en' : lang}
              >
                {visibleBullets.map((bullet, idx) => {
                  const bMeta = resolveScannerTextMeta(bullet, lang);
                  return (
                    <li key={`${card.id}-b-${idx}`} className="hs-guide-bullet-item" dir={bMeta.dir} lang={bMeta.lang}>
                      {renderBidiText(bMeta.value, bMeta.lang)}
                    </li>
                  );
                })}
              </ul>

              {isLongChecklist && (
                <button
                  type="button"
                  className="hs-checklist-toggle hs-tap-target"
                  aria-expanded={isChecklistExpanded}
                  onClick={() =>
                    setExpandedChecklistCards((prev) => ({
                      ...prev,
                      [card.id]: !prev[card.id],
                    }))
                  }
                  data-testid={`toggle-checklist-${card.id}`}
                >
                  {isChecklistExpanded ? (
                    <>
                      <ChevronUp size={15} aria-hidden="true" />
                      <span dir={textDir} lang={lang}>
                        {scannerLabel(lang, 'Show fewer parts', 'فہرست مختصر کریں', 'عرض أقل')}
                      </span>
                    </>
                  ) : (
                    <>
                      <ChevronDown size={15} aria-hidden="true" />
                      <span dir={textDir} lang={lang}>
                        {scannerLabel(
                          lang,
                          `Show all ${card.bullets.length} forbidden parts`,
                          `تمام ${card.bullets.length} حرام اجزاء دیکھیں`,
                          `عرض جميع الأجزاء (${card.bullets.length})`
                        )}
                      </span>
                    </>
                  )}
                </button>
              )}

              <div className="hs-citation-row">
                <span className="hs-citation-text" dir="ltr">
                  {card.sourceCitation}
                </span>
                {isSafeHttpsUrl(card.sourceUrl) && (
                  <a
                    href={card.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hs-link-inline"
                    dir={textDir}
                    lang={lang}
                    data-testid={`fiqh-source-link-${card.id}`}
                  >
                    <span>{scannerLabel(lang, 'Source', 'ماخذ', 'المصدر')}</span>
                    <ExternalLink size={12} aria-hidden="true" />
                  </a>
                )}
              </div>

              {/* Multi-clip switcher pills (e.g. Alcohol: Perfumes | Medicines | Sanitizers) */}
              {hasClips && activeClip && videoKey && (
                <div className="hs-clip-block">
                  <div
                    className="hs-clip-pills"
                    role="group"
                    aria-label="Select Topic Video"
                  >
                    {card.videoClips!.map((clip) => {
                      const isSelected = clip.id === activeClip.id;
                      return (
                        <button
                          key={clip.id}
                          type="button"
                          className={`hs-clip-pill ${isSelected ? 'is-active' : ''}`}
                          aria-pressed={isSelected}
                          onClick={() => {
                            setSelectedClipByCard((prev) => ({
                              ...prev,
                              [card.id]: clip.id,
                            }));
                            // If a video in this card is already open, swap smoothly to the new clip
                            if (activeVideoKey?.startsWith(`${card.id}:`)) {
                              setActiveVideoKey(`${card.id}:${clip.id}`);
                            }
                          }}
                          data-testid={`clip-pill-${clip.id}`}
                        >
                          <span dir={resolveScannerTextMeta(clip.label, lang).dir} lang={resolveScannerTextMeta(clip.label, lang).lang}>
                            {resolveScannerTextMeta(clip.label, lang).value}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <LazyOfficialVideoPlayer
                    r2Key={activeClip.r2Key}
                    posterR2Key={activeClip.posterR2Key}
                    scholarName={activeClip.scholarName}
                    clipLabel={resolveScannerTextMeta(activeClip.label, lang).value}
                    lang={lang}
                    isOnline={isOnline}
                    isOpen={activeVideoKey === videoKey}
                    onToggle={(next) =>
                      setActiveVideoKey(next ? videoKey : null)
                    }
                  />
                </div>
              )}

              {/* Single official scholar video drawer */}
              {!hasClips && card.r2Key && videoKey && (
                <LazyOfficialVideoPlayer
                  r2Key={card.r2Key}
                  posterR2Key={card.posterR2Key}
                  scholarName={card.scholarName || 'Darul Ifta Ahlesunnat'}
                  lang={lang}
                  isOnline={isOnline}
                  isOpen={activeVideoKey === videoKey}
                  onToggle={(next) => setActiveVideoKey(next ? videoKey : null)}
                />
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
};
