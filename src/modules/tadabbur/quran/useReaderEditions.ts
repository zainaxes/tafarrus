import { useEffect, useState } from 'react';
import { globalQuranLoader } from '../../quran/globalLoader';
import type { EditionPage, TafseerBlock } from './readerAlignment';
import { loadApprovals, verifyTafsirPage } from './verifiedTafsir';
import { realignTafseerBlocksForDisplay } from './quranTypography';
import { surahOfflineStore } from './storage/surahOfflineStore';

type Manifest = Awaited<ReturnType<typeof globalQuranLoader.getManifest>>;

export function useReaderEditions(surah: number, translation: string, tafsir: string) {
  const [manifest, setManifest] = useState<Manifest>();
  const [translations, setTranslations] = useState<EditionPage | null>(null);
  const [commentary, setCommentary] = useState<TafseerBlock[]>([]);
  const [loadingCommentary, setLoadingCommentary] = useState(true);
  const [retry, setRetry] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    setFailed(false);
    globalQuranLoader.getManifest().then(value => {
      if (active) setManifest(value);
    }).catch(() => {
      if (!active) return;
      setFailed(true);
      setTimeout(() => { if (active) setRetry((v) => (v < 2 ? v + 1 : v)); }, 3000);
    });
    return () => { active = false; };
  }, [retry]);

  useEffect(() => {
    let active = true;
    const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;

    const loadFromOfflineOrNetwork = async () => {
      if (isOffline) {
        const offlineTr = await surahOfflineStore.getStoredTranslation(surah, translation);
        if (offlineTr && active) {
          setTranslations({ surah, edition: translation, rows: offlineTr.rows });
          return;
        }
      }
      try {
        const rows = await globalQuranLoader.loadTranslationSurah(translation, surah);
        if (active) setTranslations({ surah, edition: translation, rows });
      } catch {
        const offlineTr = await surahOfflineStore.getStoredTranslation(surah, translation);
        if (active) {
          if (offlineTr) {
            setTranslations({ surah, edition: translation, rows: offlineTr.rows });
          } else {
            setTranslations(null);
            setFailed(true);
          }
        }
      }
    };

    void loadFromOfflineOrNetwork();
    return () => { active = false; };
  }, [surah, translation, retry]);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    setCommentary([]);
    setLoadingCommentary(true);
    Promise.all([
      globalQuranLoader.loadTafsirSurah(tafsir, surah),
      loadApprovals(tafsir, surah, controller.signal),
    ]).then(([rows, approvals]) => verifyTafsirPage(tafsir, surah, rows, approvals))
    .then(blocks => {
      if (active) setCommentary(realignTafseerBlocksForDisplay(tafsir, surah, blocks));
    }).catch(() => {
      if (active) {
        setCommentary([]);
        setFailed(true);
      }
    }).finally(() => { if (active) setLoadingCommentary(false); });
    return () => { active = false; controller.abort(); };
  }, [surah, tafsir, retry]);

  return { manifest, translations, commentary, loadingCommentary, failed, retryLoad: () => setRetry(v => v + 1) };
}
