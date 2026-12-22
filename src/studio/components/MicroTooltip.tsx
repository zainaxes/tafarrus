import React, { useState } from 'react';
import type { StudioPalette } from '../studioTheme';
import { SolarIcon } from '../../components/icons/SolarIcons';

export interface MicroTooltipProps {
  /** Strictly <= 12 words concise metric definition. */
  text: string;
  palette: StudioPalette;
}

/**
 * Hover/focus-only monochrome micro-tooltip (zero clutter, zero layout shift).
 */
export const MicroTooltip: React.FC<MicroTooltipProps> = React.memo(function MicroTooltip({
  text,
  palette,
}) {
  const [open, setOpen] = useState(false);

  return (
    <span
      style={{ position: 'relative', display: 'inline-flex', alignItems: 'center', marginLeft: 5 }}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
    >
      <span
        tabIndex={0}
        role="button"
        aria-label={text}
        style={{
          width: 15,
          height: 15,
          color: open ? palette.textPrimary : palette.textMuted,
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          lineHeight: 1,
          cursor: 'help',
          flexShrink: 0,
        }}
      >
        <SolarIcon name="question-circle" weight="LineDuotone" size={13} color="currentColor" />
      </span>
      {open ? (
        <span
          role="tooltip"
          style={{
            position: 'absolute',
            bottom: 'calc(100% + 6px)',
            left: '50%',
            transform: 'translateX(-50%)',
            backgroundColor: palette.surface2,
            border: `1px solid ${palette.borderStrong}`,
            color: palette.textPrimary,
            fontSize: 11,
            fontWeight: 400,
            lineHeight: 1.35,
            padding: '6px 10px',
            borderRadius: 6,
            whiteSpace: 'nowrap',
            maxWidth: 240,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            pointerEvents: 'none',
            zIndex: 30,
          }}
        >
          {text}
        </span>
      ) : null}
    </span>
  );
});
