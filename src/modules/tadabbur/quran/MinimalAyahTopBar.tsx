/**
 * Minimal Docked Top Contextual Ayah Bar (`MinimalAyahTopBar.tsx`)
 *
 * Replaces overlapping floating Word/Ayah popovers with a calm `52px` docked bar:
 *   Left:  Al-Kahf · 18:1 (tabular-nums)
 *   Right: Recite | Meaning | Tafseer | Bookmark | Share | Copy | ×
 *
 * Clicking `Meaning` reveals a single-line docked Word Meaning Strip directly underneath
 * (`Arabic Word · Transliteration · Gloss`) — ZERO overlap over the Mushaf page below.
 */

import React, { useEffect } from 'react';
import {
  Bookmark,
  BookOpen,
  Check,
  Copy,
  PanelRight,
  Play,
  Share2,
  X,
} from 'lucide-react';
import type { AyahRecord, WordToken } from '../types';
import { QURAN_MUSHAF_FONT, normalizeQuranMarks } from './quranTypography';
import './quranReaderPolish.css';

interface MinimalAyahTopBarProps {
  ayah: AyahRecord | null;
  surahName: string;
  selectedWord: WordToken | null;
  meaningOpen: boolean;
  tafseerOpen: boolean;
  isBookmarked: boolean;
  copied: boolean;
  wordGloss?: string;
  language?: string;
  onRecite: () => void;
  onToggleMeaning: () => void;
  onToggleTafseer: () => void;
  onBookmark: () => void;
  onShare: () => void;
  onCopy: () => void;
  onClose: () => void;
}

export const MinimalAyahTopBar: React.FC<MinimalAyahTopBarProps> = ({
  ayah,
  surahName,
  selectedWord,
  meaningOpen,
  tafseerOpen,
  isBookmarked,
  copied,
  wordGloss,
  language = 'en',
  onRecite,
  onToggleMeaning,
  onToggleTafseer,
  onBookmark,
  onShare,
  onCopy,
  onClose,
}) => {
  useEffect(() => {
    if (!ayah) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [ayah, onClose]);

  if (!ayah) return null;

  return (
    <div style={{ width: '100%', flexShrink: 0 }} data-testid="minimal-ayah-top-bar-wrap">
      <div
        role="toolbar"
        aria-label={`Actions for ${surahName} ${ayah.surah}:${ayah.ayah}`}
        data-testid="minimal-ayah-top-bar"
        className="tayah-top-bar"
      >
        <div className="tayah-ref" dir="auto">
          {surahName} · {ayah.surah}:{ayah.ayah}
        </div>

        <div className="tayah-actions">
          <button
            type="button"
            className="tayah-action-btn"
            data-testid="ayah-bar-recite"
            onClick={onRecite}
          >
            <Play size={13} aria-hidden="true" />
            <span>Recite</span>
          </button>

          <button
            type="button"
            className="tayah-action-btn"
            data-testid="ayah-bar-meaning"
            data-active={meaningOpen ? 'true' : 'false'}
            aria-pressed={meaningOpen}
            onClick={onToggleMeaning}
          >
            <BookOpen size={13} aria-hidden="true" />
            <span>Meaning</span>
          </button>

          <button
            type="button"
            className="tayah-action-btn"
            data-testid="ayah-bar-tafseer"
            data-active={tafseerOpen ? 'true' : 'false'}
            aria-pressed={tafseerOpen}
            onClick={onToggleTafseer}
          >
            <PanelRight size={13} aria-hidden="true" />
            <span>Tafseer</span>
          </button>

          <button
            type="button"
            className="tayah-action-btn"
            data-testid="ayah-bar-bookmark"
            data-active={isBookmarked ? 'true' : 'false'}
            aria-pressed={isBookmarked}
            onClick={onBookmark}
          >
            <Bookmark size={13} aria-hidden="true" fill={isBookmarked ? 'currentColor' : 'none'} />
            <span>{isBookmarked ? 'Saved' : 'Bookmark'}</span>
          </button>

          <button
            type="button"
            className="tayah-action-btn"
            data-testid="ayah-bar-share"
            onClick={onShare}
          >
            <Share2 size={13} aria-hidden="true" />
            <span>Share</span>
          </button>

          <button
            type="button"
            className="tayah-action-btn"
            data-testid="ayah-bar-copy"
            onClick={onCopy}
          >
            {copied ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>

          <button
            type="button"
            className="tayah-action-btn"
            data-testid="ayah-bar-close"
            aria-label="Close ayah bar"
            onClick={onClose}
            style={{ padding: '0 7px' }}
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Sleek Single-Line Docked Word Meaning Strip (Zero overlap over Mushaf text) */}
      {meaningOpen ? (
        <div className="tayah-meaning-strip" data-testid="ayah-word-meaning-strip">
          {selectedWord ? (
            <>
              <span
                dir="rtl"
                lang="ar"
                style={{ fontFamily: QURAN_MUSHAF_FONT, fontSize: 22, lineHeight: 1.5 }}
              >
                {normalizeQuranMarks(selectedWord.text_uthmani)}
              </span>
              {selectedWord.transliteration ? (
                <span style={{ color: '#8E9696', fontStyle: 'italic' }}>
                  · {selectedWord.transliteration}
                </span>
              ) : null}
              <span
                dir="auto"
                lang={language === 'ur' ? 'ur' : undefined}
                style={{
                  fontWeight: 500,
                  lineHeight: language === 'ur' ? 2.2 : 1.4,
                }}
              >
                · {wordGloss || selectedWord.meaning_en || selectedWord.meaning_ur || 'Tap word for gloss'}
              </span>
            </>
          ) : (
            <span style={{ color: '#8E9696' }}>
              {wordGloss || 'Tap any word in the ayah to inspect its gloss'}
            </span>
          )}
        </div>
      ) : null}
    </div>
  );
};
