import { useEffect, useState } from 'react';
import { globalQuranLoader } from '../../quran/globalLoader';
import type { EditionPage } from './readerAlignment';

type Manifest = Awaited<ReturnType<typeof globalQuranLoader.getManifest>>;

export function useReaderEditions(surah: number, translation: string, tafsir: string) {
  const [manifest, setManifest] = useState<Manifest>();
  const [translations, setTranslations] = useState<EditionPage | null>(null);
  const [commentary, setCommentary] = useState<EditionPage | null>(null);
  const [retry, setRetry] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    setFailed(false);
    globalQuranLoader.getManifest().then(value => {
      if (active) setManifest(value);
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [retry]);

  useEffect(() => {
    let active = true;
    globalQuranLoader.loadTranslationSurah(translation, surah).then(rows => {
      if (active) setTranslations({ surah, edition: translation, rows });
    }).catch(() => {
      if (active) {
        setTranslations(null);
        setFailed(true);
      }
    });
    return () => { active = false; };
  }, [surah, translation, retry]);

  useEffect(() => {
    let active = true;
    globalQuranLoader.loadTafsirSurah(tafsir, surah).then(rows => {
      if (active) setCommentary({ surah, edition: tafsir, rows });
    }).catch(() => {
      if (active) {
        setCommentary(null);
        setFailed(true);
      }
    });
    return () => { active = false; };
  }, [surah, tafsir, retry]);

  return { manifest, translations, commentary, failed, retryLoad: () => setRetry(v => v + 1) };
}
