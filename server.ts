import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';
import { createServer as createViteServer } from 'vite';

// Dedicated v1beta client for Gemini 3.8 TTS (reused once GEMINI_API_KEY is present)
let cachedAudioAiKey = '';
let cachedAudioAi: GoogleGenAI | null = null;

function getAudioAi(): GoogleGenAI | null {
  const key = (process.env.GEMINI_API_KEY || '').trim();
  if (!key) return null;
  if (!cachedAudioAi || cachedAudioAiKey !== key) {
    cachedAudioAiKey = key;
    cachedAudioAi = new GoogleGenAI({
      apiKey: key,
      apiVersion: 'v1beta',
      httpOptions: {
        timeout: 120_000,
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedAudioAi;
}

const ALLOWED_TTS_VOICES = new Set(['Charon', 'Fenrir', 'Kore', 'Puck', 'Zephyr']);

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

  app.post('/api/voiceover/synthesize', async (req, res) => {
    if (!isAllowedOrigin(req)) {
      res.status(403).json({ error: 'Origine non autorisée.' });
      return;
    }

    const audioAi = getAudioAi();
    if (!audioAi) {
      res.status(503).json({
        error:
          'Service de synthèse vocale non activé : sélectionnez une clé Gemini dans Settings > Secrets puis réessayez.',
      });
      return;
    }

    const rawText = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    if (!rawText || rawText.length > 2500) {
      res.status(400).json({ error: 'Texte de narration invalide ou trop long.' });
      return;
    }

    const rawVoice = typeof req.body?.voice === 'string' ? req.body.voice.trim() : 'Fenrir';
    const voice = ALLOWED_TTS_VOICES.has(rawVoice) ? rawVoice : 'Fenrir';

    const rawStyle = typeof req.body?.style === 'string' ? req.body.style.trim().slice(0, 320) : '';
    const style =
      rawStyle ||
      'Voix off professionnelle française dynamique, chaleureuse, naturelle et fédératrice.';

    const synthesizeWithModel = async (model: 'gemini-3.8-flash-lite-tts' | 'gemini-3.8-flash-tts') => {
      return audioAi.interactions.create({
        model,
        input: [
          {
            type: 'text',
            text: rawText,
            annotations: [
              {
                type: 'speech_metadata',
                style,
              },
            ],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [
            {
              language: 'fr-FR',
              voice,
            },
          ],
        },
        store: false,
      });
    };

    try {
      let interaction;
      try {
        interaction = await synthesizeWithModel('gemini-3.8-flash-lite-tts');
      } catch (firstErr) {
        const msg = firstErr instanceof Error ? firstErr.message : String(firstErr);
        // Retry once on transient error or fall back to flagship TTS if lite hits transient failure
        if (msg.includes('403') || msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED')) {
          throw firstErr;
        }
        interaction = await synthesizeWithModel('gemini-3.8-flash-tts');
      }

      const audio = interaction.output_audio;
      if (!audio?.data) {
        res.status(502).json({ error: 'Aucun flux audio généré par le service vocal.' });
        return;
      }

      const wavBuffer = Buffer.from(audio.data, 'base64');
      res.setHeader('Content-Type', audio.mime_type || 'audio/wav');
      res.setHeader('Content-Length', String(wavBuffer.byteLength));
      res.setHeader('Cache-Control', 'no-store');
      res.send(wavBuffer);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Erreur de synthèse vocale.';
      console.error('TTS synthesis error:', message);
      const status =
        message.includes('429') || message.includes('RESOURCE_EXHAUSTED')
          ? 429
          : message.includes('403') || message.includes('PERMISSION_DENIED') || message.includes('API_KEY')
            ? 403
            : 502;
      res.status(status).json({
        error:
          status === 429
            ? 'Limite temporaire atteinte pour la synthèse vocale. Réessayez dans quelques secondes.'
            : status === 403
              ? 'Clé API vocale invalide ou non autorisée. Vérifiez Settings > Secrets.'
              : 'Impossible de synthétiser la voix off pour le moment. Réessayez dans un instant.',
      });
    }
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
