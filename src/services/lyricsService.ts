import { Platform } from 'react-native';
import { Track } from '../types/catalog';
import { supabase } from './supabaseClient';
import { fetchVerifiedQuranVerses } from './quranSyncService';
import { getApiOrigin } from '../platform/detect';
import {
  detectQuranSurahNumber,
  getVerifiedQuranEditionForLanguage,
  isForbiddenPayloadForQuranTrack,
  isQuranTaggedTrack,
  sanitizeLyricsLanguageForTrack,
} from './lyricsQuranPolicy';
import { buildAlignedQuranAyahTiming } from './quranLyricsAlignment';

export interface SyncedWord {
  start: number;
  end: number;
  startMs?: number;
  endMs?: number;
  word: string;
}

export interface LineTranslations {
  ur?: string;
  en?: string;
  ar?: string;
  hi?: string;
  [lang: string]: string | undefined;
}

export interface SyncedLyricLine {
  id?: number;
  ayahNumber?: number;
  ayah_number?: number;
  start: number;
  end: number;
  startMs?: number;
  endMs?: number;
  text: string;
  tr?: string | null;
  translation?: string;
  translationEn?: string;
  translations?: LineTranslations;
  words?: SyncedWord[];
  /** Chronological playback cues `[wordIdx, startMs, endMs]` preserving waqf/ibtida repetitions. */
  cues?: Array<[number, number, number]>;
}

export interface LyricsPayload {
  version?: number;
  source:
    | 'qdc_v4'
    | 'quran_api'
    | 'quran_verses'
    | 'track_lyrics'
    | 'r2_whisper'
    | 'groq_whisper'
    | 'workers_ai_whisper'
    | 'whisperx'
    | 'none';
  status?: 'ready' | 'processing' | 'generating' | 'unavailable';
  retry_after_sec?: number;
  is_rtl: boolean;
  language?: string;
  script?: string | null;
  translation_lang?: string | null;
  translation_script?: string | null;
  translation_is_rtl?: boolean;
  translation_unavailable?: boolean;
  translation_notice?: string | null;
  syncType?: 'word' | 'line' | 'static';
  poetName?: string | null;
  isStaticKalam?: boolean;
  isQuranFollowAlong?: boolean;
  surahNumber?: number;
  quranComReciterId?: number | null;
  matchedAudioUrl?: string | null;
  wordSyncExact?: boolean;
  lines: SyncedLyricLine[];
}

export interface LyricsLanguageOption {
  code: string;
  name: string;
  nativeName: string;
  script: string;
  isRtl: boolean;
}

export interface LyricsLanguageGroup {
  id: 'original' | 'transliteration' | 'popular' | 'more';
  label: string;
  options: LyricsLanguageOption[];
}

export const LYRICS_LANGUAGE_GROUPS: LyricsLanguageGroup[] = [
  {
    id: 'original',
    label: 'Original',
    options: [
      { code: 'original', name: 'Original Audio', nativeName: 'Original', script: 'latin', isRtl: false },
    ],
  },
  {
    id: 'transliteration',
    label: 'Transliteration',
    options: [
      { code: 'ur-Latn', name: 'Roman Urdu', nativeName: 'Roman Urdu', script: 'latin', isRtl: false },
      { code: 'ar-Latn', name: 'Roman Arabic', nativeName: 'Roman Arabic', script: 'latin', isRtl: false },
    ],
  },
  {
    id: 'popular',
    label: 'Popular',
    options: [
      { code: 'ur', name: 'Urdu', nativeName: 'اردو', script: 'urdu_nastaliq', isRtl: true },
      { code: 'en', name: 'English', nativeName: 'English', script: 'latin', isRtl: false },
      { code: 'ar', name: 'Arabic', nativeName: 'العربية', script: 'arabic_naskh', isRtl: true },
      { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी', script: 'devanagari', isRtl: false },
      { code: 'bn', name: 'Bengali', nativeName: 'বাংলা', script: 'bengali', isRtl: false },
      { code: 'id', name: 'Indonesian', nativeName: 'Bahasa Indonesia', script: 'latin', isRtl: false },
      { code: 'ms', name: 'Malay', nativeName: 'Bahasa Melayu', script: 'latin', isRtl: false },
      { code: 'tr', name: 'Turkish', nativeName: 'Türkçe', script: 'latin', isRtl: false },
      { code: 'fa', name: 'Persian', nativeName: 'فارسی', script: 'persian_nastaliq', isRtl: true },
      { code: 'pa', name: 'Punjabi', nativeName: 'ਪੰਜਾਬੀ', script: 'gurmukhi', isRtl: false },
      { code: 'fr', name: 'French', nativeName: 'Français', script: 'latin', isRtl: false },
      { code: 'es', name: 'Spanish', nativeName: 'Español', script: 'latin', isRtl: false },
      { code: 'dv', name: 'Dhivehi', nativeName: 'ދިވެހި', script: 'thaana', isRtl: true },
    ],
  },
  {
    id: 'more',
    label: 'More Languages',
    options: [
      { code: 'de', name: 'German', nativeName: 'Deutsch', script: 'latin', isRtl: false },
      { code: 'pt', name: 'Portuguese', nativeName: 'Português', script: 'latin', isRtl: false },
      { code: 'ru', name: 'Russian', nativeName: 'Русский', script: 'cyrillic', isRtl: false },
      { code: 'sw', name: 'Swahili', nativeName: 'Kiswahili', script: 'latin', isRtl: false },
      { code: 'ha', name: 'Hausa', nativeName: 'Hausa', script: 'latin', isRtl: false },
      { code: 'so', name: 'Somali', nativeName: 'Soomaali', script: 'latin', isRtl: false },
      { code: 'ta', name: 'Tamil', nativeName: 'தமிழ்', script: 'tamil', isRtl: false },
      { code: 'te', name: 'Telugu', nativeName: 'తెలుగు', script: 'telugu', isRtl: false },
      { code: 'ml', name: 'Malayalam', nativeName: 'മലയാളം', script: 'malayalam', isRtl: false },
      { code: 'gu', name: 'Gujarati', nativeName: 'ગુજરાતી', script: 'gujarati', isRtl: false },
      { code: 'mr', name: 'Marathi', nativeName: 'मराठी', script: 'devanagari', isRtl: false },
      { code: 'ps', name: 'Pashto', nativeName: 'پښتو', script: 'arabic_naskh', isRtl: true },
      { code: 'sd', name: 'Sindhi', nativeName: 'سنڌي', script: 'arabic_naskh', isRtl: true },
      { code: 'ku', name: 'Kurdish', nativeName: 'کوردی', script: 'arabic_naskh', isRtl: true },
      { code: 'az', name: 'Azerbaijani', nativeName: 'Azərbaycan', script: 'latin', isRtl: false },
      { code: 'uz', name: 'Uzbek', nativeName: 'Oʻzbek', script: 'latin', isRtl: false },
      { code: 'bs', name: 'Bosnian', nativeName: 'Bosanski', script: 'latin', isRtl: false },
      { code: 'sq', name: 'Albanian', nativeName: 'Shqip', script: 'latin', isRtl: false },
      { code: 'zh', name: 'Chinese', nativeName: '中文', script: 'cjk', isRtl: false },
      { code: 'it', name: 'Italian', nativeName: 'Italiano', script: 'latin', isRtl: false },
    ],
  },
];

export const LYRICS_LANGUAGES_BY_CODE: Record<string, LyricsLanguageOption> =
  LYRICS_LANGUAGE_GROUPS.flatMap((g) => g.options).reduce(
    (acc, opt) => {
      acc[opt.code] = opt;
      return acc;
    },
    {} as Record<string, LyricsLanguageOption>
  );

const LYRICS_LANG_STORAGE_KEY = 'lawaih_lyrics_lang_v2';

export function getSavedLyricsLang(): string {
  try {
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
      const saved = window.localStorage.getItem(LYRICS_LANG_STORAGE_KEY);
      if (saved && LYRICS_LANGUAGES_BY_CODE[saved]) return saved;
    }
  } catch {
    // ignore storage access issues
  }
  return 'original';
}

