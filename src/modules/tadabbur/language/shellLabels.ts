import type { TadabburLanguageCode } from './tadabburLanguageRegistry';

const labels = {
  ar: {
    Home: 'الرئيسية', Explore: 'استكشف', Clips: 'مقاطع', Library: 'المكتبة', 'Social Corner': 'المجتمع',
    Collection: 'مجموعتي', Liked: 'الإعجابات', Playlists: 'قوائم التشغيل', Install: 'تثبيت',
    'Mixes & radio': 'مختارات وإذاعات', Albums: 'الألبومات', Tracks: 'التسجيلات', Books: 'الكتب',
    Profiles: 'الملفات الشخصية', 'Save for later': 'حفظ لوقت لاحق', Identify: 'تعرّف',
    Search: 'ابحث في التسجيلات والكتب والمراجع', Back: 'رجوع', Forward: 'تقدم',
    'Voice search': 'البحث الصوتي', 'Browse categories': 'تصفح الأقسام',
  },
  ur: {
    Home: 'ہوم', Explore: 'دریافت کریں', Clips: 'کلپس', Library: 'لائبریری', 'Social Corner': 'کمیونٹی',
    Collection: 'میرا مجموعہ', Liked: 'پسندیدہ', Playlists: 'پلے لسٹس', Install: 'انسٹال کریں',
    'Mixes & radio': 'انتخاب اور ریڈیو', Albums: 'البمز', Tracks: 'ریکارڈنگز', Books: 'کتابیں',
    Profiles: 'پروفائلز', 'Save for later': 'بعد کے لیے محفوظ کریں', Identify: 'پہچانیں',
    Search: 'ریکارڈنگز، کتابیں اور حوالے تلاش کریں', Back: 'واپس', Forward: 'آگے',
    'Voice search': 'آواز سے تلاش کریں', 'Browse categories': 'زمرے دیکھیں',
  },
};

export function shellLabel(language: TadabburLanguageCode, label: string): string {
  const strings: Record<string, string> | undefined = language === 'ar' || language === 'ur'
    ? labels[language] : undefined;
  if (label === 'Search') return strings?.Search || 'Search audio, books and references';
  return strings?.[label] || label;
}
