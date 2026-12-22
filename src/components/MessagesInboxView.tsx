import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Inbox,
  KeyRound,
  Lock,
  LogOut,
  MailOpen,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
  type Timestamp,
} from 'firebase/firestore';
import type { CampaignState } from '../types/campaign';
import { resolveActiveFont, resolveActivePalette } from '../data/presets';
import {
  auth,
  CAMPAIGN_MESSAGES_COLLECTION,
  CANDIDATE_ADMIN_EMAIL,
  claimServerAdminPasscode,
  consumeGoogleRedirectOutcome,
  db,
  deleteCampaignMessage,
  deleteServerMessage,
  fetchServerAdminAuthStatus,
  fetchServerMessages,
  FIREBASE_AUTH_SETTINGS_URL,
  getCurrentHostname,
  getDirectMessagesTabUrl,
  handleFirestoreError,
  isCandidateAdmin,
  isEmbeddedInIframe,
  loginServerAdminPasscode,
  MESSAGE_THEMES,
  OperationType,
  signInCandidateWithGoogle,
  signInCandidateWithRedirect,
  updateCampaignMessageStatus,
  updateServerMessageStatus,
  type CampaignMessageDoc,
  type MessageTheme,
  type ServerAuthStatus,
} from '../firebase';

interface MessagesInboxViewProps {
  state: CampaignState;
  onNotify: (msg: string) => void;
}

function getMessageTimestampMs(item: CampaignMessageDoc): number {
  if (typeof item.createdAtMs === 'number' && item.createdAtMs > 0) {
    return item.createdAtMs;
  }
  if (item.createdAt) {
    try {
      return item.createdAt.toMillis();
    } catch {
      return 0;
    }
  }
  return 0;
}

