import React, { useState } from 'react';
import { ArrowLeft, Printer, Mail, FileDown, ExternalLink, Copy, Check } from 'lucide-react';
import type { CampaignState } from '../types/campaign';
import {
  EXTERNAL_RELATIONS_VITRINE_QUOTE,
  FACULTY_COURTYARD_URL,
  GRATITUDE_KICKER,
  GRATITUDE_LINES,
  GRATITUDE_TITLE,
  JOURNEY_SLIDES,
  OBJECTIVES_CLOSING_SLOGAN,
  PARTNERS_INTRO,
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
  onBackToEditor: () => void;
  voiceNoteUrl?: string | null;
  voiceNoteFileName?: string | null;
  sceneVoices: SceneVoiceMap;
  onSaveSceneVoice: (sceneId: string, blob: Blob, fileName: string) => void;
  onRemoveSceneVoice: (sceneId: string) => void;
  onNotify: (msg: string) => void;
}

export const ProgrammeView: React.FC<ProgrammeViewProps> = ({
  state,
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

  const shareWebUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/#programme`
      : '/#programme';
  const pdfUrl = '/programme-prosmed.pdf';

  const handleCopyWebLink = async () => {
    try {
      await navigator.clipboard.writeText(shareWebUrl);
      setCopiedLink(true);
      onNotify('Lien cliquable du programme copié.');
      window.setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      onNotify('Copiez le lien affiché sous la section contacts.');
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

  return (
    <div
      className="min-h-[calc(100vh-65px)]"
      style={{
        backgroundColor: palette.surface,
        color: palette.ink,
        fontFamily: font.bodyFamily,
      }}
    >
      {/* Top utility strip */}
      <div className="max-w-5xl mx-auto px-6 py-5 flex flex-wrap items-center justify-between gap-4 border-b border-black/10 no-print">
        <button
          type="button"
          onClick={onBackToEditor}
          className="inline-flex items-center gap-2 text-sm font-medium hover:opacity-75 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
          style={{ color: palette.primary }}
        >
          <ArrowLeft className="w-4 h-4" />
          Retour à l’affiche
        </button>
        <div className="flex flex-wrap items-center gap-2.5">
          <a
            href={pdfUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg border whitespace-nowrap shrink-0 transition-opacity hover:opacity-80"
            style={{ borderColor: `${palette.accent}99`, color: palette.primary, backgroundColor: '#FFFFFF' }}
          >
            <ExternalLink className="w-3.5 h-3.5" style={{ color: palette.accent }} />
            Ouvrir le PDF
          </a>
          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={generatingPdf}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white rounded-lg whitespace-nowrap shrink-0 transition-opacity hover:opacity-90 disabled:opacity-60 cursor-pointer"
            style={{ backgroundColor: palette.primary }}
          >
            <FileDown className="w-3.5 h-3.5" />
            {generatingPdf ? 'Création PDF…' : 'Télécharger le PDF'}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg border whitespace-nowrap shrink-0 transition-opacity hover:opacity-80 cursor-pointer"
            style={{ borderColor: `${palette.primary}40`, color: palette.primary }}
          >
            <Printer className="w-3.5 h-3.5" />
            Imprimer
          </button>
        </div>
      </div>

      {/* Hero Banner with Real FMPOS UCAD Dakar Facade */}
      <section className="relative w-full h-[320px] md:h-[380px] overflow-hidden bg-[#0D1C34]">
        <img
          src={FACULTY_COURTYARD_URL}
          alt="Façade de la Faculté de Médecine, de Pharmacie et d’Odontologie (FMPOS) de l’UCAD à Dakar"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover object-[18%_35%] md:object-[center_35%]"
          style={{ filter: 'contrast(1.04) saturate(1.05)' }}
        />
        <div
          className="absolute inset-0"
          style={{
            background: `linear-gradient(to top, ${palette.darkCanvas}F0 0%, ${palette.darkCanvas}A6 38%, ${palette.darkCanvas}33 72%, ${palette.darkCanvas}1F 100%)`,
          }}
        />
        <div className="absolute inset-0 max-w-5xl mx-auto px-6 flex flex-col justify-end pb-10">
          <div className="flex items-center gap-3 mb-4">
            <ProsmedEmblem
              logoUrl={state.logoUrl}
              primaryColor={palette.primary}
              accentColor={palette.accent}
              size={44}
              inverted
            />
            <span className="text-xs font-semibold uppercase tracking-[0.2em] text-white/85">
              {TOP_CAMPAIGN_MOTTO} · {state.associationName}
            </span>
          </div>
          <h1
            className="text-3xl md:text-5xl font-semibold text-white leading-tight max-w-3xl"
            style={{ fontFamily: font.displayFamily, textWrap: 'balance' }}
          >
            {state.candidateName} · {state.roleTitle}
          </h1>
        </div>
      </section>

      {/* Main Editorial Content */}
      <main className="max-w-5xl mx-auto px-6 py-12 space-y-14">
        {/* Pull quote + Vision with Solo Portrait */}
        <section className="grid grid-cols-1 md:grid-cols-12 gap-8 items-center pb-12 border-b border-black/10">
          <div className="md:col-span-4">
            <div
              className="aspect-[3/4] w-full max-w-[260px] overflow-hidden rounded-sm border"
              style={{ borderColor: `${palette.accent}80` }}
            >
              <img
                src={state.photoUrl}
                alt={`Portrait de ${state.candidateName}`}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
                style={{
                  objectPosition: `${state.photoOffsetX}% ${state.photoOffsetY}%`,
                  transform: `scale(${state.photoScale})`,
                  transformOrigin: `${state.photoOffsetX}% ${state.photoOffsetY}%`,
                  filter: state.photoGrayscale ? 'grayscale(100%) contrast(1.06)' : undefined,
                }}
              />
            </div>
          </div>
          <div className="md:col-span-8 space-y-5">
            <p
              className="text-2xl md:text-3xl italic font-medium leading-snug"
              style={{
                fontFamily: font.displayFamily,
                color: palette.primary,
                textWrap: 'balance',
              }}
            >
              « {state.slogan} »
            </p>
            <div>
              <h2
                className="text-xs font-semibold uppercase tracking-[0.16em] mb-2"
                style={{ color: palette.accent }}
              >
                01. Notre vision
              </h2>
              <p className="text-base leading-[1.82] max-w-prose opacity-90 whitespace-pre-line">
                {state.visionStatement}
              </p>
              <blockquote
                className="mt-5 max-w-prose border-l-4 pl-4 py-3 pr-4 rounded-r-sm bg-white/80 shadow-[0_1px_2px_rgba(17,37,69,0.04)]"
                style={{ borderColor: palette.accent }}
              >
                <span
                  className="block text-[10px] font-semibold uppercase tracking-[0.16em] mb-1"
                  style={{ color: palette.accent }}
                >
                  Notre responsabilité
                </span>
                <p
                  className="text-base md:text-lg italic font-medium leading-snug"
                  style={{ fontFamily: font.displayFamily, color: palette.primary }}
                >
                  « {EXTERNAL_RELATIONS_VITRINE_QUOTE} »
                </p>
              </blockquote>
              <p className="text-xs mt-3 text-[#6B665D]">
                {state.candidateSubtitle} · {state.electionDate}
              </p>
              <div className="pt-4">
                <SceneVoiceBar
                  sceneId="candidate"
                  label="Lire la présentation"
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
          </div>
        </section>

        {/* Voice Note Player Section */}
        {voiceNoteUrl && (
          <section className="space-y-4 pb-12 border-b border-black/10">
            <div>
              <h2
                className="text-xs font-semibold uppercase tracking-[0.16em] mb-1.5"
                style={{ color: palette.accent }}
              >
                À écouter
              </h2>
              <h3
                className="text-2xl font-semibold"
                style={{ fontFamily: font.displayFamily, color: palette.primary }}
              >
                Le mot de {state.candidateName}
              </h3>
            </div>
            <VoiceNotePlayer
              audioUrl={voiceNoteUrl}
              title={state.voiceNoteTitle}
              subtitle={state.voiceNoteSubtitle}
              fileName={voiceNoteFileName ?? undefined}
              primaryColor={palette.primary}
              accentColor={palette.accent}
            />
          </section>
        )}

        {/* Heartfelt Gratitude & Restitution Card */}
        <section
          className="rounded-sm px-6 py-10 md:px-12 md:py-14 text-center space-y-5 relative overflow-hidden"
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
              size={68}
              inverted
            />
          </div>
          <div
            className="text-xs font-semibold uppercase tracking-[0.2em]"
            style={{ color: palette.accent }}
          >
            {GRATITUDE_KICKER}
          </div>
          <h2
            className="text-2xl md:text-4xl font-semibold text-white"
            style={{ fontFamily: font.displayFamily }}
          >
            {GRATITUDE_TITLE}
          </h2>
          <div
            className="w-24 h-px mx-auto"
            style={{ backgroundColor: palette.accent }}
          />
          <div
            className="max-w-2xl mx-auto space-y-2 text-base md:text-lg italic leading-relaxed"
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
          <div className="pt-3 flex justify-center">
            <SceneVoiceBar
              sceneId="gratitude"
              label="Lire cet hommage"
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
        </section>

        {/* Journey Photo Stories Gallery */}
        <section className="space-y-8 pb-12 border-b border-black/10">
          <div>
            <h2
              className="text-xs font-semibold uppercase tracking-[0.16em] mb-2"
              style={{ color: palette.accent }}
            >
              Parcours & rencontres
            </h2>
            <h3
              className="text-2xl md:text-3xl font-semibold"
              style={{ fontFamily: font.displayFamily, color: palette.primary }}
            >
              Derrière chaque photo, une histoire et une leçon
            </h3>
            <p className="text-sm text-[#5C5850] mt-2 max-w-2xl leading-relaxed">
              Rencontres institutionnelles, forums internationaux, innovation et actions solidaires : autant d’expériences et de pistes de collaboration mises aujourd’hui au service de la promotion 106.
            </p>
            <div className="pt-4">
              <SceneVoiceBar
                sceneId="journey"
                label="Lire le récit du parcours"
                entry={sceneVoices.journey}
                primaryColor={palette.primary}
                accentColor={palette.accent}
                readOnly
                onSave={onSaveSceneVoice}
                onRemove={onRemoveSceneVoice}
                onNotify={onNotify}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {JOURNEY_SLIDES.filter((slide) =>
              slide.isSecondarySlot ? state.showSecondaryPhoto && Boolean(state.secondaryPhotoUrl) : true
            ).map((slide, idx) => {
              const imgSrc = slide.isSecondarySlot ? state.secondaryPhotoUrl : slide.src;
              const objPosY = slide.isSecondarySlot ? state.secondaryPhotoOffsetY : slide.offsetY;
              const storyText = slide.isSecondarySlot
                ? state.secondaryPhotoCaption || slide.story
                : slide.story;

              return (
                <article
                  key={slide.id}
                  className="bg-white border border-black/10 rounded-sm overflow-hidden flex flex-col"
                >
                  <div className="aspect-[4/5] w-full overflow-hidden bg-[#ECE8E0] relative">
                    <img
                      src={imgSrc}
                      alt={slide.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                      style={{
                        objectPosition: `${slide.offsetX}% ${objPosY}%`,
                        filter: state.photoGrayscale ? 'grayscale(100%) contrast(1.06)' : undefined,
                      }}
                    />
                    <span
                      className="absolute top-3 left-3 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-white"
                      style={{ backgroundColor: `${palette.darkCanvas}CC` }}
                    >
                      {String(idx + 1).padStart(2, '0')} · {slide.chapter}
                    </span>
                  </div>
                  <div className="p-4 flex-1 flex flex-col justify-between space-y-2.5">
                    <div className="space-y-1.5">
                      <h4
                        className="text-base font-semibold leading-snug"
                        style={{ fontFamily: font.displayFamily, color: palette.primary }}
                      >
                        {slide.title}
                      </h4>
                      <p className="text-xs text-[#4A4640] leading-relaxed">
                        {storyText}
                      </p>
                    </div>
                    <p
                      className="text-xs italic font-medium pt-2 border-t border-black/5"
                      style={{ color: palette.accent, fontFamily: font.displayFamily }}
                    >
                      {slide.lesson}
                    </p>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        {/* Detailed Pillars */}
        <section className="space-y-8 pb-12 border-b border-black/10">
          <div>
            <h2
              className="text-xs font-semibold uppercase tracking-[0.16em] mb-2"
              style={{ color: palette.accent }}
            >
              02. Engagements prioritaires
            </h2>
            <h3
              className="text-2xl md:text-3xl font-semibold"
              style={{ fontFamily: font.displayFamily, color: palette.primary }}
            >
              Trois piliers pour une fin de promo mémorable
            </h3>
            <div className="pt-4">
              <SceneVoiceBar
                sceneId="pillars"
                label="Lire les engagements"
                entry={sceneVoices.pillars}
                primaryColor={palette.primary}
                accentColor={palette.accent}
                readOnly
                onSave={onSaveSceneVoice}
                onRemove={onRemoveSceneVoice}
                onNotify={onNotify}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {state.pillars.map((pillar) => (
              <article key={pillar.id} className="space-y-3">
                <div
                  className="text-3xl font-semibold tabular-nums"
                  style={{ fontFamily: font.displayFamily, color: palette.accent }}
                >
                  {pillar.number}
                </div>
                <h4
                  className="text-lg font-semibold leading-snug"
                  style={{ color: palette.primary }}
                >
                  {pillar.title}
                </h4>
                <p className="text-sm font-medium opacity-90 leading-relaxed">
                  {pillar.summary}
                </p>
                <p className="text-sm text-[#5C5850] leading-relaxed">
                  {pillar.details}
                </p>
              </article>
            ))}
          </div>
        </section>

        {/* 100-Day Roadmap & Partner Targets */}
        <section className="grid grid-cols-1 md:grid-cols-12 gap-10 items-start">
          <div className="md:col-span-7 space-y-6">
            <div>
              <h2
                className="text-xs font-semibold uppercase tracking-[0.16em] mb-2"
                style={{ color: palette.accent }}
              >
                03. Nos objectifs
              </h2>
              <h3
                className="text-2xl font-semibold"
                style={{ fontFamily: font.displayFamily, color: palette.primary }}
              >
                Des objectifs concrets et réalisables
              </h3>
            </div>

            <div className="divide-y divide-black/10">
              {state.roadmap.map((step) => (
                <div key={step.id} className="py-5 first:pt-2 grid grid-cols-1 sm:grid-cols-12 gap-3">
                  <div
                    className="sm:col-span-3 text-xs font-semibold uppercase tracking-[0.1em] tabular-nums pt-0.5"
                    style={{ color: palette.accent }}
                  >
                    {step.period}
                  </div>
                  <div className="sm:col-span-9 space-y-1">
                    <div
                      className="text-base font-semibold"
                      style={{ color: palette.primary }}
                    >
                      {step.title}
                    </div>
                    <p className="text-sm text-[#5C5850] leading-relaxed">
                      {step.action}
                    </p>
                  </div>
                </div>
              ))}
            </div>

            <p
              className="pt-3 text-base md:text-lg italic font-semibold leading-snug border-t"
              style={{
                fontFamily: font.displayFamily,
                color: palette.primary,
                borderColor: `${palette.accent}66`,
              }}
            >
              « {OBJECTIVES_CLOSING_SLOGAN} »
            </p>
          </div>

          <div className="md:col-span-5 space-y-5">
            <div>
              <h2
                className="text-xs font-semibold uppercase tracking-[0.16em] mb-2"
                style={{ color: palette.accent }}
              >
                04. Écosystème ciblé
              </h2>
              <h3
                className="text-2xl font-semibold"
                style={{ fontFamily: font.displayFamily, color: palette.primary }}
              >
                Partenaires sollicités
              </h3>
              <p
                className="text-sm italic font-medium mt-2 leading-relaxed"
                style={{ fontFamily: font.displayFamily, color: palette.primary }}
              >
                {PARTNERS_INTRO}
              </p>
            </div>

            <ul className="divide-y divide-black/10 border-t border-b border-black/10">
              {state.partnerTargets.map((target) => (
                <li key={target} className="py-3 text-sm font-medium leading-relaxed opacity-90">
                  {target}
                </li>
              ))}
            </ul>

            <div className="pt-4 space-y-3">
              <div className="space-y-1.5">
                <div className="text-xs uppercase tracking-[0.14em] text-[#6B665D]">
                  Accès direct au programme
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={pdfUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-md text-white transition-opacity hover:opacity-90"
                    style={{ backgroundColor: palette.primary }}
                  >
                    <FileDown className="w-3.5 h-3.5" />
                    Ouvrir le PDF
                  </a>
                  <button
                    type="button"
                    onClick={handleCopyWebLink}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-md border transition-opacity hover:opacity-80 cursor-pointer"
                    style={{ borderColor: `${palette.primary}33`, color: palette.primary, backgroundColor: '#FFFFFF' }}
                  >
                    {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedLink ? 'Lien copié' : 'Copier le lien'}
                  </button>
                </div>
                <a
                  href={shareWebUrl}
                  className="block text-xs underline break-all opacity-80 hover:opacity-100"
                  style={{ color: palette.primary }}
                >
                  {shareWebUrl}
                </a>
              </div>

              <div className="pt-2 space-y-1.5 border-t border-black/10">
                <div className="text-xs uppercase tracking-[0.14em] text-[#6B665D]">
                  Échanger avec la campagne
                </div>
                <div className="flex items-center gap-2 text-sm font-medium" style={{ color: palette.primary }}>
                  <Mail className="w-4 h-4 shrink-0" />
                  <span>{state.contactEmail}</span>
                </div>
                <div className="text-sm text-[#5C5850]">{state.contactHandle}</div>
              </div>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
};
