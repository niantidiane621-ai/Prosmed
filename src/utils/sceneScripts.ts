import type { CampaignState } from '../types/campaign';
import {
  GRATITUDE_LINES,
  POETIC_COUPLET_LINE_1,
  POETIC_COUPLET_LINE_2,
  TOP_CAMPAIGN_MOTTO,
} from '../data/presets';

export interface SceneScriptItem {
  id: string;
  title: string;
  hint: string;
  script: string;
}

export interface SceneVoiceEntry {
  url: string;
  blob: Blob;
  fileName: string;
  durationSec: number;
}

export type SceneVoiceMap = Record<string, SceneVoiceEntry>;

/**
 * Generates clean, dash-free French teleprompter scripts matching what is shown
 * on each video scene and Programme section.
 */
export function buildSceneScripts(state: CampaignState): SceneScriptItem[] {
  const pillarsText = state.pillars
    .slice(0, 3)
    .map((p) => `${p.title}. ${p.summary}`)
    .join(' ');

  return [
    {
      id: 'intro',
      title: 'Ouverture',
      hint: 'Lecture posée et solennelle',
      script: `${TOP_CAMPAIGN_MOTTO}. ${state.candidateSubtitle}. Candidat au poste de ${state.roleTitle}. ${POETIC_COUPLET_LINE_1} ${POETIC_COUPLET_LINE_2}`,
    },
    {
      id: 'candidate',
      title: 'Candidat & slogan',
      hint: 'Ton chaleureux et proche de la promo',
      script: `Je suis ${state.candidateName}. ${state.slogan} ${state.tagline}`,
    },
    {
      id: 'journey',
      title: 'Parcours & rencontres',
      hint: 'Ton inspiré, rythme fluide pendant les photos',
      script:
        'Derrière chaque photo se cache une histoire, une aventure, des leçons, de nouvelles rencontres et des pistes de collaboration. Des autorités aux forums internationaux, de l’innovation aux actions solidaires, chaque étape m’a préparé à mieux vous servir.',
    },
    {
      id: 'gratitude',
      title: 'Hommage à la promo',
      hint: 'Moment fort, prenez le temps de respirer',
      script: GRATITUDE_LINES.join(' '),
    },
    {
      id: 'pillars',
      title: '3 priorités',
      hint: 'Voix claire, posée et déterminée',
      script: `Trois axes concrets guideront notre action. ${pillarsText}`,
    },
    {
      id: 'cta',
      title: 'Vote & PDF',
      hint: 'Conclusion calme, sûre et rassembleuse',
      script: `${state.voteCallout}. ${state.electionDate}. Scannez le code pour ouvrir le programme détaillé en PDF. ${state.slogan}`,
    },
  ];
}

export function probeAudioDuration(url: string): Promise<number> {
  return new Promise((resolve) => {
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
}
