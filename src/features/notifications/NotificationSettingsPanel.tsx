/**
 * Taffarus Settings -> Notifications Panel
 *
 * Clean monochrome 3-section control centre:
 *  1. Location & Prayer Timing (auto-detected city, Change City, Hijri -2..+2, per-prayer Jama'at offsets, live next reminder preview)
 *  2. Tadabbur Companion (master toggle, Quiet/Warm/Virtue tone + live preview, per-prayer toggles, Jummah Kahf, Nightly Mulk, Drift nudges)
 *  3. Creators & Community (independent toggles, Quiet Hours 23:00-05:00, Daily Push Cap 1-5/day)
 */

import React, { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { getPlatform, isTauriDesktop } from '../../platform/detect';
import { notificationEngine } from './NotificationEngine';
import {
  NOTIFICATION_CITY_PRESETS,
  resolveNextPostJamaatReminder,
  resolveRegionalPrayerDefaults,
} from './PrayerHijriEngine';
import { getBundledPhrasePack, selectNextPhrase } from './TadabburCompanionEngine';
import type { PrayerKey, TadabburTone } from './types';
import './notifications.css';

const PRAYER_LIST: Array<{ key: PrayerKey; label: string }> = [
  { key: 'fajr', label: 'Fajr' },
  { key: 'dhuhr', label: 'Dhuhr' },
  { key: 'asr', label: 'Asr' },
  { key: 'maghrib', label: 'Maghrib' },
  { key: 'isha', label: 'Isha' },
];

const TONE_OPTIONS: Array<{ key: TadabburTone; label: string }> = [
  { key: 'quiet', label: 'Quiet' },
  { key: 'warm', label: 'Warm' },
  { key: 'virtue', label: 'Virtue-Anchored' },
];

export const NotificationSettingsPanel: React.FC = () => {
  const snap = useSyncExternalStore(
    notificationEngine.subscribe,
    notificationEngine.getSnapshot,
    notificationEngine.getSnapshot
  );
  const { prefs, permission } = snap;
  const [cityPickerOpen, setCityPickerOpen] = useState(false);
  const [requestingPerm, setRequestingPerm] = useState(false);

  const platform = getPlatform();
  const platformLabel =
    platform === 'android'
      ? 'Android App'
      : platform === 'ios' || platform === 'ipados'
      ? 'iOS App'
      : isTauriDesktop()
      ? 'Desktop App'
      : 'Web Browser';

  useEffect(() => {
    void notificationEngine.refreshOsPermission();
  }, []);

  const nextPreview = useMemo(
    () => resolveNextPostJamaatReminder(new Date(), prefs),
    [prefs]
  );

  const livePhrasePreview = useMemo(() => {
    const lang =
      typeof document !== 'undefined' && document.documentElement?.lang?.startsWith('ur')
        ? 'ur'
        : 'en';
    const pack = getBundledPhrasePack(lang);
    return selectNextPhrase(
      pack,
      'post_jamaat_resume',
      prefs.tadabbur_tone,
      {},
      { prayer: lang === 'ur' ? 'فجر' : 'Fajr', surah: lang === 'ur' ? 'سورۃ البقرہ' : 'Surah Al-Baqarah', ayah: 142 },
      0
    );
  }, [prefs.tadabbur_tone]);

  const permLabel =
    permission === 'granted'
      ? 'Allowed'
      : permission === 'denied'
      ? 'Blocked'
      : permission === 'unsupported'
      ? 'Unavailable'
      : 'Not enabled';

  return (
    <div className="tnotif-settings" data-testid="notification-settings-panel">
      {/* Permission Status & OS Bridge */}
      <div className="tnotif-section-box" data-testid="notification-permission-banner">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 13.5, fontWeight: 600 }}>
              Notifications ({platformLabel})
            </div>
            <div style={{ fontSize: 12, color: 'var(--tn-ink-muted)', marginTop: 2 }}>
              Status: {permLabel}
              {permission === 'denied'
                ? ' — enable in system or browser settings to receive alerts.'
                : permission === 'granted'
                ? ' — reminders and updates can be delivered on this device.'
                : permission === 'default'
                ? ' — enable to receive quiet prayer-aware and creator alerts.'
                : ' — alerts are not available on this device right now.'}
            </div>
          </div>
          {permission === 'default' ? (
            <button
              type="button"
              className="tnotif-chip"
              data-active="true"
              data-testid="notification-enable-btn"
              disabled={requestingPerm}
              onClick={async () => {
                setRequestingPerm(true);
                try {
                  await notificationEngine.requestOsPermissionExplicitly();
                } finally {
                  setRequestingPerm(false);
                }
              }}
              style={{ flexShrink: 0, opacity: requestingPerm ? 0.6 : 1 }}
            >
              {requestingPerm ? 'Requesting…' : 'Enable'}
            </button>
          ) : null}
        </div>
      </div>

      {/* Section 1: Location & Prayer Timing */}
      <div className="tnotif-section-box">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <div>
            <div style={{ fontSize: 13.5, fontWeight: 600 }}>Location &amp; Prayer Timing</div>
            <div style={{ fontSize: 12, color: 'var(--tn-ink-muted)', marginTop: 2 }}>
              {prefs.city}, {prefs.country_code} · {prefs.calc_method} · {prefs.madhab}
            </div>
          </div>
          <button type="button" className="tnotif-btn" onClick={() => setCityPickerOpen((v) => !v)}>
            {cityPickerOpen ? 'Done' : 'Change City'}
          </button>
        </div>

        {cityPickerOpen ? (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, paddingTop: 4 }}>
            {NOTIFICATION_CITY_PRESETS.map((c) => (
              <button
                key={`${c.country_code}-${c.city}`}
                type="button"
                className="tnotif-chip"
                data-active={prefs.city === c.city && prefs.country_code === c.country_code ? 'true' : 'false'}
                onClick={() => {
                  const reg = resolveRegionalPrayerDefaults(c.country_code);
                  notificationEngine.updatePrefs({
                    city: c.city,
                    country_code: c.country_code,
                    latitude: c.latitude,
                    longitude: c.longitude,
                    timezone: c.timezone,
                    calc_method: reg.calc_method,
                    madhab: reg.madhab,
                    jamaat_offsets: { ...reg.jamaat_offsets },
                    country_hijri_offset: reg.default_hijri_offset,
                    hijri_manual_offset: 0,
                  });
                  setCityPickerOpen(false);
                }}
              >
                {c.city} ({c.country_code})
              </button>
            ))}
          </div>
        ) : null}

        <div className="tnotif-row">
          <span style={{ color: 'var(--tn-ink-muted)', fontSize: 12.5 }}>Hijri adjustment</span>
          <div style={{ display: 'flex', gap: 4 }}>
            {[-2, -1, 0, 1, 2].map((val) => (
              <button
                key={val}
                type="button"
                className="tnotif-chip"
                data-active={prefs.hijri_manual_offset === val ? 'true' : 'false'}
                onClick={() => notificationEngine.updatePrefs({ hijri_manual_offset: val })}
              >
                {val > 0 ? `+${val}` : val === 0 ? 'Auto' : val}
              </button>
            ))}
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ fontSize: 12, color: 'var(--tn-ink-muted)' }}>Jama&apos;at offset after Adhan (minutes)</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 6 }}>
            {PRAYER_LIST.map((p) => (
              <label key={p.key} style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 11, color: 'var(--tn-ink-muted)' }}>
                <span>{p.label}</span>
                <input
                  type="number"
                  min={0}
                  max={60}
                  value={prefs.jamaat_offsets[p.key]}
                  onChange={(e) => {
                    const n = Math.max(0, Math.min(60, Number(e.target.value) || 0));
                    notificationEngine.updatePrefs({
                      jamaat_offsets: { ...prefs.jamaat_offsets, [p.key]: n },
                    });
                  }}
                  style={{
                    width: '100%',
                    height: 28,
                    padding: '0 6px',
                    borderRadius: 6,
                    border: '1px solid var(--tn-border)',
                    backgroundColor: 'var(--tn-canvas)',
                    color: 'var(--tn-ink)',
                    fontSize: 12,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                />
              </label>
            ))}
          </div>
        </div>

        <div
          style={{
            fontSize: 12,
            color: 'var(--tn-ink-muted)',
            fontVariantNumeric: 'tabular-nums',
            paddingTop: 2,
          }}
          data-testid="next-post-jamaat-preview"
        >
          Next reminder: {nextPreview.label}
        </div>
      </div>

      {/* Section 2: Tadabbur Companion */}
      <div className="tnotif-section-box">
        <label className="tnotif-row" style={{ cursor: 'pointer' }}>
          <span style={{ fontSize: 13.5, fontWeight: 600 }}>Tadabbur Companion</span>
          <input
            type="checkbox"
            checked={prefs.tadabbur_enabled}
            onChange={(e) => {
              const checked = e.target.checked;
              notificationEngine.updatePrefs({ tadabbur_enabled: checked });
              if (checked && permission === 'default') {
                notificationEngine.openContextualPermissionPrompt('Enable quiet reminders for your daily Tadabbur reading.');
              }
            }}
            style={{ accentColor: 'var(--tn-accent)' }}
          />
        </label>

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {TONE_OPTIONS.map((t) => (
            <button
              key={t.key}
              type="button"
              className="tnotif-chip"
              data-active={prefs.tadabbur_tone === t.key ? 'true' : 'false'}
              onClick={() => notificationEngine.updatePrefs({ tadabbur_tone: t.key })}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div
          style={{
            padding: '10px 0 12px',
            borderBottom: '1px solid var(--tn-border)',
          }}
        >
          <div dir="auto" style={{ fontSize: 12.5, fontWeight: 600 }}>{livePhrasePreview.title}</div>
          <div dir="auto" style={{ fontSize: 12, color: 'var(--tn-ink-muted)', marginTop: 3, lineHeight: 1.55 }}>
            {livePhrasePreview.body}
          </div>
        </div>

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {PRAYER_LIST.map((p) => (
            <button
              key={p.key}
              type="button"
              className="tnotif-chip"
              data-active={prefs.tadabbur_prayers_enabled[p.key] ? 'true' : 'false'}
              onClick={() =>
                notificationEngine.updatePrefs({
                  tadabbur_prayers_enabled: {
                    ...prefs.tadabbur_prayers_enabled,
                    [p.key]: !prefs.tadabbur_prayers_enabled[p.key],
                  },
                })
              }
            >
              {p.label}
            </button>
          ))}
        </div>

        <label className="tnotif-row" style={{ cursor: 'pointer' }}>
          <span>Jummah Surah Al-Kahf</span>
          <input
            type="checkbox"
            checked={prefs.jummah_kahf_enabled}
            onChange={(e) => notificationEngine.updatePrefs({ jummah_kahf_enabled: e.target.checked })}
            style={{ accentColor: 'var(--tn-accent)' }}
          />
        </label>
        <label className="tnotif-row" style={{ cursor: 'pointer' }}>
          <span>Nightly Surah Al-Mulk ({prefs.bedtime_local})</span>
          <input
            type="checkbox"
            checked={prefs.nightly_mulk_enabled}
            onChange={(e) => notificationEngine.updatePrefs({ nightly_mulk_enabled: e.target.checked })}
            style={{ accentColor: 'var(--tn-accent)' }}
          />
        </label>
        <label className="tnotif-row" style={{ cursor: 'pointer' }}>
          <span>Gentle continue nudges</span>
          <input
            type="checkbox"
            checked={prefs.drift_nudge_enabled}
            onChange={(e) => notificationEngine.updatePrefs({ drift_nudge_enabled: e.target.checked })}
            style={{ accentColor: 'var(--tn-accent)' }}
          />
        </label>
      </div>

      {/* Section 3: Creators & Community */}
      <div className="tnotif-section-box">
        <div style={{ fontSize: 13.5, fontWeight: 600 }}>Creators &amp; Community</div>
        <label className="tnotif-row" style={{ cursor: 'pointer' }}>
          <span>Creator uploads (grouped)</span>
          <input
            type="checkbox"
            checked={prefs.creators_enabled}
            onChange={(e) => notificationEngine.updatePrefs({ creators_enabled: e.target.checked })}
            style={{ accentColor: 'var(--tn-accent)' }}
          />
        </label>
        <label className="tnotif-row" style={{ cursor: 'pointer' }}>
          <span>Replies &amp; community</span>
          <input
            type="checkbox"
            checked={prefs.community_enabled}
            onChange={(e) => notificationEngine.updatePrefs({ community_enabled: e.target.checked })}
            style={{ accentColor: 'var(--tn-accent)' }}
          />
        </label>
        <div className="tnotif-row">
          <span style={{ color: 'var(--tn-ink-muted)', fontSize: 12.5 }}>Quiet hours</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontVariantNumeric: 'tabular-nums' }}>
            <input
              type="time"
              value={prefs.quiet_hours_start}
              onChange={(e) => notificationEngine.updatePrefs({ quiet_hours_start: e.target.value })}
              style={{ height: 26, borderRadius: 6, border: '1px solid var(--tn-border)', backgroundColor: 'var(--tn-canvas)', color: 'var(--tn-ink)', fontSize: 12 }}
            />
            <span>–</span>
            <input
              type="time"
              value={prefs.quiet_hours_end}
              onChange={(e) => notificationEngine.updatePrefs({ quiet_hours_end: e.target.value })}
              style={{ height: 26, borderRadius: 6, border: '1px solid var(--tn-border)', backgroundColor: 'var(--tn-canvas)', color: 'var(--tn-ink)', fontSize: 12 }}
            />
          </div>
        </div>
        <div className="tnotif-row">
          <span style={{ color: 'var(--tn-ink-muted)', fontSize: 12.5 }}>Daily push cap</span>
          <div style={{ display: 'flex', gap: 4 }}>
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                className="tnotif-chip"
                data-active={prefs.daily_push_cap === n ? 'true' : 'false'}
                onClick={() => notificationEngine.updatePrefs({ daily_push_cap: n })}
              >
                {n}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
