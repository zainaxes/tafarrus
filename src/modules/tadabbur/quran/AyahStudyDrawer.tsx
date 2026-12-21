/**
 * Taffarus Tadabbur — On-Demand Ayah Translation & Tafseer Drawer / Bottom Sheet
 *
 * - Desktop (`>= 768px`): Slide-over drawer from the side edge.
 * - Mobile (`< 768px`): Clean bottom sheet rising from the bottom edge.
 * Keeps Mushaf Mode 100% pure Arabic while keeping `کنز الایمان` Translation,
 * Tafseer, edition pickers, and quiet retry recovery one tap away.
 */

import React, { useEffect, useState } from 'react';
import type { AyahRecord } from '../types';
import { INDOPAK_QURAN_FONT, toEasternIndic } from './MushafPageView';

export interface EditionOption {
  id: string;
  lang: string;
  title: string;
}

export interface AyahStudyDrawerProps {
  open: boolean;
  ayah: AyahRecord | null;
  surahNameAr: string;
  surahNameEn: string;
  translationText: string;
  translationLang?: string;
  translationDir?: 'rtl' | 'ltr';
  translationId: string;
  translationEditions: readonly EditionOption[];
  onSelectTranslation: (id: string) => void;
  tafseerText: string;
  tafseerId: string;
  tafseerEditions: readonly EditionOption[];
  onSelectTafseer: (id: string) => void;
  editionsFailed?: boolean;
  onRetryEditions?: () => void;
  isBookmarked: boolean;
  copied: boolean;
  onReciteFromHere: () => void;
  onToggleBookmark: () => void;
  onCopy: () => void;
  onClose: () => void;
}

