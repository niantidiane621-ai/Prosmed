import React, { useEffect, useRef, useState } from 'react';
import { Play, Pause, Volume2 } from 'lucide-react';

interface VoiceNotePlayerProps {
  audioUrl: string;
  title: string;
  subtitle?: string;
  fileName?: string;
  primaryColor: string;
  accentColor: string;
  compact?: boolean;
}

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export const VoiceNotePlayer: React.FC<VoiceNotePlayerProps> = ({
  audioUrl,
  title,
  subtitle,
  fileName,
  primaryColor,
  accentColor,
  compact = false,
}) => {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  useEffect(() => {
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
  }, [audioUrl]);

  const togglePlay = () => {
    const el = audioRef.current;
    if (!el) return;
    if (isPlaying) {
      el.pause();
    } else {
      el.play().catch(() => {
        setIsPlaying(false);
      });
    }
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const el = audioRef.current;
    const next = parseFloat(e.target.value);
    setCurrentTime(next);
    if (el) {
      el.currentTime = next;
    }
  };

  const progress = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <div
      className={`rounded-lg border bg-white ${compact ? 'p-3' : 'p-5 md:p-6'}`}
      style={{ borderColor: `${primaryColor}22` }}
    >
      <audio
        ref={audioRef}
        src={audioUrl}
        preload="metadata"
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onEnded={() => {
          setIsPlaying(false);
          setCurrentTime(0);
        }}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
      />

      <div className={`flex items-center ${compact ? 'gap-3' : 'gap-4'}`}>
        <button
          type="button"
          onClick={togglePlay}
          aria-label={isPlaying ? 'Mettre la note vocale en pause' : 'Écouter la note vocale'}
          className={`${compact ? 'w-9 h-9' : 'w-12 h-12'} rounded-full flex items-center justify-center text-white shrink-0 transition-opacity hover:opacity-90 cursor-pointer`}
          style={{ backgroundColor: primaryColor }}
        >
          {isPlaying ? (
            <Pause className={compact ? 'w-4 h-4' : 'w-5 h-5'} />
          ) : (
            <Play className={`${compact ? 'w-4 h-4' : 'w-5 h-5'} ml-0.5`} />
          )}
        </button>

        <div className="flex-1 min-w-0 space-y-1.5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div
                className={`${compact ? 'text-xs' : 'text-sm'} font-semibold truncate`}
                style={{ color: primaryColor }}
              >
                {title}
              </div>
              {!compact && subtitle && (
                <p className="text-xs text-[#6B665D] mt-0.5 leading-relaxed">
                  {subtitle}
                </p>
              )}
              {compact && fileName && (
                <div className="text-[11px] text-[#6B665D] truncate">{fileName}</div>
              )}
            </div>
            <div className="flex items-center gap-1 text-xs font-medium tabular-nums text-[#5C5850] shrink-0">
              <Volume2 className="w-3.5 h-3.5 opacity-60 hidden sm:inline" />
              <span>{formatTime(currentTime)}</span>
              <span className="opacity-40">/</span>
              <span>{formatTime(duration)}</span>
            </div>
          </div>

          <div className="relative flex items-center">
            <div className="w-full h-1.5 rounded-full bg-[#ECE8DF] overflow-hidden">
              <div
                className="h-full rounded-full transition-[width] duration-100"
                style={{
                  width: `${progress}%`,
                  backgroundColor: accentColor,
                }}
              />
            </div>
            <input
              type="range"
              min={0}
              max={duration || 0}
              step={0.1}
              value={currentTime}
              onChange={handleSeek}
              aria-label="Position de lecture de la note vocale"
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
            />
          </div>
        </div>
      </div>
    </div>
  );
};
