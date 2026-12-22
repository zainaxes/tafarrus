import { getApiOrigin, LIVE_API_ORIGIN } from '../platform/detect';
import type { LyricsPayload, SyncedLyricLine } from '../services/lyricsService';

export type Any2DContext = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export function toSameOriginOrCorsUrl(rawUrl?: string | null): string {
  if (!rawUrl) return '';
  if (rawUrl.startsWith('/') || rawUrl.startsWith('blob:') || rawUrl.startsWith('data:')) {
    return rawUrl;
  }
  if (typeof window !== 'undefined' && rawUrl.startsWith(window.location.origin)) {
    return rawUrl;
  }
  try {
    const u = new URL(rawUrl);
    if (u.origin === LIVE_API_ORIGIN) return rawUrl;
    if (
      u.hostname.toLowerCase() === 'taffarusmain.taffarus.com' ||
      u.hostname.toLowerCase() === 'cdn.taffarus.com' ||
      u.hostname.toLowerCase() === 'media.taffarus.com' ||
      u.hostname.toLowerCase() === 'lawaihmedia.zainaxes.com'
    ) {
      return rawUrl;
    }
  } catch {
    // fallback to proxy
  }
  return `${getApiOrigin()}/api/media?url=${encodeURIComponent(rawUrl)}`;
}

export function toImageCorsUrl(rawUrl?: string | null): string {
  if (!rawUrl) return '';
  if (rawUrl.startsWith('/') || rawUrl.startsWith('blob:') || rawUrl.startsWith('data:')) {
    return rawUrl;
  }
  if (typeof window !== 'undefined' && rawUrl.startsWith(window.location.origin)) {
    return rawUrl;
  }
  try {
    const u = new URL(rawUrl);
    if (u.origin === LIVE_API_ORIGIN) return rawUrl;
    if (
      u.hostname.toLowerCase() === 'taffarusmain.taffarus.com' ||
      u.hostname.toLowerCase() === 'cdn.taffarus.com' ||
      u.hostname.toLowerCase() === 'media.taffarus.com' ||
      u.hostname.toLowerCase() === 'lawaihmedia.zainaxes.com'
    ) {
      return rawUrl;
    }
  } catch {
    // fallback to proxy
  }
  return `${getApiOrigin()}/api/img?url=${encodeURIComponent(rawUrl)}`;
}

function drawRoundedRect(ctx: Any2DContext, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function setCanvasTextSpacing(ctx: Any2DContext, letterSpacing: string, wordSpacing: string) {
  const extended = ctx as unknown as {
    letterSpacing?: string;
    wordSpacing?: string;
  };
  try {
    if ('letterSpacing' in extended) extended.letterSpacing = letterSpacing;
    if ('wordSpacing' in extended) extended.wordSpacing = wordSpacing;
  } catch {
    // Ignore on browsers that reject canvas spacing properties
  }
}

function setCanvasDirection(ctx: Any2DContext, dir: 'ltr' | 'rtl') {
  const extended = ctx as unknown as { direction?: CanvasDirection };
  try {
    if ('direction' in extended) extended.direction = dir;
  } catch {
    // ignore
  }
}

function drawCoverImage(
  ctx: Any2DContext,
  source: CanvasImageSource,
  srcW: number,
  srcH: number,
  W: number,
  H: number
) {
  const safeW = Math.max(1, srcW);
  const safeH = Math.max(1, srcH);
  const s = Math.max(W / safeW, H / safeH);
  const dw = Math.ceil(safeW * s);
  const dh = Math.ceil(safeH * s);
  const dx = Math.floor((W - dw) / 2);
  const dy = Math.floor((H - dh) / 2);
  ctx.drawImage(source, dx, dy, dw, dh);
}

function drawTopMicroLockup(
  ctx: Any2DContext,
  W: number,
  H: number,
  logoImg?: HTMLImageElement | ImageBitmap | null
) {
  const scale = W / 1080;
  ctx.save();
  const centerY = Math.round(H * 0.112);
  const markSize = Math.round(32 * scale);
  const text = 'Taffarus';
  const fontPx = Math.round(26 * scale);
  ctx.font = `500 ${fontPx}px "Inter", system-ui, sans-serif`;
  setCanvasTextSpacing(ctx, `${(fontPx * 0.06).toFixed(1)}px`, '0px');
  setCanvasDirection(ctx, 'ltr');
  const textW = ctx.measureText(text).width;
  const gap = Math.round(12 * scale);
  const hasLogo = Boolean(logoImg && logoImg.width > 0 && logoImg.height > 0);
  const totalW = hasLogo ? markSize + gap + textW : textW;
  const startX = Math.round((W - totalW) / 2);

  ctx.globalAlpha = 0.78;
  ctx.shadowColor = 'rgba(0, 0, 0, 0.82)';
  ctx.shadowBlur = Math.round(14 * scale);
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = Math.round(2 * scale);

  if (hasLogo && logoImg) {
    try {
      const lw = logoImg.width;
      const lh = logoImg.height;
      const fit = Math.min(markSize / lw, markSize / lh);
      const dw = lw * fit;
      const dh = lh * fit;
      const dx = startX + (markSize - dw) / 2;
      const dy = centerY - dh / 2;
      ctx.save();
      drawRoundedRect(
        ctx,
        startX,
        centerY - markSize / 2,
        markSize,
        markSize,
        Math.round(6 * scale)
      );
      ctx.clip();
      ctx.drawImage(logoImg, dx, dy, dw, dh);
      ctx.restore();
    } catch {
      // ignore logo draw error
    }
  }

  ctx.fillStyle = '#E5E5E5';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, hasLogo ? startX + markSize + gap : startX, centerY);
  ctx.restore();
}

