import type { CampaignState, FontPairing, JourneySlide, PaletteConfig } from '../types/campaign';
import {
  GRATITUDE_KICKER,
  GRATITUDE_LINES,
  GRATITUDE_TITLE,
  POETIC_COUPLET_LINE_1,
  POETIC_COUPLET_LINE_2,
} from '../data/presets';

export type VideoAspect = 'story' | 'square' | 'landscape';

export const VIDEO_SPECS: Record<
  VideoAspect,
  { width: number; height: number; label: string; hint: string }
> = {
  story: {
    width: 720,
    height: 1280,
    label: 'Reel / WhatsApp',
    hint: '9:16 vertical · Idéal statut WhatsApp, Reels et TikTok',
  },
  square: {
    width: 720,
    height: 720,
    label: 'Carré 1:1',
    hint: 'Format universel pour publications Instagram et LinkedIn',
  },
  landscape: {
    width: 1280,
    height: 720,
    label: 'Paysage 16:9',
    hint: 'Idéal projection amphithéâtre, YouTube et groupe promo',
  },
};

export interface VideoSceneInfo {
  id: string;
  label: string;
  start: number; // normalized 0..1
  end: number; // normalized 0..1
}

export function getVideoScenes(journeyCount: number): VideoSceneInfo[] {
  if (journeyCount > 0) {
    return [
      { id: 'intro', label: 'Ouverture 106', start: 0, end: 0.10 },
      { id: 'candidate', label: 'Candidat & slogan', start: 0.10, end: 0.21 },
      { id: 'journey', label: 'Parcours & rencontres', start: 0.21, end: 0.64 },
      { id: 'gratitude', label: 'Dette envers la 106', start: 0.64, end: 0.79 },
      { id: 'pillars', label: '3 priorités', start: 0.79, end: 0.90 },
      { id: 'cta', label: 'Vote & QR code', start: 0.90, end: 1.0 },
    ];
  }
  return [
    { id: 'intro', label: 'Ouverture 106', start: 0, end: 0.15 },
    { id: 'candidate', label: 'Candidat & slogan', start: 0.15, end: 0.34 },
    { id: 'gratitude', label: 'Dette envers la 106', start: 0.34, end: 0.56 },
    { id: 'pillars', label: '3 priorités', start: 0.56, end: 0.80 },
    { id: 'cta', label: 'Vote & QR code', start: 0.80, end: 1.0 },
  ];
}

export type DrawableMedia = HTMLImageElement | HTMLCanvasElement;

export interface JourneyAssetItem {
  slide: JourneySlide;
  media: DrawableMedia;
}

