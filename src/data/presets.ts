import type {
  CampaignState,
  FontPairing,
  JourneySlide,
  OpeningSlide,
  PaletteConfig,
  PosterFormat,
} from '../types/campaign';

export const DEFAULT_PORTRAIT_URL = '/assets/aistudio/IMG_5823_1364bac3.jpeg';
export const DEFAULT_AUTHORITIES_PHOTO_URL = '/assets/aistudio/IMG_1384_4492de16.jpeg';
export const FACULTY_COURTYARD_URL = '/assets/fmpos_facade.png';
export const DEFAULT_GALA_BG_PHOTO_URL = '/assets/aistudio/IMG_1098_nettete_hd.jpg';

export const GALA_BG_PRESETS: { id: string; label: string; url: string }[] = [
  { id: 'galien', label: 'Forum Galien', url: '/assets/aistudio/IMG_1098_nettete_hd.jpg' },
  { id: 'portfolio', label: 'Dossiers en main', url: '/assets/aistudio/264A0192_dde74526.jpeg' },
  { id: 'wic', label: 'Forum WIC', url: '/assets/aistudio/IMG_1558_7896aa4a.jpeg' },
  { id: 'authorities', label: 'Autorités', url: DEFAULT_AUTHORITIES_PHOTO_URL },
  { id: 'horizon', label: 'Horizon', url: '/assets/aistudio/IMG_6196_3da5876b.jpeg' },
  { id: 'fmpos', label: 'Façade FMPOS', url: FACULTY_COURTYARD_URL },
];

export const TOP_CAMPAIGN_MOTTO = 'La plus belle page de notre promo';

export const PARTNERS_INTRO =
  'Les pistes sont déjà là et les premiers contacts sont prêts à être activés dès le premier jour.';

export const OBJECTIVES_CLOSING_SLOGAN =
  'Seul, on ne peut rien. Ensemble, nous pouvons tout accomplir.';

export const EXTERNAL_RELATIONS_VITRINE_QUOTE =
  'Les relations extérieures sont la vitrine de la PROSMED, notre image vers l’extérieur. Nous avons donc la lourde responsabilité de bien la choisir.';

export const PUBLIC_PROGRAMME_URL = 'https://prosmed.vercel.app/promo-106';

export function isPrivatePreviewHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return (
    lower.startsWith('ais-dev-') ||
    lower === 'localhost' ||
    lower === '127.0.0.1' ||
    lower === '0.0.0.0'
  );
}

