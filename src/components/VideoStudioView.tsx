import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { QRCodeCanvas } from 'qrcode.react';
import {
  Play,
  Pause,
  RotateCcw,
  Download,
  Film,
  Mic,
  Square,
  Upload,
  Trash2,
  Volume2,
  VolumeX,
  Share2,
  Music,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import type { CampaignState } from '../types/campaign';
import { JOURNEY_SLIDES, resolveActiveFont, resolveActivePalette } from '../data/presets';
import {
  VIDEO_SPECS,
  getVideoScenes,
  renderCampaignFrame,
  type DrawableMedia,
  type JourneyAssetItem,
  type VideoAspect,
  type VideoAssets,
} from '../utils/videoRenderer';
import {
  MUSIC_PRESETS,
  startBackgroundMusic,
  type MusicTrackId,
} from '../utils/backgroundMusic';
import { buildSceneScripts, type SceneVoiceMap } from '../utils/sceneScripts';

interface VideoStudioViewProps {
  state: CampaignState;
  voiceNoteUrl: string | null;
  voiceNoteFileName: string | null;
  sceneVoices: SceneVoiceMap;
  onSaveVoiceNote: (blob: Blob, fileName: string) => void;
  onRemoveVoiceNote: () => void;
  onSaveSceneVoice: (sceneId: string, blob: Blob, fileName: string) => void;
  onRemoveSceneVoice: (sceneId: string) => void;
  onNotify: (msg: string) => void;
}

function formatSeconds(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

function loadImageElement(src: string | null): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/**
 * Downscales large camera photos (e.g. 4032x3024 / 5760x3840) onto an offscreen canvas
 * once so 30 fps video canvas playback and export stay silky smooth while preserving
 * the browser's automatic EXIF orientation.
 */
async function loadDrawableMedia(src: string | null, maxEdge = 1400): Promise<DrawableMedia | null> {
  const img = await loadImageElement(src);
  if (!img || img.naturalWidth === 0 || img.naturalHeight === 0) return null;
  const maxSide = Math.max(img.naturalWidth, img.naturalHeight);
  if (maxSide <= maxEdge) return img;
  const scale = maxEdge / maxSide;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.naturalWidth * scale);
  canvas.height = Math.round(img.naturalHeight * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) return img;
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function pickSupportedVideoMime(): { mimeType: string; ext: 'mp4' | 'webm' } {
  const candidates: { mimeType: string; ext: 'mp4' | 'webm' }[] = [
    { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', ext: 'mp4' },
    { mimeType: 'video/mp4;codecs=avc1', ext: 'mp4' },
    { mimeType: 'video/mp4', ext: 'mp4' },
    { mimeType: 'video/webm;codecs=vp9,opus', ext: 'webm' },
    { mimeType: 'video/webm;codecs=vp8,opus', ext: 'webm' },
    { mimeType: 'video/webm', ext: 'webm' },
  ];
  for (const c of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(c.mimeType)) {
      return c;
    }
  }
  return { mimeType: '', ext: 'webm' };
}



export const VideoStudioView: React.FC<VideoStudioViewProps> = ({
  state,
  voiceNoteUrl,
  voiceNoteFileName,
  sceneVoices,
  onSaveVoiceNote,
  onRemoveVoiceNote,
  onSaveSceneVoice,
  onRemoveSceneVoice,
  onNotify,
}) => {
  const palette = resolveActivePalette(state);
  const font = resolveActiveFont(state);

  const [aspect, setAspect] = useState<VideoAspect>('story');
  const [manualDuration, setManualDuration] = useState<number>(42);
  const [syncToVoice, setSyncToVoice] = useState<boolean>(true);
  const [voiceDuration, setVoiceDuration] = useState<number>(0);
  const [musicTrack, setMusicTrack] = useState<MusicTrackId>('piano');
  const [musicVolume, setMusicVolume] = useState<number>(65);
  const [customMusicName, setCustomMusicName] = useState<string | null>(null);
  const [customMusicBuffer, setCustomMusicBuffer] = useState<AudioBuffer | null>(null);
  const [auditioningTrack, setAuditioningTrack] = useState<MusicTrackId | null>(null);

  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [progress, setProgress] = useState<number>(0.14); // Start on attractive candidate portrait frame
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [exportProgress, setExportProgress] = useState<number>(0);
  const [exportResult, setExportResult] = useState<{
    url: string;
    blob: Blob;
    ext: 'mp4' | 'webm';
    fileName: string;
  } | null>(null);

  const [isDraggingAudio, setIsDraggingAudio] = useState(false);
  const [isRecordingMic, setIsRecordingMic] = useState(false);
  const [micSeconds, setMicSeconds] = useState(0);
  const [recordingSceneId, setRecordingSceneId] = useState<string | null>(null);
  const [sceneMicSeconds, setSceneMicSeconds] = useState(0);
  const [expandedSceneId, setExpandedSceneId] = useState<string | null>('intro');
  const [playingScenePreviewId, setPlayingScenePreviewId] = useState<string | null>(null);
  const [showGlobalVoice, setShowGlobalVoice] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const qrWrapRef = useRef<HTMLDivElement>(null);
  const previewAudioRef = useRef<HTMLAudioElement>(null);
  const assetsRef = useRef<VideoAssets>({
    primaryImg: null,
    secondaryImg: null,
    logoImg: null,
    qrCanvas: null,
    journeyItems: [],
  });
  const [assetsVersion, setAssetsVersion] = useState(0);

  const rafRef = useRef<number | null>(null);
  const playStartTimeRef = useRef<number>(0);
  const exportAbortRef = useRef<boolean>(false);
  const audioInputRef = useRef<HTMLInputElement>(null);
  const musicInputRef = useRef<HTMLInputElement>(null);
  const micRecorderRef = useRef<MediaRecorder | null>(null);
  const micChunksRef = useRef<Blob[]>([]);
  const micTimerRef = useRef<number | null>(null);
  const ambientStopRef = useRef<(() => void) | null>(null);
  const sceneFileInputRef = useRef<HTMLInputElement>(null);
  const sceneUploadTargetRef = useRef<string | null>(null);
  const sceneMicRecorderRef = useRef<MediaRecorder | null>(null);
  const sceneMicChunksRef = useRef<Blob[]>([]);
  const sceneMicTimerRef = useRef<number | null>(null);
  const activeSceneAudioRef = useRef<HTMLAudioElement | null>(null);
  const activeSceneIdPlayingRef = useRef<string | null>(null);
  const singleScenePreviewRef = useRef<HTMLAudioElement | null>(null);
  const auditionStopRef = useRef<(() => void) | null>(null);
  const auditionTimerRef = useRef<number | null>(null);
  const previewAudioCtxRef = useRef<AudioContext | null>(null);
  const customMusicArrayBufRef = useRef<ArrayBuffer | null>(null);

  const spec = VIDEO_SPECS[aspect];
  const journeySlidesToUse = useMemo(
    () =>
      JOURNEY_SLIDES.filter((slide) =>
        slide.isSecondarySlot ? state.showSecondaryPhoto && Boolean(state.secondaryPhotoUrl) : true
      ).map((slide) =>
        slide.isSecondarySlot
          ? {
              ...slide,
              src: state.secondaryPhotoUrl,
              offsetY: state.secondaryPhotoOffsetY,
              story: state.secondaryPhotoCaption || slide.story,
            }
          : slide
      ),
    [state.showSecondaryPhoto, state.secondaryPhotoUrl, state.secondaryPhotoOffsetY, state.secondaryPhotoCaption]
  );

  const sceneScripts = useMemo(() => buildSceneScripts(state), [state]);
  const journeyCount = assetsRef.current.journeyItems.length;
  const baseScenes = useMemo(
    () => getVideoScenes(journeyCount || journeySlidesToUse.length),
    [journeyCount, journeySlidesToUse.length]
  );
  const recordedSceneCount = useMemo(
    () => baseScenes.filter((sc) => Boolean(sceneVoices[sc.id])).length,
    [baseScenes, sceneVoices]
  );
  const hasSceneVoices = recordedSceneCount > 0;

  // Dynamically stretch scenes so recorded readings are never cut off
  const { scenes, effectiveDuration } = useMemo(() => {
    if (hasSceneVoices && syncToVoice) {
      const durations = baseScenes.map((sc) => {
        const defaultDur = Math.max(4.5, (sc.end - sc.start) * manualDuration);
        const clip = sceneVoices[sc.id];
        if (clip && clip.durationSec > 0.5) {
          return Math.max(defaultDur, clip.durationSec + 0.9);
        }
        return defaultDur;
      });
      const total = Math.max(12, Math.min(180, durations.reduce((a, b) => a + b, 0)));
      let acc = 0;
      const mapped = baseScenes.map((sc, idx) => {
        const start = acc / total;
        acc += durations[idx];
        const end = idx === baseScenes.length - 1 ? 1 : acc / total;
        return { ...sc, start, end };
      });
      return { scenes: mapped, effectiveDuration: total };
    }

    if (voiceNoteUrl && syncToVoice && voiceDuration > 2) {
      return {
        scenes: baseScenes,
        effectiveDuration: Math.max(20, Math.min(120, Math.ceil(voiceDuration + 1.5))),
      };
    }

    return { scenes: baseScenes, effectiveDuration: manualDuration };
  }, [baseScenes, hasSceneVoices, manualDuration, sceneVoices, syncToVoice, voiceDuration, voiceNoteUrl]);

  const safeQrValue =
    state.qrUrl && state.qrUrl.trim().length > 0
      ? state.qrUrl.trim()
      : typeof window !== 'undefined'
        ? `${window.location.origin}/#programme`
        : '/#programme';

  // Probe voice note duration when loaded
  useEffect(() => {
    if (!voiceNoteUrl) {
      setVoiceDuration(0);
      return;
    }
    const audio = new Audio(voiceNoteUrl);
    const onMeta = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setVoiceDuration(audio.duration);
      }
    };
    audio.addEventListener('loadedmetadata', onMeta);
    return () => {
      audio.removeEventListener('loadedmetadata', onMeta);
    };
  }, [voiceNoteUrl]);

  // Revoke previous exported video object URL on replace/unmount
  useEffect(() => {
    return () => {
      if (exportResult?.url) {
        URL.revokeObjectURL(exportResult.url);
      }
    };
  }, [exportResult?.url]);

  // Clean up mic / playback timers on unmount
  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (micTimerRef.current) window.clearInterval(micTimerRef.current);
      if (sceneMicTimerRef.current) window.clearInterval(sceneMicTimerRef.current);
      if (auditionTimerRef.current) window.clearTimeout(auditionTimerRef.current);
      if (ambientStopRef.current) ambientStopRef.current();
      if (auditionStopRef.current) auditionStopRef.current();
      if (activeSceneAudioRef.current) {
        activeSceneAudioRef.current.pause();
        activeSceneAudioRef.current = null;
      }
      if (singleScenePreviewRef.current) {
        singleScenePreviewRef.current.pause();
        singleScenePreviewRef.current = null;
      }
      if (previewAudioCtxRef.current) {
        previewAudioCtxRef.current.close().catch(() => {});
      }
    };
  }, []);

  // Load & cache images + QR canvas into VideoAssets
  useEffect(() => {
    let cancelled = false;
    Promise.all([
      loadDrawableMedia(state.photoUrl, 1280),
      loadDrawableMedia(state.showSecondaryPhoto ? state.secondaryPhotoUrl : null, 1280),
      loadImageElement(state.logoUrl || '/assets/prosmed_106_emblem.jpg'),
      Promise.all(
        journeySlidesToUse.map(async (slide): Promise<JourneyAssetItem | null> => {
          const media = await loadDrawableMedia(slide.src, 1360);
          return media ? { slide, media } : null;
        })
      ),
    ]).then(([primaryImg, secondaryImg, logoImg, loadedJourney]) => {
      if (cancelled) return;
      const qrCanvas = qrWrapRef.current?.querySelector('canvas') ?? null;
      assetsRef.current = {
        primaryImg,
        secondaryImg,
        logoImg,
        qrCanvas,
        journeyItems: loadedJourney.filter((item): item is JourneyAssetItem => item !== null),
      };
      setAssetsVersion((v) => v + 1);
    });
    return () => {
      cancelled = true;
    };
  }, [state.photoUrl, state.secondaryPhotoUrl, state.showSecondaryPhoto, state.logoUrl, safeQrValue, journeySlidesToUse]);

  const drawFrame = useCallback(
    (normT: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const qrCanvas = qrWrapRef.current?.querySelector('canvas') ?? assetsRef.current.qrCanvas;
      assetsRef.current.qrCanvas = qrCanvas;
      renderCampaignFrame(
        ctx,
        spec.width,
        spec.height,
        normT,
        state,
        palette,
        font,
        assetsRef.current,
        scenes
      );
    },
    [spec.width, spec.height, state, palette, font, scenes]
  );

  // Redraw immediately when static inputs or assets change
  useEffect(() => {
    if (!isPlaying && !isExporting) {
      drawFrame(progress);
    }
  }, [drawFrame, progress, isPlaying, isExporting, assetsVersion]);

  const stopAudition = useCallback(() => {
    if (auditionTimerRef.current) {
      window.clearTimeout(auditionTimerRef.current);
      auditionTimerRef.current = null;
    }
    if (auditionStopRef.current) {
      auditionStopRef.current();
      auditionStopRef.current = null;
    }
    setAuditioningTrack(null);
  }, []);

  const stopSingleScenePreview = useCallback(() => {
    if (singleScenePreviewRef.current) {
      singleScenePreviewRef.current.pause();
      singleScenePreviewRef.current = null;
    }
    setPlayingScenePreviewId(null);
  }, []);

  const stopPreviewPlayback = useCallback(() => {
    setIsPlaying(false);
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
    }
    if (activeSceneAudioRef.current) {
      activeSceneAudioRef.current.pause();
      activeSceneAudioRef.current = null;
    }
    activeSceneIdPlayingRef.current = null;
    if (ambientStopRef.current) {
      ambientStopRef.current();
      ambientStopRef.current = null;
    }
    stopAudition();
    stopSingleScenePreview();
  }, [stopAudition, stopSingleScenePreview]);

  const handleAuditionTrack = useCallback(
    (trackId: MusicTrackId) => {
      if (trackId === 'none') {
        stopAudition();
        return;
      }
      if (auditioningTrack === trackId) {
        stopAudition();
        return;
      }
      stopPreviewPlayback();
      if (trackId === 'custom' && !customMusicBuffer) {
        musicInputRef.current?.click();
        return;
      }
      try {
        if (!previewAudioCtxRef.current || previewAudioCtxRef.current.state === 'closed') {
          previewAudioCtxRef.current = new AudioContext();
        }
        const ctx = previewAudioCtxRef.current;
        if (ctx.state === 'suspended') {
          void ctx.resume();
        }
        const previewSec = trackId === 'custom' ? 12 : 9;
        auditionStopRef.current = startBackgroundMusic({
          ctx,
          destination: ctx.destination,
          trackId,
          durationSec: previewSec,
          volumePercent: musicVolume,
          duckForVoice: false,
          customMusicBuffer,
        });
        setAuditioningTrack(trackId);
        auditionTimerRef.current = window.setTimeout(() => {
          setAuditioningTrack(null);
          auditionStopRef.current = null;
        }, previewSec * 1000);
      } catch {
        onNotify('Lecture audio indisponible sur ce navigateur.');
      }
    },
    [auditioningTrack, customMusicBuffer, musicVolume, onNotify, stopAudition, stopPreviewPlayback]
  );

  const handleCustomMusicFile = useCallback(
    async (file: File | undefined) => {
      if (!file) return;
      const valid =
        file.type.startsWith('audio/') ||
        /\.(mp3|m4a|wav|ogg|opus|webm|aac)$/i.test(file.name);
      if (!valid) {
        onNotify('Format audio non reconnu. Utilisez MP3, M4A, WAV, OGG ou WebM.');
        return;
      }
      try {
        const arrBuf = await file.arrayBuffer();
        const decodeCtx = new AudioContext();
        const decoded = await decodeCtx.decodeAudioData(arrBuf.slice(0));
        await decodeCtx.close().catch(() => {});
        customMusicArrayBufRef.current = arrBuf;
        setCustomMusicBuffer(decoded);
        setCustomMusicName(file.name);
        setMusicTrack('custom');
        onNotify('Musique de fond ajoutée pour la vidéo.');
      } catch {
        onNotify('Impossible de lire ce fichier audio. Essayez un MP3 ou WAV.');
      }
    },
    [onNotify]
  );

  const handleRemoveCustomMusic = useCallback(() => {
    stopAudition();
    customMusicArrayBufRef.current = null;
    setCustomMusicBuffer(null);
    setCustomMusicName(null);
    setMusicTrack('piano');
    onNotify('Musique personnalisée retirée.');
  }, [onNotify, stopAudition]);

  const handleToggleSingleSceneAudio = useCallback(
    (sceneId: string) => {
      const clip = sceneVoices[sceneId];
      if (!clip) return;
      if (playingScenePreviewId === sceneId) {
        stopSingleScenePreview();
        return;
      }
      stopPreviewPlayback();
      const el = new Audio(clip.url);
      el.onended = () => setPlayingScenePreviewId(null);
      el.onerror = () => {
        setPlayingScenePreviewId(null);
        onNotify('Impossible de lire cet enregistrement.');
      };
      singleScenePreviewRef.current = el;
      setPlayingScenePreviewId(sceneId);
      el.play().catch(() => {
        setPlayingScenePreviewId(null);
      });
    },
    [onNotify, playingScenePreviewId, sceneVoices, stopPreviewPlayback, stopSingleScenePreview]
  );

  const handleStartSceneMic = async (sceneId: string) => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      onNotify('L’enregistrement micro n’est pas disponible. Vous pouvez importer un audio.');
      return;
    }
    stopPreviewPlayback();
    // Jump preview directly to that page while recording
    const sc = scenes.find((s) => s.id === sceneId);
    if (sc) {
      const p = sc.start + 0.03;
      setProgress(p);
      drawFrame(p);
    }
    setExpandedSceneId(sceneId);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      sceneMicChunksRef.current = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) sceneMicChunksRef.current.push(ev.data);
      };
      rec.onstop = () => {
        const blob = new Blob(sceneMicChunksRef.current, { type: rec.mimeType || 'audio/webm' });
        stream.getTracks().forEach((t) => t.stop());
        if (sceneMicTimerRef.current) {
          window.clearInterval(sceneMicTimerRef.current);
          sceneMicTimerRef.current = null;
        }
        setRecordingSceneId(null);
        setSceneMicSeconds(0);
        if (blob.size > 0) {
          onSaveSceneVoice(sceneId, blob, `lecture-${sceneId}.webm`);
        }
      };
      sceneMicRecorderRef.current = rec;
      rec.start();
      setRecordingSceneId(sceneId);
      setSceneMicSeconds(0);
      sceneMicTimerRef.current = window.setInterval(() => setSceneMicSeconds((v) => v + 1), 1000);
    } catch {
      onNotify('Micro inaccessible. Autorisez le micro ou importez votre fichier vocal.');
    }
  };

  const handleStopSceneMic = () => {
    if (sceneMicRecorderRef.current && sceneMicRecorderRef.current.state !== 'inactive') {
      sceneMicRecorderRef.current.stop();
    }
  };

  const handleSceneAudioFile = (file: File | undefined) => {
    const targetId = sceneUploadTargetRef.current;
    sceneUploadTargetRef.current = null;
    if (!file || !targetId) return;
    const valid =
      file.type.startsWith('audio/') ||
      /\.(mp3|m4a|wav|ogg|opus|webm|aac)$/i.test(file.name);
    if (!valid) {
      onNotify('Format audio non reconnu. Utilisez MP3, M4A, WAV, OGG ou WebM.');
      return;
    }
    onSaveSceneVoice(targetId, file, file.name);
  };

  const startPreviewPlayback = useCallback(
    (fromProgress?: number) => {
      stopAudition();
      stopSingleScenePreview();
      const startP = fromProgress !== undefined ? fromProgress : progress >= 0.99 ? 0 : progress;
      setProgress(startP);
      setIsPlaying(true);
      const startOffsetMs = startP * effectiveDuration * 1000;
      playStartTimeRef.current = performance.now() - startOffsetMs;
      activeSceneIdPlayingRef.current = null;
      if (activeSceneAudioRef.current) {
        activeSceneAudioRef.current.pause();
        activeSceneAudioRef.current = null;
      }

      // Sync preview global voice note ONLY if no per-scene recordings exist
      if (!hasSceneVoices && voiceNoteUrl && previewAudioRef.current) {
        const audioEl = previewAudioRef.current;
        audioEl.currentTime = Math.min(startP * effectiveDuration, voiceDuration || 0);
        audioEl.play().catch(() => {});
      }

      // Start selected background music during preview
      if (musicTrack !== 'none' && musicVolume > 0) {
        try {
          if (!previewAudioCtxRef.current || previewAudioCtxRef.current.state === 'closed') {
            previewAudioCtxRef.current = new AudioContext();
          }
          const ctx = previewAudioCtxRef.current;
          if (ctx.state === 'suspended') {
            void ctx.resume();
          }
          if (ambientStopRef.current) ambientStopRef.current();
          ambientStopRef.current = startBackgroundMusic({
            ctx,
            destination: ctx.destination,
            trackId: musicTrack,
            durationSec: Math.max(1, effectiveDuration * (1 - startP)),
            volumePercent: musicVolume,
            duckForVoice: hasSceneVoices || Boolean(voiceNoteUrl),
            customMusicBuffer,
          });
        } catch {
          // AudioContext unavailable
        }
      }

      const tick = (now: number) => {
        const elapsedSec = (now - playStartTimeRef.current) / 1000;
        const norm = Math.min(1, elapsedSec / effectiveDuration);
        setProgress(norm);
        drawFrame(norm);

        // Per-scene synchronized voice reading during preview
        if (hasSceneVoices) {
          const activeSc =
            scenes.find((s) => norm >= s.start && norm <= s.end) ?? scenes[scenes.length - 1];
          if (activeSc.id !== activeSceneIdPlayingRef.current) {
            if (activeSceneAudioRef.current) {
              activeSceneAudioRef.current.pause();
              activeSceneAudioRef.current = null;
            }
            activeSceneIdPlayingRef.current = activeSc.id;
            const clip = sceneVoices[activeSc.id];
            if (clip) {
              const el = new Audio(clip.url);
              const offsetInScene = Math.max(0, elapsedSec - activeSc.start * effectiveDuration);
              if (offsetInScene < Math.max(0.2, clip.durationSec - 0.1)) {
                el.currentTime = offsetInScene;
                el.play().catch(() => {});
                activeSceneAudioRef.current = el;
              }
            }
          }
        }

        if (norm >= 1) {
          stopPreviewPlayback();
          return;
        }
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    },
    [
      progress,
      effectiveDuration,
      hasSceneVoices,
      scenes,
      sceneVoices,
      voiceNoteUrl,
      voiceDuration,
      musicTrack,
      musicVolume,
      customMusicBuffer,
      drawFrame,
      stopAudition,
      stopSingleScenePreview,
      stopPreviewPlayback,
    ]
  );

  const handleTogglePlay = () => {
    if (isExporting) return;
    if (isPlaying) {
      stopPreviewPlayback();
    } else {
      startPreviewPlayback();
    }
  };

  const handleRestart = () => {
    if (isExporting) return;
    stopPreviewPlayback();
    setProgress(0);
    drawFrame(0);
    startPreviewPlayback(0);
  };

  const handleScrub = (nextNorm: number) => {
    if (isExporting) return;
    const clamped = Math.max(0, Math.min(1, nextNorm));
    setProgress(clamped);
    drawFrame(clamped);
    if (isPlaying) {
      startPreviewPlayback(clamped);
    }
  };

  // Voice note upload / mic handlers
  const handleAudioFile = (file: File | undefined) => {
    if (!file) return;
    const valid =
      file.type.startsWith('audio/') ||
      /\.(mp3|m4a|wav|ogg|opus|webm|aac)$/i.test(file.name);
    if (!valid) {
      onNotify('Format audio non reconnu. Utilisez MP3, M4A, WAV, OGG ou WebM.');
      return;
    }
    onSaveVoiceNote(file, file.name);
  };

  const handleStartMic = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      onNotify('L’enregistrement micro n’est pas disponible sur ce navigateur.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      micChunksRef.current = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) micChunksRef.current.push(ev.data);
      };
      rec.onstop = () => {
        const blob = new Blob(micChunksRef.current, { type: rec.mimeType || 'audio/webm' });
        stream.getTracks().forEach((t) => t.stop());
        if (micTimerRef.current) {
          window.clearInterval(micTimerRef.current);
          micTimerRef.current = null;
        }
        setIsRecordingMic(false);
        setMicSeconds(0);
        if (blob.size > 0) {
          onSaveVoiceNote(blob, `note-vocale-tidiane-${new Date().toISOString().slice(0, 10)}.webm`);
        }
      };
      micRecorderRef.current = rec;
      rec.start();
      setIsRecordingMic(true);
      setMicSeconds(0);
      micTimerRef.current = window.setInterval(() => setMicSeconds((s) => s + 1), 1000);
    } catch {
      onNotify('Micro inaccessible. Vous pouvez glisser-déposer votre fichier vocal.');
    }
  };

  const handleStopMic = () => {
    if (micRecorderRef.current && micRecorderRef.current.state !== 'inactive') {
      micRecorderRef.current.stop();
    }
  };

  // Real client-side HD Video Export using Canvas captureStream + MediaRecorder + Web Audio mux
  const handleExportVideo = async () => {
    const canvas = canvasRef.current;
    if (!canvas || typeof MediaRecorder === 'undefined') {
      onNotify('Votre navigateur ne prend pas en charge l’export vidéo direct.');
      return;
    }

    stopPreviewPlayback();
    if (document.fonts?.ready) {
      await document.fonts.ready;
    }

    exportAbortRef.current = false;
    setIsExporting(true);
    setExportProgress(0);

    const { mimeType, ext } = pickSupportedVideoMime();
    const videoStream = canvas.captureStream(30);
    const tracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];

    let audioCtx: AudioContext | null = null;
    let voiceSource: AudioBufferSourceNode | null = null;
    const scheduledSceneSources: { source: AudioBufferSourceNode; offsetSec: number }[] = [];
    let stopAmbient: (() => void) | null = null;

    const hasMusic = musicTrack !== 'none' && musicVolume > 0;
    if (hasSceneVoices || voiceNoteUrl || hasMusic) {
      try {
        audioCtx = new AudioContext();
        const dest = audioCtx.createMediaStreamDestination();

        if (hasSceneVoices) {
          // Decode & queue every recorded scene reading aligned to its scene start
          for (const sc of scenes) {
            const clip = sceneVoices[sc.id];
            if (!clip) continue;
            try {
              const buf = await clip.blob.arrayBuffer();
              const decoded = await audioCtx.decodeAudioData(buf);
              const src = audioCtx.createBufferSource();
              src.buffer = decoded;
              const gain = audioCtx.createGain();
              gain.gain.value = 1.0;
              src.connect(gain);
              gain.connect(dest);
              scheduledSceneSources.push({
                source: src,
                offsetSec: sc.start * effectiveDuration + 0.12,
              });
            } catch {
              // Skip unreadable clip
            }
          }
        } else if (voiceNoteUrl) {
          const resp = await fetch(voiceNoteUrl);
          const buf = await resp.arrayBuffer();
          const decoded = await audioCtx.decodeAudioData(buf);
          voiceSource = audioCtx.createBufferSource();
          voiceSource.buffer = decoded;
          const voiceGain = audioCtx.createGain();
          voiceGain.gain.value = 1.0;
          voiceSource.connect(voiceGain);
          voiceGain.connect(dest);
        }

        if (hasMusic) {
          let exportCustomBuf: AudioBuffer | null = null;
          if (musicTrack === 'custom' && customMusicArrayBufRef.current) {
            exportCustomBuf = await audioCtx.decodeAudioData(
              customMusicArrayBufRef.current.slice(0)
            );
          }
          stopAmbient = startBackgroundMusic({
            ctx: audioCtx,
            destination: dest,
            trackId: musicTrack,
            durationSec: effectiveDuration,
            volumePercent: musicVolume,
            duckForVoice: hasSceneVoices || Boolean(voiceNoteUrl),
            customMusicBuffer: exportCustomBuf,
          });
        }

        tracks.push(...dest.stream.getAudioTracks());
      } catch {
        // Proceed with video-only export if audio decoding fails
      }
    }

    const combinedStream = new MediaStream(tracks);
    const recorderOptions: MediaRecorderOptions = {
      videoBitsPerSecond: 4_000_000,
      ...(mimeType ? { mimeType } : {}),
    };

    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(combinedStream, recorderOptions);
    } catch {
      recorder = new MediaRecorder(combinedStream);
    }

    const chunks: Blob[] = [];
    recorder.ondataavailable = (ev) => {
      if (ev.data.size > 0) chunks.push(ev.data);
    };

    const slug = (state.candidateName || 'prosmed')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-');
    const fileName = `campagne-prosmed-${slug}-${aspect}.${ext}`;

    const donePromise = new Promise<void>((resolve) => {
      recorder.onstop = () => resolve();
    });

    // Draw first frame before starting recorder so frame 0 is crisp
    drawFrame(0);
    recorder.start(100);
    const audioStartAt = audioCtx?.currentTime ?? 0;
    if (scheduledSceneSources.length > 0) {
      for (const item of scheduledSceneSources) {
        try {
          item.source.start(audioStartAt + item.offsetSec);
        } catch {
          // ignore
        }
      }
    } else if (voiceSource) {
      try {
        voiceSource.start(audioStartAt);
      } catch {
        // ignore
      }
    }

    const exportStart = performance.now();
    await new Promise<void>((resolve) => {
      const step = (now: number) => {
        if (exportAbortRef.current) {
          resolve();
          return;
        }
        const elapsedSec = (now - exportStart) / 1000;
        const norm = Math.min(1, elapsedSec / effectiveDuration);
        drawFrame(norm);
        setProgress(norm);
        setExportProgress(Math.round(norm * 100));

        if (norm >= 1) {
          resolve();
          return;
        }
        rafRef.current = requestAnimationFrame(step);
      };
      rafRef.current = requestAnimationFrame(step);
    });

    if (recorder.state !== 'inactive') {
      recorder.stop();
    }
    if (stopAmbient) stopAmbient();
    for (const item of scheduledSceneSources) {
      try {
        item.source.stop();
      } catch {
        // ignore
      }
    }
    if (voiceSource) {
      try {
        voiceSource.stop();
      } catch {
        // ignore
      }
    }
    await donePromise;
    if (audioCtx) {
      audioCtx.close().catch(() => {});
    }

    setIsExporting(false);

    if (exportAbortRef.current) {
      setExportProgress(0);
      onNotify('Export vidéo annulé.');
      return;
    }

    const finalBlob = new Blob(chunks, { type: mimeType || `video/${ext}` });
    const nextUrl = URL.createObjectURL(finalBlob);
    setExportResult((prev) => {
      if (prev?.url) URL.revokeObjectURL(prev.url);
      return { url: nextUrl, blob: finalBlob, ext, fileName };
    });

    // Automatically trigger browser download
    const a = document.createElement('a');
    a.href = nextUrl;
    a.download = fileName;
    a.click();
    onNotify(`Vidéo de campagne téléchargée (${ext.toUpperCase()}).`);
  };

  const handleCancelExport = () => {
    exportAbortRef.current = true;
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  };

  const handleShareExport = async () => {
    if (!exportResult) return;
    try {
      const file = new File([exportResult.blob], exportResult.fileName, {
        type: exportResult.blob.type || `video/${exportResult.ext}`,
      });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: `Campagne PROSMED 2027 · ${state.candidateName}`,
          text: `${state.candidateName} · ${state.roleTitle}`,
        });
      } else {
        const a = document.createElement('a');
        a.href = exportResult.url;
        a.download = exportResult.fileName;
        a.click();
        onNotify('Vidéo enregistrée : vous pouvez l’envoyer directement sur WhatsApp ou Instagram.');
      }
    } catch {
      // User cancelled share dialog
    }
  };

  const currentScene =
    scenes.find((s) => progress >= s.start && progress <= s.end) ?? scenes[scenes.length - 1];

  return (
    <div className="flex-1 flex flex-col-reverse lg:grid lg:grid-cols-[372px_1fr] lg:h-[calc(100vh-64px)] lg:overflow-hidden">
      {/* Hidden high-res QR code canvas read by the video renderer */}
      <div
        ref={qrWrapRef}
        aria-hidden="true"
        style={{ position: 'fixed', left: -9999, top: -9999, pointerEvents: 'none' }}
      >
        <QRCodeCanvas
          value={safeQrValue}
          size={360}
          fgColor={palette.primary}
          bgColor="#FFFFFF"
          level="M"
          marginSize={1}
        />
      </div>

      {/* Hidden preview audio track synced during playback */}
      {voiceNoteUrl && <audio ref={previewAudioRef} src={voiceNoteUrl} preload="auto" />}

      {/* Left Video Settings Sidebar */}
      <aside className="flex flex-col h-full bg-[#FAF9F6] border-r border-[#E4E0D8] lg:overflow-hidden">
        <div className="flex-1 overflow-y-auto studio-scroll px-5 py-5 space-y-6">
          <div className="space-y-1">
            <h1 className="font-serif text-xl font-semibold text-[#131924]">
              Vidéo de campagne
            </h1>
            <p className="text-xs text-[#6B665D] leading-relaxed">
              Une vidéo animée prête à partager sur WhatsApp, Instagram Reels ou TikTok, avec votre parcours en {journeySlidesToUse.length} photos, votre hommage à la 106, votre logo et votre note vocale.
            </p>
          </div>

          <hr className="border-[#E8E4DC]" />

          {/* Format selector */}
          <section className="space-y-2.5">
            <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-[#6B665D]">
              Format de la vidéo
            </h2>
            <div className="space-y-2">
              {(['story', 'square', 'landscape'] as VideoAspect[]).map((key) => {
                const active = aspect === key;
                const s = VIDEO_SPECS[key];
                return (
                  <button
                    key={key}
                    type="button"
                    disabled={isExporting}
                    onClick={() => {
                      stopPreviewPlayback();
                      setAspect(key);
                    }}
                    className={`w-full text-left px-3.5 py-2.5 rounded-lg border transition-colors cursor-pointer disabled:opacity-60 ${
                      active
                        ? 'bg-[#112545] text-white border-[#112545]'
                        : 'bg-white text-[#1C1A17] border-[#E4E0D8] hover:border-[#112545]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold">{s.label}</span>
                      <span
                        className={`text-[11px] tabular-nums ${
                          active ? 'text-white/75' : 'text-[#6B665D]'
                        }`}
                      >
                        {s.width}×{s.height}
                      </span>
                    </div>
                    <div className={`text-xs mt-0.5 ${active ? 'text-white/75' : 'text-[#6B665D]'}`}>
                      {s.hint}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          <hr className="border-[#E8E4DC]" />

          {/* Duration */}
          <section className="space-y-2.5">
            <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-[#6B665D]">
              Durée
            </h2>

            {(hasSceneVoices || (voiceNoteUrl && voiceDuration > 2)) && (
              <label className="flex items-center justify-between py-1 cursor-pointer">
                <span className="text-xs font-medium text-[#131924]">
                  {hasSceneVoices
                    ? `Adapter à vos voix (${formatSeconds(effectiveDuration)})`
                    : `Adapter à la note vocale (${formatSeconds(voiceDuration)})`}
                </span>
                <input
                  type="checkbox"
                  checked={syncToVoice}
                  disabled={isExporting}
                  onChange={(e) => setSyncToVoice(e.target.checked)}
                  className="w-4 h-4 accent-[#112545]"
                />
              </label>
            )}

            {!(syncToVoice && (hasSceneVoices || (voiceNoteUrl && voiceDuration > 2))) && (
              <div className="grid grid-cols-3 gap-1 p-1 bg-[#EFECE5] rounded-lg">
                {[30, 42, 56].map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    disabled={isExporting}
                    onClick={() => setManualDuration(sec)}
                    className={`py-2 px-2 text-xs font-semibold rounded-md transition-colors tabular-nums cursor-pointer ${
                      manualDuration === sec
                        ? 'bg-white text-[#131924] shadow-xs'
                        : 'text-[#5C5850] hover:text-[#131924]'
                    }`}
                  >
                    {sec} s
                  </button>
                ))}
              </div>
            )}
          </section>

          <hr className="border-[#E8E4DC]" />

          {/* Quick Journey Chapter Thumbnails */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-[#6B665D]">
                Parcours photo ({journeySlidesToUse.length})
              </h2>
              <span className="text-[11px] text-[#6B665D]">Cliquer pour voir</span>
            </div>
            <div className="grid grid-cols-6 gap-1.5">
              {journeySlidesToUse.map((slide, idx) => {
                const journeyScene = scenes.find((sc) => sc.id === 'journey');
                const sliceSpan = journeyScene
                  ? (journeyScene.end - journeyScene.start) / Math.max(1, journeySlidesToUse.length)
                  : 0;
                const jumpNorm = journeyScene
                  ? journeyScene.start + idx * sliceSpan + sliceSpan * 0.45
                  : 0.25;
                const isThisSlide =
                  journeyScene &&
                  progress >= journeyScene.start + idx * sliceSpan &&
                  progress < journeyScene.start + (idx + 1) * sliceSpan;

                return (
                  <button
                    key={slide.id}
                    type="button"
                    disabled={isExporting}
                    title={`${slide.chapter} : ${slide.title}`}
                    onClick={() => handleScrub(jumpNorm)}
                    className={`relative aspect-[3/4] overflow-hidden rounded border transition-all cursor-pointer ${
                      isThisSlide
                        ? 'border-[#112545] ring-2 ring-[#B58B3E]'
                        : 'border-[#DCD7CD] opacity-80 hover:opacity-100'
                    }`}
                  >
                    <img
                      src={slide.src}
                      alt={slide.title}
                      className="w-full h-full object-cover"
                      style={{ objectPosition: `${slide.offsetX}% ${slide.offsetY}%` }}
                    />
                    <span className="absolute bottom-0 inset-x-0 bg-[#0D1C34]/75 text-[9px] font-semibold text-white text-center leading-tight py-0.5 tabular-nums">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          <hr className="border-[#E8E4DC]" />

          {/* Lire chaque page avec ma voix */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-[#6B665D]">
                Lire chaque page
              </h2>
              <span className="text-[11px] font-semibold tabular-nums text-[#112545]">
                {recordedSceneCount} / {scenes.length} enregistrées
              </span>
            </div>

            <p className="text-[11px] text-[#6B665D] leading-relaxed">
              Ouvrez une page ci dessous, lisez le texte proposé avec votre propre voix et enregistrez. La vidéo attend automatiquement la fin de votre lecture avant de passer à la page suivante.
            </p>

            <input
              ref={sceneFileInputRef}
              type="file"
              accept="audio/*,.mp3,.m4a,.wav,.ogg,.opus,.webm,.aac"
              className="hidden"
              onChange={(e) => {
                handleSceneAudioFile(e.target.files?.[0]);
                e.target.value = '';
              }}
            />

            <div className="space-y-2">
              {scenes.map((sc) => {
                const scriptObj = sceneScripts.find((item) => item.id === sc.id);
                if (!scriptObj) return null;
                const clip = sceneVoices[sc.id];
                const isExpanded = expandedSceneId === sc.id;
                const isRec = recordingSceneId === sc.id;
                const isPreviewing = playingScenePreviewId === sc.id;

                return (
                  <div
                    key={sc.id}
                    className={`rounded-lg border transition-colors ${
                      clip
                        ? 'bg-white border-[#B58B3E]/70'
                        : 'bg-white border-[#E4E0D8]'
                    }`}
                  >
                    <button
                      type="button"
                      disabled={isExporting}
                      onClick={() => {
                        setExpandedSceneId(isExpanded ? null : sc.id);
                        handleScrub(sc.start + 0.03);
                      }}
                      className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[#112545] truncate">
                          {scriptObj.title}
                        </div>
                        <div className="text-[10.5px] text-[#6B665D] truncate">
                          {clip
                            ? `Voix prête · ${formatSeconds(clip.durationSec)}`
                            : scriptObj.hint}
                        </div>
                      </div>
                      {isExpanded ? (
                        <ChevronUp className="w-3.5 h-3.5 text-[#6B665D] shrink-0" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5 text-[#6B665D] shrink-0" />
                      )}
                    </button>

                    {isExpanded && (
                      <div className="px-3 pb-3 pt-1 border-t border-[#F0ECE4] space-y-2.5">
                        <p className="text-[11.5px] italic leading-relaxed text-[#2C2924] bg-[#FAF8F3] border border-[#EAE4D7] rounded-md px-2.5 py-2 font-serif">
                          « {scriptObj.script} »
                        </p>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isExporting || (recordingSceneId !== null && !isRec)}
                            onClick={() =>
                              isRec ? handleStopSceneMic() : handleStartSceneMic(sc.id)
                            }
                            className={`flex-1 min-w-[120px] py-1.5 px-2.5 inline-flex items-center justify-center gap-1.5 text-[11px] font-semibold rounded-md border transition-colors cursor-pointer disabled:opacity-50 ${
                              isRec
                                ? 'bg-[#7D2E2E] text-white border-[#7D2E2E]'
                                : 'bg-[#112545] text-white border-[#112545] hover:bg-[#1A3561]'
                            }`}
                          >
                            {isRec ? (
                              <>
                                <Square className="w-2.5 h-2.5 fill-current" />
                                <span className="tabular-nums">
                                  Arrêter ({formatSeconds(sceneMicSeconds)})
                                </span>
                              </>
                            ) : (
                              <>
                                <Mic className="w-3 h-3" />
                                <span>{clip ? 'Réenregistrer' : 'Enregistrer ma voix'}</span>
                              </>
                            )}
                          </button>

                          {clip && !isRec && (
                            <button
                              type="button"
                              disabled={isExporting}
                              onClick={() => handleToggleSingleSceneAudio(sc.id)}
                              className="py-1.5 px-2 inline-flex items-center gap-1 text-[11px] font-semibold rounded-md border border-[#DCD7CD] text-[#112545] hover:border-[#112545] cursor-pointer"
                            >
                              {isPreviewing ? (
                                <Square className="w-2.5 h-2.5 fill-current" />
                              ) : (
                                <Play className="w-2.5 h-2.5 fill-current" />
                              )}
                              <span>{isPreviewing ? 'Stop' : 'Écouter'}</span>
                            </button>
                          )}

                          {!isRec && (
                            <button
                              type="button"
                              disabled={isExporting}
                              onClick={() => {
                                sceneUploadTargetRef.current = sc.id;
                                sceneFileInputRef.current?.click();
                              }}
                              title="Importer un enregistrement pour cette page"
                              className="py-1.5 px-2 inline-flex items-center justify-center rounded-md border border-[#DCD7CD] text-[#112545] hover:border-[#112545] cursor-pointer"
                            >
                              <Upload className="w-3 h-3" />
                            </button>
                          )}

                          {clip && !isRec && (
                            <button
                              type="button"
                              disabled={isExporting}
                              onClick={() => onRemoveSceneVoice(sc.id)}
                              title="Supprimer cette lecture"
                              className="py-1.5 px-2 inline-flex items-center justify-center rounded-md border border-[#E6D4D4] text-[#7D2E2E] hover:bg-[#FAF3F3] cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Optional single continuous voice note toggle */}
            <div className="pt-1">
              <button
                type="button"
                onClick={() => setShowGlobalVoice((v) => !v)}
                className="text-[11px] font-medium text-[#6B665D] hover:text-[#112545] underline underline-offset-2 cursor-pointer"
              >
                {showGlobalVoice || voiceNoteUrl
                  ? 'Masquer la note vocale unique'
                  : 'Ou importer une seule note vocale continue'}
              </button>
            </div>

            <input
              ref={audioInputRef}
              type="file"
              accept="audio/*,.m4a,.mp3,.wav,.ogg,.opus,.webm"
              className="hidden"
              onChange={(e) => {
                handleAudioFile(e.target.files?.[0]);
                e.target.value = '';
              }}
            />

            {(showGlobalVoice || voiceNoteUrl) && (
              <div className="space-y-2 pt-1">
                {hasSceneVoices && voiceNoteUrl && (
                  <p className="text-[10.5px] text-[#8B6B28]">
                    Vos enregistrements par page sont prioritaires dans la vidéo.
                  </p>
                )}
                {voiceNoteUrl ? (
                  <div className="px-3 py-2.5 rounded-lg bg-white border border-[#DCD7CD] text-xs flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-[#112545] truncate">
                        {voiceNoteFileName || 'Note vocale prête'}
                      </div>
                      <div className="text-[11px] text-[#6B665D]">
                        {voiceDuration > 0 ? `${formatSeconds(voiceDuration)}` : 'Enregistrement prêt'}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={isExporting}
                      onClick={onRemoveVoiceNote}
                      className="inline-flex items-center gap-1 text-xs text-[#7D2E2E] hover:underline shrink-0 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ) : (
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDraggingAudio(true);
                    }}
                    onDragLeave={() => setIsDraggingAudio(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setIsDraggingAudio(false);
                      handleAudioFile(e.dataTransfer.files?.[0]);
                    }}
                    onClick={() => audioInputRef.current?.click()}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        audioInputRef.current?.click();
                      }
                    }}
                    className={`rounded-lg border border-dashed px-4 py-3 text-center transition-colors cursor-pointer ${
                      isDraggingAudio
                        ? 'border-[#112545] bg-[#112545]/5'
                        : 'border-[#CFC9BE] bg-white hover:border-[#112545]'
                    }`}
                  >
                    <Upload className="w-4 h-4 mx-auto mb-1 text-[#5C5850]" />
                    <div className="text-xs font-semibold text-[#131924]">
                      Glisser une note vocale unique
                    </div>
                    <div className="text-[11px] text-[#6B665D] mt-0.5">
                      MP3, M4A, WAV, OGG ou vocal WhatsApp
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  disabled={isExporting}
                  onClick={isRecordingMic ? handleStopMic : handleStartMic}
                  className={`w-full py-2 px-3 flex items-center justify-center gap-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                    isRecordingMic
                      ? 'bg-[#7D2E2E] text-white border-[#7D2E2E]'
                      : 'bg-white text-[#112545] border-[#DCD7CD] hover:border-[#112545]'
                  }`}
                >
                  {isRecordingMic ? (
                    <>
                      <Square className="w-3.5 h-3.5 fill-current" />
                      <span className="tabular-nums">
                        Arrêter ({formatSeconds(micSeconds)})
                      </span>
                    </>
                  ) : (
                    <>
                      <Mic className="w-3.5 h-3.5" />
                      <span>
                        {voiceNoteUrl ? 'Réenregistrer la note unique' : 'Enregistrer en une prise'}
                      </span>
                    </>
                  )}
                </button>
              </div>
            )}

            {/* Hidden file input for custom background music */}
            <input
              ref={musicInputRef}
              type="file"
              accept="audio/*,.mp3,.m4a,.wav,.ogg,.opus,.webm,.aac"
              className="hidden"
              onChange={(e) => {
                void handleCustomMusicFile(e.target.files?.[0]);
                e.target.value = '';
              }}
            />

            <div className="pt-2 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.12em] text-[#6B665D]">
                  <Music className="w-3.5 h-3.5 text-[#112545]" />
                  Son de fond
                </span>
                {musicTrack !== 'none' && (
                  <button
                    type="button"
                    disabled={isExporting}
                    onClick={() => {
                      stopAudition();
                      setMusicTrack('none');
                    }}
                    className="inline-flex items-center gap-1 text-[11px] text-[#6B665D] hover:text-[#112545] cursor-pointer"
                  >
                    <VolumeX className="w-3 h-3" />
                    Couper
                  </button>
                )}
              </div>

              <div className="space-y-1.5">
                {MUSIC_PRESETS.map((preset) => {
                  const selected = musicTrack === preset.id;
                  const testing = auditioningTrack === preset.id;
                  return (
                    <div
                      key={preset.id}
                      className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border transition-colors ${
                        selected
                          ? 'bg-[#112545] text-white border-[#112545]'
                          : 'bg-white text-[#1C1A17] border-[#E4E0D8] hover:border-[#112545]'
                      }`}
                    >
                      <button
                        type="button"
                        disabled={isExporting}
                        onClick={() => setMusicTrack(preset.id)}
                        className="flex-1 text-left cursor-pointer disabled:opacity-60"
                      >
                        <div className="text-xs font-semibold">{preset.label}</div>
                        <div
                          className={`text-[11px] leading-snug ${
                            selected ? 'text-white/75' : 'text-[#6B665D]'
                          }`}
                        >
                          {preset.description}
                        </div>
                      </button>
                      <button
                        type="button"
                        disabled={isExporting}
                        onClick={() => handleAuditionTrack(preset.id)}
                        aria-label={testing ? 'Arrêter l’extrait' : `Écouter ${preset.label}`}
                        className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                          selected
                            ? 'bg-white/15 text-white hover:bg-white/25'
                            : 'bg-[#F2EFE8] text-[#112545] hover:bg-[#E5E0D4]'
                        }`}
                      >
                        {testing ? (
                          <Square className="w-2.5 h-2.5 fill-current" />
                        ) : (
                          <Play className="w-3 h-3 ml-0.5 fill-current" />
                        )}
                      </button>
                    </div>
                  );
                })}

                {/* Custom music import option */}
                <div
                  className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border transition-colors ${
                    musicTrack === 'custom'
                      ? 'bg-[#112545] text-white border-[#112545]'
                      : 'bg-white text-[#1C1A17] border-[#E4E0D8] hover:border-[#112545]'
                  }`}
                >
                  <button
                    type="button"
                    disabled={isExporting}
                    onClick={() => {
                      if (customMusicBuffer) {
                        setMusicTrack('custom');
                      } else {
                        musicInputRef.current?.click();
                      }
                    }}
                    className="flex-1 text-left min-w-0 cursor-pointer disabled:opacity-60"
                  >
                    <div className="text-xs font-semibold truncate">
                      {customMusicName ? customMusicName : 'Importer ma musique'}
                    </div>
                    <div
                      className={`text-[11px] leading-snug ${
                        musicTrack === 'custom' ? 'text-white/75' : 'text-[#6B665D]'
                      }`}
                    >
                      {customMusicName
                        ? 'Piste importée, bouclée sur toute la vidéo'
                        : 'MP3, M4A, WAV depuis votre téléphone'}
                    </div>
                  </button>
                  <div className="flex items-center gap-1 shrink-0">
                    {customMusicBuffer && (
                      <button
                        type="button"
                        disabled={isExporting}
                        onClick={() => handleAuditionTrack('custom')}
                        aria-label="Écouter ma musique"
                        className={`w-7 h-7 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                          musicTrack === 'custom'
                            ? 'bg-white/15 text-white hover:bg-white/25'
                            : 'bg-[#F2EFE8] text-[#112545] hover:bg-[#E5E0D4]'
                        }`}
                      >
                        {auditioningTrack === 'custom' ? (
                          <Square className="w-2.5 h-2.5 fill-current" />
                        ) : (
                          <Play className="w-3 h-3 ml-0.5 fill-current" />
                        )}
                      </button>
                    )}
                    {customMusicBuffer ? (
                      <button
                        type="button"
                        disabled={isExporting}
                        onClick={handleRemoveCustomMusic}
                        aria-label="Retirer ma musique"
                        className={`w-7 h-7 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                          musicTrack === 'custom'
                            ? 'bg-white/15 text-white hover:bg-white/25'
                            : 'bg-[#F7ECEC] text-[#7D2E2E] hover:bg-[#EEDADA]'
                        }`}
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={isExporting}
                        onClick={() => musicInputRef.current?.click()}
                        aria-label="Choisir un fichier musical"
                        className="w-7 h-7 rounded-full flex items-center justify-center bg-[#F2EFE8] text-[#112545] hover:bg-[#E5E0D4] cursor-pointer"
                      >
                        <Upload className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {musicTrack !== 'none' && (
                <div className="pt-1 space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="inline-flex items-center gap-1.5 font-medium text-[#3D3A34]">
                      <Volume2 className="w-3.5 h-3.5 text-[#112545]" />
                      Volume du son de fond
                    </span>
                    <span className="font-semibold tabular-nums text-[#112545]">
                      {musicVolume}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={musicVolume}
                    disabled={isExporting}
                    onChange={(e) => setMusicVolume(Number(e.target.value))}
                    aria-label="Volume du son de fond"
                    className="w-full accent-[#112545] cursor-pointer"
                  />
                  {voiceNoteUrl && (
                    <p className="text-[10.5px] text-[#6B665D]">
                      Le son baisse automatiquement quand votre voix est entendue.
                    </p>
                  )}
                </div>
              )}
            </div>
          </section>

          <hr className="border-[#E8E4DC]" />

          {/* Export CTA */}
          <section className="space-y-3">
            {isExporting ? (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs font-semibold text-[#112545]">
                  <span>Création de la vidéo…</span>
                  <span className="tabular-nums">{exportProgress}%</span>
                </div>
                <div className="w-full h-2 rounded-full bg-[#E6E2D9] overflow-hidden">
                  <div
                    className="h-full bg-[#112545] transition-[width] duration-100"
                    style={{ width: `${exportProgress}%` }}
                  />
                </div>
                <div className="text-[11px] text-[#6B665D]">
                  Scène en cours : {currentScene.label} · Veuillez garder cet onglet ouvert ({effectiveDuration} s).
                </div>
                <button
                  type="button"
                  onClick={handleCancelExport}
                  className="w-full py-2 text-xs font-medium text-[#7D2E2E] bg-white border border-[#DCD7CD] rounded-lg hover:bg-[#FAF5F5] cursor-pointer"
                >
                  Annuler l’export
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleExportVideo}
                className="w-full py-3 px-4 flex items-center justify-center gap-2 text-sm font-semibold text-white bg-[#112545] hover:bg-[#1A3561] rounded-lg transition-colors cursor-pointer"
              >
                <Film className="w-4 h-4 shrink-0" />
                <span>Générer & Télécharger la vidéo</span>
              </button>
            )}

            {exportResult && !isExporting && (
              <div className="space-y-2 pt-2">
                <video
                  src={exportResult.url}
                  controls
                  playsInline
                  className="w-full rounded-lg border border-[#DCD7CD] bg-black max-h-56"
                />
                <div className="grid grid-cols-2 gap-2">
                  <a
                    href={exportResult.url}
                    download={exportResult.fileName}
                    className="py-2 px-3 inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-[#112545] bg-white border border-[#112545] rounded-lg hover:bg-[#F3F5F8]"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Enregistrer</span>
                  </a>
                  <button
                    type="button"
                    onClick={handleShareExport}
                    className="py-2 px-3 inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-white bg-[#1B6B4F] hover:bg-[#165840] rounded-lg cursor-pointer"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    <span>Partager</span>
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      </aside>

      {/* Right Live Cinematic Video Stage */}
      <section className="flex flex-col items-center justify-between bg-[#ECE8E0] min-h-[540px] lg:min-h-0 lg:h-full px-4 py-5 lg:px-8 lg:py-6 overflow-hidden">
        {/* Top scene jump tabs */}
        <div className="w-full max-w-4xl flex flex-wrap items-center justify-center gap-1.5">
          {scenes.map((sc) => {
            const isActive = currentScene.id === sc.id;
            return (
              <button
                key={sc.id}
                type="button"
                disabled={isExporting}
                onClick={() => handleScrub(sc.start + 0.04)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  isActive
                    ? 'bg-[#112545] text-white'
                    : 'bg-white/85 text-[#4A4640] hover:bg-white'
                }`}
              >
                {sc.label}
              </button>
            );
          })}
        </div>

        {/* Centered Live HD Canvas */}
        <div className="flex-1 w-full flex items-center justify-center py-4 min-h-0">
          <canvas
            ref={canvasRef}
            width={spec.width}
            height={spec.height}
            onClick={handleTogglePlay}
            className="rounded-sm shadow-2xl cursor-pointer bg-[#0D1C34]"
            style={{
              maxHeight: aspect === 'story' ? 'calc(100vh - 235px)' : 'calc(100vh - 250px)',
              maxWidth: '100%',
              width: 'auto',
              height: 'auto',
              aspectRatio: `${spec.width} / ${spec.height}`,
            }}
          />
        </div>

        {/* Clean Playback Transport & Scrubber */}
        <div className="w-full max-w-xl space-y-2">
          <div className="flex items-center gap-3">
            <button
              type="button"
              disabled={isExporting}
              onClick={handleTogglePlay}
              aria-label={isPlaying ? 'Pause' : 'Lecture'}
              className="w-9 h-9 rounded-full flex items-center justify-center text-white bg-[#112545] hover:bg-[#1A3561] disabled:opacity-50 shrink-0 cursor-pointer"
            >
              {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
            </button>

            <button
              type="button"
              disabled={isExporting}
              onClick={handleRestart}
              aria-label="Recommencer"
              className="w-8 h-8 rounded-full flex items-center justify-center text-[#3D3A34] bg-white border border-[#D8D3C9] hover:bg-[#FAF9F6] disabled:opacity-50 shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>

            <input
              type="range"
              min={0}
              max={1}
              step={0.002}
              value={progress}
              disabled={isExporting}
              onChange={(e) => handleScrub(parseFloat(e.target.value))}
              aria-label="Progression de la vidéo"
              className="flex-1 accent-[#112545] cursor-pointer"
            />

            <span className="text-xs font-semibold tabular-nums text-[#3D3A34] min-w-[74px] text-right">
              {formatSeconds(progress * effectiveDuration)} / {formatSeconds(effectiveDuration)}
            </span>
          </div>
        </div>
      </section>
    </div>
  );
};