export interface VideoAssets {
  primaryImg: DrawableMedia | null;
  secondaryImg: DrawableMedia | null;
  logoImg: HTMLImageElement | null;
  qrCanvas: HTMLCanvasElement | null;
  journeyItems: JourneyAssetItem[];
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function easeOutCubic(t: number): number {
  const x = clamp01(t);
  return 1 - Math.pow(1 - x, 3);
}

function easeInOutSine(t: number): number {
  const x = clamp01(t);
  return -(Math.cos(Math.PI * x) - 1) / 2;
}

function sceneOpacity(progress: number, fadeInFrac = 0.16, fadeOutFrac = 0.14): number {
  if (progress < fadeInFrac) return easeOutCubic(progress / fadeInFrac);
  if (progress > 1 - fadeOutFrac) return easeOutCubic((1 - progress) / fadeOutFrac);
  return 1;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return `rgba(17, 37, 69, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 4
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (current) {
    let tail = current;
    // Append remaining words if we hit maxLines
    const usedCount = lines.join(' ').split(/\s+/).filter(Boolean).length;
    if (lines.length === maxLines - 1 && usedCount + tail.split(/\s+/).length < words.length) {
      tail = words.slice(usedCount).join(' ');
      while (tail.length > 3 && ctx.measureText(`${tail}…`).width > maxWidth) {
        tail = tail.slice(0, -1).trimEnd();
      }
      tail = `${tail}…`;
    }
    lines.push(tail);
  }
  return lines;
}

function getDrawableSize(img: DrawableMedia): { w: number; h: number } {
  if (img instanceof HTMLCanvasElement) {
    return { w: img.width, h: img.height };
  }
  return { w: img.naturalWidth, h: img.naturalHeight };
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: DrawableMedia,
  x: number,
  y: number,
  w: number,
  h: number,
  offsetXPercent: number,
  offsetYPercent: number,
  zoom: number,
  grayscale = false
) {
  const size = getDrawableSize(img);
  const imgRatio = Math.max(1, size.w) / Math.max(1, size.h);
  const boxRatio = w / Math.max(1, h);

  let baseW = w;
  let baseH = h;
  if (imgRatio > boxRatio) {
    baseH = h;
    baseW = h * imgRatio;
  } else {
    baseW = w;
    baseH = w / imgRatio;
  }

  const drawW = baseW * zoom;
  const drawH = baseH * zoom;
  const fx = clamp01(offsetXPercent / 100);
  const fy = clamp01(offsetYPercent / 100);
  const dx = x + (w - drawW) * fx;
  const dy = y + (h - drawH) * fy;

  ctx.save();
  if (grayscale) {
    ctx.filter = 'grayscale(100%) contrast(1.06)';
  }
  ctx.drawImage(img, dx, dy, drawW, drawH);
  ctx.restore();
}

function drawArchPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  shape: 'arch' | 'circle' | 'rect'
) {
  ctx.beginPath();
  if (shape === 'circle') {
    const r = Math.min(w, h) / 2;
    ctx.arc(x + w / 2, y + h / 2, r, 0, Math.PI * 2);
  } else if (shape === 'arch') {
    const r = w / 2;
    const br = 12;
    ctx.moveTo(x, y + r);
    ctx.arc(x + r, y + r, r, Math.PI, 0, false);
    ctx.lineTo(x + w, y + h - br);
    ctx.quadraticCurveTo(x + w, y + h, x + w - br, y + h);
    ctx.lineTo(x + br, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - br);
    ctx.closePath();
  } else {
    const r = 10;
    ctx.roundRect(x, y, w, h, r);
  }
}

function drawEmblem106(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  palette: PaletteConfig,
  font: FontPairing,
  logoImg: HTMLImageElement | null,
  inverted: boolean,
  drawProgress = 1
) {
  if (logoImg && logoImg.naturalWidth > 0) {
    ctx.save();
    ctx.globalAlpha *= easeOutCubic(drawProgress);
    const size = radius * 2;
    const isDefaultCrest = (logoImg.currentSrc || logoImg.src || '').includes('prosmed_106_emblem');
    if (isDefaultCrest) {
      const scale = 1.125;
      const drawSize = size * scale;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.closePath();
      ctx.clip();
      ctx.drawImage(logoImg, cx - drawSize / 2, cy - drawSize / 2, drawSize, drawSize);
    } else {
      ctx.drawImage(logoImg, cx - radius, cy - radius, size, size);
    }
    ctx.restore();
    if (isDefaultCrest) {
      ctx.save();
      ctx.globalAlpha *= easeOutCubic(drawProgress);
      ctx.strokeStyle = 'rgba(212, 175, 95, 0.55)';
      ctx.lineWidth = Math.max(1, radius * 0.035);
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    return;
  }

  const mainFill = inverted ? '#F5F1E8' : palette.primary;
  const ringSweep = Math.PI * 2 * easeOutCubic(drawProgress);
  const s = radius / 58;
  const px = (vx: number) => cx + (vx - 60) * s;
  const py = (vy: number) => cy + (vy - 60) * s;
  const ecgCutColor = inverted ? palette.darkCanvas : palette.surface;

  ctx.save();
  // Outer animated brass seal ring
  ctx.beginPath();
  ctx.arc(cx, cy, 57.5 * s, -Math.PI / 2, -Math.PI / 2 + ringSweep);
  ctx.strokeStyle = palette.accent;
  ctx.lineWidth = Math.max(1.8, 2.1 * s);
  ctx.stroke();

  // Inner concentric ring
  ctx.beginPath();
  ctx.arc(cx, cy, 52.0 * s, -Math.PI / 2, -Math.PI / 2 + ringSweep);
  ctx.strokeStyle = inverted ? 'rgba(245,241,232,0.52)' : hexToRgba(palette.primary, 0.34);
  ctx.lineWidth = Math.max(0.9, 1.1 * s);
  ctx.stroke();

  const textAlpha = clamp01((drawProgress - 0.16) / 0.65);
  ctx.globalAlpha *= textAlpha;

  // Engraved coin-edge beads
  for (let i = 0; i < 36; i++) {
    const a = (i * Math.PI * 2) / 36;
    const isCard = i % 9 === 0;
    ctx.fillStyle = isCard ? palette.accent : mainFill;
    ctx.globalAlpha = textAlpha * (isCard ? 0.95 : inverted ? 0.42 : 0.3);
    ctx.beginPath();
    ctx.arc(
      cx + Math.cos(a) * 54.8 * s,
      cy + Math.sin(a) * 54.8 * s,
      (isCard ? 1.45 : 0.72) * s,
      0,
      Math.PI * 2
    );
    ctx.fill();
  }
  ctx.globalAlpha = textAlpha;

  // Symmetrical laurel branches
  ctx.strokeStyle = palette.accent;
  ctx.lineWidth = Math.max(0.85, 1.2 * s);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(px(34), py(90));
  ctx.bezierCurveTo(px(21), py(79), px(15.5), py(64), px(17), py(48));
  ctx.bezierCurveTo(px(18.2), py(37), px(23), py(28), px(30), py(22));
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(px(86), py(90));
  ctx.bezierCurveTo(px(99), py(79), px(104.5), py(64), px(103), py(48));
  ctx.bezierCurveTo(px(101.8), py(37), px(97), py(28), px(90), py(22));
  ctx.stroke();

  const leafAngles = [144, 159, 174, 189, 204, 219];
  ctx.fillStyle = palette.accent;
  for (const deg of leafAngles) {
    const rad = (deg * Math.PI) / 180;
    const bx = 60 + Math.cos(rad) * 44.5;
    const by = 60 + Math.sin(rad) * 44.5;
    for (const side of [0, 1]) {
      ctx.save();
      ctx.translate(px(side === 0 ? bx : 120 - bx), py(by));
      ctx.rotate(((side === 0 ? deg - 115 : 295 - deg) * Math.PI) / 180);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(3.8 * s, -2.8 * s, 7.6 * s, -2.6 * s, 10.2 * s, 0);
      ctx.bezierCurveTo(7.6 * s, 2.6 * s, 3.8 * s, 2.8 * s, 0, 0);
      ctx.fill();
      ctx.restore();
    }
  }

  // Apex star above heart
  ctx.fillStyle = palette.accent;
  ctx.beginPath();
  ctx.moveTo(px(60), py(13.5));
  ctx.lineTo(px(61.5), py(17.2));
  ctx.lineTo(px(65.2), py(18.7));
  ctx.lineTo(px(61.5), py(20.2));
  ctx.lineTo(px(60), py(23.9));
  ctx.lineTo(px(58.5), py(20.2));
  ctx.lineTo(px(54.8), py(18.7));
  ctx.lineTo(px(58.5), py(17.2));
  ctx.closePath();
  ctx.fill();

  // Sculpted cupped hands cradling the heart
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = mainFill;
  ctx.lineWidth = Math.max(1.4, 2.8 * s);
  ctx.beginPath();
  ctx.moveTo(px(32.5), py(39.5));
  ctx.bezierCurveTo(px(30.4), py(47.6), px(33.4), py(55.8), px(42.6), py(60.4));
  ctx.bezierCurveTo(px(47.8), py(63.0), px(53.5), py(63.4), px(58.2), py(62.6));
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(px(87.5), py(39.5));
  ctx.bezierCurveTo(px(89.6), py(47.6), px(86.6), py(55.8), px(77.4), py(60.4));
  ctx.bezierCurveTo(px(72.2), py(63.0), px(66.5), py(63.4), px(61.8), py(62.6));
  ctx.stroke();

  ctx.strokeStyle = hexToRgba(mainFill, inverted ? 0.65 : 0.55);
  ctx.lineWidth = Math.max(0.85, 1.45 * s);
  ctx.beginPath();
  ctx.moveTo(px(36.6), py(43.2));
  ctx.bezierCurveTo(px(36.2), py(49.4), px(39.5), py(54.8), px(46.5), py(58.0));
  ctx.bezierCurveTo(px(50.0), py(59.6), px(53.4), py(60.0), px(56.2), py(59.6));
  ctx.moveTo(px(83.4), py(43.2));
  ctx.bezierCurveTo(px(83.8), py(49.4), px(80.5), py(54.8), px(73.5), py(58.0));
  ctx.bezierCurveTo(px(70.0), py(59.6), px(66.6), py(60.0), px(63.8), py(59.6));
  ctx.stroke();

  // Central beveled metallic heart
  ctx.fillStyle = palette.accent;
  ctx.beginPath();
  ctx.moveTo(px(60), py(56.2));
  ctx.bezierCurveTo(px(60), py(56.2), px(43.4), py(45.8), px(43.4), py(35.4));
  ctx.bezierCurveTo(px(43.4), py(29.0), px(48.2), py(24.8), px(53.5), py(24.8));
  ctx.bezierCurveTo(px(56.8), py(24.8), px(59.0), py(26.8), px(60), py(29.0));
  ctx.bezierCurveTo(px(61.0), py(26.8), px(63.2), py(24.8), px(66.5), py(24.8));
  ctx.bezierCurveTo(px(71.8), py(24.8), px(76.6), py(29.0), px(76.6), py(35.4));
  ctx.bezierCurveTo(px(76.6), py(45.8), px(60), py(56.2), px(60), py(56.2));
  ctx.closePath();
  ctx.fill();

  // Outer ECG wing lines + nodes
  ctx.strokeStyle = palette.accent;
  ctx.lineWidth = Math.max(0.8, 1.35 * s);
  ctx.beginPath();
  ctx.moveTo(px(27.5), py(39.2));
  ctx.lineTo(px(43.4), py(39.2));
  ctx.moveTo(px(76.6), py(39.2));
  ctx.lineTo(px(92.5), py(39.2));
  ctx.stroke();
  ctx.fillStyle = palette.accent;
  ctx.beginPath();
  ctx.arc(px(27.2), py(39.2), 1.55 * s, 0, Math.PI * 2);
  ctx.arc(px(92.8), py(39.2), 1.55 * s, 0, Math.PI * 2);
  ctx.fill();

  // Precision ECG heartbeat trace across heart
  ctx.strokeStyle = ecgCutColor;
  ctx.lineWidth = Math.max(1.0, 2.15 * s);
  ctx.beginPath();
  ctx.moveTo(px(41.5), py(39.2));
  ctx.lineTo(px(48.2), py(39.2));
  ctx.lineTo(px(51.4), py(34.8));
  ctx.lineTo(px(54.6), py(45.4));
  ctx.lineTo(px(58.6), py(30.2));
  ctx.lineTo(px(62.4), py(44.2));
  ctx.lineTo(px(65.4), py(39.2));
  ctx.lineTo(px(78.5), py(39.2));
  ctx.stroke();
  ctx.restore();

  // Hairline rule & diamond divider
  const ruleY = py(68.5);
  ctx.strokeStyle = palette.accent;
  ctx.lineWidth = Math.max(0.9, 1.15 * s);
  ctx.beginPath();
  ctx.moveTo(px(36), ruleY);
  ctx.lineTo(px(54.2), ruleY);
  ctx.moveTo(px(65.8), ruleY);
  ctx.lineTo(px(84), ruleY);
  ctx.stroke();

  ctx.fillStyle = palette.accent;
  ctx.beginPath();
  ctx.moveTo(px(60), py(65.6));
  ctx.lineTo(px(62.9), ruleY);
  ctx.lineTo(px(60), py(71.4));
  ctx.lineTo(px(57.1), ruleY);
  ctx.closePath();
  ctx.fill();

  // Refined "106" monogram
  ctx.fillStyle = mainFill;
  ctx.font = `700 ${Math.round(26.5 * s)}px ${font.displayFamily}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText('106', cx, py(91.5));

  ctx.restore();
}

function drawOuterFrame(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  color: string,
  margin: number
) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(margin, margin, w - margin * 2, h - margin * 2);
  ctx.restore();
}

