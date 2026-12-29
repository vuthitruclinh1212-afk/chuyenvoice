import React, { useRef, useState } from "react";
import { Repeat, Sparkles } from "lucide-react";
import { SIREN_ASSETS } from "../assets/sirenAssets";

interface MoonPhaseSleepDialProps {
  sleepMinutesPreset: number;
  sleepRemainingSec: number;
  fadeOutWindowSec: number;
  gentleFadeEnabled: boolean;
  queueLoop: boolean;
  customMinutes: string;
  onSelectMinutes: (minutes: number) => void;
  onChangeCustomMinutes: (val: string) => void;
  onToggleGentleFade: () => void;
  onChangeFadeWindowSec: (sec: number) => void;
  onToggleQueueLoop: () => void;
}

const DIAL_PRESETS = [
  { minutes: 15, label: "15m", angleDeg: -130, phase: "crescent" },
  { minutes: 30, label: "30m", angleDeg: -42, phase: "quarter" },
  { minutes: 45, label: "45m", angleDeg: 10, phase: "gibbous" },
  { minutes: 60, label: "1h", angleDeg: 68, phase: "full" },
] as const;

const MIN_ANGLE = -155;
const MAX_ANGLE = 95;

export const MoonPhaseSleepDial: React.FC<MoonPhaseSleepDialProps> = ({
  sleepMinutesPreset,
  sleepRemainingSec,
  fadeOutWindowSec,
  gentleFadeEnabled,
  queueLoop,
  customMinutes,
  onSelectMinutes,
  onChangeCustomMinutes,
  onToggleGentleFade,
  onChangeFadeWindowSec,
  onToggleQueueLoop,
}) => {
  const dialRef = useRef<HTMLDivElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [showCustomPopover, setShowCustomPopover] = useState(false);

  const activeMinutes = sleepMinutesPreset > 0 ? sleepMinutesPreset : 0;

  const angleFromMinutes = (mins: number) => {
    const clamped = Math.max(5, Math.min(90, mins));
    const ratio = (clamped - 5) / 85;
    return MIN_ANGLE + ratio * (MAX_ANGLE - MIN_ANGLE);
  };

  const minutesFromClientPoint = (clientX: number, clientY: number) => {
    const el = dialRef.current;
    if (!el) return 45;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let deg = (Math.atan2(clientY - cy, clientX - cx) * 180) / Math.PI;
    if (deg > 130) deg -= 360;
    const clampedDeg = Math.max(MIN_ANGLE, Math.min(MAX_ANGLE, deg));
    const ratio = (clampedDeg - MIN_ANGLE) / (MAX_ANGLE - MIN_ANGLE);
    const rawMins = Math.round((5 + ratio * 85) / 5) * 5;
    return Math.max(5, Math.min(90, rawMins));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);
    onSelectMinutes(minutesFromClientPoint(e.clientX, e.clientY));
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    onSelectMinutes(minutesFromClientPoint(e.clientX, e.clientY));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    setIsDragging(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const formatCountdown = (totalSec: number) => {
    const hrs = Math.floor(totalSec / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = Math.floor(totalSec % 60);
    if (hrs > 0) {
      return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
    }
    return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  };

  const thumbAngleDeg = activeMinutes > 0 ? angleFromMinutes(activeMinutes) : -130;
  const radius = 82;
  const cx = 112;
  const cy = 112;

  const polar = (deg: number, r: number) => {
    const rad = (deg * Math.PI) / 180;
    return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
  };

  const startArc = polar(MIN_ANGLE, radius);
  const endArc = polar(thumbAngleDeg, radius);
  const largeArc = thumbAngleDeg - MIN_ANGLE > 180 ? 1 : 0;

  return (
    <div className="relative w-full flex flex-col items-center select-none">
      {/* Interactive Moon-Phase Celestial Dial */}
      <div
        ref={dialRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        role="slider"
        aria-label="Hẹn giờ trăng khuyết tự tắt"
        aria-valuemin={0}
        aria-valuemax={90}
        aria-valuenow={activeMinutes}
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight" || e.key === "ArrowUp") {
            e.preventDefault();
            onSelectMinutes(Math.min(90, (activeMinutes || 0) + 5));
          } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
            e.preventDefault();
            onSelectMinutes(Math.max(0, (activeMinutes || 0) - 5));
          }
        }}
        className="relative w-[224px] h-[224px] flex items-center justify-center cursor-grab active:cursor-grabbing touch-none"
      >
        {/* Subtle Celestial Constellation Lines & Gold Concentric Astrolabe Rings */}
        <svg viewBox="0 0 224 224" className="absolute inset-0 w-full h-full overflow-visible">
          <defs>
            <linearGradient id="moonCrystalArc" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#a5f3fc" />
              <stop offset="50%" stopColor="#fff8e0" />
              <stop offset="100%" stopColor="#e6cf9b" />
            </linearGradient>
          </defs>

          {/* Background etched celestial star lines */}
          <polyline
            points="12,56 32,26 62,38 92,16"
            fill="none"
            stroke="rgba(230,211,167,0.28)"
            strokeWidth="0.9"
          />
          <polyline
            points="164,20 192,36 208,68"
            fill="none"
            stroke="rgba(230,211,167,0.24)"
            strokeWidth="0.9"
          />

          {/* Concentric astrolabe hairlines */}
          <circle
            cx={cx}
            cy={cy}
            r={radius + 11}
            fill="none"
            stroke="rgba(230,211,167,0.24)"
            strokeWidth="0.9"
          />
          <circle
            cx={cx}
            cy={cy}
            r={radius}
            fill="none"
            stroke="rgba(230,211,167,0.44)"
            strokeWidth="1.25"
          />
          <circle
            cx={cx}
            cy={cy}
            r={radius - 13}
            fill="none"
            stroke="rgba(165,243,252,0.28)"
            strokeWidth="0.9"
            strokeDasharray="2 4"
          />

          {/* Active Luminous Timer Arc */}
          {activeMinutes > 0 && (
            <path
              d={`M ${startArc.x} ${startArc.y} A ${radius} ${radius} 0 ${largeArc} 1 ${endArc.x} ${endArc.y}`}
              fill="none"
              stroke="url(#moonCrystalArc)"
              strokeWidth="3.2"
              strokeLinecap="round"
            />
          )}

          {/* Astronomical Moon-Phase Nodes (15m, 30m, 45m, 1h) */}
          {DIAL_PRESETS.map((node) => {
            const p = polar(node.angleDeg, radius);
            const labelPos = polar(node.angleDeg, radius + 22);
            const selected = activeMinutes === node.minutes;
            return (
              <g
                key={node.minutes}
                className="cursor-pointer"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onSelectMinutes(activeMinutes === node.minutes ? 0 : node.minutes);
                }}
              >
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={selected ? 10.5 : 8.5}
                  fill="#061d2f"
                  stroke={selected ? "#fff4d2" : "#e6cf9b"}
                  strokeWidth={selected ? 2 : 1.2}
                />
                {/* Tiny Moon Phase Disc Inside Node */}
                {node.phase === "crescent" && (
                  <path
                    d={`M ${p.x - 1} ${p.y - 4.5} A 4.5 4.5 0 1 1 ${p.x - 1} ${p.y + 4.5} A 3.4 4.5 0 1 0 ${p.x - 1} ${p.y - 4.5} Z`}
                    fill="#faf0d7"
                  />
                )}
                {node.phase === "quarter" && (
                  <path
                    d={`M ${p.x} ${p.y - 4.5} A 4.5 4.5 0 0 1 ${p.x} ${p.y + 4.5} Z`}
                    fill="#faf0d7"
                  />
                )}
                {node.phase === "gibbous" && (
                  <circle cx={p.x} cy={p.y} r="4.5" fill="#fff7e2" opacity="0.92" />
                )}
                {node.phase === "full" && (
                  <circle cx={p.x} cy={p.y} r="5" fill="#ffffff" />
                )}

                <text
                  x={labelPos.x}
                  y={labelPos.y + 3.5}
                  textAnchor="middle"
                  className={`font-mono text-[11px] font-semibold select-none ${
                    selected ? "fill-[#fff6dc]" : "fill-[#d4e8f5]"
                  }`}
                >
                  {node.label}
                </text>
              </g>
            );
          })}
        </svg>

        {/* Sculpted Pearlescent-Crystal Crescent Moon Cradling Lower-Left Arc */}
        <img
          src={SIREN_ASSETS.slumberCrescentOrbOnly}
          alt=""
          referrerPolicy="no-referrer"
          aria-hidden="true"
          className="pointer-events-none select-none absolute -left-1 top-3 w-[196px] h-[196px] object-contain opacity-95 -rotate-12"
          style={{ mixBlendMode: "screen" }}
        />

        {/* Frosted Crystal Center Readout Sphere */}
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="relative z-10 w-[114px] h-[114px] rounded-full backdrop-blur-xl border border-[#e6d3a7]/50 flex flex-col items-center justify-center text-center px-2"
          style={{
            background:
              "radial-gradient(circle at 38% 30%, rgba(72,138,172,0.38) 0%, rgba(12,42,64,0.68) 64%, rgba(6,22,36,0.86) 100%)",
            boxShadow:
              "0 0 28px rgba(103,232,249,0.22), inset 0 1.5px 4px rgba(255,255,255,0.45)",
          }}
        >
          <button
            type="button"
            onClick={() => setShowCustomPopover((v) => !v)}
            title="Chạm để đặt số phút tùy chỉnh hoặc tắt hẹn giờ"
            className="cursor-pointer"
          >
            <div className="font-display text-[25px] leading-none font-semibold text-[#ffffff] drop-shadow-[0_1px_6px_rgba(0,0,0,0.6)] font-mono tabular-nums">
              {activeMinutes > 0
                ? sleepRemainingSec > 0 && sleepRemainingSec < activeMinutes * 60
                  ? formatCountdown(sleepRemainingSec)
                  : `${activeMinutes} min`
                : "Off"}
            </div>
          </button>

          <button
            type="button"
            onClick={onToggleGentleFade}
            title="Bật/tắt chế độ nhỏ dần âm lượng êm ái"
            className={`mt-1.5 text-[10.5px] font-medium tracking-wide transition-colors cursor-pointer whitespace-nowrap ${
              gentleFadeEnabled ? "text-[#dff5ff]" : "text-[#8bbad0]/65 line-through"
            }`}
          >
            Gentle Fade-Out
          </button>

          {gentleFadeEnabled && (
            <button
              type="button"
              onClick={() => {
                const next = fadeOutWindowSec === 15 ? 30 : fadeOutWindowSec === 30 ? 60 : 15;
                onChangeFadeWindowSec(next);
              }}
              title="Đổi thời lượng nhỏ dần âm cuối giờ"
              className="mt-0.5 px-1.5 py-[1px] rounded-full bg-white/10 border border-[#a5f3fc]/35 font-mono text-[9px] text-[#cffafe] cursor-pointer"
            >
              {fadeOutWindowSec}s fade
            </button>
          )}
        </div>

        {/* Loop Queue ∞ Floating Pill Nestled on Lower-Right Edge (matches mockup) */}
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={onToggleQueueLoop}
          className={`absolute -right-2 bottom-2 z-20 inline-flex items-center gap-1.5 px-3 py-1 rounded-full border backdrop-blur-md text-[11px] font-medium transition-all cursor-pointer whitespace-nowrap shrink-0 ${
            queueLoop
              ? "bg-gradient-to-r from-[#0e3c5c]/88 to-[#174d70]/88 border-[#f3dda9]/75 text-[#fff6dc] shadow-[0_0_16px_rgba(243,221,169,0.34)]"
              : "bg-[#072135]/80 hover:bg-[#0d324d] border-[#a5f3fc]/35 text-[#bfe3f2]"
          }`}
        >
          <span>Loop Queue</span>
          <span className="font-mono text-xs px-1 rounded-full bg-[#e6cf9b]/25 text-[#fff6dc]">
            ∞
          </span>
          {queueLoop && <Sparkles className="w-2.5 h-2.5 text-[#a5f3fc]" />}
        </button>
      </div>

      {/* Optional Custom Minute / Off Quick Controls */}
      {showCustomPopover && (
        <div className="mt-1 mb-2 px-2.5 py-1.5 rounded-xl bg-[#051a2b]/95 border border-[#e6d3a7]/45 flex items-center gap-1.5 text-[11px] z-20">
          <Repeat className="w-3 h-3 text-[#67e8f9]" />
          <input
            type="number"
            min={1}
            max={240}
            value={customMinutes}
            onChange={(e) => onChangeCustomMinutes(e.target.value)}
            className="w-12 px-1.5 py-0.5 rounded bg-[#092338] border border-[#67e8f9]/35 font-mono text-white text-center tabular-nums"
          />
          <button
            type="button"
            onClick={() => {
              const mins = Math.max(1, Math.min(240, parseInt(customMinutes, 10) || 20));
              onSelectMinutes(mins);
              setShowCustomPopover(false);
            }}
            className="px-2 py-0.5 rounded bg-cyan-500/25 border border-cyan-400/45 text-cyan-100 font-semibold cursor-pointer"
          >
            Đặt
          </button>
          <button
            type="button"
            onClick={() => {
              onSelectMinutes(0);
              setShowCustomPopover(false);
            }}
            className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 hover:text-white cursor-pointer"
          >
            Tắt
          </button>
        </div>
      )}
    </div>
  );
};
