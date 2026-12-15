import React, { useEffect, useRef, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ENCORE } from '../constants/encoreTheme';
import { Z_INDEX } from '../theme/zIndex';
import { useLawaih } from '../context/LawaihContext';
import { LAWAIH_TOKENS } from '../theme/tokens';

interface RestoreBackupModalProps {
  visible: boolean;
  onClose: () => void;
  onRestored?: () => void;
}

type RestoreTab = 'upload' | 'paste';

export const RestoreBackupModal: React.FC<RestoreBackupModalProps> = ({
  visible,
  onClose,
  onRestored,
}) => {
  const { importBackupJson, showToast } = useLawaih();

  const [activeTab, setActiveTab] = useState<RestoreTab>(
    Platform.OS === 'web' ? 'upload' : 'paste'
  );
  const [pasteText, setPasteText] = useState('');
  const [selectedFileName, setSelectedFileName] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!visible) return;
    setErrorMsg(null);
    setSuccessMsg(null);
  }, [visible]);

  useEffect(() => {
    if (!visible || Platform.OS !== 'web') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [visible, onClose]);

  if (!visible) return null;

  const validateAndImport = async (raw: string) => {
    const trimmed = String(raw || '').trim();
    if (!trimmed) {
      setErrorMsg('Please select a JSON backup file or paste valid backup JSON.');
      setSuccessMsg(null);
      return;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      setErrorMsg('Invalid JSON format. Please check the backup contents and try again.');
      setSuccessMsg(null);
      return;
    }

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      setErrorMsg('Backup JSON must be an object exported from Taffarus.');
      setSuccessMsg(null);
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    try {
      await importBackupJson(trimmed);
      setSuccessMsg('Library backup restored.');
      setPasteText('');
      setSelectedFileName(null);
      showToast('Library backup restored');
      onRestored?.();
      onClose();
    } catch (e: any) {
      setErrorMsg(e?.message || 'Could not restore backup JSON.');
      setSuccessMsg(null);
    } finally {
      setSubmitting(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setSelectedFileName(file.name);
    setErrorMsg(null);
    try {
      const text = await file.text();
      await validateAndImport(text);
    } catch {
      setErrorMsg('Could not read the selected file.');
      setSuccessMsg(null);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable
        style={styles.backdrop}
        onPress={onClose}
        accessibilityLabel="Close restore backup dialog"
      >
        <Pressable
          style={styles.card}
          onPress={(e) => e.stopPropagation()}
        >
          <View style={styles.headerRow}>
            <Text style={styles.title}>Restore library backup</Text>
            <TouchableOpacity
              onPress={onClose}
              style={styles.closeBtn}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Close Restore library backup"
            >
              <Ionicons name="close" size={18} color={LAWAIH_TOKENS.textPrimary} />
            </TouchableOpacity>
          </View>

          <View style={styles.tabRow}>
            {Platform.OS === 'web' ? (
              <TouchableOpacity
                style={[styles.tabBtn, activeTab === 'upload' && styles.tabBtnActive]}
                onPress={() => {
                  setActiveTab('upload');
                  setErrorMsg(null);
                }}
                accessibilityRole="tab"
                accessibilityState={{ selected: activeTab === 'upload' }}
              >
                <Ionicons
                  name="cloud-upload-outline"
                  size={15}
                  color={activeTab === 'upload' ? ENCORE.textPrimary : ENCORE.textSecondary}
                />
                <Text style={[styles.tabText, activeTab === 'upload' && styles.tabTextActive]}>
                  Upload JSON file
                </Text>
              </TouchableOpacity>
            ) : null}

            <TouchableOpacity
              style={[styles.tabBtn, activeTab === 'paste' && styles.tabBtnActive]}
              onPress={() => {
                setActiveTab('paste');
                setErrorMsg(null);
              }}
              accessibilityRole="tab"
              accessibilityState={{ selected: activeTab === 'paste' }}
            >
              <Ionicons
                name="code-slash-outline"
                size={15}
                color={activeTab === 'paste' ? ENCORE.textPrimary : ENCORE.textSecondary}
              />
              <Text style={[styles.tabText, activeTab === 'paste' && styles.tabTextActive]}>
                Paste JSON
              </Text>
            </TouchableOpacity>
          </View>

          {activeTab === 'upload' && Platform.OS === 'web' ? (
            <View style={styles.uploadPanel}>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                style={{ display: 'none' }}
                onChange={handleFileChange}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={submitting}
                style={{
                  width: '100%',
                  padding: '24px 16px',
                  borderRadius: 12,
                  border: `1px dashed ${LAWAIH_TOKENS.borderStrong}`,
                  backgroundColor: LAWAIH_TOKENS.bgCanvas,
                  color: ENCORE.textPrimary,
                  opacity: submitting ? 0.5 : 1,
                  cursor: submitting ? 'not-allowed' : 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <Ionicons name="document-outline" size={26} color={LAWAIH_TOKENS.textSecondary} aria-hidden={true} />
                <span style={{ fontSize: 14, fontWeight: 600 }}>
                  {submitting
                    ? 'Restoring backup…'
                    : selectedFileName
                    ? `Selected: ${selectedFileName}`
                    : 'Choose .json backup file'}
                </span>
                <span style={{ fontSize: 12, color: ENCORE.textSecondary }}>
                  Exported from Taffarus Settings or Your Library
                </span>
              </button>
            </View>
          ) : (
            <View style={styles.pastePanel}>
              <TextInput
                style={styles.textArea}
                multiline
                placeholder="Paste exported Taffarus backup JSON…"
                placeholderTextColor={ENCORE.textSubdued}
                value={pasteText}
                onChangeText={(val) => {
                  setPasteText(val);
                  if (errorMsg) setErrorMsg(null);
                }}
                accessibilityLabel="Backup JSON input"
              />
              <TouchableOpacity
                style={[styles.primaryBtn, submitting && { opacity: 0.5 }]}
                disabled={submitting}
                onPress={() => validateAndImport(pasteText)}
              >
                <Text style={styles.primaryBtnText}>
                  {submitting ? 'Restoring…' : 'Restore backup'}
                </Text>
              </TouchableOpacity>
            </View>
          )}

          {errorMsg ? (
            <Text style={styles.errorText} accessibilityRole="alert">
              {errorMsg}
            </Text>
          ) : null}
          {successMsg ? <Text style={styles.successText}>{successMsg}</Text> : null}
        </Pressable>
      </Pressable>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: ENCORE.bgOverlay,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
    zIndex: Z_INDEX.MODAL_BACKDROP,
  },
  card: {
    width: '100%',
    maxWidth: 460,
    backgroundColor: ENCORE.bgFlyout,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: ENCORE.borderSubtle,
    padding: 20,
    zIndex: Z_INDEX.MODAL_CONTENT,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  title: {
    color: ENCORE.textPrimary,
    fontSize: 18,
    fontWeight: '600',
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 9999,
    backgroundColor: ENCORE.bgSurfaceHover,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 16,
  },
  tabBtn: {
    flex: 1,
    height: 36,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: ENCORE.borderSubtle,
    backgroundColor: LAWAIH_TOKENS.bgCanvas,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  tabBtnActive: {
    backgroundColor: ENCORE.bgSurfaceHover,
    borderColor: ENCORE.accentPrimary,
  },
  tabText: {
    color: ENCORE.textSecondary,
    fontSize: 13,
    fontWeight: '600',
  },
  tabTextActive: {
    color: ENCORE.textPrimary,
  },
  uploadPanel: {
    marginBottom: 4,
  },
  pastePanel: {
    marginBottom: 4,
  },
  textArea: {
    color: ENCORE.textPrimary,
    backgroundColor: LAWAIH_TOKENS.bgCanvas,
    borderWidth: 1,
    borderColor: ENCORE.borderSubtle,
    borderRadius: 8,
    padding: 12,
    minHeight: 112,
    textAlignVertical: 'top',
    fontSize: 13,
  },
  primaryBtn: {
    backgroundColor: ENCORE.accentPrimary,
    borderRadius: 9999,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 12,
  },
  primaryBtnText: {
    color: ENCORE.accentOnPrimary,
    fontWeight: '600',
    fontSize: 14,
  },
  errorText: {
    color: ENCORE.stateDanger,
    fontSize: 13,
    fontWeight: '600',
    marginTop: 12,
  },
  successText: {
    color: ENCORE.stateSuccess,
    fontSize: 13,
    fontWeight: '600',
    marginTop: 12,
  },
});
