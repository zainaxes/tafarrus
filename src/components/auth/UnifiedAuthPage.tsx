import React, { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import type { Session } from '@supabase/supabase-js';
import {
  buildMainSiteHref,
  creatorSupabase,
  requestEmailOtp,
  requestPasswordResetOtp,
  signInWithEmailPassword,
  signInWithGoogleOAuth,
  updateAccountPassword,
  verifyEmailOtp,
  verifyPasswordResetOtp,
} from '../../services/creatorService';
import { MASCOT_NOISE_DATA_URI } from './noiseTexture';
import './unifiedAuth.css';

export type UnifiedAuthMode = 'login' | 'signup' | 'reset';

export interface UnifiedAuthPageProps {
  visible?: boolean;
  initialMode?: 'signin' | 'signup' | 'login' | 'reset';
  /** Optional redirect target for Google OAuth (web). Omit on Creator Portal to return to /dashboard. */
  googleRedirectTo?: string;
  /** Optional close handler (renders top-right close button and enables Escape key). */
  onClose?: () => void;
  /** Fired after real backend authentication (and password setup for signup/reset) completes. */
  onAuthenticated?: (session: Session | null) => void;
}

const REMEMBERED_EMAIL_KEY = 'taffarus-auth-remembered-email';
const MAIL_NS = 'http://www.w3.org/2000/svg';

type InternalMode = 'login' | 'signup' | 'reset' | 'setup' | 'otp';
type OtpPurpose = 'signup' | 'reset';
type OtpPhase = 'entry' | 'checking' | 'error' | 'verified';

const MODES_COPY: Record<Exclude<InternalMode, 'otp'>, [string, string, string, string, string]> = {
  login: ['Welcome back!', 'Please enter your details', 'Log in', "Don't have an account?", 'Sign Up'],
  signup: ['Create account', 'Enter your email to get started', 'Continue', 'Already have an account?', 'Log in'],
  reset: ['Reset password', 'Enter your account email', 'Send code', 'Remember your password?', 'Log in'],
  setup: ['Set your password', 'Choose a password for your account', 'Create account', 'Changed your mind?', 'Log in'],
};

const PETALS = [
  { color: '#d82d78', rowLeft: '8.33333%', arcX: '-116px', arcY: '27px', arcR: '-45deg', cx: '0px', cy: '14px', cr: '0deg' },
  { color: '#ac4ad9', rowLeft: '25.00000%', arcX: '-77px', arcY: '3px', arcR: '-30deg', cx: '41px', cy: '38px', cr: '60deg' },
  { color: '#9251e4', rowLeft: '41.66667%', arcX: '-29px', arcY: '-9px', arcR: '-12deg', cx: '41px', cy: '84px', cr: '120deg' },
  { color: '#7844db', rowLeft: '58.33333%', arcX: '21px', arcY: '-8px', arcR: '12deg', cx: '0px', cy: '108px', cr: '180deg' },
  { color: '#6543d8', rowLeft: '75.00000%', arcX: '68px', arcY: '5px', arcR: '30deg', cx: '-41px', cy: '85px', cr: '240deg' },
  { color: '#7844db', rowLeft: '91.66667%', arcX: '110px', arcY: '30px', arcR: '45deg', cx: '-41px', cy: '38px', cr: '300deg' },
] as const;

const lerpMail = (a: number, b: number, t: number) => a + (b - a) * t;
const unitMail = (n: number) => Math.min(1, Math.max(0, n));
const easeMail = (t: number) => {
  const u = unitMail(t);
  return u * u * (3 - 2 * u);
};
function mailColor(a: string, b: string, t: number): string {
  return (
    '#' +
    [0, 2, 4]
      .map((i) =>
        Math.round(lerpMail(parseInt(a.slice(i, i + 2), 16), parseInt(b.slice(i, i + 2), 16), unitMail(t)))
          .toString(16)
          .padStart(2, '0')
      )
      .join('')
  );
}

function readRememberedEmail(): string {
  try {
    return window.localStorage.getItem(REMEMBERED_EMAIL_KEY) || '';
  } catch {
    return '';
  }
}

function writeRememberedEmail(email: string, remember: boolean): void {
  try {
    if (remember && email) {
      window.localStorage.setItem(REMEMBERED_EMAIL_KEY, email);
    } else {
      window.localStorage.removeItem(REMEMBERED_EMAIL_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

function normalizeInitialMode(raw?: UnifiedAuthPageProps['initialMode']): 'login' | 'signup' | 'reset' {
  if (raw === 'signup') return 'signup';
  if (raw === 'reset') return 'reset';
  return 'login';
}

export const UnifiedAuthPage: React.FC<UnifiedAuthPageProps> = ({
  visible = true,
  initialMode = 'login',
  googleRedirectTo,
  onClose,
  onAuthenticated,
}) => {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  const onAuthenticatedRef = useRef(onAuthenticated);
  const googleRedirectToRef = useRef(googleRedirectTo);

  onCloseRef.current = onClose;
  onAuthenticatedRef.current = onAuthenticated;
  googleRedirectToRef.current = googleRedirectTo;

  useEffect(() => {
    if (!visible || Platform.OS !== 'web') return;
    const root = rootRef.current;
    if (!root) return;

    const prevTitle = document.title;
    const prevBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const bySel = <T extends Element>(sel: string): T => root.querySelector(sel) as T;
    const shell = bySel<HTMLElement>('.taff-auth-shell');
    const panel = bySel<HTMLElement>('.taff-auth-panel');
    const stage = bySel<SVGSVGElement>('[data-el="stage"]');
    const brand = bySel<HTMLElement>('[data-el="brand"]');
    const welcome = bySel<HTMLElement>('[data-el="welcome"]');
    const heading = bySel<HTMLElement>('[data-el="heading"]');
    const subtitle = bySel<HTMLElement>('[data-el="subtitle"]');
    const form = bySel<HTMLFormElement>('[data-el="form"]');
    const emailField = bySel<HTMLElement>('[data-el="emailField"]');
    const email = bySel<HTMLInputElement>('[data-el="email"]');
    const passwordField = bySel<HTMLElement>('[data-el="passwordField"]');
    const password = bySel<HTMLInputElement>('[data-el="password"]');
    const toggleBtn = bySel<HTMLButtonElement>('[data-el="toggle"]');
    const openEye = bySel<SVGGElement>('[data-el="openEye"]');
    const closedEye = bySel<SVGGElement>('[data-el="closedEye"]');
    const options = bySel<HTMLElement>('[data-el="options"]');
    const remember = bySel<HTMLInputElement>('[data-el="remember"]');
    const forgotBtn = bySel<HTMLButtonElement>('[data-el="forgot"]');
    const submitBtn = bySel<HTMLButtonElement>('[data-el="submit"]');
    const googleBtn = bySel<HTMLButtonElement>('[data-el="google"]');
    const googleText = bySel<HTMLElement>('[data-el="googleText"]');
    const status = bySel<HTMLElement>('[data-el="status"]');
    const foot = bySel<HTMLElement>('[data-el="foot"]');
    const footText = bySel<HTMLElement>('[data-el="footText"]');
    const switchBtn = bySel<HTMLButtonElement>('[data-el="switch"]');
    const legalNote = bySel<HTMLElement>('[data-el="legal"]');
    const otpView = bySel<HTMLElement>('[data-el="otpView"]');
    const otpBack = bySel<HTMLButtonElement>('[data-el="otpBack"]');
    const otpHeading = bySel<HTMLElement>('[data-el="otpHeading"]');
    const otpDetail = bySel<HTMLElement>('[data-el="otpDetail"]');
    const otpInputsWrap = bySel<HTMLElement>('[data-el="otpInputs"]');
    const otpBoxes = Array.from(otpInputsWrap.querySelectorAll('input'));
    const otpShapes = bySel<HTMLElement>('[data-el="otpShapes"]');
    const resendBtn = bySel<HTMLButtonElement>('[data-el="resend"]');
    const otpNext = bySel<HTMLButtonElement>('[data-el="otpNext"]');
    const mailArt = bySel<SVGSVGElement>('[data-el="mailArt"]');
    const successScreen = bySel<HTMLElement>('[data-el="successScreen"]');
    const successHeading = bySel<HTMLElement>('[data-el="successHeading"]');
    const successText = bySel<HTMLElement>('[data-el="successText"]');
    const successContinue = bySel<HTMLButtonElement>('[data-el="successContinue"]');

    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const compact = window.matchMedia('(max-width:740px),(max-aspect-ratio:4/5)');

    let disposed = false;
    let mode: InternalMode = normalizeInitialMode(initialMode);
    let revealed = false;
    let sad = false;
    let happy = false;
    let active = '';
    let typingUntil = 0;
    let mouse: { x: number; y: number } | null = null;
    let last = 0;
    let raf = 0;
    let blinkAt = performance.now() + 2400;
    let pendingEmail = '';
    let pendingSession: Session | null = null;
    let purpose: OtpPurpose = 'signup';
    let phase: OtpPhase = 'entry';
    let resendAt = 0;
    let otpEpoch = 0;
    let closingEpoch = 0;
    let busy = false;
    let otpTimer = 0;
    let swapTimer = 0;
    let verified = false;
    const activeOverlays = new Set<SVGSVGElement>();

    const resizeScene = () => {
      stage.setAttribute('viewBox', compact.matches ? '45 135 345 300' : '0 0 438 536');
    };
    resizeScene();

    const syncHasValue = (input: HTMLInputElement) => {
      input.closest('.taff-auth-field')?.classList.toggle('has-value', Boolean(input.value));
    };

    const savedEmail = readRememberedEmail();
    if (savedEmail) {
      email.value = savedEmail;
      remember.checked = true;
      syncHasValue(email);
    }

    const msg = (text: string, isError = false) => {
      status.textContent = text;
      status.classList.toggle('error', isError);
    };

    const setInvalid = (input: HTMLInputElement, on: boolean) => {
      input.setAttribute('aria-invalid', String(on));
      input.closest('.taff-auth-field')?.classList.toggle('invalid', on);
    };

    const clearError = () => {
      sad = false;
      setInvalid(email, false);
      setInvalid(password, false);
      msg('');
    };

    const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
    const mix = (a: number, b: number, t: number) => a + (b - a) * t;
    const svgEl = (id: string) => root.querySelector(`[data-svg="${id}"]`) as SVGElement;
    const setAttr = (id: string, k: string, v: string | number) => {
      const value = String(v);
      const el = svgEl(id);
      if (!el) return;
      if (el.getAttribute(k) !== value) el.setAttribute(k, value);
      if (k === 'd' && id.endsWith('Body')) {
        const tex = svgEl(id.replace('Body', 'Texture'));
        if (tex && tex.getAttribute('d') !== value) tex.setAttribute('d', value);
      }
    };
    const setPos = (id: string, x: number, y: number, angle = 0) =>
      setAttr(id, 'transform', `translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${angle.toFixed(2)})`);

    const state = {
      px: 0,
      pb: 0,
      pa: 0,
      pt: 0,
      mx: 0,
      my: 0,
      ma: 0,
      yx: 0,
      ya: 0,
      ox: 0,
      oy: 0,
      lookX: 0,
      lookY: 0,
      shy: 0,
      down: 0,
    };

    const bodyPath = (
      x: number,
      y: number,
      w: number,
      b: number,
      s: number,
      bend: number,
      r: number,
      angle: number
    ) => {
      const a = (angle * Math.PI) / 180;
      const tx = x + s;
      const ty = y;
      const lx = tx;
      const ly = ty;
      const rx = tx + w * Math.cos(a);
      const ry = ty + w * Math.sin(a);
      const h = b - y;
      return `M ${x} ${b} C ${x + bend} ${b - h * 0.35} ${lx + bend * 0.25} ${ly + h * 0.34} ${lx} ${ly + r} Q ${lx} ${ly} ${lx + r * Math.cos(a)} ${ly + r * Math.sin(a)} L ${rx - r * Math.cos(a)} ${ry - r * Math.sin(a)} Q ${rx} ${ry} ${rx} ${ry + r} C ${rx + bend * 0.25} ${ry + h * 0.34} ${x + w + bend} ${b - h * 0.35} ${x + w} ${b} Z`;
    };

    const setPupils = (id: string, x: number, y: number, base: number, limit: number) => {
      const dx = clamp(x, -1, 1) * limit;
      const dy = clamp(y, -1, 1) * limit;
      setAttr(`${id}Pupil1`, 'cx', -base + dx);
      setAttr(`${id}Pupil2`, 'cx', base + dx);
      setAttr(`${id}Pupil1`, 'cy', dy);
      setAttr(`${id}Pupil2`, 'cy', dy);
    };

    const toLocal = (x: number, y: number) => {
      const m = stage.getScreenCTM();
      if (!m) return null;
      return new DOMPoint(x, y).matrixTransform(m.inverse());
    };

    const render = (k: number, t: number) => {
      const pointer = mouse ? toLocal(mouse.x, mouse.y) : null;
      const focusing = active === 'email' || active === 'password' || active.startsWith('otp');
      const target = pointer || { x: focusing ? 500 : 216, y: focusing ? 245 : 240 };
      const right = clamp((target.x - 215) / 250, -1, 1);
      const vertical = clamp((target.y - 270) / 180, -1, 1);
      const privacy = revealed && mode !== 'reset' && !happy;
      const typing = t < typingUntil;
      const lean = happy ? 9 : privacy ? 0 : sad ? -18 : focusing ? 28 : right * 11;
      const goals = {
        px: lean + (typing && !privacy && !sad ? 15 : 0),
        pb: sad ? -35 : typing && !privacy ? -14 : 0,
        pa: sad ? 11 : typing && !privacy ? 24 : 0,
        pt: sad ? -7 : 0,
        mx: privacy ? 0 : sad ? 0 : lean * 0.87,
        my: privacy ? 4 : sad ? 40 : 0,
        ma: privacy ? 0 : typing && !sad ? -10 : 0,
        yx: privacy ? 0 : sad ? 0 : lean * 0.64,
        ya: privacy ? 0 : sad ? 0 : vertical * 12,
        ox: privacy ? -4 : Math.max(0, right) * 4,
        oy: privacy ? -8 : sad ? -4 : -Math.max(0, right) * 4,
        lookX: privacy ? -1 : right,
        lookY: privacy ? 0.6 : vertical,
        shy: privacy ? 1 : 0,
        down: sad ? 1 : 0,
      };
      (Object.keys(state) as Array<keyof typeof state>).forEach((n) => {
        state[n] = mix(state[n], goals[n], k);
      });
      const s = state;
      const top = 164 + s.pt;
      setAttr('purpleBody', 'd', bodyPath(147, top, 116, 410, s.px, s.pb, 13, s.pa));
      setPos(
        'purpleFace',
        218 + s.px + 10 * s.lookX,
        top + 17 + 12 * s.shy + 10 * s.down + 13 * s.lookY + s.pa * 0.94,
        s.pa
      );
      setPupils('purple', s.lookX, s.lookY, 17, 1.6);

      setAttr('pinkBody', 'd', bodyPath(227, 237 + s.my, 70, 410, s.mx, 0, 5, s.ma));
      setPos('pinkFace', 265 + s.mx + 7 * s.lookX, 253 + s.my + 43 * s.shy + 5 * s.lookY + s.ma * 0.6, s.ma);
      setPupils('pink', s.lookX, s.lookY, 9.5, 2.4);

      const y = 282;
      setAttr(
        'yellowBody',
        'd',
        `M279 410 C ${279 + s.yx * 0.45} 370 ${279 + s.yx} 340 ${279 + s.yx} 322 Q ${279 + s.yx} ${y} ${319 + s.yx} ${y} Q ${359 + s.yx} ${y} ${359 + s.yx} 322 C ${359 + s.yx} 355 360 389 359 410 Z`
      );
      setPos('yellowFace', 311 + s.yx + 9 * s.lookX, 312 + 7 * s.lookY + 4 * s.shy, s.ya + s.lookX * 5);
      setAttr(
        'yellowMouth',
        'd',
        happy
          ? 'M-5 12 Q4 27 15 12'
          : s.down > 0.45
            ? 'M-6 16 Q4 7 14 16'
            : s.shy > 0.5
              ? 'M-6 12 Q4 9 14 12'
              : focusing
                ? 'M0 12 Q4 10 8 12 Q12 20 4 20 Q-3 20 0 12'
                : 'M-5 12 Q4 20 14 12'
      );
      setAttr('yellowBrow', 'opacity', happy ? 0.3 : s.down > 0.45 ? 1 : 0.55);

      setAttr(
        'orangeBody',
        'd',
        `M ${70 + s.ox} 410 C ${77 + s.ox} ${357 + s.oy} ${107 + s.ox} ${317 + s.oy} ${166 + s.ox} ${317 + s.oy} C ${220 + s.ox} ${317 + s.oy} ${258 + s.ox} ${355 + s.oy} 262 410 Z`
      );
      setPos('orangeFace', 186 + 25 * s.lookX, 372 + 14 * s.lookY + s.oy + 10 * s.down, -s.lookX * 9);
      setAttr('orangeEyes', 'opacity', 1 - s.shy);
      setAttr('orangeClosed', 'opacity', s.shy);
      setAttr(
        'orangeMouth',
        'd',
        happy
          ? 'M-14 5 Q0 9 14 5 Q9 22 0 22 Q-9 22 -14 5Z'
          : s.down > 0.45
            ? 'M-7 13 Q0 5 7 13 L7 16 Q0 9 -7 16Z'
            : s.shy > 0.5
              ? 'M-5 8 A5 5 0 1 0 5 8 A5 5 0 1 0 -5 8'
              : focusing
                ? 'M-5 8 A5 5 0 1 0 5 8 A5 5 0 1 0 -5 8'
                : 'M-10 7 Q0 9 10 7 Q8 17 0 17 Q-8 17 -10 7Z'
      );
      setAttr(
        'purpleMouth',
        'd',
        happy
          ? 'M-11 10 Q0 26 11 10'
          : s.down > 0.45 || s.shy > 0.5
            ? 'M-7 15 Q0 8 7 15'
            : focusing
              ? 'M0 1 V18'
              : 'M-6 13 Q0 17 6 13'
      );

      let blink = 1;
      if (!media.matches) {
        const elapsed = t - blinkAt;
        if (elapsed >= 0 && elapsed < 170) blink = Math.max(0.08, Math.abs(elapsed - 85) / 85);
        if (elapsed >= 170) blinkAt = t + 2800 + Math.random() * 2600;
      }
      for (const id of ['purpleEyes', 'pinkEyes', 'yellowEyes', 'orangeEyes']) {
        setAttr(id, 'transform', `scale(1 ${blink})`);
      }
    };

    const showPassword = (show: boolean) => {
      revealed = show;
      password.type = show ? 'text' : 'password';
      toggleBtn.setAttribute('aria-pressed', String(show));
      toggleBtn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
      openEye.style.display = show ? 'none' : '';
      closedEye.style.display = show ? '' : 'none';
      if (media.matches) render(1, performance.now());
    };

    const animatePanel = () => {
      window.clearTimeout(swapTimer);
      panel.classList.remove('swap');
      void panel.offsetWidth;
      panel.classList.add('swap');
      swapTimer = window.setTimeout(() => panel.classList.remove('swap'), 400);
    };

    const clearOtp = () => {
      otpEpoch++;
      window.clearInterval(otpTimer);
      otpTimer = 0;
      otpView.hidden = true;
      (otpView as HTMLElement & { inert?: boolean }).inert = false;
      otpView.classList.remove('mail-arriving', 'mail-reveal');
      otpShapes.className = 'taff-auth-otp-shapes';
      otpBoxes.forEach((b) => {
        b.value = '';
        b.disabled = false;
        b.classList.remove('filled');
      });
    };

    const delay = (ms: number) =>
      new Promise<void>((resolve) =>
        window.setTimeout(resolve, media.matches ? Math.min(ms, 30) : ms)
      );

    const setMode = (
      next: Exclude<InternalMode, 'otp'>,
      { focus = true, preserve = false }: { focus?: boolean; preserve?: boolean } = {}
    ) => {
      clearOtp();
      mode = next;
      happy = false;
      busy = false;
      form.dataset.mode = next;
      const [h, s, b, f, a] = MODES_COPY[next];
      welcome.hidden = false;
      form.hidden = false;
      foot.hidden = false;
      legalNote.hidden = next === 'setup';
      heading.textContent = h;
      subtitle.textContent =
        next === 'setup' && purpose === 'reset' ? 'Choose a new password for your account' : s;
      submitBtn.textContent = next === 'setup' && purpose === 'reset' ? 'Save password' : b;
      submitBtn.disabled = false;
      footText.textContent = f;
      switchBtn.textContent = a;
      emailField.hidden = next === 'setup';
      email.required = next !== 'setup';
      passwordField.hidden = !['login', 'setup'].includes(next);
      options.hidden = next !== 'login';
      googleBtn.hidden = !['login', 'signup'].includes(next);
      googleBtn.disabled = false;
      googleText.textContent = next === 'signup' ? 'Sign up with Google' : 'Log in with Google';
      password.required = ['login', 'setup'].includes(next);
      password.autocomplete = next === 'setup' ? 'new-password' : 'current-password';
      password.value = '';
      syncHasValue(email);
      syncHasValue(password);
      showPassword(false);
      clearError();
      if (next !== 'setup') {
        verified = false;
        if (!preserve) {
          pendingEmail = '';
          pendingSession = null;
        }
      }
      if (focus) {
        (next === 'setup' ? password : email).focus({ preventScroll: true });
      }
      document.title = `${h} · Taffarus`;
      animatePanel();
    };

    const setOtpPhase = (next: OtpPhase, detail: string) => {
      phase = next;
      otpView.dataset.phase = next;
      const titles: Record<OtpPhase, string> = {
        entry: 'Check your email',
        checking: 'Checking your code',
        error: "Let's try again",
        verified: "You're verified",
      };
      otpHeading.textContent = titles[next];
      otpDetail.textContent = detail;
      otpNext.hidden = next !== 'verified';
      otpBoxes.forEach((b) => {
        b.disabled = next === 'checking' || next === 'verified';
        b.setAttribute('aria-invalid', String(next === 'error'));
      });
      otpBack.disabled = next === 'verified';
    };

    const updateResend = () => {
      const n = Math.max(0, Math.ceil((resendAt - Date.now()) / 1000));
      resendBtn.disabled = n > 0 || phase === 'checking' || phase === 'verified';
      resendBtn.textContent = n > 0 ? `Resend in ${n}s` : 'Resend';
    };

    const showOtpEntry = (focus = true) => {
      resendAt = Date.now() + 60_000;
      otpBoxes.forEach((b) => {
        b.value = '';
        b.classList.remove('filled');
      });
      sad = false;
      setOtpPhase('entry', `Enter the 6-digit code sent to ${pendingEmail}.`);
      updateResend();
      if (focus) otpBoxes[0].focus({ preventScroll: true });
    };

    const foldMail = (source: { x: number; y: number; width: number; height: number }, target: DOMRect, addr: string) => {
      const svg = document.createElementNS(MAIL_NS, 'svg');
      svg.setAttribute('class', 'taff-mail-fold-overlay');
      svg.setAttribute('viewBox', '0 0 100 78');
      svg.setAttribute('preserveAspectRatio', 'none');
      svg.setAttribute('aria-hidden', 'true');
      const shortAddr = addr.length > 30 ? `${addr.slice(0, 28)}…` : addr;
      const escapedAddr = shortAddr
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
      svg.innerHTML = `<rect data-part="body" x="3" y="10" width="94" height="64" rx="7"/><g data-part="letter"><path d="M21 26 H79 M21 40 H79" stroke="#b9b9bf" stroke-width=".45" fill="none"/><text data-part="address" x="21" y="35" font-family="Segoe UI, sans-serif" font-size="4.7" fill="#303139">${escapedAddr}</text><rect x="21" y="49" width="58" height="12" rx="6" fill="#191a1e"/><text x="50" y="56.7" text-anchor="middle" fill="white" font-size="4" font-family="Segoe UI, sans-serif">Continue</text></g><path data-part="left"/><path data-part="right"/><path data-part="bottom"/><path data-part="top"/><path data-part="crease" fill="none" stroke="#b89cf1" stroke-width="1.2" stroke-linejoin="round"/><g data-part="seal"><circle cx="50" cy="44" r="11" fill="#f8cf41"/><path d="M45 44 L49 48 L56 40" stroke="#191a1e" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></g>`;
      const q = (n: string) => svg.querySelector(`[data-part="${n}"]`) as SVGElement;
      const body = q('body');
      const letter = q('letter');
      const left = q('left');
      const right = q('right');
      const bottom = q('bottom');
      const top = q('top');
      const crease = q('crease');
      const seal = q('seal');
      document.body.append(svg);
      activeOverlays.add(svg);

      const paint = (t: number) => {
        const travel = easeMail((t - 0.1) / 0.9);
        const fold = easeMail((t - 0.06) / 0.69);
        const side = easeMail((t - 0.04) / 0.53);
        const base = easeMail((t - 0.17) / 0.55);
        const lid = easeMail((t - 0.3) / 0.55);
        const colour = easeMail((t - 0.13) / 0.58);
        const midX = lerpMail(source.x + source.width / 2, target.x + target.width / 2, travel);
        const midY = lerpMail(source.y + source.height / 2, target.y + target.height / 2, travel);
        const w = lerpMail(source.width, target.width, travel);
        const h = lerpMail(source.height, target.height, travel);
        Object.assign(svg.style, {
          left: `${midX - w / 2}px`,
          top: `${midY - h / 2}px`,
          width: `${w}px`,
          height: `${h}px`,
        });
        body.setAttribute('fill', mailColor('f5f5f5', '7844db', colour));
        body.setAttribute('rx', String(lerpMail(3, 7, fold)));
        const lx = lerpMail(-23, 50, side);
        const rx = lerpMail(123, 50, side);
        const by = lerpMail(102, 42, base);
        const ty = lerpMail(-26, 45, lid);
        left.setAttribute('d', `M3 14 L${lx} 44 L3 70Z`);
        right.setAttribute('d', `M97 14 L${rx} 44 L97 70Z`);
        bottom.setAttribute('d', `M6 71 L50 ${by} L94 71 Q93 74 90 74 H10 Q7 74 6 71Z`);
        top.setAttribute('d', `M4 14 Q4 10 10 10 H90 Q96 10 96 14 L50 ${ty}Z`);
        left.setAttribute('fill', mailColor('eeeeef', '7540d5', side));
        right.setAttribute('fill', mailColor('e7e7e9', '7540d5', side));
        bottom.setAttribute('fill', mailColor('e9e9eb', '8d58e5', base));
        top.setAttribute('fill', mailColor('f3f3f4', 'a67bef', lid));
        letter.setAttribute('opacity', String(1 - easeMail(t / 0.28)));
        crease.setAttribute('d', `M4 14 L50 ${ty} L96 14`);
        crease.setAttribute('opacity', String(easeMail((t - 0.43) / 0.4)));
        seal.setAttribute('opacity', String(easeMail((t - 0.71) / 0.25)));
        svg.style.opacity = String(easeMail(t / 0.12));
      };
      paint(0);
      return new Promise<SVGSVGElement>((resolve) => {
        let first: number | undefined;
        const frame = (now: number) => {
          if (disposed) {
            svg.remove();
            activeOverlays.delete(svg);
            resolve(svg);
            return;
          }
          if (first === undefined) first = now;
          const t = unitMail((now - first) / 640);
          paint(t);
          if (t < 1) {
            window.requestAnimationFrame(frame);
          } else {
            resolve(svg);
          }
        };
        window.requestAnimationFrame(frame);
      });
    };

    const beginOtp = async (addr: string, why: OtpPurpose) => {
      if (busy) return;
      busy = true;
      clearOtp();
      pendingEmail = addr;
      purpose = why;
      verified = false;
      pendingSession = null;
      active = '';
      const token = otpEpoch;
      const oldBrand = brand.getBoundingClientRect();
      const sourceRect = form.getBoundingClientRect();
      const source = {
        x: sourceRect.x + sourceRect.width * 0.12,
        y: sourceRect.y + sourceRect.height * 0.05,
        width: sourceRect.width * 0.76,
        height: Math.max(70, sourceRect.height * 0.64),
      };
      const reduced = media.matches;
      (document.activeElement as HTMLElement | null)?.blur?.();
      window.clearTimeout(swapTimer);
      panel.classList.remove('swap');
      (form as HTMLElement & { inert?: boolean }).inert = true;
      (foot as HTMLElement & { inert?: boolean }).inert = true;
      if (!reduced) {
        panel.classList.add('mail-leaving');
        await delay(125);
      }
      if (disposed || token !== otpEpoch) {
        panel.classList.remove('mail-leaving');
        (form as HTMLElement & { inert?: boolean }).inert = false;
        (foot as HTMLElement & { inert?: boolean }).inert = false;
        busy = false;
        return;
      }
      mode = 'otp';
      welcome.hidden = true;
      form.hidden = true;
      foot.hidden = true;
      legalNote.hidden = true;
      panel.classList.remove('mail-leaving');
      (form as HTMLElement & { inert?: boolean }).inert = false;
      (foot as HTMLElement & { inert?: boolean }).inert = false;

      otpView.classList.remove('mail-reveal');
      otpView.classList.toggle('mail-arriving', !reduced);
      (otpView as HTMLElement & { inert?: boolean }).inert = !reduced;
      otpView.hidden = false;
      setOtpPhase('entry', '');
      showOtpEntry(false);
      otpTimer = window.setInterval(updateResend, 500);
      document.title = 'Verify email · Taffarus';

      if (!reduced) {
        const newBrand = brand.getBoundingClientRect();
        const target = mailArt.getBoundingClientRect();
        brand.animate(
          [
            { transform: `translate(${oldBrand.x - newBrand.x}px,${oldBrand.y - newBrand.y}px)` },
            { transform: 'translate(0,0)' },
          ],
          { duration: 440, easing: 'cubic-bezier(.2,.7,.2,1)' }
        );
        const overlay = await foldMail(source, target, addr);
        overlay.remove();
        activeOverlays.delete(overlay);
      }
      if (disposed || token !== otpEpoch) return;
      otpView.classList.remove('mail-arriving');
      if (!reduced) {
        otpView.classList.add('mail-reveal');
        await delay(450);
        otpView.classList.remove('mail-reveal');
      }
      if (disposed || token !== otpEpoch) return;
      (otpView as HTMLElement & { inert?: boolean }).inert = false;
      busy = false;
      otpBoxes[0].focus({ preventScroll: true });
    };

    const finish = async (addr: string, title: string, session: Session | null) => {
      if (busy) return;
      busy = true;
      const token = ++closingEpoch;
      pendingSession = session;
      showPassword(false);
      password.value = '';
      syncHasValue(password);
      sad = false;
      happy = true;
      active = '';
      shell.classList.add('happy');
      submitBtn.textContent = 'Success!';
      submitBtn.disabled = true;
      (form as HTMLElement & { inert?: boolean }).inert = true;
      (foot as HTMLElement & { inert?: boolean }).inert = true;
      msg('Signed in successfully.');
      if (media.matches) render(1, performance.now());
      await delay(500);
      if (disposed || token !== closingEpoch) return;
      shell.classList.add('closing');
      await delay(850);
      if (disposed || token !== closingEpoch) return;
      successHeading.textContent = title;
      successText.textContent = addr;
      successScreen.hidden = false;
      (shell as HTMLElement & { inert?: boolean }).inert = true;
      shell.setAttribute('aria-hidden', 'true');
      successContinue.disabled = false;
      successContinue.focus({ preventScroll: true });
    };

    const onSuccessContinueClick = async () => {
      if (successContinue.disabled) return;
      successContinue.disabled = true;
      let resolvedSession = pendingSession;
      if (!resolvedSession) {
        const res = await creatorSupabase.auth.getSession().catch(() => null);
        resolvedSession = res?.data?.session ?? null;
      }
      onAuthenticatedRef.current?.(resolvedSession);
    };

    const checkOtp = async () => {
      if (busy || !['entry', 'error'].includes(phase)) return;
      const code = otpBoxes.map((b) => b.value).join('');
      if (code.length !== 6) return;
      const token = ++otpEpoch;
      (document.activeElement as HTMLElement | null)?.blur?.();
      setOtpPhase('checking', 'Please wait a moment.');
      otpShapes.className = 'taff-auth-otp-shapes';
      await delay(90);
      if (disposed || token !== otpEpoch) return;
      otpShapes.classList.add('arc');

      const verifyPromise =
        purpose === 'reset'
          ? verifyPasswordResetOtp(pendingEmail, code)
          : verifyEmailOtp(pendingEmail, code);

      await delay(370);
      if (disposed || token !== otpEpoch) return;
      otpShapes.classList.replace('arc', 'spin');

      const [res] = await Promise.all([verifyPromise, delay(1050)]);
      if (disposed || token !== otpEpoch) return;
      otpShapes.className = 'taff-auth-otp-shapes arc';

      if (!res.error && res.session) {
        verified = true;
        pendingSession = res.session;
        happy = true;
        sad = false;
        setOtpPhase(
          'verified',
          purpose === 'reset' ? 'You can now set a new password.' : 'Your email has been verified.'
        );
        otpNext.textContent = purpose === 'reset' ? 'Set new password' : 'Continue';
        otpNext.focus({ preventScroll: true });
        if (media.matches) render(1, performance.now());
      } else {
        await delay(400);
        if (disposed || token !== otpEpoch) return;
        sad = true;
        setOtpPhase('error', res.error || 'That code is incorrect or expired. Try again.');
        otpBoxes[0].focus({ preventScroll: true });
        otpBoxes[0].select();
        if (media.matches) render(1, performance.now());
      }
      updateResend();
    };

    const fillOtp = (startIdx: number, raw: string) => {
      if (busy || !['entry', 'error'].includes(phase)) return;
      let idx = startIdx;
      if (phase === 'error') {
        sad = false;
        otpBoxes.forEach((b) => {
          b.value = '';
          b.classList.remove('filled');
        });
        idx = 0;
        setOtpPhase('entry', `Enter the 6-digit code sent to ${pendingEmail}.`);
      }
      const digits = raw.replace(/[^0-9]/g, '');
      if (!digits) {
        otpBoxes[idx].value = '';
        otpBoxes[idx].classList.remove('filled');
        return;
      }
      if (digits.length >= 6) idx = 0;
      for (let j = 0; j < digits.length && idx + j < 6; j++) {
        otpBoxes[idx + j].value = digits[j];
        otpBoxes[idx + j].classList.add('filled');
      }
      const nextIdx = Math.min(idx + digits.length, 5);
      otpBoxes[nextIdx].focus({ preventScroll: true });
      if (otpBoxes.every((b) => b.value.length === 1)) {
        void checkOtp();
      }
    };

    // Event bindings
    const onToggleClick = () => {
      const start = password.selectionStart;
      const end = password.selectionEnd;
      showPassword(!revealed);
      if (start !== null) {
        try {
          password.setSelectionRange(start, end);
        } catch {
          // ignore
        }
      }
    };
    const onForgotClick = () => setMode('reset');
    const onSwitchClick = () => setMode(mode === 'login' ? 'signup' : 'login');
    const onOtpBackClick = () => {
      if (busy || phase === 'verified') return;
      email.value = pendingEmail;
      syncHasValue(email);
      setMode(purpose, { preserve: true });
    };
    const onResendClick = async () => {
      if (Date.now() < resendAt || phase === 'checking' || phase === 'verified') return;
      resendBtn.disabled = true;
      resendBtn.textContent = 'Sending…';
      const res =
        purpose === 'reset'
          ? await requestPasswordResetOtp(pendingEmail)
          : await requestEmailOtp(pendingEmail);
      if (disposed) return;
      if (res.error) {
        sad = true;
        setOtpPhase('error', res.error);
        updateResend();
        return;
      }
      otpEpoch++;
      showOtpEntry(true);
    };
    const onOtpNextClick = () => {
      if (phase !== 'verified' || !verified) return;
      setMode('setup');
    };

    const onGoogleClick = async () => {
      if (busy) return;
      clearError();
      googleBtn.disabled = true;
      googleText.textContent = 'Connecting to Google…';
      const res = await signInWithGoogleOAuth(googleRedirectToRef.current);
      if (disposed) return;
      if (res.error) {
        sad = true;
        msg(res.error, true);
        googleBtn.disabled = false;
        googleText.textContent = mode === 'signup' ? 'Sign up with Google' : 'Log in with Google';
      }
    };

    const onFormSubmit = async (e: Event) => {
      e.preventDefault();
      if (busy) return;
      clearError();
      const addr = email.value.trim().toLowerCase();

      if (mode !== 'setup' && (!addr || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(addr))) {
        setInvalid(email, true);
        sad = true;
        msg('Enter a valid email address.', true);
        email.focus();
        return;
      }

      if (mode === 'login') {
        if (!password.value) {
          setInvalid(password, true);
          sad = true;
          msg('Enter your password.', true);
          password.focus();
          return;
        }
        busy = true;
        submitBtn.disabled = true;
        submitBtn.textContent = 'Signing in…';
        const res = await signInWithEmailPassword(addr, password.value);
        if (disposed) return;
        if (res.error || !res.session) {
          busy = false;
          submitBtn.disabled = false;
          submitBtn.textContent = 'Log in';
          sad = true;
          setInvalid(password, true);
          msg(res.error || 'Incorrect email or password. Please try again.', true);
          password.focus();
          return;
        }
        writeRememberedEmail(addr, remember.checked);
        busy = false;
        await finish(addr, 'Welcome back!', res.session);
      } else if (mode === 'signup') {
        busy = true;
        submitBtn.disabled = true;
        submitBtn.textContent = 'Sending code…';
        const res = await requestEmailOtp(addr);
        if (disposed) return;
        busy = false;
        submitBtn.disabled = false;
        submitBtn.textContent = 'Continue';
        if (res.error) {
          sad = true;
          setInvalid(email, true);
          msg(res.error, true);
          email.focus();
          return;
        }
        await beginOtp(addr, 'signup');
      } else if (mode === 'reset') {
        busy = true;
        submitBtn.disabled = true;
        submitBtn.textContent = 'Sending code…';
        const res = await requestPasswordResetOtp(addr);
        if (disposed) return;
        busy = false;
        submitBtn.disabled = false;
        submitBtn.textContent = 'Send code';
        if (res.error) {
          sad = true;
          setInvalid(email, true);
          msg(res.error, true);
          email.focus();
          return;
        }
        await beginOtp(addr, 'reset');
      } else if (mode === 'setup') {
        if (!verified || !pendingEmail) {
          setMode('login');
          return;
        }
        if (password.value.length < 8) {
          setInvalid(password, true);
          sad = true;
          msg('Use at least 8 characters.', true);
          password.focus();
          return;
        }
        busy = true;
        submitBtn.disabled = true;
        submitBtn.textContent = purpose === 'reset' ? 'Saving…' : 'Creating account…';
        const res = await updateAccountPassword(password.value);
        if (disposed) return;
        if (res.error) {
          busy = false;
          submitBtn.disabled = false;
          submitBtn.textContent = purpose === 'reset' ? 'Save password' : 'Create account';
          sad = true;
          setInvalid(password, true);
          msg(res.error, true);
          password.focus();
          return;
        }
        const finalEmail = pendingEmail;
        const finalSession = res.session || pendingSession;
        verified = false;
        pendingSession = null;
        busy = false;
        await finish(
          finalEmail,
          purpose === 'reset' ? 'Password updated!' : 'Welcome to Taffarus!',
          finalSession
        );
      }
    };

    toggleBtn.addEventListener('click', onToggleClick);
    forgotBtn.addEventListener('click', onForgotClick);
    switchBtn.addEventListener('click', onSwitchClick);
    otpBack.addEventListener('click', onOtpBackClick);
    resendBtn.addEventListener('click', onResendClick);
    otpNext.addEventListener('click', onOtpNextClick);
    googleBtn.addEventListener('click', onGoogleClick);
    successContinue.addEventListener('click', onSuccessContinueClick);
    form.addEventListener('submit', onFormSubmit);

    const inputCleanup: Array<() => void> = [];
    for (const input of [email, password, ...otpBoxes]) {
      const id = input.dataset.el || input.id;
      const onFocus = () => {
        active = id;
      };
      const onBlur = () => {
        if (active === id) active = '';
      };
      const onInput = () => {
        if (!id.startsWith('otp')) {
          syncHasValue(input);
          clearError();
        }
        typingUntil = performance.now() + 450;
      };
      input.addEventListener('focus', onFocus);
      input.addEventListener('blur', onBlur);
      input.addEventListener('input', onInput);
      inputCleanup.push(() => {
        input.removeEventListener('focus', onFocus);
        input.removeEventListener('blur', onBlur);
        input.removeEventListener('input', onInput);
      });
    }

    otpBoxes.forEach((b, i) => {
      b.style.setProperty('--taff-digit-order', String(i));
      const onInput = () => fillOtp(i, b.value);
      const onPaste = (e: ClipboardEvent) => {
        e.preventDefault();
        fillOtp(i, e.clipboardData?.getData('text') || '');
      };
      const onKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Backspace' && !b.value && i > 0) {
          e.preventDefault();
          otpBoxes[i - 1].value = '';
          otpBoxes[i - 1].classList.remove('filled');
          otpBoxes[i - 1].focus();
        }
        if (e.key === 'ArrowLeft' && i > 0) {
          e.preventDefault();
          otpBoxes[i - 1].focus();
        }
        if (e.key === 'ArrowRight' && i < 5) {
          e.preventDefault();
          otpBoxes[i + 1].focus();
        }
        if (e.key === 'Enter' && otpBoxes.every((x) => x.value)) {
          void checkOtp();
        }
      };
      const onFocus = () => b.select();
      b.addEventListener('input', onInput);
      b.addEventListener('paste', onPaste);
      b.addEventListener('keydown', onKeyDown);
      b.addEventListener('focus', onFocus);
      inputCleanup.push(() => {
        b.removeEventListener('input', onInput);
        b.removeEventListener('paste', onPaste);
        b.removeEventListener('keydown', onKeyDown);
        b.removeEventListener('focus', onFocus);
      });
    });

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch' || media.matches) return;
      mouse = { x: e.clientX, y: e.clientY };
    };
    const onPointerLeave = () => {
      mouse = null;
    };
    const onWindowBlur = () => {
      mouse = null;
    };
    const onKeyGlobal = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && onCloseRef.current && !shell.classList.contains('closing')) {
        onCloseRef.current();
      }
    };

    const tick = (t: number) => {
      const dt = last ? Math.min(t - last, 50) : 16;
      last = t;
      render(media.matches ? 1 : 1 - Math.exp(-dt / 105), t);
      raf = window.requestAnimationFrame(tick);
    };
    const start = () => {
      if (!raf && !media.matches && !disposed) {
        last = 0;
        raf = window.requestAnimationFrame(tick);
      }
    };
    const stop = () => {
      if (raf) {
        window.cancelAnimationFrame(raf);
        raf = 0;
      }
    };
    const reducedRender = () => {
      if (media.matches) {
        mouse = null;
        render(1, performance.now());
      }
    };
    const onMediaChange = () => {
      if (media.matches) {
        stop();
        reducedRender();
      } else {
        start();
      }
    };
    const onVisibility = () => {
      if (document.hidden) stop();
      else start();
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('pointerleave', onPointerLeave);
    window.addEventListener('blur', onWindowBlur);
    window.addEventListener('keydown', onKeyGlobal);
    document.addEventListener('visibilitychange', onVisibility);
    compact.addEventListener('change', resizeScene);
    media.addEventListener('change', onMediaChange);
    for (const ev of ['focusin', 'focusout', 'input', 'click', 'submit']) {
      root.addEventListener(ev, reducedRender);
    }

    setMode(normalizeInitialMode(initialMode), { focus: false });
    render(1, performance.now());
    start();

    return () => {
      disposed = true;
      stop();
      window.clearInterval(otpTimer);
      window.clearTimeout(swapTimer);
      activeOverlays.forEach((svg) => svg.remove());
      activeOverlays.clear();
      toggleBtn.removeEventListener('click', onToggleClick);
      forgotBtn.removeEventListener('click', onForgotClick);
      switchBtn.removeEventListener('click', onSwitchClick);
      otpBack.removeEventListener('click', onOtpBackClick);
      resendBtn.removeEventListener('click', onResendClick);
      otpNext.removeEventListener('click', onOtpNextClick);
      googleBtn.removeEventListener('click', onGoogleClick);
      successContinue.removeEventListener('click', onSuccessContinueClick);
      form.removeEventListener('submit', onFormSubmit);
      inputCleanup.forEach((fn) => fn());
      window.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('pointerleave', onPointerLeave);
      window.removeEventListener('blur', onWindowBlur);
      window.removeEventListener('keydown', onKeyGlobal);
      document.removeEventListener('visibilitychange', onVisibility);
      compact.removeEventListener('change', resizeScene);
      media.removeEventListener('change', onMediaChange);
      for (const ev of ['focusin', 'focusout', 'input', 'click', 'submit']) {
        root.removeEventListener(ev, reducedRender);
      }
      document.title = prevTitle;
      document.body.style.overflow = prevBodyOverflow;
    };
  }, [visible, initialMode]);

  if (!visible || Platform.OS !== 'web') return null;

  return (
    <div ref={rootRef} className="taff-auth-root" role="dialog" aria-modal="true" aria-label="Taffarus account">
      <main className="taff-auth-shell" aria-label="Taffarus account">
        <div className="taff-auth-scene" aria-hidden="true">
          <svg
            data-el="stage"
            viewBox="0 0 438 536"
            preserveAspectRatio="xMidYMid meet"
            xmlns="http://www.w3.org/2000/svg"
          >
            <defs>
              <linearGradient id="taffPurple" x1="0" y1="0" x2="1" y2=".18">
                <stop stopColor="#9c75ed" />
                <stop offset=".12" stopColor="#7844db" />
                <stop offset=".82" stopColor="#7542db" />
                <stop offset="1" stopColor="#9366e3" />
              </linearGradient>
              <linearGradient id="taffPink" x1="0" y1="0" x2="1" y2=".15">
                <stop stopColor="#ed6f9d" />
                <stop offset=".14" stopColor="#d82d78" />
                <stop offset=".84" stopColor="#d32976" />
                <stop offset="1" stopColor="#e76191" />
              </linearGradient>
              <linearGradient id="taffYellow" x1="0" y1="0" x2="1" y2=".1">
                <stop stopColor="#ffe486" />
                <stop offset=".18" stopColor="#f8cf41" />
                <stop offset=".8" stopColor="#f6cd42" />
                <stop offset="1" stopColor="#ffe38a" />
              </linearGradient>
              <radialGradient id="taffOrange" cx=".54" cy=".62" r=".77">
                <stop offset=".53" stopColor="#ff842b" />
                <stop offset=".80" stopColor="#ff974b" />
                <stop offset="1" stopColor="#ffca96" />
              </radialGradient>
              <linearGradient id="taffEdge" x1="0" y1="0" x2="0" y2="1">
                <stop stopColor="#fff" stopOpacity=".48" />
                <stop offset=".24" stopColor="#fff" stopOpacity="0" />
                <stop offset=".84" stopColor="#fff" stopOpacity="0" />
                <stop offset="1" stopColor="#fff" stopOpacity=".3" />
              </linearGradient>
              <filter id="taffSoftEdge" x="-8%" y="-8%" width="116%" height="116%" colorInterpolationFilters="sRGB">
                <feGaussianBlur in="SourceAlpha" stdDeviation="3.2" result="blur" />
                <feComposite in="SourceAlpha" in2="blur" operator="out" result="rim" />
                <feFlood floodColor="#fff3d9" floodOpacity=".56" result="light" />
                <feComposite in="light" in2="rim" operator="in" result="highlight" />
                <feMerge>
                  <feMergeNode in="SourceGraphic" />
                  <feMergeNode in="highlight" />
                </feMerge>
              </filter>
              <pattern id="taffNoise" width="64" height="64" patternUnits="userSpaceOnUse">
                <image href={MASCOT_NOISE_DATA_URI} width="64" height="64" />
              </pattern>
            </defs>

            <g id="taffPurpleEntry" className="taff-auth-enter">
              <path data-svg="purpleBody" fill="url(#taffPurple)" stroke="url(#taffEdge)" strokeWidth="3" filter="url(#taffSoftEdge)" />
              <path data-svg="purpleTexture" fill="url(#taffNoise)" />
              <g data-svg="purpleFace" fill="#191a1e">
                <g data-svg="purpleEyes">
                  <ellipse cx="-17" cy="0" rx="4.2" ry="4.5" fill="#fff" />
                  <ellipse cx="17" cy="0" rx="4.2" ry="4.5" fill="#fff" />
                  <circle data-svg="purplePupil1" cx="-17" cy="0" r="1.65" />
                  <circle data-svg="purplePupil2" cx="17" cy="0" r="1.65" />
                </g>
                <path data-svg="purpleMouth" fill="none" stroke="#191a1e" strokeWidth="4" strokeLinecap="round" />
              </g>
            </g>

            <g id="taffPinkEntry" className="taff-auth-enter">
              <path data-svg="pinkBody" fill="url(#taffPink)" stroke="url(#taffEdge)" strokeWidth="2.5" filter="url(#taffSoftEdge)" />
              <path data-svg="pinkTexture" fill="url(#taffNoise)" />
              <g data-svg="pinkFace" fill="#191a1e">
                <g data-svg="pinkEyes">
                  <circle cx="-9.5" cy="0" r="6.2" fill="#fff" />
                  <circle cx="9.5" cy="0" r="6.2" fill="#fff" />
                  <circle data-svg="pinkPupil1" cx="-9.5" cy="0" r="2.5" />
                  <circle data-svg="pinkPupil2" cx="9.5" cy="0" r="2.5" />
                </g>
              </g>
            </g>

            <g id="taffYellowEntry" className="taff-auth-enter">
              <path data-svg="yellowBody" fill="url(#taffYellow)" stroke="url(#taffEdge)" strokeWidth="2.2" filter="url(#taffSoftEdge)" />
              <path data-svg="yellowTexture" fill="url(#taffNoise)" />
              <g data-svg="yellowFace" fill="#191a1e">
                <g data-svg="yellowEyes">
                  <ellipse cx="-6" cy="-1" rx="2.8" ry="3.5" />
                  <ellipse cx="14" cy="-1" rx="2.8" ry="3.5" />
                </g>
                <path data-svg="yellowBrow" d="M-10 -9 Q-6 -12 -2 -9 M10 -9 Q14 -12 18 -9" fill="none" stroke="#191a1e" strokeWidth="1.6" strokeLinecap="round" opacity=".65" />
                <path data-svg="yellowMouth" fill="none" stroke="#191a1e" strokeWidth="3.4" strokeLinecap="round" />
              </g>
            </g>

            <g id="taffOrangeEntry" className="taff-auth-enter">
              <path data-svg="orangeBody" fill="url(#taffOrange)" stroke="url(#taffEdge)" strokeWidth="2.5" filter="url(#taffSoftEdge)" />
              <path data-svg="orangeTexture" fill="url(#taffNoise)" />
              <g data-svg="orangeFace" fill="#191a1e">
                <g data-svg="orangeEyes">
                  <circle cx="-22" cy="0" r="4.2" />
                  <circle cx="22" cy="0" r="4.2" />
                </g>
                <path data-svg="orangeClosed" d="M-28 1 Q-22 -6 -16 1 M16 1 Q22 -6 28 1" stroke="#191a1e" strokeWidth="2.7" strokeLinecap="round" fill="none" opacity="0" />
                <path data-svg="orangeMouth" />
              </g>
            </g>
          </svg>
        </div>

        <section className="taff-auth-panel" aria-labelledby="taff-auth-heading">
          {onClose ? (
            <button
              type="button"
              className="taff-auth-close"
              aria-label="Close"
              onClick={onClose}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M18 6 6 18M6 6l12 12" />
              </svg>
            </button>
          ) : null}

          <div className="taff-auth-brand" data-el="brand" aria-label="Taffarus">
            <img
              src="/logo-mark.png"
              alt="Taffarus"
              className="taff-auth-logo"
              width={54}
              height={54}
              draggable={false}
              decoding="async"
            />
          </div>

          <header className="taff-auth-welcome" data-el="welcome">
            <h1 id="taff-auth-heading" data-el="heading">
              Welcome back!
            </h1>
            <p data-el="subtitle">Please enter your details</p>
          </header>

          <form data-el="form" className="taff-auth-form" data-mode="login" noValidate autoComplete="on">
            <div className="taff-auth-field" data-el="emailField">
              <label htmlFor="taff-auth-email">Email</label>
              <input
                id="taff-auth-email"
                data-el="email"
                type="email"
                placeholder=" "
                autoComplete="email"
                required
                spellCheck={false}
                autoCapitalize="none"
                aria-describedby="taff-auth-status"
              />
            </div>

            <div className="taff-auth-field taff-auth-password" data-el="passwordField">
              <label htmlFor="taff-auth-password">Password</label>
              <input
                id="taff-auth-password"
                data-el="password"
                type="password"
                placeholder=" "
                autoComplete="current-password"
                required
                aria-describedby="taff-auth-status"
              />
              <button
                className="taff-auth-eye"
                type="button"
                data-el="toggle"
                aria-label="Show password"
                aria-pressed="false"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <g data-el="openEye">
                    <path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12Z" />
                    <circle cx="12" cy="12" r="2.4" fill="currentColor" stroke="none" />
                  </g>
                  <g data-el="closedEye" style={{ display: 'none' }}>
                    <path d="M2 9c5 7 15 7 20 0M5 12l-2 4M12 15v4M19 12l2 4" />
                  </g>
                </svg>
              </button>
            </div>

            <div className="taff-auth-options" data-el="options">
              <label className="taff-auth-remember">
                <input data-el="remember" type="checkbox" />
                Remember me
              </label>
              <button type="button" className="taff-auth-link taff-auth-forgot" data-el="forgot">
                Forgot password?
              </button>
            </div>

            <button className="taff-auth-action taff-auth-primary" data-el="submit" type="submit">
              Log in
            </button>

            <button className="taff-auth-action taff-auth-google" data-el="google" type="button">
              <svg viewBox="0 0 48 48" aria-hidden="true">
                <path fill="#4285F4" d="M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.8h11a9.4 9.4 0 0 1-4.1 6.1v5.1h6.6c3.9-3.6 6.1-8.8 6.1-14.9Z" />
                <path fill="#34A853" d="M24 44c5.5 0 10.2-1.8 13.5-4.8l-6.6-5.1a12.2 12.2 0 0 1-18.2-6.4H5.9V33A20 20 0 0 0 24 44Z" />
                <path fill="#FBBC05" d="M12.7 27.7a12 12 0 0 1 0-7.4V15H5.9a20 20 0 0 0 0 18Z" />
                <path fill="#EA4335" d="M24 12a10.9 10.9 0 0 1 7.7 3l5.8-5.8A19.2 19.2 0 0 0 24 4 20 20 0 0 0 5.9 15l6.8 5.3A11.9 11.9 0 0 1 24 12Z" />
              </svg>
              <span data-el="googleText">Log in with Google</span>
            </button>

            <p id="taff-auth-status" data-el="status" className="taff-auth-status" role="status" aria-live="polite" />
          </form>

          <p className="taff-auth-foot" data-el="foot">
            <span data-el="footText">Don&apos;t have an account?</span>{' '}
            <button data-el="switch" className="taff-auth-link" type="button">
              Sign Up
            </button>
          </p>

          <p className="taff-auth-legal" data-el="legal">
            By continuing, you agree to Taffarus&apos;s{' '}
            <a href={buildMainSiteHref('/terms')}>Terms</a> and{' '}
            <a href={buildMainSiteHref('/privacy')}>Privacy Policy</a>.
          </p>

          <section data-el="otpView" className="taff-auth-otp-view" data-phase="entry" hidden aria-labelledby="taff-auth-otp-heading">
            <button data-el="otpBack" type="button" className="taff-auth-otp-back">
              ← Back
            </button>
            <svg data-el="mailArt" className="taff-auth-mail-art" viewBox="0 0 100 78" aria-hidden="true">
              <rect x="3" y="10" width="94" height="64" rx="7" fill="#7844db" />
              <path d="M3 14 L50 44 L3 70Z" fill="#7540d5" />
              <path d="M97 14 L50 44 L97 70Z" fill="#7540d5" />
              <path d="M6 71 L50 42 L94 71 Q93 74 90 74 H10 Q7 74 6 71Z" fill="#8d58e5" />
              <path d="M4 14 Q4 10 10 10 H90 Q96 10 96 14 L50 45Z" fill="#a67bef" />
              <path d="M4 14 L50 45 L96 14" fill="none" stroke="#b89cf1" strokeWidth="1.2" strokeLinejoin="round" />
              <g className="seal">
                <circle cx="50" cy="44" r="11" fill="#f8cf41" />
                <path d="M45 44 L49 48 L56 40" stroke="#191a1e" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
              </g>
            </svg>
            <h1 id="taff-auth-otp-heading" data-el="otpHeading" tabIndex={-1}>
              Check your email
            </h1>
            <p data-el="otpDetail" className="taff-auth-otp-detail" aria-live="polite" />
            <div className="taff-auth-otp-area">
              <div className="taff-auth-otp-inputs" data-el="otpInputs" role="group" aria-label="Six digit verification code">
                {[0, 1, 2, 3, 4, 5].map((i) => (
                  <input
                    key={i}
                    id={`taff-otp-${i}`}
                    data-el={`otp${i}`}
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    autoComplete={i === 0 ? 'one-time-code' : 'off'}
                    aria-label={`Digit ${i + 1} of 6`}
                    maxLength={1}
                  />
                ))}
              </div>
              <div className="taff-auth-otp-shapes" data-el="otpShapes" aria-hidden="true">
                {PETALS.map((p, idx) => (
                  <span
                    key={idx}
                    className="taff-auth-otp-petal"
                    style={
                      {
                        '--taff-petal': p.color,
                        '--taff-row-left': p.rowLeft,
                        '--taff-arc-x': p.arcX,
                        '--taff-arc-y': p.arcY,
                        '--taff-arc-r': p.arcR,
                        '--taff-circle-x': p.cx,
                        '--taff-circle-y': p.cy,
                        '--taff-circle-r': p.cr,
                      } as React.CSSProperties
                    }
                  />
                ))}
              </div>
              <div className="taff-auth-otp-check" aria-hidden="true">
                <svg viewBox="0 0 100 100" aria-hidden="true">
                  <defs>
                    <linearGradient id="taffCheckGrad" x2="1" y2="1">
                      <stop stopColor="#d65ac4" />
                      <stop offset="1" stopColor="#7844db" />
                    </linearGradient>
                  </defs>
                  <path fill="url(#taffCheckGrad)" d="M32 8 Q50 0 68 8 L88 22 Q97 29 97 44 L97 58 Q97 71 87 80 L68 93 Q50 101 32 93 L13 80 Q3 72 3 58 L3 42 Q3 28 13 21Z" />
                  <path className="tick" d="M30 50 L44 64 L72 35" stroke="#fff" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" fill="none" />
                </svg>
              </div>
              <div className="taff-auth-otp-meta">
                <span>Didn&apos;t get a code?</span>
                <button type="button" data-el="resend">
                  Resend
                </button>
              </div>
            </div>
            <button type="button" className="taff-auth-action taff-auth-primary taff-auth-otp-next" data-el="otpNext" hidden>
              Continue
            </button>
          </section>
        </section>
      </main>

      <section data-el="successScreen" className="taff-auth-success" hidden aria-labelledby="taff-auth-success-heading">
        <div className="taff-auth-success-content">
          <div className="taff-auth-success-icon">
            <svg viewBox="0 0 100 100" aria-hidden="true">
              <defs>
                <linearGradient id="taffFinalGrad" x2="1" y2="1">
                  <stop stopColor="#d65ac4" />
                  <stop offset="1" stopColor="#7844db" />
                </linearGradient>
              </defs>
              <path fill="url(#taffFinalGrad)" d="M32 8 Q50 0 68 8 L88 22 Q97 29 97 44 L97 58 Q97 71 87 80 L68 93 Q50 101 32 93 L13 80 Q3 72 3 58 L3 42 Q3 28 13 21Z" />
              <path d="M30 50 L44 64 L72 35" stroke="#fff" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" fill="none" />
            </svg>
          </div>
          <h1 id="taff-auth-success-heading" data-el="successHeading" tabIndex={-1}>
            Welcome back!
          </h1>
          <p data-el="successText" />
          <button
            type="button"
            className="taff-auth-action taff-auth-primary"
            data-el="successContinue"
          >
            Continue
          </button>
        </div>
      </section>
    </div>
  );
};
