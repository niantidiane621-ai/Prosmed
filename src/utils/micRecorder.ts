export interface MicRecordingResult {
  blob: Blob;
  mimeType: string;
  ext: 'webm' | 'm4a' | 'ogg';
  durationSec: number;
}

export interface ActiveMicSession {
  stop: () => void;
  abort: () => void;
}

function pickSupportedAudioMime(): { mimeType: string; ext: 'webm' | 'm4a' | 'ogg' } {
  if (typeof MediaRecorder === 'undefined') {
    return { mimeType: '', ext: 'webm' };
  }
  const candidates: { mimeType: string; ext: 'webm' | 'm4a' | 'ogg' }[] = [
    { mimeType: 'audio/webm;codecs=opus', ext: 'webm' },
    { mimeType: 'audio/webm', ext: 'webm' },
    { mimeType: 'audio/mp4;codecs=mp4a.40.2', ext: 'm4a' },
    { mimeType: 'audio/mp4', ext: 'm4a' },
    { mimeType: 'audio/ogg;codecs=opus', ext: 'ogg' },
  ];
  for (const c of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(c.mimeType)) {
        return c;
      }
    } catch {
      // continue
    }
  }
  return { mimeType: '', ext: 'webm' };
}

export function formatMicError(err: unknown): string {
  const name = err instanceof DOMException || err instanceof Error ? err.name : '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
    return 'Accès au micro bloqué. Autorisez le microphone dans votre navigateur (icône cadenas ou micro) puis réessayez.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'Aucun microphone détecté sur cet appareil. Branchez un micro ou importez un fichier audio.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'Le microphone est déjà utilisé par une autre application. Fermez-la puis réessayez.';
  }
  return 'Micro inaccessible. Vérifiez les permissions du navigateur ou importez un fichier vocal.';
}

export async function startMicRecording(options: {
  onComplete: (result: MicRecordingResult) => void;
  onLevel?: (level: number) => void;
  onTick?: (seconds: number) => void;
  onError?: (message: string) => void;
}): Promise<ActiveMicSession | null> {
  if (
    typeof window === 'undefined' ||
    !navigator.mediaDevices?.getUserMedia ||
    typeof MediaRecorder === 'undefined'
  ) {
    options.onError?.(
      'L’enregistrement micro n’est pas pris en charge sur ce navigateur. Vous pouvez importer un fichier audio.'
    );
    return null;
  }

  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
  } catch (firstErr) {
    const errName = firstErr instanceof DOMException || firstErr instanceof Error ? firstErr.name : '';
    if (errName === 'OverconstrainedError' || errName === 'ConstraintNotSatisfiedError') {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch (fallbackErr) {
        options.onError?.(formatMicError(fallbackErr));
        return null;
      }
    } else {
      options.onError?.(formatMicError(firstErr));
      return null;
    }
  }

  // Ensure audio track is explicitly enabled
  stream.getAudioTracks().forEach((track) => {
    track.enabled = true;
  });

  const { mimeType, ext } = pickSupportedAudioMime();
  let recorder: MediaRecorder;
  try {
    recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
  } catch {
    recorder = new MediaRecorder(stream);
  }

  // Real-time audio level meter via Web Audio AnalyserNode
  let meterCtx: AudioContext | null = null;
  let meterRaf: number | null = null;
  if (options.onLevel) {
    try {
      meterCtx = new AudioContext();
      if (meterCtx.state === 'suspended') {
        void meterCtx.resume();
      }
      const source = meterCtx.createMediaStreamSource(stream);
      const analyser = meterCtx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.72;
      source.connect(analyser);
      const data = new Uint8Array(analyser.fftSize);
      const updateMeter = () => {
        analyser.getByteTimeDomainData(data);
        let sumSq = 0;
        for (let i = 0; i < data.length; i++) {
          const v = (data[i] - 128) / 128;
          sumSq += v * v;
        }
        const rms = Math.sqrt(sumSq / data.length);
        const normalized = Math.min(1, rms * 4.5);
        options.onLevel?.(normalized);
        meterRaf = requestAnimationFrame(updateMeter);
      };
      meterRaf = requestAnimationFrame(updateMeter);
    } catch {
      // Meter optional; recording still works
    }
  }

  const chunks: Blob[] = [];
  const startedAt = performance.now();
  let aborted = false;
  let tickTimer: number | null = window.setInterval(() => {
    const elapsed = Math.floor((performance.now() - startedAt) / 1000);
    options.onTick?.(elapsed);
  }, 500);

  const cleanup = () => {
    if (tickTimer !== null) {
      window.clearInterval(tickTimer);
      tickTimer = null;
    }
    if (meterRaf !== null) {
      cancelAnimationFrame(meterRaf);
      meterRaf = null;
    }
    options.onLevel?.(0);
    if (meterCtx) {
      meterCtx.close().catch(() => {});
      meterCtx = null;
    }
    stream.getTracks().forEach((t) => t.stop());
  };

  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) {
      chunks.push(ev.data);
    }
  };

  recorder.onerror = () => {
    cleanup();
    options.onError?.('Une erreur est survenue pendant l’enregistrement micro.');
  };

  recorder.onstop = () => {
    const durationSec = Math.max(0.2, (performance.now() - startedAt) / 1000);
    const finalMime = recorder.mimeType || mimeType || 'audio/webm';
    const blob = new Blob(chunks, { type: finalMime });
    cleanup();
    if (!aborted && blob.size > 0) {
      options.onComplete({ blob, mimeType: finalMime, ext, durationSec });
    }
  };

  // Timeslice ensures chunks flush reliably across Chromium, Safari, and mobile browsers
  recorder.start(250);

  return {
    stop: () => {
      if (recorder.state !== 'inactive') {
        try {
          recorder.requestData();
        } catch {
          // ignore if unsupported
        }
        recorder.stop();
      } else {
        cleanup();
      }
    },
    abort: () => {
      aborted = true;
      if (recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch {
          cleanup();
        }
      } else {
        cleanup();
      }
    },
  };
}
