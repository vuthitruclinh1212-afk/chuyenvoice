import React, { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import {
  Play,
  Pause,
  Download,
  Save,
  Check,
  Loader2,
  Subtitles,
  RotateCcw,
  RotateCw,
  Repeat,
} from "lucide-react";
import {
  AcousticPresetId,
  AmbientBgmId,
  ExportQualityKey,
  ShadowingMuteMode,
  SubtitleCue,
  VoiceSynthesisMode,
} from "../types/studio";
import { formatTimecode } from "../utils/audioEngine";
import { computeScaledCues } from "../utils/subtitleExporter";

export interface MasterDeckHandle {
  togglePlayPause: () => void;
  seekBy: (deltaSec: number) => void;
  seekTo: (timeSec: number, autoPlay?: boolean) => void;
}

interface MasterExportDeckProps {
  hasAudio: boolean;
  masterAudioUrl: string | null;
  masterDurationSec: number;
  waveformPeaks: number[];
  isProcessingDsp: boolean;
  fileName: string;
  onChangeFileName: (name: string) => void;
  exportQuality: ExportQualityKey;
  onChangeExportQuality: (q: ExportQualityKey) => void;
  globalSpeed: number;
  onChangeGlobalSpeed: (val: number) => void;
  globalPitch: number;
  onChangeGlobalPitch: (val: number) => void;
  pauseBetweenMs: number;
  onChangePauseBetweenMs: (val: number) => void;
  shadowingMute: ShadowingMuteMode;
  onChangeShadowingMute: (mode: ShadowingMuteMode) => void;
  acousticPreset: AcousticPresetId;
  onChangeAcousticPreset: (preset: AcousticPresetId) => void;
  bgmId: AmbientBgmId;
  onChangeBgmId: (id: AmbientBgmId) => void;
  bgmVolume: number;
  onChangeBgmVolume: (vol: number) => void;
  autoDucking: boolean;
  onChangeAutoDucking: (v: boolean) => void;
  customBgmName: string | null;
  onUploadCustomBgm: (file: File) => void;
  isExporting: boolean;
  savedJustNow: boolean;
  onSaveToHistory: () => void;
  onDownloadMaster: () => void;
  onDownloadSrt: () => void;
  hasSubtitles: boolean;
  cues?: SubtitleCue[];
  baseDurationSec?: number;
  voiceMode?: VoiceSynthesisMode;
  onPlaybackTimeUpdate?: (timeSec: number) => void;
  onPlayingChange?: (playing: boolean) => void;
}

interface AudioAnalyserGraph {
  audioEl: HTMLAudioElement;
  ctx: AudioContext;
  source: MediaElementAudioSourceNode;
  analyser: AnalyserNode;
  freqData: Uint8Array<ArrayBuffer>;
}

export const MasterExportDeck = forwardRef<MasterDeckHandle, MasterExportDeckProps>(
  (
    {
      hasAudio,
      masterAudioUrl,
      masterDurationSec,
      waveformPeaks,
      isProcessingDsp,
      fileName,
      onChangeFileName,
      exportQuality,
      onChangeExportQuality,
      isExporting,
      savedJustNow,
      onSaveToHistory,
      onDownloadMaster,
      onDownloadSrt,
      hasSubtitles,
      cues = [],
      baseDurationSec = 0,
      onPlaybackTimeUpdate,
      onPlayingChange,
    },
    ref
  ) => {
    const audioRef = useRef<HTMLAudioElement | null>(null);
    const audioGraphRef = useRef<AudioAnalyserGraph | null>(null);
    const waveContainerRef = useRef<HTMLDivElement | null>(null);
    const ribbonCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const isScrubbingRef = useRef(false);

    const lastPlaybackRef = useRef<{ time: number; duration: number; wasPlaying: boolean }>({
      time: 0,
      duration: 0,
      wasPlaying: false,
    });
    const pendingRestoreTimeRef = useRef<{ time: number; resume: boolean } | null>(null);

    const [isPlaying, setIsPlaying] = useState(false);
    const [isLooping, setIsLooping] = useState(false);
    const [currentTime, setCurrentTime] = useState(0);
    const [duration, setDuration] = useState(masterDurationSec);

    const ensureAudioAnalyser = (): AudioAnalyserGraph | null => {
      const audioEl = audioRef.current;
      if (!audioEl) return null;
      if (audioGraphRef.current && audioGraphRef.current.audioEl === audioEl) {
        if (audioGraphRef.current.ctx.state === "suspended") {
          audioGraphRef.current.ctx.resume().catch(() => {});
        }
        return audioGraphRef.current;
      }
      if (audioGraphRef.current) {
        audioGraphRef.current.ctx.close().catch(() => {});
        audioGraphRef.current = null;
      }
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return null;
        const ctx = new AudioCtx();
        const source = ctx.createMediaElementSource(audioEl);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.8;
        source.connect(analyser);
        analyser.connect(ctx.destination);
        const freqData = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
        const graph: AudioAnalyserGraph = { audioEl, ctx, source, analyser, freqData };
        audioGraphRef.current = graph;
        if (ctx.state === "suspended") {
          ctx.resume().catch(() => {});
        }
        return graph;
      } catch {
        return null;
      }
    };

    useEffect(() => {
      setDuration(masterDurationSec);
    }, [masterDurationSec]);

    useEffect(() => {
      onPlayingChange?.(isPlaying);
    }, [isPlaying, onPlayingChange]);

    useEffect(() => {
      if (audioRef.current) {
        audioRef.current.loop = isLooping;
      }
    }, [isLooping, masterAudioUrl]);

    useEffect(() => {
      const prev = lastPlaybackRef.current;
      const canPreservePosition =
        prev.time > 0.2 &&
        prev.duration > 0 &&
        masterDurationSec > 0 &&
        Math.abs(masterDurationSec - prev.duration) < 2.0;

      if (canPreservePosition) {
        pendingRestoreTimeRef.current = {
          time: Math.min(prev.time, Math.max(0, masterDurationSec - 0.1)),
          resume: prev.wasPlaying,
        };
        setCurrentTime(Math.min(prev.time, Math.max(0, masterDurationSec - 0.1)));
      } else {
        pendingRestoreTimeRef.current = null;
        setIsPlaying(false);
        setCurrentTime(0);
        if (audioRef.current) {
          audioRef.current.pause();
          audioRef.current.currentTime = 0;
        }
        lastPlaybackRef.current = { time: 0, duration: masterDurationSec, wasPlaying: false };
      }
    }, [masterAudioUrl]);

    useEffect(() => {
      return () => {
        if (audioGraphRef.current) {
          audioGraphRef.current.ctx.close().catch(() => {});
          audioGraphRef.current = null;
        }
      };
    }, []);

    const togglePlay = () => {
      const audio = audioRef.current;
      if (!audio || !masterAudioUrl) return;
      if (audio.paused) {
        ensureAudioAnalyser();
        audio.play().catch((e) => console.warn("Playback error:", e));
      } else {
        audio.pause();
      }
    };

    const seekByDelta = (deltaSec: number) => {
      const audio = audioRef.current;
      if (!audio || !hasAudio || duration <= 0) return;
      const nextSec = Math.max(0, Math.min(duration, audio.currentTime + deltaSec));
      audio.currentTime = nextSec;
      setCurrentTime(nextSec);
      onPlaybackTimeUpdate?.(nextSec);
    };

    const seekToExact = (timeSec: number, autoPlay = true) => {
      const audio = audioRef.current;
      if (!audio || !hasAudio || duration <= 0) return;
      const clamped = Math.max(0, Math.min(duration, timeSec));
      audio.currentTime = clamped;
      setCurrentTime(clamped);
      onPlaybackTimeUpdate?.(clamped);
      if (autoPlay && audio.paused) {
        ensureAudioAnalyser();
        audio.play().catch((e) => console.warn("Playback error:", e));
      }
    };

    useImperativeHandle(
      ref,
      () => ({
        togglePlayPause: togglePlay,
        seekBy: seekByDelta,
        seekTo: seekToExact,
      }),
      [hasAudio, duration, masterAudioUrl]
    );

    const seekFromClientX = (clientX: number) => {
      const audio = audioRef.current;
      const container = waveContainerRef.current;
      if (!audio || !container || !hasAudio || duration <= 0) return;
      const rect = container.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
      const targetSec = ratio * duration;
      audio.currentTime = targetSec;
      setCurrentTime(targetSec);
      onPlaybackTimeUpdate?.(targetSec);
    };

    const progressRatio = duration > 0 ? Math.min(1, currentTime / duration) : 0;
    const scaledCues = useMemo(
      () => computeScaledCues(cues, baseDurationSec, duration || masterDurationSec),
      [cues, baseDurationSec, duration, masterDurationSec]
    );

    // Pick up to 4 evenly-spaced milestone pearl markers along the timeline (prioritizing SFX & character turns)
    const timelineNodes = useMemo(() => {
      if (!hasAudio || duration <= 0 || scaledCues.length === 0) return [];
      const picks: { id: string; ratio: number; timeSec: number; label: string }[] = [];
      const sfxOrTurns = scaledCues.filter((c) => !c.muted);
      const step = Math.max(1, Math.floor(sfxOrTurns.length / 4));
      for (let i = 0; i < sfxOrTurns.length && picks.length < 4; i += step) {
        const c = sfxOrTurns[i];
        const ratio = Math.max(0.06, Math.min(0.94, c.startSec / Math.max(0.1, duration)));
        const tagText = c.isSfx ? c.text.replace(/[[\]]/g, "") : c.speakerName;
        picks.push({
          id: `${c.index}-${c.startSec}`,
          ratio,
          timeSec: c.startSec,
          label: `${formatTimecode(c.startSec)} [${tagText}]`,
        });
      }
      return picks;
    }, [hasAudio, duration, scaledCues]);

    // Bioluminescent Dual-Ribbon Sine Wave Canvas (matching bottom horizon of reference image)
    useEffect(() => {
      const canvas = ribbonCanvasRef.current;
      if (!canvas) return;

      const reducedMotion =
        typeof window !== "undefined" &&
        window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;

      let rafId = 0;
      let disposed = false;

      const syncSize = () => {
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const rect = canvas.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          const w = Math.round(rect.width * dpr);
          const h = Math.round(rect.height * dpr);
          if (canvas.width !== w || canvas.height !== h) {
            canvas.width = w;
            canvas.height = h;
          }
        }
      };

      syncSize();
      const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(syncSize) : null;
      ro?.observe(canvas);

      const drawRibbonWave = (nowMs: number) => {
        if (disposed) return;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        const w = canvas.width;
        const h = canvas.height;
        if (w <= 0 || h <= 0) {
          if (!reducedMotion) rafId = requestAnimationFrame(drawRibbonWave);
          return;
        }

        ctx.clearRect(0, 0, w, h);
        const midY = h * 0.54;
        const t = reducedMotion ? 0 : nowMs * 0.0018;

        let freqBins: Uint8Array | null = null;
        if (isPlaying && audioGraphRef.current) {
          audioGraphRef.current.analyser.getByteFrequencyData(audioGraphRef.current.freqData);
          freqBins = audioGraphRef.current.freqData;
        }

        const liveRatio =
          duration > 0 && audioRef.current
            ? Math.min(1, audioRef.current.currentTime / duration)
            : progressRatio;

        // Center horizon guide line
        ctx.strokeStyle = "rgba(186, 230, 253, 0.25)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, midY);
        ctx.lineTo(w, midY);
        ctx.stroke();

        const sampleAmp = (xRatio: number, harmonicPhase: number) => {
          let peak = 0.28;
          if (waveformPeaks.length > 0) {
            const idx = Math.min(
              waveformPeaks.length - 1,
              Math.floor(xRatio * waveformPeaks.length)
            );
            peak = Math.max(0.14, waveformPeaks[idx] ?? 0.28);
          } else {
            peak =
              0.24 +
              0.22 * Math.abs(Math.sin(xRatio * Math.PI * 5 + t * 0.5)) +
              0.12 * Math.abs(Math.cos(xRatio * Math.PI * 9 - t * 0.35));
          }
          if (isPlaying && freqBins && freqBins.length > 0) {
            const bIdx = Math.min(freqBins.length - 1, Math.floor(xRatio * freqBins.length * 0.6));
            const liveEnergy = freqBins[bIdx] / 255;
            peak = Math.min(1, peak * 0.65 + liveEnergy * 0.55);
          }
          const envelope = Math.sin(xRatio * Math.PI); // taper nicely at left/right edges
          const wave = Math.sin(xRatio * Math.PI * 7.5 + harmonicPhase + t * 1.15);
          return peak * (0.35 + 0.65 * envelope) * wave * (h * 0.42);
        };

        // Draw 2 glowing ribbon waves (Aqua + Lavender) + subtle inner filament
        const ribbons = [
          { phase: 0, colorA: "#67e8f9", colorB: "#a5f3fc", width: 2.2, alpha: 0.92 },
          { phase: Math.PI * 0.85, colorA: "#c4b5fd", colorB: "#e9d5ff", width: 1.9, alpha: 0.85 },
          { phase: Math.PI * 1.45, colorA: "#ffffff", colorB: "#bae6fd", width: 1.0, alpha: 0.45 },
        ];

        const steps = 160;
        for (const r of ribbons) {
          const grad = ctx.createLinearGradient(0, 0, w, 0);
          grad.addColorStop(0, "rgba(103,232,249,0.12)");
          grad.addColorStop(0.2, r.colorA);
          grad.addColorStop(0.5, r.colorB);
          grad.addColorStop(0.8, r.colorA);
          grad.addColorStop(1, "rgba(196,181,253,0.12)");

          ctx.save();
          ctx.globalAlpha = r.alpha;
          ctx.strokeStyle = grad;
          ctx.lineWidth = r.width;
          ctx.shadowColor = r.colorA;
          ctx.shadowBlur = 10;
          ctx.beginPath();
          for (let s = 0; s <= steps; s++) {
            const xr = s / steps;
            const x = xr * w;
            const y = midY + sampleAmp(xr, r.phase);
            if (s === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();
          ctx.restore();
        }

        // Playhead glow line when audio exists
        if (hasAudio) {
          const headX = Math.max(2, Math.min(w - 2, liveRatio * w));
          const pGrad = ctx.createLinearGradient(0, 0, 0, h);
          pGrad.addColorStop(0, "rgba(255,255,255,0.2)");
          pGrad.addColorStop(0.5, "#ffffff");
          pGrad.addColorStop(1, "rgba(103,232,249,0.2)");
          ctx.strokeStyle = pGrad;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(headX, 4);
          ctx.lineTo(headX, h - 4);
          ctx.stroke();
        }

        if (!reducedMotion && (isPlaying || !hasAudio)) {
          rafId = requestAnimationFrame(drawRibbonWave);
        }
      };

      drawRibbonWave(performance.now());
      if (!reducedMotion && (isPlaying || !hasAudio)) {
        rafId = requestAnimationFrame(drawRibbonWave);
      }

      return () => {
        disposed = true;
        cancelAnimationFrame(rafId);
        ro?.disconnect();
      };
    }, [hasAudio, isPlaying, waveformPeaks, progressRatio, duration]);

    const extLabel = exportQuality === "wav_lossless" ? "WAV 24k" : "MP3";

    return (
      <section
        aria-label="Sóng âm cầu vồng thủy triều và Xuất bản thu"
        className="relative px-2 sm:px-4 pt-2 pb-3 bg-gradient-to-t from-[#051828]/92 via-[#072136]/70 to-transparent border-t border-[rgba(165,243,252,0.2)] backdrop-blur-md"
      >
        {/* Hidden HTML Audio Element */}
        {masterAudioUrl && (
          <audio
            ref={audioRef}
            src={masterAudioUrl}
            onPlay={() => {
              ensureAudioAnalyser();
              setIsPlaying(true);
              lastPlaybackRef.current.wasPlaying = true;
            }}
            onPause={() => {
              setIsPlaying(false);
              lastPlaybackRef.current.wasPlaying = false;
            }}
            onEnded={() => {
              setIsPlaying(false);
              setCurrentTime(0);
              lastPlaybackRef.current = { time: 0, duration, wasPlaying: false };
              onPlaybackTimeUpdate?.(0);
            }}
            onLoadedMetadata={(e) => {
              const el = e.currentTarget;
              el.loop = isLooping;
              const d = el.duration;
              if (Number.isFinite(d) && d > 0) {
                setDuration(d);
                lastPlaybackRef.current.duration = d;
              }
              const restore = pendingRestoreTimeRef.current;
              if (restore) {
                pendingRestoreTimeRef.current = null;
                const safeT = Math.min(
                  restore.time,
                  Math.max(0, (Number.isFinite(d) && d > 0 ? d : duration) - 0.1)
                );
                el.currentTime = safeT;
                setCurrentTime(safeT);
                lastPlaybackRef.current.time = safeT;
                if (restore.resume) {
                  ensureAudioAnalyser();
                  el.play().catch(() => setIsPlaying(false));
                }
              }
            }}
            onTimeUpdate={(e) => {
              const t = e.currentTarget.currentTime;
              setCurrentTime(t);
              lastPlaybackRef.current.time = t;
              onPlaybackTimeUpdate?.(t);
            }}
          />
        )}

        {/* LUMINOUS DUAL-RIBBON WAVEFORM + PEARL TIMELINE MARKERS */}
        <div
          ref={waveContainerRef}
          onPointerDown={(e) => {
            if ((e.target as HTMLElement).closest("button")) return;
            if (!hasAudio) return;
            isScrubbingRef.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
            seekFromClientX(e.clientX);
          }}
          onPointerMove={(e) => {
            if (!isScrubbingRef.current) return;
            seekFromClientX(e.clientX);
          }}
          onPointerUp={(e) => {
            if (isScrubbingRef.current) {
              isScrubbingRef.current = false;
              try {
                e.currentTarget.releasePointerCapture(e.pointerId);
              } catch {
                // ignore
              }
            }
          }}
          onPointerCancel={() => {
            isScrubbingRef.current = false;
          }}
          role="slider"
          aria-label="Thanh tua sóng âm thanh"
          aria-valuemin={0}
          aria-valuemax={Math.round(duration)}
          aria-valuenow={Math.round(currentTime)}
          tabIndex={0}
          className={`relative max-w-[1440px] mx-auto h-[68px] select-none touch-none ${
            hasAudio ? "cursor-pointer" : "opacity-80"
          }`}
        >
          <canvas ref={ribbonCanvasRef} className="w-full h-full block" />

          {/* Interactive Pearl Cue Markers along the ribbon wave */}
          {timelineNodes.map((node) => (
            <button
              key={node.id}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                seekToExact(node.timeSec, true);
              }}
              style={{ left: `${node.ratio * 100}%` }}
              className="absolute top-1.5 -translate-x-1/2 flex flex-col items-center gap-1 group cursor-pointer"
              title={`Tua đến ${node.label}`}
            >
              <span className="px-2 py-0.5 rounded bg-[#0b2b42]/85 border border-[rgba(165,243,252,0.32)] text-[10px] font-mono text-[#e0f2fe] group-hover:border-[#67e8f9] whitespace-nowrap">
                {node.label}
              </span>
              <span className="w-3 h-3 rounded-full bg-[radial-gradient(circle_at_35%_30%,#fff_0%,#dff7ff_55%,#67e8f9_100%)] border border-white/90 shadow-[0_0_12px_#67e8f9]" />
            </button>
          ))}
        </div>

        {/* BOTTOM TRANSPORT & EXPORT BAR */}
        <div className="max-w-[1440px] mx-auto pt-1.5 flex flex-wrap items-center justify-between gap-2.5">
          {/* Left: Loop + Compact filename */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsLooping((v) => !v)}
              aria-pressed={isLooping}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-mono transition-colors cursor-pointer ${
                isLooping
                  ? "bg-[#67e8f9]/22 border-[#67e8f9] text-[#f4fbff]"
                  : "bg-[#09253b]/80 border-[rgba(165,243,252,0.28)] text-[#bfe3f2] hover:text-white"
              }`}
            >
              <Repeat className="w-3 h-3" />
              Lặp
            </button>

            <input
              type="text"
              aria-label="Tên tệp âm thanh xuất ra"
              value={fileName}
              onChange={(e) => onChangeFileName(e.target.value)}
              placeholder="ten-ban-thu"
              className="w-32 sm:w-44 px-3 py-1 rounded-full bg-[#09253b]/80 border border-[rgba(165,243,252,0.28)] text-[11px] font-mono text-[#f4fbff] placeholder:text-[#8bbad0] focus:outline-none focus:border-[#67e8f9]"
            />
          </div>

          {/* Center: -5s | Luminous PLAY (00:00 / 00:00) | +5s */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!hasAudio || isProcessingDsp}
              onClick={() => seekByDelta(-5)}
              aria-label="Lùi 5 giây"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-[#09253b]/85 hover:bg-[#103857] border border-[rgba(165,243,252,0.3)] text-[11px] font-mono text-[#e0f2fe] cursor-pointer disabled:opacity-45"
            >
              <RotateCcw className="w-3 h-3" />
              5s
            </button>

            <button
              type="button"
              disabled={!hasAudio || isProcessingDsp}
              onClick={togglePlay}
              className="inline-flex items-center gap-2 px-5 py-1.5 rounded-full bg-gradient-to-r from-[#0e3957]/95 via-[#144b70]/95 to-[#164266]/95 hover:brightness-115 border border-[#a5f3fc]/60 shadow-[0_0_20px_rgba(103,232,249,0.35)] text-xs font-mono font-semibold text-[#f4fbff] cursor-pointer disabled:opacity-50 whitespace-nowrap tabular-nums"
            >
              {isProcessingDsp ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#67e8f9]" />
                  <span>Đang xử lý DSP...</span>
                </>
              ) : isPlaying ? (
                <>
                  <Pause className="w-3.5 h-3.5 text-[#67e8f9] fill-current" />
                  <span>
                    TẠM DỪNG ({formatTimecode(currentTime)} / {formatTimecode(duration)})
                  </span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 text-[#67e8f9] fill-current" />
                  <span>
                    PHÁT ({formatTimecode(currentTime)} / {formatTimecode(duration)})
                  </span>
                </>
              )}
            </button>

            <button
              type="button"
              disabled={!hasAudio || isProcessingDsp}
              onClick={() => seekByDelta(5)}
              aria-label="Tới 5 giây"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-[#09253b]/85 hover:bg-[#103857] border border-[rgba(165,243,252,0.3)] text-[11px] font-mono text-[#e0f2fe] cursor-pointer disabled:opacity-45"
            >
              5s
              <RotateCw className="w-3 h-3" />
            </button>
          </div>

          {/* Right: Quality + Save + SRT + Export */}
          <div className="flex flex-wrap items-center gap-1.5">
            <select
              aria-label="Chọn định dạng xuất file"
              value={exportQuality}
              onChange={(e) => onChangeExportQuality(e.target.value as ExportQualityKey)}
              className="px-2.5 py-1 rounded-full bg-[#09253b]/85 border border-[rgba(165,243,252,0.3)] text-[11px] text-[#f4fbff] focus:outline-none focus:border-[#67e8f9] cursor-pointer"
            >
              <option value="mp3_320" className="bg-[#0a263c]">
                MP3 320k
              </option>
              <option value="mp3_192" className="bg-[#0a263c]">
                MP3 192k
              </option>
              <option value="wav_lossless" className="bg-[#0a263c]">
                WAV 24kHz
              </option>
            </select>

            <button
              type="button"
              disabled={!hasAudio || isProcessingDsp}
              onClick={onSaveToHistory}
              className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#09253b]/85 hover:bg-[#103857] border border-[rgba(165,243,252,0.3)] text-[11px] font-medium text-[#f4fbff] whitespace-nowrap cursor-pointer disabled:opacity-45"
            >
              {savedJustNow ? (
                <>
                  <Check className="w-3 h-3 text-[#67e8f9]" />
                  Đã lưu
                </>
              ) : (
                <>
                  <Save className="w-3 h-3 text-[#a5f3fc]" />
                  Lưu
                </>
              )}
            </button>

            <button
              type="button"
              disabled={!hasSubtitles}
              onClick={onDownloadSrt}
              className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#09253b]/85 hover:bg-[#103857] border border-[rgba(165,243,252,0.3)] text-[11px] font-medium text-[#f4fbff] whitespace-nowrap cursor-pointer disabled:opacity-45"
            >
              <Subtitles className="w-3 h-3 text-[#c4b5fd]" />
              SRT
            </button>

            <button
              type="button"
              disabled={!hasAudio || isExporting || isProcessingDsp}
              onClick={onDownloadMaster}
              className="siren-btn-primary inline-flex items-center gap-1 px-3.5 py-1 text-[11px] whitespace-nowrap cursor-pointer disabled:opacity-45"
            >
              {isExporting ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <Download className="w-3 h-3" />
              )}
              Xuất {extLabel}
            </button>
          </div>
        </div>
      </section>
    );
  }
);

MasterExportDeck.displayName = "MasterExportDeck";
