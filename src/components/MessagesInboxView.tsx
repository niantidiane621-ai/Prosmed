import React, { useEffect, useMemo, useState } from 'react';
import {
  ExternalLink,
  Inbox,
  LogOut,
  MailOpen,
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
  consumeGoogleRedirectOutcome,
  db,
  deleteCampaignMessage,
  getDirectMessagesTabUrl,
  handleFirestoreError,
  isCandidateAdmin,
  isEmbeddedInIframe,
  MESSAGE_THEMES,
  OperationType,
  signInCandidateWithGoogle,
  signInCandidateWithRedirect,
  updateCampaignMessageStatus,
  type CampaignMessageDoc,
  type MessageTheme,
} from '../firebase';

interface MessagesInboxViewProps {
  state: CampaignState;
  onNotify: (msg: string) => void;
}

function formatMessageDate(ts: Timestamp | null): string {
  if (!ts) return 'À l’instant';
  try {
    return ts.toDate().toLocaleString('fr-FR', {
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

  // Google Auth state
  const [authReady, setAuthReady] = useState(false);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Firestore messages state
  const [messages, setMessages] = useState<CampaignMessageDoc[]>([]);
  const [loading, setLoading] = useState(false);
  const [inboxError, setInboxError] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<'all' | 'new'>('all');
  const [themeFilter, setThemeFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const googleAdminSignedIn = isCandidateAdmin(currentUser);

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
        onNotify(outcome.message);
      } else if (outcome.status === 'error' || outcome.status === 'cancelled') {
        setAuthError(outcome.message);
      }
    });
    return unsubscribe;
  }, [onNotify]);

  // Load Firestore messages live when verified Google admin is signed in
  useEffect(() => {
    if (!authReady || !googleAdminSignedIn) {
      setMessages([]);
      setLoading(false);
      return;
    }

    setLoading(true);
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
          return {
            id: docSnap.id,
            theme: (data.theme as MessageTheme) || MESSAGE_THEMES[0],
            author: typeof data.author === 'string' ? data.author : '',
            message: typeof data.message === 'string' ? data.message : '',
            status: data.status === 'read' ? 'read' : 'new',
            createdAt: (data.createdAt as Timestamp | null) ?? null,
          };
        });
        setMessages(next);
        setLoading(false);
      },
      (error) => {
        setLoading(false);
        setInboxError('Impossible de charger les messages. Vérifiez votre connexion.');
        try {
          handleFirestoreError(error, OperationType.LIST, CAMPAIGN_MESSAGES_COLLECTION);
        } catch {
          // Structured error logged
        }
      }
    );

    return unsubscribe;
  }, [authReady, googleAdminSignedIn]);

  const handlePopupSignIn = async () => {
    setAuthBusy(true);
    setAuthError(null);
    const outcome = await signInCandidateWithGoogle();
    setAuthBusy(false);

    if (outcome.status === 'signed_in' || outcome.status === 'redirecting') {
      onNotify(outcome.message);
    } else {
      setAuthError(outcome.message);
      onNotify(outcome.message);
    }
  };

  const handleRedirectSignIn = async () => {
    setAuthBusy(true);
    setAuthError(null);
    const outcome = await signInCandidateWithRedirect();
    if (outcome.status !== 'redirecting') {
      setAuthBusy(false);
      setAuthError(outcome.message);
      onNotify(outcome.message);
    }
  };

  const handleSignOut = async () => {
    setAuthBusy(true);
    setAuthError(null);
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
      await updateCampaignMessageStatus(item.id, nextStatus);
    } catch {
      onNotify('Impossible de mettre à jour le statut.');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteCampaignMessage(id);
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

          {googleAdminSignedIn && currentUser && (
            <div className="flex items-center gap-2.5 text-xs">
              <span className="text-[#5C5850]">{currentUser.email}</span>
              <button
                type="button"
                onClick={handleSignOut}
                disabled={authBusy}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold text-[#5C5850] hover:text-[#112545] rounded-md border border-black/15 bg-white cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Déconnexion
              </button>
            </div>
          )}
        </header>

        {/* Google Sign-In Gate */}
        {!authReady ? (
          <div className="bg-white border border-black/10 rounded-lg p-8 text-sm text-[#6B665D]">
            Vérification de votre session…
          </div>
        ) : !googleAdminSignedIn ? (
          <div className="max-w-xl mx-auto bg-white border border-black/10 rounded-lg p-6 md:p-7 space-y-5">
            <div className="flex items-start gap-3">
              <div
                className="w-9 h-9 rounded-full flex items-center justify-center text-white shrink-0"
                style={{ backgroundColor: palette.primary }}
              >
                <Inbox className="w-4 h-4" />
              </div>
              <div className="space-y-1">
                <div className="text-[11px] font-semibold uppercase tracking-[0.12em]" style={{ color: palette.accent }}>
                  Compte Google vérifié
                </div>
                <h2 className="text-base font-semibold" style={{ color: palette.primary }}>
                  Connexion avec {CANDIDATE_ADMIN_EMAIL}
                </h2>
                <p className="text-xs text-[#5C5850] leading-relaxed">
                  {embedded
                    ? 'Dans un aperçu intégré, Google bloque souvent les fenêtres de connexion. Ouvrez cette page dans un nouvel onglet pour vous connecter sans blocage.'
                    : 'Connectez-vous avec votre compte Google pour consulter tous les messages reçus depuis le programme.'}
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
                  onClick={handleSignOut}
                  disabled={authBusy}
                  className="font-semibold underline cursor-pointer"
                  style={{ color: palette.primary }}
                >
                  Déconnexion
                </button>
              </div>
            )}

            {authError && (
              <div className="rounded-md bg-[#FDF6F6] border border-[#E5C6C6] px-3.5 py-2.5 text-xs text-[#7D2E2E] leading-relaxed">
                {authError}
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
        ) : (
          <div className="space-y-5">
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
                        key={item.id}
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
                              {formatMessageDate(item.createdAt)}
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
                              onClick={() => void handleDelete(item.id)}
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
