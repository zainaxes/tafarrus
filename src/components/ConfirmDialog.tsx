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

const SURFACE = '#141416';
const SURFACE_ELEVATED = '#1C1D20';
const BORDER = '#242528';
const ACCENT = '#348888';
const DESTRUCTIVE = '#C93B3B';
const TEXT_PRIMARY = '#E5E5E7';
const TEXT_MUTED = '#8E9696';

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
          backgroundColor: 'rgba(10, 11, 12, 0.78)',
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
            border: `1px solid ${BORDER}`,
            borderRadius: 12,
            padding: 20,
            boxShadow: '0 24px 64px rgba(0, 0, 0, 0.65)',
            display: 'flex',
            flexDirection: 'column',
            gap: 14,
            boxSizing: 'border-box',
          }}
        >
          <h2
            id={titleId}
            style={{
              margin: 0,
              color: TEXT_PRIMARY,
              fontSize: 17,
              fontWeight: 700,
              lineHeight: 1.35,
            }}
          >
            {title}
          </h2>

          {description ? (
            <p
              id={descId}
              style={{
                margin: 0,
                color: TEXT_MUTED,
                fontSize: 13.5,
                lineHeight: 1.55,
              }}
            >
              {description}
            </p>
          ) : null}

          {inputLabel ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <label
                htmlFor={inputId}
                style={{
                  color: TEXT_PRIMARY,
                  fontSize: 12.5,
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
              gap: 10,
              marginTop: 6,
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
                fontSize: 13.5,
                fontWeight: 600,
                cursor: busy ? 'not-allowed' : 'pointer',
                opacity: busy ? 0.6 : 1,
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
                border: 'none',
                backgroundColor: destructive ? DESTRUCTIVE : ACCENT,
                color: '#FFFFFF',
                fontSize: 13.5,
                fontWeight: 600,
                cursor: canSubmit ? 'pointer' : 'not-allowed',
                opacity: canSubmit ? 1 : 0.55,
              }}
            >
              {busy ? 'Working...' : confirmLabel}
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
              <Text style={styles.confirmText}>{busy ? 'Working...' : confirmLabel}</Text>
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
    backgroundColor: 'rgba(10, 11, 12, 0.78)',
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
    fontSize: 17,
    fontWeight: '700',
  },
  description: {
    color: TEXT_MUTED,
    fontSize: 13.5,
    lineHeight: 20,
  },
  inputWrap: {
    gap: 6,
  },
  inputLabel: {
    color: TEXT_PRIMARY,
    fontSize: 12.5,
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
    gap: 10,
    marginTop: 6,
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
    fontSize: 13.5,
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
    backgroundColor: DESTRUCTIVE,
  },
  disabledBtn: {
    opacity: 0.55,
  },
  confirmText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '600',
  },
});

export default ConfirmDialog;
