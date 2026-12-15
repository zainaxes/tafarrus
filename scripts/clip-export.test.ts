import { expect, test } from 'bun:test';
import { drawClipFrame, toSameOriginOrCorsUrl } from '../src/lib/clipFrameRenderer';
import { normalizeShareMimeType, exportLamhatClipVideo, validateMp4Clip } from '../src/utils/lamhatVideoExporter';
import { buildShortClipFilename } from '../src/utils/clipTitleFormat';
import type { LamhatClip } from '../src/services/phase2Service';

test('clip downloads only accept MP4', () => {
  expect(normalizeShareMimeType('video/mp4;codecs=avc1')).toBe('video/mp4');
  expect(buildShortClipFilename('Example')).toEndWith('.mp4');
  expect(() => normalizeShareMimeType('video/webm;codecs=vp8,opus')).toThrow();
  expect(() => normalizeShareMimeType('image/png')).toThrow();
});

test('reject a renamed WebM, an empty recording and a wrong extension before saving', async () => {
  const type = 'video/mp4';
  const header = new Blob(['\x00\x00\x00\x10ftypisom0000'], { type });
  await validateMp4Clip(header, 'example.mp4');
  await expect(validateMp4Clip(header, 'example.webm')).rejects.toThrow();
  await expect(validateMp4Clip(new Blob([], { type }), 'empty.mp4')).rejects.toThrow();
  const webm = new Blob([new Uint8Array([0x1a, 0x45, 0xdf, 0xa3]), 'webm00000000'], { type });
  await expect(validateMp4Clip(webm, 'fake.mp4')).rejects.toThrow();
});

test('no video recorder produces an explicit error instead of a quote card', async () => {
  await expect(exportLamhatClipVideo({
    clip: { title: 'Example' } as LamhatClip,
    audioUrl: '/audio',
  })).rejects.toThrow('MP4 export is unavailable');
});

test('native stream URLs do not get wrapped in a second media proxy', () => {
  const url = 'https://taffarus.com/api/stream/123';
  expect(toSameOriginOrCorsUrl(url)).toBe(url);
});

test('a failed backdrop uses the poster and draws only the Taffarus watermark', () => {
  const text: string[] = [];
  const images: unknown[] = [];
  const ctx = {
    fillRect() {}, save() {}, restore() {},
    createLinearGradient: () => ({ addColorStop() {} }),
    drawImage(img: unknown) { images.push(img); },
    measureText: () => ({ width: 80 }),
    fillText(value: string) { text.push(value); },
  } as unknown as CanvasRenderingContext2D;
  const poster = { width: 360, height: 640 } as HTMLImageElement;
  drawClipFrame({
    ctx, W: 720, H: 1280, progress: 0.5,
    backdropVideo: { error: {}, readyState: 4 } as HTMLVideoElement,
    backdropPosterImg: poster,
  });
  expect(images).toEqual([poster]);
  expect(text).toEqual(['Taffarus']);
});
