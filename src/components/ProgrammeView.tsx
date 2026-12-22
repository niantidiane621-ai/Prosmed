import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Printer,
  Mail,
  FileDown,
  Copy,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Search,
  Send,
  Share2,
  Bookmark,
  Trash2,
} from 'lucide-react';
import type { CampaignState } from '../types/campaign';
import {
  EXTERNAL_RELATIONS_VITRINE_QUOTE,
  GRATITUDE_KICKER,
  GRATITUDE_LINES,
  GRATITUDE_TITLE,
  JOURNEY_SLIDES,
  OBJECTIVES_CLOSING_SLOGAN,
  PARTNERS_INTRO,
  POETIC_COUPLET_LINE_1,
  POETIC_COUPLET_LINE_2,
  TOP_CAMPAIGN_MOTTO,
  resolveActiveFont,
  resolveActivePalette,
} from '../data/presets';
import { ProsmedEmblem } from './ProsmedEmblem';
import { VoiceNotePlayer } from './VoiceNotePlayer';
import { SceneVoiceBar } from './SceneVoiceBar';
import { downloadProgrammePdf } from '../utils/programmePdf';
import type { SceneVoiceMap } from '../utils/sceneScripts';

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

type ChapterId = 'vision' | 'engagements' | 'objectifs' | 'partenaires' | 'participer';
type VisionTab = 'vision' | 'hommage' | 'parcours';
type PartnerCategory = 'all' | 'sante' | 'finance' | 'entreprises';

interface SavedIdea {
  id: string;
  theme: string;
  author: string;
  message: string;
  createdAt: string;
}

const IDEAS_STORAGE_KEY = 'prosmed_106_programme_ideas_v1';
const ENDORSED_STORAGE_KEY = 'prosmed_106_endorsed_pillars_v1';

const CHAPTERS: { id: ChapterId; num: string; label: string }[] = [
  { id: 'vision', num: '01', label: 'Vision' },
  { id: 'engagements', num: '02', label: 'Engagements' },
  { id: 'objectifs', num: '03', label: 'Objectifs' },
  { id: 'partenaires', num: '04', label: 'Partenaires' },
  { id: 'participer', num: '05', label: 'Vos idées' },
];

const IDEA_THEMES = [
  'Financement & Gala',
  'Partenariats & Stages',
  'Vie de promo & Social',
  'Question au candidat',
];

function classifyPartner(target: string): {
  category: Exclude<PartnerCategory, 'all'>;
  categoryLabel: string;
  focus: string;
} {
  const lower = target.toLowerCase();
  if (
    lower.includes('banque') ||
    lower.includes('wave') ||
    lower.includes('orange money') ||
    lower.includes('yas') ||
    lower.includes('microfinance') ||
    lower.includes('mutuelle') ||
    lower.includes('assurance')
  ) {
    return {
      category: 'finance',
      categoryLabel: 'Finance & Mobile Money',
      focus:
        'Sponsoring des grands événements de la promotion, facilités de cotisation numérique et appui direct au financement du gala et des projets étudiants.',
    };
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
    return {
      category: 'sante',
      categoryLabel: 'Santé & Institutions',
      focus:
        'Parrainage scientifique, soutien aux journées médicales et campagnes solidaires, ouvertures de stages et reconnaissance institutionnelle de la Promotion 106.',
    };
  }
  return {
    category: 'entreprises',
    categoryLabel: 'Entreprises & Innovation',
    focus:
      'Mécénat matériel et logistique, dotations pour les temps forts de fin de parcours et passerelles vers l’écosystème entrepreneurial et technologique.',
  };
}