export const AyahStudyDrawer: React.FC<AyahStudyDrawerProps> = ({
  open,
  ayah,
  surahNameAr,
  surahNameEn,
  translationText,
  translationLang = 'ur',
  translationDir = 'rtl',
  translationId,
  translationEditions,
  onSelectTranslation,
  tafseerText,
  tafseerId,
  tafseerEditions,
  onSelectTafseer,
  editionsFailed = false,
  onRetryEditions,
  isBookmarked,
  copied,
  onReciteFromHere,
  onToggleBookmark,
  onCopy,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<'translation' | 'tafseer'>('translation');
  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (!open || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, onClose]);

  if (!open || !ayah) return null;

  const isUrTrans = translationLang === 'ur';

  return (
    <div
      data-testid="ayah-study-drawer-backdrop"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9997,
        backgroundColor: 'rgba(0, 0, 0, 0.42)',
        display: 'flex',
        justifyContent: isMobile ? 'center' : 'flex-end',
        alignItems: isMobile ? 'flex-end' : 'stretch',
      }}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={`${surahNameEn} ${ayah.surah}:${ayah.ayah}`}
        data-testid="ayah-study-drawer"
        onClick={(e) => e.stopPropagation()}
        style={{
          backgroundColor: 'var(--paper-surface-elevated)',
          color: 'var(--paper-ink)',
          border: '1px solid var(--paper-border-secondary)',
          boxShadow: '0 16px 48px rgba(0, 0, 0, 0.32)',
          display: 'flex',
          flexDirection: 'column',
          boxSizing: 'border-box',
          overflow: 'hidden',
          ...(isMobile
            ? {
                width: '100%',
                maxHeight: '78dvh',
                borderTopLeftRadius: 16,
                borderTopRightRadius: 16,
                borderBottom: 'none',
              }
            : {
                width: 'min(430px, 92vw)',
                height: '100%',
                borderTop: 'none',
                borderBottom: 'none',
                borderRight: 'none',
              }),
        }}
      >
        {/* Mobile grab handle */}
        {isMobile ? (
          <div style={{ display: 'flex', justifyContent: 'center', paddingTop: 8 }}>
            <div style={{ width: 38, height: 4, borderRadius: 2, backgroundColor: 'var(--paper-border-secondary)', opacity: 0.6 }} />
          </div>
        ) : null}

        {/* Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            padding: '12px 16px',
            borderBottom: '1px solid var(--paper-highlight)',
            flexShrink: 0,
          }}
        >
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--paper-ink)' }}>
              {surahNameAr} · {toEasternIndic(ayah.surah)}:{toEasternIndic(ayah.ayah)}
            </div>
            <div style={{ fontSize: 11, color: 'var(--paper-ink-muted)' }}>
              {surahNameEn} · Ayah {ayah.ayah}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            style={{
              width: 32,
              height: 32,
              borderRadius: 999,
              border: '1px solid var(--paper-border-secondary)',
              backgroundColor: 'transparent',
              color: 'var(--paper-ink)',
              fontSize: 16,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            ×
          </button>
        </div>

        {/* Scrollable Content */}
        <div
          style={{
            flex: 1,
            minHeight: 0,
            overflowY: 'auto',
            padding: '14px 16px',
            display: 'flex',
            flexDirection: 'column',
            gap: 14,
          }}
        >
          {/* Arabic Ayah Snippet */}
          <div
            dir="rtl"
            lang="ar"
            style={{
              fontFamily: INDOPAK_QURAN_FONT,
              fontSize: 22,
              lineHeight: 2.05,
              textAlign: 'right',
              padding: '10px 12px',
              borderRadius: 8,
              backgroundColor: 'var(--paper-surface)',
              border: '1px solid var(--paper-highlight)',
              color: 'var(--paper-ink)',
            }}
          >
            {ayah.text_uthmani}{' '}
            <span style={{ color: 'var(--paper-accent)', fontSize: '0.85em' }}>
              ({toEasternIndic(ayah.ayah)})
            </span>
          </div>

          {/* Toggle Tabs: ترجمہ | تفسیر */}
          <div
            role="tablist"
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: 6,
              padding: 4,
              borderRadius: 8,
              backgroundColor: 'var(--paper-surface)',
            }}
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'translation'}
              onClick={() => setActiveTab('translation')}
              style={{
                height: 34,
                borderRadius: 6,
                border: activeTab === 'translation' ? '1px solid var(--paper-accent)' : '1px solid transparent',
                backgroundColor: activeTab === 'translation' ? 'var(--paper-surface-elevated)' : 'transparent',
                color: 'var(--paper-ink)',
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
                fontFamily: "'Noto Nastaliq Urdu', 'Inter', sans-serif",
              }}
            >
              ترجمہ
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'tafseer'}
              onClick={() => setActiveTab('tafseer')}
              style={{
                height: 34,
                borderRadius: 6,
                border: activeTab === 'tafseer' ? '1px solid var(--paper-accent)' : '1px solid transparent',
                backgroundColor: activeTab === 'tafseer' ? 'var(--paper-surface-elevated)' : 'transparent',
                color: 'var(--paper-ink)',
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
                fontFamily: "'Noto Nastaliq Urdu', 'Inter', sans-serif",
              }}
            >
              تفسیر
            </button>
          </div>

          {/* Edition Selector (kept tucked inside drawer, zero main-screen clutter) */}
          {activeTab === 'translation' && translationEditions.length > 0 ? (
            <select
              aria-label="Translation edition"
              value={translationId}
              onChange={(e) => onSelectTranslation(e.target.value)}
              style={selectStyle}
            >
              {translationEditions.map((ed) => (
                <option key={ed.id} value={ed.id}>
                  {ed.lang} · {ed.title}
                </option>
              ))}
            </select>
          ) : null}

          {activeTab === 'tafseer' && tafseerEditions.length > 0 ? (
            <select
              aria-label="Tafseer edition"
              value={tafseerId}
              onChange={(e) => onSelectTafseer(e.target.value)}
              style={selectStyle}
            >
              {tafseerEditions.map((ed) => (
                <option key={ed.id} value={ed.id}>
                  {ed.lang} · {ed.title}
                </option>
              ))}
            </select>
          ) : null}

          {/* Body Text */}
          {activeTab === 'translation' ? (
            <div
              dir={translationDir}
              lang={translationLang}
              style={{
                fontFamily: isUrTrans ? "'Noto Nastaliq Urdu', 'Noto Naskh Arabic', serif" : 'inherit',
                fontSize: isUrTrans ? 17 : 15,
                lineHeight: isUrTrans ? 2.55 : 1.75,
                color: 'var(--paper-ink)',
                textAlign: 'start',
              }}
            >
              {translationText || 'Translation is loading for this edition.'}
            </div>
          ) : (
            <div
              dir="auto"
              style={{
                fontSize: 14,
                lineHeight: 2.1,
                color: 'var(--paper-ink)',
                textAlign: 'start',
                whiteSpace: 'pre-line',
              }}
            >
              {tafseerText || 'No verified Tafseer entry is available for this ayah in the selected edition.'}
            </div>
          )}

          {/* Quiet fallback retry ONLY inside drawer when editions failed */}
          {editionsFailed && onRetryEditions ? (
            <button
              type="button"
              onClick={onRetryEditions}
              style={{
                alignSelf: 'flex-start',
                height: 30,
                paddingInline: 12,
                borderRadius: 6,
                border: '1px solid var(--paper-border-secondary)',
                backgroundColor: 'transparent',
                color: 'var(--paper-ink-muted)',
                fontSize: 12,
                cursor: 'pointer',
              }}
            >
              Reload edition
            </button>
          ) : null}
        </div>

        {/* Bottom Actions */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '10px 16px calc(12px + env(safe-area-inset-bottom, 0px))',
            borderTop: '1px solid var(--paper-highlight)',
            flexShrink: 0,
            backgroundColor: 'var(--paper-surface)',
          }}
        >
          <button
            type="button"
            onClick={() => {
              onReciteFromHere();
              onClose();
            }}
            style={{
              flex: 1,
              height: 36,
              borderRadius: 6,
              border: '1px solid var(--paper-accent)',
              backgroundColor: 'var(--paper-highlight)',
              color: 'var(--paper-accent)',
              fontSize: 12,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Recite
          </button>
          <button
            type="button"
            onClick={onToggleBookmark}
            style={{
              height: 36,
              paddingInline: 14,
              borderRadius: 6,
              border: '1px solid var(--paper-border-secondary)',
              backgroundColor: isBookmarked ? 'var(--paper-highlight)' : 'transparent',
              color: 'var(--paper-ink)',
              fontSize: 12,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            {isBookmarked ? 'Saved' : 'Bookmark'}
          </button>
          <button
            type="button"
            onClick={onCopy}
            style={{
              height: 36,
              paddingInline: 14,
              borderRadius: 6,
              border: '1px solid var(--paper-border-secondary)',
              backgroundColor: 'transparent',
              color: 'var(--paper-ink)',
              fontSize: 12,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
      </aside>
    </div>
  );
};

const selectStyle: React.CSSProperties = {
  width: '100%',
  height: 34,
  paddingInline: 10,
  borderRadius: 6,
  border: '1px solid var(--paper-border-secondary)',
  backgroundColor: 'var(--paper-bg)',
  color: 'var(--paper-ink)',
  fontSize: 12,
};

export default AyahStudyDrawer;
