import { toCanvas } from 'html-to-image';
import { jsPDF } from 'jspdf';

const TRANSPARENT_PIXEL =
  'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

interface CornerRadii {
  tl: number;
  tr: number;
  br: number;
  bl: number;
}

interface CapturedPhotoJob {
  layer: 'underlay' | 'overlay';
  src: string;
  x: number;
  y: number;
  w: number;
  h: number;
  radii: CornerRadii;
  objectFit: string;
  posX: number;
  posY: number;
  zoom: number;
  filter: string;
  grayscale: boolean;
  vignette: boolean;
  fadeBottomColor: string | null;
  opacity: number;
  fallbackImg: HTMLImageElement;
}

interface SavedDomState {
  restore: () => void;
}

function parseObjectPosition(raw: string): { x: number; y: number } {
  const parts = raw.trim().split(/\s+/);
  const parsePart = (p: string | undefined, fallback: number): number => {
    if (!p) return fallback;
    if (p === 'left' || p === 'top') return 0;
    if (p === 'center') return 0.5;
    if (p === 'right' || p === 'bottom') return 1;
    if (p.endsWith('%')) {
      const n = parseFloat(p);
      return Number.isFinite(n) ? Math.max(0, Math.min(1, n / 100)) : fallback;
    }
    return fallback;
  };
  return {
    x: parsePart(parts[0], 0.5),
    y: parsePart(parts[1], 0.5),
  };
}

function parseScaleFromTransform(transform: string): number {
  if (!transform || transform === 'none') return 1;
  const matrixMatch = transform.match(/matrix\(([^)]+)\)/);
  if (matrixMatch) {
    const nums = matrixMatch[1].split(',').map((n) => parseFloat(n.trim()));
    if (nums.length >= 4 && Number.isFinite(nums[0]) && Number.isFinite(nums[1])) {
      return Math.max(0.1, Math.hypot(nums[0], nums[1]));
    }
  }
  const scaleMatch = transform.match(/scale\(([^,)]+)/);
  if (scaleMatch) {
    const s = parseFloat(scaleMatch[1]);
    if (Number.isFinite(s) && s > 0) return s;
  }
  return 1;
}

function parseRadiusValue(raw: string, refDim: number): number {
  if (!raw) return 0;
  const first = raw.trim().split(/\s+/)[0];
  if (!first) return 0;
  if (first.endsWith('%')) {
    const pct = parseFloat(first);
    return Number.isFinite(pct) ? (pct / 100) * refDim : 0;
  }
  const px = parseFloat(first);
  return Number.isFinite(px) ? Math.max(0, px) : 0;
}

function getClampedRadii(el: HTMLElement, w: number, h: number): CornerRadii {
  const cs = window.getComputedStyle(el);
  const ref = Math.min(w, h);
  let tl = parseRadiusValue(cs.borderTopLeftRadius, ref);
  let tr = parseRadiusValue(cs.borderTopRightRadius, ref);
  let br = parseRadiusValue(cs.borderBottomRightRadius, ref);
  let bl = parseRadiusValue(cs.borderBottomLeftRadius, ref);

  // Exact CSS Backgrounds & Borders overlap reduction factor
  const factors = [1];
  if (tl + tr > 0) factors.push(w / (tl + tr));
  if (bl + br > 0) factors.push(w / (bl + br));
  if (tl + bl > 0) factors.push(h / (tl + bl));
  if (tr + br > 0) factors.push(h / (tr + br));
  const f = Math.min(...factors);
  if (f < 1) {
    tl *= f;
    tr *= f;
    br *= f;
    bl *= f;
  }
  return { tl, tr, br, bl };
}

function getEffectiveOpacity(el: HTMLElement, stopAt: HTMLElement): number {
  let opacity = 1;
  let cur: HTMLElement | null = el;
  while (cur && cur !== stopAt) {
    const o = parseFloat(window.getComputedStyle(cur).opacity);
    if (Number.isFinite(o)) opacity *= o;
    cur = cur.parentElement;
  }
  return Math.max(0, Math.min(1, opacity));
}

