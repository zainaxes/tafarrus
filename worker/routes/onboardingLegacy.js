import { databaseFetch } from '../aeonRest.js';
import {
  UUID_REGEX,
  jsonResponse,
  getSupabaseRestConfig,
  querySupabaseRest,
} from '../middleware/edgeSecurity.js';

// ============================================================================
// Quran Surah & Reciter Detection Helpers (shared with lyricsEngine.js)
// ============================================================================

const EDGE_SURAH_NAMES = [
  'fatiha','baqarah','imran','nisa','maidah','anam','araf','anfal','tawbah','yunus',
  'hud','yusuf','rad','ibrahim','hijr','nahl','isra','kahf','maryam','taha',
  'anbiya','hajj','muminun','nur','furqan','shuara','naml','qasas','ankabut','rum',
  'luqman','sajdah','ahzab','saba','fatir','yasin','saffat','sad','zumar','ghafir',
  'fussilat','shura','zukhruf','dukhan','jathiyah','ahqaf','muhammad','fath','hujurat','qaf',
  'dhariyat','tur','najm','qamar','rahman','waqiah','hadid','mujadilah','hashr','mumtahanah',
  'saff','jumuah','munafiqun','taghabun','talaq','tahrim','mulk','qalam','haqqah','maarij',
  'nuh','jinn','muzzammil','muddaththir','qiyamah','insan','mursalat','naba','naziat','abasa',
  'takwir','infitar','mutaffifin','inshiqaq','buruj','tariq','ala','ghashiyah','fajr','balad',
  'shams','layl','duha','sharh','tin','alaq','qadr','bayyinah','zalzalah','adiyat',
  'qariah','takathur','asr','humazah','fil','quraysh','maun','kawthar','kafirun','nasr',
  'masad','ikhlas','falaq','nas',
];

const EDGE_SURAH_ALIASES = {
  fatihah: 1, faatiha: 1, fateha: 1, baqara: 2, aaliimraan: 3, alimran: 3, aliimran: 3,
  nisaa: 4, maaida: 5, maidah: 5, anaam: 6, araaf: 7, anfaal: 8, tawba: 9, taubah: 9, tauba: 9,
  rad: 13, israa: 17, kahaf: 18, mariam: 19, taahaa: 20, anbiyaa: 21, muminoon: 23, noor: 24,
  furqaan: 25, shuaraa: 26, ankaboot: 29, room: 30, sajda: 32, ahzaab: 33, faatir: 35,
  yaseen: 36, saaffaat: 37, saad: 38, dukhaan: 44, jaathiya: 45, hujuraat: 49, qaaf: 50,
  dhaariyat: 51, toor: 52, rahmaan: 55, rehman: 55, waaqia: 56, waqia: 56, mujadila: 58,
  mujaadila: 58, mumtahana: 60, jumua: 62, munaafiqoon: 63, taghaabun: 64, talaaq: 65,
  mulk: 67, haaqqa: 69, maaarij: 70, maarij: 70, nooh: 71, muzammil: 73, mudassir: 74,
  qiyaama: 75, insaan: 76, dahr: 76, mursalaat: 77, naaziaat: 79, infitaar: 82, inshiqaaq: 84,
  burooj: 85, taariq: 86, alaa: 87, ghaashiya: 88, lail: 92, dhuhaa: 93, inshirah: 94,
  alamnashrah: 94, bayyina: 98, zalzala: 99, aadiyaat: 100, qaaria: 101, takaathur: 102,
  humaza: 104, feel: 105, quraish: 106, maaun: 107, kausar: 108, kaafiroon: 109, lahab: 111,
  ikhlaas: 112, naas: 114,
};

const EDGE_SURAH_CANDIDATES = (() => {
  const list = [];
  for (let i = 0; i < EDGE_SURAH_NAMES.length; i += 1) {
    list.push([EDGE_SURAH_NAMES[i], i + 1]);
  }
  for (const [alias, num] of Object.entries(EDGE_SURAH_ALIASES)) {
    list.push([alias, num]);
  }
  list.sort((a, b) => b[0].length - a[0].length);
  return list;
})();

