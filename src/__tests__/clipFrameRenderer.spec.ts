import test from 'node:test';
import assert from 'node:assert/strict';

import { drawClipFrame } from '../lib/clipFrameRenderer';
import type { LyricsPayload } from '../services/lyricsService';

function createMockCtx() {
  const drawCalls: Array<{ img: unknown; x: number; y: number; w: number; h: number }> = [];
  const textCalls: Array<{ text: string; x: number; y: number; font: string; dir: string; ls: string }> = [];
  const state: Record<string, any> = {
    fillStyle: '',
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    direction: 'ltr',
    letterSpacing: '0px',
    wordSpacing: '0px',
    globalAlpha: 1,
  };
  const ctx = new Proxy(state, {
    get(target, prop: string) {
      if (prop === 'save' || prop === 'restore' || prop === 'beginPath' || prop === 'closePath' || prop === 'moveTo' || prop === 'lineTo' || prop === 'quadraticCurveTo' || prop === 'clip' || prop === 'fillRect') {
        return () => {};
      }
      if (prop === 'createLinearGradient') {
        return () => ({ addColorStop: () => {} });
      }
      if (prop === 'measureText') {
        return (t: string) => ({ width: String(t).length * 10 });
      }
      if (prop === 'drawImage') {
        return (img: unknown, x: number, y: number, w: number, h: number) => {
          drawCalls.push({ img, x, y, w, h });
        };
      }
      if (prop === 'fillText') {
        return (text: string, x: number, y: number) => {
          textCalls.push({
            text,
            x,
            y,
            font: target.font,
            dir: target.direction,
            ls: target.letterSpacing,
          });
        };
      }
      return target[prop];
    },
    set(target, prop: string, val) {
      target[prop] = val;
      return true;
    },
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, drawCalls, textCalls };
}

test('1. drawClipFrame draws steady integer-locked poster with zero zoom wobble across progress 0..1', () => {
  const poster = { width: 1080, height: 1920 } as HTMLImageElement;
  const mock0 = createMockCtx();
  const mock1 = createMockCtx();
  drawClipFrame({ ctx: mock0.ctx, W: 720, H: 1280, progress: 0, backdropPosterImg: poster });
  drawClipFrame({ ctx: mock1.ctx, W: 720, H: 1280, progress: 0.9, backdropPosterImg: poster });

  assert.equal(mock0.drawCalls.length, 1);
  assert.equal(mock1.drawCalls.length, 1);
  assert.deepEqual(mock0.drawCalls[0], mock1.drawCalls[0], 'Poster coordinates must never wobble/zoom over time');
  assert.equal(Number.isInteger(mock0.drawCalls[0].x), true);
  assert.equal(Number.isInteger(mock0.drawCalls[0].w), true);
});

test('2. drawClipFrame holds lastVideoFrame during video seek instead of flashing back to poster', () => {
  const poster = { width: 1080, height: 1920, tag: 'poster' } as unknown as HTMLImageElement;
  const lastFrame = { width: 720, height: 1280, tag: 'lastVideo' } as unknown as ImageBitmap;
  const seekingVideo = {
    error: null,
    readyState: 1,
    seeking: true,
    videoWidth: 720,
    videoHeight: 1280,
  } as unknown as HTMLVideoElement;

  const mock = createMockCtx();
  drawClipFrame({
    ctx: mock.ctx,
    W: 720,
    H: 1280,
    progress: 0.5,
    backdropVideo: seekingVideo,
    lastVideoFrame: lastFrame,
    backdropPosterImg: poster,
  });

  assert.equal(mock.drawCalls.length, 1);
  assert.equal(mock.drawCalls[0].img, lastFrame);
});

test('3. drawClipFrame burns synced Urdu Nastaleeq + English translation with RTL and zero letter-spacing', () => {
  const lyrics: LyricsPayload = {
    source: 'track_lyrics',
    status: 'ready',
    is_rtl: true,
    language: 'ur',
    script: 'nastaliq',
    lines: [
      {
        start: 10,
        end: 15,
        text: 'صحابہ کرام کی عظمت',
        tr: 'The greatness of the noble Companions',
      },
    ],
  };

  const mock = createMockCtx();
  drawClipFrame({
    ctx: mock.ctx,
    W: 720,
    H: 1280,
    progress: 0.25,
    lyrics,
    currentTimeSec: 12,
    translationLang: 'en',
  });

  const texts = mock.textCalls.map((c) => c.text);
  assert.ok(texts.includes('صحابہ کرام کی عظمت'), 'Primary Urdu line must be burned into frame');
  assert.ok(texts.some((t) => t.includes('noble Companions')), 'English translation must be burned into frame');

  const urCall = mock.textCalls.find((c) => c.text === 'صحابہ کرام کی عظمت')!;
  assert.equal(urCall.dir, 'rtl');
  assert.equal(urCall.ls, '0px');
  assert.match(urCall.font, /Noto Nastaliq Urdu/);
});
