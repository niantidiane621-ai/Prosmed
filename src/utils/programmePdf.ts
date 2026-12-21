import { jsPDF } from 'jspdf';
import type { CampaignState, PaletteConfig } from '../types/campaign';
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
  resolveActivePalette,
} from '../data/presets';
import { DEFAULT_EMBLEM_SCALE, DEFAULT_EMBLEM_URL } from '../components/ProsmedEmblem';

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [17, 37, 69];
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

async function loadImageToCanvasDataUrl(
  src: string,
  targetW: number,
  targetH: number,
  offsetX = 50,
  offsetY = 30,
  zoom = 1,
  grayscale = false,
  format: 'jpeg' | 'png' = 'jpeg'
): Promise<string | null> {
  if (!src) return null;
  let objUrl: string | null = null;
  try {
    let imgSrc = src;
    if (!src.startsWith('data:')) {
      const resp = await fetch(src, { credentials: 'same-origin' });
      if (!resp.ok) return null;
      const blob = await resp.blob();
      objUrl = URL.createObjectURL(blob);
      imgSrc = objUrl;
    }
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('image decode error'));
      img.src = imgSrc;
    });

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const natRatio = img.naturalWidth / Math.max(1, img.naturalHeight);
    const boxRatio = targetW / targetH;
    let baseW = targetW;
    let baseH = targetH;
    if (natRatio > boxRatio) {
      baseH = targetH;
      baseW = baseH * natRatio;
    } else {
      baseW = targetW;
      baseH = baseW / natRatio;
    }
    const posX = Math.max(0, Math.min(1, offsetX / 100));
    const posY = Math.max(0, Math.min(1, offsetY / 100));
    const dx = (targetW - baseW) * posX;
    const dy = (targetH - baseH) * posY;
    const ox = targetW * posX;
    const oy = targetH * posY;

    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(zoom, zoom);
    ctx.translate(-ox, -oy);
    ctx.drawImage(img, dx, dy, baseW, baseH);
    ctx.restore();

    if (grayscale) {
      const data = ctx.getImageData(0, 0, targetW, targetH);
      const px = data.data;
      for (let i = 0; i < px.length; i += 4) {
        const lum = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
        const c = Math.max(0, Math.min(255, (lum - 128) * 1.05 + 128));
        px[i] = c;
        px[i + 1] = c;
        px[i + 2] = c;
      }
      ctx.putImageData(data, 0, 0);
    }

    return format === 'png'
      ? canvas.toDataURL('image/png')
      : canvas.toDataURL('image/jpeg', 0.9);
  } catch {
    return null;
  } finally {
    if (objUrl) URL.revokeObjectURL(objUrl);
  }
}

async function loadCircularCrestToPng(
  src: string,
  size = 400,
  zoom = DEFAULT_EMBLEM_SCALE,
  circular = true
): Promise<string | null> {
  if (!src) return null;
  let objUrl: string | null = null;
  try {
    let imgSrc = src;
    if (!src.startsWith('data:')) {
      const resp = await fetch(src, { credentials: 'same-origin' });
      if (!resp.ok) return null;
      const blob = await resp.blob();
      objUrl = URL.createObjectURL(blob);
      imgSrc = objUrl;
    }
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('emblem decode error'));
      img.src = imgSrc;
    });

    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.clearRect(0, 0, size, size);
    ctx.save();
    if (circular) {
      ctx.beginPath();
      ctx.arc(size / 2, size / 2, size / 2 - 2, 0, Math.PI * 2);
      ctx.closePath();
      ctx.clip();
    }

    const natRatio = img.naturalWidth / Math.max(1, img.naturalHeight);
    let drawW = size * zoom;
    let drawH = size * zoom;
    if (circular) {
      if (natRatio > 1) {
        drawW = drawH * natRatio;
      } else {
        drawH = drawW / natRatio;
      }
    } else if (natRatio > 1) {
      drawW = size;
      drawH = size / natRatio;
    } else {
      drawH = size;
      drawW = size * natRatio;
    }

    ctx.drawImage(img, (size - drawW) / 2, (size - drawH) / 2, drawW, drawH);
    ctx.restore();

    if (circular) {
      ctx.save();
      ctx.strokeStyle = 'rgba(212, 175, 95, 0.55)';
      ctx.lineWidth = Math.max(2, size * 0.012);
      ctx.beginPath();
      ctx.arc(size / 2, size / 2, size / 2 - ctx.lineWidth, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    return canvas.toDataURL('image/png');
  } catch {
    return null;
  } finally {
    if (objUrl) URL.revokeObjectURL(objUrl);
  }
}