function isClipContainer(el: HTMLElement | null, stopAt: HTMLElement): el is HTMLElement {
  if (!el || el === stopAt) return false;
  const cs = window.getComputedStyle(el);
  return cs.overflow === 'hidden' || cs.overflowX === 'hidden' || cs.overflowY === 'hidden';
}

function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: CornerRadii
) {
  ctx.beginPath();
  ctx.moveTo(x + r.tl, y);
  ctx.lineTo(x + w - r.tr, y);
  if (r.tr > 0) ctx.quadraticCurveTo(x + w, y, x + w, y + r.tr);
  ctx.lineTo(x + w, y + h - r.br);
  if (r.br > 0) ctx.quadraticCurveTo(x + w, y + h, x + w - r.br, y + h);
  ctx.lineTo(x + r.bl, y + h);
  if (r.bl > 0) ctx.quadraticCurveTo(x, y + h, x, y + h - r.bl);
  ctx.lineTo(x, y + r.tl);
  if (r.tl > 0) ctx.quadraticCurveTo(x, y, x + r.tl, y);
  ctx.closePath();
}

async function loadImageSafe(
  src: string,
  fallbackImg: HTMLImageElement
): Promise<{ img: HTMLImageElement; revoke?: () => void } | null> {
  if (src.startsWith('data:')) {
    try {
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('data image decode failed'));
        img.src = src;
      });
      return { img };
    } catch {
      return fallbackImg.complete && fallbackImg.naturalWidth > 0 ? { img: fallbackImg } : null;
    }
  }

  try {
    const resp = await fetch(src, { credentials: 'same-origin' });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const blob = await resp.blob();
    const objUrl = URL.createObjectURL(blob);
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('blob image decode failed'));
      img.src = objUrl;
    });
    return { img, revoke: () => URL.revokeObjectURL(objUrl) };
  } catch {
    return fallbackImg.complete && fallbackImg.naturalWidth > 0 ? { img: fallbackImg } : null;
  }
}

function drawGrayscaleToCanvas(source: HTMLCanvasElement): HTMLCanvasElement {
  const ctx = source.getContext('2d');
  if (!ctx) return source;
  try {
    const imgData = ctx.getImageData(0, 0, source.width, source.height);
    const d = imgData.data;
    for (let i = 0; i < d.length; i += 4) {
      const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      // Slight contrast punch matching CSS contrast(1.06)
      const c = Math.max(0, Math.min(255, (lum - 128) * 1.06 + 128));
      d[i] = c;
      d[i + 1] = c;
      d[i + 2] = c;
    }
    ctx.putImageData(imgData, 0, 0);
  } catch {
    // Ignore if canvas cannot be read
  }
  return source;
}