const ARABIC_SCRIPT_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/;
const URDU_SPECIFIC_RE = /[ٹڈڑںےہپچژگھۓ]/;

function isUrduText(text: string, lang?: string | null, script?: string | null): boolean {
  const l = String(lang || '').toLowerCase();
  const s = String(script || '').toLowerCase();
  if (l === 'ur' || s.includes('nastaliq') || s.includes('urdu')) return true;
  return URDU_SPECIFIC_RE.test(text);
}

function isRtlText(text: string, lang?: string | null, explicitRtl?: boolean): boolean {
  if (explicitRtl) return true;
  const l = String(lang || '').toLowerCase();
  if (l === 'ar' || l === 'ur' || l === 'fa' || l === 'ps' || l === 'sd' || l === 'he') return true;
  return ARABIC_SCRIPT_RE.test(text);
}

function findActiveLineForExport(
  lyrics: LyricsPayload | null | undefined,
  currentTimeSec: number
): SyncedLyricLine | null {
  if (!lyrics || !Array.isArray(lyrics.lines) || lyrics.lines.length === 0) return null;
  if (!Number.isFinite(currentTimeSec) || currentTimeSec < 0) return null;
  const lines = lyrics.lines;

  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const s = Number(lines[i].start);
    const e = Math.max(s + 0.2, Number(lines[i].end) || s + 3.5);
    if (currentTimeSec >= s - 0.15 && currentTimeSec <= e + 0.15) return lines[i];
  }
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const s = Number(lines[i].start);
    const e = Math.max(s + 0.2, Number(lines[i].end) || s + 3.5);
    if (currentTimeSec > e + 0.15 && currentTimeSec <= e + 1.4) {
      const next = lines[i + 1];
      if (!next || currentTimeSec < Number(next.start) - 0.15) return lines[i];
    }
  }
  return null;
}

