import React, { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ENCORE } from '../constants/encoreTheme';
import { Z_INDEX } from '../theme/zIndex';
import { LAWAIH_TOKENS } from '../theme/tokens';
import { LawaihMarkSvg } from './encore/GlobalTopBar';
import {
  creatorSupabase,
  requestEmailOtp,
  signInWithGoogleOAuth,
  verifyEmailOtp,
} from '../services/creatorService';

interface AuthModalProps {
  visible: boolean;
  initialMode: 'signin' | 'signup';
  onClose: () => void;
  onAuthenticated?: () => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  visible,
  initialMode,
  onClose,
  onAuthenticated,
}) => {
  const [mode, setMode] = useState<'signin' | 'signup'>(initialMode);
  const [step, setStep] = useState<'email' | 'otp'>('email');
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    setMode(initialMode);
    setStep('email');
    setError(null);
    setInfo(null);
    setOtp('');
  }, [visible, initialMode]);

  useEffect(() => {
    if (!visible || Platform.OS !== 'web') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [visible, onClose]);

  if (!visible || Platform.OS !== 'web') return null;

  const isSignup = mode === 'signup';

  const handleGoogle = async () => {
    setError(null);
    setGoogleLoading(true);
    const res = await signInWithGoogleOAuth();
    if (res.error) {
      setError(res.error);
      setGoogleLoading(false);
    }
  };

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = email.trim().toLowerCase();
    if (!cleaned || !cleaned.includes('@')) {
      setError('Enter a valid email address.');
      return;
    }
    setError(null);
    setInfo(null);
    setLoading(true);
    const res = await requestEmailOtp(cleaned);
    setLoading(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    setStep('otp');
    setInfo(`Enter the 6-digit verification code sent to ${cleaned}.`);
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = otp.replace(/\s+/g, '');
    if (code.length < 6) {
      setError('Enter the 6-digit verification code.');
      return;
    }
    setError(null);
    setLoading(true);
    const res = await verifyEmailOtp(email, code);
    setLoading(false);
    if (res.error || !res.session) {
      setError(res.error || 'Invalid or expired code.');
      return;
    }
    await creatorSupabase.auth.getSession().catch(() => {});
    onAuthenticated?.();
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isSignup ? 'Create Account' : 'Sign In'}
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(0, 0, 0, 0.78)',
        zIndex: Z_INDEX.MODAL_CONTENT,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: 420,
          backgroundColor: ENCORE.bgBase,
          borderRadius: 14,
          border: `1px solid ${ENCORE.borderSubtle}`,
          padding: 24,
          boxShadow: '0 24px 48px rgba(0, 0, 0, 0.65)',
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <LawaihMarkSvg size={28} />
            <div>
              <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800, color: ENCORE.textPrimary }}>
                {isSignup ? 'Create Account' : 'Sign In'}
              </h2>
              <div style={{ fontSize: 12, color: ENCORE.textSecondary }}>
                {isSignup
                  ? 'Save likes, playlists, and reading progress across devices'
                  : 'Welcome back to Taffarus'}
              </div>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close sign in dialog"
            onClick={onClose}
            style={{
              width: 32,
              height: 32,
              borderRadius: '50%',
              border: 'none',
              backgroundColor: 'rgba(229,229,231,0.1)',
              color: ENCORE.textPrimary,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
          >
            <Ionicons name="close" size={18} color="currentColor" />
          </button>
        </div>

        <button
          type="button"
          onClick={handleGoogle}
          disabled={googleLoading}
          style={{
            height: 42,
            borderRadius: 9999,
            border: `1px solid ${ENCORE.borderSubtle}`,
            backgroundColor: '#FFFFFF',
            color: '#111111',
            fontSize: 13.5,
            fontWeight: 700,
            cursor: googleLoading ? 'wait' : 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
          }}
        >
          <Ionicons name="logo-google" size={17} color="#111111" />
          <span>{googleLoading ? 'Redirecting…' : 'Continue with Google'}</span>
        </button>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{ flex: 1, height: 1, backgroundColor: ENCORE.borderSubtle }} />
          <span style={{ fontSize: 11.5, color: ENCORE.textSubdued, fontWeight: 600 }}>OR EMAIL CODE</span>
          <div style={{ flex: 1, height: 1, backgroundColor: ENCORE.borderSubtle }} />
        </div>

        {error ? (
          <div
            role="alert"
            style={{
              padding: '10px 12px',
              borderRadius: 8,
              backgroundColor: 'rgba(248, 113, 113, 0.14)',
              border: '1px solid rgba(248, 113, 113, 0.35)',
              color: '#FCA5A5',
              fontSize: 12.5,
              lineHeight: 1.4,
            }}
          >
            {error}
          </div>
        ) : null}

        {info ? (
          <div
            style={{
              padding: '10px 12px',
              borderRadius: 8,
              backgroundColor: 'rgba(52, 136, 136, 0.14)',
              border: '1px solid rgba(52, 136, 136, 0.35)',
              color: '#8CD1D1',
              fontSize: 12.5,
              lineHeight: 1.4,
            }}
          >
            {info}
          </div>
        ) : null}

        {step === 'email' ? (
          <form onSubmit={handleSendOtp} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: ENCORE.textSecondary }}>Email address</span>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                autoFocus
                style={{
                  height: 40,
                  borderRadius: 8,
                  border: `1px solid ${ENCORE.borderSubtle}`,
                  backgroundColor: LAWAIH_TOKENS.bgCharcoal,
                  color: ENCORE.textPrimary,
                  padding: '0 12px',
                  fontSize: 13.5,
                }}
              />
            </label>
            <button
              type="submit"
              disabled={loading}
              style={{
                height: 42,
                borderRadius: 9999,
                border: 'none',
                backgroundColor: LAWAIH_TOKENS.accentPrimary,
                color: '#FFFFFF',
                fontSize: 13.5,
                fontWeight: 700,
                cursor: loading ? 'wait' : 'pointer',
              }}
            >
              {loading ? 'Sending code…' : isSignup ? 'Create Account with Email' : 'Continue with Email'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleVerifyOtp} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: ENCORE.textSecondary }}>Verification code</span>
              <input
                type="text"
                inputMode="numeric"
                required
                value={otp}
                onChange={(e) => setOtp(e.target.value)}
                placeholder="6-digit code"
                autoFocus
                style={{
                  height: 40,
                  borderRadius: 8,
                  border: `1px solid ${ENCORE.borderSubtle}`,
                  backgroundColor: LAWAIH_TOKENS.bgCharcoal,
                  color: ENCORE.textPrimary,
                  padding: '0 12px',
                  fontSize: 15,
                  letterSpacing: 3,
                }}
              />
            </label>
            <button
              type="submit"
              disabled={loading}
              style={{
                height: 42,
                borderRadius: 9999,
                border: 'none',
                backgroundColor: LAWAIH_TOKENS.accentPrimary,
                color: '#FFFFFF',
                fontSize: 13.5,
                fontWeight: 700,
                cursor: loading ? 'wait' : 'pointer',
              }}
            >
              {loading ? 'Verifying…' : 'Verify & Continue'}
            </button>
            <button
              type="button"
              onClick={() => {
                setStep('email');
                setOtp('');
                setError(null);
                setInfo(null);
              }}
              style={{
                background: 'transparent',
                border: 'none',
                color: ENCORE.textSecondary,
                fontSize: 12.5,
                cursor: 'pointer',
                textAlign: 'center',
              }}
            >
              Use a different email
            </button>
          </form>
        )}

        <div style={{ textAlign: 'center', fontSize: 12.5, color: ENCORE.textSecondary }}>
          {isSignup ? 'Already have an account? ' : 'New to Taffarus? '}
          <button
            type="button"
            onClick={() => {
              setMode(isSignup ? 'signin' : 'signup');
              setError(null);
            }}
            style={{
              background: 'transparent',
              border: 'none',
              color: LAWAIH_TOKENS.accentPrimaryHover,
              fontWeight: 700,
              fontSize: 12.5,
              cursor: 'pointer',
              padding: 0,
            }}
          >
            {isSignup ? 'Sign In' : 'Create Account'}
          </button>
        </div>
      </div>
    </div>
  );
};
