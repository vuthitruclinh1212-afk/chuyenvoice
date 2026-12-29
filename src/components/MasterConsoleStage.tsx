import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Pause,
  Pencil,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import { SIREN_ASSETS } from "../assets/sirenAssets";
import {
  ACOUSTIC_PRESETS,
  ACOUSTIC_PRESET_DEFAULTS,
  AcousticFineTune,
  AcousticPresetId,
  SubtitleCue,
} from "../types/studio";
import {
  computeScaledCues,
  parseCueTimeInput,
  parseSrtToCues,
  scaleEditedCuesBackToBase,
  sortAndReindexCues,
} from "../utils/subtitleExporter";
import { GoldDossierCorners } from "./SirenChrome";
import { SrtSyncEditor } from "./SrtSyncEditor";

interface MasterConsoleStageProps {
  acousticPreset: AcousticPresetId;
  onChangeAcousticPreset: (p: AcousticPresetId) => void;
  fineTune: AcousticFineTune;
  onChangeFineTune: (next: AcousticFineTune) => void;
  onResetFineTune: () => void;
  cues: SubtitleCue[];
  baseDurationSec: number;
  masterDurationSec: number;
  playbackTimeSec: number;
  waveformPeaks: number[];
  hasMasterAudio: boolean;
  isPlaying?: boolean;
  isProcessingDsp?: boolean;
  onTogglePlay?: () => void;
  onDownloadSrt: () => void;
  onDownloadLrc: () => void;
  onSeekAudio?: (timeSec: number) => void;
  onUpdateBaseCues?: (nextBaseCues: SubtitleCue[]) => void;
}

const ARCH_PRESET_IDS: AcousticPresetId[] = [
  "clean_studio",
  "warm_broadcast",
  "midnight_radio",
  "asmr_whisper",
  "documentary_cinema",
  "story_hall",
  "cathedral_echo",
  "abyss_cave",
];

const EXTRA_PRESET_IDS: AcousticPresetId[] = [
  "stage_auditorium",
  "underwater_dream",
  "phone_call",
  "vintage_cassette",
  "walkie_talkie",
  "station_pa",
];

// Symmetric angles along elliptical arch (0° = left water anchor, 180° = right water anchor)
const ARCH_THETA_DEGS = [26, 44, 62, 80, 100, 118, 136, 154];

const ARCH_CX = 560;
const ARCH_CY = 408;
const ARCH_RX = 465;
const ARCH_RY = 338;

const PEARL_CX = 560;
const PEARL_CY = 248;

function archPoint(thetaDeg: number) {
  const rad = (thetaDeg * Math.PI) / 180;
  return {
    x: ARCH_CX - ARCH_RX * Math.cos(rad),
    y: ARCH_CY - ARCH_RY * Math.sin(rad),
  };
}

