/**
 * Minimal Floating Anchored Ayah/Word Action Bar (`MinimalAyahTopBar.tsx`)
 *
 * Appears directly ABOVE the selected ayah/word when space allows, otherwise
 * directly BELOW it. Renders via portal into `document.fullscreenElement || document.body`
 * so it works identically in both normal reading mode AND distraction-free fullscreen
 * across all 114 Surahs.
 */

import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Bookmark,
  BookOpen,
  Check,
  Copy,
  Highlighter,
  MapPin,
  PanelRight,
  Play,
  Share2,
  X,
} from 'lucide-react';
import type { AyahRecord, WordToken } from '../types';
import { QURAN_MUSHAF_FONT, normalizeQuranMarks } from './quranTypography';
import './quranReaderPolish.css';

export interface AnchorRectLike {
  top: number;
  bottom: number;
  left: number;
  right: number;
  width: number;
  height: number;
}

interface MinimalAyahTopBarProps {
  ayah: AyahRecord | null;
  surahName: string;
  selectedWord: WordToken | null;
  anchorEl?: HTMLElement | null;
  anchorRect?: AnchorRectLike | null;
  paperTheme?: 'ivory' | 'sepia' | 'dark';
  meaningOpen: boolean;
  tafseerOpen: boolean;
  isBookmarked: boolean;
  isMarkedStop?: boolean;
  isHighlighted?: boolean;
  copied: boolean;
  wordGloss?: string;
  language?: string;
  onRecite: () => void;
  onToggleMeaning: () => void;
  onToggleTafseer: () => void;
  onBookmark: () => void;
  onMarkStop?: () => void;
  onToggleHighlight?: () => void;
  onShare: () => void;
  onCopy: () => void;
  onClose: () => void;
}

function measureRect(el?: HTMLElement | null, fallback?: AnchorRectLike | null): AnchorRectLike | null {
  if (el && el.isConnected && typeof el.getBoundingClientRect === 'function') {
    const r = el.getBoundingClientRect();
    if (r.width > 0 || r.height > 0) {
      return {
        top: r.top,
        bottom: r.bottom,
        left: r.left,
        right: r.right,
        width: r.width,
        height: r.height,
      };
    }
  }
  return fallback || null;
}

