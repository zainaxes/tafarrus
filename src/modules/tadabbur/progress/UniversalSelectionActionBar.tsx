/**
 * Universal Selection Action Bar (`UniversalSelectionActionBar.tsx`)
 *
 * Appears smoothly above any selected text across Quran (Arabic, translation,
 * tafseer), Hadith, Fiqh, Books, Ibadah, and PDF text layers, offering:
 *   - Mark      (saves a clear "Left off here" clue for the current page/item)
 *   - Highlight (persists subtle monochrome highlight across reloads)
 *   - Copy      (copies exact selected text)
 *   - Close     (clears selection)
 */

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Check, Copy, Highlighter, MapPin, X } from 'lucide-react';
import {
  applyHighlightsToDom,
  clearReadingMark,
  getHighlightsForRoute,
  getReadingMarkForRoute,
  isTextHighlighted,
  makeHighlightId,
  normalizeRouteKey,
  normalizeSnippetText,
  setReadingMark,
  subscribeHighlightsStore,
  toggleHighlight,
  unwrapHighlightFromDom,
} from './highlightsStore';
import { saveUnifiedReadingPosition, type TadabburProgressModuleId } from './unifiedReadingProgress';
import '../quran/quranReaderPolish.css';

interface SelectionSnapshot {
  text: string;
  rect: { top: number; bottom: number; left: number; right: number; width: number; height: number };
  range: Range;
}

function inferModuleFromPath(pathname: string): TadabburProgressModuleId {
  if (pathname.includes('/quran')) return 'quran';
  if (pathname.includes('/hadith')) return 'ahadith';
  if (pathname.includes('/fiqh') || pathname.includes('/masail')) return 'fiqh';
  if (pathname.includes('/ibadah')) return 'ibadah';
  if (pathname.includes('/names')) return 'names';
  return 'books';
}

function isEditableTarget(node: Node | null): boolean {
  const el = node instanceof Element ? node : node?.parentElement;
  if (!el) return false;
  if (el.closest('input, textarea, select, [contenteditable="true"], [data-testid="minimal-ayah-top-bar"], [data-testid="universal-selection-bar"]')) {
    return true;
  }
  return false;
}

function detectPaperTheme(node: Node | null): 'dark' | 'ivory' | 'sepia' {
  const el = node instanceof Element ? node : node?.parentElement;
  const themed = el?.closest('[data-paper-theme]')?.getAttribute('data-paper-theme');
  if (themed === 'ivory' || themed === 'sepia' || themed === 'dark') return themed;
  if (typeof document !== 'undefined') {
    const rootTheme = document.documentElement.getAttribute('data-theme');
    if (rootTheme === 'light') return 'ivory';
  }
  return 'dark';
}