function polarScreen(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = (angleDeg * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeScreenArc(
  cx: number,
  cy: number,
  r: number,
  startDeg: number,
  endDeg: number,
  sweepClockwise: boolean
) {
  const s = polarScreen(cx, cy, r, startDeg);
  const e = polarScreen(cx, cy, r, endDeg);
  return `M ${s.x.toFixed(2)} ${s.y.toFixed(2)} A ${r} ${r} 0 0 ${sweepClockwise ? 1 : 0} ${e.x.toFixed(2)} ${e.y.toFixed(2)}`;
}

function formatSrtMs(sec: number): string {
  const clamped = Math.max(0, sec);
  const hours = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = Math.floor(clamped % 60);
  const ms = Math.floor((clamped % 1) * 1000);
  return `${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")},${String(ms).padStart(3, "0")}`;
}

function formatShortCommaMs(sec: number): string {
  const clamped = Math.max(0, sec);
  const mins = Math.floor(clamped / 60);
  const secs = Math.floor(clamped % 60);
  const ms = Math.floor((clamped % 1) * 1000);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")},${String(ms).padStart(3, "0")}`;
}

function formatMarkerDotMs(sec: number): string {
  const clamped = Math.max(0, sec);
  const mins = Math.floor(clamped / 60);
  const secs = Math.floor(clamped % 60);
  const ms = Math.floor((clamped % 1) * 1000);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${String(ms).padStart(3, "0")}`;
}

/**
 * Custom gold-etched SVG glyph inside each Resonance Arch medallion
 */
const MedallionGlyph: React.FC<{ id: AcousticPresetId; active: boolean }> = ({ id, active }) => {
  const stroke = active ? "#fff7e2" : "#e6d3a7";
  const accent = active ? "#67e8f9" : "#9bd4e2";
  switch (id) {
    case "clean_studio":
      return (
        <svg viewBox="0 0 36 36" className="w-7 h-7 sm:w-8 sm:h-8 drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)]" fill="none">
          <rect x="13" y="6" width="10" height="14" rx="5" stroke={stroke} strokeWidth="1.6" fill="rgba(230,211,167,0.12)" />
          <path d="M10 17c0 4.4 3.6 8 8 8s8-3.6 8-8" stroke={stroke} strokeWidth="1.5" strokeLinecap="round" />
          <path d="M18 25v5M13 30h10" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" />
          <path d="M15.5 11h5M15.5 14h5" stroke={accent} strokeWidth="1.1" strokeLinecap="round" opacity="0.85" />
        </svg>
      );
    case "warm_broadcast":
      return (
        <svg viewBox="0 0 36 36" className="w-7 h-7 sm:w-8 sm:h-8 drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)]" fill="none">
          <rect x="12" y="6.5" width="12" height="14.5" rx="6" stroke={stroke} strokeWidth="1.6" fill="rgba(230,211,167,0.15)" />
          <path d="M12 12h12M12 15.5h12" stroke={stroke} strokeWidth="1.1" opacity="0.85" />
          <path d="M9.5 17.5a8.5 8.5 0 0 0 17 0" stroke={stroke} strokeWidth="1.5" strokeLinecap="round" />
          <path d="M18 26v4M13.5 30h9" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" />
          <path d="M7.5 11.5c-1.2 1.8-1.2 4.2 0 6M28.5 11.5c1.2 1.8 1.2 4.2 0 6" stroke={accent} strokeWidth="1.2" strokeLinecap="round" />
        </svg>
      );
    case "midnight_radio":
      return (
        <svg viewBox="0 0 36 36" className="w-7 h-7 sm:w-8 sm:h-8 drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)]" fill="none">
          <path d="M10 12.5 23 7" stroke={stroke} strokeWidth="1.5" strokeLinecap="round" />
          <rect x="6.5" y="12.5" width="23" height="15.5" rx="2.5" stroke={stroke} strokeWidth="1.6" fill="rgba(230,211,167,0.12)" />
          <rect x="9.5" y="15.5" width="10.5" height="4.5" rx="1" stroke={accent} strokeWidth="1.2" />
          <circle cx="24.5" cy="18" r="2.2" stroke={stroke} strokeWidth="1.3" />
          <path d="M9.5 23.5h10M22.5 23.5h4" stroke={stroke} strokeWidth="1.3" strokeLinecap="round" />
        </svg>
      );
    case "asmr_whisper":
      return (
        <svg viewBox="0 0 36 36" className="w-7 h-7 sm:w-8 sm:h-8 drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)]" fill="none">
          <path
            d="M15.5 10.5c3-2.5 7.5-.8 7.5 3.6 0 2.5-1.7 3.8-2.4 5.5-.5 1.3-.4 3.4-2.1 4.2-1.8.9-3.9-.3-4.1-2.1"
            stroke={stroke}
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <path d="M17.5 14c1.3 0 2.2 1 2 2.3-.2 1.1-1.3 1.8-1.5 2.8" stroke={stroke} strokeWidth="1.3" strokeLinecap="round" />
          <path d="M11.2 13.5a7 7 0 0 0 0 7M8.5 11a10.5 10.5 0 0 0 0 12" stroke={accent} strokeWidth="1.3" strokeLinecap="round" />
          <path d="M25.5 13.5a7 7 0 0 1 0 7" stroke={accent} strokeWidth="1.3" strokeLinecap="round" />
        </svg>
      );
    case "documentary_cinema":
      return (
        <svg viewBox="0 0 36 36" className="w-7 h-7 sm:w-8 sm:h-8 drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)]" fill="none">
          <path d="M7.5 14.5 27 9.5l1.5 4.2-19.5 4.8-1.5-4Z" stroke={stroke} strokeWidth="1.5" fill="rgba(230,211,167,0.16)" />
          <path d="M12.5 13.2 14.5 17M18 11.8l2 3.8M23.5 10.4l2 3.8" stroke={stroke} strokeWidth="1.2" />
          <rect x="8" y="17.5" width="20" height="11" rx="1.8" stroke={stroke} strokeWidth="1.6" fill="rgba(6,24,38,0.65)" />
          <path d="M16 20.5 22 23l-6 2.5v-5Z" fill={accent} />
        </svg>
      );
    case "story_hall":
      return (
        <svg viewBox="0 0 36 36" className="w-7 h-7 sm:w-8 sm:h-8 drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)]" fill="none">
          <path
            d="M18 11.5c-2.5-1.8-6.5-2-9.5-.8v15.2c3-1.2 7-1 9.5.8 2.5-1.8 6.5-2 9.5-.8V10.7c-3-1.2-7-1-9.5.8Z"
            stroke={stroke}
            strokeWidth="1.5"
            fill="rgba(230,211,167,0.12)"
            strokeLinejoin="round"
          />
          <path d="M18 11.5v15.2" stroke={stroke} strokeWidth="1.4" />
          <path d="M11 15h4.5M11 18.5h4.5M20.5 15H25M20.5 18.5H25" stroke={accent} strokeWidth="1.15" strokeLinecap="round" />
        </svg>
      );
    case "cathedral_echo":
      return (
        <svg viewBox="0 0 36 36" className="w-7 h-7 sm:w-8 sm:h-8 drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)]" fill="none">
          <path d="M18 5.5v4M16 7.5h4" stroke={accent} strokeWidth="1.4" strokeLinecap="round" />
          <path
            d="M14 14l4-4.5 4 4.5v14.5H14V14Z"
            stroke={stroke}
            strokeWidth="1.5"
            fill="rgba(230,211,167,0.14)"
            strokeLinejoin="round"
          />
          <path d="M8.5 18.5 11 14l3 4.5v10H8.5v-10ZM22 18.5 25 14l2.5 4.5v10H22v-10Z" stroke={stroke} strokeWidth="1.35" strokeLinejoin="round" />
          <path d="M16 28.5v-4.2a2 2 0 0 1 4 0v4.2" stroke={accent} strokeWidth="1.3" />
        </svg>
      );
    case "abyss_cave":
    default:
      return (
        <svg viewBox="0 0 36 36" className="w-7 h-7 sm:w-8 sm:h-8 drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)]" fill="none">
          <path
            d="M8.5 27.5V18a9.5 9.5 0 0 1 19 0v9.5"
            stroke={stroke}
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <path
            d="M12.5 27.5v-8.2a5.5 5.5 0 0 1 11 0v8.2"
            stroke={accent}
            strokeWidth="1.4"
            fill="rgba(103,232,249,0.16)"
          />
          <path d="M18 15v5M15.5 17.5h5" stroke="#ffffff" strokeWidth="1.2" strokeLinecap="round" />
        </svg>
      );
  }
};

export const MasterConsoleStage: React.FC<MasterConsoleStageProps> = ({
  acousticPreset,
  onChangeAcousticPreset,
  fineTune,
  onChangeFineTune,
  onResetFineTune,
  cues,
  baseDurationSec,
  masterDurationSec,
  playbackTimeSec,
  waveformPeaks,
  hasMasterAudio,
  isPlaying = false,
  isProcessingDsp = false,
  onTogglePlay,
  onDownloadSrt,
  onDownloadLrc,
  onSeekAudio,
  onUpdateBaseCues,
}) => {
  const uid = useId().replace(/:/g, "");
  const svgRef = useRef<SVGSVGElement | null>(null);
  const waveCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const srtImportInputRef = useRef<HTMLInputElement | null>(null);
  const cueRowRefs = useRef<(HTMLDivElement | null)[]>([]);

  const [draggingArc, setDraggingArc] = useState<
    "warmth" | "clarity" | "reverb" | "lufs" | null
  >(null);
  const [autoSync, setAutoSync] = useState<boolean>(true);
  const [showAdvancedSrt, setShowAdvancedSrt] = useState<boolean>(false);
  const [showMorePresets, setShowMorePresets] = useState<boolean>(false);
  const [selectedCueIdx, setSelectedCueIdx] = useState<number>(0);
  const [editingCueIdx, setEditingCueIdx] = useState<number | null>(null);
  const [editTextDraft, setEditTextDraft] = useState<string>("");
  const [editStartDraft, setEditStartDraft] = useState<string>("");
  const [editEndDraft, setEditEndDraft] = useState<string>("");
  const [srtImportError, setSrtImportError] = useState<string | null>(null);
  const [eqPulseSeed, setEqPulseSeed] = useState<number>(0);

  const scaledCues = useMemo(
    () => computeScaledCues(cues, baseDurationSec, masterDurationSec),
    [cues, baseDurationSec, masterDurationSec]
  );

  const activePresetInfo = useMemo(
    () => ACOUSTIC_PRESETS.find((p) => p.id === acousticPreset) ?? ACOUSTIC_PRESETS[0],
    [acousticPreset]
  );

  const isExtraPresetActive = EXTRA_PRESET_IDS.includes(acousticPreset);

  const archIdx = ARCH_PRESET_IDS.indexOf(acousticPreset);
  const activeArchPoint = archIdx >= 0 ? archPoint(ARCH_THETA_DEGS[archIdx]) : null;

  // Determine currently active playing cue index
  const activePlayingCueIdx = useMemo(() => {
    if (scaledCues.length === 0) return -1;
    return scaledCues.findIndex(
      (c) => playbackTimeSec >= c.startSec && playbackTimeSec <= c.endSec + 0.12
    );
  }, [scaledCues, playbackTimeSec]);

  // Keep selected cue synced + auto-scroll when Auto-Sync is ON
  useEffect(() => {
    if (!autoSync || activePlayingCueIdx < 0) return;
    setSelectedCueIdx(activePlayingCueIdx);
    const el = cueRowRefs.current[activePlayingCueIdx];
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [activePlayingCueIdx, autoSync]);

  // Gentle organic shimmer for the center horizontal EQ rays when playing or adjusting sliders
  useEffect(() => {
    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    if (reducedMotion) return;
    const interval = window.setInterval(() => {
      setEqPulseSeed((s) => (s + 1) % 360);
    }, 95);
    return () => window.clearInterval(interval);
  }, []);

  // Compute mirrored water-reflection waveform canvas
  useEffect(() => {
    const canvas = waveCanvasRef.current;
    if (!canvas) return;

    const syncDraw = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const w = Math.round(rect.width * dpr);
      const h = Math.round(rect.height * dpr);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }

      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.clearRect(0, 0, w, h);

      const barCount = 136;
      const horizonY = Math.round(h * 0.56);
      const maxUp = Math.round(horizonY - 6 * dpr);
      const maxDown = Math.round(h - horizonY - 5 * dpr);
      const stepX = w / barCount;
      const barW = Math.max(1.5 * dpr, stepX * 0.52);

      // Build peaks: either real master peaks or a sculpted acoustic harmonic preview curve
      const sourcePeaks = waveformPeaks.length > 0 ? waveformPeaks : null;
      const duration = Math.max(0.1, masterDurationSec);
      const playRatio = hasMasterAudio && duration > 0 ? Math.min(1, playbackTimeSec / duration) : 0;

      // Waterline hairline across the middle
      const horizonGrad = ctx.createLinearGradient(0, 0, w, 0);
      horizonGrad.addColorStop(0, "rgba(103, 232, 249, 0.04)");
      horizonGrad.addColorStop(0.18, "rgba(230, 211, 167, 0.35)");
      horizonGrad.addColorStop(0.5, "rgba(255, 248, 226, 0.85)");
      horizonGrad.addColorStop(0.82, "rgba(103, 232, 249, 0.4)");
      horizonGrad.addColorStop(1, "rgba(103, 232, 249, 0.04)");
      ctx.fillStyle = horizonGrad;
      ctx.fillRect(0, horizonY - Math.max(1, dpr * 0.6), w, Math.max(1.2, dpr * 1.1));

      for (let i = 0; i < barCount; i++) {
        const t = i / (barCount - 1);
        let amp: number;
        if (sourcePeaks) {
          const pIdx = Math.min(
            sourcePeaks.length - 1,
            Math.floor(t * sourcePeaks.length)
          );
          amp = Math.max(0.08, Math.min(1, sourcePeaks[pIdx] * 1.15));
        } else {
          // Sculpted harmonic ocean envelope reactive to fine-tune sliders
          const edgeFade = Math.sin(t * Math.PI);
          const clusters =
            0.35 +
            0.4 * Math.abs(Math.sin(t * 14.5 + fineTune.warmthDb * 0.15)) +
            0.25 * Math.abs(Math.cos(t * 29.0 + fineTune.clarityPct * 0.04));
          amp = Math.max(0.06, Math.min(0.95, edgeFade * clusters));
        }

        const x = i * stepX + (stepX - barW) * 0.5;
        const upH = Math.max(2 * dpr, amp * maxUp);
        const downH = Math.max(1.5 * dpr, amp * maxDown * 0.78);
        const isPast = hasMasterAudio && t <= playRatio;

        // Upper golden bar (brighter when played or central peak)
        const upGrad = ctx.createLinearGradient(x, horizonY - upH, x, horizonY);
        if (isPast) {
          upGrad.addColorStop(0, "#fff8e1");
          upGrad.addColorStop(0.55, "#f3d89c");
          upGrad.addColorStop(1, "rgba(230, 211, 167, 0.72)");
        } else {
          upGrad.addColorStop(0, "rgba(249, 238, 212, 0.85)");
          upGrad.addColorStop(0.65, "rgba(216, 178, 108, 0.65)");
          upGrad.addColorStop(1, "rgba(182, 140, 74, 0.35)");
        }
        ctx.fillStyle = upGrad;
        ctx.fillRect(x, horizonY - upH, barW, upH);

        // Mirrored cyan reflection descending into water
        const downGrad = ctx.createLinearGradient(x, horizonY, x, horizonY + downH);
        downGrad.addColorStop(0, isPast ? "rgba(165, 243, 252, 0.68)" : "rgba(103, 232, 249, 0.42)");
        downGrad.addColorStop(1, "rgba(34, 211, 238, 0.03)");
        ctx.fillStyle = downGrad;
        ctx.fillRect(x, horizonY + dpr, barW, downH);
      }

      // Cue timestamp ticks along the mirror horizon
      if (scaledCues.length > 0 && duration > 0) {
        ctx.strokeStyle = "rgba(255, 248, 224, 0.45)";
        ctx.lineWidth = Math.max(1, dpr * 0.8);
        const step = Math.max(1, Math.floor(scaledCues.length / 8));
        for (let i = 0; i < scaledCues.length; i += step) {
          const rx = Math.max(0.03, Math.min(0.97, scaledCues[i].startSec / duration)) * w;
          ctx.beginPath();
          ctx.moveTo(rx, horizonY - 12 * dpr);
          ctx.lineTo(rx, horizonY + 12 * dpr);
          ctx.stroke();
        }
      }

      // Glowing playhead cursor
      if (hasMasterAudio && duration > 0) {
        const px = Math.max(2 * dpr, Math.min(w - 2 * dpr, playRatio * w));
        ctx.fillStyle = "rgba(165, 243, 252, 0.95)";
        ctx.fillRect(px - dpr * 0.75, 4 * dpr, dpr * 1.5, h - 8 * dpr);
        ctx.beginPath();
        ctx.arc(px, horizonY, 3.8 * dpr, 0, Math.PI * 2);
        ctx.fillStyle = "#fff8e1";
        ctx.fill();
      }
    };

    syncDraw();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(syncDraw) : null;
    ro?.observe(canvas);
    return () => ro?.disconnect();
  }, [waveformPeaks, masterDurationSec, playbackTimeSec, hasMasterAudio, scaledCues, fineTune]);

  // Pointer dragging math for the 4 curved SVG arc sliders
  const updateArcFromClientXY = (
    arc: "warmth" | "clarity" | "reverb" | "lufs",
    clientX: number,
    clientY: number
  ) => {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const vx = ((clientX - rect.left) / rect.width) * 1120;
    const vy = ((clientY - rect.top) / rect.height) * 430;

    const dx = vx - PEARL_CX;
    const dy = vy - PEARL_CY;
    let deg = (Math.atan2(dy, dx) * 180) / Math.PI; // -180 .. +180

    if (arc === "warmth") {
      if (deg < 0) deg += 360; // left side spans 152 .. 208
      const t = Math.max(0, Math.min(1, (deg - 152) / 56));
      const val = Math.round((-6 + t * 14) * 5) / 5; // 0.2 dB steps (-6..+8)
      onChangeFineTune({ ...fineTune, warmthDb: Number(val.toFixed(1)) });
    } else if (arc === "clarity") {
      if (deg < 0) deg += 360; // left inner spans 153 .. 207
      const t = Math.max(0, Math.min(1, (deg - 153) / 54));
      onChangeFineTune({ ...fineTune, clarityPct: Math.round(t * 100) });
    } else if (arc === "reverb") {
      // right inner spans -27 (top = 100%) .. +27 (bottom = 0%)
      const t = Math.max(0, Math.min(1, (27 - deg) / 54));
      onChangeFineTune({ ...fineTune, reverbDepthPct: Math.round(t * 100) });
    } else {
      // right outer spans -28 (top = -9.0) .. +28 (bottom = -24.0)
      const t = Math.max(0, Math.min(1, (28 - deg) / 56));
      const val = Math.round((-24 + t * 15) * 2) / 2; // 0.5 LUFS steps
      onChangeFineTune({ ...fineTune, masterLufs: Number(val.toFixed(1)) });
    }
  };

  useEffect(() => {
    if (!draggingArc) return;
    const onMove = (e: PointerEvent) => updateArcFromClientXY(draggingArc, e.clientX, e.clientY);
    const onUp = () => setDraggingArc(null);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  });

  // Arc slider normalized positions & thumb points
  const warmthT = Math.max(0, Math.min(1, (fineTune.warmthDb - -6) / 14));
  const warmthDeg = 152 + warmthT * 56;
  const warmthThumb = polarScreen(PEARL_CX, PEARL_CY, 178, warmthDeg);

  const clarityT = Math.max(0, Math.min(1, fineTune.clarityPct / 100));
  const clarityDeg = 153 + clarityT * 54;
  const clarityThumb = polarScreen(PEARL_CX, PEARL_CY, 138, clarityDeg);

  const reverbT = Math.max(0, Math.min(1, fineTune.reverbDepthPct / 100));
  const reverbDeg = 27 - reverbT * 54;
  const reverbThumb = polarScreen(PEARL_CX, PEARL_CY, 138, reverbDeg);

  const lufsT = Math.max(0, Math.min(1, (fineTune.masterLufs - -24) / 15));
  const lufsDeg = 28 - lufsT * 56;
  const lufsThumb = polarScreen(PEARL_CX, PEARL_CY, 178, lufsDeg);

  // Horizontal golden/cyan EQ ray bars radiating out from pearl orb
  const leftEqRays = useMemo(
    () =>
      Array.from({ length: 24 }, (_, i) => {
        const distNorm = i / 23; // 0 closest to orb -> 1 outer edge
        const baseH =
          (1 - distNorm * 0.72) *
          (0.38 +
            0.35 * Math.abs(Math.sin(i * 1.15 + eqPulseSeed * 0.14)) +
            0.22 * (fineTune.warmthDb + 6) / 14);
        return Math.max(3, Math.min(34, baseH * 36));
      }),
    [eqPulseSeed, fineTune.warmthDb]
  );

  const rightEqRays = useMemo(
    () =>
      Array.from({ length: 24 }, (_, i) => {
        const distNorm = i / 23;
        const baseH =
          (1 - distNorm * 0.72) *
          (0.38 +
            0.35 * Math.abs(Math.cos(i * 1.1 + eqPulseSeed * 0.15)) +
            0.22 * (fineTune.reverbDepthPct / 100));
        return Math.max(3, Math.min(34, baseH * 36));
      }),
    [eqPulseSeed, fineTune.reverbDepthPct]
  );

  // Waterline cue markers (5 evenly spaced cue timestamps or audio milestones)
  const timelineMarkers = useMemo(() => {
    const dur = Math.max(0.1, masterDurationSec);
    if (scaledCues.length > 0 && hasMasterAudio) {
      const picks: { timeSec: number; ratio: number; label: string; text: string }[] = [];
      const count = Math.min(5, scaledCues.length);
      for (let i = 0; i < count; i++) {
        const idx =
          count === 1
            ? 0
            : Math.min(scaledCues.length - 1, Math.round((i / (count - 1)) * (scaledCues.length - 1)));
        const cue = scaledCues[idx];
        const ratio = Math.max(0.05, Math.min(0.95, cue.startSec / dur));
        if (!picks.some((p) => Math.abs(p.ratio - ratio) < 0.08)) {
          picks.push({
            timeSec: cue.startSec,
            ratio,
            label: formatMarkerDotMs(cue.startSec),
            text: cue.text,
          });
        }
      }
      return picks;
    }
    const baseDur = hasMasterAudio ? dur : 24.0;
    return [0.05, 0.25, 0.5, 0.75, 0.92].map((r) => ({
      timeSec: r * baseDur,
      ratio: r,
      label: formatMarkerDotMs(r * baseDur),
      text: "",
    }));
  }, [scaledCues, hasMasterAudio, masterDurationSec]);

  // SRT edit helpers
  const commitScaledCues = (nextScaled: SubtitleCue[]) => {
    if (!onUpdateBaseCues) return;
    const nextBase = scaleEditedCuesBackToBase(nextScaled, baseDurationSec, masterDurationSec);
    onUpdateBaseCues(nextBase);
  };

  const handleNudgeCue = (cueIdx: number, deltaSec: number) => {
    const target = scaledCues[cueIdx];
    if (!target || !onUpdateBaseCues) return;
    const nextStart = Math.max(0, Math.round((target.startSec + deltaSec) * 1000) / 1000);
    const dur = Math.max(0.25, target.endSec - target.startSec);
    const nextEnd = Math.max(
      Math.round((nextStart + 0.25) * 1000) / 1000,
      Math.round((target.endSec + deltaSec) * 1000) / 1000,
      Math.round((nextStart + dur) * 1000) / 1000
    );
    const nextList = scaledCues.map((c, i) =>
      i === cueIdx ? { ...c, startSec: nextStart, endSec: nextEnd } : c
    );
    commitScaledCues(sortAndReindexCues(nextList));
  };

  const handleStartInlineEdit = (cueIdx: number) => {
    const c = scaledCues[cueIdx];
    if (!c) return;
    setSelectedCueIdx(cueIdx);
    setEditingCueIdx(cueIdx);
    setEditTextDraft(c.text);
    setEditStartDraft(formatMarkerDotMs(c.startSec));
    setEditEndDraft(formatMarkerDotMs(c.endSec));
  };

  const handleSaveInlineEdit = (cueIdx: number) => {
    const target = scaledCues[cueIdx];
    if (!target) {
      setEditingCueIdx(null);
      return;
    }
    const parsedStart = parseCueTimeInput(editStartDraft);
    const parsedEnd = parseCueTimeInput(editEndDraft);
    const nextStart = parsedStart !== null ? parsedStart : target.startSec;
    const nextEnd =
      parsedEnd !== null ? Math.max(nextStart + 0.2, parsedEnd) : Math.max(nextStart + 0.2, target.endSec);
    const nextList = scaledCues.map((c, i) =>
      i === cueIdx
        ? {
            ...c,
            text: editTextDraft.trim() || c.text,
            startSec: nextStart,
            endSec: nextEnd,
          }
        : c
    );
    commitScaledCues(sortAndReindexCues(nextList));
    setEditingCueIdx(null);
  };

  const handleImportExternalSrt = async (file: File) => {
    setSrtImportError(null);
    try {
      const content = await file.text();
      const parsed = parseSrtToCues(content);
      if (parsed.length === 0) {
        setSrtImportError(`Không tìm thấy dòng phụ đề hợp lệ trong "${file.name}".`);
        return;
      }
      commitScaledCues(parsed);
      setEditingCueIdx(null);
    } catch {
      setSrtImportError(`Không thể đọc tệp "${file.name}".`);
    }
  };

  const isTuneModified = useMemo(() => {
    const def = ACOUSTIC_PRESET_DEFAULTS[acousticPreset];
    return (
      Math.abs(fineTune.warmthDb - def.warmthDb) > 0.1 ||
      Math.abs(fineTune.clarityPct - def.clarityPct) > 1 ||
      Math.abs(fineTune.reverbDepthPct - def.reverbDepthPct) > 1 ||
      Math.abs(fineTune.masterLufs - def.masterLufs) > 0.15
    );
  }, [acousticPreset, fineTune]);

  const syncedLinesCount = useMemo(
    () =>
      scaledCues.filter((c) => c.endSec > c.startSec && c.text.trim().length > 0).length,
    [scaledCues]
  );

  // Active pearl two-line title
  const pearlTitleWords = activePresetInfo.shortLabel.toUpperCase().split(/\s+/);
  const pearlLine1 = pearlTitleWords[0] || "";
  const pearlLine2 = pearlTitleWords.slice(1).join(" ");

  return (
    <div className="relative space-y-5">
      {/* ==================== TOP STAGE: RESONANCE ARCH + PEARL CORE + WATER HORIZON ==================== */}
      <section className="relative rounded-3xl overflow-hidden border border-[rgba(230,211,167,0.3)] bg-[#041522]/60 shadow-[0_24px_70px_rgba(2,10,18,0.68)]">
        {/* Atmospheric underwater ray & mirror-water stage backdrop */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
          <img
            src={SIREN_ASSETS.masterConsoleBg}
            alt=""
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover object-center opacity-75 select-none"
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                "radial-gradient(ellipse 68% 58% at 50% 34%, rgba(56, 189, 248, 0.12) 0%, rgba(4, 21, 34, 0.42) 64%, rgba(3, 14, 24, 0.85) 100%)",
            }}
          />
        </div>

        {/* Compact top utility controls: secondary FX preset switcher & reset fine-tune */}
        <div className="relative z-20 flex flex-wrap items-center justify-between gap-2 px-4 sm:px-6 pt-3.5">
          <div className="flex items-center gap-2 text-[11px] font-mono tracking-wider text-[#e6d3a7]/90 uppercase">
            <Sparkles className="w-3.5 h-3.5 text-[#67e8f9]" />
            <span>Acoustic Resonance Arch</span>
            <span className="hidden md:inline text-[#8bbad0]">
              · {activePresetInfo.name}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {isTuneModified && (
              <button
                type="button"
                onClick={onResetFineTune}
                title="Khôi phục Warmth / Clarity / Reverb / LUFS về chuẩn của chế độ đang chọn"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#061c2c]/85 hover:bg-[#0b2a40] border border-[#e6d3a7]/40 text-[11px] font-medium text-[#f9eed4] cursor-pointer whitespace-nowrap transition-colors"
              >
                <RotateCcw className="w-3 h-3 text-[#67e8f9]" />
                Reset tinh chỉnh
              </button>
            )}

            <div className="relative">
              <button
                type="button"
                onClick={() => setShowMorePresets((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-[11px] font-medium cursor-pointer whitespace-nowrap transition-colors ${
                  isExtraPresetActive || showMorePresets
                    ? "bg-[#103852]/90 border-[#67e8f9]/65 text-[#f4fbff] shadow-[0_0_14px_rgba(103,232,249,0.28)]"
                    : "bg-[#061c2c]/80 hover:bg-[#0b2b42] border-[#e6d3a7]/35 text-[#e6d3a7]"
                }`}
              >
                <SlidersHorizontal className="w-3 h-3 text-[#67e8f9]" />
                <span>
                  {isExtraPresetActive
                    ? `FX: ${activePresetInfo.shortLabel}`
                    : "FX & Giả lập khác (6)"}
                </span>
                <ChevronDown className={`w-3 h-3 transition-transform ${showMorePresets ? "rotate-180" : ""}`} />
              </button>

              {showMorePresets && (
                <div className="absolute right-0 mt-2 w-64 rounded-2xl bg-[#051827]/95 backdrop-blur-xl border border-[#e6d3a7]/45 shadow-[0_18px_46px_rgba(0,0,0,0.75)] p-2 z-40 space-y-1">
                  <div className="px-2 py-1 text-[10px] font-mono uppercase tracking-wider text-[#8bbad0]">
                    Chế độ sân khấu &amp; giả lập thiết bị
                  </div>
                  {EXTRA_PRESET_IDS.map((pid) => {
                    const p = ACOUSTIC_PRESETS.find((x) => x.id === pid);
                    if (!p) return null;
                    const active = acousticPreset === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          onChangeAcousticPreset(p.id);
                          setShowMorePresets(false);
                        }}
                        className={`w-full text-left px-2.5 py-2 rounded-xl text-xs transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                          active
                            ? "bg-cyan-500/20 border border-cyan-300/50 text-[#f4fbff]"
                            : "hover:bg-[#0b2b42]/80 text-[#c2e3f0] border border-transparent"
                        }`}
                      >
                        <div>
                          <div className="font-semibold">{p.name}</div>
                          <div className="text-[10px] text-[#8bbad0]">{p.shortLabel}</div>
                        </div>
                        {active && <Check className="w-3.5 h-3.5 text-[#67e8f9] shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Interactive Resonance Arch + Pearl Core Stage */}
        <div className="relative z-10 w-full max-w-[1140px] mx-auto px-2 sm:px-6 pt-1">
          <div className="relative w-full aspect-[1120/430] min-h-[250px] sm:min-h-[340px]">
            {/* Bespoke Transparent Acoustic Resonance Arch Artwork */}
            <img
              src="/assets/aistudio/Gemini_Generated_Image_55ef240fabe37e64_1e4e396c.png"
              alt=""
              referrerPolicy="no-referrer"
              aria-hidden="true"
              className="pointer-events-none absolute select-none drop-shadow-[0_0_22px_rgba(103,232,249,0.26)]"
              style={{
                left: "-0.36%",
                top: "0.46%",
                width: "100.72%",
                height: "100.46%",
                objectFit: "fill",
              }}
            />

            {/* SVG Layer: Energy Tether, EQ Horizontal Rays, 4 Curved Arc Sliders */}
            <svg
              ref={svgRef}
              viewBox="0 0 1120 430"
              className="absolute inset-0 w-full h-full select-none overflow-visible"
              aria-label="Vòm không gian âm thanh và 4 thanh cung tinh chỉnh"
            >
              <defs>
                <linearGradient id={`arcGoldFill-${uid}`} x1="0%" y1="100%" x2="0%" y2="0%">
                  <stop offset="0%" stopColor="#c89246" />
                  <stop offset="60%" stopColor="#f5e1b3" />
                  <stop offset="100%" stopColor="#ffffff" />
                </linearGradient>

                <linearGradient id={`arcAquaFill-${uid}`} x1="0%" y1="100%" x2="0%" y2="0%">
                  <stop offset="0%" stopColor="#0ea5e9" />
                  <stop offset="60%" stopColor="#67e8f9" />
                  <stop offset="100%" stopColor="#e0f7ff" />
                </linearGradient>

                <linearGradient id={`tetherBeam-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#67e8f9" stopOpacity="0.85" />
                  <stop offset="50%" stopColor="#fff3d1" stopOpacity="0.9" />
                  <stop offset="100%" stopColor="#67e8f9" stopOpacity="0.2" />
                </linearGradient>

                <filter id={`softGlow-${uid}`} x="-40%" y="-40%" width="180%" height="180%">
                  <feGaussianBlur stdDeviation="4" result="blur" />
                  <feMerge>
                    <feMergeNode in="blur" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>

                {/* Curved Text Paths for the 4 Arc Sliders */}
                <path
                  id={`labelWarmth-${uid}`}
                  d={describeScreenArc(PEARL_CX, PEARL_CY, 198, 150, 210, true)}
                />
                <path
                  id={`labelClarity-${uid}`}
                  d={describeScreenArc(PEARL_CX, PEARL_CY, 156, 151, 209, true)}
                />
                <path
                  id={`labelReverb-${uid}`}
                  d={describeScreenArc(PEARL_CX, PEARL_CY, 156, -29, 29, true)}
                />
                <path
                  id={`labelLufs-${uid}`}
                  d={describeScreenArc(PEARL_CX, PEARL_CY, 198, -30, 30, true)}
                />
              </defs>

              {/* Active Medallion-to-Pearl Energy Tether Beam */}
              {activeArchPoint && (
                <g pointerEvents="none">
                  <line
                    x1={activeArchPoint.x}
                    y1={activeArchPoint.y}
                    x2={PEARL_CX}
                    y2={PEARL_CY}
                    stroke={`url(#tetherBeam-${uid})`}
                    strokeWidth="2.4"
                    strokeDasharray="5 4"
                    opacity="0.65"
                  />
                  <circle
                    cx={(activeArchPoint.x + PEARL_CX) / 2}
                    cy={(activeArchPoint.y + PEARL_CY) / 2}
                    r="3.2"
                    fill="#a5f3fc"
                    opacity="0.75"
                  />
                </g>
              )}

              {/* Center Horizontal Glowing EQ Wave Rays (Gold left / Cyan right) */}
              <g pointerEvents="none">
                {/* Faint horizontal axis line */}
                <line
                  x1="365"
                  y1={PEARL_CY}
                  x2="755"
                  y2={PEARL_CY}
                  stroke="rgba(255,255,255,0.22)"
                  strokeWidth="1"
                />
                {leftEqRays.map((halfH, idx) => {
                  const x = PEARL_CX - 66 - idx * 5.6;
                  return (
                    <line
                      key={`leq-${idx}`}
                      x1={x}
                      y1={PEARL_CY - halfH}
                      x2={x}
                      y2={PEARL_CY + halfH}
                      stroke="#f3d89c"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      opacity={Math.max(0.18, 0.92 - idx * 0.032)}
                    />
                  );
                })}
                {rightEqRays.map((halfH, idx) => {
                  const x = PEARL_CX + 66 + idx * 5.6;
                  return (
                    <line
                      key={`req-${idx}`}
                      x1={x}
                      y1={PEARL_CY - halfH}
                      x2={x}
                      y2={PEARL_CY + halfH}
                      stroke="#67e8f9"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      opacity={Math.max(0.18, 0.92 - idx * 0.032)}
                    />
                  );
                })}
              </g>

              {/* ==================== 4 CURVED INTERACTIVE ARC SLIDERS ==================== */}
              {/* 1. LEFT OUTER: WARMTH (-6.0 .. +8.0 dB) */}
              <g>
                <path
                  d={describeScreenArc(PEARL_CX, PEARL_CY, 178, 152, 208, true)}
                  fill="none"
                  stroke="rgba(230, 211, 167, 0.22)"
                  strokeWidth="5"
                  strokeLinecap="round"
                />
                {warmthT > 0.01 && (
                  <path
                    d={describeScreenArc(PEARL_CX, PEARL_CY, 178, 152, warmthDeg, true)}
                    fill="none"
                    stroke={`url(#arcGoldFill-${uid})`}
                    strokeWidth="5"
                    strokeLinecap="round"
                    filter={`url(#softGlow-${uid})`}
                  />
                )}
                <text
                  fill="#f4e4bd"
                  fontSize="10.5"
                  fontFamily="var(--font-mono)"
                  letterSpacing="1.6"
                  fontWeight="600"
                >
                  <textPath href={`#labelWarmth-${uid}`} startOffset="50%" textAnchor="middle">
                    {`WARMTH • ${fineTune.warmthDb >= 0 ? "+" : ""}${fineTune.warmthDb.toFixed(1)} dB`}
                  </textPath>
                </text>
                {/* Hit zone */}
                <path
                  d={describeScreenArc(PEARL_CX, PEARL_CY, 178, 152, 208, true)}
                  fill="none"
                  stroke="transparent"
                  strokeWidth="28"
                  className="cursor-pointer"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    setDraggingArc("warmth");
                    updateArcFromClientXY("warmth", e.clientX, e.clientY);
                  }}
                />
                <circle
                  cx={warmthThumb.x}
                  cy={warmthThumb.y}
                  r={draggingArc === "warmth" ? 8 : 6.2}
                  fill="#fff7de"
                  stroke="#e6d3a7"
                  strokeWidth="2"
                  className="pointer-events-none"
                  filter={`url(#softGlow-${uid})`}
                />
              </g>

              {/* 2. LEFT INNER: CLARITY (0 .. 100 %) */}
              <g>
                <path
                  d={describeScreenArc(PEARL_CX, PEARL_CY, 138, 153, 207, true)}
                  fill="none"
                  stroke="rgba(230, 211, 167, 0.22)"
                  strokeWidth="5"
                  strokeLinecap="round"
                />
                {clarityT > 0.01 && (
                  <path
                    d={describeScreenArc(PEARL_CX, PEARL_CY, 138, 153, clarityDeg, true)}
                    fill="none"
                    stroke={`url(#arcGoldFill-${uid})`}
                    strokeWidth="5"
                    strokeLinecap="round"
                    filter={`url(#softGlow-${uid})`}
                  />
                )}
                <text
                  fill="#f4e4bd"
                  fontSize="10.2"
                  fontFamily="var(--font-mono)"
                  letterSpacing="1.4"
                  fontWeight="600"
                >
                  <textPath href={`#labelClarity-${uid}`} startOffset="50%" textAnchor="middle">
                    {`CLARITY • ${fineTune.clarityPct}%`}
                  </textPath>
                </text>
                <path
                  d={describeScreenArc(PEARL_CX, PEARL_CY, 138, 153, 207, true)}
                  fill="none"
                  stroke="transparent"
                  strokeWidth="28"
                  className="cursor-pointer"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    setDraggingArc("clarity");
                    updateArcFromClientXY("clarity", e.clientX, e.clientY);
                  }}
                />
                <circle
                  cx={clarityThumb.x}
                  cy={clarityThumb.y}
                  r={draggingArc === "clarity" ? 8 : 6.2}
                  fill="#fff7de"
                  stroke="#e6d3a7"
                  strokeWidth="2"
                  className="pointer-events-none"
                  filter={`url(#softGlow-${uid})`}
                />
              </g>

              {/* 3. RIGHT INNER: REVERB DEPTH (0 .. 100 %) */}
              <g>
                <path
                  d={describeScreenArc(PEARL_CX, PEARL_CY, 138, -27, 27, true)}
                  fill="none"
                  stroke="rgba(103, 232, 249, 0.22)"
                  strokeWidth="5"
                  strokeLinecap="round"
                />
                {reverbT > 0.01 && (
                  <path
                    d={describeScreenArc(PEARL_CX, PEARL_CY, 138, reverbDeg, 27, true)}
                    fill="none"
                    stroke={`url(#arcAquaFill-${uid})`}
                    strokeWidth="5"
                    strokeLinecap="round"
                    filter={`url(#softGlow-${uid})`}
                  />
                )}
                <text
                  fill="#b8f1fd"
                  fontSize="10.2"
                  fontFamily="var(--font-mono)"
                  letterSpacing="1.3"
                  fontWeight="600"
                >
                  <textPath href={`#labelReverb-${uid}`} startOffset="50%" textAnchor="middle">
                    {`REVERB DEPTH • ${fineTune.reverbDepthPct}%`}
                  </textPath>
                </text>
                <path
                  d={describeScreenArc(PEARL_CX, PEARL_CY, 138, -27, 27, true)}
                  fill="none"
                  stroke="transparent"
                  strokeWidth="28"
                  className="cursor-pointer"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    setDraggingArc("reverb");
                    updateArcFromClientXY("reverb", e.clientX, e.clientY);
                  }}
                />
                <circle
                  cx={reverbThumb.x}
                  cy={reverbThumb.y}
                  r={draggingArc === "reverb" ? 8 : 6.2}
                  fill="#ecfeff"
                  stroke="#67e8f9"
                  strokeWidth="2"
                  className="pointer-events-none"
                  filter={`url(#softGlow-${uid})`}
                />
              </g>

              {/* 4. RIGHT OUTER: MASTER LUFS (-24.0 .. -9.0) */}
              <g>
                <path
                  d={describeScreenArc(PEARL_CX, PEARL_CY, 178, -28, 28, true)}
                  fill="none"
                  stroke="rgba(103, 232, 249, 0.22)"
                  strokeWidth="5"
                  strokeLinecap="round"
                />
                {lufsT > 0.01 && (
                  <path
                    d={describeScreenArc(PEARL_CX, PEARL_CY, 178, lufsDeg, 28, true)}
                    fill="none"
                    stroke={`url(#arcAquaFill-${uid})`}
                    strokeWidth="5"
                    strokeLinecap="round"
                    filter={`url(#softGlow-${uid})`}
                  />
                )}
                <text
                  fill="#b8f1fd"
                  fontSize="10.5"
                  fontFamily="var(--font-mono)"
                  letterSpacing="1.5"
                  fontWeight="600"
                >
                  <textPath href={`#labelLufs-${uid}`} startOffset="50%" textAnchor="middle">
                    {`MASTER LUFS • ${fineTune.masterLufs.toFixed(1)}`}
                  </textPath>
                </text>
                <path
                  d={describeScreenArc(PEARL_CX, PEARL_CY, 178, -28, 28, true)}
                  fill="none"
                  stroke="transparent"
                  strokeWidth="28"
                  className="cursor-pointer"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    setDraggingArc("lufs");
                    updateArcFromClientXY("lufs", e.clientX, e.clientY);
                  }}
                />
                <circle
                  cx={lufsThumb.x}
                  cy={lufsThumb.y}
                  r={draggingArc === "lufs" ? 8 : 6.2}
                  fill="#ecfeff"
                  stroke="#67e8f9"
                  strokeWidth="2"
                  className="pointer-events-none"
                  filter={`url(#softGlow-${uid})`}
                />
              </g>
            </svg>

            {/* 8 Glass Medallions Positioned Along the Acoustic Resonance Arch */}
            {ARCH_PRESET_IDS.map((pid, idx) => {
              const preset = ACOUSTIC_PRESETS.find((p) => p.id === pid);
              if (!preset) return null;
              const pt = archPoint(ARCH_THETA_DEGS[idx]);
              const leftPct = (pt.x / 1120) * 100;
              const topPct = (pt.y / 430) * 100;
              const active = acousticPreset === pid;
              const isCavern = pid === "abyss_cave";

              return (
                <button
                  key={pid}
                  type="button"
                  onClick={() => onChangeAcousticPreset(pid)}
                  title={`${preset.name} — ${preset.description}`}
                  style={{
                    left: `${leftPct}%`,
                    top: `${topPct}%`,
                    transform: `translate(-50%, -50%) scale(${active ? 1.14 : 1})`,
                  }}
                  className="group absolute z-20 flex flex-col items-center cursor-pointer transition-transform duration-300 focus:outline-none"
                >
                  {/* Radiant active aura */}
                  {active && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute -inset-3.5 rounded-full bg-[radial-gradient(circle,rgba(103,232,249,0.52)_0%,rgba(249,238,212,0.32)_46%,transparent_72%)] blur-[3px]"
                    />
                  )}

                  {/* Medallion glass frame */}
                  <div
                    className={`relative w-12 h-12 sm:w-16 sm:h-16 md:w-[70px] md:h-[70px] flex items-center justify-center transition-all ${
                      isCavern
                        ? `rounded-full overflow-hidden ${
                            active
                              ? "ring-2 ring-[#fff1c9] shadow-[0_0_26px_rgba(103,232,249,0.75),0_0_16px_rgba(249,238,212,0.7)]"
                              : "ring-1 ring-[#e6d3a7]/55 shadow-[0_8px_20px_rgba(0,0,0,0.65)] group-hover:ring-[#f9eed4]"
                          }`
                        : active
                        ? "drop-shadow-[0_0_18px_rgba(103,232,249,0.85)] drop-shadow-[0_0_10px_rgba(249,238,212,0.75)]"
                        : "drop-shadow-[0_6px_14px_rgba(0,0,0,0.72)] group-hover:drop-shadow-[0_0_14px_rgba(249,238,212,0.55)]"
                    }`}
                  >
                    {isCavern ? (
                      <img
                        src={SIREN_ASSETS.masterSirenCavernIcon}
                        alt=""
                        referrerPolicy="no-referrer"
                        className="absolute inset-0 w-full h-full object-cover scale-[1.06] select-none"
                      />
                    ) : (
                      <>
                        <img
                          src="/assets/aistudio/Gemini_Generated_Image_a50cf71af796e96a_0d71c2fc.png"
                          alt=""
                          referrerPolicy="no-referrer"
                          className="absolute inset-0 w-full h-full object-contain scale-[1.16] select-none"
                        />
                        <div className="relative z-10 flex items-center justify-center scale-[0.82]">
                          <MedallionGlyph id={pid} active={active} />
                        </div>
                      </>
                    )}
                  </div>

                  {/* Crisp label beneath medallion */}
                  <span
                    className={`mt-1 px-1.5 py-0.5 rounded-full text-[9.5px] sm:text-[11px] font-medium whitespace-nowrap transition-colors ${
                      active
                        ? "text-[#fff7de] bg-[#041b2b]/85 border border-[#67e8f9]/45 shadow-[0_0_12px_rgba(103,232,249,0.3)]"
                        : "text-[#c8e4ef] group-hover:text-white bg-[#031320]/60"
                    }`}
                  >
                    {preset.shortLabel}
                  </span>
                </button>
              );
            })}

            {/* Center Pearl Resonance Core Orb */}
            <div
              style={{
                left: `${(PEARL_CX / 1120) * 100}%`,
                top: `${(PEARL_CY / 430) * 100}%`,
                transform: "translate(-50%, -50%)",
              }}
              className="pointer-events-none absolute z-10 flex items-center justify-center w-[24.5%] max-w-[270px] aspect-square"
            >
              <img
                src="/assets/aistudio/Gemini_Generated_Image_eb266599aaf758ca_f1f14f20.png"
                alt=""
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain select-none drop-shadow-[0_0_24px_rgba(103,232,249,0.34)]"
              />
              {/* Soft luminosity inside the abyssal crystal core */}
              <div
                className="absolute inset-[26%] rounded-full flex flex-col items-center justify-center text-center px-2"
                style={{
                  background:
                    "radial-gradient(circle, rgba(103,232,249,0.12) 0%, rgba(4,20,34,0.22) 65%, transparent 100%)",
                }}
              >
                <span className="font-display font-semibold tracking-[0.12em] text-[#fffdf7] text-[12px] sm:text-[17px] md:text-[21px] leading-[1.06] drop-shadow-[0_2px_10px_rgba(2,14,26,0.95)]">
                  {pearlLine1}
                </span>
                {pearlLine2 && (
                  <span className="font-display font-semibold tracking-[0.1em] text-[#fff7e2] text-[11px] sm:text-[15px] md:text-[18px] leading-[1.06] drop-shadow-[0_2px_10px_rgba(2,14,26,0.95)]">
                    {pearlLine2}
                  </span>
                )}
                {isProcessingDsp && (
                  <span className="mt-1 font-mono text-[9px] text-[#67e8f9] uppercase tracking-widest">
                    Mastering...
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Mobile Accessible Fallback Sliders (shown below sm where curved arc drags are tiny) */}
          <div className="sm:hidden grid grid-cols-2 gap-2.5 px-2 pb-3 pt-1">
            <label className="rounded-xl bg-[#051a2a]/85 border border-[#e6d3a7]/30 px-2.5 py-2 space-y-1">
              <div className="flex justify-between text-[10px] font-mono text-[#f4e4bd]">
                <span>WARMTH</span>
                <span>{fineTune.warmthDb >= 0 ? "+" : ""}{fineTune.warmthDb.toFixed(1)} dB</span>
              </div>
              <input
                type="range"
                min={-6}
                max={8}
                step={0.2}
                value={fineTune.warmthDb}
                onChange={(e) => onChangeFineTune({ ...fineTune, warmthDb: Number(e.target.value) })}
                className="siren-slider"
              />
            </label>
            <label className="rounded-xl bg-[#051a2a]/85 border border-[#e6d3a7]/30 px-2.5 py-2 space-y-1">
              <div className="flex justify-between text-[10px] font-mono text-[#f4e4bd]">
                <span>CLARITY</span>
                <span>{fineTune.clarityPct}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={fineTune.clarityPct}
                onChange={(e) => onChangeFineTune({ ...fineTune, clarityPct: Number(e.target.value) })}
                className="siren-slider"
              />
            </label>
            <label className="rounded-xl bg-[#051a2a]/85 border border-cyan-400/30 px-2.5 py-2 space-y-1">
              <div className="flex justify-between text-[10px] font-mono text-[#b8f1fd]">
                <span>REVERB</span>
                <span>{fineTune.reverbDepthPct}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={fineTune.reverbDepthPct}
                onChange={(e) => onChangeFineTune({ ...fineTune, reverbDepthPct: Number(e.target.value) })}
                className="siren-slider"
              />
            </label>
            <label className="rounded-xl bg-[#051a2a]/85 border border-cyan-400/30 px-2.5 py-2 space-y-1">
              <div className="flex justify-between text-[10px] font-mono text-[#b8f1fd]">
                <span>LUFS</span>
                <span>{fineTune.masterLufs.toFixed(1)}</span>
              </div>
              <input
                type="range"
                min={-24}
                max={-9}
                step={0.5}
                value={fineTune.masterLufs}
                onChange={(e) => onChangeFineTune({ ...fineTune, masterLufs: Number(e.target.value) })}
                className="siren-slider"
              />
            </label>
          </div>
        </div>

        {/* ==================== WATER-REFLECTION WAVEFORM WITH CUE TIMESTAMPS ==================== */}
        <div className="relative z-20 px-4 sm:px-8 pb-4 pt-0">
          <div
            onClick={(e) => {
              if (!hasMasterAudio || masterDurationSec <= 0 || !onSeekAudio) return;
              const rect = e.currentTarget.getBoundingClientRect();
              const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
              onSeekAudio(ratio * masterDurationSec);
            }}
            className={`relative w-full h-16 sm:h-20 ${
              hasMasterAudio ? "cursor-pointer" : "cursor-default"
            }`}
            title={hasMasterAudio ? "Bấm dọc sóng âm gương nước để tua tới mốc thời gian" : "Tạo giọng nói để hiển thị sóng âm thực tế"}
          >
            <canvas ref={waveCanvasRef} className="w-full h-full block" />
          </div>

          {/* Cue timestamp markers aligned beneath the water horizon */}
          <div className="relative h-5 mt-0.5 select-none">
            {timelineMarkers.map((m, idx) => (
              <button
                key={`${m.label}-${idx}`}
                type="button"
                disabled={!hasMasterAudio}
                onClick={() => hasMasterAudio && onSeekAudio?.(m.timeSec)}
                title={m.text ? `Nhảy tới ${m.label}: ${m.text}` : m.label}
                style={{ left: `${m.ratio * 100}%`, transform: "translateX(-50%)" }}
                className="absolute top-0 font-mono text-[10px] sm:text-[11px] tabular-nums text-[#d6ecf6]/85 hover:text-[#fff7de] disabled:opacity-70 cursor-pointer disabled:cursor-default whitespace-nowrap transition-colors"
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* ==================== BOTTOM PANEL: SYNCED SUBTITLE & SRT EDITOR ==================== */}
      <section className="relative siren-dossier-card rounded-2xl p-4 sm:p-6 space-y-3.5">
        <GoldDossierCorners />

        {/* Header: Title | Decorative Gold Micro-Wave | Synced Counter + Advanced Toggle */}
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 pb-2.5 border-b border-[rgba(230,211,167,0.22)]">
          <div className="flex items-center gap-3 min-w-0">
            <h2 className="font-display text-base sm:text-lg font-semibold tracking-[0.08em] text-[#f5e6c3] uppercase">
              SYNCED SUBTITLE &amp; SRT EDITOR
            </h2>
          </div>

          {/* Decorative Horizontal Gold Micro-Waveform Center Divider */}
          <div aria-hidden="true" className="hidden xl:flex items-center gap-2 flex-1 max-w-xs mx-2 opacity-80">
            <span className="h-[1px] flex-1 bg-gradient-to-r from-transparent to-[#e6d3a7]/65" />
            <div className="flex items-center gap-[2px] h-4">
              {[25, 45, 70, 40, 95, 60, 85, 100, 75, 50, 85, 40, 65, 35, 22].map((pct, i) => (
                <span
                  key={i}
                  style={{ height: `${pct}%` }}
                  className="w-[2px] rounded-full bg-[#e6d3a7]"
                />
              ))}
            </div>
            <span className="h-[1px] flex-1 bg-gradient-to-l from-transparent to-[#e6d3a7]/65" />
          </div>

          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <span className="font-mono text-[11px] text-[#bfe3f2] tabular-nums">
              <strong className="text-[#fff7de]">{syncedLinesCount}</strong> / {scaledCues.length} Lines Synced ·{" "}
              <span className={autoSync ? "text-[#67e8f9]" : "text-[#8bbad0]"}>
                {autoSync ? "Auto-Alignment Active" : "Manual Scroll"}
              </span>
            </span>

            {onUpdateBaseCues && (
              <button
                type="button"
                onClick={() => setShowAdvancedSrt((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-medium cursor-pointer whitespace-nowrap transition-colors ${
                  showAdvancedSrt
                    ? "bg-emerald-500/20 border-emerald-400/55 text-emerald-100"
                    : "bg-[#061b2a]/85 hover:bg-[#0b2a40] border-[#e6d3a7]/35 text-[#e6d3a7]"
                }`}
              >
                <Pencil className="w-3 h-3" />
                {showAdvancedSrt ? "Quay lại bảng gọn" : "Biên tập nâng cao"}
              </button>
            )}
          </div>
        </div>

        {srtImportError && (
          <div className="relative z-10 rounded-xl bg-rose-950/60 border border-rose-400/45 px-3 py-2 flex items-start gap-2 text-xs text-rose-100">
            <AlertCircle className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" />
            <span>{srtImportError}</span>
          </div>
        )}

        {/* Body: Either full batch SrtSyncEditor OR clean reference-matched millisecond cue rows */}
        <div className="relative z-10">
          {showAdvancedSrt && onUpdateBaseCues ? (
            <SrtSyncEditor
              cues={scaledCues}
              playbackTimeSec={playbackTimeSec}
              selectedIndex={selectedCueIdx}
              onSelectIndex={setSelectedCueIdx}
              onSeekAudio={(sec) => onSeekAudio?.(sec)}
              onChangeCues={commitScaledCues}
              maxListHeightClass="max-h-[290px]"
            />
          ) : (
            <div className="space-y-1.5 max-h-[250px] overflow-y-auto pr-1">
              {scaledCues.length === 0 ? (
                <div className="py-9 text-center text-xs text-[#9ec4d6] rounded-xl bg-[#041421]/75 border border-dashed border-[#e6d3a7]/25">
                  Hãy tổng hợp giọng đọc ở tab <strong className="text-[#fff7de]">Kịch Bản</strong> hoặc bấm nút nạp file{" "}
                  <strong className="text-[#67e8f9]">.SRT</strong> ở góc dưới để hiển thị dòng phụ đề đồng bộ mili-giây.
                </div>
              ) : (
                scaledCues.map((cue, idx) => {
                  const isPlayingRow = idx === activePlayingCueIdx;
                  const isSelected = idx === selectedCueIdx;
                  const isEditingThis = editingCueIdx === idx;
                  const showRowControls = isPlayingRow || isSelected || isEditingThis;

                  return (
                    <div
                      key={`${cue.index}-${idx}`}
                      ref={(el) => {
                        cueRowRefs.current[idx] = el;
                      }}
                      onClick={() => {
                        setSelectedCueIdx(idx);
                        if (!isEditingThis) onSeekAudio?.(cue.startSec);
                      }}
                      className={`group rounded-xl border px-3 py-2 transition-all cursor-pointer ${
                        isPlayingRow
                          ? "bg-gradient-to-r from-[#113d54]/90 via-[#154558]/80 to-[#2f3b31]/75 border-[#67e8f9]/70 shadow-[0_0_20px_rgba(103,232,249,0.2)]"
                          : isSelected
                          ? "bg-[#09273b]/90 border-[#e6d3a7]/55"
                          : "bg-[#051826]/75 border-[rgba(165,243,252,0.12)] hover:border-[#e6d3a7]/35 hover:bg-[#082235]/85"
                      }`}
                    >
                      {isEditingThis ? (
                        <div
                          className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="flex items-center gap-1 shrink-0">
                            <input
                              type="text"
                              value={editStartDraft}
                              onChange={(e) => setEditStartDraft(e.target.value)}
                              className="w-[82px] px-2 py-1 rounded bg-[#030e17] border border-[#67e8f9]/45 font-mono text-[11px] text-[#67e8f9] tabular-nums focus:outline-none"
                            />
                            <span className="text-[#8bbad0] text-xs">→</span>
                            <input
                              type="text"
                              value={editEndDraft}
                              onChange={(e) => setEditEndDraft(e.target.value)}
                              className="w-[82px] px-2 py-1 rounded bg-[#030e17] border border-[#67e8f9]/45 font-mono text-[11px] text-[#67e8f9] tabular-nums focus:outline-none"
                            />
                          </div>
                          <input
                            type="text"
                            value={editTextDraft}
                            onChange={(e) => setEditTextDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") handleSaveInlineEdit(idx);
                              if (e.key === "Escape") setEditingCueIdx(null);
                            }}
                            autoFocus
                            className="flex-1 min-w-0 px-2.5 py-1 rounded bg-[#030e17] border border-[#e6d3a7]/55 text-xs text-[#fffdf7] focus:outline-none"
                          />
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleSaveInlineEdit(idx)}
                              className="px-2.5 py-1 rounded bg-emerald-500/25 hover:bg-emerald-500/35 border border-emerald-400/50 text-[11px] font-semibold text-emerald-100 cursor-pointer flex items-center gap-1"
                            >
                              <Check className="w-3 h-3" />
                              Lưu
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingCueIdx(null)}
                              className="p-1 rounded bg-slate-800/80 hover:bg-slate-700 text-slate-300 cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5">
                          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 min-w-0 flex-1">
                            <span
                              className={`font-mono text-[11px] tabular-nums whitespace-nowrap shrink-0 ${
                                isPlayingRow ? "text-[#f9eed4] font-semibold" : "text-[#90c9da]"
                              }`}
                            >
                              {formatSrtMs(cue.startSec)} → {formatSrtMs(cue.endSec)}
                            </span>
                            <p className="text-xs sm:text-[13px] text-[#eef8fc] truncate sm:whitespace-normal leading-snug">
                              {cue.speakerName && cue.speakerName !== "Người dẫn chuyện" && !cue.isTitle && (
                                <span className="text-[#e6d3a7] font-semibold mr-1.5">
                                  [{cue.speakerName}]
                                </span>
                              )}
                              <span>{cue.text}</span>
                            </p>
                          </div>

                          {/* Nudge Pill ◀ 00:01,200 ▶ + Direct Edit Button */}
                          {onUpdateBaseCues && (
                            <div
                              onClick={(e) => e.stopPropagation()}
                              className={`flex items-center gap-1.5 shrink-0 transition-opacity ${
                                showRowControls
                                  ? "opacity-100"
                                  : "opacity-0 group-hover:opacity-100 focus-within:opacity-100"
                              }`}
                            >
                              <div className="inline-flex items-center rounded-full bg-[#041421]/90 border border-[#e6d3a7]/35 px-1 py-0.5 text-[10.5px] font-mono text-[#e6d3a7] tabular-nums">
                                <button
                                  type="button"
                                  onClick={() => handleNudgeCue(idx, -0.1)}
                                  title="Đẩy sớm -100ms"
                                  className="p-0.5 hover:text-[#67e8f9] cursor-pointer"
                                >
                                  <ChevronLeft className="w-3.5 h-3.5" />
                                </button>
                                <span className="px-1">{formatShortCommaMs(cue.startSec)}</span>
                                <button
                                  type="button"
                                  onClick={() => handleNudgeCue(idx, 0.1)}
                                  title="Đẩy trễ +100ms"
                                  className="p-0.5 hover:text-[#67e8f9] cursor-pointer"
                                >
                                  <ChevronRight className="w-3.5 h-3.5" />
                                </button>
                              </div>

                              <button
                                type="button"
                                onClick={() => handleStartInlineEdit(idx)}
                                title="Sửa chữ hoặc mốc giờ câu này"
                                className="p-1.5 rounded-lg bg-[#041421]/90 hover:bg-[#0d2d44] border border-[#67e8f9]/30 text-[#67e8f9] hover:text-white cursor-pointer transition-colors"
                              >
                                <Pencil className="w-3 h-3" />
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>

        {/* Footer inside Card: Live Millisecond Playhead | Auto-Sync Toggle | Upload .SRT / .LRC | Export .SRT */}
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[rgba(230,211,167,0.2)]">
          {/* Playhead + Play/Pause mini trigger */}
          <div className="flex items-center gap-2.5">
            {onTogglePlay && (
              <button
                type="button"
                disabled={!hasMasterAudio}
                onClick={onTogglePlay}
                title={isPlaying ? "Tạm dừng Master Audio" : "Phát Master Audio"}
                className="w-7 h-7 rounded-full bg-[#0a2a40] hover:bg-[#12405e] border border-[#e6d3a7]/45 flex items-center justify-center text-[#fff3d1] disabled:opacity-40 cursor-pointer transition-colors"
              >
                {isPlaying ? (
                  <Pause className="w-3.5 h-3.5 fill-current" />
                ) : (
                  <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                )}
              </button>
            )}
            <div className="font-mono text-xs sm:text-[13px] tabular-nums">
              <span className="text-[#f7e7c0] font-semibold">{formatSrtMs(playbackTimeSec)}</span>
              <span className="text-[#7daec2] mx-1.5">/</span>
              <span className="text-[#9cc5d8]">{formatSrtMs(masterDurationSec)}</span>
            </div>
          </div>

          {/* Right controls: Auto-Sync switch, Import .SRT, Export .LRC, Export .SRT */}
          <div className="flex flex-wrap items-center gap-2.5">
            <label className="inline-flex items-center gap-2 cursor-pointer select-none">
              <button
                type="button"
                role="switch"
                aria-checked={autoSync}
                onClick={() => setAutoSync((v) => !v)}
                className={`relative w-9 h-5 rounded-full transition-colors border cursor-pointer ${
                  autoSync
                    ? "bg-[#d4af68]/45 border-[#f9eed4]/80"
                    : "bg-[#051826] border-[#67e8f9]/30"
                }`}
              >
                <span
                  className={`block w-3.5 h-3.5 rounded-full bg-[#fff8e1] shadow transition-transform ${
                    autoSync ? "translate-x-4" : "translate-x-0.5"
                  }`}
                />
              </button>
              <span className="text-xs font-medium text-[#d8edf6]">Auto-Sync</span>
            </label>

            {onUpdateBaseCues && (
              <>
                <input
                  ref={srtImportInputRef}
                  type="file"
                  accept=".srt,.vtt,.lrc,text/plain"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleImportExternalSrt(f);
                    e.target.value = "";
                  }}
                />
                <button
                  type="button"
                  onClick={() => srtImportInputRef.current?.click()}
                  title="Nạp tệp .SRT / .VTT / .LRC từ máy"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#061c2c] hover:bg-[#0d2e47] border border-[#e6d3a7]/35 text-xs font-medium text-[#e6d3a7] cursor-pointer whitespace-nowrap transition-colors"
                >
                  <Upload className="w-3.5 h-3.5 text-[#67e8f9]" />
                  <span className="hidden sm:inline">Nạp .SRT</span>
                </button>
              </>
            )}

            <button
              type="button"
              disabled={scaledCues.length === 0}
              onClick={onDownloadLrc}
              title="Tải phụ đề karaoke .LRC"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#061c2c] hover:bg-[#0d2e47] border border-cyan-400/35 text-xs font-medium text-cyan-100 cursor-pointer disabled:opacity-40 whitespace-nowrap transition-colors"
            >
              <Download className="w-3.5 h-3.5 text-cyan-300" />
              .LRC
            </button>

            <button
              type="button"
              disabled={scaledCues.length === 0}
              onClick={onDownloadSrt}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-gradient-to-r from-[#f7e7c0] via-[#e6cb8e] to-[#cfa353] hover:brightness-105 text-[#081a28] text-xs font-bold shadow-[0_0_20px_rgba(230,211,167,0.42)] border border-[#fff7de]/80 cursor-pointer disabled:opacity-45 whitespace-nowrap transition-all"
            >
              <Download className="w-3.5 h-3.5" />
              Export .SRT
            </button>
          </div>
        </div>
      </section>
    </div>
  );
};
