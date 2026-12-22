import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  Copy,
  ExternalLink,
  Inbox,
  KeyRound,
  Lock,
  LogOut,
  MailOpen,
  RefreshCw,
  Send,
  Share2,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  onAuthStateChanged,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
  type Timestamp,
} from 'firebase/firestore';
import type { CampaignState } from '../types/campaign';
import {
  DEFAULT_AUTHORITIES_PHOTO_URL,
  EXTERNAL_RELATIONS_VITRINE_QUOTE,
  GRATITUDE_LINES,
  GRATITUDE_TITLE,
  PARTNERS_INTRO,
  resolveActiveFont,
  resolveActivePalette,
} from '../data/presets';
import { ProsmedEmblem } from './ProsmedEmblem';
import { ProgrammeIntroSplash } from './ProgrammeIntroSplash';
import { VoiceNotePlayer } from './VoiceNotePlayer';
import { startBackgroundMusic } from '../utils/backgroundMusic';
import type { SceneVoiceMap } from '../utils/sceneScripts';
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
  submitCampaignMessage,
  updateCampaignMessageStatus,
  updateServerMessageStatus,
  type CampaignMessageDoc,
  type MessageTheme,
  type ServerAuthStatus,
} from '../firebase';

interface ProgrammeViewProps {
  state: CampaignState;
  isPublicLanding?: boolean;
  onBackToEditor: () => void;
  voiceNoteUrl?: string | null;
  voiceNoteFileName?: string | null;
  sceneVoices: SceneVoiceMap;
  onSaveSceneVoice: (sceneId: string, blob: Blob, fileName: string, fallbackDurationSec?: number) => void;
  onRemoveSceneVoice: (sceneId: string) => void;
  onNotify: (msg: string) => void;
}

type ChapterId = 'vision' | 'engagements' | 'plan' | 'ecrire';
type PartnerCategory = 'all' | 'sante' | 'alumni' | 'finance' | 'entreprises';

const CHAPTERS: { id: ChapterId; num: string; label: string }[] = [
  { id: 'vision', num: '01', label: 'Vision' },
  { id: 'engagements', num: '02', label: 'Engagements' },
  { id: 'plan', num: '03', label: 'Plan & Partenaires' },
  { id: 'ecrire', num: '04', label: 'Écrire au candidat' },
];

