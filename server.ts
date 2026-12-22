import 'dotenv/config';
import express from 'express';
import crypto from 'node:crypto';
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

// Private server-side candidate inbox & scrypt passcode auth (fallback when browser iframes block Google popups)
const CANDIDATE_ADMIN_EMAIL = 'niantidiane621@gmail.com';
const MESSAGES_FILE_NAME = 'campaign-messages.json';
const ADMIN_AUTH_FILE_NAME = 'admin-auth.json';
const MESSAGES_PATH = path.resolve(PDF_DIR, MESSAGES_FILE_NAME);
const ADMIN_AUTH_PATH = path.resolve(PDF_DIR, ADMIN_AUTH_FILE_NAME);
const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const SESSION_SECRET =
  (process.env.ADMIN_SESSION_SECRET || '').trim() || crypto.randomBytes(32).toString('hex');

const ALLOWED_MESSAGE_THEMES = new Set([
  'Financement & Gala',
  'Partenariats & Stages',
  'Vie de promo & Social',
  'Question au candidat',
]);

interface StoredCampaignMessage {
  id: string;
  theme: string;
  author: string;
  message: string;
  status: 'new' | 'read';
  createdAtMs: number;
}

interface StoredAdminAuth {
  salt: string;
  hash: string;
  createdAt: string;
}

function isConfinedDataFile(targetPath: string, expectedName: string): boolean {
  const normalizedDir = PDF_DIR.endsWith(path.sep) ? PDF_DIR : PDF_DIR + path.sep;
  return targetPath.startsWith(normalizedDir) && path.basename(targetPath) === expectedName;
}