export const UniversalSelectionActionBar: React.FC<{ activePath?: string }> = ({ activePath }) => {
  const popRef = useRef<HTMLDivElement | null>(null);
  const [selection, setSelection] = useState<SelectionSnapshot | null>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const [paperTheme, setPaperTheme] = useState<'dark' | 'ivory' | 'sepia'>('dark');
  const [copied, setCopied] = useState(false);
  const [storeTick, setStoreTick] = useState(0);
  const [markBadgeDismissedRoute, setMarkBadgeDismissedRoute] = useState<string | null>(null);

  const routeKey = normalizeRouteKey(activePath);

  useEffect(() => subscribeHighlightsStore(() => setStoreTick((t) => t + 1)), []);

  // Re-apply persisted highlights cleanly on route change or update
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const highlights = getHighlightsForRoute(routeKey);
    if (highlights.length === 0) return;

    const timer = setTimeout(() => {
      const root =
        (document.fullscreenElement as HTMLElement | null) ||
        document.querySelector<HTMLElement>('[data-paper-theme], main') ||
        document.body;
      applyHighlightsToDom(root, highlights);
    }, 350);
    return () => clearTimeout(timer);
  }, [routeKey, storeTick]);

  // Listen for native text selections across reading surfaces
  useEffect(() => {
    if (typeof document === 'undefined' || typeof window === 'undefined') return;

    let debounceTimer: ReturnType<typeof setTimeout> | null = null;

    const evaluateSelection = () => {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
        setSelection(null);
        return;
      }
      const range = sel.getRangeAt(0);
      if (isEditableTarget(range.commonAncestorContainer)) {
        return;
      }
      const rawText = normalizeSnippetText(sel.toString());
      if (rawText.length < 2 || rawText.length > 900) {
        setSelection(null);
        return;
      }
      const rect = range.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) {
        setSelection(null);
        return;
      }
      setPaperTheme(detectPaperTheme(range.commonAncestorContainer));
      setCopied(false);
      setSelection({
        text: rawText,
        rect: {
          top: rect.top,
          bottom: rect.bottom,
          left: rect.left,
          right: rect.right,
          width: rect.width,
          height: rect.height,
        },
        range: range.cloneRange(),
      });
    };

    const onSelectionChange = () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(evaluateSelection, 140);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelection(null);
      }
    };

    document.addEventListener('selectionchange', onSelectionChange);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      document.removeEventListener('selectionchange', onSelectionChange);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  useLayoutEffect(() => {
    if (!selection) {
      setPos(null);
      return;
    }
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1024;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 768;
    const popW = popRef.current?.offsetWidth || Math.min(268, vw - 16);
    const popH = popRef.current?.offsetHeight || 36;
    const gap = 8;
    const pad = 8;
    const spaceAbove = selection.rect.top - pad;
    const placeAbove = spaceAbove >= popH + gap;
    const top = Math.max(
      pad,
      Math.min(vh - popH - pad, Math.round(placeAbove ? selection.rect.top - popH - gap : selection.rect.bottom + gap))
    );
    const left = Math.max(
      pad,
      Math.min(vw - popW - pad, Math.round(selection.rect.left + selection.rect.width / 2 - popW / 2))
    );
    setPos({ top, left });
  }, [selection]);

  const clearSelection = useCallback(() => {
    try {
      window.getSelection()?.removeAllRanges();
    } catch {
      // ignore
    }
    setSelection(null);
  }, []);

  const handleMark = useCallback(() => {
    if (!selection) return;
    const mark = setReadingMark(selection.text, 'Left off here', routeKey);
    if (mark) {
      saveUnifiedReadingPosition({
        module: inferModuleFromPath(routeKey),
        title: (typeof document !== 'undefined' ? document.title.split('·')[0].trim() : '') || 'Reading',
        subtitle: mark.snippet.slice(0, 80),
        route: routeKey,
        updatedAt: mark.createdAt,
      });
      setMarkBadgeDismissedRoute(null);
    }
    clearSelection();
  }, [selection, routeKey, clearSelection]);

  const handleHighlight = useCallback(() => {
    if (!selection) return;
    const hlId = makeHighlightId(routeKey, selection.text);
    const result = toggleHighlight(selection.text, routeKey);
    if (result.highlighted && result.entry) {
      try {
        const markEl = document.createElement('mark');
        markEl.className = 'taffarus-hl';
        markEl.setAttribute('data-taffarus-hl-id', result.entry.id);
        selection.range.surroundContents(markEl);
      } catch {
        const root =
          (document.fullscreenElement as HTMLElement | null) ||
          document.querySelector<HTMLElement>('[data-paper-theme], main') ||
          document.body;
        applyHighlightsToDom(root, [result.entry]);
      }
    } else {
      unwrapHighlightFromDom(hlId);
    }
    clearSelection();
  }, [selection, routeKey, clearSelection]);

  const handleCopy = useCallback(() => {
    if (!selection) return;
    try {
      void navigator.clipboard?.writeText(selection.text).catch(() => {});
    } catch {
      // ignore clipboard errors
    }
    setCopied(true);
    setTimeout(() => clearSelection(), 450);
  }, [selection, clearSelection]);

  const activeMark = getReadingMarkForRoute(routeKey);
  const showMarkClue = Boolean(
    activeMark &&
      markBadgeDismissedRoute !== routeKey &&
      !selection &&
      (routeKey.includes('/quran') ||
        routeKey.includes('/hadith') ||
        routeKey.includes('/book') ||
        routeKey.includes('/fiqh') ||
        routeKey.includes('/ibadah'))
  );

  const isHighlightedNow = selection ? isTextHighlighted(selection.text, routeKey) : false;
  const isMarkedNow = Boolean(
    selection && activeMark && activeMark.snippet.toLowerCase().startsWith(selection.text.slice(0, 32).toLowerCase())
  );

  if (typeof document === 'undefined') return null;
  const portalTarget = (document.fullscreenElement as HTMLElement | null) || document.body;

  const content = (
    <>
      {selection ? (
        <div
          ref={popRef}
          role="toolbar"
          aria-label="Reading selection actions"
          data-testid="universal-selection-bar"
          data-paper-theme={paperTheme}
          className="tayah-popover"
          onMouseDown={(e) => e.preventDefault()}
          onPointerDown={(e) => e.stopPropagation()}
          style={{
            position: 'fixed',
            top: pos?.top ?? -9999,
            left: pos?.left ?? -9999,
            visibility: pos ? 'visible' : 'hidden',
            zIndex: 10030,
          }}
        >
          <div className="tayah-popover-row">
            <button
              type="button"
              className="tayah-mini-btn"
              data-testid="selection-bar-mark"
              data-active={isMarkedNow ? 'true' : 'false'}
              aria-pressed={isMarkedNow}
              onClick={handleMark}
              title="Mark where you left off"
            >
              <MapPin size={11} aria-hidden="true" />
              <span>{isMarkedNow ? 'Marked' : 'Mark'}</span>
            </button>

            <button
              type="button"
              className="tayah-mini-btn"
              data-testid="selection-bar-highlight"
              data-active={isHighlightedNow ? 'true' : 'false'}
              aria-pressed={isHighlightedNow}
              onClick={handleHighlight}
              title={isHighlightedNow ? 'Remove highlight' : 'Highlight'}
            >
              <Highlighter size={11} aria-hidden="true" />
              <span>{isHighlightedNow ? 'Unhighlight' : 'Highlight'}</span>
            </button>

            <button
              type="button"
              className="tayah-mini-btn"
              data-testid="selection-bar-copy"
              onClick={handleCopy}
              title={copied ? 'Copied' : 'Copy'}
            >
              {copied ? <Check size={11} aria-hidden="true" /> : <Copy size={11} aria-hidden="true" />}
            </button>

            <button
              type="button"
              className="tayah-mini-btn"
              data-testid="selection-bar-close"
              onClick={clearSelection}
              aria-label="Close"
              title="Close"
            >
              <X size={12} aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : null}

      {showMarkClue && activeMark ? (
        <div
          data-testid="reading-mark-clue"
          data-paper-theme={paperTheme}
          className="taffarus-mark-clue"
          style={{ position: 'fixed', bottom: 88, right: 16, zIndex: 10010 }}
        >
          <MapPin size={12} aria-hidden="true" />
          <button
            type="button"
            className="taffarus-mark-clue-btn"
            onClick={() => {
              const marks = document.querySelectorAll('mark.taffarus-hl');
              const hit = Array.from(marks).find((m) =>
                (m.textContent || '').includes(activeMark.snippet.slice(0, 24))
              );
              if (hit) {
                hit.scrollIntoView({ behavior: 'smooth', block: 'center' });
              } else {
                const bodyText = document.querySelector<HTMLElement>('[data-paper-theme], main');
                if (bodyText) {
                  const walker = document.createTreeWalker(bodyText, NodeFilter.SHOW_TEXT);
                  const probe = activeMark.snippet.slice(0, 24);
                  let n = walker.nextNode();
                  while (n) {
                    if (n.nodeValue && n.nodeValue.includes(probe)) {
                      n.parentElement?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                      break;
                    }
                    n = walker.nextNode();
                  }
                }
              }
            }}
            title={activeMark.snippet}
          >
            <span>Left off: {activeMark.snippet.slice(0, 26)}{activeMark.snippet.length > 26 ? '…' : ''}</span>
          </button>
          <button
            type="button"
            className="taffarus-mark-clue-x"
            aria-label="Clear reading mark"
            title="Clear mark"
            onClick={() => {
              clearReadingMark(routeKey);
              setMarkBadgeDismissedRoute(routeKey);
            }}
          >
            <X size={11} aria-hidden="true" />
          </button>
        </div>
      ) : null}
    </>
  );

  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const ReactDOM = require('react-dom');
    if (typeof ReactDOM?.createPortal === 'function') {
      return ReactDOM.createPortal(content, portalTarget);
    }
  } catch {
    // fallback inline
  }
  return content;
};

export default UniversalSelectionActionBar;
