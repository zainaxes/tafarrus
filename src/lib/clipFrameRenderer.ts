import { getApiOrigin, LIVE_API_ORIGIN } from '../platform/detect';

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

function drawTopMicroLockup(
  ctx: Any2DContext,
  W: number,
  H: number,
  logoImg?: HTMLImageElement | ImageBitmap | null
) {
  const scale = W / 1080;
  ctx.save();
  const centerY = H * 0.112;
  const markSize = Math.round(32 * scale);
  const text = 'Taffarus';
  const fontPx = Math.round(26 * scale);
  ctx.font = `500 ${fontPx}px "Inter", system-ui, sans-serif`;
  setCanvasTextSpacing(ctx, `${(fontPx * 0.06).toFixed(1)}px`, '0px');
  const textW = ctx.measureText(text).width;
  const gap = Math.round(12 * scale);
  const hasLogo = Boolean(logoImg && logoImg.width > 0 && logoImg.height > 0);
  const totalW = hasLogo ? markSize + gap + textW : textW;
  const startX = (W - totalW) / 2;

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

export interface DrawClipFrameOptions {
  ctx: Any2DContext;
  W: number;
  H: number;
  progress: number;
  backdropVideo?: HTMLVideoElement | null;
  backdropPosterImg?: HTMLImageElement | ImageBitmap | null;
  logoImg?: HTMLImageElement | ImageBitmap | null;
}

export function drawClipFrame(opts: DrawClipFrameOptions): void {
  const { ctx, W, H, backdropVideo, backdropPosterImg, logoImg } = opts;

  // 1. Base Obsidian Black + Stock Backdrop Loop / Poster (never flash track cover photos)
  ctx.fillStyle = '#0B0B0B';
  ctx.fillRect(0, 0, W, H);

  let drewBackdrop = false;
  if (backdropVideo && !backdropVideo.error && backdropVideo.readyState >= 2) {
    try {
      const vw = backdropVideo.videoWidth || W;
      const vh = backdropVideo.videoHeight || H;
      const s = Math.max(W / vw, H / vh);
      const dw = vw * s;
      const dh = vh * s;
      ctx.drawImage(backdropVideo, (W - dw) / 2, (H - dh) / 2, dw, dh);
      drewBackdrop = true;
    } catch {
      drewBackdrop = false;
    }
  }

  if (!drewBackdrop && backdropPosterImg) {
    try {
      const pw = backdropPosterImg.width || W;
      const ph = backdropPosterImg.height || H;
      // Match the gentle zoom used for poster scenes in the player.
      const s = Math.max(W / pw, H / ph) * (1 + 0.08 * opts.progress);
      const dw = pw * s;
      const dh = ph * s;
      ctx.drawImage(backdropPosterImg, (W - dw) / 2, (H - dh) / 2, dw, dh);
      drewBackdrop = true;
    } catch {
      drewBackdrop = false;
    }
  }

  // 2. Dark Cinema Vignette (rgba(11, 11, 11,0.46)) + bottom scrim
  ctx.fillStyle = 'rgba(11, 11, 11, 0.46)';
  ctx.fillRect(0, 0, W, H);

  const bottomScrim = ctx.createLinearGradient(0, H * 0.78, 0, H);
  bottomScrim.addColorStop(0, 'rgba(11, 11, 11, 0)');
  bottomScrim.addColorStop(1, 'rgba(11, 11, 11, 0.86)');
  ctx.fillStyle = bottomScrim;
  ctx.fillRect(0, H * 0.78, W, H * 0.22);

  // 3. Top Safe-Zone [Taffarus Icon] Taffarus micro-lockup
  drawTopMicroLockup(ctx, W, H, logoImg);
}
