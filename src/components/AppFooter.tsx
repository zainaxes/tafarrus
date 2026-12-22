import React from 'react';
import { Platform } from 'react-native';
import { LAWAIH_TOKENS } from '../theme/tokens';

interface AppFooterProps {
  onNavigate: (path: string) => void;
}

interface FooterLink {
  label: string;
  href: string;
  external?: boolean;
}

interface FooterColumn {
  heading: string;
  links: FooterLink[];
}

const FOOTER_COLUMNS: FooterColumn[] = [
  {
    heading: 'Platform',
    links: [
      { label: 'About', href: '/about' },
      { label: 'Download App', href: '/download' },
      { label: 'Taffarus for Creators', href: 'https://creator.taffarus.com/', external: true },
      { label: 'Methodology', href: '/methodology' },
    ],
  },
  {
    heading: 'Support',
    links: [
      { label: 'Donate', href: '/donate' },
      { label: 'Support Policy', href: '/support' },
      { label: 'Help', href: '/help' },
      { label: 'Contact', href: '/contact' },
    ],
  },
  {
    heading: 'Trust',
    links: [
      { label: 'Report an Issue', href: '/report' },
      { label: 'Creator Guidelines', href: '/creator-guidelines' },
      { label: 'Credits', href: '/open-source' },
    ],
  },
  {
    heading: 'Legal',
    links: [
      { label: 'Privacy', href: '/privacy' },
      { label: 'Terms', href: '/terms' },
      { label: 'Copyright', href: '/dmca' },
      { label: 'Account Deletion', href: '/account-deletion' },
    ],
  },
];

export const AppFooter: React.FC<AppFooterProps> = ({ onNavigate: _onNavigate }) => {
  if (Platform.OS !== 'web') return null;

  return (
    <footer aria-label="Taffarus Footer" className="taffarus-app-footer">
      <style>{`
        .taffarus-app-footer {
          background: transparent;
          border-top: 1px solid ${LAWAIH_TOKENS.borderSubtle};
          margin-top: 24px;
          padding: 32px 24px 40px;
          box-sizing: border-box;
        }
        .taffarus-footer-grid {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 28px 24px;
          max-width: 1120px;
        }
        .taffarus-footer-heading {
          margin: 0 0 10px;
          color: ${LAWAIH_TOKENS.textPrimary};
          font-size: 12.5px;
          font-weight: 600;
          letter-spacing: 0.02em;
        }
        .taffarus-footer-list {
          list-style: none;
          margin: 0;
          padding: 0;
          display: flex;
          flex-direction: column;
          gap: 2px;
        }
        .taffarus-footer-link {
          display: inline-flex;
          align-items: center;
          min-height: 34px;
          color: ${LAWAIH_TOKENS.textSubdued};
          font-size: 13px;
          font-weight: 500;
          text-decoration: none;
          line-height: 1.35;
          transition: color 120ms ease;
        }
        .taffarus-footer-link:hover {
          color: ${LAWAIH_TOKENS.textPrimary};
          text-decoration: underline;
          text-underline-offset: 0.2em;
        }
        .taffarus-footer-link:focus-visible {
          outline: 2px solid ${LAWAIH_TOKENS.textPrimary};
          outline-offset: 2px;
          border-radius: 4px;
        }
        .taffarus-footer-bottom {
          margin-top: 28px;
          padding-top: 16px;
          border-top: 1px solid ${LAWAIH_TOKENS.borderSubtle};
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          justify-content: space-between;
          gap: 8px 16px;
          max-width: 1120px;
          color: ${LAWAIH_TOKENS.textSubdued};
          font-size: 12px;
        }
        @media (max-width: 900px) {
          .taffarus-footer-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 24px 20px;
          }
        }
        @media (max-width: 767px) {
          .taffarus-app-footer {
            padding: 28px 16px calc(156px + env(safe-area-inset-bottom, 0px));
          }
          .taffarus-footer-link {
            min-height: 40px;
          }
        }
      `}</style>

      <nav aria-label="Footer navigation" className="taffarus-footer-grid">
        {FOOTER_COLUMNS.map((col) => (
          <div key={col.heading}>
            <h2 className="taffarus-footer-heading">{col.heading}</h2>
            <ul className="taffarus-footer-list">
              {col.links.map((link) => (
                <li key={link.href}>
                  <a
                    href={link.href}
                    target={link.external ? '_blank' : undefined}
                    rel={link.external ? 'noopener noreferrer' : undefined}
                    className="taffarus-footer-link"
                  >
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>

      <div className="taffarus-footer-bottom">
        <span>© 2026 Taffarus</span>
        <span>Maintained by Zain Ul Abidin (ZainAxes)</span>
      </div>
    </footer>
  );
};