async function drawPhotoJob(
  targetCtx: CanvasRenderingContext2D,
  job: CapturedPhotoJob,
  pixelRatio: number
) {
  const loaded = await loadImageSafe(job.src, job.fallbackImg);
  if (!loaded) return;

  try {
    const dx = job.x * pixelRatio;
    const dy = job.y * pixelRatio;
    const dw = Math.max(1, Math.round(job.w * pixelRatio));
    const dh = Math.max(1, Math.round(job.h * pixelRatio));
    const scaledRadii: CornerRadii = {
      tl: job.radii.tl * pixelRatio,
      tr: job.radii.tr * pixelRatio,
      br: job.radii.br * pixelRatio,
      bl: job.radii.bl * pixelRatio,
    };

    const natW = Math.max(1, loaded.img.naturalWidth);
    const natH = Math.max(1, loaded.img.naturalHeight);
    const imgRatio = natW / natH;
    const boxRatio = dw / dh;

    // Render into an isolated offscreen canvas first so grayscale & opacity work on every browser
    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = dw;
    tempCanvas.height = dh;
    const tCtx = tempCanvas.getContext('2d');
    if (!tCtx) return;

    if (job.filter && job.filter !== 'none' && 'filter' in tCtx) {
      const effectiveFilter = job.grayscale
        ? job.filter.replace(/grayscale\([^)]*\)/g, '').trim()
        : job.filter;
      if (effectiveFilter) {
        tCtx.filter = effectiveFilter;
      }
    }

    if (job.objectFit === 'contain') {
      let cw = dw;
      let ch = dh;
      if (imgRatio > boxRatio) {
        cw = dw;
        ch = cw / imgRatio;
      } else {
        ch = dh;
        cw = ch * imgRatio;
      }
      tCtx.drawImage(loaded.img, (dw - cw) * 0.5, (dh - ch) * 0.5, cw, ch);
    } else {
      let baseW = dw;
      let baseH = dh;
      if (imgRatio > boxRatio) {
        baseH = dh;
        baseW = baseH * imgRatio;
      } else {
        baseW = dw;
        baseH = baseW / imgRatio;
      }
      const baseDx = (dw - baseW) * job.posX;
      const baseDy = (dh - baseH) * job.posY;
      const originX = dw * job.posX;
      const originY = dh * job.posY;

      tCtx.save();
      tCtx.translate(originX, originY);
      tCtx.scale(job.zoom, job.zoom);
      tCtx.translate(-originX, -originY);
      tCtx.drawImage(loaded.img, baseDx, baseDy, baseW, baseH);
      tCtx.restore();
    }

    if (job.grayscale) {
      drawGrayscaleToCanvas(tempCanvas);
    }

    if (job.vignette) {
      const vg = tCtx.createRadialGradient(
        dw * 0.5,
        dh * 0.42,
        Math.min(dw, dh) * 0.34,
        dw * 0.5,
        dh * 0.45,
        Math.max(dw, dh) * 0.72
      );
      vg.addColorStop(0, 'rgba(255, 250, 242, 0.03)');
      vg.addColorStop(1, 'rgba(42, 33, 26, 0.28)');
      tCtx.fillStyle = vg;
      tCtx.fillRect(0, 0, dw, dh);
    }

    if (job.fadeBottomColor) {
      const cleanHex = job.fadeBottomColor.replace('#', '');
      if (cleanHex.length === 6) {
        const r = parseInt(cleanHex.slice(0, 2), 16);
        const g = parseInt(cleanHex.slice(2, 4), 16);
        const b = parseInt(cleanHex.slice(4, 6), 16);
        const bgGrad = tCtx.createLinearGradient(0, dh * 0.62, 0, dh);
        bgGrad.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0)`);
        bgGrad.addColorStop(0.55, `rgba(${r}, ${g}, ${b}, 0.52)`);
        bgGrad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0.96)`);
        tCtx.fillStyle = bgGrad;
        tCtx.fillRect(0, dh * 0.6, dw, dh * 0.4);
      }
    }

    targetCtx.save();
    targetCtx.globalAlpha = job.opacity;
    traceRoundedRect(targetCtx, dx, dy, dw, dh, scaledRadii);
    targetCtx.clip();
    targetCtx.drawImage(tempCanvas, dx, dy, dw, dh);
    targetCtx.restore();
  } finally {
    if (loaded.revoke) loaded.revoke();
  }
}

async function buildSafeGoogleFontEmbedCSS(): Promise<string | undefined> {
  try {
    const fontLink = document.querySelector<HTMLLinkElement>(
      'link[href*="fonts.googleapis.com/css2"]'
    );
    if (!fontLink?.href) return undefined;
    const cssRes = await fetch(fontLink.href, { mode: 'cors' });
    if (!cssRes.ok) return undefined;
    const rawCss = await cssRes.text();
    const blockMatches = rawCss.match(/\/\*\s*latin(?:-ext)?\s*\*\/\s*@font-face\s*\{[^}]+\}/g);
    const targetCss = blockMatches && blockMatches.length > 0 ? blockMatches.join('\n') : rawCss;
    const urlMatches = Array.from(
      new Set(targetCss.match(/https:\/\/fonts\.gstatic\.com\/[^)]+/g) ?? [])
    );
    const resolvedPairs = await Promise.all(
      urlMatches.map(async (url) => {
        try {
          const fontRes = await fetch(url, { mode: 'cors' });
          if (!fontRes.ok) return null;
          const blob = await fontRes.blob();
          const dataUri = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(String(reader.result));
            reader.onerror = () => reject(reader.error);
            reader.readAsDataURL(blob);
          });
          return [url, dataUri] as const;
        } catch {
          return null;
        }
      })
    );
    let inlinedCss = targetCss;
    for (const pair of resolvedPairs) {
      if (pair) {
        inlinedCss = inlinedCss.split(pair[0]).join(pair[1]);
      }
    }
    return inlinedCss;
  } catch {
    return undefined;
  }
}

