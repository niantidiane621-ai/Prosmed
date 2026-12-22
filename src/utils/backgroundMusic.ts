export type MusicTrackId = 'signature' | 'piano' | 'warm' | 'uplifting' | 'custom' | 'none';

export interface MusicPresetInfo {
  id: Exclude<MusicTrackId, 'custom' | 'none'>;
  label: string;
  description: string;
}

export const MUSIC_PRESETS: MusicPresetInfo[] = [
  {
    id: 'signature',
    label: 'Symphonie 106 · Studio Cinéma',
    description:
      'Grand piano feutré, kora acoustique, cordes chaleureuses et pulsation cinématique moderne',
  },
  {
    id: 'piano',
    label: 'Piano feutré · Émotion',
    description: 'Piano acoustique réaliste et réverbération de salle pour un rendu intime',
  },
  {
    id: 'uplifting',
    label: 'Élan 106 · Moderne & Inspirant',
    description: 'Rythme organique léger, guitare kora et cordes lumineuses pleines d’énergie',
  },
  {
    id: 'warm',
    label: 'Gala & Prestige',
    description: 'Ensemble de violoncelles et nappes veloutées, solennel et apaisant',
  },
];

export interface VoiceDuckWindow {
  startSec: number; // relative to playback start (0 = now)
  endSec: number;   // relative to playback start
}

interface TrackStartOptions {
  ctx: AudioContext;
  destination: AudioNode;
  trackId: MusicTrackId;
  durationSec: number;
  volumePercent: number; // 0..100
  duckForVoice: boolean;
  /** Optional exact spoken intervals (relative to playback start) for automatic cinema ducking & swells */
  voiceWindows?: VoiceDuckWindow[];
  /** Optional playback start offset in seconds so scrubbing continues the score smoothly */
  startOffsetSec?: number;
  customMusicBuffer?: AudioBuffer | null;
}

// =============================================================================
// ACOUSTIC PHYSICAL-MODELING STUDIO SCORE ENGINE
// Pre-renders stereo studio buffers (Felt Grand Piano, Karplus-Strong Kora,
// Vibrato Bowed Cello/Strings, Organic Acoustic Pulse & True Stereo Hall Reverb)
// Cached in memory so playback & video export start instantaneously.
// =============================================================================

const RENDER_RATE = 32000; // Crisp 16 kHz bandwidth, fast first render (~120 ms)
const renderedStereoCache = new Map<string, { left: Float32Array; right: Float32Array; sampleRate: number }>();

// Deterministic PRNG so the score sounds consistently musical every time
function createRng(seed = 1062027): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function panGains(pan: number): [number, number] {
  const clamped = Math.max(-1, Math.min(1, pan));
  const angle = ((clamped + 1) * Math.PI) / 4;
  return [Math.cos(angle), Math.sin(angle)];
}

/**
 * Adds a realistic Studio Felt Grand Piano note directly into stereo PCM buffers.
 * Uses multi-string unison beating, physically stretched inharmonic partials
 * with frequency-dependent per-partial decay, and a soft felt-hammer thump.
 */
function addFeltPianoNote(
  left: Float32Array,
  right: Float32Array,
  sr: number,
  startSec: number,
  freq: number,
  durSec: number,
  velocity: number,
  pan: number,
  rng: () => number
): void {
  const startIdx = Math.floor(startSec * sr);
  if (startIdx >= left.length) return;
  const maxSamples = Math.min(left.length - startIdx, Math.floor(durSec * sr));
  if (maxSamples <= 16) return;

  const [gL, gR] = panGains(pan);
  const inharmonicity = 0.00014;
  // Felt piano harmonic spectrum (warm fundamental, gentle upper overtones)
  const partialWeights = [1.0, 0.44, 0.22, 0.10, 0.048, 0.022];
  const partialDecays = [1.0, 1.45, 2.2, 3.4, 5.1, 7.2];

  // Pre-compute phase increments and decay multipliers for fast inner loop
  const partials: {
    w1: number;
    w2: number;
    amp: number;
    decayRate: number;
    p1: number;
    p2: number;
  }[] = [];

  for (let n = 1; n <= partialWeights.length; n++) {
    const f = freq * n * Math.sqrt(1 + inharmonicity * n * n);
    if (f > sr * 0.44) break;
    // Slight unison string beating (2 strings per note)
    const detuneHz = 0.28 + n * 0.08;
    const baseDecay = (1.15 / Math.max(0.7, durSec)) * partialDecays[n - 1] * (0.75 + freq / 700);
    partials.push({
      w1: (2 * Math.PI * (f - detuneHz * 0.5)) / sr,
      w2: (2 * Math.PI * (f + detuneHz * 0.5)) / sr,
      amp: partialWeights[n - 1] * (n > 2 ? 0.55 + 0.45 * velocity : 1.0),
      decayRate: baseDecay / sr,
      p1: rng() * 0.2,
      p2: rng() * 0.2,
    });
  }

  const attackSamples = Math.max(12, Math.floor(0.011 * sr));
  const hammerSamples = Math.floor(0.022 * sr);
  let hammerLp = 0;
  let envDecay = 1.0;
  const masterDecay = Math.exp(-3.6 / Math.max(1, maxSamples));

  const pEnvs = partials.map((p) => ({
    val: p.amp,
    mul: Math.exp(-p.decayRate),
  }));

  for (let i = 0; i < maxSamples; i++) {
    let sample = 0;
    for (let k = 0; k < partials.length; k++) {
      const p = partials[k];
      const pe = pEnvs[k];
      sample += (Math.sin(p.p1) + 0.65 * Math.sin(p.p2)) * 0.6 * pe.val;
      p.p1 += p.w1;
      p.p2 += p.w2;
      pe.val *= pe.mul;
    }

    // Soft wooden felt hammer thump right at strike
    if (i < hammerSamples) {
      const white = rng() * 2 - 1;
      hammerLp = hammerLp * 0.84 + white * 0.16;
      const hEnv = Math.sin((i / hammerSamples) * Math.PI);
      sample += hammerLp * hEnv * 0.18;
    }

    const attack = i < attackSamples ? i / attackSamples : 1.0;
    const tailFade = i > maxSamples - 800 ? (maxSamples - i) / 800 : 1.0;
    const out = sample * attack * tailFade * envDecay * velocity * 0.24;
    envDecay *= masterDecay;

    const idx = startIdx + i;
    left[idx] += out * gL;
    right[idx] += out * gR;
  }
}

