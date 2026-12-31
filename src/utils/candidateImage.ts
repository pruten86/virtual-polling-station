import { Candidate, CandidateImageCrop } from '../types';

const loadedImageCache = new Map<string, Promise<HTMLImageElement | null>>();
const croppedDataUrlCache = new Map<string, Promise<string | null>>();

/**
 * Loads an HTMLImageElement once and caches the result (returns null on failure without throwing).
 */
export function loadImageCached(src: string): Promise<HTMLImageElement | null> {
  const key = src.trim();
  if (!key) return Promise.resolve(null);
  const existing = loadedImageCache.get(key);
  if (existing) return existing;

  const promise = new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    // Enable CORS for remote http(s) URLs so Canvas export never gets tainted
    if (/^https?:\/\//i.test(key)) {
      img.crossOrigin = 'anonymous';
    }
    img.referrerPolicy = 'no-referrer';
    img.onload = () => {
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        resolve(img);
      } else {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = key;
  });

  loadedImageCache.set(key, promise);
  return promise;
}

/**
 * Computes exact source crop rectangle for a grid sprite sheet (excluding 1% inner horizontal margin per column).
 */
export function getImageCropRect(
  naturalWidth: number,
  naturalHeight: number,
  crop: CandidateImageCrop
): { sx: number; sy: number; sw: number; sh: number } {
  const cols = Math.max(1, crop.cols);
  const colWidth = naturalWidth / cols;
  const insetRatio = crop.insetX !== undefined ? Math.max(0, crop.insetX) : 0.01;
  const marginX = Math.min(naturalWidth * insetRatio, colWidth * 0.18);

  const sx = Math.max(0, crop.col * colWidth + marginX);
  const sw = Math.max(1, Math.min(naturalWidth - sx, colWidth - marginX * 2));
  const sy = Math.max(0, naturalHeight * crop.cropTop);
  const sh = Math.max(1, Math.min(naturalHeight - sy, naturalHeight * (crop.cropBottom - crop.cropTop)));

  return { sx, sy, sw, sh };
}

/**
 * Draws a source rect onto a destination rect with object-fit: cover semantics.
 */
function drawCoverRect(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  dx: number,
  dy: number,
  dw: number,
  dh: number
): void {
  const srcRatio = sw / sh;
  const dstRatio = dw / dh;

  let drawSx = sx;
  let drawSy = sy;
  let drawSw = sw;
  let drawSh = sh;

  if (srcRatio > dstRatio) {
    drawSw = sh * dstRatio;
    drawSx = sx + (sw - drawSw) / 2;
  } else if (srcRatio < dstRatio) {
    drawSh = sw / dstRatio;
    drawSy = sy + (sh - drawSh) / 2;
  }

  ctx.drawImage(img, drawSx, drawSy, drawSw, drawSh, dx, dy, dw, dh);
}

/**
 * Draws a source rect onto a destination rect with object-fit: contain semantics on a dark cinema matte,
 * preventing any top/bottom/left/right cropping of user-edited movie posters.
 */
function drawContainRect(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  matteColor = '#141722'
): void {
  ctx.fillStyle = matteColor;
  ctx.fillRect(dx, dy, dw, dh);

  if (sw <= 0 || sh <= 0 || dw <= 0 || dh <= 0) return;
  const srcRatio = sw / sh;
  const dstRatio = dw / dh;

  // If aspect ratio already matches 2:3 within 1.5%, fill cleanly without hairline seams
  if (Math.abs(srcRatio - dstRatio) <= 0.015) {
    ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
    return;
  }

  let renderW = dw;
  let renderH = dh;
  let renderX = dx;
  let renderY = dy;

  if (srcRatio > dstRatio) {
    // Wider than 2:3 -> fit width, letterbox top & bottom with #141722
    renderW = dw;
    renderH = dw / srcRatio;
    renderY = dy + (dh - renderH) / 2;
  } else {
    // Taller/narrower than 2:3 -> fit height, pillarbox left & right with #141722
    renderH = dh;
    renderW = dh * srcRatio;
    renderX = dx + (dw - renderW) / 2;
  }

  ctx.drawImage(img, sx, sy, sw, sh, renderX, renderY, renderW, renderH);
}

/**
 * Produces a cached cropped square JPEG data URL from a CandidateImageCrop for crisp <img> & Lightbox display.
 */
export function getCroppedImageDataUrl(
  crop: CandidateImageCrop,
  outputSize = 360
): Promise<string | null> {
  const cacheKey = `${crop.src}|${crop.col},${crop.row}|${crop.cols}x${crop.rows}|${crop.cropTop}-${crop.cropBottom}|${crop.insetX ?? 0.01}|${outputSize}`;
  const existing = croppedDataUrlCache.get(cacheKey);
  if (existing) return existing;

  const promise = (async () => {
    const img = await loadImageCached(crop.src);
    if (!img) return null;

    try {
      const canvas = document.createElement('canvas');
      canvas.width = outputSize;
      canvas.height = outputSize;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;

      const { sx, sy, sw, sh } = getImageCropRect(img.naturalWidth, img.naturalHeight, crop);
      drawCoverRect(ctx, img, sx, sy, sw, sh, 0, 0, outputSize, outputSize);
      return canvas.toDataURL('image/jpeg', 0.9);
    } catch {
      return null;
    }
  })();

  croppedDataUrlCache.set(cacheKey, promise);
  return promise;
}

export type SnackArtKey =
  | 'bungeoppang'
  | 'hotteok'
  | 'sweetpotato'
  | 'eomuk'
  | 'hoppang'
  | 'hotchoco'
  | 'gyeranppang'
  | 'chestnut'
  | 'kimchistew'
  | 'tonkatsu'
  | 'salmonpoke'
  | 'gukbap'
  | 'samgyeopsal'
  | 'chimaek'
  | 'sashimi'
  | 'steakwine'
  | 'generic';

export function detectSnackArtKey(candidate?: Pick<Candidate, 'id' | 'title'> | null): SnackArtKey {
  const text = `${candidate?.id || ''} ${candidate?.title || ''}`.toLowerCase();
  if (text.includes('붕어빵') || text.includes('winter-snacks-1')) return 'bungeoppang';
  if (text.includes('호떡') || text.includes('winter-snacks-2')) return 'hotteok';
  if (text.includes('군고구마') || text.includes('고구마') || text.includes('winter-snacks-3')) return 'sweetpotato';
  if (text.includes('어묵') || text.includes('오뎅') || text.includes('winter-snacks-4')) return 'eomuk';
  if (text.includes('호빵') || text.includes('찐빵') || text.includes('winter-snacks-5')) return 'hoppang';
  if (text.includes('핫초코') || text.includes('코코아') || text.includes('winter-snacks-6')) return 'hotchoco';
  if (text.includes('계란빵') || text.includes('winter-snacks-7')) return 'gyeranppang';
  if (text.includes('군밤') || text.includes('winter-snacks-8')) return 'chestnut';
  if (text.includes('김치찌개') || text.includes('poll-lunch-1')) return 'kimchistew';
  if (text.includes('돈가스') || text.includes('돈까스') || text.includes('poll-lunch-2')) return 'tonkatsu';
  if (text.includes('포케') || text.includes('연어') || text.includes('poll-lunch-3')) return 'salmonpoke';
  if (text.includes('국밥') || text.includes('사골') || text.includes('poll-lunch-4')) return 'gukbap';
  if (text.includes('삼겹살') || text.includes('목살') || text.includes('poll-dinner-1')) return 'samgyeopsal';
  if (text.includes('치킨') || text.includes('수제맥주') || text.includes('치맥') || text.includes('poll-dinner-2')) return 'chimaek';
  if (text.includes('모듬회') || text.includes('매운탕') || text.includes('poll-dinner-3')) return 'sashimi';
  if (text.includes('스테이크') || text.includes('와인') || text.includes('poll-dinner-4')) return 'steakwine';
  return 'generic';
}

function drawSteamWisps(ctx: CanvasRenderingContext2D, cx: number, topY: number, scale: number) {
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
  ctx.lineWidth = Math.max(1.5, 3 * scale);
  ctx.lineCap = 'round';
  [-16, 0, 16].forEach((ox, i) => {
    ctx.beginPath();
    const x = cx + ox * scale;
    const y0 = topY + (i === 1 ? -4 : 2) * scale;
    ctx.moveTo(x, y0 + 18 * scale);
    ctx.quadraticCurveTo(x - 6 * scale, y0 + 9 * scale, x + 2 * scale, y0);
    ctx.stroke();
  });
  ctx.restore();
}

/**
 * Draws a warm cozy Korean winter snack (or generic emblem) Canvas 2D illustration as a crisp fallback.
 */
