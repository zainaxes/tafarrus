import React, { useEffect, useMemo, useState } from 'react';
import { LAWAIH_TOKENS, MOTION } from '../../theme/tokens';
import { SolarIcon } from '../../components/icons/SolarIcons';
import { CityRecord } from './data/pakistanCities';
import { detectGpsSalahLocation, selectManualCity } from './locationService';
import {
  CALCULATION_PRESETS,
  computeDailySalahSchedule,
  computePrayerProgress,
  FARD_PRAYER_ORDER,
  FardPrayerId,
  formatClockTime,
  formatHHMM,
  NAFL_PRAYER_ORDER,
  PRAYER_LABELS,
  resolveJamaatTime,
} from './salahEngine';
import {
  checkAndroidSilentPermission,
  isAndroidCapacitor,
  requestAndroidSilentPermission,
  requestWebNotificationPermission,
  syncSalahSchedules,
} from './salahScheduler';
import { toCalculationConfig, useSalahStore } from './salahStore';
import {
  CitySelectorModal,
  JamaatEditorModal,
  SalahSettingsModal,
} from './SalahModals';

export interface SalahScreenProps {
  onBack?: () => void;
  initialSection?: 'times' | 'qibla';
}

const C = {
  base: '#111111',
  surface: '#1A1A1A',
  surfaceElevated: '#242424',
  hairline: 'rgba(255, 255, 255, 0.06)',
  hairlineStrong: 'rgba(255, 255, 255, 0.14)',
  textPrimary: LAWAIH_TOKENS.textPrimary,
  textMuted: '#A7A7A7',
  accent: '#34D399',
  accentSurface: 'rgba(52, 211, 153, 0.12)',
};

const ToggleSwitch: React.FC<{
  checked: boolean;
  label: string;
  onChange: () => void;
}> = ({ checked, label, onChange }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    onClick={onChange}
    style={{
      width: 40,
      height: 22,
      borderRadius: 9999,
      border: 'none',
      padding: 2,
      backgroundColor: checked ? C.accent : C.surfaceElevated,
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: checked ? 'flex-end' : 'flex-start',
      cursor: 'pointer',
      flexShrink: 0,
      transition: `background-color ${MOTION.base}ms ${MOTION.easing}`,
    }}
  >
    <span
      style={{
        width: 18,
        height: 18,
        borderRadius: '50%',
        backgroundColor: checked ? '#091B14' : C.textPrimary,
      }}
    />
  </button>
);