/**
 * Adds a genuine physical-modeling acoustic West-African Kora / Nylon Harp pluck
 * via fractional-delay Karplus-Strong waveguide synthesis + warm calabash resonance.
 */
function addKoraPluck(
  left: Float32Array,
  right: Float32Array,
  sr: number,
  startSec: number,
  freq: number,
  durSec: number,
  velocity: number,
  pan: number,
  rng: () => number,
  brightness = 0.56
): void {
  const startIdx = Math.floor(startSec * sr);
  if (startIdx >= left.length || freq < 80) return;
  const maxSamples = Math.min(left.length - startIdx, Math.floor(durSec * sr));
  if (maxSamples <= 32) return;

  const exactPeriod = sr / freq;
  const N = Math.max(8, Math.floor(exactPeriod));
  const frac = exactPeriod - N;
  const ring = new Float32Array(N + 2);

  // Warm thumb-pluck excitation: lowpass-filtered noise blended with soft sine body
  let lp = 0;
  let mean = 0;
  for (let i = 0; i < N; i++) {
    const raw = rng() * 2 - 1;
    lp = lp * 0.58 + raw * 0.42;
    const thumbWave = Math.sin((2 * Math.PI * i) / N) * 0.45;
    ring[i] = (lp * 0.68 + thumbWave) * Math.sin((Math.PI * i) / N);
    mean += ring[i];
  }
  mean /= N;
  for (let i = 0; i < N; i++) {
    ring[i] -= mean; // Remove DC offset
  }

  const [gL, gR] = panGains(pan);
  const damping = 0.9935 - Math.min(0.008, (freq / 2400) * 0.005);
  let ptr = 0;
  let prev = 0;
  let bodyLp1 = 0;
  let bodyLp2 = 0;
  const attackSamples = Math.max(8, Math.floor(0.0045 * sr));

  for (let i = 0; i < maxSamples; i++) {
    const nextPtr = (ptr + 1) % N;
    // Fractional delay interpolation for studio-accurate tuning
    const current = ring[ptr] * (1 - frac) + ring[nextPtr] * frac;
    const filtered = damping * (brightness * current + (1 - brightness) * prev);
    prev = current;
    ring[ptr] = filtered;
    ptr = nextPtr;

    // Subtle calabash gourd woody warmth resonance
    bodyLp1 = bodyLp1 * 0.91 + current * 0.09;
    bodyLp2 = bodyLp2 * 0.97 + current * 0.03;
    const shaped = current * 0.65 + (bodyLp1 - bodyLp2) * 0.55;

    const atk = i < attackSamples ? i / attackSamples : 1.0;
    const rel = i > maxSamples - 1200 ? (maxSamples - i) / 1200 : 1.0;
    const out = shaped * atk * rel * velocity * 0.22;

    const idx = startIdx + i;
    left[idx] += out * gL;
    right[idx] += out * gR;
  }
}

/**
 * Adds a lush, velvet bowed string ensemble voice (cello / viola / violin)
 * with delayed organic vibrato, multi-player stereo chorus, and warm harmonic profile.
 */
function addBowedStringPad(
  left: Float32Array,
  right: Float32Array,
  sr: number,
  startSec: number,
  freq: number,
  durSec: number,
  velocity: number,
  pan: number,
  rng: () => number,
  warmth = 1.0
): void {
  const startIdx = Math.floor(startSec * sr);
  if (startIdx >= left.length) return;
  const maxSamples = Math.min(left.length - startIdx, Math.floor(durSec * sr));
  if (maxSamples <= 64) return;

  // 2 slightly detuned players per voice for real orchestral section width
  const players = [
    { detuneRatio: 0.9982, panOff: -0.22, vibRate: 4.8 + rng() * 0.5, p: rng() * 6.28 },
    { detuneRatio: 1.0019, panOff: 0.22, vibRate: 5.1 + rng() * 0.5, p: rng() * 6.28 },
  ];

  // Warm wooden bowed-string partial amplitudes (no harsh buzz!)
  const hAmps = [1.0, 0.52 * warmth, 0.24 * warmth, 0.09 * warmth, 0.03 * warmth];
  const atkSec = Math.min(1.35, durSec * 0.34);
  const relSec = Math.min(1.45, durSec * 0.34);
  const atkSamp = Math.max(1, Math.floor(atkSec * sr));
  const relSamp = Math.max(1, Math.floor(relSec * sr));

  for (const player of players) {
    const [gL, gR] = panGains(pan + player.panOff);
    let phase = player.p;
    const baseInc = (2 * Math.PI * freq * player.detuneRatio) / sr;
    const vibInc = (2 * Math.PI * player.vibRate) / sr;
    let vibPhase = rng() * 6.28;

    for (let i = 0; i < maxSamples; i++) {
      // Smoothly swell in vibrato after 0.45s like real string players
      const vibRamp = Math.min(1, i / (0.65 * sr));
      const vibMod = 1 + Math.sin(vibPhase) * 0.0032 * vibRamp;
      vibPhase += vibInc;
      phase += baseInc * vibMod;

      let s = 0;
      for (let h = 0; h < hAmps.length; h++) {
        s += Math.sin(phase * (h + 1)) * hAmps[h];
      }

      // Smooth S-curve bow envelope
      let env = 1.0;
      if (i < atkSamp) {
        const u = i / atkSamp;
        env = u * u * (3 - 2 * u);
      } else if (i > maxSamples - relSamp) {
        const u = (maxSamples - i) / relSamp;
        env = u * u * (3 - 2 * u);
      }

      const out = s * env * velocity * 0.048;
      const idx = startIdx + i;
      left[idx] += out * gL;
      right[idx] += out * gR;
    }
  }
}

