/**
 * Physiological Cardiac Sound Synthesizer (S1 "LUB" + S2 "DUB")
 * Designed to trigger in exact millisecond synchronization with the
 * live canvas ECG P-Q-R-S-T waveform and beating heart inside the PROSMED emblem.
 */

export interface HeartbeatPulseOptions {
  /** Intensity multiplier 0.5 .. 1.3 (allows dramatic crescendo toward beat 4) */
  intensity?: number;
  /** Subtle warm golden chime resonance on R-peak for cinema elegance */
  withChime?: boolean;
}

/**
 * Triggers one authentic physiological cardiac cycle (S1 LUB at t=0, S2 DUB at t=+275ms)
 * on the given AudioContext. Uses layered pitch-swept chest sub-bass, muffled valve-closure
 * impulse noise, and optional warm golden R-peak harmonic resonance.
 */
export function triggerHeartbeatSound(
  ctx: AudioContext,
  destination: AudioNode,
  options: HeartbeatPulseOptions = {}
): void {
  if (ctx.state !== 'running') return;
  const intensity = Math.max(0.4, Math.min(1.35, options.intensity ?? 1.0));
  const withChime = options.withChime ?? true;
  const now = ctx.currentTime + 0.008;

  const scheduleThump = (
    startTime: number,
    startHz: number,
    endHz: number,
    durationSec: number,
    gainLevel: number,
    noiseFreq: number
  ) => {
    // 1. Deep chest-cavity fundamental thump (low-frequency membrane resonance)
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    const lowpass = ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.setValueAtTime(145, startTime);
    lowpass.Q.setValueAtTime(1.1, startTime);

    osc.type = 'sine';
    osc.frequency.setValueAtTime(startHz, startTime);
    osc.frequency.exponentialRampToValueAtTime(endHz, startTime + durationSec * 0.72);

    oscGain.gain.setValueAtTime(0.0001, startTime);
    oscGain.gain.linearRampToValueAtTime(gainLevel, startTime + 0.016);
    oscGain.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec);

    osc.connect(lowpass);
    lowpass.connect(oscGain);
    oscGain.connect(destination);

    osc.start(startTime);
    osc.stop(startTime + durationSec + 0.02);

    // 2. Warm chest-wall sub harmonic for tactile low-end weight on phones & speakers
    const subOsc = ctx.createOscillator();
    const subGain = ctx.createGain();
    subOsc.type = 'triangle';
    subOsc.frequency.setValueAtTime(startHz * 1.48, startTime);
    subOsc.frequency.exponentialRampToValueAtTime(endHz * 1.15, startTime + durationSec * 0.55);

    const subLp = ctx.createBiquadFilter();
    subLp.type = 'lowpass';
    subLp.frequency.setValueAtTime(160, startTime);

    subGain.gain.setValueAtTime(0.0001, startTime);
    subGain.gain.linearRampToValueAtTime(gainLevel * 0.36, startTime + 0.012);
    subGain.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec * 0.8);

    subOsc.connect(subLp);
    subLp.connect(subGain);
    subGain.connect(destination);

    subOsc.start(startTime);
    subOsc.stop(startTime + durationSec + 0.02);

    // 3. Muffled valve-closure acoustic impulse (short filtered noise burst)
    const noiseLen = Math.max(256, Math.floor(ctx.sampleRate * 0.075));
    const noiseBuf = ctx.createBuffer(1, noiseLen, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < noiseLen; i++) {
      const env = Math.sin((i / noiseLen) * Math.PI);
      data[i] = (Math.random() * 2 - 1) * env;
    }

    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = noiseBuf;

    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.setValueAtTime(noiseFreq, startTime);
    band.Q.setValueAtTime(1.4, startTime);

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.0001, startTime);
    noiseGain.gain.linearRampToValueAtTime(gainLevel * 0.28, startTime + 0.014);
    noiseGain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.075);

    noiseSrc.connect(band);
    band.connect(noiseGain);
    noiseGain.connect(destination);

    noiseSrc.start(startTime);
    noiseSrc.stop(startTime + 0.09);
  };

  // S1 ("LUB") — mitral & tricuspid closure, synced with QRS R-peak
  scheduleThump(now, 66, 34, 0.19, 0.92 * intensity, 92);

  // S2 ("DUB") — aortic & pulmonary closure, 265ms later at end-systole
  scheduleThump(now + 0.265, 86, 46, 0.14, 0.64 * intensity, 128);

  // Subtle cinematic golden ECG R-peak resonance (soft musical Eb5/Bb5 shimmer)
  if (withChime) {
    const chime = ctx.createOscillator();
    const chimeGain = ctx.createGain();
    chime.type = 'sine';
    chime.frequency.setValueAtTime(622.25, now); // Eb5 — matches Symphonie 106 key (Eb major / C minor)!

    chimeGain.gain.setValueAtTime(0.0001, now);
    chimeGain.gain.linearRampToValueAtTime(0.042 * intensity, now + 0.015);
    chimeGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);

    chime.connect(chimeGain);
    chimeGain.connect(destination);
    chime.start(now);
    chime.stop(now + 0.45);
  }
}

