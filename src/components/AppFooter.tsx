import React from 'react';
import { Platform } from 'react-native';
import { LAWAIH_TOKENS } from '../theme/tokens';

interface AppFooterProps {
  onNavigate: (path: string) => void;
}

// All legal and institutional links use the unified standalone document shell.
const DOCUMENT_LINKS: Array<{ label: string; path: string }> = [
  { label: 'About', path: '/about' },
  { label: 'Help', path: '/help' },
  { label: 'Methodology', path: '/methodology' },
  { label: 'Report', path: '/report' },
  { label: 'Privacy', path: '/privacy' },
  { label: 'Terms', path: '/terms' },
  { label: 'Copyright', path: '/dmca' },
  { label: 'Account Deletion', path: '/account-deletion' },
  { label: 'Credits', path: '/open-source' },
  { label: 'Support', path: '/support' },
  { label: 'Donate', path: '/donate' },
  { label: 'Contact', path: '/contact' },
];

export const AppFooter: React.FC<AppFooterProps> = ({ onNavigate: _onNavigate }) => {
  if (Platform.OS !== 'web') return null;

  return (
    <footer
      aria-label="Taffarus Footer"
      style={{
        backgroundColor: 'transparent',
        borderTop: 'none',
        padding: '28px 24px 36px',
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 16,
      }}
    >
      <nav
        aria-label="Footer navigation"
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: '8px 20px',
        }}
      >
        <a
          href="https://creator.taffarus.com/"
          target="_blank"
          rel="noopener noreferrer"
          className="encore-link-hover"
          style={{
            color: LAWAIH_TOKENS.textSubdued,
            fontSize: 13,
            fontWeight: 500,
            textDecoration: 'none',
          }}
        >
          Taffarus for Creators
        </a>

        {DOCUMENT_LINKS.map((link) => (
          <a
            key={link.path}
            href={link.path}
            className="encore-link-hover"
            style={{
              color: LAWAIH_TOKENS.textSubdued,
              fontSize: 13,
              fontWeight: 500,
              textDecoration: 'none',
            }}
          >
            {link.label}
          </a>
        ))}
      </nav>

      <span
        style={{
          color: LAWAIH_TOKENS.textSubdued,
          fontSize: 12,
        }}
      >
        © 2026 Taffarus
      </span>
    </footer>
  );
};
