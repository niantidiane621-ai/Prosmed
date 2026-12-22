/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { exportPosterToBlob, exportPosterToClickablePdf } from './utils/posterExport';
import {
  Download,
  Printer,
  Minus,
  Plus,
  RotateCcw,
  Maximize2,
  X,
  FileDown,
  Copy,
  Check,
  ExternalLink,
} from 'lucide-react';
import type { CampaignState, PosterFormat, PosterTemplate, StudioView } from './types/campaign';
import {
  FORMAT_DIMENSIONS,
  ensureInteractiveProgrammeUrl,
  getInitialCampaignState,
  isPrivatePreviewHost,
  isUnreachableQrUrl,
  resolveEffectiveQrUrl,
} from './data/presets';
import { downloadProgrammePdf } from './utils/programmePdf';
import { PosterCanvas } from './components/PosterCanvas';
import { EditorPanel } from './components/EditorPanel';
import { TemplatesGallery } from './components/TemplatesGallery';
import { ProgrammeView } from './components/ProgrammeView';
import { VideoStudioView } from './components/VideoStudioView';
import { MessagesInboxView } from './components/MessagesInboxView';
import {
  clearVoiceNote,
  deleteSceneVoice,
  loadAllSceneVoices,
  loadVoiceNote,
  saveSceneVoice,
  saveVoiceNote,
} from './utils/audioStorage';
import { probeAudioDuration, type SceneVoiceMap } from './utils/sceneScripts';

const STORAGE_KEY = 'prosmed_campaign_poster_v20';
const PREV_STORAGE_KEY = 'prosmed_campaign_poster_v19';

function loadInitialState(): CampaignState {
  const defaults = getInitialCampaignState();
  const healPartnerTargets = (targets: string[] | undefined): string[] => {
    if (!Array.isArray(targets) || targets.length === 0) {
      return defaults.partnerTargets;
    }
    return targets.map((item) =>
      item.trim() === 'Banques et partenaires étudiants'
        ? 'Banques, Wave, Orange Money, Yas et partenaires étudiants'
        : item
    );
  };
  const healBgPhotoUrl = (candidate: string | undefined): string => {
    const val = (candidate || '').trim();
    if (
      !val ||
      val === '/assets/aistudio/IMG_1098_bb0cb9f6.jpeg' ||
      val === '/assets/aistudio/galien_portrait_sharp.jpg' ||
      val === '/assets/aistudio/IMG_1098_nettete.jpg'
    ) {
      return defaults.galaBgPhotoUrl;
    }
    return val;
  };
  const healQrUrl = (candidate: string | undefined): string => {
    const val = ensureInteractiveProgrammeUrl(candidate || '');
    if (!val) return defaults.qrUrl;
    if (typeof window !== 'undefined') {
      const host = window.location.hostname;
      if (!isPrivatePreviewHost(host) && isUnreachableQrUrl(val)) {
        return `${window.location.origin}/programme`;
      }
      if (val.includes('prosmed-programme.org')) {
        return `${window.location.origin}/programme`;
      }
    }
    return val;
  };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<CampaignState>;
      return {
        ...defaults,
        ...parsed,
        galaBgPhotoUrl: healBgPhotoUrl(parsed.galaBgPhotoUrl),
        qrUrl: healQrUrl(parsed.qrUrl),
        pillars:
          Array.isArray(parsed.pillars) && parsed.pillars.length > 0
            ? parsed.pillars
            : defaults.pillars,
        roadmap:
          Array.isArray(parsed.roadmap) && parsed.roadmap.length > 0
            ? parsed.roadmap
            : defaults.roadmap,
        partnerTargets: healPartnerTargets(parsed.partnerTargets),
      };
    }

    // One-time migration from v19: preserve user edits while updating partner targets
    const prevRaw = window.localStorage.getItem(PREV_STORAGE_KEY);
    if (prevRaw) {
      const prev = JSON.parse(prevRaw) as Partial<CampaignState>;
      return {
        ...defaults,
        ...prev,
        qrUrl: healQrUrl(prev.qrUrl),
        galaBgPhotoUrl: healBgPhotoUrl(prev.galaBgPhotoUrl),
        pillars:
          Array.isArray(prev.pillars) && prev.pillars.length > 0
            ? prev.pillars
            : defaults.pillars,
        roadmap:
          Array.isArray(prev.roadmap) && prev.roadmap.length > 0
            ? prev.roadmap
            : defaults.roadmap,
        partnerTargets: healPartnerTargets(prev.partnerTargets),
      };
    }
    return defaults;
  } catch {
    return defaults;
  }
}

