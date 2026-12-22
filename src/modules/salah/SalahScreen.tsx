import React, { useEffect, useMemo, useState } from 'react';
import { ENCORE } from '../../constants/encoreTheme';
import { MOTION } from '../../theme/tokens';
import { SolarIcon } from '../../components/icons/SolarIcons';
import { useTadabburLanguage } from '../../context/TadabburLanguageContext';
import { CityRecord } from './data/pakistanCities';
import { detectGpsSalahLocation, selectManualCity } from './locationService';
import {
  formatSharedPrayerCountdown,
  usePrayerMinuteClock,
} from './prayerClockStore';
import {
  CALCULATION_PRESETS,
  computeDailySalahSchedule,
  computeDistanceToKaabaKm,
  computePrayerProgress,
  computeQiblaBearing,
  FARD_PRAYER_ORDER,
  FardPrayerId,
  formatHHMM,
  NAFL_PRAYER_ORDER,
  PRAYER_LABELS,
  resolveJamaatTime,
} from './salahEngine';
import {
  formatTimeInTimezone,
  getShortTimezoneAbbr,
  isDifferentFromBrowserTimezone,
  resolveCityTimezone,
} from './salahTimezone';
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
      width: 38,
      height: 22,
      borderRadius: 9999,
      border: `1px solid ${checked ? ENCORE.accentPrimary : ENCORE.borderStrong}`,
      padding: 2,
      backgroundColor: checked ? ENCORE.accentPrimary : 'transparent',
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
        width: 16,
        height: 16,
        borderRadius: '50%',
        backgroundColor: checked ? ENCORE.accentOnPrimary : ENCORE.textSecondary,
      }}
    />
  </button>
);

const SALAH_PRAYER_I18N: Record<'en' | 'ur' | 'ar', Record<string, string>> = {
  en: {
    fajr: 'Fajr',
    dhuhr: 'Dhuhr',
    asr: 'Asr',
    maghrib: 'Maghrib',
    isha: 'Isha',
    tahajjud: 'Tahajjud',
    ishraq: 'Ishraq',
    chasht: 'Chasht',
    nextPrayer: 'Next prayer',
    sunrise: 'Sunrise',
    zawal: 'Zawal',
    sunset: 'Sunset',
    allAlarms: 'All Namaz alarms',
    prayer: 'Prayer',
    azan: 'Azan',
    jamaat: "Jama'at",
    alert: 'Alert',
    silent: 'Silent',
    nawafil: 'Nawafil',
    lastThirdUntil: 'Last third · until',
    sunrisePlus20: 'Sunrise +20m',
    qiblaDirection: 'Qibla direction',
    fromNorth: 'from True North',
    hanafi: 'Hanafi',
    shafii: "Shafi'i",
    city: 'City',
    gps: 'GPS',
    useGps: 'Use GPS',
    locating: 'Locating…',
    allowDnd: 'Allow DND',
    autoSilent: 'Auto-silent',
    selectedCity: 'Selected city',
    detectedGps: 'Detected GPS',
    androidHint: 'Background Azan alarms available on Android',
    androidSyncHint: 'Syncs 5 min before prayer',
    calibrationNote: 'Hold device flat and move in a figure-8 to calibrate the magnetic sensor. For sun alignment (Rasad al-Qiblat), stand a vertical stick on May 27–28 or July 15–16 when the sun passes directly over the Kaaba.',
    enableCompass: 'Enable live compass',
    compassLive: 'Live compass active',
    compassUnavailable: 'Static bearing shown — align the N mark with True North using a physical compass.',
    distanceToKaaba: 'Distance to Kaaba',
    formulaNote: 'Spherical great-circle azimuth · Kaaba 21.4225°N, 39.8262°E',
  },
  ur: {
    fajr: 'فجر',
    dhuhr: 'ظہر',
    asr: 'عصر',
    maghrib: 'مغرب',
    isha: 'عشاء',
    tahajjud: 'تہجد',
    ishraq: 'اشراق',
    chasht: 'چاشت',
    nextPrayer: 'اگلی نماز',
    sunrise: 'طلوع',
    zawal: 'زوال',
    sunset: 'غروب',
    allAlarms: 'تمام نماز الارم',
    prayer: 'نماز',
    azan: 'اذان',
    jamaat: 'جماعت',
    alert: 'الارم',
    silent: 'سائلنٹ',
    nawafil: 'نوافل',
    lastThirdUntil: 'آخری تہائی تا',
    sunrisePlus20: 'طلوع کے ۲۰ منٹ بعد',
    qiblaDirection: 'سمتِ قبلہ',
    fromNorth: 'حقیقی شمال سے',
    hanafi: 'حنفی',
    shafii: 'شافعی',
    city: 'شہر',
    gps: 'جی پی ایس',
    useGps: 'جی پی ایس',
    locating: 'تلاش…',
    allowDnd: 'اجازت دیں',
    autoSilent: 'آٹو سائلنٹ',
    selectedCity: 'منتخب شہر',
    detectedGps: 'جی پی ایس مقام',
    androidHint: 'اینڈرائیڈ پر اذان الارم دستیاب ہیں',
    androidSyncHint: 'نماز سے ۵ منٹ پہلے',
    calibrationNote: 'کمپاس کو کیلیبریٹ کرنے کے لیے فون کو ۸ کی شکل میں گھمائیں۔ رصد القبلۃ کے مطابق ۲۷–۲۸ مئی یا ۱۵–۱۶ جولائی کو سورج عین کعبہ کے اوپر ہوتا ہے۔',
    enableCompass: 'لائیو کمپاس شروع کریں',
    compassLive: 'لائیو کمپاس فعال',
    compassUnavailable: 'حقیقی شمال کے مطابق درست سمتِ قبلہ دکھائی جا رہی ہے۔',
    distanceToKaaba: 'کعبہ شریف سے فاصلہ',
    formulaNote: 'عظیم دائروی حساب · کعبہ 21.4225°N, 39.8262°E',
  },
  ar: {
    fajr: 'الفجر',
    dhuhr: 'الظهر',
    asr: 'العصر',
    maghrib: 'المغرب',
    isha: 'العشاء',
    tahajjud: 'التهجد',
    ishraq: 'الإشراق',
    chasht: 'الضحى',
    nextPrayer: 'الصلاة القادمة',
    sunrise: 'الشروق',
    zawal: 'الزوال',
    sunset: 'الغروب',
    allAlarms: 'تنبيهات الصلوات',
    prayer: 'الصلاة',
    azan: 'الأذان',
    jamaat: 'الجماعة',
    alert: 'تنبيه',
    silent: 'صامت',
    nawafil: 'النوافل',
    lastThirdUntil: 'الثلث الأخير حتى',
    sunrisePlus20: 'بعد الشروق ٢٠ د',
    qiblaDirection: 'اتجاه القبلة',
    fromNorth: 'من الشمال الحقيقي',
    hanafi: 'حنفي',
    shafii: 'شافعي',
    city: 'مدينة',
    gps: 'GPS',
    useGps: 'تحديد GPS',
    locating: 'جارٍ التحديد…',
    allowDnd: 'إذن الصامت',
    autoSilent: 'صامت تلقائي',
    selectedCity: 'المدينة المختارة',
    detectedGps: 'موقع GPS',
    androidHint: 'تنبيهات الأذان متوفرة على أندرويد',
    androidSyncHint: 'قبل الصلاة بـ ٥ دقائق',
    calibrationNote: 'حرّك الهاتف على شكل 8 لمعايرة البوصلة. ولطريقة رصد القبلة تتعامد الشمس على الكعبة يومي ٢٧–٢٨ مايو و١٥–١٦ يوليو.',
    enableCompass: 'تفعيل البوصلة الحية',
    compassLive: 'البوصلة الحية مفعلة',
    compassUnavailable: 'يُعرض الاتجاه الثابت من الشمال الحقيقي.',
    distanceToKaaba: 'المسافة إلى الكعبة',
    formulaNote: 'حساب الدائرة العظمى · الكعبة 21.4225°N, 39.8262°E',
  },
};