export function normalizeQrUrl(raw: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+([/:?#].*)?$/i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return trimmed;
}

export function isUnreachableQrUrl(url: string): boolean {
  const normalized = normalizeQrUrl(url);
  if (!normalized) return true;
  try {
    const parsed = new URL(normalized);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return true;
    const host = parsed.hostname.toLowerCase();
    if (host.includes('prosmed-programme.org')) return true;
    if (isPrivatePreviewHost(host) || host.startsWith('ais-pre-')) return true;
    return false;
  } catch {
    return true;
  }
}

export function ensureInteractiveProgrammeUrl(raw: string): string {
  const normalized = normalizeQrUrl(raw);
  if (!normalized) return '';
  try {
    const parsed = new URL(normalized);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return normalized;
    }
    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    const isRootOrPdfOrHashProgramme =
      cleanPath === '' ||
      cleanPath === '/index.html' ||
      cleanPath.endsWith('/programme-prosmed.pdf') ||
      cleanPath.endsWith('/programme') ||
      cleanPath.endsWith('/programme-106') ||
      cleanPath.endsWith('/promo-106') ||
      parsed.hash.toLowerCase() === '#programme';

    if (isRootOrPdfOrHashProgramme) {
      return `${parsed.origin}/promo-106`;
    }
    return normalized;
  } catch {
    return normalized;
  }
}

export function buildVercelProgrammeUrl(
  rawInput: string,
  target: 'programme' | 'pdf' = 'programme'
): string {
  const cleaned = (rawInput || '').trim();
  if (!cleaned) return '';
  const suffix = target === 'pdf' ? '/programme-prosmed.pdf' : '/promo-106';
  // Extract subdomain / host cleanly whether user typed "mon-site", "mon-site.vercel.app", or full URL
  let host = cleaned
    .replace(/^https?:\/\//i, '')
    .split(/[/?#]/)[0]
    .trim()
    .toLowerCase();
  if (!host) return '';
  if (host.endsWith('.vercel.app')) {
    return `https://${host}${suffix}`;
  }
  const slug = host.replace(/[^a-z0-9-]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
  if (!slug) return '';
  return `https://${slug}.vercel.app${suffix}`;
}

export function getSafeProgrammeFallbackUrl(): string {
  const configuredPublic =
    typeof import.meta !== 'undefined'
      ? (import.meta.env?.VITE_PUBLIC_SITE_URL as string | undefined)?.trim()
      : undefined;
  if (configuredPublic) {
    const interactive = ensureInteractiveProgrammeUrl(configuredPublic);
    if (interactive && !isUnreachableQrUrl(interactive)) return interactive;
  }
  if (
    typeof window !== 'undefined' &&
    window.location.origin &&
    !isPrivatePreviewHost(window.location.hostname) &&
    !window.location.hostname.toLowerCase().startsWith('ais-pre-')
  ) {
    return `${window.location.origin}/promo-106`;
  }
  return PUBLIC_PROGRAMME_URL;
}

export function resolveEffectiveQrUrl(raw: string | undefined): string {
  const interactive = ensureInteractiveProgrammeUrl(raw || '');
  if (interactive && !isUnreachableQrUrl(interactive)) {
    try {
      const parsed = new URL(interactive);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return interactive;
      }
    } catch {
      // fall through to safe fallback
    }
  }
  return getSafeProgrammeFallbackUrl();
}

export function deriveSharedProgrammeUrl(): string {
  return getSafeProgrammeFallbackUrl();
}

export const FORMAT_DIMENSIONS: Record<
  PosterFormat,
  { width: number; height: number; label: string; ratioLabel: string; printHint: string }
> = {
  portrait: {
    width: 600,
    height: 848,
    label: 'Affiche A4 / A3',
    ratioLabel: '210 × 297 mm',
    printHint: 'Idéal pour l’affichage amphithéâtre et hall de faculté',
  },
  square: {
    width: 700,
    height: 700,
    label: 'Carré 1:1',
    ratioLabel: '1080 × 1080 px',
    printHint: 'Optimisé pour les publications Instagram et LinkedIn',
  },
  story: {
    width: 520,
    height: 924,
    label: 'Story 9:16',
    ratioLabel: '1080 × 1920 px',
    printHint: 'Format plein écran pour WhatsApp et Instagram Stories',
  },
};

export const COLOR_PALETTES: PaletteConfig[] = [
  {
    id: 'royal-gold',
    name: 'Bleu Royal & Or',
    subtitle: 'Institutionnel · Élégance & prestige',
    primary: '#112545',
    accent: '#B58B3E',
    surface: '#FAF8F3',
    surfaceAlt: '#EFECE3',
    ink: '#131924',
    muted: '#555E6C',
    darkCanvas: '#0D1C34',
    darkInk: '#F7F4EC',
  },
  {
    id: 'beige-espresso',
    name: 'Beige Sable & Espresso',
    subtitle: 'Naturel · Lin beige & brun profond',
    primary: '#5C4634',
    accent: '#9E7E57',
    surface: '#EFE7DA',
    surfaceAlt: '#E4D8C5',
    ink: '#2A211A',
    muted: '#6A5949',
    darkCanvas: '#3E2F23',
    darkInk: '#F5EFE5',
  },
  {
    id: 'sable-taupe',
    name: 'Lin Clair & Taupe Profond',
    subtitle: 'Éditorial · Douceur & rigueur calme',
    primary: '#3C352E',
    accent: '#A88B67',
    surface: '#F2ECE2',
    surfaceAlt: '#E6DDD0',
    ink: '#221E1A',
    muted: '#635A50',
    darkCanvas: '#2A241F',
    darkInk: '#F4EFE7',
  },
  {
    id: 'charbon-bronze',
    name: 'Encre Charbon & Bronze',
    subtitle: 'Galerie · Sobriété & contraste pur',
    primary: '#22211E',
    accent: '#A47E52',
    surface: '#F4F0E9',
    surfaceAlt: '#E7E1D6',
    ink: '#1B1A17',
    muted: '#5E5B54',
    darkCanvas: '#161513',
    darkInk: '#F4F0E9',
  },
  {
    id: 'indigo-cuivre',
    name: 'Ardoise d’Encre & Cuivre',
    subtitle: 'Édition · Plume sobre & cuir chaud',
    primary: '#23303D',
    accent: '#A16B4A',
    surface: '#F5F2EC',
    surfaceAlt: '#E9E4DC',
    ink: '#181E24',
    muted: '#535B63',
    darkCanvas: '#16202A',
    darkInk: '#F5F2EC',
  },
];

export const FONT_PAIRINGS: FontPairing[] = [
  {
    id: 'playfair-jakarta',
    name: 'Playfair & Jakarta',
    displayLabel: 'Playfair Display',
    bodyLabel: 'Plus Jakarta Sans',
    displayFamily: '"Playfair Display", Georgia, serif',
    bodyFamily: '"Plus Jakarta Sans", system-ui, sans-serif',
  },
  {
    id: 'fraunces-dm',
    name: 'Fraunces & DM Sans',
    displayLabel: 'Fraunces',
    bodyLabel: 'DM Sans',
    displayFamily: '"Fraunces", Georgia, serif',
    bodyFamily: '"DM Sans", system-ui, sans-serif',
  },
  {
    id: 'cormorant-manrope',
    name: 'Cormorant & Manrope',
    displayLabel: 'Cormorant Garamond',
    bodyLabel: 'Manrope',
    displayFamily: '"Cormorant Garamond", Georgia, serif',
    bodyFamily: '"Manrope", system-ui, sans-serif',
  },
];

export const SLOGAN_PRESETS: string[] = [
  'Tous unis pour un PROSMED réussi.',
  'La plus belle page de notre promo.',
  'Servir cette belle promo, mon seul programme.',
  'Un pont sincère entre vous et vos idées.',
];

export const POETIC_COUPLET_LINE_1 = 'Un cœur bat pour la 106, deux mains sont tendues,';
export const POETIC_COUPLET_LINE_2 = 'Entre mes mains mon âme : servir cette belle promo, mon seul programme.';

export const GRATITUDE_KICKER = 'UNE DETTE ENVERS LA 106';
export const GRATITUDE_TITLE = 'L’heure de vous redonner';
export const GRATITUDE_LINES: string[] = [
  'Vous avez fait de moi votre représentant,',
  'Et j’ai appris à négocier, à nouer des partenariats.',
  'C’est maintenant le moment de vous redonner',
  'Ce que vous m’avez permis de faire et d’oser.',
  'J’ai une dette envers vous,',
  'La plus belle des promotions que cette faculté n’enfantera.',
];

export const OPENING_106_VIDEO_URL = '/assets/aistudio/-5179985836776711590_3a949951.mp4';
export const OPENING_106_AUDIO_URL = '/assets/aistudio/opening_106_live_audio.mp3';
export const OPENING_106_POSTER_URL = '/assets/aistudio/opening_106_video_poster.jpg';
export const OPENING_106_VIDEO_CLIP_SEC = 10.8;

export const OPENING_106_SLIDES: OpeningSlide[] = [
  {
    id: 'o-106-balloons',
    src: '/assets/aistudio/IMG_9601_1de30ed9.jpeg',
    badge: 'PROMOTION 106',
    caption: 'Une famille unie, fière et rayonnante.',
    offsetX: 50,
    offsetY: 46,
    zoom: 1.05,
  },
  {
    id: 'o-106-welcome',
    src: '/assets/aistudio/IMG_9600_ee4b3488.jpeg',
    badge: 'BIENVENUE · 106',
    caption: 'Des débuts partagés sous le signe de la fraternité.',
    offsetX: 50,
    offsetY: 44,
    zoom: 1.06,
  },
  {
    id: 'o-106-palms',
    src: '/assets/aistudio/IMG_9606_f6a4a1d2.jpeg',
    badge: 'ESPRIT DE PROMO',
    caption: 'Des sourires qui portent toute notre faculté.',
    offsetX: 50,
    offsetY: 50,
    zoom: 1.06,
  },
  {
    id: 'o-106-lawn',
    src: '/assets/aistudio/IMG_9605_27e6c757.jpeg',
    badge: 'COHÉSION',
    caption: 'Unis par le même rêve et la même vocation.',
    offsetX: 50,
    offsetY: 48,
    zoom: 1.06,
  },
  {
    id: 'o-106-circle',
    src: '/assets/aistudio/IMG_9602_f3ebecd6.jpeg',
    badge: 'FRATERNITÉ',
    caption: 'Des moments vrais, simples et inoubliables.',
    offsetX: 50,
    offsetY: 45,
    zoom: 1.06,
  },
  {
    id: 'o-106-steps-1',
    src: '/assets/aistudio/IMG_9599_ecb3c69c.jpeg',
    badge: 'ÉLÉGANCE & JOIE',
    caption: 'L’énergie lumineuse de la plus belle des promotions.',
    offsetX: 50,
    offsetY: 44,
    zoom: 1.06,
  },
  {
    id: 'o-106-steps-2',
    src: '/assets/aistudio/IMG_9604_d84a9d5d.jpeg',
    badge: 'ENSEMBLE',
    caption: 'Une fraternité qui éclaire chacun de nos pas.',
    offsetX: 50,
    offsetY: 44,
    zoom: 1.06,
  },
  {
    id: 'o-106-heart',
    src: '/assets/aistudio/afd97e24-56ec-456b-9a73-c52d5dd0b094_3d994044.jpeg',
    badge: 'LE CŒUR DE LA 106',
    caption: 'Dans cette photo bat tout le cœur de la 106 — une joie sincère, une flamme qui nous unit.',
    offsetX: 50,
    offsetY: 56,
    zoom: 1.04,
  },
];

export const JOURNEY_SLIDES: JourneySlide[] = [
  {
    id: 'j-authorities',
    src: DEFAULT_AUTHORITIES_PHOTO_URL,
    chapter: 'Diplomatie',
    title: 'Auprès des autorités',
    story: 'Des échanges sincères avec les décideurs pour porter la voix de toute la promotion.',
    lesson: 'Leçon : écouter avec respect ouvre des portes durables.',
    offsetX: 50,
    offsetY: 34,
    zoom: 1.06,
    isSecondarySlot: true,
  },
  {
    id: 'j-galien-elder',
    src: '/assets/aistudio/IMG_1387_898026f2.jpeg',
    chapter: 'Sagesse',
    title: 'Prix Galien Afrique',
    story: 'Aux côtés de nos aînés et figures engagées, chaque sourire porte un conseil précieux.',
    lesson: 'Piste : le parrainage et l’appui des aînés pour la 106.',
    offsetX: 46,
    offsetY: 30,
    zoom: 1.08,
  },
  {
    id: 'j-galien-panel',
    src: '/assets/aistudio/IMG_1098_nettete_hd.jpg',
    chapter: 'Représentation',
    title: 'Forum Galien · 8e édition',
    story: 'Assis à la table des échanges sur la souveraineté sanitaire, pour apprendre à négocier.',
    lesson: 'Leçon : oser prendre sa place et défendre des idées claires.',
    offsetX: 50,
    offsetY: 28,
    zoom: 1.08,
  },
  {
    id: 'j-wic',
    src: '/assets/aistudio/IMG_1558_7896aa4a.jpeg',
    chapter: 'Partenariats',
    title: 'Forum WIC · Écosystème',
    story: 'Au cœur des grands acteurs économiques réunis, là où naissent les alliances solides.',
    lesson: 'Piste : approcher banques, mécènes et institutions pour la promo.',
    offsetX: 50,
    offsetY: 28,
    zoom: 1.08,
  },
  {
    id: 'j-ksenegal-ai',
    src: '/assets/aistudio/IMG_6172_ff0fcd5c.jpeg',
    chapter: 'Innovation',
    title: 'K Senegal AI Summit',
    story: 'Explorer la santé de demain, l’intelligence artificielle et les idées qui font grandir l’Afrique.',
    lesson: 'Piste : des rencontres tech et santé pour nos projets étudiants.',
    offsetX: 52,
    offsetY: 26,
    zoom: 1.08,
  },
  {
    id: 'j-ksenegal-fest',
    src: '/assets/aistudio/IMG_1643_c7155b50.jpeg',
    chapter: 'Coopération',
    title: 'K Senegal Startup Festival',
    story: 'Tisser des liens internationaux et transformer chaque brochure en opportunité réelle.',
    lesson: 'Leçon : chaque rencontre peut devenir un pont vers demain.',
    offsetX: 50,
    offsetY: 26,
    zoom: 1.08,
  },
  {
    id: 'j-solid-link',
    src: '/assets/aistudio/7D26E1E5-662F-4B36-ADB9-21B5FBB21AF1_a00cf1d2.jpeg',
    chapter: 'Maroc · Sénégal',
    title: 'Un lien solide',
    story: 'Rencontre scientifique Maroc–Sénégal à la FMPOS : bâtir des ponts durables entre nos facultés et nos partenaires médicaux.',
    lesson: 'Piste : ouvrir des échanges scientifiques et des opportunités internationales à la 106.',
    offsetX: 54,
    offsetY: 66,
    zoom: 1.04,
  },
  {
    id: 'j-akatalks',
    src: '/assets/aistudio/IMG_6368_237f9f30.jpeg',
    chapter: 'Jeunesse',
    title: 'Aka Talks · Partage',
    story: 'Des scènes où la parole circule librement et où les talents se reconnaissent.',
    lesson: 'Piste : faire briller les initiatives et les voix de la 106.',
    offsetX: 50,
    offsetY: 28,
    zoom: 1.08,
  },
  {
    id: 'j-children',
    src: '/assets/aistudio/IMG_1405_c4810c59.jpeg',
    chapter: 'Humanité',
    title: 'Un cœur au service des autres',
    story: 'Parmi ces sourires d’enfants, un cœur formé par deux mains rappelle pourquoi nous soignons.',
    lesson: 'Leçon : garder l’humain et la solidarité au centre de tout.',
    offsetX: 54,
    offsetY: 28,
    zoom: 1.06,
  },
  {
    id: 'j-heart-106',
    src: '/assets/aistudio/afd97e24-56ec-456b-9a73-c52d5dd0b094_3d994044.jpeg',
    chapter: 'Le cœur de la 106',
    title: 'Dans cette photo, le cœur de la 106',
    story: 'Dans cette photo bat tout le cœur de la 106 — une joie lumineuse, fraternelle et sincère.',
    lesson: 'C’est cette flamme collective qui nous porte et fait rayonner notre promotion.',
    offsetX: 50,
    offsetY: 56,
    zoom: 1.04,
  },
];

export function resolveActivePalette(state: CampaignState): PaletteConfig {
  const base = COLOR_PALETTES.find((p) => p.id === state.paletteId) ?? COLOR_PALETTES[0];
  if (!state.useCustomColors) {
    return base;
  }
  return {
    ...base,
    primary: state.customPrimary,
    accent: state.customAccent,
    surface: state.customSurface,
    darkCanvas: state.customPrimary,
  };
}

export function resolveActiveFont(state: CampaignState): FontPairing {
  return FONT_PAIRINGS.find((f) => f.id === state.fontPairingId) ?? FONT_PAIRINGS[0];
}

export function getInitialCampaignState(): CampaignState {
  const defaultQrUrl = getSafeProgrammeFallbackUrl();

  return {
    associationName: 'PROSMED',
    promoLabel: 'Promotion 2027 · 106',
    roleTitle: 'Président des Relations Extérieures',
    candidateName: 'Tidiane Niang',
    candidateSubtitle: 'PROSMED 2027 · Promotion sortante de médecine',
    slogan: 'Tous unis pour un PROSMED réussi.',
    tagline:
      'Écoute, rigueur et ouverture auprès des partenaires, des aînés et des institutions pour écrire ensemble la suite de notre parcours.',
    voteCallout: 'Votez le pont qui nous unit',
    electionDate: 'Élections · 06 Janvier',
    contactHandle: '@prosmed.relex',
    contactEmail: 'relations.exterieures@prosmed.org',
    qrUrl: defaultQrUrl,
    qrLabel: '',
    qrCaption: 'Scannez pour ouvrir le programme détaillé',
    photoUrl: DEFAULT_PORTRAIT_URL,
    photoScale: 1.62,
    photoOffsetX: 54,
    photoOffsetY: 31,
    photoShape: 'arch',
    photoGrayscale: false,
    secondaryPhotoUrl: DEFAULT_AUTHORITIES_PHOTO_URL,
    showSecondaryPhoto: true,
    secondaryPhotoCaption: 'Échanges & rencontres avec des autorités et partenaires',
    secondaryPhotoOffsetY: 34,
    galaPhotoScale: 1.48,
    showForegroundPhoto: false,
    galaBgPhotoUrl: DEFAULT_GALA_BG_PHOTO_URL,
    showGalaBgPhoto: true,
    galaBgOpacity: 0.96,
    galaBgBlur: 0,
    galaBgOffsetY: 22,
    galaBgGrayscale: false,
    voiceNoteTitle: 'Message vocal à la promotion',
    voiceNoteSubtitle: 'Tous unis pour un PROSMED réussi, quelques mots de Tidiane Niang',
    logoUrl: null,
    template: 'editorial',
    format: 'portrait',
    paletteId: 'royal-gold',
    customPrimary: '#112545',
    customAccent: '#B58B3E',
    customSurface: '#FAF8F3',
    useCustomColors: false,
    fontPairingId: 'playfair-jakarta',
    pillars: [
      {
        id: 'p1',
        number: '01',
        title: 'Gala & sortie accessibles',
        summary: 'Alléger le coût des tenues, de la cérémonie et du dîner grâce à des sponsors fiables.',
        details:
          'Monter un dossier de sponsoring sérieux auprès des entreprises, banques et mécènes afin de réduire concrètement la cotisation de chaque étudiant, avec un suivi financier clair et partagé.',
      },
      {
        id: 'p2',
        number: '02',
        title: 'Réseau d’aînés & insertion',
        summary: 'Connecter nos étudiants aux médecins seniors, cliniques et structures d’accueil.',
        details:
          'Structurer des rencontres de mentorat, des parrainages et des échanges directs avec les acteurs de santé pour ouvrir des pistes concrètes de stages, remplacements et collaborations après la faculté.',
      },
      {
        id: 'p3',
        number: '03',
        title: 'Actions sociales & visibilité',
        summary: 'Amplifier nos journées médicales et œuvres solidaires avec institutions et médias.',
        details:
          'Fédérer ONG, partenaires publics et presse universitaire pour donner une vraie portée à nos campagnes de sensibilisation, dons solidaires et temps forts culturels.',
      },
    ],
    visionStatement:
      'Un cœur bat pour la 106, deux mains sont tendues,\nEntre mes mains mon âme : servir cette belle promo, mon seul programme.\n\nVous avez fait de moi votre représentant, et à vos côtés j’ai appris à négocier et à nouer des partenariats.\nC’est maintenant le moment de vous redonner ce que vous m’avez permis de faire.\nJ’ai une dette envers vous, la plus belle des promotions que cette faculté n’enfantera.\n\nLes relations extérieures ne sont pas la voix d’un seul, mais le souffle d’une promotion entière.\nJe ne serai que le pont entre vous et vos idées, le lien sincère qui écoute vos souhaits et les porte vers la lumière.\nTous unis pour un PROSMED réussi.',
    partnerTargets: [
      'Laboratoires pharmaceutiques : GHPL, West Afric Pharma (WAP), Sanofi, Novartis, Pfizer, Carrefour Médical, Exphar',
      'Chefs de service et professeurs qui nous ont marqués',
      'Banques, Wave, Orange Money, Yas et partenaires étudiants',
      'Auto-écoles partenaires : un permis à bas prix pour tous avant la fin de l’année',
      'Cliniques et réseaux de soins',
      'Nos aînés médecins : transférer les connaissances de toute la promo vers l’illumination de la 106',
      'Autorités, institutions académiques et médias campus',
    ],
    roadmap: [
      {
        id: 'r1',
        period: 'Objectif 01',
        title: 'Concrétiser des partenariats utiles',
        action: 'Transformer les pistes déjà engagées auprès des laboratoires, banques et cliniques en accords écrits pour alléger la cotisation et soutenir le gala.',
      },
      {
        id: 'r2',
        period: 'Objectif 02',
        title: 'Permis à bas prix avant la fin d’année',
        action: 'Signer des conventions avec des auto-écoles partenaires pour que chaque étudiant de la 106 puisse bénéficier d’un permis à tarif réduit.',
      },
      {
        id: 'r3',
        period: 'Objectif 03',
        title: 'Transmission & illumination de la 106',
        action: 'Réunir nos aînés médecins, chefs de service et professeurs autour de moments d’échange pour transférer leurs connaissances à toute la promotion.',
      },
    ],
  };
}
