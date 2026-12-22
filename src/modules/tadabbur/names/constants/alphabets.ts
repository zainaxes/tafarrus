/**
 * Taffarus Tadabbur — Feature #4: Canonical Multi-Script Alphabets (`alphabets.ts`)
 *
 * Exact ordered arrays for:
 *  - `EN_ALPHABET`: 26 English letters (`A` – `Z`, LTR)
 *  - `AR_ALPHABET`: 28 pure Arabic letters (`ا` – `ي`, RTL — zero Urdu-only letters)
 *  - `UR_ALPHABET`: 36 canonical Urdu letters (`آ` – `ی`, RTL)
 */

export type AlphabetScript = 'en' | 'ur';
export type ExtendedAlphabetScript = 'en' | 'ar' | 'ur';

export const EN_ALPHABET = [
  'A',
  'B',
  'C',
  'D',
  'E',
  'F',
  'G',
  'H',
  'I',
  'J',
  'K',
  'L',
  'M',
  'N',
  'O',
  'P',
  'Q',
  'R',
  'S',
  'T',
  'U',
  'V',
  'W',
  'X',
  'Y',
  'Z',
] as const;

export type EnAlphabetLetter = (typeof EN_ALPHABET)[number];

/** Pure 28-letter Arabic Abjadi/Hijai order — excludes Urdu-specific آ، پ، ٹ، چ، ڈ، ڑ، ژ، گ، ک، ہ، ی */
export const AR_ALPHABET = [
  'ا',
  'ب',
  'ت',
  'ث',
  'ج',
  'ح',
  'خ',
  'د',
  'ذ',
  'ر',
  'ز',
  'س',
  'ش',
  'ص',
  'ض',
  'ط',
  'ظ',
  'ع',
  'غ',
  'ف',
  'ق',
  'ك',
  'ل',
  'م',
  'ن',
  'ه',
  'و',
  'ي',
] as const;

export type ArAlphabetLetter = (typeof AR_ALPHABET)[number];

export const UR_ALPHABET = [
  'آ',
  'ا',
  'ب',
  'پ',
  'ت',
  'ٹ',
  'ث',
  'ج',
  'چ',
  'ح',
  'خ',
  'د',
  'ڈ',
  'ذ',
  'ر',
  'ڑ',
  'ز',
  'ژ',
  'س',
  'ش',
  'ص',
  'ض',
  'ط',
  'ظ',
  'ع',
  'غ',
  'ف',
  'ق',
  'ک',
  'گ',
  'ل',
  'م',
  'ن',
  'و',
  'ہ',
  'ی',
] as const;

export type UrAlphabetLetter = (typeof UR_ALPHABET)[number];

export function getAlphabetForScript(script: ExtendedAlphabetScript): readonly string[] {
  if (script === 'ar') return AR_ALPHABET;
  if (script === 'ur') return UR_ALPHABET;
  return EN_ALPHABET;
}

export function getDefaultLetterForScript(script: ExtendedAlphabetScript): string {
  if (script === 'ar') return AR_ALPHABET[0]; /* ا */
  if (script === 'ur') return UR_ALPHABET[1]; /* ا */
  return EN_ALPHABET[0]; /* A */
}
