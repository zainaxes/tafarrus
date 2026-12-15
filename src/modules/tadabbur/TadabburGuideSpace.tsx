import React, { useEffect, useRef, useState } from 'react';
import { Platform, View, Text } from 'react-native';
import { useLawaihGuide } from '../../context/LawaihGuideContext';
import { type TadabburColorScheme } from './tadabburState';
import { getResolvedPalette, LAWAIH_TOKENS } from '../../theme/tokens';

export interface TadabburGuideSpaceProps {
  theme: TadabburColorScheme;
}

const SANS_FONT = LAWAIH_TOKENS.fontSans;
const ARABIC_FONT = LAWAIH_TOKENS.fontArabic;
const BTN_TRANSITION = 'background-color 180ms cubic-bezier(0.2, 0, 0, 1), border-color 180ms cubic-bezier(0.2, 0, 0, 1), color 180ms cubic-bezier(0.2, 0, 0, 1), opacity 180ms cubic-bezier(0.2, 0, 0, 1)';

const QUICK_STARTERS = [
  'Explain Surah Al-Fatihah 1:5 per Khazain-ul-Irfan',
  'What are the Faraid of Wudu in Bahar-e-Shariat?',
  'Summarize Ayat-ul-Kursi (2:255) in Urdu',
];

export const TadabburGuideSpace: React.FC<TadabburGuideSpaceProps> = ({ theme }) => {
  const palette = getResolvedPalette(theme);
  const {
    messages,
    attachedContext,
    clearAttachedContext,
    isStreaming,
    sendMessage,
    stopStreaming,
    clearConversation,
  } = useLawaihGuide();

  const [draft, setDraft] = useState('');
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, isStreaming]);

  const submit = async () => {
    const text = draft.trim();
    if (!text || isStreaming) return;
    setDraft('');
    await sendMessage(text);
  };

  if (Platform.OS !== 'web') {
    return (
      <View style={{ flex: 1, backgroundColor: palette.bgCanvas, padding: 20 }}>
        <Text style={{ color: palette.textPrimary, fontSize: 16 }}>Taffarus Guide</Text>
      </View>
    );
  }

  return (
    <div
      data-testid="tadabbur-guide-space"
      style={{
        flex: 1,
        height: '100%',
        backgroundColor: palette.bgCanvas,
        color: palette.textPrimary,
        fontFamily: SANS_FONT,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        overflow: 'hidden',
      }}
    >
      {/* Messages Scroll Area */}
      <div
        style={{
          flex: 1,
          width: '100%',
          maxWidth: 740,
          overflowY: 'auto',
          padding: '28px 24px 20px',
          boxSizing: 'border-box',
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
        }}
      >
        {messages.length === 0 ? (
          <div
            style={{
              margin: 'auto 0',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 20,
              padding: '32px 0',
            }}
          >
            <div style={{ fontSize: 20, fontWeight: 600, letterSpacing: '-0.02em', color: palette.textPrimary }}>
              Taffarus Guide
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 8 }}>
              {QUICK_STARTERS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => void sendMessage(q)}
                  style={{
                    padding: '8px 12px',
                    borderRadius: 8,
                    border: `1px solid ${palette.borderSubtle}`,
                    backgroundColor: palette.bgSurface,
                    color: palette.textSecondary,
                    fontSize: 13,
                    cursor: 'pointer',
                    transition: BTN_TRANSITION,
                  }}
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <>
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button
                type="button"
                onClick={clearConversation}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: palette.textSubdued,
                  fontSize: 12,
                  cursor: 'pointer',
                  transition: BTN_TRANSITION,
                }}
              >
                Clear
              </button>
            </div>
            {messages.map((m) => {
              const isUser = m.role === 'user';
              return (
                <div
                  key={m.id}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: isUser ? 'flex-end' : 'flex-start',
                    gap: 8,
                  }}
                >
                  {m.context ? (
                    <div
                      style={{
                        maxWidth: '85%',
                        padding: '8px 12px',
                        borderRadius: 6,
                        border: `1px solid ${palette.borderSubtle}`,
                        backgroundColor: palette.bgSurface,
                        fontSize: 12,
                        color: palette.textSubdued,
                      }}
                    >
                      {m.context.label}
                    </div>
                  ) : null}
                  <div
                    dir="auto"
                    style={{
                      maxWidth: isUser ? '78%' : '100%',
                      padding: isUser ? '12px 16px' : '4px 0',
                      borderRadius: isUser ? 12 : 0,
                      backgroundColor: isUser ? palette.bgSurface : 'transparent',
                      border: isUser ? `1px solid ${palette.borderSubtle}` : 'none',
                      color: m.error ? palette.stateDanger : palette.textPrimary,
                      fontSize: 14,
                      lineHeight: 1.75,
                      whiteSpace: 'pre-wrap',
                      wordBreak: 'break-word',
                    }}
                  >
                    {m.text || (isStreaming && !isUser ? '…' : '')}
                  </div>
                </div>
              );
            })}
            <div ref={endRef} />
          </>
        )}
      </div>

      {/* Bottom Composer */}
      <div
        style={{
          width: '100%',
          maxWidth: 740,
          padding: '12px 24px 16px',
          boxSizing: 'border-box',
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
        }}
      >
        {attachedContext ? (
          <div
            data-testid="guide-space-context-chip"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              padding: '8px 12px',
              borderRadius: 8,
              backgroundColor: palette.bgSurface,
              border: `1px solid ${palette.borderStrong}`,
              fontSize: 12,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
              <span style={{ color: palette.textPrimary, fontWeight: 600, whiteSpace: 'nowrap' }}>
                {attachedContext.reference}
              </span>
              {attachedContext.arabic ? (
                <span
                  dir="rtl"
                  style={{
                    fontFamily: ARABIC_FONT,
                    fontSize: 16,
                    color: palette.textSecondary,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {attachedContext.arabic}
                </span>
              ) : null}
            </div>
            <button
              type="button"
              onClick={clearAttachedContext}
              aria-label="Remove context"
              style={{
                background: 'transparent',
                border: 'none',
                color: palette.textSubdued,
                fontSize: 16,
                cursor: 'pointer',
                padding: '4px 8px',
                transition: BTN_TRANSITION,
              }}
            >
              ×
            </button>
          </div>
        ) : null}

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '8px 8px 8px 16px',
            borderRadius: 12,
            backgroundColor: palette.bgSurface,
            border: `1px solid ${palette.borderStrong}`,
          }}
        >
          <input
            type="text"
            data-testid="guide-space-input"
            aria-label="Ask Taffarus Guide"
            autoComplete="off"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void submit();
              }
            }}
            placeholder="Ask in English, Urdu, or Roman Urdu…"
            style={{
              flex: 1,
              height: 36,
              border: 'none',
              background: 'transparent',
              color: palette.textPrimary,
              fontSize: 14,
            }}
          />
          {isStreaming ? (
            <button
              type="button"
              onClick={stopStreaming}
              style={{
                height: 32,
                padding: '0 12px',
                borderRadius: 6,
                border: `1px solid ${palette.borderStrong}`,
                backgroundColor: 'transparent',
                color: palette.textPrimary,
                fontSize: 12,
                fontWeight: 500,
                cursor: 'pointer',
                transition: BTN_TRANSITION,
              }}
            >
              Stop
            </button>
          ) : (
            <button
              type="button"
              data-testid="guide-space-send"
              disabled={!draft.trim()}
              onClick={() => void submit()}
              style={{
                height: 32,
                padding: '0 16px',
                borderRadius: 6,
                border: `1px solid ${palette.borderStrong}`,
                backgroundColor: draft.trim() ? palette.accentPrimary : 'transparent',
                color: draft.trim() ? palette.accentOnPrimary : palette.textSubdued,
                fontSize: 13,
                fontWeight: 600,
                opacity: draft.trim() ? 1 : 0.45,
                cursor: draft.trim() ? 'pointer' : 'not-allowed',
                transition: BTN_TRANSITION,
              }}
            >
              Send
            </button>
          )}
        </div>

        <div style={{ fontSize: 11, color: palette.textSubdued, textAlign: 'center' }}>
          Verified Sunni sources only · Consult a qualified Mufti for rulings.
        </div>
      </div>
    </div>
  );
};

export default TadabburGuideSpace;
