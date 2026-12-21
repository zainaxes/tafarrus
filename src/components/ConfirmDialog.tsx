import React, { useEffect, useId, useRef, useState } from 'react';
import {
  Modal,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { LAWAIH_TOKENS } from '../theme/tokens';

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description?: string;
  confirmLabel: string;
  cancelLabel?: string;
  destructive?: boolean;
  busy?: boolean;
  /** Optional input mode (replaces blocking window.prompt calls cleanly). */
  inputLabel?: string;
  inputPlaceholder?: string;
  inputDefaultValue?: string;
  inputRequired?: boolean;
  onConfirm: (inputValue?: string) => void;
  onCancel: () => void;
  testID?: string;
}

const SURFACE = LAWAIH_TOKENS.bgBase;
const SURFACE_ELEVATED = LAWAIH_TOKENS.bgSurface;
const BORDER = LAWAIH_TOKENS.borderSubtle;
const ACCENT = LAWAIH_TOKENS.accentPrimary;
const DESTRUCTIVE = LAWAIH_TOKENS.stateDanger;
const TEXT_PRIMARY = LAWAIH_TOKENS.textPrimary;
const TEXT_MUTED = LAWAIH_TOKENS.textSecondary;

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel = 'Cancel',
  destructive = false,
  busy = false,
  inputLabel,
  inputPlaceholder,
  inputDefaultValue = '',
  inputRequired = false,
  onConfirm,
  onCancel,
  testID = 'confirm-dialog',
}) => {
  const titleId = useId();
  const descId = useId();
  const inputId = useId();
  const [inputValue, setInputValue] = useState(inputDefaultValue);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const confirmBtnRef = useRef<HTMLButtonElement | null>(null);
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (open) {
      setInputValue(inputDefaultValue);
    }
  }, [open, inputDefaultValue]);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined' || !open) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;

    const focusTimer = window.setTimeout(() => {
      if (inputLabel && inputRef.current) {
        inputRef.current.focus();
        inputRef.current.select();
      } else if (destructive && cancelBtnRef.current) {
        cancelBtnRef.current.focus();
      } else if (confirmBtnRef.current) {
        confirmBtnRef.current.focus();
      }
    }, 0);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (!busy) onCancel();
        return;
      }
      if (e.key === 'Tab' && dialogRef.current) {
        const focusables = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener('keydown', handleKeyDown);
      if (previousFocusRef.current && typeof previousFocusRef.current.focus === 'function') {
        previousFocusRef.current.focus();
      }
    };
  }, [open, busy, destructive, inputLabel, onCancel]);

  if (!open) return null;

  const canSubmit = !busy && (!inputRequired || inputValue.trim().length > 0);

  const handleConfirm = () => {
    if (!canSubmit) return;
    onConfirm(inputLabel ? inputValue.trim() : undefined);
  };

  if (Platform.OS === 'web') {
    return (
      <div
        role="presentation"
        onClick={(e) => {
          if (e.target === e.currentTarget && !busy) onCancel();
        }}
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 9500,
          backgroundColor: LAWAIH_TOKENS.bgOverlay,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 16,
          boxSizing: 'border-box',
        }}
      >
        <div
          ref={dialogRef}
          role="alertdialog"
          aria-modal="true"
          aria-labelledby={titleId}
          aria-describedby={description ? descId : undefined}
          data-testid={testID}
          style={{
            width: '100%',
            maxWidth: 440,
            backgroundColor: SURFACE,
            border: destructive ? `2px solid ${DESTRUCTIVE}` : `1px solid ${BORDER}`,
            borderInlineStart: destructive ? `5px solid ${DESTRUCTIVE}` : `1px solid ${BORDER}`,
            borderRadius: 12,
            padding: 20,
            boxShadow: LAWAIH_TOKENS.shadowLg,
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
            boxSizing: 'border-box',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {destructive ? (
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke={DESTRUCTIVE}
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
                style={{ flexShrink: 0 }}
              >
                <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
                <line x1="12" y1="9" x2="12" y2="13" />
                <line x1="12" y1="17" x2="12.01" y2="17" />
              </svg>
            ) : null}
            <h2
              id={titleId}
              style={{
                margin: 0,
                color: TEXT_PRIMARY,
                fontSize: 18,
                fontWeight: 700,
                lineHeight: 1.35,
              }}
            >
              {title}
            </h2>
          </div>

          {description ? (
            <p
              id={descId}
              style={{
                margin: 0,
                color: TEXT_MUTED,
                fontSize: 14,
                lineHeight: 1.55,
              }}
            >
              {description}
            </p>
          ) : null}

          {inputLabel ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <label
                htmlFor={inputId}
                style={{
                  color: TEXT_PRIMARY,
                  fontSize: 13,
                  fontWeight: 600,
                }}
              >
                {inputLabel}
              </label>
              <input
                ref={inputRef}
                id={inputId}
                type="text"
                value={inputValue}
                placeholder={inputPlaceholder}
                onChange={(e) => setInputValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleConfirm();
                  }
                }}
                style={{
                  width: '100%',
                  boxSizing: 'border-box',
                  height: 40,
                  padding: '0 12px',
                  borderRadius: 8,
                  border: `1px solid ${BORDER}`,
                  backgroundColor: SURFACE_ELEVATED,
                  color: TEXT_PRIMARY,
                  fontSize: 14,
                }}
              />
            </div>
          ) : null}

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'flex-end',
              gap: 8,
              marginTop: 8,
            }}
          >
            <button
              ref={cancelBtnRef}
              type="button"
              disabled={busy}
              onClick={onCancel}
              style={{
                height: 38,
                padding: '0 16px',
                borderRadius: 8,
                border: `1px solid ${BORDER}`,
                backgroundColor: SURFACE_ELEVATED,
                color: TEXT_PRIMARY,
                fontSize: 14,
                fontWeight: 600,
                cursor: busy ? 'not-allowed' : 'pointer',
                opacity: busy ? 0.5 : 1,
              }}
            >
              {cancelLabel}
            </button>
            <button
              ref={confirmBtnRef}
              type="button"
              disabled={!canSubmit}
              onClick={handleConfirm}
              style={{
                height: 38,
                padding: '0 16px',
                borderRadius: 8,
                border: destructive ? `2px solid ${DESTRUCTIVE}` : '2px solid transparent',
                backgroundColor: destructive ? LAWAIH_TOKENS.stateDangerSurface : ACCENT,
                color: destructive ? DESTRUCTIVE : LAWAIH_TOKENS.accentOnPrimary,
                fontSize: 14,
                fontWeight: 700,
                textDecoration: destructive ? 'underline' : 'none',
                textUnderlineOffset: 3,
                cursor: canSubmit ? 'pointer' : 'not-allowed',
                opacity: canSubmit ? 1 : 0.5,
              }}
            >
              {busy ? 'Working…' : confirmLabel}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <Modal
      visible={open}
      transparent
      animationType="fade"
      onRequestClose={() => {
        if (!busy) onCancel();
      }}
    >
      <View style={styles.backdrop}>
        <View
          accessible
          accessibilityRole="alert"
          accessibilityViewIsModal
          testID={testID}
          style={styles.card}
        >
          <Text style={styles.title}>{title}</Text>
          {description ? <Text style={styles.description}>{description}</Text> : null}
          {inputLabel ? (
            <View style={styles.inputWrap}>
              <Text style={styles.inputLabel}>{inputLabel}</Text>
              <TextInput
                value={inputValue}
                onChangeText={setInputValue}
                placeholder={inputPlaceholder}
                placeholderTextColor={TEXT_MUTED}
                style={styles.input}
                returnKeyType="done"
                onSubmitEditing={handleConfirm}
              />
            </View>
          ) : null}
          <View style={styles.actions}>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={cancelLabel}
              disabled={busy}
              onPress={onCancel}
              style={styles.cancelBtn}
            >
              <Text style={styles.cancelText}>{cancelLabel}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={confirmLabel}
              disabled={!canSubmit}
              onPress={handleConfirm}
              style={[
                styles.confirmBtn,
                destructive && styles.confirmDestructive,
                !canSubmit && styles.disabledBtn,
              ]}
            >
              <Text style={[styles.confirmText, destructive && styles.confirmDestructiveText]}>
                {busy ? 'Working…' : confirmLabel}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: LAWAIH_TOKENS.bgOverlay,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  card: {
    width: '100%',
    maxWidth: 440,
    backgroundColor: SURFACE,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 12,
    padding: 20,
    gap: 12,
  },
  title: {
    color: TEXT_PRIMARY,
    fontSize: 18,
    fontWeight: '600',
  },
  description: {
    color: TEXT_MUTED,
    fontSize: 14,
    lineHeight: 20,
  },
  inputWrap: {
    gap: 8,
  },
  inputLabel: {
    color: TEXT_PRIMARY,
    fontSize: 13,
    fontWeight: '600',
  },
  input: {
    height: 40,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: BORDER,
    backgroundColor: SURFACE_ELEVATED,
    color: TEXT_PRIMARY,
    fontSize: 14,
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
    marginTop: 8,
  },
  cancelBtn: {
    height: 38,
    paddingHorizontal: 16,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: BORDER,
    backgroundColor: SURFACE_ELEVATED,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cancelText: {
    color: TEXT_PRIMARY,
    fontSize: 14,
    fontWeight: '600',
  },
  confirmBtn: {
    height: 38,
    paddingHorizontal: 16,
    borderRadius: 8,
    backgroundColor: ACCENT,
    justifyContent: 'center',
    alignItems: 'center',
  },
  confirmDestructive: {
    backgroundColor: LAWAIH_TOKENS.stateDangerSurface,
    borderWidth: 2,
    borderLeftWidth: 4,
    borderColor: DESTRUCTIVE,
  },
  disabledBtn: {
    opacity: 0.5,
  },
  confirmText: {
    color: LAWAIH_TOKENS.accentOnPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  confirmDestructiveText: {
    color: DESTRUCTIVE,
  },
});

export default ConfirmDialog;
