import { useEffect, useState } from 'react';
import { globalQuranLoader } from '../../quran/globalLoader';
import type { EditionPage, TafseerBlock } from './readerAlignment';
import { loadApprovals, verifyTafsirPage } from './verifiedTafsir';
import { realignTafseerBlocksForDisplay } from './quranTypography';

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
