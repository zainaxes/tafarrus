/**
 * Custom Monochrome Dropdown (`MonochromeDropdown.tsx`)
 * Replaces native OS `<select>` elements for Translation, Tafseer, Reciter, and Hadith Language selectors.
 * Uses `CollisionAwarePopover` so menus render in a top-level Portal, clamp inside viewport bounds,
 * flip automatically when near screen edges, and open as a clean mobile bottom sheet on `< 640px`.
 */

import React, { useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { CollisionAwarePopover } from '../../../components/CollisionAwarePopover';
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
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  const selected = options.find((o) => o.value === value) || options[0];

  return (
    <div className="tm-select-wrap">
      <button
        ref={triggerRef}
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

      <CollisionAwarePopover
        open={open}
        onClose={() => setOpen(false)}
        anchorRef={triggerRef}
        align={align}
        menuWidth={260}
        menuHeight={300}
        ariaLabel={ariaLabel}
        role="listbox"
        sheetTitle={ariaLabel}
      >
        <div
          className="tm-select-menu"
          style={{
            position: 'static',
            top: 'auto',
            left: 'auto',
            width: '100%',
            minWidth: 0,
            maxWidth: '100%',
            maxHeight: '100%',
            boxSizing: 'border-box',
          }}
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
                <span dir="auto" lang={opt.lang} style={{ lineHeight: opt.lang === 'ur' ? 2.2 : 1.45 }}>
                  {opt.label}
                </span>
                {isSel ? <Check size={14} color="currentColor" aria-hidden="true" style={{ flexShrink: 0 }} /> : null}
              </button>
            );
          })}
        </div>
      </CollisionAwarePopover>
    </div>
  );
};