export function drawCandidateFallbackArt(
  ctx: CanvasRenderingContext2D,
  candidate: Pick<Candidate, 'id' | 'title' | 'accentBg' | 'symbolNumber'>,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  options?: { isCinema?: boolean }
): void {
  if (options?.isCinema) {
    const cx = dx + dw / 2;
    const s = Math.min(dw, dh) / 100;
    const themeColor = candidate.accentBg || '#D97706';
    ctx.save();
    const grad = ctx.createLinearGradient(dx, dy, dx + dw, dy + dh);
    grad.addColorStop(0, '#141722');
    grad.addColorStop(0.5, '#1D2233');
    grad.addColorStop(1, '#10131C');
    ctx.fillStyle = grad;
    ctx.fillRect(dx, dy, dw, dh);

    // Movie theme color ambient glow + top warm spotlight
    ctx.save();
    ctx.globalAlpha = 0.28;
    const themeGlow = ctx.createRadialGradient(
      cx,
      dy + dh * 0.36,
      4 * s,
      cx,
      dy + dh * 0.42,
      Math.max(dw, dh) * 0.68
    );
    themeGlow.addColorStop(0, themeColor);
    themeGlow.addColorStop(1, 'rgba(20, 23, 34, 0)');
    ctx.fillStyle = themeGlow;
    ctx.fillRect(dx, dy, dw, dh);
    ctx.restore();

    const spot = ctx.createRadialGradient(cx, dy + dh * 0.2, 2 * s, cx, dy + dh * 0.32, Math.max(dw, dh) * 0.55);
    spot.addColorStop(0, 'rgba(245, 196, 81, 0.2)');
    spot.addColorStop(1, 'rgba(245, 196, 81, 0)');
    ctx.fillStyle = spot;
    ctx.fillRect(dx, dy, dw, dh);

    // Gold inner poster border
    const pad = Math.max(3, 5.5 * s);
    ctx.strokeStyle = 'rgba(212, 175, 55, 0.68)';
    ctx.lineWidth = Math.max(1.2, 1.8 * s);
    ctx.strokeRect(dx + pad, dy + pad, dw - pad * 2, dh - pad * 2);

    // Film perforation dots on top & bottom edges
    ctx.fillStyle = 'rgba(212, 175, 55, 0.42)';
    const holeCount = 5;
    for (let i = 0; i < holeCount; i++) {
      const hx = dx + pad * 2 + ((dw - pad * 4) * i) / (holeCount - 1);
      ctx.fillRect(hx - 1.8 * s, dy + pad * 1.45, 3.6 * s, 2.2 * s);
      ctx.fillRect(hx - 1.8 * s, dy + dh - pad * 1.45 - 2.2 * s, 3.6 * s, 2.2 * s);
    }

    // Clapperboard / emblem centerpiece
    const iconY = dy + dh * 0.34;
    const bw = 34 * s;
    const bh = 25 * s;
    ctx.fillStyle = '#1E2235';
    ctx.strokeStyle = '#E5C158';
    ctx.lineWidth = Math.max(1.2, 1.8 * s);
    ctx.beginPath();
    ctx.roundRect(cx - bw / 2, iconY - bh / 2 + 4 * s, bw, bh - 4 * s, 3 * s);
    ctx.fill();
    ctx.stroke();

    // Clapper top bar with diagonal stripes
    ctx.fillStyle = '#E5C158';
    ctx.fillRect(cx - bw / 2, iconY - bh / 2 - 2 * s, bw, 6.5 * s);
    ctx.fillStyle = '#181A28';
    for (let k = -2; k <= 2; k++) {
      ctx.beginPath();
      const sx0 = cx + k * 7 * s;
      ctx.moveTo(sx0 - 2.5 * s, iconY - bh / 2 - 2 * s);
      ctx.lineTo(sx0 + 1 * s, iconY - bh / 2 - 2 * s);
      ctx.lineTo(sx0 - 1.5 * s, iconY - bh / 2 + 4.5 * s);
      ctx.lineTo(sx0 - 5 * s, iconY - bh / 2 + 4.5 * s);
      ctx.closePath();
      ctx.fill();
    }

    // Symbol number inside clapperboard
    ctx.fillStyle = '#FDE68A';
    ctx.font = `900 ${Math.max(10, Math.round(14 * s))}px "Pretendard", "Noto Sans KR", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`#${candidate.symbolNumber || 1}`, cx, iconY + 4.5 * s);

    // Movie title wrapped cleanly below
    const rawTitle = (candidate.title || `상영 후보 ${candidate.symbolNumber || 1}`).trim();
    ctx.fillStyle = '#FFFBEB';
    const fontSize = Math.max(9, Math.round(11.5 * s));
    ctx.font = `800 ${fontSize}px "Pretendard", "Noto Sans KR", sans-serif`;
    const maxLineW = dw - pad * 3.2;
    const lines: string[] = [];
    let cur = '';
    for (const ch of rawTitle) {
      const test = cur + ch;
      if (ctx.measureText(test).width > maxLineW && cur.length > 0) {
        lines.push(cur);
        cur = ch;
        if (lines.length >= 2) break;
      } else {
        cur = test;
      }
    }
    if (cur && lines.length < 2) {
      lines.push(cur);
    } else if (cur && lines.length === 2) {
      lines[1] = lines[1].slice(0, Math.max(1, lines[1].length - 1)) + '…';
    }
    const startTextY = dy + dh * 0.67;
    lines.forEach((ln, idx) => {
      ctx.fillText(ln, cx, startTextY + idx * (fontSize * 1.28));
    });

    ctx.restore();
    return;
  }

  const artKey = detectSnackArtKey(candidate);
  const cx = dx + dw / 2;
  const cy = dy + dh / 2;
  const s = Math.min(dw, dh) / 100;

  const bgPalettes: Record<SnackArtKey, [string, string]> = {
    bungeoppang: ['#FEF3C7', '#FDE68A'],
    hotteok: ['#FFEDD5', '#FED7AA'],
    sweetpotato: ['#F3E8FF', '#DDD6FE'],
    eomuk: ['#E0F2FE', '#BAE6FD'],
    hoppang: ['#FFE4E6', '#FECDD3'],
    hotchoco: ['#F5EFE6', '#E6D3BE'],
    gyeranppang: ['#FEF9C3', '#FDE047'],
    chestnut: ['#D1FAE5', '#A7F3D0'],
    kimchistew: ['#FFE4E6', '#FECDD3'],
    tonkatsu: ['#E0F2FE', '#FEF3C7'],
    salmonpoke: ['#D1FAE5', '#A7F3D0'],
    gukbap: ['#FEF3C7', '#FDE68A'],
    samgyeopsal: ['#FFE4E6', '#FDBA74'],
    chimaek: ['#FEF3C7', '#FDE68A'],
    sashimi: ['#E0F2FE', '#BAE6FD'],
    steakwine: ['#F3E8FF', '#E9D5FF'],
    generic: ['#F1F5F9', '#E2E8F0'],
  };

  const [c1, c2] = bgPalettes[artKey];
  const grad = ctx.createLinearGradient(dx, dy, dx + dw, dy + dh);
  grad.addColorStop(0, c1);
  grad.addColorStop(1, c2);
  ctx.fillStyle = grad;
  ctx.fillRect(dx, dy, dw, dh);

  // Soft decorative glow halo behind snack
  ctx.fillStyle = 'rgba(255, 255, 255, 0.52)';
  ctx.beginPath();
  ctx.arc(cx, cy + 4 * s, 34 * s, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  if (artKey === 'bungeoppang') {
    drawSteamWisps(ctx, cx, cy - 36 * s, s * 0.8);
    // Golden crispy fish body
    ctx.fillStyle = '#D97706';
    ctx.beginPath();
    ctx.ellipse(cx - 4 * s, cy + 6 * s, 26 * s, 16 * s, -0.1, 0, Math.PI * 2);
    ctx.fill();
    // Tail fin
    ctx.beginPath();
    ctx.moveTo(cx + 18 * s, cy + 4 * s);
    ctx.lineTo(cx + 33 * s, cy - 8 * s);
    ctx.lineTo(cx + 31 * s, cy + 16 * s);
    ctx.closePath();
    ctx.fill();
    // Warm golden inner highlight
    ctx.fillStyle = '#F59E0B';
    ctx.beginPath();
    ctx.ellipse(cx - 5 * s, cy + 5 * s, 21 * s, 12 * s, -0.1, 0, Math.PI * 2);
    ctx.fill();
    // Waffle scales
    ctx.strokeStyle = '#B45309';
    ctx.lineWidth = 2 * s;
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.arc(cx + i * 8 * s, cy + 5 * s, 4 * s, -Math.PI * 0.4, Math.PI * 0.4);
      ctx.stroke();
    }
    // Cute eye
    ctx.fillStyle = '#451A03';
    ctx.beginPath();
    ctx.arc(cx - 17 * s, cy + 3 * s, 2.6 * s, 0, Math.PI * 2);
    ctx.fill();
  } else if (artKey === 'hotteok') {
    drawSteamWisps(ctx, cx, cy - 36 * s, s * 0.8);
    // Paper cup holder at bottom
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.roundRect(cx - 22 * s, cy + 12 * s, 44 * s, 22 * s, 6 * s);
    ctx.fill();
    ctx.strokeStyle = '#FDBA74';
    ctx.lineWidth = 2 * s;
    ctx.stroke();
    // Griddled golden pancake disc
    ctx.fillStyle = '#C2410C';
    ctx.beginPath();
    ctx.arc(cx, cy + 2 * s, 25 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#EA580C';
    ctx.beginPath();
    ctx.arc(cx, cy + 1 * s, 21 * s, 0, Math.PI * 2);
    ctx.fill();
    // Golden crust sheen & honey seeds
    ctx.fillStyle = '#FDBA74';
    ctx.beginPath();
    ctx.ellipse(cx - 5 * s, cy - 4 * s, 11 * s, 6 * s, -0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FEF3C7';
    [[-8, 6], [6, 8], [10, -4], [-2, 11], [2, -8]].forEach(([ox, oy]) => {
      ctx.beginPath();
      ctx.arc(cx + ox * s, cy + oy * s, 1.8 * s, 0, Math.PI * 2);
      ctx.fill();
    });
  } else if (artKey === 'sweetpotato') {
    drawSteamWisps(ctx, cx, cy - 36 * s, s * 0.8);
    // Purple roasted sweet potato skin
    ctx.fillStyle = '#6D28D9';
    ctx.beginPath();
    ctx.ellipse(cx - 6 * s, cy + 8 * s, 24 * s, 14 * s, -0.35, 0, Math.PI * 2);
    ctx.fill();
    // Broken open bright honey-gold interior
    ctx.fillStyle = '#FACC15';
    ctx.beginPath();
    ctx.ellipse(cx + 12 * s, cy + 4 * s, 14 * s, 12 * s, 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FEF08A';
    ctx.beginPath();
    ctx.ellipse(cx + 12 * s, cy + 3 * s, 9 * s, 7.5 * s, 0.2, 0, Math.PI * 2);
    ctx.fill();
    // Charred roasted accents
    ctx.fillStyle = '#4C1D95';
    ctx.beginPath();
    ctx.ellipse(cx - 14 * s, cy + 12 * s, 7 * s, 3 * s, -0.3, 0, Math.PI * 2);
    ctx.fill();
  } else if (artKey === 'eomuk') {
    drawSteamWisps(ctx, cx, cy - 38 * s, s * 0.8);
    // Paper broth cup
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.moveTo(cx - 18 * s, cy + 4 * s);
    ctx.lineTo(cx + 18 * s, cy + 4 * s);
    ctx.lineTo(cx + 13 * s, cy + 32 * s);
    ctx.lineTo(cx - 13 * s, cy + 32 * s);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = 2 * s;
    ctx.stroke();
    // Warm amber broth
    ctx.fillStyle = '#F59E0B';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 5 * s, 16 * s, 4.5 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    // Wooden skewer + folded fishcake waves
    ctx.strokeStyle = '#92400E';
    ctx.lineWidth = 3 * s;
    ctx.beginPath();
    ctx.moveTo(cx - 4 * s, cy + 10 * s);
    ctx.lineTo(cx + 8 * s, cy - 28 * s);
    ctx.stroke();
    ctx.fillStyle = '#FCD34D';
    ctx.strokeStyle = '#B45309';
    ctx.lineWidth = 1.6 * s;
    [-16, -6, 3].forEach((oy, i) => {
      ctx.beginPath();
      ctx.roundRect(cx - 12 * s + i * 2 * s, cy + oy * s, 26 * s, 8 * s, 4 * s);
      ctx.fill();
      ctx.stroke();
    });
  } else if (artKey === 'hoppang') {
    drawSteamWisps(ctx, cx, cy - 36 * s, s * 0.85);
    // Paper parchment bottom
    ctx.fillStyle = '#FDE68A';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 20 * s, 26 * s, 7 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    // Fluffy white steamed bun dome
    ctx.fillStyle = '#FFFDF9';
    ctx.beginPath();
    ctx.arc(cx, cy + 12 * s, 25 * s, Math.PI, 0, false);
    ctx.quadraticCurveTo(cx + 25 * s, cy + 21 * s, cx, cy + 21 * s);
    ctx.quadraticCurveTo(cx - 25 * s, cy + 21 * s, cx - 25 * s, cy + 12 * s);
    ctx.fill();
    ctx.strokeStyle = '#FDA4AF';
    ctx.lineWidth = 2 * s;
    ctx.stroke();
    // Warm red-bean smile peek
    ctx.fillStyle = '#9F1239';
    ctx.beginPath();
    ctx.ellipse(cx + 7 * s, cy + 10 * s, 7 * s, 4.5 * s, 0.2, 0, Math.PI * 2);
    ctx.fill();
    // Soft blush
    ctx.fillStyle = 'rgba(251, 113, 133, 0.35)';
    ctx.beginPath();
    ctx.arc(cx - 10 * s, cy + 7 * s, 4 * s, 0, Math.PI * 2);
    ctx.fill();
  } else if (artKey === 'hotchoco') {
    drawSteamWisps(ctx, cx - 2 * s, cy - 38 * s, s * 0.8);
    // Mug handle
    ctx.strokeStyle = '#92400E';
    ctx.lineWidth = 5 * s;
    ctx.beginPath();
    ctx.arc(cx + 18 * s, cy + 10 * s, 10 * s, -Math.PI / 2, Math.PI / 2);
    ctx.stroke();
    // Cozy ceramic mug
    ctx.fillStyle = '#B45309';
    ctx.beginPath();
    ctx.roundRect(cx - 21 * s, cy - 6 * s, 38 * s, 36 * s, [4 * s, 4 * s, 12 * s, 12 * s]);
    ctx.fill();
    // Rich cocoa top
    ctx.fillStyle = '#451A03';
    ctx.beginPath();
    ctx.ellipse(cx - 2 * s, cy - 5 * s, 18 * s, 6 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    // Cute floating marshmallows
    ctx.fillStyle = '#FFFFFF';
    [[-8, -7], [3, -5], [-2, -10]].forEach(([ox, oy]) => {
      ctx.beginPath();
      ctx.roundRect(cx + ox * s, cy + oy * s, 8 * s, 6.5 * s, 2.5 * s);
      ctx.fill();
    });
  } else if (artKey === 'gyeranppang') {
    drawSteamWisps(ctx, cx, cy - 34 * s, s * 0.78);
    // Oval golden sweet loaf
    ctx.fillStyle = '#CA8A04';
    ctx.beginPath();
    ctx.roundRect(cx - 27 * s, cy - 6 * s, 54 * s, 30 * s, 14 * s);
    ctx.fill();
    ctx.fillStyle = '#EAB308';
    ctx.beginPath();
    ctx.roundRect(cx - 24 * s, cy - 9 * s, 48 * s, 24 * s, 12 * s);
    ctx.fill();
    // Whole cooked egg white + sunny yolk on top
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 2 * s, 17 * s, 10 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#F97316';
    ctx.beginPath();
    ctx.arc(cx, cy + 2 * s, 7 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FDE047';
    ctx.beginPath();
    ctx.arc(cx - 2 * s, cy, 2.5 * s, 0, Math.PI * 2);
    ctx.fill();
  } else if (artKey === 'chestnut') {
    drawSteamWisps(ctx, cx, cy - 34 * s, s * 0.75);
    // Three glossy roasted chestnuts
    const nuts = [
      { ox: -13, oy: 10, r: 14 },
      { ox: 13, oy: 12, r: 13 },
      { ox: 0, oy: -4, r: 15 },
    ];
    nuts.forEach(({ ox, oy, r }) => {
      const nx = cx + ox * s;
      const ny = cy + oy * s;
      ctx.fillStyle = '#78350F';
      ctx.beginPath();
      ctx.moveTo(nx, ny - r * s);
      ctx.quadraticCurveTo(nx + r * 1.15 * s, ny + 2 * s, nx, ny + r * 0.9 * s);
      ctx.quadraticCurveTo(nx - r * 1.15 * s, ny + 2 * s, nx, ny - r * s);
      ctx.fill();
      // Golden roasted crack peeking out
      ctx.fillStyle = '#FACC15';
      ctx.beginPath();
      ctx.ellipse(nx, ny + 2 * s, r * 0.42 * s, r * 0.24 * s, 0, 0, Math.PI * 2);
      ctx.fill();
    });
  } else if (artKey === 'kimchistew') {
    drawSteamWisps(ctx, cx, cy - 36 * s, s * 0.85);
    // Dark clay ttukbaegi pot body
    ctx.fillStyle = '#292524';
    ctx.beginPath();
    ctx.arc(cx, cy + 12 * s, 27 * s, 0, Math.PI, false);
    ctx.lineTo(cx - 27 * s, cy + 4 * s);
    ctx.lineTo(cx + 27 * s, cy + 4 * s);
    ctx.closePath();
    ctx.fill();
    // Pot rim
    ctx.fillStyle = '#44403C';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 4 * s, 29 * s, 11 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    // Rich crimson kimchi stew broth
    ctx.fillStyle = '#DC2626';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 4 * s, 24 * s, 8.5 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    // Soft white tofu cubes & pork/kimchi chunks
    ctx.fillStyle = '#FEF3C7';
    ctx.beginPath();
    ctx.roundRect(cx - 13 * s, cy - 1 * s, 9 * s, 6 * s, 1.5 * s);
    ctx.roundRect(cx + 3 * s, cy + 1 * s, 9 * s, 6 * s, 1.5 * s);
    ctx.fill();
    // Fresh green onion rings
    ctx.strokeStyle = '#22C55E';
    ctx.lineWidth = 2.2 * s;
    [[-3, 6], [11, 2], [-15, 5]].forEach(([ox, oy]) => {
      ctx.beginPath();
      ctx.arc(cx + ox * s, cy + oy * s, 2.8 * s, 0, Math.PI * 2);
      ctx.stroke();
    });
  } else if (artKey === 'tonkatsu') {
    // Crisp white ceramic plate
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 10 * s, 32 * s, 21 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 2 * s;
    ctx.stroke();
    // Fresh shredded cabbage mound
    ctx.fillStyle = '#86EFAC';
    ctx.beginPath();
    ctx.arc(cx + 15 * s, cy - 1 * s, 10 * s, 0, Math.PI * 2);
    ctx.fill();
    // Golden crispy sliced pork cutlet
    ctx.fillStyle = '#B45309';
    ctx.beginPath();
    ctx.ellipse(cx - 3 * s, cy + 11 * s, 22 * s, 13 * s, -0.08, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#D97706';
    ctx.beginPath();
    ctx.ellipse(cx - 3 * s, cy + 9 * s, 20 * s, 11 * s, -0.08, 0, Math.PI * 2);
    ctx.fill();
    // Slice lines & savory dark tonkatsu sauce zigzag
    ctx.strokeStyle = '#78350F';
    ctx.lineWidth = 1.8 * s;
    [-10, -2, 6].forEach((ox) => {
      ctx.beginPath();
      ctx.moveTo(cx + ox * s, cy + 1 * s);
      ctx.lineTo(cx + (ox - 2) * s, cy + 18 * s);
      ctx.stroke();
    });
    ctx.strokeStyle = '#451A03';
    ctx.lineWidth = 2.6 * s;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 16 * s, cy + 8 * s);
    ctx.quadraticCurveTo(cx - 5 * s, cy + 4 * s, cx + 6 * s, cy + 11 * s);
    ctx.stroke();
  } else if (artKey === 'salmonpoke') {
    // Modern pastel ceramic bowl
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(cx, cy + 6 * s, 28 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#34D399';
    ctx.lineWidth = 2.5 * s;
    ctx.stroke();
    // Fluffy brown-rice base
    ctx.fillStyle = '#FEFCE8';
    ctx.beginPath();
    ctx.arc(cx, cy + 6 * s, 23 * s, 0, Math.PI * 2);
    ctx.fill();
    // Fresh green avocado fan slices (left)
    ctx.fillStyle = '#22C55E';
    [[-12, 0], [-14, 7], [-9, 13]].forEach(([ox, oy]) => {
      ctx.beginPath();
      ctx.ellipse(cx + ox * s, cy + oy * s, 7.5 * s, 4 * s, -0.45, 0, Math.PI * 2);
      ctx.fill();
    });
    // Vibrant orange salmon cubes (right)
    ctx.fillStyle = '#FB7185';
    [[4, -4], [11, 2], [2, 5], [10, 11], [2, 14]].forEach(([ox, oy]) => {
      ctx.beginPath();
      ctx.roundRect(cx + ox * s, cy + oy * s, 8 * s, 7 * s, 2 * s);
      ctx.fill();
    });
    // Edamame dots & sesame
    ctx.fillStyle = '#15803D';
    [[-2, -9], [4, -10], [-7, -7]].forEach(([ox, oy]) => {
      ctx.beginPath();
      ctx.arc(cx + ox * s, cy + oy * s, 3 * s, 0, Math.PI * 2);
      ctx.fill();
    });
  } else if (artKey === 'gukbap') {
    drawSteamWisps(ctx, cx, cy - 36 * s, s * 0.85);
    // Traditional black earthen ttukbaegi pot
    ctx.fillStyle = '#292524';
    ctx.beginPath();
    ctx.arc(cx, cy + 12 * s, 27 * s, 0, Math.PI, false);
    ctx.lineTo(cx - 27 * s, cy + 4 * s);
    ctx.lineTo(cx + 27 * s, cy + 4 * s);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#44403C';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 4 * s, 29 * s, 11 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    // Rich milky-ivory sagol bone broth
    ctx.fillStyle = '#FFFBEB';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 4 * s, 24 * s, 8.5 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    // Tender meat slices & red spicy dadaegi dollop
    ctx.fillStyle = '#B45309';
    [[-10, 4], [2, 6], [10, 2]].forEach(([ox, oy]) => {
      ctx.beginPath();
      ctx.ellipse(cx + ox * s, cy + oy * s, 6.5 * s, 3.2 * s, 0.15, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.fillStyle = '#DC2626';
    ctx.beginPath();
    ctx.arc(cx - 1 * s, cy + 2 * s, 4 * s, 0, Math.PI * 2);
    ctx.fill();
    // Chopped green scallions
    ctx.fillStyle = '#16A34A';
    [[-14, 1], [-5, 8], [7, 8], [14, 4]].forEach(([ox, oy]) => {
      ctx.beginPath();
      ctx.arc(cx + ox * s, cy + oy * s, 2.2 * s, 0, Math.PI * 2);
      ctx.fill();
    });
  } else if (artKey === 'samgyeopsal') {
    drawSteamWisps(ctx, cx, cy - 36 * s, s * 0.85);
    // Dark cast-iron Korean BBQ grill pan
    ctx.fillStyle = '#292524';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 9 * s, 32 * s, 22 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#57534E';
    ctx.lineWidth = 2.4 * s;
    ctx.stroke();
    // Sizzling golden-brown pork belly strips with marbled fat bands
    [-9, 3, 15].forEach((oy, idx) => {
      const rx = cx + (idx === 1 ? -1 : idx === 0 ? -4 : 2) * s;
      const ry = cy + oy * s;
      ctx.fillStyle = '#B45309';
      ctx.beginPath();
      ctx.roundRect(rx - 18 * s, ry - 5 * s, 36 * s, 9.5 * s, 4 * s);
      ctx.fill();
      ctx.fillStyle = '#FDBA74';
      ctx.beginPath();
      ctx.roundRect(rx - 15 * s, ry - 2.5 * s, 30 * s, 3.2 * s, 1.5 * s);
      ctx.fill();
      // Grill sear lines
      ctx.strokeStyle = '#78350F';
      ctx.lineWidth = 1.6 * s;
      [-9, 0, 9].forEach((sx) => {
        ctx.beginPath();
        ctx.moveTo(rx + sx * s, ry - 4.5 * s);
        ctx.lineTo(rx + (sx - 2) * s, ry + 4 * s);
        ctx.stroke();
      });
    });
    // Roasted garlic cloves & fresh green lettuce accent
    ctx.fillStyle = '#22C55E';
    ctx.beginPath();
    ctx.arc(cx - 21 * s, cy + 12 * s, 7.5 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FEF3C7';
    [[19, 1], [22, 10]].forEach(([ox, oy]) => {
      ctx.beginPath();
      ctx.arc(cx + ox * s, cy + oy * s, 3.6 * s, 0, Math.PI * 2);
      ctx.fill();
    });
  } else if (artKey === 'chimaek') {
    // Frosty golden craft beer mug on right
    ctx.strokeStyle = '#D97706';
    ctx.lineWidth = 3.5 * s;
    ctx.beginPath();
    ctx.arc(cx + 26 * s, cy + 5 * s, 6.5 * s, -Math.PI / 2, Math.PI / 2);
    ctx.stroke();
    ctx.fillStyle = '#F59E0B';
    ctx.beginPath();
    ctx.roundRect(cx + 6 * s, cy - 10 * s, 21 * s, 32 * s, [3 * s, 3 * s, 6 * s, 6 * s]);
    ctx.fill();
    ctx.strokeStyle = '#FEF3C7';
    ctx.lineWidth = 1.6 * s;
    ctx.stroke();
    // Creamy white beer foam crown
    ctx.fillStyle = '#FFFFFF';
    [10, 16, 22].forEach((ox, i) => {
      ctx.beginPath();
      ctx.arc(cx + ox * s, cy - 11 * s + (i === 1 ? -2 : 0) * s, 6 * s, 0, Math.PI * 2);
      ctx.fill();
    });
    // Crispy fried chicken drumstick on left
    ctx.fillStyle = '#FFFBEB';
    ctx.beginPath();
    ctx.roundRect(cx - 29 * s, cy + 12 * s, 14 * s, 6.5 * s, 3 * s);
    ctx.fill();
    ctx.fillStyle = '#D97706';
    ctx.beginPath();
    ctx.ellipse(cx - 10 * s, cy + 9 * s, 16 * s, 12 * s, -0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#F59E0B';
    ctx.beginPath();
    ctx.ellipse(cx - 11 * s, cy + 7 * s, 12 * s, 8.5 * s, -0.25, 0, Math.PI * 2);
    ctx.fill();
    // Crispy golden crumbs
    ctx.fillStyle = '#B45309';
    [[-16, 4], [-7, 11], [-12, 13], [-4, 4]].forEach(([ox, oy]) => {
      ctx.beginPath();
      ctx.arc(cx + ox * s, cy + oy * s, 1.8 * s, 0, Math.PI * 2);
      ctx.fill();
    });
  } else if (artKey === 'sashimi') {
    // Elegant dark slate sashimi platter
    ctx.fillStyle = '#1E293B';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 8 * s, 32 * s, 22 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = 2 * s;
    ctx.stroke();
    // Fresh green shiso leaf garnish
    ctx.fillStyle = '#22C55E';
    ctx.beginPath();
    ctx.ellipse(cx - 14 * s, cy + 2 * s, 12 * s, 7 * s, -0.35, 0, Math.PI * 2);
    ctx.fill();
    // Assorted glistening sashimi slices (salmon, white flounder, red snapper)
    const slices: Array<{ x: number; y: number; rot: number; fill: string; stripe: string }> = [
      { x: -12, y: 8, rot: -0.2, fill: '#FB7185', stripe: '#FFE4E6' },
      { x: 1, y: 4, rot: 0.05, fill: '#FFF7ED', stripe: '#FDBA74' },
      { x: 14, y: 9, rot: 0.25, fill: '#F97316', stripe: '#FFEDD5' },
      { x: -1, y: 15, rot: -0.05, fill: '#FCA5A5', stripe: '#FEF2F2' },
    ];
    slices.forEach(({ x, y, rot, fill, stripe }) => {
      ctx.save();
      ctx.translate(cx + x * s, cy + y * s);
      ctx.rotate(rot);
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.roundRect(-10 * s, -4.5 * s, 20 * s, 9 * s, 4.5 * s);
      ctx.fill();
      ctx.strokeStyle = stripe;
      ctx.lineWidth = 1.4 * s;
      [-4, 0, 4].forEach((lx) => {
        ctx.beginPath();
        ctx.moveTo(lx * s, -3.5 * s);
        ctx.lineTo((lx - 2) * s, 3.5 * s);
        ctx.stroke();
      });
      ctx.restore();
    });
    // Fresh lemon wedge & wasabi dot
    ctx.fillStyle = '#FACC15';
    ctx.beginPath();
    ctx.arc(cx + 18 * s, cy - 3 * s, 5.5 * s, Math.PI * 0.9, Math.PI * 2.05);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#84CC16';
    ctx.beginPath();
    ctx.arc(cx - 18 * s, cy + 16 * s, 3.8 * s, 0, Math.PI * 2);
    ctx.fill();
  } else if (artKey === 'steakwine') {
    drawSteamWisps(ctx, cx - 8 * s, cy - 34 * s, s * 0.72);
    // Warm white dining plate on left-center
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.ellipse(cx - 5 * s, cy + 12 * s, 26 * s, 17 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#D8B4FE';
    ctx.lineWidth = 2 * s;
    ctx.stroke();
    // Thick seared steak medallion with grill marks & herb butter
    ctx.fillStyle = '#7C2D12';
    ctx.beginPath();
    ctx.ellipse(cx - 6 * s, cy + 11 * s, 18 * s, 11 * s, -0.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#9A3412';
    ctx.beginPath();
    ctx.ellipse(cx - 6 * s, cy + 9.5 * s, 15.5 * s, 9 * s, -0.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#431407';
    ctx.lineWidth = 1.8 * s;
    [-12, -6, 0].forEach((sx) => {
      ctx.beginPath();
      ctx.moveTo(cx + sx * s, cy + 3 * s);
      ctx.lineTo(cx + (sx - 3) * s, cy + 15 * s);
      ctx.stroke();
    });
    // Melting herb butter pat + rosemary leaf
    ctx.fillStyle = '#FEF08A';
    ctx.beginPath();
    ctx.arc(cx - 6 * s, cy + 9 * s, 4 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#16A34A';
    ctx.beginPath();
    ctx.ellipse(cx - 16 * s, cy + 16 * s, 5 * s, 2.2 * s, -0.4, 0, Math.PI * 2);
    ctx.fill();
    // Elegant red wine glass on right
    const wx = cx + 22 * s;
    ctx.strokeStyle = '#6B21A8';
    ctx.lineWidth = 2 * s;
    ctx.beginPath();
    ctx.moveTo(wx, cy + 4 * s);
    ctx.lineTo(wx, cy + 24 * s);
    ctx.moveTo(wx - 7 * s, cy + 24 * s);
    ctx.lineTo(wx + 7 * s, cy + 24 * s);
    ctx.stroke();
    // Wine bowl glass outline + deep ruby red wine fill
    ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
    ctx.beginPath();
    ctx.moveTo(wx - 9 * s, cy - 16 * s);
    ctx.lineTo(wx + 9 * s, cy - 16 * s);
    ctx.quadraticCurveTo(wx + 10 * s, cy + 4 * s, wx, cy + 4 * s);
    ctx.quadraticCurveTo(wx - 10 * s, cy + 4 * s, wx - 9 * s, cy - 16 * s);
    ctx.fill();
    ctx.strokeStyle = '#A855F7';
    ctx.lineWidth = 1.8 * s;
    ctx.stroke();
    ctx.fillStyle = '#9F1239';
    ctx.beginPath();
    ctx.moveTo(wx - 8 * s, cy - 6 * s);
    ctx.lineTo(wx + 8 * s, cy - 6 * s);
    ctx.quadraticCurveTo(wx + 8 * s, cy + 3 * s, wx, cy + 3 * s);
    ctx.quadraticCurveTo(wx - 8 * s, cy + 3 * s, wx - 8 * s, cy - 6 * s);
    ctx.fill();
  } else {
    // Generic warm candidate badge
    ctx.fillStyle = candidate.accentBg || '#3B82F6';
    ctx.beginPath();
    ctx.arc(cx, cy, 24 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `900 ${Math.round(24 * s)}px "Pretendard", "Noto Sans KR", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${candidate.symbolNumber || 1}`, cx, cy + 1 * s);
  }
  ctx.restore();
}

/**
 * Draws a candidate's real photo (imageCrop or imageUrl) onto a Canvas 2D context,
 * automatically falling back to warm custom artwork if the image fails to load.
 */
export async function drawCandidateVisualOnCanvas(
  ctx: CanvasRenderingContext2D,
  candidate: Pick<Candidate, 'id' | 'title' | 'accentBg' | 'symbolNumber' | 'imageUrl' | 'imageCrop'>,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  options?: { radius?: number; circle?: boolean; isCinema?: boolean }
): Promise<boolean> {
  ctx.save();
  ctx.beginPath();
  if (options?.circle) {
    ctx.arc(dx + dw / 2, dy + dh / 2, Math.min(dw, dh) / 2, 0, Math.PI * 2);
  } else if (options?.radius && options.radius > 0) {
    ctx.roundRect(dx, dy, dw, dh, options.radius);
  } else {
    ctx.rect(dx, dy, dw, dh);
  }
  ctx.clip();

  let drewPhoto = false;
  const cleanUrl =
    typeof candidate.imageUrl === 'string' &&
    candidate.imageUrl.trim() &&
    candidate.imageUrl.trim() !== '__deleted__'
      ? candidate.imageUrl.trim()
      : undefined;

  if (cleanUrl) {
    const img = await loadImageCached(cleanUrl);
    if (img) {
      if (options?.isCinema) {
        drawContainRect(ctx, img, 0, 0, img.naturalWidth, img.naturalHeight, dx, dy, dw, dh, '#141722');
      } else {
        drawCoverRect(ctx, img, 0, 0, img.naturalWidth, img.naturalHeight, dx, dy, dw, dh);
      }
      drewPhoto = true;
    }
  }

  if (!drewPhoto && candidate.imageCrop) {
    const img = await loadImageCached(candidate.imageCrop.src);
    if (img) {
      const { sx, sy, sw, sh } = getImageCropRect(
        img.naturalWidth,
        img.naturalHeight,
        candidate.imageCrop
      );
      if (options?.isCinema) {
        drawContainRect(ctx, img, sx, sy, sw, sh, dx, dy, dw, dh, '#141722');
      } else {
        drawCoverRect(ctx, img, sx, sy, sw, sh, dx, dy, dw, dh);
      }
      drewPhoto = true;
    }
  }

  if (!drewPhoto) {
    drawCandidateFallbackArt(ctx, candidate, dx, dy, dw, dh, {
      isCinema: options?.isCinema,
    });
  }

  ctx.restore();
  return drewPhoto;
}

/**
 * Compresses an uploaded image file client-side into a crisp, distortion-free JPEG Data URL.
 * - Default ('classic' | 'winter' | 'photo'): 360x360 square center-cropped ('cover', quality 0.82, zero aspect distortion)
 * - Cinema poster ('cinema'): 320x480 (2:3 vertical) uncropped ('contain' on #141722 matte, quality 0.8)
 */
export function compressImageFileToDataUrl(
  file: File,
  targetWidth = 360,
  quality = 0.82,
  targetHeight = targetWidth,
  fitMode: 'cover' | 'contain' = 'cover',
  matteColor?: string
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('이미지 파일을 읽을 수 없습니다.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('지원하지 않는 이미지 형식입니다.'));
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = targetWidth;
        canvas.height = targetHeight;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('이미지 압축 캔버스를 초기화할 수 없습니다.'));
          return;
        }
        const resolvedMatte = matteColor || (targetHeight > targetWidth ? '#141722' : '#FFFFFF');
        ctx.fillStyle = resolvedMatte;
        ctx.fillRect(0, 0, targetWidth, targetHeight);
        if (fitMode === 'contain') {
          drawContainRect(
            ctx,
            img,
            0,
            0,
            img.naturalWidth,
            img.naturalHeight,
            0,
            0,
            targetWidth,
            targetHeight,
            resolvedMatte
          );
        } else {
          drawCoverRect(ctx, img, 0, 0, img.naturalWidth, img.naturalHeight, 0, 0, targetWidth, targetHeight);
        }
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Extracts the first image File from a ClipboardEvent.clipboardData or DragEvent.dataTransfer.
 * Supports .webp, .jpg, .jpeg, .png, and direct copied web images / screenshots.
 */
export function extractImageFileFromDataTransfer(
  dt: DataTransfer | null | undefined
): File | null {
  if (!dt) return null;

  if (dt.items && dt.items.length > 0) {
    for (let i = 0; i < dt.items.length; i++) {
      const item = dt.items[i];
      if (item.kind === 'file') {
        const file = item.getAsFile();
        if (
          file &&
          (file.type.startsWith('image/') ||
            /\.(webp|jpe?g|png|gif|bmp|avif)$/i.test(file.name || ''))
        ) {
          return file;
        }
      }
    }
  }

  if (dt.files && dt.files.length > 0) {
    for (let i = 0; i < dt.files.length; i++) {
      const file = dt.files[i];
      if (
        file.type.startsWith('image/') ||
        /\.(webp|jpe?g|png|gif|bmp|avif)$/i.test(file.name || '')
      ) {
        return file;
      }
    }
  }

  return null;
}

const STORAGE_KEY_CANDIDATE_POSTERS = 'vps_candidate_posters_v1';

export function getLocalCandidatePostersMap(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(STORAGE_KEY_CANDIDATE_POSTERS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        return parsed as Record<string, string>;
      }
    }
  } catch {
    // ignore
  }
  return {};
}

export function isLocalCandidatePosterDeleted(candidateId: string): boolean {
  if (!candidateId) return false;
  const map = getLocalCandidatePostersMap();
  return map[candidateId] === '__deleted__';
}

export function getLocalCandidatePoster(candidateId: string): string | undefined {
  if (!candidateId) return undefined;
  const map = getLocalCandidatePostersMap();
  const val = map[candidateId];
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim();
  if (!trimmed || trimmed === '__deleted__') return undefined;
  return trimmed;
}

export function saveLocalCandidatePostersForPoll(
  candidates: Array<{ id: string; imageUrl?: string; imageCrop?: unknown; photoDeleted?: boolean }>
): void {
  if (typeof window === 'undefined') return;
  try {
    const map = getLocalCandidatePostersMap();
    for (const c of candidates) {
      if (!c.id) continue;
      const trimmed = typeof c.imageUrl === 'string' ? c.imageUrl.trim() : '';
      if (c.photoDeleted || trimmed === '__deleted__') {
        map[c.id] = '__deleted__';
      } else if (trimmed) {
        map[c.id] = trimmed;
      } else {
        delete map[c.id];
      }
    }
    localStorage.setItem(STORAGE_KEY_CANDIDATE_POSTERS, JSON.stringify(map));
  } catch {
    // ignore quota errors
  }
}

export type CinemaPresetPosterKey =
  | 'possible_love'
  | 'decision_to_leave'
  | 'groundhog_day'
  | 'silver_linings';

const cinemaPresetPosterCache = new Map<CinemaPresetPosterKey, string>();

/**
 * Generates crisp, atmospheric 320x480 (2:3) procedural movie poster artwork Data URLs
 * for the 4 featured cinema club candidates before real poster images are uploaded.
 */
export function getCinemaPresetPosterDataUrl(key: CinemaPresetPosterKey): string {
  if (typeof document === 'undefined') return '';
  const cached = cinemaPresetPosterCache.get(key);
  if (cached) return cached;

  const W = 320;
  const H = 480;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  if (key === 'possible_love') {
    // 1) 가능한 사랑 (2026) — Documentary viewfinder frame + warm twilight amber silhouettes + editorial title
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#16121F');
    sky.addColorStop(0.32, '#4A262A');
    sky.addColorStop(0.58, '#B86236');
    sky.addColorStop(0.74, '#E8A85A');
    sky.addColorStop(0.79, '#23181C');
    sky.addColorStop(1, '#100D14');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    // Warm golden twilight sun glow near horizon
    const sunGlow = ctx.createRadialGradient(W * 0.5, H * 0.67, 8, W * 0.5, H * 0.67, 145);
    sunGlow.addColorStop(0, 'rgba(255, 237, 179, 0.72)');
    sunGlow.addColorStop(0.45, 'rgba(245, 166, 82, 0.28)');
    sunGlow.addColorStop(1, 'rgba(245, 166, 82, 0)');
    ctx.fillStyle = sunGlow;
    ctx.fillRect(0, 0, W, H);

    // Distant twilight hills & foreground ground ridge
    ctx.fillStyle = '#2B1B20';
    ctx.beginPath();
    ctx.moveTo(0, H * 0.72);
    ctx.quadraticCurveTo(W * 0.28, H * 0.68, W * 0.55, H * 0.715);
    ctx.quadraticCurveTo(W * 0.82, H * 0.74, W, H * 0.7);
    ctx.lineTo(W, H);
    ctx.lineTo(0, H);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#141018';
    ctx.fillRect(0, H * 0.74, W, H * 0.26);

    // Two pairs of human silhouettes + documentary tripod camera on horizon (y = H * 0.74)
    const groundY = H * 0.742;
    const drawPersonSilhouette = (px: number, heightPx: number, shoulderW: number) => {
      ctx.fillStyle = '#120E16';
      // Head
      ctx.beginPath();
      ctx.arc(px, groundY - heightPx + 7, 5.5, 0, Math.PI * 2);
      ctx.fill();
      // Coat / Torso
      ctx.beginPath();
      ctx.roundRect(px - shoulderW / 2, groundY - heightPx + 13, shoulderW, heightPx * 0.52, 4);
      ctx.fill();
      // Legs
      ctx.fillRect(px - shoulderW * 0.32, groundY - heightPx * 0.36, 4.2, heightPx * 0.36);
      ctx.fillRect(px + shoulderW * 0.08, groundY - heightPx * 0.36, 4.2, heightPx * 0.36);
    };

    // Left couple
    drawPersonSilhouette(94, 56, 15);
    drawPersonSilhouette(114, 51, 14);

    // Right couple + tripod documentary camera
    drawPersonSilhouette(204, 54, 14.5);
    drawPersonSilhouette(225, 50, 13.5);

    // Tripod & documentary camera silhouette at x=176
    ctx.strokeStyle = '#120E16';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(176, groundY - 31);
    ctx.lineTo(168, groundY);
    ctx.moveTo(176, groundY - 31);
    ctx.lineTo(176, groundY);
    ctx.moveTo(176, groundY - 31);
    ctx.lineTo(184, groundY);
    ctx.stroke();
    ctx.fillStyle = '#120E16';
    ctx.fillRect(169, groundY - 38, 13, 8);
    ctx.fillRect(163, groundY - 36, 6, 4.5);

    // Documentary Camera Viewfinder Frame Brackets & HUD
    const vfLeft = 24;
    const vfTop = 74;
    const vfRight = W - 24;
    const vfBottom = 358;
    const brk = 20;
    ctx.strokeStyle = 'rgba(255, 248, 231, 0.78)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    // Top-left
    ctx.moveTo(vfLeft, vfTop + brk);
    ctx.lineTo(vfLeft, vfTop);
    ctx.lineTo(vfLeft + brk, vfTop);
    // Top-right
    ctx.moveTo(vfRight - brk, vfTop);
    ctx.lineTo(vfRight, vfTop);
    ctx.lineTo(vfRight, vfTop + brk);
    // Bottom-left
    ctx.moveTo(vfLeft, vfBottom - brk);
    ctx.lineTo(vfLeft, vfBottom);
    ctx.lineTo(vfLeft + brk, vfBottom);
    // Bottom-right
    ctx.moveTo(vfRight - brk, vfBottom);
    ctx.lineTo(vfRight, vfBottom);
    ctx.lineTo(vfRight, vfBottom - brk);
    ctx.stroke();

    // Subtle viewfinder center crosshair
    const midY = (vfTop + vfBottom) * 0.5;
    ctx.strokeStyle = 'rgba(255, 248, 231, 0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(W / 2 - 11, midY);
    ctx.lineTo(W / 2 + 11, midY);
    ctx.moveTo(W / 2, midY - 11);
    ctx.lineTo(W / 2, midY + 11);
    ctx.stroke();

    // REC indicator & documentary TC
    ctx.fillStyle = '#EF4444';
    ctx.beginPath();
    ctx.arc(vfLeft + 14, vfTop + 16, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 248, 231, 0.9)';
    ctx.font = '700 10px monospace';
    ctx.textAlign = 'left';
    ctx.fillText('REC', vfLeft + 23, vfTop + 19.5);
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(255, 236, 200, 0.72)';
    ctx.fillText('DOCU · 24FPS', vfRight - 10, vfTop + 19.5);

    // Top Auteur Kicker
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(253, 230, 138, 0.85)';
    ctx.font = '700 10.5px "Pretendard", "Noto Sans KR", sans-serif';
    ctx.fillText('A FILM BY LEE CHANG-DONG', W / 2, 36);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.font = '500 10px "Pretendard", "Noto Sans KR", sans-serif';
    ctx.fillText('전도연 · 설경구 · 조인성 · 조여정', W / 2, 53);

    // Bottom Typography Scrim & Title
    const botScrim = ctx.createLinearGradient(0, 355, 0, H);
    botScrim.addColorStop(0, 'rgba(16, 13, 20, 0)');
    botScrim.addColorStop(0.3, 'rgba(16, 13, 20, 0.92)');
    botScrim.addColorStop(1, '#0E0B12');
    ctx.fillStyle = botScrim;
    ctx.fillRect(0, 355, W, H - 355);

    ctx.fillStyle = '#FFFBEB';
    ctx.font = '900 33px "Pretendard", "Noto Sans KR", serif';
    ctx.fillText('가능한 사랑', W / 2, 412);

    ctx.fillStyle = '#FCD34D';
    ctx.font = '700 12px "Pretendard", "Noto Sans KR", sans-serif';
    ctx.fillText('이창동 감독 · 드라마 (2026)', W / 2, 438);

    ctx.fillStyle = 'rgba(226, 232, 240, 0.62)';
    ctx.font = '600 9.5px "Pretendard", "Noto Sans KR", sans-serif';
    ctx.fillText('POSSIBLE LOVE', W / 2, 457);
  } else if (key === 'decision_to_leave') {
    // 2) 헤어질 결심 (2022) — Misty mountain ridge + deep blue-green crashing sea waves mystery mood
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#091520');
    bg.addColorStop(0.34, '#153448');
    bg.addColorStop(0.62, '#1C4E57');
    bg.addColorStop(1, '#07131C');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Pale moonlit mist glow behind mountain peak
    const mist = ctx.createRadialGradient(W * 0.56, H * 0.34, 10, W * 0.56, H * 0.34, 165);
    mist.addColorStop(0, 'rgba(204, 235, 242, 0.34)');
    mist.addColorStop(0.6, 'rgba(120, 182, 196, 0.12)');
    mist.addColorStop(1, 'rgba(18, 48, 64, 0)');
    ctx.fillStyle = mist;
    ctx.fillRect(0, 0, W, H);

    // Distant misty mountain range 1
    ctx.fillStyle = '#122C3D';
    ctx.beginPath();
    ctx.moveTo(0, 225);
    ctx.lineTo(68, 162);
    ctx.lineTo(132, 194);
    ctx.lineTo(206, 122);
    ctx.lineTo(268, 172);
    ctx.lineTo(W, 148);
    ctx.lineTo(W, 300);
    ctx.lineTo(0, 300);
    ctx.closePath();
    ctx.fill();

    // Drifting fog band between ridges
    const fogBand = ctx.createLinearGradient(0, 175, 0, 245);
    fogBand.addColorStop(0, 'rgba(209, 237, 242, 0)');
    fogBand.addColorStop(0.5, 'rgba(209, 237, 242, 0.22)');
    fogBand.addColorStop(1, 'rgba(209, 237, 242, 0)');
    ctx.fillStyle = fogBand;
    ctx.fillRect(0, 175, W, 70);

    // Dramatic foreground steep cliff / mountain peak
    ctx.fillStyle = '#0B1E2B';
    ctx.beginPath();
    ctx.moveTo(0, 268);
    ctx.lineTo(96, 176);
    ctx.lineTo(154, 184);
    ctx.lineTo(222, 248);
    ctx.lineTo(W, 232);
    ctx.lineTo(W, 330);
    ctx.lineTo(0, 330);
    ctx.closePath();
    ctx.fill();

    // Tiny mysterious figure silhouette standing near the cliff summit
    ctx.fillStyle = '#061119';
    ctx.beginPath();
    ctx.arc(102, 166, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(100, 168.5, 4, 9);

    // Deep blue-teal surging sea waves & lacy white sea-foam curves in lower middle
    const seaGrad = ctx.createLinearGradient(0, 248, 0, 395);
    seaGrad.addColorStop(0, '#164A54');
    seaGrad.addColorStop(0.45, '#0F3847');
    seaGrad.addColorStop(1, '#071722');
    ctx.fillStyle = seaGrad;
    ctx.beginPath();
    ctx.moveTo(0, 262);
    ctx.bezierCurveTo(85, 242, 185, 282, W, 254);
    ctx.lineTo(W, H);
    ctx.lineTo(0, H);
    ctx.closePath();
    ctx.fill();

    // Layered sea-foam crest lines
    const waveCurves = [
      { y: 263, amp: -14, alpha: 0.62, width: 2.2 },
      { y: 292, amp: 16, alpha: 0.48, width: 1.8 },
      { y: 322, amp: -12, alpha: 0.36, width: 1.5 },
      { y: 348, amp: 10, alpha: 0.24, width: 1.2 },
    ];
    waveCurves.forEach((wv) => {
      ctx.strokeStyle = `rgba(224, 247, 250, ${wv.alpha})`;
      ctx.lineWidth = wv.width;
      ctx.beginPath();
      ctx.moveTo(-10, wv.y);
      ctx.bezierCurveTo(
        W * 0.28,
        wv.y + wv.amp,
        W * 0.68,
        wv.y - wv.amp,
        W + 10,
        wv.y + wv.amp * 0.4
      );
      ctx.stroke();
    });

    // Subtle antique gold cinema border
    ctx.strokeStyle = 'rgba(212, 175, 55, 0.46)';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(14, 14, W - 28, H - 28);

    // Top Festival / Cast Header
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(186, 230, 253, 0.85)';
    ctx.font = '700 10px "Pretendard", "Noto Sans KR", sans-serif';
    ctx.fillText('CANNES BEST DIRECTOR · PARK CHAN-WOOK', W / 2, 42);
    ctx.fillStyle = 'rgba(241, 245, 249, 0.72)';
    ctx.font = '500 10.5px "Pretendard", "Noto Sans KR", sans-serif';
    ctx.fillText('박해일 · 탕웨이', W / 2, 60);

    // Bottom Scrim & Title
    const botScrim = ctx.createLinearGradient(0, 345, 0, H);
    botScrim.addColorStop(0, 'rgba(7, 19, 28, 0)');
    botScrim.addColorStop(0.35, 'rgba(7, 19, 28, 0.9)');
    botScrim.addColorStop(1, '#061018');
    ctx.fillStyle = botScrim;
    ctx.fillRect(15, 345, W - 30, H - 360);

    ctx.fillStyle = '#F8FAFC';
    ctx.font = '900 33px "Pretendard", "Noto Sans KR", serif';
    ctx.fillText('헤어질 결심', W / 2, 410);

    ctx.fillStyle = '#67E8F9';
    ctx.font = '700 12px "Pretendard", "Noto Sans KR", sans-serif';
    ctx.fillText('박찬욱 감독 · 미스터리 멜로 (2022)', W / 2, 437);

    ctx.fillStyle = 'rgba(203, 213, 225, 0.6)';
    ctx.font = '600 9.5px "Pretendard", "Noto Sans KR", sans-serif';
    ctx.fillText('DECISION TO LEAVE', W / 2, 456);
  } else if (key === 'groundhog_day') {
    // 3) 사랑의 블랙홀 (1993) — Snowy Punxsutawney winter dawn + iconic 06:00 flip alarm clock & time-loop rings
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#13182E');
    bg.addColorStop(0.38, '#243258');
    bg.addColorStop(0.7, '#3D4C73');
    bg.addColorStop(1, '#121626');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Warm golden morning glow behind the flip clock
    const dawnGlow = ctx.createRadialGradient(W / 2, 182, 12, W / 2, 182, 148);
    dawnGlow.addColorStop(0, 'rgba(251, 191, 36, 0.42)');
    dawnGlow.addColorStop(0.55, 'rgba(245, 158, 11, 0.14)');
    dawnGlow.addColorStop(1, 'rgba(30, 41, 59, 0)');
    ctx.fillStyle = dawnGlow;
    ctx.fillRect(0, 0, W, H);

    // Concentric dashed time-loop clock rings
    [98, 122, 144].forEach((radius, idx) => {
      ctx.save();
      ctx.strokeStyle = `rgba(253, 224, 71, ${0.34 - idx * 0.08})`;
      ctx.lineWidth = 1.4;
      ctx.setLineDash([5, 6]);
      ctx.beginPath();
      ctx.arc(W / 2, 178, radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    });

    // Retro wood-grain bedside flip clock displaying '06:00'
    const clkW = 156;
    const clkH = 74;
    const clkX = (W - clkW) / 2;
    const clkY = 141;

    ctx.fillStyle = '#5C341D';
    ctx.strokeStyle = '#F59E0B';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.roundRect(clkX, clkY, clkW, clkH, 12);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#111827';
    ctx.beginPath();
    ctx.roundRect(clkX + 10, clkY + 10, clkW - 20, clkH - 20, 7);
    ctx.fill();

    // Flip split line
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(clkX + 12, clkY + clkH / 2);
    ctx.lineTo(clkX + clkW - 12, clkY + clkH / 2);
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#FBBF24';
    ctx.font = '900 34px "JetBrains Mono", monospace';
    ctx.fillText('06:00', W / 2, clkY + clkH / 2 + 1);
    ctx.textBaseline = 'alphabetic';

    // Falling snowflakes across winter sky
    ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
    for (let i = 0; i < 28; i++) {
      const sx = 18 + ((i * 47) % (W - 36));
      const sy = 58 + ((i * 61) % 245);
      const sr = 1.3 + (i % 3) * 0.8;
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
    }

    // Cozy snowy small-town street & warm lit windows at lower horizon
    ctx.fillStyle = '#E2E8F0';
    ctx.beginPath();
    ctx.moveTo(0, 326);
    ctx.quadraticCurveTo(W * 0.5, 304, W, 328);
    ctx.lineTo(W, 380);
    ctx.lineTo(0, 380);
    ctx.closePath();
    ctx.fill();

    const houses = [
      { x: 34, w: 38, h: 36 },
      { x: 82, w: 44, h: 46 },
      { x: 138, w: 48, h: 54 },
      { x: 196, w: 42, h: 42 },
      { x: 246, w: 38, h: 34 },
    ];
    houses.forEach((hs) => {
      const baseY = 322;
      ctx.fillStyle = '#1E293B';
      ctx.fillRect(hs.x, baseY - hs.h, hs.w, hs.h);
      // Snowy pitched roof
      ctx.fillStyle = '#F8FAFC';
      ctx.beginPath();
      ctx.moveTo(hs.x - 4, baseY - hs.h);
      ctx.lineTo(hs.x + hs.w / 2, baseY - hs.h - 14);
      ctx.lineTo(hs.x + hs.w + 4, baseY - hs.h);
      ctx.closePath();
      ctx.fill();
      // Warm glowing windows
      ctx.fillStyle = '#FDE047';
      ctx.fillRect(hs.x + 8, baseY - hs.h + 10, 8, 9);
      ctx.fillRect(hs.x + hs.w - 16, baseY - hs.h + 10, 8, 9);
    });

    // Gold inner frame
    ctx.strokeStyle = 'rgba(245, 196, 81, 0.48)';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(14, 14, W - 28, H - 28);

    // Top Header
    ctx.textAlign = 'center';
    ctx.fillStyle = '#FDE68A';
    ctx.font = '700 10px "Pretendard", "Noto Sans KR", sans-serif';
    ctx.fillText('HAROLD RAMIS TIMELESS CLASSIC', W / 2, 42);
    ctx.fillStyle = 'rgba(241, 245, 249, 0.78)';
    ctx.font = '500 10.5px "Pretendard", "Noto Sans KR", sans-serif';
    ctx.fillText('빌 머레이 · 앤디 맥도웰', W / 2, 60);

    // Bottom Scrim & Title
    const botScrim = ctx.createLinearGradient(0, 336, 0, H);
    botScrim.addColorStop(0, 'rgba(18, 22, 38, 0.2)');
    botScrim.addColorStop(0.28, 'rgba(18, 22, 38, 0.94)');
    botScrim.addColorStop(1, '#0F1322');
    ctx.fillStyle = botScrim;
    ctx.fillRect(15, 336, W - 30, H - 351);

    ctx.fillStyle = '#FFFBEB';
    ctx.font = '900 31px "Pretendard", "Noto Sans KR", serif';
    ctx.fillText('사랑의 블랙홀', W / 2, 409);

    ctx.fillStyle = '#FBBF24';
    ctx.font = '700 12px "Pretendard", "Noto Sans KR", sans-serif';
    ctx.fillText('로맨틱 코미디 · 타임루프 (1993)', W / 2, 437);

    ctx.fillStyle = 'rgba(203, 213, 225, 0.65)';
    ctx.font = '600 9.5px "Pretendard", "Noto Sans KR", sans-serif';
    ctx.fillText('GROUNDHOG DAY', W / 2, 456);
  } else {
    // 4) 실버라이닝 플레이북 (2012) — Silver-lined twilight storm clouds + warm ballroom spotlight dance silhouettes
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#141229');
    sky.addColorStop(0.32, '#2A1D54');
    sky.addColorStop(0.62, '#4C2E85');
    sky.addColorStop(0.82, '#1B1530');
    sky.addColorStop(1, '#0F0D1A');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    // Radiant silver-gold rays breaking through parted clouds ("Every cloud has a silver lining")
    const silverBreak = ctx.createRadialGradient(W * 0.5, 134, 8, W * 0.5, 146, 152);
    silverBreak.addColorStop(0, 'rgba(255, 251, 235, 0.92)');
    silverBreak.addColorStop(0.28, 'rgba(253, 230, 138, 0.45)');
    silverBreak.addColorStop(0.62, 'rgba(196, 181, 253, 0.22)');
    silverBreak.addColorStop(1, 'rgba(124, 58, 237, 0)');
    ctx.fillStyle = silverBreak;
    ctx.fillRect(0, 0, W, H);

    // Soft angled spotlight beams from the silver cloud break onto the dance floor
    ctx.save();
    const beamGrad = ctx.createLinearGradient(W / 2, 130, W / 2, 355);
    beamGrad.addColorStop(0, 'rgba(254, 243, 199, 0.36)');
    beamGrad.addColorStop(0.7, 'rgba(216, 180, 254, 0.14)');
    beamGrad.addColorStop(1, 'rgba(216, 180, 254, 0)');
    ctx.fillStyle = beamGrad;
    ctx.beginPath();
    ctx.moveTo(W / 2 - 22, 132);
    ctx.lineTo(W / 2 + 22, 132);
    ctx.lineTo(W / 2 + 96, 354);
    ctx.lineTo(W / 2 - 96, 354);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Dramatic dark indigo clouds with glowing silver-gold edges
    const drawSilverLinedCloud = (cx0: number, cy0: number, rx: number, ry: number) => {
      ctx.save();
      ctx.fillStyle = '#1E1B3A';
      ctx.strokeStyle = 'rgba(254, 249, 195, 0.78)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.ellipse(cx0, cy0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    };
    drawSilverLinedCloud(74, 128, 66, 26);
    drawSilverLinedCloud(248, 128, 68, 26);
    drawSilverLinedCloud(42, 152, 54, 22);
    drawSilverLinedCloud(278, 152, 54, 22);

    // Warm bokeh stage lights in background
    const bokehColors = [
      'rgba(253, 224, 71, 0.32)',
      'rgba(216, 180, 254, 0.28)',
      'rgba(244, 114, 182, 0.24)',
    ];
    for (let i = 0; i < 14; i++) {
      const bx = 28 + ((i * 59) % (W - 56));
      const by = 188 + ((i * 37) % 110);
      const br = 4 + (i % 4) * 2.5;
      ctx.fillStyle = bokehColors[i % bokehColors.length];
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fill();
    }

    // Polished ballroom stage floor reflection
    const stageY = 338;
    const floorGlow = ctx.createRadialGradient(W / 2, stageY, 8, W / 2, stageY, 92);
    floorGlow.addColorStop(0, 'rgba(254, 240, 138, 0.42)');
    floorGlow.addColorStop(1, 'rgba(124, 58, 237, 0)');
    ctx.fillStyle = floorGlow;
    ctx.beginPath();
    ctx.ellipse(W / 2, stageY, 94, 15, 0, 0, Math.PI * 2);
    ctx.fill();

    // Two expressive dance contest partner silhouettes in mid-spin lift pose
    ctx.save();
    ctx.fillStyle = '#120E24';
    ctx.strokeStyle = '#120E24';
    ctx.lineCap = 'round';

    // Left partner (Pat)
    ctx.beginPath();
    ctx.arc(143, stageY - 72, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(136, stageY - 64, 15, 34, 4);
    ctx.fill();
    ctx.lineWidth = 4.8;
    ctx.beginPath();
    ctx.moveTo(140, stageY - 31);
    ctx.lineTo(132, stageY);
    ctx.moveTo(147, stageY - 31);
    ctx.lineTo(153, stageY);
    // Raised dance arm holding partner's hand
    ctx.lineWidth = 3.8;
    ctx.moveTo(148, stageY - 58);
    ctx.lineTo(162, stageY - 82);
    ctx.stroke();

    // Right partner (Tiffany) in flowing dance dress
    ctx.beginPath();
    ctx.arc(178, stageY - 67, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(172, stageY - 59);
    ctx.lineTo(184, stageY - 59);
    ctx.lineTo(194, stageY - 24);
    ctx.lineTo(165, stageY - 24);
    ctx.closePath();
    ctx.fill();
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.moveTo(175, stageY - 25);
    ctx.lineTo(170, stageY);
    ctx.moveTo(182, stageY - 25);
    ctx.lineTo(191, stageY - 4);
    // Graceful raised dance arm meeting at x=162, y=stageY-82
    ctx.lineWidth = 3.5;
    ctx.moveTo(174, stageY - 56);
    ctx.lineTo(162, stageY - 82);
    ctx.moveTo(183, stageY - 55);
    ctx.lineTo(198, stageY - 68);
    ctx.stroke();
    ctx.restore();

    // Subtle poster frame border
    ctx.strokeStyle = 'rgba(216, 180, 254, 0.48)';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(14, 14, W - 28, H - 28);

    // Top Award & Cast Header
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(233, 213, 255, 0.9)';
    ctx.font = '700 9.8px "Pretendard", "Noto Sans KR", sans-serif';
    ctx.fillText('ACADEMY AWARD WINNER · DAVID O. RUSSELL', W / 2, 42);
    ctx.fillStyle = 'rgba(248, 250, 252, 0.8)';
    ctx.font = '500 10.5px "Pretendard", "Noto Sans KR", sans-serif';
    ctx.fillText('브래들리 쿠퍼 · 제니퍼 로렌스', W / 2, 60);

    // Bottom Scrim & Title
    const botScrim = ctx.createLinearGradient(0, 346, 0, H);
    botScrim.addColorStop(0, 'rgba(15, 13, 26, 0.3)');
    botScrim.addColorStop(0.3, 'rgba(15, 13, 26, 0.95)');
    botScrim.addColorStop(1, '#0B0914');
    ctx.fillStyle = botScrim;
    ctx.fillRect(15, 346, W - 30, H - 361);

    ctx.fillStyle = '#FFFBEB';
    ctx.font = '900 26px "Pretendard", "Noto Sans KR", serif';
    ctx.fillText('실버라이닝 플레이북', W / 2, 408);

    ctx.fillStyle = '#D8B4FE';
    ctx.font = '700 11.5px "Pretendard", "Noto Sans KR", sans-serif';
    ctx.fillText('데이비드 O. 러셀 감독 · 로맨스 드라마 (2012)', W / 2, 435);

    ctx.fillStyle = 'rgba(203, 213, 225, 0.65)';
    ctx.font = '600 9.5px "Pretendard", "Noto Sans KR", sans-serif';
    ctx.fillText('SILVER LININGS PLAYBOOK', W / 2, 455);
  }

  const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
  cinemaPresetPosterCache.set(key, dataUrl);
  return dataUrl;
}

