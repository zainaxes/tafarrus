/**
 * Taffarus Reader — Local-First Highlights & "Left Off Here" Reading Marks Store
 *
 * Works uniformly across Quran (Arabic + translation + tafseer), Hadith,
 * Fiqh, Ibadah, Names, Books, and PDF text layers with instant persistence.
 */

export interface ReaderHighlight {
  id: string;
  route: string;
  text: string;
  createdAt: number;
}

export interface ReaderMark {
  route: string;
  snippet: string;
  label: string;
  createdAt: number;
}

export interface ReaderAnnotationsState {
  schemaVersion: 1;
  highlights: ReaderHighlight[];
  marks: Record<string, ReaderMark>;
}

export const READER_ANNOTATIONS_KEY = 'taffarus_reader_highlights_v1';
const MAX_HIGHLIGHTS = 400;
const MAX_MARKS = 120;

const listeners = new Set<() => void>();

function safeStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function emitChange(): void {
  for (const listener of listeners) {
    try {
      listener();
    } catch {
      // isolate subscriber errors
    }
  }
}

export function normalizeRouteKey(rawPath?: string): string {
  const path =
    rawPath ??
    (typeof window !== 'undefined' ? window.location.pathname || '/' : '/');
  return path.split('?')[0].replace(/\/+$/, '') || '/';
}

export function normalizeSnippetText(raw: string): string {
  return String(raw || '').replace(/\s+/g, ' ').trim();
}

