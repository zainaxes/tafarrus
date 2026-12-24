import React, { useEffect } from 'react';
import { Platform } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ENCORE, Z_INDEX } from '../constants/encoreTheme';
import { LAWAIH_TOKENS } from '../theme/tokens';
import { FEATURE_FLAGS } from '../config/featureFlags';

interface LawaihPlusModalProps {
  visible: boolean;
  onClose: () => void;
  onShowToast?: (msg: string) => void;
}

const UPCOMING_FEATURES = [
  'Lossless master audio streaming',
  'Smart offline archive packs',
  'Direct support for verified scholars',
];

export const LawaihPlusModal: React.FC<LawaihPlusModalProps> = ({
  visible,
  onClose,
}) => {
  useEffect(() => {
    if (!visible || Platform.OS !== 'web') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [visible, onClose]);

  if (!FEATURE_FLAGS.enableTaffarusPlus || !visible || Platform.OS !== 'web') return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Taffarus Plus"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: Z_INDEX.MODAL_CONTENT,
        backgroundColor: ENCORE.bgOverlay,
        backdropFilter: 'blur(8px)',
        WebkitBackdropFilter: 'blur(8px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: 420,
          backgroundColor: LAWAIH_TOKENS.bgBase,
          borderRadius: 12,
          border: `1px solid ${ENCORE.borderSubtle}`,
          overflow: 'hidden',
          overscrollBehavior: 'contain',
          boxShadow: ENCORE.shadowLg,
        }}
      >
        <div
          style={{
            padding: '24px 24px 16px',
            backgroundColor: ENCORE.bgSurface,
            borderBottom: `1px solid ${ENCORE.borderSubtle}`,
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <div>
            <h2
              style={{
                margin: '0 0 4px',
                color: ENCORE.textPrimary,
                fontSize: 24,
                fontWeight: 700,
                letterSpacing: '-0.02em',
              }}
            >
              Taffarus Plus
            </h2>
            <p style={{ margin: 0, color: ENCORE.textSecondary, fontSize: 14, lineHeight: 1.45 }}>
              Coming soon, without ads.
            </p>
          </div>

          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            style={{
              width: 32,
              height: 32,
              borderRadius: '50%',
              border: 'none',
              backgroundColor: ENCORE.bgCharcoal,
              color: ENCORE.textSecondary,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            <Ionicons name="close" size={18} color="currentColor" />
          </button>
        </div>

        <div style={{ padding: '16px 24px 24px', display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div
            style={{
              backgroundColor: LAWAIH_TOKENS.bgEditorial,
              borderRadius: 8,
              padding: '4px 16px',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            {UPCOMING_FEATURES.map((label, idx) => (
              <div
                key={label}
                style={{
                  padding: '12px 0',
                  borderBottom:
                    idx < UPCOMING_FEATURES.length - 1
                      ? `1px solid ${ENCORE.borderSubtle}`
                      : 'none',
                  color: ENCORE.textPrimary,
                  fontSize: 14,
                  fontWeight: 500,
                }}
              >
                {label}
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={onClose}
            style={{
              width: '100%',
              height: 40,
              borderRadius: 9999,
              border: 'none',
              backgroundColor: ENCORE.accentPrimary,
              color: ENCORE.accentOnPrimary,
              fontSize: 14,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
};
