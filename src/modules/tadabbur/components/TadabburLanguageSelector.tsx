/**
 * Taffarus Tadabbur — One-Time 13-Language Onboarding Gate,
 * Header Switcher Modal, and Profile Reading Language Card.
 *
 * Grounded classical dark-charcoal aesthetic (#162424 / #141416),
 * Deep Ceramic Teal (#348888) hairline accents, antique ivory/gold typography.
 * Zero neon glows, zero generic SaaS glassmorphism.
 */

import React, { useEffect, useRef, useState } from 'react';
import { useTadabburLanguage } from '../../../context/TadabburLanguageContext';
import type { TadabburLanguageCode } from '../language/tadabburLanguageRegistry';
import type { TadabburColorScheme } from '../tadabburState';

function ClassicalCrestSvg({ stroke }: { stroke: string }) {
  return (
    <svg
      width="34"
      height="34"
      viewBox="0 0 36 36"
      fill="none"
      stroke={stroke}
      strokeWidth="1.2"
      aria-hidden="true"
    >
      <rect x="7" y="7" width="22" height="22" rx="1" />
      <rect
        x="7"
        y="7"
        width="22"
        height="22"
        rx="1"
        transform="rotate(45 18 18)"
      />
      <circle cx="18" cy="18" r="4.5" />
    </svg>
  );
}

export function GlobeOutlineSvg({ color, size = 14 }: { color: string; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9.5" />
      <path d="M2.5 12h19" />
      <path d="M12 2.5a14.5 14.5 0 0 1 0 19a14.5 14.5 0 0 1 0-19Z" />
    </svg>
  );
}

function CheckMarkSvg({ color }: { color: string }) {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth="2.3"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <polyline points="20 6 9 17 4 12" />
    </svg>
  );
}

export interface TadabburLanguageGateProps {
  theme: TadabburColorScheme;
  onComplete?: (code: TadabburLanguageCode) => void;
}

/**
 * Full-screen One-Time Onboarding Gate shown strictly on a user's very first entry
 * into Tadabbur before revealing the 6-Book Library Shelf.
 * Fades out cleanly in 200ms upon selection.
 */
