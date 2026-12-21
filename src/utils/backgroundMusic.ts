export type MusicTrackId = 'warm' | 'piano' | 'uplifting' | 'custom' | 'none';

export interface MusicPresetInfo {
  id: Exclude<MusicTrackId, 'custom' | 'none'>;
  label: string;
  description: string;
}

export const MUSIC_PRESETS: MusicPresetInfo[] = [
  {
    id: 'piano',
    label: 'Piano poétique',
    description: 'Notes douces et émouvantes, idéal pour votre hommage',
  },
  {
    id: 'warm',
    label: 'Doux & solennel',
    description: 'Nappe chaleureuse et posée, esprit gala de promo',
  },
  {
    id: 'uplifting',
    label: 'Élan & espoir',
    description: 'Mélodie lumineuse qui accompagne votre parcours',
  },
];

interface TrackStartOptions {
  ctx: AudioContext;
  destination: AudioNode;
  trackId: MusicTrackId;
  durationSec: number;
  volumePercent: number; // 0..100
  duckForVoice: boolean;
  customMusicBuffer?: AudioBuffer | null;
}

/**
 * Starts the selected background sound (synthesized mood or user-uploaded music buffer)
 * and returns a stop callback that fades out and cleans up all scheduled nodes.
 */
export function startBackgroundMusic({
  ctx,
  destination,
  trackId,
  durationSec,
  volumePercent,
  duckForVoice,
  customMusicBuffer,
}: TrackStartOptions): () => void {
  if (trackId === 'none' || volumePercent <= 0 || durationSec <= 0.2) {
    return () => {};
  }

  const userGain = Math.max(0, Math.min(1, volumePercent / 100));
  const now = ctx.currentTime;
  const masterGain = ctx.createGain();
  masterGain.connect(destination);

  const stopCallbacks: (() => void)[] = [];

  const applyMasterEnvelope = (peakGain: number) => {
    const safePeak = Math.max(0.0005, peakGain);
    const fadeIn = Math.min(1.2, durationSec * 0.25);
    const fadeOut = Math.min(2.0, durationSec * 0.25);
    masterGain.gain.setValueAtTime(0.0001, now);
    masterGain.gain.exponentialRampToValueAtTime(safePeak, now + fadeIn);
    if (durationSec > fadeIn + fadeOut + 0.2) {
      masterGain.gain.setValueAtTime(safePeak, now + durationSec - fadeOut);
    }
    masterGain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
  };

  // Custom user-uploaded track (MP3 / M4A / WAV / OGG / WebM)
  if (trackId === 'custom' && customMusicBuffer) {
    const source = ctx.createBufferSource();
    source.buffer = customMusicBuffer;
    source.loop = customMusicBuffer.duration < durationSec;
    source.connect(masterGain);

    // Clear foreground music when solo, softly ducked underneath a voice note
    const peak = (duckForVoice ? 0.28 : 0.72) * userGain;
    applyMasterEnvelope(peak);
    source.start(now);
    source.stop(now + durationSec + 0.15);

    stopCallbacks.push(() => {
      try {
        source.stop();
        source.disconnect();
      } catch {
        // ignore
      }
    });
  } else if (trackId === 'piano') {
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1800;
    filter.Q.value = 0.5;

    // Subtle soft room delay echo for warmth
    const delay = ctx.createDelay(0.6);
    delay.delayTime.value = 0.34;
    const delayGain = ctx.createGain();
    delayGain.gain.value = 0.24;
    const delayFilter = ctx.createBiquadFilter();
    delayFilter.type = 'lowpass';
    delayFilter.frequency.value = 1200;

    filter.connect(masterGain);
    filter.connect(delay);
    delay.connect(delayFilter);
    delayFilter.connect(delayGain);
    delayGain.connect(masterGain);

    const peak = (duckForVoice ? 0.14 : 0.30) * userGain;
    applyMasterEnvelope(peak);

    // Emotional progression: Am -> F -> C -> G (felt-piano arpeggio)
    const chords = [
      [110.0, 220.0, 261.63, 329.63, 392.0, 329.63],
      [87.31, 174.61, 220.0, 261.63, 329.63, 261.63],
      [130.81, 196.0, 246.94, 261.63, 329.63, 246.94],
      [98.0, 196.0, 246.94, 293.66, 392.0, 293.66],
    ];

    const stepSec = 0.68;
    const barLen = chords[0].length * stepSec;
    const totalBars = Math.max(1, Math.ceil(durationSec / barLen));
    const oscs: OscillatorNode[] = [];

    for (let bar = 0; bar < totalBars; bar++) {
      const notes = chords[bar % chords.length];
      const barStart = now + bar * barLen;
      if (barStart >= now + durationSec) break;

      notes.forEach((freq, idx) => {
        const noteStart = barStart + idx * stepSec;
        if (noteStart >= now + durationSec) return;
        const noteEnd = Math.min(now + durationSec + 0.2, noteStart + (idx === 0 ? 3.2 : 1.9));

        const osc = ctx.createOscillator();
        const overtone = ctx.createOscillator();
        const gain = ctx.createGain();
        const overGain = ctx.createGain();

        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, noteStart);
        overtone.type = 'sine';
        overtone.frequency.setValueAtTime(freq * 2, noteStart);

        const vel = idx === 0 ? 0.34 : 0.22;
        gain.gain.setValueAtTime(0.0001, noteStart);
        gain.gain.linearRampToValueAtTime(vel, noteStart + 0.035);
        gain.gain.exponentialRampToValueAtTime(0.0001, noteEnd);

        overGain.gain.setValueAtTime(0.0001, noteStart);
        overGain.gain.linearRampToValueAtTime(vel * 0.25, noteStart + 0.02);
        overGain.gain.exponentialRampToValueAtTime(0.0001, Math.min(noteEnd, noteStart + 0.8));

        osc.connect(gain);
        overtone.connect(overGain);
        overGain.connect(gain);
        gain.connect(filter);

        osc.start(noteStart);
        overtone.start(noteStart);
        osc.stop(noteEnd + 0.05);
        overtone.stop(noteEnd + 0.05);
        oscs.push(osc, overtone);
      });
    }

    stopCallbacks.push(() => {
      oscs.forEach((o) => {
        try {
          o.stop();
          o.disconnect();
        } catch {
          // ignore
        }
      });
      filter.disconnect();
      delay.disconnect();
      delayFilter.disconnect();
      delayGain.disconnect();
    });
  } else if (trackId === 'uplifting') {
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1400;
    filter.Q.value = 0.6;
    filter.connect(masterGain);

    const peak = (duckForVoice ? 0.13 : 0.28) * userGain;
    applyMasterEnvelope(peak);

    // Bright hopeful progression: Cmaj7 -> G6 -> Am7 -> Fmaj7
    const chords = [
      { bass: 130.81, notes: [261.63, 329.63, 392.0, 493.88] },
      { bass: 98.0, notes: [246.94, 293.66, 392.0, 440.0] },
      { bass: 110.0, notes: [220.0, 261.63, 329.63, 392.0] },
      { bass: 87.31, notes: [220.0, 261.63, 329.63, 349.23] },
    ];

    const barLen = 3.6;
    const totalBars = Math.max(1, Math.ceil(durationSec / barLen));
    const oscs: OscillatorNode[] = [];

    for (let bar = 0; bar < totalBars; bar++) {
      const start = now + bar * barLen;
      if (start >= now + durationSec) break;
      const stop = Math.min(now + durationSec + 0.25, start + barLen + 0.5);
      const chord = chords[bar % chords.length];

      // Sustained warm pad notes
      chord.notes.forEach((freq) => {
        const osc = ctx.createOscillator();
        const ng = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);
        ng.gain.setValueAtTime(0.0001, start);
        ng.gain.exponentialRampToValueAtTime(0.14, start + 0.55);
        ng.gain.setValueAtTime(0.12, Math.max(start + 0.6, stop - 0.8));
        ng.gain.exponentialRampToValueAtTime(0.0001, stop);
        osc.connect(ng);
        ng.connect(filter);
        osc.start(start);
        osc.stop(stop + 0.04);
        oscs.push(osc);
      });

      // Gentle rhythmic bass pulse inspired by a calm steady heartbeat
      const pulseOffsets = [0, 0.9, 1.8, 2.7];
      pulseOffsets.forEach((off, pi) => {
        const ps = start + off;
        if (ps >= now + durationSec) return;
        const pe = Math.min(now + durationSec + 0.1, ps + 0.72);
        const bass = ctx.createOscillator();
        const bg = ctx.createGain();
        bass.type = 'triangle';
        bass.frequency.setValueAtTime(chord.bass, ps);
        const bv = pi === 0 ? 0.30 : 0.18;
        bg.gain.setValueAtTime(0.0001, ps);
        bg.gain.linearRampToValueAtTime(bv, ps + 0.04);
        bg.gain.exponentialRampToValueAtTime(0.0001, pe);
        bass.connect(bg);
        bg.connect(filter);
        bass.start(ps);
        bass.stop(pe + 0.03);
        oscs.push(bass);
      });

      // Soft melodic shimmer pluck on beat 2 & 4
      [chord.notes[2], chord.notes[3]].forEach((mf, mi) => {
        const ms = start + (mi === 0 ? 0.9 : 2.25);
        if (ms >= now + durationSec) return;
        const me = Math.min(now + durationSec + 0.15, ms + 1.15);
        const pluck = ctx.createOscillator();
        const pg = ctx.createGain();
        pluck.type = 'sine';
        pluck.frequency.setValueAtTime(mf * 2, ms);
        pg.gain.setValueAtTime(0.0001, ms);
        pg.gain.linearRampToValueAtTime(0.10, ms + 0.03);
        pg.gain.exponentialRampToValueAtTime(0.0001, me);
        pluck.connect(pg);
        pg.connect(filter);
        pluck.start(ms);
        pluck.stop(me + 0.03);
        oscs.push(pluck);
      });
    }

    stopCallbacks.push(() => {
      oscs.forEach((o) => {
        try {
          o.stop();
          o.disconnect();
        } catch {
          // ignore
        }
      });
      filter.disconnect();
    });
  } else {
    // 'warm' — Doux & solennel institutional pad (Fmaj7 -> Cmaj7 -> Am7 -> G6)
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 780;
    filter.Q.value = 0.7;
    filter.connect(masterGain);

    const peak = (duckForVoice ? 0.14 : 0.30) * userGain;
    applyMasterEnvelope(peak);

    const chords = [
      [87.31, 174.61, 220.0, 261.63, 329.63],
      [65.41, 130.81, 196.0, 246.94, 329.63],
      [110.0, 164.81, 196.0, 261.63, 329.63],
      [98.0, 146.83, 196.0, 246.94, 293.66],
    ];

    const chordLen = 5.0;
    const steps = Math.max(1, Math.ceil(durationSec / chordLen));
    const oscs: OscillatorNode[] = [];

    for (let i = 0; i < steps; i++) {
      const start = now + i * chordLen;
      if (start >= now + durationSec) break;
      const stop = Math.min(now + durationSec + 0.3, start + chordLen + 0.9);
      const notes = chords[i % chords.length];

      notes.forEach((freq, ni) => {
        const osc = ctx.createOscillator();
        const ng = ctx.createGain();
        osc.type = ni === 0 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(freq, start);
        const amp = ni === 0 ? 0.18 : 0.22;
        ng.gain.setValueAtTime(0.0001, start);
        ng.gain.exponentialRampToValueAtTime(amp, start + 1.1);
        ng.gain.setValueAtTime(amp * 0.85, Math.max(start + 1.2, stop - 1.2));
        ng.gain.exponentialRampToValueAtTime(0.0001, stop);
        osc.connect(ng);
        ng.connect(filter);
        osc.start(start);
        osc.stop(stop + 0.05);
        oscs.push(osc);
      });
    }

    stopCallbacks.push(() => {
      oscs.forEach((o) => {
        try {
          o.stop();
          o.disconnect();
        } catch {
          // ignore
        }
      });
      filter.disconnect();
    });
  }

  return () => {
    try {
      const stopAt = ctx.currentTime;
      masterGain.gain.cancelScheduledValues(stopAt);
      masterGain.gain.setValueAtTime(Math.max(0.0001, masterGain.gain.value), stopAt);
      masterGain.gain.exponentialRampToValueAtTime(0.0001, stopAt + 0.22);
      window.setTimeout(() => {
        stopCallbacks.forEach((fn) => fn());
        try {
          masterGain.disconnect();
        } catch {
          // ignore
        }
      }, 280);
    } catch {
      // ignore
    }
  };
}