function isProgrammeLocation(): boolean {
  if (typeof window === 'undefined') return false;
  const hash = window.location.hash.toLowerCase();
  const pathname = window.location.pathname.replace(/\/+$/, '').toLowerCase();
  const params = new URLSearchParams(window.location.search);
  return (
    hash === '#programme' ||
    pathname === '/programme' ||
    pathname.endsWith('/programme') ||
    params.get('view') === 'programme'
  );
}

function isMessagesLocation(): boolean {
  if (typeof window === 'undefined') return false;
  const hash = window.location.hash.toLowerCase();
  const pathname = window.location.pathname.replace(/\/+$/, '').toLowerCase();
  const params = new URLSearchParams(window.location.search);
  return (
    hash === '#messages' ||
    pathname === '/messages' ||
    pathname.endsWith('/messages') ||
    params.get('view') === 'messages'
  );
}

function isPublicProgrammeLocked(): boolean {
  if (typeof window === 'undefined') return false;
  // Every QR code scan (/programme, #programme, ?view=programme) is strictly locked to the Programme only.
  if (isProgrammeLocation()) return true;
  // On public/shared hosts, block Atelier access completely by default so visitors only see the Programme.
  const host = window.location.hostname;
  const params = new URLSearchParams(window.location.search);
  if (!isPrivatePreviewHost(host) && !isMessagesLocation() && params.get('atelier') !== '1') {
    return true;
  }
  return false;
}

function isPublicMessagesOnly(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname;
  const params = new URLSearchParams(window.location.search);
  return !isPrivatePreviewHost(host) && isMessagesLocation() && params.get('atelier') !== '1';
}

