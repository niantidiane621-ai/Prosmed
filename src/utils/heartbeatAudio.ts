/**
 * Authentic Cardiology Stethoscope Heartbeat Synthesizer (S1 "LUB" + S2 "DUB")
 * Tuned for both mobile phone speakers and headphones, locked to the exact
 * QRS R-peak & T-wave of the live cardiac monitor ECG waveform.
 */

export interface HeartbeatPulseOptions {
  /** Intensity multiplier 0.5 .. 1.35 */
  intensity?: number;
}

/**
 * Triggers one deep, organic, realistic physiological cardiac cycle:
 *  - S1 ("LUB") at t = 0ms   (mitral & tricuspid closure, synced with QRS R-peak)
 *  - S2 ("DUB") at t = +255ms (aortic & pulmonary closure, end-systole)
 */
export function triggerHeartbeatSound(
  ctx: AudioContext,
  destination: AudioNode,
  options: HeartbeatPulseOptions = {}
): void {
  if (ctx.state !== 'running') return;
  const intensity = Math.max(0.45, Math.min(1.35, options.intensity ?? 1.0));
  const now = ctx.currentTime + 0.006;

  // Warm dynamics limiter on heartbeat bus so every LUB-DUB is loud, clear, and distortion-free
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.setValueAtTime(-10, now);
  comp.knee.setValueAtTime(14, now);
  comp.ratio.setValueAtTime(3.2, now);
  comp.attack.setValueAtTime(0.004, now);
  comp.release.setValueAtTime(0.14, now);

  const bus = ctx.createGain();
  bus.gain.setValueAtTime(1.22, now);
  bus.connect(comp);
  comp.connect(destination);

  const scheduleChestBeat = (
    startTime: number,
    lowStartHz: number,
    lowEndHz: number,
    midStartHz: number,
    midEndHz: number,
    durationSec: number,
    gainLevel: number,
    valveBandHz: number
  ) => {
    // Layer 1: Deep sub-bass chest wall resonance (felt on headphones & speakers)
    const subOsc = ctx.createOscillator();
    const subLp = ctx.createBiquadFilter();
    const subGain = ctx.createGain();

    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(lowStartHz, startTime);
    subOsc.frequency.exponentialRampToValueAtTime(lowEndHz, startTime + durationSec * 0.68);

    subLp.type = 'lowpass';
    subLp.frequency.setValueAtTime(155, startTime);

    subGain.gain.setValueAtTime(0.0001, startTime);
    subGain.gain.linearRampToValueAtTime(gainLevel * 1.15, startTime + 0.016);
    subGain.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec);

    subOsc.connect(subLp);
    subLp.connect(subGain);
    subGain.connect(bus);
    subOsc.start(startTime);
    subOsc.stop(startTime + durationSec + 0.025);

    // Layer 2: Warm upper-bass harmonic body (clearly audible on smartphone speakers!)
    const midOsc = ctx.createOscillator();
    const midLp = ctx.createBiquadFilter();
    const midGain = ctx.createGain();

    midOsc.type = 'triangle';
    midOsc.frequency.setValueAtTime(midStartHz, startTime);
    midOsc.frequency.exponentialRampToValueAtTime(midEndHz, startTime + durationSec * 0.58);

    midLp.type = 'lowpass';
    midLp.frequency.setValueAtTime(260, startTime);
    midLp.Q.setValueAtTime(1.25, startTime);

    midGain.gain.setValueAtTime(0.0001, startTime);
    midGain.gain.linearRampToValueAtTime(gainLevel * 0.78, startTime + 0.013);
    midGain.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec * 0.84);

    midOsc.connect(midLp);
    midLp.connect(midGain);
    midGain.connect(bus);
    midOsc.start(startTime);
    midOsc.stop(startTime + durationSec + 0.025);

    // Layer 3: Organic muffled valvular-closure acoustic pulse (band-passed chest noise)
    const noiseLen = Math.max(256, Math.floor(ctx.sampleRate * 0.09));
    const noiseBuf = ctx.createBuffer(1, noiseLen, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    let lpState = 0;
    for (let i = 0; i < noiseLen; i++) {
      const env = Math.sin((i / noiseLen) * Math.PI);
      const raw = Math.random() * 2 - 1;
      lpState = lpState * 0.72 + raw * 0.28;
      data[i] = lpState * env;
    }

    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = noiseBuf;

    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.setValueAtTime(valveBandHz, startTime);
    band.Q.setValueAtTime(1.5, startTime);

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.0001, startTime);
    noiseGain.gain.linearRampToValueAtTime(gainLevel * 0.68, startTime + 0.015);
    noiseGain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.09);

    noiseSrc.connect(band);
    band.connect(noiseGain);
    noiseGain.connect(bus);
    noiseSrc.start(startTime);
    noiseSrc.stop(startTime + 0.11);
  };

  // S1 ("LUB") — rich, deep, unmistakable primary contraction beat
  scheduleChestBeat(now, 78, 38, 132, 70, 0.22, 1.25 * intensity, 118);

  // S2 ("DUB") — crisper, tighter secondary valve closure 255ms later
  scheduleChestBeat(now + 0.255, 102, 54, 162, 92, 0.155, 0.92 * intensity, 160);
}