function loadStoredStringArray(key: string): string[] {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function loadStoredIdeas(): SavedIdea[] {
  try {
    const raw = window.localStorage.getItem(IDEAS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SavedIdea[]) : [];
  } catch {
    return [];
  }
}

export const ProgrammeView: React.FC<ProgrammeViewProps> = ({
  state,
  isPublicLanding = false,
  onBackToEditor,
  voiceNoteUrl,
  voiceNoteFileName,
  sceneVoices,
  onSaveSceneVoice,
  onRemoveSceneVoice,
  onNotify,
}) => {
  const palette = resolveActivePalette(state);
  const font = resolveActiveFont(state);

  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [readProgress, setReadProgress] = useState(0);
  const [activeChapter, setActiveChapter] = useState<ChapterId>('vision');

  // Interactive Section 01: Vision / Hommage / Parcours (typographic, photo-free)
  const [visionTab, setVisionTab] = useState<VisionTab>('vision');
  const [activeJourneyIdx, setActiveJourneyIdx] = useState(0);

  // Interactive Section 02: Pillars selector & voter endorsements
  const [selectedPillarId, setSelectedPillarId] = useState<string>(
    () => state.pillars[0]?.id ?? 'p1'
  );
  const [endorsedPillarIds, setEndorsedPillarIds] = useState<string[]>(() =>
    loadStoredStringArray(ENDORSED_STORAGE_KEY)
  );

  // Interactive Section 03: Roadmap step-by-step vs full timeline
  const [roadmapMode, setRoadmapMode] = useState<'stepper' | 'all'>('stepper');
  const [activeRoadmapIdx, setActiveRoadmapIdx] = useState(0);

  // Interactive Section 04: Partners search, filter & expandable rows
  const [partnerCategory, setPartnerCategory] = useState<PartnerCategory>('all');
  const [partnerQuery, setPartnerQuery] = useState('');
  const [expandedPartner, setExpandedPartner] = useState<string | null>(null);

  // Interactive Section 05: Classmate suggestions & questions
  const [ideaTheme, setIdeaTheme] = useState<string>(IDEA_THEMES[0]);
  const [ideaAuthor, setIdeaAuthor] = useState('');
  const [ideaMessage, setIdeaMessage] = useState('');
  const [savedIdeas, setSavedIdeas] = useState<SavedIdea[]>(() => loadStoredIdeas());
  const [copiedIdeaToast, setCopiedIdeaToast] = useState(false);

  const shareWebUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/programme`
      : '/programme';

  const journeyStories = useMemo(
    () =>
      JOURNEY_SLIDES.map((slide) =>
        slide.isSecondarySlot
          ? {
              ...slide,
              story: state.secondaryPhotoCaption || slide.story,
            }
          : slide
      ),
    [state.secondaryPhotoCaption]
  );

  const classifiedPartners = useMemo(
    () =>
      state.partnerTargets.map((target) => ({
        name: target,
        ...classifyPartner(target),
      })),
    [state.partnerTargets]
  );

  const filteredPartners = useMemo(() => {
    const q = partnerQuery.trim().toLowerCase();
    return classifiedPartners.filter((item) => {
      if (partnerCategory !== 'all' && item.category !== partnerCategory) return false;
      if (q && !item.name.toLowerCase().includes(q) && !item.categoryLabel.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [classifiedPartners, partnerCategory, partnerQuery]);

  const activePillar =
    state.pillars.find((p) => p.id === selectedPillarId) ?? state.pillars[0];

  const activeRoadmapStep =
    state.roadmap[Math.min(activeRoadmapIdx, Math.max(0, state.roadmap.length - 1))];

  const currentJourneyStory =
    journeyStories[Math.min(activeJourneyIdx, Math.max(0, journeyStories.length - 1))];

  // Persist endorsements & ideas locally
  useEffect(() => {
    try {
      window.localStorage.setItem(ENDORSED_STORAGE_KEY, JSON.stringify(endorsedPillarIds));
    } catch {
      // ignore storage errors
    }
  }, [endorsedPillarIds]);

  useEffect(() => {
    try {
      window.localStorage.setItem(IDEAS_STORAGE_KEY, JSON.stringify(savedIdeas));
    } catch {
      // ignore storage errors
    }
  }, [savedIdeas]);

  // Track reading progress hairline & active chapter smoothly on scroll
  useEffect(() => {
    const onScroll = () => {
      const doc = document.documentElement;
      const maxScroll = Math.max(1, doc.scrollHeight - window.innerHeight);
      setReadProgress(Math.max(0, Math.min(100, (window.scrollY / maxScroll) * 100)));

      const offset = 180;
      let current: ChapterId = 'vision';
      for (const ch of CHAPTERS) {
        const el = document.getElementById(`programme-${ch.id}`);
        if (el) {
          const rect = el.getBoundingClientRect();
          if (rect.top <= offset) {
            current = ch.id;
          }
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

  const toggleEndorsePillar = (pillarId: string) => {
    setEndorsedPillarIds((prev) => {
      const exists = prev.includes(pillarId);
      const next = exists ? prev.filter((id) => id !== pillarId) : [...prev, pillarId];
      onNotify(
        exists
          ? 'Priorité retirée de votre sélection.'
          : 'Priorité ajoutée à votre sélection.'
      );
      return next;
    });
  };

  const handleCopyWebLink = async () => {
    try {
      await navigator.clipboard.writeText(shareWebUrl);
      setCopiedLink(true);
      onNotify('Lien du programme interactif copié.');
      window.setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      onNotify('Impossible de copier automatiquement le lien.');
    }
  };

  const handleShareProgramme = async () => {
    const shareText = `${state.candidateName} · ${state.roleTitle}\nDécouvrez le programme interactif PROSMED 2027 (Promotion 106) :`;
    try {
      if (navigator.share) {
        await navigator.share({
          title: `Programme PROSMED 2027 · ${state.candidateName}`,
          text: shareText,
          url: shareWebUrl,
        });
      } else {
        await handleCopyWebLink();
      }
    } catch {
      // User cancelled native share sheet
    }
  };

  const handleDownloadPdf = async () => {
    setGeneratingPdf(true);
    try {
      await downloadProgrammePdf(state);
      onNotify('Programme détaillé téléchargé en PDF.');
    } catch {
      onNotify('Impossible de générer le PDF. Utilisez le bouton Imprimer pour enregistrer en PDF.');
    } finally {
      setGeneratingPdf(false);
    }
  };

  const buildFormattedMessage = () => {
    const selectedTitles = state.pillars
      .filter((p) => endorsedPillarIds.includes(p.id))
      .map((p) => p.title);
    const lines = [
      `Bonjour ${state.candidateName},`,
      `Thème : ${ideaTheme}`,
      ideaAuthor.trim() ? `De : ${ideaAuthor.trim()} (Promotion 106)` : 'De : Un(e) camarade de la Promotion 106',
      selectedTitles.length > 0 ? `Priorités retenues : ${selectedTitles.join(' · ')}` : '',
      '',
      ideaMessage.trim() || 'Je souhaite échanger avec vous au sujet de votre programme PROSMED 2027.',
    ].filter((l, idx) => l !== '' || idx === 4);
    return lines.join('\n');
  };

  const handleSaveIdea = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = ideaMessage.trim();
    if (!cleaned) {
      onNotify('Écrivez votre idée ou question avant d’enregistrer.');
      return;
    }
    const next: SavedIdea = {
      id: `${Date.now()}`,
      theme: ideaTheme,
      author: ideaAuthor.trim() || 'Camarade de la 106',
      message: cleaned,
      createdAt: new Date().toLocaleDateString('fr-FR', {
        day: '2-digit',
        month: 'short',
      }),
    };
    setSavedIdeas((prev) => [next, ...prev]);
    setIdeaMessage('');
    onNotify('Votre proposition a été enregistrée dans le carnet de la 106.');
  };

  const handleCopyIdeaForWhatsApp = async () => {
    const text = buildFormattedMessage();
    try {
      await navigator.clipboard.writeText(text);
      setCopiedIdeaToast(true);
      onNotify('Message prêt à coller sur WhatsApp.');
      window.setTimeout(() => setCopiedIdeaToast(false), 2500);
    } catch {
      onNotify('Impossible de copier automatiquement le message.');
    }
  };

  const mailtoHref = `mailto:${encodeURIComponent(state.contactEmail)}?subject=${encodeURIComponent(
    `[PROSMED 106] ${ideaTheme}`
  )}&body=${encodeURIComponent(buildFormattedMessage())}`;

  return (
    <div
      className="min-h-[calc(100vh-65px)]"
      style={{
        backgroundColor: palette.surface,
        color: palette.ink,
        fontFamily: font.bodyFamily,
      }}
    >
      {/* Thin smooth reading depth progress hairline */}
      <div
        className="fixed top-16 left-0 right-0 h-[2px] z-30 pointer-events-none no-print"
        style={{ backgroundColor: 'rgba(17, 37, 69, 0.08)' }}
      >
        <div
          className="h-full transition-[width] duration-150 ease-out"
          style={{ width: `${readProgress}%`, backgroundColor: palette.accent }}
        />
      </div>

      {/* Pure Editorial Typographic Masthead (Zero Photos) */}
      <header className="border-b border-black/10 bg-white">
        <div className="max-w-5xl mx-auto px-6 py-8 md:py-12 space-y-6">
          {/* Quiet utility row */}
          <div className="flex flex-wrap items-center justify-between gap-4 no-print">
            {!isPublicLanding ? (
              <button
                type="button"
                onClick={onBackToEditor}
                className="inline-flex items-center gap-2 text-xs font-semibold hover:opacity-75 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
                style={{ color: palette.primary }}
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Retour à l’affiche
              </button>
            ) : (
              <div className="text-xs text-[#6B665D]">
                {state.associationName} · {state.candidateSubtitle} · {state.electionDate}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleShareProgramme}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md border whitespace-nowrap shrink-0 transition-colors hover:bg-[#FAF9F6] cursor-pointer"
                style={{ borderColor: 'rgba(17,37,69,0.2)', color: palette.primary }}
              >
                <Share2 className="w-3.5 h-3.5" />
                Partager
              </button>
              <button
                type="button"
                onClick={handleDownloadPdf}
                disabled={generatingPdf}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white rounded-md whitespace-nowrap shrink-0 transition-opacity hover:opacity-90 disabled:opacity-60 cursor-pointer"
                style={{ backgroundColor: palette.primary }}
              >
                <FileDown className="w-3.5 h-3.5" />
                {generatingPdf ? 'Création…' : 'Télécharger le PDF'}
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md border whitespace-nowrap shrink-0 transition-colors hover:bg-[#FAF9F6] cursor-pointer"
                style={{ borderColor: 'rgba(17,37,69,0.2)', color: palette.primary }}
              >
                <Printer className="w-3.5 h-3.5" />
                Imprimer
              </button>
            </div>
          </div>

          <hr className="border-black/10" />

          {/* Monumental Typographic Title Block */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="space-y-3 max-w-3xl">
              <div className="flex items-center gap-2 text-xs text-[#6B665D] flex-wrap">
                <span className="font-semibold" style={{ color: palette.accent }}>
                  {TOP_CAMPAIGN_MOTTO}
                </span>
                <span aria-hidden="true">·</span>
                <span>{state.associationName}</span>
                <span aria-hidden="true">·</span>
                <span>{state.electionDate}</span>
              </div>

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

              <p
                className="text-sm md:text-base font-semibold"
                style={{ color: palette.accent }}
              >
                {state.roleTitle} · {state.candidateSubtitle}
              </p>

              <p
                className="text-lg md:text-2xl italic leading-snug pt-1"
                style={{
                  fontFamily: font.displayFamily,
                  color: palette.primary,
                  textWrap: 'balance',
                }}
              >
                « {state.slogan} »
              </p>
            </div>

            <div className="shrink-0 self-start md:self-center">
              <ProsmedEmblem
                logoUrl={state.logoUrl}
                primaryColor={palette.primary}
                accentColor={palette.accent}
                size={84}
              />
            </div>
          </div>

          {/* Poetic Couplet Strip */}
          <div className="pt-4 border-t border-black/10 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <p
              className="text-sm md:text-base italic text-[#3F3B34]"
              style={{ fontFamily: font.displayFamily }}
            >
              « {POETIC_COUPLET_LINE_1} {POETIC_COUPLET_LINE_2} »
            </p>
            <div className="text-xs text-[#6B665D] tabular-nums shrink-0">
              {state.pillars.length} engagements · {state.roadmap.length} objectifs ·{' '}
              {state.partnerTargets.length} partenaires ciblés
            </div>
          </div>
        </div>
      </header>

      {/* Interactive Chapter Navigation Rail (Single-line horizontal tabs) */}
      <nav
        aria-label="Chapitres du programme"
        className="no-print sticky top-16 z-20 border-b border-black/10 backdrop-blur-sm"
        style={{ backgroundColor: `${palette.surface}F2` }}
      >
        <div className="max-w-5xl mx-auto px-4 md:px-6 overflow-x-auto">
          <div className="flex items-center gap-1.5 py-2.5 min-w-max">
            {CHAPTERS.map((ch) => {
              const active = activeChapter === ch.id;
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
                  <span className="tabular-nums opacity-75 mr-1.5">{ch.num}.</span>
                  {ch.label}
                </button>
              );
            })}
          </div>
        </div>
      </nav>

      {/* Main Interactive Editorial Content */}
      <main className="max-w-5xl mx-auto px-6 py-10 md:py-14 space-y-16">
        {/* =============================================================== */}
        {/* 01. VISION, HOMMAGE & PARCOURS (Interactive 3-Tab Reader)       */}
        {/* =============================================================== */}
        <section id="programme-vision" className="scroll-mt-32 space-y-6 pb-14 border-b border-black/10">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="space-y-1">
              <div className="text-xs font-semibold" style={{ color: palette.accent }}>
                01. Identité & vision
              </div>
              <h2
                className="text-2xl md:text-3xl font-semibold"
                style={{ fontFamily: font.displayFamily, color: palette.primary }}
              >
                Comprendre notre démarche pour la 106
              </h2>
            </div>

            {/* Interactive Segmented Control */}
            <div
              role="tablist"
              aria-label="Volet de présentation"
              className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#EAE5DC] self-start sm:self-auto"
            >
              {(
                [
                  { id: 'vision', label: 'Notre vision' },
                  { id: 'hommage', label: 'Hommage 106' },
                  { id: 'parcours', label: 'Parcours & leçons' },
                ] as { id: VisionTab; label: string }[]
              ).map((tab) => {
                const active = visionTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setVisionTab(tab.id)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-white text-[#112545] shadow-xs'
                        : 'text-[#5C5850] hover:text-[#112545]'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          {visionTab === 'vision' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start pt-2">
              <div className="lg:col-span-8 space-y-6">
                <p className="text-base leading-[1.82] max-w-prose opacity-95 whitespace-pre-line first-letter:text-5xl first-letter:font-serif first-letter:font-semibold first-letter:float-left first-letter:mr-3 first-letter:leading-none">
                  {state.visionStatement}
                </p>

                <blockquote className="py-5 border-y border-black/10 space-y-2 max-w-prose">
                  <div className="text-xs font-semibold" style={{ color: palette.accent }}>
                    Notre responsabilité
                  </div>
                  <p
                    className="text-lg md:text-xl italic font-medium leading-snug"
                    style={{ fontFamily: font.displayFamily, color: palette.primary }}
                  >
                    « {EXTERNAL_RELATIONS_VITRINE_QUOTE} »
                  </p>
                </blockquote>

                <div className="flex flex-wrap items-center gap-3">
                  <SceneVoiceBar
                    sceneId="candidate"
                    label="Écouter la présentation"
                    entry={sceneVoices.candidate}
                    primaryColor={palette.primary}
                    accentColor={palette.accent}
                    readOnly
                    onSave={onSaveSceneVoice}
                    onRemove={onRemoveSceneVoice}
                    onNotify={onNotify}
                  />
                </div>
              </div>

              <aside className="lg:col-span-4 bg-white border border-black/10 rounded-lg p-5 space-y-4">
                <div className="text-xs font-semibold" style={{ color: palette.accent }}>
                  Repères de la candidature
                </div>
                <dl className="divide-y divide-black/10 text-sm">
                  <div className="py-2.5 first:pt-0">
                    <dt className="text-xs text-[#6B665D]">Candidat</dt>
                    <dd className="font-semibold mt-0.5" style={{ color: palette.primary }}>
                      {state.candidateName}
                    </dd>
                  </div>
                  <div className="py-2.5">
                    <dt className="text-xs text-[#6B665D]">Poste visé</dt>
                    <dd className="font-medium mt-0.5">{state.roleTitle}</dd>
                  </div>
                  <div className="py-2.5">
                    <dt className="text-xs text-[#6B665D]">Promotion</dt>
                    <dd className="font-medium mt-0.5">{state.candidateSubtitle}</dd>
                  </div>
                  <div className="py-2.5 last:pb-0">
                    <dt className="text-xs text-[#6B665D]">Échéance</dt>
                    <dd className="font-medium mt-0.5">{state.electionDate}</dd>
                  </div>
                </dl>
                {voiceNoteUrl && (
                  <div className="pt-2 border-t border-black/10">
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
              </aside>
            </div>
          )}

          {visionTab === 'hommage' && (
            <div
              className="rounded-lg px-6 py-10 md:px-12 md:py-12 text-center space-y-5"
              style={{
                backgroundColor: palette.darkCanvas,
                color: '#F8F5EE',
              }}
            >
              <div className="flex justify-center">
                <ProsmedEmblem
                  logoUrl={state.logoUrl}
                  primaryColor={palette.primary}
                  accentColor={palette.accent}
                  size={60}
                  inverted
                />
              </div>
              <div className="text-xs font-semibold" style={{ color: palette.accent }}>
                {GRATITUDE_KICKER}
              </div>
              <h3
                className="text-2xl md:text-3xl font-semibold text-white"
                style={{ fontFamily: font.displayFamily }}
              >
                {GRATITUDE_TITLE}
              </h3>
              <div className="w-20 h-px mx-auto" style={{ backgroundColor: palette.accent }} />
              <div
                className="max-w-2xl mx-auto space-y-2.5 text-base md:text-lg italic leading-relaxed"
                style={{ fontFamily: font.displayFamily }}
              >
                {GRATITUDE_LINES.map((line, i) => {
                  const isFinal = i >= GRATITUDE_LINES.length - 2;
                  return (
                    <p
                      key={line}
                      className={isFinal ? 'font-semibold pt-2' : 'opacity-90'}
                      style={isFinal ? { color: palette.accent } : undefined}
                    >
                      {line}
                    </p>
                  );
                })}
              </div>
              <div className="pt-2 flex justify-center">
                <SceneVoiceBar
                  sceneId="gratitude"
                  label="Écouter cet hommage"
                  entry={sceneVoices.gratitude}
                  primaryColor={palette.primary}
                  accentColor={palette.accent}
                  inverted
                  readOnly
                  onSave={onSaveSceneVoice}
                  onRemove={onRemoveSceneVoice}
                  onNotify={onNotify}
                />
              </div>
            </div>
          )}

          {visionTab === 'parcours' && currentJourneyStory && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start pt-1">
              {/* Clickable numbered milestone index (Pure typography, zero photos) */}
              <div className="lg:col-span-5 divide-y divide-black/10 border-y border-black/10">
                {journeyStories.map((story, idx) => {
                  const active = idx === activeJourneyIdx;
                  return (
                    <button
                      key={story.id}
                      type="button"
                      onClick={() => setActiveJourneyIdx(idx)}
                      className={`w-full text-left px-3 py-3 flex items-baseline gap-3 transition-colors cursor-pointer ${
                        active ? 'bg-white' : 'hover:bg-black/[0.03]'
                      }`}
                    >
                      <span
                        className="text-xs font-semibold tabular-nums shrink-0"
                        style={{ color: active ? palette.accent : '#7A746A' }}
                      >
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <div className="min-w-0">
                        <div
                          className="text-sm font-semibold truncate"
                          style={{ color: active ? palette.primary : palette.ink }}
                        >
                          {story.title}
                        </div>
                        <div className="text-xs text-[#6B665D] truncate">{story.chapter}</div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Active milestone detail card */}
              <article className="lg:col-span-7 bg-white border border-black/10 rounded-lg p-6 md:p-8 space-y-5">
                <div className="flex items-center justify-between gap-4 text-xs text-[#6B665D]">
                  <span className="font-semibold" style={{ color: palette.accent }}>
                    Étape {String(activeJourneyIdx + 1).padStart(2, '0')} /{' '}
                    {String(journeyStories.length).padStart(2, '0')} · {currentJourneyStory.chapter}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setActiveJourneyIdx((i) => (i - 1 + journeyStories.length) % journeyStories.length)
                      }
                      aria-label="Étape précédente"
                      className="p-1.5 rounded-md border border-black/15 hover:bg-[#FAF9F6] cursor-pointer"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveJourneyIdx((i) => (i + 1) % journeyStories.length)}
                      aria-label="Étape suivante"
                      className="p-1.5 rounded-md border border-black/15 hover:bg-[#FAF9F6] cursor-pointer"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <h3
                  className="text-xl md:text-2xl font-semibold leading-snug"
                  style={{ fontFamily: font.displayFamily, color: palette.primary }}
                >
                  {currentJourneyStory.title}
                </h3>

                <p className="text-base leading-[1.78] text-[#3B3832]">
                  {currentJourneyStory.story}
                </p>

                <div className="pt-4 border-t border-black/10 space-y-1">
                  <div className="text-xs font-semibold" style={{ color: palette.accent }}>
                    Ce que cela apporte à la 106
                  </div>
                  <p
                    className="text-base italic font-medium"
                    style={{ fontFamily: font.displayFamily, color: palette.primary }}
                  >
                    {currentJourneyStory.lesson}
                  </p>
                </div>

                <SceneVoiceBar
                  sceneId="journey"
                  label="Écouter le récit du parcours"
                  entry={sceneVoices.journey}
                  primaryColor={palette.primary}
                  accentColor={palette.accent}
                  readOnly
                  onSave={onSaveSceneVoice}
                  onRemove={onRemoveSceneVoice}
                  onNotify={onNotify}
                />
              </article>
            </div>
          )}
        </section>

        {/* =============================================================== */}
        {/* 02. ENGAGEMENTS PRIORITAIRES (Interactive Pillar Explorer)      */}
        {/* =============================================================== */}
        <section id="programme-engagements" className="scroll-mt-32 space-y-6 pb-14 border-b border-black/10">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="space-y-1">
              <div className="text-xs font-semibold" style={{ color: palette.accent }}>
                02. Engagements prioritaires
              </div>
              <h2
                className="text-2xl md:text-3xl font-semibold"
                style={{ fontFamily: font.displayFamily, color: palette.primary }}
              >
                Explorez nos trois piliers d’action
              </h2>
            </div>

            <div className="text-xs text-[#5C5850] tabular-nums">
              {endorsedPillarIds.length > 0
                ? `${endorsedPillarIds.length} / ${state.pillars.length} priorité${
                    endorsedPillarIds.length > 1 ? 's' : ''
                  } retenue${endorsedPillarIds.length > 1 ? 's' : ''}`
                : 'Sélectionnez un pilier pour découvrir son plan détaillé'}
            </div>
          </div>

          {/* 3 Interactive Pillar Selector Tabs */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {state.pillars.map((pillar) => {
              const selected = activePillar?.id === pillar.id;
              const endorsed = endorsedPillarIds.includes(pillar.id);
              return (
                <button
                  key={pillar.id}
                  type="button"
                  onClick={() => setSelectedPillarId(pillar.id)}
                  className={`text-left p-5 rounded-lg border transition-colors cursor-pointer ${
                    selected
                      ? 'bg-white shadow-xs'
                      : 'bg-white/60 border-black/10 hover:bg-white'
                  }`}
                  style={selected ? { borderColor: palette.primary } : undefined}
                >
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span
                      className="text-2xl font-semibold tabular-nums"
                      style={{ fontFamily: font.displayFamily, color: palette.accent }}
                    >
                      {pillar.number}
                    </span>
                    {endorsed && (
                      <span
                        className="text-xs font-semibold inline-flex items-center gap-1"
                        style={{ color: palette.primary }}
                      >
                        <Check className="w-3.5 h-3.5" />
                        Retenue
                      </span>
                    )}
                  </div>
                  <div
                    className="text-base font-semibold leading-snug"
                    style={{ color: palette.primary }}
                  >
                    {pillar.title}
                  </div>
                  <p className="text-xs text-[#5C5850] mt-1.5 line-clamp-2 leading-relaxed">
                    {pillar.summary}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Expanded Interactive Detail Stage for Active Pillar */}
          {activePillar && (
            <article className="bg-white border border-black/10 rounded-lg p-6 md:p-8 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-black/10">
                <div className="space-y-1">
                  <div className="text-xs font-semibold tabular-nums" style={{ color: palette.accent }}>
                    Engagement {activePillar.number}
                  </div>
                  <h3
                    className="text-xl md:text-2xl font-semibold"
                    style={{ fontFamily: font.displayFamily, color: palette.primary }}
                  >
                    {activePillar.title}
                  </h3>
                </div>

                <button
                  type="button"
                  onClick={() => toggleEndorsePillar(activePillar.id)}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  style={
                    endorsedPillarIds.includes(activePillar.id)
                      ? {
                          backgroundColor: palette.primary,
                          borderColor: palette.primary,
                          color: '#FFFFFF',
                        }
                      : {
                          backgroundColor: '#FFFFFF',
                          borderColor: `${palette.primary}40`,
                          color: palette.primary,
                        }
                  }
                >
                  <Bookmark className="w-3.5 h-3.5" />
                  {endorsedPillarIds.includes(activePillar.id)
                    ? 'Priorité soutenue'
                    : 'Soutenir cette priorité'}
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
                <div className="md:col-span-5 space-y-1.5">
                  <div className="text-xs font-semibold text-[#6B665D]">Objectif clé</div>
                  <p className="text-base font-medium leading-relaxed" style={{ color: palette.primary }}>
                    {activePillar.summary}
                  </p>
                </div>
                <div className="md:col-span-7 space-y-1.5">
                  <div className="text-xs font-semibold text-[#6B665D]">
                    Mise en œuvre concrète pour la 106
                  </div>
                  <p className="text-sm md:text-base text-[#4A4640] leading-[1.78]">
                    {activePillar.details}
                  </p>
                </div>
              </div>

              <div className="pt-3 border-t border-black/10 flex flex-wrap items-center justify-between gap-3">
                <SceneVoiceBar
                  sceneId="pillars"
                  label="Écouter les engagements"
                  entry={sceneVoices.pillars}
                  primaryColor={palette.primary}
                  accentColor={palette.accent}
                  readOnly
                  onSave={onSaveSceneVoice}
                  onRemove={onRemoveSceneVoice}
                  onNotify={onNotify}
                />

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const idx = state.pillars.findIndex((p) => p.id === activePillar.id);
                      const prev =
                        state.pillars[(idx - 1 + state.pillars.length) % state.pillars.length];
                      if (prev) setSelectedPillarId(prev.id);
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-md border border-black/15 hover:bg-[#FAF9F6] cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    Précédent
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const idx = state.pillars.findIndex((p) => p.id === activePillar.id);
                      const next = state.pillars[(idx + 1) % state.pillars.length];
                      if (next) setSelectedPillarId(next.id);
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-md border border-black/15 hover:bg-[#FAF9F6] cursor-pointer"
                  >
                    Suivant
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </article>
          )}
        </section>

        {/* =============================================================== */}
        {/* 03. FEUILLE DE ROUTE & OBJECTIFS (Interactive Stepper / Full)   */}
        {/* =============================================================== */}
        <section id="programme-objectifs" className="scroll-mt-32 space-y-6 pb-14 border-b border-black/10">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="space-y-1">
              <div className="text-xs font-semibold" style={{ color: palette.accent }}>
                03. Nos objectifs
              </div>
              <h2
                className="text-2xl md:text-3xl font-semibold"
                style={{ fontFamily: font.displayFamily, color: palette.primary }}
              >
                Des étapes concrètes et réalisables
              </h2>
            </div>

            <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#EAE5DC] self-start sm:self-auto">
              <button
                type="button"
                onClick={() => setRoadmapMode('stepper')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  roadmapMode === 'stepper'
                    ? 'bg-white text-[#112545] shadow-xs'
                    : 'text-[#5C5850] hover:text-[#112545]'
                }`}
              >
                Étape par étape
              </button>
              <button
                type="button"
                onClick={() => setRoadmapMode('all')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  roadmapMode === 'all'
                    ? 'bg-white text-[#112545] shadow-xs'
                    : 'text-[#5C5850] hover:text-[#112545]'
                }`}
              >
                Vue complète
              </button>
            </div>
          </div>

          {roadmapMode === 'stepper' && activeRoadmapStep ? (
            <div className="space-y-4">
              {/* Clickable milestone bar */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {state.roadmap.map((step, idx) => {
                  const active = idx === activeRoadmapIdx;
                  return (
                    <button
                      key={step.id}
                      type="button"
                      onClick={() => setActiveRoadmapIdx(idx)}
                      className={`text-left px-4 py-3 rounded-lg border transition-colors cursor-pointer ${
                        active ? 'bg-white shadow-xs' : 'bg-white/55 border-black/10 hover:bg-white'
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
                        className="text-sm font-semibold mt-0.5 truncate"
                        style={{ color: palette.primary }}
                      >
                        {step.title}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Active step details */}
              <div className="bg-white border border-black/10 rounded-lg p-6 md:p-8 space-y-4">
                <div className="flex items-center justify-between gap-4">
                  <span
                    className="text-xs font-semibold tabular-nums"
                    style={{ color: palette.accent }}
                  >
                    {activeRoadmapStep.period} · Étape {activeRoadmapIdx + 1} sur{' '}
                    {state.roadmap.length}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={activeRoadmapIdx === 0}
                      onClick={() => setActiveRoadmapIdx((i) => Math.max(0, i - 1))}
                      className="p-1.5 rounded-md border border-black/15 hover:bg-[#FAF9F6] disabled:opacity-40 cursor-pointer"
                      aria-label="Objectif précédent"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      disabled={activeRoadmapIdx >= state.roadmap.length - 1}
                      onClick={() =>
                        setActiveRoadmapIdx((i) => Math.min(state.roadmap.length - 1, i + 1))
                      }
                      className="p-1.5 rounded-md border border-black/15 hover:bg-[#FAF9F6] disabled:opacity-40 cursor-pointer"
                      aria-label="Objectif suivant"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <h3
                  className="text-xl md:text-2xl font-semibold"
                  style={{ fontFamily: font.displayFamily, color: palette.primary }}
                >
                  {activeRoadmapStep.title}
                </h3>

                <p className="text-base text-[#4A4640] leading-[1.8] max-w-prose">
                  {activeRoadmapStep.action}
                </p>
              </div>
            </div>
          ) : (
            <div className="divide-y divide-black/10 border-y border-black/10">
              {state.roadmap.map((step) => (
                <div key={step.id} className="py-5 grid grid-cols-1 sm:grid-cols-12 gap-3">
                  <div
                    className="sm:col-span-3 text-xs font-semibold tabular-nums pt-0.5"
                    style={{ color: palette.accent }}
                  >
                    {step.period}
                  </div>
                  <div className="sm:col-span-9 space-y-1">
                    <div className="text-base font-semibold" style={{ color: palette.primary }}>
                      {step.title}
                    </div>
                    <p className="text-sm text-[#5C5850] leading-relaxed">{step.action}</p>
                  </div>
                </div>
              ))}
            </div>
          )}

          <p
            className="text-base md:text-lg italic font-medium pt-1"
            style={{ fontFamily: font.displayFamily, color: palette.primary }}
          >
            « {OBJECTIVES_CLOSING_SLOGAN} »
          </p>
        </section>

        {/* =============================================================== */}
        {/* 04. PARTENAIRES SOLLICITÉS (Interactive Filter & Explorer)      */}
        {/* =============================================================== */}
        <section id="programme-partenaires" className="scroll-mt-32 space-y-6 pb-14 border-b border-black/10">
          <div className="space-y-2">
            <div className="text-xs font-semibold" style={{ color: palette.accent }}>
              04. Écosystème ciblé
            </div>
            <h2
              className="text-2xl md:text-3xl font-semibold"
              style={{ fontFamily: font.displayFamily, color: palette.primary }}
            >
              Partenaires sollicités pour la Promotion 106
            </h2>
            <p
              className="text-base italic max-w-2xl"
              style={{ fontFamily: font.displayFamily, color: palette.primary }}
            >
              {PARTNERS_INTRO}
            </p>
          </div>

          {/* Interactive Filter Bar & Search */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#EAE5DC]">
              {(
                [
                  { id: 'all', label: `Tous (${classifiedPartners.length})` },
                  { id: 'sante', label: 'Santé & Institutions' },
                  { id: 'finance', label: 'Finance & Mobile Money' },
                  { id: 'entreprises', label: 'Entreprises' },
                ] as { id: PartnerCategory; label: string }[]
              ).map((cat) => {
                const active = partnerCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setPartnerCategory(cat.id)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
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

            <div className="relative w-full md:w-64">
              <Search className="w-3.5 h-3.5 text-[#6B665D] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={partnerQuery}
                onChange={(e) => setPartnerQuery(e.target.value)}
                placeholder="Filtrer un partenaire…"
                aria-label="Filtrer un partenaire"
                className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-black/15 rounded-lg focus:outline-none focus:border-[#112545]"
              />
            </div>
          </div>

          {/* Expandable Partner Directory */}
          {filteredPartners.length > 0 ? (
            <div className="divide-y divide-black/10 border-y border-black/10 bg-white rounded-lg overflow-hidden">
              {filteredPartners.map((partner) => {
                const isOpen = expandedPartner === partner.name;
                return (
                  <div key={partner.name}>
                    <button
                      type="button"
                      onClick={() => setExpandedPartner(isOpen ? null : partner.name)}
                      className="w-full px-4 py-3.5 flex items-center justify-between gap-4 text-left hover:bg-[#FAF9F6] transition-colors cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold" style={{ color: palette.primary }}>
                          {partner.name}
                        </div>
                        <div className="text-xs text-[#6B665D] mt-0.5">{partner.categoryLabel}</div>
                      </div>
                      <ChevronDown
                        className={`w-4 h-4 text-[#6B665D] shrink-0 transition-transform duration-150 ${
                          isOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <div className="px-4 pb-4 pt-0.5 text-sm text-[#4A4640] leading-relaxed bg-[#FAF9F6]">
                        <span className="font-semibold text-xs block mb-1" style={{ color: palette.accent }}>
                          Axe de collaboration envisagé
                        </span>
                        {partner.focus}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="py-8 text-center text-sm text-[#6B665D] bg-white border border-black/10 rounded-lg">
              Aucun partenaire ne correspond à « {partnerQuery} ».
            </div>
          )}
        </section>

        {/* =============================================================== */}
        {/* 05. BOÎTE À IDÉES & DIALOGUE AVEC LA 106                        */}
        {/* =============================================================== */}
        <section id="programme-participer" className="scroll-mt-32 grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          <div className="lg:col-span-7 space-y-5">
            <div className="space-y-1">
              <div className="text-xs font-semibold" style={{ color: palette.accent }}>
                05. Construire ensemble
              </div>
              <h2
                className="text-2xl md:text-3xl font-semibold"
                style={{ fontFamily: font.displayFamily, color: palette.primary }}
              >
                Proposer une idée ou poser une question
              </h2>
              <p className="text-sm text-[#5C5850] leading-relaxed">
                Un partenaire à suggérer, une attente pour la fin de promo ou une question sur le programme ? Partagez-la directement avec l’équipe de campagne.
              </p>
            </div>

            <form
              onSubmit={handleSaveIdea}
              className="bg-white border border-black/10 rounded-lg p-5 md:p-6 space-y-4"
            >
              <div className="space-y-1.5">
                <span className="text-xs font-semibold text-[#5C5850]">Thème</span>
                <div className="flex flex-wrap gap-1.5">
                  {IDEA_THEMES.map((theme) => {
                    const active = ideaTheme === theme;
                    return (
                      <button
                        key={theme}
                        type="button"
                        onClick={() => setIdeaTheme(theme)}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-md border transition-colors cursor-pointer ${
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
                        {theme}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="idea-author" className="block text-xs font-semibold text-[#5C5850]">
                  Votre prénom (facultatif)
                </label>
                <input
                  id="idea-author"
                  type="text"
                  value={ideaAuthor}
                  onChange={(e) => setIdeaAuthor(e.target.value)}
                  placeholder="Ex. Aminata · Promo 106"
                  className="w-full px-3 py-2 text-sm bg-[#FAF9F6] border border-black/15 rounded-md focus:outline-none focus:border-[#112545]"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="idea-message" className="block text-xs font-semibold text-[#5C5850]">
                  Votre proposition ou question
                </label>
                <textarea
                  id="idea-message"
                  rows={3}
                  value={ideaMessage}
                  onChange={(e) => setIdeaMessage(e.target.value)}
                  placeholder="Écrivez votre idée pour les Relations Extérieures de la 106…"
                  className="w-full px-3 py-2 text-sm bg-[#FAF9F6] border border-black/15 rounded-md focus:outline-none focus:border-[#112545] resize-y"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white rounded-md transition-opacity hover:opacity-90 cursor-pointer"
                  style={{ backgroundColor: palette.primary }}
                >
                  <Send className="w-3.5 h-3.5" />
                  Enregistrer ma proposition
                </button>
                <a
                  href={mailtoHref}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md border transition-colors hover:bg-[#FAF9F6]"
                  style={{ borderColor: `${palette.primary}35`, color: palette.primary }}
                >
                  <Mail className="w-3.5 h-3.5" />
                  Envoyer par e-mail
                </a>
                <button
                  type="button"
                  onClick={handleCopyIdeaForWhatsApp}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md border transition-colors hover:bg-[#FAF9F6] cursor-pointer"
                  style={{ borderColor: `${palette.primary}35`, color: palette.primary }}
                >
                  {copiedIdeaToast ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  {copiedIdeaToast ? 'Message copié' : 'Copier pour WhatsApp'}
                </button>
              </div>
            </form>

            {savedIdeas.length > 0 && (
              <div className="space-y-2.5 pt-2">
                <div className="text-xs font-semibold text-[#6B665D]">
                  Vos propositions enregistrées ({savedIdeas.length})
                </div>
                <div className="divide-y divide-black/10 border border-black/10 bg-white rounded-lg">
                  {savedIdeas.map((idea) => (
                    <div key={idea.id} className="p-4 flex items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="text-xs text-[#6B665D]">
                          <span className="font-semibold" style={{ color: palette.accent }}>
                            {idea.theme}
                          </span>{' '}
                          · {idea.author} · {idea.createdAt}
                        </div>
                        <p className="text-sm text-[#2C2924] leading-relaxed">{idea.message}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setSavedIdeas((prev) => prev.filter((item) => item.id !== idea.id))
                        }
                        aria-label="Supprimer cette proposition"
                        className="p-1.5 text-[#7D2E2E] hover:bg-[#FAF3F3] rounded-md shrink-0 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Right Contact, Vote Callout & Direct PDF Box */}
          <aside className="lg:col-span-5 space-y-5">
            <div
              className="rounded-lg p-6 space-y-4"
              style={{ backgroundColor: palette.darkCanvas, color: '#F8F5EE' }}
            >
              <div className="text-xs font-semibold" style={{ color: palette.accent }}>
                Rendez-vous électoral
              </div>
              <h3
                className="text-2xl font-semibold text-white leading-snug"
                style={{ fontFamily: font.displayFamily }}
              >
                {state.voteCallout}
              </h3>
              <p className="text-sm text-white/80 leading-relaxed">
                {state.electionDate} · {state.candidateSubtitle}
              </p>
              <div className="pt-2 border-t border-white/15 space-y-2 text-sm">
                <a
                  href={`mailto:${state.contactEmail}`}
                  className="flex items-center gap-2 text-white hover:underline"
                >
                  <Mail className="w-4 h-4 shrink-0" style={{ color: palette.accent }} />
                  <span>{state.contactEmail}</span>
                </a>
                <div className="text-white/75 text-xs">{state.contactHandle}</div>
              </div>
            </div>

            <div className="bg-white border border-black/10 rounded-lg p-5 space-y-3 no-print">
              <div className="text-xs font-semibold text-[#6B665D]">
                Accès rapide & partage
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleDownloadPdf}
                  disabled={generatingPdf}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold px-3.5 py-2 rounded-md text-white transition-opacity hover:opacity-90 disabled:opacity-60 cursor-pointer"
                  style={{ backgroundColor: palette.primary }}
                >
                  <FileDown className="w-3.5 h-3.5" />
                  {generatingPdf ? 'Création…' : 'Télécharger le PDF'}
                </button>
                <button
                  type="button"
                  onClick={handleCopyWebLink}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold px-3.5 py-2 rounded-md border transition-colors hover:bg-[#FAF9F6] cursor-pointer"
                  style={{ borderColor: `${palette.primary}35`, color: palette.primary }}
                >
                  {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedLink ? 'Lien copié' : 'Copier le lien'}
                </button>
              </div>
            </div>
          </aside>
        </section>
      </main>
    </div>
  );
};
