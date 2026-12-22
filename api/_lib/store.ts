import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

export const CANDIDATE_ADMIN_EMAIL = 'niantidiane621@gmail.com';
export const SESSION_TTL_MS = 8 * 60 * 60 * 1000;

export const ALLOWED_MESSAGE_THEMES = new Set([
  'Financement & Gala',
  'Partenariats & Stages',
  'Vie de promo & Social',
  'Question au candidat',
]);

export interface StoredCampaignMessage {
  id: string;
  theme: string;
  author: string;
  message: string;
  status: 'new' | 'read';
  createdAtMs: number;
}

export interface StoredAdminAuth {
  salt: string;
  hash: string;
  createdAt: string;
}

const MESSAGES_REDIS_KEY = 'prosmed:campaign_messages:v1';
const ADMIN_AUTH_REDIS_KEY = 'prosmed:admin_auth:v1';
const EPHEMERAL_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');

function getRedisConfig(): { url: string; token: string } | null {
  const url = (
    process.env.KV_REST_API_URL ||
    process.env.UPSTASH_REDIS_REST_URL ||
    ''
  ).trim();
  const token = (
    process.env.KV_REST_API_TOKEN ||
    process.env.UPSTASH_REDIS_REST_TOKEN ||
    ''
  ).trim();
  if (!url || !token || !url.startsWith('https://')) {
    return null;
  }
  return { url: url.replace(/\/+$/, ''), token };
}

export function isPersistentStoreConfigured(): boolean {
  return getRedisConfig() !== null;
}

async function redisCommand<T = unknown>(args: (string | number)[]): Promise<T> {
  const cfg = getRedisConfig();
  if (!cfg) {
    throw new Error('Stockage serveur non configuré.');
  }
  const resp = await fetch(cfg.url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(args),
  });
  if (!resp.ok) {
    throw new Error(`Redis HTTP ${resp.status}`);
  }
  const data = (await resp.json()) as { result?: T; error?: string };
  if (data.error) {
    throw new Error(data.error);
  }
  return data.result as T;
}

function getSessionSecret(): string {
  const explicit = (process.env.ADMIN_SESSION_SECRET || '').trim();
  if (explicit) return explicit;
  const envPass = (process.env.CANDIDATE_ADMIN_PASSCODE || '').trim();
  if (envPass) {
    return crypto
      .createHmac('sha256', 'prosmed-session-key-v1')
      .update(envPass, 'utf8')
      .digest('hex');
  }
  const redisCfg = getRedisConfig();
  if (redisCfg) {
    return crypto
      .createHmac('sha256', 'prosmed-session-key-v1')
      .update(redisCfg.token, 'utf8')
      .digest('hex');
  }
  return EPHEMERAL_FALLBACK_SECRET;
}

export function hashPasscodeScrypt(passcode: string, saltHex: string): Buffer {
  return crypto.scryptSync(passcode, Buffer.from(saltHex, 'hex'), 64, {
    N: 16384,
    r: 8,
    p: 1,
  });
}

export function verifyEnvPasscode(candidate: string, configured: string): boolean {
  const a = crypto.createHash('sha256').update(candidate, 'utf8').digest();
  const b = crypto.createHash('sha256').update(configured, 'utf8').digest();
  return crypto.timingSafeEqual(a, b);
}

export function signAdminSessionToken(): { token: string; expiresAt: number } {
  const expiresAt = Date.now() + SESSION_TTL_MS;
  const payload = Buffer.from(
    JSON.stringify({
      sub: CANDIDATE_ADMIN_EMAIL,
      exp: expiresAt,
      nonce: crypto.randomBytes(8).toString('hex'),
    }),
    'utf8'
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payload)
    .digest('base64url');
  return { token: `${payload}.${sig}`, expiresAt };
}

