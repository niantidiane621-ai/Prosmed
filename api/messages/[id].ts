import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  isAllowedOrigin,
  isPersistentStoreConfigured,
  readJsonBody,
  readStoredMessages,
  sendJson,
  verifyAdminSessionToken,
  writeStoredMessages,
} from '../_lib/store';

function extractMessageId(req: IncomingMessage & { query?: Record<string, unknown> }): string {
  if (req.query && typeof req.query.id === 'string') {
    return req.query.id;
  }
  const urlPath = (req.url || '').split('?')[0];
  const segments = urlPath.split('/').filter(Boolean);
  return decodeURIComponent(segments[segments.length - 1] || '');
}

export default async function handler(
  req: IncomingMessage & { query?: Record<string, unknown> },
  res: ServerResponse
): Promise<void> {
  if (!isPersistentStoreConfigured()) {
    sendJson(res, 503, { error: 'Stockage serveur non configuré.' });
    return;
  }
  if (!isAllowedOrigin(req)) {
    sendJson(res, 403, { error: 'Origine non autorisée.' });
    return;
  }
  const authHeader = Array.isArray(req.headers.authorization)
    ? req.headers.authorization[0]
    : req.headers.authorization;
  if (!verifyAdminSessionToken(authHeader)) {
    sendJson(res, 401, { error: 'Authentification requise.' });
    return;
  }

  const id = extractMessageId(req);
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) {
    sendJson(res, 400, { error: 'Identifiant invalide.' });
    return;
  }

  if (req.method === 'PATCH') {
    let body: Record<string, unknown>;
    try {
      body = await readJsonBody(req);
    } catch {
      sendJson(res, 400, { error: 'Requête invalide.' });
      return;
    }
    const rawStatus = body.status;
    if (rawStatus !== 'new' && rawStatus !== 'read') {
      sendJson(res, 400, { error: 'Statut invalide.' });
      return;
    }
    const nextStatus: 'new' | 'read' = rawStatus;
    const existing = await readStoredMessages();
    let found = false;
    const updated = existing.map((item) => {
      if (item.id === id) {
        found = true;
        return { ...item, status: nextStatus };
      }
      return item;
    });
    if (!found) {
      sendJson(res, 404, { error: 'Message introuvable.' });
      return;
    }
    try {
      await writeStoredMessages(updated);
      sendJson(res, 200, { ok: true });
    } catch {
      sendJson(res, 500, { error: 'Mise à jour impossible.' });
    }
    return;
  }

  if (req.method === 'DELETE') {
    const existing = await readStoredMessages();
    const updated = existing.filter((item) => item.id !== id);
    try {
      await writeStoredMessages(updated);
      sendJson(res, 200, { ok: true });
    } catch {
      sendJson(res, 500, { error: 'Suppression impossible.' });
    }
    return;
  }

  sendJson(res, 405, { error: 'Méthode non autorisée.' });
}