export const SalahScreen: React.FC<SalahScreenProps> = ({
  onBack,
  initialSection = 'times',
}) => {
  const { language, isRtl, formatNumber } = useTadabburLanguage();
  const uiLang: 'en' | 'ur' | 'ar' =
    language === 'ur' ? 'ur' : language === 'ar' ? 'ar' : 'en';
  const isUrdu = uiLang === 'ur';
  const t = SALAH_PRAYER_I18N[uiLang];
  const scriptFont = isUrdu
    ? "'Noto Nastaliq Urdu', 'Jameel Noori Nastaleeq', 'Noto Naskh Arabic', serif"
    : uiLang === 'ar'
    ? "'Noto Naskh Arabic', 'Amiri', 'Inter', system-ui, sans-serif"
    : undefined;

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

  const minuteNowMs = usePrayerMinuteClock();
  const now = useMemo(() => new Date(minuteNowMs), [minuteNowMs]);
  const [activeView, setActiveView] = useState<'times' | 'qibla'>(initialSection);
  const [cityModalOpen, setCityModalOpen] = useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [editingJamaatPrayer, setEditingJamaatPrayer] = useState<FardPrayerId | null>(null);
  const [nawafilExpanded, setNawafilExpanded] = useState(true);
  const [editingChasht, setEditingChasht] = useState(false);
  const [detectingGps, setDetectingGps] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [gpsSuccess, setGpsSuccess] = useState<string | null>(null);

  // Live magnetic compass heading for Qibla view (relative to True North when available)
  const [deviceHeading, setDeviceHeading] = useState<number | null>(null);
  const [compassActive, setCompassActive] = useState(false);

  const isAndroid = useMemo(() => isAndroidCapacitor(), []);
  const [dndGranted, setDndGranted] = useState<boolean>(false);

  useEffect(() => {
    setActiveView(initialSection);
  }, [initialSection]);

  useEffect(() => {
    if (activeView !== 'qibla' || typeof window === 'undefined') return;
    const onOrientation = (ev: DeviceOrientationEvent) => {
      const webkitHeading = (ev as unknown as { webkitCompassHeading?: number }).webkitCompassHeading;
      if (typeof webkitHeading === 'number' && Number.isFinite(webkitHeading)) {
        setDeviceHeading(webkitHeading);
        setCompassActive(true);
      } else if (ev.absolute && typeof ev.alpha === 'number' && Number.isFinite(ev.alpha)) {
        setDeviceHeading((360 - ev.alpha) % 360);
        setCompassActive(true);
      }
    };
    window.addEventListener('deviceorientationabsolute', onOrientation as EventListener, true);
    window.addEventListener('deviceorientation', onOrientation as EventListener, true);
    return () => {
      window.removeEventListener('deviceorientationabsolute', onOrientation as EventListener, true);
      window.removeEventListener('deviceorientation', onOrientation as EventListener, true);
    };
  }, [activeView]);

  const handleRequestCompassPermission = async () => {
    if (typeof window === 'undefined') return;
    const DOE = window.DeviceOrientationEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };
    if (typeof DOE?.requestPermission === 'function') {
      try {
        const res = await DOE.requestPermission();
        if (res === 'granted') setCompassActive(true);
      } catch {
        // ignore
      }
    }
  };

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

  useEffect(() => {
    syncSalahSchedules(state, new Date()).catch(() => {});
  }, [state]);

  const calcConfig = useMemo(() => toCalculationConfig(state), [state]);
  const cityTz = useMemo(
    () =>
      resolveCityTimezone({
        id: state.location.cityId,
        countryCode: state.location.countryCode,
        timezone: state.location.timezone,
      }),
    [state.location.cityId, state.location.countryCode, state.location.timezone]
  );
  const showTzBadge = useMemo(() => isDifferentFromBrowserTimezone(cityTz), [cityTz]);
  const tzAbbr = useMemo(() => getShortTimezoneAbbr(now, cityTz), [now, cityTz]);
  const fmtTime = (d: Date) => formatTimeInTimezone(d, cityTz, 'en-US');
  const schedule = useMemo(
    () => computeDailySalahSchedule(calcConfig, now),
    [calcConfig, now]
  );
  const progress = useMemo(
    () => computePrayerProgress(calcConfig, now),
    [calcConfig, now]
  );
  const sharedCountdown = useMemo(
    () => formatSharedPrayerCountdown(progress.nextPrayerTime, minuteNowMs, uiLang, formatNumber),
    [progress.nextPrayerTime, minuteNowMs, uiLang, formatNumber]
  );

  const exactBearing = useMemo(
    () => computeQiblaBearing(state.location.latitude, state.location.longitude),
    [state.location.latitude, state.location.longitude]
  );
  const distanceKm = useMemo(
    () => computeDistanceToKaabaKm(state.location.latitude, state.location.longitude),
    [state.location.latitude, state.location.longitude]
  );
  const bearingDeg = Math.round(exactBearing);
  const needleRotation =
    deviceHeading !== null ? (exactBearing - deviceHeading + 360) % 360 : exactBearing;
  const isAlignedToQibla =
    deviceHeading !== null &&
    (Math.abs(needleRotation) <= 4 || Math.abs(needleRotation - 360) <= 4);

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
    setGpsSuccess(null);
    setCityModalOpen(false);
  };

  const handleDetectGps = async () => {
    setDetectingGps(true);
    setGpsError(null);
    setGpsSuccess(null);
    try {
      const res = await detectGpsSalahLocation();
      if (res.ok) {
        setLocation(res.location);
        setGpsSuccess(`Updated via GPS · ${res.location.pillLabel}`);
        setCityModalOpen(false);
      } else {
        setGpsError(res.error || 'Unable to detect GPS location');
      }
    } finally {
      setDetectingGps(false);
    }
  };

  const locationDisplay = showTzBadge
    ? `${state.location.pillLabel} · ${tzAbbr}`
    : state.location.pillLabel;

  const hairline = `1px solid ${ENCORE.borderSubtle}`;

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      lang={uiLang}
      data-testid="salah-screen-root"
      style={{
        minHeight: '100%',
        width: '100%',
        backgroundColor: ENCORE.bgCanvas,
        color: ENCORE.textPrimary,
        boxSizing: 'border-box',
        direction: isRtl ? 'rtl' : 'ltr',
        textAlign: isRtl ? 'right' : 'left',
        fontFamily: scriptFont,
        paddingBottom: 120,
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 880,
          margin: '0 auto',
          padding: '0 20px',
          boxSizing: 'border-box',
        }}
      >
        {/* Full-Screen Top Header — Open hairline bar, zero boxes */}
        <header
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            minHeight: 58,
            borderBottom: hairline,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            {onBack ? (
              <button
                type="button"
                aria-label="Back"
                onClick={onBack}
                style={{
                  width: 34,
                  height: 34,
                  border: 'none',
                  background: 'transparent',
                  color: ENCORE.textPrimary,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  flexShrink: 0,
                  padding: 0,
                }}
              >
                <SolarIcon name="arrow-left" weight="LineDuotone" size={20} color="currentColor" />
              </button>
            ) : null}

            <h1
              style={{
                margin: 0,
                fontSize: 18,
                fontWeight: 600,
                color: ENCORE.textHeading,
                whiteSpace: 'nowrap',
              }}
            >
              {activeView === 'qibla' ? t.qiblaDirection : 'Salah'}
            </h1>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexShrink: 0 }}>
            <button
              type="button"
              onClick={() => setActiveView('times')}
              aria-pressed={activeView === 'times'}
              style={{
                border: 'none',
                borderBottom: activeView === 'times' ? `2px solid ${ENCORE.accentPrimary}` : '2px solid transparent',
                background: 'transparent',
                color: activeView === 'times' ? ENCORE.textHeading : ENCORE.textSecondary,
                fontSize: 13.5,
                fontWeight: activeView === 'times' ? 600 : 500,
                padding: '6px 0',
                cursor: 'pointer',
              }}
            >
              Times
            </button>
            <button
              type="button"
              onClick={() => setActiveView('qibla')}
              aria-pressed={activeView === 'qibla'}
              style={{
                border: 'none',
                borderBottom: activeView === 'qibla' ? `2px solid ${ENCORE.accentPrimary}` : '2px solid transparent',
                background: 'transparent',
                color: activeView === 'qibla' ? ENCORE.textHeading : ENCORE.textSecondary,
                fontSize: 13.5,
                fontWeight: activeView === 'qibla' ? 600 : 500,
                padding: '6px 0',
                cursor: 'pointer',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              Qibla {bearingDeg}°
            </button>
            <button
              type="button"
              aria-label="Salah calculation settings"
              onClick={() => setSettingsModalOpen(true)}
              style={{
                width: 34,
                height: 34,
                border: 'none',
                background: 'transparent',
                color: ENCORE.textPrimary,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                padding: 0,
              }}
            >
              <SolarIcon name="settings" weight="LineDuotone" size={18} color="currentColor" />
            </button>
          </div>
        </header>

        {/* Location & Direct GPS Bar */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '8px 16px',
            padding: '14px 0',
            borderBottom: hairline,
          }}
        >
          <button
            type="button"
            aria-label={`Change location, current ${state.location.pillLabel}`}
            onClick={() => setCityModalOpen(true)}
            style={{
              border: 'none',
              background: 'transparent',
              color: ENCORE.textPrimary,
              fontSize: 14,
              fontWeight: 600,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              cursor: 'pointer',
              padding: 0,
            }}
          >
            <SolarIcon name="map-point" weight="LineDuotone" size={16} color="currentColor" />
            <span dir="ltr" data-testid="salah-location-pill" style={{ unicodeBidi: 'isolate' }}>
              {locationDisplay}
            </span>
            <span style={{ fontSize: 12, fontWeight: 400, color: ENCORE.textSubdued }}>
              · {state.location.source === 'gps' ? t.gps : t.city}
            </span>
            <SolarIcon name="chevron-down" weight="LineDuotone" size={14} color={ENCORE.textSubdued} />
          </button>

          <button
            type="button"
            onClick={() => void handleDetectGps()}
            disabled={detectingGps}
            data-testid="salah-gps-detect-btn"
            style={{
              border: 'none',
              background: 'transparent',
              color: ENCORE.textPrimary,
              fontSize: 13,
              fontWeight: 600,
              textDecoration: 'underline',
              textUnderlineOffset: '0.2em',
              cursor: detectingGps ? 'wait' : 'pointer',
              padding: 0,
              opacity: detectingGps ? 0.6 : 1,
            }}
          >
            {detectingGps ? t.locating : t.useGps}
          </button>
        </div>

        {gpsError ? (
          <div
            role="alert"
            style={{
              padding: '10px 0',
              fontSize: 12.5,
              color: ENCORE.textPrimary,
              borderBottom: hairline,
            }}
          >
            {gpsError}
          </div>
        ) : gpsSuccess ? (
          <div
            role="status"
            style={{
              padding: '10px 0',
              fontSize: 12.5,
              color: ENCORE.textSecondary,
              borderBottom: hairline,
            }}
          >
            {gpsSuccess}
          </div>
        ) : null}

        {activeView === 'qibla' ? (
          /* Open Monochrome Great-Circle Qibla Compass (Dawat-e-Islami / spherical geodetic formula) */
          <section
            aria-label="Qibla Compass"
            style={{
              padding: '36px 0',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 20,
            }}
          >
            <div style={{ textAlign: 'center' }}>
              <div
                style={{
                  color: ENCORE.textSubdued,
                  fontSize: 11.5,
                  fontWeight: 600,
                  letterSpacing: isRtl ? 0 : '0.08em',
                  textTransform: isRtl ? 'none' : 'uppercase',
                }}
              >
                {t.qiblaDirection}
              </div>
              <div
                style={{
                  color: ENCORE.textHeading,
                  fontSize: 40,
                  fontWeight: 700,
                  fontVariantNumeric: 'tabular-nums',
                  marginTop: 6,
                  letterSpacing: '-0.03em',
                }}
              >
                <span dir="ltr">{exactBearing.toFixed(1)}°</span>
              </div>
              <div style={{ fontSize: 13, color: ENCORE.textSecondary, marginTop: 2 }}>
                {t.fromNorth} · {t.distanceToKaaba}: <span dir="ltr" style={{ fontVariantNumeric: 'tabular-nums' }}>{distanceKm.toLocaleString()} km</span>
              </div>
            </div>

            <svg
              width="240"
              height="240"
              viewBox="0 0 220 220"
              role="img"
              aria-label={`Qibla bearing ${exactBearing.toFixed(1)} degrees from True North`}
            >
              {/* Outer hairline ring */}
              <circle
                cx="110"
                cy="110"
                r="98"
                stroke={ENCORE.borderStrong}
                strokeWidth="1"
                fill="none"
              />
              {/* Inner reference ring */}
              <circle
                cx="110"
                cy="110"
                r="74"
                stroke={ENCORE.borderSubtle}
                strokeWidth="1"
                fill="none"
              />
              {/* Cardinal ticks */}
              <text x="110" y="28" textAnchor="middle" fill={ENCORE.textHeading} fontSize="12" fontWeight="700">N</text>
              <text x="110" y="200" textAnchor="middle" fill={ENCORE.textSubdued} fontSize="11" fontWeight="500">S</text>
              <text x="196" y="114" textAnchor="middle" fill={ENCORE.textSubdued} fontSize="11" fontWeight="500">E</text>
              <text x="24" y="114" textAnchor="middle" fill={ENCORE.textSubdued} fontSize="11" fontWeight="500">W</text>

              {/* Qibla Bearing Pointer */}
              <g transform={`rotate(${needleRotation.toFixed(1)} 110 110)`}>
                <polygon
                  points="110,32 117,114 110,100 103,114"
                  fill={ENCORE.accentPrimary}
                />
                <polygon
                  points="110,186 115,114 110,124 105,114"
                  fill={ENCORE.borderSubtle}
                />
                {/* Minimal Kaaba square marker at tip */}
                <rect x="105" y="22" width="10" height="10" fill={ENCORE.accentPrimary} />
              </g>
              <circle cx="110" cy="110" r="4" fill={ENCORE.textHeading} />
            </svg>

            {isAlignedToQibla ? (
              <div style={{ fontSize: 13, fontWeight: 700, color: ENCORE.textHeading }}>
                Aligned with Qibla
              </div>
            ) : null}

            <div style={{ fontSize: 12.5, color: ENCORE.textSecondary, textAlign: 'center', fontVariantNumeric: 'tabular-nums' }}>
              {compassActive ? t.compassLive : t.compassUnavailable}
              {!compassActive && typeof window !== 'undefined' && 'DeviceOrientationEvent' in window && typeof (window.DeviceOrientationEvent as unknown as { requestPermission?: () => void }).requestPermission === 'function' ? (
                <>
                  {' '}
                  <button
                    type="button"
                    onClick={() => void handleRequestCompassPermission()}
                    style={{
                      border: 'none',
                      background: 'transparent',
                      color: ENCORE.textHeading,
                      fontWeight: 600,
                      textDecoration: 'underline',
                      cursor: 'pointer',
                      padding: 0,
                    }}
                  >
                    {t.enableCompass}
                  </button>
                </>
              ) : null}
            </div>

            <div style={{ width: '100%', maxWidth: 520, borderTop: hairline, paddingTop: 16, display: 'flex', flexDirection: 'column', gap: 6, textAlign: 'center' }}>
              <div style={{ color: ENCORE.textSecondary, fontSize: 12.5, fontVariantNumeric: 'tabular-nums' }}>
                {state.location.source === 'gps' ? t.detectedGps : t.selectedCity}:{' '}
                <span dir="ltr" style={{ unicodeBidi: 'isolate' }}>
                  {locationDisplay} ({state.location.latitude.toFixed(4)}°N, {state.location.longitude.toFixed(4)}°E)
                </span>
              </div>
              <div style={{ color: ENCORE.textSubdued, fontSize: 11.5 }}>
                {t.formulaNote}
              </div>
              <div
                data-testid="qibla-calibration-note"
                style={{ color: ENCORE.textSubdued, fontSize: 12, lineHeight: isUrdu ? 2.1 : 1.55, marginTop: 4 }}
              >
                {t.calibrationNote}
              </div>
            </div>
          </section>
        ) : (
          <>
            {/* Open Next Prayer Hero — Directly on canvas, zero boxes, zero gradients */}
            <section
              aria-label="Next prayer summary"
              style={{
                padding: '28px 0 22px',
                borderBottom: hairline,
                display: 'flex',
                flexDirection: 'column',
                gap: 14,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'baseline',
                  justifyContent: 'space-between',
                  gap: 16,
                  flexWrap: 'wrap',
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div
                    data-testid="salah-next-countdown"
                    style={{
                      color: ENCORE.textSubdued,
                      fontSize: 11.5,
                      fontWeight: 600,
                      letterSpacing: isRtl ? 0 : '0.07em',
                      textTransform: isRtl ? 'none' : 'uppercase',
                      marginBottom: 6,
                      lineHeight: isUrdu ? 2.1 : 1.4,
                    }}
                  >
                    {isRtl
                      ? `${t.nextPrayer}  |  ${sharedCountdown.text}`
                      : `${t.nextPrayer} · in ${sharedCountdown.text}`}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 14, flexWrap: 'wrap' }}>
                    <span
                      style={{
                        color: ENCORE.textHeading,
                        fontSize: 38,
                        fontWeight: 700,
                        letterSpacing: isRtl ? 0 : '-0.03em',
                        lineHeight: isUrdu ? 1.8 : 1.05,
                      }}
                    >
                      {t[progress.nextPrayerId] || progress.nextPrayerLabel}
                    </span>
                    <span
                      dir="ltr"
                      data-testid="salah-next-time"
                      style={{
                        color: ENCORE.textPrimary,
                        fontSize: 26,
                        fontWeight: 500,
                        fontVariantNumeric: 'tabular-nums',
                        unicodeBidi: 'isolate',
                      }}
                    >
                      {fmtTime(progress.nextPrayerTime)}
                    </span>
                  </div>
                </div>

                <span
                  data-testid="salah-method-summary"
                  style={{ color: ENCORE.textSubdued, fontSize: 12.5, fontWeight: 500 }}
                >
                  {state.madhab === 'hanafi' ? t.hanafi : t.shafii}
                  {isRtl ? '  |  ' : ' · '}
                  <span dir="ltr" style={{ unicodeBidi: 'isolate' }}>{presetShortLabel}</span>
                </span>
              </div>

              {/* Minimal 2px Monochrome Progress Rule */}
              <div
                aria-hidden="true"
                style={{
                  width: '100%',
                  height: 2,
                  backgroundColor: ENCORE.borderSubtle,
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    width: `${Math.round(progress.progressRatio * 100)}%`,
                    height: '100%',
                    backgroundColor: ENCORE.accentPrimary,
                    transition: `width ${MOTION.slow}ms linear`,
                  }}
                />
              </div>

              <div
                dir={isRtl ? 'rtl' : 'ltr'}
                data-testid="salah-sun-boundaries"
                style={{
                  color: ENCORE.textSecondary,
                  fontSize: 12.5,
                  fontVariantNumeric: 'tabular-nums',
                  lineHeight: isUrdu ? 2.1 : 1.4,
                  unicodeBidi: 'isolate',
                }}
              >
                {t.sunrise}{' '}
                <span dir="ltr" style={{ unicodeBidi: 'isolate' }}>{fmtTime(schedule.makruh.sunrise.start)}</span>
                {isRtl ? '  |  ' : ' · '}
                {t.zawal}{' '}
                <span dir="ltr" style={{ unicodeBidi: 'isolate' }}>{fmtTime(schedule.makruh.zawal.start)}</span>
                {isRtl ? '  |  ' : ' · '}
                {t.sunset}{' '}
                <span dir="ltr" style={{ unicodeBidi: 'isolate' }}>{fmtTime(schedule.makruh.sunset.start)}</span>
              </div>
            </section>

            {/* Open 5-Row Fard Prayer Table — Hairline dividers only */}
            <section
              aria-label="Daily Fard prayers"
              style={{ paddingTop: 18 }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  paddingBottom: 14,
                  borderBottom: hairline,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <SolarIcon
                    name={allNamazAlarmsEnabled ? 'bell' : 'bell-off'}
                    weight="LineDuotone"
                    size={17}
                    color={ENCORE.textPrimary}
                  />
                  <span style={{ color: ENCORE.textPrimary, fontSize: 14, fontWeight: 600 }}>
                    {t.allAlarms}
                  </span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  {isAndroid ? (
                    <button
                      type="button"
                      onClick={handleToggleMasjidAutoSilent}
                      style={{
                        border: 'none',
                        background: 'transparent',
                        color: ENCORE.textPrimary,
                        fontSize: 12.5,
                        fontWeight: 600,
                        textDecoration: 'underline',
                        cursor: 'pointer',
                        padding: 0,
                      }}
                    >
                      {!dndGranted ? t.allowDnd : t.autoSilent}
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
                  gridTemplateColumns: 'minmax(84px, 1.3fr) minmax(80px, 1fr) minmax(86px, 1fr) 44px 44px',
                  alignItems: 'center',
                  gap: 8,
                  padding: '12px 0 8px',
                  color: ENCORE.textSubdued,
                  fontSize: 11,
                  fontWeight: 600,
                  textTransform: 'uppercase',
                  letterSpacing: isRtl ? 0 : '0.06em',
                  borderBottom: hairline,
                }}
              >
                <span>{t.prayer}</span>
                <span style={{ textAlign: isRtl ? 'left' : 'right' }}>{t.azan}</span>
                <span style={{ textAlign: isRtl ? 'left' : 'right' }}>{t.jamaat}</span>
                <span style={{ textAlign: 'center' }}>{t.alert}</span>
                <span style={{ textAlign: 'center' }}>{t.silent}</span>
              </div>

              {FARD_PRAYER_ORDER.map((id) => {
                const cfg = state.fardConfigs[id];
                const azanTime = schedule.fard[id];
                const jamaatTime = resolveJamaatTime(azanTime, cfg, cityTz);
                const isNextOrCurrent = progress.nextPrayerId === id;
                const label = t[id] || PRAYER_LABELS[id];

                return (
                  <div
                    key={id}
                    className="taffarus-salah-row"
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'minmax(84px, 1.3fr) minmax(80px, 1fr) minmax(86px, 1fr) 44px 44px',
                      alignItems: 'center',
                      gap: 8,
                      minHeight: 54,
                      padding: '8px 0',
                      borderBottom: hairline,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                      <span
                        aria-hidden="true"
                        style={{
                          width: 6,
                          height: 6,
                          borderRadius: 9999,
                          backgroundColor: isNextOrCurrent ? ENCORE.accentPrimary : 'transparent',
                          flexShrink: 0,
                        }}
                      />
                      <span
                        style={{
                          color: isNextOrCurrent ? ENCORE.textHeading : ENCORE.textPrimary,
                          fontSize: 15,
                          fontWeight: isNextOrCurrent ? 700 : 500,
                        }}
                      >
                        {label}
                      </span>
                    </div>

                    <div
                      dir="ltr"
                      data-testid={`salah-azan-${id}`}
                      style={{
                        textAlign: isRtl ? 'left' : 'right',
                        color: ENCORE.textSecondary,
                        fontSize: 14,
                        fontWeight: 500,
                        fontVariantNumeric: 'tabular-nums',
                        whiteSpace: 'nowrap',
                        unicodeBidi: 'isolate',
                      }}
                    >
                      {fmtTime(azanTime)}
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                      <button
                        type="button"
                        dir="ltr"
                        data-testid={`salah-jamaat-${id}`}
                        aria-label={`Edit ${PRAYER_LABELS[id]} Jama'at time, currently ${fmtTime(jamaatTime)}`}
                        onClick={() => setEditingJamaatPrayer(id)}
                        style={{
                          border: 'none',
                          background: 'transparent',
                          color: isNextOrCurrent ? ENCORE.textHeading : ENCORE.textPrimary,
                          fontSize: 14,
                          fontWeight: 600,
                          fontVariantNumeric: 'tabular-nums',
                          textDecoration: 'underline',
                          textDecorationColor: ENCORE.borderSubtle,
                          textUnderlineOffset: '0.2em',
                          cursor: 'pointer',
                          whiteSpace: 'nowrap',
                          unicodeBidi: 'isolate',
                          padding: '4px 0',
                        }}
                      >
                        {fmtTime(jamaatTime)}
                      </button>
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'center' }}>
                      <button
                        type="button"
                        aria-label={`${cfg.alarmEnabled ? 'Disable' : 'Enable'} ${label} 5-minute reminder`}
                        aria-pressed={cfg.alarmEnabled}
                        onClick={() => handleToggleFardBell(id)}
                        style={{
                          width: 34,
                          height: 34,
                          border: 'none',
                          background: 'transparent',
                          color: cfg.alarmEnabled ? ENCORE.textHeading : ENCORE.textSubdued,
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          cursor: 'pointer',
                          padding: 0,
                        }}
                      >
                        <SolarIcon
                          name={cfg.alarmEnabled ? 'bell' : 'bell-off'}
                          weight={cfg.alarmEnabled ? 'BoldDuotone' : 'LineDuotone'}
                          size={17}
                          color="currentColor"
                        />
                      </button>
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'center' }}>
                      <button
                        type="button"
                        aria-label={`${cfg.autoSilentEnabled ? 'Disable' : 'Enable'} ${label} auto-silent`}
                        aria-pressed={cfg.autoSilentEnabled}
                        onClick={() => setFardAutoSilent(id, !cfg.autoSilentEnabled)}
                        style={{
                          width: 34,
                          height: 34,
                          border: 'none',
                          background: 'transparent',
                          color: cfg.autoSilentEnabled ? ENCORE.textPrimary : ENCORE.textSubdued,
                          opacity: isAndroid ? 1 : 0.65,
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          cursor: 'pointer',
                          padding: 0,
                        }}
                      >
                        <SolarIcon
                          name={cfg.autoSilentEnabled ? 'volume-mute' : 'volume-loud'}
                          weight="LineDuotone"
                          size={17}
                          color="currentColor"
                        />
                      </button>
                    </div>
                  </div>
                );
              })}

              <div
                style={{
                  padding: '12px 0 4px',
                  fontSize: 12,
                  color: ENCORE.textSubdued,
                }}
              >
                {isAndroid ? t.androidSyncHint : t.androidHint}
              </div>
            </section>

            {/* Open Collapsible Nawafil Section */}
            <section
              aria-label="Nawafil prayer times"
              style={{ marginTop: 22, borderTop: hairline }}
            >
              <button
                type="button"
                aria-expanded={nawafilExpanded}
                onClick={() => setNawafilExpanded((v) => !v)}
                style={{
                  width: '100%',
                  minHeight: 48,
                  padding: '12px 0',
                  border: 'none',
                  background: 'transparent',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  cursor: 'pointer',
                  textAlign: 'left',
                  borderBottom: nawafilExpanded ? hairline : 'none',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={{ color: ENCORE.textHeading, fontSize: 14.5, fontWeight: 600 }}>
                    {t.nawafil}
                  </span>
                  <span style={{ color: ENCORE.textSubdued, fontSize: 12.5 }}>
                    {t.tahajjud}{isRtl ? ' | ' : ' · '}{t.ishraq}{isRtl ? ' | ' : ' · '}{t.chasht}
                  </span>
                </div>
                <SolarIcon
                  name={nawafilExpanded ? 'chevron-up' : 'chevron-down'}
                  weight="LineDuotone"
                  size={16}
                  color={ENCORE.textSecondary}
                />
              </button>

              {nawafilExpanded ? (
                <div>
                  {NAFL_PRAYER_ORDER.map((id) => {
                    const naflData = schedule.nawafil[id];
                    const cfg = state.naflConfigs[id];
                    const label = t[id] || PRAYER_LABELS[id];
                    const subtitle =
                      id === 'tahajjud'
                        ? `${t.lastThirdUntil} ${fmtTime(naflData.end)}`
                        : id === 'ishraq'
                        ? t.sunrisePlus20
                        : `${fmtTime(naflData.start)} – ${fmtTime(naflData.end)}`;

                    return (
                      <div
                        key={id}
                        className="taffarus-salah-row"
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 12,
                          minHeight: 54,
                          padding: '8px 0',
                          borderBottom: hairline,
                        }}
                      >
                        <div style={{ minWidth: 0 }}>
                          <div style={{ color: ENCORE.textPrimary, fontSize: 14.5, fontWeight: 500 }}>
                            {label}
                          </div>
                          <div
                            dir="ltr"
                            style={{
                              color: ENCORE.textSubdued,
                              fontSize: 12,
                              fontVariantNumeric: 'tabular-nums',
                              unicodeBidi: 'isolate',
                            }}
                          >
                            {subtitle}
                          </div>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                          {id === 'chasht' && editingChasht ? (
                            <input
                              type="time"
                              aria-label="Chasht reminder time"
                              value={formatHHMM(naflData.anchor, cityTz)}
                              onChange={(e) => {
                                setChashtCustomTime(e.target.value);
                                setEditingChasht(false);
                              }}
                              onBlur={() => setEditingChasht(false)}
                              autoFocus
                              style={{
                                height: 30,
                                padding: '0 6px',
                                border: 'none',
                                borderBottom: `1px solid ${ENCORE.borderStrong}`,
                                backgroundColor: 'transparent',
                                color: ENCORE.textPrimary,
                                fontSize: 13.5,
                                fontVariantNumeric: 'tabular-nums',
                              }}
                            />
                          ) : id === 'chasht' ? (
                            <button
                              type="button"
                              dir="ltr"
                              aria-label={`Edit Chasht reminder time, currently ${fmtTime(naflData.anchor)}`}
                              onClick={() => setEditingChasht(true)}
                              style={{
                                border: 'none',
                                background: 'transparent',
                                color: ENCORE.textPrimary,
                                fontSize: 14,
                                fontWeight: 600,
                                fontVariantNumeric: 'tabular-nums',
                                textDecoration: 'underline',
                                textDecorationColor: ENCORE.borderSubtle,
                                cursor: 'pointer',
                                whiteSpace: 'nowrap',
                                unicodeBidi: 'isolate',
                                padding: '4px 0',
                              }}
                            >
                              {fmtTime(naflData.anchor)}
                            </button>
                          ) : (
                            <span
                              dir="ltr"
                              data-testid={`salah-nafl-${id}`}
                              style={{
                                color: ENCORE.textPrimary,
                                fontSize: 14,
                                fontWeight: 600,
                                fontVariantNumeric: 'tabular-nums',
                                whiteSpace: 'nowrap',
                                unicodeBidi: 'isolate',
                              }}
                            >
                              {fmtTime(naflData.anchor)}
                            </span>
                          )}

                          <button
                            type="button"
                            aria-label={`${cfg.alarmEnabled ? 'Disable' : 'Enable'} ${label} 5-minute reminder`}
                            aria-pressed={cfg.alarmEnabled}
                            onClick={() => handleToggleNaflBell(id)}
                            style={{
                              width: 34,
                              height: 34,
                              border: 'none',
                              background: 'transparent',
                              color: cfg.alarmEnabled ? ENCORE.textHeading : ENCORE.textSubdued,
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              cursor: 'pointer',
                              padding: 0,
                            }}
                          >
                            <SolarIcon
                              name={cfg.alarmEnabled ? 'bell' : 'bell-off'}
                              weight={cfg.alarmEnabled ? 'BoldDuotone' : 'LineDuotone'}
                              size={17}
                              color="currentColor"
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
        timeZone={cityTz}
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
