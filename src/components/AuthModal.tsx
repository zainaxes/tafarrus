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
  const [emailError, setEmailError] = useState<string | null>(null);
  const [otpError, setOtpError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const returnPathLabel =
    typeof window !== 'undefined'
      ? `${window.location.pathname}${window.location.search}` || '/'
      : '/';

  useEffect(() => {
    if (!visible) return;
    setMode(initialMode);
    setStep('email');
    setError(null);
    setEmailError(null);
    setOtpError(null);
    setGoogleLoading(false);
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
    setEmailError(null);
    setOtpError(null);
    setGoogleLoading(true);
    const returnUrl =
      typeof window !== 'undefined'
        ? `${window.location.origin}${window.location.pathname}${window.location.search}`
        : undefined;
    const res = await signInWithGoogleOAuth(returnUrl);
    if (res.error) {
      setError(res.error);
      setGoogleLoading(false);
    }
  };

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = email.trim().toLowerCase();
    if (!cleaned || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleaned)) {
      setEmailError('Enter a valid email address (for example name@domain.com).');
      return;
    }
    setEmailError(null);
    setError(null);
    setInfo(null);
    setLoading(true);
    const res = await requestEmailOtp(cleaned);
    setLoading(false);
    if (res.error) {
      setEmailError(res.error);
      return;
    }
    setStep('otp');
    setInfo(`Enter the 6-digit verification code sent to ${cleaned}.`);
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = otp.replace(/\s+/g, '');
    if (code.length < 6) {
      setOtpError('Enter the 6-digit verification code.');
      return;
    }
    setOtpError(null);
    setError(null);
    setLoading(true);
    const res = await verifyEmailOtp(email, code);
    setLoading(false);
    if (res.error || !res.session) {
      setOtpError(res.error || 'Invalid or expired code.');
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
      aria-label={isSignup ? 'Create account' : 'Sign in'}
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: ENCORE.bgOverlay,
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
          borderRadius: 16,
          border: `1px solid ${ENCORE.borderSubtle}`,
          padding: 24,
          boxShadow: ENCORE.shadowLg,
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <LawaihMarkSvg size={28} />
            <div>
              <h2 style={{ margin: 0, fontSize: 18, fontWeight: 600, color: ENCORE.textPrimary }}>
                {isSignup ? 'Create account' : 'Sign in'}
              </h2>
              <div style={{ fontSize: 12, color: ENCORE.textSecondary }}>
                {isSignup
                  ? 'Guest saves on this device stay preserved when signing in.'
                  : `Return to ${returnPathLabel} after sign-in · guest saves preserved`}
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
              backgroundColor: ENCORE.bgSurface,
              color: ENCORE.textPrimary,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
          >
            <Ionicons name="close" size={18} color="currentColor" aria-hidden={true} />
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
            backgroundColor: ENCORE.bgElevated,
            color: ENCORE.textPrimary,
            fontSize: 14,
            fontWeight: 600,
            opacity: googleLoading ? 0.5 : 1,
            cursor: googleLoading ? 'not-allowed' : 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
          }}
        >
          <Ionicons name="logo-google" size={17} color={ENCORE.textPrimary} aria-hidden={true} />
          <span>{googleLoading ? 'Redirecting…' : 'Continue with Google'}</span>
        </button>

        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ flex: 1, height: 1, backgroundColor: ENCORE.borderSubtle }} />
          <span style={{ fontSize: 12, color: ENCORE.textSubdued, fontWeight: 600 }}>Or email code</span>
          <div style={{ flex: 1, height: 1, backgroundColor: ENCORE.borderSubtle }} />
        </div>

        {error ? (
          <div
            role="alert"
            style={{
              padding: '12px',
              borderRadius: 8,
              backgroundColor: ENCORE.stateDangerSurface,
              border: `1px solid ${ENCORE.stateDanger}`,
              color: ENCORE.stateDanger,
              fontSize: 13,
              lineHeight: 1.4,
            }}
          >
            {error}
          </div>
        ) : null}

        {info ? (
          <div
            role="status"
            aria-live="polite"
            style={{
              padding: '12px',
              borderRadius: 8,
              backgroundColor: ENCORE.bgSurface,
              border: `1px solid ${ENCORE.borderStrong}`,
              color: ENCORE.textPrimary,
              fontSize: 13,
              lineHeight: 1.4,
            }}
          >
            {info}
          </div>
        ) : null}

        {step === 'email' ? (
          <form onSubmit={handleSendOtp} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: ENCORE.textSecondary }}>Email address</span>
              <input
                type="email"
                name="email"
                autoComplete="email"
                spellCheck={false}
                required
                aria-invalid={Boolean(emailError)}
                aria-describedby={emailError ? 'auth-email-error' : undefined}
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (emailError) setEmailError(null);
                }}
                placeholder="you@example.com"
                autoFocus
                style={{
                  height: 40,
                  borderRadius: 8,
                  border: `1px solid ${emailError ? ENCORE.stateDanger : ENCORE.borderSubtle}`,
                  backgroundColor: LAWAIH_TOKENS.bgCharcoal,
                  color: ENCORE.textPrimary,
                  padding: '0 12px',
                  fontSize: 14,
                }}
              />
              {emailError ? (
                <span id="auth-email-error" role="alert" style={{ fontSize: 12, color: ENCORE.stateDanger }}>
                  {emailError}
                </span>
              ) : null}
            </label>
            <button
              type="submit"
              disabled={loading}
              style={{
                height: 42,
                borderRadius: 9999,
                border: 'none',
                backgroundColor: LAWAIH_TOKENS.accentPrimary,
                color: LAWAIH_TOKENS.accentOnPrimary,
                fontSize: 14,
                fontWeight: 600,
                opacity: loading ? 0.5 : 1,
                cursor: loading ? 'not-allowed' : 'pointer',
              }}
            >
              {loading ? 'Sending code…' : isSignup ? 'Create account with email' : 'Continue with email'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleVerifyOtp} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: ENCORE.textSecondary }}>Verification code</span>
              <input
                type="text"
                name="otp"
                inputMode="numeric"
                autoComplete="one-time-code"
                spellCheck={false}
                required
                aria-invalid={Boolean(otpError)}
                aria-describedby={otpError ? 'auth-otp-error' : undefined}
                value={otp}
                onChange={(e) => {
                  setOtp(e.target.value);
                  if (otpError) setOtpError(null);
                }}
                placeholder="6-digit code"
                autoFocus
                style={{
                  height: 40,
                  borderRadius: 8,
                  border: `1px solid ${otpError ? ENCORE.stateDanger : ENCORE.borderSubtle}`,
                  backgroundColor: LAWAIH_TOKENS.bgCharcoal,
                  color: ENCORE.textPrimary,
                  padding: '0 12px',
                  fontSize: 16,
                  letterSpacing: 3,
                }}
              />
              {otpError ? (
                <span id="auth-otp-error" role="alert" style={{ fontSize: 12, color: ENCORE.stateDanger }}>
                  {otpError}
                </span>
              ) : null}
            </label>
            <button
              type="submit"
              disabled={loading}
              style={{
                height: 42,
                borderRadius: 9999,
                border: 'none',
                backgroundColor: LAWAIH_TOKENS.accentPrimary,
                color: LAWAIH_TOKENS.accentOnPrimary,
                fontSize: 14,
                fontWeight: 600,
                opacity: loading ? 0.5 : 1,
                cursor: loading ? 'not-allowed' : 'pointer',
              }}
            >
              {loading ? 'Verifying…' : 'Verify & continue'}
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
                fontSize: 13,
                cursor: 'pointer',
                textAlign: 'center',
              }}
            >
              Use a different email
            </button>
          </form>
        )}

        <div style={{ textAlign: 'center', fontSize: 13, color: ENCORE.textSecondary }}>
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
              fontWeight: 600,
              fontSize: 13,
              cursor: 'pointer',
              padding: 0,
            }}
          >
            {isSignup ? 'Sign in' : 'Create account'}
          </button>
        </div>
      </div>
    </div>
  );
};
