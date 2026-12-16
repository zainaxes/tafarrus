/**
 * Shared types, catalog constants, and verified badge helper extracted from CreatorStudioScreen.tsx.
 */

import React from 'react';
import { DecorativeIonicons as Ionicons } from '../../../components/DecorativeIonicons';
import { ENCORE } from '../../../constants/encoreTheme';

export type StudioSection =
  | 'dashboard'
  | 'content'
  | 'analytics'
  | 'audience'
  | 'community'
  | 'upload'
  | 'profile';

export const AUDIO_CATEGORIES = [
  { slug: 'quran', label: 'Quran Tilawat' },
  { slug: 'naats', label: 'Naat Sharif' },
  { slug: 'bayans', label: 'Bayans & Lectures' },
  { slug: 'azkar', label: 'Dua & Azkar' },
  { slug: 'nasheeds', label: 'Nasheeds & Qasidah' },
  { slug: 'tafsir-dars', label: 'Tafsir & Dars' },
];

export const LANGUAGES = ['Arabic', 'Urdu', 'English', 'Punjabi', 'Farsi', 'Turkish'];

export const BOOK_SUBJECTS = [
  'Fiqh & Fatawa',
  'Tafsir & Quranic Sciences',
  'Hadith & Sharh',
  'Aqeedah & Kalam',
  'Seerah & Manaqib',
  'Classical Tasawwuf',
  'Naat Diwan & Poetry',
  'Islamic History',
];

export const SURAH_NAMES: string[] = [
  'Al-Fatihah', 'Al-Baqarah', 'Ali Imran', 'An-Nisa', 'Al-Maidah', 'Al-Anam', 'Al-Araf', 'Al-Anfal',
  'At-Tawbah', 'Yunus', 'Hud', 'Yusuf', 'Ar-Rad', 'Ibrahim', 'Al-Hijr', 'An-Nahl', 'Al-Isra', 'Al-Kahf',
  'Maryam', 'Ta-Ha', 'Al-Anbiya', 'Al-Hajj', 'Al-Muminun', 'An-Nur', 'Al-Furqan', 'Ash-Shuara', 'An-Naml',
  'Al-Qasas', 'Al-Ankabut', 'Ar-Rum', 'Luqman', 'As-Sajdah', 'Al-Ahzab', 'Saba', 'Fatir', 'Ya-Sin',
  'As-Saffat', 'Sad', 'Az-Zumar', 'Ghafir', 'Fussilat', 'Ash-Shura', 'Az-Zukhruf', 'Ad-Dukhan', 'Al-Jathiyah',
  'Al-Ahqaf', 'Muhammad', 'Al-Fath', 'Al-Hujurat', 'Qaf', 'Adh-Dhariyat', 'At-Tur', 'An-Najm', 'Al-Qamar',
  'Ar-Rahman', 'Al-Waqiah', 'Al-Hadid', 'Al-Mujadila', 'Al-Hashr', 'Al-Mumtahanah', 'As-Saff', 'Al-Jumuah',
  'Al-Munafiqun', 'At-Taghabun', 'At-Talaq', 'At-Tahrim', 'Al-Mulk', 'Al-Qalam', 'Al-Haqqah', 'Al-Maarij',
  'Nuh', 'Al-Jinn', 'Al-Muzzammil', 'Al-Muddaththir', 'Al-Qiyamah', 'Al-Insan', 'Al-Mursalat', 'An-Naba',
  'An-Naziat', 'Abasa', 'At-Takwir', 'Al-Infitar', 'Al-Mutaffifin', 'Al-Inshiqaq', 'Al-Buruj', 'At-Tariq',
  'Al-Ala', 'Al-Ghashiyah', 'Al-Fajr', 'Al-Balad', 'Ash-Shams', 'Al-Layl', 'Ad-Duha', 'Ash-Sharh',
  'At-Tin', 'Al-Alaq', 'Al-Qadr', 'Al-Bayyinah', 'Az-Zalzalah', 'Al-Adiyat', 'Al-Qariah', 'At-Takathur',
  'Al-Asr', 'Al-Humazah', 'Al-Fil', 'Quraysh', 'Al-Maun', 'Al-Kawthar', 'Al-Kafirun', 'An-Nasr',
  'Al-Masad', 'Al-Ikhlas', 'Al-Falaq', 'An-Nas',
];

export const VerifiedTick: React.FC<{ size?: number }> = ({ size = 16 }) => (
  <Ionicons name="checkmark-circle" size={size} color={ENCORE.accentVerified} />
);
