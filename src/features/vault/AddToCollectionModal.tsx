/**
 * Taffarus Universal Vault — Add / Remove Entity Across Mixed Collections
 */

import React, { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { Check, FolderPlus, X } from 'lucide-react';
import { useVaultLibrary } from './useVault';
import type { VaultEntityType } from './types';
import './universalVault.css';

interface AddToCollectionModalProps {
  visible: boolean;
  entityType: VaultEntityType;
  entityId: string;
  title: string;
  onClose: () => void;
  onToast?: (msg: string) => void;
}

export const AddToCollectionModal: React.FC<AddToCollectionModalProps> = ({
  visible,
  entityType,
  entityId,
  title,
  onClose,
  onToast,
}) => {
  const {
    collections,
    addItemToCollection,
    removeItemFromCollection,
    createCollection,
    getCollectionsForEntity,
  } = useVaultLibrary();

  const [newName, setNewName] = useState('');

  useEffect(() => {
    if (!visible) return;
    setNewName('');
  }, [visible]);

  useEffect(() => {
    if (!visible || Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [visible, onClose]);

  if (!visible || Platform.OS !== 'web') return null;

  const memberOf = new Set(getCollectionsForEntity(entityType, entityId));

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newName.trim();
    if (!clean) return;
    const col = createCollection(clean);
    addItemToCollection(col.id, entityType, entityId);
    setNewName('');
    onToast?.(`Added to "${col.name}"`);
  };

  return (
    <div
      className="tvault-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Add to collection"
      onClick={onClose}
    >
      <div className="tvault-modal-card" style={{ maxWidth: 400 }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <div style={{ minWidth: 0 }}>
            <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>Add to collection</h2>
            <p
              dir="auto"
              style={{
                margin: '2px 0 0',
                fontSize: 12,
                color: 'var(--tv-ink-muted)',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {title}
            </p>
          </div>
          <button type="button" className="tvault-icon-btn" aria-label="Close" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleCreate} style={{ display: 'flex', gap: 8 }}>
          <input
            type="text"
            className="tvault-search-input"
            value={newName}
            maxLength={60}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="New collection name…"
            style={{
              height: 34,
              padding: '0 10px',
              borderRadius: 8,
              border: '1px solid var(--tv-border)',
              backgroundColor: 'var(--tv-bg)',
            }}
          />
          <button type="submit" className="tvault-btn" disabled={!newName.trim()}>
            <FolderPlus size={14} />
            <span>Create</span>
          </button>
        </form>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 260, overflowY: 'auto' }} className="tvault-scroll-area">
          {collections.length === 0 ? (
            <div style={{ fontSize: 12.5, color: 'var(--tv-ink-muted)', textAlign: 'center', padding: '16px 0' }}>
              No collections yet
            </div>
          ) : (
            collections.map((col) => {
              const checked = memberOf.has(col.id);
              return (
                <button
                  key={col.id}
                  type="button"
                  onClick={() => {
                    if (checked) {
                      removeItemFromCollection(col.id, entityType, entityId);
                      onToast?.(`Removed from "${col.name}"`);
                    } else {
                      addItemToCollection(col.id, entityType, entityId);
                      onToast?.(`Added to "${col.name}"`);
                    }
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    padding: '9px 12px',
                    borderRadius: 8,
                    border: `1px solid ${checked ? 'var(--tv-teal)' : 'var(--tv-border)'}`,
                    backgroundColor: checked ? 'var(--tv-elevated)' : 'var(--tv-bg)',
                    color: 'var(--tv-ink)',
                    fontSize: 13,
                    fontWeight: 500,
                    cursor: 'pointer',
                    textAlign: 'start',
                  }}
                >
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {col.name}
                  </span>
                  {checked ? <Check size={15} color="var(--tv-teal)" /> : null}
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
