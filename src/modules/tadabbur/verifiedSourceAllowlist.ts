/**
 * Taffarus — Strictly Verified Ahl-us-Sunnah wal-Jama'ah (Hanafi / Maturidi)
 * Content & Source Allowlist Registry
 *
 * Scope:
 *  - `/tadabbur/ibadah`: 4 categories, 44 items
 *  - `/tadabbur/fiqh`: 30 categories (15 with dedicated verified dossiers,
 *    15 strictly locked to Wave 1 R2 Hanafi books pending dedicated audit)
 *
 * Pure zero-dependency module so runtime code, build scripts, and tests share
 * one authoritative allowlist and denylist.
 */

export const HARD_DENYLIST_BOOKLETS: readonly string[] = [
  'namaz-e-janaza-ka-tariqa-shafai',
  'qaza-namazon-ka-tariqa-shafai',
  'wuzu-aur-science-shafai',
  'uddah-al-hisn-al-hasin',
];

export const HARD_DENYLIST_AUTHORS_AND_TERMS: readonly string[] = [
  'sir william jones',
  'almaric rumsey',
  'binori town',
  'mufti taqi usmani',
  'taqi usmani',
  'mufti tariq masood',
  'tariq masood',
  'dr. farhat hashmi',
  'farhat hashmi',
  'engineer muhammad ali mirza',
  'muhammad ali mirza',
  'tehsin abo barirah',
  'en:halal',
];

export const HARD_DENYLIST_CHANNELS: readonly string[] = [
  'siraate mustaqeem',
  'madani channel dekhte rahiye',
  '@attarkachaman786',
  'ayaan qadri chal madina',
  'madani guide',
  'asfa media',
  'nida e haq official',
  'ghulam raza nagpur',
  'durooseislam',
  'bint_e_hawa or islam',
  'hadia islamic lifestyle',
  'al-qalam speeches',
  'darul uloom',
  'syed zohaib bukhari',
  'sameer zankar',
  'fatima shaikh',
  'falah',
  'pyara deen islam 1',
  'asrar ahmad kashmiri',
  'huzoor zeenat ul fuqaha',
  'islamtimeline',
  'sunni hanafi',
  'kassim ahmed',
  'al hussain foundation',
];

const DENYLIST_PATTERNS: ReadonlyArray<{ label: string; regex: RegExp }> = [
  { label: 'Shafi-only booklet', regex: /(?:namaz-e-janaza-ka-tariqa-shafai|qaza-namazon-ka-tariqa-shafai|wuzu-aur-science-shafai)/i },
  { label: 'Orientalist As-Sirajiyyah translation', regex: /\b(?:sir\s+william\s+jones|almaric\s+rumsey)\b/i },
  { label: 'Binori Town / non-Sunni source', regex: /\b(?:binori\s+town|uddah[\s-]*al[\s-]*hisn[\s-]*al[\s-]*hasin)\b/i },
  { label: 'Denylisted speaker/author', regex: /\b(?:mufti\s+taqi\s+usmani|taqi\s+usmani|mufti\s+tariq\s+masood|tariq\s+masood|farhat\s+hashmi|(?:engineer\s+)?muhammad\s+ali\s+mirza|tehsin\s+abo\s+barirah)\b/i },
  { label: 'Crowd-sourced Open Food Facts halal tag', regex: /\ben:halal\b/i },
  {
    label: 'Unofficial fan/affiliate re-upload channel',
    regex: /(?:siraate\s+mustaqeem|madani\s+channel\s+dekhte\s+rahiye|@?attarkachaman786|ayaan\s+qadri\s+chal\s+madina|\bmadani\s+guide\b|\basfa\s+media\b|\bnida\s+e\s+haq\s+official\b|\bghulam\s+raza\s+nagpur\b|\bdurooseislam\b|\bbint_e_hawa\s+or\s+islam\b|\bhadia\s+islamic\s+lifestyle\b|\bal-qalam\s+speeches\b|\bsyed\s+zohaib\s+bukhari\b|\bsameer\s+zankar\b|\bfatima\s+shaikh\b|\bpyara\s+deen\s+islam\s+1\b|\basrar\s+ahmad\s+kashmiri\b|\bhuzoor\s+zeenat\s+ul\s+fuqaha\b|\bislamtimeline\b|\bkassim\s+ahmed\b|\bal\s+hussain\s+foundation\b)/i,
  },
];

export function matchDenylistedSunniSource(input: string | null | undefined): string | null {
  const s = String(input || '').trim();
  if (!s) return null;
  for (const p of DENYLIST_PATTERNS) {
    if (p.regex.test(s)) return p.label;
  }
  const lower = s.toLowerCase();
  if (lower === 'darul uloom' || lower === 'falah' || lower === 'sunni hanafi') {
    return 'Unofficial fan/affiliate re-upload channel';
  }
  return null;
}

export function isDenylistedSunniSource(input: string | null | undefined): boolean {
  return matchDenylistedSunniSource(input) !== null;
}

// =============================================================================
// PART 1: /tadabbur/ibadah (4 Categories, 44 Items)
// =============================================================================

