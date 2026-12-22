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

type SplashPhase = 'heartbeat' | 'dedication' | 'exiting';

const BEAT_PERIOD_MS = 940; // ~64 BPM — solemn, noble, deeply felt cardiac rhythm
const TOTAL_HEARTBEATS = 6;
const HEARTBEAT_PHASE_END_MS = BEAT_PERIOD_MS * TOTAL_HEARTBEATS + 380; // ~6020ms
const EXIT_START_MS = 10400;
const COMPLETE_MS = 11500;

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
      } else if (elapsed >= HEARTBEAT_PHASE_END_MS) {
        nextPhase = 'dedication';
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
          const beatIntensity = 0.94 + beatIndex * 0.06;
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
              : Math.max(0.28, 1 - (elapsed - HEARTBEAT_PHASE_END_MS) / 1600);

          if (ecgOpacity > 0.005) {
            ctx.globalAlpha = ecgOpacity;
            const baselineY = cssH * 0.62;
            const amplitude = cssH * 0.45;

            // Ultra-refined subtle baseline horizon fading cleanly at both ends
            const baseGrad = ctx.createLinearGradient(0, 0, cssW, 0);
            baseGrad.addColorStop(0, 'rgba(230, 196, 114, 0)');
            baseGrad.addColorStop(0.15, 'rgba(230, 196, 114, 0.16)');
            baseGrad.addColorStop(0.85, 'rgba(230, 196, 114, 0.16)');
            baseGrad.addColorStop(1, 'rgba(230, 196, 114, 0)');
            ctx.strokeStyle = baseGrad;
            ctx.lineWidth = 0.9;
            ctx.beginPath();
            ctx.moveTo(0, baselineY);
            ctx.lineTo(cssW, baselineY);
            ctx.stroke();

            // Clean, surgical cardiac monitor sweep: 3 crisp cycles per screen width (2 full sweeps across 6 beats)
            const cyclesPerScreen = 3;
            const headFraction =
              rawCycle < cyclesPerScreen
                ? rawCycle / cyclesPerScreen
                : (rawCycle % cyclesPerScreen) / cyclesPerScreen;
            const hasWrapped = rawCycle >= cyclesPerScreen;
            const eraseGap = 0.085;
            const segments = Math.max(240, Math.floor(cssW * 0.9));

            const flattenMix =
              elapsed > HEARTBEAT_PHASE_END_MS
                ? Math.min(1, (elapsed - HEARTBEAT_PHASE_END_MS) / 1000)
                : 0;

            for (let i = 0; i < segments; i++) {
              const n0 = i / segments;
              const n1 = (i + 1) / segments;
              if (!hasWrapped && n0 > headFraction) break;

              const distBehind = (headFraction - n0 + 1) % 1;
              if (hasWrapped && distBehind > 1 - eraseGap) continue;

              const persistence = hasWrapped
                ? Math.pow(1 - distBehind / (1 - eraseGap), 1.45)
                : Math.max(0.18, Math.pow(1 - Math.min(1, distBehind), 1.2));
              const edgeFade = Math.min(1, Math.min(n0 / 0.06, (1 - n0) / 0.06));
              const alpha = persistence * edgeFade;

              const c0 = n0 * cyclesPerScreen;
              const c1 = n1 * cyclesPerScreen;
              const v0 = evaluateEcgWaveform(c0) * (1 - flattenMix * 0.78);
              const v1 = evaluateEcgWaveform(c1) * (1 - flattenMix * 0.78);
              const x0 = n0 * cssW;
              const x1 = n1 * cssW;
              const y0 = baselineY - v0 * amplitude;
              const y1 = baselineY - v1 * amplitude;

              // Subtle refined golden-white trace (clean & crisp, zero heavy smudge)
              ctx.strokeStyle = `rgba(255, 241, 200, ${(alpha * 0.96).toFixed(3)})`;
              ctx.lineWidth = 1.95;
              ctx.lineCap = 'round';
              ctx.beginPath();
              ctx.moveTo(x0, y0);
              ctx.lineTo(x1, y1);
              ctx.stroke();
            }

            // Crisp luminous monitor scan beam dot
            const headX = headFraction * cssW;
            const tipV = evaluateEcgWaveform(headFraction * cyclesPerScreen) * (1 - flattenMix * 0.78);
            const tipY = baselineY - tipV * amplitude;
            const peakBoost = Math.max(0, tipV);

            const haloR = 10 + peakBoost * 12;
            const tipHalo = ctx.createRadialGradient(headX, tipY, 0, headX, tipY, haloR);
            tipHalo.addColorStop(0, 'rgba(255, 254, 246, 0.98)');
            tipHalo.addColorStop(0.4, 'rgba(244, 206, 122, 0.65)');
            tipHalo.addColorStop(1, 'rgba(212, 175, 95, 0)');

            ctx.fillStyle = tipHalo;
            ctx.beginPath();
            ctx.arc(headX, tipY, haloR, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = '#FFFFFF';
            ctx.beginPath();
            ctx.arc(headX, tipY, 2.6 + peakBoost * 1.2, 0, Math.PI * 2);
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
        // Align just ahead of Beat 1 R-peak (~190ms) so the first LUB-DUB sounds instantaneously
        startTimeRef.current = performance.now() - 190;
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
        data-sound-toggle="true"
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
        {/* Beating crimson heart emblem + live inner-heart ECG monitor + shockwave ring */}
        <div
          className={`relative flex flex-col items-center transition-all duration-1000 ease-out ${
            phase === 'heartbeat'
              ? 'opacity-100 translate-y-0 scale-100'
              : 'opacity-92 -translate-y-2 scale-[0.82]'
          }`}
        >
          <div className="relative flex items-center justify-center">
            {shockwaveKey > 0 && phase === 'heartbeat' && (
              <span
                key={`ring-a-${shockwaveKey}`}
                aria-hidden="true"
                className="animate-ecg-shockwave pointer-events-none absolute w-36 h-36 sm:w-44 sm:h-44 rounded-full border"
                style={{ borderColor: `${accentColor}88` }}
              />
            )}

            <div className="relative">
              <ProsmedEmblem
                logoUrl={logoUrl}
                primaryColor={primaryColor}
                accentColor={accentColor}
                size={152}
                inverted
                heartbeatBump={phase === 'heartbeat' ? beatState.bump : 0}
                ecgClockCycles={beatState.cycles}
              />
            </div>
          </div>
        </div>

        {/* Live 60fps Canvas ECG Trace translating each heartbeat into a crisp P-QRS-T wave */}
        <div
          className={`w-full max-w-2xl transition-all duration-900 ease-out ${
            phase === 'heartbeat' ? 'mt-4 sm:mt-6 opacity-100' : 'mt-2 opacity-55'
          }`}
        >
          <canvas
            ref={canvasRef}
            aria-label="Tracé électrocardiogramme animé synchronisé avec les battements du cœur"
            className="w-full h-[96px] sm:h-[116px] block"
          />
        </div>

        {/* Heartfelt Dedication blooming progressively across the 6 heartbeats & glowing through the climax */}
        <div className="mt-3 sm:mt-4 flex flex-col items-center space-y-3.5 max-w-2xl px-3">
          <p
            className="animate-prosmed-rise text-lg sm:text-2xl italic leading-snug text-[#F8F5EE]"
            style={{ fontFamily: displayFamily, textWrap: 'balance' }}
          >
            En réalité, mon cœur ne bat que pour toi, Altesse
          </p>

          {(beatState.beatCount >= 3 || phase !== 'heartbeat') && (
            <h2
              className="animate-prosmed-verse font-semibold leading-[1.12] tracking-tight"
              style={{
                fontFamily: displayFamily,
                fontSize: 'clamp(2.25rem, 6.8vw, 4rem)',
                background: `linear-gradient(180deg, #FFFDF7 0%, #F6E2B3 58%, ${accentColor} 100%)`,
                WebkitBackgroundClip: 'text',
                WebkitTextFillColor: 'transparent',
              }}
            >
              Je t’aime
            </h2>
          )}

          {(beatState.beatCount >= 5 || phase !== 'heartbeat') && (
            <>
              <div
                className="animate-prosmed-rule w-28 h-px origin-center"
                style={{ backgroundColor: accentColor }}
              />
              <p
                className="animate-prosmed-rise text-lg sm:text-2xl italic text-[#FFF6E3] leading-snug"
                style={{ fontFamily: displayFamily, textWrap: 'balance' }}
              >
                Tu es la reine de mon cœur ❤️
              </p>
            </>
          )}
        </div>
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
