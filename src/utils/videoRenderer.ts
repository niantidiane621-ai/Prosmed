import type {
  CampaignState,
  FontPairing,
  JourneySlide,
  OpeningSlide,
  PaletteConfig,
} from '../types/campaign';
import {
  EXTERNAL_RELATIONS_VITRINE_QUOTE,
  GRATITUDE_KICKER,
  GRATITUDE_LINES,
  GRATITUDE_TITLE,
  OBJECTIVES_CLOSING_SLOGAN,
  PARTNERS_INTRO,
  POETIC_COUPLET_LINE_1,
  POETIC_COUPLET_LINE_2,
  TOP_CAMPAIGN_MOTTO,
} from '../data/presets';

export type VideoAspect = 'story' | 'square' | 'landscape';

/** Fraction of opening_106 dedicated to the 7 animated Promotion 106 photos (rest = live "106!" video) */
export const OPENING_PHOTO_SPLIT = 0.62;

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

export type VideoSegmentMode = 'opening' | 'main' | 'full';

export type VideoWeightPreset = 'eco' | 'balanced' | 'hd';

export interface VideoWeightConfig {
  id: VideoWeightPreset;
  label: string;
  hint: string;
  scale: number;
  fps: number;
  videoBps: number;
  audioBps: number;
}

export const VIDEO_WEIGHT_PRESETS: Record<VideoWeightPreset, VideoWeightConfig> = {
  eco: {
    id: 'eco',
    label: 'Ultra-léger',
    hint: 'WhatsApp rapide · Mo minimum',
    scale: 0.65,
    fps: 24,
    videoBps: 800_000,
    audioBps: 80_000,
  },
  balanced: {
    id: 'balanced',
    label: 'Léger HD',
    hint: 'Recommandé · Net et léger',
    scale: 0.75,
    fps: 25,
    videoBps: 1_150_000,
    audioBps: 96_000,
  },
  hd: {
    id: 'hd',
    label: 'HD Projection',
    hint: 'Haute définition · Plus lourd',
    scale: 1.0,
    fps: 30,
    videoBps: 2_200_000,
    audioBps: 128_000,
  },
};

export function getExportDimensions(
  aspect: VideoAspect,
  preset: VideoWeightPreset
): { width: number; height: number } {
  const base = VIDEO_SPECS[aspect];
  const scale = VIDEO_WEIGHT_PRESETS[preset].scale;
  // Round to nearest even dimension for H.264 / VP9 codec compatibility
  const width = Math.max(320, Math.round((base.width * scale) / 2) * 2);
  const height = Math.max(320, Math.round((base.height * scale) / 2) * 2);
  return { width, height };
}

export function estimateVideoSizeMb(
  durationSec: number,
  preset: VideoWeightPreset
): number {
  const cfg = VIDEO_WEIGHT_PRESETS[preset];
  const totalBps = cfg.videoBps + cfg.audioBps;
  const rawMb = (totalBps * Math.max(1, durationSec) * 1.04) / (8 * 1024 * 1024);
  return Math.max(0.5, Number(rawMb.toFixed(1)));
}

export interface VideoSceneInfo {
  id: string;
  label: string;
  start: number; // normalized 0..1
  end: number; // normalized 0..1
}

export function getVideoScenes(journeyCount: number, hasOpening = true): VideoSceneInfo[] {
  if (hasOpening) {
    if (journeyCount > 0) {
      return [
        { id: 'opening_106', label: 'Section d’ouverture · La 106', start: 0, end: 0.25 },
        { id: 'intro', label: 'Ouverture PROSMED', start: 0.25, end: 0.33 },
        { id: 'candidate', label: 'Candidat & vision', start: 0.33, end: 0.415 },
        { id: 'journey', label: 'Parcours & rencontres', start: 0.415, end: 0.675 },
        { id: 'gratitude', label: 'Dette envers la 106', start: 0.675, end: 0.765 },
        { id: 'pillars', label: '3 priorités', start: 0.765, end: 0.835 },
        { id: 'objectives', label: 'Nos objectifs', start: 0.835, end: 0.9 },
        { id: 'partners', label: 'Partenaires', start: 0.9, end: 0.95 },
        { id: 'cta', label: 'Vote & QR code', start: 0.95, end: 1.0 },
      ];
    }
    return [
      { id: 'opening_106', label: 'Section d’ouverture · La 106', start: 0, end: 0.28 },
      { id: 'intro', label: 'Ouverture PROSMED', start: 0.28, end: 0.38 },
      { id: 'candidate', label: 'Candidat & vision', start: 0.38, end: 0.49 },
      { id: 'gratitude', label: 'Dette envers la 106', start: 0.49, end: 0.61 },
      { id: 'pillars', label: '3 priorités', start: 0.61, end: 0.72 },
      { id: 'objectives', label: 'Nos objectifs', start: 0.72, end: 0.82 },
      { id: 'partners', label: 'Partenaires', start: 0.82, end: 0.91 },
      { id: 'cta', label: 'Vote & QR code', start: 0.91, end: 1.0 },
    ];
  }

  if (journeyCount > 0) {
    return [
      { id: 'intro', label: 'Ouverture 106', start: 0, end: 0.085 },
      { id: 'candidate', label: 'Candidat & vision', start: 0.085, end: 0.19 },
      { id: 'journey', label: 'Parcours & rencontres', start: 0.19, end: 0.56 },
      { id: 'gratitude', label: 'Dette envers la 106', start: 0.56, end: 0.68 },
      { id: 'pillars', label: '3 priorités', start: 0.68, end: 0.775 },
      { id: 'objectives', label: 'Nos objectifs', start: 0.775, end: 0.865 },
      { id: 'partners', label: 'Partenaires', start: 0.865, end: 0.935 },
      { id: 'cta', label: 'Vote & QR code', start: 0.935, end: 1.0 },
    ];
  }
  return [
    { id: 'intro', label: 'Ouverture 106', start: 0, end: 0.125 },
    { id: 'candidate', label: 'Candidat & vision', start: 0.125, end: 0.27 },
    { id: 'gratitude', label: 'Dette envers la 106', start: 0.27, end: 0.43 },
    { id: 'pillars', label: '3 priorités', start: 0.43, end: 0.585 },
    { id: 'objectives', label: 'Nos objectifs', start: 0.585, end: 0.745 },
    { id: 'partners', label: 'Partenaires', start: 0.745, end: 0.885 },
    { id: 'cta', label: 'Vote & QR code', start: 0.885, end: 1.0 },
  ];
}

export type DrawableMedia = HTMLImageElement | HTMLCanvasElement | HTMLVideoElement;

export interface JourneyAssetItem {
  slide: JourneySlide;
  media: DrawableMedia;
}

export interface OpeningAssetItem {
  slide: OpeningSlide;
  media: DrawableMedia;
}

