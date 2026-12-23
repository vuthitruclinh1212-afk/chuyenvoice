import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import {
  Play,
  Pause,
  Download,
  Save,
  Check,
  Loader2,
  Subtitles,
  Wand2,
  Waves,
  Upload,
} from "lucide-react";
import {
  ACOUSTIC_CATEGORY_LABELS,
  ACOUSTIC_PRESETS,
  AcousticPresetCategory,
  AcousticPresetId,
  AmbientBgmId,
  ExportQualityKey,
  ShadowingMuteMode,
  SubtitleCue,
  VoiceSynthesisMode,
} from "../types/studio";
import { AMBIENT_BGM_LIBRARY, getBuiltinBgmWavBuffer } from "../utils/ambientSfxEngine";
import { formatTimecode } from "../utils/audioEngine";
import { computeScaledCues } from "../utils/subtitleExporter";
import { BronzeFiligreeCorners } from "./SirenChrome";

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
}

const SHADOWING_STEPS: { value: number; mode: ShadowingMuteMode; label: string }[] = [
  { value: 0, mode: "off", label: "Tắt" },
  { value: 1, mode: "mute_male", label: "Tắt Nam" },
  { value: 2, mode: "mute_female", label: "Tắt Nữ" },
];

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
      globalSpeed,
      onChangeGlobalSpeed,
      globalPitch,
      onChangeGlobalPitch,
      pauseBetweenMs,
      onChangePauseBetweenMs,
      shadowingMute,
      onChangeShadowingMute,
      acousticPreset,
      onChangeAcousticPreset,
      bgmId,
      onChangeBgmId,
      bgmVolume,
      onChangeBgmVolume,
      autoDucking,
      onChangeAutoDucking,
      customBgmName,
      onUploadCustomBgm,
      isExporting,
      savedJustNow,
      onSaveToHistory,
      onDownloadMaster,
      onDownloadSrt,
      hasSubtitles,
      cues = [],
      baseDurationSec = 0,
      voiceMode = "auto_multi",
      onPlaybackTimeUpdate,
    },
    ref
  ) => {
    const audioRef = useRef<HTMLAudioElement | null>(null);
    const bgmFileInputRef = useRef<HTMLInputElement | null>(null);
    const lastPlaybackRef = useRef<{ time: number; duration: number; wasPlaying: boolean }>({
      time: 0,
      duration: 0,
      wasPlaying: false,
    });
    const pendingRestoreTimeRef = useRef<{ time: number; resume: boolean } | null>(null);
    const [isPlaying, setIsPlaying] = useState(false);
    const [currentTime, setCurrentTime] = useState(0);
    const [duration, setDuration] = useState(masterDurationSec);
    const [isPreviewingBgm, setIsPreviewingBgm] = useState(false);
    const bgmPreviewAudioRef = useRef<HTMLAudioElement | null>(null);
    const bgmPreviewUrlRef = useRef<string | null>(null);

    const stopBgmPreview = () => {
      if (bgmPreviewAudioRef.current) {
        bgmPreviewAudioRef.current.pause();
        bgmPreviewAudioRef.current.src = "";
        bgmPreviewAudioRef.current = null;
      }
      if (bgmPreviewUrlRef.current) {
        URL.revokeObjectURL(bgmPreviewUrlRef.current);
        bgmPreviewUrlRef.current = null;
      }
      setIsPreviewingBgm(false);
    };

    const toggleBgmPreview = () => {
      if (bgmId === "none" || bgmId === "custom") return;
      if (isPreviewingBgm) {
        stopBgmPreview();
        return;
      }
      stopBgmPreview();
      const wav = getBuiltinBgmWavBuffer(bgmId, 24000);
      const blob = new Blob([wav], { type: "audio/wav" });
      const url = URL.createObjectURL(blob);
      bgmPreviewUrlRef.current = url;
      const audio = new Audio(url);
      audio.loop = true;
      audio.volume = Math.min(1, Math.max(0.2, bgmVolume * 2.2));
      bgmPreviewAudioRef.current = audio;
      audio.onended = () => stopBgmPreview();
      audio.play().then(() => setIsPreviewingBgm(true)).catch(() => stopBgmPreview());
    };

    useEffect(() => {
      return () => stopBgmPreview();
    }, [bgmId]);

  useEffect(() => {
    setDuration(masterDurationSec);
  }, [masterDurationSec]);

  useEffect(() => {
    const prev = lastPlaybackRef.current;
    // Preserve playhead position seamlessly when user toggles Luyện nói / Pitch / Acoustic Preset on same track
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

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio || !masterAudioUrl) return;
    if (audio.paused) {
      audio.play().catch((e) => console.warn("Playback error:", e));
    } else {
      audio.pause();
    }
  };

  useImperativeHandle(
    ref,
    () => ({
      togglePlayPause: togglePlay,
      seekBy: (deltaSec: number) => {
        const audio = audioRef.current;
        if (!audio || !hasAudio || duration <= 0) return;
        const nextSec = Math.max(0, Math.min(duration, audio.currentTime + deltaSec));
        audio.currentTime = nextSec;
        setCurrentTime(nextSec);
        onPlaybackTimeUpdate?.(nextSec);
      },
      seekTo: (timeSec: number, autoPlay = true) => {
        const audio = audioRef.current;
        if (!audio || !hasAudio || duration <= 0) return;
        const clamped = Math.max(0, Math.min(duration, timeSec));
        audio.currentTime = clamped;
        setCurrentTime(clamped);
        onPlaybackTimeUpdate?.(clamped);
        if (autoPlay && audio.paused) {
          audio.play().catch((e) => console.warn("Playback error:", e));
        }
      },
    }),
    [hasAudio, duration, masterAudioUrl]
  );

  const handleSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    const audio = audioRef.current;
    if (!audio || !hasAudio || duration <= 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const targetSec = ratio * duration;
    audio.currentTime = targetSec;
    setCurrentTime(targetSec);
    onPlaybackTimeUpdate?.(targetSec);
  };

  const progressRatio = duration > 0 ? Math.min(1, currentTime / duration) : 0;

  // Placeholder subtle uniform waveform before first synthesis
  const displayPeaks =
    waveformPeaks.length > 0
      ? waveformPeaks
      : Array.from({ length: 84 }, (_, i) => {
          const wave = Math.abs(Math.sin(i * 0.34)) * 0.5 + Math.abs(Math.cos(i * 0.19)) * 0.25;
          return Math.max(0.1, Math.min(0.85, wave));
        });

  const scaledCues = computeScaledCues(cues, baseDurationSec, duration || masterDurationSec);
  const distinctRoles = new Set(
    scaledCues.map((c) => (c.isTitle ? "title" : c.characterKey === "narrator" ? "narrator" : c.gender))
  );
  const isSingleRoleTrack = voiceMode === "single" || distinctRoles.size <= 1;

  const resolveBarColor = (posRatio: number, isPlayed: boolean): string => {
    if (!hasAudio || scaledCues.length === 0) {
      return isPlayed ? "#38BDF8" : "rgba(56, 189, 248, 0.38)";
    }

    // Single-voice / single-role script => 1 clean unified color across the whole waveform
    if (isSingleRoleTrack) {
      const onlyCue = scaledCues[0];
      if (onlyCue?.gender === "female" && onlyCue.characterKey !== "narrator") {
        return isPlayed ? "#C084FC" : "rgba(168, 85, 247, 0.42)";
      }
      if (onlyCue?.characterKey !== "narrator" && !onlyCue?.isTitle) {
        return isPlayed ? "#00FFB2" : "rgba(16, 185, 129, 0.42)";
      }
      return isPlayed ? "#38BDF8" : "rgba(56, 189, 248, 0.42)";
    }

    // Multi-role script => map each bar truthfully to the real speaker at that timestamp
    const barTime = posRatio * Math.max(0.1, duration || masterDurationSec);
    const activeCue = scaledCues.find((c) => barTime >= c.startSec && barTime <= c.endSec);
    if (!activeCue) {
      return isPlayed ? "#38BDF8" : "rgba(56, 189, 248, 0.32)";
    }
    const isCueMuted =
      !activeCue.isTitle &&
      ((shadowingMute === "mute_male" && activeCue.gender === "male") ||
        (shadowingMute === "mute_female" && activeCue.gender === "female"));

    if (isCueMuted) {
      return isPlayed ? "rgba(148, 163, 184, 0.35)" : "rgba(71, 85, 105, 0.25)";
    }

    if (activeCue.isTitle) {
      return isPlayed ? "#FBBF24" : "rgba(251, 191, 36, 0.45)";
    }
    if (activeCue.characterKey === "narrator") {
      return isPlayed ? "#38BDF8" : "rgba(56, 189, 248, 0.45)";
    }
    if (activeCue.gender === "female") {
      return isPlayed ? "#C084FC" : "rgba(168, 85, 247, 0.45)";
    }
    return isPlayed ? "#00FFB2" : "rgba(16, 185, 129, 0.45)";
  };

  const shadowingSliderVal =
    shadowingMute === "mute_male" ? 1 : shadowingMute === "mute_female" ? 2 : 0;
  const shadowingLabel =
    SHADOWING_STEPS.find((s) => s.mode === shadowingMute)?.label || "Tắt";

  const extLabel = exportQuality === "wav_lossless" ? ".WAV" : ".MP3";

  return (
    <section className="relative siren-bronze-panel rounded-2xl px-4 sm:px-6 pt-7 pb-5 mt-2">
      <BronzeFiligreeCorners />

      {/* Ornate Arched Top Plaque straddling the bronze border (exact match to mockup) */}
      <div className="absolute -top-4 left-1/2 -translate-x-1/2 z-20">
        <div className="px-6 py-1 rounded-full bg-gradient-to-b from-[#172834] to-[#0A1722] border border-[#D4AF37]/65 shadow-[0_4px_18px_rgba(0,0,0,0.6)]">
          <span className="font-crest text-xs sm:text-[13px] font-semibold tracking-[0.14em] text-[#F5E7C8] uppercase whitespace-nowrap">
            Bàn Trộn Âm Thanh Master
          </span>
        </div>
      </div>

      {/* Hidden HTML Audio Element */}
      {masterAudioUrl && (
        <audio
          ref={audioRef}
          src={masterAudioUrl}
          onPlay={() => {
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
            const d = el.duration;
            if (Number.isFinite(d) && d > 0) {
              setDuration(d);
              lastPlaybackRef.current.duration = d;
            }
            const restore = pendingRestoreTimeRef.current;
            if (restore) {
              pendingRestoreTimeRef.current = null;
              const safeT = Math.min(restore.time, Math.max(0, (Number.isFinite(d) && d > 0 ? d : duration) - 0.1));
              el.currentTime = safeT;
              setCurrentTime(safeT);
              lastPlaybackRef.current.time = safeT;
              if (restore.resume) {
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

      <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
        {/* Left: Glowing Siren Play Orb + Tabular Timecode */}
        <div className="lg:col-span-2 flex lg:flex-col items-center justify-center gap-3">
          <button
            type="button"
            disabled={!hasAudio || isProcessingDsp}
            onClick={togglePlay}
            aria-label={isPlaying ? "Tạm dừng" : "Phát bản thu"}
            className="siren-play-orb relative w-16 h-16 rounded-full flex items-center justify-center text-cyan-100 transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
          >
            {/* Outer subtle bioluminescent ring */}
            <span
              className={`pointer-events-none absolute -inset-1.5 rounded-full border border-cyan-400/25 ${
                isPlaying ? "animate-pulse border-emerald-400/55" : ""
              }`}
            />
            {isProcessingDsp ? (
              <Loader2 className="w-6 h-6 animate-spin text-cyan-200" />
            ) : isPlaying ? (
              <Pause className="w-6 h-6 fill-current" />
            ) : (
              <Play className="w-6 h-6 fill-current ml-0.5" />
            )}
          </button>

          <div className="text-center">
            <div className="font-mono text-xs sm:text-[13px] text-cyan-100 tabular-nums">
              <span>{formatTimecode(currentTime)}</span>
              <span className="text-slate-500"> / {formatTimecode(duration)}</span>
            </div>
            {isProcessingDsp && (
              <div className="text-[10px] text-emerald-300 mt-0.5">Đang xử lý DSP...</div>
            )}
          </div>
        </div>

        {/* Center: Interactive Data-Driven Waveform + 4 DSP Sliders + Acoustic Presets */}
        <div className="lg:col-span-7 space-y-3.5">
          {/* Interactive Symmetric Waveform Scrubber */}
          <div
            onClick={handleSeek}
            role="slider"
            aria-label="Thanh tua sóng âm thanh"
            aria-valuemin={0}
            aria-valuemax={Math.round(duration)}
            aria-valuenow={Math.round(currentTime)}
            tabIndex={0}
            className={`relative h-16 rounded-xl bg-[#05101A]/90 border border-cyan-500/25 px-3 flex items-center overflow-hidden select-none ${
              hasAudio ? "cursor-pointer hover:border-cyan-400/45" : "opacity-60"
            }`}
          >
            {/* Center axis line */}
            <div className="absolute left-0 right-0 top-1/2 h-px bg-cyan-400/15" />

            {/* Symmetric spectrum bars colored truthfully by active speaker */}
            <div className="w-full h-12 flex items-center justify-between gap-[2px]">
              {displayPeaks.map((peak, i) => {
                const posRatio = i / Math.max(1, displayPeaks.length - 1);
                const isPlayed = hasAudio && posRatio <= progressRatio;
                const barColor = resolveBarColor(posRatio, isPlayed);

                const heightPct = Math.max(12, Math.round(peak * 100));
                return (
                  <span
                    key={i}
                    style={{
                      height: `${heightPct}%`,
                      backgroundColor: barColor,
                      boxShadow: isPlayed ? `0 0 8px ${barColor}` : undefined,
                    }}
                    className="flex-1 rounded-full transition-colors duration-75"
                  />
                );
              })}
            </div>

            {/* Luminous Playhead Cursor */}
            {hasAudio && (
              <div
                style={{ left: `${progressRatio * 100}%` }}
                className="pointer-events-none absolute top-0 bottom-0 w-[2px] bg-white shadow-[0_0_12px_#00FFB2]"
              />
            )}
          </div>

          {/* 4 DSP Controls in 4-column ergonomic grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {/* 1. Speed */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-300">Tốc độ:</span>
                <span className="font-mono font-semibold text-cyan-200 tabular-nums">
                  {globalSpeed.toFixed(2)}x
                </span>
              </div>
              <input
                type="range"
                min={0.5}
                max={2.0}
                step={0.05}
                value={globalSpeed}
                onChange={(e) => onChangeGlobalSpeed(parseFloat(e.target.value))}
                className="siren-slider w-full"
              />
            </div>

            {/* 2. Pitch */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-300">Cao độ:</span>
                <span className="font-mono font-semibold text-cyan-200 tabular-nums">
                  {globalPitch > 0 ? `+${globalPitch}` : globalPitch} st
                </span>
              </div>
              <input
                type="range"
                min={-6}
                max={6}
                step={1}
                value={globalPitch}
                onChange={(e) => onChangeGlobalPitch(parseInt(e.target.value, 10))}
                className="siren-slider w-full"
              />
            </div>

            {/* 3. Pause between sentences (fully wired to Web Worker DSP!) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-300 truncate">Nghỉ giữa câu:</span>
                <span className="font-mono font-semibold text-cyan-200 tabular-nums">
                  {pauseBetweenMs === 0 ? "Tự nhiên" : `+${pauseBetweenMs}ms`}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1200}
                step={50}
                value={pauseBetweenMs}
                onChange={(e) => onChangePauseBetweenMs(parseInt(e.target.value, 10))}
                className="siren-slider w-full"
              />
            </div>

            {/* 4. Shadowing Mute Mode */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-300 truncate">Luyện nói:</span>
                <span
                  className={`font-mono font-semibold tabular-nums ${
                    shadowingMute === "off" ? "text-slate-300" : "text-amber-300"
                  }`}
                >
                  {shadowingLabel}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={2}
                step={1}
                value={shadowingSliderVal}
                onChange={(e) => {
                  const v = parseInt(e.target.value, 10);
                  onChangeShadowingMute(SHADOWING_STEPS[v]?.mode || "off");
                }}
                title="Tự do tắt tiếng vai Nam hoặc vai Nữ trực tiếp trên bản thu có sẵn (0 Token · không cần tạo lại)"
                className="siren-slider w-full"
              />
            </div>
          </div>

          {/* 0-Token Web Audio Acoustic Studio Preset Selector (14 Themes) */}
          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            <span className="inline-flex items-center gap-1 text-[11px] text-slate-400 shrink-0">
              <Wand2 className="w-3 h-3 text-emerald-300" />
              Chủ đề âm học ({ACOUSTIC_PRESETS.length}):
            </span>

            <select
              aria-label="Chọn chủ đề âm học bàn trộn Master"
              value={acousticPreset}
              onChange={(e) => onChangeAcousticPreset(e.target.value as AcousticPresetId)}
              className="px-2.5 py-1 rounded-lg bg-[#061522] border border-emerald-400/40 text-[11px] font-semibold text-emerald-100 focus:outline-none focus:border-emerald-300 cursor-pointer"
            >
              {(["studio", "space", "fx"] as AcousticPresetCategory[]).map((cat) => (
                <optgroup key={cat} label={ACOUSTIC_CATEGORY_LABELS[cat]} className="bg-[#081622] text-slate-300">
                  {ACOUSTIC_PRESETS.filter((p) => p.category === cat).map((preset) => (
                    <option key={preset.id} value={preset.id} className="bg-[#081622] text-slate-100">
                      {preset.name} ({preset.shortLabel})
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>

            <span className="text-[11px] text-slate-400 truncate max-w-[340px]" title={ACOUSTIC_PRESETS.find((p) => p.id === acousticPreset)?.description}>
              {ACOUSTIC_PRESETS.find((p) => p.id === acousticPreset)?.description}
            </span>
          </div>

          {/* 0-Token Ambient/BGM Mixer + Sidechain Auto-Ducking */}
          <div className="flex flex-wrap items-center gap-3 pt-1.5 border-t border-cyan-500/15 text-[11px]">
            <span className="inline-flex items-center gap-1 text-slate-300 shrink-0">
              <Waves className="w-3.5 h-3.5 text-cyan-300" />
              Nhạc nền (0 Token):
            </span>

            <select
              aria-label="Chọn nhạc nền hoặc âm thanh môi trường"
              value={bgmId}
              onChange={(e) => {
                const next = e.target.value as AmbientBgmId;
                onChangeBgmId(next);
                if (next === "custom" && !customBgmName) {
                  bgmFileInputRef.current?.click();
                }
              }}
              className="px-2.5 py-1 rounded-lg bg-[#061522] border border-cyan-500/35 text-[11px] font-semibold text-cyan-100 focus:outline-none cursor-pointer max-w-[260px]"
            >
              <option value="none" className="bg-[#081622] text-slate-100">
                Không nhạc nền
              </option>
              <optgroup label="Âm nhạc & Nhịp điệu" className="bg-[#081622] text-emerald-300">
                {AMBIENT_BGM_LIBRARY.filter((b) => b.category === "music").map((b) => (
                  <option key={b.id} value={b.id} className="bg-[#081622] text-slate-100">
                    {b.label}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Thiên nhiên & Thời tiết" className="bg-[#081622] text-cyan-300">
                {AMBIENT_BGM_LIBRARY.filter((b) => b.category === "nature").map((b) => (
                  <option key={b.id} value={b.id} className="bg-[#081622] text-slate-100">
                    {b.label}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Tập trung & Đời sống" className="bg-[#081622] text-amber-300">
                {AMBIENT_BGM_LIBRARY.filter((b) => b.category === "focus").map((b) => (
                  <option key={b.id} value={b.id} className="bg-[#081622] text-slate-100">
                    {b.label}
                  </option>
                ))}
              </optgroup>
              <option value="custom" className="bg-[#081622] text-slate-100">
                Tải file âm thanh riêng...
              </option>
            </select>

            {bgmId !== "none" && bgmId !== "custom" && (
              <button
                type="button"
                onClick={toggleBgmPreview}
                title={AMBIENT_BGM_LIBRARY.find((b) => b.id === bgmId)?.description}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                  isPreviewingBgm
                    ? "bg-emerald-500/25 border-emerald-400/60 text-emerald-100"
                    : "bg-[#081D2C] hover:bg-[#0E2C42] border-cyan-500/35 text-cyan-200"
                }`}
              >
                {isPreviewingBgm ? (
                  <>
                    <Pause className="w-3 h-3" />
                    Dừng thử
                  </>
                ) : (
                  <>
                    <Play className="w-3 h-3" />
                    Nghe thử
                  </>
                )}
              </button>
            )}

            <input
              ref={bgmFileInputRef}
              type="file"
              accept="audio/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onUploadCustomBgm(f);
                e.target.value = "";
              }}
            />

            <button
              type="button"
              onClick={() => bgmFileInputRef.current?.click()}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#081D2C] hover:bg-[#0E2C42] border border-slate-600/70 text-[11px] font-medium text-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Upload className="w-3 h-3 text-emerald-300" />
              {customBgmName ? customBgmName.slice(0, 18) : "Chèn file nhạc"}
            </button>

            {bgmId !== "none" && (
              <>
                <div className="flex items-center gap-1.5 min-w-[125px]">
                  <span className="text-slate-400">Âm lượng:</span>
                  <input
                    type="range"
                    min={0.05}
                    max={0.6}
                    step={0.05}
                    value={bgmVolume}
                    onChange={(e) => onChangeBgmVolume(parseFloat(e.target.value))}
                    className="siren-slider w-16"
                  />
                  <span className="font-mono text-cyan-200 tabular-nums">
                    {Math.round(bgmVolume * 100)}%
                  </span>
                </div>

                <label
                  className="inline-flex items-center gap-1.5 text-slate-200 cursor-pointer select-none whitespace-nowrap shrink-0"
                  title="Tự động giảm âm lượng nhạc nền khi giọng đọc cất lên và tăng nhẹ lại trong khoảng nghỉ"
                >
                  <input
                    type="checkbox"
                    checked={autoDucking}
                    onChange={(e) => onChangeAutoDucking(e.target.checked)}
                    className="accent-emerald-400 rounded cursor-pointer"
                  />
                  <span>Tự giảm âm khi đọc</span>
                </label>
              </>
            )}
          </div>
          {bgmId !== "none" && (
            <div className="text-[10.5px] text-slate-400">
              {AMBIENT_BGM_LIBRARY.find((b) => b.id === bgmId)?.description}
            </div>
          )}
        </div>

        {/* Right: Filename + Quality Format + Save / SRT / Single Master Download */}
        <div className="lg:col-span-3 space-y-2">
          <input
            type="text"
            aria-label="Tên tệp âm thanh xuất ra"
            value={fileName}
            onChange={(e) => onChangeFileName(e.target.value)}
            placeholder="chuyen-tau-dem-mua-thu"
            className="w-full px-3 py-1.5 rounded-lg bg-[#05101A] border border-cyan-500/30 text-xs font-mono text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-400"
          />

          <select
            aria-label="Chọn định dạng và chất lượng xuất file"
            value={exportQuality}
            onChange={(e) => onChangeExportQuality(e.target.value as ExportQualityKey)}
            className="w-full px-3 py-1.5 rounded-lg bg-[#05101A] border border-cyan-500/30 text-xs font-medium text-slate-200 focus:outline-none focus:border-emerald-400 cursor-pointer"
          >
            <option value="mp3_320" className="bg-[#081622]">
              MP3 · 320 kbps (Cao cấp)
            </option>
            <option value="mp3_192" className="bg-[#081622]">
              MP3 · 192 kbps (Chuẩn nhẹ)
            </option>
            <option value="wav_lossless" className="bg-[#081622]">
              WAV · 24kHz (Lossless gốc)
            </option>
          </select>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={!hasAudio || isProcessingDsp}
              onClick={onSaveToHistory}
              className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg bg-[#091D2C] hover:bg-[#102C42] border border-slate-600/60 text-xs font-semibold text-slate-200 whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
            >
              {savedJustNow ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-300" />
                  Đã lưu
                </>
              ) : (
                <>
                  <Save className="w-3.5 h-3.5 text-cyan-300" />
                  Lưu
                </>
              )}
            </button>

            <button
              type="button"
              disabled={!hasSubtitles}
              onClick={onDownloadSrt}
              title="Tải phụ đề đồng bộ thời gian (.SRT)"
              className="inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-lg bg-[#091D2C] hover:bg-[#102C42] border border-slate-600/60 text-xs font-semibold text-amber-200 whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Subtitles className="w-3.5 h-3.5" />
              SRT
            </button>

            {/* Single Master Download CTA */}
            <button
              type="button"
              disabled={!hasAudio || isExporting || isProcessingDsp}
              onClick={onDownloadMaster}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-gradient-to-r from-[#134E5E] to-[#1D6F72] hover:from-[#176174] hover:to-[#228588] border border-cyan-300/40 text-xs font-bold text-white whitespace-nowrap shrink-0 transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
            >
              {isExporting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              Tải ({extLabel})
            </button>
          </div>
          <div className="text-[10px] text-slate-400/90 text-right tabular-nums">
            Phím tắt: Space Phát/Dừng · ←/→ Tua 3s · Ctrl+Enter Tạo giọng
          </div>
        </div>
      </div>
    </section>
  );
});

MasterExportDeck.displayName = "MasterExportDeck";
