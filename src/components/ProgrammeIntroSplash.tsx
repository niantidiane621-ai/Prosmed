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
  const [beatState, setBeatState] = useState<{
    bump: number;
    glow: number;
    beatCount: number;
    cycles: number;
  }>({
    bump: 0,
    glow: 0,
    beatCount: 0,
    cycles: 0,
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

  // Single unified 60fps master clock: synchronizes logo heart beat, inner-heart monitor,
  // shockwaves, full-width cardiac monitor ECG, physiological LUB-DUB audio, and Symphonie 106 swell.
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

      // Swell Symphonie 106 right as "Un cœur bat pour la 106" blooms out of the final beat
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
          const beatIntensity = 0.88 + beatIndex * 0.1;
          onHeartbeatRef.current(beatIntensity);
          setShockwaveKey((k) => k + 1);
        }

        const { scaleBump, glowIntensity } = evaluateHeartBeatEnvelope(cyclePhase);
        setBeatState({
          bump: scaleBump,
          glow: glowIntensity,
          beatCount: Math.min(TOTAL_HEARTBEATS, lastFiredBeatRef.current + 1),
          cycles: rawCycle,
        });
      } else {
        setBeatState((prev) => ({
          bump: 0,
          glow: 0,
          beatCount: prev.beatCount,
          cycles: rawCycle,
        }));
      }

      // Draw 60fps real cardiac-monitor ECG oscilloscope synchronized with the heartbeats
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

          const ecgOpacity =
            elapsed < HEARTBEAT_PHASE_END_MS
              ? Math.min(1, elapsed / 320)
              : elapsed < VERSE_TO_106_MS
                ? Math.max(0.32, 1 - (elapsed - HEARTBEAT_PHASE_END_MS) / 1400)
                : Math.max(0, 0.32 * (1 - (elapsed - VERSE_TO_106_MS) / 900));

          if (ecgOpacity > 0.005) {
            ctx.globalAlpha = ecgOpacity;
            const baselineY = cssH * 0.62;
            const amplitude = cssH * 0.48;

            // Delicate faded golden medical ECG millimeter grid
            const gridGrad = ctx.createLinearGradient(0, 0, cssW, 0);
            gridGrad.addColorStop(0, 'rgba(212, 175, 95, 0)');
            gridGrad.addColorStop(0.12, 'rgba(212, 175, 95, 0.1)');
            gridGrad.addColorStop(0.5, 'rgba(212, 175, 95, 0.16)');
            gridGrad.addColorStop(0.88, 'rgba(212, 175, 95, 0.1)');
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
            ctx.strokeStyle = 'rgba(230, 196, 114, 0.24)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(0, baselineY);
            ctx.lineTo(cssW, baselineY);
            ctx.stroke();

            // Authentic cardiac monitor phosphor-sweep across 4 cycles per full width
            const cyclesPerScreen = TOTAL_HEARTBEATS;
            const headFraction = rawCycle < cyclesPerScreen ? rawCycle / cyclesPerScreen : (rawCycle % cyclesPerScreen) / cyclesPerScreen;
            const hasWrapped = rawCycle >= cyclesPerScreen;
            const eraseGap = 0.075;
            const segments = Math.max(240, Math.floor(cssW * 0.85));

            const flattenMix =
              elapsed > HEARTBEAT_PHASE_END_MS
                ? Math.min(1, (elapsed - HEARTBEAT_PHASE_END_MS) / 1100)
                : 0;

            for (let i = 0; i < segments; i++) {
              const n0 = i / segments;
              const n1 = (i + 1) / segments;
              if (!hasWrapped && n0 > headFraction) break;

              const distBehind = (headFraction - n0 + 1) % 1;
              if (hasWrapped && distBehind > 1 - eraseGap) continue;

              const persistence = hasWrapped
                ? Math.pow(1 - distBehind / (1 - eraseGap), 1.35)
                : Math.max(0.24, Math.pow(1 - Math.min(1, distBehind), 1.15));

              const c0 = n0 * cyclesPerScreen;
              const c1 = n1 * cyclesPerScreen;
              const v0 = evaluateEcgWaveform(c0) * (1 - flattenMix * 0.72);
              const v1 = evaluateEcgWaveform(c1) * (1 - flattenMix * 0.72);
              const x0 = n0 * cssW;
              const x1 = n1 * cssW;
              const y0 = baselineY - v0 * amplitude;
              const y1 = baselineY - v1 * amplitude;

              // Outer ruby-gold phosphor glow on R-peaks & bright tail
              ctx.strokeStyle = `rgba(235, 112, 128, ${(persistence * 0.42).toFixed(3)})`;
              ctx.lineWidth = 6.5;
              ctx.lineCap = 'round';
              ctx.beginPath();
              ctx.moveTo(x0, y0);
              ctx.lineTo(x1, y1);
              ctx.stroke();

              // Crisp bright golden-ivory monitor trace
              ctx.strokeStyle = `rgba(255, 240, 196, ${(0.22 + persistence * 0.78).toFixed(3)})`;
              ctx.lineWidth = 2.3;
              ctx.lineCap = 'round';
              ctx.beginPath();
              ctx.moveTo(x0, y0);
              ctx.lineTo(x1, y1);
              ctx.stroke();
            }

            // Luminous moving monitor scan beam tip
            const headX = headFraction * cssW;
            const tipV = evaluateEcgWaveform(headFraction * cyclesPerScreen) * (1 - flattenMix * 0.72);
            const tipY = baselineY - tipV * amplitude;
            const peakBoost = Math.max(0, tipV);

            const haloR = 14 + peakBoost * 20;
            const tipHalo = ctx.createRadialGradient(headX, tipY, 0, headX, tipY, haloR);
            tipHalo.addColorStop(0, 'rgba(255, 253, 242, 0.98)');
            tipHalo.addColorStop(0.32, 'rgba(244, 206, 122, 0.8)');
            tipHalo.addColorStop(0.68, 'rgba(230, 86, 108, 0.3)');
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
      {/* Architectural FMPOS UCAD facade clearly visible as a prestige vitrine backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden"
      >
        <img
          src={FACULTY_COURTYARD_URL}
          alt=""
          className="w-full h-full object-cover object-[34%_42%] opacity-[0.28] scale-[1.03]"
        />
        <div
          className="absolute inset-0"
          style={{
            background: `radial-gradient(ellipse at 50% 44%, ${primaryColor}70 0%, ${darkCanvas}D4 58%, ${darkCanvas}F2 95%)`,
          }}
        />
      </div>

      {/* Cardiac ambient aura that breathes in exact lockstep with the heartbeat */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 transition-opacity duration-150"
        style={{
          background: `radial-gradient(circle at 50% 42%, rgba(226, 88, 108, ${(0.08 + beatState.glow * 0.26).toFixed(3)}) 0%, ${accentColor}22 30%, transparent 66%)`,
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
        className="absolute top-5 left-5 sm:top-6 sm:left-6 z-20 inline-flex items-center gap-1.5 text-xs font-medium text-white/85 hover:text-white transition-colors px-3 py-1.5 rounded-md border border-white/20 bg-[#0A1A36]/55 backdrop-blur-sm cursor-pointer"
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
        className="absolute top-5 right-5 sm:top-6 sm:right-6 z-20 text-xs font-medium text-white/70 hover:text-white transition-colors px-3 py-1.5 rounded-md cursor-pointer"
      >
        Passer
      </button>

      {/* Central Theatrical Stage */}
      <div className="relative z-10 w-full max-w-3xl flex flex-col items-center justify-center text-center">
        {/* Stage 1 & 2 Emblem: Beating crimson heart core + live inner-heart ECG monitor + shockwave rings */}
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
                size={156}
                inverted
                heartbeatBump={phase === 'heartbeat' ? beatState.bump : 0}
                ecgClockCycles={beatState.cycles}
              />
            </div>
          </div>

          <div className="mt-5 text-[11px] sm:text-xs font-semibold tracking-[0.32em] uppercase text-white/80">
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
