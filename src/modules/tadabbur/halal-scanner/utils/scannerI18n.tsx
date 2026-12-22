/**
 * Pure Localization & BiDi Isolation Helpers for Taffarus Halal Scanner (EN | اردو | العربية).
 */

import React from 'react';
import type { BilingualText, ScannerLang } from '../types/scanner.types';

export function isRtlScannerLang(lang: ScannerLang): boolean {
  return lang === 'ur' || lang === 'ar';
}

export function getScannerText(text: BilingualText, lang: ScannerLang): string {
  if (lang === 'ar') return text.ar || text.en;
  return text[lang];
}

/** Return the actual script direction & lang for a BilingualText value so English fallback never renders RTL. */
export function resolveScannerTextMeta(
  text: BilingualText,
  lang: ScannerLang
): { value: string; dir: 'ltr' | 'rtl'; lang: ScannerLang } {
  if (lang === 'ar' && !text.ar) {
    return { value: text.en, dir: 'ltr', lang: 'en' };
  }
  const value = getScannerText(text, lang);
  return {
    value,
    dir: isRtlScannerLang(lang) ? 'rtl' : 'ltr',
    lang,
  };
}

// Match Latin technical standards, additive codes, acronyms, and numbers with colons/hyphens
// so RTL paragraphs (Urdu/Arabic) never scramble strings like `PS:3733-2022`, `E441`, or `INS 120`.
const LTR_TOKEN_RE =
  /(PS:\d{3,5}(?:-\d{2,4})?|\b(?:INS|E)[-\s]?\d{3,4}[a-z]?\b|\b(?:SANHA|HMC|HMA|HMS|EAN-13|UPC|OCR|BDS|Omega-3|Open Food Facts)\b|\b[A-Za-z][A-Za-z0-9]*(?:-[A-Za-z0-9]+)+\b)/g;

export function splitTextWithLtrTokens(
  text: string
): Array<{ text: string; isLtr: boolean }> {
  if (!text) return [];
  const out: Array<{ text: string; isLtr: boolean }> = [];
  let lastIndex = 0;
  LTR_TOKEN_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = LTR_TOKEN_RE.exec(text)) !== null) {
    if (match.index > lastIndex) {
      out.push({ text: text.slice(lastIndex, match.index), isLtr: false });
    }
    out.push({ text: match[0], isLtr: true });
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < text.length) {
    out.push({ text: text.slice(lastIndex), isLtr: false });
  }
  return out.length > 0 ? out : [{ text, isLtr: false }];
}

export function renderBidiText(text: string, lang: ScannerLang): React.ReactNode {
  if (!isRtlScannerLang(lang)) return text;
  const parts = splitTextWithLtrTokens(text);
  if (parts.length === 1 && !parts[0].isLtr) return text;
  return parts.map((part, idx) =>
    part.isLtr ? (
      <span key={idx} dir="ltr" style={{ unicodeBidi: 'isolate', display: 'inline' }}>
        {part.text}
      </span>
    ) : (
      <React.Fragment key={idx}>{part.text}</React.Fragment>
    )
  );
}

export function scannerLabel(
  lang: ScannerLang,
  en: string,
  ur: string,
  ar: string
): string {
  if (lang === 'ur') return ur;
  if (lang === 'ar') return ar;
  return en;
}