function renderCrestToPng(palette: PaletteConfig, size = 320): string {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const cx = size / 2;
  const cy = size / 2;
  const s = size / 120;
  const px = (v: number) => v * s;
  const lightCream = '#F5F1E8';

  ctx.save();
  // Medallion rings
  ctx.strokeStyle = palette.accent;
  ctx.lineWidth = 2.0 * s;
  ctx.beginPath();
  ctx.arc(cx, cy, 57.5 * s, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = palette.accent;
  ctx.lineWidth = 1.0 * s;
  ctx.beginPath();
  ctx.arc(cx, cy, 51.8 * s, 0, Math.PI * 2);
  ctx.stroke();

  // Coin-edge pearls
  for (let i = 0; i < 36; i++) {
    const a = (i * Math.PI * 2) / 36;
    const isCard = i % 9 === 0;
    ctx.fillStyle = isCard ? palette.accent : lightCream;
    ctx.globalAlpha = isCard ? 0.95 : 0.42;
    ctx.beginPath();
    ctx.arc(
      cx + Math.cos(a) * 54.8 * s,
      cy + Math.sin(a) * 54.8 * s,
      (isCard ? 1.35 : 0.65) * s,
      0,
      Math.PI * 2
    );
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Laurel arcs
  ctx.strokeStyle = palette.accent;
  ctx.lineWidth = 1.2 * s;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(px(34), px(90));
  ctx.bezierCurveTo(px(21), px(79), px(15.5), px(64), px(17), px(48));
  ctx.bezierCurveTo(px(18.2), px(37), px(23), px(28), px(30), px(22));
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(px(86), px(90));
  ctx.bezierCurveTo(px(99), px(79), px(104.5), px(64), px(103), px(48));
  ctx.bezierCurveTo(px(101.8), px(37), px(97), px(28), px(90), px(22));
  ctx.stroke();

  // Laurel leaves
  const leafAngles = [144, 159, 174, 189, 204, 219];
  ctx.fillStyle = palette.accent;
  for (const deg of leafAngles) {
    const rad = (deg * Math.PI) / 180;
    const bx = 60 + Math.cos(rad) * 44.5;
    const by = 60 + Math.sin(rad) * 44.5;
    for (const side of [0, 1]) {
      ctx.save();
      ctx.translate(px(side === 0 ? bx : 120 - bx), px(by));
      ctx.rotate(((side === 0 ? deg - 115 : 295 - deg) * Math.PI) / 180);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(3.8 * s, -2.8 * s, 7.6 * s, -2.6 * s, 10.2 * s, 0);
      ctx.bezierCurveTo(7.6 * s, 2.6 * s, 3.8 * s, 2.8 * s, 0, 0);
      ctx.fill();
      ctx.restore();
    }
  }

  // Cupped hands
  ctx.strokeStyle = lightCream;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 2.8 * s;
  ctx.beginPath();
  ctx.moveTo(px(32.5), px(39.5));
  ctx.bezierCurveTo(px(30.4), px(47.6), px(33.4), px(55.8), px(42.6), px(60.4));
  ctx.bezierCurveTo(px(47.8), px(63.0), px(53.5), px(63.4), px(58.2), px(62.6));
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(px(87.5), px(39.5));
  ctx.bezierCurveTo(px(89.6), px(47.6), px(86.6), px(55.8), px(77.4), px(60.4));
  ctx.bezierCurveTo(px(72.2), px(63.0), px(66.5), px(63.4), px(61.8), px(62.6));
  ctx.stroke();

  // Heart
  ctx.fillStyle = palette.accent;
  ctx.beginPath();
  ctx.moveTo(px(60), px(56.2));
  ctx.bezierCurveTo(px(60), px(56.2), px(43.4), px(45.8), px(43.4), px(35.4));
  ctx.bezierCurveTo(px(43.4), px(29.0), px(48.2), px(24.8), px(53.5), px(24.8));
  ctx.bezierCurveTo(px(56.8), px(24.8), px(59.0), px(26.8), px(60), px(29.0));
  ctx.bezierCurveTo(px(61.0), px(26.8), px(63.2), px(24.8), px(66.5), px(24.8));
  ctx.bezierCurveTo(px(71.8), px(24.8), px(76.6), px(29.0), px(76.6), px(35.4));
  ctx.bezierCurveTo(px(76.6), px(45.8), px(60), px(56.2), px(60), px(56.2));
  ctx.closePath();
  ctx.fill();

  // Precision ECG line
  ctx.strokeStyle = palette.darkCanvas;
  ctx.lineWidth = 2.1 * s;
  ctx.beginPath();
  ctx.moveTo(px(41.5), px(39.2));
  ctx.lineTo(px(48.2), px(39.2));
  ctx.lineTo(px(51.4), px(34.8));
  ctx.lineTo(px(54.6), px(45.4));
  ctx.lineTo(px(58.6), px(30.2));
  ctx.lineTo(px(62.4), px(44.2));
  ctx.lineTo(px(65.4), px(39.2));
  ctx.lineTo(px(78.5), px(39.2));
  ctx.stroke();

  // Hairline + diamond
  ctx.strokeStyle = palette.accent;
  ctx.lineWidth = 1.1 * s;
  ctx.beginPath();
  ctx.moveTo(px(36), px(68.5));
  ctx.lineTo(px(54.2), px(68.5));
  ctx.moveTo(px(65.8), px(68.5));
  ctx.lineTo(px(84), px(68.5));
  ctx.stroke();
  ctx.fillStyle = palette.accent;
  ctx.beginPath();
  ctx.moveTo(px(60), px(65.6));
  ctx.lineTo(px(62.9), px(68.5));
  ctx.lineTo(px(60), px(71.4));
  ctx.lineTo(px(57.1), px(68.5));
  ctx.closePath();
  ctx.fill();

  // 106 serif monogram
  ctx.fillStyle = lightCream;
  ctx.font = `700 ${Math.round(26 * s)}px Georgia, serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText('106', cx, px(91.5));

  ctx.restore();
  return canvas.toDataURL('image/png');
}

/**
 * Builds the 2-page A4 campaign programme jsPDF document.
 */
export async function buildProgrammePdfDoc(
  state: CampaignState,
  options?: {
    webProgrammeUrl?: string;
    crestDataUrl?: string;
    crestFormat?: 'PNG' | 'JPEG';
    portraitDataUrl?: string;
    authoritiesDataUrl?: string;
  }
): Promise<jsPDF> {
  const palette = resolveActivePalette(state);
  const primary = hexToRgb(palette.primary);
  const accent = hexToRgb(palette.accent);
  const surface = hexToRgb(palette.surface);
  const darkCanvas = hexToRgb(palette.darkCanvas);
  const ink = hexToRgb(palette.ink);
  const muted = hexToRgb(palette.muted);

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageW = 210;
  const pageH = 297;
  const margin = 18;
  const contentW = pageW - margin * 2;

  const [portraitData, authoritiesData, loadedCrest] = await Promise.all([
    options?.portraitDataUrl
      ? Promise.resolve(options.portraitDataUrl)
      : loadImageToCanvasDataUrl(
          state.photoUrl,
          540,
          700,
          state.photoOffsetX,
          state.photoOffsetY,
          Math.max(1, state.photoScale * 0.92),
          state.photoGrayscale,
          'jpeg'
        ),
    options?.authoritiesDataUrl
      ? Promise.resolve(options.authoritiesDataUrl)
      : state.showSecondaryPhoto && state.secondaryPhotoUrl
        ? loadImageToCanvasDataUrl(
            state.secondaryPhotoUrl,
            640,
            360,
            50,
            state.secondaryPhotoOffsetY,
            1,
            state.photoGrayscale,
            'jpeg'
          )
        : Promise.resolve(null),
    options?.crestDataUrl
      ? Promise.resolve(options.crestDataUrl)
      : loadCircularCrestToPng(
          state.logoUrl || DEFAULT_EMBLEM_URL,
          400,
          state.logoUrl ? 1 : DEFAULT_EMBLEM_SCALE,
          !state.logoUrl
        ),
  ]);

  const crestPng = loadedCrest || renderCrestToPng(palette, 320);
  const crestFormat: 'PNG' | 'JPEG' = loadedCrest && options?.crestFormat ? options.crestFormat : 'PNG';

  // ===========================================================================
  // PAGE 1 : COUVERTURE ÉDITORIALE & VISION
  // ===========================================================================
  doc.setFillColor(...surface);
  doc.rect(0, 0, pageW, pageH, 'F');

  // Deep botanical cover header band
  const heroH = 104;
  doc.setFillColor(...darkCanvas);
  doc.rect(0, 0, pageW, heroH, 'F');

  // Brass bottom rule
  doc.setFillColor(...accent);
  doc.rect(0, heroH, pageW, 1.6, 'F');

  // Subtle double inset border inside cover header
  doc.setDrawColor(...accent);
  doc.setLineWidth(0.25);
  doc.rect(10, 10, pageW - 20, heroH - 18);

  // Crest emblem
  if (crestPng) {
    doc.addImage(crestPng, crestFormat, margin, 17, 26, 26);
  }

  // Top campaign motto
  doc.setTextColor(...accent);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text(TOP_CAMPAIGN_MOTTO.toUpperCase(), margin + 32, 24);

  doc.setTextColor(245, 241, 232);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(`${state.associationName}  ·  ${state.candidateSubtitle}`, margin + 32, 30.5);

  doc.setFontSize(8.5);
  doc.setTextColor(210, 204, 192);
  doc.text(`Programme détaillé (PDF)  ·  ${state.electionDate}`, margin + 32, 36.5);

  // Monumental Candidate Name & Role
  const nameMaxW = portraitData ? 116 : contentW;
  doc.setTextColor(255, 255, 255);
  doc.setFont('times', 'bold');
  doc.setFontSize(34);
  const nameLines = doc.splitTextToSize(state.candidateName, nameMaxW);
  doc.text(nameLines, margin, 60);

  const afterNameY = 60 + nameLines.length * 11.5;
  doc.setDrawColor(...accent);
  doc.setLineWidth(0.5);
  doc.line(margin, afterNameY - 4, margin + 52, afterNameY - 4);

  doc.setTextColor(...accent);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.text(state.roleTitle.toUpperCase(), margin, afterNameY + 3.5);

  doc.setTextColor(235, 231, 222);
  doc.setFont('times', 'italic');
  doc.setFontSize(13.5);
  const sloganLines = doc.splitTextToSize(`« ${state.slogan} »`, nameMaxW);
  doc.text(sloganLines, margin, afterNameY + 13);

  // Candidate Portrait framed on right side
  if (portraitData) {
    const px = pageW - margin - 52;
    const py = 20;
    const pw = 52;
    const ph = 68;
    doc.setDrawColor(...accent);
    doc.setLineWidth(0.6);
    doc.rect(px - 1.5, py - 1.5, pw + 3, ph + 3);
    doc.addImage(portraitData, 'JPEG', px, py, pw, ph);
  }

  // Poetic Couplet Band
  let y = heroH + 9;
  doc.setDrawColor(...accent);
  doc.setLineWidth(0.35);
  doc.line(margin, y, pageW - margin, y);
  doc.setTextColor(...primary);
  doc.setFont('times', 'italic');
  doc.setFontSize(11.6);
  doc.text(`« ${POETIC_COUPLET_LINE_1}`, pageW / 2, y + 6.8, { align: 'center' });
  const couplet2Lines = doc.splitTextToSize(`${POETIC_COUPLET_LINE_2} »`, contentW - 8);
  doc.text(couplet2Lines, pageW / 2, y + 12.6, { align: 'center' });
  y += 12.6 + couplet2Lines.length * 5.1 + 1.4;
  doc.line(margin, y, pageW - margin, y);

  // Section 01 : Vision & Message
  y += 8.5;
  doc.setTextColor(...accent);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.4);
  doc.text('01  ·  NOTRE VISION', margin, y);

  y += 6;
  doc.setTextColor(...ink);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  const visionParagraphs = state.visionStatement.split(/\n+/);
  for (const para of visionParagraphs) {
    const trimmed = para.trim();
    if (!trimmed) continue;
    const wrapped = doc.splitTextToSize(trimmed, contentW);
    doc.text(wrapped, margin, y);
    y += wrapped.length * 4.45 + 2.2;
  }

  // Highlight Callout: External Relations as PROSMED's showcase
  y += 1.6;
  doc.setFont('times', 'italic');
  doc.setFontSize(9.8);
  const vitrineLines = doc.splitTextToSize(`« ${EXTERNAL_RELATIONS_VITRINE_QUOTE} »`, contentW - 12);
  const vitrineBoxH = 9.5 + vitrineLines.length * 4.55;
  doc.setFillColor(255, 255, 255);
  doc.rect(margin, y, contentW, vitrineBoxH, 'F');
  doc.setFillColor(...accent);
  doc.rect(margin, y, 1.5, vitrineBoxH, 'F');
  doc.setTextColor(...accent);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.1);
  doc.text('NOTRE RESPONSABILITÉ', margin + 5.5, y + 4.8);
  doc.setTextColor(...primary);
  doc.setFont('times', 'italic');
  doc.setFontSize(9.8);
  doc.text(vitrineLines, margin + 5.5, y + 9.4);
  y += vitrineBoxH + 5.5;

  // Ceremonial Gratitude Box
  const gBoxH = 51;
  doc.setFillColor(...darkCanvas);
  doc.rect(margin, y, contentW, gBoxH, 'F');
  doc.setDrawColor(...accent);
  doc.setLineWidth(0.45);
  doc.rect(margin + 2.5, y + 2.5, contentW - 5, gBoxH - 5);

  doc.setTextColor(...accent);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  doc.text(GRATITUDE_KICKER, pageW / 2, y + 10, { align: 'center' });

  doc.setTextColor(255, 255, 255);
  doc.setFont('times', 'bold');
  doc.setFontSize(14.5);
  doc.text(GRATITUDE_TITLE, pageW / 2, y + 17.2, { align: 'center' });

  doc.setFont('times', 'italic');
  doc.setFontSize(9.4);
  let gy = y + 24;
  GRATITUDE_LINES.forEach((line, idx) => {
    const isFinal = idx >= GRATITUDE_LINES.length - 2;
    doc.setTextColor(...(isFinal ? accent : ([236, 231, 222] as [number, number, number])));
    doc.text(line, pageW / 2, gy, { align: 'center' });
    gy += isFinal ? 4.7 : 4.25;
  });

  // Page 1 footer
  doc.setDrawColor(190, 183, 170);
  doc.setLineWidth(0.25);
  doc.line(margin, pageH - 16, pageW - margin, pageH - 16);
  doc.setTextColor(...muted);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(`${state.candidateName}  ·  ${state.roleTitle}`, margin, pageH - 10.5);
  doc.text('Page 1 / 2', pageW - margin, pageH - 10.5, { align: 'right' });

  // ===========================================================================
  // PAGE 2 : ENGAGEMENTS, FEUILLE DE ROUTE & PARTENAIRES
  // ===========================================================================
  doc.addPage();
  doc.setFillColor(...surface);
  doc.rect(0, 0, pageW, pageH, 'F');

  // Top hairline band
  doc.setFillColor(...primary);
  doc.rect(0, 0, pageW, 16, 'F');
  doc.setFillColor(...accent);
  doc.rect(0, 16, pageW, 1.1, 'F');

  doc.setTextColor(245, 241, 232);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.text(TOP_CAMPAIGN_MOTTO.toUpperCase(), margin, 10.2);
  doc.setTextColor(...accent);
  doc.text(state.electionDate.toUpperCase(), pageW - margin, 10.2, { align: 'right' });

  // Section 02 : Engagements concrets (3 non-repetitive pillars)
  y = 26;
  doc.setTextColor(...accent);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.text('02  ·  ENGAGEMENTS PRIORITAIRES', margin, y);

  y += 7;
  doc.setTextColor(...primary);
  doc.setFont('times', 'bold');
  doc.setFontSize(18.5);
  doc.text('Trois engagements concrets', margin, y);

  y += 6;
  for (const pillar of state.pillars.slice(0, 3)) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.3);
    const sumLines = doc.splitTextToSize(pillar.summary, contentW - 22);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.1);
    const detLines = doc.splitTextToSize(pillar.details, contentW - 22);
    const cardH = Math.max(24, 13 + sumLines.length * 4.1 + detLines.length * 3.8);

    doc.setFillColor(255, 255, 255);
    doc.rect(margin, y, contentW, cardH, 'F');
    doc.setDrawColor(216, 209, 196);
    doc.setLineWidth(0.28);
    doc.rect(margin, y, contentW, cardH);

    // Top thin brass hairline
    doc.setFillColor(...accent);
    doc.rect(margin, y, contentW, 0.9, 'F');

    doc.setTextColor(...accent);
    doc.setFont('times', 'bold');
    doc.setFontSize(18);
    doc.text(pillar.number, margin + 5.5, y + 11);

    doc.setTextColor(...primary);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.6);
    doc.text(pillar.title, margin + 18, y + 8.5);

    doc.setTextColor(...ink);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.3);
    doc.text(sumLines, margin + 18, y + 13.2);

    doc.setTextColor(...muted);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.1);
    doc.text(detLines, margin + 18, y + 13.2 + sumLines.length * 4.0 + 1.5);

    y += cardH + 3.2;
  }

  // Section 03 : Objectifs concrets
  y += 2.2;
  doc.setTextColor(...accent);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.text('03  ·  NOS OBJECTIFS', margin, y);

  y += 6.0;
  doc.setTextColor(...primary);
  doc.setFont('times', 'bold');
  doc.setFontSize(16.0);
  doc.text('Des objectifs concrets et réalisables', margin, y);

  y += 3.8;
  for (const step of state.roadmap) {
    doc.setDrawColor(216, 209, 196);
    doc.setLineWidth(0.22);
    doc.line(margin, y, pageW - margin, y);

    doc.setTextColor(...accent);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.9);
    doc.text(step.period.toUpperCase(), margin, y + 5.0);

    doc.setTextColor(...primary);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.6);
    doc.text(step.title, margin + 35, y + 5.0);

    doc.setTextColor(...muted);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    const actLines = doc.splitTextToSize(step.action, contentW - 35);
    doc.text(actLines, margin + 35, y + 9.1);

    y += 8.0 + actLines.length * 3.45 + 1.5;
  }

  doc.setTextColor(...primary);
  doc.setFont('times', 'italic');
  doc.setFontSize(9.0);
  doc.text(`« ${OBJECTIVES_CLOSING_SLOGAN} »`, margin, y + 2.8);
  y += 5.4;

  // Section 04 : Partenaires & Photo de terrain
  y += 2.4;
  doc.setTextColor(...accent);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.text('04  ·  ÉCOSYSTÈME & PARTENAIRES SOLLICITÉS', margin, y);

  y += 4.6;
  doc.setTextColor(...primary);
  doc.setFont('times', 'italic');
  doc.setFontSize(9.1);
  const introLines = doc.splitTextToSize(PARTNERS_INTRO, contentW);
  doc.text(introLines, margin, y);
  y += introLines.length * 3.8 + 2.4;

  const colW = authoritiesData ? contentW * 0.58 : contentW;
  const ctaY = pageH - 38;
  let pyList = y;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  for (const target of state.partnerTargets) {
    const tLines = doc.splitTextToSize(target, colW - 5);
    if (pyList + tLines.length * 3.35 > ctaY - 2.5) {
      break;
    }
    doc.setFillColor(...accent);
    doc.circle(margin + 1.4, pyList - 1.1, 0.72, 'F');
    doc.setTextColor(...ink);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.text(tLines, margin + 4.5, pyList);
    pyList += tLines.length * 3.35 + 1.4;
  }

  if (authoritiesData) {
    const imgW = contentW * 0.39;
    const imgH = (imgW * 9) / 16;
    const imgX = pageW - margin - imgW;
    const imgY = y - 1;
    doc.setDrawColor(...accent);
    doc.setLineWidth(0.35);
    doc.rect(imgX - 0.9, imgY - 0.9, imgW + 1.8, imgH + 1.8);
    doc.addImage(authoritiesData, 'JPEG', imgX, imgY, imgW, imgH);
    doc.setTextColor(...muted);
    doc.setFont('times', 'italic');
    doc.setFontSize(7.4);
    const capLines = doc.splitTextToSize(
      state.secondaryPhotoCaption || 'Échanges avec autorités et partenaires',
      imgW
    );
    doc.text(capLines, imgX, imgY + imgH + 3.8);
  }

  // Final Vote Callout Strip
  const webLink =
    options?.webProgrammeUrl ||
    (typeof window !== 'undefined' ? `${window.location.origin}/#programme` : '');

  doc.setFillColor(...primary);
  doc.rect(margin, ctaY, contentW, 20, 'F');
  doc.setFillColor(...accent);
  doc.rect(margin, ctaY, contentW, 1.2, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('times', 'bold');
  doc.setFontSize(13.2);
  doc.text(state.voteCallout, margin + 6.5, ctaY + 9.2);

  doc.setTextColor(...accent);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.4);
  doc.text(`${state.electionDate}  ·  ${state.contactHandle}`, margin + 6.5, ctaY + 15.8);

  doc.setTextColor(235, 231, 222);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.text(state.contactEmail, pageW - margin - 6.5, ctaY + 9.2, { align: 'right' });

  if (webLink && webLink.startsWith('http')) {
    doc.setTextColor(...accent);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    const linkLabel = 'Voir aussi la version web du programme';
    const linkW = doc.getTextWidth(linkLabel);
    doc.textWithLink(linkLabel, pageW - margin - 6.5 - linkW, ctaY + 15.8, { url: webLink });
  }

  // Page 2 footer
  doc.setDrawColor(190, 183, 170);
  doc.setLineWidth(0.25);
  doc.line(margin, pageH - 15, pageW - margin, pageH - 15);
  doc.setTextColor(...muted);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.text(`${state.associationName}  ·  ${state.candidateSubtitle}`, margin, pageH - 9.8);
  doc.text('Page 2 / 2', pageW - margin, pageH - 9.8, { align: 'right' });

  return doc;
}

export async function downloadProgrammePdf(state: CampaignState): Promise<void> {
  const doc = await buildProgrammePdfDoc(state);
  const slug = (state.candidateName || 'prosmed')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-');
  doc.save(`programme-detaille-${slug}-prosmed.pdf`);
}

export async function buildProgrammePdfBase64(state: CampaignState): Promise<string> {
  const doc = await buildProgrammePdfDoc(state);
  const dataUri = doc.output('datauristring');
  const commaIdx = dataUri.indexOf(',');
  return commaIdx >= 0 ? dataUri.slice(commaIdx + 1) : dataUri;
}

export async function saveProgrammePdfToServer(state: CampaignState): Promise<string> {
  const pdfBase64 = await buildProgrammePdfBase64(state);
  const response = await fetch('/api/programme-pdf', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pdfBase64 }),
  });
  if (!response.ok) {
    throw new Error('Impossible d’enregistrer le PDF sur le serveur.');
  }
  const data = (await response.json()) as { url?: string };
  const relativeUrl = data.url || '/programme-prosmed.pdf';
  if (typeof window !== 'undefined') {
    return `${window.location.origin}${relativeUrl}`;
  }
  return relativeUrl;
}
