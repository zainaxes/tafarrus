import React, { useState } from 'react';

export interface CircularBrandLogoProps {
  name: string;
  logoUrl?: string;
  size?: number;
  inverted?: boolean;
}

function getMonogram(name: string): string {
  const words = String(name || '')
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return '?';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

export const CircularBrandLogo: React.FC<CircularBrandLogoProps> = ({
  name,
  logoUrl,
  size = 44,
  inverted = false,
}) => {
  const [failed, setFailed] = useState(false);
  const canShowImg = Boolean(logoUrl && /^https:\/\//i.test(logoUrl) && !failed);

  const bg = inverted ? 'rgba(255,255,255,0.16)' : 'var(--hs-surface, rgba(128,128,128,0.14))';
  const fg = inverted ? '#FFFFFF' : 'var(--hs-text, currentColor)';

  return (
    <span
      aria-hidden="true"
      style={{
        width: size,
        height: size,
        borderRadius: '50%',
        overflow: 'hidden',
        flexShrink: 0,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: canShowImg ? '#FFFFFF' : bg,
        color: fg,
        fontSize: Math.max(11, Math.round(size * 0.34)),
        fontWeight: 700,
        letterSpacing: '0.02em',
        userSelect: 'none',
      }}
    >
      {canShowImg ? (
        <img
          src={logoUrl}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          style={{
            width: '78%',
            height: '78%',
            objectFit: 'contain',
          }}
        />
      ) : (
        getMonogram(name)
      )}
    </span>
  );
};
