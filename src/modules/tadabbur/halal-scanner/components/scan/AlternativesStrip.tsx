/**
 * Taffarus Tadabbur — Multi-Alternative Chips Strip (PK + Global)
 *
 * Shared across Phase 2 `DualResultSheet` and Phase 3 `BoycottBrandSearchView`.
 * Never shows a single-brand endorsement — always surfaces multiple verified local (PK) & global alternatives.
 */

import React from 'react';
import type { BoycottAlternative, ScannerLang } from '../../types/scanner.types';
import { isRtlScannerLang, scannerLabel } from '../../utils/scannerI18n';

export interface AlternativesStripProps {
  localAlternativesPk: readonly BoycottAlternative[];
  globalAlternatives: readonly BoycottAlternative[];
  lang?: ScannerLang;
}

export const AlternativesStrip: React.FC<AlternativesStripProps> = ({
  localAlternativesPk,
  globalAlternatives,
  lang = 'en',
}) => {
  if (localAlternativesPk.length === 0 && globalAlternatives.length === 0) {
    return null;
  }

  return (
    <div className="hs-alt-wrap" data-testid="alternatives-strip">
      {localAlternativesPk.length > 0 && (
        <div className="hs-alt-group">
          <div
            className="hs-alt-label"
            dir={isRtlScannerLang(lang) ? 'rtl' : 'ltr'}
            lang={lang}
          >
            {scannerLabel(lang, 'Local alternatives (PK)', 'مقامی متبادل (پاکستان)', 'بدائل محلية (باكستان)')}
          </div>
          <div className="hs-chip-row" role="list" aria-label="Local Alternatives Pakistan">
            {localAlternativesPk.map((alt) => (
              <span
                key={`pk-${alt.name}`}
                role="listitem"
                className="hs-alt-chip hs-alt-chip-pk"
                dir="ltr"
              >
                {alt.name}
              </span>
            ))}
          </div>
        </div>
      )}

      {globalAlternatives.length > 0 && (
        <div className="hs-alt-group">
          <div
            className="hs-alt-label"
            dir={isRtlScannerLang(lang) ? 'rtl' : 'ltr'}
            lang={lang}
          >
            {scannerLabel(lang, 'Global alternatives', 'عالمی متبادل', 'بدائل عالمية')}
          </div>
          <div className="hs-chip-row" role="list" aria-label="Global Alternatives">
            {globalAlternatives.map((alt) => (
              <span
                key={`gl-${alt.name}`}
                role="listitem"
                className="hs-alt-chip hs-alt-chip-global"
                dir="ltr"
              >
                {alt.name}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