export const TadabburLanguageGate: React.FC<TadabburLanguageGateProps> = ({
  theme,
  onComplete,
}) => {
  const { languages, language, dict, selectLanguage } = useTadabburLanguage();
  const [chosenCode, setChosenCode] = useState<TadabburLanguageCode | null>(null);
  const [fadingOut, setFadingOut] = useState<boolean>(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null && typeof window !== 'undefined') {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const isLight = theme === 'light';
  const canvasBg = isLight ? '#FAF9F6' : '#141416';
  const panelBg = isLight ? '#FFFFFF' : '#162424';
  const cardBg = isLight ? '#F7F5F0' : '#121E1E';
  const cardHoverBg = isLight ? '#EFECE4' : '#1B2D2D';
  const borderCol = isLight ? 'rgba(52, 136, 136, 0.25)' : 'rgba(52, 136, 136, 0.34)';
  const subtleBorder = isLight ? 'rgba(17, 18, 18, 0.10)' : 'rgba(255, 255, 255, 0.09)';
  const headingCol = isLight ? '#132020' : '#F2EFE9';
  const subtitleCol = isLight ? '#516060' : '#A6B6B6';
  const goldAccent = isLight ? '#9E7830' : '#C9AA6E';

  const handlePick = (code: TadabburLanguageCode) => {
    if (fadingOut) return;
    setChosenCode(code);
    setFadingOut(true);
    if (typeof window !== 'undefined') {
      timerRef.current = window.setTimeout(() => {
        selectLanguage(code);
        onComplete?.(code);
      }, 200);
    } else {
      selectLanguage(code);
      onComplete?.(code);
    }
  };

  return (
    <div
      data-testid="tadabbur-language-gate"
      data-fading={fadingOut ? 'true' : 'false'}
      className="tadabbur-lang-gate-root"
      style={{
        flex: 1,
        minHeight: 0,
        width: '100%',
        overflowY: 'auto',
        backgroundColor: canvasBg,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 'clamp(16px, 4vw, 36px) clamp(14px, 3vw, 24px)',
        boxSizing: 'border-box',
        opacity: fadingOut ? 0 : 1,
        transition: 'opacity 200ms ease-out',
      }}
    >
      <style>{`
        .tadabbur-lang-gate-panel {
          width: 100%;
          max-width: 780px;
          border-radius: 14px;
          padding: clamp(22px, 3.6vw, 36px) clamp(18px, 3.2vw, 32px);
          box-sizing: border-box;
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 22px;
        }
        .tadabbur-lang-gate-grid {
          width: 100%;
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 10px;
        }
        .tadabbur-lang-option-btn {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 4px;
          min-height: 70px;
          padding: 12px 10px;
          border-radius: 10px;
          cursor: pointer;
          text-align: center;
          transition: background-color 160ms ease, border-color 160ms ease, transform 160ms ease;
          box-sizing: border-box;
        }
        .tadabbur-lang-option-btn:hover {
          background-color: ${cardHoverBg} !important;
          border-color: rgba(52, 136, 136, 0.72) !important;
          transform: translateY(-2px);
        }
        .tadabbur-lang-option-btn:focus-visible {
          outline: 2px solid #348888;
          outline-offset: 2px;
        }
        @media (max-width: 640px) {
          .tadabbur-lang-gate-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 8px;
          }
          .tadabbur-lang-option-btn {
            min-height: 64px;
            padding: 10px 8px;
          }
        }
      `}</style>

      <div
        className="tadabbur-lang-gate-panel"
        style={{
          backgroundColor: panelBg,
          border: `1px solid ${borderCol}`,
          boxShadow: isLight
            ? '0 14px 36px rgba(17, 24, 24, 0.08)'
            : '0 22px 48px rgba(0, 0, 0, 0.42)',
        }}
      >
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 10,
            textAlign: 'center',
            maxWidth: 520,
          }}
        >
          <ClassicalCrestSvg stroke={goldAccent} />
          <h1
            style={{
              margin: 0,
              fontSize: 'clamp(20px, 2.8vw, 25px)',
              fontWeight: 700,
              letterSpacing: '-0.015em',
              color: headingCol,
              lineHeight: 1.25,
            }}
          >
            {dict.chooseReadingLanguage}
          </h1>
          <p
            style={{
              margin: 0,
              fontSize: 13.5,
              lineHeight: 1.5,
              color: subtitleCol,
            }}
          >
            {dict.chooseReadingLanguageSubtitle}
          </p>
        </div>

        <div
          role="listbox"
          aria-label={dict.readingLanguage}
          className="tadabbur-lang-gate-grid"
        >
          {languages.map((item) => {
            const isPicked = chosenCode ? chosenCode === item.code : language === item.code;
            return (
              <button
                key={item.code}
                type="button"
                role="option"
                aria-selected={isPicked}
                data-testid={`tadabbur-gate-lang-${item.code}`}
                onClick={() => handlePick(item.code)}
                className="tadabbur-lang-option-btn"
                style={{
                  backgroundColor: isPicked ? 'rgba(52, 136, 136, 0.16)' : cardBg,
                  border: isPicked
                    ? '1px solid #348888'
                    : `1px solid ${subtleBorder}`,
                }}
              >
                <span
                  dir={item.dir}
                  lang={item.code}
                  style={{
                    fontFamily: item.fontFamily,
                    fontSize: item.dir === 'rtl' ? 18 : 15,
                    fontWeight: 600,
                    color: headingCol,
                    lineHeight: item.script === 'nastaleeq' ? 1.55 : 1.25,
                  }}
                >
                  {item.nativeName}
                </span>
                <span
                  style={{
                    fontSize: 11.5,
                    color: subtitleCol,
                    letterSpacing: '0.01em',
                  }}
                >
                  {item.englishName}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export interface TadabburLanguageModalProps {
  open: boolean;
  theme: TadabburColorScheme;
  onClose: () => void;
}

/**
 * Clean 13-Language Switcher Modal triggered from the subtle header language pill.
 */
export const TadabburLanguageModal: React.FC<TadabburLanguageModalProps> = ({
  open,
  theme,
  onClose,
}) => {
  const { languages, language, dict, dir, selectLanguage } = useTadabburLanguage();

  useEffect(() => {
    if (!open || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const isLight = theme === 'light';
  const surfaceBg = isLight ? '#FFFFFF' : '#162424';
  const itemBg = isLight ? '#F7F5F0' : '#111D1D';
  const borderCol = isLight ? 'rgba(52, 136, 136, 0.28)' : 'rgba(52, 136, 136, 0.35)';
  const subtleBorder = isLight ? 'rgba(17, 18, 18, 0.10)' : 'rgba(255, 255, 255, 0.08)';
  const textPrimary = isLight ? '#132020' : '#F2EFE9';
  const textMuted = isLight ? '#586666' : '#9AA9A9';

  return (
    <div
      data-testid="tadabbur-lang-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={dict.changeLanguage}
      dir={dir}
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1400,
        backgroundColor: 'rgba(8, 12, 12, 0.72)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
        boxSizing: 'border-box',
      }}
    >
      <div
        data-testid="tadabbur-lang-modal"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: 520,
          maxHeight: '84vh',
          backgroundColor: surfaceBg,
          border: `1px solid ${borderCol}`,
          borderRadius: 14,
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          boxShadow: '0 24px 56px rgba(0, 0, 0, 0.48)',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '15px 18px',
            borderBottom: `1px solid ${subtleBorder}`,
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <GlobeOutlineSvg color="#348888" size={16} />
            <span style={{ fontSize: 15, fontWeight: 700, color: textPrimary }}>
              {dict.changeLanguage}
            </span>
          </div>
          <button
            type="button"
            data-testid="tadabbur-lang-modal-close"
            aria-label={dict.back}
            onClick={onClose}
            style={{
              height: 30,
              padding: '0 10px',
              borderRadius: 7,
              border: `1px solid ${subtleBorder}`,
              backgroundColor: 'transparent',
              color: textMuted,
              fontSize: 12,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            ✕
          </button>
        </div>

        <div
          style={{
            padding: 14,
            overflowY: 'auto',
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(146px, 1fr))',
            gap: 8,
          }}
        >
          {languages.map((item) => {
            const active = item.code === language;
            return (
              <button
                key={item.code}
                type="button"
                data-testid={`tadabbur-modal-lang-${item.code}`}
                onClick={() => {
                  selectLanguage(item.code);
                  onClose();
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  padding: '10px 12px',
                  borderRadius: 9,
                  backgroundColor: active ? 'rgba(52, 136, 136, 0.18)' : itemBg,
                  border: active ? '1px solid #348888' : `1px solid ${subtleBorder}`,
                  cursor: 'pointer',
                  textAlign: 'start',
                }}
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
                  <span
                    dir={item.dir}
                    lang={item.code}
                    style={{
                      fontFamily: item.fontFamily,
                      fontSize: item.dir === 'rtl' ? 16 : 14,
                      fontWeight: 600,
                      color: textPrimary,
                      lineHeight: item.script === 'nastaleeq' ? 1.5 : 1.25,
                    }}
                  >
                    {item.nativeName}
                  </span>
                  <span style={{ fontSize: 11.5, color: textMuted }}>
                    {item.englishName}
                  </span>
                </div>
                {active ? <CheckMarkSvg color="#348888" /> : null}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

/**
 * Reusable Reading Language Card mounted inside ProfilePage.tsx.
 * Bound to the exact same `useTadabburLanguage()` global store as the Tadabbur Hub and Settings.
 */
export const TadabburProfileLanguageCard: React.FC = () => {
  const { languages, language, languageMeta, selectLanguage } = useTadabburLanguage();

  return (
    <section
      data-testid="profile-reading-language-card"
      aria-label="Reading Language Preferences"
      style={{
        backgroundColor: '#141416',
        border: '1px solid rgba(52, 136, 136, 0.28)',
        borderRadius: 16,
        padding: 20,
        display: 'flex',
        flexDirection: 'column',
        gap: 14,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          flexWrap: 'wrap',
        }}
      >
        <div>
          <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: '#FFFFFF' }}>
            Tadabbur Reading Language
          </h2>
          <p style={{ margin: '4px 0 0', fontSize: 12.5, color: '#8E9696' }}>
            Applies across Quran, Ahadith, Fiqh, Ibadah, Names &amp; Books.
          </p>
        </div>
        <span
          data-testid="profile-reading-language-current"
          style={{
            padding: '4px 10px',
            borderRadius: 8,
            backgroundColor: 'rgba(52, 136, 136, 0.16)',
            border: '1px solid rgba(52, 136, 136, 0.45)',
            color: '#9ED4D4',
            fontSize: 12.5,
            fontWeight: 600,
          }}
        >
          {languageMeta.nativeName} · {languageMeta.englishName}
        </span>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(132px, 1fr))',
          gap: 8,
        }}
      >
        {languages.map((item) => {
          const active = item.code === language;
          return (
            <button
              key={item.code}
              type="button"
              data-testid={`profile-lang-option-${item.code}`}
              onClick={() => selectLanguage(item.code)}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 6,
                padding: '9px 11px',
                borderRadius: 9,
                backgroundColor: active ? 'rgba(52, 136, 136, 0.18)' : '#1B1D20',
                border: active
                  ? '1px solid #348888'
                  : '1px solid rgba(255,255,255,0.08)',
                cursor: 'pointer',
                textAlign: 'left',
              }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: 1, minWidth: 0 }}>
                <span
                  dir={item.dir}
                  lang={item.code}
                  style={{
                    fontFamily: item.fontFamily,
                    fontSize: item.dir === 'rtl' ? 15 : 13.5,
                    fontWeight: 600,
                    color: '#F4F4F5',
                    lineHeight: item.script === 'nastaleeq' ? 1.45 : 1.25,
                  }}
                >
                  {item.nativeName}
                </span>
                <span style={{ fontSize: 11, color: '#8E9696' }}>
                  {item.englishName}
                </span>
              </div>
              {active ? <CheckMarkSvg color="#348888" /> : null}
            </button>
          );
        })}
      </div>
    </section>
  );
};
