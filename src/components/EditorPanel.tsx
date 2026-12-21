import React, { useEffect, useRef, useState } from 'react';
import {
  Upload,
  RotateCcw,
  Plus,
  Trash2,
  QrCode,
  ExternalLink,
  ArrowLeftRight,
  Mic,
  Square,
  FileDown,
  CloudUpload,
  AlertTriangle,
  Image as ImageIcon,
  Maximize2,
} from 'lucide-react';
import { downloadProgrammePdf, saveProgrammePdfToServer } from '../utils/programmePdf';
import type {
  CampaignState,
  FontPairingId,
  PhotoShape,
  PosterFormat,
  PosterTemplate,
} from '../types/campaign';
import {
  COLOR_PALETTES,
  DEFAULT_AUTHORITIES_PHOTO_URL,
  DEFAULT_PORTRAIT_URL,
  FACULTY_COURTYARD_URL,
  FONT_PAIRINGS,
  FORMAT_DIMENSIONS,
  GALA_BG_PRESETS,
  SLOGAN_PRESETS,
  buildVercelProgrammeUrl,
  isUnreachableQrUrl,
  normalizeQrUrl,
  resolveActivePalette,
} from '../data/presets';
import { VoiceNotePlayer } from './VoiceNotePlayer';

interface EditorPanelProps {
  state: CampaignState;
  onChange: <K extends keyof CampaignState>(key: K, value: CampaignState[K]) => void;
  onUpdateState: (patch: Partial<CampaignState>) => void;
  onOpenProgramme: () => void;
  onNotify: (msg: string) => void;
  voiceNoteUrl: string | null;
  voiceNoteFileName: string | null;
  onSaveVoiceNote: (blob: Blob, fileName: string) => void;
  onRemoveVoiceNote: () => void;
  focusQrSignal?: number;
}

type EditorTab = 'identite' | 'message' | 'design' | 'programme';

const TABS: { id: EditorTab; label: string }[] = [
  { id: 'identite', label: 'Identité' },
  { id: 'message', label: 'Message' },
  { id: 'design', label: 'Design' },
  { id: 'programme', label: 'Programme' },
];

const TEMPLATES: { id: PosterTemplate; name: string; desc: string }[] = [
  { id: 'editorial', name: 'Éditorial Prestige', desc: 'Style institutionnel à filets fins' },
  { id: 'moderne', name: 'Impact Moderne', desc: 'Composition scindée plein cadre' },
  { id: 'gala', name: 'Gala & Diplomatie', desc: 'Fond profond et accents champagne' },
];

const PHOTO_SHAPES: { id: PhotoShape; label: string }[] = [
  { id: 'arch', label: 'Arche' },
  { id: 'circle', label: 'Médaillon' },
  { id: 'rect', label: 'Portrait' },
];