export interface VideoAssets {
  primaryImg: DrawableMedia | null;
  secondaryImg: DrawableMedia | null;
  logoImg: HTMLImageElement | null;
  qrCanvas: HTMLCanvasElement | null;
  journeyItems: JourneyAssetItem[];
  openingItems?: OpeningAssetItem[];
  openingVideoEl?: HTMLVideoElement | null;
  openingVideoPoster?: DrawableMedia | null;
  openingPhotoSplit?: number;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function easeOutCubic(t: number): number {
  const x = clamp01(t);
  return 1 - Math.pow(1 - x, 3);
}

function easeOutQuart(t: number): number {
  const x = clamp01(t);
  return 1 - Math.pow(1 - x, 4);
}

function easeInOutSine(t: number): number {
  const x = clamp01(t);
  return -(Math.cos(Math.PI * x) - 1) / 2;
}

function sceneOpacity(progress: number, fadeInFrac = 0.11, fadeOutFrac = 0.1): number {
  if (progress < fadeInFrac) return easeInOutSine(progress / fadeInFrac);
  if (progress > 1 - fadeOutFrac) return easeInOutSine((1 - progress) / fadeOutFrac);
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

/**
 * Brightens the palette accent into a warm, luminous champagne-gold on dark surfaces
 * so text remains effortlessly readable (WCAG AAA) on both desktop and small mobile screens.
 */
function lightenHex(hex: string, mixWhite = 0.36): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return '#E8C67A';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const nr = Math.round(r + (255 - r) * mixWhite);
  const ng = Math.round(g + (246 - g) * mixWhite);
  const nb = Math.round(b + (220 - b) * mixWhite);
  return `rgb(${nr}, ${ng}, ${nb})`;
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 6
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
  if (img instanceof HTMLVideoElement) {
    return { w: img.videoWidth || 1280, h: img.videoHeight || 720 };
  }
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

/**
 * Soft drifting champagne-gold bokeh particles for calm, prestige cinematic atmosphere.
 * Uses deterministic trigonometry so frame seeking and video export stay 100% jitter-free.
 */
function drawAmbientBokeh(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  globalTime: number,
  accent: string,
  isDark: boolean,
  count = 16
) {
  const minDim = Math.min(w, h);
  ctx.save();
  for (let i = 0; i < count; i++) {
    const seed = (i + 1) * 1.6180339;
    const baseX = ((Math.sin(seed * 12.9898) * 43758.5453) % 1 + 1) % 1;
    const baseY = ((Math.sin(seed * 78.233) * 29758.1234) % 1 + 1) % 1;
    const speed = 0.08 + (i % 5) * 0.025;
    const driftY = (baseY - globalTime * speed * 1.45 + 2) % 1;
    const driftX = baseX + Math.sin(globalTime * Math.PI * 2 * (0.4 + (i % 3) * 0.25) + seed * 5) * 0.035;

    const px = driftX * w;
    const py = driftY * h;
    const radius = minDim * (0.014 + (i % 4) * 0.013);
    const pulse = 0.55 + 0.45 * Math.sin(globalTime * Math.PI * 4 + i * 1.7);
    const peakAlpha = (isDark ? 0.14 : 0.065) * pulse;

    const g = ctx.createRadialGradient(px, py, 0, px, py, radius);
    g.addColorStop(0, hexToRgba(accent, peakAlpha));
    g.addColorStop(0.55, hexToRgba(accent, peakAlpha * 0.35));
    g.addColorStop(1, hexToRgba(accent, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(px, py, radius, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Wide, silky diagonal gallery light sheen gliding gently across the background.
 */
function drawAmbientLightSweep(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  phase: number,
  accent: string,
  isDark: boolean
) {
  ctx.save();
  const sweepPos = -0.35 + (phase % 1) * 1.7;
  const cx = w * sweepPos;
  const bandW = Math.max(w, h) * 0.48;
  const g = ctx.createLinearGradient(cx - bandW, 0, cx + bandW, h);
  const peak = isDark ? 0.065 : 0.045;
  g.addColorStop(0, hexToRgba(accent, 0));
  g.addColorStop(0.45, hexToRgba(accent, peak * 0.45));
  g.addColorStop(0.5, isDark ? `rgba(255, 245, 224, ${peak})` : hexToRgba(accent, peak));
  g.addColorStop(0.55, hexToRgba(accent, peak * 0.45));
  g.addColorStop(1, hexToRgba(accent, 0));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

/**
 * Horizontal editorial gold divider with a soft moving champagne light glint.
 */
function drawGoldGlintRule(
  ctx: CanvasRenderingContext2D,
  x1: number,
  x2: number,
  y: number,
  accent: string,
  phase: number,
  lineWidth = 2
) {
  const len = Math.abs(x2 - x1);
  if (len < 2) return;
  const left = Math.min(x1, x2);
  const right = Math.max(x1, x2);
  const glintPos = clamp01((phase * 1.4) % 1.35);

  ctx.save();
  const grad = ctx.createLinearGradient(left, y, right, y);
  grad.addColorStop(0, hexToRgba(accent, 0.25));
  grad.addColorStop(clamp01(glintPos - 0.18), accent);
  grad.addColorStop(clamp01(glintPos), '#FFF7E4');
  grad.addColorStop(clamp01(glintPos + 0.18), accent);
  grad.addColorStop(1, hexToRgba(accent, 0.25));

  ctx.strokeStyle = grad;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(left, y);
  ctx.lineTo(right, y);
  ctx.stroke();
  ctx.restore();
}

/**
 * Architectural museum frame with refined animated corner brackets.
 */
function drawOuterFrame(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  color: string,
  margin: number,
  accentColor?: string,
  cornerProgress = 1
) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.4;
  ctx.strokeRect(margin, margin, w - margin * 2, h - margin * 2);

  if (accentColor) {
    const arm = Math.round(Math.min(w, h) * 0.032) * easeOutQuart(cornerProgress);
    if (arm > 2) {
      ctx.strokeStyle = accentColor;
      ctx.lineWidth = 2.2;
      const x0 = margin;
      const y0 = margin;
      const x1 = w - margin;
      const y1 = h - margin;

      ctx.beginPath();
      // Top-left
      ctx.moveTo(x0, y0 + arm);
      ctx.lineTo(x0, y0);
      ctx.lineTo(x0 + arm, y0);
      // Top-right
      ctx.moveTo(x1 - arm, y0);
      ctx.lineTo(x1, y0);
      ctx.lineTo(x1, y0 + arm);
      // Bottom-left
      ctx.moveTo(x0, y1 - arm);
      ctx.lineTo(x0, y1);
      ctx.lineTo(x0 + arm, y1);
      // Bottom-right
      ctx.moveTo(x1 - arm, y1);
      ctx.lineTo(x1, y1);
      ctx.lineTo(x1, y1 - arm);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/**
 * Velvety silk dissolve veil at the very entry and exit of a scene,
 * preventing any harsh flash between dark navy and ivory scenes.
 */
function drawSceneTransitionVeil(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  sp: number,
  darkCanvas: string,
  accent: string,
  fadeInFrac = 0.085,
  fadeOutFrac = 0.085
) {
  let veil = 0;
  if (sp < fadeInFrac) {
    veil = 1 - easeInOutSine(sp / fadeInFrac);
  } else if (sp > 1 - fadeOutFrac) {
    veil = 1 - easeInOutSine((1 - sp) / fadeOutFrac);
  }
  if (veil <= 0.004) return;

  ctx.save();
  ctx.fillStyle = hexToRgba(darkCanvas, veil * 0.88);
  ctx.fillRect(0, 0, w, h);

  // Delicate champagne horizontal shimmer at mid-transition
  const glowAlpha = Math.sin(veil * Math.PI) * 0.14;
  if (glowAlpha > 0.004) {
    const rg = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.max(w, h) * 0.55);
    rg.addColorStop(0, hexToRgba(accent, glowAlpha));
    rg.addColorStop(1, hexToRgba(accent, 0));
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.restore();
}

/**
 * Draws an elevated ivory/white card with calm editorial depth shadow and crisp hairline border.
 */
function drawEditorialCard(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  primary: string,
  accent: string,
  accentSide: 'left' | 'top' = 'left',
  radius = 6
) {
  ctx.save();
  ctx.shadowColor = hexToRgba(primary, 0.09);
  ctx.shadowBlur = 22;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 8;
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.strokeStyle = hexToRgba(primary, 0.11);
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.stroke();

  // Accent bar clipped cleanly to card corners
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.clip();
  ctx.fillStyle = accent;
  if (accentSide === 'left') {
    ctx.fillRect(x, y, 5.5, h);
  } else {
    ctx.fillRect(x, y, w, 4.5);
  }
  ctx.restore();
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
  // Subtle luminous halo behind emblem on dark scenes
  if (inverted) {
    ctx.save();
    const haloAlpha = 0.24 * easeOutCubic(drawProgress);
    const halo = ctx.createRadialGradient(cx, cy, radius * 0.4, cx, cy, radius * 2.1);
    halo.addColorStop(0, hexToRgba(palette.accent, haloAlpha));
    halo.addColorStop(0.55, hexToRgba(palette.accent, haloAlpha * 0.28));
    halo.addColorStop(1, hexToRgba(palette.accent, 0));
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(cx, cy, radius * 2.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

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
      ctx.strokeStyle = 'rgba(232, 198, 122, 0.72)';
      ctx.lineWidth = Math.max(1.2, radius * 0.036);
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
  ctx.beginPath();
  ctx.arc(cx, cy, 57.5 * s, -Math.PI / 2, -Math.PI / 2 + ringSweep);
  ctx.strokeStyle = palette.accent;
  ctx.lineWidth = Math.max(1.8, 2.1 * s);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, 52.0 * s, -Math.PI / 2, -Math.PI / 2 + ringSweep);
  ctx.strokeStyle = inverted ? 'rgba(245,241,232,0.52)' : hexToRgba(palette.primary, 0.34);
  ctx.lineWidth = Math.max(0.9, 1.1 * s);
  ctx.stroke();

  const textAlpha = clamp01((drawProgress - 0.16) / 0.65);
  ctx.globalAlpha *= textAlpha;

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

  ctx.fillStyle = mainFill;
  ctx.font = `700 ${Math.round(26.5 * s)}px ${font.displayFamily}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText('106', cx, py(91.5));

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
  const margin = Math.round(minDim * 0.04);
  const brightGold = lightenHex(palette.accent, 0.34);
  const safeBottom = height - margin - Math.round(minDim * 0.042) - 10;

  ctx.save();
  ctx.clearRect(0, 0, width, height);

  // Subtle top brand progress hairline with warm luminous leading tip
  const drawGlobalChrome = (inverted: boolean) => {
    const barH = 5;
    ctx.fillStyle = inverted ? 'rgba(255,255,255,0.14)' : hexToRgba(palette.primary, 0.11);
    ctx.fillRect(0, 0, width, barH);

    const fillW = width * t;
    const barGrad = ctx.createLinearGradient(0, 0, Math.max(12, fillW), 0);
    barGrad.addColorStop(0, palette.accent);
    barGrad.addColorStop(0.85, brightGold);
    barGrad.addColorStop(1, '#FFF7E2');
    ctx.fillStyle = barGrad;
    ctx.fillRect(0, 0, fillW, barH);

    if (fillW > 8) {
      const tipGlow = ctx.createRadialGradient(fillW, barH / 2, 0, fillW, barH / 2, 16);
      tipGlow.addColorStop(0, 'rgba(255, 248, 228, 0.85)');
      tipGlow.addColorStop(1, 'rgba(255, 248, 228, 0)');
      ctx.fillStyle = tipGlow;
      ctx.beginPath();
      ctx.arc(fillW, barH / 2, 16, 0, Math.PI * 2);
      ctx.fill();
    }

    // Quiet, clean footer watermark
    ctx.save();
    ctx.font = `600 ${Math.round(minDim * 0.0185)}px ${font.bodyFamily}`;
    ctx.fillStyle = inverted ? 'rgba(248,245,238,0.62)' : hexToRgba(palette.primary, 0.5);
    ctx.textBaseline = 'bottom';
    ctx.textAlign = 'left';
    ctx.fillText(`${state.associationName} · 106`, margin + 12, height - margin - 6);
    ctx.textAlign = 'right';
    ctx.fillText(state.electionDate, width - margin - 12, height - margin - 6);
    ctx.restore();
  };

  // =========================================================================
  // SCENE 0 — SECTION D’OUVERTURE · PROMOTION 106 (7 photos animées + vidéo live)
  // =========================================================================
  if (active.id === 'opening_106') {
    const openingItems = assets.openingItems ?? [];
    const totalPhotos = openingItems.length;
    const hasVideo = Boolean(assets.openingVideoEl || assets.openingVideoPoster);
    const photoSplit = hasVideo ? (assets.openingPhotoSplit ?? OPENING_PHOTO_SPLIT) : 1.0;
    const inVideoPhase = hasVideo && sp >= photoSplit;

    ctx.fillStyle = palette.darkCanvas;
    ctx.fillRect(0, 0, width, height);

    const overallAlpha = sceneOpacity(sp, 0.035, 0.045);

    // Resolve active visual media for ambient backdrop & main cinema frame
    const photoPhaseP = clamp01(sp / Math.max(0.01, photoSplit));
    const exactPhotoIdx = photoPhaseP * Math.max(1, totalPhotos);
    const curPhotoIdx = Math.min(Math.max(0, totalPhotos - 1), Math.floor(exactPhotoIdx));
    const localPhotoP = clamp01(exactPhotoIdx - curPhotoIdx);
    const videoPhaseP = inVideoPhase
      ? clamp01((sp - photoSplit) / Math.max(0.01, 1 - photoSplit))
      : 0;

    const liveVideoReady =
      assets.openingVideoEl &&
      assets.openingVideoEl.readyState >= 2 &&
      assets.openingVideoEl.videoWidth > 0;
    const videoDrawable: DrawableMedia | null = liveVideoReady
      ? assets.openingVideoEl!
      : assets.openingVideoPoster ?? null;

    const drawOpeningMediaBox = (
      media: DrawableMedia,
      bx: number,
      by: number,
      bw: number,
      bh: number,
      ox: number,
      oy: number,
      zoom: number,
      layerAlpha: number,
      radius = 12
    ) => {
      if (layerAlpha <= 0.002) return;
      ctx.save();
      ctx.globalAlpha = overallAlpha * layerAlpha;
      if (radius > 0) {
        ctx.beginPath();
        ctx.roundRect(bx, by, bw, bh, radius);
        ctx.clip();
      }
      drawCoverImage(ctx, media, bx, by, bw, bh, ox, oy, zoom, false);
      ctx.restore();
    };

    // Determine main cinema stage geometry (keeps every classmate in group photos 100% visible!)
    let stageX = 0;
    let stageY = 0;
    let stageW = width;
    let stageH = height;
    let stageRadius = 0;

    if (!isLandscape) {
      const sidePad = margin + (isPortrait ? 18 : 16);
      stageW = width - sidePad * 2;
      stageH = isPortrait ? Math.round(stageW * 0.76) : Math.round(stageW * 0.56);
      stageX = sidePad;
      stageY = isPortrait ? Math.round(height * 0.245) : Math.round(height * 0.195);
      stageRadius = 12;
    }

    // 1. Atmospheric full-bleed ambient backdrop (soft dark-tinted echo on portrait/square)
    const backdropMedia: DrawableMedia | null = inVideoPhase
      ? videoDrawable
      : openingItems[curPhotoIdx]?.media ?? videoDrawable;

    if (!isLandscape && backdropMedia) {
      ctx.save();
      ctx.globalAlpha = overallAlpha * 0.26;
      drawCoverImage(ctx, backdropMedia, 0, 0, width, height, 50, 45, 1.24, false);
      ctx.restore();

      const bgScrim = ctx.createRadialGradient(
        width / 2,
        stageY + stageH * 0.5,
        minDim * 0.08,
        width / 2,
        height * 0.5,
        Math.max(width, height) * 0.78
      );
      bgScrim.addColorStop(0, hexToRgba(palette.accent, 0.12));
      bgScrim.addColorStop(0.55, hexToRgba(palette.darkCanvas, 0.74));
      bgScrim.addColorStop(1, hexToRgba(palette.darkCanvas, 0.95));
      ctx.fillStyle = bgScrim;
      ctx.fillRect(0, 0, width, height);
    }

    // 2. Cinema stage drop shadow & dark frame plate (portrait & square)
    if (!isLandscape) {
      ctx.save();
      ctx.globalAlpha = overallAlpha;
      ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
      ctx.shadowBlur = 38;
      ctx.shadowOffsetY = 14;
      ctx.fillStyle = '#071121';
      ctx.beginPath();
      ctx.roundRect(stageX - 6, stageY - 6, stageW + 12, stageH + 12, stageRadius + 4);
      ctx.fill();
      ctx.restore();
    }

    // 3. Draw animated photos or crossfade smoothly into the live "106!" video
    const crossFadeFrac = 0.26;
    if (!inVideoPhase && totalPhotos > 0) {
      const renderPhotoAt = (idx: number, prog: number, lAlpha: number) => {
        const item = openingItems[idx];
        if (!item) return;
        const dir = idx % 2 === 0 ? 1 : -1;
        const drift = easeInOutSine(prog);
        const panX = clamp01((item.slide.offsetX + dir * (drift - 0.5) * 5.5) / 100) * 100;
        const panY = clamp01((item.slide.offsetY - (drift - 0.5) * 3.5) / 100) * 100;
        const kbZoom = item.slide.zoom * (1.0 + drift * 0.065);
        drawOpeningMediaBox(
          item.media,
          stageX,
          stageY,
          stageW,
          stageH,
          panX,
          panY,
          kbZoom,
          lAlpha,
          stageRadius
        );
      };

      if (curPhotoIdx > 0 && localPhotoP < crossFadeFrac) {
        const blend = easeInOutSine(localPhotoP / crossFadeFrac);
        renderPhotoAt(curPhotoIdx - 1, 1.0, 1.0);
        renderPhotoAt(curPhotoIdx, localPhotoP, blend);
      } else {
        renderPhotoAt(curPhotoIdx, localPhotoP, 1.0);
      }
    } else if (videoDrawable) {
      // Silky dissolve from last photo into the live chanting video
      const videoEntryBlend = easeInOutSine(clamp01(videoPhaseP / 0.1));
      if (videoEntryBlend < 0.99 && totalPhotos > 0) {
        const lastItem = openingItems[totalPhotos - 1];
        if (lastItem) {
          drawOpeningMediaBox(
            lastItem.media,
            stageX,
            stageY,
            stageW,
            stageH,
            lastItem.slide.offsetX,
            lastItem.slide.offsetY,
            lastItem.slide.zoom * 1.06,
            1.0,
            stageRadius
          );
        }
      }
      const gentleLiveZoom = 1.01 + easeInOutSine(videoPhaseP) * 0.035;
      drawOpeningMediaBox(
        videoDrawable,
        stageX,
        stageY,
        stageW,
        stageH,
        50,
        46,
        gentleLiveZoom,
        videoEntryBlend,
        stageRadius
      );
    }

    // 4. Stage cinema lighting & rim polish
    if (isLandscape) {
      const scrim = ctx.createLinearGradient(0, 0, 0, height);
      scrim.addColorStop(0, hexToRgba(palette.darkCanvas, 0.58));
      scrim.addColorStop(0.22, hexToRgba(palette.darkCanvas, 0.05));
      scrim.addColorStop(0.66, hexToRgba(palette.darkCanvas, 0.12));
      scrim.addColorStop(1, hexToRgba(palette.darkCanvas, 0.86));
      ctx.fillStyle = scrim;
      ctx.fillRect(0, 0, width, height);
    } else {
      // Subtle gold gallery rim around the floating cinema screen
      ctx.save();
      ctx.globalAlpha = overallAlpha;
      ctx.strokeStyle = hexToRgba(brightGold, inVideoPhase ? 0.88 : 0.68);
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.roundRect(stageX - 6, stageY - 6, stageW + 12, stageH + 12, stageRadius + 4);
      ctx.stroke();

      // Soft bottom warmth inside stage for polished cinema feel
      const stageShade = ctx.createLinearGradient(0, stageY + stageH * 0.68, 0, stageY + stageH);
      stageShade.addColorStop(0, 'rgba(8, 17, 34, 0)');
      stageShade.addColorStop(1, 'rgba(8, 17, 34, 0.34)');
      ctx.fillStyle = stageShade;
      ctx.beginPath();
      ctx.roundRect(stageX, stageY, stageW, stageH, stageRadius);
      ctx.fill();
      ctx.restore();
    }

    drawAmbientLightSweep(ctx, width, height, sp * 1.1, palette.accent, true);
    drawAmbientBokeh(ctx, width, height, t * 2.4, brightGold, true, 14);
    drawOuterFrame(
      ctx,
      width,
      height,
      hexToRgba(brightGold, 0.36),
      margin,
      hexToRgba(brightGold, 0.88),
      clamp01(sp / 0.14)
    );

    // 5. Top Opening Prestige Header
    ctx.save();
    ctx.globalAlpha = overallAlpha;
    if (!isLandscape) {
      const crestR = isPortrait ? 38 : 24;
      const crestY = margin + (isPortrait ? 58 : 34);
      drawEmblem106(
        ctx,
        width / 2,
        crestY,
        crestR,
        palette,
        font,
        assets.logoImg,
        true,
        clamp01(sp / 0.12)
      );

      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillStyle = brightGold;
      ctx.font = `700 ${isPortrait ? 17 : 12.5}px ${font.bodyFamily}`;
      drawLetterSpaced(
        ctx,
        'SECTION D’OUVERTURE · PROMOTION 106',
        width / 2,
        crestY + crestR + (isPortrait ? 18 : 10),
        2.1,
        'center'
      );

      const titleY = crestY + crestR + (isPortrait ? 44 : 28);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `700 ${isPortrait ? 36 : 24}px ${font.displayFamily}`;
      ctx.fillText('L’âme de la 106', width / 2, titleY);

      const ruleY = titleY + (isPortrait ? 46 : 30);
      drawGoldGlintRule(
        ctx,
        width / 2 - (isPortrait ? 84 : 62),
        width / 2 + (isPortrait ? 84 : 62),
        ruleY,
        brightGold,
        sp * 2.2,
        2
      );
    } else {
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.6)';
      ctx.shadowBlur = 10;
      ctx.textBaseline = 'top';
      ctx.fillStyle = brightGold;
      ctx.font = `700 17px ${font.bodyFamily}`;
      drawLetterSpaced(
        ctx,
        'SECTION D’OUVERTURE · PROMOTION 106',
        margin + 30,
        margin + 22,
        2.2,
        'left'
      );
      ctx.restore();
    }

    // 6. Live Sound Waveform Indicator during the "106! 106!" video moment
    if (inVideoPhase) {
      const liveAlpha = easeOutQuart(clamp01(videoPhaseP / 0.14));
      ctx.save();
      ctx.globalAlpha = overallAlpha * liveAlpha;
      const badgeW = isPortrait ? 236 : isLandscape ? 234 : 204;
      const badgeH = isPortrait ? 38 : 32;
      const badgeX = isLandscape
        ? width - margin - 26 - badgeW
        : stageX + stageW - badgeW - 14;
      const badgeY = isLandscape ? margin + 18 : stageY + 14;

      ctx.fillStyle = 'rgba(9, 19, 36, 0.82)';
      ctx.beginPath();
      ctx.roundRect(badgeX, badgeY, badgeW, badgeH, 6);
      ctx.fill();
      ctx.strokeStyle = hexToRgba(brightGold, 0.72);
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // 5 gently dancing live equalizer bars
      const barBaseX = badgeX + 14;
      const barMidY = badgeY + badgeH / 2;
      for (let b = 0; b < 5; b++) {
        const wave = 0.35 + 0.65 * Math.abs(Math.sin(videoPhaseP * Math.PI * 16 + b * 1.15));
        const bh = (isPortrait ? 16 : 13) * wave;
        ctx.fillStyle = brightGold;
        ctx.beginPath();
        ctx.roundRect(barBaseX + b * 6, barMidY - bh / 2, 3.2, bh, 1.5);
        ctx.fill();
      }

      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `700 ${isPortrait ? 13 : 11.5}px ${font.bodyFamily}`;
      drawLetterSpaced(ctx, 'SON LIVE · 106 !', barBaseX + 38, barMidY + 0.5, 1.4, 'left');
      ctx.restore();
    }

    // 7. Frosted Editorial Caption Card + Segmented Opening Progress Strip
    const activeBadge = inVideoPhase
      ? 'SON LIVE · LA 106 EN CHŒUR'
      : openingItems[curPhotoIdx]?.slide.badge ?? 'PROMOTION 106';
    const activeCaption = inVideoPhase
      ? '« 106 ! 106 ! » — L’énergie et la fierté de toute une promotion.'
      : openingItems[curPhotoIdx]?.slide.caption ?? 'La plus belle page de notre promo.';

    const capPhase = inVideoPhase ? videoPhaseP : localPhotoP;
    const capEase = easeOutQuart(clamp01(capPhase / 0.22));
    const capFadeOut = !inVideoPhase && capPhase > 0.88 ? easeInOutSine((1 - capPhase) / 0.12) : 1;
    const capAlpha = capEase * capFadeOut;
    const capLift = (1 - capEase) * 12;

    const totalSegments = totalPhotos + (hasVideo ? 1 : 0);
    const activeSegmentIdx = inVideoPhase ? totalPhotos : curPhotoIdx;
    const activeSegmentProg = inVideoPhase ? videoPhaseP : localPhotoP;
    const pipY = safeBottom - (isPortrait ? 14 : 8);

    if (isLandscape) {
      const panelW = Math.min(680, width - margin * 2 - 64);
      const panelX = margin + 30;
      const padX = 26;
      const padY = 18;
      ctx.font = `600 26px ${font.displayFamily}`;
      const capLines = wrapLines(ctx, activeCaption, panelW - padX * 2, 2);
      const panelH = padY * 2 + 26 + capLines.length * 34;
      const panelY = pipY - 22 - panelH + capLift;

      ctx.save();
      ctx.globalAlpha = overallAlpha * capAlpha;
      ctx.fillStyle = 'rgba(9, 19, 36, 0.82)';
      ctx.beginPath();
      ctx.roundRect(panelX, panelY, panelW, panelH, 10);
      ctx.fill();
      ctx.strokeStyle = hexToRgba(brightGold, 0.42);
      ctx.lineWidth = 1.3;
      ctx.stroke();

      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillStyle = brightGold;
      ctx.font = `700 14px ${font.bodyFamily}`;
      drawLetterSpaced(ctx, activeBadge, panelX + padX, panelY + padY, 1.8, 'left');

      ctx.fillStyle = '#FFFFFF';
      ctx.font = `600 26px ${font.displayFamily}`;
      capLines.forEach((l, li) => ctx.fillText(l, panelX + padX, panelY + padY + 26 + li * 34));
      ctx.restore();
    } else {
      const panelX = stageX;
      const panelW = stageW;
      const padX = isPortrait ? 26 : 18;
      const padY = isPortrait ? 22 : 12;
      const capSize = isPortrait ? 27 : 17.5;
      ctx.font = `600 ${capSize}px ${font.displayFamily}`;
      const capLines = wrapLines(ctx, activeCaption, panelW - padX * 2, 2);
      const kickerH = isPortrait ? 26 : 18;
      const panelH = padY * 2 + kickerH + capLines.length * (capSize * 1.3);
      const idealTop = stageY + stageH + (isPortrait ? 36 : 14);
      const maxTop = pipY - (isPortrait ? 26 : 14) - panelH;
      const panelY = Math.min(idealTop, maxTop) + capLift;

      ctx.save();
      ctx.globalAlpha = overallAlpha * capAlpha;
      ctx.shadowColor = 'rgba(0,0,0,0.4)';
      ctx.shadowBlur = 22;
      ctx.shadowOffsetY = 6;
      ctx.fillStyle = 'rgba(9, 19, 36, 0.84)';
      ctx.beginPath();
      ctx.roundRect(panelX, panelY, panelW, panelH, 10);
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.globalAlpha = overallAlpha * capAlpha;
      ctx.strokeStyle = hexToRgba(brightGold, 0.38);
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.roundRect(panelX, panelY, panelW, panelH, 10);
      ctx.stroke();

      ctx.beginPath();
      ctx.roundRect(panelX, panelY, panelW, panelH, 10);
      ctx.clip();
      drawGoldGlintRule(ctx, panelX, panelX + panelW, panelY + 1.5, brightGold, capPhase, 3.2);
      ctx.restore();

      ctx.save();
      ctx.globalAlpha = overallAlpha * capAlpha;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillStyle = brightGold;
      ctx.font = `700 ${isPortrait ? 15 : 11.5}px ${font.bodyFamily}`;
      drawLetterSpaced(ctx, activeBadge, width / 2, panelY + padY, 2.0, 'center');

      ctx.fillStyle = '#FFFFFF';
      ctx.font = `600 ${capSize}px ${font.displayFamily}`;
      capLines.forEach((l, li) =>
        ctx.fillText(l, width / 2, panelY + padY + kickerH + li * (capSize * 1.3))
      );
      ctx.restore();
    }

    // Segmented horizontal opening progress bar (7 photos + LIVE video segment)
    if (totalSegments > 0) {
      const stripW = isLandscape ? width - margin * 2 - 60 : stageW;
      const stripX = isLandscape ? margin + 30 : stageX;
      const segGap = 7;
      const segW = (stripW - segGap * (totalSegments - 1)) / totalSegments;

      for (let i = 0; i < totalSegments; i++) {
        const sx = stripX + i * (segW + segGap);
        ctx.fillStyle = 'rgba(255,255,255,0.22)';
        ctx.beginPath();
        ctx.roundRect(sx, pipY, segW, 3.5, 2);
        ctx.fill();
        if (i < activeSegmentIdx) {
          ctx.fillStyle = brightGold;
          ctx.beginPath();
          ctx.roundRect(sx, pipY, segW, 3.5, 2);
          ctx.fill();
        } else if (i === activeSegmentIdx) {
          ctx.fillStyle = '#FFF5DB';
          ctx.beginPath();
          ctx.roundRect(sx, pipY, Math.max(4, segW * activeSegmentProg), 3.5, 2);
          ctx.fill();
        }
      }
    }

    ctx.restore();
    drawSceneTransitionVeil(ctx, width, height, sp, palette.darkCanvas, brightGold, 0.035, 0.055);
    drawGlobalChrome(true);
    ctx.restore();
    return;
  }

  // =========================================================================
  // SCENE 1 — MOT D’OUVERTURE & SCEAU 106 (Section dédiée à votre voix)
  // =========================================================================
  if (active.id === 'intro') {
    const alpha = sceneOpacity(sp, 0.1, 0.1);
    ctx.fillStyle = palette.darkCanvas;
    ctx.fillRect(0, 0, width, height);

    // Soft breathing radial illumination
    const breathe = 0.5 + 0.5 * Math.sin(sp * Math.PI);
    const grad = ctx.createRadialGradient(
      width / 2,
      height * 0.36,
      minDim * 0.05,
      width / 2,
      height * 0.45,
      Math.max(width, height) * 0.74
    );
    grad.addColorStop(0, hexToRgba(palette.accent, 0.16 + breathe * 0.07));
    grad.addColorStop(0.45, hexToRgba(palette.primary, 0.42));
    grad.addColorStop(1, 'rgba(0,0,0,0.34)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    drawAmbientLightSweep(ctx, width, height, sp * 0.7 + 0.1, palette.accent, true);
    drawAmbientBokeh(ctx, width, height, t * 2.2, brightGold, true, 16);
    drawOuterFrame(
      ctx,
      width,
      height,
      hexToRgba(brightGold, 0.34),
      margin,
      hexToRgba(brightGold, 0.85),
      clamp01(sp / 0.24)
    );

    const emblemR = isPortrait ? 90 : isLandscape ? 74 : 68;
    const emblemY = isPortrait ? height * 0.31 : isLandscape ? height * 0.31 : height * 0.29;
    drawEmblem106(
      ctx,
      width / 2,
      emblemY,
      emblemR * (0.93 + 0.07 * easeOutQuart(sp * 1.5)),
      palette,
      font,
      assets.logoImg,
      true,
      clamp01(sp / 0.45)
    );

    // Top campaign motto above emblem
    ctx.save();
    ctx.globalAlpha = alpha * easeOutQuart(clamp01(sp / 0.26));
    ctx.fillStyle = 'rgba(248,245,238,0.82)';
    ctx.font = `600 ${Math.round(minDim * 0.022)}px ${font.bodyFamily}`;
    ctx.textBaseline = 'top';
    drawLetterSpaced(
      ctx,
      TOP_CAMPAIGN_MOTTO.toUpperCase(),
      width / 2,
      margin + (isPortrait ? 32 : 20),
      2.3,
      'center'
    );
    ctx.restore();

    ctx.save();
    ctx.globalAlpha = alpha * easeOutQuart(clamp01((sp - 0.1) / 0.28));
    const lift = (1 - easeOutQuart(clamp01((sp - 0.1) / 0.34))) * 20;

    // Association & 2027 kicker
    ctx.fillStyle = brightGold;
    ctx.font = `700 ${Math.round(minDim * 0.027)}px ${font.bodyFamily}`;
    ctx.textBaseline = 'middle';
    drawLetterSpaced(
      ctx,
      state.candidateSubtitle.toUpperCase(),
      width / 2,
      emblemY + emblemR + (isPortrait ? 54 : 38) + lift,
      isPortrait ? 2.2 : 2.4,
      'center'
    );

    // Monumental Role Title with soft cinema shadow
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.38)';
    ctx.shadowBlur = 16;
    ctx.shadowOffsetY = 3;
    ctx.fillStyle = '#FFFFFF';
    const roleFontSize = isPortrait ? 48 : isLandscape ? 48 : 38;
    ctx.font = `700 ${roleFontSize}px ${font.displayFamily}`;
    ctx.textAlign = 'center';
    const roleLines = wrapLines(ctx, state.roleTitle, width - margin * 3.8, 3);
    const roleStartY = emblemY + emblemR + (isPortrait ? 118 : 88) + lift;
    const lineH = roleFontSize * 1.18;
    roleLines.forEach((line, i) => {
      ctx.fillText(line, width / 2, roleStartY + i * lineH);
    });
    ctx.restore();

    // Animated gold glint divider below role
    const ruleW = (isPortrait ? 200 : 230) * easeOutQuart(clamp01((sp - 0.18) / 0.3));
    const ruleY = roleStartY + roleLines.length * lineH + (isPortrait ? 18 : 14);
    drawGoldGlintRule(ctx, width / 2 - ruleW / 2, width / 2 + ruleW / 2, ruleY, brightGold, sp, 2.2);

    // Poetic couplet with calm staggered reveal & strict inside-the-frame fit
    const coupletAlpha = easeOutQuart(clamp01((sp - 0.24) / 0.3));
    ctx.globalAlpha = alpha * coupletAlpha;
    let coupletSize = Math.round(minDim * (isPortrait ? 0.029 : isLandscape ? 0.028 : 0.025));
    const cMaxW = width - margin * 2.8;
    const coupletStartY = ruleY + (isPortrait ? 40 : 28);
    const maxCoupletH = Math.max(48, safeBottom - coupletStartY);
    let cLines: string[] = [];
    for (let attempt = 0; attempt < 4; attempt++) {
      ctx.font = `italic 500 ${coupletSize}px ${font.displayFamily}`;
      cLines = [
        ...wrapLines(ctx, `« ${POETIC_COUPLET_LINE_1}`, cMaxW, 3),
        ...wrapLines(ctx, `${POETIC_COUPLET_LINE_2} »`, cMaxW, 3),
      ];
      if (cLines.length * coupletSize * 1.4 <= maxCoupletH) break;
      coupletSize = Math.max(14, Math.floor(coupletSize * 0.9));
    }
    ctx.fillStyle = 'rgba(250,247,240,0.95)';
    let cY = coupletStartY;
    cLines.forEach((line) => {
      ctx.fillText(line, width / 2, cY);
      cY += coupletSize * 1.4;
    });
    ctx.restore();

    drawSceneTransitionVeil(ctx, width, height, sp, palette.darkCanvas, brightGold, 0.06, 0.09);
    drawGlobalChrome(true);
    ctx.restore();
    return;
  }

  // =========================================================================
  // SCENE 2 — LE CANDIDAT & VISION (Editorial Identity & Responsibility)
  // =========================================================================
  if (active.id === 'candidate') {
    const alpha = sceneOpacity(sp, 0.1, 0.1);
    ctx.fillStyle = palette.surface;
    ctx.fillRect(0, 0, width, height);

    // Subtle warm radial illumination behind typography
    const glow = ctx.createRadialGradient(
      width / 2,
      height * 0.4,
      minDim * 0.04,
      width / 2,
      height * 0.4,
      Math.max(width, height) * 0.68
    );
    glow.addColorStop(0, hexToRgba(palette.accent, 0.1));
    glow.addColorStop(0.6, hexToRgba(palette.surfaceAlt, 0.25));
    glow.addColorStop(1, hexToRgba(palette.surface, 0));
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);

    drawAmbientLightSweep(ctx, width, height, sp * 0.8 + 0.15, palette.accent, false);
    drawAmbientBokeh(ctx, width, height, t * 2.2, palette.accent, false, 12);
    drawOuterFrame(
      ctx,
      width,
      height,
      hexToRgba(palette.primary, 0.16),
      margin,
      hexToRgba(palette.accent, 0.82),
      clamp01(sp / 0.25)
    );
    drawOuterFrame(ctx, width, height, hexToRgba(palette.accent, 0.26), margin + 7);

    const lift = (1 - easeOutQuart(clamp01(sp / 0.3))) * 18;

    ctx.save();
    ctx.globalAlpha = alpha;

    const crestR = isPortrait ? 48 : isLandscape ? 40 : 34;
    const crestY = isPortrait ? height * 0.145 : isLandscape ? height * 0.155 : height * 0.135;
    drawEmblem106(
      ctx,
      width / 2,
      crestY,
      crestR,
      palette,
      font,
      assets.logoImg,
      false,
      clamp01(sp / 0.32)
    );

    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';

    const subY = crestY + crestR + (isPortrait ? 30 : isLandscape ? 20 : 16) + lift;
    ctx.fillStyle = palette.accent;
    ctx.font = `700 ${isPortrait ? 18 : isLandscape ? 16 : 14}px ${font.bodyFamily}`;
    drawLetterSpaced(
      ctx,
      state.candidateSubtitle.toUpperCase(),
      width / 2,
      subY,
      isPortrait ? 2.2 : 1.8,
      'center'
    );

    // Monumental Candidate Name
    ctx.fillStyle = palette.primary;
    const nameSize = isPortrait ? 74 : isLandscape ? 66 : 52;
    ctx.font = `700 ${nameSize}px ${font.displayFamily}`;
    const nameLines = wrapLines(ctx, state.candidateName, width - margin * 3.0, 2);
    const nameStartY = subY + (isPortrait ? 34 : isLandscape ? 26 : 22);
    nameLines.forEach((l, i) => ctx.fillText(l, width / 2, nameStartY + i * (nameSize * 1.08)));

    // Role Title
    const roleY = nameStartY + nameLines.length * (nameSize * 1.08) + (isPortrait ? 14 : 10);
    ctx.fillStyle = palette.accent;
    const roleSize = isPortrait ? 24 : isLandscape ? 22 : 18;
    ctx.font = `700 ${roleSize}px ${font.bodyFamily}`;
    drawLetterSpaced(
      ctx,
      state.roleTitle.toUpperCase(),
      width / 2,
      roleY,
      isPortrait ? 1.8 : 1.5,
      'center'
    );

    // Animated gold glint divider
    const ruleY = roleY + roleSize + (isPortrait ? 26 : isLandscape ? 18 : 14);
    const ruleW = (isPortrait ? 180 : 190) * easeOutQuart(clamp01((sp - 0.08) / 0.3));
    drawGoldGlintRule(ctx, width / 2 - ruleW / 2, width / 2 + ruleW / 2, ruleY, palette.accent, sp, 2.2);

    // Slogan
    ctx.fillStyle = palette.primary;
    const sloganSize = isPortrait ? 36 : isLandscape ? 32 : 25;
    ctx.font = `italic 600 ${sloganSize}px ${font.displayFamily}`;
    const sLines = wrapLines(ctx, `« ${state.slogan} »`, width - margin * 3.2, 2);
    const sloganStartY = ruleY + (isPortrait ? 28 : isLandscape ? 20 : 16);
    sLines.forEach((l, i) =>
      ctx.fillText(l, width / 2, sloganStartY + i * (sloganSize * 1.28))
    );

    // Elevated editorial responsibility card (dynamically fitted inside frame)
    const cardEase = easeOutQuart(clamp01((sp - 0.18) / 0.3));
    const cardLift = (1 - cardEase) * 20;
    const cardBaseTop =
      sloganStartY + sLines.length * (sloganSize * 1.28) + (isPortrait ? 40 : isLandscape ? 22 : 16);
    const cardW = isLandscape ? Math.min(width - margin * 4.5, 940) : width - margin * 2.8;
    const cardX = (width - cardW) / 2;
    const maxCardH = Math.max(96, safeBottom - cardBaseTop);

    let qSize = isPortrait ? 25 : isLandscape ? 22 : 17;
    let cardPadY = isPortrait ? 28 : isLandscape ? 20 : 14;
    const cardKickerH = isPortrait ? 28 : 22;
    let qLines: string[] = [];
    let cardH = 0;

    for (let attempt = 0; attempt < 5; attempt++) {
      ctx.font = `italic 500 ${qSize}px ${font.displayFamily}`;
      qLines = wrapLines(
        ctx,
        `« ${EXTERNAL_RELATIONS_VITRINE_QUOTE} »`,
        cardW - (isPortrait ? 64 : 52),
        5
      );
      cardH = cardPadY * 2 + cardKickerH + qLines.length * (qSize * 1.42);
      if (cardH <= maxCardH) break;
      qSize = Math.max(13.5, qSize * 0.91);
      cardPadY = Math.max(10, Math.floor(cardPadY * 0.88));
    }
    const cardTop = Math.min(cardBaseTop, safeBottom - cardH) + cardLift;

    ctx.save();
    ctx.globalAlpha = alpha * cardEase;
    drawEditorialCard(ctx, cardX, cardTop, cardW, cardH, palette.primary, palette.accent, 'left', 8);

    ctx.textAlign = 'left';
    ctx.fillStyle = palette.accent;
    ctx.font = `700 ${isPortrait ? 15 : 13}px ${font.bodyFamily}`;
    drawLetterSpaced(
      ctx,
      'NOTRE RESPONSABILITÉ',
      cardX + (isPortrait ? 32 : 26),
      cardTop + cardPadY,
      2.0,
      'left'
    );

    ctx.fillStyle = palette.primary;
    ctx.font = `italic 500 ${qSize}px ${font.displayFamily}`;
    qLines.forEach((l, i) =>
      ctx.fillText(
        l,
        cardX + (isPortrait ? 32 : 26),
        cardTop + cardPadY + cardKickerH + i * (qSize * 1.44)
      )
    );
    ctx.restore();

    ctx.restore();
    drawSceneTransitionVeil(ctx, width, height, sp, palette.darkCanvas, brightGold, 0.085, 0.085);
    drawGlobalChrome(false);
    ctx.restore();
    return;
  }

  // =========================================================================
  // SCENE 3 : PARCOURS, RENCONTRES & LEÇONS (Multi-photo cinematic montage)
  // =========================================================================
  if (active.id === 'journey' && journeyCount > 0) {
    ctx.fillStyle = palette.darkCanvas;
    ctx.fillRect(0, 0, width, height);

    const overallAlpha = sceneOpacity(sp, 0.025, 0.03);
    const totalSlides = journeyCount;
    const exactIdx = sp * totalSlides;
    const curIdx = Math.min(totalSlides - 1, Math.floor(exactIdx));
    const localP = clamp01(exactIdx - curIdx);
    const fadeFrac = 0.24; // silky crossfade blend between consecutive photos

    const drawSlidePhoto = (index: number, slideProgress: number, layerAlpha: number) => {
      const item = assets.journeyItems[index];
      if (!item || layerAlpha <= 0.001) return;
      const { slide, media } = item;
      const dir = index % 2 === 0 ? 1 : -1;
      const drift = easeInOutSine(slideProgress);
      const panX = clamp01((slide.offsetX + dir * (drift - 0.5) * 6) / 100) * 100;
      const panY = clamp01((slide.offsetY - (drift - 0.5) * 3.5) / 100) * 100;
      const kbZoom = slide.zoom * (1.0 + drift * 0.068);

      ctx.save();
      ctx.globalAlpha = overallAlpha * layerAlpha;

      if (isLandscape) {
        // Widescreen documentary backdrop + sharp framed portrait
        drawCoverImage(ctx, media, 0, 0, width, height, 50, 50, 1.18, false);
        ctx.fillStyle = hexToRgba(palette.darkCanvas, 0.78);
        ctx.fillRect(0, 0, width, height);

        const frameH = height * 0.74;
        const frameW = Math.min(width * 0.48, frameH * 0.92);
        const frameX = margin + 40;
        const frameY = (height - frameH) / 2 - 6;

        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,0.52)';
        ctx.shadowBlur = 36;
        ctx.shadowOffsetY = 10;
        ctx.fillStyle = '#0A1322';
        ctx.beginPath();
        ctx.roundRect(frameX - 7, frameY - 7, frameW + 14, frameH + 14, 8);
        ctx.fill();
        ctx.restore();

        ctx.save();
        ctx.beginPath();
        ctx.roundRect(frameX, frameY, frameW, frameH, 5);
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

        ctx.strokeStyle = hexToRgba(brightGold, 0.78);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(frameX - 7, frameY - 7, frameW + 14, frameH + 14, 8);
        ctx.stroke();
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

    // Soft top vignette + subtle ambient dust
    ctx.save();
    ctx.globalAlpha = overallAlpha;
    if (!isLandscape) {
      const scrim = ctx.createLinearGradient(0, 0, 0, height);
      scrim.addColorStop(0, hexToRgba(palette.darkCanvas, 0.68));
      scrim.addColorStop(0.22, hexToRgba(palette.darkCanvas, 0.04));
      scrim.addColorStop(0.5, hexToRgba(palette.darkCanvas, 0.1));
      scrim.addColorStop(0.75, hexToRgba(palette.darkCanvas, 0.68));
      scrim.addColorStop(1, hexToRgba(palette.darkCanvas, 0.94));
      ctx.fillStyle = scrim;
      ctx.fillRect(0, 0, width, height);
    }

    drawAmbientBokeh(ctx, width, height, t * 2.5, brightGold, true, 10);
    drawOuterFrame(
      ctx,
      width,
      height,
      hexToRgba(brightGold, 0.36),
      margin,
      hexToRgba(brightGold, 0.85),
      1
    );

    // Top chapter header & counter with soft legibility shadow
    const counterText = `${String(curIdx + 1).padStart(2, '0')} / ${String(totalSlides).padStart(2, '0')}`;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 10;
    ctx.textBaseline = 'top';
    ctx.fillStyle = brightGold;
    ctx.font = `700 ${isPortrait ? 19 : isLandscape ? 17 : 15}px ${font.bodyFamily}`;
    drawLetterSpaced(
      ctx,
      'PARCOURS & RENCONTRES',
      margin + (isPortrait ? 26 : 30),
      margin + (isPortrait ? 24 : 20),
      2.2,
      'left'
    );

    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(255,255,255,0.94)';
    ctx.font = `700 ${isPortrait ? 19 : isLandscape ? 18 : 15}px ${font.bodyFamily}`;
    ctx.fillText(counterText, width - margin - (isPortrait ? 26 : 30), margin + (isPortrait ? 24 : 20));
    ctx.restore();

    // Smooth staggered text animation per photo
    const textEase = easeOutQuart(clamp01(localP / 0.22));
    const textFadeOut = localP > 0.9 ? easeInOutSine((1 - localP) / 0.1) : 1;
    const textAlpha = textEase * textFadeOut;
    const lift = (1 - textEase) * 16;

    ctx.save();
    ctx.globalAlpha = overallAlpha * textAlpha;

    if (isLandscape) {
      const frameH = height * 0.74;
      const frameW = Math.min(width * 0.48, frameH * 0.92);
      const panelX = margin + 40 + frameW + 38;
      const panelW = width - panelX - margin - 26;
      const tx = panelX + 30;
      const maxTW = panelW - 60;

      // Measure content dynamically for perfectly centered frosted dark readability panel
      ctx.font = `700 42px ${font.displayFamily}`;
      const titleLines = wrapLines(ctx, currentItem.slide.title, maxTW, 2);
      ctx.font = `400 24px ${font.bodyFamily}`;
      const storyLines = wrapLines(ctx, currentItem.slide.story, maxTW, 5);
      ctx.font = `italic 600 22px ${font.displayFamily}`;
      const lessonLines = wrapLines(ctx, currentItem.slide.lesson, maxTW, 3);

      const contentH =
        34 +
        titleLines.length * 50 +
        26 +
        storyLines.length * 34 +
        22 +
        lessonLines.length * 31;
      const panelH = contentH + 60;
      const panelY = (height - panelH) / 2 - 6 + lift;

      ctx.save();
      ctx.fillStyle = 'rgba(9, 18, 34, 0.72)';
      ctx.beginPath();
      ctx.roundRect(panelX, panelY, panelW, panelH, 10);
      ctx.fill();
      ctx.strokeStyle = hexToRgba(brightGold, 0.3);
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.restore();

      let cy = panelY + 30;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';

      ctx.fillStyle = brightGold;
      ctx.font = `700 16px ${font.bodyFamily}`;
      drawLetterSpaced(
        ctx,
        `CHAPITRE ${String(curIdx + 1).padStart(2, '0')} · ${currentItem.slide.chapter.toUpperCase()}`,
        tx,
        cy,
        2.0,
        'left'
      );
      cy += 34;

      ctx.fillStyle = '#FFFFFF';
      ctx.font = `700 42px ${font.displayFamily}`;
      titleLines.forEach((l, i) => ctx.fillText(l, tx, cy + i * 50));
      cy += titleLines.length * 50 + 10;

      drawGoldGlintRule(ctx, tx, tx + 110, cy, brightGold, localP, 2.2);
      cy += 18;

      ctx.fillStyle = 'rgba(250,247,240,0.96)';
      ctx.font = `400 24px ${font.bodyFamily}`;
      storyLines.forEach((l, i) => ctx.fillText(l, tx, cy + i * 34));
      cy += storyLines.length * 34 + 20;

      ctx.fillStyle = brightGold;
      ctx.font = `italic 600 22px ${font.displayFamily}`;
      lessonLines.forEach((l, i) => ctx.fillText(l, tx, cy + i * 31));
    } else {
      // Portrait & Square: dynamic velvety dark frosted editorial panel at bottom
      const panelMarginX = margin + (isPortrait ? 20 : 18);
      const panelW = width - panelMarginX * 2;
      const innerPadX = isPortrait ? 28 : 22;
      const innerPadY = isPortrait ? 24 : 16;
      const maxW = panelW - innerPadX * 2;
      const pipRowY = height - margin - (isPortrait ? 52 : 38);

      const kickerFontSize = isPortrait ? 17 : 13;
      const titleFontSize = isPortrait ? 40 : 27;
      const storyFontSize = isPortrait ? 24 : 16.5;
      const lessonFontSize = isPortrait ? 22 : 15.5;

      ctx.font = `700 ${titleFontSize}px ${font.displayFamily}`;
      const titleLines = wrapLines(ctx, currentItem.slide.title, maxW, 2);

      ctx.font = `400 ${storyFontSize}px ${font.bodyFamily}`;
      const storyLines = wrapLines(ctx, currentItem.slide.story, maxW, 4);

      ctx.font = `italic 600 ${lessonFontSize}px ${font.displayFamily}`;
      const lessonLines = wrapLines(ctx, currentItem.slide.lesson, maxW, 3);

      const kickerH = isPortrait ? 26 : 20;
      const titleStep = titleFontSize * 1.16;
      const ruleGapTop = isPortrait ? 12 : 8;
      const ruleGapBottom = isPortrait ? 16 : 11;
      const storyStep = storyFontSize * 1.38;
      const lessonGap = isPortrait ? 12 : 9;
      const lessonStep = lessonFontSize * 1.35;

      const contentH =
        kickerH +
        titleLines.length * titleStep +
        ruleGapTop +
        ruleGapBottom +
        storyLines.length * storyStep +
        lessonGap +
        lessonLines.length * lessonStep;

      const panelH = contentH + innerPadY * 2;
      const panelBottom = pipRowY - (isPortrait ? 20 : 14) + lift;
      const panelY = panelBottom - panelH;

      // Frosted dark readability backdrop card
      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
      ctx.shadowBlur = 24;
      ctx.shadowOffsetY = 6;
      ctx.fillStyle = 'rgba(9, 19, 36, 0.84)';
      ctx.beginPath();
      ctx.roundRect(panelMarginX, panelY, panelW, panelH, 10);
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.strokeStyle = hexToRgba(brightGold, 0.36);
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.roundRect(panelMarginX, panelY, panelW, panelH, 10);
      ctx.stroke();

      // Delicate champagne accent bar along top edge of card
      ctx.beginPath();
      ctx.roundRect(panelMarginX, panelY, panelW, panelH, 10);
      ctx.clip();
      drawGoldGlintRule(ctx, panelMarginX, panelMarginX + panelW, panelY + 1.5, brightGold, localP, 3.5);
      ctx.restore();

      let cy = panelY + innerPadY;
      const textX = panelMarginX + innerPadX;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';

      ctx.fillStyle = brightGold;
      ctx.font = `700 ${kickerFontSize}px ${font.bodyFamily}`;
      drawLetterSpaced(
        ctx,
        `CHAPITRE ${String(curIdx + 1).padStart(2, '0')} · ${currentItem.slide.chapter.toUpperCase()}`,
        textX,
        cy,
        2.0,
        'left'
      );
      cy += kickerH;

      ctx.fillStyle = '#FFFFFF';
      ctx.font = `700 ${titleFontSize}px ${font.displayFamily}`;
      titleLines.forEach((line, idx) => {
        ctx.fillText(line, textX, cy + idx * titleStep);
      });
      cy += titleLines.length * titleStep + ruleGapTop;

      drawGoldGlintRule(ctx, textX, textX + (isPortrait ? 92 : 68), cy, brightGold, localP, 2);
      cy += ruleGapBottom;

      ctx.fillStyle = 'rgba(250,247,240,0.96)';
      ctx.font = `400 ${storyFontSize}px ${font.bodyFamily}`;
      storyLines.forEach((line, idx) => {
        ctx.fillText(line, textX, cy + idx * storyStep);
      });
      cy += storyLines.length * storyStep + lessonGap;

      ctx.fillStyle = brightGold;
      ctx.font = `italic 600 ${lessonFontSize}px ${font.displayFamily}`;
      lessonLines.forEach((line, idx) => {
        ctx.fillText(line, textX, cy + idx * lessonStep);
      });
    }

    ctx.restore();

    // Horizontal chapter progress pips with luminous active segment
    const pipW = isLandscape ? 36 : isPortrait ? 38 : 28;
    const pipGap = 8;
    const totalPipW = totalSlides * pipW + (totalSlides - 1) * pipGap;
    const pipStartX = isLandscape ? (width - totalPipW) / 2 : margin + (isPortrait ? 20 : 18);
    const pipY = height - margin - (isPortrait ? 44 : 34);
    const maxAvailPipW = width - margin * 2 - 44;
    const scalePip = totalPipW > maxAvailPipW ? maxAvailPipW / totalPipW : 1;
    const effPipW = pipW * scalePip;
    const effGap = pipGap * scalePip;
    const effTotalW = totalSlides * effPipW + (totalSlides - 1) * effGap;
    const sx = isLandscape ? (width - effTotalW) / 2 : pipStartX;

    for (let i = 0; i < totalSlides; i++) {
      const px = sx + i * (effPipW + effGap);
      ctx.fillStyle = 'rgba(255,255,255,0.24)';
      ctx.beginPath();
      ctx.roundRect(px, pipY, effPipW, 3.5, 2);
      ctx.fill();
      if (i < curIdx) {
        ctx.fillStyle = brightGold;
        ctx.beginPath();
        ctx.roundRect(px, pipY, effPipW, 3.5, 2);
        ctx.fill();
      } else if (i === curIdx) {
        ctx.fillStyle = '#FFF4D8';
        ctx.beginPath();
        ctx.roundRect(px, pipY, Math.max(4, effPipW * localP), 3.5, 2);
        ctx.fill();
      }
    }

    ctx.restore();
    drawSceneTransitionVeil(ctx, width, height, sp, palette.darkCanvas, brightGold, 0.025, 0.03);
    drawGlobalChrome(true);
    ctx.restore();
    return;
  }

  // =========================================================================
  // SCENE 4 : UNE DETTE ENVERS LA 106 (Poetic gratitude & restitution scene)
  // =========================================================================
  if (active.id === 'gratitude') {
    const alpha = sceneOpacity(sp, 0.09, 0.09);
    ctx.fillStyle = palette.darkCanvas;
    ctx.fillRect(0, 0, width, height);

    // Warm breathing golden ambient glow in center
    const breathe = 0.5 + 0.5 * Math.sin(sp * Math.PI * 1.4);
    const glow = ctx.createRadialGradient(
      width / 2,
      height * 0.45,
      minDim * 0.04,
      width / 2,
      height * 0.45,
      Math.max(width, height) * 0.7
    );
    glow.addColorStop(0, hexToRgba(palette.accent, 0.16 + breathe * 0.08));
    glow.addColorStop(0.52, hexToRgba(palette.primary, 0.38));
    glow.addColorStop(1, 'rgba(0,0,0,0.34)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);

    drawAmbientLightSweep(ctx, width, height, sp * 0.65 + 0.2, palette.accent, true);
    drawAmbientBokeh(ctx, width, height, t * 2.2, brightGold, true, 18);
    drawOuterFrame(
      ctx,
      width,
      height,
      hexToRgba(brightGold, 0.36),
      margin,
      hexToRgba(brightGold, 0.85),
      clamp01(sp / 0.25)
    );

    ctx.save();
    ctx.globalAlpha = alpha;

    const emblemR = isPortrait ? 42 : isLandscape ? 36 : 30;
    const emblemY = isPortrait ? height * 0.135 : isLandscape ? height * 0.135 : height * 0.125;
    drawEmblem106(
      ctx,
      width / 2,
      emblemY,
      emblemR,
      palette,
      font,
      assets.logoImg,
      true,
      clamp01(sp / 0.26)
    );

    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';

    ctx.fillStyle = brightGold;
    ctx.font = `700 ${isPortrait ? 18 : isLandscape ? 16 : 13.5}px ${font.bodyFamily}`;
    drawLetterSpaced(
      ctx,
      GRATITUDE_KICKER,
      width / 2,
      emblemY + emblemR + (isPortrait ? 26 : 16),
      2.6,
      'center'
    );

    const titleSize = isPortrait ? 46 : isLandscape ? 44 : 33;
    const titleY = emblemY + emblemR + (isPortrait ? 62 : 44);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 ${titleSize}px ${font.displayFamily}`;
    ctx.fillText(GRATITUDE_TITLE, width / 2, titleY);

    const ruleY = titleY + titleSize + (isPortrait ? 18 : 12);
    const ruleW = (isPortrait ? 150 : 170) * easeOutQuart(clamp01((sp - 0.06) / 0.24));
    drawGoldGlintRule(ctx, width / 2 - ruleW / 2, width / 2 + ruleW / 2, ruleY, brightGold, sp, 2.2);

    // Progressive poetic lines — auto-fitted cleanly above signature & frame
    const maxLineW = width - margin * (isPortrait ? 3.2 : isLandscape ? 5.6 : 3.0);
    const bodyStartY = ruleY + (isPortrait ? 34 : isLandscape ? 24 : 18);
    const sigY = safeBottom - (isPortrait ? 32 : 20);
    const maxBodyH = Math.max(160, sigY - bodyStartY - (isPortrait ? 26 : 16));

    let bodyScale = 1.0;
    const measureVerses = (scale: number) => {
      let total = 0;
      return {
        items: GRATITUDE_LINES.map((verse, idx) => {
          const isFinalPair = idx >= GRATITUDE_LINES.length - 2;
          const vSize =
            (isFinalPair
              ? isPortrait
                ? 33
                : isLandscape
                  ? 30
                  : 22
              : isPortrait
                ? 26
                : isLandscape
                  ? 23.5
                  : 18) * scale;
          const lineStep = vSize * (isPortrait ? 1.42 : 1.36);
          ctx.font = isFinalPair
            ? `italic 600 ${vSize}px ${font.displayFamily}`
            : `italic 400 ${vSize}px ${font.displayFamily}`;
          const lines = wrapLines(ctx, verse, maxLineW, 3);
          const extraBefore = idx === GRATITUDE_LINES.length - 2 ? (isPortrait ? 20 : 12) * scale : 0;
          const gapAfter = (isPortrait ? 9 : 4.5) * scale;
          total += extraBefore + lines.length * lineStep + gapAfter;
          return { lines, vSize, lineStep, extraBefore, gapAfter, isFinalPair };
        }),
        total,
      };
    };

    let layout = measureVerses(bodyScale);
    for (let attempt = 0; attempt < 5 && layout.total > maxBodyH; attempt++) {
      bodyScale *= Math.max(0.84, (maxBodyH / layout.total) * 0.97);
      layout = measureVerses(bodyScale);
    }

    let cursorY = bodyStartY + Math.max(0, (maxBodyH - layout.total) * 0.25);

    layout.items.forEach((item, idx) => {
      const startAt = 0.05 + idx * 0.065;
      const vp = clamp01((sp - startAt) / 0.17);
      const eased = easeOutQuart(vp);
      cursorY += item.extraBefore;

      ctx.save();
      ctx.globalAlpha = alpha * eased;
      ctx.font = item.isFinalPair
        ? `italic 600 ${item.vSize}px ${font.displayFamily}`
        : `italic 400 ${item.vSize}px ${font.displayFamily}`;
      ctx.fillStyle = item.isFinalPair ? brightGold : 'rgba(250,247,240,0.95)';

      const yLift = (1 - eased) * 14;
      item.lines.forEach((line) => {
        ctx.fillText(line, width / 2, cursorY + yLift);
        cursorY += item.lineStep;
      });
      cursorY += item.gapAfter;
      ctx.restore();
    });

    // Signature attribution strictly inside frame
    const sigAlpha = easeOutQuart(clamp01((sp - 0.48) / 0.2));
    ctx.save();
    ctx.globalAlpha = alpha * sigAlpha;
    ctx.fillStyle = 'rgba(248,245,238,0.82)';
    ctx.font = `700 ${isPortrait ? 18 : 14.5}px ${font.bodyFamily}`;
    drawLetterSpaced(ctx, state.candidateName.toUpperCase(), width / 2, sigY, 2.4, 'center');
    ctx.restore();

    ctx.restore();
    drawSceneTransitionVeil(ctx, width, height, sp, palette.darkCanvas, brightGold, 0.085, 0.085);
    drawGlobalChrome(true);
    ctx.restore();
    return;
  }

  // =========================================================================
  // SCENE 5 — NOS 3 PRIORITÉS (Elevated editorial cards, sequential glide)
  // =========================================================================
  if (active.id === 'pillars') {
    const alpha = sceneOpacity(sp, 0.1, 0.1);
    ctx.fillStyle = palette.surface;
    ctx.fillRect(0, 0, width, height);

    drawAmbientLightSweep(ctx, width, height, sp * 0.75 + 0.1, palette.accent, false);
    drawAmbientBokeh(ctx, width, height, t * 2.2, palette.accent, false, 10);
    drawOuterFrame(
      ctx,
      width,
      height,
      hexToRgba(palette.primary, 0.15),
      margin,
      hexToRgba(palette.accent, 0.82),
      clamp01(sp / 0.25)
    );

    ctx.save();
    ctx.globalAlpha = alpha;

    const padX = margin + (isPortrait ? 32 : 46);
    const topY = isPortrait ? height * 0.1 : isLandscape ? height * 0.105 : height * 0.085;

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
    const titleSize = isPortrait ? 46 : isLandscape ? 44 : 33;
    ctx.font = `700 ${titleSize}px ${font.displayFamily}`;
    ctx.textAlign = 'center';
    ctx.fillText('Trois axes concrets', width / 2, topY + (isPortrait ? 34 : 26));

    const ruleY = topY + (isPortrait ? 94 : isLandscape ? 82 : 68);
    drawGoldGlintRule(ctx, width / 2 - 76, width / 2 + 76, ruleY, palette.accent, sp, 2);

    const pillars = state.pillars.slice(0, 3);
    const contentTop = ruleY + (isPortrait ? 40 : isLandscape ? 32 : 24);

    if (isLandscape) {
      const gap = 32;
      const cardW = (width - padX * 2 - gap * (pillars.length - 1)) / pillars.length;
      const cardH = Math.min(365, height - contentTop - margin - 64);
      pillars.forEach((pillar, idx) => {
        const localP = clamp01((sp - idx * 0.11) / 0.26);
        const eased = easeOutQuart(localP);
        const px = padX + idx * (cardW + gap);
        const py = contentTop + (1 - eased) * 24;

        ctx.save();
        ctx.globalAlpha = alpha * eased;
        drawEditorialCard(ctx, px, py, cardW, cardH, palette.primary, palette.accent, 'top', 8);

        const ix = px + 28;
        const iw = cardW - 56;
        ctx.fillStyle = palette.accent;
        ctx.font = `700 50px ${font.displayFamily}`;
        ctx.textAlign = 'left';
        ctx.fillText(pillar.number, ix, py + 28);

        drawGoldGlintRule(ctx, ix, ix + 68, py + 92, palette.accent, sp + idx * 0.2, 2);

        ctx.fillStyle = palette.primary;
        ctx.font = `700 27px ${font.displayFamily}`;
        const tLines = wrapLines(ctx, pillar.title, iw, 2);
        tLines.forEach((l, li) => ctx.fillText(l, ix, py + 112 + li * 34));

        ctx.fillStyle = palette.ink;
        ctx.font = `400 20px ${font.bodyFamily}`;
        const sLines = wrapLines(ctx, pillar.summary, iw, 5);
        sLines.forEach((l, li) =>
          ctx.fillText(l, ix, py + 126 + tLines.length * 34 + li * 29)
        );
        ctx.restore();
      });
    } else {
      const cardGap = isPortrait ? 24 : 14;
      const availH = height - contentTop - margin - (isPortrait ? 64 : 46);
      const cardH = Math.min(isPortrait ? 255 : 154, (availH - cardGap * 2) / 3);
      const cardW = width - padX * 2;

      pillars.forEach((pillar, idx) => {
        const localP = clamp01((sp - idx * 0.11) / 0.26);
        const eased = easeOutQuart(localP);
        const py = contentTop + idx * (cardH + cardGap) + (1 - eased) * 22;

        ctx.save();
        ctx.globalAlpha = alpha * eased;
        drawEditorialCard(ctx, padX, py, cardW, cardH, palette.primary, palette.accent, 'left', 8);

        const numX = padX + (isPortrait ? 28 : 20);
        const numSize = isPortrait ? 48 : 34;
        ctx.fillStyle = palette.accent;
        ctx.font = `700 ${numSize}px ${font.displayFamily}`;
        ctx.textAlign = 'left';
        ctx.fillText(pillar.number, numX, py + (isPortrait ? 28 : 16));

        const bodyX = padX + (isPortrait ? 106 : 78);
        const bodyW = cardW - (isPortrait ? 132 : 98);

        ctx.fillStyle = palette.primary;
        const ptSize = isPortrait ? 29 : 21;
        ctx.font = `700 ${ptSize}px ${font.displayFamily}`;
        const tLines = wrapLines(ctx, pillar.title, bodyW, 2);
        tLines.forEach((l, li) =>
          ctx.fillText(l, bodyX, py + (isPortrait ? 28 : 16) + li * (ptSize * 1.18))
        );

        ctx.fillStyle = palette.ink;
        const psSize = isPortrait ? 22 : 15.5;
        ctx.font = `400 ${psSize}px ${font.bodyFamily}`;
        const sLines = wrapLines(ctx, pillar.summary, bodyW, 4);
        sLines.forEach((l, li) =>
          ctx.fillText(
            l,
            bodyX,
            py + (isPortrait ? 38 : 22) + tLines.length * (ptSize * 1.18) + li * (psSize * 1.42)
          )
        );
        ctx.restore();
      });
    }

    ctx.restore();
    drawSceneTransitionVeil(ctx, width, height, sp, palette.darkCanvas, brightGold, 0.085, 0.085);
    drawGlobalChrome(false);
    ctx.restore();
    return;
  }

  // =========================================================================
  // SCENE 6 — NOS OBJECTIFS CONCRETS (Roadmap + closing slogan)
  // =========================================================================
  if (active.id === 'objectives') {
    const alpha = sceneOpacity(sp, 0.1, 0.1);
    ctx.fillStyle = palette.surface;
    ctx.fillRect(0, 0, width, height);

    drawAmbientLightSweep(ctx, width, height, sp * 0.75 + 0.25, palette.accent, false);
    drawAmbientBokeh(ctx, width, height, t * 2.2, palette.accent, false, 10);
    drawOuterFrame(
      ctx,
      width,
      height,
      hexToRgba(palette.primary, 0.15),
      margin,
      hexToRgba(palette.accent, 0.82),
      clamp01(sp / 0.25)
    );

    ctx.save();
    ctx.globalAlpha = alpha;

    const padX = margin + (isPortrait ? 30 : 46);
    const topY = isPortrait ? height * 0.095 : isLandscape ? height * 0.1 : height * 0.08;

    ctx.fillStyle = palette.accent;
    ctx.font = `700 ${isPortrait ? 18 : 15}px ${font.bodyFamily}`;
    ctx.textBaseline = 'top';
    drawLetterSpaced(ctx, '03 · NOS OBJECTIFS', width / 2, topY, 2.4, 'center');

    ctx.fillStyle = palette.primary;
    const titleSize = isPortrait ? 40 : isLandscape ? 42 : 30;
    ctx.font = `700 ${titleSize}px ${font.displayFamily}`;
    ctx.textAlign = 'center';
    ctx.fillText('Des objectifs concrets et réalisables', width / 2, topY + (isPortrait ? 32 : 24));

    const steps = state.roadmap.slice(0, 3);
    const contentTop = topY + (isPortrait ? 112 : isLandscape ? 98 : 80);

    if (isLandscape) {
      const gap = 30;
      const cardW = (width - padX * 2 - gap * (steps.length - 1)) / Math.max(1, steps.length);
      const cardH = 315;
      steps.forEach((step, idx) => {
        const localP = clamp01((sp - idx * 0.1) / 0.25);
        const eased = easeOutQuart(localP);
        const px = padX + idx * (cardW + gap);
        const py = contentTop + (1 - eased) * 22;

        ctx.save();
        ctx.globalAlpha = alpha * eased;
        drawEditorialCard(ctx, px, py, cardW, cardH, palette.primary, palette.accent, 'top', 8);

        const ix = px + 24;
        const iw = cardW - 48;
        ctx.textAlign = 'left';
        ctx.fillStyle = palette.accent;
        ctx.font = `700 15px ${font.bodyFamily}`;
        drawLetterSpaced(ctx, step.period.toUpperCase(), ix, py + 24, 1.8, 'left');

        ctx.fillStyle = palette.primary;
        ctx.font = `700 24px ${font.displayFamily}`;
        const tLines = wrapLines(ctx, step.title, iw, 2);
        tLines.forEach((l, li) => ctx.fillText(l, ix, py + 54 + li * 30));

        ctx.fillStyle = palette.ink;
        ctx.font = `400 18.5px ${font.bodyFamily}`;
        const aLines = wrapLines(ctx, step.action, iw, 6);
        aLines.forEach((l, li) =>
          ctx.fillText(l, ix, py + 68 + tLines.length * 30 + li * 26)
        );
        ctx.restore();
      });

      const quoteAlpha = easeOutQuart(clamp01((sp - 0.36) / 0.24));
      ctx.save();
      ctx.globalAlpha = alpha * quoteAlpha;
      const qRuleY = contentTop + cardH + 34;
      drawGoldGlintRule(ctx, width / 2 - 90, width / 2 + 90, qRuleY, palette.accent, sp, 1.8);
      ctx.fillStyle = palette.primary;
      ctx.font = `italic 600 26px ${font.displayFamily}`;
      ctx.textAlign = 'center';
      ctx.fillText(`« ${OBJECTIVES_CLOSING_SLOGAN} »`, width / 2, qRuleY + 18);
      ctx.restore();
    } else {
      const cardGap = isPortrait ? 18 : 10;
      const cardW = width - padX * 2;
      const quoteReserve = isPortrait ? 116 : 66;
      const maxCardsH = Math.max(240, safeBottom - contentTop - quoteReserve);
      const cardH = Math.min(isPortrait ? 236 : 138, (maxCardsH - cardGap * (steps.length - 1)) / Math.max(1, steps.length));

      steps.forEach((step, idx) => {
        const localP = clamp01((sp - idx * 0.1) / 0.25);
        const eased = easeOutQuart(localP);
        const py = contentTop + idx * (cardH + cardGap) + (1 - eased) * 20;

        ctx.save();
        ctx.globalAlpha = alpha * eased;
        drawEditorialCard(ctx, padX, py, cardW, cardH, palette.primary, palette.accent, 'left', 8);

        const ix = padX + (isPortrait ? 26 : 18);
        const iw = cardW - (isPortrait ? 44 : 32);
        const topPad = isPortrait ? 16 : 9;
        const innerMaxH = cardH - topPad * 2;
        ctx.textAlign = 'left';

        const kickerSize = isPortrait ? 14.5 : 11;
        const kickerH = isPortrait ? 24 : 16;
        let stSize = isPortrait ? 26 : 17.5;
        let actSize = isPortrait ? 19.5 : 13.2;
        let tLines: string[] = [];
        let aLines: string[] = [];

        for (let attempt = 0; attempt < 5; attempt++) {
          ctx.font = `700 ${stSize}px ${font.displayFamily}`;
          tLines = wrapLines(ctx, step.title, iw, 2);
          ctx.font = `400 ${actSize}px ${font.bodyFamily}`;
          aLines = wrapLines(ctx, step.action, iw, isPortrait ? 5 : 4);
          const neededH = kickerH + tLines.length * (stSize * 1.15) + 6 + aLines.length * (actSize * 1.32);
          if (neededH <= innerMaxH) break;
          stSize = Math.max(14.5, stSize * 0.92);
          actSize = Math.max(11.5, actSize * 0.92);
        }

        ctx.fillStyle = palette.accent;
        ctx.font = `700 ${kickerSize}px ${font.bodyFamily}`;
        drawLetterSpaced(ctx, step.period.toUpperCase(), ix, py + topPad, 1.8, 'left');

        ctx.fillStyle = palette.primary;
        ctx.font = `700 ${stSize}px ${font.displayFamily}`;
        tLines.forEach((l, li) =>
          ctx.fillText(l, ix, py + topPad + kickerH + li * (stSize * 1.15))
        );

        ctx.fillStyle = palette.ink;
        ctx.font = `400 ${actSize}px ${font.bodyFamily}`;
        aLines.forEach((l, li) =>
          ctx.fillText(
            l,
            ix,
            py + topPad + kickerH + tLines.length * (stSize * 1.15) + 6 + li * (actSize * 1.32)
          )
        );
        ctx.restore();
      });

      const quoteAlpha = easeOutQuart(clamp01((sp - 0.36) / 0.24));
      ctx.save();
      ctx.globalAlpha = alpha * quoteAlpha;
      const quoteY = contentTop + steps.length * cardH + (steps.length - 1) * cardGap + (isPortrait ? 24 : 10);
      drawGoldGlintRule(ctx, width / 2 - 75, width / 2 + 75, quoteY, palette.accent, sp, 1.8);

      ctx.fillStyle = palette.primary;
      const qSize = isPortrait ? 25 : 16.5;
      ctx.font = `italic 600 ${qSize}px ${font.displayFamily}`;
      ctx.textAlign = 'center';
      const qLines = wrapLines(ctx, `« ${OBJECTIVES_CLOSING_SLOGAN} »`, width - padX * 2, 2);
      qLines.forEach((l, li) =>
        ctx.fillText(l, width / 2, quoteY + (isPortrait ? 18 : 8) + li * (qSize * 1.28))
      );
      ctx.restore();
    }

    ctx.restore();
    drawSceneTransitionVeil(ctx, width, height, sp, palette.darkCanvas, brightGold, 0.085, 0.085);
    drawGlobalChrome(false);
    ctx.restore();
    return;
  }

  // =========================================================================
  // SCENE 7 — ÉCOSYSTÈME & PARTENAIRES SOLLICITÉS
  // =========================================================================
  if (active.id === 'partners') {
    const alpha = sceneOpacity(sp, 0.1, 0.1);
    ctx.fillStyle = palette.surface;
    ctx.fillRect(0, 0, width, height);

    drawAmbientLightSweep(ctx, width, height, sp * 0.75 + 0.15, palette.accent, false);
    drawAmbientBokeh(ctx, width, height, t * 2.2, palette.accent, false, 10);
    drawOuterFrame(
      ctx,
      width,
      height,
      hexToRgba(palette.primary, 0.15),
      margin,
      hexToRgba(palette.accent, 0.82),
      clamp01(sp / 0.25)
    );

    ctx.save();
    ctx.globalAlpha = alpha;

    const padX = margin + (isPortrait ? 30 : 46);
    const topY = isPortrait ? height * 0.085 : isLandscape ? height * 0.095 : height * 0.075;

    ctx.textBaseline = 'top';
    ctx.fillStyle = palette.accent;
    ctx.font = `700 ${isPortrait ? 18 : 14.5}px ${font.bodyFamily}`;
    drawLetterSpaced(
      ctx,
      '04 · ÉCOSYSTÈME & PARTENAIRES',
      isLandscape ? padX : width / 2,
      topY,
      2.2,
      isLandscape ? 'left' : 'center'
    );

    ctx.fillStyle = palette.primary;
    const titleSize = isPortrait ? 44 : isLandscape ? 42 : 30;
    ctx.font = `700 ${titleSize}px ${font.displayFamily}`;
    ctx.textAlign = isLandscape ? 'left' : 'center';
    ctx.fillText(
      'Partenaires sollicités',
      isLandscape ? padX : width / 2,
      topY + (isPortrait ? 30 : 22)
    );

    ctx.fillStyle = palette.muted;
    const introSize = isPortrait ? 21 : isLandscape ? 19 : 14.5;
    ctx.font = `italic 500 ${introSize}px ${font.displayFamily}`;
    const introMaxW = isLandscape ? width * 0.55 : width - padX * 2;
    const introLines = wrapLines(ctx, PARTNERS_INTRO, introMaxW, 2);
    introLines.forEach((l, li) =>
      ctx.fillText(
        l,
        isLandscape ? padX : width / 2,
        topY + (isPortrait ? 84 : isLandscape ? 74 : 58) + li * (introSize * 1.32)
      )
    );

    const targets = state.partnerTargets.slice(0, 7);
    const listTop =
      topY +
      (isPortrait ? 156 : isLandscape ? 138 : 106) +
      Math.max(0, introLines.length - 1) * (introSize * 1.2);

    if (isLandscape) {
      const listW = width * 0.54;
      const availListH = Math.max(200, safeBottom - listTop);
      let lFont = 18;
      let lStep = 23;
      let lGap = 13;
      let measuredRows: string[][] = [];

      for (let attempt = 0; attempt < 6; attempt++) {
        ctx.font = `500 ${lFont}px ${font.bodyFamily}`;
        measuredRows = targets.map((item) => wrapLines(ctx, item, listW - 28, 3));
        const totalH = measuredRows.reduce((acc, ls) => acc + ls.length * lStep + lGap, -lGap);
        if (totalH <= availListH) break;
        lFont = Math.max(13.5, lFont * 0.92);
        lStep = lFont * 1.28;
        lGap = Math.max(7, lGap * 0.85);
      }

      let cursorY = listTop;
      targets.forEach((_, idx) => {
        const lines = measuredRows[idx];
        const localP = clamp01((sp - idx * 0.055) / 0.22);
        const eased = easeOutQuart(localP);
        ctx.save();
        ctx.globalAlpha = alpha * eased;
        const yOff = (1 - eased) * 12;

        ctx.fillStyle = palette.accent;
        ctx.beginPath();
        ctx.arc(padX + 6, cursorY + lFont * 0.58 + yOff, 4, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = palette.ink;
        ctx.font = `500 ${lFont}px ${font.bodyFamily}`;
        ctx.textAlign = 'left';
        lines.forEach((l, li) => ctx.fillText(l, padX + 22, cursorY + yOff + li * lStep));
        cursorY += lines.length * lStep + lGap;
        ctx.restore();
      });

      // Right framed authorities / partners encounter photo strictly inside frame
      if (assets.secondaryImg) {
        const imgW = width - padX * 2 - listW - 40;
        const imgH = Math.min(340, Math.max(180, safeBottom - listTop - 52));
        const imgX = padX + listW + 40;
        const imgY = listTop + 4;
        const imgAlpha = easeOutQuart(clamp01((sp - 0.1) / 0.3));
        ctx.save();
        ctx.globalAlpha = alpha * imgAlpha;
        drawEditorialCard(ctx, imgX - 10, imgY - 10, imgW + 20, imgH + 46, palette.primary, palette.accent, 'top', 8);

        ctx.save();
        ctx.beginPath();
        ctx.roundRect(imgX, imgY, imgW, imgH, 4);
        ctx.clip();
        drawCoverImage(
          ctx,
          assets.secondaryImg,
          imgX,
          imgY,
          imgW,
          imgH,
          50,
          state.secondaryPhotoOffsetY,
          1.03 + easeInOutSine(sp) * 0.05,
          false
        );
        ctx.restore();

        ctx.fillStyle = palette.muted;
        ctx.font = `italic 500 13.5px ${font.displayFamily}`;
        ctx.textAlign = 'center';
        ctx.fillText(
          state.secondaryPhotoCaption || 'Échanges & rencontres avec des partenaires',
          imgX + imgW / 2,
          imgY + imgH + 11
        );
        ctx.restore();
      }
    } else {
      const cardW = width - padX * 2;
      const availListH = Math.max(220, safeBottom - listTop);
      let itemFontSize = isPortrait ? 20.5 : 13.8;
      let lineStep = isPortrait ? 27.5 : 17.8;
      let rowPadY = isPortrait ? 13 : 6.5;
      let rowGap = isPortrait ? 11 : 5.5;
      let measuredCards: { lines: string[]; boxH: number }[] = [];

      for (let attempt = 0; attempt < 7; attempt++) {
        ctx.font = `500 ${itemFontSize}px ${font.bodyFamily}`;
        measuredCards = targets.map((item) => {
          const lines = wrapLines(ctx, item, cardW - (isPortrait ? 52 : 34), 3);
          const boxH = lines.length * lineStep + rowPadY * 2 - 3;
          return { lines, boxH };
        });
        const totalH =
          measuredCards.reduce((acc, c) => acc + c.boxH, 0) +
          rowGap * Math.max(0, measuredCards.length - 1);
        if (totalH <= availListH) break;
        itemFontSize = Math.max(11.5, itemFontSize * 0.92);
        lineStep = itemFontSize * 1.28;
        rowPadY = Math.max(4.5, rowPadY * 0.88);
        rowGap = Math.max(4, rowGap * 0.88);
      }

      let cursorY = listTop;
      measuredCards.forEach(({ lines, boxH }, idx) => {
        const localP = clamp01((sp - idx * 0.055) / 0.22);
        const eased = easeOutQuart(localP);
        const yOff = (1 - eased) * 14;

        ctx.save();
        ctx.globalAlpha = alpha * eased;
        drawEditorialCard(ctx, padX, cursorY + yOff, cardW, boxH, palette.primary, palette.accent, 'left', 6);

        ctx.fillStyle = palette.accent;
        ctx.beginPath();
        ctx.arc(
          padX + (isPortrait ? 20 : 14),
          cursorY + yOff + rowPadY + itemFontSize * 0.52,
          isPortrait ? 4 : 3,
          0,
          Math.PI * 2
        );
        ctx.fill();

        ctx.fillStyle = palette.ink;
        ctx.font = `500 ${itemFontSize}px ${font.bodyFamily}`;
        ctx.textAlign = 'left';
        lines.forEach((l, li) =>
          ctx.fillText(l, padX + (isPortrait ? 34 : 24), cursorY + yOff + rowPadY + li * lineStep)
        );
        ctx.restore();
        cursorY += boxH + rowGap;
      });
    }

    ctx.restore();
    drawSceneTransitionVeil(ctx, width, height, sp, palette.darkCanvas, brightGold, 0.085, 0.085);
    drawGlobalChrome(false);
    ctx.restore();
    return;
  }

  // =========================================================================
  // SCENE 8 — CLÔTURE, VOTE & QR CODE INTERACTIF
  // =========================================================================
  const alpha = sceneOpacity(sp, 0.12, 0.04);
  const effectiveQrLabel = (state.qrLabel || '').trim() || 'PROGRAMME INTERACTIF';
  ctx.fillStyle = palette.darkCanvas;
  ctx.fillRect(0, 0, width, height);

  const breathe = 0.5 + 0.5 * Math.sin(sp * Math.PI * 2);
  const bgGlow = ctx.createRadialGradient(
    width / 2,
    height * 0.5,
    minDim * 0.04,
    width / 2,
    height * 0.5,
    Math.max(width, height) * 0.72
  );
  bgGlow.addColorStop(0, hexToRgba(palette.accent, 0.16 + breathe * 0.06));
  bgGlow.addColorStop(0.55, hexToRgba(palette.primary, 0.36));
  bgGlow.addColorStop(1, 'rgba(0,0,0,0.34)');
  ctx.fillStyle = bgGlow;
  ctx.fillRect(0, 0, width, height);

  drawAmbientLightSweep(ctx, width, height, sp * 0.8 + 0.1, palette.accent, true);
  drawAmbientBokeh(ctx, width, height, t * 2.2, brightGold, true, 16);
  drawOuterFrame(
    ctx,
    width,
    height,
    hexToRgba(brightGold, 0.38),
    margin,
    hexToRgba(brightGold, 0.88),
    clamp01(sp / 0.25)
  );

  ctx.save();
  ctx.globalAlpha = alpha;
  const lift = (1 - easeOutQuart(clamp01(sp / 0.28))) * 18;

  if (isLandscape) {
    const leftX = margin + 74;
    const qrBox = 282;
    const qrX = width - margin - 74 - qrBox;
    const qrY = (height - qrBox) / 2 - 18;

    drawEmblem106(ctx, leftX + 48, height * 0.26, 48, palette, font, assets.logoImg, true, 1);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 50px ${font.displayFamily}`;
    const vLines = wrapLines(ctx, state.voteCallout, qrX - leftX - 48, 2);
    vLines.forEach((l, i) => ctx.fillText(l, leftX, height * 0.4 + i * 58 + lift));

    const ruleY = height * 0.4 + vLines.length * 58 + 12 + lift;
    drawGoldGlintRule(ctx, leftX, leftX + 120, ruleY, brightGold, sp, 2.2);

    const metaY = ruleY + 22;
    ctx.fillStyle = brightGold;
    ctx.font = `700 26px ${font.displayFamily}`;
    ctx.fillText(state.candidateName, leftX, metaY);

    ctx.fillStyle = 'rgba(248,245,238,0.88)';
    ctx.font = `400 20px ${font.bodyFamily}`;
    ctx.fillText(state.roleTitle, leftX, metaY + 38);
    ctx.fillText(`${state.electionDate} · ${state.contactHandle}`, leftX, metaY + 68);

    // Luminous breathing aura behind QR card
    const qrAura = ctx.createRadialGradient(
      qrX + qrBox / 2,
      qrY + qrBox / 2,
      qrBox * 0.3,
      qrX + qrBox / 2,
      qrY + qrBox / 2,
      qrBox * 0.95
    );
    qrAura.addColorStop(0, hexToRgba(brightGold, 0.26 + breathe * 0.1));
    qrAura.addColorStop(1, hexToRgba(brightGold, 0));
    ctx.fillStyle = qrAura;
    ctx.fillRect(qrX - 90, qrY - 90, qrBox + 180, qrBox + 220);

    // Crisp elevated white QR card
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.36)';
    ctx.shadowBlur = 28;
    ctx.shadowOffsetY = 10;
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.roundRect(qrX - 18, qrY - 18, qrBox + 36, qrBox + 78, 12);
    ctx.fill();
    ctx.restore();

    if (assets.qrCanvas) {
      ctx.drawImage(assets.qrCanvas, qrX, qrY, qrBox, qrBox);
    }
    ctx.fillStyle = palette.primary;
    ctx.font = `700 15.5px ${font.bodyFamily}`;
    ctx.textAlign = 'center';
    drawLetterSpaced(ctx, effectiveQrLabel.toUpperCase(), qrX + qrBox / 2, qrY + qrBox + 24, 1.3, 'center');
  } else {
    const emblemR = isPortrait ? 56 : 40;
    const emblemY = isPortrait ? height * 0.15 : height * 0.135;
    drawEmblem106(ctx, width / 2, emblemY, emblemR, palette, font, assets.logoImg, true, 1);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = brightGold;
    ctx.font = `700 ${isPortrait ? 18 : 13.5}px ${font.bodyFamily}`;
    drawLetterSpaced(
      ctx,
      state.candidateSubtitle.toUpperCase(),
      width / 2,
      emblemY + emblemR + (isPortrait ? 24 : 14),
      1.8,
      'center'
    );

    ctx.fillStyle = '#FFFFFF';
    const vcSize = isPortrait ? 46 : 33;
    ctx.font = `700 ${vcSize}px ${font.displayFamily}`;
    const vLines = wrapLines(ctx, state.voteCallout, width - margin * 3.2, 2);
    const vcY = emblemY + emblemR + (isPortrait ? 64 : 40) + lift;
    vLines.forEach((l, i) => ctx.fillText(l, width / 2, vcY + i * (vcSize * 1.15)));

    // Luminous breathing halo + crisp white QR code card fitted strictly inside frame
    const qrY = vcY + vLines.length * (vcSize * 1.15) + (isPortrait ? 44 : 22);
    const sigBlockH = isPortrait ? 92 : 58;
    const qrCardBottomExtra = isPortrait ? 56 : 38;
    const maxQrSize = Math.max(136, safeBottom - qrY - qrCardBottomExtra - sigBlockH - (isPortrait ? 22 : 14));
    const qrSize = Math.min(isPortrait ? 274 : 186, maxQrSize);
    const qrX = (width - qrSize) / 2;

    const qrAura = ctx.createRadialGradient(
      width / 2,
      qrY + qrSize / 2,
      qrSize * 0.3,
      width / 2,
      qrY + qrSize / 2,
      qrSize * 0.95
    );
    qrAura.addColorStop(0, hexToRgba(brightGold, 0.25 + breathe * 0.1));
    qrAura.addColorStop(1, hexToRgba(brightGold, 0));
    ctx.fillStyle = qrAura;
    ctx.fillRect(qrX - 90, qrY - 90, qrSize + 180, qrSize + 200);

    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.4)';
    ctx.shadowBlur = 28;
    ctx.shadowOffsetY = 10;
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.roundRect(qrX - 16, qrY - 16, qrSize + 32, qrSize + (isPortrait ? 68 : 50), 12);
    ctx.fill();
    ctx.restore();

    if (assets.qrCanvas) {
      ctx.drawImage(assets.qrCanvas, qrX, qrY, qrSize, qrSize);
    }
    ctx.fillStyle = palette.primary;
    ctx.font = `700 ${isPortrait ? 15.5 : 12}px ${font.bodyFamily}`;
    drawLetterSpaced(
      ctx,
      effectiveQrLabel.toUpperCase(),
      width / 2,
      qrY + qrSize + (isPortrait ? 20 : 12),
      1.3,
      'center'
    );

    // Bottom contact signature strictly inside frame
    const sigY = qrY + qrSize + (isPortrait ? 82 : 52);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 ${isPortrait ? 31 : 22}px ${font.displayFamily}`;
    ctx.fillText(state.candidateName, width / 2, sigY);

    ctx.fillStyle = 'rgba(248,245,238,0.88)';
    ctx.font = `400 ${isPortrait ? 19.5 : 14}px ${font.bodyFamily}`;
    ctx.fillText(`${state.contactHandle} · ${state.electionDate}`, width / 2, sigY + (isPortrait ? 40 : 26));
  }

  ctx.restore();
  drawSceneTransitionVeil(ctx, width, height, sp, palette.darkCanvas, brightGold, 0.085, 0.0);
  drawGlobalChrome(true);
  ctx.restore();
}
