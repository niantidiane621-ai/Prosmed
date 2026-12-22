import React, { useEffect, useRef, useState } from 'react';
import { Mic, Play, Square, Trash2, Upload, Volume2 } from 'lucide-react';
import type { SceneVoiceEntry } from '../utils/sceneScripts';
import { startMicRecording, type ActiveMicSession } from '../utils/micRecorder';

interface SceneVoiceBarProps {
  sceneId: string;
  label: string;
  entry?: SceneVoiceEntry;
  primaryColor: string;
  accentColor: string;
  inverted?: boolean;
  readOnly?: boolean;
  onSave: (sceneId: string, blob: Blob, fileName: string, fallbackDurationSec?: number) => void;
  onRemove: (sceneId: string) => void;
  onNotify: (msg: string) => void;
}

function fmtSec(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

export const SceneVoiceBar: React.FC<SceneVoiceBarProps> = ({
  sceneId,
  label,
  entry,
  primaryColor,
  accentColor,
  inverted = false,
  readOnly = false,
  onSave,
  onRemove,
  onNotify,
}) => {
  const [isPlaying, setIsPlaying] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recSec, setRecSec] = useState(0);

  const audioRef = useRef<HTMLAudioElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const micSessionRef = useRef<ActiveMicSession | null>(null);

  useEffect(() => {
    return () => {
      micSessionRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    setIsPlaying(false);
  }, [entry?.url]);

  const togglePlay = () => {
    const el = audioRef.current;
    if (!el || !entry) return;
    if (isPlaying) {
      el.pause();
      setIsPlaying(false);
    } else {
      el.currentTime = 0;
      el.play().catch(() => {
        onNotify('Impossible de lire cet audio sur ce navigateur.');
      });
      setIsPlaying(true);
    }
  };

  const startMic = async () => {
    setRecSec(0);
    const session = await startMicRecording({
      onTick: (sec) => setRecSec(sec),
      onError: (msg) => {
        micSessionRef.current = null;
        setIsRecording(false);
        setRecSec(0);
        onNotify(msg);
      },
      onComplete: ({ blob, ext, durationSec }) => {
        micSessionRef.current = null;
        setIsRecording(false);
        setRecSec(0);
        onSave(sceneId, blob, `lecture-${sceneId}.${ext}`, durationSec);
      },
    });
    if (session) {
      micSessionRef.current = session;
      setIsRecording(true);
    }
  };

  const stopMic = () => {
    micSessionRef.current?.stop();
  };

  const handleFile = (file: File | undefined) => {
    if (!file) return;
    const valid =
      file.type.startsWith('audio/') ||
      /\.(mp3|m4a|wav|ogg|opus|webm|aac)$/i.test(file.name);
    if (!valid) {
      onNotify('Format audio non reconnu. Utilisez MP3, M4A, WAV, OGG ou WebM.');
      return;
    }
    onSave(sceneId, file, file.name);
  };

  const baseBg = inverted ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.86)';
  const baseBorder = inverted ? 'rgba(255,255,255,0.22)' : 'rgba(17,37,69,0.14)';
  const textColor = inverted ? '#F8F5EE' : primaryColor;
  const mutedColor = inverted ? 'rgba(248,245,238,0.72)' : '#6B665D';

  if (readOnly && !entry) {
    return null;
  }

  return (
    <div
      className="no-print inline-flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2 text-xs"
      style={{ backgroundColor: baseBg, borderColor: baseBorder }}
    >
      {entry && (
        <audio
          ref={audioRef}
          src={entry.url}
          preload="metadata"
          onEnded={() => setIsPlaying(false)}
          onPause={() => setIsPlaying(false)}
        />
      )}
      <input
        ref={fileRef}
        type="file"
        accept="audio/*,.mp3,.m4a,.wav,.ogg,.opus,.webm,.aac"
        className="hidden"
        onChange={(e) => {
          handleFile(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      {entry ? (
        <button
          type="button"
          onClick={togglePlay}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-semibold text-white transition-opacity hover:opacity-90 cursor-pointer"
          style={{ backgroundColor: isPlaying ? accentColor : primaryColor }}
        >
          {isPlaying ? (
            <Square className="w-3 h-3 fill-current" />
          ) : (
            <Play className="w-3 h-3 fill-current" />
          )}
          <span>{isPlaying ? 'Arrêter' : 'Lire la page'}</span>
          {entry.durationSec > 0 && (
            <span className="opacity-80 tabular-nums">{fmtSec(entry.durationSec)}</span>
          )}
        </button>
      ) : (
        <span className="inline-flex items-center gap-1.5 font-medium" style={{ color: mutedColor }}>
          <Volume2 className="w-3.5 h-3.5" style={{ color: accentColor }} />
          <span>{label}</span>
        </span>
      )}

      {!readOnly && (
        <>
          <button
            type="button"
            onClick={isRecording ? stopMic : startMic}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium border transition-colors cursor-pointer"
            style={
              isRecording
                ? { backgroundColor: '#7D2E2E', borderColor: '#7D2E2E', color: '#FFFFFF' }
                : { borderColor: baseBorder, color: textColor }
            }
          >
            {isRecording ? (
              <>
                <Square className="w-2.5 h-2.5 fill-current" />
                <span className="tabular-nums">Arrêter ({fmtSec(recSec)})</span>
              </>
            ) : (
              <>
                <Mic className="w-3 h-3" />
                <span>{entry ? 'Réenregistrer' : 'Enregistrer ma voix'}</span>
              </>
            )}
          </button>

          {!isRecording && (
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              aria-label="Importer un audio pour cette section"
              title="Importer un audio (MP3, M4A, WAV)"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border transition-colors cursor-pointer hover:opacity-80"
              style={{ borderColor: baseBorder, color: textColor }}
            >
              <Upload className="w-3 h-3" />
            </button>
          )}

          {entry && !isRecording && (
            <button
              type="button"
              onClick={() => onRemove(sceneId)}
              aria-label="Supprimer l’enregistrement"
              title="Supprimer l’enregistrement"
              className="inline-flex items-center justify-center p-1 rounded-md transition-opacity hover:opacity-75 cursor-pointer"
              style={{ color: inverted ? '#F4A3A3' : '#7D2E2E' }}
            >
              <Trash2 className="w-3 h-3" />
            </button>
          )}
        </>
      )}
    </div>
  );
};
