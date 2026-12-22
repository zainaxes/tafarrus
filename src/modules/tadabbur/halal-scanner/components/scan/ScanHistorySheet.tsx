/**
 * Taffarus Tadabbur — 50-Item Offline Scan History Sheet
 */

import React from 'react';
import { Trash2, X } from 'lucide-react';
import type { DualScanEvaluation, ScannerLang } from '../../types/scanner.types';
import { isRtlScannerLang, scannerLabel } from '../../utils/scannerI18n';

export interface ScanHistorySheetProps {
  isOpen: boolean;
  items: readonly DualScanEvaluation[];
  lang?: ScannerLang;
  onClose: () => void;
  onSelect: (item: DualScanEvaluation) => void;
  onClearAll: () => void;
}

export const ScanHistorySheet: React.FC<ScanHistorySheetProps> = ({
  isOpen,
  items,
  lang = 'en',
  onClose,
  onSelect,
  onClearAll,
}) => {
  if (!isOpen) return null;

  const isRtl = isRtlScannerLang(lang);
  const textDir = isRtl ? 'rtl' : 'ltr';

  return (
    <div className="hs-modal-backdrop" role="dialog" aria-modal="true" aria-label="Scan History">
      <div className="hs-modal-card">
        <div className="hs-modal-header">
          <h3 className="hs-modal-title" dir={textDir} lang={lang}>
            {scannerLabel(lang, 'Recent scans', 'حالیہ اسکین ہسٹری', 'سجل الفحص')} ({items.length})
          </h3>
          <div className="hs-modal-actions">
            {items.length > 0 && (
              <button
                type="button"
                className="hs-btn-ghost hs-tap-target"
                onClick={onClearAll}
              >
                <Trash2 size={14} aria-hidden="true" />
                <span>{scannerLabel(lang, 'Clear', 'صاف کریں', 'مسح')}</span>
              </button>
            )}
            <button
              type="button"
              className="hs-icon-btn hs-tap-target"
              onClick={onClose}
              aria-label="Close history"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>
        </div>

        {items.length === 0 ? (
          <div className="hs-empty-box" dir={textDir} lang={lang}>
            {scannerLabel(lang, 'No scans yet', 'کوئی اسکین محفوظ نہیں', 'لا توجد عمليات مسح')}
          </div>
        ) : (
          <ul className="hs-history-list">
            {items.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  className="hs-history-row"
                  onClick={() => {
                    onSelect(item);
                    onClose();
                  }}
                >
                  <div className="hs-history-meta">
                    <div className="hs-history-name">{item.productName}</div>
                    <div className="hs-history-sub" dir="ltr">
                      {item.brand || item.barcode || 'Manual'}
                    </div>
                  </div>
                  <div className="hs-history-badges">
                    <span className={`hs-tier-badge hs-tier-${item.halal.verdict.toLowerCase()}`}>
                      {item.halal.verdict}
                    </span>
                    {item.boycott.status !== 'NOT_LISTED' && (
                      <span className="hs-tier-badge hs-tier-boycott">BOYCOTT</span>
                    )}
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
};
