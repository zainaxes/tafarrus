import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { getApiOrigin } from '../platform/detect';
import {
  DEFAULT_SUPPORT_TIER,
  resolveSupportCheckoutUrl,
  SupportCheckoutMode,
  SupportPricingTier,
} from '../features/support/supportConfig';
import {
  canShowSupportModal,
  fetchSupportPricingTier,
  markSupportModalShown,
  markUserAsSupporter,
  recordSupportVisitDay,
  SUPPORT_CONTENT_COMPLETED_EVENT,
  SUPPORT_NATURAL_PAUSE_MS,
  SUPPORT_SCROLL_THRESHOLD,
} from '../features/support/supportModalState';
import '../features/support/supportModal.css';

export interface SupportModalProps {
  open: boolean;
  tier: SupportPricingTier;
  onClose: () => void;
  onAlreadySupports: () => void;
  onCheckout?: (mode: SupportCheckoutMode, amount: string, tier: SupportPricingTier) => void;
}

/**
 * Calm, strictly monochrome supporter modal rendered with a native <dialog>.
 * Uses exact dull black / dull white tokens with built-in Escape, focus trap, and light dismiss.
 */
export const SupportModal: React.FC<SupportModalProps> = ({
  open,
  tier,
  onClose,
  onAlreadySupports,
  onCheckout,
}) => {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [selectedMode, setSelectedMode] = useState<SupportCheckoutMode>('monthly');
  const [selectedMonthly, setSelectedMonthly] = useState<string>(tier.monthlyPrice);
  const [selectedOnetime, setSelectedOnetime] = useState<string>(tier.onetimePrice);

  useEffect(() => {
    setSelectedMonthly(tier.monthlyPrice);
    setSelectedOnetime(tier.onetimePrice);
  }, [tier.monthlyPrice, tier.onetimePrice]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || Platform.OS !== 'web') return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Fallback for browsers without <dialog closedby="any"> light-dismiss support.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || Platform.OS !== 'web' || typeof HTMLDialogElement === 'undefined') return;
    if ('closedBy' in HTMLDialogElement.prototype) return;

    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    let pressedOutside = false;
    const onDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) dialog.close();
      pressedOutside = false;
    };
    dialog.addEventListener('pointerdown', onDown);
    dialog.addEventListener('pointerup', onUp);
    return () => {
      dialog.removeEventListener('pointerdown', onDown);
      dialog.removeEventListener('pointerup', onUp);
    };
  }, []);

  if (Platform.OS !== 'web') return null;

  const monthlyHref = resolveSupportCheckoutUrl('monthly', tier);
  const onetimeHref = resolveSupportCheckoutUrl('onetime', tier);
  const isExternalMonthly = monthlyHref.startsWith('http');
  const isExternalOnetime = onetimeHref.startsWith('http');
  const amountOptions = selectedMode === 'monthly' ? tier.monthlyOptions : tier.onetimeOptions;
  const activeAmount = selectedMode === 'monthly' ? selectedMonthly : selectedOnetime;

  const handleCheckoutClick = (
    e: React.MouseEvent<HTMLAnchorElement>,
    mode: SupportCheckoutMode,
    amount: string
  ) => {
    if (onCheckout) {
      e.preventDefault();
      onCheckout(mode, amount, tier);
    }
    onClose();
  };

  return (
    <dialog
      ref={dialogRef}
      className="tsup-dialog"
      aria-labelledby="taffarus-support-title"
      onClose={() => {
        if (dialogRef.current) dialogRef.current.returnValue = '';
        onClose();
      }}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="tsup-header">
        <h1 id="taffarus-support-title" className="tsup-title">
          A quiet corner of the internet, kept alive by humans.
        </h1>
        <button
          type="button"
          className="tsup-close"
          aria-label="Close"
          onClick={() => dialogRef.current?.close()}
        >
          <span aria-hidden="true">&times;</span>
        </button>
      </div>

      <p className="tsup-body">
        You’ve spent some time on Taffarus lately, and we’re genuinely grateful you’re here.
        In a web flooded with AI-generated noise, clickbait, and corporate algorithms, we’re
        building something slower, real, and human-made. We don&apos;t run invasive ads or sell
        your data—we rely entirely on readers and viewers like you. If Taffarus has added a
        little value to your week, helping keep the lights on means the world to us.
      </p>

      <div className="tsup-options-row">
        <div className="tsup-mode-switch" role="group" aria-label="Support frequency">
          <button
            type="button"
            className="tsup-mode-btn"
            aria-pressed={selectedMode === 'monthly'}
            onClick={() => setSelectedMode('monthly')}
          >
            Monthly
          </button>
          <button
            type="button"
            className="tsup-mode-btn"
            aria-pressed={selectedMode === 'onetime'}
            onClick={() => setSelectedMode('onetime')}
          >
            One-Time
          </button>
        </div>

        {amountOptions.length > 1 ? (
          <div className="tsup-amount-group" role="group" aria-label="Suggested amount">
            {amountOptions.map((opt) => (
              <button
                key={opt}
                type="button"
                className="tsup-amount-chip"
                aria-pressed={activeAmount === opt}
                onClick={() => {
                  if (selectedMode === 'monthly') setSelectedMonthly(opt);
                  else setSelectedOnetime(opt);
                }}
              >
                {opt}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      <div className="tsup-actions">
        <a
          className="tsup-cta tsup-cta--primary"
          href={monthlyHref}
          target={isExternalMonthly ? '_blank' : undefined}
          rel={isExternalMonthly ? 'noopener noreferrer' : undefined}
          onClick={(e) => handleCheckoutClick(e, 'monthly', selectedMonthly)}
        >
          Support Monthly ({selectedMonthly})
        </a>
        <a
          className="tsup-cta tsup-cta--secondary"
          href={onetimeHref}
          target={isExternalOnetime ? '_blank' : undefined}
          rel={isExternalOnetime ? 'noopener noreferrer' : undefined}
          onClick={(e) => handleCheckoutClick(e, 'onetime', selectedOnetime)}
        >
          Buy Us a Coffee ({selectedOnetime})
        </a>
      </div>

      <div className="tsup-dismiss-row">
        <button
          type="button"
          className="tsup-text-btn"
          onClick={() => dialogRef.current?.close()}
        >
          Maybe next week
        </button>
        <button
          type="button"
          className="tsup-text-btn"
          onClick={() => {
            onAlreadySupports();
            dialogRef.current?.close();
          }}
        >
          I already support Taffarus
        </button>
      </div>

      <p className="tsup-footer-note">100% independent. Zero AI slop. Cancel anytime.</p>
    </dialog>
  );
};

interface SupportModalHostProps {
  hasActiveMembership?: boolean;
}

/**
 * Non-intrusive controller mounted once in AppShell on web:
 * - Tracks visit calendar days & listens for completed content interactions.
 * - Triggers only after the engagement gate, outside the 7-day cooldown,
 *   and after a 5-second natural pause (or 80% scroll depth / next load).
 */
export const SupportModalHost: React.FC<SupportModalHostProps> = ({
  hasActiveMembership = false,
}) => {
  const [open, setOpen] = useState(false);
  const [tier, setTier] = useState<SupportPricingTier>(DEFAULT_SUPPORT_TIER);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const triggeredRef = useRef(false);

  const clearScheduled = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const scheduleTrigger = useCallback(
    (delayMs = SUPPORT_NATURAL_PAUSE_MS) => {
      if (triggeredRef.current || timerRef.current) return;
      if (!canShowSupportModal({ hasActiveMembership })) return;

      timerRef.current = setTimeout(async () => {
        timerRef.current = null;
        if (triggeredRef.current) return;
        if (!canShowSupportModal({ hasActiveMembership })) return;
        // Never interrupt another open modal or dialog.
        if (document.querySelector('dialog[open], [role="dialog"]')) return;

        const fetchedTier = await fetchSupportPricingTier(getApiOrigin());
        if (!canShowSupportModal({ hasActiveMembership })) return;
        if (document.querySelector('dialog[open], [role="dialog"]')) return;

        triggeredRef.current = true;
        markSupportModalShown();
        setTier(fetchedTier);
        setOpen(true);
      }, delayMs);
    },
    [hasActiveMembership]
  );

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    recordSupportVisitDay();

    if (canShowSupportModal({ hasActiveMembership })) {
      scheduleTrigger(SUPPORT_NATURAL_PAUSE_MS);
    }

    const onContentCompleted = () => {
      scheduleTrigger(SUPPORT_NATURAL_PAUSE_MS);
    };

    const onScroll = () => {
      if (triggeredRef.current || !canShowSupportModal({ hasActiveMembership })) return;
      const doc = document.documentElement;
      const scrollable = Math.max(
        doc.scrollHeight - window.innerHeight,
        document.body ? document.body.scrollHeight - window.innerHeight : 0
      );
      if (scrollable <= 0) return;
      const progress = (window.scrollY || doc.scrollTop || 0) / scrollable;
      if (progress >= SUPPORT_SCROLL_THRESHOLD) {
        scheduleTrigger(SUPPORT_NATURAL_PAUSE_MS);
      }
    };

    window.addEventListener(SUPPORT_CONTENT_COMPLETED_EVENT, onContentCompleted);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      clearScheduled();
      window.removeEventListener(SUPPORT_CONTENT_COMPLETED_EVENT, onContentCompleted);
      window.removeEventListener('scroll', onScroll);
    };
  }, [clearScheduled, hasActiveMembership, scheduleTrigger]);

  if (Platform.OS !== 'web') return null;

  return (
    <SupportModal
      open={open}
      tier={tier}
      onClose={() => {
        markSupportModalShown();
        setOpen(false);
      }}
      onAlreadySupports={() => {
        markUserAsSupporter();
        setOpen(false);
      }}
    />
  );
};
