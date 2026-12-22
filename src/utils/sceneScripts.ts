import type { CampaignState } from '../types/campaign';
import {
  EXTERNAL_RELATIONS_VITRINE_QUOTE,
  GRATITUDE_LINES,
  JOURNEY_SLIDES,
  OBJECTIVES_CLOSING_SLOGAN,
  OPENING_106_SLIDES,
  PARTNERS_INTRO,
  POETIC_COUPLET_LINE_1,
  POETIC_COUPLET_LINE_2,
  TOP_CAMPAIGN_MOTTO,
} from '../data/presets';

export type VoiceOverPersonaId = 'Charon' | 'Fenrir' | 'Kore' | 'Zephyr';

export interface VoiceOverProfile {
  id: VoiceOverPersonaId;
  label: string;
  description: string;
}

export const VOICEOVER_PROFILES: VoiceOverProfile[] = [
  {
    id: 'Fenrir',
    label: 'Voix off dynamique (homme)',
    description: 'Chaleureuse, engagée et fédératrice',
  },
  {
    id: 'Charon',
    label: 'Voix off prestige (homme)',
    description: 'Timbre grave, posé et cinématographique',
  },
  {
    id: 'Kore',
    label: 'Voix off élégante (femme)',
    description: 'Claire, naturelle et lumineuse',
  },
  {
    id: 'Zephyr',
    label: 'Voix off narrative (femme)',
    description: 'Douce, posée et émouvante',
  },
];

export interface SceneScriptItem {
  id: string;
  title: string;
  hint: string;
  script: string;
  voiceStyle: string;
}

export interface SceneVoiceEntry {
  url: string;
  blob: Blob;
  fileName: string;
  durationSec: number;
}

export type SceneVoiceMap = Record<string, SceneVoiceEntry>;

/**
 * Generates natural, broadcast-ready French voice-over scripts and acting directions
 * matching every scene in the campaign video and Programme view.
 */
export function buildSceneScripts(state: CampaignState): SceneScriptItem[] {
  const pillarsText = state.pillars
    .slice(0, 3)
    .map((p, i) => `${i === 0 ? 'Premièrement' : i === 1 ? 'Deuxièmement' : 'Et enfin'}, ${p.title} : ${p.summary}`)
    .join(' ');

  const objectivesText = state.roadmap
    .slice(0, 3)
    .map((step) => `${step.title} : ${step.action}`)
    .join(' ');

  const partnersSummary = state.partnerTargets
    .slice(0, 7)
    .map((line) => line.replace(/\s*:\s*/g, ', '))
    .join('. ');

  return [
    {
      id: 'opening_106',
      title: 'Section d’ouverture · Discours & La 106',
      hint: `Votre discours d’ouverture calé sur les ${OPENING_106_SLIDES.length} photos + vidéo live « 106 ! »`,
      voiceStyle:
        'Voix off chaleureuse, fière et fédératrice qui célèbre la promotion 106 sur les photos avant de laisser vibrer le chœur live « 106 ! ».',
      script:
        'Voici notre promotion, la 106. Une famille soudée, lumineuse et fière, unie par les mêmes sourires, la même fraternité et la même ambition pour demain.',
    },
    {
      id: 'intro',
      title: 'Ouverture PROSMED',
      hint: 'Sceau PROSMED et devise de campagne',
      voiceStyle:
        'Voix off professionnelle française dynamique et charismatique : entrée captivante, chaleureuse, pleine de présence, respiration naturelle et diction parfaitement articulée.',
      script: `${TOP_CAMPAIGN_MOTTO}. ${state.candidateSubtitle}. Candidature à la présidence des Relations Extérieures. ${POETIC_COUPLET_LINE_1} ${POETIC_COUPLET_LINE_2}`,
    },
    {
      id: 'candidate',
      title: 'Candidat & vision',
      hint: 'Ton proche, convaincant et fédérateur',
      voiceStyle:
        'Voix off professionnelle française dynamique et sincère : ton humain, fédérateur, rythmé et inspirant, avec une conviction chaleureuse qui porte le message.',
      script: `${state.candidateName}, candidat au poste de ${state.roleTitle}. ${state.slogan} ${EXTERNAL_RELATIONS_VITRINE_QUOTE}`,
    },
    {
      id: 'journey',
      title: 'Parcours & rencontres',
      hint: `Narration vivante au fil des ${JOURNEY_SLIDES.length} photos`,
      voiceStyle:
        'Voix off professionnelle française vivante et rythmée : narration dynamique, fluide et enthousiaste qui accompagne un montage photo prestigieux avec de belles nuances d’intonation.',
      script:
        'Derrière chaque rencontre se cache une histoire, une aventure, des leçons et des portes qui s’ouvrent. Des autorités aux forums internationaux, de l’innovation aux actions solidaires auprès des enfants, chaque étape a forgé une expérience concrète pour servir notre promotion.',
    },
    {
      id: 'gratitude',
      title: 'Hommage à la promo',
      hint: 'Chaleur humaine et émotion sincère',
      voiceStyle:
        'Voix off professionnelle française profondément humaine et vibrante : rythme légèrement ralenti, chaleur sincère et émotion authentique qui monte en puissance sur les deux derniers vers.',
      script: GRATITUDE_LINES.join(' '),
    },
    {
      id: 'pillars',
      title: '3 priorités',
      hint: 'Voix claire, énergique et déterminée',
      voiceStyle:
        'Voix off professionnelle française dynamique et déterminée : diction nette, énergie positive et rythme assuré pour marquer chaque priorité avec clarté.',
      script: `Trois engagements concrets guideront notre action. ${pillarsText}`,
    },
    {
      id: 'objectives',
      title: 'Nos objectifs',
      hint: 'Ton concret, dynamique et rassurant',
      voiceStyle:
        'Voix off professionnelle française fédératrice et dynamique : rythme précis, ton optimiste et mobilisateur, avec une belle emphase sur le slogan final.',
      script: `Des objectifs clairs et réalisables pour la 106. ${objectivesText} ${OBJECTIVES_CLOSING_SLOGAN}`,
    },
    {
      id: 'partners',
      title: 'Partenaires sollicités',
      hint: 'Rythme fluide, dynamique et crédible',
      voiceStyle:
        'Voix off professionnelle française fluide, dynamique et crédible : articulation naturelle et vivante sur chaque partenaire, banque et laboratoire.',
      script: `${PARTNERS_INTRO} ${partnersSummary}.`,
    },
    {
      id: 'cta',
      title: 'Vote & Programme',
      hint: 'Conclusion forte, lumineuse et rassembleuse',
      voiceStyle:
        'Voix off professionnelle française de clôture : dynamique, lumineuse, rassembleuse et mémorable, avec un final chaleureux et assuré sur le slogan.',
      script: `${state.voteCallout}. Rendez-vous pour les ${state.electionDate.replace('·', 'le')}. Scannez le QR code pour découvrir tout le programme interactif. ${state.slogan}`,
    },
  ];
}