function edgeDetectSurah(title = '') {
  const clean = String(title || '').trim();
  if (!clean) return null;
  const explicitNum = clean.match(/(?:surah|sura|surat|chapter)\s*#?\s*0*(\d{1,3})\b/i);
  if (explicitNum) {
    const n = parseInt(explicitNum[1], 10);
    if (n >= 1 && n <= 114) return n;
  }
  const explicitChCode = clean.match(/(?:\(|\b)ch[-\s]*0*(\d{1,3})(?:\)|\b)/i);
  if (explicitChCode) {
    const n = parseInt(explicitChCode[1], 10);
    if (n >= 1 && n <= 114) return n;
  }
  const leadingNum = clean.match(/^\s*0*(\d{1,3})\s*[-–:.]/);
  if (leadingNum) {
    const n = parseInt(leadingNum[1], 10);
    if (n >= 1 && n <= 114) return n;
  }
  const norm = clean
    .toLowerCase()
    .replace(/['`’]/g, '')
    .replace(/[\-_]/g, ' ')
    .replace(/\b(surah|sura|surat|chapter|al|ar|as|ash|at|az|ad|an|adh)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const compact = norm.replace(/\s+/g, '');
  // Exact match (or space-normalized token match) first — zero substring collisions
  for (const [name, num] of EDGE_SURAH_CANDIDATES) {
    if (norm === name || compact === name) return num;
  }
  // Word-bounded match longest-first (also supports hyphenated forms like "ta ha" -> "taha", "ya sin" -> "yasin")
  const tokens = norm.split(' ').filter(Boolean);
  for (const [name, num] of EDGE_SURAH_CANDIDATES) {
    if (tokens.includes(name)) return num;
    if (name.length >= 4 && compact === name) return num;
  }
  for (let t = 0; t + 1 < tokens.length; t += 1) {
    const pair = tokens[t] + tokens[t + 1];
    for (const [name, num] of EDGE_SURAH_CANDIDATES) {
      if (pair === name) return num;
    }
  }
  return null;
}

function edgePickQuranReciterId(scholar = '', title = '') {
  const hay = String(scholar || '').trim();
  if (!hay) return null;
  const full = `${hay} ${title || ''}`;
  if (/afasy|alafasi|mishar[iy]/i.test(hay)) return 7;
  if (/sudais|sudaes/i.test(hay)) return 3;
  if (/shuraim|shuraym/i.test(hay)) return 10;
  if (/abdul\s*bas[ie]t|abdulsamad/i.test(hay)) return /mujawwad/i.test(full) ? 1 : 2;
  if (/hussary|husary/i.test(hay)) return /muallim/i.test(full) ? 12 : 6;
  if (/minshawi/i.test(hay)) return /mujawwad/i.test(full) ? 8 : 9;
  if (/shatri/i.test(hay)) return 4;
  if (/rifai|hani/i.test(hay)) return 5;
  if (/tablawi/i.test(hay)) return 11;
  return null;
}

async function handlePatchDurationApi(request, env, trackId) {
  if (request.method !== 'PATCH') {
    return jsonResponse({ error: 'Method not allowed' }, 405, 0);
  }
  if (!UUID_REGEX.test(trackId)) {
    return jsonResponse({ error: 'Invalid track UUID' }, 400, 0);
  }
  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: 'Invalid JSON body' }, 400, 0);
  }
  const secs = Math.round(Number(body?.duration_seconds));
  if (!Number.isFinite(secs) || secs < 1 || secs > 86400) {
    return jsonResponse({ error: 'duration_seconds must be between 1 and 86400' }, 400, 0);
  }

  const sb = getSupabaseRestConfig(env);
  let persisted = false;
  try {
    if (env.SUPABASE_SERVICE_ROLE_KEY) {
      const r = await databaseFetch(env, `${sb.url}/rest/v1/tracks?id=eq.${encodeURIComponent(trackId)}`, {
        method: 'PATCH',
        headers: {
          apikey: env.SUPABASE_SERVICE_ROLE_KEY,
          Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ duration_sec: secs }),
      });
      persisted = r.ok;
    } else {
      const r = await databaseFetch(env, `${sb.url}/rest/v1/rpc/heal_track_duration`, {
        method: 'POST',
        headers: {
          apikey: sb.key,
          Authorization: `Bearer ${sb.key}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ p_track_id: trackId, p_duration_sec: secs }),
      });
      persisted = r.ok;
    }
  } catch {
    persisted = false;
  }

  return jsonResponse({ ok: true, track_id: trackId, duration_seconds: secs, persisted }, 200, 0);
}

const ONBOARDING_LANG_META = {
  urdu: { code: 'Urdu', name: 'Urdu', nativeLabel: 'اردو', display: 'Urdu / اردو', color: '#14452F', order: 1 },
  arabic: { code: 'Arabic', name: 'Arabic', nativeLabel: 'العربية', display: 'Arabic / العربية', color: '#1A2B4C', order: 2 },
  english: { code: 'English', name: 'English', nativeLabel: 'English', display: 'English', color: '#222222', order: 3 },
  punjabi: { code: 'Punjabi', name: 'Punjabi', nativeLabel: 'پنجابی', display: 'Punjabi / پنجابی', color: '#4A1C24', order: 4 },
  persian: { code: 'Persian', name: 'Farsi', nativeLabel: 'فارسی', display: 'Farsi / فارسی', color: '#113B42', order: 5 },
  farsi: { code: 'Persian', name: 'Farsi', nativeLabel: 'فارسی', display: 'Farsi / فارسی', color: '#113B42', order: 5 },
  hindi: { code: 'Hindi', name: 'Hindi', nativeLabel: 'हिन्दी', display: 'Hindi / हिन्दी', color: '#252830', order: 6 },
  bengali: { code: 'Bengali', name: 'Bengali', nativeLabel: 'বাংলা', display: 'Bengali / বাংলা', color: '#1C3B2D', order: 7 },
  turkish: { code: 'Turkish', name: 'Turkish', nativeLabel: 'Türkçe', display: 'Turkish / Türkçe', color: '#3B2332', order: 8 },
};

async function handleOnboardingScholarsApi(request, env) {
  const reqUrl = new URL(request.url);
  const q = (reqUrl.searchParams.get('q') || '').trim().toLowerCase();
  const limit = Math.max(1, Math.min(parseInt(reqUrl.searchParams.get('limit') || '40', 10) || 40, 100));

  const reciters =
    (await querySupabaseRest(
      env,
      'public_verified_reciters?select=id,name,slug,bio,avatar_url,verified_badge,monthly_listeners_display&limit=400'
    )) || [];

  const filtered = reciters
    .filter(
      (r) =>
        r &&
        r.name &&
        r.name.trim().length > 3 &&
        !/^(?:greentech|test|unknown|admin|demo|sample)$|aamir\s+liaquat|amir\s+liaquat/i.test(
          `${r.name} ${r.slug || ''}`
        )
    )
    .filter((r) => !q || r.name.toLowerCase().includes(q) || (r.slug || '').toLowerCase().includes(q))
    .sort((a, b) => Number(Boolean(b.avatar_url)) - Number(Boolean(a.avatar_url)))
    .slice(0, limit);

  return jsonResponse({ scholars: filtered, total: filtered.length }, 200, 300);
}

async function handleOnboardingLanguagesApi(env) {
  const [books, tracks] = await Promise.all([
    querySupabaseRest(env, 'books?select=language&is_quarantined=eq.false&limit=3000'),
    querySupabaseRest(env, 'tracks?select=genre_tags&is_quarantined=eq.false&limit=1500'),
  ]);
  const counts = new Map();
  const bump = (v, n = 1) => {
    const meta = ONBOARDING_LANG_META[String(v || '').trim().toLowerCase()];
    if (meta) counts.set(meta.code, (counts.get(meta.code) || 0) + n);
  };
  for (const b of books || []) bump(b.language, 1);
  for (const t of tracks || []) {
    if (Array.isArray(t.genre_tags)) t.genre_tags.forEach((tag) => bump(tag, 1));
  }
  bump('arabic', 114);
  bump('urdu', 100);

  const items = [];
  const seen = new Set();
  for (const meta of Object.values(ONBOARDING_LANG_META)) {
    if (seen.has(meta.code)) continue;
    seen.add(meta.code);
    const count = counts.get(meta.code) || 0;
    if (count > 0) items.push({ ...meta, count });
  }
  items.sort((a, b) => a.order - b.order);
  return jsonResponse({ languages: items }, 200, 600);
}

async function handlePersonalizedFeedApi(request, env) {
  const reqUrl = new URL(request.url);
  const scholarIds = (reqUrl.searchParams.get('scholarIds') || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 30);
  const languages = (reqUrl.searchParams.get('languages') || '')
    .split(',')
    .map((s) => s.trim().replace(/[^a-zA-Z]/g, ''))
    .filter(Boolean)
    .slice(0, 10);

  const uuidIds = scholarIds.filter((id) => UUID_REGEX.test(id));
  const trackQuery =
    uuidIds.length > 0
      ? `public_verified_tracks?select=*&reciter_id=in.(${encodeURIComponent(uuidIds.join(','))})&order=is_featured.desc,created_at.desc&limit=40`
      : 'public_verified_tracks?select=*&order=is_featured.desc,created_at.desc&limit=24';
  const bookQuery =
    languages.length > 0
      ? `public_verified_books?select=*&language=in.(${languages.join(',')})&order=is_featured.desc,created_at.desc&limit=24`
      : 'public_verified_books?select=*&order=is_featured.desc,created_at.desc&limit=16';

  const [tracks, books] = await Promise.all([
    querySupabaseRest(env, trackQuery),
    querySupabaseRest(env, bookQuery),
  ]);

  return jsonResponse(
    {
      scholarIds,
      languages,
      pickedForYouTracks: Array.isArray(tracks) ? tracks : [],
      pickedForYouBooks: Array.isArray(books) ? books : [],
    },
    200,
    120
  );
}

export {
  edgeDetectSurah,
  edgePickQuranReciterId,
  handlePatchDurationApi,
  handleOnboardingScholarsApi,
  handleOnboardingLanguagesApi,
  handlePersonalizedFeedApi,
};