export const SalahScreen: React.FC<SalahScreenProps> = ({
  onBack,
  initialSection = 'times',
}) => {
  const {
    state,
    allNamazAlarmsEnabled,
    toggleAllNamazAlarms,
    toggleFardAlarm,
    toggleNaflAlarm,
    updateFardConfig,
    setMasjidAutoSilentEnabled,
    setFardAutoSilent,
    setPreset,
    setMadhab,
    setPrayerOffset,
    setChashtCustomTime,
    setLocation,
    setAutoPauseOnAdhan,
  } = useSalahStore();

  const [now, setNow] = useState(() => new Date());
  const [activeView, setActiveView] = useState<'times' | 'qibla'>(initialSection);
  const [cityModalOpen, setCityModalOpen] = useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [editingJamaatPrayer, setEditingJamaatPrayer] = useState<FardPrayerId | null>(null);
  const [nawafilExpanded, setNawafilExpanded] = useState(true);
  const [editingChasht, setEditingChasht] = useState(false);
  const [detectingGps, setDetectingGps] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);

  const isAndroid = useMemo(() => isAndroidCapacitor(), []);
  const [dndGranted, setDndGranted] = useState<boolean>(false);

  useEffect(() => {
    setActiveView(initialSection);
  }, [initialSection]);

  // 1-second live tick for countdown & midnight rollover
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Check native Android DND permission when mounting or returning to app
  useEffect(() => {
    if (!isAndroid) return;
    let mounted = true;
    const refreshPerm = () => {
      checkAndroidSilentPermission().then((res) => {
        if (mounted) setDndGranted(res.granted);
      });
    };
    refreshPerm();
    const onFocus = () => refreshPerm();
    if (typeof window !== 'undefined') {
      window.addEventListener('focus', onFocus);
      document.addEventListener('visibilitychange', onFocus);
    }
    return () => {
      mounted = false;
      if (typeof window !== 'undefined') {
        window.removeEventListener('focus', onFocus);
        document.removeEventListener('visibilitychange', onFocus);
      }
    };
  }, [isAndroid]);

  // Re-sync 7-day 5-min-early reminders & Auto-Silent windows whenever state changes
  useEffect(() => {
    syncSalahSchedules(state, new Date()).catch(() => {});
  }, [state]);

  const calcConfig = useMemo(() => toCalculationConfig(state), [state]);
  const utcOffsetMin = state.location.countryCode === 'PK' ? 300 : undefined;
  const schedule = useMemo(
    () => computeDailySalahSchedule(calcConfig, now),
    [calcConfig, now]
  );
  const progress = useMemo(
    () => computePrayerProgress(calcConfig, now),
    [calcConfig, now]
  );

  const presetShortLabel = useMemo(() => {
    return (
      CALCULATION_PRESETS.find((p) => p.id === state.preset)?.shortLabel || 'Karachi 18°/18°'
    );
  }, [state.preset]);

  const handleToggleAllAlarms = () => {
    const nextVal = !allNamazAlarmsEnabled;
    if (nextVal && !isAndroid) {
      requestWebNotificationPermission().catch(() => {});
    }
    toggleAllNamazAlarms(nextVal);
  };

  const handleToggleFardBell = (id: FardPrayerId) => {
    const nextVal = !state.fardConfigs[id].alarmEnabled;
    if (nextVal && !isAndroid) {
      requestWebNotificationPermission().catch(() => {});
    }
    toggleFardAlarm(id, nextVal);
  };

  const handleToggleNaflBell = (id: 'tahajjud' | 'ishraq' | 'chasht') => {
    const nextVal = !state.naflConfigs[id].alarmEnabled;
    if (nextVal && !isAndroid) {
      requestWebNotificationPermission().catch(() => {});
    }
    toggleNaflAlarm(id, nextVal);
  };

  const handleToggleMasjidAutoSilent = async () => {
    if (!isAndroid) return;
    if (!state.masjidAutoSilentEnabled) {
      const perm = await checkAndroidSilentPermission();
      setDndGranted(perm.granted);
      if (!perm.granted) {
        await requestAndroidSilentPermission();
        return;
      }
      setMasjidAutoSilentEnabled(true);
    } else {
      setMasjidAutoSilentEnabled(false);
    }
  };

  const handleSelectCity = (city: CityRecord) => {
    const loc = selectManualCity(city);
    setLocation(loc);
    setGpsError(null);
    setCityModalOpen(false);
  };

  const handleDetectGps = async () => {
    setDetectingGps(true);
    setGpsError(null);
    try {
      const res = await detectGpsSalahLocation();
      if (res.ok) {
        setLocation(res.location);
        setCityModalOpen(false);
      } else {
        setGpsError(res.error || 'Unable to detect GPS location');
      }
    } finally {
      setDetectingGps(false);
    }
  };

  const bearingDeg = Math.round(schedule.qiblaBearing);

  return (
    <div
      dir="ltr"
      style={{
        minHeight: '100%',
        backgroundColor: C.base,
        color: C.textPrimary,
        padding: '14px 14px 120px',
        boxSizing: 'border-box',
        direction: 'ltr',
        textAlign: 'left',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 720,
          margin: '0 auto',
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
        }}
      >
        {/* Top Header: Back + Location Pill + Settings */}
        <header
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            minHeight: 40,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
            {onBack ? (
              <button
                type="button"
                aria-label="Back"
                onClick={onBack}
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 9999,
                  border: 'none',
                  backgroundColor: C.surface,
                  color: C.textPrimary,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  flexShrink: 0,
                }}
              >
                <SolarIcon name="arrow-left" weight="LineDuotone" size={16} color={C.textPrimary} />
              </button>
            ) : null}

            <button
              type="button"
              aria-label={`Change location, current ${state.location.pillLabel}`}
              onClick={() => setCityModalOpen(true)}
              style={{
                height: 34,
                padding: '0 12px',
                borderRadius: 9999,
                border: 'none',
                backgroundColor: C.surface,
                color: C.textPrimary,
                fontSize: 13,
                fontWeight: 600,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                cursor: 'pointer',
                maxWidth: 240,
                whiteSpace: 'nowrap',
              }}
            >
              <SolarIcon name="map-point" weight="BoldDuotone" size={15} color={C.accent} />
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {state.location.pillLabel}
              </span>
              <span
                style={{
                  fontSize: 10,
                  fontWeight: 600,
                  color: C.textMuted,
                  paddingLeft: 4,
                  opacity: 0.85,
                }}
              >
                {state.location.source === 'gps' ? 'GPS' : 'City'}
              </span>
              <SolarIcon name="chevron-down" weight="LineDuotone" size={14} color={C.textMuted} />
            </button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
            <button
              type="button"
              aria-label={activeView === 'qibla' ? 'Show prayer times' : 'Show Qibla compass'}
              aria-pressed={activeView === 'qibla'}
              onClick={() => setActiveView((v) => (v === 'qibla' ? 'times' : 'qibla'))}
              style={{
                height: 34,
                padding: '0 12px',
                borderRadius: 9999,
                border: 'none',
                backgroundColor: activeView === 'qibla' ? C.accentSurface : C.surface,
                color: activeView === 'qibla' ? C.accent : C.textPrimary,
                fontSize: 12,
                fontWeight: 600,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              <SolarIcon
                name="compass"
                weight={activeView === 'qibla' ? 'BoldDuotone' : 'LineDuotone'}
                size={15}
                color={activeView === 'qibla' ? C.accent : C.textMuted}
              />
              <span>{bearingDeg}°</span>
            </button>

            <button
              type="button"
              aria-label="Salah calculation settings"
              onClick={() => setSettingsModalOpen(true)}
              style={{
                width: 34,
                height: 34,
                borderRadius: 9999,
                border: 'none',
                backgroundColor: C.surface,
                color: C.textPrimary,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
              }}
            >
              <SolarIcon name="settings" weight="LineDuotone" size={16} color={C.textPrimary} />
            </button>
          </div>
        </header>

        {activeView === 'qibla' ? (
          /* Minimalist Borderless Qibla View */
          <section
            aria-label="Qibla Compass"
            style={{
              background: 'radial-gradient(circle at 50% 20%, #163026 0%, #1A1A1A 70%)',
              border: 'none',
              borderRadius: 16,
              padding: '28px 18px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 16,
            }}
          >
            <div style={{ textAlign: 'center' }}>
              <div style={{ color: C.textMuted, fontSize: 12, fontWeight: 600, letterSpacing: '0.04em', textTransform: 'uppercase' }}>
                Qibla direction
              </div>
              <div
                style={{
                  color: C.textPrimary,
                  fontSize: 28,
                  fontWeight: 700,
                  fontVariantNumeric: 'tabular-nums',
                  marginTop: 4,
                }}
              >
                {bearingDeg}° <span style={{ fontSize: 15, color: C.accent, fontWeight: 600 }}>from North</span>
              </div>
            </div>

            <svg width="208" height="208" viewBox="0 0 200 200" role="img" aria-label={`Qibla bearing ${bearingDeg} degrees`}>
              <circle
                cx="100"
                cy="100"
                r="88"
                stroke="rgba(255,255,255,0.12)"
                strokeWidth="1.5"
                fill="rgba(0,0,0,0.28)"
              />
              <circle
                cx="100"
                cy="100"
                r="66"
                stroke="rgba(255,255,255,0.08)"
                strokeWidth="1"
                fill="none"
              />
              <text
                x="100"
                y="26"
                textAnchor="middle"
                fill={C.textMuted}
                fontSize="11"
                fontWeight="700"
              >
                N
              </text>
              <polygon
                points="100,30 108,104 100,90 92,104"
                fill={C.accent}
                transform={`rotate(${bearingDeg} 100 100)`}
              />
              <polygon
                points="100,170 106,104 100,114 94,104"
                fill="rgba(255,255,255,0.22)"
                transform={`rotate(${bearingDeg} 100 100)`}
              />
              <circle cx="100" cy="100" r="5" fill={C.textPrimary} />
            </svg>

            <div style={{ color: C.textMuted, fontSize: 12, fontVariantNumeric: 'tabular-nums', textAlign: 'center', lineHeight: 1.5 }}>
              {state.location.source === 'gps' ? 'Detected GPS' : 'Selected city'}: {state.location.pillLabel} ({state.location.latitude.toFixed(2)}°N, {state.location.longitude.toFixed(2)}°E)
            </div>
            <div
              data-testid="qibla-calibration-note"
              style={{ color: '#8A8A8A', fontSize: 11, textAlign: 'center', maxWidth: 340, lineHeight: 1.5 }}
            >
              Bearing is relative to True North. Move your phone in a figure-8 away from magnets to calibrate.
            </div>
          </section>
        ) : (
          <>
            {/* Block 1: Emerald/Charcoal Next Prayer Hero Card */}
            <section
              aria-label="Next prayer summary"
              style={{
                background: 'radial-gradient(circle at 16% 18%, #1F4435 0%, #142620 55%, #1A1A1A 100%)',
                border: 'none',
                borderRadius: 16,
                padding: '18px 18px 16px',
                display: 'flex',
                flexDirection: 'column',
                gap: 14,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  justifyContent: 'space-between',
                  gap: 12,
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div
                    style={{
                      color: C.accent,
                      fontSize: 11,
                      fontWeight: 700,
                      letterSpacing: '0.06em',
                      textTransform: 'uppercase',
                      marginBottom: 4,
                    }}
                  >
                    Next prayer · {progress.countdownShort}
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'baseline',
                      gap: 10,
                      flexWrap: 'wrap',
                    }}
                  >
                    <span
                      style={{
                        color: C.textPrimary,
                        fontSize: 28,
                        fontWeight: 700,
                        letterSpacing: '-0.025em',
                        lineHeight: 1.1,
                      }}
                    >
                      {progress.nextPrayerLabel}
                    </span>
                    <span
                      dir="ltr"
                      style={{
                        color: '#E6F4EE',
                        fontSize: 20,
                        fontWeight: 600,
                        fontVariantNumeric: 'tabular-nums',
                        unicodeBidi: 'isolate',
                      }}
                    >
                      {formatClockTime(progress.nextPrayerTime, utcOffsetMin)}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setActiveView('qibla')}
                  style={{
                    height: 30,
                    padding: '0 10px',
                    borderRadius: 9999,
                    border: 'none',
                    backgroundColor: 'rgba(255, 255, 255, 0.09)',
                    color: '#E6F4EE',
                    fontSize: 11,
                    fontWeight: 600,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                    fontVariantNumeric: 'tabular-nums',
                    flexShrink: 0,
                  }}
                >
                  <SolarIcon name="compass" weight="BoldDuotone" size={14} color={C.accent} />
                  <span>{bearingDeg}° · {state.location.pillLabel.split(',')[0]}</span>
                </button>
              </div>

              {/* Slim Progress Bar */}
              <div
                aria-hidden="true"
                style={{
                  width: '100%',
                  height: 3,
                  backgroundColor: 'rgba(255, 255, 255, 0.14)',
                  borderRadius: 9999,
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    width: `${Math.round(progress.progressRatio * 100)}%`,
                    height: '100%',
                    backgroundColor: C.accent,
                    borderRadius: 9999,
                    transition: `width ${MOTION.slow}ms linear`,
                  }}
                />
              </div>

              {/* Sun Boundaries + Master Alarm Toggle */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  flexWrap: 'wrap',
                }}
              >
                <div
                  dir="ltr"
                  style={{
                    color: 'rgba(255, 255, 255, 0.72)',
                    fontSize: 12,
                    fontVariantNumeric: 'tabular-nums',
                    lineHeight: 1.4,
                    unicodeBidi: 'isolate',
                  }}
                >
                  Sunrise {formatClockTime(schedule.makruh.sunrise.start, utcOffsetMin)} · Zawal{' '}
                  {formatClockTime(schedule.makruh.zawal.start, utcOffsetMin)} · Sunset{' '}
                  {formatClockTime(schedule.makruh.sunset.start, utcOffsetMin)}
                </div>
                <span style={{ color: 'rgba(255, 255, 255, 0.56)', fontSize: 11, fontWeight: 500 }}>
                  {state.madhab === 'hanafi' ? 'Hanafi' : "Shafi'i"} · {presetShortLabel}
                </span>
              </div>
            </section>

            {/* Block 2: Borderless 5-Row Fard Prayer List & Inline Alarm Row */}
            <section
              aria-label="Daily Fard prayers"
              style={{
                backgroundColor: C.surface,
                border: 'none',
                borderRadius: 16,
                padding: '12px 14px',
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
              }}
            >
              {/* Compact Inline Alarm Control */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  padding: '4px 4px 10px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <SolarIcon
                    name={allNamazAlarmsEnabled ? 'bell' : 'bell-off'}
                    weight={allNamazAlarmsEnabled ? 'BoldDuotone' : 'LineDuotone'}
                    size={17}
                    color={allNamazAlarmsEnabled ? C.accent : C.textMuted}
                  />
                  <span style={{ color: C.textPrimary, fontSize: 14, fontWeight: 600 }}>
                    All Namaz alarms
                  </span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  {isAndroid ? (
                    <button
                      type="button"
                      onClick={handleToggleMasjidAutoSilent}
                      style={{
                        height: 26,
                        padding: '0 10px',
                        borderRadius: 9999,
                        border: 'none',
                        backgroundColor: state.masjidAutoSilentEnabled ? C.accentSurface : C.surfaceElevated,
                        color: state.masjidAutoSilentEnabled ? C.accent : C.textMuted,
                        fontSize: 11,
                        fontWeight: 600,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                        cursor: 'pointer',
                      }}
                    >
                      <SolarIcon name="volume-mute" weight="LineDuotone" size={13} color={state.masjidAutoSilentEnabled ? C.accent : C.textMuted} />
                      <span>{!dndGranted ? 'Allow DND' : 'Auto-silent'}</span>
                    </button>
                  ) : null}
                  <ToggleSwitch
                    checked={allNamazAlarmsEnabled}
                    label="All Namaz alarms"
                    onChange={handleToggleAllAlarms}
                  />
                </div>
              </div>

              {/* Column Headers */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'minmax(74px, 1.15fr) minmax(76px, 1fr) minmax(80px, 1fr) 36px 36px',
                  alignItems: 'center',
                  gap: 6,
                  padding: '4px 8px 6px',
                  color: '#808080',
                  fontSize: 11,
                  fontWeight: 600,
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em',
                }}
              >
                <span>Prayer</span>
                <span style={{ textAlign: 'right' }}>Azan</span>
                <span style={{ textAlign: 'right' }}>Jama&apos;at</span>
                <span style={{ textAlign: 'center' }}>Alert</span>
                <span style={{ textAlign: 'center' }}>Silent</span>
              </div>

              {FARD_PRAYER_ORDER.map((id) => {
                const cfg = state.fardConfigs[id];
                const azanTime = schedule.fard[id];
                const jamaatTime = resolveJamaatTime(azanTime, cfg, utcOffsetMin);
                const isNextOrCurrent = progress.nextPrayerId === id;
                const label = PRAYER_LABELS[id];

                return (
                  <div
                    key={id}
                    className="taffarus-salah-row"
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'minmax(74px, 1.15fr) minmax(76px, 1fr) minmax(80px, 1fr) 36px 36px',
                      alignItems: 'center',
                      gap: 6,
                      minHeight: 46,
                      padding: '6px 8px',
                      borderRadius: 10,
                      border: 'none',
                      backgroundColor: isNextOrCurrent ? C.accentSurface : 'transparent',
                    }}
                  >
                    {/* Prayer Name */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                      <span
                        aria-hidden="true"
                        style={{
                          width: 6,
                          height: 6,
                          borderRadius: 9999,
                          backgroundColor: isNextOrCurrent ? C.accent : 'transparent',
                          flexShrink: 0,
                        }}
                      />
                      <span
                        style={{
                          color: isNextOrCurrent ? '#FFFFFF' : '#E5E5E5',
                          fontSize: 14,
                          fontWeight: isNextOrCurrent ? 700 : 500,
                        }}
                      >
                        {label}
                      </span>
                    </div>

                    {/* Azan Time */}
                    <div
                      dir="ltr"
                      style={{
                        textAlign: 'right',
                        color: '#C7C7C7',
                        fontSize: 13,
                        fontWeight: 500,
                        fontVariantNumeric: 'tabular-nums',
                        whiteSpace: 'nowrap',
                        unicodeBidi: 'isolate',
                      }}
                    >
                      {formatClockTime(azanTime, utcOffsetMin)}
                    </div>

                    {/* Borderless Tappable Jama'at Time */}
                    <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                      <button
                        type="button"
                        dir="ltr"
                        aria-label={`Edit ${label} Jama'at time, currently ${formatClockTime(jamaatTime, utcOffsetMin)}`}
                        onClick={() => setEditingJamaatPrayer(id)}
                        style={{
                          height: 30,
                          padding: '0 8px',
                          borderRadius: 8,
                          border: 'none',
                          backgroundColor: 'rgba(255, 255, 255, 0.06)',
                          color: isNextOrCurrent ? '#FFFFFF' : '#E5E5E5',
                          fontSize: 13,
                          fontWeight: 600,
                          fontVariantNumeric: 'tabular-nums',
                          cursor: 'pointer',
                          whiteSpace: 'nowrap',
                          unicodeBidi: 'isolate',
                        }}
                      >
                        {formatClockTime(jamaatTime, utcOffsetMin)}
                      </button>
                    </div>

                    {/* Bell Toggle */}
                    <div style={{ display: 'flex', justifyContent: 'center' }}>
                      <button
                        type="button"
                        aria-label={`${cfg.alarmEnabled ? 'Disable' : 'Enable'} ${label} 5-minute reminder`}
                        aria-pressed={cfg.alarmEnabled}
                        onClick={() => handleToggleFardBell(id)}
                        style={{
                          width: 32,
                          height: 32,
                          borderRadius: 9999,
                          border: 'none',
                          backgroundColor: cfg.alarmEnabled ? 'rgba(52, 211, 153, 0.14)' : 'transparent',
                          color: cfg.alarmEnabled ? C.accent : '#7A7A7A',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          cursor: 'pointer',
                        }}
                      >
                        <SolarIcon
                          name={cfg.alarmEnabled ? 'bell' : 'bell-off'}
                          weight={cfg.alarmEnabled ? 'BoldDuotone' : 'LineDuotone'}
                          size={16}
                          color={cfg.alarmEnabled ? C.accent : '#7A7A7A'}
                        />
                      </button>
                    </div>

                    {/* Per-Prayer Silent Toggle */}
                    <div style={{ display: 'flex', justifyContent: 'center' }}>
                      <button
                        type="button"
                        aria-label={`${cfg.autoSilentEnabled ? 'Disable' : 'Enable'} ${label} auto-silent`}
                        aria-pressed={cfg.autoSilentEnabled}
                        onClick={() => setFardAutoSilent(id, !cfg.autoSilentEnabled)}
                        style={{
                          width: 32,
                          height: 32,
                          borderRadius: 9999,
                          border: 'none',
                          backgroundColor:
                            cfg.autoSilentEnabled && isAndroid && state.masjidAutoSilentEnabled
                              ? 'rgba(52, 211, 153, 0.14)'
                              : 'transparent',
                          color: cfg.autoSilentEnabled
                            ? isAndroid && state.masjidAutoSilentEnabled
                              ? C.accent
                              : '#E5E5E5'
                            : '#7A7A7A',
                          opacity: isAndroid ? 1 : 0.72,
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          cursor: 'pointer',
                        }}
                      >
                        <SolarIcon
                          name={cfg.autoSilentEnabled ? 'volume-mute' : 'volume-loud'}
                          weight="LineDuotone"
                          size={16}
                          color={
                            cfg.autoSilentEnabled
                              ? isAndroid && state.masjidAutoSilentEnabled
                                ? C.accent
                                : '#E5E5E5'
                              : '#7A7A7A'
                          }
                        />
                      </button>
                    </div>
                  </div>
                );
              })}

              {/* Compact 1-line Android hint inside card footer */}
              <div
                style={{
                  marginTop: 4,
                  padding: '8px 8px 2px',
                  fontSize: 12,
                  color: '#8E8E8E',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <span>
                  {isAndroid
                    ? 'Alarms & auto-silent sync 5 min before each prayer.'
                    : 'Get full background Azan alarms on Android →'}
                </span>
              </div>
            </section>

            {/* Block 3: Collapsible Borderless Nawafil Section */}
            <section
              aria-label="Nawafil prayer times"
              style={{
                backgroundColor: C.surface,
                border: 'none',
                borderRadius: 16,
                padding: '6px 14px',
                overflow: 'hidden',
              }}
            >
              <button
                type="button"
                aria-expanded={nawafilExpanded}
                onClick={() => setNawafilExpanded((v) => !v)}
                style={{
                  width: '100%',
                  minHeight: 42,
                  padding: '6px 4px',
                  border: 'none',
                  backgroundColor: 'transparent',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  cursor: 'pointer',
                  textAlign: 'left',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ color: C.textPrimary, fontSize: 14, fontWeight: 600 }}>
                    Nawafil
                  </span>
                  <span style={{ color: '#8E8E8E', fontSize: 12 }}>
                    Tahajjud · Ishraq · Chasht
                  </span>
                </div>
                <SolarIcon
                  name={nawafilExpanded ? 'chevron-up' : 'chevron-down'}
                  weight="LineDuotone"
                  size={16}
                  color={C.textMuted}
                />
              </button>

              {nawafilExpanded ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4, paddingBottom: 8 }}>
                  {NAFL_PRAYER_ORDER.map((id) => {
                    const naflData = schedule.nawafil[id];
                    const cfg = state.naflConfigs[id];
                    const label = PRAYER_LABELS[id];
                    const subtitle =
                      id === 'tahajjud'
                        ? `Last third · until ${formatClockTime(naflData.end, utcOffsetMin)}`
                        : id === 'ishraq'
                        ? 'Sunrise +20m'
                        : `${formatClockTime(naflData.start, utcOffsetMin)} – ${formatClockTime(naflData.end, utcOffsetMin)}`;

                    return (
                      <div
                        key={id}
                        className="taffarus-salah-row"
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                          minHeight: 46,
                          padding: '6px 8px',
                          borderRadius: 10,
                          border: 'none',
                        }}
                      >
                        <div style={{ minWidth: 0 }}>
                          <div style={{ color: C.textPrimary, fontSize: 14, fontWeight: 500 }}>
                            {label}
                          </div>
                          <div
                            dir="ltr"
                            style={{
                              color: '#8E8E8E',
                              fontSize: 12,
                              fontVariantNumeric: 'tabular-nums',
                              unicodeBidi: 'isolate',
                            }}
                          >
                            {subtitle}
                          </div>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          {id === 'chasht' && editingChasht ? (
                            <input
                              type="time"
                              aria-label="Chasht reminder time"
                              value={formatHHMM(naflData.anchor, utcOffsetMin)}
                              onChange={(e) => {
                                setChashtCustomTime(e.target.value);
                                setEditingChasht(false);
                              }}
                              onBlur={() => setEditingChasht(false)}
                              autoFocus
                              style={{
                                height: 30,
                                padding: '0 8px',
                                borderRadius: 8,
                                border: 'none',
                                backgroundColor: C.surfaceElevated,
                                color: C.textPrimary,
                                fontSize: 13,
                                fontVariantNumeric: 'tabular-nums',
                              }}
                            />
                          ) : id === 'chasht' ? (
                            <button
                              type="button"
                              dir="ltr"
                              aria-label={`Edit Chasht reminder time, currently ${formatClockTime(naflData.anchor, utcOffsetMin)}`}
                              onClick={() => setEditingChasht(true)}
                              style={{
                                height: 30,
                                padding: '0 8px',
                                borderRadius: 8,
                                border: 'none',
                                backgroundColor: 'rgba(255, 255, 255, 0.06)',
                                color: C.textPrimary,
                                fontSize: 13,
                                fontWeight: 600,
                                fontVariantNumeric: 'tabular-nums',
                                cursor: 'pointer',
                                whiteSpace: 'nowrap',
                                unicodeBidi: 'isolate',
                              }}
                            >
                              {formatClockTime(naflData.anchor, utcOffsetMin)}
                            </button>
                          ) : (
                            <span
                              dir="ltr"
                              style={{
                                color: '#E5E5E5',
                                fontSize: 13,
                                fontWeight: 600,
                                fontVariantNumeric: 'tabular-nums',
                                whiteSpace: 'nowrap',
                                unicodeBidi: 'isolate',
                              }}
                            >
                              {formatClockTime(naflData.anchor, utcOffsetMin)}
                            </span>
                          )}

                          <button
                            type="button"
                            aria-label={`${cfg.alarmEnabled ? 'Disable' : 'Enable'} ${label} 5-minute reminder`}
                            aria-pressed={cfg.alarmEnabled}
                            onClick={() => handleToggleNaflBell(id)}
                            style={{
                              width: 32,
                              height: 32,
                              borderRadius: 9999,
                              border: 'none',
                              backgroundColor: cfg.alarmEnabled ? 'rgba(52, 211, 153, 0.14)' : 'transparent',
                              color: cfg.alarmEnabled ? C.accent : '#7A7A7A',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              cursor: 'pointer',
                            }}
                          >
                            <SolarIcon
                              name={cfg.alarmEnabled ? 'bell' : 'bell-off'}
                              weight={cfg.alarmEnabled ? 'BoldDuotone' : 'LineDuotone'}
                              size={16}
                              color={cfg.alarmEnabled ? C.accent : '#7A7A7A'}
                            />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : null}
            </section>
          </>
        )}
      </div>

      {/* Modals */}
      <CitySelectorModal
        open={cityModalOpen}
        currentCityId={state.location.cityId}
        detectingGps={detectingGps}
        gpsError={gpsError}
        onClose={() => setCityModalOpen(false)}
        onSelectCity={handleSelectCity}
        onDetectGps={handleDetectGps}
      />

      <SalahSettingsModal
        open={settingsModalOpen}
        preset={state.preset}
        madhab={state.madhab}
        minuteOffsets={state.minuteOffsets}
        autoPauseOnAdhan={state.autoPauseOnAdhan}
        onClose={() => setSettingsModalOpen(false)}
        onSelectPreset={setPreset}
        onSelectMadhab={setMadhab}
        onChangeOffset={setPrayerOffset}
        onResetOffsets={() => {
          FARD_PRAYER_ORDER.forEach((id) => setPrayerOffset(id, 0));
        }}
        onToggleAutoPause={setAutoPauseOnAdhan}
      />

      <JamaatEditorModal
        key={editingJamaatPrayer || 'none'}
        prayerId={editingJamaatPrayer}
        azanTime={editingJamaatPrayer ? schedule.fard[editingJamaatPrayer] : null}
        config={editingJamaatPrayer ? state.fardConfigs[editingJamaatPrayer] : null}
        utcOffsetMinutes={utcOffsetMin}
        onClose={() => setEditingJamaatPrayer(null)}
        onSave={(patch) => {
          if (editingJamaatPrayer) {
            updateFardConfig(editingJamaatPrayer, patch);
          }
        }}
      />
    </div>
  );
};
