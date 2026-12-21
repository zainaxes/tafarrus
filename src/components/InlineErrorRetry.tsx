import React from 'react';
import { Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import type { FetchErrorCode } from '../types/fetchResult';
import { LAWAIH_TOKENS } from '../theme/tokens';

export type InlineStateVariant = 'error' | 'permission' | 'filtered-empty' | 'empty';

export interface InlineErrorRetryProps {
  variant?: InlineStateVariant;
  code?: FetchErrorCode;
  title?: string;
  message?: string;
  retryLabel?: string;
  onRetry?: () => void;
  clearFiltersLabel?: string;
  onClearFilters?: () => void;
  signInLabel?: string;
  onSignIn?: () => void;
  compact?: boolean;
  testID?: string;
}

const SURFACE = LAWAIH_TOKENS.bgSurface;
const SURFACE_ELEVATED = LAWAIH_TOKENS.bgElevated;
const BORDER = LAWAIH_TOKENS.borderSubtle;
const ACCENT = LAWAIH_TOKENS.accentPrimary;
const ACCENT_SURFACE = LAWAIH_TOKENS.bgCharcoal;
const TEXT_PRIMARY = LAWAIH_TOKENS.textPrimary;
const TEXT_MUTED = LAWAIH_TOKENS.textSecondary;

function defaultTitle(variant: InlineStateVariant, code?: FetchErrorCode): string {
  if (variant === 'permission' || code === 'UNAUTHORIZED') {
    return 'Sign in required';
  }
  if (variant === 'filtered-empty') {
    return 'No matching items';
  }
  if (variant === 'empty') {
    return 'Nothing here yet';
  }
  if (code === 'TIMEOUT') {
    return 'Request timed out';
  }
  if (code === 'SERVER') {
    return 'Service temporarily unavailable';
  }
  return 'Could not load content';
}

function defaultMessage(variant: InlineStateVariant, code?: FetchErrorCode): string {
  if (variant === 'permission' || code === 'UNAUTHORIZED') {
    return 'Sign in to your account to view and manage your saved items.';
  }
  if (variant === 'filtered-empty') {
    return 'No items matched your current search or filters.';
  }
  if (variant === 'empty') {
    return 'Items you add will appear here.';
  }
  if (code === 'TIMEOUT') {
    return 'The connection took too long to respond. Try again when ready.';
  }
  if (code === 'SERVER') {
    return 'We could not complete this request right now. Please try again.';
  }
  return 'Check your internet connection and retry.';
}

function StateGlyph({ variant }: { variant: InlineStateVariant }) {
  if (variant === 'permission') {
    return (
      <svg
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke={LAWAIH_TOKENS.textPrimary}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
        <path d="M7 11V7a5 5 0 0 1 10 0v4" />
      </svg>
    );
  }
  if (variant === 'filtered-empty') {
    return (
      <svg
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke={LAWAIH_TOKENS.textSecondary}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
      </svg>
    );
  }
  if (variant === 'empty') {
    return (
      <svg
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke={LAWAIH_TOKENS.textSecondary}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="9" />
        <line x1="9" y1="12" x2="15" y2="12" />
      </svg>
    );
  }
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke={LAWAIH_TOKENS.stateDanger}
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="10" />
      <line x1="12" y1="8" x2="12" y2="12" />
      <line x1="12" y1="16" x2="12.01" y2="16" />
    </svg>
  );
}

