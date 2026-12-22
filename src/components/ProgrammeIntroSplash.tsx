import React, { useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { ProsmedEmblem } from './ProsmedEmblem';
import { FACULTY_COURTYARD_URL } from '../data/presets';
import { evaluateEcgWaveform, evaluateHeartBeatEnvelope } from '../utils/heartbeatAudio';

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
  onUnlockAudio: () => Promise<boolean>;
  /** Fires on every exact R-peak so physiological LUB-DUB sound locks to the beating heart & ECG */
  onHeartbeatPulse: (intensity: number) => void;
  /** Fires at the exact moment "Un cœur bat pour la 106" blooms, swelling Symphonie 106 in Eb major */
  onStartSymphony: () => void;
  onComplete: () => void;
}

type SplashPhase = 'heartbeat' | 'verse' | '106' | 'exiting';

const BEAT_PERIOD_MS = 960; // ~62.5 BPM — solemn, noble, deeply felt cardiac rhythm
const TOTAL_HEARTBEATS = 4;
const HEARTBEAT_PHASE_END_MS = BEAT_PERIOD_MS * TOTAL_HEARTBEATS + 420; // ~4260ms
const VERSE_TO_106_MS = 7150;
const EXIT_START_MS = 9650;
const COMPLETE_MS = 10750;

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
  onHeartbeatPulse,
  onStartSymphony,
  onComplete,
}) => {
  const [phase, setPhase] = useState<SplashPhase>('heartbeat');
  const [beatState, setBeatState] = useState<{ bump: number; glow: number; beatCount: number }>({
    bump: 0,
    glow: 0,
    beatCount: 0,
  });
  const [shockwaveKey, setShockwaveKey] = useState(0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const startTimeRef = useRef<number>(0);
  const lastFiredBeatRef = useRef<number>(-1);
  const symphonyStartedRef = useRef<boolean>(false);
  const completedRef = useRef<boolean>(false);

  // Keep latest callbacks in refs so the 60fps master clock never restarts mid-sequence
  const onHeartbeatRef = useRef(onHeartbeatPulse);
  const onSymphonyRef = useRef(onStartSymphony);
  const onCompleteRef = useRef(onComplete);
  onHeartbeatRef.current = onHeartbeatPulse;
  onSymphonyRef.current = onStartSymphony;
  onCompleteRef.current = onComplete;

  // Single unified 60fps master clock: synchronizes logo heart beat, shockwaves, canvas ECG trace,
  // physiological LUB-DUB audio pulses, and the seamless Symphonie 106 entrance.
  useEffect(() => {
    if (
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      onSymphonyRef.current();
      onCompleteRef.current();
      return;
    }

    startTimeRef.current = performance.now();
    lastFiredBeatRef.current = -1;
    symphonyStartedRef.current = false;
    completedRef.current = false;

    let rafId = 0;
    let currentPhase: SplashPhase = 'heartbeat';

    const renderFrame = (now: number) => {
      const elapsed = now - startTimeRef.current;

      // Determine current theatrical phase
      let nextPhase: SplashPhase = 'heartbeat';
      if (elapsed >= EXIT_START_MS) {
        nextPhase = 'exiting';
      } else if (elapsed >= VERSE_TO_106_MS) {
        nextPhase = '106';
      } else if (elapsed >= HEARTBEAT_PHASE_END_MS) {
        nextPhase = 'verse';
      }

      if (nextPhase !== currentPhase) {
        currentPhase = nextPhase;
        setPhase(nextPhase);
      }

      // Trigger Symphonie 106 right as "Un cœur bat pour la 106" blooms out of the final beat
      if (!symphonyStartedRef.current && elapsed >= HEARTBEAT_PHASE_END_MS - 120) {
        symphonyStartedRef.current = true;
        onSymphonyRef.current();
      }

      if (elapsed >= COMPLETE_MS && !completedRef.current) {
        completedRef.current = true;
        onCompleteRef.current();
        return;
      }

      // Compute exact cardiac cycle position
      const rawCycle = elapsed / BEAT_PERIOD_MS;
      const beatIndex = Math.floor(rawCycle);
      const cyclePhase = rawCycle - beatIndex;
      const isActiveBeating = elapsed < HEARTBEAT_PHASE_END_MS && beatIndex < TOTAL_HEARTBEATS;

      if (isActiveBeating) {
        // Fire audio LUB-DUB & outward halo shockwave at the exact QRS R-peak (cyclePhase >= 0.22)
        if (cyclePhase >= 0.22 && beatIndex > lastFiredBeatRef.current) {
          lastFiredBeatRef.current = beatIndex;
          // Gentle emotional crescendo from beat 1 -> beat 4
          const beatIntensity = 0.84 + beatIndex * 0.11;
          onHeartbeatRef.current(beatIntensity);
          setShockwaveKey((k) => k + 1);
        }

        const { scaleBump, glowIntensity } = evaluateHeartBeatEnvelope(cyclePhase);
        setBeatState({
          bump: scaleBump,
          glow: glowIntensity,
          beatCount: Math.min(TOTAL_HEARTBEATS, lastFiredBeatRef.current + 1),
        });
      } else if (elapsed >= HEARTBEAT_PHASE_END_MS) {
        setBeatState((prev) => (prev.bump > 0 ? { ...prev, bump: 0, glow: 0 } : prev));
      }

      // Draw 60fps glowing physiological ECG oscilloscope synchronized with the heartbeats
      const canvas = canvasRef.current;
      if (canvas) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const rect = canvas.getBoundingClientRect();
        const cssW = Math.max(300, Math.floor(rect.width));
        const cssH = Math.max(96, Math.floor(rect.height));

        if (canvas.width !== Math.floor(cssW * dpr) || canvas.height !== Math.floor(cssH * dpr)) {
          canvas.width = Math.floor(cssW * dpr);
          canvas.height = Math.floor(cssH * dpr);
        }

        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.save();
          ctx.scale(dpr, dpr);
          ctx.clearRect(0, 0, cssW, cssH);

          // Fade out ECG gracefully after the verse settles into monumental 106
          const ecgOpacity =
            elapsed < HEARTBEAT_PHASE_END_MS
              ? Math.min(1, elapsed / 420)
              : elapsed < VERSE_TO_106_MS
                ? Math.max(0.28, 1 - (elapsed - HEARTBEAT_PHASE_END_MS) / 1400)
                : Math.max(0, 0.28 * (1 - (elapsed - VERSE_TO_106_MS) / 900));

          if (ecgOpacity > 0.005) {
            ctx.globalAlpha = ecgOpacity;
            const baselineY = cssH * 0.62;
            const amplitude = cssH * 0.48;

            // Delicate faded golden medical ECG millimeter grid
            const gridGrad = ctx.createLinearGradient(0, 0, cssW, 0);
            gridGrad.addColorStop(0, 'rgba(212, 175, 95, 0)');
            gridGrad.addColorStop(0.14, 'rgba(212, 175, 95, 0.09)');
            gridGrad.addColorStop(0.5, 'rgba(212, 175, 95, 0.14)');
            gridGrad.addColorStop(0.86, 'rgba(212, 175, 95, 0.09)');
            gridGrad.addColorStop(1, 'rgba(212, 175, 95, 0)');

            ctx.strokeStyle = gridGrad;
            ctx.lineWidth = 0.7;
            const step = 18;
            ctx.beginPath();
            for (let gx = step; gx < cssW; gx += step) {
              ctx.moveTo(gx, 8);
              ctx.lineTo(gx, cssH - 8);
            }
            for (let gy = 14; gy < cssH - 8; gy += step) {
              ctx.moveTo(0, gy);
              ctx.lineTo(cssW, gy);
            }
            ctx.stroke();

            // Subtle baseline horizon
            ctx.strokeStyle = 'rgba(230, 196, 114, 0.22)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(0, baselineY);
            ctx.lineTo(cssW, baselineY);
            ctx.stroke();

            // Sweep beam across full width over the 4 cardiac beats (one beat = 1/4 width)
            const totalSweepMs = HEARTBEAT_PHASE_END_MS;
            const headFraction = Math.min(1, elapsed / totalSweepMs);
            const headX = headFraction * cssW;
            const samples = Math.max(220, Math.floor(headX * 1.4));

            // Flatten wave softly after beat 4 into a luminous calm horizon
            const flattenMix =
              elapsed > HEARTBEAT_PHASE_END_MS
                ? Math.min(1, (elapsed - HEARTBEAT_PHASE_END_MS) / 900)
                : 0;

            const buildWavePath = () => {
              ctx.beginPath();
              for (let i = 0; i <= samples; i++) {
                const x = (i / Math.max(1, samples)) * headX;
                const timeAtX = (x / cssW) * totalSweepMs;
                const cIdx = Math.floor(timeAtX / BEAT_PERIOD_MS);
                const cPhase = (timeAtX / BEAT_PERIOD_MS) - cIdx;
                const rawV = cIdx < TOTAL_HEARTBEATS ? evaluateEcgWaveform(cPhase) : 0;
                const v = rawV * (1 - flattenMix * 0.72);
                const y = baselineY - v * amplitude;
                if (i === 0) ctx.moveTo(x, y);
                else ctx.lineTo(x, y);
              }
            };

            // Layer 1: Wide crimson-gold emotional phosphor bloom
            const bloomGrad = ctx.createLinearGradient(0, 0, Math.max(40, headX), 0);
            bloomGrad.addColorStop(0, 'rgba(212, 175, 95, 0.06)');
            bloomGrad.addColorStop(0.55, 'rgba(226, 98, 116, 0.45)');
            bloomGrad.addColorStop(1, 'rgba(255, 224, 148, 0.92)');

            ctx.save();
            buildWavePath();
            ctx.strokeStyle = bloomGrad;
            ctx.lineWidth = 7.5;
            ctx.lineJoin = 'round';
            ctx.lineCap = 'round';
            ctx.shadowColor = 'rgba(235, 96, 116, 0.72)';
            ctx.shadowBlur = 18;
            ctx.stroke();
            ctx.restore();

            // Layer 2: Crisp champagne-gold glowing ECG trace
            const coreGrad = ctx.createLinearGradient(0, 0, Math.max(40, headX), 0);
            coreGrad.addColorStop(0, 'rgba(230, 196, 114, 0.22)');
            coreGrad.addColorStop(0.45, 'rgba(240, 208, 132, 0.88)');
            coreGrad.addColorStop(1, '#FFF9E8');

            ctx.save();
            buildWavePath();
            ctx.strokeStyle = coreGrad;
            ctx.lineWidth = 2.35;
            ctx.lineJoin = 'round';
            ctx.lineCap = 'round';
            ctx.shadowColor = '#FFE4A3';
            ctx.shadowBlur = 10;
            ctx.stroke();
            ctx.restore();

            // Layer 3: Luminous live electron beam tip at the exact current ECG voltage
            if (headFraction < 0.995) {
              const tipCycle = Math.floor(elapsed / BEAT_PERIOD_MS);
              const tipPhase = elapsed / BEAT_PERIOD_MS - tipCycle;
              const tipV = tipCycle < TOTAL_HEARTBEATS ? evaluateEcgWaveform(tipPhase) : 0;
              const tipY = baselineY - tipV * amplitude;
              const peakBoost = Math.max(0, tipV);

              const haloR = 14 + peakBoost * 18;
              const tipHalo = ctx.createRadialGradient(headX, tipY, 0, headX, tipY, haloR);
              tipHalo.addColorStop(0, 'rgba(255, 252, 238, 0.98)');
              tipHalo.addColorStop(0.32, 'rgba(242, 200, 114, 0.75)');
              tipHalo.addColorStop(0.68, 'rgba(228, 84, 106, 0.28)');
              tipHalo.addColorStop(1, 'rgba(212, 175, 95, 0)');

              ctx.fillStyle = tipHalo;
              ctx.beginPath();
              ctx.arc(headX, tipY, haloR, 0, Math.PI * 2);
              ctx.fill();

              ctx.fillStyle = '#FFFFFF';
              ctx.beginPath();
              ctx.arc(headX, tipY, 3.2 + peakBoost * 1.6, 0, Math.PI * 2);
              ctx.fill();
            }
          }

          ctx.restore();
        }
      }

      rafId = window.requestAnimationFrame(renderFrame);
    };

    rafId = window.requestAnimationFrame(renderFrame);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, []);

  const prevNeedsGestureRef = useRef(needsAudioGesture);
  useEffect(() => {
    const wasBlocked = prevNeedsGestureRef.current;
    prevNeedsGestureRef.current = needsAudioGesture;
    if (wasBlocked && !needsAudioGesture && soundEnabled) {
      const elapsed = performance.now() - startTimeRef.current;
      if (elapsed < HEARTBEAT_PHASE_END_MS) {
        startTimeRef.current = performance.now() - 60;
        lastFiredBeatRef.current = -1;
        symphonyStartedRef.current = false;
        setPhase('heartbeat');
      } else if (!symphonyStartedRef.current) {
        symphonyStartedRef.current = true;
        onSymphonyRef.current();
      }
    }
  }, [needsAudioGesture, soundEnabled]);

  const handleSurfaceUnlock = async () => {
    if (!soundEnabled || !needsAudioGesture) return;
    await onUnlockAudio();
  };

  const handleSkip = () => {
    if (!symphonyStartedRef.current) {
      symphonyStartedRef.current = true;
      onSymphonyRef.current();
    }
    onComplete();
  };

  return (
    <div
      role="presentation"
      onClick={() => void handleSurfaceUnlock()}
      className={`no-print fixed inset-0 z-50 flex flex-col items-center justify-center px-5 sm:px-8 overflow-hidden transition-all duration-1000 ease-out ${
        phase === 'exiting' ? 'opacity-0 scale-[1.02] pointer-events-none' : 'opacity-100 scale-100'
      }`}
      style={{ backgroundColor: darkCanvas }}
    >
      {/* Architectural FMPOS UCAD facade watermark breathing softly in midnight blue */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden"
      >
        <img
          src={FACULTY_COURTYARD_URL}
          alt=""
          className="w-full h-full object-cover object-[36%_42%] opacity-[0.13] grayscale-[30%] scale-[1.04]"
        />
        <div
          className="absolute inset-0"
          style={{
            background: `radial-gradient(ellipse at 50% 44%, ${primaryColor}88 0%, ${darkCanvas}E6 56%, ${darkCanvas} 94%)`,
          }}
        />
      </div>

      {/* Cardiac ambient aura that breathes in exact lockstep with the heartbeat */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 transition-opacity duration-150"
        style={{
          background: `radial-gradient(circle at 50% 42%, rgba(226, 88, 108, ${(0.08 + beatState.glow * 0.24).toFixed(3)}) 0%, ${accentColor}22 30%, transparent 66%)`,
        }}
      />

      {/* Quiet sound toggle in top-left */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onToggleSound();
        }}
        aria-label={soundEnabled ? 'Couper le son' : 'Activer le son'}
        className="absolute top-5 left-5 sm:top-6 sm:left-6 z-20 inline-flex items-center gap-1.5 text-xs font-medium text-white/80 hover:text-white transition-colors px-3 py-1.5 rounded-md border border-white/15 bg-white/5 backdrop-blur-sm cursor-pointer"
      >
        {soundEnabled ? (
          <>
            <Volume2 className="w-3.5 h-3.5" style={{ color: accentColor }} />
            <span>{needsAudioGesture ? 'Activer le son' : 'Son synchronisé'}</span>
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
          handleSkip();
        }}
        className="absolute top-5 right-5 sm:top-6 sm:right-6 z-20 text-xs font-medium text-white/65 hover:text-white transition-colors px-3 py-1.5 rounded-md cursor-pointer"
      >
        Passer
      </button>

      {/* Central Theatrical Stage */}
      <div className="relative z-10 w-full max-w-3xl flex flex-col items-center justify-center text-center">
        {/* Stage 1 & 2 Emblem: Beating crimson heart core + radiating R-peak shockwave rings */}
        <div
          className={`relative flex flex-col items-center transition-all duration-1000 ease-out ${
            phase === 'heartbeat'
              ? 'opacity-100 translate-y-0 scale-100'
              : phase === 'verse'
                ? 'opacity-90 -translate-y-3 scale-[0.76]'
                : 'opacity-0 -translate-y-8 scale-[0.6] pointer-events-none absolute'
          }`}
        >
          <div className="relative flex items-center justify-center">
            {/* Radiating acoustic shockwave triggered on every exact R-peak */}
            {shockwaveKey > 0 && phase === 'heartbeat' && (
              <>
                <span
                  key={`ring-a-${shockwaveKey}`}
                  aria-hidden="true"
                  className="animate-ecg-shockwave pointer-events-none absolute w-36 h-36 sm:w-44 sm:h-44 rounded-full border"
                  style={{ borderColor: 'rgba(235, 108, 124, 0.72)' }}
                />
                <span
                  key={`ring-b-${shockwaveKey}`}
                  aria-hidden="true"
                  className="animate-ecg-shockwave-gold pointer-events-none absolute w-36 h-36 sm:w-44 sm:h-44 rounded-full border"
                  style={{ borderColor: `${accentColor}AA` }}
                />
              </>
            )}

            {/* Outer delicate rotating compass aura */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute w-44 h-44 sm:w-52 sm:h-52 rounded-full border border-dashed opacity-25"
              style={{ borderColor: accentColor }}
            />

            <div className="relative">
              <ProsmedEmblem
                logoUrl={logoUrl}
                primaryColor={primaryColor}
                accentColor={accentColor}
                size={152}
                inverted
                heartbeatBump={phase === 'heartbeat' ? beatState.bump : 0}
              />
            </div>
          </div>

          <div className="mt-5 text-[11px] sm:text-xs font-semibold tracking-[0.32em] uppercase text-white/75">
            {associationName} · FMPOS UCAD
          </div>
        </div>

        {/* Live 60fps Canvas ECG Trace translating each heartbeat into a glowing P-QRS-T wave */}
        <div
          className={`w-full max-w-2xl transition-all duration-900 ease-out ${
            phase === 'heartbeat'
              ? 'mt-5 sm:mt-7 opacity-100'
              : phase === 'verse'
                ? 'mt-2 opacity-65'
                : 'mt-0 h-0 opacity-0 overflow-hidden'
          }`}
        >
          <canvas
            ref={canvasRef}
            aria-label="Tracé électrocardiogramme animé synchronisé avec les battements du cœur"
            className="w-full h-[108px] sm:h-[132px] block"
          />
          {phase === 'heartbeat' && (
            <p
              className="mt-2 text-xs sm:text-sm italic text-white/65 tracking-wide transition-opacity duration-500"
              style={{ fontFamily: displayFamily }}
            >
              {beatState.beatCount >= 3
                ? 'Chaque battement porte notre promotion…'
                : 'Écoutez le pouls de notre promotion…'}
            </p>
          )}
        </div>

        {/* Stage 2: Poetic Climax — « Un cœur bat pour la 106 » */}
        {phase === 'verse' && (
          <div className="mt-3 flex flex-col items-center space-y-4 max-w-2xl px-2">
            <h2
              className="animate-prosmed-verse font-semibold leading-[1.15] tracking-tight"
              style={{
                fontFamily: displayFamily,
                fontSize: 'clamp(2rem, 6.2vw, 3.75rem)',
                background: `linear-gradient(180deg, #FFFDF7 0%, #F6E2B3 58%, ${accentColor} 100%)`,
                WebkitBackgroundClip: 'text',
                WebkitTextFillColor: 'transparent',
                textWrap: 'balance',
              }}
            >
              Un cœur bat pour la 106
            </h2>

            <div
              className="animate-prosmed-rule w-32 h-px origin-center"
              style={{ backgroundColor: accentColor }}
            />

            <p
              className="animate-prosmed-rise text-base sm:text-xl italic text-[#F8F5EE]/90"
              style={{ fontFamily: displayFamily }}
            >
              Deux mains sont tendues · Servir cette belle promo, mon seul programme
            </p>
          </div>
        )}

        {/* Stage 3: Monumental Golden 106 Reveal */}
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
                fontSize: 'clamp(5rem, 17vw, 9.25rem)',
                background: `linear-gradient(180deg, #FFFBF0 0%, ${accentColor} 100%)`,
                WebkitBackgroundClip: 'text',
                WebkitTextFillColor: 'transparent',
              }}
            >
              106
            </div>

            <div
              className="animate-prosmed-rule w-36 h-px origin-center"
              style={{ backgroundColor: accentColor }}
            />

            <p
              className="animate-prosmed-rise-slow text-lg sm:text-2xl italic text-[#F8F5EE]"
              style={{ fontFamily: displayFamily }}
            >
              Atelier du professeur · Faire rayonner la 106
            </p>
          </div>
        )}
      </div>

      {/* Clear tap prompt ONLY when browser autoplay suspended audio on cold visit */}
      {soundEnabled && needsAudioGesture && phase !== 'exiting' && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            void handleSurfaceUnlock();
          }}
          className="absolute bottom-7 z-20 inline-flex items-center gap-2 text-xs font-semibold tracking-[0.12em] uppercase text-[#FFF8E7] hover:text-white transition-colors px-5 py-2.5 rounded-md border bg-[#112545]/85 backdrop-blur-sm shadow-lg cursor-pointer"
          style={{ borderColor: `${accentColor}AA` }}
        >
          <Volume2 className="w-4 h-4" style={{ color: accentColor }} />
          <span>Toucher pour lancer le battement & le son</span>
        </button>
      )}
    </div>
  );
};