export const EditorPanel: React.FC<EditorPanelProps> = ({
  state,
  onChange,
  onUpdateState,
  onOpenProgramme,
  onNotify,
  voiceNoteUrl,
  voiceNoteFileName,
  onSaveVoiceNote,
  onRemoveVoiceNote,
  focusQrSignal = 0,
}) => {
  const [activeTab, setActiveTab] = useState<EditorTab>('identite');
  const [isDraggingAudio, setIsDraggingAudio] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [savingPdfServer, setSavingPdfServer] = useState(false);
  const [vercelInput, setVercelInput] = useState(() => {
    const match = (state.qrUrl || '').match(/^https?:\/\/([a-z0-9-]+)\.vercel\.app/i);
    return match ? match[1] : '';
  });
  const photoInputRef = useRef<HTMLInputElement>(null);
  const secondaryPhotoInputRef = useRef<HTMLInputElement>(null);
  const galaBgInputRef = useRef<HTMLInputElement>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);
  const qrInputRef = useRef<HTMLInputElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordingChunksRef = useRef<Blob[]>([]);
  const recordingTimerRef = useRef<number | null>(null);
  const activePalette = resolveActivePalette(state);

  useEffect(() => {
    if (focusQrSignal > 0) {
      setActiveTab('message');
      window.setTimeout(() => {
        qrInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        qrInputRef.current?.focus();
      }, 60);
    }
  }, [focusQrSignal]);

  useEffect(() => {
    return () => {
      if (recordingTimerRef.current) {
        window.clearInterval(recordingTimerRef.current);
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
    };
  }, []);

  const handleAudioFile = (file: File | undefined) => {
    if (!file) return;
    const isAudio =
      file.type.startsWith('audio/') ||
      /\.(mp3|m4a|wav|ogg|opus|webm|aac)$/i.test(file.name);
    if (!isAudio) {
      onNotify('Veuillez déposer un fichier audio valide (MP3, M4A, WAV, OGG, WebM).');
      return;
    }
    onSaveVoiceNote(file, file.name);
  };

  const handleStartRecording = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      onNotify('L’enregistrement micro n’est pas disponible sur ce navigateur.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      recordingChunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          recordingChunksRef.current.push(event.data);
        }
      };
      recorder.onstop = () => {
        const mimeType = recorder.mimeType || 'audio/webm';
        const blob = new Blob(recordingChunksRef.current, { type: mimeType });
        stream.getTracks().forEach((t) => t.stop());
        if (recordingTimerRef.current) {
          window.clearInterval(recordingTimerRef.current);
          recordingTimerRef.current = null;
        }
        setIsRecording(false);
        setRecordingSeconds(0);
        if (blob.size > 0) {
          onSaveVoiceNote(blob, `note-vocale-prosmed-${new Date().toISOString().slice(0, 10)}.webm`);
        }
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
      setRecordingSeconds(0);
      recordingTimerRef.current = window.setInterval(() => {
        setRecordingSeconds((s) => s + 1);
      }, 1000);
    } catch {
      onNotify('Accès au microphone refusé. Vous pouvez déposer un fichier audio à la place.');
    }
  };

  const handleStopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  };

  const handleImageUpload = (
    e: React.ChangeEvent<HTMLInputElement>,
    target: 'photo' | 'secondary' | 'logo' | 'galaBg'
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onNotify('Veuillez sélectionner un fichier image valide (JPG, PNG, WebP).');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      if (target === 'photo') {
        onUpdateState({
          photoUrl: result,
          photoScale: 1,
          photoOffsetX: 50,
          photoOffsetY: 25,
        });
        onNotify('Photo de profil mise à jour.');
      } else if (target === 'secondary') {
        onUpdateState({
          secondaryPhotoUrl: result,
          showSecondaryPhoto: true,
          secondaryPhotoOffsetY: 35,
        });
        onNotify('Photo avec autorités mise à jour.');
      } else if (target === 'galaBg') {
        onUpdateState({
          galaBgPhotoUrl: result,
          showGalaBgPhoto: true,
          galaBgOffsetY: 35,
        });
        onNotify('Photo d’arrière-plan fondu appliquée au mode Gala.');
      } else {
        onChange('logoUrl', result);
        onNotify('Logo de l’association importé.');
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleSwapPhotos = () => {
    onUpdateState({
      photoUrl: state.secondaryPhotoUrl,
      secondaryPhotoUrl: state.photoUrl,
      photoScale: 1.05,
      photoOffsetX: 50,
      photoOffsetY: 34,
      secondaryPhotoOffsetY: 31,
    });
    onNotify('Les deux photos ont été inversées.');
  };

  const handlePillarChange = (
    id: string,
    field: 'title' | 'summary' | 'details',
    value: string
  ) => {
    const updated = state.pillars.map((p) => (p.id === id ? { ...p, [field]: value } : p));
    onChange('pillars', updated);
  };

  const handleAddPillar = () => {
    if (state.pillars.length >= 3) {
      onNotify('Pour une mise en page épurée, l’affiche affiche jusqu’à 3 axes majeurs.');
      return;
    }
    const nextNum = String(state.pillars.length + 1).padStart(2, '0');
    onChange('pillars', [
      ...state.pillars,
      {
        id: `p-${Date.now()}`,
        number: nextNum,
        title: 'Nouvel axe',
        summary: 'Décrivez en une phrase l’impact concret pour les étudiants.',
        details: 'Détaillez les actions prévues et les résultats attendus pour votre programme.',
      },
    ]);
  };

  const handleRemovePillar = (id: string) => {
    if (state.pillars.length <= 1) return;
    const filtered = state.pillars
      .filter((p) => p.id !== id)
      .map((p, i) => ({ ...p, number: String(i + 1).padStart(2, '0') }));
    onChange('pillars', filtered);
  };

  const handleRoadmapChange = (
    id: string,
    field: 'period' | 'title' | 'action',
    value: string
  ) => {
    const updated = state.roadmap.map((r) => (r.id === id ? { ...r, [field]: value } : r));
    onChange('roadmap', updated);
  };

  const galaScaleValue = state.galaPhotoScale ?? 1.15;
  const galaBgOpacityValue = state.galaBgOpacity ?? 0.3;
  const galaBgBlurValue = state.galaBgBlur ?? 1.5;
  const galaBgOffsetYValue = state.galaBgOffsetY ?? 35;

  const renderGalaPhotoControls = () => (
    <div className="space-y-4 rounded-xl border border-[#DDD5C5] bg-white p-3.5">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-[#112545] flex items-center gap-1.5">
          <Maximize2 className="w-3.5 h-3.5 text-[#B58B3E]" />
          <span>Options du mode Gala</span>
        </h3>
        {(galaScaleValue !== 1.15 || state.showGalaBgPhoto) && (
          <button
            type="button"
            onClick={() =>
              onUpdateState({
                galaPhotoScale: 1.15,
                showGalaBgPhoto: false,
                galaBgPhotoUrl: FACULTY_COURTYARD_URL,
                galaBgOpacity: 0.3,
                galaBgBlur: 1.5,
                galaBgOffsetY: 35,
                galaBgGrayscale: false,
              })
            }
            className="inline-flex items-center gap-1 text-[11px] text-[#5C5850] hover:text-[#131924] cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            Réinit.
          </button>
        )}
      </div>

      {/* Portrait frame enlargement slider */}
      <div className="space-y-2">
        <label className="block space-y-1">
          <div className="flex items-center justify-between text-xs text-[#3D3A34]">
            <span className="font-medium">Taille du portrait</span>
            <span className="tabular-nums font-semibold text-[#112545]">
              {Math.round(galaScaleValue * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={0.85}
            max={1.65}
            step={0.05}
            value={galaScaleValue}
            onChange={(e) => onChange('galaPhotoScale', parseFloat(e.target.value))}
            className="w-full accent-[#112545]"
          />
        </label>
        <div className="grid grid-cols-3 gap-1 p-1 bg-[#EFECE5] rounded-lg">
          {[
            { label: 'Classique', value: 1.0 },
            { label: 'Grand', value: 1.3 },
            { label: 'Très grand', value: 1.6 },
          ].map((preset) => {
            const active = Math.abs(galaScaleValue - preset.value) < 0.06;
            return (
              <button
                key={preset.label}
                type="button"
                onClick={() => onChange('galaPhotoScale', preset.value)}
                className={`py-1 px-1.5 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-white text-[#131924] shadow-xs'
                    : 'text-[#5C5850] hover:text-[#131924]'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>

      <hr className="border-[#EFECE5]" />

      {/* Faded background photo */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-[#3D3A34] flex items-center gap-1.5">
            <ImageIcon className="w-3.5 h-3.5 text-[#B58B3E]" />
            <span>Photo en arrière-plan fondu</span>
          </span>
          <input
            type="checkbox"
            checked={Boolean(state.showGalaBgPhoto)}
            onChange={(e) => {
              const checked = e.target.checked;
              onUpdateState({
                showGalaBgPhoto: checked,
                galaBgPhotoUrl: state.galaBgPhotoUrl || FACULTY_COURTYARD_URL,
              });
            }}
            aria-label="Activer la photo en arrière-plan fondu"
            className="w-4 h-4 accent-[#112545] rounded cursor-pointer"
          />
        </div>

        <button
          type="button"
          onClick={() => galaBgInputRef.current?.click()}
          className="w-full py-2 px-3 flex items-center justify-center gap-2 text-xs font-semibold text-[#112545] bg-[#FAF8F3] border border-[#DCD7CD] hover:border-[#112545] rounded-lg transition-colors cursor-pointer"
        >
          <Upload className="w-3.5 h-3.5 shrink-0" />
          <span>Importer une photo d’arrière-plan</span>
        </button>

        {/* Quick curated background thumbnails */}
        <div className="space-y-1.5">
          <span className="block text-[11px] text-[#6B665D]">Ou choisir une photo de campagne</span>
          <div className="grid grid-cols-3 gap-1.5">
            {GALA_BG_PRESETS.map((preset) => {
              const selected = Boolean(state.showGalaBgPhoto) && state.galaBgPhotoUrl === preset.url;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() =>
                    onUpdateState({
                      galaBgPhotoUrl: preset.url,
                      showGalaBgPhoto: true,
                    })
                  }
                  className={`group relative overflow-hidden rounded-md border text-left transition-all cursor-pointer ${
                    selected
                      ? 'border-[#112545] ring-2 ring-[#112545]/25'
                      : 'border-[#E4E0D8] hover:border-[#112545]'
                  }`}
                >
                  <img
                    src={preset.url}
                    alt={preset.label}
                    className="w-full h-11 object-cover block"
                  />
                  <span className="block px-1 py-0.5 text-[10px] font-medium truncate bg-[#FAF9F6] text-[#3D3A34]">
                    {preset.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {state.showGalaBgPhoto && (
          <div className="space-y-2.5 pt-1">
            <label className="block space-y-1">
              <div className="flex items-center justify-between text-xs text-[#5C5850]">
                <span>Intensité du fondu</span>
                <span className="tabular-nums font-medium text-[#131924]">
                  {Math.round(galaBgOpacityValue * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.08}
                max={0.65}
                step={0.02}
                value={galaBgOpacityValue}
                onChange={(e) => onChange('galaBgOpacity', parseFloat(e.target.value))}
                className="w-full accent-[#112545]"
              />
            </label>

            <label className="block space-y-1">
              <div className="flex items-center justify-between text-xs text-[#5C5850]">
                <span>Flou atmosphérique</span>
                <span className="tabular-nums font-medium text-[#131924]">
                  {galaBgBlurValue.toFixed(1)} px
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={8}
                step={0.5}
                value={galaBgBlurValue}
                onChange={(e) => onChange('galaBgBlur', parseFloat(e.target.value))}
                className="w-full accent-[#112545]"
              />
            </label>

            <label className="block space-y-1">
              <div className="flex items-center justify-between text-xs text-[#5C5850]">
                <span>Cadrage vertical du fond</span>
                <span className="tabular-nums font-medium text-[#131924]">
                  {galaBgOffsetYValue}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={galaBgOffsetYValue}
                onChange={(e) => onChange('galaBgOffsetY', parseInt(e.target.value, 10))}
                className="w-full accent-[#112545]"
              />
            </label>

            <label className="flex items-center justify-between py-0.5 cursor-pointer">
              <span className="text-xs font-medium text-[#3D3A34]">
                Fond en noir & blanc discret
              </span>
              <input
                type="checkbox"
                checked={Boolean(state.galaBgGrayscale)}
                onChange={(e) => onChange('galaBgGrayscale', e.target.checked)}
                className="w-4 h-4 accent-[#112545] rounded"
              />
            </label>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <aside className="flex flex-col h-full bg-[#FAF9F6] border-r border-[#E4E0D8]">
      <input
        ref={galaBgInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => handleImageUpload(e, 'galaBg')}
      />
      {/* Segmented Tabs */}
      <div className="px-4 pt-4 pb-3 border-b border-[#E8E4DC] shrink-0">
        <div
          className="grid grid-cols-4 gap-1 p-1 bg-[#EFECE5] rounded-lg"
          role="tablist"
          aria-label="Sections de personnalisation"
        >
          {TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`py-2 px-2 text-xs font-semibold rounded-md transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-white text-[#131924] shadow-xs'
                    : 'text-[#5C5850] hover:text-[#131924]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Scrollable Editor Body */}
      <div className="flex-1 overflow-y-auto studio-scroll px-5 py-5 space-y-6">
        {/* ================= IDENTITÉ ================= */}
        {activeTab === 'identite' && (
          <>
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-[#6B665D]">
                  Photo de profil
                </h2>
                {state.photoUrl !== DEFAULT_PORTRAIT_URL && (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateState({
                        photoUrl: DEFAULT_PORTRAIT_URL,
                        photoScale: 1.62,
                        photoOffsetX: 54,
                        photoOffsetY: 31,
                      })
                    }
                    className="inline-flex items-center gap-1 text-xs text-[#5C5850] hover:text-[#131924] cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Défaut
                  </button>
                )}
              </div>

              <input
                ref={photoInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => handleImageUpload(e, 'photo')}
              />

              <button
                type="button"
                onClick={() => photoInputRef.current?.click()}
                className="w-full py-2.5 px-4 flex items-center justify-center gap-2 text-sm font-semibold text-white bg-[#112545] hover:bg-[#1A3561] rounded-lg transition-colors cursor-pointer"
              >
                <Upload className="w-4 h-4 shrink-0" />
                <span className="whitespace-nowrap">Importer ma photo</span>
              </button>

              {/* Frame shape selector (only for Editorial & Gala) */}
              {state.template !== 'moderne' && (
                <div className="space-y-1.5 pt-1">
                  <span className="block text-xs text-[#5C5850]">Cadre du portrait</span>
                  <div className="grid grid-cols-3 gap-1 p-1 bg-[#EFECE5] rounded-lg">
                    {PHOTO_SHAPES.map((shape) => (
                      <button
                        key={shape.id}
                        type="button"
                        onClick={() => onChange('photoShape', shape.id)}
                        className={`py-1.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                          state.photoShape === shape.id
                            ? 'bg-white text-[#131924] shadow-xs'
                            : 'text-[#5C5850] hover:text-[#131924]'
                        }`}
                      >
                        {shape.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Crop / Zoom sliders */}
              <div className="space-y-3 pt-1">
                <label className="block space-y-1">
                  <div className="flex items-center justify-between text-xs text-[#5C5850]">
                    <span>Zoom</span>
                    <span className="tabular-nums font-medium text-[#131924]">
                      {Math.round(state.photoScale * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={2}
                    step={0.02}
                    value={state.photoScale}
                    onChange={(e) => onChange('photoScale', parseFloat(e.target.value))}
                    className="w-full accent-[#112545]"
                  />
                </label>

                <label className="block space-y-1">
                  <div className="flex items-center justify-between text-xs text-[#5C5850]">
                    <span>Cadrage horizontal</span>
                    <span className="tabular-nums font-medium text-[#131924]">
                      {state.photoOffsetX}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={state.photoOffsetX}
                    onChange={(e) => onChange('photoOffsetX', parseInt(e.target.value, 10))}
                    className="w-full accent-[#112545]"
                  />
                </label>

                <label className="block space-y-1">
                  <div className="flex items-center justify-between text-xs text-[#5C5850]">
                    <span>Cadrage vertical</span>
                    <span className="tabular-nums font-medium text-[#131924]">
                      {state.photoOffsetY}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={state.photoOffsetY}
                    onChange={(e) => onChange('photoOffsetY', parseInt(e.target.value, 10))}
                    className="w-full accent-[#112545]"
                  />
                </label>

                <label className="flex items-center justify-between py-1 cursor-pointer">
                  <span className="text-xs font-medium text-[#3D3A34]">
                    Finition noir & blanc éditorial
                  </span>
                  <input
                    type="checkbox"
                    checked={state.photoGrayscale}
                    onChange={(e) => onChange('photoGrayscale', e.target.checked)}
                    className="w-4 h-4 accent-[#112545] rounded"
                  />
                </label>
              </div>
            </section>

            {state.template === 'gala' && renderGalaPhotoControls()}

            <hr className="border-[#E8E4DC]" />

            {/* Secondary Photo (Authorities / Terrain) */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-[#6B665D]">
                  Photo terrain & autorités
                </h2>
                {state.secondaryPhotoUrl !== DEFAULT_AUTHORITIES_PHOTO_URL && (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateState({
                        secondaryPhotoUrl: DEFAULT_AUTHORITIES_PHOTO_URL,
                        secondaryPhotoOffsetY: 34,
                      })
                    }
                    className="inline-flex items-center gap-1 text-xs text-[#5C5850] hover:text-[#131924] cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Défaut
                  </button>
                )}
              </div>

              <label className="flex items-center justify-between cursor-pointer">
                <span className="text-xs font-medium text-[#3D3A34]">
                  Afficher sur l’affiche
                </span>
                <input
                  type="checkbox"
                  checked={state.showSecondaryPhoto}
                  onChange={(e) => onChange('showSecondaryPhoto', e.target.checked)}
                  className="w-4 h-4 accent-[#112545] rounded"
                />
              </label>

              <input
                ref={secondaryPhotoInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => handleImageUpload(e, 'secondary')}
              />

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => secondaryPhotoInputRef.current?.click()}
                  className="py-2 px-3 flex items-center justify-center gap-1.5 text-xs font-medium text-[#3D3A34] bg-white border border-[#DCD7CD] hover:border-[#112545] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5 shrink-0" />
                  <span>Changer</span>
                </button>
                <button
                  type="button"
                  onClick={handleSwapPhotos}
                  className="py-2 px-3 flex items-center justify-center gap-1.5 text-xs font-medium text-[#3D3A34] bg-white border border-[#DCD7CD] hover:border-[#112545] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" />
                  <span>Inverser</span>
                </button>
              </div>

              {state.showSecondaryPhoto && (
                <div className="space-y-2.5">
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-[#3D3A34]">Légende courte</span>
                    <input
                      type="text"
                      value={state.secondaryPhotoCaption}
                      onChange={(e) => onChange('secondaryPhotoCaption', e.target.value)}
                      className="w-full px-3 py-1.5 text-xs bg-white border border-[#DCD7CD] rounded-lg focus:outline-none focus:border-[#112545]"
                    />
                  </label>
                  <label className="block space-y-1">
                    <div className="flex items-center justify-between text-xs text-[#5C5850]">
                      <span>Cadrage vertical</span>
                      <span className="tabular-nums font-medium text-[#131924]">
                        {state.secondaryPhotoOffsetY}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={state.secondaryPhotoOffsetY}
                      onChange={(e) =>
                        onChange('secondaryPhotoOffsetY', parseInt(e.target.value, 10))
                      }
                      className="w-full accent-[#112545]"
                    />
                  </label>
                </div>
              )}
            </section>

            <hr className="border-[#E8E4DC]" />

            <section className="space-y-4">
              <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-[#6B665D]">
                Candidat & Association
              </h2>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-[#3D3A34]">Nom et prénom</span>
                <input
                  type="text"
                  value={state.candidateName}
                  onChange={(e) => onChange('candidateName', e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-[#DCD7CD] rounded-lg focus:outline-none focus:border-[#112545]"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-[#3D3A34]">Poste visé</span>
                <input
                  type="text"
                  value={state.roleTitle}
                  onChange={(e) => onChange('roleTitle', e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-[#DCD7CD] rounded-lg focus:outline-none focus:border-[#112545]"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-[#3D3A34]">Sous-titre candidat</span>
                <input
                  type="text"
                  value={state.candidateSubtitle}
                  onChange={(e) => onChange('candidateSubtitle', e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-[#DCD7CD] rounded-lg focus:outline-none focus:border-[#112545]"
                />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[#3D3A34]">Association</span>
                  <input
                    type="text"
                    value={state.associationName}
                    onChange={(e) => onChange('associationName', e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-[#DCD7CD] rounded-lg focus:outline-none focus:border-[#112545]"
                  />
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[#3D3A34]">Promotion</span>
                  <input
                    type="text"
                    value={state.promoLabel}
                    onChange={(e) => onChange('promoLabel', e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-[#DCD7CD] rounded-lg focus:outline-none focus:border-[#112545]"
                  />
                </label>
              </div>

              <div className="pt-1 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#3D3A34]">Logo PROSMED (optionnel)</span>
                  {state.logoUrl && (
                    <button
                      type="button"
                      onClick={() => onChange('logoUrl', null)}
                      className="text-xs text-[#7D2E2E] hover:underline cursor-pointer"
                    >
                      Retirer
                    </button>
                  )}
                </div>
                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => handleImageUpload(e, 'logo')}
                />
                <button
                  type="button"
                  onClick={() => logoInputRef.current?.click()}
                  className="w-full py-2 px-3 text-xs font-medium text-[#3D3A34] bg-white border border-[#DCD7CD] hover:border-[#112545] rounded-lg transition-colors cursor-pointer"
                >
                  {state.logoUrl ? 'Remplacer le logo importé' : 'Importer le logo officiel PROSMED'}
                </button>
              </div>
            </section>
          </>
        )}

        {/* ================= MESSAGE ================= */}
        {activeTab === 'message' && (
          <>
            <section className="space-y-3">
              <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-[#6B665D]">
                Slogan & Accroche
              </h2>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-[#3D3A34]">Slogan principal</span>
                <textarea
                  rows={2}
                  value={state.slogan}
                  onChange={(e) => onChange('slogan', e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-[#DCD7CD] rounded-lg focus:outline-none focus:border-[#112545] resize-none"
                />
              </label>

              <div className="space-y-1.5">
                <span className="text-xs text-[#6B665D]">Idées rapides</span>
                <div className="flex flex-col gap-1.5">
                  {SLOGAN_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => onChange('slogan', preset)}
                      className={`text-left px-3 py-2 text-xs rounded-lg border transition-colors cursor-pointer ${
                        state.slogan === preset
                          ? 'bg-[#112545] text-white border-[#112545]'
                          : 'bg-white text-[#3D3A34] border-[#E4E0D8] hover:border-[#112545]'
                      }`}
                    >
                      « {preset} »
                    </button>
                  ))}
                </div>
              </div>

              <label className="block space-y-1.5 pt-1">
                <span className="text-xs font-medium text-[#3D3A34]">Phrase de présentation</span>
                <textarea
                  rows={3}
                  value={state.tagline}
                  onChange={(e) => onChange('tagline', e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-[#DCD7CD] rounded-lg focus:outline-none focus:border-[#112545] resize-none"
                />
              </label>
            </section>

            <hr className="border-[#E8E4DC]" />

            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-[#6B665D]">
                  Axes du projet ({state.pillars.length}/3)
                </h2>
                {state.pillars.length < 3 && (
                  <button
                    type="button"
                    onClick={handleAddPillar}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#112545] hover:underline cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Ajouter
                  </button>
                )}
              </div>

              <div className="space-y-4">
                {state.pillars.map((pillar) => (
                  <div key={pillar.id} className="space-y-2 pb-4 border-b border-[#E8E4DC] last:border-b-0 last:pb-0">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-[#B58B3E] tabular-nums">
                        Priorité {pillar.number}
                      </span>
                      {state.pillars.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemovePillar(pillar.id)}
                          className="text-[#787166] hover:text-[#8C2D2D] cursor-pointer"
                          aria-label={`Supprimer ${pillar.title}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      value={pillar.title}
                      onChange={(e) => handlePillarChange(pillar.id, 'title', e.target.value)}
                      placeholder="Titre de l’axe"
                      className="w-full px-3 py-1.5 text-sm font-medium bg-white border border-[#DCD7CD] rounded-lg focus:outline-none focus:border-[#112545]"
                    />
                    <textarea
                      rows={2}
                      value={pillar.summary}
                      onChange={(e) => handlePillarChange(pillar.id, 'summary', e.target.value)}
                      placeholder="Résumé court pour l’affiche"
                      className="w-full px-3 py-1.5 text-xs bg-white border border-[#DCD7CD] rounded-lg focus:outline-none focus:border-[#112545] resize-none"
                    />
                  </div>
                ))}
              </div>
            </section>

            <hr className="border-[#E8E4DC]" />

            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-[#6B665D]">
                  QR Code vers le programme
                </h2>
                <button
                  type="button"
                  onClick={onOpenProgramme}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#112545] hover:underline cursor-pointer"
                >
                  <ExternalLink className="w-3 h-3" />
                  Aperçu
                </button>
              </div>

              <div className="rounded-lg border border-[#E4E0D8] bg-white p-2.5 space-y-2">
                <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#6B665D]">
                  Liens cliquables
                </div>
                <a
                  href="#programme"
                  onClick={(e) => {
                    e.preventDefault();
                    onOpenProgramme();
                  }}
                  className="flex items-center justify-between gap-2 text-xs font-medium text-[#112545] hover:underline"
                >
                  <span>Voir tout le programme (page interactive)</span>
                  <ExternalLink className="w-3 h-3 shrink-0 text-[#B58B3E]" />
                </a>
                <a
                  href="/programme-prosmed.pdf"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-between gap-2 text-xs font-medium text-[#112545] hover:underline"
                >
                  <span>Ouvrir la brochure PDF (2 pages)</span>
                  <ExternalLink className="w-3 h-3 shrink-0 text-[#B58B3E]" />
                </a>
              </div>

              <p className="text-[11px] leading-relaxed text-[#59564E]">
                Le QR code et le bouton <strong>« Cliquez ici »</strong> ouvrent directement tout votre programme. Pour envoyer l’affiche sur WhatsApp ou par email avec le bouton vraiment cliquable, utilisez le bouton <strong>PDF cliquable</strong> au-dessus de l’affiche.
              </p>

              {(isUnreachableQrUrl(state.qrUrl) ||
                (typeof window !== 'undefined' &&
                  window.location.hostname.startsWith('ais-dev-') &&
                  state.qrUrl.includes('ais-pre-'))) && (
                <div className="rounded-lg border border-amber-300 bg-amber-50 p-2.5 space-y-1.5 text-[11px] leading-relaxed text-amber-950">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-700 mt-0.5" />
                    <div>
                      <strong>Adresse non publiée :</strong> entrez ci-dessous le nom de votre projet Vercel pour générer votre lien <strong>.vercel.app</strong> (après déploiement sur Vercel, le QR s’ouvrira sans erreur sur tous les téléphones).
                    </div>
                  </div>
                </div>
              )}

              {/* Quick .vercel.app domain helper */}
              <div className="rounded-lg border border-[#DCD7CD] bg-white p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-[#112545]">
                    Lien rapide Vercel (.vercel.app)
                  </span>
                  {state.qrUrl.includes('.vercel.app') && (
                    <span className="text-[10px] font-semibold text-emerald-700">
                      .vercel.app actif
                    </span>
                  )}
                </div>
                <div className="flex items-center rounded-lg border border-[#DCD7CD] bg-[#FAF9F6] overflow-hidden focus-within:border-[#112545]">
                  <input
                    ref={qrInputRef}
                    type="text"
                    value={vercelInput}
                    onChange={(e) => setVercelInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        const built = buildVercelProgrammeUrl(vercelInput, 'programme');
                        if (built) {
                          onChange('qrUrl', built);
                          onNotify(`QR code réglé sur ${built}`);
                        }
                      }
                    }}
                    placeholder="nom-de-votre-projet"
                    aria-label="Nom de votre projet Vercel"
                    className="flex-1 min-w-0 px-2.5 py-1.5 text-xs bg-white focus:outline-none"
                  />
                  <span className="px-2 py-1.5 text-[11px] font-medium text-[#5C5850] bg-[#EFECE5] border-l border-[#DCD7CD] whitespace-nowrap">
                    .vercel.app
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    disabled={!vercelInput.trim()}
                    onClick={() => {
                      const built = buildVercelProgrammeUrl(vercelInput, 'programme');
                      if (built) {
                        onChange('qrUrl', built);
                        onNotify('QR code réglé sur la page Programme (.vercel.app).');
                      }
                    }}
                    className="py-1.5 px-2 text-[11px] font-semibold text-white bg-[#112545] hover:bg-[#1A3561] disabled:opacity-45 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Page programme
                  </button>
                  <button
                    type="button"
                    disabled={!vercelInput.trim()}
                    onClick={() => {
                      const built = buildVercelProgrammeUrl(vercelInput, 'pdf');
                      if (built) {
                        onChange('qrUrl', built);
                        onNotify('QR code réglé sur le PDF (.vercel.app).');
                      }
                    }}
                    className="py-1.5 px-2 text-[11px] font-semibold text-[#112545] bg-[#FAF8F3] border border-[#DCD7CD] hover:border-[#112545] disabled:opacity-45 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                  >
                    PDF direct
                  </button>
                </div>
              </div>

              <label className="block space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[#3D3A34] flex items-center gap-1.5">
                    <QrCode className="w-3.5 h-3.5 text-[#6B665D]" />
                    Lien complet du QR code
                  </span>
                  <div className="flex items-center gap-2">
                    {typeof window !== 'undefined' && !window.location.hostname.startsWith('ais-dev-') && (
                      <button
                        type="button"
                        onClick={() => {
                          const progUrl = `${window.location.origin}/#programme`;
                          onChange('qrUrl', progUrl);
                          onNotify('QR code réglé sur la page complète du programme.');
                        }}
                        className="text-[11px] font-medium text-[#112545] hover:underline cursor-pointer"
                      >
                        Utiliser ce site
                      </button>
                    )}
                    {state.qrUrl && /^https?:\/\//.test(state.qrUrl.trim()) && (
                      <a
                        href={state.qrUrl.trim()}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[11px] font-medium text-[#B58B3E] hover:underline"
                      >
                        Tester
                      </a>
                    )}
                  </div>
                </div>
                <input
                  type="url"
                  value={state.qrUrl}
                  onChange={(e) => {
                    const next = e.target.value;
                    onChange('qrUrl', next);
                    const match = next.match(/^https?:\/\/([a-z0-9-]+)\.vercel\.app/i);
                    if (match) setVercelInput(match[1]);
                  }}
                  onBlur={(e) => {
                    const normalized = normalizeQrUrl(e.target.value);
                    if (normalized && normalized !== state.qrUrl) {
                      onChange('qrUrl', normalized);
                    }
                  }}
                  placeholder="https://mon-site.vercel.app/#programme"
                  className="w-full px-3 py-2 text-xs bg-white border border-[#DCD7CD] rounded-lg focus:outline-none focus:border-[#112545]"
                />
              </label>

              {typeof window !== 'undefined' && !window.location.hostname.endsWith('.vercel.app') && (
                <button
                  type="button"
                  disabled={savingPdfServer || generatingPdf}
                  onClick={async () => {
                    setSavingPdfServer(true);
                    try {
                      await saveProgrammePdfToServer(state);
                      onNotify('Brochure PDF (2 pages) mise à jour sur le serveur.');
                    } catch {
                      onNotify('Impossible d’enregistrer le PDF sur le serveur pour le moment.');
                    } finally {
                      setSavingPdfServer(false);
                    }
                  }}
                  className="w-full py-2 px-3 flex items-center justify-center gap-2 text-xs font-semibold text-white bg-[#112545] hover:bg-[#1A3561] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                >
                  <CloudUpload className="w-3.5 h-3.5" />
                  <span>
                    {savingPdfServer
                      ? 'Enregistrement…'
                      : 'Mettre à jour la brochure PDF sur le serveur'}
                  </span>
                </button>
              )}

              <button
                type="button"
                disabled={generatingPdf || savingPdfServer}
                onClick={async () => {
                  setGeneratingPdf(true);
                  try {
                    await downloadProgrammePdf(state);
                    onNotify('Programme PDF téléchargé sur votre appareil.');
                  } catch {
                    onNotify('Export PDF interrompu. Ouvrez Aperçu puis cliquez sur Imprimer.');
                  } finally {
                    setGeneratingPdf(false);
                  }
                }}
                className="w-full py-2 px-3 flex items-center justify-center gap-2 text-xs font-semibold text-[#112545] bg-white border border-[#DCD7CD] hover:border-[#112545] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
              >
                <FileDown className="w-3.5 h-3.5" />
                <span>{generatingPdf ? 'Génération du PDF…' : 'Télécharger la brochure PDF'}</span>
              </button>

              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-[#3D3A34]">Libellé sous QR</span>
                  <input
                    type="text"
                    value={state.qrLabel}
                    onChange={(e) => onChange('qrLabel', e.target.value)}
                    placeholder="Vide par défaut"
                    className="w-full px-3 py-1.5 text-xs bg-white border border-[#DCD7CD] rounded-lg focus:outline-none focus:border-[#112545]"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-[#3D3A34]">Date de vote</span>
                  <input
                    type="text"
                    value={state.electionDate}
                    onChange={(e) => onChange('electionDate', e.target.value)}
                    className="w-full px-3 py-1.5 text-xs bg-white border border-[#DCD7CD] rounded-lg focus:outline-none focus:border-[#112545]"
                  />
                </label>
              </div>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-[#3D3A34]">Appel au vote</span>
                <input
                  type="text"
                  value={state.voteCallout}
                  onChange={(e) => onChange('voteCallout', e.target.value)}
                  className="w-full px-3 py-1.5 text-sm bg-white border border-[#DCD7CD] rounded-lg focus:outline-none focus:border-[#112545]"
                />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-[#3D3A34]">Réseau social</span>
                  <input
                    type="text"
                    value={state.contactHandle}
                    onChange={(e) => onChange('contactHandle', e.target.value)}
                    className="w-full px-3 py-1.5 text-xs bg-white border border-[#DCD7CD] rounded-lg focus:outline-none focus:border-[#112545]"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-[#3D3A34]">Email</span>
                  <input
                    type="email"
                    value={state.contactEmail}
                    onChange={(e) => onChange('contactEmail', e.target.value)}
                    className="w-full px-3 py-1.5 text-xs bg-white border border-[#DCD7CD] rounded-lg focus:outline-none focus:border-[#112545]"
                  />
                </label>
              </div>
            </section>
          </>
        )}

        {/* ================= DESIGN ================= */}
        {activeTab === 'design' && (
          <>
            <section className="space-y-2.5">
              <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-[#6B665D]">
                Mise en page
              </h2>
              <div className="space-y-2">
                {TEMPLATES.map((tpl) => {
                  const active = state.template === tpl.id;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => onChange('template', tpl.id)}
                      className={`w-full text-left px-3.5 py-2.5 rounded-lg border transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#112545] text-white border-[#112545]'
                          : 'bg-white text-[#1C1A17] border-[#E4E0D8] hover:border-[#112545]'
                      }`}
                    >
                      <div className="text-sm font-semibold">{tpl.name}</div>
                      <div
                        className={`text-xs mt-0.5 ${active ? 'text-white/75' : 'text-[#6B665D]'}`}
                      >
                        {tpl.desc}
                      </div>
                    </button>
                  );
                })}
              </div>
              {state.template === 'gala' && (
                <div className="pt-2">{renderGalaPhotoControls()}</div>
              )}
            </section>

            <hr className="border-[#E8E4DC]" />

            <section className="space-y-2.5">
              <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-[#6B665D]">
                Format d’export
              </h2>
              <div className="grid grid-cols-3 gap-1 p-1 bg-[#EFECE5] rounded-lg">
                {(Object.keys(FORMAT_DIMENSIONS) as PosterFormat[]).map((fmt) => {
                  const active = state.format === fmt;
                  return (
                    <button
                      key={fmt}
                      type="button"
                      onClick={() => onChange('format', fmt)}
                      className={`py-2 px-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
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
              <p className="text-xs text-[#6B665D] leading-relaxed">
                {FORMAT_DIMENSIONS[state.format].printHint} ({FORMAT_DIMENSIONS[state.format].ratioLabel}).
              </p>
            </section>

            <hr className="border-[#E8E4DC]" />

            <section className="space-y-3">
              <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-[#6B665D]">
                Palette identitaire PROSMED
              </h2>
              <div className="space-y-2">
                {COLOR_PALETTES.map((palette) => {
                  const active = !state.useCustomColors && state.paletteId === palette.id;
                  return (
                    <button
                      key={palette.id}
                      type="button"
                      onClick={() =>
                        onUpdateState({
                          paletteId: palette.id,
                          customPrimary: palette.primary,
                          customAccent: palette.accent,
                          customSurface: palette.surface,
                          useCustomColors: false,
                        })
                      }
                      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                        active
                          ? 'bg-white border-[#112545] ring-1 ring-[#112545]/15'
                          : 'bg-white border-[#E4E0D8] hover:border-[#ABA59B]'
                      }`}
                    >
                      <div className="flex items-center -space-x-1 shrink-0">
                        <span
                          className="w-5 h-5 rounded-full border border-white"
                          style={{ backgroundColor: palette.primary }}
                        />
                        <span
                          className="w-5 h-5 rounded-full border border-white"
                          style={{ backgroundColor: palette.accent }}
                        />
                        <span
                          className="w-5 h-5 rounded-full border border-[#DCD7CD]"
                          style={{ backgroundColor: palette.surface }}
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[#1C1A17] truncate">
                          {palette.name}
                        </div>
                        <div className="text-[11px] text-[#6B665D] truncate">
                          {palette.subtitle}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Optional custom color override */}
              <div className="pt-2 space-y-2">
                <label className="flex items-center justify-between cursor-pointer">
                  <span className="text-xs font-medium text-[#3D3A34]">
                    Couleurs personnalisées
                  </span>
                  <input
                    type="checkbox"
                    checked={state.useCustomColors}
                    onChange={(e) => onChange('useCustomColors', e.target.checked)}
                    className="w-4 h-4 accent-[#112545]"
                  />
                </label>

                {state.useCustomColors && (
                  <div className="grid grid-cols-3 gap-2 pt-1">
                    <label className="space-y-1">
                      <span className="block text-[11px] text-[#6B665D]">Principale</span>
                      <input
                        type="color"
                        value={state.customPrimary}
                        onChange={(e) => onChange('customPrimary', e.target.value)}
                        className="w-full h-9 rounded border border-[#DCD7CD] cursor-pointer bg-white p-0.5"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="block text-[11px] text-[#6B665D]">Accent</span>
                      <input
                        type="color"
                        value={state.customAccent}
                        onChange={(e) => onChange('customAccent', e.target.value)}
                        className="w-full h-9 rounded border border-[#DCD7CD] cursor-pointer bg-white p-0.5"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="block text-[11px] text-[#6B665D]">Fond</span>
                      <input
                        type="color"
                        value={state.customSurface}
                        onChange={(e) => onChange('customSurface', e.target.value)}
                        className="w-full h-9 rounded border border-[#DCD7CD] cursor-pointer bg-white p-0.5"
                      />
                    </label>
                  </div>
                )}
              </div>
            </section>

            <hr className="border-[#E8E4DC]" />

            <section className="space-y-2.5">
              <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-[#6B665D]">
                Typographie
              </h2>
              <div className="space-y-2">
                {FONT_PAIRINGS.map((font) => {
                  const active = state.fontPairingId === font.id;
                  return (
                    <button
                      key={font.id}
                      type="button"
                      onClick={() => onChange('fontPairingId', font.id as FontPairingId)}
                      className={`w-full text-left px-3.5 py-2.5 rounded-lg border transition-colors cursor-pointer ${
                        active
                          ? 'bg-white border-[#112545] ring-1 ring-[#112545]/15'
                          : 'bg-white border-[#E4E0D8] hover:border-[#ABA59B]'
                      }`}
                    >
                      <div
                        className="text-base font-semibold text-[#131924]"
                        style={{ fontFamily: font.displayFamily }}
                      >
                        {font.displayLabel}
                      </div>
                      <div className="text-[11px] text-[#6B665D] mt-0.5">
                        Associé à {font.bodyLabel}
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          </>
        )}

        {/* ================= PROGRAMME ================= */}
        {activeTab === 'programme' && (
          <div className="space-y-5">
            <div className="space-y-1">
              <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-[#6B665D]">
                Contenu lié au QR Code
              </h2>
              <p className="text-xs text-[#6B665D] leading-relaxed">
                Personnalisez la page de programme détaillée et ajoutez une note vocale qui s’écoute directement après le scan du QR code.
              </p>
            </div>

            {/* Drag-and-drop & live mic voice note section */}
            <section className="space-y-3 pb-4 border-b border-[#E8E4DC]">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-[#6B665D]">
                  Note vocale de campagne
                </h3>
                {voiceNoteUrl && (
                  <button
                    type="button"
                    onClick={onRemoveVoiceNote}
                    className="inline-flex items-center gap-1 text-xs text-[#7D2E2E] hover:underline cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    Retirer
                  </button>
                )}
              </div>

              <input
                ref={audioInputRef}
                type="file"
                accept="audio/*,.m4a,.mp3,.wav,.ogg,.opus,.webm"
                className="hidden"
                onChange={(e) => {
                  handleAudioFile(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />

              {/* Drag and drop zone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDraggingAudio(true);
                }}
                onDragLeave={() => setIsDraggingAudio(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDraggingAudio(false);
                  handleAudioFile(e.dataTransfer.files?.[0]);
                }}
                onClick={() => audioInputRef.current?.click()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    audioInputRef.current?.click();
                  }
                }}
                className={`rounded-lg border border-dashed px-4 py-4 text-center transition-colors cursor-pointer ${
                  isDraggingAudio
                    ? 'border-[#112545] bg-[#112545]/5'
                    : 'border-[#CFC9BE] bg-white hover:border-[#112545]'
                }`}
              >
                <Upload className="w-4 h-4 mx-auto mb-1.5 text-[#5C5850]" />
                <div className="text-xs font-semibold text-[#131924]">
                  Glissez-déposez votre note vocale ici
                </div>
                <div className="text-[11px] text-[#6B665D] mt-0.5">
                  MP3, M4A, WAV, OGG ou vocal WhatsApp
                </div>
              </div>

              {/* Record straight from microphone */}
              <button
                type="button"
                onClick={isRecording ? handleStopRecording : handleStartRecording}
                className={`w-full py-2 px-3 flex items-center justify-center gap-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                  isRecording
                    ? 'bg-[#7D2E2E] text-white border-[#7D2E2E]'
                    : 'bg-white text-[#112545] border-[#DCD7CD] hover:border-[#112545]'
                }`}
              >
                {isRecording ? (
                  <>
                    <Square className="w-3.5 h-3.5 fill-current" />
                    <span className="tabular-nums">
                      Arrêter l’enregistrement ({Math.floor(recordingSeconds / 60)}:
                      {String(recordingSeconds % 60).padStart(2, '0')})
                    </span>
                  </>
                ) : (
                  <>
                    <Mic className="w-3.5 h-3.5" />
                    <span>Ou enregistrer avec le micro</span>
                  </>
                )}
              </button>

              {voiceNoteUrl && (
                <VoiceNotePlayer
                  audioUrl={voiceNoteUrl}
                  title={state.voiceNoteTitle}
                  fileName={voiceNoteFileName ?? undefined}
                  primaryColor={activePalette.primary}
                  accentColor={activePalette.accent}
                  compact
                />
              )}

              <label className="block space-y-1">
                <span className="text-xs font-medium text-[#3D3A34]">Titre de la note vocale</span>
                <input
                  type="text"
                  value={state.voiceNoteTitle}
                  onChange={(e) => onChange('voiceNoteTitle', e.target.value)}
                  className="w-full px-3 py-1.5 text-xs bg-white border border-[#DCD7CD] rounded-lg focus:outline-none focus:border-[#112545]"
                />
              </label>

              <p className="text-[11px] text-[#6B665D] leading-relaxed">
                La note vocale est intégrée dans votre page <strong>Programme</strong> (aperçu local sauvegardé dans ce navigateur). Pour un QR code imprimé lisible par tous, hébergez l’audio ou votre page puis collez le lien public dans l’onglet <strong>Message</strong>.
              </p>
            </section>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#3D3A34]">Vision générale</span>
              <textarea
                rows={4}
                value={state.visionStatement}
                onChange={(e) => onChange('visionStatement', e.target.value)}
                className="w-full px-3 py-2 text-xs leading-relaxed bg-white border border-[#DCD7CD] rounded-lg focus:outline-none focus:border-[#112545] resize-none"
              />
            </label>

            <div className="space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-[#6B665D]">
                Développement des axes
              </h3>
              {state.pillars.map((pillar) => (
                <label key={pillar.id} className="block space-y-1">
                  <span className="text-xs font-medium text-[#3D3A34]">
                    {pillar.number}. {pillar.title}
                  </span>
                  <textarea
                    rows={3}
                    value={pillar.details}
                    onChange={(e) => handlePillarChange(pillar.id, 'details', e.target.value)}
                    className="w-full px-3 py-2 text-xs leading-relaxed bg-white border border-[#DCD7CD] rounded-lg focus:outline-none focus:border-[#112545] resize-none"
                  />
                </label>
              ))}
            </div>

            <div className="space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-[#6B665D]">
                Objectifs concrets
              </h3>
              {state.roadmap.map((step) => (
                <div key={step.id} className="space-y-1.5 pb-3 border-b border-[#E8E4DC] last:border-b-0">
                  <div className="grid grid-cols-5 gap-2">
                    <input
                      type="text"
                      value={step.period}
                      onChange={(e) => handleRoadmapChange(step.id, 'period', e.target.value)}
                      className="col-span-2 px-2.5 py-1.5 text-xs bg-white border border-[#DCD7CD] rounded-lg focus:outline-none focus:border-[#112545]"
                    />
                    <input
                      type="text"
                      value={step.title}
                      onChange={(e) => handleRoadmapChange(step.id, 'title', e.target.value)}
                      className="col-span-3 px-2.5 py-1.5 text-xs font-medium bg-white border border-[#DCD7CD] rounded-lg focus:outline-none focus:border-[#112545]"
                    />
                  </div>
                  <textarea
                    rows={2}
                    value={step.action}
                    onChange={(e) => handleRoadmapChange(step.id, 'action', e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#DCD7CD] rounded-lg focus:outline-none focus:border-[#112545] resize-none"
                  />
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={onOpenProgramme}
              className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#112545] hover:bg-[#1A3561] rounded-lg transition-colors cursor-pointer"
            >
              Ouvrir le programme détaillé
            </button>
          </div>
        )}
      </div>
    </aside>
  );
};