/**
 * Evaluates a physiologically authentic P-Q-R-S-T electrocardiogram voltage
 * in range [-0.35 .. +1.05] for a normalized cardiac cycle phase u in [0, 1).
 *
 * Timing map (matches S1 at u = 0.24 and S2 at u = 0.52):
 *  - P wave (atrial depolarization):      u ≈ 0.11
 *  - Q dip  (septal depolarization):      u ≈ 0.205
 *  - R peak (ventricular depolarization): u ≈ 0.24  <-- S1 LUB & heart systole peak!
 *  - S dip  (late ventricular):           u ≈ 0.28
 *  - T wave (ventricular repolarization): u ≈ 0.50  <-- S2 DUB!
 */
export function evaluateEcgWaveform(phase: number): number {
  const u = ((phase % 1) + 1) % 1;
  const gauss = (center: number, width: number, amp: number) => {
    const d = (u - center) / width;
    return amp * Math.exp(-0.5 * d * d);
  };

  const pWave = gauss(0.11, 0.026, 0.14);
  const qDip = gauss(0.206, 0.011, -0.15);
  const rPeak = gauss(0.24, 0.013, 1.04);
  const sDip = gauss(0.278, 0.014, -0.28);
  const tWave = gauss(0.495, 0.046, 0.25);

  return pWave + qDip + rPeak + sDip + tWave;
}

/**
 * Evaluates the mechanical beating-heart scale bump [0..1] synchronized with S1 (u=0.24)
 * and S2 (u=0.52) so the crimson heart inside the PROSMED logo visibly thumps in lockstep
 * with both the audio LUB-DUB and the canvas ECG trace.
 */
export function evaluateHeartBeatEnvelope(phase: number): {
  scaleBump: number;
  glowIntensity: number;
} {
  const u = ((phase % 1) + 1) % 1;

  // Primary strong systolic contraction (S1 at u = 0.24)
  let s1 = 0;
  if (u >= 0.21 && u <= 0.44) {
    const local = (u - 0.21) / 0.23;
    s1 = local < 0.22 ? local / 0.22 : Math.pow(1 - (local - 0.22) / 0.78, 2.2);
  }

  // Secondary gentle recoil beat (S2 at u = 0.51)
  let s2 = 0;
  if (u >= 0.48 && u <= 0.68) {
    const local = (u - 0.48) / 0.2;
    s2 = (local < 0.24 ? local / 0.24 : Math.pow(1 - (local - 0.24) / 0.76, 2.1)) * 0.48;
  }

  const combined = Math.min(1, s1 + s2);
  return {
    scaleBump: combined,
    glowIntensity: Math.min(1, s1 * 1.0 + s2 * 0.55),
  };
}
