/**
 * 10-Second Zero-Login First Launch (`FirstLaunchOverlay.tsx`)
 *
 * Appears ONLY ONCE when `localStorage.getItem('taffarus_onboarding_v1') !== 'done'`.
 * ZERO email/password/account creation fields. Top-right Skip ALWAYS visible.
 *
 *  Step 1: Language (1 tap)
 *  Step 2: City & Prayer Timing (silent /api/location/bootstrap confirmation)
 *  Step 3: Quiet Post-Fajr Reminder + Comfort View (optional calm toggles) -> Start
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  NOTIFICATION_CITY_PRESETS,
  createDefaultNotificationPrefs,
  resolveRegionalPrayerDefaults,
  type NotificationCityPreset,
} from '../notifications/PrayerHijriEngine';
import { NOTIF_PREFS_LS_KEY } from '../notifications/NotificationEngine';
import { setGlobalComfortView } from '../comfort/ComfortModeProvider';
import { useTadabburLanguage } from '../../context/TadabburLanguageContext';
import { useLawaih } from '../../context/LawaihContext';
import type { TadabburLanguageCode } from '../../modules/tadabbur/language/tadabburLanguageRegistry';
import './firstLaunch.css';

export const ONBOARDING_DONE_KEY = 'taffarus_onboarding_v1';

const QUICK_LANGUAGES: ReadonlyArray<{
  code: TadabburLanguageCode;
  label: string;
  dir?: 'rtl' | 'ltr';
}> = [
  { code: 'ur', label: 'اردو (Urdu)', dir: 'rtl' },
  { code: 'en', label: 'English', dir: 'ltr' },
  { code: 'ar', label: 'العربية', dir: 'rtl' },
  { code: 'tr', label: 'Türkçe', dir: 'ltr' },
  { code: 'id', label: 'Bahasa Indonesia', dir: 'ltr' },
  { code: 'ms', label: 'Bahasa Melayu', dir: 'ltr' },
];

function detectBrowserLanguage(): TadabburLanguageCode {
  try {
    const nav = typeof navigator !== 'undefined' ? (navigator.language || 'en').toLowerCase() : 'en';
    if (nav.startsWith('ur')) return 'ur';
    if (nav.startsWith('ar')) return 'ar';
    if (nav.startsWith('tr')) return 'tr';
    if (nav.startsWith('id')) return 'id';
    if (nav.startsWith('ms')) return 'ms';
  } catch {
    // default en
  }
  return 'en';
}

interface FirstLaunchOverlayProps {
  onDone: () => void;
}

export const FirstLaunchOverlay: React.FC<FirstLaunchOverlayProps> = ({ onDone }) => {
  const { selectLanguage } = useTadabburLanguage();
  const { skipOnboarding } = useLawaih();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [selectedLang, setSelectedLang] = useState<TadabburLanguageCode>(() => detectBrowserLanguage());
  const [location, setLocation] = useState<NotificationCityPreset>(NOTIFICATION_CITY_PRESETS[0]); // Layyah, PK default
  const [cityPickerOpen, setCityPickerOpen] = useState(false);
  const [cityQuery, setCityQuery] = useState('');
  const [postFajrReminder, setPostFajrReminder] = useState(false);
  const [comfortView, setComfortView] = useState(false);

  const dialogRef = useRef<HTMLDivElement>(null);
  const dismissRef = useRef<() => void>(() => {});

  // Silent Cloudflare request.cf city detection — ZERO GPS prompt
  useEffect(() => {
    let active = true;
    fetch('/api/location/bootstrap')
      .then((r) => (r.ok ? r.json() : null))
      .then((res: any) => {
        if (!active || !res?.data?.location) return;
        const loc = res.data.location;
        if (loc.city && Number.isFinite(loc.latitude) && Number.isFinite(loc.longitude)) {
          setLocation({
            city: loc.city,
            country_code: loc.country_code || 'PK',
            country_name: loc.country_code === 'PK' ? 'Pakistan' : loc.country_code || 'Pakistan',
            latitude: Number(loc.latitude),
            longitude: Number(loc.longitude),
            timezone: loc.timezone || 'Asia/Karachi',
          });
        }
      })
      .catch(() => {
        // Offline / local preview keeps Layyah, Pakistan default quietly
      });
    return () => {
      active = false;
    };
  }, []);

  const regional = useMemo(
    () => resolveRegionalPrayerDefaults(location.country_code),
    [location.country_code]
  );

  const filteredCities = useMemo(() => {
    const q = cityQuery.trim().toLowerCase();
    if (!q) return NOTIFICATION_CITY_PRESETS;
    return NOTIFICATION_CITY_PRESETS.filter(
      (c) =>
        c.city.toLowerCase().includes(q) ||
        c.country_name.toLowerCase().includes(q) ||
        c.country_code.toLowerCase().includes(q)
    );
  }, [cityQuery]);

  const markDoneAndPersist = (applyPreferences: boolean) => {
    try {
      window.localStorage.setItem(ONBOARDING_DONE_KEY, 'done');
      window.localStorage.setItem('taffarus_onboarding_completed_v1', 'true');
    } catch {
      // ignore storage errors
    }
    try {
      skipOnboarding();
    } catch {
      // ensure legacy onboarding dialog never pops up on reload
    }

    if (applyPreferences) {
      try {
        selectLanguage(selectedLang);
      } catch {
        // ignore if provider unavailable
      }
      setGlobalComfortView(comfortView);

      const prefs = createDefaultNotificationPrefs(
        location.country_code,
        location.city,
        location.latitude,
        location.longitude,
        location.timezone
      );
      prefs.tadabbur_enabled = postFajrReminder;
      prefs.tadabbur_prayers_enabled = {
        ...prefs.tadabbur_prayers_enabled,
        fajr: postFajrReminder,
      };
      try {
        window.localStorage.setItem(NOTIF_PREFS_LS_KEY, JSON.stringify(prefs));
      } catch {
        // ignore quota errors
      }

      // Contextual OS permission prompt ONLY if user explicitly enabled Post-Fajr reminder
      if (postFajrReminder && typeof Notification !== 'undefined' && Notification.permission === 'default') {
        void Notification.requestPermission().catch(() => {});
      }
    }

    onDone();
  };

  dismissRef.current = () => markDoneAndPersist(false);

  const getFocusableElements = (container: HTMLElement) =>
    Array.from(
      container.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'
      )
    ).filter((el) => el.offsetParent !== null || el === document.activeElement);

  // Trap focus inside the modal and dismiss on Escape
  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const handleKeyDown = (event: KeyboardEvent) => {
      const container = dialogRef.current;
      if (!container) return;

      if (event.key === 'Escape') {
        event.preventDefault();
        dismissRef.current();
        return;
      }

      if (event.key !== 'Tab') return;

      const focusables = getFocusableElements(container);
      if (focusables.length === 0) {
        event.preventDefault();
        return;
      }

      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;

      if (!active || !container.contains(active)) {
        event.preventDefault();
        first.focus();
        return;
      }

      if (event.shiftKey) {
        if (active === first) {
          event.preventDefault();
          last.focus();
        }
      } else if (active === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('keydown', handleKeyDown, true);
      if (previousFocus && previousFocus.isConnected) {
        previousFocus.focus();
      }
    };
  }, []);

  // Move focus into the dialog on mount and whenever the step swaps controls
  useEffect(() => {
    const container = dialogRef.current;
    if (!container) return;
    const activePill = container.querySelector<HTMLElement>('.tlaunch-lang-pill[data-active="true"]:not([disabled])');
    const target = activePill || getFocusableElements(container)[0];
    if (target) {
      target.focus();
    }
  }, [step]);

  return (
    <div
      ref={dialogRef}
      className="tlaunch-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Quick setup"
      data-testid="first-launch-overlay"
    >
      <button
        type="button"
        className="tlaunch-skip"
        data-testid="first-launch-skip"
        onClick={() => markDoneAndPersist(false)}
      >
        Skip
      </button>

      <div className="tlaunch-card">
        {/* Minimal Open-Book Soundwave Mark */}
        <svg width="44" height="44" viewBox="0 0 40 40" fill="none" aria-hidden="true">
          <circle cx="20" cy="20" r="19" fill="#141416" stroke="rgba(255,255,255,0.12)" />
          <path d="M12 24c2.5-1.5 5.5-1.5 8 0 2.5-1.5 5.5-1.5 8 0V14c-2.5-1.5-5.5-1.5-8 0-2.5-1.5-5.5-1.5-8 0v10z" stroke="#E5E5E7" strokeWidth="1.6" strokeLinejoin="round" />
          <line x1="20" y1="14" x2="20" y2="24" stroke="#348888" strokeWidth="1.6" />
        </svg>

        <div className="tlaunch-dots" aria-label={`Step ${step} of 3`}>
          {[1, 2, 3].map((n) => (
            <span key={n} className="tlaunch-dot" data-active={step === n ? 'true' : 'false'} />
          ))}
        </div>

        {step === 1 ? (
          <>
            <div>
              <h1 className="tlaunch-title">Choose Language</h1>
              <p className="tlaunch-sub">App &amp; reading language. Change anytime in Settings.</p>
            </div>
            <div className="tlaunch-lang-grid">
              {QUICK_LANGUAGES.map((l) => (
                <button
                  key={l.code}
                  type="button"
                  data-active={selectedLang === l.code ? 'true' : 'false'}
                  data-testid={`first-launch-lang-${l.code}`}
                  className="tlaunch-lang-pill"
                  dir={l.dir}
                  onClick={() => {
                    setSelectedLang(l.code);
                    setStep(2);
                  }}
                >
                  {l.label}
                </button>
              ))}
            </div>
          </>
        ) : step === 2 ? (
          <>
            <div>
              <h1 className="tlaunch-title">Your City &amp; Prayer Timing</h1>
              <p className="tlaunch-sub">Used offline for prayer times and Ruet-e-Hilal dates.</p>
            </div>
            <div className="tlaunch-info-box" data-testid="first-launch-city-summary">
              <div style={{ fontSize: 17, fontWeight: 600, color: '#E5E5E7' }}>
                {location.city}, {location.country_name}
              </div>
              <div style={{ fontSize: 13, color: '#8E9696' }}>
                {regional.calc_method} Method · {regional.madhab} · Hijri: Ruet-e-Hilal ({regional.default_hijri_offset >= 0 ? `+${regional.default_hijri_offset}` : regional.default_hijri_offset})
              </div>
            </div>

            {cityPickerOpen ? (
              <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 8 }}>
                <input
                  type="search"
                  placeholder="Search city..."
                  value={cityQuery}
                  onChange={(e) => setCityQuery(e.target.value)}
                  style={{
                    width: '100%',
                    height: 42,
                    borderRadius: 10,
                    border: '1px solid rgba(255,255,255,0.12)',
                    backgroundColor: '#141416',
                    color: '#E5E5E7',
                    padding: '0 12px',
                    fontSize: 14,
                    boxSizing: 'border-box',
                  }}
                />
                <div className="tlaunch-city-list">
                  {filteredCities.map((c) => (
                    <button
                      key={`${c.city}-${c.country_code}`}
                      type="button"
                      className="tlaunch-city-item"
                      onClick={() => {
                        setLocation(c);
                        setCityPickerOpen(false);
                      }}
                    >
                      <span>{c.city}</span>
                      <span style={{ color: '#8E9696' }}>{c.country_name}</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="tlaunch-actions">
              <button
                type="button"
                className="tlaunch-btn-secondary"
                onClick={() => setCityPickerOpen((v) => !v)}
              >
                {cityPickerOpen ? 'Hide Cities' : 'Change City'}
              </button>
              <button
                type="button"
                className="tlaunch-btn-primary"
                data-testid="first-launch-city-confirm"
                onClick={() => setStep(3)}
              >
                Looks Right
              </button>
            </div>
          </>
        ) : (
          <>
            <div>
              <h1 className="tlaunch-title">Make It Yours</h1>
              <p className="tlaunch-sub">Both are optional. No account required.</p>
            </div>
            <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 10 }}>
              <button
                type="button"
                role="switch"
                aria-checked={postFajrReminder}
                className="tlaunch-toggle-row"
                onClick={() => setPostFajrReminder((v) => !v)}
              >
                <div>
                  <div style={{ fontSize: 14.5, fontWeight: 600 }}>Quiet Post-Fajr Quran Reminder</div>
                  <div style={{ fontSize: 12.5, color: '#8E9696' }}>
                    5 min after Fajr Jama&apos;at — never during prayer
                  </div>
                </div>
                <span className="tlaunch-toggle-switch" data-on={postFajrReminder ? 'true' : 'false'}>
                  <span className="tlaunch-toggle-knob" />
                </span>
              </button>

              <button
                type="button"
                role="switch"
                aria-checked={comfortView}
                className="tlaunch-toggle-row"
                onClick={() => setComfortView((v) => !v)}
              >
                <div>
                  <div style={{ fontSize: 14.5, fontWeight: 600 }}>Comfort View</div>
                  <div style={{ fontSize: 12.5, color: '#8E9696' }}>
                    Larger Arabic &amp; Urdu text — ideal for parents &amp; elders
                  </div>
                </div>
                <span className="tlaunch-toggle-switch" data-on={comfortView ? 'true' : 'false'}>
                  <span className="tlaunch-toggle-knob" />
                </span>
              </button>
            </div>

            <div className="tlaunch-actions">
              <button
                type="button"
                className="tlaunch-btn-primary"
                data-testid="first-launch-start"
                onClick={() => markDoneAndPersist(true)}
              >
                Start
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