export function makeHighlightId(route: string, text: string): string {
  const clean = normalizeSnippetText(text).toLowerCase();
  let hash = 2166136261;
  for (let i = 0; i < clean.length; i++) {
    hash ^= clean.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `hl_${normalizeRouteKey(route)}_${(hash >>> 0).toString(36)}`;
}

export function loadReaderAnnotations(
  storage: Pick<Storage, 'getItem'> | null = safeStorage()
): ReaderAnnotationsState {
  try {
    const raw = storage?.getItem(READER_ANNOTATIONS_KEY);
    if (!raw) return { schemaVersion: 1, highlights: [], marks: {} };
    const parsed = JSON.parse(raw);
    const highlights = Array.isArray(parsed?.highlights)
      ? parsed.highlights.filter(
          (h: any) =>
            h &&
            typeof h.id === 'string' &&
            typeof h.route === 'string' &&
            typeof h.text === 'string' &&
            h.text.trim().length > 0
        )
      : [];
    const marks: Record<string, ReaderMark> = {};
    if (parsed?.marks && typeof parsed.marks === 'object') {
      for (const [k, v] of Object.entries(parsed.marks as Record<string, any>)) {
        if (v && typeof v.snippet === 'string' && v.snippet.trim().length > 0) {
          marks[normalizeRouteKey(k)] = {
            route: normalizeRouteKey(v.route || k),
            snippet: normalizeSnippetText(v.snippet).slice(0, 180),
            label: typeof v.label === 'string' && v.label.trim() ? v.label.trim() : 'Marked',
            createdAt: typeof v.createdAt === 'number' ? v.createdAt : Date.now(),
          };
        }
      }
    }
    return { schemaVersion: 1, highlights, marks };
  } catch {
    return { schemaVersion: 1, highlights: [], marks: {} };
  }
}

function saveReaderAnnotations(
  state: ReaderAnnotationsState,
  storage: Pick<Storage, 'setItem'> | null = safeStorage()
): void {
  try {
    storage?.setItem(READER_ANNOTATIONS_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
  emitChange();
}

export function getHighlightsForRoute(route?: string): ReaderHighlight[] {
  const key = normalizeRouteKey(route);
  return loadReaderAnnotations().highlights.filter((h) => h.route === key);
}

export function isTextHighlighted(text: string, route?: string): boolean {
  const clean = normalizeSnippetText(text);
  if (!clean) return false;
  const key = normalizeRouteKey(route);
  const id = makeHighlightId(key, clean);
  return loadReaderAnnotations().highlights.some((h) => h.id === id);
}

export function toggleHighlight(
  text: string,
  route?: string
): { highlighted: boolean; entry: ReaderHighlight | null } {
  const clean = normalizeSnippetText(text);
  if (clean.length < 2) return { highlighted: false, entry: null };
  const key = normalizeRouteKey(route);
  const id = makeHighlightId(key, clean);
  const state = loadReaderAnnotations();
  const idx = state.highlights.findIndex((h) => h.id === id);

  if (idx >= 0) {
    const nextHighlights = [...state.highlights];
    nextHighlights.splice(idx, 1);
    saveReaderAnnotations({ ...state, highlights: nextHighlights });
    return { highlighted: false, entry: null };
  }

  const entry: ReaderHighlight = {
    id,
    route: key,
    text: clean.slice(0, 600),
    createdAt: Date.now(),
  };
  const nextHighlights = [entry, ...state.highlights].slice(0, MAX_HIGHLIGHTS);
  saveReaderAnnotations({ ...state, highlights: nextHighlights });
  return { highlighted: true, entry };
}

export function getReadingMarkForRoute(route?: string): ReaderMark | null {
  const key = normalizeRouteKey(route);
  return loadReaderAnnotations().marks[key] ?? null;
}

export function setReadingMark(
  snippet: string,
  label = 'Left off here',
  route?: string
): ReaderMark | null {
  const clean = normalizeSnippetText(snippet);
  if (!clean) return null;
  const key = normalizeRouteKey(route);
  const state = loadReaderAnnotations();
  const mark: ReaderMark = {
    route: key,
    snippet: clean.slice(0, 180),
    label: label.trim() || 'Left off here',
    createdAt: Date.now(),
  };
  const nextMarks: Record<string, ReaderMark> = { ...state.marks, [key]: mark };
  const keys = Object.keys(nextMarks);
  if (keys.length > MAX_MARKS) {
    const sorted = keys.sort((a, b) => nextMarks[a].createdAt - nextMarks[b].createdAt);
    for (const oldKey of sorted.slice(0, keys.length - MAX_MARKS)) {
      delete nextMarks[oldKey];
    }
  }
  saveReaderAnnotations({ ...state, marks: nextMarks });
  return mark;
}

export function clearReadingMark(route?: string): void {
  const key = normalizeRouteKey(route);
  const state = loadReaderAnnotations();
  if (!state.marks[key]) return;
  const nextMarks = { ...state.marks };
  delete nextMarks[key];
  saveReaderAnnotations({ ...state, marks: nextMarks });
}

export function subscribeHighlightsStore(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Safely wraps the first matching occurrence of each highlight string inside `root`
 * without altering scripts, inputs, or already-wrapped `<mark>` elements.
 */
export function applyHighlightsToDom(root: HTMLElement | null, highlights: ReaderHighlight[]): void {
  if (!root || typeof document === 'undefined' || highlights.length === 0) return;

  const existingIds = new Set<string>();
  root.querySelectorAll('mark[data-taffarus-hl-id]').forEach((el) => {
    const id = el.getAttribute('data-taffarus-hl-id');
    if (id) existingIds.add(id);
  });

  const pending = highlights.filter((h) => !existingIds.has(h.id) && h.text.length >= 2);
  if (pending.length === 0) return;

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement;
      if (!parent) return NodeFilter.FILTER_REJECT;
      const tag = parent.tagName;
      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'MARK') {
        return NodeFilter.FILTER_REJECT;
      }
      if (!node.nodeValue || node.nodeValue.trim().length < 2) {
        return NodeFilter.FILTER_SKIP;
      }
      return NodeFilter.FILTER_ACCEPT;
    },
  });

  const textNodes: Text[] = [];
  let current = walker.nextNode();
  while (current) {
    textNodes.push(current as Text);
    current = walker.nextNode();
  }

  for (const hl of pending) {
    const needle = hl.text;
    for (const node of textNodes) {
      if (!node.isConnected || !node.nodeValue) continue;
      const idx = node.nodeValue.indexOf(needle);
      if (idx < 0) continue;
      try {
        const range = document.createRange();
        range.setStart(node, idx);
        range.setEnd(node, idx + needle.length);
        const mark = document.createElement('mark');
        mark.className = 'taffarus-hl';
        mark.setAttribute('data-taffarus-hl-id', hl.id);
        range.surroundContents(mark);
        break;
      } catch {
        // Ignore cross-element range splits
      }
    }
  }
}

export function unwrapHighlightFromDom(highlightId: string): void {
  if (typeof document === 'undefined') return;
  document.querySelectorAll(`mark[data-taffarus-hl-id="${highlightId}"]`).forEach((mark) => {
    const parent = mark.parentNode;
    if (!parent) return;
    while (mark.firstChild) {
      parent.insertBefore(mark.firstChild, mark);
    }
    parent.removeChild(mark);
    parent.normalize();
  });
}
