/**
 * Custom Monochrome Dropdown (`MonochromeDropdown.tsx`)
 * Replaces native OS `<select>` elements for Translation, Tafseer, and Reciter selectors.
 */

import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { AnchoredPopover } from '../../../motion';
import './quranReaderPolish.css';

export interface DropdownOption {
  value: string;
  label: string;
  lang?: string;
}

interface MonochromeDropdownProps {
  ariaLabel: string;
  testId?: string;
  value: string;
  options: ReadonlyArray<DropdownOption>;
  onChange: (value: string) => void;
  maxWidth?: number | string;
  align?: 'start' | 'end';
}

export const MonochromeDropdown: React.FC<MonochromeDropdownProps> = ({
  ariaLabel,
  testId,
  value,
  options,
  onChange,
  maxWidth = 230,
  align = 'start',
}) => {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  const selected = options.find((o) => o.value === value) || options[0];

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className="tm-select-wrap" ref={wrapRef}>
      <button
        type="button"
        data-testid={testId}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="tm-select-trigger"
        style={{ maxWidth }}
        onClick={() => setOpen((v) => !v)}
      >
        <span
          dir="auto"
          style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
        >
          {selected?.label || ariaLabel}
        </span>
        <ChevronDown size={13} aria-hidden="true" style={{ flexShrink: 0, opacity: 0.7 }} />
      </button>

      <AnchoredPopover
        visible={open}
        anchor={align === 'end' ? 'top-end' : 'top-start'}
        style={{
          position: 'absolute',
          top: '100%',
          marginTop: 6,
          zIndex: 9995,
          ...(align === 'end' ? { right: 0 } : { left: 0 }),
        }}
      >
        <div
          role="listbox"
          aria-label={ariaLabel}
          className="tm-select-menu"
          style={{ position: 'relative', top: 0, left: 0 }}
        >
          {options.map((opt) => {
            const isSel = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={isSel}
                data-selected={isSel ? 'true' : 'false'}
                className="tm-select-option"
                onClick={() => {
                  setOpen(false);
                  onChange(opt.value);
                }}
              >
                <span dir="auto" lang={opt.lang} style={{ lineHeight: opt.lang === 'ur' ? 2.1 : 1.4 }}>
                  {opt.label}
                </span>
                {isSel ? <Check size={14} color="currentColor" aria-hidden="true" style={{ flexShrink: 0 }} /> : null}
              </button>
            );
          })}
        </div>
      </AnchoredPopover>
    </div>
  );
};
