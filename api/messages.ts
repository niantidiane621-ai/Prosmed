import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  ALLOWED_MESSAGE_THEMES,
  checkRateLimit,
  getClientIp,
  isAllowedOrigin,
  isPersistentStoreConfigured,
  readJsonBody,
  readStoredMessages,
  sendJson,
  verifyAdminSessionToken,
  writeStoredMessages,
  type StoredCampaignMessage,
} from './_lib/store';

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse
): Promise<void> {
  if (!isPersistentStoreConfigured()) {
    sendJson(res, 503, { error: 'Stockage serveur non configuré.' });
    return;
  }

  if (req.method === 'GET') {
    const authHeader = Array.isArray(req.headers.authorization)
      ? req.headers.authorization[0]
      : req.headers.authorization;
    if (!verifyAdminSessionToken(authHeader)) {
      sendJson(res, 401, { error: 'Authentification requise.' });
      return;
    }
    const items = (await readStoredMessages()).sort(
      (a, b) => b.createdAtMs - a.createdAtMs
    );
    sendJson(res, 200, { messages: items });
    return;
  }

  if (req.method === 'POST') {
    if (!isAllowedOrigin(req)) {
      sendJson(res, 403, { error: 'Origine non autorisée.' });
      return;
    }
    if (!(await checkRateLimit('msg', getClientIp(req), 25, 600))) {
      sendJson(res, 429, {
        error: 'Trop d’envois rapprochés. Réessayez dans un instant.',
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

    const theme = typeof body.theme === 'string' ? body.theme.trim() : '';
    const author =
      typeof body.author === 'string' ? body.author.trim().slice(0, 80) : '';
    const message =
      typeof body.message === 'string' ? body.message.trim() : '';
    const rawClientId =
      typeof body.clientId === 'string' ? body.clientId.trim() : '';
    const id = /^[a-zA-Z0-9_-]{4,64}$/.test(rawClientId)
      ? rawClientId
      : `srv_${crypto.randomBytes(9).toString('hex')}`;

    if (!ALLOWED_MESSAGE_THEMES.has(theme)) {
      sendJson(res, 400, { error: 'Sujet de message invalide.' });
      return;
    }
    if (message.length < 2 || message.length > 1500) {
      sendJson(res, 400, {
        error: 'Le message doit contenir entre 2 et 1500 caractères.',
      });
      return;
    }

    try {
      const existing = await readStoredMessages();
      const entry: StoredCampaignMessage = {
        id,
        theme,
        author,
        message,
        status: 'new',
        createdAtMs: Date.now(),
      };
      const updated = [entry, ...existing.filter((m) => m.id !== id)].slice(
        0,
        500
      );
      await writeStoredMessages(updated);
      sendJson(res, 201, { ok: true, id: entry.id });
    } catch {
      sendJson(res, 500, { error: 'Impossible d’enregistrer le message.' });
    }
    return;
  }

  sendJson(res, 405, { error: 'Méthode non autorisée.' });
}