export interface VerifiedIbadahItem {
  id: string;
  category: 'purification' | 'obligatory_witr' | 'sunnah_special' | 'duas_azkar';
  title: string;
  itemCount: number;
  variantMode?: 'gender_2way' | 'janazah_4way' | 'none';
  quranPointerOnly?: boolean;
  requiresSunniGradingLock?: boolean;
  verifiedTextUrls: readonly string[];
  officialVideoIds: readonly string[];
}

export const VERIFIED_IBADAH_ALLOWLIST: readonly VerifiedIbadahItem[] = [
  // Category 1: Purification & Ablution (3 items)
  {
    id: 'wudu',
    category: 'purification',
    title: 'Method of Wudu (Ablution)',
    itemCount: 1,
    variantMode: 'gender_2way',
    verifiedTextUrls: [
      'https://www.dawateislami.net/bookslibrary/ur/faizan-namaz',
      'https://www.dawateislami.net/bookslibrary/en/blessings-of-salah/page-1',
      'https://www.dawateislami.net/bookslibrary/en/method-of-wudu-hanafi',
      'https://www.dawateislami.net/bookslibrary/ur/loh-e-mahfooz/wazu-ka-tarika',
    ],
    officialVideoIds: ['goPgxgSnFis'],
  },
  {
    id: 'ghusl',
    category: 'purification',
    title: 'Method of Ghusl (Ritual Bath)',
    itemCount: 1,
    variantMode: 'gender_2way',
    verifiedTextUrls: [
      'https://www.dawateislami.net/bookslibrary/ur/ghusl-ka-tariqa',
      'https://www.dawateislami.net/bookslibrary/en/method-of-ghusl-hanafi',
      'https://www.dawateislami.net/bookslibrary/ur/faizan-namaz',
      'https://www.dawateislami.net/bookslibrary/en/blessings-of-salah/page-1',
    ],
    officialVideoIds: ['ACybGJ8VrCk', 'Kr6YhVnWw5c', 'DqYQYBMAD-A'],
  },
  {
    id: 'tayammum',
    category: 'purification',
    title: 'Method of Tayammum (Dry Ablution)',
    itemCount: 1,
    variantMode: 'none',
    verifiedTextUrls: [
      'https://www.dawateislami.net/bookslibrary/ur/faizan-namaz',
      'https://www.dawateislami.net/bookslibrary/en/blessings-of-salah/page-1',
      'https://www.dawateislami.net/bookslibrary/ur/ghusl-ka-tariqa',
      'https://www.dawateislami.net/bookslibrary/en/method-of-ghusl-hanafi',
    ],
    officialVideoIds: ['4UDFXg2qU9Q', '-zzhwNVuyB4'],
  },

  // Category 2: Obligatory & Witr Prayers (1 item)
  {
    id: 'witr',
    category: 'obligatory_witr',
    title: 'Method of Witr Prayer',
    itemCount: 1,
    variantMode: 'none',
    verifiedTextUrls: [
      'https://www.dawateislami.net/bookslibrary/ur/namaz-kay-ahkam',
      'https://www.dawateislami.net/bookslibrary/en/laws-of-salah',
    ],
    officialVideoIds: ['zfOM9fnCz1k', 'oVZPhHpc2WA', 'hllLL3nrt08', '0shSB9s6IDg', 'nkJKO9b_KKM'],
  },

  // Category 3: Sunnah & Special Prayers (13 items)
  {
    id: 'namaz',
    category: 'sunnah_special',
    title: 'Practical Method of Salah (Hanafi)',
    itemCount: 1,
    variantMode: 'gender_2way',
    verifiedTextUrls: [
      'https://www.dawateislami.net/bookslibrary/ur/namaz-kay-ahkam',
      'https://www.dawateislami.net/bookslibrary/en/laws-of-salah',
      'https://www.dawateislami.net/bookslibrary/ur/islami-behno-ki-namaz',
      'https://archive.org/details/islami-behno-ki-namaz_20230828',
      'https://www.dawateislami.net/bookslibrary/en/salah-for-islamic-sisters',
    ],
    officialVideoIds: [
      'jXNlJEZDd0E', 'v8wqDuJs9c4', 'Tfp_0Orzlzg', '0oJviXbk4nY', 'eROYtzdPv90',
      'E23_D4JBAqo', 'RxKHfn9UVCc', 'Gz5SYqnai2o', 'm9rizUh_VSg',
    ],
  },
  {
    id: 'sajdah_sahw',
    category: 'sunnah_special',
    title: 'Sajdah Sahw (Prostration of Forgetfulness)',
    itemCount: 1,
    variantMode: 'none',
    verifiedTextUrls: [
      'https://www.dawateislami.net/bookslibrary/ur/namaz-kay-ahkam',
      'https://www.dawateislami.net/bookslibrary/en/laws-of-salah',
    ],
    officialVideoIds: ['PeXcXTQCnho', 'nb5M8GLk8UY', 'rteGhIThIiY'],
  },
  {
    id: 'qaza_salah',
    category: 'sunnah_special',
    title: 'Qaza Salah (Missed Prayers) Guide',
    itemCount: 1,
    variantMode: 'none',
    verifiedTextUrls: [
      'https://www.dawateislami.net/bookslibrary/ur/qaza-namazon-ka-tariqa',
      'https://www.dawateislami.net/bookslibrary/en/method-of-missed-salah-hanafi',
    ],
    officialVideoIds: ['FjFz1zdBPS4', '_VQ6A2P4HqY'],
  },
  {
    id: 'janazah',
    category: 'sunnah_special',
    title: 'Method of Janazah (Funeral Prayer)',
    itemCount: 1,
    variantMode: 'janazah_4way',
    verifiedTextUrls: [
      'https://www.dawateislami.net/bookslibrary/ur/namaz-e-janaza-ka-tariqa',
      'https://www.dawateislami.net/bookslibrary/ur/tajheez-o-takfeen-ka-tariqa-card/kafan-dafan-ka-tarika',
      'https://www.dawateislami.net/bookslibrary/en/method-of-funeral-salah',
    ],
    officialVideoIds: ['1f58lnYgqfQ', 'C644ARTLe84'],
  },
  {
    id: 'eidain',
    category: 'sunnah_special',
    title: 'Method of Eid Prayers (Fitr & Adha)',
    itemCount: 1,
    variantMode: 'none',
    verifiedTextUrls: [
      'https://www.dawateislami.net/bookslibrary/ur/namaz-e-eid-ka-tariqa',
      'https://www.dawateislami.net/bookslibrary/en/method-of-eid-salah-hanafi',
    ],
    officialVideoIds: ['0of_ndNlWUA'],
  },
  {
    id: 'tarawih',
    category: 'sunnah_special',
    title: 'Method of Tarawih Prayer (20 Rakats)',
    itemCount: 1,
    variantMode: 'none',
    verifiedTextUrls: [
      'https://www.dawateislami.net/bookslibrary/ur/namaz-kay-ahkam',
      'https://www.dawateislami.net/bookslibrary/en/laws-of-salah',
    ],
    officialVideoIds: ['6UYHH7aYNFU'],
  },
  {
    id: 'tahajjud',
    category: 'sunnah_special',
    title: 'Method of Tahajjud (Night Prayer)',
    itemCount: 1,
    variantMode: 'none',
    verifiedTextUrls: [
      'https://www.dawateislami.net/bookslibrary/ur/namaz-kay-ahkam',
      'https://www.dawateislami.net/bookslibrary/en/laws-of-salah',
    ],
    officialVideoIds: ['KpQ-jn472oA', 'ceyYtiFgCWk', '6XNGsKUt5gs'],
  },
  {
    id: 'istikhara',
    category: 'sunnah_special',
    title: 'Method of Salat-ul-Istikhara',
    itemCount: 1,
    variantMode: 'none',
    verifiedTextUrls: [
      'https://www.dawateislami.net/bookslibrary/ur/namaz-kay-ahkam',
      'https://www.dawateislami.net/bookslibrary/en/laws-of-salah',
      'https://www.dawateislami.net/bookslibrary/ur/khazina-e-rahmat',
    ],
    officialVideoIds: ['eirokp2ALm4'],
  },
  {
    id: 'salat_ut_tasbih',
    category: 'sunnah_special',
    title: 'Method of Salat-ut-Tasbih',
    itemCount: 1,
    variantMode: 'none',
    verifiedTextUrls: [
      'https://www.dawateislami.net/bookslibrary/ur/namaz-kay-ahkam',
      'https://www.dawateislami.net/bookslibrary/en/laws-of-salah',
    ],
    officialVideoIds: ['2rmIQVZLwpY', 'c-ScanYvKQM'],
  },
  {
    id: 'eclipse_salah',
    category: 'sunnah_special',
    title: 'Method of Eclipse Prayers (Kusuf & Khusuf)',
    itemCount: 1,
    variantMode: 'none',
    verifiedTextUrls: [
      'https://www.dawateislami.net/bookslibrary/ur/namaz-kay-ahkam',
      'https://www.dawateislami.net/bookslibrary/en/laws-of-salah',
    ],
    officialVideoIds: ['pvD6Cr3NNpY'],
  },
  {
    id: 'umrah',
    category: 'sunnah_special',
    title: 'Complete Method of Umrah',
    itemCount: 1,
    variantMode: 'none',
    verifiedTextUrls: [
      'https://www.dawateislami.net/bookslibrary/ur/rafiq-ul-mutamirin',
      'https://www.dawateislami.net/bookslibrary/en/rafiq-ul-mutamirin',
      'https://archive.org/details/WelcomeToIslam_201801',
    ],
    officialVideoIds: ['QVmUsGEiAZA', '2nvacJTHdmo'],
  },
  {
    id: 'hajj_5_days',
    category: 'sunnah_special',
    title: 'Complete 5 Days of Hajj Guide',
    itemCount: 1,
    variantMode: 'none',
    verifiedTextUrls: [
      'https://www.dawateislami.net/bookslibrary/en/rafiq-ul-haramayn',
      'https://archive.org/details/WelcomeToIslam_201801',
    ],
    officialVideoIds: ['E_3vvYt-olE', '2nvacJTHdmo', 'BVOC6v5tmFs'],
  },
  {
    id: 'jamaat_sunnah',
    category: 'sunnah_special',
    title: 'Congregational Salah & Masbuq Rules',
    itemCount: 1,
    variantMode: 'none',
    verifiedTextUrls: [
      'https://www.dawateislami.net/bookslibrary/ur/namaz-kay-ahkam',
      'https://www.dawateislami.net/bookslibrary/en/laws-of-salah',
    ],
    officialVideoIds: ['7b6U04R9p9s'],
  },

  // Category 4: Du'as & Azkar (9 subcategories / 27 items total)
  {
    id: 'daily_routine_duas',
    category: 'duas_azkar',
    title: 'Daily Routine Duas',
    itemCount: 3,
    requiresSunniGradingLock: true,
    verifiedTextUrls: [
      'https://www.dawateislami.net/bookslibrary/ur/khazina-e-rahmat',
      'https://archive.org/details/Azkar-e-Nabavi',
      'https://archive.org/details/dli.ministry.25105',
      'https://archive.org/details/dli.ministry.27006',
      'https://www.dawateislami.net/bookslibrary/ur/madani-panj-surah',
      'https://www.dawateislami.net/bookslibrary/en/madani-treasure-of-blessings',
      'https://github.com/Kind-Unes/Adhkar-Duaa-Multilingual-Database',
      'https://github.com/wafaaelmaandy/Hisn-Muslim-Json',
    ],
    officialVideoIds: [],
  },
  {
    id: 'salah_masjid_duas',
    category: 'duas_azkar',
    title: 'Salah & Masjid Duas',
    itemCount: 2,
    requiresSunniGradingLock: true,
    verifiedTextUrls: [
      'https://www.dawateislami.net/bookslibrary/ur/khazina-e-rahmat',
      'https://archive.org/details/Azkar-e-Nabavi',
      'https://archive.org/details/dli.ministry.25105',
      'https://archive.org/details/dli.ministry.27006',
      'https://www.dawateislami.net/bookslibrary/ur/madani-panj-surah',
      'https://www.dawateislami.net/bookslibrary/en/madani-treasure-of-blessings',
      'https://github.com/Kind-Unes/Adhkar-Duaa-Multilingual-Database',
      'https://github.com/wafaaelmaandy/Hisn-Muslim-Json',
    ],
    officialVideoIds: [],
  },
  {
    id: 'distress_travel_protection',
    category: 'duas_azkar',
    title: 'Distress, Travel & Protection',
    itemCount: 3,
    requiresSunniGradingLock: true,
    verifiedTextUrls: [
      'https://www.dawateislami.net/bookslibrary/ur/khazina-e-rahmat',
      'https://archive.org/details/Azkar-e-Nabavi',
      'https://archive.org/details/dli.ministry.25105',
      'https://archive.org/details/dli.ministry.27006',
      'https://www.dawateislami.net/bookslibrary/ur/madani-panj-surah',
      'https://www.dawateislami.net/bookslibrary/en/madani-treasure-of-blessings',
      'https://github.com/Kind-Unes/Adhkar-Duaa-Multilingual-Database',
      'https://github.com/wafaaelmaandy/Hisn-Muslim-Json',
    ],
    officialVideoIds: [],
  },
  {
    id: 'morning_evening_azkar',
    category: 'duas_azkar',
    title: 'Morning & Evening Azkar',
    itemCount: 2,
    requiresSunniGradingLock: true,
    verifiedTextUrls: [
      'https://www.dawateislami.net/bookslibrary/ur/madani-panj-surah',
      'https://www.dawateislami.net/bookslibrary/en/madani-treasure-of-blessings',
      'https://archive.org/details/Azkar-e-Nabavi',
      'https://archive.org/details/dli.ministry.25105',
      'https://archive.org/details/dli.ministry.27006',
      'https://www.dawateislami.net/bookslibrary/ur/al-wazifa-tul-karima',
      'https://archive.org/details/al-wazifa-tul-karima',
    ],
    officialVideoIds: [],
  },
  {
    id: 'durood_istighfar',
    category: 'duas_azkar',
    title: 'Durood & Istighfar',
    itemCount: 2,
    requiresSunniGradingLock: true,
    verifiedTextUrls: [
      'https://www.dawateislami.net/bookslibrary/ur/madani-panj-surah',
      'https://www.dawateislami.net/bookslibrary/en/madani-treasure-of-blessings',
      'https://archive.org/details/Azkar-e-Nabavi',
      'https://archive.org/details/dli.ministry.25105',
      'https://archive.org/details/dli.ministry.27006',
      'https://www.dawateislami.net/bookslibrary/ur/al-wazifa-tul-karima',
      'https://archive.org/details/al-wazifa-tul-karima',
    ],
    officialVideoIds: [],
  },
  {
    id: 'al_wazifah_al_karimah',
    category: 'duas_azkar',
    title: 'Al-Wazifah al-Karimah',
    itemCount: 2,
    verifiedTextUrls: [
      'https://www.dawateislami.net/bookslibrary/ur/al-wazifa-tul-karima',
      'https://archive.org/details/al-wazifa-tul-karima',
    ],
    officialVideoIds: [],
  },
  {
    id: 'manzil_quranic_protection',
    category: 'duas_azkar',
    title: 'Manzil & Quranic Protection',
    itemCount: 3,
    quranPointerOnly: true,
    verifiedTextUrls: [],
    officialVideoIds: [],
  },
  {
    id: 'rohani_ilaj',
    category: 'duas_azkar',
    title: 'Spiritual Healing (Rohani Ilaj)',
    itemCount: 2,
    verifiedTextUrls: [
      'https://www.dawateislami.net/bookslibrary/ur/40-rohani-ilaj',
      'https://www.dawateislami.net/bookslibrary/en/40-spiritual-cures/page-1',
      'https://www.dawateislami.net/bookslibrary/en/ailing-worshipper/page-2',
      'https://www.dawateislami.net/bookslibrary/ur/madani-panj-surah',
      'https://www.dawateislami.net/bookslibrary/en/madani-treasure-of-blessings',
    ],
    officialVideoIds: [],
  },
  {
    id: 'six_kalimas_iman',
    category: 'duas_azkar',
    title: 'Six Kalimas & Iman',
    itemCount: 8,
    verifiedTextUrls: [
      'https://www.dawateislami.net/bookslibrary/ur/faizan-namaz',
      'https://www.dawateislami.net/bookslibrary/en/blessings-of-salah/page-1',
    ],
    officialVideoIds: [],
  },
];

