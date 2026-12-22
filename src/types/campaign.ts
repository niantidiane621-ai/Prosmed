export type PosterTemplate = 'editorial' | 'moderne' | 'gala';

export type PosterFormat = 'portrait' | 'square' | 'story';

export type PhotoShape = 'arch' | 'circle' | 'rect';

export type FontPairingId = 'playfair-jakarta' | 'fraunces-dm' | 'cormorant-manrope';

export type StudioView = 'editor' | 'models' | 'video' | 'programme' | 'messages' | 'preview';

export interface PaletteConfig {
  id: string;
  name: string;
  subtitle: string;
  primary: string;
  accent: string;
  surface: string;
  surfaceAlt: string;
  ink: string;
  muted: string;
  darkCanvas: string;
  darkInk: string;
}

export interface FontPairing {
  id: FontPairingId;
  name: string;
  displayLabel: string;
  bodyLabel: string;
  displayFamily: string;
  bodyFamily: string;
}

export interface ProjectPillar {
  id: string;
  number: string;
  title: string;
  summary: string;
  details: string;
}

export interface RoadmapStep {
  id: string;
  period: string;
  title: string;
  action: string;
}

export interface JourneySlide {
  id: string;
  src: string;
  chapter: string;
  title: string;
  story: string;
  lesson: string;
  offsetX: number;
  offsetY: number;
  zoom: number;
  isSecondarySlot?: boolean;
}

export interface OpeningSlide {
  id: string;
  src: string;
  badge: string;
  caption: string;
  offsetX: number;
  offsetY: number;
  zoom: number;
}

export interface CampaignState {
  associationName: string;
  promoLabel: string;
  roleTitle: string;
  candidateName: string;
  candidateSubtitle: string;
  slogan: string;
  tagline: string;
  voteCallout: string;
  electionDate: string;
  contactHandle: string;
  contactEmail: string;
  qrUrl: string;
  qrLabel: string;
  qrCaption: string;
  photoUrl: string;
  photoScale: number;
  photoOffsetX: number;
  photoOffsetY: number;
  photoShape: PhotoShape;
  photoGrayscale: boolean;
  secondaryPhotoUrl: string;
  showSecondaryPhoto: boolean;
  secondaryPhotoCaption: string;
  secondaryPhotoOffsetY: number;
  galaPhotoScale: number;
  showForegroundPhoto?: boolean;
  galaBgPhotoUrl: string;
  showGalaBgPhoto: boolean;
  galaBgOpacity: number;
  galaBgBlur: number;
  galaBgOffsetY: number;
  galaBgGrayscale: boolean;
  voiceNoteTitle: string;
  voiceNoteSubtitle: string;
  logoUrl: string | null;
  template: PosterTemplate;
  format: PosterFormat;
  paletteId: string;
  customPrimary: string;
  customAccent: string;
  customSurface: string;
  useCustomColors: boolean;
  fontPairingId: FontPairingId;
  pillars: ProjectPillar[];
  visionStatement: string;
  partnerTargets: string[];
  roadmap: RoadmapStep[];
}
