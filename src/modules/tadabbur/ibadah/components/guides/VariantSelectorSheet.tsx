/**
 * Taffarus Tadabbur — Guide Variant Selector Sheet (`VariantSelectorSheet`)
 */

import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import type {
  GuideRecord,
  GuideVariantKey,
  GuideVariantType,
} from '../../types/ibadah.types';

export interface VariantOptionDescriptor {
  key: GuideVariantKey;
  labelEn: string;
  labelUr: string;
}

export const GENDER_VARIANT_OPTIONS: readonly VariantOptionDescriptor[] = [
  { key: 'men', labelEn: 'Men', labelUr: 'مرد' },
  { key: 'women', labelEn: 'Women', labelUr: 'خواتین' },
] as const;

export const JANAZAH_VARIANT_OPTIONS: readonly VariantOptionDescriptor[] = [
  { key: 'adult_male', labelEn: 'Adult male', labelUr: 'بالغ مرد' },
  { key: 'adult_female', labelEn: 'Adult female', labelUr: 'بالغ عورت' },
  { key: 'minor_boy', labelEn: 'Minor boy', labelUr: 'نابالغ لڑکا' },
  { key: 'minor_girl', labelEn: 'Minor girl', labelUr: 'نابالغ لڑکی' },
] as const;

export function getVariantOptionsForType(
  variantType: GuideVariantType
): readonly VariantOptionDescriptor[] {
  if (variantType === 'gender') return GENDER_VARIANT_OPTIONS;
  if (variantType === 'janazah_deceased') return JANAZAH_VARIANT_OPTIONS;
  return [];
}

export interface VariantSelectorSheetProps {
  guide: GuideRecord;
  onSelectVariant: (variantKey: GuideVariantKey) => void;
  onClose: () => void;
}

export const VariantSelectorSheet: React.FC<VariantSelectorSheetProps> = ({
  guide,
  onSelectVariant,
  onClose,
}) => {
  const options = getVariantOptionsForType(guide.variantType);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  if (options.length === 0) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="ibadah-variant-sheet-title"
      data-testid="ibadah-variant-sheet"
      data-variant-type={guide.variantType}
      className="ibadah-sheet-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="ibadah-sheet-panel">
        <div className="ibadah-sheet-handle" aria-hidden="true" />

        <div className="ibadah-sheet-header">
          <div className="ibadah-sheet-title-wrap">
            <h2 id="ibadah-variant-sheet-title" className="ibadah-sheet-title">
              {guide.title.en}
            </h2>
            <span dir="rtl" lang="ur" className="ibadah-sheet-title-ur">
              {guide.title.ur}
            </span>
          </div>

          <button
            type="button"
            data-testid="ibadah-variant-sheet-close"
            aria-label="Close variant selector"
            onClick={onClose}
            className="ibadah-sheet-close"
          >
            <X size={18} strokeWidth={1.5} aria-hidden="true" />
          </button>
        </div>

        <div
          className={
            guide.variantType === 'gender'
              ? 'ibadah-variant-grid ibadah-variant-grid-2'
              : 'ibadah-variant-grid ibadah-variant-grid-4'
          }
        >
          {options.map((opt) => (
            <button
              key={opt.key}
              type="button"
              data-testid={`ibadah-variant-option-${opt.key}`}
              onClick={() => onSelectVariant(opt.key)}
              className="ibadah-variant-card"
            >
              <div className="ibadah-variant-labels">
                <span className="ibadah-variant-en">{opt.labelEn}</span>
                <span dir="rtl" lang="ur" className="ibadah-variant-ur">
                  {opt.labelUr}
                </span>
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