/**
 * Subtle deep orchestral pulse / warm felt floor-tom (adds modern cinematic drive
 * without ever sounding like an electronic club kick).
 */
function addWarmCinematicPulse(
  left: Float32Array,
  right: Float32Array,
  sr: number,
  startSec: number,
  baseHz: number,
  velocity: number,
  rng: () => number
): void {
  const startIdx = Math.floor(startSec * sr);
  if (startIdx >= left.length) return;
  const maxSamples = Math.min(left.length - startIdx, Math.floor(0.58 * sr));
  let phase = 0;
  let skinLp = 0;

  for (let i = 0; i < maxSamples; i++) {
    const t = i / sr;
    const freq = baseHz + baseHz * 0.72 * Math.exp(-t * 22);
    phase += (2 * Math.PI * freq) / sr;

    const bodyEnv = Math.min(1, t / 0.008) * Math.exp(-t * 6.4);
    const body = Math.sin(phase) * bodyEnv;

    // Soft felt mallet skin touch
    const white = rng() * 2 - 1;
    skinLp = skinLp * 0.88 + white * 0.12;
    const skin = skinLp * Math.exp(-t * 48) * 0.28;

    const out = (body + skin) * velocity * 0.22;
    const idx = startIdx + i;
    left[idx] += out;
    right[idx] += out;
  }
}

/**
 * Delicate organic brushed shaker pulse for gentle uplifting forward motion.
 */
function addSoftShaker(
  left: Float32Array,
  right: Float32Array,
  sr: number,
  startSec: number,
  velocity: number,
  pan: number,
  rng: () => number
): void {
  const startIdx = Math.floor(startSec * sr);
  if (startIdx >= left.length) return;
  const maxSamples = Math.min(left.length - startIdx, Math.floor(0.085 * sr));
  const [gL, gR] = panGains(pan);
  let hp = 0;
  let prev = 0;
  let lp = 0;

  for (let i = 0; i < maxSamples; i++) {
    const t = i / maxSamples;
    const white = rng() * 2 - 1;
    // Bandpass-like soft airy brush (removes both mud and harsh sibilance)
    hp = 0.75 * (hp + white - prev);
    prev = white;
    lp = lp * 0.45 + hp * 0.55;
    const env = Math.sin(t * Math.PI) * Math.pow(1 - t, 1.3);
    const out = lp * env * velocity * 0.038;
    const idx = startIdx + i;
    left[idx] += out * gL;
    right[idx] += out * gR;
  }
}

/**
 * Smooth cinematic air-swell crescendo marking major 4-bar musical phrasing transitions.
 */
function addCinematicSwell(
  left: Float32Array,
  right: Float32Array,
  sr: number,
  peakSec: number,
  leadSec: number,
  velocity: number,
  rng: () => number
): void {
  const startSec = Math.max(0, peakSec - leadSec);
  const startIdx = Math.floor(startSec * sr);
  const peakIdx = Math.floor(peakSec * sr);
  const endIdx = Math.min(left.length, peakIdx + Math.floor(0.75 * sr));
  if (startIdx >= endIdx) return;

  let lpL = 0;
  let lpR = 0;
  for (let idx = startIdx; idx < endIdx; idx++) {
    const env =
      idx < peakIdx
        ? Math.pow((idx - startIdx) / Math.max(1, peakIdx - startIdx), 2.4)
        : Math.exp(-((idx - peakIdx) / (0.28 * sr)));
    const coeff = 0.94 - env * 0.22;
    lpL = lpL * coeff + (rng() * 2 - 1) * (1 - coeff);
    lpR = lpR * coeff + (rng() * 2 - 1) * (1 - coeff);
    left[idx] += lpL * env * velocity * 0.055;
    right[idx] += lpR * env * velocity * 0.055;
  }
}

/**
 * True stereo studio concert-hall reverb (parallel damped comb filters + stereo all-pass diffusion)
 * followed by warm analog tape glue saturation and smooth RMS-aware normalization.
 */
