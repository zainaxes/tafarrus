/**
 * Taffarus Tadabbur — Context-Aware Time Strip (`TimeContextStrip`)
 *
 * Horizontal, zero-wrap quick-action strip surfacing the active Salah-time
 * Azkar pack first (`Subah Azkar`, `Shaam Azkar`, or `Sone Ki Duain` with
 * live completion fraction), followed by pinned 1-tap chips:
 * `Manzil`, `Al-Wazifah al-Karimah`, `6 Kalimas`, and `Saved`.
 */

import React from 'react';
import type { TimeSlotContext } from '../../types/ibadah.types';
import {
  getPrimaryTimeSlotDescriptor,
  type SequencePackKey,
} from '../../utils/timeSlotResolver';
import type { SequenceCompletionSummary } from '../../state/useIbadahStore';

export interface TimeContextStripProps {
  activeTimeSlot: TimeSlotContext;
  primaryProgress: SequenceCompletionSummary;
  savedCount: number;
  onOpenSequence: (packKey: SequencePackKey) => void;
  onOpenSaved: () => void;
}

export const TimeContextStrip: React.FC<TimeContextStripProps> = ({
  activeTimeSlot,
  primaryProgress,
  savedCount,
  onOpenSequence,
  onOpenSaved,
}) => {
  const primary = getPrimaryTimeSlotDescriptor(activeTimeSlot);

  return (
    <nav
      aria-label="Quick Azkar Packs"
      data-testid="ibadah-time-context-strip"
      data-active-slot={activeTimeSlot}
      className="ibadah-time-strip"
    >
      <button
        type="button"
        data-testid="ibadah-chip-primary"
        data-sequence-key={primary.sequenceKey}
        onClick={() => onOpenSequence(primary.sequenceKey)}
        className="ibadah-chip ibadah-chip-primary"
      >
        <span>{primary.label.en}</span>
        <span
          data-testid="ibadah-chip-primary-progress"
          className="ibadah-chip-metric"
          style={{ fontVariantNumeric: 'tabular-nums' }}
        >
          {primaryProgress.completed}/{primaryProgress.total}
        </span>
      </button>

      <button
        type="button"
        data-testid="ibadah-chip-manzil"
        onClick={() => onOpenSequence('manzil')}
        className="ibadah-chip"
      >
        <span>Manzil</span>
      </button>

      <button
        type="button"
        data-testid="ibadah-chip-wazifah"
        onClick={() => onOpenSequence('wazifah_karimah')}
        className="ibadah-chip"
      >
        <span>Al-Wazifah al-Karimah</span>
      </button>

      <button
        type="button"
        data-testid="ibadah-chip-kalimas"
        onClick={() => onOpenSequence('six_kalimas')}
        className="ibadah-chip"
      >
        <span>6 Kalimas</span>
      </button>

      <button
        type="button"
        data-testid="ibadah-chip-saved"
        onClick={onOpenSaved}
        className="ibadah-chip"
      >
        <span>Saved</span>
        {savedCount > 0 ? (
          <span
            data-testid="ibadah-chip-saved-count"
            className="ibadah-chip-metric"
            style={{ fontVariantNumeric: 'tabular-nums' }}
          >
            {savedCount}
          </span>
        ) : null}
      </button>
    </nav>
  );
};

export default TimeContextStrip;