/**
 * Exports the poster DOM to a high-definition canvas by rendering text, borders,
 * gradients, QR codes, and vector emblems with html-to-image (with ZERO raster
 * <img> elements inside SVG <foreignObject>), then compositing every photo
 * directly via Canvas drawImage(). This guarantees photos never vanish on
 * iOS Safari, Chrome iOS, Android Chrome, WhatsApp browser, or Desktop.
 */
async function renderPosterToMasterCanvas(
  node: HTMLElement,
  width: number,
  height: number,
  pixelRatio = 3
): Promise<HTMLCanvasElement> {
  if (document.fonts?.ready) {
    await document.fonts.ready;
  }

  const fontEmbedCSS = await buildSafeGoogleFontEmbedCSS();
  const rootRect = node.getBoundingClientRect();
  const scaleX = rootRect.width > 0 ? rootRect.width / width : 1;
  const scaleY = rootRect.height > 0 ? rootRect.height / height : 1;
  const rootBg = window.getComputedStyle(node).backgroundColor || '#FFFFFF';

  const imgs = Array.from(node.querySelectorAll('img'));
  const jobs: CapturedPhotoJob[] = [];
  const savedStates: SavedDomState[] = [];

  for (const img of imgs) {
    const src = img.currentSrc || img.getAttribute('src') || '';
    if (!src) continue;

    const imgStyle = window.getComputedStyle(img);
    const parent = img.parentElement;
    const clipEl = isClipContainer(parent, node) ? parent : img;
    const boxRect = clipEl.getBoundingClientRect();
    const clipStyle = window.getComputedStyle(clipEl);
    const bt = parseFloat(clipStyle.borderTopWidth) || 0;
    const br = parseFloat(clipStyle.borderRightWidth) || 0;
    const bb = parseFloat(clipStyle.borderBottomWidth) || 0;
    const bl = parseFloat(clipStyle.borderLeftWidth) || 0;
    const x = (boxRect.left - rootRect.left) / scaleX + bl;
    const y = (boxRect.top - rootRect.top) / scaleY + bt;
    const w = boxRect.width / scaleX - bl - br;
    const h = boxRect.height / scaleY - bt - bb;
    if (w < 1 || h < 1) continue;

    const rawRadii = getClampedRadii(clipEl, w + bl + br, h + bt + bb);
    const radii: CornerRadii = {
      tl: Math.max(0, rawRadii.tl - Math.max(bt, bl)),
      tr: Math.max(0, rawRadii.tr - Math.max(bt, br)),
      br: Math.max(0, rawRadii.br - Math.max(bb, br)),
      bl: Math.max(0, rawRadii.bl - Math.max(bb, bl)),
    };

    const opacity = getEffectiveOpacity(img, node);
    const explicitLayer = img.getAttribute('data-export-layer');
    const layer: 'underlay' | 'overlay' =
      explicitLayer === 'underlay' || opacity < 0.5 ? 'underlay' : 'overlay';

    const pos = parseObjectPosition(imgStyle.objectPosition || '50% 50%');
    const filter = imgStyle.filter || 'none';

    jobs.push({
      layer,
      src,
      x,
      y,
      w,
      h,
      radii,
      objectFit: imgStyle.objectFit || 'cover',
      posX: pos.x,
      posY: pos.y,
      zoom: parseScaleFromTransform(imgStyle.transform),
      filter,
      grayscale: filter.includes('grayscale'),
      vignette: img.getAttribute('data-export-vignette') === 'true',
      fadeBottomColor: img.getAttribute('data-export-fade-bottom'),
      opacity,
      fallbackImg: img,
    });

    // Save & hide photo during html-to-image capture so <foreignObject> contains zero raster images
    const prevSrc = img.getAttribute('src');
    const prevSrcset = img.getAttribute('srcset');
    const prevCrossOrigin = img.getAttribute('crossorigin');
    const prevVisibility = img.style.visibility;
    savedStates.push({
      restore: () => {
        if (prevSrc !== null) img.setAttribute('src', prevSrc);
        else img.removeAttribute('src');
        if (prevSrcset !== null) img.setAttribute('srcset', prevSrcset);
        if (prevCrossOrigin !== null) img.setAttribute('crossorigin', prevCrossOrigin);
        img.style.visibility = prevVisibility;
      },
    });
    img.removeAttribute('crossorigin');
    img.removeAttribute('srcset');
    img.style.visibility = 'hidden';
    img.setAttribute('src', TRANSPARENT_PIXEL);

    if (clipEl !== img) {
      const prevClipBg = clipEl.style.backgroundColor;
      savedStates.push({
        restore: () => {
          clipEl.style.backgroundColor = prevClipBg;
        },
      });
      clipEl.style.backgroundColor = 'transparent';
    }
  }

  // Temporarily make poster root and tagged photo-column ancestors transparent
  const prevRootBg = node.style.backgroundColor;
  savedStates.push({
    restore: () => {
      node.style.backgroundColor = prevRootBg;
    },
  });
  node.style.backgroundColor = 'transparent';

  const transparentContainers = Array.from(
    node.querySelectorAll<HTMLElement>('[data-export-transparent-bg="true"]')
  );
  const underlayContainerRects: { x: number; y: number; w: number; h: number; bg: string }[] = [];
  for (const container of transparentContainers) {
    const prevBg = container.style.backgroundColor;
    const computedBg = window.getComputedStyle(container).backgroundColor;
    const cRect = container.getBoundingClientRect();
    underlayContainerRects.push({
      x: (cRect.left - rootRect.left) / scaleX,
      y: (cRect.top - rootRect.top) / scaleY,
      w: cRect.width / scaleX,
      h: cRect.height / scaleY,
      bg: computedBg,
    });
    savedStates.push({
      restore: () => {
        container.style.backgroundColor = prevBg;
      },
    });
    container.style.backgroundColor = 'transparent';
  }

  // Create master high-res output canvas
  const masterCanvas = document.createElement('canvas');
  masterCanvas.width = Math.round(width * pixelRatio);
  masterCanvas.height = Math.round(height * pixelRatio);
  const ctx = masterCanvas.getContext('2d');
  if (!ctx) {
    throw new Error('Impossible d’initialiser le canvas d’export.');
  }

  try {
    // 1. Solid poster background layer
    ctx.fillStyle = rootBg;
    ctx.fillRect(0, 0, masterCanvas.width, masterCanvas.height);

    // 2. Fallback background of any underlay photo columns (e.g. Impact Moderne split)
    for (const rect of underlayContainerRects) {
      if (rect.bg && rect.bg !== 'transparent' && rect.bg !== 'rgba(0, 0, 0, 0)') {
        ctx.fillStyle = rect.bg;
        ctx.fillRect(
          rect.x * pixelRatio,
          rect.y * pixelRatio,
          rect.w * pixelRatio,
          rect.h * pixelRatio
        );
      }
    }

    // 3. Draw underlay photos directly via Canvas (e.g. Impact Moderne portrait beneath scrim & name)
    for (const job of jobs) {
      if (job.layer === 'underlay') {
        await drawPhotoJob(ctx, job, pixelRatio);
      }
    }

    // 4. Render DOM/text/SVG/QR/scrim layer with zero raster <img> elements inside <foreignObject>
    let domCanvas: HTMLCanvasElement;
    try {
      domCanvas = await toCanvas(node, {
        cacheBust: false,
        pixelRatio,
        width,
        height,
        canvasWidth: width,
        canvasHeight: height,
        skipFonts: !fontEmbedCSS,
        ...(fontEmbedCSS ? { fontEmbedCSS } : {}),
        style: {
          transform: 'none',
          margin: '0',
        },
      });
    } catch {
      domCanvas = await toCanvas(node, {
        cacheBust: false,
        pixelRatio,
        width,
        height,
        canvasWidth: width,
        canvasHeight: height,
        skipFonts: true,
        style: {
          transform: 'none',
          margin: '0',
        },
      });
    }

    ctx.drawImage(domCanvas, 0, 0, masterCanvas.width, masterCanvas.height);

    // 5. Draw overlay photos directly on top in crisp high resolution (Editorial, Gala, Secondary strip, Header logo)
    for (const job of jobs) {
      if (job.layer === 'overlay') {
        await drawPhotoJob(ctx, job, pixelRatio);
      }
    }

    return masterCanvas;
  } finally {
    // 6. Always restore every original DOM attribute & style in reverse order
    for (let i = savedStates.length - 1; i >= 0; i--) {
      savedStates[i].restore();
    }
  }
}

