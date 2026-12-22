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

function formatGoogleAuthError(err: unknown): GoogleSignInOutcome {
  const embedded = isEmbeddedInIframe();
  const inAppBrowser = isInAppWebView();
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
        ? 'La fenêtre Google est bloquée dans cet aperçu intégré. Ouvrez la page dans un nouvel onglet pour vous connecter avec Google.'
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
        ? 'La fenêtre Google s’est fermée dans l’aperçu intégré. Ouvrez la page dans un nouvel onglet pour vous connecter avec Google.'
        : 'Fenêtre de connexion Google fermée avant la fin. Réessayez ou cliquez sur « Redirection Google ».',
    };
  }

  return {
    status: 'error',
    code,
    message: embedded
      ? 'Connexion Google indisponible dans l’aperçu intégré. Ouvrez la page dans un nouvel onglet.'
      : `Connexion Google interrompue${code ? ` (${code})` : ''}. Vérifiez que le domaine « ${host} » est autorisé sur Firebase et réessayez dans Chrome ou Safari.`,
  };
}

let pendingRedirectPromise: Promise<GoogleSignInOutcome | null> | null = null;

/**
 * Resolves any pending top-level Google redirect sign-in and surfaces errors cleanly.
 */
export function consumeGoogleRedirectOutcome(): Promise<GoogleSignInOutcome | null> {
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
      .catch((err: unknown): GoogleSignInOutcome => formatGoogleAuthError(err));
  }
  return pendingRedirectPromise;
}

/**
 * Signs in with Google via popup (never forces an iframe-breaking redirect inside embedded previews).
 */
export async function signInCandidateWithGoogle(): Promise<GoogleSignInOutcome> {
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
    return formatGoogleAuthError(err);
  }
}

export async function signInCandidateWithRedirect(): Promise<GoogleSignInOutcome> {
  if (isEmbeddedInIframe()) {
    return {
      status: 'error',
      code: 'iframe-blocked',
      message:
        'Google bloque la redirection dans un aperçu intégré. Cliquez sur « Ouvrir dans un nouvel onglet ».',
    };
  }
  try {
    await signInWithRedirect(auth, googleProvider);
    return {
      status: 'redirecting',
      message: 'Redirection vers Google en cours…',
    };
  } catch (err: unknown) {
    return formatGoogleAuthError(err);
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

export async function submitCampaignMessage(input: {
  theme: MessageTheme;
  author: string;
  message: string;
}): Promise<void> {
  const cleanAuthor = input.author.trim().slice(0, 80);
  const cleanMessage = input.message.trim().slice(0, 1500);

  try {
    await addDoc(collection(db, CAMPAIGN_MESSAGES_COLLECTION), {
      theme: input.theme,
      author: cleanAuthor,
      message: cleanMessage,
      status: 'new',
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, CAMPAIGN_MESSAGES_COLLECTION);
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
