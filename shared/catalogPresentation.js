// Display-only rules shared by the app and the server-rendered catalog.
// Keep original attribution, record IDs and inbound links intact.

const EXCLUDED_DIRECTORY_LABELS_RE =
  /^(?:unknown(?: artist)?|various artists|test user|(?:sir )?arthur conan doyle|taffarus|tafarrus|lawaih|zainaxes|taffarus official|lawaih official|lawaih 24 ?7 live radio|taffarus 24 ?7 live radio|24 ?7 live radio|live radio|vocals only islamic nasheeds|vocals only nasheed archive|al ameen library|masnoon azkar (?:&|and) durood(?: sharif)?|ahl us sunnah scholars|lawaih scholars (?:&|and) reciters|admin|administrator|system|official|archive)$/;

export function isDirectoryProfile(name, slug) {
  const key = value => String(value || '').toLowerCase().trim()
    .replace(/[-_.\s/]+/g, ' ').replace(/ \d+$/, '').trim();
  const labels = [key(name), key(slug)];
  if (!labels.some(Boolean)) return false;
  return !labels.some(label => EXCLUDED_DIRECTORY_LABELS_RE.test(label));
}

const ARCHIVE_SOURCE_LABEL_RE =
  /\b(?:marfat(?:\s+digital)?\s+library|internet\s+archive|archive\.org|waqfeya(?:\s+library)?|digital\s+library|online\s+library|research\s+library|pdf\s+library|maktabatul\s+madina|raza\s+academy\s+publications|sunni\s+library|islamic\s+library|al[\s-]+ameen\s+library|taffarus|lawaih|zainaxes|unknown(?:\s+author)?)\b/i;

export function isArchiveSourceLabel(label) {
  const clean = String(label || '').replace(/\s+/g, ' ').trim();
  if (!clean) return false;
  return ARCHIVE_SOURCE_LABEL_RE.test(clean);
}

