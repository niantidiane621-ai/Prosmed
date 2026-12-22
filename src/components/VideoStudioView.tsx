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
  Sparkles,
  Loader2,
  Video,
} from 'lucide-react';
import type { CampaignState } from '../types/campaign';
import {
  JOURNEY_SLIDES,
  OPENING_106_AUDIO_URL,
  OPENING_106_POSTER_URL,
  OPENING_106_SLIDES,
  OPENING_106_VIDEO_CLIP_SEC,
  OPENING_106_VIDEO_URL,
  resolveActiveFont,
  resolveActivePalette,
  resolveEffectiveQrUrl,
} from '../data/presets';
import {
  OPENING_PHOTO_SPLIT,
  VIDEO_SPECS,
  VIDEO_WEIGHT_PRESETS,
  estimateVideoSizeMb,
  getExportDimensions,
  getVideoScenes,
  renderCampaignFrame,
  type DrawableMedia,
  type JourneyAssetItem,
  type OpeningAssetItem,
  type VideoAspect,
  type VideoAssets,
  type VideoSceneInfo,
  type VideoSegmentMode,
  type VideoWeightPreset,
} from '../utils/videoRenderer';
import {
  MUSIC_PRESETS,
  startBackgroundMusic,
  type MusicTrackId,
  type VoiceDuckWindow,
} from '../utils/backgroundMusic';
import {
  VOICEOVER_PROFILES,
  buildSceneScripts,
  probeAudioDuration,
  synthesizeVoiceOverClip,
  type SceneVoiceMap,
  type VoiceOverPersonaId,
} from '../utils/sceneScripts';
import { startMicRecording, type ActiveMicSession } from '../utils/micRecorder';

interface VideoStudioViewProps {
  state: CampaignState;
  voiceNoteUrl: string | null;
  voiceNoteFileName: string | null;
  sceneVoices: SceneVoiceMap;
  sceneVoicesLoaded: boolean;
  onSaveVoiceNote: (blob: Blob, fileName: string) => void;
  onRemoveVoiceNote: () => void;
  onSaveSceneVoice: (
    sceneId: string,
    blob: Blob,
    fileName: string,
    fallbackDurationSec?: number,
    silent?: boolean
  ) => void;
  onRemoveSceneVoice: (sceneId: string) => void;
  onNotify: (msg: string) => void;
}

const AUTO_FENRIR_VOICE_KEY = 'prosmed_auto_fenrir_voice_v1';
const VOICE_LEAD_IN_SEC = 0.35;
const VOICE_TRAIL_OUT_SEC = 0.95;
// Minimum duration for Section d'ouverture · La 106 so Phase B plays the 10.8s "106!" video at natural 1x speed
const OPENING_MIN_DURATION_SEC = Math.ceil((OPENING_106_VIDEO_CLIP_SEC / (1 - OPENING_PHOTO_SPLIT)) * 2) / 2;

/**
 * Shared broadcast voice mastering chain (rumble high-pass + gentle vocal presence +
 * smooth leveling compressor) used identically in preview and HD export so the candidate's
 * natural voice stays crisp, warm, and intelligible above the soundtrack.
 */
