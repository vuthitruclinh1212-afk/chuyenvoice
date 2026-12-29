import React, { useEffect, useRef } from "react";
import { Pause, Play, SkipBack, SkipForward, X, Moon } from "lucide-react";
import { SIREN_ASSETS } from "../assets/sirenAssets";
import { formatTimecode } from "../utils/audioEngine";

interface SlumberSleepOverlayProps {
  open: boolean;
  trackTitle: string;
  isPlaying: boolean;
  pauseCountdownSec: number;
  currentTimeSec: number;
  durationSec: number;
  sleepRemainingSec: number;
  currentRepeatProgress: string;
  fadeGainPct: number;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onClose: () => void;
}

export const SlumberSleepOverlay: React.FC<SlumberSleepOverlayProps> = ({
  open,
  trackTitle,
  isPlaying,
  pauseCountdownSec,
  currentTimeSec,
  durationSec,
  sleepRemainingSec,
  currentRepeatProgress,
  fadeGainPct,
  onTogglePlay,
  onPrev,
  onNext,
  onClose,
}) => {
  const waveCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    const canvas = waveCanvasRef.current;
    if (!canvas) return;

    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let rafId = 0;
    const render = (now: number) => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const wTarget = Math.round(rect.width * dpr);
      const hTarget = Math.round(rect.height * dpr);
      if (canvas.width !== wTarget || canvas.height !== hTarget) {
        canvas.width = wTarget;
        canvas.height = hTarget;
      }

      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.save();
      ctx.scale(dpr, dpr);
      const w = rect.width;
      const h = rect.height;
      const midY = h * 0.5;
      ctx.clearRect(0, 0, w, h);

      const tShift = isPlaying && !prefersReducedMotion ? now * 0.0011 : 0.4;

      const drawCalmRibbon = (freq: number, phase: number, color: string, alpha: number) => {
        const grad = ctx.createLinearGradient(0, 0, w, 0);
        grad.addColorStop(0, "rgba(0,0,0,0)");
        grad.addColorStop(0.25, color);
        grad.addColorStop(0.5, color);
        grad.addColorStop(0.75, color);
        grad.addColorStop(1, "rgba(0,0,0,0)");

        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = grad;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        for (let i = 0; i <= 120; i++) {
          const t = i / 120;
          const x = t * w;
          const env = Math.sin(Math.PI * t);
          const y =
            midY +
            Math.sin(t * Math.PI * freq + tShift + phase) *
              env *
              (isPlaying ? 16 : 8);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.restore();
      };

      drawCalmRibbon(3.6, 0, "#e6d3a7", 0.36);
      drawCalmRibbon(2.4, 1.4, "#67e8f9", 0.32);
      ctx.restore();

      if (open && !prefersReducedMotion) {
        rafId = window.requestAnimationFrame(render);
      }
    };

    render(performance.now());
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [open, isPlaying]);

  if (!open) return null;

  const formatCountdown = (totalSec: number) => {
    const hrs = Math.floor(totalSec / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = Math.floor(totalSec % 60);
    if (hrs > 0) {
      return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
    }
    return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Chế độ nghe ngủ dịu mắt"
      className="fixed inset-0 z-50 bg-[#02060d]/97 backdrop-blur-2xl flex flex-col items-center justify-between px-6 py-8 sm:py-12 select-none transition-opacity duration-500"
    >
      {/* Top quiet header */}
      <div className="w-full max-w-2xl flex items-center justify-between text-[#8bbad0]/70">
        <span className="inline-flex items-center gap-2 font-mono text-xs tracking-[0.18em] uppercase">
          <Moon className="w-3.5 h-3.5 text-[#e6d3a7]/80" />
          Slumber Mode · Màn Hình Dịu Mắt
        </span>
        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white/5 hover:bg-white/10 border border-white/15 text-xs text-[#cde4f2] cursor-pointer whitespace-nowrap"
        >
          <X className="w-3.5 h-3.5" />
          Thoát Sleep Mode
        </button>
      </div>

      {/* Center Dim Crescent Moon + Breathing Wave */}
      <div className="flex flex-col items-center text-center max-w-xl w-full space-y-5 my-auto">
        <div className="relative w-44 h-44 sm:w-52 sm:h-52 flex items-center justify-center">
          <div
            aria-hidden="true"
            className="absolute inset-6 rounded-full bg-radial from-[#67e8f9]/12 via-[#e6d3a7]/6 to-transparent blur-2xl"
          />
          <img
            src={SIREN_ASSETS.slumberCrescentMoonDial}
            alt=""
            referrerPolicy="no-referrer"
            className="w-full h-full object-contain opacity-65"
            style={{ mixBlendMode: "screen" }}
          />
        </div>

        <div className="space-y-1.5">
          <h2 className="font-display text-2xl sm:text-3xl font-medium text-[#e7eef5] tracking-wide">
            {trackTitle || "Chưa có bản thu trong hàng đợi"}
          </h2>
          <p className="font-mono text-xs text-[#8bbad0]/75 tabular-nums">
            {pauseCountdownSec > 0
              ? `Khoảng lặng chuyển bài · còn ${pauseCountdownSec}s`
              : `${formatTimecode(currentTimeSec)} / ${durationSec > 0 ? formatTimecode(durationSec) : "--:--"}`}
            {currentRepeatProgress ? ` · ${currentRepeatProgress}` : ""}
          </p>
        </div>

        <div className="w-full max-w-md">
          <canvas ref={waveCanvasRef} className="w-full h-16 block" />
        </div>

        {/* Gentle playback controls */}
        <div className="flex items-center gap-5 pt-2">
          <button
            type="button"
            onClick={onPrev}
            title="Bài trước"
            className="w-10 h-10 rounded-full bg-white/5 hover:bg-white/10 border border-white/10 flex items-center justify-center text-[#9bc6db] cursor-pointer"
          >
            <SkipBack className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onTogglePlay}
            title={isPlaying ? "Tạm dừng" : "Tiếp tục phát"}
            className="w-14 h-14 rounded-full bg-[#092438]/90 hover:bg-[#0e324d] border border-[#e6d3a7]/45 flex items-center justify-center text-[#faf0d7] shadow-[0_0_24px_rgba(103,232,249,0.16)] cursor-pointer"
          >
            {isPlaying ? (
              <Pause className="w-5 h-5 fill-current" />
            ) : (
              <Play className="w-5 h-5 fill-current ml-0.5" />
            )}
          </button>

          <button
            type="button"
            onClick={onNext}
            title="Bài tiếp theo"
            className="w-10 h-10 rounded-full bg-white/5 hover:bg-white/10 border border-white/10 flex items-center justify-center text-[#9bc6db] cursor-pointer"
          >
            <SkipForward className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Bottom Sleep Timer Status */}
      <div className="font-mono text-xs text-[#8bbad0]/65 tabular-nums flex flex-wrap items-center justify-center gap-4">
        <span>
          {sleepRemainingSec > 0
            ? `Tự tắt sau ${formatCountdown(sleepRemainingSec)}`
            : "Phát xuyên đêm (chưa hẹn giờ tắt)"}
        </span>
        <span>·</span>
        <span>Âm lượng Fade: {fadeGainPct}%</span>
      </div>
    </div>
  );
};
