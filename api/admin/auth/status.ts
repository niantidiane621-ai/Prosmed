import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  isPersistentStoreConfigured,
  readStoredAdminAuth,
  sendJson,
} from '../../_lib/store';

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse
): Promise<void> {
  if (req.method !== 'GET') {
    sendJson(res, 405, { error: 'Méthode non autorisée.' });
    return;
  }

  if (!isPersistentStoreConfigured()) {
    sendJson(res, 200, {
      available: false,
      configured: false,
      envLocked: false,
      reason: 'storage_not_configured',
    });
    return;
  }

  const envPasscode = (process.env.CANDIDATE_ADMIN_PASSCODE || '').trim();
  const stored = envPasscode ? null : await readStoredAdminAuth();

  sendJson(res, 200, {
    available: true,
    configured: Boolean(envPasscode) || Boolean(stored),
    envLocked: Boolean(envPasscode),
  });
}