function applyStereoHallAndMaster(
  left: Float32Array,
  right: Float32Array,
  sr: number,
  wetMix = 0.34
): void {
  const len = left.length;
  const scale = sr / 44100;
  const combLensL = [1557, 1617, 1491, 1422].map((d) => Math.max(32, Math.floor(d * scale)));
  const combLensR = [1580, 1640, 1514, 1445].map((d) => Math.max(32, Math.floor(d * scale)));

  const renderChannelWet = (input: Float32Array, delays: number[]): Float32Array => {
    const wet = new Float32Array(len);
    const feedback = 0.81;
    const damp = 0.34;
    for (const d of delays) {
      const buf = new Float32Array(d);
      let ptr = 0;
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const delayed = buf[ptr];
        lp = delayed * (1 - damp) + lp * damp;
        buf[ptr] = input[i] + lp * feedback;
        wet[i] += delayed * 0.25;
        ptr++;
        if (ptr >= d) ptr = 0;
      }
    }
    // 2 smooth all-pass diffusers for velvety hall tail
    for (const apD of [Math.floor(225 * scale), Math.floor(556 * scale)]) {
      const buf = new Float32Array(Math.max(16, apD));
      let ptr = 0;
      for (let i = 0; i < len; i++) {
        const delayed = buf[ptr];
        const v = wet[i];
        buf[ptr] = v + delayed * 0.5;
        wet[i] = delayed - v * 0.5;
        ptr++;
        if (ptr >= buf.length) ptr = 0;
      }
    }
    return wet;
  };

  const wetL = renderChannelWet(left, combLensL);
  const wetR = renderChannelWet(right, combLensR);

  // Subtle cross-channel stereo hall bloom + warm soft-tape glue
  let peak = 0.001;
  for (let i = 0; i < len; i++) {
    const dryL = left[i];
    const dryR = right[i];
    const mixL = dryL * (1 - wetMix * 0.35) + (wetL[i] * 0.82 + wetR[i] * 0.18) * wetMix;
    const mixR = dryR * (1 - wetMix * 0.35) + (wetR[i] * 0.82 + wetL[i] * 0.18) * wetMix;
    left[i] = Math.tanh(mixL * 1.15);
    right[i] = Math.tanh(mixR * 1.15);
    const absMax = Math.max(Math.abs(left[i]), Math.abs(right[i]));
    if (absMax > peak) peak = absMax;
  }

  // Studio normalize to -1.5 dBFS headroom
  const targetPeak = 0.84;
  const gain = targetPeak / Math.max(0.25, peak);
  for (let i = 0; i < len; i++) {
    left[i] *= gain;
    right[i] *= gain;
  }
}

/**
 * Composes & pre-renders a full 16-bar (~40 second) seamless stereo studio soundtrack
 * tailored to each preset.
 */