export const MinimalAyahTopBar: React.FC<MinimalAyahTopBarProps> = ({
  ayah,
  surahName,
  selectedWord,
  anchorEl,
  anchorRect,
  paperTheme = 'dark',
  meaningOpen,
  tafseerOpen,
  isBookmarked,
  isMarkedStop = false,
  isHighlighted = false,
  copied,
  wordGloss,
  language = 'en',
  onRecite,
  onToggleMeaning,
  onToggleTafseer,
  onBookmark,
  onMarkStop,
  onToggleHighlight,
  onShare,
  onCopy,
  onClose,
}) => {
  const popRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ top: number; left: number; placement: 'above' | 'below' } | null>(null);
  const [tick, setTick] = useState(0);

  // Close on Escape
  useEffect(() => {
    if (!ayah) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [ayah, onClose]);

  // Close on outside click
  useEffect(() => {
    if (!ayah) return;
    const onDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (popRef.current?.contains(target)) return;
      if (target.closest('[data-mushaf-word-id], [data-mushaf-ayah="1"], [data-ayah-key]')) return;
      onClose();
    };
    window.addEventListener('pointerdown', onDown, true);
    return () => window.removeEventListener('pointerdown', onDown, true);
  }, [ayah, onClose]);

  // Re-measure on scroll/resize while visible
  useEffect(() => {
    if (!ayah) return;
    const bump = () => setTick((t) => t + 1);
    window.addEventListener('scroll', bump, true);
    window.addEventListener('resize', bump);
    return () => {
      window.removeEventListener('scroll', bump, true);
      window.removeEventListener('resize', bump);
    };
  }, [ayah]);

  useLayoutEffect(() => {
    if (!ayah) {
      setPos(null);
      return;
    }
    const vv = typeof window !== 'undefined' ? window.visualViewport : null;
    const vw = vv?.width || (typeof window !== 'undefined' ? window.innerWidth : 1024);
    const vh = vv?.height || (typeof window !== 'undefined' ? window.innerHeight : 768);
    const offsetLeft = vv?.offsetLeft || 0;
    const offsetTop = vv?.offsetTop || 0;
    const rect = measureRect(anchorEl, anchorRect);
    const popEl = popRef.current;
    const popW = popEl?.offsetWidth || Math.min(310, vw - 16);
    const popH = popEl?.offsetHeight || (meaningOpen ? 76 : 36);
    const gap = 8;
    const pad = 10;

    if (!rect) {
      setPos({
        top: Math.max(offsetTop + pad, Math.round(offsetTop + vh * 0.22)),
        left: Math.max(offsetLeft + pad, Math.round(offsetLeft + (vw - popW) / 2)),
        placement: 'below',
      });
      return;
    }

    const spaceAbove = rect.top - (offsetTop + pad);
    const spaceBelow = offsetTop + vh - rect.bottom - pad;
    const placeAbove = spaceAbove >= popH + gap || spaceAbove >= spaceBelow;

    let top = placeAbove ? rect.top - popH - gap : rect.bottom + gap;
    top = Math.max(offsetTop + pad, Math.min(offsetTop + vh - popH - pad, Math.round(top)));

    const centerX = rect.left + rect.width / 2;
    let left = Math.round(centerX - popW / 2);
    left = Math.max(offsetLeft + pad, Math.min(offsetLeft + vw - popW - pad, left));

    setPos({ top, left, placement: placeAbove ? 'above' : 'below' });
  }, [ayah, anchorEl, anchorRect, meaningOpen, tick]);

  if (!ayah || typeof document === 'undefined') return null;

  const portalTarget = (document.fullscreenElement as HTMLElement | null) || document.body;

  const node = (
    <div
      ref={popRef}
      role="toolbar"
      aria-label={`Actions for ${surahName} ${ayah.surah}:${ayah.ayah}`}
      data-testid="minimal-ayah-top-bar"
      data-paper-theme={paperTheme}
      data-placement={pos?.placement || 'above'}
      className="tayah-popover"
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      style={{
        position: 'fixed',
        top: pos?.top ?? -9999,
        left: pos?.left ?? -9999,
        visibility: pos ? 'visible' : 'hidden',
        zIndex: 10020,
      }}
    >
      <div className="tayah-popover-row">
        <button
          type="button"
          className="tayah-mini-btn"
          data-testid="ayah-bar-recite"
          onClick={onRecite}
          title="Recite"
        >
          <Play size={11} aria-hidden="true" />
          <span>Recite</span>
        </button>

        <button
          type="button"
          className="tayah-mini-btn"
          data-testid="ayah-bar-meaning"
          data-active={meaningOpen ? 'true' : 'false'}
          aria-pressed={meaningOpen}
          onClick={onToggleMeaning}
          title="Meaning"
        >
          <BookOpen size={11} aria-hidden="true" />
          <span>Meaning</span>
        </button>

        <button
          type="button"
          className="tayah-mini-btn"
          data-testid="ayah-bar-tafseer"
          data-active={tafseerOpen ? 'true' : 'false'}
          aria-pressed={tafseerOpen}
          onClick={onToggleTafseer}
          title="Tafseer"
        >
          <PanelRight size={11} aria-hidden="true" />
          <span>Tafseer</span>
        </button>

        {onMarkStop ? (
          <button
            type="button"
            className="tayah-mini-btn"
            data-testid="ayah-bar-mark"
            data-active={isMarkedStop ? 'true' : 'false'}
            aria-pressed={isMarkedStop}
            onClick={onMarkStop}
            title={isMarkedStop ? 'Marked stop' : 'Mark where you left off'}
            aria-label={isMarkedStop ? 'Clear mark' : 'Mark stop'}
          >
            <MapPin size={11} aria-hidden="true" />
            <span>{isMarkedStop ? 'Marked' : 'Mark'}</span>
          </button>
        ) : null}

        {onToggleHighlight ? (
          <button
            type="button"
            className="tayah-mini-btn"
            data-testid="ayah-bar-highlight"
            data-active={isHighlighted ? 'true' : 'false'}
            aria-pressed={isHighlighted}
            onClick={onToggleHighlight}
            title={isHighlighted ? 'Remove highlight' : 'Highlight'}
            aria-label={isHighlighted ? 'Remove highlight' : 'Highlight'}
          >
            <Highlighter size={11} aria-hidden="true" />
          </button>
        ) : null}

        <button
          type="button"
          className="tayah-mini-btn"
          data-testid="ayah-bar-bookmark"
          data-active={isBookmarked ? 'true' : 'false'}
          aria-pressed={isBookmarked}
          onClick={onBookmark}
          title={isBookmarked ? 'Saved' : 'Bookmark'}
          aria-label={isBookmarked ? 'Remove bookmark' : 'Bookmark ayah'}
        >
          <Bookmark size={11} aria-hidden="true" fill={isBookmarked ? 'currentColor' : 'none'} />
        </button>

        <button
          type="button"
          className="tayah-mini-btn"
          data-testid="ayah-bar-share"
          onClick={onShare}
          title="Share"
          aria-label="Share ayah"
        >
          <Share2 size={11} aria-hidden="true" />
        </button>

        <button
          type="button"
          className="tayah-mini-btn"
          data-testid="ayah-bar-copy"
          onClick={onCopy}
          title={copied ? 'Copied' : 'Copy'}
          aria-label={copied ? 'Copied' : 'Copy ayah'}
        >
          {copied ? <Check size={11} aria-hidden="true" /> : <Copy size={11} aria-hidden="true" />}
        </button>

        <button
          type="button"
          className="tayah-mini-btn"
          data-testid="ayah-bar-close"
          aria-label="Close"
          title="Close"
          onClick={onClose}
        >
          <X size={12} aria-hidden="true" />
        </button>
      </div>

      {meaningOpen ? (
        <div className="tayah-popover-meaning" data-testid="ayah-word-meaning-strip">
          {selectedWord ? (
            <>
              <span
                dir="rtl"
                lang="ar"
                style={{ fontFamily: QURAN_MUSHAF_FONT, fontSize: 17, lineHeight: 1.45 }}
              >
                {normalizeQuranMarks(selectedWord.text_uthmani)}
              </span>
              {selectedWord.transliteration ? (
                <span style={{ opacity: 0.65, fontStyle: 'italic' }}>
                  {selectedWord.transliteration}
                </span>
              ) : null}
              <span
                dir="auto"
                lang={language === 'ur' ? 'ur' : undefined}
                style={{
                  fontWeight: 500,
                  lineHeight: language === 'ur' ? 2.0 : 1.35,
                }}
              >
                {wordGloss || selectedWord.meaning_en || selectedWord.meaning_ur || 'Tap a word for meaning'}
              </span>
            </>
          ) : (
            <span style={{ opacity: 0.8 }} dir="auto">
              {wordGloss || 'Tap any word to see its meaning'}
            </span>
          )}
        </div>
      ) : null}
    </div>
  );

  if (typeof createPortal === 'function' && portalTarget) {
    return createPortal(node, portalTarget);
  }
  return node;
};
