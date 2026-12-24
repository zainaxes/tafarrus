import { useCallback, useEffect, useRef, useState } from 'react';
import { claimAudioFocus } from '../../../services/audioFocus';
import { ScopedWordAudioPlayer } from '../scopedWordAudioPlayer';
import { loadAyahWordTimings } from '../realCorpusService';
import type { AyahRecord, WordToken } from '../types';
import { exactWordWindow } from './readerAlignment';

export function useWordPlayback(surah: number) {
  const [player] = useState(() => new ScopedWordAudioPlayer());
  const [notice, setNotice] = useState('');
  const [spokenId, setSpokenId] = useState('');
  const reciter = useRef('Alafasy_128kbps');
  useEffect(() => () => player.dispose(), [player, surah]);
  const play = useCallback(async (ayah: AyahRecord, word: WordToken) => {
    player.stop();
    setNotice('');
    setSpokenId('');
    const cancel = () => { player.stop(); setSpokenId(''); };
    const ownsFocus = claimAudioFocus(player, cancel);
    const track = await loadAyahWordTimings(reciter.current || 'Alafasy_128kbps', ayah.surah, ayah.ayah);
    if (!ownsFocus()) return;
    const window = track && exactWordWindow(track, ayah, word);
    if (!track || !window) {
      cancel();
      setNotice('Precise timing is unavailable for this word and Qari.');
      return;
    }
    await player.playBoundedSlice({
      audioUrl: track.audio_url,
      cacheKey: track.audio_url,
      clipStartMs: window.startMs,
      clipEndMs: window.endMs,
      clipDurationMs: window.endMs - window.startMs,
      startWordIndex: window.wordIndex,
      endWordIndex: window.wordIndex,
      windows: [window],
      onPlaybackStart: () => setSpokenId(word.id),
      onEnded: cancel,
      onInterrupted: cancel,
      onError: () => { cancel(); setNotice('Could not play this word. Tap it to retry.'); },
    });
  }, [player]);
  return { play, notice, spokenId, reciter };
}