function getRenderedScore(
  trackId: Exclude<MusicTrackId, 'custom' | 'none'>
): { left: Float32Array; right: Float32Array; sampleRate: number } {
  const cached = renderedStereoCache.get(trackId);
  if (cached) return cached;

  const sr = RENDER_RATE;
  const rng = createRng(
    trackId === 'signature' ? 1062027 : trackId === 'piano' ? 202701 : trackId === 'uplifting' ? 202702 : 202703
  );

  // 96 BPM -> 1 beat = 0.625s -> 1 bar (4 beats) = 2.5s -> 16 bars = 40.0s seamless loop!
  const beat = trackId === 'warm' ? 0.72 : trackId === 'piano' ? 0.68 : 0.625;
  const barLen = beat * 4;
  const totalBars = 16;
  const loopSamples = Math.floor(totalBars * barLen * sr);
  // Extra tail for seamless reverb wrap-around!
  const tailSamples = Math.floor(2.8 * sr);
  const rawL = new Float32Array(loopSamples + tailSamples);
  const rawR = new Float32Array(loopSamples + tailSamples);

  // Rich 8-bar A + B chord journey in E-flat Major / C Minor (warm, noble, prestigious)
  // Section A (0..3): Cm9 -> Abmaj9 -> Ebmaj9 -> Bb6add9
  // Section B (4..7): Fm9 -> Abmaj9 -> Ebmaj9/G -> Bbsus4 -> Bb
  const chords = [
    {
      // Cm9
      bass: 65.41, // C2
      cello: 130.81, // C3
      pad: [233.08, 293.66, 311.13, 392.0], // Bb3 D4 Eb4 G4
      arp: [130.81, 196.0, 233.08, 293.66, 311.13, 392.0, 466.16, 392.0],
      kora: [466.16, 587.33, 622.25, 783.99, 622.25, 587.33],
      melody: [
        { b: 0.0, f: 622.25, d: 1.8 }, // Eb5
        { b: 2.0, f: 587.33, d: 1.1 }, // D5
        { b: 3.0, f: 466.16, d: 1.3 }, // Bb4
      ],
    },
    {
      // Abmaj9
      bass: 51.91, // Ab1
      cello: 103.83, // Ab2
      pad: [207.65, 261.63, 311.13, 392.0], // Ab3 C4 Eb4 G4
      arp: [103.83, 155.56, 207.65, 261.63, 311.13, 392.0, 466.16, 392.0],
      kora: [392.0, 466.16, 523.25, 622.25, 783.99, 622.25],
      melody: [
        { b: 0.0, f: 523.25, d: 2.2 }, // C5
        { b: 2.5, f: 622.25, d: 1.5 }, // Eb5
      ],
    },
    {
      // Ebmaj9
      bass: 77.78, // Eb2
      cello: 155.56, // Eb3
      pad: [233.08, 293.66, 349.23, 392.0], // Bb3 D4 F4 G4
      arp: [155.56, 233.08, 293.66, 349.23, 392.0, 466.16, 587.33, 466.16],
      kora: [466.16, 587.33, 698.46, 783.99, 932.33, 783.99],
      melody: [
        { b: 0.0, f: 783.99, d: 1.6 }, // G5
        { b: 1.5, f: 698.46, d: 1.2 }, // F5
        { b: 2.5, f: 622.25, d: 1.6 }, // Eb5
      ],
    },
    {
      // Bb6add9
      bass: 58.27, // Bb1
      cello: 116.54, // Bb2
      pad: [233.08, 261.63, 293.66, 349.23], // Bb3 C4 D4 F4
      arp: [116.54, 174.61, 233.08, 261.63, 293.66, 349.23, 466.16, 349.23],
      kora: [466.16, 523.25, 587.33, 698.46, 587.33, 466.16],
      melody: [
        { b: 0.0, f: 587.33, d: 2.4 }, // D5
        { b: 3.0, f: 466.16, d: 1.2 }, // Bb4
      ],
    },
    {
      // Fm9
      bass: 43.65, // F1
      cello: 87.31, // F2
      pad: [207.65, 261.63, 311.13, 392.0], // Ab3 C4 Eb4 G4
      arp: [87.31, 174.61, 207.65, 261.63, 311.13, 392.0, 523.25, 392.0],
      kora: [523.25, 622.25, 698.46, 783.99, 698.46, 622.25],
      melody: [
        { b: 0.0, f: 698.46, d: 1.8 }, // F5
        { b: 2.0, f: 622.25, d: 1.1 }, // Eb5
        { b: 3.0, f: 523.25, d: 1.2 }, // C5
      ],
    },
    {
      // Abmaj9 (lifted)
      bass: 51.91, // Ab1
      cello: 103.83, // Ab2
      pad: [207.65, 261.63, 311.13, 466.16], // Ab3 C4 Eb4 Bb4
      arp: [103.83, 207.65, 261.63, 311.13, 392.0, 466.16, 622.25, 466.16],
      kora: [466.16, 523.25, 622.25, 783.99, 932.33, 783.99],
      melody: [
        { b: 0.0, f: 783.99, d: 2.0 }, // G5
        { b: 2.0, f: 932.33, d: 2.0 }, // Bb5
      ],
    },
    {
      // Ebmaj9 / G
      bass: 49.0, // G1
      cello: 98.0, // G2
      pad: [196.0, 293.66, 311.13, 466.16], // G3 D4 Eb4 Bb4
      arp: [98.0, 155.56, 233.08, 293.66, 392.0, 466.16, 587.33, 466.16],
      kora: [587.33, 622.25, 783.99, 932.33, 783.99, 622.25],
      melody: [
        { b: 0.0, f: 783.99, d: 1.5 }, // G5
        { b: 1.5, f: 698.46, d: 1.0 }, // F5
        { b: 2.5, f: 622.25, d: 1.7 }, // Eb5
      ],
    },
    {
      // Bbsus4 -> Bb (resolved)
      bass: 58.27, // Bb1
      cello: 116.54, // Bb2
      pad: [233.08, 293.66, 349.23, 466.16], // Bb3 D4 F4 Bb4
      arp: [116.54, 174.61, 233.08, 293.66, 349.23, 466.16, 587.33, 466.16],
      kora: [466.16, 587.33, 698.46, 932.33, 698.46, 587.33],
      melody: [
        { b: 0.0, f: 698.46, d: 1.8 }, // F5
        { b: 2.0, f: 587.33, d: 2.2 }, // D5
      ],
    },
  ];

  for (let bar = 0; bar < totalBars; bar++) {
    const barStart = bar * barLen;
    const ch = chords[bar % chords.length];
    // Arrangement arc across 16 bars:
    // Bars 0-3: Warm opening | Bars 4-7: Building momentum | Bars 8-11: Full Cinema Climax | Bars 12-15: Noble soaring resolution
    const section = Math.floor(bar / 4); // 0, 1, 2, 3
    const energy = section === 0 ? 0.72 : section === 1 ? 0.88 : section === 2 ? 1.0 : 0.92;

    if (trackId === 'signature') {
      // 1. Deep Warm Bowed Cello + Velvet String Ensemble
      addBowedStringPad(rawL, rawR, sr, barStart, ch.cello, barLen + 1.1, 0.95 * energy, -0.1, rng, 0.9);
      ch.pad.forEach((f, idx) => {
        const shouldEnter = section >= 1 || idx < 3;
        if (!shouldEnter) return;
        const voicePan = -0.5 + (idx / Math.max(1, ch.pad.length - 1)) * 1.0;
        addBowedStringPad(
          rawL,
          rawR,
          sr,
          barStart + 0.04 * idx,
          f,
          barLen + 1.25,
          (section >= 2 ? 0.78 : 0.56) * energy,
          voicePan,
          rng,
          section >= 2 ? 1.0 : 0.78
        );
      });

      // High soaring octave string line in Section 2 & 3 for goosebump lift
      if (section >= 2) {
        addBowedStringPad(
          rawL,
          rawR,
          sr,
          barStart + 0.12,
          ch.pad[ch.pad.length - 1] * 2,
          barLen + 1.1,
          0.34 * energy,
          0.28,
          rng,
          0.65
        );
      }

      // 2. Acoustic Felt Grand Piano (flowing 8th-note foundation with human micro-timing & velocity)
      const pianoSteps = 8;
      for (let s = 0; s < pianoSteps; s++) {
        const freq = ch.arp[s % ch.arp.length];
        const humanOffset = (rng() - 0.5) * 0.012;
        const noteTime = Math.max(0, barStart + (s * beat) / 2 + humanOffset);
        const accent = s === 0 ? 1.0 : s === 4 ? 0.84 : s % 2 === 0 ? 0.68 : 0.54;
        const dur = s === 0 ? barLen * 1.05 : beat * 2.1;
        const notePan = Math.max(-0.35, Math.min(0.35, (Math.log2(freq / 261.6) - 0.2) * 0.25));
        addFeltPianoNote(rawL, rawR, sr, noteTime, freq, dur, accent * 0.85 * energy, notePan, rng);
      }

      // 3. Physical-Modeling Acoustic West-African Kora (warm organic melodic plucks)
      const koraBeats = section === 0 ? [0.5, 2.0, 3.0] : [0.5, 1.25, 2.0, 2.75, 3.25, 3.75];
      koraBeats.forEach((kb, ki) => {
        const kf = ch.kora[ki % ch.kora.length];
        const kTime = barStart + kb * beat + (rng() - 0.5) * 0.01;
        const kPan = ki % 2 === 0 ? -0.44 : 0.44;
        addKoraPluck(
          rawL,
          rawR,
          sr,
          kTime,
          kf,
          beat * 2.4,
          (ki === 0 || ki === 2 ? 0.72 : 0.56) * energy,
          kPan,
          rng,
          0.54
        );
      });

      // 4. Tasteful Singable Melodic Motif (sparse, unforgettable, never crowding voice-over)
      if (section >= 1) {
        ch.melody.forEach((m) => {
          const mTime = barStart + m.b * beat;
          addFeltPianoNote(rawL, rawR, sr, mTime, m.f, m.d * beat * 1.1, 0.52 * energy, 0.16, rng);
          if (section === 2) {
            addKoraPluck(rawL, rawR, sr, mTime + 0.012, m.f, m.d * beat * 1.05, 0.36, -0.18, rng, 0.58);
          }
        });
      }

      // 5. Modern Subtle Cinematic Pulse (deep felt floor-tom + brushed shaker)
      if (bar >= 2) {
        // Warm heartbeat pulse on beats 1 and 2.5 / 3
        addWarmCinematicPulse(rawL, rawR, sr, barStart, ch.bass, 0.78 * energy, rng);
        if (section >= 1) {
          addWarmCinematicPulse(rawL, rawR, sr, barStart + beat * 2.0, ch.bass, 0.52 * energy, rng);
          addWarmCinematicPulse(rawL, rawR, sr, barStart + beat * 2.5, ch.bass, 0.36 * energy, rng);
        }
        // Organic brushed shaker 8th notes for uplifting dynamic motion
        if (section >= 1) {
          for (let sh = 0; sh < 8; sh++) {
            const shVel = sh % 2 === 0 ? 0.62 : 0.34;
            const shPan = sh % 2 === 0 ? -0.25 : 0.25;
            addSoftShaker(rawL, rawR, sr, barStart + sh * (beat * 0.5), shVel * energy, shPan, rng);
          }
        }
      }

      // Smooth cinematic swell leading into Section 1 and Section 2
      if (bar === 3 || bar === 7) {
        addCinematicSwell(rawL, rawR, sr, barStart + barLen, beat * 2.8, 0.85, rng);
      }
    } else if (trackId === 'piano') {
      // Intimate Acoustic Felt Piano + Ultra-Soft Cello Support
      addBowedStringPad(rawL, rawR, sr, barStart, ch.cello, barLen + 1.2, 0.45, 0, rng, 0.75);
      for (let s = 0; s < 8; s++) {
        const freq = ch.arp[s % ch.arp.length];
        const noteTime = Math.max(0, barStart + (s * beat) / 2 + (rng() - 0.5) * 0.015);
        const accent = s === 0 ? 0.95 : s === 4 ? 0.78 : 0.58;
        const notePan = Math.max(-0.32, Math.min(0.32, (Math.log2(freq / 261.6) - 0.2) * 0.24));
        addFeltPianoNote(rawL, rawR, sr, noteTime, freq, beat * 2.6, accent * 0.88, notePan, rng);
      }
      ch.melody.forEach((m) => {
        addFeltPianoNote(rawL, rawR, sr, barStart + m.b * beat, m.f, m.d * beat * 1.25, 0.62, 0.14, rng);
      });
    } else if (trackId === 'uplifting') {
      // Modern & Energetic Acoustic Kora + Bright Piano + Driving Subtle Groove
      addBowedStringPad(rawL, rawR, sr, barStart, ch.cello, barLen + 0.9, 0.72 * energy, 0, rng, 0.9);
      ch.pad.slice(0, 3).forEach((f, idx) => {
        addBowedStringPad(rawL, rawR, sr, barStart, f, barLen + 1.0, 0.46 * energy, -0.4 + idx * 0.4, rng, 0.85);
      });
      // Rhythmic kora ostinato
      const grooveBeats = [0, 0.5, 1.0, 1.5, 2.0, 2.5, 3.0, 3.5];
      grooveBeats.forEach((gb, gi) => {
        const kf = ch.kora[gi % ch.kora.length];
        addKoraPluck(
          rawL,
          rawR,
          sr,
          barStart + gb * beat,
          kf,
          beat * 1.9,
          (gi % 2 === 0 ? 0.76 : 0.54) * energy,
          gi % 2 === 0 ? -0.42 : 0.42,
          rng,
          0.62
        );
      });
      // Piano warm block chords on beats 1 and 3
      [0, 2].forEach((b) => {
        [ch.arp[0], ch.arp[2], ch.arp[4], ch.arp[5]].forEach((pf, pi) => {
          addFeltPianoNote(rawL, rawR, sr, barStart + b * beat + pi * 0.015, pf, beat * 2.2, 0.56 * energy, -0.15 + pi * 0.1, rng);
        });
      });
      // Confident organic pulse
      addWarmCinematicPulse(rawL, rawR, sr, barStart, ch.bass, 0.85 * energy, rng);
      addWarmCinematicPulse(rawL, rawR, sr, barStart + beat * 1.5, ch.bass, 0.45 * energy, rng);
      addWarmCinematicPulse(rawL, rawR, sr, barStart + beat * 2.0, ch.bass, 0.65 * energy, rng);
      for (let sh = 0; sh < 8; sh++) {
        addSoftShaker(rawL, rawR, sr, barStart + sh * (beat * 0.5), (sh % 2 === 0 ? 0.72 : 0.4) * energy, sh % 2 === 0 ? -0.3 : 0.3, rng);
      }
    } else {
      // Gala & Prestige: Velvet Orchestral Strings & Warm Distant Piano
      addBowedStringPad(rawL, rawR, sr, barStart, ch.cello, barLen + 1.5, 0.98, 0, rng, 0.85);
      ch.pad.forEach((f, idx) => {
        const voicePan = -0.55 + (idx / Math.max(1, ch.pad.length - 1)) * 1.1;
        addBowedStringPad(rawL, rawR, sr, barStart + 0.05 * idx, f, barLen + 1.6, 0.75, voicePan, rng, 0.72);
      });
      // Sparse prestige piano notes on beats 1 and 3
      addFeltPianoNote(rawL, rawR, sr, barStart, ch.arp[0] * 2, beat * 3.5, 0.58, -0.18, rng);
      addFeltPianoNote(rawL, rawR, sr, barStart + beat * 2.0, ch.arp[5], beat * 3.0, 0.52, 0.22, rng);
    }
  }

  // Apply lush stereo concert-hall reverb + warm tape mastering on the full buffer
  applyStereoHallAndMaster(rawL, rawR, sr, trackId === 'warm' ? 0.42 : 0.34);

  // Wrap reverb tail seamlessly into start of loop so long videos loop without any seam!
  const left = new Float32Array(loopSamples);
  const right = new Float32Array(loopSamples);
  left.set(rawL.subarray(0, loopSamples));
  right.set(rawR.subarray(0, loopSamples));
  for (let i = 0; i < tailSamples && i < loopSamples; i++) {
    const fadeTail = 1 - i / tailSamples;
    left[i] += rawL[loopSamples + i] * fadeTail;
    right[i] += rawR[loopSamples + i] * fadeTail;
  }

  const result = { left, right, sampleRate: sr };
  renderedStereoCache.set(trackId, result);
  return result;
}

