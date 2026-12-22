import React, { useEffect, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { ProsmedEmblem } from './ProsmedEmblem';

interface ProgrammeIntroSplashProps {
  logoUrl: string | null;
  primaryColor: string;
  accentColor: string;
  darkCanvas: string;
  displayFamily: string;
  associationName: string;
  soundEnabled: boolean;
  needsAudioGesture: boolean;
  onToggleSound: () => void;
  onUnlockAudio: () => void;
  onComplete: () => void;
}

type SplashPhase = 'logo' | 'logo-fade' | '106' | 'exiting';

const LOGO_FADE_MS = 3700;
const REVEAL_106_MS = 4350;
const EXIT_START_MS = 8500;
const COMPLETE_MS = 9600;

export const ProgrammeIntroSplash: React.FC<ProgrammeIntroSplashProps> = ({
  logoUrl,
  primaryColor,
  accentColor,
  darkCanvas,
  displayFamily,
  associationName,
  soundEnabled,
  needsAudioGesture,
  onToggleSound,
  onUnlockAudio,
  onComplete,
}) => {
  const [phase, setPhase] = useState<SplashPhase>('logo');

  // Unhurried, serene multi-stage opening timeline
  useEffect(() => {
    if (
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      onComplete();
      return;
    }

    const t1 = window.setTimeout(() => setPhase('logo-fade'), LOGO_FADE_MS);
    const t2 = window.setTimeout(() => setPhase('106'), REVEAL_106_MS);
    const t3 = window.setTimeout(() => setPhase('exiting'), EXIT_START_MS);
    const t4 = window.setTimeout(() => onComplete(), COMPLETE_MS);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      window.clearTimeout(t4);
    };
  }, [onComplete]);

  return (
    <div
      role="presentation"
      onClick={() => {
        if (soundEnabled && needsAudioGesture) {
          onUnlockAudio();
        }
      }}
      className={`no-print fixed inset-0 z-50 flex flex-col items-center justify-center px-6 overflow-hidden transition-all duration-1000 ease-out ${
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

      {/* Quiet sound toggle in top-left (active by default) */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onToggleSound();
        }}
        aria-label={soundEnabled ? 'Couper la musique' : 'Activer la musique'}
        className="absolute top-6 left-6 inline-flex items-center gap-1.5 text-xs font-medium text-white/75 hover:text-white transition-colors px-3 py-1.5 rounded-md border border-white/15 bg-white/5 cursor-pointer"
      >
        {soundEnabled ? (
          <>
            <Volume2 className="w-3.5 h-3.5" style={{ color: accentColor }} />
            <span>Son activé</span>
          </>
        ) : (
          <>
            <VolumeX className="w-3.5 h-3.5 text-white/55" />
            <span>Son coupé</span>
          </>
        )}
      </button>

      {/* Quiet skip button in top-right */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onComplete();
        }}
        className="absolute top-6 right-6 text-xs font-medium text-white/60 hover:text-white transition-colors px-3 py-1.5 rounded-md cursor-pointer"
      >
        Passer
      </button>

      {/* Stage 1: Slow, serene logo scale-up */}
      {(phase === 'logo' || phase === 'logo-fade') && (
        <div
          className={`relative flex flex-col items-center justify-center gap-7 transition-opacity duration-600 ease-out ${
            phase === 'logo-fade' ? 'opacity-0' : 'opacity-100'
          }`}
        >
          <div className="relative flex items-center justify-center">
            <div
              aria-hidden="true"
              className="animate-prosmed-halo absolute w-32 h-32 rounded-full border"
              style={{ borderColor: `${accentColor}99` }}
            />
            <div
              aria-hidden="true"
              className="animate-prosmed-halo-delayed absolute w-32 h-32 rounded-full border"
              style={{ borderColor: `${accentColor}66` }}
            />
            <div className="animate-prosmed-logo">
              <ProsmedEmblem
                logoUrl={logoUrl}
                primaryColor={primaryColor}
                accentColor={accentColor}
                size={128}
                inverted
              />
            </div>
          </div>

          <div className="animate-prosmed-rise text-xs font-semibold tracking-[0.3em] uppercase text-white/80">
            {associationName}
          </div>
        </div>
      )}

      {/* Stage 2: Unhurried monumental LA 106 reveal */}
      {(phase === '106' || phase === 'exiting') && (
        <div className="relative flex flex-col items-center text-center space-y-6 max-w-xl">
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
            className="animate-prosmed-rule w-32 h-px origin-center"
            style={{ backgroundColor: accentColor }}
          />

          <p
            className="animate-prosmed-rise-slow text-lg sm:text-2xl italic text-[#F8F5EE]"
            style={{ fontFamily: displayFamily }}
          >
            Projet : Faire rayonner la 106
          </p>
        </div>
      )}

      {/* Subtle tap prompt only if browser autoplay paused audio on cold scan */}
      {soundEnabled && needsAudioGesture && phase !== 'exiting' && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onUnlockAudio();
          }}
          className="absolute bottom-8 inline-flex items-center gap-2 text-[11px] font-medium tracking-[0.14em] uppercase text-white/75 hover:text-white transition-colors px-4 py-2 rounded-full border border-white/15 bg-white/5 cursor-pointer"
        >
          <Volume2 className="w-3.5 h-3.5" style={{ color: accentColor }} />
          <span>Toucher l’écran pour lancer le son</span>
        </button>
      )}
    </div>
  );
};
