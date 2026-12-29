import React, { useEffect, useRef, useState } from "react";
import {
  Play,
  Pause,
  Download,
  Pencil,
  Check,
  X,
  Trash2,
  Subtitles,
  Loader2,
  FileEdit,
  ArrowUpRight,
  Save,
  Star,
  Moon,
  SlidersHorizontal,
} from "lucide-react";
import {
  ACOUSTIC_PRESETS,
  ExportQualityKey,
  HistoryRecordMeta,
  LANGUAGE_META,
} from "../types/studio";
import { formatFileSize, formatTimecode } from "../utils/audioEngine";
import { SIREN_ASSETS } from "../assets/sirenAssets";

interface ArchiveScrollCardProps {
  record: HistoryRecordMeta;
  staggerOffset?: boolean;
  isPlaying: boolean;
  isLoadingPlay: boolean;
  isExporting: boolean;
  isQueued: boolean;
  isFavorite: boolean;
  canEditScript: boolean;
  quality: ExportQualityKey;
  playProgressRatio: number;
  onChangeQuality: (quality: ExportQualityKey) => void;
  onTogglePlay: () => void;
  onDownload: () => void;
  onDownloadSrt: () => void;
  onToggleQueue: () => void;
  onToggleFavorite: () => void;
  onRename: (newName: string) => void;
  onUpdateScript: (newScript: string) => Promise<void> | void;
  onLoadScriptToEditor: (scriptText: string) => void;
  onDelete: () => void;
  initialScriptText: string;
}

const ScrollLuminousWave: React.FC<{
  seedId: string;
  peaks: number[];
  isPlaying: boolean;
  progressRatio: number;
}> = ({ seedId, peaks, isPlaying, progressRatio }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let seedHash = 0;
    for (let i = 0; i < seedId.length; i++) {
      seedHash = (seedHash * 31 + seedId.charCodeAt(i)) % 997;
    }

    let rafId = 0;
    const render = (timeMs: number) => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = Math.round(rect.width * dpr);
      const targetH = Math.round(rect.height * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.save();
      ctx.scale(dpr, dpr);
      const w = rect.width;
      const h = rect.height;
      const midY = h * 0.5;
      ctx.clearRect(0, 0, w, h);

      const phase = isPlaying && !prefersReducedMotion ? timeMs * 0.0028 : seedHash * 0.09;

      // Glowing crystal centerline
      const baseGrad = ctx.createLinearGradient(0, 0, w, 0);
      baseGrad.addColorStop(0, "rgba(103, 232, 249, 0)");
      baseGrad.addColorStop(0.16, "rgba(165, 243, 252, 0.35)");
      baseGrad.addColorStop(0.5, "rgba(255, 248, 224, 0.72)");
      baseGrad.addColorStop(0.84, "rgba(165, 243, 252, 0.35)");
      baseGrad.addColorStop(1, "rgba(103, 232, 249, 0)");
      ctx.strokeStyle = baseGrad;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, midY);
      ctx.lineTo(w, midY);
      ctx.stroke();

      const samplePeakAt = (t: number) => {
        if (!peaks || peaks.length === 0) {
          return 0.42 + 0.48 * Math.abs(Math.sin(t * 14 + seedHash));
        }
        const idx = Math.min(peaks.length - 1, Math.max(0, Math.floor(t * (peaks.length - 1))));
        return Math.max(0.16, Math.min(1, peaks[idx] ?? 0.38));
      };

      // Fine crystalline harmonic needle bars
      const barCount = 52;
      for (let i = 0; i < barCount; i++) {
        const t = i / (barCount - 1);
        const x = 6 + t * (w - 12);
        const edgeFade = Math.sin(Math.PI * t);
        const peak = samplePeakAt(t);
        const breath =
          isPlaying && !prefersReducedMotion
            ? 0.8 + 0.25 * Math.sin(phase * 1.4 + i * 0.4)
            : 1;
        const amp = Math.max(2, peak * edgeFade * breath * (h * 0.42));
        const passed = isPlaying && t <= progressRatio;
        ctx.strokeStyle = passed
          ? "rgba(255, 246, 214, 0.68)"
          : i % 2 === 0
          ? "rgba(165, 243, 252, 0.36)"
          : "rgba(245, 224, 175, 0.32)";
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(x, midY - amp);
        ctx.lineTo(x, midY + amp);
        ctx.stroke();
      }

      // Interlaced champagne-gold & luminous aqua wave ribbons
      const drawRibbon = (
        freq: number,
        shift: number,
        colorEdge: string,
        colorMid: string,
        mirrorSign: 1 | -1
      ) => {
        const grad = ctx.createLinearGradient(0, 0, w, 0);
        grad.addColorStop(0, "rgba(0,0,0,0)");
        grad.addColorStop(0.12, colorEdge);
        grad.addColorStop(0.5, colorMid);
        grad.addColorStop(0.88, colorEdge);
        grad.addColorStop(1, "rgba(0,0,0,0)");

        ctx.save();
        ctx.strokeStyle = grad;
        ctx.lineWidth = 1.85;
        ctx.shadowBlur = isPlaying ? 12 : 8;
        ctx.shadowColor = colorMid;
        ctx.beginPath();
        const steps = 112;
        for (let s = 0; s <= steps; s++) {
          const t = s / steps;
          const x = t * w;
          const edgeFade = Math.pow(Math.sin(Math.PI * t), 0.78);
          const peak = 0.48 + 0.52 * samplePeakAt(t);
          const yOffset =
            Math.sin(t * Math.PI * freq + phase + shift) *
            edgeFade *
            peak *
            (h * 0.44) *
            mirrorSign;
          const y = midY + yOffset;
          if (s === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.restore();
      };

      drawRibbon(6.4, 0.2, "rgba(242,216,158,0.75)", "rgba(255,248,224,0.98)", 1);
      drawRibbon(6.4, 0.2, "rgba(242,216,158,0.55)", "rgba(255,244,212,0.85)", -1);
      drawRibbon(4.1, 1.85, "rgba(103,232,249,0.78)", "rgba(186,246,255,0.98)", 1);
      drawRibbon(4.1, 1.85, "rgba(103,232,249,0.55)", "rgba(103,232,249,0.85)", -1);

      ctx.restore();

      if (isPlaying && !prefersReducedMotion) {
        rafId = window.requestAnimationFrame(render);
      }
    };

    render(performance.now());
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [seedId, peaks, isPlaying, progressRatio]);

  return <canvas ref={canvasRef} className="w-full h-14 block select-none pointer-events-none" />;
};

