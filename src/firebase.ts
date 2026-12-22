import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  type User,
} from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocFromServer,
  getFirestore,
  serverTimestamp,
  updateDoc,
  type Timestamp,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

export const CANDIDATE_ADMIN_EMAIL = 'niantidiane621@gmail.com';

export const CAMPAIGN_MESSAGES_COLLECTION = 'campaign_messages';

export const MESSAGE_THEMES = [
  'Financement & Gala',
  'Partenariats & Stages',
  'Vie de promo & Social',
  'Question au candidat',
] as const;

export type MessageTheme = (typeof MESSAGE_THEMES)[number];

export interface CampaignMessageDoc {
  id: string;
  theme: MessageTheme;
  author: string;
  message: string;
  status: 'new' | 'read';
  createdAt: Timestamp | null;
  createdAtMs?: number;
  source?: 'firestore' | 'server';
}

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

export const auth = getAuth(app);

export const FIREBASE_AUTH_SETTINGS_URL = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/settings`;

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);

export function getCurrentHostname(): string {
  if (typeof window === 'undefined') return '';
  return window.location.hostname || '';
}

export function isEmbeddedInIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function isInAppWebView(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /FBAN|FBAV|Instagram|WhatsApp|Line\/|MicroMessenger|Snapchat|TikTok|; wv\)/i.test(ua);
}

export function getDirectMessagesTabUrl(): string {
  if (typeof window === 'undefined') return '/?view=messages';
  try {
    const url = new URL(window.location.href);
    url.pathname = '/';
    url.search = '?view=messages';
    url.hash = '';
    return url.toString();
  } catch {
    return '/?view=messages';
  }
}

export function isCandidateAdmin(user: User | null): boolean {
  if (!user || !user.email) return false;
  return user.email.toLowerCase() === CANDIDATE_ADMIN_EMAIL && user.emailVerified === true;
}

export interface GoogleSignInOutcome {
  status: 'signed_in' | 'redirecting' | 'cancelled' | 'error';
  user?: User;
  message: string;
  code?: string;
}

export interface GoogleSignInOptions {
  hasServerPasscode?: boolean;
}

function formatGoogleAuthError(
  err: unknown,
  options?: GoogleSignInOptions
): GoogleSignInOutcome {
  const embedded = isEmbeddedInIframe();
  const inAppBrowser = isInAppWebView();
  const hasPasscode = Boolean(options?.hasServerPasscode);
  const host = getCurrentHostname();
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code ?? '')
      : '';

  if (code === 'auth/unauthorized-domain') {
    return {
      status: 'error',
      code,
      message: `Le domaine « ${host} » n’est pas encore autorisé dans Firebase Authentication. Ajoutez ce domaine dans les paramètres Firebase pour activer la connexion Google sur ce site.`,
    };
  }

  if (
    code === 'auth/popup-blocked' ||
    code === 'auth/operation-not-supported-in-this-environment' ||
    code === 'auth/web-storage-unsupported'
  ) {
    if (inAppBrowser) {
      return {
        status: 'error',
        code,
        message:
          'Google bloque la connexion depuis ce navigateur intégré (WhatsApp / lecteur QR). Ouvrez le lien dans Chrome ou Safari puis reconnectez-vous.',
      };
    }
    return {
      status: 'error',
      code,
      message: embedded
        ? hasPasscode
          ? 'La fenêtre Google est bloquée dans cet aperçu intégré. Utilisez le code secret privé ci-dessous ou ouvrez dans un nouvel onglet.'
          : 'La fenêtre Google est bloquée dans cet aperçu intégré. Ouvrez la page dans un nouvel onglet pour vous connecter.'
        : hasPasscode
          ? 'La fenêtre Google a été bloquée par votre navigateur. Autorisez les popups, essayez la redirection Google ou utilisez votre code secret privé.'
          : 'La fenêtre Google a été bloquée par votre navigateur. Autorisez les popups ou cliquez sur « Redirection Google ».',
    };
  }

  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    if (inAppBrowser) {
      return {
        status: 'cancelled',
        code,
        message:
          'La fenêtre Google s’est fermée dans ce navigateur intégré. Ouvrez le site dans Chrome ou Safari pour vous connecter.',
      };
    }
    return {
      status: 'cancelled',
      code,
      message: embedded
        ? hasPasscode
          ? 'La fenêtre Google s’est fermée dans l’aperçu intégré. Utilisez le code secret privé ci-dessous ou ouvrez dans un nouvel onglet.'
          : 'La fenêtre Google s’est fermée dans l’aperçu intégré. Ouvrez la page dans un nouvel onglet.'
        : hasPasscode
          ? 'Fenêtre de connexion Google fermée avant la fin. Réessayez ou utilisez le code secret privé ci-dessous.'
          : 'Fenêtre de connexion Google fermée avant la fin. Réessayez ou cliquez sur « Redirection Google ».',
    };
  }

  return {
    status: 'error',
    code,
    message: embedded
      ? hasPasscode
        ? 'Connexion Google indisponible dans l’aperçu intégré. Utilisez le code secret privé ci-dessous ou ouvrez dans un nouvel onglet.'
        : 'Connexion Google indisponible dans l’aperçu intégré. Ouvrez la page dans un nouvel onglet.'
      : `Connexion Google interrompue${code ? ` (${code})` : ''}. Vérifiez que le domaine « ${host} » est autorisé sur Firebase et réessayez dans Chrome ou Safari.`,
  };
}

let pendingRedirectPromise: Promise<GoogleSignInOutcome | null> | null = null;

/**
 * Resolves any pending top-level Google redirect sign-in and surfaces errors cleanly.
 */
export function consumeGoogleRedirectOutcome(
  options?: GoogleSignInOptions
): Promise<GoogleSignInOutcome | null> {
  if (!pendingRedirectPromise) {
    pendingRedirectPromise = getRedirectResult(auth)
      .then((result): GoogleSignInOutcome | null => {
        if (!result?.user) return null;
        if (isCandidateAdmin(result.user)) {
          return {
            status: 'signed_in',
            user: result.user,
            message: 'Connexion vérifiée — vos messages sont affichés.',
          };
        }
        return {
          status: 'signed_in',
          user: result.user,
          message: `Connecté avec ${result.user.email ?? 'votre compte Google'}.`,
        };
      })
      .catch((err: unknown): GoogleSignInOutcome => formatGoogleAuthError(err, options));
  }
  return pendingRedirectPromise;
}

/**
 * Signs in with Google via popup (never forces an iframe-breaking redirect inside embedded previews).
 */
export async function signInCandidateWithGoogle(
  options?: GoogleSignInOptions
): Promise<GoogleSignInOutcome> {
  try {
    const result = await signInWithPopup(auth, googleProvider);
    if (isCandidateAdmin(result.user)) {
      return {
        status: 'signed_in',
        user: result.user,
        message: 'Connexion vérifiée — vos messages sont affichés.',
      };
    }
    return {
      status: 'signed_in',
      user: result.user,
      message: `Connecté avec ${result.user.email ?? 'votre compte Google'}.`,
    };
  } catch (err: unknown) {
    return formatGoogleAuthError(err, options);
  }
}

export async function signInCandidateWithRedirect(
  options?: GoogleSignInOptions
): Promise<GoogleSignInOutcome> {
  if (isEmbeddedInIframe()) {
    return {
      status: 'error',
      code: 'iframe-blocked',
      message: options?.hasServerPasscode
        ? 'Google bloque la redirection dans un aperçu intégré. Cliquez sur « Ouvrir dans un nouvel onglet » ou utilisez votre code secret privé.'
        : 'Google bloque la redirection dans un aperçu intégré. Cliquez sur « Ouvrir dans un nouvel onglet ».',
    };
  }
  try {
    await signInWithRedirect(auth, googleProvider);
    return {
      status: 'redirecting',
      message: 'Redirection vers Google en cours…',
    };
  } catch (err: unknown) {
    return formatGoogleAuthError(err, options);
  }
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

function generateClientMessageId(): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `m_${Date.now().toString(36)}_${rand}`;
}

export async function submitCampaignMessage(input: {
  theme: MessageTheme;
  author: string;
  message: string;
}): Promise<void> {
  const cleanAuthor = input.author.trim().slice(0, 80);
  const cleanMessage = input.message.trim().slice(0, 1500);
  const clientId = generateClientMessageId();

  const firestoreTask = addDoc(collection(db, CAMPAIGN_MESSAGES_COLLECTION), {
    theme: input.theme,
    author: cleanAuthor,
    message: cleanMessage,
    status: 'new',
    createdAt: serverTimestamp(),
  });

  const serverTask = fetch('/api/messages', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      clientId,
      theme: input.theme,
      author: cleanAuthor,
      message: cleanMessage,
    }),
  }).then((resp) => {
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  });

  const [fsResult, srvResult] = await Promise.allSettled([firestoreTask, serverTask]);

  if (fsResult.status === 'rejected' && srvResult.status === 'rejected') {
    handleFirestoreError(fsResult.reason, OperationType.CREATE, CAMPAIGN_MESSAGES_COLLECTION);
  }
}

export async function updateCampaignMessageStatus(
  id: string,
  status: 'new' | 'read'
): Promise<void> {
  const path = `${CAMPAIGN_MESSAGES_COLLECTION}/${id}`;
  try {
    await updateDoc(doc(db, CAMPAIGN_MESSAGES_COLLECTION, id), { status });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCampaignMessage(id: string): Promise<void> {
  const path = `${CAMPAIGN_MESSAGES_COLLECTION}/${id}`;
  try {
    await deleteDoc(doc(db, CAMPAIGN_MESSAGES_COLLECTION, id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ============================================================================
// Server-side private passcode inbox client (strictly in-memory Bearer token)
// ============================================================================

export interface ServerAuthStatus {
  available: boolean;
  configured: boolean;
  envLocked: boolean;
  reason?: string;
}

export async function fetchServerAdminAuthStatus(): Promise<ServerAuthStatus> {
  try {
    const resp = await fetch('/api/admin/auth/status', { cache: 'no-store' });
    if (!resp.ok) return { available: false, configured: false, envLocked: false };
    const data = (await resp.json()) as {
      available?: boolean;
      configured?: boolean;
      envLocked?: boolean;
      reason?: string;
    };
    const available = typeof data.available === 'boolean' ? data.available : true;
    return {
      available,
      configured: Boolean(data.configured),
      envLocked: Boolean(data.envLocked),
      reason: typeof data.reason === 'string' ? data.reason : undefined,
    };
  } catch {
    return { available: false, configured: false, envLocked: false };
  }
}

export async function claimServerAdminPasscode(
  email: string,
  passcode: string
): Promise<{ ok: true; token: string } | { ok: false; error: string }> {
  try {
    const resp = await fetch('/api/admin/auth/claim', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, passcode }),
    });
    const data = (await resp.json().catch(() => ({}))) as { token?: string; error?: string };
    if (!resp.ok || !data.token) {
      return { ok: false, error: data.error || 'Impossible de définir le code secret.' };
    }
    return { ok: true, token: data.token };
  } catch {
    return { ok: false, error: 'Serveur indisponible pour le moment.' };
  }
}

export async function loginServerAdminPasscode(
  passcode: string
): Promise<{ ok: true; token: string } | { ok: false; error: string }> {
  try {
    const resp = await fetch('/api/admin/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode }),
    });
    const data = (await resp.json().catch(() => ({}))) as { token?: string; error?: string };
    if (!resp.ok || !data.token) {
      return { ok: false, error: data.error || 'Code secret incorrect.' };
    }
    return { ok: true, token: data.token };
  } catch {
    return { ok: false, error: 'Serveur indisponible pour le moment.' };
  }
}

export async function fetchServerMessages(token: string): Promise<CampaignMessageDoc[]> {
  const resp = await fetch('/api/messages', {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  });
  if (!resp.ok) {
    throw new Error(resp.status === 401 ? 'Session expirée.' : 'Chargement impossible.');
  }
  const data = (await resp.json()) as {
    messages?: {
      id: string;
      theme: string;
      author: string;
      message: string;
      status: 'new' | 'read';
      createdAtMs: number;
    }[];
  };
  return (data.messages ?? []).map((m) => ({
    id: m.id,
    theme: (MESSAGE_THEMES.includes(m.theme as MessageTheme)
      ? m.theme
      : MESSAGE_THEMES[0]) as MessageTheme,
    author: m.author,
    message: m.message,
    status: m.status === 'read' ? 'read' : 'new',
    createdAt: null,
    createdAtMs: m.createdAtMs,
    source: 'server',
  }));
}

export async function updateServerMessageStatus(
  token: string,
  id: string,
  status: 'new' | 'read'
): Promise<void> {
  const resp = await fetch(`/api/messages/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ status }),
  });
  if (!resp.ok) {
    throw new Error('Mise à jour impossible.');
  }
}

export async function deleteServerMessage(token: string, id: string): Promise<void> {
  const resp = await fetch(`/api/messages/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!resp.ok) {
    throw new Error('Suppression impossible.');
  }
}