function formatMessageDate(item: CampaignMessageDoc): string {
  const ms = getMessageTimestampMs(item);
  if (!ms) return 'À l’instant';
  try {
    return new Date(ms).toLocaleString('fr-FR', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export const MessagesInboxView: React.FC<MessagesInboxViewProps> = ({
  state,
  onNotify,
}) => {
  const palette = resolveActivePalette(state);
  const font = resolveActiveFont(state);

  const embedded = useMemo(() => isEmbeddedInIframe(), []);
  const directInboxUrl = useMemo(() => getDirectMessagesTabUrl(), []);
  const currentHostname = useMemo(() => getCurrentHostname(), []);

  // Google Auth state
  const [authReady, setAuthReady] = useState(false);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authErrorCode, setAuthErrorCode] = useState<string | null>(null);
  const [copiedHost, setCopiedHost] = useState(false);

  // Server passcode auth state (token strictly kept in React memory, never localStorage)
  const [serverAuthStatus, setServerAuthStatus] = useState<ServerAuthStatus>({
    available: false,
    configured: false,
    envLocked: false,
  });
  const [serverStatusLoaded, setServerStatusLoaded] = useState(false);
  const [serverToken, setServerToken] = useState<string | null>(null);
  const [claimEmail, setClaimEmail] = useState(CANDIDATE_ADMIN_EMAIL);
  const [passcodeInput, setPasscodeInput] = useState('');
  const [passcodeConfirm, setPasscodeConfirm] = useState('');
  const [passcodeBusy, setPasscodeBusy] = useState(false);
  const [passcodeError, setPasscodeError] = useState<string | null>(null);

  // Messages state (Firestore + server backup)
  const [firestoreMessages, setFirestoreMessages] = useState<CampaignMessageDoc[]>([]);
  const [serverMessages, setServerMessages] = useState<CampaignMessageDoc[]>([]);
  const [loadingFs, setLoadingFs] = useState(false);
  const [loadingSrv, setLoadingSrv] = useState(false);
  const [inboxError, setInboxError] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<'all' | 'new'>('all');
  const [themeFilter, setThemeFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const googleAdminSignedIn = isCandidateAdmin(currentUser);
  const hasAnyAdminAccess = googleAdminSignedIn || Boolean(serverToken);

  // Track Firebase Auth session & surface any pending redirect outcome
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
      setAuthReady(true);
    });
    void consumeGoogleRedirectOutcome().then((outcome) => {
      if (!outcome) return;
      if (outcome.status === 'signed_in') {
        setAuthError(null);
        setAuthErrorCode(null);
        onNotify(outcome.message);
      } else if (outcome.status === 'error' || outcome.status === 'cancelled') {
        setAuthError(outcome.message);
        setAuthErrorCode(outcome.code ?? null);
      }
    });
    return unsubscribe;
  }, [onNotify]);

  // Probe server passcode auth availability on mount
  useEffect(() => {
    let active = true;
    void fetchServerAdminAuthStatus().then((status) => {
      if (!active) return;
      setServerAuthStatus(status);
      setServerStatusLoaded(true);
    });
    return () => {
      active = false;
    };
  }, []);

  // Load Firestore messages live when verified Google admin is signed in
  useEffect(() => {
    if (!authReady || !googleAdminSignedIn) {
      setFirestoreMessages([]);
      setLoadingFs(false);
      return;
    }

    setLoadingFs(true);
    setInboxError(null);

    const q = query(
      collection(db, CAMPAIGN_MESSAGES_COLLECTION),
      orderBy('createdAt', 'desc'),
      limit(150)
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const next: CampaignMessageDoc[] = snapshot.docs.map((docSnap) => {
          const data = docSnap.data();
          const createdAt = (data.createdAt as Timestamp | null) ?? null;
          return {
            id: docSnap.id,
            theme: (data.theme as MessageTheme) || MESSAGE_THEMES[0],
            author: typeof data.author === 'string' ? data.author : '',
            message: typeof data.message === 'string' ? data.message : '',
            status: data.status === 'read' ? 'read' : 'new',
            createdAt,
            createdAtMs: createdAt ? createdAt.toMillis() : undefined,
            source: 'firestore',
          };
        });
        setFirestoreMessages(next);
        setLoadingFs(false);
      },
      (error) => {
        setLoadingFs(false);
        setInboxError('Impossible de charger les messages cloud. Vérifiez votre connexion.');
        try {
          handleFirestoreError(error, OperationType.LIST, CAMPAIGN_MESSAGES_COLLECTION);
        } catch {
          // Structured error logged
        }
      }
    );

    return unsubscribe;
  }, [authReady, googleAdminSignedIn]);

  // Load server-stored messages when unlocked with private code secret
  const refreshServerMessages = useCallback(
    async (token: string) => {
      setLoadingSrv(true);
      setInboxError(null);
      try {
        const list = await fetchServerMessages(token);
        setServerMessages(list);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Chargement impossible.';
        if (msg.includes('expirée')) {
          setServerToken(null);
          setServerMessages([]);
          setPasscodeError('Votre session a expiré. Saisissez votre code secret pour continuer.');
        } else {
          setInboxError(msg);
        }
      } finally {
        setLoadingSrv(false);
      }
    },
    []
  );

  useEffect(() => {
    if (!serverToken) {
      setServerMessages([]);
      setLoadingSrv(false);
      return;
    }
    void refreshServerMessages(serverToken);
  }, [serverToken, refreshServerMessages]);

  // Merge Firestore + Server messages cleanly without duplicates
  const messages = useMemo(() => {
    const combined: CampaignMessageDoc[] = [...firestoreMessages];
    for (const srv of serverMessages) {
      const srvMs = getMessageTimestampMs(srv);
      const duplicateInFs = firestoreMessages.some((fs) => {
        if (fs.message !== srv.message || fs.author !== srv.author || fs.theme !== srv.theme) {
          return false;
        }
        const fsMs = getMessageTimestampMs(fs);
        return fsMs === 0 || srvMs === 0 || Math.abs(fsMs - srvMs) < 120_000;
      });
      if (!duplicateInFs) {
        combined.push(srv);
      }
    }
    return combined.sort((a, b) => getMessageTimestampMs(b) - getMessageTimestampMs(a));
  }, [firestoreMessages, serverMessages]);

  const handlePopupSignIn = async () => {
    setAuthBusy(true);
    setAuthError(null);
    setAuthErrorCode(null);
    const outcome = await signInCandidateWithGoogle({
      hasServerPasscode: serverAuthStatus.available,
    });
    setAuthBusy(false);

    if (outcome.status === 'signed_in') {
      onNotify(outcome.message);
    } else if (outcome.status === 'redirecting') {
      onNotify(outcome.message);
    } else {
      setAuthError(outcome.message);
      setAuthErrorCode(outcome.code ?? null);
      onNotify(outcome.message);
    }
  };

  const handleRedirectSignIn = async () => {
    setAuthBusy(true);
    setAuthError(null);
    setAuthErrorCode(null);
    const outcome = await signInCandidateWithRedirect({
      hasServerPasscode: serverAuthStatus.available,
    });
    if (outcome.status !== 'redirecting') {
      setAuthBusy(false);
      setAuthError(outcome.message);
      setAuthErrorCode(outcome.code ?? null);
      onNotify(outcome.message);
    }
  };

  const handleCopyHostname = async () => {
    if (!currentHostname) return;
    try {
      await navigator.clipboard.writeText(currentHostname);
      setCopiedHost(true);
      onNotify(`Domaine copié : ${currentHostname}`);
      window.setTimeout(() => setCopiedHost(false), 2500);
    } catch {
      onNotify(`Copiez ce domaine manuellement : ${currentHostname}`);
    }
  };

  const handleClaimPasscode = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasscodeError(null);
    const trimmed = passcodeInput.trim();
    if (trimmed.length < 6) {
      setPasscodeError('Choisissez un code secret d’au moins 6 caractères.');
      return;
    }
    if (trimmed !== passcodeConfirm.trim()) {
      setPasscodeError('Les deux saisies du code secret ne correspondent pas.');
      return;
    }

    setPasscodeBusy(true);
    const result = await claimServerAdminPasscode(claimEmail.trim(), trimmed);
    setPasscodeBusy(false);

    if (result.ok) {
      setServerToken(result.token);
      setServerAuthStatus((prev) => ({ ...prev, configured: true }));
      setPasscodeInput('');
      setPasscodeConfirm('');
      onNotify('Code secret enregistré et boîte de réception déverrouillée.');
    } else {
      setPasscodeError(result.error);
    }
  };

  const handleLoginPasscode = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasscodeError(null);
    const trimmed = passcodeInput.trim();
    if (!trimmed) {
      setPasscodeError('Veuillez saisir votre code secret.');
      return;
    }

    setPasscodeBusy(true);
    const result = await loginServerAdminPasscode(trimmed);
    setPasscodeBusy(false);

    if (result.ok) {
      setServerToken(result.token);
      setPasscodeInput('');
      onNotify('Accès déverrouillé.');
    } else {
      setPasscodeError(result.error);
    }
  };

  const handleSignOutAll = async () => {
    setAuthBusy(true);
    setAuthError(null);
    setServerToken(null);
    setServerMessages([]);
    try {
      if (currentUser) {
        await signOut(auth);
      }
      onNotify('Déconnecté.');
    } catch {
      onNotify('Session fermée.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleToggleRead = async (item: CampaignMessageDoc) => {
    const nextStatus = item.status === 'new' ? 'read' : 'new';
    try {
      if (item.source === 'server' && serverToken) {
        await updateServerMessageStatus(serverToken, item.id, nextStatus);
        setServerMessages((prev) =>
          prev.map((m) => (m.id === item.id ? { ...m, status: nextStatus } : m))
        );
      } else {
        await updateCampaignMessageStatus(item.id, nextStatus);
      }
    } catch {
      onNotify('Impossible de mettre à jour le statut.');
    }
  };

  const handleDelete = async (item: CampaignMessageDoc) => {
    try {
      if (item.source === 'server' && serverToken) {
        await deleteServerMessage(serverToken, item.id);
        setServerMessages((prev) => prev.filter((m) => m.id !== item.id));
      } else {
        await deleteCampaignMessage(item.id);
      }
      onNotify('Message supprimé.');
    } catch {
      onNotify('Impossible de supprimer ce message.');
    }
  };

  const unreadCount = useMemo(
    () => messages.filter((m) => m.status === 'new').length,
    [messages]
  );

  const filteredMessages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return messages.filter((item) => {
      if (statusFilter === 'new' && item.status !== 'new') return false;
      if (themeFilter !== 'all' && item.theme !== themeFilter) return false;
      if (
        q &&
        !item.message.toLowerCase().includes(q) &&
        !(item.author || 'camarade anonyme').toLowerCase().includes(q) &&
        !item.theme.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [messages, statusFilter, themeFilter, searchQuery]);

  const loading = loadingFs || loadingSrv;

  return (
    <div
      className="min-h-[calc(100vh-65px)] py-10 px-6"
      style={{ backgroundColor: palette.surface, color: palette.ink, fontFamily: font.bodyFamily }}
    >
      <div className="max-w-4xl mx-auto space-y-8">
        {/* Header */}
        <header className="flex flex-wrap items-end justify-between gap-4 pb-6 border-b border-black/10">
          <div className="space-y-1">
            <div className="text-xs font-semibold" style={{ color: palette.accent }}>
              Boîte de réception privée
            </div>
            <h1
              className="text-2xl md:text-4xl font-semibold"
              style={{ fontFamily: font.displayFamily, color: palette.primary }}
            >
              Mes messages reçus
            </h1>
            <p className="text-sm text-[#5C5850]">
              Tous les messages envoyés en toute confidentialité depuis le programme interactif.
            </p>
          </div>

          {hasAnyAdminAccess && (
            <div className="flex items-center gap-2.5 text-xs">
              <span className="text-[#5C5850]">
                {googleAdminSignedIn && currentUser?.email
                  ? currentUser.email
                  : `${CANDIDATE_ADMIN_EMAIL} (code privé)`}
              </span>
              {serverToken && (
                <button
                  type="button"
                  onClick={() => void refreshServerMessages(serverToken)}
                  disabled={loadingSrv}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 font-semibold text-[#5C5850] hover:text-[#112545] rounded-md border border-black/15 bg-white cursor-pointer"
                  title="Actualiser les messages"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingSrv ? 'animate-spin' : ''}`} />
                  Actualiser
                </button>
              )}
              <button
                type="button"
                onClick={handleSignOutAll}
                disabled={authBusy}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold text-[#5C5850] hover:text-[#112545] rounded-md border border-black/15 bg-white cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Déconnexion
              </button>
            </div>
          )}
        </header>

        {/* Auth Gate when neither Google Admin nor Server Passcode is unlocked */}
        {!authReady && !serverStatusLoaded ? (
          <div className="bg-white border border-black/10 rounded-lg p-8 text-sm text-[#6B665D]">
            Vérification de votre session…
          </div>
        ) : !hasAnyAdminAccess ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
            {/* Option 1: Direct private passcode (100% iframe & mobile safe, zero Google popups!) */}
            {serverAuthStatus.available && (
              <div className="bg-white border border-black/10 rounded-lg p-6 space-y-5">
                <div className="flex items-start gap-3">
                  <div
                    className="w-9 h-9 rounded-full flex items-center justify-center text-white shrink-0"
                    style={{ backgroundColor: palette.primary }}
                  >
                    <KeyRound className="w-4 h-4" />
                  </div>
                  <div className="space-y-1">
                    <div className="text-[11px] font-semibold uppercase tracking-[0.12em]" style={{ color: palette.accent }}>
                      Recommandé ici · Sans blocage
                    </div>
                    <h2 className="text-base font-semibold" style={{ color: palette.primary }}>
                      {serverAuthStatus.configured
                        ? 'Accès direct par code secret'
                        : 'Créer votre code secret privé'}
                    </h2>
                    <p className="text-xs text-[#5C5850] leading-relaxed">
                      {serverAuthStatus.configured
                        ? 'Ouvrez vos messages instantanément ici, même lorsque votre navigateur bloque les fenêtres Google.'
                        : 'Définissez une seule fois un code secret personnel pour consulter vos messages sans jamais être bloqué par les popups Google.'}
                    </p>
                  </div>
                </div>

                {passcodeError && (
                  <div className="rounded-md bg-[#FDF6F6] border border-[#E5C6C6] px-3.5 py-2.5 text-xs text-[#7D2E2E] leading-relaxed">
                    {passcodeError}
                  </div>
                )}

                {serverAuthStatus.configured ? (
                  <form onSubmit={handleLoginPasscode} className="space-y-3.5">
                    <div className="space-y-1.5">
                      <label htmlFor="admin-passcode-login" className="block text-xs font-medium text-[#3D3A34]">
                        Code secret candidat
                      </label>
                      <input
                        id="admin-passcode-login"
                        type="password"
                        value={passcodeInput}
                        onChange={(e) => setPasscodeInput(e.target.value)}
                        autoComplete="current-password"
                        placeholder="Saisissez votre code secret"
                        className="w-full px-3.5 py-2.5 text-sm rounded-md border border-black/15 bg-white focus:outline-none focus:border-[#112545]"
                        required
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={passcodeBusy}
                      className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white rounded-md transition-opacity hover:opacity-90 disabled:opacity-60 cursor-pointer"
                      style={{ backgroundColor: palette.primary }}
                    >
                      <Lock className="w-3.5 h-3.5" />
                      <span>{passcodeBusy ? 'Vérification…' : 'Ouvrir mes messages'}</span>
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleClaimPasscode} className="space-y-3.5">
                    <div className="space-y-1.5">
                      <label htmlFor="admin-claim-email" className="block text-xs font-medium text-[#3D3A34]">
                        Votre adresse e-mail candidat
                      </label>
                      <input
                        id="admin-claim-email"
                        type="email"
                        value={claimEmail}
                        onChange={(e) => setClaimEmail(e.target.value)}
                        className="w-full px-3.5 py-2 text-sm rounded-md border border-black/15 bg-[#FAF9F6] focus:outline-none focus:border-[#112545]"
                        required
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label htmlFor="admin-claim-code" className="block text-xs font-medium text-[#3D3A34]">
                        Choisir un code secret (6 caractères minimum)
                      </label>
                      <input
                        id="admin-claim-code"
                        type="password"
                        value={passcodeInput}
                        onChange={(e) => setPasscodeInput(e.target.value)}
                        autoComplete="new-password"
                        placeholder="Votre code secret personnel"
                        className="w-full px-3.5 py-2 text-sm rounded-md border border-black/15 bg-white focus:outline-none focus:border-[#112545]"
                        required
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label htmlFor="admin-claim-confirm" className="block text-xs font-medium text-[#3D3A34]">
                        Confirmer le code secret
                      </label>
                      <input
                        id="admin-claim-confirm"
                        type="password"
                        value={passcodeConfirm}
                        onChange={(e) => setPasscodeConfirm(e.target.value)}
                        autoComplete="new-password"
                        placeholder="Répétez votre code secret"
                        className="w-full px-3.5 py-2 text-sm rounded-md border border-black/15 bg-white focus:outline-none focus:border-[#112545]"
                        required
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={passcodeBusy}
                      className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white rounded-md transition-opacity hover:opacity-90 disabled:opacity-60 cursor-pointer"
                      style={{ backgroundColor: palette.primary }}
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      <span>{passcodeBusy ? 'Enregistrement…' : 'Enregistrer et voir mes messages'}</span>
                    </button>
                  </form>
                )}
              </div>
            )}

            {!serverAuthStatus.available && serverStatusLoaded && (
              <div className="bg-white border border-[#E4D9C2] rounded-lg p-6 space-y-3">
                <div className="flex items-start gap-3">
                  <div
                    className="w-9 h-9 rounded-full flex items-center justify-center text-white shrink-0"
                    style={{ backgroundColor: palette.primary }}
                  >
                    <KeyRound className="w-4 h-4" />
                  </div>
                  <div className="space-y-1">
                    <h2 className="text-base font-semibold" style={{ color: palette.primary }}>
                      Activer la boîte serveur par code sur Vercel
                    </h2>
                    <p className="text-xs text-[#5C5850] leading-relaxed">
                      Pour enregistrer les messages sur votre serveur Vercel et les déverrouiller uniquement avec votre code secret, connectez une base gratuite <strong>Upstash Redis</strong> dans <strong>Vercel → Storage</strong> et ajoutez la variable secrète <strong>CANDIDATE_ADMIN_PASSCODE</strong> dans <strong>Vercel → Settings → Environment Variables</strong>, puis redéployez.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Option 2: Google Sign-In (works smoothly in a standalone browser tab) */}
            <div className="bg-white border border-black/10 rounded-lg p-6 space-y-5">
              <div className="flex items-start gap-3">
                <div
                  className="w-9 h-9 rounded-full flex items-center justify-center text-white shrink-0"
                  style={{ backgroundColor: palette.accent }}
                >
                  <Inbox className="w-4 h-4" />
                </div>
                <div className="space-y-1">
                  <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6B665D]">
                    Compte Google · Synchronisation cloud
                  </div>
                  <h2 className="text-base font-semibold" style={{ color: palette.primary }}>
                    Connexion avec {CANDIDATE_ADMIN_EMAIL}
                  </h2>
                  <p className="text-xs text-[#5C5850] leading-relaxed">
                    {embedded
                      ? 'Dans un aperçu intégré, Google bloque souvent les fenêtres de connexion. Ouvrez la page dans un nouvel onglet pour vous connecter sans erreur.'
                      : 'Connectez-vous avec votre compte Google pour synchroniser tous vos messages enregistrés sur le cloud.'}
                  </p>
                </div>
              </div>

              {currentUser && (
                <div className="rounded-md bg-[#FAF8F2] border border-black/10 px-4 py-3 text-xs text-[#5C5850] flex flex-wrap items-center justify-between gap-2">
                  <span>
                    Connecté : <strong className="text-[#1C1A17]">{currentUser.email}</strong> (accès non autorisé).
                  </span>
                  <button
                    type="button"
                    onClick={handleSignOutAll}
                    disabled={authBusy}
                    className="font-semibold underline cursor-pointer"
                    style={{ color: palette.primary }}
                  >
                    Déconnexion
                  </button>
                </div>
              )}

              {authError && (
                <div className="rounded-md bg-[#FDF6F6] border border-[#E5C6C6] px-3.5 py-3 text-xs text-[#7D2E2E] leading-relaxed space-y-2.5">
                  <p>{authError}</p>
                  {authErrorCode === 'auth/unauthorized-domain' && currentHostname && (
                    <div className="pt-2 border-t border-[#E5C6C6]/70 space-y-2 text-[#4A2525]">
                      <div className="font-semibold">
                        Débloquer ce site Vercel en 20 secondes :
                      </div>
                      <ol className="list-decimal pl-4 space-y-1">
                        <li>
                          Copiez votre domaine exact :{' '}
                          <code className="px-1.5 py-0.5 rounded bg-white border border-[#E5C6C6] font-mono text-[11px] select-all">
                            {currentHostname}
                          </code>
                        </li>
                        <li>
                          Ouvrez Firebase → <strong>Domaines autorisés</strong> →{' '}
                          <strong>Ajouter un domaine</strong>, collez-le, puis réessayez.
                        </li>
                      </ol>
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={handleCopyHostname}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-white border border-[#D8B4B4] font-semibold text-[#112545] hover:bg-[#FAF9F6] cursor-pointer"
                        >
                          {copiedHost ? (
                            <Check className="w-3.5 h-3.5 text-[#1F5C42]" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span>{copiedHost ? 'Domaine copié' : 'Copier le domaine'}</span>
                        </button>
                        <a
                          href={FIREBASE_AUTH_SETTINGS_URL}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded text-white font-semibold hover:opacity-90"
                          style={{ backgroundColor: palette.primary }}
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>Autoriser sur Firebase</span>
                        </a>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="flex flex-col gap-2.5">
                {embedded && (
                  <a
                    href={directInboxUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white rounded-md transition-opacity hover:opacity-90"
                    style={{ backgroundColor: palette.primary }}
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Ouvrir dans un nouvel onglet (recommandé pour Google)</span>
                  </a>
                )}

                <button
                  type="button"
                  onClick={handlePopupSignIn}
                  disabled={authBusy}
                  className={`w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-md transition-colors disabled:opacity-60 cursor-pointer ${
                    embedded
                      ? 'border border-black/15 bg-white hover:bg-[#FAF9F6]'
                      : 'text-white hover:opacity-90'
                  }`}
                  style={
                    embedded
                      ? { color: palette.primary }
                      : { backgroundColor: palette.primary }
                  }
                >
                  <Inbox className="w-3.5 h-3.5" />
                  <span>{authBusy ? 'Connexion…' : 'Se connecter avec Google'}</span>
                </button>

                {!embedded && (
                  <button
                    type="button"
                    onClick={handleRedirectSignIn}
                    disabled={authBusy}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md border border-black/15 bg-white hover:bg-[#FAF9F6] transition-colors disabled:opacity-60 cursor-pointer"
                    style={{ color: palette.primary }}
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Connexion par redirection Google</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            {/* Optional notice when unlocked only via server passcode */}
            {!googleAdminSignedIn && (
              <div className="rounded-lg border border-[#E4D9C2] bg-[#FCF9F1] px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-[#5C5850]">
                <span>
                  Boîte de réception déverrouillée par code secret. Pour consulter également les anciens messages cloud Google, connectez-vous dans un nouvel onglet.
                </span>
                <a
                  href={directInboxUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-semibold underline shrink-0"
                  style={{ color: palette.primary }}
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Synchroniser Google
                </a>
              </div>
            )}

            {/* Toolbar: counts, filters, search */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#EAE5DC] text-xs">
                  <button
                    type="button"
                    onClick={() => setStatusFilter('all')}
                    className={`px-3 py-1.5 font-semibold rounded-md transition-colors cursor-pointer ${
                      statusFilter === 'all' ? 'bg-white text-[#112545]' : 'text-[#5C5850]'
                    }`}
                  >
                    Tous ({messages.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setStatusFilter('new')}
                    className={`px-3 py-1.5 font-semibold rounded-md transition-colors cursor-pointer ${
                      statusFilter === 'new' ? 'bg-white text-[#112545]' : 'text-[#5C5850]'
                    }`}
                  >
                    Non lus ({unreadCount})
                  </button>
                </div>

                <select
                  aria-label="Filtrer par sujet"
                  value={themeFilter}
                  onChange={(e) => setThemeFilter(e.target.value)}
                  className="px-3 py-2 text-xs font-medium rounded-lg border border-black/15 bg-white text-[#1C1A17] focus:outline-none focus:border-[#112545]"
                >
                  <option value="all">Tous les sujets</option>
                  {MESSAGE_THEMES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>

              <div className="relative w-full md:w-64">
                <Search className="w-3.5 h-3.5 text-[#7A746A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Rechercher un message…"
                  className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-black/15 bg-white focus:outline-none focus:border-[#112545]"
                />
              </div>
            </div>

            {/* Messages List */}
            <div className="bg-white border border-black/10 rounded-lg overflow-hidden">
              {loading ? (
                <div className="p-8 text-sm text-[#6B665D]">Chargement des messages…</div>
              ) : inboxError ? (
                <div className="p-8 text-sm text-[#7D2E2E]">{inboxError}</div>
              ) : filteredMessages.length === 0 ? (
                <div className="p-10 text-center space-y-1.5">
                  <div className="text-sm font-semibold" style={{ color: palette.primary }}>
                    Aucun message à afficher
                  </div>
                  <p className="text-xs text-[#6B665D]">
                    {messages.length === 0
                      ? 'Dès qu’un camarade vous écrit depuis le programme, son message apparaîtra ici en toute confidentialité.'
                      : 'Essayez de modifier vos filtres ou votre recherche.'}
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-black/10">
                  {filteredMessages.map((item) => {
                    const isNew = item.status === 'new';
                    return (
                      <li
                        key={`${item.source ?? 'fs'}-${item.id}`}
                        className={`px-5 py-5 md:px-6 space-y-2.5 ${
                          isNew ? 'bg-[#FAF8F2]' : 'bg-white'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span
                              className="font-semibold text-sm"
                              style={{ color: palette.primary }}
                            >
                              {item.author || 'Camarade anonyme'}
                            </span>
                            <span className="text-[#8A8479]">·</span>
                            <span className="font-medium" style={{ color: palette.accent }}>
                              {item.theme}
                            </span>
                            {isNew && (
                              <span className="font-semibold text-[#112545]">· Nouveau</span>
                            )}
                          </div>

                          <div className="flex items-center gap-3 text-[#6B665D]">
                            <span className="tabular-nums">
                              {formatMessageDate(item)}
                            </span>
                            <button
                              type="button"
                              onClick={() => void handleToggleRead(item)}
                              className="inline-flex items-center gap-1 hover:text-[#112545] cursor-pointer"
                            >
                              <MailOpen className="w-3.5 h-3.5" />
                              <span>{isNew ? 'Marquer lu' : 'Marquer non lu'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDelete(item)}
                              className="hover:text-[#7D2E2E] cursor-pointer"
                              aria-label="Supprimer ce message"
                              title="Supprimer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        <p className="text-sm md:text-base text-[#2C2924] leading-relaxed whitespace-pre-line">
                          {item.message}
                        </p>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