export function verifyAdminSessionToken(authHeader: string | undefined): boolean {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return false;
  const token = authHeader.slice(7).trim();
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return false;
  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payloadB64)
    .digest();
  let providedSig: Buffer;
  try {
    providedSig = Buffer.from(sigB64, 'base64url');
  } catch {
    return false;
  }
  if (
    providedSig.length !== expectedSig.length ||
    !crypto.timingSafeEqual(providedSig, expectedSig)
  ) {
    return false;
  }
  try {
    const decoded = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8')
    ) as { sub?: string; exp?: number };
    return (
      decoded.sub === CANDIDATE_ADMIN_EMAIL &&
      typeof decoded.exp === 'number' &&
      decoded.exp > Date.now()
    );
  } catch {
    return false;
  }
}

export async function readStoredAdminAuth(): Promise<StoredAdminAuth | null> {
  if (!isPersistentStoreConfigured()) return null;
  try {
    const raw = await redisCommand<string | null>(['GET', ADMIN_AUTH_REDIS_KEY]);
    if (!raw || typeof raw !== 'string') return null;
    const parsed = JSON.parse(raw) as Partial<StoredAdminAuth>;
    if (typeof parsed.salt === 'string' && typeof parsed.hash === 'string') {
      return {
        salt: parsed.salt,
        hash: parsed.hash,
        createdAt:
          typeof parsed.createdAt === 'string'
            ? parsed.createdAt
            : new Date().toISOString(),
      };
    }
    return null;
  } catch {
    return null;
  }
}

export async function claimStoredAdminAuth(
  record: StoredAdminAuth
): Promise<boolean> {
  const result = await redisCommand<string | null>([
    'SET',
    ADMIN_AUTH_REDIS_KEY,
    JSON.stringify(record),
    'NX',
  ]);
  return result === 'OK';
}

export async function readStoredMessages(): Promise<StoredCampaignMessage[]> {
  if (!isPersistentStoreConfigured()) return [];
  try {
    const raw = await redisCommand<string | null>(['GET', MESSAGES_REDIS_KEY]);
    if (!raw || typeof raw !== 'string') return [];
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

export async function writeStoredMessages(
  messages: StoredCampaignMessage[]
): Promise<void> {
  await redisCommand(['SET', MESSAGES_REDIS_KEY, JSON.stringify(messages)]);
}

export function getClientIp(req: IncomingMessage): string {
  const forwarded = Array.isArray(req.headers['x-forwarded-for'])
    ? req.headers['x-forwarded-for'][0]
    : req.headers['x-forwarded-for']?.split(',')[0]?.trim();
  return (forwarded || req.socket?.remoteAddress || 'unknown').slice(0, 80);
}

export async function checkRateLimit(
  scope: string,
  ip: string,
  maxRequests: number,
  windowSec: number
): Promise<boolean> {
  if (!isPersistentStoreConfigured()) return true;
  try {
    const ipHash = crypto
      .createHash('sha256')
      .update(`${scope}:${ip}`, 'utf8')
      .digest('hex')
      .slice(0, 24);
    const key = `prosmed:rl:${scope}:${ipHash}`;
    const count = await redisCommand<number>(['INCR', key]);
    if (count === 1) {
      await redisCommand(['EXPIRE', key, windowSec]);
    }
    return typeof count !== 'number' || count <= maxRequests;
  } catch {
    return true;
  }
}

export function isAllowedOrigin(req: IncomingMessage): boolean {
  const originHeader = req.headers.origin;
  if (!originHeader || typeof originHeader !== 'string') return true;
  try {
    const originHost = new URL(originHeader).host;
    const forwardedHost = Array.isArray(req.headers['x-forwarded-host'])
      ? req.headers['x-forwarded-host'][0]
      : req.headers['x-forwarded-host']?.split(',')[0]?.trim();
    const requestHost = req.headers.host;
    return (
      originHost === requestHost ||
      (Boolean(forwardedHost) && originHost === forwardedHost)
    );
  } catch {
    return false;
  }
}

export function sendJson(
  res: ServerResponse,
  statusCode: number,
  payload: unknown
): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

export async function readJsonBody(
  req: IncomingMessage & { body?: unknown }
): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    return req.body as Record<string, unknown>;
  }
  if (typeof req.body === 'string') {
    try {
      const parsed = JSON.parse(req.body);
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.byteLength;
    if (total > 64 * 1024) {
      throw new Error('Payload too large');
    }
    chunks.push(buf);
  }
  if (chunks.length === 0) return {};
  try {
    const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}