// =============================================================================
// PART 2: /tadabbur/fiqh (30 Categories)
// =============================================================================

export interface VerifiedFiqhCategoryDossier {
  number: number;
  title: string;
  externalSourcesAllowed: boolean;
  wave1R2Books: readonly string[];
  verifiedUrls: readonly string[];
  verifiedCodeRepos: readonly string[];
  officialVideoIds: readonly string[];
}

export const VERIFIED_FIQH_CATEGORIES: readonly VerifiedFiqhCategoryDossier[] = [
  {
    number: 1,
    title: 'Wudu & Ablution',
    externalSourcesAllowed: true,
    wave1R2Books: ['Bahar-e-Shariat Part 2', 'Qanoon-e-Shariat'],
    verifiedUrls: [
      'https://www.dawateislami.net/bookslibrary/ur/faizan-namaz',
      'https://www.dawateislami.net/bookslibrary/en/method-of-wudu-hanafi',
      'https://www.dawateislami.net/bookslibrary/ur/namaz-kay-ahkam',
    ],
    verifiedCodeRepos: [],
    officialVideoIds: ['goPgxgSnFis'],
  },
  {
    number: 2,
    title: 'Ghusl & Ritual Bath',
    externalSourcesAllowed: true,
    wave1R2Books: ['Bahar-e-Shariat Part 2', 'Qanoon-e-Shariat'],
    verifiedUrls: [
      'https://www.dawateislami.net/bookslibrary/ur/ghusl-ka-tariqa',
      'https://www.dawateislami.net/bookslibrary/en/method-of-ghusl-hanafi',
    ],
    verifiedCodeRepos: [],
    officialVideoIds: ['ACybGJ8VrCk', 'Kr6YhVnWw5c', 'DqYQYBMAD-A'],
  },
  {
    number: 3,
    title: 'Tayammum & Masah',
    externalSourcesAllowed: true,
    wave1R2Books: ['Bahar-e-Shariat Part 2'],
    verifiedUrls: [
      'https://www.dawateislami.net/bookslibrary/ur/ghusl-ka-tariqa',
      'https://www.dawateislami.net/bookslibrary/en/method-of-ghusl-hanafi',
    ],
    verifiedCodeRepos: [],
    officialVideoIds: ['4UDFXg2qU9Q', '-zzhwNVuyB4'],
  },
  {
    number: 4,
    title: 'Impurities & Purification',
    externalSourcesAllowed: false,
    wave1R2Books: ['Bahar-e-Shariat Part 2'],
    verifiedUrls: [],
    verifiedCodeRepos: [],
    officialVideoIds: [],
  },
  {
    number: 5,
    title: "Women's Purity",
    externalSourcesAllowed: false,
    wave1R2Books: ['Bahar-e-Shariat Part 2', 'Islami Behno ki Namaz'],
    verifiedUrls: [],
    verifiedCodeRepos: [],
    officialVideoIds: [],
  },
  {
    number: 6,
    title: 'Adhan & Prayer Times',
    externalSourcesAllowed: false,
    wave1R2Books: ['Bahar-e-Shariat Part 3', 'Faizan-e-Namaz'],
    verifiedUrls: [],
    verifiedCodeRepos: [],
    officialVideoIds: [],
  },
  {
    number: 7,
    title: 'Salah Essentials & Postures',
    externalSourcesAllowed: true,
    wave1R2Books: ['Bahar-e-Shariat Part 3', 'Qanoon-e-Shariat', 'Zia-us-Salat'],
    verifiedUrls: [
      'https://www.dawateislami.net/bookslibrary/ur/namaz-kay-ahkam',
      'https://www.dawateislami.net/bookslibrary/en/laws-of-salah',
      'https://www.dawateislami.net/bookslibrary/ur/islami-behno-ki-namaz',
    ],
    verifiedCodeRepos: [],
    officialVideoIds: ['jXNlJEZDd0E', 'v8wqDuJs9c4', 'Tfp_0Orzlzg', '0oJviXbk4nY', 'E23_D4JBAqo', 'RxKHfn9UVCc'],
  },
  {
    number: 8,
    title: 'Salah Breakers & Sajdah Sahw',
    externalSourcesAllowed: true,
    wave1R2Books: ['Bahar-e-Shariat Part 4'],
    verifiedUrls: ['https://www.dawateislami.net/bookslibrary/ur/namaz-kay-ahkam'],
    verifiedCodeRepos: [],
    officialVideoIds: ['PeXcXTQCnho', 'nb5M8GLk8UY', 'rteGhIThIiY'],
  },
  {
    number: 9,
    title: "Jama'ah, Jummah & Eid",
    externalSourcesAllowed: true,
    wave1R2Books: ['Bahar-e-Shariat Part 4'],
    verifiedUrls: [
      'https://www.dawateislami.net/bookslibrary/ur/namaz-kay-ahkam',
      'https://www.dawateislami.net/bookslibrary/ur/namaz-e-eid-ka-tariqa',
      'https://www.dawateislami.net/bookslibrary/en/method-of-eid-salah-hanafi',
    ],
    verifiedCodeRepos: [],
    officialVideoIds: ['7b6U04R9p9s', '0of_ndNlWUA', 'm9rizUh_VSg'],
  },
  {
    number: 10,
    title: 'Traveler, Sick & Qada Salah',
    externalSourcesAllowed: true,
    wave1R2Books: ['Bahar-e-Shariat Part 4'],
    verifiedUrls: [
      'https://www.dawateislami.net/bookslibrary/ur/qaza-namazon-ka-tariqa',
      'https://www.dawateislami.net/bookslibrary/en/method-of-missed-salah-hanafi',
      'https://www.dawateislami.net/bookslibrary/ur/ramzan-ke-fatawa/fidya-ke-masail',
    ],
    verifiedCodeRepos: [],
    officialVideoIds: ['FjFz1zdBPS4', '_VQ6A2P4HqY', 'ASA3Jlhqb1s', 'L0hRcr1XwJI', 'NKjGcIF6YKM'],
  },
  {
    number: 11,
    title: 'Witr, Sunnah & Nafl Prayers',
    externalSourcesAllowed: true,
    wave1R2Books: ['Bahar-e-Shariat Part 4'],
    verifiedUrls: ['https://www.dawateislami.net/bookslibrary/ur/namaz-kay-ahkam'],
    verifiedCodeRepos: [],
    officialVideoIds: [
      'zfOM9fnCz1k', 'oVZPhHpc2WA', 'hllLL3nrt08', '0shSB9s6IDg', 'nkJKO9b_KKM',
      'eROYtzdPv90', '6UYHH7aYNFU', 'KpQ-jn472oA', 'ceyYtiFgCWk', '6XNGsKUt5gs',
      'eirokp2ALm4', '2rmIQVZLwpY', 'c-ScanYvKQM', 'pvD6Cr3NNpY',
    ],
  },
  {
    number: 12,
    title: 'Janazah, Death & Burial',
    externalSourcesAllowed: true,
    wave1R2Books: ['Bahar-e-Shariat Part 4'],
    verifiedUrls: [
      'https://www.dawateislami.net/bookslibrary/ur/namaz-e-janaza-ka-tariqa',
      'https://www.dawateislami.net/bookslibrary/ur/tajheez-o-takfeen-ka-tariqa-card/kafan-dafan-ka-tarika',
      'https://www.dawateislami.net/bookslibrary/en/method-of-funeral-salah',
    ],
    verifiedCodeRepos: [],
    officialVideoIds: ['1f58lnYgqfQ', 'C644ARTLe84'],
  },
  {
    number: 13,
    title: 'Sawm & Fasting',
    externalSourcesAllowed: true,
    wave1R2Books: ['Bahar-e-Shariat Part 5', 'Qanoon-e-Shariat'],
    verifiedUrls: [
      'https://www.dawateislami.net/bookslibrary/ur/ramzan-ke-fatawa/fidya-ke-masail',
    ],
    verifiedCodeRepos: [],
    officialVideoIds: ['L0hRcr1XwJI', 'NKjGcIF6YKM'],
  },
  {
    number: 14,
    title: 'Zakah, Ushr & Sadaqah',
    externalSourcesAllowed: true,
    wave1R2Books: ['Bahar-e-Shariat Part 5', 'Qanoon-e-Shariat'],
    verifiedUrls: [
      'https://www.dawateislami.net/bookslibrary/ur/fatawa-e-ahlesunnat-ahkam-e-zakat',
      'https://www.dawateislami.net/bookslibrary/ur/faizan-e-zakat',
      'https://www.dawateislami.net/bookslibrary/en/blessings-of-zakah',
      'https://www.dawateislami.net/bookslibrary/ur/zakat',
      'https://www.dawateislami.net/bookslibrary/ur/sadqa-e-fitr-or-zakat-pamphlet',
      'https://www.dawateislami.net/bookslibrary/ur/fitray-kay-zarori-masail',
      'https://www.dawateislami.net/bookslibrary/en/important-rulings-of-fitrah',
      'https://events.dawateislami.net/zakat-calculator/',
    ],
    verifiedCodeRepos: [
      'https://github.com/Nissaar/zakaat--calculator',
      'https://github.com/naheed/zakah',
    ],
    officialVideoIds: [
      'TB2K884syhs', 'uzXZxoedB0g', 'v0uu9TnGETE', 'MtWlzdigAbI', '-l9-F1f29Nw',
      'fzYp-IxZU5E', 'nRA7tDypUhU', 'vP98syx6Oy0', 'OnG5yMvIdFE', 'O_LsUxPKiVE',
      '0oUA-VR1STA', 'czs1y98yZj8', '4g5gDaskp6Q', 'K6VBeYaQvhw',
      'QkhDgb30aEM', 'qCe3bT_Qz2Y', 'hEaIuzkhOKc', 'A1oul7afZwU',
    ],
  },
  {
    number: 15,
    title: 'Hajj & Umrah',
    externalSourcesAllowed: true,
    wave1R2Books: ['Bahar-e-Shariat Part 6'],
    verifiedUrls: [
      'https://www.dawateislami.net/bookslibrary/en/rafiq-ul-haramayn',
      'https://www.dawateislami.net/bookslibrary/ur/rafiq-ul-mutamirin',
      'https://www.dawateislami.net/bookslibrary/en/rafiq-ul-mutamirin',
    ],
    verifiedCodeRepos: [],
    officialVideoIds: ['2nvacJTHdmo', 'E_3vvYt-olE', 'BVOC6v5tmFs', 'QVmUsGEiAZA'],
  },
  {
    number: 16,
    title: 'Qurbani, Aqiqah & Zabiha',
    externalSourcesAllowed: true,
    wave1R2Books: ['Bahar-e-Shariat Part 15', 'Bahar-e-Shariat Part 16'],
    verifiedUrls: [
      'https://www.dawateislami.net/bookslibrary/ur/gosht-ke-wo-hissay-jin-ka-khana-mana-hai/page-3',
      'https://www.fatwaqa.com/en/fatawa/majlis-e-tehqiqat-e-shariah/discussions-on-the-permissibility-of-packaged-meat',
      'https://www.fatwaqa.com/en/fatawa/business/important-matter-for-chicken-sellers',
    ],
    verifiedCodeRepos: [],
    officialVideoIds: ['o-GRgXFqxGw'],
  },
  {
    number: 17,
    title: 'Nikah & Marriage',
    externalSourcesAllowed: false,
    wave1R2Books: ['Bahar-e-Shariat Part 7'],
    verifiedUrls: [],
    verifiedCodeRepos: [],
    officialVideoIds: [],
  },
  {
    number: 18,
    title: 'Talaq, Khula & Iddah',
    externalSourcesAllowed: false,
    wave1R2Books: ['Bahar-e-Shariat Part 8'],
    verifiedUrls: [],
    verifiedCodeRepos: [],
    officialVideoIds: [],
  },
  {
    number: 19,
    title: 'Family Rights & Maintenance',
    externalSourcesAllowed: false,
    wave1R2Books: ['Bahar-e-Shariat Part 8', 'Bahar-e-Shariat Part 9'],
    verifiedUrls: [],
    verifiedCodeRepos: [],
    officialVideoIds: [],
  },
  {
    number: 20,
    title: 'Trade & Business',
    externalSourcesAllowed: false,
    wave1R2Books: ['Bahar-e-Shariat Part 11'],
    verifiedUrls: [],
    verifiedCodeRepos: [],
    officialVideoIds: [],
  },
  {
    number: 21,
    title: 'Finance, Riba & Banking',
    externalSourcesAllowed: false,
    wave1R2Books: ['Bahar-e-Shariat Part 11'],
    verifiedUrls: [],
    verifiedCodeRepos: [],
    officialVideoIds: [],
  },
  {
    number: 22,
    title: 'Partnerships, Wages & Debts',
    externalSourcesAllowed: false,
    wave1R2Books: ['Bahar-e-Shariat Part 10', 'Bahar-e-Shariat Part 12', 'Bahar-e-Shariat Part 13', 'Bahar-e-Shariat Part 14'],
    verifiedUrls: [],
    verifiedCodeRepos: [],
    officialVideoIds: [],
  },
  {
    number: 23,
    title: 'Inheritance & Wills',
    externalSourcesAllowed: true,
    wave1R2Books: ['Bahar-e-Shariat Part 20'],
    verifiedUrls: [
      'https://www.dawateislami.net/bookslibrary/ur/usool-e-wirasat',
      'https://www.dawateislami.net/bookslibrary/ur/maal-e-virasat-main-khiyanat-na-kijiay',
      'https://www.dawateislami.net/bookslibrary/en/dont-be-deceitful-about-inheritance/page-1',
      'https://archive.org/details/rafeeq-e-siraji_202203',
    ],
    verifiedCodeRepos: ['https://github.com/yazinsai/islamic-inheritance-calc'],
    officialVideoIds: [
      'mOzSkVROqI0', 'hjn1lzWy-Go', 'T18jaNRQHkg', 'RhYUGRdztd4', 'liITzMTYS0w',
      'spUu08Tk9jk', '_LfkeJn3ffc', '9kCEGLRvNc8', '6oziZXE7ecY', 'b8lW2Zh4K_E',
    ],
  },
  {
    number: 24,
    title: 'Oaths, Vows & Kaffarah',
    externalSourcesAllowed: false,
    wave1R2Books: ['Bahar-e-Shariat Part 9'],
    verifiedUrls: [],
    verifiedCodeRepos: [],
    officialVideoIds: [],
  },
  {
    number: 25,
    title: 'Halal Food & Drink',
    externalSourcesAllowed: true,
    wave1R2Books: ['Bahar-e-Shariat Part 15', 'Bahar-e-Shariat Part 16'],
    verifiedUrls: [
      'https://www.fatwaqa.com/ur/fatawa/fiqh-ul-halal',
      'https://www.fatwaqa.com/ur/categories/fiqh-ul-halal/khane-peene-ki-ashya',
      'https://www.fatwaqa.com/ur/fatawa/halal-haram/carrageenan-food-products-istemal-karna',
      'https://www.fatwaqa.com/en/fatawa/ijarah/ruling-on-booking-orders-from-a-restaurant-selling-permissible-and-impermissible-food-items',
      'https://www.dawateislami.net/bookslibrary/ur/machli-kay-ajaibat/machli-zibah-kyun-nahi-ki-jati',
      'https://www.dawateislami.net/bookslibrary/en/wonders-of-fish/page-16',
      'https://www.dawateislami.net/bookslibrary/en/wonders-of-fish/page-47',
      'https://sanha.org.za/e-numbers/',
      'https://sanha.org.za/halaal-e-numbers/',
      'https://sanha.org.za/mashbooh-e-numbers/',
      'https://sanha.org.za/haraam-e-numbers/',
      'https://sanha.org.za/2009/12/17/e441-gelatin/',
      'https://halalstandards.org/insights/halal-certification-standards-pakistan',
      'https://wiki.openfoodfacts.org/API/Read/Product',
    ],
    verifiedCodeRepos: ['https://github.com/HenkDz/halal-ingredient-checker-api'],
    officialVideoIds: [
      '9A4JO-CUnbI', 'OxNWd0FNqqc', '7PVK6BfOJPo', 'rJy-gmAPJJ8',
      'erCEwJU_b7g', 'Rh25ISVI7aw', 'yiAz-6BRb6E', 'tWwe8aIyKag',
      '4DudrA2HH6A', 'z4nMBZtWl48',
    ],
  },
  {
    number: 26,
    title: 'Dress, Adornment & Hijab',
    externalSourcesAllowed: false,
    wave1R2Books: ['Bahar-e-Shariat Part 16'],
    verifiedUrls: [],
    verifiedCodeRepos: [],
    officialVideoIds: [],
  },
  {
    number: 27,
    title: 'Masjid Etiquette & Waqf',
    externalSourcesAllowed: false,
    wave1R2Books: ['Bahar-e-Shariat Part 3', 'Bahar-e-Shariat Part 10'],
    verifiedUrls: [],
    verifiedCodeRepos: [],
    officialVideoIds: [],
  },
  {
    number: 28,
    title: 'Aqeedah & Faith Boundaries',
    externalSourcesAllowed: false,
    wave1R2Books: ['Bahar-e-Shariat Part 1', 'Qanoon-e-Shariat'],
    verifiedUrls: [],
    verifiedCodeRepos: [],
    officialVideoIds: [],
  },
  {
    number: 29,
    title: 'Ethics, Speech & Modern Media',
    externalSourcesAllowed: false,
    wave1R2Books: ['Bahar-e-Shariat Part 16'],
    verifiedUrls: [],
    verifiedCodeRepos: [],
    officialVideoIds: [],
  },
  {
    number: 30,
    title: 'Medical & Contemporary Fiqh',
    externalSourcesAllowed: false,
    wave1R2Books: ['Bahar-e-Shariat Part 15', 'Bahar-e-Shariat Part 16'],
    verifiedUrls: [],
    verifiedCodeRepos: [],
    officialVideoIds: ['erCEwJU_b7g', 'Rh25ISVI7aw', 'yiAz-6BRb6E', 'tWwe8aIyKag', '9A4JO-CUnbI'],
  },
];