export async function exportPosterToBlob(
  node: HTMLElement,
  width: number,
  height: number,
  pixelRatio = 3
): Promise<Blob> {
  const canvas = await renderPosterToMasterCanvas(node, width, height, pixelRatio);
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Impossible de générer le fichier PNG.'));
    }, 'image/png');
  });
}

export async function exportPosterToPng(
  node: HTMLElement,
  width: number,
  height: number,
  pixelRatio = 3
): Promise<string> {
  const canvas = await renderPosterToMasterCanvas(node, width, height, pixelRatio);
  return canvas.toDataURL('image/png');
}

/**
 * Exports the poster as a single-page high-resolution PDF where every
 * [data-poster-link="true"] element (the "Cliquez ici" button and the QR code)
 * is a real clickable hyperlink that opens the full programme when shared.
 */
export async function exportPosterToClickablePdf(
  node: HTMLElement,
  width: number,
  height: number,
  linkUrl: string,
  pixelRatio = 3
): Promise<Blob> {
  const pdfOnlyNodes = Array.from(node.querySelectorAll<HTMLElement>('[data-pdf-only="true"]'));
  const savedDisplays = pdfOnlyNodes.map((el) => ({ el, display: el.style.display }));

  try {
    // Reveal "Cliquez ici" button strictly for the exported PDF
    for (const el of pdfOnlyNodes) {
      el.style.display = 'inline-flex';
    }

    const rootRect = node.getBoundingClientRect();
    const scaleX = rootRect.width > 0 ? rootRect.width / width : 1;
    const scaleY = rootRect.height > 0 ? rootRect.height / height : 1;

    const linkNodes = Array.from(node.querySelectorAll<HTMLElement>('[data-poster-link="true"]'));
    const linkRects = linkNodes
      .map((el) => {
        const r = el.getBoundingClientRect();
        return {
          x: (r.left - rootRect.left) / scaleX,
          y: (r.top - rootRect.top) / scaleY,
          w: r.width / scaleX,
          h: r.height / scaleY,
        };
      })
      .filter((r) => r.w > 4 && r.h > 4);

    const canvas = await renderPosterToMasterCanvas(node, width, height, pixelRatio);
    const imgData = canvas.toDataURL('image/jpeg', 0.94);

    const pdfW = 210;
    const pdfH = Number(((height / width) * pdfW).toFixed(2));
    const orientation = pdfW >= pdfH ? 'landscape' : 'portrait';
    const doc = new jsPDF({
      orientation,
      unit: 'mm',
      format: [pdfW, pdfH],
      compress: true,
    });

    doc.addImage(imgData, 'JPEG', 0, 0, pdfW, pdfH);

    const targetUrl =
      linkUrl && linkUrl.trim().length > 0
        ? linkUrl.trim()
        : typeof window !== 'undefined'
          ? `${window.location.origin}/programme`
          : '';

    if (targetUrl.startsWith('http://') || targetUrl.startsWith('https://')) {
      const mmPerPxX = pdfW / width;
      const mmPerPxY = pdfH / height;
      for (const r of linkRects) {
        doc.link(r.x * mmPerPxX, r.y * mmPerPxY, r.w * mmPerPxX, r.h * mmPerPxY, {
          url: targetUrl,
        });
      }
    }

    return doc.output('blob');
  } finally {
    for (const item of savedDisplays) {
      item.el.style.display = item.display;
    }
  }
}