export function saveLyricsLang(lang: string): void {
  const valid = LYRICS_LANGUAGES_BY_CODE[lang] ? lang : 'original';
  try {
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(LYRICS_LANG_STORAGE_KEY, valid);
    }
  } catch {
    // ignore storage access issues
  }
}

/**
 * Strictly verified Ahl-us-Sunnah Quran translation editions hosted on R2
 * (`tadabburstorage.taffarus.com/quran/translations/<editionId>/<surah>.json.gz`).
 * Tatar (`tt`) is intentionally quarantined per verifiedRegistryShared.ts.
 */
export const QURAN_R2_EDITION_BY_LANG: Readonly<Record<string, { editionId: string; script: string; isRtl: boolean }>> = {
  tr: { editionId: 'tr.yazir', script: 'latin', isRtl: false },
  id: { editionId: 'id.indonesian', script: 'latin', isRtl: false },
  ms: { editionId: 'ms.basmeih', script: 'latin', isRtl: false },
  ru: { editionId: 'ru.kalam', script: 'cyrillic', isRtl: false },
  uz: { editionId: 'uz.sodik', script: 'cyrillic', isRtl: false },
  bs: { editionId: 'bs.korkut', script: 'latin', isRtl: false },
  sq: { editionId: 'sq.nahi', script: 'latin', isRtl: false },
  sw: { editionId: 'sw.barwani', script: 'latin', isRtl: false },
  dv: { editionId: 'dv.divehi', script: 'thaana', isRtl: true },
};

export const QURAN_VERIFIED_LYRICS_LANGUAGE_CODES: ReadonlySet<string> = new Set([
  'original',
  'ar',
  'ur',
  'en',
  'ur-Latn',
  'ar-Latn',
  'tr',
  'id',
  'ms',
  'ru',
  'uz',
  'bs',
  'sq',
  'sw',
  'dv',
]);

export const QURAN_LYRICS_LANGUAGE_GROUPS: LyricsLanguageGroup[] = LYRICS_LANGUAGE_GROUPS
  .map((g) => ({
    ...g,
    options: g.options.filter((opt) => QURAN_VERIFIED_LYRICS_LANGUAGE_CODES.has(opt.code)),
  }))
  .filter((g) => g.options.length > 0);

const R2_QURAN_TRANSLATION_BASE = 'https://tadabburstorage.taffarus.com';

async function decodePossiblyGzipJson(res: Response): Promise<any> {
  const buf = await res.arrayBuffer();
  const bytes = new Uint8Array(buf);
  const isRawGzip = bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;
  if (isRawGzip && typeof DecompressionStream !== 'undefined') {
    const ds = new DecompressionStream('gzip');
    const stream = new Blob([bytes]).stream().pipeThrough(ds);
    const text = await new Response(stream).text();
    return JSON.parse(text);
  }
  const text = new TextDecoder('utf-8').decode(bytes);
  return JSON.parse(text);
}

const EDITION_MEMORY_CACHE = new Map<string, { map: Record<number, string>; script: string; isRtl: boolean }>();

