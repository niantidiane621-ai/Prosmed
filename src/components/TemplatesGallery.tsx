import React from 'react';
import { Check } from 'lucide-react';
import type { CampaignState, PosterTemplate } from '../types/campaign';
import { FORMAT_DIMENSIONS } from '../data/presets';
import { PosterCanvas } from './PosterCanvas';

interface TemplatesGalleryProps {
  state: CampaignState;
  onSelectTemplate: (template: PosterTemplate) => void;
}

const TEMPLATE_ITEMS: {
  id: PosterTemplate;
  title: string;
  tag: string;
  description: string;
}[] = [
  {
    id: 'editorial',
    title: 'Éditorial Prestige',
    tag: 'Recommandé pour l’affichage campus',
    description:
      'Inspiration institutionnelle et presse universitaire : filets fins, portrait architecturé et bloc QR code structuré.',
  },
  {
    id: 'moderne',
    title: 'Impact Moderne',
    tag: 'Idéal pour réseaux sociaux',
    description:
      'Composition contemporaine scindée avec portrait plein cadre, fort contraste typographique et lecture immédiate.',
  },
  {
    id: 'gala',
    title: 'Gala & Diplomatie',
    tag: 'Signature soirée & fin de promo',
    description:
      'Fond profond souverain, portrait centré entouré d’un cadre fin doré et bande de vote ivoire lumineuse.',
  },
];

export const TemplatesGallery: React.FC<TemplatesGalleryProps> = ({
  state,
  onSelectTemplate,
}) => {
  const previewDims = FORMAT_DIMENSIONS.portrait;
  const thumbScale = 0.5;

  return (
    <div className="max-w-7xl mx-auto px-6 py-10 lg:py-12">
      <div className="max-w-2xl mb-10">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#B58B3E] mb-2">
          Collection d’affiches · {state.associationName}
        </p>
        <h1 className="font-serif text-3xl lg:text-4xl font-semibold text-[#131924] leading-tight">
          Choisissez la composition de votre campagne
        </h1>
        <p className="text-sm text-[#5C5850] mt-3 leading-relaxed">
          Chaque modèle intègre automatiquement votre photo, votre slogan, vos priorités et votre QR code. Cliquez sur un modèle pour l’ouvrir dans l’éditeur.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8 items-start">
        {TEMPLATE_ITEMS.map((item) => {
          const active = state.template === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTemplate(item.id)}
              className="group text-left flex flex-col gap-4 focus:outline-none cursor-pointer"
            >
              {/* Crisp scaled live poster preview */}
              <div
                className={`w-full overflow-hidden rounded-sm bg-[#E8E4DC] flex items-center justify-center py-6 transition-all duration-200 ${
                  active
                    ? 'ring-2 ring-[#112545] shadow-md'
                    : 'hover:shadow-md ring-1 ring-black/5'
                }`}
              >
                <div
                  style={{
                    width: previewDims.width * thumbScale,
                    height: previewDims.height * thumbScale,
                    position: 'relative',
                    overflow: 'hidden',
                    boxShadow: '0 10px 30px rgba(17, 37, 69, 0.14)',
                  }}
                >
                  <div
                    style={{
                      transform: `scale(${thumbScale})`,
                      transformOrigin: 'top left',
                      pointerEvents: 'none',
                    }}
                  >
                    <PosterCanvas
                      state={{
                        ...state,
                        template: item.id,
                        format: 'portrait',
                      }}
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-1.5 px-0.5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-serif text-xl font-semibold text-[#131924] group-hover:text-[#112545]">
                    {item.title}
                  </h2>
                  {active && (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#112545]">
                      <Check className="w-3.5 h-3.5" />
                      Actif
                    </span>
                  )}
                </div>
                <p className="text-xs text-[#6B665D]">
                  {item.tag}
                </p>
                <p className="text-sm text-[#4A4640] leading-relaxed">
                  {item.description}
                </p>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
