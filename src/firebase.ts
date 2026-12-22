import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  setPersistence,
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
void setPersistence(auth, browserLocalPersistence).catch(() => {});
// Resolve any pending Google redirect login seamlessly on load
void getRedirectResult(auth).catch(() => {});

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);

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

/**
 * Signs in with Google using popup first, and automatically falls back to redirect
 * when popups are blocked or unsupported (mobile in-app browsers, strict iframes).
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
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code ?? '')
        : '';

    if (
      code === 'auth/popup-blocked' ||
      code === 'auth/operation-not-supported-in-this-environment' ||
      code === 'auth/web-storage-unsupported'
    ) {
      try {
        await signInWithRedirect(auth, googleProvider);
        return {
          status: 'redirecting',
          code,
          message: 'Redirection vers Google en cours…',
        };
      } catch {
        return {
          status: 'error',
          code,
          message:
            'Fenêtre Google bloquée par le navigateur. Ouvrez le lien dans un nouvel onglet pour vous connecter.',
        };
      }
    }

    if (code === 'auth/unauthorized-domain') {
      return {
        status: 'error',
        code,
        message:
          'Ce domaine n’est pas encore autorisé pour la connexion Google. Ouvrez l’application depuis son lien officiel.',
      };
    }

    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      return {
        status: 'cancelled',
        code,
        message:
          'Fenêtre de connexion fermée. Si elle se ferme toute seule, utilisez « Connexion par redirection ».',
      };
    }

    return {
      status: 'error',
      code,
      message:
        'Impossible d’ouvrir la connexion Google ici. Essayez « Connexion par redirection » ou ouvrez dans un nouvel onglet.',
    };
  }
}

export async function signInCandidateWithRedirect(): Promise<GoogleSignInOutcome> {
  try {
    await signInWithRedirect(auth, googleProvider);
    return {
      status: 'redirecting',
      message: 'Redirection vers Google en cours…',
    };
  } catch (err: unknown) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code ?? '')
        : '';
    return {
      status: 'error',
      code,
      message:
        'La redirection Google a été bloquée dans cet aperçu. Ouvrez le site dans un nouvel onglet du navigateur.',
    };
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
