import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  AdhanAudioGuard,
  formatAdhanPausedToast,
  matchDueAdhan,
  runSmoothVolumeFadeOut,
} from '../features/audio/AdhanAudioGuard';
import {
  SleepTimerEngine,
  computeSafeResumeSec,
  formatSleepCountdown,
} from '../features/audio/SleepTimerEngine';
import {
  PlaybackSpeedMemory,
  classifySpeedBucket,
} from '../features/audio/PlaybackSpeedMemory';
import {
  computeKahfProgressPct,
  resolvePrayerCycleWindow,
} from '../features/home/prayerCycleWindow';
import {
  buildEssentialPrecacheTargets,
  buildEssentialSurahList,
  formatBytesCompact,
  offlineShield,
  shouldAllowAutoPrecache,
} from '../features/offline/OfflineShield';
import { vaultStore } from '../features/vault/VaultStore';

describe('Taffarus Human-Craft Core Upgrade', () => {
  it('1. AdhanAudioGuard smoothly fades volume, cancels Sleep Timer, emits toast, restores volume, and never auto-resumes', async () => {
    const guard = new AdhanAudioGuard(true);
    let sleepCancelled = false;
    let paused = false;
    let lastVol = 0.8;
    const volumesSeen: number[] = [];
    const toasts: string[] = [];
    guard.subscribeToast((m) => toasts.push(m));

    const fajrTime = new Date('2026-12-22T00:35:00.000Z');
    const match = matchDueAdhan(new Date('2026-12-22T00:35:05.000Z'), { fajr: fajrTime });
    expect(match?.prayer).toBe('fajr');
    expect(formatAdhanPausedToast('fajr')).toBe('Paused for Fajr Adhan');

    const handle = guard.triggerAdhanPause({
      match: match!,
      isPlaying: true,
      fromVolume: 0.8,
      durationMs: 120,
      cancelSleepTimer: () => {
        sleepCancelled = true;
      },
      setVolume: (v) => {
        volumesSeen.push(v);
        lastVol = v;
      },
      pausePlayback: () => {
        paused = true;
      },
      restoreVolume: (v) => {
        lastVol = v;
      },
    });
    expect(handle).not.toBeNull();
    const done = await handle!.promise;
    expect(done).toBe(true);
    expect(sleepCancelled).toBe(true);
    expect(paused).toBe(true);
    // Monotonic downward ramp hitting 0 before restore
    expect(volumesSeen.length).toBeGreaterThanOrEqual(2);
    expect(volumesSeen[volumesSeen.length - 1]).toBe(0);
    // Restored internal volume after pause so manual Play starts at 0.8
    expect(lastVol).toBe(0.8);
    expect(toasts).toEqual(['Paused for Fajr Adhan']);

    // Duplicate call within same prayer minute is ignored
    const second = guard.triggerAdhanPause({
      match: match!,
      isPlaying: true,
      fromVolume: 0.8,
      durationMs: 50,
      cancelSleepTimer: () => {},
      setVolume: () => {},
      pausePlayback: () => {},
      restoreVolume: () => {},
    });
    expect(second).toBeNull();
  });

  it('2. SleepTimerEngine smoothly fades, pauses, auto-rewinds 120s -> 90s, restores volume, and skips rewind on End of Track', async () => {
    expect(computeSafeResumeSec(120, 'timer')).toBe(90);
    expect(computeSafeResumeSec(12, 'timer')).toBe(0);
    expect(computeSafeResumeSec(120, 'end_of_track')).toBe(120);
    expect(formatSleepCountdown(14 * 60_000 + 22_000)).toBe('14:22');

    const engine = new SleepTimerEngine();
    let paused = false;
    let seekedTo = -1;
    let persisted = -1;
    let currentVol = 0.9;
    const steps: number[] = [];

    engine.bind({
      getVolume: () => currentVol,
      getPositionSec: () => 120,
      setVolume: (v) => {
        steps.push(v);
        currentVol = v;
      },
      restoreVolume: (v) => {
        currentVol = v;
      },
      seekToSec: (sec) => {
        seekedTo = sec;
      },
      pausePlayback: () => {
        paused = true;
      },
      persistResumeSec: (sec) => {
        persisted = sec;
      },
      fadeDurationMs: 100,
    });

    engine.armDurationMs(120, 100);
    await new Promise((r) => setTimeout(r, 260));
    expect(paused).toBe(true);
    expect(seekedTo).toBe(90);
    expect(persisted).toBe(90);
    expect(currentVol).toBe(0.9);
    expect(steps[steps.length - 1]).toBe(0);

    // Natural End of Track consumes track end cleanly with zero rewind
    seekedTo = -1;
    persisted = -1;
    engine.armDurationMs('end_of_track');
    expect(engine.handleNaturalTrackEnd()).toBe(true);
    expect(seekedTo).toBe(-1);
    expect(persisted).toBe(-1);
    expect(engine.handleNaturalTrackEnd()).toBe(false);
  });

  it('3. runSmoothVolumeFadeOut cancels cleanly and restores original volume', async () => {
    let vol = 0.75;
    let paused = false;
    const h = runSmoothVolumeFadeOut({
      fromVolume: 0.75,
      durationMs: 400,
      setVolume: (v) => {
        vol = v;
      },
      onPause: () => {
        paused = true;
      },
      restoreVolume: (v) => {
        vol = v;
      },
    });
    h.cancel();
    const res = await h.promise;
    expect(res).toBe(false);
    expect(paused).toBe(false);
    expect(vol).toBe(0.75);
  });

  it('4. PlaybackSpeedMemory isolates Bayan (1.5x) from Quran/Naat (1.0x) across autoplay transitions', () => {
    const mem = new PlaybackSpeedMemory();
    mem.reset();

    const bayan = { id: 'b1', title: 'Seerah Episode 12', category_slug: 'bayans' };
    const quran = { id: 'q1', title: 'Surah Al-Mulk', category_slug: 'quran' };
    const naat = { id: 'n1', title: 'Mustafa Jaan-e-Rehmat', category_slug: 'naats' };
    const radio = { id: 'r1', title: 'Makkah Live', is_live_stream: true };

    expect(classifySpeedBucket(bayan)).toBe('spoken_lecture');
    expect(classifySpeedBucket(quran)).toBe('sacred_recitation');
    expect(classifySpeedBucket(naat)).toBe('sacred_recitation');
    expect(classifySpeedBucket(radio)).toBe('sacred_recitation');

    mem.setSpeedForTrack(bayan, 1.5);
    expect(mem.getSpeedForTrack(bayan)).toBe(1.5);
    // Autoplay advances into Quran -> MUST immediately be 1.0x
    expect(mem.getSpeedForTrack(quran)).toBe(1.0);
    expect(mem.getSpeedForTrack(naat)).toBe(1.0);
    expect(mem.getSpeedForTrack(radio)).toBe(1.0);
    // Switching back to Bayan -> remembers 1.5x
    expect(mem.getSpeedForTrack(bayan)).toBe(1.5);
  });

  it('5. LivingHomeHero prayer-cycle window classifier matches Post-Fajr, Jummah, Late Night, and Daytime', () => {
    const times = {
      fajr: new Date('2026-12-22T00:35:00.000Z'), // 05:35 PKT
      sunrise: new Date('2026-12-22T02:02:00.000Z'), // 07:02 PKT
      dhuhr: new Date('2026-12-22T07:10:00.000Z'), // 12:10 PKT
      asr: new Date('2026-12-22T10:15:00.000Z'), // 15:15 PKT
      maghrib: new Date('2026-12-22T12:18:00.000Z'), // 17:18 PKT
      isha: new Date('2026-12-22T13:42:00.000Z'), // 18:42 PKT
    };

    // Tue 06:00 PKT -> post_fajr
    expect(resolvePrayerCycleWindow(new Date('2026-12-22T01:00:00.000Z'), times, 'Asia/Karachi')).toBe('post_fajr');
    // Tue 14:00 PKT -> daytime
    expect(resolvePrayerCycleWindow(new Date('2026-12-22T09:00:00.000Z'), times, 'Asia/Karachi')).toBe('daytime');
    // Tue 23:00 PKT -> late_night
    expect(resolvePrayerCycleWindow(new Date('2026-12-22T18:00:00.000Z'), times, 'Asia/Karachi')).toBe('late_night');

    // Friday morning 09:00 PKT -> jummah
    const friTimes = {
      fajr: new Date('2026-12-25T00:36:00.000Z'),
      sunrise: new Date('2026-12-25T02:03:00.000Z'),
      dhuhr: new Date('2026-12-25T07:11:00.000Z'),
      asr: new Date('2026-12-25T10:16:00.000Z'),
      maghrib: new Date('2026-12-25T12:19:00.000Z'),
      isha: new Date('2026-12-25T13:43:00.000Z'),
    };
    expect(resolvePrayerCycleWindow(new Date('2026-12-25T04:00:00.000Z'), friTimes, 'Asia/Karachi')).toBe('jummah');
    expect(computeKahfProgressPct(41, false)).toBe(37);
    expect(computeKahfProgressPct(110, false)).toBe(100);
    expect(computeKahfProgressPct(12, true)).toBe(100);
  });

  it('6. OfflineShield respects saveData, builds essential surah+azkar list, and clearing cache never touches Vault items', async () => {
    expect(shouldAllowAutoPrecache({ online: true, saveData: true })).toBe(false);
    expect(shouldAllowAutoPrecache({ online: false, saveData: false })).toBe(false);
    expect(shouldAllowAutoPrecache({ online: true, saveData: false })).toBe(true);

    expect(buildEssentialSurahList(2)).toEqual([2, 3, 18, 36, 67]);
    const targets = buildEssentialPrecacheTargets({
      contentLanguage: 'ur',
      activeSurah: 2,
      activeBook: {
        bookId: 'book-1',
        title: 'Bahar-e-Shariat',
        chapterIndex: 3,
        chapterUrl: '/api/books/book-1/ch/3',
        nextChapterUrl: '/api/books/book-1/ch/4',
      },
    });
    expect(targets.some((t) => t.id === 'surah:18:ur')).toBe(true);
    expect(targets.some((t) => t.id === 'surah:36:ur')).toBe(true);
    expect(targets.some((t) => t.id === 'surah:67:ur')).toBe(true);
    expect(targets.some((t) => t.id === 'azkar:morning:ur')).toBe(true);
    expect(targets.some((t) => t.id === 'azkar:sleeping:ur')).toBe(true);
    expect(targets.some((t) => t.id === 'book:book-1:ch:4')).toBe(true);
    expect(formatBytesCompact(11.8 * 1024 * 1024)).toBe('11.8 MB');

    // Add a Vault bookmark + fake offline media cache entry, clear cache, confirm bookmark survives
    vaultStore.upsertVaultItem('ayah', 'surah:18:ayah:10', 'bookmark', {
      title: 'Surah Al-Kahf 18:10',
      deep_link: '/tadabbur/quran/18?ayah=10',
    });
    offlineShield.recordMetaForTest({
      id: 'track:t1',
      kind: 'track',
      title: 'Surah Al-Mulk',
      url: '/audio/mulk.mp3',
      bytes: 4_000_000,
      cachedAt: Date.now(),
    });
    const cleared = await offlineShield.clearOfflineMediaCache();
    expect(cleared).toBe(4_000_000);
    expect(offlineShield.getTotalCachedBytes()).toBe(0);
    expect(vaultStore.getSnapshot().items.some((i) => i.entity_id === 'surah:18:ayah:10')).toBe(true);
  });

  it('7. Bottom Player Bar removes Dislike and duplicate -10s/+30s labels while wiring Bookmark & Sleep Timer', () => {
    const src = readFileSync(
      resolve(process.cwd(), 'src/components/encore/EncorePlayerBar.tsx'),
      'utf8'
    );
    expect(src).not.toContain('toggleDislike');
    expect(src).not.toContain('name="dislike"');
    expect(src).not.toContain('<span>-10s</span>');
    expect(src).not.toContain('<span>+30s</span>');
    expect(src).toContain('player-bookmark-btn');
    expect(src).toContain('player-sleep-timer-btn');
  });

  it('8. Comfort View never uses patronizing labels like Senior Mode or Old People Mode', () => {
    const comfortCss = readFileSync(
      resolve(process.cwd(), 'src/features/comfort/comfortMode.css'),
      'utf8'
    );
    const comfortHome = readFileSync(
      resolve(process.cwd(), 'src/features/comfort/ComfortHomeView.tsx'),
      'utf8'
    );
    expect(comfortHome).toContain('Comfort View');
    expect(comfortHome).not.toMatch(/senior mode|old people mode/i);
    expect(comfortCss).toContain('min-height: 56px');
    expect(comfortCss).toContain('max(28px');
    expect(comfortCss).toContain('max(22px');
    expect(comfortCss).toContain('line-height: 2.5');
    expect(comfortCss).toContain('letter-spacing: 0');
  });
});