export function displayBookTitle(value) {
  let title = String(value || '').trim().replace(/\.(pdf|epub|djvu|txt)$/i, '');
  // Strip raw Archive.org SEO parenthetical clutter (including truncated uploads)
  title = title
    .replace(/\(\s*Aala\s+Hazrat\s+Islamic\s+Books[\s\S]*$/i, '')
    .replace(/\(\s*Khadim\s+Ehle?\s+Sunnah[\s\S]*$/i, '')
    .replace(/\(\s*Sunni\s+Suni\s+Barelv[\s\S]*$/i, '')
    .replace(/\(\s*Islamic\s+Urdu\s+Books?[\s\S]*$/i, '')
    .replace(/\(\s*www\.[\w.-]+[\s\S]*$/i, '')
    .trim();
  const fileLike = /^[a-z0-9]+(?:[-_]+[a-z0-9]+){2,}$/i.test(title);
  const words = fileLike
    ? title.split(/[-_]+/).map(word => word[0].toUpperCase() + word.slice(1)).join(' ')
    : title.replace(/_+/g, ' ');
  return words.replace(/\bold[- ](\d+)vol\b/i, '($1 volumes, earlier edition)')
    .replace(/\s*\(\s*$/g, '')
    .replace(/\s+/g, ' ').trim();
}

export function extractBookVolumeLabel(rawTitle) {
  const clean = displayBookTitle(rawTitle);
  if (!clean) return null;
  const jildPart = clean.match(/\b(?:jild|vol(?:ume)?)\.?\s*(\d{1,3})\s*(?:[,/\-\s]+)?(?:part|pt)\.?\s*(\d{1,3})\b/i);
  if (jildPart) return `Vol. ${jildPart[1]}, Pt. ${jildPart[2]}`;
  const singleVol = clean.match(/\b(?:jild|vol(?:ume)?)\.?\s*(\d{1,3})\b/i);
  if (singleVol) return `Vol. ${singleVol[1]}`;
  const multiVol = clean.match(/\((\d{1,3})\s+volumes?,?\s*earlier edition\)/i);
  if (multiVol) return `${multiVol[1]} vols (earlier edition)`;
  const urduMulti = clean.match(/(\d{1,3})\s*جلدیں/);
  if (urduMulti) return `${urduMulti[1]} vols`;
  return null;
}

export function extractBookVolumeSortKey(rawTitle) {
  const clean = displayBookTitle(rawTitle);
  const jildPart = clean.match(/\b(?:jild|vol(?:ume)?)\.?\s*(\d{1,3})\s*(?:[,/\-\s]+)?(?:part|pt)\.?\s*(\d{1,3})\b/i);
  if (jildPart) return Number(jildPart[1]) * 1000 + Number(jildPart[2]);
  const singleVol = clean.match(/\b(?:jild|vol(?:ume)?)\.?\s*(\d{1,3})\b/i);
  if (singleVol) return Number(singleVol[1]) * 1000;
  return Number.MAX_SAFE_INTEGER;
}

export function canonicalBookSeriesKey(rawTitle) {
  const clean = displayBookTitle(rawTitle)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  if (!clean) return '';
  return clean
    .replace(/\b(?:ridawiyyah|ridawiyya|razawiyyah|razawiyya|razawiya|radawiyyah|radawiyya|razvia|rizvia)\b/g, 'razawiyya')
    .replace(/\b(?:tafseer|tafsir)\b/g, 'tafsir')
    .replace(/\b(?:bahaar)\b/g, 'bahar')
    .replace(/\b(?:seerat)\b/g, 'seerah')
    .replace(/\(\s*\d{1,3}\s+volumes?[^)]*\)/gi, ' ')
    .replace(/\bold[- ]?\d{1,3}\s*vols?\b/gi, ' ')
    .replace(/\b(?:jild|vol(?:ume)?|part|pt|tome|kitab|book|ed(?:ition)?)\.?\s*\d{1,3}\b/gi, ' ')
    .replace(/مکمل\s*\d{1,3}\s*جلدیں|\d{1,3}\s*جلدیں/g, ' ')
    .replace(/\b(?:urdu\s*\/\s*arabic|arabic\s*\/\s*urdu|complete|full|pdf|scan|scanned|text|ebook|copy|revised)\b/gi, ' ')
    .replace(/[-–—:|,._/()[\]]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripVolumeSuffixForSeries(title) {
  return displayBookTitle(title)
    .replace(/\s*[-–—:,]?\s*\(\s*\d{1,3}\s+volumes?[^)]*\)\s*/gi, ' ')
    .replace(/\s*[-–—:,]?\s*\b(?:jild|vol(?:ume)?)\.?\s*\d{1,3}(?:\s*[,/\-\s]*(?:part|pt)\.?\s*\d{1,3})?\b/gi, ' ')
    .replace(/\s*[-–—:,]?\s*\b(?:part|pt)\.?\s*\d{1,3}\b/gi, ' ')
    .replace(/^[\s\-–—:,]+|[\s\-–—:,]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Groups multi-volume or duplicate editions of the same classic work into one
 * canonical entry while keeping every volume/edition inside `.volumes`.
 * Zero records are dropped.
 */
export function groupBooksBySeries(books) {
  if (!Array.isArray(books) || books.length === 0) return [];
  const groups = new Map();
  const orderedKeys = [];

  for (const book of books) {
    if (!book) continue;
    const baseKey = canonicalBookSeriesKey(book.title);
    const langKey = String(book.language || '').trim().toLowerCase();
    const key = baseKey.length >= 3 ? `${baseKey}::${langKey}` : `id::${book.id || orderedKeys.length}`;
    if (!groups.has(key)) {
      groups.set(key, []);
      orderedKeys.push(key);
    }
    groups.get(key).push(book);
  }

  return orderedKeys.map((key) => {
    const rawVolumes = groups.get(key);
    const volumes = [...rawVolumes].sort((a, b) => {
      const ka = extractBookVolumeSortKey(a.title);
      const kb = extractBookVolumeSortKey(b.title);
      if (ka !== kb) return ka - kb;
      return displayBookTitle(a.title).localeCompare(displayBookTitle(b.title));
    });

    const getAuthor = (b) => {
      const candidate = b?.author_name || b?.author?.name || '';
      return String(candidate || '').replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim();
    };

    // Pick best representative: prefer non-archive author, clean cover, readable title
    const scored = [...volumes].sort((a, b) => {
      const aCleanAuth = getAuthor(a) && !isArchiveSourceLabel(getAuthor(a)) ? 1 : 0;
      const bCleanAuth = getAuthor(b) && !isArchiveSourceLabel(getAuthor(b)) ? 1 : 0;
      if (aCleanAuth !== bCleanAuth) return bCleanAuth - aCleanAuth;
      const aCover = a?.cover_url ? 1 : 0;
      const bCover = b?.cover_url ? 1 : 0;
      if (aCover !== bCover) return bCover - aCover;
      const aEarlier = /earlier edition|old[- ]?\d+vol/i.test(String(a?.title || '')) ? 1 : 0;
      const bEarlier = /earlier edition|old[- ]?\d+vol/i.test(String(b?.title || '')) ? 1 : 0;
      if (aEarlier !== bEarlier) return aEarlier - bEarlier;
      return 0;
    });

    const primary = scored[0];
    const cleanAuthorEntry = volumes.map(getAuthor).find((a) => a && !isArchiveSourceLabel(a)) || '';
    const baseTitle = displayBookTitle(primary.title);
    const seriesTitle =
      volumes.length > 1
        ? stripVolumeSuffixForSeries(primary.title) || baseTitle
        : baseTitle;

    return {
      ...primary,
      seriesTitle,
      displayAuthor: cleanAuthorEntry,
      editionCount: volumes.length,
      volumes,
    };
  });
}

export function displayRecordingTitle(value) {
  return String(value || '')
    .replace(/(?:^|\s)(?:ll|\|{2,})(?=\s|$)/g, ' · ')
    .replace(/\s+/g, ' ').replace(/^(?:\s*·\s*)+|(?:\s*·\s*)+$/g, '').trim();
}

const RAW_ARCHIVE_FILENAME_RE =
  /^\s*(?:(?:\d{1,3}[\s._-]+)?track[\s._-]*\d+|[a-z]+\s+\d{1,3}\s+track\s+\d+|\d{1,3}[\s._-]+[a-z]{1,4}|(?:audio|recording|track|file|clip|mp3|untitled)[\s._-]*\d*)\s*$/i;

export function isRawArchiveFilenameTitle(value) {
  const s = String(value || '').trim();
  if (!s) return true;
  return RAW_ARCHIVE_FILENAME_RE.test(s);
}

const HONORIFIC_ONLY_RE =
  /^(?:(?:dr\.?|prof\.?|hafiz|allama|maulana|molana|mufti|qari|qaari|peer|pir|haji|al-?haj|syed|sayyid|sayed|imam|shaykh|sheikh|shaikh|ustad|ustadh|sahab|sahb|official|bayan|naat|kalam)\s*)+$/i;

const GENERIC_SEGMENTS_RE =
  /^(?:complete\s+bayan|full\s+bayan|new\s+bayan|special\s+bayan|short\s+bayan|latest\s+bayan|islamic\s+bayan|emotional\s+bayan|heart\s+touching(?:\s+bayan|\s+naat|\s+kalam)?|rula\s+dene\s+wala(?:\s+bayan|\s+kalam)?|most\s+emotional(?:\s+bayan)?|important\s+bayan|bayan|bayans|naat|naats|naat\s+sharif|famous\s+naat\s+sharif|kalam|emotional\s+kalam|hamd|manqabat|tilawat|quran|audio|video|official(?:\s+audio|\s+video|\s+channel)?|full\s+hd|4k\s+hd|hd|special|new|latest|part\s*\d+|ep(?:isode)?\s*\d+|vol(?:ume)?\s*\d+|baba\s*g|shan\s+e\s+sahaba|cm\s+islamic\s+world|mujahideen\s+islam(?:\s*\d+)?|\d{1,2}[\s/\-.]\d{1,2}[\s/\-.]\d{2,4}|\d{4})$/i;

const FILLER_PHRASE_RE =
  /\b(?:complete\s+bayan|full\s+bayan|new\s+bayan|latest\s+bayan|special\s+bayan|short\s+bayan|important\s+bayan|most\s+emotional\s+bayan|emotional\s+heart\s+touching\s+bayan|emotional\s+bayan|emotional\s+kalam|emotional\s+clip|heart\s+touching(?:\s+bayan|\s+naat|\s+kalam|\s+father'?s\s+day\s+special)?|rula\s+dene\s+wala(?:\s+bayan|\s+kalam)?|very\s+emotional|emotional|must\s+listen|must\s+watch|islamic\s+bayan|famous\s+naat\s+sharif|naat\s+sharif|whatsapp\s+status|islamic\s+status|status\s+video|official(?:\s+video|\s+audio|\s+hd|\s+release|\s+channel)?|full\s+hd|4k\s+hd|hd\s+audio|audio\s+only|new\s+naat\s+20\d\d|new\s+kalam\s+20\d\d|new\s+20\d\d|cm\s+islamic\s+world|mujahideen\s+islam(?:\s*\d+)?|by\s+ravi|sahab|sahb|20[12]\d)\b/gi;

const BY_CREDIT_RE =
  /\s*\b(?:by|of)\s+(?:dr\.?|maulana|molana|allama|mufti|hafiz|qari|peer|pir|haji|syed|imam|shaykh|sheikh)?[\s.]*[a-z0-9._\-\s]{0,44}$/i;

const SPEAKER_TAIL_RE =
  /\s*\b(?:(?:dr\.?|allama|maulana|molana|mufti|hafiz|qari|peer|pir|haji|syed|imam|shaykh|sheikh)\s+){1,4}[a-z][a-z.'-]+(?:\s+[a-z][a-z.'-]+){1,4}(?:\s+(?:bayan|official|sahab|sahb|emotional))?\s*$/i;

const DATE_STAMP_RE = /\b\d{1,2}[\s/\-.]\d{1,2}[\s/\-.]\d{2,4}\b/g;

const PART_EXTRACT_RE = /\b(?:part|ep(?:isode)?)\s*[#:\-.]?\s*(\d{1,4})\b/i;

const RTL_CHAR_RE = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/;

const ACRONYMS = new Set(['SAW', 'PBUH', 'RA', 'RZ', 'AS', 'SWT', 'HD', 'TV', 'UK', 'US', 'II', 'III', 'IV']);
const SMALL_WORDS = new Set(['e', 'o', 'ka', 'ki', 'ke', 'ko', 'se', 'par', 'mein', 'me', 'aur', 'of', 'in', 'on', 'to', 'for', 'and', 'the', 'at', 'by']);

function escapeRegExp(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const HONORIFIC_PREFIX_RE =
  /^(?:(?:hazrat|allama|maulana|molana|mufti|hafiz|qari|qaari|syed|sayyid|sayed|peer|pir|dr\.?|prof\.?|imam|haji|al-?haj|shaykh|sheikh|shaikh|ustad|ustadh|sana\s*khwan|abul?\s*bayan)\s+)+/i;

function cleanEdges(text) {
  return String(text || '')
    .replace(/(\.{2,}|…+)\s*$/g, '')
    .replace(/\s+([?!.,;:])/g, '$1')
    .replace(/\(\s+/g, '(')
    .replace(/\s+\)/g, ')')
    .replace(/^[.\s\-–—·•|:,._/\\]+|[.\s\-–—·•|:,._/\\]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeLatinCase(text) {
  if (!text || RTL_CHAR_RE.test(text)) return text;
  const letters = text.replace(/[^A-Za-z]/g, '');
  if (letters.length < 4) return text;
  const isAllLower = letters === letters.toLowerCase();
  const isAllUpper = letters === letters.toUpperCase();
  if (!isAllLower && !isAllUpper) return text;
  return text.split(/\s+/).map((word, idx) => {
    const bare = word.replace(/[^A-Za-z]/g, '').toUpperCase();
    if (ACRONYMS.has(bare)) return bare === 'SAW' ? 'S.A.W.' : word.toUpperCase();
    const low = word.toLowerCase();
    if (idx > 0 && SMALL_WORDS.has(low)) return low;
    return low.charAt(0).toUpperCase() + low.slice(1);
  }).join(' ');
}

function stripSpeakerOverlap(text, reciterName) {
  let out = String(text || '');
  if (!reciterName) return out;
  const cleanReciter = cleanEdges(reciterName);
  if (cleanReciter.length < 3) return out;

  out = out.replace(new RegExp(`(?:\\b(?:by|of)\\s+)?${escapeRegExp(cleanReciter)}(?:\\s+(?:bayan|official|sahab|sahb))?`, 'gi'), ' ');
  const coreReciter = cleanReciter.replace(HONORIFIC_PREFIX_RE, '').trim();
  if (coreReciter.length >= 5) {
    out = out.replace(new RegExp(`(?:\\b(?:by|of)\\s+)?${escapeRegExp(coreReciter)}(?:\\s+(?:bayan|official|sahab|sahb))?`, 'gi'), ' ');
  }
  const tokens = coreReciter
    .replace(/\./g, '')
    .split(/\s+/)
    .filter((t) => t.length >= 3 && !/^(?:muhammad|mohammad|ali|ahmad|ahmed|hussain|raza|khan|qadri)$/i.test(t));
  if (tokens.length >= 2) {
    // Run swapped-order + optional middle honorific/Raza match BEFORE strict order
    const anyOrder = tokens.map(escapeRegExp).join('|');
    out = out.replace(
      new RegExp(`(?:\\b(?:by|of)\\s+)?\\b(?:(?:allama|maulana|molana|mufti|hafiz|qari|peer|pir|dr\\.?|haji|syed|raza|muhammad|mohammad)\\s+)*(?:${anyOrder})(?:[\\s.]+(?:${anyOrder}|raza|muhammad|mohammad)){1,3}(?:\\s+(?:bayan|official|sahab|sahb))?\\b`, 'gi'),
      ' '
    );
    const loose = tokens.map(escapeRegExp).join('[\\s.]+');
    out = out.replace(new RegExp(`(?:\\b(?:by|of)\\s+)?${loose}(?:\\s+(?:bayan|official|sahab|sahb))?`, 'gi'), ' ');
  }
  return cleanEdges(out);
}

/**
 * Shared deterministic normalizer for YouTube/archive-scraped recording titles.
 * Preserves authentic Arabic/Urdu scripts, Surah names, and extracts `Part N`.
 */
export function cleanRecordingDisplay(rawTitle, reciterName) {
  const raw = String(rawTitle || '').trim();
  if (!raw) return { title: 'Untitled', part: null };

  const partMatch = raw.match(PART_EXTRACT_RE);
  const part = partMatch ? `Part ${Number(partMatch[1])}` : null;

  const base = displayRecordingTitle(raw)
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/#\S+/g, ' ')
    .replace(/\[[^\]]{1,48}\]/g, ' ')
    .replace(/\((?:official|full|hd|4k|new|latest|audio|video|status|bayan|naat|part\s*\d+|20\d\d)[^)]{0,32}\)/gi, ' ')
    .replace(/(\.{2,}|…+)\s*$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!base) return { title: 'Untitled', part };

  const rawSegments = base
    .split(/\s*(?:[·•│¦]|\|\||\|+|\s+ll\s+|—|–|\s+-\s+)\s*/i)
    .map((s) => cleanEdges(s))
    .filter(Boolean);

  const tidyCandidate = (seg) => {
    let candidate = seg.replace(PART_EXTRACT_RE, ' ');
    candidate = stripSpeakerOverlap(candidate, reciterName);
    candidate = candidate.replace(BY_CREDIT_RE, ' ');
    candidate = candidate.replace(DATE_STAMP_RE, ' ');
    candidate = candidate.replace(/\b(?:dua|bayan)\s*$/i, (m) => candidate.trim().length > 14 ? '' : m);
    candidate = cleanEdges(candidate);
    if (!candidate || GENERIC_SEGMENTS_RE.test(candidate) || HONORIFIC_ONLY_RE.test(candidate)) {
      return { text: '', stripped: '' };
    }
    const withoutFillers = cleanEdges(candidate.replace(FILLER_PHRASE_RE, ' '));
    const withoutTailSpeaker = cleanEdges(withoutFillers.replace(SPEAKER_TAIL_RE, ' '));
    const chosen = withoutTailSpeaker.length >= 6 && !HONORIFIC_ONLY_RE.test(withoutTailSpeaker)
      ? withoutTailSpeaker
      : withoutFillers.length >= 6 && !HONORIFIC_ONLY_RE.test(withoutFillers)
      ? withoutFillers
      : candidate;
    const cleanedChosen = cleanEdges(chosen);
    if (HONORIFIC_ONLY_RE.test(cleanedChosen)) return { text: '', stripped: '' };
    return { text: cleanedChosen, stripped: withoutFillers };
  };

  if (rawSegments.length > 1) {
    let best = '';
    let bestScore = -1000;

    for (let i = 0; i < rawSegments.length; i += 1) {
      const seg = rawSegments[i];
      if (!seg || GENERIC_SEGMENTS_RE.test(seg)) continue;
      if (PART_EXTRACT_RE.test(seg) && cleanEdges(seg.replace(PART_EXTRACT_RE, '')).length < 3) continue;
      const { text, stripped } = tidyCandidate(seg);
      if (!text || text.length < 3) continue;
      if (stripped.length < 3 && !RTL_CHAR_RE.test(seg)) continue;

      let score = 100 - i * 3;
      const hadReciter = seg.length - stripSpeakerOverlap(seg, reciterName).length > 3;
      if (hadReciter) score -= 28;
      if (RTL_CHAR_RE.test(text)) score += 12;
      if (text.length >= 8 && text.length <= 56) score += 30;
      else if (text.length > 56) score -= Math.min(20, text.length - 56);
      if (/\b(?:20[12]\d|rabi\s*ul\s*awwal|ramzan|ramadan|muharram)\b/i.test(seg) && text.length < 18) {
        score -= 18;
      }
      if (/^(?:bayan|dua|kalam|naat)$/i.test(text)) score -= 40;

      if (score > bestScore) {
        bestScore = score;
        best = text;
      }
    }

    if (best) {
      return { title: normalizeLatinCase(best), part };
    }
  }

  const singleCandidate = tidyCandidate(base).text;
  const fallbackRaw = cleanEdges(stripSpeakerOverlap(base, reciterName).replace(PART_EXTRACT_RE, ' '));
  const single =
    singleCandidate ||
    (fallbackRaw && !HONORIFIC_ONLY_RE.test(fallbackRaw) ? fallbackRaw : '') ||
    cleanEdges(rawSegments[0] || base);
  return { title: normalizeLatinCase(single), part };
}

export function cleanRecordingTitle(rawTitle, reciterName) {
  return cleanRecordingDisplay(rawTitle, reciterName).title;
}

// Keep the initial HTML and the client-side page title in sync.
export const categoryCopy = {
  quran: {
    title: 'Quran recitations · Taffarus',
    description: 'Listen to Quran recitation and follow along in the Mushaf with the Kanz-ul-Iman translation.',
    h1: 'Quran recitations',
    intro: 'Choose a reciter below or open Tadabbur to read a surah.',
  },
  bayans: {
    title: 'Bayans and lectures · Taffarus',
    description: 'Listen to talks on Tafsir, Seerah, Aqeedah and Fiqh.',
    h1: 'Bayans and lectures',
    intro: 'Open a talk to listen, or follow the speaker’s name to find more lessons in the series.',
  },
  naats: {
    title: 'Naat Sharif and Hamd · Taffarus',
    description: 'Listen to Naat Sharif, Hamd and Manqabat by reciter.',
    h1: 'Naat Sharif and Hamd',
    intro: 'Where the words are available, you can follow the kalam as you listen.',
  },
  nasheeds: {
    title: 'Nasheeds and Qasidah · Taffarus',
    description: 'Listen to nasheeds and devotional poetry in Arabic, Urdu and English.',
    h1: 'Nasheeds and Qasidah',
    intro: 'Select a recording to hear it or open the reciter’s profile to find other performances.',
  },
  radios: {
    title: 'Haramain live radio · Taffarus',
    description: 'Listen to broadcasts from Masjid al-Haram in Makkah and Masjid an-Nabawi in Madinah.',
    h1: 'Haramain live radio',
    intro: 'Choose a station to join the current broadcast from Makkah or Madinah.',
  },
  azkar: {
    title: 'Dua, Durood and Azkar · Taffarus',
    description: 'Listen to morning and evening Azkar, daily duas and Durood Sharif.',
    h1: 'Dua, Durood and Azkar',
    intro: 'Choose a recording below. You can also use the digital Tasbih to keep count.',
  },
  books: {
    title: 'Books · Taffarus',
    description: 'Browse Urdu, Arabic and English books on Tafsir, Hadith, Fiqh and Seerah.',
    h1: 'Books',
    intro: 'Search by title or author. For works in several volumes, check the volume and part before opening the PDF. The reader keeps your place so you can return to the same page.',
  },
  scholars: {
    title: 'Scholars, reciters and authors · Taffarus',
    description: 'Find a speaker, Qari, Naat Khawan or author by name.',
    h1: 'Scholars, reciters and authors',
    intro: 'Open a profile to see its recordings and books. If two people share a name, check the listed works before following a profile.',
  },
  hadith: {
    title: 'Hadith collections · Taffarus',
    description: 'Read Sahih al-Bukhari, Sahih Muslim, Abu Dawud, Tirmidhi, Nasa’i and Ibn Majah.',
    h1: 'Hadith collections',
    intro: 'Choose a collection, then a chapter. Translations and commentary vary by edition.',
  },
};