export const InlineErrorRetry: React.FC<InlineErrorRetryProps> = ({
  variant: variantProp,
  code,
  title,
  message,
  retryLabel = 'Retry',
  onRetry,
  clearFiltersLabel = 'Clear filters',
  onClearFilters,
  signInLabel = 'Sign in',
  onSignIn,
  compact = false,
  testID = 'inline-error-retry',
}) => {
  const variant: InlineStateVariant =
    variantProp || (code === 'UNAUTHORIZED' ? 'permission' : 'error');
  const resolvedTitle = title || defaultTitle(variant, code);
  const resolvedMessage = message || defaultMessage(variant, code);
  const isAlert = variant === 'error';

  const primaryAction =
    variant === 'permission' && onSignIn
      ? { label: signInLabel, onPress: onSignIn }
      : variant === 'filtered-empty' && onClearFilters
      ? { label: clearFiltersLabel, onPress: onClearFilters }
      : onRetry
      ? { label: retryLabel, onPress: onRetry }
      : null;

  if (Platform.OS === 'web') {
    return (
      <div
        role={isAlert ? 'alert' : 'status'}
        aria-live={isAlert ? 'assertive' : 'polite'}
        data-testid={testID}
        data-variant={variant}
        style={{
          backgroundColor:
            variant === 'error' ? LAWAIH_TOKENS.stateDangerSurface : SURFACE,
          border:
            variant === 'error'
              ? `1.5px solid ${LAWAIH_TOKENS.stateDanger}`
              : variant === 'filtered-empty'
              ? `1.5px dashed ${LAWAIH_TOKENS.borderStrong}`
              : `1px solid ${BORDER}`,
          borderInlineStart:
            variant === 'error'
              ? `4px solid ${LAWAIH_TOKENS.stateDanger}`
              : variant === 'permission'
              ? `4px double ${LAWAIH_TOKENS.textPrimary}`
              : undefined,
          borderRadius: 12,
          padding: compact ? '12px 16px' : '24px 20px',
          display: 'flex',
          flexDirection: compact ? 'row' : 'column',
          alignItems: 'center',
          justifyContent: compact ? 'space-between' : 'center',
          textAlign: compact ? 'left' : 'center',
          gap: 12,
          width: '100%',
          maxWidth: '100%',
          boxSizing: 'border-box',
        }}
      >
        <div
          style={{
            display: 'flex',
            flexDirection: compact ? 'row' : 'column',
            alignItems: 'center',
            gap: 12,
            minWidth: 0,
            flex: compact ? 1 : undefined,
          }}
        >
          <div
            aria-hidden="true"
            style={{
              width: 40,
              height: 40,
              borderRadius: 8,
              backgroundColor:
                variant === 'error'
                  ? LAWAIH_TOKENS.stateDangerSurface
                  : variant === 'permission'
                  ? ACCENT_SURFACE
                  : SURFACE_ELEVATED,
              border: `1px solid ${BORDER}`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <StateGlyph variant={variant} />
          </div>
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                color: TEXT_PRIMARY,
                fontSize: compact ? 14 : 16,
                fontWeight: 600,
                lineHeight: 1.4,
              }}
            >
              {resolvedTitle}
            </div>
            <div
              style={{
                color: TEXT_MUTED,
                fontSize: 13,
                lineHeight: 1.5,
                marginTop: 4,
                maxWidth: 460,
              }}
            >
              {resolvedMessage}
            </div>
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            flexWrap: 'wrap',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          {primaryAction ? (
            <button
              type="button"
              onClick={primaryAction.onPress}
              style={{
                backgroundColor: ACCENT,
                color: LAWAIH_TOKENS.accentOnPrimary,
                border: 'none',
                borderRadius: 8,
                padding: '8px 16px',
                minHeight: 38,
                fontSize: 14,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              {primaryAction.label}
            </button>
          ) : null}
          {variant === 'error' && onClearFilters ? (
            <button
              type="button"
              onClick={onClearFilters}
              style={{
                backgroundColor: SURFACE_ELEVATED,
                color: TEXT_PRIMARY,
                border: `1px solid ${BORDER}`,
                borderRadius: 8,
                padding: '8px 16px',
                minHeight: 38,
                fontSize: 13,
                fontWeight: 500,
                cursor: 'pointer',
              }}
            >
              {clearFiltersLabel}
            </button>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <View
      accessible
      accessibilityRole={isAlert ? 'alert' : 'summary'}
      testID={testID}
      style={[styles.nativeCard, compact && styles.nativeCardCompact]}
    >
      <View style={styles.nativeBody}>
        <Text style={styles.nativeTitle}>{resolvedTitle}</Text>
        <Text style={styles.nativeMessage}>{resolvedMessage}</Text>
      </View>
      {primaryAction ? (
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={primaryAction.label}
          onPress={primaryAction.onPress}
          style={styles.nativeButton}
        >
          <Text style={styles.nativeButtonText}>{primaryAction.label}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  nativeCard: {
    backgroundColor: SURFACE,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 12,
    paddingVertical: 24,
    paddingHorizontal: 16,
    alignItems: 'center',
    gap: 12,
    width: '100%',
  },
  nativeCardCompact: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: 16,
  },
  nativeBody: {
    alignItems: 'center',
    gap: 4,
    flexShrink: 1,
  },
  nativeTitle: {
    color: TEXT_PRIMARY,
    fontSize: 16,
    fontWeight: '600',
    textAlign: 'center',
  },
  nativeMessage: {
    color: TEXT_MUTED,
    fontSize: 13,
    lineHeight: 18,
    textAlign: 'center',
  },
  nativeButton: {
    backgroundColor: ACCENT,
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 16,
    minHeight: 38,
    justifyContent: 'center',
    alignItems: 'center',
  },
  nativeButtonText: {
    color: LAWAIH_TOKENS.accentOnPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
});

export default InlineErrorRetry;