function wrapTextLines(ctx: Any2DContext, text: string, maxWidth: number, maxLines = 4): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const out: string[] = [];
  let line = words[0];
  for (let i = 1; i < words.length; i += 1) {
    const candidate = `${line} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      line = candidate;
    } else {
      out.push(line);
      line = words[i];
      if (out.length >= maxLines - 1) {
        line = words.slice(i).join(' ');
        break;
      }
    }
  }
  out.push(line);
  return out;
}

function drawSyncedLyricsOverlay(
  ctx: Any2DContext,
  W: number,
  H: number,
  lyrics: LyricsPayload | null | undefined,
  currentTimeSec: number,
  translationLang?: string
) {
  const activeLine = findActiveLineForExport(lyrics, currentTimeSec);
  if (!activeLine || !activeLine.text?.trim()) return;

  const scale = W / 1080;
  const maxWidth = Math.round(W * 0.80);
  const centerX = Math.round(W / 2);

  const primaryText = activeLine.text.trim();
  const urduPrimary = isUrduText(primaryText, lyrics?.language, lyrics?.script);
  const rtlPrimary = isRtlText(primaryText, lyrics?.language, lyrics?.is_rtl);

  const transText =
    translationLang !== 'off'
      ? (activeLine.tr || activeLine.translationEn || activeLine.translation || '').trim()
      : '';
  const urduTrans = transText
    ? isUrduText(transText, translationLang, lyrics?.translation_script)
    : false;
  const rtlTrans = transText
    ? isRtlText(transText, translationLang, lyrics?.translation_is_rtl)
    : false;

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.86)';
  ctx.shadowBlur = Math.round(16 * scale);
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = Math.round(2 * scale);

  const primaryFontPx = Math.round((urduPrimary ? 46 : rtlPrimary ? 48 : 42) * scale);
  const primaryLineHeight = Math.round(
    primaryFontPx * (urduPrimary ? 2.4 : rtlPrimary ? 1.95 : 1.42)
  );
  ctx.font = urduPrimary
    ? `500 ${primaryFontPx}px "Noto Nastaliq Urdu", "Jameel Noori Nastaleeq", "Noto Naskh Arabic", serif`
    : rtlPrimary
    ? `500 ${primaryFontPx}px "Noto Naskh Arabic", "Amiri", serif`
    : `600 ${primaryFontPx}px "Inter", system-ui, sans-serif`;
  setCanvasTextSpacing(ctx, '0px', urduPrimary ? `${Math.round(primaryFontPx * 0.14)}px` : '0px');
  setCanvasDirection(ctx, rtlPrimary ? 'rtl' : 'ltr');

  const primaryLines = wrapTextLines(ctx, primaryText, maxWidth, 3);

  let transLines: string[] = [];
  const transFontPx = Math.round((urduTrans ? 32 : 30) * scale);
  const transLineHeight = Math.round(transFontPx * (urduTrans ? 2.35 : 1.45));
  if (transText) {
    ctx.font = urduTrans
      ? `400 ${transFontPx}px "Noto Nastaliq Urdu", "Jameel Noori Nastaleeq", "Noto Naskh Arabic", serif`
      : rtlTrans
      ? `400 ${transFontPx}px "Noto Naskh Arabic", "Amiri", serif`
      : `400 ${transFontPx}px "Inter", system-ui, sans-serif`;
    setCanvasTextSpacing(ctx, '0px', '0px');
    setCanvasDirection(ctx, rtlTrans ? 'rtl' : 'ltr');
    transLines = wrapTextLines(ctx, transText, maxWidth, 2);
  }

  const gapBetween = transLines.length > 0 ? Math.round(20 * scale) : 0;
  const totalBlockH =
    primaryLines.length * primaryLineHeight +
    gapBetween +
    transLines.length * transLineHeight;

  // Position cleanly inside the universal 9:16 safe zone center
  let cursorY = Math.round(H * 0.48 - totalBlockH / 2 + primaryLineHeight / 2);

  // Draw primary line (keep RTL joined in one fillText pass so Arabic/Urdu ligatures NEVER break!)
  ctx.font = urduPrimary
    ? `500 ${primaryFontPx}px "Noto Nastaliq Urdu", "Jameel Noori Nastaleeq", "Noto Naskh Arabic", serif`
    : rtlPrimary
    ? `500 ${primaryFontPx}px "Noto Naskh Arabic", "Amiri", serif`
    : `600 ${primaryFontPx}px "Inter", system-ui, sans-serif`;
  setCanvasTextSpacing(ctx, '0px', urduPrimary ? `${Math.round(primaryFontPx * 0.14)}px` : '0px');
  setCanvasDirection(ctx, rtlPrimary ? 'rtl' : 'ltr');
  ctx.fillStyle = '#FFFFFF';
  for (const ln of primaryLines) {
    ctx.fillText(ln, centerX, cursorY, maxWidth);
    cursorY += primaryLineHeight;
  }

  if (transLines.length > 0) {
    cursorY += gapBetween - Math.round((primaryLineHeight - transLineHeight) / 2);
    ctx.font = urduTrans
      ? `400 ${transFontPx}px "Noto Nastaliq Urdu", "Jameel Noori Nastaleeq", "Noto Naskh Arabic", serif`
      : rtlTrans
      ? `400 ${transFontPx}px "Noto Naskh Arabic", "Amiri", serif`
      : `400 ${transFontPx}px "Inter", system-ui, sans-serif`;
    setCanvasTextSpacing(ctx, '0px', '0px');
    setCanvasDirection(ctx, rtlTrans ? 'rtl' : 'ltr');
    ctx.fillStyle = 'rgba(229, 229, 231, 0.88)';
    for (const ln of transLines) {
      ctx.fillText(ln, centerX, cursorY, maxWidth);
      cursorY += transLineHeight;
    }
  }

  ctx.restore();
}

export interface DrawClipFrameOptions {
  ctx: Any2DContext;
  W: number;
  H: number;
  progress: number;
  backdropVideo?: HTMLVideoElement | null;
  lastVideoFrame?: HTMLCanvasElement | OffscreenCanvas | ImageBitmap | null;
  backdropPosterImg?: HTMLImageElement | ImageBitmap | null;
  logoImg?: HTMLImageElement | ImageBitmap | null;
  lyrics?: LyricsPayload | null;
  currentTimeSec?: number;
  translationLang?: string;
}

export function drawClipFrame(opts: DrawClipFrameOptions): void {
  const {
    ctx,
    W,
    H,
    backdropVideo,
    lastVideoFrame,
    backdropPosterImg,
    logoImg,
    lyrics,
    currentTimeSec,
    translationLang,
  } = opts;

  // 1. Base Obsidian Black + steady, pixel-locked backdrop (zero shaking, zero poster-flash during video seeks!)
  ctx.fillStyle = '#0A0B0C';
  ctx.fillRect(0, 0, W, H);

  let drewBackdrop = false;
  if (
    backdropVideo &&
    !backdropVideo.error &&
    backdropVideo.readyState >= 2 &&
    !backdropVideo.seeking &&
    backdropVideo.videoWidth > 0 &&
    backdropVideo.videoHeight > 0
  ) {
    try {
      drawCoverImage(ctx, backdropVideo, backdropVideo.videoWidth, backdropVideo.videoHeight, W, H);
      drewBackdrop = true;
    } catch {
      drewBackdrop = false;
    }
  }

  // Hold the last decoded video frame cleanly if a seek is still pending (eliminates video<->poster flicker!)
  if (!drewBackdrop && lastVideoFrame && lastVideoFrame.width > 0 && lastVideoFrame.height > 0) {
    try {
      drawCoverImage(ctx, lastVideoFrame, lastVideoFrame.width, lastVideoFrame.height, W, H);
      drewBackdrop = true;
    } catch {
      drewBackdrop = false;
    }
  }

  // Steady static cover-fit poster (removed fractional 1 + 0.08*progress zoom wobble that shook images)
  if (!drewBackdrop && backdropPosterImg && backdropPosterImg.width > 0 && backdropPosterImg.height > 0) {
    try {
      drawCoverImage(ctx, backdropPosterImg, backdropPosterImg.width, backdropPosterImg.height, W, H);
      drewBackdrop = true;
    } catch {
      drewBackdrop = false;
    }
  }

  // 2. Clean Dark Cinema Vignette + bottom scrim
  ctx.fillStyle = 'rgba(10, 11, 12, 0.44)';
  ctx.fillRect(0, 0, W, H);

  const bottomScrim = ctx.createLinearGradient(0, Math.round(H * 0.78), 0, H);
  bottomScrim.addColorStop(0, 'rgba(10, 11, 12, 0)');
  bottomScrim.addColorStop(1, 'rgba(10, 11, 12, 0.86)');
  ctx.fillStyle = bottomScrim;
  ctx.fillRect(0, Math.round(H * 0.78), W, Math.round(H * 0.22));

  // 3. Top Safe-Zone [Taffarus Icon] Taffarus micro-lockup
  drawTopMicroLockup(ctx, W, H, logoImg);

  // 4. Burned-in Synced Lyrics & Optional Translation (inside universal 9:16 safe zone)
  if (lyrics && typeof currentTimeSec === 'number') {
    drawSyncedLyricsOverlay(ctx, W, H, lyrics, currentTimeSec, translationLang);
  }
}