/**
 * Merges overlapping or very close voice windows so background music glides smoothly
 * instead of pumping briefly between consecutive spoken scenes.
 */
function normalizeVoiceWindows(
  windows: VoiceDuckWindow[] | undefined,
  durationSec: number
): VoiceDuckWindow[] {
  if (!windows || windows.length === 0) return [];
  const valid = windows
    .map((w) => ({
      startSec: Math.max(0, Math.min(durationSec, w.startSec)),
      endSec: Math.max(0, Math.min(durationSec, w.endSec)),
    }))
    .filter((w) => w.endSec - w.startSec > 0.15)
    .sort((a, b) => a.startSec - b.startSec);

  if (valid.length === 0) return [];
  const merged: VoiceDuckWindow[] = [valid[0]];
  for (let i = 1; i < valid.length; i++) {
    const prev = merged[merged.length - 1];
    const cur = valid[i];
    if (cur.startSec <= prev.endSec + 1.15) {
      prev.endSec = Math.max(prev.endSec, cur.endSec);
    } else {
      merged.push({ ...cur });
    }
  }
  return merged;
}

/**
 * Starts the selected background sound (pre-rendered physical-modeling studio score
 * or user-uploaded music buffer) with automatic broadcast ducking under spoken passages
 * and returns a stop callback that fades out cleanly.
 */