export const ArchiveScrollCard: React.FC<ArchiveScrollCardProps> = ({
  record,
  staggerOffset = false,
  isPlaying,
  isLoadingPlay,
  isExporting,
  isQueued,
  isFavorite,
  canEditScript,
  quality,
  playProgressRatio,
  onChangeQuality,
  onTogglePlay,
  onDownload,
  onDownloadSrt,
  onToggleQueue,
  onToggleFavorite,
  onRename,
  onUpdateScript,
  onLoadScriptToEditor,
  onDelete,
  initialScriptText,
}) => {
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState(record.fileName);
  const [showOptions, setShowOptions] = useState(false);
  const [editingScript, setEditingScript] = useState(false);
  const [draftScript, setDraftScript] = useState(initialScriptText);
  const [savingScript, setSavingScript] = useState(false);

  const acousticInfo = ACOUSTIC_PRESETS.find((a) => a.id === record.acousticPreset);
  const acousticShort = acousticInfo?.shortLabel || "Clean Studio";

  const coordSeed = record.id.split("").reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const latDeg = 28 + (coordSeed % 18);
  const lonDeg = 132 + (coordSeed % 22);

  const commitRename = () => {
    const clean = draftName.trim();
    if (clean) onRename(clean);
    setEditingName(false);
  };

  const commitScript = async () => {
    if (!draftScript.trim()) return;
    setSavingScript(true);
    try {
      await onUpdateScript(draftScript);
      setEditingScript(false);
    } finally {
      setSavingScript(false);
    }
  };

  return (
    <article
      className={`relative flex items-stretch group transition-transform duration-300 ${
        staggerOffset ? "md:mt-8" : ""
      }`}
    >
      {/* Left 3D Frosted Crystal Scroll Cylinder Spine */}
      <div
        aria-hidden="true"
        className="relative z-20 w-7 sm:w-8 shrink-0 -my-3 flex flex-col items-center justify-between select-none"
      >
        {/* Sculpted Baroque Antique-Gold Top Finial */}
        <svg
          className="w-8 h-6 drop-shadow-[0_0_10px_rgba(240,214,158,0.55)]"
          viewBox="0 0 32 24"
          fill="none"
        >
          <path d="M16 1L18.6 5.2H13.4L16 1Z" fill="#fff6de" />
          <ellipse cx="16" cy="8.2" rx="13" ry="3.8" fill="url(#crysCapTop)" stroke="#fff4d6" strokeWidth="1" />
          <ellipse cx="16" cy="13.2" rx="11.2" ry="3.1" fill="#184968" stroke="#d9b979" strokeWidth="1" />
          <defs>
            <linearGradient id="crysCapTop" x1="3" y1="8.2" x2="29" y2="8.2">
              <stop offset="0%" stopColor="#8f6b38" />
              <stop offset="40%" stopColor="#fff7df" />
              <stop offset="72%" stopColor="#dfbf7f" />
              <stop offset="100%" stopColor="#77582c" />
            </linearGradient>
          </defs>
        </svg>

        {/* Translucent Faceted Crystal Roller Tube */}
        <div
          className="flex-1 w-[24px] sm:w-[27px] -my-2 rounded-full border-x border-[#c7f2ff]/65 shadow-[6px_0_20px_rgba(2,14,24,0.6),0_0_16px_rgba(165,243,252,0.22),inset_0_0_12px_rgba(255,255,255,0.35)] relative overflow-hidden"
          style={{
            background:
              "linear-gradient(90deg, rgba(14,50,76,0.88) 0%, rgba(108,184,216,0.56) 24%, rgba(235,251,255,0.72) 44%, rgba(126,204,232,0.48) 64%, rgba(16,52,78,0.86) 86%, rgba(6,22,36,0.96) 100%)",
          }}
        >
          <div className="absolute inset-x-0 top-3 h-[2px] bg-gradient-to-r from-transparent via-[#faf0d7] to-transparent opacity-85" />
          <div className="absolute inset-x-0 bottom-3 h-[2px] bg-gradient-to-r from-transparent via-[#faf0d7] to-transparent opacity-85" />
          {/* Glossy vertical crystal prism streak */}
          <div className="absolute inset-y-4 left-[36%] w-[3px] bg-white/55 blur-[0.8px]" />
        </div>

        {/* Sculpted Baroque Antique-Gold Bottom Finial */}
        <svg
          className="w-8 h-6 drop-shadow-[0_0_10px_rgba(240,214,158,0.55)]"
          viewBox="0 0 32 24"
          fill="none"
        >
          <ellipse cx="16" cy="10.8" rx="11.2" ry="3.1" fill="#184968" stroke="#d9b979" strokeWidth="1" />
          <ellipse cx="16" cy="15.8" rx="13" ry="3.8" fill="url(#crysCapBot)" stroke="#fff4d6" strokeWidth="1" />
          <path d="M16 23L18.6 18.8H13.4L16 23Z" fill="#fff6de" />
          <defs>
            <linearGradient id="crysCapBot" x1="3" y1="15.8" x2="29" y2="15.8">
              <stop offset="0%" stopColor="#8f6b38" />
              <stop offset="40%" stopColor="#fff7df" />
              <stop offset="72%" stopColor="#dfbf7f" />
              <stop offset="100%" stopColor="#77582c" />
            </linearGradient>
          </defs>
        </svg>
      </div>

      {/* Main Translucent Sea-Crystal Parchment Plate */}
      <div
        className={`relative flex-1 -ml-3 pl-7 pr-5 py-4 rounded-r-2xl rounded-l-md backdrop-blur-xl transition-all duration-300 overflow-hidden border ${
          isPlaying
            ? "border-[#fff2d2]/80"
            : "border-[#c7f2ff]/48 hover:border-[#f5dfa8]/75"
        }`}
        style={{
          background: isPlaying
            ? "linear-gradient(122deg, rgba(84,158,192,0.34) 0%, rgba(36,92,126,0.28) 52%, rgba(16,56,84,0.38) 100%)"
            : "linear-gradient(122deg, rgba(72,142,176,0.24) 0%, rgba(30,80,112,0.20) 52%, rgba(14,48,74,0.30) 100%)",
          boxShadow: isPlaying
            ? "0 18px 46px rgba(2,14,26,0.58), 0 0 32px rgba(103,232,249,0.32), inset 0 1.5px 0 rgba(235,250,255,0.85), inset 0 -1.5px 0 rgba(165,243,252,0.55)"
            : "0 16px 38px rgba(2,12,24,0.52), 0 6px 24px rgba(103,232,249,0.18), inset 0 1.5px 0 rgba(224,247,255,0.72), inset 0 -1.5px 0 rgba(165,243,252,0.42)",
        }}
      >
        {/* Subtle Faceted Crystal Caustic Refraction Overlay */}
        <img
          src={SIREN_ASSETS.crystalGlassCausticSheen}
          alt=""
          referrerPolicy="no-referrer"
          aria-hidden="true"
          className="pointer-events-none select-none absolute inset-0 w-full h-full object-cover opacity-[0.11]"
          style={{ mixBlendMode: "screen" }}
        />

        {/* Diagonal Prism Specular Glass Sheen */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "linear-gradient(126deg, rgba(255,255,255,0.22) 0%, rgba(255,255,255,0.04) 24%, transparent 46%, rgba(186,246,255,0.09) 76%, transparent 100%)",
          }}
        />

        {/* Celestial Compass Rose Etching on Right Edge */}
        <img
          src={SIREN_ASSETS.archiveScrollCompassRose}
          alt=""
          referrerPolicy="no-referrer"
          aria-hidden="true"
          className="pointer-events-none select-none absolute -right-4 top-1/2 -translate-y-1/2 w-36 h-36 object-contain opacity-[0.26]"
          style={{ mixBlendMode: "screen" }}
        />

        {/* Baroque Antique-Gold Scrollwork Filigree (Top-Right & Bottom-Right) */}
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute -top-0.5 -right-0.5 w-20 h-20 text-[#ebd49c] drop-shadow-[0_0_8px_rgba(235,212,156,0.45)]"
          viewBox="0 0 84 84"
          fill="none"
        >
          <path d="M80 54V13C80 7.5 76.5 4 71 4H30" stroke="currentColor" strokeWidth="1.3" opacity="0.92" />
          <path d="M75 40V14C75 10.8 73.2 9 70 9H44" stroke="currentColor" strokeWidth="0.9" opacity="0.7" />
          <path
            d="M70 13C65 6.5 57 7.5 60 14C63 19 72 18.5 70 13Z"
            fill="rgba(255,244,214,0.2)"
            stroke="currentColor"
            strokeWidth="1"
          />
          <path d="M69 25C75 28 76 36 70 37C65 38 63 30 68 27" stroke="currentColor" strokeWidth="1" strokeLinecap="round" />
          <path d="M58 13C55 7 47 6 46 12C45 17 53 19 56 14" stroke="currentColor" strokeWidth="1" strokeLinecap="round" />
          <circle cx="74" cy="10" r="2" fill="#fff7df" />
        </svg>
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-0.5 -right-0.5 w-20 h-20 text-[#ebd49c] drop-shadow-[0_0_8px_rgba(235,212,156,0.45)]"
          viewBox="0 0 84 84"
          fill="none"
          style={{ transform: "scale(1, -1)" }}
        >
          <path d="M80 54V13C80 7.5 76.5 4 71 4H30" stroke="currentColor" strokeWidth="1.3" opacity="0.92" />
          <path d="M75 40V14C75 10.8 73.2 9 70 9H44" stroke="currentColor" strokeWidth="0.9" opacity="0.7" />
          <path
            d="M70 13C65 6.5 57 7.5 60 14C63 19 72 18.5 70 13Z"
            fill="rgba(255,244,214,0.2)"
            stroke="currentColor"
            strokeWidth="1"
          />
          <circle cx="74" cy="10" r="2" fill="#fff7df" />
        </svg>

        {/* Bright Bioluminescent Crystal Bottom Reflection Mist */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-8 -bottom-1 h-3 rounded-full bg-gradient-to-r from-transparent via-[#baf4ff]/60 to-transparent blur-[5px]"
        />

        {/* Header Row — Clean Crystal Typography */}
        <div className="relative z-10 flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            {editingName ? (
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") commitRename();
                    if (e.key === "Escape") {
                      setDraftName(record.fileName);
                      setEditingName(false);
                    }
                  }}
                  autoFocus
                  className="px-2.5 py-1 rounded-md bg-[#041422]/90 border border-[#a5f3fc]/60 text-xs text-white focus:outline-none w-full max-w-[220px]"
                />
                <button
                  type="button"
                  onClick={commitRename}
                  className="p-1 rounded bg-emerald-500/25 text-emerald-200 hover:bg-emerald-500/40 cursor-pointer"
                  title="Lưu tên"
                >
                  <Check className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDraftName(record.fileName);
                    setEditingName(false);
                  }}
                  className="p-1 rounded bg-slate-800/80 text-slate-300 hover:bg-slate-700 cursor-pointer"
                  title="Hủy"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <div className="flex items-baseline gap-1.5 flex-wrap pr-6">
                <h3 className="font-display text-[19px] sm:text-[20px] leading-tight font-semibold tracking-[0.015em] text-[#ffffff] drop-shadow-[0_1px_6px_rgba(3,18,32,0.85)] truncate max-w-[225px]">
                  {record.fileName}
                </h3>
                <span className="text-[#dff4ff] text-xs font-mono tabular-nums shrink-0 opacity-90">
                  · {formatTimecode(record.durationSec)}
                </span>
              </div>
            )}

            <div className="flex items-center gap-2 mt-0.5 flex-wrap">
              <span className="font-mono text-[11px] tracking-[0.03em] text-[#d6eef8]/95 drop-shadow-[0_1px_3px_rgba(0,0,0,0.65)]">
                [ {acousticShort} ]
              </span>
              {record.languages.length > 1 && (
                <span className="font-mono text-[10px] text-[#a5f3fc]/85">
                  · {record.languages.map((l) => LANGUAGE_META[l].codeLabel).join("/")}
                </span>
              )}
            </div>
          </div>

          {/* Unobtrusive Top-Right Crystal Favorite & Rename Actions */}
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => {
                setDraftName(record.fileName);
                setEditingName(true);
              }}
              title="Đổi tên tệp"
              className="p-1.5 rounded-full opacity-0 group-hover:opacity-100 focus:opacity-100 text-[#d0ecf9]/80 hover:text-[#fff4d6] transition-opacity cursor-pointer"
            >
              <Pencil className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={onToggleFavorite}
              title={isFavorite ? "Bỏ yêu thích" : "Yêu thích"}
              className={`p-1.5 rounded-full border backdrop-blur-md transition-all cursor-pointer ${
                isFavorite
                  ? "bg-[#f4d793]/25 border-[#fff0c4]/80 text-[#fff6dc] shadow-[0_0_12px_rgba(244,215,147,0.45)]"
                  : "bg-white/5 border-white/20 text-[#cfe9f6]/75 opacity-60 group-hover:opacity-100 hover:text-[#fff4d6]"
              }`}
            >
              <Star className={`w-3.5 h-3.5 ${isFavorite ? "fill-current" : ""}`} />
            </button>
          </div>
        </div>

        {/* Luminous Standing Wave + Subtle Nautical Coordinates */}
        <div className="relative z-10 my-2.5">
          <ScrollLuminousWave
            seedId={record.id}
            peaks={record.waveformPeaks}
            isPlaying={isPlaying}
            progressRatio={playProgressRatio}
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute right-2 -bottom-0.5 font-mono text-[9.5px] tracking-[0.12em] text-[#e6e0cc]/60 tabular-nums"
          >
            {latDeg}° N · {lonDeg}° E
          </span>
        </div>

        {/* Bottom Crystal Action Row */}
        <div className="relative z-10 flex items-center justify-between gap-2 pt-1.5">
          <div className="flex items-center gap-2 shrink-0">
            {/* Glossy Frosted-Crystal Play Orb */}
            <button
              type="button"
              onClick={onTogglePlay}
              disabled={isLoadingPlay}
              title={isPlaying ? "Dừng nghe nhanh" : "Nghe nhanh"}
              className={`w-9 h-9 rounded-full flex items-center justify-center border backdrop-blur-md transition-all cursor-pointer ${
                isPlaying
                  ? "bg-gradient-to-br from-[#fff5da]/45 via-[#67e8f9]/35 to-[#124568]/85 border-[#fff6de]/90 text-[#ffffff] shadow-[0_0_20px_rgba(165,243,252,0.55),inset_0_1.5px_3px_rgba(255,255,255,0.75)]"
                  : "bg-gradient-to-br from-white/20 via-[#3888b0]/30 to-[#0c314c]/75 hover:from-white/30 border-[#e2f5ff]/60 text-[#ffffff] shadow-[0_4px_14px_rgba(2,14,26,0.45),inset_0_1.5px_3px_rgba(255,255,255,0.55)]"
              }`}
            >
              {isLoadingPlay ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : isPlaying ? (
                <Pause className="w-3.5 h-3.5 fill-current" />
              ) : (
                <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
              )}
            </button>

            {/* Glossy Crystal Download Orb */}
            <button
              type="button"
              onClick={onDownload}
              disabled={isExporting}
              title={`Tải về (${quality === "wav_lossless" ? "WAV" : quality === "mp3_192" ? "MP3 192k" : "MP3 320k"})`}
              className="w-9 h-9 rounded-full flex items-center justify-center bg-gradient-to-br from-white/15 via-[#327ea6]/25 to-[#0b2b43]/75 hover:from-white/28 border border-[#c7f2ff]/50 text-[#e8f8ff] shadow-[0_4px_14px_rgba(2,14,26,0.42),inset_0_1.5px_3px_rgba(255,255,255,0.45)] transition-all cursor-pointer disabled:opacity-50"
            >
              {isExporting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
            </button>

            {/* Compact Crystal Utility Drawer Trigger */}
            <button
              type="button"
              onClick={() => setShowOptions((v) => !v)}
              title="Chất lượng tải, SRT, sửa kịch bản & xóa"
              className={`w-8 h-8 rounded-full flex items-center justify-center border backdrop-blur-md transition-all cursor-pointer ${
                showOptions || editingScript
                  ? "bg-white/20 border-[#f5dfa8]/75 text-[#fff6dc]"
                  : "bg-white/8 border-white/25 text-[#d4edf9]/80 hover:text-white hover:border-white/50 opacity-75 group-hover:opacity-100"
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Luminous Crystal Sleep Queue Pill */}
          <button
            type="button"
            onClick={onToggleQueue}
            title={isQueued ? "Đang trong Hàng đợi ngủ (bấm để gỡ)" : "Thả vào Hàng đợi ngủ"}
            className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full border backdrop-blur-md text-xs font-medium tracking-wide whitespace-nowrap shrink-0 transition-all cursor-pointer ${
              isQueued
                ? "bg-gradient-to-r from-[#fff1ca]/35 via-[#9be8ff]/28 to-[#3d88b0]/45 border-[#fff6de]/85 text-[#ffffff] shadow-[0_0_22px_rgba(250,240,215,0.45),inset_0_1px_3px_rgba(255,255,255,0.7)]"
                : "bg-gradient-to-r from-white/18 via-[#4aa6cf]/22 to-[#144769]/65 hover:from-white/28 border-[#d4f3ff]/58 text-[#f4fbff] shadow-[0_0_18px_rgba(103,232,249,0.24),inset_0_1px_2px_rgba(255,255,255,0.55)]"
            }`}
          >
            <Moon className={`w-3.5 h-3.5 ${isQueued ? "fill-[#fff6de] text-[#fff6de]" : "text-[#faf0d7] fill-[#faf0d7]/75"}`} />
            <span>{isQueued ? "Queued" : "Sleep Queue"}</span>
          </button>
        </div>

        {/* Expandable Crystal Utility Drawer (Format, SRT, Script Editor, Delete) */}
        {(showOptions || editingScript) && (
          <div className="relative z-10 mt-3 pt-3 border-t border-white/20 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <select
                  aria-label="Chất lượng tải xuống"
                  value={quality}
                  onChange={(e) => onChangeQuality(e.target.value as ExportQualityKey)}
                  className="px-2 py-1 rounded-lg bg-[#051a2b]/90 border border-[#a5f3fc]/35 text-[11px] text-[#e8f8ff] focus:outline-none cursor-pointer"
                >
                  <option value="mp3_320" className="bg-[#071e30]">MP3 · 320 kbps</option>
                  <option value="mp3_192" className="bg-[#071e30]">MP3 · 192 kbps</option>
                  <option value="wav_lossless" className="bg-[#071e30]">WAV · Lossless</option>
                </select>

                {record.cues && record.cues.length > 0 && (
                  <button
                    type="button"
                    onClick={onDownloadSrt}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#092940]/85 hover:bg-[#103b59] border border-[#e6d3a7]/50 text-[11px] font-medium text-[#faf0d7] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Subtitles className="w-3 h-3" />
                    Tải .SRT
                  </button>
                )}

                {canEditScript && (
                  <button
                    type="button"
                    onClick={() => {
                      setDraftScript(initialScriptText);
                      setEditingScript((v) => !v);
                    }}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                      editingScript
                        ? "bg-cyan-500/25 border-cyan-300/65 text-white"
                        : "bg-[#092940]/85 hover:bg-[#103b59] border-cyan-400/40 text-cyan-100"
                    }`}
                  >
                    <FileEdit className="w-3 h-3" />
                    Sửa kịch bản
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                <span className="font-mono text-[10px] text-[#cfe9f6]/80 tabular-nums">
                  {formatFileSize(record.byteSize)}
                </span>
                <button
                  type="button"
                  onClick={onDelete}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-950/60 hover:bg-rose-900/75 border border-rose-400/40 text-[11px] text-rose-200 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  Xóa
                </button>
              </div>
            </div>

            {record.scriptPreview && !editingScript && (
              <p className="text-[11px] text-[#dff3fc]/90 line-clamp-2 leading-relaxed">
                “{record.scriptPreview}”
              </p>
            )}

            {canEditScript && editingScript && (
              <div className="space-y-2">
                <textarea
                  value={draftScript}
                  onChange={(e) => setDraftScript(e.target.value)}
                  rows={5}
                  spellCheck={false}
                  className="w-full rounded-xl bg-[#041422]/90 border border-[#a5f3fc]/40 focus:border-[#f5dfa8]/75 p-2.5 text-xs text-white leading-relaxed focus:outline-none resize-y"
                />
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingScript(false)}
                    className="px-2.5 py-1 rounded-lg bg-slate-800/80 text-[11px] text-slate-300 hover:bg-slate-700 cursor-pointer"
                  >
                    Đóng
                  </button>
                  <button
                    type="button"
                    disabled={!draftScript.trim() || savingScript}
                    onClick={commitScript}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cyan-500/25 hover:bg-cyan-500/35 border border-cyan-300/55 text-[11px] font-semibold text-white cursor-pointer disabled:opacity-50"
                  >
                    {savingScript ? <Loader2 className="w-3 h-3 animate-spin" /> : <Save className="w-3 h-3" />}
                    Lưu
                  </button>
                  <button
                    type="button"
                    disabled={!draftScript.trim()}
                    onClick={() => {
                      setEditingScript(false);
                      onLoadScriptToEditor(draftScript);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/30 hover:bg-emerald-500/40 border border-emerald-300/55 text-[11px] font-semibold text-white cursor-pointer disabled:opacity-50"
                  >
                    <ArrowUpRight className="w-3 h-3" />
                    Mở lại trình soạn
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </article>
  );
};
