import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  checkRateLimit,
  getClientIp,
  hashPasscodeScrypt,
  isAllowedOrigin,
  isPersistentStoreConfigured,
  readJsonBody,
  readStoredAdminAuth,
  sendJson,
  signAdminSessionToken,
  verifyEnvPasscode,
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
  if (!(await checkRateLimit('login', getClientIp(req), 8, 900))) {
    sendJson(res, 429, {
      error: 'Trop de tentatives. Patientez quelques minutes avant de réessayer.',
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

  const passcode =
    typeof body.passcode === 'string' ? body.passcode.trim() : '';
  if (!passcode || passcode.length > 128) {
    sendJson(res, 400, { error: 'Veuillez saisir votre code secret.' });
    return;
  }

  const envPasscode = (process.env.CANDIDATE_ADMIN_PASSCODE || '').trim();
  let valid = false;

  if (envPasscode) {
    valid = verifyEnvPasscode(passcode, envPasscode);
  } else {
    const stored = await readStoredAdminAuth();
    if (!stored) {
      sendJson(res, 404, {
        error: 'Aucun code secret configuré. Définissez-le ci-dessous.',
      });
      return;
    }
    try {
      const derived = hashPasscodeScrypt(passcode, stored.salt);
      const expected = Buffer.from(stored.hash, 'hex');
      valid =
        derived.length === expected.length &&
        crypto.timingSafeEqual(derived, expected);
    } catch {
      valid = false;
    }
  }

  if (!valid) {
    sendJson(res, 401, { error: 'Code secret incorrect.' });
    return;
  }

  const session = signAdminSessionToken();
  sendJson(res, 200, {
    ok: true,
    token: session.token,
    expiresAt: session.expiresAt,
  });
}
