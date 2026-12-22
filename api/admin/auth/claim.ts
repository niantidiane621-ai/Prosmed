import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  CANDIDATE_ADMIN_EMAIL,
  checkRateLimit,
  claimStoredAdminAuth,
  getClientIp,
  hashPasscodeScrypt,
  isAllowedOrigin,
  isPersistentStoreConfigured,
  readJsonBody,
  readStoredAdminAuth,
  sendJson,
  signAdminSessionToken,
} from '../../_lib/store';

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse
): Promise<void> {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Méthode non autorisée.' });
    return;
  }
  if (!isAllowedOrigin(req)) {
    sendJson(res, 403, { error: 'Origine non autorisée.' });
    return;
  }
  if (!isPersistentStoreConfigured()) {
    sendJson(res, 503, {
      error: 'Stockage serveur non configuré sur Vercel (ajoutez Upstash Redis / Vercel KV).',
    });
    return;
  }
  if (!(await checkRateLimit('claim', getClientIp(req), 8, 900))) {
    sendJson(res, 429, {
      error: 'Trop de tentatives. Réessayez dans quelques minutes.',
    });
    return;
  }

  const envPasscode = (process.env.CANDIDATE_ADMIN_PASSCODE || '').trim();
  if (envPasscode || (await readStoredAdminAuth())) {
    sendJson(res, 409, {
      error: 'Un code secret est déjà configuré. Utilisez la connexion.',
    });
    return;
  }

  let body: Record<string, unknown>;
  try {
    body = await readJsonBody(req);
  } catch {
    sendJson(res, 400, { error: 'Requête invalide.' });
    return;
  }

  const email =
    typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const passcode =
    typeof body.passcode === 'string' ? body.passcode.trim() : '';

  if (email !== CANDIDATE_ADMIN_EMAIL) {
    sendJson(res, 403, {
      error: 'Seule l’adresse e-mail du candidat peut initialiser le code secret.',
    });
    return;
  }
  if (passcode.length < 6 || passcode.length > 128) {
    sendJson(res, 400, {
      error: 'Choisissez un code secret d’au moins 6 caractères.',
    });
    return;
  }

  try {
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = hashPasscodeScrypt(passcode, salt).toString('hex');
    const claimed = await claimStoredAdminAuth({
      salt,
      hash,
      createdAt: new Date().toISOString(),
    });
    if (!claimed) {
      sendJson(res, 409, {
        error: 'Un code secret est déjà configuré. Utilisez la connexion.',
      });
      return;
    }
    const session = signAdminSessionToken();
    sendJson(res, 200, {
      ok: true,
      token: session.token,
      expiresAt: session.expiresAt,
    });
  } catch {
    sendJson(res, 500, {
      error: 'Impossible d’enregistrer le code secret pour le moment.',
    });
  }
}