/**
 * Synthesizes a natural human French voice-over WAV clip via the server-side Gemini TTS route.
 */
export async function synthesizeVoiceOverClip(params: {
  text: string;
  voice: VoiceOverPersonaId;
  style?: string;
  signal?: AbortSignal;
}): Promise<Blob> {
  const { signal, ...payload } = params;
  const resp = await fetch('/api/voiceover/synthesize', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  });

  if (!resp.ok) {
    let message = 'Impossible de générer la voix off pour le moment.';
    try {
      const data = (await resp.json()) as { error?: string };
      if (data?.error) message = data.error;
    } catch {
      // ignore JSON parse error
    }
    throw new Error(message);
  }

  return await resp.blob();
}

/**
 * Reliably determines audio clip duration, including MediaRecorder WebM blobs
 * whose HTMLAudioElement metadata reports Infinity in Chromium.
 */
export async function probeAudioDuration(
  url: string,
  blob?: Blob,
  fallbackDurationSec?: number
): Promise<number> {
  if (typeof AudioContext !== 'undefined') {
    try {
      const arrayBuffer = blob ? await blob.arrayBuffer() : await (await fetch(url)).arrayBuffer();
      const ctx = new AudioContext();
      try {
        const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
        if (Number.isFinite(decoded.duration) && decoded.duration > 0) {
          return decoded.duration;
        }
      } finally {
        await ctx.close().catch(() => {});
      }
    } catch {
      // Fall through to HTMLAudioElement probe
    }
  }

  const metaDur = await new Promise<number>((resolve) => {
    const audio = new Audio();
    audio.preload = 'metadata';
    const done = (val: number) => {
      audio.removeEventListener('loadedmetadata', onMeta);
      audio.removeEventListener('error', onErr);
      resolve(Number.isFinite(val) && val > 0 ? val : 0);
    };
    const onMeta = () => done(audio.duration);
    const onErr = () => done(0);
    audio.addEventListener('loadedmetadata', onMeta);
    audio.addEventListener('error', onErr);
    audio.src = url;
  });

  if (metaDur > 0) return metaDur;
  return fallbackDurationSec && fallbackDurationSec > 0 ? fallbackDurationSec : 0;
}
