/**
 * Taffarus Global Notification Centre & Personal Tadabbur Companion — Core Types
 * Zero AI dependencies. 100% deterministic math, state machines & YugabyteDB YSQL.
 */

export type PrayerCalcMethodKey =
  | 'Karachi'
  | 'UmmAlQura'
  | 'MoonsightingCommittee'
  | 'MuslimWorldLeague'
  | 'NorthAmerica'
  | 'Turkey'
  | 'Singapore'
  | 'Egyptian';

export type PrayerMadhabKey = 'Hanafi' | 'Shafi';
export type PrayerKey = 'fajr' | 'dhuhr' | 'asr' | 'maghrib' | 'isha';
export type TadabburTone = 'quiet' | 'warm' | 'virtue';
export type NotificationWorld = 'tadabbur' | 'creators' | 'community' | 'system';
export type CreatorBellMode = 'all' | 'important' | 'off';

export type JamaatOffsets = Record<PrayerKey, number>;
export type PrayerToggleMap = Record<PrayerKey, boolean>;

export interface NotificationLocation {
  country_code: string;
  city: string;
  latitude: number;
  longitude: number;
  timezone: string;
  source: 'cf' | 'manual' | 'gps' | 'default';
}

export interface NotificationPrefs {
  country_code: string;
  city: string;
  latitude: number;
  longitude: number;
  timezone: string;
  calc_method: PrayerCalcMethodKey;
  madhab: PrayerMadhabKey;
  hijri_manual_offset: number; // -2..+2 (0 means use country registry offset)
  country_hijri_offset: number; // from R2 /config/hijri-offsets.json
  jamaat_offsets: JamaatOffsets;
  post_jamaat_delay_min: number;

  // Tadabbur Companion (independent)
  tadabbur_enabled: boolean;
  tadabbur_tone: TadabburTone;
  tadabbur_prayers_enabled: PrayerToggleMap;
  jummah_kahf_enabled: boolean;
  nightly_mulk_enabled: boolean;
  bedtime_local: string; // HH:MM
  drift_nudge_enabled: boolean;
  sacred_nights_enabled: boolean;

  // Creators & Community (independent)
  creators_enabled: boolean;
  community_enabled: boolean;
  quiet_hours_start: string; // HH:MM
  quiet_hours_end: string; // HH:MM
  daily_push_cap: number; // 1..10
}

export interface HijriDateParts {
  year: number;
  month: number; // 1..12
  day: number; // 1..30
  monthName: string;
  isNightFlipped: boolean; // true after local Maghrib
}

export interface SacredOccasion {
  id: string;
  titleEn: string;
  titleUr: string;
  triggerKind: 'maghrib_night' | 'fajr_day';
  deepLink: string;
}

export type TadabburTriggerType =
  | 'post_jamaat_resume'
  | 'post_jamaat_start'
  | 'jummah_kahf_morning'
  | 'jummah_kahf_afternoon'
  | 'nightly_mulk'
  | 'book_resume'
  | 'drift_gentle'
  | 'sacred_occasion';

export interface PhraseEntry {
  id: string;
  title: string;
  body: string;
}

export type PhrasePackJson = {
  lang: string;
  updated_at?: string;
  phrases: Record<string, Record<TadabburTone, PhraseEntry[]>>;
};

export interface TadabburReadingContext {
  quranLastRead?: {
    surahNum: number;
    surahName: string;
    ayahNum: number;
    updatedAtMs: number;
  } | null;
  kahfLastAyah?: number;
  kahfCompletedThisFriday?: boolean;
  mulkReadToday?: boolean;
  activeBook?: {
    bookId: string;
    title: string;
    page: number;
    totalPages: number;
    sessionDurationMin: number;
    pausedAtMs: number;
  } | null;
  activityDatesIso: string[]; // YYYY-MM-DD local dates within last 30 days
  ignoredDriftCount: number;
  recentPhraseIds: Record<string, string[]>;
}

export interface ScheduledTadabburReminder {
  id: string;
  triggerType: TadabburTriggerType;
  fireAtIso: string;
  fireAtMs: number;
  title: string;
  body: string;
  deepLink: string;
  prayerKey?: PrayerKey;
  phraseId: string;
  actions: Array<{ id: 'open_now' | 'after_next_salah'; label: string }>;
}

export interface ServerNotificationItem {
  id: string;
  user_id?: string;
  world: NotificationWorld;
  event_type: string;
  group_key?: string | null;
  grouped_count: number;
  actor_id?: string | null;
  title: string;
  body: string;
  thumbnail_url?: string | null;
  deep_link: string;
  is_read: boolean;
  read_at?: string | null;
  pushed_at?: string | null;
  created_at: string;
  updated_at?: string;
}

export type NotificationPermissionState = 'default' | 'granted' | 'denied' | 'unsupported';