/**
 * Evaluates a physiologically authentic Lead-II P-Q-R-S-T electrocardiogram voltage
 * in range [-0.35 .. +1.08] for a normalized cardiac cycle phase u in [0, 1).
 *
 * Timing map (matches S1 at u = 0.24 and S2 at u = 0.505):
 *  - P wave (atrial depolarization):      u ≈ 0.115
 *  - Q dip  (septal depolarization):      u ≈ 0.205
 *  - R peak (ventricular depolarization): u ≈ 0.24   <-- S1 LUB & heart systole peak!
 *  - S dip  (late ventricular):           u ≈ 0.276
 *  - T wave (ventricular repolarization): u ≈ 0.495  <-- S2 DUB!
 */
export function evaluateEcgWaveform(phase: number): number {
  const u = ((phase % 1) + 1) % 1;
  const gauss = (center: number, width: number, amp: number) => {
    const d = (u - center) / width;
    return amp * Math.exp(-0.5 * d * d);
  };

  const pWave = gauss(0.115, 0.025, 0.14);
  const qDip = gauss(0.205, 0.01, -0.16);
  const rPeak = gauss(0.24, 0.012, 1.08);
  const sDip = gauss(0.276, 0.013, -0.3);
  const tWave = gauss(0.495, 0.044, 0.26);

  return pWave + qDip + rPeak + sDip + tWave;
}

/**
 * Evaluates the mechanical beating-heart scale bump [0..1] synchronized with S1 (u=0.24)
 * and S2 (u=0.505) so the crimson heart inside the PROSMED logo visibly contracts
 * in exact lockstep with the LUB-DUB sound and live ECG monitor trace.
 */
export function evaluateHeartBeatEnvelope(phase: number): {
  scaleBump: number;
  glowIntensity: number;
} {
  const u = ((phase % 1) + 1) % 1;

  // Primary strong systolic contraction (S1 at u = 0.24)
  let s1 = 0;
  if (u >= 0.21 && u <= 0.43) {
    const local = (u - 0.21) / 0.22;
    s1 = local < 0.2 ? local / 0.2 : Math.pow(1 - (local - 0.2) / 0.8, 2.3);
  }

  // Secondary crisp recoil beat (S2 at u = 0.505)
  let s2 = 0;
  if (u >= 0.475 && u <= 0.67) {
    const local = (u - 0.475) / 0.195;
    s2 = (local < 0.22 ? local / 0.22 : Math.pow(1 - (local - 0.22) / 0.78, 2.1)) * 0.54;
  }

  const combined = Math.min(1, s1 + s2);
  return {
    scaleBump: combined,
    glowIntensity: Math.min(1, s1 * 1.0 + s2 * 0.62),
  };
}
