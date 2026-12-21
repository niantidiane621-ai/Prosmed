import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';

const PORT = Number(process.env.PORT) || 3000;
const PDF_DIR = path.resolve(process.cwd(), 'data');
const PDF_FILE_NAME = 'programme-prosmed.pdf';
const PDF_PATH = path.resolve(PDF_DIR, PDF_FILE_NAME);
const FALLBACK_PDF_PATHS = [
  path.resolve(process.cwd(), 'dist', PDF_FILE_NAME),
  path.resolve(process.cwd(), 'public', PDF_FILE_NAME),
];
const MAX_PDF_BYTES = 12 * 1024 * 1024;
const PDF_PUBLIC_URL = '/programme-prosmed.pdf';

function isSafePdfPath(targetPath: string): boolean {
  const normalizedDir = PDF_DIR.endsWith(path.sep) ? PDF_DIR : PDF_DIR + path.sep;
  return targetPath.startsWith(normalizedDir) && path.basename(targetPath) === PDF_FILE_NAME;
}

function resolveExistingPdfPath(): string | null {
  if (isSafePdfPath(PDF_PATH) && fs.existsSync(PDF_PATH)) {
    return PDF_PATH;
  }
  for (const fallback of FALLBACK_PDF_PATHS) {
    if (fs.existsSync(fallback)) {
      return fallback;
    }
  }
  return null;
}

function isAllowedOrigin(req: express.Request): boolean {
  const originHeader = req.get('origin');
  if (!originHeader) return true;
  try {
    const originHost = new URL(originHeader).host;
    const forwardedHost = req.get('x-forwarded-host')?.split(',')[0]?.trim();
    const requestHost = req.get('host');
    return (
      originHost === requestHost ||
      (Boolean(forwardedHost) && originHost === forwardedHost)
    );
  } catch {
    return false;
  }
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '16mb' }));

  fs.mkdirSync(PDF_DIR, { recursive: true });

  app.get('/programme-prosmed.pdf', (_req, res) => {
    const resolvedPdf = resolveExistingPdfPath();
    if (!resolvedPdf) {
      res.status(404).json({
        error: 'Aucun programme PDF n’est encore enregistré sur le serveur.',
      });
      return;
    }
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      'inline; filename="programme-detaille-tidiane-niang-prosmed.pdf"'
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(resolvedPdf);
  });

  app.get('/api/programme-pdf/status', (_req, res) => {
    const resolvedPdf = resolveExistingPdfPath();
    if (!resolvedPdf) {
      res.json({ exists: false, url: PDF_PUBLIC_URL, sizeBytes: 0, updatedAt: null });
      return;
    }
    const stat = fs.statSync(resolvedPdf);
    res.json({
      exists: true,
      url: PDF_PUBLIC_URL,
      sizeBytes: stat.size,
      updatedAt: stat.mtime.toISOString(),
    });
  });

  app.post('/api/programme-pdf', (req, res) => {
    if (!isAllowedOrigin(req)) {
      res.status(403).json({ error: 'Origine non autorisée.' });
      return;
    }

    const pdfBase64 = req.body?.pdfBase64;
    if (typeof pdfBase64 !== 'string' || pdfBase64.trim().length === 0) {
      res.status(400).json({ error: 'Contenu PDF manquant.' });
      return;
    }

    const cleaned = pdfBase64.trim().replace(/^data:application\/pdf;base64,/, '');
    if (!/^[A-Za-z0-9+/=\s]+$/.test(cleaned)) {
      res.status(400).json({ error: 'Encodage PDF invalide.' });
      return;
    }

    const buffer = Buffer.from(cleaned, 'base64');
    if (buffer.byteLength < 100 || buffer.byteLength > MAX_PDF_BYTES) {
      res.status(400).json({ error: 'Taille de fichier PDF invalide (12 Mo maximum).' });
      return;
    }

    if (buffer.subarray(0, 5).toString('ascii') !== '%PDF-') {
      res.status(400).json({ error: 'Le fichier envoyé n’est pas un document PDF valide.' });
      return;
    }

    if (!isSafePdfPath(PDF_PATH)) {
      res.status(500).json({ error: 'Chemin de stockage invalide.' });
      return;
    }

    fs.mkdirSync(PDF_DIR, { recursive: true });
    const tempPath = path.resolve(PDF_DIR, `.${PDF_FILE_NAME}.${Date.now()}.tmp`);
    try {
      fs.writeFileSync(tempPath, buffer);
      fs.renameSync(tempPath, PDF_PATH);
    } catch {
      if (fs.existsSync(tempPath)) {
        try {
          fs.unlinkSync(tempPath);
        } catch {
          // ignore cleanup failure
        }
      }
      res.status(500).json({ error: 'Échec de l’enregistrement du PDF sur le serveur.' });
      return;
    }

    res.json({
      ok: true,
      url: PDF_PUBLIC_URL,
      sizeBytes: buffer.byteLength,
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Atelier PROSMED server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
