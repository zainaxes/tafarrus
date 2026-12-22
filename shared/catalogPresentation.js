// Display-only rules shared by the app and the server-rendered catalog.
// Keep original attribution, record IDs and inbound links intact.
export function isDirectoryProfile(name, slug) {
  const key = value => String(value || '').toLowerCase().trim()
    .replace(/[-_.\s]+/g, ' ').replace(/ \d+$/, '').trim();
  const labels = [key(name), key(slug)];
  if (!labels.some(Boolean)) return false;
  return !labels.some(label =>
    /^(?:unknown(?: artist)?|various artists|test user|(?:sir )?arthur conan doyle)$/.test(label)
  );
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

export function displayRecordingTitle(value) {
  return String(value || '')
    .replace(/(?:^|\s)(?:ll|\|{2,})(?=\s|$)/g, ' · ')
    .replace(/\s+/g, ' ').replace(/^(?:\s*·\s*)+|(?:\s*·\s*)+$/g, '').trim();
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