function atomicWriteJson(targetPath: string, expectedName: string, payload: unknown): void {
  if (!isConfinedDataFile(targetPath, expectedName)) {
    throw new Error('Chemin de stockage invalide.');
  }
  fs.mkdirSync(PDF_DIR, { recursive: true });
  const tempPath = path.resolve(PDF_DIR, `.${expectedName}.${process.pid}.${Date.now()}.tmp`);
  fs.writeFileSync(tempPath, JSON.stringify(payload, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tempPath, targetPath);
}

function readStoredMessages(): StoredCampaignMessage[] {
  if (!isConfinedDataFile(MESSAGES_PATH, MESSAGES_FILE_NAME) || !fs.existsSync(MESSAGES_PATH)) {
    return [];
  }
  try {
    const raw = fs.readFileSync(MESSAGES_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is StoredCampaignMessage =>
        Boolean(item) &&
        typeof item.id === 'string' &&
        typeof item.theme === 'string' &&
        typeof item.author === 'string' &&
        typeof item.message === 'string' &&
        (item.status === 'new' || item.status === 'read') &&
        typeof item.createdAtMs === 'number'
    );
  } catch {
    return [];
  }
}

function readStoredAdminAuth(): StoredAdminAuth | null {
  if (!isConfinedDataFile(ADMIN_AUTH_PATH, ADMIN_AUTH_FILE_NAME) || !fs.existsSync(ADMIN_AUTH_PATH)) {
    return null;
  }
  try {
    const raw = fs.readFileSync(ADMIN_AUTH_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoredAdminAuth>;
    if (typeof parsed.salt === 'string' && typeof parsed.hash === 'string') {
      return {
        salt: parsed.salt,
        hash: parsed.hash,
        createdAt: typeof parsed.createdAt === 'string' ? parsed.createdAt : new Date().toISOString(),
      };
    }
    return null;
  } catch {
    return null;
  }
}

function hashPasscodeScrypt(passcode: string, saltHex: string): Buffer {
  return crypto.scryptSync(passcode, Buffer.from(saltHex, 'hex'), 64, { N: 16384, r: 8, p: 1 });
}

function verifyEnvPasscode(candidate: string, configured: string): boolean {
  const a = crypto.createHash('sha256').update(candidate, 'utf8').digest();
  const b = crypto.createHash('sha256').update(configured, 'utf8').digest();
  return crypto.timingSafeEqual(a, b);
}

function signAdminSessionToken(): { token: string; expiresAt: number } {
  const expiresAt = Date.now() + SESSION_TTL_MS;
  const payload = Buffer.from(
    JSON.stringify({ sub: CANDIDATE_ADMIN_EMAIL, exp: expiresAt, nonce: crypto.randomBytes(8).toString('hex') }),
    'utf8'
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return { token: `${payload}.${sig}`, expiresAt };
}

function verifyAdminSessionToken(authHeader: string | undefined): boolean {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return false;
  const token = authHeader.slice(7).trim();
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return false;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(payloadB64).digest();
  let providedSig: Buffer;
  try {
    providedSig = Buffer.from(sigB64, 'base64url');
  } catch {
    return false;
  }
  if (providedSig.length !== expectedSig.length || !crypto.timingSafeEqual(providedSig, expectedSig)) {
    return false;
  }
  try {
    const decoded = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      sub?: string;
      exp?: number;
    };
    return (
      decoded.sub === CANDIDATE_ADMIN_EMAIL &&
      typeof decoded.exp === 'number' &&
      decoded.exp > Date.now()
    );
  } catch {
    return false;
  }
}

// Simple bounded in-memory rate limiter for auth & public message submission
const rateLimitBuckets = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const current = rateLimitBuckets.get(key);
  if (!current || current.resetAt <= now) {
    if (rateLimitBuckets.size > 1000) {
      rateLimitBuckets.clear();
    }
    rateLimitBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (current.count >= maxRequests) {
    return false;
  }
  current.count += 1;
  return true;
}

function getClientIp(req: express.Request): string {
  const forwarded = req.get('x-forwarded-for')?.split(',')[0]?.trim();
  return forwarded || req.ip || 'unknown';
}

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

  // Candidate private passcode authentication (zero-popup iframe-safe access to private messages)
  app.get('/api/admin/auth/status', (_req, res) => {
    const envPasscode = (process.env.CANDIDATE_ADMIN_PASSCODE || '').trim();
    const stored = readStoredAdminAuth();
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      available: true,
      configured: Boolean(envPasscode) || Boolean(stored),
      envLocked: Boolean(envPasscode),
    });
  });

  app.post('/api/admin/auth/claim', (req, res) => {
    if (!isAllowedOrigin(req)) {
      res.status(403).json({ error: 'Origine non autorisée.' });
      return;
    }
    if (!checkRateLimit(`claim:${getClientIp(req)}`, 8, 15 * 60 * 1000)) {
      res.status(429).json({ error: 'Trop de tentatives. Réessayez dans quelques minutes.' });
      return;
    }

    const envPasscode = (process.env.CANDIDATE_ADMIN_PASSCODE || '').trim();
    if (envPasscode || readStoredAdminAuth()) {
      res.status(409).json({ error: 'Un code secret est déjà configuré. Utilisez la connexion.' });
      return;
    }

    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';

    if (email !== CANDIDATE_ADMIN_EMAIL) {
      res.status(403).json({
        error: 'Seule l’adresse e-mail du candidat peut initialiser le code secret.',
      });
      return;
    }

    if (passcode.length < 6 || passcode.length > 128) {
      res.status(400).json({
        error: 'Choisissez un code secret d’au moins 6 caractères.',
      });
      return;
    }

    try {
      const salt = crypto.randomBytes(16).toString('hex');
      const hash = hashPasscodeScrypt(passcode, salt).toString('hex');
      if (!isConfinedDataFile(ADMIN_AUTH_PATH, ADMIN_AUTH_FILE_NAME)) {
        res.status(500).json({ error: 'Chemin de stockage invalide.' });
        return;
      }
      fs.mkdirSync(PDF_DIR, { recursive: true });
      fs.writeFileSync(
        ADMIN_AUTH_PATH,
        JSON.stringify({ salt, hash, createdAt: new Date().toISOString() }, null, 2),
        { encoding: 'utf8', mode: 0o600, flag: 'wx' }
      );
      const session = signAdminSessionToken();
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, token: session.token, expiresAt: session.expiresAt });
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code ?? '')
          : '';
      if (code === 'EEXIST') {
        res.status(409).json({ error: 'Un code secret est déjà configuré. Utilisez la connexion.' });
        return;
      }
      res.status(500).json({ error: 'Impossible d’enregistrer le code secret pour le moment.' });
    }
  });

  app.post('/api/admin/auth/login', (req, res) => {
    if (!isAllowedOrigin(req)) {
      res.status(403).json({ error: 'Origine non autorisée.' });
      return;
    }
    if (!checkRateLimit(`login:${getClientIp(req)}`, 8, 15 * 60 * 1000)) {
      res.status(429).json({ error: 'Trop de tentatives. Patientez quelques minutes avant de réessayer.' });
      return;
    }

    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
    if (!passcode || passcode.length > 128) {
      res.status(400).json({ error: 'Veuillez saisir votre code secret.' });
      return;
    }

    const envPasscode = (process.env.CANDIDATE_ADMIN_PASSCODE || '').trim();
    let valid = false;

    if (envPasscode) {
      valid = verifyEnvPasscode(passcode, envPasscode);
    } else {
      const stored = readStoredAdminAuth();
      if (!stored) {
        res.status(404).json({ error: 'Aucun code secret configuré. Créez-en un ci-dessous.' });
        return;
      }
      try {
        const derived = hashPasscodeScrypt(passcode, stored.salt);
        const expected = Buffer.from(stored.hash, 'hex');
        valid = derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
      } catch {
        valid = false;
      }
    }

    if (!valid) {
      res.status(401).json({ error: 'Code secret incorrect.' });
      return;
    }

    const session = signAdminSessionToken();
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, token: session.token, expiresAt: session.expiresAt });
  });

  // Public write-only dropbox for classmate messages (never readable without verified admin token)
  app.post('/api/messages', (req, res) => {
    if (!isAllowedOrigin(req)) {
      res.status(403).json({ error: 'Origine non autorisée.' });
      return;
    }
    if (!checkRateLimit(`msg:${getClientIp(req)}`, 25, 10 * 60 * 1000)) {
      res.status(429).json({ error: 'Trop d’envois rapprochés. Réessayez dans un instant.' });
      return;
    }

    const theme = typeof req.body?.theme === 'string' ? req.body.theme.trim() : '';
    const author = typeof req.body?.author === 'string' ? req.body.author.trim().slice(0, 80) : '';
    const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    const rawClientId = typeof req.body?.clientId === 'string' ? req.body.clientId.trim() : '';
    const id = /^[a-zA-Z0-9_-]{4,64}$/.test(rawClientId)
      ? rawClientId
      : `srv_${crypto.randomBytes(9).toString('hex')}`;

    if (!ALLOWED_MESSAGE_THEMES.has(theme)) {
      res.status(400).json({ error: 'Sujet de message invalide.' });
      return;
    }
    if (message.length < 2 || message.length > 1500) {
      res.status(400).json({ error: 'Le message doit contenir entre 2 et 1500 caractères.' });
      return;
    }

    try {
      const existing = readStoredMessages();
      const entry: StoredCampaignMessage = {
        id,
        theme,
        author,
        message,
        status: 'new',
        createdAtMs: Date.now(),
      };
      const updated = [entry, ...existing.filter((m) => m.id !== id)].slice(0, 500);
      atomicWriteJson(MESSAGES_PATH, MESSAGES_FILE_NAME, updated);
      res.status(201).json({ ok: true, id: entry.id });
    } catch {
      res.status(500).json({ error: 'Impossible d’enregistrer le message.' });
    }
  });

  // Candidate-only protected message reading, triage, and deletion
  app.get('/api/messages', (req, res) => {
    if (!verifyAdminSessionToken(req.get('authorization'))) {
      res.status(401).json({ error: 'Authentification requise.' });
      return;
    }
    const items = readStoredMessages().sort((a, b) => b.createdAtMs - a.createdAtMs);
    res.setHeader('Cache-Control', 'no-store');
    res.json({ messages: items });
  });

  app.patch('/api/messages/:id', (req, res) => {
    if (!isAllowedOrigin(req)) {
      res.status(403).json({ error: 'Origine non autorisée.' });
      return;
    }
    if (!verifyAdminSessionToken(req.get('authorization'))) {
      res.status(401).json({ error: 'Authentification requise.' });
      return;
    }
    const id = String(req.params.id || '');
    const status = req.body?.status;
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id) || (status !== 'new' && status !== 'read')) {
      res.status(400).json({ error: 'Paramètres invalides.' });
      return;
    }
    const existing = readStoredMessages();
    let found = false;
    const updated = existing.map((item) => {
      if (item.id === id) {
        found = true;
        return { ...item, status };
      }
      return item;
    });
    if (!found) {
      res.status(404).json({ error: 'Message introuvable.' });
      return;
    }
    try {
      atomicWriteJson(MESSAGES_PATH, MESSAGES_FILE_NAME, updated);
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Mise à jour impossible.' });
    }
  });

  app.delete('/api/messages/:id', (req, res) => {
    if (!isAllowedOrigin(req)) {
      res.status(403).json({ error: 'Origine non autorisée.' });
      return;
    }
    if (!verifyAdminSessionToken(req.get('authorization'))) {
      res.status(401).json({ error: 'Authentification requise.' });
      return;
    }
    const id = String(req.params.id || '');
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) {
      res.status(400).json({ error: 'Identifiant invalide.' });
      return;
    }
    const existing = readStoredMessages();
    const updated = existing.filter((item) => item.id !== id);
    try {
      atomicWriteJson(MESSAGES_PATH, MESSAGES_FILE_NAME, updated);
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Suppression impossible.' });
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