async function fetchWithTimeoutClient(url: string, timeoutMs = 5500): Promise<Response | null> {
  if (typeof AbortController === 'undefined') {
    return fetch(url).catch(() => null);
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { signal: controller.signal });
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchQuranEditionAyahMap(
  surahNum: number,
  lang: string
): Promise<{ map: Record<number, string>; script: string; isRtl: boolean } | null> {
  const cacheKey = `${surahNum}::${lang}`;
  const cached = EDITION_MEMORY_CACHE.get(cacheKey);
  if (cached) return cached;

  const verifiedMeta = getVerifiedQuranEditionForLanguage(lang);
  const r2Meta = QURAN_R2_EDITION_BY_LANG[lang];
  const editionId = r2Meta?.editionId || verifiedMeta?.editionId;
  if (!editionId) return null;

  const script = r2Meta?.script || (verifiedMeta?.rtl ? 'urdu_nastaliq' : 'latin');
  const isRtl = r2Meta ? r2Meta.isRtl : Boolean(verifiedMeta?.rtl);

  const relPath = `quran/translations/${editionId}/${surahNum}.json.gz`;
  const candidates = [`${R2_QURAN_TRANSLATION_BASE}/${relPath}`];
  const origin = getApiOrigin();
  if (origin) candidates.push(`${origin}/api/r2-tadabbur/${relPath}`);
  else if (typeof window !== 'undefined' && /^https?:/.test(window.location?.origin || '')) {
    candidates.push(`${window.location.origin}/api/r2-tadabbur/${relPath}`);
  }

  for (const url of candidates) {
    try {
      const res = await fetchWithTimeoutClient(url, 4500);
      if (!res || !res.ok) continue;
      const doc = await decodePossiblyGzipJson(res);
      const rawAyahs = doc?.ayahs && typeof doc.ayahs === 'object' ? doc.ayahs : null;
      if (!rawAyahs) continue;
      const map: Record<number, string> = {};
      for (const [k, v] of Object.entries(rawAyahs)) {
        const num = Number(k);
        if (Number.isInteger(num) && typeof v === 'string' && v.trim()) {
          map[num] = v.trim();
        }
      }
      if (Object.keys(map).length > 0) {
        const result = { map, script, isRtl };
        EDITION_MEMORY_CACHE.set(cacheKey, result);
        return result;
      }
    } catch {
      // try next candidate
    }
  }
  return null;
}

async function applyVerifiedQuranEditionClientSide(
  payload: LyricsPayload,
  surahNum: number,
  requestedLang: string
): Promise<LyricsPayload> {
  const resolvedLang = sanitizeLyricsLanguageForTrack(requestedLang, true);
  if (resolvedLang === 'original' || resolvedLang === 'ar') {
    return {
      ...payload,
      translation_lang: null,
      translation_script: null,
      translation_is_rtl: false,
      translation_unavailable: false,
      translation_notice: null,
      lines: payload.lines.map((l) => ({ ...l, tr: null })),
    };
  }
  if (resolvedLang === 'ur') {
    const hasUr = payload.lines.some((l) => Boolean(l.translations?.ur || l.translation));
    if (hasUr) {
      return {
        ...payload,
        translation_lang: 'ur',
        translation_script: 'urdu_nastaliq',
        translation_is_rtl: true,
        translation_unavailable: false,
        translation_notice: null,
        lines: payload.lines.map((l) => ({
          ...l,
          tr: l.translations?.ur || l.translation || l.tr || null,
        })),
      };
    }
  }
  if (resolvedLang === 'en') {
    const hasEn = payload.lines.some((l) => Boolean(l.translations?.en || l.translationEn));
    if (hasEn) {
      return {
        ...payload,
        translation_lang: 'en',
        translation_script: 'latin',
        translation_is_rtl: false,
        translation_unavailable: false,
        translation_notice: null,
        lines: payload.lines.map((l) => ({
          ...l,
          tr: l.translations?.en || l.translationEn || l.tr || null,
        })),
      };
    }
  }

  // Already has the exact target language hydrated?
  if (
    payload.translation_lang === resolvedLang &&
    payload.lines.some((l) => Boolean(l.tr && l.tr.trim()))
  ) {
    return payload;
  }

  // Fetch directly from our verified 13-language Quran database/R2 packs (ZERO AI!)
  const edition = await fetchQuranEditionAyahMap(surahNum, resolvedLang);
  if (edition) {
    return {
      ...payload,
      translation_lang: resolvedLang,
      translation_script: edition.script,
      translation_is_rtl: edition.isRtl,
      translation_unavailable: false,
      translation_notice: null,
      lines: payload.lines.map((l, idx) => {
        const ayahNum = Number(l.ayahNumber ?? l.ayah_number ?? idx + 1);
        const txt = edition.map[ayahNum] || null;
        return {
          ...l,
          tr: txt,
          translations: txt ? { ...(l.translations || {}), [resolvedLang]: txt } : l.translations,
        };
      }),
    };
  }

  return {
    ...payload,
    translation_lang: null,
    translation_script: null,
    translation_is_rtl: false,
    translation_unavailable: true,
    translation_notice: 'Verified Quran translations are available in our 13 database languages.',
    lines: payload.lines.map((l) => ({ ...l, tr: null })),
  };
}

export function detectScriptClass(
  script?: string | null,
  lang?: string | null,
  isRtl?: boolean,
  sampleText = ''
): string {
  if (script === 'thaana' || lang === 'dv' || /[\u0780-\u07BF]/.test(sampleText)) {
    return 'lawaih-script-thaana';
  }
  if (script === 'urdu_nastaliq' || lang === 'ur' || /[\u0679\u0688\u0691\u06BA\u06BE\u06C1\u06D2]/.test(sampleText)) {
    return 'lawaih-script-urdu';
  }
  if (script === 'persian_nastaliq' || lang === 'fa') {
    return 'lawaih-script-persian';
  }
  if (script === 'arabic_naskh' || lang === 'ar' || lang === 'ps' || lang === 'sd' || lang === 'ku' || isRtl) {
    return 'lawaih-script-arabic';
  }
  if (script === 'devanagari' || lang === 'hi' || lang === 'mr' || /[\u0900-\u097F]/.test(sampleText)) {
    return 'lawaih-script-devanagari';
  }
  if (script === 'bengali' || lang === 'bn' || /[\u0980-\u09FF]/.test(sampleText)) {
    return 'lawaih-script-bengali';
  }
  return 'lawaih-script-latin';
}

const IDB_NAME = 'lawaih_lyrics_cache_v6';
const IDB_STORE = 'tracks';
const MEMORY_CACHE = new Map<string, LyricsPayload>();
const IN_FLIGHT = new Map<string, Promise<LyricsPayload>>();

const SURAH_NAMES = [
  'fatiha', 'baqarah', 'imran', 'nisa', 'maidah', 'anam', 'araf', 'anfal', 'tawbah', 'yunus',
  'hud', 'yusuf', 'rad', 'ibrahim', 'hijr', 'nahl', 'isra', 'kahf', 'maryam', 'taha',
  'anbiya', 'hajj', 'muminun', 'nur', 'furqan', 'shuara', 'naml', 'qasas', 'ankabut', 'rum',
  'luqman', 'sajdah', 'ahzab', 'saba', 'fatir', 'yasin', 'saffat', 'sad', 'zumar', 'ghafir',
  'fussilat', 'shura', 'zukhruf', 'dukhan', 'jathiyah', 'ahqaf', 'muhammad', 'fath', 'hujurat', 'qaf',
  'dhariyat', 'tur', 'najm', 'qamar', 'rahman', 'waqiah', 'hadid', 'mujadilah', 'hashr', 'mumtahanah',
  'saff', 'jumuah', 'munafiqun', 'taghabun', 'talaq', 'tahrim', 'mulk', 'qalam', 'haqqah', 'maarij',
  'nuh', 'jinn', 'muzzammil', 'muddaththir', 'qiyamah', 'insan', 'mursalat', 'naba', 'naziat', 'abasa',
  'takwir', 'infitar', 'mutaffifin', 'inshiqaq', 'buruj', 'tariq', 'ala', 'ghashiyah', 'fajr', 'balad',
  'shams', 'layl', 'duha', 'sharh', 'tin', 'alaq', 'qadr', 'bayyinah', 'zalzalah', 'adiyat',
  'qariah', 'takathur', 'asr', 'humazah', 'fil', 'quraysh', 'maun', 'kawthar', 'kafirun', 'nasr',
  'masad', 'ikhlas', 'falaq', 'nas',
];

const SURAH_ALIASES: Record<string, number> = {
  fatihah: 1,
  fateha: 1,
  yaseen: 36,
  rehman: 55,
  waqia: 56,
  mulk: 67,
  kahaf: 18,
  muzammil: 73,
  mudassir: 74,
  dahr: 76,
  inshirah: 94,
  alamnashrah: 94,
  kausar: 108,
  lahab: 111,
};

const QURAN_COM_AUDIO_BY_RECITER_ID: Record<number, string> = {
  1: 'https://download.quranicaudio.com/qdc/abdul_baset/mujawwad',
  2: 'https://download.quranicaudio.com/qdc/abdul_baset/murattal',
  3: 'https://download.quranicaudio.com/qdc/abdurrahmaan_as_sudais/murattal',
  4: 'https://download.quranicaudio.com/qdc/abu_bakr_shatri/murattal',
  5: 'https://download.quranicaudio.com/qdc/hani_ar_rifai/murattal',
  6: 'https://download.quranicaudio.com/qdc/khalil_al_husary/murattal',
  7: 'https://download.quranicaudio.com/qdc/mishari_al_afasy/murattal',
  8: 'https://download.quranicaudio.com/qdc/siddiq_minshawi/mujawwad',
  9: 'https://download.quranicaudio.com/qdc/siddiq_minshawi/murattal',
  10: 'https://download.quranicaudio.com/qdc/saud_ash-shuraym/murattal',
  11: 'https://download.quranicaudio.com/qdc/mohammad_al_tablaway/murattal',
  12: 'https://download.quranicaudio.com/qdc/khalil_al_husary/muallim',
};

/**
 * Strict Quran detection — relies on locked `category_slug`, `genre_tags`, or `surah_number`.
 * Never misclassifies a Bayan, Naat, or Nasheed as Quran Tilawat.
 */
export function isQuranTilawatTrack(track: Track | null | undefined): boolean {
  if (!track || track.is_live_stream) return false;
  return isQuranTaggedTrack(track);
}

export function detectTrackSurahNumber(track: Track | null | undefined): number | null {
  if (!track || !isQuranTilawatTrack(track)) return null;
  return detectQuranSurahNumber(track);
}

/**
 * STRICT RECITER LOCK:
 * Only returns a paired Quran.com MP3 URL when the track explicitly stores a matching
 * `quran_com_reciter_id`. NEVER substitutes Reciter A audio for Reciter B!
 */
export function resolveQuranComMatchedAudio(track: Track | null | undefined): string | null {
  if (!track || !isQuranTilawatTrack(track)) return null;
  const surahNum = detectTrackSurahNumber(track);
  const reciterId = track.quran_com_reciter_id;
  if (!surahNum || typeof reciterId !== 'number' || !Number.isInteger(reciterId)) {
    return null;
  }
  const cached = getCachedLyricsSync(track.id, 'original');
  if (cached?.matchedAudioUrl) return cached.matchedAudioUrl;

  const base = QURAN_COM_AUDIO_BY_RECITER_ID[reciterId];
  if (!base) return null;
  const fileNum = reciterId === 10 ? String(surahNum).padStart(3, '0') : String(surahNum);
  return `${base}/${fileNum}.mp3`;
}

export function getCachedLyricsSync(
  trackId?: string | null,
  lang = 'original'
): LyricsPayload | null {
  if (!trackId) return null;
  const exact = MEMORY_CACHE.get(`${trackId}::${lang}`);
  if (exact && exact.lines.length > 0) return exact;
  if (lang === 'original') {
    for (const [k, v] of MEMORY_CACHE.entries()) {
      if (k.startsWith(`${trackId}::`) && v.lines.length > 0) return v;
    }
  }
  return null;
}

function openLyricsDb(): Promise<IDBDatabase | null> {
  if (Platform.OS !== 'web' || typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE, { keyPath: 'trackId' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function readFromIdb(trackId: string): Promise<LyricsPayload | null> {
  const db = await openLyricsDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(trackId);
      req.onsuccess = () => {
        const row = req.result;
        if (row && row.payload && Array.isArray(row.payload.lines) && row.payload.lines.length > 0) {
          if (Date.now() - (row.savedAt || 0) < 30 * 24 * 60 * 60 * 1000) {
            resolve(row.payload as LyricsPayload);
            return;
          }
        }
        resolve(null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function writeToIdb(trackId: string, payload: LyricsPayload): Promise<void> {
  if (!payload || !Array.isArray(payload.lines) || payload.lines.length === 0) return;
  const db = await openLyricsDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put({
        trackId,
        payload,
        savedAt: Date.now(),
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

function normalizePayload(data: any): LyricsPayload {
  const lines: SyncedLyricLine[] = (data?.lines || []).map((line: any, idx: number) => {
    const startMs =
      typeof line.s === 'number' && Number.isFinite(line.s)
        ? Math.round(line.s)
        : typeof line.startMs === 'number' && Number.isFinite(line.startMs)
        ? Math.round(line.startMs)
        : Math.round((line.start || 0) * 1000);
    const endMs =
      typeof line.e === 'number' && Number.isFinite(line.e)
        ? Math.round(line.e)
        : typeof line.endMs === 'number' && Number.isFinite(line.endMs)
        ? Math.round(line.endMs)
        : Math.round((line.end || 0) * 1000);

    const words: SyncedWord[] | undefined = Array.isArray(line.words)
      ? line.words
          .map((w: any) => {
            const wordStr = String(w?.w ?? w?.word ?? '').trim();
            if (!wordStr) return null;
            const ws =
              typeof w.s === 'number' && Number.isFinite(w.s)
                ? Math.round(w.s)
                : typeof w.startMs === 'number' && Number.isFinite(w.startMs)
                ? Math.round(w.startMs)
                : Math.round((w.start || 0) * 1000);
            const we =
              typeof w.e === 'number' && Number.isFinite(w.e)
                ? Math.round(w.e)
                : typeof w.endMs === 'number' && Number.isFinite(w.endMs)
                ? Math.round(w.endMs)
                : Math.round((w.end || 0) * 1000);
            return {
              word: wordStr,
              startMs: ws,
              endMs: Math.max(ws + 40, we),
              start: Number((ws / 1000).toFixed(3)),
              end: Number((Math.max(ws + 40, we) / 1000).toFixed(3)),
            };
          })
          .filter(Boolean) as SyncedWord[]
      : undefined;

    const text = String(line.t ?? line.text ?? '').trim();
    const tr = typeof line.tr === 'string' && line.tr.trim() ? line.tr.trim() : null;
    const ayahNum = line.ayah_number ?? line.ayahNumber;

    const rawCues = Array.isArray(line.cues) ? line.cues : Array.isArray(line.c) ? line.c : null;
    const maxWordIdx = words ? words.length - 1 : -1;
    let cues: Array<[number, number, number]> | undefined;
    if (rawCues && rawCues.length > 0 && maxWordIdx >= 0) {
      const parsedCues: Array<[number, number, number]> = [];
      for (const c of rawCues) {
        if (!Array.isArray(c) || c.length < 3) continue;
        const wi = Number(c[0]);
        const cs = Math.round(Number(c[1]));
        const ce = Math.round(Number(c[2]));
        if (
          !Number.isInteger(wi) ||
          wi < 0 ||
          wi > maxWordIdx ||
          !Number.isFinite(cs) ||
          !Number.isFinite(ce) ||
          cs < 0
        ) {
          continue;
        }
        parsedCues.push([wi, cs, Math.max(cs + 40, ce)]);
      }
      if (parsedCues.length > 0) {
        parsedCues.sort((a, b) => (a[1] !== b[1] ? a[1] - b[1] : a[0] - b[0]));
        for (let ci = 1; ci < parsedCues.length; ci += 1) {
          const prev = parsedCues[ci - 1];
          const curr = parsedCues[ci];
          if (curr[1] < prev[2]) {
            if (curr[1] >= prev[1] + 40) {
              prev[2] = curr[1];
            } else {
              prev[2] = prev[1] + 40;
              curr[1] = prev[2];
              if (curr[2] <= curr[1]) curr[2] = curr[1] + 40;
            }
          }
        }
        cues = parsedCues;
      }
    }

    // Keep line bounds tightly aligned to actual chronological cues (or non-overlapping words when legacy)
    let effStartMs = startMs;
    let effEndMs = Math.max(startMs + 200, endMs);
    if (cues && cues.length > 0) {
      const firstCs = cues[0][1];
      const lastCe = cues[cues.length - 1][2];
      if (firstCs < effStartMs) effStartMs = firstCs;
      if (lastCe > effEndMs) effEndMs = lastCe;
    } else if (words && words.length > 0) {
      words.sort((a, b) => (a.startMs ?? 0) - (b.startMs ?? 0));
      for (let wi = 1; wi < words.length; wi += 1) {
        const prev = words[wi - 1];
        const curr = words[wi];
        const pEnd = prev.endMs ?? 0;
        const cStart = curr.startMs ?? 0;
        if (cStart < pEnd) {
          prev.endMs = Math.max((prev.startMs ?? 0) + 40, cStart);
          prev.end = Number((prev.endMs / 1000).toFixed(3));
        }
      }
      const firstWs = words[0].startMs ?? effStartMs;
      const lastWe = words[words.length - 1].endMs ?? effEndMs;
      if (firstWs < effStartMs) effStartMs = firstWs;
      if (lastWe > effEndMs) effEndMs = lastWe;
    }

    return {
      ...line,
      id: typeof line.id === 'number' ? line.id : idx,
      ayahNumber: ayahNum,
      ayah_number: ayahNum,
      text,
      tr: tr ?? line.translation ?? null,
      startMs: effStartMs,
      endMs: effEndMs,
      start: Number((effStartMs / 1000).toFixed(3)),
      end: Number((effEndMs / 1000).toFixed(3)),
      words: words && words.length > 0 ? words : undefined,
      cues,
    };
  });

  const syncType = data?.sync_type || data?.syncType || 'word';
  return {
    version: data?.version ?? 2,
    source: data?.source || 'qdc_v4',
    status: data?.status || 'ready',
    retry_after_sec: data?.retry_after_sec,
    is_rtl: Boolean(data?.is_rtl),
    language: data?.language,
    script: data?.script ?? null,
    translation_lang: data?.translation_lang ?? null,
    translation_script: data?.translation_script ?? null,
    translation_is_rtl: Boolean(data?.translation_is_rtl),
    translation_unavailable: Boolean(data?.translation_unavailable),
    translation_notice: typeof data?.translation_notice === 'string' ? data.translation_notice : null,
    syncType,
    poetName: data?.poetName ?? null,
    isStaticKalam: Boolean(data?.isStaticKalam) || syncType === 'static',
    isQuranFollowAlong: Boolean(data?.isQuranFollowAlong),
    surahNumber: data?.surah_number ?? data?.surahNumber,
    quranComReciterId: data?.quran_com_reciter_id ?? data?.quranComReciterId ?? null,
    matchedAudioUrl: data?.matched_audio_url ?? data?.matchedAudioUrl ?? null,
    wordSyncExact: Boolean(data?.word_sync_exact ?? data?.wordSyncExact),
    lines,
  };
}

function parseLrcToLines(lrcText: string, durationSec = 0): SyncedLyricLine[] {
  const rawLines = String(lrcText || '').split(/\r?\n/);
  const parsed: Array<{ start: number; text: string }> = [];
  for (const row of rawLines) {
    const match = row.match(/^\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]\s*(.*)$/);
    if (!match) continue;
    const min = Number(match[1]);
    const sec = Number(match[2]);
    const frac = match[3] ? Number(match[3].padEnd(3, '0')) / 1000 : 0;
    const text = (match[4] || '').trim();
    if (text) {
      parsed.push({ start: min * 60 + sec + frac, text });
    }
  }
  parsed.sort((a, b) => a.start - b.start);
  return parsed.map((entry, idx) => {
    const nextStart = parsed[idx + 1]?.start ?? Math.max(entry.start + 5, durationSec || entry.start + 6);
    const end = Math.max(entry.start + 0.5, nextStart);
    return {
      start: entry.start,
      end,
      startMs: Math.round(entry.start * 1000),
      endMs: Math.round(end * 1000),
      text: entry.text,
    };
  });
}

function parseStructuredLinesJson(rawLines: any[]): SyncedLyricLine[] {
  const out: SyncedLyricLine[] = [];
  for (const row of rawLines) {
    if (!row || typeof row !== 'object') continue;
    const text = String(row.text || '').trim();
    if (!text) continue;
    const startMs = Math.max(0, Math.round(Number(row.start_ms ?? row.startMs ?? (row.start || 0) * 1000)));
    const endMs = Math.max(startMs + 200, Math.round(Number(row.end_ms ?? row.endMs ?? (row.end || 0) * 1000)));
    const rawTranslations = row.translations && typeof row.translations === 'object' ? row.translations : {};
    const translations: LineTranslations = {
      en: typeof rawTranslations.en === 'string' && rawTranslations.en.trim() ? rawTranslations.en.trim() : undefined,
      ar: typeof rawTranslations.ar === 'string' && rawTranslations.ar.trim() ? rawTranslations.ar.trim() : undefined,
      hi: typeof rawTranslations.hi === 'string' && rawTranslations.hi.trim() ? rawTranslations.hi.trim() : undefined,
      ur: typeof rawTranslations.ur === 'string' && rawTranslations.ur.trim() ? rawTranslations.ur.trim() : undefined,
    };
    const rawWords = Array.isArray(row.words) ? row.words : [];
    const words: SyncedWord[] = rawWords
      .map((w: any) => {
        const wordStr = String(w?.w ?? w?.word ?? '').trim();
        if (!wordStr) return null;
        const ws = Math.max(0, Math.round(Number(w.s ?? w.startMs ?? (w.start || 0) * 1000)));
        const we = Math.max(ws + 40, Math.round(Number(w.e ?? w.endMs ?? (w.end || 0) * 1000)));
        return {
          word: wordStr,
          startMs: ws,
          endMs: we,
          start: Number((ws / 1000).toFixed(3)),
          end: Number((we / 1000).toFixed(3)),
        };
      })
      .filter(Boolean) as SyncedWord[];

    out.push({
      startMs,
      endMs,
      start: Number((startMs / 1000).toFixed(3)),
      end: Number((endMs / 1000).toFixed(3)),
      text,
      translation: translations.ur || translations.en,
      translationEn: translations.en,
      translations,
      words: words.length > 0 ? words : undefined,
    });
  }
  return out;
}

/**
 * NON-QURAN ONLY: Fetches human-verified (`is_verified = true`) word/line-synced lyrics
 * from `public.track_lyrics`. Hard-blocked if track is Quran!
 */
async function fetchSupabaseTrackLyrics(
  track: Track,
  durationSec = 0
): Promise<LyricsPayload | null> {
  // HARD AI / USER-LYRICS KILL-SWITCH FOR QURAN
  if (isQuranTilawatTrack(track) || track.surah_number != null) {
    return null;
  }

  try {
    const { data, error } = await supabase
      .from('track_lyrics')
      .select('poet_name, language, primary_lang, is_rtl, is_verified, sync_type, lines_json, plain_text, lrc_content')
      .eq('track_id', track.id)
      .eq('is_verified', true)
      .maybeSingle();

    if (error || !data) return null;

    const structuredLines = Array.isArray(data.lines_json)
      ? parseStructuredLinesJson(data.lines_json)
      : [];
    const lrcLines =
      structuredLines.length === 0 && data.lrc_content
        ? parseLrcToLines(data.lrc_content, durationSec)
        : [];
    const plainLines: SyncedLyricLine[] =
      structuredLines.length === 0 && lrcLines.length === 0
        ? String(data.plain_text || '')
            .split(/\r?\n/)
            .map((l) => l.trim())
            .filter(Boolean)
            .map((text, idx) => ({
              start: idx * 4,
              end: (idx + 1) * 4,
              startMs: idx * 4000,
              endMs: (idx + 1) * 4000,
              text,
            }))
        : [];

    const lines =
      structuredLines.length > 0
        ? structuredLines
        : lrcLines.length > 0
        ? lrcLines
        : plainLines;
    if (lines.length === 0) return null;

    const rawLang = (data.primary_lang || data.language || '').toLowerCase();
    const lang = (['ar', 'ur', 'en', 'hi', 'fa'].includes(rawLang)
      ? rawLang
      : data.is_rtl
      ? 'ur'
      : 'en') as LyricsPayload['language'];

    const syncType: LyricsPayload['syncType'] =
      data.sync_type === 'word' || data.sync_type === 'line' || data.sync_type === 'static'
        ? data.sync_type
        : structuredLines.some((l) => (l.words?.length || 0) > 0)
        ? 'word'
        : lrcLines.length > 0
        ? 'line'
        : 'static';

    const hasExactWords = lines.some((l) => Array.isArray(l.words) && l.words.length > 0);

    return {
      source: 'track_lyrics',
      status: 'ready',
      is_rtl: Boolean(data.is_rtl || lang === 'ur' || lang === 'ar' || lang === 'fa'),
      language: lang,
      syncType,
      poetName: data.poet_name || null,
      isStaticKalam: syncType === 'static',
      wordSyncExact: syncType === 'word' && hasExactWords,
      lines,
    };
  } catch {
    return null;
  }
}

/**
 * VERIFIED QURAN ENGINE (ZERO AI, STRICT RECITER LOCK):
 * 1. Loads immutable Uthmani Arabic + Kanz-ul-Iman (Urdu + English) from `public.quran_verses`
 *    (falling back to read-only AlQuran.cloud editions).
 * 2. If and ONLY if the track has an exact `quran_com_reciter_id` (or pre-stored `ayah_timestamps`
 *    recorded for THAT exact audio file), applies millisecond word/ayah timings.
 * 3. For creator-uploaded Quran tracks without `quran_com_reciter_id`, renders immutable
 *    Quran text + Kanz-ul-Iman in clean scrollable follow-along mode (`isQuranFollowAlong: true`).
 *    NEVER loads Reciter A's timestamps while playing Reciter B!
 */
async function fetchVerifiedQuranLyrics(track: Track): Promise<LyricsPayload | null> {
  const surahNum = detectTrackSurahNumber(track);
  if (!surahNum) return null;

  let verifiedVerses: Awaited<ReturnType<typeof fetchVerifiedQuranVerses>> = [];
  try {
    verifiedVerses = await fetchVerifiedQuranVerses(surahNum);
  } catch (err) {
    console.warn(`[lyricsService] failed to fetch verified Quran verses for surah ${surahNum}`, err);
  }
  const reciterId =
    typeof track.quran_com_reciter_id === 'number' && Number.isInteger(track.quran_com_reciter_id)
      ? track.quran_com_reciter_id
      : null;

  // Case A: Track has NO matched Quran.com reciter ID and NO embedded ayah_timestamps ->
  // Clean scrollable follow-along mode ("Verified Quran Text — Kanz-ul-Iman"). Zero fake timing!
  const storedTimestamps: any[] = Array.isArray(track.ayah_timestamps) ? track.ayah_timestamps : [];
  if (reciterId === null && storedTimestamps.length === 0) {
    if (verifiedVerses.length === 0) return null;
    return {
      source: 'quran_verses',
      status: 'ready',
      is_rtl: true,
      language: 'ar',
      syncType: 'static',
      isStaticKalam: true,
      isQuranFollowAlong: true,
      surahNumber: surahNum,
      quranComReciterId: null,
      matchedAudioUrl: null,
      wordSyncExact: false,
      lines: verifiedVerses.map((v, idx) => ({
        ayahNumber: v.numberInSurah,
        start: idx,
        end: idx + 1,
        startMs: idx * 1000,
        endMs: (idx + 1) * 1000,
        text: v.arabic,
        translation: v.urduKanz || undefined,
        translationEn: v.englishKanz || undefined,
        translations: {
          ur: v.urduKanz || undefined,
          en: v.englishKanz || undefined,
        },
      })),
    };
  }

  // Case B: Track has a locked `quran_com_reciter_id` (or pre-stored `ayah_timestamps`)
  const [versesWordRes, timingRes] = await Promise.all([
    fetch(
      `https://api.quran.com/api/v4/verses/by_chapter/${surahNum}?words=true&word_fields=text_uthmani&per_page=300`
    ).catch(() => null),
    storedTimestamps.length > 0
      ? Promise.resolve(null)
      : fetch(
          `https://api.quran.com/api/v4/chapter_recitations/${reciterId}/${surahNum}?segments=true`
        ).catch(() => null),
  ]);

  const versesWordData =
    versesWordRes && versesWordRes.ok ? await versesWordRes.json().catch(() => null) : null;
  const timingData =
    timingRes && timingRes.ok ? await timingRes.json().catch(() => null) : null;

  const quranComVerses: any[] = Array.isArray(versesWordData?.verses) ? versesWordData.verses : [];
  const timestampsList: any[] =
    storedTimestamps.length > 0
      ? storedTimestamps
      : Array.isArray(timingData?.audio_file?.timestamps)
      ? timingData.audio_file.timestamps
      : [];

  const matchedAudioUrl =
    typeof timingData?.audio_file?.audio_url === 'string' &&
    timingData.audio_file.audio_url.startsWith('http')
      ? timingData.audio_file.audio_url
      : resolveQuranComMatchedAudio(track);

  const tsMap = new Map<string, any>();
  for (const ts of timestampsList) {
    if (ts?.verse_key) tsMap.set(String(ts.verse_key), ts);
  }

  // If timing API returned nothing at all, degrade safely to clean follow-along (never fake timings)
  if (tsMap.size === 0 && verifiedVerses.length > 0) {
    return {
      source: 'quran_verses',
      status: 'ready',
      is_rtl: true,
      language: 'ar',
      syncType: 'static',
      isStaticKalam: true,
      isQuranFollowAlong: true,
      surahNumber: surahNum,
      quranComReciterId: reciterId,
      matchedAudioUrl,
      wordSyncExact: false,
      lines: verifiedVerses.map((v, idx) => ({
        ayahNumber: v.numberInSurah,
        start: idx,
        end: idx + 1,
        startMs: idx * 1000,
        endMs: (idx + 1) * 1000,
        text: v.arabic,
        translation: v.urduKanz || undefined,
        translationEn: v.englishKanz || undefined,
        translations: {
          ur: v.urduKanz || undefined,
          en: v.englishKanz || undefined,
        },
      })),
    };
  }

  const staticByNum = new Map<number, (typeof verifiedVerses)[number]>();
  for (const v of verifiedVerses) {
    staticByNum.set(v.numberInSurah, v);
  }
  const qdcByNum = new Map<number, any>();
  for (const v of quranComVerses) {
    const n = Number(v?.verse_number);
    if (Number.isInteger(n)) qdcByNum.set(n, v);
  }
  const ayahNums = Array.from(new Set([...staticByNum.keys(), ...qdcByNum.keys()])).sort((a, b) => a - b);
  if (ayahNums.length === 0) return null;

  let exactWordCount = 0;
  let prevAyahEndMs = 0;
  const lines: SyncedLyricLine[] = [];

  for (const ayahNum of ayahNums) {
    const vStatic = staticByNum.get(ayahNum);
    const vWordsObj = qdcByNum.get(ayahNum);
    const verseKey = vStatic?.verseKey || String(vWordsObj?.verse_key || `${surahNum}:${ayahNum}`);
    const qTs = tsMap.get(verseKey);

    const qWords: Array<{ position: number; text: string }> = Array.isArray(vWordsObj?.words)
      ? vWordsObj.words
          .filter((w: any) => w && w.char_type_name === 'word' && w.text_uthmani)
          .map((w: any) => ({ position: Number(w.position), text: String(w.text_uthmani).trim() }))
      : [];

    const hasQts =
      qTs && Number.isFinite(Number(qTs.timestamp_from)) && Number.isFinite(Number(qTs.timestamp_to));

    let startMs = prevAyahEndMs;
    let endMs = startMs + 3000;
    let fullArabic = vStatic?.arabic || qWords.map((w) => w.text).join(' ');
    let words: SyncedWord[] | undefined;
    let cues: Array<[number, number, number]> | undefined;

    if (qWords.length > 0 && hasQts) {
      const aligned = buildAlignedQuranAyahTiming(
        qWords,
        qTs.segments,
        Number(qTs.timestamp_from),
        Number(qTs.timestamp_to),
        prevAyahEndMs
      );
      startMs = aligned.startMs;
      endMs = aligned.endMs;
      // Keep displayed ayah text 1:1 with the exact highlighted word tokens from QDC v4
      fullArabic = aligned.text;
      exactWordCount += aligned.exactWordCount;
      words = aligned.words.map((w) => ({
        word: w.w,
        startMs: w.s,
        endMs: w.e,
        start: Number((w.s / 1000).toFixed(3)),
        end: Number((w.e / 1000).toFixed(3)),
      }));
      cues = aligned.cues.map(([wi, s, e]) => [wi, s, e]);
    } else if (hasQts) {
      startMs = Math.max(0, Math.round(Number(qTs.timestamp_from)));
      endMs = Math.max(startMs + 250, Math.round(Number(qTs.timestamp_to)));
    }

    prevAyahEndMs = endMs;

    lines.push({
      ayahNumber: ayahNum,
      ayah_number: ayahNum,
      startMs,
      endMs,
      start: Number((startMs / 1000).toFixed(3)),
      end: Number((endMs / 1000).toFixed(3)),
      text: fullArabic,
      translation: vStatic?.urduKanz || undefined,
      translationEn: vStatic?.englishKanz || undefined,
      translations: {
        ur: vStatic?.urduKanz || undefined,
        en: vStatic?.englishKanz || undefined,
      },
      words,
      cues,
    });
  }

  for (let i = 1; i < lines.length; i += 1) {
    const prevEnd = lines[i - 1].endMs ?? 0;
    const prevStart = lines[i - 1].startMs ?? 0;
    const currStart = lines[i].startMs ?? 0;
    if (currStart < prevEnd && currStart >= prevStart + 100) {
      lines[i - 1].endMs = currStart;
      lines[i - 1].end = Number((currStart / 1000).toFixed(3));
    }
  }

  return {
    version: 3,
    source: 'quran_api',
    status: 'ready',
    is_rtl: true,
    language: 'ar',
    syncType: exactWordCount > 0 ? 'word' : 'line',
    isStaticKalam: false,
    isQuranFollowAlong: false,
    surahNumber: surahNum,
    quranComReciterId: reciterId,
    matchedAudioUrl,
    wordSyncExact: exactWordCount > 0,
    lines,
  };
}

/**
 * Fetches synced text/lyrics with strict Quran vs Non-Quran isolation:
 *  - QURAN (`category_slug === 'quran'` or `surah_number != null`):
 *      HARD AI-KILL-SWITCH. Uses ONLY immutable `public.quran_verses` + exact reciter-locked
 *      `quran_com_reciter_id` timings. NEVER touches `track_lyrics`, LRCLIB, or Whisper AI.
 *  - NON-QURAN (`naats`, `nasheeds`, `azkar`, `bayans`, `tafsir-dars`):
 *      Uses ONLY human-verified (`is_verified = true`) rows from `public.track_lyrics`.
 */
function getLyricsApiBase(): string {
  return getApiOrigin();
}

async function fetchEdgeV2Lyrics(
  track: Track,
  durationSec: number,
  lang: string,
  tMs = 0,
  isQuran = false,
  surahNum: number | null = null
): Promise<LyricsPayload | null> {
  try {
    const qs = new URLSearchParams();
    qs.set('lang', sanitizeLyricsLanguageForTrack(lang, isQuran));
    if (tMs > 0) qs.set('t_ms', String(Math.round(tMs)));
    if (track.title) qs.set('title', track.title);
    if (track.reciter?.name || track.reciter?.slug) {
      qs.set('scholar', track.reciter?.name || track.reciter?.slug || '');
    }
    const categorySlug = track.category_slug || track.category?.slug || '';
    if (categorySlug) qs.set('category', categorySlug);
    if (isQuran) qs.set('is_quran', '1');
    if (surahNum && surahNum >= 1 && surahNum <= 114) qs.set('surah', String(surahNum));
    if (
      typeof track.quran_com_reciter_id === 'number' &&
      Number.isInteger(track.quran_com_reciter_id) &&
      track.quran_com_reciter_id > 0
    ) {
      qs.set('quran_com_reciter_id', String(track.quran_com_reciter_id));
    }
    const dur = durationSec > 1000 ? Math.round(durationSec / 1000) : Math.round(durationSec || track.duration_sec || 0);
    if (dur > 0) qs.set('duration', String(dur));
    const audioCandidate = track.audio_64k_url || track.audio_320k_url;
    if (audioCandidate) qs.set('audioUrl', audioCandidate);

    const res = await fetchWithTimeoutClient(
      `${getLyricsApiBase()}/api/lyrics/${encodeURIComponent(track.id)}?${qs.toString()}`,
      6500
    );
    if (!res) return null;

    if (res.status === 202) {
      if (isQuran) return null; // Hard kill-switch: Quran tracks NEVER enter Whisper processing queue
      const body = await res.json().catch(() => ({}));
      return {
        version: 2,
        source: 'r2_whisper',
        status: 'processing',
        retry_after_sec: Number(body?.retry_after_sec || 6),
        is_rtl: /[\u0600-\u06FF]/.test(track.title || ''),
        lines: [],
      };
    }

    if (!res.ok) return null;
    const raw = await res.json().catch(() => null);
    if (raw && (raw.status === 'processing' || raw.status === 'generating')) {
      if (isQuran) return null;
      return {
        version: 2,
        source: raw.source || 'r2_whisper',
        status: 'processing',
        retry_after_sec: Number(raw.retry_after_sec || 6),
        is_rtl: Boolean(raw.is_rtl) || /[\u0600-\u06FF]/.test(track.title || ''),
        lines: [],
      };
    }
    if (!raw || raw.status === 'unavailable' || !Array.isArray(raw.lines) || raw.lines.length === 0) {
      return null;
    }
    // Hard kill-switch: reject any Whisper ASR transcript on a Quran-tagged track
    if (isForbiddenPayloadForQuranTrack(isQuran, raw.source)) {
      return null;
    }
    return normalizePayload(raw);
  } catch {
    return null;
  }
}

export async function fetchSyncedLyrics(
  track: Track,
  durationSec = 0,
  lang = 'original',
  tMs = 0
): Promise<LyricsPayload> {
  const isQuran = isQuranTilawatTrack(track);
  const resolvedLang = sanitizeLyricsLanguageForTrack(lang, isQuran);
  const key = `${track.id}::${resolvedLang}`;

  const surahNumForLang = isQuran ? detectTrackSurahNumber(track) : null;
  const cacheNeedsExactLang = isQuran && resolvedLang !== 'original' && resolvedLang !== 'ar';

  const mem = MEMORY_CACHE.get(key);
  if (
    mem &&
    mem.status === 'ready' &&
    mem.lines.length > 0 &&
    !isForbiddenPayloadForQuranTrack(isQuran, mem.source) &&
    (!cacheNeedsExactLang || mem.translation_lang === resolvedLang || mem.translation_unavailable)
  ) {
    return mem;
  }

  const existingFlight = IN_FLIGHT.get(key);
  if (existingFlight) {
    return existingFlight;
  }

  const job = (async (): Promise<LyricsPayload> => {
    try {
      const idbCached = await readFromIdb(key);
      if (
        idbCached &&
        idbCached.lines.length > 0 &&
        !isForbiddenPayloadForQuranTrack(isQuran, idbCached.source)
      ) {
        const normalized = normalizePayload(idbCached);
        if (!cacheNeedsExactLang || normalized.translation_lang === resolvedLang) {
          MEMORY_CACHE.set(key, normalized);
          return normalized;
        }
      }

      // QURAN FAST PATH: Run Edge V2 (reciter-locked word timestamps) and local verified DB in parallel
      if (isQuran) {
        const [edgePayload, localQuranPayload] = await Promise.all([
          fetchEdgeV2Lyrics(track, durationSec, resolvedLang, tMs, true, surahNumForLang),
          surahNumForLang ? fetchVerifiedQuranLyrics(track).catch(() => null) : Promise.resolve(null),
        ]);

        const chosenBase =
          edgePayload && edgePayload.lines.length > 0 && !isForbiddenPayloadForQuranTrack(true, edgePayload.source)
            ? edgePayload
            : localQuranPayload && localQuranPayload.lines.length > 0
            ? normalizePayload(localQuranPayload)
            : null;

        if (chosenBase) {
          const finalPayload = surahNumForLang
            ? await applyVerifiedQuranEditionClientSide(chosenBase, surahNumForLang, resolvedLang)
            : chosenBase;
          MEMORY_CACHE.set(key, finalPayload);
          if (!finalPayload.translation_unavailable) {
            writeToIdb(key, finalPayload).catch(() => {});
          }
          return finalPayload;
        }

        return {
          source: 'quran_verses',
          status: 'unavailable',
          is_rtl: true,
          language: 'ar',
          script: 'arabic_naskh',
          lines: [],
        };
      }

      // NON-QURAN FAST PATH (ZERO AI TRANSLATION):
      // Fetch Edge V2 (Edge Cache / R2 / Whisper) and verified Supabase `track_lyrics` in parallel!
      const [edgePayload, verifiedKalam] = await Promise.all([
        fetchEdgeV2Lyrics(track, durationSec, 'original', tMs, false, null),
        fetchSupabaseTrackLyrics(track, durationSec).catch(() => null),
      ]);

      // Prefer verified human-curated track_lyrics if edge returned processing/null, or prefer word-synced edge when ready
      if (edgePayload && edgePayload.status === 'ready' && edgePayload.lines.length > 0) {
        MEMORY_CACHE.set(key, edgePayload);
        writeToIdb(key, edgePayload).catch(() => {});
        return edgePayload;
      }

      if (verifiedKalam && verifiedKalam.lines.length > 0) {
        const normalized = normalizePayload(verifiedKalam);
        MEMORY_CACHE.set(key, normalized);
        writeToIdb(key, normalized).catch(() => {});
        return normalized;
      }

      if (edgePayload && edgePayload.status === 'processing') {
        return edgePayload;
      }

      // OFFLINE / LOCAL BACKUP PATH: NON-QURAN INLINE `track.lyrics_or_translation`
      const inlineRaw = String(track.lyrics_or_translation || '').trim();
      if (inlineRaw.length > 0) {
        const inlineLines = inlineRaw
          .split(/\r?\n/)
          .map((s) => s.trim())
          .filter(Boolean);
        if (inlineLines.length > 0) {
          const totalDur = Math.max(
            inlineLines.length * 4,
            durationSec > 1000 ? Math.round(durationSec / 1000) : Math.round(durationSec || track.duration_sec || 0)
          );
          const stepSec = totalDur / inlineLines.length;
          const isRtlInline = /[\u0600-\u06FF]/.test(inlineRaw);
          const inlinePayload: LyricsPayload = {
            version: 2,
            source: 'track_lyrics',
            status: 'ready',
            is_rtl: isRtlInline,
            language: isRtlInline ? 'ur' : 'en',
            syncType: 'static',
            isStaticKalam: true,
            lines: inlineLines.map((text, idx) => {
              const start = Number((idx * stepSec).toFixed(2));
              const end = Number(((idx + 1) * stepSec).toFixed(2));
              return {
                id: idx,
                text,
                start,
                end,
                startMs: Math.round(start * 1000),
                endMs: Math.round(end * 1000),
              };
            }),
          };
          MEMORY_CACHE.set(key, inlinePayload);
          return inlinePayload;
        }
      }

      return {
        source: 'track_lyrics',
        status: 'unavailable',
        is_rtl: false,
        lines: [],
      };
    } finally {
      IN_FLIGHT.delete(key);
    }
  })();

  IN_FLIGHT.set(key, job);
  return job;
}

export function prefetchSyncedLyrics(track: Track | null | undefined): void {
  if (Platform.OS !== 'web' || !track || track.is_live_stream) return;
  const isQuran = isQuranTilawatTrack(track);
  const lang = sanitizeLyricsLanguageForTrack(getSavedLyricsLang(), isQuran);
  const key = `${track.id}::${lang}`;
  if (MEMORY_CACHE.has(key) || IN_FLIGHT.has(key)) return;
  fetchSyncedLyrics(track, track.duration_sec || 0, lang).catch(() => {});
}

export function prefetchSurahQueue(
  currentTrack: Track | null | undefined,
  queue: Track[] = [],
  currentIndex = 0
): void {
  if (Platform.OS !== 'web' || !currentTrack || currentTrack.is_live_stream) return;

  prefetchSyncedLyrics(currentTrack);

  const nextTrack =
    currentIndex >= 0 && currentIndex + 1 < queue.length
      ? queue[currentIndex + 1]
      : null;

  if (nextTrack && !nextTrack.is_live_stream) {
    setTimeout(() => {
      prefetchSyncedLyrics(nextTrack);
    }, 350);
  }
}
