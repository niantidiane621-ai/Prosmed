import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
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
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);

export function isCandidateAdmin(user: User | null): boolean {
  if (!user || !user.email) return false;
  return user.email.toLowerCase() === CANDIDATE_ADMIN_EMAIL && user.emailVerified === true;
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
