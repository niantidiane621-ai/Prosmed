import React, { useEffect, useState } from 'react';
import { ProsmedEmblem } from './ProsmedEmblem';

interface ProgrammeIntroSplashProps {
  logoUrl: string | null;
  primaryColor: string;
  accentColor: string;
  darkCanvas: string;
  displayFamily: string;
  associationName: string;
  onComplete: () => void;
}

type SplashPhase = 'logo' | '106' | 'exiting';

export const ProgrammeIntroSplash: React.FC<ProgrammeIntroSplashProps> = ({
  logoUrl,
  primaryColor,
  accentColor,
  darkCanvas,
  displayFamily,
  associationName,
  onComplete,
}) => {
  const [phase, setPhase] = useState<SplashPhase>('logo');

  useEffect(() => {
    // Respect reduced motion preference immediately
    if (
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      onComplete();
      return;
    }

    const t1 = window.setTimeout(() => setPhase('106'), 1650);
    const t2 = window.setTimeout(() => setPhase('exiting'), 3350);
    const t3 = window.setTimeout(() => onComplete(), 3950);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
    };
  }, [onComplete]);

  return (
    <div
      role="presentation"
      className={`no-print fixed inset-0 z-50 flex flex-col items-center justify-center px-6 overflow-hidden transition-all duration-600 ease-out ${
        phase === 'exiting' ? 'opacity-0 scale-[1.02] pointer-events-none' : 'opacity-100 scale-100'
      }`}
      style={{ backgroundColor: darkCanvas }}
    >
      {/* Subtle warm radial glow behind center */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background: `radial-gradient(circle at 50% 48%, ${accentColor}26 0%, ${primaryColor}14 42%, transparent 72%)`,
        }}
      />

      {/* Quiet skip button in top-right */}
      <button
        type="button"
        onClick={onComplete}
        className="absolute top-6 right-6 text-xs font-medium text-white/60 hover:text-white transition-colors px-3 py-1.5 rounded-md cursor-pointer"
      >
        Passer
      </button>

      {/* Stage 1: Gradual logo scale-up */}
      {phase === 'logo' && (
        <div className="relative flex flex-col items-center justify-center gap-6">
          <div className="relative flex items-center justify-center">
            <div
              aria-hidden="true"
              className="animate-prosmed-halo absolute w-32 h-32 rounded-full border"
              style={{ borderColor: `${accentColor}99` }}
            />
            <div className="animate-prosmed-logo">
              <ProsmedEmblem
                logoUrl={logoUrl}
                primaryColor={primaryColor}
                accentColor={accentColor}
                size={120}
                inverted
              />
            </div>
          </div>

          <div
            className="animate-prosmed-rise text-xs font-semibold tracking-[0.28em] uppercase text-white/75"
          >
            {associationName}
          </div>
        </div>
      )}

      {/* Stage 2: Monumental LA 106 reveal */}
      {(phase === '106' || phase === 'exiting') && (
        <div className="relative flex flex-col items-center text-center space-y-5 max-w-xl">
          <div
            className="animate-prosmed-rise text-[11px] sm:text-xs font-semibold tracking-[0.3em] uppercase"
            style={{ color: accentColor }}
          >
            Promotion 2027 · FMPOS UCAD
          </div>

          <div
            className="animate-prosmed-106 font-semibold leading-none select-none"
            style={{
              fontFamily: displayFamily,
              fontSize: 'clamp(4.75rem, 16vw, 8.75rem)',
              background: `linear-gradient(180deg, #FFF8E7 0%, ${accentColor} 100%)`,
              WebkitBackgroundClip: 'text',
              WebkitTextFillColor: 'transparent',
            }}
          >
            106
          </div>

          <div
            className="animate-prosmed-rule w-28 h-px origin-center"
            style={{ backgroundColor: accentColor }}
          />

          <p
            className="animate-prosmed-rise text-lg sm:text-2xl italic text-[#F8F5EE]"
            style={{ fontFamily: displayFamily }}
          >
            Projet : Faire rayonner la 106
          </p>
        </div>
      )}
    </div>
  );
};