export default function App() {
  const [isLockedToProgramme] = useState<boolean>(() => isPublicProgrammeLocked());
  const [isLockedToMessages] = useState<boolean>(() => isPublicMessagesOnly());
  const [state, setState] = useState<CampaignState>(loadInitialState);
  const [view, setView] = useState<StudioView>(() =>
    isPublicProgrammeLocked() ? 'programme' : isMessagesLocation() ? 'messages' : 'editor'
  );
  const [zoomOffset, setZoomOffset] = useState<number>(0);
  const [autoScale, setAutoScale] = useState<number>(0.78);
  const [exporting, setExporting] = useState<boolean>(false);
  const [toast, setToast] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState<boolean>(false);
  const [voiceNoteUrl, setVoiceNoteUrl] = useState<string | null>(null);
  const [voiceNoteFileName, setVoiceNoteFileName] = useState<string | null>(null);
  const [sceneVoices, setSceneVoices] = useState<SceneVoiceMap>({});
  const [sceneVoicesLoaded, setSceneVoicesLoaded] = useState<boolean>(false);
  const [pngShareModal, setPngShareModal] = useState(false);
  const [copiedShareType, setCopiedShareType] = useState<'link' | 'msg' | null>(null);

  const effectiveView: StudioView = isLockedToProgramme
    ? 'programme'
    : isLockedToMessages
      ? 'messages'
      : view;
  const atelierBlocked = isLockedToProgramme || isLockedToMessages;

  const stageRef = useRef<HTMLDivElement>(null);
  const posterRef = useRef<HTMLDivElement>(null);
  const toastTimerRef = useRef<number | null>(null);
  const voiceUrlRef = useRef<string | null>(null);
  const sceneVoicesRef = useRef<SceneVoiceMap>({});

  const notify = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 3200);
  }, []);

  // Persist campaign changes locally (with graceful quota fallback)
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore quota errors if user imported a very large base64 photo
    }
  }, [state]);

  // Restore saved global voice note & per-scene readings from IndexedDB on mount
  useEffect(() => {
    let active = true;
    loadVoiceNote()
      .then((stored) => {
        if (!active || !stored) return;
        const nextUrl = URL.createObjectURL(stored.blob);
        voiceUrlRef.current = nextUrl;
        setVoiceNoteUrl(nextUrl);
        setVoiceNoteFileName(stored.fileName);
      })
      .catch(() => {
        // Ignore IndexedDB errors in restricted contexts
      });

    loadAllSceneVoices()
      .then(async (records) => {
        if (!active) return;
        const entries: SceneVoiceMap = {};
        for (const [sceneId, rec] of Object.entries(records)) {
          const url = URL.createObjectURL(rec.blob);
          const durationSec =
            rec.durationSec && rec.durationSec > 0
              ? rec.durationSec
              : await probeAudioDuration(url, rec.blob);
          if (!active) {
            URL.revokeObjectURL(url);
            return;
          }
          entries[sceneId] = {
            url,
            blob: rec.blob,
            fileName: rec.fileName,
            durationSec,
          };
        }
        sceneVoicesRef.current = entries;
        setSceneVoices(entries);
      })
      .catch(() => {
        // Ignore IndexedDB errors
      })
      .finally(() => {
        if (active) setSceneVoicesLoaded(true);
      });

    return () => {
      active = false;
      if (voiceUrlRef.current) {
        URL.revokeObjectURL(voiceUrlRef.current);
      }
      Object.values(sceneVoicesRef.current).forEach((entry) => {
        URL.revokeObjectURL(entry.url);
      });
    };
  }, []);

  const handleSaveSceneVoice = useCallback(
    async (
      sceneId: string,
      blob: Blob,
      fileName: string,
      fallbackDurationSec?: number,
      silent?: boolean
    ) => {
      const prev = sceneVoicesRef.current[sceneId];
      if (prev) URL.revokeObjectURL(prev.url);
      const nextUrl = URL.createObjectURL(blob);
      const durationSec = await probeAudioDuration(nextUrl, blob, fallbackDurationSec);
      const nextMap: SceneVoiceMap = {
        ...sceneVoicesRef.current,
        [sceneId]: { url: nextUrl, blob, fileName, durationSec },
      };
      sceneVoicesRef.current = nextMap;
      setSceneVoices(nextMap);
      try {
        await saveSceneVoice({
          sceneId,
          blob,
          fileName,
          mimeType: blob.type || 'audio/webm',
          savedAt: Date.now(),
          durationSec,
        });
      } catch {
        // Keep in-memory playback active even if storage is unavailable
      }
      if (!silent) {
        notify('Lecture enregistrée.');
      }
    },
    [notify]
  );

  const handleRemoveSceneVoice = useCallback(
    async (sceneId: string) => {
      const prev = sceneVoicesRef.current[sceneId];
      if (prev) URL.revokeObjectURL(prev.url);
      const nextMap: SceneVoiceMap = { ...sceneVoicesRef.current };
      delete nextMap[sceneId];
      sceneVoicesRef.current = nextMap;
      setSceneVoices(nextMap);
      try {
        await deleteSceneVoice(sceneId);
      } catch {
        // ignore
      }
      notify('Lecture retirée.');
    },
    [notify]
  );

  const handleSaveVoiceNote = useCallback(
    async (blob: Blob, fileName: string) => {
      if (voiceUrlRef.current) {
        URL.revokeObjectURL(voiceUrlRef.current);
      }
      const nextUrl = URL.createObjectURL(blob);
      voiceUrlRef.current = nextUrl;
      setVoiceNoteUrl(nextUrl);
      setVoiceNoteFileName(fileName);
      try {
        await saveVoiceNote({
          blob,
          fileName,
          mimeType: blob.type || 'audio/webm',
          savedAt: Date.now(),
        });
      } catch {
        // Keep in-memory playback working even if storage is unavailable
      }
      notify('Note vocale ajoutée à votre page Programme.');
    },
    [notify]
  );

  const handleRemoveVoiceNote = useCallback(async () => {
    if (voiceUrlRef.current) {
      URL.revokeObjectURL(voiceUrlRef.current);
      voiceUrlRef.current = null;
    }
    setVoiceNoteUrl(null);
    setVoiceNoteFileName(null);
    try {
      await clearVoiceNote();
    } catch {
      // ignore
    }
    notify('Note vocale retirée.');
  }, [notify]);

  // Listen to hash/history changes while never allowing locked public visitors to leave the Programme
  useEffect(() => {
    const onRoute = () => {
      if (isLockedToProgramme || isProgrammeLocation()) {
        setView('programme');
      }
    };
    window.addEventListener('hashchange', onRoute);
    window.addEventListener('popstate', onRoute);
    return () => {
      window.removeEventListener('hashchange', onRoute);
      window.removeEventListener('popstate', onRoute);
    };
  }, [isLockedToProgramme]);

  // Compute responsive fit scale inside the gallery stage
  useEffect(() => {
    const computeScale = () => {
      const container = stageRef.current;
      const dims = FORMAT_DIMENSIONS[state.format];
      if (!container) return;
      const availW = Math.max(container.clientWidth - 64, 240);
      const availH = Math.max(container.clientHeight - 108, 300);
      const fit = Math.min(availW / dims.width, availH / dims.height, 1.05);
      setAutoScale(Number(fit.toFixed(3)));
    };

    computeScale();
    const observer = new ResizeObserver(computeScale);
    if (stageRef.current) {
      observer.observe(stageRef.current);
    }
    window.addEventListener('resize', computeScale);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', computeScale);
    };
  }, [state.format, view]);

  const effectiveScale = Math.max(0.32, Math.min(1.35, autoScale + zoomOffset));
  const dims = FORMAT_DIMENSIONS[state.format];

  const handleChange = useCallback(
    <K extends keyof CampaignState>(key: K, value: CampaignState[K]) => {
      setState((prev) => ({ ...prev, [key]: value }));
    },
    []
  );

  const handleUpdateState = useCallback((patch: Partial<CampaignState>) => {
    setState((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleSelectTemplate = (template: PosterTemplate) => {
    setState((prev) => ({ ...prev, template }));
    setView('editor');
    notify('Modèle appliqué à votre affiche.');
  };

  const handleReset = () => {
    if (!confirmReset) {
      setConfirmReset(true);
      window.setTimeout(() => setConfirmReset(false), 4000);
      return;
    }
    const fresh = getInitialCampaignState();
    setState(fresh);
    setZoomOffset(0);
    setConfirmReset(false);
    try {
      window.localStorage.removeItem(STORAGE_KEY);
      void clearVoiceNote();
    } catch {
      // ignore
    }
    if (voiceUrlRef.current) {
      URL.revokeObjectURL(voiceUrlRef.current);
      voiceUrlRef.current = null;
    }
    setVoiceNoteUrl(null);
    setVoiceNoteFileName(null);
    notify('Affiche réinitialisée avec le modèle PROSMED par défaut.');
  };

  const handleDownloadPng = async () => {
    if (!posterRef.current) {
      setView('editor');
      notify('Ouvrez l’éditeur pour exporter votre affiche en PNG.');
      return;
    }
    setExporting(true);
    try {
      const blob = await exportPosterToBlob(posterRef.current, dims.width, dims.height, 3);
      const slug = (state.candidateName || 'prosmed')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-');
      const objUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.download = `affiche-prosmed-${slug}-${state.format}.png`;
      link.href = objUrl;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(() => URL.revokeObjectURL(objUrl), 4000);
      const shareUrl = resolveEffectiveQrUrl(state.qrUrl);
      try {
        await navigator.clipboard.writeText(shareUrl);
      } catch {
        // Clipboard may be restricted; modal below always lets user copy/open it
      }
      setCopiedShareType(null);
      setPngShareModal(true);
      notify('PNG téléchargé ! Le lien du programme détaillé est prêt à partager.');
    } catch {
      notify('Export PNG interrompu. Essayez le bouton « Imprimer / PDF » pour un rendu vectoriel parfait.');
    } finally {
      setExporting(false);
    }
  };

  const handleDownloadClickablePdf = async () => {
    if (!posterRef.current) {
      setView('editor');
      notify('Ouvrez l’éditeur pour exporter votre affiche cliquable.');
      return;
    }
    setExporting(true);
    try {
      const blob = await exportPosterToClickablePdf(
        posterRef.current,
        dims.width,
        dims.height,
        resolveEffectiveQrUrl(state.qrUrl),
        3
      );
      const slug = (state.candidateName || 'prosmed')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-');
      const objUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.download = `affiche-prosmed-${slug}-${state.format}-cliquable.pdf`;
      link.href = objUrl;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(() => URL.revokeObjectURL(objUrl), 4000);
      notify('Affiche PDF cliquable téléchargée : le bouton « Cliquez ici » et le QR code ouvrent votre programme.');
    } catch {
      notify('Export PDF cliquable interrompu. Réessayez dans un instant.');
    } finally {
      setExporting(false);
    }
  };

  const handlePrint = () => {
    if (view === 'models' || view === 'video') {
      setView('editor');
      window.setTimeout(() => window.print(), 180);
      return;
    }
    window.print();
  };

  const navItems: { id: StudioView; label: string }[] = [
    { id: 'editor', label: 'Éditeur' },
    { id: 'models', label: 'Modèles' },
    { id: 'video', label: 'Vidéo' },
    { id: 'programme', label: 'Programme' },
    { id: 'messages', label: 'Messages' },
    { id: 'preview', label: 'Aperçu' },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F4EF] text-[#1C1A17]">
      {/* Strict 3-Zone Top Navigation Bar */}
      <header className="no-print sticky top-0 z-40 h-16 px-5 lg:px-8 flex items-center justify-between gap-8 bg-[#FAF9F6]/95 backdrop-blur-sm border-b border-[#E4E0D8]">
        {/* Zone 1: Single-element Brand Wordmark (strictly non-Atelier when locked on QR Programme) */}
        {atelierBlocked ? (
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="font-serif text-xl font-bold tracking-tight text-[#112545] whitespace-nowrap shrink-0 cursor-pointer"
          >
            Faire rayonner la 106
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              if (window.location.hash) {
                window.history.replaceState(null, '', window.location.pathname);
              }
              setView('editor');
            }}
            className="font-serif text-xl font-bold tracking-tight text-[#112545] whitespace-nowrap shrink-0 cursor-pointer"
          >
            Atelier PROSMED
          </button>
        )}

        {/* Zone 2: Clean single-line text nav links (completely hidden when Atelier is blocked) */}
        {!atelierBlocked && (
          <nav
            className="hidden md:flex items-center gap-7 text-sm font-medium"
            aria-label="Navigation principale"
          >
            {navItems.map((item) => {
              const active = effectiveView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (window.location.hash) {
                      window.history.replaceState(null, '', window.location.pathname);
                    }
                    setView(item.id);
                  }}
                  className={`py-1 whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
                    active
                      ? 'border-[#112545] text-[#112545]'
                      : 'border-transparent text-[#5C5850] hover:text-[#112545]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>
        )}

        {/* Zone 3: Single context-aware primary action */}
        {effectiveView === 'programme' ? (
          <button
            type="button"
            onClick={async () => {
              setExporting(true);
              try {
                await downloadProgrammePdf(state);
                notify('Programme PDF téléchargé.');
              } catch {
                notify('Export PDF interrompu. Utilisez le bouton Imprimer.');
              } finally {
                setExporting(false);
              }
            }}
            disabled={exporting}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#112545] hover:bg-[#1A3561] disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileDown className="w-3.5 h-3.5 shrink-0" />
            <span>{exporting ? 'Création…' : 'Télécharger le PDF'}</span>
          </button>
        ) : isLockedToMessages ? (
          <a
            href="/programme"
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#112545] bg-white hover:bg-[#FAF9F6] border border-[#D8D3C9] rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <span>Voir le programme</span>
          </a>
        ) : (
          <button
            type="button"
            onClick={handleDownloadPng}
            disabled={exporting}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#112545] hover:bg-[#1A3561] disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            <span>{exporting ? 'Export…' : 'Télécharger PNG'}</span>
          </button>
        )}
      </header>

      {/* Mobile View Switcher (completely hidden when Atelier is blocked) */}
      {!atelierBlocked && (
        <div className="no-print md:hidden flex items-center justify-around border-b border-[#E4E0D8] bg-[#FAF9F6] px-2">
          {navItems.map((item) => {
            const active = effectiveView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setView(item.id)}
                className={`py-2.5 px-3 text-xs font-semibold border-b-2 whitespace-nowrap cursor-pointer ${
                  active
                    ? 'border-[#112545] text-[#112545]'
                    : 'border-transparent text-[#6B665D]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Main Content Area — Atelier views are strictly unmounted when locked to Programme */}
      {!atelierBlocked && effectiveView === 'models' && (
        <main className="flex-1 no-print">
          <TemplatesGallery state={state} onSelectTemplate={handleSelectTemplate} />
        </main>
      )}

      {!atelierBlocked && effectiveView === 'video' && (
        <main className="flex-1 no-print flex flex-col">
          <VideoStudioView
            state={state}
            voiceNoteUrl={voiceNoteUrl}
            voiceNoteFileName={voiceNoteFileName}
            sceneVoices={sceneVoices}
            sceneVoicesLoaded={sceneVoicesLoaded}
            onSaveVoiceNote={handleSaveVoiceNote}
            onRemoveVoiceNote={handleRemoveVoiceNote}
            onSaveSceneVoice={handleSaveSceneVoice}
            onRemoveSceneVoice={handleRemoveSceneVoice}
            onNotify={notify}
          />
        </main>
      )}

      {effectiveView === 'programme' && (
        <main className="flex-1">
          <ProgrammeView
            state={state}
            isPublicLanding={isLockedToProgramme}
            voiceNoteUrl={voiceNoteUrl}
            voiceNoteFileName={voiceNoteFileName}
            sceneVoices={sceneVoices}
            onSaveSceneVoice={handleSaveSceneVoice}
            onRemoveSceneVoice={handleRemoveSceneVoice}
            onNotify={notify}
            onBackToEditor={() => {
              if (isLockedToProgramme) return;
              if (window.location.hash) {
                window.history.replaceState(null, '', window.location.pathname);
              }
              setView('editor');
            }}
          />
        </main>
      )}

      {effectiveView === 'messages' && (
        <main className="flex-1 no-print">
          <MessagesInboxView state={state} onNotify={notify} />
        </main>
      )}

      {!atelierBlocked && effectiveView === 'preview' && (
        <main
          ref={stageRef}
          className="flex-1 relative flex flex-col items-center justify-center bg-[#E8E4DC] min-h-[calc(100vh-64px)] p-6 print-only-root"
        >
          <button
            type="button"
            onClick={() => setView('editor')}
            className="no-print fixed top-20 right-6 z-30 inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold bg-white text-[#131924] rounded-lg shadow-sm hover:bg-[#FAF9F6] transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            Quitter l’aperçu
          </button>

          <div
            className="print-scale-reset"
            style={{
              width: dims.width * effectiveScale,
              height: dims.height * effectiveScale,
              position: 'relative',
              boxShadow: '0 24px 64px rgba(17, 37, 69, 0.22)',
            }}
          >
            <div
              style={{
                transform: `scale(${effectiveScale})`,
                transformOrigin: 'top left',
              }}
            >
              <PosterCanvas
                state={state}
                posterRef={posterRef}
                interactiveQr
                hasVoiceNote={Boolean(voiceNoteUrl)}
                onOpenProgramme={() => {
                  window.history.replaceState(null, '', '#programme');
                  setView('programme');
                }}
              />
            </div>
          </div>

          <p className="no-print mt-5 text-xs text-[#5C5850]">
            Astuce : cliquez directement sur le QR code de l’affiche pour consulter le programme détaillé.
          </p>
        </main>
      )}

      {!atelierBlocked && effectiveView === 'editor' && (
        <main className="flex-1 flex flex-col-reverse lg:grid lg:grid-cols-[372px_1fr] lg:h-[calc(100vh-64px)] lg:overflow-hidden">
          {/* Left Editor Sidebar */}
          <div className="no-print lg:h-full lg:overflow-hidden">
            <EditorPanel
              state={state}
              onChange={handleChange}
              onUpdateState={handleUpdateState}
              onOpenProgramme={() => {
                window.history.replaceState(null, '', '#programme');
                setView('programme');
              }}
              onNotify={notify}
              voiceNoteUrl={voiceNoteUrl}
              voiceNoteFileName={voiceNoteFileName}
              onSaveVoiceNote={handleSaveVoiceNote}
              onRemoveVoiceNote={handleRemoveVoiceNote}
            />
          </div>

          {/* Right Live Poster Stage */}
          <section
            ref={stageRef}
            className="relative flex flex-col items-center justify-between bg-[#ECE8E0] min-h-[600px] lg:min-h-0 lg:h-full px-4 py-5 lg:px-8 lg:py-6 overflow-hidden print-only-root"
          >
            {/* Stage top toolbar */}
            <div className="no-print w-full max-w-4xl flex flex-wrap items-center justify-between gap-3 z-10">
              {/* Format switcher */}
              <div className="flex items-center gap-1 p-1 bg-[#E1DCD2] rounded-lg">
                {(['portrait', 'square', 'story'] as PosterFormat[]).map((fmt) => {
                  const active = state.format === fmt;
                  return (
                    <button
                      key={fmt}
                      type="button"
                      onClick={() => {
                        handleChange('format', fmt);
                        setZoomOffset(0);
                      }}
                      className={`py-1.5 px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'bg-white text-[#131924] shadow-xs'
                          : 'text-[#5C5850] hover:text-[#131924]'
                      }`}
                    >
                      {fmt === 'portrait' ? 'A4 / A3' : fmt === 'square' ? 'Carré' : 'Story'}
                    </button>
                  );
                })}
              </div>

              {/* Action controls */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleDownloadClickablePdf}
                  disabled={exporting}
                  className="inline-flex items-center gap-1.5 py-1.5 px-3 text-xs font-semibold text-[#112545] bg-white hover:bg-[#FAF9F6] border border-[#B58B3E]/70 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 cursor-pointer"
                >
                  <FileDown className="w-3.5 h-3.5 text-[#B58B3E]" />
                  <span>PDF cliquable</span>
                </button>
                <button
                  type="button"
                  onClick={handlePrint}
                  className="inline-flex items-center gap-1.5 py-1.5 px-3 text-xs font-medium text-[#1C1A17] bg-white hover:bg-[#FAF9F6] border border-[#D8D3C9] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Imprimer</span>
                </button>
                <button
                  type="button"
                  onClick={() => setView('preview')}
                  className="inline-flex items-center gap-1.5 py-1.5 px-3 text-xs font-medium text-[#1C1A17] bg-white hover:bg-[#FAF9F6] border border-[#D8D3C9] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  aria-label="Ouvrir en plein écran"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Plein écran</span>
                </button>
                <button
                  type="button"
                  onClick={handleReset}
                  className={`inline-flex items-center gap-1.5 py-1.5 px-3 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    confirmReset
                      ? 'bg-[#7D2E2E] text-white border-[#7D2E2E]'
                      : 'bg-white text-[#5C5850] border-[#D8D3C9] hover:text-[#1C1A17]'
                  }`}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">
                    {confirmReset ? 'Confirmer ?' : 'Réinitialiser'}
                  </span>
                </button>
              </div>
            </div>

            {/* Centered Live Poster Canvas */}
            <div className="flex-1 w-full flex items-center justify-center overflow-auto py-4">
              <div
                className="print-scale-reset transition-transform duration-150 ease-out"
                style={{
                  width: dims.width * effectiveScale,
                  height: dims.height * effectiveScale,
                  position: 'relative',
                  boxShadow: '0 22px 58px rgba(17, 37, 69, 0.18)',
                  flexShrink: 0,
                }}
              >
                <div
                  style={{
                    transform: `scale(${effectiveScale})`,
                    transformOrigin: 'top left',
                  }}
                >
                  <PosterCanvas
                    state={state}
                    posterRef={posterRef}
                    interactiveQr
                    hasVoiceNote={Boolean(voiceNoteUrl)}
                    onOpenProgramme={() => {
                      window.history.replaceState(null, '', '#programme');
                      setView('programme');
                    }}
                  />
                </div>
              </div>
            </div>

            {/* Quiet Bottom Zoom & Spec Strip */}
            <div className="no-print w-full max-w-4xl flex items-center justify-between gap-4 text-xs text-[#6B665D]">
              <span className="truncate">
                {dims.label} · {dims.ratioLabel}
              </span>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setZoomOffset((z) => Math.max(-0.4, Number((z - 0.1).toFixed(2))))}
                  className="p-1.5 rounded-md bg-white border border-[#D8D3C9] hover:bg-[#FAF9F6] text-[#1C1A17] cursor-pointer"
                  aria-label="Réduire le zoom"
                >
                  <Minus className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => setZoomOffset(0)}
                  className="px-2 py-1 min-w-[46px] text-center font-medium tabular-nums text-[#1C1A17] cursor-pointer"
                >
                  {Math.round(effectiveScale * 100)}%
                </button>
                <button
                  type="button"
                  onClick={() => setZoomOffset((z) => Math.min(0.45, Number((z + 0.1).toFixed(2))))}
                  className="p-1.5 rounded-md bg-white border border-[#D8D3C9] hover:bg-[#FAF9F6] text-[#1C1A17] cursor-pointer"
                  aria-label="Augmenter le zoom"
                >
                  <Plus className="w-3 h-3" />
                </button>
              </div>
            </div>
          </section>
        </main>
      )}

      {/* Shareable Programme Link Card shown after PNG download */}
      {pngShareModal && (
        <div
          role="dialog"
          aria-label="Lien du programme détaillé à partager avec votre PNG"
          className="no-print fixed bottom-5 left-5 z-50 w-[min(92vw,390px)] rounded-xl bg-white border border-[#B58B3E]/60 shadow-2xl p-4 space-y-3 text-[#131924]"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#B58B3E]">
                PNG téléchargé
              </div>
              <h3 className="text-sm font-semibold text-[#112545] mt-0.5">
                Lien à accompagner avec votre photo
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setPngShareModal(false)}
              className="p-1 text-[#6B665D] hover:text-[#112545] cursor-pointer"
              aria-label="Fermer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <a
            href={resolveEffectiveQrUrl(state.qrUrl)}
            target={
              state.qrUrl && !isUnreachableQrUrl(state.qrUrl) ? '_blank' : undefined
            }
            rel={
              state.qrUrl && !isUnreachableQrUrl(state.qrUrl)
                ? 'noopener noreferrer'
                : undefined
            }
            onClick={(e) => {
              if (!state.qrUrl || isUnreachableQrUrl(state.qrUrl)) {
                e.preventDefault();
                setPngShareModal(false);
                window.history.replaceState(null, '', '/programme');
                setView('programme');
              }
            }}
            className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#FAF8F3] border border-[#E4E0D8] text-xs font-medium text-[#112545] hover:underline"
          >
            <span className="truncate">
              {resolveEffectiveQrUrl(state.qrUrl)}
            </span>
            <ExternalLink className="w-3.5 h-3.5 shrink-0 text-[#B58B3E]" />
          </a>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={async () => {
                const url = resolveEffectiveQrUrl(state.qrUrl);
                try {
                  await navigator.clipboard.writeText(url);
                  setCopiedShareType('link');
                  notify('Lien du programme copié.');
                  window.setTimeout(() => setCopiedShareType(null), 2400);
                } catch {
                  notify('Sélectionnez le lien affiché pour le copier.');
                }
              }}
              className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold text-white bg-[#112545] hover:bg-[#1A3561] rounded-lg transition-colors cursor-pointer"
            >
              {copiedShareType === 'link' ? (
                <Check className="w-3.5 h-3.5" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copiedShareType === 'link' ? 'Lien copié' : 'Copier le lien'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Non-intrusive Toast Notification */}
      {toast && (
        <div
          role="status"
          className="no-print fixed bottom-5 right-5 z-50 px-4 py-2.5 text-xs font-medium text-white bg-[#112545] rounded-lg shadow-lg max-w-sm"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
