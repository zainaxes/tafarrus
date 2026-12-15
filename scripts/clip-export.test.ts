import { expect, test } from 'bun:test';
import { drawClipFrame, toSameOriginOrCorsUrl } from '../src/lib/clipFrameRenderer';
import { downloadDirectMp4Clip } from '../src/lib/clipExporter';
import { normalizeShareMimeType, exportLamhatClipVideo, validateMp4Clip } from '../src/utils/lamhatVideoExporter';
import { buildShortClipFilename } from '../src/utils/clipTitleFormat';
import { screenUploadInline } from '../worker/routes/moderation.js';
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

test('downloadDirectMp4Clip streams MP4 bytes with incremental real-time progress and rejects non-MP4', async () => {
  const mp4Header = new Uint8Array([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x6d, 0x70, 0x34, 0x32]);
  const chunk2 = new Uint8Array(64).fill(1);
  const origFetch = globalThis.fetch;
  try {
    globalThis.fetch = (async () => {
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(mp4Header);
          controller.enqueue(chunk2);
          controller.close();
        },
      });
      return new Response(stream, {
        status: 200,
        headers: {
          'Content-Type': 'video/mp4',
          'Content-Length': String(mp4Header.length + chunk2.length),
        },
      });
    }) as unknown as typeof fetch;

    const progressValues: number[] = [];
    const res = await downloadDirectMp4Clip({
      clip: { title: 'Short Clip', reciter_name: 'Qari' } as LamhatClip,
      videoUrl: 'https://taffarus.com/r2/clip.mp4',
      onProgress: (r) => progressValues.push(r),
    });
    expect(res.mimeType).toBe('video/mp4');
    expect(res.filename).toEndWith('.mp4');
    expect(res.blob.size).toBe(mp4Header.length + chunk2.length);
    expect(progressValues.length).toBeGreaterThanOrEqual(3);
    expect(progressValues[progressValues.length - 1]).toBe(1);

    // Reject non-MP4 payload cleanly
    globalThis.fetch = (async () =>
      new Response(new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0, 0, 0, 0, 0]), {
        status: 200,
        headers: { 'Content-Type': 'video/webm' },
      })) as unknown as typeof fetch;
    await expect(
      downloadDirectMp4Clip({
        clip: { title: 'Fake Clip' } as LamhatClip,
        videoUrl: 'https://taffarus.com/r2/fake.webm',
      })
    ).rejects.toThrow('MP4');
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('screenUploadInline publishes clean uploads immediately and holds rule-blocked uploads', async () => {
  const origFetch = globalThis.fetch;
  try {
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify([{ rule_type: 'BLOCK_KEYWORD', pattern: 'forbidden_song_term' }]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )) as unknown as typeof fetch;

    const fakeEnv = {
      SUPABASE_URL: 'https://example.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'service-key',
    };
    const clean = await screenUploadInline(fakeEnv, {
      title: 'One Boundary Behind Intervals and Tests',
      categorySlug: 'bayans',
      reciterName: 'Notes',
    });
    expect(clean.moderation_status).toBe('published');

    const flagged = await screenUploadInline(fakeEnv, {
      title: 'Track with forbidden_song_term inside',
      categorySlug: 'naats',
      reciterName: 'Notes',
    });
    expect(flagged.moderation_status).toBe('under_review');
  } finally {
    globalThis.fetch = origFetch;
  }
});