function createVoiceMasteringBus(ctx: AudioContext, destination: AudioNode): GainNode {
  const input = ctx.createGain();
  input.gain.value = 1.18;

  const highPass = ctx.createBiquadFilter();
  highPass.type = 'highpass';
  highPass.frequency.value = 85;
  highPass.Q.value = 0.7;

  const presence = ctx.createBiquadFilter();
  presence.type = 'peaking';
  presence.frequency.value = 3100;
  presence.Q.value = 0.9;
  presence.gain.value = 2.2;

  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.value = -18;
  compressor.knee.value = 14;
  compressor.ratio.value = 2.8;
  compressor.attack.value = 0.008;
  compressor.release.value = 0.16;

  input.connect(highPass);
  highPass.connect(presence);
  presence.connect(compressor);
  compressor.connect(destination);
  return input;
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
  sceneVoicesLoaded,
  onSaveVoiceNote,
  onRemoveVoiceNote,
  onSaveSceneVoice,
  onRemoveSceneVoice,
  onNotify,
}) => {
  const palette = resolveActivePalette(state);
  const font = resolveActiveFont(state);

  const [aspect, setAspect] = useState<VideoAspect>('story');
  const [segmentMode, setSegmentMode] = useState<VideoSegmentMode>('opening');
  const [weightPreset, setWeightPreset] = useState<VideoWeightPreset>('balanced');
  const [manualDuration, setManualDuration] = useState<number>(104);
  const [syncToVoice, setSyncToVoice] = useState<boolean>(true);
  const [voiceDuration, setVoiceDuration] = useState<number>(0);
  const [musicTrack, setMusicTrack] = useState<MusicTrackId>('signature');
  const [musicVolume, setMusicVolume] = useState<number>(70);
  const [customMusicName, setCustomMusicName] = useState<string | null>(null);
  const [customMusicBuffer, setCustomMusicBuffer] = useState<AudioBuffer | null>(null);
  const [auditioningTrack, setAuditioningTrack] = useState<MusicTrackId | null>(null);
  const [voicePersona, setVoicePersona] = useState<VoiceOverPersonaId>('Fenrir');
  const [isSynthesizingAll, setIsSynthesizingAll] = useState<boolean>(false);
  const [synthProgress, setSynthProgress] = useState<{ done: number; total: number } | null>(null);
  const [synthesizingSceneId, setSynthesizingSceneId] = useState<string | null>(null);
  const [synthError, setSynthError] = useState<string | null>(null);

  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [progress, setProgress] = useState<number>(0.02); // Start on the golden "106" opening hero frame
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [exportingSegment, setExportingSegment] = useState<VideoSegmentMode | null>(null);
  const [exportProgress, setExportProgress] = useState<number>(0);
  const [exportResult, setExportResult] = useState<{
    url: string;
    blob: Blob;
    ext: 'mp4' | 'webm';
    fileName: string;
    sizeMb: number;
    segmentLabel: string;
  } | null>(null);

  const [isDraggingAudio, setIsDraggingAudio] = useState(false);
  const [isRecordingMic, setIsRecordingMic] = useState(false);
  const [micSeconds, setMicSeconds] = useState(0);
  const [micLevel, setMicLevel] = useState(0);
  const [recordingSceneId, setRecordingSceneId] = useState<string | null>(null);
  const [sceneMicSeconds, setSceneMicSeconds] = useState(0);
  const [expandedSceneId, setExpandedSceneId] = useState<string | null>('opening_106');
  const [playingScenePreviewId, setPlayingScenePreviewId] = useState<string | null>(null);
  const [showGlobalVoice, setShowGlobalVoice] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const qrWrapRef = useRef<HTMLDivElement>(null);
  const previewAudioRef = useRef<HTMLAudioElement>(null);
  const openingVideoRef = useRef<HTMLVideoElement>(null);
  const assetsRef = useRef<VideoAssets>({
    primaryImg: null,
    secondaryImg: null,
    logoImg: null,
    qrCanvas: null,
    journeyItems: [],
    openingItems: [],
    openingVideoEl: null,
    openingVideoPoster: null,
  });
  const [assetsVersion, setAssetsVersion] = useState(0);

  const rafRef = useRef<number | null>(null);
  const playStartTimeRef = useRef<number>(0);
  const exportAbortRef = useRef<boolean>(false);
  const audioInputRef = useRef<HTMLInputElement>(null);
  const musicInputRef = useRef<HTMLInputElement>(null);
  const micSessionRef = useRef<ActiveMicSession | null>(null);
  const ambientStopRef = useRef<(() => void) | null>(null);
  const sceneFileInputRef = useRef<HTMLInputElement>(null);
  const sceneUploadTargetRef = useRef<string | null>(null);
  const sceneMicSessionRef = useRef<ActiveMicSession | null>(null);
  const activeSceneAudioRef = useRef<HTMLAudioElement | null>(null);
  const activeSceneIdPlayingRef = useRef<string | null>(null);
  const singleScenePreviewRef = useRef<HTMLAudioElement | null>(null);
  const auditionStopRef = useRef<(() => void) | null>(null);
  const auditionTimerRef = useRef<number | null>(null);
  const previewAudioCtxRef = useRef<AudioContext | null>(null);
  const previewVoiceBusRef = useRef<GainNode | null>(null);
  const customMusicArrayBufRef = useRef<ArrayBuffer | null>(null);
  const openingLiveAudioArrayBufRef = useRef<ArrayBuffer | null>(null);
  const openingLiveAudioBufferRef = useRef<AudioBuffer | null>(null);
  const openingLiveSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const synthAbortRef = useRef<AbortController | null>(null);
  const autoFenrirTriggeredRef = useRef<boolean>(false);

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
    () => getVideoScenes(journeyCount || journeySlidesToUse.length, true),
    [journeyCount, journeySlidesToUse.length]
  );
  const hasAnySceneVoices = useMemo(
    () => baseScenes.some((sc) => Boolean(sceneVoices[sc.id])),
    [baseScenes, sceneVoices]
  );

  // Dynamically compute exact timelines for:
  // 1) Vidéo 1 ('opening'): ONLY Section d'ouverture · La 106 (7 animated photos + live "106!" video)
  // 2) Vidéo 2 ('main'): ALL remaining scenes (Programme & engagements)
  // 3) Vidéo complète ('full'): All scenes combined
  const timelines = useMemo(() => {
    const targetTotalBase =
      !hasAnySceneVoices && voiceNoteUrl && syncToVoice && voiceDuration > 2
        ? Math.max(36, Math.min(200, Math.ceil(voiceDuration + 2)))
        : manualDuration;

    const openingClip = sceneVoices['opening_106'];
    let computedPhotoSplit = OPENING_PHOTO_SPLIT;

    const sceneDurations = baseScenes.map((sc) => {
      const baseDur = (sc.end - sc.start) * targetTotalBase;

      if (sc.id === 'opening_106') {
        const liveDur = OPENING_106_VIDEO_CLIP_SEC;
        const defaultPhotoDur = Math.max(
          OPENING_MIN_DURATION_SEC - liveDur,
          baseDur - liveDur
        );
        const photoPhaseDur =
          hasAnySceneVoices && syncToVoice && openingClip && openingClip.durationSec > 0.4
            ? Math.max(15.5, openingClip.durationSec + VOICE_LEAD_IN_SEC - 0.6)
            : defaultPhotoDur;
        const totalOpeningDur = photoPhaseDur + liveDur + 0.15;
        computedPhotoSplit = Math.max(0.45, Math.min(0.84, photoPhaseDur / totalOpeningDur));
        return totalOpeningDur;
      }

      let dur = Math.max(5.5, baseDur);
      if (hasAnySceneVoices && syncToVoice) {
        const clip = sceneVoices[sc.id];
        if (clip && clip.durationSec > 0.4) {
          dur = Math.max(dur, clip.durationSec + VOICE_LEAD_IN_SEC + VOICE_TRAIL_OUT_SEC);
        }
      }
      return dur;
    });

    interface SegmentTimeline {
      mode: VideoSegmentMode;
      scenes: VideoSceneInfo[];
      effectiveDuration: number;
      voiceDuckWindows: VoiceDuckWindow[];
      openingLiveWindow: { startSec: number; endSec: number; clipDurSec: number } | null;
      openingVoiceEndSec: number;
      openingPhotoSplit: number;
    }

    const buildForMode = (mode: VideoSegmentMode): SegmentTimeline => {
      const pickedIndices: number[] = [];
      baseScenes.forEach((sc, idx) => {
        if (mode === 'opening' && sc.id === 'opening_106') pickedIndices.push(idx);
        else if (mode === 'main' && sc.id !== 'opening_106') pickedIndices.push(idx);
        else if (mode === 'full') pickedIndices.push(idx);
      });

      const pickedDurs = pickedIndices.map((idx) => sceneDurations[idx]);
      const total = Math.max(8, pickedDurs.reduce((a, b) => a + b, 0));

      let acc = 0;
      const windows: VoiceDuckWindow[] = [];
      const mapped: VideoSceneInfo[] = pickedIndices.map((origIdx, localIdx) => {
        const sc = baseScenes[origIdx];
        const dur = pickedDurs[localIdx];
        const sceneStartSec = acc;
        const start = sceneStartSec / total;
        acc += dur;
        const end = localIdx === pickedIndices.length - 1 ? 1 : acc / total;
        const clip = sceneVoices[sc.id];
        if (clip && clip.durationSec > 0.3) {
          const clipStart = sceneStartSec + VOICE_LEAD_IN_SEC;
          const clipEnd = Math.min(acc - 0.1, clipStart + clip.durationSec);
          if (clipEnd > clipStart + 0.15) {
            windows.push({ startSec: clipStart, endSec: clipEnd });
          }
        }
        return { ...sc, start, end };
      });

      if (!hasAnySceneVoices && voiceNoteUrl && voiceDuration > 2 && mode !== 'opening') {
        windows.push({ startSec: 0, endSec: Math.min(total, voiceDuration) });
      }

      const openingSc = mapped.find((sc) => sc.id === 'opening_106');
      let liveWin: { startSec: number; endSec: number; clipDurSec: number } | null = null;
      let openVoiceEnd = 0;

      if (openingSc) {
        const startSec = openingSc.start * total;
        const endSec = openingSc.end * total;
        const durSec = endSec - startSec;
        const liveStart = startSec + durSec * computedPhotoSplit;
        const liveDur = Math.min(OPENING_106_VIDEO_CLIP_SEC, Math.max(2, endSec - liveStart - 0.08));
        liveWin = { startSec: liveStart, endSec: liveStart + liveDur, clipDurSec: liveDur };
        windows.push({ startSec: liveWin.startSec, endSec: liveWin.endSec });

        if (openingClip && openingClip.durationSec > 0.3) {
          openVoiceEnd = Math.min(endSec - 0.08, startSec + VOICE_LEAD_IN_SEC + openingClip.durationSec);
        }
      }

      return {
        mode,
        scenes: mapped,
        effectiveDuration: total,
        voiceDuckWindows: windows,
        openingLiveWindow: liveWin,
        openingVoiceEndSec: openVoiceEnd,
        openingPhotoSplit: computedPhotoSplit,
      };
    };

    return {
      opening: buildForMode('opening'),
      main: buildForMode('main'),
      full: buildForMode('full'),
    };
  }, [baseScenes, hasAnySceneVoices, manualDuration, sceneVoices, syncToVoice, voiceDuration, voiceNoteUrl]);

  const activeTimeline = timelines[segmentMode];
  const {
    scenes,
    effectiveDuration,
    voiceDuckWindows,
    openingLiveWindow,
    openingVoiceEndSec,
    openingPhotoSplit,
  } = activeTimeline;

  const recordedSceneCount = useMemo(
    () => scenes.filter((sc) => Boolean(sceneVoices[sc.id])).length,
    [scenes, sceneVoices]
  );
  const hasSceneVoices = recordedSceneCount > 0;

  const safeQrValue = resolveEffectiveQrUrl(state.qrUrl);

  // Probe voice note duration reliably (including Chrome MediaRecorder WebM blobs)
  useEffect(() => {
    if (!voiceNoteUrl) {
      setVoiceDuration(0);
      return;
    }
    let cancelled = false;
    void probeAudioDuration(voiceNoteUrl).then((dur) => {
      if (!cancelled && dur > 0) {
        setVoiceDuration(dur);
      }
    });
    return () => {
      cancelled = true;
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
    const vidEl = openingVideoRef.current;
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      synthAbortRef.current?.abort();
      micSessionRef.current?.abort();
      sceneMicSessionRef.current?.abort();
      if (auditionTimerRef.current) window.clearTimeout(auditionTimerRef.current);
      if (ambientStopRef.current) ambientStopRef.current();
      if (auditionStopRef.current) auditionStopRef.current();
      if (openingLiveSourceRef.current) {
        try {
          openingLiveSourceRef.current.stop();
        } catch {
          // ignore
        }
        openingLiveSourceRef.current = null;
      }
      if (vidEl) {
        vidEl.pause();
      }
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

  // Preload Opening 106 live audio track + photos + video poster once on mount
  useEffect(() => {
    let cancelled = false;
    void fetch(OPENING_106_AUDIO_URL)
      .then((res) => (res.ok ? res.arrayBuffer() : null))
      .then((buf) => {
        if (!cancelled && buf) {
          openingLiveAudioArrayBufRef.current = buf;
          openingLiveAudioBufferRef.current = null;
        }
      })
      .catch(() => {});

    Promise.all([
      Promise.all(
        OPENING_106_SLIDES.map(async (slide): Promise<OpeningAssetItem | null> => {
          const media = await loadDrawableMedia(slide.src, 1360);
          return media ? { slide, media } : null;
        })
      ),
      loadDrawableMedia(OPENING_106_POSTER_URL, 1360),
    ]).then(([loadedOpening, poster]) => {
      if (cancelled) return;
      assetsRef.current = {
        ...assetsRef.current,
        openingItems: loadedOpening.filter((item): item is OpeningAssetItem => item !== null),
        openingVideoPoster: poster,
        openingVideoEl: openingVideoRef.current,
      };
      setAssetsVersion((v) => v + 1);
    });

    return () => {
      cancelled = true;
    };
  }, []);

  // Load & cache campaign images + QR canvas into VideoAssets
  useEffect(() => {
    let cancelled = false;
    Promise.all([
      loadDrawableMedia(state.showSecondaryPhoto ? state.secondaryPhotoUrl : null, 1280),
      loadImageElement(state.logoUrl || '/assets/prosmed_106_emblem.jpg'),
      Promise.all(
        journeySlidesToUse.map(async (slide): Promise<JourneyAssetItem | null> => {
          const media = await loadDrawableMedia(slide.src, 1360);
          return media ? { slide, media } : null;
        })
      ),
    ]).then(([secondaryImg, logoImg, loadedJourney]) => {
      if (cancelled) return;
      const qrCanvas = qrWrapRef.current?.querySelector('canvas') ?? null;
      assetsRef.current = {
        ...assetsRef.current,
        primaryImg: null,
        secondaryImg,
        logoImg,
        qrCanvas,
        journeyItems: loadedJourney.filter((item): item is JourneyAssetItem => item !== null),
        openingVideoEl: openingVideoRef.current,
      };
      setAssetsVersion((v) => v + 1);
    });
    return () => {
      cancelled = true;
    };
  }, [
    state.secondaryPhotoUrl,
    state.showSecondaryPhoto,
    state.logoUrl,
    safeQrValue,
    journeySlidesToUse,
  ]);

  const drawFrame = useCallback(
    (normT: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const qrCanvas = qrWrapRef.current?.querySelector('canvas') ?? assetsRef.current.qrCanvas;
      assetsRef.current.qrCanvas = qrCanvas;
      assetsRef.current.openingVideoEl = openingVideoRef.current;
      assetsRef.current.openingPhotoSplit = openingPhotoSplit;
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
    [spec.width, spec.height, state, palette, font, scenes, openingPhotoSplit]
  );

  // Keep the muted Opening 106 <video> frame synced with playback, scrubbing, and HD export
  const syncOpeningVideoToProgress = useCallback(
    (normT: number, isActivelyPlaying: boolean) => {
      const vid = openingVideoRef.current;
      if (!vid || !openingLiveWindow) return;
      const elapsedSec = normT * effectiveDuration;
      const inLiveRange =
        elapsedSec >= openingLiveWindow.startSec - 0.04 &&
        elapsedSec <= openingLiveWindow.endSec + 0.08;

      if (inLiveRange) {
        const targetSec = Math.max(
          0,
          Math.min(OPENING_106_VIDEO_CLIP_SEC - 0.05, elapsedSec - openingLiveWindow.startSec)
        );
        if (isActivelyPlaying) {
          if (vid.paused) {
            if (Math.abs(vid.currentTime - targetSec) > 0.16) {
              try {
                vid.currentTime = targetSec;
              } catch {
                // ignore seek before metadata
              }
            }
            vid.play().catch(() => {});
          } else if (Math.abs(vid.currentTime - targetSec) > 0.45) {
            try {
              vid.currentTime = targetSec;
            } catch {
              // ignore
            }
          }
        } else {
          if (!vid.paused) vid.pause();
          if (Math.abs(vid.currentTime - targetSec) > 0.08) {
            try {
              vid.currentTime = targetSec;
            } catch {
              // ignore
            }
          }
        }
      } else {
        if (!vid.paused) vid.pause();
        // Pre-park at 0 shortly before Phase B starts so video entry has zero decode stall
        if (
          elapsedSec >= openingLiveWindow.startSec - 3.5 &&
          elapsedSec < openingLiveWindow.startSec - 0.04 &&
          vid.currentTime > 0.05
        ) {
          try {
            vid.currentTime = 0;
          } catch {
            // ignore
          }
        }
      }
    },
    [effectiveDuration, openingLiveWindow]
  );

  // Schedule the broadcast-mastered live "106! 106!" video chant audio in preview or export,
  // blending smoothly with background music (ducked) and any overlapping opening voiceover
  const scheduleOpeningLiveAudio = useCallback(
    async (
      ctx: AudioContext,
      destination: AudioNode,
      startOffsetSec: number,
      audioBaseTime: number,
      reusePreviewCache: boolean,
      liveWinOverride?: { startSec: number; endSec: number; clipDurSec: number } | null,
      openVoiceEndOverride?: number
    ): Promise<AudioBufferSourceNode | null> => {
      const activeLiveWin = liveWinOverride !== undefined ? liveWinOverride : openingLiveWindow;
      const activeVoiceEnd =
        openVoiceEndOverride !== undefined ? openVoiceEndOverride : openingVoiceEndSec;
      if (!activeLiveWin) return null;
      const rawBuf = openingLiveAudioArrayBufRef.current;
      if (!rawBuf) return null;

      const relStart = activeLiveWin.startSec - startOffsetSec;
      const relEnd = activeLiveWin.endSec - startOffsetSec;
      if (relEnd <= 0.05) return null;

      let decoded: AudioBuffer | null = reusePreviewCache ? openingLiveAudioBufferRef.current : null;
      if (!decoded) {
        try {
          decoded = await ctx.decodeAudioData(rawBuf.slice(0));
          if (reusePreviewCache) {
            openingLiveAudioBufferRef.current = decoded;
          }
        } catch {
          return null;
        }
      }

      const whenDelay = Math.max(0, relStart);
      const offsetInAudio = Math.max(0, -relStart);
      const maxPlayDur = Math.min(
        activeLiveWin.clipDurSec - offsetInAudio,
        decoded.duration - offsetInAudio
      );
      if (maxPlayDur <= 0.08) return null;

      const src = ctx.createBufferSource();
      src.buffer = decoded;

      const gain = ctx.createGain();
      const t0 = audioBaseTime + whenDelay;
      const tEnd = t0 + maxPlayDur;
      const fullLevel = 0.98;
      const blendWithVoiceLevel = 0.48;

      const voiceOverlapEndAbs =
        activeVoiceEnd > activeLiveWin.startSec + 0.15 ? activeVoiceEnd : 0;
      const voiceOverlapRemaining =
        voiceOverlapEndAbs > 0 ? voiceOverlapEndAbs - (startOffsetSec + whenDelay) : 0;

      const entryLevel = voiceOverlapRemaining > 0.1 ? blendWithVoiceLevel : fullLevel;

      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(entryLevel, t0 + Math.min(0.32, maxPlayDur * 0.25));

      // If the candidate's voice overlaps the start of the live "106!" video, keep the crowd chant
      // present underneath (48%) and swell it smoothly to full electric presence (98%) once his voice finishes
      if (voiceOverlapRemaining > 0.1 && voiceOverlapRemaining < maxPlayDur - 0.35) {
        const swellStart = t0 + voiceOverlapRemaining;
        gain.gain.setValueAtTime(blendWithVoiceLevel, swellStart);
        gain.gain.linearRampToValueAtTime(
          fullLevel,
          Math.min(tEnd - 0.25, swellStart + 0.45)
        );
      }

      const fadeOutStart = Math.max(t0 + 0.2, tEnd - 0.55);
      gain.gain.setValueAtTime(
        voiceOverlapRemaining >= maxPlayDur - 0.35 ? blendWithVoiceLevel : fullLevel,
        fadeOutStart
      );
      gain.gain.linearRampToValueAtTime(0.0001, tEnd);

      src.connect(gain);
      gain.connect(destination);
      try {
        src.start(t0, offsetInAudio, maxPlayDur);
        return src;
      } catch {
        return null;
      }
    },
    [openingLiveWindow, openingVoiceEndSec]
  );

  // Redraw immediately when static inputs or assets change
  useEffect(() => {
    if (!isPlaying && !isExporting) {
      syncOpeningVideoToProgress(progress, false);
      drawFrame(progress);
    }
  }, [drawFrame, progress, isPlaying, isExporting, assetsVersion, syncOpeningVideoToProgress]);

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
    if (openingVideoRef.current && !openingVideoRef.current.paused) {
      openingVideoRef.current.pause();
    }
    if (openingLiveSourceRef.current) {
      try {
        openingLiveSourceRef.current.stop();
      } catch {
        // ignore
      }
      openingLiveSourceRef.current = null;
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
    setMusicTrack('signature');
    onNotify('Musique personnalisée retirée.');
  }, [onNotify, stopAudition]);

  const handleCancelSynthesis = useCallback(() => {
    synthAbortRef.current?.abort();
  }, []);

  const handleSynthesizeScene = useCallback(
    async (sceneId: string) => {
      if (isExporting || isSynthesizingAll || synthesizingSceneId) return;
      const scriptObj = sceneScripts.find((item) => item.id === sceneId);
      if (!scriptObj) return;

      stopPreviewPlayback();
      const sc = scenes.find((s) => s.id === sceneId);
      if (sc) {
        const p = sc.start + 0.03;
        setProgress(p);
        drawFrame(p);
      }

      const controller = new AbortController();
      synthAbortRef.current = controller;
      setSynthesizingSceneId(sceneId);
      setSynthError(null);

      try {
        const blob = await synthesizeVoiceOverClip({
          text: scriptObj.script,
          voice: voicePersona,
          style: scriptObj.voiceStyle,
          signal: controller.signal,
        });
        onSaveSceneVoice(
          sceneId,
          blob,
          `voix-off-${voicePersona.toLowerCase()}-${sceneId}.wav`,
          undefined,
          true
        );
        setSyncToVoice(true);
        onNotify(`Voix off pro prête pour « ${scriptObj.title} ».`);
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') {
          onNotify('Synthèse de la voix off annulée.');
        } else {
          const msg =
            err instanceof Error
              ? err.message
              : 'Impossible de générer la voix off pour cette page.';
          setSynthError(msg);
          onNotify(msg);
        }
      } finally {
        synthAbortRef.current = null;
        setSynthesizingSceneId(null);
      }
    },
    [
      drawFrame,
      isExporting,
      isSynthesizingAll,
      onNotify,
      onSaveSceneVoice,
      sceneScripts,
      scenes,
      stopPreviewPlayback,
      synthesizingSceneId,
      voicePersona,
    ]
  );

  const handleSynthesizeAllScenes = useCallback(
    async (overrideVoice?: VoiceOverPersonaId) => {
      if (isExporting || isSynthesizingAll || synthesizingSceneId) return;
      stopPreviewPlayback();

      const activeVoice = overrideVoice ?? voicePersona;
      const controller = new AbortController();
      synthAbortRef.current = controller;
      setIsSynthesizingAll(true);
      setSynthError(null);
      setSynthProgress({ done: 0, total: scenes.length });

      let completed = 0;
      try {
        for (const sc of scenes) {
          if (controller.signal.aborted) break;
          const scriptObj = sceneScripts.find((item) => item.id === sc.id);
          if (!scriptObj) {
            completed += 1;
            setSynthProgress({ done: completed, total: scenes.length });
            continue;
          }
          setSynthesizingSceneId(sc.id);
          const blob = await synthesizeVoiceOverClip({
            text: scriptObj.script,
            voice: activeVoice,
            style: scriptObj.voiceStyle,
            signal: controller.signal,
          });
          onSaveSceneVoice(
            sc.id,
            blob,
            `voix-off-${activeVoice.toLowerCase()}-${sc.id}.wav`,
            undefined,
            true
          );
          completed += 1;
          setSynthProgress({ done: completed, total: scenes.length });
        }

        if (controller.signal.aborted) {
          onNotify('Génération de la voix off interrompue.');
        } else {
          if (activeVoice === 'Fenrir') {
            try {
              window.localStorage.setItem(AUTO_FENRIR_VOICE_KEY, 'done');
            } catch {
              // ignore storage errors
            }
          }
          setSyncToVoice(true);
          onNotify(
            activeVoice === 'Fenrir'
              ? 'Voix off dynamique prête sur toute la vidéo ! Lancez la lecture pour écouter.'
              : 'Voix off pro générée pour toute la vidéo. Lancez la lecture pour découvrir le rendu.'
          );
        }
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') {
          onNotify('Génération de la voix off interrompue.');
        } else {
          const msg =
            err instanceof Error
              ? err.message
              : 'Erreur lors de la synthèse vocale. Veuillez réessayer.';
          setSynthError(msg);
          onNotify(msg);
        }
      } finally {
        synthAbortRef.current = null;
        setSynthesizingSceneId(null);
        setIsSynthesizingAll(false);
        setSynthProgress(null);
      }
    },
    [
      isExporting,
      isSynthesizingAll,
      onNotify,
      onSaveSceneVoice,
      sceneScripts,
      scenes,
      stopPreviewPlayback,
      synthesizingSceneId,
      voicePersona,
    ]
  );

  // Auto-generate all 8 scenes with the dynamic voice (Fenrir) ONLY when user has no recordings yet
  useEffect(() => {
    if (!sceneVoicesLoaded || autoFenrirTriggeredRef.current) return;
    if (recordedSceneCount > 0) {
      autoFenrirTriggeredRef.current = true;
      return;
    }
    const allFenrirReady = scenes.every((sc) =>
      sceneVoices[sc.id]?.fileName?.toLowerCase().includes('fenrir')
    );
    let alreadyDone = false;
    try {
      alreadyDone = window.localStorage.getItem(AUTO_FENRIR_VOICE_KEY) === 'done';
    } catch {
      alreadyDone = false;
    }
    if (allFenrirReady || alreadyDone) {
      autoFenrirTriggeredRef.current = true;
      return;
    }
    autoFenrirTriggeredRef.current = true;
    setVoicePersona('Fenrir');
    void handleSynthesizeAllScenes('Fenrir');
  }, [handleSynthesizeAllScenes, recordedSceneCount, sceneVoices, sceneVoicesLoaded, scenes]);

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
    stopPreviewPlayback();
    // Jump preview directly to that page while recording
    const sc = scenes.find((s) => s.id === sceneId);
    if (sc) {
      const p = sc.start + 0.03;
      setProgress(p);
      drawFrame(p);
    }
    setExpandedSceneId(sceneId);
    setSceneMicSeconds(0);
    setMicLevel(0);

    const session = await startMicRecording({
      onTick: (sec) => setSceneMicSeconds(sec),
      onLevel: (lvl) => setMicLevel(lvl),
      onError: (msg) => {
        sceneMicSessionRef.current = null;
        setRecordingSceneId(null);
        setSceneMicSeconds(0);
        setMicLevel(0);
        onNotify(msg);
      },
      onComplete: ({ blob, ext, durationSec }) => {
        sceneMicSessionRef.current = null;
        setRecordingSceneId(null);
        setSceneMicSeconds(0);
        setMicLevel(0);
        onSaveSceneVoice(sceneId, blob, `lecture-${sceneId}.${ext}`, durationSec);
      },
    });

    if (session) {
      sceneMicSessionRef.current = session;
      setRecordingSceneId(sceneId);
    }
  };

  const handleStopSceneMic = () => {
    sceneMicSessionRef.current?.stop();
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
      const startOffsetSec = startP * effectiveDuration;
      const startOffsetMs = startOffsetSec * 1000;
      playStartTimeRef.current = performance.now() - startOffsetMs;
      activeSceneIdPlayingRef.current = null;
      if (activeSceneAudioRef.current) {
        activeSceneAudioRef.current.pause();
        activeSceneAudioRef.current = null;
      }
      if (openingLiveSourceRef.current) {
        try {
          openingLiveSourceRef.current.stop();
        } catch {
          // ignore
        }
        openingLiveSourceRef.current = null;
      }

      // Immediately sync the muted Opening 106 <video> to the starting timestamp
      syncOpeningVideoToProgress(startP, true);

      // Prepare shared preview AudioContext + broadcast voice mastering bus
      let previewCtx: AudioContext | null = null;
      const hasOpeningLiveAudio = Boolean(openingLiveWindow && openingLiveAudioArrayBufRef.current);
      if (
        hasSceneVoices ||
        voiceNoteUrl ||
        hasOpeningLiveAudio ||
        (musicTrack !== 'none' && musicVolume > 0)
      ) {
        try {
          if (!previewAudioCtxRef.current || previewAudioCtxRef.current.state === 'closed') {
            previewAudioCtxRef.current = new AudioContext();
            previewVoiceBusRef.current = null;
            openingLiveAudioBufferRef.current = null;
          }
          previewCtx = previewAudioCtxRef.current;
          if (previewCtx.state === 'suspended') {
            void previewCtx.resume();
          }
          if (!previewVoiceBusRef.current) {
            previewVoiceBusRef.current = createVoiceMasteringBus(previewCtx, previewCtx.destination);
          }
        } catch {
          previewCtx = null;
        }
      }

      // Sync preview global voice note ONLY if no per-scene recordings exist
      if (!hasSceneVoices && voiceNoteUrl && previewAudioRef.current) {
        const audioEl = previewAudioRef.current;
        audioEl.currentTime = Math.min(startOffsetSec, voiceDuration || 0);
        audioEl.play().catch(() => {});
      }

      // Start selected background music with exact automatic ducking around spoken passages & live "106!" chant
      if (musicTrack !== 'none' && musicVolume > 0 && previewCtx) {
        try {
          if (ambientStopRef.current) ambientStopRef.current();
          const remainingSec = Math.max(1, effectiveDuration - startOffsetSec);
          const relativeWindows: VoiceDuckWindow[] = voiceDuckWindows
            .map((w) => ({
              startSec: w.startSec - startOffsetSec,
              endSec: w.endSec - startOffsetSec,
            }))
            .filter((w) => w.endSec > 0.05 && w.startSec < remainingSec);

          ambientStopRef.current = startBackgroundMusic({
            ctx: previewCtx,
            destination: previewCtx.destination,
            trackId: musicTrack,
            durationSec: remainingSec,
            volumePercent: musicVolume,
            duckForVoice: hasSceneVoices || Boolean(voiceNoteUrl) || Boolean(openingLiveWindow),
            voiceWindows: relativeWindows,
            startOffsetSec,
            customMusicBuffer,
          });
        } catch {
          // AudioContext unavailable
        }
      }

      // Schedule the live "106! 106!" chanting video audio so it cuts through vibrantly
      if (previewCtx && hasOpeningLiveAudio) {
        const ctxForLive = previewCtx;
        const expectedStartWall = playStartTimeRef.current;
        void scheduleOpeningLiveAudio(
          ctxForLive,
          ctxForLive.destination,
          startOffsetSec,
          ctxForLive.currentTime,
          true
        ).then((src) => {
          if (!src) return;
          // If playback was paused or restarted while decoding, stop immediately
          if (playStartTimeRef.current !== expectedStartWall || rafRef.current === null) {
            try {
              src.stop();
            } catch {
              // ignore
            }
            return;
          }
          openingLiveSourceRef.current = src;
        });
      }

      let currentVisualSceneId: string | null = null;

      const tick = (now: number) => {
        const elapsedSec = (now - playStartTimeRef.current) / 1000;
        const norm = Math.min(1, elapsedSec / effectiveDuration);
        syncOpeningVideoToProgress(norm, true);
        setProgress(norm);
        drawFrame(norm);

        // Per-scene synchronized voice reading during preview (exact VOICE_LEAD_IN_SEC alignment)
        if (hasSceneVoices) {
          const activeSc =
            scenes.find((s) => norm >= s.start && norm <= s.end) ?? scenes[scenes.length - 1];

          // Stop previous scene's audio immediately upon crossing into a new scene
          if (activeSc.id !== currentVisualSceneId) {
            currentVisualSceneId = activeSc.id;
            if (activeSceneAudioRef.current) {
              activeSceneAudioRef.current.pause();
              activeSceneAudioRef.current = null;
            }
          }

          if (activeSc.id !== activeSceneIdPlayingRef.current) {
            const clip = sceneVoices[activeSc.id];
            if (!clip) {
              activeSceneIdPlayingRef.current = activeSc.id;
            } else {
              const clipStartSec = activeSc.start * effectiveDuration + VOICE_LEAD_IN_SEC;
              if (elapsedSec >= clipStartSec) {
                activeSceneIdPlayingRef.current = activeSc.id;
                const offsetInClip = Math.max(0, elapsedSec - clipStartSec);
                if (offsetInClip < Math.max(0.2, clip.durationSec - 0.1)) {
                  const el = new Audio(clip.url);
                  el.currentTime = offsetInClip;
                  if (previewCtx && previewVoiceBusRef.current) {
                    try {
                      const srcNode = previewCtx.createMediaElementSource(el);
                      srcNode.connect(previewVoiceBusRef.current);
                    } catch {
                      // Fall back to direct playback
                    }
                  }
                  el.play().catch(() => {});
                  activeSceneAudioRef.current = el;
                }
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
      voiceDuckWindows,
      openingLiveWindow,
      voiceNoteUrl,
      voiceDuration,
      musicTrack,
      musicVolume,
      customMusicBuffer,
      drawFrame,
      syncOpeningVideoToProgress,
      scheduleOpeningLiveAudio,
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
    syncOpeningVideoToProgress(0, false);
    drawFrame(0);
    startPreviewPlayback(0);
  };

  const handleScrub = (nextNorm: number) => {
    if (isExporting) return;
    const clamped = Math.max(0, Math.min(1, nextNorm));
    setProgress(clamped);
    syncOpeningVideoToProgress(clamped, isPlaying);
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
    stopPreviewPlayback();
    setMicSeconds(0);
    setMicLevel(0);
    const session = await startMicRecording({
      onTick: (sec) => setMicSeconds(sec),
      onLevel: (lvl) => setMicLevel(lvl),
      onError: (msg) => {
        micSessionRef.current = null;
        setIsRecordingMic(false);
        setMicSeconds(0);
        setMicLevel(0);
        onNotify(msg);
      },
      onComplete: ({ blob, ext }) => {
        micSessionRef.current = null;
        setIsRecordingMic(false);
        setMicSeconds(0);
        setMicLevel(0);
        onSaveVoiceNote(blob, `note-vocale-tidiane-${new Date().toISOString().slice(0, 10)}.${ext}`);
      },
    });
    if (session) {
      micSessionRef.current = session;
      setIsRecordingMic(true);
    }
  };

  const handleStopMic = () => {
    micSessionRef.current?.stop();
  };

  const handleSelectSegment = useCallback(
    (nextMode: VideoSegmentMode) => {
      if (isExporting) return;
      stopPreviewPlayback();
      setSegmentMode(nextMode);
      setProgress(0.02);
    },
    [isExporting, stopPreviewPlayback]
  );

  // Real client-side lightweight Video Export (segmented + reduced Mo via resolution/FPS/bitrate optimization)
  const handleExportVideo = async (targetSegment: VideoSegmentMode = segmentMode) => {
    const previewCanvas = canvasRef.current;
    if (!previewCanvas || typeof MediaRecorder === 'undefined') {
      onNotify('Votre navigateur ne prend pas en charge l’export vidéo direct.');
      return;
    }

    stopPreviewPlayback();
    setSegmentMode(targetSegment);
    if (document.fonts?.ready) {
      await document.fonts.ready;
    }

    const targetTimeline = timelines[targetSegment];
    const targetScenes = targetTimeline.scenes;
    const targetDuration = targetTimeline.effectiveDuration;
    const targetLiveWindow = targetTimeline.openingLiveWindow;
    const targetOpenVoiceEnd = targetTimeline.openingVoiceEndSec;
    const targetPhotoSplit = targetTimeline.openingPhotoSplit;
    const targetHasSceneVoices = targetScenes.some((sc) => Boolean(sceneVoices[sc.id]));

    const weightCfg = VIDEO_WEIGHT_PRESETS[weightPreset];
    const exportDims = getExportDimensions(aspect, weightPreset);

    // Dedicated offscreen canvas natively rasterized at the compact export resolution for crisp text & low Mo
    const exportCanvas = document.createElement('canvas');
    exportCanvas.width = exportDims.width;
    exportCanvas.height = exportDims.height;
    const exportCtx = exportCanvas.getContext('2d');
    const previewCtx = previewCanvas.getContext('2d');
    if (!exportCtx) {
      onNotify('Impossible d’initialiser le moteur vidéo.');
      return;
    }

    exportAbortRef.current = false;
    setIsExporting(true);
    setExportingSegment(targetSegment);
    setExportProgress(0);

    const { mimeType, ext } = pickSupportedVideoMime();
    const videoStream = exportCanvas.captureStream(weightCfg.fps);
    const tracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];

    let audioCtx: AudioContext | null = null;
    let exportDest: MediaStreamAudioDestinationNode | null = null;
    let voiceSource: AudioBufferSourceNode | null = null;
    let openingLiveExportSource: AudioBufferSourceNode | null = null;
    const scheduledSceneSources: {
      source: AudioBufferSourceNode;
      offsetSec: number;
      playDur: number;
    }[] = [];
    let stopAmbient: (() => void) | null = null;

    if (openingVideoRef.current) {
      try {
        openingVideoRef.current.pause();
        openingVideoRef.current.currentTime = 0;
      } catch {
        // ignore
      }
    }

    const hasMusic = musicTrack !== 'none' && musicVolume > 0;
    const hasOpeningLive = Boolean(targetLiveWindow && openingLiveAudioArrayBufRef.current);
    const useGlobalVoice = !targetHasSceneVoices && Boolean(voiceNoteUrl) && targetSegment !== 'opening';

    if (targetHasSceneVoices || useGlobalVoice || hasMusic || hasOpeningLive) {
      try {
        audioCtx = new AudioContext();
        if (audioCtx.state === 'suspended') {
          await audioCtx.resume();
        }
        exportDest = audioCtx.createMediaStreamDestination();

        const voiceBus = createVoiceMasteringBus(audioCtx, exportDest);
        const exportVoiceWindows: VoiceDuckWindow[] = [];

        if (targetHasSceneVoices) {
          for (const sc of targetScenes) {
            const clip = sceneVoices[sc.id];
            if (!clip) continue;
            try {
              const buf = await clip.blob.arrayBuffer();
              const decoded = await audioCtx.decodeAudioData(buf);
              const src = audioCtx.createBufferSource();
              src.buffer = decoded;
              src.connect(voiceBus);
              const offsetSec = sc.start * targetDuration + VOICE_LEAD_IN_SEC;
              const maxAllowedDur = Math.max(0.2, sc.end * targetDuration - offsetSec - 0.08);
              const playDur = Math.min(decoded.duration, maxAllowedDur);
              scheduledSceneSources.push({
                source: src,
                offsetSec,
                playDur,
              });
              if (playDur > 0.15) {
                exportVoiceWindows.push({
                  startSec: offsetSec,
                  endSec: offsetSec + playDur,
                });
              }
            } catch {
              // Skip unreadable clip
            }
          }
        } else if (useGlobalVoice && voiceNoteUrl) {
          const resp = await fetch(voiceNoteUrl);
          const buf = await resp.arrayBuffer();
          const decoded = await audioCtx.decodeAudioData(buf);
          voiceSource = audioCtx.createBufferSource();
          voiceSource.buffer = decoded;
          voiceSource.connect(voiceBus);
          exportVoiceWindows.push({
            startSec: 0,
            endSec: Math.min(targetDuration, decoded.duration),
          });
        }

        if (targetLiveWindow) {
          exportVoiceWindows.push({
            startSec: targetLiveWindow.startSec,
            endSec: targetLiveWindow.endSec,
          });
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
            destination: exportDest,
            trackId: musicTrack,
            durationSec: targetDuration,
            volumePercent: musicVolume,
            duckForVoice: targetHasSceneVoices || useGlobalVoice || Boolean(targetLiveWindow),
            voiceWindows: exportVoiceWindows,
            startOffsetSec: 0,
            customMusicBuffer: exportCustomBuf,
          });
        }

        if (hasOpeningLive) {
          openingLiveExportSource = await scheduleOpeningLiveAudio(
            audioCtx,
            exportDest,
            0,
            audioCtx.currentTime,
            false,
            targetLiveWindow,
            targetOpenVoiceEnd
          );
        }

        tracks.push(...exportDest.stream.getAudioTracks());
      } catch {
        // Proceed with video-only export if audio decoding fails
      }
    }

    const combinedStream = new MediaStream(tracks);
    const recorderOptions: MediaRecorderOptions = {
      videoBitsPerSecond: weightCfg.videoBps,
      audioBitsPerSecond: weightCfg.audioBps,
      ...(mimeType ? { mimeType } : {}),
    };

    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(combinedStream, recorderOptions);
    } catch {
      try {
        recorder = new MediaRecorder(combinedStream, { videoBitsPerSecond: weightCfg.videoBps });
      } catch {
        recorder = new MediaRecorder(combinedStream);
      }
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
    const segmentSlug =
      targetSegment === 'opening'
        ? 'partie1-ouverture-106'
        : targetSegment === 'main'
          ? 'partie2-programme'
          : 'complete';
    const segmentLabel =
      targetSegment === 'opening'
        ? 'Vidéo 1 · Ouverture 106'
        : targetSegment === 'main'
          ? 'Vidéo 2 · Programme (le reste)'
          : 'Vidéo complète';
    const fileName = `campagne-prosmed-${slug}-${segmentSlug}-${aspect}.${ext}`;

    const donePromise = new Promise<void>((resolve) => {
      recorder.onstop = () => resolve();
    });

    const renderExportFrame = (norm: number) => {
      const qrCanvas = qrWrapRef.current?.querySelector('canvas') ?? assetsRef.current.qrCanvas;
      assetsRef.current.qrCanvas = qrCanvas;
      assetsRef.current.openingVideoEl = openingVideoRef.current;
      assetsRef.current.openingPhotoSplit = targetPhotoSplit;
      renderCampaignFrame(
        exportCtx,
        exportDims.width,
        exportDims.height,
        norm,
        state,
        palette,
        font,
        assetsRef.current,
        targetScenes
      );
      if (previewCtx) {
        previewCtx.clearRect(0, 0, previewCanvas.width, previewCanvas.height);
        previewCtx.drawImage(exportCanvas, 0, 0, previewCanvas.width, previewCanvas.height);
      }
    };

    const syncExportOpeningVideo = (norm: number) => {
      const vid = openingVideoRef.current;
      if (!vid || !targetLiveWindow) return;
      const elapsedSec = norm * targetDuration;
      const inLiveRange =
        elapsedSec >= targetLiveWindow.startSec - 0.04 &&
        elapsedSec <= targetLiveWindow.endSec + 0.08;
      if (inLiveRange) {
        const targetSec = Math.max(
          0,
          Math.min(OPENING_106_VIDEO_CLIP_SEC - 0.05, elapsedSec - targetLiveWindow.startSec)
        );
        if (vid.paused) {
          if (Math.abs(vid.currentTime - targetSec) > 0.16) {
            try {
              vid.currentTime = targetSec;
            } catch {
              // ignore
            }
          }
          vid.play().catch(() => {});
        } else if (Math.abs(vid.currentTime - targetSec) > 0.45) {
          try {
            vid.currentTime = targetSec;
          } catch {
            // ignore
          }
        }
      } else if (!vid.paused) {
        vid.pause();
      }
    };

    // Draw first frame before starting recorder so frame 0 is crisp
    renderExportFrame(0);
    recorder.start(250);
    const audioStartAt = audioCtx?.currentTime ?? 0;

    if (scheduledSceneSources.length > 0) {
      for (const item of scheduledSceneSources) {
        try {
          item.source.start(audioStartAt + item.offsetSec, 0, item.playDur);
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
        const norm = Math.min(1, elapsedSec / targetDuration);
        syncExportOpeningVideo(norm);
        renderExportFrame(norm);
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
    if (openingVideoRef.current && !openingVideoRef.current.paused) {
      openingVideoRef.current.pause();
    }
    if (stopAmbient) stopAmbient();
    if (openingLiveExportSource) {
      try {
        openingLiveExportSource.stop();
      } catch {
        // ignore
      }
    }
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
    setExportingSegment(null);

    if (exportAbortRef.current) {
      setExportProgress(0);
      onNotify('Export vidéo annulé.');
      return;
    }

    const finalBlob = new Blob(chunks, { type: mimeType || `video/${ext}` });
    const sizeMb = Math.max(0.1, Number((finalBlob.size / (1024 * 1024)).toFixed(1)));
    const nextUrl = URL.createObjectURL(finalBlob);
    setExportResult((prev) => {
      if (prev?.url) URL.revokeObjectURL(prev.url);
      return { url: nextUrl, blob: finalBlob, ext, fileName, sizeMb, segmentLabel };
    });

    // Automatically trigger browser download
    const a = document.createElement('a');
    a.href = nextUrl;
    a.download = fileName;
    a.click();
    onNotify(`${segmentLabel} téléchargée (${sizeMb} Mo · ${ext.toUpperCase()}).`);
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

      {/* Hidden muted Opening 106 live video element drawn smoothly into the HD canvas */}
      <video
        ref={openingVideoRef}
        src={OPENING_106_VIDEO_URL}
        muted
        playsInline
        preload="auto"
        crossOrigin="anonymous"
        aria-hidden="true"
        onSeeked={() => {
          if (!isPlaying && !isExporting) {
            drawFrame(progress);
          }
        }}
        onLoadedData={() => {
          assetsRef.current.openingVideoEl = openingVideoRef.current;
          if (!isPlaying && !isExporting) {
            drawFrame(progress);
          }
        }}
        style={{
          position: 'fixed',
          left: -9999,
          top: -9999,
          width: 16,
          height: 9,
          opacity: 0,
          pointerEvents: 'none',
        }}
      />

      {/* Left Video Settings Sidebar */}
      <aside className="flex flex-col h-full bg-[#FAF9F6] border-r border-[#E4E0D8] lg:overflow-hidden">
        <div className="flex-1 overflow-y-auto studio-scroll px-5 py-5 space-y-6">
          <div className="space-y-1">
            <h1 className="font-serif text-xl font-semibold text-[#131924]">
              Vidéo de campagne
            </h1>
            <p className="text-xs text-[#6B665D] leading-relaxed">
              Une vidéo animée prête à partager sur WhatsApp, Instagram Reels ou TikTok : ouverture dédiée à la Promotion 106 ({OPENING_106_SLIDES.length} photos + vidéo live « 106 ! »), votre mot d’ouverture vocal, parcours en {journeySlidesToUse.length} photos et programme interactif.
            </p>
          </div>

          {/* Section d'ouverture · La 106 + Enregistrement direct du discours d'ouverture */}
          {(() => {
            const openingScene = scenes.find((sc) => sc.id === 'opening_106');
            const openingScript = sceneScripts.find((item) => item.id === 'opening_106');
            const openingClip = sceneVoices['opening_106'];
            const priorIntroClip = sceneVoices['intro'];
            const isRecOpening = recordingSceneId === 'opening_106';
            const isPreviewingOpening = playingScenePreviewId === 'opening_106';

            const openingSpan = openingScene ? openingScene.end - openingScene.start : 0.25;
            const photoZoneSpan = openingSpan * openingPhotoSplit;
            const perPhotoSpan = photoZoneSpan / Math.max(1, OPENING_106_SLIDES.length);
            const liveVideoStartNorm = openingScene
              ? openingScene.start + photoZoneSpan + openingSpan * 0.05
              : 0.18;
            const isOnLiveVideo =
              Boolean(openingScene) &&
              progress >= (openingScene?.start ?? 0) + photoZoneSpan &&
              progress <= (openingScene?.end ?? 0);

            return (
              <section className="rounded-lg border border-[#C9A86A] bg-[#FFFEFA] p-3.5 space-y-3 shadow-2xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#112545]">
                    <Video className="w-3.5 h-3.5 text-[#B58B3E]" />
                    Section d’ouverture · La 106
                  </span>
                  <span className="text-[10.5px] font-semibold text-[#8B6B28]">
                    {OPENING_106_SLIDES.length} photos + Vidéo live
                  </span>
                </div>

                {/* Clickable gallery of the 8 opening 106 photos + live chanting video */}
                <div className="grid grid-cols-3 gap-1.5">
                  {OPENING_106_SLIDES.map((slide, idx) => {
                    const jumpNorm = openingScene
                      ? openingScene.start + idx * perPhotoSpan + perPhotoSpan * 0.45
                      : 0.02;
                    const isActivePhoto =
                      Boolean(openingScene) &&
                      progress >= (openingScene?.start ?? 0) + idx * perPhotoSpan &&
                      progress < (openingScene?.start ?? 0) + (idx + 1) * perPhotoSpan;

                    return (
                      <button
                        key={slide.id}
                        type="button"
                        disabled={isExporting}
                        title={`${slide.badge} · ${slide.caption}`}
                        onClick={() => {
                          if (segmentMode === 'main') {
                            stopPreviewPlayback();
                            setSegmentMode('opening');
                            const openSpan = timelines.opening.openingPhotoSplit;
                            const stepSpan = openSpan / Math.max(1, OPENING_106_SLIDES.length);
                            setProgress(idx * stepSpan + stepSpan * 0.45);
                          } else {
                            handleScrub(jumpNorm);
                          }
                        }}
                        className={`relative aspect-[4/3] overflow-hidden rounded border transition-all cursor-pointer ${
                          isActivePhoto
                            ? 'border-[#112545] ring-2 ring-[#B58B3E]'
                            : 'border-[#DCD7CD] opacity-85 hover:opacity-100'
                        }`}
                      >
                        <img
                          src={slide.src}
                          alt={slide.badge}
                          className="w-full h-full object-cover"
                          style={{ objectPosition: `${slide.offsetX}% ${slide.offsetY}%` }}
                        />
                        <span className="absolute bottom-0 inset-x-0 bg-[#0D1C34]/75 text-[9px] font-semibold text-white text-center leading-tight py-0.5 tabular-nums">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                      </button>
                    );
                  })}

                  {/* 8th tile: Live "106!" chanting video */}
                  <button
                    type="button"
                    disabled={isExporting}
                    title="Vidéo live · La 106 en chœur (son original conservé)"
                    onClick={() => {
                      if (segmentMode === 'main') {
                        stopPreviewPlayback();
                        setSegmentMode('opening');
                        setProgress(Math.min(0.95, timelines.opening.openingPhotoSplit + 0.05));
                      } else {
                        handleScrub(liveVideoStartNorm);
                      }
                    }}
                    className={`relative aspect-[4/3] overflow-hidden rounded border transition-all cursor-pointer ${
                      isOnLiveVideo
                        ? 'border-[#112545] ring-2 ring-[#B58B3E]'
                        : 'border-[#B58B3E]/70 opacity-95 hover:opacity-100'
                    }`}
                  >
                    <img
                      src={OPENING_106_POSTER_URL}
                      alt="Vidéo live Promotion 106"
                      className="w-full h-full object-cover"
                    />
                    <span className="absolute inset-0 bg-[#0B172A]/35 flex items-center justify-center">
                      <Play className="w-3.5 h-3.5 text-[#F2D594] fill-current drop-shadow" />
                    </span>
                    <span className="absolute bottom-0 inset-x-0 bg-[#B58B3E] text-[8.5px] font-bold text-[#0B172A] text-center leading-tight py-0.5">
                      LIVE 106
                    </span>
                  </button>
                </div>

                {/* Subtle poetic caption for the active opening photo (defaults to Le cœur de la 106) */}
                {(() => {
                  const activeOpeningSlide =
                    OPENING_106_SLIDES.find((_, idx) => {
                      if (!openingScene) return false;
                      return (
                        progress >= openingScene.start + idx * perPhotoSpan &&
                        progress < openingScene.start + (idx + 1) * perPhotoSpan
                      );
                    }) ?? OPENING_106_SLIDES[OPENING_106_SLIDES.length - 1];
                  if (!activeOpeningSlide) return null;
                  return (
                    <div className="px-2.5 py-2 rounded-md bg-[#FAF7F0] border border-[#EAE2D0]">
                      <div className="text-[9.5px] font-semibold uppercase tracking-[0.12em] text-[#8B6B28]">
                        {activeOpeningSlide.badge}
                      </div>
                      <p className="text-[11px] italic font-serif leading-relaxed text-[#2C2924] mt-0.5">
                        « {activeOpeningSlide.caption} »
                      </p>
                    </div>
                  );
                })()}

                {/* Direct Discours d'ouverture voice recording box synced onto opening_106 */}
                <div className="rounded-md border border-[#E5DEC9] bg-[#FAF8F2] p-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      disabled={isExporting}
                      onClick={() => {
                        if (openingScene) handleScrub(openingScene.start + 0.01);
                      }}
                      className="text-left cursor-pointer"
                    >
                      <div className="text-[11.5px] font-semibold text-[#112545]">
                        Discours d’ouverture · Calé sur la section 106
                      </div>
                      <div className="text-[10px] text-[#6B665D]">
                        {openingClip
                          ? `Calé (${formatSeconds(openingClip.durationSec)}) · les ${OPENING_106_SLIDES.length} photos suivent votre voix avant la vidéo live « 106 ! »`
                          : `Votre voix accompagne les ${OPENING_106_SLIDES.length} photos 106, puis laisse vibrer la vidéo live « 106 ! »`}
                      </div>
                    </button>
                  </div>

                  {openingScript && (
                    <p className="text-[11px] italic leading-relaxed text-[#2C2924] font-serif">
                      « {openingScript.script} »
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={
                        isExporting ||
                        isSynthesizingAll ||
                        synthesizingSceneId !== null ||
                        (recordingSceneId !== null && !isRecOpening)
                      }
                      onClick={() =>
                        isRecOpening ? handleStopSceneMic() : handleStartSceneMic('opening_106')
                      }
                      className={`flex-1 py-2 px-3 inline-flex items-center justify-center gap-1.5 text-[11.5px] font-semibold rounded-md border transition-colors cursor-pointer disabled:opacity-50 ${
                        isRecOpening
                          ? 'bg-[#7D2E2E] text-white border-[#7D2E2E]'
                          : 'bg-[#112545] text-white border-[#112545] hover:bg-[#1A3561]'
                      }`}
                    >
                      {isRecOpening ? (
                        <>
                          <Square className="w-3 h-3 fill-current" />
                          <span className="tabular-nums">
                            Arrêter ({formatSeconds(sceneMicSeconds)})
                          </span>
                          <span className="inline-flex items-end gap-[2px] h-3 ml-1" aria-hidden="true">
                            {[0.45, 0.85, 0.65, 1.0].map((mult, idx) => (
                              <span
                                key={idx}
                                className="w-[2.5px] rounded-full bg-white transition-all duration-75"
                                style={{
                                  height: `${Math.max(25, Math.min(100, Math.round((0.18 + micLevel * mult) * 100)))}%`,
                                }}
                              />
                            ))}
                          </span>
                        </>
                      ) : (
                        <>
                          <Mic className="w-3.5 h-3.5 text-[#E4C582]" />
                          <span>
                            {openingClip
                              ? 'Réenregistrer mon discours d’ouverture'
                              : 'Enregistrer mon discours d’ouverture'}
                          </span>
                        </>
                      )}
                    </button>

                    {openingClip && !isRecOpening && (
                      <>
                        <button
                          type="button"
                          disabled={isExporting}
                          onClick={() => handleToggleSingleSceneAudio('opening_106')}
                          className="py-2 px-2.5 inline-flex items-center gap-1 text-[11px] font-semibold rounded-md border border-[#DCD7CD] bg-white text-[#112545] hover:border-[#112545] cursor-pointer"
                        >
                          {isPreviewingOpening ? (
                            <Square className="w-2.5 h-2.5 fill-current" />
                          ) : (
                            <Play className="w-2.5 h-2.5 fill-current" />
                          )}
                          <span>{isPreviewingOpening ? 'Stop' : 'Écouter'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={isExporting}
                          onClick={() => onRemoveSceneVoice('opening_106')}
                          title="Supprimer le discours d’ouverture"
                          className="py-2 px-2 inline-flex items-center justify-center rounded-md border border-[#E6D4D4] bg-white text-[#7D2E2E] hover:bg-[#FAF3F3] cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </>
                    )}
                  </div>

                  {!openingClip && priorIntroClip && !isRecOpening && (
                    <button
                      type="button"
                      disabled={isExporting}
                      onClick={() => {
                        onSaveSceneVoice(
                          'opening_106',
                          priorIntroClip.blob,
                          priorIntroClip.fileName,
                          priorIntroClip.durationSec,
                          true
                        );
                        onRemoveSceneVoice('intro');
                        setSyncToVoice(true);
                        onNotify('Votre discours d’ouverture est maintenant calé sur la section 106.');
                      }}
                      className="w-full py-1.5 px-2.5 text-[11px] font-semibold text-[#112545] bg-white border border-[#C9A86A] hover:bg-[#F5EFE0] rounded-md transition-colors cursor-pointer"
                    >
                      Caler ma prise déjà enregistrée ({formatSeconds(priorIntroClip.durationSec)}) ici
                    </button>
                  )}
                </div>

                <p className="text-[10.5px] text-[#5C5850] leading-relaxed">
                  Le son live <strong className="text-[#112545]">« 106 ! 106 ! »</strong> s’enchaîne automatiquement juste à la fin de votre discours, avec la musique abaissée pour le laisser vibrer.
                </p>
              </section>
            );
          })()}

          {/* Voix off humaine studio — immédiatement visible en haut du panneau */}
          <section className="rounded-lg border border-[#D8CEBA] bg-white p-3.5 space-y-2.5 shadow-2xs">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#112545]">
                <Sparkles className="w-3.5 h-3.5 text-[#B58B3E]" />
                Synthèse vocale studio
              </span>
              <span className="text-[11px] font-semibold tabular-nums text-[#8B6B28]">
                {recordedSceneCount} / {scenes.length} prêtes
              </span>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {VOICEOVER_PROFILES.map((profile) => {
                const selected = voicePersona === profile.id;
                return (
                  <button
                    key={profile.id}
                    type="button"
                    disabled={isExporting || isSynthesizingAll || synthesizingSceneId !== null}
                    onClick={() => setVoicePersona(profile.id)}
                    className={`text-left px-2.5 py-2 rounded-md border transition-colors cursor-pointer disabled:opacity-60 ${
                      selected
                        ? 'bg-[#112545] text-white border-[#112545]'
                        : 'bg-[#FAF9F6] text-[#1C1A17] border-[#E4E0D8] hover:border-[#112545]'
                    }`}
                  >
                    <div className="text-[11.5px] font-semibold leading-tight">
                      {profile.label}
                    </div>
                    <div
                      className={`text-[10px] leading-snug mt-0.5 ${
                        selected ? 'text-white/75' : 'text-[#6B665D]'
                      }`}
                    >
                      {profile.description}
                    </div>
                  </button>
                );
              })}
            </div>

            {synthError && !isSynthesizingAll && (
              <div className="rounded-md border border-[#E5C6C6] bg-[#FDF6F6] px-2.5 py-2 text-[11px] leading-snug text-[#7D2E2E]">
                {synthError}
              </div>
            )}

            {isSynthesizingAll && synthProgress ? (
              <div className="space-y-2 pt-0.5">
                <div className="flex items-center justify-between text-[11px] font-semibold text-[#112545]">
                  <span className="inline-flex items-center gap-1.5">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#B58B3E]" />
                    Synthèse vocale en cours…
                  </span>
                  <span className="tabular-nums">
                    {synthProgress.done} / {synthProgress.total}
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-[#ECE7DC] overflow-hidden">
                  <div
                    className="h-full bg-[#B58B3E] transition-[width] duration-200"
                    style={{
                      width: `${Math.max(
                        6,
                        Math.round((synthProgress.done / Math.max(1, synthProgress.total)) * 100)
                      )}%`,
                    }}
                  />
                </div>
                <button
                  type="button"
                  onClick={handleCancelSynthesis}
                  className="w-full py-1.5 text-[11px] font-semibold text-[#7D2E2E] bg-white border border-[#E2D6D6] rounded-md hover:bg-[#FAF5F5] cursor-pointer"
                >
                  Annuler la génération
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={isExporting || synthesizingSceneId !== null || recordingSceneId !== null}
                onClick={() => void handleSynthesizeAllScenes()}
                className="w-full py-2.5 px-3 inline-flex items-center justify-center gap-2 text-xs font-semibold text-white bg-[#112545] hover:bg-[#1A3561] rounded-md transition-colors cursor-pointer disabled:opacity-55"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#E4C582]" />
                <span>
                  {recordedSceneCount === scenes.length
                    ? 'Régénérer toute la voix off pro'
                    : 'Générer toute la voix off pro'}
                </span>
              </button>
            )}
          </section>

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
                {[92, 104, 120].map((sec) => (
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
            <div className="grid grid-cols-4 gap-1.5">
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
                    onClick={() => {
                      if (segmentMode === 'opening') {
                        stopPreviewPlayback();
                        setSegmentMode('main');
                        const mainJourney = timelines.main.scenes.find((sc) => sc.id === 'journey');
                        if (mainJourney) {
                          const span =
                            (mainJourney.end - mainJourney.start) /
                            Math.max(1, journeySlidesToUse.length);
                          setProgress(mainJourney.start + idx * span + span * 0.45);
                        }
                      } else {
                        handleScrub(jumpNorm);
                      }
                    }}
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

          {/* Détail narration par page & micro */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-[#6B665D]">
                Narration par page
              </h2>
              <span className="text-[11px] font-semibold tabular-nums text-[#112545]">
                {recordedSceneCount} / {scenes.length} prêtes
              </span>
            </div>

            <p className="text-[11px] text-[#6B665D] leading-relaxed">
              Ouvrez une page ci-dessous pour relancer uniquement sa voix off studio, écouter le rendu ou enregistrer avec votre propre micro.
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
                const isSynthThis = synthesizingSceneId === sc.id;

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
                          {isSynthThis
                            ? 'Synthèse de la voix off pro…'
                            : clip
                            ? `Voix prête · ${formatSeconds(clip.durationSec)}`
                            : scriptObj.hint}
                        </div>
                      </div>
                      {isSynthThis ? (
                        <Loader2 className="w-3.5 h-3.5 text-[#B58B3E] animate-spin shrink-0" />
                      ) : isExpanded ? (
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
                          {!isRec && (
                            <button
                              type="button"
                              disabled={
                                isExporting ||
                                isSynthesizingAll ||
                                (synthesizingSceneId !== null && !isSynthThis) ||
                                recordingSceneId !== null
                              }
                              onClick={() => handleSynthesizeScene(sc.id)}
                              className="flex-1 min-w-[115px] py-1.5 px-2.5 inline-flex items-center justify-center gap-1.5 text-[11px] font-semibold rounded-md border border-[#112545] bg-[#112545] text-white hover:bg-[#1A3561] transition-colors cursor-pointer disabled:opacity-55"
                            >
                              {isSynthThis ? (
                                <>
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                  <span>Création…</span>
                                </>
                              ) : (
                                <>
                                  <Sparkles className="w-3 h-3 text-[#E4C582]" />
                                  <span>Voix off pro</span>
                                </>
                              )}
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={
                              isExporting ||
                              isSynthesizingAll ||
                              synthesizingSceneId !== null ||
                              (recordingSceneId !== null && !isRec)
                            }
                            onClick={() =>
                              isRec ? handleStopSceneMic() : handleStartSceneMic(sc.id)
                            }
                            className={`py-1.5 px-2.5 inline-flex items-center justify-center gap-1.5 text-[11px] font-semibold rounded-md border transition-colors cursor-pointer disabled:opacity-50 ${
                              isRec
                                ? 'flex-1 bg-[#7D2E2E] text-white border-[#7D2E2E]'
                                : 'bg-white text-[#112545] border-[#DCD7CD] hover:border-[#112545]'
                            }`}
                          >
                            {isRec ? (
                              <>
                                <Square className="w-2.5 h-2.5 fill-current" />
                                <span className="tabular-nums">
                                  Arrêter ({formatSeconds(sceneMicSeconds)})
                                </span>
                                <span className="inline-flex items-end gap-[2px] h-3 ml-1" aria-hidden="true">
                                  {[0.45, 0.85, 0.65, 1.0].map((mult, idx) => (
                                    <span
                                      key={idx}
                                      className="w-[2.5px] rounded-full bg-white transition-all duration-75"
                                      style={{
                                        height: `${Math.max(25, Math.min(100, Math.round((0.18 + micLevel * mult) * 100)))}%`,
                                      }}
                                    />
                                  ))}
                                </span>
                              </>
                            ) : (
                              <>
                                <Mic className="w-3 h-3" />
                                <span>Micro</span>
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
                      <span className="inline-flex items-end gap-[2px] h-3.5 ml-1" aria-hidden="true">
                        {[0.45, 0.85, 0.65, 1.0].map((mult, idx) => (
                          <span
                            key={idx}
                            className="w-[2.5px] rounded-full bg-white transition-all duration-75"
                            style={{
                              height: `${Math.max(25, Math.min(100, Math.round((0.18 + micLevel * mult) * 100)))}%`,
                            }}
                          />
                        ))}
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
                  {(hasSceneVoices || voiceNoteUrl) && (
                    <p className="text-[10.5px] text-[#6B665D] leading-relaxed">
                      Mixage studio actif : la musique s’abaisse en douceur dès que vous parlez, puis remonte naturellement sur les séquences sans voix.
                    </p>
                  )}
                </div>
              )}
            </div>
          </section>

          <hr className="border-[#E8E4DC]" />

          {/* Export CTA — Segmented (2 lighter videos) + Weight / Mo Optimization */}
          <section className="space-y-3.5">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-[#6B665D]">
                  Poids & qualité (Mo)
                </h2>
                <span className="text-[11px] font-semibold text-[#112545] tabular-nums">
                  {getExportDimensions(aspect, weightPreset).width}×{getExportDimensions(aspect, weightPreset).height} · {VIDEO_WEIGHT_PRESETS[weightPreset].fps} ips
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {(['eco', 'balanced', 'hd'] as VideoWeightPreset[]).map((presetKey) => {
                  const cfg = VIDEO_WEIGHT_PRESETS[presetKey];
                  const active = weightPreset === presetKey;
                  const estPart1 = estimateVideoSizeMb(timelines.opening.effectiveDuration, presetKey);
                  const estPart2 = estimateVideoSizeMb(timelines.main.effectiveDuration, presetKey);
                  return (
                    <button
                      key={presetKey}
                      type="button"
                      disabled={isExporting}
                      onClick={() => setWeightPreset(presetKey)}
                      className={`text-left px-2.5 py-2 rounded-lg border transition-colors cursor-pointer disabled:opacity-55 ${
                        active
                          ? 'bg-[#112545] text-white border-[#112545]'
                          : 'bg-white text-[#1C1A17] border-[#E4E0D8] hover:border-[#112545]'
                      }`}
                    >
                      <div className="text-[11.5px] font-semibold leading-tight">{cfg.label}</div>
                      <div
                        className={`text-[10px] tabular-nums mt-0.5 ${
                          active ? 'text-[#E8C884]' : 'text-[#6B665D]'
                        }`}
                      >
                        ~{estPart1} / ~{estPart2} Mo
                      </div>
                    </button>
                  );
                })}
              </div>
              <p className="text-[10.5px] text-[#6B665D] leading-snug">
                Vidéo découpée en 2 fichiers légers pour un envoi rapide sur WhatsApp et mobile.
              </p>
            </div>

            {isExporting ? (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs font-semibold text-[#112545]">
                  <span>
                    {exportingSegment === 'opening'
                      ? 'Création Vidéo 1 · Ouverture 106…'
                      : exportingSegment === 'main'
                        ? 'Création Vidéo 2 · Programme…'
                        : 'Création de la vidéo complète…'}
                  </span>
                  <span className="tabular-nums">{exportProgress}%</span>
                </div>
                <div className="w-full h-2 rounded-full bg-[#E6E2D9] overflow-hidden">
                  <div
                    className="h-full bg-[#112545] transition-[width] duration-100"
                    style={{ width: `${exportProgress}%` }}
                  />
                </div>
                <div className="text-[11px] text-[#6B665D]">
                  Scène en cours : {currentScene.label} · Gardez cet onglet ouvert ({Math.round(effectiveDuration)} s).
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
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => void handleExportVideo('opening')}
                  className="w-full py-2.5 px-3.5 flex items-center justify-between gap-2 text-xs font-semibold text-white bg-[#112545] hover:bg-[#1A3561] rounded-lg transition-colors cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2">
                    <Film className="w-4 h-4 shrink-0 text-[#E4C582]" />
                    <span>Vidéo 1 · Ouverture 106</span>
                  </span>
                  <span className="text-[11px] tabular-nums text-white/85">
                    {formatSeconds(timelines.opening.effectiveDuration)} · ~
                    {estimateVideoSizeMb(timelines.opening.effectiveDuration, weightPreset)} Mo
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleExportVideo('main')}
                  className="w-full py-2.5 px-3.5 flex items-center justify-between gap-2 text-xs font-semibold text-white bg-[#1B6B4F] hover:bg-[#155740] rounded-lg transition-colors cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2">
                    <Film className="w-4 h-4 shrink-0 text-[#D4F0E5]" />
                    <span>Vidéo 2 · Le programme (reste)</span>
                  </span>
                  <span className="text-[11px] tabular-nums text-white/85">
                    {formatSeconds(timelines.main.effectiveDuration)} · ~
                    {estimateVideoSizeMb(timelines.main.effectiveDuration, weightPreset)} Mo
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleExportVideo('full')}
                  className="w-full py-2 px-3 flex items-center justify-between gap-2 text-[11.5px] font-medium text-[#3D3A34] bg-white border border-[#DCD7CD] hover:border-[#112545] rounded-lg transition-colors cursor-pointer"
                >
                  <span>Ou télécharger la vidéo complète (1 + 2)</span>
                  <span className="text-[11px] tabular-nums text-[#6B665D]">
                    {formatSeconds(timelines.full.effectiveDuration)} · ~
                    {estimateVideoSizeMb(timelines.full.effectiveDuration, weightPreset)} Mo
                  </span>
                </button>
              </div>
            )}

            {exportResult && !isExporting && (
              <div className="space-y-2 pt-2">
                <div className="flex items-center justify-between text-[11px] font-medium text-[#3D3A34]">
                  <span className="truncate">{exportResult.segmentLabel}</span>
                  <span className="font-semibold tabular-nums text-[#112545] shrink-0">
                    {exportResult.sizeMb} Mo · {exportResult.ext.toUpperCase()}
                  </span>
                </div>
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
        {/* Top Segment Selector (Vidéo 1 · Ouverture 106 / Vidéo 2 · Programme / Complète) + Scene Tabs */}
        <div className="w-full max-w-4xl space-y-2">
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            {(
              [
                {
                  id: 'opening',
                  label: 'Vidéo 1 · Ouverture 106',
                  dur: timelines.opening.effectiveDuration,
                },
                {
                  id: 'main',
                  label: 'Vidéo 2 · Le programme',
                  dur: timelines.main.effectiveDuration,
                },
                {
                  id: 'full',
                  label: 'Complète (1 + 2)',
                  dur: timelines.full.effectiveDuration,
                },
              ] as { id: VideoSegmentMode; label: string; dur: number }[]
            ).map((seg) => {
              const active = segmentMode === seg.id;
              const estMb = estimateVideoSizeMb(seg.dur, weightPreset);
              return (
                <button
                  key={seg.id}
                  type="button"
                  disabled={isExporting}
                  onClick={() => handleSelectSegment(seg.id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md border transition-colors whitespace-nowrap cursor-pointer disabled:opacity-55 ${
                    active
                      ? 'bg-[#112545] text-white border-[#112545]'
                      : 'bg-white text-[#3D3A34] border-[#D8D3C9] hover:border-[#112545]'
                  }`}
                >
                  <span>{seg.label}</span>
                  <span
                    className={`ml-1.5 text-[10.5px] tabular-nums ${
                      active ? 'text-[#E8C884]' : 'text-[#6B665D]'
                    }`}
                  >
                    {formatSeconds(seg.dur)} · ~{estMb} Mo
                  </span>
                </button>
              );
            })}
          </div>

          {scenes.length > 1 && (
            <div className="flex flex-wrap items-center justify-center gap-1.5">
              {scenes.map((sc) => {
                const isActive = currentScene.id === sc.id;
                return (
                  <button
                    key={sc.id}
                    type="button"
                    disabled={isExporting}
                    onClick={() => handleScrub(sc.start + 0.04)}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      isActive
                        ? 'bg-[#B58B3E] text-white'
                        : 'bg-white/85 text-[#4A4640] hover:bg-white'
                    }`}
                  >
                    {sc.label}
                  </button>
                );
              })}
            </div>
          )}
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

          {/* Direct Voice-Over Studio Strip visible right under the video player */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            {isSynthesizingAll && synthProgress ? (
              <div className="flex items-center gap-2 text-xs font-semibold text-[#112545]">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#B58B3E]" />
                <span>
                  Synthèse vocale dynamique ({synthProgress.done}/{synthProgress.total})…
                </span>
              </div>
            ) : synthError ? (
              <span className="text-[11px] font-medium text-[#7D2E2E] truncate max-w-[360px]">
                {synthError}
              </span>
            ) : (
              <span className="text-[11px] font-medium text-[#5C5850]">
                {recordedSceneCount > 0
                  ? `Voix off prête (${recordedSceneCount}/${scenes.length}) · Symphonie 106`
                  : 'Voix off dynamique prête à être générée'}
              </span>
            )}

            {isSynthesizingAll ? (
              <button
                type="button"
                onClick={handleCancelSynthesis}
                className="px-2.5 py-1 text-[11px] font-semibold text-[#7D2E2E] bg-white border border-[#E2D6D6] rounded-md hover:bg-[#FAF5F5] cursor-pointer"
              >
                Annuler
              </button>
            ) : (
              <button
                type="button"
                disabled={isExporting || synthesizingSceneId !== null || recordingSceneId !== null}
                onClick={() => void handleSynthesizeAllScenes()}
                className="inline-flex items-center gap-1.5 px-3 py-1 text-[11px] font-semibold text-white bg-[#112545] hover:bg-[#1A3561] rounded-md transition-colors cursor-pointer disabled:opacity-55"
              >
                <Sparkles className="w-3 h-3 text-[#E4C582]" />
                <span>
                  {recordedSceneCount === scenes.length
                    ? 'Régénérer la voix off'
                    : 'Générer la voix off'}
                </span>
              </button>
            )}
          </div>
        </div>
      </section>
    </div>
  );
};