function drawLetterSpaced(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  spacing: number,
  align: 'center' | 'left' = 'center'
) {
  const chars = Array.from(text);
  const widths = chars.map((ch) => ctx.measureText(ch).width);
  const totalWidth = widths.reduce((a, b) => a + b, 0) + spacing * Math.max(0, chars.length - 1);

  let cursor = align === 'center' ? x - totalWidth / 2 : x;
  const prevAlign = ctx.textAlign;
  ctx.textAlign = 'left';
  for (let i = 0; i < chars.length; i++) {
    ctx.fillText(chars[i], cursor, y);
    cursor += widths[i] + spacing;
  }
  ctx.textAlign = prevAlign;
}

export function renderCampaignFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  normalizedTime: number,
  state: CampaignState,
  palette: PaletteConfig,
  font: FontPairing,
  assets: VideoAssets,
  customScenes?: VideoSceneInfo[]
): void {
  const t = clamp01(normalizedTime);
  const journeyCount = assets.journeyItems.length;
  const scenes = customScenes && customScenes.length > 0 ? customScenes : getVideoScenes(journeyCount);
  const active =
    scenes.find((s) => t >= s.start && t <= s.end) ?? scenes[scenes.length - 1];
  const sp = clamp01((t - active.start) / Math.max(0.001, active.end - active.start));

  const isPortrait = height > width;
  const isLandscape = width > height;
  const minDim = Math.min(width, height);
  const margin = Math.round(minDim * 0.042);

  // Clean reset
  ctx.save();
  ctx.clearRect(0, 0, width, height);

  // Subtle top brand progress hairline across whole video
  const drawGlobalChrome = (inverted: boolean) => {
    const barColor = palette.accent;
    ctx.fillStyle = inverted ? 'rgba(255,255,255,0.14)' : hexToRgba(palette.primary, 0.12);
    ctx.fillRect(0, 0, width, 6);
    ctx.fillStyle = barColor;
    ctx.fillRect(0, 0, width * t, 6);

    // Subtle footer watermark label (quiet, clean)
    ctx.save();
    ctx.font = `600 ${Math.round(minDim * 0.019)}px ${font.bodyFamily}`;
    ctx.fillStyle = inverted ? 'rgba(248,245,238,0.52)' : hexToRgba(palette.primary, 0.45);
    ctx.textBaseline = 'bottom';
    ctx.textAlign = 'left';
    ctx.fillText(`${state.associationName} · 106`, margin + 10, height - margin - 6);
    ctx.textAlign = 'right';
    ctx.fillText(state.electionDate, width - margin - 10, height - margin - 6);
    ctx.restore();
  };

  // =========================================================================
  // SCENE 1 — OUVERTURE & SCEAU 106
  // =========================================================================
  if (active.id === 'intro') {
    const alpha = sceneOpacity(sp, 0.12, 0.16);
    ctx.fillStyle = palette.darkCanvas;
    ctx.fillRect(0, 0, width, height);

    // Soft radial vignette depth
    const grad = ctx.createRadialGradient(
      width / 2,
      height / 2,
      minDim * 0.08,
      width / 2,
      height / 2,
      Math.max(width, height) * 0.72
    );
    grad.addColorStop(0, hexToRgba(palette.primary, 0.45));
    grad.addColorStop(1, 'rgba(0,0,0,0.28)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    drawOuterFrame(ctx, width, height, hexToRgba(palette.accent, 0.4), margin);

    const emblemR = isPortrait ? 92 : isLandscape ? 78 : 74;
    const emblemY = isPortrait ? height * 0.36 : isLandscape ? height * 0.35 : height * 0.34;
    drawEmblem106(
      ctx,
      width / 2,
      emblemY,
      emblemR * (0.94 + 0.06 * easeOutCubic(sp * 1.4)),
      palette,
      font,
      assets.logoImg,
      true,
      clamp01(sp / 0.55)
    );

    ctx.save();
    ctx.globalAlpha = alpha * easeOutCubic(clamp01((sp - 0.14) / 0.35));
    const lift = (1 - easeOutCubic(clamp01((sp - 0.14) / 0.4))) * 22;

    // Association & 2027 kicker
    ctx.fillStyle = palette.accent;
    ctx.font = `600 ${Math.round(minDim * 0.028)}px ${font.bodyFamily}`;
    ctx.textBaseline = 'middle';
    drawLetterSpaced(
      ctx,
      state.candidateSubtitle.toUpperCase(),
      width / 2,
      emblemY + emblemR + (isPortrait ? 58 : 42) + lift,
      isPortrait ? 2.4 : 2.8,
      'center'
    );

    // Monumental Role Title
    ctx.fillStyle = '#FFFFFF';
    const roleFontSize = isPortrait ? 46 : isLandscape ? 46 : 38;
    ctx.font = `700 ${roleFontSize}px ${font.displayFamily}`;
    ctx.textAlign = 'center';
    const roleLines = wrapLines(ctx, state.roleTitle, width - margin * 4.5, 3);
    const roleStartY =
      emblemY + emblemR + (isPortrait ? 126 : 96) + lift;
    const lineH = roleFontSize * 1.18;
    roleLines.forEach((line, i) => {
      ctx.fillText(line, width / 2, roleStartY + i * lineH);
    });

    // Animated gold hairline below role
    const ruleW = (isPortrait ? 190 : 220) * easeOutCubic(clamp01((sp - 0.25) / 0.4));
    const ruleY = roleStartY + roleLines.length * lineH + 14;
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(width / 2 - ruleW / 2, ruleY);
    ctx.lineTo(width / 2 + ruleW / 2, ruleY);
    ctx.stroke();

    // Poetic couplet matching the heart & hands 106 crest
    const coupletSize = Math.round(minDim * (isPortrait ? 0.026 : 0.025));
    ctx.font = `italic 500 ${coupletSize}px ${font.displayFamily}`;
    ctx.fillStyle = 'rgba(245,241,232,0.9)';
    const cMaxW = width - margin * 3.0;
    const cLines = [
      ...wrapLines(ctx, `« ${POETIC_COUPLET_LINE_1}`, cMaxW, 2),
      ...wrapLines(ctx, `${POETIC_COUPLET_LINE_2} »`, cMaxW, 3),
    ];
    let cY = ruleY + (isPortrait ? 40 : 32);
    cLines.forEach((line) => {
      ctx.fillText(line, width / 2, cY);
      cY += coupletSize * 1.38;
    });
    ctx.restore();

    drawGlobalChrome(true);
    ctx.restore();
    return;
  }

  // =========================================================================
  // SCENE 2 — LE CANDIDAT (Solo Portrait + Name + Slogan)
  // =========================================================================
  if (active.id === 'candidate') {
    const alpha = sceneOpacity(sp, 0.14, 0.14);
    ctx.fillStyle = palette.surface;
    ctx.fillRect(0, 0, width, height);
    drawOuterFrame(ctx, width, height, hexToRgba(palette.primary, 0.16), margin);

    const drift = easeInOutSine(sp);
    const kbZoom = state.photoScale * (1.0 + drift * 0.055);
    const lift = (1 - easeOutCubic(clamp01(sp / 0.35))) * 24;

    ctx.save();
    ctx.globalAlpha = alpha;

    if (isLandscape) {
      // Split landscape: portrait left, identity right
      const pW = width * 0.36;
      const pH = height * 0.68;
      const pX = margin + 52;
      const pY = (height - pH) / 2;

      // Accent offset border
      ctx.save();
      drawArchPath(ctx, pX - 10, pY - 10, pW + 20, pH + 20, state.photoShape);
      ctx.strokeStyle = palette.accent;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();

      if (assets.primaryImg) {
        ctx.save();
        drawArchPath(ctx, pX, pY, pW, pH, state.photoShape);
        ctx.clip();
        drawCoverImage(
          ctx,
          assets.primaryImg,
          pX,
          pY,
          pW,
          pH,
          state.photoOffsetX,
          state.photoOffsetY,
          kbZoom,
          state.photoGrayscale
        );
        ctx.restore();
      }

      const tx = pX + pW + 64;
      const maxTW = width - tx - margin - 40;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';

      ctx.fillStyle = palette.accent;
      ctx.font = `700 18px ${font.bodyFamily}`;
      drawLetterSpaced(ctx, state.promoLabel.toUpperCase(), tx, height * 0.25 + lift, 2.2, 'left');

      ctx.fillStyle = palette.primary;
      ctx.font = `700 66px ${font.displayFamily}`;
      const nameLines = wrapLines(ctx, state.candidateName, maxTW, 2);
      nameLines.forEach((l, i) => ctx.fillText(l, tx, height * 0.31 + i * 74 + lift));

      const afterNameY = height * 0.31 + nameLines.length * 74 + 12 + lift;
      ctx.strokeStyle = palette.accent;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(tx, afterNameY);
      ctx.lineTo(tx + Math.min(180, maxTW) * easeOutCubic(clamp01(sp / 0.45)), afterNameY);
      ctx.stroke();

      ctx.fillStyle = palette.ink;
      ctx.font = `italic 600 32px ${font.displayFamily}`;
      const sloganLines = wrapLines(ctx, `« ${state.slogan} »`, maxTW, 3);
      sloganLines.forEach((l, i) => ctx.fillText(l, tx, afterNameY + 26 + i * 42));

      ctx.fillStyle = palette.muted;
      ctx.font = `400 20px ${font.bodyFamily}`;
      const tagLines = wrapLines(ctx, state.tagline, maxTW, 3);
      tagLines.forEach((l, i) => ctx.fillText(l, tx, afterNameY + 34 + sloganLines.length * 42 + 12 + i * 28));
    } else {
      // Portrait or Square centered editorial layout
      const pW = isPortrait ? width * 0.60 : width * 0.44;
      const pH = state.photoShape === 'circle' ? pW : isPortrait ? height * 0.44 : height * 0.48;
      const pX = (width - pW) / 2;
      const pY = isPortrait ? height * 0.13 : height * 0.10;

      // Top small emblem
      drawEmblem106(
        ctx,
        width / 2,
        isPortrait ? height * 0.075 : height * 0.06,
        isPortrait ? 30 : 22,
        palette,
        font,
        assets.logoImg,
        false,
        1
      );

      // Gold double frame
      ctx.save();
      drawArchPath(ctx, pX - 10, pY - 10, pW + 20, pH + 20, state.photoShape);
      ctx.strokeStyle = palette.accent;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();

      if (assets.primaryImg) {
        ctx.save();
        drawArchPath(ctx, pX, pY, pW, pH, state.photoShape);
        ctx.clip();
        drawCoverImage(
          ctx,
          assets.primaryImg,
          pX,
          pY,
          pW,
          pH,
          state.photoOffsetX,
          state.photoOffsetY,
          kbZoom,
          state.photoGrayscale
        );
        ctx.restore();
      }

      const textTop = pY + pH + (isPortrait ? 52 : 30) + lift;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';

      ctx.fillStyle = palette.accent;
      ctx.font = `700 ${isPortrait ? 18 : 14}px ${font.bodyFamily}`;
      drawLetterSpaced(
        ctx,
        state.candidateSubtitle.toUpperCase(),
        width / 2,
        textTop,
        isPortrait ? 1.8 : 1.4,
        'center'
      );

      ctx.fillStyle = palette.primary;
      const nameSize = isPortrait ? 64 : 44;
      ctx.font = `700 ${nameSize}px ${font.displayFamily}`;
      const nameLines = wrapLines(ctx, state.candidateName, width - margin * 3.5, 2);
      nameLines.forEach((l, i) => ctx.fillText(l, width / 2, textTop + (isPortrait ? 34 : 24) + i * (nameSize * 1.1)));

      const sloganY = textTop + (isPortrait ? 46 : 30) + nameLines.length * (nameSize * 1.1);
      ctx.strokeStyle = palette.accent;
      ctx.lineWidth = 2;
      const rw = isPortrait ? 140 : 100;
      ctx.beginPath();
      ctx.moveTo(width / 2 - rw / 2, sloganY);
      ctx.lineTo(width / 2 + rw / 2, sloganY);
      ctx.stroke();

      ctx.fillStyle = palette.primary;
      const sloganSize = isPortrait ? 32 : 24;
      ctx.font = `italic 600 ${sloganSize}px ${font.displayFamily}`;
      const sLines = wrapLines(ctx, `« ${state.slogan} »`, width - margin * 3.8, 3);
      sLines.forEach((l, i) =>
        ctx.fillText(l, width / 2, sloganY + (isPortrait ? 24 : 14) + i * (sloganSize * 1.28))
      );

      if (isPortrait) {
        ctx.fillStyle = palette.muted;
        ctx.font = `400 22px ${font.bodyFamily}`;
        const tLines = wrapLines(ctx, state.tagline, width - margin * 4.2, 3);
        tLines.forEach((l, i) =>
          ctx.fillText(l, width / 2, sloganY + 42 + sLines.length * (sloganSize * 1.28) + i * 32)
        );
      }
    }

    ctx.restore();
    drawGlobalChrome(false);
    ctx.restore();
    return;
  }

  // =========================================================================
  // SCENE 3 : PARCOURS, RENCONTRES & LEÇONS (Multi-photo storytelling montage)
  // =========================================================================
  if (active.id === 'journey' && journeyCount > 0) {
    ctx.fillStyle = palette.darkCanvas;
    ctx.fillRect(0, 0, width, height);

    const overallAlpha = sceneOpacity(sp, 0.03, 0.035);
    const totalSlides = journeyCount;
    const exactIdx = sp * totalSlides;
    const curIdx = Math.min(totalSlides - 1, Math.floor(exactIdx));
    const localP = clamp01(exactIdx - curIdx);
    const fadeFrac = 0.22; // smooth crossfade blend between consecutive photos

    const drawSlidePhoto = (index: number, slideProgress: number, layerAlpha: number) => {
      const item = assets.journeyItems[index];
      if (!item || layerAlpha <= 0.001) return;
      const { slide, media } = item;
      const dir = index % 2 === 0 ? 1 : -1;
      const drift = easeInOutSine(slideProgress);
      const panX = clamp01((slide.offsetX + dir * (drift - 0.5) * 7) / 100) * 100;
      const panY = clamp01((slide.offsetY - (drift - 0.5) * 4) / 100) * 100;
      const kbZoom = slide.zoom * (1.0 + drift * 0.075);

      ctx.save();
      ctx.globalAlpha = overallAlpha * layerAlpha;

      if (isLandscape) {
        // Framed widescreen documentary feel: blurred backdrop + sharp centered frame
        drawCoverImage(ctx, media, 0, 0, width, height, 50, 50, 1.18, false);
        ctx.fillStyle = hexToRgba(palette.darkCanvas, 0.72);
        ctx.fillRect(0, 0, width, height);

        const frameH = height * 0.74;
        const frameW = Math.min(width * 0.50, frameH * 0.92);
        const frameX = margin + 44;
        const frameY = (height - frameH) / 2 - 8;

        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,0.45)';
        ctx.shadowBlur = 32;
        ctx.fillStyle = '#0B1320';
        ctx.fillRect(frameX - 6, frameY - 6, frameW + 12, frameH + 12);
        ctx.restore();

        ctx.save();
        ctx.beginPath();
        ctx.rect(frameX, frameY, frameW, frameH);
        ctx.clip();
        drawCoverImage(
          ctx,
          media,
          frameX,
          frameY,
          frameW,
          frameH,
          panX,
          panY,
          kbZoom,
          state.photoGrayscale
        );
        ctx.restore();

        ctx.strokeStyle = hexToRgba(palette.accent, 0.75);
        ctx.lineWidth = 2;
        ctx.strokeRect(frameX - 6, frameY - 6, frameW + 12, frameH + 12);
      } else {
        drawCoverImage(ctx, media, 0, 0, width, height, panX, panY, kbZoom, state.photoGrayscale);
      }

      ctx.restore();
    };

    const currentItem = assets.journeyItems[curIdx];
    const hasPrev = curIdx > 0;
    if (hasPrev && localP < fadeFrac) {
      const blend = easeInOutSine(localP / fadeFrac);
      drawSlidePhoto(curIdx - 1, 1.0, 1.0);
      drawSlidePhoto(curIdx, localP, blend);
    } else {
      drawSlidePhoto(curIdx, localP, 1.0);
    }

    // Contrast scrims for sharp editorial text legibility
    ctx.save();
    ctx.globalAlpha = overallAlpha;
    if (!isLandscape) {
      const scrim = ctx.createLinearGradient(0, 0, 0, height);
      scrim.addColorStop(0, hexToRgba(palette.darkCanvas, 0.62));
      scrim.addColorStop(0.24, hexToRgba(palette.darkCanvas, 0.08));
      scrim.addColorStop(0.50, hexToRgba(palette.darkCanvas, 0.16));
      scrim.addColorStop(0.72, hexToRgba(palette.darkCanvas, 0.74));
      scrim.addColorStop(1, hexToRgba(palette.darkCanvas, 0.96));
      ctx.fillStyle = scrim;
      ctx.fillRect(0, 0, width, height);
    }

    drawOuterFrame(ctx, width, height, hexToRgba(palette.accent, 0.45), margin);

    // Top chapter counter & story header
    const counterText = `${String(curIdx + 1).padStart(2, '0')} / ${String(totalSlides).padStart(2, '0')}`;
    ctx.textBaseline = 'top';
    ctx.fillStyle = palette.accent;
    ctx.font = `700 ${isPortrait ? 19 : isLandscape ? 17 : 15}px ${font.bodyFamily}`;
    drawLetterSpaced(
      ctx,
      'PARCOURS & RENCONTRES',
      margin + (isPortrait ? 28 : 32),
      margin + (isPortrait ? 26 : 22),
      2.2,
      'left'
    );

    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(248,245,238,0.88)';
    ctx.font = `600 ${isPortrait ? 19 : isLandscape ? 18 : 15}px ${font.bodyFamily}`;
    ctx.fillText(counterText, width - margin - (isPortrait ? 28 : 32), margin + (isPortrait ? 26 : 22));

    // Animated text entry for each slide
    const textEase = easeOutCubic(clamp01(localP / 0.28));
    const textFadeOut = localP > 0.88 ? easeOutCubic((1 - localP) / 0.12) : 1;
    const textAlpha = textEase * textFadeOut;
    const lift = (1 - textEase) * 18;

    ctx.save();
    ctx.globalAlpha = overallAlpha * textAlpha;

    if (isLandscape) {
      const frameH = height * 0.74;
      const frameW = Math.min(width * 0.50, frameH * 0.92);
      const tx = margin + 44 + frameW + 58;
      const maxTW = width - tx - margin - 40;
      const cy = height * 0.46 + lift;

      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';

      ctx.fillStyle = palette.accent;
      ctx.font = `700 16px ${font.bodyFamily}`;
      drawLetterSpaced(
        ctx,
        `CHAPITRE ${String(curIdx + 1).padStart(2, '0')} · ${currentItem.slide.chapter.toUpperCase()}`,
        tx,
        cy - 122,
        2.0,
        'left'
      );

      ctx.fillStyle = '#FFFFFF';
      ctx.font = `700 44px ${font.displayFamily}`;
      const titleLines = wrapLines(ctx, currentItem.slide.title, maxTW, 2);
      titleLines.forEach((l, i) => ctx.fillText(l, tx, cy - 86 + i * 50));

      const afterTitleY = cy - 86 + titleLines.length * 50 + 18;
      ctx.strokeStyle = palette.accent;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(tx, afterTitleY);
      ctx.lineTo(tx + 96, afterTitleY);
      ctx.stroke();

      ctx.fillStyle = 'rgba(248,245,238,0.94)';
      ctx.font = `400 23px ${font.bodyFamily}`;
      const storyLines = wrapLines(ctx, currentItem.slide.story, maxTW, 4);
      storyLines.forEach((l, i) => ctx.fillText(l, tx, afterTitleY + 24 + i * 32));

      const lessonY = afterTitleY + 24 + storyLines.length * 32 + 24;
      ctx.fillStyle = palette.accent;
      ctx.font = `italic 600 21px ${font.displayFamily}`;
      const lessonLines = wrapLines(ctx, currentItem.slide.lesson, maxTW, 3);
      lessonLines.forEach((l, i) => ctx.fillText(l, tx, lessonY + i * 28));
    } else {
      const basePad = margin + (isPortrait ? 32 : 28);
      const maxW = width - basePad * 2;
      const pipRowY = height - margin - (isPortrait ? 52 : 40);
      const bottomAnchor = pipRowY - (isPortrait ? 32 : 22) + lift;

      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';

      const lessonFontSize = isPortrait ? 23 : 16;
      ctx.fillStyle = palette.accent;
      ctx.font = `italic 600 ${lessonFontSize}px ${font.displayFamily}`;
      const lessonLines = wrapLines(ctx, currentItem.slide.lesson, maxW, 2);
      lessonLines
        .slice()
        .reverse()
        .forEach((line, idx) => {
          ctx.fillText(line, basePad, bottomAnchor - idx * (lessonFontSize * 1.32));
        });

      const storyBottom = bottomAnchor - lessonLines.length * (lessonFontSize * 1.32) - (isPortrait ? 14 : 10);
      const storyFontSize = isPortrait ? 24 : 16;
      ctx.fillStyle = 'rgba(248,245,238,0.92)';
      ctx.font = `400 ${storyFontSize}px ${font.bodyFamily}`;
      const storyLines = wrapLines(ctx, currentItem.slide.story, maxW, 3);
      storyLines
        .slice()
        .reverse()
        .forEach((line, idx) => {
          ctx.fillText(line, basePad, storyBottom - idx * (storyFontSize * 1.36));
        });

      const ruleY = storyBottom - storyLines.length * (storyFontSize * 1.36) - (isPortrait ? 16 : 10);
      ctx.strokeStyle = palette.accent;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(basePad, ruleY);
      ctx.lineTo(basePad + (isPortrait ? 86 : 64), ruleY);
      ctx.stroke();

      const titleBottom = ruleY - (isPortrait ? 18 : 12);
      const titleFontSize = isPortrait ? 44 : 28;
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `700 ${titleFontSize}px ${font.displayFamily}`;
      const titleLines = wrapLines(ctx, currentItem.slide.title, maxW, 2);
      titleLines
        .slice()
        .reverse()
        .forEach((line, idx) => {
          ctx.fillText(line, basePad, titleBottom - idx * (titleFontSize * 1.15));
        });

      const kickerY = titleBottom - titleLines.length * (titleFontSize * 1.15) - (isPortrait ? 14 : 8);
      ctx.fillStyle = palette.accent;
      ctx.font = `700 ${isPortrait ? 18 : 13}px ${font.bodyFamily}`;
      drawLetterSpaced(
        ctx,
        `CHAPITRE ${String(curIdx + 1).padStart(2, '0')} · ${currentItem.slide.chapter.toUpperCase()}`,
        basePad,
        kickerY,
        2.0,
        'left'
      );
    }

    ctx.restore();

    // Subtle horizontal chapter progress pips
    const pipW = isLandscape ? 32 : isPortrait ? 34 : 26;
    const pipGap = 8;
    const totalPipW = totalSlides * pipW + (totalSlides - 1) * pipGap;
    const pipStartX = isLandscape ? (width - totalPipW) / 2 : margin + (isPortrait ? 32 : 28);
    const pipY = height - margin - (isPortrait ? 48 : 38);
    const maxAvailPipW = width - margin * 2 - 64;
    const scalePip = totalPipW > maxAvailPipW ? maxAvailPipW / totalPipW : 1;
    const effPipW = pipW * scalePip;
    const effGap = pipGap * scalePip;
    const effTotalW = totalSlides * effPipW + (totalSlides - 1) * effGap;
    const sx = isLandscape ? (width - effTotalW) / 2 : pipStartX;

    for (let i = 0; i < totalSlides; i++) {
      const px = sx + i * (effPipW + effGap);
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.fillRect(px, pipY, effPipW, 3);
      if (i < curIdx) {
        ctx.fillStyle = palette.accent;
        ctx.fillRect(px, pipY, effPipW, 3);
      } else if (i === curIdx) {
        ctx.fillStyle = palette.accent;
        ctx.fillRect(px, pipY, effPipW * localP, 3);
      }
    }

    ctx.restore();
    drawGlobalChrome(true);
    ctx.restore();
    return;
  }

  // =========================================================================
  // SCENE 4 : UNE DETTE ENVERS LA 106 (Poetic gratitude & restitution scene)
  // =========================================================================
  if (active.id === 'gratitude') {
    const alpha = sceneOpacity(sp, 0.12, 0.12);
    ctx.fillStyle = palette.darkCanvas;
    ctx.fillRect(0, 0, width, height);

    // Warm golden ambient glow in center
    const glow = ctx.createRadialGradient(
      width / 2,
      height * 0.44,
      minDim * 0.04,
      width / 2,
      height * 0.44,
      Math.max(width, height) * 0.68
    );
    glow.addColorStop(0, hexToRgba(palette.accent, 0.18));
    glow.addColorStop(0.55, hexToRgba(palette.primary, 0.35));
    glow.addColorStop(1, 'rgba(0,0,0,0.32)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);

    drawOuterFrame(ctx, width, height, hexToRgba(palette.accent, 0.44), margin);

    ctx.save();
    ctx.globalAlpha = alpha;

    const emblemR = isPortrait ? 44 : isLandscape ? 38 : 34;
    const emblemY = isPortrait ? height * 0.15 : isLandscape ? height * 0.15 : height * 0.14;
    drawEmblem106(
      ctx,
      width / 2,
      emblemY,
      emblemR,
      palette,
      font,
      assets.logoImg,
      true,
      clamp01(sp / 0.32)
    );

    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';

    ctx.fillStyle = palette.accent;
    ctx.font = `700 ${isPortrait ? 18 : isLandscape ? 16 : 14}px ${font.bodyFamily}`;
    drawLetterSpaced(
      ctx,
      GRATITUDE_KICKER,
      width / 2,
      emblemY + emblemR + (isPortrait ? 32 : 20),
      2.6,
      'center'
    );

    const titleSize = isPortrait ? 46 : isLandscape ? 46 : 34;
    const titleY = emblemY + emblemR + (isPortrait ? 72 : 52);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 ${titleSize}px ${font.displayFamily}`;
    ctx.fillText(GRATITUDE_TITLE, width / 2, titleY);

    const ruleY = titleY + titleSize + (isPortrait ? 20 : 14);
    const ruleW = (isPortrait ? 140 : 160) * easeOutCubic(clamp01((sp - 0.08) / 0.28));
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(width / 2 - ruleW / 2, ruleY);
    ctx.lineTo(width / 2 + ruleW / 2, ruleY);
    ctx.stroke();

    // Progressive poetic lines with heartfelt crescendo on final two verses
    const maxLineW = width - margin * (isPortrait ? 3.8 : isLandscape ? 7.0 : 3.6);
    const bodyStartY = ruleY + (isPortrait ? 46 : isLandscape ? 32 : 28);
    let cursorY = bodyStartY;

    GRATITUDE_LINES.forEach((verse, idx) => {
      const startAt = 0.08 + idx * 0.095;
      const vp = clamp01((sp - startAt) / 0.22);
      const eased = easeOutCubic(vp);
      const isFinalPair = idx >= GRATITUDE_LINES.length - 2;
      const vSize = isFinalPair
        ? isPortrait
          ? 34
          : isLandscape
            ? 32
            : 23
        : isPortrait
          ? 27
          : isLandscape
            ? 25
            : 19;

      ctx.save();
      ctx.globalAlpha = alpha * eased;
      ctx.font = isFinalPair
        ? `italic 600 ${vSize}px ${font.displayFamily}`
        : `italic 400 ${vSize}px ${font.displayFamily}`;
      ctx.fillStyle = isFinalPair ? palette.accent : 'rgba(248,245,238,0.92)';

      if (idx === GRATITUDE_LINES.length - 2) {
        cursorY += isPortrait ? 26 : 16;
      }

      const lines = wrapLines(ctx, verse, maxLineW, 2);
      const yLift = (1 - eased) * 14;
      lines.forEach((line) => {
        ctx.fillText(line, width / 2, cursorY + yLift);
        cursorY += vSize * 1.42;
      });
      cursorY += isPortrait ? 12 : 6;
      ctx.restore();
    });

    // Subtle signature attribution at bottom
    const sigAlpha = easeOutCubic(clamp01((sp - 0.62) / 0.22));
    ctx.save();
    ctx.globalAlpha = alpha * sigAlpha;
    ctx.fillStyle = 'rgba(248,245,238,0.75)';
    ctx.font = `600 ${isPortrait ? 18 : 15}px ${font.bodyFamily}`;
    drawLetterSpaced(
      ctx,
      state.candidateName.toUpperCase(),
      width / 2,
      height - margin - (isPortrait ? 92 : 64),
      2.4,
      'center'
    );
    ctx.restore();

    ctx.restore();
    drawGlobalChrome(true);
    ctx.restore();
    return;
  }

  // =========================================================================
  // SCENE 4 — NOS 3 PRIORITÉS (Sequential reveal)
  // =========================================================================
  if (active.id === 'pillars') {
    const alpha = sceneOpacity(sp, 0.14, 0.14);
    ctx.fillStyle = palette.surface;
    ctx.fillRect(0, 0, width, height);
    drawOuterFrame(ctx, width, height, hexToRgba(palette.primary, 0.16), margin);

    ctx.save();
    ctx.globalAlpha = alpha;

    const padX = margin + (isPortrait ? 44 : 56);
    const topY = isPortrait ? height * 0.12 : height * 0.13;

    ctx.fillStyle = palette.accent;
    ctx.font = `700 ${isPortrait ? 18 : 15}px ${font.bodyFamily}`;
    ctx.textBaseline = 'top';
    drawLetterSpaced(
      ctx,
      `PRIORITÉS · ${state.associationName} 2027`,
      width / 2,
      topY,
      2.4,
      'center'
    );

    ctx.fillStyle = palette.primary;
    const titleSize = isPortrait ? 46 : isLandscape ? 44 : 34;
    ctx.font = `700 ${titleSize}px ${font.displayFamily}`;
    ctx.textAlign = 'center';
    ctx.fillText('Trois axes concrets', width / 2, topY + (isPortrait ? 38 : 30));

    const pillars = state.pillars.slice(0, 3);
    const contentTop = topY + (isPortrait ? 142 : isLandscape ? 116 : 108);

    if (isLandscape) {
      const gap = 40;
      const cardW = (width - padX * 2 - gap * (pillars.length - 1)) / pillars.length;
      pillars.forEach((pillar, idx) => {
        const localP = clamp01((sp - idx * 0.16) / 0.34);
        const eased = easeOutCubic(localP);
        const px = padX + idx * (cardW + gap);
        const py = contentTop + (1 - eased) * 28;

        ctx.save();
        ctx.globalAlpha = alpha * eased;

        ctx.fillStyle = palette.accent;
        ctx.font = `700 54px ${font.displayFamily}`;
        ctx.textAlign = 'left';
        ctx.fillText(pillar.number, px, py);

        ctx.strokeStyle = hexToRgba(palette.accent, 0.7);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(px, py + 70);
        ctx.lineTo(px + Math.min(84, cardW * 0.45), py + 70);
        ctx.stroke();

        ctx.fillStyle = palette.primary;
        ctx.font = `700 28px ${font.displayFamily}`;
        const tLines = wrapLines(ctx, pillar.title, cardW, 2);
        tLines.forEach((l, li) => ctx.fillText(l, px, py + 94 + li * 34));

        ctx.fillStyle = palette.muted;
        ctx.font = `400 20px ${font.bodyFamily}`;
        const sLines = wrapLines(ctx, pillar.summary, cardW, 4);
        sLines.forEach((l, li) =>
          ctx.fillText(l, px, py + 108 + tLines.length * 34 + li * 28)
        );
        ctx.restore();
      });
    } else {
      const slotH = isPortrait ? 235 : 148;
      const maxW = width - padX * 2;
      pillars.forEach((pillar, idx) => {
        const localP = clamp01((sp - idx * 0.16) / 0.34);
        const eased = easeOutCubic(localP);
        const py = contentTop + idx * slotH + (1 - eased) * 26;

        ctx.save();
        ctx.globalAlpha = alpha * eased;

        if (idx > 0) {
          ctx.strokeStyle = hexToRgba(palette.primary, 0.14);
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(padX, py - (isPortrait ? 32 : 20));
          ctx.lineTo(width - padX, py - (isPortrait ? 32 : 20));
          ctx.stroke();
        }

        ctx.fillStyle = palette.accent;
        const numSize = isPortrait ? 52 : 36;
        ctx.font = `700 ${numSize}px ${font.displayFamily}`;
        ctx.textAlign = 'left';
        ctx.fillText(pillar.number, padX, py);

        const bodyX = padX + (isPortrait ? 86 : 62);
        const bodyW = maxW - (isPortrait ? 86 : 62);

        ctx.fillStyle = palette.primary;
        const ptSize = isPortrait ? 30 : 22;
        ctx.font = `700 ${ptSize}px ${font.displayFamily}`;
        ctx.fillText(pillar.title, bodyX, py + (isPortrait ? 6 : 2));

        ctx.fillStyle = palette.muted;
        const psSize = isPortrait ? 22 : 16;
        ctx.font = `400 ${psSize}px ${font.bodyFamily}`;
        const lines = wrapLines(ctx, pillar.summary, bodyW, 3);
        lines.forEach((l, li) =>
          ctx.fillText(l, bodyX, py + (isPortrait ? 52 : 36) + li * (psSize * 1.4))
        );

        ctx.restore();
      });
    }

    ctx.restore();
    drawGlobalChrome(false);
    ctx.restore();
    return;
  }

  // =========================================================================
  // SCENE 5 — CLÔTURE, VOTE & QR CODE
  // =========================================================================
  const alpha = sceneOpacity(sp, 0.16, 0.08);
  ctx.fillStyle = palette.darkCanvas;
  ctx.fillRect(0, 0, width, height);
  drawOuterFrame(ctx, width, height, hexToRgba(palette.accent, 0.42), margin);

  ctx.save();
  ctx.globalAlpha = alpha;
  const lift = (1 - easeOutCubic(clamp01(sp / 0.35))) * 20;

  if (isLandscape) {
    // Left text + emblem, right crisp QR code card
    const leftX = margin + 78;
    const qrBox = 286;
    const qrX = width - margin - 78 - qrBox;
    const qrY = (height - qrBox) / 2 - 14;

    drawEmblem106(ctx, leftX + 48, height * 0.28, 48, palette, font, assets.logoImg, true, 1);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 50px ${font.displayFamily}`;
    const vLines = wrapLines(ctx, state.voteCallout, qrX - leftX - 48, 2);
    vLines.forEach((l, i) => ctx.fillText(l, leftX, height * 0.42 + i * 58 + lift));

    const metaY = height * 0.42 + vLines.length * 58 + 20 + lift;
    ctx.fillStyle = palette.accent;
    ctx.font = `600 24px ${font.bodyFamily}`;
    ctx.fillText(state.candidateName, leftX, metaY);

    ctx.fillStyle = 'rgba(248,245,238,0.78)';
    ctx.font = `400 20px ${font.bodyFamily}`;
    ctx.fillText(`${state.roleTitle}`, leftX, metaY + 34);
    ctx.fillText(`${state.electionDate} · ${state.contactHandle}`, leftX, metaY + 64);

    // Ivory QR card
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(qrX - 18, qrY - 18, qrBox + 36, qrBox + 76);
    if (assets.qrCanvas) {
      ctx.drawImage(assets.qrCanvas, qrX, qrY, qrBox, qrBox);
    }
    ctx.fillStyle = palette.primary;
    ctx.font = `700 17px ${font.bodyFamily}`;
    ctx.textAlign = 'center';
    drawLetterSpaced(ctx, state.qrLabel.toUpperCase(), qrX + qrBox / 2, qrY + qrBox + 28, 1.4, 'center');
  } else {
    const emblemR = isPortrait ? 58 : 42;
    const emblemY = isPortrait ? height * 0.16 : height * 0.14;
    drawEmblem106(ctx, width / 2, emblemY, emblemR, palette, font, assets.logoImg, true, 1);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = palette.accent;
    ctx.font = `600 ${isPortrait ? 18 : 14}px ${font.bodyFamily}`;
    drawLetterSpaced(
      ctx,
      state.candidateSubtitle.toUpperCase(),
      width / 2,
      emblemY + emblemR + (isPortrait ? 28 : 18),
      1.8,
      'center'
    );

    ctx.fillStyle = '#FFFFFF';
    const vcSize = isPortrait ? 48 : 34;
    ctx.font = `700 ${vcSize}px ${font.displayFamily}`;
    const vLines = wrapLines(ctx, state.voteCallout, width - margin * 3.8, 2);
    const vcY = emblemY + emblemR + (isPortrait ? 72 : 48) + lift;
    vLines.forEach((l, i) => ctx.fillText(l, width / 2, vcY + i * (vcSize * 1.15)));

    // Crisp QR code block
    const qrSize = isPortrait ? 280 : 196;
    const qrX = (width - qrSize) / 2;
    const qrY = vcY + vLines.length * (vcSize * 1.15) + (isPortrait ? 64 : 36);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(qrX - 18, qrY - 18, qrSize + 36, qrSize + (isPortrait ? 74 : 58));
    if (assets.qrCanvas) {
      ctx.drawImage(assets.qrCanvas, qrX, qrY, qrSize, qrSize);
    }
    ctx.fillStyle = palette.primary;
    ctx.font = `700 ${isPortrait ? 16 : 13}px ${font.bodyFamily}`;
    drawLetterSpaced(
      ctx,
      state.qrLabel.toUpperCase(),
      width / 2,
      qrY + qrSize + (isPortrait ? 24 : 16),
      1.4,
      'center'
    );

    // Bottom contact signature
    const sigY = qrY + qrSize + (isPortrait ? 102 : 68);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 ${isPortrait ? 32 : 24}px ${font.displayFamily}`;
    ctx.fillText(state.candidateName, width / 2, sigY);

    ctx.fillStyle = 'rgba(248,245,238,0.82)';
    ctx.font = `400 ${isPortrait ? 20 : 15}px ${font.bodyFamily}`;
    ctx.fillText(`${state.contactHandle} · ${state.electionDate}`, width / 2, sigY + (isPortrait ? 44 : 32));
  }

  ctx.restore();
  drawGlobalChrome(true);
  ctx.restore();
}
