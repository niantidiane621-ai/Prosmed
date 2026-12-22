import React, { useEffect, useRef } from 'react';
import { evaluateEcgWaveform } from '../utils/heartbeatAudio';

interface LiveEcgMonitorLineProps {
  /** Primary trace color in RGB triple, defaults to warm luminous gold-ivory */
  accentHex?: string;
  className?: string;
}

const BEAT_PERIOD_MS = 940; // ~64 BPM — synchronized with the emblem's cardiac rhythm
const CYCLES_PER_SWEEP = 3.2;
const ERASE_GAP = 0.085;

/**
 * Crystal-clear, bedside-monitor-grade live ECG trace line.
 * Renders a continuous left-to-right phosphor sweep with an erase bar,
 * authentic Lead-II P-Q-R-S-T complexes, and a luminous scan-beam tip.
 */
export const LiveEcgMonitorLine: React.FC<LiveEcgMonitorLineProps> = ({
  accentHex = '#E8C574',
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof window === 'undefined') return;

    const reducedMotion =
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;

    const drawFrame = (nowMs: number) => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      const cssW = Math.max(180, Math.floor(rect.width));
      const cssH = Math.max(28, Math.floor(rect.height));

      if (
        canvas.width !== Math.floor(cssW * dpr) ||
        canvas.height !== Math.floor(cssH * dpr)
      ) {
        canvas.width = Math.floor(cssW * dpr);
        canvas.height = Math.floor(cssH * dpr);
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, cssW, cssH);

      const baselineY = cssH * 0.66;
      const amplitude = cssH * 0.52;

      // Delicate faded isoelectric horizon line
      const baseGrad = ctx.createLinearGradient(0, 0, cssW, 0);
      baseGrad.addColorStop(0, 'rgba(232, 197, 116, 0.08)');
      baseGrad.addColorStop(0.12, 'rgba(232, 197, 116, 0.28)');
      baseGrad.addColorStop(0.88, 'rgba(232, 197, 116, 0.28)');
      baseGrad.addColorStop(1, 'rgba(232, 197, 116, 0.08)');
      ctx.strokeStyle = baseGrad;
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.moveTo(0, baselineY);
      ctx.lineTo(cssW, baselineY);
      ctx.stroke();

      const segments = Math.max(220, Math.floor(cssW * 0.95));

      if (reducedMotion) {
        ctx.strokeStyle = accentHex;
        ctx.lineWidth = 1.65;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        for (let i = 0; i <= segments; i++) {
          const n = i / segments;
          const v = evaluateEcgWaveform(n * CYCLES_PER_SWEEP);
          const x = n * cssW;
          const y = baselineY - v * amplitude;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.restore();
        return;
      }

      const rawCycles = nowMs / BEAT_PERIOD_MS;
      const headFraction = (rawCycles % CYCLES_PER_SWEEP) / CYCLES_PER_SWEEP;

      for (let i = 0; i < segments; i++) {
        const n0 = i / segments;
        const n1 = (i + 1) / segments;
        const distBehind = (headFraction - n0 + 1) % 1;

        // Clean bedside-monitor erase gap immediately ahead of the live beam
        if (distBehind > 1 - ERASE_GAP) continue;

        const persistence = Math.pow(1 - distBehind / (1 - ERASE_GAP), 1.55);
        const edgeFade = Math.min(1, Math.min(n0 / 0.04, (1 - n0) / 0.04));
        const alpha = persistence * edgeFade;
        if (alpha < 0.02) continue;

        const v0 = evaluateEcgWaveform(n0 * CYCLES_PER_SWEEP);
        const v1 = evaluateEcgWaveform(n1 * CYCLES_PER_SWEEP);
        const x0 = n0 * cssW;
        const x1 = n1 * cssW;
        const y0 = baselineY - v0 * amplitude;
        const y1 = baselineY - v1 * amplitude;

        // Soft golden phosphor glow for high legibility over the architectural photo
        ctx.strokeStyle = `rgba(232, 197, 116, ${(alpha * 0.36).toFixed(3)})`;
        ctx.lineWidth = 3.6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();

        // Crisp, limpid luminous gold-ivory core trace
        ctx.strokeStyle = `rgba(255, 246, 218, ${(alpha * 0.98).toFixed(3)})`;
        ctx.lineWidth = 1.65;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();
      }

      // Luminous live scan-beam tip
      const headX = headFraction * cssW;
      const headV = evaluateEcgWaveform(headFraction * CYCLES_PER_SWEEP);
      const headY = baselineY - headV * amplitude;
      const peakGlow = Math.max(0, headV);

      const haloR = 7 + peakGlow * 8;
      const halo = ctx.createRadialGradient(headX, headY, 0, headX, headY, haloR);
      halo.addColorStop(0, 'rgba(255, 255, 255, 0.98)');
      halo.addColorStop(0.42, 'rgba(238, 203, 120, 0.72)');
      halo.addColorStop(1, 'rgba(232, 197, 116, 0)');

      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(headX, headY, haloR, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(headX, headY, 2.0 + peakGlow * 0.9, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
      rafId = window.requestAnimationFrame(drawFrame);
    };

    rafId = window.requestAnimationFrame(drawFrame);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [accentHex]);

  return (
    <canvas
      ref={canvasRef}
      aria-label="Tracé ECG animé en direct"
      className={`block w-full h-9 sm:h-10 ${className}`}
    />
  );
};