function classifyPartner(target: string): {
  category: Exclude<PartnerCategory, 'all'>;
  label: string;
} {
  const lower = target.toLowerCase();
  if (
    lower.includes('chef de service') ||
    lower.includes('chefs de service') ||
    lower.includes('professeur') ||
    lower.includes('alumni') ||
    lower.includes('aîné') ||
    lower.includes('aine')
  ) {
    return { category: 'alumni', label: 'Alumni' };
  }
  if (
    lower.includes('banque') ||
    lower.includes('wave') ||
    lower.includes('orange money') ||
    lower.includes('yas') ||
    lower.includes('microfinance') ||
    lower.includes('mutuelle') ||
    lower.includes('assurance')
  ) {
    return { category: 'finance', label: 'Finance' };
  }
  if (
    lower.includes('santé') ||
    lower.includes('pharma') ||
    lower.includes('labo') ||
    lower.includes('clinique') ||
    lower.includes('hôpital') ||
    lower.includes('oms') ||
    lower.includes('minist') ||
    lower.includes('médic') ||
    lower.includes('ong') ||
    lower.includes('fondation')
  ) {
    return { category: 'sante', label: 'Santé' };
  }
  return { category: 'entreprises', label: 'Entreprises' };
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
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export const ProgrammeView: React.FC<ProgrammeViewProps> = ({
  state,
  isPublicLanding = false,
  onBackToEditor,
  voiceNoteUrl,
  voiceNoteFileName,
  onNotify,
}) => {
  const palette = resolveActivePalette(state);
  const font = resolveActiveFont(state);

  const [readProgress, setReadProgress] = useState(0);
  const [activeChapter, setActiveChapter] = useState<ChapterId>('vision');

  // Interactive sections state (lightweight, zero repetition)
  const [showHommage, setShowHommage] = useState(false);
  const [openPillarId, setOpenPillarId] = useState<string>(
    () => state.pillars[0]?.id ?? 'p1'
  );
  const [activeStepIdx, setActiveStepIdx] = useState(0);
  const [partnerCategory, setPartnerCategory] = useState<PartnerCategory>('all');

  // Confidential visitor message form
  const [theme, setTheme] = useState<MessageTheme>(MESSAGE_THEMES[0]);
  const [author, setAuthor] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [sentConfirmation, setSentConfirmation] = useState(false);

  // Opening animated intro splash (logo grows -> LA 106 reveal -> opens website)
  const [showIntroSplash, setShowIntroSplash] = useState(true);

  // Site-wide background soundtrack enabled by default (continuous from intro into the site)
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [needsAudioGesture, setNeedsAudioGesture] = useState(false);
  const siteAudioCtxRef = useRef<AudioContext | null>(null);
  const siteGainRef = useRef<GainNode | null>(null);
  const stopSiteMusicRef = useRef<(() => void) | null>(null);
  const soundEnabledRef = useRef(true);
  const musicActiveRef = useRef(false);
  const unlockedAtRef = useRef(0);
  const showIntroRef = useRef(true);
  const unmountedRef = useRef(false);

  const stopSiteSound = useCallback(() => {
    if (stopSiteMusicRef.current) {
      stopSiteMusicRef.current();
      stopSiteMusicRef.current = null;
    }
    musicActiveRef.current = false;
  }, []);

  const startSiteSound = useCallback(async () => {
    if (unmountedRef.current || !soundEnabledRef.current || musicActiveRef.current) return;
    if (typeof window === 'undefined') return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      if (!siteAudioCtxRef.current || siteAudioCtxRef.current.state === 'closed') {
        siteAudioCtxRef.current = new AudioCtx();
        siteGainRef.current = null;
      }
      const ctx = siteAudioCtxRef.current;
      if (ctx.state === 'suspended') {
        setNeedsAudioGesture(true);
        await ctx.resume();
      }
      if (unmountedRef.current || !soundEnabledRef.current || musicActiveRef.current) return;
      if (ctx.state !== 'running') {
        setNeedsAudioGesture(true);
        return;
      }

      if (!siteGainRef.current) {
        const gainNode = ctx.createGain();
        gainNode.gain.value = showIntroRef.current ? 1.0 : 0.46;
        gainNode.connect(ctx.destination);
        siteGainRef.current = gainNode;
      } else {
        siteGainRef.current.gain.setValueAtTime(
          showIntroRef.current ? 1.0 : 0.46,
          ctx.currentTime
        );
      }

      musicActiveRef.current = true;
      unlockedAtRef.current = Date.now();
      stopSiteMusicRef.current = startBackgroundMusic({
        ctx,
        destination: siteGainRef.current,
        trackId: 'signature',
        durationSec: 1800,
        volumePercent: 62,
        duckForVoice: false,
      });
      setNeedsAudioGesture(false);
    } catch {
      if (!unmountedRef.current) {
        setNeedsAudioGesture(true);
      }
    }
  }, []);

  const handleToggleSiteSound = useCallback(() => {
    if (soundEnabledRef.current) {
      if (!musicActiveRef.current || Date.now() - unlockedAtRef.current < 350) {
        void startSiteSound();
        return;
      }
      soundEnabledRef.current = false;
      setSoundEnabled(false);
      setNeedsAudioGesture(false);
      stopSiteSound();
    } else {
      soundEnabledRef.current = true;
      setSoundEnabled(true);
      void startSiteSound();
    }
  }, [startSiteSound, stopSiteSound]);

  // Launch default-on soundtrack immediately & auto-unlock on the visitor's very first interaction
  useEffect(() => {
    unmountedRef.current = false;
    void startSiteSound();

    const unlockIfNeeded = () => {
      if (!unmountedRef.current && soundEnabledRef.current && !musicActiveRef.current) {
        void startSiteSound();
      }
    };

    window.addEventListener('pointerdown', unlockIfNeeded, { passive: true });
    window.addEventListener('touchstart', unlockIfNeeded, { passive: true });
    window.addEventListener('click', unlockIfNeeded, { passive: true });
    window.addEventListener('keydown', unlockIfNeeded, { passive: true });

    return () => {
      unmountedRef.current = true;
      window.removeEventListener('pointerdown', unlockIfNeeded);
      window.removeEventListener('touchstart', unlockIfNeeded);
      window.removeEventListener('click', unlockIfNeeded);
      window.removeEventListener('keydown', unlockIfNeeded);
      stopSiteSound();
      const ctx = siteAudioCtxRef.current;
      if (ctx && ctx.state !== 'closed') {
        window.setTimeout(() => {
          ctx.close().catch(() => {});
        }, 320);
      }
    };
  }, [startSiteSound, stopSiteSound]);

  // Gently lower music to a calm reading ambiance once the opening splash opens into the site
  useEffect(() => {
    showIntroRef.current = showIntroSplash;
    const ctx = siteAudioCtxRef.current;
    const gainNode = siteGainRef.current;
    if (!ctx || !gainNode || ctx.state !== 'running') return;
    try {
      const now = ctx.currentTime;
      gainNode.gain.cancelScheduledValues(now);
      gainNode.gain.setValueAtTime(gainNode.gain.value, now);
      gainNode.gain.linearRampToValueAtTime(showIntroSplash ? 1.0 : 0.46, now + 1.4);
    } catch {
      // ignore gain automation errors
    }
  }, [showIntroSplash]);

  // Server-side passcode auth (primary, zero-popup) & optional Firebase Auth sync
  const [authReady, setAuthReady] = useState(false);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authErrorCode, setAuthErrorCode] = useState<string | null>(null);
  const [copiedHost, setCopiedHost] = useState(false);
  const [showRedirectHint, setShowRedirectHint] = useState(false);
  const [showCodeLoginPanel, setShowCodeLoginPanel] = useState(false);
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

  const [firestoreMessages, setFirestoreMessages] = useState<CampaignMessageDoc[]>([]);
  const [serverMessages, setServerMessages] = useState<CampaignMessageDoc[]>([]);
  const [inboxFilter, setInboxFilter] = useState<'all' | 'new'>('all');
  const [inboxLoading, setInboxLoading] = useState(false);
  const [serverInboxLoading, setServerInboxLoading] = useState(false);
  const [inboxError, setInboxError] = useState<string | null>(null);
  const privateInboxRef = useRef<HTMLDivElement | null>(null);
  const codePanelRef = useRef<HTMLDivElement | null>(null);

  const adminSignedIn = isCandidateAdmin(currentUser);
  const hasAdminAccess = adminSignedIn || Boolean(serverToken);
  const currentHostname = useMemo(() => getCurrentHostname(), []);

  const shareWebUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/programme`
      : '/programme';

  const classifiedPartners = useMemo(
    () =>
      state.partnerTargets.map((name) => ({
        name,
        ...classifyPartner(name),
      })),
    [state.partnerTargets]
  );

  const visiblePartners = useMemo(
    () =>
      partnerCategory === 'all'
        ? classifiedPartners
        : classifiedPartners.filter((p) => p.category === partnerCategory),
    [classifiedPartners, partnerCategory]
  );

  // Track Firebase Auth session automatically & resolve any redirect sign-in outcome
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
      setAuthReady(true);
      if (isCandidateAdmin(user)) {
        setAuthError(null);
        setAuthErrorCode(null);
      }
    });
    void consumeGoogleRedirectOutcome({ hasServerPasscode: false }).then((outcome) => {
      if (!outcome) return;
      if (outcome.status === 'signed_in') {
        setAuthError(null);
        setAuthErrorCode(null);
        onNotify(outcome.message);
      } else if (outcome.status === 'error' || outcome.status === 'cancelled') {
        setAuthError(outcome.message);
        setAuthErrorCode(outcome.code ?? null);
        setShowRedirectHint(true);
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

  // Load server-stored messages whenever unlocked with candidate passcode
  const refreshServerMessages = useCallback(async (token: string) => {
    setServerInboxLoading(true);
    setInboxError(null);
    try {
      const list = await fetchServerMessages(token);
      setServerMessages(list);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Chargement impossible.';
      if (msg.includes('expirée')) {
        setServerToken(null);
        setServerMessages([]);
        setShowCodeLoginPanel(true);
        setPasscodeError('Session expirée. Saisissez votre code secret pour continuer.');
      } else {
        setInboxError(msg);
      }
    } finally {
      setServerInboxLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!serverToken) {
      setServerMessages([]);
      setServerInboxLoading(false);
      return;
    }
    void refreshServerMessages(serverToken);
  }, [serverToken, refreshServerMessages]);

  // Attach live Firestore inbox ONLY when verified Google candidate admin is signed in
  useEffect(() => {
    if (!authReady || !adminSignedIn) {
      setFirestoreMessages([]);
      setInboxLoading(false);
      return;
    }

    setInboxLoading(true);
    setInboxError(null);

    const inboxQuery = query(
      collection(db, CAMPAIGN_MESSAGES_COLLECTION),
      orderBy('createdAt', 'desc'),
      limit(100)
    );

    const unsubscribe = onSnapshot(
      inboxQuery,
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
        setInboxLoading(false);
      },
      (error) => {
        setInboxLoading(false);
        setInboxError('Accès refusé à la boîte de réception.');
        try {
          handleFirestoreError(error, OperationType.LIST, CAMPAIGN_MESSAGES_COLLECTION);
        } catch {
          // Structured error logged for diagnostics
        }
      }
    );

    return unsubscribe;
  }, [authReady, adminSignedIn]);

  // Merge server messages + Firestore messages without duplicates
  const messages = useMemo(() => {
    const combined: CampaignMessageDoc[] = [...serverMessages];
    for (const fsMsg of firestoreMessages) {
      const fsMs = getMessageTimestampMs(fsMsg);
      const duplicateInSrv = serverMessages.some((srv) => {
        if (srv.message !== fsMsg.message || srv.author !== fsMsg.author || srv.theme !== fsMsg.theme) {
          return false;
        }
        const srvMs = getMessageTimestampMs(srv);
        return fsMs === 0 || srvMs === 0 || Math.abs(fsMs - srvMs) < 120_000;
      });
      if (!duplicateInSrv) {
        combined.push(fsMsg);
      }
    }
    return combined.sort((a, b) => getMessageTimestampMs(b) - getMessageTimestampMs(a));
  }, [serverMessages, firestoreMessages]);

  // Smooth reading progress hairline & active chapter tracking
  useEffect(() => {
    const onScroll = () => {
      const docEl = document.documentElement;
      const maxScroll = Math.max(1, docEl.scrollHeight - window.innerHeight);
      setReadProgress(Math.max(0, Math.min(100, (window.scrollY / maxScroll) * 100)));

      const offset = 180;
      let current: ChapterId = 'vision';
      for (const ch of CHAPTERS) {
        const el = document.getElementById(`programme-${ch.id}`);
        if (el && el.getBoundingClientRect().top <= offset) {
          current = ch.id;
        }
      }
      setActiveChapter(current);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const scrollToChapter = (id: ChapterId) => {
    setActiveChapter(id);
    const el = document.getElementById(`programme-${id}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleShare = async () => {
    try {
      if (navigator.share) {
        await navigator.share({
          title: `Programme PROSMED 2027 · ${state.candidateName}`,
          text: `${state.candidateName} · ${state.roleTitle}`,
          url: shareWebUrl,
        });
      } else {
        await navigator.clipboard.writeText(shareWebUrl);
        onNotify('Lien du programme copié.');
      }
    } catch {
      // Cancelled by user
    }
  };

  const handleSubmitMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = message.trim();
    if (cleaned.length < 2) {
      onNotify('Veuillez rédiger votre message avant l’envoi.');
      return;
    }

    setSubmitting(true);
    try {
      await submitCampaignMessage({
        theme,
        author,
        message: cleaned,
      });
      setMessage('');
      setSentConfirmation(true);
      onNotify('Votre message confidentiel a bien été envoyé.');
      if (serverToken) {
        void refreshServerMessages(serverToken);
      }
    } catch {
      onNotify('Envoi impossible pour le moment. Veuillez réessayer.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenCodeLogin = () => {
    setShowCodeLoginPanel((prev) => {
      const next = !prev;
      if (next) {
        window.setTimeout(() => {
          codePanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 80);
      }
      return next;
    });
    setPasscodeError(null);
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
      setShowCodeLoginPanel(false);
      onNotify('Messages déverrouillés.');
      window.setTimeout(() => {
        privateInboxRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 180);
    } else {
      setPasscodeError(result.error);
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
      setShowCodeLoginPanel(false);
      onNotify('Code secret enregistré et messages déverrouillés.');
      window.setTimeout(() => {
        privateInboxRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 180);
    } else {
      setPasscodeError(result.error);
    }
  };

  const handleAdminSignIn = async () => {
    setAuthBusy(true);
    setAuthError(null);
    setAuthErrorCode(null);
    const outcome = await signInCandidateWithGoogle({
      hasServerPasscode: serverAuthStatus.available,
    });
    setAuthBusy(false);
    if (outcome.status === 'signed_in') {
      setShowRedirectHint(false);
      setShowCodeLoginPanel(false);
      onNotify(outcome.message);
      if (outcome.user && isCandidateAdmin(outcome.user)) {
        window.setTimeout(() => {
          privateInboxRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 180);
      }
    } else if (outcome.status === 'redirecting') {
      onNotify(outcome.message);
    } else {
      setAuthError(outcome.message);
      setAuthErrorCode(outcome.code ?? null);
      setShowRedirectHint(true);
      onNotify(outcome.message);
    }
  };

  const handleAdminRedirectSignIn = async () => {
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

  const handleAdminSignOut = async () => {
    setAuthBusy(true);
    setAuthError(null);
    setAuthErrorCode(null);
    setServerToken(null);
    setServerMessages([]);
    setShowCodeLoginPanel(false);
    try {
      if (currentUser) {
        await signOut(auth);
      }
      setShowRedirectHint(false);
      onNotify('Déconnecté.');
    } catch {
      onNotify('Session fermée.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleToggleMessageRead = async (item: CampaignMessageDoc) => {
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

  const handleDeleteMessage = async (item: CampaignMessageDoc) => {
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

  const displayedMessages = useMemo(
    () => (inboxFilter === 'new' ? messages.filter((m) => m.status === 'new') : messages),
    [messages, inboxFilter]
  );

  const activeRoadmapStep =
    state.roadmap[Math.min(activeStepIdx, Math.max(0, state.roadmap.length - 1))];

  return (
    <div
      className="min-h-[calc(100vh-65px)]"
      style={{
        backgroundColor: palette.surface,
        color: palette.ink,
        fontFamily: font.bodyFamily,
      }}
    >
      {showIntroSplash && (
        <ProgrammeIntroSplash
          logoUrl={state.logoUrl}
          primaryColor={palette.primary}
          accentColor={palette.accent}
          darkCanvas={palette.darkCanvas}
          displayFamily={font.displayFamily}
          associationName={state.associationName}
          soundEnabled={soundEnabled}
          needsAudioGesture={needsAudioGesture}
          onToggleSound={handleToggleSiteSound}
          onUnlockAudio={() => void startSiteSound()}
          onComplete={() => setShowIntroSplash(false)}
        />
      )}

      {/* Subtle reading progress hairline */}
      <div
        className="fixed top-16 left-0 right-0 h-[2px] z-30 pointer-events-none no-print"
        style={{ backgroundColor: 'rgba(17, 37, 69, 0.07)' }}
      >
        <div
          className="h-full transition-[width] duration-150 ease-out"
          style={{ width: `${readProgress}%`, backgroundColor: palette.accent }}
        />
      </div>

      {/* Single Clean Institutional Masthead (Zero Photos, Zero Redundant Cards) */}
      <header className="border-b border-black/10 bg-white">
        <div className="max-w-4xl mx-auto px-6 py-8 md:py-11 space-y-6">
          <div className="flex items-center justify-between gap-4 no-print">
            {!isPublicLanding ? (
              <button
                type="button"
                onClick={onBackToEditor}
                className="inline-flex items-center gap-2 text-xs font-semibold hover:opacity-75 transition-opacity cursor-pointer"
                style={{ color: palette.primary }}
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Retour à l’affiche
              </button>
            ) : (
              <span className="text-xs text-[#6B665D]">
                {state.associationName} · {state.electionDate}
              </span>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleToggleSiteSound}
                aria-label={soundEnabled ? 'Couper la musique' : 'Activer la musique'}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md border border-black/15 hover:bg-[#FAF9F6] transition-colors cursor-pointer"
                style={{ color: palette.primary }}
              >
                {soundEnabled ? (
                  <>
                    <Volume2 className="w-3.5 h-3.5" style={{ color: palette.accent }} />
                    <span>{needsAudioGesture ? 'Lancer le son' : 'Son activé'}</span>
                  </>
                ) : (
                  <>
                    <VolumeX className="w-3.5 h-3.5 text-[#6B665D]" />
                    <span>Son coupé</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleShare}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md border border-black/15 hover:bg-[#FAF9F6] transition-colors cursor-pointer"
                style={{ color: palette.primary }}
              >
                <Share2 className="w-3.5 h-3.5" />
                Partager
              </button>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
            <div className="space-y-2.5 max-w-2xl">
              {!isPublicLanding && (
                <div className="text-xs font-medium text-[#6B665D]">
                  {state.associationName} · {state.electionDate}
                </div>
              )}

              <h1
                className="text-3xl md:text-5xl font-semibold tracking-tight leading-[1.12]"
                style={{
                  fontFamily: font.displayFamily,
                  color: palette.primary,
                  textWrap: 'balance',
                }}
              >
                {state.candidateName}
              </h1>

              <p className="text-sm md:text-base font-medium" style={{ color: palette.accent }}>
                {state.roleTitle} — {state.candidateSubtitle}
              </p>

              <p
                className="text-lg md:text-xl italic leading-snug pt-1 text-[#2C2924]"
                style={{ fontFamily: font.displayFamily }}
              >
                « {state.slogan} »
              </p>
            </div>

            <div className="shrink-0">
              <ProsmedEmblem
                logoUrl={state.logoUrl}
                primaryColor={palette.primary}
                accentColor={palette.accent}
                size={76}
              />
            </div>
          </div>
        </div>
      </header>

      {/* Clean Single-Line Sticky Chapter Navigation */}
      <nav
        aria-label="Navigation du programme"
        className="no-print sticky top-16 z-20 border-b border-black/10 backdrop-blur-sm"
        style={{ backgroundColor: `${palette.surface}F2` }}
      >
        <div className="max-w-4xl mx-auto px-4 md:px-6 overflow-x-auto">
          <div className="flex items-center gap-1 py-2.5 min-w-max">
            {CHAPTERS.map((ch) => {
              const active = activeChapter === ch.id;
              const label =
                ch.id === 'ecrire' && adminSignedIn
                  ? unreadCount > 0
                    ? `Messages (${unreadCount})`
                    : `Messages (${messages.length})`
                  : ch.label;
              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => scrollToChapter(ch.id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'text-white'
                      : 'text-[#5C5850] hover:text-[#112545] hover:bg-black/5'
                  }`}
                  style={active ? { backgroundColor: palette.primary } : undefined}
                >
                  <span className="tabular-nums opacity-75 mr-1">{ch.num}.</span>
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      </nav>

      {/* Streamlined Editorial Main Content */}
      <main className="max-w-4xl mx-auto px-6 py-10 md:py-14 space-y-14">
        {/* 01. VISION */}
        <section id="programme-vision" className="scroll-mt-32 space-y-6 pb-12 border-b border-black/10">
          <div className="space-y-1">
            <div className="text-xs font-semibold" style={{ color: palette.accent }}>
              01. Vision
            </div>
            <h2
              className="text-2xl md:text-3xl font-semibold"
              style={{ fontFamily: font.displayFamily, color: palette.primary }}
            >
              Au service de la Promotion 106
            </h2>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-7 space-y-6">
              <p className="text-base leading-[1.82] max-w-prose text-[#2C2924] whitespace-pre-line">
                {state.visionStatement}
              </p>

              <blockquote className="py-4 border-y border-black/10 max-w-prose">
                <p
                  className="text-lg md:text-xl italic leading-snug"
                  style={{ fontFamily: font.displayFamily, color: palette.primary }}
                >
                  « {EXTERNAL_RELATIONS_VITRINE_QUOTE} »
                </p>
              </blockquote>

              {voiceNoteUrl && (
                <div className="max-w-md pt-1">
                  <VoiceNotePlayer
                    audioUrl={voiceNoteUrl}
                    title={state.voiceNoteTitle}
                    subtitle={state.voiceNoteSubtitle}
                    fileName={voiceNoteFileName ?? undefined}
                    primaryColor={palette.primary}
                    accentColor={palette.accent}
                  />
                </div>
              )}
            </div>

            <figure className="lg:col-span-5 bg-white border border-black/10 rounded-lg overflow-hidden">
              <div className="aspect-[4/3] w-full overflow-hidden bg-[#112545]">
                <img
                  src={state.secondaryPhotoUrl || DEFAULT_AUTHORITIES_PHOTO_URL}
                  alt="Tidiane Niang auprès du Ministre et des autorités sanitaires"
                  className="w-full h-full object-cover"
                  style={{ objectPosition: '50% 38%' }}
                />
              </div>
              <figcaption className="px-4 py-3.5 space-y-1">
                <div
                  className="text-[11px] font-semibold tracking-[0.08em] uppercase"
                  style={{ color: palette.accent }}
                >
                  Représentation institutionnelle
                </div>
                <p className="text-xs text-[#5C5850] leading-relaxed">
                  {state.secondaryPhotoCaption ||
                    'Échanges auprès des autorités sanitaires pour porter la voix de la Promotion 106.'}
                </p>
              </figcaption>
            </figure>
          </div>

          {/* Optional collapsible Hommage 106 (keeps the page light & uncluttered) */}
          <div className="pt-1">
            <button
              type="button"
              onClick={() => setShowHommage((v) => !v)}
              aria-expanded={showHommage}
              className="inline-flex items-center gap-2 text-xs font-semibold transition-opacity hover:opacity-75 cursor-pointer"
              style={{ color: palette.primary }}
            >
              <span>{showHommage ? 'Masquer l’hommage à la 106' : 'Lire le mot à la Promotion 106'}</span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform ${showHommage ? 'rotate-180' : ''}`}
              />
            </button>

            {showHommage && (
              <div
                className="mt-4 rounded-lg px-6 py-7 space-y-3"
                style={{ backgroundColor: palette.darkCanvas, color: '#F8F5EE' }}
              >
                <h3
                  className="text-lg md:text-xl font-semibold text-white"
                  style={{ fontFamily: font.displayFamily }}
                >
                  {GRATITUDE_TITLE}
                </h3>
                <div
                  className="space-y-2 text-sm md:text-base italic leading-relaxed max-w-prose"
                  style={{ fontFamily: font.displayFamily }}
                >
                  {GRATITUDE_LINES.map((line, i) => (
                    <p
                      key={line}
                      className={i >= GRATITUDE_LINES.length - 2 ? 'font-semibold pt-1' : 'opacity-90'}
                      style={
                        i >= GRATITUDE_LINES.length - 2 ? { color: palette.accent } : undefined
                      }
                    >
                      {line}
                    </p>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>

        {/* 02. ENGAGEMENTS (Interactive Single-Expand Accordion — Zero Duplication) */}
        <section id="programme-engagements" className="scroll-mt-32 space-y-6 pb-12 border-b border-black/10">
          <div className="space-y-1">
            <div className="text-xs font-semibold" style={{ color: palette.accent }}>
              02. Engagements
            </div>
            <h2
              className="text-2xl md:text-3xl font-semibold"
              style={{ fontFamily: font.displayFamily, color: palette.primary }}
            >
              Trois priorités concrètes
            </h2>
          </div>

          <div className="divide-y divide-black/10 border-y border-black/10 bg-white rounded-lg overflow-hidden border border-black/10">
            {state.pillars.map((pillar) => {
              const isOpen = openPillarId === pillar.id;
              return (
                <div key={pillar.id}>
                  <button
                    type="button"
                    onClick={() => setOpenPillarId(isOpen ? '' : pillar.id)}
                    aria-expanded={isOpen}
                    className="w-full text-left px-5 py-4 md:px-6 md:py-5 flex items-start justify-between gap-4 hover:bg-[#FAF9F6] transition-colors cursor-pointer"
                  >
                    <div className="flex items-baseline gap-4 min-w-0">
                      <span
                        className="text-lg font-semibold tabular-nums shrink-0"
                        style={{ fontFamily: font.displayFamily, color: palette.accent }}
                      >
                        {pillar.number}
                      </span>
                      <div className="space-y-1 min-w-0">
                        <h3
                          className="text-base md:text-lg font-semibold leading-snug"
                          style={{ color: palette.primary }}
                        >
                          {pillar.title}
                        </h3>
                        <p className="text-sm text-[#5C5850] leading-relaxed">
                          {pillar.summary}
                        </p>
                      </div>
                    </div>
                    <ChevronDown
                      className={`w-4 h-4 shrink-0 mt-1 text-[#6B665D] transition-transform ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  {isOpen && (
                    <div className="px-5 pb-5 pt-1 md:px-6 md:pb-6 pl-14 md:pl-16 border-t border-black/5 bg-[#FCFBF8]">
                      <p className="text-sm md:text-base text-[#3B3832] leading-[1.78] max-w-prose">
                        {pillar.details}
                      </p>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* 03. PLAN D'ACTION & PARTENAIRES */}
        <section id="programme-plan" className="scroll-mt-32 space-y-10 pb-12 border-b border-black/10">
          {/* Interactive Roadmap Steps */}
          <div className="space-y-5">
            <div className="space-y-1">
              <div className="text-xs font-semibold" style={{ color: palette.accent }}>
                03. Plan d’action & partenaires
              </div>
              <h2
                className="text-2xl md:text-3xl font-semibold"
                style={{ fontFamily: font.displayFamily, color: palette.primary }}
              >
                Feuille de route du mandat
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {state.roadmap.map((step, idx) => {
                const active = idx === activeStepIdx;
                return (
                  <button
                    key={step.id}
                    type="button"
                    onClick={() => setActiveStepIdx(idx)}
                    className={`text-left px-4 py-3.5 rounded-lg border transition-colors cursor-pointer ${
                      active ? 'bg-white' : 'bg-white/50 border-black/10 hover:bg-white'
                    }`}
                    style={active ? { borderColor: palette.primary } : undefined}
                  >
                    <div
                      className="text-xs font-semibold tabular-nums"
                      style={{ color: palette.accent }}
                    >
                      {step.period}
                    </div>
                    <div
                      className="text-sm font-semibold mt-0.5 leading-snug"
                      style={{ color: palette.primary }}
                    >
                      {step.title}
                    </div>
                  </button>
                );
              })}
            </div>

            {activeRoadmapStep && (
              <div className="bg-white border border-black/10 rounded-lg px-5 py-5 md:px-6 md:py-6">
                <p className="text-sm md:text-base text-[#3B3832] leading-[1.78] max-w-prose">
                  {activeRoadmapStep.action}
                </p>
              </div>
            )}
          </div>

          {/* Compact Filterable Partners List */}
          <div className="space-y-4 pt-2">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
              <div className="space-y-1">
                <h3
                  className="text-lg md:text-xl font-semibold"
                  style={{ fontFamily: font.displayFamily, color: palette.primary }}
                >
                  Partenaires ciblés
                </h3>
                <p className="text-sm text-[#5C5850] max-w-xl">{PARTNERS_INTRO}</p>
              </div>

              <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#EAE5DC] self-start sm:self-auto">
                {(
                  [
                    { id: 'all', label: 'Tous' },
                    { id: 'sante', label: 'Santé' },
                    { id: 'alumni', label: 'Alumni' },
                    { id: 'finance', label: 'Finance' },
                    { id: 'entreprises', label: 'Entreprises' },
                  ] as { id: PartnerCategory; label: string }[]
                ).map((cat) => {
                  const active = partnerCategory === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setPartnerCategory(cat.id)}
                      className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        active
                          ? 'bg-white text-[#112545] shadow-xs'
                          : 'text-[#5C5850] hover:text-[#112545]'
                      }`}
                    >
                      {cat.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <ul className="divide-y divide-black/10 border-y border-black/10 bg-white rounded-lg border border-black/10">
              {visiblePartners.map((partner) => (
                <li
                  key={partner.name}
                  className="px-5 py-3.5 flex items-center justify-between gap-4 text-sm"
                >
                  <span className="font-medium text-[#1C1A17]">{partner.name}</span>
                  <span className="text-xs text-[#6B665D] shrink-0">{partner.label}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* 04. ÉCRIRE AU CANDIDAT (Strictly Private Drop-Box + Admin-Only Inbox) */}
        <section id="programme-ecrire" className="scroll-mt-32 space-y-8">
          <div className="space-y-1.5">
            <div className="text-xs font-semibold" style={{ color: palette.accent }}>
              04. Dialogue direct
            </div>
            <h2
              className="text-2xl md:text-3xl font-semibold"
              style={{ fontFamily: font.displayFamily, color: palette.primary }}
            >
              Écrire à {state.candidateName}
            </h2>
            <p className="text-sm text-[#5C5850] flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 shrink-0" style={{ color: palette.accent }} />
              <span>
                Message strictement confidentiel — les autres camarades ne peuvent pas voir vos échanges.
              </span>
            </p>
          </div>

          {/* Private Submission Card (Write-Only for Visitors) */}
          <div className="bg-white border border-black/10 rounded-lg p-5 md:p-7">
            {sentConfirmation ? (
              <div className="py-4 space-y-4">
                <div className="flex items-start gap-3">
                  <div
                    className="w-8 h-8 rounded-full flex items-center justify-center text-white shrink-0 mt-0.5"
                    style={{ backgroundColor: palette.primary }}
                  >
                    <Check className="w-4 h-4" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-base font-semibold" style={{ color: palette.primary }}>
                      Message transmis en toute confidentialité
                    </h3>
                    <p className="text-sm text-[#5C5850]">
                      Merci pour votre contribution. Seul {state.candidateName} a accès à votre message.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSentConfirmation(false)}
                  className="text-xs font-semibold underline underline-offset-4 cursor-pointer"
                  style={{ color: palette.primary }}
                >
                  Envoyer un autre message
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmitMessage} className="space-y-5">
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-[#5C5850]">
                    Sujet
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {MESSAGE_THEMES.map((item) => {
                      const active = theme === item;
                      return (
                        <button
                          key={item}
                          type="button"
                          onClick={() => setTheme(item)}
                          className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                            active
                              ? 'text-white'
                              : 'bg-[#FAF9F6] text-[#4A4640] border-black/10 hover:border-black/25'
                          }`}
                          style={
                            active
                              ? { backgroundColor: palette.primary, borderColor: palette.primary }
                              : undefined
                          }
                        >
                          {item}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="msg-author"
                    className="block text-xs font-semibold text-[#5C5850]"
                  >
                    Votre nom <span className="font-normal text-[#7A746A]">(facultatif)</span>
                  </label>
                  <input
                    id="msg-author"
                    type="text"
                    maxLength={80}
                    value={author}
                    onChange={(e) => setAuthor(e.target.value)}
                    placeholder="Ex. Aminata D. — ou laissez vide pour rester anonyme"
                    className="w-full px-3.5 py-2.5 text-sm rounded-md border border-black/15 bg-[#FAF9F6] focus:bg-white focus:outline-none focus:border-[#112545]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="msg-body"
                    className="block text-xs font-semibold text-[#5C5850]"
                  >
                    Votre message
                  </label>
                  <textarea
                    id="msg-body"
                    rows={4}
                    maxLength={1500}
                    required
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="Partagez une proposition, une attente pour la 106 ou posez votre question…"
                    className="w-full px-3.5 py-2.5 text-sm rounded-md border border-black/15 bg-[#FAF9F6] focus:bg-white focus:outline-none focus:border-[#112545] resize-y"
                  />
                </div>

                <div className="flex items-center justify-between gap-4 pt-1">
                  <span className="text-xs text-[#7A746A] tabular-nums">
                    {message.length} / 1500
                  </span>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white rounded-md transition-opacity hover:opacity-90 disabled:opacity-60 cursor-pointer"
                    style={{ backgroundColor: palette.primary }}
                  >
                    <Send className="w-3.5 h-3.5" />
                    {submitting ? 'Envoi…' : 'Envoyer confidentiellement'}
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* Private Inbox — shown immediately once unlocked via server passcode OR verified Google account */}
          {hasAdminAccess && (
            <div ref={privateInboxRef} className="no-print pt-4 border-t border-black/10 space-y-4">
              <div className="bg-white border border-black/15 rounded-lg overflow-hidden">
                {/* Admin Inbox Header */}
                <div className="px-5 py-4 border-b border-black/10 bg-[#FCFBF8] flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-2.5">
                    <Inbox className="w-4 h-4" style={{ color: palette.accent }} />
                    <div>
                      <h3 className="text-sm font-semibold" style={{ color: palette.primary }}>
                        Boîte de réception privée · {state.candidateName}
                      </h3>
                      <p className="text-xs text-[#6B665D] tabular-nums">
                        {adminSignedIn && currentUser?.email
                          ? currentUser.email
                          : `${CANDIDATE_ADMIN_EMAIL} (code serveur)`}{' '}
                        · {messages.length} message
                        {messages.length > 1 ? 's' : ''}
                        {unreadCount > 0 ? ` (${unreadCount} non lu${unreadCount > 1 ? 's' : ''})` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <div className="inline-flex items-center gap-1 p-0.5 rounded-md bg-[#EAE5DC] text-xs">
                      <button
                        type="button"
                        onClick={() => setInboxFilter('all')}
                        className={`px-2.5 py-1 font-semibold rounded transition-colors cursor-pointer ${
                          inboxFilter === 'all' ? 'bg-white text-[#112545]' : 'text-[#5C5850]'
                        }`}
                      >
                        Tous
                      </button>
                      <button
                        type="button"
                        onClick={() => setInboxFilter('new')}
                        className={`px-2.5 py-1 font-semibold rounded transition-colors cursor-pointer ${
                          inboxFilter === 'new' ? 'bg-white text-[#112545]' : 'text-[#5C5850]'
                        }`}
                      >
                        Non lus ({unreadCount})
                      </button>
                    </div>

                    {serverToken && (
                      <button
                        type="button"
                        onClick={() => void refreshServerMessages(serverToken)}
                        disabled={serverInboxLoading}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#5C5850] hover:text-[#112545] rounded-md border border-black/10 bg-white cursor-pointer"
                        title="Actualiser"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${serverInboxLoading ? 'animate-spin' : ''}`}
                        />
                        Actualiser
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={handleAdminSignOut}
                      disabled={authBusy}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#5C5850] hover:text-[#112545] rounded-md border border-black/10 bg-white cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      Déconnexion
                    </button>
                  </div>
                </div>

                {/* Admin Inbox Body */}
                {inboxLoading || serverInboxLoading ? (
                  <div className="p-6 text-sm text-[#6B665D]">Chargement des messages…</div>
                ) : inboxError ? (
                  <div className="p-6 text-sm text-[#7D2E2E]">{inboxError}</div>
                ) : displayedMessages.length === 0 ? (
                  <div className="p-6 text-sm text-[#6B665D]">
                    {inboxFilter === 'new'
                      ? 'Aucun message non lu.'
                      : 'Aucun message reçu pour le moment.'}
                  </div>
                ) : (
                  <ul className="divide-y divide-black/10">
                    {displayedMessages.map((item) => {
                      const isNew = item.status === 'new';
                      return (
                        <li
                          key={`${item.source ?? 'srv'}-${item.id}`}
                          className={`px-5 py-4 space-y-2 ${isNew ? 'bg-[#FAF8F2]' : 'bg-white'}`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span
                                className="font-semibold"
                                style={{ color: palette.primary }}
                              >
                                {item.author || 'Camarade anonyme'}
                              </span>
                              <span className="text-[#8A8479]">·</span>
                              <span style={{ color: palette.accent }}>{item.theme}</span>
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
                                onClick={() => handleToggleMessageRead(item)}
                                className="inline-flex items-center gap-1 hover:text-[#112545] cursor-pointer"
                                title={isNew ? 'Marquer comme lu' : 'Marquer comme non lu'}
                              >
                                <MailOpen className="w-3.5 h-3.5" />
                                <span>{isNew ? 'Lu' : 'Non lu'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteMessage(item)}
                                className="hover:text-[#7D2E2E] cursor-pointer"
                                aria-label="Supprimer ce message"
                                title="Supprimer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          <p className="text-sm text-[#2C2924] leading-relaxed whitespace-pre-line">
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

          {/* Direct Code Secret Unlock Panel (opens when clicking "Se connecter" in footer — zero Google popup!) */}
          {!hasAdminAccess && showCodeLoginPanel && (
            <div
              ref={codePanelRef}
              className="no-print bg-white border border-black/15 rounded-lg p-5 md:p-6 space-y-4"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div
                    className="w-8 h-8 rounded-full flex items-center justify-center text-white shrink-0"
                    style={{ backgroundColor: palette.primary }}
                  >
                    <KeyRound className="w-4 h-4" />
                  </div>
                  <div className="space-y-0.5">
                    <h3 className="text-sm font-semibold" style={{ color: palette.primary }}>
                      {serverAuthStatus.available && !serverAuthStatus.configured
                        ? 'Définir votre code secret'
                        : 'Accès aux messages reçus'}
                    </h3>
                    <p className="text-xs text-[#5C5850]">
                      {serverAuthStatus.available
                        ? serverAuthStatus.configured
                          ? 'Saisissez votre code secret pour déverrouiller tous les messages enregistrés sur le serveur.'
                          : 'Définissez une seule fois votre code secret pour lire vos messages directement ici.'
                        : 'Activez le stockage serveur (Vercel KV / Upstash Redis) avec la variable CANDIDATE_ADMIN_PASSCODE ou connectez-vous avec Google.'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowCodeLoginPanel(false)}
                  className="p-1 text-[#6B665D] hover:text-[#112545] cursor-pointer"
                  aria-label="Fermer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {passcodeError && (
                <div className="rounded-md bg-[#FDF6F6] border border-[#E5C6C6] px-3.5 py-2.5 text-xs text-[#7D2E2E]">
                  {passcodeError}
                </div>
              )}

              {!serverStatusLoaded ? (
                <div className="text-xs text-[#6B665D]">Vérification du serveur…</div>
              ) : serverAuthStatus.available ? (
                serverAuthStatus.configured ? (
                  <form onSubmit={handleLoginPasscode} className="flex flex-col sm:flex-row gap-2.5">
                    <input
                      type="password"
                      value={passcodeInput}
                      onChange={(e) => setPasscodeInput(e.target.value)}
                      autoComplete="current-password"
                      placeholder="Saisissez votre code secret"
                      className="flex-1 px-3.5 py-2.5 text-sm rounded-md border border-black/15 bg-[#FAF9F6] focus:bg-white focus:outline-none focus:border-[#112545]"
                      required
                      autoFocus
                    />
                    <button
                      type="submit"
                      disabled={passcodeBusy}
                      className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-semibold text-white rounded-md transition-opacity hover:opacity-90 disabled:opacity-60 whitespace-nowrap cursor-pointer"
                      style={{ backgroundColor: palette.primary }}
                    >
                      <Lock className="w-3.5 h-3.5" />
                      <span>{passcodeBusy ? 'Vérification…' : 'Déverrouiller'}</span>
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleClaimPasscode} className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <input
                        type="email"
                        value={claimEmail}
                        onChange={(e) => setClaimEmail(e.target.value)}
                        placeholder="E-mail candidat"
                        className="px-3 py-2 text-xs rounded-md border border-black/15 bg-[#FAF9F6] focus:bg-white focus:outline-none focus:border-[#112545]"
                        required
                      />
                      <input
                        type="password"
                        value={passcodeInput}
                        onChange={(e) => setPasscodeInput(e.target.value)}
                        autoComplete="new-password"
                        placeholder="Code secret (6+ car.)"
                        className="px-3 py-2 text-xs rounded-md border border-black/15 bg-white focus:outline-none focus:border-[#112545]"
                        required
                      />
                      <input
                        type="password"
                        value={passcodeConfirm}
                        onChange={(e) => setPasscodeConfirm(e.target.value)}
                        autoComplete="new-password"
                        placeholder="Confirmer le code"
                        className="px-3 py-2 text-xs rounded-md border border-black/15 bg-white focus:outline-none focus:border-[#112545]"
                        required
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={passcodeBusy}
                      className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-semibold text-white rounded-md transition-opacity hover:opacity-90 disabled:opacity-60 cursor-pointer"
                      style={{ backgroundColor: palette.primary }}
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      <span>
                        {passcodeBusy ? 'Enregistrement…' : 'Enregistrer et ouvrir mes messages'}
                      </span>
                    </button>
                  </form>
                )
              ) : (
                <div className="rounded-md bg-[#FAF8F2] border border-[#E4D9C2] px-3.5 py-3 text-xs text-[#4E4A42] space-y-1.5 leading-relaxed">
                  <p>
                    Pour activer la sauvegarde serveur et le déverrouillage par code sur Vercel, connectez une base gratuite <strong>Upstash Redis</strong> dans <strong>Vercel → Storage</strong> et ajoutez la variable <strong>CANDIDATE_ADMIN_PASSCODE</strong> dans <strong>Vercel → Settings → Environment Variables</strong>, puis redéployez.
                  </p>
                </div>
              )}

              {/* Discreet secondary Google option (optional cloud sync) */}
              <div className="pt-3 border-t border-black/10 flex flex-wrap items-center justify-between gap-2 text-xs text-[#6B665D]">
                <span>Synchronisation cloud Google (optionnelle) :</span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={handleAdminSignIn}
                    disabled={authBusy}
                    className="font-semibold hover:underline cursor-pointer"
                    style={{ color: palette.primary }}
                  >
                    {authBusy ? 'Connexion…' : 'Se connecter avec Google'}
                  </button>
                  {showRedirectHint &&
                    (isEmbeddedInIframe() ? (
                      <a
                        href={isPublicLanding ? shareWebUrl : getDirectMessagesTabUrl()}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline text-[#6B665D] hover:text-[#112545]"
                      >
                        Ouvrir dans un nouvel onglet
                      </a>
                    ) : (
                      <button
                        type="button"
                        onClick={handleAdminRedirectSignIn}
                        disabled={authBusy}
                        className="underline text-[#6B665D] hover:text-[#112545] cursor-pointer"
                      >
                        Redirection Google
                      </button>
                    ))}
                </div>
              </div>

              {!adminSignedIn && (authError || currentUser) && (
                <div className="rounded-md border border-[#E5C6C6] bg-[#FDF6F6] px-3.5 py-3 text-xs text-[#7D2E2E] space-y-2 leading-relaxed">
                  {currentUser && !authError && (
                    <p>
                      Connecté avec <strong className="text-[#1C1A17]">{currentUser.email}</strong>. Seul le compte{' '}
                      <strong className="text-[#1C1A17]">{CANDIDATE_ADMIN_EMAIL}</strong> est autorisé.
                    </p>
                  )}
                  {authError && <p>{authError}</p>}
                  {authErrorCode === 'auth/unauthorized-domain' && currentHostname && (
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
                        <span>{copiedHost ? 'Domaine copié' : `Copier ${currentHostname}`}</span>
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
                  )}
                </div>
              )}
            </div>
          )}
        </section>

        {/* Quiet Single-Line Institutional Footer with Discreet Code Sign-In */}
        <footer className="pt-6 border-t border-black/10 flex flex-wrap items-center justify-between gap-3 text-xs text-[#6B665D]">
          <span>
            {state.associationName} · {state.candidateName}
          </span>
          <div className="flex flex-wrap items-center gap-4">
            <a
              href={`mailto:${encodeURIComponent(state.contactEmail)}`}
              className="hover:underline"
              style={{ color: palette.primary }}
            >
              {state.contactEmail}
            </a>
            {!hasAdminAccess && (
              <span className="no-print inline-flex items-center gap-2">
                <span aria-hidden="true" className="text-black/20">·</span>
                <button
                  type="button"
                  onClick={handleOpenCodeLogin}
                  className="hover:underline cursor-pointer"
                  style={{ color: palette.primary }}
                >
                  {showCodeLoginPanel ? 'Masquer la connexion' : 'Se connecter'}
                </button>
              </span>
            )}
          </div>
        </footer>
      </main>
    </div>
  );
};