const ALL_VERIFIED_VIDEO_IDS = new Set<string>([
  ...VERIFIED_IBADAH_ALLOWLIST.flatMap((i) => i.officialVideoIds),
  ...VERIFIED_FIQH_CATEGORIES.flatMap((c) => c.officialVideoIds),
]);

const FIQH_BY_NUMBER = new Map<number, VerifiedFiqhCategoryDossier>(
  VERIFIED_FIQH_CATEGORIES.map((c) => [c.number, c])
);

export function getVerifiedFiqhCategoryDossier(
  categoryNumber: number
): VerifiedFiqhCategoryDossier | null {
  return FIQH_BY_NUMBER.get(categoryNumber) ?? null;
}

export function isAllowedOfficialVideoId(videoId: string | null | undefined): boolean {
  const id = String(videoId || '').trim();
  return id.length > 0 && ALL_VERIFIED_VIDEO_IDS.has(id);
}

export function isAllowedFiqhExternalUrl(
  categoryNumber: number,
  candidateUrl: string | null | undefined
): boolean {
  const clean = String(candidateUrl || '').trim();
  if (!clean || isDenylistedSunniSource(clean)) return false;
  const dossier = FIQH_BY_NUMBER.get(categoryNumber);
  if (!dossier || !dossier.externalSourcesAllowed) return false;
  return dossier.verifiedUrls.includes(clean) || dossier.verifiedCodeRepos.includes(clean);
}

export function getTotalIbadahItemCount(): number {
  return VERIFIED_IBADAH_ALLOWLIST.reduce((sum, item) => sum + item.itemCount, 0);
}