export function startBackgroundMusic({
  ctx,
  destination,
  trackId,
  durationSec,
  volumePercent,
  duckForVoice,
  voiceWindows,
  startOffsetSec = 0,
  customMusicBuffer,
}: TrackStartOptions): () => void {
  if (trackId === 'none' || volumePercent <= 0 || durationSec <= 0.2) {
    return () => {};
  }

  const userGain = Math.max(0, Math.min(1, volumePercent / 100));
  const now = ctx.currentTime;
  const activeWindows = normalizeVoiceWindows(voiceWindows, durationSec);
  const useDynamicDucking = activeWindows.length > 0;

  // Broadcast mastering chain: warm low-end glue + dynamic vocal-pocket EQ + gentle bus compression
  const masterGain = ctx.createGain();
  const duckGain = ctx.createGain();

  const warmShelf = ctx.createBiquadFilter();
  warmShelf.type = 'lowshelf';
  warmShelf.frequency.value = 135;
  warmShelf.gain.value = 1.8;

  const vocalPocketEq = ctx.createBiquadFilter();
  vocalPocketEq.type = 'peaking';
  vocalPocketEq.frequency.value = 1950;
  vocalPocketEq.Q.value = 0.85;
  vocalPocketEq.gain.value = !useDynamicDucking && duckForVoice ? -5.0 : 0;

  const airRollOff = ctx.createBiquadFilter();
  airRollOff.type = 'highshelf';
  airRollOff.frequency.value = 7200;
  airRollOff.gain.value = !useDynamicDucking && duckForVoice ? -2.2 : 0.4;

  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.value = -15;
  compressor.knee.value = 18;
  compressor.ratio.value = 2.8;
  compressor.attack.value = 0.015;
  compressor.release.value = 0.22;

  masterGain.connect(duckGain);
  duckGain.connect(warmShelf);
  warmShelf.connect(vocalPocketEq);
  vocalPocketEq.connect(airRollOff);
  airRollOff.connect(compressor);
  compressor.connect(destination);

  let audioBuffer: AudioBuffer | null = null;
  let soloPeak = 0.62 * userGain;
  let duckedRatio = 0.32;

  if (trackId === 'custom' && customMusicBuffer) {
    audioBuffer = customMusicBuffer;
    soloPeak = 0.68 * userGain;
    duckedRatio = 0.26;
  } else if (trackId !== 'custom') {
    const rendered = getRenderedScore(trackId);
    audioBuffer = ctx.createBuffer(2, rendered.left.length, rendered.sampleRate);
    audioBuffer.getChannelData(0).set(rendered.left);
    audioBuffer.getChannelData(1).set(rendered.right);
    soloPeak = 0.62 * userGain;
    duckedRatio = 0.28;
  }

  if (!audioBuffer) {
    return () => {};
  }

  const source = ctx.createBufferSource();
  source.buffer = audioBuffer;
  const offsetMod = audioBuffer.duration > 0.2 ? Math.max(0, startOffsetSec) % audioBuffer.duration : 0;
  source.loop = true;
  source.connect(masterGain);

  // Overall video fade-in & fade-out envelope on masterGain
  const peakGain = useDynamicDucking ? soloPeak : duckForVoice ? soloPeak * duckedRatio : soloPeak;
  const safePeak = Math.max(0.0005, peakGain);
  const fadeIn = Math.min(1.25, durationSec * 0.16);
  const fadeOut = Math.min(2.2, durationSec * 0.2);

  masterGain.gain.setValueAtTime(0.0001, now);
  masterGain.gain.exponentialRampToValueAtTime(safePeak, now + fadeIn);
  if (durationSec > fadeIn + fadeOut + 0.2) {
    masterGain.gain.setValueAtTime(safePeak, now + durationSec - fadeOut);
  }
  masterGain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

  // Dynamic cinema ducking automation on duckGain + vocalPocketEq
  if (useDynamicDucking) {
    const dipLead = 0.42; // glide down smoothly before first word
    const swellTail = 0.72; // glide back up gracefully after last word
    const startsInsideVoice = activeWindows[0].startSec <= 0.18;

    duckGain.gain.setValueAtTime(startsInsideVoice ? duckedRatio : 1.0, now);
    vocalPocketEq.gain.setValueAtTime(startsInsideVoice ? -5.8 : 0, now);
    airRollOff.gain.setValueAtTime(startsInsideVoice ? -2.4 : 0.4, now);

    let lastScheduled = 0;
    for (const win of activeWindows) {
      const dipStart = Math.max(lastScheduled, win.startSec - dipLead);
      const dipReached = Math.max(dipStart + 0.04, win.startSec + 0.06);
      const swellStart = Math.min(durationSec, Math.max(dipReached + 0.05, win.endSec + 0.12));
      const swellDone = Math.min(durationSec, swellStart + swellTail);

      if (dipStart > lastScheduled + 0.02) {
        duckGain.gain.setValueAtTime(1.0, now + dipStart);
        vocalPocketEq.gain.setValueAtTime(0, now + dipStart);
        airRollOff.gain.setValueAtTime(0.4, now + dipStart);
      }

      duckGain.gain.linearRampToValueAtTime(duckedRatio, now + dipReached);
      vocalPocketEq.gain.linearRampToValueAtTime(-5.8, now + dipReached);
      airRollOff.gain.linearRampToValueAtTime(-2.4, now + dipReached);

      duckGain.gain.setValueAtTime(duckedRatio, now + swellStart);
      vocalPocketEq.gain.setValueAtTime(-5.8, now + swellStart);
      airRollOff.gain.setValueAtTime(-2.4, now + swellStart);

      if (swellDone > swellStart + 0.04) {
        duckGain.gain.linearRampToValueAtTime(1.0, now + swellDone);
        vocalPocketEq.gain.linearRampToValueAtTime(0, now + swellDone);
        airRollOff.gain.linearRampToValueAtTime(0.4, now + swellDone);
      }
      lastScheduled = swellDone;
    }
  } else {
    duckGain.gain.setValueAtTime(1.0, now);
  }

  source.start(now, offsetMod);
  source.stop(now + durationSec + 0.25);

  return () => {
    try {
      const stopAt = ctx.currentTime;
      masterGain.gain.cancelScheduledValues(stopAt);
      masterGain.gain.setValueAtTime(Math.max(0.0001, masterGain.gain.value), stopAt);
      masterGain.gain.exponentialRampToValueAtTime(0.0001, stopAt + 0.2);
      window.setTimeout(() => {
        try {
          source.stop();
          source.disconnect();
          masterGain.disconnect();
          duckGain.disconnect();
          warmShelf.disconnect();
          vocalPocketEq.disconnect();
          airRollOff.disconnect();
          compressor.disconnect();
        } catch {
          // ignore
        }
      }, 260);
    } catch {
      // ignore
    }
  };
}
