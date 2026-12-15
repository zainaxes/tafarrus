import { expect, test } from 'bun:test';
import { drawClipFrame, toSameOriginOrCorsUrl } from '../src/lib/clipFrameRenderer';
import { normalizeShareMimeType, exportLamhatClipVideo } from '../src/utils/lamhatVideoExporter';
import { buildShortClipFilename } from '../src/utils/clipTitleFormat';
import type { LamhatClip } from '../src/services/phase2Service';

test('video formats keep their own MIME and filename, and reject image downloads', () => {
  for (const ext of ['mp4', 'webm'] as const) {
    expect(normalizeShareMimeType(`video/${ext};codecs=example`)).toBe(`video/${ext}`);
    expect(buildShortClipFilename('Example', ext)).toEndWith(`.${ext}`);
  }
  expect(() => normalizeShareMimeType('image/png')).toThrow();
});

test('no video recorder produces an explicit error instead of a quote card', async () => {
  await expect(exportLamhatClipVideo({
    clip: { title: 'Example' } as LamhatClip,
    audioUrl: '/audio',
  })).rejects.toThrow('Video export is unavailable');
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
